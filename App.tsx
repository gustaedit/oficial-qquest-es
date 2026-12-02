import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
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
import { syncRouteSeo, type SeoRouteKey } from './lib/seo';
import {
  UserAttempt,
  Question,
  SimuladoSession,
  SimuladoAnswerRecord,
} from './types';
import {
  MissionFilters,
  buildMissionId,
  buildMissionTitle,
  clearLocalMissionProgress,
  clearLocalSimuladoSession,
  filterQuestionsByCriteria,
  getLocalMissionProgress,
  getLocalSimuladoSession,
  getOpenSimuladoExamId,
  patchSimuladoSessionRemote,
  saveLocalMissionProgress,
  saveLocalSimuladoSession,
  setOpenSimuladoExamId,
  shuffleQuestions,
} from './lib/studyProgress';
import {
  Loader2,
  History,
  Clock,
  Target,
  Award,
  BarChart3,
  RotateCcw,
  CheckCircle2,
  PauseCircle,
  Play,
  ArrowLeft,
} from 'lucide-react';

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

  useEffect(() => {
    let routeKey: SeoRouteKey = publicView;
    if (publicView !== 'privacy' && publicView !== 'terms' && publicView !== 'reset-password') {
      if (session) {
        routeKey = isPaid ? 'student-area' : 'payment-gate';
      }
    }
    syncRouteSeo(routeKey);
  }, [publicView, session, isPaid]);

  const { db, loading, connectionStatus, addAttempt } = useStorage(Boolean(session?.user && isPaid));

  const [currentPage, setCurrentPage] = useState<string>('free-study');
  const [activePackageId, setActivePackageId] = useState<string | null>(null);
  const [showCustomConfig, setShowCustomConfig] = useState(false);
  const [savedScenarios, setSavedScenarios] = useState<any[]>([]);

  // ── ESTADO DA MISSÃO SEM REPETIÇÃO ───────────────────────────────────────
  const [activeMission, setActiveMission] = useState<{
    missionId: string;
    title: string;
    filters: MissionFilters;
    questions: Question[];
    totalMatching: number;
    completedCount: number;
    remainingCount: number;
    exhausted: boolean;
    batchCompleted: boolean;
    sessionCounter: number;
  } | null>(null);
  const [missionLoading, setMissionLoading] = useState(false);
  const missionAnsweredRef = useRef<Set<string>>(new Set());
  const missionSeenRef = useRef<Set<string>>(new Set());

  // ── ESTADO DO SIMULADO COM RETOMADA PERSISTENTE ──────────────────────────
  const [activeSimulado, setActiveSimulado] = useState<{
    session: SimuladoSession;
    questions: Question[];
    initialAnswers: Record<string, string>;
    revealedAnswers: Record<string, { correctOptionId: string; comment: string }>;
    viewerKey: string;
  } | null>(null);
  const [simuladoLoading, setSimuladoLoading] = useState(false);
  const [inProgressSimulados, setInProgressSimulados] = useState<SimuladoSession[]>([]);
  const [simuladoResult, setSimuladoResult] = useState<any | null>(null);
  const autoResumedUserRef = useRef<string | null>(null);
  const simuladoTimerRef = useRef<{ elapsedSeconds: number; remainingSeconds: number | null }>({
    elapsedSeconds: 0,
    remainingSeconds: null,
  });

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

  // ── SINCRONIZAÇÃO DE SESSÕES DE SIMULADO EM ANDAMENTO ────────────────────
  const refreshInProgressSimulados = useCallback(async () => {
    const userId = session?.user?.id;
    const token = session?.access_token;
    if (!userId || !isPaid) return;

    const merged = new Map<string, SimuladoSession>();
    const localTeste = getLocalSimuladoSession(userId, 'simulado_teste_info');
    if (localTeste) merged.set(localTeste.exam_id, localTeste);

    if (token && token !== 'mock-token') {
      try {
        const res = await fetch('/api/simulado-sessions?status=in_progress', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const payload = await res.json();
          const list: SimuladoSession[] = Array.isArray(payload.sessions) ? payload.sessions : [];
          for (const s of list) {
            const localCopy = getLocalSimuladoSession(userId, s.exam_id);
            const serverUpdated = new Date(s.updated_at || 0).getTime();
            const localUpdated = localCopy ? new Date(localCopy.updated_at || 0).getTime() : 0;
            if (localCopy && localUpdated > serverUpdated) {
              merged.set(s.exam_id, localCopy);
            } else {
              merged.set(s.exam_id, s);
              saveLocalSimuladoSession(userId, s);
            }
          }
        }
      } catch {
        // usa fallback local já carregado
      }
    }

    setInProgressSimulados(Array.from(merged.values()));
  }, [session?.user?.id, session?.access_token, isPaid]);

  useEffect(() => {
    refreshInProgressSimulados();
  }, [refreshInProgressSimulados, currentPage]);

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

  // ── FLUXO 1: INICIAR / CONTINUAR / REINICIAR MISSÃO SEM REPETIÇÃO ────────
  const startMission = useCallback(async (
    filters: MissionFilters,
    opts?: { resetProgress?: boolean; nextBatch?: boolean }
  ) => {
    const userId = session?.user?.id;
    const token = session?.access_token;
    const missionId = buildMissionId(filters);
    const title = buildMissionTitle(filters);

    setMissionLoading(true);
    setShowCustomConfig(false);

    try {
      if (opts?.resetProgress) {
        missionAnsweredRef.current = new Set();
        missionSeenRef.current = new Set();
        clearLocalMissionProgress(userId, missionId);
        if (token && token !== 'mock-token') {
          await fetch('/api/missions/reset', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ missionId }),
          }).catch(() => {});
        }
      }

      const localProgress = getLocalMissionProgress(userId, missionId);
      const scenarioSeedIds = Array.isArray(filters.answeredQuestionIds)
        ? filters.answeredQuestionIds.map(String)
        : [];

      const memoryAnswered = new Set<string>([
        ...(opts?.resetProgress ? [] : localProgress.answeredIds),
        ...(opts?.resetProgress ? [] : scenarioSeedIds),
        ...(opts?.nextBatch ? Array.from(missionAnsweredRef.current) : []),
        ...(filters.hideAnswered ? userAttempts.map((a) => String(a.questionId)) : []),
      ]);
      const memorySeen = new Set<string>(
        opts?.resetProgress
          ? []
          : [
              ...localProgress.seenIds,
              ...(opts?.nextBatch ? Array.from(missionSeenRef.current) : []),
            ]
      );

      let resolvedQuestions: Question[] = [];
      let totalMatching = 0;
      let completedCount = 0;
      let remainingCount = 0;
      let exhausted = false;

      let serverSuccess = false;
      if (token && token !== 'mock-token') {
        try {
          const res = await fetch('/api/missions/questions', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              missionId,
              title,
              filters,
              excludeQuestionIds: Array.from(memoryAnswered),
            }),
          });
          if (res.ok) {
            const payload = await res.json();
            if (!payload.schemaPending) {
              resolvedQuestions = Array.isArray(payload.questions) ? payload.questions : [];
              totalMatching = Number(payload.totalMatching || 0);
              completedCount = Number(payload.completedCount || 0);
              remainingCount = Number(payload.remainingCount || 0);
              exhausted = Boolean(payload.exhausted);
              serverSuccess = true;
            }
          }
        } catch {
          // fallback para filtragem local abaixo
        }
      }

      if (!serverSuccess) {
        const matching = filterQuestionsByCriteria(db.questions, filters);
        const matchingIds = new Set(matching.map((q) => String(q.id)));
        const answeredInMission = new Set(
          Array.from(memoryAnswered).filter((id) => matchingIds.has(id))
        );
        const seenInMission = new Set(
          Array.from(memorySeen).filter((id) => matchingIds.has(id) && !answeredInMission.has(id))
        );

        const neverSeenPool = matching.filter(
          (q) => !answeredInMission.has(String(q.id)) && !seenInMission.has(String(q.id))
        );
        const seenUnansweredPool = matching.filter(
          (q) => !answeredInMission.has(String(q.id)) && seenInMission.has(String(q.id))
        );
        const candidatePool = neverSeenPool.length > 0 ? neverSeenPool : seenUnansweredPool;

        const rawLimit = filters?.limit !== undefined ? Number(filters.limit) : NaN;
        const shuffled = shuffleQuestions(candidatePool);
        resolvedQuestions =
          Number.isInteger(rawLimit) && rawLimit > 0 ? shuffled.slice(0, rawLimit) : shuffled;
        totalMatching = matching.length;
        completedCount = answeredInMission.size;
        remainingCount = Math.max(0, totalMatching - completedCount);
        exhausted = totalMatching > 0 && remainingCount === 0;
      }

      // Garantia adicional anti-duplicação no lote entregue
      const dedupedBatch: Question[] = [];
      const seenBatchIds = new Set<string>();
      for (const q of resolvedQuestions) {
        const qId = String(q.id);
        if (!memoryAnswered.has(qId) && !seenBatchIds.has(qId)) {
          seenBatchIds.add(qId);
          dedupedBatch.push(q);
        }
      }

      missionAnsweredRef.current = memoryAnswered;
      missionSeenRef.current = memorySeen;

      setActiveMission((prev) => ({
        missionId,
        title,
        filters,
        questions: dedupedBatch,
        totalMatching,
        completedCount,
        remainingCount,
        exhausted: exhausted || (totalMatching > 0 && dedupedBatch.length === 0),
        batchCompleted: false,
        sessionCounter: (prev?.sessionCounter || 0) + 1,
      }));
    } finally {
      setMissionLoading(false);
    }
  }, [session?.user?.id, session?.access_token, db.questions, userAttempts]);

  const handleMissionIndexChange = useCallback(
    (_index: number, questionId: string) => {
      if (!activeMission) return;
      const userId = session?.user?.id;
      const token = session?.access_token;
      const qId = String(questionId);
      if (missionSeenRef.current.has(qId)) return;

      missionSeenRef.current.add(qId);
      saveLocalMissionProgress(
        userId,
        activeMission.missionId,
        missionAnsweredRef.current,
        missionSeenRef.current
      );

      if (token && token !== 'mock-token') {
        fetch('/api/missions/progress', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            missionId: activeMission.missionId,
            title: activeMission.title,
            seenQuestionIds: [qId],
          }),
        }).catch(() => {});
      }
    },
    [activeMission, session?.user?.id, session?.access_token]
  );

  // ── FLUXO 2: INICIAR / RETOMAR / REINICIAR SIMULADO PERSISTENTE ──────────
  const buildExamPool = useCallback(
    (examId: string): { title: string; questions: Question[]; durationSeconds: number } => {
      if (examId === 'simulado_teste_info') {
        const infoQuestions = db.questions.filter((q: Question) => {
          if (!q.discipline) return false;
          const disciplineName = q.discipline.toLowerCase();
          return disciplineName.includes('informática') || disciplineName.includes('informatica');
        });
        return {
          title: 'Simulado Geral: Informática',
          questions: shuffleQuestions(infoQuestions).slice(0, 5),
          durationSeconds: 15 * 60,
        };
      }

      const pkg = db.packages.find((p) => String(p.id) === String(examId)) as any;
      if (pkg) {
        const idSet = new Set((pkg.questionIds || []).map(String));
        const matched = db.questions.filter((q) => idSet.has(String(q.id)));
        const mins = Number(pkg.duration_minutes || 270);
        return {
          title: pkg.name || 'Simulado Oficial',
          questions: matched,
          durationSeconds: mins * 60,
        };
      }

      return {
        title: 'Simulado Operacional',
        questions: shuffleQuestions(db.questions).slice(0, 20),
        durationSeconds: 60 * 60,
      };
    },
    [db.questions, db.packages]
  );

  const openSimulado = useCallback(
    async (examId: string, opts?: { forceRestart?: boolean }) => {
      const userId = session?.user?.id;
      const token = session?.access_token;
      if (!userId || db.questions.length === 0) return;

      setSimuladoLoading(true);
      setSimuladoResult(null);
      setActivePackageId(examId);
      setOpenSimuladoExamId(userId, examId);

      try {
        const forceRestart = Boolean(opts?.forceRestart);
        if (forceRestart) {
          clearLocalSimuladoSession(userId, examId);
        }

        let existingSession: SimuladoSession | null = null;
        let revealedAnswers: Record<string, { correctOptionId: string; comment: string }> = {};

        if (!forceRestart && token && token !== 'mock-token') {
          try {
            const res = await fetch(
              `/api/simulado-sessions?examId=${encodeURIComponent(examId)}&status=in_progress`,
              { headers: { Authorization: `Bearer ${token}` } }
            );
            if (res.ok) {
              const payload = await res.json();
              if (payload.session) {
                existingSession = payload.session as SimuladoSession;
                revealedAnswers = payload.revealedAnswers || {};
              }
            }
          } catch {
            // fallback para espelho local
          }
        }

        const localCopy = !forceRestart ? getLocalSimuladoSession(userId, examId) : null;
        if (localCopy && existingSession) {
          const serverTime = new Date(existingSession.updated_at || 0).getTime();
          const localTime = new Date(localCopy.updated_at || 0).getTime();
          if (localTime > serverTime) {
            existingSession = {
              ...existingSession,
              current_index: localCopy.current_index,
              answers: { ...existingSession.answers, ...localCopy.answers },
              elapsed_seconds: localCopy.elapsed_seconds,
              remaining_seconds: localCopy.remaining_seconds,
              updated_at: localCopy.updated_at,
            };
          }
        } else if (!existingSession && localCopy) {
          existingSession = localCopy;
        }

        const pool = buildExamPool(examId);
        const questionMap = new Map<string, Question>(
          db.questions.map((q) => [String(q.id), q])
        );

        let sessionToUse: SimuladoSession | null = existingSession;
        let orderedQuestions: Question[] = [];

        if (sessionToUse && Array.isArray(sessionToUse.question_ids) && sessionToUse.question_ids.length > 0) {
          orderedQuestions = sessionToUse.question_ids
            .map((id) => questionMap.get(String(id)))
            .filter((q): q is Question => Boolean(q));
        }

        if (!sessionToUse || orderedQuestions.length === 0) {
          orderedQuestions = pool.questions;
          const questionIds = orderedQuestions.map((q) => String(q.id));

          if (token && token !== 'mock-token' && questionIds.length > 0) {
            try {
              const createRes = await fetch('/api/simulado-sessions', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({
                  examId,
                  title: pool.title,
                  questionIds,
                  durationSeconds: pool.durationSeconds,
                  config: { totalQuestions: questionIds.length },
                  forceRestart,
                }),
              });
              if (createRes.ok) {
                const createPayload = await createRes.json();
                if (createPayload.session) {
                  sessionToUse = createPayload.session as SimuladoSession;
                  if (createPayload.resumed && Array.isArray(sessionToUse.question_ids)) {
                    const resumedQs = sessionToUse.question_ids
                      .map((id) => questionMap.get(String(id)))
                      .filter((q): q is Question => Boolean(q));
                    if (resumedQs.length > 0) orderedQuestions = resumedQs;
                    if (createPayload.revealedAnswers) {
                      revealedAnswers = {
                        ...revealedAnswers,
                        ...createPayload.revealedAnswers,
                      };
                    }
                  }
                }
              }
            } catch {
              // fallback local
            }
          }

          if (!sessionToUse) {
            sessionToUse = {
              id: `local_${examId}_${Date.now()}`,
              user_id: userId,
              exam_id: examId,
              title: pool.title,
              status: 'in_progress',
              config: { totalQuestions: questionIds.length },
              question_ids: questionIds,
              current_index: 0,
              answers: {},
              duration_seconds: pool.durationSeconds,
              elapsed_seconds: 0,
              remaining_seconds: pool.durationSeconds > 0 ? pool.durationSeconds : null,
              started_at: new Date().toISOString(),
              completed_at: null,
              updated_at: new Date().toISOString(),
            };
          }
        }

        const initialAnswers: Record<string, string> = {};
        if (sessionToUse.answers) {
          for (const [qId, rec] of Object.entries(sessionToUse.answers)) {
            if (rec?.selected_option) {
              initialAnswers[qId] = rec.selected_option;
            }
          }
        }

        saveLocalSimuladoSession(userId, sessionToUse);
        simuladoTimerRef.current = {
          elapsedSeconds: sessionToUse.elapsed_seconds || 0,
          remainingSeconds: sessionToUse.remaining_seconds,
        };

        setActiveSimulado({
          session: sessionToUse,
          questions: orderedQuestions,
          initialAnswers,
          revealedAnswers,
          viewerKey: `${sessionToUse.id}_${forceRestart ? 'restart' : 'resume'}`,
        });
      } finally {
        setSimuladoLoading(false);
      }
    },
    [session?.user?.id, session?.access_token, db.questions, buildExamPool]
  );

  // Retomada automática ao recarregar a página enquanto estava dentro de um simulado
  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId || !isPaid || loading || db.questions.length === 0) return;
    if (autoResumedUserRef.current === userId) return;
    autoResumedUserRef.current = userId;

    const openExamId = getOpenSimuladoExamId(userId);
    if (openExamId) {
      setCurrentPage('my-packages');
      openSimulado(openExamId);
    }
  }, [session?.user?.id, isPaid, loading, db.questions.length, openSimulado]);

  const handleSimuladoIndexChange = useCallback(
    (newIndex: number, _questionId: string) => {
      if (!activeSimulado) return;
      if (activeSimulado.session.current_index === newIndex) return;

      const updatedSession: SimuladoSession = {
        ...activeSimulado.session,
        current_index: newIndex,
        elapsed_seconds: simuladoTimerRef.current.elapsedSeconds,
        remaining_seconds: simuladoTimerRef.current.remainingSeconds,
        updated_at: new Date().toISOString(),
      };

      setActiveSimulado((prev) =>
        prev ? { ...prev, session: updatedSession } : null
      );
      saveLocalSimuladoSession(session?.user?.id, updatedSession);

      patchSimuladoSessionRemote(session?.access_token, updatedSession.id, {
        currentIndex: newIndex,
        elapsedSeconds: updatedSession.elapsed_seconds,
        remainingSeconds: updatedSession.remaining_seconds,
      });
    },
    [activeSimulado, session?.user?.id, session?.access_token]
  );

  const handlePauseSimulado = useCallback(async () => {
    const userId = session?.user?.id;
    const token = session?.access_token;
    if (activeSimulado) {
      const updatedSession: SimuladoSession = {
        ...activeSimulado.session,
        elapsed_seconds: simuladoTimerRef.current.elapsedSeconds,
        remaining_seconds: simuladoTimerRef.current.remainingSeconds,
        updated_at: new Date().toISOString(),
      };
      saveLocalSimuladoSession(userId, updatedSession);
      await patchSimuladoSessionRemote(token, updatedSession.id, {
        currentIndex: updatedSession.current_index,
        elapsedSeconds: updatedSession.elapsed_seconds,
        remainingSeconds: updatedSession.remaining_seconds,
      });
    }
    setOpenSimuladoExamId(userId, null);
    setActivePackageId(null);
    setActiveSimulado(null);
    await refreshInProgressSimulados();
  }, [activeSimulado, session?.user?.id, session?.access_token, refreshInProgressSimulados]);

  const handleAbandonSimuladoSession = useCallback(
    async (examId: string, sessionId?: string) => {
      const userId = session?.user?.id;
      const token = session?.access_token;
      clearLocalSimuladoSession(userId, examId);
      setInProgressSimulados((prev) => prev.filter((s) => s.exam_id !== examId));
      if (sessionId) {
        await patchSimuladoSessionRemote(token, sessionId, {
          status: 'abandoned',
          completedAt: new Date().toISOString(),
        });
      }
    },
    [session?.user?.id, session?.access_token]
  );

  const handleAnswer = useCallback(
    async (a: UserAttempt) => {
      addAttempt(a);
      const userId = session?.user?.id;
      const token = session?.access_token;

      if (currentPage === 'free-study' && activeMission) {
        const qId = String(a.questionId);
        const alreadyCounted = missionAnsweredRef.current.has(qId);
        missionAnsweredRef.current.add(qId);
        missionSeenRef.current.add(qId);
        saveLocalMissionProgress(
          userId,
          activeMission.missionId,
          missionAnsweredRef.current,
          missionSeenRef.current
        );

        if (!alreadyCounted) {
          setActiveMission((prev) => {
            if (!prev) return null;
            const nextCompleted = Math.min(prev.totalMatching, prev.completedCount + 1);
            const nextRemaining = Math.max(0, prev.totalMatching - nextCompleted);
            return {
              ...prev,
              completedCount: nextCompleted,
              remainingCount: nextRemaining,
              exhausted: prev.totalMatching > 0 && nextRemaining === 0,
            };
          });
        }

        if (token && token !== 'mock-token') {
          fetch('/api/missions/progress', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              missionId: activeMission.missionId,
              title: activeMission.title,
              answeredQuestionIds: [qId],
              seenQuestionIds: [qId],
            }),
          }).catch(() => {});
        }
      }

      if (currentPage === 'my-packages' && activeSimulado) {
        const record: SimuladoAnswerRecord = {
          question_id: String(a.questionId),
          selected_option: String(a.selectedOptionId),
          is_correct: Boolean(a.isCorrect),
          answered_at: new Date(a.timestamp || Date.now()).toISOString(),
          time_spent_ms: a.timeSpent,
          discipline: a.discipline,
          topic: a.topic,
        };

        const nextAnswers: Record<string, SimuladoAnswerRecord> = {
          ...(activeSimulado.session.answers || {}),
          [record.question_id]: record,
        };

        const updatedSession: SimuladoSession = {
          ...activeSimulado.session,
          answers: nextAnswers,
          elapsed_seconds: simuladoTimerRef.current.elapsedSeconds,
          remaining_seconds: simuladoTimerRef.current.remainingSeconds,
          updated_at: new Date().toISOString(),
        };

        setActiveSimulado((prev) =>
          prev ? { ...prev, session: updatedSession } : null
        );
        saveLocalSimuladoSession(userId, updatedSession);

        patchSimuladoSessionRemote(token, updatedSession.id, {
          currentIndex: updatedSession.current_index,
          answers: { [record.question_id]: record },
          elapsedSeconds: updatedSession.elapsed_seconds,
          remainingSeconds: updatedSession.remaining_seconds,
        });
      }
    },
    [addAttempt, currentPage, activeMission, activeSimulado, session?.user?.id, session?.access_token]
  );

  const handleCalculateResult = useCallback(async () => {
    if (!activeSimulado) return;

    const sessionSnapshot = activeSimulado.session;
    const questions = activeSimulado.questions;
    const savedAnswers = Object.values(sessionSnapshot.answers || {}) as SimuladoAnswerRecord[];
    const total = questions.length;
    const correct = savedAnswers.filter((a) => a.is_correct).length;
    const rate = total > 0 ? (correct / total) * 100 : 0;

    const disciplineMap: Record<string, { correct: number; total: number }> = {};
    questions.forEach((q) => {
      if (!disciplineMap[q.discipline]) disciplineMap[q.discipline] = { correct: 0, total: 0 };
      disciplineMap[q.discipline].total++;
    });

    savedAnswers.forEach((a) => {
      if (a.discipline && disciplineMap[a.discipline] && a.is_correct) {
        disciplineMap[a.discipline].correct++;
      }
    });

    const disciplineStats = Object.entries(disciplineMap).map(([name, data]) => ({
      name,
      correct: data.correct,
      total: data.total,
      rate: data.total > 0 ? Math.round((data.correct / data.total) * 100) : 0,
    }));

    const totalSeconds = Math.max(0, simuladoTimerRef.current.elapsedSeconds);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const remainingSeconds = totalSeconds % 60;
    const timeString =
      hours > 0 ? `${hours}h ${minutes}m ${remainingSeconds}s` : `${minutes}m ${remainingSeconds}s`;

    const userId = session?.user?.id;
    const token = session?.access_token;

    clearLocalSimuladoSession(userId, sessionSnapshot.exam_id);
    setOpenSimuladoExamId(userId, null);
    setInProgressSimulados((prev) =>
      prev.filter((s) => s.exam_id !== sessionSnapshot.exam_id)
    );

    await patchSimuladoSessionRemote(token, sessionSnapshot.id, {
      status: 'completed',
      elapsedSeconds: totalSeconds,
      remainingSeconds: simuladoTimerRef.current.remainingSeconds,
      completedAt: new Date().toISOString(),
    });

    setActiveSimulado(null);
    setSimuladoResult({ total, correct, rate: rate.toFixed(1), timeString, disciplineStats });
  }, [activeSimulado, session?.user?.id, session?.access_token]);

  const resetMission = (newPage: string) => {
    setOpenSimuladoExamId(session?.user?.id, null);
    setCurrentPage(newPage);
    setActivePackageId(null);
    setActiveSimulado(null);
    setActiveMission(null);
    setShowCustomConfig(false);
    setSimuladoResult(null);
  };

  const renderStudent = () => {
    if (currentPage === 'performance') return <StudentDashboard attempts={userAttempts} />;
    if (currentPage === 'profile') return <UserProfile accessInfo={accessInfo} />;

    if (currentPage === 'free-study') {
      if (missionLoading) {
        return (
          <div className="py-24 flex flex-col items-center justify-center gap-4">
            <Loader2 className="w-10 h-10 text-primary animate-spin" />
            <p className="reading-muted text-xs font-black uppercase tracking-widest">
              Filtrando questões inéditas da missão...
            </p>
          </div>
        );
      }

      if (!activeMission && !showCustomConfig) {
        return (
          <TargetSelector
            tags={db.tags}
            questions={db.questions}
            savedScenarios={savedScenarios}
            onSelect={(f: any) =>
              f.isCustom ? setShowCustomConfig(true) : startMission(f)
            }
          />
        );
      }
      if (showCustomConfig && !activeMission) {
        return (
          <CustomTraining
            tags={db.tags}
            questions={db.questions}
            userId={session?.user?.id}
            answeredQuestionIds={userAttempts.map((a) => String(a.questionId))}
            onStart={(f: any) => startMission(f)}
            onCancel={() => setShowCustomConfig(false)}
          />
        );
      }

      if (activeMission) {
        if (activeMission.totalMatching === 0) {
          return (
            <div className="max-w-2xl mx-auto py-12">
              <div className="reading-card bg-white dark:bg-white/[0.03] border border-gray-300 dark:border-white/10 rounded-3xl p-6 md:p-10 text-center space-y-5">
                <Target className="w-12 h-12 text-primary mx-auto" />
                <h2 className="text-xl md:text-2xl font-black uppercase italic">
                  Nenhuma questão encontrada
                </h2>
                <p className="reading-muted text-sm text-gray-600 dark:text-white/60">
                  Não há questões cadastradas para a combinação de filtros selecionada.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveMission(null)}
                  className="px-6 py-4 bg-primary text-black font-black text-xs uppercase tracking-widest rounded-2xl cursor-pointer"
                >
                  Voltar para Missões
                </button>
              </div>
            </div>
          );
        }

        if (activeMission.questions.length === 0 || (activeMission.batchCompleted && activeMission.remainingCount === 0)) {
          return (
            <div className="max-w-2xl mx-auto py-8 animate-in fade-in duration-400">
              <div className="reading-card bg-white dark:bg-white/[0.03] border-2 border-primary/40 rounded-3xl p-6 md:p-10 text-center space-y-6">
                <div className="reading-badge w-16 h-16 rounded-2xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-9 h-9" />
                </div>
                <div className="space-y-2">
                  <span className="text-primary text-[10px] font-black uppercase tracking-[0.25em]">
                    Missão Concluída · {activeMission.title}
                  </span>
                  <h2 className="text-2xl md:text-3xl font-black uppercase italic">
                    Todas as questões desta missão foram concluídas!
                  </h2>
                  <p className="reading-muted text-sm text-gray-600 dark:text-white/60">
                    Você já respondeu todas as {activeMission.totalMatching} questões disponíveis desta missão sem repetições.
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => startMission(activeMission.filters, { resetProgress: true })}
                    className="px-6 py-4 bg-primary text-black font-black text-xs uppercase tracking-widest rounded-2xl flex items-center justify-center gap-2 hover:brightness-105 cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" /> Reiniciar missão / refazer questões
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveMission(null)}
                    className="reading-badge px-6 py-4 border border-gray-300 dark:border-white/15 font-black text-xs uppercase tracking-widest rounded-2xl flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" /> Voltar para missões
                  </button>
                </div>
              </div>
            </div>
          );
        }

        if (activeMission.batchCompleted && activeMission.remainingCount > 0) {
          return (
            <div className="max-w-2xl mx-auto py-8 animate-in fade-in duration-400">
              <div className="reading-card bg-white dark:bg-white/[0.03] border border-gray-300 dark:border-white/10 rounded-3xl p-6 md:p-10 text-center space-y-6">
                <div className="reading-badge w-16 h-16 rounded-2xl bg-primary/15 text-primary flex items-center justify-center mx-auto">
                  <Target className="w-9 h-9" />
                </div>
                <div className="space-y-2">
                  <span className="text-primary text-[10px] font-black uppercase tracking-[0.25em]">
                    Lote Finalizado · {activeMission.title}
                  </span>
                  <h2 className="text-2xl md:text-3xl font-black uppercase italic">
                    Ainda restam {activeMission.remainingCount} questões inéditas
                  </h2>
                  <p className="reading-muted text-sm text-gray-600 dark:text-white/60">
                    Você já concluiu {activeMission.completedCount} de {activeMission.totalMatching} questões nesta missão. As próximas virão sem repetir nenhuma questão já feita.
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => startMission(activeMission.filters, { nextBatch: true })}
                    className="px-6 py-4 bg-primary text-black font-black text-xs uppercase tracking-widest rounded-2xl flex items-center justify-center gap-2 hover:brightness-105 cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current" /> Próximas questões ({activeMission.remainingCount} restantes)
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveMission(null)}
                    className="reading-badge px-6 py-4 border border-gray-300 dark:border-white/15 font-black text-xs uppercase tracking-widest rounded-2xl flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" /> Voltar para missões
                  </button>
                </div>
              </div>
            </div>
          );
        }

        return (
          <div className="space-y-3 md:space-y-5">
            <div className="reading-card flex flex-wrap justify-between items-center gap-2 bg-white/50 dark:bg-white/[0.02] px-3 py-2.5 md:p-4 rounded-2xl md:rounded-3xl border border-gray-300 dark:border-white/10">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => { setActiveMission(null); setShowCustomConfig(false); }}
                  className="reading-badge px-3.5 md:px-5 py-2 bg-gray-200 dark:bg-white/5 rounded-xl text-[10px] font-black uppercase transition-all cursor-pointer"
                >
                  ← Mudar Missão
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (confirm('Deseja reiniciar o progresso desta missão para refazer todas as questões?')) {
                      startMission(activeMission.filters, { resetProgress: true });
                    }
                  }}
                  title="Reiniciar histórico desta missão"
                  className="reading-badge px-3 py-2 border border-gray-300 dark:border-white/10 rounded-xl text-[10px] font-black uppercase flex items-center gap-1.5 hover:border-primary transition-all cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Reiniciar
                </button>
              </div>
              <div className="flex items-center gap-2 text-primary text-[10px] font-black uppercase">
                <History className="w-4 h-4 shrink-0" />
                <span>
                  {activeMission.completedCount}/{activeMission.totalMatching} feitas · {activeMission.remainingCount} restantes
                </span>
              </div>
            </div>

            <QuestionViewer
              questions={activeMission.questions}
              missionId={activeMission.missionId}
              sessionKey={`${activeMission.missionId}_${activeMission.sessionCounter}`}
              onAnswer={handleAnswer}
              onIndexChange={handleMissionIndexChange}
              onFinishBatch={() =>
                setActiveMission((prev) => (prev ? { ...prev, batchCompleted: true } : null))
              }
              finishButtonLabel={
                activeMission.remainingCount > 0 ? 'Próximo Lote' : 'Concluir Missão'
              }
            />
          </div>
        );
      }
      return null;
    }

    if (currentPage === 'my-packages') {
      if (simuladoLoading) {
        return (
          <div className="py-24 flex flex-col items-center justify-center gap-4">
            <Loader2 className="w-10 h-10 text-primary animate-spin" />
            <p className="reading-muted text-xs font-black uppercase tracking-widest">
              Sincronizando sessão do simulado...
            </p>
          </div>
        );
      }

      if (simuladoResult) {
        return (
          <div className="max-w-4xl mx-auto space-y-6 md:space-y-8 animate-in fade-in zoom-in-95 duration-500 py-2 md:py-4">
            <div className="text-center space-y-3">
              <div className="reading-badge inline-flex p-4 bg-primary/10 text-primary border border-primary/20 rounded-[2rem] shadow-xl shadow-primary/5">
                <Award className="w-10 h-10 md:w-12 md:h-12" />
              </div>
              <h1 className="text-3xl md:text-4xl font-black uppercase tracking-tighter italic text-gray-900 dark:text-white leading-none">Relatório Operacional</h1>
              <p className="reading-muted text-[10px] font-black uppercase tracking-[0.3em] text-gray-500 dark:text-white/40">Desempenho consolidado do simulado</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 md:gap-6">
              <div className="reading-card bg-white dark:bg-white/[0.02] border border-gray-300 dark:border-white/10 p-5 md:p-6 rounded-2xl md:rounded-[2rem] flex flex-col justify-between group hover:border-primary/50 transition-all">
                <span className="reading-muted text-[10px] font-black uppercase tracking-widest text-gray-500 dark:text-white/40 flex items-center gap-2"><Target className="w-4 h-4 text-primary" /> Índice de Acertos</span>
                <p className="text-3xl md:text-4xl font-black italic text-primary tracking-tighter mt-4">{simuladoResult.correct} <span className="reading-muted text-sm font-normal text-gray-500 dark:text-white/30">de {simuladoResult.total} Qs</span></p>
              </div>
              <div className="reading-card bg-white dark:bg-white/[0.02] border border-gray-300 dark:border-white/10 p-5 md:p-6 rounded-2xl md:rounded-[2rem] flex flex-col justify-between group hover:border-cyan-400 transition-all">
                <span className="reading-muted text-[10px] font-black uppercase tracking-widest text-gray-500 dark:text-white/40 flex items-center gap-2"><BarChart3 className="w-4 h-4 text-cyan-400" /> Precisão Geral</span>
                <p className="text-3xl md:text-4xl font-black italic text-cyan-400 tracking-tighter mt-4">{simuladoResult.rate}%</p>
              </div>
              <div className="reading-card bg-white dark:bg-white/[0.02] border border-gray-300 dark:border-white/10 p-5 md:p-6 rounded-2xl md:rounded-[2rem] flex flex-col justify-between group hover:border-amber-400 transition-all">
                <span className="reading-muted text-[10px] font-black uppercase tracking-widest text-gray-500 dark:text-white/40 flex items-center gap-2"><Clock className="w-4 h-4 text-amber-400" /> Tempo Decorrido</span>
                <p className="text-2xl font-black italic text-amber-400 tracking-tight mt-6">{simuladoResult.timeString}</p>
              </div>
            </div>

            <div className="reading-card bg-white dark:bg-white/[0.02] border border-gray-300 dark:border-white/10 p-5 md:p-8 rounded-2xl md:rounded-[2.5rem]">
              <h3 className="text-gray-900 dark:text-white font-black uppercase italic tracking-tighter text-lg mb-6 flex items-center gap-2">
                <BarChart3 className="w-5 h-5 text-primary" /> Domínio por Área Temática
              </h3>
              <div className="space-y-5">
                {simuladoResult.disciplineStats.map((d: any) => (
                  <div key={d.name} className="space-y-2">
                    <div className="flex justify-between text-[11px] font-black uppercase tracking-wider">
                      <span className="text-gray-700 dark:text-white/70">{d.name}</span>
                      <span className={d.rate >= 70 ? 'text-primary' : 'text-red-500'}>
                        {d.correct}/{d.total} ({d.rate}%)
                      </span>
                    </div>
                    <div className="h-2 w-full bg-gray-200 dark:bg-white/5 rounded-full overflow-hidden">
                      <div className={`h-full transition-all duration-1000 ${d.rate >= 70 ? 'bg-primary' : 'bg-red-500'}`} style={{ width: `${d.rate}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <button type="button" onClick={() => resetMission('my-packages')} className="reading-card w-full py-4 md:py-5 bg-white dark:bg-white/5 border border-gray-300 dark:border-white/10 hover:bg-primary hover:text-black text-gray-900 dark:text-white rounded-2xl font-black text-xs uppercase tracking-widest transition-all flex items-center justify-center gap-2 cursor-pointer">
              Voltar aos Simulados
            </button>
          </div>
        );
      }

      if (activePackageId && activeSimulado) {
        return (
          <div className="space-y-3 md:space-y-6">
            <SimuladoHUD
              sessionId={activeSimulado.session.id}
              viewerKey={activeSimulado.viewerKey}
              title={activeSimulado.session.title}
              durationSeconds={activeSimulado.session.duration_seconds}
              initialElapsedSeconds={activeSimulado.session.elapsed_seconds}
              initialRemainingSeconds={activeSimulado.session.remaining_seconds}
              currentIndex={activeSimulado.session.current_index}
              accessToken={session?.access_token}
              userId={session?.user?.id}
              sessionSnapshot={activeSimulado.session}
              timerRef={simuladoTimerRef}
              onTimeOut={handleCalculateResult}
              onPause={handlePauseSimulado}
              onRestart={() => {
                if (confirm('Deseja reiniciar este simulado do zero? Todo o progresso atual será perdido.')) {
                  openSimulado(activeSimulado.session.exam_id, { forceRestart: true });
                }
              }}
            />
            <QuestionViewer
              questions={activeSimulado.questions}
              sessionKey={activeSimulado.viewerKey}
              initialIndex={activeSimulado.session.current_index}
              initialAnswers={activeSimulado.initialAnswers}
              initialRevealedAnswers={activeSimulado.revealedAnswers}
              onAnswer={handleAnswer}
              onIndexChange={handleSimuladoIndexChange}
              onFinishSimulado={handleCalculateResult}
            />
          </div>
        );
      }
      return (
        <SimuladosPage
          inProgressSessions={inProgressSimulados}
          onSelectSimulado={(id, opts) => openSimulado(id, opts)}
          onAbandonSession={handleAbandonSimuladoSession}
        />
      );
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
  sessionId: string;
  viewerKey: string;
  title: string;
  durationSeconds: number;
  initialElapsedSeconds: number;
  initialRemainingSeconds: number | null;
  currentIndex: number;
  accessToken?: string;
  userId?: string;
  sessionSnapshot: SimuladoSession;
  timerRef: React.MutableRefObject<{ elapsedSeconds: number; remainingSeconds: number | null }>;
  onTimeOut: () => void;
  onPause: () => void;
  onRestart: () => void;
}

const SimuladoHUD: React.FC<SimuladoHUDProps> = ({
  sessionId,
  viewerKey,
  title,
  durationSeconds,
  initialElapsedSeconds,
  initialRemainingSeconds,
  currentIndex,
  accessToken,
  userId,
  sessionSnapshot,
  timerRef,
  onTimeOut,
  onPause,
  onRestart,
}) => {
  const isTimed = durationSeconds > 0;
  const [elapsedSeconds, setElapsedSeconds] = useState(initialElapsedSeconds);
  const [timeLeft, setTimeLeft] = useState<number | null>(
    isTimed ? (initialRemainingSeconds ?? durationSeconds) : null
  );
  const timedOutRef = useRef(false);

  useEffect(() => {
    timedOutRef.current = false;
    setElapsedSeconds(initialElapsedSeconds);
    setTimeLeft(isTimed ? (initialRemainingSeconds ?? durationSeconds) : null);
    timerRef.current = {
      elapsedSeconds: initialElapsedSeconds,
      remainingSeconds: isTimed ? (initialRemainingSeconds ?? durationSeconds) : null,
    };
  }, [sessionId, viewerKey]);

  useEffect(() => {
    const timer = setInterval(() => {
      setElapsedSeconds((prevElapsed) => {
        const nextElapsed = prevElapsed + 1;
        timerRef.current.elapsedSeconds = nextElapsed;
        return nextElapsed;
      });

      if (isTimed) {
        setTimeLeft((prevLeft) => {
          const nextLeft = Math.max(0, (prevLeft ?? durationSeconds) - 1);
          timerRef.current.remainingSeconds = nextLeft;
          if (nextLeft <= 0 && !timedOutRef.current) {
            timedOutRef.current = true;
            setTimeout(() => onTimeOut(), 0);
          }
          return nextLeft;
        });
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [isTimed, durationSeconds, onTimeOut, timerRef]);

  const flushProgress = useCallback(
    (keepalive = false) => {
      const updated: SimuladoSession = {
        ...sessionSnapshot,
        current_index: currentIndex,
        elapsed_seconds: timerRef.current.elapsedSeconds,
        remaining_seconds: timerRef.current.remainingSeconds,
        updated_at: new Date().toISOString(),
      };
      saveLocalSimuladoSession(userId, updated);
      patchSimuladoSessionRemote(
        accessToken,
        sessionId,
        {
          currentIndex,
          elapsedSeconds: timerRef.current.elapsedSeconds,
          remainingSeconds: timerRef.current.remainingSeconds,
        },
        keepalive
      );
    },
    [sessionSnapshot, currentIndex, userId, accessToken, sessionId, timerRef]
  );

  useEffect(() => {
    const syncInterval = setInterval(() => flushProgress(false), 10000);
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushProgress(true);
    };
    const onPageHide = () => flushProgress(true);

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('beforeunload', onPageHide);

    return () => {
      clearInterval(syncInterval);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('beforeunload', onPageHide);
    };
  }, [flushProgress]);

  const formatCountdown = (totalSeconds: number) => {
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  };

  const displaySeconds = isTimed ? (timeLeft ?? 0) : elapsedSeconds;

  return (
    <div className="reading-card flex flex-col sm:flex-row items-center justify-between gap-3 p-3.5 md:p-5 bg-white/40 dark:bg-black/40 border border-gray-300 dark:border-white/10 rounded-2xl md:rounded-[2.5rem] backdrop-blur-sm shadow-xl">
      <div className="text-center sm:text-left">
        <span className="text-primary text-[9px] font-black uppercase tracking-[0.2em]">
          {isTimed ? 'Modo Teste Controlado · Salvo Automaticamente' : 'Modo Livre · Progresso Salvo'}
        </span>
        <h2 className="text-base md:text-lg font-black uppercase tracking-tight text-gray-900 dark:text-white">{title}</h2>
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:gap-3 w-full sm:w-auto justify-center sm:justify-end">
        <div className={`reading-badge flex items-center gap-2 px-3.5 py-2 md:px-5 md:py-2.5 rounded-xl md:rounded-2xl border-2 font-mono font-black text-sm md:text-base transition-all ${isTimed && displaySeconds < 300 ? 'border-red-500 text-red-500 bg-red-500/10 animate-pulse' : 'border-primary text-primary bg-primary/5'}`}>
          <Clock className="w-4 h-4 md:w-5 md:h-5" />
          <span>{formatCountdown(displaySeconds)}</span>
        </div>
        <button
          type="button"
          onClick={onPause}
          className="reading-badge px-3 py-2.5 md:px-4 md:py-3 border border-gray-300 dark:border-white/15 rounded-xl md:rounded-2xl text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
        >
          <PauseCircle className="w-3.5 h-3.5" /> Pausar
        </button>
        <button
          type="button"
          onClick={onRestart}
          title="Reiniciar simulado do zero"
          className="reading-badge px-3 py-2.5 md:px-4 md:py-3 border border-gray-300 dark:border-white/15 rounded-xl md:rounded-2xl text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" /> Reiniciar
        </button>
        <button
          type="button"
          onClick={() => { if (confirm('Deseja encerrar o simulado e gerar o relatório final?')) onTimeOut(); }}
          className="px-3.5 py-2.5 md:px-5 md:py-3 bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-500 rounded-xl md:rounded-2xl text-[10px] font-black uppercase tracking-wider cursor-pointer"
        >
          Finalizar
        </button>
      </div>
    </div>
  );
};

export default App;