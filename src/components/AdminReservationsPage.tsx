import React, { useMemo, useState } from 'react';
import {
  Ban,
  CalendarCheck2,
  Check,
  CheckCircle2,
  Clock,
  FileSignature,
  Loader2,
  MessageCircle,
  Printer,
  Search,
  ShieldCheck,
  Sparkles,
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
  isValidDateStr,
} from '../utils/contractMath';
import { LegalContractDocument } from './LegalContractDocument';
import { useToast } from './ToastSystem';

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

type ResFilter = 'all' | 'confirmed' | 'pending' | 'requests' | 'cancelled';
type ChannelFilter = 'all' | ContractBookingSource;
type StayPhase = 'in_stay' | 'upcoming' | 'completed' | 'unscheduled';

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function getStayPhase(startDate: string, endDate: string, today: string): StayPhase {
  if (!isValidDateStr(startDate)) return 'unscheduled';
  if (isValidDateStr(endDate) && endDate > startDate) {
    if (today >= startDate && today < endDate) return 'in_stay';
    if (today < startDate) return 'upcoming';
    return 'completed';
  }
  return today <= startDate ? 'upcoming' : 'completed';
}

function getRefCode(id: string): string {
  const clean = id.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 8);
  return `MKH-${clean || 'DRAFT'}`;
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

  // Inspect / Print modal
  const [inspecting, setInspecting] = useState<ClientContract | null>(null);
  const [loadingInspectId, setLoadingInspectId] = useState<string | null>(null);
  const [inspectSource, setInspectSource] = useState<ContractBookingSource>('direct');
  const [inspectFeeRate, setInspectFeeRate] = useState<number>(DEFAULT_AIRBNB_HOST_FEE_PCT);
  const [inspectVatRate, setInspectVatRate] = useState<number>(DEFAULT_AIRBNB_VAT_PCT);
  const [inspectFeeOverride, setInspectFeeOverride] = useState<string>('');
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

  // Derived confirmed KPIs (signed contracts = confirmed reservations)
  const kpis = useMemo(() => {
    const signed = contracts.filter((c) => c.status === 'signed');
    const pendingContracts = contracts.filter((c) => c.status === 'sent' || c.status === 'viewed');
    const pendingReqs = reservations.filter((r) => r.status === 'pending');

    const inStay = signed.filter((c) => getStayPhase(c.startDate, c.endDate, today) === 'in_stay').length;
    const upcoming = signed.filter((c) => getStayPhase(c.startDate, c.endDate, today) === 'upcoming').length;

    const grossMad = signed.reduce((acc, c) => acc + (c.rentMad || 0), 0);
    const feeMad = signed.reduce(
      (acc, c) => acc + (c.bookingSource === 'airbnb' ? c.platformFeeMad || 0 : 0),
      0
    );
    const netMad = signed.reduce((acc, c) => acc + getContractNetPayout(c), 0);

    return {
      confirmedCount: signed.length,
      pendingCount: pendingContracts.length + pendingReqs.length,
      requestsCount: reservations.length,
      cancelledCount:
        contracts.filter((c) => c.status === 'cancelled' || c.status === 'declined').length +
        reservations.filter((r) => r.status === 'cancelled').length,
      totalAll: contracts.length + reservations.length,
      inStay,
      upcoming,
      grossMad,
      feeMad,
      netMad,
    };
  }, [contracts, reservations, today]);

  const query = search.trim().toLowerCase();

  const visibleContracts = useMemo(() => {
    if (filter === 'requests') return [];
    const phaseRank: Record<StayPhase, number> = {
      in_stay: 0,
      upcoming: 1,
      completed: 2,
      unscheduled: 3,
    };
    return contracts
      .filter((c) => {
        if (filter === 'confirmed') return c.status === 'signed';
        if (filter === 'pending') return c.status === 'sent' || c.status === 'viewed';
        if (filter === 'cancelled') return c.status === 'cancelled' || c.status === 'declined';
        return true;
      })
      .filter((c) => (propertyFilter === 'all' ? true : c.propertyId === propertyFilter))
      .filter((c) =>
        channelFilter === 'all'
          ? true
          : (c.bookingSource || 'direct') === channelFilter
      )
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
        const aSigned = a.status === 'signed' ? 0 : a.status === 'sent' || a.status === 'viewed' ? 1 : 2;
        const bSigned = b.status === 'signed' ? 0 : b.status === 'sent' || b.status === 'viewed' ? 1 : 2;
        if (aSigned !== bSigned) return aSigned - bSigned;
        if (a.status === 'signed' && b.status === 'signed') {
          const ap = phaseRank[getStayPhase(a.startDate, a.endDate, today)];
          const bp = phaseRank[getStayPhase(b.startDate, b.endDate, today)];
          if (ap !== bp) return ap - bp;
        }
        return (b.startDate || b.sentAt).localeCompare(a.startDate || a.sentAt);
      });
  }, [contracts, filter, propertyFilter, channelFilter, query, today]);

  const visibleRequests = useMemo(() => {
    if (filter === 'confirmed') {
      return reservations.filter((r) => {
        if (r.status !== 'confirmed') return false;
        if (propertyFilter !== 'all' && r.propertyId !== propertyFilter) return false;
        if (channelFilter === 'airbnb') return false;
        if (!query) return true;
        return [r.userName, r.userEmail, r.propertyName, r.notes].join(' ').toLowerCase().includes(query);
      });
    }
    if (channelFilter === 'airbnb') return [];
    return reservations.filter((r) => {
      if (filter === 'pending' && r.status !== 'pending') return false;
      if (filter === 'cancelled' && r.status !== 'cancelled') return false;
      if (propertyFilter !== 'all' && r.propertyId !== propertyFilter) return false;
      if (!query) return true;
      return [r.userName, r.userEmail, r.propertyName, r.notes].join(' ').toLowerCase().includes(query);
    });
  }, [reservations, filter, propertyFilter, channelFilter, query]);

  const openInspect = async (contractId: string) => {
    setLoadingInspectId(contractId);
    try {
      const res = await fetch(`/api/admin/clients?contractId=${encodeURIComponent(contractId)}`, {
        credentials: 'same-origin',
      });
      if (!res.ok) throw new Error('failed');
      const data = await res.json();
      const full = data.contract as ClientContract;
      setInspecting(full);
      setInspectSource(full.bookingSource === 'airbnb' ? 'airbnb' : 'direct');
      setInspectFeeRate(full.platformFeeRate || DEFAULT_AIRBNB_HOST_FEE_PCT);
      setInspectVatRate(full.platformFeeVatRate || DEFAULT_AIRBNB_VAT_PCT);
      setInspectFeeOverride(
        full.bookingSource === 'airbnb' && typeof full.platformFeeMad === 'number'
          ? String(full.platformFeeMad)
          : ''
      );
    } catch {
      toast.notify('err', fr ? 'Impossible de charger le contrat complet.' : 'Could not load full contract.');
    } finally {
      setLoadingInspectId(null);
    }
  };

  const saveContractFinancials = async () => {
    if (!inspecting) return;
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
          id: inspecting.id,
          rentMad: inspecting.rentMad,
          bookingSource: inspectSource,
          platformFeeRate: inspectSource === 'airbnb' ? inspectFeeRate : 0,
          platformFeeVatRate: inspectSource === 'airbnb' ? inspectVatRate : 0,
          platformFeeMad:
            inspectSource === 'airbnb' && inspectFeeOverride.trim() !== ''
              ? Number(inspectFeeOverride)
              : undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'failed');
      const updated = data.contract as ClientContract;
      setInspecting((prev) =>
        prev && prev.id === updated.id
          ? {
              ...prev,
              bookingSource: updated.bookingSource,
              platformFeeRate: updated.platformFeeRate,
              platformFeeVatRate: updated.platformFeeVatRate,
              platformFeeMad: updated.platformFeeMad,
              netPayoutMad: updated.netPayoutMad,
            }
          : prev
      );
      toast.update(
        tid,
        'ok',
        fr ? 'Revenu hôte enregistré.' : 'Host payout saved.',
        { variant: 'update' }
      );
      await onReload();
    } catch {
      toast.update(
        tid,
        'err',
        fr ? 'Échec de mise à jour des frais.' : 'Failed to update payout.'
      );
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
        fr ? 'Contrat annulé — dates libérées.' : 'Contract cancelled — dates freed.',
        { variant: 'delete' }
      );
      await onReload();
    } catch {
      toast.update(
        tid,
        'err',
        fr ? 'Échec de l’annulation.' : 'Failed to cancel contract.'
      );
    } finally {
      setCancellingId(null);
    }
  };

  const handleReqStatus = async (id: string, status: ClientReservation['status']) => {
    setUpdatingReqId(id);
    try {
      await onUpdateReservation(id, status);
    } finally {
      setUpdatingReqId(null);
    }
  };

  const renderPhaseBadge = (c: ClientContract) => {
    if (c.status === 'signed') {
      const phase = getStayPhase(c.startDate, c.endDate, today);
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
            {fr ? 'Confirmée · À venir' : 'Confirmed · Upcoming'}
          </span>
        );
      }
      if (phase === 'completed') {
        return (
          <span className="badge badge-neutral">
            <CheckCircle2 size={11} />
            {fr ? 'Séjour terminé' : 'Completed'}
          </span>
        );
      }
      return (
        <span className="badge badge-success">
          <CheckCircle2 size={11} />
          {fr ? 'Confirmée (Signée)' : 'Confirmed (Signed)'}
        </span>
      );
    }
    if (c.status === 'viewed') {
      return (
        <span className="badge badge-warning">
          {fr ? 'Ouvert · En cours' : 'Opened · In progress'}
        </span>
      );
    }
    if (c.status === 'sent') {
      return (
        <span className="badge badge-warning">
          {fr ? 'En attente signature' : 'Awaiting signature'}
        </span>
      );
    }
    if (c.status === 'declined') {
      return (
        <span className="badge badge-danger">
          {fr ? 'Règlement refusé' : 'Rules declined'}
        </span>
      );
    }
    return (
      <span className="badge badge-danger">
        {fr ? 'Annulée' : 'Cancelled'}
      </span>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1>{fr ? 'Réservations' : 'Reservations'}</h1>
          <p>
            {fr
              ? 'Chaque contrat signé devient automatiquement une réservation confirmée. Les frais Airbnb & nets restent privés.'
              : 'Every signed contract automatically becomes a confirmed reservation. Airbnb fees & net payouts stay private.'}
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={onOpenContracts}>
          <FileSignature size={15} />
          <span>{fr ? 'Nouveau contrat' : 'Send a Contract'}</span>
        </button>
      </div>

      {/* KPI Strip */}
      <div className="mh-res-kpi-grid">
        <div className="kpi-card">
          <span className="kpi-label">{fr ? 'Confirmées (Signées)' : 'Confirmed (Signed)'}</span>
          <div className="kpi-value num" style={{ color: 'var(--success)' }}>
            {kpis.confirmedCount}
          </div>
          <div className="kpi-meta">
            <span>
              {kpis.pendingCount} {fr ? 'en attente' : 'pending'}
            </span>
          </div>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">{fr ? 'En séjour actuellement' : 'Currently In Stay'}</span>
          <div className="kpi-value num">{kpis.inStay}</div>
          <div className="kpi-meta">
            <span>{fr ? 'Voyageurs sur place' : 'Active check-ins'}</span>
          </div>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">{fr ? 'Arrivées à venir' : 'Upcoming Arrivals'}</span>
          <div className="kpi-value num">{kpis.upcoming}</div>
          <div className="kpi-meta">
            <span>{fr ? 'Dates bloquées' : 'Dates blocked'}</span>
          </div>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">{fr ? 'Brut payé par clients' : 'Gross Paid by Guests'}</span>
          <div className="kpi-value num">{formatMoney(kpis.grossMad, cur, language)}</div>
          <div className="kpi-meta">
            <span style={{ color: kpis.feeMad > 0 ? '#dc2626' : 'var(--text-muted)' }}>
              {kpis.feeMad > 0
                ? `${fr ? 'Frais Airbnb' : 'Airbnb fees'} -${formatMoney(kpis.feeMad, cur, language)}`
                : fr
                  ? 'Aucun frais Airbnb'
                  : 'No Airbnb fees'}
            </span>
          </div>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">{fr ? 'Net vous gagnez (privé)' : 'Net You Earn (private)'}</span>
          <div className="kpi-value num" style={{ color: '#059669' }}>
            {formatMoney(kpis.netMad, cur, language)}
          </div>
          <div className="kpi-meta">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <Wallet size={11} />
              {fr ? 'Visible admin uniquement' : 'Admin-only view'}
            </span>
          </div>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="mh-res-toolbar">
        <div className="tabs-bar" style={{ marginBottom: 0, flexWrap: 'wrap' }}>
          {(
            [
              { id: 'all', label: fr ? 'Toutes' : 'All', count: kpis.totalAll },
              { id: 'confirmed', label: fr ? 'Confirmées' : 'Confirmed', count: kpis.confirmedCount },
              { id: 'pending', label: fr ? 'En attente' : 'Pending', count: kpis.pendingCount },
              { id: 'requests', label: fr ? 'Demandes site' : 'Site requests', count: kpis.requestsCount },
              { id: 'cancelled', label: fr ? 'Annulées' : 'Cancelled', count: kpis.cancelledCount },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`tab-btn ${filter === tab.id ? 'active' : ''}`}
              onClick={() => setFilter(tab.id)}
            >
              <span>{tab.label}</span>
              <span className="mh-tab-count">{tab.count}</span>
            </button>
          ))}
        </div>

        <div className="toolbar-group" style={{ flexWrap: 'wrap' }}>
          <div className="mh-search-box">
            <Search size={14} />
            <input
              type="search"
              placeholder={fr ? 'Client, bien, réf...' : 'Guest, stay, ref...'}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <select
            className="control-select"
            value={propertyFilter}
            onChange={(e) => setPropertyFilter(e.target.value)}
          >
            <option value="all">{fr ? 'Tous les logements' : 'All properties'}</option>
            {properties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <div className="segmented">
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
      </div>

      {/* Contract-Backed Reservations */}
      {filter !== 'requests' && (
        <section className="card">
          <div className="mh-card-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <CalendarCheck2 size={16} color="#FF385C" />
              <strong>
                {fr ? 'Réservations liées aux contrats' : 'Contract Reservations'} ({visibleContracts.length})
              </strong>
            </div>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              {fr
                ? 'Le client ne voit que le montant brut payé — jamais vos frais ni votre net.'
                : 'Guests only ever see the gross amount paid — never your fees or net payout.'}
            </span>
          </div>

          <div className="table-wrap">
            <table className="data-table mh-res-table">
              <thead>
                <tr>
                  <th>{fr ? 'Voyageur' : 'Guest'}</th>
                  <th>{fr ? 'Logement & Réf.' : 'Property & Ref'}</th>
                  <th>{fr ? 'Séjour' : 'Dates'}</th>
                  <th>{fr ? 'Canal & Statut' : 'Channel & Status'}</th>
                  <th>KYC</th>
                  <th className="text-right">{fr ? 'Client a payé' : 'Guest paid'}</th>
                  <th className="text-right">{fr ? 'Frais Airbnb' : 'Airbnb fee'}</th>
                  <th className="text-right">{fr ? 'Vous gagnez' : 'You earn'}</th>
                  <th className="text-right">{fr ? 'Actions' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody>
                {visibleContracts.length === 0 ? (
                  <tr>
                    <td colSpan={9} style={{ textAlign: 'center', padding: 36, color: 'var(--text-muted)' }}>
                      {fr
                        ? 'Aucune réservation trouvée pour ces filtres.'
                        : 'No reservations match these filters.'}
                    </td>
                  </tr>
                ) : (
                  visibleContracts.map((c) => {
                    const nights = computeNightsCount(c.startDate, c.endDate);
                    const isAirbnb = c.bookingSource === 'airbnb';
                    const feeMad = isAirbnb ? c.platformFeeMad || 0 : 0;
                    const netMad = getContractNetPayout(c);
                    const loadingThis = loadingInspectId === c.id;
                    const cancellingThis = cancellingId === c.id;
                    const waUrl = c.userPhone
                      ? buildWhatsAppUrl(
                          c.userPhone,
                          fr
                            ? `Bonjour ${c.userName}, merci pour votre réservation MarrakechHost à ${c.propertyName} (${c.startDate} → ${c.endDate}).`
                            : `Hello ${c.userName}, thank you for your MarrakechHost reservation at ${c.propertyName} (${c.startDate} → ${c.endDate}).`
                        )
                      : '';
                    const isCancellable = c.status === 'sent' || c.status === 'viewed';

                    return (
                      <tr
                        key={c.id}
                        className={cancellingThis ? 'mh-item-deleting' : undefined}
                      >
                        <td>
                          <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
                            {c.userName || '—'}
                          </div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                            {c.userPhone || c.userEmail || '—'}
                          </div>
                          {c.userEmail && c.userPhone && (
                            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                              {c.userEmail}
                            </div>
                          )}
                        </td>
                        <td>
                          <div style={{ fontWeight: 600 }}>{c.propertyName || '—'}</div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                            <span className="mono">{getRefCode(c.id)}</span>
                            {c.title ? ` · ${c.title}` : ''}
                          </div>
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <div style={{ fontSize: 12.5, fontWeight: 600 }}>
                            {c.startDate ? formatDate(c.startDate, language) : '—'}
                            {c.endDate ? ` → ${formatDate(c.endDate, language)}` : ''}
                          </div>
                          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                            {nights > 0
                              ? `${nights} ${fr ? (nights > 1 ? 'nuits' : 'nuit') : nights > 1 ? 'nights' : 'night'}`
                              : fr
                                ? 'Dates flexibles'
                                : 'Open dates'}
                            {(c.depositMad ?? 0) > 0
                              ? ` · ${fr ? 'Caution' : 'Deposit'} ${formatMoney(c.depositMad, cur, language)}`
                              : ''}
                          </div>
                        </td>
                        <td>
                          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 5 }}>
                            <span className={`mh-channel-pill ${isAirbnb ? 'airbnb' : 'direct'}`}>
                              {isAirbnb ? 'Airbnb' : 'Direct'}
                            </span>
                            {renderPhaseBadge(c)}
                          </div>
                        </td>
                        <td>
                          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
                            {c.kycStatus === 'approved' ? (
                              <span className="badge badge-success">
                                <ShieldCheck size={11} />
                                {fr ? 'KYC validé' : 'KYC verified'}
                              </span>
                            ) : c.kycStatus === 'review' ? (
                              <span className="badge badge-warning">
                                {fr ? 'KYC à examiner' : 'KYC review'}
                              </span>
                            ) : c.kycStatus === 'declined' ? (
                              <span className="badge badge-danger">
                                {fr ? 'KYC refusé' : 'KYC declined'}
                              </span>
                            ) : (
                              <span className="badge badge-neutral">
                                {fr ? 'KYC en attente' : 'KYC pending'}
                              </span>
                            )}
                            {c.hasSignature && (
                              <span style={{ fontSize: 11, color: '#059669', fontWeight: 600 }}>
                                ✓ {fr ? 'Signé' : 'Signed'}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="text-right num" style={{ whiteSpace: 'nowrap', fontWeight: 600 }}>
                          {formatMoney(c.rentMad || 0, cur, language)}
                        </td>
                        <td className="text-right num" style={{ whiteSpace: 'nowrap', color: feeMad > 0 ? '#dc2626' : 'var(--text-muted)', fontWeight: feeMad > 0 ? 700 : 400 }}>
                          {feeMad > 0 ? `-${formatMoney(feeMad, cur, language)}` : '—'}
                        </td>
                        <td className="text-right num" style={{ whiteSpace: 'nowrap', fontWeight: 800, color: '#059669' }}>
                          {formatMoney(netMad, cur, language)}
                        </td>
                        <td className="text-right" style={{ whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              disabled={loadingThis}
                              onClick={() => void openInspect(c.id)}
                              title={fr ? 'Voir & Imprimer le contrat' : 'View & Print contract'}
                            >
                              {loadingThis ? <Loader2 size={13} className="spin" /> : <Printer size={13} />}
                              <span>{fr ? 'Contrat' : 'Contract'}</span>
                            </button>
                            {waUrl && (
                              <a
                                href={waUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="btn btn-whatsapp btn-sm"
                                style={{ padding: '0 8px' }}
                                title="WhatsApp"
                              >
                                <MessageCircle size={13} />
                              </a>
                            )}
                            {isCancellable && (
                              <button
                                type="button"
                                className="btn btn-danger-soft btn-sm"
                                style={{ padding: '0 8px' }}
                                disabled={cancellingThis}
                                onClick={() => void cancelContract(c)}
                                title={fr ? 'Annuler & libérer les dates' : 'Cancel & free dates'}
                              >
                                {cancellingThis ? <Loader2 size={13} className="spin" /> : <Ban size={13} />}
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
        </section>
      )}

      {/* Website Reservation Requests */}
      {(filter === 'all' || filter === 'requests' || filter === 'pending' || filter === 'confirmed' || filter === 'cancelled') && (
        <section className="card">
          <div className="mh-card-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Sparkles size={15} color="#0ea5e9" />
              <strong>
                {fr ? 'Demandes de réservation depuis le site' : 'Website Reservation Requests'} ({visibleRequests.length})
              </strong>
            </div>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              {fr
                ? 'Confirmez la demande puis envoyez le contrat officiel.'
                : 'Confirm the request, then send the official contract.'}
            </span>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{fr ? 'Client' : 'Guest'}</th>
                  <th>{fr ? 'Logement' : 'Property'}</th>
                  <th>Type</th>
                  <th>Dates</th>
                  <th className="text-right">{fr ? 'Montant' : 'Amount'}</th>
                  <th className="text-right">{fr ? 'Statut' : 'Status'}</th>
                  <th className="text-right">{fr ? 'Actions' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody>
                {visibleRequests.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                      {fr ? 'Aucune demande site.' : 'No website requests.'}
                    </td>
                  </tr>
                ) : (
                  visibleRequests.map((r) => {
                    const busy = updatingReqId === r.id;
                    return (
                      <tr key={r.id} className={busy ? 'mh-item-busy' : undefined}>
                        <td>
                          <div style={{ fontWeight: 700 }}>{r.userName}</div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{r.userEmail}</div>
                        </td>
                        <td style={{ fontWeight: 600 }}>{r.propertyName}</td>
                        <td>
                          <span className="badge badge-neutral">{r.reservationType}</span>
                          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                            {r.guests} {fr ? 'pers.' : 'guests'}
                          </div>
                        </td>
                        <td style={{ fontSize: 12, whiteSpace: 'nowrap' }}>
                          {formatDate(r.checkIn, language)}
                          {r.checkOut ? ` → ${formatDate(r.checkOut, language)}` : ''}
                        </td>
                        <td className="text-right num" style={{ fontWeight: 600 }}>
                          {r.amountMad > 0 ? formatMoney(r.amountMad, cur, language) : '—'}
                        </td>
                        <td className="text-right">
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
                        </td>
                        <td className="text-right" style={{ whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'inline-flex', gap: 5 }}>
                            {r.status !== 'confirmed' && (
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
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
                                className="btn btn-danger-soft btn-sm"
                                disabled={busy}
                                onClick={() => void handleReqStatus(r.id, 'cancelled')}
                              >
                                {fr ? 'Annuler' : 'Cancel'}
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
        </section>
      )}

      {/* Full Contract Inspect & Print Modal */}
      {inspecting && (
        <div
          className="modal-backdrop legal-print-backdrop"
          onClick={() => setInspecting(null)}
        >
          <div
            className="modal-dialog legal-print-dialog"
            style={{ maxWidth: 920 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header no-print">
              <div>
                <h2 style={{ margin: 0 }}>{inspecting.title}</h2>
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  {inspecting.propertyName} · {inspecting.userName} · {getRefCode(inspecting.id)}
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => window.print()}>
                  <Printer size={13} />
                  <span>{fr ? 'Imprimer / PDF' : 'Print / Save PDF'}</span>
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setInspecting(null)}>
                  <X size={16} />
                </button>
              </div>
            </div>

            {(() => {
              const preview = computeContractEarnings({
                rentMad: inspecting.rentMad,
                bookingSource: inspectSource,
                feeRatePct: inspectFeeRate,
                vatRatePct: inspectVatRate,
                feeOverrideMad: inspectFeeOverride.trim() === '' ? null : Number(inspectFeeOverride),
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
                          className={inspectSource === 'direct' ? 'active' : ''}
                          onClick={() => setInspectSource('direct')}
                        >
                          Direct
                        </button>
                        <button
                          type="button"
                          className={inspectSource === 'airbnb' ? 'active' : ''}
                          onClick={() => setInspectSource('airbnb')}
                        >
                          Airbnb
                        </button>
                      </div>
                    </div>
                    <div className="num" style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                      {fr ? 'Brut' : 'Gross'} <strong>{formatMoney(preview.grossMad, 'MAD', language)}</strong>
                      {inspectSource === 'airbnb' && (
                        <>
                          {' · '}
                          <span style={{ color: '#dc2626', fontWeight: 700 }}>
                            {fr ? 'Frais' : 'Fee'} -{formatMoney(preview.totalFeeMad, 'MAD', language)}
                          </span>
                        </>
                      )}
                      {' · '}
                      <span style={{ color: '#059669', fontWeight: 800 }}>
                        {fr ? 'Vous gagnez' : 'You earn'} {formatMoney(preview.netPayoutMad, 'MAD', language)}
                      </span>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    {inspectSource === 'airbnb' && (
                      <>
                        <input
                          type="number"
                          step="0.1"
                          min={0}
                          max={50}
                          className="input"
                          style={{ width: 68, padding: '5px 8px', fontSize: 12 }}
                          title={fr ? 'Frais hôte (%)' : 'Host fee (%)'}
                          value={inspectFeeRate}
                          onChange={(e) => {
                            setInspectFeeRate(Number(e.target.value));
                            setInspectFeeOverride('');
                          }}
                        />
                        <input
                          type="number"
                          step="1"
                          min={0}
                          max={35}
                          className="input"
                          style={{ width: 60, padding: '5px 8px', fontSize: 12 }}
                          title={fr ? 'TVA (%)' : 'VAT (%)'}
                          value={inspectVatRate}
                          onChange={(e) => {
                            setInspectVatRate(Number(e.target.value));
                            setInspectFeeOverride('');
                          }}
                        />
                        <input
                          type="number"
                          min={0}
                          max={inspecting.rentMad}
                          className="input"
                          style={{ width: 82, padding: '5px 8px', fontSize: 12 }}
                          placeholder={String(preview.totalFeeMad)}
                          title={fr ? 'Frais exacts (MAD)' : 'Exact fee (MAD)'}
                          value={inspectFeeOverride}
                          onChange={(e) => setInspectFeeOverride(e.target.value)}
                        />
                      </>
                    )}
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={savingFinancials}
                      onClick={() => void saveContractFinancials()}
                    >
                      {savingFinancials ? <Loader2 size={12} className="spin" /> : <Check size={12} />}
                      <span>{fr ? 'Enregistrer' : 'Save'}</span>
                    </button>
                  </div>
                </div>
              );
            })()}

            <LegalContractDocument
              contract={inspecting}
              platform={platformLegal}
              language={language}
              showRawIdDoc
            />
          </div>
        </div>
      )}
    </div>
  );
};
