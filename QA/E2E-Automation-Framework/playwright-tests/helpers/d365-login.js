/**
 * D365 CE Login Helper for Playwright tests.
 * Handles the Microsoft OAuth login redirect flow and caches session state.
 * Supports: username/password, MFA/TOTP, "Pick an account", "Stay signed in?"
 */

import { existsSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import * as OTPAuth from 'otpauth';

const __dirname = dirname(fileURLToPath(import.meta.url));
const AUTH_STATE_PATH = resolve(__dirname, '..', '.auth', 'session.json');

/**
 * Generate a TOTP code from a base32 MFA secret key.
 * @param {string} mfaKey - Base32 encoded TOTP secret
 * @returns {string} 6-digit OTP code
 */
function generateTOTP(mfaKey) {
  const totp = new OTPAuth.TOTP({
    secret: OTPAuth.Secret.fromBase32(mfaKey.toUpperCase()),
    digits: 6,
    period: 30,
    algorithm: 'SHA1',
  });
  return totp.generate();
}

/**
 * Login to D365 CE. Uses cached session state if available.
 * @param {import('@playwright/test').Page} page
 * @param {object} opts - { username, password, envUrl }
 */
export async function loginToD365(page, opts = {}) {
  const envUrl = (opts.envUrl || process.env.PLAYWRIGHT_BASE_URL || process.env.D365_ENV_URL).replace(/\/$/, '');
  const appId = process.env.D365_APP_ID || '';
  const username = opts.username || process.env.D365_USERNAME;
  const password = opts.password || process.env.D365_PASSWORD;
  const mfaKey = opts.mfaKey || process.env.D365_MFA_KEY || '';

  if (!envUrl) throw new Error('D365 environment URL not configured');
  if (!username || !password) throw new Error('D365 username/password not configured');

  // Build the target URL with app ID
  const targetUrl = appId ? `${envUrl}/main.aspx?appid=${appId}` : envUrl;

  // Check for cached session
  if (existsSync(AUTH_STATE_PATH)) {
    try {
      const { readFileSync } = await import('fs');
      const cookies = JSON.parse(readFileSync(AUTH_STATE_PATH, 'utf-8'));
      if (cookies && cookies.length > 0) {
        await page.context().addCookies(cookies);
        await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
        // Verify we're logged in (D365 loaded, not on login page)
        const isD365 = await page.waitForSelector(
          '[data-id="appBreadCrumb"], [id="mainContent"], [data-id="topBar"]',
          { timeout: 15000 }
        ).then(() => true).catch(() => false);
        if (isD365) return;
      }
    } catch {
      // Session expired or invalid, proceed with fresh login
    }
  }

  // ─── Fresh Login Flow ───
  console.log('  [D365 Login] Starting fresh login...');
  await page.goto(targetUrl, { waitUntil: 'commit', timeout: 60000 });

  // Wait for either login page or D365 (if already logged in via browser)
  const loginOrD365 = await Promise.race([
    page.waitForSelector('input[name="loginfmt"], input[type="email"]', { timeout: 60000 }).then(() => 'login'),
    page.waitForSelector('[data-id="appBreadCrumb"], [id="mainContent"]', { timeout: 60000 }).then(() => 'd365'),
  ]).catch(() => 'timeout');

  if (loginOrD365 === 'd365') {
    console.log('  [D365 Login] Already logged in');
    return;
  }

  if (loginOrD365 === 'timeout') {
    // Take a screenshot for debugging
    await page.screenshot({ path: resolve(__dirname, '..', 'test-results', 'login-timeout.png') });
    throw new Error('Login page did not load within 60s. Screenshot saved to test-results/login-timeout.png');
  }

  // ─── Username Page ───
  console.log('  [D365 Login] Entering username...');
  const emailInput = page.locator('input[name="loginfmt"], input[type="email"]').first();
  await emailInput.fill(username);
  await page.waitForTimeout(500);

  // Click Next/Submit
  const submitBtn = page.locator('input[type="submit"], #idSIButton9').first();
  await submitBtn.click();
  await page.waitForTimeout(2000);

  // ─── Password Page ───
  console.log('  [D365 Login] Entering password...');
  // Wait for password field — may take time due to federation
  const passwordField = page.locator('input[name="passwd"], input[type="password"]').first();
  await passwordField.waitFor({ state: 'visible', timeout: 30000 });
  await passwordField.click();
  // Use fill() which handles special characters reliably via DOM manipulation
  await passwordField.fill(password);
  await page.waitForTimeout(500);

  // Click Sign In
  const signInBtn = page.locator('input[type="submit"], #idSIButton9').first();
  await signInBtn.click();

  // ─── Post-Login Flow: handle multiple possible pages ───
  // After submitting password, we may see:
  // 1. "Stay signed in?" prompt
  // 2. "Pick an account" page (reprocess URL)
  // 3. Directly land on D365
  // We loop checking the current state until we reach D365.

  console.log('  [D365 Login] Navigating post-login pages...');

  for (let attempt = 0; attempt < 15; attempt++) {
    await page.waitForTimeout(4000);
    const currentUrl = page.url();

    // ── Check: Are we on D365 already? ──
    const isD365 = await page.locator(
      '[data-id="appBreadCrumb"], [id="mainContent"], [data-id="topBar"], .navActionBtnContainer'
    ).first().isVisible({ timeout: 3000 }).catch(() => false);

    if (isD365 || (currentUrl.includes('.dynamics.com') && !currentUrl.includes('login.microsoftonline.com'))) {
      console.log('  [D365 Login] D365 loaded successfully');
      break;
    }

    // ── Check: Login error (wrong password) ──
    const errorMsg = page.locator('#usernameError, #passwordError, #error');
    if (await errorMsg.isVisible({ timeout: 1000 }).catch(() => false)) {
      const errorText = await errorMsg.textContent().catch(() => '');
      throw new Error(`Login failed: ${errorText}`);
    }

    // ── Check: MFA / OTP verification page ──
    // Microsoft MFA page variants: "Enter code", "Verify your identity", authenticator app
    const otpInput = page.locator(
      'input[name="otc"], input#idTxtBx_SAOTCC_OTC, input#idTxtBx_SAOTCS_OTC, ' +
      'input[autocomplete="one-time-code"], input[placeholder="Code"]'
    ).first();
    if (await otpInput.isVisible({ timeout: 2000 }).catch(() => false)) {
      if (!mfaKey) {
        await page.screenshot({ path: resolve(__dirname, '..', 'test-results', 'login-mfa-required.png') });
        throw new Error('MFA is required but D365_MFA_KEY is not configured in .env');
      }
      const otpCode = generateTOTP(mfaKey);
      console.log(`  [D365 Login] MFA/OTP page detected — entering code: ${otpCode}`);
      await otpInput.fill(otpCode);
      await page.waitForTimeout(500);
      // Click Verify / Submit — try multiple button selectors
      const verifyBtn = page.locator(
        'input[type="submit"], #idSubmit_SAOTCC_Continue, #idSubmit_SAOTCS_Continue, ' +
        '#idSIButton9, button:has-text("Verify")'
      ).first();
      if (await verifyBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
        await verifyBtn.click();
      }
      continue;
    }

    // ── Check: "Stay signed in?" / any submit button ──
    // On the "Stay signed in?" page: #idSIButton9 = "Yes", #idBtn_Back = "No"
    // We must click "Yes" to proceed. But skip if on the Pick Account page.
    if (!currentUrl.includes('reprocess') && !currentUrl.includes('select_account')) {
      const submitBtn = page.locator('#idSIButton9');
      if (await submitBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
        console.log('  [D365 Login] "Stay signed in?" — clicking Yes...');
        await submitBtn.click();
        continue;
      }
    }

    // ── Check: "Pick an account" page ──
    if (currentUrl.includes('reprocess') || currentUrl.includes('select_account')) {
      console.log('  [D365 Login] "Pick an account" page detected...');
      // Click the account tile — use data-test-id with the email
      const emailTile = page.locator(`[data-test-id="${username}"]`);
      if (await emailTile.isVisible({ timeout: 2000 }).catch(() => false)) {
        await emailTile.click();
        console.log('  [D365 Login] Clicked account tile by email');
        continue;
      }
      // Fallback: click first account tile with role=button
      const firstTile = page.locator('.table[role="button"]').first();
      if (await firstTile.isVisible({ timeout: 2000 }).catch(() => false)) {
        await firstTile.click();
        console.log('  [D365 Login] Clicked first account tile');
        continue;
      }
      // Fallback: click any clickable account-looking element
      const anyTile = page.locator('.tile, .identity-tile, [data-test-id]').first();
      if (await anyTile.isVisible({ timeout: 2000 }).catch(() => false)) {
        await anyTile.click();
        console.log('  [D365 Login] Clicked fallback tile element');
        continue;
      }
    }

    // ── Check: app selection / home page ──
    if (currentUrl.includes('apps/play') || currentUrl.includes('home.dynamics.com')) {
      console.log('  [D365 Login] App home page — navigating to target app...');
      await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
      continue;
    }

    // ── Check: password field still visible (login retry needed) ──
    const passwdField = page.locator('input[name="passwd"], input[type="password"]');
    if (await passwdField.isVisible({ timeout: 1000 }).catch(() => false)) {
      console.log('  [D365 Login] Password field still visible — re-entering...');
      await passwdField.click();
      await passwdField.fill(password);
      const submitAgain = page.locator('input[type="submit"], #idSIButton9').first();
      await submitAgain.click();
      continue;
    }

    console.log(`  [D365 Login] Attempt ${attempt + 1}: waiting... (URL: ${currentUrl.substring(0, 80)})`);
  }

  // ─── Final check: are we on D365? ───
  const finalUrl = page.url();
  if (finalUrl.includes('login.microsoftonline.com')) {
    await page.screenshot({ path: resolve(__dirname, '..', 'test-results', 'login-d365-load-fail.png') });
    throw new Error(`D365 did not load after login. Still on login page. URL: ${finalUrl.substring(0, 120)}`);
  }

  await page.waitForLoadState('networkidle').catch(() => {});
  console.log('  [D365 Login] Login successful');

  // ─── Cache Session ───
  try {
    const cookies = await page.context().cookies();
    const { writeFileSync, mkdirSync } = await import('fs');
    const authDir = dirname(AUTH_STATE_PATH);
    if (!existsSync(authDir)) mkdirSync(authDir, { recursive: true });
    writeFileSync(AUTH_STATE_PATH, JSON.stringify(cookies));
  } catch {
    // Non-fatal — session caching failed
  }
}
