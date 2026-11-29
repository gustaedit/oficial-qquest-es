import React, { useState } from 'react';
import {
  Shield, ChevronRight, Loader2,
  ArrowLeft, AlertCircle, Eye, EyeOff
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { loginSchema } from '../../lib/validation';

interface AuthProps {
  onLoginSuccess: () => void;
  onGoToLanding: () => void;
  onForgotPassword: () => void;
}

export const Auth: React.FC<AuthProps> = ({
  onLoginSuccess,
  onGoToLanding,
  onForgotPassword,
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'Preencha e-mail e senha válidos.');
      return;
    }

    setLoading(true);

    try {
      const { error: loginError } = await supabase.auth.signInWithPassword({
        email: parsed.data.email,
        password: parsed.data.password,
      });
      if (loginError) throw loginError;

      onLoginSuccess();
    } catch (err: any) {
      setError(
        err?.message || 'FALHA NA AUTENTICAÇÃO: Credenciais inválidas ou comando central não responde.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0A0A0A] flex items-center justify-center px-4 relative overflow-hidden transition-colors duration-500">
      <div className="max-w-md w-full animate-in fade-in zoom-in-95 duration-700 relative z-10">
        <div className="text-center mb-10">
          <div className="inline-block p-5 text-black rounded-[2rem] shadow-2xl bg-primary mb-8">
            <Shield className="w-12 h-12 stroke-[2.5px]" />
          </div>
          <h1 className="text-4xl font-black uppercase italic text-white leading-none">
            Acesso Tático
          </h1>
          <p className="text-neutral-400 text-[10px] font-bold tracking-[4px] uppercase mt-2">
            Área Restrita para Alunos Cadastrados
          </p>
        </div>

        <form onSubmit={handleSubmit} className="glass-card !bg-white/[0.03] p-8 md:p-10 space-y-5 border-white/10 relative overflow-hidden" noValidate>
          <div className="space-y-4">
            <div className="space-y-2">
              <label htmlFor="auth-email" className="block text-[10px] font-black uppercase tracking-widest text-neutral-300 ml-2">
                Identificação (E-mail)
              </label>
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                placeholder="operador@missao.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="w-full bg-black/50 border border-white/15 p-5 pl-6 text-xs font-bold text-white outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-2xl transition-all"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between px-2">
                <label htmlFor="auth-password" className="text-[10px] font-black uppercase tracking-widest text-neutral-300">
                  Chave de Acesso (Senha)
                </label>
                <button
                  type="button"
                  onClick={onForgotPassword}
                  className="text-[10px] font-bold uppercase tracking-wider text-primary hover:underline cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded"
                >
                  Esqueci minha senha
                </button>
              </div>
              <div className="relative">
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="********"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="w-full bg-black/50 border border-white/15 p-5 pl-6 pr-14 text-xs font-bold text-white outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-2xl transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                  className="absolute right-5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded"
                >
                  {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
                </button>
              </div>
            </div>
          </div>

          {error && (
            <div role="alert" className="p-4 bg-red-500/10 border border-red-500/30 rounded-2xl flex items-center gap-3 animate-in shake">
              <AlertCircle className="w-5 h-5 text-red-400 shrink-0" />
              <p className="text-red-300 text-[11px] font-bold leading-tight">{error}</p>
            </div>
          )}

          <div className="space-y-4 pt-2">
            <button
              type="submit"
              disabled={loading}
              className="w-full py-6 text-black font-black uppercase tracking-[0.3em] rounded-2xl shadow-xl bg-primary hover:brightness-110 active:scale-95 disabled:opacity-50 transition-all flex items-center justify-center gap-3 cursor-pointer"
            >
              {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Autenticar'}
              <ChevronRight className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={onGoToLanding}
              className="w-full p-4 border border-white/10 rounded-2xl hover:bg-white/[0.02] hover:border-primary/30 transition-all flex flex-col items-center justify-center gap-2 text-center cursor-pointer"
            >
              <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-primary">
                <ArrowLeft className="w-3 h-3" />
                Não tem uma conta? Adquirir Acesso
              </div>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};