import {
  type ApiRequest,
  type ApiResponse,
  getSql,
  logAudit,
  requireAdmin,
  sendJson,
} from '../_db.js';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  try {
    const admin = await requireAdmin(req, res);
    if (!admin) return;

    const sql = getSql();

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
      await sql`DELETE FROM audit_logs`;
      await logAudit(
        { id: admin.id, email: admin.email },
        'admin.clear_audit_logs',
        'audit_logs',
        'all',
        'Cleared previous audit log history'
      );
      return sendJson(res, 200, { ok: true });
    }

    return sendJson(res, 405, { error: 'method_not_allowed' });
  } catch (err) {
    console.error('Admin audit error:', err);
    return sendJson(res, 500, { error: 'server_error' });
  }
}
