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
  type ProviderId,
  type StructuredAdviceRequest,
  type StructuredAdviceResult,
} from './types.ts';

const DEFAULT_OPENAI_BASE_URL = 'https://api.openai.com/v1';
const DEFAULT_OPENAI_MODEL = 'gpt-4o-mini';

function getSafeBaseUrl(): string {
  const configured = (Deno.env.get('AI_BASE_URL') ?? '').trim().replace(/\/+$/, '');
  const candidate = configured || DEFAULT_OPENAI_BASE_URL;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new AiProviderError('Invalid AI_BASE_URL configuration', 503, 'AI_CONFIG_INVALID');
  }

  if (parsed.protocol !== 'https:') {
    throw new AiProviderError('AI_BASE_URL must use HTTPS', 503, 'AI_CONFIG_INVALID');
  }

  return candidate;
}

export class OpenAiCompatibleAdapter implements AiProvider {
  readonly id: ProviderId;

  constructor(id: 'openai' | 'openai_compatible' = 'openai') {
    this.id = id;
  }

  getConfiguredModel(): string {
    const configured = (Deno.env.get('AI_MODEL') ?? '').trim();
    return configured || DEFAULT_OPENAI_MODEL;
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

  private async requestCompletion(payload: Record<string, unknown>): Promise<string> {
    const apiKey = this.getApiKey();
    const baseUrl = getSafeBaseUrl();

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25_000);

    try {
      const response = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (response.status === 429) {
        throw new AiProviderError(
          'AI provider rate limit reached. Please try again later.',
          429,
          'AI_RATE_LIMITED'
        );
      }

      if (!response.ok) {
        throw new AiProviderError(
          'Unable to reach configured AI provider right now.',
          502,
          'AI_UPSTREAM_ERROR'
        );
      }

      const data = (await response.json()) as {
        choices?: Array<{ message?: { content?: unknown } }>;
      };
      const content = data?.choices?.[0]?.message?.content;
      if (typeof content !== 'string' || !content.trim()) {
        throw new AiProviderError('Empty response from AI provider', 502, 'EMPTY_AI_OUTPUT');
      }

      return content;
    } catch (err) {
      if (err instanceof AiProviderError) throw err;
      throw new AiProviderError(
        'Unable to reach configured AI provider right now.',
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

    const text = await this.requestCompletion({
      model,
      temperature: 0.3,
      max_tokens: 800,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: buildStructuredUserInput(req) },
      ],
    });

    let parsed: unknown;
    try {
      parsed = JSON.parse(stripMarkdownJsonFences(text));
    } catch {
      throw new AiProviderError('Non-JSON response from AI provider', 502, 'INVALID_AI_OUTPUT');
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

    const text = await this.requestCompletion({
      model,
      temperature: 0.4,
      max_tokens: 900,
      messages: [
        { role: 'system', content: buildChatSystemInstruction(req.language) },
        ...turns.map((turn) => ({ role: turn.role, content: turn.content })),
      ],
    });

    return {
      provider: this.id,
      model,
      reply: normalizeChatReply(text),
    };
  }
}
