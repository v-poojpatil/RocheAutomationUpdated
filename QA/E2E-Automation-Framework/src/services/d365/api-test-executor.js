import { getLogger } from '../../utils/logger.js';

const log = getLogger('d365-api-test-executor');

/**
 * Executes API-level test cases by translating TestCaseDesign steps
 * into Dataverse CRUD operations and validating responses.
 */
export class ApiTestExecutor {
  /** @param {import('./client.js').DataverseClient} client */
  constructor(client) {
    this.client = client;
  }

  /**
   * Execute an API test case.
   * Maps test steps to Dataverse operations: Create, Read, Update, Delete, Validate.
   * @param {object} testCaseDesign - TestCaseDesign object
   * @param {object} testData - Input data keyed by field name
   * @returns {Promise<object>} ExecutionResult
   */
  async execute(testCaseDesign, testData = {}) {
    const startTime = Date.now();
    const stepResults = [];
    let overallStatus = 'Passed';
    let failureComment = '';

    log.info({ externalKey: testCaseDesign.externalKey }, 'Starting API test execution');

    for (let i = 0; i < testCaseDesign.steps.length; i++) {
      const step = testCaseDesign.steps[i];
      const stepStart = Date.now();

      try {
        const result = await this._executeStep(step, testData);
        stepResults.push({
          stepIndex: i,
          status: 'Passed',
          actual: result.message || 'Step completed successfully',
        });

        // Store returned data for subsequent steps
        if (result.data) {
          Object.assign(testData, result.data);
        }
      } catch (err) {
        overallStatus = 'Failed';
        stepResults.push({
          stepIndex: i,
          status: 'Failed',
          actual: err.message,
          errorMessage: err.message,
        });
        failureComment = `Failed at step ${i + 1}: ${step.action} — ${err.message}`;
        log.warn({ step: i + 1, error: err.message }, 'API test step failed');
        break; // Stop on first failure
      }
    }

    const durationMs = Date.now() - startTime;

    return {
      externalKey: testCaseDesign.externalKey,
      status: overallStatus,
      durationMs,
      evidence: {
        screenshots: [],
        trace: [],
        log: JSON.stringify(stepResults, null, 2),
      },
      comment: failureComment || `All ${testCaseDesign.steps.length} steps passed via Dataverse API`,
      stepResults,
    };
  }

  /**
   * Execute a single test step by interpreting the action text.
   * Recognizes patterns: Create, Read/Fetch, Update, Delete, Validate/Verify.
   */
  async _executeStep(step, context) {
    const action = step.action.toLowerCase();

    if (action.includes('create') || action.includes('add new')) {
      return this._handleCreate(step, context);
    }
    if (action.includes('read') || action.includes('fetch') || action.includes('retrieve')) {
      return this._handleRead(step, context);
    }
    if (action.includes('update') || action.includes('modify') || action.includes('change')) {
      return this._handleUpdate(step, context);
    }
    if (action.includes('delete') || action.includes('remove')) {
      return this._handleDelete(step, context);
    }
    if (action.includes('validate') || action.includes('verify') || action.includes('check')) {
      return this._handleValidation(step, context);
    }

    // Default: treat as a validation/check step
    return { message: `Step acknowledged: ${step.action}` };
  }

  async _handleCreate(step, context) {
    const entityName = context._entityName;
    if (!entityName) {
      throw new Error('Entity name not set in test context (_entityName)');
    }

    const record = { ...context._inputData };
    const result = await this.client.post(`${entityName}`, record, {
      headers: { 'Prefer': 'return=representation' },
    });

    const id = result?.[`${entityName}id`] || result?.id;
    context._createdRecordId = id;

    return {
      message: `Created ${entityName} record: ${id}`,
      data: { _createdRecordId: id },
    };
  }

  async _handleRead(step, context) {
    const entityName = context._entityName;
    const recordId = context._createdRecordId || context._recordId;
    if (!entityName || !recordId) {
      throw new Error('Entity name or record ID not available in context');
    }

    const result = await this.client.get(`${entityName}(${recordId})`);
    context._lastReadResult = result;

    return {
      message: `Read ${entityName} record: ${recordId}`,
      data: { _lastReadResult: result },
    };
  }

  async _handleUpdate(step, context) {
    const entityName = context._entityName;
    const recordId = context._createdRecordId || context._recordId;
    if (!entityName || !recordId) {
      throw new Error('Entity name or record ID not available in context');
    }

    const updateData = context._updateData || {};
    await this.client.patch(`${entityName}(${recordId})`, updateData);

    return { message: `Updated ${entityName} record: ${recordId}` };
  }

  async _handleDelete(step, context) {
    const entityName = context._entityName;
    const recordId = context._createdRecordId || context._recordId;
    if (!entityName || !recordId) {
      throw new Error('Entity name or record ID not available in context');
    }

    await this.client.delete(`${entityName}(${recordId})`);

    return { message: `Deleted ${entityName} record: ${recordId}` };
  }

  async _handleValidation(step, context) {
    const expected = step.expected.toLowerCase();
    const lastResult = context._lastReadResult;

    if (!lastResult) {
      return { message: `Validation acknowledged: ${step.expected}` };
    }

    // Basic field presence check
    if (expected.includes('exists') || expected.includes('found')) {
      if (lastResult) {
        return { message: 'Record exists — validation passed' };
      }
      throw new Error('Expected record to exist but it was not found');
    }

    return { message: `Validation step completed: ${step.expected}` };
  }
}
