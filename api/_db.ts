import { neon } from '@neondatabase/serverless';
import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

export interface ApiRequest extends IncomingMessage {
  body?: unknown;
}

export type ApiResponse = ServerResponse<IncomingMessage>;

const SESSION_COOKIE_NAME = 'menzil_session';
export const OAUTH_STATE_COOKIE_NAME = 'menzil_oauth_state';
const SESSION_TTL_DAYS = 30;

export type UserRole = 'user' | 'admin';

export function getSql() {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!url) {
    throw new Error('DATABASE_URL is not configured');
  }
  return neon(url);
}

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL || process.env.POSTGRES_URL);
}

export function isGoogleOAuthConfigured(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

const DEFAULT_OWNER_ADMIN_EMAIL = 'aitouahaqi.fakhereddine@gmail.com';

export function getAllowedAdminEmails(): string[] {
  const raw = process.env.ADMIN_EMAILS || '';
  const parsed = raw
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return parsed.length > 0 ? parsed : [DEFAULT_OWNER_ADMIN_EMAIL];
}

export function isAdminEmail(email: string): boolean {
  const target = email.trim().toLowerCase();
  if (!target) return false;
  return getAllowedAdminEmails().includes(target);
}

let schemaReadyPromise: Promise<void> | null = null;

export async function ensureSchema(): Promise<void> {
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      const sql = getSql();
      await sql`
        CREATE TABLE IF NOT EXISTS users (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          full_name TEXT NOT NULL,
          email TEXT NOT NULL UNIQUE,
          phone TEXT NOT NULL DEFAULT '',
          country_code TEXT NOT NULL DEFAULT '+212',
          password_hash TEXT NOT NULL,
          google_id TEXT UNIQUE,
          avatar_url TEXT NOT NULL DEFAULT '',
          role TEXT NOT NULL DEFAULT 'user',
          is_active BOOLEAN NOT NULL DEFAULT TRUE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          last_login_at TIMESTAMPTZ
        )
      `;
      // Safe additive migrations for existing deployments
      await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS google_id TEXT UNIQUE`;
      await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'user'`;
      await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE`;
      await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ`;

      await sql`
        CREATE TABLE IF NOT EXISTS sessions (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          token_hash TEXT NOT NULL UNIQUE,
          expires_at TIMESTAMPTZ NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS audit_logs (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
          actor_email TEXT NOT NULL DEFAULT '',
          action TEXT NOT NULL,
          target_type TEXT NOT NULL DEFAULT '',
          target_id TEXT NOT NULL DEFAULT '',
          details TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS idx_sessions_token_hash ON sessions(token_hash)
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS idx_users_email_lower ON users(LOWER(email))
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at DESC)
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS client_reservations (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          user_email TEXT NOT NULL DEFAULT '',
          user_name TEXT NOT NULL DEFAULT '',
          property_id TEXT NOT NULL,
          property_name TEXT NOT NULL,
          reservation_type TEXT NOT NULL DEFAULT 'viewing',
          check_in TEXT NOT NULL,
          check_out TEXT NOT NULL DEFAULT '',
          guests INT NOT NULL DEFAULT 1,
          amount_mad INT NOT NULL DEFAULT 0,
          status TEXT NOT NULL DEFAULT 'pending',
          notes TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS client_tickets (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          user_email TEXT NOT NULL DEFAULT '',
          property_name TEXT NOT NULL DEFAULT '',
          category TEXT NOT NULL DEFAULT 'general',
          title TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          priority TEXT NOT NULL DEFAULT 'medium',
          allow_entry BOOLEAN NOT NULL DEFAULT TRUE,
          status TEXT NOT NULL DEFAULT 'submitted',
          rating INT,
          admin_note TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS client_messages (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          sender_role TEXT NOT NULL DEFAULT 'client',
          sender_name TEXT NOT NULL DEFAULT '',
          topic TEXT NOT NULL DEFAULT 'general',
          body TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS idx_client_res_user ON client_reservations(user_id, created_at DESC)
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS idx_client_tkt_user ON client_tickets(user_id, created_at DESC)
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS idx_client_msg_user ON client_messages(user_id, created_at ASC)
      `;
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  return schemaReadyPromise;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function parseCookie(req: ApiRequest, name: string): string | null {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

export function getSessionCookie(req: ApiRequest): string | null {
  return parseCookie(req, SESSION_COOKIE_NAME);
}

function isSecureRequest(req: ApiRequest): boolean {
  const proto = (req.headers['x-forwarded-proto'] as string) || '';
  return proto === 'https' || process.env.NODE_ENV === 'production';
}

export function appendSetCookie(res: ApiResponse, cookie: string): void {
  const existing = res.getHeader('Set-Cookie');
  if (!existing) {
    res.setHeader('Set-Cookie', cookie);
  } else if (Array.isArray(existing)) {
    res.setHeader('Set-Cookie', [...existing, cookie]);
  } else {
    res.setHeader('Set-Cookie', [String(existing), cookie]);
  }
}

export function setCookie(
  req: ApiRequest,
  res: ApiResponse,
  name: string,
  value: string,
  maxAgeSeconds: number
): void {
  const cookie = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`,
    ...(isSecureRequest(req) ? ['Secure'] : []),
  ].join('; ');
  appendSetCookie(res, cookie);
}

export function setSessionCookie(req: ApiRequest, res: ApiResponse, token: string): void {
  setCookie(req, res, SESSION_COOKIE_NAME, token, SESSION_TTL_DAYS * 24 * 60 * 60);
}

export function clearSessionCookie(req: ApiRequest, res: ApiResponse): void {
  setCookie(req, res, SESSION_COOKIE_NAME, '', 0);
}

export function getRequestOrigin(req: ApiRequest): string {
  const host =
    (req.headers['x-forwarded-host'] as string) ||
    req.headers.host ||
    'localhost:5173';
  const protoHeader = (req.headers['x-forwarded-proto'] as string) || '';
  const proto = protoHeader
    ? protoHeader.split(',')[0].trim()
    : host.startsWith('localhost') || host.startsWith('127.0.0.1')
      ? 'http'
      : 'https';
  return `${proto}://${host}`;
}

export function getGoogleRedirectUri(req: ApiRequest): string {
  const explicit = process.env.GOOGLE_REDIRECT_URI?.trim();
  if (explicit) return explicit;
  return `${getRequestOrigin(req)}/api/auth/google/callback`;
}

export class InvalidJsonError extends Error {
  constructor() {
    super('Invalid JSON body');
    this.name = 'InvalidJsonError';
  }
}

export async function readJsonBody<T = Record<string, unknown>>(req: ApiRequest): Promise<T> {
  try {
    if (req.body && typeof req.body === 'object') {
      return req.body as T;
    }
    if (typeof req.body === 'string') {
      return JSON.parse(req.body || '{}') as T;
    }
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const raw = Buffer.concat(chunks).toString('utf8');
    return (raw ? JSON.parse(raw) : {}) as T;
  } catch {
    throw new InvalidJsonError();
  }
}

export function sendJson(res: ApiResponse, statusCode: number, data: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}

export function redirect(res: ApiResponse, location: string): void {
  res.statusCode = 302;
  res.setHeader('Location', location);
  res.setHeader('Cache-Control', 'no-store');
  res.end();
}

export interface SafeUser {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  countryCode: string;
  role: UserRole;
  avatarUrl: string;
  isActive: boolean;
  authProvider: 'google' | 'password' | 'both';
  createdAt: string;
  lastLoginAt: string | null;
}

export function toSafeUser(row: Record<string, unknown>): SafeUser {
  const hasGoogle = Boolean(row.google_id);
  const passwordHash = typeof row.password_hash === 'string' ? row.password_hash : '';
  const hasPassword = passwordHash.includes(':');
  const authProvider: SafeUser['authProvider'] =
    hasGoogle && hasPassword ? 'both' : hasGoogle ? 'google' : 'password';

  const email = String(row.email).trim().toLowerCase();
  const effectiveRole: UserRole =
    row.role === 'admin' && isAdminEmail(email) ? 'admin' : 'user';

  return {
    id: String(row.id),
    fullName: String(row.full_name),
    email: String(row.email),
    phone: String(row.phone ?? ''),
    countryCode: String(row.country_code ?? '+212'),
    role: effectiveRole,
    avatarUrl: String(row.avatar_url ?? ''),
    isActive: row.is_active === undefined ? true : Boolean(row.is_active),
    authProvider,
    createdAt:
      row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    lastLoginAt: row.last_login_at
      ? row.last_login_at instanceof Date
        ? row.last_login_at.toISOString()
        : String(row.last_login_at)
      : null,
  };
}

export function sessionExpiryDate(): Date {
  return new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);
}

export async function getAuthenticatedUser(req: ApiRequest): Promise<SafeUser | null> {
  const rawToken = getSessionCookie(req);
  if (!rawToken) return null;

  await ensureSchema();
  const sql = getSql();
  const tokenHash = hashSessionToken(rawToken);

  const rows = await sql`
    SELECT u.id, u.full_name, u.email, u.phone, u.country_code, u.password_hash,
           u.google_id, u.avatar_url, u.role, u.is_active, u.created_at, u.last_login_at
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ${tokenHash} AND s.expires_at > NOW()
    LIMIT 1
  `;
  const row = rows[0];
  if (!row) return null;
  if (row.is_active === false) return null;

  // Strictly sync DB role to allowlist (promotes owner, demotes anyone else)
  const email = String(row.email);
  const expectedRole: UserRole = isAdminEmail(email) ? 'admin' : 'user';
  if (row.role !== expectedRole) {
    await sql`UPDATE users SET role = ${expectedRole} WHERE id = ${row.id}`;
    row.role = expectedRole;
  }

  return toSafeUser(row);
}

export async function requireAdmin(
  req: ApiRequest,
  res: ApiResponse
): Promise<SafeUser | null> {
  const user = await getAuthenticatedUser(req);
  if (!user) {
    sendJson(res, 401, {
      error: 'unauthorized',
      message: 'Authentication required.',
    });
    return null;
  }
  if (user.role !== 'admin' || !isAdminEmail(user.email)) {
    sendJson(res, 403, {
      error: 'forbidden',
      message: 'Access restricted to the authorized administrator account.',
    });
    return null;
  }
  return user;
}

export async function logAudit(
  actor: { id: string | null; email: string },
  action: string,
  targetType: string,
  targetId: string,
  details: string
): Promise<void> {
  try {
    const sql = getSql();
    await sql`
      INSERT INTO audit_logs (actor_user_id, actor_email, action, target_type, target_id, details)
      VALUES (${actor.id}, ${actor.email}, ${action}, ${targetType}, ${targetId}, ${details})
    `;
  } catch (err) {
    console.error('Audit log write failed:', err);
  }
}

export function isPgUniqueViolation(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  return (err as { code?: string }).code === '23505';
}
