import { getLogger } from '../../utils/logger.js';
import { withRetry } from '../../utils/retry.js';

const log = getLogger('d365-client');

/**
 * Dataverse Web API client.
 * Handles authentication, request formatting, and error handling.
 */
export class DataverseClient {
  /**
   * @param {string} envUrl - e.g. https://myorg.crm.dynamics.com
   * @param {string} apiVersion - e.g. 'v9.2'
   * @param {import('./auth.js').D365Auth} auth
   */
  constructor(envUrl, apiVersion, auth) {
    this.baseUrl = `${envUrl.replace(/\/$/, '')}/api/data/${apiVersion}`;
    this.auth = auth;
  }

  /**
   * Make an authenticated request to the Dataverse Web API.
   */
  async request(method, path, { body, headers: extraHeaders = {}, queryParams } = {}) {
    let url = path.startsWith('http') ? path : `${this.baseUrl}/${path}`;

    if (queryParams) {
      const params = new URLSearchParams();
      for (const [k, v] of Object.entries(queryParams)) {
        if (v !== undefined && v !== null) params.set(k, v);
      }
      const qs = params.toString();
      if (qs) url += (url.includes('?') ? '&' : '?') + qs;
    }

    const authHeaders = await this.auth.getHeaders();
    const headers = {
      ...authHeaders,
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      'OData-MaxVersion': '4.0',
      'OData-Version': '4.0',
      'Prefer': 'odata.include-annotations="*"',
      ...extraHeaders,
    };

    const fetchOpts = { method, headers };
    if (body !== undefined) {
      fetchOpts.body = typeof body === 'string' ? body : JSON.stringify(body);
    }

    log.debug({ method, url }, 'Dataverse request');

    const response = await withRetry(
      async () => {
        const res = await fetch(url, fetchOpts);
        if (!res.ok) {
          const text = await res.text();
          const err = new Error(`Dataverse ${method} ${path} failed: ${res.status} — ${text}`);
          err.status = res.status;
          err.retryable = res.status === 429 || res.status >= 500;
          throw err;
        }
        return res;
      },
      { maxRetries: 3, shouldRetry: (err) => err.retryable === true }
    );

    if (response.status === 204) return null; // No content
    const text = await response.text();
    if (!text) return null;
    return JSON.parse(text);
  }

  async get(path, opts) {
    return this.request('GET', path, opts);
  }

  async post(path, body, opts) {
    return this.request('POST', path, { ...opts, body });
  }

  async patch(path, body, opts) {
    return this.request('PATCH', path, { ...opts, body });
  }

  async delete(path, opts) {
    return this.request('DELETE', path, opts);
  }
}
