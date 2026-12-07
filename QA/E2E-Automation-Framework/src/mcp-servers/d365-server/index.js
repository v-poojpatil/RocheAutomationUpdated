import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { SSEServerTransport } from '@modelcontextprotocol/sdk/server/sse.js';
import express from 'express';
import { getConfig } from '../../../config/config.js';
import { getLogger } from '../../utils/logger.js';
import { D365Auth } from '../../services/d365/auth.js';
import { DataverseClient } from '../../services/d365/client.js';
import { MetadataService } from '../../services/d365/metadata.js';
import { FormsService } from '../../services/d365/forms.js';
import { ApiTestExecutor } from '../../services/d365/api-test-executor.js';
import { registerD365Tools } from './tools.js';

const log = getLogger('d365-mcp-server');

export async function startD365Server(port) {
  const config = getConfig();
  const serverPort = port || config.mcp.d365Port;

  // Initialize D365 CE services
  const auth = new D365Auth(config.d365);
  const client = new DataverseClient(config.d365.envUrl, config.d365.apiVersion, auth);
  const metadataService = new MetadataService(client);
  const formsService = new FormsService(client);
  const apiTestExecutor = new ApiTestExecutor(client);

  // Create MCP server
  const server = new McpServer({
    name: 'd365-ce-testops',
    version: '1.0.0',
  });

  // Register all 7 D365 CE tools
  registerD365Tools(server, { metadataService, formsService, apiTestExecutor });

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
    res.json({ status: 'ok', server: 'd365-ce-testops', tools: 7 });
  });

  app.listen(serverPort, () => {
    log.info({ port: serverPort }, 'D365 CE MCP Server started (SSE)');
  });

  return { server, app };
}
