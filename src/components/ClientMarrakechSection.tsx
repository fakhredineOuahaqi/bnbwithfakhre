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
import { resolvePropertyImage } from '../utils/propertyAssets';
import { useConfirm } from '../context/confirmContext';
import { MarrakechMapShowcase } from './MarrakechMapShowcase';

interface ClientExperiencesTabProps {
  language: Language;
  currency: Currency;
  experiences: MarrakechExperience[];
  bookings: ExperienceBooking[];
  onBooked: (booking: ExperienceBooking) => void;
  onCancelled: (booking: ExperienceBooking) => void;
  onNotify: (kind: 'ok' | 'err', text: string) => void;
}

const CATS: { id: 'all' | ExperienceCategory; fr: string; en: string; icon: React.ReactNode }[] = [
  { id: 'all', fr: 'Tout', en: 'All', icon: <Compass size={13} /> },
  { id: 'desert', fr: 'Désert', en: 'Desert', icon: <Flame size={13} /> },
  { id: 'air', fr: 'Montgolfière', en: 'Balloon', icon: <Wind size={13} /> },
  { id: 'medina', fr: 'Médina', en: 'Medina', icon: <MapPin size={13} /> },
  { id: 'atlas', fr: 'Atlas', en: 'Atlas', icon: <Mountain size={13} /> },
  { id: 'wellness', fr: 'Hammam', en: 'Hammam', icon: <Sparkles size={13} /> },
  { id: 'event', fr: 'Events', en: 'Events', icon: <Music size={13} /> },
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
  const fr = language === 'fr';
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
        onNotify('err', data.message || (fr ? 'Réservation impossible.' : 'Could not book tour.'));
        return;
      }
      onBooked(data.booking as ExperienceBooking);
      setSelected(null);
      onNotify(
        'ok',
        fr
          ? 'Excursion demandée ! Confirmation rapide & vos pins VIP sont débloqués.'
          : 'Tour requested! You also unlocked VIP restaurant pins.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const cancelBooking = async (id: string) => {
    const ok = await confirm({
      tone: 'danger',
      badge: fr ? 'Annulation' : 'Cancel',
      title: fr ? 'Annuler cette réservation ?' : 'Cancel this tour booking?',
      description: fr
        ? 'Votre demande de réservation d’excursion sera annulée.'
        : 'Your tour booking request will be cancelled.',
      confirmLabel: fr ? 'Oui, annuler' : 'Yes, cancel',
      cancelLabel: fr ? 'Garder' : 'Keep',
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
      onNotify('ok', fr ? 'Réservation annulée.' : 'Booking cancelled.');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1>{fr ? 'Tours & Events · Marrakech' : 'Tours & Events · Marrakech'}</h1>
          <p>
            {fr
              ? 'Réservez vos excursions Agafay, montgolfière, médina et soirées rooftop — style GetYourGuide.'
              : 'Reserve Agafay desert dinners, hot air balloons, souk walks, and rooftop DJ nights.'}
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
            <span>{fr ? c.fr : c.en}</span>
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
                <img src={img} alt={fr ? exp.titleFr : exp.titleEn} loading="lazy" />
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
                    <span>{exp.rating.toFixed(1)}</span>
                    <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>
                      ({exp.reviewCount})
                    </span>
                  </span>
                  <span>
                    <Users size={12} style={{ verticalAlign: 'middle', marginRight: 3 }} />
                    max {exp.maxGuests}
                  </span>
                </div>
                <h3>{fr ? exp.titleFr : exp.titleEn}</h3>
                <p>{fr ? exp.summaryFr : exp.summaryEn}</p>
                <div className="mk-exp-footer">
                  <div className="mk-price">
                    <strong>{formatMoney(exp.priceMad, currency, language)}</strong>
                    <span>/ {fr ? 'pers.' : 'guest'}</span>
                  </div>
                  <button
                    type="button"
                    className="mk-book-mini"
                    onClick={(e) => {
                      e.stopPropagation();
                      openExp(exp);
                    }}
                  >
                    <span>{fr ? 'Réserver' : 'Book'}</span>
                    <ArrowRight size={13} />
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
            <h2 className="card-title">{fr ? 'Mes réservations Tours & Events' : 'My Tour & Event Bookings'}</h2>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{fr ? 'Expérience' : 'Experience'}</th>
                  <th>Date</th>
                  <th>{fr ? 'Participants' : 'Guests'}</th>
                  <th className="text-right">Total</th>
                  <th>Statut</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {bookings.map((b) => (
                  <tr key={b.id}>
                    <td style={{ fontWeight: 600 }}>{b.experienceTitle}</td>
                    <td>
                      {formatDate(b.bookingDate, language)} · {b.timeSlot}
                    </td>
                    <td>{b.guests}</td>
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
                        {b.status}
                      </span>
                    </td>
                    <td className="text-right">
                      {b.status !== 'cancelled' && (
                        <button
                          type="button"
                          className="btn btn-danger-soft btn-sm"
                          onClick={() => void cancelBooking(b.id)}
                        >
                          {fr ? 'Annuler' : 'Cancel'}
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
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => void submitBooking(e)}
          >
            <div className="mk-modal-hero">
              <img
                src={resolvePropertyImage(selected.imageUrl) || selected.imageUrl}
                alt={fr ? selected.titleFr : selected.titleEn}
              />
              <button
                type="button"
                className="auth-modal-close"
                style={{ top: 14, right: 14, background: 'rgba(20,17,15,0.72)', color: '#fff' }}
                onClick={() => setSelected(null)}
              >
                <X size={18} />
              </button>
            </div>
            <div className="mk-modal-body">
              <h2 style={{ margin: 0, fontSize: 21, fontWeight: 800 }}>
                {fr ? selected.titleFr : selected.titleEn}
              </h2>
              <p style={{ margin: 0, fontSize: 13.5, color: '#5c524c' }}>
                {fr ? selected.summaryFr : selected.summaryEn}
              </p>
              <div className="mk-highlights-grid">
                {(fr ? selected.highlightsFr : selected.highlightsEn).map((h) => (
                  <div key={h} className="mk-highlight-item">
                    <CheckCircle2 size={14} color="#047857" />
                    <span>{h}</span>
                  </div>
                ))}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
                <label className="form-group" style={{ margin: 0 }}>
                  <span className="label"><Calendar size={12} /> Date</span>
                  <input
                    type="date"
                    className="input"
                    required
                    value={bookDate}
                    onChange={(e) => setBookDate(e.target.value)}
                  />
                </label>
                <label className="form-group" style={{ margin: 0 }}>
                  <span className="label"><Clock size={12} /> {fr ? 'Horaire' : 'Time'}</span>
                  <select
                    className="select"
                    value={timeSlot}
                    onChange={(e) => setTimeSlot(e.target.value)}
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
                  <span className="label"><Users size={12} /> {fr ? 'Personnes' : 'Guests'}</span>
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
                <span className="label">{fr ? 'Point de ramassage / Notes' : 'Pickup address / Notes'}</span>
                <input
                  type="text"
                  className="input"
                  placeholder={fr ? 'Ex: Riad / Hôtel à Guéliz...' : 'e.g. Pickup at Guéliz apartment...'}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </label>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, paddingTop: 6, flexWrap: 'wrap' }}>
                <div className="mk-price">
                  <span>Total:</span>
                  <strong style={{ fontSize: 22 }}>
                    {formatMoney(selected.priceMad * guests, currency, language)}
                  </strong>
                </div>
                <button type="submit" className="btn-hero-primary" disabled={submitting}>
                  <span>{submitting ? '...' : fr ? 'Confirmer la demande' : 'Request Booking'}</span>
                  <ArrowRight size={15} />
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
  const fr = language === 'fr';
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1>{fr ? 'Restaurants & Pins Partagés · Marrakech' : 'Curated Dining & Map Pins · Marrakech'}</h1>
          <p>
            {hasActiveReservation
              ? fr
                ? 'Toutes vos adresses secrètes et liens Google Maps sont débloqués !'
                : 'Your reservation unlocked every secret Marrakech rooftop & Google Maps pin.'
              : fr
                ? 'Réservez un séjour ou une excursion pour débloquer automatiquement nos adresses VIP.'
                : 'Reserve any stay or tour to unlock hidden VIP restaurant locations.'}
          </p>
        </div>
        <span className={`badge ${hasActiveReservation ? 'badge-success' : 'badge-warning'}`}>
          {hasActiveReservation
            ? fr ? 'VIP Débloqué' : 'VIP Pins Unlocked'
            : fr ? 'Mode Aperçu' : 'Preview Mode'}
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
