import crypto from 'node:crypto';
import {
  commentQuerySchema,
  createCommentSchema,
  uuidOrIdParamSchema,
} from '../../lib/validation';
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

  const rl = await checkRateLimit(event, 'comments', 60, 60 * 1000);
  if (!rl.allowed) {
    return json(429, { error: 'Muitas requisições em sequência. Aguarde alguns instantes.' }, rl.headers);
  }

  try {
    const auth = await requireActiveAccess(event);
    if (auth.errorResponse || !auth.admin || !auth.user) {
      return auth.errorResponse!;
    }

    if (event.httpMethod === 'GET') {
      const parsed = commentQuerySchema.safeParse(event.queryStringParameters || {});
      if (!parsed.success) {
        return json(400, { error: 'Parâmetro questionId obrigatório.' }, rl.headers);
      }

      const { data, error } = await auth.admin
        .from('question_comments')
        .select('*')
        .eq('questionId', parsed.data.questionId)
        .not('id', 'like', 'bizu_%')
        .not('id', 'like', 'fav_%')
        .order('likes', { ascending: false })
        .limit(20);

      if (error) {
        return json(500, { error: 'Erro ao carregar comentários.' }, rl.headers);
      }
      return json(200, { comments: data || [] }, rl.headers);
    }

    if (event.httpMethod === 'POST') {
      const segments = (event.path || '').split('/').filter(Boolean);
      const isLikeRoute = segments[segments.length - 1] === 'like' && segments.length >= 2;

      if (isLikeRoute) {
        const rawId = segments[segments.length - 2] || '';
        const parsedId = uuidOrIdParamSchema.safeParse(decodeURIComponent(rawId));
        if (!parsedId.success) {
          return json(400, { error: 'Identificador de comentário inválido.' }, rl.headers);
        }

        const { data: existing } = await auth.admin
          .from('question_comments')
          .select('id, likes')
          .eq('id', parsedId.data)
          .maybeSingle();

        if (!existing) {
          return json(404, { error: 'Comentário não encontrado.' }, rl.headers);
        }

        const nextLikes = (existing.likes || 0) + 1;
        const { error } = await auth.admin
          .from('question_comments')
          .update({ likes: nextLikes })
          .eq('id', parsedId.data);

        if (error) {
          return json(500, { error: 'Erro ao curtir comentário.' }, rl.headers);
        }
        return json(200, { likes: nextLikes }, rl.headers);
      }

      let body: unknown = {};
      try {
        body = event.body ? JSON.parse(event.body) : {};
      } catch {
        return json(400, { error: 'JSON inválido.' }, rl.headers);
      }

      const parsed = createCommentSchema.safeParse(body);
      if (!parsed.success) {
        return json(
          400,
          { error: parsed.error.issues[0]?.message || 'Comentário inválido.' },
          rl.headers
        );
      }

      const comment = {
        id: `comm_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
        questionId: parsed.data.questionId,
        userEmail: auth.user.email || 'operador',
        text: parsed.data.text,
        likes: 0,
        createdAt: Date.now(),
      };

      const { error } = await auth.admin.from('question_comments').insert([comment]);
      if (error) {
        return json(500, { error: 'Erro ao salvar comentário.' }, rl.headers);
      }
      return json(201, { comment }, rl.headers);
    }

    return json(405, { error: 'Método não permitido' }, rl.headers);
  } catch (err: any) {
    console.error('Erro em comments:', err?.message || err);
    return json(500, { error: 'Erro interno em comentários.' }, rl.headers);
  }
};
