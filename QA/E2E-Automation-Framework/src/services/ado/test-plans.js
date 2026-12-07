import { getLogger } from '../../utils/logger.js';

const log = getLogger('ado-test-plans');

/**
 * ADO Test Plans service — manage test plans, suites, and test case assignments.
 * Uses the Azure DevOps Test Plan REST API v7.1.
 */
export class TestPlansService {
  /** @param {import('./client.js').AdoClient} client */
  constructor(client) {
    this.client = client;
  }

  /**
   * Ensure a test plan exists. Creates one if not found by name.
   * @param {string} planName - Name of the test plan
   * @param {string} areaPath - Area path for the plan
   * @param {string} iterationPath - Iteration path for the plan
   * @returns {Promise<{ id: number, name: string }>}
   */
  async ensureTestPlan(planName, areaPath, iterationPath) {
    // Search for existing plan by name
    const existing = await this.client.get('_apis/testplan/plans');
    const plans = (existing && existing.value) || [];
    const found = plans.find(p => p.name === planName);

    if (found) {
      log.info({ planId: found.id, planName }, 'Test plan already exists');
      return { id: found.id, name: found.name };
    }

    // Create new plan
    const body = {
      name: planName,
      area: { name: areaPath },
      iteration: iterationPath,
    };

    const created = await this.client.post('_apis/testplan/plans', body);
    log.info({ planId: created.id, planName }, 'Test plan created');
    return { id: created.id, name: created.name };
  }

  /**
   * Create a requirement-based test suite linked to a user story.
   * If a suite for this requirement already exists under the plan, returns it.
   * @param {number} planId - Test plan ID
   * @param {number} requirementId - User story work item ID
   * @returns {Promise<{ id: number, name: string }>}
   */
  async createRequirementSuite(planId, requirementId) {
    // Get root suite ID (every plan has a root suite)
    const plan = await this.client.get(`_apis/testplan/plans/${planId}`);
    const rootSuiteId = plan.rootSuite.id;

    // Check if requirement suite already exists
    const existingSuites = await this.client.get(
      `_apis/testplan/Plans/${planId}/suites`
    );
    const suites = (existingSuites && existingSuites.value) || [];
    const existing = suites.find(
      s => s.suiteType === 'requirementTestSuite' &&
           s.requirementId === requirementId
    );

    if (existing) {
      log.info({ suiteId: existing.id, requirementId }, 'Requirement suite already exists');
      return { id: existing.id, name: existing.name };
    }

    // Create requirement-based suite
    const body = {
      suiteType: 'requirementTestSuite',
      name: `US${requirementId} — Requirement Suite`,
      requirementId: requirementId,
      parentSuite: { id: rootSuiteId },
    };

    const created = await this.client.post(
      `_apis/testplan/Plans/${planId}/suites`,
      body
    );

    log.info({ suiteId: created.id, requirementId }, 'Requirement suite created');
    return { id: created.id, name: created.name };
  }

  /**
   * Add test cases to a test suite.
   * @param {number} planId - Test plan ID
   * @param {number} suiteId - Test suite ID
   * @param {number[]} testCaseIds - Array of test case work item IDs
   * @returns {Promise<object[]>} Added test case references
   */
  async addTestCasesToSuite(planId, suiteId, testCaseIds) {
    const results = [];
    for (const tcId of testCaseIds) {
      try {
        const body = [{ pointAssignments: [], workItem: { id: tcId } }];
        const result = await this.client.post(
          `_apis/testplan/Plans/${planId}/Suites/${suiteId}/TestCase`,
          body
        );
        results.push(result);
        log.info({ planId, suiteId, testCaseId: tcId }, 'Test case added to suite');
      } catch (err) {
        // If already exists, log warning and continue
        if (err.status === 409) {
          log.warn({ testCaseId: tcId }, 'Test case already exists in suite');
          results.push({ id: tcId, alreadyExists: true });
        } else {
          throw err;
        }
      }
    }
    return results;
  }

  /**
   * Get test points for a suite (needed to create test runs).
   * @param {number} planId
   * @param {number} suiteId
   * @returns {Promise<object[]>} Test points
   */
  async getTestPoints(planId, suiteId) {
    const data = await this.client.get(
      `_apis/testplan/Plans/${planId}/Suites/${suiteId}/TestPoint`
    );
    return (data && data.value) || [];
  }

  /**
   * List all suites in a plan.
   */
  async listSuites(planId) {
    const data = await this.client.get(`_apis/testplan/Plans/${planId}/suites`);
    return (data && data.value) || [];
  }
}
