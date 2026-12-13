import { useState } from 'react';
import IngredientForm from '../components/IngredientForm';
import IngredientList from '../components/IngredientList';

export default function Ingredients({ ingredients, onAdd, onUpdate, onDelete, currency, exchangeRate }) {
  const [editingId, setEditingId] = useState(null);
  const editing = ingredients.find((ing) => ing.id === editingId) || null;

  const handleSubmit = (ingredient) => {
    if (editing) {
      onUpdate(ingredient);
      setEditingId(null);
    } else {
      onAdd(ingredient);
    }
  };

  const handleDelete = (id) => {
    if (id === editingId) setEditingId(null);
    onDelete(id);
  };

  return (
    <div className="stack">
      <IngredientForm
        key={editing ? `${editing.id}-${currency}` : 'new'}
        onSubmit={handleSubmit}
        editing={editing}
        onCancel={() => setEditingId(null)}
        currency={currency}
        exchangeRate={exchangeRate}
      />
      <IngredientList
        ingredients={ingredients}
        onEdit={(ing) => {
          setEditingId(ing.id);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onDelete={handleDelete}
        currency={currency}
        exchangeRate={exchangeRate}
      />
    </div>
  );
}
