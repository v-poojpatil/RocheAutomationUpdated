import { test } from '@playwright/test';

export const LINK_REMEDIATION_URL = 'https://lnkrmd-admin-68644af6.azurewebsites.net/';

/**
 * @param {import('@playwright/test').Page} page
 * @param {import('@playwright/test').Expect} expect
 */
export async function verifyRocheGoogleLinkRedirectorExtension(page, expect) {
  const applicationUrl = page.url();
  const context = page.context();
  await page.bringToFront();
  const isRedirector = async (worker) => worker.evaluate(() =>
    globalThis.chrome?.runtime?.getManifest().name === 'Roche Google Link Redirector'
  );
  let extensionWorker;
  for (const worker of context.serviceWorkers()) {
    if (await isRedirector(worker)) {
      extensionWorker = worker;
      break;
    }
  }
  extensionWorker ??= await context.waitForEvent('serviceworker', {
    predicate: isRedirector,
    timeout: 30000,
  });

  const extensionUrl = new URL(extensionWorker.url());
  const popupPrefix = `${extensionUrl.protocol}//${extensionUrl.host}/`;
  const cdp = await context.newCDPSession(page);
  let popupTarget;
  let sessionId;
  let commandId = 0;
  const evaluatePopup = (expression) => new Promise((resolve, reject) => {
    const requestId = ++commandId;
    const receive = (event) => {
      if (event.sessionId !== sessionId) return;
      const message = JSON.parse(event.message);
      if (message.id !== requestId) return;
      cleanup();
      if (message.error || message.result?.exceptionDetails) {
        reject(new Error(`TC449080: Popup evaluation failed: ${JSON.stringify(message.error || message.result.exceptionDetails)}`));
      } else {
        resolve(message.result.result.value);
      }
    };
    const detached = (event) => {
      if (event.sessionId !== sessionId) return;
      cleanup();
      reject(new Error('TC449080: Extension popup closed during verification'));
    };
    const cleanup = () => {
      cdp.off('Target.receivedMessageFromTarget', receive);
      cdp.off('Target.detachedFromTarget', detached);
    };
    cdp.on('Target.receivedMessageFromTarget', receive);
    cdp.on('Target.detachedFromTarget', detached);
    cdp.send('Target.sendMessageToTarget', {
      sessionId,
      message: JSON.stringify({
        id: requestId,
        method: 'Runtime.evaluate',
        params: { expression, returnByValue: true, awaitPromise: true },
      }),
    }).catch((error) => { cleanup(); reject(error); });
  });
  const readElement = (selector) => evaluatePopup(`(() => {
    const element = document.querySelector(${JSON.stringify(selector)});
    return element ? {
      visible: element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }),
      enabled: !element.disabled,
      checked: !!element.checked,
      text: element.textContent.trim(),
      open: element.hasAttribute('open'),
    } : { visible: false, enabled: false, checked: false, text: '', open: false };
  })()`);
  const visible = async (selector, label) => {
    await expect.poll(async () => (await readElement(selector)).visible,
      { message: `TC449080: ${label} should be visible` }).toBe(true);
  };
  const enabled = async (selector, label) => {
    await expect.poll(async () => (await readElement(selector)).enabled,
      { message: `TC449080: ${label} should be enabled` }).toBe(true);
  };
  const notEmpty = async (selector, label) => {
    await expect.poll(async () => (await readElement(selector)).text,
      { message: `TC449080: ${label} should not be empty` }).toMatch(/\S/);
  };
  const normalizeUrl = (value) => {
    const url = new URL(value.trim());
    url.pathname = url.pathname.replace(/\/+$/, '') || '/';
    return url.href;
  };

  try {
    await expect(async () => {
      await extensionWorker.evaluate(async () => {
        const window = await globalThis.chrome.windows.getLastFocused();
        await globalThis.chrome.windows.update(window.id, { focused: true });
        await globalThis.chrome.action.openPopup({ windowId: window.id });
      });
    }, 'TC449080: Extension popup should open in the active Edge window').toPass({ timeout: 15000 });
    await expect.poll(async () => {
      const { targetInfos } = await cdp.send('Target.getTargets');
      popupTarget = targetInfos.find((target) => target.url.startsWith(popupPrefix) && target.type !== 'service_worker');
      return !!popupTarget;
    }, { message: 'TC449080: Extension popup target should be available' }).toBe(true);
    ({ sessionId } = await cdp.send('Target.attachToTarget', { targetId: popupTarget.targetId, flatten: false }));

    await visible('body', 'Extension popup');
    await visible('h1', 'Roche Google Link Redirector heading');
    await expect.poll(async () => (await readElement('h1')).text,
      { message: 'TC449080: Extension heading should identify Roche Google Link Redirector' }).toBe('Roche Google Link Redirector');
    const currentLabel = '.row:has(#currentUrl) .label';
    await visible(currentLabel, 'CURRENT PAGE label');
    await expect.poll(async () => (await readElement(currentLabel)).text.toUpperCase(),
      { message: 'TC449080: CURRENT PAGE label should identify the current URL' }).toBe('CURRENT PAGE');
    await visible('#currentUrl', 'Current page URL displayed in the extension');
    await notEmpty('#currentUrl', 'Current page URL');
    await expect.poll(async () => {
      try {
        return normalizeUrl((await readElement('#currentUrl')).text);
      } catch {
        return '';
      }
    }, { message: 'TC449080: Extension current page URL should match the opened Link Remediation page' })
      .toBe(normalizeUrl(applicationUrl));

    await visible('#authRow .label', 'ACCOUNT label');
    await expect.poll(async () => (await readElement('#authRow .label')).text.toUpperCase(),
      { message: 'TC449080: ACCOUNT label should identify account information' }).toBe('ACCOUNT');
    await visible('#account', 'Signed-in account information');
    await notEmpty('#account', 'Signed-in account information');
    for (const [selector, name] of [['#authBtn', 'Sign out'], ['#reportBtn', 'Report Link'], ['#checkBtn', 'Re-check now']]) {
      await visible(selector, `${name} button`);
      await enabled(selector, `${name} button`);
      await expect.poll(async () => (await readElement(selector)).text,
        { message: `TC449080: ${name} button should have the expected label` }).toBe(name);
    }

    await visible('#settings summary', 'Settings section');
    if (!(await readElement('#settings')).open) {
      await evaluatePopup("document.querySelector('#settings summary').click()");
    }
    await expect.poll(async () => (await readElement('#settings')).open,
      { message: 'TC449080: Settings section should be expanded' }).toBe(true);
    await visible('#settings .label', 'API BASE URL label');
    await expect.poll(async () => (await readElement('#settings .label')).text.toUpperCase(),
      { message: 'TC449080: API BASE URL label should identify the API endpoint' }).toBe('API BASE URL');
    await visible('#apiBase', 'API Base URL value');
    await notEmpty('#apiBase', 'API Base URL value');
    await expect.poll(async () => {
      try {
        return new URL((await readElement('#apiBase')).text).protocol;
      } catch {
        return '';
      }
    }, { message: 'TC449080: API Base URL should be a valid HTTP or HTTPS URL' }).toMatch(/^https?:$/);

    await visible('#autoRedirect', 'Roche Google Link Redirector Active checkbox');
    await enabled('#autoRedirect', 'Roche Google Link Redirector Active checkbox');
    await expect.poll(async () => (await readElement('label[for="autoRedirect"]')).text,
      { message: 'TC449080: Active checkbox should have the expected accessible label' }).toBe('Roche Google Link Redirector Active');
    await expect.poll(async () => (await readElement('#autoRedirect')).checked,
      { message: 'TC449080: Roche Google Link Redirector Active checkbox should be checked' }).toBe(true);
    await visible('#clearCacheBtn', 'Clear Cache button');
    await enabled('#clearCacheBtn', 'Clear Cache button');
    await expect.poll(async () => (await readElement('#clearCacheBtn')).text,
      { message: 'TC449080: Clear Cache button should have the expected label' }).toBe('Clear Cache');
  } finally {
    try {
      if (popupTarget) await cdp.send('Target.closeTarget', { targetId: popupTarget.targetId });
    } finally {
      await cdp.detach();
    }
  }
}

/**
 * Roche Google Link Redirector — Admin app helpers.
 *
 * The admin app sits behind Azure App Service Authentication (Easy Auth).
 * A request to "/" without a fresh App Service auth-session cookie triggers
 * a full OAuth2 round trip before the SPA ever renders:
 *
 *   GET /  →  redirect to login.microsoftonline.com/.../authorize
 *          (silent SSO on a trusted device, or an interactive
 *          "Pick an account" page when multiple Windows accounts are
 *          signed in)
 *          →  POST /.auth/login/aad/callback
 *          →  GET / (reload — now authenticated)
 *
 * Only after that reload does the SPA's own script (app.js) call
 * GET /api/me and then GET /api/links?pageSize=50, whose response
 * (`{ items: [...] }`) is what actually populates the Links grid
 * (`<table id="grid">`). This round trip is what makes the very first
 * page load in a given profile slower and variable in duration — once the
 * App Service auth-session cookie has been minted, subsequent loads skip
 * the redirect chain and resolve almost instantly. Waiting on a fixed
 * timeout for `#grid` therefore flakes on a cold profile/session; waiting
 * on the actual `/api/links` response does not, regardless of how long the
 * auth round trip takes.
 */

/**
 * Navigate to the Link Redirector admin app, drive it through the
 * authentication round trip (silent SSO or the account picker), and
 * synchronize on the real signal that mapping data has loaded — the
 * GET /api/links response — instead of a fixed wait.
 *
 * @param {import('@playwright/test').Page} page
 * @param {import('@playwright/test').Expect} expect - the `expect` from the
 *   calling test file (passed in so this helper has no hard dependency on
 *   a specific Playwright test runner import).
 * @param {{ url: string, accountEmail: string }} opts
 * @returns {Promise<import('@playwright/test').Locator>} the Links grid locator, ready to query.
 */
export async function openLinkRedirectorLinksView(page, expect, { url, accountEmail }) {
  // Register the listener before navigating — on an already-trusted
  // session the API call can fire before the next line of code even runs,
  // and page-level waitForResponse survives the navigations in between.
  const linksResponsePromise = page.waitForResponse(
    (response) => response.request().method() === 'GET' && response.url().includes('/api/links'),
    { timeout: 45000 }
  );

  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });

  // Interactive "Pick an account" page (shown when the device/profile has
  // more than one Windows-connected account). Entra exposes the target
  // account's email in the button's accessible name
  // ("Sign in with <email> work or school account."), a stable attribute —
  // unlike the account's display name text, which can change.
  const accountButton = page.getByRole('button', {
    name: new RegExp(accountEmail.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'),
  });
  const pickerShown = await accountButton
    .waitFor({ state: 'visible', timeout: 5000 })
    .then(() => true)
    .catch(() => false);
  if (pickerShown) {
    await accountButton.click();
  }

  // The real synchronization point: wait for the mapping-data request to
  // complete, however long the auth round trip took.
  const linksResponse = await linksResponsePromise;
  expect(
    linksResponse.ok(),
    `GET /api/links should succeed so the Links grid has data to render (got status ${linksResponse.status()})`
  ).toBeTruthy();

  // The Links tab is the app's default view, and is in fact what triggers
  // the /api/links fetch above — but make this idempotent in case a prior
  // step left a different tab active.
  const linksTab = page.locator('#tabLinks');
  const isLinksTabActive = (await linksTab.getAttribute('class').catch(() => '')) || '';
  if (!isLinksTabActive.includes('active')) {
    await linksTab.click({ force: true }).catch(() => {});
  }

  // By this point /api/links has already resolved, so the grid only needs
  // a short window to finish its (synchronous) render — not a long guess.
  const grid = page.locator('#grid');
  await expect(grid, 'Redirection database grid (#grid) should render once GET /api/links resolves').toBeVisible({ timeout: 5000 });

  const firstRow = grid.locator('tr[data-id]').first();
  await expect(
    firstRow,
    'At least one mapping row (tr[data-id]) should be loaded in the redirection database grid'
  ).toBeVisible({ timeout: 5000 });

  return grid;
}

/**
 * Clear and fill the Links view's search box using a stable,
 * placeholder-based locator, then wait for the resulting filtered
 * GET /api/links request to complete — the real signal that the grid has
 * updated — rather than a fixed wait.
 *
 * @param {import('@playwright/test').Page} page
 * @param {import('@playwright/test').Expect} expect
 * @param {string} searchTerm - the exact text to type into the search box
 * @returns {Promise<import('@playwright/test').Locator>} the search box locator
 */
export async function searchLinksGrid(page, expect, searchTerm) {
  // Match the current placeholder without depending on its trailing ellipsis.
  const searchBox = page.getByPlaceholder(/^Search URL, source id, reference, link ID or #job/);
  console.log('[Links grid] Current URL before searching:', page.url());
  console.log('[Links grid] Current page title:', await page.title());
  console.log('[Links grid] Search box count:', await searchBox.count());
  console.log('[Links grid] Search box visible:', await searchBox.isVisible());

  await expect(page.locator('#grid'), 'Links grid should be visible before searching').toBeVisible({ timeout: 15000 });
  await searchBox.waitFor({ state: 'visible' });

  const linksResponsePromise = page.waitForResponse(
    (response) => response.url().includes('/api/links') && response.url().includes(`search=${encodeURIComponent(searchTerm)}`),
    { timeout: 15000 }
  );

  await searchBox.clear();
  await searchBox.fill(searchTerm);

  await expect(searchBox, `Search box should contain exactly "${searchTerm}"`).toHaveValue(searchTerm);

  // Wait for the filtered results to actually come back before the caller
  // inspects the grid.
  const linksResponse = await linksResponsePromise;
  expect(
    linksResponse.ok(),
    `GET /api/links?search=${searchTerm} should succeed so the grid reflects the filtered results (got status ${linksResponse.status()})`
  ).toBeTruthy();

  return searchBox;
}

/**
 * Edit a captured Links row and wait for its record-specific save response.
 * The same operation is used to restore the original Source URL after a test.
 *
 * @param {import('@playwright/test').Page} page
 * @param {import('@playwright/test').Expect} expect
 * @param {import('@playwright/test').Locator} row
 * @param {{ recordId: string, currentSourceUrl: string, sourceUrl: string, targetUrl: string, appendZeros?: boolean }} values
 * @returns {Promise<import('@playwright/test').Response>}
 */
export async function editLinkSourceUrl(page, expect, row, { recordId, currentSourceUrl, sourceUrl, targetUrl, appendZeros = false }) {
  await row.getByRole('button', { name: 'Edit', exact: true }).click();
  const dialog = page.getByRole('dialog').filter({
    has: page.getByRole('heading', { name: `Edit link #${recordId}`, exact: true }),
  });
  await expect(dialog, 'Edit popup should identify the selected link').toBeVisible();
  await expect(dialog.locator('#linkId')).toHaveValue(recordId);

  const sourceInput = dialog.getByLabel('Source URL (legacy Google link)', { exact: true });
  const targetInput = dialog.getByLabel('Target URL (new Microsoft 365 location)', { exact: true });
  await expect(sourceInput).toHaveValue(currentSourceUrl);
  await expect(targetInput).toHaveValue(targetUrl);
  if (appendZeros) {
    const originalSourceUrl = await sourceInput.inputValue();
    expect(sourceUrl, 'Append exactly 00 to the current Edit field value').toBe(`${originalSourceUrl}00`);
  }
  await sourceInput.fill(sourceUrl);
  await expect(sourceInput).toHaveValue(sourceUrl);
  const editedSourceUrl = await sourceInput.inputValue();
  expect(editedSourceUrl, 'Source URL must contain the complete updated value before Save').toBe(sourceUrl);
  if (appendZeros) {
    expect(editedSourceUrl.endsWith('00'), 'Edited Source URL must end with 00 before Save').toBeTruthy();
  }
  await expect(targetInput, 'Editing Source URL must not change Target URL').toHaveValue(targetUrl);

  const updateUrl = new URL(`/api/links/${recordId}`, page.url()).href;
  const [response] = await Promise.all([
    page.waitForResponse(
      (candidate) => candidate.request().method() === 'PUT' && candidate.url() === updateUrl,
      { timeout: 15000 }
    ),
    dialog.getByRole('button', { name: 'Save', exact: true }).click(),
  ]);
  expect(response.ok(), `Updating link #${recordId} should succeed (HTTP ${response.status()})`).toBeTruthy();
  await expect(dialog, 'Edit popup should close after saving').not.toBeVisible();
  await expect(row.locator('td.link-cell a').nth(0)).toHaveAttribute('href', sourceUrl, { timeout: 30000 });
  await expect(row.locator('td.link-cell a').nth(0)).toHaveText(sourceUrl, { timeout: 30000 });
  if (appendZeros) {
    const displayedSourceUrl = (await row.locator('td.link-cell a').nth(0).innerText()).trim();
    expect(displayedSourceUrl.endsWith('00'), 'Saved Source URL must end with 00 in the same grid row').toBeTruthy();
  }
  await expect(row.locator('td.link-cell a').nth(1)).toHaveAttribute('href', targetUrl);

  return response;
}

/**
 * Search the Links grid for a migrated Google file mapping and return the
 * row whose SOURCE column matches the given domain. The admin search box
 * also matches the target-URL and job-id columns, so the result is scoped
 * to rows whose source cell contains the requested domain.
 *
 * `searchTerm` and `sourceDomain` are separate parameters so a caller can
 * type one value into the search box while still matching rows by a
 * different (e.g. more specific) href substring; `sourceDomain` defaults
 * to `searchTerm` for the common case where both are the same value.
 *
 * @param {import('@playwright/test').Page} page
 * @param {import('@playwright/test').Expect} expect
 * @param {import('@playwright/test').Locator} grid
 * @param {string} searchTerm - exact text to type into the search box, e.g. 'drive.google.com'
 * @param {string} [sourceDomain] - href substring used to match the row's Source cell; defaults to searchTerm
 * @returns {Promise<import('@playwright/test').Locator>} the matched row
 */
export async function findMigratedGoogleMapping(page, expect, grid, searchTerm, sourceDomain = searchTerm) {
  await searchLinksGrid(page, expect, searchTerm);

  const row = grid
    .locator('tr[data-id]')
    .filter({ has: page.locator(`td.link-cell a[href*="${sourceDomain}"]`) })
    .first();

  await expect(
    row,
    `Lookup service should find a dryvIQ-generated mapping for a ${sourceDomain} file`
  ).toBeVisible({ timeout: 10000 });

  return row;
}

/**
 * Click the filtered row's Source URL and observe Google authentication
 * in the existing Edge profile. Report Google's rejected sign-in screen
 * without retrying or attempting to bypass it.
 *
 * @param {import('@playwright/test').Page} page - the admin app page (already on the Links view, via openLinkRedirectorLinksView)
 * @param {import('@playwright/test').BrowserContext} context
 * @param {import('@playwright/test').Expect} expect
 * @param {import('@playwright/test').Locator} grid - grid from openLinkRedirectorLinksView()
 * @param {string} searchTerm - exact text to type into the search box, e.g. 'video'
 * @param {string} [username] - existing Google test username
 * @returns {Promise<{ sourceUrl: string, popup: import('@playwright/test').Page | null, redirectedPage: import('@playwright/test').Page }>}
 */
export async function clickMigratedGoogleDriveSourceLink(page, context, expect, grid, searchTerm, username = 'v-poojpatil@microsoft.com') {
  // 1–6. Clear the search box, type the exact term, verify its value, and
  // wait for the resulting GET /api/links response — the real signal that
  // the grid has finished filtering — rather than a fixed wait.
  await searchLinksGrid(page, expect, searchTerm);

  // 7. From the filtered results actually displayed in the UI, locate the
  // required row.
  const row = grid.locator('tr[data-id]').first();
  await expect(
    row,
    `A mapping row should be visible in the Links grid after searching "${searchTerm}"`
  ).toBeVisible({ timeout: 10000 });

  // 8. Within that row, locate the clickable link under the Source URL
  // column (the first of the two link-cell columns: Source URL, then
  // Target URL). Scoping the locator to this row — rather than a
  // page-wide selector — ensures Playwright cannot click a link
  // belonging to any other row.
  const sourceLink = row.locator('td.link-cell a').nth(0);

  // Wait until the Source URL is visible and enabled before clicking it.
  await expect(sourceLink, 'Source URL link should be visible in the filtered row').toBeVisible();
  await expect(sourceLink, 'Source URL link should be enabled').toBeEnabled();

  const sourceUrl = await sourceLink.getAttribute('href');
  expect(sourceUrl, 'Mapping row should have a Source URL to click').toBeTruthy();

  console.log(`[TC447384] Source URL:          ${sourceUrl}`);

  // 9. Click the Source URL directly from the UI. It
  // opens in a new tab (target="_blank"); race the click against the
  // context's "page" event so the popup isn't missed.
  const [popup] = await Promise.all([
    context.waitForEvent('page', { timeout: 15000 }).catch(() => null),
    sourceLink.click(),
  ]);
  console.log(`[TC447384] Click ${popup ? 'opened a new tab' : 'did not open a new tab'}.`);

  expect(popup, 'Source URL should open a new tab').not.toBeNull();
  await popup.waitForLoadState('domcontentloaded', { timeout: 30000 });
  console.log(`[TC447384] New tab URL after loading: ${popup.url()}`);
  await expect(popup).toHaveURL(/sharepoint\.com/i, { timeout: 30000 });
  console.log(`[TC447384] Final new tab URL: ${popup.url()}`);
  return { sourceUrl, popup, redirectedPage: popup };

  // Work on whichever page actually received the navigation: the new tab
  // if the click opened one, otherwise the original page.
  const redirectedPage = popup || page;

  await redirectedPage.waitForLoadState('domcontentloaded', { timeout: 30000 });
  console.log(`[TC447384] Post-click URL: ${redirectedPage.url()}`);

  expect(redirectedPage.context(), 'Google authentication must use the existing Edge context').toBe(context);
  const signInError = redirectedPage.getByText(
    /couldn.t sign you in|this browser or app may not be secure/i
  ).first();
  const isRejected = async () =>
    redirectedPage.url().includes('/signin/rejected') || await signInError.isVisible();
  const reportRejection = async () => {
    await test.info().attach('Google authentication rejected', {
      body: await redirectedPage.screenshot({ fullPage: true }),
      contentType: 'image/png',
    });
    throw new Error('Google rejected authentication in the automated Edge session.');
  };

  let authState;
  await expect.poll(async () => {
    if (await isRejected()) return (authState = 'rejected');
    const host = new URL(redirectedPage.url()).hostname;
    if (host === 'vids.google.com') return (authState = 'vids');
    if (host === 'accounts.google.com' && await redirectedPage.getByLabel('Email or phone').isVisible()) {
      return (authState = 'sign-in');
    }
    return (authState = 'loading');
  }, { timeout: 30000, message: 'Wait for Google Vids, the Google sign-in field, or a rejected sign-in' }).not.toBe('loading');

  if (authState === 'rejected' || await isRejected()) await reportRejection();
  if (authState === 'vids') {
    await redirectedPage.waitForLoadState('domcontentloaded');
    return { sourceUrl, popup, redirectedPage };
  }

  const emailInput = redirectedPage.getByLabel('Email or phone');
  await emailInput.waitFor({ state: 'visible', timeout: 15000 });
  await emailInput.fill(username);
  await redirectedPage.waitForTimeout(10000);
  if (await isRejected()) await reportRejection();

  return { sourceUrl, popup, redirectedPage };
}

/**
 * Click a mapping row's Source URL and verify the browser ends up at its
 * recorded Target URL — the dryvIQ-migrated Microsoft 365 (SharePoint)
 * destination. Works for any Google Drive link recorded in the
 * redirection database, including both regular folders and Shared Drive
 * folders, since it only depends on the row's link cells rather than on
 * the link's specific path/ID format.
 *
 * Flow: capture Source URL → capture expected Target URL → click Source
 * URL → wait for the resulting navigation to settle → capture the actual
 * redirected URL → compare actual vs. expected → assert they match.
 *
 * This does not assume the destination will be SharePoint while waiting;
 * it waits for whatever navigation the click genuinely produces, then
 * performs an explicit comparison. If the application fails to redirect
 * (e.g. the click lands on Google's own site instead of the migrated
 * Microsoft 365 destination), this surfaces as a clear actual-vs-expected
 * assertion failure rather than an opaque wait timeout.
 *
 * The admin grid's source links use target="_blank", so a new browser tab
 * is the expected outcome of the click; this is handled by racing the
 * click against the context's "page" event and validating whichever page
 * (the new tab, or the original one as a fallback) ends up navigated.
 *
 * @param {import('@playwright/test').Page} page - the admin app page (already on the Links view, via openLinkRedirectorLinksView)
 * @param {import('@playwright/test').BrowserContext} context
 * @param {import('@playwright/test').Expect} expect
 * @param {import('@playwright/test').Locator} grid - grid from openLinkRedirectorLinksView()
 * @param {string} sourceDomain - substring to search for, e.g. 'drive.google.com/folder'
 * @returns {Promise<{ sourceUrl: string, expectedTargetUrl: string, actualUrl: string }>}
 */
export async function verifyGoogleDriveLinkRedirectsToSharePoint(page, context, expect, grid, sourceDomain) {
  const row = await findMigratedGoogleMapping(page, expect, grid, 'video', sourceDomain);

  const sourceLink = row.locator('td.link-cell a').nth(0);
  const targetLink = row.locator('td.link-cell a').nth(1);

  // 1. Capture Source URL.
  const sourceUrl = await sourceLink.getAttribute('href');
  expect(sourceUrl, 'Mapping row should have a Source URL to click').toBeTruthy();

  // 2. Capture expected Target URL.
  const expectedTargetUrl = await targetLink.getAttribute('href');
  expect(expectedTargetUrl, 'Mapping row should have a Target URL recorded').toBeTruthy();

  console.log(`[TC447384] Source URL:          ${sourceUrl}`);
  console.log(`[TC447384] Expected Target URL: ${expectedTargetUrl}`);

  // 3. Click Source URL. It opens in a new tab (target="_blank"); race the
  // click against the context's "page" event so the popup isn't missed.
  const [popup] = await Promise.all([
    context.waitForEvent('page', { timeout: 15000 }).catch(() => null),
    sourceLink.click(),
  ]);
  const redirectedPage = popup || page;
  console.log(`[TC447384] Click ${popup ? 'opened a new tab' : 'did not open a new tab — checking the original tab'}.`);

  // 4. Wait for navigation/redirection to settle. This waits for whatever
  // page the click genuinely produced to finish loading — it does not
  // assume the destination is SharePoint, so a real redirection failure is
  // reported by the explicit comparison below, not by this wait step.
  await redirectedPage.waitForLoadState('load', { timeout: 30000 }).catch((err) => {
    console.log(`[TC447384] Navigation did not reach "load" state within 30s: ${err.message}`);
  });

  // 5. Capture the actual redirected URL.
  const actualUrl = redirectedPage.url();
  console.log(`[TC447384] Actual redirected URL: ${actualUrl}`);

  if (popup) {
    await popup.close().catch(() => {});
  }

  // 6. Compare actual URL with expected Target URL and assert they match.
  // Compared via normalized origin + decoded pathname (lowercased) rather
  // than raw string equality, since legitimate Microsoft 365 redirects can
  // append/reorder query parameters without changing the destination
  // document; this still fails clearly (and correctly) when the actual URL
  // is an entirely different site, such as Google's own sign-in page.
  const normalize = (rawUrl) => {
    try {
      const parsed = new URL(rawUrl);
      return `${parsed.origin}${decodeURIComponent(parsed.pathname)}`.toLowerCase();
    } catch {
      return rawUrl;
    }
  };

  expect(
    normalize(actualUrl),
    [
      'Clicking the Source URL should redirect to the migrated Microsoft 365 (Target) destination.',
      `  Source URL:          ${sourceUrl}`,
      `  Expected Target URL: ${expectedTargetUrl}`,
      `  Actual URL:          ${actualUrl}`,
    ].join('\n')
  ).toBe(normalize(expectedTargetUrl));

  return { sourceUrl, expectedTargetUrl, actualUrl };
}
