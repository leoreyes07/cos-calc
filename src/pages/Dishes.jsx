import DishForm from '../components/DishForm';
import CostSummary from '../components/CostSummary';

export default function Dishes({
  ingredients,
  dishes,
  onAdd,
  onUpdateSalePrice,
  onDelete,
  currency,
  exchangeRate,
}) {
  return (
    <div className="stack">
      <DishForm
        ingredients={ingredients}
        onAdd={onAdd}
        currency={currency}
        exchangeRate={exchangeRate}
      />
      <CostSummary
        dishes={dishes}
        ingredients={ingredients}
        onUpdateSalePrice={onUpdateSalePrice}
        onDelete={onDelete}
        currency={currency}
        exchangeRate={exchangeRate}
      />
    </div>
  );
}
