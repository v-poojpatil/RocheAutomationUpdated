import { readFileSync } from 'fs';
import { getLogger } from '../../utils/logger.js';

const log = getLogger('ado-test-results');

/**
 * ADO Test Results service — manage test runs, results, attachments.
 * Uses Azure DevOps Test REST API v7.1.
 */
export class TestResultsService {
  /** @param {import('./client.js').AdoClient} client */
  constructor(client) {
    this.client = client;
  }

  /**
   * Create a test run for the given test points.
   * @param {string} runName - Name of the test run
   * @param {number} planId - Test plan ID
   * @param {number[]} testPointIds - Test point IDs to include
   * @returns {Promise<{ id: number, name: string }>}
   */
  async createTestRun(runName, planId, testPointIds) {
    const body = {
      name: runName,
      plan: { id: planId },
      pointIds: testPointIds,
      automated: true,
    };

    const result = await this.client.post('_apis/test/runs', body);
    log.info({ runId: result.id, runName, pointCount: testPointIds.length }, 'Test run created');
    return { id: result.id, name: result.name };
  }

  /**
   * Update test results for a run.
   * @param {number} runId - Test run ID
   * @param {object[]} results - Array of result updates
   *   Each: { testCaseId, outcome ('Passed'|'Failed'|'Blocked'), comment, durationInMs }
   */
  async updateTestResults(runId, results) {
    // First get existing results to find result IDs
    const existingData = await this.client.get(`_apis/test/runs/${runId}/results`);
    const existingResults = (existingData && existingData.value) || [];

    const updates = results.map(r => {
      const existing = existingResults.find(
        er => er.testCase && er.testCase.id === String(r.testCaseId)
      );
      return {
        id: existing ? existing.id : undefined,
        testCase: { id: String(r.testCaseId) },
        outcome: r.outcome,
        comment: r.comment || '',
        durationInMs: r.durationInMs || 0,
        state: 'Completed',
      };
    });

    const updated = await this.client.patch(
      `_apis/test/runs/${runId}/results`,
      updates
    );

    log.info({ runId, count: updates.length }, 'Test results updated');
    return updated;
  }

  /**
   * Complete a test run.
   */
  async completeTestRun(runId) {
    const result = await this.client.patch(
      `_apis/test/runs/${runId}`,
      { state: 'Completed' }
    );
    log.info({ runId }, 'Test run completed');
    return result;
  }

  /**
   * Add a file attachment to a test result.
   * @param {number} runId
   * @param {number} resultId
   * @param {string} filePath - Local file path
   * @param {string} fileName - Display name for the attachment
   */
  async addAttachment(runId, resultId, filePath, fileName) {
    const fileContent = readFileSync(filePath);
    const base64 = fileContent.toString('base64');

    const body = {
      stream: base64,
      fileName: fileName,
      comment: `Automated test evidence: ${fileName}`,
      attachmentType: 'GeneralAttachment',
    };

    const result = await this.client.post(
      `_apis/test/Runs/${runId}/Results/${resultId}/attachments`,
      body
    );

    log.info({ runId, resultId, fileName }, 'Attachment added to test result');
    return result;
  }

  /**
   * Upload all evidence from an ExecutionResult to ADO.
   * @param {number} runId
   * @param {number} resultId
   * @param {object} evidence - { screenshots: string[], trace: string[], log: string }
   */
  async uploadEvidence(runId, resultId, evidence) {
    if (!evidence) return;

    const uploads = [];

    // Upload screenshots
    if (evidence.screenshots) {
      for (let i = 0; i < evidence.screenshots.length; i++) {
        const filePath = evidence.screenshots[i];
        uploads.push(
          this.addAttachment(runId, resultId, filePath, `screenshot_${i + 1}.png`)
        );
      }
    }

    // Upload traces
    if (evidence.trace) {
      for (let i = 0; i < evidence.trace.length; i++) {
        const filePath = evidence.trace[i];
        uploads.push(
          this.addAttachment(runId, resultId, filePath, `trace_${i + 1}.zip`)
        );
      }
    }

    await Promise.all(uploads);
    log.info({ runId, resultId, screenshotCount: evidence.screenshots?.length || 0 },
      'Evidence uploaded');
  }

  /**
   * Build a structured comment from an ExecutionResult for ADO.
   */
  buildResultComment(executionResult) {
    const lines = [
      `**Execution Summary**`,
      `- **Status**: ${executionResult.status}`,
      `- **Duration**: ${(executionResult.durationMs / 1000).toFixed(1)}s`,
    ];

    if (executionResult.stepResults) {
      const passed = executionResult.stepResults.filter(s => s.status === 'Passed').length;
      const total = executionResult.stepResults.length;
      lines.push(`- **Steps Passed**: ${passed}/${total}`);

      const failed = executionResult.stepResults.find(s => s.status === 'Failed');
      if (failed) {
        lines.push(`- **Failure Point**: Step ${failed.stepIndex + 1}`);
        if (failed.errorMessage) {
          lines.push(`- **Error**: ${failed.errorMessage}`);
        }
      }
    }

    if (executionResult.evidence) {
      lines.push('');
      lines.push('**Artifacts**:');
      if (executionResult.evidence.screenshots?.length) {
        lines.push(`- ${executionResult.evidence.screenshots.length} screenshot(s) attached`);
      }
      if (executionResult.evidence.trace?.length) {
        lines.push(`- ${executionResult.evidence.trace.length} trace file(s) attached`);
      }
    }

    if (executionResult.comment) {
      lines.push('');
      lines.push(`**Details**: ${executionResult.comment}`);
    }

    return lines.join('\n');
  }
}
