import { getLogger } from './logger.js';

const log = getLogger('retry');

/**
 * Retry an async function with exponential backoff.
 * @param {Function} fn - Async function to retry
 * @param {object} opts - Options
 * @param {number} opts.maxRetries - Maximum number of retries (default 3)
 * @param {number} opts.baseDelayMs - Base delay in ms (default 1000)
 * @param {Function} opts.shouldRetry - Predicate on error (default: always retry)
 * @returns {Promise<*>} Result of fn()
 */
export async function withRetry(fn, opts = {}) {
  const {
    maxRetries = 3,
    baseDelayMs = 1000,
    shouldRetry = () => true,
  } = opts;

  let lastError;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt >= maxRetries || !shouldRetry(err)) {
        throw err;
      }
      const delay = baseDelayMs * Math.pow(2, attempt);
      log.warn({ attempt: attempt + 1, maxRetries, delay, error: err.message },
        'Retrying after failure');
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
  throw lastError;
}
