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
import { getLangDir, tr } from '../utils/i18n';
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
  const tx = (f: string, e: string, a: string) => tr(language, f, e, a);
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
      setKycError(
        tx(
          'Veuillez d’abord sélectionner CNIE ou Passeport.',
          'Please select CNIE or Passport first.',
          'يرجى اختيار البطاقة الوطنية أو جواز السفر أولًا.'
        )
      );
      return;
    }
    const selectedDocType: 'cin' | 'passport' = scanDocChoice;
    if (kycBusy || !idDocDataUrl || (selectedDocType === 'cin' && !idBackDataUrl)) {
      if (!idDocDataUrl) {
        setKycError(
          selectedDocType === 'passport'
            ? tx(
                'Ajoutez d’abord la page photo de votre Passeport.',
                'Please attach the photo page of your Passport first.',
                'يرجى إرفاق صفحة الصورة من جواز السفر أولًا.'
              )
            : tx(
                'Ajoutez d’abord la photo recto de votre CNIE.',
                'Please attach the front photo of your CNIE first.',
                'يرجى إرفاق صورة الوجه الأمامي للبطاقة الوطنية أولًا.'
              )
        );
      } else if (selectedDocType === 'cin' && !idBackDataUrl) {
        setKycError(
          tx(
            'Pour une CNIE, le recto ET le verso sont obligatoires.',
            'For a CNIE, both front and back sides are required.',
            'بالنسبة للبطاقة الوطنية، يجب إرفاق الوجه الأمامي والوجه الخلفي معًا.'
          )
        );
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
        tx(
          'Les photos sont trop volumineuses. Reprenez-les directement avec votre appareil photo.',
          'Photos are too large. Retake directly with your camera.',
          'حجم الصور كبير جدًا. يرجى إعادة التقاطها مباشرة بالكاميرا.'
        )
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
        setKycError(
          tx(
            'Connexion coupée pendant l’envoi. Réessayez.',
            'Connection dropped. Please retry.',
            'انقطع الاتصال أثناء الإرسال. يرجى إعادة المحاولة.'
          )
        );
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 413) {
          setKycError(
            tx(
              'Photos trop volumineuses. Reprenez une photo standard.',
              'Photos are too large.',
              'حجم الصور كبير جدًا. يرجى التقاط صورة قياسية.'
            )
          );
          return;
        }
        setKycError(
          data.message ||
            tx(
              'Vérification du document impossible.',
              'Could not verify document.',
              'تعذّر التحقق من الوثيقة.'
            )
        );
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
        setKycError(
          data.message ||
            tx('Actualisation impossible.', 'Could not refresh status.', 'تعذّر تحديث الحالة.')
        );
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
          ? tx(
              'Format HEIC non accepté. Prenez une photo directe ou JPG.',
              'HEIC not supported. Use camera or JPG.',
              'صيغة HEIC غير مدعومة. التقط صورة مباشرة أو بصيغة JPG.'
            )
          : code === 'unsupported_type'
            ? tx(
                'Formats autorisés : PNG, JPG, WEBP ou PDF.',
                'Allowed: PNG, JPG, WEBP, or PDF only.',
                'الصيغ المسموح بها: PNG أو JPG أو WEBP أو PDF فقط.'
              )
            : code === 'pdf_too_large'
              ? tx('PDF max : 3 Mo.', 'Max PDF: 3 MB.', 'الحد الأقصى لملف PDF هو 3 ميغابايت.')
              : tx(
                  'Fichier illisible (max 20 Mo).',
                  'Could not read file (max 20 MB).',
                  'تعذّرت قراءة الملف (الحد الأقصى 20 ميغابايت).'
                )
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
        onNotify(
          'err',
          data.message ||
            tx('Refus impossible.', 'Could not record refusal.', 'تعذّر تسجيل الرفض.')
        );
        return;
      }
      const updated = data.contract as ClientContract;
      onUpdated(updated);
      setActive(updated);
      setShowDeclineBox(false);
      onNotify(
        'err',
        tx(
          'Règlement refusé. Sans acceptation, MarrakechHost ne peut pas héberger ce séjour.',
          'House rules declined. MarrakechHost cannot host this stay without acceptance.',
          'تم رفض النظام الداخلي. لا يمكن لمراكش هوست استضافة هذه الإقامة دون الموافقة عليه.'
        )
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
        tx(
          'Vous devez accepter le règlement intérieur pour pouvoir séjourner.',
          'You must accept the house rules before signing.',
          'يجب الموافقة على النظام الداخلي قبل توقيع العقد.'
        )
      );
      return;
    }
    if (!privacyConsent) {
      onNotify(
        'err',
        tx(
          'Veuillez confirmer la notice de protection des données CIN / Passeport.',
          'Please acknowledge the CIN / Passport data protection notice.',
          'يرجى تأكيد الموافقة على إشعار حماية بيانات الهوية.'
        )
      );
      return;
    }
    if (!hasStroke) {
      onNotify(
        'err',
        tx(
          'Veuillez signer dans la zone prévue.',
          'Please draw your signature first.',
          'يرجى رسم توقيعك داخل الإطار أولًا.'
        )
      );
      return;
    }
    const kycCleared = active.kycStatus === 'approved';
    if (active.kycConfigured && !kycCleared) {
      onNotify(
        'err',
        active.kycStatus === 'review'
          ? tx(
              'Nous vérifions vos documents. Vous recevrez un message dès leur acceptation pour pouvoir signer.',
              'We are reviewing your documents. You will receive a message once accepted so you can sign.',
              'نحن نراجع وثائقك حاليًا. ستتلقى رسالة فور اعتمادها لتتمكن من التوقيع.'
            )
          : tx(
              'Veuillez scanner votre pièce d’identité (CNIE ou Passeport) avant de signer.',
              'Please scan your ID or Passport before signing.',
              'يرجى رفع وثيقة الهوية (البطاقة الوطنية أو جواز السفر) قبل التوقيع.'
            )
      );
      return;
    }
    if (!kycCleared && idNumber.trim().length < 3) {
      onNotify(
        'err',
        tx(
          'Veuillez vérifier votre identité ou saisir votre numéro CIN / Passeport.',
          'Verify your identity or enter your CIN / Passport number.',
          'يرجى التحقق من هويتك أو إدخال رقم البطاقة الوطنية / جواز السفر.'
        )
      );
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
        onNotify(
          'err',
          data.message ||
            tx('Signature impossible.', 'Could not sign contract.', 'تعذّر توقيع العقد.')
        );
        return;
      }
      const updated = data.contract as ClientContract;
      onUpdated(updated);
      setActive(updated);
      onNotify(
        'ok',
        tx(
          'Contrat signé ! Règlement validé et équipe MarrakechHost notifiée.',
          'Contract signed! House rules confirmed and MarrakechHost notified.',
          'تم توقيع العقد بنجاح! تم تأكيد النظام الداخلي وإشعار فريق مراكش هوست.'
        )
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (contracts.length === 0) {
    return (
      <div
        className="card card-pad"
        dir={getLangDir(language)}
        style={{ textAlign: 'center', padding: 36, color: 'var(--text-muted)' }}
      >
        <FileSignature size={30} style={{ marginBottom: 8, opacity: 0.55 }} />
        <div style={{ fontWeight: 700, marginBottom: 4, color: 'var(--text-primary)' }}>
          {tx(
            'Aucun contrat reçu pour le moment',
            'No contract sent yet',
            'لا يوجد أي عقد مرسَل حاليًا'
          )}
        </div>
        <p style={{ margin: 0, fontSize: 13.5 }}>
          {tx(
            'Dès confirmation de votre réservation, votre contrat officiel MarrakechHost apparaîtra ici pour téléchargement et signature.',
            'Once your reservation is confirmed, your official MarrakechHost contract will appear here ready to download and e-sign.',
            'بمجرد تأكيد حجزك، سيظهر عقد مراكش هوست الرسمي هنا جاهزًا للتحميل والتوقيع الإلكتروني.'
          )}
        </p>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }} dir={getLangDir(language)}>
      {contracts.map((c) => {
        const ruleCount = (c.houseRules?.length ?? 0) + (c.customHouseRules?.trim() ? 1 : 0);
        return (
          <div key={c.id} className="pro-contract-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
              <div>
                <div style={{ fontSize: 16.5, fontWeight: 800 }}>{c.title}</div>
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
                  {c.propertyName || tx('Marrakech', 'Marrakech', 'مراكش')} · {c.startDate ? formatDate(c.startDate, language) : ''}
                  {c.endDate ? ` ${language === 'ar' ? '←' : '→'} ${formatDate(c.endDate, language)}` : ''}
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
                  ? tx('Signé', 'Signed', 'موقَّع')
                  : c.status === 'declined'
                    ? tx('Refusé', 'Declined', 'مرفوض')
                    : c.status === 'cancelled'
                      ? tx('Annulé', 'Cancelled', 'ملغى')
                      : tx('À signer', 'Action Needed', 'بانتظار التوقيع')}
              </span>
            </div>

            {c.status === 'declined' && (
              <div className="pro-declined-banner">
                <Ban size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>
                  {tx(
                    'Règlement refusé — Sans acceptation, MarrakechHost ne peut pas héberger ce séjour.',
                    'House rules declined — MarrakechHost cannot host this stay without acceptance.',
                    'تم رفض النظام الداخلي — لا يمكن لمراكش هوست استضافة هذه الإقامة دون الموافقة عليه.'
                  )}
                </span>
              </div>
            )}

            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 13, alignItems: 'center' }}>
              <span><strong className="num">{formatMoney(c.rentMad, currency, language)}</strong></span>
              {c.depositMad > 0 && (
                <span style={{ color: 'var(--text-muted)' }}>
                  {tx('Caution :', 'Deposit:', 'الضمان المالي:')} <span className="num">{formatMoney(c.depositMad, currency, language)}</span>
                </span>
              )}
              {ruleCount > 0 && (
                <span className="badge badge-neutral">
                  <ShieldCheck size={11} />
                  <span className="num">{ruleCount}</span> {tx('règle(s)', 'rule(s)', 'قواعد')}
                </span>
              )}
              {c.documentName && (
                <span style={{ color: 'var(--accent)', fontWeight: 600 }}>
                  <FileText size={13} style={{ verticalAlign: 'middle', marginInlineEnd: 4 }} />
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
                    ? tx('Consulter / Télécharger', 'View / Download', 'عرض / تحميل')
                    : c.status === 'declined'
                      ? tx('Voir le détail', 'View Details', 'عرض التفاصيل')
                      : tx('Lire règles & Signer', 'Review Rules & Sign', 'مراجعة القواعد والتوقيع')}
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
                  <span>{tx('Télécharger PDF', 'Download File', 'تحميل الملف')}</span>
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
            dir={getLangDir(language)}
            style={{ padding: 24, maxWidth: 820, maxHeight: '92vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 14 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text-secondary)' }}>
                {tx('Aperçu officiel du contrat', 'Official Contract Document', 'المعاينة الرسمية للعقد')}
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
                    <span>{tx('Pièce jointe', 'Attachment', 'المرفق')}</span>
                  </a>
                )}
                <PdfExportButton
                  targetSelector=".printable-document .legal-doc"
                  filename={`Contrat-${active.id.slice(0, 8).toUpperCase()}`}
                  title={active.title}
                  label={tx('Imprimer / PDF', 'Print / PDF', 'طباعة / PDF')}
                  className="btn btn-secondary btn-sm"
                />
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setActive(null)}
                  aria-label={tx('Fermer', 'Close', 'إغلاق')}
                >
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
                      {tx(
                        'Adresse exacte & lien Google Maps (débloqué)',
                        'Exact Address & Google Maps (unlocked)',
                        'العنوان الدقيق ورابط خرائط Google (مفتوح)'
                      )}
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
                        <span>{tx('Ouvrir Google Maps', 'Open Google Maps', 'فتح خرائط Google')}</span>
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
                      {tx(
                        'J’accepte l’intégralité du règlement intérieur (sans acceptation, MarrakechHost ne pourra pas m’héberger).',
                        'I accept all house rules above (without acceptance, MarrakechHost cannot host this stay).',
                        'أوافق على جميع بنود النظام الداخلي أعلاه (بدون الموافقة لا يمكن لمراكش هوست استضافتي).'
                      )}
                    </span>
                  </label>
                )}

                <div className="pro-privacy-shield" style={{ padding: '12px 14px' }}>
                  <div className="pro-privacy-shield-icon">
                    <ShieldCheck size={17} />
                  </div>
                  <div style={{ fontSize: 12, lineHeight: 1.45 }}>
                    <strong>
                      {tx(
                        DATA_PROTECTION_NOTICE.titleFr,
                        DATA_PROTECTION_NOTICE.titleEn,
                        DATA_PROTECTION_NOTICE.titleAr
                      )}
                    </strong>
                    <div style={{ color: 'var(--text-secondary)', marginTop: 2 }}>
                      {tx(
                        DATA_PROTECTION_NOTICE.bodyFr,
                        DATA_PROTECTION_NOTICE.bodyEn,
                        DATA_PROTECTION_NOTICE.bodyAr
                      )}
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
                      <strong>
                        {tx(
                          'Identité vérifiée (ID Analyzer)',
                          'Identity verified (ID Analyzer)',
                          'تم التحقق من الهوية (ID Analyzer)'
                        )}
                      </strong>
                      {active.kycDocNumberMasked ? (
                        <>
                          {' · '}
                          <span className="mono" dir="ltr">
                            {active.kycDocNumberMasked}
                          </span>
                        </>
                      ) : null}
                      {active.kycFaceMatch !== null && active.kycFaceMatch !== undefined ? (
                        <>
                          {' · '}
                          <span className="num" dir="ltr">
                            {Math.round(active.kycFaceMatch)}%
                          </span>
                        </>
                      ) : null}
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
                      {tx(
                        'Documents en cours de vérification par l’hôte',
                        'Documents under host review',
                        'الوثائق قيد المراجعة من قِبل المضيف'
                      )}
                    </strong>
                    <span style={{ fontSize: 12, lineHeight: 1.45 }}>
                      {tx(
                        'Nous allons vérifier vos documents et vous envoyer un message dès qu’ils seront acceptés pour que vous puissiez signer le contrat.',
                        'We will review your documents and send you a message as soon as they are accepted so you can sign the contract.',
                        'سنراجع وثائقك وسنرسل لك إشعارًا فور اعتمادها لتتمكن من توقيع العقد.'
                      )}
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                      {active.kycDocNumberMasked ? (
                        <span style={{ fontSize: 11.8 }} className="mono" dir="ltr">
                          {active.kycDocNumberMasked}
                        </span>
                      ) : (
                        <span />
                      )}
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={kycBusy}
                        onClick={() => void syncKycStatus(active)}
                      >
                        <RefreshCw size={12} className={kycBusy ? 'spin' : undefined} />
                        <span>{kycBusy ? '...' : tx('Actualiser', 'Refresh', 'تحديث')}</span>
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
                          {tx(
                            'Documents refusés — merci d’envoyer de nouvelles photos',
                            'Documents rejected — please upload new photos',
                            'تم رفض الوثائق — يرجى إرسال صور جديدة واضحة'
                          )}
                        </strong>
                        <span style={{ fontSize: 12, lineHeight: 1.45 }}>
                          {tx(
                            'Votre pièce d’identité a été refusée. Merci de reprendre une photo nette (4 coins visibles, sans reflet) et de la renvoyer.',
                            'Your ID document was rejected. Please retake a clear photo (all 4 corners visible, no glare) and submit again.',
                            'تم رفض وثيقة الهوية. يرجى إعادة التقاط صورة واضحة (بظهور الزوايا الأربع ودون انعكاس) وإعادة إرسالها.'
                          )}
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
                            {tx('1. Type de document *', '1. Document type *', '1. نوع الوثيقة *')}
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
                              {tx(
                                '— Choisir CNIE ou Passeport —',
                                '— Select CNIE or Passport —',
                                '— اختر البطاقة الوطنية أو جواز السفر —'
                              )}
                            </option>
                            <option value="cin">
                              {tx(
                                'CNIE (Carte Nationale)',
                                'CNIE (National ID Card)',
                                'البطاقة الوطنية للتعريف (CNIE)'
                              )}
                            </option>
                            <option value="passport">
                              {tx('Passeport', 'Passport', 'جواز السفر')}
                            </option>
                          </select>
                        </label>

                        {scanDocChoice === 'cin' && (
                          <>
                            <div style={{ fontSize: 11.8, color: 'var(--text-muted)' }}>
                              {tx(
                                'CNIE sélectionnée : merci d’ajouter le recto et le verso.',
                                'CNIE selected: please upload both front and back sides.',
                                'تم اختيار البطاقة الوطنية: يرجى إرفاق الوجه الأمامي والخلفي معًا.'
                              )}
                            </div>
                            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)' }}>
                              {tx('2. Recto de la CNIE *', '2. CNIE front side *', '2. الوجه الأمامي للبطاقة الوطنية *')}
                            </div>
                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                              <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer', flex: '1 1 150px', justifyContent: 'center' }}>
                                <Camera size={14} />
                                <span>{tx('Prendre recto', 'Take front', 'تصوير الوجه الأمامي')}</span>
                                <input type="file" accept="image/*" capture="environment" style={{ display: 'none' }} onChange={(e) => void handleIdUpload('front', e)} />
                              </label>
                              <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer', flex: '1 1 150px', justifyContent: 'center' }}>
                                <UploadCloud size={14} />
                                <span>
                                  {idDocName ||
                                    tx(
                                      'Importer recto / PDF',
                                      'Upload front / PDF',
                                      'رفع الأمامي / PDF'
                                    )}
                                </span>
                                <input type="file" accept="image/png,image/jpeg,image/webp,application/pdf,.jpg,.jpeg,.png,.webp,.pdf" style={{ display: 'none' }} onChange={(e) => void handleIdUpload('front', e)} />
                              </label>
                            </div>
                            {idDocName && (
                              <div style={{ fontSize: 11.8, color: '#047857', fontWeight: 600 }} dir="ltr">
                                ✓ {idDocName}
                              </div>
                            )}

                            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)' }}>
                              {tx('3. Verso de la CNIE *', '3. CNIE back side *', '3. الوجه الخلفي للبطاقة الوطنية *')}
                            </div>
                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                              <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer', flex: '1 1 150px', justifyContent: 'center' }}>
                                <Camera size={14} />
                                <span>{tx('Prendre verso', 'Take back', 'تصوير الوجه الخلفي')}</span>
                                <input type="file" accept="image/*" capture="environment" style={{ display: 'none' }} onChange={(e) => void handleIdUpload('back', e)} />
                              </label>
                              <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer', flex: '1 1 150px', justifyContent: 'center' }}>
                                <UploadCloud size={14} />
                                <span>
                                  {idBackName ||
                                    tx(
                                      'Importer verso / PDF',
                                      'Upload back / PDF',
                                      'رفع الخلفي / PDF'
                                    )}
                                </span>
                                <input type="file" accept="image/png,image/jpeg,image/webp,application/pdf,.jpg,.jpeg,.png,.webp,.pdf" style={{ display: 'none' }} onChange={(e) => void handleIdUpload('back', e)} />
                              </label>
                            </div>
                            {idBackName && (
                              <div style={{ fontSize: 11.8, color: '#047857', fontWeight: 600 }} dir="ltr">
                                ✓ {idBackName}
                              </div>
                            )}
                          </>
                        )}

                        {scanDocChoice === 'passport' && (
                          <>
                            <div style={{ fontSize: 11.8, color: 'var(--text-muted)' }}>
                              {tx(
                                'Passeport sélectionné : ajoutez uniquement la page photo.',
                                'Passport selected: upload the photo page only.',
                                'تم اختيار جواز السفر: يرجى إرفاق صفحة الصورة فقط.'
                              )}
                            </div>
                            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)' }}>
                              {tx(
                                '2. Page photo du Passeport *',
                                '2. Passport photo page *',
                                '2. صفحة الصورة من جواز السفر *'
                              )}
                            </div>
                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                              <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer', flex: '1 1 150px', justifyContent: 'center' }}>
                                <Camera size={14} />
                                <span>{tx('Prendre photo', 'Take photo', 'التقاط صورة')}</span>
                                <input type="file" accept="image/*" capture="environment" style={{ display: 'none' }} onChange={(e) => void handleIdUpload('front', e)} />
                              </label>
                              <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer', flex: '1 1 150px', justifyContent: 'center' }}>
                                <UploadCloud size={14} />
                                <span>
                                  {idDocName ||
                                    tx(
                                      'Importer photo / PDF',
                                      'Upload photo / PDF',
                                      'رفع صورة / PDF'
                                    )}
                                </span>
                                <input type="file" accept="image/png,image/jpeg,image/webp,application/pdf,.jpg,.jpeg,.png,.webp,.pdf" style={{ display: 'none' }} onChange={(e) => void handleIdUpload('front', e)} />
                              </label>
                            </div>
                            {idDocName && (
                              <div style={{ fontSize: 11.8, color: '#047857', fontWeight: 600 }} dir="ltr">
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
                                  ? tx('Envoi...', 'Sending...', 'جارٍ الإرسال...')
                                  : scanDocChoice === 'passport'
                                    ? tx('Envoyer le Passeport', 'Send Passport', 'إرسال جواز السفر')
                                    : tx(
                                        'Envoyer la CNIE (Recto + Verso)',
                                        'Send CNIE (Front + Back)',
                                        'إرسال البطاقة الوطنية (الأمامي + الخلفي)'
                                      )}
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
                            <span className="label">{tx('Type pièce', 'ID Type', 'نوع الوثيقة')}</span>
                            <select className="select" value={idType} onChange={(e) => setIdType(e.target.value as 'cin' | 'passport' | 'rc')}>
                              <option value="cin">{tx('CIN', 'CIN', 'البطاقة الوطنية')}</option>
                              <option value="passport">{tx('Passeport', 'Passport', 'جواز السفر')}</option>
                              <option value="rc">{tx('RC', 'RC', 'السجل التجاري')}</option>
                            </select>
                          </label>
                          <label className="form-group" style={{ margin: 0 }}>
                            <span className="label">
                              {tx(
                                'Numéro CIN / Passeport *',
                                'ID Number *',
                                'رقم البطاقة الوطنية / جواز السفر *'
                              )}
                            </span>
                            <input
                              className="input mono"
                              dir="ltr"
                              required
                              placeholder="EE123456"
                              value={idNumber}
                              onChange={(e) => setIdNumber(e.target.value)}
                            />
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
                            {idDocName ||
                              tx(
                                'Déposer photo CIN / Passeport (PNG, JPG, PDF · max 4 Mo)',
                                'Upload ID photo / PDF (max 4 MB)',
                                'رفع صورة الهوية أو ملف PDF (بحد أقصى 4 ميغابايت)'
                              )}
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
                  <span>
                    {tx(
                      DATA_PROTECTION_NOTICE.consentFr,
                      DATA_PROTECTION_NOTICE.consentEn,
                      DATA_PROTECTION_NOTICE.consentAr
                    )}
                  </span>
                </label>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <span className="label" style={{ margin: 0 }}>
                      {tx('Signez ci-dessous *', 'Draw your signature below *', 'وقّع داخل الإطار أدناه *')}
                    </span>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={clearCanvas}>
                      <Eraser size={13} />
                      <span>{tx('Effacer', 'Clear', 'مسح')}</span>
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
                  <span>
                    {submitting
                      ? '...'
                      : tx(
                          'Valider & Signer le contrat',
                          'Submit & Sign Contract',
                          'اعتماد وتوقيع العقد'
                        )}
                  </span>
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
                      <span>
                        {tx(
                          'Je refuse ce règlement intérieur',
                          'Decline house rules',
                          'أرفض هذا النظام الداخلي'
                        )}
                      </span>
                    </button>
                  ) : (
                    <div style={{ padding: 12, borderRadius: 12, background: 'rgba(220,38,38,0.06)', border: '1px solid rgba(220,38,38,0.28)', display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <div style={{ fontSize: 12.5, fontWeight: 700, color: '#991b1b', display: 'flex', gap: 6, alignItems: 'center' }}>
                        <AlertTriangle size={14} />
                        <span>
                          {tx(
                            'Sans acceptation, MarrakechHost ne pourra pas vous héberger.',
                            'Without acceptance, MarrakechHost cannot host this stay.',
                            'بدون الموافقة على النظام الداخلي، لا يمكن لمراكش هوست استضافتك.'
                          )}
                        </span>
                      </div>
                      <input
                        className="input"
                        placeholder={tx(
                          'Motif optionnel...',
                          'Optional reason...',
                          'السبب (اختياري)...'
                        )}
                        value={declineReason}
                        onChange={(e) => setDeclineReason(e.target.value)}
                      />
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button type="button" className="btn btn-danger-soft btn-sm" disabled={declining} onClick={() => void handleDecline()}>
                          {declining ? '...' : tx('Confirmer le refus', 'Confirm refusal', 'تأكيد الرفض')}
                        </button>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowDeclineBox(false)}>
                          {tx('Annuler', 'Cancel', 'إلغاء')}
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
