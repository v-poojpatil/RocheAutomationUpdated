import { readFileSync, existsSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..', '..');

/**
 * Parse a .env file into key-value pairs.
 * Supports comments (#), empty lines, and quoted values.
 */
function parseEnvFile(filePath) {
  if (!existsSync(filePath)) return {};
  const content = readFileSync(filePath, 'utf-8');
  const vars = {};
  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex === -1) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    let value = trimmed.slice(eqIndex + 1).trim();
    // Strip surrounding quotes
    if ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    vars[key] = value;
  }
  return vars;
}

/**
 * Load configuration for a target environment.
 * Priority: process.env > env file > defaults
 */
export function loadConfig(targetEnv) {
  const env = targetEnv || process.env.TARGET_ENV || 'dev';
  const envFilePath = resolve(ROOT, 'config', 'environments', `${env}.env`);
  const envExampleFilePath = resolve(ROOT, 'config', 'environments', `${env}.env.example`);
  const fileVars = {
    ...parseEnvFile(envExampleFilePath),
    ...parseEnvFile(envFilePath),
  };

  // Merge: defaults < file < process.env
  const merged = { ...fileVars };
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined && value !== '') {
      merged[key] = value;
    }
  }

  return {
    env,

    // ADO
    ado: {
      orgUrl: merged.ADO_ORG_URL || '',
      project: merged.ADO_PROJECT || '',
      authType: merged.ADO_AUTH_TYPE || 'pat',
      pat: merged.ADO_PAT || '',
      tenantId: merged.ADO_TENANT_ID || '',
      clientId: merged.ADO_CLIENT_ID || '',
      clientSecret: merged.ADO_CLIENT_SECRET || '',
    },

    // D365 CE
    d365: {
      envUrl: merged.D365_ENV_URL || '',
      tenantId: merged.D365_TENANT_ID || '',
      clientId: merged.D365_CLIENT_ID || '',
      clientSecret: merged.D365_CLIENT_SECRET || '',
      username: merged.D365_USERNAME || '',
      password: merged.D365_PASSWORD || '',
      apiVersion: merged.D365_API_VERSION || 'v9.2',
      appId: merged.D365_APP_ID || '',
      appName: merged.D365_APP_NAME || '',
      mfaKey: merged.D365_MFA_KEY || '',
    },

    // LLM
    llm: {
      provider: merged.LLM_PROVIDER || 'azure-openai',
      azureOpenai: {
        endpoint: merged.AZURE_OPENAI_ENDPOINT || '',
        apiKey: merged.AZURE_OPENAI_API_KEY || '',
        deployment: merged.AZURE_OPENAI_DEPLOYMENT || 'gpt-4o',
        apiVersion: merged.AZURE_OPENAI_API_VERSION || '2024-10-21',
      },
      openai: {
        apiKey: merged.OPENAI_API_KEY || '',
        model: merged.OPENAI_MODEL || 'gpt-4o',
      },
      claude: {
        apiKey: merged.ANTHROPIC_API_KEY || '',
        model: merged.ANTHROPIC_MODEL || 'claude-sonnet-4-20250514',
      },
    },

    // MCP Servers
    mcp: {
      adoPort: parseInt(merged.MCP_ADO_PORT || '3001', 10),
      d365Port: parseInt(merged.MCP_D365_PORT || '3002', 10),
      playwrightPort: parseInt(merged.MCP_PLAYWRIGHT_PORT || '3003', 10),
      adoRemoteUrl: merged.MCP_ADO_REMOTE_URL || '',
    },

    // Playwright
    playwright: {
      browser: merged.PLAYWRIGHT_BROWSER || 'chromium',
      headless: merged.PLAYWRIGHT_HEADLESS !== 'false',
      baseUrl: merged.PLAYWRIGHT_BASE_URL || merged.D365_ENV_URL || '',
      appId: merged.D365_APP_ID || '',
    },

    // Logging
    logLevel: merged.LOG_LEVEL || 'info',
  };
}

/** Singleton config — initialized on first import */
let _config = null;

export function getConfig(targetEnv) {
  if (!_config) {
    _config = loadConfig(targetEnv);
  }
  return _config;
}

export function resetConfig() {
  _config = null;
}
