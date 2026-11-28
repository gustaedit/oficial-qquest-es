import React from 'react';
import { motion } from 'motion/react';
import { Zap, ArrowRight } from 'lucide-react';

export const Hero: React.FC = () => (
  <section className="pt-40 pb-20 px-6 overflow-hidden relative">
    <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full max-w-4xl h-96 bg-primary/20 blur-[120px] -z-10 rounded-full" />
    <div className="max-w-4xl mx-auto text-center">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/5 border border-white/10 text-primary text-sm font-semibold mb-8"
      >
        <Zap className="w-4 h-4" />
        <span>VAGAS LIMITADAS PARA O PRÓXIMO SIMULADO</span>
      </motion.div>
      <motion.h1
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, delay: 0.1 }}
        className="text-5xl md:text-7xl font-grotesk font-black leading-[1.1] mb-6 uppercase italic tracking-tighter text-white"
      >
        Treine como um <span className="text-primary">Guerreiro</span>, <br />
        Aprove como um <span className="text-primary">Elite</span>.
      </motion.h1>
      <motion.p
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, delay: 0.2 }}
        className="text-lg md:text-xl text-neutral-400 mb-10 max-w-2xl mx-auto leading-relaxed"
      >
        O sistema de simulados mais completo para carreiras militares e policiais. Questões inéditas, ranking nacional e análise de desempenho em tempo real.
      </motion.p>
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, delay: 0.3 }}
        className="flex flex-col sm:flex-row items-center justify-center gap-4"
      >
        <a
          href="#pricing"
          className="w-full sm:w-auto bg-primary text-neutral-950 px-8 py-4 rounded-2xl font-black text-lg flex items-center justify-center gap-2 hover:bg-primary/90 transition-all transform hover:scale-105 shadow-xl shadow-primary/20"
        >
          ASSINAR <ArrowRight className="w-5 h-5" />
        </a>
      </motion.div>

      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.8 }}
        className="mt-16 flex flex-wrap justify-center items-center gap-8 opacity-50 grayscale text-white"
      >
        <span className="font-grotesk font-bold text-xl">ESA</span>
        <span className="font-grotesk font-bold text-xl">EsPCEx</span>
        <span className="font-grotesk font-bold text-xl">EEAR</span>
        <span className="font-grotesk font-bold text-xl">PM-BA</span>
        <span className="font-grotesk font-bold text-xl">PC-BA</span>
      </motion.div>
    </div>
  </section>
);
