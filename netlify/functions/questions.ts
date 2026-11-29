import { INITIAL_PACKAGES, INITIAL_QUESTIONS, INITIAL_TAGS } from '../../constants';
import {
  checkRateLimit,
  handleCors,
  json,
  requireActiveAccess,
  stripQuestionAnswerFields,
  type NetlifyEvent,
} from './_shared/authGuard';

export const handler = async (event: NetlifyEvent) => {
  const cors = handleCors(event);
  if (cors) return cors;

  if (event.httpMethod !== 'GET') {
    return json(405, { error: 'Método não permitido' });
  }

  const rl = await checkRateLimit(event, 'questions', 60, 60 * 1000);
  if (!rl.allowed) {
    return json(429, { error: 'Muitas requisições em sequência. Aguarde alguns instantes.' }, rl.headers);
  }

  try {
    const auth = await requireActiveAccess(event);
    if (auth.errorResponse || !auth.admin) {
      return auth.errorResponse!;
    }

    const supabaseAdmin = auth.admin;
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

    return json(
      200,
      {
        questions: safeQuestions,
        packages,
        tags,
      },
      rl.headers
    );
  } catch (err: any) {
    console.error('Erro em GET /api/questions:', err?.message || err);
    return json(500, { error: 'Erro ao carregar questões.' }, rl.headers);
  }
};
