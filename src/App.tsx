import { Suspense, lazy, useEffect, useState } from 'react';
import type { AuthConfig, AuthUser, Currency, Language, Theme } from './types';
import { LandingPage } from './components/LandingPage';
import { BrandLoader } from './components/BrandLoader';
import { PwaManager } from './components/PwaManager';
import { PullToRefresh } from './components/PullToRefresh';
import { PdfShareSheet } from './components/PdfShareSheet';
import { applyRouteSeo, type SeoRoute } from './utils/seo';

// Lazy-loaded routes so anonymous visitors & contract guests download minimal JS
const AuthPage = lazy(() =>
  import('./components/AuthPage').then((m) => ({ default: m.AuthPage }))
);
const ClientDashboard = lazy(() =>
  import('./components/ClientDashboard').then((m) => ({ default: m.ClientDashboard }))
);
const AdminLoginPage = lazy(() =>
  import('./components/AdminLoginPage').then((m) => ({ default: m.AdminLoginPage }))
);
const AdminAccessDenied = lazy(() =>
  import('./components/AdminLoginPage').then((m) => ({ default: m.AdminAccessDenied }))
);
const AdminWorkspace = lazy(() => import('./components/AdminWorkspace'));
const OnboardingPortalLazy = lazy(() =>
  import('./components/OnboardingPortal').then((m) => ({ default: m.OnboardingPortal }))
);
const ContractPortalLazy = lazy(() =>
  import('./components/ContractPortal').then((m) => ({ default: m.ContractPortal }))
);

const SESSION_HINT_KEY = 'menzil_session_hint';

function hasSessionHint(): boolean {
  try {
    return localStorage.getItem(SESSION_HINT_KEY) === '1';
  } catch {
    return false;
  }
}

function setSessionHint(active: boolean): void {
  try {
    if (active) localStorage.setItem(SESSION_HINT_KEY, '1');
    else localStorage.removeItem(SESSION_HINT_KEY);
  } catch {
    // ignore storage errors
  }
}

function getInitialOnboardingToken(): string | null {
  return new URLSearchParams(window.location.search).get('onboarding');
}

function getInitialContractToken(): string | null {
  return new URLSearchParams(window.location.search).get('contract');
}

function getInitialAuthError(): string | null {
  return new URLSearchParams(window.location.search).get('auth_error');
}

function normalizePath(pathname: string): string {
  return pathname.replace(/\/+$/, '') || '/';
}

function isAdminPath(pathname: string): boolean {
  const clean = normalizePath(pathname);
  return clean === '/admin' || clean === '/admin/login' || clean.startsWith('/admin/');
}

function isAuthPath(pathname: string): boolean {
  const clean = normalizePath(pathname);
  return clean === '/login' || clean === '/register';
}

function loadPref<T extends string>(key: string, fallback: T): T {
  try {
    const val = localStorage.getItem(key);
    return (val as T) || fallback;
  } catch {
    return fallback;
  }
}

function LoadingScreen({
  dark = false,
  label = 'Chargement de votre espace...',
  caption,
}: {
  dark?: boolean;
  label?: string;
  caption?: string;
}) {
  return <BrandLoader mode="fullscreen" dark={dark} label={label} caption={caption} />;
}

function getInitialLang(): Language {
  try {
    const q = new URLSearchParams(window.location.search).get('lang');
    if (q === 'en' || q === 'fr' || q === 'ar') return q;
  } catch {
    // ignore
  }
  const saved = loadPref<string>('menzil_lang_v2', 'fr');
  return saved === 'en' || saved === 'ar' ? saved : 'fr';
}

export function App() {
  const [language, setLanguageState] = useState<Language>(getInitialLang);
  const [currency, setCurrencyState] = useState<Currency>(() => loadPref('menzil_cur', 'MAD'));
  const [theme, setThemeState] = useState<Theme>(() => loadPref('menzil_theme', 'light'));

  const [pathname, setPathname] = useState<string>(() => {
    const initial = normalizePath(window.location.pathname);
    if (getInitialAuthError() && !isAdminPath(initial) && !isAuthPath(initial)) {
      return '/login';
    }
    return initial;
  });
  const [onboardingToken, setOnboardingToken] = useState<string | null>(() =>
    getInitialOnboardingToken()
  );
  const [contractToken, setContractToken] = useState<string | null>(() =>
    getInitialContractToken()
  );

  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authConfig, setAuthConfig] = useState<AuthConfig | null>(null);
  const [authError, setAuthError] = useState<string | null>(() => getInitialAuthError());
  // Only block rendering on /api/auth/me when the user is on /admin or likely has an active session!
  const [authLoading, setAuthLoading] = useState<boolean>(() => {
    if (getInitialContractToken() || getInitialOnboardingToken()) return false;
    return isAdminPath(window.location.pathname) || hasSessionHint();
  });

  const isAdmin = authUser?.role === 'admin';
  const onAdminRoute = isAdminPath(pathname);
  const onAuthRoute = isAuthPath(pathname);
  const isUnknownRoute =
    !contractToken &&
    !onboardingToken &&
    !onAdminRoute &&
    !onAuthRoute &&
    pathname !== '/';

  const setLanguage = (next: Language) => {
    setLanguageState(next);
    try {
      localStorage.setItem('menzil_lang_v2', next);
    } catch {
      // ignore
    }
    if (!contractToken && !onboardingToken && pathname === '/' && !authUser) {
      const url = new URL(window.location.href);
      if (next === 'en' || next === 'ar') url.searchParams.set('lang', next);
      else url.searchParams.delete('lang');
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    }
  };

  const setCurrency = (next: Currency) => {
    setCurrencyState(next);
    try {
      localStorage.setItem('menzil_cur', next);
    } catch {
      // ignore
    }
  };

  const toggleTheme = () => {
    setThemeState((prev) => {
      const next: Theme = prev === 'light' ? 'dark' : 'light';
      try {
        localStorage.setItem('menzil_theme', next);
      } catch {
        // ignore
      }
      return next;
    });
  };

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    const activeRoute: SeoRoute = contractToken
      ? 'contract'
      : onboardingToken
        ? 'onboarding'
        : onAdminRoute
          ? 'admin'
          : onAuthRoute
            ? pathname === '/register'
              ? 'register'
              : 'login'
            : authUser
              ? 'dashboard'
              : isUnknownRoute
                ? 'not_found'
                : 'home';
    applyRouteSeo(activeRoute, language);
  }, [theme, language, contractToken, onboardingToken, onAdminRoute, onAuthRoute, pathname, authUser, isUnknownRoute]);

  const navigatePath = (nextPath: string, replace = false) => {
    const hashIdx = nextPath.indexOf('#');
    const withoutHash = hashIdx >= 0 ? nextPath.slice(0, hashIdx) : nextPath;
    const hashPart = hashIdx >= 0 ? nextPath.slice(hashIdx) : '';
    const qIdx = withoutHash.indexOf('?');
    const rawPath = qIdx >= 0 ? withoutHash.slice(0, qIdx) : withoutHash;
    const searchPart = qIdx >= 0 ? withoutHash.slice(qIdx) : '';
    const cleanPath = normalizePath(rawPath);
    const fullTarget = `${cleanPath}${searchPart}${hashPart}`;
    const currentFull = `${normalizePath(window.location.pathname)}${window.location.search}${window.location.hash}`;
    if (replace) {
      window.history.replaceState({}, '', fullTarget);
    } else if (currentFull !== fullTarget) {
      window.history.pushState({}, '', fullTarget);
    }
    setPathname(cleanPath);
    window.scrollTo({ top: 0 });
  };

  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.has('auth_error')) {
      url.searchParams.delete('auth_error');
      const target = isAdminPath(url.pathname) ? url.pathname : '/login';
      window.history.replaceState({}, '', target + url.search + url.hash);
    }
  }, []);

  useEffect(() => {
    const onPop = () => {
      setPathname(normalizePath(window.location.pathname));
      setOnboardingToken(getInitialOnboardingToken());
      setContractToken(getInitialContractToken());
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    // Standalone guest contract / onboarding links never need session lookup
    if (contractToken || onboardingToken) return;
    let cancelled = false;
    fetch('/api/auth/me', { credentials: 'same-origin' })
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          return { user: null, authConfig: data?.authConfig ?? null };
        }
        return {
          user: (data?.user ?? null) as AuthUser | null,
          authConfig: (data?.authConfig ?? null) as AuthConfig | null,
        };
      })
      .then(({ user, authConfig: cfg }) => {
        if (!cancelled) {
          setSessionHint(Boolean(user));
          setAuthUser(user);
          setAuthConfig(cfg);
          setAuthLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAuthUser(null);
          setAuthLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [contractToken, onboardingToken]);

  const handleLogout = async (redirectTo = '/') => {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
      });
    } catch {
      // Ignore network errors
    }
    setSessionHint(false);
    try {
      sessionStorage.removeItem('mh_admin_tab');
      sessionStorage.removeItem('mh_fin_subtab');
      sessionStorage.removeItem('mh_wallet_subtab');
      sessionStorage.removeItem('mh_client_tab');
    } catch {
      // ignore storage errors
    }
    setAuthUser(null);
    setAuthError(null);
    navigatePath(redirectTo, true);
  };

  const renderRoute = () => {
  // Standalone guest contract signing link (WhatsApp / Email — zero auth roundtrip!)
  if (contractToken) {
    return (
      <Suspense
        fallback={
          <LoadingScreen
            caption={language === 'ar' ? 'بوابة آمنة' : language === 'fr' ? 'Portail sécurisé' : 'Secure Portal'}
            label={language === 'ar' ? 'جارٍ فتح العقد...' : language === 'fr' ? 'Ouverture de votre contrat...' : 'Opening your contract...'}
          />
        }
      >
        <ContractPortalLazy
          token={contractToken}
          initialLanguage={language}
          onExit={() => {
            setContractToken(null);
            const url = new URL(window.location.href);
            if (url.searchParams.has('contract')) {
              url.searchParams.delete('contract');
              window.history.replaceState({}, '', url.toString());
            }
          }}
        />
      </Suspense>
    );
  }

  // Standalone tenant WhatsApp onboarding link
  if (onboardingToken) {
    return (
      <Suspense
        fallback={
          <LoadingScreen
            caption={language === 'ar' ? 'تسجيل آمن' : language === 'fr' ? 'Intégration sécurisée' : 'Secure Onboarding'}
            label={language === 'ar' ? 'جارٍ فتح عقد الإيجار...' : language === 'fr' ? 'Ouverture de votre bail...' : 'Opening your lease...'}
          />
        }
      >
        <OnboardingPortalLazy
          token={onboardingToken}
          language={language}
          onExit={() => {
            setOnboardingToken(null);
            const url = new URL(window.location.href);
            if (url.searchParams.has('onboarding')) {
              url.searchParams.delete('onboarding');
              window.history.replaceState({}, '', url.toString());
            }
          }}
        />
      </Suspense>
    );
  }

  if (authLoading) {
    return (
      <LoadingScreen
        dark={onAdminRoute && theme === 'dark'}
        caption={
          onAdminRoute
            ? language === 'ar'
              ? 'لوحة المضيف'
              : language === 'fr'
                ? 'Console Hôte'
                : 'Host Console'
            : language === 'ar'
              ? 'مراكش · إقامات وعقود'
              : language === 'fr'
                ? 'Marrakech · Séjours & Contrats'
                : 'Marrakech · Stays & Contracts'
        }
        label={
          language === 'ar'
            ? 'جارٍ التحقق من جلستك...'
            : language === 'fr'
              ? 'Vérification de votre session...'
              : 'Checking your session...'
        }
      />
    );
  }

  // Dedicated /admin and /admin/login route protection
  if (onAdminRoute) {
    if (!authUser) {
      return (
        <Suspense
          fallback={
            <LoadingScreen
              dark
              caption={language === 'ar' ? 'لوحة المضيف' : language === 'fr' ? 'Console Hôte' : 'Host Console'}
              label={language === 'ar' ? 'جارٍ تحميل تسجيل الدخول...' : language === 'fr' ? 'Chargement de la connexion...' : 'Loading sign in...'}
            />
          }
        >
          <AdminLoginPage
            language={language}
            onChangeLanguage={setLanguage}
            authConfig={authConfig}
            externalError={authError}
            onBackToSite={() => {
              setAuthError(null);
              navigatePath('/');
            }}
            onAuthenticated={(user) => {
              setSessionHint(true);
              setAuthError(null);
              setAuthUser(user);
              navigatePath('/admin', true);
            }}
          />
        </Suspense>
      );
    }

    if (!isAdmin) {
      return (
        <Suspense
          fallback={
            <LoadingScreen
              dark
              caption={language === 'ar' ? 'وصول مقيّد' : language === 'fr' ? 'Accès restreint' : 'Restricted Access'}
              label={language === 'ar' ? 'جارٍ التحميل...' : language === 'fr' ? 'Chargement...' : 'Loading...'}
            />
          }
        >
          <AdminAccessDenied
            language={language}
            userEmail={authUser.email}
            onBackToClient={() => navigatePath('/')}
            onSwitchAccount={() => void handleLogout('/admin/login')}
          />
        </Suspense>
      );
    }
  }

  // Dedicated full-page /login and /register (split screen: rounded photo left, clean form right)
  if (!authUser && onAuthRoute) {
    return (
      <Suspense
        fallback={
          <LoadingScreen
            caption={language === 'ar' ? 'مساحة الأعضاء' : language === 'fr' ? 'Espace Membre' : 'Member Area'}
            label={language === 'ar' ? 'جارٍ تحضير تسجيل الدخول...' : language === 'fr' ? 'Préparation de la connexion...' : 'Preparing sign in...'}
          />
        }
      >
        <AuthPage
          mode={pathname === '/register' ? 'register' : 'login'}
          language={language}
          authConfig={authConfig}
          authError={authError}
          onChangeLanguage={setLanguage}
          onModeChange={(nextMode) => {
            setAuthError(null);
            navigatePath(nextMode === 'register' ? '/register' : '/login', true);
          }}
          onAuthenticated={(user) => {
            setSessionHint(true);
            setAuthError(null);
            setAuthUser(user);
            navigatePath(user.role === 'admin' ? '/admin' : '/', true);
          }}
          onBackHome={() => {
            setAuthError(null);
            navigatePath('/');
          }}
        />
      </Suspense>
    );
  }

  // Dedicated 404 view so unknown paths never duplicate the landing page (soft-404 SEO fix)
  if (!authUser && isUnknownRoute) {
    const ar = language === 'ar';
    const fr = language === 'fr';
    return (
      <main
        style={{
          minHeight: '100vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 14,
          padding: 24,
          textAlign: 'center',
          background: '#ffffff',
          color: '#14110f',
        }}
      >
        <span style={{ fontSize: 13, fontWeight: 800, color: '#FF385C', letterSpacing: '0.12em' }}>
          404
        </span>
        <h1 style={{ margin: 0, fontSize: 28, fontWeight: 800 }}>
          {ar ? 'الصفحة غير موجودة' : fr ? 'Page introuvable' : 'Page not found'}
        </h1>
        <p style={{ margin: 0, maxWidth: 420, fontSize: 14.5, color: '#64748b' }}>
          {ar
            ? 'هذا الرابط غير موجود على مراكش هوست. عد إلى الصفحة الرئيسية لاستكشاف الفيلات والشقق والغرف في مراكش.'
            : fr
              ? 'Cette adresse n’existe pas sur MarrakechHost. Retournez à l’accueil pour explorer nos villas, appartements et chambres à Marrakech.'
              : 'This page does not exist on MarrakechHost. Return home to explore villas, apartments, and rooms in Marrakech.'}
        </p>
        <a
          href="/"
          className="btn btn-primary"
          style={{ textDecoration: 'none', marginTop: 6 }}
          onClick={(e) => {
            e.preventDefault();
            navigatePath('/');
          }}
        >
          {ar ? 'العودة إلى الرئيسية' : fr ? 'Retour à l’accueil' : 'Back to home'}
        </a>
      </main>
    );
  }

  // Unauthenticated public landing page (renders immediately at 0ms for anonymous visitors!)
  if (!authUser) {
    return (
      <LandingPage
        language={language}
        onChangeLanguage={setLanguage}
        authConfig={authConfig}
        authError={authError}
        onClearAuthError={() => setAuthError(null)}
        onOpenAuth={(mode) => {
          setAuthError(null);
          navigatePath(mode === 'register' ? '/register' : '/login');
        }}
        onAuthenticated={(user) => {
          setSessionHint(true);
          setAuthError(null);
          setAuthUser(user);
          navigatePath('/', true);
        }}
      />
    );
  }

  // Non-admin clients get ONLY the lazy-loaded ClientDashboard
  if (!isAdmin) {
    return (
      <Suspense
        fallback={
          <LoadingScreen
            dark={theme === 'dark'}
            caption={language === 'ar' ? 'بوابة النزلاء' : language === 'fr' ? 'Espace Voyageur' : 'Guest Portal'}
            label={language === 'ar' ? 'جارٍ فتح حسابك...' : language === 'fr' ? 'Ouverture de votre espace...' : 'Opening your space...'}
          />
        }
      >
        <ClientDashboard
          authUser={authUser}
          language={language}
          currency={currency}
          theme={theme}
          onChangeLanguage={setLanguage}
          onChangeCurrency={setCurrency}
          onToggleTheme={toggleTheme}
          onUserUpdate={(updated) => setAuthUser(updated)}
          onLogout={() => void handleLogout('/')}
        />
      </Suspense>
    );
  }

  // Verified owner admin gets the full Admin/Landlord workspace (lazy-loaded)
  return (
    <Suspense
      fallback={
        <LoadingScreen
          dark={theme === 'dark'}
          caption={language === 'ar' ? 'لوحة المضيف' : language === 'fr' ? 'Console Hôte' : 'Host Console'}
          label={language === 'ar' ? 'جارٍ تجهيز لوحة التحكم...' : language === 'fr' ? 'Préparation de votre tableau de bord...' : 'Preparing your dashboard...'}
        />
      }
    >
      <AdminWorkspace
        authUser={authUser}
        authConfig={authConfig}
        initialTab={onAdminRoute ? 'admin' : 'overview'}
        onRouteChange={(nextPath) => navigatePath(nextPath)}
        onLogout={() => void handleLogout(onAdminRoute ? '/admin/login' : '/')}
      />
    </Suspense>
  );
  };

  return (
    <>
      <PullToRefresh
        language={language}
        disabled={Boolean(contractToken || onboardingToken)}
      />
      {renderRoute()}
      <PwaManager
        language={language}
        suppressBanner={Boolean(contractToken || onboardingToken)}
      />
      <PdfShareSheet language={language} />
    </>
  );
}

export default App;
