import type {
  BusinessProfileSummary,
  DishFinancialSummary,
  FixedExpensesBreakEvenContext,
  MenuFinancialSummary,
  SalesSummaryContext,
} from '../calculations.ts';
import type { AdvisorAction, AdvisorLanguage } from '../rateLimit.ts';

export type ProviderId = 'gemini' | 'openai' | 'openai_compatible' | 'anthropic';

export interface AdvisorAdvice {
  summary: string;
  marginAssessment: string;
  suggestions: string[];
  pricingNote: string;
}

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface StructuredAdviceRequest {
  action: Exclude<AdvisorAction, 'chat'>;
  language: AdvisorLanguage;
  financials: DishFinancialSummary | MenuFinancialSummary;
  businessContext?: BusinessProfileSummary | { businessType: string } | null;
  salesSummary?: SalesSummaryContext | null;
  fixedExpenses?: FixedExpensesBreakEvenContext | null;
}

export interface StructuredAdviceResult {
  provider: ProviderId;
  model: string;
  advice: AdvisorAdvice;
}

export interface ChatReplyRequest {
  language: AdvisorLanguage;
  history: ChatTurn[];
  message: string;
  financials: MenuFinancialSummary;
  businessProfile?: BusinessProfileSummary | null;
  salesSummary?: SalesSummaryContext | null;
  fixedExpenses?: FixedExpensesBreakEvenContext | null;
}

export interface ChatReplyResult {
  provider: ProviderId;
  model: string;
  reply: string;
}

export interface AiProvider {
  readonly id: ProviderId;
  getConfiguredModel(): string;
  generateStructuredAdvice(req: StructuredAdviceRequest): Promise<StructuredAdviceResult>;
  generateChatReply(req: ChatReplyRequest): Promise<ChatReplyResult>;
}

export class AiProviderError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
