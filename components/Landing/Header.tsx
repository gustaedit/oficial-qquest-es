import React from 'react';
import { Shield } from 'lucide-react';

interface HeaderProps {
  onGoToLogin: () => void;
}

export const Header: React.FC<HeaderProps> = ({ onGoToLogin }) => (
  <header className="fixed top-0 left-0 right-0 z-50 bg-neutral-950/80 backdrop-blur-md border-b border-white/5">
    <div className="max-w-7xl mx-auto px-6 h-20 flex items-center justify-between">
      <div className="flex items-center gap-2">
        <div className="w-10 h-10 bg-primary rounded-lg flex items-center justify-center shadow-[0_0_20px_rgba(250,204,21,0.3)]">
          <Shield className="text-neutral-950 w-6 h-6" />
        </div>
        <span className="text-2xl font-grotesk font-bold tracking-tighter text-white">
          Projeto Selva <span className="text-primary">QUESTÕES</span>
        </span>
      </div>
      <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-neutral-400">
        <a href="#features" className="hover:text-primary transition-colors">Recursos</a>
        <a href="#pricing" className="hover:text-primary transition-colors">Planos</a>
        <a href="#faq" className="hover:text-primary transition-colors">Dúvidas</a>
      </nav>
      <button
        type="button"
        onClick={onGoToLogin}
        className="bg-primary hover:bg-primary/90 text-neutral-950 px-6 py-2.5 rounded-full font-bold text-sm transition-all transform hover:scale-105 cursor-pointer"
      >
        Área do Aluno
      </button>
    </div>
  </header>
);
