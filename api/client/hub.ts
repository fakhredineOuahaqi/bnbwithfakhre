import {
  type ApiRequest,
  type ApiResponse,
  enforceCsrf,
  enforceRateLimit,
  ensureSchema,
  getAuthenticatedUser,
  getRequestOrigin,
  getSql,
  InvalidJsonError,
  logAudit,
  PayloadTooLargeError,
  readJsonBody,
  sendJson,
  toSafeUser,
} from '../_db.js';
import { ensureMarrakechCatalog } from '../_seedMarrakech.js';
import {
  getClientIp,
  isValidDocumentDataUrl,
  isValidIsoDate,
  normalizeCoGuests,
  SAFE_ID_REGEX,
  safeInt,
  sanitizeText,
  UUID_REGEX,
} from '../_security.js';
import { normalizeStoredHouseRules } from '../_houseRules.js';
import {
  createDocupassSession,
  evaluateKycSummary,
  fetchDocupassSummary,
  fetchTransactionSummary,
  isIdAnalyzerConfigured,
  localizeIdAnalyzerApiError,
  parseKycIssuesJson,
  parseKycWarningsJson,
  scanDocumentWithIdAnalyzer,
} from '../_idAnalyzer.js';

function isoOrNull(val: unknown): string | null {
  if (!val) return null;
  return val instanceof Date ? val.toISOString() : String(val);
}

function mapReservation(r: Record<string, unknown>) {
  return {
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
  };
}

function mapTicket(r: Record<string, unknown>) {
  return {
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
  };
}

function mapMessage(r: Record<string, unknown>) {
  return {
    id: String(r.id),
    userId: String(r.user_id),
    senderRole: r.sender_role === 'admin' ? 'admin' : 'client',
    senderName: String(r.sender_name ?? ''),
    topic: String(r.topic ?? 'general'),
    body: String(r.body),
    createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
  };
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

function mapRestaurant(r: Record<string, unknown>, unlockVip: boolean) {
  const vipOnly = Boolean(r.vip_only);
  const unlocked = !vipOnly || unlockVip;
  return {
    id: String(r.id),
    name: String(r.name ?? ''),
    cuisine: String(r.cuisine ?? ''),
    priceTier: String(r.price_tier ?? '$$'),
    neighborhood: String(r.neighborhood ?? ''),
    address: unlocked ? String(r.address ?? '') : `${String(r.neighborhood ?? 'Marrakech')} (Unlock with reservation)`,
    hours: String(r.hours ?? ''),
    phone: unlocked ? String(r.phone ?? '') : '',
    googleMapsUrl: unlocked ? String(r.google_maps_url ?? '') : '',
    pinX: Number(r.pin_x ?? 50),
    pinY: Number(r.pin_y ?? 50),
    tipFr: String(r.tip_fr ?? ''),
    tipEn: String(r.tip_en ?? ''),
    signatureDishes: Array.isArray(r.signature_dishes) ? r.signature_dishes.map(String) : [],
    imageUrl: String(r.image_url ?? ''),
    vipOnly,
    locationUnlocked: unlocked,
    isFeatured: Boolean(r.is_featured),
    isActive: Boolean(r.is_active),
  };
}

function mapExperienceBooking(r: Record<string, unknown>) {
  return {
    id: String(r.id),
    userId: String(r.user_id),
    userEmail: String(r.user_email ?? ''),
    userName: String(r.user_name ?? ''),
    experienceId: String(r.experience_id),
    experienceTitle: String(r.experience_title ?? ''),
    bookingDate: String(r.booking_date ?? ''),
    timeSlot: String(r.time_slot ?? ''),
    guests: Number(r.guests ?? 1),
    unitPriceMad: Number(r.unit_price_mad ?? 0),
    totalMad: Number(r.total_mad ?? 0),
    status: String(r.status ?? 'pending'),
    notes: String(r.notes ?? ''),
    createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
  };
}

function mapClientContract(c: Record<string, unknown>) {
  const isSigned = c.status === 'signed';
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
    rentMad: Number(c.rent_mad ?? 0),
    depositMad: Number(c.deposit_mad ?? 0),
    guestsCount: Math.max(1, Number(c.guests_count ?? 1)),
    childrenCount: Math.max(0, Math.min(Math.max(0, Number(c.guests_count ?? 1) - 1), Number(c.children_count ?? 0))),
    coGuests: normalizeCoGuests(c.co_guests_json, { maskId: true }),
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
    documentDataUrl: c.document_data_url ? String(c.document_data_url) : undefined,
    documentName: c.document_name ? String(c.document_name) : undefined,
    hasDocument: Boolean(c.document_data_url),
    status: String(c.status ?? 'sent'),
    guestIdType: c.guest_id_type ? String(c.guest_id_type) : undefined,
    guestIdNumber: c.guest_id_number ? String(c.guest_id_number) : undefined,
    guestIdDocDataUrl: c.guest_id_doc_data_url ? String(c.guest_id_doc_data_url) : undefined,
    guestIdDocName: c.guest_id_doc_name ? String(c.guest_id_doc_name) : undefined,
    hasGuestIdDoc: Boolean(c.guest_id_doc_data_url) || c.kyc_status === 'approved',
    signatureDataUrl: c.signature_data_url ? String(c.signature_data_url) : undefined,
    hasSignature: Boolean(c.signature_data_url),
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
    propertyAddress: isSigned && c.property_address ? String(c.property_address) : undefined,
    propertyGoogleMapsUrl: isSigned && c.property_google_maps_url ? String(c.property_google_maps_url) : undefined,
  };
}

function mapPublicStay(p: Record<string, unknown>) {
  const imageUrl = String(p.image_url ?? '');
  const rawPhotos = Array.isArray(p.photos) ? p.photos.map(String).filter(Boolean) : [];
  const photos = rawPhotos.length > 0 ? rawPhotos : imageUrl ? [imageUrl] : [];
  return {
    id: String(p.id),
    name: String(p.name),
    type: String(p.type),
    city: String(p.city),
    neighborhood: String(p.neighborhood ?? ''),
    surfaceSqm: Number(p.surface_sqm ?? 0),
    rooms: Number(p.rooms ?? 1),
    beds: p.beds !== null && p.beds !== undefined ? Number(p.beds) : undefined,
    bathrooms: p.bathrooms !== null && p.bathrooms !== undefined ? Number(p.bathrooms) : undefined,
    baseRentMad: Number(p.base_rent_mad ?? 0),
    syndicMad: Number(p.syndic_mad ?? 0),
    depositMad: Number(p.deposit_mad ?? 0),
    nightlyRateMad: Number(p.nightly_rate_mad ?? 0),
    maxGuests: Number(p.max_guests ?? 4),
    summaryFr: String(p.summary_fr ?? ''),
    summaryEn: String(p.summary_en ?? ''),
    available: p.status === 'vacant',
    amenities: Array.isArray(p.amenities) ? p.amenities.map(String) : [],
    imageUrl: imageUrl || photos[0] || '',
    photos,
  };
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  try {
    await ensureSchema();
    const sql = getSql();
    const url = new URL(req.url || '/', getRequestOrigin(req));
    const scope = url.searchParams.get('scope');

    // Public read-only Marrakech discover feed for Landing Page (stays, tours, restaurants — zero PII, edge-cached!)
    if ((req.method === 'GET' || req.method === 'HEAD') && scope === 'discover') {
      if (req.method === 'HEAD') {
        res.statusCode = 200;
        res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
        res.end();
        return;
      }
      const ip = getClientIp(req);
      if (!(await enforceRateLimit(req, res, 'discover:get:ip', ip, 90, 300))) return;
      await ensureMarrakechCatalog(sql);

      const [expRows, restRows, stayRows] = await Promise.all([
        sql`
          SELECT * FROM experiences
          WHERE is_active = TRUE
          ORDER BY is_featured DESC, rating DESC, review_count DESC
          LIMIT 30
        `,
        sql`
          SELECT * FROM restaurants
          WHERE is_active = TRUE
          ORDER BY is_featured DESC, name ASC
          LIMIT 30
        `,
        sql`
          SELECT id, name, type, status, city, neighborhood, surface_sqm, rooms, beds, bathrooms,
                 base_rent_mad, syndic_mad, deposit_mad, nightly_rate_mad, max_guests,
                 summary_fr, summary_en, amenities, image_url, photos
          FROM properties
          WHERE is_public = TRUE
          ORDER BY (status = 'vacant') DESC, created_at DESC
          LIMIT 24
        `,
      ]);

      return sendJson(
        res,
        200,
        {
          stays: stayRows.map(mapPublicStay),
          experiences: expRows.map(mapExperience),
          restaurants: restRows.map((r) => mapRestaurant(r, false)),
        },
        'public, s-maxage=60, stale-while-revalidate=300'
      );
    }

    const user = await getAuthenticatedUser(req);
    if (!user) {
      return sendJson(res, 401, {
        error: 'unauthorized',
        message: 'Authentication required.',
      });
    }
    if (!enforceCsrf(req, res)) return;

    if (req.method === 'GET') {
      await ensureMarrakechCatalog(sql);
      const [
        resRows,
        tktRows,
        msgRows,
        propRows,
        hostRows,
        expRows,
        restRows,
        expBookRows,
        contractRows,
      ] = await Promise.all([
        sql`
          SELECT * FROM client_reservations
          WHERE user_id = ${user.id}
          ORDER BY created_at DESC
          LIMIT 100
        `,
        sql`
          SELECT * FROM client_tickets
          WHERE user_id = ${user.id}
          ORDER BY created_at DESC
          LIMIT 100
        `,
        sql`
          SELECT * FROM client_messages
          WHERE user_id = ${user.id}
          ORDER BY created_at ASC
          LIMIT 200
        `,
        sql`
          SELECT id, name, type, status, city, neighborhood, surface_sqm, rooms, beds, bathrooms,
                 base_rent_mad, syndic_mad, deposit_mad, nightly_rate_mad, max_guests,
                 summary_fr, summary_en, amenities, image_url, photos
          FROM properties
          WHERE is_public = TRUE
          ORDER BY (status = 'vacant') DESC, created_at DESC
          LIMIT 50
        `,
        sql`
          SELECT name, company, legal_name, ae_number, tax_id, business_tax, city, address, phone, email, ice
          FROM landlord_settings
          ORDER BY updated_at DESC
          LIMIT 1
        `,
        sql`
          SELECT * FROM experiences
          WHERE is_active = TRUE
          ORDER BY is_featured DESC, rating DESC, review_count DESC
          LIMIT 40
        `,
        sql`
          SELECT * FROM restaurants
          WHERE is_active = TRUE
          ORDER BY is_featured DESC, name ASC
          LIMIT 40
        `,
        sql`
          SELECT * FROM experience_bookings
          WHERE user_id = ${user.id}
          ORDER BY created_at DESC
          LIMIT 100
        `,
        sql`
          SELECT c.*, p.address AS property_address, p.google_maps_url AS property_google_maps_url
          FROM client_contracts c
          LEFT JOIN properties p ON p.id = c.property_id
          WHERE c.user_id = ${user.id}
          ORDER BY c.sent_at DESC
          LIMIT 50
        `,
      ]);

      const hasActiveReservation =
        resRows.some((r) => r.status === 'confirmed' || r.status === 'pending') ||
        expBookRows.some((b) => b.status === 'confirmed' || b.status === 'pending') ||
        contractRows.some((c) => c.status === 'signed' || c.status === 'sent' || c.status === 'viewed') ||
        user.role === 'admin';

      return sendJson(res, 200, {
        reservations: resRows.map(mapReservation),
        tickets: tktRows.map(mapTicket),
        messages: msgRows.map(mapMessage),
        contracts: contractRows.map(mapClientContract),
        hasActiveReservation,
        experiences: expRows.map(mapExperience),
        restaurants: restRows.map((r) => mapRestaurant(r, hasActiveReservation)),
        experienceBookings: expBookRows.map(mapExperienceBooking),
        listings: propRows.map(mapPublicStay),
        host: hostRows[0]
          ? {
              name: String(hostRows[0].name),
              company: String(hostRows[0].company).replace(/\bmenzil\b/gi, 'MarrakechHost'),
              legalName: String(hostRows[0].legal_name ?? ''),
              aeNumber: String(hostRows[0].ae_number ?? ''),
              taxId: String(hostRows[0].tax_id ?? ''),
              businessTax: String(hostRows[0].business_tax ?? ''),
              city: String(hostRows[0].city),
              address: String(hostRows[0].address),
              phone: String(hostRows[0].phone),
              email: String(hostRows[0].email),
              ice: String(hostRows[0].ice ?? ''),
            }
          : null,
      });
    }

    if (req.method === 'POST') {
      if (!(await enforceRateLimit(req, res, 'client:hub:post', user.id, 30, 300))) return;
      const body = await readJsonBody<Record<string, unknown>>(req, 7 * 1024 * 1024);
      const kind = String(body.kind ?? '');

      if (kind === 'reservation') {
        const propertyId = sanitizeText(body.propertyId, 120);
        const propertyName = sanitizeText(body.propertyName, 160);
        const rawType = String(body.reservationType ?? 'viewing');
        const reservationType =
          rawType === 'lease_request' || rawType === 'short_stay' ? rawType : 'viewing';
        const checkIn = sanitizeText(body.checkIn, 20);
        const checkOut = sanitizeText(body.checkOut, 20);
        const guests = safeInt(body.guests, 1, 1, 20);
        const amountMad = safeInt(body.amountMad, 0, 0, 10_000_000);
        const notes = sanitizeText(body.notes, 1200);

        if (!propertyId || !propertyName || !checkIn) {
          return sendJson(res, 400, {
            error: 'invalid_reservation',
            message: 'Property and check-in/move-in date are required.',
          });
        }

        const inserted = await sql`
          INSERT INTO client_reservations (
            user_id, user_email, user_name, property_id, property_name,
            reservation_type, check_in, check_out, guests, amount_mad, status, notes
          )
          VALUES (
            ${user.id}, ${user.email}, ${user.fullName}, ${propertyId}, ${propertyName},
            ${reservationType}, ${checkIn}, ${checkOut}, ${guests}, ${amountMad}, 'pending', ${notes}
          )
          RETURNING *
        `;

        await logAudit(
          { id: user.id, email: user.email },
          'client.reservation_create',
          'reservation',
          String(inserted[0].id),
          `${reservationType} for ${propertyName} (${checkIn})`
        );

        return sendJson(res, 201, { reservation: mapReservation(inserted[0]) });
      }

      if (kind === 'decline_contract') {
        const contractId = String(body.id ?? '').trim();
        const reason = sanitizeText(body.reason, 600);
        if (!UUID_REGEX.test(contractId)) {
          return sendJson(res, 400, { error: 'invalid_id' });
        }

        const updated = await sql`
          UPDATE client_contracts
          SET status = 'declined',
              house_rules_accepted = FALSE,
              house_rules_declined_at = NOW(),
              decline_reason = ${reason},
              updated_at = NOW()
          WHERE id = ${contractId}
            AND user_id = ${user.id}
            AND status IN ('sent', 'viewed')
          RETURNING *
        `;
        if (!updated[0]) {
          return sendJson(res, 409, {
            error: 'cannot_decline',
            message: 'Contract not found or already closed.',
          });
        }

        await sql`
          INSERT INTO client_messages (user_id, sender_role, sender_name, topic, body)
          VALUES (
            ${user.id}, 'client', ${user.fullName}, 'contract',
            ${`⚠️ House rules declined for "${String(updated[0].title)}".${reason ? ` Reason: ${reason}` : ''} MarrakechHost cannot host this stay without house rules acceptance.`}
          )
        `;

        await logAudit(
          { id: user.id, email: user.email },
          'client.contract_decline',
          'client_contract',
          contractId,
          `Guest declined house rules for "${String(updated[0].title)}"`
        );

        return sendJson(res, 200, { contract: mapClientContract(updated[0]) });
      }

      if (kind === 'start_contract_kyc') {
        const contractId = String(body.id ?? '').trim();
        if (!UUID_REGEX.test(contractId)) {
          return sendJson(res, 400, { error: 'invalid_id' });
        }
        const rows = await sql`
          SELECT * FROM client_contracts
          WHERE id = ${contractId} AND user_id = ${user.id}
          LIMIT 1
        `;
        const cur = rows[0];
        if (!cur) return sendJson(res, 404, { error: 'not_found' });
        if (cur.status !== 'sent' && cur.status !== 'viewed') {
          return sendJson(res, 409, { error: 'cannot_verify', message: 'Contract is already closed.' });
        }
        if (cur.kyc_status === 'approved') {
          return sendJson(res, 200, { ok: true, kycStatus: 'approved', contract: mapClientContract(cur) });
        }
        if (cur.kyc_url && cur.kyc_reference && cur.kyc_status === 'pending' && body.forceNew !== true) {
          return sendJson(res, 200, {
            ok: true,
            kycUrl: String(cur.kyc_url),
            kycReference: String(cur.kyc_reference),
            contract: mapClientContract(cur),
          });
        }
        const session = await createDocupassSession({
          contractId,
          fullName: sanitizeText(cur.user_name || user.fullName, 120),
          phone: sanitizeText(cur.user_phone || user.phone, 40),
          language: body.language === 'ar' ? 'ar' : body.language === 'en' ? 'en' : 'fr',
        });
        if (!session.ok) {
          return sendJson(res, session.httpStatus === 503 ? 503 : session.httpStatus === 504 ? 504 : 502, {
            error: session.code,
            message: localizeIdAnalyzerApiError(session.code, session.httpStatus),
          });
        }
        const updated = await sql`
          UPDATE client_contracts
          SET kyc_provider = 'idanalyzer',
              kyc_reference = ${session.reference},
              kyc_url = ${session.url},
              kyc_status = 'pending',
              kyc_mode = 'camera',
              updated_at = NOW()
          WHERE id = ${contractId} AND user_id = ${user.id}
          RETURNING *
        `;
        return sendJson(res, 200, {
          ok: true,
          kycUrl: session.url,
          kycReference: session.reference,
          contract: mapClientContract(updated[0]),
        });
      }

      if (kind === 'sync_contract_kyc') {
        const contractId = String(body.id ?? '').trim();
        if (!UUID_REGEX.test(contractId)) {
          return sendJson(res, 400, { error: 'invalid_id' });
        }
        const rows = await sql`
          SELECT * FROM client_contracts
          WHERE id = ${contractId} AND user_id = ${user.id}
          LIMIT 1
        `;
        const cur = rows[0];
        if (!cur) return sendJson(res, 404, { error: 'not_found' });
        if (!cur.kyc_reference && !cur.kyc_transaction_id) {
          return sendJson(res, 200, { ok: true, contract: mapClientContract(cur) });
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
          WHERE id = ${contractId} AND user_id = ${user.id}
          RETURNING *
        `;
        return sendJson(res, 200, {
          ok: true,
          issues: evaluated.issues,
          warnings: evaluated.warnings,
          docupassCompleted: txOnly ? true : 'docupassCompleted' in resSummary ? Boolean(resSummary.docupassCompleted) : true,
          intermediateCount: 'intermediateCount' in resSummary ? Number(resSummary.intermediateCount) : 0,
          contract: mapClientContract(updated[0]),
        });
      }

      if (kind === 'scan_contract_kyc') {
        const contractId = String(body.id ?? '').trim();
        if (!UUID_REGEX.test(contractId)) {
          return sendJson(res, 400, { error: 'invalid_id' });
        }
        const rows = await sql`
          SELECT * FROM client_contracts
          WHERE id = ${contractId} AND user_id = ${user.id}
          LIMIT 1
        `;
        const cur = rows[0];
        if (!cur) return sendJson(res, 404, { error: 'not_found' });
        if (cur.status !== 'sent' && cur.status !== 'viewed') {
          return sendJson(res, 409, { error: 'cannot_verify', message: 'Contract is already closed.' });
        }

        const docType: 'cin' | 'passport' = body.docType === 'passport' ? 'passport' : 'cin';
        const documentFront = typeof body.documentFront === 'string' ? body.documentFront.trim() : '';
        const rawDocumentBack = typeof body.documentBack === 'string' ? body.documentBack.trim() : '';
        const documentBack = docType === 'passport' ? '' : rawDocumentBack;
        const facePhoto = typeof body.facePhoto === 'string' ? body.facePhoto.trim() : '';

        if (!documentFront || !isValidDocumentDataUrl(documentFront, 4 * 1024 * 1024, false)) {
          return sendJson(res, 400, {
            error: 'invalid_document',
            message: 'Please attach a valid front photo or PDF (PNG, JPG, WEBP, PDF up to 4 MB).',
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
            message: 'Back side must be PNG, JPG, WEBP, or PDF up to 4 MB.',
          });
        }
        if (facePhoto && !isValidDocumentDataUrl(facePhoto, 4 * 1024 * 1024, true)) {
          return sendJson(res, 400, {
            error: 'invalid_face_photo',
            message: 'Le selfie doit être une image JPG, PNG ou WEBP valide (max 4 Mo).',
          });
        }

        const scanRes = await scanDocumentWithIdAnalyzer({
          contractId,
          documentFront,
          documentBack: documentBack || undefined,
          facePhoto: facePhoto || undefined,
          expectedFirstName: sanitizeText(cur.guest_first_name, 80) || undefined,
          expectedLastName: sanitizeText(cur.guest_last_name, 80) || undefined,
          expectedDob: sanitizeText(cur.guest_dob, 16) || undefined,
        });
        if (!scanRes.ok) {
          return sendJson(res, scanRes.httpStatus === 503 ? 503 : scanRes.httpStatus === 504 ? 504 : 502, {
            error: scanRes.code,
            message: localizeIdAnalyzerApiError(scanRes.code, scanRes.httpStatus),
          });
        }

        const s = scanRes.summary;
        const resolvedDocType = s.docType || docType;
        const updated = await sql`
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
          WHERE id = ${contractId} AND user_id = ${user.id}
          RETURNING *
        `;
        return sendJson(res, 200, {
          ok: true,
          status: s.status,
          warnings: scanRes.warnings,
          issues: scanRes.issues,
          contract: mapClientContract(updated[0]),
        });
      }

      if (kind === 'sign_contract') {
        const contractId = String(body.id ?? '').trim();
        if (!UUID_REGEX.test(contractId)) {
          return sendJson(res, 400, { error: 'invalid_id' });
        }
        const curRows = await sql`
          SELECT * FROM client_contracts
          WHERE id = ${contractId} AND user_id = ${user.id}
          LIMIT 1
        `;
        const cur = curRows[0];
        if (!cur) {
          return sendJson(res, 404, { error: 'not_found' });
        }
        if (cur.status !== 'sent' && cur.status !== 'viewed') {
          return sendJson(res, 409, {
            error: 'cannot_sign',
            message: 'Contract is already signed, declined, or cancelled.',
          });
        }

        const rules = normalizeStoredHouseRules(cur.house_rules);
        const hasRules = rules.length > 0 || Boolean(String(cur.custom_house_rules ?? '').trim());
        const houseRulesAccepted = body.houseRulesAccepted === true;
        const privacyConsentAccepted = body.privacyConsentAccepted === true;

        if (hasRules && !houseRulesAccepted) {
          return sendJson(res, 400, {
            error: 'house_rules_required',
            message: 'You must accept all house rules before signing. Without acceptance, MarrakechHost cannot host this stay.',
          });
        }
        if (!privacyConsentAccepted) {
          return sendJson(res, 400, {
            error: 'privacy_consent_required',
            message: 'Please acknowledge the CIN / Passport data protection notice.',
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
        const guestIdTypeRaw = sanitizeText(body.guestIdType || cur.kyc_doc_type, 20) || 'cin';
        const guestIdType =
          guestIdTypeRaw === 'passport' || guestIdTypeRaw === 'rc' || guestIdTypeRaw === 'residence' || guestIdTypeRaw === 'dl'
            ? guestIdTypeRaw
            : 'cin';
        const rawInputId = sanitizeText(body.guestIdNumber, 60).toUpperCase();
        const guestIdNumber =
          rawInputId ||
          (kycCleared ? sanitizeText(cur.kyc_doc_number_masked || 'KYC-VERIFIED', 60) : '');
        const guestIdDocName = sanitizeText(body.guestIdDocName, 180) || null;
        const guestIdDocDataUrl = kycCleared
          ? ''
          : typeof body.guestIdDocDataUrl === 'string'
            ? body.guestIdDocDataUrl.trim()
            : '';
        const signatureDataUrl = typeof body.signatureDataUrl === 'string' ? body.signatureDataUrl.trim() : '';

        if (!signatureDataUrl || !isValidDocumentDataUrl(signatureDataUrl, 512 * 1024, true)) {
          return sendJson(res, 400, {
            error: 'invalid_signature',
            message: 'Valid drawn signature (PNG/JPG/WEBP) is required.',
          });
        }
        if (guestIdDocDataUrl && !isValidDocumentDataUrl(guestIdDocDataUrl, 4 * 1024 * 1024, false)) {
          return sendJson(res, 400, {
            error: 'invalid_document',
            message: 'ID document must be PNG, JPG, WEBP, or PDF up to 4 MB.',
          });
        }
        if (!kycCleared && guestIdNumber.length < 3) {
          return sendJson(res, 400, {
            error: 'invalid_id_number',
            message: 'Please verify your identity or enter your CIN / Passport number.',
          });
        }

        // Atomic conditional update ensuring guest owns contract and cannot re-sign cancelled/declined/signed contract
        const updated = await sql`
          UPDATE client_contracts
          SET status = 'signed',
              house_rules_accepted = ${houseRulesAccepted || !hasRules},
              house_rules_accepted_at = NOW(),
              privacy_consent_accepted = TRUE,
              privacy_consent_at = NOW(),
              guest_id_type = ${guestIdType},
              guest_id_number = ${guestIdNumber},
              guest_id_doc_data_url = COALESCE(NULLIF(${guestIdDocDataUrl}, ''), guest_id_doc_data_url),
              guest_id_doc_name = COALESCE(${guestIdDocName}, guest_id_doc_name),
              signature_data_url = ${signatureDataUrl},
              signed_at = NOW(),
              updated_at = NOW()
          WHERE id = ${contractId}
            AND user_id = ${user.id}
            AND status IN ('sent', 'viewed')
          RETURNING *
        `;
        if (!updated[0]) {
          return sendJson(res, 409, {
            error: 'cannot_sign',
            message: 'Contract not found, cancelled, or already signed.',
          });
        }

        await sql`
          INSERT INTO client_messages (user_id, sender_role, sender_name, topic, body)
          VALUES (
            ${user.id}, 'client', ${user.fullName}, 'contract',
            ${`✅ Signed contract: "${String(updated[0].title)}" — House rules accepted & protected ID verified. Ready for check-in!`}
          )
        `;

        await logAudit(
          { id: user.id, email: user.email },
          'client.contract_sign',
          'client_contract',
          contractId,
          `Guest signed contract "${String(updated[0].title)}" (${rules.length} rules accepted)`
        );

        const contractRow = { ...updated[0] } as Record<string, unknown>;
        if (contractRow.property_id) {
          const pRows = await sql`
            SELECT address, google_maps_url FROM properties WHERE id = ${String(contractRow.property_id)} LIMIT 1
          `;
          if (pRows[0]) {
            contractRow.property_address = pRows[0].address;
            contractRow.property_google_maps_url = pRows[0].google_maps_url;
          }
        }

        return sendJson(res, 200, { contract: mapClientContract(contractRow) });
      }

      if (kind === 'experience_booking') {
        const experienceId = sanitizeText(body.experienceId, 120);
        const bookingDate = sanitizeText(body.bookingDate, 20);
        const timeSlot = sanitizeText(body.timeSlot, 20) || '16:00';
        const notes = sanitizeText(body.notes, 800);

        if (!SAFE_ID_REGEX.test(experienceId) || !isValidIsoDate(bookingDate)) {
          return sendJson(res, 400, {
            error: 'invalid_booking',
            message: 'Valid experience and date (YYYY-MM-DD) are required.',
          });
        }

        const expRows = await sql`
          SELECT id, title_en, price_mad, max_guests, is_active
          FROM experiences
          WHERE id = ${experienceId} AND is_active = TRUE
          LIMIT 1
        `;
        const exp = expRows[0];
        if (!exp) {
          return sendJson(res, 404, { error: 'experience_not_found' });
        }

        const maxGuests = Math.max(1, Number(exp.max_guests ?? 12));
        const guests = safeInt(body.guests, 2, 1, maxGuests);
        const unitPriceMad = Math.max(0, Number(exp.price_mad ?? 0));
        const totalMad = unitPriceMad * guests;

        const inserted = await sql`
          INSERT INTO experience_bookings (
            user_id, user_email, user_name, experience_id, experience_title,
            booking_date, time_slot, guests, unit_price_mad, total_mad, status, notes
          )
          VALUES (
            ${user.id}, ${user.email}, ${user.fullName}, ${String(exp.id)}, ${String(exp.title_en)},
            ${bookingDate}, ${timeSlot}, ${guests}, ${unitPriceMad}, ${totalMad}, 'pending', ${notes}
          )
          RETURNING *
        `;

        await logAudit(
          { id: user.id, email: user.email },
          'client.experience_book',
          'experience_booking',
          String(inserted[0].id),
          `Booked ${String(exp.title_en)} for ${guests} on ${bookingDate} (${totalMad} MAD)`
        );

        return sendJson(res, 201, { booking: mapExperienceBooking(inserted[0]) });
      }

      if (kind === 'ticket') {
        const propertyName = sanitizeText(body.propertyName ?? 'General Unit', 160) || 'General Unit';
        const category = sanitizeText(body.category ?? 'general', 40) || 'general';
        const title = sanitizeText(body.title, 180);
        const description = sanitizeText(body.description, 2000);
        const rawPriority = String(body.priority ?? 'medium');
        const priority =
          rawPriority === 'urgent' || rawPriority === 'high' || rawPriority === 'low'
            ? rawPriority
            : 'medium';
        const allowEntry = body.allowEntry !== false;

        if (title.length < 3) {
          return sendJson(res, 400, {
            error: 'invalid_ticket',
            message: 'Please enter a short summary of the issue.',
          });
        }

        const inserted = await sql`
          INSERT INTO client_tickets (
            user_id, user_email, property_name, category, title, description,
            priority, allow_entry, status
          )
          VALUES (
            ${user.id}, ${user.email}, ${propertyName}, ${category}, ${title}, ${description},
            ${priority}, ${allowEntry}, 'submitted'
          )
          RETURNING *
        `;

        await logAudit(
          { id: user.id, email: user.email },
          'client.ticket_create',
          'ticket',
          String(inserted[0].id),
          `Opened repair ticket: ${title}`
        );

        return sendJson(res, 201, { ticket: mapTicket(inserted[0]) });
      }

      if (kind === 'message') {
        const topic = sanitizeText(body.topic ?? 'general', 60) || 'general';
        const messageBody = sanitizeText(body.body, 3000);
        if (!messageBody) {
          return sendJson(res, 400, {
            error: 'empty_message',
            message: 'Message cannot be empty.',
          });
        }

        const inserted = await sql`
          INSERT INTO client_messages (user_id, sender_role, sender_name, topic, body)
          VALUES (${user.id}, 'client', ${user.fullName}, ${topic}, ${messageBody})
          RETURNING *
        `;

        return sendJson(res, 201, { message: mapMessage(inserted[0]) });
      }

      return sendJson(res, 400, { error: 'invalid_kind' });
    }

    if (req.method === 'PATCH') {
      const body = await readJsonBody<Record<string, unknown>>(req, 32 * 1024);
      const kind = String(body.kind ?? '');

      if (kind === 'mark_contract_viewed') {
        const id = String(body.id ?? '').trim();
        if (!UUID_REGEX.test(id)) return sendJson(res, 400, { error: 'invalid_id' });
        await sql`
          UPDATE client_contracts
          SET status = 'viewed', updated_at = NOW()
          WHERE id = ${id} AND user_id = ${user.id} AND status = 'sent'
        `;
        return sendJson(res, 200, { ok: true });
      }

      if (kind === 'cancel_reservation') {
        const id = String(body.id ?? '').trim();
        if (!UUID_REGEX.test(id)) return sendJson(res, 400, { error: 'invalid_id' });
        const updated = await sql`
          UPDATE client_reservations
          SET status = 'cancelled'
          WHERE id = ${id} AND user_id = ${user.id}
          RETURNING *
        `;
        if (!updated[0]) return sendJson(res, 404, { error: 'not_found' });
        return sendJson(res, 200, { reservation: mapReservation(updated[0]) });
      }

      if (kind === 'cancel_experience_booking') {
        const id = String(body.id ?? '').trim();
        if (!UUID_REGEX.test(id)) return sendJson(res, 400, { error: 'invalid_id' });
        const updated = await sql`
          UPDATE experience_bookings
          SET status = 'cancelled'
          WHERE id = ${id} AND user_id = ${user.id}
          RETURNING *
        `;
        if (!updated[0]) return sendJson(res, 404, { error: 'not_found' });
        return sendJson(res, 200, { booking: mapExperienceBooking(updated[0]) });
      }

      if (kind === 'rate_ticket') {
        const id = String(body.id ?? '').trim();
        const rating = safeInt(body.rating, 5, 1, 5);
        if (!UUID_REGEX.test(id)) return sendJson(res, 400, { error: 'invalid_id' });
        const updated = await sql`
          UPDATE client_tickets
          SET rating = ${rating}
          WHERE id = ${id} AND user_id = ${user.id}
          RETURNING *
        `;
        if (!updated[0]) return sendJson(res, 404, { error: 'not_found' });
        return sendJson(res, 200, { ticket: mapTicket(updated[0]) });
      }

      if (kind === 'profile') {
        const fullName = sanitizeText(body.fullName ?? user.fullName, 160);
        const phone = sanitizeText(body.phone ?? user.phone, 40);
        const countryCode = sanitizeText(body.countryCode ?? user.countryCode, 10);
        if (fullName.length < 2) {
          return sendJson(res, 400, { error: 'invalid_name', message: 'Full name must be at least 2 characters.' });
        }
        const updated = await sql`
          UPDATE users
          SET full_name = ${fullName}, phone = ${phone}, country_code = ${countryCode}
          WHERE id = ${user.id}
          RETURNING id, full_name, email, phone, country_code,
                    (password_hash LIKE '%:%') AS has_password,
                    (google_id IS NOT NULL) AS has_google,
                    avatar_url, role, is_active, created_at, last_login_at
        `;
        return sendJson(res, 200, { user: toSafeUser(updated[0]) });
      }

      return sendJson(res, 400, { error: 'invalid_kind' });
    }

    return sendJson(res, 405, { error: 'method_not_allowed' });
  } catch (err) {
    if (err instanceof PayloadTooLargeError) {
      return sendJson(res, 413, { error: 'payload_too_large' });
    }
    if (err instanceof InvalidJsonError) {
      return sendJson(res, 400, { error: 'invalid_json' });
    }
    console.error('Client hub API error:', err);
    return sendJson(res, 500, { error: 'server_error' });
  }
}
