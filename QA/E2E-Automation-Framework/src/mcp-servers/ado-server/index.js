import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { SSEServerTransport } from '@modelcontextprotocol/sdk/server/sse.js';
import express from 'express';
import { getConfig } from '../../../config/config.js';
import { getLogger } from '../../utils/logger.js';
import { createAuth } from '../../services/ado/auth.js';
import { AdoClient } from '../../services/ado/client.js';
import { WorkItemsService } from '../../services/ado/work-items.js';
import { TestPlansService } from '../../services/ado/test-plans.js';
import { TestResultsService } from '../../services/ado/test-results.js';
import { registerAdoTools } from './tools.js';

const log = getLogger('ado-mcp-server');

export async function startAdoServer(port) {
  const config = getConfig();
  const serverPort = port || config.mcp.adoPort;

  // Initialize ADO services
  const auth = createAuth(config.ado);
  const client = new AdoClient(config.ado.orgUrl, config.ado.project, auth);
  const workItemsService = new WorkItemsService(client);
  const testPlansService = new TestPlansService(client);
  const testResultsService = new TestResultsService(client);

  // Create MCP server
  const server = new McpServer({
    name: 'ado-testops',
    version: '1.0.0',
  });

  // Register all 7 ADO tools
  registerAdoTools(server, { workItemsService, testPlansService, testResultsService });

  // Set up SSE transport via Express
  const app = express();
  const transports = {};

  app.get('/sse', async (req, res) => {
    const transport = new SSEServerTransport('/messages', res);
    transports[transport.sessionId] = transport;
    res.on('close', () => {
      delete transports[transport.sessionId];
    });
    await server.connect(transport);
  });

  app.post('/messages', async (req, res) => {
    const sessionId = req.query.sessionId;
    const transport = transports[sessionId];
    if (transport) {
      await transport.handlePostMessage(req, res);
    } else {
      res.status(400).send('Unknown session');
    }
  });

  app.get('/health', (req, res) => {
    res.json({ status: 'ok', server: 'ado-testops', tools: 7 });
  });

  app.listen(serverPort, () => {
    log.info({ port: serverPort }, 'ADO MCP Server started (SSE)');
  });

  return { server, app };
}
