import { useState } from 'react';
import { calculateDishCost, formatCurrency } from '../utils/calculations';
import { isBusinessProfileComplete } from '../utils/businessProfile';
import CostSummary from '../components/CostSummary';
import { AiAdvisorResult, AiAdvisorTrigger } from '../components/AiAdvisorPanel';
import BusinessProfilePanel from '../components/BusinessProfilePanel';
import { useAiAdvisor } from '../hooks/useAiAdvisor';
import { useTranslation } from '../i18n/LanguageContext';

export default function Dashboard({
  ingredients,
  dishes,
  businessProfile,
  hasSalesSummary = false,
  onSaveBusinessProfile,
  onUpdateSalePrice,
  currency,
  exchangeRate,
}) {
  const { t } = useTranslation();
  const [showProfileEditor, setShowProfileEditor] = useState(false);
  const [profilePromptNotice, setProfilePromptNotice] = useState('');

  const avgCost =
    dishes.length > 0
      ? dishes.reduce((acc, d) => acc + calculateDishCost(d, ingredients).totalCost, 0) / dishes.length
      : 0;

  const profileComplete = isBusinessProfileComplete(businessProfile);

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
