import { ClientSecretCredential } from '@azure/identity';
import { getLogger } from '../../utils/logger.js';

const log = getLogger('ado-auth');

/**
 * PAT-based auth — returns headers for every request.
 */
export function createPATAuth(pat) {
  const encoded = Buffer.from(`:${pat}`).toString('base64');
  return {
    async getHeaders() {
      return { Authorization: `Basic ${encoded}` };
    },
  };
}

/**
 * Azure AD Service Principal auth — acquires OAuth2 bearer token.
 * Uses MSAL via @azure/identity ClientSecretCredential.
 */
export function createAzureADAuth(tenantId, clientId, clientSecret) {
  const credential = new ClientSecretCredential(tenantId, clientId, clientSecret);
  const scope = '499b84ac-1321-427f-aa17-267ca6975798/.default'; // Azure DevOps resource

  return {
    async getHeaders() {
      try {
        const token = await credential.getToken(scope);
        return { Authorization: `Bearer ${token.token}` };
      } catch (err) {
        log.error({ error: err.message }, 'Azure AD token acquisition failed');
        throw err;
      }
    },
  };
}

/**
 * Factory: create the appropriate auth strategy from config.
 */
export function createAuth(adoConfig) {
  if (adoConfig.authType === 'aad') {
    log.info('Using Azure AD authentication for ADO');
    return createAzureADAuth(adoConfig.tenantId, adoConfig.clientId, adoConfig.clientSecret);
  }
  log.info('Using PAT authentication for ADO');
  return createPATAuth(adoConfig.pat);
}
