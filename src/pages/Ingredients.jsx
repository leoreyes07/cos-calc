import IngredientForm from '../components/IngredientForm';
import IngredientList from '../components/IngredientList';

export default function Ingredients({ ingredients, onAdd, onDelete, currency, exchangeRate }) {
  return (
    <div className="stack">
      <IngredientForm onAdd={onAdd} currency={currency} exchangeRate={exchangeRate} />
      <IngredientList
        ingredients={ingredients}
        onDelete={onDelete}
        currency={currency}
        exchangeRate={exchangeRate}
      />
    </div>
  );
}
