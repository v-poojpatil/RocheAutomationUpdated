import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { SSEServerTransport } from '@modelcontextprotocol/sdk/server/sse.js';
import express from 'express';
import { getConfig } from '../../../config/config.js';
import { getLogger } from '../../utils/logger.js';
import { PlaywrightScaffolder } from '../../services/playwright/scaffolder.js';
import { PlaywrightExecutor } from '../../services/playwright/executor.js';
import { EvidenceCollector } from '../../services/playwright/evidence-collector.js';
import { registerPlaywrightTools } from './tools.js';

const log = getLogger('playwright-mcp-server');

export async function startPlaywrightServer(port) {
  const config = getConfig();
  const serverPort = port || config.mcp.playwrightPort;

  // Initialize Playwright services
  const scaffolder = new PlaywrightScaffolder();
  const executor = new PlaywrightExecutor({
    browser: config.playwright.browser,
    headless: config.playwright.headless,
  });
  const evidenceCollector = new EvidenceCollector();

  // Create MCP server
  const server = new McpServer({
    name: 'playwright-testops',
    version: '1.0.0',
  });

  // Register all 3 Playwright tools
  registerPlaywrightTools(server, { scaffolder, executor, evidenceCollector });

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
    res.json({ status: 'ok', server: 'playwright-testops', tools: 3 });
  });

  app.listen(serverPort, () => {
    log.info({ port: serverPort }, 'Playwright MCP Server started (SSE)');
  });

  return { server, app };
}
