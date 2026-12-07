---
description: "QA - Playwright Execution: Process-agnostic, platform-adaptive UI test execution with SelectorRegistry abstraction, auto-resolved selectors from Dataverse metadata, encrypted session management, test data factory, and strict ExecutionResult schema."
agent: agent
---

<!--
  Prompt ID:    QA-003-U
  Category:     QA — Test Execution
  Tags:         playwright, execution, selectors, evidence, platform-adapter, test-data, session-security
  Author:       Anusha Shadagonda
  Version:      v3.0.0
  Complexity:   Advanced
  Compatibility: Scrum, Agile, CMMI, Kanban, Basic
-->

# QA — Playwright Test Execution

## Category
QA — Test Execution

## Purpose
Execute **Playwright UI tests** from `TestCaseDesign` objects using a **PlatformAdapter** abstraction that supports D365 CE (model-driven), Canvas Apps, Power Pages, and standard web — with **auto-resolved selectors** from Dataverse form metadata, **encrypted session management**, **test data factory** for setup/teardown, and a **strict ExecutionResult schema** — across **any Azure DevOps process template** without requiring structural changes.

## Design Principles
- **No hardcoded selectors** — SelectorRegistry with version-mapped selectors, auto-resolved from form metadata at runtime
- **No platform lock-in** — PlatformAdapter interface supports modelDriven, canvas, powerPages, api, flow
- **No manual intervention** — selectors auto-resolved from Dataverse metadata; no TODO placeholders in generated specs
- **No fixed timeouts** — uses `waitForFunction`, `waitForLoadState('networkidle')`, and condition-based waits
- **Encrypted session management** — `.auth/` tokens encrypted at rest with expiry tracking
- **Test data isolation** — API-based setup/teardown via test data factory pattern
- **Configurable parallelism** — workers default 1 for model-driven, higher for API/headless tests
- **Graceful degradation** — selector drift detected and reported; fallback patterns attempted

---

## Inputs (Configurable Parameters)

### Required

| Parameter | Source | Description |
|-----------|--------|-------------|
| `TestCaseDesign` | From qa-generate-test-cases output | Validated test case conforming to `test-case-design.schema.json` |
| `platform` | Config or TestCaseDesign metadata | Target: `modelDriven`, `canvas`, `powerPages`, `api`, `web` |
| `envUrl` | Config `D365_ENV_URL` or `APP_URL` | Target application URL |
| `authConfig` | Config (see Auth section) | Authentication configuration object |

### Optional (with smart defaults)

| Parameter | Default | Description |
|-----------|---------|-------------|
| `appName` | `""` | D365 app module or Canvas app name |
| `headless` | `true` | Browser headless mode |
| `timeout` | `60000` | Global test timeout (ms) |
| `actionTimeout` | `15000` | Per-action timeout (ms) |
| `retries` | `1` | Retry count on failure |
| `workers` | `1` (modelDriven) / `4` (api) | Parallel worker count (configurable per platform) |
| `selectorVersion` | `"auto"` | Selector registry version (`auto` = detect from environment) |
| `testDataStrategy` | `"factory"` | Data strategy: `factory` (create/teardown), `seed` (pre-seeded), `none` |
| `sessionEncryption` | `true` | Encrypt stored session tokens at rest |
| `sessionMaxAgeSec` | `3600` | Session token expiry (default 1 hour) |
| `browserConfig.channel` | `"chromium"` | Browser channel: `chromium`, `firefox`, `webkit` |
| `browserConfig.viewport` | `{ width: 1920, height: 1080 }` | Browser viewport |

### User Prompt
```
Execute Playwright UI test for test case "{title}" against {platform} environment at {envUrl}.
Auto-resolve selectors from form metadata, capture evidence, and return structured ExecutionResult.
```

---

## Execution Instructions

### PRECHECK: Validate Required Parameters
1. Verify `TestCaseDesign` has `executionMode` of `"ui"` or `"hybrid"`
2. Verify `envUrl` is a valid URL and reachable (HEAD request)
3. Verify `authConfig` credentials are present (sourced from env vars, never hardcoded)
4. Verify Playwright browsers are installed for the configured channel
5. Verify `platform` is one of: `modelDriven`, `canvas`, `powerPages`, `api`, `web`

---

### PHASE 1: Platform Adapter Selection

Select the appropriate adapter based on `platform`:

```
interface PlatformAdapter {
  resolveSelectors(steps: Step[], entityName: string): ResolvedSelector[]
  getLoginFlow(): LoginStrategy
  getNavigationHelper(): NavigationHelper
  getWaitStrategy(): WaitStrategy
  getTestDataFactory(): TestDataFactory
}
```

| Platform | Adapter | Selector Strategy | Wait Strategy |
|----------|---------|-------------------|---------------|
| `modelDriven` | D365ModelDrivenAdapter | `data-id` from form metadata | `waitForFunction` (UCI ready) |
| `canvas` | CanvasAppAdapter | `data-control-name` from screen definition | `waitForLoadState('networkidle')` |
| `powerPages` | PowerPagesAdapter | Standard CSS/aria selectors | `waitForLoadState('domcontentloaded')` |
| `api` | ApiAdapter (no UI) | N/A — direct HTTP calls | `waitForResponse()` |
| `web` | GenericWebAdapter | CSS/XPath selectors | `waitForSelector()` |

---

### PHASE 2: Selector Resolution (Auto-Resolved from Metadata)

**No TODO placeholders** — selectors are resolved at runtime from Dataverse form metadata:

1. **Query form layout** via Dataverse API: `GET /api/data/v9.2/systemforms?$filter=objecttypecode eq '{entity}'`
2. **Extract field-to-selector mapping** from form XML:
   - Control `datafieldname` → `[data-id="{datafieldname}"]`
   - Tab `name` → `[data-id="tablist-{TAB_NAME}"]`
   - Section `name` → section containers
3. **Store in SelectorRegistry** with version metadata:

```json
{
  "registryVersion": "2026.1",
  "environmentVersion": "9.2.24052.00170",
  "entity": "account",
  "selectors": {
    "accountName": { "locator": "[data-id=\"name\"]", "type": "text", "required": true },
    "primaryContact": { "locator": "[data-id=\"primarycontactid\"]", "type": "lookup", "required": false },
    "save": { "locator": "[data-id=\"edit-form-save-btn\"]", "type": "button", "required": true }
  },
  "resolvedAt": "2026-06-17T10:00:00Z",
  "ttlSeconds": 86400
}
```

4. **Drift detection**: If a selector fails at runtime:
   - Log the drift event with environment version
   - Attempt fallback patterns (aria-label, role-based)
   - Report in `ExecutionResult.selectorDrift[]`

**Fallback chain** (if metadata unavailable):
1. SelectorRegistry cache (if not expired)
2. Convention-based patterns (`[data-id="{fieldname}"]`)
3. Aria-label patterns (`[aria-label="{field display name}"]`)
4. Report `@selectors-degraded` tag in result

---

### PHASE 3: Session Management (Encrypted)

1. **Session storage**: `.auth/session.json` — encrypted at rest using AES-256-GCM
   - Encryption key derived from `SESSION_ENCRYPTION_KEY` env var (or machine-specific DPAPI)
   - Never store plaintext tokens on disk

2. **Session expiry**: Tracked via `expiresAt` field
   - Default TTL: 3600 seconds (1 hour)
   - If expired: re-authenticate, update encrypted file
   - If missing: authenticate fresh

3. **Gitignore enforcement**: `.auth/` directory MUST be in `.gitignore`
   - Precheck verifies `.gitignore` contains `.auth/` pattern
   - If missing: auto-add and warn

4. **Session schema**:
```json
{
  "encrypted": true,
  "algorithm": "aes-256-gcm",
  "expiresAt": "2026-06-17T11:00:00Z",
  "createdAt": "2026-06-17T10:00:00Z",
  "platform": "modelDriven",
  "payload": "<base64-encrypted-token-data>"
}
```

---

### PHASE 4: Test Data Management

**Test data factory pattern** — tests create their own data via API and teardown after execution:

```
interface TestDataFactory {
  setup(requirements: DataRequirement[]): Promise<CreatedRecords>
  teardown(records: CreatedRecords): Promise<void>
}
```

| Strategy | Description | When to Use |
|----------|-------------|-------------|
| `factory` | Create records via Dataverse API before test, delete after | Default for isolation |
| `seed` | Assume pre-seeded reference data exists | For read-only tests |
| `none` | No data management | For navigation/UI-only tests |

**Factory workflow:**
1. Before test: Create required records via `POST /api/data/v9.2/{entity}`
2. Pass record IDs to test as fixtures
3. After test (pass or fail): Delete created records via `DELETE /api/data/v9.2/{entity}({id})`
4. If teardown fails: log orphaned records for manual cleanup

**Example data requirement:**
```json
{
  "requirements": [
    { "entity": "account", "fields": { "name": "TestAccount_{{timestamp}}" }, "alias": "testAccount" },
    { "entity": "contact", "fields": { "lastname": "TestContact_{{timestamp}}", "parentcustomerid@odata.bind": "/accounts({{testAccount.id}})" }, "alias": "testContact" }
  ]
}
```

---

### PHASE 5: Execute Test (Condition-Based Waits)

1. Run `npx playwright test {specFile}` with JSON reporter
2. **Wait strategies** (NO fixed `waitForTimeout` calls):

| Scenario | Wait Strategy | Replaces |
|----------|--------------|----------|
| Form load | `page.waitForFunction(() => window.Xrm?.Page?.data)` | `waitForTimeout(5000)` |
| After field change | `page.waitForFunction(() => !document.querySelector('.ms-Spinner'))` | `waitForTimeout(1000)` |
| After save | `page.waitForResponse(r => r.url().includes('/api/data/') && r.status() < 400)` | `waitForTimeout(2000)` |
| Lookup dropdown | `page.waitForSelector('[role="listbox"]')` | `waitForTimeout(500)` |
| Business rule | `page.waitForFunction(() => !Xrm.Page.ui.getFormNotificationsCount || true)` | `waitForTimeout(1000)` |
| Navigation | `page.waitForLoadState('networkidle')` | `waitForTimeout(3000)` |

3. **Worker configuration:**

| Platform | Default Workers | Rationale |
|----------|----------------|-----------|
| `modelDriven` | 1 | Session conflicts in D365 UCI |
| `canvas` | 1 | App session isolation |
| `powerPages` | 2 | Stateless pages |
| `api` | 4 | No UI session dependency |
| `web` | 4 | Standard isolation |

---

### PHASE 6: Collect Evidence & Return Result

| Evidence Type | When Captured | Format | Max Size |
|--------------|--------------|--------|----------|
| Screenshots | Pass AND fail | PNG | 5MB |
| Traces | On first retry | ZIP | 50MB |
| Videos | Fail only | WebM | 20MB |
| Console logs | Always | JSON | 1MB |

---

## Output Schema: `ExecutionResult`

```json
{
  "$schema": "ExecutionResult",
  "version": "2.0.0",
  "externalKey": "a1b2c3d4e5f67890abcdef1234567890",
  "title": "Verify account creation with valid data",
  "platform": "modelDriven",
  "status": "Passed",
  "durationMs": 12500,
  "exitCode": 0,
  "steps": [
    { "order": 1, "action": "Navigate to Account form", "status": "passed", "durationMs": 3200 },
    { "order": 2, "action": "Fill Account Name", "status": "passed", "durationMs": 800 },
    { "order": 3, "action": "Click Save", "status": "passed", "durationMs": 4500 },
    { "order": 4, "action": "Verify record saved", "status": "passed", "durationMs": 2000 }
  ],
  "failedStep": null,
  "error": null,
  "functionalError": null,
  "selectorDrift": [],
  "evidence": {
    "screenshots": [
      { "path": "test-results/pass-screenshot-1.png", "step": 4, "type": "validation" }
    ],
    "videos": [],
    "traces": [],
    "consoleLogs": "test-results/console-log.json"
  },
  "testData": {
    "strategy": "factory",
    "created": [{ "entity": "account", "id": "abc-123", "tornDown": true }],
    "orphaned": []
  },
  "metadata": {
    "browserChannel": "chromium",
    "headless": true,
    "workers": 1,
    "selectorRegistryVersion": "2026.1",
    "environmentVersion": "9.2.24052.00170"
  }
}
```

**Failed result:**
```json
{
  "$schema": "ExecutionResult",
  "version": "2.0.0",
  "externalKey": "x9y8z7w6v5u4...",
  "title": "Verify validation error on empty name",
  "platform": "modelDriven",
  "status": "Failed",
  "durationMs": 8200,
  "exitCode": 1,
  "steps": [
    { "order": 1, "action": "Navigate to Account form", "status": "passed", "durationMs": 3200 },
    { "order": 2, "action": "Clear Account Name field", "status": "passed", "durationMs": 500 },
    { "order": 3, "action": "Click Save", "status": "passed", "durationMs": 1500 },
    { "order": 4, "action": "Verify validation error appears", "status": "failed", "durationMs": 3000, "error": "Expected notification to be visible" }
  ],
  "failedStep": 4,
  "error": "Expected notification to be visible within 15000ms",
  "functionalError": {
    "page": "Account Form",
    "action": "Verify validation error",
    "explanation": "Notification banner not rendered — business rule may have changed",
    "category": "assertion",
    "suggestedAction": "Verify business rule logic. Check if notification selector has changed."
  },
  "selectorDrift": [
    { "field": "notificationWrapper", "expected": "[data-id=\"notificationWrapper\"]", "found": null, "fallbackUsed": "[role=\"alert\"]" }
  ],
  "evidence": {
    "screenshots": [
      { "path": "test-results/failure-screenshot-1.png", "step": 4, "type": "failure" },
      { "path": "test-results/failure-screenshot-2.png", "step": 4, "type": "fullpage" }
    ],
    "videos": [{ "path": "test-results/failure-video-1.webm", "step": null, "type": "recording" }],
    "traces": [{ "path": "test-results/trace-retry1.zip", "retry": 1 }],
    "consoleLogs": "test-results/console-log.json"
  },
  "testData": {
    "strategy": "factory",
    "created": [{ "entity": "account", "id": "abc-456", "tornDown": true }],
    "orphaned": []
  },
  "metadata": {
    "browserChannel": "chromium",
    "headless": true,
    "workers": 1,
    "selectorRegistryVersion": "2026.1",
    "environmentVersion": "9.2.24052.00170"
  }
}
```

**Status enum values:** `Passed` | `Failed` | `Skipped` | `Timeout` | `Error`

---

## SelectorRegistry: Version-Mapped & Drift-Detected

### Registry Structure
```
selectors/
├── modelDriven/
│   ├── account.v2026.1.json
│   ├── contact.v2026.1.json
│   └── _fallbacks.json
├── canvas/
│   └── {appName}.json
└── powerPages/
    └── {siteName}.json
```

### Drift Detection Algorithm
```
for each selector in testSteps:
  result = await page.locator(selector.locator).isVisible({ timeout: 5000 })
  if (!result):
    // Try fallback patterns
    for fallback in selector.fallbacks:
      if await page.locator(fallback).isVisible({ timeout: 2000 }):
        log.warn("Selector drift detected", { field, expected: selector.locator, actual: fallback })
        selectorDrift.push({ field, expected, found: fallback, fallbackUsed: fallback })
        break
    else:
      selectorDrift.push({ field, expected, found: null, fallbackUsed: null })
      throw SelectorNotFoundError(field)
```

### Version Mapping
- Selector files are versioned by D365 release wave (e.g., `v2026.1` = 2026 Wave 1)
- Auto-detect environment version via `Xrm.Utility.getGlobalContext().getVersion()`
- Load matching selector file; warn if version mismatch detected

---

## Error Handling

| Scenario | Behavior |
|----------|----------|
| Browser not installed | Return `{ status: "Error", error: "Run npx playwright install chromium" }` |
| Login failure | Capture screenshot, invalidate session cache, report auth category |
| Selector not found (drift) | Attempt fallback chain, report in `selectorDrift[]` |
| Environment unreachable | Return `{ status: "Error", error: "Environment {url} unreachable" }` |
| Test data setup fails | Skip test, return `{ status: "Skipped", error: "Data factory failed" }` |
| Test data teardown fails | Report orphaned records in `testData.orphaned[]` |
| Session expired mid-test | Re-authenticate automatically, retry current step |
| Spec already exists | Proceed to execution (no re-scaffold) |

---

## Security & Credential Handling

| Concern | Mitigation |
|---------|-----------|
| **Credentials in code** | Never hardcoded — sourced exclusively from env vars (`D365_USERNAME`, `D365_PASSWORD`) |
| **Session storage** | Encrypted at rest (AES-256-GCM); `SESSION_ENCRYPTION_KEY` required in env |
| **Session expiry** | TTL enforced (default 1h); stale tokens automatically refreshed |
| **`.auth/` in git** | MUST be in `.gitignore`; precheck verifies and auto-adds if missing |
| **Screenshots with PII** | Stored locally only; uploaded to ADO (access-controlled); never logged to console |
| **DOM content** | Never captured in full — only targeted element states |
| **Test data cleanup** | Factory always attempts teardown; orphaned records tracked and reported |
| **Env var validation** | Precheck verifies all secrets are non-empty before execution starts |

---

## Cross-Platform Support

| Platform | Login | Navigation | Selectors | Wait Strategy | Workers |
|----------|-------|-----------|-----------|---------------|---------|
| D365 CE (model-driven) | MSAL OAuth → session cookie | `openNewRecord(entity)` | `[data-id]` from form metadata | `waitForFunction(Xrm.Page)` | 1 |
| Canvas Apps | Azure AD → app embed | App URL → screen nav | `[data-control-name]` from app def | `waitForLoadState('networkidle')` | 1 |
| Power Pages | Forms auth or Azure AD | Standard URL navigation | CSS/aria from page HTML | `waitForLoadState('domcontentloaded')` | 2 |
| API (no UI) | Bearer token | N/A | N/A | `waitForResponse()` | 4 |
| Generic Web | Custom login flow | URL-based | CSS/XPath/aria | `waitForSelector()` | 4 |

**Platform auto-detection**: If `platform` is not specified, detect from `envUrl`:
- Contains `.crm.dynamics.com` → `modelDriven`
- Contains `.powerapps.com` → `canvas`
- Contains `.powerpagesportals.com` → `powerPages`
- Otherwise → `web`
