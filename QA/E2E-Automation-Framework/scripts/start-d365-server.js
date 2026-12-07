import { startD365Server } from '../src/mcp-servers/d365-server/index.js';

const port = process.env.MCP_D365_PORT || 3002;
startD365Server(parseInt(port, 10)).catch(err => {
  console.error('Failed to start D365 CE MCP Server:', err);
  process.exit(1);
});
