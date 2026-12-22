import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CURRENCIES,
  DEFAULT_EXCHANGE_RATE,
  PRODUCT_TYPES,
  SUPPLY_TYPES,
  isResaleProduct,
  isPackagingSupply,
  normalizeSupplyType,
  calculateResaleUnitCost,
  normalizeResaleProductFields,
  getSafeExchangeRate,
  getCurrencySymbol,
  convertFromBase,
  convertToBase,
  getBaseUnit,
  getUnitCost,
  calculateDishCost,
  calculateDishProfit,
  roundTo,
  isNegativeCurrency,
  formatCurrency,
  formatPercentage,
  buildDishFinancialSummary,
} from './calculations.js';

describe('calculations: existing unit and dish cost behavior', () => {
  const ingredients = [
    { id: 'ing-1', name: 'Vanilla Ice Cream', purchasePrice: 24, purchaseQty: 4, purchaseUnit: 'kg' },
    { id: 'ing-2', name: 'Waffle Cone', purchasePrice: 8, purchaseQty: 50, purchaseUnit: 'u' },
  ];

  it('keeps base unit normalization and unit cost calculation intact', () => {
    assert.equal(getBaseUnit('kg'), 'g');
    assert.equal(getBaseUnit('l'), 'ml');
    assert.equal(getUnitCost(ingredients[0]), 0.006);
    assert.equal(getUnitCost({ purchasePrice: 10, purchaseQty: 0, purchaseUnit: 'kg' }), 0);
  });

  it('keeps dish cost calculation and default USD formatting intact', () => {
    const result = calculateDishCost(
      {
        items: [
          { ingredientId: 'ing-1', quantity: 90 },
          { ingredientId: 'ing-2', quantity: 1 },
          { ingredientId: 'missing', quantity: 2 },
        ],
      },
      ingredients
    );

    assert.equal(formatCurrency(result.totalCost), '$ 0.70');
    assert.equal(result.breakdown[2].name, 'Deleted ingredient');
  });

  it('handles empty edited quantities without NaN and preserves item rowId', () => {
    const result = calculateDishCost(
      {
        items: [
          { rowId: 'row-1', ingredientId: 'ing-1', quantity: '' },
          { rowId: 'row-2', ingredientId: 'ing-2', quantity: '2' },
          { rowId: 'row-3', ingredientId: null, quantity: 1 },
        ],
      },
      ingredients
    );

    assert.equal(result.breakdown[0].rowId, 'row-1');
    assert.equal(result.breakdown[0].cost, 0);
    assert.equal(result.breakdown[1].quantity, 2);
    assert.equal(result.breakdown[2].rowId, 'row-3');
    assert.equal(formatCurrency(result.totalCost), '$ 0.32');
  });
});

describe('calculations: USD and NIO currency conversion', () => {
  it('exposes USD and NIO currency metadata and safe exchange rate fallback', () => {
    assert.equal(CURRENCIES.USD.symbol, '$');
    assert.equal(CURRENCIES.NIO.symbol, 'C$');
    assert.equal(getCurrencySymbol('USD'), '$');
    assert.equal(getCurrencySymbol('NIO'), 'C$');
    assert.equal(getCurrencySymbol('UNKNOWN'), '$');
    assert.equal(getSafeExchangeRate(36.62), 36.62);
    assert.equal(getSafeExchangeRate(0), DEFAULT_EXCHANGE_RATE);
    assert.equal(getSafeExchangeRate(-5), DEFAULT_EXCHANGE_RATE);
    assert.equal(getSafeExchangeRate(''), DEFAULT_EXCHANGE_RATE);
    assert.equal(getSafeExchangeRate(NaN), DEFAULT_EXCHANGE_RATE);
  });

  it('converts amounts between base USD and NIO using the configured exchange rate', () => {
    assert.equal(convertFromBase(10, 'USD', 36.62), 10);
    assert.equal(convertFromBase(10, 'NIO', 36.62), 366.2);
    assert.equal(convertToBase(10, 'USD', 36.62), 10);
    assert.equal(convertToBase(366.2, 'NIO', 36.62), 10);
  });

  it('formats converted amounts with currency symbol and configurable decimals', () => {
    assert.equal(formatCurrency(24, 'USD', 36.62), '$ 24.00');
    assert.equal(formatCurrency(24, 'NIO', 36.62), 'C$ 878.88');
    assert.equal(formatCurrency(0.006, 'USD', 36.62, 4), '$ 0.0060');
    assert.equal(formatCurrency(0.006, 'NIO', 36.62, 4), 'C$ 0.2197');
  });

  it('falls back to DEFAULT_EXCHANGE_RATE when formatting NIO with an invalid rate', () => {
    const expected = `C$ ${(10 * DEFAULT_EXCHANGE_RATE).toFixed(2)}`;
    assert.equal(formatCurrency(10, 'NIO', 0), expected);
  });

  it('formats negative amounts cleanly with leading minus sign', () => {
    assert.equal(formatCurrency(-0.5, 'USD', 36.62), '-$ 0.50');
    assert.equal(formatCurrency(-0.5, 'NIO', 36.62), '-C$ 18.31');
  });

  it('eliminates -0.00 and aligns negative currency detection with displayed rounding', () => {
    assert.equal(roundTo(0.1 + 0.2, 2), 0.3);
    assert.equal(roundTo(1.005, 2), 1.01);
    assert.equal(roundTo(-1.005, 2), -1.01);
    assert.equal(roundTo(1e14, 2), 1e14);
    assert.equal(roundTo(1e307, 2), 1e307);
    assert.equal(roundTo(-0.001, 2), 0);
    assert.equal(Object.is(roundTo(-0.001, 2), -0), false);
    assert.equal(formatCurrency(-0.001, 'USD', 36.62), '$ 0.00');
    assert.equal(isNegativeCurrency(-0.001, 'USD', 36.62), false);
    assert.equal(isNegativeCurrency(-0.001, 'NIO', 36.62), true);
    assert.equal(formatCurrency(-0.001, 'NIO', 36.62), '-C$ 0.04');
  });
});

describe('calculations: dish selling price, profit, and margin', () => {
  it('computes positive profit and gross margin percentage', () => {
    const result = calculateDishProfit(0.7, 2.5);
    assert.equal(result.hasSalePrice, true);
    assert.equal(result.salePrice, 2.5);
    assert.ok(Math.abs(result.profit - 1.8) < 1e-9);
    assert.ok(Math.abs(result.margin - 72) < 1e-9);
  });

  it('computes negative profit and margin when selling below cost', () => {
    const result = calculateDishProfit(2, 1.5);
    assert.equal(result.hasSalePrice, true);
    assert.equal(result.salePrice, 1.5);
    assert.ok(Math.abs(result.profit - -0.5) < 1e-9);
    assert.ok(Math.abs(result.margin - (-100 / 3)) < 1e-9);
  });

  it('formats percentages without negative zero', () => {
    assert.equal(formatPercentage(72), '72.0%');
    assert.equal(formatPercentage(-33.333), '-33.3%');
    assert.equal(formatPercentage(-0.04), '0.0%');
  });

  it('returns empty pricing state when salePrice is missing, zero, or invalid', () => {
    for (const invalid of [null, undefined, '', 0, -3, NaN]) {
      assert.deepEqual(calculateDishProfit(1.5, invalid), {
        hasSalePrice: false,
        salePrice: null,
        profit: null,
        margin: null,
      });
    }
  });
});

describe('calculations: deterministic dish financial summary (AI-ready, PII-free)', () => {
  const ingredients = [
    { id: 'ing-1', name: 'Vanilla Ice Cream', purchasePrice: 24, purchaseQty: 4, purchaseUnit: 'kg' },
    { id: 'ing-2', name: 'Waffle Cone', purchasePrice: 8, purchaseQty: 50, purchaseUnit: 'u' },
  ];

  const dish = {
    id: 'dish-secret-uuid',
    user_id: 'user-secret-uuid',
    name: 'Single Cone',
    salePrice: 2.5,
    items: [
      { rowId: 'row-1', ingredientId: 'ing-1', quantity: 90 },
      { rowId: 'row-2', ingredientId: 'ing-2', quantity: 1 },
    ],
  };

  it('builds a deterministic USD summary with no IDs or PII', () => {
    const summary = buildDishFinancialSummary(dish, ingredients, 'USD', 36.62);
    assert.deepEqual(summary, {
      dishName: 'Single Cone',
      currency: 'USD',
      totalCost: 0.7,
      salePrice: 2.5,
      profit: 1.8,
      marginPercent: 72,
      items: [
        { name: 'Vanilla Ice Cream', quantity: 90, unit: 'g', cost: 0.54 },
        { name: 'Waffle Cone', quantity: 1, unit: 'u', cost: 0.16 },
      ],
    });
    assert.equal('id' in summary, false);
    assert.equal('user_id' in summary, false);
    assert.equal(buildDishFinancialSummary(dish, ingredients, 'toString', 36.62).currency, 'USD');
  });

  it('builds a deterministic NIO summary and handles dishes without salePrice', () => {
    const summary = buildDishFinancialSummary(
      { ...dish, salePrice: null },
      ingredients,
      'NIO',
      36.62
    );
    assert.deepEqual(summary, {
      dishName: 'Single Cone',
      currency: 'NIO',
      totalCost: 25.63,
      salePrice: null,
      profit: null,
      marginPercent: null,
      items: [
        { name: 'Vanilla Ice Cream', quantity: 90, unit: 'g', cost: 19.77 },
        { name: 'Waffle Cone', quantity: 1, unit: 'u', cost: 5.86 },
      ],
    });
  });
});

describe('calculations: resale products (bought ready-made)', () => {
  it('exposes PRODUCT_TYPES enum and detects resale vs recipe products', () => {
    assert.deepEqual(PRODUCT_TYPES, ['recipe', 'resale']);
    assert.equal(isResaleProduct({ itemType: 'resale' }), true);
    assert.equal(isResaleProduct({ itemType: 'recipe' }), false);
    assert.equal(isResaleProduct({}), false);
    assert.equal(isResaleProduct(null), false);
  });

  it('computes resale unit cost safely and returns empty ingredient breakdown', () => {
    // 24-pack bought for 12 USD -> 0.50 USD per unit
    assert.equal(calculateResaleUnitCost(12, 24), 0.5);
    assert.equal(calculateResaleUnitCost(12, 0), 0);
    assert.equal(calculateResaleUnitCost(-5, 24), 0);
    assert.equal(calculateResaleUnitCost(NaN, 24), 0);

    const resaleDish = {
      id: 'resale-1',
      name: 'Bottled Soda 600ml',
      itemType: 'resale',
      purchasePrice: 12,
      purchaseQty: 24,
      salePrice: 1.25,
      items: [],
    };

    const costResult = calculateDishCost(resaleDish, []);
    assert.equal(costResult.totalCost, 0.5);
    assert.deepEqual(costResult.breakdown, []);

    const summary = buildDishFinancialSummary(resaleDish, [], 'USD', 36.62);
    assert.deepEqual(summary, {
      dishName: 'Bottled Soda 600ml',
      itemType: 'resale',
      currency: 'USD',
      totalCost: 0.5,
      salePrice: 1.25,
      profit: 0.75,
      marginPercent: 60,
      items: [],
    });
  });

  it('validates and normalizes resale purchasePrice and purchaseQty matching Postgres CHECK', () => {
    const valid = normalizeResaleProductFields({
      purchasePrice: 14.55556,
      purchaseQty: 24,
    });
    assert.equal(valid.valid, true);
    assert.deepEqual(valid.payload, {
      purchase_price: 14.5556,
      purchase_qty: 24,
    });

    assert.equal(
      normalizeResaleProductFields({ purchasePrice: 0, purchaseQty: 24 }).error,
      'invalid_purchase_price'
    );
    assert.equal(
      normalizeResaleProductFields({ purchasePrice: 1e9, purchaseQty: 24 }).error,
      'invalid_purchase_price'
    );
    assert.equal(
      normalizeResaleProductFields({ purchasePrice: 12, purchaseQty: 0 }).error,
      'invalid_purchase_qty'
    );
    assert.equal(
      normalizeResaleProductFields({ purchasePrice: 12, purchaseQty: -2 }).error,
      'invalid_purchase_qty'
    );
  });
});

describe('calculations: supply types (ingredient vs packaging)', () => {
  it('exposes SUPPLY_TYPES enum and normalizes supplyType safely', () => {
    assert.deepEqual(SUPPLY_TYPES, ['ingredient', 'packaging']);
    assert.equal(normalizeSupplyType('packaging'), 'packaging');
    assert.equal(normalizeSupplyType('ingredient'), 'ingredient');
    assert.equal(normalizeSupplyType('unknown'), 'ingredient');
    assert.equal(normalizeSupplyType(undefined), 'ingredient');
    assert.equal(isPackagingSupply({ supplyType: 'packaging' }), true);
    assert.equal(isPackagingSupply({ supplyType: 'ingredient' }), false);
    assert.equal(isPackagingSupply(null), false);
  });

  it('tracks ingredientCost vs packagingCost in calculateDishCost and tags packaging in summary', () => {
    const supplies = [
      {
        id: 'sup-1',
        name: 'Vanilla Ice Cream',
        supplyType: 'ingredient',
        purchasePrice: 20,
        purchaseQty: 2,
        purchaseUnit: 'kg',
      },
      {
        id: 'sup-2',
        name: '12oz Plastic Cup + Lid',
        supplyType: 'packaging',
        purchasePrice: 10,
        purchaseQty: 50,
        purchaseUnit: 'u',
      },
    ];

    // 100g ice cream = 1.00 USD, 1 cup = 0.20 USD -> total 1.20 USD
    const recipe = {
      id: 'dish-milkshake',
      name: 'Vanilla Milkshake',
      itemType: 'recipe',
      salePrice: 3.0,
      items: [
        { ingredientId: 'sup-1', quantity: 100 },
        { ingredientId: 'sup-2', quantity: 1 },
      ],
    };

    const cost = calculateDishCost(recipe, supplies);
    assert.equal(roundTo(cost.totalCost, 2), 1.2);
    assert.equal(roundTo(cost.ingredientCost, 2), 1);
    assert.equal(roundTo(cost.packagingCost, 2), 0.2);
    assert.equal(cost.breakdown[0].supplyType, 'ingredient');
    assert.equal(cost.breakdown[1].supplyType, 'packaging');

    const summary = buildDishFinancialSummary(recipe, supplies, 'USD', 36.62);
    assert.deepEqual(summary, {
      dishName: 'Vanilla Milkshake',
      currency: 'USD',
      totalCost: 1.2,
      salePrice: 3,
      profit: 1.8,
      marginPercent: 60,
      items: [
        { name: 'Vanilla Ice Cream', quantity: 100, unit: 'g', cost: 1 },
        { name: '12oz Plastic Cup + Lid', quantity: 1, unit: 'u', cost: 0.2, supplyType: 'packaging' },
      ],
    });
  });
});
