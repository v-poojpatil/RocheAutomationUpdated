/*
 * Best-effort cache statistics for the MV3 worker. Only completed resolutions
 * enter a batch; pending batches survive worker restarts and retain their IDs.
 */
/** Encapsulate telemetry buffering, persistent batches, and worker lifecycle listeners. */
const cacheTelemetry = (() => {
  const STORAGE_KEY = "cacheTelemetryV1";
  const ALARM = "cacheTelemetry";
  const RETENTION_MS = 24 * 60 * 60 * 1000;
  const MAX_PENDING = 12;
  const FLUSH_JITTER_MS = 15 * 60 * 1000;
  const NO_TOKEN_RETRY_MS = 15 * 60 * 1000;
  let settings = { enabled: false, flushIntervalMinutes: 60 };
  let apiBase = "";
  let configured = false;
  let generation = 0;
  let queue = Promise.resolve();
  let buffer = null;
  let lastCheckpoint = 0;

  /** Report best-effort telemetry failures with a consistent diagnostic prefix. */
  const log = (error) => console.warn("[LinkRemediation] cache telemetry:", error);
  /** Serialize telemetry state changes and log failures without blocking later work. */
  const enqueue = (action) => {
    queue = queue.then(action).catch(log);
    return queue;
  };
  /** Create an empty measurement aggregate with a reporting window starting now. */
  const empty = () => ({ windowStart: Date.now(), windowEnd: Date.now(), measurements: [] });
  /** Combine counts and sums for measurements sharing a name, dimension, and outcome. */
  const add = (aggregate, item) => {
    const previous = aggregate.measurements.find((m) =>
      m.name === item.name && m.dimension === item.dimension && m.outcome === item.outcome);
    if (previous) {
      previous.count += item.count;
      previous.sum += item.sum;
    } else aggregate.measurements.push({ ...item });
  };
  /** Merge measurement totals and expand the target's reporting window to cover both aggregates. */
  const merge = (target, source) => {
    target.windowStart = Math.min(target.windowStart, source.windowStart);
    target.windowEnd = Math.max(target.windowEnd, source.windowEnd);
    source.measurements.forEach((item) => add(target, item));
  };
  /** Count memory-layer lookups as the aggregate's resolution-volume limit metric. */
  const lookups = (aggregate) => aggregate.measurements
    .filter((m) => m.name === "cache.lookups" && m.dimension === "memory")
    .reduce((sum, m) => sum + m.count, 0);

  /** Load persisted counters and batches, removing expired or incompatible state. */
  async function readState() {
    const stored = (await chrome.storage.local.get(STORAGE_KEY))[STORAGE_KEY];
    /** Create clean telemetry state scoped to the currently configured API. */
    const fresh = () => ({ version: 1, apiBase, active: null, pending: [], nextFlush: 0 });
    if (!stored) return { state: fresh(), changed: false };
    if (stored.version !== 1 || !Array.isArray(stored.pending) || stored.apiBase !== apiBase) {
      log("Discarding incompatible telemetry state or state from a different API.");
      return { state: fresh(), changed: true };
    }
    const cutoff = Date.now() - RETENTION_MS;
    const valid = stored.pending.filter((p) => Date.parse(p.batch.windowStart) >= cutoff);
    let changed = valid.length !== stored.pending.length;
    if (changed) log("Expired pending telemetry batches were discarded.");
    stored.pending = valid;
    if (stored.active && stored.active.windowStart < cutoff) {
      log("Expired active telemetry counters were discarded.");
      stored.active = null;
      changed = true;
    }
    return { state: stored, changed };
  }

  /** Persist active counters, pending upload batches, and their scheduling metadata. */
  const save = (state) => chrome.storage.local.set({ [STORAGE_KEY]: state });
  /** Next upload: the flush interval plus a random 0-15 minutes. */
  const nextFlushAt = () => Date.now() + settings.flushIntervalMinutes * 60 * 1000 + Math.random() * FLUSH_JITTER_MS;

  /**
   * Arm a one-shot alarm for the next upload or retry, at least `floorMs` ahead.
   * With nothing to send there is no alarm, so idle clients never wake or upload.
   */
  async function arm(state, floorMs = 60_000) {
    const times = [];
    if (state.active && state.nextFlush) times.push(state.nextFlush);
    if (state.pending.length) times.push(state.pending[0].nextAttempt);
    if (!times.length) {
      await chrome.alarms.clear(ALARM);
      return;
    }
    const when = Math.max(Math.min(...times), Date.now() + floorMs);
    const existing = await chrome.alarms.get(ALARM);
    // An earlier pending alarm will recompute the schedule when it fires.
    if (existing && !existing.periodInMinutes && existing.scheduledTime <= when + 1000) return;
    await chrome.alarms.create(ALARM, { when });
  }
  /** Seal active measurements into an identified upload batch, bounding the pending queue. */
  function rotate(state) {
    if (!state.active?.measurements.length) return;
    state.pending.push({
      batch: {
        schemaVersion: 1,
        batchId: crypto.randomUUID(),
        extensionVersion: chrome.runtime.getManifest().version,
        windowStart: new Date(state.active.windowStart).toISOString(),
        windowEnd: new Date(state.active.windowEnd).toISOString(),
        measurements: state.active.measurements
      },
      attempts: 0,
      nextAttempt: 0
    });
    state.active = null;
    if (state.pending.length > MAX_PENDING) {
      state.pending.shift();
      log("Pending telemetry limit reached; oldest batch was discarded.");
    }
  }

  /**
   * Persist buffered measurements and rotate batches at time or volume limits.
   * Restore the snapshot within memory limits if persistence fails.
   */
  async function checkpoint(armAlarm = true) {
    const loaded = await readState();
    const state = loaded.state;
    let changed = loaded.changed;
    const snapshot = buffer;
    buffer = null;
    try {
      if (snapshot) {
        changed = true;
        if (state.active && (snapshot.windowEnd - state.active.windowStart > 60 * 60 * 1000 ||
            lookups(state.active) + lookups(snapshot) > 5000))
          rotate(state);
        if (!state.active) state.active = snapshot;
        else merge(state.active, snapshot);
      }
      if (!state.nextFlush && state.active) {
        changed = true;
        state.nextFlush = nextFlushAt();
      }
      if (state.active && (Date.now() >= state.nextFlush || lookups(state.active) >= 5000)) {
        changed = true;
        rotate(state);
        state.nextFlush = 0;
      }
      if (changed) await save(state);
      if (armAlarm && changed) await arm(state);
      lastCheckpoint = Date.now();
      return state;
    } catch (error) {
      if (snapshot) {
        if (!buffer) buffer = snapshot;
        else if (lookups(buffer) + lookups(snapshot) <= 5000 &&
            buffer.windowEnd - snapshot.windowStart <= 60 * 60 * 1000) merge(buffer, snapshot);
        else log("Checkpoint failed and the in-memory limit was reached; older measurements were discarded.");
      }
      throw error;
    }
  }

  /**
   * Checkpoint counters and upload the oldest eligible batch using silent authentication.
   * Remove acknowledged or permanently rejected batches; back off retryable failures.
   */
  async function flush() {
    if (!settings.enabled) return;
    const destination = apiBase;
    const state = await checkpoint(false);
    const pending = state.pending[0];
    if (!pending || pending.nextAttempt > Date.now()) {
      await arm(state);
      return;
    }
    const auth = await getToken(false);
    if (!auth.enabled || !auth.token || !settings.enabled || destination !== apiBase) {
      // Nothing can be sent without a token; look again later instead of every minute.
      if (settings.enabled) await arm(state, NO_TOKEN_RETRY_MS);
      return;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000);
    let retryAfter = 0;
    try {
      const response = await fetch(`${destination}/api/telemetry/extension-cache`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${auth.token}` },
        body: JSON.stringify(pending.batch),
        credentials: "omit",
        signal: controller.signal
      });
      if (response.ok) {
        const acknowledgement = await response.json();
        if (!["accepted", "disabled"].includes(acknowledgement.status))
          throw new Error("Unrecognized telemetry acknowledgement.");
        state.pending.shift();
        if (acknowledgement.status === "disabled") {
          state.active = null;
          state.pending = [];
          buffer = null;
          state.nextFlush = 0;
        }
        await save(state);
        await arm(state);
        return;
      }
      if ([400, 413, 415].includes(response.status)) {
        log(`Server rejected telemetry batch (HTTP ${response.status}); discarding it.`);
        state.pending.shift();
        await save(state);
        await arm(state);
        return;
      }
      const seconds = Number(response.headers.get("Retry-After"));
      if (Number.isFinite(seconds) && seconds > 0) retryAfter = Math.min(seconds * 1000, 60 * 60 * 1000);
      throw new Error(`Telemetry upload HTTP ${response.status}.`);
    } catch (error) {
      pending.attempts++;
      pending.nextAttempt = Date.now() + Math.max(retryAfter,
        Math.min(60 * 60 * 1000, 60_000 * 2 ** Math.min(pending.attempts - 1, 6)) * (1 + Math.random() * 0.1));
      await save(state);
      await arm(state);
      log(error instanceof Error && error.name === "AbortError" ? "Telemetry upload timed out." : error);
    } finally {
      clearTimeout(timeout);
    }
  }

  /**
   * Apply telemetry settings, invalidate in-flight observations on changes, and
   * schedule uploads or remove persisted state when telemetry is disabled.
   */
  function configure(config) {
    const next = config.cacheTelemetry;
    if (configured && apiBase === config.apiBase &&
        settings.enabled === next.enabled && settings.flushIntervalMinutes === next.flushIntervalMinutes)
      return queue;
    configured = true;
    generation++;
    if (apiBase !== config.apiBase) buffer = null;
    settings = { ...next };
    apiBase = config.apiBase;
    if (!settings.enabled) buffer = null;
    return enqueue(async () => {
      if (!settings.enabled) {
        await chrome.alarms.clear(ALARM);
        await chrome.storage.local.remove(STORAGE_KEY);
      } else {
        // Uploads use one-shot alarms armed for the next due batch (see arm()); drop the
        // periodic alarm used by earlier versions.
        const existing = await chrome.alarms.get(ALARM);
        if (existing?.periodInMinutes) await chrome.alarms.clear(ALARM);
      }
    });
  }

  /** Start a per-resolution observation, or return null when telemetry is disabled. */
  function begin() {
    if (!settings.enabled) return null;
    return {
      generation,
      started: performance.now(),
      aggregate: empty(),
      /** Accumulate a measurement within this resolution's private aggregate. */
      add(name, dimension, outcome, count = 1, sum = 0) {
        add(this.aggregate, { name, dimension, outcome, count, sum });
      },
      /** Record a cache lookup's outcome and bounded elapsed time for its cache layer. */
      lookup(layer, result, started) {
        this.add("cache.lookups", layer, result);
        this.add("cache.duration", layer, ["error", "invalid"].includes(result) ? result : "success",
          1, Math.min(600_000, Math.max(0, performance.now() - started)));
      }
    };
  }

  /** Buffer a completed, current-generation resolution and periodically queue persistence. */
  function complete(observation, path, outcome) {
    if (!observation || !settings.enabled || observation.generation !== generation) return;
    observation.add("resolve.duration", path, outcome, 1,
      Math.min(600_000, Math.max(0, performance.now() - observation.started)));
    observation.aggregate.windowEnd = Date.now();
    // A single unusually long resolution cannot create a reporting window > 1h.
    observation.aggregate.windowStart = observation.aggregate.windowEnd;
    if (!buffer) buffer = observation.aggregate;
    else if (lookups(buffer) < 5000) merge(buffer, observation.aggregate);
    else log("In-memory telemetry limit reached; a resolution measurement was discarded.");
    if (Date.now() - lastCheckpoint >= 60_000) {
      lastCheckpoint = Date.now();
      void enqueue(() => checkpoint());
    }
  }

  /** Refresh telemetry configuration and queue an upload attempt. */
  async function tick() {
    await configure(await getConfig());
    return enqueue(flush);
  }
  // Run scheduled uploads only for the telemetry alarm.
  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === ALARM) void tick().catch(log);
  });
  // Resume telemetry processing when the browser starts.
  chrome.runtime.onStartup.addListener(() => { void tick().catch(log); });
  // Apply configuration and process pending telemetry after installation or an update.
  chrome.runtime.onInstalled.addListener(() => { void tick().catch(log); });
  return { configure, begin, complete, tick };
})();
