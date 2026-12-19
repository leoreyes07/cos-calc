import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from '@supabase/supabase-js';
import { evaluateCors } from './cors.ts';
import {
  buildBusinessProfileSummary,
  buildDishFinancialSummary,
  buildMenuFinancialSummary,
  buildSalesSummaryContext,
  DEFAULT_EXCHANGE_RATE,
  type BusinessProfileSummary,
  type CurrencyCode,
  type DishRecord,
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
import {
  generateFinancialAdvice,
  GeminiProviderError,
  getConfiguredGeminiModel,
} from './geminiClient.ts';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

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
  if (action !== 'analyze_dish' && action !== 'menu_summary' && action !== 'market_strategy') {
    return jsonResponse(
      { error: 'Invalid action. Supported: analyze_dish, menu_summary, market_strategy' },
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
    const ingredientsQuery = supabase
      .from('ingredients')
      .select('id, name, purchase_price, purchase_qty, purchase_unit');

    const dishesQuery =
      action === 'analyze_dish'
        ? supabase
            .from('dishes')
            .select('id, name, sale_price, dish_items(ingredient_id, quantity)')
            .eq('id', dishId)
            .maybeSingle()
        : supabase
            .from('dishes')
            .select('id, name, sale_price, created_at, dish_items(ingredient_id, quantity)')
            .order('created_at', { ascending: false });

    const profileQuery = supabase
      .from('business_profiles')
      .select('business_type, city, country, operation_model, target_segment, local_notes')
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

    const [ingredientsResult, dishesResult, profileResult, salesResult] = await Promise.all([
      ingredientsQuery,
      dishesQuery,
      profileQuery,
      salesQuery,
    ]);
    if (ingredientsResult.error) throw ingredientsResult.error;
    if (dishesResult.error) throw dishesResult.error;
    if (profileResult.error) throw profileResult.error;
    if (salesResult.error) throw salesResult.error;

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

    const ingredients: IngredientRecord[] = (ingredientsResult.data ?? []).map((row) => ({
      id: row.id,
      name: row.name,
      purchasePrice: Number(row.purchase_price),
      purchaseQty: Number(row.purchase_qty),
      purchaseUnit: row.purchase_unit,
    }));

    let financials;
    if (action === 'analyze_dish') {
      const row = dishesResult.data;
      if (!row) {
        return jsonResponse({ error: 'Dish not found' }, 404, corsHeaders);
      }

      const dish: DishRecord = {
        id: row.id,
        name: row.name,
        salePrice: row.sale_price !== null ? Number(row.sale_price) : null,
        items: (row.dish_items ?? []).map((item: { ingredient_id: string | null; quantity: number }) => ({
          ingredientId: item.ingredient_id,
          quantity: Number(item.quantity),
        })),
      };

      financials = buildDishFinancialSummary(dish, ingredients, currency, DEFAULT_EXCHANGE_RATE);
    } else {
      const dishes: DishRecord[] = (dishesResult.data ?? []).map((row) => ({
        id: row.id,
        name: row.name,
        salePrice: row.sale_price !== null ? Number(row.sale_price) : null,
        items: (row.dish_items ?? []).map((item: { ingredient_id: string | null; quantity: number }) => ({
          ingredientId: item.ingredient_id,
          quantity: Number(item.quantity),
        })),
      }));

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

      financials = buildMenuFinancialSummary(dishes, ingredients, currency, DEFAULT_EXCHANGE_RATE);
    }

    const businessContext: BusinessProfileSummary | { businessType: string } | null =
      action === 'market_strategy'
        ? businessProfile
        : businessProfile
          ? { businessType: businessProfile.businessType }
          : null;

    const configuredModel = getConfiguredGeminiModel();
    const hashInput: Record<string, unknown> = {
      version: 1,
      action,
      language,
      currency,
      model: configuredModel,
      financials,
    };
    if (businessContext) {
      hashInput.businessContext = businessContext;
    }
    if (salesSummary) {
      hashInput.salesSummary = salesSummary;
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

    const { model, advice } = await generateFinancialAdvice({
      action: action as AdvisorAction,
      language,
      financials,
      businessContext,
      salesSummary,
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
        model,
        financials,
        advice,
        remainingToday: Math.max(0, rateLimit.remainingToday - 1),
      },
      200,
      corsHeaders
    );
  } catch (err) {
    if (err instanceof GeminiProviderError) {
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
