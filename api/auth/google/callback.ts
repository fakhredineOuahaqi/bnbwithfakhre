import crypto from 'node:crypto';
import {
  type ApiRequest,
  type ApiResponse,
  ensureSchema,
  generateSessionToken,
  getGoogleRedirectUri,
  getRequestOrigin,
  getSql,
  hashSessionToken,
  isAdminEmail,
  isGoogleOAuthConfigured,
  logAudit,
  OAUTH_STATE_COOKIE_NAME,
  parseCookie,
  redirect,
  revokeCurrentSessionIfPresent,
  sendJson,
  sessionExpiryDate,
  setCookie,
  setSessionCookie,
} from '../../_db.js';

interface GoogleTokenResponse {
  access_token?: string;
  id_token?: string;
  error?: string;
}

interface GoogleUserInfo {
  sub?: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  picture?: string;
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'GET') {
    return sendJson(res, 405, { error: 'method_not_allowed' });
  }

  // Always clear short-lived OAuth state cookie
  const stored = parseCookie(req, OAUTH_STATE_COOKIE_NAME);
  setCookie(req, res, OAUTH_STATE_COOKIE_NAME, '', 0);

  const parts = (stored || '').split('.');
  const expectedState = parts[0] || '';
  const codeVerifier = parts[1] || '';
  const intent: 'admin' | 'client' = parts[2] === 'admin' ? 'admin' : 'client';
  const failBase = intent === 'admin' ? '/admin/login' : '/';

  if (!isGoogleOAuthConfigured()) {
    return redirect(res, `${failBase}?auth_error=google_not_configured`);
  }

  const origin = getRequestOrigin(req);
  const url = new URL(req.url || '/', origin);

  if (url.searchParams.get('error')) {
    return redirect(res, `${failBase}?auth_error=google_cancelled`);
  }

  const code = url.searchParams.get('code') || '';
  const state = url.searchParams.get('state') || '';

  if (!code || !state || !expectedState || !codeVerifier) {
    return redirect(res, `${failBase}?auth_error=google_state_invalid`);
  }

  if (!safeEqual(state, expectedState)) {
    return redirect(res, `${failBase}?auth_error=google_state_invalid`);
  }

  try {
    const redirectUri = getGoogleRedirectUri(req);

    // 1. Exchange authorization code + PKCE verifier for access token
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: process.env.GOOGLE_CLIENT_ID!,
        client_secret: process.env.GOOGLE_CLIENT_SECRET!,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
        code_verifier: codeVerifier,
      }).toString(),
    });

    const tokenData = (await tokenRes.json().catch(() => ({}))) as GoogleTokenResponse;
    if (!tokenRes.ok || !tokenData.access_token) {
      console.error('Google token exchange failed:', tokenData.error || tokenRes.status);
      return redirect(res, `${failBase}?auth_error=google_failed`);
    }

    // 2. Fetch verified user profile from Google OpenID Connect userinfo endpoint
    const userRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    const profile = (await userRes.json().catch(() => ({}))) as GoogleUserInfo;

    const googleId = String(profile.sub ?? '').trim();
    const email = String(profile.email ?? '').trim().toLowerCase();
    const emailVerified = profile.email_verified === true;
    const fullName = String(profile.name ?? '').trim() || email.split('@')[0] || 'MarrakechHost User';
    const rawAvatar = String(profile.picture ?? '').trim();
    const avatarUrl = rawAvatar.startsWith('https://') ? rawAvatar.slice(0, 500) : '';

    if (!googleId || !email || !emailVerified) {
      return redirect(res, `${failBase}?auth_error=google_unverified`);
    }

    const allowedAdmin = isAdminEmail(email);

    await ensureSchema();
    const sql = getSql();

    // STRICT: Refuse non-admin Google accounts on the dedicated Admin Sign-In flow without creating any session!
    if (intent === 'admin' && !allowedAdmin) {
      await logAudit(
        { id: null, email },
        'auth.google_admin_denied',
        'user',
        email,
        'Blocked unauthorized Google account on /admin/login'
      );
      return redirect(res, '/admin/login?auth_error=admin_only');
    }

    // 3. Upsert user in Neon PostgreSQL (strictly sync role to allowlist)
    const existingRows = await sql`
      SELECT id, email, role, is_active, google_id, full_name, avatar_url
      FROM users
      WHERE google_id = ${googleId} OR LOWER(email) = ${email}
      LIMIT 1
    `;

    let userId: string;
    let userEmail = email;
    let isNewUser = false;
    const strictRole = allowedAdmin ? 'admin' : 'user';

    if (existingRows.length > 0) {
      const existing = existingRows[0];
      if (existing.is_active === false) {
        return redirect(res, `${failBase}?auth_error=account_disabled`);
      }
      userId = String(existing.id);
      userEmail = String(existing.email);
      const nextAvatar = avatarUrl || String(existing.avatar_url ?? '');
      const nextName = String(existing.full_name ?? '').trim() || fullName;

      await sql`
        UPDATE users
        SET google_id = ${googleId},
            full_name = ${nextName},
            avatar_url = ${nextAvatar},
            role = ${strictRole},
            last_login_at = NOW()
        WHERE id = ${userId}
      `;
    } else {
      isNewUser = true;
      const inserted = await sql`
        INSERT INTO users (full_name, email, phone, country_code, password_hash, google_id, avatar_url, role, last_login_at)
        VALUES (${fullName}, ${email}, '', '+212', 'google_oauth_only', ${googleId}, ${avatarUrl}, ${strictRole}, NOW())
        RETURNING id, email
      `;
      if (!inserted[0]) {
        return redirect(res, `${failBase}?auth_error=google_failed`);
      }
      userId = String(inserted[0].id);
      userEmail = String(inserted[0].email);
    }

    // 4. Create session and set HttpOnly cookie (revoke old cookie first)
    await revokeCurrentSessionIfPresent(req);
    const rawToken = generateSessionToken();
    const tokenHash = hashSessionToken(rawToken);
    const expiresAt = sessionExpiryDate();

    await sql`
      INSERT INTO sessions (user_id, token_hash, expires_at)
      VALUES (${userId}, ${tokenHash}, ${expiresAt.toISOString()})
    `;

    await logAudit(
      { id: userId, email: userEmail },
      isNewUser ? 'user.google_register' : 'user.google_login',
      'user',
      userId,
      intent === 'admin'
        ? 'Admin signed in via Google OAuth (/admin/login)'
        : isNewUser
          ? 'Created client account via Google OAuth'
          : 'Signed in via Google OAuth'
    );

    setSessionCookie(req, res, rawToken);
    return redirect(res, intent === 'admin' ? '/admin' : '/');
  } catch (err) {
    console.error('Google OAuth callback error:', err);
    return redirect(res, `${failBase}?auth_error=google_failed`);
  }
}
