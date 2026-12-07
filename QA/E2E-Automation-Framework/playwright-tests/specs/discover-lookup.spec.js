/**
 * D365 CE Discovery Script — Inspect Primary Contact lookup on Account form.
 * Takes screenshots at each step and dumps DOM selectors to help fix test specs.
 *
 * Run: cd playwright-tests && npx playwright test specs/discover-lookup.spec.js --project=chromium --headed
 */
import { test, expect } from '@playwright/test';
import { loginToD365 } from '../helpers/d365-login.js';
import { openNewRecord } from '../helpers/d365-navigation.js';

test.skip('Discover Primary Contact lookup (interactive discovery - skip in CI)', async ({ page }) => {
  // Step 1: Login
  await loginToD365(page);
  console.log('✅ Logged in');

  // Step 2: Open new Account form
  await openNewRecord(page, 'account');
  await page.waitForTimeout(5000);
  await page.screenshot({ path: 'test-results/discover-01-account-form.png', fullPage: true });
  console.log('✅ Account form opened — screenshot saved');

  // Step 3: Find the Primary Contact field
  const pcField = page.locator('[data-id="primarycontactid"]');
  const isPCVisible = await pcField.isVisible({ timeout: 10000 }).catch(() => false);
  console.log('Primary Contact [data-id="primarycontactid"] visible:', isPCVisible);

  if (!isPCVisible) {
    // Try alternative selectors
    const alternatives = [
      '[data-id="primarycontactid"]',
      '[data-id="header_primarycontactid"]',
      'label:has-text("Primary Contact")',
      '[aria-label="Primary Contact"]',
    ];
    for (const sel of alternatives) {
      const vis = await page.locator(sel).first().isVisible().catch(() => false);
      console.log(`  ${sel} → visible: ${vis}`);
    }
  }

  // Step 4: Click the Primary Contact lookup
  console.log('\n--- Clicking Primary Contact lookup ---');
  const pcContainer = page.locator('[data-id="primarycontactid"]').first();
  await pcContainer.click();
  await page.waitForTimeout(2000);
  await page.screenshot({ path: 'test-results/discover-02-pc-clicked.png' });
  console.log('✅ Clicked lookup — screenshot saved');

  // Step 5: Dump all buttons visible after clicking lookup
  console.log('\n--- Buttons visible after lookup click ---');
  const buttons = page.locator('button:visible');
  const btnCount = await buttons.count();
  for (let i = 0; i < Math.min(btnCount, 20); i++) {
    const btn = buttons.nth(i);
    const text = await btn.textContent().catch(() => '');
    const ariaLabel = await btn.getAttribute('aria-label').catch(() => '');
    const dataId = await btn.getAttribute('data-id').catch(() => '');
    if (text.trim() || ariaLabel || dataId) {
      console.log(`  Button ${i}: text="${text.trim().substring(0, 50)}" aria-label="${ariaLabel}" data-id="${dataId}"`);
    }
  }

  // Step 6: Look for the search icon specifically
  console.log('\n--- Search icon in lookup ---');
  const searchIcon = pcContainer.locator('button, [role="button"]');
  const searchIconCount = await searchIcon.count();
  console.log(`  Buttons inside lookup container: ${searchIconCount}`);
  for (let i = 0; i < searchIconCount; i++) {
    const el = searchIcon.nth(i);
    const ariaLabel = await el.getAttribute('aria-label').catch(() => '');
    const dataId = await el.getAttribute('data-id').catch(() => '');
    const cls = await el.getAttribute('class').catch(() => '');
    console.log(`  [${i}] aria-label="${ariaLabel}" data-id="${dataId}" class="${cls?.substring(0, 60)}"`);
  }

  // Step 7: Click the search icon (magnifying glass)
  console.log('\n--- Clicking search icon ---');
  const lookupSearchBtn = pcContainer.locator('button[aria-label*="Search"], button[data-id*="search"], [role="button"]').first();
  if (await lookupSearchBtn.isVisible().catch(() => false)) {
    await lookupSearchBtn.click();
    await page.waitForTimeout(3000);
    await page.screenshot({ path: 'test-results/discover-03-search-clicked.png' });
    console.log('✅ Search icon clicked — screenshot saved');
  } else {
    // Try clicking the input inside the lookup
    const lookupInput = pcContainer.locator('input').first();
    if (await lookupInput.isVisible().catch(() => false)) {
      await lookupInput.click();
      await page.waitForTimeout(3000);
      await page.screenshot({ path: 'test-results/discover-03-input-clicked.png' });
      console.log('✅ Input clicked — screenshot saved');
    }
  }

  // Step 8: Look for "New Contact" / "New Record" button in the dropdown
  console.log('\n--- Looking for "New" button in dropdown ---');
  const newBtnSelectors = [
    'button:has-text("New Contact")',
    'button:has-text("New Record")',
    'button:has-text("New")',
    '[aria-label="New Contact"]',
    '[aria-label="New Record"]',
    '[data-id*="AddNewBtnId"]',
    '[data-id*="addNewBtnId"]',
    'button.lookupDialogNewBtn',
    'li:has-text("New Contact")',
    'a:has-text("New Contact")',
    '[data-id*="primarycontactid"] [data-id*="New"]',
  ];
  for (const sel of newBtnSelectors) {
    const el = page.locator(sel).first();
    const vis = await el.isVisible().catch(() => false);
    if (vis) {
      const text = await el.textContent().catch(() => '');
      console.log(`  ✅ FOUND: ${sel} → "${text.trim().substring(0, 50)}"`);
    } else {
      console.log(`  ❌ ${sel} → not visible`);
    }
  }

  // Step 9: Dump the lookup dropdown/flyout content
  console.log('\n--- Lookup dropdown content ---');
  const flyout = page.locator('[role="dialog"], [role="listbox"], [data-id*="LookupResults"], .ms-Layer-content, [class*="lookup"]').first();
  if (await flyout.isVisible({ timeout: 3000 }).catch(() => false)) {
    const html = await flyout.innerHTML().catch(() => '');
    console.log('  Dropdown HTML (first 500 chars):', html.substring(0, 500));
  } else {
    console.log('  No dropdown/flyout found');
  }

  // Final screenshot
  await page.screenshot({ path: 'test-results/discover-04-final-state.png', fullPage: true });
  console.log('\n✅ Discovery complete — check test-results/discover-*.png');
});
