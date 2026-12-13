import { createContext, useContext, useEffect, useCallback, useMemo } from 'react';
import { useLocalStorage } from '../hooks/useLocalStorage';
import { LANGUAGES, DEFAULT_LANGUAGE, translate } from './translations';

const LanguageContext = createContext(null);

export function LanguageProvider({ children }) {
  const [stored, setLanguage] = useLocalStorage('cos_calc_language', DEFAULT_LANGUAGE);
  const language = LANGUAGES.includes(stored) ? stored : DEFAULT_LANGUAGE;

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const t = useCallback((key, params) => translate(language, key, params), [language]);

  const value = useMemo(() => ({ language, setLanguage, t }), [language, setLanguage, t]);

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useTranslation() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useTranslation must be used within LanguageProvider');
  return ctx;
}

