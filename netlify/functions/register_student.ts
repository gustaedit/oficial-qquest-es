import type { Handler } from '@netlify/functions';
import { supabaseAdmin, supabasePublic } from './_shared/supabaseAdmin';
import { jsonResponse } from './_shared/mpClient';

export const handler: Handler = async (event) => {
  // Suporte a CORS preflight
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

    const { name, email, password, isTrial } = JSON.parse(event.body);
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanName = String(name || '').trim();
    const cleanPassword = String(password || '');

    if (!cleanEmail || !cleanPassword || !cleanName) {
      return jsonResponse(400, { error: 'Preencha nome, e-mail e senha.' });
    }

    if (cleanPassword.length < 6) {
      return jsonResponse(400, { error: 'A senha deve ter pelo menos 6 caracteres.' });
    }

    // 1. Verifica se já existe perfil para este e-mail
    const { data: existingProfile } = await supabaseAdmin
      .from('profiles')
      .select('id, is_paid, expires_at, trial_expires_at')
      .eq('email', cleanEmail)
      .maybeSingle();

    if (existingProfile) {
      // Verifica a senha antes de permitir retomada de checkout
      const { data: signInData, error: signInError } = await supabasePublic.auth.signInWithPassword({
        email: cleanEmail,
        password: cleanPassword,
      });

      if (signInError || !signInData.user) {
        return jsonResponse(401, {
          error: 'Este e-mail já está cadastrado. Informe a senha correta da sua conta ou faça login na Área do Aluno.',
        });
      }

      const now = Date.now();
      // hasPaid = true APENAS se is_paid = true E expires_at existe E ainda não expirou
      const hasPaid =
        existingProfile.is_paid === true &&
        !!existingProfile.expires_at &&
        now < new Date(existingProfile.expires_at).getTime();

      if (hasPaid) {
        return jsonResponse(200, {
          success: true,
          alreadyPaid: true,
          userId: existingProfile.id,
          message: 'Conta com acesso Fundador Elite ativo. Faça login na Área do Aluno.',
        });
      }

      // Trial cortesia de 3 dias nunca pode ser concedido/renovado para contas já existentes
      if (isTrial === true) {
        return jsonResponse(400, {
          error: 'O período de teste de 3 dias é exclusivo para novos cadastros.',
        });
      }

      return jsonResponse(200, {
        success: true,
        userId: existingProfile.id,
        existingAccount: true,
      });
    }

    // 2. Cria novo usuário no Supabase Auth
    const { data: authUser, error: authError } = await supabaseAdmin.auth.admin.createUser({
      email: cleanEmail,
      password: cleanPassword,
      email_confirm: true,
      user_metadata: { full_name: cleanName },
    });

    if (authError || !authUser.user) {
      if (
        authError?.message.includes('already been registered') ||
        authError?.message.includes('already exists')
      ) {
        return jsonResponse(400, { error: 'Este e-mail já está em uso. Faça login na Área do Aluno.' });
      }
      return jsonResponse(400, { error: authError?.message || 'Erro ao criar conta.' });
    }

    const userId = authUser.user.id;

    // 3. Calcula Trial de 3 dias apenas para conta nova
    let trialExpiryDate: string | null = null;
    if (isTrial === true) {
      const expiry = new Date();
      expiry.setDate(expiry.getDate() + 3);
      trialExpiryDate = expiry.toISOString();
    }

    // 4. Sincroniza registro em profiles
    const { error: profileError } = await supabaseAdmin
      .from('profiles')
      .upsert(
        {
          id: userId,
          email: cleanEmail,
          aluno_name: cleanName,
          is_paid: false,
          trial_expires_at: trialExpiryDate,
          plan_type: isTrial === true ? 'trial' : 'free',
        },
        { onConflict: 'id' }
      );

    if (profileError) {
      console.error('❌ Erro ao salvar em profiles:', profileError.message);
      await supabaseAdmin.auth.admin.deleteUser(userId);
      return jsonResponse(500, { error: 'Erro ao criar perfil do estudante.' });
    }

    return jsonResponse(200, {
      success: true,
      userId,
      isTrial: isTrial === true,
    });
  } catch (error: any) {
    console.error('❌ Erro em register_student:', error?.message || error);
    return jsonResponse(500, { error: 'Erro interno ao processar cadastro.' });
  }
};
