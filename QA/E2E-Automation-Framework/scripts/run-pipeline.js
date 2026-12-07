/**
 * Pipeline Test Runner — Execute the full AI Enabled Test Automation pipeline for a user story.
 * 
 * Interactive mode (prompts for inputs):
 *   node scripts/run-pipeline.js
 * 
 * CLI mode (pass all inputs):
 *   node scripts/run-pipeline.js --storyId=209883 --planId=209889 --suiteId=209891
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { createInterface } from 'readline';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { createRemoteMcpTransport, normalizeRemoteMcpUrl } from '../src/utils/ado-mcp-auth.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

// ─── Load .env from project root into process.env ───
function loadRootEnv() {
  const envPath = resolve(ROOT, '.env');
  if (!existsSync(envPath)) {
    console.error('ERROR: .env file not found at project root');
    process.exit(1);
  }
  const content = readFileSync(envPath, 'utf-8');
  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex === -1) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    let value = trimmed.slice(eqIndex + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = value;
    }
  }
}

loadRootEnv();

// ─── Now import framework modules (after env is loaded) ───
import { getConfig, resetConfig } from '../config/config.js';
import { createAuth } from '../src/services/ado/auth.js';
import { AdoClient } from '../src/services/ado/client.js';
import { WorkItemsService } from '../src/services/ado/work-items.js';
import { TestPlansService } from '../src/services/ado/test-plans.js';
import { TestCaseGenerator } from '../src/generator/test-case-generator.js';

// ─── Interactive Input ───
function createPrompt() {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  return {
    ask(question) {
      return new Promise(res => rl.question(question, answer => res(answer.trim())));
    },
    close() { rl.close(); },
  };
}

function parseCliArgs() {
  const args = {};
  for (const arg of process.argv.slice(2)) {
    const match = arg.match(/^--(\w+)=(.+)$/);
    if (match) {
      args[match[1]] = match[2];
    }
  }
  return args;
}

async function getInputs() {
  const cliArgs = parseCliArgs();

  // If all provided via CLI, use them directly
  if (cliArgs.storyId && cliArgs.planId && cliArgs.suiteId) {
    return {
      userStoryId: parseInt(cliArgs.storyId, 10),
      planId: parseInt(cliArgs.planId, 10),
      suiteId: parseInt(cliArgs.suiteId, 10),
    };
  }

  // Interactive mode
  const prompt = createPrompt();

  console.log('\n╔══════════════════════════════════════════════════════════╗');
  console.log('║  AI Enabled Test Automation Framework — Pipeline Test Runner         ║');
  console.log('╚══════════════════════════════════════════════════════════╝\n');

  const userStoryId = parseInt(
    cliArgs.storyId || await prompt.ask('Enter User Story ID: '), 10
  );
  if (!userStoryId || isNaN(userStoryId)) {
    console.error('Invalid User Story ID');
    process.exit(1);
  }

  const planIdStr = cliArgs.planId || await prompt.ask('Enter Test Plan ID (or press Enter to create new): ');
  const planId = planIdStr ? parseInt(planIdStr, 10) : null;

  let suiteId = null;
  if (planId) {
    const suiteIdStr = cliArgs.suiteId || await prompt.ask('Enter Test Suite ID (or press Enter to create requirement suite): ');
    suiteId = suiteIdStr ? parseInt(suiteIdStr, 10) : null;
  }

  prompt.close();
  return { userStoryId, planId, suiteId };
}

// ─── Main Pipeline ───
async function runPipeline() {
  const { userStoryId, planId: inputPlanId, suiteId: inputSuiteId } = await getInputs();

  resetConfig();
  const config = getConfig();

  console.log('\n' + '─'.repeat(60));
  console.log(`📋 User Story:  #${userStoryId}`);
  console.log(`📝 Test Plan:   ${inputPlanId ? '#' + inputPlanId : '(will create new)'}`);
  console.log(`📁 Test Suite:  ${inputSuiteId ? '#' + inputSuiteId : '(will create requirement suite)'}`);
  console.log(`🏢 ADO:         ${config.ado.orgUrl} / ${config.ado.project}`);
  console.log(`🤖 LLM:         ${config.llm.provider} (${config.llm.azureOpenai.deployment})`);
  console.log(`🎮 App:         ${config.d365.appName || '(not set)'}`);
  console.log(`🛰️  ADO Mode:    ${config.mcp.adoRemoteUrl ? 'remote-mcp' : 'local-direct'}`);
  console.log('─'.repeat(60) + '\n');

  const useRemoteAdoMcp = Boolean(config.mcp.adoRemoteUrl);

  // ─── Initialize ADO services ───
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
  const remoteAdo = useRemoteAdoMcp ? await createRemoteAdoClient(config.mcp.adoRemoteUrl, config) : null;

  // ═══════════════════════════════════════════════════════════
  // STEP 1: Read User Story from ADO
  // ═══════════════════════════════════════════════════════════
  console.log('STEP 1: Reading user story from Azure DevOps...');

  let rawStory;
  try {
    if (useRemoteAdoMcp) {
      rawStory = await remoteAdo.readUserStory(userStoryId);
    } else {
      rawStory = await workItems.getWorkItem(userStoryId);
    }
    console.log(`  ✅ "${rawStory.fields['System.Title']}" (${rawStory.fields['System.State']})`);
    console.log(`     Area: ${rawStory.fields['System.AreaPath']} | Iteration: ${rawStory.fields['System.IterationPath']}`);
  } catch (err) {
    console.error(`  ❌ Failed to fetch user story: ${err.message}`);
    process.exit(1);
  }

  // ═══════════════════════════════════════════════════════════
  // STEP 2: Normalize Story
  // ═══════════════════════════════════════════════════════════
  console.log('\nSTEP 2: Normalizing story...');

  let normalized;
  try {
    if (useRemoteAdoMcp) {
      normalized = workItems.normalizeStory(rawStory);
    } else {
      normalized = workItems.normalizeStory(rawStory);
    }
    console.log(`  ✅ ${normalized.acceptanceCriteria.length} acceptance criteria extracted`);
    normalized.acceptanceCriteria.forEach((ac, i) => {
      console.log(`     AC${i}: ${ac.substring(0, 100)}${ac.length > 100 ? '...' : ''}`);
    });

    ensureDir(resolve(ROOT, 'output'));
    writeFileSync(
      resolve(ROOT, 'output', `US${userStoryId}-normalized.json`),
      JSON.stringify(normalized, null, 2)
    );
  } catch (err) {
    console.error(`  ❌ Normalization failed: ${err.message}`);
    process.exit(1);
  }

  // ═══════════════════════════════════════════════════════════
  // STEP 3: Resolve Test Plan + Suite
  // ═══════════════════════════════════════════════════════════
  console.log('\nSTEP 3: Resolving test plan and suite...');

  let planId = inputPlanId;
  let suiteId = inputSuiteId;

  try {
    if (planId) {
      if (useRemoteAdoMcp) {
        console.log(`  ✅ Using provided test plan: #${planId} (remote mode skips local plan lookup)`);
      } else {
        const plan = await adoClient.get(`_apis/testplan/plans/${planId}`);
        console.log(`  ✅ Using existing test plan: #${planId} "${plan.name}"`);
      }
    } else {
      const planName = `${config.ado.project} — ${normalized.iterationPath.split('\\').pop()} Test Plan`;
      const plan = useRemoteAdoMcp
        ? await remoteAdo.ensureTestPlan(planName, normalized.areaPath, normalized.iterationPath)
        : await testPlans.ensureTestPlan(planName, normalized.areaPath, normalized.iterationPath);
      planId = plan.id;
      console.log(`  ✅ Test plan created: #${planId} "${plan.name}"`);
    }

    if (suiteId) {
      if (useRemoteAdoMcp) {
        console.log(`  ✅ Using provided test suite: #${suiteId} (remote mode skips local suite lookup)`);
      } else {
        const suites = await testPlans.listSuites(planId);
        const found = suites.find(s => s.id === suiteId);
        if (found) {
          console.log(`  ✅ Using existing test suite: #${suiteId} "${found.name}"`);
        } else {
          console.error(`  ❌ Suite #${suiteId} not found in plan #${planId}`);
          process.exit(1);
        }
      }
    } else {
      const suite = useRemoteAdoMcp
        ? await remoteAdo.createRequirementSuite(planId, userStoryId)
        : await testPlans.createRequirementSuite(planId, userStoryId);
      suiteId = suite.id;
      console.log(`  ✅ Requirement suite ready: #${suiteId} "${suite.name}"`);
    }
  } catch (err) {
    console.error(`  ❌ Test plan/suite resolution failed: ${err.message}`);
    process.exit(1);
  }

  // ═══════════════════════════════════════════════════════════
  // STEP 4: Check for existing test cases in the suite
  // ═══════════════════════════════════════════════════════════
  console.log('\nSTEP 4: Checking for existing test cases...');

  let existingTestCases = [];
  if (useRemoteAdoMcp) {
    console.log('  ⚠️ Remote mode: skipping existing-suite test case lookup (tool not available).');
    console.log('  ✅ Proceeding with generation.');
  }
  try {
    if (!useRemoteAdoMcp) {
      const testPoints = await testPlans.getTestPoints(planId, suiteId);
      existingTestCases = testPoints.filter(tp => tp.testCaseReference);
      if (existingTestCases.length > 0) {
        console.log(`  ✅ Found ${existingTestCases.length} existing test case(s) in suite #${suiteId}:`);
        for (const tp of existingTestCases) {
          const ref = tp.testCaseReference;
          console.log(`     - TC #${ref.id}: ${ref.name}`);
        }
        console.log(`\n  ⏭️  Skipping generation — test cases already exist for this user story.`);
        console.log(`     To regenerate, remove existing test cases from suite #${suiteId} first.`);

        printSummary(userStoryId, planId, suiteId, existingTestCases.map(tp => ({
          adoTestCaseId: tp.testCaseReference.id,
          title: tp.testCaseReference.name,
          existing: true,
        })));
        return;
      } else {
        console.log('  ✅ No existing test cases found — proceeding with generation.');
      }
    }
  } catch {
    if (!useRemoteAdoMcp) {
      console.log('  ✅ Suite is empty — proceeding with generation.');
    }
  }

  // ═══════════════════════════════════════════════════════════
  // STEP 5: Generate Test Cases via LLM
  // ═══════════════════════════════════════════════════════════
  console.log('\nSTEP 5: Generating test cases via LLM...');

  const d365Context = {
    appName: config.d365.appName || '',
    appId: config.d365.appId || '',
    envUrl: config.d365.envUrl || '',
  };

  if (config.d365.tenantId && config.d365.tenantId !== 'YOUR_TENANT_ID') {
    console.log('  Fetching D365 CE metadata...');
    try {
      const { D365Auth } = await import('../src/services/d365/auth.js');
      const { DataverseClient } = await import('../src/services/d365/client.js');
      const { MetadataService } = await import('../src/services/d365/metadata.js');
      const { FormsService } = await import('../src/services/d365/forms.js');

      const d365Auth = new D365Auth(config.d365);
      const dvClient = new DataverseClient(config.d365.envUrl, config.d365.apiVersion, d365Auth);
      const metadataService = new MetadataService(dvClient);

      const entityHints = detectEntityFromStory(normalized);
      if (entityHints.length > 0) {
        const primaryEntity = entityHints[0];
        d365Context.entityMetadata = await metadataService.getFieldSummary(primaryEntity);
        console.log(`  ✅ Entity metadata: ${d365Context.entityMetadata.length} fields for "${primaryEntity}"`);

        const formsService = new FormsService(dvClient);
        try {
          d365Context.formLayout = await formsService.getFormSummary(primaryEntity);
        } catch { /* skip */ }

        d365Context.businessRules = await metadataService.getBusinessRules(primaryEntity);
      }
    } catch (err) {
      console.log(`  ⚠️ D365 metadata unavailable: ${err.message}`);
    }
  } else {
    console.log('  ⚠️ D365 credentials not configured — generating from story text only.');
  }

  let testCases;
  try {
    const generator = new TestCaseGenerator();
    console.log(`  Calling ${config.llm.provider}...`);
    testCases = await generator.generate(normalized, d365Context);
    console.log(`\n  ✅ Generated ${testCases.length} test cases:`);
    testCases.forEach((tc, i) => {
      console.log(`     ${i + 1}. [${tc.externalKey}] ${tc.title}`);
      console.log(`        Priority: ${tc.priority} | Mode: ${tc.executionMode} | Steps: ${tc.steps.length}`);
    });

    writeFileSync(
      resolve(ROOT, 'output', `US${userStoryId}-test-cases.json`),
      JSON.stringify(testCases, null, 2)
    );
  } catch (err) {
    console.error(`  ❌ Test case generation failed: ${err.message}`);
    process.exit(1);
  }

  // ═══════════════════════════════════════════════════════════
  // STEP 6: Push Test Cases to ADO
  // ═══════════════════════════════════════════════════════════
  console.log('\nSTEP 6: Creating test cases in ADO and adding to suite...');

  const createdMapping = [];
  try {
    if (useRemoteAdoMcp) {
      const remoteAddResult = await remoteAdo.addTestCases(
        planId,
        suiteId,
        testCases,
        normalized.areaPath,
        normalized.iterationPath
      );
      const titleByKey = new Map(testCases.map(tc => [tc.externalKey, tc.title]));
      for (const item of (remoteAddResult.created || [])) {
        createdMapping.push({
          externalKey: item.externalKey,
          adoTestCaseId: item.adoTestCaseId,
          title: titleByKey.get(item.externalKey) || 'Test Case',
        });
        console.log(`  ✅ TC #${item.adoTestCaseId}: ${titleByKey.get(item.externalKey) || item.externalKey}`);
      }
      console.log(`\n  ✅ All ${createdMapping.length} test cases added to suite #${suiteId}`);
    } else {
      for (const tc of testCases) {
        const created = await workItems.createTestCase(tc, normalized.areaPath, normalized.iterationPath);
        createdMapping.push({ externalKey: tc.externalKey, adoTestCaseId: created.id, title: tc.title });
        console.log(`  ✅ TC #${created.id}: ${tc.title}`);
      }

      const tcIds = createdMapping.map(m => m.adoTestCaseId);
      await testPlans.addTestCasesToSuite(planId, suiteId, tcIds);
      console.log(`\n  ✅ All ${tcIds.length} test cases added to suite #${suiteId}`);
    }

    writeFileSync(
      resolve(ROOT, 'output', `US${userStoryId}-ado-mapping.json`),
      JSON.stringify({ userStoryId, planId, suiteId, testCases: createdMapping }, null, 2)
    );
  } catch (err) {
    console.error(`  ❌ Test case creation failed: ${err.message}`);
  }

  printSummary(userStoryId, planId, suiteId, createdMapping);
}

// ─── Helpers ───

function printSummary(storyId, planId, suiteId, mapping) {
  console.log('\n' + '═'.repeat(60));
  console.log('PIPELINE SUMMARY');
  console.log('═'.repeat(60));
  console.log(`User Story:      #${storyId}`);
  console.log(`Test Plan:       #${planId}`);
  console.log(`Test Suite:      #${suiteId}`);
  console.log(`Test Cases:      ${mapping.length}`);
  mapping.forEach(m => {
    const flag = m.existing ? ' (existing)' : ' (new)';
    console.log(`  - TC #${m.adoTestCaseId}: ${m.title}${flag}`);
  });
  console.log('\nOutput files:');
  console.log(`  output/US${storyId}-normalized.json`);
  console.log(`  output/US${storyId}-test-cases.json`);
  console.log(`  output/US${storyId}-ado-mapping.json`);
  console.log('');
}

function detectEntityFromStory(normalized) {
  const text = `${normalized.title} ${normalized.description} ${normalized.acceptanceCriteria.join(' ')}`.toLowerCase();
  const commonEntities = [
    'account', 'contact', 'lead', 'opportunity', 'incident', 'case',
    'appointment', 'task', 'email', 'phonecall', 'note',
    'invoice', 'quote', 'salesorder', 'product',
    'systemuser', 'team', 'queue',
  ];
  return commonEntities.filter(e => text.includes(e));
}

function ensureDir(dir) {
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
}

async function createRemoteAdoClient(remoteUrl, config) {
  const endpoint = normalizeRemoteMcpUrl(remoteUrl);
  const client = new Client({ name: 'pipeline-runner', version: '1.0.0' });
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

  async function readUserStory(workItemId) {
    return callTool('wit_work_item', {
      action: 'get',
      project,
      id: workItemId,
      expand: 'All',
    });
  }

  async function ensureTestPlan(planName, areaPath, iterationPath) {
    const plan = await callTool('testplan_test_plan_write', {
      action: 'create',
      project,
      name: planName,
      areaPath,
      iteration: iterationPath,
      description: `Auto-created by AI Enabled Test Automation Framework for project ${project}`,
    });

    return { id: Number(plan.id), name: plan.name || planName };
  }

  async function createRequirementSuite(planId, requirementId) {
    const suitesResult = await callTool('testplan', {
      action: 'list_suites',
      project,
      planId,
    });

    const suites = suitesResult?.items || suitesResult?.value || [];
    const rootSuite = suites.find((s) => !s.parentSuite?.id) || suites[0];
    if (!rootSuite?.id) {
      throw new Error(`Could not resolve root suite for plan ${planId}`);
    }

    const suiteName = `US${requirementId} - Requirement Suite`;
    const suite = await callTool('testplan_test_suite_write', {
      action: 'create',
      project,
      planId,
      parentSuiteId: rootSuite.id,
      name: suiteName,
    });

    return { id: Number(suite.id), name: suite.name || suiteName };
  }

  async function addTestCases(planId, suiteId, testCaseDesigns, areaPath, iterationPath) {
    const created = [];

    for (const design of testCaseDesigns) {
      const tc = await callTool('testplan_test_case_write', {
        action: 'create',
        project,
        title: design.title,
        steps: toAdoStepString(design.steps),
        priority: mapPriorityForRemoteCreate(design.priority),
        areaPath,
        iterationPath,
        testsWorkItemId: design.traceability?.storyId || null,
      });

      created.push({
        externalKey: design.externalKey,
        adoTestCaseId: Number(tc.id),
      });
    }

    if (created.length > 0) {
      await callTool('testplan_test_suite_write', {
        action: 'add_test_cases',
        project,
        planId,
        parentSuiteId: suiteId,
        testCaseIds: created.map((c) => c.adoTestCaseId).join(','),
      });
    }

    return { created, addedToSuite: suiteId };
  }

  return {
    readUserStory,
    ensureTestPlan,
    createRequirementSuite,
    addTestCases,
  };
}

function toAdoStepString(steps = []) {
  return steps
    .map((step, index) => `${index + 1}. ${sanitizeStepPart(step.action)}|${sanitizeStepPart(step.expected)}`)
    .join('\n');
}

function sanitizeStepPart(value) {
  return String(value || '').replace(/\|/g, '/').trim();
}

function mapPriorityForRemoteCreate(priority) {
  const p = String(priority || '').toUpperCase();
  if (p === 'P1') return 1;
  if (p === 'P2') return 2;
  if (p === 'P3') return 3;
  if (p === 'P4') return 4;
  const n = Number(priority);
  if (Number.isInteger(n) && n >= 1 && n <= 4) return n;
  return 2;
}

// ─── Entry Point ───
runPipeline().catch(err => {
  console.error('\n💥 Pipeline failed:', err.message);
  process.exit(1);
});
