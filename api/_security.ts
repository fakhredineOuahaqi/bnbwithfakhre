import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

export interface ApiRequest extends IncomingMessage {
  body?: unknown;
}

export type ApiResponse = ServerResponse<IncomingMessage>;

const SAFE_HOST_REGEX = /^[a-z0-9.-]+(?::\d{1,5})?$/i;

export function getClientIp(req: ApiRequest): string {
  const fwd = req.headers['x-forwarded-for'];
  const raw = Array.isArray(fwd) ? fwd[0] : fwd || '';
  const first = raw.split(',')[0]?.trim();
  if (first && first.length <= 64) return first;
  const realIp = req.headers['x-real-ip'];
  const real = Array.isArray(realIp) ? realIp[0] : realIp || '';
  if (real && real.length <= 64) return real.trim();
  return req.socket?.remoteAddress || 'unknown';
}

export function getSafeHost(req: ApiRequest): string {
  const fwdHost = req.headers['x-forwarded-host'];
  const raw = (Array.isArray(fwdHost) ? fwdHost[0] : fwdHost) || req.headers.host || 'localhost:5173';
  const candidate = String(raw).split(',')[0].trim();
  if (!SAFE_HOST_REGEX.test(candidate)) {
    return 'localhost:5173';
  }
  return candidate;
}

export function getSafeRequestOrigin(req: ApiRequest): string {
  const host = getSafeHost(req);
  const protoHeader = req.headers['x-forwarded-proto'];
  const rawProto = Array.isArray(protoHeader) ? protoHeader[0] : protoHeader || '';
  const firstProto = rawProto.split(',')[0].trim().toLowerCase();
  const proto =
    firstProto === 'https' || firstProto === 'http'
      ? firstProto
      : host.startsWith('localhost') || host.startsWith('127.0.0.1')
        ? 'http'
        : 'https';
  return `${proto}://${host}`;
}

export function applySecurityHeaders(res: ApiResponse, cacheControl = 'no-store'): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cache-Control', cacheControl);
}

export function verifyCsrfOrigin(req: ApiRequest): boolean {
  const method = (req.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }

  const originHeader = req.headers.origin;
  const refererHeader = req.headers.referer;
  const source = originHeader || refererHeader;

  // Non-browser API clients (curl, server-to-server) with no Origin/Referer: allow only if Sec-Fetch-Site isn't cross-site
  const secFetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  if (secFetchSite === 'cross-site') {
    return false;
  }
  if (!source) {
    return true;
  }

  try {
    const srcUrl = new URL(String(source));
    const expectedHost = getSafeHost(req).toLowerCase();
    return srcUrl.host.toLowerCase() === expectedHost;
  } catch {
    return false;
  }
}

export function hashRateLimitKey(scope: string, identifier: string): string {
  return crypto
    .createHash('sha256')
    .update(`menzil-rl:${scope}:${identifier.trim().toLowerCase()}`)
    .digest('hex');
}

export function generateOpaqueToken(bytes = 24): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function isValidSafeHttpsUrl(url: string): boolean {
  if (!url) return true;
  if (url.startsWith('/')) return !url.startsWith('//');
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

const ALLOWED_DOC_DATA_URL_PREFIXES = [
  'data:image/png;base64,',
  'data:image/jpeg;base64,',
  'data:image/jpg;base64,',
  'data:image/webp;base64,',
  'data:application/pdf;base64,',
];

const ALLOWED_SIGNATURE_DATA_URL_PREFIXES = [
  'data:image/png;base64,',
  'data:image/jpeg;base64,',
  'data:image/webp;base64,',
];

export function isValidDocumentDataUrl(
  dataUrl: string | undefined | null,
  maxBytes = 4 * 1024 * 1024,
  signatureOnly = false
): boolean {
  if (!dataUrl) return true;
  const trimmed = dataUrl.trim();
  if (!trimmed) return true;
  const lower = trimmed.toLowerCase();
  const prefixes = signatureOnly
    ? ALLOWED_SIGNATURE_DATA_URL_PREFIXES
    : ALLOWED_DOC_DATA_URL_PREFIXES;
  const matched = prefixes.find((p) => lower.startsWith(p));
  if (!matched) return false;

  const base64Part = trimmed.slice(matched.length);
  if (!/^[A-Za-z0-9+/=\s]+$/.test(base64Part)) return false;
  const approxDecodedBytes = Math.floor((base64Part.length * 3) / 4);
  return approxDecodedBytes > 0 && approxDecodedBytes <= maxBytes;
}

export function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\0/g, '').trim().slice(0, maxLen);
}

export function safeNumber(value: unknown, fallback = 0, min = 0, max = 1_000_000_000): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

export function safeInt(value: unknown, fallback = 0, min = 0, max = 1_000_000): number {
  return Math.round(safeNumber(value, fallback, min, max));
}

export function isValidMonth(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

export function isValidIsoDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export const SAFE_ID_REGEX = /^[a-zA-Z0-9._-]{1,120}$/;
export const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface CoGuestRecord {
  fullName: string;
  nationality: string;
  dob: string;
  idType: 'cin' | 'passport' | 'minor';
  idNumber: string;
  isMinor?: boolean;
  guardianConfirmed?: boolean;
  transactionId?: string;
  archivedAt?: string;
}

export function maskDocNumber(raw: string): string {
  const clean = raw.trim();
  if (!clean) return '';
  if (clean.length <= 3) return '•••';
  return `••••${clean.slice(-3)}`;
}

export function normalizeCoGuests(
  raw: unknown,
  options?: { maskId?: boolean; maxItems?: number; keepEmptySlots?: boolean }
): CoGuestRecord[] {
  const maxItems = options?.maxItems ?? 29;
  const maskId = options?.maskId === true;
  const keepEmptySlots = options?.keepEmptySlots === true;
  let arr: unknown[] = [];
  if (Array.isArray(raw)) {
    arr = raw;
  } else if (typeof raw === 'string' && raw.trim().startsWith('[')) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) arr = parsed;
    } catch {
      arr = [];
    }
  }
  const out: CoGuestRecord[] = [];
  for (const item of arr) {
    if (out.length >= maxItems) break;
    if (!item || typeof item !== 'object') {
      if (keepEmptySlots) {
        out.push({ fullName: '', nationality: '', dob: '', idType: 'cin', idNumber: '' });
      }
      continue;
    }
    const rec = item as Record<string, unknown>;
    const fullName = sanitizeText(rec.fullName, 120);
    const nationality = sanitizeText(rec.nationality, 80);
    const dob = sanitizeText(rec.dob, 16);
    const isMinor = rec.idType === 'minor' || rec.isMinor === true;
    const idType: 'cin' | 'passport' | 'minor' = isMinor
      ? 'minor'
      : rec.idType === 'passport'
        ? 'passport'
        : 'cin';
    const rawId = isMinor ? '' : sanitizeText(rec.idNumber, 60);
    const transactionId = isMinor ? '' : sanitizeText(rec.transactionId, 120);
    const archivedAt = sanitizeText(rec.archivedAt, 40);
    const guardianConfirmed = isMinor && rec.guardianConfirmed === true;
    if (!keepEmptySlots && !fullName && !rawId && !dob && !transactionId && !archivedAt && !isMinor) continue;
    const entry: CoGuestRecord = {
      fullName,
      nationality,
      dob: isValidIsoDate(dob) ? dob : '',
      idType,
      idNumber: maskId ? maskDocNumber(rawId) : rawId,
    };
    if (isMinor) {
      entry.isMinor = true;
      entry.guardianConfirmed = guardianConfirmed;
    }
    if (!maskId && transactionId) entry.transactionId = transactionId;
    if (archivedAt) entry.archivedAt = archivedAt;
    out.push(entry);
  }
  return out;
}

