import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Camera,
  CheckCircle2,
  Download,
  Eraser,
  ExternalLink,
  FileSignature,
  FileText,
  MapPin,
  RefreshCw,
  ShieldCheck,
  UploadCloud,
  X,
} from 'lucide-react';
import type { ClientContract, Currency, Language } from '../types';
import { DATA_PROTECTION_NOTICE } from '../data/houseRules';
import { formatDate, formatMoney } from '../utils/currency';
import { readAndOptimizeIdFile } from '../utils/imageCompress';
import {
  LegalContractDocument,
  type PlatformLegalInfo,
} from './LegalContractDocument';
import { PdfExportButton } from './PdfExportButton';

interface ClientContractsTabProps {
  language: Language;
  currency: Currency;
  contracts: ClientContract[];
  platform?: PlatformLegalInfo;
  onUpdated: (contract: ClientContract) => void;
  onNotify: (kind: 'ok' | 'err', text: string) => void;
}

export const ClientContractsTab: React.FC<ClientContractsTabProps> = ({
  language,
  currency,
  contracts,
  platform,
  onUpdated,
  onNotify,
}) => {
  const fr = language === 'fr';
  const legalPlatform: PlatformLegalInfo = platform ?? {
    company: 'MarrakechHost',
    city: 'Marrakech',
    address: '',
    phone: '',
    email: '',
    ice: '',
  };
  const [active, setActive] = useState<ClientContract | null>(null);
  const [idType, setIdType] = useState<'cin' | 'passport' | 'rc'>('cin');
  const [scanDocChoice, setScanDocChoice] = useState<'' | 'cin' | 'passport'>('');
  const [idNumber, setIdNumber] = useState('');
  const [idDocName, setIdDocName] = useState('');
  const [idDocDataUrl, setIdDocDataUrl] = useState('');
  const [idBackName, setIdBackName] = useState('');
  const [idBackDataUrl, setIdBackDataUrl] = useState('');
  const [rulesAccepted, setRulesAccepted] = useState(false);
  const [privacyConsent, setPrivacyConsent] = useState(false);
  const [showDeclineBox, setShowDeclineBox] = useState(false);
  const [declineReason, setDeclineReason] = useState('');
  const [declining, setDeclining] = useState(false);
  const [hasStroke, setHasStroke] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [kycBusy, setKycBusy] = useState(false);
  const [kycError, setKycError] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);

  const scanKyc = async (c: ClientContract) => {
    if (!scanDocChoice) {
      setKycError(fr ? 'Veuillez d’abord sélectionner CNIE ou Passeport.' : 'Please select CNIE or Passport first.');
      return;
    }
    const selectedDocType: 'cin' | 'passport' = scanDocChoice;
    if (kycBusy || !idDocDataUrl || (selectedDocType === 'cin' && !idBackDataUrl)) {
      if (!idDocDataUrl) {
        setKycError(
          fr
            ? selectedDocType === 'passport'
              ? 'Ajoutez d’abord la page photo de votre Passeport.'
              : 'Ajoutez d’abord la photo recto de votre CNIE.'
            : selectedDocType === 'passport'
              ? 'Please attach the photo page of your Passport first.'
              : 'Please attach the front photo of your CNIE first.'
        );
      } else if (selectedDocType === 'cin' && !idBackDataUrl) {
        setKycError(fr ? 'Pour une CNIE, le recto ET le verso sont obligatoires.' : 'For a CNIE, both front and back sides are required.');
      }
      return;
    }
    setKycBusy(true);
    setKycError(null);
    const payloadStr = JSON.stringify({
      kind: 'scan_contract_kyc',
      id: c.id,
      docType: selectedDocType,
      documentFront: idDocDataUrl,
      documentBack: selectedDocType === 'passport' ? undefined : idBackDataUrl || undefined,
    });
    if (payloadStr.length > 3.8 * 1024 * 1024) {
      setKycError(
        fr
          ? 'Les photos sont trop volumineuses. Reprenez-les directement avec votre appareil photo.'
          : 'Photos are too large. Retake directly with your camera.'
      );
      setKycBusy(false);
      return;
    }
    try {
      let res: Response | null = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        const controller = new AbortController();
        const timeoutId = window.setTimeout(() => controller.abort(), 52_000);
        try {
          res = await fetch('/api/client/hub', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: payloadStr,
            signal: controller.signal,
          });
          if ((res.status === 500 || res.status === 502 || res.status === 503) && attempt === 0) {
            await new Promise((r) => window.setTimeout(r, 850));
            continue;
          }
          break;
        } catch {
          if (attempt === 0) {
            await new Promise((r) => window.setTimeout(r, 850));
            continue;
          }
        } finally {
          window.clearTimeout(timeoutId);
        }
      }
      if (!res) {
        setKycError(fr ? 'Connexion coupée pendant l’envoi. Réessayez.' : 'Connection dropped. Please retry.');
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 413) {
          setKycError(fr ? 'Photos trop volumineuses. Reprenez une photo standard.' : 'Photos are too large.');
          return;
        }
        setKycError(data.message || (fr ? 'Vérification du document impossible.' : 'Could not verify document.'));
        return;
      }
      if (data.contract) {
        const updated = data.contract as ClientContract;
        setActive(updated);
        onUpdated(updated);
        if (updated.kycDocNumberMasked) setIdNumber(updated.kycDocNumberMasked);
      }
    } finally {
      setKycBusy(false);
    }
  };

  const syncKycStatus = async (c: ClientContract, silent = false) => {
    if (!silent && kycBusy) return;
    if (!silent) {
      setKycBusy(true);
      setKycError(null);
    }
    try {
      const res = await fetch('/api/client/hub', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ kind: 'sync_contract_kyc', id: c.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.contract) {
        const updated = data.contract as ClientContract;
        setActive(updated);
        onUpdated(updated);
        if (updated.kycDocNumberMasked) setIdNumber(updated.kycDocNumberMasked);
      } else if (!silent) {
        setKycError(data.message || (fr ? 'Actualisation impossible.' : 'Could not refresh status.'));
      }
    } finally {
      if (!silent) setKycBusy(false);
    }
  };

  useEffect(() => {
    if (!active) return;
    const canSync = Boolean(
      active.kycReference ||
        active.kycTransactionId ||
        active.kycStatus === 'pending' ||
        active.kycStatus === 'review' ||
        active.kycStatus === 'declined'
    );
    if (!canSync || active.status === 'signed' || active.status === 'declined' || active.status === 'cancelled') {
      return;
    }
    const timer = window.setInterval(() => {
      void syncKycStatus(active, true);
    }, 8000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.id, active?.kycReference, active?.kycTransactionId, active?.kycStatus, active?.status]);

  const openContract = (c: ClientContract) => {
    setActive(c);
    setIdType((c.guestIdType as 'cin' | 'passport' | 'rc') || 'cin');
    setScanDocChoice('');
    setIdNumber(c.kycDocNumberMasked || c.guestIdNumber || '');
    setKycError(null);
    setIdDocName('');
    setIdDocDataUrl('');
    setIdBackName('');
    setIdBackDataUrl('');
    setRulesAccepted(Boolean(c.houseRulesAccepted));
    setPrivacyConsent(Boolean(c.privacyConsentAccepted));
    setShowDeclineBox(false);
    setDeclineReason('');
    setHasStroke(false);

    if (c.status === 'sent') {
      void fetch('/api/client/hub', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ kind: 'mark_contract_viewed', id: c.id }),
      });
      onUpdated({ ...c, status: 'viewed' });
    }
  };

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const startDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    drawingRef.current = true;
    const p = getCanvasPoint(e);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#14110f';
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const moveDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const p = getCanvasPoint(e);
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

  const handleIdUpload = async (
    slot: 'front' | 'back',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const optimized = await readAndOptimizeIdFile(file);
      if (slot === 'front') {
        setIdDocDataUrl(optimized);
        setIdDocName(file.name);
      } else {
        setIdBackDataUrl(optimized);
        setIdBackName(file.name);
      }
      setKycError(null);
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      onNotify(
        'err',
        code === 'heic_unsupported'
          ? fr ? 'Format HEIC non accepté. Prenez une photo directe ou JPG.' : 'HEIC not supported. Use camera or JPG.'
          : code === 'unsupported_type'
            ? fr ? 'Formats autorisés : PNG, JPG, WEBP ou PDF.' : 'Allowed: PNG, JPG, WEBP, or PDF only.'
            : code === 'pdf_too_large'
              ? fr ? 'PDF max : 3 Mo.' : 'Max PDF: 3 MB.'
              : fr ? 'Fichier illisible (max 20 Mo).' : 'Could not read file (max 20 MB).'
      );
      e.target.value = '';
    }
  };

  const handleDecline = async () => {
    if (!active || declining) return;
    setDeclining(true);
    try {
      const res = await fetch('/api/client/hub', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          kind: 'decline_contract',
          id: active.id,
          reason: declineReason.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.contract) {
        onNotify('err', data.message || (fr ? 'Refus impossible.' : 'Could not record refusal.'));
        return;
      }
      const updated = data.contract as ClientContract;
      onUpdated(updated);
      setActive(updated);
      setShowDeclineBox(false);
      onNotify(
        'err',
        fr
          ? 'Règlement refusé. Sans acceptation, MarrakechHost ne peut pas héberger ce séjour.'
          : 'House rules declined. MarrakechHost cannot host this stay without acceptance.'
      );
    } finally {
      setDeclining(false);
    }
  };

  const handleSign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!active || !canvasRef.current) return;
    const hasRules =
      (active.houseRules?.length ?? 0) > 0 || Boolean(active.customHouseRules?.trim());
    if (hasRules && !rulesAccepted) {
      onNotify(
        'err',
        fr
          ? 'Vous devez accepter le règlement intérieur pour pouvoir séjourner.'
          : 'You must accept the house rules before signing.'
      );
      return;
    }
    if (!privacyConsent) {
      onNotify(
        'err',
        fr
          ? 'Veuillez confirmer la notice de protection des données CIN / Passeport.'
          : 'Please acknowledge the CIN / Passport data protection notice.'
      );
      return;
    }
    if (!hasStroke) {
      onNotify('err', fr ? 'Veuillez signer dans la zone prévue.' : 'Please draw your signature first.');
      return;
    }
    const kycCleared = active.kycStatus === 'approved';
    if (active.kycConfigured && !kycCleared) {
      onNotify(
        'err',
        active.kycStatus === 'review'
          ? fr
            ? 'Nous vérifions vos documents. Vous recevrez un message dès leur acceptation pour pouvoir signer.'
            : 'We are reviewing your documents. You will receive a message once accepted so you can sign.'
          : fr
            ? 'Veuillez scanner votre pièce d’identité (CNIE ou Passeport) avant de signer.'
            : 'Please scan your ID or Passport before signing.'
      );
      return;
    }
    if (!kycCleared && idNumber.trim().length < 3) {
      onNotify('err', fr ? 'Veuillez vérifier votre identité ou saisir votre numéro CIN / Passeport.' : 'Verify your identity or enter your CIN / Passport number.');
      return;
    }

    setSubmitting(true);
    try {
      const signatureDataUrl = canvasRef.current.toDataURL('image/png');
      const res = await fetch('/api/client/hub', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          kind: 'sign_contract',
          id: active.id,
          guestIdType: idType,
          guestIdNumber: idNumber.trim(),
          guestIdDocDataUrl: kycCleared ? undefined : idDocDataUrl || undefined,
          guestIdDocName: kycCleared ? undefined : idDocName || undefined,
          houseRulesAccepted: rulesAccepted,
          privacyConsentAccepted: privacyConsent,
          signatureDataUrl,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.contract) {
        onNotify('err', data.message || (fr ? 'Signature impossible.' : 'Could not sign contract.'));
        return;
      }
      const updated = data.contract as ClientContract;
      onUpdated(updated);
      setActive(updated);
      onNotify(
        'ok',
        fr
          ? 'Contrat signé ! Règlement validé et équipe MarrakechHost notifiée.'
          : 'Contract signed! House rules confirmed and MarrakechHost notified.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (contracts.length === 0) {
    return (
      <div className="card card-pad" style={{ textAlign: 'center', padding: 36, color: 'var(--text-muted)' }}>
        <FileSignature size={30} style={{ marginBottom: 8, opacity: 0.55 }} />
        <div style={{ fontWeight: 700, marginBottom: 4, color: 'var(--text-primary)' }}>
          {fr ? 'Aucun contrat reçu pour le moment' : 'No contract sent yet'}
        </div>
        <p style={{ margin: 0, fontSize: 13.5 }}>
          {fr
            ? 'Dès confirmation de votre réservation, votre contrat officiel MarrakechHost apparaîtra ici pour téléchargement et signature.'
            : 'Once your reservation is confirmed, your official MarrakechHost contract will appear here ready to download and e-sign.'}
        </p>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {contracts.map((c) => {
        const ruleCount = (c.houseRules?.length ?? 0) + (c.customHouseRules?.trim() ? 1 : 0);
        return (
          <div key={c.id} className="pro-contract-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
              <div>
                <div style={{ fontSize: 16.5, fontWeight: 800 }}>{c.title}</div>
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
                  {c.propertyName || 'Marrakech'} · {c.startDate ? formatDate(c.startDate, language) : ''}
                  {c.endDate ? ` → ${formatDate(c.endDate, language)}` : ''}
                </div>
              </div>
              <span
                className={`badge ${
                  c.status === 'signed'
                    ? 'badge-success'
                    : c.status === 'cancelled' || c.status === 'declined'
                      ? 'badge-danger'
                      : 'badge-warning'
                }`}
              >
                <span className="status-dot" />
                {c.status === 'signed'
                  ? fr ? 'Signé' : 'Signed'
                  : c.status === 'declined'
                    ? fr ? 'Refusé' : 'Declined'
                    : c.status === 'cancelled'
                      ? fr ? 'Annulé' : 'Cancelled'
                      : fr ? 'À signer' : 'Action Needed'}
              </span>
            </div>

            {c.status === 'declined' && (
              <div className="pro-declined-banner">
                <Ban size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>
                  {fr
                    ? 'Règlement refusé — Sans acceptation, MarrakechHost ne peut pas héberger ce séjour.'
                    : 'House rules declined — MarrakechHost cannot host this stay without acceptance.'}
                </span>
              </div>
            )}

            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 13, alignItems: 'center' }}>
              <span><strong>{formatMoney(c.rentMad, currency, language)}</strong></span>
              {c.depositMad > 0 && (
                <span style={{ color: 'var(--text-muted)' }}>
                  {fr ? 'Caution :' : 'Deposit:'} {formatMoney(c.depositMad, currency, language)}
                </span>
              )}
              {ruleCount > 0 && (
                <span className="badge badge-neutral">
                  <ShieldCheck size={11} />
                  {ruleCount} {fr ? 'règle(s)' : 'rule(s)'}
                </span>
              )}
              {c.documentName && (
                <span style={{ color: 'var(--accent)', fontWeight: 600 }}>
                  <FileText size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                  {c.documentName}
                </span>
              )}
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className={c.status === 'signed' || c.status === 'declined' ? 'btn btn-secondary btn-sm' : 'btn btn-primary btn-sm'}
                onClick={() => openContract(c)}
              >
                <FileSignature size={14} />
                <span>
                  {c.status === 'signed'
                    ? fr ? 'Consulter / Télécharger' : 'View / Download'
                    : c.status === 'declined'
                      ? fr ? 'Voir le détail' : 'View Details'
                      : fr ? 'Lire règles & Signer' : 'Review Rules & Sign'}
                </span>
              </button>
              {c.documentDataUrl && (
                <a
                  href={c.documentDataUrl}
                  download={c.documentName || 'contract'}
                  className="btn btn-secondary btn-sm"
                  style={{ textDecoration: 'none' }}
                >
                  <Download size={14} />
                  <span>{fr ? 'Télécharger PDF' : 'Download File'}</span>
                </a>
              )}
            </div>
          </div>
        );
      })}

      {/* Review & e-Sign Modal */}
      {active && (
        <div className="auth-modal-backdrop" onClick={() => setActive(null)}>
          <div
            className="mk-modal-card printable-document"
            style={{ padding: 24, maxWidth: 820, maxHeight: '92vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 14 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text-secondary)' }}>
                {fr ? 'Aperçu officiel du contrat' : 'Official Contract Document'}
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                {active.documentDataUrl && (
                  <a
                    href={active.documentDataUrl}
                    download={active.documentName || 'contract'}
                    className="btn btn-secondary btn-sm"
                    style={{ textDecoration: 'none' }}
                  >
                    <Download size={13} />
                    <span>{fr ? 'Pièce jointe' : 'Attachment'}</span>
                  </a>
                )}
                <PdfExportButton
                  targetSelector=".printable-document .legal-doc"
                  filename={`Contrat-${active.id.slice(0, 8).toUpperCase()}`}
                  title={active.title}
                  label={fr ? 'Imprimer / PDF' : 'Print / PDF'}
                  className="btn btn-secondary btn-sm"
                />
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setActive(null)}>
                  <X size={16} />
                </button>
              </div>
            </div>

            {active.status === 'signed' && (active.propertyGoogleMapsUrl || active.propertyAddress) && (() => {
              const safeMaps =
                active.propertyGoogleMapsUrl && /^https?:\/\//i.test(active.propertyGoogleMapsUrl)
                  ? active.propertyGoogleMapsUrl
                  : '';
              return (
                <div
                  className="no-print"
                  style={{
                    padding: '14px 16px',
                    borderRadius: 14,
                    border: '1.5px solid rgba(16, 185, 129, 0.35)',
                    background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.08) 0%, rgba(16, 185, 129, 0.02) 100%)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 9,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 800, fontSize: 13.5, color: '#047857' }}>
                    <MapPin size={16} />
                    <span>
                      {fr ? 'Adresse exacte & lien Google Maps (débloqué)' : 'Exact Address & Google Maps (unlocked)'}
                    </span>
                  </div>
                  {active.propertyAddress && (
                    <div style={{ fontSize: 13, color: 'var(--text-primary)', fontWeight: 600 }}>
                      {active.propertyAddress}
                    </div>
                  )}
                  {safeMaps && (
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <a
                        href={safeMaps}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="btn btn-primary btn-sm"
                        style={{ textDecoration: 'none' }}
                      >
                        <ExternalLink size={13} />
                        <span>{fr ? 'Ouvrir Google Maps' : 'Open Google Maps'}</span>
                      </a>
                    </div>
                  )}
                </div>
              );
            })()}

            <LegalContractDocument
              contract={active}
              platform={legalPlatform}
              language={language}
            />

            {active.status !== 'signed' && active.status !== 'declined' && active.status !== 'cancelled' ? (
              <form className="no-print" onSubmit={(e) => void handleSign(e)} style={{ display: 'flex', flexDirection: 'column', gap: 12, borderTop: '1px solid var(--border-subtle)', paddingTop: 14 }}>
                {((active.houseRules?.length ?? 0) > 0 || Boolean(active.customHouseRules?.trim())) && (
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 10,
                      padding: '11px 13px',
                      borderRadius: 12,
                      border: `1.5px solid ${rulesAccepted ? '#16a34a' : 'rgba(255,56,92,0.4)'}`,
                      background: rulesAccepted ? 'rgba(22,163,74,0.08)' : 'rgba(255,56,92,0.045)',
                      fontSize: 12.5,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={rulesAccepted}
                      onChange={(e) => setRulesAccepted(e.target.checked)}
                      style={{ marginTop: 3 }}
                    />
                    <span>
                      {fr
                        ? 'J’accepte l’intégralité du règlement intérieur (sans acceptation, MarrakechHost ne pourra pas m’héberger).'
                        : 'I accept all house rules above (without acceptance, MarrakechHost cannot host this stay).'}
                    </span>
                  </label>
                )}

                <div className="pro-privacy-shield" style={{ padding: '12px 14px' }}>
                  <div className="pro-privacy-shield-icon">
                    <ShieldCheck size={17} />
                  </div>
                  <div style={{ fontSize: 12, lineHeight: 1.45 }}>
                    <strong>{fr ? DATA_PROTECTION_NOTICE.titleFr : DATA_PROTECTION_NOTICE.titleEn}</strong>
                    <div style={{ color: 'var(--text-secondary)', marginTop: 2 }}>
                      {fr ? DATA_PROTECTION_NOTICE.bodyFr : DATA_PROTECTION_NOTICE.bodyEn}
                    </div>
                  </div>
                </div>

                {active.kycStatus === 'approved' ? (
                  <div
                    style={{
                      padding: '12px 14px',
                      borderRadius: 12,
                      border: '1.5px solid rgba(16, 185, 129, 0.45)',
                      background: 'rgba(16, 185, 129, 0.08)',
                      fontSize: 12.5,
                      color: '#047857',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <CheckCircle2 size={16} />
                    <span>
                      <strong>{fr ? 'Identité vérifiée (ID Analyzer)' : 'Identity verified (ID Analyzer)'}</strong>
                      {active.kycDocNumberMasked ? ` · ${active.kycDocNumberMasked}` : ''}
                      {active.kycFaceMatch !== null && active.kycFaceMatch !== undefined
                        ? ` · ${Math.round(active.kycFaceMatch)}%`
                        : ''}
                    </span>
                  </div>
                ) : active.kycStatus === 'review' ? (
                  <div
                    style={{
                      padding: '12px 14px',
                      borderRadius: 12,
                      border: '1.5px solid rgba(217, 119, 6, 0.45)',
                      background: 'rgba(245, 158, 11, 0.08)',
                      fontSize: 12.5,
                      color: '#92400e',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                    }}
                  >
                    <strong style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                      <ShieldCheck size={15} />
                      {fr ? 'Documents en cours de vérification par l’hôte' : 'Documents under host review'}
                    </strong>
                    <span style={{ fontSize: 12, lineHeight: 1.45 }}>
                      {fr
                        ? 'Nous allons vérifier vos documents et vous envoyer un message dès qu’ils seront acceptés pour que vous puissiez signer le contrat.'
                        : 'We will review your documents and send you a message as soon as they are accepted so you can sign the contract.'}
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                      {active.kycDocNumberMasked ? (
                        <span style={{ fontSize: 11.8 }} className="mono">{active.kycDocNumberMasked}</span>
                      ) : <span />}
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={kycBusy}
                        onClick={() => void syncKycStatus(active)}
                      >
                        <RefreshCw size={12} className={kycBusy ? 'spin' : undefined} />
                        <span>{kycBusy ? '...' : fr ? 'Actualiser' : 'Refresh'}</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    {active.kycStatus === 'declined' && (
                      <div
                        style={{
                          padding: '12px 14px',
                          borderRadius: 12,
                          border: '1.5px solid rgba(220, 38, 38, 0.45)',
                          background: 'rgba(239, 68, 68, 0.08)',
                          fontSize: 12.5,
                          color: '#991b1b',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 4,
                        }}
                      >
                        <strong style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                          <AlertTriangle size={15} />
                          {fr ? 'Documents refusés — merci d’envoyer de nouvelles photos' : 'Documents rejected — please upload new photos'}
                        </strong>
                        <span style={{ fontSize: 12, lineHeight: 1.45 }}>
                          {fr
                            ? 'Votre pièce d’identité a été refusée. Merci de reprendre une photo nette (4 coins visibles, sans reflet) et de la renvoyer.'
                            : 'Your ID document was rejected. Please retake a clear photo (all 4 corners visible, no glare) and submit again.'}
                        </span>
                      </div>
                    )}
                    {active.kycConfigured && (
                      <div
                        style={{
                          padding: '13px 14px',
                          borderRadius: 14,
                          border: '1px solid var(--border-strong)',
                          background: 'var(--bg-subtle)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 10,
                        }}
                      >
                        <label style={{ display: 'flex', flexDirection: 'column', gap: 6, margin: 0 }}>
                          <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--text-primary)' }}>
                            {fr ? '1. Type de document *' : '1. Document type *'}
                          </span>
                          <select
                            className="select"
                            value={scanDocChoice}
                            onChange={(e) => {
                              const next = e.target.value as '' | 'cin' | 'passport';
                              setScanDocChoice(next);
                              if (next) setIdType(next);
                              setIdDocDataUrl('');
                              setIdDocName('');
                              setIdBackDataUrl('');
                              setIdBackName('');
                              setKycError(null);
                            }}
                          >
                            <option value="">
                              {fr ? '— Choisir CNIE ou Passeport —' : '— Select CNIE or Passport —'}
                            </option>
                            <option value="cin">
                              {fr ? 'CNIE (Carte Nationale)' : 'CNIE (National ID Card)'}
                            </option>
                            <option value="passport">
                              {fr ? 'Passeport' : 'Passport'}
                            </option>
                          </select>
                        </label>

                        {scanDocChoice === 'cin' && (
                          <>
                            <div style={{ fontSize: 11.8, color: 'var(--text-muted)' }}>
                              {fr
                                ? 'CNIE sélectionnée : merci d’ajouter le recto et le verso.'
                                : 'CNIE selected: please upload both front and back sides.'}
                            </div>
                            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)' }}>
                              {fr ? '2. Recto de la CNIE *' : '2. CNIE front side *'}
                            </div>
                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                              <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer', flex: '1 1 150px', justifyContent: 'center' }}>
                                <Camera size={14} />
                                <span>{fr ? 'Prendre recto' : 'Take front'}</span>
                                <input type="file" accept="image/*" capture="environment" style={{ display: 'none' }} onChange={(e) => void handleIdUpload('front', e)} />
                              </label>
                              <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer', flex: '1 1 150px', justifyContent: 'center' }}>
                                <UploadCloud size={14} />
                                <span>{idDocName || (fr ? 'Importer recto / PDF' : 'Upload front / PDF')}</span>
                                <input type="file" accept="image/png,image/jpeg,image/webp,application/pdf,.jpg,.jpeg,.png,.webp,.pdf" style={{ display: 'none' }} onChange={(e) => void handleIdUpload('front', e)} />
                              </label>
                            </div>
                            {idDocName && (
                              <div style={{ fontSize: 11.8, color: '#047857', fontWeight: 600 }}>
                                ✓ {idDocName}
                              </div>
                            )}

                            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)' }}>
                              {fr ? '3. Verso de la CNIE *' : '3. CNIE back side *'}
                            </div>
                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                              <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer', flex: '1 1 150px', justifyContent: 'center' }}>
                                <Camera size={14} />
                                <span>{fr ? 'Prendre verso' : 'Take back'}</span>
                                <input type="file" accept="image/*" capture="environment" style={{ display: 'none' }} onChange={(e) => void handleIdUpload('back', e)} />
                              </label>
                              <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer', flex: '1 1 150px', justifyContent: 'center' }}>
                                <UploadCloud size={14} />
                                <span>{idBackName || (fr ? 'Importer verso / PDF' : 'Upload back / PDF')}</span>
                                <input type="file" accept="image/png,image/jpeg,image/webp,application/pdf,.jpg,.jpeg,.png,.webp,.pdf" style={{ display: 'none' }} onChange={(e) => void handleIdUpload('back', e)} />
                              </label>
                            </div>
                            {idBackName && (
                              <div style={{ fontSize: 11.8, color: '#047857', fontWeight: 600 }}>
                                ✓ {idBackName}
                              </div>
                            )}
                          </>
                        )}

                        {scanDocChoice === 'passport' && (
                          <>
                            <div style={{ fontSize: 11.8, color: 'var(--text-muted)' }}>
                              {fr
                                ? 'Passeport sélectionné : ajoutez uniquement la page photo.'
                                : 'Passport selected: upload the photo page only.'}
                            </div>
                            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)' }}>
                              {fr ? '2. Page photo du Passeport *' : '2. Passport photo page *'}
                            </div>
                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                              <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer', flex: '1 1 150px', justifyContent: 'center' }}>
                                <Camera size={14} />
                                <span>{fr ? 'Prendre photo' : 'Take photo'}</span>
                                <input type="file" accept="image/*" capture="environment" style={{ display: 'none' }} onChange={(e) => void handleIdUpload('front', e)} />
                              </label>
                              <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer', flex: '1 1 150px', justifyContent: 'center' }}>
                                <UploadCloud size={14} />
                                <span>{idDocName || (fr ? 'Importer photo / PDF' : 'Upload photo / PDF')}</span>
                                <input type="file" accept="image/png,image/jpeg,image/webp,application/pdf,.jpg,.jpeg,.png,.webp,.pdf" style={{ display: 'none' }} onChange={(e) => void handleIdUpload('front', e)} />
                              </label>
                            </div>
                            {idDocName && (
                              <div style={{ fontSize: 11.8, color: '#047857', fontWeight: 600 }}>
                                ✓ {idDocName}
                              </div>
                            )}
                          </>
                        )}

                        {kycError && <div className="auth-error-banner">{kycError}</div>}
                        {scanDocChoice && (
                          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              disabled={!idDocDataUrl || (scanDocChoice === 'cin' && !idBackDataUrl) || kycBusy}
                              onClick={() => void scanKyc(active)}
                            >
                              <ShieldCheck size={13} />
                              <span>
                                {kycBusy
                                  ? fr ? 'Envoi...' : 'Sending...'
                                  : scanDocChoice === 'passport'
                                    ? fr ? 'Envoyer le Passeport' : 'Send Passport'
                                    : fr ? 'Envoyer la CNIE (Recto + Verso)' : 'Send CNIE (Front + Back)'}
                              </span>
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {!active.kycConfigured && (
                      <>
                        <div style={{ display: 'grid', gridTemplateColumns: '140px 1fr', gap: 10 }}>
                          <label className="form-group" style={{ margin: 0 }}>
                            <span className="label">{fr ? 'Type pièce' : 'ID Type'}</span>
                            <select className="select" value={idType} onChange={(e) => setIdType(e.target.value as 'cin' | 'passport' | 'rc')}>
                              <option value="cin">CIN</option>
                              <option value="passport">Passport</option>
                              <option value="rc">RC</option>
                            </select>
                          </label>
                          <label className="form-group" style={{ margin: 0 }}>
                            <span className="label">{fr ? 'Numéro CIN / Passeport *' : 'ID Number *'}</span>
                            <input className="input" required placeholder="EE123456" value={idNumber} onChange={(e) => setIdNumber(e.target.value)} />
                          </label>
                        </div>

                        <label
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 10,
                            padding: '10px 12px',
                            borderRadius: 12,
                            border: '1px dashed rgba(20,17,15,0.22)',
                            background: 'var(--bg-subtle)',
                            cursor: 'pointer',
                            fontSize: 12.5,
                            fontWeight: 600,
                          }}
                        >
                          <UploadCloud size={17} color="#FF385C" />
                          <span>
                            {idDocName || (fr ? 'Déposer photo CIN / Passeport (PNG, JPG, PDF · max 4 Mo)' : 'Upload ID photo / PDF (max 4 MB)')}
                          </span>
                          <input type="file" accept="image/png,image/jpeg,image/webp,application/pdf" style={{ display: 'none' }} onChange={(e) => void handleIdUpload('front', e)} />
                        </label>
                      </>
                    )}
                  </>
                )}

                <label style={{ display: 'flex', alignItems: 'flex-start', gap: 9, fontSize: 12.2, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={privacyConsent}
                    onChange={(e) => setPrivacyConsent(e.target.checked)}
                    style={{ marginTop: 3 }}
                  />
                  <span>{fr ? DATA_PROTECTION_NOTICE.consentFr : DATA_PROTECTION_NOTICE.consentEn}</span>
                </label>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <span className="label" style={{ margin: 0 }}>
                      {fr ? 'Signez ci-dessous *' : 'Draw your signature below *'}
                    </span>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={clearCanvas}>
                      <Eraser size={13} />
                      <span>{fr ? 'Effacer' : 'Clear'}</span>
                    </button>
                  </div>
                  <canvas
                    ref={canvasRef}
                    width={560}
                    height={150}
                    onPointerDown={startDraw}
                    onPointerMove={moveDraw}
                    onPointerUp={endDraw}
                    onPointerLeave={endDraw}
                    style={{
                      width: '100%',
                      height: 130,
                      borderRadius: 14,
                      border: '1.5px solid rgba(20,17,15,0.16)',
                      background: '#ffffff',
                      touchAction: 'none',
                      cursor: 'crosshair',
                    }}
                  />
                </div>

                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={
                    submitting ||
                    (Boolean(active.kycConfigured) && active.kycStatus !== 'approved')
                  }
                >
                  <FileSignature size={15} />
                  <span>{submitting ? '...' : fr ? 'Valider & Signer le contrat' : 'Submit & Sign Contract'}</span>
                </button>

                {((active.houseRules?.length ?? 0) > 0 || Boolean(active.customHouseRules?.trim())) && (
                  !showDeclineBox ? (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ alignSelf: 'flex-start', color: '#dc2626' }}
                      onClick={() => setShowDeclineBox(true)}
                    >
                      <Ban size={13} />
                      <span>{fr ? 'Je refuse ce règlement intérieur' : 'Decline house rules'}</span>
                    </button>
                  ) : (
                    <div style={{ padding: 12, borderRadius: 12, background: 'rgba(220,38,38,0.06)', border: '1px solid rgba(220,38,38,0.28)', display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <div style={{ fontSize: 12.5, fontWeight: 700, color: '#991b1b', display: 'flex', gap: 6, alignItems: 'center' }}>
                        <AlertTriangle size={14} />
                        <span>{fr ? 'Sans acceptation, MarrakechHost ne pourra pas vous héberger.' : 'Without acceptance, MarrakechHost cannot host this stay.'}</span>
                      </div>
                      <input
                        className="input"
                        placeholder={fr ? 'Motif optionnel...' : 'Optional reason...'}
                        value={declineReason}
                        onChange={(e) => setDeclineReason(e.target.value)}
                      />
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button type="button" className="btn btn-danger-soft btn-sm" disabled={declining} onClick={() => void handleDecline()}>
                          {declining ? '...' : fr ? 'Confirmer le refus' : 'Confirm refusal'}
                        </button>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowDeclineBox(false)}>
                          {fr ? 'Annuler' : 'Cancel'}
                        </button>
                      </div>
                    </div>
                  )
                )}
              </form>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
};
