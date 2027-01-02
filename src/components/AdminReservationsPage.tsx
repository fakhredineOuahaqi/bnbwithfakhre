import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CalendarCheck2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  FileSignature,
  Loader2,
  MapPin,
  MessageCircle,
  Printer,
  Search,
  ShieldCheck,
  Sparkles,
  User,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type {
  ClientContract,
  ClientReservation,
  ContractBookingSource,
  Language,
} from '../types';
import { useApp } from '../context/AppContext';
import { formatDate, formatMoney } from '../utils/currency';
import { buildWhatsAppUrl } from '../utils/metrics';
import {
  computeContractEarnings,
  computeNightsCount,
  DEFAULT_AIRBNB_HOST_FEE_PCT,
  DEFAULT_AIRBNB_VAT_PCT,
  getContractNetPayout,
  getStayPhase,
  getTodayIso,
  isContractPast,
  isReservationRequestPast,
  type StayPhase,
} from '../utils/contractMath';
import { compareContractIdentity } from '../utils/identityMatch';
import { LegalContractDocument } from './LegalContractDocument';
import { useToast } from './ToastSystem';
import { PdfExportButton } from './PdfExportButton';
import { LoadMoreBar } from './LoadMoreBar';
import { tr } from '../utils/i18n';

interface PropertyRef {
  id: string;
  name: string;
  city?: string;
  neighborhood?: string;
}

interface AdminReservationsPageProps {
  language: Language;
  contracts: ClientContract[];
  reservations: ClientReservation[];
  properties: PropertyRef[];
  onReload: () => Promise<void>;
  onUpdateReservation: (id: string, status: ClientReservation['status']) => Promise<void>;
  onOpenContracts: () => void;
}

type ResFilter = 'all' | 'confirmed' | 'pending' | 'requests' | 'past' | 'cancelled';
type ChannelFilter = 'all' | ContractBookingSource;

function getRefCode(id: string): string {
  const clean = id.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 8);
  return `MKH-${clean || 'DRAFT'}`;
}

function getContractTypeLabel(type: ClientContract['contractType'], language: Language): string {
  switch (type) {
    case 'villa_rental':
      return tr(language, 'Location villa', 'Villa rental', 'كراء فيلا');
    case 'private_room':
      return tr(language, 'Chambre privée (partagé)', 'Private room (shared)', 'غرفة خاصة (مشتركة)');
    case 'short_stay':
      return tr(language, 'Courte durée', 'Short stay', 'إقامة قصيرة');
    case 'long_term':
      return tr(language, 'Longue durée', 'Long term', 'كراء طويل الأمد');
    case 'commercial':
      return tr(language, 'Commercial', 'Commercial', 'تجاري');
    default:
      return tr(language, 'Séjour', 'Stay', 'إقامة');
  }
}

export const AdminReservationsPage: React.FC<AdminReservationsPageProps> = ({
  language,
  contracts,
  reservations,
  properties,
  onReload,
  onUpdateReservation,
  onOpenContracts,
}) => {
  const { state } = useApp();
  const toast = useToast();
  const fr = language === 'fr';
  const ar = language === 'ar';
  const locale = ar ? 'ar-MA-u-nu-latn' : fr ? 'fr-FR' : 'en-US';
  const tx = (f: string, e: string, a: string) => tr(language, f, e, a);
  const reqStatusLabel = (s: string) => {
    switch (s) {
      case 'confirmed':
        return tx('Confirmée', 'Confirmed', 'مؤكد');
      case 'cancelled':
        return tx('Annulée', 'Cancelled', 'ملغى');
      case 'pending':
        return tx('En attente', 'Pending', 'قيد الانتظار');
      default:
        return s;
    }
  };
  const kycStatusLabel = (s?: string) => {
    switch (s) {
      case 'approved':
        return tx('approuvé', 'approved', 'مقبول');
      case 'review':
        return tx('à vérifier', 'review', 'قيد المراجعة');
      case 'declined':
        return tx('refusé', 'declined', 'مرفوض');
      default:
        return tx('en attente', 'pending', 'قيد الانتظار');
    }
  };
  const resTypeLabel = (t: string) => {
    switch (t) {
      case 'short_stay':
        return tx('Courte durée', 'Short stay', 'إقامة قصيرة');
      case 'long_term':
        return tx('Longue durée', 'Long term', 'إقامة طويلة');
      case 'villa_rental':
        return tx('Location villa', 'Villa rental', 'كراء فيلا');
      case 'private_room':
        return tx('Chambre privée', 'Private room', 'غرفة خاصة');
      default:
        return t;
    }
  };
  const cur = state.currency;
  const today = useMemo(() => getTodayIso(), []);

  const [filter, setFilter] = useState<ResFilter>('all');
  const [channelFilter, setChannelFilter] = useState<ChannelFilter>('all');
  const [propertyFilter, setPropertyFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const RES_PAGE_SIZE = 10;
  const [resLimits, setResLimits] = useState<{ key: string; contracts: number; requests: number }>({
    key: '',
    contracts: RES_PAGE_SIZE,
    requests: RES_PAGE_SIZE,
  });

  // Eye Details Modal state (contract or site request)
  const [detailContract, setDetailContract] = useState<ClientContract | null>(null);
  const [detailLoadingId, setDetailLoadingId] = useState<string | null>(null);
  const [detailRequest, setDetailRequest] = useState<ClientReservation | null>(null);

  // Full A4 Contract Inspect / Print Modal (ONLY for signed contracts!)
  const [inspecting, setInspecting] = useState<ClientContract | null>(null);
  const [loadingInspectId, setLoadingInspectId] = useState<string | null>(null);

  // Shared private payout editor state for open modal
  const [editSource, setEditSource] = useState<ContractBookingSource>('direct');
  const [editFeeRate, setEditFeeRate] = useState<number>(DEFAULT_AIRBNB_HOST_FEE_PCT);
  const [editVatRate, setEditVatRate] = useState<number>(DEFAULT_AIRBNB_VAT_PCT);
  const [editFeeOverride, setEditFeeOverride] = useState<string>('');
  const [savingFinancials, setSavingFinancials] = useState(false);

  // Busy actions
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [updatingReqId, setUpdatingReqId] = useState<string | null>(null);

  const platformLegal = useMemo(
    () => ({
      company: (state.landlord.company || 'MarrakechHost').replace(/\bmenzil\b/gi, 'MarrakechHost'),
      legalName: state.landlord.legalName || '',
      aeNumber: state.landlord.aeNumber || '',
      taxId: state.landlord.taxId || '',
      businessTax: state.landlord.businessTax || '',
      city: state.landlord.city || 'Marrakech',
      address: state.landlord.address || '',
      phone: state.landlord.phone || '',
      email: state.landlord.email || '',
      ice: state.landlord.ice || '',
    }),
    [state.landlord]
  );

  const syncEditorFromContract = (c: ClientContract) => {
    setEditSource(c.bookingSource === 'airbnb' ? 'airbnb' : 'direct');
    setEditFeeRate(c.platformFeeRate || DEFAULT_AIRBNB_HOST_FEE_PCT);
    setEditVatRate(c.platformFeeVatRate || DEFAULT_AIRBNB_VAT_PCT);
    setEditFeeOverride(
      c.bookingSource === 'airbnb' && typeof c.platformFeeMad === 'number'
        ? String(c.platformFeeMad)
        : ''
    );
  };

  const fetchFullContract = async (contractId: string): Promise<ClientContract | null> => {
    try {
      const res = await fetch(`/api/admin/clients?contractId=${encodeURIComponent(contractId)}`, {
        credentials: 'same-origin',
      });
      if (!res.ok) throw new Error('failed');
      const data = await res.json();
      return data.contract as ClientContract;
    } catch {
      toast.notify(
        'err',
        tx('Impossible de charger les détails.', 'Could not load reservation details.', 'تعذّر تحميل تفاصيل الحجز.')
      );
      return null;
    }
  };

  const openDetails = async (c: ClientContract) => {
    setDetailContract(c);
    syncEditorFromContract(c);
    setDetailLoadingId(c.id);
    const full = await fetchFullContract(c.id);
    setDetailLoadingId(null);
    if (full) {
      setDetailContract((curItem) => (curItem && curItem.id === full.id ? full : curItem));
      syncEditorFromContract(full);
    }
  };

  const openContractModal = async (c: ClientContract) => {
    if (c.status !== 'signed') return;
    setDetailContract(null);
    setLoadingInspectId(c.id);
    const full = await fetchFullContract(c.id);
    setLoadingInspectId(null);
    if (full) {
      setInspecting(full);
      syncEditorFromContract(full);
    }
  };

  const saveContractFinancials = async (target: ClientContract) => {
    setSavingFinancials(true);
    const tid = toast.loading(
      tx('Mise à jour du revenu hôte...', 'Updating host payout...', 'جارٍ تحديث صافي المضيف...'),
      { variant: 'update' }
    );
    try {
      const res = await fetch('/api/admin/clients', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          kind: 'contract.financials',
          id: target.id,
          rentMad: target.rentMad,
          bookingSource: editSource,
          platformFeeRate: editSource === 'airbnb' ? editFeeRate : 0,
          platformFeeVatRate: editSource === 'airbnb' ? editVatRate : 0,
          platformFeeMad:
            editSource === 'airbnb' && editFeeOverride.trim() !== ''
              ? Number(editFeeOverride)
              : undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'failed');
      const updated = data.contract as ClientContract;
      const patch = (prev: ClientContract | null) =>
        prev && prev.id === updated.id
          ? {
              ...prev,
              bookingSource: updated.bookingSource,
              platformFeeRate: updated.platformFeeRate,
              platformFeeVatRate: updated.platformFeeVatRate,
              platformFeeMad: updated.platformFeeMad,
              netPayoutMad: updated.netPayoutMad,
            }
          : prev;
      setInspecting(patch);
      setDetailContract(patch);
      toast.update(tid, 'ok', tx('Revenu hôte enregistré.', 'Host payout saved.', 'تم حفظ صافي المضيف.'), {
        variant: 'update',
      });
      await onReload();
    } catch {
      toast.update(
        tid,
        'err',
        tx('Échec de mise à jour des frais.', 'Failed to update payout.', 'فشل تحديث الرسوم.')
      );
    } finally {
      setSavingFinancials(false);
    }
  };

  const cancelContract = async (c: ClientContract) => {
    setCancellingId(c.id);
    const tid = toast.loading(
      tx('Annulation & libération des dates...', 'Cancelling & freeing dates...', 'جارٍ الإلغاء وتحرير التواريخ...'),
      { variant: 'delete' }
    );
    try {
      const res = await fetch('/api/admin/clients', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ kind: 'contract.status', id: c.id, status: 'cancelled' }),
      });
      if (!res.ok) throw new Error('failed');
      toast.update(
        tid,
        'ok',
        tx('Réservation annulée — dates libérées.', 'Reservation cancelled — dates freed.', 'تم إلغاء الحجز وتحرير التواريخ.'),
        { variant: 'delete' }
      );
      setDetailContract(null);
      await onReload();
    } catch {
      toast.update(
        tid,
        'err',
        tx('Échec de l’annulation.', 'Failed to cancel reservation.', 'فشل إلغاء الحجز.')
      );
    } finally {
      setCancellingId(null);
    }
  };

  const handleReqStatus = async (id: string, status: ClientReservation['status']) => {
    setUpdatingReqId(id);
    try {
      await onUpdateReservation(id, status);
      setDetailRequest((prev) => (prev && prev.id === id ? { ...prev, status } : prev));
    } finally {
      setUpdatingReqId(null);
    }
  };

  // Scope contracts & site requests by selected property and channel so hero profits,
  // KPI cards, ratio bar, pill counts, and tables always stay 100% in sync.
  const scopedContracts = useMemo(() => {
    return contracts
      .filter((c) => (propertyFilter === 'all' ? true : c.propertyId === propertyFilter))
      .filter((c) =>
        channelFilter === 'all' ? true : (c.bookingSource || 'direct') === channelFilter
      );
  }, [contracts, propertyFilter, channelFilter]);

  const scopedRequests = useMemo(() => {
    if (channelFilter === 'airbnb') return [];
    return reservations.filter((r) =>
      propertyFilter === 'all' ? true : r.propertyId === propertyFilter
    );
  }, [reservations, propertyFilter, channelFilter]);

  // KPI summary (signed contracts = confirmed reservations)
  const kpis = useMemo(() => {
    const activeContracts = scopedContracts.filter((c) => !isContractPast(c, today));
    const pastContracts = scopedContracts.filter((c) => isContractPast(c, today));
    const activeRequests = scopedRequests.filter((r) => !isReservationRequestPast(r, today));
    const pastRequests = scopedRequests.filter((r) => isReservationRequestPast(r, today));

    const allSigned = scopedContracts.filter((c) => c.status === 'signed');
    const activeSigned = activeContracts.filter((c) => c.status === 'signed');
    const pendingContracts = activeContracts.filter((c) => c.status === 'sent' || c.status === 'viewed');
    const pendingReqs = activeRequests.filter((r) => r.status === 'pending');

    const inStay = activeSigned.filter((c) => getStayPhase(c.startDate, c.endDate, today) === 'in_stay').length;
    const upcoming = activeSigned.filter((c) => getStayPhase(c.startDate, c.endDate, today) === 'upcoming').length;

    const grossMad = allSigned.reduce((acc, c) => acc + (c.rentMad || 0), 0);
    const feeMad = allSigned.reduce(
      (acc, c) => acc + (c.bookingSource === 'airbnb' ? c.platformFeeMad || 0 : 0),
      0
    );
    const netMad = allSigned.reduce((acc, c) => acc + getContractNetPayout(c), 0);

    return {
      confirmedCount: activeSigned.length,
      pendingCount: pendingContracts.length + pendingReqs.length,
      requestsCount: activeRequests.length,
      pastCount: pastContracts.length + pastRequests.length,
      cancelledCount:
        scopedContracts.filter((c) => c.status === 'cancelled' || c.status === 'declined').length +
        scopedRequests.filter((r) => r.status === 'cancelled').length,
      totalAll: activeContracts.length + activeRequests.length,
      inStay,
      upcoming,
      grossMad,
      feeMad,
      netMad,
    };
  }, [scopedContracts, scopedRequests, today]);

  const query = search.trim().toLowerCase();

  const visibleContracts = useMemo(() => {
    if (filter === 'requests') return [];
    const phaseRank: Record<StayPhase, number> = {
      in_stay: 0,
      upcoming: 1,
      completed: 2,
      unscheduled: 3,
    };
    return scopedContracts
      .filter((c) => {
        const ended = isContractPast(c, today);
        if (filter === 'past') return ended;
        if (filter === 'cancelled') return c.status === 'cancelled' || c.status === 'declined';
        if (ended) return false;
        if (filter === 'confirmed') return c.status === 'signed';
        if (filter === 'pending') return c.status === 'sent' || c.status === 'viewed';
        return true;
      })
      .filter((c) => {
        if (!query) return true;
        return [
          c.userName,
          c.userEmail,
          c.userPhone || '',
          c.propertyName,
          c.title,
          getRefCode(c.id),
        ]
          .join(' ')
          .toLowerCase()
          .includes(query);
      })
      .sort((a, b) => {
        const aRank = a.status === 'signed' ? 0 : a.status === 'sent' || a.status === 'viewed' ? 1 : 2;
        const bRank = b.status === 'signed' ? 0 : b.status === 'sent' || b.status === 'viewed' ? 1 : 2;
        if (aRank !== bRank) return aRank - bRank;
        if (a.status === 'signed' && b.status === 'signed') {
          const ap = phaseRank[getStayPhase(a.startDate, a.endDate, today)];
          const bp = phaseRank[getStayPhase(b.startDate, b.endDate, today)];
          if (ap !== bp) return ap - bp;
          const toMs = (v?: string | null) => {
            if (!v) return 0;
            const n = Date.parse(v);
            return Number.isNaN(n) ? 0 : n;
          };
          const diff = toMs(b.signedAt || b.sentAt) - toMs(a.signedAt || a.sentAt);
          if (diff !== 0) return diff;
        }
        return (b.startDate || b.sentAt).localeCompare(a.startDate || a.sentAt);
      });
  }, [scopedContracts, filter, query, today]);

  const visibleRequests = useMemo(() => {
    return scopedRequests.filter((r) => {
      const ended = isReservationRequestPast(r, today);
      if (filter === 'past') {
        if (!ended) return false;
      } else if (filter === 'cancelled') {
        if (r.status !== 'cancelled') return false;
      } else {
        if (ended) return false;
        if (filter === 'confirmed' && r.status !== 'confirmed') return false;
        if (filter === 'pending' && r.status !== 'pending') return false;
      }
      if (!query) return true;
      return [r.userName, r.userEmail, r.propertyName, r.notes].join(' ').toLowerCase().includes(query);
    });
  }, [scopedRequests, filter, query, today]);

  const resFilterKey = `${filter}|${propertyFilter}|${channelFilter}|${query}`;
  const contractsLimit = resLimits.key === resFilterKey ? resLimits.contracts : RES_PAGE_SIZE;
  const requestsLimit = resLimits.key === resFilterKey ? resLimits.requests : RES_PAGE_SIZE;
  const shownContracts = useMemo(
    () => visibleContracts.slice(0, contractsLimit),
    [visibleContracts, contractsLimit]
  );
  const shownRequests = useMemo(
    () => visibleRequests.slice(0, requestsLimit),
    [visibleRequests, requestsLimit]
  );
  const bumpResLimit = (bucket: 'contracts' | 'requests', delta: number | 'reset') => {
    setResLimits((prev) => {
      const base =
        prev.key === resFilterKey
          ? prev
          : { key: resFilterKey, contracts: RES_PAGE_SIZE, requests: RES_PAGE_SIZE };
      return {
        ...base,
        [bucket]: delta === 'reset' ? RES_PAGE_SIZE : base[bucket] + delta,
      };
    });
  };

  const renderStatusPill = (c: ClientContract) => {
    const phase = getStayPhase(c.startDate, c.endDate, today);
    if (c.status === 'signed') {
      if (phase === 'in_stay') {
        return (
          <span className="badge badge-success">
            <span className="status-dot" />
            {tx('En séjour', 'In stay', 'مقيم حاليًا')}
          </span>
        );
      }
      if (phase === 'upcoming') {
        return (
          <span className="badge badge-info">
            <Clock size={11} />
            {tx('Confirmée', 'Confirmed', 'مؤكد')}
          </span>
        );
      }
      if (phase === 'completed') {
        return (
          <span className="badge mh-badge-ended">
            <CheckCircle2 size={11} />
            {tx('Terminé', 'Ended', 'منتهٍ')}
          </span>
        );
      }
      return (
        <span className="badge badge-success">
          <CheckCircle2 size={11} />
          {tx('Confirmée', 'Confirmed', 'مؤكد')}
        </span>
      );
    }
    if ((c.status === 'viewed' || c.status === 'sent') && phase === 'completed') {
      return (
        <span className="badge mh-badge-ended expired">
          <Clock size={11} />
          {tx('Expiré', 'Ended', 'منتهي الصلاحية')}
        </span>
      );
    }
    if (c.status === 'viewed') {
      return <span className="badge badge-warning">{tx('Ouvert', 'Opened', 'تم الفتح')}</span>;
    }
    if (c.status === 'sent') {
      return <span className="badge badge-warning">{tx('En attente', 'Pending', 'قيد الانتظار')}</span>;
    }
    if (c.status === 'declined') {
      return <span className="badge badge-danger">{tx('Refusée', 'Declined', 'مرفوض')}</span>;
    }
    return <span className="badge badge-danger">{tx('Annulée', 'Cancelled', 'ملغى')}</span>;
  };

  const renderPayoutEditor = (target: ClientContract) => {
    const preview = computeContractEarnings({
      rentMad: target.rentMad,
      bookingSource: editSource,
      feeRatePct: editFeeRate,
      vatRatePct: editVatRate,
      feeOverrideMad: editFeeOverride.trim() === '' ? null : Number(editFeeOverride),
    });

    return (
      <div className="mh-inspect-earn no-print">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <strong style={{ fontSize: 12.5 }}>
              {tx('Revenu hôte (privé)', 'Host Payout (private)', 'صافي المضيف (خاص)')}
            </strong>
            <div className="segmented" style={{ padding: 2 }}>
              <button
                type="button"
                className={editSource === 'direct' ? 'active' : ''}
                onClick={() => setEditSource('direct')}
              >
                {tx('Direct', 'Direct', 'مباشر')}
              </button>
              <button
                type="button"
                className={editSource === 'airbnb' ? 'active' : ''}
                onClick={() => setEditSource('airbnb')}
              >
                Airbnb
              </button>
            </div>
          </div>
          <div className="num" style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
            {tx('Payé client', 'Guest paid', 'المدفوع من الضيف')}{' '}
            <strong dir="ltr">{formatMoney(preview.grossMad, cur, language)}</strong>
            {editSource === 'airbnb' && (
              <>
                {' · '}
                <span style={{ color: '#dc2626', fontWeight: 700 }}>
                  {tx('Frais', 'Fee', 'الرسوم')} <span dir="ltr">-{formatMoney(preview.totalFeeMad, cur, language)}</span>
                </span>
              </>
            )}
            {' · '}
            <span style={{ color: '#059669', fontWeight: 800 }}>
              {tx('Net', 'You earn', 'الصافي')} <span dir="ltr">{formatMoney(preview.netPayoutMad, cur, language)}</span>
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {editSource === 'airbnb' && (
            <>
              <input
                type="number"
                step="0.1"
                min={0}
                max={50}
                dir="ltr"
                className="input"
                style={{ width: 66, padding: '5px 8px', fontSize: 12 }}
                title={tx('Frais hôte (%)', 'Host fee (%)', 'عمولة المضيف (%)')}
                value={editFeeRate}
                onChange={(e) => {
                  setEditFeeRate(Number(e.target.value));
                  setEditFeeOverride('');
                }}
              />
              <input
                type="number"
                step="1"
                min={0}
                max={35}
                dir="ltr"
                className="input"
                style={{ width: 58, padding: '5px 8px', fontSize: 12 }}
                title={tx('TVA (%)', 'VAT (%)', 'الضريبة TVA (%)')}
                value={editVatRate}
                onChange={(e) => {
                  setEditVatRate(Number(e.target.value));
                  setEditFeeOverride('');
                }}
              />
              <input
                type="number"
                min={0}
                max={target.rentMad}
                dir="ltr"
                className="input"
                style={{ width: 82, padding: '5px 8px', fontSize: 12 }}
                placeholder={String(preview.totalFeeMad)}
                title={tx('Frais exacts (MAD)', 'Exact fee (MAD)', 'الرسوم الدقيقة (د.م.)')}
                value={editFeeOverride}
                onChange={(e) => setEditFeeOverride(e.target.value)}
              />
            </>
          )}
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={savingFinancials}
            onClick={() => void saveContractFinancials(target)}
          >
            {savingFinancials ? <Loader2 size={12} className="spin" /> : <Check size={12} />}
            <span>{tx('Enregistrer', 'Save', 'حفظ')}</span>
          </button>
        </div>
      </div>
    );
  };

  const totalTrackCount = kpis.confirmedCount + kpis.pendingCount + kpis.cancelledCount;
  const confPct = totalTrackCount > 0 ? Math.round((kpis.confirmedCount / totalTrackCount) * 100) : 0;
  const pendPct = totalTrackCount > 0 ? Math.round((kpis.pendingCount / totalTrackCount) * 100) : 0;
  const cancPct = totalTrackCount > 0 ? Math.max(0, 100 - confPct - pendPct) : 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Luxury Obsidian-Coral Reservations Hero (matching Mon Argent & Revenus & Dépenses) */}
      <section className="mw-hero mh-res-hero">
        <div className="mw-hero-glow" aria-hidden="true" />
        <div className="mw-hero-grid-tex" aria-hidden="true" />

        {/* Balanced top row */}
        <div className="mw-hero-top">
          <div className="mw-hero-eyebrow">
            <span className="mw-hero-live-dot" aria-hidden="true" />
            <span>{tx('RÉSERVATIONS', 'RESERVATIONS', 'الحجوزات')}</span>
          </div>
          <div className="mw-hero-controls">
            <select
              className="mw-hero-select"
              value={propertyFilter}
              onChange={(e) => setPropertyFilter(e.target.value)}
              aria-label={tx('Filtrer par logement', 'Filter by property', 'تصفية حسب العقار')}
            >
              <option value="all">{tx('Tous les logements', 'All properties', 'جميع العقارات')}</option>
              {properties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Centerpiece Private Net Payout Stage */}
        <div className="mw-hero-stage">
          <div className="mh-fin-stage-lbl">
            <span>{tx('Net hôte (privé)', 'Net host payout', 'صافي المضيف (خاص)')}</span>
            <span className="mh-fin-pill neutral" style={{ textTransform: 'none', letterSpacing: 0 }}>
              <Wallet size={10} />
              {tx('Admin', 'Private', 'خاص')}
            </span>
          </div>

          {(() => {
            const full = formatMoney(kpis.netMad, cur, language);
            const m = /^(.+?)\s+(د\.م\.|[A-Z€$£]+)$/.exec(full.trim());
            if (!m) return <h1 className="mw-hero-balance num" dir="ltr">{full}</h1>;
            return (
              <h1 className="mw-hero-balance num" dir="ltr">
                <span>{m[1]}</span>
                <small className="mw-hero-cur">{m[2]}</small>
              </h1>
            );
          })()}

          <div className="mw-hero-sub">
            <span className="mh-fin-pill ok">
              <CheckCircle2 size={11} />
              {kpis.confirmedCount}{' '}
              {tx(
                kpis.confirmedCount > 1 ? 'confirmées' : 'confirmée',
                'confirmed',
                'مؤكد'
              )}
            </span>
            {kpis.pendingCount > 0 && (
              <button
                type="button"
                className="mw-hero-pending mh-res-chip-btn"
                onClick={() => setFilter('pending')}
              >
                <Clock size={11} />
                {kpis.pendingCount} {tx('en attente', 'pending', 'قيد الانتظار')}
              </button>
            )}
            {kpis.requestsCount > 0 && (
              <button
                type="button"
                className="mh-fin-pill neutral mh-res-chip-btn"
                onClick={() => setFilter('requests')}
              >
                <Sparkles size={11} />
                {kpis.requestsCount} {tx('demande(s) site', 'site req.', 'طلب موقع')}
              </button>
            )}
            {kpis.pastCount > 0 && (
              <button
                type="button"
                className="mh-fin-pill neutral mh-res-chip-btn"
                onClick={() => setFilter('past')}
              >
                <CheckCircle2 size={11} />
                {kpis.pastCount} {tx(kpis.pastCount > 1 ? 'passées' : 'passée', 'past', 'سابقة')}
              </button>
            )}
          </div>

          {/* Slim Confirmed / Pending / Cancelled Ratio Bar */}
          <div className="mw-hero-flowbar" aria-hidden="true">
            {totalTrackCount > 0 ? (
              <>
                {confPct > 0 && <span className="mw-flow-inc" style={{ width: `${confPct}%` }} />}
                {pendPct > 0 && <span className="mh-flow-pend" style={{ width: `${pendPct}%` }} />}
                {cancPct > 0 && <span className="mw-flow-exp" style={{ width: `${cancPct}%` }} />}
              </>
            ) : (
              <span className="mw-flow-idle" />
            )}
          </div>
        </div>

        {/* Unified 4-Col (Desktop) / Symmetrical 2×2 (Mobile) Glass Telemetry Strip */}
        <div className="mh-fin-kpis">
          <div className="mh-fin-kpi">
            <span className="mw-hero-kpi-lbl">{tx('Confirmées', 'Confirmed', 'المؤكدة')}</span>
            <strong className="num" style={{ color: kpis.confirmedCount > 0 ? '#6ee7b7' : 'rgba(248,250,252,0.82)' }}>
              {kpis.confirmedCount}
            </strong>
            <small>
              {kpis.pendingCount} {tx('en attente', 'pending', 'قيد الانتظار')}
            </small>
          </div>
          <div className="mh-fin-kpi">
            <span className="mw-hero-kpi-lbl">{tx('En séjour', 'In stay', 'مقيمون حاليًا')}</span>
            <strong className="num">{kpis.inStay}</strong>
            <small>{tx('Voyageurs présents', 'Active stays', 'إقامات نشطة')}</small>
          </div>
          <div className="mh-fin-kpi">
            <span className="mw-hero-kpi-lbl">{tx('À venir', 'Upcoming', 'القادمة')}</span>
            <strong className="num">{kpis.upcoming}</strong>
            <small>{tx('Dates bloquées', 'Dates blocked', 'تواريخ محجوزة')}</small>
          </div>
          <div className="mh-fin-kpi">
            <span className="mw-hero-kpi-lbl">{tx('Brut clients', 'Gross paid', 'إجمالي الضيوف')}</span>
            <strong className="num" dir="ltr">{formatMoney(kpis.grossMad, cur, language)}</strong>
            <small style={{ color: kpis.feeMad > 0 ? '#fda4af' : undefined }}>
              {kpis.feeMad > 0
                ? (
                  <>
                    {tx('Frais', 'Fees', 'الرسوم')} <span dir="ltr">-{formatMoney(kpis.feeMad, cur, language)}</span>
                  </>
                )
                : tx('Direct uniquement', 'Direct only', 'مباشر فقط')}
            </small>
          </div>
        </div>

        {/* Symmetrical 3-Tile Action Dock */}
        <div className="mh-fin-actions">
          <button
            type="button"
            className="mw-act-btn expense"
            onClick={onOpenContracts}
          >
            <span className="mw-act-ico"><FileSignature size={15} /></span>
            <span>{tx('Contrat', 'Contract', 'عقد')}</span>
          </button>
          <button
            type="button"
            className={`mw-act-btn ghost ${filter === 'pending' ? 'mh-act-selected' : ''}`}
            onClick={() => setFilter(filter === 'pending' ? 'all' : 'pending')}
          >
            <span className="mw-act-ico"><Clock size={15} /></span>
            <span>
              {tx('Attente', 'Pending', 'معلّقة')}
              {kpis.pendingCount > 0 ? ` (${kpis.pendingCount})` : ''}
            </span>
          </button>
          <button
            type="button"
            className={`mw-act-btn ghost ${filter === 'requests' ? 'mh-act-selected' : ''}`}
            onClick={() => setFilter(filter === 'requests' ? 'all' : 'requests')}
          >
            <span className="mw-act-ico"><Sparkles size={15} /></span>
            <span>
              {tx('Demandes', 'Requests', 'الطلبات')}
              {kpis.requestsCount > 0 ? ` (${kpis.requestsCount})` : ''}
            </span>
          </button>
        </div>
      </section>

      {/* Revolut-style Floating Pill Rail (matching Mon Argent, never wraps) */}
      <nav className="mw-pill-rail" role="tablist" aria-label={tx('Filtres réservations', 'Reservation filters', 'فلاتر الحجوزات')}>
        {(
          [
            { id: 'all' as ResFilter, label: tx('Toutes', 'All', 'الكل'), count: kpis.totalAll, urgent: false },
            { id: 'confirmed' as ResFilter, label: tx('Confirmées', 'Confirmed', 'المؤكدة'), count: kpis.confirmedCount, urgent: false },
            { id: 'pending' as ResFilter, label: tx('En attente', 'Pending', 'المعلّقة'), count: kpis.pendingCount, urgent: kpis.pendingCount > 0 },
            { id: 'requests' as ResFilter, label: tx('Demandes site', 'Site requests', 'طلبات الموقع'), count: kpis.requestsCount, urgent: false },
            { id: 'past' as ResFilter, label: tx('Passées', 'Past', 'السابقة'), count: kpis.pastCount, urgent: false },
            { id: 'cancelled' as ResFilter, label: tx('Annulées', 'Cancelled', 'الملغاة'), count: kpis.cancelledCount, urgent: false },
          ] as const
        ).map((tab) => {
          const active = filter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`mw-pill-tab ${active ? 'active' : ''} ${tab.urgent && !active ? 'has-urgent' : ''}`}
              onClick={() => setFilter(tab.id)}
            >
              <span>{tab.label}</span>
              <em className={`mw-pill-count ${tab.urgent ? 'urgent' : ''}`}>{tab.count}</em>
            </button>
          );
        })}
      </nav>

      {/* Compact Search + Channel Strip */}
      <div className="mh-res-filterbar">
        <div className="mh-search-box mh-res-search">
          <Search size={14} />
          <input
            type="search"
            placeholder={tx('Client, bien, réf...', 'Guest, stay, ref...', 'ضيف، عقار، مرجع...')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button
              type="button"
              className="mh-res-search-clear"
              onClick={() => setSearch('')}
              aria-label={tx('Effacer', 'Clear', 'مسح')}
            >
              <X size={13} />
            </button>
          )}
        </div>

        <div className="segmented mh-res-channel-seg">
          {(['all', 'airbnb', 'direct'] as const).map((ch) => (
            <button
              key={ch}
              type="button"
              className={channelFilter === ch ? 'active' : ''}
              onClick={() => setChannelFilter(ch)}
            >
              {ch === 'all'
                ? tx('Tous', 'All', 'الكل')
                : ch === 'airbnb'
                  ? 'Airbnb'
                  : tx('Direct', 'Direct', 'مباشر')}
            </button>
          ))}
        </div>
      </div>

      {/* Super-Clean Reservations Table (Desktop) + Native Cards (Mobile) */}
      {filter !== 'requests' && (
        <section className="card" style={{ overflow: 'hidden' }}>
          <div className="mh-card-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <CalendarCheck2 size={16} color="#FF385C" />
              <strong>
                {filter === 'past'
                  ? tx('Réservations passées', 'Past reservations', 'الحجوزات السابقة')
                  : tx('Suivi des réservations', 'Reservations', 'متابعة الحجوزات')}{' '}
                ({visibleContracts.length})
              </strong>
            </div>
            <span className="mh-res-head-hint">
              {filter === 'past'
                ? tx(
                    'Séjours terminés déplacés automatiquement après la date de départ.',
                    'Ended stays automatically move here after their check-out date.',
                    'تنتقل الإقامات المنتهية تلقائيًا إلى هنا بعد تاريخ المغادرة.'
                  )
                : tx(
                    'Le bouton Contrat apparaît uniquement après signature.',
                    'Contract button appears only once signed.',
                    'يظهر زر العقد بعد التوقيع فقط.'
                  )}
            </span>
          </div>

          <div className="mh-clean-table-wrap mh-res-table-desktop">
            <table className="mh-clean-table">
              <thead>
                <tr>
                  <th>{tx('Voyageur', 'Guest', 'الضيف')}</th>
                  <th>{tx('Logement', 'Property', 'العقار')}</th>
                  <th>{tx('Séjour', 'Dates', 'التواريخ')}</th>
                  <th>{tx('Statut', 'Status', 'الحالة')}</th>
                  <th>{tx('Canal', 'Channel', 'القناة')}</th>
                  <th className="text-right">{tx('Net hôte', 'Net payout', 'صافي المضيف')}</th>
                  <th className="text-right">{tx('Actions', 'Actions', 'إجراءات')}</th>
                </tr>
              </thead>
              <tbody>
                {visibleContracts.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>
                      {filter === 'past'
                        ? tx('Aucune réservation passée.', 'No past reservations yet.', 'لا توجد حجوزات سابقة بعد.')
                        : tx(
                            'Aucune réservation trouvée pour ces filtres.',
                            'No reservations match these filters.',
                            'لا توجد حجوزات مطابقة للفلاتر الحالية.'
                          )}
                    </td>
                  </tr>
                ) : (
                  shownContracts.map((c) => {
                    const nights = computeNightsCount(c.startDate, c.endDate);
                    const isSigned = c.status === 'signed';
                    const isEnded = isContractPast(c, today);
                    const isAirbnb = c.bookingSource === 'airbnb';
                    const feeMad = isAirbnb ? c.platformFeeMad || 0 : 0;
                    const netMad = getContractNetPayout(c);
                    const loadingContract = loadingInspectId === c.id;
                    const cancellingThis = cancellingId === c.id;
                    const isCancellable = c.status === 'sent' || c.status === 'viewed';
                    const waUrl = c.userPhone
                      ? buildWhatsAppUrl(
                          c.userPhone,
                          tx(
                            `Bonjour ${c.userName}, merci pour votre réservation MarrakechHost à ${c.propertyName} (${c.startDate} → ${c.endDate}).`,
                            `Hello ${c.userName}, thank you for your MarrakechHost reservation at ${c.propertyName} (${c.startDate} → ${c.endDate}).`,
                            `مرحبًا ${c.userName}، شكرًا لحجزك مع MarrakechHost في ${c.propertyName} (${c.startDate} → ${c.endDate}).`
                          )
                        )
                      : '';

                    return (
                      <tr
                        key={c.id}
                        className={[
                          cancellingThis ? 'mh-item-deleting' : '',
                          isEnded ? 'mh-row-ended' : '',
                        ]
                          .filter(Boolean)
                          .join(' ') || undefined}
                      >
                        <td>
                          <div className="mh-res-primary">{c.userName || '—'}</div>
                          <div className="mh-res-sub" dir="ltr">{c.userPhone || c.userEmail || '—'}</div>
                        </td>
                        <td>
                          <div className="mh-res-primary">{c.propertyName || '—'}</div>
                          <div className="mh-res-sub mono" dir="ltr">{getRefCode(c.id)}</div>
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <div style={{ fontWeight: 600, fontSize: 13 }} dir="ltr">
                            {c.startDate ? formatDate(c.startDate, language) : '—'}
                            {c.endDate ? ` → ${formatDate(c.endDate, language)}` : ''}
                          </div>
                          <div className="mh-res-sub">
                            {nights > 0
                              ? `${nights} ${tx(nights > 1 ? 'nuits' : 'nuit', nights > 1 ? 'nights' : 'night', nights === 1 ? 'ليلة' : 'ليالٍ')}`
                              : tx('Dates ouvertes', 'Open dates', 'تواريخ مفتوحة')}
                            {` · ${Math.max(1, c.guestsCount ?? 1)} ${tx('pers.', (c.guestsCount ?? 1) > 1 ? 'guests' : 'guest', 'ضيوف')}`}
                          </div>
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>{renderStatusPill(c)}</td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <span className={`mh-channel-pill ${isAirbnb ? 'airbnb' : 'direct'}`}>
                            {isAirbnb ? 'Airbnb' : tx('Direct', 'Direct', 'مباشر')}
                          </span>
                        </td>
                        <td className="text-right num" style={{ whiteSpace: 'nowrap' }}>
                          <div style={{ fontWeight: 800, fontSize: 13.5, color: '#059669' }} dir="ltr">
                            {formatMoney(netMad, cur, language)}
                          </div>
                          {feeMad > 0 && (
                            <div className="mh-res-sub" style={{ maxWidth: 'none' }}>
                              {tx('Payé', 'Paid', 'المدفوع')} <span dir="ltr">{formatMoney(c.rentMad || 0, cur, language)}</span>
                            </div>
                          )}
                        </td>
                        <td className="text-right" style={{ whiteSpace: 'nowrap' }}>
                          <div className="mh-res-actions">
                            <button
                              type="button"
                              className="mh-icon-action eye"
                              onClick={() => void openDetails(c)}
                              title={tx('Voir tous les détails', 'View all details', 'عرض جميع التفاصيل')}
                              aria-label={tx('Voir tous les détails', 'View all details', 'عرض جميع التفاصيل')}
                            >
                              <Eye size={15} />
                            </button>

                            {isSigned && (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                style={{ height: 32, padding: '0 10px' }}
                                disabled={loadingContract}
                                onClick={() => void openContractModal(c)}
                                title={tx('Voir & Imprimer le contrat signé', 'View & Print signed contract', 'عرض وطباعة العقد الموقّع')}
                              >
                                {loadingContract ? (
                                  <Loader2 size={13} className="spin" />
                                ) : (
                                  <Printer size={13} />
                                )}
                                <span>{tx('Contrat', 'Contract', 'العقد')}</span>
                              </button>
                            )}

                            {waUrl && (
                              <a
                                href={waUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="mh-icon-action wa"
                                title={tx('WhatsApp', 'WhatsApp', 'واتساب')}
                                aria-label={tx('WhatsApp', 'WhatsApp', 'واتساب')}
                              >
                                <MessageCircle size={14} />
                              </a>
                            )}

                            {isCancellable && (
                              <button
                                type="button"
                                className="mh-icon-action danger"
                                disabled={cancellingThis}
                                onClick={() => void cancelContract(c)}
                                title={tx('Annuler & libérer les dates', 'Cancel & free dates', 'إلغاء وتحرير التواريخ')}
                                aria-label={tx('Annuler', 'Cancel', 'إلغاء')}
                              >
                                {cancellingThis ? (
                                  <Loader2 size={14} className="spin" />
                                ) : (
                                  <Ban size={14} />
                                )}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Native Mobile Card List */}
          <div className="mh-res-mobile-list">
            {visibleContracts.length === 0 ? (
              <div className="mh-fin-empty-mobile">
                {filter === 'past'
                  ? tx('Aucune réservation passée.', 'No past reservations yet.', 'لا توجد حجوزات سابقة بعد.')
                  : tx(
                      'Aucune réservation trouvée pour ces filtres.',
                      'No reservations match these filters.',
                      'لا توجد حجوزات مطابقة للفلاتر الحالية.'
                    )}
              </div>
            ) : (
              shownContracts.map((c) => {
                const nights = computeNightsCount(c.startDate, c.endDate);
                const isSigned = c.status === 'signed';
                const isEnded = isContractPast(c, today);
                const isAirbnb = c.bookingSource === 'airbnb';
                const feeMad = isAirbnb ? c.platformFeeMad || 0 : 0;
                const netMad = getContractNetPayout(c);
                const loadingContract = loadingInspectId === c.id;
                const cancellingThis = cancellingId === c.id;
                const isCancellable = c.status === 'sent' || c.status === 'viewed';
                const waUrl = c.userPhone
                  ? buildWhatsAppUrl(
                      c.userPhone,
                      tx(
                        `Bonjour ${c.userName}, merci pour votre réservation MarrakechHost à ${c.propertyName} (${c.startDate} → ${c.endDate}).`,
                        `Hello ${c.userName}, thank you for your MarrakechHost reservation at ${c.propertyName} (${c.startDate} → ${c.endDate}).`,
                        `مرحبًا ${c.userName}، شكرًا لحجزك مع MarrakechHost في ${c.propertyName} (${c.startDate} → ${c.endDate}).`
                      )
                    )
                  : '';

                return (
                  <article
                    key={c.id}
                    className={`mh-fin-mcard mh-res-mcard ${isEnded ? 'is-ended' : ''} ${cancellingThis ? 'mh-item-deleting' : ''}`}
                  >
                    <div className="mh-fin-mcard-top">
                      <div style={{ minWidth: 0 }}>
                        <div className="mh-fin-mcard-name">{c.userName || '—'}</div>
                        <div className="mh-fin-mcard-meta">
                          {c.propertyName || '—'} · <span className="mono" dir="ltr">{getRefCode(c.id)}</span>
                        </div>
                      </div>
                      <div style={{ textAlign: 'end', flexShrink: 0 }}>
                        <div className="mh-fin-mcard-amount num" dir="ltr" style={{ color: '#059669' }}>
                          {formatMoney(netMad, cur, language)}
                        </div>
                        {feeMad > 0 && (
                          <div className="mh-fin-mcard-meta num">
                            {tx('Payé', 'Paid', 'المدفوع')} <span dir="ltr">{formatMoney(c.rentMad || 0, cur, language)}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="mh-res-mcard-chips">
                      {renderStatusPill(c)}
                      <span className={`mh-channel-pill ${isAirbnb ? 'airbnb' : 'direct'}`}>
                        {isAirbnb ? 'Airbnb' : tx('Direct', 'Direct', 'مباشر')}
                      </span>
                      <span className="mh-res-date-chip" dir="ltr">
                        {c.startDate ? formatDate(c.startDate, language) : '—'}
                        {c.endDate ? ` → ${formatDate(c.endDate, language)}` : ''}
                        {nights > 0 ? ` · ${nights}n` : ''}
                      </span>
                      <span className="mh-res-date-chip">
                        <Users size={11} />
                        {Math.max(1, c.guestsCount ?? 1)}
                      </span>
                    </div>

                    <div className="mh-res-mcard-foot">
                      <span className="mh-fin-mcard-meta" dir="ltr" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {c.userPhone || c.userEmail || '—'}
                      </span>
                      <div className="mh-res-actions">
                        <button
                          type="button"
                          className="mh-icon-action eye"
                          onClick={() => void openDetails(c)}
                          title={tx('Voir tous les détails', 'View all details', 'عرض جميع التفاصيل')}
                          aria-label={tx('Voir tous les détails', 'View all details', 'عرض جميع التفاصيل')}
                        >
                          <Eye size={15} />
                        </button>
                        {isSigned && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            style={{ height: 32, padding: '0 10px' }}
                            disabled={loadingContract}
                            onClick={() => void openContractModal(c)}
                          >
                            {loadingContract ? (
                              <Loader2 size={13} className="spin" />
                            ) : (
                              <Printer size={13} />
                            )}
                            <span>{tx('Contrat', 'Contract', 'العقد')}</span>
                          </button>
                        )}
                        {waUrl && (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mh-icon-action wa"
                            title={tx('WhatsApp', 'WhatsApp', 'واتساب')}
                            aria-label={tx('WhatsApp', 'WhatsApp', 'واتساب')}
                          >
                            <MessageCircle size={14} />
                          </a>
                        )}
                        {isCancellable && (
                          <button
                            type="button"
                            className="mh-icon-action danger"
                            disabled={cancellingThis}
                            onClick={() => void cancelContract(c)}
                            title={tx('Annuler & libérer les dates', 'Cancel & free dates', 'إلغاء وتحرير التواريخ')}
                            aria-label={tx('Annuler', 'Cancel', 'إلغاء')}
                          >
                            {cancellingThis ? (
                              <Loader2 size={14} className="spin" />
                            ) : (
                              <Ban size={14} />
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })
            )}
          </div>
          <LoadMoreBar
            shown={shownContracts.length}
            total={visibleContracts.length}
            step={RES_PAGE_SIZE}
            fr={fr}
            language={language}
            onMore={() => bumpResLimit('contracts', RES_PAGE_SIZE)}
            onReset={() => bumpResLimit('contracts', 'reset')}
          />
        </section>
      )}

      {/* Website Reservation Requests */}
      {(filter !== 'past' || visibleRequests.length > 0) && (
      <section className="card" style={{ overflow: 'hidden' }}>
        <div className="mh-card-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Sparkles size={15} color="#0ea5e9" />
            <strong>
              {tx('Demandes depuis le site', 'Website Requests', 'طلبات الموقع')} ({visibleRequests.length})
            </strong>
          </div>
          <span className="mh-res-head-hint">
            {tx(
              'Confirmez la demande puis envoyez le contrat officiel.',
              'Confirm the request, then send the official contract.',
              'أكّد الطلب ثم أرسل العقد الرسمي.'
            )}
          </span>
        </div>

        <div className="mh-clean-table-wrap mh-res-table-desktop">
          <table className="mh-clean-table">
            <thead>
              <tr>
                <th>{tx('Client', 'Guest', 'الضيف')}</th>
                <th>{tx('Logement', 'Property', 'العقار')}</th>
                <th>{tx('Dates', 'Dates', 'التواريخ')}</th>
                <th>{tx('Statut', 'Status', 'الحالة')}</th>
                <th className="text-right">{tx('Montant', 'Amount', 'المبلغ')}</th>
                <th className="text-right">{tx('Actions', 'Actions', 'إجراءات')}</th>
              </tr>
            </thead>
            <tbody>
              {visibleRequests.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                    {tx('Aucune demande site.', 'No website requests.', 'لا توجد طلبات من الموقع.')}
                  </td>
                </tr>
              ) : (
                shownRequests.map((r) => {
                  const busy = updatingReqId === r.id;
                  const ended = isReservationRequestPast(r, today);
                  return (
                    <tr
                      key={r.id}
                      className={[busy ? 'mh-item-busy' : '', ended ? 'mh-row-ended' : ''].filter(Boolean).join(' ') || undefined}
                    >
                      <td>
                        <div className="mh-res-primary">{r.userName}</div>
                        <div className="mh-res-sub" dir="ltr">{r.userEmail}</div>
                      </td>
                      <td>
                        <div className="mh-res-primary">{r.propertyName}</div>
                        <div className="mh-res-sub">
                          {resTypeLabel(r.reservationType)} · {r.guests} {tx('pers.', 'guests', 'ضيوف')}
                        </div>
                      </td>
                      <td style={{ whiteSpace: 'nowrap', fontSize: 13, fontWeight: 500 }} dir="ltr">
                        {formatDate(r.checkIn, language)}
                        {r.checkOut ? ` → ${formatDate(r.checkOut, language)}` : ''}
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        {ended ? (
                          <span className="badge mh-badge-ended">
                            <CheckCircle2 size={11} />
                            {tx('Terminé', 'Ended', 'منتهٍ')}
                          </span>
                        ) : (
                          <span
                            className={`badge ${
                              r.status === 'confirmed'
                                ? 'badge-success'
                                : r.status === 'cancelled'
                                  ? 'badge-danger'
                                  : 'badge-warning'
                            }`}
                          >
                            {reqStatusLabel(r.status)}
                          </span>
                        )}
                      </td>
                      <td className="text-right num" dir="ltr" style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>
                        {r.amountMad > 0 ? formatMoney(r.amountMad, cur, language) : '—'}
                      </td>
                      <td className="text-right" style={{ whiteSpace: 'nowrap' }}>
                        <div className="mh-res-actions">
                          <button
                            type="button"
                            className="mh-icon-action eye"
                            onClick={() => setDetailRequest(r)}
                            title={tx('Voir détails', 'View details', 'عرض التفاصيل')}
                            aria-label={tx('Voir détails', 'View details', 'عرض التفاصيل')}
                          >
                            <Eye size={15} />
                          </button>
                          {r.status !== 'confirmed' && (
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              style={{ height: 32 }}
                              disabled={busy}
                              onClick={() => void handleReqStatus(r.id, 'confirmed')}
                            >
                              {busy ? <Loader2 size={12} className="spin" /> : <Check size={12} />}
                              <span>{tx('Confirmer', 'Confirm', 'تأكيد')}</span>
                            </button>
                          )}
                          {r.status !== 'cancelled' && (
                            <button
                              type="button"
                              className="mh-icon-action danger"
                              disabled={busy}
                              onClick={() => void handleReqStatus(r.id, 'cancelled')}
                              title={tx('Annuler', 'Cancel', 'إلغاء')}
                              aria-label={tx('Annuler', 'Cancel', 'إلغاء')}
                            >
                              <Ban size={14} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Native Mobile Card List for Website Requests */}
        <div className="mh-res-mobile-list">
          {visibleRequests.length === 0 ? (
            <div className="mh-fin-empty-mobile">
              {tx('Aucune demande site.', 'No website requests.', 'لا توجد طلبات من الموقع.')}
            </div>
          ) : (
            shownRequests.map((r) => {
              const busy = updatingReqId === r.id;
              const ended = isReservationRequestPast(r, today);
              return (
                <article
                  key={r.id}
                  className={`mh-fin-mcard mh-res-mcard ${ended ? 'is-ended' : ''} ${busy ? 'mh-item-busy' : ''}`}
                >
                  <div className="mh-fin-mcard-top">
                    <div style={{ minWidth: 0 }}>
                      <div className="mh-fin-mcard-name">{r.userName}</div>
                      <div className="mh-fin-mcard-meta">
                        {r.propertyName} · {resTypeLabel(r.reservationType)}
                      </div>
                    </div>
                    <div className="mh-fin-mcard-amount num" dir="ltr">
                      {r.amountMad > 0 ? formatMoney(r.amountMad, cur, language) : '—'}
                    </div>
                  </div>
                  <div className="mh-res-mcard-chips">
                    {ended ? (
                      <span className="badge mh-badge-ended">
                        <CheckCircle2 size={11} />
                        {tx('Terminé', 'Ended', 'منتهٍ')}
                      </span>
                    ) : (
                      <span
                        className={`badge ${
                          r.status === 'confirmed'
                            ? 'badge-success'
                            : r.status === 'cancelled'
                              ? 'badge-danger'
                              : 'badge-warning'
                        }`}
                      >
                        {reqStatusLabel(r.status)}
                      </span>
                    )}
                    <span className="mh-res-date-chip" dir="ltr">
                      {formatDate(r.checkIn, language)}
                      {r.checkOut ? ` → ${formatDate(r.checkOut, language)}` : ''}
                    </span>
                    <span className="mh-res-date-chip">
                      <Users size={11} />
                      {r.guests}
                    </span>
                  </div>
                  <div className="mh-res-mcard-foot">
                    <span className="mh-fin-mcard-meta" dir="ltr" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {r.userEmail}
                    </span>
                    <div className="mh-res-actions">
                      <button
                        type="button"
                        className="mh-icon-action eye"
                        onClick={() => setDetailRequest(r)}
                        title={tx('Voir détails', 'View details', 'عرض التفاصيل')}
                        aria-label={tx('Voir détails', 'View details', 'عرض التفاصيل')}
                      >
                        <Eye size={15} />
                      </button>
                      {r.status !== 'confirmed' && (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          style={{ height: 32 }}
                          disabled={busy}
                          onClick={() => void handleReqStatus(r.id, 'confirmed')}
                        >
                          {busy ? <Loader2 size={12} className="spin" /> : <Check size={12} />}
                          <span>{tx('Confirmer', 'Confirm', 'تأكيد')}</span>
                        </button>
                      )}
                      {r.status !== 'cancelled' && (
                        <button
                          type="button"
                          className="mh-icon-action danger"
                          disabled={busy}
                          onClick={() => void handleReqStatus(r.id, 'cancelled')}
                          title={tx('Annuler', 'Cancel', 'إلغاء')}
                          aria-label={tx('Annuler', 'Cancel', 'إلغاء')}
                        >
                          <Ban size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>
        <LoadMoreBar
          shown={shownRequests.length}
          total={visibleRequests.length}
          step={RES_PAGE_SIZE}
          fr={fr}
          language={language}
          onMore={() => bumpResLimit('requests', RES_PAGE_SIZE)}
          onReset={() => bumpResLimit('requests', 'reset')}
        />
      </section>
      )}

      {/* EYE MODAL — Full Reservation Details (Contract-backed) */}
      {detailContract && (() => {
        const c = detailContract;
        const nights = computeNightsCount(c.startDate, c.endDate);
        const isSigned = c.status === 'signed';
        const rules = c.houseRules ?? [];
        const loadingFull = detailLoadingId === c.id;
        const waUrl = c.userPhone
          ? buildWhatsAppUrl(
              c.userPhone,
              tx(
                `Bonjour ${c.userName}, concernant votre réservation MarrakechHost à ${c.propertyName} (${c.startDate} → ${c.endDate}).`,
                `Hello ${c.userName}, regarding your MarrakechHost reservation at ${c.propertyName} (${c.startDate} → ${c.endDate}).`,
                `مرحبًا ${c.userName}، بخصوص حجزك مع MarrakechHost في ${c.propertyName} (${c.startDate} → ${c.endDate}).`
              )
            )
          : '';

        return (
          <div className="modal-backdrop" onClick={() => setDetailContract(null)}>
            <div
              className="modal-dialog wide mh-contract-modal-dialog"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="modal-header">
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <h2 style={{ margin: 0 }}>{c.propertyName || c.title}</h2>
                    {renderStatusPill(c)}
                    {loadingFull && <Loader2 size={14} className="spin" color="#64748b" />}
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 3 }}>
                    <span className="mono" dir="ltr">{getRefCode(c.id)}</span> · {c.title} ·{' '}
                    {getContractTypeLabel(c.contractType, language)}
                  </div>
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setDetailContract(null)}
                  aria-label={tx('Fermer', 'Close', 'إغلاق')}
                >
                  <X size={16} />
                </button>
              </div>

              <div className="mh-modal-scroll">
                {/* Key Stay Strip */}
                <div className="mh-detail-stats">
                  <div className="mh-detail-stat">
                    <span>{tx('Arrivée', 'Check-in', 'الوصول')}</span>
                    <strong>{c.startDate ? formatDate(c.startDate, language) : '—'}</strong>
                  </div>
                  <div className="mh-detail-stat">
                    <span>{tx('Départ', 'Check-out', 'المغادرة')}</span>
                    <strong>{c.endDate ? formatDate(c.endDate, language) : '—'}</strong>
                  </div>
                  <div className="mh-detail-stat">
                    <span>{tx('Durée · Voyageurs', 'Stay · Guests', 'المدة · الضيوف')}</span>
                    <strong>
                      {nights > 0
                        ? `${nights} ${tx(nights > 1 ? 'nuits' : 'nuit', nights > 1 ? 'nights' : 'night', nights === 1 ? 'ليلة' : 'ليالٍ')}`
                        : '—'}
                      {` · ${Math.max(1, c.guestsCount ?? 1)} ${tx('pers.', (c.guestsCount ?? 1) > 1 ? 'guests' : 'guest', 'ضيوف')}`}
                    </strong>
                  </div>
                  <div className="mh-detail-stat">
                    <span>{tx('Caution', 'Deposit', 'الضمان المالي')}</span>
                    <strong className="num" dir={(c.depositMad ?? 0) > 0 ? 'ltr' : undefined}>
                      {(c.depositMad ?? 0) > 0
                        ? formatMoney(c.depositMad, cur, language)
                        : tx('Aucune', 'None', 'لا يوجد')}
                    </strong>
                  </div>
                </div>

                {/* Private Host Payout Editor */}
                <div style={{ marginBottom: 14 }}>{renderPayoutEditor(c)}</div>

                {/* Guest + Property Cards */}
                <div className="mh-detail-grid">
                  <div className="mh-detail-card">
                    <div className="mh-detail-card-title">
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <User size={13} />
                        {tx('Voyageur', 'Guest Info', 'بيانات الضيف')}
                      </span>
                      {waUrl && (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{ color: '#16a34a', fontSize: 11.5, textDecoration: 'none', textTransform: 'none', letterSpacing: 0 }}
                        >
                          {tx('WhatsApp ↗', 'WhatsApp ↗', 'واتساب ↗')}
                        </a>
                      )}
                    </div>
                    <div className="mh-detail-kv">
                      <span>{tx('Nom complet', 'Full name', 'الاسم الكامل')}</span>
                      <strong>{c.userName || '—'}</strong>
                    </div>
                    <div className="mh-detail-kv">
                      <span>{tx('Téléphone', 'Phone', 'الهاتف')}</span>
                      <strong className="mono" dir="ltr">{c.userPhone || '—'}</strong>
                    </div>
                    <div className="mh-detail-kv">
                      <span>{tx('Email', 'Email', 'البريد الإلكتروني')}</span>
                      <strong dir="ltr">{c.userEmail || '—'}</strong>
                    </div>
                    {(c.guestDob || c.kycDob) && (
                      <div className="mh-detail-kv">
                        <span>{tx('Naissance', 'Date of birth', 'تاريخ الميلاد')}</span>
                        <strong dir="ltr">{c.kycDob || c.guestDob}</strong>
                      </div>
                    )}
                    {c.kycNationality && (
                      <div className="mh-detail-kv">
                        <span>{tx('Nationalité', 'Nationality', 'الجنسية')}</span>
                        <strong>{c.kycNationality}</strong>
                      </div>
                    )}
                  </div>

                  <div className="mh-detail-card">
                    <div className="mh-detail-card-title">
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <ShieldCheck size={13} />
                        {tx('Identité & KYC', 'Identity & KYC', 'الهوية والتحقق KYC')}
                      </span>
                      <span
                        className={`badge ${
                          c.kycStatus === 'approved'
                            ? 'badge-success'
                            : c.kycStatus === 'review'
                              ? 'badge-warning'
                              : c.kycStatus === 'declined'
                                ? 'badge-danger'
                                : 'badge-neutral'
                        }`}
                      >
                        {kycStatusLabel(c.kycStatus)}
                      </span>
                    </div>
                    <div className="mh-detail-kv">
                      <span>{tx('Pièce', 'Document', 'الوثيقة')}</span>
                      <strong className="mono" dir="ltr">
                        {(c.guestIdType || c.kycDocType || 'CIN').toUpperCase()} ·{' '}
                        {c.guestIdNumber || c.guestIdNumberMasked || c.kycDocNumberMasked || '—'}
                      </strong>
                    </div>
                    {c.kycVerifiedName && (() => {
                      const idCmp = compareContractIdentity(c);
                      return (
                        <>
                          <div className="mh-detail-kv">
                            <span>{tx('Nom vérifié (CNIE)', 'ID name (OCR)', 'الاسم المطابق للهوية')}</span>
                            <strong>{c.kycVerifiedName}</strong>
                          </div>
                          {idCmp.hasMismatch && (
                            <div
                              style={{
                                marginTop: 6,
                                padding: '7px 9px',
                                borderRadius: 8,
                                background: 'rgba(220, 38, 38, 0.1)',
                                border: '1px solid rgba(220, 38, 38, 0.35)',
                                color: '#b91c1c',
                                fontSize: 11.8,
                                fontWeight: 700,
                                display: 'flex',
                                alignItems: 'flex-start',
                                gap: 6,
                              }}
                            >
                              <AlertTriangle size={13} style={{ flexShrink: 0, marginTop: 1 }} />
                              <span>
                                {tx(
                                  `Écart détecté — Saisi : « ${idCmp.typedName} » vs Pièce : « ${idCmp.verifiedName} »${idCmp.dobStatus === 'mismatch' ? ` · Date : ${idCmp.typedDob} vs ${idCmp.verifiedDob}` : ''}`,
                                  `Mismatch — Typed: "${idCmp.typedName}" vs ID: "${idCmp.verifiedName}"${idCmp.dobStatus === 'mismatch' ? ` · DOB: ${idCmp.typedDob} vs ${idCmp.verifiedDob}` : ''}`,
                                  `عدم تطابق — المُدخل: «${idCmp.typedName}» مقابل الوثيقة: «${idCmp.verifiedName}»${idCmp.dobStatus === 'mismatch' ? ` · الميلاد: ${idCmp.typedDob} مقابل ${idCmp.verifiedDob}` : ''}`
                                )}
                              </span>
                            </div>
                          )}
                          {!idCmp.hasMismatch && idCmp.hasPartial && (
                            <div
                              style={{
                                marginTop: 6,
                                padding: '6px 9px',
                                borderRadius: 8,
                                background: 'rgba(245, 158, 11, 0.12)',
                                border: '1px solid rgba(217, 119, 6, 0.35)',
                                color: '#92400e',
                                fontSize: 11.6,
                                fontWeight: 700,
                              }}
                            >
                              {tx(
                                `Orthographe proche : « ${idCmp.typedName} » / « ${idCmp.verifiedName} »`,
                                `Close spelling: "${idCmp.typedName}" / "${idCmp.verifiedName}"`,
                                `تطابق إملائي قريب: «${idCmp.typedName}» / «${idCmp.verifiedName}»`
                              )}
                            </div>
                          )}
                        </>
                      );
                    })()}
                    {typeof c.kycFaceMatch === 'number' && (
                      <div className="mh-detail-kv">
                        <span>{tx('Correspondance visage', 'Face match', 'مطابقة الوجه')}</span>
                        <strong dir="ltr">{Math.round(c.kycFaceMatch <= 1 ? c.kycFaceMatch * 100 : c.kycFaceMatch)}%</strong>
                      </div>
                    )}
                    {c.kycExpiry && (
                      <div className="mh-detail-kv">
                        <span>{tx('Expiration', 'Expiry', 'تاريخ الانتهاء')}</span>
                        <strong dir="ltr">{c.kycExpiry}</strong>
                      </div>
                    )}
                    <div className="mh-detail-kv">
                      <span>{tx('Signature', 'Signature', 'التوقيع')}</span>
                      <strong style={{ color: c.hasSignature || isSigned ? '#059669' : 'var(--text-muted)' }}>
                        {isSigned || c.hasSignature
                          ? tx('Signé électroniquement', 'Electronically signed', 'موقّع إلكترونيًا')
                          : tx('Pas encore signé', 'Not signed yet', 'لم يُوقَّع بعد')}
                      </strong>
                    </div>
                  </div>
                </div>

                {/* Accompanying Guests (Fiche de police — Law 80-14, Admin Unmasked View) */}
                {(c.guestsCount ?? 1) > 1 && (() => {
                  const list = c.coGuests ?? [];
                  const minorCount = Math.max(
                    Math.max(0, Math.min((c.guestsCount ?? 1) - 1, c.childrenCount ?? 0)),
                    list.filter((g) => g.isMinor || g.idType === 'minor').length
                  );
                  return (
                  <div className="mh-detail-card" style={{ marginBottom: 14 }}>
                    <div className="mh-detail-card-title">
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <Users size={13} />
                        {tx(
                          `Accompagnants déclarés (${list.length} / ${(c.guestsCount ?? 1) - 1})${minorCount > 0 ? ` · ${minorCount} enfant${minorCount > 1 ? 's' : ''} < 18` : ''} · Fiche de police`,
                          `Accompanying Guests (${list.length} / ${(c.guestsCount ?? 1) - 1})${minorCount > 0 ? ` · ${minorCount} minor${minorCount > 1 ? 's' : ''} < 18` : ''} · Police Form`,
                          `المرافقون المصرّح بهم (${list.length} / ${(c.guestsCount ?? 1) - 1})${minorCount > 0 ? ` · ${minorCount} قاصر دون 18` : ''} · بطاقة الشرطة`
                        )}
                      </span>
                      {list.length > 0 && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          style={{ padding: '2px 8px', fontSize: 11, textTransform: 'none', letterSpacing: 0 }}
                          onClick={() => {
                            const lines = [
                              `${c.propertyName} (${c.startDate} → ${c.endDate}) — ${c.guestsCount} voyageurs${minorCount > 0 ? ` (dont ${minorCount} enfant${minorCount > 1 ? 's' : ''} < 18 ans)` : ''}`,
                              `1. ${c.userName} | ${c.kycNationality || '—'} | ${c.kycDob || c.guestDob || '—'} | ${(c.guestIdType || c.kycDocType || 'CIN').toUpperCase()} ${c.guestIdNumber || c.guestIdNumberMasked || c.kycDocNumberMasked || '—'}`,
                              ...list.map((g, i) =>
                                g.isMinor || g.idType === 'minor'
                                  ? `${i + 2}. ${g.fullName} | ${g.nationality || '—'} | ${g.dob || '—'} | ENFANT (< 18 ans) — sans pièce (${g.guardianConfirmed ? 'parent/tuteur confirmé' : 'à vérifier'})`
                                  : `${i + 2}. ${g.fullName} | ${g.nationality || '—'} | ${g.dob || '—'} | ${(g.idType || 'cin').toUpperCase()} ${g.idNumber || '—'}${g.transactionId ? ` [ID Analyzer: ${g.transactionId}]` : ''}`
                              ),
                            ];
                            void navigator.clipboard?.writeText(lines.join('\n'));
                            toast.notify('ok', tx('Fiche copiée !', 'Guest list copied!', 'تم نسخ قائمة المرافقين!'));
                          }}
                        >
                          <Copy size={11} />
                          <span>{tx('Copier fiche', 'Copy list', 'نسخ القائمة')}</span>
                        </button>
                      )}
                    </div>
                    {list.length === 0 ? (
                      <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                        {tx(
                          'Pas encore renseignés par le client. À vérifier avec les pièces originales à l’arrivée.',
                          'Not yet submitted by the guest. Verify original IDs at check-in.',
                          'لم يُدخَل المرافقون بعد من طرف الضيف. يُرجى التحقّق من الوثائق الأصلية عند الوصول.'
                        )}
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {list.map((g, idx) => {
                          const isMinor = Boolean(g.isMinor || g.idType === 'minor');
                          return (
                          <div
                            key={`${g.fullName}-${idx}`}
                            style={{
                              display: 'grid',
                              gridTemplateColumns: '1.6fr 1fr 0.9fr 1.2fr',
                              gap: 8,
                              padding: '8px 10px',
                              borderRadius: 10,
                              background: 'var(--bg-subtle)',
                              fontSize: 12.5,
                              alignItems: 'center',
                            }}
                          >
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                              <strong>
                                #{idx + 2}{' '}
                                {g.fullName ||
                                  (g.transactionId || g.archivedAt
                                    ? tx('Pièce archivée (à vérifier)', 'Archived ID (to review)', 'وثيقة مؤرشفة (للمراجعة)')
                                    : '—')}
                              </strong>
                              {isMinor ? (
                                <span
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 4,
                                    width: 'fit-content',
                                    fontSize: 10.5,
                                    fontWeight: 700,
                                    color: '#0369a1',
                                    background: 'rgba(14, 165, 233, 0.14)',
                                    padding: '1px 6px',
                                    borderRadius: 999,
                                  }}
                                >
                                  <span>
                                    {tx(
                                      `Enfant < 18 ans${g.guardianConfirmed ? ' · parent/tuteur confirmé' : ''}`,
                                      `Minor < 18${g.guardianConfirmed ? ' · guardian confirmed' : ''}`,
                                      `قاصر أقل من 18 سنة${g.guardianConfirmed ? ' · ولي الأمر مؤكّد' : ''}`
                                    )}
                                  </span>
                                </span>
                              ) : g.transactionId ? (
                                <span
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 4,
                                    width: 'fit-content',
                                    fontSize: 10.5,
                                    fontWeight: 700,
                                    color: '#047857',
                                    background: 'rgba(16, 185, 129, 0.12)',
                                    padding: '1px 6px',
                                    borderRadius: 999,
                                  }}
                                  title={`ID Analyzer Vault: ${g.transactionId}`}
                                >
                                  <ShieldCheck size={10} />
                                  <span className="mono" dir="ltr">ID Analyzer · {g.transactionId.slice(0, 10)}</span>
                                </span>
                              ) : null}
                            </div>
                            <span style={{ color: 'var(--text-secondary)' }}>{g.nationality || '—'}</span>
                            <span className="mono" dir="ltr" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                              {g.dob || '—'}
                            </span>
                            <span className="mono" dir={isMinor ? undefined : 'ltr'} style={{ fontWeight: 700, textAlign: 'end', color: isMinor ? '#0369a1' : undefined }}>
                              {isMinor
                                ? tx('Sans pièce', 'No ID', 'بدون وثيقة')
                                : `${(g.idType || 'cin').toUpperCase()} · ${g.idNumber || '—'}`}
                            </span>
                          </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                  );
                })()}

                {/* Location & Address Card */}
                {(c.propertyAddress || c.propertyGoogleMapsUrl) && (
                  <div className="mh-detail-card" style={{ marginBottom: 14 }}>
                    <div className="mh-detail-card-title">
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <MapPin size={13} />
                        {tx('Localisation du logement', 'Property Location', 'موقع العقار')}
                      </span>
                      {c.propertyGoogleMapsUrl && (
                        <a
                          href={c.propertyGoogleMapsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5, color: '#e00b41', textDecoration: 'none', textTransform: 'none', letterSpacing: 0 }}
                        >
                          {tx('Google Maps', 'Google Maps', 'خرائط Google')} <ExternalLink size={11} />
                        </a>
                      )}
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--text-primary)' }}>
                      {c.propertyAddress || '—'}
                    </div>
                  </div>
                )}

                {/* House Rules & Consent */}
                <div className="mh-detail-card" style={{ marginBottom: 14 }}>
                  <div className="mh-detail-card-title">
                    <span>{tx('Règlement intérieur & consentements', 'House Rules & Consents', 'القانون الداخلي والموافقات')}</span>
                    <span className={`badge ${c.houseRulesAccepted ? 'badge-success' : c.status === 'declined' ? 'badge-danger' : 'badge-neutral'}`}>
                      {c.houseRulesAccepted
                        ? tx('Accepté', 'Accepted', 'مقبول')
                        : c.status === 'declined'
                          ? tx('Refusé', 'Declined', 'مرفوض')
                          : tx('En attente', 'Pending', 'قيد الانتظار')}
                    </span>
                  </div>
                  {rules.length > 0 ? (
                    <ul className="mh-detail-rules">
                      {rules.map((rule) => (
                        <li key={rule.id}>
                          <Check size={12} color={c.houseRulesAccepted ? '#059669' : '#94a3b8'} />
                          <span>{tx(rule.titleFr, rule.titleEn, rule.titleAr || rule.titleFr)}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                      {tx('Aucune règle spécifique jointe.', 'No specific rules attached.', 'لا توجد قواعد إضافية مرفقة.')}
                    </div>
                  )}
                  {c.customHouseRules && (
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)', padding: '8px 10px', borderRadius: 8, background: 'var(--bg-subtle)' }}>
                      {c.customHouseRules}
                    </div>
                  )}
                  {c.declineReason && (
                    <div style={{ fontSize: 12, color: '#b91c1c', padding: '8px 10px', borderRadius: 8, background: 'rgba(220,38,38,0.08)' }}>
                      <strong>{tx('Motif de refus :', 'Decline reason:', 'سبب الرفض:')}</strong> {c.declineReason}
                    </div>
                  )}
                </div>

                {/* Timeline */}
                <div className="mh-detail-card">
                  <div className="mh-detail-card-title">
                    <span>{tx('Historique', 'Timeline', 'السجل الزمني')}</span>
                  </div>
                  <div className="mh-detail-kv">
                    <span>{tx('Contrat envoyé', 'Contract sent', 'إرسال العقد')}</span>
                    <strong dir="ltr">{c.sentAt ? new Date(c.sentAt).toLocaleString(locale) : '—'}</strong>
                  </div>
                  {c.viewedAt && (
                    <div className="mh-detail-kv">
                      <span>{tx('Ouvert par le client', 'Opened by guest', 'فتح العقد من طرف الضيف')}</span>
                      <strong dir="ltr">{new Date(c.viewedAt).toLocaleString(locale)}</strong>
                    </div>
                  )}
                  {c.kycVerifiedAt && (
                    <div className="mh-detail-kv">
                      <span>{tx('KYC vérifié', 'KYC verified', 'التحقق من الهوية KYC')}</span>
                      <strong dir="ltr">{new Date(c.kycVerifiedAt).toLocaleString(locale)}</strong>
                    </div>
                  )}
                  {c.signedAt && (
                    <div className="mh-detail-kv">
                      <span>{tx('Signé le', 'Signed on', 'تاريخ التوقيع')}</span>
                      <strong dir="ltr" style={{ color: '#059669' }}>
                        {new Date(c.signedAt).toLocaleString(locale)}
                      </strong>
                    </div>
                  )}
                </div>
              </div>

              <div className="modal-footer" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {(c.status === 'sent' || c.status === 'viewed') && (
                    <button
                      type="button"
                      className="btn btn-danger-soft btn-sm"
                      disabled={cancellingId === c.id}
                      onClick={() => void cancelContract(c)}
                    >
                      {cancellingId === c.id ? <Loader2 size={13} className="spin" /> : <Ban size={13} />}
                      <span>{tx('Annuler & libérer dates', 'Cancel & free dates', 'إلغاء وتحرير التواريخ')}</span>
                    </button>
                  )}
                  {waUrl && (
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-whatsapp btn-sm"
                    >
                      <MessageCircle size={13} />
                      <span>{tx('WhatsApp', 'WhatsApp', 'واتساب')}</span>
                    </a>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  {isSigned && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => void openContractModal(c)}
                    >
                      <Printer size={13} />
                      <span>{tx('Voir / Imprimer le contrat', 'View / Print Contract', 'عرض / طباعة العقد')}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setDetailContract(null)}
                  >
                    {tx('Fermer', 'Close', 'إغلاق')}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* EYE MODAL — Website Reservation Request Details */}
      {detailRequest && (
        <div className="modal-backdrop" onClick={() => setDetailRequest(null)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h2 style={{ margin: 0 }}>{detailRequest.propertyName}</h2>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                  {resTypeLabel(detailRequest.reservationType)} · {detailRequest.userName}
                </div>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setDetailRequest(null)}
                aria-label={tx('Fermer', 'Close', 'إغلاق')}
              >
                <X size={16} />
              </button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="mh-detail-kv">
                <span>{tx('Client', 'Guest', 'الضيف')}</span>
                <strong>{detailRequest.userName}</strong>
              </div>
              <div className="mh-detail-kv">
                <span>{tx('Email', 'Email', 'البريد الإلكتروني')}</span>
                <strong dir="ltr">{detailRequest.userEmail}</strong>
              </div>
              <div className="mh-detail-kv">
                <span>{tx('Dates', 'Dates', 'التواريخ')}</span>
                <strong dir="ltr">
                  {formatDate(detailRequest.checkIn, language)}
                  {detailRequest.checkOut ? ` → ${formatDate(detailRequest.checkOut, language)}` : ''}
                </strong>
              </div>
              <div className="mh-detail-kv">
                <span>{tx('Voyageurs', 'Guests', 'الضيوف')}</span>
                <strong>{detailRequest.guests}</strong>
              </div>
              <div className="mh-detail-kv">
                <span>{tx('Montant', 'Amount', 'المبلغ')}</span>
                <strong className="num" dir="ltr">
                  {detailRequest.amountMad > 0 ? formatMoney(detailRequest.amountMad, cur, language) : '—'}
                </strong>
              </div>
              <div className="mh-detail-kv">
                <span>{tx('Statut', 'Status', 'الحالة')}</span>
                <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  {isReservationRequestPast(detailRequest, today) ? (
                    <span className="badge mh-badge-ended">
                      <CheckCircle2 size={11} />
                      {tx('Terminé', 'Ended', 'منتهٍ')}
                    </span>
                  ) : null}
                  <span>{reqStatusLabel(detailRequest.status)}</span>
                </strong>
              </div>
              {detailRequest.notes && (
                <div style={{ padding: '10px 12px', borderRadius: 10, background: 'var(--bg-subtle)', fontSize: 12.5, color: 'var(--text-secondary)' }}>
                  <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 4 }}>
                    {tx('Notes du client', 'Guest notes', 'ملاحظات الضيف')}
                  </div>
                  {detailRequest.notes}
                </div>
              )}
              <div className="mh-detail-kv">
                <span>{tx('Créée le', 'Created', 'تاريخ الإنشاء')}</span>
                <strong dir="ltr">{new Date(detailRequest.createdAt).toLocaleString(locale)}</strong>
              </div>
            </div>
            <div className="modal-footer" style={{ justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', gap: 8 }}>
                {detailRequest.status !== 'confirmed' && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={updatingReqId === detailRequest.id}
                    onClick={() => void handleReqStatus(detailRequest.id, 'confirmed')}
                  >
                    <Check size={13} />
                    <span>{tx('Confirmer', 'Confirm', 'تأكيد')}</span>
                  </button>
                )}
                {detailRequest.status !== 'cancelled' && (
                  <button
                    type="button"
                    className="btn btn-danger-soft btn-sm"
                    disabled={updatingReqId === detailRequest.id}
                    onClick={() => void handleReqStatus(detailRequest.id, 'cancelled')}
                  >
                    <Ban size={13} />
                    <span>{tx('Annuler', 'Cancel', 'إلغاء')}</span>
                  </button>
                )}
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDetailRequest(null)}>
                {tx('Fermer', 'Close', 'إغلاق')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Signed Contract Inspect & Print Modal — FIXED VISIBLE SCROLLBAR */}
      {inspecting && (
        <div
          className="modal-backdrop"
          onClick={() => setInspecting(null)}
        >
          <div
            className="modal-dialog wide printable-document mh-contract-modal-dialog"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header no-print">
              <div style={{ minWidth: 0 }}>
                <h2 style={{ margin: 0 }}>{inspecting.title}</h2>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                  {inspecting.propertyName} · {inspecting.userName} ·{' '}
                  <span className="mono" dir="ltr">{getRefCode(inspecting.id)}</span>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                <PdfExportButton
                  targetSelector=".printable-document .legal-doc"
                  filename={`Contrat-${getRefCode(inspecting.id)}-${inspecting.userName || 'guest'}`}
                  title={inspecting.title}
                  label={tx('Imprimer / PDF', 'Print / Save PDF', 'طباعة / PDF')}
                  loadingLabel={tx('PDF...', 'PDF...', 'جارٍ PDF...')}
                />
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setInspecting(null)}
                  aria-label={tx('Fermer', 'Close', 'إغلاق')}
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            <div className="modal-body mh-modal-scroll">
              <div style={{ marginBottom: 14 }}>{renderPayoutEditor(inspecting)}</div>
              <LegalContractDocument
                contract={inspecting}
                platform={platformLegal}
                language={language}
                showRawIdDoc
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
