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
  managedPropIds?: Set<string>;
  ownerLabel?: string;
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
  const prop =
    contract.propertyName?.trim() ||
    (lang === 'ar' ? 'المسكن' : lang === 'fr' ? 'le logement' : 'the apartment');
  if (lang === 'ar') {
    return (
      `مرحبًا${first ? ` ${first}` : ''} 😊\n\n` +
      `نتمنى أن تكون إقامتك في *${prop}* قد نالت إعجابك!\n\n` +
      `تذكير ودّي: موعد تسجيل المغادرة (Check-out) هو *غدًا (${tomorrowLabel}) على الساعة 12:00 ظهرًا كحد أقصى*.\n\n` +
      `لمساعدتنا على تنظيم قدوم عاملة التنظيف في الوقت المناسب، في أي ساعة تتوقع المغادرة تقريبًا؟ يكفي الرد برقم الخيار:\n\n` +
      `1️⃣ قبل 09:00 صباحًا\n` +
      `2️⃣ 09:00 – 10:00 صباحًا\n` +
      `3️⃣ 10:00 – 11:00 صباحًا\n` +
      `4️⃣ 11:00 – 12:00 ظهرًا\n` +
      `5️⃣ غير متأكد بعد\n\n` +
      `قبل المغادرة، يرجى التكرم بـ:\n` +
      `• التأكد من جميع أغراضك الشخصية\n` +
      `• إطفاء المكيف والأضواء\n` +
      `• ترك المفاتيح في المكان المتفق عليه\n\n` +
      `شكرًا جزيلًا ونتمنى لك رحلة موفقة وآمنة! 🌟\n` +
      `— مراكش هوست`
    );
  }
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
  managedPropIds,
  ownerLabel,
  onClose,
  onViewReservations,
}) => {
  const { state } = useApp();
  const lang = state.language;
  const ar = lang === 'ar';
  const fr = lang === 'fr';
  const t = (frText: string, enText: string, arText: string) => (ar ? arText : fr ? frText : enText);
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
            aria-label={t('Fermer', 'Close', 'إغلاق')}
          >
            <X size={16} />
          </button>

          <div className="mh-due-hero-row">
            <span className="mh-due-hero-icon" aria-hidden="true">
              <LogOut size={23} />
            </span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="mh-due-eyebrow">
                {t('CHECK-OUT DEMAIN · 12H00', 'CHECK-OUT TOMORROW · 12:00 PM', 'المغادرة غدًا · 12:00 ظهرًا')}
              </div>
              <h2 id="checkout-reminder-modal-title" className="mh-due-title">
                {checkouts.length === 1
                  ? t('1 départ prévu demain', '1 guest checking out tomorrow', 'مغادرة نزيل واحد غدًا')
                  : t(
                      `${checkouts.length} départs prévus demain`,
                      `${checkouts.length} guests checking out tomorrow`,
                      `${checkouts.length} مغادرات مجدولة غدًا`
                    )}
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
                {totalGuests}{' '}
                {t(
                  totalGuests > 1 ? 'voyageurs' : 'voyageur',
                  totalGuests > 1 ? 'guests' : 'guest',
                  totalGuests > 1 ? 'نزلاء' : 'نزيل'
                )}
              </span>
            </span>
            {turnoverCount > 0 && (
              <span className="mh-co-turnover-hero">
                <Repeat size={11} />
                <span>
                  {turnoverCount}{' '}
                  {t(
                    turnoverCount > 1 ? 'rotations' : 'rotation',
                    turnoverCount > 1 ? 'turnovers' : 'turnover',
                    turnoverCount > 1 ? 'تبديلات' : 'تبديل'
                  )}
                </span>
              </span>
            )}
          </div>
        </div>

        {/* Body: List of Departing Guests */}
        <div className="mh-due-body">
          <div className="mh-co-lang-row">
            <span>
              {t(
                'Langue du rappel WhatsApp (avec choix d’heure)',
                'WhatsApp reminder language (with time poll)',
                'لغة رسالة تذكير واتساب (مع استبيان وقت المغادرة)'
              )}
            </span>
            <div className="mh-co-lang-seg" role="group" aria-label={t('Langue WhatsApp', 'WhatsApp language', 'لغة واتساب')}>
              <button type="button" className={msgLang === 'fr' ? 'active' : ''} onClick={() => setMsgLang('fr')}>
                FR
              </button>
              <button type="button" className={msgLang === 'en' ? 'active' : ''} onClick={() => setMsgLang('en')}>
                EN
              </button>
              <button type="button" className={msgLang === 'ar' ? 'active' : ''} onClick={() => setMsgLang('ar')}>
                ع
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
                  ? t(`${adults} ad. + ${kids} enf.`, `${adults} ad. + ${kids} ch.`, `${adults} بالغ + ${kids} طفل`)
                  : t(`${guests} pers.`, `${guests} ${guests > 1 ? 'guests' : 'guest'}`, `${guests} ${guests > 1 ? 'نزلاء' : 'نزيل'}`);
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
                        <strong className="mh-due-item-name">{c.userName || t('Voyageur', 'Guest', 'نزيل')}</strong>
                        <span className={`mh-source-badge ${isAirbnb ? 'airbnb' : 'direct'}`}>
                          {isAirbnb ? 'Airbnb' : t('Direct', 'Direct', 'مباشر')}
                        </span>
                        {managedPropIds?.has(c.propertyId) && (
                          <span className="mh-br-inline-pill">
                            {ownerLabel
                              ? t(`Pour ${ownerLabel}`, `For ${ownerLabel}`, `لـ ${ownerLabel}`)
                              : t('Appart. frère', "Brother's apt", 'شقة أخي')}
                          </span>
                        )}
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
                    <span className="mh-res-date-chip" dir="ltr">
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
                        <span>{t('Arrivée même jour', 'Same-day check-in', 'وصول في نفس اليوم')}</span>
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
                        <span>{t('Envoyer rappel WhatsApp', 'Send WhatsApp reminder', 'إرسال تذكير واتساب')}</span>
                      </a>
                    )}
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm mh-co-ico-action"
                      onClick={() => setPreviewId(showPreview ? null : c.id)}
                      title={t('Aperçu du message', 'Preview message', 'معاينة الرسالة')}
                      aria-label={t('Aperçu du message', 'Preview message', 'معاينة الرسالة')}
                    >
                      <Eye size={13} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm mh-co-ico-action"
                      onClick={() => void handleCopyMessage(c.id, messageText)}
                      title={isCopied ? t('Copié !', 'Copied!', 'تم النسخ!') : t('Copier le message', 'Copy message', 'نسخ الرسالة')}
                      aria-label={t('Copier le message', 'Copy message', 'نسخ الرسالة')}
                    >
                      {isCopied ? <Check size={13} color="#059669" /> : <Copy size={13} />}
                    </button>
                    {cleanPhone && (
                      <a
                        href={`tel:${cleanPhone.replace(/\s+/g, '')}`}
                        className="btn btn-secondary btn-sm mh-co-call-btn"
                        dir="ltr"
                      >
                        <Phone size={13} />
                        <span>{cleanPhone}</span>
                      </a>
                    )}
                  </div>

                  {showPreview && (
                    <pre className="mh-co-preview" dir={msgLang === 'ar' ? 'rtl' : 'ltr'} style={msgLang === 'ar' ? { textAlign: 'right' } : undefined}>
                      {messageText}
                    </pre>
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
            <span>{t('Voir réservations', 'View reservations', 'عرض الحجوزات')}</span>
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={onClose}>
            <CheckCircle2 size={14} />
            <span>{t('Compris', 'Got it', 'حسنًا')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
