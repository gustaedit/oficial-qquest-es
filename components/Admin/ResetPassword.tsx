import React, { useState } from 'react';
import { Shield, Lock, Loader2, CheckCircle2, AlertCircle, Eye, EyeOff } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { resetPasswordSchema } from '../../lib/validation';

interface ResetPasswordProps {
  onComplete: () => void;
}

export const ResetPassword: React.FC<ResetPasswordProps> = ({ onComplete }) => {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsed = resetPasswordSchema.safeParse({ password, confirmPassword });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'Verifique os campos informados.');
      return;
    }

    setLoading(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        throw new Error('Link de recuperação expirado ou inválido. Solicite um novo link.');
      }

      const { error: updateError } = await supabase.auth.updateUser({
        password: parsed.data.password,
      });

      if (updateError) throw updateError;
      setDone(true);
      setTimeout(() => {
        onComplete();
      }, 1500);
    } catch (err: any) {
      setError(err?.message || 'Não foi possível redefinir a senha. Solicite um novo link.');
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
            Redefinir Senha
          </h1>
          <p className="text-neutral-400 text-xs font-bold tracking-widest uppercase mt-3">
            Defina uma nova chave de acesso segura
          </p>
        </div>

        <div className="glass-card !bg-white/[0.03] p-8 md:p-10 border-white/10 space-y-6">
          {done ? (
            <div className="space-y-4 text-center">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <h2 className="text-lg font-black uppercase text-white">Senha Atualizada</h2>
              <p className="text-xs text-neutral-300">
                Redirecionando você com segurança...
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5" noValidate>
              <div className="space-y-2">
                <label
                  htmlFor="reset-password"
                  className="block text-[11px] font-black uppercase tracking-widest text-neutral-300 ml-1"
                >
                  Nova Senha
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-neutral-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="reset-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Mínimo 6 caracteres"
                    required
                    className="w-full !bg-black/50 border border-white/15 p-4 pl-11 pr-12 text-sm text-white outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-2xl transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                    className="absolute right-4 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded"
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="reset-confirm-password"
                  className="block text-[11px] font-black uppercase tracking-widest text-neutral-300 ml-1"
                >
                  Confirmar Nova Senha
                </label>
                <input
                  id="reset-confirm-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repita a nova senha"
                  required
                  className="w-full !bg-black/50 border border-white/15 p-4 text-sm text-white outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-2xl transition-all"
                />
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
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Salvar Nova Senha'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
