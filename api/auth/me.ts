import {
  type ApiRequest,
  type ApiResponse,
  getAuthenticatedUser,
  isDatabaseConfigured,
  isGoogleOAuthConfigured,
  sendJson,
} from '../_db.js';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'GET') {
    return sendJson(res, 405, { error: 'method_not_allowed' });
  }

  const authConfig = {
    googleEnabled: isGoogleOAuthConfigured(),
    dbConfigured: isDatabaseConfigured(),
  };

  try {
    const user = await getAuthenticatedUser(req);
    return sendJson(res, 200, { user, authConfig });
  } catch (err) {
    if (!authConfig.dbConfigured) {
      return sendJson(res, 200, { user: null, authConfig });
    }
    console.error('Auth me error:', err);
    return sendJson(res, 500, { error: 'server_error', authConfig });
  }
}
