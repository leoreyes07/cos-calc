import { useEffect, useState } from 'react';
import { useLocalStorage } from './hooks/useLocalStorage';
import { useTheme } from './hooks/useTheme';
import { CURRENCIES } from './utils/calculations';
import {
  getSafeBusinessExchangeRate,
  getSafeOperatingDays,
} from './utils/businessProfile';
import { supabase } from './lib/supabase';
import {
  combineMonthlySnapshots,
  mergeMonthlySnapshots,
} from './utils/salesAggregator';
import { upsertSessionInList } from './utils/chatHelpers';
import {
  fetchIngredients,
  createIngredient,
  updateIngredientInDb,
  deleteIngredientFromDb,
  fetchDishes,
  createDish,
  updateDishInDb,
  updateDishSalePriceInDb,
  deleteDishFromDb,
  fetchBusinessProfile,
  upsertBusinessProfile,
  fetchSalesSummary,
  upsertSalesSummary,
  deleteSalesSummary,
  fetchMonthlySnapshots,
  upsertMonthlySnapshots,
  deleteMonthlySnapshot,
  deleteAllMonthlySnapshots,
  fetchChatSessions,
  deleteChatSession,
  fetchFixedExpenses,
  createFixedExpense,
  updateFixedExpenseInDb,
  toggleFixedExpenseActiveInDb,
  deleteFixedExpenseFromDb,
} from './services/cosCalcService';
import AuthForm from './components/AuthForm';
import Dashboard from './pages/Dashboard';
import Ingredients from './pages/Ingredients';
import Dishes from './pages/Dishes';
import Sales from './pages/Sales';
import Expenses from './pages/Expenses';
import AiChat from './pages/AiChat';
import { useTranslation } from './i18n/LanguageContext';
import { LANGUAGES } from './i18n/translations';

export default function App() {
  const { language, setLanguage, t } = useTranslation();
  const { theme, toggleTheme } = useTheme();
  const themeLabel = t(theme === 'dark' ? 'theme.toLight' : 'theme.toDark');
  const [activeTab, setActiveTab] = useState('dashboard');
  const [advisorSubTab, setAdvisorSubTab] = useState('advisor');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [hasOpenedMobileMenu, setHasOpenedMobileMenu] = useState(false);
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [ingredients, setIngredients] = useState([]);
  const [dishes, setDishes] = useState([]);
  const [businessProfile, setBusinessProfile] = useState(null);
  const [salesSummary, setSalesSummary] = useState(null);
  const [monthlySnapshots, setMonthlySnapshots] = useState([]);
  const [fixedExpenses, setFixedExpenses] = useState([]);
  const [chatSessions, setChatSessions] = useState([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [error, setError] = useState('');
  const [currency, setCurrency] = useLocalStorage('cos_calc_currency', 'USD');

  const exchangeRate = getSafeBusinessExchangeRate(businessProfile?.exchangeRate);
  const operatingDays = getSafeOperatingDays(businessProfile?.operatingDaysPerMonth);
  const activeCurrency = CURRENCIES[currency] ? currency : 'USD';
  const nextCurrency = activeCurrency === 'USD' ? CURRENCIES.NIO : CURRENCIES.USD;

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (event === 'PASSWORD_RECOVERY') {
        setRecoveryMode(true);
      } else if (event === 'SIGNED_OUT') {
        setRecoveryMode(false);
      }
      setSession(nextSession);
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session?.user?.id || recoveryMode) {
      setIngredients([]);
      setDishes([]);
      setBusinessProfile(null);
      setSalesSummary(null);
      setMonthlySnapshots([]);
      setFixedExpenses([]);
      setChatSessions([]);
      return;
    }

    let cancelled = false;
    setDataLoading(true);
    setError('');

    Promise.all([
      fetchIngredients(),
      fetchDishes(),
      fetchBusinessProfile(),
      fetchSalesSummary(),
      fetchMonthlySnapshots(),
      fetchFixedExpenses(),
      fetchChatSessions(),
    ])
      .then(
        ([
          loadedIngredients,
          loadedDishes,
          loadedProfile,
          loadedSales,
          loadedSnapshots,
          loadedFixedExpenses,
          loadedChatSessions,
        ]) => {
          if (cancelled) return;
          setIngredients(loadedIngredients);
          setDishes(loadedDishes);
          setBusinessProfile(loadedProfile);
          setSalesSummary(loadedSales);
          setMonthlySnapshots(loadedSnapshots);
          setFixedExpenses(loadedFixedExpenses);
          setChatSessions(loadedChatSessions);
        }
      )
      .catch((err) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setDataLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [session?.user?.id, recoveryMode]);

  const toggleCurrency = () =>
    setCurrency((prev) => (prev === 'USD' ? 'NIO' : 'USD'));

  const nextLanguage = LANGUAGES.find((l) => l !== language);
  const toggleLanguage = () => setLanguage(nextLanguage);
  const nextLanguageLabel = t(`language.name.${nextLanguage}`);

  const handleSignOut = async () => {
    await supabase.auth.signOut();
  };

  const addIngredient = async (ing) => {
    try {
      setError('');
      const created = await createIngredient(ing);
      setIngredients((prev) => [created, ...prev]);
    } catch (err) {
      setError(err.message);
    }
  };

  const updateIngredient = async (updated) => {
    try {
      setError('');
      const saved = await updateIngredientInDb(updated);
      setIngredients((prev) => prev.map((item) => (item.id === saved.id ? saved : item)));
    } catch (err) {
      setError(err.message);
    }
  };

  const deleteIngredient = async (id) => {
    try {
      setError('');
      await deleteIngredientFromDb(id);
      setIngredients((prev) => prev.filter((item) => item.id !== id));
      setDishes((prev) =>
        prev.map((dish) => ({
          ...dish,
          items: dish.items.map((item) =>
            item.ingredientId === id ? { ...item, ingredientId: null } : item
          ),
        }))
      );
    } catch (err) {
      setError(err.message);
    }
  };

  const addDish = async (dish) => {
    try {
      setError('');
      const created = await createDish(dish);
      setDishes((prev) => [created, ...prev]);
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    }
  };

  const updateDish = async (updated) => {
    try {
      setError('');
      const saved = await updateDishInDb(updated);
      setDishes((prev) => prev.map((dish) => (dish.id === saved.id ? saved : dish)));
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    }
  };

  const updateDishSalePrice = async (id, salePrice) => {
    try {
      setError('');
      const saved = await updateDishSalePriceInDb(id, salePrice);
      setDishes((prev) => prev.map((dish) => (dish.id === saved.id ? saved : dish)));
    } catch (err) {
      setError(err.message);
    }
  };

  const deleteDish = async (id) => {
    try {
      setError('');
      await deleteDishFromDb(id);
      setDishes((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setError(err.message);
    }
  };

  const saveBusinessProfile = async (profileInput) => {
    if (!session?.user?.id) {
      return { ok: false, error: 'Unauthorized' };
    }

    try {
      setError('');
      const saved = await upsertBusinessProfile(session.user.id, profileInput);
      setBusinessProfile(saved);
      return { ok: true };
    } catch (err) {
      setError(err.message);
      return { ok: false, error: err.message };
    }
  };

  const saveSalesImport = async (incomingSnapshots) => {
    if (!session?.user?.id) {
      return { ok: false, error: 'Unauthorized' };
    }

    try {
      setError('');
      const { merged } = mergeMonthlySnapshots(monthlySnapshots, incomingSnapshots);
      await upsertMonthlySnapshots(session.user.id, incomingSnapshots);
      const consolidated = combineMonthlySnapshots(merged);
      const savedSummary = await upsertSalesSummary(session.user.id, consolidated);
      setMonthlySnapshots(merged);
      setSalesSummary(savedSummary);
      return { ok: true };
    } catch (err) {
      const message =
        err?.message === 'MAX_SALES_MONTHS_EXCEEDED' ||
        String(err?.message || '').includes('MAX_SALES_MONTHS_EXCEEDED')
          ? 'MAX_SALES_MONTHS_EXCEEDED'
          : err.message;
      setError(message === 'MAX_SALES_MONTHS_EXCEEDED' ? '' : message);
      return { ok: false, error: message };
    }
  };

  const removeMonthlySalesSnapshot = async (month) => {
    if (!session?.user?.id) {
      return { ok: false, error: 'Unauthorized' };
    }

    try {
      setError('');
      await deleteMonthlySnapshot(session.user.id, month);
      const remaining = monthlySnapshots.filter((snap) => snap.month !== month);
      setMonthlySnapshots(remaining);

      if (remaining.length === 0) {
        await deleteSalesSummary(session.user.id);
        setSalesSummary(null);
      } else {
        const consolidated = combineMonthlySnapshots(remaining);
        const savedSummary = await upsertSalesSummary(session.user.id, consolidated);
        setSalesSummary(savedSummary);
      }
      return { ok: true };
    } catch (err) {
      setError(err.message);
      return { ok: false, error: err.message };
    }
  };

  const removeSalesSummary = async () => {
    if (!session?.user?.id) {
      return { ok: false, error: 'Unauthorized' };
    }

    try {
      setError('');
      await deleteAllMonthlySnapshots(session.user.id);
      await deleteSalesSummary(session.user.id);
      setMonthlySnapshots([]);
      setSalesSummary(null);
      return { ok: true };
    } catch (err) {
      setError(err.message);
      return { ok: false, error: err.message };
    }
  };

  const handleChatSessionUpdated = (updatedSession) => {
    setChatSessions((prev) => upsertSessionInList(prev, updatedSession));
  };

  const removeChatSession = async (sessionId) => {
    if (!session?.user?.id) {
      return { ok: false, error: 'Unauthorized' };
    }

    try {
      setError('');
      await deleteChatSession(sessionId);
      setChatSessions((prev) => prev.filter((item) => item.id !== sessionId));
      return { ok: true };
    } catch (err) {
      setError(err.message);
      return { ok: false, error: err.message };
    }
  };

  const addFixedExpense = async (expenseInput) => {
    try {
      setError('');
      const created = await createFixedExpense(expenseInput);
      setFixedExpenses((prev) => [created, ...prev]);
      return { ok: true };
    } catch (err) {
      setError(err.message);
      return { ok: false, error: err.message };
    }
  };

  const updateFixedExpense = async (expenseInput) => {
    try {
      setError('');
      const saved = await updateFixedExpenseInDb(expenseInput);
      setFixedExpenses((prev) => prev.map((item) => (item.id === saved.id ? saved : item)));
      return { ok: true };
    } catch (err) {
      setError(err.message);
      return { ok: false, error: err.message };
    }
  };

  const toggleFixedExpenseActive = async (id, isActive) => {
    try {
      setError('');
      const saved = await toggleFixedExpenseActiveInDb(id, isActive);
      setFixedExpenses((prev) => prev.map((item) => (item.id === saved.id ? saved : item)));
      return { ok: true };
    } catch (err) {
      setError(err.message);
      return { ok: false, error: err.message };
    }
  };

  const deleteFixedExpense = async (id) => {
    try {
      setError('');
      await deleteFixedExpenseFromDb(id);
      setFixedExpenses((prev) => prev.filter((item) => item.id !== id));
      return { ok: true };
    } catch (err) {
      setError(err.message);
      return { ok: false, error: err.message };
    }
  };

  if (authLoading) {
    return (
      <div className="main-content">
        <div className="card empty-state">{t('common.loading')}</div>
      </div>
    );
  }

  if (recoveryMode || !session) {
    return (
      <AuthForm
        initialMode={recoveryMode ? 'recovery' : 'signin'}
        onRecoveryComplete={() => setRecoveryMode(false)}
      />
    );
  }

  const tabs = [
    { id: 'dashboard', label: t('nav.dashboard') },
    { id: 'ingredients', label: t('nav.ingredients') },
    { id: 'dishes', label: t('nav.dishes') },
    { id: 'advisor', label: t('nav.advisor') },
  ];

  const advisorSubTabs = [
    { id: 'advisor', label: t('advisor.subtabAdvisor') },
    { id: 'sales', label: t('advisor.subtabSales') },
    { id: 'expenses', label: t('advisor.subtabExpenses') },
  ];

  const activeTabItem = tabs.find((tab) => tab.id === activeTab) ?? tabs[0];
  const inactiveTabs = tabs.filter((tab) => tab.id !== activeTabItem.id);

  const handleToggleMobileMenu = () => {
    setHasOpenedMobileMenu(true);
    setMobileMenuOpen((prev) => !prev);
  };

  const handleSelectTab = (tabId) => {
    setActiveTab(tabId);
    setMobileMenuOpen(false);
  };

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="header-content">
          <h1 className="brand-title">cos-calc</h1>
          <div className="header-actions">
            <nav className="nav-tabs nav-tabs-desktop" aria-label={t('nav.menu')}>
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleSelectTab(tab.id)}
                  className={`nav-btn ${activeTab === tab.id ? 'active' : ''}`}
                >
                  {tab.label}
                </button>
              ))}
            </nav>
            <div className="header-utilities">
              <button
                type="button"
                className="btn btn-secondary btn-util mobile-menu-toggle"
                onClick={handleToggleMobileMenu}
                aria-expanded={mobileMenuOpen}
                aria-controls="main-nav-menu"
                aria-label={t(mobileMenuOpen ? 'nav.menuClose' : 'nav.menuOpen')}
              >
                <span aria-hidden="true">{mobileMenuOpen ? '✕' : '☰'}</span>
                <span>{t('nav.menu')}</span>
              </button>
              <button
                type="button"
                onClick={toggleCurrency}
                className="btn btn-secondary btn-util"
                aria-label={t('currency.switch', { label: nextCurrency.label })}
                title={t('currency.switch', { label: nextCurrency.label })}
              >
                {nextCurrency.symbol}
              </button>
              <button
                type="button"
                onClick={toggleLanguage}
                className="btn btn-secondary btn-util"
                aria-label={t('language.switch', { label: nextLanguageLabel })}
                title={t('language.switch', { label: nextLanguageLabel })}
              >
                {nextLanguage.toUpperCase()}
              </button>
              <button
                type="button"
                onClick={toggleTheme}
                className="btn btn-secondary btn-util"
                aria-label={themeLabel}
                title={themeLabel}
              >
                {theme === 'dark' ? '☀️' : '🌙'}
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                className="btn btn-secondary btn-util"
                title={session.user.email}
              >
                {t('auth.signOut')}
              </button>
            </div>
            <nav
              id="main-nav-menu"
              className={`mobile-nav-accordion ${hasOpenedMobileMenu ? 'has-opened' : ''} ${
                mobileMenuOpen ? 'is-open' : ''
              }`}
              aria-label={t('nav.menu')}
            >
              <button
                type="button"
                onClick={handleToggleMobileMenu}
                className="nav-btn active mobile-nav-active-btn"
                aria-expanded={mobileMenuOpen}
              >
                {activeTabItem.label}
              </button>
              <div className="nav-menu-drawer">
                <div className="nav-menu-inner">
                  <div className="mobile-nav-list">
                    {inactiveTabs.map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => handleSelectTab(tab.id)}
                        className="nav-btn"
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </nav>
          </div>
        </div>
      </header>

      <main className="main-content">
        {error && (
          <div className="card profit-negative" style={{ marginBottom: 16 }}>
            {error}
          </div>
        )}

        {dataLoading ? (
          <div className="card empty-state">{t('common.loadingData')}</div>
        ) : (
          <>
            {activeTab === 'dashboard' && (
              <Dashboard
                ingredients={ingredients}
                dishes={dishes}
                businessProfile={businessProfile}
                salesSummary={salesSummary}
                hasSalesSummary={Boolean(salesSummary)}
                fixedExpenses={fixedExpenses}
                onSaveBusinessProfile={saveBusinessProfile}
                onUpdateSalePrice={updateDishSalePrice}
                currency={activeCurrency}
                exchangeRate={exchangeRate}
                operatingDays={operatingDays}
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
                onUpdate={updateDish}
                onUpdateSalePrice={updateDishSalePrice}
                onDelete={deleteDish}
                currency={activeCurrency}
                exchangeRate={exchangeRate}
              />
            )}
            {activeTab === 'advisor' && (
              <div className="advisor-hub">
                <div className="advisor-subnav" role="tablist" aria-label={t('nav.advisor')}>
                  {advisorSubTabs.map((subTab) => (
                    <button
                      key={subTab.id}
                      type="button"
                      role="tab"
                      aria-selected={advisorSubTab === subTab.id}
                      onClick={() => setAdvisorSubTab(subTab.id)}
                      className={`btn btn-sm ${
                        advisorSubTab === subTab.id ? 'btn-primary' : 'btn-secondary'
                      }`}
                    >
                      {subTab.label}
                    </button>
                  ))}
                </div>

                {advisorSubTab === 'advisor' && (
                  <AiChat
                    dishes={dishes}
                    businessProfile={businessProfile}
                    salesSummary={salesSummary}
                    monthlySnapshots={monthlySnapshots}
                    chatSessions={chatSessions}
                    onSessionUpdated={handleChatSessionUpdated}
                    onDeleteSession={removeChatSession}
                    currency={activeCurrency}
                  />
                )}
                {advisorSubTab === 'sales' && (
                  <Sales
                    dishes={dishes}
                    salesSummary={salesSummary}
                    monthlySnapshots={monthlySnapshots}
                    onSaveSnapshots={saveSalesImport}
                    onDeleteMonth={removeMonthlySalesSnapshot}
                    onDeleteAll={removeSalesSummary}
                  />
                )}
                {advisorSubTab === 'expenses' && (
                  <Expenses
                    expenses={fixedExpenses}
                    dishes={dishes}
                    ingredients={ingredients}
                    salesSummary={salesSummary}
                    onAdd={addFixedExpense}
                    onUpdate={updateFixedExpense}
                    onToggleActive={toggleFixedExpenseActive}
                    onDelete={deleteFixedExpense}
                    currency={activeCurrency}
                    exchangeRate={exchangeRate}
                    operatingDays={operatingDays}
                  />
                )}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}