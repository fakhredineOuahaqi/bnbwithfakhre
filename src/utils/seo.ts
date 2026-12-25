import type { Language } from '../types';

export type SeoRoute =
  | 'home'
  | 'login'
  | 'register'
  | 'admin'
  | 'contract'
  | 'onboarding'
  | 'dashboard'
  | 'not_found';

const BASE_URL = 'https://marrakechhost.com';

function upsertMeta(attr: 'name' | 'property', key: string, content: string): void {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertLink(rel: string, href: string): void {
  let el = document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', rel);
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

export function applyRouteSeo(route: SeoRoute, lang: Language): void {
  const fr = lang === 'fr';
  document.documentElement.lang = lang;

  if (route === 'home') {
    const title = fr
      ? 'MarrakechHost — Villas, Tours & Restaurants à Marrakech'
      : 'MarrakechHost — Villas, Tours & Curated Dining in Marrakech';
    const desc = fr
      ? 'Réservez villas et appartements à Marrakech, excursions (Agafay, montgolfière, Médina), restaurants sur carte et contrats numériques avec vérification KYC.'
      : 'Book heated-pool villas and apartments in Marrakech, Agafay desert tours, hot air balloon rides, curated Google Maps restaurants, and secure KYC contracts.';
    const canonical = fr ? `${BASE_URL}/` : `${BASE_URL}/?lang=en`;

    document.title = title;
    upsertMeta('name', 'description', desc);
    upsertMeta(
      'name',
      'robots',
      'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1'
    );
    upsertLink('canonical', canonical);
    upsertMeta('property', 'og:url', canonical);
    upsertMeta('property', 'og:title', title);
    upsertMeta('property', 'og:description', desc);
    upsertMeta('property', 'og:locale', fr ? 'fr_MA' : 'en_US');
    upsertMeta('name', 'twitter:title', title);
    upsertMeta('name', 'twitter:description', desc);
    return;
  }

  if (route === 'login' || route === 'register') {
    const title =
      route === 'login'
        ? fr
          ? 'Connexion — MarrakechHost'
          : 'Sign In — MarrakechHost'
        : fr
          ? 'Créer un compte — MarrakechHost'
          : 'Create Account — MarrakechHost';
    const desc = fr
      ? 'Accédez à votre espace MarrakechHost : réservations de séjours, excursions et contrats numériques.'
      : 'Access your MarrakechHost account for stays, tours, and digital contracts.';
    document.title = title;
    upsertMeta('name', 'description', desc);
    upsertMeta('name', 'robots', 'noindex, follow');
    upsertLink('canonical', `${BASE_URL}/${route}`);
    upsertMeta('property', 'og:title', title);
    upsertMeta('property', 'og:description', desc);
    return;
  }

  if (route === 'contract' || route === 'onboarding') {
    const title =
      route === 'contract'
        ? fr
          ? 'Contrat de séjour sécurisé — MarrakechHost'
          : 'Secure Stay Contract — MarrakechHost'
        : fr
          ? 'Accueil locataire — MarrakechHost'
          : 'Tenant Onboarding — MarrakechHost';
    document.title = title;
    upsertMeta('name', 'robots', 'noindex, nofollow, noarchive');
    return;
  }

  if (route === 'admin') {
    document.title = 'Admin — MarrakechHost';
    upsertMeta('name', 'robots', 'noindex, nofollow, noarchive');
    return;
  }

  if (route === 'dashboard') {
    document.title = fr ? 'Mon espace — MarrakechHost' : 'My Account — MarrakechHost';
    upsertMeta('name', 'robots', 'noindex, nofollow, noarchive');
    return;
  }

  // 404 Not Found
  document.title = fr ? 'Page introuvable — MarrakechHost' : 'Page Not Found — MarrakechHost';
  upsertMeta('name', 'robots', 'noindex, nofollow');
}
