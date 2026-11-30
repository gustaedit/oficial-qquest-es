import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './database.types';

// 1. Captura inicial via padrão Vite (import.meta.env) com fallback em runtime via /api/public-config
const buildSupabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
const buildSupabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';
let runtimeMpPublicKey = import.meta.env.VITE_MERCADO_PAGO_PUBLIC_KEY || '';

function isValidHttpUrl(url: string): boolean {
  return Boolean(url) && (url.startsWith('http://') || url.startsWith('https://'));
}

const isConfiguredAtBuild =
  isValidHttpUrl(buildSupabaseUrl) && Boolean(buildSupabaseAnonKey);

function createMockSupabaseClient(): SupabaseClient<Database> {

  const SESSION_KEY = 'ai_studio_mock_session';
  const listeners = new Set<(event: string, session: any) => void>();

  const readSession = () => {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  };

  const writeSession = (session: any) => {
    try {
      if (session) {
        localStorage.setItem(SESSION_KEY, JSON.stringify(session));
      } else {
        localStorage.removeItem(SESSION_KEY);
      }
    } catch {
      // ignore storage errors
    }
  };

  const makeQueryBuilder = (table: string) => {
    const state: { single: boolean } = { single: false };
    const exec = async () => {
      if (table === 'profiles') {
        const session = readSession();
        if (session?.user) {
          const trialExpiry = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();
          const profile = {
            id: session.user.id,
            email: session.user.email,
            aluno_name: session.user.user_metadata?.full_name || 'Operador Demo',
            is_paid: false,
            expires_at: null,
            trial_expires_at: trialExpiry,
            plan_type: 'trial',
          };
          return { data: state.single ? profile : [profile], error: null };
        }
        return { data: state.single ? null : [], error: null };
      }
      return { data: state.single ? null : [], error: null };
    };

    const builder: any = {
      select: () => builder,
      insert: () => builder,
      update: () => builder,
      upsert: () => builder,
      delete: () => builder,
      eq: () => builder,
      not: () => builder,
      order: () => builder,
      limit: () => builder,
      range: () => builder,
      maybeSingle: () => {
        state.single = true;
        return exec();
      },
      single: () => {
        state.single = true;
        return exec();
      },
      then: (resolve: any, reject: any) => exec().then(resolve, reject),
    };
    return builder;
  };

  return {
    from: (table: string) => makeQueryBuilder(table),
    rpc: async () => ({ data: null, error: null }),
    auth: {
      getSession: async () => ({ data: { session: readSession() }, error: null }),
      getUser: async () => ({ data: { user: readSession()?.user ?? null }, error: null }),
      onAuthStateChange: (cb: (event: string, session: any) => void) => {
        listeners.add(cb);
        return {
          data: {
            subscription: {
              unsubscribe: () => listeners.delete(cb),
            },
          },
        };
      },
      signInWithPassword: async ({ email }: { email: string; password: string }) => {
        const cleanEmail = String(email || '').trim().toLowerCase();
        const session = {
          access_token: 'mock-token',
          user: {
            id: `demo_${cleanEmail.replace(/[^a-z0-9]/g, '_')}`,
            email: cleanEmail,
            user_metadata: { full_name: cleanEmail.split('@')[0] },
          },
        };
        writeSession(session);
        listeners.forEach((cb) => cb('SIGNED_IN', session));
        return { data: { user: session.user, session }, error: null };
      },
      updateUser: async () => ({ data: { user: readSession()?.user ?? null }, error: null }),
      resetPasswordForEmail: async () => ({ data: {}, error: null }),
      signOut: async () => {
        writeSession(null);
        listeners.forEach((cb) => cb('SIGNED_OUT', null));
        return { error: null };
      },
    },
  } as unknown as SupabaseClient<Database>;
}

// 3. Inicialização segura e tipada (carrega /api/public-config em runtime caso VITE_* não tenha sido injetado no build)
export let supabase: SupabaseClient<Database> = isConfiguredAtBuild
  ? createClient<Database>(buildSupabaseUrl, buildSupabaseAnonKey)
  : createMockSupabaseClient();

export function getMercadoPagoPublicKey(): string {
  return runtimeMpPublicKey;
}

let configInitPromise: Promise<void> | null = null;

export function initPublicConfig(): Promise<void> {
  if (configInitPromise) return configInitPromise;

  configInitPromise = (async () => {
    if (isConfiguredAtBuild && runtimeMpPublicKey) {
      return;
    }

    try {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 4000);
      const res = await fetch('/api/public-config', {
        signal: controller.signal,
        cache: 'no-store',
      });
      window.clearTimeout(timeoutId);

      if (res.ok) {
        const cfg = (await res.json()) as {
          supabaseUrl?: string;
          supabaseAnonKey?: string;
          mercadoPagoPublicKey?: string;
        };

        if (cfg.mercadoPagoPublicKey && !runtimeMpPublicKey) {
          runtimeMpPublicKey = cfg.mercadoPagoPublicKey;
        }

        if (!isConfiguredAtBuild && isValidHttpUrl(cfg.supabaseUrl || '') && cfg.supabaseAnonKey) {
          supabase = createClient<Database>(cfg.supabaseUrl!, cfg.supabaseAnonKey);
          return;
        }
      }
    } catch {
      // ignore runtime config fetch error and keep build-time or fallback client
    }

    if (!isConfiguredAtBuild) {
      console.warn(
        '[Projeto Selva] Variáveis VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY ausentes — operando em modo demonstração local.'
      );
    }
  })();

  return configInitPromise;
}