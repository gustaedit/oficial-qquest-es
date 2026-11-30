import React, { useState, useEffect } from 'react';
import { AnimatePresence } from 'motion/react';
import { initMercadoPago } from '@mercadopago/sdk-react';
import { Header } from './Header';
import { Hero } from './Hero';
import { Features } from './Features';
import { Pricing, SelectedPlan } from './Pricing';
import { FAQ } from './FAQ';
import { Footer } from './Footer';
import { CheckoutModal } from '../Checkout/CheckoutModal';
import { getMercadoPagoPublicKey } from '../../lib/supabase';

interface LandingPageProps {
  onGoToLogin: () => void;
  onAccessGranted: () => void;
  onOpenLegal: (page: 'privacy' | 'terms') => void;
}

let mpInitialized = false;

export const LandingPage: React.FC<LandingPageProps> = ({
  onGoToLogin,
  onAccessGranted,
  onOpenLegal,
}) => {
  const [selectedPlan, setSelectedPlan] = useState<SelectedPlan | null>(null);

  useEffect(() => {
    const publicKey = getMercadoPagoPublicKey();
    if (!mpInitialized && publicKey) {
      initMercadoPago(publicKey, { locale: 'pt-BR' });
      mpInitialized = true;
    }
  }, []);

  return (
    <main className="min-h-screen bg-neutral-950 text-white antialiased">
      <Header onGoToLogin={onGoToLogin} />
      <Hero />
      <Features />
      <Pricing onSelectPlan={setSelectedPlan} />
      <FAQ />
      <Footer onOpenLegal={onOpenLegal} />

      <AnimatePresence>
        {selectedPlan && (
          <CheckoutModal
            plan={selectedPlan}
            onClose={() => setSelectedPlan(null)}
            onAccessGranted={onAccessGranted}
            onOpenLegal={onOpenLegal}
          />
        )}
      </AnimatePresence>
    </main>
  );
};
