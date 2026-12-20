import { GoogleGenAI } from '@google/genai';
import {
  ADVISOR_RESPONSE_SCHEMA,
  buildChatSystemInstruction,
  buildChatTurnsWithLiveContext,
  buildStructuredSystemInstruction,
  buildStructuredUserInput,
  normalizeAdvice,
  normalizeChatReply,
} from './prompts.ts';
import {
  AiProviderError,
  type AiProvider,
  type ChatReplyRequest,
  type ChatReplyResult,
  type StructuredAdviceRequest,
  type StructuredAdviceResult,
} from './types.ts';

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

export class GeminiAdapter implements AiProvider {
  readonly id = 'gemini' as const;

  getConfiguredModel(): string {
    const model =
      (Deno.env.get('AI_MODEL') ?? '').trim() ||
      (Deno.env.get('GEMINI_MODEL') ?? '').trim();
    return model || DEFAULT_GEMINI_MODEL;
  }

  private createClient(): GoogleGenAI {
    const apiKey =
      (Deno.env.get('AI_API_KEY') ?? '').trim() ||
      (Deno.env.get('GEMINI_API_KEY') ?? '').trim();

    if (!apiKey) {
      throw new AiProviderError(
        'GEMINI_API_KEY is not configured in Supabase Secrets',
        503,
        'GEMINI_NOT_CONFIGURED'
      );
    }

    return new GoogleGenAI({
      apiKey,
      httpOptions: { timeout: 25_000 },
    });
  }

  private mapError(err: unknown): never {
    if (err instanceof AiProviderError) {
      throw err;
    }

    const status =
      typeof (err as { status?: unknown })?.status === 'number'
        ? (err as { status: number }).status
        : 0;
    const message = err instanceof Error ? err.message : String(err);

    if (status === 429 || message.includes('429') || message.includes('RESOURCE_EXHAUSTED')) {
      throw new AiProviderError(
        'Gemini Free Tier rate limit reached. Please try again later.',
        429,
        'GEMINI_RATE_LIMITED'
      );
    }

    throw new AiProviderError('Unable to reach Gemini API right now.', 502, 'GEMINI_UPSTREAM_ERROR');
  }

  async generateStructuredAdvice(req: StructuredAdviceRequest): Promise<StructuredAdviceResult> {
    const ai = this.createClient();
    const model = this.getConfiguredModel();

    try {
      const interaction = await ai.interactions.create({
        model,
        system_instruction: buildStructuredSystemInstruction(req.language, req.action),
        input: buildStructuredUserInput(req),
        store: false,
        generation_config: {
          temperature: 0.3,
          max_output_tokens: 800,
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: ADVISOR_RESPONSE_SCHEMA,
        },
      });

      const text = interaction.output_text;
      if (!text) {
        throw new AiProviderError('Empty response from Gemini', 502, 'EMPTY_AI_OUTPUT');
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        throw new AiProviderError('Non-JSON response from Gemini', 502, 'INVALID_AI_OUTPUT');
      }

      return {
        provider: this.id,
        model,
        advice: normalizeAdvice(parsed),
      };
    } catch (err) {
      this.mapError(err);
    }
  }

  async generateChatReply(req: ChatReplyRequest): Promise<ChatReplyResult> {
    const ai = this.createClient();
    const model = this.getConfiguredModel();
    const turns = buildChatTurnsWithLiveContext(req);

    const steps = turns.map((turn) => ({
      type: turn.role === 'user' ? ('user_input' as const) : ('model_output' as const),
      content: [{ type: 'text' as const, text: turn.content }],
    }));

    try {
      const interaction = await ai.interactions.create({
        model,
        system_instruction: buildChatSystemInstruction(req.language),
        input: steps,
        store: false,
        generation_config: {
          temperature: 0.4,
          max_output_tokens: 900,
        },
      });

      return {
        provider: this.id,
        model,
        reply: normalizeChatReply(interaction.output_text),
      };
    } catch (err) {
      this.mapError(err);
    }
  }
}
