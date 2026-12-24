import React, { useEffect, useState } from 'react';
import type { AuthConfig, AuthUser, NavTab } from './types';
import { AppProvider, useApp } from './context/AppContext';
import { Layout } from './components/Layout';
import { LandingPage } from './components/LandingPage';
import { OverviewPage } from './components/OverviewPage';
import { PropertiesPage } from './components/PropertiesPage';
import { TenantsPage } from './components/TenantsPage';
import { FinancialsPage } from './components/FinancialsPage';
import { MaintenancePage } from './components/MaintenancePage';
import { AssistantPage } from './components/AssistantPage';
import { AdminPage } from './components/AdminPage';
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

const AppShell: React.FC = () => {
  const { state, setLanguage } = useApp();
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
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

  // Clean ?auth_error=... from URL bar after reading it
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.has('auth_error')) {
      url.searchParams.delete('auth_error');
      window.history.replaceState({}, '', url.toString());
    }
  }, []);

  useEffect(() => {
    const onPop = () => {
      setOnboardingToken(getInitialOnboardingToken());
      setIsOnboardingPreview(false);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Global Ctrl+K / Cmd+K shortcut for Super Admin Quick Command Palette
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (authUser) {
          setCommandOpen((prev) => !prev);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [authUser]);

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

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
      });
    } catch {
      // Ignore network error on logout
    }
    setAuthUser(null);
    setActiveTab('overview');
    setCommandOpen(false);
    window.scrollTo({ top: 0 });
  };

  // Standalone tenant WhatsApp onboarding link bypasses landlord login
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
          background: '#f7f7f7',
          color: '#717171',
          fontSize: 14,
          fontWeight: 600,
        }}
      >
        Menzil...
      </div>
    );
  }

  // Unauthenticated visitors land on the pro Airbnb-themed Landing Page + Register/Login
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
          window.scrollTo({ top: 0 });
        }}
      />
    );
  }

  return (
    <>
      <Layout
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        authUser={authUser}
        onLogout={handleLogout}
        onOpenCommandPalette={() => setCommandOpen(true)}
      >
        {activeTab === 'overview' && (
          <OverviewPage
            onNavigate={setActiveTab}
            onStartOnboardingForProperty={(propId) => {
              setOnboardingPropertyId(propId);
              setActiveTab('tenants');
            }}
          />
        )}

        {activeTab === 'properties' && (
          <PropertiesPage
            onStartOnboarding={(propId) => {
              setOnboardingPropertyId(propId);
              setActiveTab('tenants');
            }}
            onLogMaintenance={(propId) => {
              setMaintenancePropertyId(propId);
              setActiveTab('maintenance');
            }}
          />
        )}

        {activeTab === 'tenants' && (
          <TenantsPage
            preselectedPropertyId={onboardingPropertyId}
            onClearPreselectedProperty={() => setOnboardingPropertyId(null)}
            onPreviewOnboarding={(token) => {
              setIsOnboardingPreview(true);
              setOnboardingToken(token);
            }}
          />
        )}

        {activeTab === 'financials' && <FinancialsPage />}

        {activeTab === 'maintenance' && (
          <MaintenancePage
            preselectedPropertyId={maintenancePropertyId}
            onClearPreselectedProperty={() => setMaintenancePropertyId(null)}
          />
        )}

        {activeTab === 'assistant' && <AssistantPage onNavigate={setActiveTab} />}

        {activeTab === 'admin' && (
          <AdminPage
            authUser={authUser}
            authConfig={authConfig}
            onNavigate={setActiveTab}
          />
        )}
      </Layout>

      <CommandPalette
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        onNavigate={setActiveTab}
      />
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
