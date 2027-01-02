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
  coGuestProfileId: string;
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

export interface EvaluatedKycSync {
  summary: KycSummary;
  warnings: string[];
  issues: KycIssue[];
  nextStatus: KycStatus;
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
const UNIFIED_ID_ANALYZER_PROFILE_ID = 'a1d7fdafc33c48e588748a086bc4c9e3';
const REGION_BASE_URLS: Record<IdAnalyzerRegion, string> = {
  us: 'https://api2.idanalyzer.com',
  eu: 'https://api2-eu.idanalyzer.com',
};

export function getIdAnalyzerConfig(): IdAnalyzerConfig {
  const apiKey = (process.env.IDANALYZER_API_KEY || '').trim();
  const rawRegion = (process.env.IDANALYZER_REGION || 'us').trim().toLowerCase();
  const region: IdAnalyzerRegion = rawRegion === 'eu' ? 'eu' : 'us';
  const unifiedProfileId =
    (process.env.IDANALYZER_UNIFIED_PROFILE_ID || UNIFIED_ID_ANALYZER_PROFILE_ID).trim() ||
    UNIFIED_ID_ANALYZER_PROFILE_ID;
  const webhookSecret = (process.env.IDANALYZER_WEBHOOK_SECRET || '').trim();
  return {
    apiKey,
    region,
    baseUrl: REGION_BASE_URLS[region],
    profileId: unifiedProfileId,
    coGuestProfileId: unifiedProfileId,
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
  if (s === 'accept' || s === 'accepted' || s === 'approve' || s === 'approved' || s === 'pass' || s === 'passed' || s === 'verified') {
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

function isCompletedTimestamp(raw: unknown): boolean {
  if (typeof raw === 'number') return Number.isFinite(raw) && raw > 0;
  if (typeof raw === 'string') {
    const t = raw.trim();
    if (!t || t === '0') return false;
    const asNum = Number(t);
    if (Number.isFinite(asNum)) return asNum > 0;
    return true;
  }
  return false;
}

function parseContractIdHint(customData: string): string {
  const m = /^contract:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(customData.trim());
  return m ? m[1] : '';
}

const DOC_NUMBER_KEYS = [
  'documentNumber',
  'document_number',
  'idNumber',
  'id_number',
  'personalNumber',
  'personal_number',
];

function extractRawDocNumber(payload: Record<string, unknown>): string {
  const nestedFinalTx = asRecord(payload.finalTransaction) || asRecord(payload.final_transaction);
  const nestedData = asRecord(payload.data);
  const nestedResult = asRecord(payload.result);
  const nestedTransaction = asRecord(payload.transaction);
  const candidates = [
    asRecord(nestedFinalTx?.data),
    asRecord(nestedResult?.data),
    asRecord(nestedTransaction?.data),
    asRecord(nestedData?.data),
    nestedData,
    nestedResult,
    nestedFinalTx,
    nestedTransaction,
    payload,
  ];
  for (const obj of candidates) {
    const val = readFieldString(obj, DOC_NUMBER_KEYS);
    if (val) return sanitizeText(val.toUpperCase(), 60);
  }
  return '';
}

/**
 * Extracts strictly non-image verified identity metadata from an ID Analyzer v2
 * webhook event, DocuPass lookup (incl. `finalTransaction` & string `docupass`),
 * or Transaction lookup payload (incl. `scores`).
 * Raw ID document photos, cropped images, selfies, and vault URLs are NEVER retained.
 */
export function extractVerifiedKycSummary(payload: Record<string, unknown>): KycSummary {
  const nestedFinalTx = asRecord(payload.finalTransaction) || asRecord(payload.final_transaction);
  const nestedData = asRecord(payload.data);
  const nestedResult = asRecord(payload.result);
  const nestedTransaction = asRecord(payload.transaction);
  const nestedDocupass = asRecord(payload.docupass);
  const docupassRefString = typeof payload.docupass === 'string' ? payload.docupass.trim() : '';

  const ocrData =
    asRecord(nestedFinalTx?.data) ||
    asRecord(nestedResult?.data) ||
    asRecord(nestedTransaction?.data) ||
    asRecord(nestedData?.data) ||
    nestedData ||
    nestedResult ||
    nestedFinalTx ||
    payload;

  const faceObj =
    asRecord(payload.face) ||
    asRecord(nestedFinalTx?.face) ||
    asRecord(nestedData?.face) ||
    asRecord(nestedResult?.face) ||
    asRecord(nestedTransaction?.face) ||
    null;

  const livenessObj =
    asRecord(payload.liveness) ||
    asRecord(nestedFinalTx?.liveness) ||
    asRecord(nestedData?.liveness) ||
    asRecord(nestedResult?.liveness) ||
    asRecord(nestedTransaction?.liveness) ||
    null;

  const scoresObj =
    asRecord(payload.scores) ||
    asRecord(nestedFinalTx?.scores) ||
    asRecord(nestedData?.scores) ||
    asRecord(nestedResult?.scores) ||
    asRecord(nestedTransaction?.scores) ||
    null;

  const reference = sanitizeText(
    readFieldString(payload, ['reference', 'docupassReference', 'docupass_reference']) ||
      docupassRefString ||
      readFieldString(nestedDocupass, ['reference', 'id']) ||
      readFieldString(nestedFinalTx, ['reference', 'docupass', 'docupassReference']) ||
      readFieldString(nestedData, ['reference', 'docupass_reference']) ||
      readFieldString(nestedTransaction, ['reference']),
    120
  );

  const transactionId = sanitizeText(
    readFieldString(payload, ['transactionId', 'transaction_id']) ||
      readFieldString(nestedFinalTx, ['id', 'transactionId', 'transaction_id']) ||
      readFieldString(nestedData, ['transactionId', 'transaction_id']) ||
      readFieldString(nestedResult, ['transactionId', 'transaction_id']) ||
      readFieldString(nestedTransaction, ['id', 'transactionId', 'transaction_id']) ||
      (!reference ? readFieldString(payload, ['id']) : ''),
    120
  );

  const customData =
    readFieldString(payload, ['customData', 'custom_data']) ||
    readFieldString(nestedFinalTx, ['customData', 'custom_data']) ||
    readFieldString(nestedDocupass, ['customData', 'custom_data']) ||
    readFieldString(nestedData, ['customData', 'custom_data']) ||
    readFieldString(nestedTransaction, ['customData', 'custom_data']);

  const nestedReview =
    asRecord(payload.review) ||
    asRecord(nestedTransaction?.review) ||
    asRecord(nestedFinalTx?.review);

  const decisionRaw =
    readFieldString(payload, ['manualDecision', 'manual_decision', 'reviewDecision', 'review_decision']) ||
    readFieldString(nestedTransaction, ['manualDecision', 'manual_decision', 'reviewDecision', 'review_decision']) ||
    readFieldString(nestedReview, ['decision', 'status', 'result']) ||
    readFieldString(payload, ['decision', 'status', 'result', 'verificationStatus']) ||
    readFieldString(nestedFinalTx, ['decision', 'status']) ||
    readFieldString(nestedTransaction, ['decision', 'status']) ||
    readFieldString(nestedResult, ['decision', 'status']) ||
    readFieldString(nestedData, ['decision', 'status']) ||
    readFieldString(nestedDocupass, ['decision', 'status']);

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
    readFieldString(nestedFinalTx, ['documentType', 'document_type']) ||
    readFieldString(nestedData, ['documentType', 'document_type']) ||
    readFieldString(payload, ['documentType', 'document_type']);
  const docType = normalizeDocType(rawDocType);

  const rawDocNumber = extractRawDocNumber(payload);
  const docNumberMasked = rawDocNumber ? maskIdNumber(rawDocNumber) : '';

  const dob = sanitizeText(readFieldString(ocrData, ['dob', 'dateOfBirth', 'date_of_birth', 'birthDate']), 32);
  const expiry = sanitizeText(readFieldString(ocrData, ['expiry', 'expirationDate', 'expiryDate', 'dateOfExpiry']), 32);
  const nationality = sanitizeText(
    readFieldString(ocrData, ['nationalityFull', 'nationality', 'issuerOrg_full', 'issuerOrg_iso3', 'country']),
    64
  );

  const scoresFaceRec = asRecord(scoresObj?.face);
  const faceMatch = normalizeScore(
    faceObj?.confidence ??
      faceObj?.score ??
      faceObj?.matchConfidence ??
      scoresFaceRec?.confidence ??
      scoresFaceRec?.score ??
      scoresObj?.face ??
      scoresObj?.faceMatch ??
      scoresObj?.faceSimilarity ??
      scoresObj?.match ??
      (faceObj?.isIdentical === true ? 100 : faceObj?.isIdentical === false ? 0 : undefined)
  );

  let liveness = '';
  const scoresLiveRec = asRecord(scoresObj?.liveness);
  const livenessRaw =
    readFieldString(livenessObj, ['status', 'decision', 'result']) ||
    readFieldString(scoresLiveRec, ['status', 'decision', 'result']);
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
  } else if (typeof scoresObj?.liveness === 'number' || typeof scoresObj?.livenessScore === 'number') {
    const lvPct = normalizeScore(scoresObj?.liveness ?? scoresObj?.livenessScore);
    if (lvPct !== null) liveness = lvPct >= 50 ? 'pass' : 'fail';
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

export interface KycIssue {
  field: 'name' | 'dob' | 'document' | 'photo' | 'expiry' | 'face' | 'back' | 'system';
  messageFr: string;
  messageEn: string;
  tipFr: string;
  tipEn: string;
}

function normalizeNameTokens(raw: string): string[] {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2);
}

// Common optical misreads on Moroccan CNIE / Passport polycarbonate cards (e.g. capital O read as Q -> QUAHAQI)
function toOcrSkeleton(token: string): string {
  return token
    .replace(/vv/g, 'w')
    .replace(/0/g, 'o')
    .replace(/q/g, 'o')
    .replace(/[1l]/g, 'i')
    .replace(/5/g, 's')
    .replace(/8/g, 'b');
}

// Light Arabic->Latin transliteration normalization (e.g. OUAHAQI/OUAHAKI, MOHAMMED/MOHAMED)
function toMoroccanPhonetic(token: string): string {
  return token
    .replace(/ph/g, 'f')
    .replace(/q/g, 'k')
    .replace(/ou/g, 'u')
    .replace(/y/g, 'i')
    .replace(/(.)\1+/g, '$1');
}

function damerauLevenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + 1);
      }
    }
  }
  return dp[m][n];
}

export function matchNameToken(expected: string, candidate: string): 'exact' | 'ocr_fuzzy' | 'none' {
  if (!expected || !candidate) return 'none';
  if (expected === candidate || candidate.includes(expected) || expected.includes(candidate)) {
    return 'exact';
  }
  const minLen = Math.min(expected.length, candidate.length);
  if (minLen < 4) return 'none';

  // 1. Exact OCR glyph lookalike match (e.g. OUAHAQI <-> QUAHAQI, OUAHAKI <-> QUAHAKI, 0MAR <-> OMAR)
  const skelExp = toOcrSkeleton(expected);
  const skelCand = toOcrSkeleton(candidate);
  if (skelExp === skelCand) return 'ocr_fuzzy';

  // 2. Leading Q<->O OCR fix + Arabic-Latin phonetic equivalence (e.g. OUHAKI <-> QUAHAQI, MOHAMMED <-> MOHAMED)
  const stripLeadQ = (s: string) => (s.length >= 5 && s.startsWith('q') ? `o${s.slice(1)}` : s);
  const phExp = toMoroccanPhonetic(stripLeadQ(expected));
  const phCand = toMoroccanPhonetic(stripLeadQ(candidate));
  if (phExp.length >= 4 && phExp === phCand) return 'ocr_fuzzy';

  // 3. Strictly bounded 1-character typo/OCR error on longer tokens (never approves short/different names)
  if (minLen >= 5 && damerauLevenshtein(skelExp, skelCand) <= 1) return 'ocr_fuzzy';
  if (Math.min(phExp.length, phCand.length) >= 5 && damerauLevenshtein(phExp, phCand) <= 1) {
    return 'ocr_fuzzy';
  }

  return 'none';
}

function normalizeDobIso(raw: string): string {
  const s = raw.trim();
  if (!s) return '';
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/.exec(s);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return '';
}

export function buildPersonalizedKycIssues(params: {
  warnings: string[];
  summary: KycSummary;
  expectedFirstName?: string;
  expectedLastName?: string;
  expectedDob?: string;
}): KycIssue[] {
  const issues: KycIssue[] = [];
  const seen = new Set<string>();
  const pushIssue = (issue: KycIssue) => {
    const key = `${issue.field}:${issue.messageEn}`;
    if (!seen.has(key)) {
      seen.add(key);
      issues.push(issue);
    }
  };

  // 1. Direct name comparison against First Name + Last Name typed in Step 2 (with safe OCR glyph tolerance)
  const expectedFull = [params.expectedFirstName || '', params.expectedLastName || ''].filter(Boolean).join(' ').trim();
  if (expectedFull && params.summary.verifiedName) {
    const expTokens = normalizeNameTokens(expectedFull);
    const ocrTokens = normalizeNameTokens(params.summary.verifiedName);
    if (expTokens.length > 0 && ocrTokens.length > 0) {
      const missing = expTokens.filter(
        (t) => !ocrTokens.some((o) => matchNameToken(t, o) !== 'none')
      );
      if (missing.length > 0) {
        pushIssue({
          field: 'name',
          messageFr: `Le nom lu sur la pièce (« ${params.summary.verifiedName} ») ne correspond pas exactement à « ${expectedFull} ».`,
          messageEn: `Name on the document ("${params.summary.verifiedName}") does not match "${expectedFull}".`,
          tipFr: 'Revenez à l’étape précédente pour corriger l’orthographe exacte (comme sur votre CNIE / Passeport) ou vérifiez que vous importez votre propre pièce.',
          tipEn: 'Go back to Step 2 to match the exact spelling on your CNIE / Passport, or upload your own document.',
        });
      }
    }
  }

  // 2. Direct Date of Birth comparison
  const expDob = normalizeDobIso(params.expectedDob || '');
  const ocrDob = normalizeDobIso(params.summary.dob || '');
  if (expDob && ocrDob && expDob !== ocrDob) {
    pushIssue({
      field: 'dob',
      messageFr: `La date de naissance sur la pièce (${ocrDob}) ne correspond pas à celle saisie (${expDob}).`,
      messageEn: `Date of birth on the document (${ocrDob}) does not match what you entered (${expDob}).`,
      tipFr: 'Corrigez votre date de naissance à l’étape « Vos informations » puis relancez la vérification.',
      tipEn: 'Update your date of birth in Step 2 and re-run verification.',
    });
  }

  // 3. Liveness / face match checks
  if (params.summary.liveness === 'fail') {
    pushIssue({
      field: 'face',
      messageFr: 'Le contrôle du vivant sur le selfie a échoué.',
      messageEn: 'Selfie liveness check did not pass.',
      tipFr: 'Prenez une photo nette en direct, bien éclairée, sans utiliser un écran ou une autre photo.',
      tipEn: 'Take a fresh, well-lit live selfie without photographing a screen or printout.',
    });
  }
  let emittedFaceMismatch = false;
  if (params.summary.faceMatch !== null && params.summary.faceMatch < 60 && params.summary.status !== 'approved') {
    emittedFaceMismatch = true;
    pushIssue({
      field: 'face',
      messageFr: `Ressemblance faciale insuffisante (${Math.round(params.summary.faceMatch)} %).`,
      messageEn: `Face match confidence is too low (${Math.round(params.summary.faceMatch)}%).`,
      tipFr: 'Vérifiez qu’il n’y a aucun reflet sur la photo de la carte et prenez un selfie droit en pleine lumière (sans filtre ni lunettes). Si votre CNIE est ancienne, utilisez votre Passeport ou « Scan caméra ».',
      tipEn: 'Remove glare over your ID portrait and take an upright selfie in bright even light (no filters or glasses). For older CNIE cards, try your Passport or "Live camera".',
    });
  }

  // 4. Localize ID Analyzer warning[] strings into crystal-clear FR / EN guidance
  // Do NOT emit alarming warning cards when the overall status is already approved (only name/DOB mismatch downgrades approved -> review).
  if (params.summary.status !== 'approved') {
    for (const raw of params.warnings) {
      const w = raw.toLowerCase();
      if (/expir/.test(w)) {
        pushIssue({
          field: 'expiry',
          messageFr: 'Cette pièce d’identité semble expirée.',
          messageEn: 'This identity document appears to be expired.',
          tipFr: 'Importez un Passeport ou une CNIE en cours de validité.',
          tipEn: 'Please upload a valid, unexpired Passport or national ID.',
        });
      } else if (/back|reverse|both side|rear|mrz/.test(w)) {
        pushIssue({
          field: 'back',
          messageFr: 'Le verso de votre pièce est requis ou illisible.',
          messageEn: 'The back side of your ID is required or unreadable.',
          tipFr: 'Pour une CNIE marocaine, ajoutez aussi une photo nette du verso (bande MRZ au dos).',
          tipEn: 'For a Moroccan CNIE, attach a clear photo of the back side (MRZ zone).',
        });
      } else if (/multiple\s+face|more\s+than\s+one\s+face/.test(w)) {
        pushIssue({
          field: 'face',
          messageFr: `Plusieurs visages détectés sur la photo (${raw}).`,
          messageEn: `Multiple faces detected in the photo (${raw}).`,
          tipFr: 'Prenez un selfie seul(e), sans personne visible derrière vous.',
          tipEn: 'Take a selfie alone with no other faces in the background.',
        });
      } else if (/(no\s+face|face\s+not\s+(found|detected)|missing\s+face|unable\s+to\s+detect.*face|cannot\s+detect.*face)/.test(w)) {
        const isDocFace = /\b(document|card|id|passport|cnie)\b/.test(w) && !/\b(selfie|probe|live|uploaded)\b/.test(w);
        pushIssue({
          field: isDocFace ? 'photo' : 'face',
          messageFr: isDocFace
            ? `La photo portrait sur la pièce d’identité est illisible (${raw}).`
            : `Aucun visage détecté sur votre selfie (${raw}).`,
          messageEn: isDocFace
            ? `The portrait photo on your ID card could not be read (${raw}).`
            : `No face was detected in your selfie (${raw}).`,
          tipFr: isDocFace
            ? 'Reprenez le recto de votre CNIE / Passeport sans flash ni reflet sur la photo d’identité.'
            : 'Prenez un selfie net, bien éclairé et droit (utilisez ↻ si la photo est de côté).',
          tipEn: isDocFace
            ? 'Retake the front of your ID / Passport with no flash glare over the portrait photo.'
            : 'Take a clear, well-lit, upright selfie (tap ↻ if rotated sideways).',
        });
      } else if (/(face.*liveness|selfie.*liveness|face.*spoof|fake.*face|deepfake|presentation\s+attack)/.test(w)) {
        pushIssue({
          field: 'face',
          messageFr: `Contrôle du vivant sur le selfie à refaire (${raw}).`,
          messageEn: `Selfie liveness check flagged (${raw}).`,
          tipFr: 'Utilisez le bouton « Prendre selfie » directement avec la caméra (évitez les captures d’écran, filtres ou photos WhatsApp).',
          tipEn: 'Use the "Take selfie" camera button directly (avoid screenshots, filters, or WhatsApp-forwarded photos).',
        });
      } else if (/(sunglass|glasses|hat|mask|occlud|face.*cover|eyes?\s+closed)/.test(w)) {
        pushIssue({
          field: 'face',
          messageFr: `Visage partiellement masqué sur le selfie (${raw}).`,
          messageEn: `Face is partially covered in the selfie (${raw}).`,
          tipFr: 'Retirez lunettes, casquette ou masque et gardez les yeux ouverts face à la lumière.',
          tipEn: 'Remove sunglasses, hats, or masks and keep your eyes open in even lighting.',
        });
      } else if (/(face.*(not\s+identical|mismatch|different|similarity|confidence|score)|biometric.*fail|not\s+identical)/.test(w)) {
        if (emittedFaceMismatch) continue;
        emittedFaceMismatch = true;
        const scoreMatch = /0\.\d+/.exec(raw);
        const pctHint = scoreMatch ? ` (${Math.round(Number(scoreMatch[0]) * 100)} %)` : '';
        pushIssue({
          field: 'face',
          messageFr: `Correspondance faciale insuffisante${pctHint} — ${raw}`,
          messageEn: `Face mismatch${pctHint} — ${raw}`,
          tipFr: 'Vérifiez l’orientation (↻), évitez tout reflet sur la photo de la CNIE et prenez un selfie droit en pleine lumière (expression neutre). Si votre CNIE est ancienne, utilisez votre Passeport ou « Scan caméra ».',
          tipEn: 'Check photo orientation (↻), avoid glare on the ID portrait, and take an upright selfie in bright even light. For older CNIE cards, try your Passport or "Live camera".',
        });
      } else if (/(face|selfie|portrait).*(blur|dark|small|quality|resolution|focus|bright|glare|light|tilt|angle|rotat)/.test(w)) {
        pushIssue({
          field: 'face',
          messageFr: `Qualité du selfie insuffisante (${raw}).`,
          messageEn: `Selfie quality is too low (${raw}).`,
          tipFr: 'Rapprochez le visage, vérifiez l’éclairage et gardez le téléphone droit sans bouger.',
          tipEn: 'Move slightly closer in brighter lighting and hold the phone steady and upright.',
        });
      } else if (/blur|dark|glare|quality|resolution|focus|crop|corner|cut|unable to read|ocr|unreadable/.test(w)) {
        pushIssue({
          field: 'photo',
          messageFr: 'La photo est floue, trop sombre, coupée ou présente un reflet.',
          messageEn: 'The photo is blurry, dark, cropped, or has glare.',
          tipFr: 'Posez la pièce à plat sur une table en pleine lumière, cadrez les 4 coins sans flash.',
          tipEn: 'Lay the document flat in bright light with all 4 corners visible and no flash glare.',
        });
      } else if (/black.?and.?white|grayscale|monochrome/.test(w)) {
        pushIssue({
          field: 'photo',
          messageFr: 'Photo en noir et blanc détectée.',
          messageEn: 'Black and white photo detected.',
          tipFr: 'Prenez une photo originale en couleur de votre carte physique.',
          tipEn: 'Take an original full-color photo of your physical document.',
        });
      } else if (/screen|recapture|monitor|display|moir|lcd/.test(w)) {
        pushIssue({
          field: 'document',
          messageFr: `Reflet d’écran détecté (${raw}).`,
          messageEn: `Screen capture or monitor reflection detected (${raw}).`,
          tipFr: 'Photographiez directement votre carte physique originale avec votre téléphone (pas une photo d’un autre écran).',
          tipEn: 'Photograph your original physical card directly (do not photograph another screen).',
        });
      } else if (/photocopy|printout|xerox|printed/.test(w)) {
        pushIssue({
          field: 'document',
          messageFr: `Photocopie ou impression détectée (${raw}).`,
          messageEn: `Photocopy or printout detected (${raw}).`,
          tipFr: 'Importez une photo couleur directe de votre CNIE ou Passeport original.',
          tipEn: 'Upload a direct color photo of your original CNIE or Passport.',
        });
      } else if (/edited|tamper|manipulat|photoshop|synthetic|metadata|exif|digital/.test(w)) {
        pushIssue({
          field: 'document',
          messageFr: `Image modifiée ou recompressée détectée (${raw}).`,
          messageEn: `Edited or re-saved image detected (${raw}).`,
          tipFr: 'Utilisez directement la photo prise avec l’appareil photo (évitez WhatsApp, filtres, captures d’écran ou recadrage dans une app).',
          tipEn: 'Use the raw photo straight from your camera (avoid WhatsApp forwards, filters, screenshots, or editing apps).',
        });
      } else if (/fake|forg|spoof|specimen|sample|fraud|authenticity|original/.test(w)) {
        pushIssue({
          field: 'document',
          messageFr: `Authenticité de la pièce à vérifier (${raw}).`,
          messageEn: `Document authenticity check flagged (${raw}).`,
          tipFr: 'Reprenez le recto ET le verso en pleine lumière sur un fond uni sombre sans reflet — ou essayez « Scan caméra ».',
          tipEn: 'Retake front AND back in bright light on a dark flat surface with no glare — or try "Live camera".',
        });
      } else if (/\b(face|selfie|portrait)\b/.test(w)) {
        pushIssue({
          field: 'face',
          messageFr: `Contrôle du selfie requis : ${raw}`,
          messageEn: `Selfie check flagged: ${raw}`,
          tipFr: 'Essayez une photo nette de face avec le bouton « Prendre selfie » (sans filtre ni photo d’écran).',
          tipEn: 'Try a clear front-facing photo using "Take selfie" (no filters or screen captures).',
        });
      } else if (/name/.test(w)) {
        pushIssue({
          field: 'name',
          messageFr: 'Le nom figurant sur la pièce ne correspond pas au nom saisi.',
          messageEn: 'The name on the ID does not match the name entered.',
          tipFr: 'Vérifiez votre prénom et nom à l’étape précédente.',
          tipEn: 'Double-check your first and last name in Step 2.',
        });
      } else if (/birth|dob|age|minor|underage/.test(w)) {
        pushIssue({
          field: 'dob',
          messageFr: 'La date de naissance ou l’âge minimum pose problème.',
          messageEn: 'Date of birth mismatch or minimum age check failed.',
          tipFr: 'Vérifiez la date de naissance saisie par rapport à votre pièce.',
          tipEn: 'Confirm your entered date of birth matches your ID.',
        });
      } else if (/unsupported|unrecognized|not recognized|invalid document|country|document type/.test(w)) {
        pushIssue({
          field: 'document',
          messageFr: 'Type de document non reconnu.',
          messageEn: 'Document type was not recognized.',
          tipFr: 'Pour une CNIE marocaine, ajoutez bien le recto ET le verso bien droits et lisibles, ou utilisez votre Passeport.',
          tipEn: 'For a Moroccan CNIE, attach both front AND back clearly aligned, or use your Passport.',
        });
      } else {
        pushIssue({
          field: 'document',
          messageFr: `Contrôle requis : ${raw}`,
          messageEn: `Check needed: ${raw}`,
          tipFr: 'Essayez une photo plus nette (recto + verso pour CNIE) ou passez par « Scan caméra ».',
          tipEn: 'Try a clearer full-frame photo (front + back for CNIE), or switch to "Live camera".',
        });
      }
    }
  }

  // Fallback generic issue if declined with zero warnings
  if (params.summary.status === 'declined' && issues.length === 0) {
    pushIssue({
      field: 'document',
      messageFr: 'La vérification n’a pas pu valider ce document.',
      messageEn: 'We could not validate this document automatically.',
      tipFr: 'Vérifiez que la pièce est valide, non expirée, nette sur les 4 coins (recto + verso pour CNIE) et bien éclairée.',
      tipEn: 'Make sure the ID is valid, unexpired, evenly lit, and all 4 corners are visible (front + back for CNIE).',
    });
  }

  return issues.slice(0, 5);
}

const VALID_ISSUE_FIELDS = new Set<KycIssue['field']>([
  'name',
  'dob',
  'document',
  'photo',
  'expiry',
  'face',
  'back',
  'system',
]);

export function parseKycIssuesJson(raw: unknown): KycIssue[] {
  if (!Array.isArray(raw)) return [];
  const out: KycIssue[] = [];
  for (const item of raw) {
    const rec = asRecord(item);
    if (!rec) continue;
    const field = String(rec.field || 'document') as KycIssue['field'];
    const messageFr = sanitizeText(rec.messageFr, 260);
    const messageEn = sanitizeText(rec.messageEn, 260);
    const tipFr = sanitizeText(rec.tipFr, 260);
    const tipEn = sanitizeText(rec.tipEn, 260);
    if (!messageFr && !messageEn) continue;
    out.push({
      field: VALID_ISSUE_FIELDS.has(field) ? field : 'document',
      messageFr: messageFr || messageEn,
      messageEn: messageEn || messageFr,
      tipFr: tipFr || tipEn,
      tipEn: tipEn || tipFr,
    });
    if (out.length >= 6) break;
  }
  return out;
}

export function parseKycWarningsJson(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    const s = sanitizeText(item, 180);
    if (s) out.push(s);
    if (out.length >= 8) break;
  }
  return out;
}

export function localizeIdAnalyzerApiError(code: string, httpStatus: number): string {
  const c = code.toUpperCase();
  if (httpStatus === 503 || c.includes('NOT_CONFIGURED')) {
    return 'La vérification automatique est temporairement indisponible. Réessayez dans un instant.';
  }
  if (c.includes('TIMEOUT') || httpStatus === 504) {
    return 'L’analyse a pris trop de temps. Réessayez avec une photo plus légère ou une meilleure connexion.';
  }
  if (c.includes('NETWORK') || httpStatus === 502) {
    return 'Connexion interrompue avec le service de vérification. Vérifiez votre réseau et réessayez.';
  }
  if (c.includes('RATE') || httpStatus === 429) {
    return 'Trop de tentatives en peu de temps. Patientez 30 secondes avant de réessayer.';
  }
  if (c.includes('INVALID_IMAGE') || c.includes('FILE') || c.includes('UNSUPPORTED')) {
    return 'Format d’image non lisible. Utilisez une photo JPG, PNG ou un PDF clair (max 3 Mo).';
  }
  return 'Impossible d’analyser la pièce pour le moment. Vérifiez votre photo et réessayez.';
}

async function idAnalyzerFetchJson(
  url: string,
  init: { method: 'GET' | 'POST'; apiKey: string; body?: string; timeoutMs: number; retryOnTimeout: boolean; retryOn504: boolean }
): Promise<{ ok: true; json: Record<string, unknown> } | IdAnalyzerApiFailure> {
  const maxAttempts = 2;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      const resp = await fetch(url, {
        method: init.method,
        headers: {
          'Content-Type': 'application/json',
          'X-Api-Key': init.apiKey,
          Connection: 'keep-alive',
        },
        body: init.body,
        signal: AbortSignal.timeout(init.timeoutMs),
      });

      const json = (await resp.json().catch(() => null)) as Record<string, unknown> | null;
      const shouldRetryStatus =
        attempt === 0 && (resp.status === 502 || resp.status === 503 || (init.retryOn504 && resp.status === 504));
      if (shouldRetryStatus) {
        await new Promise((r) => setTimeout(r, 450));
        continue;
      }

      if (!resp.ok || !json || json.error || json.success === false) {
        return parseApiError(resp.status || 502, json);
      }
      return { ok: true, json };
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      const msg = err instanceof Error ? err.message : String(err || '');
      const isTimeout = name === 'TimeoutError' || name === 'AbortError' || /timeout|aborted/i.test(msg);

      if (attempt === 0 && (!isTimeout || init.retryOnTimeout)) {
        await new Promise((r) => setTimeout(r, 450));
        continue;
      }

      if (isTimeout) {
        return {
          ok: false,
          httpStatus: 504,
          code: 'TIMEOUT',
          message: 'ID Analyzer request timed out.',
        };
      }
      return {
        ok: false,
        httpStatus: 502,
        code: 'NETWORK_ERROR',
        message: sanitizeText(msg || 'Network error reaching ID Analyzer.', 180) || 'Network error reaching ID Analyzer.',
      };
    }
  }
  return { ok: false, httpStatus: 502, code: 'NETWORK_ERROR', message: 'ID Analyzer request failed.' };
}

export async function createDocupassSession(input: {
  contractId: string;
  fullName?: string;
  dob?: string;
  phone?: string;
  language?: 'fr' | 'en' | 'ar';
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
    version: 3, // Latest DocuPass v3 UI & webhook schema
    profile: cfg.profileId,
    contractFormat: 'pdf',
    contractGenerate: '',
    reusable: false,
    customData: `contract:${input.contractId}`,
    language: input.language === 'ar' ? 'ar' : input.language === 'en' ? 'en' : 'fr',
  };
  if (input.phone && input.phone.trim()) payload.userPhone = input.phone.trim().slice(0, 40);
  if (input.fullName && input.fullName.trim()) payload.verifyName = input.fullName.trim().slice(0, 120);
  const isoDob = input.dob ? normalizeDobIso(input.dob) : '';
  if (isoDob) payload.verifyDOB = isoDob;

  const res = await idAnalyzerFetchJson(`${cfg.baseUrl}/docupass`, {
    method: 'POST',
    apiKey: cfg.apiKey,
    body: JSON.stringify(payload),
    timeoutMs: 18_000,
    retryOnTimeout: false,
    retryOn504: false,
  });
  if (!res.ok) return res;
  const json = res.json;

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

function mergeUniqueWarnings(...lists: string[][]): string[] {
  const out: string[] = [];
  for (const list of lists) {
    for (const item of list) {
      if (item && !out.includes(item)) out.push(item);
      if (out.length >= 6) return out;
    }
  }
  return out;
}

export async function fetchDocupassSummary(
  reference: string
): Promise<
  | {
      ok: true;
      summary: KycSummary;
      warnings: string[];
      docupassCompleted: boolean;
      intermediateCount: number;
    }
  | IdAnalyzerApiFailure
> {
  const cfg = getIdAnalyzerConfig();
  if (!cfg.apiKey) {
    return { ok: false, httpStatus: 503, code: 'kyc_not_configured', message: 'ID Analyzer not configured.' };
  }
  const safeRef = sanitizeText(reference, 120);
  if (!safeRef) {
    return { ok: false, httpStatus: 400, code: 'invalid_reference', message: 'Missing DocuPass reference.' };
  }

  const res = await idAnalyzerFetchJson(`${cfg.baseUrl}/docupass/${encodeURIComponent(safeRef)}`, {
    method: 'GET',
    apiKey: cfg.apiKey,
    timeoutMs: 12_000,
    retryOnTimeout: true,
    retryOn504: true,
  });
  if (!res.ok) return res;
  const json = res.json;

  let summary = extractVerifiedKycSummary(json);
  if (!summary.reference) summary.reference = safeRef;
  let warnings = extractScanWarnings(json);

  const nestedFinalTx = asRecord(json.finalTransaction) || asRecord(json.final_transaction);
  const intermediateArr = Array.isArray(json.intermediateTransactions)
    ? json.intermediateTransactions.map(asRecord).filter((x): x is Record<string, unknown> => Boolean(x))
    : [];
  const docupassCompleted =
    isCompletedTimestamp(json.completedAt ?? json.completed_at) || Boolean(nestedFinalTx);

  // If DocuPass finished without populating finalTransaction/decision directly, inspect the latest intermediate record
  if (docupassCompleted && !summary.status && intermediateArr.length > 0) {
    const lastTx = intermediateArr[intermediateArr.length - 1];
    const lastSummary = extractVerifiedKycSummary(lastTx);
    warnings = mergeUniqueWarnings(warnings, extractScanWarnings(lastTx));
    summary = {
      ...summary,
      transactionId: summary.transactionId || lastSummary.transactionId,
      status: lastSummary.status || summary.status,
      verifiedName: summary.verifiedName || lastSummary.verifiedName,
      docType: summary.docType || lastSummary.docType,
      docNumberMasked: summary.docNumberMasked || lastSummary.docNumberMasked,
      dob: summary.dob || lastSummary.dob,
      expiry: summary.expiry || lastSummary.expiry,
      nationality: summary.nationality || lastSummary.nationality,
      faceMatch: summary.faceMatch ?? lastSummary.faceMatch,
      liveness: summary.liveness || lastSummary.liveness,
      verifiedAt: summary.verifiedAt || lastSummary.verifiedAt,
    };
  }

  let isTerminal = summary.status === 'approved' || summary.status === 'review' || summary.status === 'declined';

  // Always hydrate from GET /transaction/{id} if status is not yet terminal OR key verified metadata/scores/warnings are missing
  if (
    summary.transactionId &&
    (!isTerminal || !summary.verifiedName || !summary.docNumberMasked || summary.faceMatch === null || warnings.length === 0)
  ) {
    const txRes = await fetchTransactionSummary(summary.transactionId).catch(() => null);
    if (txRes && txRes.ok) {
      warnings = mergeUniqueWarnings(txRes.warnings, warnings);
      summary = {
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
      };
      isTerminal = summary.status === 'approved' || summary.status === 'review' || summary.status === 'declined';
    }
  }

  // Only attempt GET /transaction?docupass=... if DocuPass reports completedAt with no decision/txId (avoids 403 overhead during active polling)
  if (docupassCompleted && !isTerminal && !summary.transactionId) {
    const listRes = await idAnalyzerFetchJson(
      `${cfg.baseUrl}/transaction?docupass=${encodeURIComponent(safeRef)}&limit=1&order=-1`,
      {
        method: 'GET',
        apiKey: cfg.apiKey,
        timeoutMs: 10_000,
        retryOnTimeout: false,
        retryOn504: false,
      }
    ).catch(() => null);
    if (listRes && listRes.ok) {
      const candidates =
        Array.isArray(listRes.json.data) ? listRes.json.data :
        Array.isArray(listRes.json.transactions) ? listRes.json.transactions :
        [];
      const firstRec = asRecord(candidates[0]);
      if (firstRec) {
        const listSummary = extractVerifiedKycSummary(firstRec);
        warnings = mergeUniqueWarnings(extractScanWarnings(firstRec), warnings);
        summary = {
          ...summary,
          ...listSummary,
          reference: summary.reference || listSummary.reference,
          status: listSummary.status || summary.status,
          verifiedName: listSummary.verifiedName || summary.verifiedName,
          docType: listSummary.docType || summary.docType,
          docNumberMasked: listSummary.docNumberMasked || summary.docNumberMasked,
          dob: listSummary.dob || summary.dob,
          expiry: listSummary.expiry || summary.expiry,
          nationality: listSummary.nationality || summary.nationality,
          faceMatch: listSummary.faceMatch ?? summary.faceMatch,
          liveness: listSummary.liveness || summary.liveness,
          verifiedAt: listSummary.verifiedAt || summary.verifiedAt,
        };
      }
    }
  }

  return {
    ok: true,
    summary,
    warnings,
    docupassCompleted: docupassCompleted || summary.status === 'approved' || summary.status === 'review' || summary.status === 'declined',
    intermediateCount: intermediateArr.length,
  };
}

export async function fetchTransactionSummary(
  transactionId: string
): Promise<{ ok: true; summary: KycSummary; warnings: string[] } | IdAnalyzerApiFailure> {
  const cfg = getIdAnalyzerConfig();
  if (!cfg.apiKey) {
    return { ok: false, httpStatus: 503, code: 'kyc_not_configured', message: 'ID Analyzer not configured.' };
  }
  const safeTxId = sanitizeText(transactionId, 120);
  if (!safeTxId) {
    return { ok: false, httpStatus: 400, code: 'invalid_transaction', message: 'Missing transaction ID.' };
  }

  const res = await idAnalyzerFetchJson(`${cfg.baseUrl}/transaction/${encodeURIComponent(safeTxId)}`, {
    method: 'GET',
    apiKey: cfg.apiKey,
    timeoutMs: 12_000,
    retryOnTimeout: true,
    retryOn504: true,
  });
  if (!res.ok) return res;
  const json = res.json;

  const summary = extractVerifiedKycSummary(json);
  if (!summary.transactionId) summary.transactionId = safeTxId;
  return { ok: true, summary, warnings: extractScanWarnings(json) };
}

/**
 * Fetches raw document numbers (CNIE / Passport) live from ID Analyzer for
 * authenticated admin contract viewing/printing only. Numbers are NEVER persisted
 * unmasked to PostgreSQL and images are ignored.
 */
export async function fetchTransactionDocNumberMap(
  transactionIds: string[]
): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  const cfg = getIdAnalyzerConfig();
  if (!cfg.apiKey) return result;
  const uniqueIds = Array.from(
    new Set(
      transactionIds
        .map((id) => sanitizeText(id, 120))
        .filter((id) => Boolean(id))
    )
  ).slice(0, 12);
  if (uniqueIds.length === 0) return result;

  await Promise.all(
    uniqueIds.map(async (txId) => {
      const res = await idAnalyzerFetchJson(`${cfg.baseUrl}/transaction/${encodeURIComponent(txId)}`, {
        method: 'GET',
        apiKey: cfg.apiKey,
        timeoutMs: 8_000,
        retryOnTimeout: false,
        retryOn504: false,
      });
      if (!res.ok) return;
      const docNum = extractRawDocNumber(res.json);
      if (docNum) result.set(txId, docNum);
    })
  );
  return result;
}

function stripDataUrlPrefix(dataUrl: string): string {
  const trimmed = dataUrl.trim();
  const commaIdx = trimmed.indexOf(',');
  if (trimmed.toLowerCase().startsWith('data:') && commaIdx > 0) {
    return trimmed.slice(commaIdx + 1).replace(/\s+/g, '');
  }
  return trimmed.replace(/\s+/g, '');
}

export function extractScanWarnings(json: Record<string, unknown>): string[] {
  const nestedFinalTx = asRecord(json.finalTransaction) || asRecord(json.final_transaction);
  const nestedResult = asRecord(json.result);
  const nestedTransaction = asRecord(json.transaction);
  const rawList = [
    ...(Array.isArray(json.warning) ? json.warning : []),
    ...(Array.isArray(nestedFinalTx?.warning) ? nestedFinalTx.warning : []),
    ...(Array.isArray(nestedResult?.warning) ? nestedResult.warning : []),
    ...(Array.isArray(nestedTransaction?.warning) ? nestedTransaction.warning : []),
  ];
  const out: string[] = [];
  for (const item of rawList) {
    const rec = asRecord(item);
    const dec = rec ? String(rec.decision || rec.severity || '').trim().toLowerCase() : '';
    if (dec === 'accept' || dec === 'info' || dec === 'ignore' || dec === 'pass') continue;
    const codeStr = sanitizeText(rec?.code, 60);
    const descStr = sanitizeText(
      rec?.description || rec?.message || (typeof item === 'string' ? item : ''),
      140
    );
    const combined =
      codeStr && descStr && !descStr.toLowerCase().includes(codeStr.toLowerCase())
        ? `${codeStr}: ${descStr}`.slice(0, 160)
        : descStr || codeStr;
    if (combined && !out.includes(combined)) out.push(combined);
    if (out.length >= 6) break;
  }
  return out;
}

const HARD_DECLINE_WARNING_REGEX = /fake|forg|specimen|sample|expir|recaptur|screen|monitor|multiple\s+face|country\s+mismatch|dob\s+mismatch|birth\s+date\s+mismatch|tamper/i;

export function shouldEscalateFaceToAdminReview(
  summary: KycSummary,
  warnings: string[],
  issues: KycIssue[]
): boolean {
  if (summary.status !== 'declined') return false;
  const hasFaceIssue =
    issues.some((i) => i.field === 'face') ||
    warnings.some((w) => /face|selfie|mismatch|liveness|landmark/i.test(w));
  if (!hasFaceIssue) return false;
  const hasHardFraud =
    issues.some((i) => i.field === 'expiry' || i.field === 'dob') ||
    warnings.some((w) => HARD_DECLINE_WARNING_REGEX.test(w));
  return !hasHardFraud;
}

export function evaluateKycSummary(params: {
  summary: KycSummary;
  warnings: string[];
  expectedFirstName?: string;
  expectedLastName?: string;
  expectedDob?: string;
  fallbackIssues?: KycIssue[];
  fallbackWarnings?: string[];
}): EvaluatedKycSync {
  const { summary } = params;
  const resolved: KycStatus =
    summary.status === 'approved' || summary.status === 'declined' || summary.status === 'review'
      ? summary.status
      : summary.transactionId
        ? 'review'
        : summary.status;
  const isTerminal = resolved === 'approved' || resolved === 'declined' || resolved === 'review';
  const verifiedAt = isTerminal ? summary.verifiedAt || new Date().toISOString() : summary.verifiedAt;
  return {
    summary: { ...summary, status: resolved, verifiedAt },
    warnings: [],
    issues: [],
    nextStatus: resolved,
  };
}

export async function scanDocumentWithIdAnalyzer(input: {
  contractId: string;
  documentFront: string;
  documentBack?: string;
  facePhoto?: string;
  expectedFirstName?: string;
  expectedLastName?: string;
  expectedDob?: string;
}): Promise<{ ok: true; summary: KycSummary; warnings: string[]; issues: KycIssue[] } | IdAnalyzerApiFailure> {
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

  const res = await idAnalyzerFetchJson(`${cfg.baseUrl}/scan`, {
    method: 'POST',
    apiKey: cfg.apiKey,
    body: JSON.stringify(payload),
    timeoutMs: 45_000,
    retryOnTimeout: false,
    retryOn504: false,
  });
  if (!res.ok) return res;
  const json = res.json;

  const summary = extractVerifiedKycSummary(json);
  // Manual review mode (unified profile has no automated checks): archive in Vault & let the host review manually.
  summary.status = 'review';
  if (!summary.verifiedAt) {
    summary.verifiedAt = new Date().toISOString();
  }
  return { ok: true, summary, warnings: [], issues: [] };
}

export interface CoGuestScanResult {
  ok: true;
  transactionId: string;
  fullName: string;
  nationality: string;
  dob: string;
  idType: 'cin' | 'passport';
  idNumber: string;
  idNumberMasked: string;
  archivedAt: string;
  ocrFieldsFound: number;
}

/**
 * OCR + Transaction Vault archive-only scan for accompanying guests.
 * Uses the dedicated lightweight profile (no selfie / no liveness / no face match).
 * Raw ID photos stay inside ID Analyzer's Transaction Vault — never stored in MarrakechHost DB.
 */
export async function scanCoGuestArchiveWithIdAnalyzer(input: {
  contractId: string;
  guestIndex: number;
  documentFront: string;
  documentBack?: string;
}): Promise<CoGuestScanResult | IdAnalyzerApiFailure> {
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
    profile: cfg.coGuestProfileId,
    document: frontB64,
    customData: `contract:${input.contractId}:guest:${input.guestIndex + 2}`,
  };
  if (input.documentBack && input.documentBack.trim()) {
    const backB64 = stripDataUrlPrefix(input.documentBack);
    if (backB64.length >= 100) payload.documentBack = backB64;
  }

  const res = await idAnalyzerFetchJson(`${cfg.baseUrl}/scan`, {
    method: 'POST',
    apiKey: cfg.apiKey,
    body: JSON.stringify(payload),
    timeoutMs: 45_000,
    retryOnTimeout: false,
    retryOn504: false,
  });
  if (!res.ok) return res;

  const json = res.json;
  const nestedFinalTx = asRecord(json.finalTransaction) || asRecord(json.final_transaction);
  const nestedData = asRecord(json.data);
  const nestedResult = asRecord(json.result);
  const nestedTransaction = asRecord(json.transaction);
  const ocrData =
    asRecord(nestedFinalTx?.data) ||
    asRecord(nestedResult?.data) ||
    asRecord(nestedTransaction?.data) ||
    asRecord(nestedData?.data) ||
    nestedData ||
    nestedResult ||
    nestedFinalTx ||
    json;

  const transactionId = sanitizeText(
    readFieldString(json, ['transactionId', 'transaction_id']) ||
      readFieldString(nestedFinalTx, ['id', 'transactionId', 'transaction_id']) ||
      readFieldString(nestedData, ['transactionId', 'transaction_id']) ||
      readFieldString(nestedResult, ['transactionId', 'transaction_id']) ||
      readFieldString(nestedTransaction, ['id', 'transactionId', 'transaction_id']) ||
      readFieldString(json, ['id']),
    120
  );

  const fullNameDirect = readFieldString(ocrData, ['fullName', 'fullname', 'full_name', 'name']);
  const firstName = readFieldString(ocrData, ['firstName', 'firstname', 'first_name', 'givenNames']);
  const lastName = readFieldString(ocrData, ['lastName', 'lastname', 'last_name', 'surname']);
  const fullName = sanitizeText(fullNameDirect || [firstName, lastName].filter(Boolean).join(' '), 120);

  const nationality = sanitizeText(
    readFieldString(ocrData, ['nationalityFull', 'nationality', 'issuerOrg_full', 'issuerOrg_iso3', 'country']),
    80
  );

  const dobRaw = readFieldString(ocrData, ['dob', 'dateOfBirth', 'date_of_birth', 'birthDate']);
  const dob = normalizeDobIso(dobRaw);

  const rawDocType =
    readFieldString(ocrData, ['documentType', 'document_type', 'docType']) ||
    readFieldString(nestedData, ['documentType', 'document_type']) ||
    readFieldString(json, ['documentType', 'document_type']);
  const idType: 'cin' | 'passport' = normalizeDocType(rawDocType) === 'passport' ? 'passport' : 'cin';

  const idNumber = extractRawDocNumber(json);
  const idNumberMasked = idNumber ? maskIdNumber(idNumber) : '';

  const ocrFieldsFound = [fullName, nationality, dob, idNumber].filter(Boolean).length;

  return {
    ok: true,
    transactionId,
    fullName,
    nationality,
    dob,
    idType,
    idNumber,
    idNumberMasked,
    archivedAt: new Date().toISOString(),
    ocrFieldsFound,
  };
}


