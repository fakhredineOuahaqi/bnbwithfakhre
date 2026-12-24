import {
  type ApiRequest,
  type ApiResponse,
  enforceCsrf,
  enforceRateLimit,
  getAuthenticatedUser,
  getSql,
  InvalidJsonError,
  logAudit,
  readJsonBody,
  sendJson,
  toSafeUser,
} from '../_db.js';
import { UUID_REGEX } from '../_security.js';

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

export default async function handler(req: ApiRequest, res: ApiResponse) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      return sendJson(res, 401, {
        error: 'unauthorized',
        message: 'Authentication required.',
      });
    }
    if (!enforceCsrf(req, res)) return;

    const sql = getSql();

    if (req.method === 'GET') {
      const [resRows, tktRows, msgRows, propRows, hostRows] = await Promise.all([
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
          SELECT id, name, type, status, city, neighborhood, surface_sqm, rooms,
                 base_rent_mad, syndic_mad, deposit_mad, amenities, image_url
          FROM properties
          ORDER BY (status = 'vacant') DESC, created_at DESC
          LIMIT 50
        `,
        sql`
          SELECT name, company, city, address, phone, email
          FROM landlord_settings
          ORDER BY updated_at DESC
          LIMIT 1
        `,
      ]);

      return sendJson(res, 200, {
        reservations: resRows.map(mapReservation),
        tickets: tktRows.map(mapTicket),
        messages: msgRows.map(mapMessage),
        listings: propRows.map((p) => ({
          id: String(p.id),
          name: String(p.name),
          type: String(p.type),
          city: String(p.city),
          neighborhood: String(p.neighborhood ?? ''),
          surfaceSqm: Number(p.surface_sqm ?? 0),
          rooms: Number(p.rooms ?? 1),
          baseRentMad: Number(p.base_rent_mad ?? 0),
          syndicMad: Number(p.syndic_mad ?? 0),
          depositMad: Number(p.deposit_mad ?? 0),
          available: p.status === 'vacant',
          amenities: Array.isArray(p.amenities) ? p.amenities.map(String) : [],
          imageUrl: String(p.image_url ?? ''),
        })),
        host: hostRows[0]
          ? {
              name: String(hostRows[0].name),
              company: String(hostRows[0].company),
              city: String(hostRows[0].city),
              address: String(hostRows[0].address),
              phone: String(hostRows[0].phone),
              email: String(hostRows[0].email),
            }
          : null,
      });
    }

    if (req.method === 'POST') {
      if (!(await enforceRateLimit(req, res, 'client:hub:post', user.id, 30, 300))) return;
      const body = await readJsonBody<Record<string, unknown>>(req, 64 * 1024);
      const kind = String(body.kind ?? '');

      if (kind === 'reservation') {
        const propertyId = String(body.propertyId ?? '').trim();
        const propertyName = String(body.propertyName ?? '').trim();
        const rawType = String(body.reservationType ?? 'viewing');
        const reservationType =
          rawType === 'lease_request' || rawType === 'short_stay' ? rawType : 'viewing';
        const checkIn = String(body.checkIn ?? '').trim();
        const checkOut = String(body.checkOut ?? '').trim();
        const guests = Math.min(20, Math.max(1, Number(body.guests) || 1));
        const amountMad = Math.max(0, Math.round(Number(body.amountMad) || 0));
        const notes = String(body.notes ?? '').trim().slice(0, 1200);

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

      if (kind === 'ticket') {
        const propertyName = String(body.propertyName ?? 'General Unit').trim().slice(0, 160);
        const category = String(body.category ?? 'general').trim().slice(0, 40);
        const title = String(body.title ?? '').trim().slice(0, 180);
        const description = String(body.description ?? '').trim().slice(0, 2000);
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
        const topic = String(body.topic ?? 'general').trim().slice(0, 60);
        const messageBody = String(body.body ?? '').trim().slice(0, 3000);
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
      const body = await readJsonBody<Record<string, unknown>>(req);
      const kind = String(body.kind ?? '');

      if (kind === 'cancel_reservation') {
        const id = String(body.id ?? '').trim();
        if (!UUID_REGEX.test(id)) {
          return sendJson(res, 400, { error: 'invalid_id' });
        }
        const updated = await sql`
          UPDATE client_reservations
          SET status = 'cancelled'
          WHERE id = ${id} AND user_id = ${user.id}
          RETURNING *
        `;
        if (!updated[0]) return sendJson(res, 404, { error: 'not_found' });
        return sendJson(res, 200, { reservation: mapReservation(updated[0]) });
      }

      if (kind === 'rate_ticket') {
        const id = String(body.id ?? '').trim();
        const rating = Math.min(5, Math.max(1, Math.round(Number(body.rating) || 5)));
        if (!UUID_REGEX.test(id)) {
          return sendJson(res, 400, { error: 'invalid_id' });
        }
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
        const fullName = String(body.fullName ?? user.fullName).trim();
        const phone = String(body.phone ?? user.phone).trim().slice(0, 40);
        const countryCode = String(body.countryCode ?? user.countryCode).trim().slice(0, 10);
        if (fullName.length < 2) {
          return sendJson(res, 400, { error: 'invalid_name', message: 'Full name must be at least 2 characters.' });
        }
        const updated = await sql`
          UPDATE users
          SET full_name = ${fullName}, phone = ${phone}, country_code = ${countryCode}
          WHERE id = ${user.id}
          RETURNING id, full_name, email, phone, country_code, password_hash,
                    google_id, avatar_url, role, is_active, created_at, last_login_at
        `;
        return sendJson(res, 200, { user: toSafeUser(updated[0]) });
      }

      return sendJson(res, 400, { error: 'invalid_kind' });
    }

    return sendJson(res, 405, { error: 'method_not_allowed' });
  } catch (err) {
    if (err instanceof InvalidJsonError) {
      return sendJson(res, 400, { error: 'invalid_json' });
    }
    console.error('Client hub API error:', err);
    return sendJson(res, 500, { error: 'server_error' });
  }
}
