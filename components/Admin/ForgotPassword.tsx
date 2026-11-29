import React, { useState } from 'react';
import { Shield, ArrowLeft, Mail, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { forgotPasswordSchema } from '../../lib/validation';

interface ForgotPasswordProps {
  onBackToLogin: () => void;
}

export const ForgotPassword: React.FC<ForgotPasswordProps> = ({ onBackToLogin }) => {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsed = forgotPasswordSchema.safeParse({ email });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'Informe um e-mail válido.');
      return;
    }

    setLoading(true);
    try {
      const redirectTo = `${window.location.origin}/redefinir-senha`;
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
        redirectTo,
      });

      if (resetError) throw resetError;
      setSent(true);
    } catch (err: any) {
      setError(
        err?.message || 'Não foi possível enviar o e-mail de recuperação. Tente novamente em instantes.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0A0A0A] flex items-center justify-center px-4 relative overflow-hidden">
      <div className="max-w-md w-full animate-in fade-in zoom-in-95 duration-500 relative z-10">
        <div className="text-center mb-10">
          <div className="inline-block p-5 text-black rounded-[2rem] shadow-2xl bg-primary mb-6">
            <Shield className="w-10 h-10 stroke-[2.5px]" />
          </div>
          <h1 className="text-3xl font-black uppercase italic text-white leading-none">
            Recuperar Senha
          </h1>
          <p className="text-neutral-400 text-xs font-bold tracking-widest uppercase mt-3">
            Enviaremos um link seguro para o seu e-mail
          </p>
        </div>

        <div className="glass-card !bg-white/[0.03] p-8 md:p-10 border-white/10 space-y-6">
          {sent ? (
            <div className="space-y-5 text-center">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <div className="space-y-2">
                <h2 className="text-lg font-black uppercase text-white">Verifique seu E-mail</h2>
                <p className="text-xs text-neutral-300 leading-relaxed">
                  Se o endereço <strong className="text-white">{email}</strong> estiver cadastrado, você receberá um link para criar uma nova senha nos próximos minutos.
                </p>
              </div>
              <button
                type="button"
                onClick={onBackToLogin}
                className="w-full py-4 bg-primary text-black font-black uppercase tracking-widest text-xs rounded-2xl hover:brightness-110 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                Voltar para o Login
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5" noValidate>
              <div className="space-y-2">
                <label
                  htmlFor="forgot-email"
                  className="block text-[11px] font-black uppercase tracking-widest text-neutral-300 ml-1"
                >
                  E-mail cadastrado
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-neutral-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="forgot-email"
                    type="email"
                    autoComplete="email"
                    placeholder="seu@email.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    className="w-full !bg-black/50 border border-white/15 p-4 pl-11 text-sm font-medium text-white outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-2xl transition-all"
                  />
                </div>
              </div>

              {error && (
                <div role="alert" className="p-4 bg-red-500/10 border border-red-500/30 rounded-2xl flex items-center gap-3">
                  <AlertCircle className="w-5 h-5 text-red-400 shrink-0" />
                  <p className="text-red-300 text-xs font-bold leading-tight">{error}</p>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-4 text-black font-black uppercase tracking-[0.2em] text-xs rounded-2xl bg-primary hover:brightness-110 disabled:opacity-50 transition-all flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Enviar Link de Recuperação'}
              </button>

              <button
                type="button"
                onClick={onBackToLogin}
                className="w-full py-3 text-neutral-400 hover:text-primary text-xs font-bold uppercase tracking-widest flex items-center justify-center gap-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-xl"
              >
                <ArrowLeft className="w-4 h-4" /> Voltar ao Login
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
