export const OPERATION_MODELS = ['storefront', 'delivery', 'kiosk_mall', 'hybrid', 'other'];
export const TARGET_SEGMENTS = ['budget', 'family', 'mid_range', 'premium', 'other'];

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

export function mapBusinessProfileFromDb(row) {
  if (!row) return null;

  return {
    businessType: row.business_type ?? '',
    city: row.city ?? '',
    country: row.country ?? '',
    operationModel: row.operation_model ?? null,
    targetSegment: row.target_segment ?? null,
    localNotes: row.local_notes ?? null,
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
