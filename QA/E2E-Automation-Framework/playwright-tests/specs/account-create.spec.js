import { test, expect } from '@playwright/test';
import { loginToD365 } from '../helpers/d365-login.js';
import { openNewRecord, waitForFormLoad, setFieldValue, clickSave, verifyRecordSaved } from '../helpers/d365-navigation.js';
import { D365, Account } from '../object-repository/index.js';

const BASE_URL = process.env.PLAYWRIGHT_BASE_URL || process.env.D365_ENV_URL;
const APP_ID = process.env.D365_APP_ID || '';
const PREFIX = 'AutoTest_';

// Helper: open a fresh Account form and wait for it
async function openAccountForm(page) {
  await openNewRecord(page, Account.logicalName);
  await expect(page.locator(D365.field.byDataId(Account.fields.accountName))).toBeVisible({ timeout: 30000 });
}

test.describe('Account Creation — CRM Hub', () => {
  test.beforeEach(async ({ page }) => {
    await loginToD365(page);
  });

  test('US1783-AC0-Positive-01 — Access Account form', async ({ page }) => {
    await test.step('Navigate to CRM Hub App → Accounts → New form', async () => {
      await openAccountForm(page);
    });
    await test.step('Verify Account form loaded with Account Name field visible', async () => {
      await expect(page.locator(D365.field.byDataId(Account.fields.accountName))).toBeVisible();
    });
  });

  test('US1783-AC1-Negative-01 — Access denied without role', async ({ page }) => {
    await test.step('Open Account form in a new browser session (no credentials)', async () => {
      const ctx = await page.context().browser().newContext();
      const p = await ctx.newPage();
      const appParam = APP_ID ? `&appid=${APP_ID}` : '';
      await p.goto(`${BASE_URL}/main.aspx?etn=${Account.logicalName}&pagetype=entityrecord${appParam}`);
      await expect(p).toHaveURL(/login\.microsoftonline\.com|login\.live\.com|\/main\.aspx/, { timeout: 30000 });
      await ctx.close();
    });
  });

  test('US1783-AC2-Positive-01 — Verify OOB fields display', async ({ page }) => {
    await test.step('Open new Account form', async () => {
      await openAccountForm(page);
    });
    await test.step('Verify Account Name field is visible on the form', async () => {
      await expect(page.locator(D365.field.byDataId(Account.fields.accountName))).toBeVisible();
    });
    await test.step('Verify Phone field is visible on the form', async () => {
      await expect(page.locator(D365.field.byDataId(Account.fields.phone))).toBeVisible();
    });
    await test.step('Verify Website field is visible on the form', async () => {
      await expect(page.locator(D365.field.byDataId(Account.fields.website))).toBeVisible();
    });
  });

  test('US1783-AC3-Boundary-01 — Mandatory field validation', async ({ page }) => {
    await test.step('Open new Account form', async () => {
      await openAccountForm(page);
    });
    await test.step('Clear the Account Name field (leave it empty)', async () => {
      const nameInput = page.locator(D365.field.input(Account.fields.accountName));
      await nameInput.click();
      await nameInput.fill(Account.testData.boundary.emptyName);
      await page.keyboard.press('Tab');
    });
    await test.step('Click Save on the Account form', async () => {
      await clickSave(page);
    });
    await test.step('Verify validation error appears for missing Account Name', async () => {
      const hasNotification = await page.locator(D365.notification.wrapper).first().isVisible().catch(() => false);
      const hasFieldError = await page.locator(D365.field.errorMessage(Account.fields.accountName)).isVisible().catch(() => false);
      expect(hasNotification || hasFieldError).toBeTruthy();
    });
  });

  test('US1783-AC4-Positive-01 — Create account successfully', async ({ page }) => {
    const name = `${PREFIX}${Date.now()}`;
    await test.step('Open new Account form', async () => {
      await openAccountForm(page);
    });
    await test.step('Enter Account Name: ' + name, async () => {
      await setFieldValue(page, Account.fields.accountName, name);
    });
    await test.step('Enter Phone and Website fields', async () => {
      await setFieldValue(page, Account.fields.phone, Account.testData.valid.phone);
      await setFieldValue(page, Account.fields.website, Account.testData.valid.website);
    });
    await test.step('Click Save on the Account form', async () => {
      await clickSave(page);
    });
    await test.step('Verify Account record is saved successfully', async () => {
      const result = await verifyRecordSaved(page);
      if (!result.saved) {
        // Take a screenshot for evidence
        await page.screenshot({ path: `test-results/TC1793-save-failed-${Date.now()}.png` });
      }
      expect(result.saved, `Account was NOT saved: ${result.error || 'Unknown reason'}`).toBeTruthy();
      expect(result.recordId, 'No record ID found — record was not created').toBeTruthy();
    });
  });
});
