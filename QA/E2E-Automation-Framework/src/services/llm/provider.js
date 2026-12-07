/**
 * LLM Provider interface.
 * All providers must implement: generate(systemPrompt, userPrompt) → string
 */
export class LLMProvider {
  /**
   * @param {string} systemPrompt - System-level instructions
   * @param {string} userPrompt - User message with story + context
   * @returns {Promise<string>} LLM response text
   */
  async generate(systemPrompt, userPrompt) {
    throw new Error('generate() must be implemented by subclass');
  }
}
