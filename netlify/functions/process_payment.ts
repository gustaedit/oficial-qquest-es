import type { Handler } from '@netlify/functions';
import { Payment } from 'mercadopago';
import type { Json } from '../../lib/database.types';
import { supabaseAdmin } from './_shared/supabaseAdmin';
import {
  FOUNDER_PLAN,
  getBaseUrl,
  getMpClient,
  grantAnnualAccess,
  jsonResponse,
} from './_shared/mpClient';

export const handler: Handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') {
    return {
      statusCode: 200,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'POST,OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type,Authorization',
        'Cache-Control': 'no-store',
      },
      body: '',
    };
  }

  if (event.httpMethod !== 'POST') {
    return jsonResponse(405, { error: 'Método não permitido' });
  }

  try {
    if (!event.body) {
      return jsonResponse(400, { error: 'Corpo da requisição vazio' });
    }

    const { formData, userId } = JSON.parse(event.body);

    if (!userId || !formData) {
      return jsonResponse(400, { error: 'Identificação do aluno ou dados do pagamento ausentes.' });
    }

    // Valida que o valor não foi adulterado no client-side
    const requestedAmount = Number(formData.transaction_amount);
    if (isNaN(requestedAmount) || Math.abs(requestedAmount - FOUNDER_PLAN.price) > 0.01) {
      return jsonResponse(400, {
        error: `Valor inválido. O Plano Fundador Elite custa R$ ${FOUNDER_PLAN.price.toFixed(2)}.`,
      });
    }

    // Garante que o usuário existe em profiles
    const { data: profile } = await supabaseAdmin
      .from('profiles')
      .select('id, email')
      .eq('id', String(userId))
      .maybeSingle();

    if (!profile) {
      return jsonResponse(404, { error: 'Perfil do aluno não encontrado.' });
    }

    const baseUrl = getBaseUrl(event);
    const isHttps = baseUrl.startsWith('https://');
    const client = getMpClient();
    const payment = new Payment(client);

    const paymentBody: any = {
      transaction_amount: FOUNDER_PLAN.price,
      description: FOUNDER_PLAN.title,
      payment_method_id: formData.payment_method_id,
      payer: {
        email: formData.payer?.email || profile.email,
        ...(formData.payer?.identification ? { identification: formData.payer.identification } : {}),
      },
      external_reference: String(userId),
      metadata: {
        user_id: String(userId),
        plan_id: FOUNDER_PLAN.id,
      },
      ...(isHttps ? { notification_url: `${baseUrl}/api/webhook_mercadopago` } : {}),
    };

    if (formData.token) {
      paymentBody.token = formData.token;
    }
    if (formData.installments) {
      paymentBody.installments = Number(formData.installments);
    }
    if (formData.issuer_id) {
      paymentBody.issuer_id = Number(formData.issuer_id);
    }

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
          userId: String(userId),
          mpPaymentId,
          amount: FOUNDER_PLAN.price,
          paymentMethod,
          statusDetail: paymentData.status_detail || null,
          rawPayload: paymentData,
        });
      } else {
        await supabaseAdmin.from('payments').upsert(
          {
            user_id: String(userId),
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

    return jsonResponse(200, {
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
    console.error('❌ Erro em process_payment:', error);
    const rawError = error as any;
    if (rawError?.api_response?.string_to_json) {
      return jsonResponse(400, rawError.api_response.string_to_json);
    }
    return jsonResponse(500, {
      error: error?.message || 'Erro interno ao processar pagamento',
      status: 'error',
    });
  }
};
