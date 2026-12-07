import { test as base, expect } from '@playwright/test';
import { launchEdgeProfile5 } from '../helpers/edgeProfile5.js';
import {
  LINK_REMEDIATION_URL,
  openLinkRedirectorLinksView,
  verifyRocheGoogleLinkRedirectorExtension,
} from '../helpers/rocheAutomationMethods.js';

const test = base.extend({
  page: async ({}, use) => {
    const { context, page } = await launchEdgeProfile5();
    try {
      await use(page);
    } finally {
      await context.close();
    }
  },
});

test('TC449080 - Verify Link Remediation Extension - Roche', async ({ page }) => {
  await openLinkRedirectorLinksView(page, expect, {
    url: LINK_REMEDIATION_URL,
    accountEmail: process.env.D365_USERNAME || 'admin@M365CPI21165660.onmicrosoft.com',
  });
  await page.waitForTimeout(10000);
  await verifyRocheGoogleLinkRedirectorExtension(page, expect);
});