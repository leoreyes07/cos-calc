import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  OPERATION_MODELS,
  TARGET_SEGMENTS,
  mapBusinessProfileFromDb,
  normalizeBusinessProfileInput,
  isBusinessProfileComplete,
} from './businessProfile.js';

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
    });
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
    });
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
