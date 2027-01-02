import React, { useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  CreditCard,
  LogOut,
  Mail,
  MapPin,
  Phone,
  RotateCcw,
  Save,
  ShieldCheck,
  User,
} from 'lucide-react';
import type { AuthConfig, AuthUser, LandlordProfile, NavTab } from '../types';
import { useApp } from '../context/AppContext';
import { tr } from '../utils/i18n';

interface AdminPageProps {
  authUser: AuthUser;
  authConfig?: AuthConfig | null;
  onNavigate?: (tab: NavTab) => void;
  onLogout?: () => void;
}

const PROFILE_FIELDS: (keyof LandlordProfile)[] = [
  'name',
  'company',
  'city',
  'phone',
  'email',
  'address',
  'legalName',
  'ice',
  'rib',
];

export const AdminPage: React.FC<AdminPageProps> = ({ authUser, onLogout }) => {
  const { state, updateLandlord } = useApp();
  const lang = state.language;

  const [draft, setDraft] = useState<LandlordProfile>(() => ({ ...state.landlord }));
  const [saving, setSaving] = useState(false);
  const [savedSnapshot, setSavedSnapshot] = useState<string>(() =>
    JSON.stringify(state.landlord)
  );

  const serverSnapshot = useMemo(() => JSON.stringify(state.landlord), [state.landlord]);
  const isDirty = useMemo(() => JSON.stringify(draft) !== savedSnapshot, [draft, savedSnapshot]);

  // If PostgreSQL finishes loading fresh values while user hasn't edited anything, show them automatically
  const activeDraft = !isDirty && serverSnapshot !== savedSnapshot ? state.landlord : draft;

  const updateField = (key: keyof LandlordProfile, value: string) => {
    setDraft({ ...activeDraft, [key]: value });
  };

  const completionPct = useMemo(() => {
    const filled = PROFILE_FIELDS.filter((k) => Boolean(String(activeDraft[k] ?? '').trim())).length;
    return Math.round((filled / PROFILE_FIELDS.length) * 100);
  }, [activeDraft]);

  const displayName = activeDraft.name || authUser.fullName || 'MarrakechHost';
  const initials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .map((s) => s[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    updateLandlord(activeDraft);
    setDraft({ ...activeDraft });
    setSavedSnapshot(JSON.stringify(activeDraft));
    window.setTimeout(() => setSaving(false), 600);
  };

  const handleReset = () => {
    setDraft({ ...state.landlord });
    setSavedSnapshot(serverSnapshot);
  };

  const providerLabel =
    authUser.authProvider === 'google'
      ? 'Google'
      : authUser.authProvider === 'both'
        ? tr(lang, 'Google & Email', 'Google & Email', 'Google والبريد الإلكتروني')
        : tr(lang, 'Email & mot de passe', 'Email & password', 'البريد الإلكتروني وكلمة المرور');

  return (
    <div className="mh-profile-page">
      {/* Page Header */}
      <div className="mh-guests-header">
        <div>
          <span className="mh-eyebrow">
            {tr(lang, 'MON COMPTE HÔTE', 'HOST ACCOUNT', 'حساب المضيف')}
          </span>
          <h1>{tr(lang, 'Mon profil', 'My Profile', 'ملفي الشخصي')}</h1>
          <p>
            {tr(
              lang,
              'Modifiez vos informations personnelles, votre adresse et vos coordonnées légales utilisées sur vos contrats.',
              'Update your personal details, contact info, and legal details printed on your contracts.',
              'حدّث بياناتك الشخصية ومعلومات التواصل والبيانات القانونية المستخدمة في عقودك.'
            )}
          </p>
        </div>
      </div>

      {/* Hero Profile Card */}
      <div className="mh-profile-hero">
        <div className="mh-profile-hero-bg" aria-hidden="true" />
        <div className="mh-profile-hero-content">
          <div className="mh-profile-identity">
            {authUser.avatarUrl ? (
              <img
                src={authUser.avatarUrl}
                alt={displayName}
                className="mh-profile-avatar"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="mh-profile-avatar initials">{initials}</div>
            )}
            <div style={{ minWidth: 0 }}>
              <div className="mh-profile-name-row">
                <h2>{displayName}</h2>
                <span className="mh-profile-badge">
                  <ShieldCheck size={12} />
                  <span>{tr(lang, 'Hôte Admin', 'Host Admin', 'مضيف مشرف')}</span>
                </span>
              </div>
              <div className="mh-profile-meta">
                <span>
                  <Mail size={13} />
                  <span dir="ltr">{activeDraft.email || authUser.email}</span>
                </span>
                {activeDraft.phone && (
                  <span>
                    <Phone size={13} />
                    <span dir="ltr">{activeDraft.phone}</span>
                  </span>
                )}
                {activeDraft.city && (
                  <span>
                    <MapPin size={13} />
                    {activeDraft.city}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="mh-profile-completion">
            <div className="mh-profile-comp-head">
              <span>{tr(lang, 'Profil complété', 'Profile completeness', 'اكتمال الملف')}</span>
              <strong className="num" dir="ltr">{completionPct}%</strong>
            </div>
            <div className="mh-profile-comp-track">
              <div
                className="mh-profile-comp-fill"
                style={{ width: `${completionPct}%` }}
              />
            </div>
            <div className="mh-profile-comp-hint">
              {completionPct === 100
                ? tr(
                    lang,
                    'Prêt pour vos contrats & reçus.',
                    'Ready for all contracts & receipts.',
                    'جاهز لجميع العقود والإيصالات.'
                  )
                : tr(
                    lang,
                    'Complétez vos infos pour vos contrats officiels.',
                    'Fill remaining details for your official contracts.',
                    'أكمل البيانات المتبقية لإصدار عقودك الرسمية.'
                  )}
            </div>
          </div>
        </div>
      </div>

      {/* Main Profile Form */}
      <form className="mh-profile-form" onSubmit={handleSave}>
        <div className="mh-profile-grid">
          {/* Card 1: Personal & Contact */}
          <section className="mh-profile-card">
            <div className="mh-profile-card-head">
              <div className="mh-profile-card-icon coral">
                <User size={16} />
              </div>
              <div>
                <h3>{tr(lang, 'Informations personnelles', 'Personal information', 'المعلومات الشخصية')}</h3>
                <p>
                  {tr(
                    lang,
                    'Votre identité et vos coordonnées visibles par vos voyageurs.',
                    'Your identity and contact details shown to guests.',
                    'هويتك وبيانات التواصل الظاهرة لضيوفك.'
                  )}
                </p>
              </div>
            </div>

            <div className="mh-profile-fields">
              <label className="form-group" style={{ margin: 0 }}>
                <span className="label">{tr(lang, 'Nom complet', 'Full name', 'الاسم الكامل')}</span>
                <input
                  className="input"
                  value={activeDraft.name}
                  onChange={(e) => updateField('name', e.target.value)}
                  placeholder={tr(lang, 'Fakhredine...', 'Fakhredine...', 'فخر الدين...')}
                />
              </label>

              <label className="form-group" style={{ margin: 0 }}>
                <span className="label">{tr(lang, 'Marque / Entreprise', 'Brand / Company', 'العلامة / الشركة')}</span>
                <input
                  className="input"
                  value={activeDraft.company}
                  onChange={(e) => updateField('company', e.target.value)}
                  placeholder="MarrakechHost"
                />
              </label>

              <label className="form-group" style={{ margin: 0 }}>
                <span className="label">{tr(lang, 'Téléphone', 'Phone', 'الهاتف')}</span>
                <input
                  className="input"
                  dir="ltr"
                  value={activeDraft.phone}
                  onChange={(e) => updateField('phone', e.target.value)}
                  placeholder="+212 6 ..."
                />
              </label>

              <label className="form-group" style={{ margin: 0 }}>
                <span className="label">{tr(lang, 'Ville', 'City', 'المدينة')}</span>
                <input
                  className="input"
                  value={activeDraft.city}
                  onChange={(e) => updateField('city', e.target.value)}
                  placeholder={tr(lang, 'Marrakech', 'Marrakech', 'مراكش')}
                />
              </label>

              <label className="form-group mh-span-2" style={{ margin: 0 }}>
                <span className="label">{tr(lang, 'Email de contact', 'Contact email', 'البريد الإلكتروني للتواصل')}</span>
                <input
                  className="input"
                  type="email"
                  dir="ltr"
                  value={activeDraft.email}
                  onChange={(e) => updateField('email', e.target.value)}
                  placeholder="contact@marrakechhost.com"
                />
              </label>

              <label className="form-group mh-span-2" style={{ margin: 0 }}>
                <span className="label">{tr(lang, 'Adresse', 'Address', 'العنوان')}</span>
                <input
                  className="input"
                  value={activeDraft.address}
                  onChange={(e) => updateField('address', e.target.value)}
                  placeholder={tr(
                    lang,
                    'Guéliz, Marrakech, Maroc',
                    'Gueliz, Marrakech, Morocco',
                    'جيليز، مراكش، المغرب'
                  )}
                />
              </label>
            </div>
          </section>

          {/* Card 2: Legal & Payout */}
          <section className="mh-profile-card">
            <div className="mh-profile-card-head">
              <div className="mh-profile-card-icon slate">
                <Building2 size={16} />
              </div>
              <div>
                <h3>{tr(lang, 'Informations légales & paiement', 'Legal & bank details', 'البيانات القانونية والبنكية')}</h3>
                <p>
                  {tr(
                    lang,
                    'Optionnel — utilisé sur vos contrats et quittances.',
                    'Optional — displayed on your contracts and receipts.',
                    'اختياري — يُعرض في عقودك وإيصالاتك.'
                  )}
                </p>
              </div>
            </div>

            <div className="mh-profile-fields">
              <label className="form-group" style={{ margin: 0 }}>
                <span className="label">{tr(lang, 'Nom légal (Auto-Entrepreneur)', 'Legal name', 'الاسم القانوني (مقاول ذاتي)')}</span>
                <input
                  className="input"
                  value={activeDraft.legalName || ''}
                  onChange={(e) => updateField('legalName', e.target.value)}
                />
              </label>

              <label className="form-group" style={{ margin: 0 }}>
                <span className="label">{tr(lang, 'N° Auto-Entrepreneur', 'Auto-Entrepreneur No.', 'رقم المقاول الذاتي')}</span>
                <input
                  className="input mono"
                  dir="ltr"
                  value={activeDraft.aeNumber || ''}
                  onChange={(e) => updateField('aeNumber', e.target.value)}
                />
              </label>

              <label className="form-group" style={{ margin: 0 }}>
                <span className="label">{tr(lang, 'ICE', 'ICE', 'المعرف الموحد للمقاولة (ICE)')}</span>
                <input
                  className="input mono"
                  dir="ltr"
                  value={activeDraft.ice}
                  onChange={(e) => updateField('ice', e.target.value)}
                />
              </label>

              <label className="form-group" style={{ margin: 0 }}>
                <span className="label">{tr(lang, 'Identifiant Fiscal (IF)', 'Tax ID (IF)', 'التعريف الضريبي (IF)')}</span>
                <input
                  className="input mono"
                  dir="ltr"
                  value={activeDraft.taxId || ''}
                  onChange={(e) => updateField('taxId', e.target.value)}
                />
              </label>

              <label className="form-group mh-span-2" style={{ margin: 0 }}>
                <span className="label">{tr(lang, 'Taxe Professionnelle (TP)', 'Business Tax (TP)', 'الضريبة المهنية (TP)')}</span>
                <input
                  className="input mono"
                  dir="ltr"
                  value={activeDraft.businessTax || ''}
                  onChange={(e) => updateField('businessTax', e.target.value)}
                />
              </label>

              <label className="form-group mh-span-2" style={{ margin: 0 }}>
                <span className="label" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <CreditCard size={12} />
                  {tr(lang, 'RIB bancaire', 'Bank RIB', 'رقم الحساب البنكي (RIB)')}
                </span>
                <input
                  className="input mono"
                  dir="ltr"
                  value={activeDraft.rib}
                  onChange={(e) => updateField('rib', e.target.value)}
                  placeholder="000 000 0000000000000000 00"
                />
              </label>
            </div>
          </section>
        </div>

        {/* Save Bar */}
        <div className="mh-profile-savebar">
          <div className="mh-profile-save-status">
            {isDirty ? (
              <span className="mh-dirty-pill">
                {tr(lang, 'Modifications non enregistrées', 'Unsaved changes', 'تغييرات غير محفوظة')}
              </span>
            ) : (
              <span className="mh-clean-pill">
                <CheckCircle2 size={14} />
                {tr(lang, 'Profil à jour', 'Profile up to date', 'الملف محدّث')}
              </span>
            )}
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {isDirty && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleReset}
                disabled={saving}
              >
                <RotateCcw size={14} />
                <span>{tr(lang, 'Annuler', 'Reset', 'إلغاء التعديلات')}</span>
              </button>
            )}
            <button
              type="submit"
              className="btn btn-primary"
              disabled={saving}
            >
              <Save size={14} />
              <span>
                {saving
                  ? tr(lang, 'Enregistrement...', 'Saving...', 'جاري الحفظ...')
                  : tr(lang, 'Enregistrer mon profil', 'Save profile', 'حفظ ملفي الشخصي')}
              </span>
            </button>
          </div>
        </div>
      </form>

      {/* Compact Signed-in Account Strip */}
      <div className="mh-profile-account-strip">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <ShieldCheck size={16} color="#059669" />
          <div style={{ fontSize: 13, color: 'var(--text-secondary)', minWidth: 0 }}>
            {tr(lang, 'Connecté avec', 'Signed in as', 'مسجّل الدخول باسم')}{' '}
            <strong dir="ltr" style={{ color: 'var(--text-primary)' }}>{authUser.email}</strong>
            {' · '}
            <span>{providerLabel}</span>
          </div>
        </div>
        {onLogout && (
          <button
            type="button"
            className="btn btn-danger-soft btn-sm"
            onClick={onLogout}
          >
            <LogOut size={14} />
            <span>{tr(lang, 'Déconnexion', 'Sign out', 'تسجيل الخروج')}</span>
          </button>
        )}
      </div>
    </div>
  );
};
