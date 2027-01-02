import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  ShieldCheck,
  User,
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

const COUNTRY_CODES = [
  { code: '+212', label: 'MA' },
  { code: '+33', label: 'FR' },
  { code: '+34', label: 'ES' },
  { code: '+44', label: 'UK' },
  { code: '+1', label: 'US' },
  { code: '+971', label: 'AE' },
  { code: '+32', label: 'BE' },
  { code: '+49', label: 'DE' },
];

interface AuthCardProps {
  language: Language;
  initialMode?: 'register' | 'login';
  onModeChange?: (mode: 'register' | 'login') => void;
  onAuthenticated: (user: AuthUser) => void;
  onBack?: () => void;
  embedded?: boolean;
  formOnly?: boolean;
  idPrefix?: string;
  authConfig?: AuthConfig | null;
  externalError?: string | null;
}

export const AuthCard: React.FC<AuthCardProps> = ({
  language,
  initialMode = 'register',
  onModeChange,
  onAuthenticated,
  onBack,
  embedded = false,
  formOnly = false,
  idPrefix = 'auth',
  authConfig,
  externalError,
}) => {
  const tx = (f: string, e: string, a: string) => tr(language, f, e, a);
  const [mode, setMode] = useState<'register' | 'login'>(initialMode);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [countryCode, setCountryCode] = useState('+212');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const mapServerError = (code: string | undefined, fallback?: string): string => {
    switch (code) {
      case 'invalid_name':
        return tx(
          'Veuillez saisir votre nom complet (minimum 2 caractères).',
          'Please enter your full name (at least 2 characters).',
          'يرجى إدخال اسمك الكامل (حرفين على الأقل).'
        );
      case 'invalid_email':
        return tx(
          'Veuillez saisir une adresse email valide.',
          'Please enter a valid email address.',
          'يرجى إدخال بريد إلكتروني صحيح.'
        );
      case 'weak_password':
        return tx(
          'Le mot de passe doit contenir au moins 8 caractères, un chiffre, une majuscule et une minuscule.',
          'Password must be at least 8 characters with uppercase, lowercase, and a number.',
          'يجب أن تتكون كلمة المرور من 8 أحرف على الأقل مع رقم وحرف كبير وحرف صغير.'
        );
      case 'email_exists':
        return tx(
          'Un compte existe déjà avec cet email. Essayez de vous connecter.',
          'An account with this email already exists. Try signing in instead.',
          'يوجد حساب مسجّل بهذا البريد الإلكتروني بالفعل. جرّب تسجيل الدخول.'
        );
      case 'invalid_credentials':
        return tx(
          'Email ou mot de passe incorrect.',
          'Invalid email or password.',
          'البريد الإلكتروني أو كلمة المرور غير صحيحة.'
        );
      case 'missing_credentials':
        return tx(
          'Veuillez renseigner votre email et votre mot de passe.',
          'Please enter both your email and password.',
          'يرجى إدخال البريد الإلكتروني وكلمة المرور معًا.'
        );
      case 'account_disabled':
        return tx(
          'Ce compte a été suspendu par un administrateur.',
          'This account has been suspended by an administrator.',
          'تم إيقاف هذا الحساب من قِبل الإدارة.'
        );
      case 'google_not_configured':
        return tx(
          'Google OAuth n’est pas encore configuré. Ajoutez GOOGLE_CLIENT_ID et GOOGLE_CLIENT_SECRET dans .env.local (ou Vercel).',
          'Google OAuth is not configured yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env.local (or Vercel).',
          'تسجيل الدخول عبر Google غير مُعدّ بعد. أضف GOOGLE_CLIENT_ID و GOOGLE_CLIENT_SECRET في إعدادات البيئة.'
        );
      case 'google_cancelled':
        return tx(
          'Connexion Google annulée.',
          'Google sign-in was cancelled.',
          'تم إلغاء تسجيل الدخول عبر Google.'
        );
      case 'google_state_invalid':
        return tx(
          'Session OAuth expirée ou invalide. Veuillez réessayer.',
          'OAuth session expired or invalid. Please try again.',
          'انتهت صلاحية جلسة OAuth أو أصبحت غير صالحة. يرجى المحاولة مجددًا.'
        );
      case 'google_unverified':
        return tx(
          'Votre adresse email Google doit être vérifiée pour continuer.',
          'Your Google email address must be verified to continue.',
          'يجب تأكيد بريدك الإلكتروني في Google للمتابعة.'
        );
      case 'google_failed':
        return tx(
          'Impossible de finaliser la connexion Google. Vérifiez votre configuration OAuth et la base de données.',
          'Unable to complete Google sign-in. Check your OAuth and database configuration.',
          'تعذّر إتمام تسجيل الدخول عبر Google. تحقق من إعدادات OAuth وقاعدة البيانات.'
        );
      default:
        return (
          fallback ||
          tx(
            'Une erreur est survenue lors de la connexion au serveur.',
            'Unable to reach the authentication server right now.',
            'تعذّر الاتصال بخادم المصادقة حاليًا.'
          )
        );
    }
  };

  const displayError = errorMsg ?? (externalError ? mapServerError(externalError) : null);

  const switchMode = (next: 'register' | 'login') => {
    setMode(next);
    setErrorMsg(null);
    onModeChange?.(next);
  };

  const ruleLen = password.length >= 8;
  const ruleNum = /\d/.test(password);
  const ruleCase = /[a-z]/.test(password) && /[A-Z]/.test(password);

  const handleGoogleClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (authConfig && !authConfig.googleEnabled) {
      e.preventDefault();
      setErrorMsg(mapServerError('google_not_configured'));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (mode === 'register') {
      if (fullName.trim().length < 2) {
        setErrorMsg(mapServerError('invalid_name'));
        return;
      }
      if (!ruleLen || !ruleNum || !ruleCase) {
        setErrorMsg(mapServerError('weak_password'));
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg(
          tx(
            'Les deux mots de passe ne correspondent pas.',
            'Passwords do not match.',
            'كلمتا المرور غير متطابقتين.'
          )
        );
        return;
      }
    }

    setSubmitting(true);
    try {
      const endpoint = mode === 'register' ? '/api/auth/register' : '/api/auth/login';
      const payload =
        mode === 'register'
          ? { fullName: fullName.trim(), email: email.trim(), countryCode, phone: phone.trim(), password }
          : { email: email.trim(), password };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(mapServerError(data.error, data.message));
        setSubmitting(false);
        return;
      }

      if (data.user) {
        onAuthenticated(data.user as AuthUser);
      } else {
        setErrorMsg(mapServerError('server_error'));
      }
    } catch {
      setErrorMsg(
        tx(
          'Impossible de joindre le serveur. Vérifiez votre connexion.',
          'Network error. Please try again.',
          'تعذّر الاتصال بالخادم. تحقق من اتصالك بالإنترنت.'
        )
      );
    } finally {
      setSubmitting(false);
    }
  };

  const formPanel = (
    <div className={`auth-form-panel ${formOnly ? 'is-standalone' : ''}`} dir={getLangDir(language)}>
      {onBack && (
        <div className="auth-form-topbar">
          <button
            type="button"
            className="auth-back-btn"
            onClick={onBack}
            aria-label={tx('Retour', 'Back', 'رجوع')}
          >
            <ArrowLeft size={16} className="rtl-flip" />
          </button>
        </div>
      )}

        <div className="auth-heading-row">
          <div>
            <h2>
              {mode === 'register'
                ? tx('Créer un compte', 'Create an account', 'إنشاء حساب جديد')
                : tx('Se connecter', 'Welcome back', 'مرحبًا بعودتك')}
            </h2>
            <p>
              {mode === 'register'
                ? tx(
                    'Réservez une villa, un appartement ou une chambre et recevez votre contrat directement.',
                    'Book a villa, apartment, or room and receive your contract directly.',
                    'احجز فيلا أو شقة أو غرفة واستلم عقدك الرسمي مباشرة.'
                  )
                : tx(
                    'Accédez à vos réservations et contrats signés MarrakechHost.',
                    'Sign in to view your bookings and signed contracts.',
                    'سجّل الدخول للاطلاع على حجوزاتك وعقودك الموقّعة في مراكش هوست.'
                  )}
            </p>
          </div>
          <ArrowRight size={24} className="auth-heading-arrow rtl-flip" />
        </div>

        {/* Clean segmented toggle directly visible */}
        <div className="auth-tab-pills" role="tablist">
          <button
            type="button"
            role="tab"
            id={`${idPrefix}-tab-register`}
            aria-selected={mode === 'register'}
            className={mode === 'register' ? 'active' : ''}
            onClick={() => switchMode('register')}
          >
            {tx('Créer un compte', 'Register', 'إنشاء حساب')}
          </button>
          <button
            type="button"
            role="tab"
            id={`${idPrefix}-tab-login`}
            aria-selected={mode === 'login'}
            className={mode === 'login' ? 'active' : ''}
            onClick={() => switchMode('login')}
          >
            {tx('Se connecter', 'Login', 'تسجيل الدخول')}
          </button>
        </div>

        {displayError && (
          <div className="auth-error-banner" role="alert">
            {displayError}
          </div>
        )}

        <a
          id={`${idPrefix}-google-btn`}
          href="/api/auth/google"
          onClick={handleGoogleClick}
          className="auth-google-btn"
        >
          <GoogleIcon />
          <span>
            {mode === 'register'
              ? tx('Continuer avec Google', 'Continue with Google', 'المتابعة عبر Google')
              : tx('Se connecter avec Google', 'Sign in with Google', 'تسجيل الدخول عبر Google')}
          </span>
          {authConfig && !authConfig.googleEnabled && (
            <span className="auth-google-setup-badge">
              {tx('Config requise', 'Setup needed', 'يتطلب إعدادًا')}
            </span>
          )}
        </a>

        <div className="auth-divider">
          <span>{tx('ou avec votre email', 'or with email', 'أو بالبريد الإلكتروني')}</span>
        </div>

        <form onSubmit={handleSubmit} className="auth-form" noValidate>
          {mode === 'register' ? (
            <>
              <div className="auth-two-col">
                <div className="auth-input-wrap">
                  <User size={16} className="auth-input-icon" />
                  <input
                    id={`${idPrefix}-reg-fullname`}
                    type="text"
                    required
                    placeholder={tx('Nom complet', 'Full name', 'الاسم الكامل')}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    autoComplete="name"
                  />
                </div>
                <div className="auth-input-wrap">
                  <Mail size={16} className="auth-input-icon" />
                  <input
                    id={`${idPrefix}-reg-email`}
                    type="email"
                    dir="ltr"
                    required
                    placeholder={tx('votre@email.com', 'your@email.com', 'you@email.com')}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoComplete="email"
                  />
                </div>
              </div>

              <div className="auth-phone-group">
                <label htmlFor={`${idPrefix}-reg-phone`}>
                  {tx('NUMÉRO DE TÉLÉPHONE', 'PHONE NUMBER', 'رقم الهاتف')}
                </label>
                <div className="auth-phone-row" dir="ltr">
                  <select
                    aria-label={tx('Indicatif pays', 'Country code', 'رمز الدولة')}
                    className="auth-country-select"
                    value={countryCode}
                    onChange={(e) => setCountryCode(e.target.value)}
                    dir="ltr"
                  >
                    {COUNTRY_CODES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.label} ({c.code})
                      </option>
                    ))}
                  </select>
                  <div className="auth-phone-input">
                    <input
                      id={`${idPrefix}-reg-phone`}
                      type="tel"
                      dir="ltr"
                      placeholder="6 61 42 88 15"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      autoComplete="tel"
                    />
                  </div>
                </div>
              </div>

              <div className="auth-two-col">
                <div className="auth-input-wrap">
                  <Lock size={16} className="auth-input-icon" />
                  <input
                    id={`${idPrefix}-reg-password`}
                    type={showPwd ? 'text' : 'password'}
                    required
                    placeholder={tx('Mot de passe', 'Password', 'كلمة المرور')}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="new-password"
                  />
                  <button
                    type="button"
                    className="auth-eye-btn"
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

                <div className="auth-input-wrap">
                  <Lock size={16} className="auth-input-icon" />
                  <input
                    id={`${idPrefix}-reg-confirm-password`}
                    type={showPwd ? 'text' : 'password'}
                    required
                    placeholder={tx('Confirmer', 'Confirm password', 'تأكيد كلمة المرور')}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    autoComplete="new-password"
                  />
                </div>
              </div>

              <div className="auth-rules">
                <span className={ruleLen ? 'ok' : ''}>
                  {ruleLen ? <Check size={12} /> : <CheckCircle2 size={12} />}
                  {tx('Au moins 8 caractères', 'At least 8 characters', '8 أحرف على الأقل')}
                </span>
                <span className={ruleNum ? 'ok' : ''}>
                  {ruleNum ? <Check size={12} /> : <CheckCircle2 size={12} />}
                  {tx('Au moins un chiffre', 'At least one number', 'رقم واحد على الأقل')}
                </span>
                <span className={ruleCase ? 'ok' : ''}>
                  {ruleCase ? <Check size={12} /> : <CheckCircle2 size={12} />}
                  {tx('Minuscules et majuscules', 'Lowercase & uppercase', 'أحرف كبيرة وصغيرة')}
                </span>
              </div>
            </>
          ) : (
            <>
              <div className="auth-input-wrap">
                <Mail size={16} className="auth-input-icon" />
                <input
                  id={`${idPrefix}-login-email`}
                  type="email"
                  dir="ltr"
                  required
                  placeholder={tx('votre@email.com', 'your@email.com', 'you@email.com')}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                />
              </div>

              <div className="auth-input-wrap">
                <Lock size={16} className="auth-input-icon" />
                <input
                  id={`${idPrefix}-login-password`}
                  type={showPwd ? 'text' : 'password'}
                  required
                  placeholder={tx('Mot de passe', 'Password', 'كلمة المرور')}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  className="auth-eye-btn"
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
            </>
          )}

          <button
            id={`${idPrefix}-submit-btn`}
            type="submit"
            disabled={submitting}
            className="auth-submit-pill"
          >
            <span>
              {submitting
                ? tx('Connexion...', 'Please wait...', 'يرجى الانتظار...')
                : mode === 'register'
                  ? tx('Créer un compte', 'Create account', 'إنشاء حساب')
                  : tx('Se connecter', 'Sign in', 'تسجيل الدخول')}
            </span>
            <span className="auth-submit-circle">
              <ArrowRight size={15} className="rtl-flip" />
            </span>
          </button>
        </form>

        <div className="auth-footnote">
          <span dir="ltr">© 2026 MarrakechHost Technologies</span> ·{' '}
          {tx(
            'Authentification PostgreSQL chiffrée',
            'Encrypted PostgreSQL authentication',
            'مصادقة PostgreSQL مشفّرة'
          )}
        </div>
      </div>
  );

  if (formOnly) {
    return formPanel;
  }

  return (
    <div className={`auth-split-card ${embedded ? 'embedded' : ''}`} dir={getLangDir(language)}>
      <div className="auth-brand-panel">
        <div className="auth-brand-top">
          <MenzilLogo variant="white" size="md" />
          <span className="auth-portal-pill">
            {tx('ESPACE INVITÉ', 'GUEST PORTAL', 'بوابة الضيوف')}
          </span>
        </div>

        <div className="auth-brand-middle">
          <h2>
            {tx(
              'Votre séjour à Marrakech, pensé pour vous.',
              'Your Marrakech stay, curated directly for you.',
              'إقامتك في مراكش، مصمَّمة بعناية من أجلك.'
            )}
          </h2>
          <p>
            {tx(
              'Réservez des villas, appartements et chambres sélectionnés à Marrakech et signez votre contrat en ligne en toute sécurité.',
              'Reserve curated villas, apartments, and rooms in Marrakech and sign your contract online securely.',
              'احجز فيلات وشققًا وغرفًا مختارة في مراكش ووقّع عقدك إلكترونيًا بأمان تام.'
            )}
          </p>

          <div className="auth-glass-card">
            <div className="auth-glass-row">
              <div>
                <div className="auth-glass-kicker">
                  {tx('CONCIERGERIE MARRAKECHHOST', 'MARRAKECHHOST CONCIERGE', 'كونسيرج مراكش هوست')}
                </div>
                <div className="auth-glass-main">
                  {tx('MarrakechHost · Marrakech', 'MarrakechHost · Marrakech', 'MarrakechHost · مراكش')}
                </div>
              </div>
              <span className="auth-live-dot" aria-hidden="true" />
            </div>

            <div className="auth-glass-stats">
              <div className="auth-glass-stat">
                <span>{tx('RÉSERVATION', 'BOOKING', 'الحجز')}</span>
                <strong>{tx('Directe', 'Direct', 'مباشر')}</strong>
              </div>
              <div className="auth-glass-stat">
                <span>{tx('CONTRAT', 'CONTRACT', 'العقد')}</span>
                <strong>{tx('Envoyé & Signé', 'Sent & e-Signed', 'إرسال وتوقيع إلكتروني')}</strong>
              </div>
            </div>
          </div>
        </div>

        <div className="auth-brand-footer">
          <ShieldCheck size={15} />
          <span>
            {tx(
              'Données chiffrées · Sessions sécurisées HttpOnly',
              'Encrypted database · Secure HttpOnly sessions',
              'بيانات مشفّرة · جلسات HttpOnly آمنة'
            )}
          </span>
        </div>
      </div>

      {formPanel}
    </div>
  );
};
