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
export const MAX_EXCHANGE_RATE = 1000000;
export const DEFAULT_OPERATING_DAYS = 30;
export const MIN_OPERATING_DAYS = 1;
export const MAX_OPERATING_DAYS = 31;

export type CurrencyCode = 'USD' | 'NIO';
export type ProductType = 'recipe' | 'resale';
export type SupplyType = 'ingredient' | 'packaging';

export function normalizeSupplyType(value: unknown): SupplyType {
  return value === 'packaging' ? 'packaging' : 'ingredient';
}

export interface IngredientRecord {
  id: string;
  name: string;
  supplyType?: SupplyType;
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
  itemType?: ProductType;
  purchasePrice?: number | null;
  purchaseQty?: number | null;
  salePrice: number | null;
  items: DishItemRecord[];
}

export interface DishItemSummary {
  name: string;
  supplyType?: SupplyType;
  quantity: number;
  unit: string;
  cost: number;
}

export interface DishFinancialSummary {
  dishName: string;
  itemType?: ProductType;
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
    itemType?: ProductType;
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

export type FixedExpenseCategory =
  | 'rent'
  | 'electricity'
  | 'water'
  | 'internet'
  | 'payroll'
  | 'equipment_maintenance'
  | 'cleaning_supplies'
  | 'marketing'
  | 'taxes_licenses'
  | 'other';

export interface FixedExpenseRow {
  category?: unknown;
  monthly_amount?: unknown;
  is_active?: unknown;
}

export interface FixedExpensesBreakEvenContext {
  currency: CurrencyCode;
  activeCount: number;
  pausedCount: number;
  totalMonthlyFixed: number;
  categoryBreakdown: Array<{
    category: FixedExpenseCategory;
    monthlyAmount: number;
    sharePct: number;
    count: number;
  }>;
  breakEven: {
    status: 'ready' | 'no_profitable_dishes';
    mode: 'sales_mix' | 'menu_average' | null;
    operatingDays: number;
    monthlyRevenueTarget: number | null;
    dailyRevenueTarget: number | null;
    monthlyUnitsTarget: number | null;
    dailyUnitsTarget: number | null;
    weightedContributionMargin: number | null;
    weightedMarginPct: number | null;
    matchedSalesCoveragePct: number;
  };
}

const FIXED_EXPENSE_CATEGORY_ORDER: FixedExpenseCategory[] = [
  'rent',
  'electricity',
  'water',
  'internet',
  'payroll',
  'equipment_maintenance',
  'cleaning_supplies',
  'marketing',
  'taxes_licenses',
  'other',
];

const ALLOWED_FIXED_EXPENSE_CATEGORIES = new Set<FixedExpenseCategory>(
  FIXED_EXPENSE_CATEGORY_ORDER
);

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
  if (!Number.isFinite(rate)) return DEFAULT_EXCHANGE_RATE;
  const rounded = roundTo(rate, 4);
  if (rounded <= 0 || rounded > MAX_EXCHANGE_RATE) return DEFAULT_EXCHANGE_RATE;
  return rounded;
}

export function getSafeOperatingDays(value: unknown): number {
  const num = Number(value);
  if (!Number.isInteger(num) || num < MIN_OPERATING_DAYS || num > MAX_OPERATING_DAYS) {
    return DEFAULT_OPERATING_DAYS;
  }
  return num;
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

export function isResaleProduct(dish: DishRecord): boolean {
  return dish.itemType === 'resale';
}

export function calculateResaleUnitCost(
  purchasePrice: number | null | undefined,
  purchaseQty: number | null | undefined
): number {
  const price = Number(purchasePrice);
  const qty = Number(purchaseQty);
  if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(qty) || qty <= 0) {
    return 0;
  }
  return price / qty;
}

export function calculateDishCost(dish: DishRecord, ingredients: IngredientRecord[]) {
  if (isResaleProduct(dish)) {
    return {
      totalCost: calculateResaleUnitCost(dish.purchasePrice, dish.purchaseQty),
      ingredientCost: 0,
      packagingCost: 0,
      breakdown: [],
    };
  }

  const items = Array.isArray(dish.items) ? dish.items : [];
  const breakdown = items.map((item) => {
    const rawQty = Number(item.quantity);
    const safeQty = Number.isFinite(rawQty) && rawQty > 0 ? rawQty : 0;
    const ingredient = ingredients.find((ing) => ing.id === item.ingredientId);
    if (!ingredient) {
      return {
        name: 'Deleted ingredient',
        supplyType: 'ingredient' as SupplyType,
        quantity: safeQty,
        unit: '',
        cost: 0,
      };
    }

    const unitCost = getUnitCost(ingredient);
    const cost = unitCost * safeQty;

    return {
      name: sanitizeText(ingredient.name, 80),
      supplyType: normalizeSupplyType(ingredient.supplyType),
      quantity: safeQty,
      unit: getBaseUnit(ingredient.purchaseUnit),
      cost,
    };
  });

  const ingredientCost = breakdown
    .filter((item) => item.supplyType !== 'packaging')
    .reduce((sum, item) => sum + item.cost, 0);
  const packagingCost = breakdown
    .filter((item) => item.supplyType === 'packaging')
    .reduce((sum, item) => sum + item.cost, 0);
  const totalCost = ingredientCost + packagingCost;
  return { totalCost, ingredientCost, packagingCost, breakdown };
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

  const summary: DishFinancialSummary = {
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
    items: breakdown.slice(0, 50).map((item) => {
      const entry: DishItemSummary = {
        name: item.name,
        quantity: item.quantity,
        unit: item.unit,
        cost: roundTo(convertFromBase(item.cost, activeCurrency, safeRate), 2),
      };
      if (item.supplyType === 'packaging') {
        entry.supplyType = 'packaging';
      }
      return entry;
    }),
  };

  if (isResaleProduct(dish)) {
    summary.itemType = 'resale';
  }

  return summary;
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
      const entry: MenuFinancialSummary['dishes'][number] = {
        dishName: summary.dishName,
        totalCost: summary.totalCost,
        salePrice: summary.salePrice,
        profit: summary.profit,
        marginPercent: summary.marginPercent,
      };
      if (summary.itemType === 'resale') {
        entry.itemType = 'resale';
      }
      return entry;
    }),
  };
}

export function buildFixedExpensesBreakEvenContext({
  expenseRows,
  dishes,
  ingredients,
  rawSalesProductMix = null,
  currency = 'USD',
  exchangeRate = DEFAULT_EXCHANGE_RATE,
  operatingDays = DEFAULT_OPERATING_DAYS,
}: {
  expenseRows: FixedExpenseRow[] | null | undefined;
  dishes: DishRecord[];
  ingredients: IngredientRecord[];
  rawSalesProductMix?: unknown;
  currency?: CurrencyCode;
  exchangeRate?: number;
  operatingDays?: number;
}): FixedExpensesBreakEvenContext | null {
  if (!Array.isArray(expenseRows) || expenseRows.length === 0) return null;

  const activeCurrency: CurrencyCode = Object.hasOwn(CURRENCIES, currency) ? currency : 'USD';
  const safeRate = getSafeExchangeRate(exchangeRate);
  const safeDays = getSafeOperatingDays(operatingDays);

  let activeCount = 0;
  let pausedCount = 0;
  let totalFixedBaseRaw = 0;
  const byCategory = new Map<FixedExpenseCategory, { totalBase: number; count: number }>();

  for (const row of expenseRows) {
    if (!row || typeof row !== 'object') continue;
    const amountBase = Number(row.monthly_amount);
    if (!Number.isFinite(amountBase) || amountBase <= 0) continue;

    if (!row.is_active) {
      pausedCount += 1;
      continue;
    }

    activeCount += 1;
    totalFixedBaseRaw += amountBase;

    const rawCat = typeof row.category === 'string' ? row.category.trim() : '';
    const category: FixedExpenseCategory = ALLOWED_FIXED_EXPENSE_CATEGORIES.has(
      rawCat as FixedExpenseCategory
    )
      ? (rawCat as FixedExpenseCategory)
      : 'other';

    const existing = byCategory.get(category) ?? { totalBase: 0, count: 0 };
    existing.totalBase += amountBase;
    existing.count += 1;
    byCategory.set(category, existing);
  }

  const totalFixedBase = roundTo(totalFixedBaseRaw, 4);
  if (totalFixedBase <= 0) return null;

  const categoryBreakdown = Array.from(byCategory.entries())
    .map(([category, stats]) => ({
      category,
      monthlyAmount: roundTo(convertFromBase(stats.totalBase, activeCurrency, safeRate), 2),
      sharePct: roundTo((stats.totalBase / totalFixedBaseRaw) * 100, 1),
      count: stats.count,
    }))
    .sort(
      (a, b) =>
        b.monthlyAmount - a.monthlyAmount ||
        FIXED_EXPENSE_CATEGORY_ORDER.indexOf(a.category) -
          FIXED_EXPENSE_CATEGORY_ORDER.indexOf(b.category)
    );

  const profitableDishes = dishes
    .map((dish) => {
      const { totalCost } = calculateDishCost(dish, ingredients);
      const pricing = calculateDishProfit(totalCost, dish.salePrice);
      if (!pricing.hasSalePrice || pricing.profit === null || pricing.profit <= 0) {
        return null;
      }
      return {
        dishId: dish.id,
        salePriceBase: roundTo(pricing.salePrice!, 4),
        profitBase: roundTo(pricing.profit, 4),
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  if (profitableDishes.length === 0) {
    return {
      currency: activeCurrency,
      activeCount,
      pausedCount,
      totalMonthlyFixed: roundTo(convertFromBase(totalFixedBase, activeCurrency, safeRate), 2),
      categoryBreakdown,
      breakEven: {
        status: 'no_profitable_dishes',
        mode: null,
        operatingDays: safeDays,
        monthlyRevenueTarget: null,
        dailyRevenueTarget: null,
        monthlyUnitsTarget: null,
        dailyUnitsTarget: null,
        weightedContributionMargin: null,
        weightedMarginPct: null,
        matchedSalesCoveragePct: 0,
      },
    };
  }

  const profitableById = new Map(profitableDishes.map((d) => [d.dishId, d]));
  const mixByDishId = new Map<string, number>();

  if (Array.isArray(rawSalesProductMix)) {
    for (const item of rawSalesProductMix) {
      if (!item || typeof item !== 'object') continue;
      const record = item as Record<string, unknown>;
      const dishId = typeof record.dishId === 'string' ? record.dishId.trim() : '';
      if (!dishId || !profitableById.has(dishId)) continue;
      const share = Number(record.volumeSharePct);
      if (!Number.isFinite(share) || share <= 0) continue;
      mixByDishId.set(dishId, (mixByDishId.get(dishId) ?? 0) + share);
    }
  }

  let mode: 'sales_mix' | 'menu_average' = 'menu_average';
  let weightedProfitBase = 0;
  let weightedSalePriceBase = 0;
  let matchedSalesCoveragePct = 0;

  if (mixByDishId.size > 0) {
    const totalMatchedShare = Array.from(mixByDishId.values()).reduce((acc, s) => acc + s, 0);
    if (totalMatchedShare > 0) {
      mode = 'sales_mix';
      matchedSalesCoveragePct = roundTo(Math.min(100, totalMatchedShare), 1);
      for (const [dishId, share] of mixByDishId.entries()) {
        const dish = profitableById.get(dishId)!;
        const weight = share / totalMatchedShare;
        weightedProfitBase += weight * dish.profitBase;
        weightedSalePriceBase += weight * dish.salePriceBase;
      }
    }
  }

  if (mode === 'menu_average') {
    const count = profitableDishes.length;
    weightedProfitBase = profitableDishes.reduce((acc, d) => acc + d.profitBase, 0) / count;
    weightedSalePriceBase = profitableDishes.reduce((acc, d) => acc + d.salePriceBase, 0) / count;
  }

  const cmRatio = weightedSalePriceBase > 0 ? weightedProfitBase / weightedSalePriceBase : 0;
  const monthlyUnitsTarget =
    weightedProfitBase > 0 ? Math.ceil(totalFixedBase / weightedProfitBase) : null;
  const dailyUnitsTarget =
    monthlyUnitsTarget !== null ? roundTo(monthlyUnitsTarget / safeDays, 1) : null;
  const monthlyRevenueBase = cmRatio > 0 ? roundTo(totalFixedBase / cmRatio, 2) : null;
  const dailyRevenueBase =
    monthlyRevenueBase !== null ? roundTo(monthlyRevenueBase / safeDays, 2) : null;

  return {
    currency: activeCurrency,
    activeCount,
    pausedCount,
    totalMonthlyFixed: roundTo(convertFromBase(totalFixedBase, activeCurrency, safeRate), 2),
    categoryBreakdown,
    breakEven: {
      status: 'ready',
      mode,
      operatingDays: safeDays,
      monthlyRevenueTarget:
        monthlyRevenueBase !== null
          ? roundTo(convertFromBase(monthlyRevenueBase, activeCurrency, safeRate), 2)
          : null,
      dailyRevenueTarget:
        dailyRevenueBase !== null
          ? roundTo(convertFromBase(dailyRevenueBase, activeCurrency, safeRate), 2)
          : null,
      monthlyUnitsTarget,
      dailyUnitsTarget,
      weightedContributionMargin: roundTo(
        convertFromBase(weightedProfitBase, activeCurrency, safeRate),
        2
      ),
      weightedMarginPct: roundTo(cmRatio * 100, 1),
      matchedSalesCoveragePct,
    },
  };
}
