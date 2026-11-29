import { createScenarioSchema, uuidOrIdParamSchema } from '../../lib/validation';
import {
  checkRateLimit,
  handleCors,
  json,
  requireActiveAccess,
  type NetlifyEvent,
} from './_shared/authGuard';

export const handler = async (event: NetlifyEvent) => {
  const cors = handleCors(event);
  if (cors) return cors;

  const rl = await checkRateLimit(event, 'scenarios', 60, 60 * 1000);
  if (!rl.allowed) {
    return json(429, { error: 'Muitas requisições em sequência. Aguarde alguns instantes.' }, rl.headers);
  }

  try {
    const auth = await requireActiveAccess(event);
    if (auth.errorResponse || !auth.admin || !auth.user) {
      return auth.errorResponse!;
    }

    if (event.httpMethod === 'GET') {
      const limitParam = event.queryStringParameters?.limit
        ? Number(event.queryStringParameters.limit)
        : 20;
      const safeLimit =
        Number.isInteger(limitParam) && limitParam > 0 && limitParam <= 50 ? limitParam : 20;

      const { data, error } = await auth.admin
        .from('training_scenarios')
        .select('*')
        .eq('user_id', auth.user.id)
        .order('updated_at', { ascending: false })
        .limit(safeLimit);

      if (error) {
        return json(500, { error: 'Erro ao listar treinos salvos.' }, rl.headers);
      }
      return json(200, { scenarios: data || [] }, rl.headers);
    }

    if (event.httpMethod === 'POST') {
      let body: unknown = {};
      try {
        body = event.body ? JSON.parse(event.body) : {};
      } catch {
        return json(400, { error: 'JSON inválido.' }, rl.headers);
      }

      const parsed = createScenarioSchema.safeParse(body);
      if (!parsed.success) {
        return json(
          400,
          { error: parsed.error.issues[0]?.message || 'Dados de treino inválidos.' },
          rl.headers
        );
      }

      const { data, error } = await auth.admin
        .from('training_scenarios')
        .insert([
          {
            user_id: auth.user.id,
            title: parsed.data.title,
            filters: parsed.data.filters,
            answered_question_ids: parsed.data.answered_question_ids,
            last_question_index: parsed.data.last_question_index,
          },
        ])
        .select('*')
        .single();

      if (error) {
        return json(500, { error: 'Erro ao salvar cenário de treino.' }, rl.headers);
      }
      return json(201, { scenario: data }, rl.headers);
    }

    if (event.httpMethod === 'DELETE') {
      const segments = (event.path || '').split('/').filter(Boolean);
      const candidateId = segments[segments.length - 1] || event.queryStringParameters?.id || '';
      const parsedId = uuidOrIdParamSchema.safeParse(decodeURIComponent(candidateId));

      if (!parsedId.success || candidateId === 'scenarios') {
        return json(400, { error: 'Identificador de treino inválido.' }, rl.headers);
      }

      const { error } = await auth.admin
        .from('training_scenarios')
        .delete()
        .eq('id', parsedId.data)
        .eq('user_id', auth.user.id);

      if (error) {
        return json(500, { error: 'Erro ao remover cenário de treino.' }, rl.headers);
      }
      return json(200, { deleted: true }, rl.headers);
    }

    return json(405, { error: 'Método não permitido' }, rl.headers);
  } catch (err: any) {
    console.error('Erro em scenarios:', err?.message || err);
    return json(500, { error: 'Erro interno em cenários.' }, rl.headers);
  }
};
