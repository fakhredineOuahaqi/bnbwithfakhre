import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CalendarCheck2,
  Check,
  CreditCard,
  ExternalLink,
  FileSignature,
  MapPin,
  MessageCircle,
  Plus,
  ShieldCheck,
  X,
} from 'lucide-react';
import { compareContractIdentity } from '../utils/identityMatch';
import type {
  ClientContract,
  ClientMessage,
  ClientReservation,
  ExperienceBooking,
  Language,
  MarrakechExperience,
  MarrakechRestaurant,
  NavTab,
} from '../types';
import { useApp } from '../context/AppContext';
import { formatDate, formatMoney } from '../utils/currency';
import { computeMonthSummary } from '../utils/metrics';

interface AdminOverviewHubProps {
  language: Language;
  reservations: ClientReservation[];
  expBookings: ExperienceBooking[];
  experiences: MarrakechExperience[];
  restaurants: MarrakechRestaurant[];
  contracts: ClientContract[];
  messages: ClientMessage[];
  onNavigate: (tab: NavTab) => void;
  onOpenKycReview?: () => void;
  onUpdateReservation: (id: string, status: ClientReservation['status']) => Promise<void>;
  onUpdateExpBooking: (id: string, status: ExperienceBooking['status']) => Promise<void>;
}

export const AdminOverviewHub: React.FC<AdminOverviewHubProps> = ({
  language,
  reservations,
  contracts,
  messages,
  onNavigate,
  onOpenKycReview,
  onUpdateReservation,
}) => {
  const fr = language === 'fr';
  const { state } = useApp();
  const summary = computeMonthSummary(state, state.selectedMonth);

  const pendingStays = reservations.filter((r) => r.status === 'pending');
  const awaitingContracts = contracts.filter((c) => c.status === 'sent' || c.status === 'viewed');
  const kycReviewContracts = contracts.filter(
    (c) => c.kycStatus === 'review' && (c.status === 'sent' || c.status === 'viewed')
  );
  const declinedContracts = contracts.filter((c) => c.status === 'declined');
  const signedContracts = contracts.filter((c) => c.status === 'signed');
  const publicStaysCount = state.properties.filter((p) => p.isPublic !== false).length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Executive MarrakechHost Hero */}
      <section className="pro-hero">
        <div>
          <span className="pro-hero-eyebrow">
            <MapPin size={12} />
            <span>MarrakechHost · Operations Console</span>
          </span>
          <h1>
            {fr
              ? 'Pilotez vos villas, appartements, chambres & contrats'
              : 'Manage your villas, apartments, rooms & contracts'}
          </h1>
          <p>
            {fr
              ? `${kycReviewContracts.length > 0 ? `${kycReviewContracts.length} KYC à vérifier · ` : ''}${pendingStays.length} demande(s) en attente · ${awaitingContracts.length} contrat(s) à signer${declinedContracts.length ? ` · ${declinedContracts.length} refusé(s)` : ''} · ${publicStaysCount} logement(s) en ligne sur MarrakechHost.`
              : `${kycReviewContracts.length > 0 ? `${kycReviewContracts.length} KYC to review · ` : ''}${pendingStays.length} pending request(s) · ${awaitingContracts.length} contract(s) awaiting signature${declinedContracts.length ? ` · ${declinedContracts.length} declined` : ''} · ${publicStaysCount} live stay(s) on MarrakechHost.`}
          </p>
        </div>

        <div className="pro-hero-actions">
          <button
            type="button"
            className="btn btn-primary"
            style={{ borderRadius: 999, padding: '11px 18px' }}
            onClick={() => onNavigate('contracts')}
          >
            <FileSignature size={15} />
            <span>{fr ? 'Envoyer un contrat' : 'Send Contract'}</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ borderRadius: 999, padding: '11px 18px', background: 'rgba(255,255,255,0.1)', color: '#fff', borderColor: 'rgba(255,255,255,0.2)' }}
            onClick={() => onNavigate('properties')}
          >
            <Plus size={15} />
            <span>{fr ? 'Gérer les biens' : 'Manage Stays'}</span>
          </button>
        </div>
      </section>

      {/* Urgent KYC Verification Queue */}
      {kycReviewContracts.length > 0 && (
        <section className="pro-panel" style={{ borderColor: 'rgba(217, 119, 6, 0.45)', background: 'rgba(245, 158, 11, 0.06)' }}>
          <div className="pro-panel-head" style={{ borderBottomColor: 'rgba(217, 119, 6, 0.2)' }}>
            <h2 style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: '#92400e' }}>
              <ShieldCheck size={18} />
              <span>
                {fr
                  ? `Documents reçus — validation KYC requise (${kycReviewContracts.length})`
                  : `ID documents submitted — review required (${kycReviewContracts.length})`}
              </span>
            </h2>
            <a
              href="https://portal2.idanalyzer.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-secondary btn-sm"
              style={{ textDecoration: 'none' }}
            >
              <ExternalLink size={13} />
              <span>{fr ? 'Ouvrir ID Analyzer' : 'Open ID Analyzer'}</span>
            </a>
          </div>
          <div>
            {kycReviewContracts.map((c) => {
              const idCmp = compareContractIdentity(c);
              return (
                <div key={c.id} className="pro-queue-item" style={{ borderBottomColor: 'rgba(217, 119, 6, 0.14)' }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                      <span className="badge badge-warning">KYC</span>
                      {idCmp.hasMismatch ? (
                        <span className="badge badge-danger" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <AlertTriangle size={11} />
                          {idCmp.nameStatus === 'mismatch' && idCmp.dobStatus === 'mismatch'
                            ? fr ? 'Nom & date différents !' : 'Name & DOB mismatch!'
                            : idCmp.nameStatus === 'mismatch'
                              ? fr ? 'Nom différent !' : 'Name mismatch!'
                              : fr ? 'Date différente !' : 'DOB mismatch!'}
                        </span>
                      ) : idCmp.hasPartial ? (
                        <span className="badge badge-warning">
                          {fr ? 'Orthographe proche' : 'Close spelling'}
                        </span>
                      ) : idCmp.nameStatus === 'match' ? (
                        <span className="badge badge-success">
                          {fr ? 'Nom conforme' : 'Name match'}
                        </span>
                      ) : null}
                      <strong style={{ fontSize: 13.5 }}>{c.userName || 'Guest'}</strong>
                      <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>· {c.propertyName}</span>
                    </div>
                    {(idCmp.hasMismatch || idCmp.hasPartial) && idCmp.verifiedName && (
                      <div style={{ fontSize: 12, color: idCmp.hasMismatch ? '#b91c1c' : '#92400e', fontWeight: 700, marginTop: 3 }}>
                        {fr ? 'Saisi :' : 'Typed:'} « {idCmp.typedName || '—'} » → {fr ? 'CNIE :' : 'ID:'} « {idCmp.verifiedName} »
                      </div>
                    )}
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 3 }}>
                      {c.startDate && c.endDate ? `${formatDate(c.startDate, language)} → ${formatDate(c.endDate, language)}` : c.title}
                      {c.kycTransactionId ? ` · TX ${c.kycTransactionId.slice(0, 10)}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => (onOpenKycReview ? onOpenKycReview() : onNavigate('contracts'))}
                  >
                    <span>{fr ? 'Valider / Refuser' : 'Review'}</span>
                    <ArrowRight size={13} />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Executive KPI Strip */}
      <div className="pro-kpi-grid">
        <button type="button" className="pro-kpi-card" onClick={() => onNavigate('reservations')}>
          <div className="pro-kpi-top">
            <span className="pro-kpi-label">{fr ? 'Réservations confirmées' : 'Confirmed Reservations'}</span>
            <span className="pro-kpi-icon coral"><CalendarCheck2 size={17} /></span>
          </div>
          <div className="pro-kpi-value num">{signedContracts.length}</div>
          <div className="pro-kpi-foot">
            {pendingStays.length} {fr ? 'demande(s) en attente' : 'pending request(s)'}
          </div>
        </button>

        <button type="button" className="pro-kpi-card" onClick={() => onNavigate('properties')}>
          <div className="pro-kpi-top">
            <span className="pro-kpi-label">{fr ? 'Villas, Apparts & Chambres' : 'Active Properties'}</span>
            <span className="pro-kpi-icon amber"><Building2 size={17} /></span>
          </div>
          <div className="pro-kpi-value num">{state.properties.length}</div>
          <div className="pro-kpi-foot">
            {publicStaysCount} {fr ? 'visibles en ligne' : 'published live'}
          </div>
        </button>

        <button type="button" className="pro-kpi-card" onClick={() => onNavigate('contracts')}>
          <div className="pro-kpi-top">
            <span className="pro-kpi-label">{fr ? 'Contrats signés' : 'Contracts Signed'}</span>
            <span className="pro-kpi-icon emerald"><FileSignature size={17} /></span>
          </div>
          <div className="pro-kpi-value num">
            {signedContracts.length}
            <span style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-muted)', marginLeft: 4 }}>
              / {contracts.length}
            </span>
          </div>
          <div className="pro-kpi-foot">
            {declinedContracts.length > 0
              ? fr
                ? `${awaitingContracts.length} en attente · ${declinedContracts.length} refusé(s)`
                : `${awaitingContracts.length} pending · ${declinedContracts.length} declined`
              : `${awaitingContracts.length} ${fr ? 'en attente de signature' : 'awaiting signature'}`}
          </div>
        </button>

        <button type="button" className="pro-kpi-card" onClick={() => onNavigate('financials')}>
          <div className="pro-kpi-top">
            <span className="pro-kpi-label">{fr ? 'Revenus & Dépenses' : 'Income & Expenses'}</span>
            <span className="pro-kpi-icon slate"><CreditCard size={17} /></span>
          </div>
          <div className="pro-kpi-value num" style={{ fontSize: 22 }}>
            {formatMoney(summary.collectedMad, state.currency, language)}
          </div>
          <div className="pro-kpi-foot">
            {fr ? 'Suivi net par logement' : 'Per-property profit tracking'}
          </div>
        </button>
      </div>

      {/* Main Split: Action Queue + Quick Actions & Recent Messages */}
      <div className="pro-split-grid">
        <div className="pro-panel">
          <div className="pro-panel-head">
            <h2>{fr ? 'Demandes en attente' : 'Action Queue'}</h2>
            <span className="badge badge-warning">
              {pendingStays.length} {fr ? 'en attente' : 'pending'}
            </span>
          </div>

          {pendingStays.length === 0 ? (
            <div style={{ padding: 36, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13.5 }}>
              {fr
                ? 'Tout est à jour ! Aucune demande de séjour en attente.'
                : 'All caught up! Zero pending stay requests.'}
            </div>
          ) : (
            <div>
              {pendingStays.slice(0, 6).map((r) => (
                <div key={r.id} className="pro-queue-item">
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                      <span className="badge badge-neutral">STAY</span>
                      <strong style={{ fontSize: 13.5 }}>{r.propertyName}</strong>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 3 }}>
                      {r.userName} · {formatDate(r.checkIn, language)} · {r.guests} {fr ? 'pers.' : 'guests'}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => void onUpdateReservation(r.id, 'confirmed')}
                      title={fr ? 'Confirmer' : 'Confirm'}
                    >
                      <Check size={14} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger-soft btn-sm"
                      onClick={() => void onUpdateReservation(r.id, 'cancelled')}
                      title={fr ? 'Annuler' : 'Cancel'}
                    >
                      <X size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="pro-panel">
            <div className="pro-panel-head">
              <h3>{fr ? 'Actions rapides' : 'Quick Actions'}</h3>
            </div>
            <div className="pro-quick-grid">
              <button type="button" className="pro-quick-btn" onClick={() => onNavigate('contracts')}>
                <FileSignature size={18} color="#FF385C" />
                <strong>{fr ? 'Envoyer un contrat' : 'Send Contract'}</strong>
                <span>{fr ? 'PDF & e-signature' : 'PDF & e-signature'}</span>
              </button>
              <button type="button" className="pro-quick-btn" onClick={() => onNavigate('properties')}>
                <Building2 size={18} color="#047857" />
                <strong>{fr ? 'Villas & Apparts' : 'Manage Stays'}</strong>
                <span>{publicStaysCount} {fr ? 'visibles en ligne' : 'published live'}</span>
              </button>
              <button type="button" className="pro-quick-btn" onClick={() => onNavigate('reservations')}>
                <CalendarCheck2 size={18} color="#b45309" />
                <strong>{fr ? 'Réservations' : 'Reservations'}</strong>
                <span>{signedContracts.length} {fr ? 'confirmée(s)' : 'confirmed'}</span>
              </button>
              <button type="button" className="pro-quick-btn" onClick={() => onNavigate('financials')}>
                <CreditCard size={18} color="#2563eb" />
                <strong>{fr ? 'Revenus & Dépenses' : 'Income & Expenses'}</strong>
                <span>{fr ? 'Par logement' : 'By property'}</span>
              </button>
            </div>
          </div>

          <div className="pro-panel">
            <div className="pro-panel-head">
              <h3>{fr ? 'Derniers messages invités' : 'Recent Guest Messages'}</h3>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => onNavigate('clients')}
              >
                <ArrowRight size={14} />
              </button>
            </div>
            {messages.length === 0 ? (
              <div style={{ padding: 24, textAlign: 'center', fontSize: 13, color: 'var(--text-muted)' }}>
                {fr ? 'Aucun message récent.' : 'No guest messages yet.'}
              </div>
            ) : (
              messages.slice(0, 4).map((m) => (
                <div key={m.id} className="pro-queue-item" style={{ padding: '11px 18px' }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 12.5, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                      <MessageCircle size={12} color="var(--accent)" />
                      <span>{m.clientName || m.senderName}</span>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 280 }}>
                      {m.body}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
