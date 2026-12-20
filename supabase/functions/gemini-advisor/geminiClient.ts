import { DEFAULT_GEMINI_MODEL } from './providers/geminiAdapter.ts';
import { getActiveAiProvider } from './providers/registry.ts';
import {
  AiProviderError,
  type AdvisorAdvice,
  type ChatReplyRequest,
  type ChatReplyResult,
  type StructuredAdviceRequest,
  type StructuredAdviceResult,
} from './providers/types.ts';

export { DEFAULT_GEMINI_MODEL, AiProviderError as GeminiProviderError, getActiveAiProvider };
export type { AdvisorAdvice, ChatReplyRequest, ChatReplyResult, StructuredAdviceRequest, StructuredAdviceResult };

export function getConfiguredGeminiModel(): string {
  return getActiveAiProvider().getConfiguredModel();
}

export function generateFinancialAdvice(
  params: StructuredAdviceRequest
): Promise<StructuredAdviceResult> {
  return getActiveAiProvider().generateStructuredAdvice(params);
}

export function generateAdvisorChatReply(
  params: ChatReplyRequest
): Promise<ChatReplyResult> {
  return getActiveAiProvider().generateChatReply(params);
}
