/**
 * Test Execution Runner — Execute Playwright tests and update ADO results.
 * 
 * Interactive mode:
 *   node scripts/run-execution.js
 * 
 * CLI mode:
 *   node scripts/run-execution.js --planId=1786 --suiteId=1788
 * 
 * Re-run (creates a new test run each time, preserving history):
 *   node scripts/run-execution.js --planId=1786 --suiteId=1788
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { createInterface } from 'readline';
import { spawn } from 'child_process';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { createRemoteMcpTransport, normalizeRemoteMcpUrl } from '../src/utils/ado-mcp-auth.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const SPECS_DIR = resolve(ROOT, 'playwright-tests', 'specs');
const RESULTS_DIR = resolve(ROOT, 'playwright-tests', 'test-results');
const OUTPUT_DIR = resolve(ROOT, 'output');

// ─── Load .env ───
function loadRootEnv() {
  const envPath = resolve(ROOT, '.env');
  if (!existsSync(envPath)) { console.error('ERROR: .env not found'); process.exit(1); }
  const content = readFileSync(envPath, 'utf-8');
  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex === -1) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    let value = trimmed.slice(eqIndex + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = value;
  }
}

loadRootEnv();

import { getConfig, resetConfig } from '../config/config.js';
import { createAuth } from '../src/services/ado/auth.js';
import { AdoClient } from '../src/services/ado/client.js';
import { WorkItemsService } from '../src/services/ado/work-items.js';
import { TestPlansService } from '../src/services/ado/test-plans.js';
import { TestResultsService } from '../src/services/ado/test-results.js';

// ─── Interactive Input ───
function createPrompt() {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  return {
    ask(q) { return new Promise(res => rl.question(q, a => res(a.trim()))); },
    close() { rl.close(); },
  };
}

function parseCliArgs() {
  const args = {};
  for (const arg of process.argv.slice(2)) {
    const match = arg.match(/^--(\w+)=(.+)$/);
    if (match) args[match[1]] = match[2];
  }
  return args;
}

async function getInputs() {
  const cliArgs = parseCliArgs();
  if (cliArgs.planId && cliArgs.suiteId) {
    return {
      planId: parseInt(cliArgs.planId, 10),
      suiteId: parseInt(cliArgs.suiteId, 10),
      headless: cliArgs.headless !== 'false',
      specFile: cliArgs.spec || null,
    };
  }

  const prompt = createPrompt();
  console.log('\n╔══════════════════════════════════════════════════════════╗');
  console.log('║  AI Enabled Test Automation Framework — Test Execution Runner   ║');
  console.log('╚══════════════════════════════════════════════════════════╝\n');

  const planId = parseInt(await prompt.ask('Enter Test Plan ID: '), 10);
  const suiteId = parseInt(await prompt.ask('Enter Test Suite ID: '), 10);
  const specStr = await prompt.ask('Enter spec file name (or press Enter for auto-detect): ');
  const headlessStr = await prompt.ask('Run headless? (Y/n): ');
  const headless = headlessStr.toLowerCase() !== 'n';

  prompt.close();
  return { planId, suiteId, headless, specFile: specStr || null };
}

// ─── Playwright Execution ───
async function runPlaywrightTests(specFile, headless) {
  const startTime = Date.now();
  const jsonResultPath = resolve(RESULTS_DIR, 'results.json');

  // Clean previous results
  if (existsSync(jsonResultPath)) {
    const { unlinkSync } = await import('fs');
    unlinkSync(jsonResultPath);
  }

  const args = [
    'playwright', 'test',
    ...(specFile === 'all' ? [] : [specFile]),
    '--project=chromium',
    // Don't pass --reporter here — playwright.config.js defines json+list+html reporters
    // The json reporter writes to test-results/results.json via config
  ];

  // Ensure results directory exists
  if (!existsSync(RESULTS_DIR)) mkdirSync(RESULTS_DIR, { recursive: true });

  const env = {
    ...process.env,
    PLAYWRIGHT_HEADLESS: headless ? 'true' : 'false',
  };

  console.log(`  Running: npx ${args.join(' ')}`);
  console.log(`  Headless: ${headless}\n`);

  return new Promise((res) => {
    let stdout = '';
    let stderr = '';

    const proc = spawn('npx', args, {
      cwd: resolve(ROOT, 'playwright-tests'),
      env,
      shell: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    proc.stdout.on('data', (data) => {
      const text = data.toString();
      stdout += text;
      process.stdout.write('  ' + text);
    });

    proc.stderr.on('data', (data) => {
      stderr += data.toString();
    });

    proc.on('close', (code) => {
      const durationMs = Date.now() - startTime;
      console.log(`\n  Exit code: ${code} | Duration: ${(durationMs / 1000).toFixed(1)}s`);
      res({ exitCode: code, stdout, stderr, durationMs, jsonResultPath });
    });

    proc.on('error', (err) => {
      res({ exitCode: 1, stdout, stderr: err.message, durationMs: Date.now() - startTime, jsonResultPath });
    });
  });
}

// ─── Parse Playwright JSON Results ───
function parsePlaywrightResults(jsonPath) {
  if (!existsSync(jsonPath)) return [];

  const report = JSON.parse(readFileSync(jsonPath, 'utf-8'));
  const results = [];

  // Recursively extract specs from nested suites (test.describe creates nested suites)
  function extractSpecs(suites) {
    for (const suite of (suites || [])) {
      for (const spec of (suite.specs || [])) {
        for (const testItem of (spec.tests || [])) {
          const lastResult = testItem.results?.[testItem.results.length - 1];
          const title = spec.title || testItem.title || '';

          // Extract externalKey from title
          const keyMatch = title.match(/(US\d+-AC\d+-\w+-\d+)/);
          const externalKey = keyMatch ? keyMatch[1] : null;

          // Collect screenshots and videos from attachments
          const screenshots = [];
          const videos = [];
          if (lastResult?.attachments) {
            for (const att of lastResult.attachments) {
              if (att.path && (att.contentType?.includes('image') || att.name === 'screenshot')) {
                screenshots.push(att.path);
              }
              if (att.path && (att.contentType?.includes('video') || att.name === 'video')) {
                videos.push(att.path);
              }
            }
          }

          // Extract the failed step name from error stack
          let failedStep = null;
          if (lastResult?.error?.message) {
            // Playwright step errors contain the step name in the error snippet
            const stepMatch = lastResult.error.snippet?.match(/test\.step\('([^']+)'/);
            if (stepMatch) failedStep = stepMatch[1];
          }
          // Also check steps array if available
          if (!failedStep && lastResult?.steps) {
            const failedStepObj = lastResult.steps.find(s => s.error);
            if (failedStepObj) failedStep = failedStepObj.title;
          }

          // Build a functional error description from the technical error
          let functionalError = null;
          if (lastResult?.error?.message) {
            functionalError = buildFunctionalError(
              lastResult.error.message,
              failedStep,
              title
            );
          }

          results.push({
            title,
            externalKey,
            status: lastResult?.status === 'passed' ? 'Passed' :
                    lastResult?.status === 'failed' ? 'Failed' :
                    lastResult?.status === 'timedOut' ? 'Failed' : 'Blocked',
            durationMs: lastResult?.duration || 0,
            error: lastResult?.error?.message || null,
            functionalError,
            failedStep,
            screenshots,
            videos,
          });
        }
      }
      if (suite.suites) extractSpecs(suite.suites);
    }
  }

  extractSpecs(report.suites);
  return results;
}

/**
 * Convert a technical Playwright error into a functional description.
 */
function buildFunctionalError(technicalError, failedStep, testTitle) {
  const err = technicalError.toLowerCase();
  let page = 'Unknown page';
  let action = 'performing an action';
  let explanation = '';

  // Detect the page from test title
  if (testTitle.includes('Account')) page = 'Account form';
  if (testTitle.includes('Contact')) page = 'Contact form';
  if (testTitle.includes('Login') || testTitle.includes('Access')) page = 'Login / Access page';

  // Use the step name as the action if available
  if (failedStep) {
    action = failedStep;
  }

  // Map technical errors to functional explanations
  if (err.includes('timeout') && err.includes('waitforloadstate')) {
    explanation = `The ${page} did not finish loading within the expected time. This may indicate the D365 environment is slow or unresponsive.`;
  } else if (err.includes('timeout') && err.includes('waitforselector')) {
    explanation = `An expected element was not found on the ${page}. The form layout may have changed, or the element is hidden by a business rule.`;
  } else if (err.includes('timeout') && (err.includes('click') || err.includes('fill'))) {
    explanation = `Could not interact with a field or button on the ${page}. The element may be disabled, hidden, or not yet loaded.`;
  } else if (err.includes('not an <input>') || err.includes('element is not')) {
    explanation = `Could not enter data into a field on the ${page}. The field structure may have changed. Update the Object Repository selectors.`;
  } else if (err.includes('not visible') || err.includes('not found')) {
    explanation = `A required field or button was not visible on the ${page}. Check if a business rule is hiding the element or if the user has the correct security role.`;
  } else if (err.includes('navigation') || err.includes('goto')) {
    explanation = `Failed to navigate to the ${page}. The D365 environment URL may be incorrect or the environment may be down.`;
  } else {
    explanation = `An unexpected error occurred on the ${page} while ${action}.`;
  }

  return {
    page,
    action: failedStep || action,
    explanation,
  };
}

// ─── Collect screenshots from test-results folder ───
function collectScreenshots(testTitle) {
  if (!existsSync(RESULTS_DIR)) return [];
  const screenshots = [];
  try {
    const dirs = readdirSync(RESULTS_DIR, { withFileTypes: true }).filter(d => d.isDirectory());
    for (const dir of dirs) {
      const dirPath = resolve(RESULTS_DIR, dir.name);
      const files = readdirSync(dirPath);
      for (const file of files) {
        if (file.endsWith('.png') || file.endsWith('.jpg')) {
          screenshots.push(resolve(dirPath, file));
        }
      }
    }
  } catch { /* ignore */ }
  return screenshots;
}

// ─── Main Execution Pipeline ───
async function runExecution() {
  const { planId, suiteId, headless, specFile } = await getInputs();

  resetConfig();
  const config = getConfig();

  console.log('\n' + '─'.repeat(60));
  console.log(`📝 Test Plan:    #${planId}`);
  console.log(`📁 Test Suite:   #${suiteId}`);
  console.log(`🏢 ADO:          ${config.ado.orgUrl} / ${config.ado.project}`);
  console.log(`🌐 D365 CE:      ${config.d365.envUrl}`);
  console.log(`🎮 App:          ${config.d365.appName || '(not set)'}`);
  console.log(`👁️  Headless:     ${headless}`);
  console.log(`🛰️  ADO Mode:    ${config.mcp.adoRemoteUrl ? 'remote-mcp' : 'local-direct'}`);
  console.log('─'.repeat(60) + '\n');

  const useRemoteAdoMcp = Boolean(config.mcp.adoRemoteUrl);
  const auth = useRemoteAdoMcp ? null : createAuth(config.ado);
  const adoClient = useRemoteAdoMcp ? null : new AdoClient(config.ado.orgUrl, config.ado.project, auth);
  const workItems = useRemoteAdoMcp
    ? new WorkItemsService({
      project: config.ado.project,
      async get() { throw new Error('Remote mode: direct ADO get() is disabled'); },
      async post() { throw new Error('Remote mode: direct ADO post() is disabled'); },
    })
    : new WorkItemsService(adoClient);
  const testPlans = useRemoteAdoMcp ? null : new TestPlansService(adoClient);
  const testResults = useRemoteAdoMcp ? null : new TestResultsService(adoClient);
  const remoteAdo = useRemoteAdoMcp ? await createRemoteAdoClientForExecution(config.mcp.adoRemoteUrl, config) : null;

  // ═══════════════════════════════════════════════════════════
  // STEP 1: Get test cases from suite
  // ═══════════════════════════════════════════════════════════
  console.log('STEP 1: Loading test cases from ADO suite...');

  let testPoints;
  try {
    if (useRemoteAdoMcp) {
      console.log('  ⚠️ Remote mode: skipping local test point lookup (tool not available).');
      console.log('  ℹ️ Proceeding with test execution.');
      testPoints = []; // Remote mode doesn't directly fetch test points
    } else {
      testPoints = await testPlans.getTestPoints(planId, suiteId);
    }
    if (!useRemoteAdoMcp && testPoints.length === 0) {
      console.error('  ❌ No test cases found in suite. Run the generation pipeline first.');
      process.exit(1);
    }
    if (!useRemoteAdoMcp) {
      console.log(`  ✅ ${testPoints.length} test case(s) found:`);
      for (const tp of testPoints) {
        console.log(`     - TC #${tp.testCaseReference.id}: ${tp.testCaseReference.name} (Point #${tp.id})`);
      }
    }
  } catch (err) {
    console.error(`  ❌ Failed to fetch test points: ${err.message}`);
    process.exit(1);
  }

  // ═══════════════════════════════════════════════════════════
  // STEP 2: Execute Playwright tests
  // ═══════════════════════════════════════════════════════════
  console.log('\nSTEP 2: Executing Playwright tests...');

  const targetSpec = specFile || findMatchingSpec(testPoints.length);
  console.log(`  Spec file: ${targetSpec}`);
  const specPath = targetSpec === 'all'
    ? resolve(SPECS_DIR)
    : resolve(SPECS_DIR, targetSpec);

  if (targetSpec !== 'all' && !existsSync(specPath)) {
    console.error(`  ❌ Spec file not found: ${specPath}`);
    console.log('  Available specs:');
    if (existsSync(SPECS_DIR)) {
      readdirSync(SPECS_DIR).filter(f => f.endsWith('.spec.js')).forEach(f => console.log(`    - ${f}`));
    }
    process.exit(1);
  }

  const rawResult = await runPlaywrightTests(targetSpec, headless);
  let testResultsParsed = [];

  // Try to parse JSON results
  if (existsSync(rawResult.jsonResultPath)) {
    testResultsParsed = parsePlaywrightResults(rawResult.jsonResultPath);
    console.log(`\n  📊 Parsed ${testResultsParsed.length} test result(s):`);
    for (const r of testResultsParsed) {
      const icon = r.status === 'Passed' ? '✅' : r.status === 'Failed' ? '❌' : '⚠️';
      console.log(`     ${icon} ${r.title} (${r.status}, ${(r.durationMs / 1000).toFixed(1)}s)`);
      if (r.error) console.log(`        Error: ${r.error.substring(0, 150)}`);
    }
  } else {
    console.log('  ⚠️ No JSON results file — building results from exit code.');
    // Create a single aggregate result
    testResultsParsed = [{
      title: targetSpec,
      externalKey: null,
      status: rawResult.exitCode === 0 ? 'Passed' : 'Failed',
      durationMs: rawResult.durationMs,
      error: rawResult.exitCode !== 0 ? rawResult.stderr?.substring(0, 500) : null,
      screenshots: collectScreenshots(targetSpec),
    }];
  }

  // ═══════════════════════════════════════════════════════════
  // STEP 3: Create test run in ADO
  // ═══════════════════════════════════════════════════════════
  console.log('\nSTEP 3: Creating test run in ADO...');

  const runName = `Automated Run — ${new Date().toISOString().slice(0, 19).replace('T', ' ')}`;
  let testRun;
  try {
    if (useRemoteAdoMcp) {
      console.log('  ⚠️ Remote mode: test run creation delegated to remote MCP.');
      testRun = null;
    } else {
      const pointIds = testPoints.map(tp => tp.id);
      testRun = await testResults.createTestRun(runName, planId, pointIds);
      console.log(`  ✅ Test run created: #${testRun.id} "${runName}"`);
    }
  } catch (err) {
    console.error(`  ❌ Failed to create test run: ${err.message}`);
    printExecutionSummary(testResultsParsed, null);
    process.exit(0);
  }

  // ═══════════════════════════════════════════════════════════
  // STEP 4: Update test results in ADO
  // ═══════════════════════════════════════════════════════════
  console.log('\nSTEP 4: Updating test results in ADO...');

  try {
    // Map Playwright results to test points
    // Strategy: match by externalKey in title, or by position (index)
    const resultUpdates = [];
    for (let i = 0; i < testPoints.length; i++) {
      const tp = testPoints[i];
      const tcId = tp.testCaseReference.id;
      const tcName = tp.testCaseReference.name;

      // Try to find matching Playwright result
      let match = testResultsParsed.find(r => r.externalKey && tcName.includes(r.externalKey));
      // Fallback: match by partial title
      if (!match) match = testResultsParsed.find(r => r.title && tcName.substring(0, 20) !== '' &&
        (r.title.toLowerCase().includes(tcName.substring(0, 20).toLowerCase()) ||
         tcName.toLowerCase().includes(r.title.substring(0, 20).toLowerCase())));
      // Fallback: match by position
      if (!match && i < testResultsParsed.length) match = testResultsParsed[i];

      const outcome = match ? match.status : (rawResult.exitCode === 0 ? 'Passed' : 'Failed');
      const duration = match ? match.durationMs : rawResult.durationMs;
      const error = match?.error || '';

      const comment = buildComment(tcName, outcome, duration, error, rawResult);

      resultUpdates.push({
        testCaseId: tcId,
        outcome,
        comment,
        durationInMs: duration,
      });

      const icon = outcome === 'Passed' ? '✅' : outcome === 'Failed' ? '❌' : '⚠️';
      console.log(`  ${icon} TC #${tcId}: ${tcName} → ${outcome}`);
    }

    if (!useRemoteAdoMcp) {
      await testResults.updateTestResults(testRun.id, resultUpdates);
      console.log(`\n  ✅ ${resultUpdates.length} result(s) updated in run #${testRun.id}`);
    } else {
      console.log(`\n  ⚠️ Remote mode: ${resultUpdates.length} result(s) prepared for remote MCP update.`);
    }
  } catch (err) {
    console.error(`  ❌ Failed to update results: ${err.message}`);
  }

  // ═══════════════════════════════════════════════════════════
  // STEP 5: Complete the test run
  // ═══════════════════════════════════════════════════════════
  console.log('\nSTEP 5: Completing test run...');

  try {
    if (!useRemoteAdoMcp) {
      await testResults.completeTestRun(testRun.id);
      console.log(`  ✅ Test run #${testRun.id} completed.`);
    } else {
      console.log(`  ⚠️ Remote mode: test run completion delegated to remote MCP.`);
    }
  } catch (err) {
    console.error(`  ❌ Failed to complete run: ${err.message}`);
  }

  // ═══════════════════════════════════════════════════════════
  // STEP 6: Upload evidence and add comments to test cases
  // ═══════════════════════════════════════════════════════════
  console.log('\nSTEP 6: Uploading evidence and adding comments...');

  if (!useRemoteAdoMcp) {
    // Get test result IDs for attachment upload
    let runResults = [];
    try {
      const runResultsData = await adoClient.get(`_apis/test/runs/${testRun.id}/results`);
      runResults = (runResultsData && runResultsData.value) || [];
    } catch { /* continue without attachments */ }

  let commentsAdded = 0;
  let screenshotsUploaded = 0;
  let videosUploaded = 0;

  for (let i = 0; i < testPoints.length; i++) {
    const tp = testPoints[i];
    const tcId = tp.testCaseReference.id;
    const tcName = tp.testCaseReference.name;
    let match = (i < testResultsParsed.length) ? testResultsParsed[i] : null;
    const outcome = match ? match.status : (rawResult.exitCode === 0 ? 'Passed' : 'Failed');

    // Upload evidence to ADO test result
    if (runResults.length > i) {
      const resultId = runResults[i]?.id;
      if (resultId) {
        // Screenshots — upload for BOTH passed and failed tests
        if (match?.screenshots?.length > 0) {
          for (let si = 0; si < match.screenshots.length; si++) {
            const ssPath = match.screenshots[si];
            try {
              if (existsSync(ssPath)) {
                const label = outcome === 'Passed' ? 'pass-screenshot' : 'failure-screenshot';
                await testResults.addAttachment(testRun.id, resultId, ssPath, `${label}-${si + 1}.png`);
                screenshotsUploaded++;
                console.log(`  📸 Screenshot uploaded for TC #${tcId} (${outcome})`);
              }
            } catch (err) {
              console.log(`  ⚠️ Screenshot upload failed for TC #${tcId}: ${err.message.substring(0, 80)}`);
            }
          }
        }

        // Videos — upload ONLY for failed tests
        if (outcome === 'Failed' && match?.videos?.length > 0) {
          for (let vi = 0; vi < match.videos.length; vi++) {
            const vidPath = match.videos[vi];
            try {
              if (existsSync(vidPath)) {
                await testResults.addAttachment(testRun.id, resultId, vidPath, `failure-video-${vi + 1}.webm`);
                videosUploaded++;
                console.log(`  🎥 Video uploaded for TC #${tcId}`);
              }
            } catch (err) {
              console.log(`  ⚠️ Video upload failed for TC #${tcId}: ${err.message.substring(0, 80)}`);
            }
          }
        }
      }
    }

    // Build and add functional comment (with screenshot + video evidence counts)
    const comment = buildHtmlComment(
      tcName, outcome, match?.durationMs || rawResult.durationMs,
      match?.error || '', match?.functionalError || null,
      match?.failedStep || null,
      match?.screenshots?.length || 0,
      match?.videos?.length || 0,
      testRun.id
    );

    try {
      await workItems.addComment(tcId, comment);
      commentsAdded++;
    } catch (err) {
      console.error(`  ⚠️ Comment failed for TC #${tcId}: ${err.message.substring(0, 100)}`);
    }
  }
  console.log(`  ✅ ${commentsAdded}/${testPoints.length} comments, ${screenshotsUploaded} screenshots, ${videosUploaded} videos uploaded`);
  } else {
    console.log(`  ⚠️ Remote mode: evidence upload delegated to remote MCP.`);
  }

  // Save execution report
  const reportRunId = testRun?.id || `remote-${Date.now()}`;
  const reportPath = resolve(OUTPUT_DIR, `execution-${reportRunId}.json`);
  ensureDir(OUTPUT_DIR);
  writeFileSync(reportPath, JSON.stringify({
    runId: reportRunId,
    runName,
    planId,
    suiteId,
    adoMode: useRemoteAdoMcp ? 'remote-mcp' : 'local-direct',
    timestamp: new Date().toISOString(),
    exitCode: rawResult.exitCode,
    durationMs: rawResult.durationMs,
    results: testResultsParsed.map(r => ({
      title: r.title,
      status: r.status,
      durationMs: r.durationMs,
      error: r.error,
    })),
  }, null, 2));

  // ═══════════════════════════════════════════════════════════
  // STEP 7: Generate HTML Email Report
  // ═══════════════════════════════════════════════════════════
  console.log('\nSTEP 7: Generating HTML email report...');
  try {
    const { generateHtmlReport } = await import('./generate-report.js');
    const reportHtmlPath = resolve(OUTPUT_DIR, `execution-${reportRunId}-report.html`);
    generateHtmlReport({
      runId: reportRunId,
      runName,
      planId,
      suiteId,
      timestamp: new Date().toISOString(),
      durationMs: rawResult.durationMs,
      project: config.ado.project,
      environment: config.d365.envUrl,
      appName: config.d365.appName,
      results: testPoints.length > 0 
        ? testPoints.map((tp, idx) => {
          const m = (idx < testResultsParsed.length) ? testResultsParsed[idx] : null;
          return {
            tcId: tp.testCaseReference.id,
            tcName: tp.testCaseReference.name,
            status: m ? m.status : (rawResult.exitCode === 0 ? 'Passed' : 'Failed'),
            durationMs: m?.durationMs || 0,
            error: m?.functionalError?.explanation || m?.error || null,
            failedStep: m?.failedStep || null,
            hasScreenshot: (m?.screenshots?.length || 0) > 0,
            hasVideo: (m?.videos?.length || 0) > 0,
          };
        })
        : testResultsParsed.map((r, idx) => ({
          tcId: idx + 1,
          tcName: r.title || `Test Case ${idx + 1}`,
          status: r.status,
          durationMs: r.durationMs || 0,
          error: r.error,
          failedStep: r.failedStep || null,
          hasScreenshot: (r.screenshots?.length || 0) > 0,
          hasVideo: (r.videos?.length || 0) > 0,
        })),
    }, reportHtmlPath);
    console.log(`  ✅ HTML report: output/execution-${reportRunId}-report.html`);
    console.log(`     Open in browser to preview, or attach to email notification.`);
  } catch (err) {
    console.error(`  ⚠️ HTML report generation failed: ${err.message}`);
  }

  printExecutionSummary(testResultsParsed, testRun);
}

// ─── Helpers ───

function buildComment(tcName, outcome, durationMs, error, rawResult) {
  const lines = [
    `**Automated Execution — ${new Date().toISOString().slice(0, 19)}**`,
    `- **Status**: ${outcome}`,
    `- **Duration**: ${(durationMs / 1000).toFixed(1)}s`,
    `- **Overall Run**: Exit code ${rawResult.exitCode}`,
  ];
  if (error) {
    lines.push(`- **Error**: ${error.substring(0, 300)}`);
  }
  return lines.join('\n');
}

/**
 * Build a rich HTML comment for an ADO test case work item.
 * Includes functional context (page, action, explanation) instead of raw technical errors.
 */
function buildHtmlComment(tcName, outcome, durationMs, error, functionalError, failedStep, screenshotCount, videoCount, runId) {
  const statusColor = outcome === 'Passed' ? '#28a745' : outcome === 'Failed' ? '#dc3545' : '#ffc107';
  const statusEmoji = outcome === 'Passed' ? '✅' : outcome === 'Failed' ? '❌' : '⚠️';
  const timestamp = new Date().toISOString().slice(0, 19).replace('T', ' ');

  let html = `<div style="border-left:4px solid ${statusColor}; padding:8px 12px; margin:4px 0;">`;
  html += `<b>${statusEmoji} Automated Test Execution</b><br>`;
  html += `<table style="border-collapse:collapse; margin-top:4px;">`;
  html += `<tr><td style="padding:2px 8px 2px 0;"><b>Test Case:</b></td><td>${escapeHtml(tcName)}</td></tr>`;
  html += `<tr><td style="padding:2px 8px 2px 0;"><b>Result:</b></td><td style="color:${statusColor};font-weight:bold;">${outcome}</td></tr>`;
  html += `<tr><td style="padding:2px 8px 2px 0;"><b>Duration:</b></td><td>${(durationMs / 1000).toFixed(1)} seconds</td></tr>`;
  html += `<tr><td style="padding:2px 8px 2px 0;"><b>Test Run:</b></td><td>#${runId}</td></tr>`;
  html += `<tr><td style="padding:2px 8px 2px 0;"><b>Executed On:</b></td><td>${timestamp}</td></tr>`;
  if (failedStep) {
    html += `<tr><td style="padding:2px 8px 2px 0;"><b>Failed At:</b></td><td style="color:#dc3545;">${escapeHtml(failedStep)}</td></tr>`;
  }
  // Evidence row
  const evidence = [];
  if (screenshotCount > 0) evidence.push(`📸 ${screenshotCount} screenshot(s)`);
  if (videoCount > 0) evidence.push(`🎥 ${videoCount} video(s)`);
  if (evidence.length > 0) {
    html += `<tr><td style="padding:2px 8px 2px 0;"><b>Evidence:</b></td><td>${evidence.join(', ')} attached to test run</td></tr>`;
  }
  html += `</table>`;

  if (outcome === 'Failed' && functionalError) {
    // ── Functional Error (user-friendly) ──
    html += `<br><b>📍 Where it failed:</b><br>`;
    html += `<div style="background:#fff8e1; border:1px solid #ffc107; padding:8px; margin-top:4px;">`;
    html += `<b>Page:</b> ${escapeHtml(functionalError.page)}<br>`;
    html += `<b>Action:</b> ${escapeHtml(functionalError.action)}<br>`;
    html += `<b>What happened:</b> ${escapeHtml(functionalError.explanation)}`;
    html += `</div>`;

    // ── Suggested Actions ──
    html += `<br><b>🔍 Suggested Actions:</b><br><ul style="margin:4px 0;">`;
    if (functionalError.explanation.includes('slow') || functionalError.explanation.includes('loading')) {
      html += `<li>Check D365 environment performance and availability</li>`;
      html += `<li>Try re-running the test — the environment may have been temporarily slow</li>`;
    }
    if (functionalError.explanation.includes('business rule') || functionalError.explanation.includes('hidden')) {
      html += `<li>Verify the field is not hidden by a business rule for this user role</li>`;
      html += `<li>Check the form layout in D365 customizations</li>`;
    }
    if (functionalError.explanation.includes('selector') || functionalError.explanation.includes('Object Repository')) {
      html += `<li>Update the field selector in the Object Repository (account.js)</li>`;
    }
    if (screenshotCount > 0) {
      html += `<li>Review the attached screenshot(s) in the Test Run for visual context</li>`;
    }
    html += `</ul>`;

    // ── Technical Details (collapsed for developers) ──
    if (error) {
      let cleanError = error
        .replace(/Call log:[\s\S]*/m, '')
        .replace(/locator\.[a-z]+: /g, '')
        .replace(/Error: /g, '')
        .trim()
        .substring(0, 300);
      html += `<br><details><summary><b>🔧 Technical Details</b> (click to expand)</summary>`;
      html += `<div style="background:#f5f5f5; border:1px solid #ddd; padding:6px; margin-top:4px; font-family:monospace; font-size:11px; white-space:pre-wrap;">`;
      html += escapeHtml(cleanError);
      html += `</div></details>`;
    }
  } else if (outcome === 'Failed' && error) {
    // Fallback: no functional error available, show cleaned technical error
    let cleanError = error
      .replace(/Call log:[\s\S]*/m, '')
      .replace(/locator\.[a-z]+: /g, '')
      .replace(/Error: /g, '')
      .trim()
      .substring(0, 300);
    html += `<br><b>❌ Error:</b> ${escapeHtml(cleanError)}`;
  } else if (outcome === 'Passed') {
    html += `<br><span style="color:#28a745;">✅ All test steps completed successfully.</span>`;
  }

  html += `</div>`;
  return html;
}

function printExecutionSummary(results, testRun) {
  const passed = results.filter(r => r.status === 'Passed').length;
  const failed = results.filter(r => r.status === 'Failed').length;
  const blocked = results.filter(r => r.status === 'Blocked').length;

  console.log('\n' + '═'.repeat(60));
  console.log('EXECUTION SUMMARY');
  console.log('═'.repeat(60));
  if (testRun) console.log(`Test Run:   #${testRun.id}`);
  console.log(`Passed:     ${passed}`);
  console.log(`Failed:     ${failed}`);
  console.log(`Blocked:    ${blocked}`);
  console.log(`Total:      ${results.length}`);
  console.log('');
  results.forEach(r => {
    const icon = r.status === 'Passed' ? '✅' : r.status === 'Failed' ? '❌' : '⚠️';
    console.log(`  ${icon} ${r.title} (${(r.durationMs / 1000).toFixed(1)}s)`);
  });
  if (testRun) {
    console.log(`\n📄 Report saved: output/execution-${testRun.id}.json`);
    console.log(`\n🔁 Re-run:  node scripts/run-execution.js --planId=${testRun.planId || ''} --suiteId=${testRun.suiteId || ''}`);
  }
  console.log('');
}

function escapeHtml(str) {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function ensureDir(dir) {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
}

/**
 * Auto-detect the best spec file based on the number of test cases in the ADO suite.
 * If a single spec matches the test case count, use it. Otherwise run all specs.
 */
function findMatchingSpec(testCaseCount) {
  if (!existsSync(SPECS_DIR)) return 'account-create.spec.js';

  const specs = readdirSync(SPECS_DIR)
    .filter(f => f.endsWith('.spec.js') && !f.startsWith('discover'));

  if (specs.length === 0) return 'account-create.spec.js';
  if (specs.length === 1) return specs[0];

  // Count tests in each spec file
  const specCounts = [];
  for (const spec of specs) {
    try {
      const content = readFileSync(resolve(SPECS_DIR, spec), 'utf-8');
      const testCount = (content.match(/test\s*\(/g) || []).length;
      // Subtract beforeEach and describe (they also use test. but we count test(' patterns)
      const realTests = (content.match(/test\s*\(\s*['"]/g) || []).length;
      specCounts.push({ spec, count: realTests });
    } catch {
      specCounts.push({ spec, count: 0 });
    }
  }

  console.log(`  Available specs:`);
  specCounts.forEach(s => console.log(`    - ${s.spec} (${s.count} tests)`));

  // Find exact match
  const exactMatch = specCounts.find(s => s.count === testCaseCount);
  if (exactMatch) {
    console.log(`  Auto-selected: ${exactMatch.spec} (matches ${testCaseCount} ADO test cases)`);
    return exactMatch.spec;
  }

  // No exact match — run all specs
  console.log(`  No single spec matches ${testCaseCount} test cases — running all specs`);
  return 'all';
}

async function createRemoteAdoClientForExecution(remoteUrl, config) {
  const endpoint = normalizeRemoteMcpUrl(remoteUrl);
  const client = new Client({ name: 'execution-runner', version: '1.0.0' });
  const transport = await createRemoteMcpTransport(endpoint);
  await client.connect(transport);

  const project = config?.ado?.project;
  if (!project) {
    throw new Error('ADO project is required for remote MCP mode (set ADO_PROJECT).');
  }

  async function callTool(name, args) {
    const result = await client.callTool({ name, arguments: args });
    const payload = result?.content?.[0]?.text;
    if (!payload) {
      throw new Error(`Remote MCP tool ${name} returned no payload`);
    }
    try {
      return JSON.parse(payload);
    } catch {
      throw new Error(`Remote MCP tool ${name} returned non-JSON payload: ${payload.substring(0, 200)}`);
    }
  }

  async function updateTestResult(runId, resultId, outcome, comment, attachments) {
    return callTool('testplan_test_result_write', {
      action: 'update',
      project,
      runId,
      resultId,
      outcome,
      comment,
      attachments: attachments || [],
    });
  }

  return {
    updateTestResult,
  };
}

// ─── Entry Point ───
runExecution().catch(err => {
  console.error('\n💥 Execution failed:', err.message);
  process.exit(1);
});
