import { spawn } from 'child_process';
import { createRequire } from 'module';
import { resolve, relative, dirname } from 'path';
import { fileURLToPath } from 'url';
import { getLogger } from '../../utils/logger.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const log = getLogger('playwright-executor');

const PLAYWRIGHT_TESTS_DIR = resolve(__dirname, '..', '..', '..', 'playwright-tests');
const PLAYWRIGHT_CLI = require.resolve('@playwright/test/cli');
const PLAYWRIGHT_PROJECTS = new Map([
  ['chromium', 'chromium'],
  ['edge', 'Microsoft Edge'],
  ['microsoft edge', 'Microsoft Edge'],
]);

/**
 * Playwright test executor — runs tests via CLI and captures results.
 */
export class PlaywrightExecutor {
  constructor(config = {}) {
    this.testsDir = config.testsDir || PLAYWRIGHT_TESTS_DIR;
    const requestedBrowser = config.browser || 'chromium';
    this.browser = PLAYWRIGHT_PROJECTS.get(requestedBrowser.trim().toLowerCase()) || requestedBrowser;
    this.headless = config.headless !== false;
  }

  /**
   * Execute a Playwright test spec.
   * @param {string} scriptId - Spec file name (e.g. 'customer_form_validation.spec.js')
   * @param {object} opts - { env, timeout, retries }
   * @returns {Promise<{ exitCode: number, stdout: string, stderr: string, durationMs: number }>}
   */
  async execute(scriptId, opts = {}) {
    const specPath = resolve(this.testsDir, 'specs', scriptId);
    const testPath = relative(resolve(this.testsDir, 'specs'), specPath);
    const startTime = Date.now();

    log.info({ scriptId, browser: this.browser }, 'Executing Playwright test');

    const args = [
      PLAYWRIGHT_CLI, 'test', testPath,
      `--config=${resolve(this.testsDir, 'playwright.config.js')}`,
      '--reporter=json',
      `--project=${this.browser}`,
    ];

    if (opts.retries) args.push(`--retries=${opts.retries}`);
    if (opts.timeout) args.push(`--timeout=${opts.timeout}`);

    const env = {
      ...process.env,
      ...(opts.env || {}),
    };

    // Only set PLAYWRIGHT_BROWSERS_PATH if explicitly provided
    if (process.env.PLAYWRIGHT_BROWSERS_PATH) {
      env.PLAYWRIGHT_BROWSERS_PATH = process.env.PLAYWRIGHT_BROWSERS_PATH;
    }

    // Explicitly set PLAYWRIGHT_HEADLESS based on headless flag
    env.PLAYWRIGHT_HEADLESS = this.headless ? 'true' : 'false';

    return new Promise((resolvePromise) => {
      let stdout = '';
      let stderr = '';

      const proc = spawn(process.execPath, args, {
        cwd: this.testsDir,
        env,
      });

      proc.stdout.on('data', (data) => {
        stdout += data.toString();
      });

      proc.stderr.on('data', (data) => {
        stderr += data.toString();
      });

      proc.on('close', (code) => {
        const durationMs = Date.now() - startTime;
        log.info({ scriptId, exitCode: code, durationMs }, 'Playwright test completed');
        resolvePromise({ exitCode: code, stdout, stderr, durationMs });
      });

      proc.on('error', (err) => {
        const durationMs = Date.now() - startTime;
        log.error({ scriptId, error: err.message }, 'Playwright execution error');
        resolvePromise({ exitCode: 1, stdout, stderr: err.message, durationMs });
      });
    });
  }

  /**
   * Parse Playwright JSON reporter output into structured results.
   */
  parseResults(jsonOutput) {
    try {
      const report = JSON.parse(jsonOutput);
      const suites = report.suites || [];
      const results = [];

      for (const suite of suites) {
        for (const spec of (suite.specs || [])) {
          for (const test of (spec.tests || [])) {
            const lastResult = test.results?.[test.results.length - 1];
            results.push({
              title: spec.title,
              status: lastResult?.status === 'passed' ? 'Passed' :
                      lastResult?.status === 'failed' ? 'Failed' : 'Blocked',
              durationMs: lastResult?.duration || 0,
              error: lastResult?.error?.message || null,
              attachments: (lastResult?.attachments || []).map(a => ({
                name: a.name,
                path: a.path,
                contentType: a.contentType,
              })),
            });
          }
        }
      }
      return results;
    } catch {
      return [];
    }
  }
}
