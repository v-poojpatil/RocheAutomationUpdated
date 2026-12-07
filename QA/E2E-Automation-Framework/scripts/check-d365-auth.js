import { readFileSync, existsSync } from 'fs';
import { resolve } from 'path';

function loadRootEnv() {
  const envPath = resolve('.env');
  if (!existsSync(envPath)) {
    return;
  }

  const content = readFileSync(envPath, 'utf-8');
  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex === -1) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    let value = trimmed.slice(eqIndex + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = value;
    }
  }
}

loadRootEnv();

const { getConfig, resetConfig } = await import('../config/config.js');
const { D365Auth } = await import('../src/services/d365/auth.js');
const { DataverseClient } = await import('../src/services/d365/client.js');

resetConfig();
const config = getConfig();

const auth = new D365Auth(config.d365);
const client = new DataverseClient(config.d365.envUrl, config.d365.apiVersion, auth);

try {
  await auth.getToken();
  console.log('D365 token acquired successfully.');

  const whoAmI = await client.get('WhoAmI');
  console.log('WhoAmI succeeded:', JSON.stringify(whoAmI));
} catch (err) {
  console.error('D365 auth check failed:', err.message);
  process.exit(1);
}
