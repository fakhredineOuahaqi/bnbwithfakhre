import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Eraser,
  FileCheck2,
  ShieldCheck,
  Sparkles,
  UploadCloud,
} from 'lucide-react';
import type { IdDocType, Language, PropertyType } from '../types';
import { getTranslations } from '../utils/i18n';
import { formatDate, formatMoney } from '../utils/currency';
import { resolvePropertyImage } from '../utils/propertyAssets';
import { BrandLoader } from './BrandLoader';

interface OnboardingPortalProps {
  token: string;
  isPreview?: boolean;
  onExit: () => void;
  language?: Language;
}

interface RemoteInvite {
  token: string;
  propertyId: string;
  tenantName: string;
  tenantPhone: string;
  tenantEmail: string;
  leaseType: 'residential' | 'commercial';
  baseRentMad: number;
  syndicMad: number;
  depositMad: number;
  startDate: string;
  durationMonths: number;
  status: 'pending' | 'completed';
  completedAt?: string;
}

interface RemoteProperty {
  id: string;
  name: string;
  type: PropertyType;
  city: string;
  neighborhood: string;
  address: string;
  surfaceSqm: number;
  imageUrl?: string;
}

interface RemoteLandlord {
  name: string;
  company: string;
  city: string;
  address: string;
  phone: string;
  email: string;
  ice: string;
}

const ALLOWED_UPLOAD_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'application/pdf',
]);

export const OnboardingPortal: React.FC<OnboardingPortalProps> = ({
  token,
  isPreview,
  onExit,
  language = 'fr',
}) => {
  const t = getTranslations(language);
  const lang = language;
  const ar = lang === 'ar';
  const fr = lang === 'fr';
  const tx = (frText: string, enText: string, arText: string) => (ar ? arText : fr ? frText : enText);
  const cur = 'MAD' as const;

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [invite, setInvite] = useState<RemoteInvite | null>(null);
  const [property, setProperty] = useState<RemoteProperty | null>(null);
  const [landlord, setLandlord] = useState<RemoteLandlord | null>(null);

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('+212 6 ');
  const [email, setEmail] = useState('');
  const [idType, setIdType] = useState<IdDocType>('cin');
  const [idNumber, setIdNumber] = useState('');
  const [profession, setProfession] = useState('');
  const [idDocDataUrl, setIdDocDataUrl] = useState<string | undefined>(undefined);
  const [idDocName, setIdDocName] = useState<string | undefined>(undefined);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [hasSigned, setHasSigned] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    fetch(`/api/onboarding?token=${encodeURIComponent(token)}`, {
      credentials: 'same-origin',
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(
            data.error === 'expired'
              ? tx(
                  'Ce lien d’intégration a expiré.',
                  'This onboarding link has expired.',
                  'انتهت صلاحية رابط التسجيل هذا.'
                )
              : tx(
                  'Lien d’intégration introuvable ou révoqué.',
                  'Onboarding link not found or revoked.',
                  'رابط التسجيل غير موجود أو تم إلغاؤه.'
                )
          );
        }
        return data;
      })
      .then((data) => {
        if (cancelled) return;
        const inv = data.invite as RemoteInvite;
        setInvite(inv);
        setProperty({
          ...(data.property as RemoteProperty),
          imageUrl: resolvePropertyImage(data.property?.imageUrl),
        });
        setLandlord(data.landlord as RemoteLandlord);
        setFullName(inv.tenantName || '');
        setPhone(inv.tenantPhone || '+212 6 ');
        setEmail(inv.tenantEmail || '');
        if (inv.status === 'completed') {
          setStep(4);
        }
      })
      .catch((err) => {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : 'Unable to load invite.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, lang]);

  useEffect(() => {
    if (step === 3 && canvasRef.current) {
      const ctx = canvasRef.current.getContext('2d');
      if (ctx) {
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2.4;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
      }
    }
  }, [step]);

  if (loading) {
    return (
      <div className="onboarding-page" dir={ar ? 'rtl' : 'ltr'}>
        <div className="onboarding-card">
          <BrandLoader
            mode="panel"
            caption={tx('Intégration sécurisée', 'Secure Onboarding', 'تسجيل آمن')}
            label={tx('Préparation de votre bail...', 'Preparing your lease...', 'جارٍ تجهيز عقد الإيجار...')}
            secureNote={tx('Connexion chiffrée · Loi 09-08', 'Encrypted · Law 09-08', 'اتصال مشفّر · القانون \u206609-08\u2069')}
          />
        </div>
      </div>
    );
  }

  if (loadError || !invite || !property) {
    return (
      <div className="onboarding-page" dir={ar ? 'rtl' : 'ltr'}>
        <div className="onboarding-card" style={{ padding: 32, textAlign: 'center' }}>
          <h2 style={{ marginTop: 0 }}>
            {tx('Lien d’intégration introuvable', 'Onboarding link unavailable', 'رابط التسجيل غير متاح')}
          </h2>
          <p style={{ color: 'var(--text-secondary)' }}>{loadError}</p>
          <button type="button" className="btn btn-primary" onClick={onExit}>
            {t.onboarding.backToApp}
          </button>
        </div>
      </div>
    );
  }

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    setUploadError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_UPLOAD_TYPES.has(file.type.toLowerCase())) {
      setUploadError(
        tx(
          'Format non autorisé. Utilisez PNG, JPG, WEBP ou PDF uniquement.',
          'Unsupported file type. Use PNG, JPG, WEBP, or PDF only.',
          'صيغة الملف غير مدعومة. يرجى استخدام PNG أو JPG أو WEBP أو PDF فقط.'
        )
      );
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setUploadError(
        tx(
          'Le fichier dépasse la limite de 4 Mo.',
          'File exceeds the 4 MB limit.',
          'يتجاوز حجم الملف الحد الأقصى المسموح به (4 ميغابايت).'
        )
      );
      return;
    }

    setIdDocName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setIdDocDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  // Safe Canvas 2D PNG specimen (zero SVG template string injection / XSS risk!)
  const handleUseDemoCin = () => {
    setUploadError(null);
    const c = document.createElement('canvas');
    c.width = 480;
    c.height = 280;
    const ctx = c.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, 480, 280);
    ctx.fillStyle = '#ff385c';
    ctx.fillRect(0, 0, 480, 56);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText('ROYAUME DU MAROC — CIN (SPÉCIMEN DÉMO)', 22, 34);

    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(26, 78, 102, 126);
    ctx.fillStyle = '#94a3b8';
    ctx.beginPath();
    ctx.arc(77, 122, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(46, 152, 62, 40);

    ctx.fillStyle = '#64748b';
    ctx.font = '12px sans-serif';
    ctx.fillText('NOM & PRÉNOM', 152, 106);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText((fullName || 'AMINE BERRADA').slice(0, 26), 152, 130);

    ctx.fillStyle = '#64748b';
    ctx.font = '12px sans-serif';
    ctx.fillText('N° DOCUMENT', 152, 166);
    ctx.fillStyle = '#ff385c';
    ctx.font = 'bold 18px monospace';
    ctx.fillText((idNumber || 'BK742918').toUpperCase().slice(0, 20), 152, 190);

    ctx.fillStyle = '#64748b';
    ctx.font = '11px sans-serif';
    ctx.fillText('SPÉCIMEN DE DÉMONSTRATION — PNG SÉCURISÉ', 152, 232);

    const png = c.toDataURL('image/png');
    setIdDocDataUrl(png);
    setIdDocName(`CIN_${(idNumber || 'SPECIMEN').toUpperCase()}.png`);
  };

  const getPointerPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (canvas.width / rect.width),
      y: (e.clientY - rect.top) * (canvas.height / rect.height),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const pos = getPointerPos(e);
    drawingRef.current = true;
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;
    const pos = getPointerPos(e);
    ctx.lineTo(pos.x, pos.y);
    ctx.stroke();
    setHasSigned(true);
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
  };

  const clearCanvas = () => {
    if (!canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
    setHasSigned(false);
  };

  const handleFinish = async () => {
    if (!canvasRef.current || !hasSigned || !acceptedTerms || submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const signatureDataUrl = canvasRef.current.toDataURL('image/png');
      const res = await fetch('/api/onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          token: invite.token,
          fullName: fullName.trim(),
          phone: phone.trim(),
          email: email.trim(),
          idType,
          idNumber: idNumber.trim(),
          profession: profession.trim(),
          idDocumentDataUrl: idDocDataUrl,
          idDocumentName: idDocName,
          signatureDataUrl,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSubmitError(data.message || 'Unable to submit signed lease.');
        return;
      }
      setInvite((prev) => (prev ? { ...prev, status: 'completed' } : prev));
      setStep(4);
    } catch {
      setSubmitError(
        tx(
          'Erreur réseau. Veuillez réessayer.',
          'Network error. Please try again.',
          'خطأ في الشبكة. يرجى المحاولة مجددًا.'
        )
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="onboarding-page" dir={ar ? 'rtl' : 'ltr'} lang={lang}>
      {isPreview && (
        <div className="onboarding-preview-bar">
          <span>{t.onboarding.previewBanner}</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onExit}>
            <ArrowLeft size={13} className="rtl-flip" />
            <span>{t.common.close}</span>
          </button>
        </div>
      )}

      <div className="onboarding-card">
        <div className="onboarding-header">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div className="brand-mark" style={{ width: 28, height: 28, fontSize: 13 }}>
                M
              </div>
              <span style={{ fontWeight: 700, fontSize: 15 }}>{ar ? 'مراكش هوست' : 'MarrakechHost'}</span>
            </div>
            <span className="badge badge-success">
              <ShieldCheck size={12} />
              {t.onboarding.badge}
            </span>
          </div>

          <h1 style={{ fontSize: 20, margin: '14px 0 4px', letterSpacing: ar ? 0 : '-0.02em' }}>
            {step === 4 ? t.onboarding.successTitle : t.onboarding.welcomeTitle}
          </h1>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>
            {step === 4 ? t.onboarding.successDesc : t.onboarding.welcomeDesc}
          </p>

          {step < 4 && (
            <div className="stepper">
              {[
                { num: 1, label: t.onboarding.step1 },
                { num: 2, label: t.onboarding.step2 },
                { num: 3, label: t.onboarding.step3 },
              ].map((s) => (
                <div
                  key={s.num}
                  className={`step-pill ${step === s.num ? 'active' : step > s.num ? 'done' : ''}`}
                >
                  <span>{step > s.num ? '✓' : s.num}</span>
                  <span>{s.label}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div style={{ padding: '20px 24px 24px', display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div
            style={{
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border-subtle)',
              borderRadius: 12,
              padding: '14px 16px',
            }}
          >
            <div style={{ fontSize: 11.5, fontWeight: 700, textTransform: ar ? 'none' : 'uppercase', letterSpacing: ar ? 0 : '0.04em', color: 'var(--text-muted)' }}>
              {t.onboarding.leaseRecap} {landlord ? `· ${landlord.company}` : ''}
            </div>
            <div style={{ fontWeight: 700, fontSize: 15, marginTop: 4 }}>{property.name}</div>
            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>{property.address}</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--border-subtle)' }}>
              <div>
                <div className="prop-metric-label">{tx('Loyer HC', 'Base rent', 'الإيجار الأساسي')}</div>
                <div className="prop-metric-val num" dir="ltr">{formatMoney(invite.baseRentMad, cur, lang)}</div>
              </div>
              <div>
                <div className="prop-metric-label">{tx('Syndic', 'Syndic', 'السانديك')}</div>
                <div className="prop-metric-val num" dir="ltr">{formatMoney(invite.syndicMad, cur, lang)}</div>
              </div>
              <div>
                <div className="prop-metric-label">{t.properties.deposit}</div>
                <div className="prop-metric-val num" dir="ltr">{formatMoney(invite.depositMad, cur, lang)}</div>
              </div>
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 8 }}>
              {t.tenants.startDate}: <strong>{formatDate(invite.startDate, lang)}</strong> ·{' '}
              {invite.durationMonths} {tx('mois', 'months', 'أشهر')}
            </div>
          </div>

          {step === 1 && (
            <div className="form-grid">
              <div className="form-field full">
                <label>{t.tenants.tenantName}</label>
                <input className="input" value={fullName} onChange={(e) => setFullName(e.target.value)} />
              </div>
              <div className="form-field">
                <label>{t.tenants.tenantPhone}</label>
                <input type="tel" className="input" value={phone} onChange={(e) => setPhone(e.target.value)} />
              </div>
              <div className="form-field">
                <label>{t.tenants.tenantEmail}</label>
                <input type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              <div className="form-field">
                <label>{t.onboarding.idType}</label>
                <select className="select" value={idType} onChange={(e) => setIdType(e.target.value as IdDocType)}>
                  <option value="cin">{tx('CIN (Carte Nationale)', 'CIN (National ID)', 'البطاقة الوطنية (CNIE)')}</option>
                  <option value="passport">{tx('Passeport', 'Passport', 'جواز السفر')}</option>
                  <option value="rc">{tx('Registre de Commerce (RC)', 'Commercial Registry (RC)', 'السجل التجاري (RC)')}</option>
                </select>
              </div>
              <div className="form-field">
                <label>{t.onboarding.idNumber}</label>
                <input className="input mono" placeholder="Ex : BK742918" value={idNumber} onChange={(e) => setIdNumber(e.target.value)} />
              </div>
              <div className="form-field full">
                <label>{t.onboarding.profession}</label>
                <input className="input" value={profession} onChange={(e) => setProfession(e.target.value)} />
              </div>
              <div className="form-field full" style={{ marginTop: 4 }}>
                <button
                  type="button"
                  className="btn btn-primary btn-lg"
                  disabled={!fullName.trim() || idNumber.trim().length < 3}
                  onClick={() => setStep(2)}
                >
                  {t.onboarding.next}
                </button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: 15 }}>{t.onboarding.uploadTitle}</div>
                <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                  {t.onboarding.uploadDesc}
                </div>
              </div>

              <label className="upload-dropzone">
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,application/pdf"
                  style={{ display: 'none' }}
                  onChange={handleFileUpload}
                />
                <UploadCloud size={28} color="var(--accent)" />
                <div style={{ fontWeight: 600, marginTop: 8 }}>{t.onboarding.uploadButton}</div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 3 }}>
                  PNG, JPG, WEBP, PDF · Max 4 MB
                </div>
              </label>

              {uploadError && (
                <div className="auth-error-banner" role="alert">
                  {uploadError}
                </div>
              )}

              {!idDocDataUrl && (
                <button type="button" className="btn btn-secondary" onClick={handleUseDemoCin}>
                  <Sparkles size={15} />
                  <span>{t.onboarding.useSampleId}</span>
                </button>
              )}

              {idDocDataUrl && (
                <div style={{ border: '1px solid var(--border-strong)', borderRadius: 12, padding: 12, background: 'var(--bg-subtle)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                    <span className="badge badge-success">
                      <FileCheck2 size={12} />
                      {idDocName}
                    </span>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => {
                        setIdDocDataUrl(undefined);
                        setIdDocName(undefined);
                      }}
                    >
                      {t.common.delete}
                    </button>
                  </div>
                  {idDocDataUrl.startsWith('data:image/') && (
                    <img
                      src={idDocDataUrl}
                      alt="Uploaded ID preview"
                      style={{ width: '100%', maxHeight: 190, objectFit: 'contain', borderRadius: 8 }}
                    />
                  )}
                </div>
              )}

              <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
                <button type="button" className="btn btn-secondary" style={{ flex: 1 }} onClick={() => setStep(1)}>
                  {t.onboarding.back}
                </button>
                <button type="button" className="btn btn-primary" style={{ flex: 2 }} disabled={!idDocDataUrl} onClick={() => setStep(3)}>
                  {t.onboarding.next}
                </button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 15 }}>{t.onboarding.signTitle}</div>
                  <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>{t.onboarding.signDesc}</div>
                </div>
                <button type="button" className="btn btn-ghost btn-sm" onClick={clearCanvas}>
                  <Eraser size={14} />
                  <span>{t.onboarding.clearSignature}</span>
                </button>
              </div>

              <div className="signature-canvas-wrap">
                <canvas
                  ref={canvasRef}
                  width={460}
                  height={160}
                  style={{ width: '100%', height: 160, display: 'block', cursor: 'crosshair' }}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerLeave={handlePointerUp}
                />
              </div>

              <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, fontSize: 12.5, color: 'var(--text-secondary)', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={acceptedTerms}
                  onChange={(e) => setAcceptedTerms(e.target.checked)}
                  style={{ marginTop: 3 }}
                />
                <span>{t.onboarding.acceptTerms}</span>
              </label>

              {submitError && (
                <div className="auth-error-banner" role="alert">
                  {submitError}
                </div>
              )}

              <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
                <button type="button" className="btn btn-secondary" style={{ flex: 1 }} onClick={() => setStep(2)}>
                  {t.onboarding.back}
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ flex: 2 }}
                  disabled={!hasSigned || !acceptedTerms || submitting}
                  onClick={() => void handleFinish()}
                >
                  {submitting
                    ? tx('Enregistrement sécurisé...', 'Submitting securely...', 'جارٍ الحفظ الآمن...')
                    : t.onboarding.submit}
                </button>
              </div>
            </div>
          )}

          {step === 4 && (
            <div style={{ textAlign: 'center', padding: '10px 4px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
              <CheckCircle2 size={46} color="var(--success)" />
              <div style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>
                {tx(
                  `Votre dossier et votre bail signé pour « ${property.name} » ont été enregistrés de façon sécurisée dans la base PostgreSQL.`,
                  `Your ID and signed lease for "${property.name}" have been securely recorded in PostgreSQL.`,
                  `تم حفظ ملفك وعقد الإيجار الموقّع لعقار «${property.name}» بأمان.`
                )}
              </div>
              <button type="button" className="btn btn-primary" onClick={onExit}>
                {t.onboarding.backToApp}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
