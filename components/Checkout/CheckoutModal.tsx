import React, { useState, useEffect, useCallback } from 'react';
import { motion } from 'motion/react';
import { Shield, ArrowRight, X, Lock, CreditCard, Zap, Copy, Check, Loader2, QrCode } from 'lucide-react';
import { Payment, initMercadoPago } from '@mercadopago/sdk-react';
import { supabase } from '../../lib/supabase';
import { registerStudentSchema } from '../../lib/validation';
import type { SelectedPlan } from '../Landing/Pricing';

interface CheckoutModalProps {
  plan: SelectedPlan;
  initialUser?: { id: string; email: string; name?: string } | null;
  onClose: () => void;
  onAccessGranted: () => void;
  onOpenLegal?: (page: 'privacy' | 'terms') => void;
}

interface PixData {
  paymentId: string;
  qr_code: string | null;
  qr_code_base64: string | null;
  ticket_url: string | null;
}

let mpBrickInitialized = false;

async function parseJsonResponse(res: Response): Promise<{ isJson: boolean; data: any }> {
  const text = await res.text();
  try {
    return { isJson: true, data: text ? JSON.parse(text) : {} };
  } catch {
    return { isJson: false, data: null };
  }
}

export const CheckoutModal: React.FC<CheckoutModalProps> = ({
  plan,
  initialUser = null,
  onClose,
  onAccessGranted,
  onOpenLegal,
}) => {
  const [step, setStep] = useState<'identify' | 'payment' | 'pix'>(initialUser ? 'payment' : 'identify');
  const [preferenceId, setPreferenceId] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(initialUser?.id || null);
  const [loading, setLoading] = useState(Boolean(initialUser));
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [email, setEmail] = useState(initialUser?.email || '');
  const [name, setName] = useState(initialUser?.name || '');
  const [password, setPassword] = useState('');

  const [isTrialLink, setIsTrialLink] = useState(false);
  const [pixData, setPixData] = useState<PixData | null>(null);
  const [copiedPix, setCopiedPix] = useState(false);

  useEffect(() => {
    const publicKey = import.meta.env.VITE_MERCADO_PAGO_PUBLIC_KEY;
    if (!mpBrickInitialized && publicKey) {
      initMercadoPago(publicKey, { locale: 'pt-BR' });
      mpBrickInitialized = true;
    }
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get('trial') === 'true') {
      setIsTrialLink(true);
    }
  }, []);

  const createPreference = useCallback(async (uid: string, userEmail: string) => {
    const response = await fetch('/api/create_preference', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId: uid,
        email: userEmail,
      }),
    });
    const { isJson, data } = await parseJsonResponse(response);
    if (!isJson) {
      throw new Error('Checkout de pagamento indisponível neste ambiente estático. Configure o backend ou utilize o acesso cortesia (?trial=true).');
    }
    if (!response.ok || !data?.id) {
      throw new Error(data?.error || 'Não foi possível iniciar o checkout.');
    }
    setPreferenceId(data.id);
    setStep('payment');
  }, []);

  // Se o aluno já está logado (veio do PaymentGate), gera preferência direto
  useEffect(() => {
    if (!initialUser?.id || !initialUser?.email) return;
    let active = true;
    setLoading(true);
    createPreference(initialUser.id, initialUser.email)
      .catch((err: any) => {
        if (active) setErrorMsg(err.message || 'Erro ao preparar pagamento.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [initialUser, createPreference]);

  // Polling automático quando há Pix pendente aguardando confirmação do Webhook
  useEffect(() => {
    if (step !== 'pix' || !pixData?.paymentId) return;

    const interval = window.setInterval(async () => {
      try {
        const res = await fetch(`/api/payment_status?paymentId=${encodeURIComponent(pixData.paymentId)}`);
        const { isJson, data } = await parseJsonResponse(res);
        if (!isJson || !data) return;
        if (data.isPaid || data.status === 'approved') {
          window.clearInterval(interval);
          if (!initialUser && email && password) {
            await supabase.auth.signInWithPassword({ email, password });
          }
          onAccessGranted();
          onClose();
        }
      } catch {
        // Ignora erro transitório de rede durante polling
      }
    }, 4000);

    return () => window.clearInterval(interval);
  }, [step, pixData, initialUser, email, password, onAccessGranted, onClose]);

  const currentIsTrial = !initialUser && (isTrialLink || plan.isTrial);

  const handleIdentificationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const parsed = registerStudentSchema.safeParse({
      name,
      email,
      password,
      isTrial: currentIsTrial,
    });

    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message || 'Verifique os dados informados.');
      return;
    }

    setLoading(true);

    try {
      const registerResponse = await fetch('/api/register_student', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });

      const { isJson, data: registerData } = await parseJsonResponse(registerResponse);

      if (!isJson) {
        if (currentIsTrial) {
          await supabase.auth.signInWithPassword({ email: parsed.data.email, password: parsed.data.password });
          if (window.location.search.includes('trial=')) {
            window.history.replaceState({}, document.title, window.location.pathname);
          }
          onAccessGranted();
          onClose();
          return;
        }
        setErrorMsg('Servidor de pagamento indisponível neste ambiente. Utilize o acesso cortesia (?trial=true) ou configure o backend.');
        setLoading(false);
        return;
      }

      if (!registerResponse.ok) {
        setErrorMsg(registerData?.error || 'Erro ao registrar os dados.');
        setLoading(false);
        return;
      }

      setUserId(registerData.userId);

      // Fluxo Trial 3 Dias: autentica automaticamente e entra direto na plataforma
      if (currentIsTrial) {
        await supabase.auth.signInWithPassword({ email: parsed.data.email, password: parsed.data.password });
        if (window.location.search.includes('trial=')) {
          window.history.replaceState({}, document.title, window.location.pathname);
        }
        onAccessGranted();
        onClose();
        return;
      }

      await createPreference(registerData.userId, parsed.data.email);
    } catch (error: any) {
      console.error('Erro ao iniciar checkout:', error);
      setErrorMsg(error?.message || 'Erro ao iniciar ambiente de cadastro. Tente novamente.');
      setStep('identify');
    } finally {
      setLoading(false);
    }
  };

  const handlePaymentSubmit = async (param: any) => {
    setErrorMsg(null);
    try {
      const response = await fetch('/api/process_payment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          formData: param.formData,
          userId,
        }),
      });

      const { isJson, data } = await parseJsonResponse(response);
      if (!isJson || !data) {
        setErrorMsg('Servidor de pagamento indisponível neste ambiente.');
        return;
      }

      if (data.status === 'approved') {
        if (!initialUser && email && password) {
          await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
        }
        onAccessGranted();
        onClose();
        return;
      }

      if ((data.status === 'pending' || data.status === 'in_process') && data.pix?.qr_code) {
        setPixData({
          paymentId: String(data.id),
          qr_code: data.pix.qr_code,
          qr_code_base64: data.pix.qr_code_base64,
          ticket_url: data.pix.ticket_url,
        });
        setStep('pix');
        return;
      }

      if (data.status === 'rejected') {
        setErrorMsg(`Pagamento recusado (${data.status_detail || 'verifique os dados do cartão'}).`);
        return;
      }

      setErrorMsg(data.error || `Status do pagamento: ${data.status || 'Pendente/Em Análise'}`);
    } catch (error) {
      console.error(error);
      setErrorMsg('Erro de conexão ao processar pagamento.');
    }
  };

  const copyPixCode = async () => {
    if (!pixData?.qr_code) return;
    await navigator.clipboard.writeText(pixData.qr_code);
    setCopiedPix(true);
    setTimeout(() => setCopiedPix(false), 2500);
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-neutral-950/90 backdrop-blur-xl"
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label="Checkout de Acesso"
        initial={{ scale: 0.9, y: 20 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.9, y: 20 }}
        className="bg-[#111111] border border-white/10 rounded-[40px] w-full max-w-lg overflow-hidden shadow-2xl relative text-white"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar janela de checkout"
          className="absolute top-6 right-6 text-neutral-400 hover:text-white transition-colors z-10 cursor-pointer rounded-full p-1"
        >
          <X className="w-6 h-6" />
        </button>

        <div className="p-8 pb-0 text-center">
          <div className="bg-primary w-14 h-14 rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-[0_0_30px_rgba(250,204,21,0.2)]">
            {currentIsTrial ? (
              <Zap className="text-neutral-950 w-7 h-7 fill-current" />
            ) : step === 'pix' ? (
              <QrCode className="text-neutral-950 w-7 h-7" />
            ) : (
              <Shield className="text-neutral-950 w-7 h-7" />
            )}
          </div>
          <h2 className="text-2xl font-black uppercase italic tracking-tighter mb-1">
            {currentIsTrial ? 'Ingresso Cortesia' : step === 'pix' ? 'Pagamento via Pix' : 'Acesso Tático'}
          </h2>
          <p className="text-neutral-500 text-[10px] font-bold tracking-[4px] uppercase mb-6">
            {currentIsTrial
              ? 'Recrutamento Trial 3 Dias'
              : step === 'pix'
                ? 'Aguardando Confirmação Instantânea'
                : 'Autenticação de Operador'}
          </p>

          <div className="bg-white/5 rounded-2xl p-4 mb-6 flex items-center justify-between border border-white/5 text-sm">
            <div className="text-left">
              <p className="text-[10px] text-neutral-400 uppercase font-bold">Plano</p>
              <p className="font-bold text-primary">{plan.title}</p>
            </div>
            <div className="text-right">
              <p className="text-[10px] text-neutral-400 uppercase font-bold">Investimento</p>
              <p className="font-bold">
                {currentIsTrial ? (
                  <span className="text-cyan-400 font-black">R$ 0,00 (GRÁTIS)</span>
                ) : (
                  `R$ ${plan.price.toFixed(2).replace('.', ',')}`
                )}
              </p>
            </div>
          </div>
        </div>

        <div className="p-8 pt-0 max-h-[55vh] overflow-y-auto custom-scrollbar">
          {errorMsg && (
            <div className="mb-4 p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs font-bold text-center">
              {errorMsg}
            </div>
          )}

          {step === 'identify' && (
            <form onSubmit={handleIdentificationSubmit} className="space-y-4">
              <p className="text-xs text-neutral-400 text-center mb-2">
                {currentIsTrial
                  ? 'Monte suas credenciais táticas para liberar os 3 dias de degustação livre sem compromisso:'
                  : 'Crie suas credenciais de acesso para a plataforma de simulados:'}
              </p>
              <div>
                <label htmlFor="checkout-name" className="block text-xs font-bold uppercase text-neutral-300 mb-1">Nome Completo</label>
                <input
                  id="checkout-name"
                  type="text"
                  autoComplete="name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex: Aluno Soldado Silva"
                  className="w-full !bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-sm focus-visible:ring-2 focus-visible:ring-primary text-white transition-colors"
                />
              </div>
              <div>
                <label htmlFor="checkout-email" className="block text-xs font-bold uppercase text-neutral-300 mb-1">E-mail de Acesso</label>
                <input
                  id="checkout-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="seu@email.com"
                  className="w-full !bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-sm focus-visible:ring-2 focus-visible:ring-primary text-white transition-colors"
                />
              </div>
              <div>
                <label htmlFor="checkout-password" className="block text-xs font-bold uppercase text-neutral-300 mb-1">Senha do Painel do Aluno</label>
                <input
                  id="checkout-password"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mínimo 6 caracteres"
                  className="w-full !bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-sm focus-visible:ring-2 focus-visible:ring-primary text-white transition-colors"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full py-4 mt-2 bg-primary text-neutral-950 font-black rounded-xl hover:bg-primary/90 transition-all flex items-center justify-center gap-2 text-sm shadow-lg shadow-primary/10 disabled:opacity-50 cursor-pointer"
              >
                {loading ? (
                  <span className="flex items-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin" /> PROCESSANDO...
                  </span>
                ) : currentIsTrial ? (
                  'ATIVAR ACESSO CORTESIA'
                ) : (
                  'PROSSEGUIR PARA O PAGAMENTO'
                )}
                {!loading && <ArrowRight className="w-4 h-4" />}
              </button>
              <p className="text-[11px] text-neutral-400 text-center leading-relaxed pt-1">
                Ao continuar, você concorda com nossos{' '}
                <a
                  href="/termos"
                  onClick={(e) => {
                    if (onOpenLegal) {
                      e.preventDefault();
                      onClose();
                      onOpenLegal('terms');
                    }
                  }}
                  className="text-primary underline hover:text-primary/80"
                >
                  Termos de Uso
                </a>{' '}
                e{' '}
                <a
                  href="/privacidade"
                  onClick={(e) => {
                    if (onOpenLegal) {
                      e.preventDefault();
                      onClose();
                      onOpenLegal('privacy');
                    }
                  }}
                  className="text-primary underline hover:text-primary/80"
                >
                  Política de Privacidade (LGPD)
                </a>
                .
              </p>
            </form>
          )}

          {step === 'payment' && (loading || !preferenceId) && (
            <div className="py-16 flex flex-col items-center justify-center gap-4">
              <div className="w-10 h-10 border-4 border-primary border-t-transparent rounded-full animate-spin" />
              <p className="text-neutral-400 font-bold text-xs tracking-wider text-center px-4">
                PREPARANDO AMBIENTE SEGURO MERCADO PAGO...
              </p>
            </div>
          )}

          {step === 'payment' && !loading && preferenceId && (
            <div className="animate-in">
              {import.meta.env.VITE_MERCADO_PAGO_PUBLIC_KEY ? (
                <Payment
                  initialization={{ preferenceId, amount: plan.price }}
                  customization={{
                    visual: { style: { theme: 'dark' } },
                    paymentMethods: { creditCard: 'all', bankTransfer: 'all', maxInstallments: 12 },
                  }}
                  onSubmit={handlePaymentSubmit}
                />
              ) : (
                <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs font-bold text-center">
                  Chave pública do Mercado Pago (VITE_MERCADO_PAGO_PUBLIC_KEY) não configurada no ambiente.
                </div>
              )}
            </div>
          )}

          {step === 'pix' && pixData && (
            <div className="space-y-5 text-center animate-in">
              {pixData.qr_code_base64 && (
                <div className="bg-white p-4 rounded-2xl w-fit mx-auto">
                  <img
                    src={`data:image/png;base64,${pixData.qr_code_base64}`}
                    alt="QR Code Pix"
                    className="w-48 h-48"
                  />
                </div>
              )}

              <p className="text-xs text-neutral-400">
                Escaneie o QR Code acima ou copie o código Pix abaixo. Assim que o pagamento for confirmado, seu acesso anual será liberado automaticamente.
              </p>

              {pixData.qr_code && (
                <button
                  type="button"
                  onClick={copyPixCode}
                  className="w-full py-3.5 px-4 bg-primary text-neutral-950 font-black rounded-xl flex items-center justify-center gap-2 text-xs uppercase tracking-wider hover:bg-primary/90 transition-all cursor-pointer"
                >
                  {copiedPix ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  {copiedPix ? 'Código Pix Copiado!' : 'Copiar Código Pix'}
                </button>
              )}

              <div className="flex items-center justify-center gap-2 text-[11px] text-primary font-bold">
                <Loader2 className="w-4 h-4 animate-spin" />
                Aguardando confirmação automática do banco...
              </div>
            </div>
          )}
        </div>

        <div className="p-4 bg-white/5 border-t border-white/5 flex items-center justify-center gap-4 text-[9px] text-neutral-500 font-bold uppercase tracking-widest">
          <span className="flex items-center gap-1"><Lock className="w-3 h-3" /> Seguro</span>
          <span className="flex items-center gap-1"><Shield className="w-3 h-3" /> {currentIsTrial ? 'Acesso Direto' : 'Mercado Pago'}</span>
          <span className="flex items-center gap-1"><CreditCard className="w-3 h-3" /> Criptografado</span>
        </div>
      </motion.div>
    </motion.div>
  );
};
