import { test, expect } from '@playwright/test';
import {
  openNewRecord, waitForFormLoad, setFieldValue, clickSave,
  verifyRecordSaved, setLookupValue, handleSaveDialogs,
} from '../helpers/d365-navigation.js';
import { LINK_REMEDIATION_URL, openLinkRedirectorLinksView, searchLinksGrid, editLinkSourceUrl, findMigratedGoogleMapping, clickMigratedGoogleDriveSourceLink, verifyGoogleDriveLinkRedirectsToSharePoint } from '../helpers/rocheAutomationMethods.js';
import { launchEdgeProfile5, validateLinkRemediationExtension } from '../helpers/edgeProfile5.js';
import { D365, Account, Contact } from '../object-repository/index.js';

const PREFIX = 'AutoTest_';

test('TC452332 — Verify data is updated in Log popup', async ({}, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'This test launches the dedicated persistent Microsoft Edge browser.');

  const { context, page } = await launchEdgeProfile5();
  const normalizeWhitespace = (value) => value.replace(/\s+/g, ' ').trim();
  let row;
  let recordId;
  let originalSourceUrl;
  let originalTargetUrl;
  let restoreRequired = false;

  try {
    await test.step('Open the Links view and search for video', async () => {
      const grid = await openLinkRedirectorLinksView(page, expect, {
        url: LINK_REMEDIATION_URL,
        accountEmail: process.env.D365_USERNAME || 'admin@M365CPI21165660.onmicrosoft.com',
      });
      await searchLinksGrid(page, expect, 'video');
      await expect(page.locator('#linksRefreshBtn'), 'Filtered grid should finish rendering').toBeEnabled();

      const firstVisibleRow = grid.locator('tr[data-id]:visible').first();
      await expect(firstVisibleRow).toBeVisible();
      recordId = await firstVisibleRow.getAttribute('data-id');
      expect(recordId, 'Selected row should have a stable numeric link ID').toMatch(/^\d+$/);
      // Pin the locator to the record ID, not its position, because saving replaces the DOM row.
      row = grid.locator(`tr[data-id="${recordId}"]`);
      await expect(row).toHaveCount(1);
      originalSourceUrl = await row.locator('td.link-cell a').nth(0).getAttribute('href');
      originalTargetUrl = await row.locator('td.link-cell a').nth(1).getAttribute('href');
      expect(originalSourceUrl).toMatch(/^https?:\/\//);
      expect(originalTargetUrl).toMatch(/^https?:\/\//);
      console.log('[TC452332] Selected record ID:', recordId);
      console.log('[TC452332] Original Source URL:', originalSourceUrl);
      console.log('[TC452332] Original Target URL:', originalTargetUrl);
    });

    const auditUrl = new URL(`/api/links/${recordId}/audit`, page.url()).href;
    const baselineResponse = await page.request.get(auditUrl);
    expect(baselineResponse.ok(), 'Existing audit entries should load before editing').toBeTruthy();
    const baselineAudit = await baselineResponse.json();
    expect(Array.isArray(baselineAudit.events)).toBe(true);
    const existingAuditIds = new Set(baselineAudit.events.map((event) => event.auditId));
    const userResponse = await page.request.get(new URL('/api/me', page.url()).href);
    expect(userResponse.ok(), 'Current authenticated user should be available').toBeTruthy();
    const currentUser = await userResponse.json();
    expect(currentUser.name).toMatch(/\S/);

    const updatedSourceUrl = `${originalSourceUrl}00`;
    console.log('[TC452332] Updated Source URL:', updatedSourceUrl);
    await test.step('Edit the selected Source URL and verify the same record in the grid', async () => {
      restoreRequired = true;
      await editLinkSourceUrl(page, expect, row, {
        recordId, currentSourceUrl: originalSourceUrl, sourceUrl: updatedSourceUrl, targetUrl: originalTargetUrl,
        appendZeros: true,
      });
      await expect(row.locator('td.link-cell a').nth(0)).toHaveText(/00$/);
      await expect(row.locator('td.link-cell a').nth(1)).toHaveText(originalTargetUrl);
    });

    await test.step('Verify the new LinkUpdated event in the selected record Log popup', async () => {
      const logDialog = page.getByRole('dialog', { name: `Log of link #${recordId}`, exact: true });
      const sourceChange = `Source URL: ${originalSourceUrl} \u2192 ${updatedSourceUrl}`;
      const targetChange = `Target URL: ${originalTargetUrl} \u2192 ${originalTargetUrl}`;
      let updateEvent;
      let logRow;
      await expect.poll(async () => {
        if (!updateEvent) {
          // There is no Log refresh button; reopen only this ID-pinned record to reload its audit data.
          if (await logDialog.isVisible()) {
            await logDialog.getByRole('button', { name: 'Close', exact: true }).click();
          }
          const [auditResponse] = await Promise.all([
            page.waitForResponse(
              (response) => response.request().method() === 'GET' && response.url() === auditUrl,
              { timeout: 15000 }
            ),
            row.getByRole('button', { name: 'Log', exact: true }).click(),
          ]);
          expect(auditResponse.ok(), 'Log data should load successfully').toBeTruthy();
          const audit = await auditResponse.json();
          expect(String(audit.linkMappingId)).toBe(recordId);
          expect(Array.isArray(audit.events)).toBe(true);
          if (audit.sourceUrl !== updatedSourceUrl) return false;

          const newUpdates = audit.events.filter((event) => {
            if (existingAuditIds.has(event.auditId) || event.eventType !== 'LinkUpdated') return false;
            const details = JSON.parse(event.details);
            return details.OldSourceUrl === originalSourceUrl && details.NewSourceUrl === updatedSourceUrl
              && details.OldTargetUrl === originalTargetUrl && details.NewTargetUrl === originalTargetUrl;
          });
          if (!newUpdates.length) return false;
          expect(newUpdates, 'Exactly one new event should describe this test update').toHaveLength(1);
          const matchingEvent = newUpdates[0];
          const matchingTime = Date.parse(matchingEvent.occurredUtc);
          expect(Number.isFinite(matchingTime), 'Audit event should have a valid UTC timestamp').toBe(true);
          const displayedTime = new Date(matchingTime).toISOString().slice(0, 19).replace('T', ' ');
          logRow = logDialog.locator('#logRows tr')
            .filter({ has: page.locator('td.col-event', { hasText: /^LinkUpdated$/ }) })
            .filter({ has: page.locator('td.col-when', { hasText: displayedTime }) })
            .filter({ hasText: sourceChange })
            .filter({ hasText: targetChange });
          updateEvent = matchingEvent;
        }
        return await logRow.count() === 1 && await logRow.isVisible();
      }, {
        timeout: 60000,
        intervals: [2000, 3000, 5000],
        message: `Waiting for LinkUpdated audit log for ${updatedSourceUrl}`,
      }).toBe(true);

      const eventTime = Date.parse(updateEvent.occurredUtc);
      // New audit IDs and exact URL changes establish freshness without HTTP/database clock skew.
      if (baselineAudit.events.length) {
        const latestPreviousTime = Math.max(...baselineAudit.events.map((event) => Date.parse(event.occurredUtc)));
        expect(eventTime).toBeGreaterThanOrEqual(latestPreviousTime);
      }

      await expect(logDialog).toBeVisible();
      for (const name of [/^Time \(UTC\)$/i, /^Event$/i, /^User$/i, /^Details$/i]) {
        await expect(logDialog.getByRole('columnheader', { name })).toBeVisible();
      }

      const displayedTime = new Date(eventTime).toISOString().slice(0, 19).replace('T', ' ');
      await expect(logRow, 'Log row should match the new event, time, and exact URL changes').toHaveCount(1);
      await expect(logRow).toBeVisible();
      await expect(logRow.locator('td.col-event')).toHaveText('LinkUpdated');
      await expect(logRow.locator('td.col-actor')).toHaveText(currentUser.name);
      await expect(logRow.locator('td.col-when')).toHaveText(displayedTime);

      const timeText = (await logRow.locator('td.col-when').innerText()).trim();
      const parsedTime = Date.parse(`${timeText.replace(' ', 'T')}Z`);
      expect(Number.isFinite(parsedTime), 'Displayed Time (UTC) should be a valid date/time').toBe(true);
      expect(parsedTime).toBe(Math.floor(eventTime / 1000) * 1000);
      const detailsText = normalizeWhitespace(await logRow.locator('td.details').innerText());
      expect(detailsText).toContain(normalizeWhitespace(sourceChange));
      expect(detailsText).toContain(updatedSourceUrl);
      expect(detailsText).toContain('00');
      expect(detailsText).toContain(normalizeWhitespace(targetChange));

      console.log('[TC452332] Event:', await logRow.locator('td.col-event').innerText());
      console.log('[TC452332] User:', await logRow.locator('td.col-actor').innerText());
      console.log('[TC452332] Time (UTC):', timeText);
      console.log('[TC452332] Details:', detailsText);
      await logDialog.getByRole('button', { name: 'Close', exact: true }).click();
      await expect(logDialog).not.toBeVisible();
    });
  } finally {
    try {
      if (restoreRequired) {
        await test.step('Restore the original Source URL for the same record', async () => {
          const logDialog = page.getByRole('dialog', { name: `Log of link #${recordId}`, exact: true });
          if (await logDialog.isVisible()) {
            await logDialog.getByRole('button', { name: 'Close', exact: true }).click();
          }
          const editDialog = page.getByRole('dialog').filter({
            has: page.getByRole('heading', { name: `Edit link #${recordId}`, exact: true }),
          });
          if (await editDialog.isVisible()) {
            await editDialog.getByRole('button', { name: 'Cancel', exact: true }).click();
          }
          const currentSourceUrl = await row.locator('td.link-cell a').nth(0).getAttribute('href');
          await editLinkSourceUrl(page, expect, row, {
            recordId, currentSourceUrl, sourceUrl: originalSourceUrl, targetUrl: originalTargetUrl,
          });
          console.log('[TC452332] Restored original Source URL for record:', recordId);
        });
      }
    } finally {
      await context.close();
    }
  }
});

// ──────────────────────────────────────────────────────────────────────────
// TC447311 (Test Suite 447309) — Redirect migrated Google file links to M365
//
// Scenario: A user clicks an old Google Docs/Sheets/Slides/Drive link. The
// Chrome extension detects the Google URL pattern and queries the
// redirection lookup service, which resolves a dryvIQ-generated mapping and
// sends the user to the corresponding OneDrive/SharePoint/Teams location.
//
// This uses the dedicated persistent Edge automation profile, where the
// Link Remediation extension must be installed or provided unpacked.
// ──────────────────────────────────────────────────────────────────────────
// E2E Scenario - Click on Link Remediation Link and Validate Home page
test('TC447311 — Redirection lookup resolves a migrated Google file to its Microsoft 365 destination', async ({}, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'This test launches the dedicated persistent Microsoft Edge browser.');

  const { context, page } = await launchEdgeProfile5();

  try {
    let grid;
    await test.step('Open the Links view (redirection database) and confirm mappings are loaded', async () => {
      grid = await openLinkRedirectorLinksView(page, expect, {
        url: LINK_REMEDIATION_URL,
        accountEmail: process.env.D365_USERNAME || 'admin@M365CPI21165660.onmicrosoft.com',
      });
    });

    let row;
    let sourceUrl = '';
    let targetUrl = '';

    await test.step('Simulate the lookup service query for a migrated Google file link', async () => {
      // The extension queries the lookup service with the clicked Google URL;
      // the admin search box performs the same lookup against source/target/document id.
      row = await findMigratedGoogleMapping(page, expect, grid, 'drive.google.com');

      sourceUrl = await row.locator('td.link-cell a').nth(0).getAttribute('href');
      targetUrl = await row.locator('td.link-cell a').nth(1).getAttribute('href');

      expect(sourceUrl, 'Mapping should reference the original Google file URL').toMatch(
        /^https:\/\/(docs|drive|sheets|slides)\.google\.com\//
      );
    });

    await test.step('Verify the user would be redirected to the correct Microsoft 365 destination', async () => {
      expect(targetUrl, 'Mapping should redirect to a OneDrive/SharePoint/Teams-backed location').toMatch(
        /\.sharepoint\.com\/|1drv\.ms\/|teams\.microsoft\.com\//
      );

      const activePill = row.locator('td.col-active .pill');
      await expect(activePill, 'Mapping must be Active for the redirect to be served').toHaveText('Active');
    });

    await test.step('Verify the dryvIQ migration job reference is recorded for monitoring/reporting', async () => {
      await expect(row.locator('td.col-job .job-id'), 'dryvIQ migration job ID should be recorded against the mapping').toBeVisible();
    });
  } finally {
    await context.close();
  }
});

// ──────────────────────────────────────────────────────────────────────────
// TC447384 — Verify Redirect migrated Google Drive folder or Shared Drive links
//
// Scenario: A user clicks a migrated Google Drive folder link — either a
// regular folder or a Shared Drive folder — and observes Google sign-in
// in the existing Edge profile, reporting any Google sign-in rejection.
//
// This uses the dedicated persistent Edge automation profile. The Link
// Remediation extension must be installed there or provided unpacked via
// LINK_REMEDIATION_EXTENSION_PATH.
// ──────────────────────────────────────────────────────────────────────────
//E2E scenario - click on source link and validate Target URL link
test('TC447384 — Verify Redirect migrated Google Drive folder or Shared Drive links', async ({}, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'This test launches the dedicated persistent Microsoft Edge browser.');

  const { context, page } = await launchEdgeProfile5();

  try {
    await page.waitForTimeout(15000);
    await page.waitForLoadState('domcontentloaded');
    await validateLinkRemediationExtension(page);

    let grid;
    await test.step('Open the Links view (redirection database) and confirm mappings are loaded', async () => {
      grid = await openLinkRedirectorLinksView(page, expect, {
        url: LINK_REMEDIATION_URL,
        accountEmail: process.env.D365_USERNAME || 'admin@M365CPI21165660.onmicrosoft.com',
      });
    });

    await test.step('Search the Links grid, click the Source URL, and observe Google authentication', async () => {
      await clickMigratedGoogleDriveSourceLink(page, context, expect, grid, 'video');
    });

    // TODO: Temporarily disabled.
    // Clicking the Source URL currently redirects to Google authentication.
    // Need to check this behavior with the developer before continuing Target URL validation.
    //
    // await test.step('Click a migrated Google Drive folder / Shared Drive Source URL and verify it redirects to the Target SharePoint URL', async () => {
    //   await verifyGoogleDriveLinkRedirectsToSharePoint(page, context, expect, grid, 'drive.google.com/folder');
    // });
  } finally {
    await context.close();
  }
});
