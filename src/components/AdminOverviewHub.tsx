import React from 'react';
import {
  ArrowRight,
  Building2,
  CalendarCheck2,
  Check,
  Compass,
  FileSignature,
  MapPin,
  MessageCircle,
  Plus,
  UtensilsCrossed,
  X,
} from 'lucide-react';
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
  onUpdateReservation: (id: string, status: ClientReservation['status']) => Promise<void>;
  onUpdateExpBooking: (id: string, status: ExperienceBooking['status']) => Promise<void>;
}

export const AdminOverviewHub: React.FC<AdminOverviewHubProps> = ({
  language,
  reservations,
  expBookings,
  experiences,
  restaurants,
  contracts,
  messages,
  onNavigate,
  onUpdateReservation,
  onUpdateExpBooking,
}) => {
  const fr = language === 'fr';
  const { state } = useApp();
  const summary = computeMonthSummary(state, state.selectedMonth);

  const pendingStays = reservations.filter((r) => r.status === 'pending');
  const pendingTours = expBookings.filter((b) => b.status === 'pending');
  const awaitingContracts = contracts.filter((c) => c.status === 'sent' || c.status === 'viewed');
  const declinedContracts = contracts.filter((c) => c.status === 'declined');
  const signedContracts = contracts.filter((c) => c.status === 'signed');
  const publicStaysCount = state.properties.filter((p) => p.isPublic !== false).length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Executive Marrakech Host Hero */}
      <section className="pro-hero">
        <div>
          <span className="pro-hero-eyebrow">
            <MapPin size={12} />
            <span>{fr ? 'MarrakechHost Marrakech · Operations Console' : 'MarrakechHost Marrakech · Operations Console'}</span>
          </span>
          <h1>
            {fr
              ? 'Pilotez les villas, tours, restaurants & contrats'
              : 'Command stays, tours, dining pins & contracts'}
          </h1>
          <p>
            {fr
              ? `${pendingStays.length + pendingTours.length} demande(s) en attente · ${awaitingContracts.length} contrat(s) à signer${declinedContracts.length ? ` · ${declinedContracts.length} refusé(s)` : ''} · ${publicStaysCount} logement(s) en ligne sur MarrakechHost.`
              : `${pendingStays.length + pendingTours.length} pending request(s) · ${awaitingContracts.length} contract(s) awaiting signature${declinedContracts.length ? ` · ${declinedContracts.length} declined` : ''} · ${publicStaysCount} live stay(s) on MarrakechHost.`}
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

      {/* Executive KPI Strip */}
      <div className="pro-kpi-grid">
        <button type="button" className="pro-kpi-card" onClick={() => onNavigate('reservations')}>
          <div className="pro-kpi-top">
            <span className="pro-kpi-label">{fr ? 'Réservations séjours' : 'Stay Reservations'}</span>
            <span className="pro-kpi-icon coral"><CalendarCheck2 size={17} /></span>
          </div>
          <div className="pro-kpi-value num">{pendingStays.length}</div>
          <div className="pro-kpi-foot">
            {reservations.length} {fr ? 'au total · en attente' : 'total · pending action'}
          </div>
        </button>

        <button type="button" className="pro-kpi-card" onClick={() => onNavigate('experiences')}>
          <div className="pro-kpi-top">
            <span className="pro-kpi-label">{fr ? 'Tours & Events' : 'Tour Bookings'}</span>
            <span className="pro-kpi-icon amber"><Compass size={17} /></span>
          </div>
          <div className="pro-kpi-value num">{pendingTours.length}</div>
          <div className="pro-kpi-foot">
            {experiences.length} {fr ? 'expériences actives' : 'active experiences'}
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
            <span className="pro-kpi-label">{fr ? 'Encaissé ce mois' : 'Collected This Month'}</span>
            <span className="pro-kpi-icon slate"><Building2 size={17} /></span>
          </div>
          <div className="pro-kpi-value num" style={{ fontSize: 22 }}>
            {formatMoney(summary.collectedMad, state.currency, language)}
          </div>
          <div className="pro-kpi-foot">
            {Math.round(summary.collectionRate)}% · {publicStaysCount} {fr ? 'biens en ligne' : 'stays live'}
          </div>
        </button>
      </div>

      {/* Main Split: Action Queue + Quick Actions & Recent Messages */}
      <div className="pro-split-grid">
        <div className="pro-panel">
          <div className="pro-panel-head">
            <h2>{fr ? 'File d’actions immédiates' : 'Action Queue'}</h2>
            <span className="badge badge-warning">
              {pendingStays.length + pendingTours.length} {fr ? 'en attente' : 'pending'}
            </span>
          </div>

          {pendingStays.length === 0 && pendingTours.length === 0 ? (
            <div style={{ padding: 36, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13.5 }}>
              {fr
                ? 'Tout est à jour ! Aucune réservation en attente.'
                : 'All caught up! Zero pending stay or tour requests.'}
            </div>
          ) : (
            <div>
              {pendingStays.slice(0, 5).map((r) => (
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
                      title="Confirm"
                    >
                      <Check size={14} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger-soft btn-sm"
                      onClick={() => void onUpdateReservation(r.id, 'cancelled')}
                      title="Cancel"
                    >
                      <X size={14} />
                    </button>
                  </div>
                </div>
              ))}

              {pendingTours.slice(0, 5).map((b) => (
                <div key={b.id} className="pro-queue-item">
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                      <span className="badge badge-warning">TOUR</span>
                      <strong style={{ fontSize: 13.5 }}>{b.experienceTitle}</strong>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 3 }}>
                      {b.userName} · {formatDate(b.bookingDate, language)} {b.timeSlot} ·{' '}
                      <strong>{formatMoney(b.totalMad, 'MAD', language)}</strong>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => void onUpdateExpBooking(b.id, 'confirmed')}
                      title="Confirm"
                    >
                      <Check size={14} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger-soft btn-sm"
                      onClick={() => void onUpdateExpBooking(b.id, 'cancelled')}
                      title="Cancel"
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
                <strong>{fr ? 'Villas & Apparts' : 'Add Stay'}</strong>
                <span>{publicStaysCount} {fr ? 'visibles en ligne' : 'published live'}</span>
              </button>
              <button type="button" className="pro-quick-btn" onClick={() => onNavigate('experiences')}>
                <Compass size={18} color="#b45309" />
                <strong>{fr ? 'Tours & Events' : 'Add Tour'}</strong>
                <span>{experiences.length} {fr ? 'au catalogue' : 'listed'}</span>
              </button>
              <button type="button" className="pro-quick-btn" onClick={() => onNavigate('dining')}>
                <UtensilsCrossed size={18} color="#2563eb" />
                <strong>{fr ? 'Partager un Pin' : 'Share Dining Pin'}</strong>
                <span>{restaurants.length} {fr ? 'adresses' : 'restaurants'}</span>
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
