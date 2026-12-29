import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flame,
  MousePointerClick,
  Plus,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import type { ClientContract, ClientReservation, Currency } from '../types';
import { useApp } from '../context/AppContext';
import { formatDate, formatMoney, formatMonthLabel } from '../utils/currency';
import { computeNightsCount, getContractNetPayout } from '../utils/contractMath';

interface CalendarHeatmapPageProps {
  contracts?: ClientContract[];
  reservations?: ClientReservation[];
  onOpenContracts?: () => void;
  onOpenProperties?: () => void;
  onCreateContractForRange?: (draft: {
    propertyId: string;
    startDate: string;
    endDate: string;
  }) => void;
}

interface PeakEventInfo {
  labelFr: string;
  labelEn: string;
  upliftPct: number;
  tone: 'hot' | 'peak';
}

function getMarrakechDemandForDate(iso: string): PeakEventInfo | null {
  const mmdd = iso.slice(5, 10);
  const month = Number(iso.slice(5, 7));
  if (mmdd >= '12-23' || mmdd <= '01-04') {
    return { labelFr: 'Réveillon & Nouvel An', labelEn: 'New Year Peak', upliftPct: 45, tone: 'hot' };
  }
  if (mmdd >= '11-24' && mmdd <= '12-08') {
    return { labelFr: 'Festival du Film (FIFM)', labelEn: 'Film Festival', upliftPct: 30, tone: 'hot' };
  }
  if (mmdd >= '04-01' && mmdd <= '04-28') {
    return { labelFr: 'Haute saison Printemps', labelEn: 'Spring Peak', upliftPct: 25, tone: 'peak' };
  }
  if (month === 10 || (mmdd >= '11-01' && mmdd <= '11-15')) {
    return { labelFr: 'Haute saison Automne', labelEn: 'Autumn Peak', upliftPct: 20, tone: 'peak' };
  }
  if (mmdd >= '07-15' && mmdd <= '08-25') {
    return { labelFr: 'Vacances d’été', labelEn: 'Summer Demand', upliftPct: 15, tone: 'peak' };
  }
  return null;
}

function getMonthDays(ym: string): string[] {
  const [y, m] = ym.split('-').map(Number);
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const out: string[] = [];
  for (let d = 1; d <= count; d += 1) {
    out.push(`${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
  }
  return out;
}

function shiftMonth(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

function isWeekendIso(iso: string): boolean {
  const dow = new Date(`${iso}T00:00:00Z`).getUTCDay();
  return dow === 5 || dow === 6; // Fri & Sat nights = Marrakech weekend peak
}

function dayShortLabel(iso: string, fr: boolean): string {
  const dow = new Date(`${iso}T00:00:00Z`).getUTCDay();
  const frDays = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];
  const enDays = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  return fr ? frDays[dow] : enDays[dow];
}

function addDaysIso(iso: string, days: number): string {
  const dt = new Date(`${iso}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

interface NightCellInfo {
  status: 'signed' | 'pending' | 'turnover' | 'free';
  contract?: ClientContract;
  checkoutContract?: ClientContract;
  isWeekend: boolean;
  peak: PeakEventInfo | null;
}

export const CalendarHeatmapPage: React.FC<CalendarHeatmapPageProps> = ({
  contracts = [],
  reservations = [],
  onOpenContracts,
  onOpenProperties,
  onCreateContractForRange,
}) => {
  const { state } = useApp();
  const lang = state.language;
  const fr = lang === 'fr';
  const cur: Currency = state.currency;

  const [todayIso] = useState(() => new Date().toISOString().slice(0, 10));
  const [activeMonth, setActiveMonth] = useState<string>(() => new Date().toISOString().slice(0, 7));
  const [selectedStay, setSelectedStay] = useState<ClientContract | null>(null);
  const [rangeSel, setRangeSel] = useState<{
    propertyId: string;
    anchorDate: string;
    endDate: string;
    isDragging: boolean;
    hitConflict: boolean;
  } | null>(null);

  useEffect(() => {
    if (!rangeSel?.isDragging) return;
    const stopDrag = () => {
      setRangeSel((prev) => (prev ? { ...prev, isDragging: false } : null));
    };
    window.addEventListener('mouseup', stopDrag);
    window.addEventListener('pointerup', stopDrag);
    window.addEventListener('pointercancel', stopDrag);
    return () => {
      window.removeEventListener('mouseup', stopDrag);
      window.removeEventListener('pointerup', stopDrag);
      window.removeEventListener('pointercancel', stopDrag);
    };
  }, [rangeSel?.isDragging]);

  const hasRangeSel = Boolean(rangeSel);
  useEffect(() => {
    document.body.classList.toggle('mh-has-drag-bar', hasRangeSel);
    return () => {
      document.body.classList.remove('mh-has-drag-bar');
    };
  }, [hasRangeSel]);

  // Keep mobile sticky month switcher aligned pixel-perfectly below the live sticky topbar
  useEffect(() => {
    const updateTopbarHeight = () => {
      const topbar = document.querySelector<HTMLElement>('.topbar');
      if (!topbar) return;
      const h = Math.ceil(topbar.getBoundingClientRect().height);
      if (h > 0) {
        document.documentElement.style.setProperty('--mh-topbar-h', `${h}px`);
      }
    };
    updateTopbarHeight();
    const topbar = document.querySelector<HTMLElement>('.topbar');
    const ro = typeof ResizeObserver !== 'undefined' && topbar ? new ResizeObserver(updateTopbarHeight) : null;
    if (ro && topbar) ro.observe(topbar);
    window.addEventListener('resize', updateTopbarHeight);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', updateTopbarHeight);
    };
  }, []);

  const goToMonth = (nextYm: string) => {
    setRangeSel(null);
    setActiveMonth(nextYm);
  };

  const days = useMemo(() => getMonthDays(activeMonth), [activeMonth]);
  const properties = useMemo(() => state.properties ?? [], [state.properties]);

  const activeContracts = useMemo(
    () =>
      contracts.filter(
        (c) =>
          c.status !== 'cancelled' &&
          c.status !== 'declined' &&
          Boolean(c.startDate) &&
          Boolean(c.endDate)
      ),
    [contracts]
  );

  const monthPeakSummary = useMemo(() => {
    const map = new Map<string, PeakEventInfo>();
    for (const iso of days) {
      const p = getMarrakechDemandForDate(iso);
      if (p) map.set(p.labelFr, p);
    }
    return [...map.values()];
  }, [days]);

  const rows = useMemo(() => {
    return properties.map((prop) => {
      const propContracts = activeContracts.filter(
        (c) => c.propertyId === prop.id || (!c.propertyId && c.propertyName === prop.name)
      );
      const propResPending = reservations.filter(
        (r) => r.status === 'pending' && r.propertyId === prop.id && r.checkIn && r.checkOut
      );

      let bookedNights = 0;
      let pendingNights = 0;
      let monthRevenueMad = 0;
      let openPeakNights = 0;

      // Determine turnover / check-out dates (endDate morning of any active stay; prefer signed)
      const turnoverSet = new Set<string>();
      const checkoutMap = new Map<string, ClientContract>();
      for (const c of propContracts) {
        if (!/^\d{4}-\d{2}-\d{2}/.test(c.endDate)) continue;
        const endIso = c.endDate.slice(0, 10);
        if (c.status === 'signed') {
          turnoverSet.add(endIso);
          checkoutMap.set(endIso, c);
        } else if (!checkoutMap.has(endIso)) {
          checkoutMap.set(endIso, c);
        }
      }

      const cells = days.map((iso): NightCellInfo => {
        const wk = isWeekendIso(iso);
        const peak = getMarrakechDemandForDate(iso);
        const checkoutContract = checkoutMap.get(iso);

        // Stay occupies nights where start_date <= iso < end_date
        const signed = propContracts.find(
          (c) =>
            c.status === 'signed' &&
            c.startDate.slice(0, 10) <= iso &&
            iso < c.endDate.slice(0, 10)
        );
        if (signed) {
          bookedNights += 1;
          const totalNights = Math.max(1, computeNightsCount(signed.startDate, signed.endDate));
          monthRevenueMad += getContractNetPayout(signed) / totalNights;
          return { status: 'signed', contract: signed, checkoutContract, isWeekend: wk, peak };
        }

        const pending = propContracts.find(
          (c) =>
            c.status !== 'signed' &&
            c.startDate.slice(0, 10) <= iso &&
            iso < c.endDate.slice(0, 10)
        );
        if (pending) {
          pendingNights += 1;
          return { status: 'pending', contract: pending, checkoutContract, isWeekend: wk, peak };
        }

        const hasPortalPending = propResPending.some(
          (r) => r.checkIn.slice(0, 10) <= iso && iso < r.checkOut.slice(0, 10)
        );
        if (hasPortalPending) {
          pendingNights += 1;
          return { status: 'pending', checkoutContract, isWeekend: wk, peak };
        }

        if (peak || wk) openPeakNights += 1;
        return {
          status: turnoverSet.has(iso) ? 'turnover' : 'free',
          checkoutContract,
          isWeekend: wk,
          peak,
        };
      });

      const baseRate = prop.baseRentMad || 0;
      const occupancyPct = days.length > 0 ? Math.round((bookedNights / days.length) * 100) : 0;
      const revPanMad = days.length > 0 ? Math.round(monthRevenueMad / days.length) : 0;
      const isPeakMonth = monthPeakSummary.length > 0;
      const priceGapAlert = isPeakMonth && baseRate > 0 && baseRate < 650 && openPeakNights >= 4;

      return {
        prop,
        cells,
        bookedNights,
        pendingNights,
        monthRevenueMad: Math.round(monthRevenueMad),
        occupancyPct,
        revPanMad,
        openPeakNights,
        priceGapAlert,
      };
    });
  }, [properties, activeContracts, reservations, days, monthPeakSummary]);

  const globalStats = useMemo(() => {
    const totalNightsCap = properties.length * days.length;
    const totalBooked = rows.reduce((s, r) => s + r.bookedNights, 0);
    const totalPending = rows.reduce((s, r) => s + r.pendingNights, 0);
    const totalRevenue = rows.reduce((s, r) => s + r.monthRevenueMad, 0);
    const alerts = rows.filter((r) => r.priceGapAlert).length;
    const openHighDemand = rows.reduce((s, r) => s + r.openPeakNights, 0);
    return {
      occupancyPct: totalNightsCap > 0 ? Math.round((totalBooked / totalNightsCap) * 100) : 0,
      totalBooked,
      totalPending,
      totalRevenue,
      alerts,
      openHighDemand,
    };
  }, [rows, properties.length, days.length]);

  const firstDayDow = useMemo(() => {
    const first = days[0];
    if (!first) return 0;
    // Monday-first grid offset (0=Mon .. 6=Sun)
    const dow = new Date(`${first}T00:00:00Z`).getUTCDay();
    return (dow + 6) % 7;
  }, [days]);

  const rowByPropId = useMemo(() => new Map(rows.map((r) => [r.prop.id, r])), [rows]);

  const clampRangeForProperty = (propertyId: string, anchorDate: string, targetDate: string) => {
    const row = rowByPropId.get(propertyId);
    if (!row) return { endDate: anchorDate, hitConflict: false };
    const anchorIdx = days.indexOf(anchorDate);
    const targetIdx = days.indexOf(targetDate);
    if (anchorIdx === -1 || targetIdx === -1) return { endDate: anchorDate, hitConflict: false };
    if (targetIdx === anchorIdx) return { endDate: anchorDate, hitConflict: false };

    if (targetIdx > anchorIdx) {
      // Forward drag: [anchorDate, endDate) — checkout day (endDate) may be occupied by next guest's check-in
      let lastValidCheckoutIdx = anchorIdx;
      let hitConflict = false;
      for (let i = anchorIdx; i < targetIdx; i += 1) {
        const c = row.cells[i];
        if (!c || c.status === 'signed' || c.status === 'pending') {
          hitConflict = true;
          break;
        }
        lastValidCheckoutIdx = i + 1;
      }
      return { endDate: days[lastValidCheckoutIdx], hitConflict };
    }

    // Backward drag: [endDate, anchorDate) — anchorDate acts as checkout; nights before it must be free
    let lastValidStartIdx = anchorIdx;
    let hitConflict = false;
    for (let i = anchorIdx - 1; i >= targetIdx; i -= 1) {
      const c = row.cells[i];
      if (!c || c.status === 'signed' || c.status === 'pending') {
        hitConflict = true;
        break;
      }
      lastValidStartIdx = i;
    }
    return { endDate: days[lastValidStartIdx], hitConflict };
  };

  const mobileCardsRef = useRef<HTMLDivElement | null>(null);
  const clampRef = useRef(clampRangeForProperty);
  const suppressClickUntilRef = useRef(0);
  const touchDragRef = useRef<{
    propertyId: string;
    anchorDate: string;
    startX: number;
    startY: number;
    active: boolean;
    canceled: boolean;
    holdTimer: number | null;
  } | null>(null);

  useEffect(() => {
    clampRef.current = clampRangeForProperty;
  });

  useEffect(() => {
    const container = mobileCardsRef.current;
    if (!container) return;

    const clearHold = () => {
      if (touchDragRef.current?.holdTimer != null) {
        window.clearTimeout(touchDragRef.current.holdTimer);
        touchDragRef.current.holdTimer = null;
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const target = e.target instanceof Element ? e.target : null;
      const cell = target?.closest<HTMLElement>('.mh-hm-mini-cell[data-hm-prop][data-hm-date]');
      if (!cell) return;
      const status = cell.dataset.hmStatus;
      if (status === 'signed' || status === 'pending') return;
      const propertyId = cell.dataset.hmProp || '';
      const anchorDate = cell.dataset.hmDate || '';
      if (!propertyId || !anchorDate) return;

      clearHold();
      const touch = e.touches[0];
      const stateRef = {
        propertyId,
        anchorDate,
        startX: touch.clientX,
        startY: touch.clientY,
        active: false,
        canceled: false,
        holdTimer: null as number | null,
      };
      // Hold briefly to allow dragging vertically/diagonally across week rows
      stateRef.holdTimer = window.setTimeout(() => {
        if (!touchDragRef.current || touchDragRef.current !== stateRef || stateRef.canceled) return;
        stateRef.active = true;
        stateRef.holdTimer = null;
        if (typeof navigator.vibrate === 'function') {
          try {
            navigator.vibrate(12);
          } catch {
            // ignore unsupported haptic errors
          }
        }
        setRangeSel({
          propertyId,
          anchorDate,
          endDate: anchorDate,
          isDragging: true,
          hitConflict: false,
        });
      }, 190);
      touchDragRef.current = stateRef;
    };

    const onTouchMove = (e: TouchEvent) => {
      const st = touchDragRef.current;
      if (!st || st.canceled || e.touches.length !== 1) return;
      const touch = e.touches[0];
      const dx = Math.abs(touch.clientX - st.startX);
      const dy = Math.abs(touch.clientY - st.startY);

      if (!st.active) {
        // Horizontal slide immediately locks drag; clear vertical swipe keeps normal scroll
        if (dx >= 6 && dx >= dy * 0.65) {
          clearHold();
          st.active = true;
          setRangeSel({
            propertyId: st.propertyId,
            anchorDate: st.anchorDate,
            endDate: st.anchorDate,
            isDragging: true,
            hitConflict: false,
          });
        } else if (dy >= 10 && dy > dx * 1.35) {
          clearHold();
          st.canceled = true;
          return;
        } else {
          return;
        }
      }

      if (e.cancelable) e.preventDefault();
      const el = document.elementFromPoint(touch.clientX, touch.clientY);
      const hit = el?.closest<HTMLElement>('.mh-hm-mini-cell[data-hm-prop][data-hm-date]');
      if (!hit || hit.dataset.hmProp !== st.propertyId) return;
      const targetIso = hit.dataset.hmDate || '';
      if (!targetIso) return;
      const clamped = clampRef.current(st.propertyId, st.anchorDate, targetIso);
      setRangeSel((prev) => {
        if (
          prev &&
          prev.propertyId === st.propertyId &&
          prev.anchorDate === st.anchorDate &&
          prev.endDate === clamped.endDate &&
          prev.hitConflict === clamped.hitConflict &&
          prev.isDragging
        ) {
          return prev;
        }
        return {
          propertyId: st.propertyId,
          anchorDate: st.anchorDate,
          endDate: clamped.endDate,
          isDragging: true,
          hitConflict: clamped.hitConflict,
        };
      });
    };

    const onTouchEnd = () => {
      const st = touchDragRef.current;
      if (!st) return;
      clearHold();
      const wasActive = st.active;
      touchDragRef.current = null;
      if (wasActive) {
        // Suppress synthetic click emitted right after touchend so range isn't collapsed to 1 night
        suppressClickUntilRef.current = Date.now() + 450;
        setRangeSel((prev) => (prev ? { ...prev, isDragging: false } : null));
      }
    };

    container.addEventListener('touchstart', onTouchStart, { passive: true });
    container.addEventListener('touchmove', onTouchMove, { passive: false });
    container.addEventListener('touchend', onTouchEnd, { passive: true });
    container.addEventListener('touchcancel', onTouchEnd, { passive: true });
    return () => {
      clearHold();
      container.removeEventListener('touchstart', onTouchStart);
      container.removeEventListener('touchmove', onTouchMove);
      container.removeEventListener('touchend', onTouchEnd);
      container.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [properties.length]);

  const handleCellPointerDown = (propertyId: string, iso: string, cell: NightCellInfo) => {
    if (cell.status === 'signed' || cell.status === 'pending') {
      if (cell.contract) setSelectedStay(cell.contract);
      return;
    }
    setRangeSel({
      propertyId,
      anchorDate: iso,
      endDate: iso,
      isDragging: true,
      hitConflict: false,
    });
  };

  const handleCellPointerEnter = (propertyId: string, iso: string) => {
    setRangeSel((prev) => {
      if (!prev || !prev.isDragging || prev.propertyId !== propertyId) return prev;
      const clamped = clampRangeForProperty(propertyId, prev.anchorDate, iso);
      if (clamped.endDate === prev.endDate && clamped.hitConflict === prev.hitConflict) return prev;
      return {
        ...prev,
        endDate: clamped.endDate,
        hitConflict: clamped.hitConflict,
      };
    });
  };

  const handleMobileNightClick = (row: (typeof rows)[number], iso: string, cell: NightCellInfo) => {
    if (Date.now() < suppressClickUntilRef.current) return;
    const isExtendingForward =
      Boolean(rangeSel) &&
      rangeSel!.propertyId === row.prop.id &&
      rangeSel!.anchorDate === rangeSel!.endDate &&
      iso > rangeSel!.anchorDate;
    if (isExtendingForward) {
      const clamped = clampRangeForProperty(row.prop.id, rangeSel!.anchorDate, iso);
      if (clamped.endDate > rangeSel!.anchorDate) {
        setRangeSel({
          propertyId: row.prop.id,
          anchorDate: rangeSel!.anchorDate,
          endDate: clamped.endDate,
          isDragging: false,
          hitConflict: clamped.hitConflict,
        });
        return;
      }
    }
    if (cell.status === 'signed' || cell.status === 'pending') {
      if (cell.contract) setSelectedStay(cell.contract);
      return;
    }
    if (rangeSel && rangeSel.propertyId === row.prop.id && rangeSel.anchorDate === rangeSel.endDate && rangeSel.anchorDate !== iso) {
      const clamped = clampRangeForProperty(row.prop.id, rangeSel.anchorDate, iso);
      setRangeSel({
        propertyId: row.prop.id,
        anchorDate: rangeSel.anchorDate,
        endDate: clamped.endDate,
        isDragging: false,
        hitConflict: clamped.hitConflict,
      });
      return;
    }
    setRangeSel({
      propertyId: row.prop.id,
      anchorDate: iso,
      endDate: iso,
      isDragging: false,
      hitConflict: false,
    });
  };

  const selBounds = useMemo(() => {
    if (!rangeSel) return null;
    const minDate = rangeSel.anchorDate <= rangeSel.endDate ? rangeSel.anchorDate : rangeSel.endDate;
    const maxDate = rangeSel.anchorDate <= rangeSel.endDate ? rangeSel.endDate : rangeSel.anchorDate;
    // True Airbnb check-in -> check-out: [startDate, endDate). Single tap defaults to 1 night.
    const checkoutDate = maxDate > minDate ? maxDate : addDaysIso(minDate, 1);
    const lastNight = addDaysIso(checkoutDate, -1);
    const nights = Math.max(1, computeNightsCount(minDate, checkoutDate));
    const row = rowByPropId.get(rangeSel.propertyId);
    const rate = row?.prop.baseRentMad || 0;
    return {
      propertyId: rangeSel.propertyId,
      propertyName: row?.prop.name || '',
      startDate: minDate,
      lastNight,
      endDate: checkoutDate,
      nights,
      estimatedMad: Math.round(rate * nights),
      rate,
      hitConflict: rangeSel.hitConflict,
    };
  }, [rangeSel, rowByPropId]);

  const handleLaunchContractFromRange = () => {
    if (!selBounds) return;
    const draft = {
      propertyId: selBounds.propertyId,
      startDate: selBounds.startDate,
      endDate: selBounds.endDate,
    };
    setRangeSel(null);
    if (onCreateContractForRange) {
      onCreateContractForRange(draft);
    } else if (onOpenContracts) {
      onOpenContracts();
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Page Header */}
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1>{fr ? 'Calendrier & Heatmap Marrakech' : 'Marrakech Calendar & Heatmap'}</h1>
          <p>
            {fr
              ? 'Occupation multi-logements, rotations ménage, tarifs par nuit et alertes haute saison.'
              : 'Multi-property occupancy, turnover windows, nightly rates, and high-season demand alerts.'}
          </p>
        </div>
        <div className="mh-hm-head-month-nav" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="icon-btn"
            onClick={() => goToMonth(shiftMonth(activeMonth, -1))}
            aria-label={fr ? 'Mois précédent' : 'Previous month'}
          >
            <ChevronLeft size={16} />
          </button>
          <span className="mh-hm-month-pill">{formatMonthLabel(activeMonth, lang)}</span>
          <button
            type="button"
            className="icon-btn"
            onClick={() => goToMonth(shiftMonth(activeMonth, 1))}
            aria-label={fr ? 'Mois suivant' : 'Next month'}
          >
            <ChevronRight size={16} />
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => goToMonth(todayIso.slice(0, 7))}
          >
            {fr ? 'Aujourd’hui' : 'Today'}
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="mw-mini-kpis four">
        <div className="card mw-mini-kpi">
          <span>{fr ? 'Taux d’occupation' : 'Occupancy rate'}</span>
          <strong className="num" style={{ color: globalStats.occupancyPct >= 60 ? '#059669' : '#2563EB' }}>
            {globalStats.occupancyPct}%
          </strong>
          <small>
            {globalStats.totalBooked} {fr ? 'nuits confirmées' : 'booked nights'}
            {globalStats.totalPending > 0 ? ` · ${globalStats.totalPending} ${fr ? 'en attente' : 'pending'}` : ''}
          </small>
        </div>
        <div className="card mw-mini-kpi">
          <span>{fr ? 'Revenu net estimé' : 'Confirmed net rev.'}</span>
          <strong className="num" style={{ color: '#059669' }}>
            {formatMoney(globalStats.totalRevenue, cur, lang)}
          </strong>
          <small>{formatMonthLabel(activeMonth, lang)}</small>
        </div>
        <div className="card mw-mini-kpi">
          <span>{fr ? 'Nuits peak libres' : 'Open peak nights'}</span>
          <strong className="num" style={{ color: '#d97706' }}>
            {globalStats.openHighDemand}
          </strong>
          <small>{fr ? 'Week-ends & pics Marrakech' : 'Weekends & Marrakech peaks'}</small>
        </div>
        <div className="card mw-mini-kpi">
          <span>{fr ? 'Alertes tarifaires' : 'Price gap alerts'}</span>
          <strong className="num" style={{ color: globalStats.alerts > 0 ? '#e11d48' : '#059669' }}>
            {globalStats.alerts}
          </strong>
          <small>
            {globalStats.alerts > 0
              ? fr ? 'Hausse de prix conseillée' : 'Consider raising rate'
              : fr ? 'Tarifs cohérents' : 'Rates look aligned'}
          </small>
        </div>
      </div>

      {/* Marrakech Demand Season Banner */}
      {monthPeakSummary.length > 0 && (
        <div className="mh-hm-season-bar">
          <Flame size={16} color="#FF385C" style={{ flexShrink: 0 }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <strong>
              {fr ? 'Période à forte demande à Marrakech : ' : 'High-demand Marrakech window: '}
              {monthPeakSummary.map((p) => (fr ? p.labelFr : p.labelEn)).join(' · ')}
            </strong>
            <span>
              {fr
                ? ` — Recommandation tarifaire : +${Math.max(...monthPeakSummary.map((p) => p.upliftPct))}% sur vos nuits libres Airbnb.`
                : ` — Pricing tip: test +${Math.max(...monthPeakSummary.map((p) => p.upliftPct))}% on open Airbnb nights.`}
            </span>
          </div>
          {onOpenProperties && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenProperties}>
              {fr ? 'Ajuster prix' : 'Adjust rates'}
            </button>
          )}
        </div>
      )}

      {/* Legend */}
      <div className="mh-hm-legend">
        <span><i className="dot signed" /> {fr ? 'Signé / Confirmé' : 'Signed / Booked'}</span>
        <span><i className="dot pending" /> {fr ? 'Contrat en attente' : 'Pending contract'}</span>
        <span><i className="dot turnover" /> {fr ? 'Rotation / Ménage' : 'Turnover / Clean'}</span>
        <span><i className="dot peak" /> {fr ? 'Pic / Week-end libre' : 'Peak / Weekend open'}</span>
        <span className="mh-hm-drag-hint">
          <MousePointerClick size={13} color="#FF385C" />
          <span>
            {fr
              ? 'Glissez de l’arrivée au départ (départ non inclus, comme Airbnb)'
              : 'Drag check-in to check-out (check-out excluded, like Airbnb)'}
          </span>
        </span>
      </div>

      {properties.length === 0 ? (
        <div className="card mw-empty-hero">
          <div className="mw-empty-icon"><CalendarDays size={26} /></div>
          <h2>{fr ? 'Ajoutez vos logements pour activer le calendrier' : 'Add properties to unlock the calendar'}</h2>
          {onOpenProperties && (
            <button type="button" className="btn btn-primary btn-sm" onClick={onOpenProperties}>
              <Building2 size={14} />
              <span>{fr ? 'Voir mes logements' : 'Go to properties'}</span>
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Desktop Multi-Property Timeline Heatmap */}
          <div className="card mh-hm-timeline-card">
            <div className="mh-hm-scroll">
              <div
                className={`mh-hm-grid ${rangeSel?.isDragging ? 'dragging' : ''}`}
                style={{ ['--days' as string]: days.length }}
              >
                {/* Header row */}
                <div className="mh-hm-sticky-head">
                  {fr ? 'Logement & perf.' : 'Property & perf.'}
                </div>
                {days.map((iso) => {
                  const isToday = iso === todayIso;
                  const wk = isWeekendIso(iso);
                  const peak = getMarrakechDemandForDate(iso);
                  return (
                    <div
                      key={iso}
                      className={`mh-hm-day-head ${isToday ? 'today' : ''} ${wk ? 'wk' : ''} ${peak ? 'peak' : ''}`}
                      title={peak ? (fr ? peak.labelFr : peak.labelEn) : iso}
                    >
                      <span className="dow">{dayShortLabel(iso, fr)}</span>
                      <span className="num">{Number(iso.slice(8, 10))}</span>
                      {peak && <i className={`peak-dot ${peak.tone}`} />}
                    </div>
                  );
                })}

                {/* Property rows */}
                {rows.map((row) => (
                  <React.Fragment key={row.prop.id}>
                    <div className="mh-hm-sticky-prop">
                      <div className="mh-hm-prop-name" title={row.prop.name}>{row.prop.name}</div>
                      <div className="mh-hm-prop-meta">
                        <span className="num">{formatMoney(row.prop.baseRentMad || 0, cur, lang)}/{fr ? 'nuit' : 'nt'}</span>
                        <span className={`mh-hm-occ ${row.occupancyPct >= 60 ? 'high' : row.occupancyPct > 0 ? 'mid' : ''}`}>
                          {row.occupancyPct}%
                        </span>
                      </div>
                      <div className="mh-hm-prop-sub">
                        RevPAN {formatMoney(row.revPanMad, cur, lang)}
                        {row.priceGapAlert && (
                          <span className="mh-hm-gap-badge" title={fr ? 'Tarif bas pour une période de pointe' : 'Rate looks low for peak season'}>
                            <AlertTriangle size={10} /> {fr ? 'Sous-tarifé' : 'Low rate'}
                          </span>
                        )}
                      </div>
                    </div>

                    {row.cells.map((cell, idx) => {
                      const iso = days[idx];
                      const inSel =
                        Boolean(selBounds) &&
                        selBounds!.propertyId === row.prop.id &&
                        iso >= selBounds!.startDate &&
                        iso <= selBounds!.lastNight;
                      const isSelStart = inSel && iso === selBounds!.startDate;
                      const isSelEnd = inSel && iso === selBounds!.lastNight;
                      const isSelCheckout =
                        Boolean(selBounds) &&
                        selBounds!.propertyId === row.prop.id &&
                        iso === selBounds!.endDate;
                      const isBlockedWhileDragging =
                        Boolean(rangeSel?.isDragging) &&
                        rangeSel!.propertyId === row.prop.id &&
                        !isSelCheckout &&
                        (cell.status === 'signed' || cell.status === 'pending');
                      const coClass = cell.checkoutContract
                        ? cell.checkoutContract.status === 'signed'
                          ? 'has-co-signed'
                          : 'has-co-pending'
                        : '';
                      const cls = [
                        'mh-hm-cell',
                        cell.status,
                        coClass,
                        cell.isWeekend ? 'wk' : '',
                        cell.peak ? 'peak' : '',
                        iso === todayIso ? 'today' : '',
                        inSel ? 'sel' : '',
                        isSelStart ? 'sel-start' : '',
                        isSelEnd ? 'sel-end' : '',
                        isSelCheckout ? 'sel-checkout' : '',
                        isBlockedWhileDragging ? 'sel-blocked' : '',
                      ]
                        .filter(Boolean)
                        .join(' ');
                      const coLabel = cell.checkoutContract
                        ? fr
                          ? `Départ ${cell.checkoutContract.userName || 'client'} (12h)`
                          : `Check-out ${cell.checkoutContract.userName || 'guest'} (12:00)`
                        : '';
                      return (
                        <button
                          key={iso}
                          type="button"
                          className={cls}
                          title={
                            isSelCheckout
                              ? fr
                                ? `${iso} — Départ 12h (nuit non incluse · libre pour nouvelle arrivée)`
                                : `${iso} — Check-out 12:00 (night excluded · free for next check-in)`
                              : cell.contract && coLabel
                                ? `${coLabel} · ${fr ? 'Arrivée' : 'Check-in'} ${cell.contract.userName || 'Guest'} (${cell.contract.startDate} → ${cell.contract.endDate})`
                                : cell.contract
                                  ? `${cell.contract.userName || 'Guest'} (${cell.contract.startDate} → ${cell.contract.endDate})`
                                  : coLabel
                                    ? fr
                                      ? `${coLabel} · Libre pour nouvelle arrivée (15h)`
                                      : `${coLabel} · Open for next check-in (15:00)`
                                    : fr
                                      ? `${row.prop.name} · ${iso} — glissez jusqu’au jour de départ`
                                      : `${row.prop.name} · ${iso} — drag to check-out day`
                          }
                          onPointerDown={(e) => {
                            if (e.button !== 0 && e.pointerType === 'mouse') return;
                            e.preventDefault();
                            handleCellPointerDown(row.prop.id, iso, cell);
                          }}
                          onPointerEnter={() => handleCellPointerEnter(row.prop.id, iso)}
                          onDragStart={(e) => e.preventDefault()}
                        >
                          {inSel && isSelEnd && selBounds ? (
                            <span className="mh-hm-sel-tag">{selBounds.nights}n</span>
                          ) : cell.status === 'signed' && cell.contract ? (
                            <span className={`mh-hm-dot ${cell.contract.bookingSource === 'airbnb' ? 'airbnb' : 'direct'}`} />
                          ) : cell.status === 'pending' ? (
                            <Clock size={10} />
                          ) : cell.status === 'turnover' ? (
                            <Sparkles size={9} />
                          ) : null}
                        </button>
                      );
                    })}
                  </React.Fragment>
                ))}
              </div>
            </div>
          </div>

          {/* Mobile Stacked Heatmap Cards (native finger drag-select + tap-range!) */}
          <div ref={mobileCardsRef} className={`mh-hm-mobile-cards ${selBounds ? 'has-selection' : ''}`}>
            <div className="mh-hm-mobile-monthbar" role="region" aria-label={fr ? 'Changer de mois' : 'Change month'}>
              <button
                type="button"
                className="icon-btn"
                onClick={() => goToMonth(shiftMonth(activeMonth, -1))}
                aria-label={fr ? 'Mois précédent' : 'Previous month'}
              >
                <ChevronLeft size={16} />
              </button>
              <div className="mh-hm-mobile-month-mid">
                <span className="mh-hm-mobile-month-lbl">{formatMonthLabel(activeMonth, lang)}</span>
                {activeMonth !== todayIso.slice(0, 7) && (
                  <button
                    type="button"
                    className="mh-hm-mobile-today-btn"
                    onClick={() => goToMonth(todayIso.slice(0, 7))}
                  >
                    {fr ? 'Aujourd’hui' : 'Today'}
                  </button>
                )}
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => goToMonth(shiftMonth(activeMonth, 1))}
                aria-label={fr ? 'Mois suivant' : 'Next month'}
              >
                <ChevronRight size={16} />
              </button>
            </div>

            {rows.map((row) => (
              <div key={row.prop.id} className="card mh-hm-mcard">
                <div className="mh-hm-mcard-head">
                  <div style={{ minWidth: 0 }}>
                    <div className="mh-hm-prop-name">{row.prop.name}</div>
                    <div className="mh-hm-prop-meta">
                      <span className="num">{formatMoney(row.prop.baseRentMad || 0, cur, lang)}/{fr ? 'nuit' : 'nt'}</span>
                      <span>·</span>
                      <span>RevPAN {formatMoney(row.revPanMad, cur, lang)}</span>
                    </div>
                  </div>
                  <span className={`mh-hm-occ lg ${row.occupancyPct >= 60 ? 'high' : row.occupancyPct > 0 ? 'mid' : ''}`}>
                    {row.occupancyPct}%
                  </span>
                </div>

                {row.priceGapAlert && (
                  <div className="mh-hm-m-alert">
                    <AlertTriangle size={12} />
                    <span>
                      {fr
                        ? `Tarif conseillé en hausse (+${Math.max(...monthPeakSummary.map((p) => p.upliftPct))}%) sur ${row.openPeakNights} nuit(s) peak libre(s).`
                        : `Consider raising rate (+${Math.max(...monthPeakSummary.map((p) => p.upliftPct))}%) on ${row.openPeakNights} open peak nights.`}
                    </span>
                  </div>
                )}

                <div className="mh-hm-mini-hint">
                  <MousePointerClick size={11} color="#FF385C" />
                  <span>
                    {fr
                      ? 'Glissez (ou maintenez) pour sélectionner des dates'
                      : 'Swipe (or hold & drag) across free nights'}
                  </span>
                </div>

                <div className="mh-hm-mini-dow">
                  {(fr ? ['L', 'M', 'M', 'J', 'V', 'S', 'D'] : ['M', 'T', 'W', 'T', 'F', 'S', 'S']).map((l, i) => (
                    <span key={i}>{l}</span>
                  ))}
                </div>
                <div
                  className={`mh-hm-mini-grid ${
                    rangeSel?.isDragging && rangeSel.propertyId === row.prop.id ? 'dragging' : ''
                  }`}
                >
                  {Array.from({ length: firstDayDow }).map((_, i) => (
                    <span key={`pad-${i}`} className="mh-hm-mini-pad" />
                  ))}
                  {row.cells.map((cell, idx) => {
                    const iso = days[idx];
                    const inSel =
                      Boolean(selBounds) &&
                      selBounds!.propertyId === row.prop.id &&
                      iso >= selBounds!.startDate &&
                      iso <= selBounds!.lastNight;
                    const isSelCheckout =
                      Boolean(selBounds) &&
                      selBounds!.propertyId === row.prop.id &&
                      iso === selBounds!.endDate;
                    const coClass = cell.checkoutContract
                      ? cell.checkoutContract.status === 'signed'
                        ? 'has-co-signed'
                        : 'has-co-pending'
                      : '';
                    const cls = [
                      'mh-hm-mini-cell',
                      cell.status,
                      coClass,
                      cell.peak ? 'peak' : '',
                      iso === todayIso ? 'today' : '',
                      inSel ? 'sel' : '',
                      inSel && iso === selBounds!.startDate ? 'sel-start' : '',
                      inSel && iso === selBounds!.lastNight ? 'sel-end' : '',
                      isSelCheckout ? 'sel-checkout' : '',
                    ]
                      .filter(Boolean)
                      .join(' ');
                    return (
                      <button
                        key={iso}
                        type="button"
                        className={cls}
                        data-hm-prop={row.prop.id}
                        data-hm-date={iso}
                        data-hm-status={cell.status}
                        onClick={() => handleMobileNightClick(row, iso, cell)}
                      >
                        {Number(iso.slice(8, 10))}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Floating Bottom Action Bar when Nights are Selected */}
      {selBounds && (
        <div className="mh-hm-drag-bar" role="region" aria-label={fr ? 'Sélection de dates' : 'Selected dates'}>
          <div className="mh-hm-drag-bar-info">
            <div className="mh-hm-drag-bar-title">{selBounds.propertyName}</div>
            <div className="mh-hm-drag-bar-meta">
              <span className="mh-hm-drag-cta-full">
                {formatDate(selBounds.startDate, lang)} → {formatDate(selBounds.endDate, lang)}
              </span>
              <span className="mh-hm-drag-cta-short">
                {formatDate(selBounds.startDate, lang).replace(/,?\s+\d{4}$/, '')} → {formatDate(selBounds.endDate, lang).replace(/,?\s+\d{4}$/, '')}
              </span>
              <span>·</span>
              <span className="mh-hm-drag-cta-full">
                {selBounds.nights} {fr ? (selBounds.nights > 1 ? 'nuits' : 'nuit') : selBounds.nights > 1 ? 'nights' : 'night'}
              </span>
              <span className="mh-hm-drag-cta-short">{selBounds.nights}n</span>
              {selBounds.estimatedMad > 0 && (
                <>
                  <span>·</span>
                  <strong className="num">~{formatMoney(selBounds.estimatedMad, cur, lang)}</strong>
                </>
              )}
            </div>
            {selBounds.hitConflict ? (
              <div className="mh-hm-drag-bar-warn">
                {fr
                  ? 'Sélection arrêtée à la date de départ avant le prochain client.'
                  : 'Selection stopped at check-out before the next guest.'}
              </div>
            ) : selBounds.nights === 1 ? (
              <div className="mh-hm-drag-tip" style={{ fontSize: 11, color: 'rgba(248,250,252,0.68)' }}>
                {fr
                  ? 'Astuce : glissez jusqu’au jour de départ (ex. 26 → 28 = 2 nuits).'
                  : 'Tip: drag to check-out day (e.g. 26 → 28 = 2 nights).'}
              </div>
            ) : null}
          </div>
          <div className="mh-hm-drag-bar-actions">
            <button
              type="button"
              className="btn btn-secondary btn-sm mh-hm-drag-clear-btn"
              style={{ background: 'rgba(255,255,255,0.12)', borderColor: 'rgba(255,255,255,0.2)', color: '#fff' }}
              onClick={() => setRangeSel(null)}
              aria-label={fr ? 'Annuler' : 'Clear'}
            >
              <X size={14} />
              <span className="mh-hm-drag-clear-lbl">{fr ? 'Annuler' : 'Clear'}</span>
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm mh-hm-drag-cta-btn"
              onClick={handleLaunchContractFromRange}
            >
              <Plus size={14} />
              <span className="mh-hm-drag-cta-full">{fr ? 'Créer ce contrat' : 'Create contract'}</span>
              <span className="mh-hm-drag-cta-short">{fr ? 'Contrat' : 'Contract'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Stay Details Modal */}
      {selectedStay && (
        <div className="modal-backdrop" onClick={() => setSelectedStay(null)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 460 }}>
            <div className="modal-header">
              <div>
                <h2>{selectedStay.userName || (fr ? 'Séjour' : 'Stay')}</h2>
                <div style={{ fontSize: 12.2, color: 'var(--text-muted)' }}>{selectedStay.propertyName}</div>
              </div>
              <button type="button" className="icon-btn" onClick={() => setSelectedStay(null)}>
                <X size={16} />
              </button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <span className={`badge ${selectedStay.status === 'signed' ? 'badge-success' : 'badge-warning'}`}>
                  {selectedStay.status === 'signed' ? (fr ? 'Signé' : 'Signed') : fr ? 'En attente' : 'Pending'}
                </span>
                <span className="badge badge-neutral">
                  {selectedStay.bookingSource === 'airbnb' ? 'Airbnb' : 'Direct'}
                </span>
                <span className="badge badge-neutral">
                  <Users size={11} /> {selectedStay.guestsCount || 1}
                  {selectedStay.childrenCount ? ` (${selectedStay.childrenCount} enf.)` : ''}
                </span>
              </div>
              <div className="mh-fin-mcard-grid">
                <div>
                  <span>{fr ? 'Arrivée' : 'Check-in'}</span>
                  <strong>{formatDate(selectedStay.startDate, lang)}</strong>
                </div>
                <div>
                  <span>{fr ? 'Départ' : 'Check-out'}</span>
                  <strong>{formatDate(selectedStay.endDate, lang)}</strong>
                </div>
                <div>
                  <span>{fr ? 'Nuits' : 'Nights'}</span>
                  <strong>{computeNightsCount(selectedStay.startDate, selectedStay.endDate)}</strong>
                </div>
                <div>
                  <span>{fr ? 'Revenu net' : 'Net payout'}</span>
                  <strong className="num" style={{ color: '#059669' }}>
                    {formatMoney(getContractNetPayout(selectedStay), cur, lang)}
                  </strong>
                </div>
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setSelectedStay(null)}>
                {fr ? 'Fermer' : 'Close'}
              </button>
              {onOpenContracts && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    setSelectedStay(null);
                    onOpenContracts();
                  }}
                >
                  <CheckCircle2 size={14} />
                  <span>{fr ? 'Voir dans Contrats' : 'Open Contracts'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
