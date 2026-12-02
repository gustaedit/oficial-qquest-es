-- ============================================================================
-- Projeto Selva Questões — Migration 003:
--   1) Controle de questões já respondidas/vistas por missão (mission_progress)
--   2) Persistência completa e retomada exata de simulados (simulado_sessions)
-- ============================================================================

-- 1. Progresso por Missão (impede repetição de questões na mesma missão)
CREATE TABLE IF NOT EXISTS public.mission_progress (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  mission_id TEXT NOT NULL,
  title TEXT,
  filters JSONB NOT NULL DEFAULT '{}'::jsonb,
  answered_question_ids TEXT[] NOT NULL DEFAULT '{}',
  seen_question_ids TEXT[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_mission_progress_user_mission UNIQUE (user_id, mission_id)
);

CREATE INDEX IF NOT EXISTS idx_mission_progress_user_updated
  ON public.mission_progress (user_id, updated_at DESC);

DROP TRIGGER IF EXISTS trg_mission_progress_updated_at ON public.mission_progress;
CREATE TRIGGER trg_mission_progress_updated_at
  BEFORE UPDATE ON public.mission_progress
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.mission_progress ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "mission_progress_select_own" ON public.mission_progress;
CREATE POLICY "mission_progress_select_own"
  ON public.mission_progress
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id AND public.has_active_access(auth.uid()));

DROP POLICY IF EXISTS "mission_progress_insert_own" ON public.mission_progress;
CREATE POLICY "mission_progress_insert_own"
  ON public.mission_progress
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id AND public.has_active_access(auth.uid()));

DROP POLICY IF EXISTS "mission_progress_update_own" ON public.mission_progress;
CREATE POLICY "mission_progress_update_own"
  ON public.mission_progress
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id AND public.has_active_access(auth.uid()))
  WITH CHECK (auth.uid() = user_id AND public.has_active_access(auth.uid()));

DROP POLICY IF EXISTS "mission_progress_delete_own" ON public.mission_progress;
CREATE POLICY "mission_progress_delete_own"
  ON public.mission_progress
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id AND public.has_active_access(auth.uid()));

-- RPC atômica opcional para registrar questão vista/respondida na missão sem duplicatas
CREATE OR REPLACE FUNCTION public.record_mission_question(
  p_mission_id TEXT,
  p_question_id TEXT,
  p_answered BOOLEAN DEFAULT TRUE,
  p_seen BOOLEAN DEFAULT TRUE,
  p_filters JSONB DEFAULT '{}'::jsonb,
  p_title TEXT DEFAULT NULL
)
RETURNS public.mission_progress
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_row public.mission_progress;
BEGIN
  IF v_uid IS NULL OR NOT public.has_active_access(v_uid) THEN
    RAISE EXCEPTION 'Acesso negado';
  END IF;

  INSERT INTO public.mission_progress (
    user_id,
    mission_id,
    title,
    filters,
    answered_question_ids,
    seen_question_ids
  )
  VALUES (
    v_uid,
    p_mission_id,
    p_title,
    COALESCE(p_filters, '{}'::jsonb),
    CASE WHEN p_answered THEN ARRAY[p_question_id] ELSE ARRAY[]::TEXT[] END,
    CASE WHEN p_seen THEN ARRAY[p_question_id] ELSE ARRAY[]::TEXT[] END
  )
  ON CONFLICT (user_id, mission_id) DO UPDATE
  SET
    title = COALESCE(EXCLUDED.title, public.mission_progress.title),
    filters = CASE
      WHEN EXCLUDED.filters <> '{}'::jsonb THEN EXCLUDED.filters
      ELSE public.mission_progress.filters
    END,
    answered_question_ids = CASE
      WHEN p_answered AND NOT (p_question_id = ANY(public.mission_progress.answered_question_ids))
        THEN array_append(public.mission_progress.answered_question_ids, p_question_id)
      ELSE public.mission_progress.answered_question_ids
    END,
    seen_question_ids = CASE
      WHEN p_seen AND NOT (p_question_id = ANY(public.mission_progress.seen_question_ids))
        THEN array_append(public.mission_progress.seen_question_ids, p_question_id)
      ELSE public.mission_progress.seen_question_ids
    END,
    updated_at = NOW()
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.record_mission_question(TEXT, TEXT, BOOLEAN, BOOLEAN, JSONB, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_mission_question(TEXT, TEXT, BOOLEAN, BOOLEAN, JSONB, TEXT) TO authenticated;

-- 2. Sessões de Simulado (persistência contínua e retomada exata)
CREATE TABLE IF NOT EXISTS public.simulado_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  exam_id TEXT NOT NULL,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'completed', 'abandoned')),
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  question_ids TEXT[] NOT NULL DEFAULT '{}',
  current_index INTEGER NOT NULL DEFAULT 0 CHECK (current_index >= 0),
  answers JSONB NOT NULL DEFAULT '{}'::jsonb,
  duration_seconds INTEGER NOT NULL DEFAULT 0 CHECK (duration_seconds >= 0),
  elapsed_seconds INTEGER NOT NULL DEFAULT 0 CHECK (elapsed_seconds >= 0),
  remaining_seconds INTEGER CHECK (remaining_seconds IS NULL OR remaining_seconds >= 0),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_simulado_sessions_user_status
  ON public.simulado_sessions (user_id, status, updated_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_simulado_sessions_one_active
  ON public.simulado_sessions (user_id, exam_id)
  WHERE status = 'in_progress';

DROP TRIGGER IF EXISTS trg_simulado_sessions_updated_at ON public.simulado_sessions;
CREATE TRIGGER trg_simulado_sessions_updated_at
  BEFORE UPDATE ON public.simulado_sessions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.simulado_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "simulado_sessions_select_own" ON public.simulado_sessions;
CREATE POLICY "simulado_sessions_select_own"
  ON public.simulado_sessions
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id AND public.has_active_access(auth.uid()));

DROP POLICY IF EXISTS "simulado_sessions_insert_own" ON public.simulado_sessions;
CREATE POLICY "simulado_sessions_insert_own"
  ON public.simulado_sessions
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id AND public.has_active_access(auth.uid()));

DROP POLICY IF EXISTS "simulado_sessions_update_own" ON public.simulado_sessions;
CREATE POLICY "simulado_sessions_update_own"
  ON public.simulado_sessions
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id AND public.has_active_access(auth.uid()))
  WITH CHECK (auth.uid() = user_id AND public.has_active_access(auth.uid()));

DROP POLICY IF EXISTS "simulado_sessions_delete_own" ON public.simulado_sessions;
CREATE POLICY "simulado_sessions_delete_own"
  ON public.simulado_sessions
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id AND public.has_active_access(auth.uid()));
