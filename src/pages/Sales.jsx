import { useMemo, useRef, useState } from 'react';
import {
  SUPPORTED_SALES_EXTENSIONS,
  detectHeaderRowIndex,
  parseSalesFile,
  suggestColumnMapping,
} from '../utils/salesParser';
import {
  MAX_SALES_MONTHS,
  combineMonthlySnapshots,
  extractMonthlySnapshots,
  extractUniqueProducts,
  mergeMonthlySnapshots,
  suggestDishMatches,
} from '../utils/salesAggregator';
import { useTranslation } from '../i18n/LanguageContext';

function formatColumnLabel(headerValue, index, t) {
  const cleaned = String(headerValue ?? '').trim();
  return cleaned || t('sales.columnFallback', { num: index + 1 });
}

function SalesSummaryView({ summary, title, actions = null }) {
  const { t } = useTranslation();
  const topProducts = (summary.productMix || []).slice(0, 12);
  const monthlyTrend = summary.monthlyTrend || [];
  const peakDaysLabel =
    summary.peakDays && summary.peakDays.length > 0
      ? summary.peakDays.map((code) => t(`sales.day.${code}`)).join(', ')
      : '-';

  return (
    <div className="card sales-summary-card stack-sm">
      <div className="row-between sales-card-header">
        <div>
          <h3 className="section-title" style={{ marginBottom: 0 }}>
            {title}
          </h3>
          <p className="sales-meta-text">
            {t('sales.periodRange', {
              start: summary.periodStart,
              end: summary.periodEnd,
              days: summary.daysCovered,
            })}
          </p>
        </div>
        {actions}
      </div>

      <div className="sales-metrics-grid">
        <div className="sales-metric-box">
          <p className="stat-label">{t('sales.weekdayVsWeekend')}</p>
          <p className="sales-metric-value">
            {summary.weekdaySharePct.toFixed(1)}% / {summary.weekendSharePct.toFixed(1)}%
          </p>
        </div>
        <div className="sales-metric-box">
          <p className="stat-label">{t('sales.peakDays')}</p>
          <p className="sales-metric-value">{peakDaysLabel}</p>
        </div>
        <div className="sales-metric-box">
          <p className="stat-label">{t('sales.unmappedShare')}</p>
          <p className="sales-metric-value">{summary.unmappedSharePct.toFixed(1)}%</p>
        </div>
      </div>

      {monthlyTrend.length > 0 && (
        <div className="stack-sm">
          <p className="business-profile-label">{t('sales.monthlyTrendTitle')}</p>
          <div className="sales-months-grid">
            {monthlyTrend.map((item) => {
              const momClass =
                item.momChangePct === null
                  ? 'sale-meta-label'
                  : item.momChangePct >= 0
                    ? 'profit-positive'
                    : 'profit-negative';
              const momText =
                item.momChangePct === null
                  ? t('sales.baseMonth')
                  : `${item.momChangePct > 0 ? '+' : ''}${item.momChangePct.toFixed(1)}%`;

              return (
                <div key={item.month} className="sales-month-chip">
                  <span className="font-medium">{item.month}</span>
                  <span>{item.sharePct.toFixed(1)}%</span>
                  <span className={momClass}>{momText}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {topProducts.length > 0 && (
        <div className="stack-sm">
          <p className="business-profile-label">{t('sales.productMixTitle')}</p>
          <div className="sales-mix-list">
            {topProducts.map((item, idx) => (
              <div key={`${item.dishId || 'raw'}-${item.name}-${idx}`} className="sales-mix-row">
                <div className="row-between">
                  <span className="sales-mix-name">
                    {item.name}{' '}
                    {item.dishId && (
                      <span className="sales-recipe-badge">{t('sales.linkedBadge')}</span>
                    )}
                  </span>
                  <span className="sales-mix-pct">
                    {item.volumeSharePct.toFixed(1)}% {t('sales.volShort')}
                    {item.revenueSharePct !== null
                      ? ` | ${item.revenueSharePct.toFixed(1)}% ${t('sales.revShort')}`
                      : ''}
                  </span>
                </div>
                <div className="sales-bar-track">
                  <div
                    className="sales-bar-fill"
                    style={{ width: `${Math.min(100, Math.max(2, item.volumeSharePct))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function Sales({
  dishes,
  salesSummary,
  monthlySnapshots = [],
  onSaveSnapshots,
  onDeleteMonth,
  onDeleteAll,
}) {
  const { language, t } = useTranslation();
  const fileInputRef = useRef(null);

  const [parsedFile, setParsedFile] = useState(null);
  const [selectedSheetIndex, setSelectedSheetIndex] = useState(0);
  const [headerRowIndex, setHeaderRowIndex] = useState(0);
  const [columnMapping, setColumnMapping] = useState({
    dateIndex: -1,
    productIndex: -1,
    quantityIndex: -1,
    totalIndex: -1,
  });
  const [productToDishMap, setProductToDishMap] = useState({});
  const [parseError, setParseError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmMonthDelete, setConfirmMonthDelete] = useState('');
  const [deletingMonth, setDeletingMonth] = useState('');

  const activeSheet = parsedFile?.sheets?.[selectedSheetIndex] || null;
  const activeRows = activeSheet?.rows || [];
  const headerRow = activeRows[headerRowIndex] || [];

  const applySheetDetection = (rows, nextHeaderIdx = null) => {
    const detectedHeader = nextHeaderIdx !== null ? nextHeaderIdx : detectHeaderRowIndex(rows);
    const headers = rows[detectedHeader] || [];
    const suggestedMapping = suggestColumnMapping(headers);
    const uniqueProducts = extractUniqueProducts(rows, detectedHeader, suggestedMapping.productIndex);
    const suggestedMatches = suggestDishMatches(
      uniqueProducts.map((item) => item.name),
      dishes
    );

    setHeaderRowIndex(detectedHeader);
    setColumnMapping(suggestedMapping);
    setProductToDishMap(suggestedMatches);
  };

  const handleFileChange = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setParseError('');
    setStatusMessage('');

    try {
      const parsed = await parseSalesFile(file);
      if (!parsed.sheets || parsed.sheets.length === 0) {
        setParsedFile(null);
        setParseError(t('sales.errorEmptyFile'));
        return;
      }

      setParsedFile({
        name: file.name,
        format: parsed.format,
        sheets: parsed.sheets,
      });
      setSelectedSheetIndex(0);
      applySheetDetection(parsed.sheets[0].rows);
    } catch (err) {
      setParsedFile(null);
      if (err?.message === 'UNSUPPORTED_FILE_FORMAT') {
        setParseError(t('sales.errorUnsupportedFormat'));
      } else if (err?.message === 'FILE_TOO_LARGE') {
        setParseError(t('sales.errorFileTooLarge'));
      } else {
        setParseError(t('sales.errorParseFailed'));
      }
    }
  };

  const handleSheetChange = (nextIndex) => {
    const idx = Number(nextIndex);
    setSelectedSheetIndex(idx);
    const sheet = parsedFile?.sheets?.[idx];
    if (sheet) {
      applySheetDetection(sheet.rows);
    }
  };

  const handleHeaderRowChange = (nextIdx) => {
    const idx = Number(nextIdx);
    applySheetDetection(activeRows, idx);
  };

  const handleColumnChange = (key, rawValue) => {
    const nextVal = Number(rawValue);
    const nextMapping = { ...columnMapping, [key]: nextVal };
    setColumnMapping(nextMapping);

    if (key === 'productIndex') {
      const uniqueProducts = extractUniqueProducts(activeRows, headerRowIndex, nextVal);
      setProductToDishMap(
        suggestDishMatches(
          uniqueProducts.map((item) => item.name),
          dishes
        )
      );
    }
  };

  const uniqueProducts = useMemo(() => {
    if (!activeSheet) return [];
    return extractUniqueProducts(activeRows, headerRowIndex, columnMapping.productIndex).slice(0, 30);
  }, [activeSheet, activeRows, headerRowIndex, columnMapping.productIndex]);

  const previewResult = useMemo(() => {
    if (!parsedFile || !activeSheet) return { data: null, error: '' };
    if (columnMapping.dateIndex < 0 || columnMapping.productIndex < 0) {
      return { data: null, error: t('sales.errorRequiredColumns') };
    }

    try {
      const extracted = extractMonthlySnapshots({
        rows: activeRows,
        headerRowIndex,
        columnMapping,
        productToDishMap,
        dishes,
        sourceFormat: parsedFile.format,
      });

      const { merged, addedMonths, replacedMonths } = mergeMonthlySnapshots(
        monthlySnapshots,
        extracted.snapshots,
        MAX_SALES_MONTHS
      );

      const consolidated = combineMonthlySnapshots(merged);

      return {
        data: {
          incomingSnapshots: extracted.snapshots,
          summary: consolidated,
          stats: extracted.stats,
          mergedCount: merged.length,
          addedMonths,
          replacedMonths,
        },
        error: '',
      };
    } catch (err) {
      if (err?.message === 'NO_VALID_SALES_ROWS') {
        return { data: null, error: t('sales.errorNoValidRows') };
      }
      if (err?.message === 'MAX_SALES_MONTHS_EXCEEDED') {
        return { data: null, error: t('sales.errorMaxMonths', { max: MAX_SALES_MONTHS }) };
      }
      return { data: null, error: t('sales.errorParseFailed') };
    }
  }, [
    parsedFile,
    activeSheet,
    activeRows,
    headerRowIndex,
    columnMapping,
    productToDishMap,
    dishes,
    monthlySnapshots,
    t,
  ]);

  const handleResetDraft = () => {
    setParsedFile(null);
    setParseError('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSaveSummary = async () => {
    if (!previewResult.data?.incomingSnapshots || saving) return;
    setSaving(true);
    setParseError('');
    setStatusMessage('');

    try {
      const res = await onSaveSnapshots(previewResult.data.incomingSnapshots);
      if (res?.ok) {
        handleResetDraft();
        setStatusMessage(t('sales.saveSuccess'));
      } else if (res?.error === 'MAX_SALES_MONTHS_EXCEEDED') {
        setParseError(t('sales.errorMaxMonths', { max: MAX_SALES_MONTHS }));
      } else {
        setParseError(res?.error || t('sales.saveError'));
      }
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDeleteMonth = async (month) => {
    if (deletingMonth) return;
    setDeletingMonth(month);
    setParseError('');
    setStatusMessage('');

    try {
      const res = await onDeleteMonth(month);
      if (res?.ok) {
        setConfirmMonthDelete('');
        setStatusMessage(t('sales.deleteMonthSuccess', { month }));
      } else {
        setParseError(res?.error || t('sales.deleteError'));
      }
    } finally {
      setDeletingMonth('');
    }
  };

  const handleConfirmDelete = async () => {
    if (deleting) return;
    setDeleting(true);
    setStatusMessage('');

    try {
      const res = await onDeleteAll();
      if (res?.ok) {
        setConfirmDelete(false);
        setStatusMessage(t('sales.deleteSuccess'));
      } else {
        setParseError(res?.error || t('sales.deleteError'));
      }
    } finally {
      setDeleting(false);
    }
  };

  const handleDownloadTemplate = () => {
    const isEs = language === 'es';
    const sampleDish = dishes[0]?.name || (isEs ? 'Cono simple' : 'Small simple cone');
    const csvContent = isEs
      ? `Fecha,Producto,Cantidad,Total\n2026-03-01,"${sampleDish.replace(/"/g, '""')}",10,500\n2026-03-07,"${sampleDish.replace(/"/g, '""')}",18,900\n`
      : `Date,Product,Quantity,Total\n2026-03-01,"${sampleDish.replace(/"/g, '""')}",10,20\n2026-03-07,"${sampleDish.replace(/"/g, '""')}",18,36\n`;

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = isEs ? 'plantilla_ventas_cos_calc.csv' : 'cos_calc_sales_template.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const maxHeaderChoices = Math.min(activeRows.length, 15);
  const acceptAttr = SUPPORTED_SALES_EXTENSIONS.map((ext) => `.${ext}`).join(',');

  return (
    <div className="stack sales-page">
      {statusMessage && (
        <div className="card sales-status-banner" role="status">
          <p className="profit-positive">{statusMessage}</p>
        </div>
      )}

      {monthlySnapshots.length > 0 && (
        <div className="card stack-sm sales-summary-card">
          <div className="row-between sales-card-header">
            <div>
              <h3 className="section-title" style={{ marginBottom: 0 }}>
                {t('sales.loadedMonthsTitle', {
                  count: monthlySnapshots.length,
                  max: MAX_SALES_MONTHS,
                })}
              </h3>
              <p className="sales-meta-text">{t('sales.loadedMonthsHint')}</p>
            </div>
          </div>

          <div className="sales-months-grid">
            {monthlySnapshots.map((snap) => (
              <div key={snap.month} className="sales-month-chip sales-saved-month-chip">
                <span className="font-medium">{snap.month}</span>
                <span className="sale-meta-label">
                  {t('sales.monthDaysShort', { days: snap.daysCovered })}
                </span>
                {snap.sourceFormat && (
                  <span className="sales-recipe-badge">{snap.sourceFormat.toUpperCase()}</span>
                )}
                {confirmMonthDelete === snap.month ? (
                  <span className="row-actions">
                    <button
                      type="button"
                      onClick={() => handleConfirmDeleteMonth(snap.month)}
                      className="btn-danger-link"
                      disabled={deletingMonth === snap.month}
                    >
                      {deletingMonth === snap.month ? t('sales.deleting') : t('sales.confirmDelete')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmMonthDelete('')}
                      className="btn-link sale-action-btn"
                      disabled={deletingMonth === snap.month}
                    >
                      {t('common.cancel')}
                    </button>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmMonthDelete(snap.month)}
                    className="btn-danger-link"
                  >
                    {t('common.remove')}
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {salesSummary && monthlySnapshots.length === 0 && (
        <div className="card sales-summary-card">
          <p className="sales-meta-text">{t('sales.legacySummaryNotice', { max: MAX_SALES_MONTHS })}</p>
        </div>
      )}

      {salesSummary && (
        <SalesSummaryView
          summary={salesSummary}
          title={t('sales.savedSummaryTitle')}
          actions={
            confirmDelete ? (
              <div className="row-actions">
                <button
                  type="button"
                  onClick={handleConfirmDelete}
                  className="btn-danger-link"
                  disabled={deleting}
                >
                  {deleting ? t('sales.deleting') : t('sales.confirmDelete')}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="btn-link sale-action-btn"
                  disabled={deleting}
                >
                  {t('common.cancel')}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="btn-danger-link"
              >
                {t('sales.deleteSummary')}
              </button>
            )
          }
        />
      )}

      <div className="card stack-sm sales-import-card">
        <div className="row-between sales-card-header">
          <div>
            <h2 className="section-title" style={{ marginBottom: 0 }}>
              {monthlySnapshots.length > 0
                ? t('sales.addMonthTitle', {
                    count: monthlySnapshots.length,
                    max: MAX_SALES_MONTHS,
                  })
                : t('sales.importTitle')}
            </h2>
            <p className="sales-meta-text">{t('sales.importSubtitle')}</p>
          </div>
          <button
            type="button"
            onClick={handleDownloadTemplate}
            className="btn ai-btn ai-btn-compact"
          >
            {t('sales.downloadTemplate')}
          </button>
        </div>

        <div className="sales-upload-row">
          <label className="btn btn-primary sales-file-label">
            {t('sales.chooseFile')}
            <input
              ref={fileInputRef}
              type="file"
              accept={acceptAttr}
              onChange={handleFileChange}
              className="sales-file-input"
            />
          </label>
          {parsedFile && (
            <span className="business-profile-badge">
              {parsedFile.name} ({parsedFile.format.toUpperCase()})
            </span>
          )}
          {parsedFile && (
            <button
              type="button"
              onClick={handleResetDraft}
              className="btn-link sale-action-btn"
            >
              {t('common.cancel')}
            </button>
          )}
        </div>

        <p className="business-profile-privacy">{t('sales.privacyNotice')}</p>

        {parseError && (
          <p className="profit-negative" role="alert">
            {parseError}
          </p>
        )}

        {parsedFile && activeSheet && (
          <div className="stack-sm divider-top">
            <h3 className="sales-step-title">{t('sales.stepColumns')}</h3>

            <div className="business-profile-grid-2">
              {parsedFile.sheets.length > 1 && (
                <label className="business-profile-field">
                  <span className="business-profile-label">{t('sales.sheetLabel')}</span>
                  <select
                    className="select"
                    value={selectedSheetIndex}
                    onChange={(e) => handleSheetChange(e.target.value)}
                  >
                    {parsedFile.sheets.map((sheet, idx) => (
                      <option key={sheet.name} value={idx}>
                        {sheet.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <label className="business-profile-field">
                <span className="business-profile-label">{t('sales.headerRowLabel')}</span>
                <select
                  className="select"
                  value={headerRowIndex}
                  onChange={(e) => handleHeaderRowChange(e.target.value)}
                >
                  {Array.from({ length: maxHeaderChoices }, (_, idx) => (
                    <option key={idx} value={idx}>
                      {t('sales.rowOption', { num: idx + 1 })}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="form-grid-4">
              <label className="business-profile-field">
                <span className="business-profile-label">{t('sales.colDate')} *</span>
                <select
                  className="select"
                  value={columnMapping.dateIndex}
                  onChange={(e) => handleColumnChange('dateIndex', e.target.value)}
                >
                  <option value={-1}>{t('sales.notSelected')}</option>
                  {headerRow.map((cell, idx) => (
                    <option key={idx} value={idx}>
                      {formatColumnLabel(cell, idx, t)}
                    </option>
                  ))}
                </select>
              </label>

              <label className="business-profile-field">
                <span className="business-profile-label">{t('sales.colProduct')} *</span>
                <select
                  className="select"
                  value={columnMapping.productIndex}
                  onChange={(e) => handleColumnChange('productIndex', e.target.value)}
                >
                  <option value={-1}>{t('sales.notSelected')}</option>
                  {headerRow.map((cell, idx) => (
                    <option key={idx} value={idx}>
                      {formatColumnLabel(cell, idx, t)}
                    </option>
                  ))}
                </select>
              </label>

              <label className="business-profile-field">
                <span className="business-profile-label">{t('sales.colQuantity')}</span>
                <select
                  className="select"
                  value={columnMapping.quantityIndex}
                  onChange={(e) => handleColumnChange('quantityIndex', e.target.value)}
                >
                  <option value={-1}>{t('sales.defaultQtyOne')}</option>
                  {headerRow.map((cell, idx) => (
                    <option key={idx} value={idx}>
                      {formatColumnLabel(cell, idx, t)}
                    </option>
                  ))}
                </select>
              </label>

              <label className="business-profile-field">
                <span className="business-profile-label">{t('sales.colTotal')}</span>
                <select
                  className="select"
                  value={columnMapping.totalIndex}
                  onChange={(e) => handleColumnChange('totalIndex', e.target.value)}
                >
                  <option value={-1}>{t('sales.optionalOmit')}</option>
                  {headerRow.map((cell, idx) => (
                    <option key={idx} value={idx}>
                      {formatColumnLabel(cell, idx, t)}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {uniqueProducts.length > 0 && dishes.length > 0 && (
              <div className="stack-sm divider-top">
                <h3 className="sales-step-title">{t('sales.stepProducts')}</h3>
                <p className="sales-meta-text">{t('sales.stepProductsHint')}</p>
                <div className="sales-product-map-grid">
                  {uniqueProducts.map((product) => (
                    <label key={product.key} className="sales-product-map-row">
                      <span className="sales-product-source">
                        {product.name} ({product.rowCount})
                      </span>
                      <select
                        className="select"
                        value={productToDishMap[product.key] || ''}
                        onChange={(e) =>
                          setProductToDishMap((prev) => ({
                            ...prev,
                            [product.key]: e.target.value,
                          }))
                        }
                      >
                        <option value="">{t('sales.unmappedOption')}</option>
                        {dishes.map((dish) => (
                          <option key={dish.id} value={dish.id}>
                            {dish.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
              </div>
            )}

            {previewResult.error && (
              <p className="profit-negative" role="alert">
                {previewResult.error}
              </p>
            )}

            {previewResult.data && (
              <div className="stack-sm divider-top">
                <p className="sales-meta-text">
                  {t('sales.previewStats', {
                    parsed: previewResult.data.stats.parsedRows,
                    skipped: previewResult.data.stats.skippedRows,
                    mapped: previewResult.data.stats.mappedProducts,
                    total: previewResult.data.stats.distinctProducts,
                  })}
                </p>

                <p className="business-profile-hint">
                  {t('sales.accumulationSummary', {
                    count: previewResult.data.mergedCount,
                    max: MAX_SALES_MONTHS,
                    added:
                      previewResult.data.addedMonths.length > 0
                        ? previewResult.data.addedMonths.join(', ')
                        : '-',
                    replaced:
                      previewResult.data.replacedMonths.length > 0
                        ? previewResult.data.replacedMonths.join(', ')
                        : '-',
                  })}
                </p>

                <SalesSummaryView
                  summary={previewResult.data.summary}
                  title={t('sales.previewTitle')}
                />

                <div className="row-actions">
                  <button
                    type="button"
                    onClick={handleSaveSummary}
                    className="btn btn-primary"
                    disabled={saving}
                  >
                    {saving ? t('sales.saving') : t('sales.saveSummary')}
                  </button>
                  <button
                    type="button"
                    onClick={handleResetDraft}
                    className="btn ai-btn"
                    disabled={saving}
                  >
                    {t('common.cancel')}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
