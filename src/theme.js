import React, { createContext, useContext, useState, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useColorScheme } from 'react-native';

const THEME_STORAGE_KEY = '@app_theme_mode_v1';

export const lightTheme = {
  mode: 'light',
  background: '#F6EDE0',
  surface: '#FFFFFF',
  chip: '#EDE2D2',
  chipActive: '#1E1D1D',
  chipActiveText: '#FFFFFF',
  text: '#1E1D1D',
  muted: '#7A726A',
  primary: '#0F6B3A',
  accent: '#FBD97A',
  border: '#E3D7C8',
  cardBorderRadius: 26,
  cardPadding: 18,
  searchBg: '#EDE2D2',
  iconButtonBg: '#EDE2D2',
  shadow: 'rgba(0, 0, 0, 0.08)',
};

export const darkTheme = {
  mode: 'dark',
  background: '#1C1B1B',
  surface: '#2A2928',
  chip: '#363433',
  chipActive: '#F6EDE0',
  chipActiveText: '#1C1B1B',
  text: '#F6EDE0',
  muted: '#A39A90',
  primary: '#16863F',
  accent: '#FBD97A',
  border: '#3E3C3B',
  cardBorderRadius: 26,
  cardPadding: 18,
  searchBg: '#363433',
  iconButtonBg: '#363433',
  shadow: 'rgba(0, 0, 0, 0.3)',
};

export const NOTE_COLORS = {
  pink: { bg: '#F7B3B0', text: '#1E1D1D', name: 'pink' },
  green: { bg: '#0F6B3A', text: '#F6EDE0', name: 'green' },
  yellow: { bg: '#FBD97A', text: '#1E1D1D', name: 'yellow' },
  cream: { bg: '#F6EDE0', text: '#1E1D1D', name: 'cream' },
  charcoal: { bg: '#262525', text: '#F6EDE0', name: 'charcoal' },
  peach: { bg: '#F9C9A0', text: '#1E1D1D', name: 'peach' },
  sage: { bg: '#BFD8B8', text: '#1E1D1D', name: 'sage' },
};

const ThemeContext = createContext({
  theme: lightTheme,
  themeMode: 'system',
  setThemeMode: () => {},
  isDark: false,
});

export function ThemeProvider({ children }) {
  const systemColorScheme = useColorScheme();
  const [themeMode, setThemeModeState] = useState('system');

  useEffect(() => {
    try {
      AsyncStorage.getItem(THEME_STORAGE_KEY)
        .then(saved => {
          if (saved) setThemeModeState(saved);
        })
        .catch(e => console.log('AsyncStorage load theme error:', e));
    } catch (e) {
      console.log('AsyncStorage load theme exception:', e);
    }
  }, []);

  const setThemeMode = async (mode) => {
    setThemeModeState(mode);
    try {
      await AsyncStorage.setItem(THEME_STORAGE_KEY, mode);
    } catch (e) {
      console.log('AsyncStorage save theme error:', e);
    }
  };

  const isDark = themeMode === 'system' ? systemColorScheme === 'dark' : themeMode === 'dark';
  const theme = isDark ? darkTheme : lightTheme;

  return (
    <ThemeContext.Provider value={{ theme, themeMode, setThemeMode, isDark }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
