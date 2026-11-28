import type { Handler } from '@netlify/functions';
import { Payment } from 'mercadopago';
import { supabaseAdmin } from './_shared/supabaseAdmin';
import { FOUNDER_PLAN, getMpClient, grantAnnualAccess, jsonResponse } from './_shared/mpClient';

export const handler: Handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') {
    return {
      statusCode: 200,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET,OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type,Authorization',
        'Cache-Control': 'no-store',
      },
      body: '',
    };
  }

  if (event.httpMethod !== 'GET') {
    return jsonResponse(405, { error: 'Método não permitido' });
  }

  try {
    const paymentId = event.queryStringParameters?.paymentId;
    if (!paymentId) {
      return jsonResponse(400, { error: 'Parâmetro paymentId obrigatório.' });
    }

    const { data: localPayment } = await supabaseAdmin
      .from('payments')
      .select('user_id, status, status_detail')
      .eq('mp_payment_id', String(paymentId))
      .maybeSingle();

    if (localPayment?.status === 'approved') {
      return jsonResponse(200, {
        status: 'approved',
        status_detail: localPayment.status_detail,
        isPaid: true,
      });
    }

    // Fallback: consulta direta na API do Mercado Pago caso o webhook ainda não tenha chegado
    const client = getMpClient();
    const mpPayment = (await new Payment(client).get({ id: String(paymentId) })) as any;
    const status = String(mpPayment.status || 'pending');
    const userId = String(mpPayment.metadata?.user_id || mpPayment.external_reference || localPayment?.user_id || '');

    if (
      status === 'approved' &&
      userId &&
      Number(mpPayment.transaction_amount) >= FOUNDER_PLAN.price
    ) {
      await grantAnnualAccess({
        userId,
        mpPaymentId: String(mpPayment.id),
        amount: Number(mpPayment.transaction_amount),
        paymentMethod: mpPayment.payment_method_id || null,
        statusDetail: mpPayment.status_detail || null,
        rawPayload: mpPayment,
      });
      return jsonResponse(200, {
        status: 'approved',
        status_detail: mpPayment.status_detail || null,
        isPaid: true,
      });
    }

    return jsonResponse(200, {
      status,
      status_detail: mpPayment.status_detail || null,
      isPaid: false,
    });
  } catch (error: any) {
    console.error('❌ Erro em payment_status:', error?.message || error);
    return jsonResponse(500, { error: 'Erro ao consultar status do pagamento.' });
  }
};
