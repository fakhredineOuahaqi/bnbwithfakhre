import React, { useEffect, useState } from 'react';
import type { NavTab } from './types';
import { AppProvider } from './context/AppContext';
import { Layout } from './components/Layout';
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
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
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

  return (
    <Layout activeTab={activeTab} onSelectTab={setActiveTab}>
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
