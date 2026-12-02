import { useState, useEffect, useCallback } from 'react';

export type ReadingTheme = 'default' | 'blue' | 'white' | 'gray';

export interface ReadingThemeOption {
  id: ReadingTheme;
  label: string;
  shortLabel: string;
  description: string;
  bgSwatch: string;
  cardSwatch: string;
  borderSwatch: string;
  textSwatch: string;
}

export const READING_THEME_STORAGE_KEY = 'selva_reading_theme';
const THEME_EVENT_NAME = 'selva-reading-theme-change';

export const READING_THEMES: ReadingThemeOption[] = [
  {
    id: 'default',
    label: 'Padrão (Atual)',
    shortLabel: 'Padrão',
    description: 'Modo escuro tático original',
    bgSwatch: '#0A0A0A',
    cardSwatch: '#141414',
    borderSwatch: '#FACC15',
    textSwatch: '#FFFFFF',
  },
  {
    id: 'blue',
    label: 'Azul Claro',
    shortLabel: 'Azul',
    description: 'Fundo azul suave e texto preto',
    bgSwatch: '#EFF6FF',
    cardSwatch: '#F8FAFC',
    borderSwatch: '#BFDBFE',
    textSwatch: '#000000',
  },
  {
    id: 'white',
    label: 'Branco',
    shortLabel: 'Branco',
    description: 'Fundo branco limpo e texto preto',
    bgSwatch: '#FFFFFF',
    cardSwatch: '#FFFFFF',
    borderSwatch: '#E2E8F0',
    textSwatch: '#000000',
  },
  {
    id: 'gray',
    label: 'Cinza',
    shortLabel: 'Cinza',
    description: 'Cinza suave anti-brilho e texto preto',
    bgSwatch: '#E5E7EB',
    cardSwatch: '#F9FAFB',
    borderSwatch: '#D1D5DB',
    textSwatch: '#000000',
  },
];

const VALID_THEMES = new Set<ReadingTheme>(['default', 'blue', 'white', 'gray']);

export function getStoredReadingTheme(): ReadingTheme {
  try {
    const raw = localStorage.getItem(READING_THEME_STORAGE_KEY) as ReadingTheme | null;
    if (raw && VALID_THEMES.has(raw)) {
      return raw;
    }
  } catch {
    // ignore storage errors
  }
  return 'default';
}

export function syncDocumentReadingTheme(theme: ReadingTheme): void {
  const safeTheme: ReadingTheme = VALID_THEMES.has(theme) ? theme : 'default';
  const root = document.documentElement;

  root.setAttribute('data-theme', safeTheme);
  if (safeTheme === 'default') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
}

export function resetDocumentReadingTheme(): void {
  const root = document.documentElement;
  root.setAttribute('data-theme', 'default');
  root.classList.add('dark');
}

export function applyReadingTheme(theme: ReadingTheme): void {
  const safeTheme: ReadingTheme = VALID_THEMES.has(theme) ? theme : 'default';

  try {
    localStorage.setItem(READING_THEME_STORAGE_KEY, safeTheme);
  } catch {
    // ignore storage errors
  }

  window.dispatchEvent(new CustomEvent<ReadingTheme>(THEME_EVENT_NAME, { detail: safeTheme }));
}

export function initReadingTheme(): ReadingTheme {
  // Mantém a Landing Page e telas públicas sempre no tema padrão escuro;
  // o tema escolhido pelo aluno é aplicado apenas quando o Layout autenticado monta.
  resetDocumentReadingTheme();
  return 'default';
}

export function useReadingTheme() {
  const [theme, setThemeState] = useState<ReadingTheme>(() => getStoredReadingTheme());

  useEffect(() => {
    const handleCustomEvent = (e: Event) => {
      const next = (e as CustomEvent<ReadingTheme>).detail;
      if (next && VALID_THEMES.has(next)) {
        setThemeState(next);
      }
    };

    const handleStorage = (e: StorageEvent) => {
      if (e.key === READING_THEME_STORAGE_KEY && e.newValue && VALID_THEMES.has(e.newValue as ReadingTheme)) {
        const next = e.newValue as ReadingTheme;
        setThemeState(next);
      }
    };

    window.addEventListener(THEME_EVENT_NAME, handleCustomEvent);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener(THEME_EVENT_NAME, handleCustomEvent);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const setTheme = useCallback((next: ReadingTheme) => {
    applyReadingTheme(next);
    setThemeState(next);
  }, []);

  return { theme, setTheme, themes: READING_THEMES };
}
