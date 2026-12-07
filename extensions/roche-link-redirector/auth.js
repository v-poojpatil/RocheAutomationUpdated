/*
 * auth.js - Microsoft Entra ID sign-in for the extension (OAuth2 auth-code + PKCE).
 *
 * Loaded by the service worker via importScripts("auth.js") and by the popup via
 * a <script> tag. Depends on getConfig() from common.js (load common.js first).
 *
 * Flow: chrome.identity.launchWebAuthFlow() drives the Entra authorize endpoint.
 * We first try a *silent* pass (interactive:false + prompt=none) so a user with an
 * active enterprise/OS session is signed in with no UI; only if that fails and the
 * caller asked for it do we open the interactive sign-in window. Either way we get
 * an auth code back on the extension's chromiumapp.org redirect, then exchange it
 * for tokens at the /token endpoint. No client secret is used (PKCE only).
 * Tokens are cached in chrome.storage.local and silently refreshed; the access
 * token is sent to the API as "Authorization: Bearer <token>".
 *
 * The redirect URI (chrome.identity.getRedirectURL()) is derived from the fixed
 * extension id (manifest "key") and MUST be registered as a "Mobile and desktop
 * applications" (public client) redirect URI on the Entra "Link Remediation
 * Extension" app. Public-client registration gives a 90-day *sliding* refresh
 * token (rotated on each use) instead of the SPA client-type's fixed 24-hour cap,
 * so users effectively sign in once and stay signed in silently.
 *
 * Public-client token redemption must NOT carry an Origin header (Entra rejects it
 * with AADSTS9002326). The extension's service-worker fetch auto-attaches
 * Origin: chrome-extension://<id>, and Origin is a forbidden fetch header that can't
 * be removed via fetch() options. It is therefore stripped by a declarativeNetRequest
 * modifyHeaders rule scoped to the /oauth2/v2.0/token endpoint AND to requests
 * initiated by this extension. The initiator scope is essential: without it the
 * rule would also strip Origin from websites' MSAL.js (SPA) token requests and
 * break their sign-in (AADSTS9002327). The rule is registered at runtime with
 * chrome.runtime.id so it works under any extension id (unpacked, self-hosted,
 * Chrome Web Store, Edge Add-ons). Both _exchangeCode() and _refresh() wait for it.
 */

const AUTH_STORAGE_KEY = "authState";
const TOKEN_ORIGIN_RULE_ID = 1;

const _tokenOriginRuleReady = (async () => {
  try {
    await chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds: [TOKEN_ORIGIN_RULE_ID],
      addRules: [{
        id: TOKEN_ORIGIN_RULE_ID,
        priority: 1,
        action: {
          type: "modifyHeaders",
          requestHeaders: [{ header: "origin", operation: "remove" }]
        },
        condition: {
          requestDomains: ["login.microsoftonline.com"],
          urlFilter: "/oauth2/v2.0/token",
          initiatorDomains: [chrome.runtime.id],
          resourceTypes: ["xmlhttprequest", "other"]
        }
      }]
    });
    return true;
  } catch (error) {
    console.error("[LinkRemediation] Cannot register the token Origin rule; Microsoft sign-in will fail.", error);
    return false;
  }
})();

const _authStorageReady = (async () => {
  try {
    await chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
    return true;
  } catch (error) {
    console.error("[LinkRemediation] Cannot restrict local storage to trusted contexts; token access is blocked until reload.", error);
    return false;
  }
})();

async function _requireTrustedAuthStorage() {
  if (!await _authStorageReady)
    throw new Error("Local storage protection failed. Reload the extension before signing in.");
}

/** Read the sign-in settings (from env.json, via the compiled configuration). Never throws. */
async function getAuthConfig() {
  try {
    const cfg = await getConfig();
    const a = cfg && cfg.auth ? cfg.auth : null;
    if (!a || a.enabled === false) return { enabled: false };
    return {
      enabled: true,
      tenantId: a.tenantId,
      clientId: a.clientId,
      scopes: Array.isArray(a.scopes) ? a.scopes : []
    };
  } catch {
    return { enabled: false };
  }
}

// --- small crypto / encoding helpers ---------------------------------------

function _b64url(bytes) {
  let s = "";
  const arr = new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function _randomB64url(nBytes) {
  const buf = new Uint8Array(nBytes);
  crypto.getRandomValues(buf);
  return _b64url(buf);
}

async function _sha256b64url(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return _b64url(digest);
}

function _decodeJwtPayload(jwt) {
  try {
    const part = jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const json = atob(part + "===".slice((part.length + 3) % 4));
    return JSON.parse(json);
  } catch {
    return {};
  }
}

// --- token state ------------------------------------------------------------

async function _loadState() {
  await _requireTrustedAuthStorage();
  try {
    const s = await chrome.storage.local.get(AUTH_STORAGE_KEY);
    return s[AUTH_STORAGE_KEY] || null;
  } catch {
    return null;
  }
}

async function _saveState(state) {
  await _requireTrustedAuthStorage();
  try {
    await chrome.storage.local.set({ [AUTH_STORAGE_KEY]: state });
  } catch {
    /* ignore */
  }
}

/** Forget the cached tokens (sign out, or a definite refresh-token rejection). */
async function clearAuth() {
  await _requireTrustedAuthStorage();
  try {
    await chrome.storage.local.remove(AUTH_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

/**
 * After the API rejects an access token (HTTP 401), mark it expired but keep the
 * refresh token and account, so the next getToken() refreshes instead of forcing a
 * new sign-in. Only acts when the stored token is the rejected one, so a fresher
 * token saved in the meantime is kept. Skipped when the user signs out meanwhile
 * (so sign-out always wins) or when a token request is in flight (it is about to
 * save a new token, which this read-then-write must not roll back).
 */
async function invalidateAccessToken(rejectedToken) {
  const generation = _signOutGeneration;
  const tokenRequestInFlight = () => !!(_silentTokenInFlight || _interactiveTokenInFlight);
  if (tokenRequestInFlight()) return;
  const state = await _loadState();
  if (generation !== _signOutGeneration || tokenRequestInFlight()) return;
  if (!state || !state.accessToken || state.accessToken !== rejectedToken) return;
  // No await separates the check above from the storage.set() call inside _saveState()
  // except already-resolved promises: _saveState() awaits _requireTrustedAuthStorage(),
  // but _loadState() above already awaited that same _authStorageReady promise, so it
  // has settled even during extension startup. A signOut() (always started by a later
  // event, and incrementing _signOutGeneration before its own awaits) can therefore
  // only call storage.remove() after this set() was issued. Chrome applies one
  // extension's storage calls in call order, so the removal lands last even while this
  // write is still pending (covered by tests with an in-order storage mock and with
  // storage protection still pending at startup).
  await _saveState({ ...state, accessToken: null, expiresAt: 0 });
}

function _tokenEndpoint(tenantId) {
  return `https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`;
}

function _stateFromTokenResponse(data, prevRefresh, prevAccount = null) {
  const account = data.id_token ? _decodeJwtPayload(data.id_token) : {};
  return {
    accessToken: data.access_token || null,
    // 60s skew so we refresh slightly early.
    expiresAt: Date.now() + ((data.expires_in || 3600) - 60) * 1000,
    refreshToken: data.refresh_token || prevRefresh || null,
    // A refresh response may omit the id_token; the account cannot change during a
    // refresh, so keep the previous name instead of showing "Not signed in".
    account: account.preferred_username || account.upn || account.name || prevAccount || null
  };
}

async function _exchangeCode(cfg, code, verifier, redirectUri) {
  const body = new URLSearchParams({
    client_id: cfg.clientId,
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri,
    code_verifier: verifier,
    scope: cfg.scopes.concat(["openid", "profile", "offline_access"]).join(" ")
  });
  await _tokenOriginRuleReady;
  const resp = await fetch(_tokenEndpoint(cfg.tenantId), {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
    credentials: "omit"
  });
  if (!resp.ok) {
    const detail = await resp.text().catch(() => "");
    throw new Error(`token exchange HTTP ${resp.status}: ${detail.slice(0, 400)}`);
  }
  return _stateFromTokenResponse(await resp.json(), null);
}

/** A token refresh that failed for a temporary reason; the stored sign-in is kept. */
class TransientAuthError extends Error {}

/**
 * Redeem the refresh token. Returns the new state, or null when Entra definitively
 * rejects the refresh token (e.g. 400 invalid_grant / interaction_required), so the
 * caller can drop it. Throws TransientAuthError for network failures, interrupted
 * responses, 408, 429 and 5xx, so a temporary outage does not sign the user out.
 */
async function _refresh(cfg, refreshToken, prevAccount = null) {
  const body = new URLSearchParams({
    client_id: cfg.clientId,
    grant_type: "refresh_token",
    refresh_token: refreshToken,
    scope: cfg.scopes.concat(["openid", "profile", "offline_access"]).join(" ")
  });
  await _tokenOriginRuleReady;
  let resp;
  try {
    resp = await fetch(_tokenEndpoint(cfg.tenantId), {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
      credentials: "omit"
    });
  } catch (error) {
    throw new TransientAuthError("Microsoft sign-in is unreachable", { cause: error });
  }
  if (resp.status === 408 || resp.status === 429 || resp.status >= 500)
    throw new TransientAuthError(`token refresh HTTP ${resp.status}`);
  if (!resp.ok) return null;
  let data;
  try {
    data = await resp.json();
  } catch (error) {
    throw new TransientAuthError("token refresh response was interrupted", { cause: error });
  }
  return _stateFromTokenResponse(data, refreshToken, prevAccount);
}

const SIGN_IN_WINDOW_SIZE = { width: 520, height: 720 };

/**
 * launchWebAuthFlow cannot size its window and Chrome/Edge open it small. While an
 * interactive sign-in runs, resize the first matching NEW popup showing
 * login.microsoftonline.com and center it over the window the user was in.
 * Candidates must open promptly, not be unfocused, and match the parent's incognito
 * mode when known. Existing windows are never touched, so
 * if the browser shows the flow in a tab nothing changes. Best effort: on any failure the
 * browser's default window is kept. Returns a function that stops watching.
 */
async function _watchSignInWindow() {
  try {
    let parent = null;
    try { parent = await chrome.windows.getLastFocused({ windowTypes: ["normal"] }); } catch {}
    const candidates = new Set();
    const startedAt = Date.now();
    let resized = false;
    const isSignIn = (tab) => {
      try { return new URL(tab.pendingUrl || tab.url || "").hostname === "login.microsoftonline.com"; }
      catch { return false; }
    };
    const check = async (windowId) => {
      if (resized || !candidates.has(windowId)) return;
      const tabs = await chrome.tabs.query({ windowId });
      if (resized || !tabs.some(isSignIn)) return;
      resized = true;
      const { width, height } = SIGN_IN_WINDOW_SIZE;
      const bounds = { width, height, focused: true };
      if (parent && [parent.left, parent.top, parent.width, parent.height].every(Number.isFinite)) {
        bounds.left = parent.left + Math.max(0, Math.round((parent.width - width) / 2));
        bounds.top = parent.top + Math.max(0, Math.round((parent.height - height) / 2));
      }
      await chrome.windows.update(windowId, bounds);
    };
    const ignore = () => {};
    const onWindowCreated = (win) => {
      if (!win || !Number.isFinite(win.id)) return;
      if (win.type && win.type !== "popup") return;
      if (win.focused === false) return;
      if (Date.now() - startedAt > 5000) return;
      if (parent && typeof parent.incognito === "boolean" && typeof win.incognito === "boolean" &&
          win.incognito !== parent.incognito) return;
      candidates.add(win.id);
      check(win.id).catch(ignore);
    };
    const onTabUpdated = (_tabId, _change, tab) => { check(tab.windowId).catch(ignore); };
    chrome.windows.onCreated.addListener(onWindowCreated);
    chrome.tabs.onUpdated.addListener(onTabUpdated);
    return () => {
      chrome.windows.onCreated.removeListener(onWindowCreated);
      chrome.tabs.onUpdated.removeListener(onTabUpdated);
    };
  } catch {
    return () => {};
  }
}

/**
 * Acquire tokens via chrome.identity.launchWebAuthFlow (OAuth2 auth-code + PKCE).
 *
 *   interactive=false -> SILENT: adds prompt=none and never shows UI. On ANY
 *                        failure (no session, interaction_required, window/network
 *                        error, state mismatch, exchange failure) it returns null
 *                        instead of throwing, so callers can fall back cleanly.
 *   interactive=true  -> opens the sign-in window. Does NOT force
 *                        prompt=select_account, so Entra can auto-select the active
 *                        enterprise/OS account. Throws on cancel/close/error.
 *
 * On success it returns the token state; the caller persists it.
 */
async function _acquireTokenViaWebAuth(cfg, interactive = false) {
  const redirectUri = chrome.identity.getRedirectURL();
  const verifier = _randomB64url(32);
  const challenge = await _sha256b64url(verifier);
  const expectedState = _randomB64url(16);

  const authParams = {
    client_id: cfg.clientId,
    response_type: "code",
    redirect_uri: redirectUri,
    response_mode: "query",
    scope: cfg.scopes.concat(["openid", "profile", "offline_access"]).join(" "),
    code_challenge: challenge,
    code_challenge_method: "S256",
    state: expectedState
  };
  // Silent pass: tell Entra to render no UI. Interactive pass: no prompt override,
  // so a single active account is auto-selected without an account picker.
  if (!interactive) authParams.prompt = "none";

  const authUrl =
    `https://login.microsoftonline.com/${cfg.tenantId}/oauth2/v2.0/authorize?` +
    new URLSearchParams(authParams).toString();

  if (interactive) {
    console.log("[LinkRemediation] interactive sign-in start; redirectUri =", redirectUri);
  }

  const stopWatchingWindow = interactive ? await _watchSignInWindow() : () => {};
  let redirectResponse;
  try {
    redirectResponse = await chrome.identity.launchWebAuthFlow({ url: authUrl, interactive });
  } catch (e) {
    if (!interactive) return null; // silent attempt failed -> caller decides next
    throw new Error(`launchWebAuthFlow failed: ${e && e.message ? e.message : e}`);
  } finally {
    stopWatchingWindow();
  }

  if (!redirectResponse) {
    if (!interactive) return null;
    throw new Error("sign-in window closed before completing");
  }

  let params;
  try {
    params = new URL(redirectResponse).searchParams;
  } catch {
    if (!interactive) return null;
    throw new Error("invalid redirect response");
  }

  const err = params.get("error");
  if (err) {
    // Silent failures here are expected (e.g. login_required / interaction_required).
    if (!interactive) return null;
    throw new Error(params.get("error_description") || err);
  }
  if (params.get("state") !== expectedState) {
    if (!interactive) return null;
    throw new Error("state mismatch");
  }
  const code = params.get("code");
  if (!code) {
    if (!interactive) return null;
    throw new Error("no authorization code returned");
  }

  let state;
  try {
    state = await _exchangeCode(cfg, code, verifier, redirectUri);
  } catch (e) {
    if (!interactive) return null;
    throw e;
  }
  if (interactive) console.log("[LinkRemediation] sign-in complete for", state.account);
  return state;
}

const _NO_TOKEN = Object.freeze({ enabled: true, token: null, account: null });

// After a failed silent SSO attempt, skip further silent attempts for 5 minutes so
// navigations and telemetry do not open hidden auth windows (and log failed sign-ins
// in Entra) over and over. Kept in chrome.storage.session: it survives MV3 worker
// restarts but is cleared when the browser restarts, so SSO is tried again at startup.
const SILENT_SSO_RETRY_KEY = "silentSsoRetryAfter";
const SILENT_SSO_RETRY_MS = 5 * 60 * 1000;

async function _silentSsoAllowed() {
  try {
    const stored = await chrome.storage.session.get(SILENT_SSO_RETRY_KEY);
    return !(stored[SILENT_SSO_RETRY_KEY] > Date.now());
  } catch {
    return true;
  }
}

async function _setSilentSsoRetryAfter(time) {
  try {
    if (time) await chrome.storage.session.set({ [SILENT_SSO_RETRY_KEY]: time });
    else await chrome.storage.session.remove(SILENT_SSO_RETRY_KEY);
  } catch {
    /* best effort: without it, silent SSO is simply attempted again */
  }
}

// Concurrent callers (navigations, popup, telemetry) share one in-flight attempt so the
// refresh token is redeemed once and parallel attempts cannot overwrite or clear each
// other's result. Sign-out increments the generation so a result that arrives after it
// is discarded instead of signing the user back in.
let _silentTokenInFlight = null;
let _interactiveTokenInFlight = null;
let _signOutGeneration = 0;

/** Persist a newly acquired token unless the user signed out since `generation`. */
async function _keepState(state, generation) {
  if (generation !== _signOutGeneration) return _NO_TOKEN;
  await _saveState(state);
  await _setSilentSsoRetryAfter(null);
  return { enabled: true, token: state.accessToken, account: state.account };
}

/** Steps 1-3 of getToken(): cached token, refresh, silent SSO. */
async function _getTokenSilently(cfg) {
  const generation = _signOutGeneration;

  // Step 1: valid cached access token.
  const state = await _loadState();
  if (state && state.accessToken && Date.now() < state.expiresAt) {
    return { enabled: true, token: state.accessToken, account: state.account };
  }

  // Step 2: refresh an expired token with the cached refresh token. A temporary
  // failure (TransientAuthError) propagates and keeps the stored sign-in; only a
  // definite rejection of the refresh token clears it.
  if (state && state.refreshToken) {
    const refreshed = await _refresh(cfg, state.refreshToken, state.account);
    if (refreshed && refreshed.accessToken) return _keepState(refreshed, generation);
    await clearAuth();
  }

  // Step 3: silent SSO via a hidden auth-code flow (prompt=none). Returns null on
  // any failure (e.g. no active session) without opening a window or throwing.
  // Skipped for 5 minutes after a failed attempt.
  if (!(await _silentSsoAllowed())) return _NO_TOKEN;
  const silent = await _acquireTokenViaWebAuth(cfg, false);
  if (silent && silent.accessToken) return _keepState(silent, generation);
  await _setSilentSsoRetryAfter(Date.now() + SILENT_SSO_RETRY_MS);
  return _NO_TOKEN;
}

/** Step 4 of getToken(): the interactive sign-in window. */
async function _getTokenInteractively(cfg) {
  const generation = _signOutGeneration;
  const signedIn = await _acquireTokenViaWebAuth(cfg, true);
  if (!signedIn || !signedIn.accessToken) return _NO_TOKEN;
  return _keepState(signedIn, generation);
}

/**
 * Get an access token, escalating only as far as needed:
 *   1. valid cached access token
 *   2. refresh an expired token with the cached refresh token
 *   3. SILENT WebAuthFlow (prompt=none) — automatic SSO, never shows UI; skipped
 *      for 5 minutes after a failed attempt
 *   4. if interactive===true only: interactive WebAuthFlow (opens the window)
 * Falls back to { enabled:true, token:null, account:null } when nothing works.
 *
 *   getToken(false) -> silent only (steps 1-3); never opens a window.
 *   getToken(true)  -> steps 1-4; may open the interactive sign-in window.
 * When auth is disabled, enabled:false and token:null (callers skip the header).
 * Throws TransientAuthError when the refresh fails temporarily (offline, Entra
 * 408/429/5xx); the stored sign-in is kept so the next attempt can succeed.
 * Concurrent calls share one in-flight attempt (one refresh, at most one window).
 */
async function getToken(interactive = false) {
  const cfg = await getAuthConfig();
  if (!cfg.enabled) return { enabled: false, token: null, account: null };

  if (!_silentTokenInFlight) {
    _silentTokenInFlight = _getTokenSilently(cfg).finally(() => {
      _silentTokenInFlight = null;
    });
  }
  const silent = await _silentTokenInFlight;
  if (silent.token || !interactive) return silent;

  if (!_interactiveTokenInFlight) {
    _interactiveTokenInFlight = _getTokenInteractively(cfg).finally(() => {
      _interactiveTokenInFlight = null;
    });
  }
  return _interactiveTokenInFlight;
}

/** Sign out (local token wipe). A token request still in flight is not saved afterwards. */
async function signOut() {
  _signOutGeneration++;
  await clearAuth();
}

/** Current signed-in account label, or null. Silent. */
async function getSignedInAccount() {
  const state = await _loadState();
  return state && state.account ? state.account : null;
}
