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
  Globe,
  Loader2,
  Lock,
  MapPin,
  Printer,
  RefreshCw,
  RotateCw,
  ShieldCheck,
  UploadCloud,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import type { ClientContract, CoGuestInfo, KycIssue, Language } from '../types';
import { DATA_PROTECTION_NOTICE } from '../data/houseRules';
import { formatDate, formatMoney } from '../utils/currency';
import { estimateDataUrlBytes, readAndOptimizeIdFile, rotateDataUrl90 } from '../utils/imageCompress';
import { resolvePropertyImage } from '../utils/propertyAssets';
import { LegalContractDocument } from './LegalContractDocument';
import { MenzilLogo } from './MenzilLogo';
import { SignaturePaintPad } from './SignaturePaintPad';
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

const ISSUE_FIELD_LABELS: Record<KycIssue['field'], { fr: string; en: string }> = {
  name: { fr: 'Nom / Prénom', en: 'Name mismatch' },
  dob: { fr: 'Date de naissance', en: 'Date of birth' },
  expiry: { fr: 'Pièce expirée', en: 'Expired ID' },
  photo: { fr: 'Qualité photo', en: 'Photo quality' },
  back: { fr: 'Verso requis', en: 'Back side needed' },
  face: { fr: 'Selfie / Visage', en: 'Selfie / Face' },
  document: { fr: 'Document', en: 'Document check' },
  system: { fr: 'Système', en: 'System' },
};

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
  const [lang, setLang] = useState<Language>(initialLanguage);
  const fr = lang === 'fr';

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
  const [privacyConsent, setPrivacyConsent] = useState(false);
  const [savingIdentity, setSavingIdentity] = useState(false);
  const [identityError, setIdentityError] = useState<string | null>(null);

  // Step 3: KYC (File upload + auto-scan OR Embedded DocuPass camera)
  const [kycMode, setKycMode] = useState<'upload' | 'camera'>('camera');
  const [idType, setIdType] = useState<'cin' | 'passport' | 'rc'>('cin');
  const [idNumber, setIdNumber] = useState('');
  const [idDocDataUrl, setIdDocDataUrl] = useState('');
  const [idDocName, setIdDocName] = useState('');
  const [idBackDataUrl, setIdBackDataUrl] = useState('');
  const [idBackName, setIdBackName] = useState('');
  const [faceDataUrl, setFaceDataUrl] = useState('');
  const [faceName, setFaceName] = useState('');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [kycLoading, setKycLoading] = useState(false);
  const [kycScanning, setKycScanning] = useState(false);
  const [scanPhase, setScanPhase] = useState<0 | 1 | 2>(0);
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const [kycSyncing, setKycSyncing] = useState(false);
  const [kycError, setKycError] = useState<string | null>(null);
  const [kycIssues, setKycIssues] = useState<KycIssue[]>([]);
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
              ? initialLanguage === 'fr'
                ? 'Ce lien de contrat a expiré. Merci de contacter MarrakechHost Concierge.'
                : 'This contract link has expired. Please contact MarrakechHost Concierge.'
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
          Array.from({ length: extraSlots }, (_, idx) => ({
            fullName: savedCo[idx]?.fullName || '',
            nationality: savedCo[idx]?.nationality || '',
            dob: savedCo[idx]?.dob || '',
            idType: savedCo[idx]?.idType === 'passport' ? 'passport' : 'cin',
            idNumber: savedCo[idx]?.idNumber || '',
            archivedAt: savedCo[idx]?.archivedAt,
          }))
        );
        setRulesAccepted(Boolean(c.houseRulesAccepted));
        setPrivacyConsent(Boolean(c.privacyConsentAccepted));
        if (c.kycMode === 'camera' || c.kycMode === 'upload') {
          setKycMode(c.kycMode);
        }
        if (Array.isArray(c.kycIssues) && c.kycIssues.length > 0) {
          setKycIssues(c.kycIssues);
        }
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
    if (step !== 3 || !contract?.kycReference || contract.kycStatus !== 'pending') return;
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
          if (!active) return;
          if (data.contract) {
            const updated = data.contract as ClientContract;
            setContract(updated);
            if (updated.kycDocType === 'passport' || updated.kycDocType === 'cin' || updated.kycDocType === 'rc') {
              setIdType(updated.kycDocType);
            }
            if (updated.kycDocNumberMasked) {
              setIdNumber((prev) => prev.trim() ? prev : (updated.kycDocNumberMasked || ''));
            }
          }
          if (Array.isArray(data.issues) && data.issues.length > 0) {
            setKycIssues(data.issues as KycIssue[]);
          }
        })
        .catch(() => {
          // Silent background polling ignores transient network hiccups
        });
    };
    const timer = window.setInterval(runSync, 6000);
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
  }, [step, contract?.kycReference, contract?.kycStatus, token]);

  // Free DB-only auto-poll while waiting for Admin manual KYC approval (0 ID Analyzer credits!)
  useEffect(() => {
    if (step !== 3 || (contract?.kycStatus !== 'review' && contract?.kycStatus !== 'declined')) return;
    let active = true;
    const timer = window.setInterval(() => {
      void fetch(`/api/onboarding?contract=${encodeURIComponent(token)}`, {
        method: 'GET',
        credentials: 'same-origin',
      })
        .then(async (res) => {
          if (!res.ok || !active) return;
          const data = await res.json().catch(() => ({}));
          if (!active || !data.contract) return;
          const updated = data.contract as ClientContract;
          if (updated.kycStatus === 'approved') {
            setContract(updated);
            setKycIssues([]);
            setKycRetryOpen(false);
            setKycError(null);
          } else if (updated.kycStatus !== contract.kycStatus) {
            setContract(updated);
          }
        })
        .catch(() => {
          // Silent background check
        });
    }, 6000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [step, contract?.kycStatus, token]);

  const startKycSession = async (forceNew = false) => {
    if (!contract || kycLoading) return;
    setKycLoading(true);
    setIframeLoaded(false);
    setKycError(null);
    setKycIssues([]);
    const payloadStr = JSON.stringify({
      kind: 'kyc.start',
      token,
      fullName,
      dob,
      phone: phone.trim(),
      language: lang,
      forceNew,
    });
    try {
      let res: Response | null = null;
      let lastErr: unknown = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        const controller = new AbortController();
        const timeoutId = window.setTimeout(() => controller.abort(), 24_000);
        try {
          res = await fetch('/api/onboarding', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: payloadStr,
            signal: controller.signal,
          });
          if ((res.status === 500 || res.status === 502 || res.status === 503) && attempt === 0) {
            await new Promise((r) => window.setTimeout(r, 650));
            continue;
          }
          break;
        } catch (err) {
          lastErr = err;
          if (attempt === 0) {
            await new Promise((r) => window.setTimeout(r, 650));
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
        setKycError(
          data.message ||
            (fr
              ? 'La session caméra est temporairement indisponible. Utilisez « Importer un fichier ».'
              : 'Camera verification is temporarily unavailable. Please use "Upload document".')
        );
        return;
      }
      if (data.contract) {
        applyKycContractUpdate(data.contract as ClientContract);
      }
    } catch {
      setKycError(
        fr
          ? 'Erreur réseau lors de l’ouverture de la vérification sécurisée. Réessayez.'
          : 'Network error starting secure verification. Please retry.'
      );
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
        const updated = data.contract as ClientContract;
        applyKycContractUpdate(updated);
        if (Array.isArray(data.issues) && data.issues.length > 0) {
          setKycIssues(data.issues as KycIssue[]);
        }
        if (!silent && updated.kycStatus === 'pending' && !data.docupassCompleted) {
          const attempts = Number(data.intermediateCount ?? 0);
          setKycError(
            fr
              ? attempts > 0
                ? 'Vérification toujours en attente côté ID Analyzer : terminez toutes les étapes (selfie + Terminer), puis actualisez.'
                : 'ID Analyzer indique toujours « en attente ». Terminez le parcours dans la caméra (ou cliquez « Plein écran ») puis actualisez.'
              : attempts > 0
                ? 'ID Analyzer is still waiting: finish all steps (selfie + Finish), then refresh.'
                : 'ID Analyzer still reports pending. Complete the verification flow, then tap Refresh.'
          );
        }
      } else if (!silent && !res.ok) {
        setKycError(data.message || (fr ? 'Impossible d’actualiser le statut.' : 'Could not refresh status.'));
      }
    } catch {
      if (!silent) setKycError(fr ? 'Erreur réseau.' : 'Network error.');
    } finally {
      if (!silent) setKycSyncing(false);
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
    if (!idDocDataUrl) {
      setKycError(
        fr
          ? 'Veuillez d’abord ajouter la photo recto de votre CNIE ou Passeport.'
          : 'Please attach the front photo of your ID or Passport first.'
      );
      return;
    }
    if (!faceDataUrl) {
      setKycError(
        fr
          ? 'Le selfie est obligatoire. Prenez un selfie ou importez une photo de votre visage.'
          : 'A selfie is required. Take or attach a clear photo of your face.'
      );
      return;
    }
    setKycScanning(true);
    setScanPhase(0);
    setKycError(null);
    setKycIssues([]);
    const phase1Timer = window.setTimeout(() => setScanPhase(1), 2200);
    const phase2Timer = window.setTimeout(() => setScanPhase(2), 6200);
    const payloadStr = JSON.stringify({
      kind: 'kyc.scan',
      token,
      documentFront: idDocDataUrl,
      documentBack: idBackDataUrl || undefined,
      facePhoto: faceDataUrl,
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      dob: dob.trim(),
    });
    if (payloadStr.length > 3.8 * 1024 * 1024) {
      window.clearTimeout(phase1Timer);
      window.clearTimeout(phase2Timer);
      setKycScanning(false);
      setKycError(
        fr
          ? 'Les photos réunies dépassent la limite d’envoi. Reprenez-les directement avec l’appareil photo.'
          : 'Combined photos exceed the upload limit. Please retake directly with your camera.'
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
            fr
              ? 'Les photos sont trop volumineuses. Reprenez-les directement avec l’appareil photo ou retirez le verso.'
              : 'Photos are too large. Retake directly with your camera or remove the back side.'
          );
          return;
        }
        if (res.status === 504 || res.status === 502 || res.status === 503) {
          setKycError(
            data.message ||
              (fr
                ? 'L’analyse a pris trop de temps. Vérifiez votre connexion et réessayez dans un instant.'
                : 'Analysis timed out. Please check your connection and try again shortly.')
          );
          return;
        }
        setKycError(
          data.message ||
            (fr
              ? 'Impossible de lire le document. Vérifiez que la photo est nette et bien éclairée.'
              : 'Could not read document. Make sure the photo is sharp and well-lit.')
        );
        return;
      }
      if (Array.isArray(data.issues)) {
        setKycIssues(data.issues as KycIssue[]);
      }
      if (data.contract) {
        applyKycContractUpdate(data.contract as ClientContract);
        setKycRetryOpen(false);
      }
    } catch {
      setKycError(
        fr
          ? 'La connexion a été coupée pendant l’envoi. Vérifiez votre réseau et réessayez.'
          : 'Connection dropped while uploading. Check your network and retry.'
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
        fr
          ? 'Veuillez saisir votre prénom ET votre nom exactement comme sur votre CNIE ou Passeport.'
          : 'Please enter both your first and last name exactly as shown on your ID or Passport.'
      );
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) {
      setIdentityError(
        fr
          ? 'Veuillez saisir votre date de naissance complète.'
          : 'Please enter your complete date of birth.'
      );
      return;
    }
    if (!privacyConsent) {
      setIdentityError(
        fr
          ? 'Veuillez confirmer la protection de vos données d’identité avant de continuer.'
          : 'Please acknowledge the identity data protection notice before continuing.'
      );
      return;
    }
    const extraNeeded = Math.max(0, (contract.guestsCount ?? 1) - 1);
    const activeCoGuests = coGuests.slice(0, extraNeeded).map((g) => ({
      fullName: g.fullName.trim(),
      nationality: g.nationality.trim(),
      dob: g.dob.trim(),
      idType: g.idType === 'passport' ? 'passport' as const : 'cin' as const,
      idNumber: g.idNumber.trim(),
      ...(g.archivedAt ? { archivedAt: g.archivedAt } : {}),
    }));
    for (let i = 0; i < activeCoGuests.length; i++) {
      const g = activeCoGuests[i];
      if (g.fullName.length < 2 || !g.nationality || !/^\d{4}-\d{2}-\d{2}$/.test(g.dob) || !g.idNumber) {
        setIdentityError(
          fr
            ? `Veuillez compléter les informations de l’accompagnant #${i + 2} (nom complet, nationalité, date de naissance et n° CIN / Passeport).`
            : `Please complete details for accompanying guest #${i + 2} (full name, nationality, DOB, and ID/Passport number).`
        );
        return;
      }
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
          coGuests: activeCoGuests,
          houseRulesAccepted: rulesAccepted,
          privacyConsentAccepted: privacyConsent,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setIdentityError(
          data.message ||
            (fr ? 'Impossible d’enregistrer vos informations.' : 'Could not save your details.')
        );
        return;
      }
      const nextContract = (data.contract as ClientContract) || contract;
      if (data.contract) {
        applyKycContractUpdate(nextContract);
      }
      setKycIssues([]);
      setKycError(null);
      setStep(3);
      // Automatically prepare the secured DocuPass session only if user already picked camera mode
      if (nextContract.kycConfigured && kycMode === 'camera' && !nextContract.kycUrl) {
        void startKycSession(false);
      }
    } catch {
      setIdentityError(fr ? 'Erreur réseau. Veuillez réessayer.' : 'Network error. Please retry.');
    } finally {
      setSavingIdentity(false);
    }
  };

  const handleFileUpload = async (
    slot: 'front' | 'back' | 'face',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    setUploadError(null);
    setKycError(null);
    setKycIssues([]);
    const file = e.target.files?.[0];
    if (!file) return;
    if (slot === 'face' && (file.type || '').toLowerCase() === 'application/pdf') {
      setUploadError(
        fr ? 'Le selfie doit être une image (JPG, PNG ou WEBP).' : 'Selfie must be an image (JPG, PNG, or WEBP).'
      );
      e.target.value = '';
      return;
    }
    try {
      const optimized = await readAndOptimizeIdFile(file, {
        isSelfie: slot === 'face',
      });
      if (slot === 'front') {
        setIdDocName(file.name);
        setIdDocDataUrl(optimized);
      } else if (slot === 'back') {
        setIdBackName(file.name);
        setIdBackDataUrl(optimized);
      } else {
        setFaceName(file.name);
        setFaceDataUrl(optimized);
      }
      // Refresh HTTP/2 socket & warm Lambda container after returning from the phone camera app
      void fetch('/api/onboarding?ping=1', { method: 'GET', credentials: 'same-origin' }).catch(() => {});
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      setUploadError(
        code === 'heic_unsupported'
          ? fr
            ? 'Format iPhone HEIC non pris en charge. Utilisez le bouton « Photo » / « Selfie » ou enregistrez en JPG.'
            : 'iPhone HEIC format is not supported. Use the Camera button or convert to JPG.'
          : code === 'unsupported_type'
            ? fr
              ? 'Format non accepté. Choisissez une photo JPG, PNG, WEBP ou un PDF.'
              : 'Unsupported format. Please select JPG, PNG, WEBP, or PDF.'
            : code === 'pdf_too_large'
              ? fr
                ? 'Ce PDF dépasse 3 Mo. Essayez une photo directe ou un PDF plus léger.'
                : 'PDF exceeds 3 MB. Try a direct photo or smaller PDF.'
              : fr
                ? 'Impossible de lire ce fichier (max 20 Mo).'
                : 'Could not read this file (max 20 MB).'
      );
      e.target.value = '';
    }
  };

  const handleCoGuestScan = async (
    guestIndex: number,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !contract) return;

    setCoScanErr((prev) => ({ ...prev, [guestIndex]: '' }));
    setCoScanMsg((prev) => ({ ...prev, [guestIndex]: '' }));
    setCoScanBusy((prev) => ({ ...prev, [guestIndex]: true }));
    try {
      const optimized = await readAndOptimizeIdFile(file, { isSelfie: false });
      const res = await fetch('/api/onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          kind: 'kyc.co_guest_scan',
          token,
          guestIndex,
          documentFront: optimized,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCoScanErr((prev) => ({
          ...prev,
          [guestIndex]:
            (typeof data.message === 'string' && data.message) ||
            (fr ? 'Impossible d’analyser la pièce. Vous pouvez saisir manuellement.' : 'Could not scan document. You can fill fields manually.'),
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
                fullName: ext.fullName || item.fullName,
                nationality: ext.nationality || item.nationality,
                dob: ext.dob || item.dob,
                idType: ext.idNumberMasked || ext.fullName ? (ext.idType === 'passport' ? 'passport' : 'cin') : item.idType,
                idNumber: ext.idNumberMasked || item.idNumber,
                archivedAt: ext.archivedAt || new Date().toISOString(),
              }
            : item
        )
      );
      if (data.contract) {
        setContract(data.contract as ClientContract);
      }
      setCoScanMsg((prev) => ({
        ...prev,
        [guestIndex]:
          found > 0
            ? fr
              ? `Archivé dans ID Analyzer (sans selfie) · ${found} champ(s) pré-rempli(s). Vérifiez avant de continuer.`
              : `Archived in ID Analyzer (no selfie) · ${found} field(s) auto-filled. Please verify.`
            : fr
              ? 'Archivé dans ID Analyzer (sans selfie). Complétez les champs manuellement.'
              : 'Archived in ID Analyzer (no selfie). Please complete fields manually.',
      }));
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      setCoScanErr((prev) => ({
        ...prev,
        [guestIndex]:
          code === 'heic_unsupported'
            ? fr
              ? 'Format HEIC non pris en charge — utilisez « Photo caméra » ou un JPG.'
              : 'HEIC not supported — use Camera or JPG.'
            : code === 'unsupported_type'
              ? fr
                ? 'Format non accepté (JPG, PNG, WEBP ou PDF).'
                : 'Unsupported format (JPG, PNG, WEBP, or PDF).'
              : code === 'pdf_too_large'
                ? fr
                  ? 'PDF trop volumineux (max 3 Mo).'
                  : 'PDF exceeds 3 MB.'
                : fr
                  ? 'Erreur réseau — réessayez ou saisissez manuellement.'
                  : 'Network error — retry or fill manually.',
      }));
    } finally {
      setCoScanBusy((prev) => ({ ...prev, [guestIndex]: false }));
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
              error: fr
                ? 'Trop de tentatives — patientez quelques secondes'
                : 'Too many requests — wait a few seconds',
            };
          }
          return {
            ok: false,
            error:
              (typeof data.message === 'string' && data.message) ||
              (fr ? 'Erreur de sauvegarde — réessayez' : 'Save failed — retry'),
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
          error: fr
            ? 'Connexion interrompue — gardée sur cet appareil'
            : 'Connection lost — kept on this device',
        };
      }
    }
    return { ok: false, error: fr ? 'Erreur de sauvegarde — réessayez' : 'Save failed — retry' };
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
      setStep(5);
    } catch {
      setSubmitError(fr ? 'Erreur réseau. Veuillez réessayer.' : 'Network error. Please retry.');
    } finally {
      setDeclining(false);
    }
  };

  const handleSign = async () => {
    if (!sigDataUrl || !hasStroke || !finalConfirm || submitting || !contract) return;
    if (contract.kycConfigured && contract.kycStatus !== 'approved') {
      setSubmitError(
        fr
          ? 'La vérification complète d’identité (KYC approuvé) est obligatoire avant de signer.'
          : 'Full approved identity verification (KYC) is required before signing.'
      );
      setStep(3);
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    const kycCleared = contract.kycStatus === 'approved';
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
      try {
        window.sessionStorage.removeItem(draftKey);
        window.localStorage.removeItem(sigStorageKey);
      } catch {
        // ignore
      }
      setStep(5);
    } catch {
      setSubmitError(fr ? 'Erreur réseau. Veuillez réessayer.' : 'Network error. Please retry.');
    } finally {
      setSubmitting(false);
    }
  };

  const switchToCameraMode = () => {
    setKycMode('camera');
    setKycError(null);
    setKycIssues([]);
    if (contract && contract.kycConfigured && !contract.kycUrl && contract.kycStatus !== 'approved') {
      // kyc.start saves kyc_mode='camera' atomically — avoid a parallel persistProgress race that could overwrite kycUrl
      void startKycSession(false);
    } else {
      void persistProgress(3, { kycMode: 'camera' });
    }
  };

  if (loading) {
    return (
      <div className="onboarding-page">
        <div className="onboarding-card" style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)' }}>
          {fr ? 'Chargement sécurisé du contrat MarrakechHost...' : 'Loading secure MarrakechHost contract...'}
        </div>
      </div>
    );
  }

  if (loadError || !contract) {
    return (
      <div className="onboarding-page">
        <div className="onboarding-card" style={{ padding: 36, textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
          <AlertTriangle size={36} color="#e00b41" />
          <h2 style={{ margin: 0 }}>{fr ? 'Lien de contrat indisponible' : 'Contract link unavailable'}</h2>
          <p style={{ color: 'var(--text-secondary)', margin: 0, maxWidth: 420 }}>{loadError}</p>
          <button type="button" className="btn btn-primary" onClick={onExit}>
            {fr ? 'Retour à MarrakechHost' : 'Back to MarrakechHost'}
          </button>
        </div>
      </div>
    );
  }

  const rules = contract.houseRules ?? [];
  const hasRules = rules.length > 0 || Boolean(contract.customHouseRules?.trim());
  const canProceedStep1 = !hasRules || rulesAccepted;
  const kycApproved = contract.kycStatus === 'approved';
  const kycReview = contract.kycStatus === 'review' || contract.kycStatus === 'declined';
  const canProceedFromKyc = contract.kycConfigured
    ? kycApproved
    : idNumber.trim().length >= 3 && Boolean(idDocDataUrl || contract.hasGuestIdDoc);

  const coverImage = property?.imageUrl || fallbackPhoto;
  const stepsMeta = [
    { num: 1, label: fr ? 'Contrat & Règlement' : 'Contract & Rules', shortLabel: fr ? 'Règles' : 'Rules' },
    { num: 2, label: fr ? 'Vos informations' : 'Your exact details', shortLabel: fr ? 'Infos' : 'Details' },
    { num: 3, label: fr ? 'Vérification KYC' : 'ID Verification', shortLabel: 'KYC' },
    { num: 4, label: fr ? 'Signature' : 'e-Signature', shortLabel: fr ? 'Signer' : 'Sign' },
  ];

  // COMPLETED / SIGNED / DECLINED / CANCELLED — Clean printable A4 view
  if (step === 5) {
    return (
      <div className="onboarding-page">
        {isPreview && (
          <div className="onboarding-preview-bar no-print">
            <span>{fr ? 'Aperçu administrateur' : 'Admin preview'}</span>
            <button type="button" className="btn btn-secondary btn-sm" onClick={onExit}>
              <ArrowLeft size={13} />
              <span>{fr ? 'Fermer' : 'Close'}</span>
            </button>
          </div>
        )}
        <div className="onboarding-card printable-document" style={{ maxWidth: 880 }}>
          <div className="onboarding-header no-print">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
              <MenzilLogo size="sm" />
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setLang(fr ? 'en' : 'fr')}>
                  <Globe size={13} />
                  <span>{fr ? 'EN' : 'FR'}</span>
                </button>
                <span className="badge badge-success">
                  <Lock size={11} />
                  <span>{fr ? 'Sécurisé' : 'Secure'}</span>
                </span>
              </div>
            </div>
            <h1 style={{ fontSize: 24, margin: '14px 0 4px', letterSpacing: '-0.025em' }}>
              {contract.status === 'signed'
                ? fr ? 'Contrat signé & validé !' : 'Contract signed & verified!'
                : contract.status === 'declined'
                  ? fr ? 'Règlement intérieur refusé' : 'House rules declined'
                  : fr ? 'Contrat clôturé' : 'Contract closed'}
            </h1>
            <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-secondary)' }}>
              {contract.status === 'signed'
                ? fr
                  ? 'Merci ! Votre règlement accepté, votre identité vérifiée et votre signature sont enregistrés.'
                  : 'Thank you! Your accepted rules, verified identity, and signature have been securely saved.'
                : contract.status === 'declined'
                  ? fr
                    ? 'Sans acceptation du règlement intérieur, MarrakechHost ne peut malheureusement pas vous héberger.'
                    : 'Without accepting the house rules, MarrakechHost cannot host this stay.'
                  : fr
                    ? 'Ce contrat a été annulé par MarrakechHost.'
                    : 'This contract has been cancelled by MarrakechHost.'}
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
                      {fr
                        ? 'Merci ! Voici l’adresse exacte & le lien Google Maps'
                        : 'Thank you! Here is the exact address & Google Maps link'}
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
                        <span>{fr ? 'Ouvrir dans Google Maps' : 'Open in Google Maps'}</span>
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
                  <span>{fr ? 'Télécharger PDF joint' : 'Download Attachment'}</span>
                </a>
              )}
              {(contract.status === 'signed' || contract.status === 'declined') && (
                <button type="button" className="btn btn-secondary" onClick={() => window.print()}>
                  <Printer size={14} />
                  <span>{fr ? 'Imprimer / Enregistrer PDF' : 'Print / Save PDF'}</span>
                </button>
              )}
              <button type="button" className="btn btn-primary" onClick={onExit}>
                {fr ? 'Retour à MarrakechHost' : 'Return to MarrakechHost'}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // FULL-SCREEN SPLIT LAYOUT (Matches /login & /register!)
  return (
    <main className="contract-page-shell">
      {/* LEFT PANEL — Full-height rounded property card + live vertical stepper */}
      <aside className="contract-page-left no-print">
        <div className="contract-page-photo-frame">
          <img src={coverImage} alt={property?.name || 'MarrakechHost Stay'} className="contract-page-photo" />
          <div className="contract-page-scrim" />

          <div className="contract-page-left-top">
            <MenzilLogo variant="white" size="md" />
            <span className="contract-price-pill" style={{ fontSize: 11.5 }}>
              <Lock size={11} style={{ verticalAlign: '-1px', marginRight: 5 }} />
              {fr ? 'Contrat officiel' : 'Official stay'}
            </span>
          </div>

          <div className="contract-page-left-bottom">
            <div className="contract-prop-meta">
              <div className="contract-prop-loc">
                <MapPin size={12} />
                <span>
                  {property?.neighborhood ? `${property.neighborhood} · ` : ''}
                  {property?.city || 'Marrakech'}
                </span>
              </div>
              <h2 className="contract-prop-title">
                {contract.propertyName || property?.name || contract.title}
              </h2>
              {(contract.startDate || contract.endDate) && (
                <div className="contract-prop-dates">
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
                <span className="contract-price-pill num">
                  {formatMoney(contract.rentMad, 'MAD', lang)}
                </span>
                {contract.depositMad > 0 && (
                  <span className="contract-price-pill num">
                    {fr ? 'Caution' : 'Deposit'}: {formatMoney(contract.depositMad, 'MAD', lang)}
                  </span>
                )}
              </div>
            </div>

            <nav className="contract-v-stepper" aria-label="Contract steps">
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
                    style={{ background: 'none', border: 'none', padding: '2px 0', cursor: unlocked ? 'pointer' : 'default', textAlign: 'left' }}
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
                {fr
                  ? 'Données protégées (Loi 09-08) · Aucune image brute stockée sur MarrakechHost'
                  : 'Protected data (Law 09-08) · Zero raw ID photos stored on MarrakechHost'}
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
                <ArrowLeft size={13} />
                <span>{fr ? 'Fermer aperçu' : 'Exit preview'}</span>
              </button>
            )}
            <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-muted)' }}>
              {fr ? `Étape ${step} sur 4` : `Step ${step} of 4`}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setLang(fr ? 'en' : 'fr')}>
              <Globe size={13} />
              <span>{fr ? 'EN' : 'FR'}</span>
            </button>
            <span className="badge badge-success">
              <Lock size={11} />
              <span>{fr ? 'Sécurisé' : 'Secure'}</span>
            </span>
          </div>
        </header>

        <div className="contract-page-body">
          {/* Compact Mobile Stepper */}
          <div className="contract-mobile-stepper no-print" role="navigation" aria-label={fr ? 'Étapes du contrat' : 'Contract steps'}>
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
                  {fr
                    ? 'Lisez le règlement intérieur et confirmez votre accord pour passer à l’identification.'
                    : 'Review the house rules and confirm your acceptance to proceed.'}
                </p>
                <div style={{ marginTop: 8, display: 'inline-flex', alignItems: 'center', gap: 6, padding: '4px 11px', borderRadius: 999, background: 'rgba(255, 56, 92, 0.08)', color: '#d70466', fontSize: 12, fontWeight: 700 }}>
                  <Users size={13} />
                  <span>
                    {fr
                      ? `Voyageurs autorisés : ${Math.max(1, contract.guestsCount ?? 1)} personne(s) maximum`
                      : `Allowed guests: ${Math.max(1, contract.guestsCount ?? 1)} guest(s) maximum`}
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
                  <span>{contract.documentName || (fr ? 'Télécharger le contrat PDF' : 'Download contract PDF')}</span>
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
                    lineHeight: 1.52,
                    maxHeight: 165,
                    overflowY: 'auto',
                  }}
                >
                  {contract.termsText}
                </div>
              )}

              {hasRules && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                    <h2 style={{ margin: 0, fontSize: 15.5, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 7 }}>
                      <ShieldCheck size={17} color="#FF385C" />
                      <span>{fr ? 'Règlement intérieur obligatoire' : 'Mandatory House Rules'}</span>
                    </h2>
                    <span className="badge badge-warning">
                      {rules.length + (contract.customHouseRules?.trim() ? 1 : 0)} {fr ? 'à valider' : 'required'}
                    </span>
                  </div>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                      gap: 8,
                    }}
                  >
                    {rules.map((rule) => (
                      <div key={rule.id} className={`pro-rule-card-view ${rule.critical ? 'critical' : ''}`}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <strong style={{ fontSize: 12.8 }}>{fr ? rule.titleFr : rule.titleEn}</strong>
                          {rule.critical && (
                            <span className="pro-rule-chip-critical">{fr ? 'Important' : 'Required'}</span>
                          )}
                        </div>
                        <span style={{ fontSize: 11.8, color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                          {fr ? rule.textFr : rule.textEn}
                        </span>
                      </div>
                    ))}
                  </div>

                  {contract.customHouseRules?.trim() && (
                    <div className="pro-rule-card-view critical">
                      <strong style={{ fontSize: 12.8 }}>
                        {fr ? 'Consignes particulières de ce séjour' : 'Specific rules for this stay'}
                      </strong>
                      <span style={{ fontSize: 12.2, whiteSpace: 'pre-wrap', lineHeight: 1.45 }}>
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
                        ? 'J’ai lu et j’accepte l’intégralité du règlement intérieur ci-dessus. Sans acceptation, MarrakechHost ne pourra pas m’héberger.'
                        : 'I have read and agree to ALL house rules above. Without my acceptance, MarrakechHost cannot host this stay.'}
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
                      style={{ color: '#dc2626', paddingLeft: 0 }}
                      onClick={() => setShowDeclineBox(true)}
                    >
                      <Ban size={13} />
                      <span>{fr ? 'Je n’accepte pas ce règlement intérieur' : 'I do not accept these house rules'}</span>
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
                          {fr
                            ? 'Sans acceptation du règlement, MarrakechHost ne peut pas vous héberger.'
                            : 'Without accepting the house rules, MarrakechHost cannot host this stay.'}
                        </span>
                      </div>
                      <textarea
                        className="input"
                        rows={2}
                        placeholder={fr ? 'Motif optionnel...' : 'Optional reason...'}
                        value={declineReason}
                        onChange={(e) => setDeclineReason(e.target.value)}
                      />
                      {submitError && <div className="auth-error-banner">{submitError}</div>}
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button type="button" className="btn btn-danger-soft btn-sm" disabled={declining} onClick={() => void handleDecline()}>
                          {declining ? '...' : fr ? 'Confirmer le refus' : 'Confirm Refusal'}
                        </button>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowDeclineBox(false)}>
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
                onClick={() => {
                  void persistProgress(2, { houseRulesAccepted: rulesAccepted || !hasRules });
                  setStep(2);
                }}
              >
                {fr ? 'J’accepte — Continuer →' : 'I Accept — Continue →'}
              </button>
            </>
          )}

          {/* STEP 2 — EXACT IDENTITY FORM (First Name, Last Name, Date of Birth) */}
          {step === 2 && (
            <form onSubmit={(e) => void handleSaveIdentity(e)} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div>
                <h1 className="contract-step-title">
                  {fr ? 'Vos informations exactes' : 'Your exact details'}
                </h1>
                <p className="contract-step-subtitle">
                  {fr
                    ? 'Saisissez votre identité officielle telle qu’inscrite sur votre pièce avant la vérification KYC.'
                    : 'Enter your legal details exactly as printed on your ID before verification.'}
                </p>
              </div>

              <div className="contract-kyc-notice">
                <UserCheck size={19} style={{ flexShrink: 0, marginTop: 1, color: '#b45309' }} />
                <div>
                  <strong style={{ display: 'block', marginBottom: 2 }}>
                    {fr
                      ? 'Écrivez exactement comme sur votre CNIE ou Passeport'
                      : 'Match your CNIE or Passport exactly'}
                  </strong>
                  <span>
                    {fr
                      ? 'Votre prénom, nom de famille et date de naissance seront vérifiés automatiquement à l’étape suivante. Une erreur d’orthographe peut retarder la validation.'
                      : 'Your first name, last name, and date of birth are checked automatically in the next step. Typos may delay approval.'}
                  </span>
                </div>
              </div>

              <div className="form-grid">
                <div className="form-field">
                  <label htmlFor="guest-first-name">{fr ? 'Prénom *' : 'First Name *'}</label>
                  <input
                    id="guest-first-name"
                    className="input"
                    required
                    placeholder={fr ? 'Ex : Youssef' : 'e.g. Youssef'}
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    autoComplete="given-name"
                  />
                </div>
                <div className="form-field">
                  <label htmlFor="guest-last-name">{fr ? 'Nom de famille *' : 'Last Name *'}</label>
                  <input
                    id="guest-last-name"
                    className="input"
                    required
                    placeholder={fr ? 'Ex : El Amrani' : 'e.g. El Amrani'}
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    autoComplete="family-name"
                  />
                </div>
                <div className="form-field">
                  <label htmlFor="guest-dob">{fr ? 'Date de naissance *' : 'Date of Birth *'}</label>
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
                  <label htmlFor="guest-phone">{fr ? 'Téléphone WhatsApp' : 'WhatsApp Phone'}</label>
                  <input
                    id="guest-phone"
                    className="input"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    autoComplete="tel"
                  />
                </div>
                <div className="form-field full">
                  <label htmlFor="guest-email">Email</label>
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
                        {fr
                          ? `Accompagnants déclarés (${coGuests.length}) — Fiche de séjour`
                          : `Accompanying Guests (${coGuests.length}) — Guest Registry`}
                      </span>
                    </div>
                    <p style={{ margin: '4px 0 0', fontSize: 11.8, lineHeight: 1.45, color: 'var(--text-muted)' }}>
                      {fr
                        ? 'Optionnel : scannez la photo de la CIN / Passeport (sans selfie) pour archiver dans ID Analyzer et pré-remplir automatiquement la fiche, ou saisissez les informations manuellement (Loi 80-14).'
                        : 'Optional: scan a photo of the ID / Passport (no selfie) to archive in ID Analyzer and auto-fill the form, or type the details manually (Law 80-14).'}
                    </p>
                  </div>

                  {coGuests.map((guest, idx) => (
                    <div
                      key={idx}
                      style={{
                        padding: '11px 12px',
                        borderRadius: 12,
                        border: guest.archivedAt ? '1px solid rgba(16, 185, 129, 0.35)' : '1px solid var(--border-subtle)',
                        background: 'var(--bg-surface)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                        <div style={{ fontSize: 11.5, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', color: '#e00b41' }}>
                          {fr ? `Voyageur #${idx + 2}` : `Guest #${idx + 2}`}
                        </div>
                        {guest.archivedAt && (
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
                            {fr ? 'Archivé · sans selfie' : 'Archived · no selfie'}
                          </span>
                        )}
                      </div>

                      {contract.kycConfigured && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
                            <label
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 6,
                                padding: '6px 11px',
                                borderRadius: 10,
                                border: '1px solid rgba(255, 56, 92, 0.35)',
                                background: 'rgba(255, 56, 92, 0.08)',
                                color: '#e00b41',
                                fontSize: 12,
                                fontWeight: 700,
                                cursor: coScanBusy[idx] ? 'wait' : 'pointer',
                                opacity: coScanBusy[idx] ? 0.65 : 1,
                              }}
                            >
                              {coScanBusy[idx] ? <Loader2 size={13} className="spin" /> : <Camera size={13} />}
                              <span>
                                {coScanBusy[idx]
                                  ? fr
                                    ? 'Scan en cours...'
                                    : 'Scanning...'
                                  : fr
                                    ? 'Scanner CIN / Passeport'
                                    : 'Scan ID / Passport'}
                              </span>
                              <input
                                type="file"
                                accept="image/*"
                                capture="environment"
                                disabled={Boolean(coScanBusy[idx])}
                                style={{ display: 'none' }}
                                onChange={(e) => void handleCoGuestScan(idx, e)}
                              />
                            </label>

                            <label
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 6,
                                padding: '6px 11px',
                                borderRadius: 10,
                                border: '1px solid var(--border-subtle)',
                                background: 'var(--bg-subtle)',
                                color: 'var(--text-primary)',
                                fontSize: 12,
                                fontWeight: 600,
                                cursor: coScanBusy[idx] ? 'wait' : 'pointer',
                                opacity: coScanBusy[idx] ? 0.65 : 1,
                              }}
                            >
                              <UploadCloud size={13} />
                              <span>{fr ? 'Importer photo' : 'Upload photo'}</span>
                              <input
                                type="file"
                                accept="image/png,image/jpeg,image/webp,application/pdf"
                                disabled={Boolean(coScanBusy[idx])}
                                style={{ display: 'none' }}
                                onChange={(e) => void handleCoGuestScan(idx, e)}
                              />
                            </label>
                          </div>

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
                      )}
                      <div className="form-grid" style={{ gap: 8 }}>
                        <div className="form-field">
                          <label>{fr ? 'Nom complet *' : 'Full name *'}</label>
                          <input
                            className="input"
                            required
                            placeholder={fr ? 'Ex : Sara Benali' : 'e.g. Sara Benali'}
                            value={guest.fullName}
                            onChange={(e) => {
                              const val = e.target.value;
                              setCoGuests((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, fullName: val } : item))
                              );
                            }}
                          />
                        </div>
                        <div className="form-field">
                          <label>{fr ? 'Nationalité *' : 'Nationality *'}</label>
                          <input
                            className="input"
                            required
                            placeholder={fr ? 'Ex : Marocaine, Française...' : 'e.g. Moroccan, French...'}
                            value={guest.nationality}
                            onChange={(e) => {
                              const val = e.target.value;
                              setCoGuests((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, nationality: val } : item))
                              );
                            }}
                          />
                        </div>
                        <div className="form-field">
                          <label>{fr ? 'Date de naissance *' : 'Date of birth *'}</label>
                          <input
                            type="date"
                            className="input"
                            required
                            value={guest.dob}
                            onChange={(e) => {
                              const val = e.target.value;
                              setCoGuests((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, dob: val } : item))
                              );
                            }}
                          />
                        </div>
                        <div className="form-field">
                          <label>{fr ? 'Pièce *' : 'ID Type *'}</label>
                          <select
                            className="select"
                            value={guest.idType}
                            onChange={(e) => {
                              const val = e.target.value === 'passport' ? 'passport' : 'cin';
                              setCoGuests((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, idType: val } : item))
                              );
                            }}
                          >
                            <option value="cin">CIN</option>
                            <option value="passport">{fr ? 'Passeport' : 'Passport'}</option>
                          </select>
                        </div>
                        <div className="form-field full">
                          <label>{fr ? 'N° CIN ou Passeport *' : 'CIN or Passport Number *'}</label>
                          <input
                            className="input mono"
                            required
                            placeholder={guest.idType === 'passport' ? 'Ex : AB1234567' : 'Ex : EE482910'}
                            value={guest.idNumber}
                            onChange={(e) => {
                              const val = e.target.value;
                              setCoGuests((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, idNumber: val } : item))
                              );
                            }}
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="pro-privacy-shield" style={{ padding: '12px 14px' }}>
                <div className="pro-privacy-shield-icon">
                  <ShieldCheck size={17} />
                </div>
                <div style={{ fontSize: 11.8, lineHeight: 1.45 }}>
                  <strong style={{ display: 'block', marginBottom: 2 }}>
                    {fr ? DATA_PROTECTION_NOTICE.titleFr : DATA_PROTECTION_NOTICE.titleEn}
                  </strong>
                  <span style={{ color: 'var(--text-secondary)' }}>
                    {fr ? DATA_PROTECTION_NOTICE.bodyFr : DATA_PROTECTION_NOTICE.bodyEn}
                  </span>
                </div>
              </div>

              <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, fontSize: 12.4, lineHeight: 1.45, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={privacyConsent}
                  onChange={(e) => setPrivacyConsent(e.target.checked)}
                  style={{ marginTop: 3, width: 16, height: 16 }}
                />
                <span>{fr ? DATA_PROTECTION_NOTICE.consentFr : DATA_PROTECTION_NOTICE.consentEn}</span>
              </label>

              {identityError && <div className="auth-error-banner">{identityError}</div>}

              <div className="contract-nav-actions">
                <button type="button" className="btn btn-secondary btn-back" onClick={() => setStep(1)}>
                  {fr ? '← Retour' : '← Back'}
                </button>
                <button type="submit" className="btn btn-primary btn-next" disabled={savingIdentity}>
                  {savingIdentity ? (fr ? 'Enregistrement...' : 'Saving...') : (fr ? 'Continuer vers KYC →' : 'Continue to KYC →')}
                </button>
              </div>
            </form>
          )}

          {/* STEP 3 — SECURED KYC VERIFICATION (Auto-opened, Upload + Embedded DocuPass, Personalized Errors) */}
          {step === 3 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 15 }}>
              <div>
                <h1 className="contract-step-title">
                  {fr ? 'Vérification d’identité sécurisée' : 'Secure Identity Verification'}
                </h1>
                <p className="contract-step-subtitle">
                  {fr
                    ? 'Vérifiez votre CNIE ou Passeport par caméra en direct ou import de fichier. MarrakechHost ne stocke aucune image brute dans sa base PostgreSQL — la vérification est traitée par notre partenaire KYC.'
                    : 'Verify your CNIE or Passport via live camera or file upload. MarrakechHost does not store raw ID photos in PostgreSQL — verification is handled by our KYC partner.'}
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
                  {dob && <span style={{ color: 'var(--text-muted)' }}>· {fr ? 'Né(e) le' : 'DOB'} {formatDate(dob, lang)}</span>}
                </div>
                <button type="button" className="btn btn-ghost btn-sm" style={{ padding: '3px 8px', fontSize: 12 }} onClick={() => setStep(2)}>
                  {fr ? 'Modifier' : 'Edit'}
                </button>
              </div>

              {/* Personalized KYC Diagnostic Issue Cards */}
              {kycIssues.length > 0 && (
                <div className="contract-kyc-issues" role="alert">
                  {kycIssues.map((issue, idx) => {
                    const isWarn = contract.kycStatus === 'review';
                    const isIdentityField = issue.field === 'name' || issue.field === 'dob';
                    return (
                      <div key={idx} className={`contract-kyc-issue-card ${isWarn ? 'warn' : ''}`}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                          <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            <AlertTriangle size={14} />
                            <span>{fr ? ISSUE_FIELD_LABELS[issue.field].fr : ISSUE_FIELD_LABELS[issue.field].en}</span>
                          </strong>
                          {isIdentityField && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              style={{ padding: '2px 9px', fontSize: 11.5 }}
                              onClick={() => setStep(2)}
                            >
                              {fr ? 'Corriger mes infos' : 'Edit my details'}
                            </button>
                          )}
                        </div>
                        <div style={{ fontWeight: 600 }}>{fr ? issue.messageFr : issue.messageEn}</div>
                        <div style={{ fontSize: 11.8, opacity: 0.9 }}>
                          💡 {fr ? issue.tipFr : issue.tipEn}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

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
                      <span>{fr ? 'Identité vérifiée avec succès !' : 'Identity verified successfully!'}</span>
                    </div>
                    <span className="badge badge-success">ID Analyzer</span>
                  </div>
                  <div style={{ fontSize: 12.8, color: 'var(--text-secondary)', display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                    {contract.kycVerifiedName && <span><strong>{contract.kycVerifiedName}</strong></span>}
                    {contract.kycDocType && <span>{contract.kycDocType.toUpperCase()}</span>}
                    {contract.kycDocNumberMasked && <span className="mono">{contract.kycDocNumberMasked}</span>}
                    {contract.kycFaceMatch !== null && contract.kycFaceMatch !== undefined && (
                      <span>{fr ? 'Visage' : 'Face match'}: <strong>{Math.round(contract.kycFaceMatch)}%</strong></span>
                    )}
                    {contract.kycLiveness && <span>{fr ? 'Vivant' : 'Liveness'}: <strong>{contract.kycLiveness}</strong></span>}
                  </div>
                  <div style={{ fontSize: 11.8, color: '#047857' }}>
                    {fr
                      ? '🔒 Vérification confirmée — aucune photo de pièce ni selfie n’est stocké sur MarrakechHost.'
                      : '🔒 Verified — zero raw ID photos or selfies are stored on MarrakechHost.'}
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
                        {fr
                          ? 'Vérification envoyée à l’administrateur'
                          : 'Sent to host for manual review'}
                      </span>
                    </strong>
                    <span className="badge badge-warning">
                      {fr ? 'En attente admin' : 'Admin review'}
                    </span>
                  </div>
                  <div style={{ fontSize: 12.5, color: '#92400e', lineHeight: 1.48 }}>
                    {fr
                      ? 'Votre pièce a bien été enregistrée. L’hôte peut confirmer manuellement votre identité depuis son tableau de bord — cette page se débloquera automatiquement dès validation. Vous pouvez aussi réessayer avec une photo plus récente/nette.'
                      : 'Your document has been saved for review. The host can approve your identity manually — this page unlocks automatically once approved. You can also retry with a clearer photo.'}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' }}>
                    {platform?.phone && (
                      <a
                        href={`https://wa.me/${platform.phone.replace(/[^0-9]/g, '')}?text=${encodeURIComponent(
                          fr
                            ? `Bonjour, j’ai besoin d’une validation manuelle KYC pour mon contrat « ${contract.title} » (${fullName || contract.userName}${contract.kycFaceMatch !== null && contract.kycFaceMatch !== undefined ? ` · visage ${Math.round(contract.kycFaceMatch)}%` : ''}).`
                            : `Hello, please review my manual KYC verification for contract "${contract.title}" (${fullName || contract.userName}${contract.kycFaceMatch !== null && contract.kycFaceMatch !== undefined ? ` · face ${Math.round(contract.kycFaceMatch)}%` : ''}).`
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn-sm"
                        style={{ background: '#16a34a', color: '#fff', borderColor: '#16a34a', textDecoration: 'none' }}
                      >
                        <span>{fr ? 'Prévenir sur WhatsApp' : 'Notify on WhatsApp'}</span>
                      </a>
                    )}
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => {
                        setKycRetryOpen(true);
                        setKycIssues([]);
                      }}
                    >
                      <UploadCloud size={13} />
                      <span>{fr ? 'Réessayer' : 'Retry'}</span>
                    </button>
                  </div>
                </div>
              ) : contract.kycConfigured ? (
                <>
                  {/* Mode Switcher — Live Camera first by default */}
                  <div role="tablist" className="contract-mode-tabs">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={kycMode === 'camera'}
                      className={`contract-mode-tab ${kycMode === 'camera' ? 'active' : ''}`}
                      onClick={switchToCameraMode}
                    >
                      <Camera size={15} />
                      <span>{fr ? 'Scan caméra' : 'Live camera'}</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={kycMode === 'upload'}
                      className={`contract-mode-tab ${kycMode === 'upload' ? 'active' : ''}`}
                      onClick={() => {
                        setKycMode('upload');
                        setKycError(null);
                        void persistProgress(3, { kycMode: 'upload' });
                      }}
                    >
                      <UploadCloud size={15} />
                      <span>{fr ? 'Importer fichier' : 'Upload file'}</span>
                    </button>
                  </div>

                  {kycMode === 'upload' ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                      <div
                        style={{
                          padding: '10px 12px',
                          borderRadius: 12,
                          background: 'rgba(15, 23, 42, 0.04)',
                          border: '1px solid var(--border-subtle)',
                          fontSize: 12,
                          lineHeight: 1.45,
                          color: 'var(--text-secondary)',
                        }}
                      >
                        <strong style={{ color: 'var(--text-primary)' }}>
                          {fr ? 'Conseils CNIE / Passeport :' : 'CNIE / Passport tips:'}
                        </strong>{' '}
                        {fr
                          ? 'Rapprochez la caméra : la carte doit remplir ~80 % du cadre (ne pas la poser loin sur une table), 4 coins visibles, sans flash ni reflet sur la photo. Évitez WhatsApp/captures. Pour une CNIE marocaine, ajoutez le verso.'
                          : 'Move closer: the card should fill ~80% of the frame (not far away on a table), all 4 corners visible, no glare over the portrait. Avoid WhatsApp/screenshots. For Moroccan CNIE, attach the back side too.'}
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
                        {/* FRONT ID */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          <div
                            className="upload-dropzone"
                            style={{
                              padding: '14px 12px',
                              borderColor: idDocDataUrl ? '#16a34a' : undefined,
                              background: idDocDataUrl ? 'rgba(22,163,74,0.05)' : 'var(--bg-subtle)',
                              display: 'flex',
                              flexDirection: 'column',
                              alignItems: 'center',
                              gap: 8,
                            }}
                          >
                            {idDocDataUrl && idDocDataUrl.startsWith('data:image/') ? (
                              <img src={idDocDataUrl} alt="Front ID" style={{ width: '100%', height: 96, objectFit: 'cover', borderRadius: 8 }} />
                            ) : (
                              <UploadCloud size={22} color={idDocDataUrl ? '#16a34a' : 'var(--accent)'} />
                            )}
                            <div style={{ fontWeight: 700, fontSize: 12.6, textAlign: 'center' }}>
                              {idDocName || (fr ? 'Recto · CNIE / Passeport *' : 'Front · ID / Passport *')}
                            </div>
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'center' }}>
                              <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer', fontSize: 12 }}>
                                <Camera size={12} />
                                <span>{fr ? 'Photo' : 'Camera'}</span>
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
                                <span>{fr ? 'Fichier' : 'File'}</span>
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
                                  title={fr ? 'Pivoter 90°' : 'Rotate 90°'}
                                >
                                  <RotateCw size={12} /> <span>{fr ? 'Pivoter' : 'Rotate'}</span>
                                </button>
                              )}
                              <button type="button" className="btn btn-ghost btn-sm" style={{ fontSize: 11.5 }} onClick={() => { setIdDocDataUrl(''); setIdDocName(''); }}>
                                <X size={12} /> <span>{fr ? 'Retirer' : 'Remove'}</span>
                              </button>
                            </div>
                          )}
                        </div>

                        {/* BACK ID */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          <div
                            className="upload-dropzone"
                            style={{
                              padding: '14px 12px',
                              borderColor: idBackDataUrl ? '#16a34a' : undefined,
                              background: idBackDataUrl ? 'rgba(22,163,74,0.05)' : 'var(--bg-subtle)',
                              display: 'flex',
                              flexDirection: 'column',
                              alignItems: 'center',
                              gap: 8,
                            }}
                          >
                            {idBackDataUrl && idBackDataUrl.startsWith('data:image/') ? (
                              <img src={idBackDataUrl} alt="Back ID" style={{ width: '100%', height: 96, objectFit: 'cover', borderRadius: 8 }} />
                            ) : (
                              <FileCheck2 size={22} color={idBackDataUrl ? '#16a34a' : 'var(--text-muted)'} />
                            )}
                            <div style={{ fontWeight: 700, fontSize: 12.6, textAlign: 'center' }}>
                              {idBackName || (fr ? 'Verso CNIE (recommandé)' : 'Back side CNIE (recommended)')}
                            </div>
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'center' }}>
                              <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer', fontSize: 12 }}>
                                <Camera size={12} />
                                <span>{fr ? 'Photo' : 'Camera'}</span>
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
                                <span>{fr ? 'Fichier' : 'File'}</span>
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
                                  title={fr ? 'Pivoter 90°' : 'Rotate 90°'}
                                >
                                  <RotateCw size={12} /> <span>{fr ? 'Pivoter' : 'Rotate'}</span>
                                </button>
                              )}
                              <button type="button" className="btn btn-ghost btn-sm" style={{ fontSize: 11.5 }} onClick={() => { setIdBackDataUrl(''); setIdBackName(''); }}>
                                <X size={12} /> <span>{fr ? 'Retirer' : 'Remove'}</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* MANDATORY SELFIE */}
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 10,
                          padding: '12px 13px',
                          borderRadius: 12,
                          border: faceDataUrl ? '1.5px solid rgba(22,163,74,0.55)' : '1.5px dashed rgba(255,56,92,0.55)',
                          background: faceDataUrl ? 'rgba(22,163,74,0.06)' : 'rgba(255,56,92,0.04)',
                          flexWrap: 'wrap',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: '1 1 180px' }}>
                          {faceDataUrl ? (
                            <img src={faceDataUrl} alt="Selfie" style={{ width: 52, height: 52, objectFit: 'cover', objectPosition: 'center top', borderRadius: 999, flexShrink: 0, border: '2px solid rgba(22,163,74,0.5)' }} />
                          ) : (
                            <Camera size={20} color="#FF385C" style={{ flexShrink: 0 }} />
                          )}
                          <div style={{ fontSize: 12.2, minWidth: 0 }}>
                            <strong style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <span>{faceName || (fr ? 'Selfie obligatoire *' : 'Required selfie *')}</span>
                              {!faceDataUrl && (
                                <span className="badge badge-danger" style={{ fontSize: 10, padding: '2px 6px' }}>
                                  {fr ? 'Obligatoire' : 'Required'}
                                </span>
                              )}
                            </strong>
                            <span style={{ color: 'var(--text-muted)' }}>
                              {fr ? 'Visage droit & bien éclairé, expression neutre (sans lunettes/filtres)' : 'Upright, well-lit face, neutral expression (no glasses/filters)'}
                            </span>
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          {faceDataUrl && (
                            <>
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={() => void rotateDataUrl90(faceDataUrl).then(setFaceDataUrl)}
                                aria-label={fr ? 'Pivoter le selfie' : 'Rotate selfie'}
                                title={fr ? 'Pivoter 90°' : 'Rotate 90°'}
                              >
                                <RotateCw size={13} />
                              </button>
                              <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setFaceDataUrl(''); setFaceName(''); }} aria-label="Remove selfie">
                                <X size={13} />
                              </button>
                            </>
                          )}
                          <label className="btn btn-primary btn-sm" style={{ cursor: 'pointer', fontSize: 12 }}>
                            <Camera size={12} />
                            <span>{faceDataUrl ? (fr ? 'Reprendre' : 'Retake') : (fr ? 'Prendre selfie' : 'Take selfie')}</span>
                            <input type="file" accept="image/*" capture="user" style={{ display: 'none' }} onChange={(e) => void handleFileUpload('face', e)} />
                          </label>
                          <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer', fontSize: 12 }}>
                            <UploadCloud size={12} />
                            <span>{fr ? 'Galerie' : 'Gallery'}</span>
                            <input type="file" accept="image/png,image/jpeg,image/webp,.jpg,.jpeg,.png,.webp" style={{ display: 'none' }} onChange={(e) => void handleFileUpload('face', e)} />
                          </label>
                        </div>
                      </div>

                      {uploadError && <div className="auth-error-banner">{uploadError}</div>}
                      {kycError && <div className="auth-error-banner">{kycError}</div>}

                      {(!idDocDataUrl || !faceDataUrl) && (
                        <div style={{ fontSize: 11.8, color: 'var(--text-muted)', textAlign: 'center' }}>
                          {!idDocDataUrl && !faceDataUrl
                            ? fr
                              ? 'Ajoutez le recto de votre pièce ET votre selfie obligatoire.'
                              : 'Attach your ID front AND your required selfie.'
                            : !idDocDataUrl
                              ? fr
                                ? 'Ajoutez le recto de votre CNIE ou Passeport.'
                                : 'Attach the front photo of your CNIE or Passport.'
                              : fr
                                ? 'Ajoutez votre selfie obligatoire pour lancer la vérification.'
                                : 'Attach your required selfie to start verification.'}
                        </div>
                      )}

                      {idDocDataUrl && faceDataUrl && !kycScanning && (
                        <div style={{ fontSize: 11.4, color: 'var(--text-muted)', textAlign: 'center' }}>
                          {fr ? 'Taille optimisée' : 'Optimized size'}:{' '}
                          <strong>
                            {Math.round(
                              (estimateDataUrlBytes(idDocDataUrl) +
                                (idBackDataUrl ? estimateDataUrlBytes(idBackDataUrl) : 0) +
                                estimateDataUrlBytes(faceDataUrl)) /
                                1024
                            )}{' '}
                            Ko
                          </strong>{' '}
                          · {fr ? 'envoi rapide sécurisé' : 'fast secure upload'}
                        </div>
                      )}

                      <button type="button" className="btn btn-primary btn-lg" disabled={!idDocDataUrl || !faceDataUrl || kycScanning} onClick={() => void scanDocuments()}>
                        {kycScanning ? (
                          <>
                            <RefreshCw size={15} className="spin" />
                            <span>
                              {scanPhase === 0
                                ? fr
                                  ? 'Envoi sécurisé des photos...'
                                  : 'Uploading securely...'
                                : scanPhase === 1
                                  ? fr
                                    ? 'Lecture CNIE / Passeport...'
                                    : 'Reading ID / Passport...'
                                  : fr
                                    ? 'Comparaison faciale...'
                                    : 'Matching selfie...'}
                            </span>
                          </>
                        ) : (
                          <>
                            <ShieldCheck size={16} />
                            <span>{fr ? 'Vérifier mon document' : 'Verify Document'}</span>
                          </>
                        )}
                      </button>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      {kycError && <div className="auth-error-banner">{kycError}</div>}

                      {kycLoading ? (
                        <div style={{ padding: 36, textAlign: 'center', borderRadius: 16, border: '1px solid var(--border-subtle)', background: 'var(--bg-subtle)', color: 'var(--text-secondary)', fontSize: 13.5 }}>
                          <RefreshCw size={18} className="spin" style={{ marginBottom: 8 }} />
                          <div>{fr ? 'Ouverture sécurisée de ID Analyzer...' : 'Opening secure ID Analyzer session...'}</div>
                        </div>
                      ) : contract.kycUrl ? (
                        <>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', fontSize: 12 }}>
                            <span style={{ color: '#b45309', fontWeight: 600 }}>
                              {fr ? 'Actualisation automatique toutes les 6s' : 'Auto-checking every 6s'}
                            </span>
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                              <button type="button" className="btn btn-secondary btn-sm" disabled={kycSyncing} onClick={() => void syncKyc(false)}>
                                <RefreshCw size={12} />
                                <span>{kycSyncing ? '...' : fr ? 'Actualiser' : 'Refresh'}</span>
                              </button>
                              <a href={contract.kycUrl} target="_blank" rel="noopener noreferrer" className="btn btn-secondary btn-sm" style={{ textDecoration: 'none' }}>
                                <ExternalLink size={12} />
                                <span>{fr ? 'Plein écran' : 'Full screen'}</span>
                              </a>
                              <button type="button" className="btn btn-ghost btn-sm" disabled={kycLoading} onClick={() => void startKycSession(true)}>
                                {fr ? 'Nouveau lien' : 'New link'}
                              </button>
                            </div>
                          </div>

                          <div className="contract-docupass-iframe-wrap">
                            {!iframeLoaded && (
                              <div className="contract-docupass-loader">
                                <RefreshCw size={18} className="spin" />
                                <span>{fr ? 'Chargement de la caméra sécurisée...' : 'Loading secure camera...'}</span>
                              </div>
                            )}
                            <iframe
                              src={contract.kycUrl}
                              title="ID Analyzer DocuPass Verification"
                              className="contract-docupass-iframe"
                              allow="camera; microphone; fullscreen"
                              onLoad={() => setIframeLoaded(true)}
                            />
                          </div>

                          <div style={{ fontSize: 11.8, color: 'var(--text-muted)', textAlign: 'center' }}>
                            {fr
                              ? 'Caméra bloquée ? Basculez sur « Importer un fichier » ou ouvrez « Plein écran ».'
                              : 'Camera blocked? Switch to "Upload document" or tap "Full screen".'}
                          </div>
                        </>
                      ) : (
                        <button type="button" className="btn btn-primary btn-lg" disabled={kycLoading} onClick={() => void startKycSession(false)}>
                          <Camera size={16} />
                          <span>{fr ? 'Ouvrir le scan caméra sécurisé' : 'Launch Secure Camera Scan'}</span>
                        </button>
                      )}
                    </div>
                  )}
                </>
              ) : (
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
                      <input className="input mono" placeholder="Ex: EE482910" value={idNumber} onChange={(e) => setIdNumber(e.target.value)} />
                    </div>
                  </div>
                  <label className="upload-dropzone">
                    <input type="file" accept="image/png,image/jpeg,image/webp,application/pdf" style={{ display: 'none' }} onChange={(e) => void handleFileUpload('front', e)} />
                    <UploadCloud size={26} color="var(--accent)" />
                    <div style={{ fontWeight: 700, marginTop: 8 }}>{idDocName || (fr ? 'Importer votre CIN ou Passeport' : 'Upload CIN or Passport')}</div>
                  </label>
                  {uploadError && <div className="auth-error-banner">{uploadError}</div>}
                </>
              )}

              {!canProceedFromKyc && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, fontSize: 12, color: '#b45309', fontWeight: 600, textAlign: 'center' }}>
                  <Lock size={13} />
                  <span>
                    {fr
                      ? 'Terminez la vérification complète (KYC approuvé) pour débloquer la signature.'
                      : 'Complete full approved identity verification (KYC) to unlock signing.'}
                  </span>
                </div>
              )}

              <div className="contract-nav-actions" style={{ marginTop: 4 }}>
                <button type="button" className="btn btn-secondary btn-back" onClick={() => setStep(2)}>
                  {fr ? '← Retour' : '← Back'}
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
                  {fr ? 'Signature →' : 'Signature →'}
                </button>
              </div>
            </div>
          )}

          {/* STEP 4 — ELECTRONIC SIGNATURE (Paint-Box Saved Pad) */}
          {step === 4 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 15 }}>
              <div>
                <h1 className="contract-step-title">{fr ? 'Signature électronique' : 'Electronic Signature'}</h1>
                <p className="contract-step-subtitle">
                  {fr
                    ? 'Dessinez votre signature ci-dessous comme sur papier. Elle est sauvegardée automatiquement.'
                    : 'Draw your signature below like on paper. It is saved automatically.'}
                </p>
              </div>

              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {hasRules && <span className="badge badge-success">✓ {rules.length} {fr ? 'règles acceptées' : 'rules accepted'}</span>}
                <span className="badge badge-success">✓ {fullName}</span>
                {kycApproved && (
                  <span className="badge badge-success">✓ {fr ? 'KYC complet approuvé' : 'Full KYC approved'}</span>
                )}
              </div>

              <SignaturePaintPad
                fr={fr}
                initialDataUrl={sigDataUrl}
                onChange={(dataUrl, hasInkNow) => {
                  setSigDataUrl(dataUrl);
                  setHasStroke(hasInkNow);
                }}
                onSaveDraft={saveSignatureDraft}
              />

              <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, fontSize: 12.6, lineHeight: 1.45, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={finalConfirm}
                  onChange={(e) => setFinalConfirm(e.target.checked)}
                  style={{ marginTop: 3, width: 16, height: 16 }}
                />
                <span>
                  {fr
                    ? `Je confirme signer ce contrat au nom de « ${fullName} » et m’engage à respecter l’ensemble des règles sélectionnées.`
                    : `I confirm signing this agreement as "${fullName}" and agree to comply with all selected house rules.`}
                </span>
              </label>

              {submitError && <div className="auth-error-banner">{submitError}</div>}

              <div className="contract-nav-actions">
                <button type="button" className="btn btn-secondary btn-back" onClick={() => setStep(3)}>
                  {fr ? '← Retour' : '← Back'}
                </button>
                <button type="button" className="btn btn-primary btn-lg btn-next" disabled={!hasStroke || !finalConfirm || submitting} onClick={() => void handleSign()}>
                  <FileSignature size={16} />
                  <span>
                    {submitting
                      ? fr ? 'Signature...' : 'Signing...'
                      : fr ? 'Valider & Signer' : 'Sign Contract'}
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
