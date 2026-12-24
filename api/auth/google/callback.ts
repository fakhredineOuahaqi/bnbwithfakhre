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

  if (!isGoogleOAuthConfigured()) {
    return redirect(res, '/?auth_error=google_not_configured');
  }

  const origin = getRequestOrigin(req);
  const url = new URL(req.url || '/', origin);

  if (url.searchParams.get('error')) {
    return redirect(res, '/?auth_error=google_cancelled');
  }

  const code = url.searchParams.get('code') || '';
  const state = url.searchParams.get('state') || '';

  if (!code || !state || !stored || !stored.includes('.')) {
    return redirect(res, '/?auth_error=google_state_invalid');
  }

  const sepIdx = stored.indexOf('.');
  const expectedState = stored.slice(0, sepIdx);
  const codeVerifier = stored.slice(sepIdx + 1);

  if (!safeEqual(state, expectedState) || !codeVerifier) {
    return redirect(res, '/?auth_error=google_state_invalid');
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
      return redirect(res, '/?auth_error=google_failed');
    }

    // 2. Fetch verified user profile from Google OpenID Connect userinfo endpoint
    const userRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    const profile = (await userRes.json().catch(() => ({}))) as GoogleUserInfo;

    const googleId = String(profile.sub ?? '').trim();
    const email = String(profile.email ?? '').trim().toLowerCase();
    const emailVerified = profile.email_verified === true;
    const fullName = String(profile.name ?? '').trim() || email.split('@')[0] || 'Menzil User';
    const avatarUrl = String(profile.picture ?? '').trim();

    if (!googleId || !email || !emailVerified) {
      return redirect(res, '/?auth_error=google_unverified');
    }

    // 3. Upsert user in Neon PostgreSQL (link by google_id or verified email)
    await ensureSchema();
    const sql = getSql();

    const existingRows = await sql`
      SELECT id, email, role, is_active, google_id, full_name, avatar_url
      FROM users
      WHERE google_id = ${googleId} OR LOWER(email) = ${email}
      LIMIT 1
    `;

    let userId: string;
    let userEmail = email;
    let isNewUser = false;

    if (existingRows.length > 0) {
      const existing = existingRows[0];
      if (existing.is_active === false) {
        return redirect(res, '/?auth_error=account_disabled');
      }
      userId = String(existing.id);
      userEmail = String(existing.email);
      const nextRole =
        existing.role === 'admin' || isAdminEmail(userEmail) ? 'admin' : 'user';
      const nextAvatar = avatarUrl || String(existing.avatar_url ?? '');
      const nextName = String(existing.full_name ?? '').trim() || fullName;

      await sql`
        UPDATE users
        SET google_id = ${googleId},
            full_name = ${nextName},
            avatar_url = ${nextAvatar},
            role = ${nextRole},
            last_login_at = NOW()
        WHERE id = ${userId}
      `;
    } else {
      isNewUser = true;
      const role = isAdminEmail(email) ? 'admin' : 'user';
      const inserted = await sql`
        INSERT INTO users (full_name, email, phone, country_code, password_hash, google_id, avatar_url, role, last_login_at)
        VALUES (${fullName}, ${email}, '', '+212', 'google_oauth_only', ${googleId}, ${avatarUrl}, ${role}, NOW())
        RETURNING id, email
      `;
      if (!inserted[0]) {
        return redirect(res, '/?auth_error=google_failed');
      }
      userId = String(inserted[0].id);
      userEmail = String(inserted[0].email);
    }

    // 4. Create session and set HttpOnly cookie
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
      isNewUser ? 'Created account via Google OAuth' : 'Signed in via Google OAuth'
    );

    setSessionCookie(req, res, rawToken);
    return redirect(res, '/');
  } catch (err) {
    console.error('Google OAuth callback error:', err);
    return redirect(res, '/?auth_error=google_failed');
  }
}
