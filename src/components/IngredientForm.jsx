import { useState } from 'react';
import { UNITS, convertToBase, convertFromBase, getCurrencySymbol } from '../utils/calculations';
import { useTranslation } from '../i18n/LanguageContext';

export default function IngredientForm({ onSubmit, editing = null, onCancel, currency, exchangeRate }) {
  const { t } = useTranslation();

  const initialPrice = editing
    ? String(Number(convertFromBase(editing.purchasePrice, currency, exchangeRate).toFixed(2)))
    : '';

  const [name, setName] = useState(editing?.name ?? '');
  const [purchasePrice, setPurchasePrice] = useState(initialPrice);
  const [purchaseQty, setPurchaseQty] = useState(editing ? String(editing.purchaseQty) : '');
  const [purchaseUnit, setPurchaseUnit] = useState(editing?.purchaseUnit ?? 'kg');

  const currencySymbol = getCurrencySymbol(currency);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!name.trim() || !purchasePrice || !purchaseQty) return;

    // Keep the stored base price untouched if the user did not edit it,
    // to avoid rounding drift from currency conversion.
    const priceUnchanged = editing && purchasePrice === initialPrice;

    onSubmit({
      id: editing ? editing.id : crypto.randomUUID(),
      name: name.trim(),
      purchasePrice: priceUnchanged
        ? editing.purchasePrice
        : convertToBase(Number(purchasePrice), currency, exchangeRate),
      purchaseQty: Number(purchaseQty),
      purchaseUnit,
    });

    if (!editing) {
      setName('');
      setPurchasePrice('');
      setPurchaseQty('');
    }
  };

  return (
    <form onSubmit={handleSubmit} className="card">
      <h2 className="section-title">
        {editing ? t('ingredientForm.editTitle') : t('ingredientForm.title')}
      </h2>
      <div className="form-grid-4">
        <input
          type="text"
          placeholder={t('ingredientForm.namePlaceholder')}
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="input"
          required
        />
        <input
          type="number"
          step="0.01"
          min="0"
          placeholder={t('ingredientForm.pricePlaceholder', { symbol: currencySymbol })}
          value={purchasePrice}
          onChange={(e) => setPurchasePrice(e.target.value)}
          className="input"
          required
        />
        <input
          type="number"
          step="0.01"
          min="0"
          placeholder={t('ingredientForm.qtyPlaceholder')}
          value={purchaseQty}
          onChange={(e) => setPurchaseQty(e.target.value)}
          className="input"
          required
        />
        <select
          value={purchaseUnit}
          onChange={(e) => setPurchaseUnit(e.target.value)}
          className="select"
        >
          {Object.entries(UNITS).map(([key]) => (
            <option key={key} value={key}>
              {t(`unit.${key}`)}
            </option>
          ))}
        </select>
      </div>
      <div className="row-actions">
        <button type="submit" className="btn btn-primary">
          {editing ? t('ingredientForm.update') : t('ingredientForm.save')}
        </button>
        {editing && (
          <button type="button" onClick={onCancel} className="btn btn-secondary">
            {t('common.cancel')}
          </button>
        )}
      </div>
    </form>
  );
}
