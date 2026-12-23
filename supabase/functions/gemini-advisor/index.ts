import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from '@supabase/supabase-js';
import { evaluateCors } from './cors.ts';
import {
  buildBusinessProfileSummary,
  buildDishFinancialSummary,
  buildFixedExpensesBreakEvenContext,
  buildMenuFinancialSummary,
  buildSalesSummaryContext,
  getSafeExchangeRate,
  getSafeOperatingDays,
  normalizeSupplyType,
  sanitizeText,
  type BusinessProfileSummary,
  type CurrencyCode,
  type DishRecord,
  type FixedExpensesBreakEvenContext,
  type IngredientRecord,
  type SalesSummaryContext,
} from './calculations.ts';
import {
  checkRateLimit,
  getCachedAdvice,
  recordUsage,
  saveCachedAdvice,
  sha256Hex,
  type AdvisorAction,
  type AdvisorLanguage,
} from './rateLimit.ts';
import { getActiveAiProvider } from './providers/registry.ts';
import { AiProviderError, type ChatTurn } from './providers/types.ts';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_CHAT_MESSAGE_LENGTH = 1000;
const MAX_CHAT_TITLE_LENGTH = 120;
const CHAT_HISTORY_WINDOW = 10;

function jsonResponse(
  body: unknown,
  status: number,
  corsHeaders: Record<string, string>,
  extraHeaders: Record<string, string> = {}
) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      ...extraHeaders,
      'Content-Type': 'application/json',
    },
  });
}

function getSupabasePublicKey(): string {
  const anonKey = (Deno.env.get('SUPABASE_ANON_KEY') ?? '').trim();
  if (anonKey) return anonKey;

  const publishableKey = (Deno.env.get('SUPABASE_PUBLISHABLE_KEY') ?? '').trim();
  if (publishableKey) return publishableKey;

  const keysJson = (Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') ?? '').trim();
  if (keysJson) {
    try {
      const parsed = JSON.parse(keysJson) as Record<string, string>;
      if (parsed.default) return parsed.default;
    } catch {
      // Ignore malformed JSON and fall through
    }
  }

  return '';
}

function deriveSessionTitle(rawTitle: unknown, message: string): string {
  const explicit = sanitizeText(rawTitle, MAX_CHAT_TITLE_LENGTH);
  if (explicit) return explicit;
  const fromMessage = sanitizeText(message, 60);
  return fromMessage || 'Financial chat';
}

function mapIngredientRows(rows: Array<Record<string, unknown>> | null): IngredientRecord[] {
  return (rows ?? []).map((row) => ({
    id: String(row.id),
    name: String(row.name ?? ''),
    supplyType: normalizeSupplyType(row.supply_type),
    purchasePrice: Number(row.purchase_price),
    purchaseQty: Number(row.purchase_qty),
    purchaseUnit: String(row.purchase_unit ?? 'u'),
  }));
}

function mapDishRows(rows: Array<Record<string, unknown>> | null): DishRecord[] {
  return (rows ?? []).map((row) => ({
    id: String(row.id),
    name: String(row.name ?? ''),
    itemType: row.item_type === 'resale' ? 'resale' : 'recipe',
    purchasePrice:
      row.purchase_price !== null && row.purchase_price !== undefined
        ? Number(row.purchase_price)
        : null,
    purchaseQty:
      row.purchase_qty !== null && row.purchase_qty !== undefined
        ? Number(row.purchase_qty)
        : null,
    salePrice: row.sale_price !== null && row.sale_price !== undefined ? Number(row.sale_price) : null,
    items: (Array.isArray(row.dish_items) ? row.dish_items : []).map(
      (item: { ingredient_id: string | null; quantity: number }) => ({
        ingredientId: item.ingredient_id,
        quantity: Number(item.quantity),
      })
    ),
  }));
}

Deno.serve(async (req: Request) => {
  const { allowed: originAllowed, headers: corsHeaders } = evaluateCors(req);

  if (!originAllowed) {
    return jsonResponse({ error: 'Origin not allowed' }, 403, corsHeaders);
  }

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405, corsHeaders);
  }

  const authHeader = req.headers.get('Authorization') ?? '';
  if (!authHeader.startsWith('Bearer ')) {
    return jsonResponse({ error: 'Missing Authorization header' }, 401, corsHeaders);
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return jsonResponse({ error: 'Invalid Authorization token' }, 401, corsHeaders);
  }

  const supabaseUrl = (Deno.env.get('SUPABASE_URL') ?? '').trim();
  const supabaseKey = getSupabasePublicKey();
  if (!supabaseUrl || !supabaseKey) {
    return jsonResponse({ error: 'Supabase runtime environment is incomplete' }, 500, corsHeaders);
  }

  const supabase = createClient(supabaseUrl, supabaseKey, {
    global: {
      headers: { Authorization: authHeader },
    },
  });

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser(token);

  if (authError || !user) {
    return jsonResponse({ error: 'Unauthorized' }, 401, corsHeaders);
  }

  let body: Record<string, unknown>;
  try {
    const parsed = await req.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return jsonResponse({ error: 'Invalid JSON request body' }, 400, corsHeaders);
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: 'Malformed JSON request body' }, 400, corsHeaders);
  }

  const action = body.action;
  if (
    action !== 'analyze_dish' &&
    action !== 'menu_summary' &&
    action !== 'market_strategy' &&
    action !== 'chat'
  ) {
    return jsonResponse(
      { error: 'Invalid action. Supported: analyze_dish, menu_summary, market_strategy, chat' },
      400,
      corsHeaders
    );
  }

  let language: AdvisorLanguage = 'en';
  if (body.language !== undefined) {
    if (body.language !== 'en' && body.language !== 'es') {
      return jsonResponse({ error: 'Invalid language. Supported: en, es' }, 400, corsHeaders);
    }
    language = body.language;
  }

  let currency: CurrencyCode = 'USD';
  if (body.currency !== undefined) {
    if (body.currency !== 'USD' && body.currency !== 'NIO') {
      return jsonResponse({ error: 'Invalid currency. Supported: USD, NIO' }, 400, corsHeaders);
    }
    currency = body.currency;
  }

  const dishId = typeof body.dishId === 'string' ? body.dishId.trim() : '';

  if (action === 'analyze_dish' && !UUID_REGEX.test(dishId)) {
    return jsonResponse({ error: 'Valid dishId UUID is required for analyze_dish' }, 400, corsHeaders);
  }

  try {
    const activeProvider = getActiveAiProvider();

    if (action === 'chat') {
      const rawMessage = typeof body.message === 'string' ? body.message.trim() : '';
      if (!rawMessage || rawMessage.length > MAX_CHAT_MESSAGE_LENGTH) {
        return jsonResponse(
          {
            error: `Chat message must be between 1 and ${MAX_CHAT_MESSAGE_LENGTH} characters`,
            code: 'INVALID_CHAT_MESSAGE',
          },
          400,
          corsHeaders
        );
      }

      const requestedSessionId =
        typeof body.sessionId === 'string' && body.sessionId.trim() !== ''
          ? body.sessionId.trim()
          : null;

      if (requestedSessionId && !UUID_REGEX.test(requestedSessionId)) {
        return jsonResponse({ error: 'Invalid sessionId UUID' }, 400, corsHeaders);
      }

      const rateLimit = await checkRateLimit(supabase);
      if (!rateLimit.allowed) {
        return jsonResponse(
          {
            error:
              rateLimit.reason === 'minute_limit'
                ? 'Too many AI requests per minute. Please wait a moment.'
                : 'Daily AI request limit reached. Please try again tomorrow.',
            code: 'RATE_LIMIT_EXCEEDED',
            retryAfterSeconds: rateLimit.retryAfterSeconds,
            remainingToday: rateLimit.remainingToday,
          },
          429,
          corsHeaders,
          { 'Retry-After': String(rateLimit.retryAfterSeconds) }
        );
      }

      const sessionQuery = requestedSessionId
        ? supabase
            .from('ai_chat_sessions')
            .select('id, title, updated_at')
            .eq('id', requestedSessionId)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null });

      const historyQuery = requestedSessionId
        ? supabase
            .from('ai_chat_messages')
            .select('role, content, created_at')
            .eq('session_id', requestedSessionId)
            .order('created_at', { ascending: false })
            .limit(CHAT_HISTORY_WINDOW)
        : Promise.resolve({ data: [], error: null });

      const [
        sessionResult,
        historyResult,
        ingredientsResult,
        dishesResult,
        profileResult,
        salesResult,
        fixedExpensesResult,
      ] = await Promise.all([
        sessionQuery,
        historyQuery,
        supabase
          .from('ingredients')
          .select('id, name, supply_type, purchase_price, purchase_qty, purchase_unit'),
        supabase
          .from('dishes')
          .select('id, name, item_type, purchase_price, purchase_qty, sale_price, created_at, dish_items(ingredient_id, quantity)')
          .order('created_at', { ascending: false }),
        supabase
          .from('business_profiles')
          .select(
            'business_type, city, country, operation_model, target_segment, local_notes, exchange_rate, operating_days_per_month'
          )
          .maybeSingle(),
        supabase
          .from('sales_summaries')
          .select(
            'period_start, period_end, days_covered, weekday_share_pct, weekend_share_pct, peak_days, monthly_trend, product_mix, unmapped_share_pct'
          )
          .maybeSingle(),
        supabase
          .from('fixed_expenses')
          .select('category, monthly_amount, is_active'),
      ]);

      if (sessionResult.error) throw sessionResult.error;
      if (historyResult.error) throw historyResult.error;
      if (ingredientsResult.error) throw ingredientsResult.error;
      if (dishesResult.error) throw dishesResult.error;
      if (profileResult.error) throw profileResult.error;
      if (salesResult.error) throw salesResult.error;
      if (fixedExpensesResult.error) throw fixedExpensesResult.error;

      if (requestedSessionId && !sessionResult.data) {
        return jsonResponse({ error: 'Chat session not found' }, 404, corsHeaders);
      }

      const ingredients = mapIngredientRows(ingredientsResult.data);
      const dishes = mapDishRows(dishesResult.data);
      const exchangeRate = getSafeExchangeRate(profileResult.data?.exchange_rate);
      const operatingDays = getSafeOperatingDays(profileResult.data?.operating_days_per_month);
      const financials = buildMenuFinancialSummary(dishes, ingredients, currency, exchangeRate);
      const businessProfile = buildBusinessProfileSummary(profileResult.data);
      const salesSummary = buildSalesSummaryContext(salesResult.data);
      const fixedExpenses = buildFixedExpensesBreakEvenContext({
        expenseRows: fixedExpensesResult.data,
        dishes,
        ingredients,
        rawSalesProductMix: salesResult.data?.product_mix,
        currency,
        exchangeRate,
        operatingDays,
      });

      const history: ChatTurn[] = (historyResult.data ?? [])
        .slice()
        .reverse()
        .filter(
          (row): row is { role: 'user' | 'assistant'; content: string } =>
            (row.role === 'user' || row.role === 'assistant') && typeof row.content === 'string'
        )
        .map((row) => ({ role: row.role, content: row.content }));

      const { provider, model, reply } = await activeProvider.generateChatReply({
        language,
        history,
        message: rawMessage,
        financials,
        businessProfile,
        salesSummary,
        fixedExpenses,
      });

      let activeSession = sessionResult.data;
      if (!activeSession) {
        const title = deriveSessionTitle(body.sessionTitle, rawMessage);
        const { data: createdSession, error: createSessionError } = await supabase
          .from('ai_chat_sessions')
          .insert({
            user_id: user.id,
            title,
          })
          .select('id, title, updated_at')
          .single();

        if (createSessionError) throw createSessionError;
        activeSession = createdSession;
      }

      const { data: insertedUserMsg, error: userMsgError } = await supabase
        .from('ai_chat_messages')
        .insert({
          session_id: activeSession.id,
          user_id: user.id,
          role: 'user',
          content: rawMessage,
        })
        .select('id, role, content, provider, model, created_at')
        .single();

      if (userMsgError) throw userMsgError;

      const { data: insertedAssistantMsg, error: assistantMsgError } = await supabase
        .from('ai_chat_messages')
        .insert({
          session_id: activeSession.id,
          user_id: user.id,
          role: 'assistant',
          content: reply,
          provider,
          model,
        })
        .select('id, role, content, provider, model, created_at')
        .single();

      if (assistantMsgError) throw assistantMsgError;

      await recordUsage(supabase, {
        action: 'chat',
        model,
        cacheHit: false,
      });

      return jsonResponse(
        {
          provider,
          model,
          session: {
            id: activeSession.id,
            title: activeSession.title,
            updatedAt: insertedAssistantMsg.created_at,
          },
          userMessage: {
            id: insertedUserMsg.id,
            role: insertedUserMsg.role,
            content: insertedUserMsg.content,
            provider: insertedUserMsg.provider,
            model: insertedUserMsg.model,
            createdAt: insertedUserMsg.created_at,
          },
          assistantMessage: {
            id: insertedAssistantMsg.id,
            role: insertedAssistantMsg.role,
            content: insertedAssistantMsg.content,
            provider: insertedAssistantMsg.provider,
            model: insertedAssistantMsg.model,
            createdAt: insertedAssistantMsg.created_at,
          },
          remainingToday: Math.max(0, rateLimit.remainingToday - 1),
        },
        200,
        corsHeaders
      );
    }

    const ingredientsQuery = supabase
      .from('ingredients')
      .select('id, name, supply_type, purchase_price, purchase_qty, purchase_unit');

    const dishesQuery =
      action === 'analyze_dish'
        ? supabase
            .from('dishes')
            .select('id, name, item_type, purchase_price, purchase_qty, sale_price, dish_items(ingredient_id, quantity)')
            .eq('id', dishId)
            .maybeSingle()
        : supabase
            .from('dishes')
            .select('id, name, item_type, purchase_price, purchase_qty, sale_price, created_at, dish_items(ingredient_id, quantity)')
            .order('created_at', { ascending: false });

    const profileQuery = supabase
      .from('business_profiles')
      .select(
        'business_type, city, country, operation_model, target_segment, local_notes, exchange_rate, operating_days_per_month'
      )
      .maybeSingle();

    const salesQuery =
      action === 'market_strategy'
        ? supabase
            .from('sales_summaries')
            .select(
              'period_start, period_end, days_covered, weekday_share_pct, weekend_share_pct, peak_days, monthly_trend, product_mix, unmapped_share_pct'
            )
            .maybeSingle()
        : Promise.resolve({ data: null, error: null });

    const fixedExpensesQuery =
      action === 'market_strategy'
        ? supabase
            .from('fixed_expenses')
            .select('category, monthly_amount, is_active')
        : Promise.resolve({ data: null, error: null });

    const [
      ingredientsResult,
      dishesResult,
      profileResult,
      salesResult,
      fixedExpensesResult,
    ] = await Promise.all([
      ingredientsQuery,
      dishesQuery,
      profileQuery,
      salesQuery,
      fixedExpensesQuery,
    ]);
    if (ingredientsResult.error) throw ingredientsResult.error;
    if (dishesResult.error) throw dishesResult.error;
    if (profileResult.error) throw profileResult.error;
    if (salesResult.error) throw salesResult.error;
    if (fixedExpensesResult.error) throw fixedExpensesResult.error;

    const businessProfile = buildBusinessProfileSummary(profileResult.data);
    const salesSummary: SalesSummaryContext | null =
      action === 'market_strategy' ? buildSalesSummaryContext(salesResult.data) : null;

    if (action === 'market_strategy' && !businessProfile) {
      return jsonResponse(
        {
          error: 'Please complete your business profile before requesting market strategy advice.',
          code: 'BUSINESS_PROFILE_REQUIRED',
        },
        400,
        corsHeaders
      );
    }

    const ingredients = mapIngredientRows(ingredientsResult.data);
    const exchangeRate = getSafeExchangeRate(profileResult.data?.exchange_rate);
    const operatingDays = getSafeOperatingDays(profileResult.data?.operating_days_per_month);

    let financials;
    let fixedExpenses: FixedExpensesBreakEvenContext | null = null;
    if (action === 'analyze_dish') {
      const row = dishesResult.data;
      if (!row) {
        return jsonResponse({ error: 'Dish not found' }, 404, corsHeaders);
      }

      const dish: DishRecord = {
        id: row.id,
        name: row.name,
        itemType: row.item_type === 'resale' ? 'resale' : 'recipe',
        purchasePrice:
          row.purchase_price !== null && row.purchase_price !== undefined
            ? Number(row.purchase_price)
            : null,
        purchaseQty:
          row.purchase_qty !== null && row.purchase_qty !== undefined
            ? Number(row.purchase_qty)
            : null,
        salePrice: row.sale_price !== null ? Number(row.sale_price) : null,
        items: (row.dish_items ?? []).map((item: { ingredient_id: string | null; quantity: number }) => ({
          ingredientId: item.ingredient_id,
          quantity: Number(item.quantity),
        })),
      };

      financials = buildDishFinancialSummary(dish, ingredients, currency, exchangeRate);
    } else {
      const dishes = mapDishRows(dishesResult.data);

      if (dishes.length === 0) {
        return jsonResponse(
          {
            error:
              action === 'market_strategy'
                ? 'No dishes available for market strategy analysis'
                : 'No dishes available to summarize',
          },
          400,
          corsHeaders
        );
      }

      financials = buildMenuFinancialSummary(dishes, ingredients, currency, exchangeRate);
      if (action === 'market_strategy') {
        fixedExpenses = buildFixedExpensesBreakEvenContext({
          expenseRows: fixedExpensesResult.data,
          dishes,
          ingredients,
          rawSalesProductMix: salesResult.data?.product_mix,
          currency,
          exchangeRate,
          operatingDays,
        });
      }
    }

    const businessContext: BusinessProfileSummary | { businessType: string } | null =
      action === 'market_strategy'
        ? businessProfile
        : businessProfile
          ? { businessType: businessProfile.businessType }
          : null;

    const configuredModel = activeProvider.getConfiguredModel();
    const hashInput: Record<string, unknown> = {
      version: 1,
      action,
      language,
      currency,
      model: configuredModel,
      financials,
    };
    if (activeProvider.id !== 'gemini') {
      hashInput.provider = activeProvider.id;
    }
    if (businessContext) {
      hashInput.businessContext = businessContext;
    }
    if (salesSummary) {
      hashInput.salesSummary = salesSummary;
    }
    if (fixedExpenses) {
      hashInput.fixedExpenses = fixedExpenses;
    }
    const contextHash = await sha256Hex(hashInput);

    const cached = await getCachedAdvice(supabase, {
      action: action as AdvisorAction,
      language,
      currency,
      contextHash,
    });

    if (cached) {
      await recordUsage(supabase, {
        action: action as AdvisorAction,
        model: cached.model,
        cacheHit: true,
      });

      return jsonResponse(
        {
          cached: true,
          provider: activeProvider.id,
          model: cached.model,
          financials,
          advice: cached.response_json,
        },
        200,
        corsHeaders
      );
    }

    const rateLimit = await checkRateLimit(supabase);
    if (!rateLimit.allowed) {
      return jsonResponse(
        {
          error:
            rateLimit.reason === 'minute_limit'
              ? 'Too many AI requests per minute. Please wait a moment.'
              : 'Daily AI request limit reached. Please try again tomorrow.',
          code: 'RATE_LIMIT_EXCEEDED',
          retryAfterSeconds: rateLimit.retryAfterSeconds,
          remainingToday: rateLimit.remainingToday,
        },
        429,
        corsHeaders,
        { 'Retry-After': String(rateLimit.retryAfterSeconds) }
      );
    }

    const { provider, model, advice } = await activeProvider.generateStructuredAdvice({
      action: action as Exclude<AdvisorAction, 'chat'>,
      language,
      financials,
      businessContext,
      salesSummary,
      fixedExpenses,
    });

    await Promise.all([
      saveCachedAdvice(supabase, {
        userId: user.id,
        action: action as AdvisorAction,
        language,
        currency,
        contextHash,
        model,
        responseJson: advice,
      }),
      recordUsage(supabase, {
        action: action as AdvisorAction,
        model,
        cacheHit: false,
      }),
    ]);

    return jsonResponse(
      {
        cached: false,
        provider,
        model,
        financials,
        advice,
        remainingToday: Math.max(0, rateLimit.remainingToday - 1),
      },
      200,
      corsHeaders
    );
  } catch (err) {
    if (err instanceof AiProviderError) {
      return jsonResponse(
        { error: err.message, code: err.code },
        err.status,
        corsHeaders
      );
    }

    console.error('gemini-advisor error:', err);
    return jsonResponse({ error: 'Unexpected error processing AI request' }, 500, corsHeaders);
  }
});
