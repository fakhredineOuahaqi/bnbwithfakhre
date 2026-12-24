import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, RefreshCw } from 'lucide-react';
import type {
  AuthConfig,
  AuthUser,
  ClientContract,
  ClientMessage,
  ClientReservation,
  ClientTicket,
  ExperienceBooking,
  MarrakechExperience,
  MarrakechRestaurant,
  NavTab,
} from '../types';
import { AppProvider, useApp } from '../context/AppContext';
import { Layout } from './Layout';
import { AdminOverviewHub } from './AdminOverviewHub';
import { PropertiesPage } from './PropertiesPage';
import { TenantsPage } from './TenantsPage';
import { FinancialsPage } from './FinancialsPage';
import { MaintenancePage } from './MaintenancePage';
import { AssistantPage } from './AssistantPage';
import { AdminPage } from './AdminPage';
import { AdminClientHubPanel } from './AdminClientHubPanel';
import { AdminMarrakechPanel } from './AdminMarrakechPanel';
import { AdminContractsPanel } from './AdminContractsPanel';
import { CommandPalette } from './CommandPalette';
import { OnboardingPortal } from './OnboardingPortal';
import { ContractPortal } from './ContractPortal';
import { formatDate } from '../utils/currency';

interface AdminWorkspaceProps {
  authUser: AuthUser;
  authConfig: AuthConfig | null;
  initialTab: NavTab;
  onRouteChange: (path: string) => void;
  onLogout: () => void;
}

interface HubState {
  reservations: ClientReservation[];
  tickets: ClientTicket[];
  messages: ClientMessage[];
  experiences: MarrakechExperience[];
  restaurants: MarrakechRestaurant[];
  experienceBookings: ExperienceBooking[];
  contracts: ClientContract[];
  clients: { id: string; fullName: string; email: string; phone?: string }[];
  propertiesList: {
    id: string;
    name: string;
    city: string;
    neighborhood: string;
    status: string;
    baseRentMad: number;
    depositMad: number;
    nightlyRateMad: number;
    isPublic: boolean;
  }[];
}

const EMPTY_HUB: HubState = {
  reservations: [],
  tickets: [],
  messages: [],
  experiences: [],
  restaurants: [],
  experienceBookings: [],
  contracts: [],
  clients: [],
  propertiesList: [],
};

const AdminWorkspaceInner: React.FC<AdminWorkspaceProps> = ({
  authUser,
  authConfig,
  initialTab,
  onRouteChange,
  onLogout,
}) => {
  const { state, dbLoading, dbError, refreshPortfolio } = useApp();
  const fr = state.language === 'fr';
  const [activeTab, setActiveTab] = useState<NavTab>(initialTab);
  const [commandOpen, setCommandOpen] = useState(false);
  const [onboardingToken, setOnboardingToken] = useState<string | null>(null);
  const [isOnboardingPreview, setIsOnboardingPreview] = useState(false);
  const [previewContractToken, setPreviewContractToken] = useState<string | null>(null);
  const [onboardingPropertyId, setOnboardingPropertyId] = useState<string | null>(null);
  const [maintenancePropertyId, setMaintenancePropertyId] = useState<string | null>(null);
  const [expSubTab, setExpSubTab] = useState<'exp_bookings' | 'experiences'>('experiences');

  // Shared live hospitality hub state from /api/admin/clients
  const [hub, setHub] = useState<HubState>(EMPTY_HUB);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const notify = useCallback((kind: 'ok' | 'err', text: string) => {
    setToast({ kind, text });
    window.setTimeout(() => setToast(null), 3500);
  }, []);

  const refreshHub = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/clients', { credentials: 'same-origin' });
      if (!res.ok) return;
      const data = await res.json();
      setHub({
        reservations: Array.isArray(data.reservations) ? data.reservations : [],
        tickets: Array.isArray(data.tickets) ? data.tickets : [],
        messages: Array.isArray(data.messages) ? data.messages : [],
        experiences: Array.isArray(data.experiences) ? data.experiences : [],
        restaurants: Array.isArray(data.restaurants) ? data.restaurants : [],
        experienceBookings: Array.isArray(data.experienceBookings) ? data.experienceBookings : [],
        contracts: Array.isArray(data.contracts) ? data.contracts : [],
        clients: Array.isArray(data.clients) ? data.clients : [],
        propertiesList: Array.isArray(data.propertiesList) ? data.propertiesList : [],
      });
    } catch {
      // Transient fetch error ignored
    }
  }, []);

  useEffect(() => {
    void refreshHub();
  }, [refreshHub]);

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

  const updateReservationStatus = async (id: string, status: ClientReservation['status']) => {
    const res = await fetch('/api/admin/clients', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ kind: 'reservation', id, status }),
    });
    if (res.ok) {
      setHub((prev) => ({
        ...prev,
        reservations: prev.reservations.map((r) => (r.id === id ? { ...r, status } : r)),
      }));
      notify('ok', `Reservation → ${status}`);
    }
  };

  const updateExpBookingStatus = async (id: string, status: ExperienceBooking['status']) => {
    const res = await fetch('/api/admin/clients', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ kind: 'experience_booking', id, status }),
    });
    if (res.ok) {
      setHub((prev) => ({
        ...prev,
        experienceBookings: prev.experienceBookings.map((b) => (b.id === id ? { ...b, status } : b)),
      }));
      notify('ok', `Tour booking → ${status}`);
    }
  };

  if (previewContractToken) {
    return (
      <ContractPortal
        token={previewContractToken}
        initialLanguage={state.language}
        isPreview
        onExit={() => {
          setPreviewContractToken(null);
          void refreshHub();
        }}
      />
    );
  }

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
        {toast && (
          <div className={`admin-banner ${toast.kind}`} role="status" style={{ marginBottom: 14 }}>
            {toast.kind === 'ok' && <CheckCircle2 size={15} />}
            <span>{toast.text}</span>
          </div>
        )}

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
              <span>{fr ? 'Recharger' : 'Reload'}</span>
            </button>
          </div>
        )}

        {dbLoading && state.properties.length === 0 ? (
          <div
            className="card card-pad"
            style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)', fontSize: 14, fontWeight: 600 }}
          >
            {fr ? 'Chargement de votre console hôte...' : 'Loading Host Console from PostgreSQL...'}
          </div>
        ) : (
          <>
            {activeTab === 'overview' && (
              <AdminOverviewHub
                language={state.language}
                reservations={hub.reservations}
                expBookings={hub.experienceBookings}
                experiences={hub.experiences}
                restaurants={hub.restaurants}
                contracts={hub.contracts}
                messages={hub.messages}
                onNavigate={handleSelectTab}
                onUpdateReservation={updateReservationStatus}
                onUpdateExpBooking={updateExpBookingStatus}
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

            {activeTab === 'reservations' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div className="page-header" style={{ marginBottom: 0 }}>
                  <div>
                    <h1>{fr ? 'Réservations Villas & Appartements' : 'Stay Reservations'}</h1>
                    <p>{fr ? 'Confirmez les demandes et envoyez le contrat directement au client.' : 'Confirm guest stay requests and send their contract directly.'}</p>
                  </div>
                  <button type="button" className="btn btn-primary" onClick={() => handleSelectTab('contracts')}>
                    {fr ? 'Envoyer un contrat' : 'Send a Contract'}
                  </button>
                </div>
                <div className="card">
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Guest</th>
                          <th>{fr ? 'Bien' : 'Stay'}</th>
                          <th>Type</th>
                          <th>Dates</th>
                          <th className="text-right">Status</th>
                          <th className="text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {hub.reservations.length === 0 ? (
                          <tr>
                            <td colSpan={6} style={{ textAlign: 'center', padding: 32, color: 'var(--text-muted)' }}>
                              {fr ? 'Aucune réservation reçue pour le moment.' : 'No stay reservations yet.'}
                            </td>
                          </tr>
                        ) : (
                          hub.reservations.map((r) => (
                            <tr key={r.id}>
                              <td>
                                <div style={{ fontWeight: 700 }}>{r.userName}</div>
                                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{r.userEmail}</div>
                              </td>
                              <td style={{ fontWeight: 600 }}>{r.propertyName}</td>
                              <td><span className="badge badge-neutral">{r.reservationType}</span></td>
                              <td style={{ fontSize: 12 }}>
                                {formatDate(r.checkIn, state.language)}
                                {r.checkOut ? ` → ${formatDate(r.checkOut, state.language)}` : ''}
                              </td>
                              <td className="text-right">
                                <span className={`badge ${r.status === 'confirmed' ? 'badge-success' : r.status === 'cancelled' ? 'badge-danger' : 'badge-warning'}`}>
                                  {r.status}
                                </span>
                              </td>
                              <td className="text-right" style={{ whiteSpace: 'nowrap' }}>
                                <button type="button" className="btn btn-primary btn-sm" style={{ marginRight: 5 }} onClick={() => void updateReservationStatus(r.id, 'confirmed')}>
                                  Confirm
                                </button>
                                <button type="button" className="btn btn-danger-soft btn-sm" onClick={() => void updateReservationStatus(r.id, 'cancelled')}>
                                  Cancel
                                </button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'experiences' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div className="page-header" style={{ marginBottom: 0 }}>
                  <div>
                    <h1>{fr ? 'Tours & Events · Marrakech' : 'Tours & Events · Marrakech'}</h1>
                    <p>{fr ? 'Gérez votre catalogue type GetYourGuide et confirmez les réservations invités.' : 'Manage your GetYourGuide-style catalog and guest tour bookings.'}</p>
                  </div>
                  <div className="segmented">
                    <button type="button" className={expSubTab === 'experiences' ? 'active' : ''} onClick={() => setExpSubTab('experiences')}>
                      {fr ? 'Catalogue' : 'Catalog'} ({hub.experiences.length})
                    </button>
                    <button type="button" className={expSubTab === 'exp_bookings' ? 'active' : ''} onClick={() => setExpSubTab('exp_bookings')}>
                      {fr ? 'Réservations' : 'Bookings'} ({hub.experienceBookings.length})
                    </button>
                  </div>
                </div>
                <AdminMarrakechPanel
                  language={state.language}
                  section={expSubTab}
                  experiences={hub.experiences}
                  restaurants={hub.restaurants}
                  bookings={hub.experienceBookings}
                  clients={hub.clients}
                  onReload={refreshHub}
                  onNotify={notify}
                />
              </div>
            )}

            {activeTab === 'dining' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div className="page-header" style={{ marginBottom: 0 }}>
                  <div>
                    <h1>{fr ? 'Restaurants & Pins Google Maps' : 'Restaurants & Map Pins'}</h1>
                    <p>{fr ? 'Ajoutez vos meilleures adresses et partagez leur localisation exacte en 1 clic avec un client.' : 'Curate your Marrakech spots and send exact Google Maps pins straight to any guest.'}</p>
                  </div>
                </div>
                <AdminMarrakechPanel
                  language={state.language}
                  section="restaurants"
                  experiences={hub.experiences}
                  restaurants={hub.restaurants}
                  bookings={hub.experienceBookings}
                  clients={hub.clients}
                  onReload={refreshHub}
                  onNotify={notify}
                />
              </div>
            )}

            {activeTab === 'contracts' && (
              <AdminContractsPanel
                language={state.language}
                contracts={hub.contracts}
                clients={hub.clients}
                properties={hub.propertiesList}
                onReload={refreshHub}
                onNotify={notify}
                onPreviewContract={(tok) => setPreviewContractToken(tok)}
              />
            )}

            {activeTab === 'clients' && <AdminClientHubPanel language={state.language} />}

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
