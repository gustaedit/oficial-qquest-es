import { INITIAL_QUESTIONS } from '../../constants';
import { submitAnswerSchema } from '../../lib/validation';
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

  if (event.httpMethod !== 'POST') {
    return json(405, { error: 'Método não permitido' });
  }

  const rl = await checkRateLimit(event, 'questions_answer', 60, 60 * 1000);
  if (!rl.allowed) {
    return json(429, { error: 'Muitas requisições em sequência. Aguarde alguns instantes.' }, rl.headers);
  }

  try {
    const auth = await requireActiveAccess(event);
    if (auth.errorResponse || !auth.admin) {
      return auth.errorResponse!;
    }

    let body: unknown = {};
    try {
      body = event.body ? JSON.parse(event.body) : {};
    } catch {
      return json(400, { error: 'JSON inválido.' }, rl.headers);
    }

    const parsed = submitAnswerSchema.safeParse(body);
    if (!parsed.success) {
      return json(400, { error: parsed.error.issues[0]?.message || 'Dados inválidos.' }, rl.headers);
    }

    const { questionId, selectedOptionId, missionId } = parsed.data;
    const { data: dbQuestion } = await auth.admin
      .from('questions')
      .select('id, correctOptionId, comment')
      .eq('id', questionId)
      .maybeSingle();

    const fallbackQuestion = INITIAL_QUESTIONS.find((q) => String(q.id) === questionId);
    const source = dbQuestion || fallbackQuestion;

    if (!source) {
      return json(404, { error: 'Questão não encontrada.' }, rl.headers);
    }

    const correctOptionId = String(source.correctOptionId || '').toLowerCase();
    const isCorrect = selectedOptionId.toLowerCase() === correctOptionId;

    if (missionId && auth.user) {
      try {
        const { data: existing, error: fetchErr } = await auth.admin
          .from('mission_progress')
          .select('answered_question_ids, seen_question_ids')
          .eq('user_id', auth.user.id)
          .eq('mission_id', missionId)
          .maybeSingle();

        if (!fetchErr) {
          const nextAnswered = [
            ...new Set([...(existing?.answered_question_ids || []).map(String), String(questionId)]),
          ];
          const nextSeen = [
            ...new Set([...(existing?.seen_question_ids || []).map(String), String(questionId)]),
          ];

          await auth.admin.from('mission_progress').upsert(
            {
              user_id: auth.user.id,
              mission_id: missionId,
              answered_question_ids: nextAnswered,
              seen_question_ids: nextSeen,
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'user_id,mission_id' }
          );

          if (missionId.startsWith('scenario:')) {
            const scenarioId = missionId.slice('scenario:'.length);
            if (scenarioId) {
              await auth.admin
                .from('training_scenarios')
                .update({ answered_question_ids: nextAnswered, updated_at: new Date().toISOString() })
                .eq('id', scenarioId)
                .eq('user_id', auth.user.id);
            }
          }
        }
      } catch (missionErr: any) {
        console.warn('Falha não-bloqueante ao gravar missão:', missionErr?.message || missionErr);
      }
    }

    return json(
      200,
      {
        isCorrect,
        correctOptionId,
        comment: source.comment || '',
      },
      rl.headers
    );
  } catch (err: any) {
    console.error('Erro em POST /api/questions/answer:', err?.message || err);
    return json(500, { error: 'Erro ao validar resposta.' }, rl.headers);
  }
};
