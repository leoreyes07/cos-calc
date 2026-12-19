import { roundTo } from './calculations.js';
import {
  SUPPORTED_SALES_EXTENSIONS,
  normalizeLookupText,
  parseFlexibleDate,
  parseFlexibleNumber,
} from './salesParser.js';

export const WEEKDAY_CODES = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

const WEEKDAY_SET = new Set(WEEKDAY_CODES);
const BUSINESS_DAY_SET = new Set(['mon', 'tue', 'wed', 'thu', 'fri']);
const SUPPORTED_FORMAT_SET = new Set(SUPPORTED_SALES_EXTENSIONS);

function sanitizeProductName(value) {
  return String(value ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

export function extractUniqueProducts(rows, headerRowIndex, productIndex) {
  if (!Array.isArray(rows) || productIndex < 0) return [];

  const counts = new Map();
  const displayNames = new Map();

  for (let i = headerRowIndex + 1; i < rows.length; i += 1) {
    const row = rows[i];
    if (!Array.isArray(row)) continue;
    const display = sanitizeProductName(row[productIndex]);
    if (!display) continue;
    const key = normalizeLookupText(display);
    if (!key) continue;

    counts.set(key, (counts.get(key) || 0) + 1);
    if (!displayNames.has(key)) {
      displayNames.set(key, display);
    }
  }

  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([key, rowCount]) => ({
      key,
      name: displayNames.get(key),
      rowCount,
    }));
}

export function suggestDishMatches(productNames, dishes = []) {
  const matches = {};
  if (!Array.isArray(productNames) || !Array.isArray(dishes) || dishes.length === 0) {
    return matches;
  }

  const normalizedDishes = dishes
    .map((dish) => ({
      id: dish.id,
      norm: normalizeLookupText(dish.name),
    }))
    .filter((d) => d.id && d.norm);

  for (const rawName of productNames) {
    const key = normalizeLookupText(rawName);
    if (!key) continue;

    const exact = normalizedDishes.find((d) => d.norm === key);
    if (exact) {
      matches[key] = exact.id;
      continue;
    }

    if (key.length >= 4) {
      const partial = normalizedDishes.find(
        (d) => d.norm.length >= 4 && (key.includes(d.norm) || d.norm.includes(key))
      );
      if (partial) {
        matches[key] = partial.id;
      }
    }
  }

  return matches;
}

export function aggregateSalesSummary({
  rows,
  headerRowIndex = 0,
  columnMapping,
  productToDishMap = {},
  dishes = [],
  sourceFormat = null,
}) {
  if (!Array.isArray(rows) || !columnMapping) {
    throw new Error('INVALID_SALES_DATA');
  }

  const { dateIndex = -1, productIndex = -1, quantityIndex = -1, totalIndex = -1 } = columnMapping;
  if (dateIndex < 0 || productIndex < 0) {
    throw new Error('MISSING_REQUIRED_COLUMNS');
  }

  const dishById = new Map(
    (dishes || []).filter((d) => d && d.id).map((d) => [d.id, sanitizeProductName(d.name)])
  );

  const distinctDates = new Set();
  const dayVolume = new Map(WEEKDAY_CODES.map((code) => [code, 0]));
  const monthVolume = new Map();
  const productBuckets = new Map();

  let minDate = null;
  let maxDate = null;
  let totalVolume = 0;
  let totalRevenue = 0;
  let hasAnyRevenue = false;
  let weekdayVolume = 0;
  let unmappedVolume = 0;
  let parsedRows = 0;
  let skippedRows = 0;

  for (let i = headerRowIndex + 1; i < rows.length; i += 1) {
    const row = rows[i];
    if (!Array.isArray(row) || row.every((cell) => String(cell ?? '').trim() === '')) {
      continue;
    }

    const parsedDate = parseFlexibleDate(row[dateIndex]);
    const displayProduct = sanitizeProductName(row[productIndex]);
    const productKey = normalizeLookupText(displayProduct);

    const parsedQty = quantityIndex >= 0 ? parseFlexibleNumber(row[quantityIndex]) : 1;

    if (!parsedDate || !productKey || parsedQty === null || parsedQty <= 0) {
      skippedRows += 1;
      continue;
    }

    const parsedTotal = totalIndex >= 0 ? parseFlexibleNumber(row[totalIndex]) : null;
    const validTotal = parsedTotal !== null && parsedTotal > 0 ? parsedTotal : 0;
    if (validTotal > 0) {
      hasAnyRevenue = true;
      totalRevenue += validTotal;
    }

    parsedRows += 1;
    totalVolume += parsedQty;
    distinctDates.add(parsedDate.isoDate);

    if (!minDate || parsedDate.isoDate < minDate) minDate = parsedDate.isoDate;
    if (!maxDate || parsedDate.isoDate > maxDate) maxDate = parsedDate.isoDate;

    dayVolume.set(parsedDate.dayOfWeek, (dayVolume.get(parsedDate.dayOfWeek) || 0) + parsedQty);
    if (BUSINESS_DAY_SET.has(parsedDate.dayOfWeek)) {
      weekdayVolume += parsedQty;
    }

    monthVolume.set(parsedDate.month, (monthVolume.get(parsedDate.month) || 0) + parsedQty);

    const mappedDishId = Object.hasOwn(productToDishMap, productKey)
      ? productToDishMap[productKey]
      : null;
    const validDishId = mappedDishId && dishById.has(mappedDishId) ? mappedDishId : null;
    const bucketKey = validDishId ? `dish:${validDishId}` : `raw:${productKey}`;
    const bucketName = validDishId ? dishById.get(validDishId) : displayProduct;

    if (!validDishId) {
      unmappedVolume += parsedQty;
    }

    const existing = productBuckets.get(bucketKey);
    if (existing) {
      existing.volume += parsedQty;
      existing.revenue += validTotal;
    } else {
      productBuckets.set(bucketKey, {
        dishId: validDishId,
        name: bucketName,
        volume: parsedQty,
        revenue: validTotal,
      });
    }
  }

  if (parsedRows === 0 || totalVolume <= 0 || !minDate || !maxDate) {
    throw new Error('NO_VALID_SALES_ROWS');
  }

  const weekdaySharePct = roundTo((weekdayVolume / totalVolume) * 100, 2);
  const weekendSharePct = roundTo(100 - weekdaySharePct, 2);

  const peakDays = Array.from(dayVolume.entries())
    .filter(([, vol]) => vol > 0)
    .sort((a, b) => b[1] - a[1] || WEEKDAY_CODES.indexOf(a[0]) - WEEKDAY_CODES.indexOf(b[0]))
    .slice(0, 2)
    .map(([code]) => code);

  const sortedMonths = Array.from(monthVolume.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-24);

  const monthlyTrend = sortedMonths.map(([month, vol], idx) => {
    const sharePct = roundTo((vol / totalVolume) * 100, 2);
    let momChangePct = null;
    if (idx > 0) {
      const prevVol = sortedMonths[idx - 1][1];
      if (prevVol > 0) {
        momChangePct = roundTo(((vol - prevVol) / prevVol) * 100, 1);
      }
    }
    return { month, sharePct, momChangePct };
  });

  const productMix = Array.from(productBuckets.values())
    .sort((a, b) => b.volume - a.volume || a.name.localeCompare(b.name))
    .slice(0, 50)
    .map((bucket) => ({
      dishId: bucket.dishId,
      name: bucket.name,
      volumeSharePct: roundTo((bucket.volume / totalVolume) * 100, 2),
      revenueSharePct:
        hasAnyRevenue && totalRevenue > 0
          ? roundTo((bucket.revenue / totalRevenue) * 100, 2)
          : null,
    }));

  const unmappedSharePct = roundTo((unmappedVolume / totalVolume) * 100, 2);
  const safeFormat =
    typeof sourceFormat === 'string' && SUPPORTED_FORMAT_SET.has(sourceFormat)
      ? sourceFormat
      : null;

  const mappedProducts = Array.from(productBuckets.values()).filter((b) => b.dishId !== null).length;

  return {
    summary: {
      periodStart: minDate,
      periodEnd: maxDate,
      daysCovered: Math.min(3660, Math.max(1, distinctDates.size)),
      weekdaySharePct,
      weekendSharePct,
      peakDays,
      monthlyTrend,
      productMix,
      unmappedSharePct,
      sourceFormat: safeFormat,
    },
    stats: {
      parsedRows,
      skippedRows,
      distinctProducts: productBuckets.size,
      mappedProducts,
    },
  };
}

export function mapSalesSummaryFromDb(row) {
  if (!row) return null;

  return {
    periodStart: row.period_start,
    periodEnd: row.period_end,
    daysCovered: Number(row.days_covered),
    weekdaySharePct: Number(row.weekday_share_pct),
    weekendSharePct: Number(row.weekend_share_pct),
    peakDays: Array.isArray(row.peak_days)
      ? Array.from(new Set(row.peak_days.filter((d) => WEEKDAY_SET.has(d))))
      : [],
    monthlyTrend: Array.isArray(row.monthly_trend) ? row.monthly_trend : [],
    productMix: Array.isArray(row.product_mix) ? row.product_mix : [],
    unmappedSharePct: Number(row.unmapped_share_pct ?? 0),
    sourceFormat: row.source_format ?? null,
    updatedAt: row.updated_at ?? null,
  };
}

export function toSalesSummaryDbPayload(userId, summary) {
  const deduplicatedPeakDays = Array.isArray(summary.peakDays)
    ? Array.from(new Set(summary.peakDays.filter((d) => WEEKDAY_SET.has(d)))).slice(0, 7)
    : [];

  return {
    user_id: userId,
    period_start: summary.periodStart,
    period_end: summary.periodEnd,
    days_covered: Math.min(3660, Math.max(1, Math.round(Number(summary.daysCovered) || 1))),
    weekday_share_pct: roundTo(Number(summary.weekdaySharePct) || 0, 2),
    weekend_share_pct: roundTo(Number(summary.weekendSharePct) || 0, 2),
    peak_days: deduplicatedPeakDays,
    monthly_trend: Array.isArray(summary.monthlyTrend) ? summary.monthlyTrend.slice(0, 24) : [],
    product_mix: Array.isArray(summary.productMix) ? summary.productMix.slice(0, 50) : [],
    unmapped_share_pct: roundTo(Number(summary.unmappedSharePct) || 0, 2),
    source_format:
      typeof summary.sourceFormat === 'string' && SUPPORTED_FORMAT_SET.has(summary.sourceFormat)
        ? summary.sourceFormat
        : null,
  };
}
