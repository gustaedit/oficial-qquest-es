-- ============================================================================
-- Projeto Selva Questões — Migration 001: Blindagem de Schema, RLS e Billing
-- Modelo de Negócio:
--   - Plano Fundador Elite: Pagamento único R$ 120,00 -> acesso por 365 dias (expires_at)
--   - Trial Cortesia: 3 dias (trial_expires_at), concedido apenas no backend no cadastro
-- ============================================================================

-- 1. Evolução segura da tabela public.profiles
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT,
  aluno_name TEXT,
  is_paid BOOLEAN NOT NULL DEFAULT FALSE,
  trial_expires_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  last_payment_id TEXT,
  plan_type TEXT NOT NULL DEFAULT 'free',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS email TEXT,
  ADD COLUMN IF NOT EXISTS aluno_name TEXT,
  ADD COLUMN IF NOT EXISTS is_paid BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS trial_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_payment_id TEXT,
  ADD COLUMN IF NOT EXISTS plan_type TEXT NOT NULL DEFAULT 'free',
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- Backfill seguro para contas já pagas antes desta migration (365 dias a partir da execução)
UPDATE public.profiles
SET
  expires_at = NOW() + INTERVAL '365 days',
  plan_type = 'founder_elite',
  updated_at = NOW()
WHERE is_paid = TRUE
  AND expires_at IS NULL;

-- 2. Tabela de Pagamentos (Auditoria + Idempotência por mp_payment_id)
CREATE TABLE IF NOT EXISTS public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  mp_payment_id TEXT NOT NULL UNIQUE,
  mp_preference_id TEXT,
  status TEXT NOT NULL,
  status_detail TEXT,
  amount NUMERIC(10, 2) NOT NULL,
  payment_method TEXT,
  paid_at TIMESTAMPTZ,
  granted_expires_at TIMESTAMPTZ,
  raw_payload JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payments_user_id ON public.payments(user_id);
CREATE INDEX IF NOT EXISTS idx_payments_status ON public.payments(status);

-- 3. Trigger para manter updated_at atualizado
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_payments_updated_at ON public.payments;
CREATE TRIGGER trg_payments_updated_at
  BEFORE UPDATE ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4. Trigger de Sincronização automática: auth.users -> public.profiles
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, aluno_name, is_paid, plan_type)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', ''),
    FALSE,
    'free'
  )
  ON CONFLICT (id) DO UPDATE
    SET email = COALESCE(EXCLUDED.email, public.profiles.email),
        aluno_name = CASE
          WHEN COALESCE(public.profiles.aluno_name, '') = '' THEN EXCLUDED.aluno_name
          ELSE public.profiles.aluno_name
        END;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 5. Função central de verificação de acesso ativo (usada nas políticas RLS)
CREATE OR REPLACE FUNCTION public.has_active_access(uid UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = uid
      AND (
        (p.is_paid = TRUE AND p.expires_at IS NOT NULL AND p.expires_at > NOW())
        OR (p.trial_expires_at IS NOT NULL AND p.trial_expires_at > NOW())
      )
  );
$$;

-- 6. RPC atômica para curtir comentários (evita UPDATE direto na tabela pelo client)
CREATE OR REPLACE FUNCTION public.increment_comment_like(p_comment_id TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_active_access(auth.uid()) THEN
    RAISE EXCEPTION 'Acesso negado';
  END IF;

  UPDATE public.question_comments
  SET likes = COALESCE(likes, 0) + 1
  WHERE id = p_comment_id;
END;
$$;

REVOKE ALL ON FUNCTION public.increment_comment_like(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.increment_comment_like(TEXT) TO authenticated;

-- ============================================================================
-- 7. ROW LEVEL SECURITY (RLS) E PRIVILÉGIOS POR COLUNA
-- ============================================================================

-- 7.1 PROFILES: leitura apenas pelo dono; escrita de campos sensíveis SOMENTE via service_role
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "profiles_select_own" ON public.profiles;
CREATE POLICY "profiles_select_own"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (auth.uid() = id);

DROP POLICY IF EXISTS "profiles_update_own_name" ON public.profiles;
CREATE POLICY "profiles_update_own_name"
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- Bloqueia INSERT/DELETE e UPDATE em colunas financeiras/expiração para anon e authenticated
REVOKE INSERT, UPDATE, DELETE ON public.profiles FROM anon, authenticated;
GRANT SELECT ON public.profiles TO authenticated;
GRANT UPDATE (aluno_name) ON public.profiles TO authenticated;

-- 7.2 PAYMENTS: leitura apenas pelo dono; escrita exclusiva via service_role
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "payments_select_own" ON public.payments;
CREATE POLICY "payments_select_own"
  ON public.payments
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

REVOKE INSERT, UPDATE, DELETE ON public.payments FROM anon, authenticated;
GRANT SELECT ON public.payments TO authenticated;

-- 7.3 QUESTIONS, PACKAGES, TAGS: leitura apenas para usuários com acesso ativo
ALTER TABLE public.questions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "questions_select_active" ON public.questions;
CREATE POLICY "questions_select_active"
  ON public.questions
  FOR SELECT
  TO authenticated
  USING (public.has_active_access(auth.uid()));
REVOKE INSERT, UPDATE, DELETE ON public.questions FROM anon, authenticated;
GRANT SELECT ON public.questions TO authenticated;

ALTER TABLE public.packages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "packages_select_active" ON public.packages;
CREATE POLICY "packages_select_active"
  ON public.packages
  FOR SELECT
  TO authenticated
  USING (public.has_active_access(auth.uid()));
REVOKE INSERT, UPDATE, DELETE ON public.packages FROM anon, authenticated;
GRANT SELECT ON public.packages TO authenticated;

ALTER TABLE public.tags ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "tags_select_active" ON public.tags;
CREATE POLICY "tags_select_active"
  ON public.tags
  FOR SELECT
  TO authenticated
  USING (public.has_active_access(auth.uid()));
REVOKE INSERT, UPDATE, DELETE ON public.tags FROM anon, authenticated;
GRANT SELECT ON public.tags TO authenticated;

-- 7.4 TRAINING_SCENARIOS: isolamento estrito por user_id + acesso ativo
ALTER TABLE public.training_scenarios ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "scenarios_select_own" ON public.training_scenarios;
CREATE POLICY "scenarios_select_own"
  ON public.training_scenarios
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id AND public.has_active_access(auth.uid()));

DROP POLICY IF EXISTS "scenarios_insert_own" ON public.training_scenarios;
CREATE POLICY "scenarios_insert_own"
  ON public.training_scenarios
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id AND public.has_active_access(auth.uid()));

DROP POLICY IF EXISTS "scenarios_update_own" ON public.training_scenarios;
CREATE POLICY "scenarios_update_own"
  ON public.training_scenarios
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id AND public.has_active_access(auth.uid()))
  WITH CHECK (auth.uid() = user_id AND public.has_active_access(auth.uid()));

DROP POLICY IF EXISTS "scenarios_delete_own" ON public.training_scenarios;
CREATE POLICY "scenarios_delete_own"
  ON public.training_scenarios
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id AND public.has_active_access(auth.uid()));

-- 7.5 QUESTION_COMMENTS: leitura e criação apenas para ativos; update bloqueado (usa RPC)
ALTER TABLE public.question_comments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "comments_select_active" ON public.question_comments;
CREATE POLICY "comments_select_active"
  ON public.question_comments
  FOR SELECT
  TO authenticated
  USING (public.has_active_access(auth.uid()));

DROP POLICY IF EXISTS "comments_insert_active" ON public.question_comments;
CREATE POLICY "comments_insert_active"
  ON public.question_comments
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.has_active_access(auth.uid())
    AND "userEmail" = (auth.jwt() ->> 'email')
  );

REVOKE UPDATE, DELETE ON public.question_comments FROM anon, authenticated;
GRANT SELECT, INSERT ON public.question_comments TO authenticated;
