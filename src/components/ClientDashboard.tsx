import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  CalendarCheck2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  FileText,
  Home,
  KeyRound,
  Loader2,
  LogOut,
  Mail,
  MapPin,
  MessageCircle,
  Moon,
  Phone,
  Plus,
  Printer,
  Send,
  ShieldCheck,
  Sparkles,
  Star,
  Sun,
  User,
  Wifi,
  Wrench,
  X,
} from 'lucide-react';
import type {
  AuthUser,
  ClientContract,
  ClientMessage,
  ClientReservation,
  ClientTicket,
  Currency,
  Language,
  Theme,
} from '../types';
import {
  PUBLIC_HOST,
  PUBLIC_LISTINGS,
  type PublicListing,
} from '../data/publicListings';
import { CURRENCY_META, formatDate, formatMoney } from '../utils/currency';
import { getLangDir, tr } from '../utils/i18n';
import { resolvePropertyImage } from '../utils/propertyAssets';
import { MenzilLogo } from './MenzilLogo';
import { ClientContractsTab } from './ClientContractsTab';
import { useConfirm } from '../context/confirmContext';
import { useToast } from './ToastSystem';
import { PdfExportButton } from './PdfExportButton';

type ClientTab =
  | 'home'
  | 'reservations'
  | 'contract'
  | 'repairs'
  | 'messages'
  | 'profile';

const TICKET_STEPS: ClientTicket['status'][] = [
  'submitted',
  'assigned',
  'scheduled',
  'in_progress',
  'resolved',
];

const REPAIR_CATEGORIES = [
  { id: 'plumbing', fr: 'Plomberie', en: 'Plumbing', ar: 'السباكة', emoji: '🚿' },
  { id: 'electrical', fr: 'Électricité', en: 'Electrical', ar: 'الكهرباء', emoji: '⚡' },
  { id: 'hvac', fr: 'Climatisation', en: 'AC / Heating', ar: 'التكييف والتدفئة', emoji: '❄️' },
  { id: 'wifi', fr: 'Wi-Fi / Fibre', en: 'Wi-Fi / Tech', ar: 'الواي فاي / الإنترنت', emoji: '📶' },
  { id: 'carpentry', fr: 'Serrure / Porte', en: 'Locks / Doors', ar: 'الأقفال والأبواب', emoji: '🔐' },
  { id: 'general', fr: 'Autre', en: 'General', ar: 'أخرى', emoji: '🛠️' },
];

interface ClientDashboardProps {
  authUser: AuthUser;
  language: Language;
  currency: Currency;
  theme: Theme;
  onChangeLanguage: (lang: Language) => void;
  onChangeCurrency: (cur: Currency) => void;
  onToggleTheme: () => void;
  onUserUpdate: (user: AuthUser) => void;
  onLogout: () => void;
}

export const ClientDashboard: React.FC<ClientDashboardProps> = ({
  authUser,
  language,
  currency,
  theme,
  onChangeLanguage,
  onChangeCurrency,
  onToggleTheme,
  onUserUpdate,
  onLogout,
}) => {
  const tx = (f: string, e: string, a: string) => tr(language, f, e, a);
  const cur = currency;
  const toastApi = useToast();
  const confirm = useConfirm();

  const [tab, setTab] = useState<ClientTab>(() => {
    const valid = new Set<ClientTab>(['home', 'reservations', 'contract', 'repairs', 'messages', 'profile']);
    try {
      const fromUrl = new URLSearchParams(window.location.search).get('tab');
      if (fromUrl && valid.has(fromUrl as ClientTab)) return fromUrl as ClientTab;
      const saved = sessionStorage.getItem('mh_client_tab');
      if (saved && valid.has(saved as ClientTab)) return saved as ClientTab;
    } catch {
      // ignore
    }
    return 'home';
  });

  useEffect(() => {
    try {
      sessionStorage.setItem('mh_client_tab', tab);
      const url = new URL(window.location.href);
      if (tab === 'home') url.searchParams.delete('tab');
      else url.searchParams.set('tab', tab);
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    } catch {
      // ignore
    }
  }, [tab]);

  useEffect(() => {
    const valid = new Set<ClientTab>(['home', 'reservations', 'contract', 'repairs', 'messages', 'profile']);
    const onPop = () => {
      const fromUrl = new URLSearchParams(window.location.search).get('tab');
      setTab(fromUrl && valid.has(fromUrl as ClientTab) ? (fromUrl as ClientTab) : 'home');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const [reservations, setReservations] = useState<ClientReservation[]>([]);
  const [tickets, setTickets] = useState<ClientTicket[]>([]);
  const [messages, setMessages] = useState<ClientMessage[]>([]);
  const [contracts, setContracts] = useState<ClientContract[]>([]);
  const [listings, setListings] = useState<PublicListing[]>(PUBLIC_LISTINGS);
  const [host, setHost] = useState(PUBLIC_HOST);
  const [loading, setLoading] = useState(true);
  const [cityFilter, setCityFilter] = useState('all');
  const [copiedWifi, setCopiedWifi] = useState(false);

  // Booking modal state
  const [bookingProp, setBookingProp] = useState<PublicListing | null>(null);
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

  // Printable confirmation modal for confirmed reservation
  const [summaryRes, setSummaryRes] = useState<ClientReservation | null>(null);

  const notify = (kind: 'ok' | 'err', text: string) => {
    toastApi.notify(kind, text);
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
      setContracts(Array.isArray(data.contracts) ? data.contracts : []);
      if (Array.isArray(data.listings) && data.listings.length > 0) {
        setListings(
          data.listings.map((item: PublicListing, idx: number) => ({
            ...item,
            imageUrl:
              resolvePropertyImage(item.imageUrl) ||
              PUBLIC_LISTINGS[idx % PUBLIC_LISTINGS.length].imageUrl,
          }))
        );
      }
      if (data.host && typeof data.host.name === 'string' && data.host.name.trim()) {
        setHost({
          ...PUBLIC_HOST,
          name: data.host.name,
          company: data.host.company || PUBLIC_HOST.company,
          city: data.host.city || PUBLIC_HOST.city,
          address: data.host.address || PUBLIC_HOST.address,
          phone: data.host.phone || PUBLIC_HOST.phone,
          email: data.host.email || PUBLIC_HOST.email,
          ice: data.host.ice || '',
          legalName: data.host.legalName || '',
          aeNumber: data.host.aeNumber || '',
          taxId: data.host.taxId || '',
          businessTax: data.host.businessTax || '',
        });
      }
    } catch {
      // Keep UI usable on transient errors
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchHub();
  }, [fetchHub]);

  const confirmedReservations = useMemo(
    () => reservations.filter((r) => r.status === 'confirmed'),
    [reservations]
  );

  const activeReservation = useMemo(
    () =>
      confirmedReservations[0] ??
      reservations.find((r) => r.status === 'pending') ??
      null,
    [confirmedReservations, reservations]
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
    () => Array.from(new Set(listings.map((p) => p.city))).sort(),
    [listings]
  );

  const filteredListings = useMemo(
    () => listings.filter((p) => (cityFilter === 'all' ? true : p.city === cityFilter)),
    [cityFilter, listings]
  );

  const estimateBookingAmount = (prop: PublicListing) => {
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
    const tid = toastApi.loading(
      tx('Envoi de votre demande...', 'Sending reservation request...', 'جارٍ إرسال طلب الحجز...'),
      { variant: 'create' }
    );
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
        toastApi.update(
          tid,
          'err',
          data.message ||
            tx(
              'Erreur lors de la réservation.',
              'Could not save reservation.',
              'تعذّر حفظ طلب الحجز.'
            ),
          { variant: 'create' }
        );
        return;
      }
      setReservations((prev) => [data.reservation as ClientReservation, ...prev]);
      setBookingProp(null);
      setBookNotes('');
      setTab('reservations');
      toastApi.update(
        tid,
        'ok',
        tx(
          'Demande envoyée à MarrakechHost Concierge ! Suivez son statut ici.',
          'Request sent to MarrakechHost Concierge! Track confirmation status here.',
          'تم إرسال الطلب إلى كونسيرج مراكش هوست! يمكنك متابعة حالة التأكيد هنا.'
        ),
        { variant: 'create' }
      );
    } catch {
      toastApi.update(tid, 'err', tx('Erreur réseau.', 'Network error.', 'خطأ في الشبكة.'), {
        variant: 'create',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelReservation = async (id: string) => {
    const ok = await confirm({
      tone: 'danger',
      badge: tx('Annulation', 'Cancel', 'إلغاء'),
      title: tx(
        'Annuler cette demande ?',
        'Cancel this reservation request?',
        'هل تريد إلغاء طلب الحجز هذا؟'
      ),
      description: tx(
        'Votre demande de réservation sera annulée et ne sera plus traitée.',
        'Your reservation request will be cancelled and removed from review.',
        'سيتم إلغاء طلب الحجز وإزالته من المراجعة.'
      ),
      confirmLabel: tx('Oui, annuler', 'Yes, cancel', 'نعم، إلغاء'),
      cancelLabel: tx('Garder', 'Keep', 'الاحتفاظ به'),
    });
    if (!ok) return;
    const tid = toastApi.loading(
      tx('Annulation en cours...', 'Cancelling reservation...', 'جارٍ إلغاء الحجز...'),
      { variant: 'delete' }
    );
    try {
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
        toastApi.update(
          tid,
          'ok',
          tx('Réservation annulée.', 'Reservation cancelled.', 'تم إلغاء الحجز.'),
          { variant: 'delete' }
        );
      } else {
        toastApi.update(
          tid,
          'err',
          data.message || tx('Annulation impossible.', 'Could not cancel.', 'تعذّر الإلغاء.'),
          { variant: 'delete' }
        );
      }
    } catch {
      toastApi.update(tid, 'err', tx('Erreur réseau.', 'Network error.', 'خطأ في الشبكة.'), {
        variant: 'delete',
      });
    }
  };

  const handleCreateTicket = async () => {
    if (repairTitle.trim().length < 3) {
      toastApi.err(
        tx('Ajoutez un titre court.', 'Please enter a short issue title.', 'يرجى إدخال عنوان مختصر للمشكلة.')
      );
      return;
    }
    setSubmitting(true);
    const tid = toastApi.loading(
      tx('Envoi de la demande...', 'Submitting repair request...', 'جارٍ إرسال طلب الصيانة...'),
      { variant: 'create' }
    );
    try {
      const res = await fetch('/api/client/hub', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          kind: 'ticket',
          propertyName: repairProp || activeReservation?.propertyName || 'MarrakechHost Residence',
          category: repairCat,
          title: repairTitle.trim(),
          description: repairDesc.trim(),
          priority: repairPriority,
          allowEntry: repairAllowEntry,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toastApi.update(tid, 'err', data.message || tx('Erreur.', 'Error.', 'حدث خطأ.'), {
          variant: 'create',
        });
        return;
      }
      setTickets((prev) => [data.ticket as ClientTicket, ...prev]);
      setRepairOpen(false);
      setRepairStep(1);
      setRepairTitle('');
      setRepairDesc('');
      setTab('repairs');
      toastApi.update(
        tid,
        'ok',
        tx('Demande d’intervention envoyée !', 'Repair request submitted!', 'تم إرسال طلب الصيانة بنجاح!'),
        { variant: 'create' }
      );
    } catch {
      toastApi.update(tid, 'err', tx('Erreur réseau.', 'Network error.', 'خطأ في الشبكة.'), {
        variant: 'create',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRateTicket = async (id: string, rating: number) => {
    const tid = toastApi.loading(
      tx('Envoi de votre note...', 'Saving rating...', 'جارٍ حفظ التقييم...'),
      { variant: 'save' }
    );
    try {
      const res = await fetch('/api/client/hub', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ kind: 'rate_ticket', id, rating }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ticket) {
        setTickets((prev) => prev.map((t) => (t.id === id ? (data.ticket as ClientTicket) : t)));
        toastApi.update(
          tid,
          'ok',
          tx('Merci pour votre avis !', 'Thanks for rating the repair!', 'شكرًا على تقييمك!'),
          { variant: 'save' }
        );
      } else {
        toastApi.update(tid, 'err', tx('Erreur.', 'Error.', 'حدث خطأ.'), { variant: 'save' });
      }
    } catch {
      toastApi.update(tid, 'err', tx('Erreur réseau.', 'Network error.', 'خطأ في الشبكة.'), {
        variant: 'save',
      });
    }
  };

  const handleSendMessage = async (e: React.FormEvent, overrideText?: string) => {
    e.preventDefault();
    const text = (overrideText ?? msgInput).trim();
    if (!text) return;
    const tid = toastApi.loading(
      tx('Envoi du message...', 'Sending message...', 'جارٍ إرسال الرسالة...'),
      { variant: 'sync' }
    );
    try {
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
        toastApi.update(tid, 'ok', tx('Message envoyé.', 'Message sent.', 'تم إرسال الرسالة.'), {
          variant: 'sync',
        });
        window.setTimeout(() => chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 40);
      } else {
        toastApi.update(tid, 'err', data.message || tx('Erreur.', 'Error.', 'حدث خطأ.'), {
          variant: 'sync',
        });
      }
    } catch {
      toastApi.update(tid, 'err', tx('Erreur réseau.', 'Network error.', 'خطأ في الشبكة.'), {
        variant: 'sync',
      });
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const tid = toastApi.loading(
      tx('Mise à jour du profil...', 'Saving profile...', 'جارٍ تحديث الملف الشخصي...'),
      { variant: 'save' }
    );
    try {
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
        toastApi.update(tid, 'ok', tx('Profil mis à jour.', 'Profile updated.', 'تم تحديث الملف الشخصي.'), {
          variant: 'save',
        });
      } else {
        toastApi.update(tid, 'err', data.message || tx('Erreur.', 'Error.', 'حدث خطأ.'), {
          variant: 'save',
        });
      }
    } catch {
      toastApi.update(tid, 'err', tx('Erreur réseau.', 'Network error.', 'خطأ في الشبكة.'), {
        variant: 'save',
      });
    }
  };

  const openWhatsAppHost = (customText?: string) => {
    const digits = host.phone.replace(/[^0-9]/g, '');
    const text =
      customText ||
      tx(
        `Bonjour ${host.name}, c’est ${authUser.fullName} depuis mon espace client MarrakechHost.`,
        `Hi ${host.name}, this is ${authUser.fullName} reaching out from my MarrakechHost Client Portal.`,
        `مرحبًا ${host.name}، معك ${authUser.fullName} من بوابة الضيوف في مراكش هوست.`
      );
    window.open(
      `https://wa.me/${digits}?text=${encodeURIComponent(text)}`,
      '_blank',
      'noopener,noreferrer'
    );
  };

  const navItems: {
    id: ClientTab;
    label: string;
    shortLabel: string;
    icon: React.ReactNode;
    badge?: number;
  }[] = [
    {
      id: 'home',
      label: tx('Mon espace', 'My Home', 'مساحتي'),
      shortLabel: tx('Mon', 'Home', 'مساحتي'),
      icon: <Home size={17} />,
    },
    {
      id: 'reservations',
      label: tx('Réservations', 'Reservations', 'الحجوزات'),
      shortLabel: tx('Résas', 'Bookings', 'الحجوزات'),
      icon: <CalendarCheck2 size={17} />,
      badge: reservations.length || undefined,
    },
    {
      id: 'contract',
      label: tx('Mon contrat', 'My Contract', 'عقدي'),
      shortLabel: tx('Contrat', 'Contract', 'عقدي'),
      icon: <FileText size={17} />,
      badge: (contracts.length || confirmedReservations.length) || undefined,
    },
    {
      id: 'repairs',
      label: tx('Assistance', 'Repairs', 'الصيانة'),
      shortLabel: tx('Aide', 'Repairs', 'الصيانة'),
      icon: <Wrench size={17} />,
      badge: openTicketsCount || undefined,
    },
    {
      id: 'messages',
      label: tx('Contacter', 'Messages', 'الرسائل'),
      shortLabel: tx('Messages', 'Messages', 'الرسائل'),
      icon: <MessageCircle size={17} />,
      badge: messages.length || undefined,
    },
    {
      id: 'profile',
      label: tx('Mon profil', 'Profile', 'حسابي'),
      shortLabel: tx('Profil', 'Profile', 'حسابي'),
      icon: <User size={17} />,
    },
  ];

  const heroImage =
    listings.find((p) => p.id === activeReservation?.propertyId)?.imageUrl ||
    listings[2]?.imageUrl ||
    listings[0]?.imageUrl ||
    PUBLIC_LISTINGS[2].imageUrl;

  const statusLabel = (s: string) => {
    switch (s) {
      case 'pending':
        return tx('En attente', 'Pending', 'قيد الانتظار');
      case 'confirmed':
        return tx('Confirmée', 'Confirmed', 'مؤكد');
      case 'cancelled':
        return tx('Annulée', 'Cancelled', 'ملغى');
      case 'submitted':
        return tx('Envoyé', 'Submitted', 'تم الإرسال');
      case 'assigned':
        return tx('Assigné', 'Assigned', 'تم التعيين');
      case 'scheduled':
        return tx('Planifié', 'Scheduled', 'مُجدوَل');
      case 'in_progress':
        return tx('En cours', 'In progress', 'قيد التنفيذ');
      case 'resolved':
        return tx('Résolu', 'Resolved', 'تم الحل');
      default:
        return s.replace('_', ' ');
    }
  };

  const reservationTypeLabel = (type: string) => {
    if (type === 'lease_request') return tx('Demande bail', 'Lease request', 'طلب كراء طويل');
    if (type === 'short_stay') return tx('Séjour court', 'Short stay', 'إقامة قصيرة');
    return tx('Visite', 'Viewing', 'زيارة');
  };

  const priorityLabel = (priority: string) => {
    switch (priority) {
      case 'low':
        return tx('Basse', 'Low', 'منخفضة');
      case 'medium':
        return tx('Moyenne', 'Medium', 'متوسطة');
      case 'high':
        return tx('Haute', 'High', 'عالية');
      case 'urgent':
        return tx('Urgente', 'Urgent', 'عاجلة');
      default:
        return priority;
    }
  };

  const categoryLabel = (categoryId: string) => {
    const found = REPAIR_CATEGORIES.find((c) => c.id === categoryId);
    return found ? tx(found.fr, found.en, found.ar) : categoryId;
  };

  return (
    <div className="app-shell client-portal-shell" dir={getLangDir(language)}>
      {/* Desktop Client Sidebar */}
      <aside className="sidebar" aria-label={tx('Navigation client', 'Client navigation', 'قائمة الضيف')}>
        <div className="sidebar-brand" style={{ paddingBottom: 16 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <MenzilLogo size="md" />
            <span className="client-portal-chip">
              <Sparkles size={11} />
              <span>{tx('ESPACE CLIENT', 'CLIENT PORTAL', 'بوابة الضيوف')}</span>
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
                <span className="nav-badge neutral num">{item.badge}</span>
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
            <span>{tx('WhatsApp Direct', 'WhatsApp Host', 'واتساب مباشر')}</span>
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
              <div
                className="landlord-city"
                dir="ltr"
                style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textAlign: 'start' }}
              >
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
            <LogOut size={13} className="rtl-flip" />
            <span>{tx('Déconnexion', 'Sign out', 'تسجيل الخروج')}</span>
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
              {tx(`Bonjour, ${firstName}`, `Welcome back, ${firstName}`, `مرحبًا، ${firstName}`)}
            </div>
          </div>

          <div className="topbar-controls">
            <select
              aria-label={tx('Devise', 'Currency', 'العملة')}
              className="control-select mono"
              dir="ltr"
              value={currency}
              onChange={(e) => onChangeCurrency(e.target.value as Currency)}
            >
              {(Object.keys(CURRENCY_META) as Currency[]).map((code) => (
                <option key={code} value={code}>
                  {CURRENCY_META[code].label}
                </option>
              ))}
            </select>

            <div className="lang-toggle-3" role="group" aria-label={tx('Langue', 'Language', 'اللغة')}>
              <button
                type="button"
                className={language === 'fr' ? 'active' : ''}
                onClick={() => onChangeLanguage('fr')}
                aria-label="Français"
              >
                FR
              </button>
              <button
                type="button"
                className={language === 'en' ? 'active' : ''}
                onClick={() => onChangeLanguage('en')}
                aria-label="English"
              >
                EN
              </button>
              <button
                type="button"
                className={language === 'ar' ? 'active' : ''}
                onClick={() => onChangeLanguage('ar')}
                aria-label="العربية"
              >
                ع
              </button>
            </div>

            <button
              type="button"
              className="icon-btn"
              onClick={onToggleTheme}
              aria-label={tx('Changer le thème', 'Toggle theme', 'تبديل المظهر')}
            >
              {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
            </button>
          </div>
        </header>

        <main className="page-content">
          {/* ============ TAB 1: HOME / MY STAY ============ */}
          {tab === 'home' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
              <section className="client-hero-card">
                <img src={heroImage} alt="MarrakechHost property" className="client-hero-img" />
                <div className="client-hero-scrim" />
                <div className="client-hero-content">
                  <span className="client-hero-pill">
                    {activeReservation
                      ? `${tx('RÉSERVATION', 'RESERVATION', 'الحجز')} · ${statusLabel(activeReservation.status).toUpperCase()}`
                      : tx(
                          'BIENVENUE CHEZ MARRAKECHHOST',
                          'WELCOME TO MARRAKECHHOST',
                          'مرحبًا بك في مراكش هوست'
                        )}
                  </span>
                  <h1>
                    {activeReservation
                      ? activeReservation.propertyName
                      : tx(
                          'Votre séjour, votre contrat et votre hôte au même endroit',
                          'Your reservations, contract & host in one calm space',
                          'إقامتك وعقدك وفريق المضيف في مكان واحد هادئ'
                        )}
                  </h1>
                  <p>
                    {activeReservation
                      ? `${tx('Arrivée prévue', 'Check-in / Move-in', 'تاريخ الوصول')}: ${formatDate(activeReservation.checkIn, language)} · ${activeReservation.guests} ${tx('personne(s)', 'guest(s)', 'ضيف / ضيوف')}`
                      : tx(
                          'Réservez un logement ou une visite, suivez votre contrat, signalez un besoin et contactez MarrakechHost Concierge directement.',
                          'Book a viewing or stay, access your confirmed contract, submit repairs, and reach MarrakechHost Concierge directly anytime.',
                          'احجز إقامة أو زيارة، وتابع عقدك المؤكد، وأبلغ عن أي احتياج، وتواصل مع كونسيرج مراكش هوست مباشرة في أي وقت.'
                        )}
                  </p>
                  <div className="client-hero-ctas">
                    <button
                      type="button"
                      className="btn-hero-primary"
                      style={{ height: 42, padding: '0 20px', fontSize: 13.5 }}
                      onClick={() => setTab(activeReservation ? 'contract' : 'reservations')}
                    >
                      <span>
                        {activeReservation
                          ? tx(
                              'Voir ma réservation / contrat',
                              'View booking / contract',
                              'عرض حجزي / عقدي'
                            )
                          : tx('Réserver un bien', 'Browse & Reserve', 'تصفح واحجز')}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="client-hero-ghost-btn"
                      onClick={() => setTab('messages')}
                    >
                      <MessageCircle size={15} />
                      <span>
                        {tx(
                          'Contacter MarrakechHost Concierge',
                          'Message Host',
                          'مراسلة المضيف'
                        )}
                      </span>
                    </button>
                  </div>
                </div>
              </section>

              <section className="kpi-grid" style={{ marginBottom: 0 }}>
                <button type="button" className="kpi-card client-stat-btn" onClick={() => setTab('reservations')}>
                  <div className="kpi-top">
                    <span className="kpi-label">
                      {tx('Mes réservations', 'My Reservations', 'حجوزاتي')}
                    </span>
                    <span className="kpi-icon accent">
                      <CalendarCheck2 size={16} />
                    </span>
                  </div>
                  <div className="kpi-value num">{loading ? '—' : reservations.length}</div>
                  <div className="kpi-meta">
                    <span>
                      <span className="num">{confirmedReservations.length}</span>{' '}
                      {tx('confirmée(s)', 'confirmed', 'مؤكدة')} ·{' '}
                      <span className="num">
                        {reservations.filter((r) => r.status === 'pending').length}
                      </span>{' '}
                      {tx('en attente', 'pending', 'قيد الانتظار')}
                    </span>
                  </div>
                </button>

                <button type="button" className="kpi-card client-stat-btn" onClick={() => setTab('contract')}>
                  <div className="kpi-top">
                    <span className="kpi-label">{tx('Mon contrat', 'My Contract', 'عقدي')}</span>
                    <span className="kpi-icon info">
                      <FileText size={16} />
                    </span>
                  </div>
                  <div className="kpi-value num" style={{ fontSize: 21 }}>
                    {confirmedReservations.length > 0 ? confirmedReservations.length : '—'}
                  </div>
                  <div className="kpi-meta">
                    <span>
                      {confirmedReservations.length > 0
                        ? tx('Confirmation(s) active(s)', 'Active confirmation(s)', 'تأكيدات نشطة')
                        : tx('En attente de confirmation', 'Pending confirmation', 'بانتظار التأكيد')}
                    </span>
                  </div>
                </button>

                <button type="button" className="kpi-card client-stat-btn" onClick={() => setTab('repairs')}>
                  <div className="kpi-top">
                    <span className="kpi-label">
                      {tx('Mes demandes', 'Repairs & Support', 'طلبات الصيانة')}
                    </span>
                    <span className="kpi-icon warning">
                      <Wrench size={16} />
                    </span>
                  </div>
                  <div className="kpi-value num">{loading ? '—' : openTicketsCount}</div>
                  <div className="kpi-meta">
                    <span>
                      {tx('ouvert(s) sur', 'open of', 'مفتوح من أصل')}{' '}
                      <span className="num">{tickets.length}</span>
                    </span>
                  </div>
                </button>

                <button type="button" className="kpi-card client-stat-btn" onClick={() => setTab('messages')}>
                  <div className="kpi-top">
                    <span className="kpi-label">{tx('Votre hôte', 'Your Host', 'المضيف')}</span>
                    <span className="kpi-icon accent">
                      <ShieldCheck size={16} />
                    </span>
                  </div>
                  <div className="kpi-value" style={{ fontSize: 19 }}>
                    {tx('MarrakechHost Concierge', 'MarrakechHost Concierge', 'كونسيرج مراكش هوست')}
                  </div>
                  <div className="kpi-meta">
                    <span style={{ color: 'var(--success)', fontWeight: 600 }}>
                      ● {tx('Répond < 15 min', 'Replies < 15 min', 'يرد خلال أقل من 15 دقيقة')}
                    </span>
                  </div>
                </button>
              </section>

              <div className="admin-two-col">
                <div className="card card-pad">
                  <h2 className="card-title" style={{ marginBottom: 4 }}>
                    {tx('Actions rapides', 'Quick Actions', 'إجراءات سريعة')}
                  </h2>
                  <p className="card-subtitle" style={{ marginBottom: 14 }}>
                    {tx(
                      'Tout ce dont vous avez besoin en un clic.',
                      'Everything for your stay in one tap.',
                      'كل ما تحتاجه لإقامتك بنقرة واحدة.'
                    )}
                  </p>
                  <div className="client-quick-grid">
                    <button type="button" className="admin-action-tile" onClick={() => setTab('reservations')}>
                      <Building2 size={18} color="var(--accent)" />
                      <strong>{tx('Réserver / Visiter', 'Reserve / Visit', 'حجز / زيارة')}</strong>
                      <span>
                        <span className="num">{listings.length}</span>{' '}
                        {tx('biens présentés', 'featured homes', 'عقارات معروضة')}
                      </span>
                    </button>
                    <button type="button" className="admin-action-tile" onClick={() => setTab('contract')}>
                      <FileText size={18} color="var(--info)" />
                      <strong>{tx('Mon contrat', 'My Contract', 'عقدي')}</strong>
                      <span>
                        {tx('Documents & reçus', 'Docs & confirmations', 'المستندات والتأكيدات')}
                      </span>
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
                      <strong>{tx('Signaler un problème', 'Report an Issue', 'الإبلاغ عن مشكلة')}</strong>
                      <span>{tx('Suivi en direct', 'Live tracking', 'متابعة مباشرة')}</span>
                    </button>
                    <button type="button" className="admin-action-tile" onClick={() => openWhatsAppHost()}>
                      <MessageCircle size={18} color="#15803d" />
                      <strong>{tx('WhatsApp Direct', 'WhatsApp Direct', 'واتساب مباشر')}</strong>
                      <span dir="ltr">{host.phone}</span>
                    </button>
                  </div>
                </div>

                <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div>
                    <h2 className="card-title">
                      {tx('Infos essentielles', 'Stay Essentials', 'معلومات الإقامة الأساسية')}
                    </h2>
                    <p className="card-subtitle">
                      {tx(
                        'Contacts, accès et services utiles.',
                        'Access info, Wi-Fi & host contact.',
                        'معلومات الدخول والواي فاي ووسائل التواصل.'
                      )}
                    </p>
                  </div>

                  <div className="client-essential-row">
                    <span className="client-essential-icon"><Wifi size={16} /></span>
                    <div style={{ flex: 1 }}>
                      <strong dir="ltr" style={{ display: 'inline-block' }}>Wi-Fi · MarrakechHost_5G</strong>
                      <small>
                        {tx(
                          'Partagé lors de la remise des clés',
                          'Password shared at check-in',
                          'تُشارَك كلمة المرور عند تسليم المفاتيح'
                        )}
                      </small>
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      aria-label={tx('Copier le Wi-Fi', 'Copy Wi-Fi name', 'نسخ اسم الشبكة')}
                      onClick={() => {
                        void navigator.clipboard?.writeText('MarrakechHost_5G');
                        setCopiedWifi(true);
                        window.setTimeout(() => setCopiedWifi(false), 1600);
                      }}
                    >
                      {copiedWifi ? <Check size={13} /> : <Copy size={13} />}
                    </button>
                  </div>

                  <div className="client-essential-row">
                    <span className="client-essential-icon"><KeyRound size={16} /></span>
                    <div style={{ flex: 1 }}>
                      <strong>{tx('Check-in / Remise des clés', 'Check-in & Keys', 'تسجيل الدخول والمفاتيح')}</strong>
                      <small>
                        {tx(
                          'Flexible · 15h00 – 22h00 avec accueil personnalisé',
                          'Flexible · 3:00 PM – 10:00 PM in-person',
                          'مرن · 15:00 – 22:00 مع استقبال شخصي'
                        )}
                      </small>
                    </div>
                  </div>

                  <div className="client-essential-row">
                    <span className="client-essential-icon"><Phone size={16} /></span>
                    <div style={{ flex: 1 }}>
                      <strong>{host.name}</strong>
                      <small>
                        <span dir="ltr">{host.phone}</span> · <span dir="ltr">{host.email}</span>
                      </small>
                    </div>
                    <a
                      href={`tel:${host.phone.replace(/\s+/g, '')}`}
                      className="btn btn-secondary btn-sm"
                    >
                      {tx('Appeler', 'Call', 'اتصال')}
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
                  <h1>
                    {tx(
                      'Mes réservations & logements',
                      'My Reservations & Explore',
                      'حجوزاتي واستكشاف الإقامات'
                    )}
                  </h1>
                  <p>
                    {tx(
                      'Suivez vos demandes confirmées ou réservez une visite / un séjour en toute transparence.',
                      'Track confirmed bookings or request a viewing, short stay, or long-term lease with upfront pricing.',
                      'تابع حجوزاتك المؤكدة أو اطلب زيارة أو إقامة قصيرة أو عقد كراء طويل بأسعار واضحة.'
                    )}
                  </p>
                </div>
              </div>

              <section className="card card-pad">
                <h2 className="card-title" style={{ marginBottom: 12 }}>
                  {tx(
                    'Mes demandes & réservations',
                    'Your Bookings & Requests',
                    'طلباتي وحجوزاتي'
                  )}{' '}
                  (<span className="num">{reservations.length}</span>)
                </h2>

                {reservations.length === 0 ? (
                  <div style={{ padding: '20px 8px', color: 'var(--text-muted)', fontSize: 13.5 }}>
                    {tx(
                      'Aucune réservation pour le moment. Choisissez un bien ci-dessous pour réserver une visite ou un séjour !',
                      'No reservations yet. Pick a home below to request a viewing or book your stay!',
                      'لا توجد حجوزات بعد. اختر عقارًا أدناه لطلب زيارة أو حجز إقامتك!'
                    )}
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
                              {reservationTypeLabel(r.reservationType)}
                            </span>
                          </div>
                          <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 4 }}>
                            {formatDate(r.checkIn, language)}
                            {r.checkOut ? ` ${language === 'ar' ? '←' : '→'} ${formatDate(r.checkOut, language)}` : ''} ·{' '}
                            <span className="num">{r.guests}</span> {tx('personne(s)', 'guest(s)', 'ضيف / ضيوف')}
                            {r.amountMad > 0 && (
                              <>
                                {' · '}
                                <strong className="num">{formatMoney(r.amountMad, cur, language)}</strong>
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
                          {r.status === 'confirmed' && (
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => setSummaryRes(r)}
                            >
                              <FileText size={13} />
                              <span>{tx('Confirmation', 'Summary', 'التأكيد')}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => {
                              setMsgTopic('reservation');
                              setMsgInput(
                                tx(
                                  `Bonjour MarrakechHost Concierge, concernant ma demande pour « ${r.propertyName} » (${r.checkIn}) : `,
                                  `Hi MarrakechHost Concierge, regarding my request for "${r.propertyName}" (${r.checkIn}): `,
                                  `مرحبًا كونسيرج مراكش هوست، بخصوص طلبي للعقار «${r.propertyName}» (${r.checkIn}): `
                                )
                              );
                              setTab('messages');
                            }}
                          >
                            <MessageCircle size={13} />
                            <span>{tx('Écrire', 'Message', 'مراسلة')}</span>
                          </button>
                          {r.status !== 'cancelled' && (
                            <button
                              type="button"
                              className="btn btn-danger-soft btn-sm"
                              onClick={() => void handleCancelReservation(r.id)}
                            >
                              {tx('Annuler', 'Cancel', 'إلغاء')}
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section>
                <div className="toolbar">
                  <h2 className="card-title" style={{ fontSize: 17 }}>
                    {tx(
                      'Biens disponibles à réserver',
                      'Featured Properties to Reserve',
                      'العقارات المتاحة للحجز'
                    )}
                  </h2>
                  <div className="segmented">
                    <button type="button" className={cityFilter === 'all' ? 'active' : ''} onClick={() => setCityFilter('all')}>
                      {tx('Toutes', 'All', 'الكل')}
                    </button>
                    {cities.map((c) => (
                      <button key={c} type="button" className={cityFilter === c ? 'active' : ''} onClick={() => setCityFilter(c)}>
                        {c}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="property-grid">
                  {filteredListings.map((prop) => (
                    <article
                      key={prop.id}
                      className="property-card"
                      onClick={() => {
                        setBookingProp(prop);
                        setBookType(prop.available ? 'lease_request' : 'viewing');
                      }}
                    >
                      <div className="property-media">
                        <img src={prop.imageUrl} alt={prop.name} loading="lazy" />
                        <div className="property-media-badges">
                          <span className="glass-pill">{prop.city}</span>
                          <span
                            className={`badge ${prop.available ? 'badge-success' : 'badge-info'}`}
                            style={{ background: 'var(--bg-surface)' }}
                          >
                            {prop.available
                              ? tx('Disponible', 'Available now', 'متاح الآن')
                              : tx('Sur demande', 'On request', 'حسب الطلب')}
                          </span>
                        </div>
                      </div>

                      <div className="property-body">
                        <div>
                          <h3 className="property-title">{prop.name}</h3>
                          <div className="property-loc">
                            <MapPin size={12.5} />
                            <span>
                              {prop.neighborhood} · <span className="num">{prop.surfaceSqm}</span> {tx('m²', 'm²', 'م²')}
                            </span>
                          </div>
                        </div>

                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                          {prop.amenities.slice(0, 3).map((a) => (
                            <span key={a} className="badge badge-neutral">{a}</span>
                          ))}
                        </div>

                        <div className="property-footer" style={{ paddingTop: 8, borderTop: '1px solid var(--border-subtle)' }}>
                          <div>
                            <strong className="num" style={{ fontSize: 15, color: 'var(--text-primary)' }}>
                              {formatMoney(prop.baseRentMad + prop.syndicMad, cur, language)}
                            </strong>
                            <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                              {' '}/ {tx('mois CC', 'mo incl.', 'شهريًا شاملًا')}
                            </span>
                          </div>
                          <span style={{ color: 'var(--accent)', fontWeight: 700 }}>
                            {tx('Réserver →', 'Reserve →', 'احجز ←')}
                          </span>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            </div>
          )}

          {/* ============ TAB 3: CONTRACT & CONFIRMATIONS ============ */}
          {tab === 'contract' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              <div className="page-header" style={{ marginBottom: 0 }}>
                <div>
                  <h1>
                    {tx(
                      'Mes contrats & confirmations',
                      'My Contracts & Confirmations',
                      'عقودي وتأكيداتي'
                    )}
                  </h1>
                  <p>
                    {tx(
                      'Téléchargez les contrats envoyés par MarrakechHost Concierge, déposez votre CIN/Passeport et signez en ligne.',
                      'Download contracts sent by MarrakechHost Concierge, upload your CIN/Passport, and e-sign securely.',
                      'حمّل العقود المرسلة من كونسيرج مراكش هوست، وارفع بطاقتك الوطنية أو جواز سفرك، ووقّع إلكترونيًا بأمان.'
                    )}
                  </p>
                </div>
              </div>

              <ClientContractsTab
                language={language}
                currency={currency}
                contracts={contracts}
                platform={host}
                onUpdated={(updated) =>
                  setContracts((prev) => prev.map((c) => (c.id === updated.id ? updated : c)))
                }
                onNotify={notify}
              />

              {confirmedReservations.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  {confirmedReservations.map((r) => (
                    <div key={r.id} className="card card-pad" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
                      <div>
                        <span className="badge badge-success" style={{ marginBottom: 6 }}>
                          <CheckCircle2 size={12} />
                          <span>
                            {tx('Validé par le propriétaire', 'Confirmed by host', 'معتمد من المضيف')}
                          </span>
                        </span>
                        <h2 style={{ margin: '2px 0', fontSize: 20 }}>{r.propertyName}</h2>
                        <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                          {formatDate(r.checkIn, language)}
                          {r.checkOut ? ` ${language === 'ar' ? '←' : '→'} ${formatDate(r.checkOut, language)}` : ''} ·{' '}
                          <span className="num">{r.guests}</span> {tx('personne(s)', 'guest(s)', 'ضيف / ضيوف')}
                          {r.amountMad > 0 && (
                            <>
                              {' · '}
                              <span className="num">{formatMoney(r.amountMad, cur, language)}</span>
                            </>
                          )}
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button type="button" className="btn btn-primary" onClick={() => setSummaryRes(r)}>
                          <Printer size={15} />
                          <span>{tx('Voir / Imprimer', 'View / Print', 'عرض / طباعة')}</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          )}

          {/* ============ TAB 4: REPAIRS & SUPPORT TRACKER ============ */}
          {tab === 'repairs' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              <div className="page-header" style={{ marginBottom: 0 }}>
                <div>
                  <h1>
                    {tx(
                      'Assistance & interventions',
                      'Repairs & Support Tracker',
                      'الصيانة وتتبع الدعم'
                    )}
                  </h1>
                  <p>
                    {tx(
                      'Signalez un incident en 3 étapes et suivez sa résolution en temps réel.',
                      'Submit a repair request in 3 quick steps and track progress live.',
                      'أبلغ عن أي عطل في 3 خطوات بسيطة وتابع حالة المعالجة لحظة بلحظة.'
                    )}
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
                  <span>{tx('Nouvelle demande', 'Report an issue', 'طلب صيانة جديد')}</span>
                </button>
              </div>

              {tickets.length === 0 ? (
                <div className="card card-pad" style={{ textAlign: 'center', padding: 44, color: 'var(--text-muted)' }}>
                  <Wrench size={28} style={{ marginBottom: 8, opacity: 0.55 }} />
                  <div>
                    {tx(
                      'Tout est parfait — aucune demande d’intervention ouverte.',
                      'All good — you have no open repair requests.',
                      'كل شيء على ما يرام — لا توجد لديك طلبات صيانة مفتوحة.'
                    )}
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
                              <span className="badge badge-neutral">{priorityLabel(tkt.priority)}</span>
                              <span className="badge badge-neutral">{categoryLabel(tkt.category)}</span>
                            </div>
                            <h3 style={{ margin: 0, fontSize: 16 }}>{tkt.title}</h3>
                            <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
                              {tkt.propertyName} · {formatDate(tkt.createdAt, language)}
                            </div>
                            {tkt.description && (
                              <p style={{ margin: '8px 0 0', fontSize: 13, color: 'var(--text-secondary)' }}>
                                {tkt.description}
                              </p>
                            )}
                          </div>
                          <span className="badge badge-neutral">
                            {tkt.allowEntry
                              ? tx('Accès autorisé', 'Entry OK', 'الدخول مسموح')
                              : tx('Sur RDV uniquement', 'Only when home', 'بحضوري فقط')}
                          </span>
                        </div>

                        <div className="client-stepper">
                          {TICKET_STEPS.map((st, idx) => (
                            <div
                              key={st}
                              className={`client-step-node ${idx <= stepIdx ? 'done' : ''} ${idx === stepIdx ? 'current' : ''}`}
                            >
                              <div className="client-step-dot num">{idx < stepIdx ? '✓' : idx + 1}</div>
                              <span>{statusLabel(st)}</span>
                            </div>
                          ))}
                        </div>

                        {tkt.adminNote && (
                          <div className="admin-banner ok">
                            <ShieldCheck size={14} />
                            <span>
                              <strong>
                                {tx(
                                  'Note de MarrakechHost Concierge :',
                                  'Host update:',
                                  'تحديث من كونسيرج مراكش هوست:'
                                )}
                              </strong>{' '}
                              {tkt.adminNote}
                            </span>
                          </div>
                        )}

                        {tkt.status === 'resolved' && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10, paddingTop: 6, borderTop: '1px solid var(--border-subtle)' }}>
                            <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-secondary)' }}>
                              {tx('Votre note :', 'Rate this repair:', 'قيّم هذه الخدمة:')}
                            </span>
                            <div style={{ display: 'flex', gap: 4 }}>
                              {[1, 2, 3, 4, 5].map((n) => (
                                <button
                                  key={n}
                                  type="button"
                                  aria-label={tx(`${n} étoile(s)`, `${n} star(s)`, `${n} نجوم`)}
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
                    <div className="landlord-avatar" style={{ width: 38, height: 38 }}>FO</div>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 14.5 }}>{host.name}</div>
                      <div style={{ fontSize: 12, color: 'var(--success)' }}>
                        ●{' '}
                        {tx(
                          'Propriétaire vérifié · Répond vite',
                          'Verified Host · Replies < 15 min',
                          'مضيف موثَّق · يرد خلال أقل من 15 دقيقة'
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="chat-messages">
                  {messages.length === 0 ? (
                    <div className="chat-bubble assistant">
                      {tx(
                        `Bonjour ${firstName} ! Écrivez-moi directement ici pour toute question sur votre réservation, votre contrat, un paiement ou une arrivée.`,
                        `Hi ${firstName}! Message me directly here about your reservation, contract, payment, or check-in anytime.`,
                        `مرحبًا ${firstName}! راسلنا مباشرة هنا لأي استفسار حول حجزك أو عقدك أو الدفع أو ترتيبات الوصول.`
                      )}
                    </div>
                  ) : (
                    messages.map((m) => (
                      <div
                        key={m.id}
                        className={`chat-bubble ${m.senderRole === 'client' ? 'user' : 'assistant'}`}
                      >
                        <div style={{ fontSize: 11, opacity: 0.75, marginBottom: 3 }}>
                          {m.senderName} ·{' '}
                          <span dir="ltr">
                            {new Date(m.createdAt).toLocaleString(
                              language === 'ar'
                                ? 'ar-MA-u-nu-latn'
                                : language === 'fr'
                                  ? 'fr-FR'
                                  : 'en-US'
                            )}
                          </span>
                        </div>
                        <div>{m.body}</div>
                      </div>
                    ))
                  )}
                  <div ref={chatBottomRef} />
                </div>

                <div className="chat-suggestions">
                  {(language === 'ar'
                    ? [
                        'ما هي حالة حجزي؟',
                        'هل يمكنكم إرسال عقد الإقامة؟',
                        'أرغب في تحديد موعد لزيارة',
                        'كيف يتم تسجيل الدخول واستلام المفاتيح؟',
                      ]
                    : language === 'fr'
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
                    placeholder={tx(
                      `Écrire un message à ${host.name}...`,
                      `Write a message to ${host.name}...`,
                      `اكتب رسالة إلى ${host.name}...`
                    )}
                    value={msgInput}
                    onChange={(e) => setMsgInput(e.target.value)}
                  />
                  <button type="submit" className="btn btn-primary" disabled={!msgInput.trim()}>
                    <Send size={15} className="rtl-flip" />
                    <span>{tx('Envoyer', 'Send', 'إرسال')}</span>
                  </button>
                </form>
              </section>

              <aside className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div className="landlord-avatar" style={{ width: 52, height: 52, fontSize: 17 }}>FO</div>
                  <div>
                    <h2 style={{ margin: 0, fontSize: 17 }}>{host.name}</h2>
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>{host.company}</div>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12.5, color: 'var(--success)', fontWeight: 600 }}>
                  <Clock size={14} />
                  <span>
                    {tx(
                      'Temps de réponse moyen : < 15 min',
                      'Typical reply time: < 15 min',
                      'متوسط وقت الرد: أقل من 15 دقيقة'
                    )}
                  </span>
                </div>

                <button
                  type="button"
                  className="btn btn-whatsapp btn-lg"
                  style={{ width: '100%' }}
                  onClick={() => openWhatsAppHost()}
                >
                  <MessageCircle size={17} />
                  <span>{tx('Ouvrir WhatsApp', 'Chat on WhatsApp', 'المحادثة عبر واتساب')}</span>
                  <ExternalLink size={14} />
                </button>

                <a href={`tel:${host.phone.replace(/\s+/g, '')}`} className="btn btn-secondary btn-lg" style={{ width: '100%' }}>
                  <Phone size={16} />
                  <span dir="ltr">{host.phone}</span>
                </a>

                <a href={`mailto:${host.email}`} className="btn btn-secondary btn-lg" style={{ width: '100%' }}>
                  <Mail size={16} />
                  <span dir="ltr">{host.email}</span>
                </a>

                <div style={{ paddingTop: 12, borderTop: '1px solid var(--border-subtle)', fontSize: 12.5, color: 'var(--text-muted)', lineHeight: 1.5 }}>
                  {host.address}
                </div>
              </aside>
            </div>
          )}

          {/* ============ TAB 6: CLIENT PROFILE ============ */}
          {tab === 'profile' && (
            <div className="admin-two-col">
              <form className="card card-pad" onSubmit={(e) => void handleSaveProfile(e)}>
                <h2 className="card-title" style={{ marginBottom: 14 }}>
                  {tx('Informations personnelles', 'Personal Information', 'المعلومات الشخصية')}
                </h2>
                <div className="form-grid">
                  <div className="form-field full">
                    <label>{tx('Nom complet', 'Full name', 'الاسم الكامل')}</label>
                    <input className="input" value={profName} onChange={(e) => setProfName(e.target.value)} required />
                  </div>
                  <div className="form-field full">
                    <label>{tx('Email', 'Email', 'البريد الإلكتروني')}</label>
                    <input className="input" dir="ltr" value={authUser.email} disabled />
                  </div>
                  <div className="form-field">
                    <label>{tx('Indicatif', 'Country code', 'رمز الدولة')}</label>
                    <input className="input mono" dir="ltr" value={profCode} onChange={(e) => setProfCode(e.target.value)} />
                  </div>
                  <div className="form-field">
                    <label>{tx('Téléphone / WhatsApp', 'Phone / WhatsApp', 'الهاتف / واتساب')}</label>
                    <input className="input" type="tel" dir="ltr" value={profPhone} onChange={(e) => setProfPhone(e.target.value)} />
                  </div>
                  <div className="form-field full">
                    <button type="submit" className="btn btn-primary">
                      {tx('Enregistrer', 'Save changes', 'حفظ التغييرات')}
                    </button>
                  </div>
                </div>
              </form>

              <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <h2 className="card-title">{tx('Sécurité du compte', 'Account Security', 'أمان الحساب')}</h2>
                <div className="client-essential-row">
                  <span className="client-essential-icon"><ShieldCheck size={16} /></span>
                  <div>
                    <strong>{tx('Méthode de connexion', 'Sign-in provider', 'طريقة تسجيل الدخول')}</strong>
                    <small>
                      {authUser.authProvider === 'google'
                        ? 'Google'
                        : tx('Mot de passe', 'Password', 'البريد الإلكتروني وكلمة المرور')}
                    </small>
                  </div>
                </div>
                <div className="client-essential-row">
                  <span className="client-essential-icon"><User size={16} /></span>
                  <div>
                    <strong>{tx('Type de compte', 'Account type', 'نوع الحساب')}</strong>
                    <small>
                      {tx(
                        'Client MarrakechHost',
                        'MarrakechHost Client Account',
                        'حساب ضيف في مراكش هوست'
                      )}
                    </small>
                  </div>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        className="mobile-bottom-nav"
        aria-label={tx('Navigation mobile client', 'Mobile client navigation', 'قائمة الجوال للضيف')}
      >
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`mobile-nav-btn ${tab === item.id ? 'active' : ''}`}
            onClick={() => setTab(item.id)}
          >
            {item.icon}
            <span>{item.shortLabel}</span>
          </button>
        ))}
      </nav>

      {/* Booking Modal */}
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
              <button
                type="button"
                className="icon-btn"
                onClick={() => setBookingProp(null)}
                aria-label={tx('Fermer', 'Close', 'إغلاق')}
              >
                <X size={16} />
              </button>
            </div>
            <form onSubmit={(e) => void handleCreateReservation(e)}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="form-field full">
                    <label>{tx('Type de demande', 'Request type', 'نوع الطلب')}</label>
                    <div className="segmented" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)' }}>
                      <button type="button" className={bookType === 'viewing' ? 'active' : ''} onClick={() => setBookType('viewing')}>
                        {tx('Visite', 'Viewing', 'زيارة')}
                      </button>
                      <button type="button" className={bookType === 'lease_request' ? 'active' : ''} onClick={() => setBookType('lease_request')}>
                        {tx('Bail long', 'Lease', 'عقد طويل')}
                      </button>
                      <button type="button" className={bookType === 'short_stay' ? 'active' : ''} onClick={() => setBookType('short_stay')}>
                        {tx('Séjour court', 'Short stay', 'إقامة قصيرة')}
                      </button>
                    </div>
                  </div>
                  <div className="form-field">
                    <label>{tx('Date d’arrivée / visite', 'Move-in / Check-in', 'تاريخ الوصول / الزيارة')}</label>
                    <input type="date" className="input" required value={bookCheckIn} onChange={(e) => setBookCheckIn(e.target.value)} />
                  </div>
                  {bookType === 'short_stay' && (
                    <div className="form-field">
                      <label>{tx('Date de départ', 'Check-out', 'تاريخ المغادرة')}</label>
                      <input type="date" className="input" required value={bookCheckOut} onChange={(e) => setBookCheckOut(e.target.value)} />
                    </div>
                  )}
                  <div className="form-field">
                    <label>{tx('Occupants', 'Guests / Occupants', 'عدد الضيوف')}</label>
                    <input type="number" min={1} max={12} className="input" value={bookGuests} onChange={(e) => setBookGuests(Number(e.target.value))} />
                  </div>
                  <div className="form-field full">
                    <label>{tx('Message pour MarrakechHost Concierge', 'Note to host', 'ملاحظة للمضيف')}</label>
                    <textarea
                      className="textarea"
                      placeholder={tx(
                        'Ex : Visite samedi matin...',
                        'e.g. Saturday morning visit...',
                        'مثال: زيارة صباح يوم السبت...'
                      )}
                      value={bookNotes}
                      onChange={(e) => setBookNotes(e.target.value)}
                    />
                  </div>
                  <div className="form-field full">
                    <div className="client-price-summary">
                      <span>{tx('Estimation transparente', 'Transparent total estimate', 'التقدير الإجمالي التقريبي')}</span>
                      <strong className="num">
                        {estimateBookingAmount(bookingProp) === 0
                          ? tx('Gratuit (Visite)', 'Free (Viewing)', 'مجانية (زيارة)')
                          : formatMoney(estimateBookingAmount(bookingProp), cur, language)}
                      </strong>
                    </div>
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setBookingProp(null)}>
                  {tx('Annuler', 'Cancel', 'إلغاء')}
                </button>
                <button type="submit" className="btn btn-primary" disabled={submitting}>
                  {submitting && <Loader2 size={14} className="spin" />}
                  <span>
                    {submitting
                      ? tx('Envoi...', 'Sending...', 'جارٍ الإرسال...')
                      : tx('Envoyer la demande', 'Send Request', 'إرسال الطلب')}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 3-Step Visual Repair Wizard */}
      {repairOpen && (
        <div className="modal-backdrop" onClick={() => setRepairOpen(false)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>
                {tx('Signaler un problème', 'Report a Repair', 'الإبلاغ عن مشكلة')} (
                <span className="num">{repairStep}/3</span>)
              </h2>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setRepairOpen(false)}
                aria-label={tx('Fermer', 'Close', 'إغلاق')}
              >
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
                      <strong>{tx(c.fr, c.en, c.ar)}</strong>
                    </button>
                  ))}
                </div>
              )}
              {repairStep === 2 && (
                <div className="form-grid">
                  <div className="form-field full">
                    <label>{tx('Logement concerné', 'Property', 'العقار المعني')}</label>
                    <input
                      className="input"
                      placeholder={activeReservation?.propertyName || 'MarrakechHost Residence'}
                      value={repairProp}
                      onChange={(e) => setRepairProp(e.target.value)}
                    />
                  </div>
                  <div className="form-field full">
                    <label>{tx('Résumé du problème', 'Issue summary', 'ملخص المشكلة')}</label>
                    <input
                      className="input"
                      placeholder={tx(
                        'Ex : Fuite sous le lavabo',
                        'e.g. Kitchen sink leak',
                        'مثال: تسرب مياه تحت حوض المطبخ'
                      )}
                      value={repairTitle}
                      onChange={(e) => setRepairTitle(e.target.value)}
                    />
                  </div>
                  <div className="form-field">
                    <label>{tx('Urgence', 'Priority', 'الأولوية')}</label>
                    <select className="select" value={repairPriority} onChange={(e) => setRepairPriority(e.target.value as ClientTicket['priority'])}>
                      <option value="low">{priorityLabel('low')}</option>
                      <option value="medium">{priorityLabel('medium')}</option>
                      <option value="high">{priorityLabel('high')}</option>
                      <option value="urgent">{priorityLabel('urgent')}</option>
                    </select>
                  </div>
                  <div className="form-field full">
                    <label>{tx('Détails supplémentaires', 'Additional details', 'تفاصيل إضافية')}</label>
                    <textarea className="textarea" value={repairDesc} onChange={(e) => setRepairDesc(e.target.value)} />
                  </div>
                </div>
              )}
              {repairStep === 3 && (
                <label className="client-essential-row" style={{ cursor: 'pointer' }}>
                  <input type="checkbox" checked={repairAllowEntry} onChange={(e) => setRepairAllowEntry(e.target.checked)} />
                  <div>
                    <strong>
                      {tx(
                        'Autoriser le technicien à entrer si je suis absent(e)',
                        'Permission for technician to enter if I am not home',
                        'السماح للفني بالدخول في حال غيابي عن المسكن'
                      )}
                    </strong>
                    <small>
                      {tx(
                        'Nous vous prévenons toujours avant toute intervention.',
                        'We always confirm scheduling beforehand.',
                        'نُنسّق معك دائمًا قبل أي موعد تدخل.'
                      )}
                    </small>
                  </div>
                </label>
              )}
            </div>
            <div className="modal-footer">
              {repairStep > 1 && (
                <button type="button" className="btn btn-secondary" onClick={() => setRepairStep((s) => (s === 3 ? 2 : 1))}>
                  {tx('Retour', 'Back', 'رجوع')}
                </button>
              )}
              {repairStep < 3 ? (
                <button type="button" className="btn btn-primary" onClick={() => setRepairStep((s) => (s === 1 ? 2 : 3))}>
                  {tx('Continuer', 'Next', 'التالي')}
                </button>
              ) : (
                <button type="button" className="btn btn-primary" disabled={submitting} onClick={() => void handleCreateTicket()}>
                  {submitting && <Loader2 size={14} className="spin" />}
                  <span>
                    {submitting
                      ? tx('Envoi...', 'Submitting...', 'جارٍ الإرسال...')
                      : tx('Envoyer la demande', 'Submit Repair', 'إرسال الطلب')}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Printable Confirmed Reservation Summary */}
      {summaryRes && (
        <div className="modal-backdrop" onClick={() => setSummaryRes(null)}>
          <div className="modal-dialog wide" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>
                {tx(
                  'Confirmation de réservation',
                  'Reservation Confirmation',
                  'تأكيد الحجز'
                )}
              </h2>
              <div style={{ display: 'flex', gap: 8 }}>
                <PdfExportButton
                  targetSelector=".receipt-sheet.printable-document"
                  filename={`Reservation-${summaryRes.id.slice(0, 8).toUpperCase()}`}
                  title={tx(
                    'Confirmation de réservation',
                    'Reservation Confirmation',
                    'تأكيد الحجز'
                  )}
                  label={tx('Imprimer / PDF', 'Print / PDF', 'طباعة / PDF')}
                  iconSize={14}
                />
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setSummaryRes(null)}
                  aria-label={tx('Fermer', 'Close', 'إغلاق')}
                >
                  <X size={16} />
                </button>
              </div>
            </div>
            <div className="modal-body">
              <div className="receipt-sheet printable-document" dir={getLangDir(language)}>
                <div className="receipt-top">
                  <div>
                    <div style={{ fontSize: 19, fontWeight: 800 }}>
                      {tx(
                        'CONFIRMATION MARRAKECHHOST',
                        'MARRAKECHHOST RESERVATION CONFIRMATION',
                        'تأكيد حجز مراكش هوست'
                      )}
                    </div>
                    <div style={{ fontSize: 12.5, color: '#475569' }}>{summaryRes.propertyName}</div>
                  </div>
                  <div className="mono" dir="ltr" style={{ fontSize: 11.5, color: '#475569' }}>
                    REF-{summaryRes.id.slice(0, 8).toUpperCase()}
                  </div>
                </div>
                <div className="receipt-grid">
                  <div className="receipt-box">
                    <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', marginBottom: 4 }}>
                      {tx('CLIENT', 'CLIENT', 'الضيف')}
                    </div>
                    <strong>{authUser.fullName}</strong>
                    <div dir="ltr" style={{ textAlign: 'start' }}>{authUser.email}</div>
                    <div dir="ltr" style={{ textAlign: 'start' }}>{authUser.phone}</div>
                  </div>
                  <div className="receipt-box">
                    <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', marginBottom: 4 }}>
                      {tx('HÔTE', 'HOST', 'المضيف')}
                    </div>
                    <strong>{host.name}</strong>
                    <div>{host.company}</div>
                    <div dir="ltr" style={{ textAlign: 'start' }}>{host.phone}</div>
                  </div>
                </div>
                <table className="receipt-table">
                  <tbody>
                    <tr>
                      <td>{tx('Type', 'Type', 'النوع')}</td>
                      <td style={{ textAlign: 'end', fontWeight: 600 }}>
                        {reservationTypeLabel(summaryRes.reservationType)}
                      </td>
                    </tr>
                    <tr>
                      <td>{tx('Dates', 'Dates', 'التواريخ')}</td>
                      <td style={{ textAlign: 'end' }}>
                        {formatDate(summaryRes.checkIn, language)}
                        {summaryRes.checkOut
                          ? ` ${language === 'ar' ? '←' : '→'} ${formatDate(summaryRes.checkOut, language)}`
                          : ''}
                      </td>
                    </tr>
                    <tr>
                      <td>{tx('Occupants', 'Guests', 'الضيوف')}</td>
                      <td className="num" style={{ textAlign: 'end' }}>{summaryRes.guests}</td>
                    </tr>
                    {summaryRes.amountMad > 0 && (
                      <tr className="total-row">
                        <td>{tx('Montant estimé', 'Total amount', 'المبلغ الإجمالي التقديري')}</td>
                        <td className="num" style={{ textAlign: 'end', color: '#ff385c' }}>
                          {formatMoney(summaryRes.amountMad, cur, language)}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
