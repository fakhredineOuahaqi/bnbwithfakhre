import {
  type ApiRequest,
  type ApiResponse,
  ensureSchema,
  generateSessionToken,
  getSql,
  hashSessionToken,
  InvalidJsonError,
  isAdminEmail,
  logAudit,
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
  adminOnly?: boolean;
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
      SELECT id, full_name, email, phone, country_code, password_hash,
             google_id, avatar_url, role, is_active, created_at, last_login_at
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

    if (userRow.is_active === false) {
      return sendJson(res, 403, {
        error: 'account_disabled',
        message: 'This account has been suspended by an administrator.',
      });
    }

    const allowedAdmin = isAdminEmail(email);
    if (body.adminOnly && !allowedAdmin) {
      await logAudit(
        { id: String(userRow.id), email },
        'auth.admin_login_denied',
        'user',
        String(userRow.id),
        'Blocked non-admin password login attempt on /admin/login'
      );
      return sendJson(res, 403, {
        error: 'admin_only',
        message: 'Access restricted to the authorized administrator account.',
      });
    }

    const nextRole = allowedAdmin ? 'admin' : 'user';

    const updated = await sql`
      UPDATE users
      SET role = ${nextRole}, last_login_at = NOW()
      WHERE id = ${userRow.id}
      RETURNING id, full_name, email, phone, country_code, password_hash,
                google_id, avatar_url, role, is_active, created_at, last_login_at
    `;
    const finalRow = updated[0] ?? userRow;

    const rawToken = generateSessionToken();
    const tokenHash = hashSessionToken(rawToken);
    const expiresAt = sessionExpiryDate();

    await sql`
      INSERT INTO sessions (user_id, token_hash, expires_at)
      VALUES (${finalRow.id}, ${tokenHash}, ${expiresAt.toISOString()})
    `;

    await logAudit(
      { id: String(finalRow.id), email: String(finalRow.email) },
      'user.login',
      'user',
      String(finalRow.id),
      'Signed in with email & password'
    );

    setSessionCookie(req, res, rawToken);
    return sendJson(res, 200, { user: toSafeUser(finalRow) });
  } catch (err) {
    if (err instanceof InvalidJsonError) {
      return sendJson(res, 400, {
        error: 'invalid_json',
        message: 'Malformed JSON request body.',
      });
    }
    console.error('Login error:', err);
    return sendJson(res, 500, {
      error: 'server_error',
      message: 'Unable to sign in right now.',
    });
  }
}
