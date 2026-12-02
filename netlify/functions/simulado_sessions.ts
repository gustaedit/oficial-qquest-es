import { INITIAL_QUESTIONS } from '../../constants';
import type { Database, Json } from '../../lib/database.types';
import {
  createSimuladoSessionSchema,
  updateSimuladoSessionSchema,
  uuidOrIdParamSchema,
} from '../../lib/validation';
import {
  checkRateLimit,
  handleCors,
  json,
  requireActiveAccess,
  type NetlifyEvent,
} from './_shared/authGuard';

function isMissingRelationError(err: any): boolean {
  const code = String(err?.code || '');
  const msg = String(err?.message || '').toLowerCase();
  return code === '42P01' || code === 'PGRST205' || msg.includes('does not exist') || msg.includes('schema cache');
}

export const handler = async (event: NetlifyEvent) => {
  const cors = handleCors(event);
  if (cors) return cors;

  const rl = await checkRateLimit(event, 'simulado_sessions', 120, 60 * 1000);
  if (!rl.allowed) {
    return json(429, { error: 'Muitas requisições em sequência. Aguarde alguns instantes.' }, rl.headers);
  }

  try {
    const auth = await requireActiveAccess(event);
    if (auth.errorResponse || !auth.admin || !auth.user) {
      return auth.errorResponse!;
    }

    const supabaseAdmin = auth.admin;
    const userId = auth.user.id;
    const path = event.path || '';

    if (event.httpMethod === 'GET') {
      const examId = event.queryStringParameters?.examId?.trim() || '';
      const rawStatus = event.queryStringParameters?.status?.trim() || 'in_progress';
      const status: 'in_progress' | 'completed' | 'abandoned' | 'all' =
        rawStatus === 'completed' || rawStatus === 'abandoned' || rawStatus === 'all'
          ? rawStatus
          : 'in_progress';

      let query = supabaseAdmin
        .from('simulado_sessions')
        .select('*')
        .eq('user_id', userId)
        .order('updated_at', { ascending: false });

      if (examId) query = query.eq('exam_id', examId);
      if (status !== 'all') query = query.eq('status', status);

      const { data, error } = await query.limit(20);
      if (error) {
        if (isMissingRelationError(error)) {
          return json(200, { session: null, sessions: [], revealedAnswers: {}, schemaPending: true }, rl.headers);
        }
        return json(500, { error: 'Erro ao carregar sessões de simulado.' }, rl.headers);
      }

      const sessions = data || [];
      if (examId) {
        const activeSession = sessions[0] || null;
        const revealedAnswers: Record<string, { correctOptionId: string; comment: string }> = {};

        if (activeSession && activeSession.answers && typeof activeSession.answers === 'object') {
          const answeredIds = Object.keys(activeSession.answers as Record<string, unknown>);
          if (answeredIds.length > 0) {
            const { data: qRows } = await supabaseAdmin
              .from('questions')
              .select('id, correctOptionId, comment')
              .in('id', answeredIds);

            for (const qId of answeredIds) {
              const row = qRows?.find((r) => String(r.id) === String(qId))
                || INITIAL_QUESTIONS.find((q) => String(q.id) === String(qId));
              if (row) {
                revealedAnswers[String(qId)] = {
                  correctOptionId: String(row.correctOptionId || '').toLowerCase(),
                  comment: String(row.comment || ''),
                };
              }
            }
          }
        }

        return json(200, { session: activeSession, revealedAnswers }, rl.headers);
      }

      return json(200, { sessions }, rl.headers);
    }

    if (event.httpMethod === 'POST') {
      let body: unknown = {};
      try {
        body = event.body ? JSON.parse(event.body) : {};
      } catch {
        return json(400, { error: 'JSON inválido.' }, rl.headers);
      }

      const parsed = createSimuladoSessionSchema.safeParse(body);
      if (!parsed.success) {
        return json(400, { error: parsed.error.issues[0]?.message || 'Dados do simulado inválidos.' }, rl.headers);
      }

      const { examId, title, questionIds, durationSeconds, config, forceRestart } = parsed.data;
      const { data: existing, error: existingErr } = await supabaseAdmin
        .from('simulado_sessions')
        .select('*')
        .eq('user_id', userId)
        .eq('exam_id', examId)
        .eq('status', 'in_progress')
        .maybeSingle();

      if (existingErr && isMissingRelationError(existingErr)) {
        return json(
          200,
          {
            session: {
              id: `local_${examId}_${Date.now()}`,
              user_id: userId,
              exam_id: examId,
              title,
              status: 'in_progress',
              config,
              question_ids: questionIds,
              current_index: 0,
              answers: {},
              duration_seconds: durationSeconds,
              elapsed_seconds: 0,
              remaining_seconds: durationSeconds > 0 ? durationSeconds : null,
              started_at: new Date().toISOString(),
              completed_at: null,
              updated_at: new Date().toISOString(),
            },
            schemaPending: true,
          },
          rl.headers
        );
      }

      if (existing && !forceRestart) {
        const revealedAnswers: Record<string, { correctOptionId: string; comment: string }> = {};
        if (existing.answers && typeof existing.answers === 'object') {
          const answeredIds = Object.keys(existing.answers as Record<string, unknown>);
          if (answeredIds.length > 0) {
            const { data: qRows } = await supabaseAdmin
              .from('questions')
              .select('id, correctOptionId, comment')
              .in('id', answeredIds);

            for (const qId of answeredIds) {
              const row = qRows?.find((r) => String(r.id) === String(qId))
                || INITIAL_QUESTIONS.find((q) => String(q.id) === String(qId));
              if (row) {
                revealedAnswers[String(qId)] = {
                  correctOptionId: String(row.correctOptionId || '').toLowerCase(),
                  comment: String(row.comment || ''),
                };
              }
            }
          }
        }
        return json(200, { session: existing, resumed: true, revealedAnswers }, rl.headers);
      }

      if (existing && forceRestart) {
        await supabaseAdmin
          .from('simulado_sessions')
          .update({ status: 'abandoned', completed_at: new Date().toISOString() })
          .eq('id', existing.id)
          .eq('user_id', userId);
      }

      const { data: created, error: insertErr } = await supabaseAdmin
        .from('simulado_sessions')
        .insert([
          {
            user_id: userId,
            exam_id: examId,
            title,
            status: 'in_progress',
            config: config as Json,
            question_ids: questionIds,
            current_index: 0,
            answers: {} as Json,
            duration_seconds: durationSeconds,
            elapsed_seconds: 0,
            remaining_seconds: durationSeconds > 0 ? durationSeconds : null,
          },
        ])
        .select('*')
        .single();

      if (insertErr) {
        return json(500, { error: 'Erro ao iniciar sessão do simulado.' }, rl.headers);
      }

      return json(201, { session: created, resumed: false }, rl.headers);
    }

    if (event.httpMethod === 'PATCH') {
      const segments = path.split('/').filter(Boolean);
      const candidateId = segments[segments.length - 1] || event.queryStringParameters?.id || '';
      const parsedId = uuidOrIdParamSchema.safeParse(decodeURIComponent(candidateId));
      if (!parsedId.success || candidateId === 'simulado-sessions' || candidateId === 'simulado_sessions') {
        return json(400, { error: 'Identificador de sessão inválido.' }, rl.headers);
      }

      let body: unknown = {};
      try {
        body = event.body ? JSON.parse(event.body) : {};
      } catch {
        return json(400, { error: 'JSON inválido.' }, rl.headers);
      }

      const parsedBody = updateSimuladoSessionSchema.safeParse(body);
      if (!parsedBody.success) {
        return json(400, { error: parsedBody.error.issues[0]?.message || 'Dados inválidos.' }, rl.headers);
      }

      const { data: current, error: fetchErr } = await supabaseAdmin
        .from('simulado_sessions')
        .select('*')
        .eq('id', parsedId.data)
        .eq('user_id', userId)
        .maybeSingle();

      if (fetchErr) {
        if (isMissingRelationError(fetchErr)) {
          return json(200, { session: null, schemaPending: true }, rl.headers);
        }
        return json(500, { error: 'Erro ao localizar sessão do simulado.' }, rl.headers);
      }

      if (!current) {
        return json(404, { error: 'Sessão do simulado não encontrada.' }, rl.headers);
      }

      const updatePayload: Database['public']['Tables']['simulado_sessions']['Update'] = {
        updated_at: new Date().toISOString(),
      };

      if (parsedBody.data.currentIndex !== undefined) {
        const maxIdx = Math.max(0, (current.question_ids?.length || 1) - 1);
        updatePayload.current_index = Math.min(parsedBody.data.currentIndex, maxIdx);
      }

      if (parsedBody.data.answers !== undefined) {
        const existingAnswers =
          current.answers && typeof current.answers === 'object' && !Array.isArray(current.answers)
            ? (current.answers as Record<string, unknown>)
            : {};
        updatePayload.answers = { ...existingAnswers, ...parsedBody.data.answers } as Json;
      }

      if (parsedBody.data.elapsedSeconds !== undefined) {
        updatePayload.elapsed_seconds = parsedBody.data.elapsedSeconds;
      }
      if (parsedBody.data.remainingSeconds !== undefined) {
        updatePayload.remaining_seconds = parsedBody.data.remainingSeconds;
      }
      if (parsedBody.data.status !== undefined) {
        updatePayload.status = parsedBody.data.status;
        if (parsedBody.data.status !== 'in_progress') {
          updatePayload.completed_at = parsedBody.data.completedAt || new Date().toISOString();
        }
      }

      const { data: updated, error: updateErr } = await supabaseAdmin
        .from('simulado_sessions')
        .update(updatePayload)
        .eq('id', parsedId.data)
        .eq('user_id', userId)
        .select('*')
        .single();

      if (updateErr) {
        return json(500, { error: 'Erro ao salvar progresso do simulado.' }, rl.headers);
      }

      return json(200, { session: updated }, rl.headers);
    }

    return json(405, { error: 'Método não permitido' }, rl.headers);
  } catch (err: any) {
    console.error('Erro em simulado_sessions function:', err?.message || err);
    return json(500, { error: 'Erro interno na sessão do simulado.' }, rl.headers);
  }
};
