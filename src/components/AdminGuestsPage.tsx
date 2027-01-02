import React, { useMemo, useState } from 'react';
import {
  Building2,
  Calendar,
  Check,
  Copy,
  Eye,
  LayoutGrid,
  List,
  Mail,
  MessageCircle,
  Search,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import type { ClientContract, ClientReservation, Currency, Language } from '../types';
import { computeNightsCount, getContractNetPayout, isValidDateStr } from '../utils/contractMath';
import { formatDate, formatMoney } from '../utils/currency';
import { buildWhatsAppUrl } from '../utils/metrics';
import { tr } from '../utils/i18n';

export interface GuestClientRef {
  id: string;
  fullName: string;
  email: string;
  phone?: string;
  avatarUrl?: string;
  role?: string;
  createdAt?: string;
  lastLoginAt?: string | null;
}

interface AdminGuestsPageProps {
  language: Language;
  currency: Currency;
  contracts: ClientContract[];
  reservations: ClientReservation[];
  clients: GuestClientRef[];
  properties: { id: string; name: string }[];
  onOpenContracts: () => void;
  onOpenReservations: () => void;
}

type GuestStayRecord = {
  id: string;
  kind: 'contract' | 'reservation';
  propertyId: string;
  propertyName: string;
  startDate: string;
  endDate: string;
  nights: number;
  guestsCount: number;
  childrenCount: number;
  amountMad: number;
  netMad: number;
  bookingSource: 'direct' | 'airbnb';
  status: string;
  phase: 'in_stay' | 'upcoming' | 'completed' | 'pending' | 'cancelled';
  signedAt?: string | null;
};

interface GuestProfile {
  key: string;
  fullName: string;
  email: string;
  phone: string;
  avatarUrl?: string;
  accountLinked: boolean;
  registeredAt?: string;
  lastLoginAt?: string | null;
  hasStayed: boolean;
  stayCount: number;
  pendingCount: number;
  totalNights: number;
  totalPaidMad: number;
  totalNetMad: number;
  propertiesVisited: string[];
  propertyIds: string[];
  lastStayDate: string;
  nextStayDate: string;
  kycVerified: boolean;
  kycDocType: string;
  kycDocNumberMasked: string;
  nationality: string;
  currentPhase: 'in_stay' | 'upcoming' | 'stayed' | 'pending' | 'registered';
  stays: GuestStayRecord[];
}

type GuestFilter = 'stayed' | 'active' | 'registered' | 'all';

const AVATAR_GRADIENTS = [
  'linear-gradient(135deg, #FF385C 0%, #E00B41 100%)',
  'linear-gradient(135deg, #059669 0%, #047857 100%)',
  'linear-gradient(135deg, #0284C7 0%, #0369A1 100%)',
  'linear-gradient(135deg, #7C3AED 0%, #5B21B6 100%)',
  'linear-gradient(135deg, #D97706 0%, #B45309 100%)',
  'linear-gradient(135deg, #0F172A 0%, #334155 100%)',
];

function getAvatarGradient(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return AVATAR_GRADIENTS[Math.abs(hash) % AVATAR_GRADIENTS.length];
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'MH';
  return parts
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

function normalizeEmail(raw: string | undefined | null): string {
  return (raw || '').trim().toLowerCase();
}

function normalizePhone(raw: string | undefined | null): string {
  return (raw || '').replace(/[^\d+]/g, '');
}

function computePhase(
  startDate: string,
  endDate: string,
  status: string,
  today: string,
  kind: 'contract' | 'reservation'
): GuestStayRecord['phase'] {
  if (status === 'cancelled' || status === 'declined') return 'cancelled';
  const confirmed = kind === 'contract' ? status === 'signed' : status === 'confirmed';
  if (!confirmed) return 'pending';
  if (isValidDateStr(startDate) && isValidDateStr(endDate) && endDate > startDate) {
    if (today >= startDate && today < endDate) return 'in_stay';
    if (today < startDate) return 'upcoming';
    return 'completed';
  }
  if (isValidDateStr(startDate) && today < startDate) return 'upcoming';
  return 'completed';
}

export const AdminGuestsPage: React.FC<AdminGuestsPageProps> = ({
  language,
  currency,
  contracts,
  reservations,
  clients,
  properties,
  onOpenContracts,
  onOpenReservations,
}) => {
  const tx = (f: string, e: string, a: string) => tr(language, f, e, a);
  const [today] = useState(() => new Date().toISOString().slice(0, 10));
  const [search, setSearch] = useState('');
  const [propertyFilter, setPropertyFilter] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [selectedGuest, setSelectedGuest] = useState<GuestProfile | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const guests = useMemo<GuestProfile[]>(() => {
    const map = new Map<string, GuestProfile>();

    const resolveOrCreate = (
      emailRaw: string,
      phoneRaw: string,
      nameRaw: string
    ): GuestProfile => {
      const email = normalizeEmail(emailRaw);
      const phoneClean = normalizePhone(phoneRaw);
      const nameClean = (nameRaw || '').trim();
      const key =
        email ||
        (phoneClean.length >= 6 ? `tel:${phoneClean}` : '') ||
        `name:${nameClean.toLowerCase() || 'guest'}`;

      let existing = map.get(key);
      if (!existing && email) {
        existing = Array.from(map.values()).find((g) => g.email && g.email === email);
      }
      if (!existing && phoneClean.length >= 8) {
        existing = Array.from(map.values()).find(
          (g) => normalizePhone(g.phone) === phoneClean
        );
      }

      if (!existing) {
        existing = {
          key,
          fullName: nameClean || (email ? email.split('@')[0] : tr(language, 'Voyageur', 'Guest', 'ضيف')),
          email,
          phone: (phoneRaw || '').trim(),
          accountLinked: false,
          hasStayed: false,
          stayCount: 0,
          pendingCount: 0,
          totalNights: 0,
          totalPaidMad: 0,
          totalNetMad: 0,
          propertiesVisited: [],
          propertyIds: [],
          lastStayDate: '',
          nextStayDate: '',
          kycVerified: false,
          kycDocType: '',
          kycDocNumberMasked: '',
          nationality: '',
          currentPhase: 'registered',
          stays: [],
        };
        map.set(key, existing);
      } else {
        if (
          (!existing.fullName ||
            existing.fullName === 'Voyageur' ||
            existing.fullName === 'Guest' ||
            existing.fullName === 'ضيف') &&
          nameClean
        ) {
          existing.fullName = nameClean;
        }
        if (!existing.email && email) existing.email = email;
        if (!existing.phone && phoneRaw?.trim()) existing.phone = phoneRaw.trim();
      }
      return existing;
    };

    // 1) Registered user accounts (exclude admin accounts from guest list)
    for (const u of clients) {
      if (u.role === 'admin') continue;
      const g = resolveOrCreate(u.email, u.phone || '', u.fullName);
      g.accountLinked = true;
      if (u.avatarUrl) g.avatarUrl = u.avatarUrl;
      if (u.createdAt) g.registeredAt = u.createdAt;
      if (u.lastLoginAt) g.lastLoginAt = u.lastLoginAt;
    }

    // 2) Contracts (signed = real confirmed/completed stays)
    for (const c of contracts) {
      const g = resolveOrCreate(c.userEmail, c.userPhone || '', c.kycVerifiedName || c.userName);
      const nights = computeNightsCount(c.startDate, c.endDate);
      const phase = computePhase(c.startDate, c.endDate, c.status, today, 'contract');
      const netMad = getContractNetPayout(c);

      if (c.kycStatus === 'approved' || c.status === 'signed') g.kycVerified = true;
      if (c.kycDocType && !g.kycDocType) g.kycDocType = c.kycDocType;
      if ((c.kycDocNumberMasked || c.guestIdNumberMasked) && !g.kycDocNumberMasked) {
        g.kycDocNumberMasked = c.kycDocNumberMasked || c.guestIdNumberMasked || '';
      }
      if (c.kycNationality && !g.nationality) g.nationality = c.kycNationality;

      if (phase !== 'cancelled') {
        g.stays.push({
          id: c.id,
          kind: 'contract',
          propertyId: c.propertyId,
          propertyName:
            c.propertyName || tr(language, 'Logement MarrakechHost', 'MarrakechHost Stay', 'إقامة MarrakechHost'),
          startDate: c.startDate,
          endDate: c.endDate,
          nights,
          guestsCount: Math.max(1, Number(c.guestsCount ?? 1)),
          childrenCount: Math.max(0, Number(c.childrenCount ?? 0)),
          amountMad: Number(c.rentMad) || 0,
          netMad,
          bookingSource: c.bookingSource === 'airbnb' ? 'airbnb' : 'direct',
          status: c.status,
          phase,
          signedAt: c.signedAt,
        });
      }
    }

    // 3) Portal reservations (skip if already matched by same property & startDate contract)
    for (const r of reservations) {
      const g = resolveOrCreate(r.userEmail, '', r.userName);
      const dup = g.stays.some(
        (s) =>
          s.kind === 'contract' &&
          s.propertyId === r.propertyId &&
          s.startDate === r.checkIn
      );
      if (dup) continue;
      const nights = computeNightsCount(r.checkIn, r.checkOut);
      const phase = computePhase(r.checkIn, r.checkOut, r.status, today, 'reservation');
      if (phase !== 'cancelled') {
        g.stays.push({
          id: r.id,
          kind: 'reservation',
          propertyId: r.propertyId,
          propertyName:
            r.propertyName || tr(language, 'Logement MarrakechHost', 'MarrakechHost Stay', 'إقامة MarrakechHost'),
          startDate: r.checkIn,
          endDate: r.checkOut,
          nights,
          guestsCount: Math.max(1, Number(r.guests ?? 1)),
          childrenCount: 0,
          amountMad: Number(r.amountMad) || 0,
          netMad: Number(r.amountMad) || 0,
          bookingSource: 'direct',
          status: r.status,
          phase,
        });
      }
    }

    // 4) Roll up stats per guest
    const result = Array.from(map.values()).map((g) => {
      g.stays.sort((a, b) => (b.startDate || '').localeCompare(a.startDate || ''));

      const confirmedStays = g.stays.filter(
        (s) => s.phase === 'in_stay' || s.phase === 'upcoming' || s.phase === 'completed'
      );
      const pendingStays = g.stays.filter((s) => s.phase === 'pending');

      g.stayCount = confirmedStays.length;
      g.pendingCount = pendingStays.length;
      g.hasStayed = confirmedStays.length > 0;
      g.totalNights = confirmedStays.reduce((sum, s) => sum + s.nights, 0);
      g.totalPaidMad = confirmedStays.reduce((sum, s) => sum + s.amountMad, 0);
      g.totalNetMad = confirmedStays.reduce((sum, s) => sum + s.netMad, 0);

      const propNameSet = new Set<string>();
      const propIdSet = new Set<string>();
      for (const s of g.stays) {
        if (s.propertyName) propNameSet.add(s.propertyName);
        if (s.propertyId) propIdSet.add(s.propertyId);
      }
      g.propertiesVisited = Array.from(propNameSet);
      g.propertyIds = Array.from(propIdSet);

      const pastOrActive = confirmedStays
        .map((s) => s.startDate)
        .filter((d) => isValidDateStr(d))
        .sort((a, b) => b.localeCompare(a));
      g.lastStayDate = pastOrActive[0] || '';

      const future = confirmedStays
        .filter((s) => s.phase === 'upcoming' && isValidDateStr(s.startDate))
        .map((s) => s.startDate)
        .sort((a, b) => a.localeCompare(b));
      g.nextStayDate = future[0] || '';

      if (confirmedStays.some((s) => s.phase === 'in_stay')) {
        g.currentPhase = 'in_stay';
      } else if (confirmedStays.some((s) => s.phase === 'upcoming')) {
        g.currentPhase = 'upcoming';
      } else if (confirmedStays.length > 0) {
        g.currentPhase = 'stayed';
      } else if (pendingStays.length > 0) {
        g.currentPhase = 'pending';
      } else {
        g.currentPhase = 'registered';
      }
      return g;
    });

    const rank: Record<GuestProfile['currentPhase'], number> = {
      in_stay: 0,
      upcoming: 1,
      stayed: 2,
      pending: 3,
      registered: 4,
    };

    return result.sort((a, b) => {
      if (rank[a.currentPhase] !== rank[b.currentPhase]) {
        return rank[a.currentPhase] - rank[b.currentPhase];
      }
      if (b.totalPaidMad !== a.totalPaidMad) return b.totalPaidMad - a.totalPaidMad;
      return (b.lastStayDate || b.registeredAt || '').localeCompare(
        a.lastStayDate || a.registeredAt || ''
      );
    });
  }, [clients, contracts, reservations, today, language]);

  const counts = useMemo(() => {
    const stayed = guests.filter((g) => g.hasStayed).length;
    const active = guests.filter(
      (g) => g.currentPhase === 'in_stay' || g.currentPhase === 'upcoming'
    ).length;
    const registered = guests.filter((g) => g.accountLinked).length;
    const repeat = guests.filter((g) => g.stayCount >= 2).length;
    const totalRevenueMad = guests.reduce((acc, g) => acc + g.totalPaidMad, 0);
    return {
      all: guests.length,
      stayed,
      active,
      registered,
      repeat,
      totalRevenueMad,
    };
  }, [guests]);

  const [filter, setFilter] = useState<GuestFilter>(() =>
    contracts.some((c) => c.status === 'signed') ? 'stayed' : 'all'
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return guests.filter((g) => {
      if (filter === 'stayed' && !g.hasStayed) return false;
      if (filter === 'active' && g.currentPhase !== 'in_stay' && g.currentPhase !== 'upcoming') {
        return false;
      }
      if (filter === 'registered' && !g.accountLinked) return false;
      if (propertyFilter !== 'all' && !g.propertyIds.includes(propertyFilter)) return false;
      if (q) {
        const hay = `${g.fullName} ${g.email} ${g.phone} ${g.nationality} ${g.propertiesVisited.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [guests, filter, propertyFilter, search]);

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(key);
      window.setTimeout(() => setCopiedField(null), 1600);
    } catch {
      // Ignore clipboard failure
    }
  };

  const renderPhaseBadge = (phase: GuestProfile['currentPhase']) => {
    if (phase === 'in_stay') {
      return (
        <span className="mh-guest-pill in-stay">
          <span className="mh-guest-dot" />
          {tx('En séjour', 'In stay', 'مقيم حاليًا')}
        </span>
      );
    }
    if (phase === 'upcoming') {
      return (
        <span className="mh-guest-pill upcoming">
          {tx('Arrivée prévue', 'Upcoming', 'وصول قريب')}
        </span>
      );
    }
    if (phase === 'stayed') {
      return (
        <span className="mh-guest-pill stayed">
          <UserCheck size={11} />
          {tx('A séjourné', 'Stayed', 'سبق أن أقام')}
        </span>
      );
    }
    if (phase === 'pending') {
      return (
        <span className="mh-guest-pill pending">
          {tx('En cours', 'Pending', 'قيد الانتظار')}
        </span>
      );
    }
    return (
      <span className="mh-guest-pill registered">
        {tx('Compte inscrit', 'Registered', 'حساب مسجّل')}
      </span>
    );
  };

  return (
    <div className="mh-guests-page">
      {/* Header */}
      <div className="mh-guests-header">
        <div>
          <span className="mh-eyebrow">
            {tx(
              'FICHIER CLIENTS · MARRAKECHHOST',
              'GUEST DIRECTORY · MARRAKECHHOST',
              'دليل الضيوف · MARRAKECHHOST'
            )}
          </span>
          <h1>{tx('Voyageurs & Clients', 'Guests & Travelers', 'الضيوف والمسافرون')}</h1>
          <p>
            {tx(
              'Tous les voyageurs ayant séjourné dans vos logements, leur historique, leurs coordonnées et leur statut KYC.',
              'Everyone who stayed in your properties — full stay history, direct contacts, and verification status.',
              'جميع الضيوف الذين أقاموا في عقاراتك — سجل الإقامات الكامل، بيانات التواصل وحالة التحقق KYC.'
            )}
          </p>
        </div>
        <div className="mh-guests-header-actions">
          <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenReservations}>
            <Calendar size={14} />
            <span>{tx('Réservations', 'Reservations', 'الحجوزات')}</span>
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={onOpenContracts}>
            <Sparkles size={14} />
            <span>{tx('Nouveau contrat', 'New contract', 'عقد جديد')}</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="mh-guests-kpis">
        <div className="mh-guest-kpi">
          <div className="mh-guest-kpi-icon coral">
            <UserCheck size={18} />
          </div>
          <div>
            <div className="mh-guest-kpi-val num">{counts.stayed}</div>
            <div className="mh-guest-kpi-lbl">
              {tx('Ont déjà séjourné', 'Stayed guests', 'ضيوف أقاموا سابقًا')}
            </div>
          </div>
        </div>
        <div className="mh-guest-kpi">
          <div className="mh-guest-kpi-icon emerald">
            <Calendar size={18} />
          </div>
          <div>
            <div className="mh-guest-kpi-val num">{counts.active}</div>
            <div className="mh-guest-kpi-lbl">
              {tx('En séjour / À venir', 'In stay / Upcoming', 'حاليًا / وصول قريب')}
            </div>
          </div>
        </div>
        <div className="mh-guest-kpi">
          <div className="mh-guest-kpi-icon violet">
            <Users size={18} />
          </div>
          <div>
            <div className="mh-guest-kpi-val num">{counts.repeat}</div>
            <div className="mh-guest-kpi-lbl">
              {tx('Clients fidèles (2+)', 'Repeat guests (2+)', 'ضيوف أوفياء (+2)')}
            </div>
          </div>
        </div>
        <div className="mh-guest-kpi">
          <div className="mh-guest-kpi-icon slate">
            <Sparkles size={18} />
          </div>
          <div>
            <div className="mh-guest-kpi-val num" dir="ltr">
              {formatMoney(counts.totalRevenueMad, currency, language)}
            </div>
            <div className="mh-guest-kpi-lbl">
              {tx('Total séjours confirmés', 'Confirmed stay volume', 'إجمالي الإقامات المؤكدة')}
            </div>
          </div>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="mh-guests-toolbar">
        <div className="mh-guests-pills" role="tablist">
          {(
            [
              { id: 'stayed', label: tx('Ont séjourné', 'Stayed', 'أقاموا سابقًا'), count: counts.stayed },
              { id: 'active', label: tx('En cours / À venir', 'Active / Upcoming', 'نشط / قادم'), count: counts.active },
              { id: 'registered', label: tx('Inscrits', 'Registered', 'مسجّلون'), count: counts.registered },
              { id: 'all', label: tx('Tous', 'All', 'الكل'), count: counts.all },
            ] as { id: GuestFilter; label: string; count: number }[]
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={filter === item.id}
              className={`mh-filter-pill ${filter === item.id ? 'active' : ''}`}
              onClick={() => setFilter(item.id)}
            >
              <span>{item.label}</span>
              <span className="mh-pill-count num">{item.count}</span>
            </button>
          ))}
        </div>

        <div className="mh-guests-controls">
          <div className="mh-search-box">
            <Search size={14} />
            <input
              type="text"
              placeholder={tx(
                'Rechercher nom, email, logement...',
                'Search name, email, stay...',
                'ابحث بالاسم أو البريد أو العقار...'
              )}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select
            className="select mh-prop-select"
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
          <div className="segmented">
            <button
              type="button"
              className={viewMode === 'grid' ? 'active' : ''}
              onClick={() => setViewMode('grid')}
              aria-label={tx('Vue cartes', 'Card view', 'عرض البطاقات')}
            >
              <LayoutGrid size={14} />
            </button>
            <button
              type="button"
              className={viewMode === 'table' ? 'active' : ''}
              onClick={() => setViewMode('table')}
              aria-label={tx('Vue tableau', 'Table view', 'عرض الجدول')}
            >
              <List size={14} />
            </button>
          </div>
        </div>
      </div>

      {/* Content */}
      {filtered.length === 0 ? (
        <div className="mh-guests-empty">
          <div className="mh-guests-empty-icon">
            <Users size={26} />
          </div>
          <h3>{tx('Aucun voyageur trouvé', 'No guests match this filter', 'لم يتم العثور على ضيوف')}</h3>
          <p>
            {tx(
              'Les clients apparaissent automatiquement ici dès qu’un contrat est signé ou qu’un compte est créé.',
              'Guests appear here automatically once a contract is signed or they create an account.',
              'يظهر الضيوف هنا تلقائيًا بمجرد توقيع عقد أو إنشاء حساب.'
            )}
          </p>
          {(filter !== 'all' || search || propertyFilter !== 'all') && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setFilter('all');
                setSearch('');
                setPropertyFilter('all');
              }}
            >
              {tx('Afficher tous les voyageurs', 'Show all guests', 'عرض جميع الضيوف')}
            </button>
          )}
        </div>
      ) : viewMode === 'grid' ? (
        <div className="mh-guests-grid">
          {filtered.map((g) => {
            const waUrl = g.phone
              ? buildWhatsAppUrl(
                  g.phone,
                  tx(
                    `Bonjour ${g.fullName}, merci d'avoir choisi MarrakechHost !`,
                    `Hello ${g.fullName}, thank you for staying with MarrakechHost!`,
                    `مرحبًا ${g.fullName}، شكرًا لاختيارك MarrakechHost!`
                  )
                )
              : '';
            return (
              <article key={g.key} className="mh-guest-card">
                <div className="mh-guest-card-top">
                  <div className="mh-guest-identity">
                    <div className="mh-guest-avatar-wrap">
                      {g.avatarUrl ? (
                        <img
                          src={g.avatarUrl}
                          alt={g.fullName}
                          className="mh-guest-avatar"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div
                          className="mh-guest-avatar"
                          style={{ background: getAvatarGradient(g.fullName) }}
                        >
                          {getInitials(g.fullName)}
                        </div>
                      )}
                      {g.kycVerified && (
                        <span
                          className="mh-guest-verified-dot"
                          title={tx('Identité vérifiée (KYC)', 'Verified ID (KYC)', 'هوية موثّقة (KYC)')}
                        >
                          <ShieldCheck size={11} />
                        </span>
                      )}
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <h3 className="mh-guest-name">{g.fullName}</h3>
                      <div className="mh-guest-sub" dir={g.email || g.phone ? 'ltr' : undefined}>
                        {g.email || g.phone || tx('Contact non renseigné', 'No contact info', 'لا توجد بيانات تواصل')}
                      </div>
                    </div>
                  </div>
                  {renderPhaseBadge(g.currentPhase)}
                </div>

                {/* Stats strip */}
                <div className="mh-guest-stats">
                  <div>
                    <div className="mh-guest-stat-val num">{g.stayCount}</div>
                    <div className="mh-guest-stat-lbl">
                      {tx(
                        g.stayCount > 1 ? 'Séjours' : 'Séjour',
                        g.stayCount > 1 ? 'Stays' : 'Stay',
                        g.stayCount === 1 ? 'إقامة' : 'إقامات'
                      )}
                    </div>
                  </div>
                  <div>
                    <div className="mh-guest-stat-val num">{g.totalNights}</div>
                    <div className="mh-guest-stat-lbl">
                      {tx(
                        g.totalNights > 1 ? 'Nuits' : 'Nuit',
                        g.totalNights > 1 ? 'Nights' : 'Night',
                        g.totalNights === 1 ? 'ليلة' : 'ليالٍ'
                      )}
                    </div>
                  </div>
                  <div>
                    <div className="mh-guest-stat-val num" dir="ltr">
                      {formatMoney(g.totalPaidMad, currency, language)}
                    </div>
                    <div className="mh-guest-stat-lbl">{tx('Total', 'Total', 'الإجمالي')}</div>
                  </div>
                </div>

                {/* Properties visited */}
                {g.propertiesVisited.length > 0 && (
                  <div className="mh-guest-props">
                    {g.propertiesVisited.slice(0, 2).map((propName) => (
                      <span key={propName} className="mh-guest-prop-chip">
                        <Building2 size={11} />
                        <span>{propName}</span>
                      </span>
                    ))}
                    {g.propertiesVisited.length > 2 && (
                      <span className="mh-guest-prop-chip muted" dir="ltr">
                        +{g.propertiesVisited.length - 2}
                      </span>
                    )}
                  </div>
                )}

                {/* Meta footer */}
                <div className="mh-guest-meta-line">
                  {g.nationality && <span>🌍 {g.nationality}</span>}
                  {g.nextStayDate ? (
                    <span>
                      {tx('Prochaine arrivée :', 'Next check-in:', 'الوصول القادم:')}{' '}
                      <strong>{formatDate(g.nextStayDate, language)}</strong>
                    </span>
                  ) : g.lastStayDate ? (
                    <span>
                      {tx('Dernier séjour :', 'Last stay:', 'آخر إقامة:')}{' '}
                      <strong>{formatDate(g.lastStayDate, language)}</strong>
                    </span>
                  ) : g.registeredAt ? (
                    <span>
                      {tx('Inscrit le', 'Joined', 'انضم في')} {formatDate(g.registeredAt, language)}
                    </span>
                  ) : null}
                </div>

                {/* Actions */}
                <div className="mh-guest-actions">
                  <div style={{ display: 'inline-flex', gap: 6 }}>
                    {waUrl && (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mh-icon-action wa"
                        title={tx('WhatsApp', 'WhatsApp', 'واتساب')}
                      >
                        <MessageCircle size={14} />
                      </a>
                    )}
                    {g.email && (
                      <a
                        href={`mailto:${g.email}`}
                        className="mh-icon-action"
                        title={g.email}
                      >
                        <Mail size={14} />
                      </a>
                    )}
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setSelectedGuest(g)}
                  >
                    <Eye size={13} />
                    <span>{tx('Voir fiche', 'View profile', 'عرض الملف')}</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="card" style={{ overflowX: 'auto' }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>{tx('Voyageur', 'Guest', 'الضيف')}</th>
                <th>{tx('Statut', 'Status', 'الحالة')}</th>
                <th>{tx('Logements', 'Properties', 'العقارات')}</th>
                <th>{tx('Séjours / Nuits', 'Stays / Nights', 'الإقامات / الليالي')}</th>
                <th>{tx('Total', 'Total', 'الإجمالي')}</th>
                <th>{tx('Dernier séjour', 'Last stay', 'آخر إقامة')}</th>
                <th style={{ textAlign: 'end' }}>{tx('Actions', 'Actions', 'إجراءات')}</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((g) => (
                <tr key={g.key}>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div
                        className="mh-guest-avatar sm"
                        style={
                          g.avatarUrl
                            ? undefined
                            : { background: getAvatarGradient(g.fullName) }
                        }
                      >
                        {g.avatarUrl ? (
                          <img
                            src={g.avatarUrl}
                            alt={g.fullName}
                            style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%' }}
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          getInitials(g.fullName)
                        )}
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 5 }}>
                          <span>{g.fullName}</span>
                          {g.kycVerified && <ShieldCheck size={13} color="#059669" />}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }} dir="ltr">
                          {g.email || g.phone || '—'}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td>{renderPhaseBadge(g.currentPhase)}</td>
                  <td style={{ maxWidth: 230 }}>
                    <span style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                      {g.propertiesVisited.length > 0 ? g.propertiesVisited.join(', ') : '—'}
                    </span>
                  </td>
                  <td className="num">
                    <strong>{g.stayCount}</strong> · {g.totalNights} {tx('nuit(s)', 'night(s)', 'ليلة')}
                  </td>
                  <td className="num" dir="ltr" style={{ fontWeight: 700 }}>
                    {formatMoney(g.totalPaidMad, currency, language)}
                  </td>
                  <td style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                    {g.nextStayDate
                      ? formatDate(g.nextStayDate, language)
                      : g.lastStayDate
                        ? formatDate(g.lastStayDate, language)
                        : '—'}
                  </td>
                  <td style={{ textAlign: 'end' }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setSelectedGuest(g)}
                    >
                      <Eye size={13} />
                      <span>{tx('Fiche', 'Profile', 'الملف')}</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Guest Detail Drawer / Modal */}
      {selectedGuest && (
        <div
          className="mh-drawer-backdrop"
          onClick={() => setSelectedGuest(null)}
          role="dialog"
          aria-modal="true"
        >
          <div className="mh-guest-modal" onClick={(e) => e.stopPropagation()}>
            <div className="mh-guest-modal-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0 }}>
                <div className="mh-guest-avatar-wrap">
                  {selectedGuest.avatarUrl ? (
                    <img
                      src={selectedGuest.avatarUrl}
                      alt={selectedGuest.fullName}
                      className="mh-guest-avatar lg"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div
                      className="mh-guest-avatar lg"
                      style={{ background: getAvatarGradient(selectedGuest.fullName) }}
                    >
                      {getInitials(selectedGuest.fullName)}
                    </div>
                  )}
                  {selectedGuest.kycVerified && (
                    <span className="mh-guest-verified-dot">
                      <ShieldCheck size={12} />
                    </span>
                  )}
                </div>
                <div style={{ minWidth: 0 }}>
                  <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>
                    {selectedGuest.fullName}
                  </h2>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
                    {renderPhaseBadge(selectedGuest.currentPhase)}
                    {selectedGuest.kycVerified && (
                      <span className="mh-guest-pill stayed">
                        <ShieldCheck size={11} />
                        {tx('KYC vérifié', 'KYC verified', 'KYC موثّق')}
                      </span>
                    )}
                    {selectedGuest.nationality && (
                      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        🌍 {selectedGuest.nationality}
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setSelectedGuest(null)}
                aria-label={tx('Fermer', 'Close', 'إغلاق')}
              >
                <X size={18} />
              </button>
            </div>

            <div className="mh-guest-modal-body">
              {/* Contact info */}
              <div className="mh-guest-info-grid">
                <div className="mh-guest-info-cell">
                  <span className="mh-info-label">{tx('Email', 'Email', 'البريد الإلكتروني')}</span>
                  <div className="mh-info-value">
                    <span dir="ltr">{selectedGuest.email || '—'}</span>
                    {selectedGuest.email && (
                      <button
                        type="button"
                        className="mh-mini-copy"
                        onClick={() => void copyText('email', selectedGuest.email)}
                        aria-label={tx('Copier l’email', 'Copy email', 'نسخ البريد الإلكتروني')}
                      >
                        {copiedField === 'email' ? <Check size={12} /> : <Copy size={12} />}
                      </button>
                    )}
                  </div>
                </div>
                <div className="mh-guest-info-cell">
                  <span className="mh-info-label">{tx('Téléphone', 'Phone', 'رقم الهاتف')}</span>
                  <div className="mh-info-value">
                    <span dir="ltr">{selectedGuest.phone || '—'}</span>
                    {selectedGuest.phone && (
                      <button
                        type="button"
                        className="mh-mini-copy"
                        onClick={() => void copyText('phone', selectedGuest.phone)}
                        aria-label={tx('Copier le téléphone', 'Copy phone', 'نسخ رقم الهاتف')}
                      >
                        {copiedField === 'phone' ? <Check size={12} /> : <Copy size={12} />}
                      </button>
                    )}
                  </div>
                </div>
                <div className="mh-guest-info-cell">
                  <span className="mh-info-label">
                    {tx('Pièce d’identité (masquée)', 'ID Document (masked)', 'وثيقة الهوية (مقنّعة)')}
                  </span>
                  <div className="mh-info-value mono">
                    <span dir={selectedGuest.kycDocType || selectedGuest.kycDocNumberMasked ? 'ltr' : undefined}>
                      {selectedGuest.kycDocType || selectedGuest.kycDocNumberMasked
                        ? `${selectedGuest.kycDocType ? selectedGuest.kycDocType.toUpperCase() : 'ID'} · ${selectedGuest.kycDocNumberMasked || '••••'}`
                        : tx('Géré par ID Analyzer', 'Managed by ID Analyzer', 'مُدارة عبر ID Analyzer')}
                    </span>
                  </div>
                </div>
              </div>

              {/* Financial rollup */}
              <div className="mh-guest-stats modal">
                <div>
                  <div className="mh-guest-stat-val num">{selectedGuest.stayCount}</div>
                  <div className="mh-guest-stat-lbl">{tx('Séjours confirmés', 'Confirmed stays', 'الإقامات المؤكدة')}</div>
                </div>
                <div>
                  <div className="mh-guest-stat-val num">{selectedGuest.totalNights}</div>
                  <div className="mh-guest-stat-lbl">{tx('Nuits totales', 'Total nights', 'إجمالي الليالي')}</div>
                </div>
                <div>
                  <div className="mh-guest-stat-val num" dir="ltr">
                    {formatMoney(selectedGuest.totalPaidMad, currency, language)}
                  </div>
                  <div className="mh-guest-stat-lbl">{tx('Payé par le client', 'Guest paid', 'المدفوع من الضيف')}</div>
                </div>
                <div>
                  <div className="mh-guest-stat-val num" dir="ltr" style={{ color: '#059669' }}>
                    {formatMoney(selectedGuest.totalNetMad, currency, language)}
                  </div>
                  <div className="mh-guest-stat-lbl">{tx('Net hôte', 'Host payout', 'صافي المضيف')}</div>
                </div>
              </div>

              {/* Stay history */}
              <div>
                <h4 className="mh-history-title">
                  {tx('Historique des séjours', 'Stay history', 'سجل الإقامات')} ({selectedGuest.stays.length})
                </h4>
                {selectedGuest.stays.length === 0 ? (
                  <div style={{ fontSize: 13, color: 'var(--text-muted)', padding: '12px 0' }}>
                    {tx(
                      'Compte inscrit sur MarrakechHost — aucun séjour enregistré pour le moment.',
                      'Registered account — no stays recorded yet.',
                      'حساب مسجّل على MarrakechHost — لا توجد إقامات مسجّلة حتى الآن.'
                    )}
                  </div>
                ) : (
                  <div className="mh-history-list">
                    {selectedGuest.stays.map((st) => (
                      <div key={`${st.kind}-${st.id}`} className="mh-history-row">
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 700, fontSize: 13.5, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <span>{st.propertyName}</span>
                            <span className={`mh-channel-tag ${st.bookingSource}`}>
                              {st.bookingSource === 'airbnb' ? 'Airbnb' : tx('Direct', 'Direct', 'مباشر')}
                            </span>
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                            <span dir="ltr">
                              {formatDate(st.startDate, language)} → {formatDate(st.endDate, language)}
                            </span>
                            {' · '}
                            {st.nights} {tx('nuit(s)', 'night(s)', 'ليلة')} · {st.guestsCount}{' '}
                            {tx('voyageur(s)', 'guest(s)', 'ضيف')}
                            {st.childrenCount > 0
                              ? tx(
                                  ` (dont ${st.childrenCount} enfant${st.childrenCount > 1 ? 's' : ''})`,
                                  ` (${st.childrenCount} minor)`,
                                  ` (منهم ${st.childrenCount} أطفال)`
                                )
                              : ''}
                          </div>
                        </div>
                        <div style={{ textAlign: 'end', flexShrink: 0 }}>
                          <div style={{ fontWeight: 800, fontSize: 14 }} className="num" dir="ltr">
                            {formatMoney(st.amountMad, currency, language)}
                          </div>
                          <div style={{ fontSize: 11, color: '#059669', fontWeight: 600 }} className="num">
                            {st.phase === 'in_stay'
                              ? tx('En séjour', 'In stay', 'مقيم حاليًا')
                              : st.phase === 'upcoming'
                                ? tx('À venir', 'Upcoming', 'قادمة')
                                : st.phase === 'completed'
                                  ? tx('Terminé', 'Completed', 'مكتملة')
                                  : tx('En attente', 'Pending', 'قيد الانتظار')}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Modal Footer actions */}
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap', paddingTop: 4 }}>
                {selectedGuest.phone && (
                  <a
                    href={buildWhatsAppUrl(
                      selectedGuest.phone,
                      tx(
                        `Bonjour ${selectedGuest.fullName}, `,
                        `Hello ${selectedGuest.fullName}, `,
                        `مرحبًا ${selectedGuest.fullName}، `
                      )
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-secondary btn-sm"
                  >
                    <MessageCircle size={14} color="#059669" />
                    <span>{tx('WhatsApp', 'WhatsApp', 'واتساب')}</span>
                  </a>
                )}
                {selectedGuest.email && (
                  <a href={`mailto:${selectedGuest.email}`} className="btn btn-secondary btn-sm">
                    <Mail size={14} />
                    <span>{tx('Email', 'Email', 'بريد إلكتروني')}</span>
                  </a>
                )}
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    setSelectedGuest(null);
                    onOpenContracts();
                  }}
                >
                  <span>{tx('Voir contrats', 'View contracts', 'عرض العقود')}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
