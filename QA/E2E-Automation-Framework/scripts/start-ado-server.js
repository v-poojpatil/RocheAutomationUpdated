import { startAdoServer } from '../src/mcp-servers/ado-server/index.js';

const port = process.env.MCP_ADO_PORT || 3001;
startAdoServer(parseInt(port, 10)).catch(err => {
  console.error('Failed to start ADO MCP Server:', err);
  process.exit(1);
});
