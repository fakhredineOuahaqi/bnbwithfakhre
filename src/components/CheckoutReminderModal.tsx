import React, { useMemo, useState } from 'react';
import {
  Building2,
  CalendarDays,
  CheckCircle2,
  Clock,
  LogOut,
  MessageCircle,
  Phone,
  Repeat,
  Users,
  X,
} from 'lucide-react';
import type { ClientContract, Language } from '../types';
import { useApp } from '../context/AppContext';
import { formatDate } from '../utils/currency';
import { computeNightsCount } from '../utils/contractMath';
import { buildWhatsAppUrl } from '../utils/metrics';

interface CheckoutReminderModalProps {
  open: boolean;
  checkouts: ClientContract[];
  allContracts: ClientContract[];
  tomorrowIso: string;
  onClose: () => void;
  onViewReservations: () => void;
}

function buildCheckoutWhatsAppMessage(
  contract: ClientContract,
  lang: Language,
  tomorrowLabel: string
): string {
  const name = contract.userName?.trim() || (lang === 'fr' ? 'Bonjour' : 'Hello');
  const prop = contract.propertyName?.trim() || (lang === 'fr' ? 'le logement' : 'the apartment');
  if (lang === 'fr') {
    return (
      `Bonjour ${name}, nous espérons que vous passez un excellent séjour à ${prop} !\n\n` +
      `Petit rappel : le départ (check-out) est prévu demain (${tomorrowLabel}) à 12h00.\n` +
      `Merci de vérifier vos effets personnels, d'éteindre la climatisation/lumières et de laisser les clés comme convenu.\n\n` +
      `Bon retour et merci pour votre confiance — MarrakechHost`
    );
  }
  return (
    `Hello ${name}, we hope you're having a wonderful stay at ${prop}!\n\n` +
    `Quick reminder: check-out is tomorrow (${tomorrowLabel}) at 12:00 PM.\n` +
    `Please make sure to take all personal belongings, turn off AC/lights, and leave the keys as arranged.\n\n` +
    `Safe travels and thank you for staying with us — MarrakechHost`
  );
}

export const CheckoutReminderModal: React.FC<CheckoutReminderModalProps> = ({
  open,
  checkouts,
  allContracts,
  tomorrowIso,
  onClose,
  onViewReservations,
}) => {
  const { state } = useApp();
  const lang = state.language;
  const fr = lang === 'fr';
  const [msgLang, setMsgLang] = useState<Language>(lang);

  const sameDayTurnoverPropIds = useMemo(() => {
    const ids = new Set<string>();
    for (const c of allContracts) {
      if (
        c.propertyId &&
        c.startDate === tomorrowIso &&
        (c.status === 'signed' || c.status === 'sent' || c.status === 'viewed')
      ) {
        ids.add(c.propertyId);
      }
    }
    return ids;
  }, [allContracts, tomorrowIso]);

  if (!open || checkouts.length === 0) return null;

  const totalGuests = checkouts.reduce((sum, c) => sum + Math.max(1, c.guestsCount ?? 1), 0);
  const turnoverCount = checkouts.filter((c) => sameDayTurnoverPropIds.has(c.propertyId)).length;
  const tomorrowLabel = formatDate(tomorrowIso, lang);
  const waTomorrowLabel = formatDate(tomorrowIso, msgLang);

  return (
    <div
      className="modal-backdrop mh-due-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkout-reminder-modal-title"
      onClick={onClose}
    >
      <div className="mh-due-dialog" onClick={(e) => e.stopPropagation()}>
        {/* Obsidian-Sky Glowing Hero Header */}
        <div className="mh-due-hero checkout">
          <div className="mh-due-hero-glow" aria-hidden="true" />
          <button
            type="button"
            className="mh-due-close"
            onClick={onClose}
            aria-label={fr ? 'Fermer' : 'Close'}
          >
            <X size={16} />
          </button>

          <div className="mh-due-hero-row">
            <span className="mh-due-hero-icon" aria-hidden="true">
              <LogOut size={23} />
            </span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="mh-due-eyebrow">
                {fr ? 'CHECK-OUT DEMAIN · 12H00' : 'CHECK-OUT TOMORROW · 12:00 PM'}
              </div>
              <h2 id="checkout-reminder-modal-title" className="mh-due-title">
                {checkouts.length === 1
                  ? fr
                    ? '1 départ prévu demain'
                    : '1 guest checking out tomorrow'
                  : fr
                    ? `${checkouts.length} départs prévus demain`
                    : `${checkouts.length} guests checking out tomorrow`}
              </h2>
            </div>
          </div>

          <div className="mh-due-total-bar mh-co-summary-bar">
            <span className="mh-co-summary-item">
              <CalendarDays size={13} />
              <span>{tomorrowLabel}</span>
            </span>
            <span className="mh-co-summary-item">
              <Users size={13} />
              <span>
                {totalGuests} {fr ? (totalGuests > 1 ? 'voyageurs' : 'voyageur') : totalGuests > 1 ? 'guests' : 'guest'}
              </span>
            </span>
            {turnoverCount > 0 && (
              <span className="mh-co-turnover-hero">
                <Repeat size={11} />
                <span>
                  {turnoverCount} {fr ? (turnoverCount > 1 ? 'rotations' : 'rotation') : turnoverCount > 1 ? 'turnovers' : 'turnover'}
                </span>
              </span>
            )}
          </div>
        </div>

        {/* Body: List of Departing Guests */}
        <div className="mh-due-body">
          <div className="mh-co-lang-row">
            <span>{fr ? 'Langue du rappel WhatsApp' : 'WhatsApp reminder language'}</span>
            <div className="mh-co-lang-seg" role="group" aria-label={fr ? 'Langue WhatsApp' : 'WhatsApp language'}>
              <button
                type="button"
                className={msgLang === 'fr' ? 'active' : ''}
                onClick={() => setMsgLang('fr')}
              >
                FR
              </button>
              <button
                type="button"
                className={msgLang === 'en' ? 'active' : ''}
                onClick={() => setMsgLang('en')}
              >
                EN
              </button>
            </div>
          </div>

          <div className="mh-due-list">
            {checkouts.map((c) => {
              const nights = computeNightsCount(c.startDate, c.endDate);
              const isAirbnb = c.bookingSource === 'airbnb';
              const hasTurnover = sameDayTurnoverPropIds.has(c.propertyId);
              const guests = Math.max(1, c.guestsCount ?? 1);
              const kids = Math.max(0, Math.min(guests - 1, c.childrenCount ?? 0));
              const adults = guests - kids;
              const guestLabel =
                kids > 0
                  ? fr ? `${adults} ad. + ${kids} enf.` : `${adults} ad. + ${kids} ch.`
                  : `${guests} ${fr ? 'pers.' : guests > 1 ? 'guests' : 'guest'}`;
              const initials = (c.userName || 'MH')
                .split(/\s+/)
                .filter(Boolean)
                .map((w) => w[0])
                .join('')
                .slice(0, 2)
                .toUpperCase();
              const cleanPhone = (c.userPhone || '').trim();
              const waUrl = cleanPhone
                ? buildWhatsAppUrl(cleanPhone, buildCheckoutWhatsAppMessage(c, msgLang, waTomorrowLabel))
                : '';

              return (
                <div key={c.id} className={`mh-due-item mh-co-item ${hasTurnover ? 'turnover' : ''}`}>
                  <div className="mh-due-item-top">
                    <span className={`mh-ct-avatar ${isAirbnb ? 'airbnb' : 'direct'}`} aria-hidden="true">
                      {initials}
                    </span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="mh-co-guest-line">
                        <strong className="mh-due-item-name">{c.userName || (fr ? 'Voyageur' : 'Guest')}</strong>
                        <span className={`mh-source-badge ${isAirbnb ? 'airbnb' : 'direct'}`}>
                          {isAirbnb ? 'Airbnb' : 'Direct'}
                        </span>
                      </div>
                      <div className="mh-due-item-meta">
                        <span className="mh-co-prop">
                          <Building2 size={11} />
                          <span>{c.propertyName || '—'}</span>
                        </span>
                      </div>
                    </div>
                    <span className="mh-co-time-badge">
                      <Clock size={11} />
                      <span>12:00</span>
                    </span>
                  </div>

                  <div className="mh-co-chips">
                    <span className="mh-res-date-chip">
                      {formatDate(c.startDate, lang)} → {formatDate(c.endDate, lang)}
                      {nights > 0 ? ` · ${nights}n` : ''}
                    </span>
                    <span className="mh-res-date-chip">
                      <Users size={11} />
                      <span>{guestLabel}</span>
                    </span>
                    {hasTurnover && (
                      <span className="mh-co-turnover-badge">
                        <Repeat size={10} />
                        <span>{fr ? 'Arrivée même jour' : 'Same-day check-in'}</span>
                      </span>
                    )}
                  </div>

                  {(waUrl || cleanPhone) && (
                    <div className="mh-co-actions">
                      {waUrl && (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-sm mh-co-wa-btn"
                        >
                          <MessageCircle size={13} />
                          <span>{fr ? 'Envoyer rappel WhatsApp' : 'Send WhatsApp reminder'}</span>
                        </a>
                      )}
                      {cleanPhone && (
                        <a
                          href={`tel:${cleanPhone.replace(/\s+/g, '')}`}
                          className="btn btn-secondary btn-sm mh-co-call-btn"
                        >
                          <Phone size={13} />
                          <span>{cleanPhone}</span>
                        </a>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div className="mh-due-foot">
          <button type="button" className="btn btn-secondary btn-sm" onClick={onViewReservations}>
            <Building2 size={13} />
            <span>{fr ? 'Voir réservations' : 'View reservations'}</span>
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={onClose}>
            <CheckCircle2 size={14} />
            <span>{fr ? 'Compris' : 'Got it'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
