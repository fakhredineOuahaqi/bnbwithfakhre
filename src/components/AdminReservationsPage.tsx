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

function getContractTypeLabel(type: ClientContract['contractType'], fr: boolean): string {
  switch (type) {
    case 'villa_rental':
      return fr ? 'Location villa' : 'Villa rental';
    case 'private_room':
      return fr ? 'Chambre privée (partagé)' : 'Private room (shared)';
    case 'short_stay':
      return fr ? 'Courte durée' : 'Short stay';
    case 'long_term':
      return fr ? 'Longue durée' : 'Long term';
    case 'commercial':
      return fr ? 'Commercial' : 'Commercial';
    default:
      return fr ? 'Séjour' : 'Stay';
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
      toast.notify('err', fr ? 'Impossible de charger les détails.' : 'Could not load reservation details.');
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
      fr ? 'Mise à jour du revenu hôte...' : 'Updating host payout...',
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
      toast.update(tid, 'ok', fr ? 'Revenu hôte enregistré.' : 'Host payout saved.', {
        variant: 'update',
      });
      await onReload();
    } catch {
      toast.update(tid, 'err', fr ? 'Échec de mise à jour des frais.' : 'Failed to update payout.');
    } finally {
      setSavingFinancials(false);
    }
  };

  const cancelContract = async (c: ClientContract) => {
    setCancellingId(c.id);
    const tid = toast.loading(
      fr ? 'Annulation & libération des dates...' : 'Cancelling & freeing dates...',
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
        fr ? 'Réservation annulée — dates libérées.' : 'Reservation cancelled — dates freed.',
        { variant: 'delete' }
      );
      setDetailContract(null);
      await onReload();
    } catch {
      toast.update(tid, 'err', fr ? 'Échec de l’annulation.' : 'Failed to cancel reservation.');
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
            {fr ? 'En séjour' : 'In stay'}
          </span>
        );
      }
      if (phase === 'upcoming') {
        return (
          <span className="badge badge-info">
            <Clock size={11} />
            {fr ? 'Confirmée' : 'Confirmed'}
          </span>
        );
      }
      if (phase === 'completed') {
        return (
          <span className="badge mh-badge-ended">
            <CheckCircle2 size={11} />
            {fr ? 'Terminé' : 'Ended'}
          </span>
        );
      }
      return (
        <span className="badge badge-success">
          <CheckCircle2 size={11} />
          {fr ? 'Confirmée' : 'Confirmed'}
        </span>
      );
    }
    if ((c.status === 'viewed' || c.status === 'sent') && phase === 'completed') {
      return (
        <span className="badge mh-badge-ended expired">
          <Clock size={11} />
          {fr ? 'Expiré' : 'Ended'}
        </span>
      );
    }
    if (c.status === 'viewed') {
      return <span className="badge badge-warning">{fr ? 'Ouvert' : 'Opened'}</span>;
    }
    if (c.status === 'sent') {
      return <span className="badge badge-warning">{fr ? 'En attente' : 'Pending'}</span>;
    }
    if (c.status === 'declined') {
      return <span className="badge badge-danger">{fr ? 'Refusée' : 'Declined'}</span>;
    }
    return <span className="badge badge-danger">{fr ? 'Annulée' : 'Cancelled'}</span>;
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
              {fr ? 'Revenu hôte (privé)' : 'Host Payout (private)'}
            </strong>
            <div className="segmented" style={{ padding: 2 }}>
              <button
                type="button"
                className={editSource === 'direct' ? 'active' : ''}
                onClick={() => setEditSource('direct')}
              >
                Direct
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
            {fr ? 'Payé client' : 'Guest paid'}{' '}
            <strong>{formatMoney(preview.grossMad, cur, language)}</strong>
            {editSource === 'airbnb' && (
              <>
                {' · '}
                <span style={{ color: '#dc2626', fontWeight: 700 }}>
                  {fr ? 'Frais' : 'Fee'} -{formatMoney(preview.totalFeeMad, cur, language)}
                </span>
              </>
            )}
            {' · '}
            <span style={{ color: '#059669', fontWeight: 800 }}>
              {fr ? 'Net' : 'You earn'} {formatMoney(preview.netPayoutMad, cur, language)}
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
                className="input"
                style={{ width: 66, padding: '5px 8px', fontSize: 12 }}
                title={fr ? 'Frais hôte (%)' : 'Host fee (%)'}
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
                className="input"
                style={{ width: 58, padding: '5px 8px', fontSize: 12 }}
                title={fr ? 'TVA (%)' : 'VAT (%)'}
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
                className="input"
                style={{ width: 82, padding: '5px 8px', fontSize: 12 }}
                placeholder={String(preview.totalFeeMad)}
                title={fr ? 'Frais exacts (MAD)' : 'Exact fee (MAD)'}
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
            <span>{fr ? 'Enregistrer' : 'Save'}</span>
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
            <span>{fr ? 'RÉSERVATIONS' : 'RESERVATIONS'}</span>
          </div>
          <div className="mw-hero-controls">
            <select
              className="mw-hero-select"
              value={propertyFilter}
              onChange={(e) => setPropertyFilter(e.target.value)}
              aria-label={fr ? 'Filtrer par logement' : 'Filter by property'}
            >
              <option value="all">{fr ? 'Tous les logements' : 'All properties'}</option>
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
            <span>{fr ? 'Net hôte (privé)' : 'Net host payout'}</span>
            <span className="mh-fin-pill neutral" style={{ textTransform: 'none', letterSpacing: 0 }}>
              <Wallet size={10} />
              {fr ? 'Admin' : 'Private'}
            </span>
          </div>

          {(() => {
            const full = formatMoney(kpis.netMad, cur, language);
            const m = /^(.+?)\s+([A-Z€$£]+)$/.exec(full.trim());
            if (!m) return <h1 className="mw-hero-balance num">{full}</h1>;
            return (
              <h1 className="mw-hero-balance num">
                <span>{m[1]}</span>
                <small className="mw-hero-cur">{m[2]}</small>
              </h1>
            );
          })()}

          <div className="mw-hero-sub">
            <span className="mh-fin-pill ok">
              <CheckCircle2 size={11} />
              {kpis.confirmedCount}{' '}
              {fr
                ? kpis.confirmedCount > 1
                  ? 'confirmées'
                  : 'confirmée'
                : 'confirmed'}
            </span>
            {kpis.pendingCount > 0 && (
              <button
                type="button"
                className="mw-hero-pending mh-res-chip-btn"
                onClick={() => setFilter('pending')}
              >
                <Clock size={11} />
                {kpis.pendingCount} {fr ? 'en attente' : 'pending'}
              </button>
            )}
            {kpis.requestsCount > 0 && (
              <button
                type="button"
                className="mh-fin-pill neutral mh-res-chip-btn"
                onClick={() => setFilter('requests')}
              >
                <Sparkles size={11} />
                {kpis.requestsCount} {fr ? 'demande(s) site' : 'site req.'}
              </button>
            )}
            {kpis.pastCount > 0 && (
              <button
                type="button"
                className="mh-fin-pill neutral mh-res-chip-btn"
                onClick={() => setFilter('past')}
              >
                <CheckCircle2 size={11} />
                {kpis.pastCount} {fr ? (kpis.pastCount > 1 ? 'passées' : 'passée') : 'past'}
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
            <span className="mw-hero-kpi-lbl">{fr ? 'Confirmées' : 'Confirmed'}</span>
            <strong className="num" style={{ color: kpis.confirmedCount > 0 ? '#6ee7b7' : 'rgba(248,250,252,0.82)' }}>
              {kpis.confirmedCount}
            </strong>
            <small>
              {kpis.pendingCount} {fr ? 'en attente' : 'pending'}
            </small>
          </div>
          <div className="mh-fin-kpi">
            <span className="mw-hero-kpi-lbl">{fr ? 'En séjour' : 'In stay'}</span>
            <strong className="num">{kpis.inStay}</strong>
            <small>{fr ? 'Voyageurs présents' : 'Active stays'}</small>
          </div>
          <div className="mh-fin-kpi">
            <span className="mw-hero-kpi-lbl">{fr ? 'À venir' : 'Upcoming'}</span>
            <strong className="num">{kpis.upcoming}</strong>
            <small>{fr ? 'Dates bloquées' : 'Dates blocked'}</small>
          </div>
          <div className="mh-fin-kpi">
            <span className="mw-hero-kpi-lbl">{fr ? 'Brut clients' : 'Gross paid'}</span>
            <strong className="num">{formatMoney(kpis.grossMad, cur, language)}</strong>
            <small style={{ color: kpis.feeMad > 0 ? '#fda4af' : undefined }}>
              {kpis.feeMad > 0
                ? `${fr ? 'Frais' : 'Fees'} -${formatMoney(kpis.feeMad, cur, language)}`
                : fr
                  ? 'Direct uniquement'
                  : 'Direct only'}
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
            <span>{fr ? 'Contrat' : 'Contract'}</span>
          </button>
          <button
            type="button"
            className={`mw-act-btn ghost ${filter === 'pending' ? 'mh-act-selected' : ''}`}
            onClick={() => setFilter(filter === 'pending' ? 'all' : 'pending')}
          >
            <span className="mw-act-ico"><Clock size={15} /></span>
            <span>
              {fr ? 'Attente' : 'Pending'}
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
              {fr ? 'Demandes' : 'Requests'}
              {kpis.requestsCount > 0 ? ` (${kpis.requestsCount})` : ''}
            </span>
          </button>
        </div>
      </section>

      {/* Revolut-style Floating Pill Rail (matching Mon Argent, never wraps) */}
      <nav className="mw-pill-rail" role="tablist" aria-label={fr ? 'Filtres réservations' : 'Reservation filters'}>
        {(
          [
            { id: 'all' as ResFilter, label: fr ? 'Toutes' : 'All', count: kpis.totalAll, urgent: false },
            { id: 'confirmed' as ResFilter, label: fr ? 'Confirmées' : 'Confirmed', count: kpis.confirmedCount, urgent: false },
            { id: 'pending' as ResFilter, label: fr ? 'En attente' : 'Pending', count: kpis.pendingCount, urgent: kpis.pendingCount > 0 },
            { id: 'requests' as ResFilter, label: fr ? 'Demandes site' : 'Site requests', count: kpis.requestsCount, urgent: false },
            { id: 'past' as ResFilter, label: fr ? 'Passées' : 'Past', count: kpis.pastCount, urgent: false },
            { id: 'cancelled' as ResFilter, label: fr ? 'Annulées' : 'Cancelled', count: kpis.cancelledCount, urgent: false },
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
            placeholder={fr ? 'Client, bien, réf...' : 'Guest, stay, ref...'}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button
              type="button"
              className="mh-res-search-clear"
              onClick={() => setSearch('')}
              aria-label={fr ? 'Effacer' : 'Clear'}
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
              {ch === 'all' ? (fr ? 'Tous' : 'All') : ch === 'airbnb' ? 'Airbnb' : 'Direct'}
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
                  ? fr ? 'Réservations passées' : 'Past reservations'
                  : fr ? 'Suivi des réservations' : 'Reservations'}{' '}
                ({visibleContracts.length})
              </strong>
            </div>
            <span className="mh-res-head-hint">
              {filter === 'past'
                ? fr
                  ? 'Séjours terminés déplacés automatiquement après la date de départ.'
                  : 'Ended stays automatically move here after their check-out date.'
                : fr
                  ? 'Le bouton Contrat apparaît uniquement après signature.'
                  : 'Contract button appears only once signed.'}
            </span>
          </div>

          <div className="mh-clean-table-wrap mh-res-table-desktop">
            <table className="mh-clean-table">
              <thead>
                <tr>
                  <th>{fr ? 'Voyageur' : 'Guest'}</th>
                  <th>{fr ? 'Logement' : 'Property'}</th>
                  <th>{fr ? 'Séjour' : 'Dates'}</th>
                  <th>{fr ? 'Statut' : 'Status'}</th>
                  <th>{fr ? 'Canal' : 'Channel'}</th>
                  <th className="text-right">{fr ? 'Net hôte' : 'Net payout'}</th>
                  <th className="text-right">{fr ? 'Actions' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody>
                {visibleContracts.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>
                      {filter === 'past'
                        ? fr
                          ? 'Aucune réservation passée.'
                          : 'No past reservations yet.'
                        : fr
                          ? 'Aucune réservation trouvée pour ces filtres.'
                          : 'No reservations match these filters.'}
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
                          fr
                            ? `Bonjour ${c.userName}, merci pour votre réservation MarrakechHost à ${c.propertyName} (${c.startDate} → ${c.endDate}).`
                            : `Hello ${c.userName}, thank you for your MarrakechHost reservation at ${c.propertyName} (${c.startDate} → ${c.endDate}).`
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
                          <div className="mh-res-sub">{c.userPhone || c.userEmail || '—'}</div>
                        </td>
                        <td>
                          <div className="mh-res-primary">{c.propertyName || '—'}</div>
                          <div className="mh-res-sub mono">{getRefCode(c.id)}</div>
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <div style={{ fontWeight: 600, fontSize: 13 }}>
                            {c.startDate ? formatDate(c.startDate, language) : '—'}
                            {c.endDate ? ` → ${formatDate(c.endDate, language)}` : ''}
                          </div>
                          <div className="mh-res-sub">
                            {nights > 0
                              ? `${nights} ${fr ? (nights > 1 ? 'nuits' : 'nuit') : nights > 1 ? 'nights' : 'night'}`
                              : fr
                                ? 'Dates ouvertes'
                                : 'Open dates'}
                            {` · ${Math.max(1, c.guestsCount ?? 1)} ${fr ? 'pers.' : (c.guestsCount ?? 1) > 1 ? 'guests' : 'guest'}`}
                          </div>
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>{renderStatusPill(c)}</td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <span className={`mh-channel-pill ${isAirbnb ? 'airbnb' : 'direct'}`}>
                            {isAirbnb ? 'Airbnb' : 'Direct'}
                          </span>
                        </td>
                        <td className="text-right num" style={{ whiteSpace: 'nowrap' }}>
                          <div style={{ fontWeight: 800, fontSize: 13.5, color: '#059669' }}>
                            {formatMoney(netMad, cur, language)}
                          </div>
                          {feeMad > 0 && (
                            <div className="mh-res-sub" style={{ maxWidth: 'none' }}>
                              {fr ? 'Payé' : 'Paid'} {formatMoney(c.rentMad || 0, cur, language)}
                            </div>
                          )}
                        </td>
                        <td className="text-right" style={{ whiteSpace: 'nowrap' }}>
                          <div className="mh-res-actions">
                            <button
                              type="button"
                              className="mh-icon-action eye"
                              onClick={() => void openDetails(c)}
                              title={fr ? 'Voir tous les détails' : 'View all details'}
                              aria-label={fr ? 'Voir tous les détails' : 'View all details'}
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
                                title={fr ? 'Voir & Imprimer le contrat signé' : 'View & Print signed contract'}
                              >
                                {loadingContract ? (
                                  <Loader2 size={13} className="spin" />
                                ) : (
                                  <Printer size={13} />
                                )}
                                <span>{fr ? 'Contrat' : 'Contract'}</span>
                              </button>
                            )}

                            {waUrl && (
                              <a
                                href={waUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="mh-icon-action wa"
                                title="WhatsApp"
                                aria-label="WhatsApp"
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
                                title={fr ? 'Annuler & libérer les dates' : 'Cancel & free dates'}
                                aria-label={fr ? 'Annuler' : 'Cancel'}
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
                  ? fr
                    ? 'Aucune réservation passée.'
                    : 'No past reservations yet.'
                  : fr
                    ? 'Aucune réservation trouvée pour ces filtres.'
                    : 'No reservations match these filters.'}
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
                      fr
                        ? `Bonjour ${c.userName}, merci pour votre réservation MarrakechHost à ${c.propertyName} (${c.startDate} → ${c.endDate}).`
                        : `Hello ${c.userName}, thank you for your MarrakechHost reservation at ${c.propertyName} (${c.startDate} → ${c.endDate}).`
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
                          {c.propertyName || '—'} · <span className="mono">{getRefCode(c.id)}</span>
                        </div>
                      </div>
                      <div style={{ textAlign: 'right', flexShrink: 0 }}>
                        <div className="mh-fin-mcard-amount num" style={{ color: '#059669' }}>
                          {formatMoney(netMad, cur, language)}
                        </div>
                        {feeMad > 0 && (
                          <div className="mh-fin-mcard-meta num">
                            {fr ? 'Payé' : 'Paid'} {formatMoney(c.rentMad || 0, cur, language)}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="mh-res-mcard-chips">
                      {renderStatusPill(c)}
                      <span className={`mh-channel-pill ${isAirbnb ? 'airbnb' : 'direct'}`}>
                        {isAirbnb ? 'Airbnb' : 'Direct'}
                      </span>
                      <span className="mh-res-date-chip">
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
                      <span className="mh-fin-mcard-meta" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {c.userPhone || c.userEmail || '—'}
                      </span>
                      <div className="mh-res-actions">
                        <button
                          type="button"
                          className="mh-icon-action eye"
                          onClick={() => void openDetails(c)}
                          title={fr ? 'Voir tous les détails' : 'View all details'}
                          aria-label={fr ? 'Voir tous les détails' : 'View all details'}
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
                            <span>{fr ? 'Contrat' : 'Contract'}</span>
                          </button>
                        )}
                        {waUrl && (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mh-icon-action wa"
                            title="WhatsApp"
                            aria-label="WhatsApp"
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
                            title={fr ? 'Annuler & libérer les dates' : 'Cancel & free dates'}
                            aria-label={fr ? 'Annuler' : 'Cancel'}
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
              {fr ? 'Demandes depuis le site' : 'Website Requests'} ({visibleRequests.length})
            </strong>
          </div>
          <span className="mh-res-head-hint">
            {fr
              ? 'Confirmez la demande puis envoyez le contrat officiel.'
              : 'Confirm the request, then send the official contract.'}
          </span>
        </div>

        <div className="mh-clean-table-wrap mh-res-table-desktop">
          <table className="mh-clean-table">
            <thead>
              <tr>
                <th>{fr ? 'Client' : 'Guest'}</th>
                <th>{fr ? 'Logement' : 'Property'}</th>
                <th>{fr ? 'Dates' : 'Dates'}</th>
                <th>{fr ? 'Statut' : 'Status'}</th>
                <th className="text-right">{fr ? 'Montant' : 'Amount'}</th>
                <th className="text-right">{fr ? 'Actions' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody>
              {visibleRequests.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                    {fr ? 'Aucune demande site.' : 'No website requests.'}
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
                        <div className="mh-res-sub">{r.userEmail}</div>
                      </td>
                      <td>
                        <div className="mh-res-primary">{r.propertyName}</div>
                        <div className="mh-res-sub">
                          {r.reservationType} · {r.guests} {fr ? 'pers.' : 'guests'}
                        </div>
                      </td>
                      <td style={{ whiteSpace: 'nowrap', fontSize: 13, fontWeight: 500 }}>
                        {formatDate(r.checkIn, language)}
                        {r.checkOut ? ` → ${formatDate(r.checkOut, language)}` : ''}
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        {ended ? (
                          <span className="badge mh-badge-ended">
                            <CheckCircle2 size={11} />
                            {fr ? 'Terminé' : 'Ended'}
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
                            {r.status}
                          </span>
                        )}
                      </td>
                      <td className="text-right num" style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>
                        {r.amountMad > 0 ? formatMoney(r.amountMad, cur, language) : '—'}
                      </td>
                      <td className="text-right" style={{ whiteSpace: 'nowrap' }}>
                        <div className="mh-res-actions">
                          <button
                            type="button"
                            className="mh-icon-action eye"
                            onClick={() => setDetailRequest(r)}
                            title={fr ? 'Voir détails' : 'View details'}
                            aria-label={fr ? 'Voir détails' : 'View details'}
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
                              <span>{fr ? 'Confirmer' : 'Confirm'}</span>
                            </button>
                          )}
                          {r.status !== 'cancelled' && (
                            <button
                              type="button"
                              className="mh-icon-action danger"
                              disabled={busy}
                              onClick={() => void handleReqStatus(r.id, 'cancelled')}
                              title={fr ? 'Annuler' : 'Cancel'}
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
              {fr ? 'Aucune demande site.' : 'No website requests.'}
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
                        {r.propertyName} · {r.reservationType}
                      </div>
                    </div>
                    <div className="mh-fin-mcard-amount num">
                      {r.amountMad > 0 ? formatMoney(r.amountMad, cur, language) : '—'}
                    </div>
                  </div>
                  <div className="mh-res-mcard-chips">
                    {ended ? (
                      <span className="badge mh-badge-ended">
                        <CheckCircle2 size={11} />
                        {fr ? 'Terminé' : 'Ended'}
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
                        {r.status}
                      </span>
                    )}
                    <span className="mh-res-date-chip">
                      {formatDate(r.checkIn, language)}
                      {r.checkOut ? ` → ${formatDate(r.checkOut, language)}` : ''}
                    </span>
                    <span className="mh-res-date-chip">
                      <Users size={11} />
                      {r.guests}
                    </span>
                  </div>
                  <div className="mh-res-mcard-foot">
                    <span className="mh-fin-mcard-meta" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {r.userEmail}
                    </span>
                    <div className="mh-res-actions">
                      <button
                        type="button"
                        className="mh-icon-action eye"
                        onClick={() => setDetailRequest(r)}
                        title={fr ? 'Voir détails' : 'View details'}
                        aria-label={fr ? 'Voir détails' : 'View details'}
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
                          <span>{fr ? 'Confirmer' : 'Confirm'}</span>
                        </button>
                      )}
                      {r.status !== 'cancelled' && (
                        <button
                          type="button"
                          className="mh-icon-action danger"
                          disabled={busy}
                          onClick={() => void handleReqStatus(r.id, 'cancelled')}
                          title={fr ? 'Annuler' : 'Cancel'}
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
              fr
                ? `Bonjour ${c.userName}, concernant votre réservation MarrakechHost à ${c.propertyName} (${c.startDate} → ${c.endDate}).`
                : `Hello ${c.userName}, regarding your MarrakechHost reservation at ${c.propertyName} (${c.startDate} → ${c.endDate}).`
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
                    <span className="mono">{getRefCode(c.id)}</span> · {c.title} ·{' '}
                    {getContractTypeLabel(c.contractType, fr)}
                  </div>
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setDetailContract(null)}
                >
                  <X size={16} />
                </button>
              </div>

              <div className="mh-modal-scroll">
                {/* Key Stay Strip */}
                <div className="mh-detail-stats">
                  <div className="mh-detail-stat">
                    <span>{fr ? 'Arrivée' : 'Check-in'}</span>
                    <strong>{c.startDate ? formatDate(c.startDate, language) : '—'}</strong>
                  </div>
                  <div className="mh-detail-stat">
                    <span>{fr ? 'Départ' : 'Check-out'}</span>
                    <strong>{c.endDate ? formatDate(c.endDate, language) : '—'}</strong>
                  </div>
                  <div className="mh-detail-stat">
                    <span>{fr ? 'Durée · Voyageurs' : 'Stay · Guests'}</span>
                    <strong>
                      {nights > 0
                        ? `${nights} ${fr ? (nights > 1 ? 'nuits' : 'nuit') : nights > 1 ? 'nights' : 'night'}`
                        : '—'}
                      {` · ${Math.max(1, c.guestsCount ?? 1)} ${fr ? 'pers.' : (c.guestsCount ?? 1) > 1 ? 'guests' : 'guest'}`}
                    </strong>
                  </div>
                  <div className="mh-detail-stat">
                    <span>{fr ? 'Caution' : 'Deposit'}</span>
                    <strong className="num">
                      {(c.depositMad ?? 0) > 0
                        ? formatMoney(c.depositMad, cur, language)
                        : fr
                          ? 'Aucune'
                          : 'None'}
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
                        {fr ? 'Voyageur' : 'Guest Info'}
                      </span>
                      {waUrl && (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{ color: '#16a34a', fontSize: 11.5, textDecoration: 'none', textTransform: 'none', letterSpacing: 0 }}
                        >
                          WhatsApp ↗
                        </a>
                      )}
                    </div>
                    <div className="mh-detail-kv">
                      <span>{fr ? 'Nom complet' : 'Full name'}</span>
                      <strong>{c.userName || '—'}</strong>
                    </div>
                    <div className="mh-detail-kv">
                      <span>{fr ? 'Téléphone' : 'Phone'}</span>
                      <strong className="mono">{c.userPhone || '—'}</strong>
                    </div>
                    <div className="mh-detail-kv">
                      <span>Email</span>
                      <strong>{c.userEmail || '—'}</strong>
                    </div>
                    {(c.guestDob || c.kycDob) && (
                      <div className="mh-detail-kv">
                        <span>{fr ? 'Naissance' : 'Date of birth'}</span>
                        <strong>{c.kycDob || c.guestDob}</strong>
                      </div>
                    )}
                    {c.kycNationality && (
                      <div className="mh-detail-kv">
                        <span>{fr ? 'Nationalité' : 'Nationality'}</span>
                        <strong>{c.kycNationality}</strong>
                      </div>
                    )}
                  </div>

                  <div className="mh-detail-card">
                    <div className="mh-detail-card-title">
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <ShieldCheck size={13} />
                        {fr ? 'Identité & KYC' : 'Identity & KYC'}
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
                        {c.kycStatus || (fr ? 'en attente' : 'pending')}
                      </span>
                    </div>
                    <div className="mh-detail-kv">
                      <span>{fr ? 'Pièce' : 'Document'}</span>
                      <strong className="mono">
                        {(c.guestIdType || c.kycDocType || 'CIN').toUpperCase()} ·{' '}
                        {c.guestIdNumber || c.guestIdNumberMasked || c.kycDocNumberMasked || '—'}
                      </strong>
                    </div>
                    {c.kycVerifiedName && (() => {
                      const idCmp = compareContractIdentity(c);
                      return (
                        <>
                          <div className="mh-detail-kv">
                            <span>{fr ? 'Nom vérifié (CNIE)' : 'ID name (OCR)'}</span>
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
                                {fr
                                  ? `Écart détecté — Saisi : « ${idCmp.typedName} » vs Pièce : « ${idCmp.verifiedName} »${idCmp.dobStatus === 'mismatch' ? ` · Date : ${idCmp.typedDob} vs ${idCmp.verifiedDob}` : ''}`
                                  : `Mismatch — Typed: "${idCmp.typedName}" vs ID: "${idCmp.verifiedName}"${idCmp.dobStatus === 'mismatch' ? ` · DOB: ${idCmp.typedDob} vs ${idCmp.verifiedDob}` : ''}`}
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
                              {fr
                                ? `Orthographe proche : « ${idCmp.typedName} » / « ${idCmp.verifiedName} »`
                                : `Close spelling: "${idCmp.typedName}" / "${idCmp.verifiedName}"`}
                            </div>
                          )}
                        </>
                      );
                    })()}
                    {typeof c.kycFaceMatch === 'number' && (
                      <div className="mh-detail-kv">
                        <span>{fr ? 'Correspondance visage' : 'Face match'}</span>
                        <strong>{Math.round(c.kycFaceMatch <= 1 ? c.kycFaceMatch * 100 : c.kycFaceMatch)}%</strong>
                      </div>
                    )}
                    {c.kycExpiry && (
                      <div className="mh-detail-kv">
                        <span>{fr ? 'Expiration' : 'Expiry'}</span>
                        <strong>{c.kycExpiry}</strong>
                      </div>
                    )}
                    <div className="mh-detail-kv">
                      <span>{fr ? 'Signature' : 'Signature'}</span>
                      <strong style={{ color: c.hasSignature || isSigned ? '#059669' : 'var(--text-muted)' }}>
                        {isSigned || c.hasSignature
                          ? fr
                            ? 'Signé électroniquement'
                            : 'Electronically signed'
                          : fr
                            ? 'Pas encore signé'
                            : 'Not signed yet'}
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
                        {fr
                          ? `Accompagnants déclarés (${list.length} / ${(c.guestsCount ?? 1) - 1})${minorCount > 0 ? ` · ${minorCount} enfant${minorCount > 1 ? 's' : ''} < 18` : ''} · Fiche de police`
                          : `Accompanying Guests (${list.length} / ${(c.guestsCount ?? 1) - 1})${minorCount > 0 ? ` · ${minorCount} minor${minorCount > 1 ? 's' : ''} < 18` : ''} · Police Form`}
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
                            toast.notify('ok', fr ? 'Fiche copiée !' : 'Guest list copied!');
                          }}
                        >
                          <Copy size={11} />
                          <span>{fr ? 'Copier fiche' : 'Copy list'}</span>
                        </button>
                      )}
                    </div>
                    {list.length === 0 ? (
                      <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                        {fr
                          ? 'Pas encore renseignés par le client. À vérifier avec les pièces originales à l’arrivée.'
                          : 'Not yet submitted by the guest. Verify original IDs at check-in.'}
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
                                #{idx + 2} {g.fullName || (g.transactionId || g.archivedAt ? (fr ? 'Pièce archivée (à vérifier)' : 'Archived ID (to review)') : '—')}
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
                                    {fr
                                      ? `Enfant < 18 ans${g.guardianConfirmed ? ' · parent/tuteur confirmé' : ''}`
                                      : `Minor < 18${g.guardianConfirmed ? ' · guardian confirmed' : ''}`}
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
                                  <span className="mono">ID Analyzer · {g.transactionId.slice(0, 10)}</span>
                                </span>
                              ) : null}
                            </div>
                            <span style={{ color: 'var(--text-secondary)' }}>{g.nationality || '—'}</span>
                            <span className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                              {g.dob || '—'}
                            </span>
                            <span className="mono" style={{ fontWeight: 700, textAlign: 'right', color: isMinor ? '#0369a1' : undefined }}>
                              {isMinor
                                ? fr ? 'Sans pièce' : 'No ID'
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
                        {fr ? 'Localisation du logement' : 'Property Location'}
                      </span>
                      {c.propertyGoogleMapsUrl && (
                        <a
                          href={c.propertyGoogleMapsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5, color: '#e00b41', textDecoration: 'none', textTransform: 'none', letterSpacing: 0 }}
                        >
                          Google Maps <ExternalLink size={11} />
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
                    <span>{fr ? 'Règlement intérieur & consentements' : 'House Rules & Consents'}</span>
                    <span className={`badge ${c.houseRulesAccepted ? 'badge-success' : c.status === 'declined' ? 'badge-danger' : 'badge-neutral'}`}>
                      {c.houseRulesAccepted
                        ? fr
                          ? 'Accepté'
                          : 'Accepted'
                        : c.status === 'declined'
                          ? fr
                            ? 'Refusé'
                            : 'Declined'
                          : fr
                            ? 'En attente'
                            : 'Pending'}
                    </span>
                  </div>
                  {rules.length > 0 ? (
                    <ul className="mh-detail-rules">
                      {rules.map((rule) => (
                        <li key={rule.id}>
                          <Check size={12} color={c.houseRulesAccepted ? '#059669' : '#94a3b8'} />
                          <span>{fr ? rule.titleFr : rule.titleEn}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                      {fr ? 'Aucune règle spécifique jointe.' : 'No specific rules attached.'}
                    </div>
                  )}
                  {c.customHouseRules && (
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)', padding: '8px 10px', borderRadius: 8, background: 'var(--bg-subtle)' }}>
                      {c.customHouseRules}
                    </div>
                  )}
                  {c.declineReason && (
                    <div style={{ fontSize: 12, color: '#b91c1c', padding: '8px 10px', borderRadius: 8, background: 'rgba(220,38,38,0.08)' }}>
                      <strong>{fr ? 'Motif de refus :' : 'Decline reason:'}</strong> {c.declineReason}
                    </div>
                  )}
                </div>

                {/* Timeline */}
                <div className="mh-detail-card">
                  <div className="mh-detail-card-title">
                    <span>{fr ? 'Historique' : 'Timeline'}</span>
                  </div>
                  <div className="mh-detail-kv">
                    <span>{fr ? 'Contrat envoyé' : 'Contract sent'}</span>
                    <strong>{c.sentAt ? new Date(c.sentAt).toLocaleString() : '—'}</strong>
                  </div>
                  {c.viewedAt && (
                    <div className="mh-detail-kv">
                      <span>{fr ? 'Ouvert par le client' : 'Opened by guest'}</span>
                      <strong>{new Date(c.viewedAt).toLocaleString()}</strong>
                    </div>
                  )}
                  {c.kycVerifiedAt && (
                    <div className="mh-detail-kv">
                      <span>{fr ? 'KYC vérifié' : 'KYC verified'}</span>
                      <strong>{new Date(c.kycVerifiedAt).toLocaleString()}</strong>
                    </div>
                  )}
                  {c.signedAt && (
                    <div className="mh-detail-kv">
                      <span>{fr ? 'Signé le' : 'Signed on'}</span>
                      <strong style={{ color: '#059669' }}>
                        {new Date(c.signedAt).toLocaleString()}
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
                      <span>{fr ? 'Annuler & libérer dates' : 'Cancel & free dates'}</span>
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
                      <span>WhatsApp</span>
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
                      <span>{fr ? 'Voir / Imprimer le contrat' : 'View / Print Contract'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setDetailContract(null)}
                  >
                    {fr ? 'Fermer' : 'Close'}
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
                  {detailRequest.reservationType} · {detailRequest.userName}
                </div>
              </div>
              <button type="button" className="icon-btn" onClick={() => setDetailRequest(null)}>
                <X size={16} />
              </button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="mh-detail-kv">
                <span>{fr ? 'Client' : 'Guest'}</span>
                <strong>{detailRequest.userName}</strong>
              </div>
              <div className="mh-detail-kv">
                <span>Email</span>
                <strong>{detailRequest.userEmail}</strong>
              </div>
              <div className="mh-detail-kv">
                <span>{fr ? 'Dates' : 'Dates'}</span>
                <strong>
                  {formatDate(detailRequest.checkIn, language)}
                  {detailRequest.checkOut ? ` → ${formatDate(detailRequest.checkOut, language)}` : ''}
                </strong>
              </div>
              <div className="mh-detail-kv">
                <span>{fr ? 'Voyageurs' : 'Guests'}</span>
                <strong>{detailRequest.guests}</strong>
              </div>
              <div className="mh-detail-kv">
                <span>{fr ? 'Montant' : 'Amount'}</span>
                <strong className="num">
                  {detailRequest.amountMad > 0 ? formatMoney(detailRequest.amountMad, cur, language) : '—'}
                </strong>
              </div>
              <div className="mh-detail-kv">
                <span>{fr ? 'Statut' : 'Status'}</span>
                <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  {isReservationRequestPast(detailRequest, today) ? (
                    <span className="badge mh-badge-ended">
                      <CheckCircle2 size={11} />
                      {fr ? 'Terminé' : 'Ended'}
                    </span>
                  ) : null}
                  <span>{detailRequest.status}</span>
                </strong>
              </div>
              {detailRequest.notes && (
                <div style={{ padding: '10px 12px', borderRadius: 10, background: 'var(--bg-subtle)', fontSize: 12.5, color: 'var(--text-secondary)' }}>
                  <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 4 }}>
                    {fr ? 'Notes du client' : 'Guest notes'}
                  </div>
                  {detailRequest.notes}
                </div>
              )}
              <div className="mh-detail-kv">
                <span>{fr ? 'Créée le' : 'Created'}</span>
                <strong>{new Date(detailRequest.createdAt).toLocaleString()}</strong>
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
                    <span>{fr ? 'Confirmer' : 'Confirm'}</span>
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
                    <span>{fr ? 'Annuler' : 'Cancel'}</span>
                  </button>
                )}
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDetailRequest(null)}>
                {fr ? 'Fermer' : 'Close'}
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
                  <span className="mono">{getRefCode(inspecting.id)}</span>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                <PdfExportButton
                  targetSelector=".printable-document .legal-doc"
                  filename={`Contrat-${getRefCode(inspecting.id)}-${inspecting.userName || 'guest'}`}
                  title={inspecting.title}
                  label={fr ? 'Imprimer / PDF' : 'Print / Save PDF'}
                  loadingLabel={fr ? 'PDF...' : 'PDF...'}
                />
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setInspecting(null)}
                  aria-label={fr ? 'Fermer' : 'Close'}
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
