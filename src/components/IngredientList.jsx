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
    <div className="table-wrapper">
      <table className="table">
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
                <td className="font-medium">{ing.name}</td>
                <td>
                  <span className={packaging ? 'ai-badge' : 'business-profile-badge'}>
                    {packaging ? t('supply.typePackaging') : t('supply.typeIngredient')}
                  </span>
                </td>
                <td>
                  {ing.purchaseQty} {ing.purchaseUnit}
                </td>
                <td>{formatCurrency(ing.purchasePrice, currency, exchangeRate)}</td>
                <td className="font-medium">
                  {formatCurrency(unitCost, currency, exchangeRate, 4)} / {baseUnit}
                </td>
                <td className="text-right">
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
