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
import type { AuthUser, Language } from '../types';
import { MenzilLogo } from './MenzilLogo';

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
  idPrefix?: string;
}

export const AuthCard: React.FC<AuthCardProps> = ({
  language,
  initialMode = 'register',
  onModeChange,
  onAuthenticated,
  onBack,
  embedded = false,
  idPrefix = 'auth',
}) => {
  const fr = language === 'fr';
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

  React.useEffect(() => {
    setMode(initialMode);
    setErrorMsg(null);
  }, [initialMode]);

  const switchMode = (next: 'register' | 'login') => {
    setMode(next);
    setErrorMsg(null);
    onModeChange?.(next);
  };

  const ruleLen = password.length >= 8;
  const ruleNum = /\d/.test(password);
  const ruleCase = /[a-z]/.test(password) && /[A-Z]/.test(password);

  const mapServerError = (code: string | undefined, fallback?: string): string => {
    switch (code) {
      case 'invalid_name':
        return fr
          ? 'Veuillez saisir votre nom complet (minimum 2 caractères).'
          : 'Please enter your full name (at least 2 characters).';
      case 'invalid_email':
        return fr
          ? 'Veuillez saisir une adresse email valide.'
          : 'Please enter a valid email address.';
      case 'weak_password':
        return fr
          ? 'Le mot de passe doit contenir au moins 8 caractères, un chiffre, une majuscule et une minuscule.'
          : 'Password must be at least 8 characters with uppercase, lowercase, and a number.';
      case 'email_exists':
        return fr
          ? 'Un compte existe déjà avec cet email. Essayez de vous connecter.'
          : 'An account with this email already exists. Try signing in instead.';
      case 'invalid_credentials':
        return fr
          ? 'Email ou mot de passe incorrect.'
          : 'Invalid email or password.';
      case 'missing_credentials':
        return fr
          ? 'Veuillez renseigner votre email et votre mot de passe.'
          : 'Please enter both your email and password.';
      default:
        return (
          fallback ||
          (fr
            ? 'Une erreur est survenue lors de la connexion au serveur.'
            : 'Unable to reach the authentication server right now.')
        );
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
          fr
            ? 'Les deux mots de passe ne correspondent pas.'
            : 'Passwords do not match.'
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
        fr
          ? 'Impossible de joindre le serveur. Vérifiez votre connexion.'
          : 'Network error. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={`auth-split-card ${embedded ? 'embedded' : ''}`}>
      {/* LEFT SIDE — Branded Airbnb-Coral Visual Panel */}
      <div className="auth-brand-panel">
        <div className="auth-brand-top">
          <MenzilLogo variant="white" size="md" />
          <span className="auth-portal-pill">
            {fr ? 'PORTAIL BAILLEUR' : 'LANDLORD PORTAL'}
          </span>
        </div>

        <div className="auth-brand-middle">
          <h2>
            {fr
              ? 'Pilotez tous vos biens en quelques minutes.'
              : 'Start managing your properties in minutes.'}
          </h2>
          <p>
            {fr
              ? 'Rejoignez les propriétaires au Maroc qui suivent leurs baux, quittances, revenus et locataires en toute sécurité avec Menzil.'
              : 'Join property owners who track leases, rent receipts, cashflow, and tenants effortlessly with Menzil.'}
          </p>

          <div className="auth-glass-card">
            <div className="auth-glass-row">
              <div>
                <div className="auth-glass-kicker">
                  {fr ? 'PROTECTION NIVEAU BANCAIRE' : 'BANK-GRADE PROTECTION'}
                </div>
                <div className="auth-glass-main">
                  {fr
                    ? 'Base PostgreSQL & Scrypt 256-bit'
                    : 'PostgreSQL DB & 256-bit Encryption'}
                </div>
              </div>
              <span className="auth-live-dot" aria-hidden="true" />
            </div>

            <div className="auth-glass-stats">
              <div className="auth-glass-stat">
                <span>{fr ? 'ESSAI GRATUIT' : 'FREE TRIAL'}</span>
                <strong>{fr ? '14 Jours' : '14 Days'}</strong>
              </div>
              <div className="auth-glass-stat">
                <span>{fr ? 'TEMPS CONFIG' : 'SETUP TIME'}</span>
                <strong>{fr ? '< 2 Minutes' : '< 2 Minutes'}</strong>
              </div>
            </div>
          </div>
        </div>

        <div className="auth-brand-footer">
          <ShieldCheck size={15} />
          <span>
            {fr
              ? 'Données chiffrées · Sessions sécurisées HttpOnly'
              : 'Encrypted database · Secure HttpOnly sessions'}
          </span>
        </div>
      </div>

      {/* RIGHT SIDE — Register / Login Form */}
      <div className="auth-form-panel">
        <div className="auth-form-topbar">
          {onBack ? (
            <button
              type="button"
              className="auth-back-btn"
              onClick={onBack}
              aria-label={fr ? 'Retour' : 'Back'}
            >
              <ArrowLeft size={16} />
            </button>
          ) : (
            <div className="auth-mode-chip">
              {mode === 'register'
                ? fr
                  ? 'Inscription'
                  : 'Sign up'
                : fr
                  ? 'Connexion'
                  : 'Sign in'}
            </div>
          )}

          <div className="auth-switch-copy">
            {mode === 'register' ? (
              <>
                <span>{fr ? 'Déjà inscrit ? ' : 'Already registered? '}</span>
                <button
                  type="button"
                  id={`${idPrefix}-switch-login`}
                  className="auth-switch-link"
                  onClick={() => switchMode('login')}
                >
                  {fr ? 'Se connecter' : 'Sign in'}
                </button>
              </>
            ) : (
              <>
                <span>{fr ? 'Nouveau sur Menzil ? ' : 'New to Menzil? '}</span>
                <button
                  type="button"
                  id={`${idPrefix}-switch-register`}
                  className="auth-switch-link"
                  onClick={() => switchMode('register')}
                >
                  {fr ? 'Créer un compte' : 'Create account'}
                </button>
              </>
            )}
          </div>
        </div>

        <div className="auth-heading-row">
          <div>
            <h2>
              {mode === 'register'
                ? fr
                  ? 'Créer un compte'
                  : 'Create an account'
                : fr
                  ? 'Se connecter'
                  : 'Welcome back'}
            </h2>
            <p>
              {mode === 'register'
                ? fr
                  ? 'Gérez vos biens immobiliers avec Menzil, en toute sécurité.'
                  : 'Manage your Moroccan rental portfolio securely with Menzil.'
                : fr
                  ? 'Accédez à votre tableau de bord immobilier en temps réel.'
                  : 'Sign in to access your real-time property dashboard.'}
            </p>
          </div>
          <ArrowRight size={24} className="auth-heading-arrow" />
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
            {fr ? 'Créer un compte' : 'Register'}
          </button>
          <button
            type="button"
            role="tab"
            id={`${idPrefix}-tab-login`}
            aria-selected={mode === 'login'}
            className={mode === 'login' ? 'active' : ''}
            onClick={() => switchMode('login')}
          >
            {fr ? 'Se connecter' : 'Login'}
          </button>
        </div>

        {errorMsg && (
          <div className="auth-error-banner" role="alert">
            {errorMsg}
          </div>
        )}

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
                    placeholder={fr ? 'Nom complet' : 'Full name'}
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
                    required
                    placeholder={fr ? 'votre@email.com' : 'your@email.com'}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoComplete="email"
                  />
                </div>
              </div>

              <div className="auth-phone-group">
                <label htmlFor={`${idPrefix}-reg-phone`}>
                  {fr ? 'NUMÉRO DE TÉLÉPHONE' : 'PHONE NUMBER'}
                </label>
                <div className="auth-phone-row">
                  <select
                    aria-label="Country code"
                    className="auth-country-select"
                    value={countryCode}
                    onChange={(e) => setCountryCode(e.target.value)}
                  >
                    {COUNTRY_CODES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.label} ({c.code})
                      </option>
                    ))}
                  </select>
                  <div className="auth-phone-input">
                    <span className="auth-dial-prefix">{countryCode}</span>
                    <input
                      id={`${idPrefix}-reg-phone`}
                      type="tel"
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
                    placeholder={fr ? 'Mot de passe' : 'Password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="new-password"
                  />
                  <button
                    type="button"
                    className="auth-eye-btn"
                    onClick={() => setShowPwd((s) => !s)}
                    aria-label={showPwd ? 'Hide password' : 'Show password'}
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
                    placeholder={fr ? 'Confirmer' : 'Confirm password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    autoComplete="new-password"
                  />
                </div>
              </div>

              <div className="auth-rules">
                <span className={ruleLen ? 'ok' : ''}>
                  {ruleLen ? <Check size={12} /> : <CheckCircle2 size={12} />}
                  {fr ? 'Au moins 8 caractères' : 'At least 8 characters'}
                </span>
                <span className={ruleNum ? 'ok' : ''}>
                  {ruleNum ? <Check size={12} /> : <CheckCircle2 size={12} />}
                  {fr ? 'Au moins un chiffre' : 'At least one number'}
                </span>
                <span className={ruleCase ? 'ok' : ''}>
                  {ruleCase ? <Check size={12} /> : <CheckCircle2 size={12} />}
                  {fr ? 'Minuscules et majuscules' : 'Lowercase & uppercase'}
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
                  required
                  placeholder={fr ? 'votre@email.com' : 'your@email.com'}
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
                  placeholder={fr ? 'Mot de passe' : 'Password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  className="auth-eye-btn"
                  onClick={() => setShowPwd((s) => !s)}
                  aria-label={showPwd ? 'Hide password' : 'Show password'}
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
                ? fr
                  ? 'Connexion...'
                  : 'Please wait...'
                : mode === 'register'
                  ? fr
                    ? 'Créer un compte'
                    : 'Create account'
                  : fr
                    ? 'Se connecter'
                    : 'Sign in'}
            </span>
            <span className="auth-submit-circle">
              <ArrowRight size={15} />
            </span>
          </button>
        </form>

        <div className="auth-footnote">
          © 2026 Menzil Technologies ·{' '}
          {fr
            ? 'Authentification PostgreSQL chiffrée'
            : 'Encrypted PostgreSQL authentication'}
        </div>
      </div>
    </div>
  );
};
