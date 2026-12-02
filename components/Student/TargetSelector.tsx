import React, { useState, useMemo } from 'react';
import { Shield, Target, ChevronRight, Zap, SlidersHorizontal, BookOpen, Crosshair, Hash, Play, Bookmark } from 'lucide-react';
import { Tags, Question } from '../../types';

interface TargetSelectorProps {
  tags: Tags;
  questions: Question[];
  savedScenarios?: any[]; 
  onSelect: (filters: any) => void;
}

// Chaves mapeadas com precisão para evitar quebra por acentuação ou caixa baixa
const DISCIPLINE_META: Record<string, { color: string; bg: string; border: string; emoji: string }> = {
  'Língua Portuguesa': { color: 'text-pink-600 dark:text-pink-400', bg: 'bg-pink-500/10', border: 'border-pink-500/30', emoji: '📝' },
  'Raciocínio Lógico': { color: 'text-indigo-600 dark:text-indigo-400', bg: 'bg-indigo-500/10', border: 'border-indigo-500/30', emoji: '🧩' },
  'Informática': { color: 'text-cyan-600 dark:text-cyan-400', bg: 'bg-cyan-500/10', border: 'border-cyan-500/30', emoji: '💻' },
  'Informatica': { color: 'text-cyan-600 dark:text-cyan-400', bg: 'bg-cyan-500/10', border: 'border-cyan-500/30', emoji: '💻' }, // Fallback sem acento
  'Atualidades': { color: 'text-orange-600 dark:text-orange-400', bg: 'bg-orange-500/10', border: 'border-orange-500/30', emoji: '🌎' },
  'Direito Constitucional': { color: 'text-blue-600 dark:text-blue-400', bg: 'bg-blue-500/10', border: 'border-blue-500/30', emoji: '📜' },
  'Direito Administrativo': { color: 'text-purple-600 dark:text-purple-400', bg: 'bg-purple-500/10', border: 'border-purple-500/30', emoji: '🏛️' },
  'Direito Penal': { color: 'text-red-600 dark:text-red-400', bg: 'bg-red-500/10', border: 'border-red-500/30', emoji: '⚖️' },
  'Direito Processual Penal': { color: 'text-rose-600 dark:text-rose-400', bg: 'bg-rose-500/10', border: 'border-rose-500/30', emoji: '🔍' },
  'Legislação Penal Especial': { color: 'text-amber-600 dark:text-amber-400', bg: 'bg-amber-500/10', border: 'border-amber-500/30', emoji: '📋' },
  'Promoção da Igualdade Racial e de Gênero': { color: 'text-teal-600 dark:text-teal-400', bg: 'bg-teal-500/10', border: 'border-teal-500/30', emoji: '🤝' },
  'Medicina Legal': { color: 'text-emerald-600 dark:text-emerald-400', bg: 'bg-emerald-500/10', border: 'border-emerald-500/30', emoji: '🔬' },
  'Contabilidade Geral': { color: 'text-lime-600 dark:text-lime-400', bg: 'bg-lime-500/10', border: 'border-lime-500/30', emoji: '📊' },
};
const DEFAULT_META = { color: 'text-gray-600 dark:text-gray-400', bg: 'bg-gray-500/10', border: 'border-gray-500/30', emoji: '📚' };

const CAREER_LABEL: Record<string, { label: string; desc: string }> = {
  'Investigador': { label: 'Investigador de Polícia', desc: 'Contabilidade Geral + Mat. Financeira' },
  'Escrivão': { label: 'Escrivão de Polícia', desc: 'Arquivologia + Estatística' },
  'Delegado': { label: 'Delegado de Polícia', desc: 'Carreira Jurídica PC-BA' },
  'Perito': { label: 'Perito Criminal', desc: 'Medicina Legal + Conhecimentos Técnicos' },
};

export const TargetSelector: React.FC<TargetSelectorProps> = ({ tags, questions, onSelect, savedScenarios = [] }) => {
  const [mode, setMode] = useState<'home' | 'career' | 'discipline'>('home');
  const [selectedDiscipline, setSelectedDiscipline] = useState<string>('');

  // ── MAPEAMENTO PREVENTIVO: Agrupa as disciplinas tratando espaçamentos extras da planilha ──
  const disciplineCount = useMemo(() => {
    const map: Record<string, number> = {};
    questions.forEach(q => { 
      if (q.discipline) {
        // Remove espaços extras invisíveis nas pontas da string do CSV
        const cleanedDiscipline = q.discipline.trim(); 
        map[cleanedDiscipline] = (map[cleanedDiscipline] || 0) + 1; 
      } 
    });
    return map;
  }, [questions]);

  const careerCount = useMemo(() => {
    const map: Record<string, number> = {};
    questions.forEach(q => { 
      if (q.contestClass) {
        const cleanedClass = q.contestClass.trim();
        map[cleanedClass] = (map[cleanedClass] || 0) + 1; 
      } 
    });
    return map;
  }, [questions]);

  const availableDisciplines = useMemo(() => {
    const rawKeys = Object.keys(disciplineCount);
    const fromTags = (tags.disciplines || []).map(d => d.trim()).filter(d => (disciplineCount[d] || 0) > 0);
    const fromBank = rawKeys.filter(d => !(tags.disciplines || []).map(t => t.trim()).includes(d));
    return [...new Set([...fromTags, ...fromBank])].filter(Boolean);
  }, [tags.disciplines, disciplineCount]);

  const careerOptions = useMemo(() => {
    const classes = [...new Set(questions.map(q => q.contestClass?.trim()).filter(Boolean))] as string[];
    return classes
      .map(id => ({ 
        id, 
        label: CAREER_LABEL[id]?.label ?? id, 
        desc: CAREER_LABEL[id]?.desc ?? 'Questões PC-BA', 
        count: careerCount[id] || 0 
      }))
      // Remove o bloco 'Operacional' da renderização visual
      .filter(c => c.count > 0 && c.id !== 'Operacional'); 
  }, [questions, careerCount]);

  const availableTopics = useMemo(() => {
    if (!selectedDiscipline) return [];
    const fromTags = (tags.topics?.[selectedDiscipline]) || [];
    const fromBank = [...new Set(questions.filter(q => q.discipline?.trim() === selectedDiscipline && q.topic).map(q => q.topic!.trim()))];
    return [...new Set([...fromTags, ...fromBank])];
  }, [selectedDiscipline, tags.topics, questions]);

  const totalQs = questions.length;

  // ── HOME ──
  if (mode === 'home') {
    return (
      <div className="max-w-5xl mx-auto py-2 md:py-4 animate-in fade-in zoom-in-95 duration-500">
        <div className="text-center mb-7 md:mb-10">
          <div className="reading-badge inline-flex items-center gap-3 px-4 md:px-5 py-2 md:py-2.5 bg-primary/10 border border-primary/20 rounded-full mb-4 md:mb-5">
            <Shield className="w-4 h-4 text-primary" />
            <span className="text-[10px] font-black uppercase tracking-[0.25em] md:tracking-[0.4em] text-primary">Polícia Civil da Bahia · 2026</span>
          </div>
          <h1 className="text-3xl md:text-5xl font-black uppercase tracking-tighter italic text-gray-900 dark:text-white leading-none mb-3">
            Como quer treinar?
          </h1>
          <p className="reading-muted text-gray-500 dark:text-white/30 font-bold uppercase tracking-[0.2em] md:tracking-[0.3em] text-[11px]">
            {totalQs} questões disponíveis
          </p>
        </div>

        {/* ── MISSÕES RECENTES ── */}
        {savedScenarios.length > 0 && (
          <div className="mb-8 md:mb-10 animate-in slide-in-from-top-4 duration-700">
            <h4 className="reading-muted text-[10px] font-black uppercase text-gray-500 dark:text-white/20 mb-4 px-2 flex items-center gap-3 tracking-[0.2em]">
              <Bookmark className="w-3 h-3 text-primary" /> Missões Recentes
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 md:gap-4">
              {savedScenarios.map((s: any) => (
                <button
                  key={s.id}
                  onClick={() => onSelect({
                    ...s.filters,
                    scenarioId: s.id,
                    scenarioTitle: s.title,
                    answeredQuestionIds: s.answered_question_ids,
                  })}
                  className="reading-card group p-4 md:p-5 bg-white dark:bg-white/[0.02] border border-gray-300 dark:border-white/5 rounded-2xl md:rounded-[2rem] hover:border-primary/40 transition-all text-left cursor-pointer"
                >
                  <div className="flex items-center justify-between mb-3">
                    <div className="reading-badge p-2 bg-primary/10 rounded-xl group-hover:bg-primary group-hover:text-black transition-all">
                      <Play className="w-4 h-4 fill-current" />
                    </div>
                    <span className="reading-muted text-[8px] font-black uppercase text-gray-500 dark:text-white/20">{s.filters?.limit || '20'} Qs</span>
                  </div>
                  <h5 className="text-sm font-black uppercase italic text-gray-900 dark:text-white truncate">{s.title}</h5>
                  <p className="reading-muted text-[8px] font-bold uppercase text-gray-500 dark:text-white/20 mt-1 truncate">
                    {s.filters?.disciplines?.join(' · ') || 'Filtros Gerais'}
                  </p>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 md:gap-5 mb-5">
          <button onClick={() => setMode('discipline')} className="reading-card group p-5 md:p-7 bg-white dark:bg-white/[0.03] border-2 border-gray-300 dark:border-white/10 rounded-2xl md:rounded-[2.5rem] hover:border-primary transition-all text-left flex flex-col gap-3 md:gap-4 cursor-pointer">
            <div className="reading-badge p-3.5 md:p-4 bg-primary/10 rounded-2xl w-fit group-hover:scale-110 transition-transform"><BookOpen className="w-6 h-6 md:w-7 md:h-7 text-primary" /></div>
            <div>
              <h3 className="text-xl font-black uppercase italic text-gray-900 dark:text-white group-hover:text-primary transition-colors">Por Disciplina</h3>
              <p className="reading-muted text-[10px] font-bold uppercase tracking-widest text-gray-500 dark:text-white/30 mt-2 leading-relaxed">Penal, Processo Penal, Constitucional e mais</p>
            </div>
          </button>

          <button onClick={() => setMode('career')} className="reading-card group p-5 md:p-7 bg-white dark:bg-white/[0.03] border-2 border-gray-300 dark:border-white/10 rounded-2xl md:rounded-[2.5rem] hover:border-blue-500 transition-all text-left flex flex-col gap-3 md:gap-4 cursor-pointer">
            <div className="reading-badge p-3.5 md:p-4 bg-blue-500/10 rounded-2xl w-fit group-hover:scale-110 transition-transform"><Target className="w-6 h-6 md:w-7 md:h-7 text-blue-500" /></div>
            <div>
              <h3 className="text-xl font-black uppercase italic text-gray-900 dark:text-white group-hover:text-blue-500 transition-colors">Por Carreira</h3>
              <p className="reading-muted text-[10px] font-bold uppercase tracking-widest text-gray-500 dark:text-white/30 mt-2 leading-relaxed">Investigador, Escrivão, Delegado ou Perito</p>
            </div>
          </button>

          <button onClick={() => onSelect({ isCustom: true })} className="reading-card group p-5 md:p-7 bg-white dark:bg-white/[0.03] border-2 border-gray-300 dark:border-white/10 rounded-2xl md:rounded-[2.5rem] hover:border-cyan-500 transition-all text-left flex flex-col gap-3 md:gap-4 cursor-pointer">
            <div className="reading-badge p-3.5 md:p-4 bg-cyan-500/10 rounded-2xl w-fit group-hover:scale-110 transition-transform"><SlidersHorizontal className="w-6 h-6 md:w-7 md:h-7 text-cyan-500" /></div>
            <div>
              <h3 className="text-xl font-black uppercase italic text-gray-900 dark:text-white group-hover:text-cyan-500 transition-colors">Filtro Avançado</h3>
              <p className="reading-muted text-[10px] font-bold uppercase tracking-widest text-gray-500 dark:text-white/30 mt-2 leading-relaxed">Banca, ano, dificuldade e combinações</p>
            </div>
          </button>
        </div>

        <button onClick={() => onSelect({})} className="reading-card w-full group flex items-center justify-between px-5 md:px-7 py-4 border-2 border-dashed border-gray-300 dark:border-white/10 rounded-2xl md:rounded-3xl hover:border-primary/40 transition-all cursor-pointer">
          <div className="flex items-center gap-3 md:gap-4">
            <Zap className="w-5 h-5 text-gray-400 group-hover:text-primary transition-colors shrink-0" />
            <span className="text-[11px] font-black uppercase tracking-widest text-gray-500 dark:text-white/30 group-hover:text-gray-800 dark:group-hover:text-white transition-colors text-left">
              Treino Completo — todas as {totalQs} questões
            </span>
          </div>
          <ChevronRight className="w-4 h-4 text-gray-400 group-hover:text-primary transition-colors shrink-0" />
        </button>
      </div>
    );
  }

  // ── POR DISCIPLINA ──
  if (mode === 'discipline') {
    return (
      <div className="max-w-5xl mx-auto py-2 md:py-4 animate-in fade-in duration-400">
        <div className="flex items-center gap-3 md:gap-4 mb-6 md:mb-8">
          <button onClick={() => { setMode('home'); setSelectedDiscipline(''); }} className="reading-card px-4 md:px-5 py-2.5 bg-gray-200 dark:bg-white/5 border border-gray-300 dark:border-white/10 rounded-2xl text-[10px] font-black uppercase text-gray-700 dark:text-white/60 hover:text-primary transition-all cursor-pointer">← Voltar</button>
          <h2 className="text-xl md:text-2xl font-black uppercase italic text-gray-900 dark:text-white">{selectedDiscipline || 'Escolha a Disciplina'}</h2>
        </div>

        {!selectedDiscipline ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 md:gap-4">
            {availableDisciplines.map(disc => {
              const meta = DISCIPLINE_META[disc] || DEFAULT_META;
              return (
                <button
                  key={disc}
                  onClick={() => setSelectedDiscipline(disc)}
                  className={`reading-card group p-4 md:p-6 bg-white dark:bg-white/[0.03] border-2 ${meta.border} rounded-2xl md:rounded-3xl hover:shadow-xl transition-all text-left flex flex-col gap-3 cursor-pointer`}
                >
                  <div className="flex items-start justify-between">
                    <span className="text-3xl">{meta.emoji}</span>
                    <span className={`reading-badge text-[9px] font-black uppercase tracking-widest px-2.5 py-1 rounded-full ${meta.bg} ${meta.color}`}>{disciplineCount[disc] || 0} questões</span>
                  </div>
                  <h4 className="text-sm font-black uppercase italic tracking-tight text-gray-900 dark:text-white leading-snug">{disc}</h4>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="animate-in fade-in duration-300 space-y-4">
            <button onClick={() => onSelect({ discipline: selectedDiscipline })} className="w-full flex items-center justify-between px-5 md:px-7 py-4 md:py-5 bg-primary text-black rounded-2xl md:rounded-3xl font-black uppercase text-[11px] tracking-widest hover:brightness-105 transition-all cursor-pointer">
              <div className="flex items-center gap-3"><Zap className="w-5 h-5 fill-current" /> Toda a disciplina</div>
              <Play className="w-5 h-5 fill-current" />
            </button>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {availableTopics.map(topic => (
                <button key={topic} onClick={() => onSelect({ discipline: selectedDiscipline, topic })} className="reading-card flex items-center justify-between p-4 bg-white dark:bg-white/[0.03] border-2 border-gray-200 dark:border-white/10 rounded-2xl hover:border-primary transition-all cursor-pointer text-left">
                  <span className="text-sm font-bold text-gray-800 dark:text-white/80">{topic}</span>
                  <ChevronRight className="w-4 h-4 text-gray-400 shrink-0" />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  // ── POR CARREIRA ──
  if (mode === 'career') {
    return (
      <div className="max-w-5xl mx-auto py-2 md:py-4 animate-in fade-in duration-400">
        <button onClick={() => setMode('home')} className="reading-card px-4 md:px-5 py-2.5 bg-gray-200 dark:bg-white/5 border border-gray-300 dark:border-white/10 rounded-2xl text-[10px] font-black uppercase text-gray-700 dark:text-white/60 mb-6 md:mb-8 cursor-pointer">← Voltar</button>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 md:gap-5">
          {careerOptions.map(career => (
            <button key={career.id} onClick={() => onSelect({ contestClass: career.id })} className="reading-card group p-5 md:p-7 bg-white dark:bg-white/[0.03] border-2 border-gray-300 dark:border-white/10 rounded-2xl md:rounded-[2.5rem] hover:border-primary transition-all text-left flex flex-col gap-3 md:gap-4 cursor-pointer">
              <div className="reading-badge p-3 bg-primary/10 rounded-2xl w-fit group-hover:scale-110 transition-transform"><Crosshair className="w-6 h-6 text-primary" /></div>
              <h3 className="text-base font-black uppercase italic text-gray-900 dark:text-white">{career.label}</h3>
              <p className="reading-muted text-[9px] font-bold uppercase text-gray-500 dark:text-white/30">{career.desc}</p>
            </button>
          ))}
        </div>
      </div>
    );
  }

  return null;
};