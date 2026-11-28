import { MercadoPagoConfig } from 'mercadopago';
import type { HandlerEvent } from '@netlify/functions';
import type { Json } from '../../../lib/database.types';
import { supabaseAdmin } from './supabaseAdmin';

export const FOUNDER_PLAN = {
  id: 'founder_elite_1y',
  title: 'Plano Fundador Elite - Acesso 1 Ano',
  price: 120.0,
  durationDays: 365,
} as const;

export function getMpClient() {
  const accessToken = process.env.MERCADO_PAGO_ACCESS_TOKEN || '';
  if (!accessToken) {
    throw new Error('MERCADO_PAGO_ACCESS_TOKEN não configurado.');
  }
  return new MercadoPagoConfig({ accessToken });
}

export function getBaseUrl(event: HandlerEvent): string {
  const envUrl = process.env.APP_URL?.replace(/\/$/, '');
  if (envUrl && envUrl.startsWith('http')) {
    return envUrl;
  }
  const proto = event.headers['x-forwarded-proto'] || 'https';
  const host = event.headers['x-forwarded-host'] || event.headers.host || 'localhost:8888';
  return `${proto}://${host}`;
}

export function jsonResponse(statusCode: number, body: unknown) {
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type,Authorization',
    },
    body: JSON.stringify(body),
  };
}

interface GrantAccessParams {
  userId: string;
  mpPaymentId: string;
  mpPreferenceId?: string | null;
  amount: number;
  paymentMethod?: string | null;
  statusDetail?: string | null;
  rawPayload?: unknown;
}

export async function grantAnnualAccess({
  userId,
  mpPaymentId,
  mpPreferenceId = null,
  amount,
  paymentMethod = null,
  statusDetail = null,
  rawPayload = null,
}: GrantAccessParams): Promise<{ alreadyProcessed: boolean; expiresAt: string }> {
  try {
    // 1. Checagem de idempotência: nunca conceder acesso duas vezes para o mesmo mp_payment_id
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

    // 2. Calcula nova data de expiração (+365 dias sobre a atual se ainda ativa, senão a partir de agora)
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

    // 3. Registra/atualiza o pagamento oficial na tabela payments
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
      console.error(`❌ Falha ao gravar pagamento ${mpPaymentId}:`, paymentUpsertError.message);
      throw new Error(`Falha ao gravar pagamento ${mpPaymentId}: ${paymentUpsertError.message}`);
    }

    // 4. Libera acesso do aluno por 365 dias no perfil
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
      console.error(`❌ Falha ao ativar perfil ${userId}:`, profileError.message);
      throw new Error(`Falha ao ativar perfil ${userId}: ${profileError.message}`);
    }

    return {
      alreadyProcessed: false,
      expiresAt: newExpiresIso,
    };
  } catch (err: any) {
    console.error('❌ Erro em grantAnnualAccess:', err?.message || err);
    throw err; // relança para o handler tratar via catch e retornar jsonResponse(500)
  }
}
