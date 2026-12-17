import { calculateDishCost, formatCurrency } from '../utils/calculations';
import CostSummary from '../components/CostSummary';
import AiAdvisorPanel from '../components/AiAdvisorPanel';
import { useTranslation } from '../i18n/LanguageContext';

export default function Dashboard({
  ingredients,
  dishes,
  onUpdateSalePrice,
  currency,
  exchangeRate,
}) {
  const { t } = useTranslation();
  const avgCost =
    dishes.length > 0
      ? dishes.reduce((acc, d) => acc + calculateDishCost(d, ingredients).totalCost, 0) / dishes.length
      : 0;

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
        </div>
        <AiAdvisorPanel
          action="menu_summary"
          currency={currency}
          disabled={dishes.length === 0}
        />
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
