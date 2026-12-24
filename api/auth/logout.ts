import {
  type ApiRequest,
  type ApiResponse,
  clearSessionCookie,
  enforceCsrf,
  ensureSchema,
  getSessionCookie,
  getSql,
  hashSessionToken,
  sendJson,
} from '../_db.js';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'method_not_allowed' });
  }
  if (!enforceCsrf(req, res)) return;

  try {
    const rawToken = getSessionCookie(req);
    if (rawToken) {
      await ensureSchema();
      const sql = getSql();
      const tokenHash = hashSessionToken(rawToken);
      await sql`DELETE FROM sessions WHERE token_hash = ${tokenHash}`;
    }
    clearSessionCookie(req, res);
    return sendJson(res, 200, { ok: true });
  } catch (err) {
    console.error('Logout error:', err);
    clearSessionCookie(req, res);
    return sendJson(res, 200, { ok: true });
  }
}
