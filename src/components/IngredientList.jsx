import { getBaseUnit, getUnitCost, formatCurrency } from '../utils/calculations';

export default function IngredientList({ ingredients, onDelete, currency, exchangeRate }) {
  if (ingredients.length === 0) {
    return (
      <div className="card empty-state">
        No ingredients registered yet.
      </div>
    );
  }

  return (
    <div className="table-wrapper">
      <table className="table">
        <thead>
          <tr>
            <th>Ingredient</th>
            <th>Package</th>
            <th>Purchase price</th>
            <th>Unit cost</th>
            <th className="text-right">Action</th>
          </tr>
        </thead>
        <tbody>
          {ingredients.map((ing) => {
            const baseUnit = getBaseUnit(ing.purchaseUnit);
            const unitCost = getUnitCost(ing);

            return (
              <tr key={ing.id}>
                <td className="font-medium">{ing.name}</td>
                <td>
                  {ing.purchaseQty} {ing.purchaseUnit}
                </td>
                <td>{formatCurrency(ing.purchasePrice, currency, exchangeRate)}</td>
                <td className="font-medium">
                  {formatCurrency(unitCost, currency, exchangeRate, 4)} / {baseUnit}
                </td>
                <td className="text-right">
                  <button
                    onClick={() => onDelete(ing.id)}
                    className="btn-danger-link"
                  >
                    Delete
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
