import {
  type ApiRequest,
  type ApiResponse,
  enforceCsrf,
  getSql,
  InvalidJsonError,
  logAudit,
  readJsonBody,
  requireAdmin,
  sendJson,
} from '../_db.js';
import { UUID_REGEX } from '../_security.js';

const TICKET_STATUSES = ['submitted', 'assigned', 'scheduled', 'in_progress', 'resolved'];
const RESERVATION_STATUSES = ['pending', 'confirmed', 'cancelled'];

export default async function handler(req: ApiRequest, res: ApiResponse) {
  try {
    const admin = await requireAdmin(req, res);
    if (!admin) return;
    if (!enforceCsrf(req, res)) return;

    const sql = getSql();

    if (req.method === 'GET') {
      const [resRows, tktRows, msgRows] = await Promise.all([
        sql`SELECT * FROM client_reservations ORDER BY created_at DESC LIMIT 200`,
        sql`SELECT * FROM client_tickets ORDER BY created_at DESC LIMIT 200`,
        sql`
          SELECT m.*, u.email AS client_email, u.full_name AS client_name
          FROM client_messages m
          LEFT JOIN users u ON u.id = m.user_id
          ORDER BY m.created_at DESC
          LIMIT 300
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
      });
    }

    if (req.method === 'PATCH') {
      const body = await readJsonBody<Record<string, unknown>>(req);
      const kind = String(body.kind ?? '');
      const id = String(body.id ?? '').trim();

      if (!UUID_REGEX.test(id)) {
        return sendJson(res, 400, { error: 'invalid_id' });
      }

      if (kind === 'reservation') {
        const status = String(body.status ?? '');
        if (!RESERVATION_STATUSES.includes(status)) {
          return sendJson(res, 400, { error: 'invalid_status' });
        }
        const updated = await sql`
          UPDATE client_reservations SET status = ${status} WHERE id = ${id} RETURNING *
        `;
        if (!updated[0]) return sendJson(res, 404, { error: 'not_found' });
        await logAudit(
          { id: admin.id, email: admin.email },
          'admin.reservation_status',
          'reservation',
          id,
          `Set reservation status to ${status}`
        );
        return sendJson(res, 200, { ok: true, id, status });
      }

      if (kind === 'ticket') {
        const status = String(body.status ?? '');
        const adminNote = String(body.adminNote ?? '').trim().slice(0, 1000);
        if (!TICKET_STATUSES.includes(status)) {
          return sendJson(res, 400, { error: 'invalid_status' });
        }
        const updated = await sql`
          UPDATE client_tickets
          SET status = ${status}, admin_note = ${adminNote}
          WHERE id = ${id}
          RETURNING *
        `;
        if (!updated[0]) return sendJson(res, 404, { error: 'not_found' });
        await logAudit(
          { id: admin.id, email: admin.email },
          'admin.ticket_status',
          'ticket',
          id,
          `Updated client ticket to ${status}`
        );
        return sendJson(res, 200, { ok: true, id, status, adminNote });
      }

      return sendJson(res, 400, { error: 'invalid_kind' });
    }

    if (req.method === 'POST') {
      const body = await readJsonBody<Record<string, unknown>>(req);
      const userId = String(body.userId ?? '').trim();
      const messageBody = String(body.body ?? '').trim().slice(0, 3000);
      const topic = String(body.topic ?? 'general').trim().slice(0, 60);

      if (!UUID_REGEX.test(userId) || !messageBody) {
        return sendJson(res, 400, { error: 'invalid_message' });
      }

      const inserted = await sql`
        INSERT INTO client_messages (user_id, sender_role, sender_name, topic, body)
        VALUES (${userId}, 'admin', ${admin.fullName || 'Fakhredine (Menzil)'}, ${topic}, ${messageBody})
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
          createdAt:
            inserted[0].created_at instanceof Date
              ? inserted[0].created_at.toISOString()
              : String(inserted[0].created_at),
        },
      });
    }

    return sendJson(res, 405, { error: 'method_not_allowed' });
  } catch (err) {
    if (err instanceof InvalidJsonError) {
      return sendJson(res, 400, { error: 'invalid_json' });
    }
    console.error('Admin clients API error:', err);
    return sendJson(res, 500, { error: 'server_error' });
  }
}
