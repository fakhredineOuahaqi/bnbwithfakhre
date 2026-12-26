import React, { useMemo, useState } from 'react';
import {
  Activity,
  Building2,
  CalendarPlus,
  Check,
  CheckCheck,
  Code2,
  Copy,
  CreditCard,
  Database,
  Download,
  FileSignature,
  Loader2,
  Plus,
  Receipt,
  RotateCcw,
  Save,
  Settings2,
  ShieldAlert,
  Trash2,
  Users,
  Wrench,
  Zap,
} from 'lucide-react';
import type {
  AuthConfig,
  AuthUser,
  Currency,
  ExpenseCategory,
  IdDocType,
  LeaseStatus,
  LeaseType,
  MaintenanceCategory,
  MaintenancePriority,
  MaintenanceStatus,
  NavTab,
  PaymentMethod,
  PaymentStatus,
  PropertyStatus,
  PropertyType,
} from '../types';
import { useApp } from '../context/AppContext';
import { DEFAULT_MAD_TO_CURRENCY, formatMoney } from '../utils/currency';
import { computeMonthSummary } from '../utils/metrics';
import { AdminUsersPanel } from './AdminUsersPanel';
import { AdminClientHubPanel } from './AdminClientHubPanel';
import { useToast } from './ToastSystem';

interface AdminPageProps {
  authUser: AuthUser;
  authConfig?: AuthConfig | null;
  onNavigate: (tab: NavTab) => void;
}

type AdminTab = 'command' | 'clients' | 'entities' | 'users' | 'settings' | 'audit' | 'raw';
type EntityTab =
  | 'properties'
  | 'tenants'
  | 'leases'
  | 'payments'
  | 'expenses'
  | 'maintenance'
  | 'invites';

export const AdminPage: React.FC<AdminPageProps> = ({
  authUser,
  authConfig,
  onNavigate,
}) => {
  const {
    state,
    isBusy,
    availableMonths,
    setSelectedMonth,
    updateLandlord,
    updateExchangeRates,
    resetExchangeRates,
    addCustomMonth,
    resetDemoData,
    addProperty,
    updateProperty,
    deleteProperty,
    duplicateProperty,
    bulkUpdatePropertyStatus,
    addTenant,
    deleteTenant,
    addLease,
    updateLease,
    deleteLease,
    addPayment,
    updatePayment,
    deletePayment,
    bulkMarkMonthPaymentsPaid,
    generateMonthPayments,
    addExpense,
    deleteExpense,
    addMaintenanceTicket,
    updateMaintenanceTicket,
    deleteMaintenanceTicket,
    bulkResolveMaintenance,
    createOnboardingInvite,
    updateOnboardingInvite,
    deleteOnboardingInvite,
  } = useApp();
  const toastApi = useToast();

  const fr = state.language === 'fr';
  const cur = state.currency;
  const [tab, setTab] = useState<AdminTab>('command');
  const [entityTab, setEntityTab] = useState<EntityTab>('properties');
  const [selectedPropIds, setSelectedPropIds] = useState<string[]>([]);
  const [newMonthInput, setNewMonthInput] = useState(() => {
    const [y, m] = state.selectedMonth.split('-').map(Number);
    const d = new Date(y, m, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
  const [auditSearch, setAuditSearch] = useState('');
  const [copiedUri, setCopiedUri] = useState(false);

  // Landlord form state
  const [landlordDraft, setLandlordDraft] = useState(() => ({ ...state.landlord }));
  // Exchange rates draft (1 EUR = X MAD, intuitive for landlords!)
  const currentRates = state.exchangeRates ?? DEFAULT_MAD_TO_CURRENCY;
  const [fxDraft, setFxDraft] = useState(() => ({
    madPerEur: Number((1 / currentRates.EUR).toFixed(2)),
    madPerUsd: Number((1 / currentRates.USD).toFixed(2)),
    madPerGbp: Number((1 / currentRates.GBP).toFixed(2)),
  }));

  // Quick-add forms inside Entity Manager
  const [newPropName, setNewPropName] = useState('');
  const [newPropCity, setNewPropCity] = useState('Casablanca');
  const [newPropRent, setNewPropRent] = useState(12000);
  const [newPropType, setNewPropType] = useState<PropertyType>('apartment');

  const [newTenantName, setNewTenantName] = useState('');
  const [newTenantPhone, setNewTenantPhone] = useState('+212 6 ');
  const [newTenantEmail, setNewTenantEmail] = useState('');
  const [newTenantIdType, setNewTenantIdType] = useState<IdDocType>('cin');
  const [newTenantIdNum, setNewTenantIdNum] = useState('');

  const [newLeasePropId, setNewLeasePropId] = useState(state.properties[0]?.id ?? '');
  const [newLeaseTenantId, setNewLeaseTenantId] = useState(state.tenants[0]?.id ?? '');
  const [newLeaseType, setNewLeaseType] = useState<LeaseType>('residential');
  const [newLeaseRent, setNewLeaseRent] = useState(12000);
  const [newLeaseSyndic, setNewLeaseSyndic] = useState(500);
  const [newLeaseStart, setNewLeaseStart] = useState('2027-01-01');
  const [newLeaseEnd, setNewLeaseEnd] = useState('2028-01-01');

  const [newPayPropId, setNewPayPropId] = useState(state.properties[0]?.id ?? '');
  const [newPayTenantId, setNewPayTenantId] = useState(state.tenants[0]?.id ?? '');
  const [newPayAmount, setNewPayAmount] = useState(10000);
  const [newPayStatus, setNewPayStatus] = useState<PaymentStatus>('paid');

  const [newExpPropId, setNewExpPropId] = useState(state.properties[0]?.id ?? '');
  const [newExpTitle, setNewExpTitle] = useState('');
  const [newExpCategory, setNewExpCategory] = useState<ExpenseCategory>('syndic');
  const [newExpAmount, setNewExpAmount] = useState(1000);

  const [newMtPropId, setNewMtPropId] = useState(state.properties[0]?.id ?? '');
  const [newMtTitle, setNewMtTitle] = useState('');
  const [newMtCategory, setNewMtCategory] = useState<MaintenanceCategory>('general');
  const [newMtPriority, setNewMtPriority] = useState<MaintenancePriority>('high');
  const [newMtCost, setNewMtCost] = useState(800);

  const [newInvPropId, setNewInvPropId] = useState(state.properties[0]?.id ?? '');
  const [newInvName, setNewInvName] = useState('');
  const [newInvPhone, setNewInvPhone] = useState('+212 6 ');

  // Raw JSON Inspector state (read-only)
  const [rawJson, setRawJson] = useState(() => JSON.stringify(state, null, 2));

  const notify = (kind: 'ok' | 'err', text: string) => {
    toastApi.notify(kind, text);
  };

  const summary = useMemo(
    () => computeMonthSummary(state, state.selectedMonth),
    [state]
  );

  const storageBytes = useMemo(() => {
    try {
      return new Blob([JSON.stringify(state)]).size;
    } catch {
      return 0;
    }
  }, [state]);

  const googleRedirectUri = `${window.location.origin}/api/auth/google/callback`;

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `marrakechhost-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('ok', fr ? 'Sauvegarde JSON téléchargée.' : 'JSON backup exported.');
  };

  const handleApplyRawJson = () => {
    notify(
      'err',
      fr
        ? 'L’édition brute JSON est en lecture seule depuis la migration PostgreSQL. Exportez une sauvegarde JSON ou utilisez les formulaires sécurisés.'
        : 'Raw JSON editing is read-only after migrating to PostgreSQL. Export backups or use the validated entity actions.'
    );
  };

  const togglePropSelect = (id: string) => {
    setSelectedPropIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const copyRedirectUri = async () => {
    try {
      await navigator.clipboard.writeText(googleRedirectUri);
      setCopiedUri(true);
      window.setTimeout(() => setCopiedUri(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const filteredAudit = (state.auditLog ?? []).filter((entry) => {
    const q = auditSearch.trim().toLowerCase();
    if (!q) return true;
    return `${entry.action} ${entry.entity} ${entry.summary}`.toLowerCase().includes(q);
  });

  const tabs: { id: AdminTab; label: string; icon: React.ReactNode }[] = [
    { id: 'command', label: fr ? 'Command Center' : 'Command Center', icon: <Zap size={14} /> },
    { id: 'clients', label: fr ? 'Client Hub (Live)' : 'Client Hub (Live)', icon: <Users size={14} /> },
    { id: 'entities', label: fr ? 'Toutes les données' : 'All Entities', icon: <Database size={14} /> },
    { id: 'users', label: fr ? 'Utilisateurs & Sécurité' : 'Users & Security', icon: <ShieldAlert size={14} /> },
    { id: 'settings', label: fr ? 'Profil, ICE & OAuth' : 'Profile, ICE & OAuth', icon: <Settings2 size={14} /> },
    { id: 'audit', label: fr ? 'Audit PostgreSQL' : 'Audit Log', icon: <Activity size={14} /> },
    { id: 'raw', label: fr ? 'Inspecteur JSON' : 'JSON Inspector', icon: <Code2 size={14} /> },
  ];

  const entityTabs: { id: EntityTab; label: string; count: number; icon: React.ReactNode }[] = [
    { id: 'properties', label: fr ? 'Biens' : 'Properties', count: state.properties.length, icon: <Building2 size={13} /> },
    { id: 'tenants', label: fr ? 'Locataires' : 'Tenants', count: state.tenants.length, icon: <Users size={13} /> },
    { id: 'leases', label: fr ? 'Baux' : 'Leases', count: state.leases.length, icon: <FileSignature size={13} /> },
    { id: 'payments', label: fr ? 'Paiements' : 'Payments', count: state.payments.length, icon: <CreditCard size={13} /> },
    { id: 'expenses', label: fr ? 'Dépenses' : 'Expenses', count: state.expenses.length, icon: <Receipt size={13} /> },
    { id: 'maintenance', label: fr ? 'Maintenance' : 'Maintenance', count: state.maintenance.length, icon: <Wrench size={13} /> },
    { id: 'invites', label: fr ? 'Invitations' : 'Invites', count: state.onboardingInvites.length, icon: <Zap size={13} /> },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Hero Banner */}
      <div className="admin-hero">
        <div className="admin-hero-left">
          <span className="admin-badge-super">
            <ShieldAlert size={13} />
            <span>{fr ? 'MODE SUPER ADMIN' : 'SUPER ADMIN CONTROL CENTER'}</span>
          </span>
          <h1>
            {fr
              ? 'Contrôle total de votre empire MarrakechHost'
              : 'Full command over everything in MarrakechHost'}
          </h1>
          <p>
            {fr
              ? 'CRUD universel, actions groupées, gestion utilisateurs PostgreSQL, Google OAuth, taux de change, sauvegardes JSON et édition directe.'
              : 'Universal CRUD, bulk operations, PostgreSQL users & sessions, Google OAuth status, FX rates, backups, audit trails, and raw JSON state editor.'}
          </p>
        </div>
        <div className="admin-hero-actions">
          <button type="button" className="btn btn-secondary" onClick={handleExportJson}>
            <Download size={14} />
            <span>{fr ? 'Backup JSON' : 'Export JSON'}</span>
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              generateMonthPayments(newMonthInput);
            }}
          >
            <CalendarPlus size={14} />
            <span>{fr ? `Générer ${newMonthInput}` : `Generate ${newMonthInput}`}</span>
          </button>
        </div>
      </div>

      {/* Main Admin Tabs */}
      <div className="admin-tabs-scroll">
        <div className="tabs-bar" style={{ marginBottom: 0 }}>
          {tabs.map((item) => (
            <button
              key={item.id}
              id={`admin-tab-${item.id}`}
              type="button"
              className={`tab-btn ${tab === item.id ? 'active' : ''}`}
              onClick={() => {
                setTab(item.id);
                if (item.id === 'raw') {
                  setRawJson(JSON.stringify(state, null, 2));
                }
              }}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* 1. COMMAND CENTER */}
      {tab === 'command' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div className="admin-stat-strip">
            {[
              { label: fr ? 'Biens' : 'Properties', value: state.properties.length, sub: `${summary.occupiedCount} occupés`, go: 'properties' as NavTab },
              { label: fr ? 'Contrats' : 'Contracts', value: state.tenants.length, sub: `${state.leases.filter((l) => l.status === 'active').length} actifs`, go: 'contracts' as NavTab },
              { label: fr ? 'Encaissé ce mois' : 'Collected', value: formatMoney(summary.collectedMad, cur, state.language), sub: `${summary.collectionRate.toFixed(0)}% taux`, go: 'financials' as NavTab },
              { label: fr ? 'Tickets ouverts' : 'Open Repairs', value: state.maintenance.filter((m) => m.status !== 'resolved').length, sub: `${state.maintenance.length} total`, go: 'maintenance' as NavTab },
              { label: fr ? 'NOI Mensuel' : 'Monthly NOI', value: formatMoney(summary.noiMad, cur, state.language), sub: `${summary.noiMargin.toFixed(1)}% marge`, go: 'overview' as NavTab },
              { label: fr ? 'Taille Storage' : 'Storage Size', value: `${(storageBytes / 1024).toFixed(1)} KB`, sub: `${(state.auditLog ?? []).length} logs`, go: 'admin' as NavTab },
            ].map((s) => (
              <button
                key={s.label}
                type="button"
                className="admin-mini-stat"
                onClick={() => (s.go === 'admin' ? setTab('raw') : onNavigate(s.go))}
              >
                <span>{s.label}</span>
                <strong className="num">{s.value}</strong>
                <small>{s.sub}</small>
              </button>
            ))}
          </div>

          <div className="admin-two-col">
            <div className="card card-pad">
              <h3 className="card-title" style={{ marginBottom: 4 }}>
                <Zap size={15} style={{ verticalAlign: 'text-bottom', color: 'var(--accent)', marginRight: 6 }} />
                {fr ? 'Actions groupées en 1 clic' : 'One-Click Bulk Power Actions'}
              </h3>
              <p className="card-subtitle" style={{ marginBottom: 16 }}>
                {fr
                  ? 'Exécutez des opérations massives sur tout le portefeuille.'
                  : 'Run instant batch operations across your entire portfolio.'}
              </p>

              <div className="admin-action-grid">
                <button
                  type="button"
                  className="admin-action-tile"
                  onClick={() => {
                    bulkMarkMonthPaymentsPaid(state.selectedMonth);
                  }}
                >
                  <CheckCheck size={18} color="var(--success)" />
                  <strong>{fr ? 'Tout encaisser' : 'Bulk Collect All Rents'}</strong>
                  <span>{state.selectedMonth}</span>
                </button>

                <button
                  type="button"
                  className="admin-action-tile"
                  onClick={() => {
                    generateMonthPayments(newMonthInput);
                  }}
                >
                  <CalendarPlus size={18} color="var(--info)" />
                  <strong>{fr ? 'Générer nouveau mois' : 'Generate Next Month'}</strong>
                  <span>{newMonthInput}</span>
                </button>

                <button
                  type="button"
                  className="admin-action-tile"
                  onClick={() => {
                    bulkResolveMaintenance();
                  }}
                >
                  <Wrench size={18} color="var(--warning)" />
                  <strong>{fr ? 'Résoudre maintenance' : 'Resolve All Repairs'}</strong>
                  <span>
                    {state.maintenance.filter((m) => m.status !== 'resolved').length}{' '}
                    {fr ? 'ouvert(s)' : 'open'}
                  </span>
                </button>

                <button
                  type="button"
                  className="admin-action-tile"
                  onClick={handleExportJson}
                >
                  <Download size={18} color="var(--accent)" />
                  <strong>{fr ? 'Exporter Backup' : 'Download Backup'}</strong>
                  <span>JSON snapshot</span>
                </button>

                <button
                  type="button"
                  className="admin-action-tile"
                  onClick={() => setTab('users')}
                >
                  <Users size={18} color="var(--accent)" />
                  <strong>{fr ? 'Gérer Comptes DB' : 'Manage DB Users'}</strong>
                  <span>{authUser.role === 'admin' ? 'Neon Postgres' : 'Setup required'}</span>
                </button>

                <button
                  type="button"
                  className="admin-action-tile danger"
                  onClick={() => {
                    if (
                      window.confirm(
                        fr
                          ? 'Réinitialiser toutes les données locales ?'
                          : 'Reset all local workspace data to demo seed?'
                      )
                    ) {
                      resetDemoData();
                    }
                  }}
                >
                  <RotateCcw size={18} />
                  <strong>{fr ? 'Reset Factory' : 'Factory Reset'}</strong>
                  <span>{fr ? 'Remise à zéro' : 'Restore seed data'}</span>
                </button>
              </div>
            </div>

            <div className="card card-pad">
              <div className="card-header" style={{ marginBottom: 10 }}>
                <div>
                  <h3 className="card-title">{fr ? 'Activité récente' : 'Recent Activity'}</h3>
                  <p className="card-subtitle">
                    {fr ? 'Dernières opérations admin locales' : 'Latest workspace mutations'}
                  </p>
                </div>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setTab('audit')}>
                  {fr ? 'Tout voir' : 'View all'}
                </button>
              </div>
              <div className="admin-feed">
                {(state.auditLog ?? []).length === 0 ? (
                  <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>
                    {fr
                      ? 'Aucune action enregistrée pour le moment.'
                      : 'No actions logged yet. Any edit or bulk action appears here.'}
                  </p>
                ) : (
                  (state.auditLog ?? []).slice(0, 8).map((entry) => (
                    <div key={entry.id} className="admin-feed-row">
                      <span className="badge badge-neutral mono">{entry.action}</span>
                      <span style={{ flex: 1, fontSize: 12.5 }}>{entry.summary}</span>
                      <small style={{ color: 'var(--text-muted)', fontSize: 11 }}>
                        {new Date(entry.timestamp).toLocaleTimeString()}
                      </small>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 1.5 LIVE CLIENT HUB (Reservations, Repair Tickets, Messages) */}
      {tab === 'clients' && (
        <AdminClientHubPanel language={state.language} />
      )}

      {/* 2. ALL ENTITIES UNIVERSAL CRUD */}
      {tab === 'entities' && (
        <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="admin-tabs-scroll">
            <div className="segmented">
              {entityTabs.map((et) => (
                <button
                  key={et.id}
                  type="button"
                  className={entityTab === et.id ? 'active' : ''}
                  onClick={() => setEntityTab(et.id)}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 11px' }}
                >
                  {et.icon}
                  <span>{et.label}</span>
                  <span style={{ opacity: 0.65 }}>({et.count})</span>
                </button>
              ))}
            </div>
          </div>

          {entityTab === 'properties' && (
            <>
              <form
                className="admin-inline-create"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!newPropName.trim()) return;
                  addProperty({
                    name: newPropName.trim(),
                    type: newPropType,
                    status: 'vacant',
                    city: newPropCity.trim() || 'Casablanca',
                    neighborhood: newPropCity.trim() || 'Centre',
                    address: newPropCity.trim() || 'Maroc',
                    surfaceSqm: 100,
                    rooms: 3,
                    baseRentMad: Number(newPropRent) || 0,
                    syndicMad: 500,
                    depositMad: (Number(newPropRent) || 0) * 2,
                    amenities: ['Climatisation', 'Parking'],
                    notes: '',
                  });
                  setNewPropName('');
                }}
              >
                <input
                  className="input"
                  placeholder={fr ? 'Nom du bien...' : 'Property name...'}
                  value={newPropName}
                  onChange={(e) => setNewPropName(e.target.value)}
                />
                <input
                  className="input"
                  placeholder={fr ? 'Ville' : 'City'}
                  value={newPropCity}
                  onChange={(e) => setNewPropCity(e.target.value)}
                />
                <select
                  className="select"
                  value={newPropType}
                  onChange={(e) => setNewPropType(e.target.value as PropertyType)}
                >
                  <option value="apartment">Apartment</option>
                  <option value="private_room">{fr ? 'Chambre privée (appartement partagé)' : 'Private room (shared apartment)'}</option>
                  <option value="villa">Villa</option>
                  <option value="studio">Studio</option>
                  <option value="office">Office</option>
                  <option value="commercial">Commercial</option>
                  <option value="warehouse">Warehouse</option>
                </select>
                <input
                  className="input"
                  type="number"
                  min={0}
                  value={newPropRent}
                  onChange={(e) => setNewPropRent(Number(e.target.value))}
                />
                <button type="submit" className="btn btn-primary">
                  <Plus size={14} />
                  <span>{fr ? 'Ajouter' : 'Add'}</span>
                </button>
              </form>

              {selectedPropIds.length > 0 && (
                <div className="admin-bulk-bar">
                  <span>
                    <strong>{selectedPropIds.length}</strong> {fr ? 'sélectionné(s)' : 'selected'}
                  </span>
                  {(['occupied', 'vacant', 'maintenance'] as PropertyStatus[]).map((st) => (
                    <button
                      key={st}
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        void bulkUpdatePropertyStatus(selectedPropIds, st);
                        setSelectedPropIds([]);
                      }}
                    >
                      Set {st}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setSelectedPropIds([])}
                  >
                    Clear
                  </button>
                </div>
              )}

              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th style={{ width: 32 }}>
                        <input
                          type="checkbox"
                          checked={
                            state.properties.length > 0 &&
                            selectedPropIds.length === state.properties.length
                          }
                          onChange={(e) =>
                            setSelectedPropIds(
                              e.target.checked ? state.properties.map((p) => p.id) : []
                            )
                          }
                        />
                      </th>
                      <th>{fr ? 'Bien' : 'Property'}</th>
                      <th>{fr ? 'Ville' : 'City'}</th>
                      <th>{fr ? 'Statut (inline)' : 'Status (inline)'}</th>
                      <th className="text-right">MAD / mois</th>
                      <th className="text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.properties.map((p) => {
                      const deleting = isBusy(`property.delete:${p.id}`);
                      const duplicating = isBusy(`property.duplicate:${p.id}`);
                      const updating = isBusy(`property.update:${p.id}`);
                      return (
                        <tr key={p.id} className={deleting ? 'mh-item-deleting' : updating || duplicating ? 'mh-item-busy' : undefined}>
                          <td>
                            <input
                              type="checkbox"
                              checked={selectedPropIds.includes(p.id)}
                              onChange={() => togglePropSelect(p.id)}
                            />
                          </td>
                          <td>
                            <div style={{ fontWeight: 600 }}>{p.name}</div>
                            <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                              {p.id} · {p.type}
                            </div>
                          </td>
                          <td>{p.city}</td>
                          <td>
                            <select
                              className="control-select"
                              disabled={deleting || updating}
                              value={p.status}
                              onChange={(e) =>
                                void updateProperty(p.id, { status: e.target.value as PropertyStatus })
                              }
                            >
                              <option value="occupied">occupied</option>
                              <option value="vacant">vacant</option>
                              <option value="maintenance">maintenance</option>
                            </select>
                          </td>
                          <td className="text-right num">
                            <input
                              type="number"
                              className="admin-inline-num"
                              disabled={deleting}
                              value={p.baseRentMad}
                              onChange={(e) =>
                                void updateProperty(p.id, { baseRentMad: Number(e.target.value) || 0 })
                              }
                            />
                          </td>
                          <td className="text-right" style={{ whiteSpace: 'nowrap' }}>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              style={{ marginRight: 5 }}
                              disabled={deleting || duplicating}
                              onClick={() => void duplicateProperty(p.id)}
                            >
                              {duplicating ? <Loader2 size={12} className="spin" /> : <Copy size={12} />}
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger-soft btn-sm"
                              disabled={deleting}
                              onClick={() => void deleteProperty(p.id)}
                            >
                              {deleting ? <Loader2 size={12} className="spin" /> : <Trash2 size={12} />}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {entityTab === 'tenants' && (
            <>
              <form
                className="admin-inline-create"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!newTenantName.trim()) return;
                  addTenant({
                    fullName: newTenantName.trim(),
                    type: newTenantIdType === 'rc' ? 'company' : 'individual',
                    phone: newTenantPhone.trim(),
                    email: newTenantEmail.trim(),
                    idType: newTenantIdType,
                    idNumber: newTenantIdNum.trim().toUpperCase(),
                    profession: '',
                  });
                  setNewTenantName('');
                  setNewTenantEmail('');
                  setNewTenantIdNum('');
                }}
              >
                <input
                  className="input"
                  placeholder={fr ? 'Nom complet' : 'Full name'}
                  value={newTenantName}
                  onChange={(e) => setNewTenantName(e.target.value)}
                />
                <input
                  className="input"
                  placeholder="+212 6 ..."
                  value={newTenantPhone}
                  onChange={(e) => setNewTenantPhone(e.target.value)}
                />
                <input
                  className="input"
                  placeholder="email@domain.com"
                  value={newTenantEmail}
                  onChange={(e) => setNewTenantEmail(e.target.value)}
                />
                <select
                  className="select"
                  value={newTenantIdType}
                  onChange={(e) => setNewTenantIdType(e.target.value as IdDocType)}
                >
                  <option value="cin">CIN</option>
                  <option value="passport">Passport</option>
                  <option value="rc">RC</option>
                </select>
                <input
                  className="input"
                  placeholder="N° ID"
                  value={newTenantIdNum}
                  onChange={(e) => setNewTenantIdNum(e.target.value)}
                />
                <button type="submit" className="btn btn-primary">
                  <Plus size={14} />
                  <span>{fr ? 'Ajouter' : 'Add'}</span>
                </button>
              </form>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>{fr ? 'Nom' : 'Name'}</th>
                      <th>Email</th>
                      <th>{fr ? 'Téléphone' : 'Phone'}</th>
                      <th>ID</th>
                      <th className="text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.tenants.map((t) => {
                      const deleting = isBusy(`tenant.delete:${t.id}`);
                      return (
                        <tr key={t.id} className={deleting ? 'mh-item-deleting' : undefined}>
                          <td style={{ fontWeight: 600 }}>{t.fullName}</td>
                          <td>{t.email}</td>
                          <td>{t.phone}</td>
                          <td className="mono">
                            {t.idType.toUpperCase()} {t.idNumber}
                          </td>
                          <td className="text-right">
                            <button
                              type="button"
                              className="btn btn-danger-soft btn-sm"
                              disabled={deleting}
                              onClick={() => void deleteTenant(t.id)}
                            >
                              {deleting ? <Loader2 size={12} className="spin" /> : <Trash2 size={12} />}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {entityTab === 'leases' && (
            <>
              <form
                className="admin-inline-create"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!newLeasePropId || !newLeaseTenantId) return;
                  addLease({
                    propertyId: newLeasePropId,
                    tenantId: newLeaseTenantId,
                    leaseType: newLeaseType,
                    startDate: newLeaseStart,
                    endDate: newLeaseEnd,
                    baseRentMad: Number(newLeaseRent) || 0,
                    syndicMad: Number(newLeaseSyndic) || 0,
                    depositMad: (Number(newLeaseRent) || 0) * 2,
                    depositPaid: true,
                    dueDay: 5,
                    status: 'active',
                  });
                }}
              >
                <select className="select" value={newLeasePropId} onChange={(e) => setNewLeasePropId(e.target.value)}>
                  {state.properties.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
                <select className="select" value={newLeaseTenantId} onChange={(e) => setNewLeaseTenantId(e.target.value)}>
                  {state.tenants.map((t) => (
                    <option key={t.id} value={t.id}>{t.fullName}</option>
                  ))}
                </select>
                <select className="select" value={newLeaseType} onChange={(e) => setNewLeaseType(e.target.value as LeaseType)}>
                  <option value="residential">Residential</option>
                  <option value="commercial">Commercial</option>
                </select>
                <input className="input" type="number" value={newLeaseRent} onChange={(e) => setNewLeaseRent(Number(e.target.value))} placeholder="Rent MAD" />
                <input className="input" type="number" value={newLeaseSyndic} onChange={(e) => setNewLeaseSyndic(Number(e.target.value))} placeholder="Syndic" />
                <input className="input" type="date" value={newLeaseStart} onChange={(e) => setNewLeaseStart(e.target.value)} />
                <input className="input" type="date" value={newLeaseEnd} onChange={(e) => setNewLeaseEnd(e.target.value)} />
                <button type="submit" className="btn btn-primary">
                  <Plus size={14} />
                  <span>{fr ? 'Créer bail' : 'Add Lease'}</span>
                </button>
              </form>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>{fr ? 'Bien' : 'Property'}</th>
                      <th>{fr ? 'Locataire' : 'Tenant'}</th>
                      <th>{fr ? 'Statut' : 'Status'}</th>
                      <th>{fr ? 'Caution' : 'Deposit'}</th>
                      <th className="text-right">CC MAD</th>
                      <th className="text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.leases.map((l) => {
                      const prop = state.properties.find((p) => p.id === l.propertyId);
                      const ten = state.tenants.find((t) => t.id === l.tenantId);
                      const deleting = isBusy(`lease.delete:${l.id}`);
                      const updating = isBusy(`lease.update:${l.id}`);
                      return (
                        <tr key={l.id} className={deleting ? 'mh-item-deleting' : updating ? 'mh-item-busy' : undefined}>
                          <td style={{ fontWeight: 600 }}>{prop?.name ?? l.propertyId}</td>
                          <td>{ten?.fullName ?? l.tenantId}</td>
                          <td>
                            <select
                              className="control-select"
                              disabled={deleting || updating}
                              value={l.status}
                              onChange={(e) => updateLease(l.id, { status: e.target.value as LeaseStatus })}
                            >
                              <option value="active">active</option>
                              <option value="pending_signature">pending_signature</option>
                              <option value="ended">ended</option>
                            </select>
                          </td>
                          <td>
                            <button
                              type="button"
                              className={`badge ${l.depositPaid ? 'badge-success' : 'badge-warning'}`}
                              style={{ border: 'none', cursor: 'pointer' }}
                              disabled={deleting || updating}
                              onClick={() => updateLease(l.id, { depositPaid: !l.depositPaid })}
                            >
                              {l.depositPaid ? 'PAID' : 'UNPAID'}
                            </button>
                          </td>
                          <td className="text-right num">{l.baseRentMad + l.syndicMad}</td>
                          <td className="text-right">
                            <button
                              type="button"
                              className="btn btn-danger-soft btn-sm"
                              disabled={deleting}
                              onClick={() => void deleteLease(l.id)}
                            >
                              {deleting ? <Loader2 size={12} className="spin" /> : <Trash2 size={12} />}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {entityTab === 'payments' && (
            <>
              <form
                className="admin-inline-create"
                onSubmit={(e) => {
                  e.preventDefault();
                  addPayment({
                    leaseId: state.leases[0]?.id ?? 'manual',
                    propertyId: newPayPropId,
                    tenantId: newPayTenantId,
                    month: state.selectedMonth,
                    expectedBaseMad: Number(newPayAmount) || 0,
                    expectedSyndicMad: 0,
                    paidAmountMad: newPayStatus === 'paid' ? Number(newPayAmount) || 0 : 0,
                    status: newPayStatus,
                    paymentMethod: 'bank_transfer' as PaymentMethod,
                    paidDate: newPayStatus === 'paid' ? new Date().toISOString().slice(0, 10) : undefined,
                  });
                }}
              >
                <select className="select" value={newPayPropId} onChange={(e) => setNewPayPropId(e.target.value)}>
                  {state.properties.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
                <select className="select" value={newPayTenantId} onChange={(e) => setNewPayTenantId(e.target.value)}>
                  {state.tenants.map((t) => (
                    <option key={t.id} value={t.id}>{t.fullName}</option>
                  ))}
                </select>
                <input className="input" type="number" value={newPayAmount} onChange={(e) => setNewPayAmount(Number(e.target.value))} />
                <select className="select" value={newPayStatus} onChange={(e) => setNewPayStatus(e.target.value as PaymentStatus)}>
                  <option value="paid">paid</option>
                  <option value="pending">pending</option>
                  <option value="partial">partial</option>
                  <option value="overdue">overdue</option>
                </select>
                <button type="submit" className="btn btn-primary">
                  <Plus size={14} />
                  <span>{fr ? 'Ajouter' : 'Add'}</span>
                </button>
              </form>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Mois</th>
                      <th>{fr ? 'Bien' : 'Property'}</th>
                      <th>Statut</th>
                      <th className="text-right">Encaissé / Attendu</th>
                      <th className="text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.payments
                      .filter((p) => p.month === state.selectedMonth)
                      .map((p) => {
                        const prop = state.properties.find((x) => x.id === p.propertyId);
                        const expected = p.expectedBaseMad + p.expectedSyndicMad;
                        const deleting = isBusy(`payment.delete:${p.id}`);
                        const updating = isBusy(`payment.update:${p.id}`);
                        return (
                          <tr key={p.id} className={deleting ? 'mh-item-deleting' : updating ? 'mh-item-busy' : undefined}>
                            <td className="mono">{p.month}</td>
                            <td style={{ fontWeight: 600 }}>{prop?.name ?? p.propertyId}</td>
                            <td>
                              <select
                                className="control-select"
                                disabled={deleting || updating}
                                value={p.status}
                                onChange={(e) => {
                                  const next = e.target.value as PaymentStatus;
                                  updatePayment(p.id, {
                                    status: next,
                                    paidAmountMad: next === 'paid' ? expected : next === 'overdue' || next === 'pending' ? 0 : p.paidAmountMad,
                                  });
                                }}
                              >
                                <option value="paid">paid</option>
                                <option value="partial">partial</option>
                                <option value="pending">pending</option>
                                <option value="overdue">overdue</option>
                              </select>
                            </td>
                            <td className="text-right num">
                              {p.paidAmountMad} / {expected} MAD
                            </td>
                            <td className="text-right">
                              <button
                                type="button"
                                className="btn btn-danger-soft btn-sm"
                                disabled={deleting}
                                onClick={() => void deletePayment(p.id)}
                              >
                                {deleting ? <Loader2 size={12} className="spin" /> : <Trash2 size={12} />}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {entityTab === 'expenses' && (
            <>
              <form
                className="admin-inline-create"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!newExpTitle.trim()) return;
                  addExpense({
                    propertyId: newExpPropId,
                    category: newExpCategory,
                    title: newExpTitle.trim(),
                    amountMad: Number(newExpAmount) || 0,
                    date: `${state.selectedMonth}-15`,
                    month: state.selectedMonth,
                    vendor: 'Admin entry',
                  });
                  setNewExpTitle('');
                }}
              >
                <select className="select" value={newExpPropId} onChange={(e) => setNewExpPropId(e.target.value)}>
                  {state.properties.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
                <input className="input" placeholder="Libellé..." value={newExpTitle} onChange={(e) => setNewExpTitle(e.target.value)} />
                <select className="select" value={newExpCategory} onChange={(e) => setNewExpCategory(e.target.value as ExpenseCategory)}>
                  <option value="syndic">syndic</option>
                  <option value="insurance">insurance</option>
                  <option value="tax">tax</option>
                  <option value="utilities">utilities</option>
                  <option value="management">management</option>
                  <option value="maintenance">maintenance</option>
                  <option value="other">other</option>
                </select>
                <input className="input" type="number" value={newExpAmount} onChange={(e) => setNewExpAmount(Number(e.target.value))} />
                <button type="submit" className="btn btn-primary">
                  <Plus size={14} />
                  <span>Add</span>
                </button>
              </form>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>{fr ? 'Titre' : 'Title'}</th>
                      <th>Cat</th>
                      <th className="text-right">MAD</th>
                      <th className="text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.expenses.map((e) => {
                      const deleting = isBusy(`expense.delete:${e.id}`);
                      return (
                        <tr key={e.id} className={deleting ? 'mh-item-deleting' : undefined}>
                          <td className="mono">{e.date}</td>
                          <td style={{ fontWeight: 600 }}>{e.title}</td>
                          <td><span className="badge badge-neutral">{e.category}</span></td>
                          <td className="text-right num">-{e.amountMad}</td>
                          <td className="text-right">
                            <button
                              type="button"
                              className="btn btn-danger-soft btn-sm"
                              disabled={deleting}
                              onClick={() => void deleteExpense(e.id)}
                            >
                              {deleting ? <Loader2 size={12} className="spin" /> : <Trash2 size={12} />}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {entityTab === 'maintenance' && (
            <>
              <form
                className="admin-inline-create"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!newMtTitle.trim()) return;
                  addMaintenanceTicket({
                    propertyId: newMtPropId,
                    title: newMtTitle.trim(),
                    description: 'Logged via Super Admin',
                    category: newMtCategory,
                    priority: newMtPriority,
                    status: 'open',
                    reportedDate: new Date().toISOString().slice(0, 10),
                    costMad: Number(newMtCost) || 0,
                  });
                  setNewMtTitle('');
                }}
              >
                <select className="select" value={newMtPropId} onChange={(e) => setNewMtPropId(e.target.value)}>
                  {state.properties.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
                <input className="input" placeholder="Issue title..." value={newMtTitle} onChange={(e) => setNewMtTitle(e.target.value)} />
                <select className="select" value={newMtCategory} onChange={(e) => setNewMtCategory(e.target.value as MaintenanceCategory)}>
                  <option value="plumbing">plumbing</option>
                  <option value="electrical">electrical</option>
                  <option value="hvac">hvac</option>
                  <option value="painting">painting</option>
                  <option value="general">general</option>
                </select>
                <select className="select" value={newMtPriority} onChange={(e) => setNewMtPriority(e.target.value as MaintenancePriority)}>
                  <option value="urgent">urgent</option>
                  <option value="high">high</option>
                  <option value="medium">medium</option>
                  <option value="low">low</option>
                </select>
                <input className="input" type="number" value={newMtCost} onChange={(e) => setNewMtCost(Number(e.target.value))} />
                <button type="submit" className="btn btn-primary">
                  <Plus size={14} />
                  <span>Add</span>
                </button>
              </form>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Ticket</th>
                      <th>Priority</th>
                      <th>Status</th>
                      <th className="text-right">Cost MAD</th>
                      <th className="text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.maintenance.map((m) => {
                      const deleting = isBusy(`maintenance.delete:${m.id}`);
                      const updating = isBusy(`maintenance.update:${m.id}`);
                      return (
                        <tr key={m.id} className={deleting ? 'mh-item-deleting' : updating ? 'mh-item-busy' : undefined}>
                          <td style={{ fontWeight: 600 }}>{m.title}</td>
                          <td><span className="badge badge-warning">{m.priority}</span></td>
                          <td>
                            <select
                              className="control-select"
                              disabled={deleting || updating}
                              value={m.status}
                              onChange={(e) =>
                                updateMaintenanceTicket(m.id, { status: e.target.value as MaintenanceStatus })
                              }
                            >
                              <option value="open">open</option>
                              <option value="in_progress">in_progress</option>
                              <option value="resolved">resolved</option>
                            </select>
                          </td>
                          <td className="text-right num">{m.costMad}</td>
                          <td className="text-right">
                            <button
                              type="button"
                              className="btn btn-danger-soft btn-sm"
                              disabled={deleting}
                              onClick={() => void deleteMaintenanceTicket(m.id)}
                            >
                              {deleting ? <Loader2 size={12} className="spin" /> : <Trash2 size={12} />}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {entityTab === 'invites' && (
            <>
              <form
                className="admin-inline-create"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!newInvName.trim()) return;
                  const prop = state.properties.find((p) => p.id === newInvPropId) ?? state.properties[0];
                  if (!prop) return;
                  createOnboardingInvite({
                    propertyId: prop.id,
                    tenantName: newInvName.trim(),
                    tenantPhone: newInvPhone.trim(),
                    tenantEmail: '',
                    leaseType: 'residential',
                    baseRentMad: prop.baseRentMad,
                    syndicMad: prop.syndicMad,
                    depositMad: prop.depositMad,
                    startDate: '2027-01-01',
                    durationMonths: 12,
                  });
                  setNewInvName('');
                }}
              >
                <select className="select" value={newInvPropId} onChange={(e) => setNewInvPropId(e.target.value)}>
                  {state.properties.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
                <input className="input" placeholder="Candidate name..." value={newInvName} onChange={(e) => setNewInvName(e.target.value)} />
                <input className="input" placeholder="+212 6 ..." value={newInvPhone} onChange={(e) => setNewInvPhone(e.target.value)} />
                <button type="submit" className="btn btn-primary">
                  <Plus size={14} />
                  <span>Generate</span>
                </button>
              </form>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Token</th>
                      <th>Candidate</th>
                      <th>Status</th>
                      <th className="text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.onboardingInvites.map((inv) => {
                      const deleting = isBusy(`invite.delete:${inv.token}`);
                      const updating = isBusy(`invite.update:${inv.token}`);
                      return (
                        <tr key={inv.token} className={deleting ? 'mh-item-deleting' : updating ? 'mh-item-busy' : undefined}>
                          <td className="mono">{inv.token}</td>
                          <td style={{ fontWeight: 600 }}>{inv.tenantName}</td>
                          <td>
                            <button
                              type="button"
                              className={`badge ${inv.status === 'completed' ? 'badge-success' : 'badge-warning'}`}
                              style={{ border: 'none', cursor: 'pointer' }}
                              disabled={deleting || updating}
                              onClick={() =>
                                updateOnboardingInvite(inv.token, {
                                  status: inv.status === 'completed' ? 'pending' : 'completed',
                                })
                              }
                            >
                              {inv.status}
                            </button>
                          </td>
                          <td className="text-right">
                            <button
                              type="button"
                              className="btn btn-danger-soft btn-sm"
                              disabled={deleting}
                              onClick={() => void deleteOnboardingInvite(inv.token)}
                            >
                              {deleting ? <Loader2 size={12} className="spin" /> : <Trash2 size={12} />}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* 3. POSTGRES USERS & SECURITY */}
      {tab === 'users' && (
        <AdminUsersPanel language={state.language} currentUser={authUser} />
      )}

      {/* 4. SYSTEM SETTINGS, FX, MONTHS, GOOGLE OAUTH, BACKUP */}
      {tab === 'settings' && (
        <div className="admin-two-col">
          <div className="card card-pad">
            <h3 className="card-title" style={{ marginBottom: 12 }}>
              {fr ? 'Profil Bailleur (Quittances & Baux)' : 'Landlord Profile (Receipts & Leases)'}
            </h3>
            <div className="form-grid">
              <div className="form-field">
                <label>Name</label>
                <input
                  className="input"
                  value={landlordDraft.name}
                  onChange={(e) => setLandlordDraft({ ...landlordDraft, name: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label>Company</label>
                <input
                  className="input"
                  value={landlordDraft.company}
                  onChange={(e) => setLandlordDraft({ ...landlordDraft, company: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label>City</label>
                <input
                  className="input"
                  value={landlordDraft.city}
                  onChange={(e) => setLandlordDraft({ ...landlordDraft, city: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label>Phone</label>
                <input
                  className="input"
                  value={landlordDraft.phone}
                  onChange={(e) => setLandlordDraft({ ...landlordDraft, phone: e.target.value })}
                />
              </div>
              <div className="form-field full">
                <label>Address</label>
                <input
                  className="input"
                  value={landlordDraft.address}
                  onChange={(e) => setLandlordDraft({ ...landlordDraft, address: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label>{fr ? 'Nom légal (Auto-Entrepreneur)' : 'Legal Name (Auto-Entrepreneur)'}</label>
                <input
                  className="input"
                  value={landlordDraft.legalName || ''}
                  onChange={(e) => setLandlordDraft({ ...landlordDraft, legalName: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label>{fr ? 'N° Auto-Entrepreneur (Demande)' : 'Auto-Entrepreneur No.'}</label>
                <input
                  className="input mono"
                  value={landlordDraft.aeNumber || ''}
                  onChange={(e) => setLandlordDraft({ ...landlordDraft, aeNumber: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label>ICE</label>
                <input
                  className="input mono"
                  value={landlordDraft.ice}
                  onChange={(e) => setLandlordDraft({ ...landlordDraft, ice: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label>{fr ? 'Identifiant Fiscal (IF)' : 'Tax ID (IF)'}</label>
                <input
                  className="input mono"
                  value={landlordDraft.taxId || ''}
                  onChange={(e) => setLandlordDraft({ ...landlordDraft, taxId: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label>{fr ? 'Taxe Professionnelle (TP)' : 'Business Tax (TP)'}</label>
                <input
                  className="input mono"
                  value={landlordDraft.businessTax || ''}
                  onChange={(e) => setLandlordDraft({ ...landlordDraft, businessTax: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label>Email</label>
                <input
                  className="input"
                  value={landlordDraft.email}
                  onChange={(e) => setLandlordDraft({ ...landlordDraft, email: e.target.value })}
                />
              </div>
              <div className="form-field full">
                <label>RIB</label>
                <input
                  className="input mono"
                  value={landlordDraft.rib}
                  onChange={(e) => setLandlordDraft({ ...landlordDraft, rib: e.target.value })}
                />
              </div>
              <div className="form-field full">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    updateLandlord(landlordDraft);
                  }}
                >
                  <Save size={14} />
                  <span>{fr ? 'Enregistrer profil' : 'Save Profile'}</span>
                </button>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            {/* Exchange Rates */}
            <div className="card card-pad">
              <h3 className="card-title" style={{ marginBottom: 12 }}>
                {fr ? 'Taux de change (MAD)' : 'Custom Exchange Rates'}
              </h3>
              <div className="form-grid" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
                <div className="form-field">
                  <label>1 EUR = ? MAD</label>
                  <input
                    className="input num"
                    type="number"
                    step="0.01"
                    value={fxDraft.madPerEur}
                    onChange={(e) => setFxDraft({ ...fxDraft, madPerEur: Number(e.target.value) })}
                  />
                </div>
                <div className="form-field">
                  <label>1 USD = ? MAD</label>
                  <input
                    className="input num"
                    type="number"
                    step="0.01"
                    value={fxDraft.madPerUsd}
                    onChange={(e) => setFxDraft({ ...fxDraft, madPerUsd: Number(e.target.value) })}
                  />
                </div>
                <div className="form-field">
                  <label>1 GBP = ? MAD</label>
                  <input
                    className="input num"
                    type="number"
                    step="0.01"
                    value={fxDraft.madPerGbp}
                    onChange={(e) => setFxDraft({ ...fxDraft, madPerGbp: Number(e.target.value) })}
                  />
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    const next: Record<Currency, number> = {
                      MAD: 1,
                      EUR: fxDraft.madPerEur > 0 ? 1 / fxDraft.madPerEur : DEFAULT_MAD_TO_CURRENCY.EUR,
                      USD: fxDraft.madPerUsd > 0 ? 1 / fxDraft.madPerUsd : DEFAULT_MAD_TO_CURRENCY.USD,
                      GBP: fxDraft.madPerGbp > 0 ? 1 / fxDraft.madPerGbp : DEFAULT_MAD_TO_CURRENCY.GBP,
                    };
                    updateExchangeRates(next);
                  }}
                >
                  Save FX
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    resetExchangeRates();
                    setFxDraft({
                      madPerEur: 10.85,
                      madPerUsd: 10.0,
                      madPerGbp: 12.75,
                    });
                  }}
                >
                  Reset
                </button>
              </div>
            </div>

            {/* Billing Months Manager */}
            <div className="card card-pad">
              <h3 className="card-title" style={{ marginBottom: 10 }}>
                {fr ? 'Mois de facturation' : 'Billing Months Manager'}
              </h3>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
                {availableMonths.map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={`badge ${m === state.selectedMonth ? 'badge-danger' : 'badge-neutral'}`}
                    style={{ border: 'none', cursor: 'pointer' }}
                    onClick={() => setSelectedMonth(m)}
                  >
                    {m}
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  type="month"
                  className="input"
                  value={newMonthInput}
                  onChange={(e) => setNewMonthInput(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    addCustomMonth(newMonthInput);
                  }}
                >
                  Add Month
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    generateMonthPayments(newMonthInput);
                  }}
                >
                  + Ledger
                </button>
              </div>
            </div>

            {/* Google OAuth Status & Redirect URI */}
            <div className="card card-pad">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <h3 className="card-title">Google Sign-In Status</h3>
                <span className={`badge ${authConfig?.googleEnabled ? 'badge-success' : 'badge-warning'}`}>
                  {authConfig?.googleEnabled ? 'ENABLED' : 'SETUP NEEDED'}
                </span>
              </div>
              <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', margin: '0 0 8px' }}>
                Authorized Redirect URI:
              </p>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <code className="admin-uri-chip">{googleRedirectUri}</code>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => void copyRedirectUri()}>
                  {copiedUri ? <Check size={13} /> : <Copy size={13} />}
                </button>
              </div>
            </div>

            {/* Backup & Restore */}
            <div className="card card-pad">
              <h3 className="card-title" style={{ marginBottom: 10 }}>
                {fr ? 'Sauvegarde JSON (Export)' : 'JSON Backup (Export)'}
              </h3>
              <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', margin: '0 0 10px' }}>
                {fr
                  ? 'Exportez vos données PostgreSQL au format JSON. L’écrasement direct par import est désactivé pour préserver l’intégrité.'
                  : 'Export your PostgreSQL portfolio snapshot as JSON. Direct overwrite import is disabled to protect DB integrity.'}
              </p>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-secondary" onClick={handleExportJson}>
                  <Download size={14} />
                  <span>Export JSON</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 5. LOCAL AUDIT LOG */}
      {tab === 'audit' && (
        <div className="card">
          <div className="card-pad" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <input
              type="text"
              className="input"
              style={{ maxWidth: 320 }}
              placeholder={fr ? 'Filtrer les actions...' : 'Filter audit entries...'}
              value={auditSearch}
              onChange={(e) => setAuditSearch(e.target.value)}
            />
            <span className="badge badge-success">
              {fr ? 'Journal immuable PostgreSQL' : 'Immutable PostgreSQL Audit'}
            </span>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Action</th>
                  <th>Entity</th>
                  <th>Summary</th>
                </tr>
              </thead>
              <tbody>
                {filteredAudit.length === 0 ? (
                  <tr>
                    <td colSpan={4} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                      {fr ? 'Aucune entrée.' : 'No entries.'}
                    </td>
                  </tr>
                ) : (
                  filteredAudit.map((entry) => (
                    <tr key={entry.id}>
                      <td className="mono" style={{ fontSize: 11.5, whiteSpace: 'nowrap' }}>
                        {new Date(entry.timestamp).toLocaleString()}
                      </td>
                      <td>
                        <span className="badge badge-neutral mono">{entry.action}</span>
                      </td>
                      <td className="mono" style={{ fontSize: 12 }}>{entry.entity}</td>
                      <td>{entry.summary}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 6. RAW JSON INSPECTOR (READ-ONLY) */}
      {tab === 'raw' && (
        <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div>
              <h3 className="card-title">
                {fr ? 'Inspecteur JSON (Lecture seule)' : 'AppState JSON Inspector (Read-Only)'}
              </h3>
              <p className="card-subtitle">
                {fr
                  ? 'Écriture directe désactivée pour protéger l’intégrité PostgreSQL. Utilisez les formulaires ou l’export JSON.'
                  : 'Direct overwrite is disabled to preserve PostgreSQL integrity. Use validated entity forms or Export JSON.'}
              </p>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setRawJson(JSON.stringify(state, null, 2))}
              >
                {fr ? 'Actualiser' : 'Refresh'}
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={handleApplyRawJson}
                title={fr ? 'Lecture seule PostgreSQL' : 'Read-only PostgreSQL'}
              >
                <Save size={14} />
                <span>{fr ? 'Lecture seule' : 'Read-Only'}</span>
              </button>
            </div>
          </div>
          <textarea
            className="admin-json-editor mono"
            spellCheck={false}
            readOnly
            value={rawJson}
          />
        </div>
      )}
    </div>
  );
};
