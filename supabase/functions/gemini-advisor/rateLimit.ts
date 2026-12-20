import type { SupabaseClient } from '@supabase/supabase-js';
import type { CurrencyCode } from './calculations.ts';

export type AdvisorAction = 'analyze_dish' | 'menu_summary' | 'market_strategy' | 'chat';
export type AdvisorLanguage = 'en' | 'es';

export const MAX_REQUESTS_PER_MINUTE = 5;
export const MAX_REQUESTS_PER_DAY = 30;
const CACHE_TTL_DAYS = 7;

export async function sha256Hex(payload: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

export async function getCachedAdvice(
  supabase: SupabaseClient,
  params: {
    action: AdvisorAction;
    language: AdvisorLanguage;
    currency: CurrencyCode;
    contextHash: string;
  }
) {
  const nowIso = new Date().toISOString();
  const { data, error } = await supabase
    .from('ai_response_cache')
    .select('model, response_json, expires_at')
    .eq('action', params.action)
    .eq('language', params.language)
    .eq('currency', params.currency)
    .eq('context_hash', params.contextHash)
    .gt('expires_at', nowIso)
    .maybeSingle();

  if (error) throw error;
  return data;
}

export async function checkRateLimit(supabase: SupabaseClient) {
  const now = Date.now();
  const oneMinuteAgo = new Date(now - 60_000).toISOString();
  const oneDayAgo = new Date(now - 86_400_000).toISOString();

  const [minuteResult, dayResult] = await Promise.all([
    supabase
      .from('ai_usage_logs')
      .select('id', { count: 'exact', head: true })
      .eq('cache_hit', false)
      .gte('created_at', oneMinuteAgo),
    supabase
      .from('ai_usage_logs')
      .select('id', { count: 'exact', head: true })
      .eq('cache_hit', false)
      .gte('created_at', oneDayAgo),
  ]);

  if (minuteResult.error) throw minuteResult.error;
  if (dayResult.error) throw dayResult.error;

  const minuteCount = minuteResult.count ?? 0;
  const dayCount = dayResult.count ?? 0;

  if (minuteCount >= MAX_REQUESTS_PER_MINUTE) {
    return {
      allowed: false,
      retryAfterSeconds: 60,
      reason: 'minute_limit' as const,
      remainingToday: Math.max(0, MAX_REQUESTS_PER_DAY - dayCount),
    };
  }

  if (dayCount >= MAX_REQUESTS_PER_DAY) {
    return {
      allowed: false,
      retryAfterSeconds: 3600,
      reason: 'daily_limit' as const,
      remainingToday: 0,
    };
  }

  return {
    allowed: true,
    retryAfterSeconds: 0,
    reason: null,
    remainingToday: Math.max(0, MAX_REQUESTS_PER_DAY - dayCount),
  };
}

export async function recordUsage(
  supabase: SupabaseClient,
  params: {
    action: AdvisorAction;
    model: string;
    cacheHit: boolean;
  }
) {
  const { error } = await supabase.from('ai_usage_logs').insert({
    action: params.action,
    model: params.model,
    cache_hit: params.cacheHit,
  });

  if (error) {
    console.error('Failed to record ai_usage_logs:', error.message);
  }
}

export async function saveCachedAdvice(
  supabase: SupabaseClient,
  params: {
    userId: string;
    action: AdvisorAction;
    language: AdvisorLanguage;
    currency: CurrencyCode;
    contextHash: string;
    model: string;
    responseJson: unknown;
  }
) {
  const expiresAt = new Date(Date.now() + CACHE_TTL_DAYS * 86_400_000).toISOString();

  const { error } = await supabase.from('ai_response_cache').upsert(
    {
      user_id: params.userId,
      action: params.action,
      language: params.language,
      currency: params.currency,
      context_hash: params.contextHash,
      model: params.model,
      response_json: params.responseJson,
      expires_at: expiresAt,
    },
    { onConflict: 'user_id,action,language,currency,context_hash' }
  );

  if (error) {
    console.error('Failed to persist ai_response_cache:', error.message);
  }
}
