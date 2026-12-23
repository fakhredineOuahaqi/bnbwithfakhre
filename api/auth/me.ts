import {
  type ApiRequest,
  type ApiResponse,
  ensureSchema,
  getSessionCookie,
  getSql,
  hashSessionToken,
  sendJson,
  toSafeUser,
} from '../_db.js';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'GET') {
    return sendJson(res, 405, { error: 'method_not_allowed' });
  }

  try {
    const rawToken = getSessionCookie(req);
    if (!rawToken) {
      return sendJson(res, 200, { user: null });
    }

    await ensureSchema();
    const sql = getSql();
    const tokenHash = hashSessionToken(rawToken);

    const rows = await sql`
      SELECT u.id, u.full_name, u.email, u.phone, u.country_code, u.created_at
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ${tokenHash} AND s.expires_at > NOW()
      LIMIT 1
    `;
    if (rows.length === 0) {
      return sendJson(res, 200, { user: null });
    }

    return sendJson(res, 200, { user: toSafeUser(rows[0]) });
  } catch (err) {
    console.error('Auth me error:', err);
    return sendJson(res, 500, { error: 'server_error' });
  }
}
