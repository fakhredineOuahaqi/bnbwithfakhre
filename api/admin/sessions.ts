import {
  type ApiRequest,
  type ApiResponse,
  getRequestOrigin,
  getSessionCookie,
  getSql,
  hashSessionToken,
  logAudit,
  requireAdmin,
  sendJson,
} from '../_db.js';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function handler(req: ApiRequest, res: ApiResponse) {
  try {
    const admin = await requireAdmin(req, res);
    if (!admin) return;

    const sql = getSql();

    if (req.method === 'GET') {
      const currentRawToken = getSessionCookie(req);
      const currentHash = currentRawToken ? hashSessionToken(currentRawToken) : '';

      const rows = await sql`
        SELECT s.id, s.user_id, s.token_hash, s.created_at, s.expires_at,
               u.full_name, u.email, u.role
        FROM sessions s
        JOIN users u ON u.id = s.user_id
        ORDER BY s.created_at DESC
        LIMIT 200
      `;

      return sendJson(res, 200, {
        sessions: rows.map((r) => ({
          id: String(r.id),
          userId: String(r.user_id),
          fullName: String(r.full_name),
          email: String(r.email),
          role: r.role === 'admin' ? 'admin' : 'user',
          isCurrent: Boolean(currentHash && r.token_hash === currentHash),
          isExpired: new Date(String(r.expires_at)).getTime() <= Date.now(),
          createdAt:
            r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
          expiresAt:
            r.expires_at instanceof Date ? r.expires_at.toISOString() : String(r.expires_at),
        })),
      });
    }

    if (req.method === 'DELETE') {
      const url = new URL(req.url || '/', getRequestOrigin(req));
      const mode = url.searchParams.get('mode');

      if (mode === 'expired') {
        const deleted = await sql`
          DELETE FROM sessions WHERE expires_at <= NOW() RETURNING id
        `;
        await logAudit(
          { id: admin.id, email: admin.email },
          'admin.purge_expired_sessions',
          'session',
          'expired',
          `Purged ${deleted.length} expired session(s)`
        );
        return sendJson(res, 200, { ok: true, deletedCount: deleted.length });
      }

      const id = url.searchParams.get('id')?.trim() || '';
      if (!UUID_REGEX.test(id)) {
        return sendJson(res, 400, { error: 'invalid_id', message: 'Valid session ID required.' });
      }

      const deleted = await sql`
        DELETE FROM sessions WHERE id = ${id} RETURNING id, user_id
      `;
      if (deleted.length === 0) {
        return sendJson(res, 404, { error: 'not_found' });
      }

      await logAudit(
        { id: admin.id, email: admin.email },
        'admin.revoke_session',
        'session',
        id,
        `Revoked session ${id}`
      );
      return sendJson(res, 200, { ok: true, id });
    }

    return sendJson(res, 405, { error: 'method_not_allowed' });
  } catch (err) {
    console.error('Admin sessions error:', err);
    return sendJson(res, 500, { error: 'server_error' });
  }
}
