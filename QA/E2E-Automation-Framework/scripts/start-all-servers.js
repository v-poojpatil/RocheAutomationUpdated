import { spawn } from 'child_process';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';

/**
 * Cross-platform launcher that starts all three MCP servers concurrently.
 * Replaces shell `&` backgrounding, which is unreliable on Windows cmd.exe.
 */
const __dirname = dirname(fileURLToPath(import.meta.url));

const servers = [
  'start-ado-server.js',
  'start-d365-server.js',
  'start-playwright-server.js',
];

const children = servers.map((script) => {
  const child = spawn(process.execPath, [resolve(__dirname, script)], {
    stdio: 'inherit',
  });
  child.on('exit', (code) => {
    console.error(`${script} exited with code ${code}`);
    shutdown(typeof code === 'number' ? code : 1);
  });
  return child;
});

let shuttingDown = false;
function shutdown(code) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    if (!child.killed) child.kill();
  }
  process.exit(code);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
