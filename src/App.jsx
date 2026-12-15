import { useState } from 'react';
import { useLocalStorage } from './hooks/useLocalStorage';
import { useTheme } from './hooks/useTheme';
import { CURRENCIES, DEFAULT_EXCHANGE_RATE } from './utils/calculations';
import Dashboard from './pages/Dashboard';
import Ingredients from './pages/Ingredients';
import Dishes from './pages/Dishes';
import { useTranslation } from './i18n/LanguageContext';
import { LANGUAGES } from './i18n/translations';

const INITIAL_INGREDIENTS = [
  { id: 'ing-1', name: 'Vanilla Ice Cream', purchasePrice: 24, purchaseQty: 4, purchaseUnit: 'kg' },
  { id: 'ing-2', name: 'Waffle Cone', purchasePrice: 8, purchaseQty: 50, purchaseUnit: 'u' },
  { id: 'ing-3', name: 'Banana', purchasePrice: 3, purchaseQty: 12, purchaseUnit: 'u' },
];

const INITIAL_DISHES = [
  {
    id: 'dish-1',
    name: 'Single Cone (1 scoop)',
    salePrice: 2.5,
    items: [
      { ingredientId: 'ing-1', quantity: 90 },
      { ingredientId: 'ing-2', quantity: 1 },
    ],
  },
  {
    id: 'dish-2',
    name: 'Banana Split (3 scoops)',
    salePrice: 5.5,
    items: [
      { ingredientId: 'ing-1', quantity: 270 },
      { ingredientId: 'ing-3', quantity: 1 },
    ],
  },
];

export default function App() {
  const { language, setLanguage, t } = useTranslation();
  const { theme, toggleTheme } = useTheme();
  const themeLabel = t(theme === 'dark' ? 'theme.toLight' : 'theme.toDark');
  const [activeTab, setActiveTab] = useState('dashboard');
  const [ingredients, setIngredients] = useLocalStorage('cos_calc_ingredients', INITIAL_INGREDIENTS);
  const [dishes, setDishes] = useLocalStorage('cos_calc_dishes', INITIAL_DISHES);
  const [currency, setCurrency] = useLocalStorage('cos_calc_currency', 'USD');

  const exchangeRate = DEFAULT_EXCHANGE_RATE;
  const activeCurrency = CURRENCIES[currency] ? currency : 'USD';
  const nextCurrency = activeCurrency === 'USD' ? CURRENCIES.NIO : CURRENCIES.USD;

  const toggleCurrency = () =>
    setCurrency((prev) => (prev === 'USD' ? 'NIO' : 'USD'));

  const nextLanguage = LANGUAGES.find((l) => l !== language);
  const toggleLanguage = () => setLanguage(nextLanguage);
  const nextLanguageLabel = t(`language.name.${nextLanguage}`);

  const addIngredient = (ing) => setIngredients((prev) => [ing, ...prev]);
  const updateIngredient = (updated) =>
    setIngredients((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
  const deleteIngredient = (id) => setIngredients((prev) => prev.filter((item) => item.id !== id));

  const addDish = (dish) => setDishes((prev) => [dish, ...prev]);
  const updateDishSalePrice = (id, salePrice) =>
    setDishes((prev) => prev.map((dish) => (dish.id === id ? { ...dish, salePrice } : dish)));
  const deleteDish = (id) => setDishes((prev) => prev.filter((item) => item.id !== id));

  const tabs = [
    { id: 'dashboard', label: t('nav.dashboard') },
    { id: 'ingredients', label: t('nav.ingredients') },
    { id: 'dishes', label: t('nav.dishes') },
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
              aria-label={t('currency.switch', { label: nextCurrency.label })}
              title={t('currency.switch', { label: nextCurrency.label })}
            >
              {nextCurrency.symbol}
            </button>
            <button
              type="button"
              onClick={toggleLanguage}
              className="currency-toggle"
              aria-label={t('language.switch', { label: nextLanguageLabel })}
              title={t('language.switch', { label: nextLanguageLabel })}
            >
              {nextLanguage.toUpperCase()}
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              className="currency-toggle"
              aria-label={themeLabel}
              title={themeLabel}
            >
              {theme === 'dark' ? '☀️' : '🌙'}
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
            onUpdateSalePrice={updateDishSalePrice}
            currency={activeCurrency}
            exchangeRate={exchangeRate}
          />
        )}
        {activeTab === 'ingredients' && (
          <Ingredients
            ingredients={ingredients}
            onAdd={addIngredient}
            onUpdate={updateIngredient}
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
            onUpdateSalePrice={updateDishSalePrice}
            onDelete={deleteDish}
            currency={activeCurrency}
            exchangeRate={exchangeRate}
          />
        )}
      </main>
    </div>
  );
}
