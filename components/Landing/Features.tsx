import React from 'react';
import { Target, Trophy, BarChart3, Clock, Users, Star } from 'lucide-react';

const FeatureCard = ({ icon: Icon, title, description }: { icon: any; title: string; description: string }) => (
  <div className="glass-card p-8 hover:bg-white/10 transition-all group">
    <div className="w-14 h-14 bg-primary/10 rounded-2xl flex items-center justify-center mb-6 group-hover:scale-110 transition-transform">
      <Icon className="text-primary w-8 h-8" />
    </div>
    <h3 className="text-2xl font-bold mb-4 text-white">{title}</h3>
    <p className="text-neutral-400 leading-relaxed">{description}</p>
  </div>
);

export const Features: React.FC = () => (
  <section id="features" className="py-24 px-6 max-w-7xl mx-auto">
    <div className="text-center mb-16">
      <h2 className="text-4xl md:text-5xl font-black mb-4 uppercase italic text-white">
        Por que o Projeto Selva Questões?
      </h2>
      <p className="text-neutral-400 max-w-2xl mx-auto">
        Desenvolvemos ferramentas específicas para quem não tem tempo a perder e busca a farda.
      </p>
    </div>
    <div className="grid md:grid-cols-3 gap-8">
      <FeatureCard icon={Target} title="Simulados Inéditos" description="Questões criadas por especialistas com base no edital mais recente e tendências da banca." />
      <FeatureCard icon={Trophy} title="Ranking Nacional" description="Compare seu desempenho com milhares de outros candidatos e saiba exatamente onde você está." />
      <FeatureCard icon={BarChart3} title="Análise de Desempenho" description="Gráficos detalhados por matéria e assunto. Identifique seus pontos fracos em segundos." />
      <FeatureCard icon={Clock} title="Ambiente de Prova" description="Interface que simula o dia do concurso, com cronômetro e regras reais para treinar seu psicológico." />
      <FeatureCard icon={Users} title="Comunidade Ativa" description="Acesso a fóruns de discussão para tirar dúvidas sobre cada questão com outros alunos." />
      <FeatureCard icon={Star} title="Questões Comentadas" description="Não apenas o gabarito. Entenda o porquê de cada alternativa estar certa ou errada." />
    </div>
  </section>
);
