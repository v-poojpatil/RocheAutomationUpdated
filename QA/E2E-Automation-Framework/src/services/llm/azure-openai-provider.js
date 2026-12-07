import { AzureOpenAI } from 'openai';
import { LLMProvider } from './provider.js';
import { getLogger } from '../../utils/logger.js';

const log = getLogger('azure-openai-provider');

export class AzureOpenAIProvider extends LLMProvider {
  constructor(config) {
    super();
    this.client = new AzureOpenAI({
      endpoint: config.endpoint,
      apiKey: config.apiKey,
      apiVersion: config.apiVersion || '2024-10-21',
      deployment: config.deployment,
    });
    this.deployment = config.deployment;
  }

  async generate(systemPrompt, userPrompt) {
    log.info({ deployment: this.deployment }, 'Calling Azure OpenAI');
    const response = await this.client.chat.completions.create({
      model: this.deployment,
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
