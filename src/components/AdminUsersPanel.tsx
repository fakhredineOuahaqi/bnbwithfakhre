import React, { useCallback, useEffect, useState } from 'react';
import {
  KeyRound,
  Loader2,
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
import { tr } from '../utils/i18n';
import { useConfirm } from '../context/confirmContext';
import { useToast } from './ToastSystem';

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
  const toast = useToast();
  const confirm = useConfirm();
  const [section, setSection] = useState<'users' | 'sessions' | 'audit'>('users');
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [sessions, setSessions] = useState<AdminSessionRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'admin' | 'user'>('all');

  const isAdmin = currentUser.role === 'admin';

  const loadAll = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const [ovRes, uRes, sRes, aRes] = await Promise.all([
        fetch('/api/admin/overview', { credentials: 'same-origin' }),
        fetch('/api/admin/users', { credentials: 'same-origin' }),
        fetch('/api/admin/sessions', { credentials: 'same-origin' }),
        fetch('/api/admin/audit', { credentials: 'same-origin' }),
      ]);

      if (!ovRes.ok) {
        const errData = await ovRes.json().catch(() => ({}));
        toast.err(errData.message || `HTTP ${ovRes.status}`);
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
      toast.err(
        tr(
          language,
          'Impossible de contacter les endpoints /api/admin/*.',
          'Failed to reach /api/admin/* endpoints.',
          'تعذّر الوصول إلى واجهات /api/admin/*.'
        )
      );
    } finally {
      setLoading(false);
    }
  }, [isAdmin, language, toast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const patchUser = async (payload: Record<string, unknown>, successMsg: string) => {
    if (busyKey) return;
    const key = `user:patch:${String(payload.id ?? '')}`;
    setBusyKey(key);
    const tid = toast.loading(
      tr(language, 'Mise à jour du compte...', 'Updating user...', 'جاري تحديث الحساب...'),
      { variant: 'update' }
    );
    try {
      const res = await fetch('/api/admin/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.update(
          tid,
          'err',
          data.message || data.error || tr(language, 'Erreur', 'Error', 'خطأ'),
          { variant: 'update' }
        );
        return;
      }
      toast.update(tid, 'ok', successMsg, { variant: 'update' });
      await loadAll();
    } catch {
      toast.update(
        tid,
        'err',
        tr(language, 'Erreur réseau.', 'Network error.', 'خطأ في الشبكة.'),
        { variant: 'update' }
      );
    } finally {
      setBusyKey(null);
    }
  };

  const deleteUser = async (user: AdminUserRow) => {
    const confirmed = await confirm({
      tone: 'danger',
      badge: tr(language, 'Action irréversible', 'Irreversible action', 'إجراء غير قابل للتراجع'),
      title: tr(language, 'Supprimer ce compte ?', 'Delete this account?', 'حذف هذا الحساب؟'),
      description: tr(
        language,
        `Le compte ${user.email} et toutes ses sessions actives seront supprimés définitivement.`,
        `${user.email} and all active sessions will be permanently deleted.`,
        `سيتم حذف الحساب ${user.email} وجميع جلساته النشطة نهائيًا.`
      ),
      confirmLabel: tr(language, 'Supprimer le compte', 'Delete account', 'حذف الحساب'),
      cancelLabel: tr(language, 'Annuler', 'Cancel', 'إلغاء'),
    });
    if (!confirmed || busyKey) return;
    setBusyKey(`user:del:${user.id}`);
    const tid = toast.loading(
      tr(
        language,
        `Suppression de ${user.email}...`,
        `Deleting ${user.email}...`,
        `جاري حذف ${user.email}...`
      ),
      { variant: 'delete' }
    );
    try {
      const res = await fetch(`/api/admin/users?id=${encodeURIComponent(user.id)}`, {
        method: 'DELETE',
        credentials: 'same-origin',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.update(
          tid,
          'err',
          data.message || data.error || tr(language, 'Erreur', 'Error', 'خطأ'),
          { variant: 'delete' }
        );
        return;
      }
      toast.update(
        tid,
        'ok',
        tr(
          language,
          `Compte ${user.email} supprimé.`,
          `Deleted ${user.email}.`,
          `تم حذف الحساب ${user.email}.`
        ),
        { variant: 'delete' }
      );
      await loadAll();
    } catch {
      toast.update(
        tid,
        'err',
        tr(language, 'Erreur réseau.', 'Network error.', 'خطأ في الشبكة.'),
        { variant: 'delete' }
      );
    } finally {
      setBusyKey(null);
    }
  };

  const revokeSession = async (id: string) => {
    if (busyKey) return;
    setBusyKey(`sess:del:${id}`);
    const tid = toast.loading(
      tr(language, 'Révocation de la session...', 'Revoking session...', 'جاري إلغاء الجلسة...'),
      { variant: 'delete' }
    );
    try {
      const res = await fetch(`/api/admin/sessions?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
        credentials: 'same-origin',
      });
      if (!res.ok) {
        toast.update(
          tid,
          'err',
          tr(language, 'Échec révocation session.', 'Failed to revoke session.', 'فشل إلغاء الجلسة.'),
          { variant: 'delete' }
        );
        return;
      }
      toast.update(
        tid,
        'ok',
        tr(language, 'Session révoquée.', 'Session revoked.', 'تم إلغاء الجلسة.'),
        { variant: 'delete' }
      );
      await loadAll();
    } catch {
      toast.update(
        tid,
        'err',
        tr(language, 'Erreur réseau.', 'Network error.', 'خطأ في الشبكة.'),
        { variant: 'delete' }
      );
    } finally {
      setBusyKey(null);
    }
  };

  const purgeExpired = async () => {
    if (busyKey) return;
    setBusyKey('sess:purge');
    const tid = toast.loading(
      tr(
        language,
        'Purge des sessions expirées...',
        'Purging expired sessions...',
        'جاري حذف الجلسات المنتهية...'
      ),
      {
        variant: 'delete',
      }
    );
    try {
      const res = await fetch('/api/admin/sessions?mode=expired', {
        method: 'DELETE',
        credentials: 'same-origin',
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        const count = data.deletedCount ?? 0;
        toast.update(
          tid,
          'ok',
          tr(
            language,
            `${count} session(s) expirée(s) purgée(s).`,
            `Purged ${count} expired session(s).`,
            `تم حذف ${count} من الجلسات المنتهية.`
          ),
          { variant: 'delete' }
        );
        await loadAll();
      } else {
        toast.update(
          tid,
          'err',
          tr(language, 'Échec de la purge.', 'Purge failed.', 'فشلت عملية التنظيف.'),
          { variant: 'delete' }
        );
      }
    } catch {
      toast.update(
        tid,
        'err',
        tr(language, 'Erreur réseau.', 'Network error.', 'خطأ في الشبكة.'),
        { variant: 'delete' }
      );
    } finally {
      setBusyKey(null);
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
              {tr(
                language,
                'Accès administrateur PostgreSQL requis',
                'PostgreSQL Administrator Role Required',
                'يتطلب صلاحية مشرف PostgreSQL'
              )}
            </h3>
            <p style={{ margin: '2px 0 0', color: 'var(--text-secondary)', fontSize: 13 }}>
              {tr(
                language,
                `Votre compte (${currentUser.email}) a actuellement le rôle "user". Les endpoints /api/admin/* sont strictement protégés.`,
                `Your account (${currentUser.email}) currently has role "user". /api/admin/* endpoints are strictly protected.`,
                `حسابك (${currentUser.email}) يحمل حاليًا دور "مستخدم". واجهات /api/admin/* محمية بشكل صارم.`
              )}
            </p>
          </div>
        </div>

        <div className="admin-code-box">
          <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 6 }}>
            {tr(
              language,
              'OPTION 1 — Variable d’environnement (.env.local / Vercel)',
              'OPTION 1 — Environment Variable (.env.local / Vercel)',
              'الخيار 1 — متغير البيئة (.env.local / Vercel)'
            )}
          </div>
          <code dir="ltr" style={{ display: 'block', textAlign: 'left' }}>{`ADMIN_EMAILS=${currentUser.email}`}</code>
          <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', margin: '12px 0 6px' }}>
            {tr(
              language,
              'OPTION 2 — SQL direct dans Neon Console',
              'OPTION 2 — Direct SQL in Neon Console',
              'الخيار 2 — استعلام SQL مباشر في Neon Console'
            )}
          </div>
          <code dir="ltr" style={{ display: 'block', textAlign: 'left' }}>
            {`UPDATE users SET role = 'admin' WHERE LOWER(email) = '${currentUser.email.toLowerCase()}';`}
          </code>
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

  const dateLocale =
    language === 'ar' ? 'ar-MA-u-nu-latn' : language === 'fr' ? 'fr-FR' : 'en-US';

  const roleFilterLabel = (r: 'all' | 'admin' | 'user') =>
    r === 'all'
      ? tr(language, 'TOUS', 'ALL', 'الكل')
      : r === 'admin'
        ? tr(language, 'ADMIN', 'ADMIN', 'مشرف')
        : tr(language, 'USER', 'USER', 'مستخدم');

  const userRoleLabel = (role?: string) =>
    role === 'admin'
      ? tr(language, 'ADMIN', 'ADMIN', 'مشرف')
      : tr(language, 'USER', 'USER', 'مستخدم');

  const providerLabel = (provider?: string) => {
    if (provider === 'google') return 'Google';
    if (provider === 'both') return tr(language, 'Google & Mot de passe', 'Google & Password', 'Google وكلمة المرور');
    return tr(language, 'Mot de passe', 'Password', 'كلمة المرور');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Live DB KPIs */}
      <div className="kpi-grid" style={{ marginBottom: 0 }}>
        <div className="kpi-card">
          <span className="kpi-label">{tr(language, 'Utilisateurs totaux', 'Total Users', 'إجمالي المستخدمين')}</span>
          <div className="kpi-value num">{overview?.stats.totalUsers ?? '—'}</div>
          <div className="kpi-meta">
            <span dir="ltr">+{overview?.stats.newLast7Days ?? 0} ({tr(language, '7j', '7d', '7ي')})</span>
            <span dir="ltr">+{overview?.stats.newLast30Days ?? 0} ({tr(language, '30j', '30d', '30ي')})</span>
          </div>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">{tr(language, 'Actifs / Suspendus', 'Active / Suspended', 'نشط / موقوف')}</span>
          <div className="kpi-value num" dir="ltr">
            {overview?.stats.activeUsers ?? '—'}{' '}
            <span style={{ fontSize: 14, color: 'var(--danger)' }}>
              / {overview?.stats.suspendedUsers ?? 0}
            </span>
          </div>
          <div className="kpi-meta">
            <span>
              {overview?.stats.adminUsers ?? 0}{' '}
              {tr(language, 'admin(s)', 'admin(s)', 'مشرف')}
            </span>
          </div>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">{tr(language, 'Comptes Google OAuth', 'Google OAuth Users', 'حسابات Google OAuth')}</span>
          <div className="kpi-value num">{overview?.stats.googleUsers ?? '—'}</div>
          <div className="kpi-meta">
            <span
              className={`badge ${
                overview?.config.googleOAuthConfigured ? 'badge-success' : 'badge-warning'
              }`}
            >
              {overview?.config.googleOAuthConfigured
                ? tr(language, 'Google OAuth actif', 'Google OAuth active', 'Google OAuth مفعّل')
                : tr(language, 'Non configuré', 'Not configured', 'غير مُعَدّ')}
            </span>
          </div>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">{tr(language, 'Sessions actives', 'Active Sessions', 'الجلسات النشطة')}</span>
          <div className="kpi-value num">{overview?.stats.activeSessions ?? '—'}</div>
          <div className="kpi-meta">
            <span>
              {overview?.stats.expiredSessions ?? 0}{' '}
              {tr(language, 'expirée(s)', 'expired', 'منتهية')}
            </span>
          </div>
        </div>
      </div>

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
              {tr(language, 'Utilisateurs', 'Users', 'المستخدمون')} ({users.length})
            </span>
          </button>
          <button
            type="button"
            className={`tab-btn ${section === 'sessions' ? 'active' : ''}`}
            onClick={() => setSection('sessions')}
          >
            <KeyRound size={14} />
            <span>
              {tr(language, 'Sessions', 'Sessions', 'الجلسات')} ({sessions.length})
            </span>
          </button>
          <button
            type="button"
            className={`tab-btn ${section === 'audit' ? 'active' : ''}`}
            onClick={() => setSection('audit')}
          >
            <Shield size={14} />
            <span>
              {tr(language, 'Audit DB', 'DB Audit', 'سجل التدقيق')} ({auditLogs.length})
            </span>
          </button>
        </div>

        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => void loadAll()}
          disabled={loading}
        >
          <RefreshCw size={13} className={loading ? 'spin' : undefined} />
          <span>
            {loading
              ? tr(language, 'Chargement...', 'Loading...', 'جاري التحميل...')
              : tr(language, 'Actualiser', 'Refresh', 'تحديث')}
          </span>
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
                placeholder={tr(
                  language,
                  'Chercher email, nom, provider...',
                  'Search email, name, provider...',
                  'البحث بالبريد أو الاسم أو المزوّد...'
                )}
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
                  {roleFilterLabel(r)}
                </button>
              ))}
            </div>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{tr(language, 'Utilisateur', 'User', 'المستخدم')}</th>
                  <th>{tr(language, 'Rôle', 'Role', 'الدور')}</th>
                  <th>{tr(language, 'Auth', 'Provider', 'طريقة الدخول')}</th>
                  <th>{tr(language, 'Statut', 'Status', 'الحالة')}</th>
                  <th className="text-right">{tr(language, 'Sessions', 'Sessions', 'الجلسات')}</th>
                  <th>{tr(language, 'Dernière connexion', 'Last Login', 'آخر تسجيل دخول')}</th>
                  <th className="text-right">{tr(language, 'Actions', 'Actions', 'إجراءات')}</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((u) => {
                  const isSelf = u.id === currentUser.id;
                  const deleting = busyKey === `user:del:${u.id}`;
                  const patching = busyKey === `user:patch:${u.id}`;
                  return (
                    <tr key={u.id} className={deleting ? 'mh-item-deleting' : patching ? 'mh-item-busy' : undefined}>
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
                              {u.fullName}{' '}
                              {isSelf && (
                                <span className="badge badge-info">
                                  {tr(language, 'VOUS', 'YOU', 'أنت')}
                                </span>
                              )}
                            </div>
                            <div dir="ltr" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                              {u.email}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className={`badge ${u.role === 'admin' ? 'badge-danger' : 'badge-neutral'}`}>
                          {userRoleLabel(u.role)}
                        </span>
                      </td>
                      <td>
                        <span className="badge badge-info">
                          {providerLabel(u.authProvider)}
                        </span>
                      </td>
                      <td>
                        <span className={`badge ${u.isActive !== false ? 'badge-success' : 'badge-danger'}`}>
                          {u.isActive !== false
                            ? tr(language, 'Actif', 'Active', 'نشط')
                            : tr(language, 'Suspendu', 'Suspended', 'موقوف')}
                        </span>
                      </td>
                      <td className="text-right num">{u.activeSessions}</td>
                      <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        {formatDate(u.lastLoginAt ?? u.createdAt, language)}
                      </td>
                      <td className="text-right" style={{ whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'inline-flex', gap: 5 }}>
                          {!isSelf && u.role === 'admin' && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              title={tr(language, 'Rétrograder en utilisateur', 'Demote to user', 'تخفيض الصلاحية إلى مستخدم')}
                              aria-label={tr(language, 'Rétrograder en utilisateur', 'Demote to user', 'تخفيض الصلاحية إلى مستخدم')}
                              disabled={deleting || patching}
                              onClick={() =>
                                void patchUser(
                                  { id: u.id, role: 'user' },
                                  tr(
                                    language,
                                    `Rôle mis à jour pour ${u.email}`,
                                    `Updated role for ${u.email}`,
                                    `تم تحديث دور ${u.email}`
                                  )
                                )
                              }
                            >
                              <ShieldOff size={13} />
                            </button>
                          )}
                          {!isSelf && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              title={
                                u.isActive !== false
                                  ? tr(language, 'Suspendre l’utilisateur', 'Suspend user', 'إيقاف المستخدم')
                                  : tr(language, 'Réactiver l’utilisateur', 'Reactivate user', 'إعادة تفعيل المستخدم')
                              }
                              aria-label={
                                u.isActive !== false
                                  ? tr(language, 'Suspendre l’utilisateur', 'Suspend user', 'إيقاف المستخدم')
                                  : tr(language, 'Réactiver l’utilisateur', 'Reactivate user', 'إعادة تفعيل المستخدم')
                              }
                              disabled={deleting || patching}
                              onClick={() =>
                                void patchUser(
                                  { id: u.id, isActive: u.isActive === false },
                                  tr(
                                    language,
                                    `Statut mis à jour pour ${u.email}`,
                                    `Updated status for ${u.email}`,
                                    `تم تحديث حالة ${u.email}`
                                  )
                                )
                              }
                            >
                              {u.isActive !== false ? <UserX size={13} /> : <UserCheck size={13} />}
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            title={tr(language, 'Révoquer toutes les sessions', 'Revoke all sessions', 'إلغاء جميع الجلسات')}
                            aria-label={tr(language, 'Révoquer toutes les sessions', 'Revoke all sessions', 'إلغاء جميع الجلسات')}
                            disabled={deleting || patching}
                            onClick={() =>
                              void patchUser(
                                { id: u.id, action: 'revoke_sessions' },
                                tr(
                                  language,
                                  `Sessions révoquées pour ${u.email}`,
                                  `Revoked sessions for ${u.email}`,
                                  `تم إلغاء جلسات ${u.email}`
                                )
                              )
                            }
                          >
                            {patching ? <Loader2 size={13} className="spin" /> : <KeyRound size={13} />}
                          </button>
                          {!isSelf && (
                            <button
                              type="button"
                              className="btn btn-danger-soft btn-sm"
                              title={tr(language, 'Supprimer l’utilisateur', 'Delete user', 'حذف المستخدم')}
                              aria-label={tr(language, 'Supprimer l’utilisateur', 'Delete user', 'حذف المستخدم')}
                              disabled={deleting || patching}
                              onClick={() => void deleteUser(u)}
                            >
                              {deleting ? <Loader2 size={13} className="spin" /> : <Trash2 size={13} />}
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
            <h3 className="card-title">{tr(language, 'Sessions PostgreSQL', 'PostgreSQL Sessions', 'جلسات PostgreSQL')}</h3>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={busyKey === 'sess:purge'}
              onClick={() => void purgeExpired()}
            >
              {busyKey === 'sess:purge' ? <Loader2 size={13} className="spin" /> : <Trash2 size={13} />}
              <span>
                {busyKey === 'sess:purge'
                  ? tr(language, 'Purge...', 'Purging...', 'جاري الحذف...')
                  : tr(language, 'Purger expirées', 'Purge expired', 'حذف المنتهية')}
              </span>
            </button>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{tr(language, 'Utilisateur', 'User', 'المستخدم')}</th>
                  <th>{tr(language, 'Statut', 'Status', 'الحالة')}</th>
                  <th>{tr(language, 'Créée le', 'Created', 'تاريخ الإنشاء')}</th>
                  <th>{tr(language, 'Expire le', 'Expires', 'تاريخ الانتهاء')}</th>
                  <th className="text-right">{tr(language, 'Action', 'Action', 'إجراء')}</th>
                </tr>
              </thead>
              <tbody>
                {sessions.map((s) => {
                  const revoking = busyKey === `sess:del:${s.id}`;
                  return (
                    <tr key={s.id} className={revoking ? 'mh-item-deleting' : undefined}>
                      <td>
                        <div style={{ fontWeight: 600 }}>
                          {s.fullName}{' '}
                          {s.isCurrent && (
                            <span className="badge badge-info">
                              {tr(language, 'ACTUELLE', 'CURRENT', 'الحالية')}
                            </span>
                          )}
                        </div>
                        <div dir="ltr" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          {s.email}
                        </div>
                      </td>
                      <td>
                        <span className={`badge ${s.isExpired ? 'badge-warning' : 'badge-success'}`}>
                          {s.isExpired
                            ? tr(language, 'EXPIRÉE', 'EXPIRED', 'منتهية')
                            : tr(language, 'ACTIVE', 'ACTIVE', 'نشطة')}
                        </span>
                      </td>
                      <td style={{ fontSize: 12 }}>{formatDate(s.createdAt, language)}</td>
                      <td style={{ fontSize: 12 }}>{formatDate(s.expiresAt, language)}</td>
                      <td className="text-right">
                        <button
                          type="button"
                          className="btn btn-danger-soft btn-sm"
                          disabled={revoking}
                          onClick={() => void revokeSession(s.id)}
                        >
                          {revoking ? (
                            <Loader2 size={12} className="spin" />
                          ) : (
                            tr(language, 'Révoquer', 'Revoke', 'إلغاء')
                          )}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {section === 'audit' && (
        <div className="card">
          <div className="card-pad" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <h3 className="card-title">
              {tr(
                language,
                'Journal de sécurité Postgres',
                'Postgres Security Audit Log',
                'سجل التدقيق الأمني (Postgres)'
              )}
            </h3>
            <span className="badge badge-success" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Shield size={12} />
              <span>{tr(language, 'Immuable (ajout seul)', 'Immutable append-only', 'غير قابل للتعديل (إضافة فقط)')}</span>
            </span>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{tr(language, 'Date', 'Time', 'التاريخ')}</th>
                  <th>{tr(language, 'Acteur', 'Actor', 'الفاعل')}</th>
                  <th>{tr(language, 'Action', 'Action', 'الإجراء')}</th>
                  <th>{tr(language, 'Détails', 'Details', 'التفاصيل')}</th>
                </tr>
              </thead>
              <tbody>
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="mono" dir="ltr" style={{ fontSize: 11.5, whiteSpace: 'nowrap' }}>
                      {new Date(log.createdAt).toLocaleString(dateLocale)}
                    </td>
                    <td dir="ltr" style={{ fontSize: 12 }}>{log.actorEmail || '—'}</td>
                    <td>
                      <span className="badge badge-neutral mono" dir="ltr">{log.action}</span>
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
