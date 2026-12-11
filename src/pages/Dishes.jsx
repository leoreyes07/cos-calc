import DishForm from '../components/DishForm';
import CostSummary from '../components/CostSummary';

export default function Dishes({ ingredients, dishes, onAdd, onDelete }) {
  return (
    <div className="stack">
      <DishForm ingredients={ingredients} onAdd={onAdd} />
      <CostSummary dishes={dishes} ingredients={ingredients} onDelete={onDelete} />
    </div>
  );
}
