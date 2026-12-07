/*
 * common.js - shared config loader + URL normalization.
 * Loaded by the service worker via importScripts() and by the popup via <script>.
 *
 * The normalizeUrl() logic MUST stay in lock-step with the server's
 * src/LinkRemediation.Core/UrlNormalizer.cs, otherwise lookups miss.
 * Rules: lower-case scheme+host, drop default port, strip a single trailing
 * slash, DROP query string + fragment (e.g. "?gid=0#gid=0"; except the My Maps mid
 * and the Drive open/uc id), and collapse
 * Google Docs/Drive URLs to the document-ID root (so /edit, /view, /preview,
 * /copy and the bare id all resolve to the same stored mapping).
 *
 * Environment-specific values (API base URL, Entra sign-in settings) come from the
 * packaged env.json, which build pipelines replace per environment.
 *
 * The set of eligible Google hosts + path prefixes is NOT hardcoded here. It comes
 * from config.json: the packaged copy, replaced by the API's copy (<apiBase>/config/
 * config.json, fetched with the user's token every 6-7 hours) whenever that one has a
 * higher "version". We only call the API for matching URLs, avoiding needless traffic.
 *
 * Some Google links first bounce through a sign-in / interstitial page that carries
 * the REAL destination in a query parameter, e.g.
 *   https://accounts.google.com/v3/signin/identifier?continue=<docUrl>&followup=<docUrl>&...
 * unwrapInterstitial() peels those wrappers (config-driven, see "interstitials" in
 * config.json) so we remediate the embedded document URL instead of the login page.
 */

// Per-environment settings packaged with the extension (replaced by CI/CD per environment).
const ENVIRONMENT_FILE = "env.json";
const CONFIG_CACHE_KEY = "remoteConfigCacheV2";
const LEGACY_CONFIG_CACHE_KEY = "remoteConfigCacheV1";
const CONFIG_REFRESH_ALARM = "configRefresh";
const CONFIG_REFRESH_INTERVAL_MS = 6 * 60 * 60 * 1000;
const CONFIG_REFRESH_JITTER_MIN_MS = 1 * 60 * 1000;
const CONFIG_REFRESH_JITTER_MAX_MS = 60 * 60 * 1000;
const CONFIG_RETRY_MIN_MS = 15 * 60 * 1000;
const CONFIG_FETCH_TIMEOUT_MS = 10 * 1000;

let _environmentPromise = null;
let _configPromise = null;
let _memoryConfig = null;
let _refreshPromise = null;

/** Fetch JSON without credentials, rejecting unsuccessful HTTP responses. */
async function _fetchJson(url) {
  const resp = await fetch(url, { credentials: "omit" });
  if (!resp.ok) throw new Error(`config request HTTP ${resp.status}`);
  return resp.json();
}

/** Require a GUID-shaped Entra identifier. */
function _isGuid(value) {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

/**
 * Validate env.json: { apiBase, auth: { enabled, tenantId, clientId, scopes } }.
 * The API host must also be listed in manifest.json host_permissions.
 */
function _compileEnvironment(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw new Error(`${ENVIRONMENT_FILE} must be a JSON object`);
  let apiBase;
  try {
    apiBase = new URL(raw.apiBase);
  } catch {
    throw new Error(`${ENVIRONMENT_FILE} apiBase must be an absolute URL`);
  }
  if (apiBase.protocol !== "https:" || apiBase.username || apiBase.password || apiBase.search || apiBase.hash)
    throw new Error(`${ENVIRONMENT_FILE} apiBase must be an HTTPS URL without credentials, query or fragment`);

  const auth = raw.auth;
  if (!auth || typeof auth !== "object" || Array.isArray(auth) || typeof auth.enabled !== "boolean")
    throw new Error(`${ENVIRONMENT_FILE} auth requires a boolean enabled`);
  if (auth.enabled && (!_isGuid(auth.tenantId) || !_isGuid(auth.clientId) ||
      !Array.isArray(auth.scopes) || !auth.scopes.length ||
      !auth.scopes.every((scope) => typeof scope === "string" && scope.trim())))
    throw new Error(`${ENVIRONMENT_FILE} auth requires GUID tenantId and clientId and a non-empty scopes list`);

  const base = apiBase.toString().replace(/\/+$/, "");
  return Object.freeze({
    apiBase: base,
    configUrl: `${base}/config/config.json`,
    auth: Object.freeze(auth.enabled
      ? { enabled: true, tenantId: auth.tenantId, clientId: auth.clientId, scopes: Object.freeze([...auth.scopes]) }
      : { enabled: false })
  });
}

/** Packaged environment settings (env.json), loaded once and validated. */
function getEnvironment() {
  if (!_environmentPromise) {
    _environmentPromise = _fetchJson(chrome.runtime.getURL(ENVIRONMENT_FILE))
      .then(_compileEnvironment)
      .catch((error) => {
        _environmentPromise = null;
        console.error(`[LinkRemediation] ${ENVIRONMENT_FILE} is missing or invalid:`, error);
        throw error;
      });
  }
  return _environmentPromise;
}

/**
 * Validate raw configuration and compile URL rules for runtime matching. The API base
 * and sign-in settings come from the environment, never from config.json.
 */
function _compileConfig(raw, environment = null) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw new Error("config response must be a JSON object");
  if (!Number.isSafeInteger(raw.version) || raw.version < 1)
    throw new Error("config version must be a positive integer");

  const rules = (raw.rules || [])
    .filter((r) => r && r.host && r.pathPattern)
    .map((r) => ({
      host: String(r.host).toLowerCase(),
      path: new RegExp(r.pathPattern)
    }));
  const interstitials = (raw.interstitials || [])
    .filter((r) => r && r.host && Array.isArray(r.params) && r.params.length)
    .map((r) => ({
      host: String(r.host).toLowerCase(),
      params: r.params.map(String)
    }));

  const cacheSettings = { positiveTtlMinutes: 10, negativeTtlMinutes: 1 };
  const cache = raw.cache;
  if (cache !== undefined && (!cache || typeof cache !== "object" || Array.isArray(cache))) {
    console.warn("[LinkRemediation] invalid cache settings; using default TTLs.");
  } else {
    for (const key of Object.keys(cacheSettings)) {
      const value = cache?.[key];
      if (value === undefined) continue;
      if (Number.isSafeInteger(value) && value > 0 && Number.isSafeInteger(value * 60 * 1000)) {
        cacheSettings[key] = value;
      } else {
        console.warn(`[LinkRemediation] invalid cache.${key}; using default TTL.`);
      }
    }
  }

  const telemetry = raw.cacheTelemetry || {};
  if (raw.enableRecheckOption !== undefined && typeof raw.enableRecheckOption !== "boolean")
    throw new Error("enableRecheckOption must be a boolean");
  const reporting = raw.reporting === undefined ? {} : raw.reporting;
  if (!reporting || typeof reporting !== "object" || Array.isArray(reporting) ||
      (reporting.enabled !== undefined && typeof reporting.enabled !== "boolean"))
    throw new Error("reporting requires a boolean enabled");
  if ((telemetry.enabled !== undefined && typeof telemetry.enabled !== "boolean") ||
      (telemetry.flushIntervalMinutes !== undefined &&
       (!Number.isInteger(telemetry.flushIntervalMinutes) ||
        telemetry.flushIntervalMinutes < 1 || telemetry.flushIntervalMinutes > 60))) {
    throw new Error("cacheTelemetry requires a boolean enabled and a flushIntervalMinutes between 1 and 60");
  }
  // How long link redirection stays off after the user switches it off; then it turns on again.
  const redirection = raw.redirection === undefined ? {} : raw.redirection;
  if (!redirection || typeof redirection !== "object" || Array.isArray(redirection) ||
      (redirection.disableMinutes !== undefined &&
       (!Number.isInteger(redirection.disableMinutes) || redirection.disableMinutes < 1 || redirection.disableMinutes > 1440)))
    throw new Error("redirection.disableMinutes must be a whole number of minutes between 1 and 1440");

  // Help links and optional descriptions, in display order.
  const help = raw.help === undefined ? [] : raw.help;
  if (!Array.isArray(help))
    throw new Error("help must be an array of { label, url, description }");
  const helpLinks = help.map((entry, index) => {
    const label = typeof entry?.label === "string" ? entry.label.trim() : "";
    if (!label || label.length > 100)
      throw new Error(`help[${index}].label must be text of 1-100 characters`);
    if (entry.description !== undefined && typeof entry.description !== "string")
      throw new Error(`help[${index}].description must be text`);
    const description = entry.description?.trim() ?? "";
    let url;
    try {
      url = new URL(entry.url);
    } catch {
      throw new Error(`help[${index}].url must be an https URL`);
    }
    if (url.protocol !== "https:" || url.username || url.password)
      throw new Error(`help[${index}].url must be an https URL`);
    return { label, url: url.href, description };
  });

  return {
    version: raw.version,
    enableRecheckOption: raw.enableRecheckOption === true,
    apiBase: environment?.apiBase ?? null,
    rules,
    interstitials,
    auth: environment?.auth ?? null,
    reporting: { enabled: reporting.enabled === true },
    cache: cacheSettings,
    cacheTelemetry: {
      enabled: telemetry.enabled === true,
      flushIntervalMinutes: telemetry.flushIntervalMinutes ?? 60
    },
    help: helpLinks,
    redirection: { disableMinutes: redirection.disableMinutes ?? DEFAULT_REDIRECT_DISABLE_MINUTES }
  };
}

/** True when the cached record says a server fetch is due (or there is no usable record). */
function _isConfigRefreshDue(entry, now = Date.now()) {
  if (!entry) return true;
  // A time far beyond the longest interval means the clock moved backwards.
  return now >= entry.nextRefreshAt ||
    entry.nextRefreshAt > now + CONFIG_REFRESH_INTERVAL_MS + CONFIG_REFRESH_JITTER_MAX_MS;
}

/** Next regular fetch: 6 hours plus a random 1-60 minutes, spreading clients over time. */
function _nextConfigRefresh(now = Date.now()) {
  return now + CONFIG_REFRESH_INTERVAL_MS + CONFIG_REFRESH_JITTER_MIN_MS +
    Math.random() * (CONFIG_REFRESH_JITTER_MAX_MS - CONFIG_REFRESH_JITTER_MIN_MS);
}

/** Retry after a failed fetch: 15 minutes, doubling per consecutive failure, at most 6 hours. */
function _configRetryAt(failures, now = Date.now()) {
  return now + Math.min(CONFIG_REFRESH_INTERVAL_MS, CONFIG_RETRY_MIN_MS * 2 ** Math.min(failures - 1, 5));
}

/**
 * Read the cached server configuration record, discarding invalid entries.
 * Returns { entry, config } (config is null when only fetch timing is recorded) or null.
 */
async function _readConfigCache(environment) {
  try {
    const stored = await chrome.storage.local.get(CONFIG_CACHE_KEY);
    const entry = stored[CONFIG_CACHE_KEY];
    if (!entry) return null;
    const optionalTime = (value) => value === null || (Number.isFinite(value) && value >= 0);
    if (entry.sourceUrl !== environment.configUrl
        || !Number.isFinite(entry.nextRefreshAt)
        || !optionalTime(entry.lastRetrievedAt)
        || !Number.isSafeInteger(entry.failures) || entry.failures < 0) {
      console.warn("[LinkRemediation] discarding mismatched or invalid configuration cache metadata");
      await chrome.storage.local.remove(CONFIG_CACHE_KEY);
      return null;
    }
    return { entry, config: entry.configuration ? _compileConfig(entry.configuration, environment) : null };
  } catch (error) {
    console.warn("[LinkRemediation] ignoring invalid configuration cache:", error);
    try {
      await chrome.storage.local.remove(CONFIG_CACHE_KEY);
    } catch {
      /* ignore cache cleanup failure */
    }
    return null;
  }
}

/** Persist the configuration cache record, logging storage failures. */
async function _writeConfigCache(entry) {
  try {
    await chrome.storage.local.set({ [CONFIG_CACHE_KEY]: entry });
  } catch (error) {
    console.warn("[LinkRemediation] unable to persist configuration cache:", error);
  }
}

/**
 * Initial in-memory configuration: the packaged config.json, replaced by the cached
 * server configuration only when that has a higher version (so an extension update
 * that ships a newer configuration wins over an older cache). Never contacts the API.
 */
async function _loadConfig() {
  const environment = await getEnvironment();
  const packaged = _compileConfig(await _fetchJson(chrome.runtime.getURL("config.json")), environment);
  chrome.storage.local.remove(LEGACY_CONFIG_CACHE_KEY).catch(() => {});
  const cached = await _readConfigCache(environment);
  return cached?.config && cached.config.version > packaged.version ? cached.config : packaged;
}

/** Current configuration (memory, then packaged/cached). Never waits on the network. */
function getConfig() {
  if (_memoryConfig) return Promise.resolve(_memoryConfig);
  if (!_configPromise) {
    _configPromise = _loadConfig()
      .then((config) => {
        if (!_memoryConfig) _memoryConfig = config;
        return _memoryConfig;
      })
      .catch((error) => {
        console.error("[LinkRemediation] configuration unavailable:", error);
        throw error;
      })
      .finally(() => {
        _configPromise = null;
      });
  }
  return _configPromise;
}

/** Arm the refresh alarm for `when` (at least one minute ahead), unless it already is. */
async function _scheduleConfigRefresh(when) {
  try {
    const target = Math.max(when, Date.now() + 60 * 1000);
    const existing = await chrome.alarms.get(CONFIG_REFRESH_ALARM);
    if (existing && Math.abs(existing.scheduledTime - target) < 1000) return;
    await chrome.alarms.create(CONFIG_REFRESH_ALARM, { when: target });
  } catch (error) {
    console.warn("[LinkRemediation] could not schedule the configuration refresh:", error);
  }
}

/** Record a failed fetch: keep the configuration, back off the next attempt. */
async function _recordConfigFailure(environment, cached, error) {
  const failures = (cached?.entry.failures ?? 0) + 1;
  const entry = {
    sourceUrl: environment.configUrl,
    configuration: cached?.entry.configuration ?? null,
    version: cached?.entry.version ?? null,
    etag: cached?.entry.etag ?? null,
    lastRetrievedAt: cached?.entry.lastRetrievedAt ?? null,
    failures,
    nextRefreshAt: _configRetryAt(failures)
  };
  await _writeConfigCache(entry);
  await _scheduleConfigRefresh(entry.nextRefreshAt);
  console.warn("[LinkRemediation] configuration refresh failed; keeping the current configuration:", error);
}

/**
 * Fetch config.json from the API when due (or when forced), with the user's token.
 * Not signed in: no request. A response replaces the configuration (memory and cache)
 * only when its version is higher than the one in memory. `force` ignores the schedule
 * and the ETag but not the version rule.
 * Returns "not_due" | "signed_out" | "updated" | "current" | "failed". Never throws.
 */
async function _refreshConfig(force) {
  let environment;
  try {
    environment = await getEnvironment();
  } catch {
    return "failed";
  }
  let cached = null;
  try {
    const current = await getConfig();
    cached = await _readConfigCache(environment);
    if (!force && !_isConfigRefreshDue(cached?.entry)) {
      await _scheduleConfigRefresh(cached.entry.nextRefreshAt);
      return "not_due";
    }

    const headers = {};
    let token = null;
    if (environment.auth.enabled) {
      if (!(await getSignedInAccount())) return "signed_out";
      const auth = await getToken(false);
      if (auth.enabled && !auth.token) return "signed_out";
      token = auth.token;
      if (token) headers.Authorization = `Bearer ${token}`;
    }
    if (!force && cached?.entry.etag) headers["If-None-Match"] = cached.entry.etag;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), CONFIG_FETCH_TIMEOUT_MS);
    let resp;
    let raw;
    try {
      resp = await fetch(environment.configUrl, { credentials: "omit", cache: "no-cache", headers, signal: controller.signal });
      if (resp.ok) raw = await resp.json();
    } finally {
      clearTimeout(timer);
    }

    if (resp.status === 401 && token) await invalidateAccessToken(token);
    if (resp.status === 304 && !cached)
      throw new Error("config server returned 304 without a cached configuration");
    if (resp.status !== 304 && !resp.ok) throw new Error(`config request HTTP ${resp.status}`);

    const now = Date.now();
    const entry = {
      sourceUrl: environment.configUrl,
      configuration: cached?.entry.configuration ?? null,
      version: cached?.entry.version ?? null,
      etag: resp.status === 304 ? cached.entry.etag : resp.headers.get("ETag"),
      lastRetrievedAt: now,
      failures: 0,
      nextRefreshAt: _nextConfigRefresh(now)
    };
    let result = "current";
    if (resp.status !== 304) {
      const config = _compileConfig(raw, environment);
      if (config.version > (_memoryConfig ?? current).version) {
        entry.configuration = raw;
        entry.version = config.version;
        _memoryConfig = config;
        result = "updated";
      }
    }
    await _writeConfigCache(entry);
    await _scheduleConfigRefresh(entry.nextRefreshAt);
    return result;
  } catch (error) {
    await _recordConfigFailure(environment, cached, error);
    return "failed";
  }
}

/**
 * Refresh the server configuration if due; concurrent calls share one attempt.
 * `recheck` waits for an attempt already in flight and then checks again, so a caller
 * whose state changed meanwhile (e.g. just signed in) is not handed a stale result.
 */
function refreshConfig({ force = false, recheck = false } = {}) {
  if (!_refreshPromise) {
    _refreshPromise = _refreshConfig(force).finally(() => {
      _refreshPromise = null;
    });
  } else if (force || recheck) {
    return _refreshPromise.then(() => refreshConfig({ force }));
  }
  return _refreshPromise;
}

/** Canonicalize a URL to its lookup form (the API also converts it to the migration-log form). Never throws. */
function normalizeUrl(raw) {
  if (!raw) return "";
  const value = String(raw).trim();
  let u;
  try {
    u = new URL(value);
  } catch {
    return value.toLowerCase();
  }
  const scheme = u.protocol.replace(/:$/, "").toLowerCase();
  const host = u.hostname.toLowerCase();
  // new URL() leaves .port empty for the scheme's default port, so a present
  // port is by definition non-default.
  const port = u.port ? `:${u.port}` : "";
  let path = u.pathname; // case-preserving (Google/SharePoint ids are case-sensitive)
  if (path.length > 1 && path.endsWith("/")) path = path.replace(/\/+$/, "");
  if (path === "/") path = "";
  if (isDriveQueryIdPath(host, path)) {
    // drive.google.com/open?id={ID} and /uc?[export=download&]id={ID}: keep only the ID, as the file form.
    const id = googleDriveQueryId(u.search);
    return id
      ? `${scheme}://${host}${port}/file/d/${id}`
      : `${scheme}://${host}${port}${path}`;
  }
  if (isGoogleMapsPath(host, path)) {
    const id = googleMapId(u.search);
    return id
      ? `${scheme}://${host}${port}/maps/d/viewer?mid=${id}`
      : `${scheme}://${host}${port}${path}${u.search}`;
  }
  path = canonicalizeGooglePath(host, path);
  return `${scheme}://${host}${port}${path}`;
}

// Account selection and view state do not change a document's identity.
const GOOGLE_DOCS_PATH = /^\/(document|spreadsheets|presentation|videos|drawings)\/(?:u\/[0-9]+\/)?d\/([^/]+)/;
// docs.google.com/forms/d/{id} and /forms/d/e/{publishedId} -> their id roots
const GOOGLE_FORMS_PATH = /^\/forms\/(?:u\/[0-9]+\/)?d\/(e\/)?([^/]+)/;
// forms.gle/{code}[/...] -> /{code}
const GOOGLE_FORMS_SHORT_PATH = /^\/([^/]+)/;
// drive.google.com/file/d/{id}[/...] -> /file/d/{id}
const GOOGLE_DRIVE_PATH = /^\/file\/(?:u\/[0-9]+\/)?d\/([^/]+)/;
const GOOGLE_EDITOR_PATH = /^\/(?:u\/[0-9]+\/)?d\/([^/]+)/;
// drive.google.com folder links, either shape, -> /drive/folders/{id}
//   /drive/folders/{id}[/...]  (live browser URL)
//   /folder/d/{id}[/...]       (migration-log export form)
const GOOGLE_DRIVE_FOLDER_PATH = /^\/(?:drive\/folders|folder\/d)\/([^/]+)/;
// Account-qualified Shared Drive folder links -> /drive/folders/{id}
const GOOGLE_DRIVE_ACCOUNT_FOLDER_PATH = /^\/drive\/u\/[^/]+\/folders\/([^/]+)/;

function isGoogleMapsPath(host, path) {
  return host === "www.google.com" && /^\/maps\/d\/(viewer|edit)$/.test(path);
}

function isDriveQueryIdPath(host, path) {
  return host === "drive.google.com" && /^(?:\/a\/[^/]+)?\/(open|uc)$/.test(path);
}

/**
 * The ID of the first id= parameter, cut at the first character an ID cannot contain
 * ("id=1AbC/edit?usp=x" gives "1AbC"); null when absent or the placeholder "0".
 * MUST mirror GoogleDriveQueryId() in UrlNormalizer.cs.
 */
function googleDriveQueryId(query) {
  for (const part of query.replace(/^\?/, "").split("&")) {
    const separator = part.indexOf("=");
    if (separator < 0 || part.slice(0, separator) !== "id") continue;
    const id = /^[A-Za-z0-9_-]+/.exec(part.slice(separator + 1));
    return id && id[0] !== "0" ? id[0] : null;
  }
  return null;
}

/** Accept one literal map ID; ambiguous/encoded identities are not remediable. */
function googleMapId(query) {
  const ids = query.replace(/^\?/, "").split("&")
    .filter((part) => part.split("=", 1)[0] === "mid")
    .map((part) => part.includes("=") ? part.slice(part.indexOf("=") + 1) : "");
  return ids.length === 1 && /^[A-Za-z0-9_-]+$/.test(ids[0]) ? ids[0] : null;
}

/**
 * Truncate a Google Docs/Drive path to its document-ID root. Non-Google hosts
 * and unrecognized paths are returned unchanged.
 * MUST mirror CanonicalizeGooglePath() in server UrlNormalizer.cs.
 */
function canonicalizeGooglePath(host, path) {
  if (host === "docs.google.com") {
    const form = GOOGLE_FORMS_PATH.exec(path);
    if (form) return `/forms/d/${form[1] || ""}${form[2]}`;
    const m = GOOGLE_DOCS_PATH.exec(path);
    if (m) return `/${m[1]}/d/${m[2]}`;
  } else if (host === "forms.gle") {
    const form = GOOGLE_FORMS_SHORT_PATH.exec(path);
    if (form) return `/${form[1]}`;
  } else if (host === "sites.google.com" || host === "script.google.com") {
    const editor = GOOGLE_EDITOR_PATH.exec(path);
    if (editor) return `/d/${editor[1]}`;
  } else if (host === "drive.google.com") {
    const f = GOOGLE_DRIVE_PATH.exec(path);
    if (f) return `/file/d/${f[1]}`;
    const accountFolder = GOOGLE_DRIVE_ACCOUNT_FOLDER_PATH.exec(path);
    if (accountFolder) return `/drive/folders/${accountFolder[1]}`;
    const d = GOOGLE_DRIVE_FOLDER_PATH.exec(path);
    if (d) return `/drive/folders/${d[1]}`;
  }
  return path;
}

/**
 * True if the URL is a Google Workspace document link eligible for remediation,
 * per config.json. Requires the compiled config (from getConfig()).
 */
function matchesConfig(raw, config) {
  if (!raw || !config) return false;
  let u;
  try {
    u = new URL(String(raw).trim());
  } catch {
    return false;
  }
  if (u.protocol !== "https:") return false;
  const host = u.hostname.toLowerCase();
  const path = u.pathname.replace(/\/+$/, "");
  if (isGoogleMapsPath(host, path) && !googleMapId(u.search)) return false;
  if (isDriveQueryIdPath(host, path) && !googleDriveQueryId(u.search)) return false;
  return config.rules.some((r) => r.host === host && r.path.test(path));
}

function isReportableUrl(value) {
  if (typeof value !== "string" || !value || value.length > 2048 ||
      value !== value.trim() || /[\u0000-\u001f\u007f-\u009f]/.test(value)) return false;
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password;
  } catch {
    return false;
  }
}

function validateReportRemarks(remarks) {
  return remarks !== undefined && remarks !== null &&
    (typeof remarks !== "string" || remarks.length > 200 || !/^[\p{L}\p{N} .,\-;]*$/u.test(remarks))
    ? "Remarks must be at most 200 characters and contain only letters, numbers, spaces, . , - ;"
    : null;
}

function validateReportDetails(report) {
  if (!report || !isReportableUrl(report.reportedUrl) || !isReportableUrl(report.normalizedUrl))
    return "The report needs HTTP/HTTPS URLs without embedded credentials, at most 2048 characters.";
  const statuses = {
    not_attempted: false, unsupported_url: false,
    not_found: true, auth_required: true, resolve_error: true
  };
  if (!Object.hasOwn(statuses, report.resolutionStatus) ||
      report.resolveAttempted !== statuses[report.resolutionStatus])
    return "The report needs a valid lookup outcome.";
  return validateReportRemarks(report.remarks);
}

/**
 * If `raw` is a known sign-in / interstitial page (per config.interstitials),
 * return the real destination URL carried in its query string (e.g. the
 * "continue" or "followup" param on accounts.google.com). Otherwise return `raw`
 * unchanged. Recurses (bounded) in case the destination is itself an interstitial.
 * Never throws.
 * MUST stay conceptually in sync with any server-side equivalent.
 */
function unwrapInterstitial(raw, config, _depth = 0) {
  if (!raw || _depth > 3) return raw || "";
  let u;
  try {
    u = new URL(String(raw).trim());
  } catch {
    return raw;
  }
  const host = u.hostname.toLowerCase();
  const rule = config && Array.isArray(config.interstitials)
    ? config.interstitials.find((r) => r.host === host)
    : null;
  if (!rule) return raw;

  for (const param of rule.params) {
    const value = u.searchParams.get(param);
    // Only follow values that are themselves absolute http(s) URLs.
    if (value && /^https?:\/\//i.test(value)) {
      return unwrapInterstitial(value, config, _depth + 1);
    }
  }
  return raw;
}

/**
 * Resolve `raw` to the remediable Google document URL: unwrap any interstitial
 * wrapper, then require the result to match config. Returns the effective URL, or
 * "" when nothing remediable is present.
 */
function effectiveRemediableUrl(raw, config) {
  const candidate = unwrapInterstitial(raw, config);
  return matchesConfig(candidate, config) ? candidate : "";
}

/**
 * Return `target` when it is safe to navigate to, otherwise null. A migrated target
 * must be an absolute HTTPS URL without embedded credentials, and must not be a
 * remediable Google link itself (which would cause a redirect loop). Never throws.
 */
function safeRedirectTarget(target, config) {
  if (typeof target !== "string" || !target) return null;
  let url;
  try {
    url = new URL(target);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password) return null;
  if (effectiveRemediableUrl(target, config)) return null;
  return target;
}

/** Async convenience wrapper: loads config then tests the URL. */
async function isRemediableGoogleUrl(raw) {
  const config = await getConfig();
  return effectiveRemediableUrl(raw, config).length > 0;
}

/**
 * Async convenience wrapper: loads config and returns the effective remediable
 * URL (interstitial-unwrapped) for `raw`, or "" when there is none.
 */
async function getRemediableUrl(raw) {
  const config = await getConfig();
  return effectiveRemediableUrl(raw, config);
}

/** Minutes link redirection stays off when config.json has no redirection.disableMinutes. */
const DEFAULT_REDIRECT_DISABLE_MINUTES = 60;

/**
 * Whether link redirection is on, from the stored setting: off only while the switch is off
 * and its time ("autoRedirectResumeAt", epoch ms) has not passed. An "off" without a time
 * (saved by an older version) counts as off until the worker gives it one.
 */
function isRedirectOn(stored, now = Date.now()) {
  if (stored.autoRedirect !== false) return true;
  const resumeAt = stored.autoRedirectResumeAt;
  return Number.isFinite(resumeAt) && now >= resumeAt;
}

/**
 * Read user settings with defaults. The API base URL comes from env.json and cannot be
 * overridden by the user or by configuration. resumeAt is when switched-off redirection
 * turns on again (epoch ms), or null.
 */
async function getSettings() {
  const { apiBase } = await getEnvironment();
  try {
    const s = await chrome.storage.sync.get({ autoRedirect: true, autoRedirectResumeAt: null });
    const autoRedirect = isRedirectOn(s);
    return { apiBase, autoRedirect, resumeAt: autoRedirect ? null : (Number.isFinite(s.autoRedirectResumeAt) ? s.autoRedirectResumeAt : null) };
  } catch {
    return { apiBase, autoRedirect: true, resumeAt: null };
  }
}
