import type { ClientContract, ContractBookingSource } from '../types';

export const DEFAULT_AIRBNB_HOST_FEE_PCT = 15.5;
export const DEFAULT_AIRBNB_VAT_PCT = 20;

export const BLOCKING_CONTRACT_STATUSES = new Set<ClientContract['status']>([
  'signed',
  'sent',
  'viewed',
]);

export const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export function isValidDateStr(value: string | undefined | null): value is string {
  return typeof value === 'string' && ISO_DATE_REGEX.test(value);
}

export function computeNightsCount(startDate: string, endDate: string): number {
  if (!isValidDateStr(startDate) || !isValidDateStr(endDate)) return 0;
  const startMs = Date.parse(`${startDate}T00:00:00Z`);
  const endMs = Date.parse(`${endDate}T00:00:00Z`);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return 0;
  return Math.round((endMs - startMs) / 86_400_000);
}

export function addDaysIso(dateStr: string, days: number): string {
  if (!isValidDateStr(dateStr)) return dateStr;
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export interface AirbnbEarningsBreakdown {
  bookingSource: ContractBookingSource;
  grossMad: number;
  feeRatePct: number;
  vatRatePct: number;
  baseFeeMad: number;
  vatMad: number;
  totalFeeMad: number;
  netPayoutMad: number;
  exactTotalFeeMad: number;
  exactNetPayoutMad: number;
  effectiveFeePct: number;
}

export function computeContractEarnings(params: {
  rentMad: number;
  bookingSource: ContractBookingSource;
  feeRatePct?: number;
  vatRatePct?: number;
  feeOverrideMad?: number | null;
}): AirbnbEarningsBreakdown {
  const grossMad = Math.max(0, Math.round(Number(params.rentMad) || 0));
  if (params.bookingSource !== 'airbnb') {
    return {
      bookingSource: 'direct',
      grossMad,
      feeRatePct: 0,
      vatRatePct: 0,
      baseFeeMad: 0,
      vatMad: 0,
      totalFeeMad: 0,
      netPayoutMad: grossMad,
      exactTotalFeeMad: 0,
      exactNetPayoutMad: grossMad,
      effectiveFeePct: 0,
    };
  }

  const feeRatePct = Math.min(50, Math.max(0, Number(params.feeRatePct ?? DEFAULT_AIRBNB_HOST_FEE_PCT)));
  const vatRatePct = Math.min(35, Math.max(0, Number(params.vatRatePct ?? DEFAULT_AIRBNB_VAT_PCT)));
  const rawBase = grossMad * (feeRatePct / 100);
  const rawVat = rawBase * (vatRatePct / 100);
  const exactAutoFee = Math.min(grossMad, Math.round((rawBase + rawVat) * 100) / 100);
  const autoTotalFee = Math.min(grossMad, Math.round(rawBase + rawVat));

  const hasOverride =
    params.feeOverrideMad !== null &&
    params.feeOverrideMad !== undefined &&
    Number.isFinite(Number(params.feeOverrideMad)) &&
    Number(params.feeOverrideMad) >= 0;

  const exactTotalFeeMad = hasOverride
    ? Math.min(grossMad, Math.round(Number(params.feeOverrideMad) * 100) / 100)
    : exactAutoFee;
  const totalFeeMad = hasOverride
    ? Math.min(grossMad, Math.round(Number(params.feeOverrideMad)))
    : autoTotalFee;

  const exactNetPayoutMad = Math.max(0, Math.round((grossMad - exactTotalFeeMad) * 100) / 100);
  const netPayoutMad = Math.max(0, grossMad - totalFeeMad);
  const effectiveFeePct = grossMad > 0 ? Number(((exactTotalFeeMad / grossMad) * 100).toFixed(1)) : 0;

  return {
    bookingSource: 'airbnb',
    grossMad,
    feeRatePct,
    vatRatePct,
    baseFeeMad: Math.round(rawBase),
    vatMad: Math.round(rawVat),
    totalFeeMad,
    netPayoutMad,
    exactTotalFeeMad,
    exactNetPayoutMad,
    effectiveFeePct,
  };
}

export function getContractNetPayout(contract: ClientContract): number {
  if (contract.bookingSource === 'airbnb') {
    if (typeof contract.netPayoutMad === 'number' && Number.isFinite(contract.netPayoutMad)) {
      return contract.netPayoutMad;
    }
    return Math.max(0, (contract.rentMad || 0) - (contract.platformFeeMad || 0));
  }
  return contract.rentMad || 0;
}

/**
 * Half-open interval overlap [aStart, aEnd) vs [bStart, bEnd).
 * Same-day checkout/check-in (e.g. Dec 10->12 and Dec 12->14) does NOT overlap.
 */
export function dateRangesOverlap(
  aStart: string,
  aEnd: string,
  bStart: string,
  bEnd: string
): boolean {
  if (
    !isValidDateStr(aStart) ||
    !isValidDateStr(aEnd) ||
    !isValidDateStr(bStart) ||
    !isValidDateStr(bEnd)
  ) {
    return false;
  }
  if (aEnd <= aStart || bEnd <= bStart) return false;
  return aStart < bEnd && bStart < aEnd;
}

export function getBlockingContractsForProperty(
  contracts: ClientContract[],
  propertyId: string,
  excludeId?: string
): ClientContract[] {
  if (!propertyId) return [];
  return contracts
    .filter(
      (c) =>
        c.id !== excludeId &&
        c.propertyId === propertyId &&
        BLOCKING_CONTRACT_STATUSES.has(c.status) &&
        isValidDateStr(c.startDate) &&
        isValidDateStr(c.endDate) &&
        c.endDate > c.startDate
    )
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
}

export function findContractDateConflicts(
  contracts: ClientContract[],
  propertyId: string,
  startDate: string,
  endDate: string,
  excludeId?: string
): ClientContract[] {
  if (!propertyId || !isValidDateStr(startDate) || !isValidDateStr(endDate) || endDate <= startDate) {
    return [];
  }
  return getBlockingContractsForProperty(contracts, propertyId, excludeId).filter((c) =>
    dateRangesOverlap(startDate, endDate, c.startDate, c.endDate)
  );
}

/**
 * Finds the next available [start, start + nights) slot starting from preferredStart.
 */
export function findNextAvailableRange(
  contracts: ClientContract[],
  propertyId: string,
  preferredStart: string,
  nights: number
): { startDate: string; endDate: string } {
  const safeNights = Math.max(1, Math.min(90, Math.round(nights || 2)));
  const start = isValidDateStr(preferredStart)
    ? preferredStart
    : new Date().toISOString().slice(0, 10);

  if (!propertyId) {
    return { startDate: start, endDate: addDaysIso(start, safeNights) };
  }

  let candidateStart = start;
  const blockers = getBlockingContractsForProperty(contracts, propertyId);

  for (let i = 0; i < 60; i++) {
    const candidateEnd = addDaysIso(candidateStart, safeNights);
    const conflict = blockers.find((c) =>
      dateRangesOverlap(candidateStart, candidateEnd, c.startDate, c.endDate)
    );
    if (!conflict) {
      return { startDate: candidateStart, endDate: candidateEnd };
    }
    candidateStart = conflict.endDate;
  }

  return { startDate: candidateStart, endDate: addDaysIso(candidateStart, safeNights) };
}

/**
 * Builds a map of occupied nights (check-in inclusive, check-out exclusive)
 * so the calendar clearly highlights blocked nights while allowing same-day turnover.
 */
export function buildBlockedNightsMap(
  contracts: ClientContract[],
  propertyId: string
): Map<string, ClientContract> {
  const map = new Map<string, ClientContract>();
  const blockers = getBlockingContractsForProperty(contracts, propertyId);
  for (const c of blockers) {
    const nights = Math.min(366, computeNightsCount(c.startDate, c.endDate));
    for (let i = 0; i < nights; i++) {
      const key = addDaysIso(c.startDate, i);
      const existing = map.get(key);
      // Prefer showing 'signed' over 'sent'/'viewed' if somehow overlapping legacy data exists
      if (!existing || (existing.status !== 'signed' && c.status === 'signed')) {
        map.set(key, c);
      }
    }
  }
  return map;
}

export type StayPhase = 'in_stay' | 'upcoming' | 'completed' | 'unscheduled';

export function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Classifies a stay relative to `today` (YYYY-MM-DD) using the Airbnb exclusive check-out rule:
 * guests are `in_stay` while `startDate <= today < endDate`, and `completed` once `today >= endDate`.
 */
export function getStayPhase(startDate: string, endDate: string, today: string): StayPhase {
  if (!isValidDateStr(startDate)) return 'unscheduled';
  if (isValidDateStr(endDate) && endDate > startDate) {
    if (today >= startDate && today < endDate) return 'in_stay';
    if (today < startDate) return 'upcoming';
    return 'completed';
  }
  return today <= startDate ? 'upcoming' : 'completed';
}

export function isContractPast(
  contract: Pick<ClientContract, 'status' | 'startDate' | 'endDate'>,
  today: string = getTodayIso()
): boolean {
  if (contract.status === 'cancelled' || contract.status === 'declined') return false;
  return getStayPhase(contract.startDate, contract.endDate, today) === 'completed';
}

export function isReservationRequestPast(
  req: { status: string; checkIn: string; checkOut?: string },
  today: string = getTodayIso()
): boolean {
  if (req.status === 'cancelled') return false;
  return getStayPhase(req.checkIn, req.checkOut || '', today) === 'completed';
}
