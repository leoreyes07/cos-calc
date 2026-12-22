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

export const PRODUCT_TYPES = ['recipe', 'resale'];
export const SUPPLY_TYPES = ['ingredient', 'packaging'];

const MAX_RESALE_VALUE = 100000000;

export function normalizeSupplyType(value) {
  return value === 'packaging' ? 'packaging' : 'ingredient';
}

export function isPackagingSupply(supply) {
  return Boolean(supply && supply.supplyType === 'packaging');
}

export function isResaleProduct(dish) {
  return Boolean(dish && dish.itemType === 'resale');
}

export function calculateResaleUnitCost(purchasePrice, purchaseQty) {
  const price = Number(purchasePrice);
  const qty = Number(purchaseQty);
  if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(qty) || qty <= 0) {
    return 0;
  }
  return price / qty;
}

export function normalizeResaleProductFields({ purchasePrice, purchaseQty } = {}) {
  const price = Number(purchasePrice);
  if (!Number.isFinite(price) || price <= 0 || price > MAX_RESALE_VALUE) {
    return { valid: false, error: 'invalid_purchase_price', payload: null };
  }

  const qty = Number(purchaseQty);
  if (!Number.isFinite(qty) || qty <= 0 || qty > MAX_RESALE_VALUE) {
    return { valid: false, error: 'invalid_purchase_qty', payload: null };
  }

  const roundedPrice = roundTo(price, 4);
  const roundedQty = roundTo(qty, 4);

  if (roundedPrice <= 0 || roundedPrice > MAX_RESALE_VALUE) {
    return { valid: false, error: 'invalid_purchase_price', payload: null };
  }

  if (roundedQty <= 0 || roundedQty > MAX_RESALE_VALUE) {
    return { valid: false, error: 'invalid_purchase_qty', payload: null };
  }

  return {
    valid: true,
    error: null,
    payload: {
      purchase_price: roundedPrice,
      purchase_qty: roundedQty,
    },
  };
}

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
  if (isResaleProduct(dish)) {
    return {
      totalCost: calculateResaleUnitCost(dish.purchasePrice, dish.purchaseQty),
      ingredientCost: 0,
      packagingCost: 0,
      breakdown: [],
    };
  }

  const items = Array.isArray(dish?.items) ? dish.items : [];
  const breakdown = items.map((item) => {
    const rawQty = Number(item.quantity);
    const safeQty = Number.isFinite(rawQty) && rawQty > 0 ? rawQty : 0;
    const ingredient = ingredients.find((ing) => ing.id === item.ingredientId);
    if (!ingredient) {
      return {
        rowId: item.rowId,
        ingredientId: item.ingredientId,
        name: 'Deleted ingredient',
        supplyType: 'ingredient',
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
      supplyType: normalizeSupplyType(ingredient.supplyType),
      quantity: safeQty,
      unit: getBaseUnit(ingredient.purchaseUnit),
      cost,
    };
  });

  const ingredientCost = breakdown
    .filter((item) => item.supplyType !== 'packaging')
    .reduce((sum, item) => sum + item.cost, 0);
  const packagingCost = breakdown
    .filter((item) => item.supplyType === 'packaging')
    .reduce((sum, item) => sum + item.cost, 0);
  const totalCost = ingredientCost + packagingCost;
  return { totalCost, ingredientCost, packagingCost, breakdown };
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

export function roundTo(value, decimals = 2) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  const factor = 10 ** decimals;
  const scaled = Math.abs(numeric) * factor;
  if (!Number.isFinite(scaled) || scaled >= 2 ** 51) {
    return Object.is(numeric, -0) ? 0 : numeric;
  }
  const rounded = (Math.sign(numeric) * Math.round(scaled + Number.EPSILON * Math.max(1, scaled))) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function isNegativeCurrency(
  amount,
  currency = 'USD',
  exchangeRate = DEFAULT_EXCHANGE_RATE,
  decimals = 2
) {
  const converted = convertFromBase(amount, currency, exchangeRate);
  return roundTo(converted, decimals) < 0;
}

export function formatCurrency(
  amount,
  currency = 'USD',
  exchangeRate = DEFAULT_EXCHANGE_RATE,
  decimals = 2
) {
  const symbol = getCurrencySymbol(currency);
  const converted = convertFromBase(amount, currency, exchangeRate);
  const rounded = roundTo(converted, decimals);
  const sign = rounded < 0 ? '-' : '';
  return `${sign}${symbol} ${Math.abs(rounded).toFixed(decimals)}`;
}

export function formatPercentage(value, decimals = 1) {
  const rounded = roundTo(value, decimals);
  return `${rounded.toFixed(decimals)}%`;
}

export function buildDishFinancialSummary(
  dish,
  ingredients,
  currency = 'USD',
  exchangeRate = DEFAULT_EXCHANGE_RATE
) {
  const activeCurrency = Object.hasOwn(CURRENCIES, currency) ? currency : 'USD';
  const safeRate = getSafeExchangeRate(exchangeRate);
  const { totalCost, breakdown } = calculateDishCost(dish, ingredients);
  const pricing = calculateDishProfit(totalCost, dish.salePrice);

  const summary = {
    dishName: String(dish.name ?? '').trim(),
    currency: activeCurrency,
    totalCost: roundTo(convertFromBase(totalCost, activeCurrency, safeRate), 2),
    salePrice: pricing.hasSalePrice
      ? roundTo(convertFromBase(pricing.salePrice, activeCurrency, safeRate), 2)
      : null,
    profit: pricing.hasSalePrice
      ? roundTo(convertFromBase(pricing.profit, activeCurrency, safeRate), 2)
      : null,
    marginPercent: pricing.hasSalePrice ? roundTo(pricing.margin, 1) : null,
    items: breakdown.map((item) => {
      const entry = {
        name: item.name,
        quantity: item.quantity,
        unit: item.unit,
        cost: roundTo(convertFromBase(item.cost, activeCurrency, safeRate), 2),
      };
      if (item.supplyType === 'packaging') {
        entry.supplyType = 'packaging';
      }
      return entry;
    }),
  };

  if (isResaleProduct(dish)) {
    summary.itemType = 'resale';
  }

  return summary;
}
