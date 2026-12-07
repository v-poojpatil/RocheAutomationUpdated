import { chromium } from '@playwright/test';
import { existsSync } from 'fs';
import { join, resolve } from 'path';

const automationUserDataDir = 'C:\\Roche\\EdgeAutomationProfile5';

export async function launchEdgeProfile5(baseURL) {
  if (!existsSync(join(automationUserDataDir, 'Local State')) ||
      !existsSync(join(automationUserDataDir, 'Profile 5'))) {
    throw new Error(`Edge automation Profile 5 is not prepared at ${automationUserDataDir}. Run prepareEdgeAutomationProfile5.js once before launching the tests.`);
  }

  const extensionPath = process.env.LINK_REMEDIATION_EXTENSION_PATH;
  const args = ['--profile-directory=Profile 5', '--start-maximized'];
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
    context = await chromium.launchPersistentContext(automationUserDataDir, {
      channel: 'msedge',
      headless: false,
      viewport: null,
      timeout: 60000,
      args,
      ignoreDefaultArgs: ['--disable-extensions', '--disable-component-extensions-with-background-pages'],
      baseURL,
    });
    const page = context.pages()[0] || await context.newPage();
    return { context, page };
  } catch (error) {
    await context?.close();
    if (/DevTools remote debugging requires a non-default data directory/i.test(error.message)) {
      throw new Error(`Edge rejected remote debugging for the user-data directory ${automationUserDataDir}. Original browser error: ${error.message}`, { cause: error });
    }
    if (/SingletonLock|ProcessSingleton|profile in use|user data directory is already in use/i.test(error.message)) {
      throw new Error(`The dedicated Edge automation profile is locked by another browser session: ${automationUserDataDir}. Original browser error: ${error.message}`, { cause: error });
    }
    if (error.name === 'TimeoutError' || /timed out|timeout.*exceeded/i.test(error.message)) {
      throw new Error(`Edge startup timed out for ${automationUserDataDir}. Original browser error: ${error.message}`, { cause: error });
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
