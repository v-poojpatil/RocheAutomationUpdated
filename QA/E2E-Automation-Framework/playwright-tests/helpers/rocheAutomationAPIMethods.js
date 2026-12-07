/**
 * Roche Google Link Redirector — Admin API helpers.
 *
 * Separate from rocheAutomationMethods.js (UI-focused DOM/grid helpers):
 * these helpers make raw HTTP assertions against the admin app's REST API
 * via Playwright's `page.request`, reusing only the existing
 * authentication flow (openLinkRedirectorLinksView) to establish a valid
 * App Service Easy Auth session. No grid/table/search-box locators are
 * used beyond that one-time authentication step.
 *
 * IMPORTANT — there is no dedicated "Resolve" API on this host. This was
 * confirmed by:
 *   1. Reading the admin app's own app.js, which only calls /api/links,
 *      /api/me, /api/ingest/upload, /api/ingest/jobs, and /api/reports.
 *   2. Live-probing 8 candidate paths (/api/resolve, /api/resolve/,
 *      /api/lookup, /api/link/resolve, /api/links/resolve, /resolve,
 *      /api/redirect, /api/redirect/resolve) — every one returned 404.
 *   3. Inspecting the real Microsoft Edge "Profile 5" profile the UI
 *      tests use — it has no custom Google-redirect browser extension
 *      installed, only stock Microsoft/Edge extensions.
 *
 * This suite therefore validates the real, working GET /api/links
 * endpoint — the actual lookup API the admin UI's own search box calls —
 * and the real POST + DELETE /api/links lifecycle (the actual "create
 * mapping" API, confirmed live: POST returns 201 with the created
 * record, DELETE returns 204), as the starting point for API automation
 * in this framework, rather than inventing a fictitious endpoint/schema.
 */

import { openLinkRedirectorLinksView } from './rocheAutomationMethods.js';
import { launchEdgeProfile5 } from './edgeProfile5.js';

const LINK_REMEDIATION_URL = 'https://lnkrmd-admin-68644af6.azurewebsites.net/';

/**
 * Launch the same real Microsoft Edge "Profile 5" browser profile the UI
 * tests use (this existing Edge profile/extension configuration is never
 * modified here) and authenticate against the admin app exactly like
 * openLinkRedirectorLinksView() does for the UI tests — reused as-is, not
 * duplicated. This establishes a valid App Service Easy Auth session
 * cookie; every API call in this module reuses that same authenticated
 * `page` via `page.request`, so no separate token/credential handling is
 * needed.
 *
 * @param {import('@playwright/test').Expect} expect
 * @returns {Promise<{ context: import('@playwright/test').BrowserContext, page: import('@playwright/test').Page }>}
 */
export async function launchAuthenticatedAdminApiSession(expect) {
  const { context, page } = await launchEdgeProfile5(LINK_REMEDIATION_URL);

  await openLinkRedirectorLinksView(page, expect, {
    url: LINK_REMEDIATION_URL,
    accountEmail: process.env.D365_USERNAME || 'admin@M365CPI21165660.onmicrosoft.com',
  });

  return { context, page };
}

/**
 * Call GET /api/links?search=<term> — the admin app's real lookup/search
 * API — and validate the response against the checklist:
 * HTTP 200, response.ok(), JSON content-type, valid JSON body,
 * results-is-array, URL validity for every item, and (when test data
 * supplies them) that the expected source/target mapping is present.
 *
 * @param {import('@playwright/test').Page} page - authenticated page from launchAuthenticatedAdminApiSession()
 * @param {import('@playwright/test').Expect} expect
 * @param {{ searchTerm: string, pageSize?: number, expectedSource?: string, expectedTarget?: string }} options
 * @returns {Promise<{ items: any[], pageSize: number }>} the parsed response body
 */
export async function verifyLinksLookupApi(page, expect, { searchTerm, pageSize = 50, expectedSource, expectedTarget } = {}) {
  const url = `/api/links?search=${encodeURIComponent(searchTerm)}&pageSize=${pageSize}`;
  // The app's own call() wrapper (app.js) sends X-Requested-With on every
  // API call — required by its CSRF protection for state-changing
  // requests, and it makes Easy Auth return 401 instead of redirecting to
  // the sign-in page on an expired session. Sent here too for parity.
  const response = await page.request.get(url, { headers: { 'X-Requested-With': 'XMLHttpRequest' } });

  // HTTP 200 / response.ok()
  expect(response.status(), `GET ${url} should return HTTP 200`).toBe(200);
  expect(response.ok(), `GET ${url} response.ok() should be true`).toBeTruthy();

  // Content-Type JSON
  const contentType = response.headers()['content-type'] || '';
  expect(contentType, `GET ${url} should return a JSON content-type (got "${contentType}")`).toContain('application/json');

  // Valid JSON response
  let body;
  try {
    body = await response.json();
  } catch (err) {
    throw new Error(`GET ${url} did not return a valid JSON body: ${err.message}`);
  }

  // results is array
  expect(Array.isArray(body.items), 'Response body "items" should be an array').toBeTruthy();

  // URL validity for every item actually returned
  for (const item of body.items) {
    expect(() => new URL(item.sourceUrl), `item.sourceUrl should be a valid URL: ${item.sourceUrl}`).not.toThrow();
    expect(() => new URL(item.targetUrl), `item.targetUrl should be a valid URL: ${item.targetUrl}`).not.toThrow();
  }

  // results contains expected result / expected source+target, when test data provides them
  if (expectedSource || expectedTarget) {
    const match = body.items.find((item) =>
      (!expectedSource || item.sourceUrl === expectedSource) &&
      (!expectedTarget || item.targetUrl === expectedTarget)
    );
    expect(
      match,
      `Expected a result with sourceUrl="${expectedSource}" / targetUrl="${expectedTarget}" among the ${body.items.length} returned item(s)`
    ).toBeTruthy();
  }

  return body;
}

/**
 * Call POST /api/links — the admin app's real "create mapping" API — with
 * a uniquely-tagged test payload, validate the response, then call
 * DELETE /api/links/:id to remove the record it just created, so running
 * this test repeatedly does not accumulate test data in the shared
 * environment.
 *
 * @param {import('@playwright/test').Page} page - authenticated page from launchAuthenticatedAdminApiSession()
 * @param {import('@playwright/test').Expect} expect
 * @param {{ sourceUrl: string, targetUrl: string, documentId?: string, isActive?: boolean }} payload
 * @returns {Promise<any>} the parsed POST response body
 */
export async function verifyCreateAndDeleteLinkMappingApi(page, expect, payload) {
  // X-Requested-With is required on state-changing calls (see the note in
  // verifyLinksLookupApi() above). A Referer header matching the app's own
  // origin is also required for these state-changing calls — confirmed by
  // comparing a real in-page fetch() (which Chromium adds Referer to
  // automatically and which the server accepts) against page.request
  // (which does not send Referer by default and was rejected with 403
  // until this header was added explicitly).
  const csrfHeaders = {
    'X-Requested-With': 'XMLHttpRequest',
    Referer: LINK_REMEDIATION_URL,
  };

  const createResponse = await page.request.post('/api/links', { data: payload, headers: csrfHeaders });

  expect(createResponse.status(), 'POST /api/links should return HTTP 201 (Created)').toBe(201);
  expect(createResponse.ok(), 'POST /api/links response.ok() should be true').toBeTruthy();

  const contentType = createResponse.headers()['content-type'] || '';
  expect(contentType, `POST /api/links should return a JSON content-type (got "${contentType}")`).toContain('application/json');

  let created;
  try {
    created = await createResponse.json();
  } catch (err) {
    throw new Error(`POST /api/links did not return a valid JSON body: ${err.message}`);
  }

  expect(created.linkMappingId, 'Created mapping should have a linkMappingId').toBeTruthy();
  expect(created.sourceUrl, 'Created mapping should echo back the sourceUrl').toBe(payload.sourceUrl);
  expect(created.targetUrl, 'Created mapping should echo back the targetUrl').toBe(payload.targetUrl);
  expect(() => new URL(created.sourceUrl), `Created mapping sourceUrl should be a valid URL: ${created.sourceUrl}`).not.toThrow();
  expect(() => new URL(created.targetUrl), `Created mapping targetUrl should be a valid URL: ${created.targetUrl}`).not.toThrow();

  // Clean up: delete the mapping this test just created so repeated runs
  // don't leave test data behind in the shared environment.
  const deleteResponse = await page.request.delete(`/api/links/${created.linkMappingId}`, { headers: csrfHeaders });
  expect(
    [200, 204].includes(deleteResponse.status()),
    `DELETE /api/links/${created.linkMappingId} should succeed (got ${deleteResponse.status()})`
  ).toBeTruthy();

  return created;
}
