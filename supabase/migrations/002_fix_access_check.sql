-- ============================================================================
-- Migration 002: Diagnóstico e Correção de Acesso para Usuários Pagos
-- Execute no SQL Editor do Supabase Dashboard (clique + New, cole, Run)
-- ============================================================================

-- 1. Garante que as colunas necessárias existam (idempotente, não quebra nada)
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_paid          BOOLEAN     NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS expires_at       TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS trial_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_payment_id  TEXT,
  ADD COLUMN IF NOT EXISTS plan_type        TEXT        NOT NULL DEFAULT 'free';

-- 2. Backfill: corrige perfis com is_paid = TRUE mas expires_at NULL
--    (esses usuários aparecem como "não pagos" no sistema)
UPDATE public.profiles
SET
  expires_at = NOW() + INTERVAL '365 days',
  plan_type  = 'founder_elite'
WHERE is_paid = TRUE
  AND expires_at IS NULL;

-- 3. Diagnóstico: mostra o estado atual de todos os perfis
SELECT
  id,
  email,
  is_paid,
  expires_at,
  trial_expires_at,
  plan_type,
  CASE
    WHEN is_paid = TRUE AND expires_at IS NOT NULL AND expires_at > NOW() THEN '✅ Acesso ativo'
    WHEN trial_expires_at IS NOT NULL AND trial_expires_at > NOW()         THEN '🕐 Trial ativo'
    ELSE '❌ Sem acesso'
  END AS status_acesso
FROM public.profiles
ORDER BY is_paid DESC
LIMIT 50;
