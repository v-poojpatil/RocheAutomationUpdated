import OpenAI from 'openai';
import { LLMProvider } from './provider.js';
import { getLogger } from '../../utils/logger.js';

const log = getLogger('openai-provider');

export class OpenAIProvider extends LLMProvider {
  constructor(config) {
    super();
    this.client = new OpenAI({ apiKey: config.apiKey });
    this.model = config.model || 'gpt-4o';
  }

  async generate(systemPrompt, userPrompt) {
    log.info({ model: this.model }, 'Calling OpenAI');
    const response = await this.client.chat.completions.create({
      model: this.model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      temperature: 0.3,
      response_format: { type: 'json_object' },
    });
    return response.choices[0].message.content;
  }
}
