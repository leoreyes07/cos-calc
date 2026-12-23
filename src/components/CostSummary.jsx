import { useState } from 'react';
import {
  calculateDishCost,
  calculateDishProfit,
  convertFromBase,
  convertToBase,
  getCurrencySymbol,
  isNegativeCurrency,
  isResaleProduct,
  roundTo,
  formatCurrency,
  formatPercentage,
} from '../utils/calculations';
import { useTranslation } from '../i18n/LanguageContext';
import { useAiAdvisor } from '../hooks/useAiAdvisor';
import { AiAdvisorTrigger, AiAdvisorResult } from './AiAdvisorPanel';

function SalePriceSection({ dish, totalCost, onUpdateSalePrice, currency, exchangeRate }) {
  const { t } = useTranslation();
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState('');

  const pricing = calculateDishProfit(totalCost, dish.salePrice);
  const currencySymbol = getCurrencySymbol(currency);
  const initialDraft = pricing.hasSalePrice
    ? convertFromBase(pricing.salePrice, currency, exchangeRate).toFixed(2)
    : '';

  const startEditing = () => {
    setDraft(initialDraft);
    setIsEditing(true);
  };

  const handleSave = (e) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (pricing.hasSalePrice && trimmed === initialDraft) {
      setIsEditing(false);
      return;
    }
    const numeric = Number(trimmed);
    const nextBasePrice =
      trimmed !== '' && Number.isFinite(numeric) && numeric > 0
        ? convertToBase(numeric, currency, exchangeRate)
        : null;
    onUpdateSalePrice(dish.id, nextBasePrice);
    setIsEditing(false);
  };

  return (
    <div className="sale-section">
      {isEditing ? (
        <form onSubmit={handleSave} className="sale-edit-form">
          <input
            type="number"
            step="0.01"
            min="0"
            placeholder={t('dishForm.salePricePlaceholder', { symbol: currencySymbol })}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            className="input sale-price-input"
            autoFocus
          />
          <div className="row-actions">
            <button type="submit" className="btn-link">
              {t('common.save')}
            </button>
            <button
              type="button"
              onClick={() => setIsEditing(false)}
              className="btn-danger-link"
            >
              {t('common.cancel')}
            </button>
          </div>
        </form>
      ) : (
        <div className="row-between">
          <span className="font-medium">{t('summary.salePrice')}</span>
          <div className="row-actions">
            {pricing.hasSalePrice ? (
              <span className="sale-value">
                {formatCurrency(pricing.salePrice, currency, exchangeRate)}
              </span>
            ) : (
              <span className="sale-unset">{t('summary.salePriceUnset')}</span>
            )}
            {onUpdateSalePrice && (
              <button
                type="button"
                onClick={startEditing}
                className="btn-link"
              >
                {pricing.hasSalePrice ? t('common.edit') : t('summary.setPrice')}
              </button>
            )}
          </div>
        </div>
      )}

      {pricing.hasSalePrice && (
        <>
          <div className="row-between">
            <span className="sale-meta-label">{t('summary.profit')}</span>
            <span
              className={`font-medium ${
                isNegativeCurrency(pricing.profit, currency, exchangeRate)
                  ? 'profit-negative'
                  : 'profit-positive'
              }`}
            >
              {formatCurrency(pricing.profit, currency, exchangeRate)}
            </span>
          </div>
          <div className="row-between">
            <span className="sale-meta-label">{t('summary.margin')}</span>
            <span
              className={`font-medium ${
                roundTo(pricing.margin, 1) < 0 ? 'profit-negative' : 'profit-positive'
              }`}
            >
              {formatPercentage(pricing.margin)}
            </span>
          </div>
        </>
      )}
    </div>
  );
}

function DishSummaryCard({
  dish,
  ingredients,
  onEdit,
  onUpdateSalePrice,
  onDelete,
  currency,
  exchangeRate,
}) {
  const { t } = useTranslation();
  const { totalCost, breakdown } = calculateDishCost(dish, ingredients);
  const resale = isResaleProduct(dish);
  const advisor = useAiAdvisor({
    action: 'analyze_dish',
    dishId: dish.id,
    currency,
  });

  return (
    <div className="dish-slot">
      <div className="card dish-card">
        <div>
          <div className="row-between dish-card-header">
            <div className="dish-card-title-group">
              <h3>{dish.name}</h3>
              <span className={resale ? 'ai-badge' : 'business-profile-badge'}>
                {resale ? t('product.typeResale') : t('product.typeRecipe')}
              </span>
            </div>
            {(onEdit || onDelete) && (
              <div className="row-actions">
                {onEdit && (
                  <button
                    type="button"
                    onClick={() => onEdit(dish)}
                    className="btn-link"
                  >
                    {t('common.edit')}
                  </button>
                )}
                {onDelete && (
                  <button
                    type="button"
                    onClick={() => onDelete(dish.id)}
                    className="btn-danger-link"
                  >
                    {t('common.delete')}
                  </button>
                )}
              </div>
            )}
          </div>

          <ul className="dish-list">
            {resale ? (
              <li className="row-between">
                <span>
                  {t('summary.resalePack', { qty: dish.purchaseQty ?? 1 })}
                </span>
                <span>
                  {dish.purchasePrice !== null && dish.purchasePrice !== undefined
                    ? formatCurrency(dish.purchasePrice, currency, exchangeRate)
                    : '-'}
                </span>
              </li>
            ) : (
              breakdown.map((item, index) => (
                <li
                  key={item.rowId || item.ingredientId || index}
                  className="row-between"
                >
                  <span>
                    {item.name} ({item.quantity} {item.unit})
                  </span>
                  <span>{formatCurrency(item.cost, currency, exchangeRate)}</span>
                </li>
              ))
            )}
          </ul>
        </div>

        <div className="divider-top">
          <div className="row-between">
            <span className="font-medium">{t('summary.totalCost')}</span>
            <span className="dish-total">
              {formatCurrency(totalCost, currency, exchangeRate)}
            </span>
          </div>

          <SalePriceSection
            key={`${dish.id}-${currency}`}
            dish={dish}
            totalCost={totalCost}
            onUpdateSalePrice={onUpdateSalePrice}
            currency={currency}
            exchangeRate={exchangeRate}
          />

          <div className="ai-section ai-section-compact">
            <AiAdvisorTrigger action="analyze_dish" advisor={advisor} compact />
          </div>
        </div>
      </div>

      <AiAdvisorResult advisor={advisor} attached />
    </div>
  );
}

export default function CostSummary({
  dishes,
  ingredients,
  onEdit,
  onUpdateSalePrice,
  onDelete,
  currency,
  exchangeRate,
}) {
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
      {dishes.map((dish) => (
        <DishSummaryCard
          key={dish.id}
          dish={dish}
          ingredients={ingredients}
          onEdit={onEdit}
          onUpdateSalePrice={onUpdateSalePrice}
          onDelete={onDelete}
          currency={currency}
          exchangeRate={exchangeRate}
        />
      ))}
    </div>
  );
}
