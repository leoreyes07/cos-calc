import { useMemo, useState } from 'react';
import { calculateDishCost, formatCurrency } from '../utils/calculations';
import { isBusinessProfileComplete } from '../utils/businessProfile';
import { calculateBreakEvenAnalysis } from '../utils/breakEven';
import CostSummary from '../components/CostSummary';
import { AiAdvisorResult, AiAdvisorTrigger } from '../components/AiAdvisorPanel';
import BusinessProfilePanel from '../components/BusinessProfilePanel';
import { useAiAdvisor } from '../hooks/useAiAdvisor';
import { useTranslation } from '../i18n/LanguageContext';

export default function Dashboard({
  ingredients,
  dishes,
  businessProfile,
  salesSummary = null,
  hasSalesSummary = false,
  fixedExpenses = [],
  onSaveBusinessProfile,
  onUpdateSalePrice,
  currency,
  exchangeRate,
  operatingDays = 30,
}) {
  const { t } = useTranslation();
  const [showProfileEditor, setShowProfileEditor] = useState(false);
  const [profilePromptNotice, setProfilePromptNotice] = useState('');

  const avgCost =
    dishes.length > 0
      ? dishes.reduce((acc, d) => acc + calculateDishCost(d, ingredients).totalCost, 0) / dishes.length
      : 0;

  const profileComplete = isBusinessProfileComplete(businessProfile);
  const breakEven = useMemo(
    () =>
      calculateBreakEvenAnalysis({
        expenses: fixedExpenses,
        dishes,
        ingredients,
        salesSummary,
        operatingDays,
      }),
    [fixedExpenses, dishes, ingredients, salesSummary, operatingDays]
  );

  const menuAdvisor = useAiAdvisor({
    action: 'menu_summary',
    currency,
    disabled: dishes.length === 0,
  });

  const marketAdvisor = useAiAdvisor({
    action: 'market_strategy',
    currency,
    disabled: dishes.length === 0,
    onProfileRequired: () => {
      setProfilePromptNotice(t('ai.businessProfileRequired'));
      setShowProfileEditor(true);
    },
  });

  const marketAdvisorTriggerProps = {
    ...marketAdvisor,
    handleRequest: () => {
      if (!profileComplete) {
        setProfilePromptNotice(t('ai.businessProfileRequired'));
        setShowProfileEditor(true);
        return;
      }
      marketAdvisor.handleRequest();
    },
  };

  const toggleProfileEditor = () => {
    setProfilePromptNotice('');
    setShowProfileEditor((prev) => !prev);
  };

  return (
    <div className="stack dashboard">
      <div className="grid-3">
        <div className="card">
          <p className="stat-label">{t('dashboard.ingredients')}</p>
          <p className="stat-value">{ingredients.length}</p>
        </div>
        <div className="card">
          <p className="stat-label">{t('dashboard.dishes')}</p>
          <p className="stat-value">{dishes.length}</p>
        </div>
        <div className="card">
          <p className="stat-label">{t('dashboard.avgCost')}</p>
          <p className="stat-value highlight">
            {formatCurrency(avgCost, currency, exchangeRate)}
          </p>
        </div>
      </div>

      {breakEven.totalFixedBase > 0 && (
        <div className="card stack-sm dashboard-breakeven-card">
          <div className="row-between dashboard-summary-header">
            <h2 className="section-title" style={{ marginBottom: 0 }}>
              {t('dashboard.breakEvenTitle')}
            </h2>
            {breakEven.status === 'ready' && (
              <span
                className={
                  breakEven.mode === 'sales_mix' ? 'ai-badge' : 'business-profile-badge'
                }
              >
                {breakEven.mode === 'sales_mix'
                  ? t('expenses.modeSalesMix', { pct: breakEven.matchedSalesCoveragePct })
                  : t('expenses.modeMenuAverage')}
              </span>
            )}
          </div>
          {breakEven.status === 'ready' ? (
            <div className="grid-3">
              <div>
                <p className="stat-label">{t('expenses.metricMonthlyFixed')}</p>
                <p className="stat-value">
                  {formatCurrency(breakEven.totalFixedBase, currency, exchangeRate)}
                </p>
              </div>
              <div>
                <p className="stat-label">{t('expenses.metricMonthlyRevenue')}</p>
                <p className="stat-value highlight">
                  {formatCurrency(breakEven.monthlyRevenueTargetBase, currency, exchangeRate)}
                </p>
              </div>
              <div>
                <p className="stat-label">{t('expenses.metricMonthlyUnits')}</p>
                <p className="stat-value">
                  {t('expenses.unitsCount', { count: breakEven.monthlyUnitsTarget })}
                </p>
                <p className="sales-meta-text">
                  {t('expenses.dailyUnitsMeta', { count: breakEven.dailyUnitsTarget })}
                </p>
              </div>
            </div>
          ) : (
            <p className="empty-state">{t('expenses.breakEvenNoDishes')}</p>
          )}
        </div>
      )}

      <div className="stack-sm">
        <div className="row-between dashboard-summary-header">
          <h2 className="section-title" style={{ marginBottom: 0 }}>
            {t('dashboard.dishesSummary')}
          </h2>
          {(profileComplete || hasSalesSummary) && (
            <div className="dashboard-context-badges">
              {profileComplete && (
                <span className="business-profile-badge">
                  {businessProfile.businessType} · {businessProfile.city}, {businessProfile.country}
                </span>
              )}
              {hasSalesSummary && (
                <span className="ai-badge">{t('sales.activeBadge')}</span>
              )}
            </div>
          )}
        </div>

        <div className="dashboard-ai-toolbar">
          <AiAdvisorTrigger action="menu_summary" advisor={menuAdvisor} />
          <AiAdvisorTrigger action="market_strategy" advisor={marketAdvisorTriggerProps} />
          <button
            type="button"
            onClick={toggleProfileEditor}
            className="btn btn-secondary"
          >
            {profileComplete
              ? t('businessProfile.editButton')
              : t('businessProfile.setupButton')}
          </button>
        </div>

        {showProfileEditor && (
          <BusinessProfilePanel
            profile={businessProfile}
            promptNotice={profilePromptNotice}
            onSave={onSaveBusinessProfile}
            onClose={() => {
              setProfilePromptNotice('');
              setShowProfileEditor(false);
            }}
          />
        )}

        <AiAdvisorResult advisor={menuAdvisor} title={t('ai.menuSummaryTitle')} />
        <AiAdvisorResult advisor={marketAdvisor} title={t('ai.marketStrategyTitle')} />

        <CostSummary
          dishes={dishes}
          ingredients={ingredients}
          onUpdateSalePrice={onUpdateSalePrice}
          currency={currency}
          exchangeRate={exchangeRate}
        />
      </div>
    </div>
  );
}
