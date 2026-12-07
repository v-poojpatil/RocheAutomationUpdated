import { readdirSync, existsSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SPECS_DIR = resolve(__dirname, '..', '..', '..', 'playwright-tests', 'specs');

/**
 * Playwright MCP Server — Tool definitions.
 * 3 tools: scaffoldSpec, execute, listSpecs
 */
export function registerPlaywrightTools(server, { scaffolder, executor, evidenceCollector }) {

  // ──────────────────────────────────────────────
  // Tool 1: scaffoldSpec
  // ──────────────────────────────────────────────
  server.tool(
    'scaffoldSpec',
    'Generate a Playwright test spec (.spec.js) from a TestCaseDesign. Creates a D365 CE-specific test file with login, navigation, and step scaffolding. Skips if file already exists.',
    {
      type: 'object',
      properties: {
        testCaseDesign: {
          type: 'object',
          description: 'TestCaseDesign object with steps, title, externalKey, etc.',
        },
      },
      required: ['testCaseDesign'],
    },
    async ({ testCaseDesign }) => {
      const result = scaffolder.scaffold(testCaseDesign);
      return {
        content: [{ type: 'text', text: JSON.stringify(result) }],
      };
    }
  );

  // ──────────────────────────────────────────────
  // Tool 2: execute
  // ──────────────────────────────────────────────
  server.tool(
    'execute',
    'Execute a Playwright test spec and return the ExecutionResult with status, duration, evidence (screenshots, traces), and structured comment.',
    {
      type: 'object',
      properties: {
        scriptId: {
          type: 'string',
          description: 'Spec file name (e.g. customer_form_validation.spec.js)',
        },
        externalKey: {
          type: 'string',
          description: 'TestCaseDesign externalKey for result correlation',
        },
        env: {
          type: 'object',
          description: 'Additional environment variables for the test run',
        },
        retries: {
          type: 'number',
          description: 'Number of retries (default 0)',
        },
      },
      required: ['scriptId', 'externalKey'],
    },
    async ({ scriptId, externalKey, env, retries }) => {
      // Execute the test
      const rawResult = await executor.execute(scriptId, { env, retries });

      // Collect evidence
      const collected = evidenceCollector.collect(scriptId, rawResult);

      // Build ExecutionResult
      const executionResult = {
        externalKey,
        status: collected.status,
        durationMs: collected.durationMs,
        evidence: collected.evidence,
        comment: collected.comment,
      };

      return {
        content: [{ type: 'text', text: JSON.stringify(executionResult, null, 2) }],
      };
    }
  );

  // ──────────────────────────────────────────────
  // Tool 3: listSpecs
  // ──────────────────────────────────────────────
  server.tool(
    'listSpecs',
    'List all available Playwright spec files in the specs directory.',
    {
      type: 'object',
      properties: {},
    },
    async () => {
      let specs = [];
      if (existsSync(SPECS_DIR)) {
        specs = readdirSync(SPECS_DIR)
          .filter(f => f.endsWith('.spec.js') || f.endsWith('.spec.ts'))
          .map(f => ({ name: f, path: resolve(SPECS_DIR, f) }));
      }
      return {
        content: [{ type: 'text', text: JSON.stringify({ specs, count: specs.length }) }],
      };
    }
  );
}
