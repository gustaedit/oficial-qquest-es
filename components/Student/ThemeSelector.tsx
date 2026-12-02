import React, { useState, useRef, useEffect } from 'react';
import { Palette, Check, ChevronDown } from 'lucide-react';
import { READING_THEMES, useReadingTheme } from '../../lib/readingTheme';

interface ThemeSelectorProps {
  variant?: 'dropdown' | 'grid';
}

export const ThemeSelector: React.FC<ThemeSelectorProps> = ({ variant = 'dropdown' }) => {
  const { theme, setTheme } = useReadingTheme();
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [isOpen]);

  const activeOption = READING_THEMES.find((t) => t.id === theme) || READING_THEMES[0];

  if (variant === 'grid') {
    return (
      <div role="radiogroup" aria-label="Tema de leitura" className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {READING_THEMES.map((opt) => {
          const isSelected = theme === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={isSelected}
              onClick={() => setTheme(opt.id)}
              className={`reading-card flex items-center gap-3 p-3.5 rounded-2xl border-2 text-left transition-all cursor-pointer ${
                isSelected
                  ? 'border-primary ring-2 ring-primary/30'
                  : 'border-gray-300 dark:border-white/10 hover:border-primary/60'
              }`}
            >
              <span
                className="w-8 h-8 rounded-xl shrink-0 border flex items-center justify-center text-[11px] font-black"
                style={{
                  backgroundColor: opt.bgSwatch,
                  borderColor: opt.borderSwatch,
                  color: opt.textSwatch,
                }}
                aria-hidden="true"
              >
                Aa
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-xs font-black uppercase tracking-wider truncate">
                  {opt.label}
                </span>
                <span className="reading-muted block text-[10px] font-medium truncate">
                  {opt.description}
                </span>
              </span>
              {isSelected && <Check className="w-4 h-4 shrink-0 reading-accent-icon" />}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-label={`Tema de leitura atual: ${activeOption.label}. Alterar tema`}
        className="reading-theme-trigger flex items-center gap-2 px-2.5 py-1.5 md:px-3.5 md:py-2 rounded-full border border-gray-300 dark:border-white/15 bg-white/80 dark:bg-white/5 hover:border-primary transition-all cursor-pointer"
      >
        <span
          className="w-3.5 h-3.5 rounded-full border shrink-0"
          style={{
            backgroundColor: activeOption.bgSwatch,
            borderColor: activeOption.id === 'default' ? '#FACC15' : '#000000',
          }}
          aria-hidden="true"
        />
        <Palette className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span className="text-[10px] font-black uppercase tracking-wider hidden sm:inline">
          {activeOption.shortLabel}
        </span>
        <ChevronDown
          className={`w-3 h-3 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      {isOpen && (
        <div
          role="menu"
          aria-label="Selecionar tema de leitura"
          className="reading-theme-menu absolute right-0 mt-2 w-60 p-2 rounded-2xl border shadow-2xl z-50 animate-in fade-in duration-150"
        >
          <p className="reading-muted px-3 py-1.5 text-[9px] font-black uppercase tracking-widest">
            Tema de Leitura
          </p>
          <div className="space-y-1">
            {READING_THEMES.map((opt) => {
              const isSelected = theme === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={isSelected}
                  onClick={() => {
                    setTheme(opt.id);
                    setIsOpen(false);
                  }}
                  className={`reading-theme-item w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-all cursor-pointer ${
                    isSelected ? 'reading-theme-item-active font-black' : ''
                  }`}
                >
                  <span
                    className="w-7 h-7 rounded-lg shrink-0 border flex items-center justify-center text-[10px] font-black"
                    style={{
                      backgroundColor: opt.bgSwatch,
                      borderColor: opt.borderSwatch,
                      color: opt.textSwatch,
                    }}
                    aria-hidden="true"
                  >
                    Aa
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-xs font-bold leading-tight">{opt.label}</span>
                    <span className="reading-muted block text-[10px] leading-tight truncate">
                      {opt.description}
                    </span>
                  </span>
                  {isSelected && <Check className="w-4 h-4 shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
