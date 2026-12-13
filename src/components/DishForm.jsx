import { useState } from 'react';
import { getBaseUnit, calculateDishCost, formatCurrency } from '../utils/calculations';
import { useTranslation } from '../i18n/LanguageContext';

export default function DishForm({ ingredients, onAdd, currency, exchangeRate }) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [quantity, setQuantity] = useState('');
  const [items, setItems] = useState([]);

  const selectedIngredient = ingredients.find((ing) => ing.id === selectedId);
  const currentUnit = selectedIngredient ? getBaseUnit(selectedIngredient.purchaseUnit) : '';

  const handleAddItem = () => {
    if (!selectedId || !quantity || Number(quantity) <= 0) return;

    setItems((prev) => {
      const exists = prev.find((item) => item.ingredientId === selectedId);
      if (exists) {
        return prev.map((item) =>
          item.ingredientId === selectedId
            ? { ...item, quantity: item.quantity + Number(quantity) }
            : item
        );
      }
      return [...prev, { ingredientId: selectedId, quantity: Number(quantity) }];
    });

    setQuantity('');
  };

  const handleRemoveItem = (ingredientId) => {
    setItems((prev) => prev.filter((item) => item.ingredientId !== ingredientId));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!name.trim() || items.length === 0) return;

    onAdd({
      id: crypto.randomUUID(),
      name: name.trim(),
      items,
    });

    setName('');
    setItems([]);
    setSelectedId('');
    setQuantity('');
  };

  const preview = calculateDishCost({ items }, ingredients);

  return (
    <form onSubmit={handleSubmit} className="card stack-sm">
      <h2 className="section-title" style={{ marginBottom: 0 }}>
        {t('dishForm.title')}
      </h2>

      <input
        type="text"
        placeholder={t('dishForm.namePlaceholder')}
        value={name}
        onChange={(e) => setName(e.target.value)}
        className="input"
        required
      />

      <div className="form-grid-3">
        <select
          value={selectedId}
          onChange={(e) => setSelectedId(e.target.value)}
          className="select"
        >
          <option value="">{t('dishForm.selectIngredient')}</option>
          {ingredients.map((ing) => (
            <option key={ing.id} value={ing.id}>
              {ing.name} ({getBaseUnit(ing.purchaseUnit)})
            </option>
          ))}
        </select>

        <input
          type="number"
          step="0.01"
          min="0"
          placeholder={currentUnit ? t('dishForm.qtyIn', { unit: currentUnit }) : t('dishForm.qty')}
          value={quantity}
          onChange={(e) => setQuantity(e.target.value)}
          className="input"
        />

        <button type="button" onClick={handleAddItem} className="btn btn-dark">
          {t('dishForm.addToRecipe')}
        </button>
      </div>

      {items.length > 0 && (
        <div className="preview-box">
          {preview.breakdown.map((item) => (
            <div key={item.ingredientId} className="row-between">
              <span>
                {item.name} ({item.quantity} {item.unit})
              </span>
              <div className="row-actions">
                <span className="font-medium">
                  {formatCurrency(item.cost, currency, exchangeRate)}
                </span>
                <button
                  type="button"
                  onClick={() => handleRemoveItem(item.ingredientId)}
                  className="btn-danger-link"
                >
                  {t('common.remove')}
                </button>
              </div>
            </div>
          ))}
          <div className="row-between divider-top font-medium">
            <span>{t('dishForm.estimatedTotal')}</span>
            <span>{formatCurrency(preview.totalCost, currency, exchangeRate)}</span>
          </div>
        </div>
      )}

      <div>
        <button type="submit" disabled={items.length === 0} className="btn btn-primary">
          {t('dishForm.save')}
        </button>
      </div>
    </form>
  );
}
