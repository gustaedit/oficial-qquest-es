import type { Question, SimuladoAnswerRecord, SimuladoSession } from '../types';

export interface MissionFilters {
  scenarioId?: string;
  scenarioTitle?: string;
  discipline?: string;
  disciplines?: string[];
  topic?: string;
  topics?: string[];
  contestClass?: string;
  board?: string;
  year?: string | number;
  difficulty?: string;
  institution?: string;
  limit?: string | number;
  hideAnswered?: boolean;
  answeredQuestionIds?: string[];
  [key: string]: any;
}

export interface LocalMissionProgress {
  missionId: string;
  answeredIds: string[];
  seenIds: string[];
  updatedAt: number;
}

export interface MissionBatchResult {
  missionId: string;
  title: string;
  questions: Question[];
  totalMatching: number;
  completedCount: number;
  remainingCount: number;
  exhausted: boolean;
  source: 'server' | 'local';
}

export function shuffleQuestions<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function buildMissionId(filters: MissionFilters | null | undefined): string {
  if (!filters) return 'mission:all';
  if (filters.scenarioId && String(filters.scenarioId).trim()) {
    return `scenario:${String(filters.scenarioId).trim()}`;
  }

  const normalizeStr = (v: unknown) => String(v ?? '').trim().toLowerCase();
  const normalizeArr = (arr: unknown) =>
    Array.isArray(arr)
      ? [...new Set(arr.map((x) => normalizeStr(x)).filter(Boolean))].sort()
      : [];

  const parts: string[] = [];
  const disc = normalizeStr(filters.discipline);
  if (disc) parts.push(`disc=${disc}`);

  const discs = normalizeArr(filters.disciplines);
  if (discs.length > 0) parts.push(`discs=${discs.join(',')}`);

  const topic = normalizeStr(filters.topic);
  if (topic) parts.push(`topic=${topic}`);

  const topics = normalizeArr(filters.topics);
  if (topics.length > 0) parts.push(`topics=${topics.join(',')}`);

  const contestClass = normalizeStr(filters.contestClass);
  if (contestClass) parts.push(`class=${contestClass}`);

  const board = normalizeStr(filters.board);
  if (board) parts.push(`board=${board}`);

  const year = normalizeStr(filters.year);
  if (year) parts.push(`year=${year}`);

  const difficulty = normalizeStr(filters.difficulty);
  if (difficulty) parts.push(`diff=${difficulty}`);

  const institution = normalizeStr(filters.institution);
  if (institution) parts.push(`inst=${institution}`);

  return parts.length > 0 ? `mission:${parts.join('|')}` : 'mission:all';
}

export function buildMissionTitle(filters: MissionFilters | null | undefined): string {
  if (!filters) return 'Treino Completo';
  if (filters.scenarioTitle && String(filters.scenarioTitle).trim()) {
    return String(filters.scenarioTitle).trim();
  }
  if (filters.discipline && filters.topic) {
    return `${filters.discipline} · ${filters.topic}`;
  }
  if (filters.discipline) return String(filters.discipline);
  if (filters.contestClass) return `Carreira: ${filters.contestClass}`;
  if (Array.isArray(filters.disciplines) && filters.disciplines.length > 0) {
    return filters.disciplines.slice(0, 2).join(' + ') + (filters.disciplines.length > 2 ? '…' : '');
  }
  if (filters.board || filters.institution || filters.year) {
    return [filters.board, filters.institution, filters.year].filter(Boolean).join(' · ');
  }
  return 'Treino Completo';
}

export function filterQuestionsByCriteria<T extends Record<string, any>>(
  questions: T[],
  filters: MissionFilters | null | undefined
): T[] {
  if (!filters) return [...questions];
  let filtered = [...questions];

  if (filters.discipline && String(filters.discipline).trim() !== '') {
    const targetDisc = String(filters.discipline).trim().toLowerCase();
    filtered = filtered.filter((q) => q.discipline?.trim().toLowerCase() === targetDisc);
  }

  if (Array.isArray(filters.disciplines) && filters.disciplines.length > 0) {
    const cleaned = filters.disciplines.map((d) => String(d).trim().toLowerCase());
    filtered = filtered.filter((q) => {
      if (!q.discipline) return false;
      return cleaned.includes(String(q.discipline).trim().toLowerCase());
    });
  }

  if (Array.isArray(filters.topics) && filters.topics.length > 0) {
    const cleanedTopics = filters.topics.map((t) => String(t).trim().toLowerCase());
    filtered = filtered.filter((q) => {
      if (!q.topic) return false;
      return cleanedTopics.includes(String(q.topic).trim().toLowerCase());
    });
  }

  if (filters.topic && String(filters.topic).trim() !== '') {
    const targetTopic = String(filters.topic).trim().toLowerCase();
    filtered = filtered.filter((q) => q.topic?.trim().toLowerCase() === targetTopic);
  }

  if (filters.contestClass && String(filters.contestClass).trim() !== '') {
    const targetClass = String(filters.contestClass).trim().toLowerCase();
    filtered = filtered.filter((q) => q.contestClass?.trim().toLowerCase() === targetClass);
  }

  if (filters.board && String(filters.board).trim() !== '') {
    const targetBoard = String(filters.board).trim().toLowerCase();
    filtered = filtered.filter((q) => q.board?.trim().toLowerCase() === targetBoard);
  }

  if (filters.year !== undefined && String(filters.year).trim() !== '') {
    const targetYear = String(filters.year).trim();
    filtered = filtered.filter((q) => String(q.year ?? '').trim() === targetYear);
  }

  if (filters.difficulty && String(filters.difficulty).trim() !== '') {
    const targetDiff = String(filters.difficulty).trim().toLowerCase();
    filtered = filtered.filter((q) => q.difficulty?.trim().toLowerCase() === targetDiff);
  }

  if (filters.institution && String(filters.institution).trim() !== '') {
    const targetInst = String(filters.institution).trim().toLowerCase();
    filtered = filtered.filter((q) => q.institution?.trim().toLowerCase() === targetInst);
  }

  return filtered;
}

// ── ESPELHO LOCAL DE MISSÕES (POR USUÁRIO + MISSION_ID) ─────────────────────
function missionStorageKey(userId: string, missionId: string): string {
  return `selva_mission_${userId}_${missionId}`;
}

export function getLocalMissionProgress(userId: string | undefined, missionId: string): LocalMissionProgress {
  if (!userId || !missionId) {
    return { missionId, answeredIds: [], seenIds: [], updatedAt: 0 };
  }
  try {
    const raw = localStorage.getItem(missionStorageKey(userId, missionId));
    if (!raw) return { missionId, answeredIds: [], seenIds: [], updatedAt: 0 };
    const parsed = JSON.parse(raw);
    return {
      missionId,
      answeredIds: Array.isArray(parsed.answeredIds) ? parsed.answeredIds.map(String) : [],
      seenIds: Array.isArray(parsed.seenIds) ? parsed.seenIds.map(String) : [],
      updatedAt: Number(parsed.updatedAt || 0),
    };
  } catch {
    return { missionId, answeredIds: [], seenIds: [], updatedAt: 0 };
  }
}

export function saveLocalMissionProgress(
  userId: string | undefined,
  missionId: string,
  answeredIds: Iterable<string>,
  seenIds: Iterable<string>
): void {
  if (!userId || !missionId) return;
  try {
    const payload: LocalMissionProgress = {
      missionId,
      answeredIds: [...new Set(Array.from(answeredIds).map(String))],
      seenIds: [...new Set(Array.from(seenIds).map(String))],
      updatedAt: Date.now(),
    };
    localStorage.setItem(missionStorageKey(userId, missionId), JSON.stringify(payload));
  } catch {
    // ignore quota errors
  }
}

export function clearLocalMissionProgress(userId: string | undefined, missionId: string): void {
  if (!userId || !missionId) return;
  try {
    localStorage.removeItem(missionStorageKey(userId, missionId));
  } catch {
    // ignore storage errors
  }
}

// ── ESPELHO LOCAL DE SIMULADOS (POR USUÁRIO + EXAM_ID) ─────────────────────
function simuladoStorageKey(userId: string, examId: string): string {
  return `selva_simulado_session_${userId}_${examId}`;
}

function openSimuladoStorageKey(userId: string): string {
  return `selva_open_simulado_${userId}`;
}

export function getLocalSimuladoSession(
  userId: string | undefined,
  examId: string
): SimuladoSession | null {
  if (!userId || !examId) return null;
  try {
    const raw = localStorage.getItem(simuladoStorageKey(userId, examId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SimuladoSession;
    if (!parsed || parsed.status !== 'in_progress') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveLocalSimuladoSession(
  userId: string | undefined,
  session: SimuladoSession | null
): void {
  if (!userId || !session) return;
  try {
    if (session.status === 'in_progress') {
      localStorage.setItem(simuladoStorageKey(userId, session.exam_id), JSON.stringify(session));
    } else {
      localStorage.removeItem(simuladoStorageKey(userId, session.exam_id));
    }
  } catch {
    // ignore quota errors
  }
}

export function clearLocalSimuladoSession(userId: string | undefined, examId: string): void {
  if (!userId || !examId) return;
  try {
    localStorage.removeItem(simuladoStorageKey(userId, examId));
  } catch {
    // ignore errors
  }
}

export function getOpenSimuladoExamId(userId: string | undefined): string | null {
  if (!userId) return null;
  try {
    return localStorage.getItem(openSimuladoStorageKey(userId));
  } catch {
    return null;
  }
}

export function setOpenSimuladoExamId(userId: string | undefined, examId: string | null): void {
  if (!userId) return;
  try {
    if (examId) {
      localStorage.setItem(openSimuladoStorageKey(userId), examId);
    } else {
      localStorage.removeItem(openSimuladoStorageKey(userId));
    }
  } catch {
    // ignore errors
  }
}

export async function patchSimuladoSessionRemote(
  token: string | undefined,
  sessionId: string,
  payload: {
    currentIndex?: number;
    answers?: Record<string, SimuladoAnswerRecord>;
    elapsedSeconds?: number;
    remainingSeconds?: number | null;
    status?: 'in_progress' | 'completed' | 'abandoned';
    completedAt?: string | null;
  },
  keepalive = false
): Promise<SimuladoSession | null> {
  if (!token || token === 'mock-token' || !sessionId || sessionId.startsWith('local_')) {
    return null;
  }
  try {
    const res = await fetch(`/api/simulado-sessions/${encodeURIComponent(sessionId)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
      keepalive,
    });
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    return (data?.session as SimuladoSession) || null;
  } catch {
    return null;
  }
}
