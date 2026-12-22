import { useState } from 'react';
import {
  getBaseUnit,
  calculateDishCost,
  calculateDishProfit,
  convertFromBase,
  convertToBase,
  getCurrencySymbol,
  isNegativeCurrency,
  normalizeResaleProductFields,
  roundTo,
  formatCurrency,
  formatPercentage,
} from '../utils/calculations';
import { useTranslation } from '../i18n/LanguageContext';

export default function DishForm({
  ingredients,
  onSubmit,
  onAdd,
  editing = null,
  onCancel,
  currency,
  exchangeRate,
}) {
  const { t } = useTranslation();

  const initialSalePrice =
    editing && editing.salePrice !== null && editing.salePrice !== undefined
      ? String(Number(convertFromBase(editing.salePrice, currency, exchangeRate).toFixed(2)))
      : '';

  const initialPurchasePrice =
    editing && editing.purchasePrice !== null && editing.purchasePrice !== undefined
      ? String(Number(convertFromBase(editing.purchasePrice, currency, exchangeRate).toFixed(2)))
      : '';

  const [itemType, setItemType] = useState(editing?.itemType === 'resale' ? 'resale' : 'recipe');
  const [name, setName] = useState(editing?.name ?? '');
  const [salePrice, setSalePrice] = useState(initialSalePrice);
  const [purchasePrice, setPurchasePrice] = useState(initialPurchasePrice);
  const [purchaseQty, setPurchaseQty] = useState(
    editing && editing.purchaseQty !== null && editing.purchaseQty !== undefined
      ? String(editing.purchaseQty)
      : ''
  );
  const [selectedId, setSelectedId] = useState('');
  const [quantity, setQuantity] = useState('');
  const [items, setItems] = useState(() =>
    (editing?.items ?? []).map((item) => ({
      ...item,
      quantity: String(item.quantity),
    }))
  );

  const currencySymbol = getCurrencySymbol(currency);
  const selectedIngredient = ingredients.find((ing) => ing.id === selectedId);
  const currentUnit = selectedIngredient ? getBaseUnit(selectedIngredient.purchaseUnit) : '';

  const handleAddItem = () => {
    if (!selectedId || !quantity || Number(quantity) <= 0) return;

    setItems((prev) => {
      const exists = prev.find((item) => item.ingredientId === selectedId);
      if (exists) {
        return prev.map((item) =>
          item.ingredientId === selectedId
            ? {
                ...item,
                quantity: String(
                  Number(((Number(item.quantity) || 0) + Number(quantity)).toPrecision(12))
                ),
              }
            : item
        );
      }
      return [...prev, { ingredientId: selectedId, quantity: String(Number(quantity)) }];
    });

    setQuantity('');
  };

  const handleItemQuantityChange = (targetIndex, nextQty) => {
    setItems((prev) =>
      prev.map((item, idx) => (idx === targetIndex ? { ...item, quantity: nextQty } : item))
    );
  };

  const handleRemoveItem = (targetIndex) => {
    setItems((prev) => prev.filter((_, idx) => idx !== targetIndex));
  };

  const priceUnchanged = Boolean(editing) && salePrice === initialSalePrice;
  const salePriceBase = priceUnchanged
    ? editing.salePrice ?? null
    : salePrice !== '' && Number(salePrice) > 0
      ? convertToBase(Number(salePrice), currency, exchangeRate)
      : null;

  const purchasePriceUnchanged =
    Boolean(editing && editing.itemType === 'resale') && purchasePrice === initialPurchasePrice;
  const purchasePriceBase = purchasePriceUnchanged
    ? editing.purchasePrice ?? null
    : purchasePrice !== '' && Number(purchasePrice) > 0
      ? convertToBase(Number(purchasePrice), currency, exchangeRate)
      : null;
  const purchaseQtyNum =
    purchaseQty !== '' && Number.isFinite(Number(purchaseQty)) && Number(purchaseQty) > 0
      ? Number(purchaseQty)
      : null;

  const resaleValidation = normalizeResaleProductFields({
    purchasePrice: purchasePriceBase,
    purchaseQty: purchaseQtyNum,
  });

  const hasValidItems =
    items.length > 0 && items.every((item) => Number.isFinite(Number(item.quantity)) && Number(item.quantity) > 0);
  const canSubmit = itemType === 'resale' ? resaleValidation.valid : hasValidItems;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim() || !canSubmit) return;

    const submitHandler = onSubmit || onAdd;
    let payload;
    if (itemType === 'resale') {
      payload = {
        id: editing ? editing.id : crypto.randomUUID(),
        name: name.trim(),
        itemType: 'resale',
        purchasePrice: purchasePriceBase,
        purchaseQty: purchaseQtyNum,
        salePrice: salePriceBase,
        items: [],
      };
    } else {
      const existingIngredientIds = new Set(ingredients.map((ing) => ing.id));
      payload = {
        id: editing ? editing.id : crypto.randomUUID(),
        name: name.trim(),
        itemType: 'recipe',
        purchasePrice: null,
        purchaseQty: null,
        salePrice: salePriceBase,
        items: items.map((item) => ({
          rowId: item.rowId,
          ingredientId: existingIngredientIds.has(item.ingredientId) ? item.ingredientId : null,
          quantity: Number(item.quantity),
        })),
      };
    }

    const saved = await submitHandler(payload);

    if (!editing && saved !== false) {
      setName('');
      setSalePrice('');
      setPurchasePrice('');
      setPurchaseQty('');
      setItems([]);
      setSelectedId('');
      setQuantity('');
    }
  };

  const preview = calculateDishCost(
    itemType === 'resale'
      ? {
          itemType: 'resale',
          purchasePrice: purchasePriceBase,
          purchaseQty: purchaseQtyNum,
        }
      : { itemType: 'recipe', items },
    ingredients
  );
  const previewPricing = calculateDishProfit(preview.totalCost, salePriceBase);

  return (
    <form onSubmit={handleSubmit} className="card stack-sm">
      <div className="row-between dish-form-header">
        <h2 className="section-title" style={{ marginBottom: 0 }}>
          {editing ? t('dishForm.editTitle') : t('dishForm.title')}
        </h2>
        <div className="product-type-toggle" role="group" aria-label={t('dishForm.typeLabel')}>
          <button
            type="button"
            className={`btn btn-sm ${itemType === 'recipe' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setItemType('recipe')}
          >
            {t('product.typeRecipe')}
          </button>
          <button
            type="button"
            className={`btn btn-sm ${itemType === 'resale' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setItemType('resale')}
          >
            {t('product.typeResale')}
          </button>
        </div>
      </div>

      <div className="form-grid-2">
        <input
          type="text"
          placeholder={
            itemType === 'resale'
              ? t('dishForm.resaleNamePlaceholder')
              : t('dishForm.namePlaceholder')
          }
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="input"
          required
        />

        <input
          type="number"
          step="0.01"
          min="0"
          placeholder={t('dishForm.salePricePlaceholder', { symbol: currencySymbol })}
          value={salePrice}
          onChange={(e) => setSalePrice(e.target.value)}
          className="input"
        />
      </div>

      {itemType === 'resale' ? (
        <>
          <div className="form-grid-2">
            <input
              type="number"
              step="0.01"
              min="0.01"
              placeholder={t('dishForm.purchasePricePlaceholder', { symbol: currencySymbol })}
              value={purchasePrice}
              onChange={(e) => setPurchasePrice(e.target.value)}
              className="input"
              required
            />
            <input
              type="number"
              step="any"
              min="0.01"
              placeholder={t('dishForm.purchaseQtyPlaceholder')}
              value={purchaseQty}
              onChange={(e) => setPurchaseQty(e.target.value)}
              className="input"
              required
            />
          </div>

          {resaleValidation.valid && (
            <div className="preview-box">
              <div className="row-between font-medium">
                <span>{t('dishForm.resaleUnitCost')}</span>
                <span>{formatCurrency(preview.totalCost, currency, exchangeRate)}</span>
              </div>
              {previewPricing.hasSalePrice && (
                <>
                  <div className="row-between">
                    <span>{t('dishForm.salePrice')}</span>
                    <span className="font-medium">
                      {formatCurrency(previewPricing.salePrice, currency, exchangeRate)}
                    </span>
                  </div>
                  <div className="row-between">
                    <span>{t('summary.profit')}</span>
                    <span className="font-medium">
                      <span
                        className={
                          isNegativeCurrency(previewPricing.profit, currency, exchangeRate)
                            ? 'profit-negative'
                            : 'profit-positive'
                        }
                      >
                        {formatCurrency(previewPricing.profit, currency, exchangeRate)}
                      </span>{' '}
                      <span
                        className={
                          roundTo(previewPricing.margin, 1) < 0
                            ? 'profit-negative'
                            : 'profit-positive'
                        }
                      >
                        ({formatPercentage(previewPricing.margin)})
                      </span>
                    </span>
                  </div>
                </>
              )}
            </div>
          )}
        </>
      ) : (
        <>
          <div className="form-grid-3">
            <select
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              className="select"
            >
              <option value="">{t('dishForm.selectIngredient')}</option>
              {ingredients.map((ing) => (
                <option key={ing.id} value={ing.id}>
                  {ing.name} ({getBaseUnit(ing.purchaseUnit)}
                  {ing.supplyType === 'packaging' ? ` - ${t('supply.typePackaging')}` : ''})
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

            <button type="button" onClick={handleAddItem} className="btn btn-secondary">
              {t('dishForm.addToRecipe')}
            </button>
          </div>

          {items.length > 0 && (
            <div className="preview-box">
              {preview.breakdown.map((item, index) => (
                <div
                  key={item.rowId || item.ingredientId || index}
                  className="row-between dish-item-edit-row"
                >
                  <span>{item.name}</span>
                  <div className="row-actions">
                    <div className="dish-item-qty-group">
                      <input
                        type="number"
                        step="any"
                        min="0"
                        aria-label={`${item.name} ${t('dishForm.qty')}`}
                        value={items[index]?.quantity ?? ''}
                        onChange={(e) => handleItemQuantityChange(index, e.target.value)}
                        className="input dish-item-qty-input"
                        required
                      />
                      {item.unit && <span className="dish-item-unit">{item.unit}</span>}
                    </div>
                    <span className="font-medium">
                      {formatCurrency(item.cost, currency, exchangeRate)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemoveItem(index)}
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
              {previewPricing.hasSalePrice && (
                <>
                  <div className="row-between">
                    <span>{t('dishForm.salePrice')}</span>
                    <span className="font-medium">
                      {formatCurrency(previewPricing.salePrice, currency, exchangeRate)}
                    </span>
                  </div>
                  <div className="row-between">
                    <span>{t('summary.profit')}</span>
                    <span className="font-medium">
                      <span
                        className={
                          isNegativeCurrency(previewPricing.profit, currency, exchangeRate)
                            ? 'profit-negative'
                            : 'profit-positive'
                        }
                      >
                        {formatCurrency(previewPricing.profit, currency, exchangeRate)}
                      </span>{' '}
                      <span
                        className={
                          roundTo(previewPricing.margin, 1) < 0
                            ? 'profit-negative'
                            : 'profit-positive'
                        }
                      >
                        ({formatPercentage(previewPricing.margin)})
                      </span>
                    </span>
                  </div>
                </>
              )}
            </div>
          )}
        </>
      )}

      <div className="row-actions">
        <button type="submit" disabled={!canSubmit} className="btn btn-primary">
          {editing ? t('dishForm.update') : t('dishForm.save')}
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
