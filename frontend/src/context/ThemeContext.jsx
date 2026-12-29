import { createContext, useContext, useLayoutEffect, useState, useRef } from 'react';

import { applyPalette, palettes, resolvePalette, oppositePalette } from '../utils/palettes';

const ThemeContext = createContext();

export const useTheme = () => {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
};

export const ThemeProvider = ({ children }) => {
  const [palette, setTheme] = useState(() => resolvePalette(document.documentElement.dataset.palette).id);
  const current = resolvePalette(palette);
  const theme = current.mode;
  const [initialFavorites] = useState(() => {
    const saved = {};
    try {
      for (const mode of ['dark', 'light']) saved[mode] = localStorage.getItem('auralis-last-' + mode);
    } catch { /* Storage can be disabled. */ }
    return saved;
  });

  const favorites = useRef(initialFavorites);
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.palette = current.id;
    root.dataset.theme = theme;
    root.classList.toggle('dark', theme === 'dark');
    root.style.colorScheme = theme;
    root.style.backgroundColor = current.page;
    document.querySelector('meta[name="theme-color"]').content = current.page;
    applyPalette(root, current);
    favorites.current[theme] = current.id;
    try {
      localStorage.setItem('auralis-theme-v2', current.id);
      localStorage.setItem('auralis-last-' + theme, current.id);
    } catch { /* Keep the selection in memory. */ }
  }, [current, theme, favorites]);

  const toggleTheme = () => setTheme(id => oppositePalette(id, favorites.current));

  return (
    <ThemeContext.Provider value={{ theme, palette, palettes, setTheme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
};
