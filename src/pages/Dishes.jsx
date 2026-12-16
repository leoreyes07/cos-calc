import { useState } from 'react';
import DishForm from '../components/DishForm';
import CostSummary from '../components/CostSummary';

export default function Dishes({
  ingredients,
  dishes,
  onAdd,
  onUpdate,
  onUpdateSalePrice,
  onDelete,
  currency,
  exchangeRate,
}) {
  const [editingId, setEditingId] = useState(null);
  const editing = dishes.find((dish) => dish.id === editingId) || null;

  const handleSubmit = async (dish) => {
    if (editing) {
      const saved = await onUpdate(dish);
      if (saved !== false) {
        setEditingId(null);
      }
      return saved;
    }
    return onAdd(dish);
  };

  const handleDelete = (id) => {
    if (id === editingId) setEditingId(null);
    onDelete(id);
  };

  return (
    <div className="stack">
      <DishForm
        key={editing ? `${editing.id}-${currency}` : 'new'}
        ingredients={ingredients}
        onSubmit={handleSubmit}
        editing={editing}
        onCancel={() => setEditingId(null)}
        currency={currency}
        exchangeRate={exchangeRate}
      />
      <CostSummary
        dishes={dishes}
        ingredients={ingredients}
        onEdit={(dish) => {
          setEditingId(dish.id);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onUpdateSalePrice={onUpdateSalePrice}
        onDelete={handleDelete}
        currency={currency}
        exchangeRate={exchangeRate}
      />
    </div>
  );
}
