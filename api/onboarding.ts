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
  SAFE_ID_REGEX,
  sanitizeText,
} from './_security.js';

function addMonthsToDate(dateStr: string, months: number): string {
  const parts = dateStr.split('-').map(Number);
  const d = new Date(parts[0], parts[1] - 1 + months, parts[2] - 1);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  try {
    await ensureSchema();
    const sql = getSql();
    const ip = getClientIp(req);

    // Public read of a single invite by high-entropy token (never lists invites!)
    if (req.method === 'GET') {
      if (!(await enforceRateLimit(req, res, 'onboarding:get:ip', ip, 30, 900))) return;

      const url = new URL(req.url || '/', getRequestOrigin(req));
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
          name: String(row.landlord_name ?? 'Menzil Landlord'),
          company: String(row.landlord_company ?? 'Menzil'),
          city: String(row.landlord_city ?? 'Casablanca'),
          address: String(row.landlord_address ?? ''),
          phone: String(row.landlord_phone ?? ''),
          email: String(row.landlord_email ?? ''),
          ice: String(row.landlord_ice ?? ''),
        },
      });
    }

    // Complete tenant onboarding (single-use token, strict MIME validation banning SVG XSS!)
    if (req.method === 'POST') {
      if (!enforceCsrf(req, res)) return;
      if (!(await enforceRateLimit(req, res, 'onboarding:post:ip', ip, 10, 900))) return;

      const body = await readJsonBody<Record<string, unknown>>(req, 7 * 1024 * 1024);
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
