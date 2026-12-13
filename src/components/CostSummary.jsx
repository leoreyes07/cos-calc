import { calculateDishCost, formatCurrency } from '../utils/calculations';
import { useTranslation } from '../i18n/LanguageContext';

export default function CostSummary({ dishes, ingredients, onDelete, currency, exchangeRate }) {
  const { t } = useTranslation();

  if (dishes.length === 0) {
    return (
      <div className="card empty-state">
        {t('summary.empty')}
      </div>
    );
  }

  return (
    <div className="grid-2">
      {dishes.map((dish) => {
        const { totalCost, breakdown } = calculateDishCost(dish, ingredients);

        return (
          <div key={dish.id} className="card dish-card">
            <div>
              <div className="row-between">
                <h3>{dish.name}</h3>
                {onDelete && (
                  <button onClick={() => onDelete(dish.id)} className="btn-danger-link">
                    {t('common.delete')}
                  </button>
                )}
              </div>

              <ul className="dish-list">
                {breakdown.map((item) => (
                  <li key={item.ingredientId} className="row-between">
                    <span>
                      {item.name} ({item.quantity} {item.unit})
                    </span>
                    <span>{formatCurrency(item.cost, currency, exchangeRate)}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="row-between divider-top">
              <span className="font-medium">{t('summary.totalCost')}</span>
              <span className="dish-total">
                {formatCurrency(totalCost, currency, exchangeRate)}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
