import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  Lock,
  LogOut,
  Mail,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type { AuthConfig, AuthUser, Language } from '../types';
import { getLangDir, tr } from '../utils/i18n';
import { MenzilLogo } from './MenzilLogo';

const GoogleIcon: React.FC = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
    />
    <path
      fill="#34A853"
      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
    />
    <path
      fill="#FBBC05"
      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
    />
    <path
      fill="#EA4335"
      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
    />
  </svg>
);

interface AdminLoginPageProps {
  language: Language;
  authConfig?: AuthConfig | null;
  externalError?: string | null;
  onChangeLanguage?: (lang: Language) => void;
  onAuthenticated: (user: AuthUser) => void;
  onBackToSite: () => void;
}

export const AdminLoginPage: React.FC<AdminLoginPageProps> = ({
  language,
  authConfig,
  externalError,
  onChangeLanguage,
  onAuthenticated,
  onBackToSite,
}) => {
  const tx = (f: string, e: string, a: string) => tr(language, f, e, a);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const mapError = (code?: string | null, fallback?: string): string => {
    switch (code) {
      case 'admin_only':
      case 'forbidden':
        return tx(
          'Accès refusé. Ce portail est strictement réservé à l’administrateur autorisé.',
          'Access denied. This portal is strictly restricted to the authorized administrator.',
          'تم رفض الوصول. هذه البوابة مخصصة حصريًا للمشرف المصرَّح له.'
        );
      case 'invalid_credentials':
        return tx(
          'Email ou mot de passe incorrect.',
          'Invalid email or password.',
          'البريد الإلكتروني أو كلمة المرور غير صحيحة.'
        );
      case 'account_disabled':
        return tx(
          'Ce compte est suspendu.',
          'This account has been suspended.',
          'تم إيقاف هذا الحساب.'
        );
      case 'google_not_configured':
        return tx(
          'Google OAuth n’est pas configuré sur cet environnement.',
          'Google OAuth is not configured in this environment.',
          'تسجيل الدخول عبر Google غير مُعدّ في هذه البيئة.'
        );
      case 'google_cancelled':
        return tx(
          'Connexion Google annulée.',
          'Google sign-in was cancelled.',
          'تم إلغاء تسجيل الدخول عبر Google.'
        );
      case 'google_state_invalid':
        return tx(
          'Session OAuth expirée. Réessayez.',
          'OAuth session expired. Please try again.',
          'انتهت صلاحية جلسة OAuth. يرجى المحاولة مجددًا.'
        );
      case 'google_unverified':
        return tx(
          'Votre email Google doit être vérifié.',
          'Your Google email must be verified.',
          'يجب تأكيد بريدك الإلكتروني في Google للمتابعة.'
        );
      case 'google_failed':
        return tx(
          'Erreur lors de la vérification Google OAuth.',
          'Failed to verify Google OAuth sign-in.',
          'تعذّر التحقق من تسجيل الدخول عبر Google OAuth.'
        );
      default:
        return (
          fallback ||
          tx(
            'Impossible de se connecter au portail admin.',
            'Unable to sign in to Admin Console.',
            'تعذّر تسجيل الدخول إلى لوحة الإدارة.'
          )
        );
    }
  };

  const displayError = errorMsg ?? (externalError ? mapError(externalError) : null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          email: email.trim(),
          password,
          adminOnly: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(mapError(data.error, data.message));
        setSubmitting(false);
        return;
      }
      if (data.user && data.user.role === 'admin') {
        onAuthenticated(data.user as AuthUser);
      } else {
        setErrorMsg(mapError('admin_only'));
      }
    } catch {
      setErrorMsg(
        tx('Erreur réseau.', 'Network error. Please try again.', 'خطأ في الشبكة. يرجى المحاولة مجددًا.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="admin-login-screen" dir={getLangDir(language)}>
      <div className="admin-login-card">
        <div className="admin-login-top">
          <MenzilLogo variant="white" size="md" />
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            {onChangeLanguage && (
              <div
                className="lang-toggle-3"
                role="group"
                aria-label={tx('Langue', 'Language', 'اللغة')}
                style={{
                  background: 'rgba(255,255,255,0.08)',
                  borderColor: 'rgba(255,255,255,0.16)',
                  color: 'rgba(255,255,255,0.85)',
                }}
              >
                <button
                  type="button"
                  className={language === 'fr' ? 'active' : ''}
                  onClick={() => onChangeLanguage('fr')}
                  style={language === 'fr' ? { background: '#ffffff', color: '#14110f' } : undefined}
                >
                  FR
                </button>
                <button
                  type="button"
                  className={language === 'en' ? 'active' : ''}
                  onClick={() => onChangeLanguage('en')}
                  style={language === 'en' ? { background: '#ffffff', color: '#14110f' } : undefined}
                >
                  EN
                </button>
                <button
                  type="button"
                  className={language === 'ar' ? 'active' : ''}
                  onClick={() => onChangeLanguage('ar')}
                  style={language === 'ar' ? { background: '#ffffff', color: '#14110f' } : undefined}
                >
                  ع
                </button>
              </div>
            )}
            <span className="admin-restricted-pill">
              <ShieldAlert size={12} />
              <span>{tx('ACCÈS RESTREINT', 'RESTRICTED ACCESS', 'وصول مقيّد')}</span>
            </span>
          </div>
        </div>

        <div className="admin-login-head">
          <h1>{tx('Console Administrateur', 'Admin Console Sign In', 'دخول لوحة الإدارة')}</h1>
          <p>
            {tx(
              'Authentification réservée exclusivement au propriétaire autorisé de MarrakechHost.',
              'Strictly reserved for the authorized MarrakechHost owner account. No public signup.',
              'دخول مخصص حصريًا لحساب مالك مراكش هوست المصرَّح له. التسجيل العام غير متاح.'
            )}
          </p>
        </div>

        {displayError && (
          <div className="admin-login-error" role="alert">
            <ShieldAlert size={16} />
            <span>{displayError}</span>
          </div>
        )}

        <a
          id="admin-google-signin-btn"
          href="/api/auth/google?intent=admin"
          onClick={(e) => {
            if (authConfig && !authConfig.googleEnabled) {
              e.preventDefault();
              setErrorMsg(mapError('google_not_configured'));
            }
          }}
          className="admin-login-google-btn"
        >
          <GoogleIcon />
          <span>
            {tx(
              'Connexion Admin via Google',
              'Sign in with Google (Admin)',
              'دخول المشرف عبر Google'
            )}
          </span>
        </a>

        <div className="admin-login-divider">
          <span>{tx('ou identifiants admin', 'or admin credentials', 'أو ببيانات المشرف')}</span>
        </div>

        <form onSubmit={handleSubmit} className="admin-login-form" noValidate>
          <div className="admin-login-field">
            <label htmlFor="admin-login-email">
              {tx('Email', 'Email', 'البريد الإلكتروني')}
            </label>
            <div className="admin-login-input">
              <Mail size={16} />
              <input
                id="admin-login-email"
                type="email"
                dir="ltr"
                required
                placeholder="admin@marrakechhost.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="username"
              />
            </div>
          </div>

          <div className="admin-login-field">
            <label htmlFor="admin-login-password">
              {tx('Mot de passe', 'Password', 'كلمة المرور')}
            </label>
            <div className="admin-login-input">
              <Lock size={16} />
              <input
                id="admin-login-password"
                type={showPwd ? 'text' : 'password'}
                required
                placeholder="••••••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
              />
              <button
                type="button"
                className="admin-eye-toggle"
                onClick={() => setShowPwd((s) => !s)}
                aria-label={
                  showPwd
                    ? tx('Masquer le mot de passe', 'Hide password', 'إخفاء كلمة المرور')
                    : tx('Afficher le mot de passe', 'Show password', 'إظهار كلمة المرور')
                }
              >
                {showPwd ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </div>

          <button
            id="admin-login-submit"
            type="submit"
            disabled={submitting}
            className="admin-login-submit"
          >
            <span>
              {submitting
                ? tx('Vérification...', 'Verifying...', 'جارٍ التحقق...')
                : tx('Accéder à la Console', 'Enter Admin Console', 'الدخول إلى لوحة الإدارة')}
            </span>
            <ArrowRight size={16} className="rtl-flip" />
          </button>
        </form>

        <div className="admin-login-foot">
          <div className="admin-login-security-note">
            <ShieldCheck size={14} />
            <span>
              {tx(
                'Vérification serveur RBAC · Tentative tracée en audit log',
                'Server-verified RBAC · Unauthorized attempts logged',
                'تحقق صلاحيات على الخادم (RBAC) · تُسجَّل المحاولات غير المصرَّح بها'
              )}
            </span>
          </div>
          <button
            type="button"
            className="admin-back-link"
            onClick={onBackToSite}
          >
            <ArrowLeft size={14} className="rtl-flip" />
            <span>{tx('Retour au site client', 'Back to client portal', 'العودة إلى بوابة الضيوف')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

interface AdminAccessDeniedProps {
  language: Language;
  userEmail: string;
  onBackToClient: () => void;
  onSwitchAccount: () => void;
}

export const AdminAccessDenied: React.FC<AdminAccessDeniedProps> = ({
  language,
  userEmail,
  onBackToClient,
  onSwitchAccount,
}) => {
  const tx = (f: string, e: string, a: string) => tr(language, f, e, a);
  return (
    <div className="admin-login-screen" dir={getLangDir(language)}>
      <div className="admin-login-card" style={{ textAlign: 'center' }}>
        <div className="admin-denied-icon">
          <ShieldAlert size={30} />
        </div>
        <span className="admin-restricted-pill" style={{ alignSelf: 'center' }} dir="ltr">
          HTTP 403 · FORBIDDEN
        </span>
        <h1 style={{ margin: '10px 0 6px', fontSize: 24, fontWeight: 800 }}>
          {tx('Accès Admin Refusé', 'Admin Access Denied', 'تم رفض دخول المشرف')}
        </h1>
        <p style={{ margin: '0 0 18px', fontSize: 13.5, color: 'rgba(255,255,255,0.72)', lineHeight: 1.55 }}>
          {language === 'ar' ? (
            <>
              حسابك (<span dir="ltr">{userEmail}</span>) هو حساب ضيف عادي وليس لديه صلاحية الوصول إلى لوحة إدارة مراكش هوست.
            </>
          ) : language === 'fr' ? (
            `Votre compte (${userEmail}) est un compte client standard et n’a pas l’autorisation d’accéder à la console administrateur.`
          ) : (
            `Your account (${userEmail}) is a standard client account and is not authorized to access the MarrakechHost Admin Console.`
          )}
        </p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <button
            type="button"
            className="admin-login-submit"
            onClick={onBackToClient}
          >
            <ArrowLeft size={16} className="rtl-flip" />
            <span>
              {tx(
                'Aller au Tableau de Bord Client',
                'Go to Client Dashboard',
                'الانتقال إلى لوحة الضيف'
              )}
            </span>
          </button>
          <button
            type="button"
            className="admin-login-google-btn"
            style={{ background: 'rgba(255,255,255,0.08)', color: '#ffffff', borderColor: 'rgba(255,255,255,0.2)' }}
            onClick={onSwitchAccount}
          >
            <LogOut size={16} />
            <span>
              {tx(
                'Se déconnecter et utiliser le compte Admin',
                'Sign out & switch to Admin account',
                'تسجيل الخروج والتبديل إلى حساب المشرف'
              )}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
