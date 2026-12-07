import { ConfidentialClientApplication } from '@azure/msal-node';
import { getLogger } from '../../utils/logger.js';

const log = getLogger('d365-auth');

/**
 * D365 CE authentication via OAuth2 client credentials.
 * Uses MSAL Node to acquire app-only tokens for Dataverse Web API.
 */
export class D365Auth {
  /**
   * @param {object} config
   * @param {string} config.envUrl - e.g. https://myorg.crm.dynamics.com
   * @param {string} config.tenantId
   * @param {string} config.clientId
   * @param {string} config.clientSecret
   */
  constructor(config) {
    this.envUrl = config.envUrl.replace(/\/$/, '');
    this.tokenCache = null;
    this.tokenExpiry = null;

    this.msalApp = new ConfidentialClientApplication({
      auth: {
        clientId: config.clientId,
        clientSecret: config.clientSecret,
        authority: `https://login.microsoftonline.com/${config.tenantId}`,
      },
    });

    this.scopes = [`${this.envUrl}/.default`];
  }

  /**
   * Acquire an access token using client credentials.
   * Caches the token and refreshes when expired.
   */
  async getToken() {
    // Return cached token if still valid (with 5 min buffer)
    if (this.tokenCache && this.tokenExpiry && Date.now() < this.tokenExpiry - 300000) {
      return this.tokenCache;
    }

    try {
      const result = await this.msalApp.acquireTokenByClientCredential({
        scopes: this.scopes,
      });

      if (!result?.accessToken || !result?.expiresOn) {
        throw new Error('No access token returned from client credential flow');
      }

      this.tokenCache = result.accessToken;
      this.tokenExpiry = result.expiresOn.getTime();
      log.info('D365 CE token acquired successfully');
      return this.tokenCache;
    } catch (err) {
      log.error({ error: err.message }, 'D365 CE token acquisition failed');
      throw err;
    }
  }

  /**
   * Get authorization headers for Dataverse API requests.
   */
  async getHeaders() {
    const token = await this.getToken();
    return {
      Authorization: `Bearer ${token}`,
    };
  }
}
