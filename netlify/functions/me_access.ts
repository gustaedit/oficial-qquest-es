import {
  checkRateLimit,
  handleCors,
  json,
  resolveAuthenticatedUser,
  type NetlifyEvent,
} from './_shared/authGuard';

export const handler = async (event: NetlifyEvent) => {
  const cors = handleCors(event);
  if (cors) return cors;

  if (event.httpMethod !== 'GET') {
    return json(405, { error: 'Método não permitido' });
  }

  const rl = await checkRateLimit(event, 'status', 60, 5 * 60 * 1000);
  if (!rl.allowed) {
    return json(429, { error: 'Muitas requisições em sequência. Aguarde alguns instantes.' }, rl.headers);
  }

  try {
    const resolved = await resolveAuthenticatedUser(event);
    if (!resolved.user) {
      return resolved.errorResponse!;
    }

    const { data: profile, error } = await resolved.admin
      .from('profiles')
      .select('aluno_name, is_paid, expires_at, trial_expires_at, plan_type')
      .eq('id', resolved.user.id)
      .maybeSingle();

    if (error) {
      return json(500, { error: 'Erro ao consultar perfil do aluno.' }, rl.headers);
    }

    if (!profile) {
      return json(
        200,
        {
          hasAccess: false,
          isPaid: false,
          planType: 'free',
          expiresAt: null,
          trialExpiresAt: null,
          alunoName: null,
        },
        rl.headers
      );
    }

    const now = Date.now();
    const hasPaidAccess =
      profile.is_paid === true &&
      !!profile.expires_at &&
      now < new Date(profile.expires_at).getTime();

    const hasTrialAccess =
      !!profile.trial_expires_at &&
      now < new Date(profile.trial_expires_at).getTime();

    return json(
      200,
      {
        hasAccess: hasPaidAccess || hasTrialAccess,
        isPaid: hasPaidAccess,
        planType: profile.plan_type ?? 'free',
        expiresAt: profile.expires_at ?? null,
        trialExpiresAt: profile.trial_expires_at ?? null,
        alunoName: profile.aluno_name ?? null,
      },
      rl.headers
    );
  } catch (err: any) {
    console.error('Erro em me_access:', err?.message || err);
    return json(500, { error: 'Erro ao validar acesso.' }, rl.headers);
  }
};
