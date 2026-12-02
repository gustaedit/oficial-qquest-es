import React, { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import { Mail, Lock, ShieldCheck, CreditCard, RefreshCcw, CheckCircle2, Loader2, Palette } from 'lucide-react';
import { ThemeSelector } from './ThemeSelector';

interface AccessInfo {
  planType: string;
  expiresAt: string | null;
  trialExpiresAt: string | null;
  isPaid: boolean;
}

interface UserProfileProps {
  accessInfo?: AccessInfo | null;
}

export const UserProfile: React.FC<UserProfileProps> = ({ accessInfo }) => {
  const [user, setUser] = useState<any>(null);
  const [profile, setProfile] = useState<{
    aluno_name: string | null;
    is_paid: boolean;
    expires_at: string | null;
    trial_expires_at: string | null;
    plan_type: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [message, setMessage] = useState({ type: '', text: '' });

  useEffect(() => {
    const getUserData = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      setUser(user);
      if (user) {
        const { data: { session } } = await supabase.auth.getSession();
        const token = session?.access_token;
        if (token && token !== 'mock-token') {
          try {
            const res = await fetch('/api/me/access', {
              headers: { Authorization: `Bearer ${token}` },
            });
            if (res.ok) {
              const info = await res.json();
              setProfile({
                aluno_name: info.alunoName ?? null,
                is_paid: Boolean(info.isPaid),
                expires_at: info.expiresAt ?? null,
                trial_expires_at: info.trialExpiresAt ?? null,
                plan_type: info.planType ?? 'free',
              });
              setLoading(false);
              return;
            }
          } catch {
            // fallback below
          }
        }
        const { data } = await supabase
          .from('profiles')
          .select('aluno_name, is_paid, expires_at, trial_expires_at, plan_type')
          .eq('id', user.id)
          .maybeSingle();
        if (data) setProfile(data);
      }
      setLoading(false);
    };
    getUserData();
  }, []);

  const effectivePaid = profile?.is_paid ?? accessInfo?.isPaid ?? false;
  const effectiveExpiresAt = profile?.expires_at ?? accessInfo?.expiresAt ?? null;
  const effectiveTrialExpiresAt = profile?.trial_expires_at ?? accessInfo?.trialExpiresAt ?? null;
  const activeExpiry = effectivePaid ? effectiveExpiresAt : effectiveTrialExpiresAt;
  const formattedExpiry = activeExpiry
    ? new Date(activeExpiry).toLocaleDateString('pt-BR')
    : null;
  const planTitle = effectivePaid
    ? 'Fundador Elite (Anual)'
    : effectiveTrialExpiresAt
      ? 'Cortesia Trial (3 Dias)'
      : 'Acesso Pendente';

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6 || newPassword.length > 128) {
      setMessage({ type: 'error', text: 'A senha deve ter entre 6 e 128 caracteres.' });
      return;
    }

    setUpdating(true);
    const { error } = await supabase.auth.updateUser({ password: newPassword });

    if (error) {
      setMessage({ type: 'error', text: error.message });
    } else {
      setMessage({ type: 'success', text: 'Senha atualizada com sucesso!' });
      setNewPassword('');
    }
    setUpdating(false);
  };

  if (loading) return <div className="flex justify-center py-20"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>;

  return (
    <div className="max-w-4xl mx-auto space-y-6 md:space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">

      {/* CARD DE IDENTIDADE */}
      <div className="reading-card bg-white dark:bg-white/[0.03] border border-gray-300 dark:border-white/10 p-5 md:p-8 rounded-2xl md:rounded-[2.5rem] flex flex-col md:flex-row items-center gap-5 md:gap-8">
        <div className="w-16 h-16 md:w-20 md:h-20 bg-primary flex items-center justify-center rounded-2xl md:rounded-3xl shadow-lg shadow-primary/20">
          <span className="text-2xl md:text-3xl font-black text-black">{user?.email?.substring(0, 2).toUpperCase()}</span>
        </div>
        <div className="text-center md:text-left flex-1 min-w-0">
          <h3 className="text-xl md:text-2xl font-black uppercase italic text-gray-900 dark:text-white">Perfil Operacional</h3>
          <div className="flex flex-wrap justify-center md:justify-start gap-3 md:gap-4 mt-2">
            <div className="reading-muted flex items-center gap-2 text-gray-500 dark:text-white/40 text-[10px] font-black uppercase tracking-widest">
              <Mail className="w-3.5 h-3.5" /> {user?.email}
            </div>
            <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-500 text-[10px] font-black uppercase tracking-widest">
              <ShieldCheck className="w-3.5 h-3.5" /> Conta Ativa
            </div>
          </div>
        </div>
      </div>

      {/* TEMA DE LEITURA */}
      <section className="reading-card bg-white dark:bg-white/[0.03] border border-gray-300 dark:border-white/10 p-5 md:p-8 rounded-2xl md:rounded-[2.5rem] space-y-4">
        <div className="flex items-center gap-3">
          <div className="reading-badge p-3 bg-gray-100 dark:bg-white/5 rounded-2xl text-primary"><Palette className="w-5 h-5" /></div>
          <div>
            <h4 className="text-sm font-black uppercase tracking-widest">Tema de Leitura</h4>
            <p className="reading-muted text-xs text-gray-500 dark:text-white/40">Escolha a paleta ideal para conforto visual durante os estudos</p>
          </div>
        </div>
        <ThemeSelector variant="grid" />
      </section>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">

        {/* SEGURANÇA */}
        <section className="reading-card bg-white dark:bg-white/[0.03] border border-gray-300 dark:border-white/10 p-5 md:p-8 rounded-2xl md:rounded-[2.5rem] space-y-6">
          <div className="flex items-center gap-4">
            <div className="reading-badge p-3 bg-gray-100 dark:bg-white/5 rounded-2xl text-primary"><Lock className="w-5 h-5" /></div>
            <h4 className="text-sm font-black uppercase tracking-widest">Segurança</h4>
          </div>

          <form onSubmit={handleUpdatePassword} className="space-y-4">
            <div className="space-y-2">
              <label htmlFor="profile-new-password" className="block text-[10px] font-black uppercase text-gray-500 dark:text-gray-300 ml-2">
                Nova Senha
              </label>
              <input
                id="profile-new-password"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full bg-gray-100 dark:bg-black/40 border border-gray-300 dark:border-white/10 p-4 rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-primary text-sm"
                placeholder="Introduza a nova senha"
              />
            </div>
            {message.text && (
              <div role="alert" className={`p-4 rounded-xl text-[10px] font-black uppercase ${message.type === 'success' ? 'bg-emerald-500/10 text-emerald-500' : 'bg-red-500/10 text-red-500'}`}>
                {message.text}
              </div>
            )}
            <button disabled={updating} className="w-full py-4 bg-primary text-black font-black uppercase text-[10px] tracking-widest rounded-2xl hover:brightness-110 transition-all flex items-center justify-center gap-2 cursor-pointer">
              {updating ? <RefreshCcw className="w-4 h-4 animate-spin" /> : 'Atualizar Credenciais'}
            </button>
          </form>
        </section>

        {/* SUBSCRIÇÃO */}
        <section className="reading-card bg-white dark:bg-white/[0.03] border border-gray-300 dark:border-white/10 p-5 md:p-8 rounded-2xl md:rounded-[2.5rem] space-y-6">
          <div className="flex items-center gap-4">
            <div className="reading-badge p-3 bg-gray-100 dark:bg-white/5 rounded-2xl text-primary"><CreditCard className="w-5 h-5" /></div>
            <h4 className="text-sm font-black uppercase tracking-widest">Assinatura</h4>
          </div>
          <div className="reading-badge p-5 md:p-6 bg-primary/5 border border-primary/20 rounded-2xl md:rounded-[2rem]">
            <p className="text-[10px] font-black text-primary uppercase mb-1">Status do Plano</p>
            <h5 className="text-2xl font-black italic uppercase text-gray-900 dark:text-white">{planTitle}</h5>
            {formattedExpiry && (
              <p className="reading-muted text-[11px] font-bold text-gray-500 dark:text-white/50 mt-1">
                Válido até: <span className="text-primary">{formattedExpiry}</span>
              </p>
            )}
            <ul className="mt-4 space-y-2">
              <li className="flex items-center gap-2 text-[9px] font-black uppercase text-gray-600 dark:text-gray-400"><CheckCircle2 className="w-3 h-3 text-primary" /> Acesso Total PC-BA</li>
              <li className="flex items-center gap-2 text-[9px] font-black uppercase text-gray-600 dark:text-gray-400"><CheckCircle2 className="w-3 h-3 text-primary" /> Simulados Ilimitados</li>
            </ul>
          </div>
        </section>
      </div>
    </div>
  );
};