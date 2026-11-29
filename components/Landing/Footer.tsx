import React from 'react';

interface FooterProps {
  onOpenLegal?: (page: 'privacy' | 'terms') => void;
}

export const Footer: React.FC<FooterProps> = ({ onOpenLegal }) => (
  <footer className="py-16 px-6 border-t border-white/5 bg-neutral-950">
    <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-neutral-400 text-xs">
      <p>© 2026 Projeto Selva Questões. Todos os direitos reservados.</p>
      <nav aria-label="Links legais" className="flex items-center gap-6">
        <a
          href="/termos"
          onClick={(e) => {
            if (onOpenLegal) {
              e.preventDefault();
              onOpenLegal('terms');
            }
          }}
          className="hover:text-primary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded"
        >
          Termos de Uso
        </a>
        <a
          href="/privacidade"
          onClick={(e) => {
            if (onOpenLegal) {
              e.preventDefault();
              onOpenLegal('privacy');
            }
          }}
          className="hover:text-primary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded"
        >
          Política de Privacidade (LGPD)
        </a>
      </nav>
    </div>
  </footer>
);
