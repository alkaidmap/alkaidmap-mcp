#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createAlkaidMapMcpServer } from './server.js';

async function main(): Promise<void> {
  const server = createAlkaidMapMcpServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error('[alkaidmap-mcp] Fatal startup error:', err);
  process.exit(1);
});
