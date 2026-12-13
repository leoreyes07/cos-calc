import { useState } from 'react';
import { UNITS, convertToBase, getCurrencySymbol } from '../utils/calculations';
import { useTranslation } from '../i18n/LanguageContext';

export default function IngredientForm({ onAdd, currency, exchangeRate }) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [purchasePrice, setPurchasePrice] = useState('');
  const [purchaseQty, setPurchaseQty] = useState('');
  const [purchaseUnit, setPurchaseUnit] = useState('kg');

  const currencySymbol = getCurrencySymbol(currency);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!name.trim() || !purchasePrice || !purchaseQty) return;

    onAdd({
      id: crypto.randomUUID(),
      name: name.trim(),
      purchasePrice: convertToBase(Number(purchasePrice), currency, exchangeRate),
      purchaseQty: Number(purchaseQty),
      purchaseUnit,
    });

    setName('');
    setPurchasePrice('');
    setPurchaseQty('');
  };

  return (
    <form onSubmit={handleSubmit} className="card">
      <h2 className="section-title">{t('ingredientForm.title')}</h2>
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
          {Object.entries(UNITS).map(([key, unit]) => (
            <option key={key} value={key}>
              {t(`unit.${key}`)}
            </option>
          ))}
        </select>
      </div>
      <button type="submit" className="btn btn-primary">
        {t('ingredientForm.save')}
      </button>
    </form>
  );
}
