import React, { useMemo, useState } from 'react';
import {
  Building2,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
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

function getGuestFirstName(fullName?: string | null): string {
  const clean = (fullName || '').trim();
  if (!clean) return '';
  return clean.split(/\s+/)[0] || clean;
}

function buildCheckoutWhatsAppMessage(
  contract: ClientContract,
  lang: Language,
  tomorrowLabel: string
): string {
  const first = getGuestFirstName(contract.userName);
  const prop = contract.propertyName?.trim() || (lang === 'fr' ? 'le logement' : 'the apartment');
  if (lang === 'fr') {
    return (
      `Bonjour${first ? ` ${first}` : ''} 😊\n\n` +
      `Nous espérons que vous passez un excellent séjour à *${prop}* !\n\n` +
      `Petit rappel amical : le départ (check-out) est prévu *demain (${tomorrowLabel}) à 12h00 au plus tard*.\n\n` +
      `Pour organiser le passage de la femme de ménage dans les meilleures conditions, vers quelle heure pensez-vous quitter le logement ? Répondez simplement par un chiffre :\n\n` +
      `1️⃣ Avant 09h00\n` +
      `2️⃣ 09h00 – 10h00\n` +
      `3️⃣ 10h00 – 11h00\n` +
      `4️⃣ 11h00 – 12h00\n` +
      `5️⃣ Pas encore sûr(e)\n\n` +
      `Avant de partir, merci de bien vouloir :\n` +
      `• Vérifier tous vos effets personnels\n` +
      `• Éteindre la climatisation et les lumières\n` +
      `• Laisser les clés comme convenu\n\n` +
      `Merci beaucoup et très bonne fin de séjour ! 🌟\n` +
      `— MarrakechHost`
    );
  }
  return (
    `Hello${first ? ` ${first}` : ''} 😊\n\n` +
    `We hope you're having a wonderful stay at *${prop}*!\n\n` +
    `Just a friendly reminder that check-out is *tomorrow (${tomorrowLabel}) by 12:00 PM at the latest*.\n\n` +
    `To help us schedule our cleaning lady smoothly, roughly what time do you plan to leave? Simply reply with a number:\n\n` +
    `1️⃣ Before 9:00 AM\n` +
    `2️⃣ 9:00 – 10:00 AM\n` +
    `3️⃣ 10:00 – 11:00 AM\n` +
    `4️⃣ 11:00 AM – 12:00 PM\n` +
    `5️⃣ Not sure yet\n\n` +
    `Before you go, please kindly:\n` +
    `• Double-check all personal belongings\n` +
    `• Turn off the AC and lights\n` +
    `• Leave the keys as arranged\n\n` +
    `Thank you so much and safe travels! 🌟\n` +
    `— MarrakechHost`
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
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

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

  const handleCopyMessage = async (contractId: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(contractId);
      window.setTimeout(() => {
        setCopiedId((cur) => (cur === contractId ? null : cur));
      }, 1800);
    } catch {
      // Clipboard blocked in restricted contexts
    }
  };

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
            <span>{fr ? 'Langue du rappel WhatsApp (avec choix d’heure)' : 'WhatsApp reminder language (with time poll)'}</span>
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
              const messageText = buildCheckoutWhatsAppMessage(c, msgLang, waTomorrowLabel);
              const waUrl = cleanPhone ? buildWhatsAppUrl(cleanPhone, messageText) : '';
              const showPreview = previewId === c.id;
              const isCopied = copiedId === c.id;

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
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm mh-co-ico-action"
                      onClick={() => setPreviewId(showPreview ? null : c.id)}
                      title={fr ? 'Aperçu du message' : 'Preview message'}
                      aria-label={fr ? 'Aperçu du message' : 'Preview message'}
                    >
                      <Eye size={13} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm mh-co-ico-action"
                      onClick={() => void handleCopyMessage(c.id, messageText)}
                      title={isCopied ? (fr ? 'Copié !' : 'Copied!') : fr ? 'Copier le message' : 'Copy message'}
                      aria-label={fr ? 'Copier le message' : 'Copy message'}
                    >
                      {isCopied ? <Check size={13} color="#059669" /> : <Copy size={13} />}
                    </button>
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

                  {showPreview && (
                    <pre className="mh-co-preview">{messageText}</pre>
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
