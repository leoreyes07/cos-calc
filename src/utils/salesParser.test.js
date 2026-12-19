import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  SUPPORTED_SALES_EXTENSIONS,
  MAX_SALES_FILE_BYTES,
  detectSalesFileFormat,
  parseDelimitedText,
  parseSpreadsheetBuffer,
  parseSalesFile,
  detectHeaderRowIndex,
  suggestColumnMapping,
  parseFlexibleDate,
  parseFlexibleNumber,
} from './salesParser.js';

describe('salesParser: format detection and delimited parsing', () => {
  it('supports xlsx, xls, csv, and tsv extensions case-insensitively and rejects unsupported formats', () => {
    assert.deepEqual(SUPPORTED_SALES_EXTENSIONS, ['xlsx', 'xls', 'csv', 'tsv']);
    assert.equal(detectSalesFileFormat('ventas_treinta.XLSX'), 'xlsx');
    assert.equal(detectSalesFileFormat('report.xls'), 'xls');
    assert.equal(detectSalesFileFormat('sales.csv'), 'csv');
    assert.equal(detectSalesFileFormat('export.tsv'), 'tsv');
    assert.equal(detectSalesFileFormat('report.pdf'), null);
    assert.equal(detectSalesFileFormat('no_extension'), null);
  });

  it('parses CSV with UTF-8 BOM, semicolons, quoted commas, and escaped quotes', () => {
    const csv = '\uFEFFFecha;Producto;Cantidad;Total\r\n15/03/2026;"Cono ""Doble""; Vainilla";3;C$ 285.00\r\n16/03/2026;Banana Split;2;C$ 280.00\r\n';
    const parsed = parseDelimitedText(csv);

    assert.equal(parsed.sheets.length, 1);
    assert.equal(parsed.sheets[0].rows.length, 3);
    assert.deepEqual(parsed.sheets[0].rows[0], ['Fecha', 'Producto', 'Cantidad', 'Total']);
    assert.deepEqual(parsed.sheets[0].rows[1], ['15/03/2026', 'Cono "Doble"; Vainilla', '3', 'C$ 285.00']);
  });

  it('parses TSV files cleanly', () => {
    const tsv = 'Date\tItem\tQty\tAmount\n2026-04-01\tSmall cone\t5\t$10.00\n';
    const parsed = parseDelimitedText(tsv, '\t');

    assert.deepEqual(parsed.sheets[0].rows[0], ['Date', 'Item', 'Qty', 'Amount']);
    assert.deepEqual(parsed.sheets[0].rows[1], ['2026-04-01', 'Small cone', '5', '$10.00']);
  });

  it('handles unquoted inch marks mid-field without swallowing following rows', () => {
    const csv = 'Fecha,Producto,Cantidad\n2026-03-01,Pizza 12",2\n2026-03-02,Cono simple,5\n';
    const parsed = parseDelimitedText(csv);

    assert.equal(parsed.sheets[0].rows.length, 3);
    assert.deepEqual(parsed.sheets[0].rows[1], ['2026-03-01', 'Pizza 12"', '2']);
    assert.deepEqual(parsed.sheets[0].rows[2], ['2026-03-02', 'Cono simple', '5']);
  });

  it('parses real XLSX buffers generated with SheetJS including multiple sheets', async () => {
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ['Reporte de Ventas - Treinta'],
      ['Periodo: Marzo 2026'],
      [],
      ['Fecha de Venta', 'Nombre Cliente', 'Producto', 'Cantidad', 'Monto Total'],
      [46096, 'Juan Perez', 'Cono simple', 4, 200],
      [46097, 'Maria Lopez', 'Banana split', 2, 280],
    ]);
    const ws2 = XLSX.utils.aoa_to_sheet([
      ['Resumen', 'Valor'],
      ['Total', 480],
    ]);
    XLSX.utils.book_append_sheet(wb, ws, 'Ventas');
    XLSX.utils.book_append_sheet(wb, ws2, 'Resumen');
    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });

    const parsed = await parseSpreadsheetBuffer(buf);
    assert.equal(parsed.sheets.length, 2);
    assert.equal(parsed.sheets[0].name, 'Ventas');
    assert.equal(parsed.sheets[1].name, 'Resumen');

    const headerIdx = detectHeaderRowIndex(parsed.sheets[0].rows);
    assert.equal(headerIdx, 3);

    const mapping = suggestColumnMapping(parsed.sheets[0].rows[headerIdx]);
    assert.deepEqual(mapping, {
      dateIndex: 0,
      productIndex: 2,
      quantityIndex: 3,
      totalIndex: 4,
    });

    const englishInvoiceMapping = suggestColumnMapping([
      'Invoice Date',
      'Customer Name',
      'Product',
      'Units',
      'Total Factura',
    ]);
    assert.deepEqual(englishInvoiceMapping, {
      dateIndex: 0,
      productIndex: 2,
      quantityIndex: 3,
      totalIndex: 4,
    });
  });

  it('validates file format and size limits in parseSalesFile', async () => {
    await assert.rejects(() => parseSalesFile(null), /INVALID_FILE/);
    await assert.rejects(
      () => parseSalesFile({ name: 'report.pdf', size: 100 }),
      /UNSUPPORTED_FILE_FORMAT/
    );
    await assert.rejects(
      () => parseSalesFile({ name: 'huge.csv', size: MAX_SALES_FILE_BYTES + 1 }),
      /FILE_TOO_LARGE/
    );
  });
});

describe('salesParser: date and number normalization', () => {
  it('parses ISO dates, LATAM DD/MM/YYYY dates, and Excel serial numbers accurately in UTC', () => {
    // 2026-03-14 is Saturday, 2026-03-16 is Monday
    assert.deepEqual(parseFlexibleDate('2026-03-14'), {
      isoDate: '2026-03-14',
      year: 2026,
      month: '2026-03',
      dayOfWeek: 'sat',
    });

    assert.deepEqual(parseFlexibleDate('16/03/2026 14:30:00'), {
      isoDate: '2026-03-16',
      year: 2026,
      month: '2026-03',
      dayOfWeek: 'mon',
    });

    // Excel serial 46096 = 2026-03-15 (Sunday)
    assert.deepEqual(parseFlexibleDate(46096), {
      isoDate: '2026-03-15',
      year: 2026,
      month: '2026-03',
      dayOfWeek: 'sun',
    });

    assert.equal(parseFlexibleDate('2026-02-31'), null);
    assert.equal(parseFlexibleDate('not-a-date'), null);
  });

  it('parses currency-prefixed, ISO codes, multi-dot LATAM, and negative comma-grouped numbers safely', () => {
    assert.equal(parseFlexibleNumber('C$ 1,250.50'), 1250.5);
    assert.equal(parseFlexibleNumber('COP 1,500'), 1500);
    assert.equal(parseFlexibleNumber('CRC 2500'), 2500);
    assert.equal(parseFlexibleNumber('$45.00'), 45);
    assert.equal(parseFlexibleNumber('1.250,75'), 1250.75);
    assert.equal(parseFlexibleNumber('1.250.000'), 1250000);
    assert.equal(parseFlexibleNumber('-1,250'), -1250);
    assert.equal(parseFlexibleNumber('12,5'), 12.5);
    assert.equal(parseFlexibleNumber(18), 18);
    assert.equal(parseFlexibleNumber('C123'), null);
    assert.equal(parseFlexibleNumber(''), null);
    assert.equal(parseFlexibleNumber('abc'), null);
  });
});
