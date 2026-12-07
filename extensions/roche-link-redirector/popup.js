/* popup.js - drives popup.html (Roche Google Link Redirector) */

const $ = (id) => document.getElementById(id);
const els = {
  mainView: $("mainView"),
  troubleshootingView: $("troubleshootingView"),
  helpItem: $("helpItem"),
  helpLinks: $("helpLinks"),
  troubleshootingBtn: $("troubleshootingBtn"),
  troubleshootingBack: $("troubleshootingBack"),
  troubleshootingTitle: $("troubleshootingTitle"),
  forwarding: $("forwarding"),
  forwardingIcon: $("forwardingIcon"),
  forwardingState: $("forwardingState"),
  redirectCountdown: $("redirectCountdown"),
  autoRedirect: $("autoRedirect"),
  saveHint: $("saveHint"),
  status: $("status"),
  statusIcon: $("statusIcon"),
  statusTitle: $("statusTitle"),
  statusText: $("statusText"),
  redirectBtn: $("redirectBtn"),
  retryBtn: $("retryBtn"),
  pageName: $("pageName"),
  detailsToggle: $("detailsToggle"),
  linkDetails: $("linkDetails"),
  currentUrl: $("currentUrl"),
  normalizedUrl: $("normalizedUrl"),
  detailStatus: $("detailStatus"),
  targetRow: $("targetRow"),
  targetUrl: $("targetUrl"),
  reportSection: $("reportSection"),
  reportBtn: $("reportBtn"),
  reportDialog: $("reportDialog"),
  reportRemarks: $("reportRemarks"),
  reportApprove: $("reportApprove"),
  reportClose: $("reportClose"),
  reportStatus: $("reportStatus"),
  checkBtn: $("checkBtn"),
  recheckSection: $("recheckSection"),
  clearCacheBtn: $("clearCacheBtn"),
  cacheHint: $("cacheHint"),
  extensionVersion: $("extensionVersion"),
  apiBase: $("apiBase"),
  authRow: $("authRow"),
  signedOut: $("signedOut"),
  signInBtn: $("signInBtn"),
  signedIn: $("signedIn"),
  accountToggle: $("accountToggle"),
  accountDetails: $("accountDetails"),
  account: $("account"),
  signOutBtn: $("signOutBtn")
};

els.extensionVersion.textContent = `Version: ${chrome.runtime.getManifest().version},\u00a0`;

// Static, trusted SVG markup (never built from page or API data).
const ICONS = {
  check: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="currentColor"/><path d="M7 12.5l3.2 3.2L17 9" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  warning: '<svg viewBox="0 0 24 24"><path d="M12 2L1 21h22z" fill="currentColor"/><path d="M12 9v5M12 17.5v.01" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/></svg>',
  info: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="currentColor"/><path d="M12 11v6M12 7.5v.01" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></svg>',
  error: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="currentColor"/><path d="M8.5 8.5l7 7M15.5 8.5l-7 7" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></svg>',
  progress: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="currentColor"/><path d="M12 7v5l3 2" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
};
const STATUS_ICONS = {
  info: "info", progress: "progress", found: "check", done: "check",
  notfound: "warning", auth: "warning", error: "error"
};

let activeTab = null;
let pendingTarget = null;
let reportEnabled = false;
let reportContext = null;
let reportSnapshot = null;
let checking = false;
let submitting = false;
let reportedUrl = null;
let forwardingOn = true;

function updateReportButton() {
  els.reportBtn.hidden = !reportEnabled || !isReportableUrl(reportContext?.reportedUrl) || !!pendingTarget;
  els.reportBtn.disabled = checking || submitting || reportContext?.reportedUrl === reportedUrl;
  els.reportSection.hidden = els.reportBtn.hidden;
}

// States with nothing to act on: no card, only the status line under "View link details". A
// look-up shows "Checking this link…" only when it takes longer than this.
const QUIET_KINDS = new Set(["info", "progress"]);
const SLOW_LOOKUP_MS = 500;
let slowLookupTimer = null;

/**
 * Show one state of the page check: under "View link details", the technical status line, and
 * the status card (a heading, an optional sentence, and the Try again button for failures) only
 * when there is something to do or know: sign-in, failures, no mapping, a found file, a report.
 * Plain text only.
 */
function setStatus(kind, title, text = "", { retry = false, detail = text || title } = {}) {
  els.detailStatus.textContent = detail;
  els.status.hidden = QUIET_KINDS.has(kind);
  els.status.className = `card ${kind}`;
  els.statusIcon.innerHTML = ICONS[STATUS_ICONS[kind]] ?? ICONS.info;
  els.statusTitle.textContent = title;
  els.statusText.textContent = text;
  els.statusText.hidden = !text;
  els.retryBtn.hidden = !retry;
}

/** The migrated target, with the button to open it; the link details show the address. */
function showFoundTarget(target) {
  if (forwardingOn)
    setStatus("found", "This link has a new location", "Link redirection opens it automatically. You can also open it now.",
      { detail: "Migrated file found." });
  else
    setStatus("found", "This file has moved", "Link redirection is off, so it wasn't opened automatically.",
      { detail: "Migrated file found." });
  els.redirectBtn.hidden = false;
  els.targetUrl.href = target;
  els.targetUrl.textContent = target;
  els.targetRow.hidden = false;
}

/**
 * A short, friendly name for the page ("Gmail", "Google Docs", ...) instead of its address; the
 * full address is under "View link details".
 */
function pageLabel(rawUrl) {
  if (!rawUrl) return "No page";
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    return "This page";
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return "Browser page";
  const host = url.hostname.toLowerCase();
  const path = url.pathname;
  const docs = {
    document: "Google Docs", spreadsheets: "Google Sheets", presentation: "Google Slides",
    forms: "Google Forms", drawings: "Google Drawings", videos: "Google Vids"
  };
  if (host === "docs.google.com") {
    const kind = path.split("/").filter(Boolean).find((part) => Object.hasOwn(docs, part));
    return kind ? docs[kind] : "Google Docs";
  }
  if (host === "mail.google.com") return path.startsWith("/chat") ? "Google Chat" : "Gmail";
  const byHost = {
    "chat.google.com": "Google Chat", "drive.google.com": "Google Drive", "forms.gle": "Google Forms",
    "sites.google.com": "Google Sites", "script.google.com": "Google Apps Script",
    "calendar.google.com": "Google Calendar", "meet.google.com": "Google Meet",
    "accounts.google.com": "Google sign-in", "appsheet.com": "AppSheet", "www.appsheet.com": "AppSheet"
  };
  if (Object.hasOwn(byHost, host)) return byHost[host];
  if (host === "www.google.com" && path.startsWith("/maps")) return path.startsWith("/maps/d/") ? "Google My Maps" : "Google Maps";
  if (host.endsWith("-my.sharepoint.com")) return "OneDrive";
  if (host.endsWith(".sharepoint.com")) return "SharePoint";
  return host.replace(/^www\./, "");
}

/** Show the active page: its friendly name and, in the link details, its full address. */
function showPage(url) {
  els.pageName.textContent = pageLabel(url);
  els.currentUrl.textContent = url || "(no address)";
}

/** Expand or collapse a section controlled by a button (link details, account details). */
function setExpanded(button, panel, open) {
  panel.hidden = !open;
  button.setAttribute("aria-expanded", String(open));
}

/**
 * The Help section: configured links and descriptions, built as text-only DOM nodes.
 * Without entries only this section is hidden; troubleshooting remains available.
 */
function showHelpLinks(config) {
  const links = Array.isArray(config?.help) ? config.help : [];
  els.helpLinks.replaceChildren(...links.map(({ label, url, description }) => {
    const item = document.createElement("li");
    const link = document.createElement("a");
    link.href = url;
    link.target = "_blank";
    link.rel = "noreferrer";
    link.textContent = label;
    item.append(link);
    if (description) {
      const text = document.createElement("p");
      text.className = "item-text";
      text.textContent = description;
      item.append(text);
    }
    return item;
  }));
  els.helpItem.hidden = links.length === 0;
}

/** Retrieve the active browser tab in the current window. */
async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

/** Resolve the active tab's remediable link and show its target or lookup failure. */
async function check() {
  if (checking || submitting || els.reportDialog.open) return;
  checking = true;
  els.checkBtn.disabled = true;
  els.redirectBtn.hidden = true;
  els.targetRow.hidden = true;
  pendingTarget = null;
  reportContext = null;
  updateReportButton();
  try {
    activeTab = await getActiveTab();
    const url = activeTab?.url || "";
    showPage(url);
    const config = await getConfig();
    els.recheckSection.hidden = config.enableRecheckOption !== true;
    showHelpLinks(config);
    reportEnabled = config.reporting?.enabled === true;
    const effective = effectiveRemediableUrl(url, config);
    const candidate = effective || unwrapInterstitial(url, config);
    reportContext = {
      reportedUrl: url, normalizedUrl: normalizeUrl(isReportableUrl(candidate) ? candidate : url),
      resolveAttempted: false, resolutionStatus: "not_attempted"
    };
    if (!effective) {
      reportContext.resolutionStatus = "unsupported_url";
      els.normalizedUrl.textContent = "Not looked up";
      setStatus("info", "No action needed on this page",
        "Link redirection doesn't apply here. You can continue using this page as usual.",
        { detail: "This URL does not match the configured remediation patterns." });
      return;
    }

    const normalized = normalizeUrl(effective);
    els.normalizedUrl.textContent = normalized;
    setStatus("progress", "Checking this link…", "Looking for the file's new location.",
      { detail: "Looking up migrated location…" });
    clearTimeout(slowLookupTimer);
    slowLookupTimer = setTimeout(() => {
      if (checking && els.status.className === "card progress") els.status.hidden = false;
    }, SLOW_LOOKUP_MS);

    let result;
    reportContext.resolveAttempted = true;
    reportContext.resolutionStatus = "resolve_error";
    try {
      result = await chrome.runtime.sendMessage({ type: "resolve", url: effective });
    } catch {
      setStatus("error", "Couldn't check this link", "The extension didn't respond. Try again.",
        { retry: true, detail: "Could not reach the extension worker." });
      return;
    }

    if (!result) {
      setStatus("error", "Couldn't check this link", "The link service didn't respond. Try again.",
        { retry: true, detail: "No response from the API." });
      return;
    }
    if (result.error) {
      if (result.needsAuth) {
        reportContext.resolutionStatus = "auth_required";
        setStatus("auth", "Sign in to check links",
          "Sign in with your Roche account so the new location of this link can be found.",
          { detail: "Sign-in required to look up links." });
        await refreshAuthUi();
        return;
      }
      setStatus("error", "Couldn't check this link", `The link service returned an error: ${result.error}`,
        { retry: true, detail: `Lookup failed: ${result.error}` });
      return;
    }
    const target = result.found ? safeRedirectTarget(result.target, config) : null;
    if (target) {
      pendingTarget = target;
      showFoundTarget(target);
    } else {
      reportContext.resolutionStatus = "not_found";
      setStatus("notfound", "No new location found",
        "This link isn't in the list of moved files. If you think it should be, report it below.",
        { detail: "No migrated file is mapped for this link." });
    }
  } catch {
    console.error("[LinkRemediation] could not check the current page.");
    setStatus("error", "Couldn't check this page",
      "The page or the extension settings couldn't be loaded. Try again.",
      { retry: true, detail: "Could not load the current page or remediation configuration." });
  } finally {
    checking = false;
    clearTimeout(slowLookupTimer);
    els.checkBtn.disabled = false;
    updateReportButton();
  }
}

els.reportBtn.addEventListener("click", () => {
  if (els.reportBtn.hidden || els.reportBtn.disabled || !reportContext) return;
  reportSnapshot = { ...reportContext };
  els.reportRemarks.value = "";
  els.reportStatus.textContent = "";
  els.reportDialog.showModal();
  els.reportRemarks.focus();
});

els.reportClose.addEventListener("click", () => {
  if (!submitting) els.reportDialog.close();
});
els.reportDialog.addEventListener("cancel", (event) => {
  if (submitting) event.preventDefault();
});
els.reportApprove.addEventListener("click", async () => {
  if (submitting || !reportSnapshot) return;
  const error = validateReportRemarks(els.reportRemarks.value);
  if (error) { els.reportStatus.textContent = error; return; }
  submitting = true;
  els.reportApprove.disabled = true;
  els.reportClose.disabled = true;
  els.reportRemarks.disabled = true;
  els.reportStatus.textContent = "submitting...";
  updateReportButton();
  try {
    const result = await chrome.runtime.sendMessage({
      type: "reportLink", report: { ...reportSnapshot, remarks: els.reportRemarks.value }
    });
    if (!result?.ok) throw new Error(result?.error || "The worker did not confirm report submission.");
    reportedUrl = reportSnapshot.reportedUrl;
    els.reportDialog.close();
    showView("main", els.troubleshootingBtn);
    setStatus("done", "Thanks, your report was sent", "The link was sent to the administrators for review.",
      { detail: "Link reported." });
  } catch (error) {
    console.error("[LinkRemediation] link report could not be confirmed.");
    els.reportStatus.textContent = error.message || "Report submission could not be confirmed.";
  } finally {
    submitting = false;
    els.reportApprove.disabled = false;
    els.reportClose.disabled = false;
    els.reportRemarks.disabled = false;
    updateReportButton();
  }
});

// Ask the worker to redirect the active tab to the resolved target, then close the popup.
els.redirectBtn.addEventListener("click", async () => {
  if (pendingTarget && activeTab) {
    await chrome.runtime.sendMessage({ type: "redirect", tabId: activeTab.id, url: pendingTarget });
    window.close();
  }
});

els.retryBtn.addEventListener("click", check);

els.detailsToggle.addEventListener("click", () => {
  const open = els.linkDetails.hidden;
  setExpanded(els.detailsToggle, els.linkDetails, open);
  els.detailsToggle.textContent = open ? "Hide link details" : "View link details";
});

// --- Help ------------------------------------------------------------------

/** Show one view of the popup; the sub-page's heading takes the focus, Back returns it to its button. */
function showView(name, returnFocus) {
  els.mainView.hidden = name !== "main";
  els.troubleshootingView.hidden = name !== "troubleshooting";
  if (name === "troubleshooting") els.troubleshootingTitle.focus?.();
  else returnFocus?.focus?.();
}
els.troubleshootingBtn.addEventListener("click", () => showView("troubleshooting"));
els.troubleshootingBack.addEventListener("click", () => showView("main", els.troubleshootingBtn));

// Re-check from Troubleshooting: go back to the main view, where the result is shown.
els.checkBtn.addEventListener("click", () => {
  if (els.recheckSection.hidden) return;
  showView("main", els.troubleshootingBtn);
  return check();
});

// --- auth -------------------------------------------------------------------

let authEnabled = false;
let signedIn = false;

/**
 * On popup load: if auth is enabled but nobody is signed in yet, ask the SERVICE
 * WORKER to sign in (type:"ensureAuth"). It runs getToken(true) — silent first,
 * then an interactive window only if needed. We delegate to the worker (instead of
 * calling getToken here) because opening the popup and then the Entra window makes
 * the popup lose focus and close, which would abort a flow started in the popup.
 * The worker keeps running, completes the sign-in, and persists the token; the
 * next authStatus read then reflects the signed-in account.
 */
async function autoSignIn() {
  let status;
  try {
    status = await chrome.runtime.sendMessage({ type: "authStatus" });
  } catch {
    status = null;
  }
  if (!status || !status.enabled || status.account) return;
  try {
    await chrome.runtime.sendMessage({ type: "ensureAuth" });
  } catch {
    /* popup may have closed while the worker finishes the sign-in; ignore */
  }
}

/**
 * Reflect the worker's sign-in state: "You are currently not signed in" with Sign in, or
 * "Signed in with your Roche account" with Account details (email and Sign out) to expand.
 */
async function refreshAuthUi() {
  let status;
  try {
    status = await chrome.runtime.sendMessage({ type: "authStatus" });
  } catch {
    status = null;
  }
  authEnabled = !!(status && status.enabled);
  signedIn = !!(authEnabled && status.account);
  if (!authEnabled) {
    els.authRow.hidden = true;
    return;
  }
  els.authRow.hidden = false;
  els.signedOut.hidden = signedIn;
  els.signedIn.hidden = !signedIn;
  if (status.error) setStatus("error", "Sign-in problem", `Authentication error: ${status.error}`);
  if (signedIn) {
    els.account.textContent = status.account;
    chrome.storage.local.remove("lastAuthError");
  } else {
    els.account.textContent = "";
    els.accountDetails.hidden = true;
    try {
      const { lastAuthError } = await chrome.storage.local.get("lastAuthError");
      if (lastAuthError) setStatus("error", "Sign-in problem", `Sign-in error: ${lastAuthError}`);
    } catch {
      /* ignore */
    }
  }
}

// Sign in or out through the worker (by the state, not the button), refresh, and look up again.
async function toggleSignIn() {
  els.signInBtn.disabled = true;
  els.signOutBtn.disabled = true;
  try {
    if (signedIn) {
      const r = await chrome.runtime.sendMessage({ type: "signout" });
      if (r && !r.ok) setStatus("error", "Sign-out problem", `Sign-out failed: ${r.error}`);
    } else {
      const r = await chrome.runtime.sendMessage({ type: "signin" });
      if (r && !r.ok) setStatus("error", "Sign-in problem", `Sign-in failed: ${r.error}`);
    }
  } finally {
    els.signInBtn.disabled = false;
    els.signOutBtn.disabled = false;
  }
  await refreshAuthUi();
  check();
}
els.signInBtn.addEventListener("click", toggleSignIn);
els.signOutBtn.addEventListener("click", toggleSignIn);

els.accountToggle.addEventListener("click", () =>
  setExpanded(els.accountToggle, els.accountDetails, els.accountDetails.hidden));

// --- settings ---------------------------------------------------------------

/** "Link redirection: On" with a check, or "Off" with a warning sign and the time left. */
function showForwarding(on, resumeAt = null) {
  forwardingOn = on;
  redirectResumeAt = on ? null : resumeAt;
  els.autoRedirect.checked = on;
  els.forwardingState.textContent = on ? "On" : "Off";
  els.forwarding.className = `forwarding ${on ? "on" : "off"}`;
  els.forwardingIcon.innerHTML = on ? ICONS.check : ICONS.warning;
  updateCountdown();
}

// Switched off: "Disabled for N minutes", counting down; at zero it shows On again (the worker
// turns the stored setting on at the same time, also when the popup is closed).
let redirectResumeAt = null;
let redirectDisableMinutes = DEFAULT_REDIRECT_DISABLE_MINUTES;
let countdownTimer = null;

/** "Disabled for 1 minute" / "Disabled for 25 minutes": whole minutes left, rounded up. */
function countdownText(msLeft) {
  const minutes = Math.max(1, Math.ceil(msLeft / 60000));
  return `Disabled for ${minutes} minute${minutes === 1 ? "" : "s"}`;
}

function updateCountdown() {
  clearTimeout(countdownTimer);
  if (forwardingOn || !Number.isFinite(redirectResumeAt)) {
    els.redirectCountdown.hidden = true;
    els.redirectCountdown.textContent = "";
    return;
  }
  const msLeft = redirectResumeAt - Date.now();
  if (msLeft <= 0) {
    // Time is up: on again. The worker does the same; writing it here too is harmless.
    showForwarding(true);
    if (pendingTarget) showFoundTarget(pendingTarget);
    chrome.storage.sync.set({ autoRedirect: true, autoRedirectResumeAt: null }).catch(() => {});
    return;
  }
  const text = countdownText(msLeft);
  if (els.redirectCountdown.textContent !== text) els.redirectCountdown.textContent = text;
  els.redirectCountdown.hidden = false;
  // Next update when the rounded-up minute changes (at most a minute away).
  countdownTimer = setTimeout(updateCountdown, (msLeft % 60000) || 60000);
}

let saveTimer = null;
/** Briefly confirm a saved setting, replacing any previous confirmation timer. */
function flashSaved() {
  els.saveHint.textContent = "Saved.";
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => (els.saveHint.textContent = ""), 1500);
}

/** Show the configured API endpoint (read-only) and the link redirection setting. */
async function loadSettings() {
  const s = await getSettings();
  els.apiBase.textContent = `ServiceUrl: ${s.apiBase}`;
  els.apiBase.title = `ServiceUrl: ${s.apiBase}`;
  showForwarding(s.autoRedirect, s.resumeAt);
}

/** How long Off lasts: config.json redirection.disableMinutes (the default when it cannot be read). */
async function loadDisableMinutes() {
  try {
    redirectDisableMinutes = (await getConfig()).redirection?.disableMinutes ?? DEFAULT_REDIRECT_DISABLE_MINUTES;
  } catch {
    redirectDisableMinutes = DEFAULT_REDIRECT_DISABLE_MINUTES;
  }
}

// Persist the link redirection setting: Off lasts the configured minutes, then turns on again.
// On failure restore the switch so it shows the setting that is actually in effect.
els.autoRedirect.addEventListener("change", async () => {
  const wanted = els.autoRedirect.checked;
  const previous = { on: forwardingOn, resumeAt: redirectResumeAt };
  const resumeAt = wanted ? null : Date.now() + redirectDisableMinutes * 60000;
  clearTimeout(saveTimer);
  els.saveHint.textContent = "";
  try {
    await chrome.storage.sync.set({ autoRedirect: wanted, autoRedirectResumeAt: resumeAt });
    showForwarding(wanted, resumeAt);
    if (pendingTarget) showFoundTarget(pendingTarget);
    flashSaved();
  } catch (error) {
    console.error("[LinkRemediation] failed to save the auto-redirect setting:", error);
    showForwarding(previous.on, previous.resumeAt);
    els.saveHint.textContent = "Could not save. Try again.";
  }
});

// Clear the worker's link caches (settings and sign-in data stay intact) and fetch a
// fresh config.json, which is applied only if its version is newer.
const CONFIG_REFRESH_MESSAGES = {
  updated: "Configuration updated.",
  current: "Configuration is up to date.",
  signed_out: "Sign in to refresh the configuration.",
  failed: "Configuration could not be refreshed; the current one is kept."
};
els.clearCacheBtn.addEventListener("click", async () => {
  els.clearCacheBtn.disabled = true;
  els.cacheHint.textContent = "Clearing link cache...";
  try {
    const result = await chrome.runtime.sendMessage({ type: "clearLinkCache" });
    if (!result || !result.ok)
      throw new Error(result?.error || "The extension worker did not confirm the cache was cleared.");
    const config = CONFIG_REFRESH_MESSAGES[result.config];
    els.cacheHint.textContent = config ? `Link cache cleared. ${config}` : "Link cache cleared.";
  } catch (error) {
    console.error("[LinkRemediation] failed to clear link cache:", error);
    els.cacheHint.textContent = "Could not clear the link cache. Try again.";
  } finally {
    els.clearCacheBtn.disabled = false;
  }
});

// --- init -------------------------------------------------------------------

/** Load settings and account state, then display and check the active tab's page. */
(async function init() {
  setStatus("progress", "Checking this page…");
  await loadDisableMinutes();
  try {
    await loadSettings();
  } catch (error) {
    console.error("[LinkRemediation] could not load the extension settings:", error);
    els.saveHint.textContent = "Could not load the extension settings. Try again.";
  }
  await autoSignIn();
  await refreshAuthUi();
  try {
    activeTab = await getActiveTab();
  } catch {
    activeTab = null;
  }
  showPage(activeTab?.url || "");
  check();
})();
