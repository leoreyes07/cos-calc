import { useState } from 'react';
import { useLocalStorage } from './hooks/useLocalStorage';
import { CURRENCIES, DEFAULT_EXCHANGE_RATE, getCurrencySymbol } from './utils/calculations';
import Dashboard from './pages/Dashboard';
import Ingredients from './pages/Ingredients';
import Dishes from './pages/Dishes';

const INITIAL_INGREDIENTS = [
  { id: 'ing-1', name: 'Vanilla Ice Cream', purchasePrice: 24, purchaseQty: 4, purchaseUnit: 'kg' },
  { id: 'ing-2', name: 'Waffle Cone', purchasePrice: 8, purchaseQty: 50, purchaseUnit: 'u' },
  { id: 'ing-3', name: 'Banana', purchasePrice: 3, purchaseQty: 12, purchaseUnit: 'u' },
];

const INITIAL_DISHES = [
  {
    id: 'dish-1',
    name: 'Single Cone (1 scoop)',
    items: [
      { ingredientId: 'ing-1', quantity: 90 },
      { ingredientId: 'ing-2', quantity: 1 },
    ],
  },
  {
    id: 'dish-2',
    name: 'Banana Split (3 scoops)',
    items: [
      { ingredientId: 'ing-1', quantity: 270 },
      { ingredientId: 'ing-3', quantity: 1 },
    ],
  },
];

export default function App() {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [ingredients, setIngredients] = useLocalStorage('cos_calc_ingredients', INITIAL_INGREDIENTS);
  const [dishes, setDishes] = useLocalStorage('cos_calc_dishes', INITIAL_DISHES);
  const [currency, setCurrency] = useLocalStorage('cos_calc_currency', 'USD');

  const exchangeRate = DEFAULT_EXCHANGE_RATE;
  const activeCurrency = CURRENCIES[currency] ? currency : 'USD';
  const nextCurrency = activeCurrency === 'USD' ? CURRENCIES.NIO : CURRENCIES.USD;

  const toggleCurrency = () =>
    setCurrency((prev) => (prev === 'USD' ? 'NIO' : 'USD'));

  const addIngredient = (ing) => setIngredients((prev) => [ing, ...prev]);
  const deleteIngredient = (id) => setIngredients((prev) => prev.filter((item) => item.id !== id));

  const addDish = (dish) => setDishes((prev) => [dish, ...prev]);
  const deleteDish = (id) => setDishes((prev) => prev.filter((item) => item.id !== id));

  const tabs = [
    { id: 'dashboard', label: 'Summary' },
    { id: 'ingredients', label: 'Ingredients' },
    { id: 'dishes', label: 'Dishes' },
  ];

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="header-content">
          <h1 className="brand-title">cos-calc</h1>
          <div className="header-actions">
            <button
              type="button"
              onClick={toggleCurrency}
              className="currency-toggle"
              aria-label={`Switch currency to ${nextCurrency.label}`}
              title={`Switch to ${nextCurrency.label}`}
            >
              {getCurrencySymbol(activeCurrency)}
            </button>
            <nav className="nav-tabs">
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`nav-btn ${activeTab === tab.id ? 'active' : ''}`}
                >
                  {tab.label}
                </button>
              ))}
            </nav>
          </div>
        </div>
      </header>

      <main className="main-content">
        {activeTab === 'dashboard' && (
          <Dashboard
            ingredients={ingredients}
            dishes={dishes}
            currency={activeCurrency}
            exchangeRate={exchangeRate}
          />
        )}
        {activeTab === 'ingredients' && (
          <Ingredients
            ingredients={ingredients}
            onAdd={addIngredient}
            onDelete={deleteIngredient}
            currency={activeCurrency}
            exchangeRate={exchangeRate}
          />
        )}
        {activeTab === 'dishes' && (
          <Dishes
            ingredients={ingredients}
            dishes={dishes}
            onAdd={addDish}
            onDelete={deleteDish}
            currency={activeCurrency}
            exchangeRate={exchangeRate}
          />
        )}
      </main>
    </div>
  );
}
