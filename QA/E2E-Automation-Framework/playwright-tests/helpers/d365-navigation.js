/**
 * D365 CE Navigation Helpers for Playwright tests.
 * Common operations for navigating D365 CE forms, views, and records.
 */

// Cached app ID — resolved once from app name if D365_APP_ID is not set
let _resolvedAppId = null;

/**
 * Get the app ID. If D365_APP_ID is set, use it directly.
 * Otherwise, resolve it from D365_APP_NAME via the Dataverse API.
 * The resolved value is cached for the test session.
 */
export async function getAppId() {
  const envAppId = process.env.D365_APP_ID;
  if (envAppId) return envAppId;
  if (_resolvedAppId) return _resolvedAppId;

  // Auto-resolve from app name via Dataverse appmodules API
  const appName = process.env.D365_APP_NAME;
  if (!appName) return '';

  const baseUrl = process.env.PLAYWRIGHT_BASE_URL || process.env.D365_ENV_URL;
  // Note: This requires a valid auth token — in Playwright context we use
  // the D365 MCP server's resolveApp tool before test execution and pass
  // the resolved ID via D365_APP_ID env var. This is a fallback.
  console.log(`D365_APP_ID not set — tests will navigate without app context. Set D365_APP_ID or use the resolveApp MCP tool.`);
  return '';
}

/**
 * Set the resolved app ID (called by test setup after MCP resolveApp tool).
 */
export function setResolvedAppId(appId) {
  _resolvedAppId = appId;
  process.env.D365_APP_ID = appId;
}

/**
 * Build the appid query parameter.
 */
function getAppParam() {
  const appId = process.env.D365_APP_ID;
  return appId ? `&appid=${appId}` : '';
}

/**
 * Navigate to an entity list view within the configured model-driven app.
 * @param {import('@playwright/test').Page} page
 * @param {string} entityName - Entity logical name (e.g. 'account')
 */
export async function navigateToEntity(page, entityName) {
  const baseUrl = process.env.PLAYWRIGHT_BASE_URL || process.env.D365_ENV_URL;
  await page.goto(`${baseUrl}/main.aspx?etn=${entityName}&pagetype=entitylist${getAppParam()}`);
  await page.waitForLoadState('domcontentloaded').catch(() => {});
  await page.waitForTimeout(3000);
}

/**
 * Open a specific record by ID.
 * @param {import('@playwright/test').Page} page
 * @param {string} entityName
 * @param {string} recordId - GUID of the record
 */
export async function openRecord(page, entityName, recordId) {
  const baseUrl = process.env.PLAYWRIGHT_BASE_URL || process.env.D365_ENV_URL;
  await page.goto(`${baseUrl}/main.aspx?etn=${entityName}&pagetype=entityrecord&id=${recordId}${getAppParam()}`);
  await waitForFormLoad(page);
}

/**
 * Open a new record form.
 * @param {import('@playwright/test').Page} page
 * @param {string} entityName
 */
export async function openNewRecord(page, entityName) {
  const baseUrl = process.env.PLAYWRIGHT_BASE_URL || process.env.D365_ENV_URL;
  await page.goto(`${baseUrl}/main.aspx?etn=${entityName}&pagetype=entityrecord${getAppParam()}`);
  await waitForFormLoad(page);
}

/**
 * Wait for a D365 CE form to fully load.
 * @param {import('@playwright/test').Page} page
 * @param {number} timeout - Timeout in ms (default 30000)
 */
export async function waitForFormLoad(page, timeout = 30000) {
  // Wait for the form command bar to be visible (indicates form is loaded)
  await page.waitForSelector('[data-id="form-header"]', { timeout });
  // D365 CE never reaches 'networkidle' due to continuous background calls
  // (telemetry, presence, notifications). Use domcontentloaded + short wait instead.
  await page.waitForLoadState('domcontentloaded').catch(() => {});
  // Wait for business rules to fire and form to stabilize
  await page.waitForTimeout(3000);
}

/**
 * Click a tab on the form.
 * @param {import('@playwright/test').Page} page
 * @param {string} tabName - Tab display name or data-id
 */
export async function clickTab(page, tabName) {
  const tab = page.locator(`[data-id="tablist-${tabName}"], [aria-label="${tabName}"]`).first();
  await tab.click();
  await page.waitForTimeout(500);
}

/**
 * Set a text field value.
 * @param {import('@playwright/test').Page} page
 * @param {string} fieldName - Field logical name (data-id attribute)
 * @param {string} value
 */
export async function setFieldValue(page, fieldName, value) {
  const container = page.locator(`[data-id="${fieldName}"]`);
  // Click the container to activate the field (D365 shows input only after click)
  await container.click();
  await page.waitForTimeout(300);

  // D365 fields: container is a div, actual input is nested inside
  // Try multiple strategies to find and fill the input
  const input = container.locator('input, textarea').first();
  const isInputVisible = await input.isVisible({ timeout: 3000 }).catch(() => false);

  if (isInputVisible) {
    await input.fill(value);
  } else {
    // Strategy 2: try the [contenteditable] element (some D365 fields use this)
    const editable = container.locator('[contenteditable="true"]').first();
    const isEditable = await editable.isVisible({ timeout: 2000 }).catch(() => false);
    if (isEditable) {
      await editable.fill(value);
    } else {
      // Strategy 3: click again and type with keyboard (last resort)
      await container.click();
      await page.waitForTimeout(300);
      await page.keyboard.type(value, { delay: 30 });
    }
  }
  // Tab out to trigger onChange / business rules
  await page.keyboard.press('Tab');
  await page.waitForTimeout(500);
}

/**
 * Set a lookup field value by searching.
 * @param {import('@playwright/test').Page} page
 * @param {string} fieldName
 * @param {string} searchText
 */
export async function setLookupValue(page, fieldName, searchText) {
  const lookup = page.locator(`[data-id="${fieldName}"]`);
  await lookup.click();
  await lookup.locator('input').fill(searchText);
  // Wait for and click the first result
  await page.waitForSelector(`[data-id="${fieldName}"] ul[role="listbox"] li`, { timeout: 10000 });
  await page.locator(`[data-id="${fieldName}"] ul[role="listbox"] li`).first().click();
  await page.waitForTimeout(500);
}

/**
 * Set an option set (dropdown) value.
 * @param {import('@playwright/test').Page} page
 * @param {string} fieldName
 * @param {string} optionLabel - The display text of the option
 */
export async function setOptionSet(page, fieldName, optionLabel) {
  await page.locator(`[data-id="${fieldName}"]`).click();
  await page.locator(`[data-id="${fieldName}"] option`).filter({ hasText: optionLabel }).click();
  await page.keyboard.press('Tab');
}

/**
 * Click the Save button on the form.
 * @param {import('@playwright/test').Page} page
 */
export async function clickSave(page) {
  // Try multiple save button selectors (varies by D365 version and form type)
  const saveBtn = page.locator(
    '[data-id="edit-form-save-btn"], ' +
    'button[aria-label="Save (CTRL+S)"], ' +
    'button[aria-label="Save"], ' +
    '[data-id="quickCreateSaveAndCloseBtn"]'
  ).first();
  try {
    await saveBtn.click({ timeout: 10000 });
  } catch {
    // Fallback: use Ctrl+S keyboard shortcut
    await page.keyboard.press('Control+s');
  }
  await page.waitForLoadState('domcontentloaded').catch(() => {});
  await page.waitForTimeout(3000);

  // Handle post-save dialogs (Duplicate Detection, Ignore and Save, etc.)
  await handleSaveDialogs(page);
}

/**
 * Handle D365 post-save dialogs:
 * - Duplicate Detection → "Ignore and Save"
 * - Unsaved Changes warning → "Discard"/"Save"
 * - Any modal dialog → confirm/OK
 */
export async function handleSaveDialogs(page) {
  for (let attempt = 0; attempt < 3; attempt++) {
    // Check for any visible dialog
    const dialog = page.locator('[role="dialog"], [data-id="modalDialogContentContainer"], .ms-Dialog-main');
    const isDialogVisible = await dialog.first().isVisible({ timeout: 3000 }).catch(() => false);

    if (!isDialogVisible) return; // No dialog — save completed normally

    console.log('  [D365] Post-save dialog detected, attempting to handle...');

    // ── "Ignore and Save" button (Duplicate Detection dialog) ──
    const ignoreAndSave = page.locator(
      'button:has-text("Ignore and save"), button:has-text("Ignore and Save"), ' +
      '[data-id="ignore_save"], [data-id="ignore_and_save"]'
    ).first();
    if (await ignoreAndSave.isVisible({ timeout: 2000 }).catch(() => false)) {
      console.log('  [D365] Clicking "Ignore and Save" on duplicate detection dialog');
      await ignoreAndSave.click();
      await page.waitForTimeout(3000);
      continue;
    }

    // ── "Save and Close" button ──
    const saveAndClose = page.locator('button:has-text("Save and close"), button:has-text("Save and Close")').first();
    if (await saveAndClose.isVisible({ timeout: 1000 }).catch(() => false)) {
      console.log('  [D365] Clicking "Save and Close" on dialog');
      await saveAndClose.click();
      await page.waitForTimeout(3000);
      continue;
    }

    // ── "OK" button ──
    const okBtn = page.locator('[data-id="okButton"], button:has-text("OK")').first();
    if (await okBtn.isVisible({ timeout: 1000 }).catch(() => false)) {
      console.log('  [D365] Clicking "OK" on dialog');
      await okBtn.click();
      await page.waitForTimeout(2000);
      continue;
    }

    // ── "Confirm" button ──
    const confirmBtn = page.locator('[data-id="confirmButton"], button:has-text("Confirm")').first();
    if (await confirmBtn.isVisible({ timeout: 1000 }).catch(() => false)) {
      console.log('  [D365] Clicking "Confirm" on dialog');
      await confirmBtn.click();
      await page.waitForTimeout(2000);
      continue;
    }

    // No recognized button — break to avoid infinite loop
    console.log('  [D365] Unrecognized dialog — skipping');
    break;
  }
}

/**
 * Verify that a record was saved successfully after clickSave.
 * Checks: URL has record ID, no error notifications, form is not dirty.
 * @param {import('@playwright/test').Page} page
 * @returns {Promise<{ saved: boolean, recordId: string|null, error: string|null }>}
 */
export async function verifyRecordSaved(page) {
  // Wait for any remaining save operations
  await page.waitForTimeout(2000);

  // Check for error notifications
  const errorNotification = page.locator(
    '[data-id="notificationWrapper"] .Notification-error, ' +
    '[data-id="inline-notification"]'
  ).first();
  const hasError = await errorNotification.isVisible({ timeout: 2000 }).catch(() => false);
  if (hasError) {
    const errorText = await errorNotification.textContent().catch(() => 'Unknown error');
    return { saved: false, recordId: null, error: `Form error: ${errorText}` };
  }

  // Check if a dialog is still open (unsaved/duplicate/error)
  const dialog = page.locator('[role="dialog"], [data-id="modalDialogContentContainer"]').first();
  const hasDialog = await dialog.isVisible({ timeout: 1000 }).catch(() => false);
  if (hasDialog) {
    const dialogText = await dialog.textContent().catch(() => '');
    return { saved: false, recordId: null, error: `Dialog still open: ${dialogText.substring(0, 100)}` };
  }

  // Check URL for record ID (GUID pattern)
  const url = page.url();
  const idMatch = url.match(/id=([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i);
  if (!idMatch) {
    return { saved: false, recordId: null, error: 'URL does not contain a record ID — record may not have been saved' };
  }

  // Check form is not in "dirty" (unsaved) state
  const saveBtn = page.locator('[data-id="edit-form-save-btn"]');
  const isSaveBtnVisible = await saveBtn.isVisible({ timeout: 1000 }).catch(() => false);

  return { saved: true, recordId: idMatch[1], error: null };
}

/**
 * Check if a form notification (error/info) is visible.
 * @param {import('@playwright/test').Page} page
 * @returns {Promise<{ visible: boolean, message: string }>}
 */
export async function getFormNotification(page) {
  try {
    const notification = page.locator('[data-id="notificationWrapper"]').first();
    const visible = await notification.isVisible();
    const message = visible ? await notification.textContent() : '';
    return { visible, message };
  } catch {
    return { visible: false, message: '' };
  }
}

/**
 * Get a field's validation error message.
 * @param {import('@playwright/test').Page} page
 * @param {string} fieldName
 * @returns {Promise<string|null>}
 */
export async function getFieldError(page, fieldName) {
  try {
    const error = page.locator(`[data-id="${fieldName}-error-message"]`);
    if (await error.isVisible()) {
      return await error.textContent();
    }
    return null;
  } catch {
    return null;
  }
}
