import {
  type ApiRequest,
  type ApiResponse,
  enforceCsrf,
  getRequestOrigin,
  getSessionCookie,
  getSql,
  hashSessionToken,
  isGoogleOAuthConfigured,
  logAudit,
  requireAdmin,
  sendJson,
} from '../_db.js';
import { UUID_REGEX } from '../_security.js';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  try {
    const admin = await requireAdmin(req, res);
    if (!admin) return;
    if (!enforceCsrf(req, res)) return;

    const url = new URL(req.url || '/', getRequestOrigin(req));
    const resource = url.searchParams.get('resource') || 'overview';
    const sql = getSql();

    // ----- SESSIONS (via /api/admin/sessions rewrite -> ?resource=sessions) -----
    if (resource === 'sessions') {
      if (req.method === 'GET') {
        const currentRawToken = getSessionCookie(req);
        const currentHash = currentRawToken ? hashSessionToken(currentRawToken) : '';

        const rows = await sql`
          SELECT s.id, s.user_id, s.token_hash, s.created_at, s.expires_at,
                 u.full_name, u.email, u.role
          FROM sessions s
          JOIN users u ON u.id = s.user_id
          ORDER BY s.created_at DESC
          LIMIT 200
        `;

        return sendJson(res, 200, {
          sessions: rows.map((r) => ({
            id: String(r.id),
            userId: String(r.user_id),
            fullName: String(r.full_name),
            email: String(r.email),
            role: r.role === 'admin' ? 'admin' : 'user',
            isCurrent: Boolean(currentHash && r.token_hash === currentHash),
            isExpired: new Date(String(r.expires_at)).getTime() <= Date.now(),
            createdAt:
              r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
            expiresAt:
              r.expires_at instanceof Date ? r.expires_at.toISOString() : String(r.expires_at),
          })),
        });
      }

      if (req.method === 'DELETE') {
        const mode = url.searchParams.get('mode');
        if (mode === 'expired') {
          const deleted = await sql`
            DELETE FROM sessions WHERE expires_at <= NOW() RETURNING id
          `;
          await logAudit(
            { id: admin.id, email: admin.email },
            'admin.purge_expired_sessions',
            'session',
            'expired',
            `Purged ${deleted.length} expired session(s)`
          );
          return sendJson(res, 200, { ok: true, deletedCount: deleted.length });
        }

        const id = url.searchParams.get('id')?.trim() || '';
        if (!UUID_REGEX.test(id)) {
          return sendJson(res, 400, { error: 'invalid_id', message: 'Valid session ID required.' });
        }

        const deleted = await sql`
          DELETE FROM sessions WHERE id = ${id} RETURNING id, user_id
        `;
        if (deleted.length === 0) {
          return sendJson(res, 404, { error: 'not_found' });
        }

        await logAudit(
          { id: admin.id, email: admin.email },
          'admin.revoke_session',
          'session',
          id,
          `Revoked session ${id}`
        );
        return sendJson(res, 200, { ok: true, id });
      }

      return sendJson(res, 405, { error: 'method_not_allowed' });
    }

    // ----- IMMUTABLE AUDIT LOGS (via /api/admin/audit rewrite -> ?resource=audit) -----
    if (resource === 'audit') {
      if (req.method === 'GET') {
        const rows = await sql`
          SELECT id, actor_user_id, actor_email, action, target_type, target_id, details, created_at
          FROM audit_logs
          ORDER BY created_at DESC
          LIMIT 200
        `;
        return sendJson(res, 200, {
          logs: rows.map((row) => ({
            id: String(row.id),
            actorUserId: row.actor_user_id ? String(row.actor_user_id) : null,
            actorEmail: String(row.actor_email ?? ''),
            action: String(row.action),
            targetType: String(row.target_type ?? ''),
            targetId: String(row.target_id ?? ''),
            details: String(row.details ?? ''),
            createdAt:
              row.created_at instanceof Date
                ? row.created_at.toISOString()
                : String(row.created_at),
          })),
        });
      }
      if (req.method === 'DELETE') {
        return sendJson(res, 403, {
          error: 'audit_immutable',
          message: 'Security audit logs are append-only and cannot be deleted.',
        });
      }
      return sendJson(res, 405, { error: 'method_not_allowed' });
    }

    // ----- OVERVIEW -----
    if (req.method !== 'GET') {
      return sendJson(res, 405, { error: 'method_not_allowed' });
    }

    const [statsRows, sessionRows, recentAudit] = await Promise.all([
      sql`
        SELECT
          COUNT(*)::int AS total_users,
          COUNT(*) FILTER (WHERE is_active = TRUE)::int AS active_users,
          COUNT(*) FILTER (WHERE is_active = FALSE)::int AS suspended_users,
          COUNT(*) FILTER (WHERE role = 'admin')::int AS admin_users,
          COUNT(*) FILTER (WHERE google_id IS NOT NULL)::int AS google_users,
          COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '7 days')::int AS new_7d,
          COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '30 days')::int AS new_30d
        FROM users
      `,
      sql`
        SELECT
          COUNT(*) FILTER (WHERE expires_at > NOW())::int AS active_sessions,
          COUNT(*) FILTER (WHERE expires_at <= NOW())::int AS expired_sessions
        FROM sessions
      `,
      sql`
        SELECT id, actor_email, action, target_type, target_id, details, created_at
        FROM audit_logs
        ORDER BY created_at DESC
        LIMIT 15
      `,
    ]);

    const stats = statsRows[0] ?? {};
    const sStats = sessionRows[0] ?? {};

    return sendJson(res, 200, {
      stats: {
        totalUsers: Number(stats.total_users ?? 0),
        activeUsers: Number(stats.active_users ?? 0),
        suspendedUsers: Number(stats.suspended_users ?? 0),
        adminUsers: Number(stats.admin_users ?? 0),
        googleUsers: Number(stats.google_users ?? 0),
        newLast7Days: Number(stats.new_7d ?? 0),
        newLast30Days: Number(stats.new_30d ?? 0),
        activeSessions: Number(sStats.active_sessions ?? 0),
        expiredSessions: Number(sStats.expired_sessions ?? 0),
      },
      config: {
        googleOAuthConfigured: isGoogleOAuthConfigured(),
        adminAllowlistCount: (process.env.ADMIN_EMAILS || '')
          .split(',')
          .map((e) => e.trim())
          .filter(Boolean).length,
      },
      recentAudit: recentAudit.map((row) => ({
        id: String(row.id),
        actorEmail: String(row.actor_email ?? ''),
        action: String(row.action),
        targetType: String(row.target_type ?? ''),
        targetId: String(row.target_id ?? ''),
        details: String(row.details ?? ''),
        createdAt:
          row.created_at instanceof Date
            ? row.created_at.toISOString()
            : String(row.created_at),
      })),
    });
  } catch (err) {
    console.error('Admin overview/sessions/audit error:', err);
    return sendJson(res, 500, { error: 'server_error' });
  }
}
