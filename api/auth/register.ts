import {
  type ApiRequest,
  type ApiResponse,
  enforceCsrf,
  enforceRateLimit,
  ensureSchema,
  generateSessionToken,
  getSql,
  hashPassword,
  hashSessionToken,
  InvalidJsonError,
  isPgUniqueViolation,
  logAudit,
  PayloadTooLargeError,
  readJsonBody,
  revokeCurrentSessionIfPresent,
  sendJson,
  sessionExpiryDate,
  setSessionCookie,
  toSafeUser,
} from '../_db.js';
import { getClientIp, sanitizeText } from '../_security.js';

interface RegisterBody {
  fullName?: string;
  email?: string;
  phone?: string;
  countryCode?: string;
  password?: string;
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'method_not_allowed' });
  }
  if (!enforceCsrf(req, res)) return;

  const ip = getClientIp(req);
  if (!(await enforceRateLimit(req, res, 'auth:register:ip', ip, 6, 900))) return;

  try {
    const body = await readJsonBody<RegisterBody>(req, 16 * 1024);
    const fullName = sanitizeText(body.fullName, 120);
    const email = sanitizeText(body.email, 254).toLowerCase();
    const phone = sanitizeText(body.phone, 32);
    const rawCountryCode = sanitizeText(body.countryCode, 8) || '+212';
    const countryCode = /^\+\d{1,4}$/.test(rawCountryCode) ? rawCountryCode : '+212';
    const password = typeof body.password === 'string' ? body.password : '';

    if (fullName.length < 2) {
      return sendJson(res, 400, {
        error: 'invalid_name',
        message: 'Please enter your full name.',
      });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return sendJson(res, 400, {
        error: 'invalid_email',
        message: 'Please enter a valid email address.',
      });
    }
    if (
      password.length < 8 ||
      password.length > 128 ||
      !/\d/.test(password) ||
      !/[a-z]/.test(password) ||
      !/[A-Z]/.test(password)
    ) {
      return sendJson(res, 400, {
        error: 'weak_password',
        message: 'Password must be 8-128 characters with uppercase, lowercase, and a number.',
      });
    }

    await ensureSchema();
    const sql = getSql();

    const existing = await sql`
      SELECT id FROM users WHERE LOWER(email) = ${email} LIMIT 1
    `;
    if (existing.length > 0) {
      return sendJson(res, 409, {
        error: 'email_exists',
        message: 'An account with this email already exists.',
      });
    }

    // Never grant admin role during unverified self-registration (admin requires ADMIN_EMAILS + verified login/OAuth)
    const passwordHash = hashPassword(password);
    const inserted = await sql`
      INSERT INTO users (full_name, email, phone, country_code, password_hash, role, last_login_at)
      VALUES (${fullName}, ${email}, ${phone}, ${countryCode}, ${passwordHash}, 'user', NOW())
      RETURNING id, full_name, email, phone, country_code,
                (password_hash LIKE '%:%') AS has_password,
                (google_id IS NOT NULL) AS has_google,
                avatar_url, role, is_active, created_at, last_login_at
    `;
    const userRow = inserted[0];
    if (!userRow) {
      return sendJson(res, 500, { error: 'create_failed' });
    }

    await revokeCurrentSessionIfPresent(req);

    const rawToken = generateSessionToken();
    const tokenHash = hashSessionToken(rawToken);
    const expiresAt = sessionExpiryDate();

    await sql`
      INSERT INTO sessions (user_id, token_hash, expires_at)
      VALUES (${userRow.id}, ${tokenHash}, ${expiresAt.toISOString()})
    `;

    await logAudit(
      { id: String(userRow.id), email: String(userRow.email) },
      'user.register',
      'user',
      String(userRow.id),
      'Registered new client account'
    );

    setSessionCookie(req, res, rawToken);
    return sendJson(res, 201, { user: toSafeUser(userRow) });
  } catch (err) {
    if (err instanceof PayloadTooLargeError) {
      return sendJson(res, 413, { error: 'payload_too_large' });
    }
    if (err instanceof InvalidJsonError) {
      return sendJson(res, 400, { error: 'invalid_json', message: 'Malformed JSON request body.' });
    }
    if (isPgUniqueViolation(err)) {
      return sendJson(res, 409, {
        error: 'email_exists',
        message: 'An account with this email already exists.',
      });
    }
    console.error('Register error:', err);
    return sendJson(res, 500, { error: 'server_error', message: 'Unable to create account right now.' });
  }
}
