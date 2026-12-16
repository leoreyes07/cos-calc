import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CURRENCIES,
  DEFAULT_EXCHANGE_RATE,
  getSafeExchangeRate,
  getCurrencySymbol,
  convertFromBase,
  convertToBase,
  getBaseUnit,
  getUnitCost,
  calculateDishCost,
  calculateDishProfit,
  formatCurrency,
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
