import React, { useState, useEffect } from 'react';
import { CheckCircle2, Zap } from 'lucide-react';

export interface SelectedPlan {
  id: string;
  title: string;
  price: number;
  isTrial: boolean;
}

export const Pricing: React.FC<{ onSelectPlan: (plan: SelectedPlan) => void }> = ({ onSelectPlan }) => {
  const [isTrial, setIsTrial] = useState(false);

  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get('trial') === 'true') {
      setIsTrial(true);
    }
  }, []);

  return (
    <section id="pricing" className="py-24 px-6 bg-white/5 relative">
      <div className="max-w-3xl mx-auto">
        <div className="text-center mb-16">
          <span className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-primary/10 border border-primary/20 text-primary text-xs font-black tracking-widest uppercase mb-4 animate-pulse">
            <Zap className="w-3.5 h-3.5" /> {isTrial ? 'CAMPANHA DE RECRUTAMENTO DE DEGUSTAÇÃO' : 'LOTE DE LANÇAMENTO EXCLUSIVO'}
          </span>
          <h2 className="text-4xl md:text-5xl font-black mb-4 uppercase italic tracking-tighter text-white">
            {isTrial ? 'CURSO CONVÊNIO · 3 DIAS GRÁTIS' : 'PLANO FUNDADOR ELITE'}
          </h2>
          <p className="text-neutral-400 text-sm max-w-md mx-auto">
            {isTrial
              ? 'Crie sua credencial de acesso tático e desfrute de todas as ferramentas sem restrição.'
              : 'Condição especial limitada estritamente para os 100 primeiros combatentes.'}
          </p>
        </div>

        <div className="glass-card p-8 md:p-12 border-primary relative overflow-hidden shadow-[0_0_50px_rgba(250,204,21,0.15)] bg-neutral-900 rounded-[32px]">
          <div className="absolute top-0 right-0 bg-primary text-neutral-950 px-6 py-1.5 font-black text-xs rounded-bl-xl tracking-wider">
            {isTrial ? '100% CORTESIA' : 'ACESSO 365 DIAS'}
          </div>

          <div className="flex flex-col md:flex-row md:items-center justify-between gap-8 border-b border-white/5 pb-8 mb-8">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-widest text-primary mb-1">
                {isTrial ? 'Período de Experiência' : 'Pagamento Único Anual'}
              </h3>
              <h4 className="text-3xl font-black italic text-white uppercase tracking-tight">
                {isTrial ? 'Operador Convidado' : 'Fundador Elite'}
              </h4>
            </div>
            <div className="text-left md:text-right">
              <div className="text-5xl font-black text-white tracking-tight">
                {isTrial ? (
                  <span>R$ 0<span className="text-lg text-neutral-400 font-normal">,00</span></span>
                ) : (
                  <span>R$ 120<span className="text-lg text-neutral-400 font-normal">,00</span></span>
                )}
              </div>
              <p className="text-primary text-xs font-bold mt-1">
                {isTrial ? 'Acesso sem cartão de crédito' : 'O equivalente a apenas R$ 10,00/mês'}
              </p>
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-4 mb-8">
            <ul className="space-y-4">
              <li className="flex items-center gap-2.5 text-neutral-200 text-sm font-medium">
                <CheckCircle2 className="w-4 h-4 text-primary shrink-0" /> +2.000 Questões Ativas e Comentadas
              </li>
              <li className="flex items-center gap-2.5 text-neutral-200 text-sm font-medium">
                <CheckCircle2 className="w-4 h-4 text-primary shrink-0" /> Simulados Táticos Cronometrados
              </li>
            </ul>
            <ul className="space-y-4">
              <li className="flex items-center gap-2.5 text-neutral-200 text-sm font-medium">
                <CheckCircle2 className="w-4 h-4 text-primary shrink-0" /> Análise de Desempenho Avançada
              </li>
              <li className="flex items-center gap-2.5 text-neutral-200 text-sm font-medium">
                <CheckCircle2 className="w-4 h-4 text-primary shrink-0" /> Filtros por Banca, Órgão e Disciplina
              </li>
            </ul>
          </div>

          <button
            type="button"
            onClick={() =>
              onSelectPlan({
                id: isTrial ? 'trial_3_days' : 'founder_elite_1y',
                title: isTrial ? 'Acesso Cortesia · 3 Dias' : 'Plano Fundador Elite (1 Ano)',
                price: isTrial ? 0.0 : 120.0,
                isTrial,
              })
            }
            className="w-full py-4 bg-primary text-neutral-950 font-black text-base rounded-2xl hover:bg-primary/90 transition-all transform hover:scale-[1.02] shadow-xl shadow-primary/20 flex items-center justify-center gap-2 cursor-pointer"
          >
            {isTrial ? 'ATIVAR MEU ACESSO DE 3 DIAS GRÁTIS' : 'GARANTIR MINHA VAGA DE FUNDADOR'}
          </button>

          <p className="text-center text-[10px] text-neutral-500 font-bold uppercase tracking-wider mt-4">
            {isTrial
              ? '⚡ Liberação imediata após o cadastro operacional'
              : '🔒 Pagamento Único de R$ 120,00 • Acesso por 365 Dias • Sem renovação automática'}
          </p>
        </div>
      </div>
    </section>
  );
};
