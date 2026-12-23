import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  FIXED_EXPENSE_CATEGORIES,
  DEFAULT_OPERATING_DAYS,
  mapFixedExpenseFromDb,
  normalizeFixedExpenseInput,
  summarizeFixedExpenses,
  calculateBreakEvenAnalysis,
} from './breakEven.js';

const sampleIngredients = [
  { id: 'ing-1', name: 'Base mix', purchasePrice: 10, purchaseQty: 1, purchaseUnit: 'kg' },
  { id: 'ing-2', name: 'Cone', purchasePrice: 20, purchaseQty: 100, purchaseUnit: 'u' },
];

// Dish A: cost = 10/1000 * 100 + 20/100 * 1 = 1.00 + 0.20 = 1.20 USD, sale = 3.20 USD -> profit = 2.00 USD (62.5%)
// Dish B: cost = 10/1000 * 200 + 20/100 * 1 = 2.00 + 0.20 = 2.20 USD, sale = 7.20 USD -> profit = 5.00 USD (69.44%)
// Dish C: unpriced (salePrice: null)
// Dish D: loss leader (cost = 2.20 USD, sale = 2.00 USD -> profit = -0.20 USD)
const sampleDishes = [
  {
    id: 'dish-a',
    name: 'Simple Cone',
    salePrice: 3.2,
    items: [
      { ingredientId: 'ing-1', quantity: 100 },
      { ingredientId: 'ing-2', quantity: 1 },
    ],
  },
  {
    id: 'dish-b',
    name: 'Special Cup',
    salePrice: 7.2,
    items: [
      { ingredientId: 'ing-1', quantity: 200 },
      { ingredientId: 'ing-2', quantity: 1 },
    ],
  },
];

describe('breakEven: expense validation, DB mapping, and category summary', () => {
  it('exposes the exact 10-value closed category enum matching Postgres CHECK', () => {
    assert.deepEqual(FIXED_EXPENSE_CATEGORIES, [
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
    ]);
    assert.equal(DEFAULT_OPERATING_DAYS, 30);
  });

  it('maps snake_case database rows to camelCase and returns null for empty input', () => {
    assert.equal(mapFixedExpenseFromDb(null), null);
    assert.deepEqual(
      mapFixedExpenseFromDb({
        id: 'exp-1',
        name: 'Storefront rent',
        category: 'rent',
        monthly_amount: '450.5000',
        is_active: true,
        created_at: '2026-12-21T17:00:00Z',
        updated_at: '2026-12-21T17:05:00Z',
      }),
      {
        id: 'exp-1',
        name: 'Storefront rent',
        category: 'rent',
        monthlyAmount: 450.5,
        isActive: true,
        createdAt: '2026-12-21T17:00:00Z',
        updatedAt: '2026-12-21T17:05:00Z',
      }
    );
  });

  it('validates and normalizes fixed expense input while rejecting invalid fields', () => {
    const ok = normalizeFixedExpenseInput({
      name: '  Local\u0000 rent  ',
      category: 'rent',
      monthlyAmount: 350.123456,
      isActive: true,
    });
    assert.equal(ok.valid, true);
    assert.deepEqual(ok.payload, {
      name: 'Local rent',
      category: 'rent',
      monthly_amount: 350.1235,
      is_active: true,
    });

    assert.equal(
      normalizeFixedExpenseInput({ name: 'A', category: 'rent', monthlyAmount: 100 }).error,
      'invalid_name'
    );
    assert.equal(
      normalizeFixedExpenseInput({ name: 'a'.repeat(101), category: 'rent', monthlyAmount: 100 }).error,
      'invalid_name'
    );
    assert.equal(
      normalizeFixedExpenseInput({ name: 'Electricity', category: 'utilities', monthlyAmount: 100 }).error,
      'invalid_category'
    );
    assert.equal(
      normalizeFixedExpenseInput({ name: 'Electricity', category: 'electricity', monthlyAmount: 0 }).error,
      'invalid_amount'
    );
    assert.equal(
      normalizeFixedExpenseInput({ name: 'Electricity', category: 'electricity', monthlyAmount: -25 }).error,
      'invalid_amount'
    );
    assert.equal(
      normalizeFixedExpenseInput({ name: 'Electricity', category: 'electricity', monthlyAmount: 1e9 }).error,
      'invalid_amount'
    );
  });

  it('summarizes active expenses only and calculates category share percentages', () => {
    const summary = summarizeFixedExpenses([
      { id: '1', name: 'Rent', category: 'rent', monthlyAmount: 600, isActive: true },
      { id: '2', name: 'Power meter 1', category: 'electricity', monthlyAmount: 150, isActive: true },
      { id: '3', name: 'Power meter 2', category: 'electricity', monthlyAmount: 50, isActive: true },
      { id: '4', name: 'Water', category: 'water', monthlyAmount: 120, isActive: true },
      { id: '5', name: 'Fiber internet', category: 'internet', monthlyAmount: 80, isActive: true },
      { id: '6', name: 'Paused ads', category: 'marketing', monthlyAmount: 500, isActive: false },
    ]);

    assert.equal(summary.activeCount, 5);
    assert.equal(summary.pausedCount, 1);
    assert.equal(summary.totalMonthlyBase, 1000);
    assert.deepEqual(summary.categoryBreakdown, [
      { category: 'rent', monthlyAmountBase: 600, sharePct: 60, count: 1 },
      { category: 'electricity', monthlyAmountBase: 200, sharePct: 20, count: 2 },
      { category: 'water', monthlyAmountBase: 120, sharePct: 12, count: 1 },
      { category: 'internet', monthlyAmountBase: 80, sharePct: 8, count: 1 },
    ]);
  });
});

describe('breakEven: deterministic break-even analysis', () => {
  it('computes menu_average global break-even and per-dish targets when no sales summary exists', () => {
    // Active fixed total = 1000 USD
    // Dish A: profit = 2.00, sale = 3.20 -> 500 units
    // Dish B: profit = 5.00, sale = 7.20 -> 200 units
    // Average profit = (2 + 5) / 2 = 3.50 USD -> ceil(1000 / 3.5) = 286 units/month
    // Average sale = (3.2 + 7.2) / 2 = 5.20 USD -> CMR = 3.5 / 5.2 = 0.6730769...
    // Revenue target = roundTo(1000 / (3.5 / 5.2), 2) = 1485.71 USD
    const analysis = calculateBreakEvenAnalysis({
      expenses: [
        { id: 'e1', name: 'Rent', category: 'rent', monthlyAmount: 700, isActive: true },
        { id: 'e2', name: 'Electricity', category: 'electricity', monthlyAmount: 300, isActive: true },
      ],
      dishes: sampleDishes,
      ingredients: sampleIngredients,
      salesSummary: null,
      operatingDays: 30,
    });

    assert.equal(analysis.status, 'ready');
    assert.equal(analysis.mode, 'menu_average');
    assert.equal(analysis.totalFixedBase, 1000);
    assert.equal(analysis.monthlyUnitsTarget, 286);
    assert.equal(analysis.dailyUnitsTarget, 9.5);
    assert.equal(analysis.monthlyRevenueTargetBase, 1485.71);
    assert.equal(analysis.dailyRevenueTargetBase, 49.52);
    assert.equal(analysis.weightedContributionMarginBase, 3.5);
    assert.equal(analysis.weightedMarginPct, 67.3);
    assert.equal(analysis.matchedSalesCoveragePct, 0);

    // Sorted by lowest breakEvenUnits ascending: Dish B (200) before Dish A (500)
    assert.deepEqual(
      analysis.perDish.map((d) => ({
        dishId: d.dishId,
        breakEvenUnits: d.breakEvenUnits,
        breakEvenDailyUnits: d.breakEvenDailyUnits,
      })),
      [
        { dishId: 'dish-b', breakEvenUnits: 200, breakEvenDailyUnits: 6.7 },
        { dishId: 'dish-a', breakEvenUnits: 500, breakEvenDailyUnits: 16.7 },
      ]
    );
  });

  it('computes sales_mix weighted break-even using matched productMix volumeSharePct', () => {
    // Sales mix: Dish A 60%, Dish B 20%, Unmapped 20%
    // Matched coverage = 80%, normalized weights: Dish A = 0.75, Dish B = 0.25
    // Weighted profit = 0.75 * 2.00 + 0.25 * 5.00 = 1.50 + 1.25 = 2.75 USD
    // Weighted sale = 0.75 * 3.20 + 0.25 * 7.20 = 2.40 + 1.80 = 4.20 USD
    // CMR = 2.75 / 4.20 = 0.6547619... -> weightedMarginPct = 65.5
    // Units target = ceil(1000 / 2.75) = 364 units/month
    // Revenue target = roundTo(1000 / (2.75 / 4.20), 2) = 1527.27 USD
    const analysis = calculateBreakEvenAnalysis({
      expenses: [{ id: 'e1', name: 'Rent', category: 'rent', monthlyAmount: 1000, isActive: true }],
      dishes: sampleDishes,
      ingredients: sampleIngredients,
      salesSummary: {
        productMix: [
          { dishId: 'dish-a', name: 'Simple Cone', volumeSharePct: 60, revenueSharePct: null },
          { dishId: 'dish-b', name: 'Special Cup', volumeSharePct: 20, revenueSharePct: null },
          { dishId: null, name: 'Water bottle', volumeSharePct: 20, revenueSharePct: null },
        ],
      },
      operatingDays: 30,
    });

    assert.equal(analysis.status, 'ready');
    assert.equal(analysis.mode, 'sales_mix');
    assert.equal(analysis.matchedSalesCoveragePct, 80);
    assert.equal(analysis.weightedContributionMarginBase, 2.75);
    assert.equal(analysis.weightedMarginPct, 65.5);
    assert.equal(analysis.monthlyUnitsTarget, 364);
    assert.equal(analysis.dailyUnitsTarget, 12.1);
    assert.equal(analysis.monthlyRevenueTargetBase, 1527.27);
    assert.equal(analysis.dailyRevenueTargetBase, 50.91);
  });

  it('handles edge cases cleanly without NaN or Infinity (no active expenses, unpriced or negative-margin dishes)', () => {
    const noExpenses = calculateBreakEvenAnalysis({
      expenses: [{ id: 'e1', name: 'Paused rent', category: 'rent', monthlyAmount: 500, isActive: false }],
      dishes: sampleDishes,
      ingredients: sampleIngredients,
    });
    assert.equal(noExpenses.status, 'no_expenses');
    assert.equal(noExpenses.mode, null);
    assert.equal(noExpenses.monthlyUnitsTarget, null);
    assert.equal(noExpenses.monthlyRevenueTargetBase, null);
    assert.equal(noExpenses.perDish.every((d) => d.breakEvenUnits === null), true);

    const noProfitable = calculateBreakEvenAnalysis({
      expenses: [{ id: 'e1', name: 'Rent', category: 'rent', monthlyAmount: 500, isActive: true }],
      dishes: [
        { id: 'd-unpriced', name: 'Draft Dish', salePrice: null, items: [{ ingredientId: 'ing-1', quantity: 100 }] },
        { id: 'd-loss', name: 'Loss Dish', salePrice: 0.5, items: [{ ingredientId: 'ing-1', quantity: 100 }] },
      ],
      ingredients: sampleIngredients,
    });
    assert.equal(noProfitable.status, 'no_profitable_dishes');
    assert.equal(noProfitable.mode, null);
    assert.equal(noProfitable.monthlyUnitsTarget, null);
    assert.equal(noProfitable.perDish.length, 2);
    assert.equal(noProfitable.perDish.every((d) => d.breakEvenUnits === null), true);
  });

  it('includes resale products seamlessly in break-even analysis alongside recipes', () => {
    // Fixed = 600 USD
    // Resale beverage: 12 USD / 24 u = 0.50 USD cost, sale = 1.50 USD -> profit = 1.00 USD (66.7%) -> 600 units
    // Recipe Dish A: cost = 1.20 USD, sale = 3.20 USD -> profit = 2.00 USD -> 300 units
    // Avg profit = 1.50 USD -> ceil(600 / 1.50) = 400 units/month
    const analysis = calculateBreakEvenAnalysis({
      expenses: [{ id: 'e1', name: 'Rent', category: 'rent', monthlyAmount: 600, isActive: true }],
      dishes: [
        sampleDishes[0],
        {
          id: 'resale-water',
          name: 'Bottled Water',
          itemType: 'resale',
          purchasePrice: 12,
          purchaseQty: 24,
          salePrice: 1.5,
          items: [],
        },
      ],
      ingredients: sampleIngredients,
    });

    assert.equal(analysis.status, 'ready');
    assert.equal(analysis.mode, 'menu_average');
    assert.equal(analysis.monthlyUnitsTarget, 400);
    assert.deepEqual(
      analysis.perDish.map((d) => ({ dishId: d.dishId, breakEvenUnits: d.breakEvenUnits })),
      [
        { dishId: 'dish-a', breakEvenUnits: 300 },
        { dishId: 'resale-water', breakEvenUnits: 600 },
      ]
    );
  });
});
