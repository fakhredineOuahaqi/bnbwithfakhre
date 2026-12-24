import {
  type ApiRequest,
  type ApiResponse,
  enforceCsrf,
  getRequestOrigin,
  getSql,
  InvalidJsonError,
  isAdminEmail,
  logAudit,
  readJsonBody,
  requireAdmin,
  sendJson,
  toSafeUser,
} from '../_db.js';
import { sanitizeText, UUID_REGEX } from '../_security.js';

interface PatchUserBody {
  id?: string;
  role?: 'user' | 'admin';
  isActive?: boolean;
  fullName?: string;
  phone?: string;
  action?: 'revoke_sessions';
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  try {
    const admin = await requireAdmin(req, res);
    if (!admin) return;
    if (!enforceCsrf(req, res)) return;

    const sql = getSql();

    if (req.method === 'GET') {
      const rows = await sql`
        SELECT u.id, u.full_name, u.email, u.phone, u.country_code,
               (u.password_hash LIKE '%:%') AS has_password,
               (u.google_id IS NOT NULL) AS has_google,
               u.avatar_url, u.role, u.is_active, u.created_at, u.last_login_at,
               (SELECT COUNT(*)::int FROM sessions s WHERE s.user_id = u.id AND s.expires_at > NOW()) AS active_sessions
        FROM users u
        ORDER BY u.created_at DESC
        LIMIT 500
      `;
      return sendJson(res, 200, {
        users: rows.map((row) => ({
          ...toSafeUser(row),
          activeSessions: Number(row.active_sessions ?? 0),
        })),
      });
    }

    if (req.method === 'PATCH') {
      const body = await readJsonBody<PatchUserBody>(req);
      const id = String(body.id ?? '').trim();
      if (!UUID_REGEX.test(id)) {
        return sendJson(res, 400, { error: 'invalid_id', message: 'Valid user ID required.' });
      }

      const existingRows = await sql`
        SELECT id, email, role, is_active, full_name, phone
        FROM users
        WHERE id = ${id}
        LIMIT 1
      `;
      const target = existingRows[0];
      if (!target) {
        return sendJson(res, 404, { error: 'not_found', message: 'User not found.' });
      }

      if (body.action === 'revoke_sessions') {
        const deleted = await sql`
          DELETE FROM sessions WHERE user_id = ${id} RETURNING id
        `;
        await logAudit(
          { id: admin.id, email: admin.email },
          'admin.revoke_user_sessions',
          'user',
          id,
          `Revoked ${deleted.length} session(s) for ${target.email}`
        );
        return sendJson(res, 200, { ok: true, revokedCount: deleted.length });
      }

      // Prevent admin self-lockout
      if (id === admin.id && body.role === 'user') {
        return sendJson(res, 400, {
          error: 'cannot_demote_self',
          message: 'You cannot remove your own admin role.',
        });
      }
      if (id === admin.id && body.isActive === false) {
        return sendJson(res, 400, {
          error: 'cannot_suspend_self',
          message: 'You cannot suspend your own account.',
        });
      }

      const nextRole =
        body.role === 'admin' || body.role === 'user'
          ? body.role
          : target.role === 'admin'
            ? 'admin'
            : 'user';

      if (nextRole === 'admin' && !isAdminEmail(String(target.email))) {
        return sendJson(res, 403, {
          error: 'admin_email_restricted',
          message: 'Only emails listed in ADMIN_EMAILS can hold the admin role.',
        });
      }
      const nextActive =
        typeof body.isActive === 'boolean' ? body.isActive : Boolean(target.is_active);
      const nextName =
        typeof body.fullName === 'string' && sanitizeText(body.fullName, 120).length >= 2
          ? sanitizeText(body.fullName, 120)
          : String(target.full_name);
      const nextPhone =
        typeof body.phone === 'string' ? sanitizeText(body.phone, 40) : String(target.phone ?? '');

      const updated = await sql`
        UPDATE users
        SET role = ${nextRole},
            is_active = ${nextActive},
            full_name = ${nextName},
            phone = ${nextPhone}
        WHERE id = ${id}
        RETURNING id, full_name, email, phone, country_code,
                  (password_hash LIKE '%:%') AS has_password,
                  (google_id IS NOT NULL) AS has_google,
                  avatar_url, role, is_active, created_at, last_login_at
      `;

      // Automatically revoke sessions when suspending an account
      if (!nextActive) {
        await sql`DELETE FROM sessions WHERE user_id = ${id}`;
      }

      await logAudit(
        { id: admin.id, email: admin.email },
        'admin.update_user',
        'user',
        id,
        `Updated ${target.email}: role=${nextRole}, active=${nextActive}, name=${nextName}`
      );

      return sendJson(res, 200, { user: toSafeUser(updated[0]) });
    }

    if (req.method === 'DELETE') {
      const url = new URL(req.url || '/', getRequestOrigin(req));
      let id = url.searchParams.get('id')?.trim() || '';
      if (!id) {
        const body = await readJsonBody<{ id?: string }>(req).catch(() => ({} as { id?: string }));
        id = String(body.id ?? '').trim();
      }
      if (!UUID_REGEX.test(id)) {
        return sendJson(res, 400, { error: 'invalid_id', message: 'Valid user ID required.' });
      }
      if (id === admin.id) {
        return sendJson(res, 400, {
          error: 'cannot_delete_self',
          message: 'You cannot delete your own account.',
        });
      }

      const deleted = await sql`
        DELETE FROM users WHERE id = ${id} RETURNING id, email
      `;
      if (deleted.length === 0) {
        return sendJson(res, 404, { error: 'not_found', message: 'User not found.' });
      }

      await logAudit(
        { id: admin.id, email: admin.email },
        'admin.delete_user',
        'user',
        id,
        `Deleted user ${deleted[0].email}`
      );

      return sendJson(res, 200, { ok: true, id });
    }

    return sendJson(res, 405, { error: 'method_not_allowed' });
  } catch (err) {
    if (err instanceof InvalidJsonError) {
      return sendJson(res, 400, { error: 'invalid_json', message: 'Malformed JSON body.' });
    }
    console.error('Admin users error:', err);
    return sendJson(res, 500, { error: 'server_error' });
  }
}
