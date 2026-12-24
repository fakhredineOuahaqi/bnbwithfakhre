import crypto from 'node:crypto';
import {
  type ApiRequest,
  type ApiResponse,
  enforceRateLimit,
  getGoogleRedirectUri,
  getRequestOrigin,
  isGoogleOAuthConfigured,
  OAUTH_STATE_COOKIE_NAME,
  redirect,
  sendJson,
  setCookie,
} from '../_db.js';
import { getClientIp } from '../_security.js';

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

  const ip = getClientIp(req);
  if (!(await enforceRateLimit(req, res, 'auth:google:ip', ip, 20, 900))) return;

  const origin = getRequestOrigin(req);
  const url = new URL(req.url || '/', origin);
  const intent: 'admin' | 'client' =
    url.searchParams.get('intent') === 'admin' ? 'admin' : 'client';
  const failBase = intent === 'admin' ? '/admin/login' : '/';

  if (!isGoogleOAuthConfigured()) {
    return redirect(res, `${failBase}?auth_error=google_not_configured`);
  }

  const clientId = process.env.GOOGLE_CLIENT_ID!;
  const redirectUri = getGoogleRedirectUri(req);

  const state = crypto.randomBytes(24).toString('hex');
  const codeVerifier = base64Url(crypto.randomBytes(32));
  const codeChallenge = base64Url(
    crypto.createHash('sha256').update(codeVerifier).digest()
  );

  setCookie(
    req,
    res,
    OAUTH_STATE_COOKIE_NAME,
    `${state}.${codeVerifier}.${intent}`,
    600
  );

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
