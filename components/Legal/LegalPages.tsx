import React from 'react';
import { Shield, ArrowLeft, FileText, Lock } from 'lucide-react';

interface LegalPageProps {
  page: 'privacy' | 'terms';
  onBack: () => void;
  onNavigate: (page: 'privacy' | 'terms') => void;
}

export const LegalPages: React.FC<LegalPageProps> = ({ page, onBack, onNavigate }) => {
  const isPrivacy = page === 'privacy';

  return (
    <div className="min-h-screen bg-neutral-950 text-white py-12 px-6">
      <div className="max-w-4xl mx-auto space-y-8 animate-in fade-in duration-500">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-6">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/5 border border-white/10 text-xs font-bold uppercase tracking-wider text-neutral-300 hover:text-primary hover:border-primary/40 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <ArrowLeft className="w-4 h-4" /> Voltar
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('terms')}
              className={`px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                !isPrivacy ? 'bg-primary text-neutral-950' : 'bg-white/5 text-neutral-400 hover:text-white'
              }`}
            >
              Termos de Uso
            </button>
            <button
              type="button"
              onClick={() => onNavigate('privacy')}
              className={`px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                isPrivacy ? 'bg-primary text-neutral-950' : 'bg-white/5 text-neutral-400 hover:text-white'
              }`}
            >
              Privacidade (LGPD)
            </button>
          </div>
        </div>

        <article className="glass-card !bg-white/[0.03] border border-white/10 p-8 md:p-12 space-y-8 leading-relaxed text-neutral-300">
          <header className="space-y-3 border-b border-white/10 pb-6">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 border border-primary/20 text-primary text-[11px] font-black uppercase tracking-widest">
              {isPrivacy ? <Lock className="w-3.5 h-3.5" /> : <FileText className="w-3.5 h-3.5" />}
              {isPrivacy ? 'Conformidade LGPD · Lei 13.709/2018' : 'Regras da Plataforma'}
            </div>
            <h1 className="text-3xl md:text-4xl font-black uppercase italic tracking-tight text-white">
              {isPrivacy ? 'Política de Privacidade' : 'Termos de Uso'}
            </h1>
            <p className="text-xs text-neutral-400">
              Última atualização: 28 de novembro de 2026 · Projeto Selva Questões
            </p>
          </header>

          {isPrivacy ? (
            <div className="space-y-6 text-sm">
              <section className="space-y-2">
                <h2 className="text-lg font-bold text-white">1. Controlador e Finalidade do Tratamento</h2>
                <p>
                  O <strong>Projeto Selva Questões</strong> coleta e trata dados pessoais exclusivamente para viabilizar o acesso à plataforma educacional de simulados e banco de questões para concursos públicos, cumprir obrigações legais e processar pagamentos com segurança, em estrita observância à Lei Geral de Proteção de Dados (Lei nº 13.709/2018 — LGPD).
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-lg font-bold text-white">2. Dados Coletados</h2>
                <ul className="list-disc pl-5 space-y-1.5 text-neutral-300">
                  <li><strong>Dados cadastrais:</strong> nome completo, endereço de e-mail e identificador único de conta.</li>
                  <li><strong>Dados de autenticação e segurança:</strong> registros de sessão, endereço IP para prevenção a fraudes e limitação de requisições.</li>
                  <li><strong>Dados acadêmicos e de uso:</strong> filtros salvos, estatísticas de desempenho, tempo de resposta e comentários publicados nas questões.</li>
                  <li><strong>Dados financeiros:</strong> identificador da transação, método de pagamento, status e validade do plano. <em>Não armazenamos números de cartão de crédito ou códigos CVV em nossos servidores.</em></li>
                </ul>
              </section>

              <section className="space-y-2">
                <h2 className="text-lg font-bold text-white">3. Compartilhamento com Operadores</h2>
                <p>
                  Seus dados são compartilhados apenas com provedores essenciais para a operação: <strong>Supabase</strong> (autenticação e banco de dados criptografado com controle de acesso por linha — RLS) e <strong>Mercado Pago</strong> (processamento de pagamentos via Pix e cartão de crédito). Não vendemos ou cedemos dados pessoais para terceiros.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-lg font-bold text-white">4. Cookies e Preferências</h2>
                <p>
                  Utilizamos cookies e armazenamento local estritamente necessários para manter sua sessão autenticada, lembrar suas preferências de tema e registrar sua escolha no banner de consentimento. Scripts opcionais de métricas/analytics somente são carregados mediante consentimento explícito.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-lg font-bold text-white">5. Direitos do Titular (Art. 18 da LGPD)</h2>
                <p>
                  Você pode solicitar a confirmação de tratamento, acesso, correção de dados incompletos, portabilidade ou exclusão definitiva da sua conta e dados pessoais a qualquer momento através do canal de atendimento ao titular: <span className="text-primary font-semibold">privacidade@projetoselvaquestoes.com.br</span>.
                </p>
              </section>
            </div>
          ) : (
            <div className="space-y-6 text-sm">
              <section className="space-y-2">
                <h2 className="text-lg font-bold text-white">1. Aceitação e Objeto</h2>
                <p>
                  Ao criar uma conta, ativar o período de degustação ou contratar o <strong>Plano Fundador Elite</strong>, o usuário concorda integralmente com estes Termos de Uso. A plataforma concede licença pessoal, intransferível e não exclusiva para estudo individual em ambiente web.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-lg font-bold text-white">2. Planos, Vigência e Pagamento</h2>
                <ul className="list-disc pl-5 space-y-1.5 text-neutral-300">
                  <li><strong>Degustação Cortesia (3 dias):</strong> disponível uma única vez por usuário e e-mail em novos cadastros.</li>
                  <li><strong>Plano Fundador Elite (365 dias):</strong> pagamento único de R$ 120,00 processado via Mercado Pago (Pix ou cartão), sem renovação automática, com acesso integral por 365 dias a partir da confirmação do pagamento.</li>
                </ul>
              </section>

              <section className="space-y-2">
                <h2 className="text-lg font-bold text-white">3. Direito de Arrependimento e Reembolso</h2>
                <p>
                  Conforme o Art. 49 do Código de Defesa do Consumidor, compras realizadas à distância podem ser canceladas com reembolso integral em até 7 (sete) dias corridos após a confirmação do pagamento, mediante solicitação ao suporte. Em caso de estorno ou chargeback, o acesso pago é encerrado automaticamente.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-lg font-bold text-white">4. Conduta e Propriedade Intelectual</h2>
                <p>
                  É estritamente proibido compartilhar credenciais de acesso com terceiros, utilizar robôs, scrapers ou scripts automatizados para extração em massa do banco de questões, ou reproduzir comercialmente os comentários e simulados da plataforma. O descumprimento poderá resultar na suspensão imediata da conta.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-lg font-bold text-white">5. Segurança e Disposições Gerais</h2>
                <p>
                  Mantemos registros técnicos de segurança para proteção contra acessos não autorizados e abuso de requisições. Eventuais atualizações destes Termos serão comunicadas nesta página. Fica eleito o foro do domicílio do consumidor, conforme legislação brasileira vigente.
                </p>
              </section>
            </div>
          )}

          <footer className="pt-6 border-t border-white/10 flex items-center gap-3 text-xs text-neutral-500">
            <Shield className="w-4 h-4 text-primary shrink-0" />
            <span>Projeto Selva Questões · Plataforma Educacional para Carreiras Policiais e Militares.</span>
          </footer>
        </article>
      </div>
    </div>
  );
};
