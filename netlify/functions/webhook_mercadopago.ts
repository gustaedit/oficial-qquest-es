import crypto from 'crypto';
import type { Handler } from '@netlify/functions';
import { Payment } from 'mercadopago';
import type { Json } from '../../lib/database.types';
import { supabaseAdmin } from './_shared/supabaseAdmin';
import { FOUNDER_PLAN, getMpClient, grantAnnualAccess, jsonResponse } from './_shared/mpClient';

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

export const handler: Handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return jsonResponse(405, { error: 'Método não permitido' });
  }

  try {
    const body = event.body ? JSON.parse(event.body) : {};
    const topic = body.type || body.topic || event.queryStringParameters?.topic || '';
    const dataId = String(
      body.data?.id || event.queryStringParameters?.['data.id'] || event.queryStringParameters?.id || ''
    );

    if (!dataId) {
      return jsonResponse(200, { received: true, ignored: 'Sem data.id' });
    }

    // Validação de assinatura HMAC do Mercado Pago
    const webhookSecret = process.env.MERCADO_PAGO_WEBHOOK_SECRET || '';
    if (webhookSecret) {
      const xSignature = event.headers['x-signature'] || event.headers['X-Signature'];
      const xRequestId = event.headers['x-request-id'] || event.headers['X-Request-Id'];
      const valid = verifyMercadoPagoSignature(xSignature, xRequestId, dataId, webhookSecret);
      if (!valid) {
        console.warn('⚠️ Assinatura de webhook Mercado Pago inválida.');
        return jsonResponse(401, { error: 'Assinatura inválida' });
      }
    }

    // Só processa notificações de pagamento
    if (topic && topic !== 'payment') {
      return jsonResponse(200, { received: true, ignored: `Tópico ${topic}` });
    }

    // Consulta oficial na API do Mercado Pago (Source of Truth)
    const client = getMpClient();
    const mpPayment = (await new Payment(client).get({ id: dataId })) as any;

    const mpPaymentId = String(mpPayment.id || dataId);
    const status = String(mpPayment.status || '');
    const amount = Number(mpPayment.transaction_amount || 0);
    const currency = String(mpPayment.currency_id || 'BRL');
    const userId = String(mpPayment.metadata?.user_id || mpPayment.external_reference || '');

    if (!userId) {
      console.warn(`⚠️ Pagamento ${mpPaymentId} sem user_id/external_reference.`);
      return jsonResponse(200, { received: true, warning: 'Sem userId associado' });
    }

    if (status === 'approved') {
      if (amount < FOUNDER_PLAN.price || currency !== 'BRL') {
        console.error(`❌ Divergência de valor/moeda no pagamento ${mpPaymentId}: ${amount} ${currency}`);
        return jsonResponse(400, { error: 'Valor ou moeda inválidos' });
      }

      const result = await grantAnnualAccess({
        userId,
        mpPaymentId,
        amount,
        paymentMethod: mpPayment.payment_method_id || null,
        statusDetail: mpPayment.status_detail || null,
        rawPayload: mpPayment,
      });

      return jsonResponse(200, { received: true, ...result });
    }

    // Atualiza status de pagamentos pendentes, recusados, cancelados ou estornados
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

    return jsonResponse(200, { received: true, status });
  } catch (error: any) {
    console.error('❌ Erro no webhook Mercado Pago:', error?.message || error);
    return jsonResponse(500, { error: 'Erro interno no processamento do webhook' });
  }
};
