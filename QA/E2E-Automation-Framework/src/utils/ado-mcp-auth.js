import { DefaultAzureCredential } from '@azure/identity';
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const ADO_MCP_HOST = 'https://mcp.dev.azure.com';
const TOKEN_REFRESH_SKEW_MS = 60 * 1000;

export function normalizeRemoteMcpUrl(remoteUrl) {
  return remoteUrl.endsWith('/') ? remoteUrl.slice(0, -1) : remoteUrl;
}

export function getRemoteMcpMode(url) {
  if (url.includes('mcp.dev.azure.com')) {
    return 'http';
  }
  return url.endsWith('/sse') ? 'sse' : 'http';
}

export async function createAdoMcpHeadersProvider(remoteUrl) {
  const staticToken = process.env.ADO_MCP_TOKEN || '';
  if (staticToken) {
    return async () => ({ Authorization: `Bearer ${staticToken}` });
  }

  const scope = await discoverAdoMcpScope(remoteUrl);
  const credential = new DefaultAzureCredential();
  let cachedAccessToken = null;

  return async () => {
    const now = Date.now();
    if (cachedAccessToken && cachedAccessToken.expiresOnTimestamp - TOKEN_REFRESH_SKEW_MS > now) {
      return { Authorization: `Bearer ${cachedAccessToken.token}` };
    }

    cachedAccessToken = await credential.getToken(scope);
    if (!cachedAccessToken || !cachedAccessToken.token) {
      throw new Error(`Failed to acquire Azure DevOps MCP bearer token for scope ${scope}`);
    }

    return { Authorization: `Bearer ${cachedAccessToken.token}` };
  };
}

export async function discoverAdoMcpScope(remoteUrl) {
  const org = extractAdoOrgFromRemoteUrl(remoteUrl);
  if (!org) {
    throw new Error(`Could not determine ADO org from MCP URL: ${remoteUrl}`);
  }

  const metadataUrl = `${ADO_MCP_HOST}/.well-known/oauth-protected-resource/${org}`;
  const response = await fetch(metadataUrl, { method: 'GET' });
  if (!response.ok) {
    throw new Error(`Failed to discover ADO MCP scope: HTTP ${response.status} ${response.statusText}`);
  }

  const payload = await response.json();
  const scope = Array.isArray(payload?.scopes_supported) ? payload.scopes_supported[0] : '';
  if (!scope) {
    throw new Error(`ADO MCP scope discovery returned no scopes_supported entry for org ${org}`);
  }

  return scope;
}

export function createAuthenticatedFetch(headersProvider) {
  return async (url, init = {}) => {
    const injectedHeaders = await headersProvider();
    const headers = new Headers(init.headers || {});
    for (const [key, value] of Object.entries(injectedHeaders)) {
      headers.set(key, value);
    }

    return fetch(url, {
      ...init,
      headers,
    });
  };
}

export async function createRemoteMcpTransport(remoteUrl) {
  const endpoint = normalizeRemoteMcpUrl(remoteUrl);
  const mode = getRemoteMcpMode(endpoint);

  if (mode === 'http') {
    const headersProvider = await createAdoMcpHeadersProvider(endpoint);
    const authFetch = createAuthenticatedFetch(headersProvider);
    return new StreamableHTTPClientTransport(new URL(endpoint), {
      fetch: authFetch,
    });
  }

  return new SSEClientTransport(new URL(endpoint));
}

function extractAdoOrgFromRemoteUrl(remoteUrl) {
  const endpoint = normalizeRemoteMcpUrl(remoteUrl);
  const url = new URL(endpoint);

  if (url.hostname === 'mcp.dev.azure.com') {
    const [org] = url.pathname.split('/').filter(Boolean);
    return org || '';
  }

  return process.env.ADO_ORG || '';
}
