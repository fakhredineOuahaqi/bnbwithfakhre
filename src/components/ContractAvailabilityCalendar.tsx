import React, { useMemo, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, Lock } from 'lucide-react';
import type { ClientContract, Language } from '../types';
import {
  addDaysIso,
  buildBlockedNightsMap,
  getBlockingContractsForProperty,
} from '../utils/contractMath';
import { formatDate } from '../utils/currency';
import { tr } from '../utils/i18n';

interface ContractAvailabilityCalendarProps {
  language: Language;
  contracts: ClientContract[];
  propertyId: string;
  startDate: string;
  endDate: string;
  onSelectRange: (startDate: string, endDate: string) => void;
}

function getMonthGrid(year: number, monthIdx: number): (string | null)[] {
  const firstDay = new Date(Date.UTC(year, monthIdx, 1));
  const daysInMonth = new Date(Date.UTC(year, monthIdx + 1, 0)).getUTCDate();
  // Monday-first grid (0 = Mon, 6 = Sun)
  const startOffset = (firstDay.getUTCDay() + 6) % 7;
  const cells: (string | null)[] = [];
  for (let i = 0; i < startOffset; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) {
    const mm = String(monthIdx + 1).padStart(2, '0');
    const dd = String(d).padStart(2, '0');
    cells.push(`${year}-${mm}-${dd}`);
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

function parseYm(dateStr: string): { year: number; month: number } {
  const m = /^(\d{4})-(\d{2})/.exec(dateStr);
  if (m) {
    return { year: Number(m[1]), month: Math.max(0, Math.min(11, Number(m[2]) - 1)) };
  }
  const now = new Date();
  return { year: now.getUTCFullYear(), month: now.getUTCMonth() };
}

export const ContractAvailabilityCalendar: React.FC<ContractAvailabilityCalendarProps> = ({
  language,
  contracts,
  propertyId,
  startDate,
  endDate,
  onSelectRange,
}) => {
  const ar = language === 'ar';
  const tx = (f: string, e: string, a: string) => tr(language, f, e, a);
  const [viewYm, setViewYm] = useState<{ year: number; month: number }>(() => parseYm(startDate));
  const [pickingEnd, setPickingEnd] = useState(false);

  const blockers = useMemo(
    () => getBlockingContractsForProperty(contracts, propertyId),
    [contracts, propertyId]
  );

  const blockedNights = useMemo(
    () => buildBlockedNightsMap(contracts, propertyId),
    [contracts, propertyId]
  );

  const lastNight = useMemo(() => {
    if (!startDate) return '';
    if (endDate && endDate > startDate) return addDaysIso(endDate, -1);
    return startDate;
  }, [startDate, endDate]);

  const cells = useMemo(
    () => getMonthGrid(viewYm.year, viewYm.month),
    [viewYm.year, viewYm.month]
  );

  const monthLabel = useMemo(() => {
    const d = new Date(Date.UTC(viewYm.year, viewYm.month, 15));
    const locale = ar ? 'ar-MA-u-nu-latn' : language === 'fr' ? 'fr-FR' : 'en-US';
    return d.toLocaleDateString(locale, {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });
  }, [viewYm, ar, language]);

  const weekdays = tr(
    language,
    ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'],
    ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    ['إثن', 'ثلا', 'أرب', 'خمي', 'جمع', 'سبت', 'أحد']
  );

  const shiftMonth = (delta: number) => {
    setViewYm((prev) => {
      const d = new Date(Date.UTC(prev.year, prev.month + delta, 1));
      return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
    });
  };

  // True Airbnb check-in -> check-out picker: clicking 26 then 28 selects [26, 28) = 2 nights (28 is check-out morning, free for next guest check-in)
  const canUseAsCheckout = (iso: string): boolean => {
    if (!pickingEnd || !startDate || iso <= startDate) return false;
    let cursor = startDate;
    let guard = 0;
    while (cursor < iso && guard < 366) {
      if (blockedNights.get(cursor)) return false;
      cursor = addDaysIso(cursor, 1);
      guard += 1;
    }
    return cursor === iso;
  };

  const handleDayClick = (iso: string) => {
    if (pickingEnd && startDate && iso > startDate) {
      if (canUseAsCheckout(iso)) {
        onSelectRange(startDate, iso);
        setPickingEnd(false);
        return;
      }
      if (!blockedNights.get(iso)) {
        onSelectRange(iso, addDaysIso(iso, 1));
        setPickingEnd(true);
      }
      return;
    }

    if (blockedNights.get(iso)) return;

    onSelectRange(iso, addDaysIso(iso, 1));
    setPickingEnd(true);
  };

  if (!propertyId) return null;

  return (
    <div className="mh-cal-wrap">
      <div className="mh-cal-head">
        <div className="mh-cal-title">
          <Calendar size={14} color="#FF385C" />
          <span>{tx('Disponibilité du logement', 'Property Availability', 'توفّر العقار')}</span>
          {blockers.length > 0 && (
            <span className="badge badge-danger" style={{ fontSize: 10.5 }}>
              <Lock size={10} />
              {blockers.length} {tx('réservation(s)', 'blocked', 'حجز')}
            </span>
          )}
        </div>
        <div className="mh-cal-nav">
          <button
            type="button"
            className="mh-cal-nav-btn"
            onClick={() => shiftMonth(-1)}
            aria-label={tx('Mois précédent', 'Previous month', 'الشهر السابق')}
          >
            {ar ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
          </button>
          <span className="mh-cal-month">{monthLabel}</span>
          <button
            type="button"
            className="mh-cal-nav-btn"
            onClick={() => shiftMonth(1)}
            aria-label={tx('Mois suivant', 'Next month', 'الشهر التالي')}
          >
            {ar ? <ChevronLeft size={14} /> : <ChevronRight size={14} />}
          </button>
        </div>
      </div>

      <div className="mh-cal-grid">
        {weekdays.map((wd) => (
          <div key={wd} className="mh-cal-wd">
            {wd}
          </div>
        ))}
        {cells.map((iso, idx) => {
          if (!iso) {
            return <div key={`empty-${idx}`} className="mh-cal-empty" />;
          }
          const dayNum = Number(iso.slice(8, 10));
          const blocker = blockedNights.get(iso);
          const isSignedBlock = blocker?.status === 'signed';
          const isPendingBlock = Boolean(blocker && blocker.status !== 'signed');
          const isStart = Boolean(startDate && iso === startDate);
          const isLastNight = Boolean(lastNight && iso === lastNight && lastNight > startDate);
          const isInRange = Boolean(startDate && lastNight && iso > startDate && iso < lastNight);
          const isCheckoutMorning = Boolean(endDate && startDate && endDate > startDate && iso === endDate);
          const allowableCheckout = Boolean(blocker && canUseAsCheckout(iso));
          const disabled = Boolean(blocker && !allowableCheckout);

          const tooltip = allowableCheckout
            ? tx(
                'Départ 12h possible (le prochain client arrive à 15h)',
                'Check-out 12:00 available (next guest checks in at 15:00)',
                'المغادرة الساعة 12:00 متاحة (وصول الضيف التالي الساعة 15:00)'
              )
            : blocker
              ? `${tx('Bloqué', 'Blocked', 'محجوز')}: ${blocker.userName || tx('Client', 'Guest', 'ضيف')} (${formatDate(blocker.startDate, language)} ${ar ? '←' : '→'} ${formatDate(blocker.endDate, language)}) · ${
                  blocker.status === 'signed'
                    ? tx('Signé', 'Signed', 'موقّع')
                    : tx('En attente', 'Pending', 'قيد الانتظار')
                }`
              : isCheckoutMorning
                ? tx(
                    'Départ le matin 12h (libre pour le prochain voyageur)',
                    'Check-out morning 12:00 (free for next guest)',
                    'صباح المغادرة 12:00 (متاح لوصول الضيف التالي)'
                  )
                : isStart || isLastNight || isInRange
                  ? tx('Nuit sélectionnée (facturée)', 'Selected night (billed)', 'ليلة محدّدة (محتسبة)')
                  : undefined;

          return (
            <button
              key={iso}
              type="button"
              disabled={disabled}
              title={tooltip}
              onClick={() => handleDayClick(iso)}
              className={[
                'mh-cal-day',
                isSignedBlock ? 'is-blocked-signed' : '',
                isPendingBlock ? 'is-blocked-pending' : '',
                isStart || isLastNight ? 'is-start' : '',
                isInRange ? 'is-in-range' : '',
                isCheckoutMorning ? 'is-end' : '',
                allowableCheckout && !isCheckoutMorning ? 'is-checkout-target' : '',
                (isInRange || isStart || isLastNight) && blocker ? 'is-conflict' : '',
              ]
                .filter(Boolean)
                .join(' ')}
            >
              <span dir="ltr">{dayNum}</span>
            </button>
          );
        })}
      </div>

      <div className="mh-cal-legend">
        <span><i className="mh-dot free" />{tx('Libre', 'Free', 'متاح')}</span>
        <span><i className="mh-dot signed" />{tx('Bloqué (Signé)', 'Blocked (Signed)', 'محجوز (موقّع)')}</span>
        <span><i className="mh-dot pending" />{tx('Bloqué (Envoyé)', 'Held (Sent)', 'محجوز (مُرسَل)')}</span>
        <span><i className="mh-dot sel" />{tx('Nuits sélectionnées', 'Selected nights', 'الليالي المحدّدة')}</span>
        <span><i className="mh-dot checkout" />{tx('Départ matin', 'Check-out', 'صباح المغادرة')}</span>
      </div>

      {blockers.length > 0 && (
        <div className="mh-cal-blocklist">
          {blockers.slice(0, 4).map((b) => (
            <div key={b.id} className={`mh-cal-blockpill ${b.status === 'signed' ? 'signed' : 'pending'}`}>
              <Lock size={11} />
              <span>
                <strong dir="ltr">{formatDate(b.startDate, language)} → {formatDate(b.endDate, language)}</strong> · {b.userName || tx('Client', 'Guest', 'ضيف')} ({b.status === 'signed' ? tx('Signé', 'Signed', 'موقّع') : tx('Envoyé', 'Sent', 'مُرسَل')})
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
