export const SUPPORTED_SALES_EXTENSIONS = ['xlsx', 'xls', 'csv', 'tsv'];
export const MAX_SALES_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_PARSED_ROWS = 25000;

const SUPPORTED_EXT_SET = new Set(SUPPORTED_SALES_EXTENSIONS);
const DAY_INDEX_TO_CODE = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

const HEADER_KEYWORDS = {
  date: [
    'fecha',
    'date',
    'dia',
    'day',
    'fecha venta',
    'fecha de venta',
    'fecha emision',
    'created',
    'timestamp',
    'periodo',
    'period',
  ],
  product: [
    'producto',
    'product',
    'articulo',
    'item',
    'plato',
    'dish',
    'descripcion',
    'description',
    'nombre',
    'concepto',
    'detalle',
    'referencia',
    'sku',
  ],
  quantity: [
    'cantidad',
    'cant',
    'qty',
    'quantity',
    'unidades',
    'units',
    'volumen',
    'piezas',
    'count',
    'vendidos',
  ],
  total: [
    'total',
    'subtotal',
    'importe',
    'monto',
    'valor',
    'venta',
    'ventas',
    'ingresos',
    'revenue',
    'amount',
    'neto',
    'precio total',
    'total venta',
  ],
};

const PII_HEADER_TOKENS = new Set([
  'cliente',
  'customer',
  'cajero',
  'cashier',
  'vendedor',
  'seller',
  'empleado',
  'employee',
  'correo',
  'email',
  'telefono',
  'phone',
  'ruc',
  'nit',
  'cedula',
]);

export function normalizeLookupText(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function detectSalesFileFormat(filename) {
  if (typeof filename !== 'string') return null;
  const trimmed = filename.trim();
  const dotIndex = trimmed.lastIndexOf('.');
  if (dotIndex <= 0 || dotIndex === trimmed.length - 1) return null;
  const ext = trimmed.slice(dotIndex + 1).toLowerCase();
  return SUPPORTED_EXT_SET.has(ext) ? ext : null;
}

function detectDelimiter(text) {
  const sampleLines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 10);

  const candidates = [',', ';', '\t'];
  let bestDelimiter = ',';
  let bestScore = -1;

  for (const delimiter of candidates) {
    let score = 0;
    for (const line of sampleLines) {
      let inQuotes = false;
      for (let i = 0; i < line.length; i += 1) {
        const ch = line[i];
        if (ch === '"') {
          if (inQuotes && line[i + 1] === '"') {
            i += 1;
          } else {
            inQuotes = !inQuotes;
          }
        } else if (!inQuotes && ch === delimiter) {
          score += 1;
        }
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestDelimiter = delimiter;
    }
  }

  return bestDelimiter;
}

export function parseDelimitedText(text, forcedDelimiter = null) {
  const cleaned = String(text ?? '').replace(/^\uFEFF/, '');
  const delimiter = forcedDelimiter || detectDelimiter(cleaned);

  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];

    if (inQuotes) {
      if (ch === '"') {
        if (cleaned[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"' && field === '') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && cleaned[i + 1] === '\n') {
        i += 1;
      }
      row.push(field);
      field = '';
      if (row.some((cell) => cell.trim() !== '')) {
        rows.push(row);
        if (rows.length >= MAX_PARSED_ROWS) break;
      }
      row = [];
    } else {
      field += ch;
    }
  }

  if ((field !== '' || row.length > 0) && rows.length < MAX_PARSED_ROWS) {
    row.push(field);
    if (row.some((cell) => cell.trim() !== '')) {
      rows.push(row);
    }
  }

  return {
    sheets: [{ name: 'Sheet1', rows }],
  };
}

export async function parseSpreadsheetBuffer(arrayBuffer) {
  const XLSX = await import('xlsx');
  const workbook = XLSX.read(arrayBuffer, {
    type: 'array',
    cellDates: false,
    raw: true,
    sheetRows: MAX_PARSED_ROWS,
  });

  const sheets = [];
  for (const sheetName of workbook.SheetNames || []) {
    const sheet = workbook.Sheets?.[sheetName];
    if (!sheet) continue;
    const rawRows = XLSX.utils.sheet_to_json(sheet, {
      header: 1,
      defval: '',
      blankrows: true,
      raw: true,
    });

    const cappedRows = rawRows.slice(0, MAX_PARSED_ROWS);
    const hasData = cappedRows.some(
      (r) => Array.isArray(r) && r.some((cell) => String(cell ?? '').trim() !== '')
    );

    if (hasData) {
      sheets.push({ name: sheetName, rows: cappedRows });
    }
  }

  return { sheets };
}

export async function parseSalesFile(file) {
  if (!file || typeof file.name !== 'string') {
    throw new Error('INVALID_FILE');
  }

  const format = detectSalesFileFormat(file.name);
  if (!format) {
    throw new Error('UNSUPPORTED_FILE_FORMAT');
  }

  if (typeof file.size === 'number' && file.size > MAX_SALES_FILE_BYTES) {
    throw new Error('FILE_TOO_LARGE');
  }

  if (format === 'csv' || format === 'tsv') {
    const text = await file.text();
    const parsed = parseDelimitedText(text, format === 'tsv' ? '\t' : null);
    return { format, sheets: parsed.sheets };
  }

  const buffer = await file.arrayBuffer();
  const parsed = await parseSpreadsheetBuffer(buffer);
  return { format, sheets: parsed.sheets };
}

function matchHeaderRole(cellText) {
  const normalized = normalizeLookupText(cellText);
  if (!normalized) return null;

  for (const [role, keywords] of Object.entries(HEADER_KEYWORDS)) {
    if (keywords.some((kw) => normalized === kw || normalized.includes(kw))) {
      return role;
    }
  }
  return null;
}

export function detectHeaderRowIndex(rows, maxScan = 15) {
  if (!Array.isArray(rows) || rows.length === 0) return 0;

  const limit = Math.min(rows.length, maxScan);
  let bestIndex = 0;
  let bestScore = -1;
  let firstMultiCellIndex = -1;

  for (let i = 0; i < limit; i += 1) {
    const row = rows[i];
    if (!Array.isArray(row)) continue;

    const nonEmptyCells = row.filter((cell) => String(cell ?? '').trim() !== '');
    if (nonEmptyCells.length >= 2 && firstMultiCellIndex === -1) {
      firstMultiCellIndex = i;
    }
    if (nonEmptyCells.length < 2) continue;

    const matchedRoles = new Set();
    let stringCells = 0;
    for (const cell of row) {
      const text = String(cell ?? '').trim();
      if (!text) continue;
      if (Number.isNaN(Number(text))) stringCells += 1;
      const role = matchHeaderRole(text);
      if (role) matchedRoles.add(role);
    }

    const score = matchedRoles.size * 10 + (stringCells >= 2 ? 1 : 0);
    if (score > bestScore) {
      bestScore = score;
      bestIndex = i;
    }
  }

  if (bestScore >= 10) return bestIndex;
  return firstMultiCellIndex >= 0 ? firstMultiCellIndex : 0;
}

function isLikelyPiiHeader(normalized) {
  const tokens = normalized.split(/[^a-z0-9]+/).filter(Boolean);
  return tokens.some((token) => PII_HEADER_TOKENS.has(token));
}

export function suggestColumnMapping(headers) {
  const result = {
    dateIndex: -1,
    productIndex: -1,
    quantityIndex: -1,
    totalIndex: -1,
  };

  if (!Array.isArray(headers)) return result;

  const usedIndices = new Set();

  const assignFirstMatch = (role, targetKey) => {
    const keywords = HEADER_KEYWORDS[role];

    for (let i = 0; i < headers.length; i += 1) {
      if (usedIndices.has(i)) continue;
      const normalized = normalizeLookupText(headers[i]);
      if (!normalized || isLikelyPiiHeader(normalized)) continue;
      if (keywords.some((kw) => normalized === kw)) {
        result[targetKey] = i;
        usedIndices.add(i);
        return;
      }
    }

    for (let i = 0; i < headers.length; i += 1) {
      if (usedIndices.has(i)) continue;
      const normalized = normalizeLookupText(headers[i]);
      if (!normalized || isLikelyPiiHeader(normalized)) continue;
      if (keywords.some((kw) => normalized.includes(kw))) {
        result[targetKey] = i;
        usedIndices.add(i);
        return;
      }
    }
  };

  assignFirstMatch('date', 'dateIndex');
  assignFirstMatch('product', 'productIndex');
  assignFirstMatch('quantity', 'quantityIndex');
  assignFirstMatch('total', 'totalIndex');

  return result;
}

function buildValidatedDate(year, month, day) {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    return null;
  }
  if (year < 1970 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  const utcMs = Date.UTC(year, month - 1, day);
  const dateObj = new Date(utcMs);
  if (
    dateObj.getUTCFullYear() !== year ||
    dateObj.getUTCMonth() + 1 !== month ||
    dateObj.getUTCDate() !== day
  ) {
    return null;
  }

  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');

  return {
    isoDate: `${year}-${mm}-${dd}`,
    year,
    month: `${year}-${mm}`,
    dayOfWeek: DAY_INDEX_TO_CODE[dateObj.getUTCDay()],
  };
}

export function parseFlexibleDate(value) {
  if (value === null || value === undefined || value === '') return null;

  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return buildValidatedDate(
      value.getUTCFullYear(),
      value.getUTCMonth() + 1,
      value.getUTCDate()
    );
  }

  if (typeof value === 'number' && Number.isFinite(value)) {
    const serial = Math.floor(value);
    if (serial < 25569 || serial > 80000) return null;
    const excelEpochMs = Date.UTC(1899, 11, 30);
    const utcDate = new Date(excelEpochMs + serial * 86400000);
    return buildValidatedDate(
      utcDate.getUTCFullYear(),
      utcDate.getUTCMonth() + 1,
      utcDate.getUTCDate()
    );
  }

  const raw = String(value).trim();
  if (!raw) return null;

  // Numeric string representing an Excel serial date
  if (/^\d{5}(\.\d+)?$/.test(raw)) {
    return parseFlexibleDate(Number(raw));
  }

  // ISO YYYY-MM-DD or YYYY/MM/DD (with optional time)
  const isoMatch = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s].*)?$/);
  if (isoMatch) {
    return buildValidatedDate(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3]));
  }

  // DD/MM/YYYY or DD-MM-YYYY (defaults to LATAM DD/MM/YYYY unless middle > 12)
  const dmyMatch = raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})(?:[T\s].*)?$/);
  if (dmyMatch) {
    const first = Number(dmyMatch[1]);
    const second = Number(dmyMatch[2]);
    let year = Number(dmyMatch[3]);
    if (year < 100) {
      year += year >= 70 ? 1900 : 2000;
    }

    if (second > 12 && first <= 12) {
      return buildValidatedDate(year, first, second);
    }
    return buildValidatedDate(year, second, first);
  }

  return null;
}

export function parseFlexibleNumber(value) {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }

  const raw = String(value ?? '').trim();
  if (!raw) return null;

  const cleaned = raw
    .replace(/\b(?:USD|NIO|EUR|MXN|COP|PEN|CRC|GTQ|HNL)\b/gi, '')
    .replace(/(?:C\$|[$€£¥])/gi, '')
    .replace(/\s+/g, '');

  if (!cleaned || !/\d/.test(cleaned)) return null;

  let normalized = cleaned;
  const lastComma = cleaned.lastIndexOf(',');
  const lastDot = cleaned.lastIndexOf('.');

  if (lastComma !== -1 && lastDot !== -1) {
    if (lastComma > lastDot) {
      // European/LATAM format: 1.250,75
      normalized = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      // US/standard format: 1,250.75
      normalized = cleaned.replace(/,/g, '');
    }
  } else if (lastComma !== -1) {
    if (/^[+-]?\d{1,3}(,\d{3})+$/.test(cleaned)) {
      normalized = cleaned.replace(/,/g, '');
    } else {
      normalized = cleaned.replace(',', '.');
    }
  } else if (/^[+-]?\d{1,3}(\.\d{3}){2,}$/.test(cleaned)) {
    // Multi-dot LATAM thousands: 1.250.000
    normalized = cleaned.replace(/\./g, '');
  }

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}
