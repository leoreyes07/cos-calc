import IngredientForm from '../components/IngredientForm';
import IngredientList from '../components/IngredientList';

export default function Ingredients({ ingredients, onAdd, onDelete }) {
  return (
    <div className="stack">
      <IngredientForm onAdd={onAdd} />
      <IngredientList ingredients={ingredients} onDelete={onDelete} />
    </div>
  );
}
