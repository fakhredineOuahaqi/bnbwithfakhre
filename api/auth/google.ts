import crypto from 'node:crypto';
import {
  type ApiRequest,
  type ApiResponse,
  getGoogleRedirectUri,
  isGoogleOAuthConfigured,
  OAUTH_STATE_COOKIE_NAME,
  redirect,
  sendJson,
  setCookie,
} from '../_db.js';

function base64Url(buf: Buffer): string {
  return buf
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'GET') {
    return sendJson(res, 405, { error: 'method_not_allowed' });
  }

  if (!isGoogleOAuthConfigured()) {
    return redirect(res, '/?auth_error=google_not_configured');
  }

  const clientId = process.env.GOOGLE_CLIENT_ID!;
  const redirectUri = getGoogleRedirectUri(req);

  // CSRF state + RFC 7636 PKCE verifier/challenge
  const state = crypto.randomBytes(24).toString('hex');
  const codeVerifier = base64Url(crypto.randomBytes(32));
  const codeChallenge = base64Url(
    crypto.createHash('sha256').update(codeVerifier).digest()
  );

  // Bind state and code verifier in an HttpOnly cookie (10 min expiry)
  setCookie(req, res, OAUTH_STATE_COOKIE_NAME, `${state}.${codeVerifier}`, 600);

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    prompt: 'select_account',
  });

  return redirect(
    res,
    `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`
  );
}
