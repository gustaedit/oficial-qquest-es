import React, { useState } from 'react';
import { motion } from 'motion/react';
import { ChevronDown } from 'lucide-react';

const FAQItem = ({ question, answer }: { question: string; answer: string }) => {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <div className="border-b border-white/10">
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
        className="w-full py-6 flex items-center justify-between text-left hover:text-primary transition-colors text-white cursor-pointer"
      >
        <span className="text-lg font-bold">{question}</span>
        <ChevronDown className={`w-5 h-5 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
      </button>
      <motion.div
        initial={false}
        animate={{ height: isOpen ? 'auto' : 0, opacity: isOpen ? 1 : 0 }}
        className="overflow-hidden"
      >
        <p className="pb-6 text-neutral-400 leading-relaxed">{answer}</p>
      </motion.div>
    </div>
  );
};

export const FAQ: React.FC = () => (
  <section id="faq" className="py-24 px-6 max-w-3xl mx-auto">
    <h2 className="text-4xl font-black text-center mb-16 uppercase italic text-white">Dúvidas Frequentes</h2>
    <div className="space-y-2">
      <FAQItem
        question="Os simulados são baseados em quais editais?"
        answer="Nossos simulados e o banco com +2.000 questões são atualizados com base nos editais da ESA, EsPCEx, EEAR, PM-BA e PC-BA."
      />
      <FAQItem
        question="Como funciona o Plano Fundador Elite de R$ 120,00?"
        answer="É um pagamento único de R$ 120,00 (Pix ou Cartão) que libera acesso completo à plataforma por 365 dias. Não há mensalidade nem cobrança recorrente automática."
      />
      <FAQItem
        question="Como funciona a liberação via Pix?"
        answer="Assim que você realiza o pagamento pelo QR Code Pix no checkout, nosso sistema recebe a confirmação automática do Mercado Pago e libera seu acesso imediatamente."
      />
    </div>
  </section>
);
