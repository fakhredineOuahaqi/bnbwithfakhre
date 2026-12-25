import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Eraser,
  ExternalLink,
  FileCheck2,
  FileSignature,
  Globe,
  Lock,
  MapPin,
  Printer,
  RefreshCw,
  ShieldCheck,
  UploadCloud,
} from 'lucide-react';
import type { ClientContract, Language } from '../types';
import { DATA_PROTECTION_NOTICE } from '../data/houseRules';
import { formatDate, formatMoney } from '../utils/currency';
import { resolvePropertyImage } from '../utils/propertyAssets';
import { LegalContractDocument } from './LegalContractDocument';

interface ContractPortalProps {
  token: string;
  initialLanguage?: Language;
  isPreview?: boolean;
  onExit: () => void;
}

interface PublicProperty {
  id: string;
  name: string;
  city: string;
  neighborhood: string;
  address: string;
  googleMapsUrl?: string;
  imageUrl?: string;
}

interface PublicPlatform {
  name: string;
  legalName?: string;
  aeNumber?: string;
  taxId?: string;
  businessTax?: string;
  city: string;
  address?: string;
  ice?: string;
  phone: string;
  email: string;
}

const ALLOWED_UPLOAD_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'application/pdf',
]);

export const ContractPortal: React.FC<ContractPortalProps> = ({
  token,
  initialLanguage = 'fr',
  isPreview = false,
  onExit,
}) => {
  const [lang, setLang] = useState<Language>(initialLanguage);
  const fr = lang === 'fr';

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [contract, setContract] = useState<ClientContract | null>(null);
  const [property, setProperty] = useState<PublicProperty | null>(null);
  const [platform, setPlatform] = useState<PublicPlatform | null>(null);

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [rulesAccepted, setRulesAccepted] = useState(false);
  const [showDeclineBox, setShowDeclineBox] = useState(false);
  const [declineReason, setDeclineReason] = useState('');
  const [declining, setDeclining] = useState(false);

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [idType, setIdType] = useState<'cin' | 'passport' | 'rc'>('cin');
  const [idNumber, setIdNumber] = useState('');
  const [idDocDataUrl, setIdDocDataUrl] = useState<string>('');
  const [idDocName, setIdDocName] = useState<string>('');
  const [privacyConsent, setPrivacyConsent] = useState(false);
  const [finalConfirm, setFinalConfirm] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [hasStroke, setHasStroke] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<'addr' | 'maps' | null>(null);
  const [kycLoading, setKycLoading] = useState(false);
  const [kycSyncing, setKycSyncing] = useState(false);
  const [kycError, setKycError] = useState<string | null>(null);
  const [showManualUpload, setShowManualUpload] = useState(false);

  const copyText = (text: string, key: 'addr' | 'maps') => {
    void navigator.clipboard?.writeText(text).then(() => {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 2000);
    });
  };

  const applyKycContractUpdate = (updated: ClientContract) => {
    setContract(updated);
    if (updated.kycVerifiedName && !fullName.trim()) {
      setFullName(updated.kycVerifiedName);
    }
    if (updated.kycDocType === 'passport' || updated.kycDocType === 'cin' || updated.kycDocType === 'rc') {
      setIdType(updated.kycDocType);
    }
    if (updated.kycDocNumberMasked && !idNumber.trim()) {
      setIdNumber(updated.kycDocNumberMasked);
    }
  };

  const startKyc = async (forceNew = false) => {
    if (!contract || kycLoading) return;
    setKycLoading(true);
    setKycError(null);
    try {
      const res = await fetch('/api/onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          kind: 'kyc.start',
          token,
          fullName: fullName.trim(),
          phone: phone.trim(),
          language: lang,
          forceNew,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setKycError(
          data.message ||
            (fr
              ? 'La vérification automatique est temporairement indisponible.'
              : 'Automatic verification is temporarily unavailable.')
        );
        return;
      }
      if (data.contract) {
        applyKycContractUpdate(data.contract as ClientContract);
      }
      if (typeof data.kycUrl === 'string' && data.kycUrl.startsWith('https://')) {
        window.open(data.kycUrl, '_blank', 'noopener,noreferrer');
      }
    } catch {
      setKycError(fr ? 'Erreur réseau lors du lancement.' : 'Network error starting verification.');
    } finally {
      setKycLoading(false);
    }
  };

  const syncKyc = async (silent = false) => {
    if (!contract || kycSyncing) return;
    if (!silent) {
      setKycSyncing(true);
      setKycError(null);
    }
    try {
      const res = await fetch('/api/onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ kind: 'kyc.sync', token }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.contract) {
        applyKycContractUpdate(data.contract as ClientContract);
      } else if (!silent && !res.ok) {
        setKycError(data.message || (fr ? 'Impossible d’actualiser le statut.' : 'Could not refresh status.'));
      }
    } catch {
      if (!silent) setKycError(fr ? 'Erreur réseau.' : 'Network error.');
    } finally {
      if (!silent) setKycSyncing(false);
    }
  };

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    fetch(`/api/onboarding?contract=${encodeURIComponent(token)}`, {
      credentials: 'same-origin',
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(
            data.error === 'expired'
              ? initialLanguage === 'fr'
                ? 'Ce lien de contrat a expiré. Merci de contacter Menzil Concierge.'
                : 'This contract link has expired. Please contact Menzil Concierge.'
              : initialLanguage === 'fr'
                ? 'Lien de contrat introuvable ou révoqué.'
                : 'Contract link not found or revoked.'
          );
        }
        return data;
      })
      .then((data) => {
        if (cancelled) return;
        const c = data.contract as ClientContract;
        setContract(c);
        setProperty(
          data.property
            ? {
                ...(data.property as PublicProperty),
                imageUrl: resolvePropertyImage(data.property.imageUrl),
              }
            : null
        );
        setPlatform((data.platform as PublicPlatform) || null);
        setFullName(c.kycVerifiedName || c.userName || '');
        setPhone(c.userPhone || '');
        setEmail(c.userEmail || '');
        if (c.kycDocType === 'passport' || c.kycDocType === 'cin' || c.kycDocType === 'rc') {
          setIdType(c.kycDocType);
        }
        if (c.kycDocNumberMasked) {
          setIdNumber(c.kycDocNumberMasked);
        }
        if (c.status === 'signed' || c.status === 'declined' || c.status === 'cancelled') {
          setStep(4);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : 'Unable to load contract.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, initialLanguage]);

  // Auto-poll ID Analyzer status while guest is completing hosted DocuPass flow
  useEffect(() => {
    if (step !== 2 || !contract?.kycReference || contract.kycStatus !== 'pending') return;
    const timer = window.setInterval(() => {
      void syncKyc(true);
    }, 6000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, contract?.kycReference, contract?.kycStatus, token]);

  useEffect(() => {
    if (step === 3 && canvasRef.current) {
      const ctx = canvasRef.current.getContext('2d');
      if (ctx) {
        ctx.strokeStyle = '#14110f';
        ctx.lineWidth = 2.6;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
      }
    }
  }, [step]);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    setUploadError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (!ALLOWED_UPLOAD_TYPES.has(file.type.toLowerCase())) {
      setUploadError(
        fr
          ? 'Format non autorisé. Utilisez PNG, JPG, WEBP ou PDF uniquement.'
          : 'Unsupported file type. Use PNG, JPG, WEBP, or PDF only.'
      );
      e.target.value = '';
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setUploadError(fr ? 'Le fichier dépasse la limite de 4 Mo.' : 'File exceeds the 4 MB limit.');
      e.target.value = '';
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

  const getPointerPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (canvas.width / rect.width),
      y: (e.clientY - rect.top) * (canvas.height / rect.height),
    };
  };

  const startDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const p = getPointerPos(e);
    drawingRef.current = true;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
  };

  const moveDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;
    const p = getPointerPos(e);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    setHasStroke(true);
  };

  const endDraw = () => {
    drawingRef.current = false;
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasStroke(false);
  };

  const handleDecline = async () => {
    if (declining || !contract) return;
    setDeclining(true);
    setSubmitError(null);
    try {
      const res = await fetch('/api/onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          kind: 'contract.decline',
          token,
          reason: declineReason.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.contract) {
        setSubmitError(data.message || (fr ? 'Action impossible.' : 'Could not record refusal.'));
        return;
      }
      setContract(data.contract as ClientContract);
      setStep(4);
    } catch {
      setSubmitError(fr ? 'Erreur réseau. Veuillez réessayer.' : 'Network error. Please retry.');
    } finally {
      setDeclining(false);
    }
  };

  const handleSign = async () => {
    if (!canvasRef.current || !hasStroke || !finalConfirm || submitting || !contract) return;
    setSubmitting(true);
    setSubmitError(null);
    const kycApproved = contract.kycStatus === 'approved';
    try {
      const signatureDataUrl = canvasRef.current.toDataURL('image/png');
      const res = await fetch('/api/onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          kind: 'contract.sign',
          token,
          fullName: fullName.trim(),
          phone: phone.trim(),
          email: email.trim(),
          guestIdType: idType,
          guestIdNumber: idNumber.trim(),
          guestIdDocDataUrl: kycApproved ? '' : idDocDataUrl,
          guestIdDocName: kycApproved ? '' : idDocName,
          houseRulesAccepted: rulesAccepted,
          privacyConsentAccepted: privacyConsent,
          signatureDataUrl,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.contract) {
        setSubmitError(data.message || (fr ? 'Signature impossible.' : 'Unable to sign contract.'));
        return;
      }
      setContract(data.contract as ClientContract);
      if (data.property && typeof data.property === 'object') {
        const up = data.property as { address?: string; googleMapsUrl?: string };
        setProperty((prev) =>
          prev
            ? {
                ...prev,
                address: up.address || prev.address,
                googleMapsUrl: up.googleMapsUrl || prev.googleMapsUrl,
              }
            : prev
        );
      }
      setStep(4);
    } catch {
      setSubmitError(fr ? 'Erreur réseau. Veuillez réessayer.' : 'Network error. Please retry.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="onboarding-page">
        <div className="onboarding-card" style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)' }}>
          {fr ? 'Chargement sécurisé du contrat Menzil...' : 'Loading secure Menzil contract...'}
        </div>
      </div>
    );
  }

  if (loadError || !contract) {
    return (
      <div className="onboarding-page">
        <div className="onboarding-card" style={{ padding: 34, textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
          <AlertTriangle size={36} color="#e00b41" />
          <h2 style={{ margin: 0 }}>{fr ? 'Lien de contrat indisponible' : 'Contract link unavailable'}</h2>
          <p style={{ color: 'var(--text-secondary)', margin: 0, maxWidth: 420 }}>{loadError}</p>
          <button type="button" className="btn btn-primary" onClick={onExit}>
            {fr ? 'Retour à Menzil' : 'Back to Menzil'}
          </button>
        </div>
      </div>
    );
  }

  const rules = contract.houseRules ?? [];
  const hasRules = rules.length > 0 || Boolean(contract.customHouseRules?.trim());
  const canProceedStep1 = !hasRules || rulesAccepted;
  const kycApproved = contract.kycStatus === 'approved';
  const canProceedStep2 =
    fullName.trim().length >= 2 &&
    privacyConsent &&
    (kycApproved ||
      (idNumber.trim().length >= 3 && Boolean(idDocDataUrl || contract.hasGuestIdDoc)));

  return (
    <div className="onboarding-page">
      {isPreview && (
        <div className="onboarding-preview-bar no-print">
          <span>
            {fr
              ? 'Aperçu administrateur — Exactement ce que le client voit via WhatsApp / Email'
              : 'Admin preview — Exact guest experience opened from WhatsApp / Email'}
          </span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onExit}>
            <ArrowLeft size={13} />
            <span>{fr ? 'Fermer' : 'Close'}</span>
          </button>
        </div>
      )}

      <div className="onboarding-card printable-document" style={{ maxWidth: step === 4 ? 860 : 680 }}>
        {/* Header */}
        <div className={step === 4 && (contract.status === 'signed' || contract.status === 'declined') ? 'onboarding-header no-print' : 'onboarding-header'}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
              <div className="brand-mark" style={{ width: 30, height: 30, fontSize: 14 }}>
                M
              </div>
              <div>
                <div style={{ fontWeight: 800, fontSize: 15.5, letterSpacing: '-0.02em' }}>Menzil</div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  {platform?.name || 'Menzil Concierge'}
                </div>
              </div>
            </div>

            <div className="no-print" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setLang(fr ? 'en' : 'fr')}
              >
                <Globe size={13} />
                <span>{fr ? 'EN' : 'FR'}</span>
              </button>
              <span className="badge badge-success">
                <Lock size={11} />
                <span>{fr ? 'Lien sécurisé' : 'Secure Link'}</span>
              </span>
            </div>
          </div>

          <h1 style={{ fontSize: 22, margin: '16px 0 4px', letterSpacing: '-0.025em' }}>
            {step === 4
              ? contract.status === 'signed'
                ? fr
                  ? 'Contrat signé & validé !'
                  : 'Contract signed & verified!'
                : contract.status === 'declined'
                  ? fr
                    ? 'Règlement intérieur refusé'
                    : 'House rules declined'
                  : fr
                    ? 'Contrat clôturé'
                    : 'Contract closed'
              : contract.title}
          </h1>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>
            {step === 4
              ? contract.status === 'signed'
                ? fr
                  ? 'Merci ! Votre règlement accepté, votre pièce protégée et votre signature sont enregistrés.'
                  : 'Thank you! Your accepted rules, protected ID, and signature have been securely saved.'
                : contract.status === 'declined'
                  ? fr
                    ? 'Sans acceptation du règlement intérieur, Menzil ne peut malheureusement pas vous héberger.'
                    : 'Without accepting the house rules, Menzil cannot host this stay.'
                  : ''
              : fr
                ? 'Suivez ces 3 étapes simples depuis votre téléphone (environ 2 minutes).'
                : 'Complete these 3 quick steps right from your phone (about 2 minutes).'}
          </p>

          {step < 4 && (
            <div className="stepper no-print">
              {[
                { num: 1, label: fr ? 'Contrat & Règles' : 'Contract & Rules' },
                { num: 2, label: fr ? 'Identité protégée' : 'Protected ID' },
                { num: 3, label: fr ? 'Signature' : 'Signature' },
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

        <div style={{ padding: '20px 24px 26px', display: 'flex', flexDirection: 'column', gap: 18 }}>
          {/* Stay Recap Card */}
          {step < 4 && (
          <div
            style={{
              display: 'flex',
              gap: 14,
              alignItems: 'center',
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border-subtle)',
              borderRadius: 16,
              padding: 12,
              flexWrap: 'wrap',
            }}
          >
            {property?.imageUrl && (
              <img
                src={property.imageUrl}
                alt={property.name}
                style={{ width: 84, height: 70, objectFit: 'cover', borderRadius: 12, flexShrink: 0 }}
              />
            )}
            <div style={{ flex: 1, minWidth: 180 }}>
              <div style={{ fontWeight: 800, fontSize: 15 }}>
                {contract.propertyName || property?.name || 'Menzil Stay'}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                {property?.neighborhood ? `${property.neighborhood} · ` : ''}
                {property?.city || 'Marrakech'}
                {contract.startDate ? ` · ${formatDate(contract.startDate, lang)}` : ''}
                {contract.endDate ? ` → ${formatDate(contract.endDate, lang)}` : ''}
              </div>
              <div style={{ display: 'flex', gap: 14, marginTop: 6, fontSize: 12.5 }}>
                <span>
                  <strong className="num">{formatMoney(contract.rentMad, 'MAD', lang)}</strong>
                </span>
                {contract.depositMad > 0 && (
                  <span style={{ color: 'var(--text-muted)' }}>
                    {fr ? 'Caution :' : 'Deposit:'}{' '}
                    <strong className="num">{formatMoney(contract.depositMad, 'MAD', lang)}</strong>
                  </span>
                )}
              </div>
            </div>
          </div>
          )}

          {/* STEP 1: READ CONTRACT & ACCEPT / DECLINE HOUSE RULES */}
          {step === 1 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {contract.documentDataUrl && (
                <a
                  href={contract.documentDataUrl}
                  download={contract.documentName || 'menzil-contract'}
                  className="btn btn-secondary"
                  style={{ alignSelf: 'flex-start', textDecoration: 'none' }}
                >
                  <Download size={15} />
                  <span>
                    {fr ? 'Télécharger le contrat' : 'Download contract PDF'} (
                    {contract.documentName || 'PDF'})
                  </span>
                </a>
              )}

              {contract.termsText && (
                <div
                  style={{
                    whiteSpace: 'pre-wrap',
                    padding: '14px 16px',
                    borderRadius: 14,
                    background: 'var(--bg-subtle)',
                    border: '1px solid var(--border-subtle)',
                    fontSize: 13,
                    lineHeight: 1.55,
                    maxHeight: 200,
                    overflowY: 'auto',
                  }}
                >
                  {contract.termsText}
                </div>
              )}

              {hasRules && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                    <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 7 }}>
                      <ShieldCheck size={18} color="#FF385C" />
                      <span>
                        {fr ? 'Règlement intérieur obligatoire' : 'Mandatory House Rules'}
                      </span>
                    </h2>
                    <span className="badge badge-warning">
                      {rules.length + (contract.customHouseRules?.trim() ? 1 : 0)}{' '}
                      {fr ? 'à valider' : 'required'}
                    </span>
                  </div>

                  <div className="pro-rules-display-list">
                    {rules.map((rule) => (
                      <div key={rule.id} className={`pro-rule-card-view ${rule.critical ? 'critical' : ''}`}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <strong style={{ fontSize: 13 }}>{fr ? rule.titleFr : rule.titleEn}</strong>
                          {rule.critical && (
                            <span className="pro-rule-chip-critical">
                              {fr ? 'Important' : 'Required'}
                            </span>
                          )}
                        </div>
                        <span style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.42 }}>
                          {fr ? rule.textFr : rule.textEn}
                        </span>
                      </div>
                    ))}
                  </div>

                  {contract.customHouseRules?.trim() && (
                    <div className="pro-rule-card-view critical">
                      <strong style={{ fontSize: 13 }}>
                        {fr ? 'Consignes particulières de ce séjour' : 'Specific rules for this stay'}
                      </strong>
                      <span style={{ fontSize: 12.5, whiteSpace: 'pre-wrap', lineHeight: 1.45 }}>
                        {contract.customHouseRules}
                      </span>
                    </div>
                  )}

                  {/* Mandatory House Rules Acceptance Box */}
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 10,
                      padding: '13px 14px',
                      borderRadius: 14,
                      border: `1.5px solid ${rulesAccepted ? '#16a34a' : 'rgba(255,56,92,0.4)'}`,
                      background: rulesAccepted ? 'rgba(22,163,74,0.08)' : 'rgba(255,56,92,0.045)',
                      fontSize: 13,
                      lineHeight: 1.45,
                      cursor: 'pointer',
                      fontWeight: 600,
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={rulesAccepted}
                      onChange={(e) => {
                        setRulesAccepted(e.target.checked);
                        if (e.target.checked) setShowDeclineBox(false);
                      }}
                      style={{ marginTop: 3, width: 17, height: 17 }}
                    />
                    <span>
                      {fr
                        ? 'J’ai lu et j’accepte l’intégralité du règlement intérieur ci-dessus (aucun invité non autorisé, lumières & climatisation éteintes en sortant, etc.). Je comprends que sans acceptation, Menzil ne pourra pas m’héberger.'
                        : 'I have read and agree to ALL house rules above (including no unauthorized guests, turning off lights & A/C when leaving, etc.). I understand that without my acceptance, Menzil cannot host this stay.'}
                    </span>
                  </label>
                </div>
              )}

              {/* Decline Option */}
              {hasRules && !rulesAccepted && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {!showDeclineBox ? (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ alignSelf: 'flex-start', color: '#dc2626' }}
                      onClick={() => setShowDeclineBox(true)}
                    >
                      <Ban size={13} />
                      <span>
                        {fr
                          ? 'Je n’accepte pas ce règlement intérieur'
                          : 'I do not accept these house rules'}
                      </span>
                    </button>
                  ) : (
                    <div
                      style={{
                        padding: 14,
                        borderRadius: 14,
                        border: '1px solid rgba(220,38,38,0.32)',
                        background: 'rgba(220,38,38,0.06)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 10,
                      }}
                    >
                      <div style={{ fontSize: 13, fontWeight: 700, color: '#991b1b', display: 'flex', alignItems: 'center', gap: 7 }}>
                        <AlertTriangle size={15} />
                        <span>
                          {fr
                            ? 'Sans acceptation du règlement, Menzil ne peut pas vous héberger.'
                            : 'Without accepting the house rules, Menzil cannot host this stay.'}
                        </span>
                      </div>
                      <textarea
                        className="input"
                        rows={2}
                        placeholder={
                          fr
                            ? 'Motif optionnel (ex : question sur une règle)...'
                            : 'Optional reason (e.g., question about a specific rule)...'
                        }
                        value={declineReason}
                        onChange={(e) => setDeclineReason(e.target.value)}
                      />
                      {submitError && <div className="auth-error-banner">{submitError}</div>}
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn btn-danger-soft btn-sm"
                          disabled={declining}
                          onClick={() => void handleDecline()}
                        >
                          <Ban size={13} />
                          <span>
                            {declining
                              ? '...'
                              : fr
                                ? 'Confirmer le refus du séjour'
                                : 'Confirm Refusal'}
                          </span>
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => setShowDeclineBox(false)}
                        >
                          {fr ? 'Annuler' : 'Cancel'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <button
                type="button"
                className="btn btn-primary btn-lg"
                disabled={!canProceedStep1}
                onClick={() => setStep(2)}
              >
                {fr ? 'Continuer vers mon identité protégée →' : 'Continue to Protected ID →'}
              </button>
            </div>
          )}

          {/* STEP 2: IDENTITY & PROTECTED DATA */}
          {step === 2 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="pro-privacy-shield">
                <div className="pro-privacy-shield-icon">
                  <ShieldCheck size={19} />
                </div>
                <div style={{ fontSize: 12.2, lineHeight: 1.5 }}>
                  <strong style={{ display: 'block', marginBottom: 3, fontSize: 13 }}>
                    {fr ? DATA_PROTECTION_NOTICE.titleFr : DATA_PROTECTION_NOTICE.titleEn}
                  </strong>
                  <span style={{ color: 'var(--text-secondary)' }}>
                    {fr ? DATA_PROTECTION_NOTICE.bodyFr : DATA_PROTECTION_NOTICE.bodyEn}
                  </span>
                </div>
              </div>

              <div className="form-grid">
                <div className="form-field full">
                  <label>{fr ? 'Nom complet *' : 'Full Name *'}</label>
                  <input className="input" value={fullName} onChange={(e) => setFullName(e.target.value)} />
                </div>
                <div className="form-field">
                  <label>{fr ? 'Téléphone WhatsApp' : 'WhatsApp Phone'}</label>
                  <input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} />
                </div>
                <div className="form-field">
                  <label>Email</label>
                  <input type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} />
                </div>
              </div>

              {/* ID Analyzer DocuPass Hosted Verification (Zero raw ID images stored on Menzil!) */}
              {kycApproved ? (
                <div
                  style={{
                    padding: '15px 16px',
                    borderRadius: 14,
                    border: '1.5px solid rgba(16, 185, 129, 0.45)',
                    background: 'rgba(16, 185, 129, 0.08)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, color: '#047857', fontSize: 14 }}>
                    <CheckCircle2 size={18} />
                    <span>
                      {fr ? 'Identité vérifiée via ID Analyzer (DocuPass)' : 'Identity verified via ID Analyzer (DocuPass)'}
                    </span>
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                    {contract.kycVerifiedName && <span><strong>{contract.kycVerifiedName}</strong></span>}
                    {contract.kycDocType && <span>{contract.kycDocType.toUpperCase()}</span>}
                    {contract.kycDocNumberMasked && <span className="mono">{contract.kycDocNumberMasked}</span>}
                    {contract.kycFaceMatch !== null && contract.kycFaceMatch !== undefined && (
                      <span>{fr ? 'Correspondance visage' : 'Face match'}: <strong>{Math.round(contract.kycFaceMatch)}%</strong></span>
                    )}
                    {contract.kycLiveness && (
                      <span>{fr ? 'Vivant' : 'Liveness'}: <strong>{contract.kycLiveness}</strong></span>
                    )}
                  </div>
                  <div style={{ fontSize: 11.5, color: '#047857' }}>
                    {fr
                      ? '🔒 Aucune photo de pièce ni selfie n’est stocké sur Menzil.'
                      : '🔒 Zero raw ID photos or selfies are stored on Menzil servers.'}
                  </div>
                </div>
              ) : contract.kycConfigured ? (
                <div
                  style={{
                    padding: '15px 16px',
                    borderRadius: 14,
                    border: '1.5px solid rgba(255, 56, 92, 0.35)',
                    background: 'rgba(255, 56, 92, 0.04)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: 14, display: 'flex', alignItems: 'center', gap: 7 }}>
                      <ShieldCheck size={17} color="#FF385C" />
                      <span>
                        {fr ? 'Vérification sécurisée Passeport / CNIE + Selfie' : 'Secure Passport / ID + Selfie Verification'}
                      </span>
                    </strong>
                    <span className="badge badge-neutral">DocuPass · 2 min</span>
                  </div>
                  <p style={{ margin: 0, fontSize: 12.2, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                    {fr
                      ? 'Scannez votre Passeport ou CNIE et prenez un selfie directement sur la page sécurisée ID Analyzer. Aucune image brute n’est stockée sur Menzil.'
                      : 'Scan your Passport or national ID and take a quick selfie directly on ID Analyzer’s hosted page. Zero raw ID images are stored on Menzil.'}
                  </p>

                  {contract.kycStatus === 'pending' && contract.kycUrl && (
                    <div style={{ fontSize: 12, color: '#b45309', fontWeight: 600 }}>
                      {fr
                        ? 'Session ouverte — terminez le scan puis revenez ici (actualisation auto toutes les 6s).'
                        : 'Session ready — complete the scan and return here (auto-refresh every 6s).'}
                    </div>
                  )}
                  {contract.kycStatus === 'review' && (
                    <div style={{ fontSize: 12, color: '#b45309', fontWeight: 600 }}>
                      {fr
                        ? 'Votre vérification est en cours de contrôle manuel.'
                        : 'Your verification is flagged for manual review.'}
                    </div>
                  )}
                  {contract.kycStatus === 'declined' && (
                    <div style={{ fontSize: 12, color: '#dc2626', fontWeight: 600 }}>
                      {fr
                        ? 'La vérification a échoué (photo floue ou expirée). Vous pouvez réessayer.'
                        : 'Verification was declined (blurry or expired document). Please retry.'}
                    </div>
                  )}

                  {kycError && <div className="auth-error-banner">{kycError}</div>}

                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {contract.kycStatus === 'pending' && contract.kycUrl ? (
                      <>
                        <a
                          href={contract.kycUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-primary btn-sm"
                          style={{ textDecoration: 'none' }}
                        >
                          <ExternalLink size={14} />
                          <span>{fr ? 'Ouvrir le scan ID Analyzer' : 'Open ID Analyzer Scan'}</span>
                        </a>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={kycSyncing}
                          onClick={() => void syncKyc(false)}
                        >
                          <RefreshCw size={13} />
                          <span>{kycSyncing ? '...' : fr ? 'Actualiser le statut' : 'Check Status'}</span>
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={kycLoading}
                        onClick={() => void startKyc(contract.kycStatus === 'declined')}
                      >
                        <ShieldCheck size={14} />
                        <span>
                          {kycLoading
                            ? fr ? 'Préparation...' : 'Starting...'
                            : contract.kycStatus === 'declined'
                              ? fr ? 'Réessayer la vérification' : 'Retry Verification'
                              : fr ? 'Vérifier mon identité (DocuPass)' : 'Verify Identity (DocuPass)'}
                        </span>
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ alignSelf: 'flex-start', padding: '2px 0', fontSize: 11.5 }}
                    onClick={() => setShowManualUpload((v) => !v)}
                  >
                    {showManualUpload
                      ? fr ? 'Masquer l’import manuel' : 'Hide manual upload'
                      : fr ? 'Problème de caméra ? Téléverser manuellement' : 'Camera issue? Upload manually'}
                  </button>
                </div>
              ) : null}

              {!kycApproved && (!contract.kycConfigured || showManualUpload) && (
                <>
                  <div className="form-grid">
                    <div className="form-field">
                      <label>{fr ? 'Type de pièce *' : 'ID Type *'}</label>
                      <select className="select" value={idType} onChange={(e) => setIdType(e.target.value as 'cin' | 'passport' | 'rc')}>
                        <option value="cin">CIN (Carte Nationale)</option>
                        <option value="passport">Passport / Passeport</option>
                        <option value="rc">RC</option>
                      </select>
                    </div>
                    <div className="form-field">
                      <label>{fr ? 'Numéro CIN / Passeport *' : 'ID Number *'}</label>
                      <input
                        className="input mono"
                        placeholder="Ex: EE482910"
                        value={idNumber}
                        onChange={(e) => setIdNumber(e.target.value)}
                      />
                    </div>
                  </div>

                  <label className="upload-dropzone">
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,application/pdf"
                      style={{ display: 'none' }}
                      onChange={handleFileUpload}
                    />
                    <UploadCloud size={26} color="var(--accent)" />
                    <div style={{ fontWeight: 700, marginTop: 8 }}>
                      {idDocName
                        ? idDocName
                        : fr
                          ? 'Importer votre CIN ou Passeport (obligatoire)'
                          : 'Upload your CIN or Passport (required)'}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 3 }}>
                      PNG, JPG, WEBP, PDF · Max 4 MB · 🔒 {fr ? 'Stockage chiffré' : 'Encrypted storage'}
                    </div>
                  </label>

                  {uploadError && <div className="auth-error-banner">{uploadError}</div>}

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
                            setIdDocDataUrl('');
                            setIdDocName('');
                          }}
                        >
                          {fr ? 'Supprimer' : 'Remove'}
                        </button>
                      </div>
                      {idDocDataUrl.startsWith('data:image/') && (
                        <img
                          src={idDocDataUrl}
                          alt="ID preview"
                          style={{ width: '100%', maxHeight: 180, objectFit: 'contain', borderRadius: 8 }}
                        />
                      )}
                    </div>
                  )}
                </>
              )}

              <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, fontSize: 12.5, lineHeight: 1.45, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={privacyConsent}
                  onChange={(e) => setPrivacyConsent(e.target.checked)}
                  style={{ marginTop: 3, width: 16, height: 16 }}
                />
                <span>
                  {fr ? DATA_PROTECTION_NOTICE.consentFr : DATA_PROTECTION_NOTICE.consentEn}
                </span>
              </label>

              <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
                <button type="button" className="btn btn-secondary" style={{ flex: 1 }} onClick={() => setStep(1)}>
                  {fr ? '← Retour' : '← Back'}
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ flex: 2 }}
                  disabled={!canProceedStep2}
                  onClick={() => setStep(3)}
                >
                  {fr ? 'Signer le contrat →' : 'Proceed to Sign →'}
                </button>
              </div>
            </div>
          )}

          {/* STEP 3: ELECTRONIC SIGNATURE */}
          {step === 3 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {hasRules && (
                  <span className="badge badge-success">
                    ✓ {rules.length} {fr ? 'règles acceptées' : 'rules accepted'}
                  </span>
                )}
                <span className="badge badge-success">
                  ✓ {idType.toUpperCase()} {fr ? 'protégée' : 'protected'}
                </span>
                <span className="badge badge-success">
                  ✓ {fr ? 'Confidentialité confirmée' : 'Privacy acknowledged'}
                </span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{ fontWeight: 800, fontSize: 15 }}>
                    {fr ? 'Votre signature électronique' : 'Draw Your Signature'}
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                    {fr
                      ? 'Signez avec votre doigt ou la souris dans le cadre ci-dessous.'
                      : 'Sign using your finger or mouse inside the box below.'}
                  </div>
                </div>
                <button type="button" className="btn btn-ghost btn-sm" onClick={clearCanvas}>
                  <Eraser size={14} />
                  <span>{fr ? 'Effacer' : 'Clear'}</span>
                </button>
              </div>

              <div className="signature-canvas-wrap">
                <canvas
                  ref={canvasRef}
                  width={560}
                  height={165}
                  style={{ width: '100%', height: 155, display: 'block', cursor: 'crosshair', touchAction: 'none', background: '#ffffff' }}
                  onPointerDown={startDraw}
                  onPointerMove={moveDraw}
                  onPointerUp={endDraw}
                  onPointerLeave={endDraw}
                />
              </div>

              <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, fontSize: 12.5, lineHeight: 1.45, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={finalConfirm}
                  onChange={(e) => setFinalConfirm(e.target.checked)}
                  style={{ marginTop: 3, width: 16, height: 16 }}
                />
                <span>
                  {fr
                    ? `Je confirme signer ce contrat de séjour au nom de « ${fullName} » et m’engage à respecter l’ensemble des règles sélectionnées.`
                    : `I confirm signing this stay contract as "${fullName}" and agree to comply with all selected house rules.`}
                </span>
              </label>

              {submitError && <div className="auth-error-banner">{submitError}</div>}

              <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
                <button type="button" className="btn btn-secondary" style={{ flex: 1 }} onClick={() => setStep(2)}>
                  {fr ? '← Retour' : '← Back'}
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ flex: 2 }}
                  disabled={!hasStroke || !finalConfirm || submitting}
                  onClick={() => void handleSign()}
                >
                  <FileSignature size={15} />
                  <span>
                    {submitting
                      ? fr
                        ? 'Enregistrement sécurisé...'
                        : 'Saving securely...'
                      : fr
                        ? 'Valider & Signer le contrat'
                        : 'Submit & Sign Contract'}
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* STEP 4: SIGNED / DECLINED / CLOSED */}
          {step === 4 && (contract.status === 'signed' || contract.status === 'declined') && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {contract.status === 'signed' && (property?.googleMapsUrl || property?.address) && (() => {
                const safeMaps =
                  property?.googleMapsUrl && /^https?:\/\//i.test(property.googleMapsUrl)
                    ? property.googleMapsUrl
                    : '';
                return (
                  <div
                    className="no-print"
                    style={{
                      padding: '16px 18px',
                      borderRadius: 16,
                      border: '1.5px solid rgba(16, 185, 129, 0.4)',
                      background:
                        'linear-gradient(135deg, rgba(16, 185, 129, 0.09) 0%, rgba(16, 185, 129, 0.025) 100%)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        fontWeight: 800,
                        fontSize: 14.5,
                        color: '#047857',
                      }}
                    >
                      <MapPin size={17} />
                      <span>
                        {fr
                          ? 'Merci ! Voici l’adresse exacte & le lien Google Maps'
                          : 'Thank you! Here is the exact address & Google Maps link'}
                      </span>
                    </div>

                    {property?.address && (
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                        <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text-primary)' }}>
                          {property.address}
                        </div>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => copyText(property.address, 'addr')}
                        >
                          {copiedKey === 'addr' ? <Check size={13} color="#047857" /> : <Copy size={13} />}
                          <span>
                            {copiedKey === 'addr'
                              ? fr ? 'Adresse copiée' : 'Address copied'
                              : fr ? 'Copier l’adresse' : 'Copy Address'}
                          </span>
                        </button>
                      </div>
                    )}

                    {safeMaps && (
                      <>
                        <div
                          className="mono"
                          style={{
                            fontSize: 12,
                            padding: '9px 11px',
                            borderRadius: 10,
                            background: 'var(--bg-surface)',
                            border: '1px solid var(--border-subtle)',
                            wordBreak: 'break-all',
                            userSelect: 'all',
                          }}
                        >
                          {safeMaps}
                        </div>
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => copyText(safeMaps, 'maps')}
                          >
                            {copiedKey === 'maps' ? <Check size={13} color="#047857" /> : <Copy size={13} />}
                            <span>
                              {copiedKey === 'maps'
                                ? fr ? 'Lien copié !' : 'Link copied!'
                                : fr ? 'Copier le lien Google Maps' : 'Copy Google Maps Link'}
                            </span>
                          </button>
                          <a
                            href={safeMaps}
                            target="_blank"
                            rel="noreferrer noopener"
                            className="btn btn-primary btn-sm"
                            style={{ textDecoration: 'none' }}
                          >
                            <ExternalLink size={13} />
                            <span>{fr ? 'Ouvrir dans Google Maps' : 'Open in Google Maps'}</span>
                          </a>
                        </div>
                      </>
                    )}
                  </div>
                );
              })()}

              <LegalContractDocument
                contract={contract}
                platform={{
                  company: platform?.name || 'Menzil',
                  legalName: platform?.legalName || '',
                  aeNumber: platform?.aeNumber || '',
                  taxId: platform?.taxId || '',
                  businessTax: platform?.businessTax || '',
                  city: platform?.city || 'Marrakech',
                  address: platform?.address || '',
                  phone: platform?.phone || '',
                  email: platform?.email || '',
                  ice: platform?.ice || '',
                }}
                language={lang}
                maskGuestId
              />

              <div className="no-print" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
                {contract.documentDataUrl && (
                  <a
                    href={contract.documentDataUrl}
                    download={contract.documentName || 'menzil-contract'}
                    className="btn btn-secondary"
                    style={{ textDecoration: 'none' }}
                  >
                    <Download size={14} />
                    <span>{fr ? 'Télécharger PDF joint' : 'Download Attachment'}</span>
                  </a>
                )}
                <button type="button" className="btn btn-secondary" onClick={() => window.print()}>
                  <Printer size={14} />
                  <span>{fr ? 'Imprimer / Enregistrer PDF' : 'Print / Save PDF'}</span>
                </button>
                <button type="button" className="btn btn-primary" onClick={onExit}>
                  {fr ? 'Retour à Menzil' : 'Return to Menzil'}
                </button>
              </div>
            </div>
          )}

          {step === 4 && contract.status === 'cancelled' && (
            <div style={{ textAlign: 'center', padding: '12px 0' }}>
              <p style={{ color: 'var(--text-secondary)' }}>
                {fr ? 'Ce contrat a été annulé par Menzil.' : 'This contract has been cancelled by Menzil.'}
              </p>
              <button type="button" className="btn btn-primary" onClick={onExit}>
                {fr ? 'Retour à Menzil' : 'Return to Menzil'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
