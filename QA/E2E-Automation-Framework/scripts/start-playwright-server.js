import { startPlaywrightServer } from '../src/mcp-servers/playwright-server/index.js';

const port = process.env.MCP_PLAYWRIGHT_PORT || 3003;
startPlaywrightServer(parseInt(port, 10)).catch(err => {
  console.error('Failed to start Playwright MCP Server:', err);
  process.exit(1);
});
