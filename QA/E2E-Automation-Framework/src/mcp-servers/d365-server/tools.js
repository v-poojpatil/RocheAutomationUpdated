/**
 * D365 CE MCP Server — Tool definitions.
 * 7 tools: getEntityMetadata, getFormLayout, getBusinessRules, getOptionSetValues,
 *          executeApiTest, resolveApp, listApps
 */

export function registerD365Tools(server, { metadataService, formsService, apiTestExecutor }) {

  // ──────────────────────────────────────────────
  // Tool 1: getEntityMetadata
  // ──────────────────────────────────────────────
  server.tool(
    'getEntityMetadata',
    'Fetch entity metadata from D365 CE / Dataverse. Returns field definitions with types, required flags, max lengths. Useful for LLM context when generating test cases.',
    {
      type: 'object',
      properties: {
        entityName: { type: 'string', description: 'Entity logical name (e.g. account, contact, incident)' },
        summary: { type: 'boolean', description: 'If true, return simplified field summary instead of full metadata' },
      },
      required: ['entityName'],
    },
    async ({ entityName, summary }) => {
      const data = summary
        ? await metadataService.getFieldSummary(entityName)
        : await metadataService.getEntityDefinition(entityName);
      return {
        content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
      };
    }
  );

  // ──────────────────────────────────────────────
  // Tool 2: getFormLayout
  // ──────────────────────────────────────────────
  server.tool(
    'getFormLayout',
    'Fetch and parse a D365 CE form layout. Returns tabs, sections, and controls with visibility. Useful for understanding UI structure when generating UI test cases.',
    {
      type: 'object',
      properties: {
        entityName: { type: 'string', description: 'Entity logical name' },
        formName: { type: 'string', description: 'Form name (optional, defaults to first main form)' },
        summary: { type: 'boolean', description: 'If true, return simplified field-per-tab summary' },
      },
      required: ['entityName'],
    },
    async ({ entityName, formName, summary }) => {
      const data = summary
        ? await formsService.getFormSummary(entityName, formName)
        : await formsService.getFormLayout(entityName, formName);
      return {
        content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
      };
    }
  );

  // ──────────────────────────────────────────────
  // Tool 3: getBusinessRules
  // ──────────────────────────────────────────────
  server.tool(
    'getBusinessRules',
    'Fetch active business rules for a D365 CE entity. Returns rule names and descriptions. Useful for understanding validation logic when generating test cases.',
    {
      type: 'object',
      properties: {
        entityName: { type: 'string', description: 'Entity logical name' },
      },
      required: ['entityName'],
    },
    async ({ entityName }) => {
      const rules = await metadataService.getBusinessRules(entityName);
      return {
        content: [{ type: 'text', text: JSON.stringify(rules, null, 2) }],
      };
    }
  );

  // ──────────────────────────────────────────────
  // Tool 4: getOptionSetValues
  // ──────────────────────────────────────────────
  server.tool(
    'getOptionSetValues',
    'Fetch picklist/option set values for a specific entity attribute in D365 CE. Returns value-label pairs.',
    {
      type: 'object',
      properties: {
        entityName: { type: 'string', description: 'Entity logical name' },
        attributeName: { type: 'string', description: 'Attribute logical name' },
      },
      required: ['entityName', 'attributeName'],
    },
    async ({ entityName, attributeName }) => {
      const values = await metadataService.getOptionSetValues(entityName, attributeName);
      return {
        content: [{ type: 'text', text: JSON.stringify(values, null, 2) }],
      };
    }
  );

  // ──────────────────────────────────────────────
  // Tool 5: executeApiTest
  // ──────────────────────────────────────────────
  server.tool(
    'executeApiTest',
    'Execute an API-level test case against D365 CE / Dataverse. Translates test steps into CRUD operations and validates responses. Returns an ExecutionResult.',
    {
      type: 'object',
      properties: {
        testCaseDesign: {
          type: 'object',
          description: 'TestCaseDesign object with steps to execute',
        },
        testData: {
          type: 'object',
          description: 'Input data for the test (entity name, field values, record IDs)',
        },
      },
      required: ['testCaseDesign'],
    },
    async ({ testCaseDesign, testData }) => {
      const result = await apiTestExecutor.execute(testCaseDesign, testData || {});
      return {
        content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
      };
    }
  );

  // ──────────────────────────────────────────────
  // Tool 6: resolveApp
  // ──────────────────────────────────────────────
  server.tool(
    'resolveApp',
    'Resolve a D365 CE model-driven app by its display name. Returns the App ID (GUID), unique name, and description. Use this when you have the app name but need the App ID for navigation URLs.',
    {
      type: 'object',
      properties: {
        appName: { type: 'string', description: 'Display name of the app (e.g. "Clinic Services", "Sales Hub")' },
      },
      required: ['appName'],
    },
    async ({ appName }) => {
      const app = await metadataService.resolveAppByName(appName);
      if (!app) {
        return {
          content: [{ type: 'text', text: JSON.stringify({ error: `No app found with name "${appName}". Use listApps to see all available apps.` }) }],
          isError: true,
        };
      }
      return {
        content: [{ type: 'text', text: JSON.stringify(app, null, 2) }],
      };
    }
  );

  // ──────────────────────────────────────────────
  // Tool 7: listApps
  // ──────────────────────────────────────────────
  server.tool(
    'listApps',
    'List all model-driven apps available in the D365 CE environment. Returns app IDs, names, unique names, and descriptions.',
    {
      type: 'object',
      properties: {},
    },
    async () => {
      const apps = await metadataService.listApps();
      return {
        content: [{ type: 'text', text: JSON.stringify({ apps, count: apps.length }, null, 2) }],
      };
    }
  );
}
