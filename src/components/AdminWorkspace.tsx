import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, ExternalLink, RefreshCw, ShieldCheck, Sparkles } from 'lucide-react';
import type {
  AuthConfig,
  AuthUser,
  ClientContract,
  ClientMessage,
  ClientReservation,
  ClientTicket,
  ContractDraftInput,
  ExperienceBooking,
  MarrakechExperience,
  MarrakechRestaurant,
  NavTab,
} from '../types';
import { AppProvider, useApp } from '../context/AppContext';
import { Layout } from './Layout';
import { AdminOverviewHub } from './AdminOverviewHub';
import { PropertiesPage } from './PropertiesPage';
import { FinancialsPage } from './FinancialsPage';
import { PersonalWalletPage } from './PersonalWalletPage';
import { PocketsPage } from './PocketsPage';
import { CaissePage } from './CaissePage';
import { CalendarHeatmapPage } from './CalendarHeatmapPage';
import { BillDueReminderModal } from './BillDueReminderModal';
import { CheckoutReminderModal } from './CheckoutReminderModal';
import { MaintenancePage } from './MaintenancePage';
import { AssistantPage } from './AssistantPage';
import { AdminPage } from './AdminPage';
import { AdminClientHubPanel } from './AdminClientHubPanel';
import { AdminMarrakechPanel } from './AdminMarrakechPanel';
import { AdminContractsPanel } from './AdminContractsPanel';
import { AdminReservationsPage } from './AdminReservationsPage';
import { AdminGuestsPage, type GuestClientRef } from './AdminGuestsPage';
import { BrotherPropertyTab, type BrotherSubTab } from './BrotherPropertyTab';
import { CommandPalette } from './CommandPalette';
import { ContractPortal } from './ContractPortal';
import { BrandLoader } from './BrandLoader';
import { useToast } from './ToastSystem';
import { addDaysIso, isContractPast } from '../utils/contractMath';
import { tr } from '../utils/i18n';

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
  clients: GuestClientRef[];
  propertiesList: {
    id: string;
    name: string;
    type?: string;
    city: string;
    neighborhood: string;
    status: string;
    baseRentMad: number;
    depositMad: number;
    nightlyRateMad: number;
    isPublic: boolean;
    airbnbUrl?: string;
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

const ADMIN_TAB_STORAGE_KEY = 'mh_admin_tab';
const ADMIN_VALID_TABS: ReadonlySet<NavTab> = new Set<NavTab>([
  'overview',
  'properties',
  'calendar',
  'reservations',
  'experiences',
  'dining',
  'contracts',
  'clients',
  'tenants',
  'financials',
  'wallet',
  'pockets',
  'caisse',
  'maintenance',
  'brother',
  'assistant',
  'admin',
]);

function isValidAdminTab(val: string | null | undefined): val is NavTab {
  return Boolean(val && ADMIN_VALID_TABS.has(val as NavTab));
}

function getInitialAdminTab(fallback: NavTab): NavTab {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get('tab');
    if (isValidAdminTab(fromUrl)) return fromUrl;
  } catch {
    // ignore URL errors
  }
  if (fallback !== 'overview') return fallback;
  try {
    const saved = sessionStorage.getItem(ADMIN_TAB_STORAGE_KEY);
    if (isValidAdminTab(saved)) return saved;
  } catch {
    // ignore storage errors
  }
  return fallback;
}

function buildAdminRoute(tab: NavTab, preserveSub = false): string {
  if (tab === 'admin') return '/admin';
  const params = new URLSearchParams();
  if (tab !== 'overview') {
    params.set('tab', tab);
  }
  if (preserveSub && tab === 'financials') {
    try {
      const sub = new URLSearchParams(window.location.search).get('sub');
      if (sub) params.set('sub', sub);
    } catch {
      // ignore
    }
  }
  if (preserveSub && tab === 'wallet') {
    try {
      const wtab = new URLSearchParams(window.location.search).get('wtab');
      if (wtab) params.set('wtab', wtab);
    } catch {
      // ignore
    }
  }
  if (preserveSub && tab === 'brother') {
    try {
      const btab = new URLSearchParams(window.location.search).get('btab');
      if (btab) params.set('btab', btab);
    } catch {
      // ignore
    }
  }
  const qs = params.toString();
  return qs ? `/?${qs}` : '/';
}

const AdminWorkspaceInner: React.FC<AdminWorkspaceProps> = ({
  authUser,
  authConfig,
  initialTab,
  onRouteChange,
  onLogout,
}) => {
  const { state, dbLoading, dbError, refreshPortfolio, refreshPortfolioSilent } = useApp();
  const toast = useToast();
  const lang = state.language;
  const tx = (f: string, e: string, a: string) => tr(lang, f, e, a);
  const [activeTab, setActiveTab] = useState<NavTab>(() => getInitialAdminTab(initialTab));
  const [commandOpen, setCommandOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [subNavSeq, setSubNavSeq] = useState(0);
  const [previewContractToken, setPreviewContractToken] = useState<string | null>(null);
  const [maintenancePropertyId, setMaintenancePropertyId] = useState<string | null>(null);
  const [expSubTab, setExpSubTab] = useState<'exp_bookings' | 'experiences'>('experiences');
  const [contractsPreset, setContractsPreset] = useState<{
    filter: 'all' | 'kyc_review';
    seq: number;
    draft?: ContractDraftInput | null;
  }>({
    filter: 'all',
    seq: 0,
    draft: null,
  });
  const [brotherPreset, setBrotherPreset] = useState<{
    tab: BrotherSubTab;
    filter?: 'all' | 'kyc_review';
    seq: number;
  }>({
    tab: 'overview',
    seq: 0,
  });
  const [todayIso] = useState(() => new Date().toISOString().slice(0, 10));
  const tomorrowIso = useMemo(() => addDaysIso(todayIso, 1), [todayIso]);
  const [manualDueOpen, setManualDueOpen] = useState(false);
  const [hubLoaded, setHubLoaded] = useState(false);
  const [checkoutDismissed, setCheckoutDismissed] = useState(false);
  const [manualCheckoutOpen, setManualCheckoutOpen] = useState(false);

  const dueBills = useMemo(() => {
    return (state.moneyBills ?? [])
      .filter((b) => b.isActive && /^\d{4}-\d{2}-\d{2}$/.test(b.nextDueDate) && b.nextDueDate <= todayIso)
      .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate));
  }, [state.moneyBills, todayIso]);

  const showDueModal = manualDueOpen || (!dbLoading && dueBills.length > 0);

  const handleCloseDueModal = useCallback(() => {
    setManualDueOpen(false);
  }, []);

  // Shared live hospitality hub state from /api/admin/clients
  const [hub, setHub] = useState<HubState>(EMPTY_HUB);

  const tomorrowCheckouts = useMemo(() => {
    return hub.contracts
      .filter((c) => c.status === 'signed' && c.endDate === tomorrowIso)
      .sort((a, b) =>
        (a.propertyName || '').localeCompare(b.propertyName || '') ||
        (a.userName || '').localeCompare(b.userName || '')
      );
  }, [hub.contracts, tomorrowIso]);

  const showCheckoutModal =
    manualCheckoutOpen ||
    (hubLoaded && !showDueModal && !checkoutDismissed && tomorrowCheckouts.length > 0);

  const handleCloseCheckoutModal = useCallback(() => {
    setManualCheckoutOpen(false);
    setCheckoutDismissed(true);
  }, []);

  const notify = useCallback(
    (kind: 'ok' | 'err', text: string) => {
      toast.notify(kind, text);
    },
    [toast]
  );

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
    } finally {
      setHubLoaded(true);
    }
  }, []);

  useEffect(() => {
    void refreshHub();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshHub();
      }
    }, 25_000);
    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        void refreshHub();
      }
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [refreshHub]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        if (activeTab !== 'assistant') {
          setChatOpen((prev) => !prev);
        }
      } else if (e.key === 'Escape' && showCheckoutModal && !commandOpen && !showDueModal) {
        handleCloseCheckoutModal();
      } else if (e.key === 'Escape' && chatOpen && !commandOpen && !showDueModal) {
        setChatOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTab, chatOpen, commandOpen, showDueModal, showCheckoutModal, handleCloseCheckoutModal]);

  // Ensure URL reflects the restored tab on reload and follow browser Back/Forward
  useEffect(() => {
    try {
      sessionStorage.setItem(ADMIN_TAB_STORAGE_KEY, activeTab);
    } catch {
      // ignore storage errors
    }
    const target = buildAdminRoute(activeTab, true);
    const current = `${window.location.pathname.replace(/\/+$/, '') || '/'}${window.location.search}`;
    if (current !== target) {
      window.history.replaceState({}, '', target);
    }
  }, [activeTab]);

  useEffect(() => {
    const onPop = () => {
      const path = window.location.pathname.replace(/\/+$/, '') || '/';
      if (path === '/admin' || path.startsWith('/admin/')) {
        setActiveTab('admin');
        return;
      }
      const fromUrl = new URLSearchParams(window.location.search).get('tab');
      setActiveTab(isValidAdminTab(fromUrl) ? fromUrl : 'overview');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigateToContracts = (
    filter: 'all' | 'kyc_review',
    draft: ContractDraftInput | null = null
  ) => {
    setContractsPreset((prev) => ({ filter, seq: prev.seq + 1, draft }));
    try {
      sessionStorage.setItem(ADMIN_TAB_STORAGE_KEY, 'contracts');
      sessionStorage.removeItem('mh_fin_subtab');
      sessionStorage.removeItem('mh_wallet_subtab');
      sessionStorage.removeItem('mh_brother_subtab');
    } catch {
      // ignore storage errors
    }
    setActiveTab('contracts');
    onRouteChange(buildAdminRoute('contracts'));
  };

  const handleSelectTab = (tab: NavTab) => {
    if (tab === 'assistant' && activeTab !== 'assistant') {
      setChatOpen(true);
      return;
    }
    if (tab === 'contracts' && activeTab !== 'contracts') {
      setContractsPreset((prev) => ({ filter: 'all', seq: prev.seq + 1, draft: null }));
    }
    if (tab === 'brother' && activeTab !== 'brother') {
      setBrotherPreset({ tab: 'overview', seq: 0 });
    }
    try {
      sessionStorage.setItem(ADMIN_TAB_STORAGE_KEY, tab);
      if (tab !== 'financials') {
        sessionStorage.removeItem('mh_fin_subtab');
      }
      if (tab !== 'wallet') {
        sessionStorage.removeItem('mh_wallet_subtab');
      }
      if (tab !== 'brother') {
        sessionStorage.removeItem('mh_brother_subtab');
      }
    } catch {
      // ignore storage errors
    }
    setActiveTab(tab);
    onRouteChange(buildAdminRoute(tab, tab === 'financials' || tab === 'wallet' || tab === 'brother'));
  };

  const navigateWithSub = (tab: NavTab, subTab?: string) => {
    if (tab === 'contracts') {
      navigateToContracts(subTab === 'kyc_review' ? 'kyc_review' : 'all', null);
      return;
    }
    if (tab === 'brother' && subTab) {
      const targetSub = subTab === 'kyc_review' ? 'contracts' : (subTab as BrotherSubTab);
      try {
        sessionStorage.setItem('mh_brother_subtab', targetSub);
        sessionStorage.setItem(ADMIN_TAB_STORAGE_KEY, 'brother');
        const url = new URL(window.location.href);
        url.searchParams.set('tab', 'brother');
        url.searchParams.set('btab', targetSub);
        window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
      } catch {
        // ignore
      }
      setBrotherPreset((prev) => ({
        tab: targetSub,
        filter: subTab === 'kyc_review' ? 'kyc_review' : 'all',
        seq: prev.seq + 1,
      }));
      setActiveTab('brother');
      onRouteChange(`/?tab=brother&btab=${encodeURIComponent(targetSub)}`);
      return;
    }
    if (tab === 'financials' && subTab) {
      try {
        sessionStorage.setItem('mh_fin_subtab', subTab);
        sessionStorage.setItem(ADMIN_TAB_STORAGE_KEY, 'financials');
        const url = new URL(window.location.href);
        url.searchParams.set('tab', 'financials');
        url.searchParams.set('sub', subTab);
        window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
      } catch {
        // ignore
      }
      setSubNavSeq((n) => n + 1);
      setActiveTab('financials');
      onRouteChange(`/?tab=financials&sub=${encodeURIComponent(subTab)}`);
      return;
    }
    if (tab === 'wallet' && subTab) {
      try {
        sessionStorage.setItem('mh_wallet_subtab', subTab);
        sessionStorage.setItem(ADMIN_TAB_STORAGE_KEY, 'wallet');
        const url = new URL(window.location.href);
        url.searchParams.set('tab', 'wallet');
        url.searchParams.set('wtab', subTab);
        window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
      } catch {
        // ignore
      }
      setSubNavSeq((n) => n + 1);
      setActiveTab('wallet');
      onRouteChange(`/?tab=wallet&wtab=${encodeURIComponent(subTab)}`);
      return;
    }
    handleSelectTab(tab);
  };

  const openFullAssistantPage = () => {
    setChatOpen(false);
    try {
      sessionStorage.setItem(ADMIN_TAB_STORAGE_KEY, 'assistant');
    } catch {
      // ignore
    }
    setActiveTab('assistant');
    onRouteChange('/?tab=assistant');
  };

  const openKycReview = () => {
    navigateToContracts('kyc_review', null);
  };

  const openBrotherKycReview = () => {
    navigateWithSub('brother', 'kyc_review');
  };

  const statusLabel = (s: string) => {
    switch (s) {
      case 'confirmed':
        return tx('confirmée', 'confirmed', 'مؤكد');
      case 'cancelled':
        return tx('annulée', 'cancelled', 'ملغى');
      case 'pending':
        return tx('en attente', 'pending', 'قيد الانتظار');
      default:
        return s;
    }
  };

  const updateReservationStatus = async (id: string, status: ClientReservation['status']) => {
    const isCancel = status === 'cancelled';
    const tid = toast.loading(
      isCancel
        ? tx('Annulation de la réservation...', 'Cancelling reservation...', 'جارٍ إلغاء الحجز...')
        : tx('Confirmation de la réservation...', 'Confirming reservation...', 'جارٍ تأكيد الحجز...'),
      { variant: isCancel ? 'delete' : 'update' }
    );
    try {
      const res = await fetch('/api/admin/clients', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ kind: 'reservation', id, status }),
      });
      if (!res.ok) throw new Error('failed');
      setHub((prev) => ({
        ...prev,
        reservations: prev.reservations.map((r) => (r.id === id ? { ...r, status } : r)),
      }));
      toast.update(
        tid,
        'ok',
        tx(`Réservation → ${statusLabel(status)}`, `Reservation → ${statusLabel(status)}`, `الحجز ← ${statusLabel(status)}`),
        { variant: isCancel ? 'delete' : 'update' }
      );
    } catch {
      toast.update(
        tid,
        'err',
        tx('Échec de mise à jour de la réservation.', 'Failed to update reservation.', 'فشل تحديث الحجز.')
      );
    }
  };

  const updateExpBookingStatus = async (id: string, status: ExperienceBooking['status']) => {
    const isCancel = status === 'cancelled';
    const tid = toast.loading(
      isCancel
        ? tx('Annulation de l’excursion...', 'Cancelling booking...', 'جارٍ إلغاء حجز الجولة...')
        : tx('Mise à jour de la réservation...', 'Updating booking...', 'جارٍ تحديث الحجز...'),
      { variant: isCancel ? 'delete' : 'update' }
    );
    try {
      const res = await fetch('/api/admin/clients', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ kind: 'experience_booking', id, status }),
      });
      if (!res.ok) throw new Error('failed');
      setHub((prev) => ({
        ...prev,
        experienceBookings: prev.experienceBookings.map((b) => (b.id === id ? { ...b, status } : b)),
      }));
      toast.update(
        tid,
        'ok',
        tx(`Excursion → ${statusLabel(status)}`, `Tour booking → ${statusLabel(status)}`, `حجز الجولة ← ${statusLabel(status)}`),
        { variant: isCancel ? 'delete' : 'update' }
      );
    } catch {
      toast.update(tid, 'err', tx('Échec de mise à jour.', 'Failed to update booking.', 'فشل تحديث الحجز.'));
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

  const managedProps = state.properties.filter((p) => p.isManagedForOther);
  const managedPropIds = new Set(managedProps.map((p) => p.id));
  const ownProps = state.properties.filter((p) => !p.isManagedForOther);
  const brotherOwnerLabel =
    managedProps[0]?.ownerLabel?.trim() || tx('Mon frère', 'My brother', 'أخي');

  const ownContracts = hub.contracts.filter((c) => !managedPropIds.has(c.propertyId || ''));
  const brotherContracts = hub.contracts.filter((c) => managedPropIds.has(c.propertyId || ''));
  const ownReservations = hub.reservations.filter((r) => !managedPropIds.has(r.propertyId || ''));
  const brotherReservations = hub.reservations.filter((r) => managedPropIds.has(r.propertyId || ''));
  const ownPropertiesList = hub.propertiesList.filter((p) => !managedPropIds.has(p.id));
  const brotherPropertiesList = hub.propertiesList.filter((p) => managedPropIds.has(p.id));

  const ownPaymentsBadge = state.payments.filter(
    (p) =>
      !managedPropIds.has(p.propertyId) &&
      p.month === state.selectedMonth &&
      (p.status === 'overdue' || p.status === 'partial')
  ).length;
  const ownMaintenanceBadge = state.maintenance.filter(
    (m) => !managedPropIds.has(m.propertyId) && m.status !== 'resolved'
  ).length;

  const stayedGuestsCount = (() => {
    const keys = new Set<string>();
    for (const c of ownContracts) {
      if (c.status !== 'signed') continue;
      const k = (c.userEmail || c.userPhone || c.userName || c.id).trim().toLowerCase();
      if (k) keys.add(k);
    }
    return keys.size;
  })();

  const ownKycReviewContracts = ownContracts.filter(
    (c) => c.kycStatus === 'review' && (c.status === 'sent' || c.status === 'viewed')
  );
  const brotherKycReviewContracts = brotherContracts.filter(
    (c) => c.kycStatus === 'review' && (c.status === 'sent' || c.status === 'viewed')
  );
  const brotherActiveStaysCount = brotherContracts.filter(
    (c) => c.status === 'signed' && !isContractPast(c, todayIso)
  ).length;

  const activeKycContracts =
    activeTab === 'brother' ? brotherKycReviewContracts : ownKycReviewContracts;
  const fallbackBrotherKyc =
    activeTab !== 'brother' && ownKycReviewContracts.length === 0 && brotherKycReviewContracts.length > 0;
  const bannerKycContracts = fallbackBrotherKyc ? brotherKycReviewContracts : activeKycContracts;
  const bannerIsBrother = activeTab === 'brother' || fallbackBrotherKyc;

  const kycPreviewNames = bannerKycContracts
    .slice(0, 3)
    .map((c) => `${c.userName || tx('Client', 'Guest', 'ضيف')}${c.propertyName ? ` (${c.propertyName})` : ''}`)
    .join(' · ');

  return (
    <>
      <Layout
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        authUser={authUser}
        onLogout={onLogout}
        onOpenCommandPalette={() => setCommandOpen(true)}
        ownPropertiesCount={ownProps.length}
        ownPaymentsBadge={ownPaymentsBadge}
        ownMaintenanceBadge={ownMaintenanceBadge}
        reservationsBadge={ownContracts.filter((c) => c.status === 'signed' && !isContractPast(c, todayIso)).length}
        contractsBadge={ownContracts.filter((c) => (c.status === 'sent' || c.status === 'viewed') && !isContractPast(c, todayIso)).length}
        guestsBadge={stayedGuestsCount}
        kycReviewBadge={ownKycReviewContracts.length}
        onOpenKycReview={openKycReview}
        dueBillsBadge={dueBills.length}
        onOpenDueBills={() => setManualDueOpen(true)}
        tomorrowCheckoutsBadge={tomorrowCheckouts.length}
        onOpenTomorrowCheckouts={() => setManualCheckoutOpen(true)}
        brotherPropsCount={managedProps.length}
        brotherLabel={tx(`Appart. ${brotherOwnerLabel}`, `${brotherOwnerLabel}'s Apt`, `شقة ${brotherOwnerLabel}`)}
        brotherBadge={
          brotherKycReviewContracts.length > 0
            ? brotherKycReviewContracts.length
            : brotherActiveStaysCount > 0
              ? brotherActiveStaysCount
              : undefined
        }
        brotherKycUrgent={brotherKycReviewContracts.length > 0}
      >
        {bannerKycContracts.length > 0 && activeTab !== 'overview' && (
          <div className="mh-kyc-alert-strip" role="alert">
            <div className="mh-kyc-alert-strip-left">
              <span className="mh-kyc-alert-icon" aria-hidden="true">
                <ShieldCheck size={17} />
              </span>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 800, fontSize: 13.5 }}>
                  {bannerIsBrother
                    ? tx(
                        `${bannerKycContracts.length} document(s) KYC (${brotherOwnerLabel}) — validation requise`,
                        `${bannerKycContracts.length} KYC document(s) (${brotherOwnerLabel}) — review required`,
                        `تم استلام ${bannerKycContracts.length} وثيقة KYC (${brotherOwnerLabel}) — مراجعة مطلوبة`
                      )
                    : tx(
                        `${bannerKycContracts.length} document(s) KYC reçu(s) — validation requise`,
                        `${bannerKycContracts.length} KYC document(s) received — review required`,
                        `تم استلام ${bannerKycContracts.length} وثيقة KYC — مراجعة مطلوبة`
                      )}
                </div>
                <div style={{ fontSize: 12, opacity: 0.9, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {kycPreviewNames}
                  {bannerKycContracts.length > 3 ? ` +${bannerKycContracts.length - 3}` : ''}
                </div>
              </div>
            </div>
            <div className="mh-kyc-alert-actions">
              <a
                href="https://portal2.idanalyzer.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-secondary btn-sm"
                style={{ textDecoration: 'none' }}
              >
                <ExternalLink size={13} />
                <span>{tx('Ouvrir ID Analyzer', 'Open ID Analyzer', 'فتح ID Analyzer')}</span>
              </a>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={bannerIsBrother ? openBrotherKycReview : openKycReview}
              >
                <span>{tx('Vérifier maintenant', 'Review now', 'مراجعة الآن')}</span>
              </button>
            </div>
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
              <span>{tx('Recharger', 'Reload', 'إعادة التحميل')}</span>
            </button>
          </div>
        )}

        {dbLoading && state.properties.length === 0 ? (
          <BrandLoader
            mode="skeleton"
            label={tx(
              'Chargement de votre console hôte...',
              'Loading your Host Console...',
              'جارٍ تحميل لوحة المضيف...'
            )}
          />
        ) : (
          <>
            {activeTab === 'overview' && (
              <AdminOverviewHub
                language={state.language}
                reservations={ownReservations}
                expBookings={hub.experienceBookings}
                experiences={hub.experiences}
                restaurants={hub.restaurants}
                contracts={ownContracts}
                messages={hub.messages}
                propertyScope="own"
                onNavigate={handleSelectTab}
                onOpenKycReview={openKycReview}
                onUpdateReservation={updateReservationStatus}
                onUpdateExpBooking={updateExpBookingStatus}
              />
            )}

            {activeTab === 'properties' && (
              <PropertiesPage
                propertyScope="own"
                onStartOnboarding={() => {
                  handleSelectTab('contracts');
                }}
                onLogMaintenance={(propId) => {
                  setMaintenancePropertyId(propId);
                  handleSelectTab('maintenance');
                }}
              />
            )}

            {activeTab === 'calendar' && (
              <CalendarHeatmapPage
                contracts={ownContracts}
                reservations={ownReservations}
                propertyScope="own"
                onOpenContracts={() => navigateToContracts('all', null)}
                onCreateContractForRange={(draft) => navigateToContracts('all', draft)}
                onOpenProperties={() => handleSelectTab('properties')}
              />
            )}

            {activeTab === 'reservations' && (
              <AdminReservationsPage
                language={state.language}
                contracts={ownContracts}
                reservations={ownReservations}
                properties={ownPropertiesList}
                onReload={refreshHub}
                onUpdateReservation={updateReservationStatus}
                onOpenContracts={() => handleSelectTab('contracts')}
              />
            )}

            {activeTab === 'experiences' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div className="page-header" style={{ marginBottom: 0 }}>
                  <div>
                    <h1>{tx('Tours & Events · Marrakech', 'Tours & Events · Marrakech', 'الجولات والفعاليات · مراكش')}</h1>
                    <p>
                      {tx(
                        'Gérez votre catalogue type GetYourGuide et confirmez les réservations invités.',
                        'Manage your GetYourGuide-style catalog and guest tour bookings.',
                        'أدر قائمة الجولات والأنشطة وأكّد حجوزات الضيوف.'
                      )}
                    </p>
                  </div>
                  <div className="segmented">
                    <button type="button" className={expSubTab === 'experiences' ? 'active' : ''} onClick={() => setExpSubTab('experiences')}>
                      {tx('Catalogue', 'Catalog', 'الأنشطة')} ({hub.experiences.length})
                    </button>
                    <button type="button" className={expSubTab === 'exp_bookings' ? 'active' : ''} onClick={() => setExpSubTab('exp_bookings')}>
                      {tx('Réservations', 'Bookings', 'الحجوزات')} ({hub.experienceBookings.length})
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
                    <h1>{tx('Restaurants & Pins Google Maps', 'Restaurants & Map Pins', 'المطاعم ومواقع Google Maps')}</h1>
                    <p>
                      {tx(
                        'Ajoutez vos meilleures adresses et partagez leur localisation exacte en 1 clic avec un client.',
                        'Curate your Marrakech spots and send exact Google Maps pins straight to any guest.',
                        'أضف أفضل العناوين في مراكش وشارك موقعها الدقيق مع الضيوف بنقرة واحدة.'
                      )}
                    </p>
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
                key={contractsPreset.seq}
                initialFilter={contractsPreset.filter}
                initialDraft={contractsPreset.draft ?? null}
                language={state.language}
                contracts={ownContracts}
                clients={hub.clients}
                properties={ownPropertiesList.map((p) => {
                  const full = state.properties.find((sp) => sp.id === p.id);
                  return {
                    ...p,
                    address: full?.address,
                    googleMapsUrl: full?.googleMapsUrl,
                  };
                })}
                onReload={refreshHub}
                onRefreshWallet={() => void refreshPortfolioSilent()}
                onNotify={notify}
                onPreviewContract={(tok) => setPreviewContractToken(tok)}
              />
            )}

            {activeTab === 'tenants' && (
              <AdminGuestsPage
                language={state.language}
                currency={state.currency}
                contracts={ownContracts}
                reservations={ownReservations}
                clients={hub.clients}
                properties={ownPropertiesList}
                onOpenContracts={() => handleSelectTab('contracts')}
                onOpenReservations={() => handleSelectTab('reservations')}
              />
            )}

            {activeTab === 'clients' && <AdminClientHubPanel language={state.language} />}

            {activeTab === 'financials' && (
              <FinancialsPage
                key={subNavSeq}
                contracts={ownContracts}
                propertyScope="own"
                onOpenReservations={() => handleSelectTab('reservations')}
                onRefreshWallet={() => void refreshPortfolioSilent()}
                onPatchContract={(updated) =>
                  setHub((prev) => ({
                    ...prev,
                    contracts: prev.contracts.map((c) => (c.id === updated.id ? { ...c, ...updated } : c)),
                  }))
                }
                onNotify={notify}
              />
            )}

            {activeTab === 'wallet' && (
              <PersonalWalletPage
                key={subNavSeq}
                contracts={hub.contracts}
                onOpenFinancials={() => handleSelectTab('financials')}
                onOpenAssistant={() => setChatOpen(true)}
                onOpenPockets={() => handleSelectTab('pockets')}
              />
            )}

            {activeTab === 'pockets' && (
              <PocketsPage onOpenWallet={() => handleSelectTab('wallet')} />
            )}

            {activeTab === 'caisse' && <CaissePage />}

            {activeTab === 'maintenance' && (
              <MaintenancePage
                propertyScope="own"
                preselectedPropertyId={maintenancePropertyId}
                onClearPreselectedProperty={() => setMaintenancePropertyId(null)}
              />
            )}

            {activeTab === 'brother' && (
              <BrotherPropertyTab
                key={brotherPreset.seq}
                contracts={brotherContracts}
                reservations={brotherReservations}
                propertiesList={brotherPropertiesList}
                clients={hub.clients}
                subTabPreset={brotherPreset}
                onReload={refreshHub}
                onRefreshWallet={() => void refreshPortfolioSilent()}
                onPatchContract={(updated) =>
                  setHub((prev) => ({
                    ...prev,
                    contracts: prev.contracts.map((c) => (c.id === updated.id ? { ...c, ...updated } : c)),
                  }))
                }
                onUpdateReservation={updateReservationStatus}
                onPreviewContract={(tok) => setPreviewContractToken(tok)}
                onNotify={notify}
              />
            )}

            {activeTab === 'assistant' && (
              <AssistantPage
                mode="page"
                activeTab={activeTab}
                contracts={hub.contracts}
                onNavigate={navigateWithSub}
                onOpenContractDraft={(draft) => navigateToContracts('all', draft)}
                onRefreshHub={refreshHub}
                onPreviewContract={(tok) => setPreviewContractToken(tok)}
                onNotify={notify}
              />
            )}

            {activeTab === 'admin' && (
              <AdminPage
                authUser={authUser}
                authConfig={authConfig}
                onNavigate={handleSelectTab}
                onLogout={onLogout}
              />
            )}
          </>
        )}
      </Layout>

      {activeTab !== 'assistant' && chatOpen && (
        <AssistantPage
          mode="drawer"
          activeTab={activeTab}
          contracts={hub.contracts}
          onNavigate={navigateWithSub}
          onOpenContractDraft={(draft) => navigateToContracts('all', draft)}
          onRefreshHub={refreshHub}
          onPreviewContract={(tok) => {
            setChatOpen(false);
            setPreviewContractToken(tok);
          }}
          onNotify={notify}
          onClose={() => setChatOpen(false)}
          onExpandToPage={openFullAssistantPage}
        />
      )}

      {activeTab !== 'assistant' && !chatOpen && (
        <button
          type="button"
          className="mh-ai-fab"
          onClick={() => setChatOpen(true)}
          aria-label={tx(
            'Ouvrir MarrakechHost AI (Ctrl+J)',
            'Open MarrakechHost AI (Ctrl+J)',
            'فتح مساعد MarrakechHost الذكي (Ctrl+J)'
          )}
          title={tx('Assistant IA (Ctrl+J)', 'AI Assistant (Ctrl+J)', 'المساعد الذكي (Ctrl+J)')}
        >
          <Sparkles size={16} />
          <span>{tx('Assistant IA', 'Ask AI', 'اسأل المساعد')}</span>
        </button>
      )}

      <CommandPalette
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        onNavigate={handleSelectTab}
      />

      <BillDueReminderModal
        open={showDueModal}
        dueBills={dueBills}
        todayIso={todayIso}
        onCloseSnooze={handleCloseDueModal}
        onViewAllBills={() => {
          handleCloseDueModal();
          try {
            sessionStorage.setItem('mh_wallet_subtab', 'bills');
            const url = new URL(window.location.href);
            url.searchParams.set('tab', 'wallet');
            url.searchParams.set('wtab', 'bills');
            window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
          } catch {
            // ignore
          }
          handleSelectTab('wallet');
        }}
        onAddAccount={() => {
          handleCloseDueModal();
          try {
            sessionStorage.setItem('mh_wallet_subtab', 'accounts');
            const url = new URL(window.location.href);
            url.searchParams.set('tab', 'wallet');
            url.searchParams.set('wtab', 'accounts');
            window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
          } catch {
            // ignore
          }
          handleSelectTab('wallet');
        }}
      />

      <CheckoutReminderModal
        open={showCheckoutModal}
        checkouts={tomorrowCheckouts}
        allContracts={hub.contracts}
        tomorrowIso={tomorrowIso}
        managedPropIds={managedPropIds}
        ownerLabel={brotherOwnerLabel}
        onClose={handleCloseCheckoutModal}
        onViewReservations={() => {
          handleCloseCheckoutModal();
          handleSelectTab('reservations');
        }}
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
