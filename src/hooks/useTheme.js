import { useEffect } from 'react';
import { useLocalStorage } from './useLocalStorage';

const THEMES = ['light', 'dark'];

function getInitialTheme() {
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
    return 'dark';
  }
  return 'light';
}

export function useTheme() {
  const [stored, setTheme] = useLocalStorage('cos_calc_theme', getInitialTheme());
  const theme = THEMES.includes(stored) ? stored : 'light';

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

  return { theme, toggleTheme };
}

