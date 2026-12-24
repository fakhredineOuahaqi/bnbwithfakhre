import React, { useEffect, useState } from 'react';
import type { AuthConfig, AuthUser, NavTab } from './types';
import { AppProvider, useApp } from './context/AppContext';
import { Layout } from './components/Layout';
import { LandingPage } from './components/LandingPage';
import { AdminAccessDenied, AdminLoginPage } from './components/AdminLoginPage';
import { OverviewPage } from './components/OverviewPage';
import { PropertiesPage } from './components/PropertiesPage';
import { TenantsPage } from './components/TenantsPage';
import { FinancialsPage } from './components/FinancialsPage';
import { MaintenancePage } from './components/MaintenancePage';
import { AssistantPage } from './components/AssistantPage';
import { AdminPage } from './components/AdminPage';
import { ClientDashboard } from './components/ClientDashboard';
import { CommandPalette } from './components/CommandPalette';
import { OnboardingPortal } from './components/OnboardingPortal';

function getInitialOnboardingToken(): string | null {
  const params = new URLSearchParams(window.location.search);
  return params.get('onboarding');
}

function getInitialAuthError(): string | null {
  const params = new URLSearchParams(window.location.search);
  return params.get('auth_error');
}

function normalizePath(pathname: string): string {
  return pathname.replace(/\/+$/, '') || '/';
}

function isAdminPath(pathname: string): boolean {
  const clean = normalizePath(pathname);
  return clean === '/admin' || clean === '/admin/login' || clean.startsWith('/admin/');
}

const AppShell: React.FC = () => {
  const { state, setLanguage } = useApp();
  const [pathname, setPathname] = useState<string>(() =>
    normalizePath(window.location.pathname)
  );
  const [activeTab, setActiveTab] = useState<NavTab>(() =>
    normalizePath(window.location.pathname) === '/admin' ? 'admin' : 'overview'
  );
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authConfig, setAuthConfig] = useState<AuthConfig | null>(null);
  const [authError, setAuthError] = useState<string | null>(() => getInitialAuthError());
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [commandOpen, setCommandOpen] = useState(false);
  const [onboardingToken, setOnboardingToken] = useState<string | null>(() =>
    getInitialOnboardingToken()
  );
  const [isOnboardingPreview, setIsOnboardingPreview] = useState(false);
  const [onboardingPropertyId, setOnboardingPropertyId] = useState<string | null>(
    null
  );
  const [maintenancePropertyId, setMaintenancePropertyId] = useState<string | null>(
    null
  );

  const isAdmin = authUser?.role === 'admin';
  const onAdminRoute = isAdminPath(pathname);

  const navigatePath = (nextPath: string, replace = false) => {
    const clean = normalizePath(nextPath);
    if (replace) {
      window.history.replaceState({}, '', clean);
    } else if (normalizePath(window.location.pathname) !== clean) {
      window.history.pushState({}, '', clean);
    }
    setPathname(clean);
    if (clean === '/admin') {
      setActiveTab('admin');
    } else if (clean === '/') {
      setActiveTab((prev) => (prev === 'admin' ? 'overview' : prev));
    }
    window.scrollTo({ top: 0 });
  };

  // Clean ?auth_error=... from URL bar after reading it
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.has('auth_error')) {
      url.searchParams.delete('auth_error');
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    }
  }, []);

  useEffect(() => {
    const onPop = () => {
      const next = normalizePath(window.location.pathname);
      setPathname(next);
      setOnboardingToken(getInitialOnboardingToken());
      setIsOnboardingPreview(false);
      if (next === '/admin') {
        setActiveTab('admin');
      } else if (next === '/') {
        setActiveTab((prev) => (prev === 'admin' ? 'overview' : prev));
      }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Redirect verified admin from /admin/login directly into /admin without mutating state during render
  useEffect(() => {
    if (authUser && isAdmin && pathname === '/admin/login') {
      window.history.replaceState({}, '', '/admin');
      setPathname('/admin');
      setActiveTab('admin');
    }
  }, [authUser, isAdmin, pathname]);
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        if (isAdmin) {
          e.preventDefault();
          setCommandOpen((prev) => !prev);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isAdmin]);

  // Check active PostgreSQL session + Google OAuth config on mount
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
      // Ignore network error on logout
    }
    setAuthUser(null);
    setAuthError(null);
    setActiveTab('overview');
    setCommandOpen(false);
    navigatePath(redirectTo, true);
  };

  const handleSelectTab = (tab: NavTab) => {
    if (tab === 'admin') {
      if (!isAdmin) return;
      navigatePath('/admin');
      return;
    }
    if (onAdminRoute) {
      navigatePath('/');
    }
    setActiveTab(tab);
  };

  // Standalone tenant WhatsApp onboarding link bypasses login
  if (onboardingToken) {
    return (
      <OnboardingPortal
        token={onboardingToken}
        isPreview={isOnboardingPreview}
        onExit={() => {
          setOnboardingToken(null);
          setIsOnboardingPreview(false);
          const url = new URL(window.location.href);
          if (url.searchParams.has('onboarding')) {
            url.searchParams.delete('onboarding');
            window.history.replaceState({}, '', url.toString());
          }
        }}
      />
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
          language={state.language}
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
          language={state.language}
          userEmail={authUser.email}
          onBackToClient={() => navigatePath('/')}
          onSwitchAccount={() => void handleLogout('/admin/login')}
        />
      );
    }
  }

  // Public landing page for unauthenticated client visitors
  if (!authUser) {
    return (
      <LandingPage
        language={state.language}
        onChangeLanguage={setLanguage}
        authConfig={authConfig}
        authError={authError}
        onClearAuthError={() => setAuthError(null)}
        onAuthenticated={(user) => {
          setAuthError(null);
          setAuthUser(user);
          setActiveTab('overview');
          window.scrollTo({ top: 0 });
        }}
      />
    );
  }

  // Standard client accounts get the dedicated Client Dashboard (zero landlord/admin access!)
  if (!isAdmin) {
    return (
      <ClientDashboard
        authUser={authUser}
        onUserUpdate={(updated) => setAuthUser(updated)}
        onLogout={() => void handleLogout('/')}
      />
    );
  }

  const resolvedTab: NavTab = activeTab;

  return (
    <>
      <Layout
        activeTab={resolvedTab}
        onSelectTab={handleSelectTab}
        authUser={authUser}
        onLogout={() => void handleLogout(onAdminRoute ? '/admin/login' : '/')}
        onOpenCommandPalette={() => {
          if (isAdmin) setCommandOpen(true);
        }}
      >
        {resolvedTab === 'overview' && (
          <OverviewPage
            onNavigate={handleSelectTab}
            onStartOnboardingForProperty={(propId) => {
              setOnboardingPropertyId(propId);
              handleSelectTab('tenants');
            }}
          />
        )}

        {resolvedTab === 'properties' && (
          <PropertiesPage
            onStartOnboarding={(propId) => {
              setOnboardingPropertyId(propId);
              handleSelectTab('tenants');
            }}
            onLogMaintenance={(propId) => {
              setMaintenancePropertyId(propId);
              handleSelectTab('maintenance');
            }}
          />
        )}

        {resolvedTab === 'tenants' && (
          <TenantsPage
            preselectedPropertyId={onboardingPropertyId}
            onClearPreselectedProperty={() => setOnboardingPropertyId(null)}
            onPreviewOnboarding={(token) => {
              setIsOnboardingPreview(true);
              setOnboardingToken(token);
            }}
          />
        )}

        {resolvedTab === 'financials' && <FinancialsPage />}

        {resolvedTab === 'maintenance' && (
          <MaintenancePage
            preselectedPropertyId={maintenancePropertyId}
            onClearPreselectedProperty={() => setMaintenancePropertyId(null)}
          />
        )}

        {resolvedTab === 'assistant' && <AssistantPage onNavigate={handleSelectTab} />}

        {resolvedTab === 'admin' && isAdmin && (
          <AdminPage
            authUser={authUser}
            authConfig={authConfig}
            onNavigate={handleSelectTab}
          />
        )}
      </Layout>

      {isAdmin && (
        <CommandPalette
          open={commandOpen}
          onClose={() => setCommandOpen(false)}
          onNavigate={handleSelectTab}
        />
      )}
    </>
  );
};

export function App() {
  return (
    <AppProvider>
      <AppShell />
    </AppProvider>
  );
}

export default App;
