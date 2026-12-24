import {
  type ApiRequest,
  type ApiResponse,
  burnDummyPasswordCheck,
  enforceCsrf,
  enforceRateLimit,
  ensureSchema,
  generateSessionToken,
  getSql,
  hashSessionToken,
  InvalidJsonError,
  isAdminEmail,
  logAudit,
  PayloadTooLargeError,
  readJsonBody,
  revokeCurrentSessionIfPresent,
  sendJson,
  sessionExpiryDate,
  setSessionCookie,
  toSafeUser,
  verifyPassword,
} from '../_db.js';
import { getClientIp, sanitizeText } from '../_security.js';

interface LoginBody {
  email?: string;
  password?: string;
  adminOnly?: boolean;
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'method_not_allowed' });
  }
  if (!enforceCsrf(req, res)) return;

  const ip = getClientIp(req);
  if (!(await enforceRateLimit(req, res, 'auth:login:ip', ip, 12, 900))) return;

  try {
    const body = await readJsonBody<LoginBody>(req, 16 * 1024);
    const email = sanitizeText(body.email, 254).toLowerCase();
    const password = typeof body.password === 'string' ? body.password.slice(0, 128) : '';

    if (!email || !password) {
      return sendJson(res, 400, {
        error: 'missing_credentials',
        message: 'Email and password are required.',
      });
    }

    if (!(await enforceRateLimit(req, res, 'auth:login:email', email, 8, 900))) return;

    await ensureSchema();
    const sql = getSql();

    const rows = await sql`
      SELECT id, full_name, email, phone, country_code, password_hash,
             (password_hash LIKE '%:%') AS has_password,
             (google_id IS NOT NULL) AS has_google,
             avatar_url, role, is_active, created_at, last_login_at
      FROM users
      WHERE LOWER(email) = ${email}
      LIMIT 1
    `;
    const userRow = rows[0];

    if (!userRow) {
      burnDummyPasswordCheck(password);
      return sendJson(res, 401, {
        error: 'invalid_credentials',
        message: 'Invalid email or password.',
      });
    }

    const passwordValid = verifyPassword(password, String(userRow.password_hash ?? ''));
    if (!passwordValid) {
      await logAudit(
        { id: String(userRow.id), email },
        'auth.login_failed',
        'user',
        String(userRow.id),
        `Failed password attempt from ${ip}`
      );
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
      RETURNING id, full_name, email, phone, country_code,
                (password_hash LIKE '%:%') AS has_password,
                (google_id IS NOT NULL) AS has_google,
                avatar_url, role, is_active, created_at, last_login_at
    `;
    const finalRow = updated[0] ?? userRow;

    // Session fixation protection: revoke prior session cookie if present before minting a fresh token
    await revokeCurrentSessionIfPresent(req);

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
    if (err instanceof PayloadTooLargeError) {
      return sendJson(res, 413, { error: 'payload_too_large' });
    }
    if (err instanceof InvalidJsonError) {
      return sendJson(res, 400, { error: 'invalid_json', message: 'Malformed JSON request body.' });
    }
    console.error('Login error:', err);
    return sendJson(res, 500, { error: 'server_error', message: 'Unable to sign in right now.' });
  }
}
