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
  const t = (fr: string, en: string, ar: string) => (lang === 'ar' ? ar : lang === 'fr' ? fr : en);
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';

  if (route === 'home') {
    const title = t(
      'MarrakechHost — Villas, Tours & Restaurants à Marrakech',
      'MarrakechHost — Villas, Tours & Curated Dining in Marrakech',
      'مراكش هوست — فيلات، شقق، جولات ومطاعم مختارة في مراكش'
    );
    const desc = t(
      'Réservez villas et appartements à Marrakech, excursions (Agafay, montgolfière, Médina), restaurants sur carte et contrats numériques avec vérification KYC.',
      'Book heated-pool villas and apartments in Marrakech, Agafay desert tours, hot air balloon rides, curated Google Maps restaurants, and secure KYC contracts.',
      'احجز فيلات وشققًا وغرفًا في مراكش، ورحلات أكافاي والمنطاد والمدينة القديمة، ومطاعم مختارة، وعقود إيجار رقمية آمنة مع التحقق من الهوية.'
    );
    const canonical =
      lang === 'ar' ? `${BASE_URL}/?lang=ar` : lang === 'en' ? `${BASE_URL}/?lang=en` : `${BASE_URL}/`;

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
    upsertMeta('property', 'og:locale', lang === 'ar' ? 'ar_MA' : lang === 'fr' ? 'fr_MA' : 'en_US');
    upsertMeta('name', 'twitter:title', title);
    upsertMeta('name', 'twitter:description', desc);
    return;
  }

  if (route === 'login' || route === 'register') {
    const title =
      route === 'login'
        ? t('Connexion — MarrakechHost', 'Sign In — MarrakechHost', 'تسجيل الدخول — مراكش هوست')
        : t('Créer un compte — MarrakechHost', 'Create Account — MarrakechHost', 'إنشاء حساب — مراكش هوست');
    const desc = t(
      'Accédez à votre espace MarrakechHost : réservations de séjours, excursions et contrats numériques.',
      'Access your MarrakechHost account for stays, tours, and digital contracts.',
      'ادخل إلى حسابك في مراكش هوست لإدارة حجوزات الإقامة والرحلات والعقود الرقمية.'
    );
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
        ? t(
            'Contrat de séjour sécurisé — MarrakechHost',
            'Secure Stay Contract — MarrakechHost',
            'عقد إقامة إلكتروني آمن — مراكش هوست'
          )
        : t(
            'Accueil locataire — MarrakechHost',
            'Tenant Onboarding — MarrakechHost',
            'تسجيل المستأجر — مراكش هوست'
          );
    document.title = title;
    upsertMeta('name', 'robots', 'noindex, nofollow, noarchive');
    return;
  }

  if (route === 'admin') {
    document.title = t('Admin — MarrakechHost', 'Admin — MarrakechHost', 'لوحة الإدارة — مراكش هوست');
    upsertMeta('name', 'robots', 'noindex, nofollow, noarchive');
    return;
  }

  if (route === 'dashboard') {
    document.title = t('Mon espace — MarrakechHost', 'My Account — MarrakechHost', 'حسابي — مراكش هوست');
    upsertMeta('name', 'robots', 'noindex, nofollow, noarchive');
    return;
  }

  // 404 Not Found
  document.title = t('Page introuvable — MarrakechHost', 'Page Not Found — MarrakechHost', 'الصفحة غير موجودة — مراكش هوست');
  upsertMeta('name', 'robots', 'noindex, nofollow');
}
