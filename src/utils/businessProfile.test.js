import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_OPERATING_DAYS,
  OPERATION_MODELS,
  TARGET_SEGMENTS,
  mapBusinessProfileFromDb,
  normalizeBusinessProfileInput,
  isBusinessProfileComplete,
} from './businessProfile.js';
import { DEFAULT_EXCHANGE_RATE } from './calculations.js';

describe('businessProfile helpers', () => {
  it('exposes the exact closed enums matching the Postgres CHECK constraints', () => {
    assert.deepEqual(OPERATION_MODELS, ['storefront', 'delivery', 'kiosk_mall', 'hybrid', 'other']);
    assert.deepEqual(TARGET_SEGMENTS, ['budget', 'family', 'mid_range', 'premium', 'other']);
  });

  it('maps snake_case database rows to camelCase and returns null for empty rows', () => {
    assert.equal(mapBusinessProfileFromDb(null), null);

    const mapped = mapBusinessProfileFromDb({
      business_type: 'Ice cream shop',
      city: 'Managua',
      country: 'Nicaragua',
      operation_model: 'storefront',
      target_segment: 'family',
      local_notes: 'Near universities',
    });

    assert.deepEqual(mapped, {
      businessType: 'Ice cream shop',
      city: 'Managua',
      country: 'Nicaragua',
      operationModel: 'storefront',
      targetSegment: 'family',
      localNotes: 'Near universities',
      exchangeRate: DEFAULT_EXCHANGE_RATE,
      operatingDaysPerMonth: DEFAULT_OPERATING_DAYS,
    });
  });

  it('maps custom exchange_rate and operating_days_per_month from database rows', () => {
    const mapped = mapBusinessProfileFromDb({
      business_type: 'Coffee shop',
      city: 'San Jose',
      country: 'Costa Rica',
      operation_model: 'storefront',
      target_segment: 'mid_range',
      local_notes: null,
      exchange_rate: '515.2500',
      operating_days_per_month: 26,
    });

    assert.equal(mapped.exchangeRate, 515.25);
    assert.equal(mapped.operatingDaysPerMonth, 26);
  });

  it('normalizes, trims, caps lengths, and builds snake_case upsert payload', () => {
    const result = normalizeBusinessProfileInput({
      businessType: '  Heladeria artesanal  ',
      city: '  Managua ',
      country: ' Nicaragua  ',
      operationModel: 'hybrid',
      targetSegment: 'family',
      localNotes: `  ${'a'.repeat(350)}  `,
    });

    assert.equal(result.valid, true);
    assert.deepEqual(result.errors, {});
    assert.deepEqual(result.payload, {
      business_type: 'Heladeria artesanal',
      city: 'Managua',
      country: 'Nicaragua',
      operation_model: 'hybrid',
      target_segment: 'family',
      local_notes: 'a'.repeat(300),
      exchange_rate: DEFAULT_EXCHANGE_RATE,
      operating_days_per_month: DEFAULT_OPERATING_DAYS,
    });
  });

  it('validates custom exchangeRate and operatingDaysPerMonth matching Postgres CHECK bounds', () => {
    const validCustom = normalizeBusinessProfileInput({
      businessType: 'Ice cream shop',
      city: 'Managua',
      country: 'Nicaragua',
      exchangeRate: '37.15',
      operatingDaysPerMonth: '26',
    });

    assert.equal(validCustom.valid, true);
    assert.equal(validCustom.payload.exchange_rate, 37.15);
    assert.equal(validCustom.payload.operating_days_per_month, 26);

    const invalidZero = normalizeBusinessProfileInput({
      businessType: 'Ice cream shop',
      city: 'Managua',
      country: 'Nicaragua',
      exchangeRate: 0,
      operatingDaysPerMonth: 0,
    });

    assert.equal(invalidZero.valid, false);
    assert.equal(invalidZero.errors.exchangeRate, 'invalid');
    assert.equal(invalidZero.errors.operatingDaysPerMonth, 'invalid');

    const invalidBounds = normalizeBusinessProfileInput({
      businessType: 'Ice cream shop',
      city: 'Managua',
      country: 'Nicaragua',
      exchangeRate: 1000001,
      operatingDaysPerMonth: 32,
    });

    assert.equal(invalidBounds.valid, false);
    assert.equal(invalidBounds.errors.exchangeRate, 'invalid');
    assert.equal(invalidBounds.errors.operatingDaysPerMonth, 'invalid');

    const invalidFloatDays = normalizeBusinessProfileInput({
      businessType: 'Ice cream shop',
      city: 'Managua',
      country: 'Nicaragua',
      exchangeRate: 36.62,
      operatingDaysPerMonth: 26.5,
    });

    assert.equal(invalidFloatDays.valid, false);
    assert.equal(invalidFloatDays.errors.operatingDaysPerMonth, 'invalid');

    const tinyRoundsToZero = normalizeBusinessProfileInput({
      businessType: 'Ice cream shop',
      city: 'Managua',
      country: 'Nicaragua',
      exchangeRate: 0.00001,
      operatingDaysPerMonth: 30,
    });

    assert.equal(tinyRoundsToZero.valid, false);
    assert.equal(tinyRoundsToZero.errors.exchangeRate, 'invalid');
  });

  it('coerces blank or invalid optional enums and notes to null', () => {
    const result = normalizeBusinessProfileInput({
      businessType: 'Bakery',
      city: 'Leon',
      country: 'Nicaragua',
      operationModel: 'invalid_enum',
      targetSegment: '',
      localNotes: '   ',
    });

    assert.equal(result.valid, true);
    assert.equal(result.payload.operation_model, null);
    assert.equal(result.payload.target_segment, null);
    assert.equal(result.payload.local_notes, null);
  });

  it('rejects required fields shorter than 2 trimmed characters', () => {
    const result = normalizeBusinessProfileInput({
      businessType: ' A ',
      city: ' ',
      country: 'N',
    });

    assert.equal(result.valid, false);
    assert.equal(result.errors.businessType, 'required');
    assert.equal(result.errors.city, 'required');
    assert.equal(result.errors.country, 'required');
  });

  it('detects complete vs incomplete profiles', () => {
    assert.equal(isBusinessProfileComplete(null), false);
    assert.equal(
      isBusinessProfileComplete({ businessType: 'Cafe', city: 'M', country: 'Nicaragua' }),
      false
    );
    assert.equal(
      isBusinessProfileComplete({ businessType: 'Cafe', city: 'Managua', country: 'Nicaragua' }),
      true
    );
  });
});
