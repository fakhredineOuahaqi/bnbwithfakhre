import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  Camera,
  CheckCircle2,
  Download,
  ExternalLink,
  FileCheck2,
  FileSignature,
  Loader2,
  Lock,
  MapPin,
  RefreshCw,
  RotateCw,
  ShieldCheck,
  UploadCloud,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import type { ClientContract, CoGuestInfo, Language } from '../types';
import { DATA_PROTECTION_NOTICE, getLocalizedHouseRule } from '../data/houseRules';
import { formatDate, formatMoney } from '../utils/currency';
import { estimateDataUrlBytes, readAndOptimizeIdFile, rotateDataUrl90 } from '../utils/imageCompress';
import { compareContractIdentity } from '../utils/identityMatch';
import { resolvePropertyImage } from '../utils/propertyAssets';
import { LegalContractDocument } from './LegalContractDocument';
import { BrandLoader } from './BrandLoader';
import { MenzilLogo } from './MenzilLogo';
import { SignaturePaintPad } from './SignaturePaintPad';
import { PdfExportButton } from './PdfExportButton';
import fallbackPhoto from '../assets/gallery/photo2.jpg';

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

function splitInitialName(full: string): { first: string; last: string } {
  const parts = full.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return { first: parts[0] || '', last: '' };
  return { first: parts[0], last: parts.slice(1).join(' ') };
}

export const ContractPortal: React.FC<ContractPortalProps> = ({
  token,
  initialLanguage = 'fr',
  isPreview = false,
  onExit,
}) => {
  const [lang, setLang] = useState<Language>(() => {
    try {
      const q = new URLSearchParams(window.location.search).get('lang');
      if (q === 'ar' || q === 'en' || q === 'fr') return q;
    } catch {
      // ignore
    }
    return initialLanguage;
  });
  const ar = lang === 'ar';
  const fr = lang === 'fr';
  const tx = (frText: string, enText: string, arText: string) => (ar ? arText : fr ? frText : enText);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [contract, setContract] = useState<ClientContract | null>(null);
  const [property, setProperty] = useState<PublicProperty | null>(null);
  const [platform, setPlatform] = useState<PublicPlatform | null>(null);

  // 1 = Rules, 2 = Exact Identity (First/Last/DOB), 3 = KYC Verification, 4 = Signature, 5 = Done
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [rulesAccepted, setRulesAccepted] = useState(false);
  const [showDeclineBox, setShowDeclineBox] = useState(false);
  const [declineReason, setDeclineReason] = useState('');
  const [declining, setDeclining] = useState(false);

  // Step 2: Exact Identity matching CNIE / Passport
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [dob, setDob] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [coGuests, setCoGuests] = useState<CoGuestInfo[]>([]);
  const [coScanBusy, setCoScanBusy] = useState<Record<number, boolean>>({});
  const [coScanMsg, setCoScanMsg] = useState<Record<number, string>>({});
  const [coScanErr, setCoScanErr] = useState<Record<number, string>>({});
  const [coDocType, setCoDocType] = useState<Record<number, 'cin' | 'passport' | 'minor' | ''>>({});
  const [coFrontDraft, setCoFrontDraft] = useState<Record<number, { url: string; name: string }>>({});
  const [coBackDraft, setCoBackDraft] = useState<Record<number, { url: string; name: string }>>({});
  const [coMinorDraft, setCoMinorDraft] = useState<
    Record<number, { fullName: string; dob: string; guardianConfirmed: boolean }>
  >({});
  const [privacyConsent, setPrivacyConsent] = useState(false);
  const [savingIdentity, setSavingIdentity] = useState(false);
  const [identityError, setIdentityError] = useState<string | null>(null);

  const [idType, setIdType] = useState<'cin' | 'passport' | 'rc'>('cin');
  const [scanDocChoice, setScanDocChoice] = useState<'' | 'cin' | 'passport'>('');
  const [idNumber, setIdNumber] = useState('');
  const [idDocDataUrl, setIdDocDataUrl] = useState('');
  const [idDocName, setIdDocName] = useState('');
  const [idBackDataUrl, setIdBackDataUrl] = useState('');
  const [idBackName, setIdBackName] = useState('');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [kycScanning, setKycScanning] = useState(false);
  const [scanPhase, setScanPhase] = useState<0 | 1 | 2>(0);
  const [kycError, setKycError] = useState<string | null>(null);
  const [syncingStatus, setSyncingStatus] = useState(false);
  const [kycRetryOpen, setKycRetryOpen] = useState(false);

  // Step 4: Signature (Paint-Box saved locally + in PostgreSQL)
  const [finalConfirm, setFinalConfirm] = useState(false);
  const [hasStroke, setHasStroke] = useState(false);
  const [sigDataUrl, setSigDataUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const fullName = `${firstName.trim()} ${lastName.trim()}`.trim();
  const sigStorageKey = `menzil_contract_sig_${token}`;

  const applyKycContractUpdate = (updated: ClientContract) => {
    setContract(updated);
    if (updated.guestFirstName && !firstName.trim()) setFirstName(updated.guestFirstName);
    if (updated.guestLastName && !lastName.trim()) setLastName(updated.guestLastName);
    if (updated.guestDob && !dob.trim()) setDob(updated.guestDob);
    if (updated.kycDocType === 'passport' || updated.kycDocType === 'cin' || updated.kycDocType === 'rc') {
      setIdType(updated.kycDocType);
    }
    if (updated.kycDocNumberMasked && !idNumber.trim()) {
      setIdNumber(updated.kycDocNumberMasked);
    }
  };

  const draftKey = `menzil_contract_draft_${token}`;

  const readDraft = () => {
    try {
      const raw = window.sessionStorage.getItem(draftKey);
      if (!raw) return null;
      return JSON.parse(raw) as {
        firstName?: string;
        lastName?: string;
        dob?: string;
        phone?: string;
        email?: string;
      };
    } catch {
      return null;
    }
  };

  const readSigDraft = (): string => {
    try {
      return window.localStorage.getItem(sigStorageKey) || '';
    } catch {
      return '';
    }
  };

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
              ? initialLanguage === 'ar'
                ? 'انتهت صلاحية رابط هذا العقد. يُرجى التواصل مع خدمة الكونسيرج MarrakechHost.'
                : initialLanguage === 'fr'
                  ? 'Ce lien de contrat a expiré. Merci de contacter MarrakechHost Concierge.'
                  : 'This contract link has expired. Please contact MarrakechHost Concierge.'
              : initialLanguage === 'ar'
                ? 'رابط العقد غير موجود أو تم إلغاؤه.'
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
        const draft = readDraft();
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
        if (c.guestFirstName || c.guestLastName) {
          setFirstName(draft?.firstName || c.guestFirstName || '');
          setLastName(draft?.lastName || c.guestLastName || '');
        } else {
          const split = splitInitialName(c.kycVerifiedName || c.userName || '');
          setFirstName(draft?.firstName || split.first);
          setLastName(draft?.lastName || split.last);
        }
        setDob(draft?.dob || c.guestDob || '');
        setPhone(draft?.phone || c.userPhone || '');
        setEmail(draft?.email || c.userEmail || '');
        const extraSlots = Math.max(0, (c.guestsCount ?? 1) - 1);
        const savedCo = Array.isArray(c.coGuests) ? c.coGuests : [];
        setCoGuests(
          Array.from({ length: extraSlots }, (_, idx) => {
            const s = savedCo[idx];
            const isMinor = Boolean(s?.idType === 'minor' || s?.isMinor);
            return {
              fullName: s?.fullName || '',
              nationality: s?.nationality || '',
              dob: s?.dob || '',
              idType: isMinor ? 'minor' : s?.idType === 'passport' ? 'passport' : 'cin',
              idNumber: isMinor ? '' : s?.idNumber || '',
              isMinor: isMinor || undefined,
              guardianConfirmed: isMinor ? Boolean(s?.guardianConfirmed) : undefined,
              archivedAt: s?.archivedAt,
            };
          })
        );
        setRulesAccepted(Boolean(c.houseRulesAccepted));
        setPrivacyConsent(Boolean(c.privacyConsentAccepted));
        if (c.kycDocType === 'passport' || c.kycDocType === 'cin' || c.kycDocType === 'rc') {
          setIdType(c.kycDocType);
        }
        if (c.kycDocNumberMasked) setIdNumber(c.kycDocNumberMasked);
        const restoredSig = c.signatureDraftUrl || readSigDraft();
        if (restoredSig && c.status !== 'signed') {
          setSigDataUrl(restoredSig);
          setHasStroke(true);
        }
        if (c.status === 'signed' || c.status === 'declined' || c.status === 'cancelled') {
          setStep(5);
        } else {
          const hasContractRules =
            (c.houseRules && c.houseRules.length > 0) || Boolean(c.customHouseRules?.trim());
          const hasSavedIdentity = Boolean(
            (c.guestFirstName || '').trim() && (c.guestLastName || '').trim() && (c.guestDob || '').trim()
          );
          const kycOk = c.kycConfigured ? c.kycStatus === 'approved' : true;
          let resumeStep: 1 | 2 | 3 | 4 =
            c.currentStep === 2 || c.currentStep === 3 || c.currentStep === 4 ? c.currentStep : 1;
          if (resumeStep >= 2 && hasContractRules && !c.houseRulesAccepted) resumeStep = 1;
          if (resumeStep >= 3 && !hasSavedIdentity) resumeStep = 2;
          if (resumeStep >= 4 && !kycOk) resumeStep = 3;
          setStep(resumeStep);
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, initialLanguage]);

  // Persist unsaved form drafts locally so switching to the phone camera app never wipes inputs
  useEffect(() => {
    if (loading || !contract || step === 5) return;
    try {
      window.sessionStorage.setItem(
        draftKey,
        JSON.stringify({ firstName, lastName, dob, phone, email })
      );
    } catch {
      // ignore storage quota errors
    }
  }, [loading, contract, step, draftKey, firstName, lastName, dob, phone, email]);

  // Preconnect to ID Analyzer iframe origin and warm the serverless API container on Step 2/3
  useEffect(() => {
    if (!contract?.kycConfigured || (step !== 2 && step !== 3)) return;
    const links: HTMLLinkElement[] = [];
    const ensureHint = (rel: string, href: string, crossOrigin?: string) => {
      if (document.querySelector(`link[rel="${rel}"][href="${href}"]`)) return;
      const el = document.createElement('link');
      el.rel = rel;
      el.href = href;
      if (crossOrigin) el.crossOrigin = crossOrigin;
      document.head.appendChild(el);
      links.push(el);
    };
    ensureHint('dns-prefetch', 'https://v.idanalyzer.com');
    ensureHint('preconnect', 'https://v.idanalyzer.com', 'anonymous');
    void fetch('/api/onboarding?ping=1', { method: 'GET', credentials: 'same-origin' }).catch(() => {});
    return () => {
      links.forEach((el) => el.remove());
    };
  }, [contract?.kycConfigured, step]);

  // Auto-poll ID Analyzer status while guest is completing DocuPass in Step 3 (+ instant sync on tab return)
  useEffect(() => {
    const canSyncIdAnalyzer = Boolean(
      contract?.kycReference ||
        contract?.hasKycTransaction ||
        contract?.kycStatus === 'pending' ||
        contract?.kycStatus === 'review' ||
        contract?.kycStatus === 'declined'
    );
    if (
      step !== 3 ||
      !canSyncIdAnalyzer ||
      !contract ||
      contract.status === 'signed' ||
      contract.status === 'declined' ||
      contract.status === 'cancelled'
    ) {
      return;
    }
    let active = true;
    const runSync = () => {
      void fetch('/api/onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ kind: 'kyc.sync', token }),
      })
        .then(async (res) => {
          if (!res.ok || !active) return;
          const data = await res.json().catch(() => ({}));
          if (!active || !data.contract) return;
          const updated = data.contract as ClientContract;
          setContract(updated);
          if (updated.kycStatus === 'approved' || updated.kycStatus === 'declined') {
            setKycRetryOpen(false);
            setKycError(null);
          }
          if (updated.kycDocType === 'passport' || updated.kycDocType === 'cin' || updated.kycDocType === 'rc') {
            setIdType(updated.kycDocType);
          }
          if (updated.kycDocNumberMasked) {
            setIdNumber((prev) => (prev.trim() ? prev : updated.kycDocNumberMasked || ''));
          }
        })
        .catch(() => {
          // Silent background polling ignores transient network hiccups
        });
    };
    runSync();
    const timer = window.setInterval(runSync, 8000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') runSync();
    };
    window.addEventListener('focus', runSync);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', runSync);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [step, contract?.kycReference, contract?.hasKycTransaction, contract?.kycStatus, contract?.status, token]);

  const refreshIdAnalyzerStatus = async () => {
    if (syncingStatus) return;
    setSyncingStatus(true);
    setKycError(null);
    try {
      const res = await fetch('/api/onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ kind: 'kyc.sync', token }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.contract) {
        const updated = data.contract as ClientContract;
        applyKycContractUpdate(updated);
        if (updated.kycStatus === 'approved' || updated.kycStatus === 'declined') {
          setKycRetryOpen(false);
        }
      } else {
        setKycError(
          (typeof data.message === 'string' && data.message) ||
            tx('Impossible d’actualiser le statut.', 'Could not refresh status.', 'تعذّر تحديث الحالة.')
        );
      }
    } catch {
      setKycError(tx('Erreur réseau.', 'Network error.', 'خطأ في الاتصال بالشبكة.'));
    } finally {
      setSyncingStatus(false);
    }
  };

  const persistProgress = async (
    targetStep: 1 | 2 | 3 | 4,
    extra?: { houseRulesAccepted?: boolean; privacyConsentAccepted?: boolean; kycMode?: 'upload' | 'camera' }
  ) => {
    try {
      const res = await fetch('/api/onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          kind: 'contract.progress',
          token,
          step: targetStep,
          houseRulesAccepted: extra?.houseRulesAccepted,
          privacyConsentAccepted: extra?.privacyConsentAccepted,
          kycMode: extra?.kycMode,
        }),
      });
      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        if (data.contract) {
          applyKycContractUpdate(data.contract as ClientContract);
        }
      }
    } catch {
      // Non-blocking save; user can still progress and next submission persists again
    }
  };

  const scanDocuments = async () => {
    if (!contract || kycScanning) return;
    if (!scanDocChoice) {
      setKycError(
        tx(
          'Veuillez d’abord sélectionner CNIE ou Passeport.',
          'Please select CNIE or Passport first.',
          'يُرجى اختيار البطاقة الوطنية (CNIE) أو جواز السفر أولاً.'
        )
      );
      return;
    }
    const selectedDocType: 'cin' | 'passport' = scanDocChoice;
    if (!idDocDataUrl) {
      setKycError(
        selectedDocType === 'passport'
          ? tx(
              'Veuillez d’abord ajouter la photo de votre Passeport.',
              'Please attach the photo page of your Passport first.',
              'يُرجى إرفاق صورة صفحة البيانات من جواز سفرك أولاً.'
            )
          : tx(
              'Veuillez d’abord ajouter la photo recto de votre CNIE.',
              'Please attach the front photo of your CNIE first.',
              'يُرجى إرفاق الصورة الأمامية للبطاقة الوطنية أولاً.'
            )
      );
      return;
    }
    if (selectedDocType === 'cin' && !idBackDataUrl) {
      setKycError(
        tx(
          'Pour une CNIE, le recto ET le verso sont obligatoires.',
          'For a CNIE, both front and back sides are required.',
          'بالنسبة للبطاقة الوطنية، يلزم إرفاق الوجه الأمامي والخلفي معاً.'
        )
      );
      return;
    }
    setKycScanning(true);
    setScanPhase(0);
    setKycError(null);
    const phase1Timer = window.setTimeout(() => setScanPhase(1), 2200);
    const phase2Timer = window.setTimeout(() => setScanPhase(2), 6200);
    const payloadStr = JSON.stringify({
      kind: 'kyc.scan',
      token,
      docType: selectedDocType,
      documentFront: idDocDataUrl,
      documentBack: selectedDocType === 'passport' ? undefined : idBackDataUrl || undefined,
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      dob: dob.trim(),
    });
    if (payloadStr.length > 3.8 * 1024 * 1024) {
      window.clearTimeout(phase1Timer);
      window.clearTimeout(phase2Timer);
      setKycScanning(false);
      setKycError(
        tx(
          'Les photos réunies dépassent la limite d’envoi. Reprenez-les directement avec l’appareil photo.',
          'Combined photos exceed the upload limit. Please retake directly with your camera.',
          'حجم الصورتين معاً يتجاوز الحد المسموح به. يُرجى إعادة التصوير مباشرة بالكاميرا.'
        )
      );
      return;
    }
    try {
      let res: Response | null = null;
      let lastErr: unknown = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        const controller = new AbortController();
        const timeoutId = window.setTimeout(() => controller.abort(), 52_000);
        try {
          res = await fetch('/api/onboarding', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: payloadStr,
            signal: controller.signal,
          });
          if (res.status === 500 || res.status === 502 || res.status === 503) {
            if (attempt === 0) {
              await new Promise((r) => window.setTimeout(r, 850));
              continue;
            }
          }
          break;
        } catch (err) {
          lastErr = err;
          if (attempt === 0) {
            await new Promise((r) => window.setTimeout(r, 850));
            continue;
          }
        } finally {
          window.clearTimeout(timeoutId);
        }
      }
      if (!res) {
        throw lastErr || new Error('network_failed');
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 413) {
          setKycError(
            tx(
              'Les photos sont trop volumineuses. Reprenez-les directement avec l’appareil photo ou retirez le verso.',
              'Photos are too large. Retake directly with your camera or remove the back side.',
              'الصور كبيرة الحجم جداً. يُرجى إعادة التقاطها مباشرة بالكاميرا.'
            )
          );
          return;
        }
        if (res.status === 504 || res.status === 502 || res.status === 503) {
          setKycError(
            data.message ||
              tx(
                'L’analyse a pris trop de temps. Vérifiez votre connexion et réessayez dans un instant.',
                'Analysis timed out. Please check your connection and try again shortly.',
                'استغرق التحليل وقتاً طويلاً. تحقّق من اتصالك وأعد المحاولة بعد لحظات.'
              )
          );
          return;
        }
        setKycError(
          data.message ||
            tx(
              'Impossible de lire le document. Vérifiez que la photo est nette et bien éclairée.',
              'Could not read document. Make sure the photo is sharp and well-lit.',
              'تعذّرت قراءة الوثيقة. تأكّد من وضوح الصورة وجودة الإضاءة.'
            )
        );
        return;
      }
      if (data.contract) {
        applyKycContractUpdate(data.contract as ClientContract);
        setKycRetryOpen(false);
      }
    } catch {
      setKycError(
        tx(
          'La connexion a été coupée pendant l’envoi. Vérifiez votre réseau et réessayez.',
          'Connection dropped while uploading. Check your network and retry.',
          'انقطع الاتصال أثناء الرفع. تحقّق من شبكتك وأعد المحاولة.'
        )
      );
    } finally {
      window.clearTimeout(phase1Timer);
      window.clearTimeout(phase2Timer);
      setKycScanning(false);
    }
  };

  const handleSaveIdentity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contract || savingIdentity) return;
    setIdentityError(null);

    if (firstName.trim().length < 2 || lastName.trim().length < 2) {
      setIdentityError(
        tx(
          'Veuillez saisir votre prénom ET votre nom exactement comme sur votre CNIE ou Passeport.',
          'Please enter both your first and last name exactly as shown on your ID or Passport.',
          'يُرجى إدخال اسمك الشخصي والعائلي كما يظهران تماماً في البطاقة الوطنية أو جواز السفر.'
        )
      );
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) {
      setIdentityError(
        tx(
          'Veuillez saisir votre date de naissance complète.',
          'Please enter your complete date of birth.',
          'يُرجى إدخال تاريخ ميلادك الكامل.'
        )
      );
      return;
    }
    if (!privacyConsent) {
      setIdentityError(
        tx(
          'Veuillez confirmer la protection de vos données d’identité avant de continuer.',
          'Please acknowledge the identity data protection notice before continuing.',
          'يُرجى الموافقة على إشعار حماية معطيات الهوية قبل المتابعة.'
        )
      );
      return;
    }
    setSavingIdentity(true);
    try {
      const res = await fetch('/api/onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          kind: 'contract.identity',
          token,
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          dob: dob.trim(),
          phone: phone.trim(),
          email: email.trim(),
          houseRulesAccepted: rulesAccepted,
          privacyConsentAccepted: privacyConsent,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setIdentityError(
          data.message ||
            tx('Impossible d’enregistrer vos informations.', 'Could not save your details.', 'تعذّر حفظ بياناتك.')
        );
        return;
      }
      const nextContract = (data.contract as ClientContract) || contract;
      if (data.contract) {
        applyKycContractUpdate(nextContract);
      }
      setKycError(null);
      setStep(3);
    } catch {
      setIdentityError(tx('Erreur réseau. Veuillez réessayer.', 'Network error. Please retry.', 'خطأ في الاتصال بالشبكة. يُرجى المحاولة مجدداً.'));
    } finally {
      setSavingIdentity(false);
    }
  };

  const handleFileUpload = async (
    slot: 'front' | 'back',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    setUploadError(null);
    setKycError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const optimized = await readAndOptimizeIdFile(file, {
        isSelfie: false,
      });
      if (slot === 'front') {
        setIdDocName(file.name);
        setIdDocDataUrl(optimized);
      } else {
        setIdBackName(file.name);
        setIdBackDataUrl(optimized);
      }
      // Refresh HTTP/2 socket & warm Lambda container after returning from the phone camera app
      void fetch('/api/onboarding?ping=1', { method: 'GET', credentials: 'same-origin' }).catch(() => {});
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      setUploadError(
        code === 'heic_unsupported'
          ? tx(
              'Format iPhone HEIC non pris en charge. Utilisez le bouton « Prendre photo » ou enregistrez en JPG.',
              'iPhone HEIC format is not supported. Use the Camera button or convert to JPG.',
              'صيغة HEIC الخاصة بـ iPhone غير مدعومة. استخدم زر الكاميرا أو احفظ الصورة بصيغة JPG.'
            )
          : code === 'unsupported_type'
            ? tx(
                'Format non accepté. Choisissez une photo JPG, PNG, WEBP ou un PDF.',
                'Unsupported format. Please select JPG, PNG, WEBP, or PDF.',
                'صيغة الملف غير مقبولة. يُرجى اختيار صورة JPG أو PNG أو WEBP أو ملف PDF.'
              )
            : code === 'pdf_too_large'
              ? tx(
                  'Ce PDF dépasse 3 Mo. Essayez une photo directe ou un PDF plus léger.',
                  'PDF exceeds 3 MB. Try a direct photo or smaller PDF.',
                  'يتجاوز حجم ملف PDF حد 3 ميغابايت. جرّب صورة مباشرة أو ملفاً أصغر.'
                )
              : tx(
                  'Impossible de lire ce fichier (max 20 Mo).',
                  'Could not read this file (max 20 MB).',
                  'تعذّرت قراءة هذا الملف (الحد الأقصى 20 ميغابايت).'
                )
      );
      e.target.value = '';
    }
  };

  const submitCoGuestScan = async (
    guestIndex: number,
    docType: 'cin' | 'passport',
    documentFront: string,
    documentBack?: string
  ) => {
    if (!contract || !documentFront) return;
    if (docType === 'cin' && !documentBack) {
      setCoScanErr((prev) => ({
        ...prev,
        [guestIndex]: tx(
          'Pour une CNIE, le recto ET le verso sont obligatoires.',
          'For a CNIE, both front and back sides are required.',
          'بالنسبة للبطاقة الوطنية، يلزم إرفاق الوجه الأمامي والخلفي معاً.'
        ),
      }));
      return;
    }

    setCoScanErr((prev) => ({ ...prev, [guestIndex]: '' }));
    setCoScanMsg((prev) => ({ ...prev, [guestIndex]: '' }));
    setCoScanBusy((prev) => ({ ...prev, [guestIndex]: true }));
    try {
      const res = await fetch('/api/onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          kind: 'kyc.co_guest_scan',
          token,
          guestIndex,
          docType,
          documentFront,
          documentBack: docType === 'passport' ? undefined : documentBack || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCoScanErr((prev) => ({
          ...prev,
          [guestIndex]:
            (typeof data.message === 'string' && data.message) ||
            tx(
              'Impossible d’envoyer la pièce. Merci de réessayer.',
              'Could not upload document. Please retry.',
              'تعذّر رفع الوثيقة. يُرجى المحاولة مجدداً.'
            ),
        }));
        return;
      }

      const ext = (data.extracted || {}) as {
        fullName?: string;
        nationality?: string;
        dob?: string;
        idType?: 'cin' | 'passport';
        idNumberMasked?: string;
        archivedAt?: string;
      };
      const found = Number(data.ocrFieldsFound ?? 0);
      setCoGuests((prev) =>
        prev.map((item, i) =>
          i === guestIndex
            ? {
                ...item,
                fullName: ext.fullName || (item.isMinor ? '' : item.fullName),
                nationality: ext.nationality || (item.isMinor ? '' : item.nationality),
                dob: ext.dob || (item.isMinor ? '' : item.dob),
                idType: ext.idNumberMasked || ext.fullName ? (ext.idType === 'passport' ? 'passport' : 'cin') : docType,
                idNumber: ext.idNumberMasked || (item.isMinor ? '' : item.idNumber),
                isMinor: undefined,
                guardianConfirmed: undefined,
                archivedAt: ext.archivedAt || new Date().toISOString(),
              }
            : item
        )
      );
      setCoFrontDraft((prev) => {
        const next = { ...prev };
        delete next[guestIndex];
        return next;
      });
      setCoBackDraft((prev) => {
        const next = { ...prev };
        delete next[guestIndex];
        return next;
      });
      if (data.contract) {
        setContract(data.contract as ClientContract);
      }
      setCoScanMsg((prev) => ({
        ...prev,
        [guestIndex]:
          found > 0
            ? tx(
                'Pièce enregistrée dans ID Analyzer.',
                'ID saved to ID Analyzer.',
                'تم حفظ الوثيقة بنجاح في ID Analyzer.'
              )
            : tx(
                'Pièce archivée dans ID Analyzer — l’hôte vérifiera les détails.',
                'ID archived in ID Analyzer — the host will verify the details.',
                'تمت أرشفة الوثيقة في ID Analyzer — سيتحقق المضيف من التفاصيل.'
              ),
      }));
    } catch {
      setCoScanErr((prev) => ({
        ...prev,
        [guestIndex]: tx(
          'Erreur réseau — merci de réessayer.',
          'Network error — please try again.',
          'خطأ في الشبكة — يُرجى المحاولة مجدداً.'
        ),
      }));
    } finally {
      setCoScanBusy((prev) => ({ ...prev, [guestIndex]: false }));
    }
  };

  const submitCoGuestMinor = async (guestIndex: number) => {
    if (!contract) return;
    const draft = coMinorDraft[guestIndex] || { fullName: '', dob: '', guardianConfirmed: false };
    const cleanName = draft.fullName.trim();
    const cleanDob = draft.dob.trim();
    setCoScanErr((prev) => ({ ...prev, [guestIndex]: '' }));
    setCoScanMsg((prev) => ({ ...prev, [guestIndex]: '' }));

    if (cleanName.length < 2) {
      setCoScanErr((prev) => ({
        ...prev,
        [guestIndex]: tx(
          'Merci d’indiquer le nom complet de l’enfant.',
          'Please enter the child’s full name.',
          'يُرجى إدخال الاسم الكامل للطفل.'
        ),
      }));
      return;
    }
    if (!cleanDob) {
      setCoScanErr((prev) => ({
        ...prev,
        [guestIndex]: tx(
          'Merci d’indiquer la date de naissance de l’enfant.',
          'Please enter the child’s date of birth.',
          'يُرجى إدخال تاريخ ميلاد الطفل.'
        ),
      }));
      return;
    }
    if (!draft.guardianConfirmed) {
      setCoScanErr((prev) => ({
        ...prev,
        [guestIndex]: tx(
          'Confirmez que l’enfant est accompagné d’un parent ou tuteur légal.',
          'Please confirm a parent or legal guardian is present.',
          'يُرجى تأكيد أن الطفل برفقة أحد الوالدين أو الولي الشرعي.'
        ),
      }));
      return;
    }

    setCoScanBusy((prev) => ({ ...prev, [guestIndex]: true }));
    try {
      const res = await fetch('/api/onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'kyc.co_guest_minor',
          token,
          guestIndex,
          fullName: cleanName,
          dob: cleanDob,
          guardianConfirmed: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCoScanErr((prev) => ({
          ...prev,
          [guestIndex]:
            data.message ||
            tx('Impossible d’enregistrer l’enfant.', 'Could not save minor guest.', 'تعذّر تسجيل بيانات القاصر.'),
        }));
        return;
      }
      const savedGuest = (data.guest || {}) as Partial<CoGuestInfo>;
      setCoGuests((prev) =>
        prev.map((item, i) =>
          i === guestIndex
            ? {
                fullName: savedGuest.fullName || cleanName,
                nationality: savedGuest.nationality || '',
                dob: savedGuest.dob || cleanDob,
                idType: 'minor',
                idNumber: '',
                isMinor: true,
                guardianConfirmed: true,
                archivedAt: savedGuest.archivedAt || new Date().toISOString(),
              }
            : item
        )
      );
      if (data.contract) setContract(data.contract as ClientContract);
      setCoDocType((prev) => ({ ...prev, [guestIndex]: '' }));
      setCoScanMsg((prev) => ({
        ...prev,
        [guestIndex]: tx(
          'Enfant mineur déclaré — aucun scan requis.',
          'Minor child declared — no ID scan required.',
          'تم التصريح بالطفل القاصر — لا يلزم مسح وثيقة هوية.'
        ),
      }));
    } catch {
      setCoScanErr((prev) => ({
        ...prev,
        [guestIndex]: tx(
          'Erreur réseau — merci de réessayer.',
          'Network error — please try again.',
          'خطأ في الشبكة — يُرجى المحاولة مجدداً.'
        ),
      }));
    } finally {
      setCoScanBusy((prev) => ({ ...prev, [guestIndex]: false }));
    }
  };

  const handleCoGuestFilePick = async (
    guestIndex: number,
    slot: 'front' | 'back',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !contract) return;
    setCoScanErr((prev) => ({ ...prev, [guestIndex]: '' }));
    setCoScanMsg((prev) => ({ ...prev, [guestIndex]: '' }));
    const activeDocType = coDocType[guestIndex];
    if (activeDocType !== 'cin' && activeDocType !== 'passport') {
      setCoScanErr((prev) => ({
        ...prev,
        [guestIndex]: tx(
          'Sélectionnez d’abord CNIE ou Passeport.',
          'Please select CNIE or Passport first.',
          'يُرجى اختيار البطاقة الوطنية أو جواز السفر أولاً.'
        ),
      }));
      return;
    }
    try {
      const optimized = await readAndOptimizeIdFile(file, { isSelfie: false });
      if (activeDocType === 'passport' && slot === 'front') {
        await submitCoGuestScan(guestIndex, 'passport', optimized);
        return;
      }
      if (slot === 'front') {
        setCoFrontDraft((prev) => ({ ...prev, [guestIndex]: { url: optimized, name: file.name } }));
      } else {
        setCoBackDraft((prev) => ({ ...prev, [guestIndex]: { url: optimized, name: file.name } }));
      }
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      setCoScanErr((prev) => ({
        ...prev,
        [guestIndex]:
          code === 'heic_unsupported'
            ? tx(
                'Format HEIC non pris en charge — utilisez « Scanner » ou un JPG.',
                'HEIC not supported — use Camera or JPG.',
                'صيغة HEIC غير مدعومة — استخدم الكاميرا أو صورة JPG.'
              )
            : code === 'unsupported_type'
              ? tx(
                  'Format non accepté (JPG, PNG, WEBP ou PDF).',
                  'Unsupported format (JPG, PNG, WEBP, or PDF).',
                  'صيغة غير مقبولة (JPG أو PNG أو WEBP أو PDF).'
                )
              : code === 'pdf_too_large'
                ? tx('PDF trop volumineux (max 3 Mo).', 'PDF exceeds 3 MB.', 'ملف PDF كبير جداً (الحد الأقصى 3 ميغابايت).')
                : tx(
                    'Erreur de lecture du fichier — réessayez.',
                    'Could not read file — retry.',
                    'خطأ في قراءة الملف — أعد المحاولة.'
                  ),
      }));
    }
  };

  const saveSignatureDraft = async (dataUrl: string): Promise<{ ok: boolean; error?: string }> => {
    try {
      if (dataUrl) window.localStorage.setItem(sigStorageKey, dataUrl);
      else window.localStorage.removeItem(sigStorageKey);
    } catch {
      // ignore storage quota errors
    }
    const payloadStr = JSON.stringify({
      kind: 'contract.progress',
      token,
      step: 4,
      signatureDraftUrl: dataUrl,
    });
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch('/api/onboarding', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: payloadStr,
        });
        if ((res.status === 500 || res.status === 502 || res.status === 503) && attempt === 0) {
          await new Promise((r) => window.setTimeout(r, 600));
          continue;
        }
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (res.status === 429) {
            return {
              ok: false,
              error: tx(
                'Trop de tentatives — patientez quelques secondes',
                'Too many requests — wait a few seconds',
                'محاولات كثيرة — يُرجى الانتظار بضع ثوانٍ'
              ),
            };
          }
          return {
            ok: false,
            error:
              (typeof data.message === 'string' && data.message) ||
              tx('Erreur de sauvegarde — réessayez', 'Save failed — retry', 'تعذّر الحفظ — أعد المحاولة'),
          };
        }
        if (data.contract) {
          setContract(data.contract as ClientContract);
        }
        return { ok: true };
      } catch {
        if (attempt === 0) {
          await new Promise((r) => window.setTimeout(r, 600));
          continue;
        }
        return {
          ok: false,
          error: tx(
            'Connexion interrompue — gardée sur cet appareil',
            'Connection lost — kept on this device',
            'انقطع الاتصال — تم الاحتفاظ بالتوقيع على هذا الجهاز'
          ),
        };
      }
    }
    return {
      ok: false,
      error: tx('Erreur de sauvegarde — réessayez', 'Save failed — retry', 'تعذّر الحفظ — أعد المحاولة'),
    };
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
        setSubmitError(
          data.message ||
            tx('Action impossible.', 'Could not record refusal.', 'تعذّر تسجيل الرفض.')
        );
        return;
      }
      setContract(data.contract as ClientContract);
      setStep(5);
    } catch {
      setSubmitError(
        tx('Erreur réseau. Veuillez réessayer.', 'Network error. Please retry.', 'خطأ في الاتصال بالشبكة. يُرجى المحاولة مجدداً.')
      );
    } finally {
      setDeclining(false);
    }
  };

  const handleSign = async () => {
    if (!sigDataUrl || !hasStroke || !finalConfirm || submitting || !contract) return;
    const kycCleared = contract.kycStatus === 'approved';
    if (contract.kycConfigured && !kycCleared) {
      setSubmitError(
        contract.kycStatus === 'review'
          ? tx(
              'Nous vérifions vos documents. Vous recevrez un message dès leur acceptation pour pouvoir signer.',
              'We are reviewing your documents. You will receive a message once accepted so you can sign.',
              'نقوم حالياً بمراجعة وثائقك. ستصلك رسالة فور قبولها حتى تتمكن من التوقيع.'
            )
          : tx(
              'Veuillez scanner votre pièce d’identité (CNIE ou Passeport) avant de signer.',
              'Please scan your ID or Passport before signing.',
              'يُرجى مسح وثيقة هويتك (البطاقة الوطنية أو جواز السفر) قبل التوقيع.'
            )
      );
      setStep(3);
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await fetch('/api/onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          kind: 'contract.sign',
          token,
          fullName,
          phone: phone.trim(),
          email: email.trim(),
          guestIdType: idType,
          guestIdNumber: idNumber.trim(),
          guestIdDocDataUrl: kycCleared ? '' : idDocDataUrl,
          guestIdDocName: kycCleared ? '' : idDocName,
          houseRulesAccepted: rulesAccepted,
          privacyConsentAccepted: privacyConsent,
          signatureDataUrl: sigDataUrl,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.contract) {
        setSubmitError(
          data.message ||
            tx('Signature impossible.', 'Unable to sign contract.', 'تعذّر توقيع العقد.')
        );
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
      try {
        window.sessionStorage.removeItem(draftKey);
        window.localStorage.removeItem(sigStorageKey);
      } catch {
        // ignore
      }
      setStep(5);
    } catch {
      setSubmitError(
        tx('Erreur réseau. Veuillez réessayer.', 'Network error. Please retry.', 'خطأ في الاتصال بالشبكة. يُرجى المحاولة مجدداً.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="onboarding-page" dir={ar ? 'rtl' : 'ltr'}>
        <div className="onboarding-card">
          <BrandLoader
            mode="panel"
            caption={tx('Portail sécurisé', 'Secure Portal', 'بوابة آمنة')}
            label={tx('Préparation de votre contrat...', 'Preparing your contract...', 'جارٍ تجهيز عقدك...')}
            secureNote={tx('Connexion chiffrée · Loi 09-08', 'Encrypted · Law 09-08', 'اتصال مشفّر · القانون \u206609-08\u2069')}
          />
        </div>
      </div>
    );
  }

  if (loadError || !contract) {
    return (
      <div className="onboarding-page" dir={ar ? 'rtl' : 'ltr'}>
        <div className="onboarding-card" style={{ padding: 36, textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
          <AlertTriangle size={36} color="#e00b41" />
          <h2 style={{ margin: 0 }}>{tx('Lien de contrat indisponible', 'Contract link unavailable', 'رابط العقد غير متاح')}</h2>
          <p style={{ color: 'var(--text-secondary)', margin: 0, maxWidth: 420 }}>{loadError}</p>
          <button type="button" className="btn btn-primary" onClick={onExit}>
            {tx('Retour à MarrakechHost', 'Back to MarrakechHost', 'العودة إلى مراكش هوست')}
          </button>
        </div>
      </div>
    );
  }

  const rules = contract.houseRules ?? [];
  const hasRules = rules.length > 0 || Boolean(contract.customHouseRules?.trim());
  const canProceedStep1 = !hasRules || rulesAccepted;
  const kycApproved = contract.kycStatus === 'approved';
  const kycReview = contract.kycStatus === 'review';
  const kycDeclined = contract.kycStatus === 'declined';
  const canProceedFromKyc = contract.kycConfigured
    ? kycApproved
    : idNumber.trim().length >= 3 && Boolean(idDocDataUrl || contract.hasGuestIdDoc);

  const coverImage = property?.imageUrl || fallbackPhoto;
  const stepsMeta = [
    { num: 1, label: tx('Contrat & Règlement', 'Contract & Rules', 'العقد والنظام الداخلي'), shortLabel: tx('Règles', 'Rules', 'القواعد') },
    { num: 2, label: tx('Vos informations', 'Your exact details', 'بياناتك الشخصية'), shortLabel: tx('Infos', 'Details', 'البيانات') },
    { num: 3, label: tx('Scan pièce d’identité', 'ID Scan', 'مسح وثيقة الهوية'), shortLabel: tx('Scan ID', 'Scan ID', 'الهوية') },
    { num: 4, label: tx('Signature', 'e-Signature', 'التوقيع الإلكتروني'), shortLabel: tx('Signer', 'Sign', 'توقيع') },
  ];

  const renderLangToggle = () => (
    <div className="lang-toggle-3" role="group" aria-label={tx('Langue', 'Language', 'اللغة')}>
      <button type="button" className={lang === 'fr' ? 'active' : ''} onClick={() => setLang('fr')}>
        FR
      </button>
      <button type="button" className={lang === 'en' ? 'active' : ''} onClick={() => setLang('en')}>
        EN
      </button>
      <button type="button" className={lang === 'ar' ? 'active' : ''} onClick={() => setLang('ar')}>
        ع
      </button>
    </div>
  );

  // COMPLETED / SIGNED / DECLINED / CANCELLED — Clean printable A4 view
  if (step === 5) {
    return (
      <div className="onboarding-page" dir={ar ? 'rtl' : 'ltr'} lang={lang}>
        {isPreview && (
          <div className="onboarding-preview-bar no-print">
            <span>{tx('Aperçu administrateur', 'Admin preview', 'معاينة الإدارة')}</span>
            <button type="button" className="btn btn-secondary btn-sm" onClick={onExit}>
              <ArrowLeft size={13} className="rtl-flip" />
              <span>{tx('Fermer', 'Close', 'إغلاق')}</span>
            </button>
          </div>
        )}
        <div className="onboarding-card printable-document" style={{ maxWidth: 880 }}>
          <div className="onboarding-header no-print">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
              <MenzilLogo size="sm" />
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                {renderLangToggle()}
                <span className="badge badge-success">
                  <Lock size={11} />
                  <span>{tx('Sécurisé', 'Secure', 'آمن')}</span>
                </span>
              </div>
            </div>
            <h1 style={{ fontSize: 24, margin: '14px 0 4px', letterSpacing: ar ? 0 : '-0.025em' }}>
              {contract.status === 'signed'
                ? tx('Contrat signé & validé !', 'Contract signed & verified!', 'تم توقيع العقد وتأكيده بنجاح!')
                : contract.status === 'declined'
                  ? tx('Règlement intérieur refusé', 'House rules declined', 'تم رفض النظام الداخلي')
                  : tx('Contrat clôturé', 'Contract closed', 'تم إغلاق العقد')}
            </h1>
            <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-secondary)' }}>
              {contract.status === 'signed'
                ? tx(
                    'Merci ! Votre règlement accepté, votre identité vérifiée et votre signature sont enregistrés.',
                    'Thank you! Your accepted rules, verified identity, and signature have been securely saved.',
                    'شكرًا لك! تم حفظ موافقتك على النظام الداخلي وهويتك المتحقق منها وتوقيعك بأمان.'
                  )
                : contract.status === 'declined'
                  ? tx(
                      'Sans acceptation du règlement intérieur, MarrakechHost ne peut malheureusement pas vous héberger.',
                      'Without accepting the house rules, MarrakechHost cannot host this stay.',
                      'دون الموافقة على النظام الداخلي، لا يمكن لمراكش هوست استقبال هذه الإقامة.'
                    )
                  : tx(
                      'Ce contrat a été annulé par MarrakechHost.',
                      'This contract has been cancelled by MarrakechHost.',
                      'تم إلغاء هذا العقد من قِبل مراكش هوست.'
                    )}
            </p>
          </div>

          <div style={{ padding: '20px 24px 26px', display: 'flex', flexDirection: 'column', gap: 14 }}>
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
                    background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.09) 0%, rgba(16, 185, 129, 0.025) 100%)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, fontSize: 14.5, color: '#047857' }}>
                    <MapPin size={17} />
                    <span>
                      {tx(
                        'Merci ! Voici l’adresse exacte & le lien Google Maps',
                        'Thank you! Here is the exact address & Google Maps link',
                        'شكرًا لك! إليك العنوان الدقيق ورابط خرائط جوجل'
                      )}
                    </span>
                  </div>
                  {property?.address && (
                    <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text-primary)' }}>
                      {property.address}
                    </div>
                  )}
                  {safeMaps && (
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <a href={safeMaps} target="_blank" rel="noreferrer noopener" className="btn btn-primary btn-sm" style={{ textDecoration: 'none' }}>
                        <ExternalLink size={13} />
                        <span>{tx('Ouvrir dans Google Maps', 'Open in Google Maps', 'فتح في خرائط جوجل')}</span>
                      </a>
                    </div>
                  )}
                </div>
              );
            })()}

            {(contract.status === 'signed' || contract.status === 'declined') && (
              <LegalContractDocument
                contract={contract}
                platform={{
                  company: platform?.name || 'MarrakechHost',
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
            )}

            <div className="no-print" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
              {contract.documentDataUrl && (
                <a
                  href={contract.documentDataUrl}
                  download={contract.documentName || 'marrakechhost-contract'}
                  className="btn btn-secondary"
                  style={{ textDecoration: 'none' }}
                >
                  <Download size={14} />
                  <span>{tx('Télécharger PDF joint', 'Download Attachment', 'تحميل المرفق PDF')}</span>
                </a>
              )}
              {(contract.status === 'signed' || contract.status === 'declined') && (
                <PdfExportButton
                  targetSelector=".printable-document .legal-doc"
                  filename={`Contrat-${contract.id.slice(0, 8).toUpperCase()}`}
                  title={contract.title}
                  label={tx('Imprimer / Enregistrer PDF', 'Print / Save PDF', 'طباعة / حفظ PDF')}
                  className="btn btn-secondary"
                  iconSize={14}
                />
              )}
              <button type="button" className="btn btn-primary" onClick={onExit}>
                {tx('Retour à MarrakechHost', 'Return to MarrakechHost', 'العودة إلى مراكش هوست')}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // FULL-SCREEN SPLIT LAYOUT (Matches /login & /register!)
  return (
    <main className="contract-page-shell" dir={ar ? 'rtl' : 'ltr'} lang={lang}>
      {/* LEFT PANEL — Full-height rounded property card + live vertical stepper */}
      <aside className="contract-page-left no-print">
        <div className="contract-page-photo-frame">
          <img src={coverImage} alt={property?.name || 'MarrakechHost Stay'} className="contract-page-photo" />
          <div className="contract-page-scrim" />

          <div className="contract-page-left-top">
            <MenzilLogo variant="white" size="md" />
            <span className="contract-price-pill" style={{ fontSize: 11.5 }}>
              <Lock size={11} style={{ verticalAlign: '-1px', marginInlineEnd: 5 }} />
              {tx('Contrat officiel', 'Official stay', 'عقد رسمي')}
            </span>
          </div>

          <div className="contract-page-left-bottom">
            <div className="contract-prop-meta">
              <div className="contract-prop-loc">
                <MapPin size={12} />
                <span>
                  {property?.neighborhood ? `${property.neighborhood} · ` : ''}
                  {property?.city || (ar ? 'مراكش' : 'Marrakech')}
                </span>
              </div>
              <h2 className="contract-prop-title">
                {contract.propertyName || property?.name || contract.title}
              </h2>
              {(contract.startDate || contract.endDate) && (
                <div className="contract-prop-dates" dir="ltr">
                  <span>{contract.startDate ? formatDate(contract.startDate, lang) : ''}</span>
                  {contract.endDate && (
                    <>
                      <span>→</span>
                      <span>{formatDate(contract.endDate, lang)}</span>
                    </>
                  )}
                </div>
              )}
              <div className="contract-price-pills">
                <span className="contract-price-pill num" dir="ltr">
                  {formatMoney(contract.rentMad, 'MAD', lang)}
                </span>
                {contract.depositMad > 0 && (
                  <span className="contract-price-pill num" dir="ltr">
                    {tx('Caution', 'Deposit', 'الضمان')}: {formatMoney(contract.depositMad, 'MAD', lang)}
                  </span>
                )}
              </div>
            </div>

            <nav className="contract-v-stepper" aria-label={tx('Étapes du contrat', 'Contract steps', 'خطوات العقد')}>
              {stepsMeta.map((s) => {
                const target = s.num as 1 | 2 | 3 | 4;
                const unlocked =
                  target === 1 ||
                  (target === 2 && (!hasRules || rulesAccepted)) ||
                  (target === 3 && (!hasRules || rulesAccepted) && firstName.trim().length >= 2 && lastName.trim().length >= 2 && /^\d{4}-\d{2}-\d{2}$/.test(dob)) ||
                  (target === 4 && canProceedFromKyc);
                return (
                  <button
                    key={s.num}
                    type="button"
                    className={`contract-v-step ${step === s.num ? 'active' : step > s.num ? 'done' : ''}`}
                    style={{ background: 'none', border: 'none', padding: '2px 0', cursor: unlocked ? 'pointer' : 'default', textAlign: ar ? 'right' : 'left' }}
                    disabled={!unlocked}
                    onClick={() => {
                      if (!unlocked) return;
                      void persistProgress(target);
                      setStep(target);
                    }}
                  >
                    <span className="contract-v-step-num">{step > s.num ? '✓' : s.num}</span>
                    <span>{s.label}</span>
                  </button>
                );
              })}
            </nav>

            <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 11.5, color: 'rgba(255,255,255,0.78)' }}>
              <ShieldCheck size={14} />
              <span>
                {tx(
                  'Données protégées (Loi 09-08) · Aucune image brute stockée sur MarrakechHost',
                  'Protected data (Law 09-08) · Zero raw ID photos stored on MarrakechHost',
                  'بيانات محمية (القانون \u206609-08\u2069) · لا تُخزّن أي صور خام للهوية على مراكش هوست'
                )}
              </span>
            </div>
          </div>
        </div>
      </aside>

      {/* RIGHT PANEL — Clean spacious focused step */}
      <section className="contract-page-right">
        <header className="contract-page-topbar no-print">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {isPreview && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={onExit}>
                <ArrowLeft size={13} className="rtl-flip" />
                <span>{tx('Fermer aperçu', 'Exit preview', 'إغلاق المعاينة')}</span>
              </button>
            )}
            <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-muted)' }}>
              {tx(`Étape ${step} sur 4`, `Step ${step} of 4`, `الخطوة ${step} من 4`)}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {renderLangToggle()}
            <span className="badge badge-success">
              <Lock size={11} />
              <span>{tx('Sécurisé', 'Secure', 'آمن')}</span>
            </span>
          </div>
        </header>

        <div className="contract-page-body">
          {/* Compact Mobile Stepper */}
          <div className="contract-mobile-stepper no-print" role="navigation" aria-label={tx('Étapes du contrat', 'Contract steps', 'خطوات العقد')}>
            {stepsMeta.map((s) => {
              const target = s.num as 1 | 2 | 3 | 4;
              const unlocked =
                target === 1 ||
                (target === 2 && (!hasRules || rulesAccepted)) ||
                (target === 3 && (!hasRules || rulesAccepted) && firstName.trim().length >= 2 && lastName.trim().length >= 2 && /^\d{4}-\d{2}-\d{2}$/.test(dob)) ||
                (target === 4 && canProceedFromKyc);
              return (
                <button
                  key={s.num}
                  type="button"
                  disabled={!unlocked}
                  className={`step-pill ${step === s.num ? 'active' : step > s.num ? 'done' : ''}`}
                  style={{ border: 'none', cursor: unlocked ? 'pointer' : 'default' }}
                  onClick={() => {
                    if (!unlocked) return;
                    void persistProgress(target);
                    setStep(target);
                  }}
                >
                  <span className="step-pill-num">{step > s.num ? '✓' : s.num}</span>
                  <span>{s.shortLabel}</span>
                </button>
              );
            })}
          </div>

          {/* STEP 1 — READ CONTRACT & ACCEPT HOUSE RULES */}
          {step === 1 && (
            <>
              <div>
                <h1 className="contract-step-title">{contract.title}</h1>
                <p className="contract-step-subtitle">
                  {tx(
                    'Lisez le règlement intérieur et confirmez votre accord pour passer à l’identification.',
                    'Review the house rules and confirm your acceptance to proceed.',
                    'اقرأ النظام الداخلي وأكّد موافقتك للانتقال إلى خطوة التحقق من الهوية.'
                  )}
                </p>
                <div style={{ marginTop: 8, display: 'inline-flex', alignItems: 'center', gap: 6, padding: '4px 11px', borderRadius: 999, background: 'rgba(255, 56, 92, 0.08)', color: '#d70466', fontSize: 12, fontWeight: 700 }}>
                  <Users size={13} />
                  <span>
                    {tx(
                      `Voyageurs autorisés : ${Math.max(1, contract.guestsCount ?? 1)} personne(s) maximum`,
                      `Allowed guests: ${Math.max(1, contract.guestsCount ?? 1)} guest(s) maximum`,
                      `الحد الأقصى للنزلاء المصرّح بهم: ${Math.max(1, contract.guestsCount ?? 1)}`
                    )}
                  </span>
                </div>
              </div>

              {contract.documentDataUrl && (
                <a
                  href={contract.documentDataUrl}
                  download={contract.documentName || 'marrakechhost-contract'}
                  className="btn btn-secondary btn-sm"
                  style={{ alignSelf: 'flex-start', textDecoration: 'none' }}
                >
                  <Download size={14} />
                  <span>{contract.documentName || tx('Télécharger le contrat PDF', 'Download contract PDF', 'تحميل نسخة العقد PDF')}</span>
                </a>
              )}

              {contract.termsText && (
                <div
                  style={{
                    whiteSpace: 'pre-wrap',
                    padding: '13px 15px',
                    borderRadius: 14,
                    background: 'var(--bg-subtle)',
                    border: '1px solid var(--border-subtle)',
                    fontSize: 12.8,
                    lineHeight: 1.55,
                    maxHeight: 165,
                    overflowY: 'auto',
                  }}
                  dir="auto"
                >
                  {contract.termsText}
                </div>
              )}

              {hasRules && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                    <h2 style={{ margin: 0, fontSize: 15.5, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 7 }}>
                      <ShieldCheck size={17} color="#FF385C" />
                      <span>{tx('Règlement intérieur obligatoire', 'Mandatory House Rules', 'النظام الداخلي الإلزامي')}</span>
                    </h2>
                    <span className="badge badge-warning">
                      {rules.length + (contract.customHouseRules?.trim() ? 1 : 0)} {tx('à valider', 'required', 'يجب الموافقة عليها')}
                    </span>
                  </div>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                      gap: 8,
                    }}
                  >
                    {rules.map((rule) => {
                      const loc = getLocalizedHouseRule(rule, lang);
                      return (
                        <div key={rule.id} className={`pro-rule-card-view ${rule.critical ? 'critical' : ''}`}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <strong style={{ fontSize: 12.8 }}>{loc.title}</strong>
                            {rule.critical && (
                              <span className="pro-rule-chip-critical">{tx('Important', 'Required', 'مهم')}</span>
                            )}
                          </div>
                          <span style={{ fontSize: 11.8, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                            {loc.text}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  {contract.customHouseRules?.trim() && (
                    <div className="pro-rule-card-view critical">
                      <strong style={{ fontSize: 12.8 }}>
                        {tx('Consignes particulières de ce séjour', 'Specific rules for this stay', 'تعليمات خاصة بهذه الإقامة')}
                      </strong>
                      <span style={{ fontSize: 12.2, whiteSpace: 'pre-wrap', lineHeight: 1.45 }} dir="auto">
                        {contract.customHouseRules}
                      </span>
                    </div>
                  )}

                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 10,
                      padding: '13px 14px',
                      borderRadius: 14,
                      border: `1.5px solid ${rulesAccepted ? '#16a34a' : 'rgba(255,56,92,0.4)'}`,
                      background: rulesAccepted ? 'rgba(22,163,74,0.08)' : 'rgba(255,56,92,0.045)',
                      fontSize: 12.8,
                      lineHeight: 1.5,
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
                      {tx(
                        'J’ai lu et j’accepte l’intégralité du règlement intérieur ci-dessus. Sans acceptation, MarrakechHost ne pourra pas m’héberger.',
                        'I have read and agree to ALL house rules above. Without my acceptance, MarrakechHost cannot host this stay.',
                        'قرأت وأوافق على كافة بنود النظام الداخلي أعلاه. دون هذه الموافقة لا يمكن لمراكش هوست تأكيد الإقامة.'
                      )}
                    </span>
                  </label>
                </div>
              )}

              {hasRules && !rulesAccepted && (
                <div>
                  {!showDeclineBox ? (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ color: '#dc2626', paddingInlineStart: 0 }}
                      onClick={() => setShowDeclineBox(true)}
                    >
                      <Ban size={13} />
                      <span>{tx('Je n’accepte pas ce règlement intérieur', 'I do not accept these house rules', 'لا أوافق على هذا النظام الداخلي')}</span>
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
                      <div style={{ fontSize: 12.8, fontWeight: 700, color: '#991b1b', display: 'flex', alignItems: 'center', gap: 7 }}>
                        <AlertTriangle size={15} />
                        <span>
                          {tx(
                            'Sans acceptation du règlement, MarrakechHost ne peut pas vous héberger.',
                            'Without accepting the house rules, MarrakechHost cannot host this stay.',
                            'دون الموافقة على النظام الداخلي لا يمكن لمراكش هوست استقبالك.'
                          )}
                        </span>
                      </div>
                      <textarea
                        className="input"
                        rows={2}
                        placeholder={tx('Motif optionnel...', 'Optional reason...', 'السبب (اختياري)...')}
                        value={declineReason}
                        onChange={(e) => setDeclineReason(e.target.value)}
                      />
                      {submitError && <div className="auth-error-banner">{submitError}</div>}
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button type="button" className="btn btn-danger-soft btn-sm" disabled={declining} onClick={() => void handleDecline()}>
                          {declining ? '...' : tx('Confirmer le refus', 'Confirm Refusal', 'تأكيد الرفض')}
                        </button>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowDeclineBox(false)}>
                          {tx('Annuler', 'Cancel', 'إلغاء')}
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
                onClick={() => {
                  void persistProgress(2, { houseRulesAccepted: rulesAccepted || !hasRules });
                  setStep(2);
                }}
              >
                {tx('J’accepte — Continuer →', 'I Accept — Continue →', 'أوافق — متابعة ←')}
              </button>
            </>
          )}

          {/* STEP 2 — EXACT IDENTITY FORM (First Name, Last Name, Date of Birth) */}
          {step === 2 && (
            <form onSubmit={(e) => void handleSaveIdentity(e)} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div>
                <h1 className="contract-step-title">
                  {tx('Vos informations exactes', 'Your exact details', 'بياناتك الشخصية الدقيقة')}
                </h1>
                <p className="contract-step-subtitle">
                  {tx(
                    'Saisissez votre identité officielle telle qu’inscrite sur votre pièce avant la vérification KYC.',
                    'Enter your legal details exactly as printed on your ID before verification.',
                    'أدخل هويتك الرسمية تمامًا كما هي مكتوبة في بطاقتك أو جواز سفرك قبل التحقق.'
                  )}
                </p>
              </div>

              <div className="contract-kyc-notice">
                <UserCheck size={19} style={{ flexShrink: 0, marginTop: 1, color: '#b45309' }} />
                <div>
                  <strong style={{ display: 'block', marginBottom: 2 }}>
                    {tx(
                      'Écrivez exactement comme sur votre CNIE ou Passeport',
                      'Match your CNIE or Passport exactly',
                      'اكتب الاسم تمامًا كما يظهر في البطاقة الوطنية أو جواز السفر'
                    )}
                  </strong>
                  <span>
                    {tx(
                      'Votre prénom, nom de famille et date de naissance seront vérifiés automatiquement à l’étape suivante. Une erreur d’orthographe peut retarder la validation.',
                      'Your first name, last name, and date of birth are checked automatically in the next step. Typos may delay approval.',
                      'سيتم التحقق من الاسم الشخصي والعائلي وتاريخ الميلاد في الخطوة التالية. أي خطأ إملائي قد يؤخر القبول.'
                    )}
                  </span>
                </div>
              </div>

              <div className="form-grid">
                <div className="form-field">
                  <label htmlFor="guest-first-name">{tx('Prénom *', 'First Name *', 'الاسم الشخصي *')}</label>
                  <input
                    id="guest-first-name"
                    className="input"
                    required
                    placeholder={tx('Ex : Youssef', 'e.g. Youssef', 'مثال: يوسف / Youssef')}
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    autoComplete="given-name"
                  />
                </div>
                <div className="form-field">
                  <label htmlFor="guest-last-name">{tx('Nom de famille *', 'Last Name *', 'الاسم العائلي *')}</label>
                  <input
                    id="guest-last-name"
                    className="input"
                    required
                    placeholder={tx('Ex : El Amrani', 'e.g. El Amrani', 'مثال: العمراني / El Amrani')}
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    autoComplete="family-name"
                  />
                </div>
                <div className="form-field">
                  <label htmlFor="guest-dob">{tx('Date de naissance *', 'Date of Birth *', 'تاريخ الميلاد *')}</label>
                  <input
                    id="guest-dob"
                    type="date"
                    className="input"
                    required
                    value={dob}
                    onChange={(e) => setDob(e.target.value)}
                    autoComplete="bday"
                  />
                </div>
                <div className="form-field">
                  <label htmlFor="guest-phone">{tx('Téléphone WhatsApp', 'WhatsApp Phone', 'رقم هاتف واتساب')}</label>
                  <input
                    id="guest-phone"
                    type="tel"
                    className="input"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    autoComplete="tel"
                  />
                </div>
                <div className="form-field full">
                  <label htmlFor="guest-email">{tx('Email', 'Email', 'البريد الإلكتروني')}</label>
                  <input
                    id="guest-email"
                    type="email"
                    className="input"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoComplete="email"
                  />
                </div>
              </div>

              {(contract.guestsCount ?? 1) > 1 && coGuests.length > 0 && (
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                    padding: '13px 14px',
                    borderRadius: 14,
                    border: '1px solid var(--border-subtle)',
                    background: 'var(--bg-subtle)',
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 13.5, fontWeight: 800, color: 'var(--text-primary)' }}>
                      <Users size={15} color="#FF385C" />
                      <span>
                        {tx(
                          `Accompagnants déclarés (${coGuests.length}) — Fiche de séjour`,
                          `Accompanying Guests (${coGuests.length}) — Guest Registry`,
                          `المرافقون المصرَّح بهم (${coGuests.length}) — سجل الإقامة`
                        )}
                      </span>
                    </div>
                    <p style={{ margin: '4px 0 0', fontSize: 11.8, lineHeight: 1.45, color: 'var(--text-muted)' }}>
                      {tx(
                        'Adultes (18+) : CNIE ou Passeport requis. Enfants (< 18 ans) : aucun scan requis si sans passeport.',
                        'Adults (18+): CNIE or Passport required. Children (< 18): no scan required without a passport.',
                        'البالغون (+18): يلزم البطاقة الوطنية أو جواز السفر. الأطفال (دون 18): لا يُطلب مسح إذا لم يكن لديهم جواز سفر.'
                      )}
                    </p>
                  </div>

                  {!contract.kycConfigured ? (
                    <div
                      style={{
                        padding: '10px 12px',
                        borderRadius: 12,
                        border: '1px solid var(--border-subtle)',
                        background: 'var(--bg-surface)',
                        fontSize: 12,
                        color: 'var(--text-secondary)',
                      }}
                    >
                      {tx(
                        'Les pièces d’identité des accompagnants seront vérifiées directement à l’arrivée.',
                        'Accompanying guests’ ID documents will be verified at check-in.',
                        'سيتم التحقق من وثائق هوية المرافقين مباشرة عند الوصول.'
                      )}
                    </div>
                  ) : (
                    coGuests.map((guest, idx) => {
                      const totalAllowed = Math.max(1, contract.guestsCount ?? 1);
                      const declaredChildren = Math.max(0, Math.min(totalAllowed - 1, contract.childrenCount ?? 0));
                      const adultExtraCount = Math.max(0, totalAllowed - 1 - declaredChildren);
                      const isChildSlot = declaredChildren > 0 && idx >= adultExtraCount;
                      const rawChoice = coDocType[idx];
                      const guestDocType: 'cin' | 'passport' | 'minor' | '' = isChildSlot
                        ? rawChoice === 'passport'
                          ? 'passport'
                          : 'minor'
                        : rawChoice === 'cin' || rawChoice === 'passport'
                          ? rawChoice
                          : '';
                      const isSavedMinor = Boolean(guest.isMinor || guest.idType === 'minor');
                      const frontDraft = coFrontDraft[idx];
                      const backDraft = coBackDraft[idx];
                      const minorDraft = coMinorDraft[idx] || {
                        fullName: isSavedMinor ? guest.fullName : '',
                        dob: isSavedMinor ? guest.dob : '',
                        guardianConfirmed: isSavedMinor ? Boolean(guest.guardianConfirmed) : false,
                      };
                      const summaryParts = isSavedMinor
                        ? [
                            guest.fullName,
                            guest.dob ? `${tx('Né(e) le', 'DOB', 'الميلاد')} ${guest.dob}` : '',
                            tx('Enfant (< 18 ans) · sans pièce', 'Minor (< 18) · no ID', 'قاصر (أقل من 18) · دون وثيقة'),
                          ].filter(Boolean)
                        : [
                            guest.fullName,
                            guest.nationality,
                            guest.dob,
                            guest.idNumber ? `${(guest.idType || 'cin').toUpperCase()} ${guest.idNumber}` : '',
                          ].filter(Boolean);

                      return (
                        <div
                          key={idx}
                          style={{
                            padding: '11px 12px',
                            borderRadius: 12,
                            border: isSavedMinor
                              ? '1px solid rgba(14, 165, 233, 0.4)'
                              : guest.archivedAt
                                ? '1px solid rgba(16, 185, 129, 0.35)'
                                : isChildSlot
                                  ? '1px solid rgba(14, 165, 233, 0.28)'
                                  : '1px solid var(--border-subtle)',
                            background: 'var(--bg-surface)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 8,
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                            <div style={{ fontSize: 11.5, fontWeight: 800, textTransform: ar ? 'none' : 'uppercase', letterSpacing: ar ? 0 : '0.05em', color: isChildSlot ? '#0369a1' : '#e00b41' }}>
                              {isChildSlot
                                ? tx(`Voyageur #${idx + 2} · Enfant (< 18 ans)`, `Guest #${idx + 2} · Child (< 18)`, `النزيل #${idx + 2} · طفل (دون 18)`)
                                : tx(`Voyageur #${idx + 2} · Adulte (18+)`, `Guest #${idx + 2} · Adult (18+)`, `النزيل #${idx + 2} · بالغ (+18)`)}
                            </div>
                            {isSavedMinor ? (
                              <span
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 4,
                                  fontSize: 11,
                                  fontWeight: 700,
                                  color: '#0369a1',
                                  background: 'rgba(14, 165, 233, 0.14)',
                                  padding: '2px 8px',
                                  borderRadius: 999,
                                }}
                              >
                                <CheckCircle2 size={12} />
                                {tx('Enfant (< 18 ans)', 'Minor (< 18)', 'قاصر (دون 18)')}
                              </span>
                            ) : guest.archivedAt ? (
                              <span
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 4,
                                  fontSize: 11,
                                  fontWeight: 700,
                                  color: '#047857',
                                  background: 'rgba(16, 185, 129, 0.12)',
                                  padding: '2px 8px',
                                  borderRadius: 999,
                                }}
                              >
                                <CheckCircle2 size={12} />
                                {tx('Archivé', 'Archived', 'تم الحفظ')}
                              </span>
                            ) : (
                              <span
                                style={{
                                  fontSize: 10.5,
                                  fontWeight: 700,
                                  color: 'var(--text-muted)',
                                  background: 'var(--bg-subtle)',
                                  padding: '2px 8px',
                                  borderRadius: 999,
                                }}
                              >
                                {tx('En attente', 'Pending', 'قيد الانتظار')}
                              </span>
                            )}
                          </div>

                          <select
                            className="select"
                            disabled={Boolean(coScanBusy[idx])}
                            value={guestDocType}
                            onChange={(e) => {
                              const next = e.target.value as '' | 'cin' | 'passport' | 'minor';
                              setCoDocType((prev) => ({ ...prev, [idx]: next }));
                              if (next === 'minor' && isSavedMinor) {
                                setCoMinorDraft((prev) => ({
                                  ...prev,
                                  [idx]: {
                                    fullName: guest.fullName,
                                    dob: guest.dob,
                                    guardianConfirmed: Boolean(guest.guardianConfirmed),
                                  },
                                }));
                              }
                              setCoFrontDraft((prev) => {
                                const copy = { ...prev };
                                delete copy[idx];
                                return copy;
                              });
                              setCoBackDraft((prev) => {
                                const copy = { ...prev };
                                delete copy[idx];
                                return copy;
                              });
                              setCoScanErr((prev) => ({ ...prev, [idx]: '' }));
                              setCoScanMsg((prev) => ({ ...prev, [idx]: '' }));
                            }}
                            style={{ fontSize: 13 }}
                          >
                            {isChildSlot ? (
                              <>
                                <option value="minor">
                                  {tx('Enfant mineur (< 18 ans · sans pièce d’identité)', 'Minor child (< 18 · no ID document)', 'طفل قاصر (دون 18 · بدون وثيقة هوية)')}
                                </option>
                                <option value="passport">
                                  {tx('Passeport (si l’enfant possède un passeport)', 'Passport (if child has a passport)', 'جواز سفر (إذا كان للطفل جواز سفر)')}
                                </option>
                              </>
                            ) : (
                              <>
                                <option value="">
                                  {guest.archivedAt
                                    ? tx('— Remplacer la pièce (choisir CNIE ou Passeport) —', '— Replace document (select CNIE or Passport) —', '— استبدال الوثيقة (البطاقة الوطنية أو الجواز) —')
                                    : tx('— Choisir CNIE ou Passeport —', '— Select CNIE or Passport —', '— اختر البطاقة الوطنية أو جواز السفر —')}
                                </option>
                                <option value="cin">
                                  {tx('CNIE (Carte Nationale)', 'CNIE (National ID Card)', 'البطاقة الوطنية (CNIE)')}
                                </option>
                                <option value="passport">
                                  {tx('Passeport', 'Passport', 'جواز السفر')}
                                </option>
                              </>
                            )}
                          </select>

                          {guestDocType === 'passport' && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                              <div style={{ fontSize: 11.4, color: 'var(--text-muted)' }}>
                                {tx('Passeport sélectionné : ajoutez uniquement la page photo.', 'Passport selected: upload the photo page only.', 'تم اختيار جواز السفر: ارفع صفحة الصورة فقط.')}
                              </div>
                              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                                <label
                                  style={{
                                    flex: '1 1 160px',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    gap: 6,
                                    padding: '9px 12px',
                                    borderRadius: 10,
                                    border: '1px solid rgba(255, 56, 92, 0.35)',
                                    background: 'rgba(255, 56, 92, 0.08)',
                                    color: '#e00b41',
                                    fontSize: 12.5,
                                    fontWeight: 700,
                                    cursor: coScanBusy[idx] ? 'wait' : 'pointer',
                                    opacity: coScanBusy[idx] ? 0.65 : 1,
                                  }}
                                >
                                  {coScanBusy[idx] ? <Loader2 size={14} className="spin" /> : <Camera size={14} />}
                                  <span>
                                    {coScanBusy[idx]
                                      ? tx('Envoi en cours...', 'Uploading...', 'جارٍ الرفع...')
                                      : guest.archivedAt
                                        ? tx('Re-scanner Passeport', 'Rescan Passport', 'إعادة تصوير الجواز')
                                        : tx('Scanner Passeport', 'Scan Passport', 'تصوير جواز السفر')}
                                  </span>
                                  <input
                                    type="file"
                                    accept="image/*"
                                    capture="environment"
                                    disabled={Boolean(coScanBusy[idx])}
                                    style={{ display: 'none' }}
                                    onChange={(e) => void handleCoGuestFilePick(idx, 'front', e)}
                                  />
                                </label>

                                <label
                                  style={{
                                    flex: '1 1 130px',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    gap: 6,
                                    padding: '9px 12px',
                                    borderRadius: 10,
                                    border: '1px solid var(--border-subtle)',
                                    background: 'var(--bg-subtle)',
                                    color: 'var(--text-primary)',
                                    fontSize: 12.5,
                                    fontWeight: 600,
                                    cursor: coScanBusy[idx] ? 'wait' : 'pointer',
                                    opacity: coScanBusy[idx] ? 0.65 : 1,
                                  }}
                                >
                                  <UploadCloud size={14} />
                                  <span>{tx('Importer photo', 'Upload photo', 'رفع صورة')}</span>
                                  <input
                                    type="file"
                                    accept="image/png,image/jpeg,image/webp,application/pdf"
                                    disabled={Boolean(coScanBusy[idx])}
                                    style={{ display: 'none' }}
                                    onChange={(e) => void handleCoGuestFilePick(idx, 'front', e)}
                                  />
                                </label>
                              </div>
                            </div>
                          )}

                          {guestDocType === 'cin' && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                              <div style={{ fontSize: 11.4, color: 'var(--text-muted)' }}>
                                {tx('CNIE sélectionnée : recto et verso obligatoires.', 'CNIE selected: both front and back sides required.', 'البطاقة الوطنية: يجب إرفاق الوجه الأمامي والخلفي.')}
                              </div>
                              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
                                <div
                                  style={{
                                    padding: '8px 10px',
                                    borderRadius: 10,
                                    border: frontDraft ? '1px solid #16a34a' : '1px dashed var(--border-strong)',
                                    background: frontDraft ? 'rgba(22, 163, 74, 0.06)' : 'var(--bg-subtle)',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    gap: 6,
                                  }}
                                >
                                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11.4, fontWeight: 700 }}>
                                    <span>{frontDraft ? `✓ ${tx('Recto prêt', 'Front ready', 'الأمام جاهز')}` : tx('Recto CNIE *', 'CNIE Front *', 'الوجه الأمامي *')}</span>
                                    {frontDraft && (
                                      <button
                                        type="button"
                                        className="btn btn-ghost btn-sm"
                                        style={{ padding: 2 }}
                                        onClick={() => setCoFrontDraft((prev) => { const n = { ...prev }; delete n[idx]; return n; })}
                                      >
                                        <X size={12} />
                                      </button>
                                    )}
                                  </div>
                                  <div style={{ display: 'flex', gap: 5 }}>
                                    <label className="btn btn-secondary btn-sm" style={{ flex: 1, justifyContent: 'center', fontSize: 11.5, padding: '5px 6px', cursor: 'pointer' }}>
                                      <Camera size={12} />
                                      <span>{tx('Photo', 'Cam', 'كاميرا')}</span>
                                      <input type="file" accept="image/*" capture="environment" disabled={Boolean(coScanBusy[idx])} style={{ display: 'none' }} onChange={(e) => void handleCoGuestFilePick(idx, 'front', e)} />
                                    </label>
                                    <label className="btn btn-secondary btn-sm" style={{ flex: 1, justifyContent: 'center', fontSize: 11.5, padding: '5px 6px', cursor: 'pointer' }}>
                                      <UploadCloud size={12} />
                                      <span>{tx('Fichier', 'File', 'ملف')}</span>
                                      <input type="file" accept="image/png,image/jpeg,image/webp,application/pdf" disabled={Boolean(coScanBusy[idx])} style={{ display: 'none' }} onChange={(e) => void handleCoGuestFilePick(idx, 'front', e)} />
                                    </label>
                                  </div>
                                </div>

                                <div
                                  style={{
                                    padding: '8px 10px',
                                    borderRadius: 10,
                                    border: backDraft ? '1px solid #16a34a' : '1px dashed var(--border-strong)',
                                    background: backDraft ? 'rgba(22, 163, 74, 0.06)' : 'var(--bg-subtle)',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    gap: 6,
                                  }}
                                >
                                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11.4, fontWeight: 700 }}>
                                    <span>{backDraft ? `✓ ${tx('Verso prêt', 'Back ready', 'الخلف جاهز')}` : tx('Verso CNIE *', 'CNIE Back *', 'الوجه الخلفي *')}</span>
                                    {backDraft && (
                                      <button
                                        type="button"
                                        className="btn btn-ghost btn-sm"
                                        style={{ padding: 2 }}
                                        onClick={() => setCoBackDraft((prev) => { const n = { ...prev }; delete n[idx]; return n; })}
                                      >
                                        <X size={12} />
                                      </button>
                                    )}
                                  </div>
                                  <div style={{ display: 'flex', gap: 5 }}>
                                    <label className="btn btn-secondary btn-sm" style={{ flex: 1, justifyContent: 'center', fontSize: 11.5, padding: '5px 6px', cursor: 'pointer' }}>
                                      <Camera size={12} />
                                      <span>{tx('Photo', 'Cam', 'كاميرا')}</span>
                                      <input type="file" accept="image/*" capture="environment" disabled={Boolean(coScanBusy[idx])} style={{ display: 'none' }} onChange={(e) => void handleCoGuestFilePick(idx, 'back', e)} />
                                    </label>
                                    <label className="btn btn-secondary btn-sm" style={{ flex: 1, justifyContent: 'center', fontSize: 11.5, padding: '5px 6px', cursor: 'pointer' }}>
                                      <UploadCloud size={12} />
                                      <span>{tx('Fichier', 'File', 'ملف')}</span>
                                      <input type="file" accept="image/png,image/jpeg,image/webp,application/pdf" disabled={Boolean(coScanBusy[idx])} style={{ display: 'none' }} onChange={(e) => void handleCoGuestFilePick(idx, 'back', e)} />
                                    </label>
                                  </div>
                                </div>
                              </div>

                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                disabled={!frontDraft || !backDraft || Boolean(coScanBusy[idx])}
                                onClick={() => void submitCoGuestScan(idx, 'cin', frontDraft?.url || '', backDraft?.url)}
                                style={{ justifyContent: 'center' }}
                              >
                                {coScanBusy[idx] ? <Loader2 size={13} className="spin" /> : <ShieldCheck size={13} />}
                                <span>
                                  {coScanBusy[idx]
                                    ? tx('Envoi en cours...', 'Uploading...', 'جارٍ الرفع...')
                                    : tx('Envoyer CNIE (Recto + Verso)', 'Send CNIE (Front + Back)', 'إرسال البطاقة (أمام + خلف)')}
                                </span>
                              </button>
                            </div>
                          )}

                          {guestDocType === 'minor' && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
                              <div
                                style={{
                                  fontSize: 11.5,
                                  lineHeight: 1.45,
                                  color: '#0369a1',
                                  background: 'rgba(14, 165, 233, 0.08)',
                                  border: '1px solid rgba(14, 165, 233, 0.25)',
                                  borderRadius: 10,
                                  padding: '8px 10px',
                                }}
                              >
                                {tx(
                                  'Enfant mineur sans pièce d’identité : aucun scan requis (rattaché au responsable légal). Si l’enfant possède un passeport, sélectionnez « Passeport » à la place.',
                                  'Minor child without ID: no scan required (declared under legal guardian). If the child has a passport, select "Passport" instead.',
                                  'طفل قاصر بدون وثيقة هوية: لا يُطلب مسح الوثيقة (يُقيَّد تحت مسؤولية ولي الأمر). إذا كان لديه جواز سفر، اختر «جواز سفر».'
                                )}
                              </div>

                              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 8 }}>
                                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, margin: 0 }}>
                                  <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-primary)' }}>
                                    {tx('Nom & Prénom de l’enfant *', 'Child’s full name *', 'الاسم الكامل للطفل *')}
                                  </span>
                                  <input
                                    type="text"
                                    className="input"
                                    placeholder={tx('Ex: Adam Benali', 'Ex: Adam Benali', 'مثال: آدم بنعلي')}
                                    value={minorDraft.fullName}
                                    onChange={(e) =>
                                      setCoMinorDraft((prev) => ({
                                        ...prev,
                                        [idx]: { ...minorDraft, fullName: e.target.value },
                                      }))
                                    }
                                    style={{ fontSize: 13 }}
                                  />
                                </label>
                                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, margin: 0 }}>
                                  <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-primary)' }}>
                                    {tx('Date de naissance *', 'Date of birth *', 'تاريخ الميلاد *')}
                                  </span>
                                  <input
                                    type="date"
                                    className="input"
                                    max={new Date().toISOString().slice(0, 10)}
                                    value={minorDraft.dob}
                                    onChange={(e) =>
                                      setCoMinorDraft((prev) => ({
                                        ...prev,
                                        [idx]: { ...minorDraft, dob: e.target.value },
                                      }))
                                    }
                                    style={{ fontSize: 13 }}
                                  />
                                </label>
                              </div>

                              <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 11.8, color: 'var(--text-secondary)', cursor: 'pointer', margin: 0 }}>
                                <input
                                  type="checkbox"
                                  checked={minorDraft.guardianConfirmed}
                                  onChange={(e) =>
                                    setCoMinorDraft((prev) => ({
                                      ...prev,
                                      [idx]: { ...minorDraft, guardianConfirmed: e.target.checked },
                                    }))
                                  }
                                  style={{ marginTop: 2 }}
                                />
                                <span>
                                  {tx(
                                    'Je confirme que cet enfant (< 18 ans) est accompagné d’un parent ou tuteur légal présent durant le séjour. *',
                                    'I confirm this minor (< 18) is accompanied by a parent or legal guardian during the stay. *',
                                    'أؤكد أن هذا الطفل (دون 18 سنة) مرافق لأحد والديه أو لولي أمره القانوني طوال مدة الإقامة. *'
                                  )}
                                </span>
                              </label>

                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                disabled={
                                  Boolean(coScanBusy[idx]) ||
                                  minorDraft.fullName.trim().length < 2 ||
                                  !minorDraft.dob ||
                                  !minorDraft.guardianConfirmed
                                }
                                onClick={() => void submitCoGuestMinor(idx)}
                                style={{ justifyContent: 'center' }}
                              >
                                {coScanBusy[idx] ? <Loader2 size={13} className="spin" /> : <CheckCircle2 size={13} />}
                                <span>
                                  {coScanBusy[idx]
                                    ? tx('Enregistrement...', 'Saving...', 'جارٍ الحفظ...')
                                    : tx('Enregistrer l’enfant', 'Save minor child', 'حفظ بيانات الطفل')}
                                </span>
                              </button>
                            </div>
                          )}

                          {(guest.archivedAt || isSavedMinor) && summaryParts.length > 0 && (
                            <div
                              style={{
                                fontSize: 11.8,
                                color: 'var(--text-secondary)',
                                background: 'var(--bg-subtle)',
                                padding: '6px 10px',
                                borderRadius: 8,
                                display: 'flex',
                                flexWrap: 'wrap',
                                gap: 6,
                                alignItems: 'center',
                              }}
                            >
                              <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
                                {summaryParts.join(' · ')}
                              </span>
                            </div>
                          )}

                          {coScanMsg[idx] && (
                            <div style={{ fontSize: 11.4, color: '#047857', fontWeight: 600 }}>
                              {coScanMsg[idx]}
                            </div>
                          )}
                          {coScanErr[idx] && (
                            <div style={{ fontSize: 11.4, color: '#be123c', fontWeight: 600 }}>
                              {coScanErr[idx]}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              <div className="pro-privacy-shield" style={{ padding: '12px 14px' }}>
                <div className="pro-privacy-shield-icon">
                  <ShieldCheck size={17} />
                </div>
                <div style={{ fontSize: 11.8, lineHeight: 1.55 }}>
                  <strong style={{ display: 'block', marginBottom: 2 }}>
                    {tx(DATA_PROTECTION_NOTICE.titleFr, DATA_PROTECTION_NOTICE.titleEn, DATA_PROTECTION_NOTICE.titleAr)}
                  </strong>
                  <span style={{ color: 'var(--text-secondary)' }}>
                    {tx(DATA_PROTECTION_NOTICE.bodyFr, DATA_PROTECTION_NOTICE.bodyEn, DATA_PROTECTION_NOTICE.bodyAr)}
                  </span>
                </div>
              </div>

              <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, fontSize: 12.4, lineHeight: 1.5, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={privacyConsent}
                  onChange={(e) => setPrivacyConsent(e.target.checked)}
                  style={{ marginTop: 3, width: 16, height: 16 }}
                />
                <span>{tx(DATA_PROTECTION_NOTICE.consentFr, DATA_PROTECTION_NOTICE.consentEn, DATA_PROTECTION_NOTICE.consentAr)}</span>
              </label>

              {identityError && <div className="auth-error-banner">{identityError}</div>}

              <div className="contract-nav-actions">
                <button type="button" className="btn btn-secondary btn-back" onClick={() => setStep(1)}>
                  {tx('← Retour', '← Back', '→ رجوع')}
                </button>
                <button type="submit" className="btn btn-primary btn-next" disabled={savingIdentity}>
                  {savingIdentity
                    ? tx('Enregistrement...', 'Saving...', 'جارٍ الحفظ...')
                    : tx('Continuer vers KYC →', 'Continue to KYC →', 'المتابعة للتحقق من الهوية ←')}
                </button>
              </div>
            </form>
          )}

          {/* STEP 3 — SCAN-ONLY ID CAPTURE (Unified ID Analyzer manual-review profile) */}
          {step === 3 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 15 }}>
              <div>
                <h1 className="contract-step-title">
                  {tx('Scan de votre pièce d’identité', 'Scan your ID or Passport', 'تصوير وثيقة الهوية')}
                </h1>
                <p className="contract-step-subtitle">
                  {tx(
                    'Choisissez CNIE ou Passeport puis envoyez une photo nette. MarrakechHost ne stocke aucune image brute dans PostgreSQL — chaque pièce est archivée dans ID Analyzer pour vérification manuelle par l’hôte.',
                    'Choose CNIE or Passport and upload a clear photo. MarrakechHost does not store raw ID photos in PostgreSQL — every scan is archived in ID Analyzer for manual host review.',
                    'اختر البطاقة الوطنية أو جواز السفر ثم أرسل صورة واضحة. لا تخزّن مراكش هوست أي صور خام للهوية في قاعدة بياناتها — يتم فحص كل وثيقة عبر ID Analyzer لمراجعة المضيف.'
                  )}
                </p>
              </div>

              {/* Recap Strip of Identity Entered in Step 2 */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  padding: '10px 14px',
                  borderRadius: 12,
                  background: 'var(--bg-subtle)',
                  border: '1px solid var(--border-subtle)',
                  fontSize: 12.8,
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <UserCheck size={15} color="#FF385C" />
                  <strong>{fullName || '—'}</strong>
                  {dob && <span style={{ color: 'var(--text-muted)' }}>· {tx('Né(e) le', 'DOB', 'الميلاد')} {formatDate(dob, lang)}</span>}
                </div>
                <button type="button" className="btn btn-ghost btn-sm" style={{ padding: '3px 8px', fontSize: 12 }} onClick={() => setStep(2)}>
                  {tx('Modifier', 'Edit', 'تعديل')}
                </button>
              </div>

              {kycApproved && !kycRetryOpen ? (
                <div
                  style={{
                    padding: '18px',
                    borderRadius: 16,
                    border: '1.5px solid rgba(16, 185, 129, 0.45)',
                    background: 'rgba(16, 185, 129, 0.08)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, color: '#047857', fontSize: 15 }}>
                      <CheckCircle2 size={20} />
                      <span>{tx('Identité validée par l’hôte !', 'Identity approved by host!', 'تم التحقق من هويتك بنجاح!')}</span>
                    </div>
                    <span className="badge badge-success">ID Analyzer</span>
                  </div>
                  <div style={{ fontSize: 12.8, color: 'var(--text-secondary)', display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                    {contract.kycVerifiedName && <span><strong>{contract.kycVerifiedName}</strong></span>}
                    {contract.kycDocType && <span>{contract.kycDocType.toUpperCase()}</span>}
                    {contract.kycDocNumberMasked && <span className="mono" dir="ltr">{contract.kycDocNumberMasked}</span>}
                  </div>
                  <div style={{ fontSize: 12.2, color: '#047857', fontWeight: 600 }}>
                    {tx(
                      '✅ Vos documents sont acceptés ! Cliquez sur « Signature → » ci-dessous pour terminer.',
                      '✅ Your documents are approved! Click "Signature →" below to finish.',
                      '✅ تم قبول وثائقك! اضغط على «التوقيع ←» أدناه لإتمام العقد.'
                    )}
                  </div>
                  <div style={{ fontSize: 11.6, color: '#047857' }}>
                    {tx(
                      '🔒 Aucune photo brute n’est stockée sur MarrakechHost.',
                      '🔒 Zero raw ID photos are stored on MarrakechHost.',
                      '🔒 لا يتم تخزين أي صور خام للهوية على مراكش هوست.'
                    )}
                  </div>
                </div>
              ) : kycReview && !kycRetryOpen ? (
                <div
                  style={{
                    padding: '16px 18px',
                    borderRadius: 16,
                    border: '1.5px solid rgba(217, 119, 6, 0.45)',
                    background: 'rgba(245, 158, 11, 0.08)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                    <strong style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#b45309', fontSize: 14.5 }}>
                      <ShieldCheck size={18} />
                      <span>
                        {tx('Documents reçus — vérification en cours', 'Documents received — under review', 'تم استلام الوثائق — قيد المراجعة')}
                      </span>
                    </strong>
                    <span className="badge badge-warning">
                      {tx('En attente d’acceptation', 'Pending approval', 'بانتظار الموافقة')}
                    </span>
                  </div>
                  <div style={{ fontSize: 12.6, color: 'var(--text-secondary)', display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    {contract.kycVerifiedName && <strong>{contract.kycVerifiedName}</strong>}
                    {contract.kycDocType && <span>{contract.kycDocType.toUpperCase()}</span>}
                    {contract.kycDocNumberMasked && <span className="mono" dir="ltr">{contract.kycDocNumberMasked}</span>}
                  </div>
                  <div style={{ fontSize: 12.4, color: '#92400e', lineHeight: 1.55 }}>
                    {tx(
                      'Merci ! Nous allons vérifier vos documents et vous envoyer un message WhatsApp dès qu’ils seront acceptés. La signature du contrat se débloque automatiquement ici (vérification toutes les 8 secondes — vous pouvez aussi fermer cette page et revenir via le même lien).',
                      'Thank you! We will review your documents and send you a WhatsApp message as soon as they are accepted. Signing unlocks automatically here (checked every 8 seconds — you can also close this page and reopen the same link later).',
                      'شكرًا لك! سنراجع وثائقك ونرسل لك رسالة واتساب فور قبولها. سيُفتح التوقيع تلقائيًا هنا (تحديث كل 8 ثوانٍ — ويمكنك إغلاق الصفحة والعودة عبر نفس الرابط لاحقًا).'
                    )}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={syncingStatus}
                      onClick={() => void refreshIdAnalyzerStatus()}
                    >
                      <RefreshCw size={13} className={syncingStatus ? 'spin' : undefined} />
                      <span>{syncingStatus ? tx('Vérification...', 'Checking...', 'جارٍ التحقق...') : tx('Actualiser', 'Refresh', 'تحديث')}</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        setKycRetryOpen(true);
                      }}
                    >
                      <UploadCloud size={13} />
                      <span>{tx('Remplacer la photo', 'Replace photo', 'استبدال الصورة')}</span>
                    </button>
                  </div>
                </div>
              ) : contract.kycConfigured ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {kycDeclined && (() => {
                    const idCmp = compareContractIdentity(contract);
                    const savedIssues = Array.isArray(contract.kycIssues) ? contract.kycIssues : [];
                    const hasNameIssue = savedIssues.some((iss) => iss.field === 'name');
                    const hasDobIssue = savedIssues.some((iss) => iss.field === 'dob');
                    const lines: { key: string; text: string; tip?: string }[] = savedIssues.map((iss, i) => ({
                      key: `saved-${iss.field}-${i}`,
                      text: ar ? iss.messageAr || iss.messageFr : fr ? iss.messageFr : iss.messageEn,
                      tip: ar ? iss.tipAr || iss.tipFr : fr ? iss.tipFr : iss.tipEn,
                    }));
                    if (!hasNameIssue && (idCmp.nameStatus === 'mismatch' || idCmp.nameStatus === 'partial')) {
                      lines.unshift({
                        key: 'auto-name',
                        text:
                          idCmp.nameStatus === 'mismatch'
                            ? tx(
                                `Le nom saisi (« ${idCmp.typedName || '—'} ») ne correspond pas au nom figurant sur votre pièce d’identité.`,
                                `The name you entered ("${idCmp.typedName || '—'}") does not match the name on your ID.`,
                                `الاسم المدخل («${idCmp.typedName || '—'}») لا يطابق الاسم الموجود في وثيقة هويتك.`
                              )
                            : tx(
                                `L’orthographe du nom saisi (« ${idCmp.typedName || '—'} ») présente un écart avec votre pièce d’identité.`,
                                `The spelling of the name you entered ("${idCmp.typedName || '—'}") does not exactly match your ID.`,
                                `تهجئة الاسم المدخل («${idCmp.typedName || '—'}») تختلف عن الاسم في وثيقة هويتك.`
                              ),
                      });
                    }
                    if (!hasDobIssue && idCmp.dobStatus === 'mismatch') {
                      lines.push({
                        key: 'auto-dob',
                        text: tx(
                          `La date de naissance saisie (${idCmp.typedDob || '—'}) ne correspond pas à celle figurant sur votre pièce d’identité.`,
                          `The date of birth you entered (${idCmp.typedDob || '—'}) does not match your ID.`,
                          `تاريخ الميلاد المدخل (${idCmp.typedDob || '—'}) لا يطابق التاريخ في وثيقة هويتك.`
                        ),
                      });
                    }
                    const needsInfoEdit =
                      savedIssues.some((iss) => iss.field === 'name' || iss.field === 'dob') ||
                      idCmp.nameStatus === 'mismatch' ||
                      idCmp.nameStatus === 'partial' ||
                      idCmp.dobStatus === 'mismatch';
                    return (
                      <div
                        role="alert"
                        style={{
                          padding: '14px 16px',
                          borderRadius: 14,
                          border: '1.5px solid rgba(220, 38, 38, 0.45)',
                          background: 'rgba(239, 68, 68, 0.08)',
                          color: '#991b1b',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 8,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                          <strong style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 14 }}>
                            <AlertTriangle size={16} />
                            <span>{tx('Documents refusés', 'Documents rejected', 'تم رفض الوثائق')}</span>
                          </strong>
                          <span className="badge badge-danger">
                            {tx('Action requise', 'Action required', 'إجراء مطلوب')}
                          </span>
                        </div>
                        {lines.length > 0 ? (
                          <>
                            <span style={{ fontSize: 12.2, fontWeight: 700 }}>
                              {tx('Motif(s) du refus :', 'Reason(s):', 'سبب/أسباب الرفض:')}
                            </span>
                            <ul style={{ margin: 0, paddingInlineStart: 18, display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12.4, lineHeight: 1.5 }}>
                              {lines.map((line) => (
                                <li key={line.key}>
                                  <span style={{ fontWeight: 600 }}>{line.text}</span>
                                </li>
                              ))}
                            </ul>
                            <span style={{ fontSize: 12, lineHeight: 1.5, opacity: 0.92 }}>
                              {needsInfoEdit
                                ? tx(
                                    'Corrigez vos informations si besoin, puis renvoyez de nouvelles photos nettes (4 coins visibles, bonne lumière, sans reflet).',
                                    'Please update your details if needed, then upload clear new photos (all 4 corners visible, bright light, no glare).',
                                    'صحّح بياناتك عند الحاجة، ثم أعد رفع صور واضحة جديدة (جميع الزوايا الأربع ظاهرة وإضاءة جيدة بدون انعكاس).'
                                  )
                                : tx(
                                    'Merci d’ajouter de nouvelles photos nettes (4 coins visibles, bonne lumière, sans reflet) pour une nouvelle vérification.',
                                    'Please upload new clear photos (all 4 corners visible, bright light, no glare) for a fresh review.',
                                    'يرجى رفع صور واضحة جديدة (الزوايا الأربع ظاهرة، إضاءة جيدة، بدون انعكاس) لإعادة المراجعة.'
                                  )}
                            </span>
                            {needsInfoEdit && (
                              <div>
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  style={{ borderColor: 'rgba(220, 38, 38, 0.4)', color: '#991b1b', fontWeight: 700 }}
                                  onClick={() => setStep(2)}
                                >
                                  <span>{tx('Modifier mon nom / date de naissance', 'Edit my name / date of birth', 'تعديل الاسم / تاريخ الميلاد')}</span>
                                </button>
                              </div>
                            )}
                          </>
                        ) : (
                          <span style={{ fontSize: 12.4, lineHeight: 1.5 }}>
                            {tx(
                              'Votre pièce d’identité a été refusée. Merci d’ajouter de nouvelles photos nettes (4 coins visibles, bonne lumière, sans reflet) pour une nouvelle vérification.',
                              'Your ID document was rejected. Please upload new clear photos (all 4 corners visible, bright light, no glare) for a fresh review.',
                              'تم رفض وثيقة هويتك. يرجى رفع صور واضحة جديدة (الزوايا الأربع ظاهرة، إضاءة جيدة، بدون انعكاس) لإعادة المراجعة.'
                            )}
                          </span>
                        )}
                      </div>
                    );
                  })()}
                  {/* 1. Document Type Selection FIRST */}
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 6, margin: 0 }}>
                    <span style={{ fontSize: 12.8, fontWeight: 800, color: 'var(--text-primary)' }}>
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
                        setUploadError(null);
                        setKycError(null);
                      }}
                    >
                      <option value="">
                        {tx('— Choisir CNIE ou Passeport —', '— Select CNIE or Passport —', '— اختر البطاقة الوطنية أو جواز السفر —')}
                      </option>
                      <option value="cin">
                        {tx('CNIE (Carte Nationale)', 'CNIE (National ID Card)', 'البطاقة الوطنية (CNIE)')}
                      </option>
                      <option value="passport">
                        {tx('Passeport', 'Passport', 'جواز السفر')}
                      </option>
                    </select>
                  </label>

                  {scanDocChoice && (
                    <>
                      <div
                        style={{
                          padding: '10px 12px',
                          borderRadius: 12,
                          background: 'rgba(15, 23, 42, 0.04)',
                          border: '1px solid var(--border-subtle)',
                          fontSize: 12,
                          lineHeight: 1.5,
                          color: 'var(--text-secondary)',
                        }}
                      >
                        <strong style={{ color: 'var(--text-primary)' }}>
                          {scanDocChoice === 'passport'
                            ? tx('Passeport sélectionné :', 'Passport selected:', 'تم اختيار جواز السفر:')
                            : tx('CNIE sélectionnée :', 'CNIE selected:', 'تم اختيار البطاقة الوطنية:')}
                        </strong>{' '}
                        {scanDocChoice === 'passport'
                          ? tx(
                              'Prenez uniquement la page photo du Passeport (4 coins visibles, bonne lumière, sans reflet).',
                              'Capture only the Passport photo page (all 4 corners visible, bright light, no glare).',
                              'صوّر صفحة الصورة فقط من جواز السفر (الزوايا الأربع ظاهرة وإضاءة جيدة وبدون انعكاس).'
                            )
                          : tx(
                              'Prenez le Recto et le Verso de votre CNIE (4 coins visibles, bonne lumière, sans reflet).',
                              'Capture both the front and back of your CNIE (all 4 corners visible, bright light, no glare).',
                              'صوّر الوجه الأمامي والوجه الخلفي للبطاقة الوطنية (الزوايا الأربع ظاهرة وإضاءة جيدة وبدون انعكاس).'
                            )}
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: scanDocChoice === 'passport' ? '1fr' : 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
                        {/* FRONT ID */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          <div
                            className="upload-dropzone"
                            style={{
                              padding: '16px 12px',
                              borderColor: idDocDataUrl ? '#16a34a' : undefined,
                              background: idDocDataUrl ? 'rgba(22,163,74,0.05)' : 'var(--bg-subtle)',
                              display: 'flex',
                              flexDirection: 'column',
                              alignItems: 'center',
                              gap: 8,
                            }}
                          >
                            {idDocDataUrl && idDocDataUrl.startsWith('data:image/') ? (
                              <img src={idDocDataUrl} alt="Front ID" style={{ width: '100%', height: 108, objectFit: 'cover', borderRadius: 8 }} />
                            ) : (
                              <Camera size={24} color={idDocDataUrl ? '#16a34a' : 'var(--accent)'} />
                            )}
                            <div style={{ fontWeight: 700, fontSize: 12.8, textAlign: 'center' }}>
                              {idDocName ||
                                (scanDocChoice === 'passport'
                                  ? tx('2. Page photo du Passeport *', '2. Passport photo page *', '2. صفحة الصورة في الجواز *')
                                  : tx('2. Recto CNIE *', '2. Front side CNIE *', '2. الوجه الأمامي للبطاقة *'))}
                            </div>
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'center' }}>
                              <label className="btn btn-primary btn-sm" style={{ cursor: 'pointer', fontSize: 12 }}>
                                <Camera size={12} />
                                <span>{tx('Prendre photo', 'Camera', 'التقاط صورة')}</span>
                                <input
                                  type="file"
                                  accept="image/*"
                                  capture="environment"
                                  style={{ display: 'none' }}
                                  onChange={(e) => void handleFileUpload('front', e)}
                                />
                              </label>
                              <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer', fontSize: 12 }}>
                                <UploadCloud size={12} />
                                <span>{tx('Fichier', 'File', 'ملف')}</span>
                                <input
                                  type="file"
                                  accept="image/png,image/jpeg,image/webp,application/pdf,.jpg,.jpeg,.png,.webp,.pdf"
                                  style={{ display: 'none' }}
                                  onChange={(e) => void handleFileUpload('front', e)}
                                />
                              </label>
                            </div>
                          </div>
                          {idDocDataUrl && (
                            <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                              {idDocDataUrl.startsWith('data:image/') && (
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  style={{ fontSize: 11.5 }}
                                  onClick={() => void rotateDataUrl90(idDocDataUrl).then(setIdDocDataUrl)}
                                  title={tx('Pivoter 90°', 'Rotate 90°', 'تدوير 90°')}
                                >
                                  <RotateCw size={12} /> <span>{tx('Pivoter', 'Rotate', 'تدوير')}</span>
                                </button>
                              )}
                              <button type="button" className="btn btn-ghost btn-sm" style={{ fontSize: 11.5 }} onClick={() => { setIdDocDataUrl(''); setIdDocName(''); }}>
                                <X size={12} /> <span>{tx('Retirer', 'Remove', 'إزالة')}</span>
                              </button>
                            </div>
                          )}
                        </div>

                        {/* BACK ID (Only for CNIE) */}
                        {scanDocChoice === 'cin' && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                            <div
                              className="upload-dropzone"
                              style={{
                                padding: '16px 12px',
                                borderColor: idBackDataUrl ? '#16a34a' : undefined,
                                background: idBackDataUrl ? 'rgba(22,163,74,0.05)' : 'var(--bg-subtle)',
                                display: 'flex',
                                flexDirection: 'column',
                                alignItems: 'center',
                                gap: 8,
                              }}
                            >
                              {idBackDataUrl && idBackDataUrl.startsWith('data:image/') ? (
                                <img src={idBackDataUrl} alt="Back ID" style={{ width: '100%', height: 108, objectFit: 'cover', borderRadius: 8 }} />
                              ) : (
                                <FileCheck2 size={24} color={idBackDataUrl ? '#16a34a' : 'var(--accent)'} />
                              )}
                              <div style={{ fontWeight: 700, fontSize: 12.8, textAlign: 'center' }}>
                                {idBackName || tx('3. Verso CNIE *', '3. Back side CNIE *', '3. الوجه الخلفي للبطاقة *')}
                              </div>
                              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'center' }}>
                                <label className="btn btn-primary btn-sm" style={{ cursor: 'pointer', fontSize: 12 }}>
                                  <Camera size={12} />
                                  <span>{tx('Prendre photo', 'Camera', 'التقاط صورة')}</span>
                                  <input
                                    type="file"
                                    accept="image/*"
                                    capture="environment"
                                    style={{ display: 'none' }}
                                    onChange={(e) => void handleFileUpload('back', e)}
                                  />
                                </label>
                                <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer', fontSize: 12 }}>
                                  <UploadCloud size={12} />
                                  <span>{tx('Fichier', 'File', 'ملف')}</span>
                                  <input
                                    type="file"
                                    accept="image/png,image/jpeg,image/webp,application/pdf,.jpg,.jpeg,.png,.webp,.pdf"
                                    style={{ display: 'none' }}
                                    onChange={(e) => void handleFileUpload('back', e)}
                                  />
                                </label>
                              </div>
                            </div>
                            {idBackDataUrl && (
                              <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                                {idBackDataUrl.startsWith('data:image/') && (
                                  <button
                                    type="button"
                                    className="btn btn-ghost btn-sm"
                                    style={{ fontSize: 11.5 }}
                                    onClick={() => void rotateDataUrl90(idBackDataUrl).then(setIdBackDataUrl)}
                                    title={tx('Pivoter 90°', 'Rotate 90°', 'تدوير 90°')}
                                  >
                                    <RotateCw size={12} /> <span>{tx('Pivoter', 'Rotate', 'تدوير')}</span>
                                  </button>
                                )}
                                <button type="button" className="btn btn-ghost btn-sm" style={{ fontSize: 11.5 }} onClick={() => { setIdBackDataUrl(''); setIdBackName(''); }}>
                                  <X size={12} /> <span>{tx('Retirer', 'Remove', 'إزالة')}</span>
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      {uploadError && <div className="auth-error-banner">{uploadError}</div>}
                      {kycError && <div className="auth-error-banner">{kycError}</div>}

                      {idDocDataUrl && (scanDocChoice === 'passport' || idBackDataUrl) && !kycScanning && (
                        <div style={{ fontSize: 11.4, color: 'var(--text-muted)', textAlign: 'center' }}>
                          {tx('Taille optimisée', 'Optimized size', 'الحجم المحسَّن')}:{' '}
                          <strong dir="ltr">
                            {Math.round(
                              (estimateDataUrlBytes(idDocDataUrl) +
                                (scanDocChoice === 'cin' && idBackDataUrl ? estimateDataUrlBytes(idBackDataUrl) : 0)) /
                                1024
                            )}{' '}
                            KB
                          </strong>{' '}
                          · {tx('envoi rapide sécurisé', 'fast secure upload', 'رفع سريع وآمن')}
                        </div>
                      )}

                      {scanDocChoice === 'cin' && idDocDataUrl && !idBackDataUrl && (
                        <div style={{ fontSize: 11.8, color: '#b45309', textAlign: 'center', fontWeight: 600 }}>
                          {tx('Ajoutez également le verso de votre CNIE pour continuer.', 'Also attach the back side of your CNIE to continue.', 'أضف أيضًا الوجه الخلفي للبطاقة الوطنية للمتابعة.')}
                        </div>
                      )}

                      <button
                        type="button"
                        className="btn btn-primary btn-lg"
                        disabled={!idDocDataUrl || (scanDocChoice === 'cin' && !idBackDataUrl) || kycScanning}
                        onClick={() => void scanDocuments()}
                      >
                        {kycScanning ? (
                          <>
                            <RefreshCw size={15} className="spin" />
                            <span>
                              {scanPhase === 0
                                ? tx('Envoi sécurisé...', 'Uploading securely...', 'جارٍ الإرسال الآمن...')
                                : tx('Archivage dans ID Analyzer...', 'Archiving in ID Analyzer...', 'جارٍ الحفظ في ID Analyzer...')}
                            </span>
                          </>
                        ) : (
                          <>
                            <ShieldCheck size={16} />
                            <span>
                              {scanDocChoice === 'passport'
                                ? tx('Enregistrer mon Passeport', 'Save Passport', 'حفظ جواز السفر')
                                : tx('Enregistrer ma CNIE', 'Save CNIE', 'حفظ البطاقة الوطنية')}
                            </span>
                          </>
                        )}
                      </button>
                    </>
                  )}
                </div>
              ) : (
                <>
                  <div className="form-grid">
                    <div className="form-field">
                      <label>{tx('Type de pièce *', 'ID Type *', 'نوع الوثيقة *')}</label>
                      <select className="select" value={idType} onChange={(e) => setIdType(e.target.value as 'cin' | 'passport' | 'rc')}>
                        <option value="cin">{tx('CIN (Carte Nationale)', 'CIN (National ID)', 'البطاقة الوطنية (CNIE)')}</option>
                        <option value="passport">{tx('Passeport', 'Passport', 'جواز السفر')}</option>
                        <option value="rc">RC</option>
                      </select>
                    </div>
                    <div className="form-field">
                      <label>{tx('Numéro CIN / Passeport *', 'ID Number *', 'رقم البطاقة / الجواز *')}</label>
                      <input className="input mono" placeholder="Ex: EE482910" value={idNumber} onChange={(e) => setIdNumber(e.target.value)} />
                    </div>
                  </div>
                  <label className="upload-dropzone">
                    <input type="file" accept="image/png,image/jpeg,image/webp,application/pdf" style={{ display: 'none' }} onChange={(e) => void handleFileUpload('front', e)} />
                    <UploadCloud size={26} color="var(--accent)" />
                    <div style={{ fontWeight: 700, marginTop: 8 }}>{idDocName || tx('Importer votre CIN ou Passeport', 'Upload CIN or Passport', 'رفع البطاقة الوطنية أو جواز السفر')}</div>
                  </label>
                  {uploadError && <div className="auth-error-banner">{uploadError}</div>}
                </>
              )}

              {!canProceedFromKyc && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, fontSize: 12, color: kycDeclined ? '#991b1b' : '#b45309', fontWeight: 600, textAlign: 'center' }}>
                  <Lock size={13} />
                  <span>
                    {kycDeclined
                      ? tx(
                          'Documents refusés — envoyez de nouvelles photos pour débloquer la signature.',
                          'Documents rejected — upload new photos to unlock signing.',
                          'تم رفض الوثائق — أرسل صورًا جديدة لفتح خطوة التوقيع.'
                        )
                      : kycReview
                        ? tx(
                            'Nous vérifions vos documents — vous recevrez un message dès acceptation pour signer.',
                            'We are reviewing your documents — we will message you once accepted to sign.',
                            'نحن نراجع وثائقك — سنراسلك فور القبول لإتمام التوقيع.'
                          )
                        : tx(
                            'Scannez votre CNIE ou Passeport — la signature s’ouvrira dès acceptation par l’hôte.',
                            'Scan your ID or Passport — signing unlocks once accepted by the host.',
                            'صوّر بطاقتك الوطنية أو جواز سفرك — سيُفتح التوقيع فور موافقة المضيف.'
                          )}
                  </span>
                </div>
              )}

              <div className="contract-nav-actions" style={{ marginTop: 4 }}>
                <button type="button" className="btn btn-secondary btn-back" onClick={() => setStep(2)}>
                  {tx('← Retour', '← Back', '→ رجوع')}
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-next"
                  disabled={!canProceedFromKyc}
                  onClick={() => {
                    void persistProgress(4);
                    setStep(4);
                  }}
                >
                  {tx('Signature →', 'Signature →', 'التوقيع ←')}
                </button>
              </div>
            </div>
          )}

          {/* STEP 4 — ELECTRONIC SIGNATURE (Paint-Box Saved Pad) */}
          {step === 4 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 15 }}>
              <div>
                <h1 className="contract-step-title">{tx('Signature électronique', 'Electronic Signature', 'التوقيع الإلكتروني')}</h1>
                <p className="contract-step-subtitle">
                  {tx(
                    'Dessinez votre signature ci-dessous comme sur papier. Elle est sauvegardée automatiquement.',
                    'Draw your signature below like on paper. It is saved automatically.',
                    'ارسم توقيعك أدناه كما تفعل على الورق. يتم حفظه تلقائيًا.'
                  )}
                </p>
              </div>

              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {hasRules && <span className="badge badge-success">✓ {rules.length} {tx('règles acceptées', 'rules accepted', 'قاعدة موافق عليها')}</span>}
                <span className="badge badge-success">✓ {fullName}</span>
                {(kycApproved || contract.kycStatus === 'review') && (
                  <span className="badge badge-success">
                    ✓ {kycApproved
                      ? tx('Identité validée', 'ID approved', 'تم تأكيد الهوية')
                      : tx('Scan enregistré (revue hôte)', 'ID scan saved (host review)', 'تم حفظ الوثيقة (مراجعة المضيف)')}
                  </span>
                )}
              </div>

              <SignaturePaintPad
                fr={fr}
                language={lang}
                initialDataUrl={sigDataUrl}
                onChange={(dataUrl, hasInkNow) => {
                  setSigDataUrl(dataUrl);
                  setHasStroke(hasInkNow);
                }}
                onSaveDraft={saveSignatureDraft}
              />

              <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, fontSize: 12.6, lineHeight: 1.5, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={finalConfirm}
                  onChange={(e) => setFinalConfirm(e.target.checked)}
                  style={{ marginTop: 3, width: 16, height: 16 }}
                />
                <span>
                  {tx(
                    `Je confirme signer ce contrat au nom de « ${fullName} » et m’engage à respecter l’ensemble des règles sélectionnées.`,
                    `I confirm signing this agreement as "${fullName}" and agree to comply with all selected house rules.`,
                    `أؤكد توقيع هذا العقد باسم «${fullName}» وألتزم باحترام جميع قواعد الإقامة المحددة.`
                  )}
                </span>
              </label>

              {submitError && <div className="auth-error-banner">{submitError}</div>}

              <div className="contract-nav-actions">
                <button type="button" className="btn btn-secondary btn-back" onClick={() => setStep(3)}>
                  {tx('← Retour', '← Back', '→ رجوع')}
                </button>
                <button type="button" className="btn btn-primary btn-lg btn-next" disabled={!hasStroke || !finalConfirm || submitting} onClick={() => void handleSign()}>
                  <FileSignature size={16} />
                  <span>
                    {submitting
                      ? tx('Signature...', 'Signing...', 'جارٍ التوقيع...')
                      : tx('Valider & Signer', 'Sign Contract', 'تأكيد وتوقيع العقد')}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>
      </section>
    </main>
  );
};
