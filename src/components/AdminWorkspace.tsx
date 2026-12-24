import React, { useEffect, useState } from 'react';
import type { AuthConfig, AuthUser, NavTab } from '../types';
import { AppProvider } from '../context/AppContext';
import { Layout } from './Layout';
import { OverviewPage } from './OverviewPage';
import { PropertiesPage } from './PropertiesPage';
import { TenantsPage } from './TenantsPage';
import { FinancialsPage } from './FinancialsPage';
import { MaintenancePage } from './MaintenancePage';
import { AssistantPage } from './AssistantPage';
import { AdminPage } from './AdminPage';
import { CommandPalette } from './CommandPalette';
import { OnboardingPortal } from './OnboardingPortal';

interface AdminWorkspaceProps {
  authUser: AuthUser;
  authConfig: AuthConfig | null;
  initialTab: NavTab;
  onRouteChange: (path: string) => void;
  onLogout: () => void;
}

export const AdminWorkspace: React.FC<AdminWorkspaceProps> = ({
  authUser,
  authConfig,
  initialTab,
  onRouteChange,
  onLogout,
}) => {
  const [activeTab, setActiveTab] = useState<NavTab>(initialTab);
  const [commandOpen, setCommandOpen] = useState(false);
  const [onboardingToken, setOnboardingToken] = useState<string | null>(null);
  const [isOnboardingPreview, setIsOnboardingPreview] = useState(false);
  const [onboardingPropertyId, setOnboardingPropertyId] = useState<string | null>(null);
  const [maintenancePropertyId, setMaintenancePropertyId] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleSelectTab = (tab: NavTab) => {
    setActiveTab(tab);
    onRouteChange(tab === 'admin' ? '/admin' : '/');
  };

  return (
    <AppProvider>
      {onboardingToken ? (
        <OnboardingPortal
          token={onboardingToken}
          isPreview={isOnboardingPreview}
          onExit={() => {
            setOnboardingToken(null);
            setIsOnboardingPreview(false);
          }}
        />
      ) : (
        <>
          <Layout
            activeTab={activeTab}
            onSelectTab={handleSelectTab}
            authUser={authUser}
            onLogout={onLogout}
            onOpenCommandPalette={() => setCommandOpen(true)}
          >
            {activeTab === 'overview' && (
              <OverviewPage
                onNavigate={handleSelectTab}
                onStartOnboardingForProperty={(propId) => {
                  setOnboardingPropertyId(propId);
                  handleSelectTab('tenants');
                }}
              />
            )}

            {activeTab === 'properties' && (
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

            {activeTab === 'assistant' && <AssistantPage onNavigate={handleSelectTab} />}

            {activeTab === 'admin' && (
              <AdminPage
                authUser={authUser}
                authConfig={authConfig}
                onNavigate={handleSelectTab}
              />
            )}
          </Layout>

          <CommandPalette
            open={commandOpen}
            onClose={() => setCommandOpen(false)}
            onNavigate={handleSelectTab}
          />
        </>
      )}
    </AppProvider>
  );
};

export default AdminWorkspace;
