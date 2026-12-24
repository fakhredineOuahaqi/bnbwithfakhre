import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  KeyRound,
  RefreshCw,
  Search,
  Shield,
  ShieldOff,
  Trash2,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react';
import type { AuthUser, Language } from '../types';
import { formatDate } from '../utils/currency';

interface AdminUserRow extends AuthUser {
  activeSessions: number;
}

interface AdminSessionRow {
  id: string;
  userId: string;
  fullName: string;
  email: string;
  role: 'user' | 'admin';
  isCurrent: boolean;
  isExpired: boolean;
  createdAt: string;
  expiresAt: string;
}

interface AdminAuditRow {
  id: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
  createdAt: string;
}

interface AdminOverviewData {
  stats: {
    totalUsers: number;
    activeUsers: number;
    suspendedUsers: number;
    adminUsers: number;
    googleUsers: number;
    newLast7Days: number;
    newLast30Days: number;
    activeSessions: number;
    expiredSessions: number;
  };
  config: {
    googleOAuthConfigured: boolean;
    adminAllowlistCount: number;
  };
}

interface AdminUsersPanelProps {
  language: Language;
  currentUser: AuthUser;
}

export const AdminUsersPanel: React.FC<AdminUsersPanelProps> = ({
  language,
  currentUser,
}) => {
  const fr = language === 'fr';
  const [section, setSection] = useState<'users' | 'sessions' | 'audit'>('users');
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [sessions, setSessions] = useState<AdminSessionRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'admin' | 'user'>('all');

  const isAdmin = currentUser.role === 'admin';

  const loadAll = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    setFeedback(null);
    try {
      const [ovRes, uRes, sRes, aRes] = await Promise.all([
        fetch('/api/admin/overview', { credentials: 'same-origin' }),
        fetch('/api/admin/users', { credentials: 'same-origin' }),
        fetch('/api/admin/sessions', { credentials: 'same-origin' }),
        fetch('/api/admin/audit', { credentials: 'same-origin' }),
      ]);

      if (!ovRes.ok) {
        const errData = await ovRes.json().catch(() => ({}));
        setFeedback({
          kind: 'err',
          text: errData.message || `HTTP ${ovRes.status}`,
        });
        setLoading(false);
        return;
      }

      const [ovData, uData, sData, aData] = await Promise.all([
        ovRes.json(),
        uRes.json(),
        sRes.json(),
        aRes.json(),
      ]);

      setOverview(ovData);
      setUsers(Array.isArray(uData.users) ? uData.users : []);
      setSessions(Array.isArray(sData.sessions) ? sData.sessions : []);
      setAuditLogs(Array.isArray(aData.logs) ? aData.logs : []);
    } catch {
      setFeedback({
        kind: 'err',
        text: fr
          ? 'Impossible de contacter les endpoints /api/admin/*.'
          : 'Failed to reach /api/admin/* endpoints.',
      });
    } finally {
      setLoading(false);
    }
  }, [isAdmin, fr]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const patchUser = async (payload: Record<string, unknown>, successMsg: string) => {
    setFeedback(null);
    const res = await fetch('/api/admin/users', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setFeedback({ kind: 'err', text: data.message || data.error || 'Error' });
      return;
    }
    setFeedback({ kind: 'ok', text: successMsg });
    await loadAll();
  };

  const deleteUser = async (user: AdminUserRow) => {
    const confirmed = window.confirm(
      fr
        ? `Supprimer définitivement le compte ${user.email} et toutes ses sessions ?`
        : `Permanently delete ${user.email} and all their sessions?`
    );
    if (!confirmed) return;
    setFeedback(null);
    const res = await fetch(`/api/admin/users?id=${encodeURIComponent(user.id)}`, {
      method: 'DELETE',
      credentials: 'same-origin',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setFeedback({ kind: 'err', text: data.message || data.error || 'Error' });
      return;
    }
    setFeedback({
      kind: 'ok',
      text: fr ? `Compte ${user.email} supprimé.` : `Deleted ${user.email}.`,
    });
    await loadAll();
  };

  const revokeSession = async (id: string) => {
    setFeedback(null);
    const res = await fetch(`/api/admin/sessions?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
      credentials: 'same-origin',
    });
    if (!res.ok) {
      setFeedback({ kind: 'err', text: fr ? 'Échec révocation session.' : 'Failed to revoke session.' });
      return;
    }
    setFeedback({ kind: 'ok', text: fr ? 'Session révoquée.' : 'Session revoked.' });
    await loadAll();
  };

  const purgeExpired = async () => {
    const res = await fetch('/api/admin/sessions?mode=expired', {
      method: 'DELETE',
      credentials: 'same-origin',
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      setFeedback({
        kind: 'ok',
        text: fr
          ? `${data.deletedCount ?? 0} session(s) expirée(s) purgée(s).`
          : `Purged ${data.deletedCount ?? 0} expired session(s).`,
      });
      await loadAll();
    }
  };

  const clearAudit = async () => {
    if (!window.confirm(fr ? 'Vider l’historique d’audit DB ?' : 'Clear Postgres audit log history?')) {
      return;
    }
    const res = await fetch('/api/admin/audit', {
      method: 'DELETE',
      credentials: 'same-origin',
    });
    if (res.ok) {
      setFeedback({ kind: 'ok', text: fr ? 'Journal d’audit réinitialisé.' : 'Audit log cleared.' });
      await loadAll();
    }
  };

  if (!isAdmin) {
    return (
      <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span className="kpi-icon warning">
            <Shield size={18} />
          </span>
          <div>
            <h3 style={{ margin: 0, fontSize: 16 }}>
              {fr
                ? 'Accès administrateur PostgreSQL requis'
                : 'PostgreSQL Administrator Role Required'}
            </h3>
            <p style={{ margin: '2px 0 0', color: 'var(--text-secondary)', fontSize: 13 }}>
              {fr
                ? `Votre compte (${currentUser.email}) a actuellement le rôle "user". Les endpoints /api/admin/* sont strictement protégés.`
                : `Your account (${currentUser.email}) currently has role "user". /api/admin/* endpoints are strictly protected.`}
            </p>
          </div>
        </div>

        <div className="admin-code-box">
          <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 6 }}>
            {fr ? 'OPTION 1 — Variable d’environnement (.env.local / Vercel)' : 'OPTION 1 — Environment Variable (.env.local / Vercel)'}
          </div>
          <code>{`ADMIN_EMAILS=${currentUser.email}`}</code>
          <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', margin: '12px 0 6px' }}>
            {fr ? 'OPTION 2 — SQL direct dans Neon Console' : 'OPTION 2 — Direct SQL in Neon Console'}
          </div>
          <code>{`UPDATE users SET role = 'admin' WHERE LOWER(email) = '${currentUser.email.toLowerCase()}';`}</code>
        </div>
      </div>
    );
  }

  const filteredUsers = users.filter((u) => {
    if (roleFilter !== 'all' && u.role !== roleFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return `${u.fullName} ${u.email} ${u.phone} ${u.authProvider ?? ''}`
      .toLowerCase()
      .includes(q);
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Live DB KPIs */}
      <div className="kpi-grid" style={{ marginBottom: 0 }}>
        <div className="kpi-card">
          <span className="kpi-label">{fr ? 'Utilisateurs totaux' : 'Total Users'}</span>
          <div className="kpi-value num">{overview?.stats.totalUsers ?? '—'}</div>
          <div className="kpi-meta">
            <span>+{overview?.stats.newLast7Days ?? 0} (7j)</span>
            <span>+{overview?.stats.newLast30Days ?? 0} (30j)</span>
          </div>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">{fr ? 'Actifs / Suspendus' : 'Active / Suspended'}</span>
          <div className="kpi-value num">
            {overview?.stats.activeUsers ?? '—'}{' '}
            <span style={{ fontSize: 14, color: 'var(--danger)' }}>
              / {overview?.stats.suspendedUsers ?? 0}
            </span>
          </div>
          <div className="kpi-meta">
            <span>{overview?.stats.adminUsers ?? 0} admin(s)</span>
          </div>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">{fr ? 'Comptes Google OAuth' : 'Google OAuth Users'}</span>
          <div className="kpi-value num">{overview?.stats.googleUsers ?? '—'}</div>
          <div className="kpi-meta">
            <span
              className={`badge ${
                overview?.config.googleOAuthConfigured ? 'badge-success' : 'badge-warning'
              }`}
            >
              {overview?.config.googleOAuthConfigured
                ? fr
                  ? 'Google OAuth actif'
                  : 'Google OAuth active'
                : fr
                  ? 'Non configuré'
                  : 'Not configured'}
            </span>
          </div>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">{fr ? 'Sessions actives' : 'Active Sessions'}</span>
          <div className="kpi-value num">{overview?.stats.activeSessions ?? '—'}</div>
          <div className="kpi-meta">
            <span>
              {overview?.stats.expiredSessions ?? 0}{' '}
              {fr ? 'expirée(s)' : 'expired'}
            </span>
          </div>
        </div>
      </div>

      {feedback && (
        <div
          className={`admin-banner ${feedback.kind === 'ok' ? 'ok' : 'err'}`}
          role="status"
        >
          {feedback.kind === 'ok' && <CheckCircle2 size={15} />}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Sub-navigation */}
      <div className="toolbar" style={{ marginBottom: 0 }}>
        <div className="tabs-bar" style={{ marginBottom: 0 }}>
          <button
            type="button"
            className={`tab-btn ${section === 'users' ? 'active' : ''}`}
            onClick={() => setSection('users')}
          >
            <Users size={14} />
            <span>
              {fr ? 'Utilisateurs' : 'Users'} ({users.length})
            </span>
          </button>
          <button
            type="button"
            className={`tab-btn ${section === 'sessions' ? 'active' : ''}`}
            onClick={() => setSection('sessions')}
          >
            <KeyRound size={14} />
            <span>
              {fr ? 'Sessions' : 'Sessions'} ({sessions.length})
            </span>
          </button>
          <button
            type="button"
            className={`tab-btn ${section === 'audit' ? 'active' : ''}`}
            onClick={() => setSection('audit')}
          >
            <Shield size={14} />
            <span>
              {fr ? 'Audit DB' : 'DB Audit'} ({auditLogs.length})
            </span>
          </button>
        </div>

        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => void loadAll()}
          disabled={loading}
        >
          <RefreshCw size={13} />
          <span>{loading ? '...' : fr ? 'Actualiser' : 'Refresh'}</span>
        </button>
      </div>

      {section === 'users' && (
        <div className="card">
          <div className="card-pad" style={{ paddingBottom: 12, display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <div className="search-box">
              <Search size={15} />
              <input
                type="text"
                className="search-input"
                placeholder={fr ? 'Chercher email, nom, provider...' : 'Search email, name, provider...'}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div className="segmented">
              {(['all', 'admin', 'user'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  className={roleFilter === r ? 'active' : ''}
                  onClick={() => setRoleFilter(r)}
                >
                  {r.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{fr ? 'Utilisateur' : 'User'}</th>
                  <th>{fr ? 'Rôle' : 'Role'}</th>
                  <th>{fr ? 'Auth' : 'Provider'}</th>
                  <th>{fr ? 'Statut' : 'Status'}</th>
                  <th className="text-right">{fr ? 'Sessions' : 'Sessions'}</th>
                  <th>{fr ? 'Dernière connexion' : 'Last Login'}</th>
                  <th className="text-right">{fr ? 'Actions' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((u) => {
                  const isSelf = u.id === currentUser.id;
                  return (
                    <tr key={u.id}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                          {u.avatarUrl ? (
                            <img
                              src={u.avatarUrl}
                              alt={u.fullName}
                              style={{ width: 28, height: 28, borderRadius: '50%', objectFit: 'cover' }}
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            <div className="landlord-avatar" style={{ width: 28, height: 28, fontSize: 11 }}>
                              {u.fullName.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <div>
                            <div style={{ fontWeight: 600 }}>
                              {u.fullName} {isSelf && <span className="badge badge-info">YOU</span>}
                            </div>
                            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                              {u.email}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className={`badge ${u.role === 'admin' ? 'badge-danger' : 'badge-neutral'}`}>
                          {u.role?.toUpperCase()}
                        </span>
                      </td>
                      <td>
                        <span className="badge badge-info">
                          {u.authProvider ?? 'password'}
                        </span>
                      </td>
                      <td>
                        <span className={`badge ${u.isActive !== false ? 'badge-success' : 'badge-danger'}`}>
                          {u.isActive !== false
                            ? fr
                              ? 'Actif'
                              : 'Active'
                            : fr
                              ? 'Suspendu'
                              : 'Suspended'}
                        </span>
                      </td>
                      <td className="text-right num">{u.activeSessions}</td>
                      <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        {formatDate(u.lastLoginAt ?? u.createdAt, language)}
                      </td>
                      <td className="text-right" style={{ whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'inline-flex', gap: 5 }}>
                          {!isSelf && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              title={u.role === 'admin' ? 'Demote to user' : 'Promote to admin'}
                              onClick={() =>
                                void patchUser(
                                  { id: u.id, role: u.role === 'admin' ? 'user' : 'admin' },
                                  `Updated role for ${u.email}`
                                )
                              }
                            >
                              {u.role === 'admin' ? <ShieldOff size={13} /> : <Shield size={13} />}
                            </button>
                          )}
                          {!isSelf && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              title={u.isActive !== false ? 'Suspend user' : 'Reactivate user'}
                              onClick={() =>
                                void patchUser(
                                  { id: u.id, isActive: u.isActive === false },
                                  `Updated status for ${u.email}`
                                )
                              }
                            >
                              {u.isActive !== false ? <UserX size={13} /> : <UserCheck size={13} />}
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            title="Revoke all sessions"
                            onClick={() =>
                              void patchUser(
                                { id: u.id, action: 'revoke_sessions' },
                                `Revoked sessions for ${u.email}`
                              )
                            }
                          >
                            <KeyRound size={13} />
                          </button>
                          {!isSelf && (
                            <button
                              type="button"
                              className="btn btn-danger-soft btn-sm"
                              title="Delete user"
                              onClick={() => void deleteUser(u)}
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {section === 'sessions' && (
        <div className="card">
          <div className="card-pad" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 className="card-title">{fr ? 'Sessions PostgreSQL' : 'PostgreSQL Sessions'}</h3>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void purgeExpired()}>
              <Trash2 size={13} />
              <span>{fr ? 'Purger expirées' : 'Purge expired'}</span>
            </button>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{fr ? 'Utilisateur' : 'User'}</th>
                  <th>{fr ? 'Statut' : 'Status'}</th>
                  <th>{fr ? 'Créée le' : 'Created'}</th>
                  <th>{fr ? 'Expire le' : 'Expires'}</th>
                  <th className="text-right">{fr ? 'Action' : 'Action'}</th>
                </tr>
              </thead>
              <tbody>
                {sessions.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>
                        {s.fullName}{' '}
                        {s.isCurrent && <span className="badge badge-info">CURRENT</span>}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{s.email}</div>
                    </td>
                    <td>
                      <span className={`badge ${s.isExpired ? 'badge-warning' : 'badge-success'}`}>
                        {s.isExpired ? 'EXPIRED' : 'ACTIVE'}
                      </span>
                    </td>
                    <td style={{ fontSize: 12 }}>{formatDate(s.createdAt, language)}</td>
                    <td style={{ fontSize: 12 }}>{formatDate(s.expiresAt, language)}</td>
                    <td className="text-right">
                      <button
                        type="button"
                        className="btn btn-danger-soft btn-sm"
                        onClick={() => void revokeSession(s.id)}
                      >
                        {fr ? 'Révoquer' : 'Revoke'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {section === 'audit' && (
        <div className="card">
          <div className="card-pad" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 className="card-title">{fr ? 'Journal de sécurité Postgres' : 'Postgres Security Audit Log'}</h3>
            <button type="button" className="btn btn-danger-soft btn-sm" onClick={() => void clearAudit()}>
              <Trash2 size={13} />
              <span>{fr ? 'Vider' : 'Clear'}</span>
            </button>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{fr ? 'Date' : 'Time'}</th>
                  <th>{fr ? 'Acteur' : 'Actor'}</th>
                  <th>Action</th>
                  <th>{fr ? 'Détails' : 'Details'}</th>
                </tr>
              </thead>
              <tbody>
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="mono" style={{ fontSize: 11.5, whiteSpace: 'nowrap' }}>
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                    <td style={{ fontSize: 12 }}>{log.actorEmail || '—'}</td>
                    <td>
                      <span className="badge badge-neutral mono">{log.action}</span>
                    </td>
                    <td style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>{log.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
