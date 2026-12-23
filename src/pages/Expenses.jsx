import { useEffect, useMemo, useRef, useState } from 'react';
import {
  convertFromBase,
  convertToBase,
  formatCurrency,
  formatPercentage,
  getCurrencySymbol,
} from '../utils/calculations';
import {
  FIXED_EXPENSE_CATEGORIES,
  MAX_EXPENSE_NAME_LENGTH,
  calculateBreakEvenAnalysis,
  normalizeFixedExpenseInput,
} from '../utils/breakEven';
import { useTranslation } from '../i18n/LanguageContext';

export default function Expenses({
  expenses = [],
  dishes = [],
  ingredients = [],
  salesSummary = null,
  onAdd,
  onUpdate,
  onToggleActive,
  onDelete,
  currency,
  exchangeRate,
  operatingDays = 30,
}) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState('rent');
  const [monthlyAmount, setMonthlyAmount] = useState('');
  const initialEditAmountRef = useRef('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [busyRowId, setBusyRowId] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  const currencySymbol = getCurrencySymbol(currency);
  const isMutating = submitting || Boolean(busyRowId);

  useEffect(() => {
    if (!editing) return;
    const prevInitial = initialEditAmountRef.current;
    const displayAmount = String(
      Number(convertFromBase(editing.monthlyAmount, currency, exchangeRate).toFixed(2))
    );
    initialEditAmountRef.current = displayAmount;
    setMonthlyAmount((prev) => (prev === prevInitial ? displayAmount : prev));
  }, [currency, exchangeRate, editing]);

  const analysis = useMemo(
    () =>
      calculateBreakEvenAnalysis({
        expenses,
        dishes,
        ingredients,
        salesSummary,
        operatingDays,
      }),
    [expenses, dishes, ingredients, salesSummary, operatingDays]
  );

  const resetForm = () => {
    setEditing(null);
    setName('');
    setCategory('rent');
    setMonthlyAmount('');
    initialEditAmountRef.current = '';
    setFormError('');
  };

  const handleStartEdit = (expense) => {
    if (isMutating) return;
    const displayAmount = String(
      Number(convertFromBase(expense.monthlyAmount, currency, exchangeRate).toFixed(2))
    );
    setEditing(expense);
    setName(expense.name);
    setCategory(expense.category);
    setMonthlyAmount(displayAmount);
    initialEditAmountRef.current = displayAmount;
    setFormError('');
    setConfirmDeleteId(null);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isMutating) return;

    const amountUnchanged = Boolean(editing) && monthlyAmount === initialEditAmountRef.current;
    const baseAmount = amountUnchanged
      ? editing.monthlyAmount
      : convertToBase(Number(monthlyAmount), currency, exchangeRate);

    const candidate = {
      name,
      category,
      monthlyAmount: baseAmount,
      isActive: editing ? editing.isActive : true,
    };

    const validation = normalizeFixedExpenseInput(candidate);
    if (!validation.valid) {
      if (validation.error === 'invalid_name') {
        setFormError(t('expenses.errorName'));
      } else if (validation.error === 'invalid_category') {
        setFormError(t('expenses.errorCategory'));
      } else {
        setFormError(t('expenses.errorAmount'));
      }
      return;
    }

    setSubmitting(true);
    setFormError('');

    const result = editing
      ? await onUpdate({ id: editing.id, ...candidate })
      : await onAdd(candidate);

    setSubmitting(false);

    if (result?.ok) {
      resetForm();
    } else {
      setFormError(result?.error || t('expenses.saveError'));
    }
  };

  const handleToggleActive = async (expense) => {
    if (isMutating) return;
    setBusyRowId(expense.id);
    setFormError('');
    const result = await onToggleActive(expense.id, !expense.isActive);
    setBusyRowId(null);

    if (!result?.ok) {
      setFormError(result?.error || t('expenses.saveError'));
    } else if (editing?.id === expense.id) {
      setEditing((prev) => (prev ? { ...prev, isActive: !expense.isActive } : null));
    }
  };

  const handleConfirmDelete = async (id) => {
    if (isMutating) return;
    setBusyRowId(id);
    setFormError('');
    const result = await onDelete(id);
    setBusyRowId(null);
    setConfirmDeleteId(null);

    if (!result?.ok) {
      setFormError(result?.error || t('expenses.deleteError'));
      return;
    }

    if (editing?.id === id) {
      resetForm();
    }
  };

  return (
    <div className="stack">
      <form onSubmit={handleSubmit} className="card stack-sm expenses-form-card">
        <div className="row-between expenses-card-header">
          <div>
            <h2 className="section-title" style={{ marginBottom: 0 }}>
              {editing ? t('expenses.editTitle') : t('expenses.formTitle')}
            </h2>
            <p className="sales-meta-text">{t('expenses.formSubtitle')}</p>
          </div>
        </div>

        <div className="form-grid-3">
          <input
            type="text"
            className="input"
            placeholder={t('expenses.namePlaceholder')}
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={MAX_EXPENSE_NAME_LENGTH}
            required
          />

          <select
            className="select"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            aria-label={t('expenses.categoryLabel')}
          >
            {FIXED_EXPENSE_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {t(`expenses.cat.${cat}`)}
              </option>
            ))}
          </select>

          <input
            type="number"
            step="0.01"
            min="0.01"
            className="input"
            placeholder={t('expenses.amountPlaceholder', { symbol: currencySymbol })}
            value={monthlyAmount}
            onChange={(e) => setMonthlyAmount(e.target.value)}
            required
          />
        </div>

        <p className="business-profile-privacy">{t('expenses.privacyNotice')}</p>

        {formError && (
          <p className="profit-negative" role="alert">
            {formError}
          </p>
        )}

        <div className="row-actions">
          <button type="submit" className="btn btn-primary" disabled={isMutating}>
            {submitting
              ? t('expenses.saving')
              : editing
                ? t('expenses.updateButton')
                : t('expenses.saveButton')}
          </button>
          {editing && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={resetForm}
              disabled={isMutating}
            >
              {t('common.cancel')}
            </button>
          )}
        </div>
      </form>

      <section className="card stack-sm expenses-breakeven-card">
        <div className="row-between expenses-card-header">
          <div>
            <h2 className="section-title" style={{ marginBottom: 0 }}>
              {t('expenses.breakEvenTitle')}
            </h2>
            <p className="sales-meta-text">{t('expenses.breakEvenSubtitle')}</p>
          </div>
          {analysis.status === 'ready' && (
            <span
              className={
                analysis.mode === 'sales_mix' ? 'ai-badge' : 'business-profile-badge'
              }
            >
              {analysis.mode === 'sales_mix'
                ? t('expenses.modeSalesMix', { pct: analysis.matchedSalesCoveragePct })
                : t('expenses.modeMenuAverage')}
            </span>
          )}
        </div>

        {analysis.status === 'no_expenses' && (
          <div className="empty-state">{t('expenses.breakEvenNoExpenses')}</div>
        )}

        {analysis.status === 'no_profitable_dishes' && (
          <div className="empty-state">{t('expenses.breakEvenNoDishes')}</div>
        )}

        {analysis.status === 'ready' && (
          <>
            <div className="sales-metrics-grid">
              <div className="sales-metric-box">
                <p className="stat-label">{t('expenses.metricMonthlyFixed')}</p>
                <p className="sales-metric-value">
                  {formatCurrency(analysis.totalFixedBase, currency, exchangeRate)}
                </p>
                <p className="sales-meta-text">
                  {t('expenses.activeCountMeta', {
                    active: analysis.expenseSummary.activeCount,
                    paused: analysis.expenseSummary.pausedCount,
                  })}
                </p>
              </div>

              <div className="sales-metric-box">
                <p className="stat-label">{t('expenses.metricMonthlyRevenue')}</p>
                <p className="sales-metric-value highlight">
                  {formatCurrency(analysis.monthlyRevenueTargetBase, currency, exchangeRate)}
                </p>
                <p className="sales-meta-text">
                  {t('expenses.dailyTargetMeta', {
                    value: formatCurrency(
                      analysis.dailyRevenueTargetBase,
                      currency,
                      exchangeRate
                    ),
                    days: analysis.operatingDays,
                  })}
                </p>
              </div>

              <div className="sales-metric-box">
                <p className="stat-label">{t('expenses.metricMonthlyUnits')}</p>
                <p className="sales-metric-value">
                  {t('expenses.unitsCount', { count: analysis.monthlyUnitsTarget })}
                </p>
                <p className="sales-meta-text">
                  {t('expenses.dailyUnitsMeta', { count: analysis.dailyUnitsTarget })}
                </p>
              </div>

              <div className="sales-metric-box">
                <p className="stat-label">{t('expenses.metricWeightedMargin')}</p>
                <p className="sales-metric-value profit-positive">
                  {formatPercentage(analysis.weightedMarginPct)}
                </p>
                <p className="sales-meta-text">
                  {t('expenses.avgProfitMeta', {
                    value: formatCurrency(
                      analysis.weightedContributionMarginBase,
                      currency,
                      exchangeRate
                    ),
                  })}
                </p>
              </div>
            </div>

            {analysis.expenseSummary.categoryBreakdown.length > 0 && (
              <div className="stack-sm">
                <h3 className="sales-step-title">{t('expenses.categoryBreakdownTitle')}</h3>
                <div className="sales-mix-list">
                  {analysis.expenseSummary.categoryBreakdown.map((item) => (
                    <div key={item.category} className="sales-mix-row">
                      <div className="row-between">
                        <span className="sales-mix-name">
                          {t(`expenses.cat.${item.category}`)} ({item.count})
                        </span>
                        <span className="sales-mix-pct">
                          {formatCurrency(item.monthlyAmountBase, currency, exchangeRate)} ({item.sharePct}%)
                        </span>
                      </div>
                      <div className="sales-bar-track">
                        <div
                          className="sales-bar-fill"
                          style={{ width: `${Math.min(100, item.sharePct)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {analysis.perDish.length > 0 && (
              <div className="stack-sm">
                <div>
                  <h3 className="sales-step-title">{t('expenses.perDishTitle')}</h3>
                  <p className="sales-meta-text">{t('expenses.perDishHint')}</p>
                </div>
                <div className="table-wrapper table-cards-wrapper">
                  <table className="table table-responsive-cards">
                    <thead>
                      <tr>
                        <th>{t('expenses.colDish')}</th>
                        <th className="text-right">{t('expenses.colUnitProfit')}</th>
                        <th className="text-right">{t('summary.margin')}</th>
                        <th className="text-right">{t('expenses.colUnitsMonth')}</th>
                        <th className="text-right">{t('expenses.colUnitsDay')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {analysis.perDish.map((row) => (
                        <tr key={row.dishId}>
                          <td className="font-medium cell-primary">{row.dishName}</td>
                          <td className="text-right" data-label={t('expenses.colUnitProfit')}>
                            {row.profitBase !== null ? (
                              <span
                                className={
                                  row.profitBase > 0 ? 'profit-positive' : 'profit-negative'
                                }
                              >
                                {formatCurrency(row.profitBase, currency, exchangeRate)}
                              </span>
                            ) : (
                              <span className="sale-unset">{t('summary.salePriceUnset')}</span>
                            )}
                          </td>
                          <td className="text-right" data-label={t('summary.margin')}>
                            {row.marginPct !== null ? formatPercentage(row.marginPct) : '-'}
                          </td>
                          <td className="text-right font-medium" data-label={t('expenses.colUnitsMonth')}>
                            {row.breakEvenUnits !== null ? row.breakEvenUnits : '-'}
                          </td>
                          <td className="text-right" data-label={t('expenses.colUnitsDay')}>
                            {row.breakEvenDailyUnits !== null ? row.breakEvenDailyUnits : '-'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}
      </section>

      <section className="stack-sm">
        <div className="row-between expenses-card-header">
          <h2 className="section-title" style={{ marginBottom: 0 }}>
            {t('expenses.listTitle')}
          </h2>
          {expenses.length > 0 && (
            <span className="business-profile-badge">
              {t('expenses.totalActiveBadge', {
                total: formatCurrency(
                  analysis.expenseSummary.totalMonthlyBase,
                  currency,
                  exchangeRate
                ),
              })}
            </span>
          )}
        </div>

        {expenses.length === 0 ? (
          <div className="card empty-state">{t('expenses.empty')}</div>
        ) : (
          <div className="table-wrapper table-cards-wrapper">
            <table className="table table-responsive-cards">
              <thead>
                <tr>
                  <th>{t('expenses.colName')}</th>
                  <th>{t('expenses.colCategory')}</th>
                  <th>{t('expenses.colStatus')}</th>
                  <th className="text-right">{t('expenses.colMonthlyAmount')}</th>
                  <th className="text-right">{t('ingredients.colAction')}</th>
                </tr>
              </thead>
              <tbody>
                {expenses.map((expense) => {
                  const isBusy = busyRowId === expense.id;
                  const isConfirming = confirmDeleteId === expense.id;

                  return (
                    <tr
                      key={expense.id}
                      className={expense.isActive ? '' : 'expense-row-paused'}
                    >
                      <td className="font-medium cell-primary">{expense.name}</td>
                      <td data-label={t('expenses.colCategory')}>
                        {t(`expenses.cat.${expense.category}`)}
                      </td>
                      <td data-label={t('expenses.colStatus')}>
                        <span
                          className={
                            expense.isActive ? 'ai-badge' : 'business-profile-badge'
                          }
                        >
                          {expense.isActive
                            ? t('expenses.statusActive')
                            : t('expenses.statusPaused')}
                        </span>
                      </td>
                      <td className="text-right font-medium" data-label={t('expenses.colMonthlyAmount')}>
                        {formatCurrency(expense.monthlyAmount, currency, exchangeRate)}
                      </td>
                      <td className="text-right cell-actions">
                        <div className="row-actions table-actions">
                          {isConfirming ? (
                            <>
                              <button
                                type="button"
                                className="btn-danger-link"
                                onClick={() => handleConfirmDelete(expense.id)}
                                disabled={isMutating}
                              >
                                {isBusy ? t('sales.deleting') : t('sales.confirmDelete')}
                              </button>
                              <button
                                type="button"
                                className="btn-link"
                                onClick={() => setConfirmDeleteId(null)}
                                disabled={isMutating}
                              >
                                {t('common.cancel')}
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                className="btn-link"
                                onClick={() => handleToggleActive(expense)}
                                disabled={isMutating}
                              >
                                {expense.isActive
                                  ? t('expenses.actionPause')
                                  : t('expenses.actionActivate')}
                              </button>
                              <button
                                type="button"
                                className="btn-link"
                                onClick={() => handleStartEdit(expense)}
                                disabled={isMutating}
                              >
                                {t('common.edit')}
                              </button>
                              <button
                                type="button"
                                className="btn-danger-link"
                                onClick={() => setConfirmDeleteId(expense.id)}
                                disabled={isMutating}
                              >
                                {t('common.delete')}
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
