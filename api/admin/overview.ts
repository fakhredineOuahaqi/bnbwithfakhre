import {
  type ApiRequest,
  type ApiResponse,
  getSql,
  isGoogleOAuthConfigured,
  requireAdmin,
  sendJson,
} from '../_db.js';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'GET') {
    return sendJson(res, 405, { error: 'method_not_allowed' });
  }

  try {
    const admin = await requireAdmin(req, res);
    if (!admin) return;

    const sql = getSql();

    const statsRows = await sql`
      SELECT
        COUNT(*)::int AS total_users,
        COUNT(*) FILTER (WHERE is_active = TRUE)::int AS active_users,
        COUNT(*) FILTER (WHERE is_active = FALSE)::int AS suspended_users,
        COUNT(*) FILTER (WHERE role = 'admin')::int AS admin_users,
        COUNT(*) FILTER (WHERE google_id IS NOT NULL)::int AS google_users,
        COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '7 days')::int AS new_7d,
        COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '30 days')::int AS new_30d
      FROM users
    `;

    const sessionRows = await sql`
      SELECT
        COUNT(*) FILTER (WHERE expires_at > NOW())::int AS active_sessions,
        COUNT(*) FILTER (WHERE expires_at <= NOW())::int AS expired_sessions
      FROM sessions
    `;

    const recentAudit = await sql`
      SELECT id, actor_email, action, target_type, target_id, details, created_at
      FROM audit_logs
      ORDER BY created_at DESC
      LIMIT 15
    `;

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
    console.error('Admin overview error:', err);
    return sendJson(res, 500, { error: 'server_error' });
  }
}
