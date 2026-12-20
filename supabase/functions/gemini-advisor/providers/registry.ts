import { AnthropicAdapter } from './anthropicAdapter.ts';
import { GeminiAdapter } from './geminiAdapter.ts';
import { OpenAiCompatibleAdapter } from './openaiCompatibleAdapter.ts';
import { AiProviderError, type AiProvider } from './types.ts';

export function getActiveAiProvider(): AiProvider {
  const configured = (Deno.env.get('AI_PROVIDER') ?? 'gemini').trim().toLowerCase();

  if (configured === '' || configured === 'gemini') {
    return new GeminiAdapter();
  }

  if (configured === 'openai') {
    return new OpenAiCompatibleAdapter('openai');
  }

  if (configured === 'openai_compatible') {
    return new OpenAiCompatibleAdapter('openai_compatible');
  }

  if (configured === 'anthropic') {
    return new AnthropicAdapter();
  }

  throw new AiProviderError(
    `Unsupported AI_PROVIDER "${configured}". Supported: gemini, openai, openai_compatible, anthropic`,
    503,
    'AI_PROVIDER_UNSUPPORTED'
  );
}
