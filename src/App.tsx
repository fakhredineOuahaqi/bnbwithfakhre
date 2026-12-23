import React, { useEffect, useState } from 'react';
import type { AuthUser, NavTab } from './types';
import { AppProvider, useApp } from './context/AppContext';
import { Layout } from './components/Layout';
import { LandingPage } from './components/LandingPage';
import { OverviewPage } from './components/OverviewPage';
import { PropertiesPage } from './components/PropertiesPage';
import { TenantsPage } from './components/TenantsPage';
import { FinancialsPage } from './components/FinancialsPage';
import { MaintenancePage } from './components/MaintenancePage';
import { AssistantPage } from './components/AssistantPage';
import { OnboardingPortal } from './components/OnboardingPortal';

function getInitialOnboardingToken(): string | null {
  const params = new URLSearchParams(window.location.search);
  return params.get('onboarding');
}

const AppShell: React.FC = () => {
  const { state, setLanguage } = useApp();
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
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

  useEffect(() => {
    const onPop = () => {
      setOnboardingToken(getInitialOnboardingToken());
      setIsOnboardingPreview(false);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Check active PostgreSQL session on mount
  useEffect(() => {
    let cancelled = false;
    fetch('/api/auth/me', { credentials: 'same-origin' })
      .then(async (res) => {
        if (!res.ok) return null;
        const data = await res.json().catch(() => null);
        return data?.user ?? null;
      })
      .then((user: AuthUser | null) => {
        if (!cancelled) {
          setAuthUser(user);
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
        onAuthenticated={(user) => {
          setAuthUser(user);
          window.scrollTo({ top: 0 });
        }}
      />
    );
  }

  return (
    <Layout
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      authUser={authUser}
      onLogout={handleLogout}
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
    </Layout>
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
