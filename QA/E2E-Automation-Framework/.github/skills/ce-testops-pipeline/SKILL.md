---
name: ce-testops-pipeline
description: "**WORKFLOW SKILL** — End-to-end D365 CE test automation pipeline. USE FOR: reading a user story from ADO, generating test cases via LLM, creating test plan/suite/cases in ADO, executing Playwright UI tests against D365 CE, and updating ADO test results with comments and screenshots. Covers the full flow: ADO User Story → Test Case Generation → Test Plan Management → Playwright Execution → ADO Result Updates."
---

# AI Enabled Test Automation Framework — Skill Guide

## Overview

This framework automates D365 CE testing end-to-end:

```
ADO User Story (Agile)
  ↓
Read Description + AC + FDD/TDD
  ↓
Normalize Story (internal JSON)
  ↓
Generate Test Case Designs (LLM)
  ↓
ADO Test Plan
  └── Requirement-based Suite (User Story)
      └── Test Cases
  ↓
Playwright Execution
  ↓
Update ADO Test Results
  ↓
Add automated comment + evidence (screenshots)
```

---

## Prerequisites

Before running the framework for a new user story, ensure:

1. **`.env` file** is configured with:
   - `ADO_ORG_URL`, `ADO_PROJECT`, `ADO_PAT` — Azure DevOps connection
   - `D365_ENV_URL`, `D365_USERNAME`, `D365_PASSWORD`, `D365_MFA_KEY` — D365 CE login
   - `D365_APP_NAME` or `D365_APP_ID` — Target model-driven app (e.g., "CRM Hub")
   - `LLM_PROVIDER` — `azure-openai` (default), `openai`, or `claude`
   - `AZURE_OPENAI_ENDPOINT`, `AZURE_OPENAI_API_KEY`, `AZURE_OPENAI_DEPLOYMENT` — Azure OpenAI
   - `OPENAI_API_KEY`, `OPENAI_MODEL` — Direct OpenAI (default model: `gpt-4o`)
   - `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` — Anthropic Claude (default model: `claude-sonnet-4-20250514`)
   - `PLAYWRIGHT_HEADLESS=false` — Set to `false` to see browser during execution
   - `MCP_ADO_PORT`, `MCP_D365_PORT`, `MCP_PLAYWRIGHT_PORT` — MCP server ports (defaults: 3001, 3002, 3003)

2. **Dependencies** installed: `npm install`
3. **Playwright browsers**: `npx playwright install chromium`

---

## Phase 1: Generate Test Cases (One-Time Per User Story)

### Step 1: Run the Pipeline

```bash
# Interactive mode (prompts for all inputs):
node scripts/run-pipeline.js

# CLI mode (pass all inputs):
node scripts/run-pipeline.js --storyId=<ID> --planId=<PLAN_ID> --suiteId=<SUITE_ID>
```

### What It Does

| Step | Action |
|------|--------|
| 1 | Reads user story from ADO (description, acceptance criteria, FDD/TDD links) |
| 2 | Normalizes story: HTML → clean text, extracts AC array, area path, iteration path |
| 3 | Resolves test plan (creates new or uses existing by `--planId`) |
| 4 | Creates requirement-based suite linked to user story (or uses existing by `--suiteId`) |
| 5 | **Checks for existing test cases** — skips generation if already present |
| 6 | Generates test cases via Azure OpenAI (covers positive, negative, boundary, security per AC) |
| 7 | Creates test case work items in ADO with steps, priority, area/iteration path |
| 8 | Links all test cases to the requirement suite |

### Inputs

| Input | Required | Description |
|-------|----------|-------------|
| `storyId` | Yes | ADO User Story work item ID |
| `planId` | No | Existing test plan ID. If omitted, creates a new plan named `"{Project} — {Sprint} Test Plan"` |
| `suiteId` | No | Existing suite ID. If omitted, creates a requirement-based suite for the user story |

### Outputs

| File | Content |
|------|---------|
| `output/US{id}-normalized.json` | Normalized story spec |
| `output/US{id}-test-cases.json` | Generated TestCaseDesign[] array |
| `output/US{id}-ado-mapping.json` | Mapping: externalKey → ADO test case ID |

### Idempotency

- If the suite already has test cases, generation is **skipped** (no duplicates)
- To regenerate, remove existing test cases from the suite in ADO first
- Test plan and suite creation is idempotent (reuses if exists)

---

## Phase 2: Execute Tests (Repeatable — Run Multiple Times)

### Step 2: Run Execution

```bash
# Interactive mode:
node scripts/run-execution.js

# CLI mode:
node scripts/run-execution.js --planId=<PLAN_ID> --suiteId=<SUITE_ID>

# With visible browser:
node scripts/run-execution.js --planId=<PLAN_ID> --suiteId=<SUITE_ID> --headless=false
```

### What It Does

| Step | Action |
|------|--------|
| 1 | Loads test cases from ADO suite (test points) |
| 2 | Runs Playwright tests against D365 CE (login → MFA → navigate → interact → assert) |
| 3 | Creates a **new test run** in ADO (each execution creates a new run — history preserved) |
| 4 | Updates each test case result as Pass/Fail with duration |
| 5 | Completes the test run |
| 6 | Uploads failure screenshots as ADO attachments |
| 7 | Adds rich HTML comments to each test case with functional context |

### ADO Comments Format

**For Passed tests:**
> ✅ Automated Test Execution
> - Test Case: Access Account Creation Form
> - Result: **Passed**
> - Duration: 11.5 seconds
> - All test steps completed successfully.

**For Failed tests:**
> ❌ Automated Test Execution
> - Failed At: **Click Save on the Account form**
> - Screenshots: 1 screenshot(s) attached to test run
>
> **📍 Where it failed:**
> Page: Account form
> Action: Click Save on the Account form
> What happened: The Account form did not finish loading...
>
> **🔍 Suggested Actions:**
> - Check D365 environment performance
> - Review attached screenshot
>
> **🔧 Technical Details** (collapsed)

### Re-execution

Every run creates a **new ADO test run** — all previous results are preserved:
```bash
# Run 1
node scripts/run-execution.js --planId=1786 --suiteId=1788
# Run 2 (same command, new test run created)
node scripts/run-execution.js --planId=1786 --suiteId=1788
```

---

## Adding a New Entity (e.g., Contact, Lead, Opportunity)

### Step 1: Create Object Repository

Create `playwright-tests/object-repository/{entity}.js`. See `contact.js` for a real example:

```javascript
export const ContactEntity = {
  logicalName: 'contact',
  displayName: 'Contact',
  fields: {
    firstName:       'firstname',
    lastName:        'lastname',
    fullName:        'fullname',
    email:           'emailaddress1',
    phone:           'telephone1',
    mobilePhone:     'mobilephone',
    jobTitle:        'jobtitle',
    accountId:       'parentcustomerid',
    address1Street:  'address1_line1',
    address1City:    'address1_city',
    address1State:   'address1_stateorprovince',
    address1Zip:     'address1_postalcode',
    address1Country: 'address1_country',
  },
  mandatoryFields: ['lastname'],
  quickCreate: {
    formContainer:   '[data-id="quickCreateRoot"], [data-id="MscrmControls.Containers.QuickFormContainer"]',
    saveBtn:         '[data-id="quickCreateSaveAndCloseBtn"]',
    saveAndNewBtn:   '[data-id="quickCreateSaveAndNewBtn"]',
    cancelBtn:       '[data-id="quickCreateCancelBtn"]',
  },
  testData: {
    valid: { firstName: 'AutoTest', lastName: `Contact_${Date.now()}`, email: 'autotest.contact@example.com' },
    invalid: { emptyLastName: '' },
  },
};
```

Register in `playwright-tests/object-repository/index.js`:
```javascript
export { ContactEntity as Contact } from './contact.js';
```

**Currently registered entities:** Account, Contact

### Step 2: Create Playwright Spec

Create `playwright-tests/specs/{entity}-create.spec.js` following the pattern in `account-create.spec.js`:

```javascript
import { test, expect } from '@playwright/test';
import { loginToD365 } from '../helpers/d365-login.js';
import {
  openNewRecord, setFieldValue, setLookupValue, clickSave,
  verifyRecordSaved, handleSaveDialogs,
} from '../helpers/d365-navigation.js';
import { D365, Contact } from '../object-repository/index.js';

test.describe('Contact Creation', () => {
  test.beforeEach(async ({ page }) => { await loginToD365(page); });

  test('US{id}-AC0-Positive-01 — Create contact', async ({ page }) => {
    await test.step('Open new Contact form', async () => {
      await openNewRecord(page, Contact.logicalName);
      await expect(page.locator(D365.field.byDataId(Contact.fields.lastName))).toBeVisible({ timeout: 30000 });
    });
    await test.step('Enter Last Name', async () => {
      await setFieldValue(page, Contact.fields.lastName, Contact.testData.valid.lastName);
    });
    await test.step('Click Save', async () => {
      await clickSave(page);
      await handleSaveDialogs(page);
    });
    await test.step('Verify saved', async () => {
      const result = await verifyRecordSaved(page);
      expect(result.saved, `Not saved: ${result.error}`).toBeTruthy();
    });
  });
});
```

### Step 3: Run Execution with New Spec

```bash
node scripts/run-execution.js --planId=<PLAN_ID> --suiteId=<SUITE_ID> --spec=contact-create.spec.js
```

---

## Key Files Reference

| File | Purpose |
|------|---------|
| `scripts/run-pipeline.js` | Generate test cases and push to ADO |
| `scripts/run-execution.js` | Execute tests and update ADO results |
| `scripts/generate-report.js` | Generate standalone HTML email report from execution data |
| `playwright-tests/helpers/d365-login.js` | D365 CE login with MFA/TOTP |
| `playwright-tests/helpers/d365-navigation.js` | Form helpers (see Navigation Helpers below) |
| `playwright-tests/object-repository/common.js` | D365 common selectors (form, notifications, dialogs, fields) |
| `playwright-tests/object-repository/account.js` | Account entity selectors + test data |
| `playwright-tests/object-repository/contact.js` | Contact entity selectors + Quick Create + test data |
| `playwright-tests/object-repository/index.js` | Central export for all entities |
| `playwright-tests/specs/account-create.spec.js` | Account creation tests |
| `playwright-tests/specs/account-contact.spec.js` | Account-Contact relationship tests (lookup, Quick Create) |
| `playwright-tests/playwright.config.js` | Playwright config (loads .env, sets headless, reporters) |
| `config/config.js` | Env loader with multi-provider LLM config |
| `.env` | All credentials and configuration |

---

## Navigation Helpers (`d365-navigation.js`)

All exported functions available for specs:

| Function | Purpose |
|----------|---------||
| `getAppId()` | Resolve D365 app ID (from env or Dataverse API) |
| `setResolvedAppId(appId)` | Cache resolved app ID for session |
| `navigateToEntity(page, entityName)` | Navigate to entity list view |
| `openRecord(page, entityName, recordId)` | Open specific record by ID |
| `openNewRecord(page, entityName)` | Open new record form |
| `waitForFormLoad(page, timeout)` | Wait for form load (`domcontentloaded` + stabilization) |
| `clickTab(page, tabName)` | Click a form tab |
| `setFieldValue(page, fieldName, value)` | Set text field (multi-strategy: input, contenteditable, keyboard) |
| `setLookupValue(page, fieldName, searchText)` | Set lookup field by search text |
| `setOptionSet(page, fieldName, optionLabel)` | Set option set by label |
| `clickSave(page)` | Click Save button |
| `handleSaveDialogs(page)` | Handle Ignore/Save, OK, Confirm dialogs |
| `verifyRecordSaved(page)` | Verify record was saved successfully |
| `getFormNotification(page)` | Get form-level notification text |
| `getFieldError(page, fieldName)` | Get field-level error message |

---

## D365 CE Selector Patterns

When writing specs, use the Object Repository pattern:

```javascript
import { D365, Account, Contact } from '../object-repository/index.js';

// Field container:    D365.field.byDataId(Account.fields.accountName)  → '[data-id="name"]'
// Field input:        D365.field.input(Account.fields.accountName)     → '[data-id="name"] input'
// Field error:        D365.field.errorMessage(Account.fields.accountName)
// Save button:        D365.form.saveBtn
// Notification:       D365.notification.wrapper
// Dialog confirm:     D365.dialog.confirmBtn
// Ignore and Save:    D365.dialog.ignoreAndSaveBtn
// Tab:                D365.nav.tabList('SUMMARY_TAB')
// Quick Create:       Contact.quickCreate.formContainer
// Quick Create Save:  Contact.quickCreate.saveBtn
```

---

## Troubleshooting

| Problem | Solution |
|---------|----------|
| Login fails with MFA | Check `D365_MFA_KEY` in `.env` — must be the base32 TOTP secret |
| Login stuck on "Pick an account" | Clear auth cache: `Remove-Item -Recurse playwright-tests/.auth` |
| Test times out on form load | D365 uses background API calls — `waitForFormLoad` uses `domcontentloaded` not `networkidle` |
| `setFieldValue` fails | D365 fields are `<div>` containers — the helper clicks container then fills nested `<input>` |
| `clickSave` popup not handled | `handleSaveDialogs()` handles "Ignore and Save", "OK", "Confirm" dialogs |
| Browser not visible | Set `--headless=false` and ensure `.env` has `PLAYWRIGHT_HEADLESS=false` |
| ADO comments fail | Comments API needs preview version — already configured as `7.1-preview.4` |
| Test count mismatch | Spec must have exactly the same number of tests as ADO suite test cases |
| Lookup selector changes | Use `discover-lookup.spec.js` to debug — captures DOM screenshots |
| Quick Create not found | Check `Contact.quickCreate.formContainer` selector covers both variants |
| App ID not resolved | Set `D365_APP_ID` in `.env` or use `resolveApp` D365 MCP tool before execution |
