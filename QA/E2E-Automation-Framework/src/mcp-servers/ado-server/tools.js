/**
 * ADO MCP Server — Tool definitions.
 * 7 tools: readUserStory, normalizeStory, ensureTestPlan,
 * createRequirementSuite, addTestCases, updateTestResult, addTestCaseComment
 */

export function registerAdoTools(server, { workItemsService, testPlansService, testResultsService }) {

  // ──────────────────────────────────────────────
  // Tool 1: readUserStory
  // ──────────────────────────────────────────────
  server.tool(
    'readUserStory',
    'Fetch a user story from Azure DevOps by ID. Returns raw work item JSON with description, acceptance criteria, relations (FDD/TDD links), area path, and iteration path.',
    {
      type: 'object',
      properties: {
        workItemId: { type: 'number', description: 'ADO Work Item ID' },
      },
      required: ['workItemId'],
    },
    async ({ workItemId }) => {
      const raw = await workItemsService.getWorkItem(workItemId);
      return {
        content: [{ type: 'text', text: JSON.stringify(raw, null, 2) }],
      };
    }
  );

  // ──────────────────────────────────────────────
  // Tool 2: normalizeStory
  // ──────────────────────────────────────────────
  server.tool(
    'normalizeStory',
    'Normalize a raw ADO user story into a NormalizedStorySpec. Converts HTML to clean text, extracts acceptance criteria, FDD/TDD links, tags, area path, iteration path.',
    {
      type: 'object',
      properties: {
        rawWorkItem: {
          type: 'object',
          description: 'Raw ADO work item JSON (from readUserStory)',
        },
      },
      required: ['rawWorkItem'],
    },
    async ({ rawWorkItem }) => {
      const normalized = workItemsService.normalizeStory(rawWorkItem);
      return {
        content: [{ type: 'text', text: JSON.stringify(normalized, null, 2) }],
      };
    }
  );

  // ──────────────────────────────────────────────
  // Tool 3: ensureTestPlan
  // ──────────────────────────────────────────────
  server.tool(
    'ensureTestPlan',
    'Ensure a test plan exists in ADO. If a plan with the given name exists, returns it. Otherwise creates a new one.',
    {
      type: 'object',
      properties: {
        planName: { type: 'string', description: 'Test plan name' },
        areaPath: { type: 'string', description: 'Area path for the plan' },
        iterationPath: { type: 'string', description: 'Iteration path for the plan' },
      },
      required: ['planName', 'areaPath', 'iterationPath'],
    },
    async ({ planName, areaPath, iterationPath }) => {
      const plan = await testPlansService.ensureTestPlan(planName, areaPath, iterationPath);
      return {
        content: [{ type: 'text', text: JSON.stringify(plan) }],
      };
    }
  );

  // ──────────────────────────────────────────────
  // Tool 4: createRequirementSuite
  // ──────────────────────────────────────────────
  server.tool(
    'createRequirementSuite',
    'Create a requirement-based test suite linked to a user story. If one already exists for this requirement under the plan, returns it.',
    {
      type: 'object',
      properties: {
        planId: { type: 'number', description: 'Test plan ID' },
        requirementId: { type: 'number', description: 'User story work item ID' },
      },
      required: ['planId', 'requirementId'],
    },
    async ({ planId, requirementId }) => {
      const suite = await testPlansService.createRequirementSuite(planId, requirementId);
      return {
        content: [{ type: 'text', text: JSON.stringify(suite) }],
      };
    }
  );

  // ──────────────────────────────────────────────
  // Tool 5: addTestCases
  // ──────────────────────────────────────────────
  server.tool(
    'addTestCases',
    'Create test case work items in ADO from TestCaseDesign[] and add them to a test suite. Area path and iteration path are inherited from the user story.',
    {
      type: 'object',
      properties: {
        planId: { type: 'number', description: 'Test plan ID' },
        suiteId: { type: 'number', description: 'Test suite ID' },
        testCaseDesigns: {
          type: 'array',
          items: { type: 'object' },
          description: 'Array of TestCaseDesign objects',
        },
        areaPath: { type: 'string', description: 'Area path (from user story)' },
        iterationPath: { type: 'string', description: 'Iteration path (from user story)' },
      },
      required: ['planId', 'suiteId', 'testCaseDesigns', 'areaPath', 'iterationPath'],
    },
    async ({ planId, suiteId, testCaseDesigns, areaPath, iterationPath }) => {
      const createdIds = [];
      for (const design of testCaseDesigns) {
        const tc = await workItemsService.createTestCase(design, areaPath, iterationPath);
        createdIds.push({ externalKey: design.externalKey, adoTestCaseId: tc.id });
      }

      // Add all test cases to the suite
      const testCaseIds = createdIds.map(c => c.adoTestCaseId);
      await testPlansService.addTestCasesToSuite(planId, suiteId, testCaseIds);

      return {
        content: [{
          type: 'text',
          text: JSON.stringify({ created: createdIds, addedToSuite: suiteId }),
        }],
      };
    }
  );

  // ──────────────────────────────────────────────
  // Tool 6: updateTestResult
  // ──────────────────────────────────────────────
  server.tool(
    'updateTestResult',
    'Create a test run for a test case in a suite and update its result (Pass/Fail). Uploads evidence (screenshots, traces) as attachments.',
    {
      type: 'object',
      properties: {
        planId: { type: 'number', description: 'Test plan ID' },
        suiteId: { type: 'number', description: 'Test suite ID' },
        testCaseId: { type: 'number', description: 'Test case work item ID' },
        executionResult: {
          type: 'object',
          description: 'ExecutionResult object with status, duration, evidence, comment',
        },
      },
      required: ['planId', 'suiteId', 'testCaseId', 'executionResult'],
    },
    async ({ planId, suiteId, testCaseId, executionResult }) => {
      // Get test points for the suite
      const points = await testPlansService.getTestPoints(planId, suiteId);
      // Coerce both sides to string for comparison (ADO API returns IDs as strings)
      const point = points.find(p => p.testCaseReference && String(p.testCaseReference.id) === String(testCaseId));

      if (!point) {
        return {
          content: [{ type: 'text', text: JSON.stringify({ error: `No test point found for test case ${testCaseId} in suite ${suiteId}` }) }],
          isError: true,
        };
      }

      // Create a test run
      const runName = `Run-${executionResult.externalKey}-${Date.now()}`;
      const run = await testResultsService.createTestRun(runName, planId, [point.id]);

      // Update result
      await testResultsService.updateTestResults(run.id, [{
        testCaseId,
        outcome: executionResult.status,
        comment: testResultsService.buildResultComment(executionResult),
        durationInMs: executionResult.durationMs,
      }]);

      // Upload evidence
      if (executionResult.evidence) {
        const resultsData = await testResultsService.client
          ? await testResultsService.client.get(`_apis/test/runs/${run.id}/results`)
          : null;
        const resultId = resultsData?.value?.[0]?.id;
        if (resultId) {
          await testResultsService.uploadEvidence(run.id, resultId, executionResult.evidence);
        }
      }

      // Complete the run
      await testResultsService.completeTestRun(run.id);

      return {
        content: [{
          type: 'text',
          text: JSON.stringify({ runId: run.id, status: executionResult.status, testCaseId }),
        }],
      };
    }
  );

  // ──────────────────────────────────────────────
  // Tool 7: addTestCaseComment
  // ──────────────────────────────────────────────
  server.tool(
    'addTestCaseComment',
    'Add a structured comment to a test case work item with execution details and evidence summary.',
    {
      type: 'object',
      properties: {
        testCaseId: { type: 'number', description: 'Test case work item ID' },
        comment: { type: 'string', description: 'Comment text (supports HTML)' },
      },
      required: ['testCaseId', 'comment'],
    },
    async ({ testCaseId, comment }) => {
      const result = await workItemsService.addComment(testCaseId, comment);
      return {
        content: [{ type: 'text', text: JSON.stringify({ commentId: result?.id, testCaseId }) }],
      };
    }
  );
}
