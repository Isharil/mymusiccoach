import { useEffect } from 'react';

// Applique le thème clair/sombre/auto/contraste élevé et renvoie une fonction indiquant si le mode
// sombre est actif (le contraste élevé est un thème clair, en noir et blanc)
export const useTheme = (theme) => {
  // Helper pour savoir si le mode sombre est actif (résolu)
  const isDarkMode = () => {
    if (theme === 'auto') return window.matchMedia('(prefers-color-scheme: dark)').matches;
    return theme === 'dark';
  };

  // Appliquer le thème sombre
  useEffect(() => {
    const highContrast = theme === 'contrast';
    const applyTheme = (isDark) => {
      document.documentElement.classList.toggle('dark', isDark);
      document.documentElement.classList.toggle('contrast', highContrast);
      const metaThemeColor = document.querySelector('meta[name="theme-color"]');
      if (metaThemeColor) {
        metaThemeColor.setAttribute('content', highContrast ? '#000000' : isDark ? '#1f2937' : '#7c3aed');
      }
    };

    if (theme === 'auto') {
      const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
      applyTheme(mediaQuery.matches);
      const handler = (e) => applyTheme(e.matches);
      mediaQuery.addEventListener('change', handler);
      localStorage.setItem('mmc_theme', mediaQuery.matches ? 'dark' : 'light');
      return () => mediaQuery.removeEventListener('change', handler);
    } else {
      applyTheme(theme === 'dark');
      localStorage.setItem('mmc_theme', theme);
    }
  }, [theme]);

  return isDarkMode;
};
