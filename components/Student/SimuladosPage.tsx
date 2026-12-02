import React from 'react';
import { FileText, Clock, Target, ChevronRight, Play, RotateCcw, CheckCircle2 } from 'lucide-react';
import { useStorage } from '../../store';
import type { SimuladoSession } from '../../types';

interface SimuladosPageProps {
  onSelectSimulado: (id: string, opts?: { forceRestart?: boolean }) => void;
  inProgressSessions?: SimuladoSession[];
  onAbandonSession?: (examId: string, sessionId?: string) => void;
}

export const SimuladosPage: React.FC<SimuladosPageProps> = ({
  onSelectSimulado,
  inProgressSessions = [],
  onAbandonSession,
}) => {
  const { db } = useStorage();

  const formatDuration = (totalMinutes: number) => {
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    if (hours === 0) return `${minutes} min`;
    return minutes > 0 ? `${hours}h ${minutes}min` : `${hours}h 00min`;
  };

  const formatRemaining = (totalSeconds: number | null) => {
    if (totalSeconds === null || totalSeconds === undefined) return null;
    const hrs = Math.floor(totalSeconds / 3600);
    const mins = Math.floor((totalSeconds % 3600) / 60);
    const secs = totalSeconds % 60;
    if (hrs > 0) {
      return `${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const totalInformaticaNoBanco = React.useMemo(() => {
    return db.questions.filter(q => {
      if (!q.discipline) return false;
      const d = q.discipline.toLowerCase();
      return d.includes('informática') || d.includes('informatica');
    }).length;
  }, [db.questions]);

  const totalQuestoesTeste = totalInformaticaNoBanco > 5 ? 5 : totalInformaticaNoBanco;
  const activeTesteSession = inProgressSessions.find(
    (s) => s.exam_id === 'simulado_teste_info' && s.status === 'in_progress'
  );
  const activeAnsweredCount = activeTesteSession
    ? Object.keys(activeTesteSession.answers || {}).length
    : 0;
  const activeTotalCount = activeTesteSession
    ? activeTesteSession.question_ids.length
    : totalQuestoesTeste;
  const activeRemainingText = activeTesteSession
    ? formatRemaining(activeTesteSession.remaining_seconds)
    : null;

  const handleRestartClick = (examId: string, sessionId?: string) => {
    if (confirm('Deseja reiniciar este simulado do zero? As respostas e o tempo da tentativa atual serão descartados.')) {
      if (onAbandonSession) {
        onAbandonSession(examId, sessionId);
      }
      onSelectSimulado(examId, { forceRestart: true });
    }
  };

  return (
    <div className="space-y-6 md:space-y-8 animate-in fade-in duration-500">
      {/* Header da Página */}
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-black italic uppercase tracking-tighter">
          Ambiente de <span className="text-primary">Simulados</span>
        </h1>
        <p className="reading-muted text-gray-500 dark:text-white/40 text-sm font-medium">
          Seu progresso, respostas e cronômetro são salvos automaticamente para você continuar exatamente de onde parou.
        </p>
      </div>

      {/* Banner de retomada rápida caso exista tentativa em andamento */}
      {activeTesteSession && (
        <div className="reading-card bg-primary/10 border-2 border-primary/40 rounded-2xl md:rounded-3xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <span className="text-primary text-[10px] font-black uppercase tracking-[0.2em]">
              Simulado em andamento detectado
            </span>
            <h2 className="text-base md:text-lg font-black uppercase tracking-tight text-gray-900 dark:text-white">
              {activeTesteSession.title} — Questão {Math.min(activeTesteSession.current_index + 1, activeTotalCount)} de {activeTotalCount}
            </h2>
            <p className="reading-muted text-xs text-gray-600 dark:text-white/60 font-semibold">
              {activeAnsweredCount} de {activeTotalCount} respondida(s)
              {activeRemainingText ? ` · ${activeRemainingText} restantes` : ''}
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => handleRestartClick('simulado_teste_info', activeTesteSession.id)}
              className="reading-badge px-4 py-3 rounded-xl border border-gray-300 dark:border-white/15 text-xs font-black uppercase tracking-wider flex items-center gap-1.5 hover:border-red-500/60 transition-all cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reiniciar
            </button>
            <button
              type="button"
              onClick={() => onSelectSimulado('simulado_teste_info')}
              className="px-5 py-3 bg-primary text-black rounded-xl font-black text-xs uppercase tracking-wider flex items-center gap-2 hover:brightness-105 transition-all cursor-pointer shadow-lg shadow-primary/20"
            >
              <Play className="w-3.5 h-3.5 fill-current" /> Continuar agora
            </button>
          </div>
        </div>
      )}

      {/* Grid de Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 md:gap-6">
        <div className="reading-card group relative bg-white dark:bg-black border border-gray-300 dark:border-white/10 rounded-2xl md:rounded-[32px] p-4 sm:p-6 hover:border-primary/50 transition-all shadow-sm overflow-hidden">
          <div className="absolute top-0 right-0 w-24 h-24 bg-primary/5 blur-3xl -z-10 group-hover:bg-primary/10 transition-colors" />

          {/* Cabeçalho do Card */}
          <div className="flex justify-between items-start mb-6 gap-2">
            <div className="reading-badge p-3 bg-gray-100 dark:bg-white/5 rounded-2xl text-primary transition-transform group-hover:scale-110">
              <FileText className="w-6 h-6" />
            </div>
            {activeTesteSession ? (
              <span className="reading-badge text-[10px] font-black px-3 py-1 rounded-full uppercase tracking-widest bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30">
                Em andamento · Q{Math.min(activeTesteSession.current_index + 1, activeTotalCount)}/{activeTotalCount}
              </span>
            ) : (
              <span className="reading-badge text-[10px] font-black px-3 py-1 rounded-full uppercase tracking-widest bg-emerald-500/10 text-emerald-600 dark:text-emerald-500">
                Ambiente de Teste
              </span>
            )}
          </div>

          {/* Informações do Simulado */}
          <div className="space-y-1 mb-6">
            <span className="text-primary text-[10px] font-black uppercase tracking-[0.2em]">
              PC-BA • TESTE OPERACIONAL
            </span>
            <h3 className="text-xl font-bold leading-tight group-hover:text-primary transition-colors">
              Simulado Geral: Informática
            </h3>
            <p className="reading-muted text-xs text-gray-500 dark:text-white/40 font-medium mt-1">
              Caderno focado com 5 questões reais de Informática, cronômetro persistente e retomada automática caso você saia da tela.
            </p>
          </div>

          {/* Estatísticas */}
          <div className="grid grid-cols-2 gap-4 py-4 border-y border-gray-200 dark:border-white/5 mb-6">
            <div className="flex items-center gap-2">
              {activeTesteSession ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
              ) : (
                <Target className="w-4 h-4 text-gray-400 shrink-0" />
              )}
              <span className="text-xs font-bold">
                {activeTesteSession
                  ? `${activeAnsweredCount}/${activeTotalCount} feitas`
                  : `${totalQuestoesTeste} Questões`}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-gray-400 shrink-0" />
              <span className="text-xs font-bold">
                {activeRemainingText ? `${activeRemainingText} rest.` : formatDuration(15)}
              </span>
            </div>
          </div>

          {/* Ações */}
          <div className="space-y-2.5">
            <button 
              type="button"
              onClick={() => onSelectSimulado('simulado_teste_info')}
              disabled={totalQuestoesTeste === 0 && !activeTesteSession}
              className="w-full py-4 bg-primary text-black hover:brightness-110 rounded-2xl font-black text-xs uppercase tracking-widest transition-all flex items-center justify-center gap-2 active:scale-95 disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
            >
              {activeTesteSession ? (
                <>Continuar Simulado <ChevronRight className="w-4 h-4" /></>
              ) : totalQuestoesTeste > 0 ? (
                <>Iniciar Teste de Prova <ChevronRight className="w-4 h-4" /></>
              ) : (
                'Nenhuma Questão Mapeada'
              )}
            </button>

            {activeTesteSession && (
              <button
                type="button"
                onClick={() => handleRestartClick('simulado_teste_info', activeTesteSession.id)}
                className="reading-badge w-full py-3 border border-gray-300 dark:border-white/10 rounded-xl font-black text-[10px] uppercase tracking-widest flex items-center justify-center gap-2 hover:border-red-500/50 transition-all cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Reiniciar Simulado do Zero
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};