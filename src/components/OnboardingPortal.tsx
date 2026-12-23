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
import type { IdDocType, Lease, Tenant } from '../types';
import { useApp } from '../context/AppContext';
import { getTranslations } from '../utils/i18n';
import { formatDate, formatMoney } from '../utils/currency';
import { ReceiptModal } from './ReceiptModal';

interface OnboardingPortalProps {
  token: string;
  isPreview?: boolean;
  onExit: () => void;
}

export const OnboardingPortal: React.FC<OnboardingPortalProps> = ({
  token,
  isPreview,
  onExit,
}) => {
  const { state, completeOnboarding } = useApp();
  const t = getTranslations(state.language);
  const lang = state.language;
  const cur = state.currency;

  const invite = state.onboardingInvites.find((i) => i.token === token);
  const property = invite
    ? state.properties.find((p) => p.id === invite.propertyId)
    : undefined;

  const [step, setStep] = useState<1 | 2 | 3 | 4>(
    invite?.status === 'completed' ? 4 : 1
  );

  const [fullName, setFullName] = useState(invite?.tenantName || '');
  const [phone, setPhone] = useState(invite?.tenantPhone || '+212 6 ');
  const [email, setEmail] = useState(invite?.tenantEmail || '');
  const [idType, setIdType] = useState<IdDocType>('cin');
  const [idNumber, setIdNumber] = useState('BK742918');
  const [profession, setProfession] = useState(
    lang === 'fr' ? 'Ingénieur financier' : 'Financial Engineer'
  );
  const [idDocDataUrl, setIdDocDataUrl] = useState<string | undefined>(undefined);
  const [idDocName, setIdDocName] = useState<string | undefined>(undefined);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [hasSigned, setHasSigned] = useState(false);
  const [completedResult, setCompletedResult] = useState<{
    tenant: Tenant;
    lease: Lease;
  } | null>(null);
  const [showLeaseModal, setShowLeaseModal] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);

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

  if (!invite || !property) {
    return (
      <div className="onboarding-page">
        <div className="onboarding-card" style={{ padding: 32, textAlign: 'center' }}>
          <h2 style={{ marginTop: 0 }}>
            {lang === 'fr' ? 'Lien d’intégration introuvable' : 'Onboarding link not found'}
          </h2>
          <p style={{ color: 'var(--text-secondary)' }}>
            {lang === 'fr'
              ? 'Ce lien de bail a expiré ou n’existe pas.'
              : 'This lease link is invalid or has expired.'}
          </p>
          <button type="button" className="btn btn-primary" onClick={onExit}>
            {t.onboarding.backToApp}
          </button>
        </div>
      </div>
    );
  }

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIdDocName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setIdDocDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleUseDemoCin = () => {
    // Generate a clean SVG specimen of a Moroccan CIN card so preview works offline
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="280" viewBox="0 0 480 280">
      <rect width="480" height="280" rx="18" fill="#f1f5f9" stroke="#0d7a67" stroke-width="2"/>
      <rect width="480" height="54" rx="18" fill="#0d7a67"/>
      <text x="24" y="34" fill="#ffffff" font-family="sans-serif" font-size="16" font-weight="700">ROYAUME DU MAROC — CARTE NATIONALE D'IDENTITÉ (CIN)</text>
      <rect x="28" y="78" width="104" height="128" rx="10" fill="#cbd5e1"/>
      <circle cx="80" cy="122" r="24" fill="#94a3b8"/>
      <path d="M46 190 C46 164 114 164 114 190" fill="#94a3b8"/>
      <text x="156" y="106" fill="#64748b" font-family="sans-serif" font-size="12">NOM &amp; PRÉNOM</text>
      <text x="156" y="128" fill="#0f172a" font-family="sans-serif" font-size="18" font-weight="700">${fullName || 'AMINE BERRADA'}</text>
      <text x="156" y="162" fill="#64748b" font-family="sans-serif" font-size="12">N° CIN</text>
      <text x="156" y="184" fill="#0d7a67" font-family="monospace" font-size="18" font-weight="700">${idNumber || 'BK742918'}</text>
      <text x="156" y="220" fill="#64748b" font-family="sans-serif" font-size="11">SPÉCIMEN DE DÉMONSTRATION — VÉRIFIÉ</text>
    </svg>`;
    const encoded = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    setIdDocDataUrl(encoded);
    setIdDocName(`CIN_${idNumber || 'SPECIMEN'}.svg`);
  };

  const getPointerPos = (
    e: React.PointerEvent<HTMLCanvasElement>
  ): { x: number; y: number } => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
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

  const handleFinish = () => {
    if (!canvasRef.current || !hasSigned || !acceptedTerms) return;
    const signatureDataUrl = canvasRef.current.toDataURL('image/png');
    const result = completeOnboarding({
      token: invite.token,
      fullName,
      phone,
      email,
      idType,
      idNumber,
      profession,
      idDocumentDataUrl: idDocDataUrl,
      idDocumentName: idDocName,
      signatureDataUrl,
    });
    if (result) {
      setCompletedResult(result);
    }
    setStep(4);
  };

  const existingCompletedTenant =
    completedResult?.tenant ||
    (invite.tenantId
      ? state.tenants.find((x) => x.id === invite.tenantId)
      : undefined);
  const existingCompletedLease =
    completedResult?.lease ||
    (invite.leaseId
      ? state.leases.find((l) => l.id === invite.leaseId)
      : undefined);

  return (
    <div className="onboarding-page">
      {isPreview && (
        <div className="onboarding-preview-bar">
          <span>{t.onboarding.previewBanner}</span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onExit}
          >
            <ArrowLeft size={13} />
            <span>{t.common.close}</span>
          </button>
        </div>
      )}

      <div className="onboarding-card">
        {/* Header */}
        <div className="onboarding-header">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div className="brand-mark" style={{ width: 28, height: 28, fontSize: 13 }}>
                M
              </div>
              <span style={{ fontWeight: 700, fontSize: 15 }}>Menzil</span>
            </div>
            <span className="badge badge-success">
              <ShieldCheck size={12} />
              {t.onboarding.badge}
            </span>
          </div>

          <h1 style={{ fontSize: 20, margin: '14px 0 4px', letterSpacing: '-0.02em' }}>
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
                  className={`step-pill ${
                    step === s.num ? 'active' : step > s.num ? 'done' : ''
                  }`}
                >
                  <span>{step > s.num ? '✓' : s.num}</span>
                  <span>{s.label}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Body */}
        <div style={{ padding: '20px 24px 24px', display: 'flex', flexDirection: 'column', gap: 18 }}>
          {/* Lease Recap Box */}
          <div
            style={{
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border-subtle)',
              borderRadius: 12,
              padding: '14px 16px',
            }}
          >
            <div style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--text-muted)' }}>
              {t.onboarding.leaseRecap}
            </div>
            <div style={{ fontWeight: 700, fontSize: 15, marginTop: 4 }}>
              {property.name}
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
              {property.address}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--border-subtle)' }}>
              <div>
                <div className="prop-metric-label">{lang === 'fr' ? 'Loyer HC' : 'Base rent'}</div>
                <div className="prop-metric-val num">
                  {formatMoney(invite.baseRentMad, cur, lang)}
                </div>
              </div>
              <div>
                <div className="prop-metric-label">Syndic</div>
                <div className="prop-metric-val num">
                  {formatMoney(invite.syndicMad, cur, lang)}
                </div>
              </div>
              <div>
                <div className="prop-metric-label">{t.properties.deposit}</div>
                <div className="prop-metric-val num">
                  {formatMoney(invite.depositMad, cur, lang)}
                </div>
              </div>
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 8 }}>
              {t.tenants.startDate}: <strong>{formatDate(invite.startDate, lang)}</strong> ·{' '}
              {invite.durationMonths} {lang === 'fr' ? 'mois' : 'months'}
            </div>
          </div>

          {/* Step 1: Confirm Details */}
          {step === 1 && (
            <div className="form-grid">
              <div className="form-field full">
                <label>{t.tenants.tenantName}</label>
                <input
                  className="input"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                />
              </div>
              <div className="form-field">
                <label>{t.tenants.tenantPhone}</label>
                <input
                  className="input"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
              <div className="form-field">
                <label>{t.tenants.tenantEmail}</label>
                <input
                  type="email"
                  className="input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              <div className="form-field">
                <label>{t.onboarding.idType}</label>
                <select
                  className="select"
                  value={idType}
                  onChange={(e) => setIdType(e.target.value as IdDocType)}
                >
                  <option value="cin">CIN (Carte Nationale)</option>
                  <option value="passport">Passeport</option>
                  <option value="rc">Registre de Commerce (RC)</option>
                </select>
              </div>
              <div className="form-field">
                <label>{t.onboarding.idNumber}</label>
                <input
                  className="input mono"
                  value={idNumber}
                  onChange={(e) => setIdNumber(e.target.value)}
                />
              </div>
              <div className="form-field full">
                <label>{t.onboarding.profession}</label>
                <input
                  className="input"
                  value={profession}
                  onChange={(e) => setProfession(e.target.value)}
                />
              </div>
              <div className="form-field full" style={{ marginTop: 4 }}>
                <button
                  type="button"
                  className="btn btn-primary btn-lg"
                  disabled={!fullName.trim() || !idNumber.trim()}
                  onClick={() => setStep(2)}
                >
                  {t.onboarding.next}
                </button>
              </div>
            </div>
          )}

          {/* Step 2: Upload CIN / Passport */}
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
                  accept="image/*,.pdf"
                  style={{ display: 'none' }}
                  onChange={handleFileUpload}
                />
                <UploadCloud size={28} color="var(--accent)" />
                <div style={{ fontWeight: 600, marginTop: 8 }}>{t.onboarding.uploadButton}</div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 3 }}>
                  JPG, PNG, PDF · Max 10 MB
                </div>
              </label>

              {!idDocDataUrl && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleUseDemoCin}
                >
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
                  {idDocDataUrl.startsWith('data:image') && (
                    <img
                      src={idDocDataUrl}
                      alt="Uploaded ID preview"
                      style={{ width: '100%', maxHeight: 190, objectFit: 'contain', borderRadius: 8 }}
                    />
                  )}
                </div>
              )}

              <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ flex: 1 }}
                  onClick={() => setStep(1)}
                >
                  {t.onboarding.back}
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ flex: 2 }}
                  disabled={!idDocDataUrl}
                  onClick={() => setStep(3)}
                >
                  {t.onboarding.next}
                </button>
              </div>
            </div>
          )}

          {/* Step 3: Electronic Signature */}
          {step === 3 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 15 }}>{t.onboarding.signTitle}</div>
                  <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                    {t.onboarding.signDesc}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={clearCanvas}
                >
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

              <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ flex: 1 }}
                  onClick={() => setStep(2)}
                >
                  {t.onboarding.back}
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ flex: 2 }}
                  disabled={!hasSigned || !acceptedTerms}
                  onClick={handleFinish}
                >
                  {t.onboarding.submit}
                </button>
              </div>
            </div>
          )}

          {/* Step 4: Completed */}
          {step === 4 && (
            <div style={{ textAlign: 'center', padding: '10px 4px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
              <CheckCircle2 size={46} color="var(--success)" />
              <div style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>
                {lang === 'fr'
                  ? `Le bien « ${property.name} » est désormais actif dans votre portefeuille locatif.`
                  : `"${property.name}" is now marked as occupied with the signed lease attached.`}
              </div>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
                {existingCompletedTenant && existingCompletedLease && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setShowLeaseModal(true)}
                  >
                    <FileCheck2 size={15} />
                    <span>{t.tenants.leaseSummary}</span>
                  </button>
                )}
                <button type="button" className="btn btn-primary" onClick={onExit}>
                  {t.onboarding.backToApp}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {showLeaseModal && existingCompletedTenant && existingCompletedLease && (
        <ReceiptModal
          mode="lease"
          lease={existingCompletedLease}
          property={property}
          tenant={existingCompletedTenant}
          onClose={() => setShowLeaseModal(false)}
        />
      )}
    </div>
  );
};
