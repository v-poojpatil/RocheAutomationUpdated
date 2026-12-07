import { test, expect } from '@playwright/test';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import {
  launchAuthenticatedAdminApiSession,
  verifyLinksLookupApi,
  verifyCreateAndDeleteLinkMappingApi,
} from '../helpers/rocheAutomationAPIMethods.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const testData = JSON.parse(
  readFileSync(resolve(__dirname, '..', 'test-data', 'rocheAutomationAPI.data.json'), 'utf-8')
);

// ──────────────────────────────────────────────────────────────────────────
// Roche Google Link Redirector — Admin API automation.
//
// Starting point for API automation in this framework. Kept intentionally
// separate from the UI automation (rocheAutomationUI.spec.js /
// rocheAutomationMethods.js): these tests only make page.request-level
// HTTP/JSON assertions against the app's REST API, with no DOM/grid
// interaction beyond the one-time authentication helper reused from the
// UI suite (launchAuthenticatedAdminApiSession, which itself reuses
// openLinkRedirectorLinksView from rocheAutomationMethods.js).
//
// NOTE: there is no dedicated "Resolve" API on this host — confirmed by
// reading the app's own app.js (only /api/links, /api/me, /api/ingest/*,
// /api/reports are called) and by live-probing /api/resolve and similar
// paths (all 404). The test below (TC447613) tests the real, working
// mapping-creation endpoint — POST /api/links, with a DELETE
// /api/links/:id cleanup — which is the closest real equivalent to a
// "resolve mapping" write API this application actually exposes. See
// rocheAutomationAPIMethods.js for full detail on how this was confirmed.
// ──────────────────────────────────────────────────────────────────────────
test.describe('Roche Link Redirector — Links API', () => {
  let context;
  let page;

  test.beforeAll(async () => {
    ({ context, page } = await launchAuthenticatedAdminApiSession(expect));
  });

  test.afterAll(async () => {
    await context?.close();
  });

  test('Verify GET Links API returns a valid JSON mapping result', async () => {
    const { lookup } = testData;
    await verifyLinksLookupApi(page, expect, {
      searchTerm: lookup.searchTerm,
      expectedSource: lookup.expectedSource,
      expectedTarget: lookup.expectedTarget,
    });
  });

  test('TC447613 - Verify Redirect migrated Google document links to Microsoft 365', async () => {
    const { createMapping } = testData;
    const timestamp = Date.now();
    const payload = {
      sourceUrl: createMapping.sourceUrlTemplate.replace('{timestamp}', timestamp),
      targetUrl: createMapping.targetUrlTemplate.replace('{timestamp}', timestamp),
      documentId: createMapping.documentIdTemplate.replace('{timestamp}', timestamp),
      isActive: createMapping.isActive,
    };
    await verifyCreateAndDeleteLinkMappingApi(page, expect, payload);
  });
});
