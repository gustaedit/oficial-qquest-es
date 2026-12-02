export type SeoRouteKey =
  | 'landing'
  | 'terms'
  | 'privacy'
  | 'login'
  | 'forgot-password'
  | 'reset-password'
  | 'student-area'
  | 'payment-gate';

interface SeoRouteConfig {
  title: string;
  description: string;
  robots: string;
  canonicalPath: string;
}

const ROUTE_META: Record<SeoRouteKey, SeoRouteConfig> = {
  landing: {
    title: 'Projeto Selva Questões | Simulados Policiais e Militares',
    description:
      'Plataforma com +2.000 questões comentadas, simulados táticos cronometrados e análise de desempenho para ESA, EsPCEx, EEAR, PM-BA e PC-BA.',
    robots: 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
    canonicalPath: '/',
  },
  terms: {
    title: 'Termos de Uso | Projeto Selva Questões',
    description:
      'Consulte os Termos de Uso do Projeto Selva Questões: vigência dos planos, acesso cortesia, garantia de 7 dias e regras da plataforma.',
    robots: 'index, follow',
    canonicalPath: '/termos',
  },
  privacy: {
    title: 'Política de Privacidade (LGPD) | Projeto Selva Questões',
    description:
      'Saiba como o Projeto Selva Questões protege seus dados pessoais em conformidade com a LGPD (Lei nº 13.709/2018).',
    robots: 'index, follow',
    canonicalPath: '/privacidade',
  },
  login: {
    title: 'Área do Aluno — Login | Projeto Selva Questões',
    description: 'Acesse sua conta do Projeto Selva Questões para resolver simulados e questões comentadas.',
    robots: 'noindex, nofollow',
    canonicalPath: '/login',
  },
  'forgot-password': {
    title: 'Recuperar Senha | Projeto Selva Questões',
    description: 'Recupere o acesso à sua conta na plataforma Projeto Selva Questões.',
    robots: 'noindex, nofollow',
    canonicalPath: '/esqueci-senha',
  },
  'reset-password': {
    title: 'Redefinir Senha | Projeto Selva Questões',
    description: 'Defina uma nova senha para sua conta no Projeto Selva Questões.',
    robots: 'noindex, nofollow',
    canonicalPath: '/redefinir-senha',
  },
  'payment-gate': {
    title: 'Ativação de Acesso | Projeto Selva Questões',
    description: 'Conclua sua assinatura para liberar o acesso completo à Área do Aluno.',
    robots: 'noindex, nofollow',
    canonicalPath: '/',
  },
  'student-area': {
    title: 'Área do Aluno | Projeto Selva Questões',
    description: 'Ambiente de estudos, missões sem repetição, simulados cronometrados e desempenho.',
    robots: 'noindex, nofollow',
    canonicalPath: '/',
  },
};

function upsertMetaTag(attr: 'name' | 'property', key: string, content: string): void {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonical(href: string): void {
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

export function syncRouteSeo(routeKey: SeoRouteKey): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  const meta = ROUTE_META[routeKey] || ROUTE_META.landing;
  const origin = window.location.origin;
  const canonicalUrl = `${origin}${meta.canonicalPath}`;

  document.title = meta.title;
  upsertMetaTag('name', 'description', meta.description);
  upsertMetaTag('name', 'robots', meta.robots);
  upsertCanonical(canonicalUrl);

  upsertMetaTag('property', 'og:title', meta.title);
  upsertMetaTag('property', 'og:description', meta.description);
  upsertMetaTag('property', 'og:url', canonicalUrl);

  upsertMetaTag('name', 'twitter:title', meta.title);
  upsertMetaTag('name', 'twitter:description', meta.description);
}
