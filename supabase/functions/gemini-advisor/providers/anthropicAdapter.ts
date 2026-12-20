import {
  ADVISOR_RESPONSE_SCHEMA,
  buildChatSystemInstruction,
  buildChatTurnsWithLiveContext,
  buildStructuredSystemInstruction,
  buildStructuredUserInput,
  normalizeAdvice,
  normalizeChatReply,
  stripMarkdownJsonFences,
} from './prompts.ts';
import {
  AiProviderError,
  type AiProvider,
  type ChatReplyRequest,
  type ChatReplyResult,
  type StructuredAdviceRequest,
  type StructuredAdviceResult,
} from './types.ts';

const ANTHROPIC_API_URL = 'https://api.anthropic.com/v1/messages';
const ANTHROPIC_VERSION = '2023-06-01';
const DEFAULT_ANTHROPIC_MODEL = 'claude-3-5-haiku-latest';

export class AnthropicAdapter implements AiProvider {
  readonly id = 'anthropic' as const;

  getConfiguredModel(): string {
    const configured = (Deno.env.get('AI_MODEL') ?? '').trim();
    return configured || DEFAULT_ANTHROPIC_MODEL;
  }

  private getApiKey(): string {
    const apiKey = (Deno.env.get('AI_API_KEY') ?? '').trim();
    if (!apiKey) {
      throw new AiProviderError(
        'AI_API_KEY is not configured in Supabase Secrets',
        503,
        'AI_NOT_CONFIGURED'
      );
    }
    return apiKey;
  }

  private async requestMessage(payload: Record<string, unknown>): Promise<string> {
    const apiKey = this.getApiKey();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25_000);

    try {
      const response = await fetch(ANTHROPIC_API_URL, {
        method: 'POST',
        headers: {
          'x-api-key': apiKey,
          'anthropic-version': ANTHROPIC_VERSION,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (response.status === 429) {
        throw new AiProviderError(
          'Anthropic rate limit reached. Please try again later.',
          429,
          'AI_RATE_LIMITED'
        );
      }

      if (!response.ok) {
        throw new AiProviderError(
          'Unable to reach Anthropic API right now.',
          502,
          'AI_UPSTREAM_ERROR'
        );
      }

      const data = (await response.json()) as {
        content?: Array<{ type?: string; text?: string }>;
      };
      const text = (data?.content ?? [])
        .filter((block) => block.type === 'text' && typeof block.text === 'string')
        .map((block) => block.text)
        .join('\n')
        .trim();

      if (!text) {
        throw new AiProviderError('Empty response from Anthropic', 502, 'EMPTY_AI_OUTPUT');
      }

      return text;
    } catch (err) {
      if (err instanceof AiProviderError) throw err;
      throw new AiProviderError(
        'Unable to reach Anthropic API right now.',
        502,
        'AI_UPSTREAM_ERROR'
      );
    } finally {
      clearTimeout(timer);
    }
  }

  async generateStructuredAdvice(req: StructuredAdviceRequest): Promise<StructuredAdviceResult> {
    const model = this.getConfiguredModel();
    const systemPrompt = [
      buildStructuredSystemInstruction(req.language, req.action),
      `Return ONLY valid JSON conforming to this schema: ${JSON.stringify(ADVISOR_RESPONSE_SCHEMA)}`,
    ].join(' ');

    const text = await this.requestMessage({
      model,
      max_tokens: 800,
      temperature: 0.3,
      system: systemPrompt,
      messages: [{ role: 'user', content: buildStructuredUserInput(req) }],
    });

    let parsed: unknown;
    try {
      parsed = JSON.parse(stripMarkdownJsonFences(text));
    } catch {
      throw new AiProviderError('Non-JSON response from Anthropic', 502, 'INVALID_AI_OUTPUT');
    }

    return {
      provider: this.id,
      model,
      advice: normalizeAdvice(parsed),
    };
  }

  async generateChatReply(req: ChatReplyRequest): Promise<ChatReplyResult> {
    const model = this.getConfiguredModel();
    const turns = buildChatTurnsWithLiveContext(req);

    const text = await this.requestMessage({
      model,
      max_tokens: 900,
      temperature: 0.4,
      system: buildChatSystemInstruction(req.language),
      messages: turns.map((turn) => ({ role: turn.role, content: turn.content })),
    });

    return {
      provider: this.id,
      model,
      reply: normalizeChatReply(text),
    };
  }
}
