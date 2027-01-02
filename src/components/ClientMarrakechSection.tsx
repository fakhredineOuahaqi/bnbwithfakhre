import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  Compass,
  Flame,
  MapPin,
  Mountain,
  Music,
  Sparkles,
  Star,
  Users,
  Wind,
  X,
} from 'lucide-react';
import type {
  Currency,
  ExperienceBooking,
  ExperienceCategory,
  Language,
  MarrakechExperience,
  MarrakechRestaurant,
} from '../types';
import { formatDate, formatMoney } from '../utils/currency';
import { getLangDir, tr } from '../utils/i18n';
import { resolvePropertyImage } from '../utils/propertyAssets';
import { useConfirm } from '../context/confirmContext';
import { MarrakechMapShowcase } from './MarrakechMapShowcase';

type LocalizedExperience = MarrakechExperience & {
  titleAr?: string;
  summaryAr?: string;
  highlightsAr?: string[];
};

interface ClientExperiencesTabProps {
  language: Language;
  currency: Currency;
  experiences: MarrakechExperience[];
  bookings: ExperienceBooking[];
  onBooked: (booking: ExperienceBooking) => void;
  onCancelled: (booking: ExperienceBooking) => void;
  onNotify: (kind: 'ok' | 'err', text: string) => void;
}

const CATS: { id: 'all' | ExperienceCategory; fr: string; en: string; ar: string; icon: React.ReactNode }[] = [
  { id: 'all', fr: 'Tout', en: 'All', ar: 'الكل', icon: <Compass size={13} /> },
  { id: 'desert', fr: 'Désert', en: 'Desert', ar: 'الصحراء', icon: <Flame size={13} /> },
  { id: 'air', fr: 'Montgolfière', en: 'Balloon', ar: 'المنطاد', icon: <Wind size={13} /> },
  { id: 'medina', fr: 'Médina', en: 'Medina', ar: 'المدينة القديمة', icon: <MapPin size={13} /> },
  { id: 'atlas', fr: 'Atlas', en: 'Atlas', ar: 'الأطلس', icon: <Mountain size={13} /> },
  { id: 'wellness', fr: 'Hammam', en: 'Hammam', ar: 'الحمّام', icon: <Sparkles size={13} /> },
  { id: 'event', fr: 'Events', en: 'Events', ar: 'الفعاليات', icon: <Music size={13} /> },
];

export const ClientExperiencesTab: React.FC<ClientExperiencesTabProps> = ({
  language,
  currency,
  experiences,
  bookings,
  onBooked,
  onCancelled,
  onNotify,
}) => {
  const tx = (f: string, e: string, a: string) => tr(language, f, e, a);
  const confirm = useConfirm();
  const [cat, setCat] = useState<'all' | ExperienceCategory>('all');
  const [selected, setSelected] = useState<MarrakechExperience | null>(null);
  const [bookDate, setBookDate] = useState('2027-01-10');
  const [timeSlot, setTimeSlot] = useState('');
  const [guests, setGuests] = useState(2);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const filtered = useMemo(
    () => (cat === 'all' ? experiences : experiences.filter((e) => e.category === cat)),
    [cat, experiences]
  );

  const expTitle = (exp: LocalizedExperience) =>
    tx(exp.titleFr, exp.titleEn, exp.titleAr || exp.titleFr || exp.titleEn);

  const expSummary = (exp: LocalizedExperience) =>
    tx(exp.summaryFr, exp.summaryEn, exp.summaryAr || exp.summaryFr || exp.summaryEn);

  const expHighlights = (exp: LocalizedExperience) =>
    language === 'ar'
      ? exp.highlightsAr?.length
        ? exp.highlightsAr
        : exp.highlightsFr
      : language === 'fr'
        ? exp.highlightsFr
        : exp.highlightsEn;

  const bookingStatusLabel = (status: string) => {
    switch (status) {
      case 'confirmed':
        return tx('Confirmée', 'Confirmed', 'مؤكد');
      case 'cancelled':
        return tx('Annulée', 'Cancelled', 'ملغى');
      case 'pending':
        return tx('En attente', 'Pending', 'قيد الانتظار');
      default:
        return status.replace('_', ' ');
    }
  };

  const openExp = (exp: MarrakechExperience) => {
    setSelected(exp);
    setTimeSlot(exp.availableTimes[0] ?? '16:00');
    setGuests(Math.min(2, exp.maxGuests));
    setNotes('');
  };

  const submitBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setSubmitting(true);
    try {
      const res = await fetch('/api/client/hub', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          kind: 'experience_booking',
          experienceId: selected.id,
          bookingDate: bookDate,
          timeSlot: timeSlot || selected.availableTimes[0] || '16:00',
          guests,
          notes,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.booking) {
        onNotify(
          'err',
          data.message || tx('Réservation impossible.', 'Could not book tour.', 'تعذّر إتمام حجز الجولة.')
        );
        return;
      }
      onBooked(data.booking as ExperienceBooking);
      setSelected(null);
      onNotify(
        'ok',
        tx(
          'Excursion demandée ! Confirmation rapide & vos pins VIP sont débloqués.',
          'Tour requested! You also unlocked VIP restaurant pins.',
          'تم إرسال طلب الرحلة! كما تم فتح مواقع المطاعم الحصرية (VIP).'
        )
      );
    } finally {
      setSubmitting(false);
    }
  };

  const cancelBooking = async (id: string) => {
    const ok = await confirm({
      tone: 'danger',
      badge: tx('Annulation', 'Cancel', 'إلغاء'),
      title: tx('Annuler cette réservation ?', 'Cancel this tour booking?', 'هل تريد إلغاء حجز هذه الجولة؟'),
      description: tx(
        'Votre demande de réservation d’excursion sera annulée.',
        'Your tour booking request will be cancelled.',
        'سيتم إلغاء طلب حجز هذه الرحلة.'
      ),
      confirmLabel: tx('Oui, annuler', 'Yes, cancel', 'نعم، إلغاء'),
      cancelLabel: tx('Garder', 'Keep', 'الاحتفاظ بالحجز'),
    });
    if (!ok) return;
    const res = await fetch('/api/client/hub', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ kind: 'cancel_experience_booking', id }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.booking) {
      onCancelled(data.booking as ExperienceBooking);
      onNotify('ok', tx('Réservation annulée.', 'Booking cancelled.', 'تم إلغاء الحجز.'));
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }} dir={getLangDir(language)}>
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1>
            {tx('Tours & Events · Marrakech', 'Tours & Events · Marrakech', 'الجولات والفعاليات · مراكش')}
          </h1>
          <p>
            {tx(
              'Réservez vos excursions Agafay, montgolfière, médina et soirées rooftop — style GetYourGuide.',
              'Reserve Agafay desert dinners, hot air balloons, souk walks, and rooftop DJ nights.',
              'احجز رحلات صحراء أكفاي والمنطاد وجولات المدينة القديمة وأمسيات الأسطح في مراكش.'
            )}
          </p>
        </div>
      </div>

      {/* Category Filter */}
      <div className="mk-filter-bar" style={{ marginBottom: 0 }}>
        {CATS.map((c) => (
          <button
            key={c.id}
            type="button"
            className={`mk-filter-pill ${cat === c.id ? 'active' : ''}`}
            onClick={() => setCat(c.id)}
          >
            {c.icon}
            <span>{tx(c.fr, c.en, c.ar)}</span>
          </button>
        ))}
      </div>

      {/* Catalog Grid */}
      <div className="mk-exp-grid">
        {filtered.map((exp) => {
          const img = resolvePropertyImage(exp.imageUrl) || exp.imageUrl;
          return (
            <article key={exp.id} className="mk-exp-card" onClick={() => openExp(exp)}>
              <div className="mk-exp-media">
                <img src={img} alt={expTitle(exp)} loading="lazy" />
                <div className="mk-exp-badges">
                  <span className="mk-glass-chip">
                    <Clock size={11} />
                    <span>{exp.durationLabel}</span>
                  </span>
                  <span className="mk-glass-chip light">
                    <MapPin size={11} color="#FF385C" />
                    <span>{exp.neighborhood}</span>
                  </span>
                </div>
              </div>
              <div className="mk-exp-body">
                <div className="mk-exp-meta">
                  <span className="mk-rating">
                    <Star size={13} fill="#FF385C" color="#FF385C" />
                    <span className="num">{exp.rating.toFixed(1)}</span>
                    <span className="num" style={{ color: 'var(--text-muted)', fontWeight: 600 }}>
                      ({exp.reviewCount})
                    </span>
                  </span>
                  <span>
                    <Users size={12} style={{ verticalAlign: 'middle', marginInlineEnd: 3 }} />
                    {tx('max', 'max', 'حتى')} <span className="num">{exp.maxGuests}</span>
                  </span>
                </div>
                <h3>{expTitle(exp)}</h3>
                <p>{expSummary(exp)}</p>
                <div className="mk-exp-footer">
                  <div className="mk-price">
                    <strong className="num">{formatMoney(exp.priceMad, currency, language)}</strong>
                    <span>/ {tx('pers.', 'guest', 'شخص')}</span>
                  </div>
                  <button
                    type="button"
                    className="mk-book-mini"
                    onClick={(e) => {
                      e.stopPropagation();
                      openExp(exp);
                    }}
                  >
                    <span>{tx('Réserver', 'Book', 'احجز')}</span>
                    <ArrowRight size={13} className="rtl-flip" />
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {/* Guest's Booked Tours */}
      {bookings.length > 0 && (
        <div className="card">
          <div className="card-pad" style={{ paddingBottom: 8 }}>
            <h2 className="card-title">
              {tx(
                'Mes réservations Tours & Events',
                'My Tour & Event Bookings',
                'حجوزات الجولات والفعاليات الخاصة بي'
              )}
            </h2>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{tx('Expérience', 'Experience', 'التجربة')}</th>
                  <th>{tx('Date', 'Date', 'التاريخ')}</th>
                  <th>{tx('Participants', 'Guests', 'المشاركون')}</th>
                  <th className="text-right">{tx('Total', 'Total', 'الإجمالي')}</th>
                  <th>{tx('Statut', 'Status', 'الحالة')}</th>
                  <th className="text-right">{tx('Action', 'Action', 'إجراء')}</th>
                </tr>
              </thead>
              <tbody>
                {bookings.map((b) => (
                  <tr key={b.id}>
                    <td style={{ fontWeight: 600 }}>{b.experienceTitle}</td>
                    <td>
                      {formatDate(b.bookingDate, language)} · <span dir="ltr">{b.timeSlot}</span>
                    </td>
                    <td className="num">{b.guests}</td>
                    <td className="text-right num">{formatMoney(b.totalMad, currency, language)}</td>
                    <td>
                      <span
                        className={`badge ${
                          b.status === 'confirmed'
                            ? 'badge-success'
                            : b.status === 'cancelled'
                              ? 'badge-danger'
                              : 'badge-warning'
                        }`}
                      >
                        {bookingStatusLabel(b.status)}
                      </span>
                    </td>
                    <td className="text-right">
                      {b.status !== 'cancelled' && (
                        <button
                          type="button"
                          className="btn btn-danger-soft btn-sm"
                          onClick={() => void cancelBooking(b.id)}
                        >
                          {tx('Annuler', 'Cancel', 'إلغاء')}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Booking Modal */}
      {selected && (
        <div className="auth-modal-backdrop" onClick={() => setSelected(null)}>
          <form
            className="mk-modal-card"
            dir={getLangDir(language)}
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => void submitBooking(e)}
          >
            <div className="mk-modal-hero">
              <img
                src={resolvePropertyImage(selected.imageUrl) || selected.imageUrl}
                alt={expTitle(selected)}
              />
              <button
                type="button"
                className="auth-modal-close"
                style={{ top: 14, insetInlineEnd: 14, background: 'rgba(20,17,15,0.72)', color: '#fff' }}
                onClick={() => setSelected(null)}
                aria-label={tx('Fermer', 'Close', 'إغلاق')}
              >
                <X size={18} />
              </button>
            </div>
            <div className="mk-modal-body">
              <h2 style={{ margin: 0, fontSize: 21, fontWeight: 800 }}>
                {expTitle(selected)}
              </h2>
              <p style={{ margin: 0, fontSize: 13.5, color: '#5c524c' }}>
                {expSummary(selected)}
              </p>
              <div className="mk-highlights-grid">
                {expHighlights(selected).map((h) => (
                  <div key={h} className="mk-highlight-item">
                    <CheckCircle2 size={14} color="#047857" />
                    <span>{h}</span>
                  </div>
                ))}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
                <label className="form-group" style={{ margin: 0 }}>
                  <span className="label">
                    <Calendar size={12} /> {tx('Date', 'Date', 'التاريخ')}
                  </span>
                  <input
                    type="date"
                    className="input"
                    required
                    value={bookDate}
                    onChange={(e) => setBookDate(e.target.value)}
                  />
                </label>
                <label className="form-group" style={{ margin: 0 }}>
                  <span className="label">
                    <Clock size={12} /> {tx('Horaire', 'Time', 'التوقيت')}
                  </span>
                  <select
                    className="select"
                    value={timeSlot}
                    onChange={(e) => setTimeSlot(e.target.value)}
                    dir="ltr"
                  >
                    {(selected.availableTimes.length ? selected.availableTimes : ['09:30', '16:30']).map(
                      (slot) => (
                        <option key={slot} value={slot}>
                          {slot}
                        </option>
                      )
                    )}
                  </select>
                </label>
                <label className="form-group" style={{ margin: 0 }}>
                  <span className="label">
                    <Users size={12} /> {tx('Personnes', 'Guests', 'الأشخاص')}
                  </span>
                  <input
                    type="number"
                    className="input"
                    min={1}
                    max={selected.maxGuests}
                    value={guests}
                    onChange={(e) => setGuests(Math.max(1, Math.min(selected.maxGuests, Number(e.target.value) || 1)))}
                  />
                </label>
              </div>
              <label className="form-group" style={{ margin: 0 }}>
                <span className="label">
                  {tx('Point de ramassage / Notes', 'Pickup address / Notes', 'نقطة الاستقبال / ملاحظات')}
                </span>
                <input
                  type="text"
                  className="input"
                  placeholder={tx(
                    'Ex: Riad / Hôtel à Guéliz...',
                    'e.g. Pickup at Guéliz apartment...',
                    'مثال: رياض أو فندق في جليز...'
                  )}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </label>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, paddingTop: 6, flexWrap: 'wrap' }}>
                <div className="mk-price">
                  <span>{tx('Total :', 'Total:', 'الإجمالي:')}</span>
                  <strong className="num" style={{ fontSize: 22 }}>
                    {formatMoney(selected.priceMad * guests, currency, language)}
                  </strong>
                </div>
                <button type="submit" className="btn-hero-primary" disabled={submitting}>
                  <span>
                    {submitting
                      ? '...'
                      : tx('Confirmer la demande', 'Request Booking', 'تأكيد طلب الحجز')}
                  </span>
                  <ArrowRight size={15} className="rtl-flip" />
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

interface ClientDiningTabProps {
  language: Language;
  restaurants: MarrakechRestaurant[];
  hasActiveReservation: boolean;
  hostPhone: string;
  onGoReserve: () => void;
}

export const ClientDiningTab: React.FC<ClientDiningTabProps> = ({
  language,
  restaurants,
  hasActiveReservation,
  hostPhone,
  onGoReserve,
}) => {
  const tx = (f: string, e: string, a: string) => tr(language, f, e, a);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }} dir={getLangDir(language)}>
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1>
            {tx(
              'Restaurants & Pins Partagés · Marrakech',
              'Curated Dining & Map Pins · Marrakech',
              'المطاعم والمواقع المختارة · مراكش'
            )}
          </h1>
          <p>
            {hasActiveReservation
              ? tx(
                  'Toutes vos adresses secrètes et liens Google Maps sont débloqués !',
                  'Your reservation unlocked every secret Marrakech rooftop & Google Maps pin.',
                  'تم فتح جميع العناوين السرية وروابط خرائط Google الخاصة بحجزك!'
                )
              : tx(
                  'Réservez un séjour ou une excursion pour débloquer automatiquement nos adresses VIP.',
                  'Reserve any stay or tour to unlock hidden VIP restaurant locations.',
                  'احجز إقامة أو جولة لفتح مواقع المطاعم الحصرية (VIP) تلقائيًا.'
                )}
          </p>
        </div>
        <span className={`badge ${hasActiveReservation ? 'badge-success' : 'badge-warning'}`}>
          {hasActiveReservation
            ? tx('VIP Débloqué', 'VIP Pins Unlocked', 'VIP مفتوح')
            : tx('Mode Aperçu', 'Preview Mode', 'وضع المعاينة')}
        </span>
      </div>

      <MarrakechMapShowcase
        restaurants={restaurants}
        language={language}
        embedded
        hostPhone={hostPhone}
        onUnlockClick={onGoReserve}
      />
    </div>
  );
};
