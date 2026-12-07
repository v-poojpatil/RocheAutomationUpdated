---
description: "QA - Result Analysis: Analyze validated test execution results, publish outcomes to ADO Test Results API with sanitized diagnostics, batch run support, evidence attachments, and structured return contract."
agent: agent
---

<!--
  Prompt ID:    QA-004-U
  Category:     QA — Test Result Analysis
  Tags:         test-results, execution, diagnostics, ado, comments, evidence, batch, retry
  Author:       Anusha Shadagonda
  Version:      v3.0.0
  Complexity:   Advanced
  Compatibility: Scrum, Agile, CMMI, Kanban, Basic
-->

# QA — Analyze & Publish Test Execution Results

## Category
QA — Test Result Analysis & ADO Publication

## Purpose
Accept **validated** Playwright execution results, **classify failures** across platform-agnostic categories, **sanitize** error diagnostics, publish outcomes to **ADO Test Results API** (with batch run support), attach **evidence** artifacts, and return a **structured `ResultAnalysisOutput`** with all published resource IDs for orchestrator tracking.

## Design Principles
- **Schema-first** — reject malformed ExecutionResult before any ADO API call
- **Sanitize before publish** — strip file paths, internal URLs, and deep stack frames from all ADO-facing content
- **Batch-native** — one test run holds multiple results (avoid N runs for N cases)
- **Retry-resilient** — exponential backoff on transient ADO API failures (429/503)
- **Platform-agnostic categories** — failure taxonomy covers UI, API, flow, auth, and data failures
- **Evidence-first** — attachments uploaded before comments reference them
- **Graceful degradation** — evidence/comment failures don't block result publication

---

## Inputs

### Required

| Parameter | Type | Validation | Description |
|-----------|------|------------|-------------|
| `planId` | `integer` | `> 0` | ADO Test Plan ID |
| `suiteId` | `integer` | `> 0` | ADO Test Suite ID |
| `executionResults` | `ExecutionResult[]` | JSON Schema (see below) | Array of validated execution outcomes |

### ExecutionResult Input Schema

Each element in `executionResults` MUST conform to this schema. **Reject the entire batch** if any element fails validation.

```jsonschema
{
  "type": "object",
  "required": ["testCaseId", "status", "durationMs", "steps"],
  "properties": {
    "testCaseId": { "type": "integer", "minimum": 1 },
    "status": { "type": "string", "enum": ["passed", "failed", "skipped"] },
    "durationMs": { "type": "integer", "minimum": 0 },
    "steps": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["stepIndex", "action", "status"],
        "properties": {
          "stepIndex": { "type": "integer", "minimum": 1 },
          "action": { "type": "string", "minLength": 1 },
          "status": { "type": "string", "enum": ["passed", "failed", "skipped"] },
          "error": { "type": "string" },
          "screenshotPath": { "type": "string" },
          "tracePath": { "type": "string" },
          "videoPath": { "type": "string" }
        }
      }
    },
    "error": { "type": "string" },
    "retryCount": { "type": "integer", "minimum": 0, "default": 0 }
  }
}
```

### Optional

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `commentFormat` | `"html" \| "markdown"` | `"html"` | ADO comment rendering format |
| `batchMode` | `boolean` | `true` | Single run with multiple results (true) vs. one run per case (false) |
| `maxAttachmentSizeMB` | `integer` | `10` | Skip evidence files exceeding this |
| `uploadScreenshots` | `boolean` | `true` | Attach failure/pass screenshots |
| `uploadTraces` | `boolean` | `true` | Attach Playwright trace zips |
| `uploadVideos` | `boolean` | `true` | Attach failure video recordings |
| `maxRetries` | `integer` | `3` | Max retries for transient ADO API errors |
| `sanitizationLevel` | `"strict" \| "moderate"` | `"strict"` | Error message sanitization aggressiveness |

### User Prompt
```
Analyze execution results for plan #{planId}, suite #{suiteId}.
Validate inputs, classify failures, sanitize diagnostics, publish to ADO, and return resource IDs.
```

---

## Execution Instructions

### PRECHECK: Validate Inputs Against Schema

1. Parse `executionResults` — if not valid JSON, return `{ "error": "INVALID_JSON", "details": "..." }`
2. Validate each element against `ExecutionResult` JSON Schema above
3. If ANY element fails: return `{ "error": "SCHEMA_VALIDATION_FAILED", "invalidIndices": [...], "violations": [...] }`
4. Verify `planId` and `suiteId` are positive integers
5. Verify ADO connection config is present (org URL + auth token)
6. Query test points in suite — if zero points found, return `{ "error": "NO_TEST_POINTS", "suiteId": ... }`

---

### PHASE 1: Classify Failures

For each result with `status === "failed"`, apply classification rules **in priority order**:

| Priority | Category | Detection Rule |
|----------|----------|---------------|
| 1 | `auth_failure` | Error contains "401", "403", "login failed", "session expired", "unauthorized" |
| 2 | `api_error` | Error contains "API", "500", "502", "request failed", "ECONNREFUSED" |
| 3 | `flow_timeout` | Error contains "flow", "workflow", "async operation", "Power Automate" |
| 4 | `data_validation` | Error contains "required field", "invalid value", "constraint", "duplicate" |
| 5 | `selector` | Error contains "locator", "element not found", "waiting for selector", "strict mode" |
| 6 | `timeout` | Error contains "timeout", "navigation", "page.goto" |
| 7 | `assertion` | Error contains "expect", "toBe", "toHaveText", "toBeVisible" |
| 8 | `unknown` | No rule matched — fallback |

Store `failureCategory` on each failed result for comment generation.

---

### PHASE 2: Sanitize Error Messages

Before ANY error text is included in ADO comments or result updates, apply sanitization:

**Strict mode** (default):
1. Strip absolute file paths: replace `C:\...\file.js:123` or `/home/.../file.js:123` with `[file]:123`
2. Strip internal URLs: replace `https://*.internal.*`, `https://localhost:*`, `https://*azurewebsites*` with `[internal-url]`
3. Strip connection strings: replace patterns matching `Server=...;Database=...` with `[connection-string]`
4. Truncate stack traces: keep only top 3 frames, append `... ({N} more frames)`
5. Strip environment variables: replace `process.env.*` values with `[env-var]`
6. Strip Azure tenant/subscription IDs: replace GUIDs in URL paths with `[id]`

**Moderate mode**:
- Apply rules 1, 3, 5 only (preserve URLs and full stack for internal debugging)

---

### PHASE 3: Create Test Run (Batch Mode)

**If `batchMode === true`** (default):
1. Create ONE test run: `"Automated Run — {YYYY-MM-DD HH:mm:ss}"`
2. Associate ALL test points from the suite that have matching `testCaseId`
3. Single run holds all results → fewer API calls, better ADO performance

**If `batchMode === false`**:
1. Create one test run per test case (legacy behavior for compatibility)

---

### PHASE 4: Publish Results with Retry

For each result, update the ADO test result entry:
1. Map status: `passed` → `Passed`, `failed` → `Failed`, `skipped` → `NotExecuted`
2. Set `durationInMs`
3. Set `errorMessage` (sanitized) and `stackTrace` (sanitized, max 3 frames)
4. Set `comment` field with diagnostic HTML/markdown (see format below)

**Retry logic for ADO API calls:**
```
attempts = 0
while attempts < maxRetries:
  response = callAdoApi(...)
  if response.status in [429, 503, 502]:
    waitMs = min(1000 * 2^attempts, 30000)  // exponential backoff, max 30s
    wait(waitMs)
    attempts++
  elif response.status >= 400:
    record permanent failure, break
  else:
    record success, break
```

5. Complete the test run (mark as `Completed`)

---

### PHASE 5: Upload Evidence

For each test case result:
1. Collect artifact paths from `steps[].screenshotPath`, `steps[].tracePath`, `steps[].videoPath`
2. **Screenshots** — upload for BOTH passed and failed (pass = final state proof)
3. **Videos** — upload ONLY for failed tests
4. **Traces** — upload when `retryCount > 0` (retry implies investigation needed)
5. Skip files > `maxAttachmentSizeMB`
6. Record `attachmentIds[]` for each uploaded file (returned in output)

Apply same retry logic as PHASE 4 for upload API calls.

---

### PHASE 6: Add Diagnostic Comments

For each test case, post a structured comment. Format depends on `commentFormat`:

**HTML format** (default — renders correctly in ADO Test Results and Work Item views):
```html
<div style="border-left:4px solid {statusColor}; padding:8px 12px; margin:4px 0;">
  <strong>{statusEmoji} Automated Execution — {timestamp}</strong>
  <table style="border-collapse:collapse; margin-top:4px;">
    <tr><td><strong>Status</strong></td><td>{outcome}</td></tr>
    <tr><td><strong>Duration</strong></td><td>{duration}s</td></tr>
    <tr><td><strong>Steps</strong></td><td>{passedSteps}/{totalSteps} passed</td></tr>
    <tr><td><strong>Category</strong></td><td>{failureCategory}</td></tr>
    <tr><td><strong>Failed At</strong></td><td>Step {N}: {stepAction}</td></tr>
    <tr><td><strong>Error</strong></td><td><code>{sanitizedError}</code></td></tr>
    <tr><td><strong>Action</strong></td><td>{suggestedAction}</td></tr>
  </table>
  <p><strong>Evidence:</strong> {screenshotCount} screenshot(s), {traceCount} trace(s), {videoCount} video(s)</p>
</div>
```

**Markdown fallback** (for ADO projects with HTML rendering issues):
```markdown
## {statusEmoji} Automated Execution — {timestamp}
- **Status**: {outcome}
- **Duration**: {duration}s
- **Steps**: {passedSteps}/{totalSteps} passed
- **Category**: {failureCategory}
- **Failed At**: Step {N}: {stepAction}
- **Error**: `{sanitizedError}`
- **Action**: {suggestedAction}
- **Evidence**: {screenshotCount} screenshot(s), {traceCount} trace(s), {videoCount} video(s)
```

Status colors: `Passed` = `#2e7d32`, `Failed` = `#c62828`, `NotExecuted` = `#f57c00`

---

## Output Schema: `ResultAnalysisOutput`

Every invocation MUST return this schema — including on partial failure:

```json
{
  "status": "completed | partial_failure | failed",
  "runId": 12038,
  "runName": "Automated Run — 2026-06-17 10:30:00",
  "planId": 3540,
  "suiteId": 3542,
  "timestamp": "2026-06-17T10:30:00Z",
  "batchMode": true,
  "summary": {
    "total": 8,
    "passed": 6,
    "failed": 1,
    "skipped": 1,
    "publishedCount": 8,
    "failedToPublish": 0
  },
  "results": [
    {
      "testCaseId": 3550,
      "resultId": 100234,
      "outcome": "Passed",
      "durationMs": 12500,
      "failureCategory": null,
      "attachmentIds": [50001, 50002],
      "commentId": 88901,
      "commentAdded": true,
      "retriesUsed": 0
    },
    {
      "testCaseId": 3551,
      "resultId": 100235,
      "outcome": "Failed",
      "durationMs": 8200,
      "failureCategory": "assertion",
      "sanitizedError": "Expected notification banner to be visible",
      "failedStep": { "index": 4, "action": "Verify save confirmation" },
      "suggestedAction": "Verify business rule logic. Check test data setup.",
      "attachmentIds": [50003, 50004, 50005],
      "commentId": 88902,
      "commentAdded": true,
      "retriesUsed": 1
    }
  ],
  "errors": []
}
```

**Field definitions:**
| Field | Type | Description |
|-------|------|-------------|
| `status` | enum | `completed` = all published; `partial_failure` = some failed; `failed` = run creation failed |
| `runId` | integer | ADO test run ID (null if creation failed) |
| `results[].resultId` | integer | ADO test result ID for this case |
| `results[].attachmentIds` | integer[] | IDs of uploaded evidence attachments |
| `results[].commentId` | integer | ADO comment ID on the work item |
| `results[].retriesUsed` | integer | Number of API retries consumed |
| `errors[]` | object[] | `{ "testCaseId", "operation", "httpStatus", "message" }` |

---

## Failure Diagnostic Categories

| Category | Detection | Suggested Action | Applies To |
|----------|-----------|------------------|------------|
| `auth_failure` | 401/403, login failed, session expired | Check credentials, token expiry, app registration | All platforms |
| `api_error` | 500/502, ECONNREFUSED, request failed | Check API endpoint health, retry later | API, D365, Power Platform |
| `flow_timeout` | Workflow timeout, async operation pending | Increase flow timeout, check condition loops | Power Automate flows |
| `data_validation` | Required field missing, constraint violation | Verify test data setup, check form rules | All platforms |
| `selector` | Element not found, locator timeout, strict mode | Verify UI layout, check visibility conditions | UI (D365 CE, Canvas, Web) |
| `timeout` | Navigation timeout, page.goto timeout | Check environment availability, increase timeout | UI (all) |
| `assertion` | expect() failed, value mismatch | Verify business logic, check data state | All platforms |
| `unknown` | No pattern matched | Manual investigation required | All platforms |

---

## Error Handling

| Scenario | Behavior | Output Impact |
|----------|----------|---------------|
| Input schema validation fails | Return immediately, no ADO calls | `status: "failed"`, `errors[]` populated |
| Test run creation fails (non-transient) | Return error, skip all updates | `status: "failed"`, `runId: null` |
| Test run creation fails (429/503) | Retry with backoff up to `maxRetries` | May recover; if exhausted → `status: "failed"` |
| Individual result update fails | Log in `errors[]`, continue with next | `status: "partial_failure"` |
| Evidence upload fails | Log warning, continue | `attachmentIds` may be incomplete |
| Comment addition fails | Mark `commentAdded: false` | `commentId: null` for that result |
| All retries exhausted for one call | Record in `errors[]` with `retriesUsed` | Partial result still returned |

---

## Security & Sanitization

### Error Message Sanitization (applied BEFORE any ADO API call)

| Pattern | Replacement | Rationale |
|---------|-------------|-----------|
| Absolute file paths (`C:\...`, `/home/...`) | `[file]:lineNum` | Prevents internal path disclosure |
| Internal URLs (`*.internal.*`, `localhost:*`) | `[internal-url]` | Prevents infrastructure exposure |
| Connection strings (`Server=...;`) | `[connection-string]` | Prevents credential leakage |
| Stack frames beyond index 3 | `... (N more frames)` | Limits internal code exposure |
| Azure GUIDs in URL paths | `[id]` | Prevents tenant/subscription disclosure |
| Environment variable values | `[env-var]` | Prevents config leakage |

### Access Controls
- Evidence files uploaded as ADO attachments — governed by ADO project permissions
- Comments visible only to project members with Test Results read access
- No credentials, tokens, or auth headers included in any comment or attachment metadata
- Full DOM/HTML content from pages is NEVER included in comments (may contain user PII)
