import type { Handler } from '@netlify/functions';
import { Preference } from 'mercadopago';
import { FOUNDER_PLAN, getBaseUrl, getMpClient, jsonResponse } from './_shared/mpClient';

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

    const { email, userId } = JSON.parse(event.body);

    if (!userId || !email) {
      return jsonResponse(400, { error: 'Identificação do aluno (userId e email) é obrigatória.' });
    }

    const baseUrl = getBaseUrl(event);
    const isHttps = baseUrl.startsWith('https://');
    const client = getMpClient();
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
          email: String(email).trim(),
        },
        external_reference: String(userId),
        metadata: {
          user_id: String(userId),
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

    return jsonResponse(200, { id: result.id });
  } catch (error: any) {
    console.error('❌ Erro em create_preference:', error?.message || error);
    return jsonResponse(500, { error: error?.message || 'Erro ao criar preferência de pagamento' });
  }
};
