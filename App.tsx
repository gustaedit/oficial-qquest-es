import React, { useState, useEffect, useMemo } from 'react';
import { Layout } from './components/Layout';
import { useStorage } from './store';
import { Auth } from './components/Admin/Auth';
import { ForgotPassword } from './components/Admin/ForgotPassword';
import { ResetPassword } from './components/Admin/ResetPassword';
import { LandingPage } from './components/Landing/LandingPage';
import { LegalPages } from './components/Legal/LegalPages';
import { CookieBanner } from './components/Legal/CookieBanner';
import { PaymentGate } from './components/Student/PaymentGate';
import { QuestionViewer } from './components/Student/QuestionViewer';
import { Dashboard as StudentDashboard } from './components/Student/Dashboard';
import { TargetSelector } from './components/Student/TargetSelector';
import { CustomTraining } from './components/Student/CustomTraining';
import { UserProfile } from './components/Student/UserProfile';
import { SimuladosPage } from './components/Student/SimuladosPage';
import { supabase } from './lib/supabase';
import { UserAttempt, Question } from './types';
import { Loader2, History, Clock, Target, Award, BarChart3, ChevronLeft } from 'lucide-react';

const shuffleArray = (array: any[]) => {
  const newArray = [...array];
  for (let i = newArray.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [newArray[i], newArray[j]] = [newArray[j], newArray[i]];
  }
  return newArray;
};

type PublicView = 'landing' | 'login' | 'forgot-password' | 'reset-password' | 'privacy' | 'terms';

function resolvePathView(pathname: string): PublicView {
  if (pathname === '/login') return 'login';
  if (pathname === '/esqueci-senha') return 'forgot-password';
  if (pathname === '/redefinir-senha') return 'reset-password';
  if (pathname === '/privacidade') return 'privacy';
  if (pathname === '/termos') return 'terms';
  return 'landing';
}

const VIEW_PATHS: Record<PublicView, string> = {
  landing: '/',
  login: '/login',
  'forgot-password': '/esqueci-senha',
  'reset-password': '/redefinir-senha',
  privacy: '/privacidade',
  terms: '/termos',
};

const App: React.FC = () => {
  const [session, setSession] = useState<any>(null);
  const [isPaid, setIsPaid] = useState<boolean>(false);
  const [accessInfo, setAccessInfo] = useState<{
    planType: string;
    expiresAt: string | null;
    trialExpiresAt: string | null;
    isPaid: boolean;
  } | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [publicView, setPublicView] = useState<PublicView>(() =>
    resolvePathView(window.location.pathname)
  );

  const navigatePublic = (view: PublicView) => {
    setPublicView(view);
    const targetPath = VIEW_PATHS[view] || '/';
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', `${targetPath}${window.location.search}`);
    }
  };

  useEffect(() => {
    const onPopState = () => {
      setPublicView(resolvePathView(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const { db, loading, connectionStatus, addAttempt } = useStorage(Boolean(session?.user && isPaid));

  const [currentPage, setCurrentPage] = useState<string>('free-study');
  const [activePackageId, setActivePackageId] = useState<string | null>(null);
  const [selectedFilters, setSelectedFilters] = useState<any>(null);
  const [showCustomConfig, setShowCustomConfig] = useState(false);
  const [savedScenarios, setSavedScenarios] = useState<any[]>([]);
  
  const [currentSimuladoAnswers, setCurrentSimuladoAnswers] = useState<UserAttempt[]>([]);
  const [simuladoResult, setSimuladoResult] = useState<any | null>(null);
  const [simuladoStartTime, setSimuladoStartTime] = useState<number>(0);

  const userAttempts = useMemo(() => {
    const currentUserId = session?.user?.id;
    if (!currentUserId) return [];
    return db.attempts.filter((a: UserAttempt) => 
      a.userId === currentUserId || (a as any).user_id === currentUserId
    );
  }, [db.attempts, session?.user?.id]);

  // ── VALIDAÇÃO SEGURA NO SERVIDOR (getUser + /api/me/access) ──────────────
  const checkPaymentStatus = async (user: any, activeSession?: any) => {
    try {
      const currentSession = activeSession ?? (await supabase.auth.getSession()).data.session;
      const token = currentSession?.access_token;

      if (token && token !== 'mock-token') {
        const res = await fetch('/api/me/access', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.status === 401) {
          await supabase.auth.signOut();
          setSession(null);
          setIsPaid(false);
          setAccessInfo(null);
          navigatePublic('login');
          return;
        }
        if (res.ok) {
          const info = await res.json();
          setAccessInfo({
            planType: info.planType ?? 'free',
            expiresAt: info.expiresAt ?? null,
            trialExpiresAt: info.trialExpiresAt ?? null,
            isPaid: Boolean(info.isPaid),
          });
          setIsPaid(Boolean(info.hasAccess));
          return;
        }
      }

      const { data, error } = await supabase
        .from('profiles')
        .select('is_paid, expires_at, trial_expires_at, plan_type')
        .eq('id', user.id)
        .maybeSingle();

      if (error || !data) {
        setIsPaid(false);
        setAccessInfo(null);
        return;
      }

      const now = Date.now();
      const hasPaidAccess =
        data.is_paid === true &&
        !!data.expires_at &&
        now < new Date(data.expires_at).getTime();
      const hasTrialAccess =
        !!data.trial_expires_at &&
        now < new Date(data.trial_expires_at).getTime();

      setAccessInfo({
        planType: data.plan_type ?? 'free',
        expiresAt: data.expires_at ?? null,
        trialExpiresAt: data.trial_expires_at ?? null,
        isPaid: hasPaidAccess,
      });
      setIsPaid(hasPaidAccess || hasTrialAccess);
    } catch (err: any) {
      console.error('[Auth] Exceção em checkPaymentStatus:', err?.message || err);
      setAccessInfo(null);
      setIsPaid(false);
    }
  };

  useEffect(() => {
    let isMounted = true;

    const verifyInitialSession = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!isMounted) return;

      if (session?.user) {
        const { data: { user: verifiedUser }, error: userError } = await supabase.auth.getUser();
        if (!isMounted) return;
        if (userError || !verifiedUser) {
          await supabase.auth.signOut();
          setSession(null);
          setIsPaid(false);
          setAccessInfo(null);
          navigatePublic('login');
        } else {
          setSession(session);
          await checkPaymentStatus(verifiedUser, session);
        }
      } else {
        setSession(null);
        setIsPaid(false);
        setAccessInfo(null);
      }
      if (isMounted) setAuthLoading(false);
    };

    verifyInitialSession();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event: string, nextSession: any) => {
      if (event === 'PASSWORD_RECOVERY') {
        navigatePublic('reset-password');
      }
      setSession(nextSession);
      if (nextSession?.user) {
        checkPaymentStatus(nextSession.user, nextSession);
      } else {
        setIsPaid(false);
        setAccessInfo(null);
      }
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (activePackageId) {
      setSimuladoStartTime(Date.now());
      setSimuladoResult(null);
      setCurrentSimuladoAnswers([]);
    }
  }, [activePackageId]);

  useEffect(() => {
    if (!session?.user?.id || !isPaid) return;
    const fetchScenarios = async () => {
      const token = session?.access_token;
      if (!token || token === 'mock-token') return;
      try {
        const res = await fetch('/api/scenarios?limit=3', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const payload = await res.json();
          if (Array.isArray(payload.scenarios)) setSavedScenarios(payload.scenarios);
        }
      } catch {
        // ignore transient error
      }
    };
    fetchScenarios();
  }, [session, isPaid, currentPage, showCustomConfig]);

  const displayedQuestions = useMemo(() => {
    if (activePackageId === 'simulado_teste_info') {
      const infoQuestions = db.questions.filter((q: Question) => {
        if (!q.discipline) return false;
        const disciplineName = q.discipline.toLowerCase();
        return disciplineName.includes('informática') || disciplineName.includes('informatica');
      });
      return shuffleArray(infoQuestions).slice(0, 5);
    }

    if (selectedFilters !== null) {
      let filtered = [...db.questions];

      if (selectedFilters.discipline && selectedFilters.discipline.trim() !== '') {
        const targetDisc = selectedFilters.discipline.trim().toLowerCase();
        filtered = filtered.filter((q: Question) => q.discipline?.trim().toLowerCase() === targetDisc);
      }

      if (selectedFilters.disciplines && Array.isArray(selectedFilters.disciplines) && selectedFilters.disciplines.length > 0) {
        const cleanedSelected = selectedFilters.disciplines.map((d: string) => d.trim().toLowerCase());
        filtered = filtered.filter((q: Question) => {
          if (!q.discipline) return false;
          return cleanedSelected.includes(q.discipline.trim().toLowerCase());
        });
      }

      if (selectedFilters.topics && Array.isArray(selectedFilters.topics) && selectedFilters.topics.length > 0) {
        const cleanedTopics = selectedFilters.topics.map((t: string) => t.trim().toLowerCase());
        filtered = filtered.filter((q: Question) => {
          if (!q.topic) return false;
          return cleanedTopics.includes(q.topic.trim().toLowerCase());
        });
      }
      if (selectedFilters.topic && selectedFilters.topic.trim() !== '') {
        const targetTopic = selectedFilters.topic.trim().toLowerCase();
        filtered = filtered.filter((q: Question) => q.topic?.trim().toLowerCase() === targetTopic);
      }

      if (selectedFilters.contestClass && selectedFilters.contestClass.trim() !== '') {
        const targetClass = selectedFilters.contestClass.trim().toLowerCase();
        filtered = filtered.filter((q: Question) => q.contestClass?.trim().toLowerCase() === targetClass);
      }

      if (selectedFilters.board && selectedFilters.board.trim() !== '') {
        const targetBoard = selectedFilters.board.trim().toLowerCase();
        filtered = filtered.filter((q: Question) => q.board?.trim().toLowerCase() === targetBoard);
      }

      if (selectedFilters.year && String(selectedFilters.year).trim() !== '') {
        const targetYear = String(selectedFilters.year).trim();
        filtered = filtered.filter((q: Question) => String(q.year).trim() === targetYear);
      }

      if (selectedFilters.difficulty && selectedFilters.difficulty.trim() !== '') {
        const targetDiff = selectedFilters.difficulty.trim().toLowerCase();
        filtered = filtered.filter((q: Question) => q.difficulty?.trim().toLowerCase() === targetDiff);
      }

      if (selectedFilters.institution && selectedFilters.institution.trim() !== '') {
        const targetInst = selectedFilters.institution.trim().toLowerCase();
        filtered = filtered.filter((q: Question) => q.institution?.trim().toLowerCase() === targetInst);
      }

      if ((selectedFilters.hideAnswered || selectedFilters.answeredQuestionIds) && selectedFilters.answeredQuestionIds?.length > 0) {
        const answeredIds = selectedFilters.answeredQuestionIds.map((id: any) => String(id));
        filtered = filtered.filter((q: Question) => !answeredIds.includes(String(q.id)));
      }

      const shuffled = shuffleArray(filtered);
      const limit = parseInt(selectedFilters.limit);
      return isNaN(limit) ? shuffled : shuffled.slice(0, limit);
    }

    return shuffleArray(db.questions).slice(0, 20);
  }, [db.questions, selectedFilters, activePackageId]);

  const handleCalculateResult = () => {
    const endTime = Date.now();
    const timeSpentMs = endTime - simuladoStartTime;
    const total = displayedQuestions.length;
    const correct = currentSimuladoAnswers.filter(a => a.isCorrect).length;
    const rate = total > 0 ? (correct / total) * 100 : 0;

    const disciplineMap: Record<string, { correct: number; total: number }> = {};
    displayedQuestions.forEach(q => {
      if (!disciplineMap[q.discipline]) disciplineMap[q.discipline] = { correct: 0, total: 0 };
      disciplineMap[q.discipline].total++;
    });

    currentSimuladoAnswers.forEach(a => {
      if (disciplineMap[a.discipline]) {
        if (a.isCorrect) disciplineMap[a.discipline].correct++;
      }
    });

    const disciplineStats = Object.entries(disciplineMap).map(([name, data]) => ({
      name,
      correct: data.correct,
      total: data.total,
      rate: Math.round((data.correct / data.total) * 100)
    }));

    const totalSeconds = Math.floor(timeSpentMs / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const remainingSeconds = totalSeconds % 60;
    
    const timeString = hours > 0 ? `${hours}h ${minutes}m ${remainingSeconds}s` : `${minutes}m ${remainingSeconds}s`;

    setSimuladoResult({ total, correct, rate: rate.toFixed(1), timeString, disciplineStats });
  };

  const resetMission = (newPage: string) => {
    setCurrentPage(newPage);
    setSelectedFilters(null);
    setActivePackageId(null);
    setShowCustomConfig(false);
    setSimuladoResult(null);
    setCurrentSimuladoAnswers([]);
  };

  const renderStudent = () => {
    if (currentPage === 'performance') return <StudentDashboard attempts={userAttempts} />;
    if (currentPage === 'profile') return <UserProfile accessInfo={accessInfo} />;

    if (currentPage === 'free-study') {
      if (!selectedFilters && !showCustomConfig) {
        return (
          <TargetSelector
            tags={db.tags}
            questions={db.questions}
            savedScenarios={savedScenarios} 
            onSelect={(f: any) => f.isCustom ? setShowCustomConfig(true) : setSelectedFilters(f)}
          />
        );
      }
      if (showCustomConfig && !selectedFilters) {
        return (
          <CustomTraining
            tags={db.tags}
            questions={db.questions}
            userId={session?.user?.id} 
            answeredQuestionIds={userAttempts.map(a => String(a.questionId))} 
            onStart={(f: any) => setSelectedFilters(f)}
            onCancel={() => setShowCustomConfig(false)}
          />
        );
      }
      return (
        <div className="space-y-8">
          <div className="flex justify-between items-center bg-white/50 dark:bg-white/[0.02] p-4 rounded-3xl border border-gray-300 dark:border-white/10">
            <button onClick={() => { setSelectedFilters(null); setShowCustomConfig(false); }} className="px-6 py-2 bg-gray-200 dark:bg-white/5 rounded-xl text-[10px] font-black uppercase transition-all">← Mudar Missão</button>
            <div className="px-6 py-2 text-primary text-[10px] font-black uppercase flex items-center gap-2"><History className="w-4 h-4" /> Operação Ativa</div>
          </div>
          <QuestionViewer questions={displayedQuestions} onAnswer={addAttempt} />
        </div>
      );
    }

    if (currentPage === 'my-packages') {
      if (simuladoResult) {
        return (
          <div className="max-w-4xl mx-auto space-y-8 animate-in fade-in zoom-in-95 duration-500 py-4">
            <div className="text-center space-y-3">
              <div className="inline-flex p-4 bg-primary/10 text-primary border border-primary/20 rounded-[2rem] shadow-xl shadow-primary/5">
                <Award className="w-12 h-12" />
              </div>
              <h1 className="text-4xl font-black uppercase tracking-tighter italic text-white leading-none">Relatório Operacional</h1>
              <p className="text-[10px] font-black uppercase tracking-[0.3em] text-white/40">Desempenho consolidado do simulado</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="bg-white/[0.02] border border-white/10 p-6 rounded-[2rem] flex flex-col justify-between group hover:border-primary/50 transition-all">
                <span className="text-[10px] font-black uppercase tracking-widest text-white/40 flex items-center gap-2"><Target className="w-4 h-4 text-primary" /> Índice de Acertos</span>
                <p className="text-4xl font-black italic text-primary tracking-tighter mt-4">{simuladoResult.correct} <span className="text-sm font-normal text-white/30">de {simuladoResult.total} Qs</span></p>
              </div>
              <div className="bg-white/[0.02] border border-white/10 p-6 rounded-[2rem] flex flex-col justify-between group hover:border-cyan-400 transition-all">
                <span className="text-[10px] font-black uppercase tracking-widest text-white/40 flex items-center gap-2"><BarChart3 className="w-4 h-4 text-cyan-400" /> Precisão Geral</span>
                <p className="text-4xl font-black italic text-cyan-400 tracking-tighter mt-4">{simuladoResult.rate}%</p>
              </div>
              <div className="bg-white/[0.02] border border-white/10 p-6 rounded-[2rem] flex flex-col justify-between group hover:border-amber-400 transition-all">
                <span className="text-[10px] font-black uppercase tracking-widest text-white/40 flex items-center gap-2"><Clock className="w-4 h-4 text-amber-400" /> Tempo Decorrido</span>
                <p className="text-2xl font-black italic text-amber-400 tracking-tight mt-6">{simuladoResult.timeString}</p>
              </div>
            </div>

            <div className="bg-white/[0.02] border border-white/10 p-8 rounded-[2.5rem]">
              <h3 className="text-white font-black uppercase italic tracking-tighter text-lg mb-6 flex items-center gap-2">
                <BarChart3 className="w-5 h-5 text-primary" /> Domínio por Área Temática
              </h3>
              <div className="space-y-6">
                {simuladoResult.disciplineStats.map((d: any) => (
                  <div key={d.name} className="space-y-2">
                    <div className="flex justify-between text-[11px] font-black uppercase tracking-wider">
                      <span className="text-white/70">{d.name}</span>
                      <span className={d.rate >= 70 ? "text-primary" : "text-red-500"}>
                        {d.correct}/{d.total} ({d.rate}%)
                      </span>
                    </div>
                    <div className="h-2 w-full bg-white/5 rounded-full overflow-hidden">
                      <div className={`h-full transition-all duration-1000 ${d.rate >= 70 ? 'bg-primary' : 'bg-red-500'}`} style={{ width: `${d.rate}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <button onClick={() => resetMission('my-packages')} className="w-full py-5 bg-white/5 border border-white/10 hover:bg-primary hover:text-black text-white rounded-2xl font-black text-xs uppercase tracking-widest transition-all flex items-center justify-center gap-2">
              <ChevronLeft className="w-4 h-4" /> Voltar aos Simulados
            </button>
          </div>
        );
      }

      if (activePackageId === 'simulado_teste_info') {
        return (
          <div className="space-y-6">
            <SimuladoHUD durationMinutes={15} title="Simulado Teste: Informática" onTimeOut={handleCalculateResult} onCancel={() => setActivePackageId(null)} />
            <QuestionViewer 
              questions={displayedQuestions} 
              onAnswer={(attempt) => {
                addAttempt(attempt); 
                setCurrentSimuladoAnswers(prev => [...prev, attempt]); 
              }} 
              onFinishSimulado={handleCalculateResult}
            />
          </div>
        );
      }
      return <SimuladosPage onSelectSimulado={(id: string) => setActivePackageId(id)} />;
    }
    return null;
  };

  if (authLoading || loading) return (
    <div className="h-screen bg-black flex flex-col items-center justify-center gap-6">
      <Loader2 className="w-12 h-12 text-primary animate-spin" />
      <p className="text-primary font-black uppercase tracking-widest">Sincronizando Base...</p>
    </div>
  );

  if (publicView === 'privacy' || publicView === 'terms') {
    return (
      <>
        <LegalPages
          page={publicView}
          onBack={() => navigatePublic('landing')}
          onNavigate={(p) => navigatePublic(p)}
        />
        <CookieBanner onOpenPrivacy={() => navigatePublic('privacy')} />
      </>
    );
  }

  if (publicView === 'reset-password') {
    return (
      <>
        <ResetPassword
          onComplete={() => {
            navigatePublic(session ? 'landing' : 'login');
          }}
        />
        <CookieBanner onOpenPrivacy={() => navigatePublic('privacy')} />
      </>
    );
  }

  if (!session) {
    if (publicView === 'forgot-password') {
      return (
        <>
          <ForgotPassword onBackToLogin={() => navigatePublic('login')} />
          <CookieBanner onOpenPrivacy={() => navigatePublic('privacy')} />
        </>
      );
    }

    if (publicView === 'login') {
      return (
        <>
          <Auth
            onLoginSuccess={() => {}}
            onGoToLanding={() => navigatePublic('landing')}
            onForgotPassword={() => navigatePublic('forgot-password')}
          />
          <CookieBanner onOpenPrivacy={() => navigatePublic('privacy')} />
        </>
      );
    }

    return (
      <>
        <LandingPage
          onGoToLogin={() => navigatePublic('login')}
          onOpenLegal={(page) => navigatePublic(page)}
          onAccessGranted={() => {
            supabase.auth.getSession().then(({ data: { session: s } }) => {
              setSession(s);
              if (s?.user) checkPaymentStatus(s.user, s);
            });
          }}
        />
        <CookieBanner onOpenPrivacy={() => navigatePublic('privacy')} />
      </>
    );
  }

  if (!isPaid) {
    return (
      <>
        <PaymentGate
          user={session.user}
          onAccessGranted={() => checkPaymentStatus(session.user, session)}
          onOpenLegal={(page) => navigatePublic(page)}
        />
        <CookieBanner onOpenPrivacy={() => navigatePublic('privacy')} />
      </>
    );
  }

  return (
    <>
      <Layout currentPage={currentPage} setCurrentPage={resetMission} connectionStatus={connectionStatus}>
        {renderStudent()}
      </Layout>
      <CookieBanner onOpenPrivacy={() => navigatePublic('privacy')} />
    </>
  );
};

interface SimuladoHUDProps {
  durationMinutes: number;
  title: string;
  onTimeOut: () => void;
  onCancel: () => void;
}

const SimuladoHUD: React.FC<SimuladoHUDProps> = ({ durationMinutes, title, onTimeOut, onCancel }) => {
  const [timeLeft, setTimeLeft] = useState(durationMinutes * 60);
  useEffect(() => {
    if (timeLeft <= 0) { onTimeOut(); return; }
    const timer = setInterval(() => setTimeLeft(prev => prev - 1), 1000);
    return () => clearInterval(timer);
  }, [timeLeft, onTimeOut]);

  const formatCountdown = (totalSeconds: number) => {
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  };

  return (
    <div className="flex flex-col md:flex-row items-center justify-between gap-4 p-5 bg-white/40 dark:bg-black/40 border border-gray-300 dark:border-white/10 rounded-[2.5rem] backdrop-blur-sm shadow-xl">
      <div>
        <span className="text-primary text-[9px] font-black uppercase tracking-[0.2em]">Modo Teste Controlado</span>
        <h2 className="text-lg font-black uppercase tracking-tight text-gray-900 dark:text-white">{title}</h2>
      </div>
      <div className="flex items-center gap-4">
        <div className={`flex items-center gap-3 px-6 py-3 rounded-2xl border-2 font-mono font-black text-lg transition-all ${timeLeft < 300 ? 'border-red-500 text-red-500 bg-red-500/10 animate-pulse' : 'border-primary text-primary bg-primary/5'}`}>
          <Clock className="w-5 h-5" />
          <span>{formatCountdown(timeLeft)}</span>
        </div>
        <button onClick={() => { if (confirm("Deseja encerrar o teste?")) onTimeOut(); }} className="px-5 py-3.5 bg-red-500/10 border border-red-500/20 text-red-500 rounded-2xl text-[10px] font-black uppercase tracking-wider">Finalizar</button>
      </div>
    </div>
  );
};

export default App;