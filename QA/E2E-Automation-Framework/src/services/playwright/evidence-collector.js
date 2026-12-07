import { readdirSync, existsSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { getLogger } from '../../utils/logger.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const log = getLogger('evidence-collector');

const PLAYWRIGHT_TESTS_DIR = resolve(__dirname, '..', '..', '..', 'playwright-tests');

/**
 * Collects Playwright test evidence (screenshots, traces, logs)
 * and packages them into an ExecutionResult.evidence object.
 */
export class EvidenceCollector {
  constructor(testsDir) {
    this.testsDir = testsDir || PLAYWRIGHT_TESTS_DIR;
    this.resultsDir = resolve(this.testsDir, 'test-results');
  }

  /**
   * Collect evidence from the latest Playwright test run.
   * @param {string} scriptId - Spec file name to match against results
   * @param {object} rawResult - { exitCode, stdout, stderr, durationMs }
   * @returns {object} ExecutionResult-compatible object
   */
  collect(scriptId, rawResult) {
    const evidence = {
      screenshots: [],
      trace: [],
      log: rawResult.stderr || rawResult.stdout || '',
    };

    // Scan test-results directory for artifacts
    if (existsSync(this.resultsDir)) {
      const dirs = readdirSync(this.resultsDir, { withFileTypes: true })
        .filter(d => d.isDirectory())
        .map(d => d.name);

      // Find directories matching the script
      const baseName = scriptId.replace('.spec.js', '').replace('.spec.ts', '');
      const matchingDirs = dirs.filter(d => d.includes(baseName));

      for (const dir of matchingDirs) {
        const dirPath = resolve(this.resultsDir, dir);
        const files = readdirSync(dirPath);

        for (const file of files) {
          const filePath = resolve(dirPath, file);
          if (file.endsWith('.png') || file.endsWith('.jpg')) {
            evidence.screenshots.push(filePath);
          } else if (file.endsWith('.zip') && file.includes('trace')) {
            evidence.trace.push(filePath);
          }
        }
      }
    }

    // Determine status from exit code and parsed results
    let status = rawResult.exitCode === 0 ? 'Passed' : 'Failed';
    let comment = '';

    // Try to parse JSON reporter output for detailed results
    if (rawResult.stdout) {
      try {
        const parsed = JSON.parse(rawResult.stdout);
        const stats = parsed.stats || {};
        const passed = stats.expected || 0;
        const failed = stats.unexpected || 0;
        comment = `Steps Passed: ${passed}, Failed: ${failed}, Duration: ${(rawResult.durationMs / 1000).toFixed(1)}s`;
      } catch {
        comment = rawResult.exitCode === 0
          ? `Test passed in ${(rawResult.durationMs / 1000).toFixed(1)}s`
          : `Test failed — ${rawResult.stderr?.substring(0, 500) || 'Unknown error'}`;
      }
    }

    log.info({
      scriptId,
      status,
      screenshots: evidence.screenshots.length,
      traces: evidence.trace.length,
    }, 'Evidence collected');

    return {
      status,
      durationMs: rawResult.durationMs,
      evidence,
      comment,
    };
  }
}
