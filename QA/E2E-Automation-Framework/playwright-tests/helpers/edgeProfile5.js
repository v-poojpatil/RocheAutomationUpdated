import { chromium } from '@playwright/test';
import { existsSync, readFileSync } from 'fs';
import { join, resolve } from 'path';

const automationUserDataDir = 'C:\\Roche\\EdgeAutomationProfile5';

export async function launchEdgeProfile5(baseURL) {
  const hostedRun = process.env.ROCHE_EXTENSION_CI === 'true';
  if (!hostedRun && (!existsSync(join(automationUserDataDir, 'Local State')) ||
      !existsSync(join(automationUserDataDir, 'Profile 5')))) {
    throw new Error(`Edge automation Profile 5 is not prepared at ${automationUserDataDir}. Run prepareEdgeAutomationProfile5.js once before launching the tests.`);
  }

  const extensionPath = process.env.LINK_REMEDIATION_EXTENSION_PATH;
  let storageState;
  if (hostedRun) {
    if (!extensionPath || !process.env.ROCHE_BROWSER_USER_DATA_DIR ||
        !process.env.LINK_REMEDIATION_STORAGE_STATE_PATH) {
      throw new Error('Hosted extension tests require an unpacked extension, a temporary profile directory, and a Playwright storage-state file.');
    }
    storageState = JSON.parse(readFileSync(process.env.LINK_REMEDIATION_STORAGE_STATE_PATH, 'utf8'));
    if (!Array.isArray(storageState.cookies) || !Array.isArray(storageState.origins)) {
      throw new Error('The authentication file must be a Playwright storage-state object with cookies and origins arrays.');
    }
    if (storageState.origins.some((origin) => origin.indexedDB?.length)) {
      throw new Error('IndexedDB authentication state is not supported by this persistent-context setup. Use an approved cookie/localStorage session.');
    }
  }
  const userDataDir = hostedRun ? resolve(process.env.ROCHE_BROWSER_USER_DATA_DIR) : automationUserDataDir;
  const args = hostedRun ? ['--start-maximized'] : ['--profile-directory=Profile 5', '--start-maximized'];
  if (extensionPath) {
    const unpackedExtensionPath = resolve(extensionPath);
    if (!existsSync(join(unpackedExtensionPath, 'manifest.json'))) {
      throw new Error(`Link Remediation extension is missing or is not unpacked: ${unpackedExtensionPath} (manifest.json not found).`);
    }
    args.push(
      `--disable-extensions-except=${unpackedExtensionPath}`,
      `--load-extension=${unpackedExtensionPath}`
    );
  } else {
    console.log(`Using the extensions installed in ${automationUserDataDir}; if Link Remediation is missing, install or enable it there once.`);
  }

  let context;
  try {
    context = await chromium.launchPersistentContext(userDataDir, {
      channel: hostedRun ? 'chromium' : 'msedge',
      headless: false,
      viewport: null,
      timeout: 60000,
      args,
      ignoreDefaultArgs: ['--disable-extensions', '--disable-component-extensions-with-background-pages'],
      baseURL,
    });
    if (storageState) {
      await context.addCookies(storageState.cookies);
      await context.addInitScript((origins) => {
        const state = origins.find((origin) => origin.origin === window.location.origin);
        for (const entry of state?.localStorage || []) {
          window.localStorage.setItem(entry.name, entry.value);
        }
      }, storageState.origins);
    }
    const page = context.pages()[0] || await context.newPage();
    return { context, page };
  } catch (error) {
    await context?.close();
    if (/DevTools remote debugging requires a non-default data directory/i.test(error.message)) {
      throw new Error(`Browser rejected remote debugging for the user-data directory ${userDataDir}. Original browser error: ${error.message}`, { cause: error });
    }
    if (/SingletonLock|ProcessSingleton|profile in use|user data directory is already in use/i.test(error.message)) {
      throw new Error(`The automation profile is locked by another browser session: ${userDataDir}. Original browser error: ${error.message}`, { cause: error });
    }
    if (error.name === 'TimeoutError' || /timed out|timeout.*exceeded/i.test(error.message)) {
      throw new Error(`Browser startup timed out for ${userDataDir}. Original browser error: ${error.message}`, { cause: error });
    }
    throw error;
  }
}

export async function validateLinkRemediationExtension(page) {
  await page.goto('edge://extensions', { waitUntil: 'domcontentloaded' });
  try {
    await page.getByText('Roche Google Link Redirector', { exact: true })
      .waitFor({ state: 'visible', timeout: 10000 });
  } catch (error) {
    if (error.name !== 'TimeoutError') throw error;
    throw new Error('Link Remediation extension is not installed in the Edge automation Profile 5. Complete the one-time extension setup before running TC447384.', { cause: error });
  }
}
