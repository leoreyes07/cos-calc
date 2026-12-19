import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_SALES_MONTHS,
  extractUniqueProducts,
  suggestDishMatches,
  aggregateSalesSummary,
  extractMonthlySnapshots,
  mergeMonthlySnapshots,
  combineMonthlySnapshots,
  mapSalesSummaryFromDb,
  toSalesSummaryDbPayload,
  mapMonthlySnapshotFromDb,
  toMonthlySnapshotDbPayload,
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

describe('salesAggregator: cumulative monthly snapshots (max 6 months)', () => {
  it('extracts per-month snapshots and combines multiple separate monthly uploads with exact MoM %', () => {
    const octRows = [
      ['Fecha', 'Producto', 'Cantidad', 'Total'],
      ['2026-10-05', 'Small simple cone', '10', '500'], // Mon
      ['2026-10-10', 'Banana split', '10', '1400'], // Sat
    ];
    const novRows = [
      ['Fecha', 'Producto', 'Cantidad', 'Total'],
      ['2026-11-07', 'Banana split', '20', '2800'], // Sat
      ['2026-11-08', 'Agua embotellada', '10', '300'], // Sun
    ];

    const oct = extractMonthlySnapshots({
      rows: octRows,
      headerRowIndex: 0,
      columnMapping: { dateIndex: 0, productIndex: 1, quantityIndex: 2, totalIndex: 3 },
      productToDishMap: {
        'small simple cone': SAMPLE_DISHES[0].id,
        'banana split': SAMPLE_DISHES[1].id,
      },
      dishes: SAMPLE_DISHES,
      sourceFormat: 'xlsx',
    });

    const nov = extractMonthlySnapshots({
      rows: novRows,
      headerRowIndex: 0,
      columnMapping: { dateIndex: 0, productIndex: 1, quantityIndex: 2, totalIndex: 3 },
      productToDishMap: {
        'banana split': SAMPLE_DISHES[1].id,
      },
      dishes: SAMPLE_DISHES,
      sourceFormat: 'xlsx',
    });

    assert.equal(oct.snapshots.length, 1);
    assert.equal(oct.snapshots[0].month, '2026-10');
    assert.equal(oct.snapshots[0].totalVolume, 20);
    assert.equal(nov.snapshots[0].month, '2026-11');
    assert.equal(nov.snapshots[0].totalVolume, 30);

    const { merged, addedMonths, replacedMonths } = mergeMonthlySnapshots(
      oct.snapshots,
      nov.snapshots
    );
    assert.deepEqual(addedMonths, ['2026-11']);
    assert.deepEqual(replacedMonths, []);

    const combined = combineMonthlySnapshots(merged);
    // Grand volume = 50 (Oct 20 = 40%, Nov 30 = 60%, MoM = +50%)
    // Weekday (Mon 10) = 20%, Weekend (Sat 30 + Sun 10 = 40) = 80%
    assert.equal(combined.periodStart, '2026-10-05');
    assert.equal(combined.periodEnd, '2026-11-08');
    assert.equal(combined.daysCovered, 4);
    assert.equal(combined.weekdaySharePct, 20);
    assert.equal(combined.weekendSharePct, 80);
    assert.deepEqual(combined.peakDays, ['sat', 'mon']);
    assert.deepEqual(combined.monthlyTrend, [
      { month: '2026-10', sharePct: 40, momChangePct: null },
      { month: '2026-11', sharePct: 60, momChangePct: 50 },
    ]);
    assert.equal(combined.unmappedSharePct, 20);
    assert.equal(combined.productMix[0].name, 'Banana split');
    assert.equal(combined.productMix[0].volumeSharePct, 60);
    // Revenue total = 500 + 1400 + 2800 + 300 = 5000 -> Banana split = 4200 (84%)
    assert.equal(combined.productMix[0].revenueSharePct, 84);
  });

  it('enforces max 6 distinct months while allowing replacement of an existing month', () => {
    assert.equal(MAX_SALES_MONTHS, 6);
    const sixMonths = ['2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10'].map(
      (month) => ({
        month,
        periodStart: `${month}-01`,
        periodEnd: `${month}-28`,
        daysCovered: 20,
        totalVolume: 100,
        totalRevenue: null,
        dayVolumes: { mon: 50, sat: 50 },
        productStats: [{ dishId: null, name: 'Cone', volume: 100, revenue: null }],
        sourceFormat: 'csv',
      })
    );

    // Replacing existing 2026-10 when 6 months exist must succeed
    const replacement = mergeMonthlySnapshots(sixMonths, [{ ...sixMonths[5], totalVolume: 120 }]);
    assert.equal(replacement.merged.length, 6);
    assert.deepEqual(replacement.replacedMonths, ['2026-10']);
    assert.deepEqual(replacement.addedMonths, []);

    // Adding a 7th distinct month must throw MAX_SALES_MONTHS_EXCEEDED
    assert.throws(
      () =>
        mergeMonthlySnapshots(sixMonths, [
          { ...sixMonths[5], month: '2026-11', periodStart: '2026-11-01', periodEnd: '2026-11-28' },
        ]),
      /MAX_SALES_MONTHS_EXCEEDED/
    );
  });

  it('omits revenueSharePct when any accumulated month lacks revenue data and round-trips DB payloads', () => {
    const snaps = [
      {
        month: '2026-10',
        periodStart: '2026-10-01',
        periodEnd: '2026-10-31',
        daysCovered: 10,
        totalVolume: 10,
        totalRevenue: 500,
        dayVolumes: { mon: 10 },
        productStats: [{ dishId: null, name: 'Cone', volume: 10, revenue: 500 }],
        sourceFormat: 'xlsx',
      },
      {
        month: '2026-11',
        periodStart: '2026-11-01',
        periodEnd: '2026-11-30',
        daysCovered: 10,
        totalVolume: 10,
        totalRevenue: null,
        dayVolumes: { sat: 10 },
        productStats: [{ dishId: null, name: 'Cone', volume: 10, revenue: null }],
        sourceFormat: 'csv',
      },
    ];

    const combined = combineMonthlySnapshots(snaps);
    assert.equal(combined.productMix[0].revenueSharePct, null);

    const dbRow = toMonthlySnapshotDbPayload('user-1', snaps[0]);
    assert.equal(dbRow.user_id, 'user-1');
    assert.equal(dbRow.month, '2026-10');
    const restored = mapMonthlySnapshotFromDb(dbRow);
    assert.equal(restored.month, '2026-10');
    assert.equal(restored.totalVolume, 10);
    assert.equal(restored.totalRevenue, 500);
    assert.equal(mapMonthlySnapshotFromDb(null), null);
  });
});
