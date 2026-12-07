import { getLogger } from '../../utils/logger.js';
import { withRetry } from '../../utils/retry.js';

const log = getLogger('ado-client');
const API_VERSION = '7.1';

/**
 * Azure DevOps REST API client.
 * Handles auth headers, API versioning, pagination, and error handling.
 */
export class AdoClient {
  /**
   * @param {string} orgUrl - e.g. https://dev.azure.com/myorg
   * @param {string} project - Project name
   * @param {{ getHeaders: () => Promise<object> }} auth - Auth strategy
   */
  constructor(orgUrl, project, auth) {
    this.orgUrl = orgUrl.replace(/\/$/, '');
    this.project = project;
    this.auth = auth;
  }

  /**
   * Build a full API URL.
   * @param {string} path - Relative path (e.g. '_apis/wit/workitems/12345')
   * @param {object} queryParams - Additional query params
   * @param {boolean} useProject - Whether to scope to project (default true)
   */
  buildUrl(path, queryParams = {}, useProject = true) {
    const base = useProject
      ? `${this.orgUrl}/${encodeURIComponent(this.project)}`
      : this.orgUrl;
    const url = new URL(`${base}/${path}`);
    url.searchParams.set('api-version', queryParams['api-version'] || API_VERSION);
    for (const [key, value] of Object.entries(queryParams)) {
      if (key === 'api-version') continue; // already set above
      if (value !== undefined && value !== null) {
        url.searchParams.set(key, String(value));
      }
    }
    return url.toString();
  }

  /**
   * Make an authenticated HTTP request to ADO.
   */
  async request(method, path, { body, queryParams, useProject = true, contentType } = {}) {
    const url = this.buildUrl(path, queryParams, useProject);
    const authHeaders = await this.auth.getHeaders();

    const headers = {
      ...authHeaders,
      'Content-Type': contentType || 'application/json',
      'Accept': 'application/json',
    };

    const fetchOpts = { method, headers };
    if (body !== undefined) {
      fetchOpts.body = typeof body === 'string' ? body : JSON.stringify(body);
    }

    log.debug({ method, url }, 'ADO request');

    const response = await withRetry(
      async () => {
        const res = await fetch(url, fetchOpts);
        if (!res.ok) {
          const text = await res.text();
          const err = new Error(`ADO API ${method} ${path} failed: ${res.status} ${res.statusText} — ${text}`);
          err.status = res.status;
          err.responseBody = text;
          // Retry on 429 (rate limit) and 5xx
          err.retryable = res.status === 429 || res.status >= 500;
          throw err;
        }
        return res;
      },
      { maxRetries: 3, shouldRetry: (err) => err.retryable === true }
    );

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

  /**
   * Fetch all pages of a paginated ADO response.
   * ADO uses 'continuationToken' header or $skip/$top for pagination.
   */
  async getAll(path, opts = {}) {
    const results = [];
    let skip = 0;
    const top = 200;

    while (true) {
      const data = await this.get(path, {
        ...opts,
        queryParams: { ...opts.queryParams, '$top': top, '$skip': skip },
      });

      if (data && data.value) {
        results.push(...data.value);
        if (data.value.length < top) break;
        skip += top;
      } else {
        break;
      }
    }

    return results;
  }
}
