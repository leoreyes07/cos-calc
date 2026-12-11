import { calculateDishCost, formatCurrency } from '../utils/calculations';
import CostSummary from '../components/CostSummary';

export default function Dashboard({ ingredients, dishes, currency, exchangeRate }) {
  const avgCost =
    dishes.length > 0
      ? dishes.reduce((acc, d) => acc + calculateDishCost(d, ingredients).totalCost, 0) / dishes.length
      : 0;

  return (
    <div className="stack">
      <div className="grid-3">
        <div className="card">
          <p className="stat-label">Ingredients</p>
          <p className="stat-value">{ingredients.length}</p>
        </div>
        <div className="card">
          <p className="stat-label">Dishes</p>
          <p className="stat-value">{dishes.length}</p>
        </div>
        <div className="card">
          <p className="stat-label">Average cost</p>
          <p className="stat-value highlight">
            {formatCurrency(avgCost, currency, exchangeRate)}
          </p>
        </div>
      </div>

      <div>
        <h2 className="section-title">Dishes summary</h2>
        <CostSummary
          dishes={dishes}
          ingredients={ingredients}
          currency={currency}
          exchangeRate={exchangeRate}
        />
      </div>
    </div>
  );
}
