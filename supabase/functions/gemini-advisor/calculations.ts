export const UNITS: Record<string, { label: string; base: string; factor: number }> = {
  g: { label: 'Grams (g)', base: 'g', factor: 1 },
  kg: { label: 'Kilograms (kg)', base: 'g', factor: 1000 },
  ml: { label: 'Milliliters (ml)', base: 'ml', factor: 1 },
  l: { label: 'Liters (L)', base: 'ml', factor: 1000 },
  u: { label: 'Unit (u)', base: 'u', factor: 1 },
};

export const CURRENCIES: Record<'USD' | 'NIO', { code: 'USD' | 'NIO'; symbol: string; label: string }> = {
  USD: { code: 'USD', symbol: '$', label: 'USD ($)' },
  NIO: { code: 'NIO', symbol: 'C$', label: 'NIO (C$)' },
};

export const DEFAULT_EXCHANGE_RATE = 36.62;

export type CurrencyCode = 'USD' | 'NIO';

export interface IngredientRecord {
  id: string;
  name: string;
  purchasePrice: number;
  purchaseQty: number;
  purchaseUnit: string;
}

export interface DishItemRecord {
  ingredientId: string | null;
  quantity: number;
}

export interface DishRecord {
  id: string;
  name: string;
  salePrice: number | null;
  items: DishItemRecord[];
}

export interface DishItemSummary {
  name: string;
  quantity: number;
  unit: string;
  cost: number;
}

export interface DishFinancialSummary {
  dishName: string;
  currency: CurrencyCode;
  totalCost: number;
  salePrice: number | null;
  profit: number | null;
  marginPercent: number | null;
  items: DishItemSummary[];
}

export interface MenuFinancialSummary {
  currency: CurrencyCode;
  ingredientCount: number;
  dishCount: number;
  averageCost: number;
  dishes: Array<{
    dishName: string;
    totalCost: number;
    salePrice: number | null;
    profit: number | null;
    marginPercent: number | null;
  }>;
}

export type OperationModel = 'storefront' | 'delivery' | 'kiosk_mall' | 'hybrid' | 'other';
export type TargetSegment = 'budget' | 'family' | 'mid_range' | 'premium' | 'other';

export interface BusinessProfileSummary {
  businessType: string;
  city: string;
  country: string;
  operationModel: OperationModel | null;
  targetSegment: TargetSegment | null;
  localNotes: string | null;
}

export interface SalesSummaryContext {
  periodStart: string;
  periodEnd: string;
  daysCovered: number;
  weekdaySharePct: number;
  weekendSharePct: number;
  peakDays: string[];
  monthlyTrend: Array<{
    month: string;
    sharePct: number;
    momChangePct: number | null;
  }>;
  productMix: Array<{
    name: string;
    matchedRecipe: boolean;
    volumeSharePct: number;
    revenueSharePct: number | null;
  }>;
  unmappedSharePct: number;
}

const VALID_WEEKDAY_CODES = new Set(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const YEAR_MONTH_RE = /^\d{4}-\d{2}$/;

const ALLOWED_OPERATION_MODELS = new Set<OperationModel>([
  'storefront',
  'delivery',
  'kiosk_mall',
  'hybrid',
  'other',
]);

const ALLOWED_TARGET_SEGMENTS = new Set<TargetSegment>([
  'budget',
  'family',
  'mid_range',
  'premium',
  'other',
]);

export function sanitizeText(value: unknown, maxLength = 100): string {
  const cleaned = String(value ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.slice(0, maxLength);
}

export function buildBusinessProfileSummary(
  row: {
    business_type?: unknown;
    city?: unknown;
    country?: unknown;
    operation_model?: unknown;
    target_segment?: unknown;
    local_notes?: unknown;
  } | null
): BusinessProfileSummary | null {
  if (!row) return null;

  const businessType = sanitizeText(row.business_type, 80);
  const city = sanitizeText(row.city, 80);
  const country = sanitizeText(row.country, 80);

  if (businessType.length < 2 || city.length < 2 || country.length < 2) {
    return null;
  }

  const rawOp = typeof row.operation_model === 'string' ? row.operation_model.trim() : '';
  const operationModel = ALLOWED_OPERATION_MODELS.has(rawOp as OperationModel)
    ? (rawOp as OperationModel)
    : null;

  const rawSeg = typeof row.target_segment === 'string' ? row.target_segment.trim() : '';
  const targetSegment = ALLOWED_TARGET_SEGMENTS.has(rawSeg as TargetSegment)
    ? (rawSeg as TargetSegment)
    : null;

  const cleanedNotes = sanitizeText(row.local_notes, 300);
  const localNotes = cleanedNotes ? cleanedNotes : null;

  return {
    businessType,
    city,
    country,
    operationModel,
    targetSegment,
    localNotes,
  };
}

function clampPct(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return roundTo(Math.min(100, Math.max(0, num)), 2);
}

export function buildSalesSummaryContext(
  row: {
    period_start?: unknown;
    period_end?: unknown;
    days_covered?: unknown;
    weekday_share_pct?: unknown;
    weekend_share_pct?: unknown;
    peak_days?: unknown;
    monthly_trend?: unknown;
    product_mix?: unknown;
    unmapped_share_pct?: unknown;
  } | null
): SalesSummaryContext | null {
  if (!row) return null;

  const periodStart = typeof row.period_start === 'string' ? row.period_start.trim() : '';
  const periodEnd = typeof row.period_end === 'string' ? row.period_end.trim() : '';
  const daysCovered = Math.round(Number(row.days_covered));

  if (
    !ISO_DATE_RE.test(periodStart) ||
    !ISO_DATE_RE.test(periodEnd) ||
    !Number.isFinite(daysCovered) ||
    daysCovered < 1
  ) {
    return null;
  }

  const weekdaySharePct = clampPct(row.weekday_share_pct);
  const weekendSharePct = clampPct(row.weekend_share_pct);
  const unmappedSharePct = clampPct(row.unmapped_share_pct);

  const peakDays = Array.isArray(row.peak_days)
    ? Array.from(
        new Set(
          row.peak_days.filter(
            (day): day is string => typeof day === 'string' && VALID_WEEKDAY_CODES.has(day)
          )
        )
      ).slice(0, 7)
    : [];

  const monthlyTrend = Array.isArray(row.monthly_trend)
    ? row.monthly_trend
        .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
        .map((item) => {
          const month = typeof item.month === 'string' ? item.month.trim() : '';
          if (!YEAR_MONTH_RE.test(month)) return null;
          const rawMom = item.momChangePct;
          const momChangePct =
            rawMom !== null && rawMom !== undefined && Number.isFinite(Number(rawMom))
              ? roundTo(Number(rawMom), 1)
              : null;
          return {
            month,
            sharePct: clampPct(item.sharePct),
            momChangePct,
          };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null)
        .slice(-24)
    : [];

  const productMix = Array.isArray(row.product_mix)
    ? row.product_mix
        .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
        .map((item) => {
          const name = sanitizeText(item.name, 80);
          if (!name) return null;
          const rawRev = item.revenueSharePct;
          const revenueSharePct =
            rawRev !== null && rawRev !== undefined && Number.isFinite(Number(rawRev))
              ? clampPct(rawRev)
              : null;
          return {
            name,
            matchedRecipe: typeof item.dishId === 'string' && item.dishId.trim().length > 0,
            volumeSharePct: clampPct(item.volumeSharePct),
            revenueSharePct,
          };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null)
        .slice(0, 25)
    : [];

  return {
    periodStart,
    periodEnd,
    daysCovered: Math.min(3660, daysCovered),
    weekdaySharePct,
    weekendSharePct,
    peakDays,
    monthlyTrend,
    productMix,
    unmappedSharePct,
  };
}

export function getSafeExchangeRate(exchangeRate: unknown): number {
  const rate = Number(exchangeRate);
  return Number.isFinite(rate) && rate > 0 ? rate : DEFAULT_EXCHANGE_RATE;
}

export function convertFromBase(
  amount: number,
  currency: CurrencyCode = 'USD',
  exchangeRate = DEFAULT_EXCHANGE_RATE
): number {
  const numericAmount = Number(amount);
  if (currency === 'NIO') {
    return numericAmount * getSafeExchangeRate(exchangeRate);
  }
  return numericAmount;
}

export function getBaseUnit(purchaseUnit: string): string {
  return UNITS[purchaseUnit]?.base || 'u';
}

export function getUnitCost(ingredient: IngredientRecord): number {
  const factor = UNITS[ingredient.purchaseUnit]?.factor || 1;
  const totalBaseQty = Number(ingredient.purchaseQty) * factor;
  if (!totalBaseQty || totalBaseQty <= 0) return 0;
  return Number(ingredient.purchasePrice) / totalBaseQty;
}

export function roundTo(value: number, decimals = 2): number {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  const factor = 10 ** decimals;
  const scaled = Math.abs(numeric) * factor;
  if (!Number.isFinite(scaled) || scaled >= 2 ** 51) {
    return Object.is(numeric, -0) ? 0 : numeric;
  }
  const rounded =
    (Math.sign(numeric) * Math.round(scaled + Number.EPSILON * Math.max(1, scaled))) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function calculateDishCost(dish: DishRecord, ingredients: IngredientRecord[]) {
  const breakdown = dish.items.map((item) => {
    const rawQty = Number(item.quantity);
    const safeQty = Number.isFinite(rawQty) && rawQty > 0 ? rawQty : 0;
    const ingredient = ingredients.find((ing) => ing.id === item.ingredientId);
    if (!ingredient) {
      return {
        name: 'Deleted ingredient',
        quantity: safeQty,
        unit: '',
        cost: 0,
      };
    }

    const unitCost = getUnitCost(ingredient);
    const cost = unitCost * safeQty;

    return {
      name: sanitizeText(ingredient.name, 80),
      quantity: safeQty,
      unit: getBaseUnit(ingredient.purchaseUnit),
      cost,
    };
  });

  const totalCost = breakdown.reduce((sum, item) => sum + item.cost, 0);
  return { totalCost, breakdown };
}

export function calculateDishProfit(totalCost: number, salePrice: number | null) {
  const numericSalePrice = Number(salePrice);
  if (
    salePrice === null ||
    salePrice === undefined ||
    !Number.isFinite(numericSalePrice) ||
    numericSalePrice <= 0
  ) {
    return { hasSalePrice: false, salePrice: null, profit: null, margin: null };
  }

  const numericCost = Number(totalCost) || 0;
  const profit = numericSalePrice - numericCost;
  const margin = (profit / numericSalePrice) * 100;

  return {
    hasSalePrice: true,
    salePrice: numericSalePrice,
    profit,
    margin,
  };
}

export function buildDishFinancialSummary(
  dish: DishRecord,
  ingredients: IngredientRecord[],
  currency: CurrencyCode = 'USD',
  exchangeRate = DEFAULT_EXCHANGE_RATE
): DishFinancialSummary {
  const activeCurrency: CurrencyCode = Object.hasOwn(CURRENCIES, currency) ? currency : 'USD';
  const safeRate = getSafeExchangeRate(exchangeRate);
  const { totalCost, breakdown } = calculateDishCost(dish, ingredients);
  const pricing = calculateDishProfit(totalCost, dish.salePrice);

  return {
    dishName: sanitizeText(dish.name, 100),
    currency: activeCurrency,
    totalCost: roundTo(convertFromBase(totalCost, activeCurrency, safeRate), 2),
    salePrice: pricing.hasSalePrice
      ? roundTo(convertFromBase(pricing.salePrice!, activeCurrency, safeRate), 2)
      : null,
    profit: pricing.hasSalePrice
      ? roundTo(convertFromBase(pricing.profit!, activeCurrency, safeRate), 2)
      : null,
    marginPercent: pricing.hasSalePrice ? roundTo(pricing.margin!, 1) : null,
    items: breakdown.slice(0, 50).map((item) => ({
      name: item.name,
      quantity: item.quantity,
      unit: item.unit,
      cost: roundTo(convertFromBase(item.cost, activeCurrency, safeRate), 2),
    })),
  };
}

export function buildMenuFinancialSummary(
  dishes: DishRecord[],
  ingredients: IngredientRecord[],
  currency: CurrencyCode = 'USD',
  exchangeRate = DEFAULT_EXCHANGE_RATE
): MenuFinancialSummary {
  const activeCurrency: CurrencyCode = Object.hasOwn(CURRENCIES, currency) ? currency : 'USD';
  const safeRate = getSafeExchangeRate(exchangeRate);
  const cappedDishes = dishes.slice(0, 25);

  const rawAvgCost =
    dishes.length > 0
      ? dishes.reduce((sum, dish) => sum + calculateDishCost(dish, ingredients).totalCost, 0) /
        dishes.length
      : 0;

  return {
    currency: activeCurrency,
    ingredientCount: ingredients.length,
    dishCount: dishes.length,
    averageCost: roundTo(convertFromBase(rawAvgCost, activeCurrency, safeRate), 2),
    dishes: cappedDishes.map((dish) => {
      const summary = buildDishFinancialSummary(dish, ingredients, activeCurrency, safeRate);
      return {
        dishName: summary.dishName,
        totalCost: summary.totalCost,
        salePrice: summary.salePrice,
        profit: summary.profit,
        marginPercent: summary.marginPercent,
      };
    }),
  };
}
