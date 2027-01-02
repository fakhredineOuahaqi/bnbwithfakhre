import crypto from 'node:crypto';
import {
  type ApiRequest,
  type ApiResponse,
  enforceCsrf,
  enforceRateLimit,
  ensureSchema,
  getRequestOrigin,
  getSql,
  InvalidJsonError,
  logAudit,
  PayloadTooLargeError,
  readJsonBody,
  sendJson,
} from './_db.js';
import {
  getClientIp,
  isValidDocumentDataUrl,
  isValidIsoDate,
  normalizeCoGuests,
  SAFE_ID_REGEX,
  safeInt,
  sanitizeText,
} from './_security.js';
import {
  maskIdNumber,
  normalizeStoredHouseRules,
} from './_houseRules.js';
import {
  createDocupassSession,
  evaluateKycSummary,
  extractScanWarnings,
  extractVerifiedKycSummary,
  fetchDocupassSummary,
  fetchTransactionSummary,
  getIdAnalyzerConfig,
  isIdAnalyzerConfigured,
  isIdAnalyzerWebhookConfigured,
  localizeIdAnalyzerApiError,
  parseKycIssuesJson,
  parseKycWarningsJson,
  scanCoGuestArchiveWithIdAnalyzer,
  scanDocumentWithIdAnalyzer,
  verifyIdAnalyzerWebhookSignature,
} from './_idAnalyzer.js';
import { readRawBody } from './_db.js';

export const config = {
  api: {
    bodyParser: false,
  },
};

function isoOrNull(val: unknown): string | null {
  if (!val) return null;
  return val instanceof Date ? val.toISOString() : String(val);
}

function getSingleHeader(val: string | string[] | undefined): string {
  if (Array.isArray(val)) return val[0] || '';
  return val || '';
}

function addMonthsToDate(dateStr: string, months: number): string {
  const parts = dateStr.split('-').map(Number);
  const d = new Date(parts[0], parts[1] - 1 + months, parts[2] - 1);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function mapPublicContract(c: Record<string, unknown>) {
  // Privacy guard: NEVER expose raw CIN/Passport document scan or unmasked ID number via share link!
  const rawStep = Number(c.current_step ?? 1);
  const currentStep = Number.isFinite(rawStep) && rawStep >= 1 && rawStep <= 5 ? Math.floor(rawStep) : 1;
  const kycMode = c.kyc_mode === 'upload' ? 'upload' : 'camera';
  return {
    id: String(c.id),
    userName: String(c.user_name ?? ''),
    userEmail: String(c.user_email ?? ''),
    userPhone: String(c.user_phone ?? ''),
    guestFirstName: c.guest_first_name ? String(c.guest_first_name) : '',
    guestLastName: c.guest_last_name ? String(c.guest_last_name) : '',
    guestDob: c.guest_dob ? String(c.guest_dob) : '',
    currentStep,
    kycMode,
    kycIssues: parseKycIssuesJson(c.kyc_issues_json),
    kycWarnings: parseKycWarningsJson(c.kyc_warnings_json),
    propertyId: String(c.property_id ?? ''),
    propertyName: String(c.property_name ?? ''),
    contractType: String(c.contract_type ?? 'villa_rental'),
    title: String(c.title ?? ''),
    startDate: String(c.start_date ?? ''),
    endDate: String(c.end_date ?? ''),
    rentMad: Number(c.rent_mad ?? 0),
    depositMad: Number(c.deposit_mad ?? 0),
    guestsCount: Math.max(1, Number(c.guests_count ?? 1)),
    childrenCount: Math.max(0, Math.min(Math.max(0, Number(c.guests_count ?? 1) - 1), Number(c.children_count ?? 0))),
    coGuests: normalizeCoGuests(c.co_guests_json, { maskId: true, keepEmptySlots: true }),
    termsText: String(c.terms_text ?? ''),
    houseRules: normalizeStoredHouseRules(c.house_rules),
    customHouseRules: String(c.custom_house_rules ?? ''),
    houseRulesAccepted: Boolean(c.house_rules_accepted),
    houseRulesAcceptedAt: isoOrNull(c.house_rules_accepted_at),
    houseRulesDeclinedAt: isoOrNull(c.house_rules_declined_at),
    declineReason: String(c.decline_reason ?? ''),
    privacyConsentAccepted: Boolean(c.privacy_consent_accepted),
    privacyConsentAt: isoOrNull(c.privacy_consent_at),
    documentName: c.document_name ? String(c.document_name) : undefined,
    documentDataUrl: c.document_data_url ? String(c.document_data_url) : undefined,
    hasDocument: Boolean(c.document_data_url),
    status: String(c.status ?? 'sent'),
    guestIdType: c.guest_id_type ? String(c.guest_id_type) : undefined,
    guestIdNumberMasked:
      (c.kyc_doc_number_masked ? String(c.kyc_doc_number_masked) : '') ||
      maskIdNumber(c.guest_id_number ? String(c.guest_id_number) : ''),
    hasGuestIdDoc: Boolean(c.guest_id_doc_data_url) || c.kyc_status === 'approved',
    signatureDataUrl: c.status === 'signed' && c.signature_data_url ? String(c.signature_data_url) : undefined,
    signatureDraftUrl:
      c.status !== 'signed' && c.signature_draft_url ? String(c.signature_draft_url) : undefined,
    kycProvider: c.kyc_provider ? String(c.kyc_provider) : '',
    kycReference: c.kyc_reference ? String(c.kyc_reference) : null,
    kycUrl: c.kyc_url ? String(c.kyc_url) : '',
    kycStatus: String(c.kyc_status ?? '') as '' | 'pending' | 'approved' | 'review' | 'declined',
    kycVerifiedName: c.kyc_verified_name ? String(c.kyc_verified_name) : '',
    kycDocType: c.kyc_doc_type ? String(c.kyc_doc_type) : '',
    kycDocNumberMasked: c.kyc_doc_number_masked ? String(c.kyc_doc_number_masked) : '',
    kycDob: c.kyc_dob ? String(c.kyc_dob) : '',
    kycExpiry: c.kyc_expiry ? String(c.kyc_expiry) : '',
    kycNationality: c.kyc_nationality ? String(c.kyc_nationality) : '',
    kycFaceMatch:
      c.kyc_face_match !== null && c.kyc_face_match !== undefined
        ? Number(c.kyc_face_match)
        : null,
    kycLiveness: c.kyc_liveness ? String(c.kyc_liveness) : '',
    kycVerifiedAt: isoOrNull(c.kyc_verified_at),
    kycConfigured: isIdAnalyzerConfigured(),
    hasKycTransaction: Boolean(c.kyc_transaction_id),
    sentAt: c.sent_at instanceof Date ? c.sent_at.toISOString() : String(c.sent_at),
    signedAt: isoOrNull(c.signed_at),
    tokenExpiresAt: isoOrNull(c.token_expires_at),
  };
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method === 'GET' && String(req.url || '').includes('ping=1')) {
    res.statusCode = 204;
    res.setHeader('Cache-Control', 'no-store');
    res.end();
    return;
  }
  try {
    await ensureSchema();
    const sql = getSql();
    const ip = getClientIp(req);

    // Public read of a single contract OR onboarding invite by high-entropy token (never lists records!)
    if (req.method === 'GET') {
      if (!(await enforceRateLimit(req, res, 'onboarding:get:ip', ip, 180, 900))) return;

      const url = new URL(req.url || '/', getRequestOrigin(req));
      const contractToken = url.searchParams.get('contract')?.trim() || '';

      // ---- Branch A: Guest Stay Contract Share Link (?contract=<token>) ----
      if (contractToken) {
        if (!SAFE_ID_REGEX.test(contractToken) || contractToken.length < 20) {
          return sendJson(res, 404, { error: 'not_found', message: 'Contract link not found.' });
        }

        const rows = await sql`
          SELECT c.*,
                 p.city AS prop_city, p.neighborhood AS prop_neighborhood,
                 p.address AS prop_address, p.google_maps_url AS prop_google_maps_url,
                 p.image_url AS prop_image,
                 ls.company AS host_company, ls.legal_name AS host_legal_name,
                 ls.ae_number AS host_ae_number, ls.tax_id AS host_tax_id,
                 ls.business_tax AS host_business_tax, ls.city AS host_city,
                 ls.address AS host_address, ls.ice AS host_ice,
                 ls.phone AS host_phone, ls.email AS host_email
          FROM client_contracts c
          LEFT JOIN properties p ON p.id = c.property_id
          LEFT JOIN landlord_settings ls ON ls.owner_id = c.owner_id
          WHERE c.share_token = ${contractToken}
          LIMIT 1
        `;
        const row = rows[0];
        if (!row) {
          return sendJson(res, 404, { error: 'not_found', message: 'Contract link not found or revoked.' });
        }

        const isFinal = row.status === 'signed' || row.status === 'declined' || row.status === 'cancelled';
        const isExpired =
          !isFinal &&
          row.token_expires_at &&
          new Date(String(row.token_expires_at)).getTime() <= Date.now();
        if (isExpired) {
          return sendJson(res, 410, { error: 'expired', message: 'This contract link has expired.' });
        }

        if (row.status === 'sent') {
          await sql`
            UPDATE client_contracts
            SET status = 'viewed', viewed_at = NOW(), updated_at = NOW()
            WHERE id = ${String(row.id)} AND status = 'sent'
          `;
          row.status = 'viewed';
        }

        const isSigned = row.status === 'signed';
        const publicArea = [row.prop_neighborhood, row.prop_city].filter(Boolean).join(', ');
        return sendJson(res, 200, {
          contract: mapPublicContract(row),
          property: {
            id: String(row.property_id ?? ''),
            name: String(row.property_name ?? 'MarrakechHost Stay'),
            city: String(row.prop_city ?? 'Marrakech'),
            neighborhood: String(row.prop_neighborhood ?? ''),
            address: isSigned ? String(row.prop_address ?? publicArea) : publicArea,
            googleMapsUrl: isSigned && row.prop_google_maps_url ? String(row.prop_google_maps_url) : undefined,
            imageUrl: row.prop_image ? String(row.prop_image) : undefined,
          },
          platform: {
            name: String(row.host_company || 'MarrakechHost').replace(/\bmenzil\b/gi, 'MarrakechHost'),
            legalName: String(row.host_legal_name || ''),
            aeNumber: String(row.host_ae_number || ''),
            taxId: String(row.host_tax_id || ''),
            businessTax: String(row.host_business_tax || ''),
            city: String(row.host_city || 'Marrakech'),
            address: String(row.host_address || ''),
            ice: String(row.host_ice || ''),
            phone: String(row.host_phone || ''),
            email: String(row.host_email || ''),
          },
        });
      }

      // ---- Branch B: Tenant Mobile Onboarding Invite (?token=<token>) ----
      const token = url.searchParams.get('token')?.trim() || '';
      if (!SAFE_ID_REGEX.test(token) || token.length < 16) {
        return sendJson(res, 404, { error: 'not_found', message: 'Onboarding link not found.' });
      }

      const rows = await sql`
        SELECT i.token, i.property_id, i.tenant_name, i.tenant_phone, i.tenant_email,
               i.lease_type, i.base_rent_mad, i.syndic_mad, i.deposit_mad, i.start_date,
               i.duration_months, i.status, i.created_at, i.expires_at, i.completed_at,
               i.tenant_id, i.lease_id,
               p.name AS property_name, p.type AS property_type, p.city AS property_city,
               p.neighborhood AS property_neighborhood, p.address AS property_address,
               p.surface_sqm AS property_surface, p.image_url AS property_image,
               ls.name AS landlord_name, ls.company AS landlord_company, ls.city AS landlord_city,
               ls.address AS landlord_address, ls.phone AS landlord_phone, ls.email AS landlord_email,
               ls.ice AS landlord_ice
        FROM onboarding_invites i
        JOIN properties p ON p.id = i.property_id
        LEFT JOIN landlord_settings ls ON ls.owner_id = i.owner_id
        WHERE i.token = ${token}
        LIMIT 1
      `;
      const row = rows[0];
      if (!row) {
        return sendJson(res, 404, { error: 'not_found', message: 'Onboarding link not found.' });
      }

      const isExpired =
        row.status !== 'completed' &&
        row.expires_at &&
        new Date(String(row.expires_at)).getTime() <= Date.now();
      if (isExpired) {
        return sendJson(res, 410, { error: 'expired', message: 'This onboarding link has expired.' });
      }

      return sendJson(res, 200, {
        invite: {
          token: String(row.token),
          propertyId: String(row.property_id),
          tenantName: String(row.tenant_name),
          tenantPhone: String(row.tenant_phone ?? ''),
          tenantEmail: String(row.tenant_email ?? ''),
          leaseType: row.lease_type === 'commercial' ? 'commercial' : 'residential',
          baseRentMad: Number(row.base_rent_mad ?? 0),
          syndicMad: Number(row.syndic_mad ?? 0),
          depositMad: Number(row.deposit_mad ?? 0),
          startDate: String(row.start_date),
          durationMonths: Number(row.duration_months ?? 12),
          status: row.status === 'completed' ? 'completed' : 'pending',
          createdAt: String(row.created_at),
          completedAt: row.completed_at ? String(row.completed_at) : undefined,
        },
        property: {
          id: String(row.property_id),
          name: String(row.property_name),
          type: String(row.property_type),
          city: String(row.property_city),
          neighborhood: String(row.property_neighborhood ?? ''),
          address: String(row.property_address ?? ''),
          surfaceSqm: Number(row.property_surface ?? 0),
          imageUrl: row.property_image ? String(row.property_image) : undefined,
        },
        landlord: {
          name: String(row.landlord_name ?? 'MarrakechHost Concierge'),
          company: String(row.landlord_company ?? 'MarrakechHost').replace(/\bmenzil\b/gi, 'MarrakechHost'),
          city: String(row.landlord_city ?? 'Marrakech'),
          address: String(row.landlord_address ?? ''),
          phone: String(row.landlord_phone ?? ''),
          email: String(row.landlord_email ?? ''),
          ice: String(row.landlord_ice ?? ''),
        },
      });
    }

    // Complete guest contract signing/declining, ID Analyzer DocuPass KYC, webhook, OR tenant onboarding
    if (req.method === 'POST') {
      const reqUrl = new URL(req.url || '/', getRequestOrigin(req));
      const idaSigHeader = getSingleHeader(req.headers['x-ida-signature']);
      const isIdaWebhook =
        reqUrl.searchParams.get('provider') === 'idanalyzer_webhook' || Boolean(idaSigHeader);

      // ---- Branch A0: ID Analyzer Signed Webhook (cryptographic HMAC-SHA256 + timestamp replay check, no cookies/CSRF) ----
      if (isIdaWebhook) {
        if (!(await enforceRateLimit(req, res, 'onboarding:ida_wh:ip', ip, 120, 300))) return;
        if (!isIdAnalyzerWebhookConfigured()) {
          return sendJson(res, 503, { error: 'webhook_not_configured' });
        }

        const rawBody = await readRawBody(req, 1024 * 1024);
        const tsHeader = getSingleHeader(req.headers['x-ida-timestamp']);
        const sigCheck = verifyIdAnalyzerWebhookSignature(
          rawBody,
          tsHeader,
          idaSigHeader,
          getIdAnalyzerConfig().webhookSecret
        );
        if (!sigCheck.ok) {
          return sendJson(res, 401, { error: 'invalid_signature', reason: sigCheck.reason });
        }

        let payload: Record<string, unknown>;
        try {
          payload = (rawBody ? JSON.parse(rawBody) : {}) as Record<string, unknown>;
        } catch {
          return sendJson(res, 400, { error: 'invalid_json' });
        }

        let summary = extractVerifiedKycSummary(payload);
        let warnings = extractScanWarnings(payload);
        const eventType = sanitizeText(payload.event || payload.type, 64) || 'unknown';
        // Enrich metadata from ID Analyzer transaction lookup if webhook omits OCR/score/decision/warnings (images strictly discarded)
        const hasInitialTerminal =
          summary.status === 'approved' || summary.status === 'review' || summary.status === 'declined';
        if (
          summary.transactionId &&
          (!hasInitialTerminal || !summary.verifiedName || !summary.docNumberMasked || summary.faceMatch === null || warnings.length === 0) &&
          isIdAnalyzerConfigured()
        ) {
          const txRes = await fetchTransactionSummary(summary.transactionId).catch(() => null);
          if (txRes && txRes.ok) {
            for (const w of txRes.warnings) {
              if (w && !warnings.includes(w) && warnings.length < 6) warnings.push(w);
            }
            summary = {
              ...summary,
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
          }
        }

        let targetRow: Record<string, unknown> | null = null;
        if (summary.reference) {
          const byRef = await sql`
            SELECT id, user_id, user_name, title, kyc_status, guest_first_name, guest_last_name, guest_dob, kyc_issues_json, kyc_warnings_json
            FROM client_contracts WHERE kyc_reference = ${summary.reference} LIMIT 1
          `;
          if (byRef[0]) targetRow = byRef[0];
        }
        if (!targetRow && summary.contractIdHint) {
          const byId = await sql`
            SELECT id, user_id, user_name, title, kyc_status, guest_first_name, guest_last_name, guest_dob, kyc_issues_json, kyc_warnings_json
            FROM client_contracts WHERE id = ${summary.contractIdHint} LIMIT 1
          `;
          if (byId[0]) targetRow = byId[0];
        }
        if (!targetRow && summary.transactionId) {
          const byTx = await sql`
            SELECT id, user_id, user_name, title, kyc_status, guest_first_name, guest_last_name, guest_dob, kyc_issues_json, kyc_warnings_json
            FROM client_contracts WHERE kyc_transaction_id = ${summary.transactionId} LIMIT 1
          `;
          if (byTx[0]) targetRow = byTx[0];
        }

        if (!targetRow) {
          const topKeys = Object.keys(payload).slice(0, 14).join(',');
          await logAudit(
            { id: null, email: 'webhook:idanalyzer' },
            'kyc.webhook_unmatched',
            'client_contract',
            summary.reference || summary.transactionId || 'unknown',
            `Unmatched event=${eventType} ref=${summary.reference || '—'} tx=${summary.transactionId || '—'} keys=${topKeys}`
          );
          return sendJson(res, 200, { ok: true, matched: false });
        }

        const targetId = String(targetRow.id);
        const prevStatus = String(targetRow.kyc_status || '');
        const evaluated = evaluateKycSummary({
          summary,
          warnings,
          expectedFirstName: String(targetRow.guest_first_name || ''),
          expectedLastName: String(targetRow.guest_last_name || ''),
          expectedDob: String(targetRow.guest_dob || ''),
          fallbackIssues: parseKycIssuesJson(targetRow.kyc_issues_json),
          fallbackWarnings: parseKycWarningsJson(targetRow.kyc_warnings_json),
        });
        const s = evaluated.summary;
        const nextStatus = evaluated.nextStatus;

        await Promise.all([
          sql`
            UPDATE client_contracts
            SET kyc_provider = 'idanalyzer',
                kyc_reference = COALESCE(NULLIF(${s.reference}, ''), kyc_reference),
                kyc_status = CASE
                  WHEN ${nextStatus} = '' OR ${nextStatus} = 'pending' THEN kyc_status
                  ELSE ${nextStatus}
                END,
                kyc_transaction_id = COALESCE(NULLIF(${s.transactionId}, ''), kyc_transaction_id),
                kyc_verified_name = COALESCE(NULLIF(${s.verifiedName}, ''), kyc_verified_name),
                kyc_doc_type = COALESCE(NULLIF(${s.docType}, ''), kyc_doc_type),
                kyc_doc_number_masked = COALESCE(NULLIF(${s.docNumberMasked}, ''), kyc_doc_number_masked),
                kyc_dob = COALESCE(NULLIF(${s.dob}, ''), kyc_dob),
                kyc_expiry = COALESCE(NULLIF(${s.expiry}, ''), kyc_expiry),
                kyc_nationality = COALESCE(NULLIF(${s.nationality}, ''), kyc_nationality),
                kyc_face_match = COALESCE(${s.faceMatch}, kyc_face_match),
                kyc_liveness = COALESCE(NULLIF(${s.liveness}, ''), kyc_liveness),
                kyc_verified_at = COALESCE(${s.verifiedAt}::timestamptz, kyc_verified_at),
                kyc_issues_json = CASE
                  WHEN ${nextStatus} = 'declined' AND ${evaluated.issues.length} = 0 THEN kyc_issues_json
                  ELSE ${JSON.stringify(evaluated.issues)}::jsonb
                END,
                kyc_warnings_json = ${JSON.stringify(evaluated.warnings)}::jsonb,
                guest_id_type = COALESCE(NULLIF(guest_id_type, ''), NULLIF(${s.docType}, ''), guest_id_type),
                guest_id_number = COALESCE(NULLIF(guest_id_number, ''), NULLIF(${s.docNumberMasked}, ''), guest_id_number),
                updated_at = NOW()
            WHERE id = ${targetId}
          `,
          logAudit(
            { id: null, email: 'webhook:idanalyzer' },
            'kyc.webhook_received',
            'client_contract',
            targetId,
            `event=${eventType} status=${nextStatus || 'updated'} face=${s.faceMatch ?? '—'}% issues=${evaluated.issues.length} warnings=${evaluated.warnings.join('|') || 'none'} ref=${s.reference || '—'} tx=${s.transactionId || '—'}`
          ),
          nextStatus === 'review' && prevStatus !== 'review' && prevStatus !== 'approved' && targetRow.user_id
            ? sql`
                INSERT INTO client_messages (user_id, sender_role, sender_name, topic, body)
                VALUES (
                  ${String(targetRow.user_id)}, 'client', ${String(targetRow.user_name || 'Guest')}, 'contract',
                  ${`⏳ Vérification KYC DocuPass envoyée à l’administrateur pour validation manuelle (« ${String(targetRow.title)} »${s.faceMatch !== null ? ` · Visage ${Math.round(s.faceMatch)}%` : ''}).`}
                )
              `.catch(() => {})
            : Promise.resolve(),
        ]);

        return sendJson(res, 200, { ok: true, matched: true, status: nextStatus || 'updated' });
      }

      if (!enforceCsrf(req, res)) return;
      // Generous outer DoS cap; stricter per-kind limits apply below so 6s KYC polling & signature auto-save never block saving
      if (!(await enforceRateLimit(req, res, 'onboarding:post_outer:ip', ip, 240, 900))) return;

      const body = await readJsonBody<Record<string, unknown>>(req, 7 * 1024 * 1024);
      const kind = String(body.kind ?? '');

      if (kind === 'contract.progress' || kind === 'kyc.sync') {
        if (!(await enforceRateLimit(req, res, `onboarding:${kind}:ip`, ip, 180, 900))) return;
      } else if (kind === 'kyc.start' || kind === 'kyc.scan') {
        if (!(await enforceRateLimit(req, res, `onboarding:${kind}:ip`, ip, 30, 900))) return;
      } else if (kind === 'kyc.co_guest_scan') {
        if (!(await enforceRateLimit(req, res, 'onboarding:kyc.co_guest_scan:ip', ip, 60, 900))) return;
      } else {
        if (!(await enforceRateLimit(req, res, 'onboarding:post:ip', ip, 45, 900))) return;
      }

      // ---- Branch A0-progress: Persist step progression, house rule acceptance & KYC mode ----
      if (kind === 'contract.progress') {
        const shareToken = sanitizeText(body.token, 120);
        if (!SAFE_ID_REGEX.test(shareToken) || shareToken.length < 20) {
          return sendJson(res, 404, { error: 'not_found', message: 'Lien de contrat introuvable.' });
        }
        const rows = await sql`SELECT * FROM client_contracts WHERE share_token = ${shareToken} LIMIT 1`;
        const cur = rows[0];
        if (!cur) return sendJson(res, 404, { error: 'not_found', message: 'Lien de contrat introuvable.' });
        if (cur.status !== 'sent' && cur.status !== 'viewed') {
          return sendJson(res, 409, { error: 'contract_closed', message: 'Ce contrat est déjà clôturé.' });
        }
        if (cur.token_expires_at && new Date(String(cur.token_expires_at)).getTime() <= Date.now()) {
          return sendJson(res, 410, { error: 'expired', message: 'Ce lien de contrat a expiré.' });
        }

        const rawTarget = Number(body.step);
        const requestedStep =
          Number.isFinite(rawTarget) && rawTarget >= 1 && rawTarget <= 4 ? Math.floor(rawTarget) : Number(cur.current_step ?? 1);
        const rules = normalizeStoredHouseRules(cur.house_rules);
        const hasRules = rules.length > 0 || Boolean(String(cur.custom_house_rules ?? '').trim());
        const rulesAcceptedNow = body.houseRulesAccepted === true || Boolean(cur.house_rules_accepted);
        const kycMode =
          body.kycMode === 'camera' || body.kycMode === 'upload'
            ? body.kycMode
            : cur.kyc_mode === 'upload'
              ? 'upload'
              : 'camera';

        let safeStep = requestedStep;
        if (safeStep >= 2 && hasRules && !rulesAcceptedNow) {
          safeStep = 1;
        }
        if (safeStep >= 3 && (!String(cur.guest_first_name || '').trim() || !String(cur.guest_last_name || '').trim() || !String(cur.guest_dob || '').trim())) {
          safeStep = Math.min(safeStep, 2);
        }
        const kycCleared = cur.kyc_status === 'approved';
        if (safeStep >= 4 && isIdAnalyzerConfigured() && !kycCleared) {
          safeStep = 3;
        }

        const hasDraftField = Object.prototype.hasOwnProperty.call(body, 'signatureDraftUrl');
        let nextDraftValue: string | null = null;
        if (hasDraftField) {
          const rawDraft = typeof body.signatureDraftUrl === 'string' ? body.signatureDraftUrl.trim() : '';
          if (rawDraft === '') {
            nextDraftValue = null;
          } else if (isValidDocumentDataUrl(rawDraft, 512 * 1024, true)) {
            nextDraftValue = rawDraft;
          } else {
            return sendJson(res, 400, {
              error: 'invalid_signature_draft',
              message: 'Signature trop volumineuse ou format invalide.',
            });
          }
        }

        const acceptRulesFlag = body.houseRulesAccepted === true;
        const acceptPrivacyFlag = body.privacyConsentAccepted === true;
        const updated = hasDraftField
          ? await sql`
              UPDATE client_contracts
              SET current_step = ${safeStep},
                  house_rules_accepted = CASE WHEN ${acceptRulesFlag}::boolean THEN TRUE ELSE house_rules_accepted END,
                  house_rules_accepted_at = CASE WHEN ${acceptRulesFlag}::boolean THEN COALESCE(house_rules_accepted_at, NOW()) ELSE house_rules_accepted_at END,
                  privacy_consent_accepted = CASE WHEN ${acceptPrivacyFlag}::boolean THEN TRUE ELSE privacy_consent_accepted END,
                  privacy_consent_at = CASE WHEN ${acceptPrivacyFlag}::boolean THEN COALESCE(privacy_consent_at, NOW()) ELSE privacy_consent_at END,
                  kyc_mode = ${kycMode},
                  signature_draft_url = ${nextDraftValue},
                  updated_at = NOW()
              WHERE id = ${String(cur.id)}
              RETURNING *
            `
          : await sql`
              UPDATE client_contracts
              SET current_step = ${safeStep},
                  house_rules_accepted = CASE WHEN ${acceptRulesFlag}::boolean THEN TRUE ELSE house_rules_accepted END,
                  house_rules_accepted_at = CASE WHEN ${acceptRulesFlag}::boolean THEN COALESCE(house_rules_accepted_at, NOW()) ELSE house_rules_accepted_at END,
                  privacy_consent_accepted = CASE WHEN ${acceptPrivacyFlag}::boolean THEN TRUE ELSE privacy_consent_accepted END,
                  privacy_consent_at = CASE WHEN ${acceptPrivacyFlag}::boolean THEN COALESCE(privacy_consent_at, NOW()) ELSE privacy_consent_at END,
                  kyc_mode = ${kycMode},
                  updated_at = NOW()
              WHERE id = ${String(cur.id)}
              RETURNING *
            `;
        return sendJson(res, 200, { ok: true, contract: mapPublicContract(updated[0]) });
      }

      // ---- Branch A0-identity: Save verified guest first name, last name & DOB before KYC ----
      if (kind === 'contract.identity') {
        const shareToken = sanitizeText(body.token, 120);
        if (!SAFE_ID_REGEX.test(shareToken) || shareToken.length < 20) {
          return sendJson(res, 404, { error: 'not_found' });
        }
        const rows = await sql`SELECT * FROM client_contracts WHERE share_token = ${shareToken} LIMIT 1`;
        const cur = rows[0];
        if (!cur) return sendJson(res, 404, { error: 'not_found' });
        if (cur.status !== 'sent' && cur.status !== 'viewed') {
          return sendJson(res, 409, { error: 'contract_closed', message: 'This contract can no longer be edited.' });
        }
        if (cur.token_expires_at && new Date(String(cur.token_expires_at)).getTime() <= Date.now()) {
          return sendJson(res, 410, { error: 'expired', message: 'Ce lien de contrat a expiré.' });
        }

        const firstName = sanitizeText(body.firstName, 80);
        const lastName = sanitizeText(body.lastName, 80);
        const dob = sanitizeText(body.dob, 16);
        const phone = sanitizeText(body.phone || cur.user_phone, 40);
        const email = sanitizeText(body.email || cur.user_email, 254).toLowerCase();

        if (firstName.length < 2 || lastName.length < 2) {
          return sendJson(res, 400, {
            error: 'invalid_name',
            message: 'Merci de saisir votre prénom et votre nom exactement comme sur votre CNIE ou Passeport.',
          });
        }
        if (!isValidIsoDate(dob)) {
          return sendJson(res, 400, {
            error: 'invalid_dob',
            message: 'Veuillez indiquer une date de naissance valide.',
          });
        }
        const [birthYear, birthMonth, birthDay] = dob.split('-').map(Number);
        const now = new Date();
        const curYear = now.getUTCFullYear();
        let holderAge = curYear - birthYear;
        const mDiff = now.getUTCMonth() - (birthMonth - 1);
        if (mDiff < 0 || (mDiff === 0 && now.getUTCDate() < birthDay)) holderAge -= 1;
        if (birthYear < curYear - 115 || holderAge < 18) {
          return sendJson(res, 400, {
            error: 'invalid_dob_range',
            message: 'Vérifiez l’année de naissance (le titulaire du contrat doit avoir au moins 18 ans).',
          });
        }

        const fullName = `${firstName} ${lastName}`.trim();
        const guestsCount = safeInt(cur.guests_count, 1, 1, 30);
        const existingCoGuests = normalizeCoGuests(cur.co_guests_json, {
          maskId: false,
          maxItems: Math.max(0, guestsCount - 1),
          keepEmptySlots: true,
        });
        const coGuestsToStore = guestsCount > 1 ? existingCoGuests : [];

        const acceptedRulesNow = body.houseRulesAccepted === true;
        const acceptedPrivacyNow = body.privacyConsentAccepted === true;
        const updated = await sql`
          UPDATE client_contracts
          SET guest_first_name = ${firstName},
              guest_last_name = ${lastName},
              guest_dob = ${dob},
              user_name = ${fullName},
              user_phone = ${phone},
              user_email = ${email},
              co_guests_json = ${JSON.stringify(coGuestsToStore)}::jsonb,
              current_step = 3,
              house_rules_accepted = CASE WHEN ${acceptedRulesNow} THEN TRUE ELSE house_rules_accepted END,
              house_rules_accepted_at = CASE WHEN ${acceptedRulesNow} THEN COALESCE(house_rules_accepted_at, NOW()) ELSE house_rules_accepted_at END,
              privacy_consent_accepted = CASE WHEN ${acceptedPrivacyNow} THEN TRUE ELSE privacy_consent_accepted END,
              privacy_consent_at = CASE WHEN ${acceptedPrivacyNow} THEN COALESCE(privacy_consent_at, NOW()) ELSE privacy_consent_at END,
              updated_at = NOW()
          WHERE id = ${String(cur.id)}
          RETURNING *
        `;
        return sendJson(res, 200, { ok: true, contract: mapPublicContract(updated[0]) });
      }

      // ---- Branch A0-start: Launch ID Analyzer DocuPass hosted KYC link (zero ID images touch MarrakechHost DB) ----
      if (kind === 'kyc.start') {
        const shareToken = sanitizeText(body.token, 120);
        if (!SAFE_ID_REGEX.test(shareToken) || shareToken.length < 20) {
          return sendJson(res, 404, { error: 'not_found' });
        }

        const existingRows = await sql`
          SELECT * FROM client_contracts WHERE share_token = ${shareToken} LIMIT 1
        `;
        const cur = existingRows[0];
        if (!cur) return sendJson(res, 404, { error: 'not_found' });
        if (cur.status !== 'sent' && cur.status !== 'viewed') {
          return sendJson(res, 409, { error: 'contract_closed', message: 'This contract can no longer be verified.' });
        }
        if (cur.token_expires_at && new Date(String(cur.token_expires_at)).getTime() <= Date.now()) {
          return sendJson(res, 410, { error: 'expired', message: 'This contract link has expired.' });
        }
        if (cur.kyc_status === 'approved') {
          return sendJson(res, 200, { ok: true, kycStatus: 'approved', contract: mapPublicContract(cur) });
        }
        if (cur.kyc_url && cur.kyc_reference && cur.kyc_status === 'pending' && body.forceNew !== true) {
          return sendJson(res, 200, {
            ok: true,
            kycUrl: String(cur.kyc_url),
            kycReference: String(cur.kyc_reference),
            contract: mapPublicContract(cur),
          });
        }

        const storedFullName = [String(cur.guest_first_name || ''), String(cur.guest_last_name || '')]
          .filter(Boolean)
          .join(' ')
          .trim();
        const fullName = sanitizeText(body.fullName || storedFullName || cur.user_name, 120);
        const dob = sanitizeText(body.dob || cur.guest_dob, 16);
        const phone = sanitizeText(body.phone || cur.user_phone, 40);
        const lang = body.language === 'ar' ? 'ar' : body.language === 'en' ? 'en' : 'fr';
        const session = await createDocupassSession({
          contractId: String(cur.id),
          fullName,
          dob: dob || undefined,
          phone,
          language: lang,
        });
        if (!session.ok) {
          return sendJson(res, session.httpStatus === 503 ? 503 : session.httpStatus === 504 ? 504 : 502, {
            error: session.code,
            message: localizeIdAnalyzerApiError(session.code, session.httpStatus),
          });
        }

        const [updated] = await Promise.all([
          sql`
            UPDATE client_contracts
            SET kyc_provider = 'idanalyzer',
                kyc_reference = ${session.reference},
                kyc_url = ${session.url},
                kyc_status = 'pending',
                kyc_mode = 'camera',
                kyc_issues_json = '[]'::jsonb,
                current_step = GREATEST(current_step, 3),
                updated_at = NOW()
            WHERE id = ${String(cur.id)}
            RETURNING *
          `,
          logAudit(
            { id: cur.owner_id ? String(cur.owner_id) : null, email: `contract-link:${String(cur.user_email || cur.user_phone || 'guest')}` },
            'kyc.session_started',
            'client_contract',
            String(cur.id),
            `Started ID Analyzer DocuPass session ref=${session.reference}`
          ),
        ]);

        return sendJson(res, 200, {
          ok: true,
          kycUrl: session.url,
          kycReference: session.reference,
          contract: mapPublicContract(updated[0]),
        });
      }

      // ---- Branch A0-sync: Pull latest DocuPass status from ID Analyzer (discarding all images) ----
      if (kind === 'kyc.sync') {
        const shareToken = sanitizeText(body.token, 120);
        if (!SAFE_ID_REGEX.test(shareToken) || shareToken.length < 20) {
          return sendJson(res, 404, { error: 'not_found' });
        }
        const rows = await sql`SELECT * FROM client_contracts WHERE share_token = ${shareToken} LIMIT 1`;
        const cur = rows[0];
        if (!cur) return sendJson(res, 404, { error: 'not_found' });
        if (!cur.kyc_reference && !cur.kyc_transaction_id) {
          return sendJson(res, 200, { ok: true, issues: [], contract: mapPublicContract(cur) });
        }
        const txOnly = !cur.kyc_reference && Boolean(cur.kyc_transaction_id);
        const resSummary = cur.kyc_reference
          ? await fetchDocupassSummary(String(cur.kyc_reference))
          : await fetchTransactionSummary(String(cur.kyc_transaction_id));
        if (!resSummary.ok) {
          return sendJson(res, resSummary.httpStatus === 503 ? 503 : resSummary.httpStatus === 504 ? 504 : 502, {
            error: resSummary.code,
            message: localizeIdAnalyzerApiError(resSummary.code, resSummary.httpStatus),
          });
        }
        const evaluated = evaluateKycSummary({
          summary: resSummary.summary,
          warnings: resSummary.warnings,
          expectedFirstName: String(cur.guest_first_name || ''),
          expectedLastName: String(cur.guest_last_name || ''),
          expectedDob: String(cur.guest_dob || ''),
          fallbackIssues: parseKycIssuesJson(cur.kyc_issues_json),
          fallbackWarnings: parseKycWarningsJson(cur.kyc_warnings_json),
        });
        const s = evaluated.summary;
        const nextStatus = evaluated.nextStatus;
        const prevStatus = String(cur.kyc_status || '');
        const statusChanged = Boolean(nextStatus && nextStatus !== 'pending' && nextStatus !== prevStatus);
        const docupassCompleted = txOnly ? true : 'docupassCompleted' in resSummary ? Boolean(resSummary.docupassCompleted) : true;
        const intermediateCount = 'intermediateCount' in resSummary ? Number(resSummary.intermediateCount) : 0;
        const [updated] = await Promise.all([
          sql`
            UPDATE client_contracts
            SET kyc_status = CASE
                  WHEN ${nextStatus} = '' OR ${nextStatus} = 'pending' THEN kyc_status
                  ELSE ${nextStatus}
                END,
                kyc_transaction_id = COALESCE(NULLIF(${s.transactionId}, ''), kyc_transaction_id),
                kyc_verified_name = COALESCE(NULLIF(${s.verifiedName}, ''), kyc_verified_name),
                kyc_doc_type = COALESCE(NULLIF(${s.docType}, ''), kyc_doc_type),
                kyc_doc_number_masked = COALESCE(NULLIF(${s.docNumberMasked}, ''), kyc_doc_number_masked),
                kyc_dob = COALESCE(NULLIF(${s.dob}, ''), kyc_dob),
                kyc_expiry = COALESCE(NULLIF(${s.expiry}, ''), kyc_expiry),
                kyc_nationality = COALESCE(NULLIF(${s.nationality}, ''), kyc_nationality),
                kyc_face_match = COALESCE(${s.faceMatch}, kyc_face_match),
                kyc_liveness = COALESCE(NULLIF(${s.liveness}, ''), kyc_liveness),
                kyc_verified_at = COALESCE(${s.verifiedAt}::timestamptz, kyc_verified_at),
                kyc_issues_json = CASE
                  WHEN ${nextStatus} = 'declined' AND ${evaluated.issues.length} = 0 THEN kyc_issues_json
                  ELSE ${JSON.stringify(evaluated.issues)}::jsonb
                END,
                kyc_warnings_json = ${JSON.stringify(evaluated.warnings)}::jsonb,
                guest_id_type = COALESCE(NULLIF(guest_id_type, ''), NULLIF(${s.docType}, ''), guest_id_type),
                guest_id_number = COALESCE(NULLIF(guest_id_number, ''), NULLIF(${s.docNumberMasked}, ''), guest_id_number),
                updated_at = NOW()
            WHERE id = ${String(cur.id)}
            RETURNING *
          `,
          statusChanged
            ? logAudit(
                { id: cur.owner_id ? String(cur.owner_id) : null, email: `contract-link:${String(cur.user_email || cur.user_phone || 'guest')}` },
                'kyc.idanalyzer_synced',
                'client_contract',
                String(cur.id),
                `ID Analyzer transitioned ${prevStatus || 'none'} -> ${nextStatus} ref=${String(cur.kyc_reference || '')} tx=${String(cur.kyc_transaction_id || s.transactionId || '')}`
              )
            : Promise.resolve(),
          statusChanged && nextStatus === 'review' && cur.user_id
            ? sql`
                INSERT INTO client_messages (user_id, sender_role, sender_name, topic, body)
                VALUES (
                  ${String(cur.user_id)}, 'client', ${String(cur.user_name || 'Guest')}, 'contract',
                  ${`📄 Pièce d’identité en attente de validation manuelle (« ${String(cur.title)} »).`}
                )
              `.catch(() => {})
            : Promise.resolve(),
        ]);
        return sendJson(res, 200, {
          ok: true,
          issues: evaluated.issues,
          warnings: evaluated.warnings,
          docupassCompleted,
          intermediateCount,
          hasTransactionId: Boolean(s.transactionId || cur.kyc_transaction_id),
          contract: mapPublicContract(updated[0]),
        });
      }

      // ---- Branch A0-scan: Verify attached Passport/CNIE (+ optional back + MANDATORY selfie) directly via ID Analyzer POST /scan (zero raw images stored in MarrakechHost DB!) ----
      if (kind === 'kyc.scan') {
        const shareToken = sanitizeText(body.token, 120);
        if (!SAFE_ID_REGEX.test(shareToken) || shareToken.length < 20) {
          return sendJson(res, 404, { error: 'not_found' });
        }

        const rows = await sql`SELECT * FROM client_contracts WHERE share_token = ${shareToken} LIMIT 1`;
        const cur = rows[0];
        if (!cur) return sendJson(res, 404, { error: 'not_found' });
        if (cur.status !== 'sent' && cur.status !== 'viewed') {
          return sendJson(res, 409, { error: 'contract_closed', message: 'This contract can no longer be verified.' });
        }
        if (cur.token_expires_at && new Date(String(cur.token_expires_at)).getTime() <= Date.now()) {
          return sendJson(res, 410, { error: 'expired', message: 'This contract link has expired.' });
        }

        const docType: 'cin' | 'passport' = body.docType === 'passport' ? 'passport' : 'cin';
        const documentFront = typeof body.documentFront === 'string' ? body.documentFront.trim() : '';
        const rawDocumentBack = typeof body.documentBack === 'string' ? body.documentBack.trim() : '';
        const documentBack = docType === 'passport' ? '' : rawDocumentBack;
        const facePhoto = typeof body.facePhoto === 'string' ? body.facePhoto.trim() : '';

        if (!documentFront || !isValidDocumentDataUrl(documentFront, 4 * 1024 * 1024, false)) {
          return sendJson(res, 400, {
            error: 'invalid_document',
            message: 'Merci d’importer une photo ou PDF valide (JPG, PNG, WEBP ou PDF, max 4 Mo).',
          });
        }
        if (docType === 'cin' && !documentBack) {
          return sendJson(res, 400, {
            error: 'missing_document_back',
            message: 'Pour une CNIE, le recto ET le verso sont obligatoires.',
          });
        }
        if (documentBack && !isValidDocumentDataUrl(documentBack, 4 * 1024 * 1024, false)) {
          return sendJson(res, 400, {
            error: 'invalid_document_back',
            message: 'Le verso doit être au format JPG, PNG, WEBP ou PDF (max 4 Mo).',
          });
        }
        if (facePhoto && !isValidDocumentDataUrl(facePhoto, 4 * 1024 * 1024, true)) {
          return sendJson(res, 400, {
            error: 'invalid_face_photo',
            message: 'Le selfie doit être une image JPG, PNG ou WEBP valide (max 4 Mo).',
          });
        }

        const expectedFirstName = sanitizeText(body.firstName || cur.guest_first_name, 80);
        const expectedLastName = sanitizeText(body.lastName || cur.guest_last_name, 80);
        const expectedDob = sanitizeText(body.dob || cur.guest_dob, 16);

        const scanRes = await scanDocumentWithIdAnalyzer({
          contractId: String(cur.id),
          documentFront,
          documentBack: documentBack || undefined,
          facePhoto: facePhoto || undefined,
          expectedFirstName: expectedFirstName || undefined,
          expectedLastName: expectedLastName || undefined,
          expectedDob: expectedDob || undefined,
        });
        if (!scanRes.ok) {
          return sendJson(res, scanRes.httpStatus === 503 ? 503 : scanRes.httpStatus === 504 ? 504 : 502, {
            error: scanRes.code,
            message: localizeIdAnalyzerApiError(scanRes.code, scanRes.httpStatus),
          });
        }

        const s = scanRes.summary;
        const resolvedDocType = s.docType || docType;
        const [updated] = await Promise.all([
          sql`
            UPDATE client_contracts
            SET kyc_provider = 'idanalyzer',
                kyc_status = CASE WHEN kyc_status = 'approved' THEN 'approved' ELSE 'review' END,
                kyc_mode = 'upload',
                kyc_transaction_id = COALESCE(NULLIF(${s.transactionId}, ''), kyc_transaction_id),
                kyc_verified_name = COALESCE(NULLIF(${s.verifiedName}, ''), kyc_verified_name),
                kyc_doc_type = COALESCE(NULLIF(${resolvedDocType}, ''), kyc_doc_type),
                kyc_doc_number_masked = COALESCE(NULLIF(${s.docNumberMasked}, ''), kyc_doc_number_masked),
                kyc_dob = COALESCE(NULLIF(${s.dob}, ''), kyc_dob),
                kyc_expiry = COALESCE(NULLIF(${s.expiry}, ''), kyc_expiry),
                kyc_nationality = COALESCE(NULLIF(${s.nationality}, ''), kyc_nationality),
                kyc_face_match = COALESCE(${s.faceMatch}, kyc_face_match),
                kyc_liveness = COALESCE(NULLIF(${s.liveness}, ''), kyc_liveness),
                kyc_verified_at = COALESCE(${s.verifiedAt}::timestamptz, NOW()),
                kyc_issues_json = '[]'::jsonb,
                kyc_warnings_json = '[]'::jsonb,
                current_step = GREATEST(current_step, 3),
                guest_id_type = COALESCE(NULLIF(${resolvedDocType}, ''), guest_id_type),
                guest_id_number = COALESCE(NULLIF(${s.docNumberMasked}, ''), guest_id_number),
                updated_at = NOW()
            WHERE id = ${String(cur.id)}
            RETURNING *
          `,
          logAudit(
            { id: cur.owner_id ? String(cur.owner_id) : null, email: `contract-link:${String(cur.user_email || cur.user_phone || 'guest')}` },
            'kyc.document_scanned',
            'client_contract',
            String(cur.id),
            `Scanned ID via unified manual-review profile tx=${s.transactionId || '—'} (no selfie, no raw ID image stored)`
          ),
          cur.user_id
            ? sql`
                INSERT INTO client_messages (user_id, sender_role, sender_name, topic, body)
                VALUES (
                  ${String(cur.user_id)}, 'client', ${String(cur.user_name || 'Guest')}, 'contract',
                  ${`📄 Pièce d’identité scannée & archivée dans ID Analyzer — en attente de vérification manuelle (« ${String(cur.title)} »).`}
                )
              `.catch(() => {})
            : Promise.resolve(),
        ]);

        return sendJson(res, 200, {
          ok: true,
          status: s.status,
          warnings: scanRes.warnings,
          issues: scanRes.issues,
          contract: mapPublicContract(updated[0]),
        });
      }

      // ---- Branch A0-coguest-scan: OCR + ID Analyzer Vault archive ONLY for accompanying guests (NO selfie / NO verification) ----
      if (kind === 'kyc.co_guest_scan') {
        const shareToken = sanitizeText(body.token, 120);
        if (!SAFE_ID_REGEX.test(shareToken) || shareToken.length < 20) {
          return sendJson(res, 404, { error: 'not_found' });
        }

        const rows = await sql`SELECT * FROM client_contracts WHERE share_token = ${shareToken} LIMIT 1`;
        const cur = rows[0];
        if (!cur) return sendJson(res, 404, { error: 'not_found' });
        if (cur.status !== 'sent' && cur.status !== 'viewed') {
          return sendJson(res, 409, { error: 'contract_closed', message: 'Ce contrat est déjà clôturé.' });
        }
        if (cur.token_expires_at && new Date(String(cur.token_expires_at)).getTime() <= Date.now()) {
          return sendJson(res, 410, { error: 'expired', message: 'Ce lien de contrat a expiré.' });
        }

        const guestsCount = safeInt(cur.guests_count, 1, 1, 30);
        const maxExtra = Math.max(0, guestsCount - 1);
        const guestIndex = Math.floor(Number(body.guestIndex));
        if (!Number.isFinite(guestIndex) || guestIndex < 0 || guestIndex >= maxExtra) {
          return sendJson(res, 400, {
            error: 'invalid_guest_index',
            message: 'Accompagnant invalide pour ce contrat.',
          });
        }

        const docType: 'cin' | 'passport' = body.docType === 'passport' ? 'passport' : 'cin';
        const documentFront = typeof body.documentFront === 'string' ? body.documentFront.trim() : '';
        const rawDocumentBack = typeof body.documentBack === 'string' ? body.documentBack.trim() : '';
        const documentBack = docType === 'passport' ? '' : rawDocumentBack;
        if (!documentFront || !isValidDocumentDataUrl(documentFront, 4 * 1024 * 1024, false)) {
          return sendJson(res, 400, {
            error: 'invalid_document',
            message: 'Merci d’importer une photo ou PDF valide (JPG, PNG, WEBP ou PDF, max 4 Mo).',
          });
        }
        if (docType === 'cin' && !documentBack) {
          return sendJson(res, 400, {
            error: 'missing_document_back',
            message: 'Pour une CNIE, le recto ET le verso sont obligatoires.',
          });
        }
        if (documentBack && !isValidDocumentDataUrl(documentBack, 4 * 1024 * 1024, false)) {
          return sendJson(res, 400, {
            error: 'invalid_document_back',
            message: 'Le verso doit être au format JPG, PNG, WEBP ou PDF (max 4 Mo).',
          });
        }

        const scanRes = await scanCoGuestArchiveWithIdAnalyzer({
          contractId: String(cur.id),
          guestIndex,
          documentFront,
          documentBack: documentBack || undefined,
        });
        if (!scanRes.ok) {
          return sendJson(res, scanRes.httpStatus === 503 ? 503 : scanRes.httpStatus === 504 ? 504 : 502, {
            error: scanRes.code,
            message: localizeIdAnalyzerApiError(scanRes.code, scanRes.httpStatus),
          });
        }

        const existingCoGuests = normalizeCoGuests(cur.co_guests_json, {
          maskId: false,
          maxItems: maxExtra,
          keepEmptySlots: true,
        });
        const paddedLen = Math.max(existingCoGuests.length, guestIndex + 1);
        const nextCoGuests = Array.from({ length: paddedLen }, (_, i) => {
          const prev = existingCoGuests[i];
          return prev
            ? { ...prev }
            : { fullName: '', nationality: '', dob: '', idType: 'cin' as const, idNumber: '' };
        });

        const prevSlot = nextCoGuests[guestIndex];
        nextCoGuests[guestIndex] = {
          fullName: scanRes.fullName || (prevSlot.isMinor ? '' : prevSlot.fullName),
          nationality: scanRes.nationality || (prevSlot.isMinor ? '' : prevSlot.nationality),
          dob: scanRes.dob || (prevSlot.isMinor ? '' : prevSlot.dob),
          idType: scanRes.idNumber || scanRes.fullName ? scanRes.idType : docType,
          idNumber: scanRes.idNumber || (prevSlot.isMinor ? '' : prevSlot.idNumber),
          transactionId: scanRes.transactionId || prevSlot.transactionId,
          archivedAt: scanRes.archivedAt,
        };

        const [updated] = await Promise.all([
          sql`
            UPDATE client_contracts
            SET co_guests_json = ${JSON.stringify(nextCoGuests)}::jsonb,
                updated_at = NOW()
            WHERE id = ${String(cur.id)}
            RETURNING *
          `,
          logAudit(
            { id: cur.owner_id ? String(cur.owner_id) : null, email: `contract-link:${String(cur.user_email || cur.user_phone || 'guest')}` },
            'kyc.co_guest_archived',
            'client_contract',
            String(cur.id),
            `Archived co-guest #${guestIndex + 2} via ID Analyzer OCR-only profile ocrFields=${scanRes.ocrFieldsFound} tx=${scanRes.transactionId || '—'} (no raw ID image stored)`
          ),
        ]);

        return sendJson(res, 200, {
          ok: true,
          guestIndex,
          ocrFieldsFound: scanRes.ocrFieldsFound,
          extracted: {
            fullName: scanRes.fullName,
            nationality: scanRes.nationality,
            dob: scanRes.dob,
            idType: scanRes.idType,
            idNumberMasked: scanRes.idNumberMasked,
            archivedAt: scanRes.archivedAt,
          },
          contract: mapPublicContract(updated[0]),
        });
      }

      // ---- Branch A0-minor: Declare an accompanying minor child (< 18) without an ID scan ----
      if (kind === 'kyc.co_guest_minor') {
        const shareToken = sanitizeText(body.token, 120);
        if (!SAFE_ID_REGEX.test(shareToken) || shareToken.length < 20) {
          return sendJson(res, 404, { error: 'not_found' });
        }

        const existing = await sql`
          SELECT * FROM client_contracts
          WHERE share_token = ${shareToken}
          LIMIT 1
        `;
        if (existing.length === 0) {
          return sendJson(res, 404, { error: 'not_found' });
        }
        const cur = existing[0];
        if (cur.status === 'signed' || cur.status === 'cancelled' || cur.status === 'declined') {
          return sendJson(res, 409, { error: 'closed', message: 'Ce contrat est déjà clôturé.' });
        }
        if (cur.token_expires_at && new Date(String(cur.token_expires_at)).getTime() < Date.now()) {
          return sendJson(res, 410, { error: 'expired', message: 'This contract link has expired.' });
        }

        const guestsCount = safeInt(cur.guests_count, 1, 1, 30);
        const maxExtra = Math.max(0, guestsCount - 1);
        const childrenCount = safeInt(cur.children_count, 0, 0, maxExtra);
        const adultExtra = Math.max(0, maxExtra - childrenCount);
        const guestIndex = Math.floor(Number(body.guestIndex));
        if (!Number.isFinite(guestIndex) || guestIndex < 0 || guestIndex >= maxExtra) {
          return sendJson(res, 400, {
            error: 'invalid_guest_index',
            message: 'Accompagnant invalide pour ce contrat.',
          });
        }
        if (childrenCount <= 0 || guestIndex < adultExtra) {
          return sendJson(res, 403, {
            error: 'not_a_child_slot',
            message: 'Ce voyageur est enregistré comme adulte (18+) : veuillez scanner une CNIE ou un Passeport.',
          });
        }

        const childName = sanitizeText(body.fullName, 120);
        const childDob = sanitizeText(body.dob, 16);
        const childNationality = sanitizeText(body.nationality, 80);
        const guardianConfirmed = body.guardianConfirmed === true;

        if (childName.length < 2) {
          return sendJson(res, 400, {
            error: 'invalid_child_name',
            message: 'Merci d’indiquer le nom complet de l’enfant.',
          });
        }
        if (!isValidIsoDate(childDob)) {
          return sendJson(res, 400, {
            error: 'invalid_child_dob',
            message: 'Merci d’indiquer une date de naissance valide.',
          });
        }
        const now = new Date();
        const [by, bm, bd] = childDob.split('-').map(Number);
        const birthDate = new Date(Date.UTC(by, bm - 1, bd));
        if (
          birthDate.getUTCFullYear() !== by ||
          birthDate.getUTCMonth() !== bm - 1 ||
          birthDate.getUTCDate() !== bd ||
          birthDate.getTime() > now.getTime()
        ) {
          return sendJson(res, 400, {
            error: 'invalid_child_dob',
            message: 'La date de naissance ne peut pas être dans le futur.',
          });
        }
        let age = now.getUTCFullYear() - by;
        const mDiff = now.getUTCMonth() - (bm - 1);
        if (mDiff < 0 || (mDiff === 0 && now.getUTCDate() < bd)) age -= 1;
        if (age >= 18) {
          return sendJson(res, 400, {
            error: 'not_a_minor',
            message: 'Pour un voyageur majeur (18 ans et plus), merci de sélectionner CNIE ou Passeport.',
          });
        }
        if (!guardianConfirmed) {
          return sendJson(res, 400, {
            error: 'guardian_required',
            message: 'Merci de confirmer que l’enfant est accompagné d’un parent ou tuteur légal présent.',
          });
        }

        const existingCoGuests = normalizeCoGuests(cur.co_guests_json, {
          maskId: false,
          maxItems: maxExtra,
          keepEmptySlots: true,
        });
        const paddedLen = Math.max(existingCoGuests.length, guestIndex + 1);
        const nextCoGuests = Array.from({ length: paddedLen }, (_, i) => {
          const prev = existingCoGuests[i];
          return prev
            ? { ...prev }
            : { fullName: '', nationality: '', dob: '', idType: 'cin' as const, idNumber: '' };
        });
        const declaredAt = new Date().toISOString();
        nextCoGuests[guestIndex] = {
          fullName: childName,
          nationality: childNationality,
          dob: childDob,
          idType: 'minor',
          idNumber: '',
          isMinor: true,
          guardianConfirmed: true,
          archivedAt: declaredAt,
        };

        const [updated] = await Promise.all([
          sql`
            UPDATE client_contracts
            SET co_guests_json = ${JSON.stringify(nextCoGuests)}::jsonb,
                updated_at = NOW()
            WHERE id = ${String(cur.id)}
            RETURNING *
          `,
          logAudit(
            { id: cur.owner_id ? String(cur.owner_id) : null, email: `contract-link:${String(cur.user_email || cur.user_phone || 'guest')}` },
            'kyc.co_guest_minor_declared',
            'client_contract',
            String(cur.id),
            `Declared minor co-guest #${guestIndex + 2} (<18, no ID scan required, guardian confirmed)`
          ),
        ]);

        return sendJson(res, 200, {
          ok: true,
          guestIndex,
          guest: {
            fullName: childName,
            nationality: childNationality,
            dob: childDob,
            idType: 'minor',
            idNumber: '',
            isMinor: true,
            guardianConfirmed: true,
            archivedAt: declaredAt,
          },
          contract: mapPublicContract(updated[0]),
        });
      }

      // ---- Branch A1: Guest declines house rules via share link ----
      if (kind === 'contract.decline') {
        const shareToken = sanitizeText(body.token, 120);
        const reason = sanitizeText(body.reason, 600);
        if (!SAFE_ID_REGEX.test(shareToken) || shareToken.length < 20) {
          return sendJson(res, 404, { error: 'not_found' });
        }

        const updated = await sql`
          UPDATE client_contracts
          SET status = 'declined',
              house_rules_accepted = FALSE,
              house_rules_declined_at = NOW(),
              decline_reason = ${reason},
              updated_at = NOW()
          WHERE share_token = ${shareToken}
            AND status IN ('sent', 'viewed')
          RETURNING *
        `;
        if (!updated[0]) {
          return sendJson(res, 409, {
            error: 'cannot_decline',
            message: 'Contract not found, already signed, or closed.',
          });
        }

        const c = updated[0];
        if (c.user_id) {
          await sql`
            INSERT INTO client_messages (user_id, sender_role, sender_name, topic, body)
            VALUES (
              ${String(c.user_id)}, 'client', ${String(c.user_name || 'Guest')}, 'contract',
              ${`⚠️ House rules declined for "${String(c.title)}".${reason ? ` Reason: ${reason}` : ''} MarrakechHost cannot host this stay without house rule acceptance.`}
            )
          `;
        }

        await logAudit(
          { id: c.owner_id ? String(c.owner_id) : null, email: `contract-link:${String(c.user_email || c.user_phone || 'guest')}` },
          'contract.rules_declined',
          'client_contract',
          String(c.id),
          `Guest declined house rules for "${String(c.title)}"${reason ? `: ${reason}` : ''}`
        );

        return sendJson(res, 200, { ok: true, contract: mapPublicContract(c) });
      }

      // ---- Branch A2: Guest accepts house rules, acknowledges CIN protection, verifies ID (DocuPass or upload) & e-signs ----
      if (kind === 'contract.sign') {
        const shareToken = sanitizeText(body.token, 120);
        if (!SAFE_ID_REGEX.test(shareToken) || shareToken.length < 20) {
          return sendJson(res, 404, { error: 'not_found' });
        }

        const existingRows = await sql`
          SELECT * FROM client_contracts WHERE share_token = ${shareToken} LIMIT 1
        `;
        const cur = existingRows[0];
        if (!cur) return sendJson(res, 404, { error: 'not_found' });
        if (cur.status === 'signed') {
          return sendJson(res, 409, { error: 'already_signed', message: 'This contract has already been signed.' });
        }
        if (cur.status === 'declined' || cur.status === 'cancelled') {
          return sendJson(res, 409, { error: 'contract_closed', message: 'This contract is closed and cannot be signed.' });
        }
        if (cur.token_expires_at && new Date(String(cur.token_expires_at)).getTime() <= Date.now()) {
          return sendJson(res, 410, { error: 'expired', message: 'This contract link has expired.' });
        }

        const rules = normalizeStoredHouseRules(cur.house_rules);
        const hasRules = rules.length > 0 || Boolean(String(cur.custom_house_rules ?? '').trim());
        const houseRulesAccepted = body.houseRulesAccepted === true;
        const privacyConsentAccepted = body.privacyConsentAccepted === true;

        if (hasRules && !houseRulesAccepted) {
          return sendJson(res, 400, {
            error: 'house_rules_required',
            message: 'You must accept all house rules to sign. Without acceptance, MarrakechHost cannot host this stay.',
          });
        }
        if (!privacyConsentAccepted) {
          return sendJson(res, 400, {
            error: 'privacy_consent_required',
            message: 'Please acknowledge the CIN / Passport data protection notice before signing.',
          });
        }

        const kycCleared = cur.kyc_status === 'approved';
        if (isIdAnalyzerConfigured() && !kycCleared) {
          return sendJson(res, 400, {
            error: cur.kyc_status === 'review' ? 'kyc_pending_review' : 'kyc_required',
            message:
              cur.kyc_status === 'review'
                ? 'Nous vérifions vos documents. Vous recevrez un message dès leur acceptation pour pouvoir signer.'
                : 'Veuillez scanner votre pièce d’identité (CNIE ou Passeport) avant de signer le contrat.',
          });
        }
        const fullName = sanitizeText(body.fullName || cur.kyc_verified_name || cur.user_name, 160);
        const phone = sanitizeText(body.phone || cur.user_phone, 40);
        const email = sanitizeText(body.email || cur.user_email, 254).toLowerCase();
        const guestIdTypeRaw = sanitizeText(body.guestIdType || cur.kyc_doc_type, 20);
        const guestIdType =
          guestIdTypeRaw === 'passport' || guestIdTypeRaw === 'rc' || guestIdTypeRaw === 'residence' || guestIdTypeRaw === 'dl'
            ? guestIdTypeRaw
            : 'cin';
        const rawInputIdNum = sanitizeText(body.guestIdNumber, 60).toUpperCase();
        const guestIdNumber =
          rawInputIdNum ||
          (kycCleared ? sanitizeText(cur.kyc_doc_number_masked || 'KYC-VERIFIED', 60) : '');
        const guestIdDocName = sanitizeText(body.guestIdDocName, 180) || null;
        const guestIdDocDataUrl = kycCleared
          ? ''
          : typeof body.guestIdDocDataUrl === 'string'
            ? body.guestIdDocDataUrl.trim()
            : '';
        const signatureDataUrl = typeof body.signatureDataUrl === 'string' ? body.signatureDataUrl.trim() : '';

        if (fullName.length < 2 || (!kycCleared && guestIdNumber.length < 3)) {
          return sendJson(res, 400, {
            error: 'invalid_identity',
            message: 'Full name and CIN / Passport verification are required.',
          });
        }
        if (!kycCleared && !guestIdDocDataUrl && !cur.guest_id_doc_data_url) {
          return sendJson(res, 400, {
            error: 'id_doc_required',
            message: 'Please complete identity verification or upload your CIN / Passport.',
          });
        }
        if (guestIdDocDataUrl && !isValidDocumentDataUrl(guestIdDocDataUrl, 4 * 1024 * 1024, false)) {
          return sendJson(res, 400, {
            error: 'invalid_document',
            message: 'ID document must be PNG, JPG, WEBP, or PDF up to 4 MB.',
          });
        }
        if (!signatureDataUrl || !isValidDocumentDataUrl(signatureDataUrl, 512 * 1024, true)) {
          return sendJson(res, 400, {
            error: 'invalid_signature',
            message: 'Valid drawn signature (PNG/JPG/WEBP) is required.',
          });
        }

        const updated = await sql`
          UPDATE client_contracts
          SET status = 'signed',
              user_name = ${fullName},
              user_phone = ${phone},
              user_email = ${email},
              house_rules_accepted = ${houseRulesAccepted || !hasRules},
              house_rules_accepted_at = NOW(),
              privacy_consent_accepted = TRUE,
              privacy_consent_at = NOW(),
              guest_id_type = ${guestIdType},
              guest_id_number = ${guestIdNumber},
              guest_id_doc_data_url = COALESCE(NULLIF(${guestIdDocDataUrl}, ''), guest_id_doc_data_url),
              guest_id_doc_name = COALESCE(${guestIdDocName}, guest_id_doc_name),
              signature_data_url = ${signatureDataUrl},
              signature_draft_url = NULL,
              current_step = 5,
              signed_at = NOW(),
              updated_at = NOW()
          WHERE id = ${String(cur.id)}
            AND status IN ('sent', 'viewed')
          RETURNING *
        `;
        if (!updated[0]) {
          return sendJson(res, 409, { error: 'cannot_sign' });
        }

        if (cur.user_id) {
          await sql`
            INSERT INTO client_messages (user_id, sender_role, sender_name, topic, body)
            VALUES (
              ${String(cur.user_id)}, 'client', ${fullName}, 'contract',
              ${`✅ Signed contract: "${String(cur.title)}" — House rules accepted & protected ID submitted (${maskIdNumber(guestIdNumber)}). Ready for check-in!`}
            )
          `;
        }

        await logAudit(
          { id: cur.owner_id ? String(cur.owner_id) : null, email: `contract-link:${email || phone || 'guest'}` },
          'contract.signed',
          'client_contract',
          String(cur.id),
          `Guest "${fullName}" accepted ${rules.length} house rule(s), acknowledged ID privacy & signed "${String(cur.title)}"`
        );

        let unlockedProperty: { address?: string; googleMapsUrl?: string } | undefined;
        if (updated[0].property_id) {
          const pRows = await sql`
            SELECT address, google_maps_url FROM properties WHERE id = ${String(updated[0].property_id)} LIMIT 1
          `;
          if (pRows[0]) {
            unlockedProperty = {
              address: String(pRows[0].address ?? ''),
              googleMapsUrl: pRows[0].google_maps_url ? String(pRows[0].google_maps_url) : undefined,
            };
          }
        }

        return sendJson(res, 200, {
          ok: true,
          contract: mapPublicContract(updated[0]),
          property: unlockedProperty,
        });
      }

      // ---- Branch B: Tenant Mobile Onboarding Invite ----
      const token = sanitizeText(body.token, 120);
      if (!SAFE_ID_REGEX.test(token) || token.length < 16) {
        return sendJson(res, 404, { error: 'not_found' });
      }

      const fullName = sanitizeText(body.fullName, 160);
      const phone = sanitizeText(body.phone, 40);
      const email = sanitizeText(body.email, 254);
      const idTypeRaw = sanitizeText(body.idType, 16);
      const idType = idTypeRaw === 'passport' || idTypeRaw === 'rc' ? idTypeRaw : 'cin';
      const idNumber = sanitizeText(body.idNumber, 60).toUpperCase();
      const profession = sanitizeText(body.profession, 120);
      const idDocumentName = sanitizeText(body.idDocumentName, 180) || null;
      const idDocumentDataUrl = typeof body.idDocumentDataUrl === 'string' ? body.idDocumentDataUrl.trim() : '';
      const signatureDataUrl = typeof body.signatureDataUrl === 'string' ? body.signatureDataUrl.trim() : '';

      if (fullName.length < 2 || idNumber.length < 3 || !signatureDataUrl) {
        return sendJson(res, 400, {
          error: 'invalid_submission',
          message: 'Full name, ID number, and signature are required.',
        });
      }

      // Strictly disallow SVG/HTML uploads (XSS defense)
      if (idDocumentDataUrl && !isValidDocumentDataUrl(idDocumentDataUrl, 4 * 1024 * 1024, false)) {
        return sendJson(res, 400, {
          error: 'invalid_document',
          message: 'Only PNG, JPG, WEBP, or PDF files up to 4 MB are allowed.',
        });
      }
      if (!isValidDocumentDataUrl(signatureDataUrl, 512 * 1024, true)) {
        return sendJson(res, 400, {
          error: 'invalid_signature',
          message: 'Invalid signature format.',
        });
      }

      const inviteRows = await sql`
        SELECT * FROM onboarding_invites WHERE token = ${token} LIMIT 1
      `;
      const invite = inviteRows[0];
      if (!invite) {
        return sendJson(res, 404, { error: 'not_found' });
      }
      if (invite.status === 'completed') {
        return sendJson(res, 409, { error: 'already_completed', message: 'This lease has already been signed.' });
      }
      if (invite.expires_at && new Date(String(invite.expires_at)).getTime() <= Date.now()) {
        return sendJson(res, 410, { error: 'expired', message: 'This onboarding link has expired.' });
      }

      const ownerId = String(invite.owner_id);
      const pfx = ownerId.slice(0, 8);
      const today = new Date().toISOString().slice(0, 10);
      const month = today.slice(0, 7);
      const tenantId = `${pfx}-ten-${crypto.randomBytes(6).toString('hex')}`;
      const leaseId = `${pfx}-lease-${crypto.randomBytes(6).toString('hex')}`;
      const paymentId = `${pfx}-pay-${month}-${crypto.randomBytes(4).toString('hex')}`;
      const endDate = addMonthsToDate(String(invite.start_date), Number(invite.duration_months ?? 12));

      // Atomic conditional claim on pending invite to eliminate race conditions / double submission
      const claimed = await sql`
        UPDATE onboarding_invites
        SET status = 'completed', completed_at = ${today}, tenant_id = ${tenantId}, lease_id = ${leaseId}
        WHERE token = ${token} AND status = 'pending'
        RETURNING token
      `;
      if (claimed.length === 0) {
        return sendJson(res, 409, { error: 'already_completed' });
      }

      try {
        await sql`
          INSERT INTO tenants (
            id, owner_id, full_name, type, email, phone, id_type, id_number,
            profession, id_document_data_url, id_document_name, signature_data_url,
            onboarded_via_link, created_at
          )
          VALUES (
            ${tenantId}, ${ownerId}, ${fullName},
            ${invite.lease_type === 'commercial' ? 'company' : 'individual'},
            ${email}, ${phone}, ${idType}, ${idNumber}, ${profession},
            ${idDocumentDataUrl || null}, ${idDocumentName}, ${signatureDataUrl},
            TRUE, ${today}
          )
        `;

        await sql`
          INSERT INTO leases (
            id, owner_id, property_id, tenant_id, lease_type, start_date, end_date,
            base_rent_mad, syndic_mad, deposit_mad, deposit_paid, due_day, status,
            signed_at, signature_data_url
          )
          VALUES (
            ${leaseId}, ${ownerId}, ${invite.property_id}, ${tenantId},
            ${invite.lease_type}, ${invite.start_date}, ${endDate},
            ${invite.base_rent_mad}, ${invite.syndic_mad}, ${invite.deposit_mad},
            FALSE, 5, 'active', ${today}, ${signatureDataUrl}
          )
        `;

        await sql`
          INSERT INTO rent_payments (
            id, owner_id, lease_id, property_id, tenant_id, month,
            expected_base_mad, expected_syndic_mad, paid_amount_mad, status
          )
          VALUES (
            ${paymentId}, ${ownerId}, ${leaseId}, ${invite.property_id}, ${tenantId}, ${month},
            ${invite.base_rent_mad}, ${invite.syndic_mad}, 0, 'pending'
          )
        `;

        await sql`
          UPDATE properties SET status = 'occupied', updated_at = NOW()
          WHERE id = ${invite.property_id} AND owner_id = ${ownerId}
        `;
      } catch (insertErr) {
        await sql`
          UPDATE onboarding_invites
          SET status = 'pending', completed_at = NULL, tenant_id = NULL, lease_id = NULL
          WHERE token = ${token} AND tenant_id = ${tenantId}
        `.catch(() => {});
        throw insertErr;
      }

      await logAudit(
        { id: ownerId, email: `onboarding:${email || 'anonymous'}` },
        'onboarding.complete',
        'lease',
        leaseId,
        `Tenant "${fullName}" completed mobile onboarding & signed lease`
      );

      return sendJson(res, 201, {
        ok: true,
        tenant: {
          id: tenantId,
          fullName,
          email,
          phone,
          idType,
          idNumber,
          profession,
        },
        lease: {
          id: leaseId,
          propertyId: String(invite.property_id),
          leaseType: invite.lease_type === 'commercial' ? 'commercial' : 'residential',
          startDate: String(invite.start_date),
          endDate,
          baseRentMad: Number(invite.base_rent_mad ?? 0),
          syndicMad: Number(invite.syndic_mad ?? 0),
          depositMad: Number(invite.deposit_mad ?? 0),
          depositPaid: false,
          signedAt: today,
          signatureDataUrl,
        },
      });
    }

    return sendJson(res, 405, { error: 'method_not_allowed' });
  } catch (err) {
    if (err instanceof PayloadTooLargeError) {
      return sendJson(res, 413, { error: 'payload_too_large', message: 'Uploaded file exceeds the allowed size limit.' });
    }
    if (err instanceof InvalidJsonError) {
      return sendJson(res, 400, { error: 'invalid_json' });
    }
    console.error('Onboarding API error:', err);
    return sendJson(res, 500, { error: 'server_error' });
  }
}
