import { Suspense, lazy, useEffect, useState } from 'react';
import type { AuthConfig, AuthUser, Currency, Language, Theme } from './types';
import { LandingPage } from './components/LandingPage';
import { AdminAccessDenied, AdminLoginPage } from './components/AdminLoginPage';
import { ClientDashboard } from './components/ClientDashboard';

// Lazy-loaded strictly for the verified Admin account (clients never download landlord/admin code or demo data!)
const AdminWorkspace = lazy(() => import('./components/AdminWorkspace'));
const OnboardingPortalLazy = lazy(() =>
  import('./components/OnboardingPortal').then((m) => ({ default: m.OnboardingPortal }))
);
const ContractPortalLazy = lazy(() =>
  import('./components/ContractPortal').then((m) => ({ default: m.ContractPortal }))
);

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

function loadPref<T extends string>(key: string, fallback: T): T {
  try {
    const val = localStorage.getItem(key);
    return (val as T) || fallback;
  } catch {
    return fallback;
  }
}

export function App() {
  const [language, setLanguageState] = useState<Language>(() => loadPref('menzil_lang', 'fr'));
  const [currency, setCurrencyState] = useState<Currency>(() => loadPref('menzil_cur', 'MAD'));
  const [theme, setThemeState] = useState<Theme>(() => loadPref('menzil_theme', 'light'));

  const [pathname, setPathname] = useState<string>(() => normalizePath(window.location.pathname));
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authConfig, setAuthConfig] = useState<AuthConfig | null>(null);
  const [authError, setAuthError] = useState<string | null>(() => getInitialAuthError());
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [onboardingToken, setOnboardingToken] = useState<string | null>(() =>
    getInitialOnboardingToken()
  );
  const [contractToken, setContractToken] = useState<string | null>(() =>
    getInitialContractToken()
  );

  const isAdmin = authUser?.role === 'admin';
  const onAdminRoute = isAdminPath(pathname);

  const setLanguage = (next: Language) => {
    setLanguageState(next);
    try {
      localStorage.setItem('menzil_lang', next);
    } catch {
      // ignore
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
    document.documentElement.lang = language;
  }, [theme, language]);

  const navigatePath = (nextPath: string, replace = false) => {
    const clean = normalizePath(nextPath);
    if (replace) {
      window.history.replaceState({}, '', clean);
    } else if (normalizePath(window.location.pathname) !== clean) {
      window.history.pushState({}, '', clean);
    }
    setPathname(clean);
    window.scrollTo({ top: 0 });
  };

  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.has('auth_error')) {
      url.searchParams.delete('auth_error');
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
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
  }, []);

  const handleLogout = async (redirectTo = '/') => {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
      });
    } catch {
      // Ignore network errors
    }
    setAuthUser(null);
    setAuthError(null);
    navigatePath(redirectTo, true);
  };

  // Standalone guest contract signing link (sent via WhatsApp or Email — no account required!)
  if (contractToken) {
    return (
      <Suspense fallback={<div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}>Menzil...</div>}>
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
      <Suspense fallback={<div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}>Menzil...</div>}>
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
      <div
        style={{
          minHeight: '100vh',
          display: 'grid',
          placeItems: 'center',
          background: onAdminRoute ? '#0f0f12' : '#f7f7f7',
          color: onAdminRoute ? '#a1a1aa' : '#717171',
          fontSize: 14,
          fontWeight: 600,
        }}
      >
        {onAdminRoute ? 'Menzil Admin Console...' : 'Menzil...'}
      </div>
    );
  }

  // Dedicated /admin and /admin/login route protection
  if (onAdminRoute) {
    if (!authUser) {
      return (
        <AdminLoginPage
          language={language}
          authConfig={authConfig}
          externalError={authError}
          onBackToSite={() => {
            setAuthError(null);
            navigatePath('/');
          }}
          onAuthenticated={(user) => {
            setAuthError(null);
            setAuthUser(user);
            navigatePath('/admin', true);
          }}
        />
      );
    }

    if (!isAdmin) {
      return (
        <AdminAccessDenied
          language={language}
          userEmail={authUser.email}
          onBackToClient={() => navigatePath('/')}
          onSwitchAccount={() => void handleLogout('/admin/login')}
        />
      );
    }
  }

  // Unauthenticated public landing page
  if (!authUser) {
    return (
      <LandingPage
        language={language}
        onChangeLanguage={setLanguage}
        authConfig={authConfig}
        authError={authError}
        onClearAuthError={() => setAuthError(null)}
        onAuthenticated={(user) => {
          setAuthError(null);
          setAuthUser(user);
          window.scrollTo({ top: 0 });
        }}
      />
    );
  }

  // Non-admin clients get ONLY the pure ClientDashboard (zero landlord/admin bundles or seed data!)
  if (!isAdmin) {
    return (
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
    );
  }

  // Verified owner admin gets the full Admin/Landlord workspace (lazy-loaded)
  return (
    <Suspense
      fallback={
        <div
          style={{
            minHeight: '100vh',
            display: 'grid',
            placeItems: 'center',
            background: '#0f0f12',
            color: '#a1a1aa',
            fontSize: 14,
            fontWeight: 600,
          }}
        >
          Loading Menzil Admin Console...
        </div>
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
}

export default App;
