import { getBaseUnit, getUnitCost, formatCurrency, isPackagingSupply } from '../utils/calculations';
import { useTranslation } from '../i18n/LanguageContext';

export default function IngredientList({ ingredients, onEdit, onDelete, currency, exchangeRate }) {
  const { t } = useTranslation();

  if (ingredients.length === 0) {
    return (
      <div className="card empty-state">
        {t('ingredients.empty')}
      </div>
    );
  }

  return (
    <div className="table-wrapper table-cards-wrapper">
      <table className="table table-responsive-cards">
        <thead>
          <tr>
            <th>{t('ingredients.colIngredient')}</th>
            <th>{t('ingredients.colType')}</th>
            <th>{t('ingredients.colPackage')}</th>
            <th>{t('ingredients.colPrice')}</th>
            <th>{t('ingredients.colUnitCost')}</th>
            <th className="text-right">{t('ingredients.colAction')}</th>
          </tr>
        </thead>
        <tbody>
          {ingredients.map((ing) => {
            const baseUnit = getBaseUnit(ing.purchaseUnit);
            const unitCost = getUnitCost(ing);
            const packaging = isPackagingSupply(ing);

            return (
              <tr key={ing.id}>
                <td className="font-medium cell-primary">{ing.name}</td>
                <td data-label={t('ingredients.colType')}>
                  <span className={packaging ? 'ai-badge' : 'business-profile-badge'}>
                    {packaging ? t('supply.typePackaging') : t('supply.typeIngredient')}
                  </span>
                </td>
                <td data-label={t('ingredients.colPackage')}>
                  {ing.purchaseQty} {ing.purchaseUnit}
                </td>
                <td data-label={t('ingredients.colPrice')}>
                  {formatCurrency(ing.purchasePrice, currency, exchangeRate)}
                </td>
                <td className="font-medium" data-label={t('ingredients.colUnitCost')}>
                  {formatCurrency(unitCost, currency, exchangeRate, 4)} / {baseUnit}
                </td>
                <td className="text-right cell-actions">
                  <div className="row-actions table-actions">
                    <button type="button" onClick={() => onEdit(ing)} className="btn-link">
                      {t('common.edit')}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(ing.id)}
                      className="btn-danger-link"
                    >
                      {t('common.delete')}
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
