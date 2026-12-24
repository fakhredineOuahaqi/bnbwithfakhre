import {
  type ApiRequest,
  type ApiResponse,
  ensureSchema,
  generateSessionToken,
  getSql,
  hashPassword,
  hashSessionToken,
  InvalidJsonError,
  isAdminEmail,
  isPgUniqueViolation,
  logAudit,
  readJsonBody,
  sendJson,
  sessionExpiryDate,
  setSessionCookie,
  toSafeUser,
} from '../_db.js';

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

  try {
    const body = await readJsonBody<RegisterBody>(req);
    const fullName = String(body.fullName ?? '').trim();
    const email = String(body.email ?? '').trim().toLowerCase();
    const phone = String(body.phone ?? '').trim();
    const countryCode = String(body.countryCode ?? '+212').trim();
    const password = String(body.password ?? '');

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
      !/\d/.test(password) ||
      !/[a-z]/.test(password) ||
      !/[A-Z]/.test(password)
    ) {
      return sendJson(res, 400, {
        error: 'weak_password',
        message: 'Password must be at least 8 characters with uppercase, lowercase, and a number.',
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

    const passwordHash = hashPassword(password);
    const role = isAdminEmail(email) ? 'admin' : 'user';
    const inserted = await sql`
      INSERT INTO users (full_name, email, phone, country_code, password_hash, role, last_login_at)
      VALUES (${fullName}, ${email}, ${phone}, ${countryCode}, ${passwordHash}, ${role}, NOW())
      RETURNING id, full_name, email, phone, country_code, password_hash,
                google_id, avatar_url, role, is_active, created_at, last_login_at
    `;
    const userRow = inserted[0];
    if (!userRow) {
      return sendJson(res, 500, { error: 'create_failed' });
    }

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
      `Registered new ${role} account`
    );

    setSessionCookie(req, res, rawToken);
    return sendJson(res, 201, { user: toSafeUser(userRow) });
  } catch (err) {
    if (err instanceof InvalidJsonError) {
      return sendJson(res, 400, {
        error: 'invalid_json',
        message: 'Malformed JSON request body.',
      });
    }
    if (isPgUniqueViolation(err)) {
      return sendJson(res, 409, {
        error: 'email_exists',
        message: 'An account with this email already exists.',
      });
    }
    console.error('Register error:', err);
    return sendJson(res, 500, {
      error: 'server_error',
      message: 'Unable to create account right now.',
    });
  }
}
