import React, { useMemo, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, Lock } from 'lucide-react';
import type { ClientContract, Language } from '../types';
import {
  addDaysIso,
  buildBlockedNightsMap,
  getBlockingContractsForProperty,
} from '../utils/contractMath';
import { formatDate } from '../utils/currency';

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
  const fr = language === 'fr';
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
    return d.toLocaleDateString(fr ? 'fr-FR' : 'en-US', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });
  }, [viewYm, fr]);

  const weekdays = fr
    ? ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim']
    : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

  const shiftMonth = (delta: number) => {
    setViewYm((prev) => {
      const d = new Date(Date.UTC(prev.year, prev.month + delta, 1));
      return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
    });
  };

  // Airbnb-style inclusive night picker: clicking 4 then 7 selects nights 4, 5, 6, 7 (4 nights, check-out morning of 8)
  const handleDayClick = (iso: string) => {
    const blocker = blockedNights.get(iso);
    if (blocker) return;

    if (!pickingEnd) {
      onSelectRange(iso, addDaysIso(iso, 1));
      setPickingEnd(true);
      return;
    }

    if (iso < startDate) {
      onSelectRange(iso, addDaysIso(iso, 1));
      setPickingEnd(true);
      return;
    }

    onSelectRange(startDate, addDaysIso(iso, 1));
    setPickingEnd(false);
  };

  if (!propertyId) return null;

  return (
    <div className="mh-cal-wrap">
      <div className="mh-cal-head">
        <div className="mh-cal-title">
          <Calendar size={14} color="#FF385C" />
          <span>{fr ? 'Disponibilité du logement' : 'Property Availability'}</span>
          {blockers.length > 0 && (
            <span className="badge badge-danger" style={{ fontSize: 10.5 }}>
              <Lock size={10} />
              {blockers.length} {fr ? 'réservation(s)' : 'blocked'}
            </span>
          )}
        </div>
        <div className="mh-cal-nav">
          <button
            type="button"
            className="mh-cal-nav-btn"
            onClick={() => shiftMonth(-1)}
            aria-label={fr ? 'Mois précédent' : 'Previous month'}
          >
            <ChevronLeft size={14} />
          </button>
          <span className="mh-cal-month">{monthLabel}</span>
          <button
            type="button"
            className="mh-cal-nav-btn"
            onClick={() => shiftMonth(1)}
            aria-label={fr ? 'Mois suivant' : 'Next month'}
          >
            <ChevronRight size={14} />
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
          const disabled = Boolean(blocker);

          const tooltip = blocker
            ? `${fr ? 'Bloqué' : 'Blocked'}: ${blocker.userName || 'Guest'} (${formatDate(blocker.startDate, language)} → ${formatDate(blocker.endDate, language)}) · ${
                blocker.status === 'signed'
                  ? fr ? 'Signé' : 'Signed'
                  : fr ? 'En attente' : 'Pending'
              }`
            : isCheckoutMorning
              ? fr ? 'Départ le matin (libre pour le prochain voyageur)' : 'Check-out morning (free for next guest)'
              : isStart || isLastNight || isInRange
                ? fr ? 'Nuit sélectionnée (facturée)' : 'Selected night (billed)'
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
                isCheckoutMorning && !blocker ? 'is-end' : '',
                (isInRange || isStart || isLastNight) && blocker ? 'is-conflict' : '',
              ]
                .filter(Boolean)
                .join(' ')}
            >
              <span>{dayNum}</span>
            </button>
          );
        })}
      </div>

      <div className="mh-cal-legend">
        <span><i className="mh-dot free" />{fr ? 'Libre' : 'Free'}</span>
        <span><i className="mh-dot signed" />{fr ? 'Bloqué (Signé)' : 'Blocked (Signed)'}</span>
        <span><i className="mh-dot pending" />{fr ? 'Bloqué (Envoyé)' : 'Held (Sent)'}</span>
        <span><i className="mh-dot sel" />{fr ? 'Nuits sélectionnées' : 'Selected nights'}</span>
        <span><i className="mh-dot checkout" />{fr ? 'Départ matin' : 'Check-out'}</span>
      </div>

      {blockers.length > 0 && (
        <div className="mh-cal-blocklist">
          {blockers.slice(0, 4).map((b) => (
            <div key={b.id} className={`mh-cal-blockpill ${b.status === 'signed' ? 'signed' : 'pending'}`}>
              <Lock size={11} />
              <span>
                <strong>{formatDate(b.startDate, language)} → {formatDate(b.endDate, language)}</strong> · {b.userName || 'Client'} ({b.status === 'signed' ? (fr ? 'Signé' : 'Signed') : fr ? 'Envoyé' : 'Sent'})
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
