import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import { MercadoPagoConfig, Payment, Preference } from 'mercadopago';
import type { Database, Json } from './lib/database.types.ts';
import {
  commentQuerySchema,
  createCommentSchema,
  createPreferenceSchema,
  createScenarioSchema,
  createSimuladoSessionSchema,
  missionIdSchema,
  missionProgressUpdateSchema,
  missionQuestionsRequestSchema,
  missionResetSchema,
  paymentStatusQuerySchema,
  processPaymentSchema,
  registerStudentSchema,
  submitAnswerSchema,
  updateSimuladoSessionSchema,
  uuidOrIdParamSchema,
  webhookMercadoPagoSchema,
} from './lib/validation.ts';
import { filterQuestionsByCriteria, shuffleQuestions } from './lib/studyProgress.ts';
import { INITIAL_PACKAGES, INITIAL_QUESTIONS, INITIAL_TAGS } from './constants.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const FOUNDER_PLAN = {
  id: 'founder_elite_1y',
  title: 'Plano Fundador Elite - Acesso 1 Ano',
  price: 120.0,
  durationDays: 365,
} as const;

// ── RATE LIMITING (Upstash Redis REST opcional + fallback em memória) ────────
interface RateBucket {
  count: number;
  resetAt: number;
}
const memoryBuckets = new Map<string, RateBucket>();

setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of memoryBuckets.entries()) {
    if (bucket.resetAt <= now) {
      memoryBuckets.delete(key);
    }
  }
}, 60_000).unref();

async function checkUpstashLimit(
  key: string,
  limit: number,
  windowSeconds: number
): Promise<{ allowed: boolean; remaining: number; resetInSec: number } | null> {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;

  try {
    const resp = await fetch(`${url.replace(/\/$/, '')}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify([
        ['INCR', key],
        ['EXPIRE', key, windowSeconds, 'NX'],
        ['TTL', key],
      ]),
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as Array<{ result?: number }>;
    const count = Number(data?.[0]?.result ?? 1);
    const ttl = Math.max(1, Number(data?.[2]?.result ?? windowSeconds));
    return {
      allowed: count <= limit,
      remaining: Math.max(0, limit - count),
      resetInSec: ttl,
    };
  } catch {
    return null;
  }
}

function createRateLimiter(options: { name: string; limit: number; windowMs: number }) {
  const windowSeconds = Math.ceil(options.windowMs / 1000);
  return async (req: Request, res: Response, next: NextFunction) => {
    const rawIp = req.ip || req.socket.remoteAddress || 'unknown';
    const authUserId = (req as Request & { authUser?: User }).authUser?.id;
    const identifier = authUserId ? `u:${authUserId}` : `ip:${rawIp}`;
    const bucketKey = `rl:${options.name}:${identifier}`;

    const upstash = await checkUpstashLimit(bucketKey, options.limit, windowSeconds);
    if (upstash) {
      res.setHeader('X-RateLimit-Limit', String(options.limit));
      res.setHeader('X-RateLimit-Remaining', String(upstash.remaining));
      if (!upstash.allowed) {
        res.setHeader('Retry-After', String(upstash.resetInSec));
        return res.status(429).json({
          error: 'Muitas requisições em sequência. Aguarde alguns instantes e tente novamente.',
        });
      }
      return next();
    }

    const now = Date.now();
    const existing = memoryBuckets.get(bucketKey);
    if (!existing || existing.resetAt <= now) {
      memoryBuckets.set(bucketKey, { count: 1, resetAt: now + options.windowMs });
      res.setHeader('X-RateLimit-Limit', String(options.limit));
      res.setHeader('X-RateLimit-Remaining', String(options.limit - 1));
      return next();
    }

    existing.count += 1;
    const remaining = Math.max(0, options.limit - existing.count);
    res.setHeader('X-RateLimit-Limit', String(options.limit));
    res.setHeader('X-RateLimit-Remaining', String(remaining));

    if (existing.count > options.limit) {
      const retryAfter = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfter));
      return res.status(429).json({
        error: 'Muitas requisições em sequência. Aguarde alguns instantes e tente novamente.',
      });
    }

    return next();
  };
}

// ── SUPABASE & MERCADO PAGO CLIENTS ──────────────────────────────────────────
function getSupabaseClients(): {
  admin: SupabaseClient<Database> | null;
  pub: SupabaseClient<Database> | null;
} {
  const supabaseUrl =
    process.env.SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    '';
  const supabaseAnonKey =
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    '';
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

  const validUrl =
    Boolean(supabaseUrl) && (supabaseUrl.startsWith('http://') || supabaseUrl.startsWith('https://'));

  const admin =
    validUrl && supabaseServiceKey
      ? createClient<Database>(supabaseUrl, supabaseServiceKey, {
          auth: { persistSession: false, autoRefreshToken: false },
        })
      : null;

  const pub =
    validUrl && supabaseAnonKey
      ? createClient<Database>(supabaseUrl, supabaseAnonKey, {
          auth: { persistSession: false, autoRefreshToken: false },
        })
      : null;

  return { admin, pub };
}

function getMpClient(): MercadoPagoConfig | null {
  const accessToken = process.env.MERCADO_PAGO_ACCESS_TOKEN || '';
  if (!accessToken) return null;
  return new MercadoPagoConfig({ accessToken });
}

function getBaseUrl(req: Request): string {
  const envUrl = process.env.APP_URL?.replace(/\/$/, '');
  if (envUrl && envUrl.startsWith('http')) {
    return envUrl;
  }
  const protoHeader = req.headers['x-forwarded-proto'];
  const proto = Array.isArray(protoHeader) ? protoHeader[0] : protoHeader || req.protocol || 'https';
  const hostHeader = req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000';
  const host = Array.isArray(hostHeader) ? hostHeader[0] : hostHeader;
  return `${proto}://${host}`;
}

interface AuthedRequest extends Request {
  authUser?: User;
  supabaseAdmin?: SupabaseClient<Database>;
  accessProfile?: {
    hasAccess: boolean;
    hasPaidAccess: boolean;
    hasTrialAccess: boolean;
    planType: string;
    expiresAt: string | null;
    trialExpiresAt: string | null;
    alunoName: string | null;
  };
}

async function resolveAuthenticatedUser(req: Request): Promise<{
  user: User | null;
  admin: SupabaseClient<Database> | null;
  errorStatus?: number;
  errorMessage?: string;
}> {
  const { admin } = getSupabaseClients();
  if (!admin) {
    return { user: null, admin: null, errorStatus: 503, errorMessage: 'Supabase não configurado no servidor.' };
  }

  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return { user: null, admin, errorStatus: 401, errorMessage: 'Sessão ausente. Faça login novamente.' };
  }

  const { data, error } = await admin.auth.getUser(token);
  if (error || !data?.user) {
    return {
      user: null,
      admin,
      errorStatus: 401,
      errorMessage: 'Sessão expirada ou inválida. Faça login novamente.',
    };
  }

  return { user: data.user, admin };
}

async function requireActiveAccess(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    const resolved = await resolveAuthenticatedUser(req);
    if (!resolved.user || !resolved.admin) {
      return res.status(resolved.errorStatus || 401).json({ error: resolved.errorMessage || 'Não autorizado.' });
    }

    const { data: profile, error: profileError } = await resolved.admin
      .from('profiles')
      .select('aluno_name, is_paid, expires_at, trial_expires_at, plan_type')
      .eq('id', resolved.user.id)
      .maybeSingle();

    if (profileError || !profile) {
      return res.status(403).json({ error: 'Perfil do aluno não encontrado ou sem assinatura ativa.' });
    }

    const now = Date.now();
    const hasPaidAccess =
      profile.is_paid === true &&
      !!profile.expires_at &&
      now < new Date(profile.expires_at).getTime();

    const hasTrialAccess =
      !!profile.trial_expires_at &&
      now < new Date(profile.trial_expires_at).getTime();

    const hasAccess = hasPaidAccess || hasTrialAccess;
    if (!hasAccess) {
      return res.status(403).json({ error: 'Assinatura expirada ou pendente. Libere seu acesso.' });
    }

    req.authUser = resolved.user;
    req.supabaseAdmin = resolved.admin;
    req.accessProfile = {
      hasAccess,
      hasPaidAccess,
      hasTrialAccess,
      planType: profile.plan_type ?? 'free',
      expiresAt: profile.expires_at ?? null,
      trialExpiresAt: profile.trial_expires_at ?? null,
      alunoName: profile.aluno_name ?? null,
    };

    return next();
  } catch (err: any) {
    console.error('Erro na validação de sessão:', err?.message || err);
    return res.status(500).json({ error: 'Erro interno ao validar acesso.' });
  }
}

function stripQuestionAnswerFields(q: any) {
  const { correctOptionId: _c, comment: _cm, ...safeFields } = q;
  return {
    ...safeFields,
    correctOptionId: '',
    comment: '',
  };
}

function isMissingRelationError(err: any): boolean {
  const code = String(err?.code || '');
  const msg = String(err?.message || '').toLowerCase();
  return code === '42P01' || code === 'PGRST205' || msg.includes('does not exist') || msg.includes('schema cache');
}

async function loadAllRawQuestions(supabaseAdmin: SupabaseClient<Database>) {
  const [qRes1, qRes2, qRes3, qRes4, qRes5] = await Promise.all([
    supabaseAdmin.from('questions').select('*').range(0, 999).order('createdAt', { ascending: false }),
    supabaseAdmin.from('questions').select('*').range(1000, 1999).order('createdAt', { ascending: false }),
    supabaseAdmin.from('questions').select('*').range(2000, 2999).order('createdAt', { ascending: false }),
    supabaseAdmin.from('questions').select('*').range(3000, 3999).order('createdAt', { ascending: false }),
    supabaseAdmin.from('questions').select('*').range(4000, 4999).order('createdAt', { ascending: false }),
  ]);

  const dbQuestions = [
    ...(qRes1.data || []),
    ...(qRes2.data || []),
    ...(qRes3.data || []),
    ...(qRes4.data || []),
    ...(qRes5.data || []),
  ];

  return (dbQuestions.length > 0 ? dbQuestions : INITIAL_QUESTIONS) as Record<string, any>[];
}

async function upsertMissionProgressServer(
  supabaseAdmin: SupabaseClient<Database>,
  userId: string,
  missionId: string,
  opts: {
    title?: string;
    filters?: Record<string, unknown>;
    addAnsweredIds?: string[];
    addSeenIds?: string[];
  }
): Promise<{ answered_question_ids: string[]; seen_question_ids: string[]; schemaPending?: boolean }> {
  const addAnswered = (opts.addAnsweredIds || []).map(String).filter(Boolean);
  const addSeen = (opts.addSeenIds || []).map(String).filter(Boolean);

  const { data: existing, error: fetchError } = await supabaseAdmin
    .from('mission_progress')
    .select('*')
    .eq('user_id', userId)
    .eq('mission_id', missionId)
    .maybeSingle();

  if (fetchError) {
    if (isMissingRelationError(fetchError)) {
      return { answered_question_ids: addAnswered, seen_question_ids: addSeen, schemaPending: true };
    }
    throw fetchError;
  }

  const nextAnswered = [
    ...new Set([...(existing?.answered_question_ids || []).map(String), ...addAnswered]),
  ];
  const nextSeen = [
    ...new Set([...(existing?.seen_question_ids || []).map(String), ...addSeen, ...addAnswered]),
  ];

  const { error: upsertError } = await supabaseAdmin
    .from('mission_progress')
    .upsert(
      {
        user_id: userId,
        mission_id: missionId,
        title: opts.title ?? existing?.title ?? null,
        filters: (opts.filters ?? existing?.filters ?? {}) as Json,
        answered_question_ids: nextAnswered,
        seen_question_ids: nextSeen,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,mission_id' }
    );

  if (upsertError && !isMissingRelationError(upsertError)) {
    throw upsertError;
  }

  if (missionId.startsWith('scenario:') && addAnswered.length > 0) {
    const scenarioId = missionId.slice('scenario:'.length);
    if (scenarioId) {
      await supabaseAdmin
        .from('training_scenarios')
        .update({ answered_question_ids: nextAnswered, updated_at: new Date().toISOString() })
        .eq('id', scenarioId)
        .eq('user_id', userId);
    }
  }

  return { answered_question_ids: nextAnswered, seen_question_ids: nextSeen };
}

interface GrantAccessParams {
  supabaseAdmin: SupabaseClient<Database>;
  userId: string;
  mpPaymentId: string;
  mpPreferenceId?: string | null;
  amount: number;
  paymentMethod?: string | null;
  statusDetail?: string | null;
  rawPayload?: unknown;
}

async function grantAnnualAccess({
  supabaseAdmin,
  userId,
  mpPaymentId,
  mpPreferenceId = null,
  amount,
  paymentMethod = null,
  statusDetail = null,
  rawPayload = null,
}: GrantAccessParams): Promise<{ alreadyProcessed: boolean; expiresAt: string }> {
  const { data: existingPayment } = await supabaseAdmin
    .from('payments')
    .select('status, granted_expires_at')
    .eq('mp_payment_id', mpPaymentId)
    .maybeSingle();

  if (existingPayment?.status === 'approved' && existingPayment.granted_expires_at) {
    return {
      alreadyProcessed: true,
      expiresAt: existingPayment.granted_expires_at,
    };
  }

  const { data: profile } = await supabaseAdmin
    .from('profiles')
    .select('expires_at, is_paid')
    .eq('id', userId)
    .maybeSingle();

  const now = new Date();
  const baseDate =
    profile?.is_paid && profile?.expires_at && new Date(profile.expires_at).getTime() > now.getTime()
      ? new Date(profile.expires_at)
      : now;

  const newExpiresAt = new Date(baseDate.getTime());
  newExpiresAt.setDate(newExpiresAt.getDate() + FOUNDER_PLAN.durationDays);
  const newExpiresIso = newExpiresAt.toISOString();

  const { error: paymentUpsertError } = await supabaseAdmin
    .from('payments')
    .upsert(
      {
        user_id: userId,
        mp_payment_id: mpPaymentId,
        mp_preference_id: mpPreferenceId,
        status: 'approved',
        status_detail: statusDetail,
        amount,
        payment_method: paymentMethod,
        paid_at: now.toISOString(),
        granted_expires_at: newExpiresIso,
        raw_payload: (rawPayload ?? null) as Json,
      },
      { onConflict: 'mp_payment_id' }
    );

  if (paymentUpsertError) {
    throw new Error(`Falha ao gravar pagamento ${mpPaymentId}: ${paymentUpsertError.message}`);
  }

  const { error: profileError } = await supabaseAdmin
    .from('profiles')
    .update({
      is_paid: true,
      expires_at: newExpiresIso,
      last_payment_id: mpPaymentId,
      plan_type: 'founder_elite',
    })
    .eq('id', userId);

  if (profileError) {
    throw new Error(`Falha ao ativar perfil ${userId}: ${profileError.message}`);
  }

  return {
    alreadyProcessed: false,
    expiresAt: newExpiresIso,
  };
}

function verifyMercadoPagoSignature(
  xSignature: string | undefined,
  xRequestId: string | undefined,
  dataId: string,
  secret: string
): boolean {
  if (!xSignature || !xRequestId || !secret) return false;

  const parts = xSignature.split(',').reduce<Record<string, string>>((acc, part) => {
    const [k, v] = part.split('=').map((s) => s.trim());
    if (k && v) acc[k] = v;
    return acc;
  }, {});

  const ts = parts.ts;
  const v1 = parts.v1;
  if (!ts || !v1) return false;

  const manifest = `id:${dataId};request-id:${xRequestId};ts:${ts};`;
  const expected = crypto.createHmac('sha256', secret).update(manifest).digest('hex');

  const expectedBuf = Buffer.from(expected, 'hex');
  const actualBuf = Buffer.from(v1, 'hex');
  if (expectedBuf.length !== actualBuf.length) return false;

  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '1mb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  const registerLimiter = createRateLimiter({ name: 'register', limit: 10, windowMs: 15 * 60 * 1000 });
  const paymentLimiter = createRateLimiter({ name: 'payment', limit: 15, windowMs: 10 * 60 * 1000 });
  const statusLimiter = createRateLimiter({ name: 'status', limit: 60, windowMs: 5 * 60 * 1000 });
  const questionsLimiter = createRateLimiter({ name: 'questions', limit: 60, windowMs: 60 * 1000 });
  const webhookLimiter = createRateLimiter({ name: 'webhook', limit: 120, windowMs: 60 * 1000 });

  // ── CONFIGURAÇÃO PÚBLICA EM RUNTIME (PARA BUILDS SEM VITE_* NO BUILD STEP) ──
  app.get('/api/public-config', statusLimiter, (_req: Request, res: Response) => {
    return res.status(200).json({
      supabaseUrl:
        process.env.VITE_SUPABASE_URL ||
        process.env.SUPABASE_URL ||
        process.env.NEXT_PUBLIC_SUPABASE_URL ||
        '',
      supabaseAnonKey:
        process.env.VITE_SUPABASE_ANON_KEY ||
        process.env.SUPABASE_ANON_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
        '',
      mercadoPagoPublicKey:
        process.env.VITE_MERCADO_PAGO_PUBLIC_KEY ||
        process.env.MERCADO_PAGO_PUBLIC_KEY ||
        process.env.NEXT_PUBLIC_MERCADO_PAGO_PUBLIC_KEY ||
        '',
    });
  });

  // ── VALIDAÇÃO DE SESSÃO E ACESSO NO SERVIDOR ───────────────────────────────
  app.get('/api/me/access', statusLimiter, async (req: Request, res: Response) => {
    try {
      const resolved = await resolveAuthenticatedUser(req);
      if (!resolved.user || !resolved.admin) {
        return res.status(resolved.errorStatus || 401).json({ error: resolved.errorMessage || 'Não autorizado.' });
      }

      const { data: profile, error } = await resolved.admin
        .from('profiles')
        .select('aluno_name, is_paid, expires_at, trial_expires_at, plan_type')
        .eq('id', resolved.user.id)
        .maybeSingle();

      if (error) {
        return res.status(500).json({ error: 'Erro ao consultar perfil do aluno.' });
      }

      if (!profile) {
        return res.status(200).json({
          hasAccess: false,
          isPaid: false,
          planType: 'free',
          expiresAt: null,
          trialExpiresAt: null,
          alunoName: null,
        });
      }

      const now = Date.now();
      const hasPaidAccess =
        profile.is_paid === true &&
        !!profile.expires_at &&
        now < new Date(profile.expires_at).getTime();

      const hasTrialAccess =
        !!profile.trial_expires_at &&
        now < new Date(profile.trial_expires_at).getTime();

      return res.status(200).json({
        hasAccess: hasPaidAccess || hasTrialAccess,
        isPaid: hasPaidAccess,
        planType: profile.plan_type ?? 'free',
        expiresAt: profile.expires_at ?? null,
        trialExpiresAt: profile.trial_expires_at ?? null,
        alunoName: profile.aluno_name ?? null,
      });
    } catch (error: any) {
      console.error('Erro em /api/me/access:', error?.message || error);
      return res.status(500).json({ error: 'Erro ao validar acesso.' });
    }
  });

  // ── BANCO DE QUESTÕES ISOLADO NO SERVIDOR (SEM GABARITO ANTES DA RESPOSTA) ──
  app.get('/api/questions', questionsLimiter, requireActiveAccess, async (req: AuthedRequest, res: Response) => {
    try {
      const supabaseAdmin = req.supabaseAdmin!;
      const [tRes, qRes1, qRes2, qRes3, qRes4, qRes5, pRes] = await Promise.all([
        supabaseAdmin.from('tags').select('*').eq('id', 'global_config').maybeSingle(),
        supabaseAdmin.from('questions').select('*').range(0, 999).order('createdAt', { ascending: false }),
        supabaseAdmin.from('questions').select('*').range(1000, 1999).order('createdAt', { ascending: false }),
        supabaseAdmin.from('questions').select('*').range(2000, 2999).order('createdAt', { ascending: false }),
        supabaseAdmin.from('questions').select('*').range(3000, 3999).order('createdAt', { ascending: false }),
        supabaseAdmin.from('questions').select('*').range(4000, 4999).order('createdAt', { ascending: false }),
        supabaseAdmin.from('packages').select('*'),
      ]);

      const dbQuestions = [
        ...(qRes1.data || []),
        ...(qRes2.data || []),
        ...(qRes3.data || []),
        ...(qRes4.data || []),
        ...(qRes5.data || []),
      ];

      const rawQuestions = dbQuestions.length > 0 ? dbQuestions : INITIAL_QUESTIONS;
      const safeQuestions = rawQuestions.map(stripQuestionAnswerFields);
      const packages = pRes.data && pRes.data.length > 0 ? pRes.data : INITIAL_PACKAGES;
      const tags = tRes.data || INITIAL_TAGS;

      return res.status(200).json({
        questions: safeQuestions,
        packages,
        tags,
      });
    } catch (error: any) {
      console.error('Erro em GET /api/questions:', error?.message || error);
      return res.status(500).json({ error: 'Erro ao carregar questões.' });
    }
  });

  // ── CORREÇÃO DE RESPOSTA NO SERVIDOR (REVELA GABARITO SOMENTE APÓS SUBMISSÃO) ──
  app.post('/api/questions/answer', questionsLimiter, requireActiveAccess, async (req: AuthedRequest, res: Response) => {
    try {
      const parsed = submitAnswerSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Dados inválidos.' });
      }

      const { questionId, selectedOptionId, missionId } = parsed.data;
      const supabaseAdmin = req.supabaseAdmin!;

      const { data: dbQuestion } = await supabaseAdmin
        .from('questions')
        .select('id, correctOptionId, comment')
        .eq('id', questionId)
        .maybeSingle();

      const fallbackQuestion = INITIAL_QUESTIONS.find((q) => String(q.id) === questionId);
      const source = dbQuestion || fallbackQuestion;

      if (!source) {
        return res.status(404).json({ error: 'Questão não encontrada.' });
      }

      const correctOptionId = String(source.correctOptionId || '').toLowerCase();
      const isCorrect = selectedOptionId.toLowerCase() === correctOptionId;

      if (missionId) {
        try {
          await upsertMissionProgressServer(supabaseAdmin, req.authUser!.id, missionId, {
            addAnsweredIds: [questionId],
            addSeenIds: [questionId],
          });
        } catch (missionErr: any) {
          console.warn('Falha não-bloqueante ao registrar progresso da missão:', missionErr?.message || missionErr);
        }
      }

      return res.status(200).json({
        isCorrect,
        correctOptionId,
        comment: source.comment || '',
      });
    } catch (error: any) {
      console.error('Erro em POST /api/questions/answer:', error?.message || error);
      return res.status(500).json({ error: 'Erro ao validar resposta.' });
    }
  });

  // ── MISSÕES SEM REPETIÇÃO (DEDUPLICAÇÃO NO BANCO + CONTROLE DE PROGRESSO) ──
  app.get('/api/missions', questionsLimiter, requireActiveAccess, async (req: AuthedRequest, res: Response) => {
    try {
      const missionIdParam = typeof req.query.missionId === 'string' ? req.query.missionId.trim() : '';
      const supabaseAdmin = req.supabaseAdmin!;

      if (missionIdParam) {
        const parsedId = missionIdSchema.safeParse(missionIdParam);
        if (!parsedId.success) {
          return res.status(400).json({ error: 'missionId inválido.' });
        }

        const { data, error } = await supabaseAdmin
          .from('mission_progress')
          .select('*')
          .eq('user_id', req.authUser!.id)
          .eq('mission_id', parsedId.data)
          .maybeSingle();

        if (error) {
          if (isMissingRelationError(error)) {
            return res.status(200).json({ progress: null, schemaPending: true });
          }
          return res.status(500).json({ error: 'Erro ao consultar progresso da missão.' });
        }
        return res.status(200).json({ progress: data || null });
      }

      const { data, error } = await supabaseAdmin
        .from('mission_progress')
        .select('*')
        .eq('user_id', req.authUser!.id)
        .order('updated_at', { ascending: false })
        .limit(30);

      if (error) {
        if (isMissingRelationError(error)) {
          return res.status(200).json({ missions: [], schemaPending: true });
        }
        return res.status(500).json({ error: 'Erro ao listar missões.' });
      }

      return res.status(200).json({ missions: data || [] });
    } catch (error: any) {
      console.error('Erro em GET /api/missions:', error?.message || error);
      return res.status(500).json({ error: 'Erro ao consultar missões.' });
    }
  });

  app.post('/api/missions/questions', questionsLimiter, requireActiveAccess, async (req: AuthedRequest, res: Response) => {
    try {
      const parsed = missionQuestionsRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Parâmetros da missão inválidos.' });
      }

      const { missionId, filters, excludeQuestionIds } = parsed.data;
      const supabaseAdmin = req.supabaseAdmin!;
      const userId = req.authUser!.id;

      const [rawQuestions, progressRes] = await Promise.all([
        loadAllRawQuestions(supabaseAdmin),
        supabaseAdmin
          .from('mission_progress')
          .select('answered_question_ids, seen_question_ids')
          .eq('user_id', userId)
          .eq('mission_id', missionId)
          .maybeSingle(),
      ]);

      let scenarioAnswered: string[] = [];
      if (missionId.startsWith('scenario:')) {
        const scenarioId = missionId.slice('scenario:'.length);
        if (scenarioId) {
          const { data: scenarioData } = await supabaseAdmin
            .from('training_scenarios')
            .select('answered_question_ids')
            .eq('id', scenarioId)
            .eq('user_id', userId)
            .maybeSingle();
          if (Array.isArray(scenarioData?.answered_question_ids)) {
            scenarioAnswered = scenarioData.answered_question_ids.map(String);
          }
        }
      }

      const dbAnswered = progressRes.data?.answered_question_ids?.map(String) || [];
      const dbSeen = progressRes.data?.seen_question_ids?.map(String) || [];

      const matching = filterQuestionsByCriteria(rawQuestions, filters);
      const matchingIds = new Set(matching.map((q: any) => String(q.id)));

      const answeredInMission = new Set<string>(
        [...dbAnswered, ...scenarioAnswered, ...excludeQuestionIds.map(String)].filter((id) =>
          matchingIds.has(id)
        )
      );
      const seenInMission = new Set<string>(
        dbSeen.filter((id) => matchingIds.has(id) && !answeredInMission.has(id))
      );

      // Exclui questões já respondidas e prioriza não-vistas na mesma missão
      const neverSeenPool = matching.filter(
        (q: any) => !answeredInMission.has(String(q.id)) && !seenInMission.has(String(q.id))
      );
      const seenUnansweredPool = matching.filter(
        (q: any) => !answeredInMission.has(String(q.id)) && seenInMission.has(String(q.id))
      );

      const candidatePool = neverSeenPool.length > 0 ? neverSeenPool : seenUnansweredPool;
      const rawLimit = filters?.limit !== undefined ? Number(filters.limit) : NaN;
      const shuffled = shuffleQuestions(candidatePool);
      const batch = Number.isInteger(rawLimit) && rawLimit > 0 ? shuffled.slice(0, rawLimit) : shuffled;

      const totalMatching = matching.length;
      const completedCount = answeredInMission.size;
      const remainingCount = Math.max(0, totalMatching - completedCount);

      return res.status(200).json({
        missionId,
        questions: batch.map(stripQuestionAnswerFields),
        totalMatching,
        completedCount,
        remainingCount,
        exhausted: totalMatching > 0 && remainingCount === 0,
        schemaPending: Boolean(progressRes.error && isMissingRelationError(progressRes.error)),
      });
    } catch (error: any) {
      console.error('Erro em POST /api/missions/questions:', error?.message || error);
      return res.status(500).json({ error: 'Erro ao montar questões da missão.' });
    }
  });

  app.post('/api/missions/progress', questionsLimiter, requireActiveAccess, async (req: AuthedRequest, res: Response) => {
    try {
      const parsed = missionProgressUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Dados de progresso inválidos.' });
      }

      const result = await upsertMissionProgressServer(req.supabaseAdmin!, req.authUser!.id, parsed.data.missionId, {
        title: parsed.data.title,
        filters: parsed.data.filters,
        addAnsweredIds: parsed.data.answeredQuestionIds,
        addSeenIds: parsed.data.seenQuestionIds,
      });

      return res.status(200).json({ progress: result });
    } catch (error: any) {
      console.error('Erro em POST /api/missions/progress:', error?.message || error);
      return res.status(500).json({ error: 'Erro ao salvar progresso da missão.' });
    }
  });

  app.post('/api/missions/reset', questionsLimiter, requireActiveAccess, async (req: AuthedRequest, res: Response) => {
    try {
      const parsed = missionResetSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'missionId inválido.' });
      }

      const missionId = parsed.data.missionId;
      const userId = req.authUser!.id;
      const supabaseAdmin = req.supabaseAdmin!;

      const { error } = await supabaseAdmin
        .from('mission_progress')
        .delete()
        .eq('user_id', userId)
        .eq('mission_id', missionId);

      if (error && !isMissingRelationError(error)) {
        return res.status(500).json({ error: 'Erro ao reiniciar missão.' });
      }

      if (missionId.startsWith('scenario:')) {
        const scenarioId = missionId.slice('scenario:'.length);
        if (scenarioId) {
          await supabaseAdmin
            .from('training_scenarios')
            .update({ answered_question_ids: [], last_question_index: 0 })
            .eq('id', scenarioId)
            .eq('user_id', userId);
        }
      }

      return res.status(200).json({ reset: true, missionId });
    } catch (error: any) {
      console.error('Erro em POST /api/missions/reset:', error?.message || error);
      return res.status(500).json({ error: 'Erro ao reiniciar missão.' });
    }
  });

  app.delete('/api/missions/:missionId', questionsLimiter, requireActiveAccess, async (req: AuthedRequest, res: Response) => {
    try {
      let rawMissionId = String(req.params.missionId || '');
      try {
        rawMissionId = decodeURIComponent(rawMissionId);
      } catch {
        // keep raw string if malformed URI component
      }
      const parsedId = missionIdSchema.safeParse(rawMissionId);
      if (!parsedId.success) {
        return res.status(400).json({ error: 'missionId inválido.' });
      }

      const missionId = parsedId.data;
      const userId = req.authUser!.id;
      const supabaseAdmin = req.supabaseAdmin!;

      const { error } = await supabaseAdmin
        .from('mission_progress')
        .delete()
        .eq('user_id', userId)
        .eq('mission_id', missionId);

      if (error && !isMissingRelationError(error)) {
        return res.status(500).json({ error: 'Erro ao reiniciar missão.' });
      }

      if (missionId.startsWith('scenario:')) {
        const scenarioId = missionId.slice('scenario:'.length);
        if (scenarioId) {
          await supabaseAdmin
            .from('training_scenarios')
            .update({ answered_question_ids: [], last_question_index: 0 })
            .eq('id', scenarioId)
            .eq('user_id', userId);
        }
      }

      return res.status(200).json({ reset: true, missionId });
    } catch (error: any) {
      console.error('Erro em DELETE /api/missions/:missionId:', error?.message || error);
      return res.status(500).json({ error: 'Erro ao reiniciar missão.' });
    }
  });

  // ── SESSÕES DE SIMULADO (RETOMADA EXATA DE PROGRESSO, RESPOSTAS E TEMPO) ──
  app.get('/api/simulado-sessions', questionsLimiter, requireActiveAccess, async (req: AuthedRequest, res: Response) => {
    try {
      const supabaseAdmin = req.supabaseAdmin!;
      const userId = req.authUser!.id;
      const examId = typeof req.query.examId === 'string' ? req.query.examId.trim() : '';
      const rawStatus = typeof req.query.status === 'string' ? req.query.status.trim() : 'in_progress';
      const status: 'in_progress' | 'completed' | 'abandoned' | 'all' =
        rawStatus === 'completed' || rawStatus === 'abandoned' || rawStatus === 'all'
          ? rawStatus
          : 'in_progress';

      let query = supabaseAdmin
        .from('simulado_sessions')
        .select('*')
        .eq('user_id', userId)
        .order('updated_at', { ascending: false });

      if (examId) {
        query = query.eq('exam_id', examId);
      }
      if (status !== 'all') {
        query = query.eq('status', status);
      }

      const { data, error } = await query.limit(20);
      if (error) {
        if (isMissingRelationError(error)) {
          return res.status(200).json({ session: null, sessions: [], revealedAnswers: {}, schemaPending: true });
        }
        return res.status(500).json({ error: 'Erro ao carregar sessões de simulado.' });
      }

      const sessions = data || [];
      if (examId) {
        const activeSession = sessions[0] || null;
        const revealedAnswers: Record<string, { correctOptionId: string; comment: string }> = {};

        if (activeSession && activeSession.answers && typeof activeSession.answers === 'object') {
          const answeredIds = Object.keys(activeSession.answers as Record<string, unknown>);
          if (answeredIds.length > 0) {
            const { data: qRows } = await supabaseAdmin
              .from('questions')
              .select('id, correctOptionId, comment')
              .in('id', answeredIds);

            for (const qId of answeredIds) {
              const row = qRows?.find((r) => String(r.id) === String(qId))
                || INITIAL_QUESTIONS.find((q) => String(q.id) === String(qId));
              if (row) {
                revealedAnswers[String(qId)] = {
                  correctOptionId: String(row.correctOptionId || '').toLowerCase(),
                  comment: String(row.comment || ''),
                };
              }
            }
          }
        }

        return res.status(200).json({ session: activeSession, revealedAnswers });
      }

      return res.status(200).json({ sessions });
    } catch (error: any) {
      console.error('Erro em GET /api/simulado-sessions:', error?.message || error);
      return res.status(500).json({ error: 'Erro ao consultar simulados em andamento.' });
    }
  });

  app.post('/api/simulado-sessions', questionsLimiter, requireActiveAccess, async (req: AuthedRequest, res: Response) => {
    try {
      const parsed = createSimuladoSessionSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Dados do simulado inválidos.' });
      }

      const { examId, title, questionIds, durationSeconds, config, forceRestart } = parsed.data;
      const supabaseAdmin = req.supabaseAdmin!;
      const userId = req.authUser!.id;

      const { data: existing, error: existingErr } = await supabaseAdmin
        .from('simulado_sessions')
        .select('*')
        .eq('user_id', userId)
        .eq('exam_id', examId)
        .eq('status', 'in_progress')
        .maybeSingle();

      if (existingErr && isMissingRelationError(existingErr)) {
        return res.status(200).json({
          session: {
            id: `local_${examId}_${Date.now()}`,
            user_id: userId,
            exam_id: examId,
            title,
            status: 'in_progress',
            config,
            question_ids: questionIds,
            current_index: 0,
            answers: {},
            duration_seconds: durationSeconds,
            elapsed_seconds: 0,
            remaining_seconds: durationSeconds > 0 ? durationSeconds : null,
            started_at: new Date().toISOString(),
            completed_at: null,
            updated_at: new Date().toISOString(),
          },
          schemaPending: true,
        });
      }

      if (existing && !forceRestart) {
        const revealedAnswers: Record<string, { correctOptionId: string; comment: string }> = {};
        if (existing.answers && typeof existing.answers === 'object') {
          const answeredIds = Object.keys(existing.answers as Record<string, unknown>);
          if (answeredIds.length > 0) {
            const { data: qRows } = await supabaseAdmin
              .from('questions')
              .select('id, correctOptionId, comment')
              .in('id', answeredIds);

            for (const qId of answeredIds) {
              const row = qRows?.find((r) => String(r.id) === String(qId))
                || INITIAL_QUESTIONS.find((q) => String(q.id) === String(qId));
              if (row) {
                revealedAnswers[String(qId)] = {
                  correctOptionId: String(row.correctOptionId || '').toLowerCase(),
                  comment: String(row.comment || ''),
                };
              }
            }
          }
        }
        return res.status(200).json({ session: existing, resumed: true, revealedAnswers });
      }

      if (existing && forceRestart) {
        await supabaseAdmin
          .from('simulado_sessions')
          .update({ status: 'abandoned', completed_at: new Date().toISOString() })
          .eq('id', existing.id)
          .eq('user_id', userId);
      }

      const { data: created, error: insertErr } = await supabaseAdmin
        .from('simulado_sessions')
        .insert([
          {
            user_id: userId,
            exam_id: examId,
            title,
            status: 'in_progress',
            config: config as Json,
            question_ids: questionIds,
            current_index: 0,
            answers: {} as Json,
            duration_seconds: durationSeconds,
            elapsed_seconds: 0,
            remaining_seconds: durationSeconds > 0 ? durationSeconds : null,
          },
        ])
        .select('*')
        .single();

      if (insertErr) {
        return res.status(500).json({ error: 'Erro ao iniciar sessão do simulado.' });
      }

      return res.status(201).json({ session: created, resumed: false });
    } catch (error: any) {
      console.error('Erro em POST /api/simulado-sessions:', error?.message || error);
      return res.status(500).json({ error: 'Erro ao criar sessão do simulado.' });
    }
  });

  app.patch('/api/simulado-sessions/:id', questionsLimiter, requireActiveAccess, async (req: AuthedRequest, res: Response) => {
    try {
      const parsedId = uuidOrIdParamSchema.safeParse(req.params.id);
      if (!parsedId.success) {
        return res.status(400).json({ error: 'Identificador de sessão inválido.' });
      }

      const parsedBody = updateSimuladoSessionSchema.safeParse(req.body);
      if (!parsedBody.success) {
        return res.status(400).json({ error: parsedBody.error.issues[0]?.message || 'Dados de atualização inválidos.' });
      }

      const supabaseAdmin = req.supabaseAdmin!;
      const userId = req.authUser!.id;
      const sessionId = parsedId.data;

      const { data: current, error: fetchErr } = await supabaseAdmin
        .from('simulado_sessions')
        .select('*')
        .eq('id', sessionId)
        .eq('user_id', userId)
        .maybeSingle();

      if (fetchErr) {
        if (isMissingRelationError(fetchErr)) {
          return res.status(200).json({ session: null, schemaPending: true });
        }
        return res.status(500).json({ error: 'Erro ao localizar sessão do simulado.' });
      }

      if (!current) {
        return res.status(404).json({ error: 'Sessão do simulado não encontrada.' });
      }

      const updatePayload: Database['public']['Tables']['simulado_sessions']['Update'] = {
        updated_at: new Date().toISOString(),
      };

      if (parsedBody.data.currentIndex !== undefined) {
        const maxIdx = Math.max(0, (current.question_ids?.length || 1) - 1);
        updatePayload.current_index = Math.min(parsedBody.data.currentIndex, maxIdx);
      }

      if (parsedBody.data.answers !== undefined) {
        const existingAnswers =
          current.answers && typeof current.answers === 'object' && !Array.isArray(current.answers)
            ? (current.answers as Record<string, unknown>)
            : {};
        updatePayload.answers = {
          ...existingAnswers,
          ...parsedBody.data.answers,
        } as Json;
      }

      if (parsedBody.data.elapsedSeconds !== undefined) {
        updatePayload.elapsed_seconds = parsedBody.data.elapsedSeconds;
      }

      if (parsedBody.data.remainingSeconds !== undefined) {
        updatePayload.remaining_seconds = parsedBody.data.remainingSeconds;
      }

      if (parsedBody.data.status !== undefined) {
        updatePayload.status = parsedBody.data.status;
        if (parsedBody.data.status !== 'in_progress') {
          updatePayload.completed_at = parsedBody.data.completedAt || new Date().toISOString();
        }
      }

      const { data: updated, error: updateErr } = await supabaseAdmin
        .from('simulado_sessions')
        .update(updatePayload)
        .eq('id', sessionId)
        .eq('user_id', userId)
        .select('*')
        .single();

      if (updateErr) {
        return res.status(500).json({ error: 'Erro ao salvar progresso do simulado.' });
      }

      return res.status(200).json({ session: updated });
    } catch (error: any) {
      console.error('Erro em PATCH /api/simulado-sessions/:id:', error?.message || error);
      return res.status(500).json({ error: 'Erro ao salvar progresso do simulado.' });
    }
  });

  // ── CENÁRIOS DE TREINO ISOLADOS POR USUÁRIO NO SERVIDOR ────────────────────
  app.get('/api/scenarios', questionsLimiter, requireActiveAccess, async (req: AuthedRequest, res: Response) => {
    try {
      const limitParam = req.query.limit ? Number(req.query.limit) : 20;
      const safeLimit = Number.isInteger(limitParam) && limitParam > 0 && limitParam <= 50 ? limitParam : 20;

      const { data, error } = await req.supabaseAdmin!
        .from('training_scenarios')
        .select('*')
        .eq('user_id', req.authUser!.id)
        .order('updated_at', { ascending: false })
        .limit(safeLimit);

      if (error) {
        return res.status(500).json({ error: 'Erro ao listar treinos salvos.' });
      }
      return res.status(200).json({ scenarios: data || [] });
    } catch (error: any) {
      console.error('Erro em GET /api/scenarios:', error?.message || error);
      return res.status(500).json({ error: 'Erro ao listar treinos salvos.' });
    }
  });

  app.post('/api/scenarios', questionsLimiter, requireActiveAccess, async (req: AuthedRequest, res: Response) => {
    try {
      const parsed = createScenarioSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Dados de treino inválidos.' });
      }

      const { data, error } = await req.supabaseAdmin!
        .from('training_scenarios')
        .insert([
          {
            user_id: req.authUser!.id,
            title: parsed.data.title,
            filters: parsed.data.filters,
            answered_question_ids: parsed.data.answered_question_ids,
            last_question_index: parsed.data.last_question_index,
          },
        ])
        .select('*')
        .single();

      if (error) {
        return res.status(500).json({ error: 'Erro ao salvar cenário de treino.' });
      }
      return res.status(201).json({ scenario: data });
    } catch (error: any) {
      console.error('Erro em POST /api/scenarios:', error?.message || error);
      return res.status(500).json({ error: 'Erro ao salvar cenário de treino.' });
    }
  });

  app.delete('/api/scenarios/:id', questionsLimiter, requireActiveAccess, async (req: AuthedRequest, res: Response) => {
    try {
      const parsedId = uuidOrIdParamSchema.safeParse(req.params.id);
      if (!parsedId.success) {
        return res.status(400).json({ error: 'Identificador de treino inválido.' });
      }

      const { error } = await req.supabaseAdmin!
        .from('training_scenarios')
        .delete()
        .eq('id', parsedId.data)
        .eq('user_id', req.authUser!.id);

      if (error) {
        return res.status(500).json({ error: 'Erro ao remover cenário de treino.' });
      }
      return res.status(200).json({ deleted: true });
    } catch (error: any) {
      console.error('Erro em DELETE /api/scenarios/:id:', error?.message || error);
      return res.status(500).json({ error: 'Erro ao remover cenário de treino.' });
    }
  });

  // ── COMENTÁRIOS (BIZUS) AUTENTICADOS NO SERVIDOR ───────────────────────────
  app.get('/api/comments', questionsLimiter, requireActiveAccess, async (req: AuthedRequest, res: Response) => {
    try {
      const parsed = commentQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Parâmetro questionId obrigatório.' });
      }

      const { data, error } = await req.supabaseAdmin!
        .from('question_comments')
        .select('*')
        .eq('questionId', parsed.data.questionId)
        .not('id', 'like', 'bizu_%')
        .not('id', 'like', 'fav_%')
        .order('likes', { ascending: false })
        .limit(20);

      if (error) {
        return res.status(500).json({ error: 'Erro ao carregar comentários.' });
      }
      return res.status(200).json({ comments: data || [] });
    } catch (error: any) {
      console.error('Erro em GET /api/comments:', error?.message || error);
      return res.status(500).json({ error: 'Erro ao carregar comentários.' });
    }
  });

  app.post('/api/comments', questionsLimiter, requireActiveAccess, async (req: AuthedRequest, res: Response) => {
    try {
      const parsed = createCommentSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Comentário inválido.' });
      }

      const comment = {
        id: `comm_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
        questionId: parsed.data.questionId,
        userEmail: req.authUser!.email || 'operador',
        text: parsed.data.text,
        likes: 0,
        createdAt: Date.now(),
      };

      const { error } = await req.supabaseAdmin!.from('question_comments').insert([comment]);
      if (error) {
        return res.status(500).json({ error: 'Erro ao salvar comentário.' });
      }
      return res.status(201).json({ comment });
    } catch (error: any) {
      console.error('Erro em POST /api/comments:', error?.message || error);
      return res.status(500).json({ error: 'Erro ao salvar comentário.' });
    }
  });

  app.post('/api/comments/:id/like', questionsLimiter, requireActiveAccess, async (req: AuthedRequest, res: Response) => {
    try {
      const parsedId = uuidOrIdParamSchema.safeParse(req.params.id);
      if (!parsedId.success) {
        return res.status(400).json({ error: 'Identificador de comentário inválido.' });
      }

      const { data: existing } = await req.supabaseAdmin!
        .from('question_comments')
        .select('id, likes')
        .eq('id', parsedId.data)
        .maybeSingle();

      if (!existing) {
        return res.status(404).json({ error: 'Comentário não encontrado.' });
      }

      const { error } = await req.supabaseAdmin!
        .from('question_comments')
        .update({ likes: (existing.likes || 0) + 1 })
        .eq('id', parsedId.data);

      if (error) {
        return res.status(500).json({ error: 'Erro ao curtir comentário.' });
      }
      return res.status(200).json({ likes: (existing.likes || 0) + 1 });
    } catch (error: any) {
      console.error('Erro em POST /api/comments/:id/like:', error?.message || error);
      return res.status(500).json({ error: 'Erro ao curtir comentário.' });
    }
  });

  // ── CADASTRO, CHECKOUT E PAGAMENTO MERCADO PAGO (VALIDADO COM ZOD) ─────────
  app.post('/api/register_student', registerLimiter, async (req: Request, res: Response) => {
    try {
      const parsed = registerStudentSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Dados de cadastro inválidos.' });
      }

      const { name: cleanName, email: cleanEmail, password: cleanPassword, isTrial } = parsed.data;
      const { admin: supabaseAdmin, pub: supabasePublic } = getSupabaseClients();

      if (!supabaseAdmin || !supabasePublic) {
        if (isTrial) {
          return res.status(200).json({
            success: true,
            userId: `demo_${cleanEmail.replace(/[^a-z0-9]/g, '_')}`,
            isTrial: true,
          });
        }
        return res.status(503).json({
          error:
            'Supabase não configurado no servidor. Defina VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY e SUPABASE_SERVICE_ROLE_KEY nas configurações.',
        });
      }

      const { data: existingProfile } = await supabaseAdmin
        .from('profiles')
        .select('id, is_paid, expires_at, trial_expires_at')
        .eq('email', cleanEmail)
        .maybeSingle();

      if (existingProfile) {
        const { data: signInData, error: signInError } = await supabasePublic.auth.signInWithPassword({
          email: cleanEmail,
          password: cleanPassword,
        });

        if (signInError || !signInData.user) {
          return res.status(401).json({
            error:
              'Este e-mail já está cadastrado. Informe a senha correta da sua conta ou faça login na Área do Aluno.',
          });
        }

        const now = Date.now();
        const hasPaid =
          existingProfile.is_paid === true &&
          !!existingProfile.expires_at &&
          now < new Date(existingProfile.expires_at).getTime();

        if (hasPaid) {
          return res.status(200).json({
            success: true,
            alreadyPaid: true,
            userId: existingProfile.id,
            message: 'Conta com acesso Fundador Elite ativo. Faça login na Área do Aluno.',
          });
        }

        if (isTrial) {
          return res.status(400).json({
            error: 'O período de teste de 3 dias é exclusivo para novos cadastros.',
          });
        }

        return res.status(200).json({
          success: true,
          userId: existingProfile.id,
          existingAccount: true,
        });
      }

      const { data: authUser, error: authError } = await supabaseAdmin.auth.admin.createUser({
        email: cleanEmail,
        password: cleanPassword,
        email_confirm: true,
        user_metadata: { full_name: cleanName },
      });

      if (authError || !authUser.user) {
        if (
          authError?.message.includes('already been registered') ||
          authError?.message.includes('already exists')
        ) {
          return res.status(400).json({ error: 'Este e-mail já está em uso. Faça login na Área do Aluno.' });
        }
        return res.status(400).json({ error: authError?.message || 'Erro ao criar conta.' });
      }

      const userId = authUser.user.id;
      let trialExpiryDate: string | null = null;
      if (isTrial) {
        const expiry = new Date();
        expiry.setDate(expiry.getDate() + 3);
        trialExpiryDate = expiry.toISOString();
      }

      const { error: profileError } = await supabaseAdmin.from('profiles').upsert(
        {
          id: userId,
          email: cleanEmail,
          aluno_name: cleanName,
          is_paid: false,
          trial_expires_at: trialExpiryDate,
          plan_type: isTrial ? 'trial' : 'free',
        },
        { onConflict: 'id' }
      );

      if (profileError) {
        console.error('Erro ao salvar em profiles:', profileError.message);
        await supabaseAdmin.auth.admin.deleteUser(userId);
        return res.status(500).json({ error: 'Erro ao criar perfil do estudante.' });
      }

      return res.status(200).json({
        success: true,
        userId,
        isTrial,
      });
    } catch (error: any) {
      console.error('Erro em register_student:', error?.message || error);
      return res.status(500).json({ error: 'Erro interno ao processar cadastro.' });
    }
  });

  app.post('/api/create_preference', paymentLimiter, async (req: Request, res: Response) => {
    try {
      const parsed = createPreferenceSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Dados inválidos.' });
      }

      const { email, userId } = parsed.data;
      const client = getMpClient();
      if (!client) {
        return res.status(503).json({
          error:
            'MERCADO_PAGO_ACCESS_TOKEN não configurado no servidor. Configure nas variáveis de ambiente do projeto.',
        });
      }

      const { admin: supabaseAdmin } = getSupabaseClients();
      if (supabaseAdmin) {
        const { data: profile } = await supabaseAdmin
          .from('profiles')
          .select('id')
          .eq('id', userId)
          .maybeSingle();

        if (!profile) {
          return res.status(404).json({ error: 'Perfil do aluno não encontrado.' });
        }
      }

      const baseUrl = getBaseUrl(req);
      const isHttps = baseUrl.startsWith('https://');
      const preference = new Preference(client);

      const result = await preference.create({
        body: {
          items: [
            {
              id: FOUNDER_PLAN.id,
              title: FOUNDER_PLAN.title,
              quantity: 1,
              unit_price: FOUNDER_PLAN.price,
              currency_id: 'BRL',
            },
          ],
          payer: {
            email,
          },
          external_reference: userId,
          metadata: {
            user_id: userId,
            plan_id: FOUNDER_PLAN.id,
          },
          ...(isHttps ? { notification_url: `${baseUrl}/api/webhook_mercadopago` } : {}),
          back_urls: {
            success: `${baseUrl}/`,
            failure: `${baseUrl}/`,
            pending: `${baseUrl}/`,
          },
          auto_return: 'approved',
        },
      });

      return res.status(200).json({ id: result.id });
    } catch (error: any) {
      console.error('Erro em create_preference:', error?.message || error);
      return res.status(500).json({ error: error?.message || 'Erro ao criar preferência de pagamento' });
    }
  });

  app.post('/api/process_payment', paymentLimiter, async (req: Request, res: Response) => {
    try {
      const parsed = processPaymentSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Dados do pagamento inválidos.' });
      }

      const { formData, userId } = parsed.data;
      const requestedAmount = Number(formData.transaction_amount);
      if (Number.isNaN(requestedAmount) || Math.abs(requestedAmount - FOUNDER_PLAN.price) > 0.01) {
        return res.status(400).json({
          error: `Valor inválido. O Plano Fundador Elite custa R$ ${FOUNDER_PLAN.price.toFixed(2)}.`,
        });
      }

      const { admin: supabaseAdmin } = getSupabaseClients();
      if (!supabaseAdmin) {
        return res.status(503).json({ error: 'Supabase não configurado no servidor.' });
      }

      const client = getMpClient();
      if (!client) {
        return res.status(503).json({ error: 'MERCADO_PAGO_ACCESS_TOKEN não configurado no servidor.' });
      }

      const { data: profile } = await supabaseAdmin
        .from('profiles')
        .select('id, email')
        .eq('id', userId)
        .maybeSingle();

      if (!profile) {
        return res.status(404).json({ error: 'Perfil do aluno não encontrado.' });
      }

      const baseUrl = getBaseUrl(req);
      const isHttps = baseUrl.startsWith('https://');
      const payment = new Payment(client);

      const paymentBody: Record<string, any> = {
        transaction_amount: FOUNDER_PLAN.price,
        description: FOUNDER_PLAN.title,
        payment_method_id: formData.payment_method_id,
        payer: {
          email: formData.payer?.email || profile.email,
          ...(formData.payer?.identification ? { identification: formData.payer.identification } : {}),
        },
        external_reference: userId,
        metadata: {
          user_id: userId,
          plan_id: FOUNDER_PLAN.id,
        },
        ...(isHttps ? { notification_url: `${baseUrl}/api/webhook_mercadopago` } : {}),
      };

      if (formData.token) paymentBody.token = formData.token;
      if (formData.installments) paymentBody.installments = Number(formData.installments);
      if (formData.issuer_id) paymentBody.issuer_id = Number(formData.issuer_id);

      const result = await payment.create({
        body: paymentBody,
        requestOptions: {
          idempotencyKey: `${userId}-${Date.now()}`,
        },
      });

      const rawData = result as any;
      const paymentData = rawData.api_response?.string_to_json || rawData;
      const mpPaymentId = String(paymentData.id || '');
      const currentStatus = String(paymentData.status || 'pending');
      const paymentMethod = String(paymentData.payment_method_id || formData.payment_method_id || '');

      if (mpPaymentId) {
        if (currentStatus === 'approved') {
          await grantAnnualAccess({
            supabaseAdmin,
            userId,
            mpPaymentId,
            amount: FOUNDER_PLAN.price,
            paymentMethod,
            statusDetail: paymentData.status_detail || null,
            rawPayload: paymentData,
          });
        } else {
          await supabaseAdmin.from('payments').upsert(
            {
              user_id: userId,
              mp_payment_id: mpPaymentId,
              status: currentStatus,
              status_detail: paymentData.status_detail || null,
              amount: FOUNDER_PLAN.price,
              payment_method: paymentMethod,
              raw_payload: paymentData as Json,
            },
            { onConflict: 'mp_payment_id' }
          );
        }
      }

      const txData = paymentData.point_of_interaction?.transaction_data;

      return res.status(200).json({
        id: mpPaymentId,
        status: currentStatus,
        status_detail: paymentData.status_detail || null,
        payment_method_id: paymentMethod,
        pix: txData
          ? {
              qr_code: txData.qr_code || null,
              qr_code_base64: txData.qr_code_base64 || null,
              ticket_url: txData.ticket_url || null,
            }
          : null,
      });
    } catch (error: any) {
      console.error('Erro em process_payment:', error?.message || error);
      if (error?.api_response?.string_to_json) {
        return res.status(400).json(error.api_response.string_to_json);
      }
      return res.status(500).json({
        error: error?.message || 'Erro interno ao processar pagamento',
        status: 'error',
      });
    }
  });

  app.get('/api/payment_status', statusLimiter, async (req: Request, res: Response) => {
    try {
      const parsed = paymentStatusQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Parâmetro paymentId inválido.' });
      }

      const { paymentId } = parsed.data;
      const { admin: supabaseAdmin } = getSupabaseClients();
      if (!supabaseAdmin) {
        return res.status(200).json({ status: 'pending', isPaid: false });
      }

      const { data: localPayment } = await supabaseAdmin
        .from('payments')
        .select('user_id, status, status_detail')
        .eq('mp_payment_id', paymentId)
        .maybeSingle();

      if (localPayment?.status === 'approved') {
        return res.status(200).json({
          status: 'approved',
          status_detail: localPayment.status_detail,
          isPaid: true,
        });
      }

      const client = getMpClient();
      if (!client) {
        return res.status(503).json({ error: 'MERCADO_PAGO_ACCESS_TOKEN não configurado.' });
      }

      const mpPayment = (await new Payment(client).get({ id: paymentId })) as any;
      const status = String(mpPayment.status || 'pending');
      const userId = String(mpPayment.metadata?.user_id || mpPayment.external_reference || localPayment?.user_id || '');

      if (status === 'approved' && userId && Number(mpPayment.transaction_amount) >= FOUNDER_PLAN.price) {
        await grantAnnualAccess({
          supabaseAdmin,
          userId,
          mpPaymentId: String(mpPayment.id),
          amount: Number(mpPayment.transaction_amount),
          paymentMethod: mpPayment.payment_method_id || null,
          statusDetail: mpPayment.status_detail || null,
          rawPayload: mpPayment,
        });
        return res.status(200).json({
          status: 'approved',
          status_detail: mpPayment.status_detail || null,
          isPaid: true,
        });
      }

      return res.status(200).json({
        status,
        status_detail: mpPayment.status_detail || null,
        isPaid: false,
      });
    } catch (error: any) {
      console.error('Erro em payment_status:', error?.message || error);
      return res.status(500).json({ error: 'Erro ao consultar status do pagamento.' });
    }
  });

  app.post('/api/webhook_mercadopago', webhookLimiter, async (req: Request, res: Response) => {
    try {
      const parsedBody = webhookMercadoPagoSchema.safeParse(req.body ?? {});
      if (!parsedBody.success) {
        return res.status(400).json({ error: 'Payload de webhook inválido.' });
      }

      const body = parsedBody.data;
      const topic = body.type || body.topic || String(req.query.topic || '');
      const dataId = String(body.data?.id || req.query['data.id'] || req.query.id || '');

      if (!dataId || !/^[a-zA-Z0-9_-]{1,64}$/.test(dataId)) {
        return res.status(200).json({ received: true, ignored: 'Sem data.id válido' });
      }

      const webhookSecret = process.env.MERCADO_PAGO_WEBHOOK_SECRET || '';
      if (webhookSecret) {
        const xSignature = req.get('x-signature');
        const xRequestId = req.get('x-request-id');
        const valid = verifyMercadoPagoSignature(xSignature, xRequestId, dataId, webhookSecret);
        if (!valid) {
          console.warn('Assinatura de webhook Mercado Pago inválida.');
          return res.status(401).json({ error: 'Assinatura inválida' });
        }
      }

      if (topic && topic !== 'payment') {
        return res.status(200).json({ received: true, ignored: `Tópico ${topic}` });
      }

      const client = getMpClient();
      const { admin: supabaseAdmin } = getSupabaseClients();
      if (!client || !supabaseAdmin) {
        return res.status(503).json({ error: 'Servidor sem credenciais configuradas.' });
      }

      const mpPayment = (await new Payment(client).get({ id: dataId })) as any;
      const mpPaymentId = String(mpPayment.id || dataId);
      const status = String(mpPayment.status || '');
      const amount = Number(mpPayment.transaction_amount || 0);
      const currency = String(mpPayment.currency_id || 'BRL');
      const userId = String(mpPayment.metadata?.user_id || mpPayment.external_reference || '');

      if (!userId) {
        return res.status(200).json({ received: true, warning: 'Sem userId associado' });
      }

      if (status === 'approved') {
        if (amount < FOUNDER_PLAN.price || currency !== 'BRL') {
          return res.status(400).json({ error: 'Valor ou moeda inválidos' });
        }

        const result = await grantAnnualAccess({
          supabaseAdmin,
          userId,
          mpPaymentId,
          amount,
          paymentMethod: mpPayment.payment_method_id || null,
          statusDetail: mpPayment.status_detail || null,
          rawPayload: mpPayment,
        });

        return res.status(200).json({ received: true, ...result });
      }

      await supabaseAdmin.from('payments').upsert(
        {
          user_id: userId,
          mp_payment_id: mpPaymentId,
          status,
          status_detail: mpPayment.status_detail || null,
          amount,
          payment_method: mpPayment.payment_method_id || null,
          raw_payload: mpPayment as Json,
        },
        { onConflict: 'mp_payment_id' }
      );

      if (status === 'refunded' || status === 'charged_back') {
        await supabaseAdmin
          .from('profiles')
          .update({
            is_paid: false,
            expires_at: new Date().toISOString(),
            plan_type: 'refunded',
          })
          .eq('id', userId)
          .eq('last_payment_id', mpPaymentId);
      }

      return res.status(200).json({ received: true, status });
    } catch (error: any) {
      console.error('Erro no webhook Mercado Pago:', error?.message || error);
      return res.status(500).json({ error: 'Erro interno no processamento do webhook' });
    }
  });

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Endpoint não encontrado' });
  });

  const distDir = path.resolve(__dirname, 'dist');
  const isProd = process.env.NODE_ENV === 'production' || !fs.existsSync(path.resolve(__dirname, 'index.html'));
  const staticRoot = isProd ? distDir : path.resolve(__dirname, 'public');

  const seoTextFiles: Array<{ route: string; file: string; contentType: string }> = [
    { route: '/robots.txt', file: 'robots.txt', contentType: 'text/plain; charset=utf-8' },
    { route: '/sitemap.xml', file: 'sitemap.xml', contentType: 'application/xml; charset=utf-8' },
    { route: '/llms.txt', file: 'llms.txt', contentType: 'text/plain; charset=utf-8' },
    { route: '/llms-full.txt', file: 'llms-full.txt', contentType: 'text/plain; charset=utf-8' },
    { route: '/manifest.webmanifest', file: 'manifest.webmanifest', contentType: 'application/manifest+json; charset=utf-8' },
  ];

  for (const item of seoTextFiles) {
    app.get(item.route, (_req: Request, res: Response, next: NextFunction) => {
      const filePath = path.join(staticRoot, item.file);
      if (!fs.existsSync(filePath)) return next();
      let content = fs.readFileSync(filePath, 'utf-8');
      const configuredOrigin = (process.env.APP_URL || '').trim().replace(/\/$/, '');
      if (configuredOrigin && configuredOrigin.startsWith('http')) {
        content = content.replaceAll('https://projetoselva.com.br', configuredOrigin);
      }
      res.setHeader('Content-Type', item.contentType);
      res.setHeader('Cache-Control', 'public, max-age=3600');
      return res.status(200).send(content);
    });
  }

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.use((req: Request, res: Response, next: NextFunction) => {
      if (req.method !== 'GET') return next();
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
