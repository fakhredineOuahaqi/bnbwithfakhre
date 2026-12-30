import crypto from 'node:crypto';
import {
  type ApiRequest,
  type ApiResponse,
  enforceCsrf,
  ensureSchema,
  getRequestOrigin,
  getSql,
  InvalidJsonError,
  logAudit,
  PayloadTooLargeError,
  readJsonBody,
  requireAdmin,
  sendJson,
} from '../_db.js';
import { ensureMarrakechCatalog } from '../_seedMarrakech.js';
import {
  generateOpaqueToken,
  isValidDocumentDataUrl,
  isValidIsoDate,
  isValidSafeHttpsUrl,
  normalizeCoGuests,
  SAFE_ID_REGEX,
  safeInt,
  safeNumber,
  sanitizeText,
  UUID_REGEX,
} from '../_security.js';
import {
  normalizeStoredHouseRules,
  resolveHouseRulesByIds,
} from '../_houseRules.js';
import {
  evaluateKycSummary,
  fetchDocupassSummary,
  fetchTransactionDocNumberMap,
  fetchTransactionSummary,
  isIdAnalyzerConfigured,
  parseKycIssuesJson,
  parseKycWarningsJson,
} from '../_idAnalyzer.js';
import {
  computeOwnerShareMad,
  removeOwnerSettlementFromWallet,
  removeOwnerTransferFromWallet,
  removePayoutFromWallet,
  syncOwnerSettlementToWallet,
  syncReservationPayoutToWallet,
} from '../_walletSync.js';

const TICKET_STATUSES = ['submitted', 'assigned', 'scheduled', 'in_progress', 'resolved'];
const RESERVATION_STATUSES = ['pending', 'confirmed', 'cancelled'];
const EXP_CATEGORIES = ['desert', 'atlas', 'medina', 'air', 'wellness', 'event'];
const PRICE_TIERS = ['$', '$$', '$$$'];
const CONTRACT_TYPES = ['short_stay', 'villa_rental', 'private_room', 'long_term', 'commercial', 'custom'];

const DEFAULT_AIRBNB_HOST_FEE_RATE = 15.5;
const DEFAULT_AIRBNB_VAT_RATE = 20;

function computeServerContractEarnings(params: {
  rentMad: number;
  bookingSource: unknown;
  platformFeeRate?: unknown;
  platformFeeVatRate?: unknown;
  platformFeeMadOverride?: unknown;
}) {
  const rentMad = safeInt(params.rentMad, 0, 0, 50_000_000);
  const bookingSource = params.bookingSource === 'airbnb' ? 'airbnb' : 'direct';
  if (bookingSource !== 'airbnb') {
    return {
      bookingSource: 'direct' as const,
      platformFeeRate: 0,
      platformFeeVatRate: 0,
      platformFeeMad: 0,
      netPayoutMad: rentMad,
    };
  }
  const platformFeeRate = Number(
    safeNumber(params.platformFeeRate, DEFAULT_AIRBNB_HOST_FEE_RATE, 0, 50).toFixed(2)
  );
  const platformFeeVatRate = Number(
    safeNumber(params.platformFeeVatRate, DEFAULT_AIRBNB_VAT_RATE, 0, 35).toFixed(2)
  );
  const autoFeeMad = Math.min(
    rentMad,
    Math.round(rentMad * (platformFeeRate / 100) * (1 + platformFeeVatRate / 100))
  );
  const rawOverride = params.platformFeeMadOverride;
  const hasOverride =
    rawOverride !== undefined &&
    rawOverride !== null &&
    rawOverride !== '' &&
    Number.isFinite(Number(rawOverride)) &&
    Number(rawOverride) >= 0;
  const platformFeeMad = hasOverride
    ? safeInt(rawOverride, autoFeeMad, 0, rentMad)
    : autoFeeMad;
  const netPayoutMad = Math.max(0, rentMad - platformFeeMad);
  return {
    bookingSource: 'airbnb' as const,
    platformFeeRate,
    platformFeeVatRate,
    platformFeeMad,
    netPayoutMad,
  };
}

async function findOverlappingContracts(
  sql: ReturnType<typeof getSql>,
  propertyId: string,
  startDate: string,
  endDate: string,
  excludeId?: string
) {
  if (!propertyId || !isValidIsoDate(startDate) || !isValidIsoDate(endDate) || endDate <= startDate) {
    return [];
  }
  const rows = excludeId
    ? await sql`
        SELECT id, title, user_name, start_date, end_date, status
        FROM client_contracts
        WHERE property_id = ${propertyId}
          AND id <> ${excludeId}
          AND status IN ('signed', 'sent', 'viewed')
          AND start_date ~ '^\d{4}-\d{2}-\d{2}$'
          AND end_date ~ '^\d{4}-\d{2}-\d{2}$'
          AND start_date < ${endDate}
          AND ${startDate} < end_date
        ORDER BY start_date ASC
        LIMIT 3
      `
    : await sql`
        SELECT id, title, user_name, start_date, end_date, status
        FROM client_contracts
        WHERE property_id = ${propertyId}
          AND status IN ('signed', 'sent', 'viewed')
          AND start_date ~ '^\d{4}-\d{2}-\d{2}$'
          AND end_date ~ '^\d{4}-\d{2}-\d{2}$'
          AND start_date < ${endDate}
          AND ${startDate} < end_date
        ORDER BY start_date ASC
        LIMIT 3
      `;
  return rows.map((r) => ({
    id: String(r.id),
    title: String(r.title ?? ''),
    userName: String(r.user_name ?? ''),
    startDate: String(r.start_date ?? ''),
    endDate: String(r.end_date ?? ''),
    status: String(r.status ?? ''),
  }));
}

function formatConflictMessage(
  conflict: { userName: string; startDate: string; endDate: string; status: string }
): string {
  const statusLabel = conflict.status === 'signed' ? 'signed' : 'active';
  return `Dates already blocked (${conflict.startDate} → ${conflict.endDate}) by ${conflict.userName || 'another guest'} (${statusLabel} contract). Cancel or delete that contract first to free these dates.`;
}

function isoOrNull(val: unknown): string | null {
  if (!val) return null;
  return val instanceof Date ? val.toISOString() : String(val);
}

function safeMediaOrAsset(raw: unknown): string {
  const val = sanitizeText(raw, 500);
  if (!val) return '';
  if (val.startsWith('asset:') && /^asset:[a-z0-9-]+$/i.test(val)) return val;
  if (isValidSafeHttpsUrl(val)) return val;
  return '';
}

function safeList(raw: unknown, maxItems = 10, maxLen = 120): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => sanitizeText(item, maxLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

function mapExperience(r: Record<string, unknown>) {
  return {
    id: String(r.id),
    titleFr: String(r.title_fr ?? ''),
    titleEn: String(r.title_en ?? ''),
    category: String(r.category ?? 'desert'),
    neighborhood: String(r.neighborhood ?? ''),
    meetingPoint: String(r.meeting_point ?? ''),
    durationLabel: String(r.duration_label ?? ''),
    priceMad: Number(r.price_mad ?? 0),
    rating: Number(r.rating ?? 4.9),
    reviewCount: Number(r.review_count ?? 0),
    maxGuests: Number(r.max_guests ?? 12),
    summaryFr: String(r.summary_fr ?? ''),
    summaryEn: String(r.summary_en ?? ''),
    highlightsFr: Array.isArray(r.highlights_fr) ? r.highlights_fr.map(String) : [],
    highlightsEn: Array.isArray(r.highlights_en) ? r.highlights_en.map(String) : [],
    availableTimes: Array.isArray(r.available_times) ? r.available_times.map(String) : [],
    imageUrl: String(r.image_url ?? ''),
    mapUrl: String(r.map_url ?? ''),
    isFeatured: Boolean(r.is_featured),
    isActive: Boolean(r.is_active),
  };
}

function mapRestaurant(r: Record<string, unknown>) {
  return {
    id: String(r.id),
    name: String(r.name ?? ''),
    cuisine: String(r.cuisine ?? ''),
    priceTier: String(r.price_tier ?? '$$'),
    neighborhood: String(r.neighborhood ?? ''),
    address: String(r.address ?? ''),
    hours: String(r.hours ?? ''),
    phone: String(r.phone ?? ''),
    googleMapsUrl: String(r.google_maps_url ?? ''),
    pinX: Number(r.pin_x ?? 50),
    pinY: Number(r.pin_y ?? 50),
    tipFr: String(r.tip_fr ?? ''),
    tipEn: String(r.tip_en ?? ''),
    signatureDishes: Array.isArray(r.signature_dishes) ? r.signature_dishes.map(String) : [],
    imageUrl: String(r.image_url ?? ''),
    vipOnly: Boolean(r.vip_only),
    locationUnlocked: true,
    isFeatured: Boolean(r.is_featured),
    isActive: Boolean(r.is_active),
  };
}

function mapContractSummary(c: Record<string, unknown>, includeBlobs = false) {
  const rentMad = Number(c.rent_mad ?? 0);
  const bookingSource = c.booking_source === 'airbnb' ? 'airbnb' : 'direct';
  const platformFeeMad = Number(c.platform_fee_mad ?? 0);
  const rawNet = Number(c.net_payout_mad ?? 0);
  const netPayoutMad =
    bookingSource === 'airbnb'
      ? Math.max(0, rawNet > 0 || platformFeeMad > 0 ? rawNet : rentMad - platformFeeMad)
      : rentMad;
  return {
    id: String(c.id),
    userId: c.user_id ? String(c.user_id) : null,
    userEmail: String(c.user_email ?? ''),
    userName: String(c.user_name ?? ''),
    userPhone: String(c.user_phone ?? ''),
    propertyId: String(c.property_id ?? ''),
    propertyName: String(c.property_name ?? ''),
    contractType: String(c.contract_type ?? 'villa_rental'),
    title: String(c.title ?? ''),
    startDate: String(c.start_date ?? ''),
    endDate: String(c.end_date ?? ''),
    rentMad,
    depositMad: Number(c.deposit_mad ?? 0),
    guestsCount: Math.max(1, Number(c.guests_count ?? 1)),
    childrenCount: Math.max(0, Math.min(Math.max(0, Number(c.guests_count ?? 1) - 1), Number(c.children_count ?? 0))),
    coGuests: normalizeCoGuests(c.co_guests_json, { maskId: false }),
    bookingSource,
    platformFeeRate: Number(c.platform_fee_rate ?? 0),
    platformFeeVatRate: Number(c.platform_fee_vat_rate ?? 0),
    platformFeeMad,
    netPayoutMad,
    payoutStatus:
      c.payout_status === 'paid'
        ? 'paid'
        : c.payout_status === 'pending'
          ? 'pending'
          : bookingSource === 'airbnb'
            ? 'pending'
            : 'paid',
    payoutPaidAt: isoOrNull(c.payout_paid_at),
    ownerSettled: Boolean(c.owner_settled),
    ownerSettledAt: isoOrNull(c.owner_settled_at),
    termsText: String(c.terms_text ?? ''),
    houseRules: normalizeStoredHouseRules(c.house_rules),
    customHouseRules: String(c.custom_house_rules ?? ''),
    houseRulesAccepted: Boolean(c.house_rules_accepted),
    houseRulesAcceptedAt: isoOrNull(c.house_rules_accepted_at),
    houseRulesDeclinedAt: isoOrNull(c.house_rules_declined_at),
    declineReason: String(c.decline_reason ?? ''),
    privacyConsentAccepted: Boolean(c.privacy_consent_accepted),
    privacyConsentAt: isoOrNull(c.privacy_consent_at),
    shareToken: c.share_token ? String(c.share_token) : null,
    tokenExpiresAt: isoOrNull(c.token_expires_at),
    viewedAt: isoOrNull(c.viewed_at),
    documentName: c.document_name ? String(c.document_name) : undefined,
    hasDocument: Boolean(c.has_document ?? c.document_data_url),
    ...(includeBlobs
      ? {
          documentDataUrl: c.document_data_url ? String(c.document_data_url) : undefined,
          guestIdDocDataUrl: c.guest_id_doc_data_url ? String(c.guest_id_doc_data_url) : undefined,
          signatureDataUrl: c.signature_data_url ? String(c.signature_data_url) : undefined,
        }
      : {}),
    status: String(c.status ?? 'sent'),
    guestIdType: c.guest_id_type ? String(c.guest_id_type) : undefined,
    guestIdNumber: c.guest_id_number ? String(c.guest_id_number) : undefined,
    guestIdDocName: c.guest_id_doc_name ? String(c.guest_id_doc_name) : undefined,
    hasGuestIdDoc: Boolean(c.has_guest_id_doc ?? c.guest_id_doc_data_url) || c.kyc_status === 'approved',
    hasSignature: Boolean(c.has_signature ?? c.signature_data_url),
    guestFirstName: c.guest_first_name ? String(c.guest_first_name) : '',
    guestLastName: c.guest_last_name ? String(c.guest_last_name) : '',
    guestDob: c.guest_dob ? String(c.guest_dob) : '',
    currentStep: Number(c.current_step ?? 1) || 1,
    kycMode: c.kyc_mode === 'upload' ? 'upload' : 'camera',
    kycIssues: parseKycIssuesJson(c.kyc_issues_json),
    kycWarnings: parseKycWarningsJson(c.kyc_warnings_json),
    kycProvider: c.kyc_provider ? String(c.kyc_provider) : '',
    kycReference: c.kyc_reference ? String(c.kyc_reference) : null,
    kycUrl: c.kyc_url ? String(c.kyc_url) : '',
    kycStatus: String(c.kyc_status ?? '') as '' | 'pending' | 'approved' | 'review' | 'declined',
    kycTransactionId: c.kyc_transaction_id ? String(c.kyc_transaction_id) : null,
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
    sentAt: c.sent_at instanceof Date ? c.sent_at.toISOString() : String(c.sent_at),
    signedAt: isoOrNull(c.signed_at),
  };
}

let legacyTokensBackfillDone = false;

export default async function handler(req: ApiRequest, res: ApiResponse) {
  try {
    const admin = await requireAdmin(req, res);
    if (!admin) return;
    if (!enforceCsrf(req, res)) return;

    await ensureSchema();
    const sql = getSql();
    const url = new URL(req.url || '/', getRequestOrigin(req));

    if (req.method === 'GET') {
      // Optional full contract fetch (includes PDF, guest ID doc & signature for inspection/printing)
      const contractId = url.searchParams.get('contractId')?.trim();
      if (contractId) {
        if (!UUID_REGEX.test(contractId)) {
          return sendJson(res, 400, { error: 'invalid_id' });
        }
        const rows = await sql`SELECT * FROM client_contracts WHERE id = ${contractId} LIMIT 1`;
        if (!rows[0]) return sendJson(res, 404, { error: 'not_found' });
        let row = rows[0];
        if (!row.share_token) {
          const freshToken = generateOpaqueToken(24);
          const updated = await sql`
            UPDATE client_contracts
            SET share_token = ${freshToken},
                token_expires_at = COALESCE(token_expires_at, NOW() + INTERVAL '30 days')
            WHERE id = ${contractId}
            RETURNING *
          `;
          if (updated[0]) row = updated[0];
        }
        const contract = mapContractSummary(row, true);
        const txIdsToFetch: string[] = [];
        if (contract.kycTransactionId) {
          txIdsToFetch.push(contract.kycTransactionId);
        }
        const coGuestsList = Array.isArray(contract.coGuests) ? contract.coGuests : [];
        for (const g of coGuestsList) {
          if (!g.isMinor && g.idType !== 'minor' && g.transactionId) {
            txIdsToFetch.push(g.transactionId);
          }
        }
        if (txIdsToFetch.length > 0 && isIdAnalyzerConfigured()) {
          const liveDocNumbers = await fetchTransactionDocNumberMap(txIdsToFetch).catch(
            () => new Map<string, string>()
          );
          if (contract.kycTransactionId) {
            const livePrimary = liveDocNumbers.get(contract.kycTransactionId);
            if (livePrimary) {
              contract.guestIdNumber = livePrimary;
            }
          }
          if (coGuestsList.length > 0) {
            contract.coGuests = coGuestsList.map((g) => {
              if (!g.isMinor && g.idType !== 'minor' && g.transactionId) {
                const liveCoNum = liveDocNumbers.get(g.transactionId);
                if (liveCoNum) return { ...g, idNumber: liveCoNum };
              }
              return g;
            });
          }
        }
        res.setHeader('Cache-Control', 'no-store');
        return sendJson(res, 200, { contract });
      }

      await ensureMarrakechCatalog(sql);
      // Run legacy share_token backfill at most once per Lambda cold start instead of every GET
      if (!legacyTokensBackfillDone) {
        legacyTokensBackfillDone = true;
        const missingTokens = await sql`
          SELECT id FROM client_contracts WHERE share_token IS NULL LIMIT 50
        `;
        if (missingTokens.length > 0) {
          await Promise.all(
            missingTokens.map((m) =>
              sql`
                UPDATE client_contracts
                SET share_token = ${generateOpaqueToken(24)},
                    token_expires_at = COALESCE(token_expires_at, NOW() + INTERVAL '30 days')
                WHERE id = ${String(m.id)} AND share_token IS NULL
              `
            )
          );
        }
      }

      const [
        resRows,
        tktRows,
        msgRows,
        expRows,
        restRows,
        expBookRows,
        clientRows,
        contractRows,
        propRows,
      ] = await Promise.all([
        sql`SELECT * FROM client_reservations ORDER BY created_at DESC LIMIT 200`,
        sql`SELECT * FROM client_tickets ORDER BY created_at DESC LIMIT 200`,
        sql`
          SELECT m.*, u.email AS client_email, u.full_name AS client_name
          FROM client_messages m
          LEFT JOIN users u ON u.id = m.user_id
          ORDER BY m.created_at DESC
          LIMIT 300
        `,
        sql`SELECT * FROM experiences ORDER BY is_featured DESC, created_at DESC LIMIT 100`,
        sql`SELECT * FROM restaurants ORDER BY is_featured DESC, name ASC LIMIT 100`,
        sql`SELECT * FROM experience_bookings ORDER BY created_at DESC LIMIT 200`,
        sql`
          SELECT id, full_name, email, phone, country_code, avatar_url, role, created_at, last_login_at FROM users
          WHERE is_active = TRUE
          ORDER BY created_at DESC
          LIMIT 200
        `,
        sql`
          SELECT id, user_id, user_email, user_name, user_phone, property_id, property_name,
                 contract_type, title, start_date, end_date, rent_mad, deposit_mad,
                 booking_source, platform_fee_rate, platform_fee_vat_rate, platform_fee_mad, net_payout_mad,
                 payout_status, payout_paid_at, owner_settled, owner_settled_at,
                 terms_text, house_rules, custom_house_rules,
                 house_rules_accepted, house_rules_accepted_at, house_rules_declined_at,
                 decline_reason, privacy_consent_accepted, privacy_consent_at,
                 share_token, token_expires_at, viewed_at,
                 document_name, status, guest_id_type, guest_id_number,
                 guest_id_doc_name, sent_at, signed_at,
                 kyc_provider, kyc_reference, kyc_url, kyc_status, kyc_transaction_id,
                 kyc_verified_name, kyc_doc_type, kyc_doc_number_masked, kyc_dob,
                 kyc_expiry, kyc_nationality, kyc_face_match, kyc_liveness, kyc_verified_at,
                 guest_first_name, guest_last_name, guest_dob,
                 guests_count, children_count, co_guests_json,
                 current_step, kyc_mode, kyc_issues_json, kyc_warnings_json,
                 (document_data_url IS NOT NULL) AS has_document,
                 (guest_id_doc_data_url IS NOT NULL) AS has_guest_id_doc,
                 (signature_data_url IS NOT NULL) AS has_signature
          FROM client_contracts
          ORDER BY
            CASE WHEN status = 'signed' THEN 0 ELSE 1 END ASC,
            CASE WHEN status = 'signed' THEN COALESCE(signed_at, sent_at) ELSE sent_at END DESC,
            sent_at DESC
          LIMIT 100
        `,
        sql`
          SELECT id, name, type, city, neighborhood, status, base_rent_mad, deposit_mad, nightly_rate_mad, is_public, airbnb_url
          FROM properties
          ORDER BY created_at DESC
          LIMIT 100
        `,
      ]);

      return sendJson(res, 200, {
        reservations: resRows.map((r) => ({
          id: String(r.id),
          userId: String(r.user_id),
          userEmail: String(r.user_email ?? ''),
          userName: String(r.user_name ?? ''),
          propertyId: String(r.property_id),
          propertyName: String(r.property_name),
          reservationType: String(r.reservation_type ?? 'viewing'),
          checkIn: String(r.check_in ?? ''),
          checkOut: String(r.check_out ?? ''),
          guests: Number(r.guests ?? 1),
          amountMad: Number(r.amount_mad ?? 0),
          status: String(r.status ?? 'pending'),
          notes: String(r.notes ?? ''),
          createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
        })),
        tickets: tktRows.map((r) => ({
          id: String(r.id),
          userId: String(r.user_id),
          userEmail: String(r.user_email ?? ''),
          propertyName: String(r.property_name ?? ''),
          category: String(r.category ?? 'general'),
          title: String(r.title),
          description: String(r.description ?? ''),
          priority: String(r.priority ?? 'medium'),
          allowEntry: Boolean(r.allow_entry),
          status: String(r.status ?? 'submitted'),
          rating: r.rating !== null && r.rating !== undefined ? Number(r.rating) : null,
          adminNote: String(r.admin_note ?? ''),
          createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
        })),
        messages: msgRows.map((r) => ({
          id: String(r.id),
          userId: String(r.user_id),
          clientEmail: String(r.client_email ?? ''),
          clientName: String(r.client_name ?? ''),
          senderRole: r.sender_role === 'admin' ? 'admin' : 'client',
          senderName: String(r.sender_name ?? ''),
          topic: String(r.topic ?? 'general'),
          body: String(r.body),
          createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
        })),
        experiences: expRows.map(mapExperience),
        restaurants: restRows.map(mapRestaurant),
        experienceBookings: expBookRows.map((b) => ({
          id: String(b.id),
          userId: String(b.user_id),
          userEmail: String(b.user_email ?? ''),
          userName: String(b.user_name ?? ''),
          experienceId: String(b.experience_id),
          experienceTitle: String(b.experience_title ?? ''),
          bookingDate: String(b.booking_date ?? ''),
          timeSlot: String(b.time_slot ?? ''),
          guests: Number(b.guests ?? 1),
          unitPriceMad: Number(b.unit_price_mad ?? 0),
          totalMad: Number(b.total_mad ?? 0),
          status: String(b.status ?? 'pending'),
          notes: String(b.notes ?? ''),
          createdAt: b.created_at instanceof Date ? b.created_at.toISOString() : String(b.created_at),
        })),
        clients: clientRows.map((u) => ({
          id: String(u.id),
          fullName: String(u.full_name ?? ''),
          email: String(u.email ?? ''),
          phone: `${String(u.country_code ?? '+212')} ${String(u.phone ?? '')}`.trim(),
          avatarUrl: u.avatar_url ? String(u.avatar_url) : '',
          role: String(u.role ?? 'user'),
          createdAt: u.created_at instanceof Date ? u.created_at.toISOString() : String(u.created_at ?? ''),
          lastLoginAt: u.last_login_at ? (u.last_login_at instanceof Date ? u.last_login_at.toISOString() : String(u.last_login_at)) : null,
        })),
        contracts: contractRows.map((c) => mapContractSummary(c, false)),
        propertiesList: propRows.map((p) => ({
          id: String(p.id),
          name: String(p.name),
          type: String(p.type ?? 'apartment'),
          city: String(p.city),
          neighborhood: String(p.neighborhood ?? ''),
          status: String(p.status),
          baseRentMad: Number(p.base_rent_mad ?? 0),
          depositMad: Number(p.deposit_mad ?? 0),
          nightlyRateMad: Number(p.nightly_rate_mad ?? 0),
          isPublic: Boolean(p.is_public),
          airbnbUrl: String(p.airbnb_url ?? ''),
        })),
      });
    }

    if (req.method === 'PATCH') {
      const body = await readJsonBody<Record<string, unknown>>(req, 64 * 1024);
      const kind = String(body.kind ?? '');
      const id = String(body.id ?? '').trim();

      if (!UUID_REGEX.test(id)) {
        return sendJson(res, 400, { error: 'invalid_id' });
      }

      if (kind === 'reservation') {
        const status = String(body.status ?? '');
        if (!RESERVATION_STATUSES.includes(status)) return sendJson(res, 400, { error: 'invalid_status' });
        const updated = await sql`
          UPDATE client_reservations SET status = ${status} WHERE id = ${id} RETURNING *
        `;
        if (!updated[0]) return sendJson(res, 404, { error: 'not_found' });
        await logAudit({ id: admin.id, email: admin.email }, 'admin.reservation_status', 'reservation', id, `Set reservation status to ${status}`);
        return sendJson(res, 200, { ok: true, id, status });
      }

      if (kind === 'experience_booking') {
        const status = String(body.status ?? '');
        if (!RESERVATION_STATUSES.includes(status)) return sendJson(res, 400, { error: 'invalid_status' });
        const updated = await sql`
          UPDATE experience_bookings SET status = ${status} WHERE id = ${id} RETURNING *
        `;
        if (!updated[0]) return sendJson(res, 404, { error: 'not_found' });
        await logAudit({ id: admin.id, email: admin.email }, 'admin.experience_booking_status', 'experience_booking', id, `Set experience booking status to ${status}`);
        return sendJson(res, 200, { ok: true, id, status });
      }

      if (kind === 'contract.status') {
        const rawStatus = String(body.status ?? '');
        if (rawStatus !== 'sent' && rawStatus !== 'cancelled' && rawStatus !== 'signed') {
          return sendJson(res, 400, { error: 'invalid_status' });
        }
        if (rawStatus === 'signed') {
          const curRows = await sql`
            SELECT * FROM client_contracts WHERE id = ${id} LIMIT 1
          `;
          const cur = curRows[0];
          if (!cur) return sendJson(res, 404, { error: 'not_found' });
          if (String(cur.status) === 'signed') {
            return sendJson(res, 200, {
              ok: true,
              id,
              status: 'signed',
              contract: mapContractSummary(cur, false),
            });
          }
          const propId = String(cur.property_id ?? '');
          const sDate = String(cur.start_date ?? '');
          const eDate = String(cur.end_date ?? '');
          if (propId && sDate && eDate && eDate > sDate) {
            const conflicts = await findOverlappingContracts(sql, propId, sDate, eDate, id);
            if (conflicts.length > 0) {
              return sendJson(res, 409, {
                error: 'date_conflict',
                message: formatConflictMessage(conflicts[0]),
                conflicts,
              });
            }
          }
          const hasExplicitPayout = body.payoutStatus === 'paid' || body.payoutStatus === 'pending';
          const nextPayoutStatus = hasExplicitPayout
            ? String(body.payoutStatus)
            : String(cur.payout_status || (cur.booking_source === 'airbnb' ? 'pending' : 'paid'));
          const nextPaidAt =
            nextPayoutStatus === 'paid'
              ? cur.payout_paid_at ?? new Date().toISOString()
              : null;
          const updated = await sql`
            UPDATE client_contracts
            SET status = 'signed',
                signed_at = COALESCE(signed_at, NOW()),
                payout_status = ${nextPayoutStatus},
                payout_paid_at = ${nextPaidAt},
                house_rules_declined_at = NULL,
                decline_reason = '',
                updated_at = NOW()
            WHERE id = ${id}
            RETURNING *
          `;
          if (!updated[0]) return sendJson(res, 404, { error: 'not_found' });
          const contractOwnerId = String(updated[0].owner_id || admin.id);
          const walletSync =
            hasExplicitPayout || nextPayoutStatus === 'paid'
              ? await syncReservationPayoutToWallet(sql, {
                  ownerId: contractOwnerId,
                  contract: updated[0],
                })
              : null;
          await logAudit(
            { id: admin.id, email: admin.email },
            'admin.contract_mark_signed',
            'client_contract',
            id,
            `Manually marked contract as signed (payout=${nextPayoutStatus}${walletSync?.synced ? ` -> ${walletSync.accountName}` : walletSync?.removed ? ' removed from wallet' : ''})`
          );
          return sendJson(res, 200, {
            ok: true,
            id,
            status: 'signed',
            contract: mapContractSummary(updated[0], false),
            walletSync,
          });
        }
        if (rawStatus === 'sent') {
          const curRows = await sql`
            SELECT id, property_id, start_date, end_date, status
            FROM client_contracts WHERE id = ${id} LIMIT 1
          `;
          const cur = curRows[0];
          if (!cur || String(cur.status) === 'signed') {
            return sendJson(res, 404, { error: 'not_found_or_signed' });
          }
          const conflicts = await findOverlappingContracts(
            sql,
            String(cur.property_id ?? ''),
            String(cur.start_date ?? ''),
            String(cur.end_date ?? ''),
            id
          );
          if (conflicts.length > 0) {
            return sendJson(res, 409, {
              error: 'date_conflict',
              message: formatConflictMessage(conflicts[0]),
              conflicts,
            });
          }
        }
        const updated =
          rawStatus === 'sent'
            ? await sql`
                UPDATE client_contracts
                SET status = 'sent',
                    house_rules_declined_at = NULL,
                    decline_reason = '',
                    token_expires_at = NOW() + INTERVAL '30 days',
                    share_token = COALESCE(share_token, ${generateOpaqueToken(24)}),
                    updated_at = NOW()
                WHERE id = ${id} AND status <> 'signed'
                RETURNING id, status, share_token
              `
            : await sql`
                UPDATE client_contracts SET status = 'cancelled', updated_at = NOW()
                WHERE id = ${id} AND status <> 'signed'
                RETURNING id, status, share_token
              `;
        if (!updated[0]) return sendJson(res, 404, { error: 'not_found_or_signed' });
        await logAudit({ id: admin.id, email: admin.email }, 'admin.contract_status', 'client_contract', id, `Set contract status to ${rawStatus}`);
        return sendJson(res, 200, { ok: true, id, status: rawStatus, shareToken: updated[0].share_token ? String(updated[0].share_token) : null });
      }

      if (kind === 'contract.financials') {
        const curRows = await sql`
          SELECT id, rent_mad FROM client_contracts WHERE id = ${id} LIMIT 1
        `;
        const cur = curRows[0];
        if (!cur) return sendJson(res, 404, { error: 'not_found' });
        const rentMad = body.rentMad !== undefined ? safeInt(body.rentMad, Number(cur.rent_mad ?? 0), 0, 50_000_000) : Number(cur.rent_mad ?? 0);
        const earnings = computeServerContractEarnings({
          rentMad,
          bookingSource: body.bookingSource,
          platformFeeRate: body.platformFeeRate,
          platformFeeVatRate: body.platformFeeVatRate,
          platformFeeMadOverride: body.platformFeeMad,
        });
        const updated = await sql`
          UPDATE client_contracts
          SET rent_mad = ${rentMad},
              booking_source = ${earnings.bookingSource},
              platform_fee_rate = ${earnings.platformFeeRate},
              platform_fee_vat_rate = ${earnings.platformFeeVatRate},
              platform_fee_mad = ${earnings.platformFeeMad},
              net_payout_mad = ${earnings.netPayoutMad},
              updated_at = NOW()
          WHERE id = ${id}
          RETURNING *
        `;
        await logAudit(
          { id: admin.id, email: admin.email },
          'admin.contract_financials',
          'client_contract',
          id,
          `Updated contract financials source=${earnings.bookingSource} gross=${rentMad} fee=${earnings.platformFeeMad} net=${earnings.netPayoutMad}`
        );
        const contractOwnerId = String(updated[0].owner_id || admin.id);
        const walletSync =
          String(updated[0].payout_status ?? '') === 'paid'
            ? await syncReservationPayoutToWallet(sql, {
                ownerId: contractOwnerId,
                contract: updated[0],
              })
            : null;
        if (Boolean(updated[0].owner_settled) && String(updated[0].payout_status ?? '') === 'paid') {
          const propRows = await sql`
            SELECT name, is_managed_for_other, owner_label, owner_commission_pct
            FROM properties WHERE id = ${String(updated[0].property_id ?? '')} LIMIT 1
          `;
          const prop = propRows[0];
          const netMad =
            String(updated[0].booking_source) === 'airbnb'
              ? Math.max(
                  0,
                  Number(updated[0].net_payout_mad ?? 0) > 0 || Number(updated[0].platform_fee_mad ?? 0) > 0
                    ? Number(updated[0].net_payout_mad ?? 0)
                    : Number(updated[0].rent_mad ?? 0) - Number(updated[0].platform_fee_mad ?? 0)
                )
              : Number(updated[0].rent_mad ?? 0);
          const { ownerShareMad } = computeOwnerShareMad(netMad, prop?.owner_commission_pct);
          if (prop?.is_managed_for_other && ownerShareMad > 0) {
            await syncOwnerSettlementToWallet(sql, {
              ownerId: contractOwnerId,
              sourceType: 'owner_settlement_contract',
              sourceId: id,
              settled: true,
              amountMad: ownerShareMad,
              ownerLabel: String(prop.owner_label || 'Propriétaire'),
              guestName: String(updated[0].user_name || ''),
              propertyName: String(prop.name || updated[0].property_name || ''),
              settledAt: updated[0].owner_settled_at,
            });
          } else {
            await sql`UPDATE client_contracts SET owner_settled = FALSE, owner_settled_at = NULL WHERE id = ${id}`;
            await removeOwnerSettlementFromWallet(sql, contractOwnerId, 'owner_settlement_contract', id);
          }
        }
        return sendJson(res, 200, { ok: true, contract: mapContractSummary(updated[0], true), walletSync });
      }

      if (kind === 'contract.payout') {
        const nextStatus = body.status === 'paid' ? 'paid' : 'pending';
        const updated =
          nextStatus === 'pending'
            ? await sql`
                UPDATE client_contracts
                SET payout_status = 'pending',
                    payout_paid_at = NULL,
                    owner_settled = FALSE,
                    owner_settled_at = NULL,
                    updated_at = NOW()
                WHERE id = ${id}
                RETURNING *
              `
            : await sql`
                UPDATE client_contracts
                SET payout_status = 'paid',
                    payout_paid_at = ${new Date().toISOString()},
                    updated_at = NOW()
                WHERE id = ${id}
                RETURNING *
              `;
        if (!updated[0]) return sendJson(res, 404, { error: 'not_found' });
        const contractOwnerId = String(updated[0].owner_id || admin.id);
        const walletSync = await syncReservationPayoutToWallet(sql, {
          ownerId: contractOwnerId,
          contract: updated[0],
        });
        if (nextStatus === 'pending') {
          await removeOwnerSettlementFromWallet(sql, contractOwnerId, 'owner_settlement_contract', id);
          const linkedTransfers = await sql`
            DELETE FROM owner_transfers
            WHERE owner_id = ${contractOwnerId} AND contract_id = ${id}
            RETURNING id
          `;
          for (const tr of linkedTransfers) {
            await removeOwnerTransferFromWallet(sql, contractOwnerId, String(tr.id));
          }
        }
        await logAudit(
          { id: admin.id, email: admin.email },
          'admin.contract_payout',
          'client_contract',
          id,
          `Set contract payout status to ${nextStatus}${walletSync.synced ? ` -> ${walletSync.accountName}` : walletSync.removed ? ' (removed from wallet)' : ''}`
        );
        return sendJson(res, 200, { ok: true, contract: mapContractSummary(updated[0], true), walletSync });
      }

      if (kind === 'contract.owner_settle') {
        const settled = Boolean(body.settled);
        const accountId = typeof body.accountId === 'string' && body.accountId.trim() ? body.accountId.trim() : undefined;
        const curRows = await sql`SELECT * FROM client_contracts WHERE id = ${id} LIMIT 1`;
        const cur = curRows[0];
        if (!cur) return sendJson(res, 404, { error: 'not_found' });
        const isPaid =
          cur.payout_status === 'paid' || (cur.payout_status !== 'pending' && String(cur.booking_source) !== 'airbnb');
        if (settled && !isPaid) {
          return sendJson(res, 409, {
            error: 'payout_not_received',
            message: 'Marquez d’abord le versement Airbnb comme reçu avant de confirmer le reversement.',
          });
        }
        const propRows = await sql`
          SELECT name, is_managed_for_other, owner_label, owner_commission_pct
          FROM properties WHERE id = ${String(cur.property_id ?? '')} LIMIT 1
        `;
        const prop = propRows[0];
        const rentMad = Number(cur.rent_mad ?? 0);
        const feeMad = Number(cur.platform_fee_mad ?? 0);
        const rawNet = Number(cur.net_payout_mad ?? 0);
        const netMad =
          String(cur.booking_source) === 'airbnb'
            ? Math.max(0, rawNet > 0 || feeMad > 0 ? rawNet : rentMad - feeMad)
            : rentMad;
        const { ownerShareMad } = computeOwnerShareMad(netMad, prop?.owner_commission_pct);
        const ownerLabel = String(prop?.owner_label || 'Propriétaire');
        if (settled && (!prop?.is_managed_for_other || ownerShareMad <= 0)) {
          return sendJson(res, 400, {
            error: 'not_managed_property',
            message: 'Ce logement n’est pas configuré avec une part à reverser.',
          });
        }
        const settledAt = settled ? new Date().toISOString() : null;
        const updated = await sql`
          UPDATE client_contracts
          SET owner_settled = ${settled},
              owner_settled_at = ${settledAt},
              updated_at = NOW()
          WHERE id = ${id}
          RETURNING *
        `;
        const contractOwnerId = String(updated[0].owner_id || admin.id);
        const walletSync = await syncOwnerSettlementToWallet(sql, {
          ownerId: contractOwnerId,
          sourceType: 'owner_settlement_contract',
          sourceId: id,
          settled,
          amountMad: ownerShareMad,
          ownerLabel,
          guestName: String(updated[0].user_name || ''),
          propertyName: String(prop?.name || updated[0].property_name || ''),
          accountId,
          settledAt,
        });
        await logAudit(
          { id: admin.id, email: admin.email },
          'admin.contract_owner_settle',
          'client_contract',
          id,
          `${settled ? 'Settled' : 'Unsettled'} owner share ${ownerShareMad} MAD for "${ownerLabel}"${walletSync.synced ? ` <- ${walletSync.accountName}` : walletSync.removed ? ' (removed from wallet)' : ''}`
        );
        return sendJson(res, 200, { ok: true, contract: mapContractSummary(updated[0], false), walletSync });
      }

      if (kind === 'contract.update') {
        const curRows = await sql`
          SELECT * FROM client_contracts WHERE id = ${id} LIMIT 1
        `;
        const cur = curRows[0];
        if (!cur) return sendJson(res, 404, { error: 'not_found' });
        if (String(cur.status) === 'signed') {
          return sendJson(res, 409, {
            error: 'already_signed',
            message: 'Signed contracts cannot be modified.',
          });
        }

        const guestNameInput = sanitizeText(body.guestName, 160);
        const guestEmailInput = sanitizeText(body.guestEmail, 254).toLowerCase();
        const guestPhoneInput = sanitizeText(body.guestPhone, 40);
        const propertyId = sanitizeText(body.propertyId, 120);
        const propertyName = sanitizeText(body.propertyName, 160);
        const title = sanitizeText(body.title, 180);
        const contractTypeRaw = String(body.contractType ?? cur.contract_type ?? 'villa_rental');
        const contractType = CONTRACT_TYPES.includes(contractTypeRaw) ? contractTypeRaw : 'villa_rental';
        const startDate = sanitizeText(body.startDate, 20);
        const endDate = sanitizeText(body.endDate, 20);
        const rentMad = safeInt(body.rentMad, Number(cur.rent_mad ?? 0), 0, 50_000_000);
        const depositMad = safeInt(body.depositMad, 0, 0, 100_000_000);
        const hasAdultsChildren = body.adultsCount !== undefined || body.childrenCount !== undefined;
        const prevChildren = safeInt(cur.children_count, 0, 0, 29);
        const adultsCount = hasAdultsChildren
          ? safeInt(body.adultsCount, 1, 1, 30)
          : Math.max(1, safeInt(body.guestsCount, Number(cur.guests_count ?? 1), 1, 30) - prevChildren);
        const childrenCount = hasAdultsChildren
          ? safeInt(body.childrenCount, 0, 0, Math.max(0, 30 - adultsCount))
          : Math.min(prevChildren, Math.max(0, 30 - adultsCount));
        const guestsCount = Math.min(30, adultsCount + childrenCount);
        const earnings = computeServerContractEarnings({
          rentMad,
          bookingSource: body.bookingSource ?? cur.booking_source,
          platformFeeRate: body.platformFeeRate,
          platformFeeVatRate: body.platformFeeVatRate,
          platformFeeMadOverride: body.platformFeeMad,
        });
        const termsText = sanitizeText(body.termsText, 8000);
        const customHouseRules = sanitizeText(body.customHouseRules, 2000);
        const houseRules = resolveHouseRulesByIds(body.houseRuleIds);
        const expiryDays = safeInt(body.expiryDays, 30, 1, 90);
        const rawDocUrl = typeof body.documentDataUrl === 'string' ? body.documentDataUrl.trim() : '';
        const rawDocName = sanitizeText(body.documentName, 180) || null;
        const removeDocument = body.removeDocument === true;

        if (title.length < 3) {
          return sendJson(res, 400, {
            error: 'invalid_contract',
            message: 'Please provide a contract title.',
          });
        }
        if (guestNameInput.length < 2) {
          return sendJson(res, 400, {
            error: 'invalid_guest',
            message: 'Enter the guest full name.',
          });
        }
        if (!guestPhoneInput && !guestEmailInput) {
          return sendJson(res, 400, {
            error: 'missing_contact',
            message: 'Provide a WhatsApp phone number or email address for the guest.',
          });
        }
        if (propertyId && startDate && endDate) {
          if (!isValidIsoDate(startDate) || !isValidIsoDate(endDate) || endDate <= startDate) {
            return sendJson(res, 400, {
              error: 'invalid_dates',
              message: 'Check-out date must be after check-in date.',
            });
          }
          const conflicts = await findOverlappingContracts(sql, propertyId, startDate, endDate, id);
          if (conflicts.length > 0) {
            return sendJson(res, 409, {
              error: 'date_conflict',
              message: formatConflictMessage(conflicts[0]),
              conflicts,
            });
          }
        }
        if (rawDocUrl && !isValidDocumentDataUrl(rawDocUrl, 4 * 1024 * 1024, false)) {
          return sendJson(res, 400, {
            error: 'invalid_document',
            message: 'Attached contract must be PNG, JPG, WEBP, or PDF up to 4 MB.',
          });
        }

        const nextDocUrl = removeDocument
          ? null
          : rawDocUrl
            ? rawDocUrl
            : cur.document_data_url
              ? String(cur.document_data_url)
              : null;
        const nextDocName = removeDocument
          ? null
          : rawDocUrl
            ? rawDocName
            : cur.document_name
              ? String(cur.document_name)
              : null;

        const updated = await sql`
          UPDATE client_contracts
          SET user_name = ${guestNameInput},
              user_email = ${guestEmailInput},
              user_phone = ${guestPhoneInput},
              property_id = ${propertyId},
              property_name = ${propertyName},
              contract_type = ${contractType},
              title = ${title},
              start_date = ${startDate},
              end_date = ${endDate},
              rent_mad = ${rentMad},
              deposit_mad = ${depositMad},
              guests_count = ${guestsCount},
              children_count = ${childrenCount},
              booking_source = ${earnings.bookingSource},
              platform_fee_rate = ${earnings.platformFeeRate},
              platform_fee_vat_rate = ${earnings.platformFeeVatRate},
              platform_fee_mad = ${earnings.platformFeeMad},
              net_payout_mad = ${earnings.netPayoutMad},
              terms_text = ${termsText},
              house_rules = ${JSON.stringify(houseRules)}::jsonb,
              custom_house_rules = ${customHouseRules},
              token_expires_at = NOW() + make_interval(days => ${expiryDays}),
              document_data_url = ${nextDocUrl},
              document_name = ${nextDocName},
              updated_at = NOW()
          WHERE id = ${id} AND status <> 'signed'
          RETURNING *
        `;
        if (!updated[0]) {
          return sendJson(res, 409, {
            error: 'already_signed',
            message: 'Signed contracts cannot be modified.',
          });
        }
        await logAudit(
          { id: admin.id, email: admin.email },
          'admin.contract_updated',
          'client_contract',
          id,
          `Updated unsigned contract title="${title}" dates=${startDate}->${endDate} source=${earnings.bookingSource} gross=${rentMad} net=${earnings.netPayoutMad}`
        );
        return sendJson(res, 200, { ok: true, contract: mapContractSummary(updated[0], true) });
      }

      if (kind === 'ticket') {
        const status = String(body.status ?? '');
        const adminNote = sanitizeText(body.adminNote, 1000);
        if (!TICKET_STATUSES.includes(status)) return sendJson(res, 400, { error: 'invalid_status' });
        const updated = await sql`
          UPDATE client_tickets
          SET status = ${status}, admin_note = ${adminNote}
          WHERE id = ${id}
          RETURNING *
        `;
        if (!updated[0]) return sendJson(res, 404, { error: 'not_found' });
        await logAudit({ id: admin.id, email: admin.email }, 'admin.ticket_status', 'ticket', id, `Updated client ticket to ${status}`);
        return sendJson(res, 200, { ok: true, id, status, adminNote });
      }

      return sendJson(res, 400, { error: 'invalid_kind' });
    }

    if (req.method === 'POST') {
      const body = await readJsonBody<Record<string, unknown>>(req, 6 * 1024 * 1024);
      const kind = String(body.kind ?? 'message');

      // ---- 0. Host sends a contract via guest portal, WhatsApp link, or Email link ----
      if (kind === 'contract.send') {
        const rawUserId = String(body.userId ?? '').trim();
        const hasRegisteredUser = UUID_REGEX.test(rawUserId);
        const guestNameInput = sanitizeText(body.guestName, 160);
        const guestEmailInput = sanitizeText(body.guestEmail, 254).toLowerCase();
        const guestPhoneInput = sanitizeText(body.guestPhone, 40);
        const propertyId = sanitizeText(body.propertyId, 120);
        const propertyName = sanitizeText(body.propertyName, 160);
        const title = sanitizeText(body.title, 180);
        const contractTypeRaw = String(body.contractType ?? 'villa_rental');
        const contractType = CONTRACT_TYPES.includes(contractTypeRaw) ? contractTypeRaw : 'villa_rental';
        const startDate = sanitizeText(body.startDate, 20);
        const endDate = sanitizeText(body.endDate, 20);
        const rentMad = safeInt(body.rentMad, 0, 0, 50_000_000);
        const depositMad = safeInt(body.depositMad, 0, 0, 100_000_000);
        const hasAdultsChildren = body.adultsCount !== undefined || body.childrenCount !== undefined;
        const adultsCount = hasAdultsChildren
          ? safeInt(body.adultsCount, 1, 1, 30)
          : safeInt(body.guestsCount, 1, 1, 30);
        const childrenCount = hasAdultsChildren
          ? safeInt(body.childrenCount, 0, 0, Math.max(0, 30 - adultsCount))
          : 0;
        const guestsCount = Math.min(30, adultsCount + childrenCount);
        const earnings = computeServerContractEarnings({
          rentMad,
          bookingSource: body.bookingSource,
          platformFeeRate: body.platformFeeRate,
          platformFeeVatRate: body.platformFeeVatRate,
          platformFeeMadOverride: body.platformFeeMad,
        });
        const termsText = sanitizeText(body.termsText, 8000);
        const customHouseRules = sanitizeText(body.customHouseRules, 2000);
        const houseRules = resolveHouseRulesByIds(body.houseRuleIds);
        const expiryDays = safeInt(body.expiryDays, 30, 1, 90);
        const documentName = sanitizeText(body.documentName, 180) || null;
        const documentDataUrl = typeof body.documentDataUrl === 'string' ? body.documentDataUrl.trim() : '';

        if (title.length < 3) {
          return sendJson(res, 400, {
            error: 'invalid_contract',
            message: 'Please provide a contract title.',
          });
        }
        if (!hasRegisteredUser && guestNameInput.length < 2) {
          return sendJson(res, 400, {
            error: 'invalid_guest',
            message: 'Select a registered guest or enter the guest full name.',
          });
        }
        const markAsSigned = Boolean(body.markAsSigned);
        const requestedPayoutStatus =
          body.payoutStatus === 'paid' || body.payoutStatus === 'pending'
            ? String(body.payoutStatus)
            : earnings.bookingSource === 'airbnb'
              ? 'pending'
              : 'paid';

        if (!hasRegisteredUser && !markAsSigned && !guestPhoneInput && !guestEmailInput) {
          return sendJson(res, 400, {
            error: 'missing_contact',
            message: 'Provide a WhatsApp phone number or email address for the guest.',
          });
        }
        if (propertyId && startDate && endDate) {
          if (!isValidIsoDate(startDate) || !isValidIsoDate(endDate) || endDate <= startDate) {
            return sendJson(res, 400, {
              error: 'invalid_dates',
              message: 'Check-out date must be after check-in date.',
            });
          }
          const conflicts = await findOverlappingContracts(sql, propertyId, startDate, endDate);
          if (conflicts.length > 0) {
            return sendJson(res, 409, {
              error: 'date_conflict',
              message: formatConflictMessage(conflicts[0]),
              conflicts,
            });
          }
        }
        if (documentDataUrl && !isValidDocumentDataUrl(documentDataUrl, 4 * 1024 * 1024, false)) {
          return sendJson(res, 400, {
            error: 'invalid_document',
            message: 'Attached contract must be PNG, JPG, WEBP, or PDF up to 4 MB.',
          });
        }

        let targetUserId: string | null = null;
        let finalGuestName = guestNameInput;
        let finalGuestEmail = guestEmailInput;
        let finalGuestPhone = guestPhoneInput;

        if (hasRegisteredUser) {
          const userRows = await sql`
            SELECT id, full_name, email, phone, country_code
            FROM users WHERE id = ${rawUserId} LIMIT 1
          `;
          const guest = userRows[0];
          if (!guest) return sendJson(res, 404, { error: 'client_not_found' });
          targetUserId = String(guest.id);
          finalGuestName = guestNameInput || String(guest.full_name);
          finalGuestEmail = guestEmailInput || String(guest.email);
          finalGuestPhone =
            guestPhoneInput ||
            `${String(guest.country_code ?? '+212')} ${String(guest.phone ?? '')}`.trim();
        }

        const shareToken = generateOpaqueToken(24);
        const initialStatus = markAsSigned ? 'signed' : 'sent';
        const initialSignedAt = markAsSigned ? new Date().toISOString() : null;
        const initialPaidAt = markAsSigned && requestedPayoutStatus === 'paid' ? new Date().toISOString() : null;

        const inserted = await sql`
          INSERT INTO client_contracts (
            owner_id, user_id, user_email, user_name, user_phone, property_id, property_name,
            contract_type, title, start_date, end_date, rent_mad, deposit_mad, guests_count, children_count,
            booking_source, platform_fee_rate, platform_fee_vat_rate, platform_fee_mad, net_payout_mad,
            payout_status, payout_paid_at,
            terms_text, house_rules, custom_house_rules,
            share_token, token_expires_at,
            document_data_url, document_name, status, signed_at
          )
          VALUES (
            ${admin.id}, ${targetUserId}, ${finalGuestEmail}, ${finalGuestName}, ${finalGuestPhone},
            ${propertyId}, ${propertyName}, ${contractType}, ${title},
            ${startDate}, ${endDate}, ${rentMad}, ${depositMad}, ${guestsCount}, ${childrenCount},
            ${earnings.bookingSource}, ${earnings.platformFeeRate}, ${earnings.platformFeeVatRate},
            ${earnings.platformFeeMad}, ${earnings.netPayoutMad},
            ${requestedPayoutStatus}, ${initialPaidAt},
            ${termsText}, ${JSON.stringify(houseRules)}::jsonb, ${customHouseRules},
            ${shareToken}, NOW() + make_interval(days => ${expiryDays}),
            ${documentDataUrl || null}, ${documentName}, ${initialStatus}, ${initialSignedAt}
          )
          RETURNING *
        `;

        const walletSync =
          markAsSigned && requestedPayoutStatus === 'paid'
            ? await syncReservationPayoutToWallet(sql, {
                ownerId: admin.id,
                contract: inserted[0],
              })
            : null;

        // If recipient already has a portal account and contract needs signing, notify them immediately
        if (targetUserId && !markAsSigned) {
          await sql`
            INSERT INTO client_messages (user_id, sender_role, sender_name, topic, body)
            VALUES (
              ${targetUserId}, 'admin', ${admin.fullName || 'MarrakechHost Concierge'}, 'contract',
              ${`📄 New contract ready for your review & signature: "${title}"${propertyName ? ` — ${propertyName}` : ''}. Review the ${houseRules.length} house rule(s), upload your protected CIN/Passport, and e-sign inside "My Contract".`}
            )
          `;
        }

        await logAudit(
          { id: admin.id, email: admin.email },
          markAsSigned ? 'admin.contract_archive_signed' : 'admin.contract_send',
          'client_contract',
          String(inserted[0].id),
          `${markAsSigned ? 'Added signed contract' : 'Prepared contract'} "${title}" for ${finalGuestEmail || finalGuestPhone || finalGuestName} source=${earnings.bookingSource} gross=${rentMad} fee=${earnings.platformFeeMad} net=${earnings.netPayoutMad} payout=${requestedPayoutStatus}${walletSync?.synced ? ` -> ${walletSync.accountName}` : ''} (${houseRules.length} rules)`
        );

        return sendJson(res, 201, { contract: mapContractSummary(inserted[0], false), walletSync });
      }

      if (kind === 'contract.delete') {
        const id = String(body.id ?? '').trim();
        if (!UUID_REGEX.test(id)) return sendJson(res, 400, { error: 'invalid_id' });
        const deletedRows = await sql`DELETE FROM client_contracts WHERE id = ${id} RETURNING owner_id`;
        const contractOwnerId = deletedRows[0]?.owner_id ? String(deletedRows[0].owner_id) : admin.id;
        await removePayoutFromWallet(sql, contractOwnerId, 'contract_payout', id);
        await removeOwnerSettlementFromWallet(sql, contractOwnerId, 'owner_settlement_contract', id);
        const linkedTransfers = await sql`
          DELETE FROM owner_transfers
          WHERE owner_id = ${contractOwnerId} AND contract_id = ${id}
          RETURNING id
        `;
        for (const tr of linkedTransfers) {
          await removeOwnerTransferFromWallet(sql, contractOwnerId, String(tr.id));
        }
        await logAudit({ id: admin.id, email: admin.email }, 'admin.contract_delete', 'client_contract', id, `Deleted contract ${id}`);
        return sendJson(res, 200, { ok: true, id });
      }

      if (kind === 'contract.kyc_sync') {
        const id = String(body.id ?? '').trim();
        if (!UUID_REGEX.test(id)) return sendJson(res, 400, { error: 'invalid_id' });
        const rows = await sql`SELECT * FROM client_contracts WHERE id = ${id} LIMIT 1`;
        const cur = rows[0];
        if (!cur) return sendJson(res, 404, { error: 'not_found' });
        if (!cur.kyc_reference && !cur.kyc_transaction_id) {
          return sendJson(res, 400, { error: 'no_kyc_session', message: 'No ID Analyzer session or transaction found for this contract.' });
        }
        const txOnly = !cur.kyc_reference && Boolean(cur.kyc_transaction_id);
        const resSummary = cur.kyc_reference
          ? await fetchDocupassSummary(String(cur.kyc_reference))
          : await fetchTransactionSummary(String(cur.kyc_transaction_id));
        if (!resSummary.ok) {
          return sendJson(res, resSummary.httpStatus === 503 ? 503 : 502, {
            error: resSummary.code,
            message: resSummary.message,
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
        const docupassCompleted = txOnly ? true : 'docupassCompleted' in resSummary ? Boolean(resSummary.docupassCompleted) : true;
        const intermediateCount = 'intermediateCount' in resSummary ? Number(resSummary.intermediateCount) : 0;
        const updated = await sql`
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
          WHERE id = ${id}
          RETURNING *
        `;
        await logAudit(
          { id: admin.id, email: admin.email },
          'admin.contract_kyc_sync',
          'client_contract',
          id,
          `Synced ID Analyzer KYC status=${nextStatus || 'pending'} completed=${docupassCompleted ? '1' : '0'} attempts=${intermediateCount} ref=${String(cur.kyc_reference || '')} tx=${String(cur.kyc_transaction_id || s.transactionId || '')}`
        );
        return sendJson(res, 200, {
          ok: true,
          docupassCompleted,
          intermediateCount,
          hasTransactionId: Boolean(s.transactionId || cur.kyc_transaction_id),
          contract: mapContractSummary(updated[0], true),
        });
      }

      if (kind === 'contract.kyc_manual') {
        const id = String(body.id ?? '').trim();
        const decision = body.decision === 'approved' ? 'approved' : body.decision === 'declined' ? 'declined' : '';
        if (!UUID_REGEX.test(id) || !decision) {
          return sendJson(res, 400, { error: 'invalid_request', message: 'Invalid contract ID or decision.' });
        }
        const rows = await sql`SELECT * FROM client_contracts WHERE id = ${id} LIMIT 1`;
        const cur = rows[0];
        if (!cur) return sendJson(res, 404, { error: 'not_found' });
        const prevStatus = String(cur.kyc_status || 'none');
        const note = sanitizeText(body.note, 260);
        const hasIssuesPayload = Array.isArray(body.issues);
        const declineIssues = hasIssuesPayload ? parseKycIssuesJson(body.issues) : [];
        const updated =
          decision === 'approved'
            ? await sql`
                UPDATE client_contracts
                SET kyc_status = 'approved',
                    kyc_provider = CASE WHEN kyc_provider = '' THEN 'manual_host_review' ELSE kyc_provider END,
                    kyc_issues_json = '[]'::jsonb,
                    kyc_verified_at = COALESCE(kyc_verified_at, NOW()),
                    updated_at = NOW()
                WHERE id = ${id}
                RETURNING *
              `
            : hasIssuesPayload
              ? await sql`
                  UPDATE client_contracts
                  SET kyc_status = 'declined',
                      kyc_issues_json = ${JSON.stringify(declineIssues)}::jsonb,
                      updated_at = NOW()
                  WHERE id = ${id}
                  RETURNING *
                `
              : await sql`
                  UPDATE client_contracts
                  SET kyc_status = 'declined',
                      updated_at = NOW()
                  WHERE id = ${id}
                  RETURNING *
                `;
        await logAudit(
          { id: admin.id, email: admin.email },
          'admin.contract_kyc_manual',
          'client_contract',
          id,
          `Manual host KYC review ${prevStatus} -> ${decision} (faceMatch=${cur.kyc_face_match ?? '—'} issues=${declineIssues.length})${note ? `: ${note}` : ''}`
        );
        return sendJson(res, 200, { ok: true, contract: mapContractSummary(updated[0], true) });
      }

      // ---- 1. One-click share restaurant Google Maps location to guest thread ----
      if (kind === 'share_restaurant') {
        const userId = String(body.userId ?? '').trim();
        const restaurantId = sanitizeText(body.restaurantId, 120);
        const note = sanitizeText(body.note, 500);
        if (!UUID_REGEX.test(userId) || !SAFE_ID_REGEX.test(restaurantId)) {
          return sendJson(res, 400, { error: 'invalid_request' });
        }
        const restRows = await sql`SELECT * FROM restaurants WHERE id = ${restaurantId} LIMIT 1`;
        const rest = restRows[0];
        if (!rest) return sendJson(res, 404, { error: 'restaurant_not_found' });

        const lines = [
          `📍 ${String(rest.name)} (${String(rest.neighborhood)})`,
          `${String(rest.cuisine)} · ${String(rest.price_tier)} · ${String(rest.hours)}`,
          rest.address ? `Address: ${String(rest.address)}` : '',
          rest.google_maps_url ? `Google Maps: ${String(rest.google_maps_url)}` : '',
          rest.phone ? `Phone: ${String(rest.phone)}` : '',
          rest.tip_en ? `Insider tip: ${String(rest.tip_en)}` : '',
          note ? `\nNote: ${note}` : '',
        ].filter(Boolean);

        const inserted = await sql`
          INSERT INTO client_messages (user_id, sender_role, sender_name, topic, body)
          VALUES (${userId}, 'admin', ${admin.fullName || 'MarrakechHost Concierge'}, 'dining_pin', ${lines.join('\n')})
          RETURNING *
        `;
        await logAudit({ id: admin.id, email: admin.email }, 'admin.share_restaurant', 'restaurant', restaurantId, `Shared location of ${String(rest.name)} with client ${userId}`);

        return sendJson(res, 201, {
          message: {
            id: String(inserted[0].id),
            userId: String(inserted[0].user_id),
            senderRole: 'admin',
            senderName: String(inserted[0].sender_name),
            topic: String(inserted[0].topic),
            body: String(inserted[0].body),
            createdAt: inserted[0].created_at instanceof Date ? inserted[0].created_at.toISOString() : String(inserted[0].created_at),
          },
        });
      }

      // ---- 2. Marrakech Tours & Events CRUD ----
      if (kind === 'experience.create') {
        const d = (body.data ?? {}) as Record<string, unknown>;
        const id = `exp-${crypto.randomBytes(5).toString('hex')}`;
        const titleFr = sanitizeText(d.titleFr, 160);
        const titleEn = sanitizeText(d.titleEn || d.titleFr, 160);
        const category = EXP_CATEGORIES.includes(String(d.category)) ? String(d.category) : 'desert';
        const neighborhood = sanitizeText(d.neighborhood || 'Marrakech', 80);
        const meetingPoint = sanitizeText(d.meetingPoint, 160);
        const durationLabel = sanitizeText(d.durationLabel || '3h', 30);
        const priceMad = safeInt(d.priceMad, 450, 0, 100_000);
        const maxGuests = safeInt(d.maxGuests, 12, 1, 200);
        const summaryFr = sanitizeText(d.summaryFr, 1000);
        const summaryEn = sanitizeText(d.summaryEn || d.summaryFr, 1000);
        const highlightsFr = safeList(d.highlightsFr);
        const highlightsEn = safeList(d.highlightsEn);
        const availableTimes = safeList(d.availableTimes, 8, 20);
        const imageUrl = safeMediaOrAsset(d.imageUrl) || 'asset:marrakech-agafay-sunset';
        const mapUrlRaw = sanitizeText(d.mapUrl, 500);
        const mapUrl = mapUrlRaw && isValidSafeHttpsUrl(mapUrlRaw) ? mapUrlRaw : '';

        if (titleFr.length < 3) {
          return sendJson(res, 400, { error: 'invalid_title', message: 'Title is required.' });
        }

        const inserted = await sql`
          INSERT INTO experiences (
            id, owner_id, title_fr, title_en, category, neighborhood, meeting_point,
            duration_label, price_mad, rating, review_count, max_guests,
            summary_fr, summary_en, highlights_fr, highlights_en,
            available_times, image_url, map_url, is_featured, is_active
          )
          VALUES (
            ${id}, ${admin.id}, ${titleFr}, ${titleEn}, ${category}, ${neighborhood},
            ${meetingPoint}, ${durationLabel}, ${priceMad}, 5.0, 1, ${maxGuests},
            ${summaryFr}, ${summaryEn}, ${JSON.stringify(highlightsFr)}::jsonb,
            ${JSON.stringify(highlightsEn)}::jsonb,
            ${JSON.stringify(availableTimes.length ? availableTimes : ['09:30', '16:30'])}::jsonb,
            ${imageUrl}, ${mapUrl}, ${Boolean(d.isFeatured !== false)}, TRUE
          )
          RETURNING *
        `;
        await logAudit({ id: admin.id, email: admin.email }, 'admin.experience_create', 'experience', id, `Created experience: ${titleEn}`);
        return sendJson(res, 201, { experience: mapExperience(inserted[0]) });
      }

      if (kind === 'experience.update') {
        const id = sanitizeText(body.id, 120);
        if (!SAFE_ID_REGEX.test(id)) return sendJson(res, 400, { error: 'invalid_id' });
        const d = (body.data ?? {}) as Record<string, unknown>;
        const existingRows = await sql`SELECT * FROM experiences WHERE id = ${id} LIMIT 1`;
        const cur = existingRows[0];
        if (!cur) return sendJson(res, 404, { error: 'not_found' });

        const updated = await sql`
          UPDATE experiences SET
            title_fr = ${d.titleFr !== undefined ? sanitizeText(d.titleFr, 160) : String(cur.title_fr)},
            title_en = ${d.titleEn !== undefined ? sanitizeText(d.titleEn, 160) : String(cur.title_en)},
            category = ${d.category !== undefined && EXP_CATEGORIES.includes(String(d.category)) ? String(d.category) : String(cur.category)},
            neighborhood = ${d.neighborhood !== undefined ? sanitizeText(d.neighborhood, 80) : String(cur.neighborhood)},
            duration_label = ${d.durationLabel !== undefined ? sanitizeText(d.durationLabel, 30) : String(cur.duration_label)},
            price_mad = ${d.priceMad !== undefined ? safeInt(d.priceMad, 0, 0, 100_000) : Number(cur.price_mad)},
            max_guests = ${d.maxGuests !== undefined ? safeInt(d.maxGuests, 12, 1, 200) : Number(cur.max_guests)},
            summary_fr = ${d.summaryFr !== undefined ? sanitizeText(d.summaryFr, 1000) : String(cur.summary_fr)},
            summary_en = ${d.summaryEn !== undefined ? sanitizeText(d.summaryEn, 1000) : String(cur.summary_en)},
            image_url = ${d.imageUrl !== undefined ? (safeMediaOrAsset(d.imageUrl) || String(cur.image_url)) : String(cur.image_url)},
            is_featured = ${d.isFeatured !== undefined ? Boolean(d.isFeatured) : Boolean(cur.is_featured)},
            is_active = ${d.isActive !== undefined ? Boolean(d.isActive) : Boolean(cur.is_active)},
            updated_at = NOW()
          WHERE id = ${id}
          RETURNING *
        `;
        return sendJson(res, 200, { experience: mapExperience(updated[0]) });
      }

      if (kind === 'experience.delete') {
        const id = sanitizeText(body.id, 120);
        if (!SAFE_ID_REGEX.test(id)) return sendJson(res, 400, { error: 'invalid_id' });
        await sql`DELETE FROM experiences WHERE id = ${id}`;
        await logAudit({ id: admin.id, email: admin.email }, 'admin.experience_delete', 'experience', id, `Deleted experience ${id}`);
        return sendJson(res, 200, { ok: true, id });
      }

      // ---- 3. Marrakech Restaurants CRUD ----
      if (kind === 'restaurant.create') {
        const d = (body.data ?? {}) as Record<string, unknown>;
        const id = `rest-${crypto.randomBytes(5).toString('hex')}`;
        const name = sanitizeText(d.name, 140);
        const cuisine = sanitizeText(d.cuisine || 'Moroccan', 80);
        const priceTier = PRICE_TIERS.includes(String(d.priceTier)) ? String(d.priceTier) : '$$';
        const neighborhood = sanitizeText(d.neighborhood || 'Médina', 80);
        const address = sanitizeText(d.address, 220);
        const hours = sanitizeText(d.hours || '12:00 – 23:00', 60);
        const phone = sanitizeText(d.phone, 40);
        const mapsRaw = sanitizeText(d.googleMapsUrl, 500);
        const googleMapsUrl =
          mapsRaw && isValidSafeHttpsUrl(mapsRaw)
            ? mapsRaw
            : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name} Marrakech`)}`;
        const pinX = safeNumber(d.pinX, 50, 8, 92);
        const pinY = safeNumber(d.pinY, 50, 12, 88);
        const tipFr = sanitizeText(d.tipFr, 400);
        const tipEn = sanitizeText(d.tipEn || d.tipFr, 400);
        const signatureDishes = safeList(d.signatureDishes, 6, 80);
        const imageUrl = safeMediaOrAsset(d.imageUrl) || 'asset:marrakech-rooftop-dining';

        if (name.length < 2) {
          return sendJson(res, 400, { error: 'invalid_name', message: 'Restaurant name is required.' });
        }

        const inserted = await sql`
          INSERT INTO restaurants (
            id, owner_id, name, cuisine, price_tier, neighborhood, address, hours, phone,
            google_maps_url, pin_x, pin_y, tip_fr, tip_en, signature_dishes, image_url,
            vip_only, is_featured, is_active
          )
          VALUES (
            ${id}, ${admin.id}, ${name}, ${cuisine}, ${priceTier}, ${neighborhood},
            ${address}, ${hours}, ${phone}, ${googleMapsUrl}, ${pinX}, ${pinY},
            ${tipFr}, ${tipEn}, ${JSON.stringify(signatureDishes)}::jsonb, ${imageUrl},
            ${Boolean(d.vipOnly)}, ${Boolean(d.isFeatured !== false)}, TRUE
          )
          RETURNING *
        `;
        await logAudit({ id: admin.id, email: admin.email }, 'admin.restaurant_create', 'restaurant', id, `Added restaurant: ${name}`);
        return sendJson(res, 201, { restaurant: mapRestaurant(inserted[0]) });
      }

      if (kind === 'restaurant.update') {
        const id = sanitizeText(body.id, 120);
        if (!SAFE_ID_REGEX.test(id)) return sendJson(res, 400, { error: 'invalid_id' });
        const d = (body.data ?? {}) as Record<string, unknown>;
        const existingRows = await sql`SELECT * FROM restaurants WHERE id = ${id} LIMIT 1`;
        const cur = existingRows[0];
        if (!cur) return sendJson(res, 404, { error: 'not_found' });

        const nextMaps =
          d.googleMapsUrl !== undefined
            ? isValidSafeHttpsUrl(sanitizeText(d.googleMapsUrl, 500))
              ? sanitizeText(d.googleMapsUrl, 500)
              : String(cur.google_maps_url)
            : String(cur.google_maps_url);

        const updated = await sql`
          UPDATE restaurants SET
            name = ${d.name !== undefined ? sanitizeText(d.name, 140) : String(cur.name)},
            cuisine = ${d.cuisine !== undefined ? sanitizeText(d.cuisine, 80) : String(cur.cuisine)},
            price_tier = ${d.priceTier !== undefined && PRICE_TIERS.includes(String(d.priceTier)) ? String(d.priceTier) : String(cur.price_tier)},
            neighborhood = ${d.neighborhood !== undefined ? sanitizeText(d.neighborhood, 80) : String(cur.neighborhood)},
            address = ${d.address !== undefined ? sanitizeText(d.address, 220) : String(cur.address)},
            hours = ${d.hours !== undefined ? sanitizeText(d.hours, 60) : String(cur.hours)},
            phone = ${d.phone !== undefined ? sanitizeText(d.phone, 40) : String(cur.phone)},
            google_maps_url = ${nextMaps},
            vip_only = ${d.vipOnly !== undefined ? Boolean(d.vipOnly) : Boolean(cur.vip_only)},
            is_featured = ${d.isFeatured !== undefined ? Boolean(d.isFeatured) : Boolean(cur.is_featured)},
            is_active = ${d.isActive !== undefined ? Boolean(d.isActive) : Boolean(cur.is_active)},
            updated_at = NOW()
          WHERE id = ${id}
          RETURNING *
        `;
        return sendJson(res, 200, { restaurant: mapRestaurant(updated[0]) });
      }

      if (kind === 'restaurant.delete') {
        const id = sanitizeText(body.id, 120);
        if (!SAFE_ID_REGEX.test(id)) return sendJson(res, 400, { error: 'invalid_id' });
        await sql`DELETE FROM restaurants WHERE id = ${id}`;
        await logAudit({ id: admin.id, email: admin.email }, 'admin.restaurant_delete', 'restaurant', id, `Deleted restaurant ${id}`);
        return sendJson(res, 200, { ok: true, id });
      }

      // ---- 4. Default: direct admin reply to client message ----
      const userId = String(body.userId ?? '').trim();
      const messageBody = sanitizeText(body.body, 3000);
      const topic = sanitizeText(body.topic ?? 'general', 60) || 'general';

      if (!UUID_REGEX.test(userId) || !messageBody) {
        return sendJson(res, 400, { error: 'invalid_message' });
      }

      const inserted = await sql`
        INSERT INTO client_messages (user_id, sender_role, sender_name, topic, body)
        VALUES (${userId}, 'admin', ${admin.fullName || 'MarrakechHost Concierge'}, ${topic}, ${messageBody})
        RETURNING *
      `;
      return sendJson(res, 201, {
        message: {
          id: String(inserted[0].id),
          userId: String(inserted[0].user_id),
          senderRole: 'admin',
          senderName: String(inserted[0].sender_name),
          topic: String(inserted[0].topic),
          body: String(inserted[0].body),
          createdAt: inserted[0].created_at instanceof Date ? inserted[0].created_at.toISOString() : String(inserted[0].created_at),
        },
      });
    }

    return sendJson(res, 405, { error: 'method_not_allowed' });
  } catch (err) {
    if (err instanceof PayloadTooLargeError) {
      return sendJson(res, 413, { error: 'payload_too_large' });
    }
    if (err instanceof InvalidJsonError) {
      return sendJson(res, 400, { error: 'invalid_json' });
    }
    console.error('Admin clients API error:', err);
    return sendJson(res, 500, { error: 'server_error' });
  }
}
