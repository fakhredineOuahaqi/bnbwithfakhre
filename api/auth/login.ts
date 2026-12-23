import {
  type ApiRequest,
  type ApiResponse,
  ensureSchema,
  generateSessionToken,
  getSql,
  hashSessionToken,
  readJsonBody,
  sendJson,
  sessionExpiryDate,
  setSessionCookie,
  toSafeUser,
  verifyPassword,
} from '../_db.js';

interface LoginBody {
  email?: string;
  password?: string;
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'method_not_allowed' });
  }

  try {
    const body = await readJsonBody<LoginBody>(req);
    const email = String(body.email ?? '').trim().toLowerCase();
    const password = String(body.password ?? '');

    if (!email || !password) {
      return sendJson(res, 400, {
        error: 'missing_credentials',
        message: 'Email and password are required.',
      });
    }

    await ensureSchema();
    const sql = getSql();

    const rows = await sql`
      SELECT id, full_name, email, phone, country_code, password_hash, created_at
      FROM users
      WHERE LOWER(email) = ${email}
      LIMIT 1
    `;
    const userRow = rows[0];
    if (!userRow || !verifyPassword(password, String(userRow.password_hash))) {
      return sendJson(res, 401, {
        error: 'invalid_credentials',
        message: 'Invalid email or password.',
      });
    }

    const rawToken = generateSessionToken();
    const tokenHash = hashSessionToken(rawToken);
    const expiresAt = sessionExpiryDate();

    await sql`
      INSERT INTO sessions (user_id, token_hash, expires_at)
      VALUES (${userRow.id}, ${tokenHash}, ${expiresAt.toISOString()})
    `;

    setSessionCookie(req, res, rawToken);
    return sendJson(res, 200, { user: toSafeUser(userRow) });
  } catch (err) {
    console.error('Login error:', err);
    return sendJson(res, 500, {
      error: 'server_error',
      message: 'Unable to sign in right now.',
    });
  }
}
