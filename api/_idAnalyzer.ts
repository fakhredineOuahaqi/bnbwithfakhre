import crypto from 'node:crypto';
import { maskIdNumber } from './_houseRules.js';
import { isValidSafeHttpsUrl, sanitizeText } from './_security.js';

export type IdAnalyzerRegion = 'us' | 'eu';
export type KycStatus = '' | 'pending' | 'approved' | 'review' | 'declined';

export interface IdAnalyzerConfig {
  apiKey: string;
  region: IdAnalyzerRegion;
  baseUrl: string;
  profileId: string;
  webhookSecret: string;
}

export interface KycSummary {
  provider: 'idanalyzer';
  reference: string;
  transactionId: string;
  contractIdHint: string;
  status: KycStatus;
  verifiedName: string;
  docType: string;
  docNumberMasked: string;
  dob: string;
  expiry: string;
  nationality: string;
  faceMatch: number | null;
  liveness: string;
  verifiedAt: string | null;
}

export interface DocupassSessionResult {
  ok: true;
  reference: string;
  url: string;
}

export interface IdAnalyzerApiFailure {
  ok: false;
  httpStatus: number;
  code: string;
  message: string;
}

const MAX_WEBHOOK_AGE_SECONDS = 300;
const REGION_BASE_URLS: Record<IdAnalyzerRegion, string> = {
  us: 'https://api2.idanalyzer.com',
  eu: 'https://api2-eu.idanalyzer.com',
};

export function getIdAnalyzerConfig(): IdAnalyzerConfig {
  const apiKey = (process.env.IDANALYZER_API_KEY || '').trim();
  const rawRegion = (process.env.IDANALYZER_REGION || 'us').trim().toLowerCase();
  const region: IdAnalyzerRegion = rawRegion === 'eu' ? 'eu' : 'us';
  const profileId = (process.env.IDANALYZER_PROFILE_ID || 'security_medium').trim() || 'security_medium';
  const webhookSecret = (process.env.IDANALYZER_WEBHOOK_SECRET || '').trim();
  return {
    apiKey,
    region,
    baseUrl: REGION_BASE_URLS[region],
    profileId,
    webhookSecret,
  };
}

export function isIdAnalyzerConfigured(): boolean {
  return Boolean(getIdAnalyzerConfig().apiKey);
}

export function isIdAnalyzerWebhookConfigured(): boolean {
  return Boolean(getIdAnalyzerConfig().webhookSecret);
}

export function verifyIdAnalyzerWebhookSignature(
  rawBody: string,
  timestampHeader: string | undefined,
  signatureHeader: string | undefined,
  secret: string,
  nowSec = Math.floor(Date.now() / 1000)
): { ok: true } | { ok: false; reason: string } {
  const trimmedSecret = secret.trim();
  if (!trimmedSecret) {
    return { ok: false, reason: 'webhook_secret_missing' };
  }
  const tsRaw = (timestampHeader || '').trim();
  if (!/^\d{9,13}$/.test(tsRaw)) {
    return { ok: false, reason: 'invalid_timestamp' };
  }
  const tsNum = Number(tsRaw);
  const tsSeconds = tsRaw.length >= 13 ? Math.floor(tsNum / 1000) : tsNum;
  if (!Number.isFinite(tsSeconds) || Math.abs(nowSec - tsSeconds) > MAX_WEBHOOK_AGE_SECONDS) {
    return { ok: false, reason: 'timestamp_expired' };
  }

  const sigRaw = (signatureHeader || '').trim();
  if (!sigRaw) {
    return { ok: false, reason: 'missing_signature' };
  }

  const candidates = sigRaw
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part.startsWith('v1='))
    .map((part) => part.slice(3).trim().toLowerCase())
    .filter((hex) => /^[0-9a-f]{64}$/.test(hex));

  if (candidates.length === 0) {
    return { ok: false, reason: 'malformed_signature' };
  }

  const expected = crypto
    .createHmac('sha256', trimmedSecret)
    .update(`${tsRaw}.${rawBody}`, 'utf8')
    .digest();

  for (const hex of candidates) {
    const provided = Buffer.from(hex, 'hex');
    if (provided.length === expected.length && crypto.timingSafeEqual(expected, provided)) {
      return { ok: true };
    }
  }
  return { ok: false, reason: 'signature_mismatch' };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function readFieldString(obj: Record<string, unknown> | null, keys: string[]): string {
  if (!obj) return '';
  for (const key of keys) {
    const raw = obj[key];
    if (raw === undefined || raw === null) continue;
    if (typeof raw === 'string') {
      const cleaned = raw.trim();
      if (cleaned) return cleaned;
    } else if (typeof raw === 'number' && Number.isFinite(raw)) {
      return String(raw);
    } else if (Array.isArray(raw) && raw.length > 0) {
      const first = raw[0];
      if (typeof first === 'string' && first.trim()) return first.trim();
      const rec = asRecord(first);
      if (rec && typeof rec.value === 'string' && rec.value.trim()) return rec.value.trim();
      if (rec && typeof rec.value === 'number' && Number.isFinite(rec.value)) return String(rec.value);
    } else {
      const rec = asRecord(raw);
      if (rec && typeof rec.value === 'string' && rec.value.trim()) return rec.value.trim();
      if (rec && typeof rec.value === 'number' && Number.isFinite(rec.value)) return String(rec.value);
    }
  }
  return '';
}

function normalizeDecision(raw: unknown): KycStatus {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return '';
  if (s === 'accept' || s === 'accepted' || s === 'approve' || s === 'approved' || s === 'pass' || s === 'verified' || s === 'completed') {
    return 'approved';
  }
  if (s === 'reject' || s === 'rejected' || s === 'decline' || s === 'declined' || s === 'fail' || s === 'failed') {
    return 'declined';
  }
  if (s === 'review' || s === 'manual_review' || s === 'warning' || s === 'suspect') {
    return 'review';
  }
  if (s === 'pending' || s === 'created' || s === 'processing' || s === 'waiting' || s === 'open' || s === 'in_progress') {
    return 'pending';
  }
  return '';
}

function normalizeDocType(raw: string): string {
  const s = raw.trim().toLowerCase();
  if (!s) return '';
  if (s === 'p' || s.includes('passport') || s.includes('passeport')) return 'passport';
  if (s === 'i' || s === 'id' || s.includes('cin') || s.includes('cnie') || s.includes('identity') || s.includes('national')) {
    return 'cin';
  }
  if (s === 'r' || s.includes('residence') || s.includes('séjour') || s.includes('sejour')) return 'residence';
  if (s === 'd' || s.includes('driver') || s.includes('permis')) return 'dl';
  return sanitizeText(s, 24);
}

function normalizeScore(raw: unknown): number | null {
  if (raw === undefined || raw === null || raw === '') return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) return null;
  const pct = num <= 1 ? num * 100 : num;
  if (pct > 100) return 100;
  return Math.round(pct * 100) / 100;
}

function parseContractIdHint(customData: string): string {
  const m = /^contract:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(customData.trim());
  return m ? m[1] : '';
}

/**
 * Extracts strictly non-image verified identity metadata from an ID Analyzer v2
 * webhook event, DocuPass lookup, or Transaction lookup payload.
 * Raw ID document photos, cropped images, selfies, and vault URLs are NEVER retained.
 */
export function extractVerifiedKycSummary(payload: Record<string, unknown>): KycSummary {
  const nestedData = asRecord(payload.data);
  const nestedResult = asRecord(payload.result);
  const nestedTransaction = asRecord(payload.transaction);
  const nestedDocupass = asRecord(payload.docupass);

  const ocrData =
    asRecord(nestedResult?.data) ||
    asRecord(nestedTransaction?.data) ||
    asRecord(nestedData?.data) ||
    nestedData ||
    nestedResult ||
    payload;

  const faceObj =
    asRecord(payload.face) ||
    asRecord(nestedData?.face) ||
    asRecord(nestedResult?.face) ||
    asRecord(nestedTransaction?.face) ||
    null;

  const livenessObj =
    asRecord(payload.liveness) ||
    asRecord(nestedData?.liveness) ||
    asRecord(nestedResult?.liveness) ||
    asRecord(nestedTransaction?.liveness) ||
    null;

  const reference = sanitizeText(
    readFieldString(payload, ['reference', 'docupassReference', 'docupass_reference']) ||
      readFieldString(nestedDocupass, ['reference', 'id']) ||
      readFieldString(nestedData, ['reference', 'docupass_reference']) ||
      readFieldString(nestedTransaction, ['reference']),
    120
  );

  const transactionId = sanitizeText(
    readFieldString(payload, ['transactionId', 'transaction_id']) ||
      readFieldString(nestedData, ['transactionId', 'transaction_id']) ||
      readFieldString(nestedResult, ['transactionId', 'transaction_id']) ||
      readFieldString(nestedTransaction, ['id', 'transactionId', 'transaction_id']),
    120
  );

  const customData =
    readFieldString(payload, ['customData', 'custom_data']) ||
    readFieldString(nestedDocupass, ['customData', 'custom_data']) ||
    readFieldString(nestedData, ['customData', 'custom_data']) ||
    readFieldString(nestedTransaction, ['customData', 'custom_data']);

  const decisionRaw =
    readFieldString(payload, ['decision', 'status', 'result', 'verificationStatus']) ||
    readFieldString(nestedTransaction, ['decision', 'status']) ||
    readFieldString(nestedResult, ['decision', 'status']) ||
    readFieldString(nestedData, ['decision', 'status']) ||
    readFieldString(nestedDocupass, ['status']);

  let status = normalizeDecision(decisionRaw);
  const eventName = readFieldString(payload, ['event', 'type']).toLowerCase();
  if (!status && eventName) {
    if (eventName.includes('approved') || eventName.includes('accepted')) status = 'approved';
    else if (eventName.includes('declined') || eventName.includes('rejected') || eventName.includes('failed')) status = 'declined';
    else if (eventName.includes('review')) status = 'review';
    else if (eventName.includes('created') || eventName.includes('pending')) status = 'pending';
  }

  const fullNameDirect = readFieldString(ocrData, ['fullName', 'fullname', 'full_name', 'name']);
  const firstName = readFieldString(ocrData, ['firstName', 'firstname', 'first_name', 'givenNames']);
  const lastName = readFieldString(ocrData, ['lastName', 'lastname', 'last_name', 'surname']);
  const verifiedName = sanitizeText(fullNameDirect || [firstName, lastName].filter(Boolean).join(' '), 160);

  const rawDocType =
    readFieldString(ocrData, ['documentType', 'document_type', 'docType']) ||
    readFieldString(nestedData, ['documentType', 'document_type']) ||
    readFieldString(payload, ['documentType', 'document_type']);
  const docType = normalizeDocType(rawDocType);

  const rawDocNumber = readFieldString(ocrData, [
    'documentNumber',
    'document_number',
    'idNumber',
    'id_number',
    'personalNumber',
  ]);
  const docNumberMasked = rawDocNumber ? maskIdNumber(rawDocNumber.toUpperCase()) : '';

  const dob = sanitizeText(readFieldString(ocrData, ['dob', 'dateOfBirth', 'date_of_birth', 'birthDate']), 32);
  const expiry = sanitizeText(readFieldString(ocrData, ['expiry', 'expirationDate', 'expiryDate', 'dateOfExpiry']), 32);
  const nationality = sanitizeText(
    readFieldString(ocrData, ['nationalityFull', 'nationality', 'issuerOrg_full', 'issuerOrg_iso3', 'country']),
    64
  );

  const faceMatch = normalizeScore(
    faceObj?.confidence ??
      faceObj?.score ??
      faceObj?.matchConfidence ??
      (faceObj?.isIdentical === true ? 100 : faceObj?.isIdentical === false ? 0 : undefined)
  );

  let liveness = '';
  const livenessRaw = readFieldString(livenessObj, ['status', 'decision', 'result']);
  if (livenessRaw) {
    const lv = livenessRaw.toLowerCase();
    if (lv.includes('pass') || lv.includes('live') || lv.includes('accept') || lv === 'ok' || lv === 'real') {
      liveness = 'pass';
    } else if (lv.includes('fail') || lv.includes('spoof') || lv.includes('reject') || lv.includes('fake')) {
      liveness = 'fail';
    } else if (lv.includes('review')) {
      liveness = 'review';
    }
  } else if (livenessObj && typeof livenessObj.live === 'boolean') {
    liveness = livenessObj.live ? 'pass' : 'fail';
  } else if (livenessObj && typeof livenessObj.isLive === 'boolean') {
    liveness = livenessObj.isLive ? 'pass' : 'fail';
  }

  const isTerminal = status === 'approved' || status === 'review' || status === 'declined';

  return {
    provider: 'idanalyzer',
    reference,
    transactionId,
    contractIdHint: parseContractIdHint(customData),
    status,
    verifiedName,
    docType,
    docNumberMasked,
    dob,
    expiry,
    nationality,
    faceMatch,
    liveness,
    verifiedAt: isTerminal ? new Date().toISOString() : null,
  };
}

function parseApiError(httpStatus: number, json: Record<string, unknown> | null): IdAnalyzerApiFailure {
  const errObj = asRecord(json?.error);
  const code = sanitizeText(errObj?.code || json?.code || `HTTP_${httpStatus}`, 64) || `HTTP_${httpStatus}`;
  const message =
    sanitizeText(errObj?.message || json?.message || 'ID Analyzer API request failed.', 240) ||
    'ID Analyzer API request failed.';
  return { ok: false, httpStatus, code, message };
}

export async function createDocupassSession(input: {
  contractId: string;
  fullName?: string;
  phone?: string;
  language?: 'fr' | 'en';
}): Promise<DocupassSessionResult | IdAnalyzerApiFailure> {
  const cfg = getIdAnalyzerConfig();
  if (!cfg.apiKey) {
    return {
      ok: false,
      httpStatus: 503,
      code: 'kyc_not_configured',
      message: 'ID Analyzer API key is not configured on the server.',
    };
  }

  const payload: Record<string, unknown> = {
    mode: 0, // Document scan + biometric face match
    profile: cfg.profileId,
    contractFormat: 'pdf',
    contractGenerate: '',
    reusable: false,
    customData: `contract:${input.contractId}`,
    language: input.language === 'fr' ? 'fr' : 'en',
  };
  if (input.phone && input.phone.trim()) payload.userPhone = input.phone.trim().slice(0, 40);
  if (input.fullName && input.fullName.trim()) payload.verifyName = input.fullName.trim().slice(0, 120);

  const resp = await fetch(`${cfg.baseUrl}/docupass`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Api-Key': cfg.apiKey,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15_000),
  });

  const json = (await resp.json().catch(() => null)) as Record<string, unknown> | null;
  if (!resp.ok || !json || json.error || json.success === false) {
    return parseApiError(resp.status || 502, json);
  }

  const data = asRecord(json.data) || json;
  const reference = sanitizeText(data.reference || json.reference, 120);
  const url = sanitizeText(data.url || json.url, 500);
  if (!reference || !url || !isValidSafeHttpsUrl(url) || !url.startsWith('https://')) {
    return {
      ok: false,
      httpStatus: 502,
      code: 'invalid_docupass_response',
      message: 'ID Analyzer did not return a valid hosted verification link.',
    };
  }

  return { ok: true, reference, url };
}

export async function fetchDocupassSummary(
  reference: string
): Promise<{ ok: true; summary: KycSummary } | IdAnalyzerApiFailure> {
  const cfg = getIdAnalyzerConfig();
  if (!cfg.apiKey) {
    return { ok: false, httpStatus: 503, code: 'kyc_not_configured', message: 'ID Analyzer not configured.' };
  }
  const safeRef = sanitizeText(reference, 120);
  if (!safeRef) {
    return { ok: false, httpStatus: 400, code: 'invalid_reference', message: 'Missing DocuPass reference.' };
  }

  const resp = await fetch(`${cfg.baseUrl}/docupass/${encodeURIComponent(safeRef)}`, {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
      'X-Api-Key': cfg.apiKey,
    },
    signal: AbortSignal.timeout(12_000),
  });

  const json = (await resp.json().catch(() => null)) as Record<string, unknown> | null;
  if (!resp.ok || !json || json.error || json.success === false) {
    return parseApiError(resp.status || 502, json);
  }

  const summary = extractVerifiedKycSummary(json);
  if (!summary.reference) summary.reference = safeRef;

  // If DocuPass links to a completed transaction, pull its verified metadata (still discarding all images!)
  if (summary.transactionId && (!summary.verifiedName || !summary.docNumberMasked || summary.faceMatch === null)) {
    const txRes = await fetchTransactionSummary(summary.transactionId).catch(() => null);
    if (txRes && txRes.ok) {
      return {
        ok: true,
        summary: {
          ...summary,
          ...txRes.summary,
          reference: summary.reference || txRes.summary.reference,
          status: txRes.summary.status || summary.status,
          verifiedName: txRes.summary.verifiedName || summary.verifiedName,
          docType: txRes.summary.docType || summary.docType,
          docNumberMasked: txRes.summary.docNumberMasked || summary.docNumberMasked,
          dob: txRes.summary.dob || summary.dob,
          expiry: txRes.summary.expiry || summary.expiry,
          nationality: txRes.summary.nationality || summary.nationality,
          faceMatch: txRes.summary.faceMatch ?? summary.faceMatch,
          liveness: txRes.summary.liveness || summary.liveness,
          verifiedAt: txRes.summary.verifiedAt || summary.verifiedAt,
        },
      };
    }
  }

  return { ok: true, summary };
}

export async function fetchTransactionSummary(
  transactionId: string
): Promise<{ ok: true; summary: KycSummary } | IdAnalyzerApiFailure> {
  const cfg = getIdAnalyzerConfig();
  if (!cfg.apiKey) {
    return { ok: false, httpStatus: 503, code: 'kyc_not_configured', message: 'ID Analyzer not configured.' };
  }
  const safeTxId = sanitizeText(transactionId, 120);
  if (!safeTxId) {
    return { ok: false, httpStatus: 400, code: 'invalid_transaction', message: 'Missing transaction ID.' };
  }

  const resp = await fetch(`${cfg.baseUrl}/transaction/${encodeURIComponent(safeTxId)}`, {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
      'X-Api-Key': cfg.apiKey,
    },
    signal: AbortSignal.timeout(12_000),
  });

  const json = (await resp.json().catch(() => null)) as Record<string, unknown> | null;
  if (!resp.ok || !json || json.error || json.success === false) {
    return parseApiError(resp.status || 502, json);
  }

  const summary = extractVerifiedKycSummary(json);
  if (!summary.transactionId) summary.transactionId = safeTxId;
  return { ok: true, summary };
}

function stripDataUrlPrefix(dataUrl: string): string {
  const trimmed = dataUrl.trim();
  const commaIdx = trimmed.indexOf(',');
  if (trimmed.toLowerCase().startsWith('data:') && commaIdx > 0) {
    return trimmed.slice(commaIdx + 1).replace(/\s+/g, '');
  }
  return trimmed.replace(/\s+/g, '');
}

function extractScanWarnings(json: Record<string, unknown>): string[] {
  const raw = json.warning;
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    const rec = asRecord(item);
    const desc = sanitizeText(rec?.description || rec?.message || (typeof item === 'string' ? item : ''), 140);
    if (desc && !out.includes(desc)) out.push(desc);
    if (out.length >= 3) break;
  }
  return out;
}

export async function scanDocumentWithIdAnalyzer(input: {
  contractId: string;
  documentFront: string;
  documentBack?: string;
  facePhoto?: string;
}): Promise<{ ok: true; summary: KycSummary; warnings: string[] } | IdAnalyzerApiFailure> {
  const cfg = getIdAnalyzerConfig();
  if (!cfg.apiKey) {
    return {
      ok: false,
      httpStatus: 503,
      code: 'kyc_not_configured',
      message: 'ID Analyzer API key is not configured on the server.',
    };
  }

  const frontB64 = stripDataUrlPrefix(input.documentFront);
  if (!frontB64 || frontB64.length < 100) {
    return {
      ok: false,
      httpStatus: 400,
      code: 'invalid_document',
      message: 'Please attach a valid ID photo or PDF.',
    };
  }

  const payload: Record<string, unknown> = {
    profile: cfg.profileId,
    document: frontB64,
    customData: `contract:${input.contractId}`,
  };
  if (input.documentBack && input.documentBack.trim()) {
    const backB64 = stripDataUrlPrefix(input.documentBack);
    if (backB64.length >= 100) payload.documentBack = backB64;
  }
  if (input.facePhoto && input.facePhoto.trim()) {
    const faceB64 = stripDataUrlPrefix(input.facePhoto);
    if (faceB64.length >= 100) payload.face = faceB64;
  }

  const resp = await fetch(`${cfg.baseUrl}/scan`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Api-Key': cfg.apiKey,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(30_000),
  });

  const json = (await resp.json().catch(() => null)) as Record<string, unknown> | null;
  if (!resp.ok || !json || json.error || json.success === false) {
    return parseApiError(resp.status || 502, json);
  }

  const summary = extractVerifiedKycSummary(json);
  const warnings = extractScanWarnings(json);
  if (!summary.status) {
    summary.status = summary.transactionId ? 'review' : 'declined';
  }
  if (!summary.verifiedAt && (summary.status === 'approved' || summary.status === 'review' || summary.status === 'declined')) {
    summary.verifiedAt = new Date().toISOString();
  }
  return { ok: true, summary, warnings };
}

