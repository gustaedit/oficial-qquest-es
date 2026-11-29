import { useState, useEffect, useCallback } from 'react';
import { supabase } from './lib/supabase';
import { Question, QuestionPackage, Tags, UserAttempt, AppState } from './types';
import { INITIAL_TAGS, INITIAL_QUESTIONS, INITIAL_PACKAGES } from './constants';

// Converte options do formato do banco para o formato esperado pelo app
const parseQuestion = (q: any): Question => {
  let raw: any = q.options;

  if (typeof raw === 'string') {
    try { raw = JSON.parse(raw); } catch { raw = {}; }
  }

  let options: any[];

  if (Array.isArray(raw)) {
    if (raw.length > 0 && raw[0]?.text !== undefined) {
      options = raw;
    } else {
      options = raw.map((text: string, i: number) => ({
        id: String.fromCharCode(97 + i),
        label: String.fromCharCode(65 + i),
        text: String(text),
      }));
    }
  } else if (raw && typeof raw === 'object') {
    options = Object.entries(raw).map(([label, text]) => ({
      id: label.toLowerCase(),
      label: label.toUpperCase(),
      text: String(text),
    }));
  } else {
    options = [];
  }

  const normalizedOptions = options.map((opt: any) => ({
    ...opt,
    id: String(opt.id).toLowerCase()
  }));

  const correctOptionId = q.correctOptionId
    ? String(q.correctOptionId).toLowerCase()
    : '';

  return {
    ...q,
    id: String(q.id),
    options: normalizedOptions,
    correctOptionId
  };
};

const parsePackage = (p: any): QuestionPackage => {
  let rawIds: any[] = [];

  if (typeof p.questionIds === 'string') {
    try { rawIds = JSON.parse(p.questionIds); } catch { rawIds = []; }
  } else if (Array.isArray(p.questionIds)) {
    rawIds = p.questionIds;
  }

  return {
    ...p,
    id: String(p.id),
    questionIds: rawIds.map((id: any) => String(id)),
    year: p.year || 'OFICIAL',
    institution: p.institution || 'PROVA',
    duration_minutes: p.duration_minutes || 270
  };
};

export function useStorage(enabled: boolean = true) {
  const [db, setDb] = useState<AppState>({
    questions: [],
    packages: [],
    tags: INITIAL_TAGS,
    attempts: []
  });
  const [loading, setLoading] = useState(enabled);
  const [connectionStatus, setConnectionStatus] = useState<'online' | 'offline' | 'error'>('offline');

  const syncWithBackend = useCallback(async () => {
    if (!enabled) {
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;

      let loadedQuestions: any[] = [];
      let loadedPackages: any[] = [];
      let loadedTags: Tags = INITIAL_TAGS;
      let status: 'online' | 'offline' | 'error' = 'offline';

      if (token && token !== 'mock-token') {
        const res = await fetch('/api/questions', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const payload = await res.json();
          loadedQuestions = Array.isArray(payload.questions) ? payload.questions : [];
          loadedPackages = Array.isArray(payload.packages) ? payload.packages : [];
          loadedTags = payload.tags || INITIAL_TAGS;
          status = 'online';
        } else {
          status = 'error';
        }
      }

      setConnectionStatus(status);

      const localAttemptsRaw = localStorage.getItem('operacao_backlogs');
      let localAttempts: any[] = [];
      if (localAttemptsRaw) {
        try { localAttempts = JSON.parse(localAttemptsRaw); } catch { localAttempts = []; }
      }

      setDb({
        questions: (loadedQuestions.length > 0)
          ? loadedQuestions.map(parseQuestion)
          : INITIAL_QUESTIONS.map(parseQuestion),
        packages: (loadedPackages.length > 0)
          ? loadedPackages.map(parsePackage)
          : INITIAL_PACKAGES.map(parsePackage),
        attempts: localAttempts.map(a => ({
          ...a,
          id: String(a.id || ''),
          questionId: String(a.questionId || ''),
          userId: String(a.userId || '')
        })),
        tags: loadedTags
      });
    } catch {
      setConnectionStatus('error');
      setDb(prev => ({
        ...prev,
        questions: prev.questions.length > 0 ? prev.questions : INITIAL_QUESTIONS.map(parseQuestion),
        packages: prev.packages.length > 0 ? prev.packages : INITIAL_PACKAGES.map(parsePackage),
      }));
    } finally {
      setLoading(false);
    }
  }, [enabled]);

  useEffect(() => {
    syncWithBackend();
  }, [syncWithBackend]);

  const addAttempt = async (a: UserAttempt) => {
    setDb(prev => {
      const updatedAttempts = [a, ...prev.attempts];
      localStorage.setItem('operacao_backlogs', JSON.stringify(updatedAttempts));
      return {
        ...prev,
        attempts: updatedAttempts
      };
    });
  };

  return {
    db,
    loading,
    connectionStatus,
    addAttempt,
    refresh: syncWithBackend
  };
}