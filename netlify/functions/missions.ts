import type { SupabaseClient } from '@supabase/supabase-js';
import { INITIAL_QUESTIONS } from '../../constants';
import type { Database, Json } from '../../lib/database.types';
import { filterQuestionsByCriteria, shuffleQuestions } from '../../lib/studyProgress';
import {
  missionIdSchema,
  missionProgressUpdateSchema,
  missionQuestionsRequestSchema,
  missionResetSchema,
} from '../../lib/validation';
import {
  checkRateLimit,
  handleCors,
  json,
  requireActiveAccess,
  stripQuestionAnswerFields,
  type NetlifyEvent,
} from './_shared/authGuard';

function isMissingRelationError(err: any): boolean {
  const code = String(err?.code || '');
  const msg = String(err?.message || '').toLowerCase();
  return code === '42P01' || code === 'PGRST205' || msg.includes('does not exist') || msg.includes('schema cache');
}

async function loadAllRawQuestions(supabaseAdmin: SupabaseClient<Database>) {
  const [qRes1, qRes2, qRes3, qRes4, qRes5] = await Promise.all([
    supabaseAdmin.from('questions').select('*').range(0, 999).order('createdAt', { ascending: false }),
    supabaseAdmin.from('questions').select('*').range(1000, 1999).order('createdAt', { ascending: false }),
    supabaseAdmin.from('questions').select('*').range(2000, 2999).order('createdAt', { ascending: false }),
    supabaseAdmin.from('questions').select('*').range(3000, 3999).order('createdAt', { ascending: false }),
    supabaseAdmin.from('questions').select('*').range(4000, 4999).order('createdAt', { ascending: false }),
  ]);

  const dbQuestions = [
    ...(qRes1.data || []),
    ...(qRes2.data || []),
    ...(qRes3.data || []),
    ...(qRes4.data || []),
    ...(qRes5.data || []),
  ];

  return (dbQuestions.length > 0 ? dbQuestions : INITIAL_QUESTIONS) as Record<string, any>[];
}

export const handler = async (event: NetlifyEvent) => {
  const cors = handleCors(event);
  if (cors) return cors;

  const rl = await checkRateLimit(event, 'missions', 90, 60 * 1000);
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
      const missionIdParam = event.queryStringParameters?.missionId?.trim() || '';
      if (missionIdParam) {
        const parsedId = missionIdSchema.safeParse(missionIdParam);
        if (!parsedId.success) {
          return json(400, { error: 'missionId inválido.' }, rl.headers);
        }

        const { data, error } = await supabaseAdmin
          .from('mission_progress')
          .select('*')
          .eq('user_id', userId)
          .eq('mission_id', parsedId.data)
          .maybeSingle();

        if (error) {
          if (isMissingRelationError(error)) {
            return json(200, { progress: null, schemaPending: true }, rl.headers);
          }
          return json(500, { error: 'Erro ao consultar progresso da missão.' }, rl.headers);
        }
        return json(200, { progress: data || null }, rl.headers);
      }

      const { data, error } = await supabaseAdmin
        .from('mission_progress')
        .select('*')
        .eq('user_id', userId)
        .order('updated_at', { ascending: false })
        .limit(30);

      if (error) {
        if (isMissingRelationError(error)) {
          return json(200, { missions: [], schemaPending: true }, rl.headers);
        }
        return json(500, { error: 'Erro ao listar missões.' }, rl.headers);
      }

      return json(200, { missions: data || [] }, rl.headers);
    }

    if (event.httpMethod === 'POST') {
      let body: unknown = {};
      try {
        body = event.body ? JSON.parse(event.body) : {};
      } catch {
        return json(400, { error: 'JSON inválido.' }, rl.headers);
      }

      if (path.endsWith('/questions')) {
        const parsed = missionQuestionsRequestSchema.safeParse(body);
        if (!parsed.success) {
          return json(400, { error: parsed.error.issues[0]?.message || 'Parâmetros da missão inválidos.' }, rl.headers);
        }

        const { missionId, filters, excludeQuestionIds } = parsed.data;
        const [rawQuestions, progressRes] = await Promise.all([
          loadAllRawQuestions(supabaseAdmin),
          supabaseAdmin
            .from('mission_progress')
            .select('answered_question_ids, seen_question_ids')
            .eq('user_id', userId)
            .eq('mission_id', missionId)
            .maybeSingle(),
        ]);

        let scenarioAnswered: string[] = [];
        if (missionId.startsWith('scenario:')) {
          const scenarioId = missionId.slice('scenario:'.length);
          if (scenarioId) {
            const { data: scenarioData } = await supabaseAdmin
              .from('training_scenarios')
              .select('answered_question_ids')
              .eq('id', scenarioId)
              .eq('user_id', userId)
              .maybeSingle();
            if (Array.isArray(scenarioData?.answered_question_ids)) {
              scenarioAnswered = scenarioData.answered_question_ids.map(String);
            }
          }
        }

        const dbAnswered = progressRes.data?.answered_question_ids?.map(String) || [];
        const dbSeen = progressRes.data?.seen_question_ids?.map(String) || [];

        const matching = filterQuestionsByCriteria(rawQuestions, filters);
        const matchingIds = new Set(matching.map((q: any) => String(q.id)));

        const answeredInMission = new Set<string>(
          [...dbAnswered, ...scenarioAnswered, ...excludeQuestionIds.map(String)].filter((id) =>
            matchingIds.has(id)
          )
        );
        const seenInMission = new Set<string>(
          dbSeen.filter((id) => matchingIds.has(id) && !answeredInMission.has(id))
        );

        const neverSeenPool = matching.filter(
          (q: any) => !answeredInMission.has(String(q.id)) && !seenInMission.has(String(q.id))
        );
        const seenUnansweredPool = matching.filter(
          (q: any) => !answeredInMission.has(String(q.id)) && seenInMission.has(String(q.id))
        );

        const candidatePool = neverSeenPool.length > 0 ? neverSeenPool : seenUnansweredPool;
        const rawLimit = filters?.limit !== undefined ? Number(filters.limit) : NaN;
        const shuffled = shuffleQuestions(candidatePool);
        const batch = Number.isInteger(rawLimit) && rawLimit > 0 ? shuffled.slice(0, rawLimit) : shuffled;

        const totalMatching = matching.length;
        const completedCount = answeredInMission.size;
        const remainingCount = Math.max(0, totalMatching - completedCount);

        return json(
          200,
          {
            missionId,
            questions: batch.map(stripQuestionAnswerFields),
            totalMatching,
            completedCount,
            remainingCount,
            exhausted: totalMatching > 0 && remainingCount === 0,
            schemaPending: Boolean(progressRes.error && isMissingRelationError(progressRes.error)),
          },
          rl.headers
        );
      }

      if (path.endsWith('/progress')) {
        const parsed = missionProgressUpdateSchema.safeParse(body);
        if (!parsed.success) {
          return json(400, { error: parsed.error.issues[0]?.message || 'Dados inválidos.' }, rl.headers);
        }

        const { missionId, title, filters, answeredQuestionIds, seenQuestionIds } = parsed.data;
        const { data: existing, error: fetchError } = await supabaseAdmin
          .from('mission_progress')
          .select('*')
          .eq('user_id', userId)
          .eq('mission_id', missionId)
          .maybeSingle();

        if (fetchError) {
          if (isMissingRelationError(fetchError)) {
            return json(
              200,
              {
                progress: {
                  answered_question_ids: answeredQuestionIds,
                  seen_question_ids: seenQuestionIds,
                  schemaPending: true,
                },
              },
              rl.headers
            );
          }
          return json(500, { error: 'Erro ao salvar progresso.' }, rl.headers);
        }

        const nextAnswered = [
          ...new Set([...(existing?.answered_question_ids || []).map(String), ...answeredQuestionIds.map(String)]),
        ];
        const nextSeen = [
          ...new Set([
            ...(existing?.seen_question_ids || []).map(String),
            ...seenQuestionIds.map(String),
            ...answeredQuestionIds.map(String),
          ]),
        ];

        await supabaseAdmin.from('mission_progress').upsert(
          {
            user_id: userId,
            mission_id: missionId,
            title: title ?? existing?.title ?? null,
            filters: (filters ?? existing?.filters ?? {}) as Json,
            answered_question_ids: nextAnswered,
            seen_question_ids: nextSeen,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'user_id,mission_id' }
        );

        if (missionId.startsWith('scenario:') && answeredQuestionIds.length > 0) {
          const scenarioId = missionId.slice('scenario:'.length);
          if (scenarioId) {
            await supabaseAdmin
              .from('training_scenarios')
              .update({ answered_question_ids: nextAnswered, updated_at: new Date().toISOString() })
              .eq('id', scenarioId)
              .eq('user_id', userId);
          }
        }

        return json(
          200,
          { progress: { answered_question_ids: nextAnswered, seen_question_ids: nextSeen } },
          rl.headers
        );
      }

      if (path.endsWith('/reset')) {
        const parsed = missionResetSchema.safeParse(body);
        if (!parsed.success) {
          return json(400, { error: parsed.error.issues[0]?.message || 'missionId inválido.' }, rl.headers);
        }

        const missionId = parsed.data.missionId;
        const { error } = await supabaseAdmin
          .from('mission_progress')
          .delete()
          .eq('user_id', userId)
          .eq('mission_id', missionId);

        if (error && !isMissingRelationError(error)) {
          return json(500, { error: 'Erro ao reiniciar missão.' }, rl.headers);
        }

        if (missionId.startsWith('scenario:')) {
          const scenarioId = missionId.slice('scenario:'.length);
          if (scenarioId) {
            await supabaseAdmin
              .from('training_scenarios')
              .update({ answered_question_ids: [], last_question_index: 0 })
              .eq('id', scenarioId)
              .eq('user_id', userId);
          }
        }

        return json(200, { reset: true, missionId }, rl.headers);
      }

      return json(404, { error: 'Rota de missão não encontrada.' }, rl.headers);
    }

    if (event.httpMethod === 'DELETE') {
      const segments = path.split('/').filter(Boolean);
      const rawLast = segments[segments.length - 1] || event.queryStringParameters?.missionId || '';
      let missionId = rawLast;
      try {
        missionId = decodeURIComponent(rawLast);
      } catch {
        missionId = rawLast;
      }
      const parsedId = missionIdSchema.safeParse(missionId);
      if (!parsedId.success || missionId === 'missions') {
        return json(400, { error: 'missionId inválido.' }, rl.headers);
      }

      const { error } = await supabaseAdmin
        .from('mission_progress')
        .delete()
        .eq('user_id', userId)
        .eq('mission_id', parsedId.data);

      if (error && !isMissingRelationError(error)) {
        return json(500, { error: 'Erro ao reiniciar missão.' }, rl.headers);
      }

      if (parsedId.data.startsWith('scenario:')) {
        const scenarioId = parsedId.data.slice('scenario:'.length);
        if (scenarioId) {
          await supabaseAdmin
            .from('training_scenarios')
            .update({ answered_question_ids: [], last_question_index: 0 })
            .eq('id', scenarioId)
            .eq('user_id', userId);
        }
      }

      return json(200, { reset: true, missionId: parsedId.data }, rl.headers);
    }

    return json(405, { error: 'Método não permitido' }, rl.headers);
  } catch (err: any) {
    console.error('Erro em missions function:', err?.message || err);
    return json(500, { error: 'Erro interno em missões.' }, rl.headers);
  }
};
