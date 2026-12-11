export const UNITS = {
  g: { label: 'Grams (g)', base: 'g', factor: 1 },
  kg: { label: 'Kilograms (kg)', base: 'g', factor: 1000 },
  ml: { label: 'Milliliters (ml)', base: 'ml', factor: 1 },
  l: { label: 'Liters (L)', base: 'ml', factor: 1000 },
  u: { label: 'Unit (u)', base: 'u', factor: 1 },
};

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
    const ingredient = ingredients.find((ing) => ing.id === item.ingredientId);
    if (!ingredient) {
      return {
        ingredientId: item.ingredientId,
        name: 'Deleted ingredient',
        quantity: item.quantity,
        unit: '',
        cost: 0,
      };
    }

    const unitCost = getUnitCost(ingredient);
    const cost = unitCost * Number(item.quantity);

    return {
      ingredientId: ingredient.id,
      name: ingredient.name,
      quantity: Number(item.quantity),
      unit: getBaseUnit(ingredient.purchaseUnit),
      cost,
    };
  });

  const totalCost = breakdown.reduce((sum, item) => sum + item.cost, 0);
  return { totalCost, breakdown };
}

export function formatCurrency(amount) {
  return `$ ${Number(amount).toFixed(2)}`;
}
