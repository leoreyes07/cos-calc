export const UNITS = {
  g: { label: 'Grams (g)', base: 'g', factor: 1 },
  kg: { label: 'Kilograms (kg)', base: 'g', factor: 1000 },
  ml: { label: 'Milliliters (ml)', base: 'ml', factor: 1 },
  l: { label: 'Liters (L)', base: 'ml', factor: 1000 },
  u: { label: 'Unit (u)', base: 'u', factor: 1 },
};

export const CURRENCIES = {
  USD: { code: 'USD', symbol: '$', label: 'USD ($)' },
  NIO: { code: 'NIO', symbol: 'C$', label: 'NIO (C$)' },
};

export const DEFAULT_EXCHANGE_RATE = 36.62;

export function getSafeExchangeRate(exchangeRate) {
  const rate = Number(exchangeRate);
  return Number.isFinite(rate) && rate > 0 ? rate : DEFAULT_EXCHANGE_RATE;
}

export function getCurrencySymbol(currency = 'USD') {
  return CURRENCIES[currency]?.symbol || CURRENCIES.USD.symbol;
}

export function convertFromBase(amount, currency = 'USD', exchangeRate = DEFAULT_EXCHANGE_RATE) {
  const numericAmount = Number(amount);
  if (currency === 'NIO') {
    return numericAmount * getSafeExchangeRate(exchangeRate);
  }
  return numericAmount;
}

export function convertToBase(amount, currency = 'USD', exchangeRate = DEFAULT_EXCHANGE_RATE) {
  const numericAmount = Number(amount);
  if (currency === 'NIO') {
    return numericAmount / getSafeExchangeRate(exchangeRate);
  }
  return numericAmount;
}

export function getBaseUnit(purchaseUnit) {
  return UNITS[purchaseUnit]?.base || 'u';
}

export function getUnitCost(ingredient) {
  const factor = UNITS[ingredient.purchaseUnit]?.factor || 1;
  const totalBaseQty = Number(ingredient.purchaseQty) * factor;
  if (!totalBaseQty || totalBaseQty <= 0) return 0;
  return Number(ingredient.purchasePrice) / totalBaseQty;
}

export function calculateDishCost(dish, ingredients) {
  const breakdown = dish.items.map((item) => {
    const rawQty = Number(item.quantity);
    const safeQty = Number.isFinite(rawQty) && rawQty > 0 ? rawQty : 0;
    const ingredient = ingredients.find((ing) => ing.id === item.ingredientId);
    if (!ingredient) {
      return {
        rowId: item.rowId,
        ingredientId: item.ingredientId,
        name: 'Deleted ingredient',
        quantity: safeQty,
        unit: '',
        cost: 0,
      };
    }

    const unitCost = getUnitCost(ingredient);
    const cost = unitCost * safeQty;

    return {
      rowId: item.rowId,
      ingredientId: ingredient.id,
      name: ingredient.name,
      quantity: safeQty,
      unit: getBaseUnit(ingredient.purchaseUnit),
      cost,
    };
  });

  const totalCost = breakdown.reduce((sum, item) => sum + item.cost, 0);
  return { totalCost, breakdown };
}

export function calculateDishProfit(totalCost, salePrice) {
  const numericSalePrice = Number(salePrice);
  if (
    salePrice === null ||
    salePrice === undefined ||
    salePrice === '' ||
    !Number.isFinite(numericSalePrice) ||
    numericSalePrice <= 0
  ) {
    return { hasSalePrice: false, salePrice: null, profit: null, margin: null };
  }

  const numericCost = Number(totalCost) || 0;
  const profit = numericSalePrice - numericCost;
  const margin = (profit / numericSalePrice) * 100;

  return {
    hasSalePrice: true,
    salePrice: numericSalePrice,
    profit,
    margin,
  };
}

export function formatCurrency(
  amount,
  currency = 'USD',
  exchangeRate = DEFAULT_EXCHANGE_RATE,
  decimals = 2
) {
  const symbol = getCurrencySymbol(currency);
  const converted = convertFromBase(amount, currency, exchangeRate);
  const rounded = Number(converted.toFixed(decimals));
  const sign = rounded < 0 ? '-' : '';
  return `${sign}${symbol} ${Math.abs(rounded).toFixed(decimals)}`;
}
