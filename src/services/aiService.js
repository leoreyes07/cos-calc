import { supabase } from '../lib/supabase';
import { normalizeAdvisorResponse, extractAdvisorError } from './aiAdvisorParser';
import { normalizeChatResponse } from '../utils/chatHelpers';

export { normalizeAdvisorResponse, extractAdvisorError, normalizeChatResponse };

export class AdvisorRequestError extends Error {
  constructor({ message, status, code, retryAfterSeconds }) {
    super(message);
    this.name = 'AdvisorRequestError';
    this.status = status;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

async function invokeGeminiAdvisor(body) {
  const { data, error } = await supabase.functions.invoke('gemini-advisor', { body });

  if (error) {
    const details = await extractAdvisorError(error);
    throw new AdvisorRequestError(details);
  }

  return normalizeAdvisorResponse(data);
}

export function requestDishAdvice({ dishId, currency, language }) {
  return invokeGeminiAdvisor({
    action: 'analyze_dish',
    dishId,
    currency,
    language,
  });
}

export function requestMenuSummary({ currency, language }) {
  return invokeGeminiAdvisor({
    action: 'menu_summary',
    currency,
    language,
  });
}

export function requestMarketStrategy({ currency, language }) {
  return invokeGeminiAdvisor({
    action: 'market_strategy',
    currency,
    language,
  });
}

export async function sendChatMessage({ sessionId, sessionTitle, message, currency, language }) {
  const body = {
    action: 'chat',
    message,
    currency,
    language,
  };

  if (sessionId) {
    body.sessionId = sessionId;
  }

  if (sessionTitle) {
    body.sessionTitle = sessionTitle;
  }

  const { data, error } = await supabase.functions.invoke('gemini-advisor', { body });

  if (error) {
    const details = await extractAdvisorError(error);
    throw new AdvisorRequestError(details);
  }

  return normalizeChatResponse(data);
}
