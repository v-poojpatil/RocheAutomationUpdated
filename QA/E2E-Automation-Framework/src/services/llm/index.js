import { OpenAIProvider } from './openai-provider.js';
import { AzureOpenAIProvider } from './azure-openai-provider.js';
import { ClaudeProvider } from './claude-provider.js';

/**
 * Factory: create the appropriate LLM provider from config.
 * @param {object} llmConfig - Config.llm section
 * @returns {import('./provider.js').LLMProvider}
 */
export function createLLMProvider(llmConfig) {
  switch (llmConfig.provider) {
    case 'openai':
      return new OpenAIProvider(llmConfig.openai);
    case 'azure-openai':
      return new AzureOpenAIProvider(llmConfig.azureOpenai);
    case 'claude':
      return new ClaudeProvider(llmConfig.claude);
    default:
      throw new Error(`Unknown LLM provider: ${llmConfig.provider}. Supported: openai, azure-openai, claude`);
  }
}
