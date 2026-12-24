import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarCheck2,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  Home,
  KeyRound,
  Mail,
  MapPin,
  MessageCircle,
  Moon,
  Phone,
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
  Star,
  Sun,
  User,
  Wifi,
  Wrench,
  X,
  LogOut,
  ExternalLink,
  Clock,
  Building2,
} from 'lucide-react';
import type {
  AuthUser,
  ClientMessage,
  ClientReservation,
  ClientTicket,
  Currency,
  Property,
} from '../types';
import { useApp } from '../context/AppContext';
import { CURRENCY_META, formatDate, formatMoney } from '../utils/currency';
import { MenzilLogo } from './MenzilLogo';
import { ReceiptModal } from './ReceiptModal';

import photo1 from '../assets/gallery/photo1.jpg?inline';
import photo2 from '../assets/gallery/photo2.jpg?inline';
import photo3 from '../assets/gallery/photo3.jpg?inline';
import photo4 from '../assets/gallery/photo4.jpg?inline';
import photo5 from '../assets/gallery/photo5.jpg?inline';

const FALLBACK_PHOTOS = [photo1, photo2, photo3, photo4, photo5];

type ClientTab = 'home' | 'reservations' | 'contract' | 'repairs' | 'messages' | 'profile';

const TICKET_STEPS: ClientTicket['status'][] = [
  'submitted',
  'assigned',
  'scheduled',
  'in_progress',
  'resolved',
];

const REPAIR_CATEGORIES = [
  { id: 'plumbing', fr: 'Plomberie', en: 'Plumbing', emoji: '🚿' },
  { id: 'electrical', fr: 'Électricité', en: 'Electrical', emoji: '⚡' },
  { id: 'hvac', fr: 'Climatisation', en: 'AC / Heating', emoji: '❄️' },
  { id: 'wifi', fr: 'Wi-Fi / Fibre', en: 'Wi-Fi / Tech', emoji: '📶' },
  { id: 'carpentry', fr: 'Serrure / Porte', en: 'Locks / Doors', emoji: '🔐' },
  { id: 'general', fr: 'Autre', en: 'General', emoji: '🛠️' },
];

interface ClientDashboardProps {
  authUser: AuthUser;
  onUserUpdate: (user: AuthUser) => void;
  onLogout: () => void;
}

export const ClientDashboard: React.FC<ClientDashboardProps> = ({
  authUser,
  onUserUpdate,
  onLogout,
}) => {
  const { state, setLanguage, setCurrency, toggleTheme } = useApp();
  const fr = state.language === 'fr';
  const cur = state.currency;

  const [tab, setTab] = useState<ClientTab>('home');
  const [reservations, setReservations] = useState<ClientReservation[]>([]);
  const [tickets, setTickets] = useState<ClientTicket[]>([]);
  const [messages, setMessages] = useState<ClientMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [cityFilter, setCityFilter] = useState('all');
  const [copiedWifi, setCopiedWifi] = useState(false);

  // Booking modal state
  const [bookingProp, setBookingProp] = useState<Property | null>(null);
  const [bookType, setBookType] = useState<'viewing' | 'lease_request' | 'short_stay'>('viewing');
  const [bookCheckIn, setBookCheckIn] = useState('2027-01-05');
  const [bookCheckOut, setBookCheckOut] = useState('2027-01-12');
  const [bookGuests, setBookGuests] = useState(2);
  const [bookNotes, setBookNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Repair wizard modal state
  const [repairOpen, setRepairOpen] = useState(false);
  const [repairStep, setRepairStep] = useState<1 | 2 | 3>(1);
  const [repairCat, setRepairCat] = useState('plumbing');
  const [repairProp, setRepairProp] = useState('');
  const [repairTitle, setRepairTitle] = useState('');
  const [repairDesc, setRepairDesc] = useState('');
  const [repairPriority, setRepairPriority] = useState<ClientTicket['priority']>('medium');
  const [repairAllowEntry, setRepairAllowEntry] = useState(true);

  // Messaging state
  const [msgTopic, setMsgTopic] = useState('general');
  const [msgInput, setMsgInput] = useState('');
  const chatBottomRef = useRef<HTMLDivElement | null>(null);

  // Profile form state
  const [profName, setProfName] = useState(authUser.fullName);
  const [profCode, setProfCode] = useState(authUser.countryCode || '+212');
  const [profPhone, setProfPhone] = useState(authUser.phone || '');

  // Printable modal state
  const [receiptOpen, setReceiptOpen] = useState<
    | { mode: 'lease' }
    | { mode: 'receipt'; paymentId: string }
    | null
  >(null);

  const notify = (kind: 'ok' | 'err', text: string) => {
    setToast({ kind, text });
    window.setTimeout(() => setToast(null), 3600);
  };

  const fetchHub = useCallback(async () => {
    try {
      const res = await fetch('/api/client/hub', { credentials: 'same-origin' });
      if (!res.ok) {
        setLoading(false);
        return;
      }
      const data = await res.json();
      setReservations(Array.isArray(data.reservations) ? data.reservations : []);
      setTickets(Array.isArray(data.tickets) ? data.tickets : []);
      setMessages(Array.isArray(data.messages) ? data.messages : []);
    } catch {
      // Keep UI usable on transient errors
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchHub();
  }, [fetchHub]);

  // Match client email to an existing lease/tenant record if landlord added them
  const matchedLeaseInfo = useMemo(() => {
    const emailLower = authUser.email.trim().toLowerCase();
    const tenant = state.tenants.find(
      (t) => t.email.trim().toLowerCase() === emailLower
    );
    if (!tenant) return null;
    const lease = state.leases.find(
      (l) => l.tenantId === tenant.id && l.status === 'active'
    );
    if (!lease) return null;
    const property = state.properties.find((p) => p.id === lease.propertyId);
    if (!property) return null;
    const payments = state.payments
      .filter((p) => p.leaseId === lease.id)
      .sort((a, b) => b.month.localeCompare(a.month));
    return { tenant, lease, property, payments };
  }, [authUser.email, state.tenants, state.leases, state.properties, state.payments]);

  const activeReservation = useMemo(
    () =>
      reservations.find((r) => r.status === 'confirmed') ??
      reservations.find((r) => r.status === 'pending') ??
      null,
    [reservations]
  );

  const openTicketsCount = useMemo(
    () => tickets.filter((t) => t.status !== 'resolved').length,
    [tickets]
  );

  const firstName = (authUser.fullName || 'Guest').split(/\s+/)[0];
  const initials = (authUser.fullName || 'U')
    .split(/\s+/)
    .filter(Boolean)
    .map((s) => s[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const cities = useMemo(
    () => Array.from(new Set(state.properties.map((p) => p.city))).sort(),
    [state.properties]
  );

  const browsableProperties = useMemo(() => {
    return state.properties
      .filter((p) => (cityFilter === 'all' ? true : p.city === cityFilter))
      .map((p, idx) => ({
        ...p,
        displayImg: p.imageUrl || FALLBACK_PHOTOS[idx % FALLBACK_PHOTOS.length],
      }));
  }, [state.properties, cityFilter]);

  const leaseProgressPct = useMemo(() => {
    if (!matchedLeaseInfo) return 0;
    const start = new Date(matchedLeaseInfo.lease.startDate).getTime();
    const end = new Date(matchedLeaseInfo.lease.endDate).getTime();
    const now = new Date('2026-12-24').getTime();
    if (end <= start) return 100;
    return Math.max(0, Math.min(100, Math.round(((now - start) / (end - start)) * 100)));
  }, [matchedLeaseInfo]);

  const daysRemaining = useMemo(() => {
    if (!matchedLeaseInfo) return 0;
    const end = new Date(matchedLeaseInfo.lease.endDate).getTime();
    const now = new Date('2026-12-24').getTime();
    return Math.max(0, Math.ceil((end - now) / (1000 * 60 * 60 * 24)));
  }, [matchedLeaseInfo]);

  const estimateBookingAmount = (prop: Property) => {
    if (bookType === 'viewing') return 0;
    if (bookType === 'lease_request') return prop.baseRentMad + prop.syndicMad;
    const inMs = new Date(bookCheckIn).getTime();
    const outMs = new Date(bookCheckOut).getTime();
    const nights = Math.max(1, Math.round((outMs - inMs) / (1000 * 60 * 60 * 24)));
    return Math.round(((prop.baseRentMad + prop.syndicMad) / 22) * nights);
  };

  const handleCreateReservation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookingProp) return;
    setSubmitting(true);
    try {
      const amountMad = estimateBookingAmount(bookingProp);
      const res = await fetch('/api/client/hub', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          kind: 'reservation',
          propertyId: bookingProp.id,
          propertyName: bookingProp.name,
          reservationType: bookType,
          checkIn: bookCheckIn,
          checkOut: bookType === 'short_stay' ? bookCheckOut : '',
          guests: bookGuests,
          amountMad,
          notes: bookNotes,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        notify('err', data.message || (fr ? 'Erreur lors de la réservation.' : 'Could not save reservation.'));
        return;
      }
      setReservations((prev) => [data.reservation as ClientReservation, ...prev]);
      setBookingProp(null);
      setBookNotes('');
      setTab('reservations');
      notify(
        'ok',
        fr
          ? 'Demande envoyée à Fakhredine ! Suivez son statut ici.'
          : 'Request sent to Fakhredine! Track confirmation status here.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelReservation = async (id: string) => {
    if (!window.confirm(fr ? 'Annuler cette demande ?' : 'Cancel this reservation request?')) return;
    const res = await fetch('/api/client/hub', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ kind: 'cancel_reservation', id }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.reservation) {
      setReservations((prev) =>
        prev.map((r) => (r.id === id ? (data.reservation as ClientReservation) : r))
      );
      notify('ok', fr ? 'Réservation annulée.' : 'Reservation cancelled.');
    }
  };

  const handleCreateTicket = async () => {
    if (repairTitle.trim().length < 3) {
      notify('err', fr ? 'Ajoutez un titre court.' : 'Please enter a short issue title.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/client/hub', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          kind: 'ticket',
          propertyName:
            repairProp ||
            matchedLeaseInfo?.property.name ||
            activeReservation?.propertyName ||
            'Menzil Residence',
          category: repairCat,
          title: repairTitle.trim(),
          description: repairDesc.trim(),
          priority: repairPriority,
          allowEntry: repairAllowEntry,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        notify('err', data.message || 'Error');
        return;
      }
      setTickets((prev) => [data.ticket as ClientTicket, ...prev]);
      setRepairOpen(false);
      setRepairStep(1);
      setRepairTitle('');
      setRepairDesc('');
      setTab('repairs');
      notify('ok', fr ? 'Demande d’intervention envoyée !' : 'Repair request submitted!');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRateTicket = async (id: string, rating: number) => {
    const res = await fetch('/api/client/hub', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ kind: 'rate_ticket', id, rating }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ticket) {
      setTickets((prev) => prev.map((t) => (t.id === id ? (data.ticket as ClientTicket) : t)));
      notify('ok', fr ? 'Merci pour votre avis !' : 'Thanks for rating the repair!');
    }
  };

  const handleSendMessage = async (e: React.FormEvent, overrideText?: string) => {
    e.preventDefault();
    const text = (overrideText ?? msgInput).trim();
    if (!text) return;
    const res = await fetch('/api/client/hub', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ kind: 'message', topic: msgTopic, body: text }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.message) {
      setMessages((prev) => [...prev, data.message as ClientMessage]);
      if (!overrideText) setMsgInput('');
      window.setTimeout(() => chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 40);
    } else {
      notify('err', data.message || 'Error');
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/client/hub', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({
        kind: 'profile',
        fullName: profName.trim(),
        countryCode: profCode,
        phone: profPhone.trim(),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.user) {
      onUserUpdate(data.user as AuthUser);
      notify('ok', fr ? 'Profil mis à jour.' : 'Profile updated.');
    } else {
      notify('err', data.message || 'Error');
    }
  };

  const openWhatsAppHost = (customText?: string) => {
    const digits = state.landlord.phone.replace(/[^0-9]/g, '') || '212661428815';
    const text =
      customText ||
      (fr
        ? `Bonjour ${state.landlord.name}, c’est ${authUser.fullName} depuis mon espace client Menzil.`
        : `Hi ${state.landlord.name}, this is ${authUser.fullName} reaching out from my Menzil Client Portal.`);
    window.open(
      `https://wa.me/${digits}?text=${encodeURIComponent(text)}`,
      '_blank',
      'noopener,noreferrer'
    );
  };

  const navItems: { id: ClientTab; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'home', label: fr ? 'Mon espace' : 'My Home', icon: <Home size={17} /> },
    {
      id: 'reservations',
      label: fr ? 'Réservations' : 'Reservations',
      icon: <CalendarCheck2 size={17} />,
      badge: reservations.length || undefined,
    },
    { id: 'contract', label: fr ? 'Contrat & Reçus' : 'Contract & Docs', icon: <FileText size={17} /> },
    {
      id: 'repairs',
      label: fr ? 'Assistance' : 'Repairs',
      icon: <Wrench size={17} />,
      badge: openTicketsCount || undefined,
    },
    {
      id: 'messages',
      label: fr ? 'Contacter' : 'Messages',
      icon: <MessageCircle size={17} />,
      badge: messages.length || undefined,
    },
    { id: 'profile', label: fr ? 'Mon profil' : 'Profile', icon: <User size={17} /> },
  ];

  const heroImage =
    matchedLeaseInfo?.property.imageUrl ||
    browsableProperties.find((p) => p.id === activeReservation?.propertyId)?.displayImg ||
    photo1;

  const statusLabel = (s: string) => {
    if (fr) {
      return (
        {
          pending: 'En attente',
          confirmed: 'Confirmée',
          cancelled: 'Annulée',
          submitted: 'Envoyé',
          assigned: 'Assigné',
          scheduled: 'Planifié',
          in_progress: 'En cours',
          resolved: 'Résolu',
        }[s] ?? s
      );
    }
    return s.replace('_', ' ');
  };

  return (
    <div className="app-shell client-portal-shell">
      {/* Desktop Client Sidebar */}
      <aside className="sidebar" aria-label="Client navigation">
        <div className="sidebar-brand" style={{ paddingBottom: 16 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <MenzilLogo size="md" />
            <span className="client-portal-chip">
              <Sparkles size={11} />
              <span>{fr ? 'ESPACE CLIENT' : 'CLIENT PORTAL'}</span>
            </span>
          </div>
        </div>

        <nav className="sidebar-nav">
          {navItems.map((item) => (
            <button
              key={item.id}
              id={`client-nav-${item.id}`}
              type="button"
              className={`nav-item ${tab === item.id ? 'active' : ''}`}
              onClick={() => setTab(item.id)}
            >
              <span className="nav-item-left">
                {item.icon}
                <span>{item.label}</span>
              </span>
              {item.badge !== undefined && (
                <span className="nav-badge neutral">{item.badge}</span>
              )}
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <button
            type="button"
            className="btn btn-whatsapp btn-sm"
            style={{ width: '100%' }}
            onClick={() => openWhatsAppHost()}
          >
            <MessageCircle size={14} />
            <span>{fr ? 'WhatsApp Direct' : 'WhatsApp Host'}</span>
          </button>

          <div className="landlord-card">
            {authUser.avatarUrl ? (
              <img
                src={authUser.avatarUrl}
                alt={authUser.fullName}
                className="landlord-avatar"
                style={{ objectFit: 'cover' }}
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="landlord-avatar">{initials}</div>
            )}
            <div style={{ minWidth: 0 }}>
              <div className="landlord-name" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {authUser.fullName}
              </div>
              <div className="landlord-city" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {authUser.email}
              </div>
            </div>
          </div>

          <button
            type="button"
            id="client-logout-btn"
            className="btn btn-danger-soft btn-sm"
            style={{ justifyContent: 'flex-start', width: '100%' }}
            onClick={onLogout}
          >
            <LogOut size={13} />
            <span>{fr ? 'Déconnexion' : 'Sign out'}</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <div className="mobile-brand">
              <MenzilLogo size="sm" />
            </div>
            <div className="client-topbar-greeting">
              {fr ? `Bonjour, ${firstName}` : `Welcome back, ${firstName}`}
            </div>
          </div>

          <div className="topbar-controls">
            <select
              aria-label="Currency"
              className="control-select mono"
              value={state.currency}
              onChange={(e) => setCurrency(e.target.value as Currency)}
            >
              {(Object.keys(CURRENCY_META) as Currency[]).map((code) => (
                <option key={code} value={code}>
                  {CURRENCY_META[code].label}
                </option>
              ))}
            </select>

            <div className="segmented" role="group" aria-label="Language">
              <button type="button" className={fr ? 'active' : ''} onClick={() => setLanguage('fr')}>
                FR
              </button>
              <button type="button" className={!fr ? 'active' : ''} onClick={() => setLanguage('en')}>
                EN
              </button>
            </div>

            <button
              type="button"
              className="icon-btn"
              onClick={toggleTheme}
              aria-label="Toggle theme"
            >
              {state.theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
            </button>
          </div>
        </header>

        <main className="page-content">
          {toast && (
            <div className={`admin-banner ${toast.kind}`} style={{ marginBottom: 16 }} role="status">
              {toast.kind === 'ok' && <CheckCircle2 size={15} />}
              <span>{toast.text}</span>
            </div>
          )}

          {/* ============ TAB 1: HOME / MY STAY ============ */}
          {tab === 'home' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
              {/* Hero Hospitality Card */}
              <section className="client-hero-card">
                <img src={heroImage} alt="Menzil property" className="client-hero-img" />
                <div className="client-hero-scrim" />
                <div className="client-hero-content">
                  <span className="client-hero-pill">
                    {matchedLeaseInfo
                      ? fr
                        ? 'BAIL ACTIF'
                        : 'ACTIVE LEASE'
                      : activeReservation
                        ? `${fr ? 'RÉSERVATION' : 'RESERVATION'} · ${statusLabel(activeReservation.status).toUpperCase()}`
                        : fr
                          ? 'BIENVENUE CHEZ MENZIL'
                          : 'WELCOME TO MENZIL'}
                  </span>
                  <h1>
                    {matchedLeaseInfo
                      ? matchedLeaseInfo.property.name
                      : activeReservation
                        ? activeReservation.propertyName
                        : fr
                          ? 'Trouvez votre prochain séjour ou logement au Maroc'
                          : 'Find, reserve & manage your stay effortlessly'}
                  </h1>
                  <p>
                    {matchedLeaseInfo
                      ? `${matchedLeaseInfo.property.address} · ${daysRemaining} ${fr ? 'jours restants sur votre bail' : 'days remaining on lease'}`
                      : activeReservation
                        ? `${fr ? 'Arrivée prévue' : 'Check-in / Move-in'}: ${formatDate(activeReservation.checkIn, state.language)} · ${activeReservation.guests} ${fr ? 'personne(s)' : 'guest(s)'}`
                        : fr
                          ? 'Consultez vos réservations, votre contrat de bail, vos quittances et échangez directement avec Fakhredine en un clic.'
                          : 'View your reservations, lease contract, rent receipts, report repairs, and reach Fakhredine directly anytime.'}
                  </p>
                  <div className="client-hero-ctas">
                    <button
                      type="button"
                      className="btn-hero-primary"
                      style={{ height: 42, padding: '0 20px', fontSize: 13.5 }}
                      onClick={() => setTab(matchedLeaseInfo ? 'contract' : 'reservations')}
                    >
                      <span>
                        {matchedLeaseInfo
                          ? fr
                            ? 'Voir mon contrat'
                            : 'View my contract'
                          : fr
                            ? 'Réserver un bien'
                            : 'Browse & Reserve'}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="client-hero-ghost-btn"
                      onClick={() => setTab('messages')}
                    >
                      <MessageCircle size={15} />
                      <span>{fr ? 'Contacter Fakhredine' : 'Message Host'}</span>
                    </button>
                  </div>
                </div>
              </section>

              {/* 4 Quick Glance Cards */}
              <section className="kpi-grid" style={{ marginBottom: 0 }}>
                <button
                  type="button"
                  className="kpi-card client-stat-btn"
                  onClick={() => setTab('reservations')}
                >
                  <div className="kpi-top">
                    <span className="kpi-label">{fr ? 'Mes réservations' : 'My Reservations'}</span>
                    <span className="kpi-icon accent">
                      <CalendarCheck2 size={16} />
                    </span>
                  </div>
                  <div className="kpi-value num">{loading ? '—' : reservations.length}</div>
                  <div className="kpi-meta">
                    <span>
                      {reservations.filter((r) => r.status === 'confirmed').length}{' '}
                      {fr ? 'confirmée(s)' : 'confirmed'} ·{' '}
                      {reservations.filter((r) => r.status === 'pending').length}{' '}
                      {fr ? 'en attente' : 'pending'}
                    </span>
                  </div>
                </button>

                <button
                  type="button"
                  className="kpi-card client-stat-btn"
                  onClick={() => setTab('contract')}
                >
                  <div className="kpi-top">
                    <span className="kpi-label">{fr ? 'Mon contrat' : 'My Contract'}</span>
                    <span className="kpi-icon info">
                      <FileText size={16} />
                    </span>
                  </div>
                  <div className="kpi-value" style={{ fontSize: 20 }}>
                    {matchedLeaseInfo
                      ? formatMoney(
                          matchedLeaseInfo.lease.baseRentMad + matchedLeaseInfo.lease.syndicMad,
                          cur,
                          state.language
                        )
                      : fr
                        ? 'Aucun bail'
                        : 'No active lease'}
                  </div>
                  <div className="kpi-meta">
                    <span>
                      {matchedLeaseInfo
                        ? `${daysRemaining} ${fr ? 'j restants' : 'days left'}`
                        : fr
                          ? 'Demander un logement →'
                          : 'Request a home →'}
                    </span>
                  </div>
                </button>

                <button
                  type="button"
                  className="kpi-card client-stat-btn"
                  onClick={() => setTab('repairs')}
                >
                  <div className="kpi-top">
                    <span className="kpi-label">{fr ? 'Mes interventions' : 'Repairs & Support'}</span>
                    <span className="kpi-icon warning">
                      <Wrench size={16} />
                    </span>
                  </div>
                  <div className="kpi-value num">{loading ? '—' : openTicketsCount}</div>
                  <div className="kpi-meta">
                    <span>
                      {fr ? 'ouvert(s) sur' : 'open of'} {tickets.length}
                    </span>
                  </div>
                </button>

                <button
                  type="button"
                  className="kpi-card client-stat-btn"
                  onClick={() => setTab('messages')}
                >
                  <div className="kpi-top">
                    <span className="kpi-label">{fr ? 'Votre hôte' : 'Your Host'}</span>
                    <span className="kpi-icon accent">
                      <ShieldCheck size={16} />
                    </span>
                  </div>
                  <div className="kpi-value" style={{ fontSize: 19 }}>
                    Fakhredine
                  </div>
                  <div className="kpi-meta">
                    <span style={{ color: 'var(--success)', fontWeight: 600 }}>
                      ● {fr ? 'Répond < 15 min' : 'Replies < 15 min'}
                    </span>
                  </div>
                </button>
              </section>

              {/* Quick Actions + Stay Essentials */}
              <div className="admin-two-col">
                <div className="card card-pad">
                  <h2 className="card-title" style={{ marginBottom: 4 }}>
                    {fr ? 'Actions rapides' : 'Quick Actions'}
                  </h2>
                  <p className="card-subtitle" style={{ marginBottom: 14 }}>
                    {fr ? 'Tout ce dont vous avez besoin en un clic.' : 'Everything for your stay in one tap.'}
                  </p>
                  <div className="client-quick-grid">
                    <button type="button" className="admin-action-tile" onClick={() => setTab('reservations')}>
                      <Building2 size={18} color="var(--accent)" />
                      <strong>{fr ? 'Réserver / Visiter' : 'Reserve / Visit'}</strong>
                      <span>{state.properties.length} {fr ? 'biens disponibles' : 'listings'}</span>
                    </button>
                    <button type="button" className="admin-action-tile" onClick={() => setTab('contract')}>
                      <FileText size={18} color="var(--info)" />
                      <strong>{fr ? 'Contrat & Quittances' : 'Contract & Receipts'}</strong>
                      <span>PDF / Print</span>
                    </button>
                    <button
                      type="button"
                      className="admin-action-tile"
                      onClick={() => {
                        setRepairStep(1);
                        setRepairOpen(true);
                      }}
                    >
                      <Wrench size={18} color="var(--warning)" />
                      <strong>{fr ? 'Signaler un problème' : 'Report an Issue'}</strong>
                      <span>{fr ? 'Suivi en direct' : 'Live tracking'}</span>
                    </button>
                    <button type="button" className="admin-action-tile" onClick={() => openWhatsAppHost()}>
                      <MessageCircle size={18} color="#15803d" />
                      <strong>WhatsApp Direct</strong>
                      <span>{state.landlord.phone}</span>
                    </button>
                  </div>
                </div>

                {/* Stay Essentials Card */}
                <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div>
                    <h2 className="card-title">{fr ? 'Infos essentielles du séjour' : 'Stay Essentials'}</h2>
                    <p className="card-subtitle">
                      {fr ? 'Contacts, accès et services utiles.' : 'Access info, Wi-Fi & emergency contacts.'}
                    </p>
                  </div>

                  <div className="client-essential-row">
                    <span className="client-essential-icon">
                      <Wifi size={16} />
                    </span>
                    <div style={{ flex: 1 }}>
                      <strong>Wi-Fi · Menzil_Fiber_5G</strong>
                      <small>{fr ? 'Disponible dès la remise des clés' : 'Password shared at check-in'}</small>
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        void navigator.clipboard?.writeText('Menzil_Fiber_5G');
                        setCopiedWifi(true);
                        window.setTimeout(() => setCopiedWifi(false), 1600);
                      }}
                    >
                      {copiedWifi ? <Check size={13} /> : <Copy size={13} />}
                    </button>
                  </div>

                  <div className="client-essential-row">
                    <span className="client-essential-icon">
                      <KeyRound size={16} />
                    </span>
                    <div style={{ flex: 1 }}>
                      <strong>{fr ? 'Check-in / Remise des clés' : 'Check-in & Keys'}</strong>
                      <small>{fr ? 'Flexible · 15h00 – 22h00 avec accueil personnalisé' : 'Flexible · 3:00 PM – 10:00 PM in-person'}</small>
                    </div>
                  </div>

                  <div className="client-essential-row">
                    <span className="client-essential-icon">
                      <Phone size={16} />
                    </span>
                    <div style={{ flex: 1 }}>
                      <strong>{state.landlord.name}</strong>
                      <small>{state.landlord.phone} · {state.landlord.email}</small>
                    </div>
                    <a
                      href={`tel:${state.landlord.phone.replace(/\s+/g, '')}`}
                      className="btn btn-secondary btn-sm"
                    >
                      {fr ? 'Appeler' : 'Call'}
                    </a>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ============ TAB 2: RESERVATIONS & EXPLORE ============ */}
          {tab === 'reservations' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
              <div className="page-header" style={{ marginBottom: 0 }}>
                <div>
                  <h1>{fr ? 'Mes réservations & logements' : 'My Reservations & Explore'}</h1>
                  <p>
                    {fr
                      ? 'Suivez vos demandes confirmées ou réservez une visite / un séjour en toute transparence.'
                      : 'Track confirmed bookings or request a viewing, short stay, or long-term lease with upfront pricing.'}
                  </p>
                </div>
              </div>

              {/* My Reservations List */}
              <section className="card card-pad">
                <h2 className="card-title" style={{ marginBottom: 12 }}>
                  {fr ? 'Mes demandes & réservations' : 'Your Bookings & Requests'} ({reservations.length})
                </h2>

                {reservations.length === 0 ? (
                  <div style={{ padding: '20px 8px', color: 'var(--text-muted)', fontSize: 13.5 }}>
                    {fr
                      ? 'Aucune réservation pour le moment. Choisissez un bien ci-dessous pour réserver une visite ou un séjour !'
                      : 'No reservations yet. Pick a home below to request a viewing or book your stay!'}
                  </div>
                ) : (
                  <div className="client-res-list">
                    {reservations.map((r) => (
                      <div key={r.id} className="client-res-row">
                        <div style={{ flex: 1, minWidth: 200 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <strong style={{ fontSize: 15 }}>{r.propertyName}</strong>
                            <span
                              className={`badge ${
                                r.status === 'confirmed'
                                  ? 'badge-success'
                                  : r.status === 'cancelled'
                                    ? 'badge-danger'
                                    : 'badge-warning'
                              }`}
                            >
                              {statusLabel(r.status)}
                            </span>
                            <span className="badge badge-neutral">
                              {r.reservationType === 'lease_request'
                                ? fr
                                  ? 'Demande bail'
                                  : 'Lease request'
                                : r.reservationType === 'short_stay'
                                  ? fr
                                    ? 'Séjour court'
                                    : 'Short stay'
                                  : fr
                                    ? 'Visite'
                                    : 'Viewing'}
                            </span>
                          </div>
                          <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 4 }}>
                            {formatDate(r.checkIn, state.language)}
                            {r.checkOut ? ` → ${formatDate(r.checkOut, state.language)}` : ''} ·{' '}
                            {r.guests} {fr ? 'personne(s)' : 'guest(s)'}
                            {r.amountMad > 0 && (
                              <>
                                {' · '}
                                <strong className="num">
                                  {formatMoney(r.amountMad, cur, state.language)}
                                </strong>
                              </>
                            )}
                          </div>
                          {r.notes && (
                            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                              “{r.notes}”
                            </div>
                          )}
                        </div>
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => {
                              setMsgTopic('reservation');
                              setMsgInput(
                                fr
                                  ? `Bonjour Fakhredine, concernant ma demande pour « ${r.propertyName} » (${r.checkIn}) : `
                                  : `Hi Fakhredine, regarding my request for "${r.propertyName}" (${r.checkIn}): `
                              );
                              setTab('messages');
                            }}
                          >
                            <MessageCircle size={13} />
                            <span>{fr ? 'Écrire' : 'Message'}</span>
                          </button>
                          {r.status !== 'cancelled' && (
                            <button
                              type="button"
                              className="btn btn-danger-soft btn-sm"
                              onClick={() => void handleCancelReservation(r.id)}
                            >
                              {fr ? 'Annuler' : 'Cancel'}
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Explore Listings */}
              <section>
                <div className="toolbar">
                  <h2 className="card-title" style={{ fontSize: 17 }}>
                    {fr ? 'Biens disponibles à réserver' : 'Available Properties to Reserve'}
                  </h2>
                  <div className="segmented">
                    <button
                      type="button"
                      className={cityFilter === 'all' ? 'active' : ''}
                      onClick={() => setCityFilter('all')}
                    >
                      {fr ? 'Toutes' : 'All'}
                    </button>
                    {cities.map((c) => (
                      <button
                        key={c}
                        type="button"
                        className={cityFilter === c ? 'active' : ''}
                        onClick={() => setCityFilter(c)}
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="property-grid">
                  {browsableProperties.map((prop) => (
                    <article
                      key={prop.id}
                      className="property-card"
                      onClick={() => {
                        setBookingProp(prop);
                        setBookType(prop.status === 'vacant' ? 'lease_request' : 'viewing');
                      }}
                    >
                      <div className="property-media">
                        <img src={prop.displayImg} alt={prop.name} loading="lazy" />
                        <div className="property-media-badges">
                          <span className="glass-pill">{prop.city}</span>
                          <span
                            className={`badge ${prop.status === 'vacant' ? 'badge-success' : 'badge-info'}`}
                            style={{ background: 'var(--bg-surface)' }}
                          >
                            {prop.status === 'vacant'
                              ? fr
                                ? 'Disponible'
                                : 'Available now'
                              : fr
                                ? 'Sur demande'
                                : 'On request'}
                          </span>
                        </div>
                      </div>

                      <div className="property-body">
                        <div>
                          <h3 className="property-title">{prop.name}</h3>
                          <div className="property-loc">
                            <MapPin size={12.5} />
                            <span>
                              {prop.neighborhood} · {prop.surfaceSqm} m²
                            </span>
                          </div>
                        </div>

                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                          {prop.amenities.slice(0, 3).map((a) => (
                            <span key={a} className="badge badge-neutral">
                              {a}
                            </span>
                          ))}
                        </div>

                        <div className="property-footer" style={{ paddingTop: 8, borderTop: '1px solid var(--border-subtle)' }}>
                          <div>
                            <strong className="num" style={{ fontSize: 15, color: 'var(--text-primary)' }}>
                              {formatMoney(prop.baseRentMad + prop.syndicMad, cur, state.language)}
                            </strong>
                            <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                              {' '}
                              / {fr ? 'mois CC' : 'mo incl.'}
                            </span>
                          </div>
                          <span style={{ color: 'var(--accent)', fontWeight: 700 }}>
                            {fr ? 'Réserver →' : 'Reserve →'}
                          </span>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            </div>
          )}

          {/* ============ TAB 3: CONTRACT & RECEIPTS ============ */}
          {tab === 'contract' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              <div className="page-header" style={{ marginBottom: 0 }}>
                <div>
                  <h1>{fr ? 'Mon contrat & mes quittances' : 'My Contract & Receipts'}</h1>
                  <p>
                    {fr
                      ? 'Accédez à votre bail signé, votre caution et vos quittances de loyer officielles.'
                      : 'Access your lease agreement, security deposit status, and printable rent receipts.'}
                  </p>
                </div>
              </div>

              {matchedLeaseInfo ? (
                <>
                  <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
                      <div>
                        <span className="badge badge-success" style={{ marginBottom: 8 }}>
                          <CheckCircle2 size={12} />
                          <span>{fr ? 'Contrat actif & vérifié' : 'Active & verified lease'}</span>
                        </span>
                        <h2 style={{ margin: 0, fontSize: 21 }}>{matchedLeaseInfo.property.name}</h2>
                        <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 3 }}>
                          {matchedLeaseInfo.property.address}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => setReceiptOpen({ mode: 'lease' })}
                      >
                        <FileText size={15} />
                        <span>{fr ? 'Voir / Imprimer le bail' : 'View / Print Lease'}</span>
                      </button>
                    </div>

                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--text-muted)', marginBottom: 6 }}>
                        <span>{formatDate(matchedLeaseInfo.lease.startDate, state.language)}</span>
                        <strong>{daysRemaining} {fr ? 'jours restants' : 'days left'}</strong>
                        <span>{formatDate(matchedLeaseInfo.lease.endDate, state.language)}</span>
                      </div>
                      <div className="progress-track" style={{ height: 8 }}>
                        <div className="progress-fill" style={{ width: `${leaseProgressPct}%` }} />
                      </div>
                    </div>

                    <div className="kpi-grid" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', marginBottom: 0 }}>
                      <div className="admin-mini-stat">
                        <span>{fr ? 'Loyer mensuel CC' : 'Monthly Total'}</span>
                        <strong className="num">
                          {formatMoney(
                            matchedLeaseInfo.lease.baseRentMad + matchedLeaseInfo.lease.syndicMad,
                            cur,
                            state.language
                          )}
                        </strong>
                        <small>{fr ? 'Syndic inclus' : 'Syndic included'}</small>
                      </div>
                      <div className="admin-mini-stat">
                        <span>{fr ? 'Caution versée' : 'Security Deposit'}</span>
                        <strong className="num">
                          {formatMoney(matchedLeaseInfo.lease.depositMad, cur, state.language)}
                        </strong>
                        <small>
                          {matchedLeaseInfo.lease.depositPaid
                            ? fr
                              ? 'Confirmée'
                              : 'Confirmed'
                            : fr
                              ? 'En attente'
                              : 'Pending'}
                        </small>
                      </div>
                      <div className="admin-mini-stat">
                        <span>{fr ? 'Échéance' : 'Due Date'}</span>
                        <strong>
                          {fr ? `Le ${matchedLeaseInfo.lease.dueDay}` : `${matchedLeaseInfo.lease.dueDay}th`}
                        </strong>
                        <small>{fr ? 'De chaque mois' : 'Of each month'}</small>
                      </div>
                    </div>
                  </div>

                  <div className="card">
                    <div className="card-pad" style={{ paddingBottom: 10 }}>
                      <h3 className="card-title">{fr ? 'Historique des paiements & quittances' : 'Payment History & Receipts'}</h3>
                    </div>
                    <div className="table-wrap">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>{fr ? 'Mois' : 'Month'}</th>
                            <th>{fr ? 'Statut' : 'Status'}</th>
                            <th className="text-right">{fr ? 'Montant' : 'Amount'}</th>
                            <th>{fr ? 'Référence' : 'Reference'}</th>
                            <th className="text-right">{fr ? 'Quittance' : 'Receipt'}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {matchedLeaseInfo.payments.map((pay) => (
                            <tr key={pay.id}>
                              <td className="mono">{pay.month}</td>
                              <td>
                                <span
                                  className={`badge ${
                                    pay.status === 'paid'
                                      ? 'badge-success'
                                      : pay.status === 'overdue'
                                        ? 'badge-danger'
                                        : 'badge-warning'
                                  }`}
                                >
                                  {pay.status}
                                </span>
                              </td>
                              <td className="text-right num">
                                {formatMoney(pay.paidAmountMad || pay.expectedBaseMad + pay.expectedSyndicMad, cur, state.language)}
                              </td>
                              <td className="mono" style={{ fontSize: 12 }}>
                                {pay.reference || '—'}
                              </td>
                              <td className="text-right">
                                {pay.paidAmountMad > 0 && (
                                  <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    onClick={() => setReceiptOpen({ mode: 'receipt', paymentId: pay.id })}
                                  >
                                    <FileText size={13} />
                                    <span>PDF</span>
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              ) : (
                <div className="card card-pad" style={{ textAlign: 'center', padding: '44px 24px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
                  <div className="kpi-icon accent" style={{ width: 52, height: 52, borderRadius: 16 }}>
                    <FileText size={24} />
                  </div>
                  <h2 style={{ margin: 0, fontSize: 20 }}>
                    {fr ? 'Aucun contrat de bail lié à votre email' : 'No active lease linked to your account yet'}
                  </h2>
                  <p style={{ margin: 0, maxWidth: 480, color: 'var(--text-secondary)', fontSize: 14 }}>
                    {fr
                      ? `Dès que Fakhredine valide votre contrat pour ${authUser.email}, votre bail signé, votre caution et toutes vos quittances apparaîtront automatiquement ici.`
                      : `Once Fakhredine activates a lease under ${authUser.email}, your signed contract, security deposit status, and official receipts will appear here automatically.`}
                  </p>
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 8 }}>
                    <button type="button" className="btn btn-primary" onClick={() => setTab('reservations')}>
                      {fr ? 'Voir les logements disponibles' : 'Browse available properties'}
                    </button>
                    <button type="button" className="btn btn-secondary" onClick={() => setTab('messages')}>
                      {fr ? 'Demander mon contrat' : 'Ask Fakhredine'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ============ TAB 4: REPAIRS & SUPPORT TRACKER ============ */}
          {tab === 'repairs' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              <div className="page-header" style={{ marginBottom: 0 }}>
                <div>
                  <h1>{fr ? 'Assistance & interventions' : 'Repairs & Maintenance Tracker'}</h1>
                  <p>
                    {fr
                      ? 'Signalez un incident en 3 étapes et suivez sa résolution en temps réel.'
                      : 'Submit a repair request in 3 quick steps and track progress live.'}
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    setRepairStep(1);
                    setRepairOpen(true);
                  }}
                >
                  <Plus size={15} />
                  <span>{fr ? 'Nouvelle demande' : 'Report an issue'}</span>
                </button>
              </div>

              {tickets.length === 0 ? (
                <div className="card card-pad" style={{ textAlign: 'center', padding: 44, color: 'var(--text-muted)' }}>
                  <Wrench size={28} style={{ marginBottom: 8, opacity: 0.55 }} />
                  <div>
                    {fr
                      ? 'Tout est parfait — aucune demande d’intervention ouverte.'
                      : 'All good — you have no open repair requests.'}
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  {tickets.map((tkt) => {
                    const stepIdx = Math.max(0, TICKET_STEPS.indexOf(tkt.status));
                    return (
                      <div key={tkt.id} className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
                          <div>
                            <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap', marginBottom: 6 }}>
                              <span className={`badge ${tkt.status === 'resolved' ? 'badge-success' : 'badge-info'}`}>
                                {statusLabel(tkt.status)}
                              </span>
                              <span className="badge badge-neutral">{tkt.priority}</span>
                              <span className="badge badge-neutral">{tkt.category}</span>
                            </div>
                            <h3 style={{ margin: 0, fontSize: 16 }}>{tkt.title}</h3>
                            <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
                              {tkt.propertyName} · {formatDate(tkt.createdAt, state.language)}
                            </div>
                            {tkt.description && (
                              <p style={{ margin: '8px 0 0', fontSize: 13, color: 'var(--text-secondary)' }}>
                                {tkt.description}
                              </p>
                            )}
                          </div>
                          <span className="badge badge-neutral">
                            {tkt.allowEntry
                              ? fr
                                ? 'Accès autorisé'
                                : 'Entry OK'
                              : fr
                                ? 'Sur RDV uniquement'
                                : 'Only when home'}
                          </span>
                        </div>

                        {/* Horizontal DoorDash-style progress tracker */}
                        <div className="client-stepper">
                          {TICKET_STEPS.map((st, idx) => (
                            <div
                              key={st}
                              className={`client-step-node ${idx <= stepIdx ? 'done' : ''} ${idx === stepIdx ? 'current' : ''}`}
                            >
                              <div className="client-step-dot">{idx < stepIdx ? '✓' : idx + 1}</div>
                              <span>{statusLabel(st)}</span>
                            </div>
                          ))}
                        </div>

                        {tkt.adminNote && (
                          <div className="admin-banner ok">
                            <ShieldCheck size={14} />
                            <span>
                              <strong>{fr ? 'Note de Fakhredine :' : 'Host update:'}</strong>{' '}
                              {tkt.adminNote}
                            </span>
                          </div>
                        )}

                        {tkt.status === 'resolved' && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10, paddingTop: 6, borderTop: '1px solid var(--border-subtle)' }}>
                            <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-secondary)' }}>
                              {fr ? 'Votre note :' : 'Rate this repair:'}
                            </span>
                            <div style={{ display: 'flex', gap: 4 }}>
                              {[1, 2, 3, 4, 5].map((n) => (
                                <button
                                  key={n}
                                  type="button"
                                  style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: 2 }}
                                  onClick={() => void handleRateTicket(tkt.id, n)}
                                >
                                  <Star
                                    size={17}
                                    fill={tkt.rating && n <= tkt.rating ? '#f59e0b' : 'none'}
                                    color={tkt.rating && n <= tkt.rating ? '#f59e0b' : 'var(--text-muted)'}
                                  />
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ============ TAB 5: MESSAGES / REACH HOST ============ */}
          {tab === 'messages' && (
            <div className="assistant-grid">
              <section className="card chat-box">
                <div className="modal-header" style={{ padding: '14px 20px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div className="landlord-avatar" style={{ width: 38, height: 38 }}>
                      FO
                    </div>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 14.5 }}>{state.landlord.name}</div>
                      <div style={{ fontSize: 12, color: 'var(--success)' }}>
                        ● {fr ? 'Propriétaire vérifié · Répond vite' : 'Verified Host · Replies < 15 min'}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="chat-messages">
                  {messages.length === 0 ? (
                    <div className="chat-bubble assistant">
                      {fr
                        ? `Bonjour ${firstName} ! Écrivez-moi directement ici pour toute question sur votre réservation, votre contrat, un paiement ou une arrivée.`
                        : `Hi ${firstName}! Message me directly here about your reservation, lease contract, payment, or check-in anytime.`}
                    </div>
                  ) : (
                    messages.map((m) => (
                      <div
                        key={m.id}
                        className={`chat-bubble ${m.senderRole === 'client' ? 'user' : 'assistant'}`}
                      >
                        <div style={{ fontSize: 11, opacity: 0.75, marginBottom: 3 }}>
                          {m.senderName} · {new Date(m.createdAt).toLocaleString()}
                        </div>
                        <div>{m.body}</div>
                      </div>
                    ))
                  )}
                  <div ref={chatBottomRef} />
                </div>

                <div className="chat-suggestions">
                  {(fr
                    ? [
                        'Où en est ma réservation ?',
                        'Pouvez-vous m’envoyer mon contrat ?',
                        'Je souhaite planifier une visite',
                        'Comment récupérer les clés ?',
                      ]
                    : [
                        'What is my reservation status?',
                        'Can you share my lease contract?',
                        'I would like to schedule a viewing',
                        'How do check-in and keys work?',
                      ]
                  ).map((q) => (
                    <button
                      key={q}
                      type="button"
                      className="suggestion-pill"
                      onClick={(e) => void handleSendMessage(e, q)}
                    >
                      {q}
                    </button>
                  ))}
                </div>

                <form className="chat-input-bar" onSubmit={(e) => void handleSendMessage(e)}>
                  <input
                    type="text"
                    className="input"
                    placeholder={
                      fr ? 'Écrire un message à Fakhredine...' : 'Write a message to Fakhredine...'
                    }
                    value={msgInput}
                    onChange={(e) => setMsgInput(e.target.value)}
                  />
                  <button type="submit" className="btn btn-primary" disabled={!msgInput.trim()}>
                    <Send size={15} />
                    <span>{fr ? 'Envoyer' : 'Send'}</span>
                  </button>
                </form>
              </section>

              {/* Direct Host Contact Card */}
              <aside className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div className="landlord-avatar" style={{ width: 52, height: 52, fontSize: 17 }}>
                    FO
                  </div>
                  <div>
                    <h2 style={{ margin: 0, fontSize: 17 }}>{state.landlord.name}</h2>
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                      {state.landlord.company}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12.5, color: 'var(--success)', fontWeight: 600 }}>
                  <Clock size={14} />
                  <span>{fr ? 'Temps de réponse moyen : < 15 min' : 'Typical reply time: < 15 min'}</span>
                </div>

                <button
                  type="button"
                  className="btn btn-whatsapp btn-lg"
                  style={{ width: '100%' }}
                  onClick={() => openWhatsAppHost()}
                >
                  <MessageCircle size={17} />
                  <span>{fr ? 'Ouvrir WhatsApp' : 'Chat on WhatsApp'}</span>
                  <ExternalLink size={14} />
                </button>

                <a
                  href={`tel:${state.landlord.phone.replace(/\s+/g, '')}`}
                  className="btn btn-secondary btn-lg"
                  style={{ width: '100%' }}
                >
                  <Phone size={16} />
                  <span>{state.landlord.phone}</span>
                </a>

                <a
                  href={`mailto:${state.landlord.email}`}
                  className="btn btn-secondary btn-lg"
                  style={{ width: '100%' }}
                >
                  <Mail size={16} />
                  <span>{state.landlord.email}</span>
                </a>

                <div style={{ paddingTop: 12, borderTop: '1px solid var(--border-subtle)', fontSize: 12.5, color: 'var(--text-muted)', lineHeight: 1.5 }}>
                  {state.landlord.address}
                </div>
              </aside>
            </div>
          )}

          {/* ============ TAB 6: CLIENT PROFILE ============ */}
          {tab === 'profile' && (
            <div className="admin-two-col">
              <form className="card card-pad" onSubmit={(e) => void handleSaveProfile(e)}>
                <h2 className="card-title" style={{ marginBottom: 14 }}>
                  {fr ? 'Informations personnelles' : 'Personal Information'}
                </h2>
                <div className="form-grid">
                  <div className="form-field full">
                    <label>{fr ? 'Nom complet' : 'Full name'}</label>
                    <input
                      className="input"
                      value={profName}
                      onChange={(e) => setProfName(e.target.value)}
                      required
                    />
                  </div>
                  <div className="form-field full">
                    <label>Email</label>
                    <input className="input" value={authUser.email} disabled />
                  </div>
                  <div className="form-field">
                    <label>{fr ? 'Indicatif' : 'Country code'}</label>
                    <input
                      className="input mono"
                      value={profCode}
                      onChange={(e) => setProfCode(e.target.value)}
                    />
                  </div>
                  <div className="form-field">
                    <label>{fr ? 'Téléphone / WhatsApp' : 'Phone / WhatsApp'}</label>
                    <input
                      className="input"
                      value={profPhone}
                      onChange={(e) => setProfPhone(e.target.value)}
                    />
                  </div>
                  <div className="form-field full">
                    <button type="submit" className="btn btn-primary">
                      {fr ? 'Enregistrer' : 'Save changes'}
                    </button>
                  </div>
                </div>
              </form>

              <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <h2 className="card-title">{fr ? 'Sécurité du compte' : 'Account Security'}</h2>
                <div className="client-essential-row">
                  <span className="client-essential-icon">
                    <ShieldCheck size={16} />
                  </span>
                  <div>
                    <strong>{fr ? 'Méthode de connexion' : 'Sign-in provider'}</strong>
                    <small>{authUser.authProvider ?? 'password'}</small>
                  </div>
                </div>
                <div className="client-essential-row">
                  <span className="client-essential-icon">
                    <User size={16} />
                  </span>
                  <div>
                    <strong>{fr ? 'Type de compte' : 'Account type'}</strong>
                    <small>{fr ? 'Client Menzil' : 'Menzil Client Account'}</small>
                  </div>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="mobile-bottom-nav" aria-label="Mobile client navigation">
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`mobile-nav-btn ${tab === item.id ? 'active' : ''}`}
            onClick={() => setTab(item.id)}
          >
            {item.icon}
            <span>{item.label.split(' ')[0]}</span>
          </button>
        ))}
      </nav>

      {/* Booking / Reservation Modal */}
      {bookingProp && (
        <div className="modal-backdrop" onClick={() => setBookingProp(null)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h2>{bookingProp.name}</h2>
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                  {bookingProp.city} · {bookingProp.neighborhood}
                </div>
              </div>
              <button type="button" className="icon-btn" onClick={() => setBookingProp(null)}>
                <X size={16} />
              </button>
            </div>
            <form onSubmit={(e) => void handleCreateReservation(e)}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="form-field full">
                    <label>{fr ? 'Type de demande' : 'Request type'}</label>
                    <div className="segmented" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)' }}>
                      <button
                        type="button"
                        className={bookType === 'viewing' ? 'active' : ''}
                        onClick={() => setBookType('viewing')}
                      >
                        {fr ? 'Visite' : 'Viewing'}
                      </button>
                      <button
                        type="button"
                        className={bookType === 'lease_request' ? 'active' : ''}
                        onClick={() => setBookType('lease_request')}
                      >
                        {fr ? 'Bail long' : 'Lease'}
                      </button>
                      <button
                        type="button"
                        className={bookType === 'short_stay' ? 'active' : ''}
                        onClick={() => setBookType('short_stay')}
                      >
                        {fr ? 'Séjour court' : 'Short stay'}
                      </button>
                    </div>
                  </div>
                  <div className="form-field">
                    <label>{fr ? 'Date d’arrivée / visite' : 'Move-in / Check-in'}</label>
                    <input
                      type="date"
                      className="input"
                      required
                      value={bookCheckIn}
                      onChange={(e) => setBookCheckIn(e.target.value)}
                    />
                  </div>
                  {bookType === 'short_stay' && (
                    <div className="form-field">
                      <label>{fr ? 'Date de départ' : 'Check-out'}</label>
                      <input
                        type="date"
                        className="input"
                        required
                        value={bookCheckOut}
                        onChange={(e) => setBookCheckOut(e.target.value)}
                      />
                    </div>
                  )}
                  <div className="form-field">
                    <label>{fr ? 'Occupants' : 'Guests / Occupants'}</label>
                    <input
                      type="number"
                      min={1}
                      max={12}
                      className="input"
                      value={bookGuests}
                      onChange={(e) => setBookGuests(Number(e.target.value))}
                    />
                  </div>
                  <div className="form-field full">
                    <label>{fr ? 'Message pour Fakhredine' : 'Note to host'}</label>
                    <textarea
                      className="textarea"
                      placeholder={
                        fr
                          ? 'Ex : Je souhaite visiter samedi matin ou emménager début janvier...'
                          : 'e.g. Prefer a Saturday morning visit or early January move-in...'
                      }
                      value={bookNotes}
                      onChange={(e) => setBookNotes(e.target.value)}
                    />
                  </div>
                  <div className="form-field full">
                    <div className="client-price-summary">
                      <span>{fr ? 'Estimation transparente' : 'Transparent total estimate'}</span>
                      <strong className="num">
                        {estimateBookingAmount(bookingProp) === 0
                          ? fr
                            ? 'Gratuit (Visite)'
                            : 'Free (Viewing)'
                          : formatMoney(estimateBookingAmount(bookingProp), cur, state.language)}
                      </strong>
                    </div>
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setBookingProp(null)}>
                  {fr ? 'Annuler' : 'Cancel'}
                </button>
                <button type="submit" className="btn btn-primary" disabled={submitting}>
                  {submitting ? '...' : fr ? 'Envoyer la demande' : 'Send Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 3-Step Visual Repair Wizard Modal */}
      {repairOpen && (
        <div className="modal-backdrop" onClick={() => setRepairOpen(false)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>
                {fr ? 'Signaler un problème' : 'Report a Repair'} ({repairStep}/3)
              </h2>
              <button type="button" className="icon-btn" onClick={() => setRepairOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {repairStep === 1 && (
                <div className="client-cat-grid">
                  {REPAIR_CATEGORIES.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className={`client-cat-card ${repairCat === c.id ? 'active' : ''}`}
                      onClick={() => setRepairCat(c.id)}
                    >
                      <span style={{ fontSize: 22 }}>{c.emoji}</span>
                      <strong>{fr ? c.fr : c.en}</strong>
                    </button>
                  ))}
                </div>
              )}

              {repairStep === 2 && (
                <div className="form-grid">
                  <div className="form-field full">
                    <label>{fr ? 'Logement concerné' : 'Property'}</label>
                    <input
                      className="input"
                      placeholder={matchedLeaseInfo?.property.name || 'Ex : Appartement Anfa'}
                      value={repairProp}
                      onChange={(e) => setRepairProp(e.target.value)}
                    />
                  </div>
                  <div className="form-field full">
                    <label>{fr ? 'Résumé du problème' : 'Issue summary'}</label>
                    <input
                      className="input"
                      placeholder={fr ? 'Ex : Fuite sous le lavabo cuisine' : 'e.g. Kitchen sink leaking'}
                      value={repairTitle}
                      onChange={(e) => setRepairTitle(e.target.value)}
                    />
                  </div>
                  <div className="form-field">
                    <label>{fr ? 'Urgence' : 'Priority'}</label>
                    <select
                      className="select"
                      value={repairPriority}
                      onChange={(e) => setRepairPriority(e.target.value as ClientTicket['priority'])}
                    >
                      <option value="low">Low</option>
                      <option value="medium">Medium</option>
                      <option value="high">High</option>
                      <option value="urgent">Urgent</option>
                    </select>
                  </div>
                  <div className="form-field full">
                    <label>{fr ? 'Détails supplémentaires' : 'Additional details'}</label>
                    <textarea
                      className="textarea"
                      value={repairDesc}
                      onChange={(e) => setRepairDesc(e.target.value)}
                    />
                  </div>
                </div>
              )}

              {repairStep === 3 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <label className="client-essential-row" style={{ cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={repairAllowEntry}
                      onChange={(e) => setRepairAllowEntry(e.target.checked)}
                    />
                    <div>
                      <strong>
                        {fr
                          ? 'Autoriser le technicien à entrer si je suis absent(e)'
                          : 'Permission for technician to enter if I am not home'}
                      </strong>
                      <small>
                        {fr
                          ? 'Nous vous prévenons toujours avant toute intervention.'
                          : 'We always confirm scheduling with you beforehand.'}
                      </small>
                    </div>
                  </label>
                </div>
              )}
            </div>
            <div className="modal-footer">
              {repairStep > 1 && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setRepairStep((s) => (s === 3 ? 2 : 1))}
                >
                  {fr ? 'Retour' : 'Back'}
                </button>
              )}
              {repairStep < 3 ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => setRepairStep((s) => (s === 1 ? 2 : 3))}
                >
                  {fr ? 'Continuer' : 'Next'}
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={submitting}
                  onClick={() => void handleCreateTicket()}
                >
                  {submitting ? '...' : fr ? 'Envoyer la demande' : 'Submit Repair'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Printable Lease / Quittance Modal */}
      {receiptOpen && matchedLeaseInfo && (
        <ReceiptModal
          mode={receiptOpen.mode}
          property={matchedLeaseInfo.property}
          tenant={matchedLeaseInfo.tenant}
          lease={receiptOpen.mode === 'lease' ? matchedLeaseInfo.lease : undefined}
          payment={
            receiptOpen.mode === 'receipt'
              ? matchedLeaseInfo.payments.find((p) => p.id === receiptOpen.paymentId)
              : undefined
          }
          onClose={() => setReceiptOpen(null)}
        />
      )}
    </div>
  );
};
