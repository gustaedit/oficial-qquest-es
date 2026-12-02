import type { SupabaseClient, User } from '@supabase/supabase-js';
import type { Database } from '../../../lib/database.types';
import { supabaseAdmin } from './supabaseAdmin';

export interface NetlifyEvent {
  httpMethod: string;
  path: string;
  headers: Record<string, string | undefined>;
  queryStringParameters?: Record<string, string | undefined> | null;
  body?: string | null;
}

export interface NetlifyResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

interface RateBucket {
  count: number;
  resetAt: number;
}
const memoryBuckets = new Map<string, RateBucket>();

export function json(
  statusCode: number,
  body: unknown,
  extraHeaders: Record<string, string> = {}
): NetlifyResponse {
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type,Authorization',
      ...extraHeaders,
    },
    body: JSON.stringify(body),
  };
}

export function handleCors(event: NetlifyEvent): NetlifyResponse | null {
  if (event.httpMethod === 'OPTIONS') {
    return json(200, {});
  }
  return null;
}

export async function checkRateLimit(
  event: NetlifyEvent,
  name: string,
  limit: number,
  windowMs: number
): Promise<{ allowed: boolean; headers: Record<string, string> }> {
  const windowSec = Math.ceil(windowMs / 1000);
  const ipHeader =
    event.headers['x-nf-client-connection-ip'] ||
    event.headers['x-forwarded-for'] ||
    'unknown';
  const rawIp = ipHeader.split(',')[0].trim();
  const key = `rl:nf:${name}:ip:${rawIp}`;

  const upstashUrl = process.env.UPSTASH_REDIS_REST_URL;
  const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN;

  if (upstashUrl && upstashToken) {
    try {
      const resp = await fetch(`${upstashUrl.replace(/\/$/, '')}/pipeline`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${upstashToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify([
          ['INCR', key],
          ['EXPIRE', key, windowSec, 'NX'],
          ['TTL', key],
        ]),
      });
      if (resp.ok) {
        const data = (await resp.json()) as Array<{ result?: number }>;
        const count = Number(data?.[0]?.result ?? 1);
        const ttl = Math.max(1, Number(data?.[2]?.result ?? windowSec));
        const remaining = Math.max(0, limit - count);
        const headers: Record<string, string> = {
          'X-RateLimit-Limit': String(limit),
          'X-RateLimit-Remaining': String(remaining),
        };
        if (count > limit) headers['Retry-After'] = String(ttl);
        return { allowed: count <= limit, headers };
      }
    } catch {
      // Fallback to in-memory limiter
    }
  }

  const now = Date.now();
  const existing = memoryBuckets.get(key);
  if (!existing || existing.resetAt <= now) {
    memoryBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return {
      allowed: true,
      headers: {
        'X-RateLimit-Limit': String(limit),
        'X-RateLimit-Remaining': String(limit - 1),
      },
    };
  }

  existing.count += 1;
  const remaining = Math.max(0, limit - existing.count);
  const headers: Record<string, string> = {
    'X-RateLimit-Limit': String(limit),
    'X-RateLimit-Remaining': String(remaining),
  };
  if (existing.count > limit) {
    headers['Retry-After'] = String(Math.max(1, Math.ceil((existing.resetAt - now) / 1000)));
    return { allowed: false, headers };
  }
  return { allowed: true, headers };
}

export async function resolveAuthenticatedUser(event: NetlifyEvent): Promise<{
  user: User | null;
  admin: SupabaseClient<Database>;
  errorResponse?: NetlifyResponse;
}> {
  const supabaseUrl =
    process.env.SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    '';
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!supabaseUrl || !serviceKey) {
    return {
      user: null,
      admin: supabaseAdmin,
      errorResponse: json(503, { error: 'Supabase não configurado no servidor.' }),
    };
  }

  const authHeader = event.headers.authorization || event.headers.Authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return {
      user: null,
      admin: supabaseAdmin,
      errorResponse: json(401, { error: 'Sessão ausente. Faça login novamente.' }),
    };
  }

  const { data, error } = await supabaseAdmin.auth.getUser(token);
  if (error || !data?.user) {
    return {
      user: null,
      admin: supabaseAdmin,
      errorResponse: json(401, { error: 'Sessão expirada ou inválida. Faça login novamente.' }),
    };
  }

  return { user: data.user, admin: supabaseAdmin };
}

export async function requireActiveAccess(event: NetlifyEvent): Promise<{
  user?: User;
  admin?: SupabaseClient<Database>;
  errorResponse?: NetlifyResponse;
}> {
  const resolved = await resolveAuthenticatedUser(event);
  if (!resolved.user) {
    return { errorResponse: resolved.errorResponse };
  }

  const { data: profile, error } = await resolved.admin
    .from('profiles')
    .select('aluno_name, is_paid, expires_at, trial_expires_at, plan_type')
    .eq('id', resolved.user.id)
    .maybeSingle();

  if (error || !profile) {
    return {
      errorResponse: json(403, { error: 'Perfil do aluno não encontrado ou sem assinatura ativa.' }),
    };
  }

  const now = Date.now();
  const hasPaidAccess =
    profile.is_paid === true &&
    !!profile.expires_at &&
    now < new Date(profile.expires_at).getTime();

  const hasTrialAccess =
    !!profile.trial_expires_at &&
    now < new Date(profile.trial_expires_at).getTime();

  if (!hasPaidAccess && !hasTrialAccess) {
    return {
      errorResponse: json(403, { error: 'Assinatura expirada ou pendente. Libere seu acesso.' }),
    };
  }

  return { user: resolved.user, admin: resolved.admin };
}

export function stripQuestionAnswerFields(q: any) {
  const { correctOptionId: _c, comment: _cm, ...safeFields } = q;
  return {
    ...safeFields,
    correctOptionId: '',
    comment: '',
  };
}
