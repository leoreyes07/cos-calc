import { DEFAULT_EXCHANGE_RATE, roundTo } from './calculations.js';

export const OPERATION_MODELS = ['storefront', 'delivery', 'kiosk_mall', 'hybrid', 'other'];
export const TARGET_SEGMENTS = ['budget', 'family', 'mid_range', 'premium', 'other'];
export const DEFAULT_OPERATING_DAYS = 30;
export const MAX_EXCHANGE_RATE = 1000000;
export const MIN_OPERATING_DAYS = 1;
export const MAX_OPERATING_DAYS = 31;

const OPERATION_MODEL_SET = new Set(OPERATION_MODELS);
const TARGET_SEGMENT_SET = new Set(TARGET_SEGMENTS);

function sanitizeInputText(value, maxLength) {
  return String(value ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength)
    .trim();
}

export function getSafeBusinessExchangeRate(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return DEFAULT_EXCHANGE_RATE;
  }
  const rounded = roundTo(num, 4);
  if (rounded <= 0 || rounded > MAX_EXCHANGE_RATE) {
    return DEFAULT_EXCHANGE_RATE;
  }
  return rounded;
}

export function getSafeOperatingDays(value) {
  const num = Number(value);
  if (!Number.isInteger(num) || num < MIN_OPERATING_DAYS || num > MAX_OPERATING_DAYS) {
    return DEFAULT_OPERATING_DAYS;
  }
  return num;
}

export function mapBusinessProfileFromDb(row) {
  if (!row) return null;

  return {
    businessType: row.business_type ?? '',
    city: row.city ?? '',
    country: row.country ?? '',
    operationModel: row.operation_model ?? null,
    targetSegment: row.target_segment ?? null,
    localNotes: row.local_notes ?? null,
    exchangeRate: getSafeBusinessExchangeRate(row.exchange_rate),
    operatingDaysPerMonth: getSafeOperatingDays(row.operating_days_per_month),
  };
}

export function normalizeBusinessProfileInput(input = {}) {
  const businessType = sanitizeInputText(input.businessType, 80);
  const city = sanitizeInputText(input.city, 80);
  const country = sanitizeInputText(input.country, 80);

  const errors = {};
  if (businessType.length < 2) errors.businessType = 'required';
  if (city.length < 2) errors.city = 'required';
  if (country.length < 2) errors.country = 'required';

  const rawOp = typeof input.operationModel === 'string' ? input.operationModel.trim() : '';
  const operationModel = OPERATION_MODEL_SET.has(rawOp) ? rawOp : null;

  const rawSeg = typeof input.targetSegment === 'string' ? input.targetSegment.trim() : '';
  const targetSegment = TARGET_SEGMENT_SET.has(rawSeg) ? rawSeg : null;

  const cleanedNotes = sanitizeInputText(input.localNotes, 300);
  const localNotes = cleanedNotes ? cleanedNotes : null;

  const hasExchangeInput =
    input.exchangeRate !== undefined &&
    input.exchangeRate !== null &&
    String(input.exchangeRate).trim() !== '';
  let exchangeRate = DEFAULT_EXCHANGE_RATE;
  if (hasExchangeInput) {
    const parsedRate = Number(input.exchangeRate);
    const roundedRate = Number.isFinite(parsedRate) ? roundTo(parsedRate, 4) : NaN;
    if (!Number.isFinite(roundedRate) || roundedRate <= 0 || roundedRate > MAX_EXCHANGE_RATE) {
      errors.exchangeRate = 'invalid';
    } else {
      exchangeRate = roundedRate;
    }
  }

  const hasDaysInput =
    input.operatingDaysPerMonth !== undefined &&
    input.operatingDaysPerMonth !== null &&
    String(input.operatingDaysPerMonth).trim() !== '';
  let operatingDaysPerMonth = DEFAULT_OPERATING_DAYS;
  if (hasDaysInput) {
    const parsedDays = Number(input.operatingDaysPerMonth);
    if (
      !Number.isInteger(parsedDays) ||
      parsedDays < MIN_OPERATING_DAYS ||
      parsedDays > MAX_OPERATING_DAYS
    ) {
      errors.operatingDaysPerMonth = 'invalid';
    } else {
      operatingDaysPerMonth = parsedDays;
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    payload: {
      business_type: businessType,
      city,
      country,
      operation_model: operationModel,
      target_segment: targetSegment,
      local_notes: localNotes,
      exchange_rate: exchangeRate,
      operating_days_per_month: operatingDaysPerMonth,
    },
  };
}

export function isBusinessProfileComplete(profile) {
  if (!profile) return false;
  return (
    sanitizeInputText(profile.businessType, 80).length >= 2 &&
    sanitizeInputText(profile.city, 80).length >= 2 &&
    sanitizeInputText(profile.country, 80).length >= 2
  );
}
