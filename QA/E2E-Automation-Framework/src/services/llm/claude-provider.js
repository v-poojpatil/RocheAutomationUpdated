import Anthropic from '@anthropic-ai/sdk';
import { LLMProvider } from './provider.js';
import { getLogger } from '../../utils/logger.js';

const log = getLogger('claude-provider');

export class ClaudeProvider extends LLMProvider {
  constructor(config) {
    super();
    this.client = new Anthropic({ apiKey: config.apiKey });
    this.model = config.model || 'claude-sonnet-4-20250514';
  }

  async generate(systemPrompt, userPrompt) {
    log.info({ model: this.model }, 'Calling Claude');
    const response = await this.client.messages.create({
      model: this.model,
      max_tokens: 8192,
      system: systemPrompt,
      messages: [{ role: 'user', content: userPrompt }],
    });

    // Extract text from response
    const textBlock = response.content.find(b => b.type === 'text');
    return textBlock ? textBlock.text : '';
  }
}
