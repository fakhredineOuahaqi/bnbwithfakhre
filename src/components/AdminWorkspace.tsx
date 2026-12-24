import React, { useEffect, useState } from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';
import type { AuthConfig, AuthUser, NavTab } from '../types';
import { AppProvider, useApp } from '../context/AppContext';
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

const AdminWorkspaceInner: React.FC<AdminWorkspaceProps> = ({
  authUser,
  authConfig,
  initialTab,
  onRouteChange,
  onLogout,
}) => {
  const { state, dbLoading, dbError, refreshPortfolio } = useApp();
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

  if (onboardingToken) {
    return (
      <OnboardingPortal
        token={onboardingToken}
        isPreview={isOnboardingPreview}
        language={state.language}
        onExit={() => {
          setOnboardingToken(null);
          setIsOnboardingPreview(false);
          void refreshPortfolio();
        }}
      />
    );
  }

  return (
    <>
      <Layout
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        authUser={authUser}
        onLogout={onLogout}
        onOpenCommandPalette={() => setCommandOpen(true)}
      >
        {dbError && (
          <div
            className="admin-banner err"
            role="alert"
            style={{
              marginBottom: 14,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              flexWrap: 'wrap',
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <AlertCircle size={15} />
              <span>{dbError}</span>
            </span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void refreshPortfolio()}
            >
              <RefreshCw size={13} />
              <span>{state.language === 'fr' ? 'Recharger' : 'Reload'}</span>
            </button>
          </div>
        )}

        {dbLoading && state.properties.length === 0 ? (
          <div
            className="card card-pad"
            style={{
              padding: 40,
              textAlign: 'center',
              color: 'var(--text-muted)',
              fontSize: 14,
              fontWeight: 600,
            }}
          >
            {state.language === 'fr'
              ? 'Chargement du portefeuille depuis PostgreSQL...'
              : 'Loading portfolio from PostgreSQL...'}
          </div>
        ) : (
          <>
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
          </>
        )}
      </Layout>

      <CommandPalette
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        onNavigate={handleSelectTab}
      />
    </>
  );
};

export const AdminWorkspace: React.FC<AdminWorkspaceProps> = (props) => (
  <AppProvider>
    <AdminWorkspaceInner {...props} />
  </AppProvider>
);

export default AdminWorkspace;
