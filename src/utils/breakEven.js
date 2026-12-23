import { calculateDishCost, calculateDishProfit, roundTo } from './calculations.js';

export const FIXED_EXPENSE_CATEGORIES = [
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

const CATEGORY_SET = new Set(FIXED_EXPENSE_CATEGORIES);

export const MIN_EXPENSE_NAME_LENGTH = 2;
export const MAX_EXPENSE_NAME_LENGTH = 100;
export const MAX_MONTHLY_AMOUNT_BASE = 100000000;
export const DEFAULT_OPERATING_DAYS = 30;

export function mapFixedExpenseFromDb(row) {
  if (!row || typeof row !== 'object') return null;

  return {
    id: row.id,
    name: row.name,
    category: row.category,
    monthlyAmount: Number(row.monthly_amount),
    isActive: Boolean(row.is_active),
    createdAt: row.created_at ?? null,
    updatedAt: row.updated_at ?? null,
  };
}

export function normalizeFixedExpenseInput({
  name,
  category,
  monthlyAmount,
  isActive = true,
} = {}) {
  const cleanedName = typeof name === 'string' ? name.replace(/\u0000/g, '').trim() : '';
  if (
    cleanedName.length < MIN_EXPENSE_NAME_LENGTH ||
    cleanedName.length > MAX_EXPENSE_NAME_LENGTH
  ) {
    return { valid: false, error: 'invalid_name', payload: null };
  }

  const cleanedCategory = typeof category === 'string' ? category.trim() : '';
  if (!CATEGORY_SET.has(cleanedCategory)) {
    return { valid: false, error: 'invalid_category', payload: null };
  }

  const numericAmount = Number(monthlyAmount);
  if (
    !Number.isFinite(numericAmount) ||
    numericAmount <= 0 ||
    numericAmount > MAX_MONTHLY_AMOUNT_BASE
  ) {
    return { valid: false, error: 'invalid_amount', payload: null };
  }

  const roundedAmount = roundTo(numericAmount, 4);
  if (roundedAmount <= 0 || roundedAmount > MAX_MONTHLY_AMOUNT_BASE) {
    return { valid: false, error: 'invalid_amount', payload: null };
  }

  return {
    valid: true,
    error: null,
    payload: {
      name: cleanedName,
      category: cleanedCategory,
      monthly_amount: roundedAmount,
      is_active: Boolean(isActive),
    },
  };
}

export function summarizeFixedExpenses(expenses) {
  const list = Array.isArray(expenses) ? expenses : [];
  let activeCount = 0;
  let pausedCount = 0;
  let totalMonthlyRaw = 0;
  const byCategory = new Map();

  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const amount = Number(item.monthlyAmount);
    if (!Number.isFinite(amount) || amount <= 0) continue;

    if (!item.isActive) {
      pausedCount += 1;
      continue;
    }

    activeCount += 1;
    totalMonthlyRaw += amount;

    const category = CATEGORY_SET.has(item.category) ? item.category : 'other';
    const current = byCategory.get(category) || { total: 0, count: 0 };
    current.total += amount;
    current.count += 1;
    byCategory.set(category, current);
  }

  const totalMonthlyBase = roundTo(totalMonthlyRaw, 4);

  const categoryBreakdown = Array.from(byCategory.entries())
    .map(([category, stats]) => ({
      category,
      monthlyAmountBase: roundTo(stats.total, 4),
      sharePct: totalMonthlyRaw > 0 ? roundTo((stats.total / totalMonthlyRaw) * 100, 1) : 0,
      count: stats.count,
    }))
    .sort(
      (a, b) =>
        b.monthlyAmountBase - a.monthlyAmountBase ||
        FIXED_EXPENSE_CATEGORIES.indexOf(a.category) - FIXED_EXPENSE_CATEGORIES.indexOf(b.category)
    );

  return {
    activeCount,
    pausedCount,
    totalMonthlyBase,
    categoryBreakdown,
  };
}

export function calculateBreakEvenAnalysis({
  expenses = [],
  dishes = [],
  ingredients = [],
  salesSummary = null,
  operatingDays = DEFAULT_OPERATING_DAYS,
} = {}) {
  const safeDays =
    Number.isFinite(Number(operatingDays)) && Number(operatingDays) > 0
      ? Number(operatingDays)
      : DEFAULT_OPERATING_DAYS;

  const expenseSummary = summarizeFixedExpenses(expenses);
  const totalFixedBase = expenseSummary.totalMonthlyBase;
  const dishList = Array.isArray(dishes) ? dishes : [];
  const ingredientList = Array.isArray(ingredients) ? ingredients : [];

  const evaluatedDishes = dishList.map((dish) => {
    const { totalCost } = calculateDishCost(dish, ingredientList);
    const pricing = calculateDishProfit(totalCost, dish.salePrice);
    const profitable = pricing.hasSalePrice && pricing.profit > 0;
    const canComputeUnits = totalFixedBase > 0 && profitable;
    const breakEvenUnits = canComputeUnits ? Math.ceil(totalFixedBase / pricing.profit) : null;

    return {
      dishId: dish.id,
      dishName: String(dish.name ?? '').trim(),
      totalCostBase: roundTo(totalCost, 4),
      salePriceBase: pricing.hasSalePrice ? roundTo(pricing.salePrice, 4) : null,
      profitBase: pricing.hasSalePrice ? roundTo(pricing.profit, 4) : null,
      marginPct: pricing.hasSalePrice ? roundTo(pricing.margin, 1) : null,
      profitable,
      breakEvenUnits,
      breakEvenDailyUnits: breakEvenUnits !== null ? roundTo(breakEvenUnits / safeDays, 1) : null,
      breakEvenRevenueBase:
        breakEvenUnits !== null ? roundTo(breakEvenUnits * pricing.salePrice, 2) : null,
    };
  });

  const perDish = evaluatedDishes.slice().sort((a, b) => {
    if (a.breakEvenUnits !== null && b.breakEvenUnits !== null) {
      return a.breakEvenUnits - b.breakEvenUnits || a.dishName.localeCompare(b.dishName);
    }
    if (a.breakEvenUnits !== null) return -1;
    if (b.breakEvenUnits !== null) return 1;
    return a.dishName.localeCompare(b.dishName);
  });

  if (totalFixedBase <= 0) {
    return {
      status: 'no_expenses',
      mode: null,
      operatingDays: safeDays,
      totalFixedBase: 0,
      expenseSummary,
      monthlyUnitsTarget: null,
      dailyUnitsTarget: null,
      monthlyRevenueTargetBase: null,
      dailyRevenueTargetBase: null,
      weightedContributionMarginBase: null,
      weightedMarginPct: null,
      matchedSalesCoveragePct: 0,
      perDish,
    };
  }

  const profitableDishes = evaluatedDishes.filter((d) => d.profitable);
  if (profitableDishes.length === 0) {
    return {
      status: 'no_profitable_dishes',
      mode: null,
      operatingDays: safeDays,
      totalFixedBase,
      expenseSummary,
      monthlyUnitsTarget: null,
      dailyUnitsTarget: null,
      monthlyRevenueTargetBase: null,
      dailyRevenueTargetBase: null,
      weightedContributionMarginBase: null,
      weightedMarginPct: null,
      matchedSalesCoveragePct: 0,
      perDish,
    };
  }

  const profitableById = new Map(profitableDishes.map((d) => [d.dishId, d]));
  const mixByDishId = new Map();
  const productMix = Array.isArray(salesSummary?.productMix) ? salesSummary.productMix : [];

  for (const item of productMix) {
    if (!item || !item.dishId || !profitableById.has(item.dishId)) continue;
    const share = Number(item.volumeSharePct);
    if (!Number.isFinite(share) || share <= 0) continue;
    mixByDishId.set(item.dishId, (mixByDishId.get(item.dishId) || 0) + share);
  }

  let mode = 'menu_average';
  let weightedProfit = 0;
  let weightedSalePrice = 0;
  let matchedSalesCoveragePct = 0;

  if (mixByDishId.size > 0) {
    const totalMatchedShare = Array.from(mixByDishId.values()).reduce((acc, s) => acc + s, 0);
    if (totalMatchedShare > 0) {
      mode = 'sales_mix';
      matchedSalesCoveragePct = roundTo(Math.min(100, totalMatchedShare), 1);

      for (const [dishId, share] of mixByDishId.entries()) {
        const dish = profitableById.get(dishId);
        const weight = share / totalMatchedShare;
        weightedProfit += weight * dish.profitBase;
        weightedSalePrice += weight * dish.salePriceBase;
      }
    }
  }

  if (mode === 'menu_average') {
    const count = profitableDishes.length;
    weightedProfit = profitableDishes.reduce((acc, d) => acc + d.profitBase, 0) / count;
    weightedSalePrice = profitableDishes.reduce((acc, d) => acc + d.salePriceBase, 0) / count;
  }

  const contributionMarginRatio = weightedSalePrice > 0 ? weightedProfit / weightedSalePrice : 0;
  const monthlyUnitsTarget = weightedProfit > 0 ? Math.ceil(totalFixedBase / weightedProfit) : null;
  const dailyUnitsTarget =
    monthlyUnitsTarget !== null ? roundTo(monthlyUnitsTarget / safeDays, 1) : null;
  const monthlyRevenueTargetBase =
    contributionMarginRatio > 0 ? roundTo(totalFixedBase / contributionMarginRatio, 2) : null;
  const dailyRevenueTargetBase =
    monthlyRevenueTargetBase !== null ? roundTo(monthlyRevenueTargetBase / safeDays, 2) : null;

  return {
    status: 'ready',
    mode,
    operatingDays: safeDays,
    totalFixedBase,
    expenseSummary,
    monthlyUnitsTarget,
    dailyUnitsTarget,
    monthlyRevenueTargetBase,
    dailyRevenueTargetBase,
    weightedContributionMarginBase: roundTo(weightedProfit, 4),
    weightedMarginPct: roundTo(contributionMarginRatio * 100, 1),
    matchedSalesCoveragePct,
    perDish,
  };
}
