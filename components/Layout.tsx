import React, { useState, useEffect, useLayoutEffect } from 'react';
import { Target, BarChart3, Shield, Package, LogOut, Crosshair, Wifi, WifiOff, User } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { ThemeSelector } from './Student/ThemeSelector';
import { useReadingTheme, syncDocumentReadingTheme, resetDocumentReadingTheme } from '../lib/readingTheme';

interface LayoutProps {
  children: React.ReactNode;
  currentPage: string;
  setCurrentPage: (page: string) => void;
  connectionStatus?: 'online' | 'offline' | 'error';
}

const PAGE_LABELS: Record<string, string> = {
  'performance': 'Desempenho',
  'free-study': 'Estudo Livre',
  'my-packages': 'Simulados',
  'profile': 'Minha Conta',
};

export const Layout: React.FC<LayoutProps> = ({
  children, currentPage, setCurrentPage, connectionStatus
}) => {
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const { theme } = useReadingTheme();

  useLayoutEffect(() => {
    syncDocumentReadingTheme(theme);
  }, [theme]);

  useLayoutEffect(() => {
    return () => {
      resetDocumentReadingTheme();
    };
  }, []);

  useEffect(() => {
    // Obtém o usuário atual validado no servidor Auth para exibir no avatar
    const getUser = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) setUserEmail(user.email ?? 'BA');
    };
    getUser();
  }, []);

  const handleLogout = async () => {
    await supabase.auth.signOut();
    window.location.reload();
  };

  return (
    <div className="reading-shell flex h-dvh bg-[#E9ECEF] dark:bg-[#0A0A0A] text-gray-900 dark:text-white overflow-hidden flex-col md:flex-row transition-colors duration-300">

      {/* ── SIDEBAR DESKTOP ── */}
      <aside className="reading-sidebar hidden md:flex w-24 bg-[#F1F5F9] dark:bg-black border-r border-gray-300 dark:border-white/10 flex-col items-center py-8 z-30 shadow-sm dark:shadow-[4px_0px_20px_rgba(0,0,0,0.5)]">
        <button
          type="button"
          aria-label="Ir para Desempenho"
          className="mb-12 group cursor-pointer"
          onClick={() => setCurrentPage('performance')}
        >
          <div className="w-14 h-14 bg-primary flex items-center justify-center rounded-3xl transition-all hover:rounded-2xl active:scale-90 shadow-lg shadow-primary/20">
            <Shield className="text-black w-7 h-7 stroke-[2.5px]" />
          </div>
        </button>

        <nav aria-label="Navegação principal" className="flex-1 flex flex-col gap-8">
          <SidebarIcon active={currentPage === 'free-study'} onClick={() => setCurrentPage('free-study')} icon={<Target />} label="Missão" />
          <SidebarIcon active={currentPage === 'my-packages'} onClick={() => setCurrentPage('my-packages')} icon={<Package />} label="Simulados" />
          <SidebarIcon active={currentPage === 'performance'} onClick={() => setCurrentPage('performance')} icon={<BarChart3 />} label="Status" />
        </nav>

        <div className="mt-auto flex flex-col items-center gap-6">
          <button
            type="button"
            onClick={handleLogout}
            aria-label="Sair da conta"
            title="Sair"
            className="p-4 text-gray-500 dark:text-gray-400 hover:text-red-500 transition-colors cursor-pointer"
          >
            <LogOut className="w-6 h-6" />
          </button>
        </div>
      </aside>

      {/* ── BOTTOM NAV MOBILE ── */}
      <nav aria-label="Navegação móvel" className="reading-mobile-nav md:hidden fixed bottom-2.5 left-2.5 right-2.5 h-16 bg-white/95 dark:bg-black/90 backdrop-blur-xl border border-gray-300 dark:border-white/10 z-50 flex items-center justify-around px-2 rounded-2xl shadow-2xl">
        <MobileIcon active={currentPage === 'free-study'} onClick={() => setCurrentPage('free-study')} icon={<Target />} label="Missão" />
        <MobileIcon active={currentPage === 'my-packages'} onClick={() => setCurrentPage('my-packages')} icon={<Package />} label="Simulados" />
        <MobileIcon active={currentPage === 'performance'} onClick={() => setCurrentPage('performance')} icon={<BarChart3 />} label="Status" />
        <MobileIcon active={currentPage === 'profile'} onClick={() => setCurrentPage('profile')} icon={<User />} label="Perfil" />
      </nav>

      {/* ── CONTEÚDO PRINCIPAL ── */}
      <main className="flex-1 flex flex-col relative mb-20 md:mb-0 overflow-hidden min-w-0">
        <header className="reading-header h-14 md:h-20 px-3 md:px-10 flex items-center justify-between gap-2 border-b border-gray-300 dark:border-white/5 bg-[#F1F5F9]/80 dark:bg-black/50 backdrop-blur-md sticky top-0 z-40">
          <h2 className="text-[11px] md:text-sm font-bold uppercase tracking-[0.2em] md:tracking-[0.3em] text-primary italic truncate">
            {PAGE_LABELS[currentPage] ?? currentPage}
          </h2>

          <div className="flex items-center gap-2 sm:gap-3 md:gap-5 shrink-0">
            <ThemeSelector variant="dropdown" />

            <div className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border ${connectionStatus === 'online' ? 'border-emerald-500/40 text-emerald-500' : 'border-red-500/40 text-red-500'}`}>
              {connectionStatus === 'online' ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
              <span className="text-[8px] font-black uppercase tracking-widest hidden sm:inline">{connectionStatus === 'online' ? 'Sincronizado' : 'Offline'}</span>
            </div>

            <div className="reading-badge hidden lg:flex items-center gap-3 px-4 py-2 bg-gray-200 dark:bg-white/5 border border-gray-400 dark:border-white/10 rounded-full italic">
              <Crosshair className="w-3.5 h-3.5 text-primary animate-pulse" />
              <span className="text-[9px] font-black uppercase tracking-widest text-gray-700 dark:text-white/60">Operacional PC BA</span>
            </div>

            {/* Avatar Clicável */}
            <button
              type="button"
              aria-label="Abrir perfil operacional"
              onClick={() => setCurrentPage('profile')}
              className={`w-9 h-9 md:w-10 md:h-10 rounded-xl md:rounded-2xl border-2 transition-all flex items-center justify-center shadow-sm cursor-pointer ${
                currentPage === 'profile' ? 'border-primary bg-primary/10 scale-105' : 'border-primary/30 bg-gray-300 dark:bg-white/5 hover:border-primary/60'
              }`}
            >
              <span className="font-bold text-xs text-primary">
                {userEmail ? userEmail.substring(0, 2).toUpperCase() : 'BA'}
              </span>
            </button>
          </div>
        </header>

        <section className="flex-1 overflow-y-auto overflow-x-hidden px-2 py-3 sm:px-4 md:p-10 lg:p-12 scroll-smooth">
          <div className="max-w-6xl mx-auto pb-8 md:pb-0 w-full min-w-0">
            {children}
          </div>
        </section>
      </main>
    </div>
  );
};

const SidebarIcon = ({ active, onClick, icon, label }: any) => (
  <button onClick={onClick} className={`flex flex-col items-center gap-2 group transition-all ${active ? 'text-primary' : 'text-gray-600 dark:text-gray-500 hover:text-gray-900 dark:hover:text-white'}`}>
    <div className={`p-4 rounded-2xl transition-all ${active ? 'bg-primary/10 shadow-lg shadow-primary/5' : 'group-hover:bg-gray-200 dark:group-hover:bg-white/5'}`}>
      {React.cloneElement(icon, { className: 'w-6 h-6' })}
    </div>
    <span className="text-[10px] font-bold uppercase tracking-widest scale-0 group-hover:scale-100 transition-all origin-top">{label}</span>
  </button>
);

const MobileIcon = ({ active, onClick, icon, label }: any) => (
  <button onClick={onClick} className={`flex flex-col items-center justify-center w-full h-full gap-1 transition-all ${active ? 'text-primary scale-110' : 'text-gray-600 dark:text-gray-500'}`}>
    {React.isValidElement(icon) ? React.cloneElement(icon as React.ReactElement<any>, { className: 'w-5 h-5' }) : icon}
    <span className="text-[8px] font-black uppercase tracking-tighter">{label}</span>
  </button>
);