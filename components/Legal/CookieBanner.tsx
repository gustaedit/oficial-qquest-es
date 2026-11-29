import React, { useState, useEffect } from 'react';
import { Cookie, ShieldCheck } from 'lucide-react';

const COOKIE_STORAGE_KEY = 'selva_cookie_consent_v1';

export interface CookieConsentPreference {
  essential: true;
  analytics: boolean;
  updatedAt: string;
}

export function getCookieConsent(): CookieConsentPreference | null {
  try {
    const raw = localStorage.getItem(COOKIE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (typeof parsed?.analytics === 'boolean') {
      return {
        essential: true,
        analytics: parsed.analytics,
        updatedAt: String(parsed.updatedAt || ''),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function hasAnalyticsConsent(): boolean {
  return getCookieConsent()?.analytics === true;
}

interface CookieBannerProps {
  onOpenPrivacy: () => void;
}

export const CookieBanner: React.FC<CookieBannerProps> = ({ onOpenPrivacy }) => {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!getCookieConsent()) {
      setVisible(true);
    }
  }, []);

  const savePreference = (analytics: boolean) => {
    const pref: CookieConsentPreference = {
      essential: true,
      analytics,
      updatedAt: new Date().toISOString(),
    };
    try {
      localStorage.setItem(COOKIE_STORAGE_KEY, JSON.stringify(pref));
      window.dispatchEvent(new CustomEvent('cookie-consent-updated', { detail: pref }));
    } catch {
      // ignore storage errors
    }
    setVisible(false);
  };

  if (!visible) return null;

  return (
    <aside
      role="dialog"
      aria-label="Preferências de cookies e privacidade"
      className="fixed bottom-4 left-4 right-4 md:left-auto md:right-6 md:max-w-md z-[120] bg-[#111111]/95 backdrop-blur-xl border border-white/15 rounded-3xl p-5 shadow-2xl text-white animate-in fade-in"
    >
      <div className="flex items-start gap-3">
        <div className="p-2.5 bg-primary/15 text-primary rounded-2xl shrink-0">
          <Cookie className="w-5 h-5" />
        </div>
        <div className="space-y-3">
          <div className="space-y-1">
            <h2 className="text-xs font-black uppercase tracking-wider text-white flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-primary" /> Cookies e Privacidade (LGPD)
            </h2>
            <p className="text-xs text-neutral-300 leading-relaxed">
              Usamos cookies essenciais para autenticação e segurança da sessão. Cookies opcionais de métricas só são ativados com o seu consentimento.{' '}
              <button
                type="button"
                onClick={onOpenPrivacy}
                className="text-primary underline hover:text-primary/80 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded"
              >
                Saiba mais
              </button>
              .
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => savePreference(true)}
              className="flex-1 py-2.5 px-4 bg-primary text-neutral-950 font-black text-[11px] uppercase tracking-wider rounded-xl hover:brightness-110 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              Aceitar Todos
            </button>
            <button
              type="button"
              onClick={() => savePreference(false)}
              className="flex-1 py-2.5 px-4 bg-white/10 text-neutral-200 font-bold text-[11px] uppercase tracking-wider rounded-xl hover:bg-white/15 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              Apenas Essenciais
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
};
