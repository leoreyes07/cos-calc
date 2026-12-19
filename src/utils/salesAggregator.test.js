import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  extractUniqueProducts,
  suggestDishMatches,
  aggregateSalesSummary,
  mapSalesSummaryFromDb,
  toSalesSummaryDbPayload,
} from './salesAggregator.js';

const SAMPLE_DISHES = [
  { id: '11111111-1111-4111-8111-111111111111', name: 'Small simple cone' },
  { id: '22222222-2222-4222-8222-222222222222', name: 'Banana split' },
];

describe('salesAggregator: product extraction and matching', () => {
  it('extracts unique sanitized products and suggests case/accent-insensitive dish matches', () => {
    const rows = [
      ['Fecha', 'Producto', 'Cantidad', 'Total'],
      ['01/03/2026', 'Banana Split ', '2', '280'],
      ['02/03/2026', 'Small Simple Cone', '5', '250'],
      ['03/03/2026', 'Banana Split', '1', '140'],
      ['04/03/2026', 'Agua embotellada', '3', '90'],
    ];

    const products = extractUniqueProducts(rows, 0, 1);
    assert.deepEqual(
      products.map((p) => p.name),
      ['Banana Split', 'Agua embotellada', 'Small Simple Cone']
    );

    const suggested = suggestDishMatches(products.map((p) => p.name), SAMPLE_DISHES);
    assert.equal(suggested['banana split'], SAMPLE_DISHES[1].id);
    assert.equal(suggested['small simple cone'], SAMPLE_DISHES[0].id);
    assert.equal(suggested['agua embotellada'], undefined);

    const shortMatch = suggestDishMatches(['Té'], [
      { id: '33333333-3333-4333-8333-333333333333', name: 'Pastel de Chocolate' },
    ]);
    assert.equal(shortMatch['te'], undefined);
  });
});

describe('salesAggregator: deterministic percentage and trend aggregation', () => {
  it('computes weekday/weekend shares, peak days, monthly MoM trends, and product mix with ZERO raw totals or PII', () => {
    // 2026-03-02 Mon (4), 2026-03-07 Sat (6) -> March total = 10
    // 2026-04-04 Sat (10), 2026-04-05 Sun (5) -> April total = 15 (MoM +50%)
    // Total volume = 25: Weekday (Mon) = 4 (16%), Weekend (Sat+Sun) = 21 (84%)
    const rows = [
      ['Fecha', 'Producto', 'Cantidad', 'Total', 'Cliente', 'Factura'],
      ['2026-03-02', 'Small simple cone', '4', '200', 'Juan Secret', 'FAC-001'],
      ['2026-03-07', 'Banana split', '6', '840', 'Ana Private', 'FAC-002'],
      ['2026-04-04', 'Banana split', '10', '1400', 'Luis Confidential', 'FAC-003'],
      ['2026-04-05', 'Agua embotellada', '5', '150', 'Maria Private', 'FAC-004'],
      ['invalid-date', 'Bad row', '1', '10', 'Ignored', 'FAC-005'],
    ];

    const { summary, stats } = aggregateSalesSummary({
      rows,
      headerRowIndex: 0,
      columnMapping: { dateIndex: 0, productIndex: 1, quantityIndex: 2, totalIndex: 3 },
      productToDishMap: {
        'small simple cone': SAMPLE_DISHES[0].id,
        'banana split': SAMPLE_DISHES[1].id,
      },
      dishes: SAMPLE_DISHES,
      sourceFormat: 'xlsx',
    });

    assert.equal(stats.parsedRows, 4);
    assert.equal(stats.skippedRows, 1);

    assert.equal(summary.periodStart, '2026-03-02');
    assert.equal(summary.periodEnd, '2026-04-05');
    assert.equal(summary.daysCovered, 4);
    assert.equal(summary.weekdaySharePct, 16);
    assert.equal(summary.weekendSharePct, 84);
    assert.deepEqual(summary.peakDays, ['sat', 'sun']);
    assert.equal(summary.unmappedSharePct, 20);
    assert.equal(summary.sourceFormat, 'xlsx');

    assert.deepEqual(summary.monthlyTrend, [
      { month: '2026-03', sharePct: 40, momChangePct: null },
      { month: '2026-04', sharePct: 60, momChangePct: 50 },
    ]);

    // Total revenue = 200 + 840 + 1400 + 150 = 2590 (never emitted raw, only %)
    assert.equal(summary.productMix.length, 3);
    assert.deepEqual(summary.productMix[0], {
      dishId: SAMPLE_DISHES[1].id,
      name: 'Banana split',
      volumeSharePct: 64,
      revenueSharePct: 86.49,
    });
    assert.deepEqual(summary.productMix[1], {
      dishId: null,
      name: 'Agua embotellada',
      volumeSharePct: 20,
      revenueSharePct: 5.79,
    });
    assert.deepEqual(summary.productMix[2], {
      dishId: SAMPLE_DISHES[0].id,
      name: 'Small simple cone',
      volumeSharePct: 16,
      revenueSharePct: 7.72,
    });

    // Strict privacy check: no PII strings and no raw total revenue fields exist in serialized summary
    const serialized = JSON.stringify(summary);
    assert.equal(serialized.includes('Juan Secret'), false);
    assert.equal(serialized.includes('FAC-001'), false);
    assert.equal(serialized.includes('2590'), false);
    assert.equal(serialized.includes('1400'), false);
  });

  it('defaults quantity to 1 when no quantity column is mapped and sets revenueSharePct to null without total column', () => {
    const rows = [
      ['Date', 'Item'],
      ['2026-05-01', 'Small simple cone'],
      ['2026-05-02', 'Small simple cone'],
    ];

    const { summary } = aggregateSalesSummary({
      rows,
      headerRowIndex: 0,
      columnMapping: { dateIndex: 0, productIndex: 1, quantityIndex: -1, totalIndex: -1 },
      productToDishMap: { 'small simple cone': SAMPLE_DISHES[0].id },
      dishes: SAMPLE_DISHES,
      sourceFormat: 'csv',
    });

    assert.equal(summary.daysCovered, 2);
    assert.equal(summary.weekdaySharePct, 50);
    assert.equal(summary.weekendSharePct, 50);
    assert.equal(summary.productMix[0].volumeSharePct, 100);
    assert.equal(summary.productMix[0].revenueSharePct, null);
  });

  it('round-trips cleanly between camelCase summary and snake_case DB payload', () => {
    const dbPayload = toSalesSummaryDbPayload('user-uuid-1', {
      periodStart: '2026-03-02',
      periodEnd: '2026-04-05',
      daysCovered: 4,
      weekdaySharePct: 16,
      weekendSharePct: 84,
      peakDays: ['sat', 'sat', 'sun'],
      monthlyTrend: [{ month: '2026-03', sharePct: 100, momChangePct: null }],
      productMix: [{ dishId: null, name: 'Cone', volumeSharePct: 100, revenueSharePct: null }],
      unmappedSharePct: 100,
      sourceFormat: 'csv',
    });

    assert.deepEqual(dbPayload.peak_days, ['sat', 'sun']);
    assert.equal(dbPayload.user_id, 'user-uuid-1');

    const mapped = mapSalesSummaryFromDb(dbPayload);
    assert.equal(mapped.periodStart, '2026-03-02');
    assert.deepEqual(mapped.peakDays, ['sat', 'sun']);
    assert.equal(mapped.unmappedSharePct, 100);
    assert.equal(mapSalesSummaryFromDb(null), null);
  });
});
