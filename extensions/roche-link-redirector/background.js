/*
 * background.js - MV3 service worker.
 * Watches for navigations to Google Workspace document URLs, asks the Link
 * Remediation API whether a migrated target exists, and if so redirects the tab
 * to the new Microsoft 365 (SharePoint / OneDrive) location.
 */

importScripts("common.js");
importScripts("auth.js");
importScripts("cache-telemetry.js");

const FETCH_TIMEOUT_MS = 4000;
const CACHE_STORAGE_KEY = "resolveCacheV1";
const MAX_CACHE_ENTRIES = 500;

// key(normalizedUrl) -> { target: string|null, expires: number }
const cache = new Map();
let cacheGeneration = 0;

function getCached(norm) {
  const e = cache.get(norm);
  if (!e) return undefined;
  if (Date.now() > e.expires) {
    cache.delete(norm);
    return undefined;
  }
  return e; // may have target === null (negative hit)
}

function setCached(norm, target, ttlMs) {
  // Re-insert so Map iteration order stays oldest-written first.
  cache.delete(norm);
  cache.set(norm, {
    target: target || null,
    expires: Date.now() + ttlMs
  });

  while (cache.size > MAX_CACHE_ENTRIES) {
    cache.delete(cache.keys().next().value);
  }
}

let localCacheWritePromise = Promise.resolve();

/** Clear both link caches after queued writes; invalidate results already in flight. */
function clearLinkCache() {
  cacheGeneration++;
  cache.clear();
  const clearing = localCacheWritePromise.then(() => chrome.storage.local.remove(CACHE_STORAGE_KEY));
  localCacheWritePromise = clearing.catch((error) => {
    console.error("[LinkRemediation] failed to clear local resolver cache:", error);
    return false;
  });
  return clearing;
}

async function readLocalCache(onInvalid = () => {}) {
  const stored = await chrome.storage.local.get(CACHE_STORAGE_KEY);
  const payload = stored[CACHE_STORAGE_KEY];
  if (!payload) return new Map();
  if (payload.version !== 1 || !Array.isArray(payload.entries)) {
    onInvalid(null);
    return new Map();
  }

  const entries = new Map();
  for (const item of payload.entries) {
    if (!Array.isArray(item) || item.length !== 2) {
      onInvalid(null);
      continue;
    }
    const [key, entry] = item;
    if (
      typeof key === "string" &&
      entry &&
      (typeof entry.target === "string" || entry.target === null) &&
      Number.isFinite(entry.expires)
    ) {
      entries.set(key, { target: entry.target, expires: entry.expires });
    } else onInvalid(key);
  }
  return entries;
}

function writeLocalCache(update) {
  localCacheWritePromise = localCacheWritePromise
    .then(async () => {
      const entries = await readLocalCache();
      update(entries);

      const now = Date.now();
      for (const [key, entry] of entries) {
        if (entry.expires <= now) entries.delete(key);
      }

      if (entries.size > MAX_CACHE_ENTRIES) {
        const oldestFirst = Array.from(entries.entries())
          .sort((a, b) => a[1].expires - b[1].expires);
        for (let i = 0; i < oldestFirst.length - MAX_CACHE_ENTRIES; i++) {
          entries.delete(oldestFirst[i][0]);
        }
      }

      await chrome.storage.local.set({
        [CACHE_STORAGE_KEY]: {
          version: 1,
          entries: Array.from(entries.entries())
        }
      });
      return true;
    })
    .catch((e) => {
      console.error("[LinkRemediation] failed to update local resolver cache:", e);
      return false;
    });
  return localCacheWritePromise;
}

async function getLocalCached(norm) {
  const generation = cacheGeneration;
  try {
    await localCacheWritePromise;
    let invalid = false;
    const entries = await readLocalCache((key) => {
      if (key === null || key === norm) invalid = true;
    });
    if (generation !== cacheGeneration)
      return { entry: undefined, result: "miss" };
    const entry = entries.get(norm);
    if (!entry) return { entry: undefined, result: invalid ? "invalid" : "miss" };
    if (entry.expires <= Date.now()) {
      await writeLocalCache((current) => current.delete(norm));
      return { entry: undefined, result: "miss" };
    }
    return { entry, result: entry.target ? "positive" : "negative" };
  } catch (e) {
    console.error("[LinkRemediation] failed to read local resolver cache:", e);
    return { entry: undefined, result: "error" };
  }
}

function setLocalCached(norm, target, ttlMs) {
  return writeLocalCache((entries) => {
    entries.set(norm, {
      target: target || null,
      expires: Date.now() + ttlMs
    });
  });
}

/** Return a safe redirect target, logging (without the URL) when one is rejected. */
function checkedTarget(target, config) {
  if (!target) return null;
  const safe = safeRedirectTarget(target, config);
  if (!safe) console.warn("[LinkRemediation] ignoring a migrated target that is not a safe HTTPS URL.");
  return safe;
}

/**
 * Resolve a raw Google URL to a migrated target. If the URL is a sign-in /
 * interstitial page, the embedded destination is unwrapped first, so a login
 * page carrying ?continue=<docUrl> resolves the document, not the login page.
 * Targets that fail safeRedirectTarget() are treated as not found.
 * Never throws: failures are returned as { found: false, error }.
 * Returns { normalized, target, documentId, found, error }.
 */
async function resolve(rawUrl) {
  const generation = cacheGeneration;
  let config;
  try {
    config = await getConfig();
  } catch {
    // getConfig() has already logged the cause.
    return { normalized: normalizeUrl(rawUrl), target: null, found: false,
      error: "Configuration unavailable. Try again in a few minutes." };
  }
  void cacheTelemetry.configure(config);
  const effectiveUrl = unwrapInterstitial(rawUrl, config);
  const normalized = normalizeUrl(effectiveUrl);
  const observation = cacheTelemetry.begin();
  let path = "api";
  let outcome = "error";
  try {
    const memoryStarted = performance.now();
    const cached = getCached(normalized);
    observation?.lookup("memory", cached === undefined ? "miss" : cached.target ? "positive" : "negative", memoryStarted);
    if (cached !== undefined) {
      path = "memory";
      outcome = "success";
      const target = checkedTarget(cached.target, config);
      return { normalized, target, found: !!target, cached: true };
    }

    const storageStarted = performance.now();
    const local = await getLocalCached(normalized);
    observation?.lookup("storage", local.result, storageStarted);
    const localCached = local.entry;
    if (localCached !== undefined && generation === cacheGeneration) {
      cache.set(normalized, localCached);
      observation?.add("cache.writes", "memory", "success");
      path = "storage";
      outcome = "success";
      const target = checkedTarget(localCached.target, config);
      return {
        normalized,
        target,
        found: !!target,
        cached: true,
        localCached: true
      };
    }

    const apiBase = config.apiBase;

    // Attach an Entra bearer token when auth is enabled. Silent only here (no user
    // gesture in a navigation event): if the user isn't signed in we report
    // needsAuth and skip, so the popup can prompt an interactive sign-in.
    const headers = { "Content-Type": "application/json" };
    let auth;
    try {
      auth = await getToken(false);
    } catch (e) {
      console.warn("[LinkRemediation] could not get an access token:", e && e.message ? e.message : e);
      return { normalized, target: null, found: false,
        error: "Could not reach Microsoft sign-in. Check your network connection and try again." };
    }
    if (auth.enabled) {
      if (!auth.token) {
        outcome = "auth_required";
        return { normalized, target: null, found: false, needsAuth: true, error: "Sign in required" };
      }
      headers["Authorization"] = `Bearer ${auth.token}`;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    let apiOutcome = "network_error";
    try {
      const resp = await fetch(`${apiBase}/api/resolve`, {
        method: "POST",
        headers,
        body: JSON.stringify({ links: [normalized] }),
        credentials: "omit",
        signal: controller.signal
      });
      if (resp.status === 401) {
        apiOutcome = "http_error";
        outcome = "auth_required";
        // Token rejected: drop only the access token so the next lookup refreshes it.
        await invalidateAccessToken(auth.token);
        return { normalized, target: null, found: false, needsAuth: true, error: "Sign in required" };
      }
      if (resp.status === 403) {
        // Valid token without the required permission: a new token would not help,
        // so keep the sign-in and report the denial instead of asking to sign in.
        apiOutcome = "http_error";
        return { normalized, target: null, found: false,
          error: "Your account is not allowed to look up links (HTTP 403). Contact support." };
      }
      if (!resp.ok) {
        apiOutcome = "http_error";
        return { normalized, target: null, found: false, error: `API HTTP ${resp.status}` };
      }
      const data = await resp.json();
      const row = data && data.results && data.results[0];
      const target = checkedTarget(row && row.found ? row.target : null, config);
      apiOutcome = target ? "found" : "not_found";
      if (generation === cacheGeneration) {
        const ttlMs = (target ? config.cache.positiveTtlMinutes : config.cache.negativeTtlMinutes) * 60 * 1000;
        setCached(normalized, target, ttlMs);
        observation?.add("cache.writes", "memory", "success");
        const stored = await setLocalCached(normalized, target, ttlMs);
        observation?.add("cache.writes", "storage", stored ? "success" : "error");
      }
      outcome = "success";
      return {
        normalized,
        target,
        documentId: row ? row.documentId : undefined,
        found: !!target
      };
    } catch (e) {
      apiOutcome = e && e.name === "AbortError" ? "timeout" : "network_error";
      return {
        normalized,
        target: null,
        found: false,
        error: e && e.name === "AbortError" ? "API timeout" : "API unreachable"
      };
    } finally {
      clearTimeout(timer);
      observation?.add("api.calls", "api", apiOutcome);
    }
  } finally {
    cacheTelemetry.complete(observation, path, outcome);
  }
}

// --- Toolbar status --------------------------------------------------------

let toolbarUpdatePromise = Promise.resolve();

async function getAuthStatus() {
  const [config, account] = await Promise.all([getAuthConfig(), getSignedInAccount()]);
  return { enabled: config.enabled, account };
}

/** "14:35": when switched-off link redirection turns on again, in the browser's local time. */
function resumeTime(resumeAt) {
  return new Date(resumeAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function updateToolbarStatus() {
  toolbarUpdatePromise = toolbarUpdatePromise.then(async () => {
    const stored = await chrome.storage.sync.get({ autoRedirect: true, autoRedirectResumeAt: null });
    const auth = await getAuthStatus();
    const needsSignIn = auth.enabled && !auth.account;
    const redirectOff = !isRedirectOn(stored);
    const title = chrome.runtime.getManifest().name;
    const warnings = [];
    if (redirectOff)
      warnings.push(Number.isFinite(stored.autoRedirectResumeAt)
        ? `Link redirection is OFF until ${resumeTime(stored.autoRedirectResumeAt)}`
        : "Link redirection is OFF");
    if (needsSignIn) warnings.push("Sign in to enable automatic redirects");
    await chrome.action.setBadgeBackgroundColor({ color: redirectOff ? "#D93025" : "#F9AB00" });
    // Text color is configurable only in Chromium 110+; older versions choose contrast.
    if (chrome.action.setBadgeTextColor) {
      await chrome.action.setBadgeTextColor({ color: redirectOff ? "#FFFFFF" : "#202124" });
    }
    await chrome.action.setBadgeText({ text: redirectOff ? "!" : needsSignIn ? "?" : "" });
    await chrome.action.setTitle({
      title: warnings.length ? `${title} - ${warnings.join("; ")}` : title
    });
  }).catch((error) => {
    console.error("[LinkRemediation] could not update toolbar status:", error);
  });
  return toolbarUpdatePromise;
}

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "sync" && (Object.hasOwn(changes, "autoRedirect") || Object.hasOwn(changes, "autoRedirectResumeAt")))
    void scheduleRedirectResume();
  if ((areaName === "sync" && (Object.hasOwn(changes, "autoRedirect") || Object.hasOwn(changes, "autoRedirectResumeAt"))) ||
      (areaName === "local" && (Object.hasOwn(changes, AUTH_STORAGE_KEY) ||
        Object.hasOwn(changes, CONFIG_CACHE_KEY)))) {
    void updateToolbarStatus();
  }
});
chrome.runtime.onInstalled.addListener(updateToolbarStatus);
chrome.runtime.onStartup.addListener(updateToolbarStatus);
void updateToolbarStatus();

// --- Link redirection switched off for a while ---------------------------------

const REDIRECT_RESUME_ALARM = "resumeLinkRedirection";
let redirectResumePromise = Promise.resolve();

/**
 * Link redirection switched off in the popup stays off until "autoRedirectResumeAt", then
 * turns on again by itself: an alarm at that time (alarms survive the worker being stopped),
 * and a check on every start, so a time that passed while the browser was closed is caught up.
 * An "off" without a time (from an older version or another browser) gets the configured
 * duration from now.
 */
function scheduleRedirectResume() {
  redirectResumePromise = redirectResumePromise.then(async () => {
    const stored = await chrome.storage.sync.get({ autoRedirect: true, autoRedirectResumeAt: null });
    if (stored.autoRedirect !== false) {
      await chrome.alarms.clear(REDIRECT_RESUME_ALARM);
      return;
    }
    let resumeAt = stored.autoRedirectResumeAt;
    if (!Number.isFinite(resumeAt)) {
      let minutes = DEFAULT_REDIRECT_DISABLE_MINUTES;
      try {
        minutes = (await getConfig()).redirection?.disableMinutes ?? minutes;
      } catch {
        /* the default applies */
      }
      resumeAt = Date.now() + minutes * 60000;
      await chrome.storage.sync.set({ autoRedirectResumeAt: resumeAt });
    }
    if (Date.now() >= resumeAt) {
      await chrome.alarms.clear(REDIRECT_RESUME_ALARM);
      await chrome.storage.sync.set({ autoRedirect: true, autoRedirectResumeAt: null });
      return;
    }
    await chrome.alarms.create(REDIRECT_RESUME_ALARM, { when: resumeAt });
  }).catch((error) => {
    console.error("[LinkRemediation] could not schedule turning link redirection on again:", error);
  });
  return redirectResumePromise;
}
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === REDIRECT_RESUME_ALARM) void scheduleRedirectResume();
});
chrome.runtime.onInstalled.addListener(scheduleRedirectResume);
chrome.runtime.onStartup.addListener(scheduleRedirectResume);
void scheduleRedirectResume();

// --- Automatic redirect on navigation --------------------------------------

// Avoid acting twice on the same tab->url within a short window.
const recentlyHandled = new Map(); // tabId -> { url, at }

async function maybeRedirect(details) {
  if (details.frameId !== 0) return; // main frame only
  // Gate on config.json first: only eligible Google links (or sign-in interstitials
  // whose embedded destination is eligible) ever reach the API. `effective` is the
  // unwrapped document URL, or "" when there is nothing remediable here.
  let config;
  try {
    config = await getConfig();
  } catch {
    return; // getConfig() has already logged the cause; nothing can be redirected.
  }
  const effective = effectiveRemediableUrl(details.url, config);
  if (!effective) return;

  try {
    const { autoRedirect } = await getSettings();
    if (!autoRedirect) return;

    const prev = recentlyHandled.get(details.tabId);
    if (prev && prev.url === details.url && Date.now() - prev.at < 5000) return;
    recentlyHandled.set(details.tabId, { url: details.url, at: Date.now() });

    const result = await resolve(effective);
    if (result.found && result.target) {
      try {
        await chrome.tabs.update(details.tabId, { url: result.target });
      } catch {
        /* tab may have closed / navigated away */
      }
    }
  } catch (e) {
    console.warn("[LinkRemediation] automatic redirect skipped:", e && e.message ? e.message : e);
  }
}

// Listeners are registered synchronously at the top level (MV3 requirement so
// the worker is woken for the event). The config.json gate lives inside
// maybeRedirect(), so the eligible-host list is driven entirely by config.json
// and a non-Google navigation is dropped before any API call.
chrome.webNavigation.onBeforeNavigate.addListener(maybeRedirect);
// Google Docs frequently updates the URL via the History API (client-side nav);
// catch those too so a link opened inside an already-loaded Docs tab is handled.
chrome.webNavigation.onHistoryStateUpdated.addListener(maybeRedirect);

// Tidy the per-tab guard when tabs close.
chrome.tabs.onRemoved.addListener((tabId) => recentlyHandled.delete(tabId));

// --- Automatic sign-in ------------------------------------------------------

/**
 * Make sure we have (or obtain) a token, and record the outcome for the popup.
 * getToken(true) tries, in order: cached token -> silent refresh -> silent SSO (no
 * UI) -> interactive window, and allows only one sign-in window at a time. So when
 * a valid refresh token already exists (e.g. after a browser restart) this resolves
 * with NO window; a window only appears when the user genuinely has to sign in.
 * Never throws: resolves to { enabled, token, account, error }.
 */
async function ensureSignedIn() {
  try {
    const r = await getToken(true);
    if (r.token) {
      chrome.storage.local.remove("lastAuthError");
      // A fetch skipped while signed out can run now (if due). recheck: a refresh that
      // started before sign-in may still be in flight and end as "signed_out".
      void refreshConfig({ recheck: true });
    }
    return r;
  } catch (e) {
    const m = String(e && e.message ? e.message : e);
    console.error("[LinkRemediation] sign-in failed:", m);
    chrome.storage.local.set({ lastAuthError: m });
    return { enabled: true, token: null, account: null, error: m };
  }
}

// Kick off sign-in as soon as the worker starts: when the extension is (re)loaded
// or installed, and on every browser startup. If auth is disabled, or a token can
// be obtained silently, this is a no-op with no visible window.
async function autoSignInOnLoad() {
  const cfg = await getAuthConfig();
  if (!cfg.enabled) return;
  await ensureSignedIn();
}
chrome.runtime.onInstalled.addListener(autoSignInOnLoad);
chrome.runtime.onStartup.addListener(autoSignInOnLoad);

// --- Server configuration refresh -------------------------------------------

// On load the cached record decides whether a fetch is due (6 hours + 1-60 minutes after
// the last one); otherwise only the alarm is (re)armed for that time.
function refreshConfigIfDue() {
  void refreshConfig();
}
chrome.runtime.onInstalled.addListener(refreshConfigIfDue);
chrome.runtime.onStartup.addListener(refreshConfigIfDue);
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === CONFIG_REFRESH_ALARM) refreshConfigIfDue();
});

// Earlier versions let users override the API base URL; that setting is no longer
// read, so remove it on install/update to avoid leaving a stale value behind.
chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.sync.remove("apiBase").catch((error) =>
    console.warn("[LinkRemediation] could not remove the legacy apiBase setting:", error));
});

// --- Popup / manual requests ------------------------------------------------

async function reportLink(report) {
  const config = await getConfig();
  if (!config.reporting?.enabled) throw new Error("Link reporting is disabled.");
  const error = validateReportDetails(report);
  if (error) throw new Error(error);
  const auth = await getToken(false);
  if (!auth.enabled || !auth.token)
    throw new Error("Sign in with your Microsoft account before reporting a link.");
  if (!(await getConfig()).reporting?.enabled) throw new Error("Link reporting is disabled.");
  const { apiBase } = await getConfig();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(`${apiBase}/api/remidiation/report`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${auth.token}` },
      body: JSON.stringify({
        reportedUrl: report.reportedUrl, normalizedUrl: report.normalizedUrl,
        resolveAttempted: report.resolveAttempted, resolutionStatus: report.resolutionStatus,
        remarks: report.remarks || null
      }),
      credentials: "omit",
      signal: controller.signal
    });
    if (response.status === 401 || response.status === 403) {
      if (response.status === 401) await invalidateAccessToken(auth.token);
      throw new Error(response.status === 401
        ? "Sign in again before reporting a link."
        : "Reporting was denied. Your account may lack the required permission or email claim.");
    }
    if (response.status !== 201)
      throw new Error(`Report submission was not confirmed (HTTP ${response.status}).`);
    const result = await response.json();
    if (!Number.isSafeInteger(result?.id) || result.id <= 0 || !Number.isFinite(Date.parse(result.reportTime)))
      throw new Error("The API did not confirm the report was saved.");
    return { ok: true, id: result.id };
  } finally {
    clearTimeout(timer);
  }
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg && msg.type === "reportLink") {
    reportLink(msg.report).then(sendResponse, (error) => {
      console.error("[LinkRemediation] link report submission failed.");
      sendResponse({ ok: false, error: error?.name === "AbortError"
        ? "Submission timed out and may have been saved. Avoid submitting a duplicate."
        : error instanceof Error ? error.message : "Report submission could not be confirmed." });
    });
    return true;
  }
  if (msg && msg.type === "clearLinkCache") {
    // Also fetch config.json now, as if its refresh were due (still version-gated).
    clearLinkCache()
      .then(() => refreshConfig({ force: true }))
      .then(
        (config) => sendResponse({ ok: true, config }),
        (error) => sendResponse({ ok: false, error: String(error) })
      );
    return true;
  }
  if (msg && msg.type === "resolve" && msg.url) {
    resolve(msg.url).then(sendResponse, (e) => {
      console.warn("[LinkRemediation] lookup failed:", e && e.message ? e.message : e);
      sendResponse({ target: null, found: false, error: "The lookup failed unexpectedly. Try again." });
    });
    return true; // async response
  }
  if (msg && msg.type === "redirect" && msg.tabId && msg.url) {
    getConfig()
      .then((config) => {
        const url = safeRedirectTarget(msg.url, config);
        if (!url) throw new Error("The migrated target is not a safe HTTPS URL.");
        return chrome.tabs.update(msg.tabId, { url });
      })
      .then(
        () => sendResponse({ ok: true }),
        (e) => sendResponse({ ok: false, error: String(e) })
      );
    return true;
  }
  if (msg && msg.type === "signin") {
    ensureSignedIn().then((r) =>
      sendResponse(r.token || r.enabled === false
        ? { ok: true, account: r.account }
        : { ok: false, error: r.error || "Sign-in did not complete." })
    );
    return true;
  }
  if (msg && msg.type === "ensureAuth") {
    // Popup asks the worker to guarantee a sign-in. Runs in the worker (not the
    // popup) so the auth window surviving the popup closing doesn't abort it.
    ensureSignedIn().then((r) => sendResponse({ ok: !!r.token, account: r.account }));
    return true;
  }
  if (msg && msg.type === "signout") {
    signOut().then(
      () => sendResponse({ ok: true }),
      (error) => sendResponse({ ok: false, error: String(error.message || error) })
    );
    return true;
  }
  if (msg && msg.type === "authStatus") {
    getAuthStatus().then(
      (status) => sendResponse(status),
      (error) => sendResponse({ enabled: true, account: null, error: String(error.message || error) })
    );
    return true;
  }
  return false;
});
