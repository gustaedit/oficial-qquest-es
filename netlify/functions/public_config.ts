import {
  checkRateLimit,
  handleCors,
  json,
  type NetlifyEvent,
} from './_shared/authGuard';

export const handler = async (event: NetlifyEvent) => {
  const cors = handleCors(event);
  if (cors) return cors;

  if (event.httpMethod !== 'GET') {
    return json(405, { error: 'Método não permitido' });
  }

  const rl = await checkRateLimit(event, 'public_config', 60, 60 * 1000);
  if (!rl.allowed) {
    return json(429, { error: 'Muitas requisições em sequência.' }, rl.headers);
  }

  return json(
    200,
    {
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
    },
    rl.headers
  );
};
