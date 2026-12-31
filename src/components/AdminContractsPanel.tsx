import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileSignature,
  FileText,
  Loader2,
  Lock,
  Mail,
  MapPin,
  MessageCircle,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import type { ClientContract, ContractBookingSource, ContractDraftInput, HouseRuleCategory, KycIssue, Language } from '../types';
import {
  DEFAULT_HOUSE_RULE_IDS,
  HOUSE_RULE_CATEGORY_META,
  HOUSE_RULE_PRESETS,
  HOUSE_RULES_CATALOG,
} from '../data/houseRules';
import { formatDate, formatMoney } from '../utils/currency';
import { buildWhatsAppUrl } from '../utils/metrics';
import {
  addDaysIso,
  BLOCKING_CONTRACT_STATUSES,
  computeContractEarnings,
  computeNightsCount,
  DEFAULT_AIRBNB_HOST_FEE_PCT,
  DEFAULT_AIRBNB_VAT_PCT,
  findContractDateConflicts,
  findNextAvailableRange,
  getContractNetPayout,
  getTodayIso,
  isContractPast,
  isValidDateStr,
} from '../utils/contractMath';
import { useApp } from '../context/AppContext';
import { compareContractIdentity } from '../utils/identityMatch';
import { LegalContractDocument } from './LegalContractDocument';
import { ContractAvailabilityCalendar } from './ContractAvailabilityCalendar';
import { useConfirm } from '../context/confirmContext';
import { useToast } from './ToastSystem';
import { PdfExportButton } from './PdfExportButton';
import { LoadMoreBar } from './LoadMoreBar';

interface ClientRef {
  id: string;
  fullName: string;
  email: string;
  phone?: string;
}

interface PropertyRef {
  id: string;
  name: string;
  type?: string;
  city: string;
  neighborhood: string;
  status: string;
  baseRentMad: number;
  depositMad: number;
  nightlyRateMad: number;
  isPublic: boolean;
  airbnbUrl?: string;
  address?: string;
  googleMapsUrl?: string;
}

interface AdminContractsPanelProps {
  language: Language;
  contracts: ClientContract[];
  clients: ClientRef[];
  properties: PropertyRef[];
  onReload: () => Promise<void>;
  onRefreshWallet?: () => void;
  onNotify?: (kind: 'ok' | 'err', text: string) => void;
  onPreviewContract?: (shareToken: string) => void;
  initialFilter?: 'all' | 'kyc_review';
  initialDraft?: ContractDraftInput | null;
}

const ID_ANALYZER_PORTAL_URL = 'https://portal2.idanalyzer.com/';

function isKycReviewContract(c: ClientContract): boolean {
  return c.kycStatus === 'review' && (c.status === 'sent' || c.status === 'viewed');
}

const ALLOWED_DOC_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
]);

const DEFAULT_TERMS_FR = `Conditions générales du séjour :
1. Le présent contrat confirme la mise à disposition privée du logement aux dates convenues.
2. Une pièce d’identité valide (CIN ou Passeport) doit être déposée lors de la signature électronique.
3. MarrakechHost ne stocke pas votre pièce d’identité dans sa base PostgreSQL : la vérification est traitée par notre partenaire KYC certifié (Loi 09-08).
4. Si une caution est prévue au contrat, elle est restituée après état des lieux de sortie conforme et respect du règlement intérieur.
5. L’acceptation du règlement intérieur est obligatoire pour confirmer l’accès au logement.`;

const DEFAULT_TERMS_EN = `General Stay Agreement Terms:
1. This contract confirms private use of the property for the agreed stay dates.
2. A valid national ID (CIN) or Passport must be submitted during electronic signing.
3. MarrakechHost does not store your raw ID document in PostgreSQL: verification is processed directly by our certified KYC partner (Law 09-08).
4. If a security deposit applies, it is returned upon satisfactory check-out inspection and compliance with house rules.
5. Acceptance of the house rules is mandatory before MarrakechHost can confirm and host your stay.`;

const CATEGORY_ORDER: HouseRuleCategory[] = [
  'access',
  'energy',
  'interior',
  'outdoor',
  'checkout',
];

const CONTRACT_MSG_LANG_KEY = 'mh_contract_msg_lang_map';

function loadMsgLangMap(): Record<string, Language> {
  try {
    const raw = localStorage.getItem(CONTRACT_MSG_LANG_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Record<string, Language> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (v === 'fr' || v === 'en') out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

function getContractShareUrl(token: string, lang?: Language): string {
  const base = `${window.location.origin}/?contract=${encodeURIComponent(token)}`;
  return lang ? `${base}&lang=${lang}` : base;
}

function formatContractMessageLabel(c: ClientContract): string {
  const title = (c.title || '').trim();
  const prop = (c.propertyName || '').trim();
  if (!prop) return title;
  if (!title) return prop;
  if (title.toLowerCase().includes(prop.toLowerCase())) return title;
  return `${title} — ${prop}`;
}

function buildContractWhatsAppMessage(c: ClientContract, lang: Language): string {
  const link = c.shareToken ? getContractShareUrl(c.shareToken, lang) : window.location.origin;
  const rulesCount = (c.houseRules?.length ?? 0) + (c.customHouseRules?.trim() ? 1 : 0);
  const dates = c.startDate
    ? `${formatDate(c.startDate, lang)}${c.endDate ? ` → ${formatDate(c.endDate, lang)}` : ''}`
    : '';
  const contractLabel = formatContractMessageLabel(c);
  if (lang === 'fr') {
    return [
      `Bonjour ${c.userName},`,
      '',
      `Voici votre lien sécurisé MarrakechHost pour consulter et signer votre contrat :`,
      `📄 ${contractLabel}`,
      dates ? `📅 Dates : ${dates}` : '',
      rulesCount > 0 ? `🛡️ ${rulesCount} règle(s) de la maison à accepter avant le séjour` : '',
      `🔒 Votre CIN / Passeport est une donnée strictement protégée.`,
      '',
      `Cliquez ici pour continuer (2 min) :`,
      link,
      '',
      `L’équipe MarrakechHost Concierge`,
    ]
      .filter((l, i, arr) => l !== '' || (i > 0 && arr[i - 1] !== ''))
      .join('\n');
  }
  return [
    `Hello ${c.userName},`,
    '',
    `Here is your secure MarrakechHost link to review and sign your stay contract:`,
    `📄 ${contractLabel}`,
    dates ? `📅 Dates: ${dates}` : '',
    rulesCount > 0 ? `🛡️ ${rulesCount} house rule(s) to confirm before check-in` : '',
    `🔒 Your CIN / Passport is treated as strictly protected personal data.`,
    '',
    `Continue in 2 minutes:`,
    link,
    '',
    `MarrakechHost Concierge`,
  ]
    .filter((l, i, arr) => l !== '' || (i > 0 && arr[i - 1] !== ''))
    .join('\n');
}

function buildContractEmailHref(c: ClientContract, lang: Language): string {
  const link = c.shareToken ? getContractShareUrl(c.shareToken, lang) : window.location.origin;
  const contractLabel = formatContractMessageLabel(c);
  const subject =
    lang === 'fr'
      ? `Contrat à signer — ${contractLabel} | MarrakechHost`
      : `Stay Contract to Sign — ${contractLabel} | MarrakechHost`;
  const body =
    lang === 'fr'
      ? `Bonjour ${c.userName},\n\nVotre contrat « ${contractLabel} » est prêt.\n\nOuvrez ce lien sécurisé pour :\n1. Lire le contrat et accepter le règlement intérieur\n2. Déposer votre CIN ou Passeport (données strictement protégées)\n3. Signer électroniquement en ligne\n\nLien sécurisé :\n${link}\n\nNote : Sans acceptation du règlement intérieur, MarrakechHost ne peut malheureusement pas confirmer l'hébergement.\n\nBien cordialement,\nMarrakechHost Concierge`
      : `Hello ${c.userName},\n\nYour contract "${contractLabel}" is ready.\n\nOpen this secure link to:\n1. Review the contract and accept the house rules\n2. Upload your CIN or Passport (protected personal data)\n3. Sign electronically online\n\nSecure link:\n${link}\n\nNote: Without acceptance of the house rules, MarrakechHost cannot host this stay.\n\nBest regards,\nMarrakechHost Concierge`;
  return `mailto:${encodeURIComponent(c.userEmail || '')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

function buildLocationWhatsAppMessage(
  c: ClientContract,
  prop: PropertyRef | undefined,
  lang: Language
): string {
  const address = (prop?.address || c.propertyAddress || '').trim();
  const safeMaps =
    prop?.googleMapsUrl && /^https?:\/\//i.test(prop.googleMapsUrl)
      ? prop.googleMapsUrl
      : c.propertyGoogleMapsUrl && /^https?:\/\//i.test(c.propertyGoogleMapsUrl)
        ? c.propertyGoogleMapsUrl
        : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
            [address || c.propertyName || prop?.name || 'Marrakech', prop?.city || 'Marrakech', 'Morocco'].filter(Boolean).join(', ')
          )}`;
  const dates = c.startDate
    ? `${formatDate(c.startDate, lang)}${c.endDate ? ` → ${formatDate(c.endDate, lang)}` : ''}`
    : '';
  const propLabel = c.propertyName || prop?.name || 'MarrakechHost';

  if (lang === 'fr') {
    return [
      `Bonjour ${c.userName},`,
      '',
      `Merci pour votre signature ! Voici la localisation exacte pour votre séjour à ${propLabel} :`,
      dates ? `📅 Dates : ${dates} (Arrivée 15h · Départ 12h)` : `🕒 Arrivée 15h · Départ 12h`,
      address ? `🏠 Adresse : ${address}` : '',
      `📍 Google Maps :`,
      safeMaps,
      '',
      `À très bientôt à Marrakech !`,
      `MarrakechHost Concierge`,
    ]
      .filter((l, i, arr) => l !== '' || (i > 0 && arr[i - 1] !== ''))
      .join('\n');
  }

  return [
    `Hello ${c.userName},`,
    '',
    `Thank you for signing your contract! Here is the exact location for your stay at ${propLabel}:`,
    dates ? `📅 Dates: ${dates} (Check-in 3 PM · Check-out 12 PM)` : `🕒 Check-in 3 PM · Check-out 12 PM`,
    address ? `🏠 Address: ${address}` : '',
    `📍 Google Maps:`,
    safeMaps,
    '',
    `See you soon in Marrakech!`,
    `MarrakechHost Concierge`,
  ]
    .filter((l, i, arr) => l !== '' || (i > 0 && arr[i - 1] !== ''))
    .join('\n');
}

type KycDeclineReasonId = 'name_mismatch' | 'dob_mismatch' | 'blurry' | 'missing_back' | 'expired';

const KYC_DECLINE_REASON_OPTIONS: { id: KycDeclineReasonId; labelFr: string; labelEn: string }[] = [
  { id: 'name_mismatch', labelFr: 'Nom différent', labelEn: 'Name mismatch' },
  { id: 'dob_mismatch', labelFr: 'Date de naissance différente', labelEn: 'DOB mismatch' },
  { id: 'blurry', labelFr: 'Photo floue / reflet', labelEn: 'Blurry / glare' },
  { id: 'missing_back', labelFr: 'Recto / verso manquant', labelEn: 'Front/back missing' },
  { id: 'expired', labelFr: 'Pièce expirée', labelEn: 'Expired ID' },
];

function detectDefaultDeclineReasons(c: ClientContract): KycDeclineReasonId[] {
  const idCmp = compareContractIdentity(c);
  const reasons: KycDeclineReasonId[] = [];
  if (idCmp.nameStatus === 'mismatch' || idCmp.nameStatus === 'partial') {
    reasons.push('name_mismatch');
  }
  if (idCmp.dobStatus === 'mismatch') {
    reasons.push('dob_mismatch');
  }
  return reasons;
}

function buildDeclineReasonLines(
  c: ClientContract,
  reasons: KycDeclineReasonId[],
  customNote: string,
  lang: Language
): string[] {
  const idCmp = compareContractIdentity(c);
  const lines: string[] = [];
  const fr = lang === 'fr';

  for (const r of reasons) {
    if (r === 'name_mismatch') {
      if (idCmp.nameStatus === 'mismatch' && idCmp.typedName) {
        lines.push(
          fr
            ? `• Le nom saisi (« ${idCmp.typedName} ») ne correspond pas au nom figurant sur votre pièce d’identité`
            : `• The name you entered ("${idCmp.typedName}") does not match the name on your ID`
        );
      } else if (idCmp.nameStatus === 'partial' && idCmp.typedName) {
        lines.push(
          fr
            ? `• L’orthographe du nom saisi (« ${idCmp.typedName} ») ne correspond pas exactement à votre pièce d’identité`
            : `• The spelling of the name you entered ("${idCmp.typedName}") does not exactly match your ID`
        );
      } else {
        lines.push(
          fr
            ? '• Le nom saisi ne correspond pas au nom figurant sur votre pièce d’identité'
            : '• The name you entered does not match the name on your ID'
        );
      }
    } else if (r === 'dob_mismatch') {
      if (idCmp.dobStatus === 'mismatch' && idCmp.typedDob) {
        lines.push(
          fr
            ? `• La date de naissance saisie (${idCmp.typedDob}) ne correspond pas à celle figurant sur votre pièce d’identité`
            : `• The date of birth you entered (${idCmp.typedDob}) does not match your ID`
        );
      } else {
        lines.push(
          fr
            ? '• La date de naissance saisie ne correspond pas à celle figurant sur votre pièce d’identité'
            : '• The date of birth you entered does not match your ID'
        );
      }
    } else if (r === 'blurry') {
      lines.push(
        fr
          ? '• La photo est floue, sombre ou illisible (merci de reprendre la photo bien nette, sans reflet)'
          : '• The photo is blurry, dark, or unreadable (please retake a clear photo without glare)'
      );
    } else if (r === 'missing_back') {
      lines.push(
        fr
          ? '• Le recto ou le verso de la CNIE est manquant ou coupé'
          : '• The front or back of your ID is missing or cut off'
      );
    } else if (r === 'expired') {
      lines.push(
        fr
          ? '• La pièce d’identité envoyée semble expirée'
          : '• The ID document submitted appears to be expired'
      );
    }
  }

  const trimmedNote = customNote.trim();
  if (trimmedNote) {
    lines.push(`• ${trimmedNote}`);
  }
  return lines;
}

function buildDeclineIssues(
  c: ClientContract,
  reasons: KycDeclineReasonId[],
  customNote: string
): KycIssue[] {
  const idCmp = compareContractIdentity(c);
  const issues: KycIssue[] = [];
  for (const r of reasons) {
    if (r === 'name_mismatch') {
      issues.push({
        field: 'name',
        messageFr:
          idCmp.nameStatus === 'partial' && idCmp.typedName
            ? `L’orthographe du nom saisi (« ${idCmp.typedName} ») ne correspond pas exactement à votre pièce d’identité.`
            : idCmp.typedName
              ? `Le nom saisi (« ${idCmp.typedName} ») ne correspond pas au nom figurant sur votre pièce d’identité.`
              : 'Le nom saisi ne correspond pas au nom figurant sur votre pièce d’identité.',
        messageEn:
          idCmp.nameStatus === 'partial' && idCmp.typedName
            ? `The spelling of the name you entered ("${idCmp.typedName}") does not exactly match your ID.`
            : idCmp.typedName
              ? `The name you entered ("${idCmp.typedName}") does not match the name on your ID.`
              : 'The name you entered does not match the name on your ID.',
        tipFr: 'Revenez à l’étape 2 pour saisir votre nom exactement comme sur votre CNIE ou passeport.',
        tipEn: 'Go back to Step 2 and enter your name exactly as printed on your ID.',
      });
    } else if (r === 'dob_mismatch') {
      issues.push({
        field: 'dob',
        messageFr: idCmp.typedDob
          ? `La date de naissance saisie (${idCmp.typedDob}) ne correspond pas à celle figurant sur votre pièce d’identité.`
          : 'La date de naissance saisie ne correspond pas à celle figurant sur votre pièce d’identité.',
        messageEn: idCmp.typedDob
          ? `The date of birth you entered (${idCmp.typedDob}) does not match your ID.`
          : 'The date of birth you entered does not match your ID.',
        tipFr: 'Revenez à l’étape 2 pour corriger votre date de naissance.',
        tipEn: 'Go back to Step 2 to fix your date of birth.',
      });
    } else if (r === 'blurry') {
      issues.push({
        field: 'photo',
        messageFr: 'La photo est floue, sombre ou illisible (reflet détecté).',
        messageEn: 'The photo is blurry, dark, or unreadable (glare detected).',
        tipFr: 'Reprenez une photo bien nette avec bonne lumière et sans flash.',
        tipEn: 'Retake a sharp photo with good lighting and no flash.',
      });
    } else if (r === 'missing_back') {
      issues.push({
        field: 'back',
        messageFr: 'Le recto ou le verso de la CNIE est manquant ou coupé.',
        messageEn: 'The front or back of your ID is missing or cut off.',
        tipFr: 'Assurez-vous que les 4 coins de chaque face sont bien visibles.',
        tipEn: 'Make sure all 4 corners of each side are clearly visible.',
      });
    } else if (r === 'expired') {
      issues.push({
        field: 'expiry',
        messageFr: 'La pièce d’identité envoyée semble expirée.',
        messageEn: 'The ID document submitted appears to be expired.',
        tipFr: 'Veuillez envoyer une pièce d’identité en cours de validité.',
        tipEn: 'Please upload a valid, non-expired ID document.',
      });
    }
  }
  const trimmedNote = customNote.trim();
  if (trimmedNote) {
    issues.push({
      field: 'document',
      messageFr: trimmedNote,
      messageEn: trimmedNote,
      tipFr: '',
      tipEn: '',
    });
  }
  return issues;
}

function buildKycDecisionMessage(
  c: ClientContract,
  decision: 'approved' | 'declined',
  lang: Language,
  declineReasons: KycDeclineReasonId[] = [],
  customNote = ''
): string {
  const link = c.shareToken ? getContractShareUrl(c.shareToken) : window.location.origin;
  const label = (c.propertyName || formatContractMessageLabel(c) || 'MarrakechHost').trim();
  const name = (c.userName || '').trim() || (lang === 'fr' ? 'Bonjour' : 'Guest');
  if (lang === 'fr') {
    if (decision === 'approved') {
      return `Bonjour ${name} ! Vos documents d’identité pour « ${label} » ont été validés ✅. Vous pouvez maintenant signer votre contrat ici :\n${link}\n\nL’équipe MarrakechHost Concierge`;
    }
    const reasonLines = buildDeclineReasonLines(c, declineReasons, customNote, lang);
    const hasIdentityIssue =
      declineReasons.includes('name_mismatch') || declineReasons.includes('dob_mismatch');
    const actionLine = hasIdentityIssue
      ? `Merci de vérifier/corriger vos informations et de renvoyer de nouvelles photos nettes ici :\n${link}`
      : `Merci d’envoyer de nouvelles photos nettes ici :\n${link}`;
    if (reasonLines.length > 0) {
      return `Bonjour ${name}, vos documents d’identité pour « ${label} » n’ont pas pu être validés pour la/les raison(s) suivante(s) :\n${reasonLines.join('\n')}\n\n${actionLine}\n\nL’équipe MarrakechHost Concierge`;
    }
    return `Bonjour ${name}, vos documents d’identité pour « ${label} » n’ont pas pu être validés. ${actionLine}\n\nL’équipe MarrakechHost Concierge`;
  }
  if (decision === 'approved') {
    return `Hello ${name}! Your ID documents for "${label}" have been approved ✅. You can now sign your contract here:\n${link}\n\nMarrakechHost Concierge`;
  }
  const reasonLines = buildDeclineReasonLines(c, declineReasons, customNote, lang);
  const hasIdentityIssue =
    declineReasons.includes('name_mismatch') || declineReasons.includes('dob_mismatch');
  const actionLine = hasIdentityIssue
    ? `Please review/correct your details and upload clear new photos here:\n${link}`
    : `Please upload new clear photos here:\n${link}`;
  if (reasonLines.length > 0) {
    return `Hello ${name}, your ID documents for "${label}" could not be approved for the following reason(s):\n${reasonLines.join('\n')}\n\n${actionLine}\n\nMarrakechHost Concierge`;
  }
  return `Hello ${name}, your ID documents for "${label}" could not be approved. ${actionLine}\n\nMarrakechHost Concierge`;
}

function buildKycDecisionEmailHref(
  c: ClientContract,
  decision: 'approved' | 'declined',
  lang: Language,
  declineReasons: KycDeclineReasonId[] = [],
  customNote = ''
): string {
  const label = (c.propertyName || formatContractMessageLabel(c) || 'MarrakechHost').trim();
  const subject =
    lang === 'fr'
      ? decision === 'approved'
        ? `Documents validés — Signez votre contrat (${label}) | MarrakechHost`
        : `Nouveaux documents requis — ${label} | MarrakechHost`
      : decision === 'approved'
        ? `Documents Approved — Sign Your Contract (${label}) | MarrakechHost`
        : `New ID Photos Required — ${label} | MarrakechHost`;
  const body = buildKycDecisionMessage(c, decision, lang, declineReasons, customNote);
  return `mailto:${encodeURIComponent(c.userEmail || '')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export const AdminContractsPanel: React.FC<AdminContractsPanelProps> = ({
  language,
  contracts,
  clients,
  properties,
  onReload,
  onRefreshWallet,
  onPreviewContract,
  initialFilter = 'all',
  initialDraft = null,
}) => {
  const { state } = useApp();
  const toast = useToast();
  const confirm = useConfirm();
  const fr = language === 'fr';
  const payoutAccount = useMemo(() => {
    const accs = (state.moneyAccounts ?? []).filter((a) => !a.isArchived);
    return (
      accs.find((a) => a.isPayoutDefault) ||
      accs.find((a) => a.name.toLowerCase().includes('cih') && a.name.toLowerCase().includes('principal')) ||
      accs.find((a) => a.type === 'bank') ||
      accs[0] ||
      null
    );
  }, [state.moneyAccounts]);
  const draftProp = initialDraft
    ? properties.find((p) => p.id === initialDraft.propertyId) ?? properties[0]
    : properties[0];
  const draftNights =
    initialDraft && isValidDateStr(initialDraft.startDate) && isValidDateStr(initialDraft.endDate)
      ? Math.max(1, computeNightsCount(initialDraft.startDate, initialDraft.endDate))
      : 7;
  const platformLegal = {
    company: state.landlord.company || 'MarrakechHost',
    legalName: state.landlord.legalName || '',
    aeNumber: state.landlord.aeNumber || '',
    taxId: state.landlord.taxId || '',
    businessTax: state.landlord.businessTax || '',
    city: state.landlord.city || 'Marrakech',
    address: state.landlord.address || '',
    phone: state.landlord.phone || '',
    email: state.landlord.email || '',
    ice: state.landlord.ice || '',
  };
  const [today] = useState(() => getTodayIso());
  const [filter, setFilter] = useState<'all' | 'past' | 'kyc_review' | ClientContract['status']>(initialFilter);
  const [search, setSearch] = useState('');
  const CT_PAGE_SIZE = 10;
  const [ctLimitState, setCtLimitState] = useState<{ key: string; count: number }>({
    key: '',
    count: CT_PAGE_SIZE,
  });
  const [composeOpen, setComposeOpen] = useState(Boolean(initialDraft));
  const [editingContractId, setEditingContractId] = useState<string | null>(null);
  const [existingDocName, setExistingDocName] = useState<string>('');
  const [removeExistingDoc, setRemoveExistingDoc] = useState(false);
  const [shareTarget, setShareTarget] = useState<ClientContract | null>(null);
  const [msgLangMap, setMsgLangMap] = useState<Record<string, Language>>(() => loadMsgLangMap());
  const getContractMsgLang = (contractId: string): Language => msgLangMap[contractId] ?? language;
  const setContractMsgLang = (contractId: string, nextLang: Language) => {
    setMsgLangMap((prev) => {
      const updated = { ...prev, [contractId]: nextLang };
      try {
        localStorage.setItem(CONTRACT_MSG_LANG_KEY, JSON.stringify(updated));
      } catch {
        // ignore storage errors
      }
      return updated;
    });
  };
  const [notifyKycTarget, setNotifyKycTarget] = useState<{
    contract: ClientContract;
    decision: 'approved' | 'declined';
  } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedNotifyMsg, setCopiedNotifyMsg] = useState(false);
  const [declineReasons, setDeclineReasons] = useState<KycDeclineReasonId[]>([]);
  const [customDeclineNote, setCustomDeclineNote] = useState('');
  const [savingDeclineReasons, setSavingDeclineReasons] = useState(false);
  const [declineReasonsSaved, setDeclineReasonsSaved] = useState(false);

  const openNotifyModal = (contract: ClientContract, decision: 'approved' | 'declined') => {
    setCopiedNotifyMsg(false);
    setDeclineReasonsSaved(false);
    setCustomDeclineNote('');
    setDeclineReasons(decision === 'declined' ? detectDefaultDeclineReasons(contract) : []);
    setNotifyKycTarget({ contract, decision });
  };

  // Compose Contract Form
  const [recipientMode, setRecipientMode] = useState<'direct' | 'registered'>('direct');
  const [userId, setUserId] = useState<string>(clients[0]?.id ?? '');
  const [guestName, setGuestName] = useState(initialDraft?.guestName || '');
  const [guestPhone, setGuestPhone] = useState(initialDraft?.guestPhone || '+212 6 ');
  const [guestEmail, setGuestEmail] = useState(initialDraft?.guestEmail || '');
  const [propertyId, setPropertyId] = useState<string>(initialDraft?.propertyId || properties[0]?.id || '');
  const [contractType, setContractType] = useState<ClientContract['contractType']>(
    initialDraft?.contractType || 'villa_rental'
  );
  const [title, setTitle] = useState(
    initialDraft?.title ||
      (initialDraft && draftProp
        ? fr
          ? `Contrat de séjour — ${draftProp.name}`
          : `Stay Agreement — ${draftProp.name}`
        : '')
  );
  const [startDate, setStartDate] = useState(initialDraft?.startDate || '2027-01-10');
  const [endDate, setEndDate] = useState(initialDraft?.endDate || '2027-01-17');
  const [rentMad, setRentMad] = useState<number>(
    initialDraft?.rentMad && initialDraft.rentMad > 0
      ? initialDraft.rentMad
      : draftProp?.nightlyRateMad
        ? draftProp.nightlyRateMad * draftNights
        : draftProp?.baseRentMad ?? 14000
  );
  const [requireDeposit, setRequireDeposit] = useState<boolean>(Boolean(initialDraft?.requireDeposit));
  const [depositMad, setDepositMad] = useState<number>(
    initialDraft?.depositMad !== undefined ? initialDraft.depositMad : draftProp?.depositMad ?? 0
  );
  const [adultsCount, setAdultsCount] = useState<number>(initialDraft?.adultsCount || 2);
  const [childrenCount, setChildrenCount] = useState<number>(initialDraft?.childrenCount || 0);
  const [bookingSource, setBookingSource] = useState<ContractBookingSource>(
    initialDraft?.bookingSource || 'direct'
  );
  const [feeRatePct, setFeeRatePct] = useState<number>(DEFAULT_AIRBNB_HOST_FEE_PCT);
  const [vatRatePct, setVatRatePct] = useState<number>(DEFAULT_AIRBNB_VAT_PCT);
  const [feeOverrideMad, setFeeOverrideMad] = useState<string>('');
  const [earningsTab, setEarningsTab] = useState<'earn' | 'guest'>('earn');
  const [expiryDays, setExpiryDays] = useState<number>(30);
  const [termsText, setTermsText] = useState(fr ? DEFAULT_TERMS_FR : DEFAULT_TERMS_EN);
  const [selectedRuleIds, setSelectedRuleIds] = useState<string[]>(
    initialDraft ? HOUSE_RULE_PRESETS[0].ruleIds : DEFAULT_HOUSE_RULE_IDS
  );
  const [activePreset, setActivePreset] = useState<string>(initialDraft ? HOUSE_RULE_PRESETS[0].id : '');
  const [customHouseRules, setCustomHouseRules] = useState('');
  const [docName, setDocName] = useState('');
  const [docDataUrl, setDocDataUrl] = useState('');
  const [sending, setSending] = useState(false);
  const [quotingAirbnb, setQuotingAirbnb] = useState(false);
  const [airbnbQuoteNote, setAirbnbQuoteNote] = useState('');

  // Inspect Contract Modal & per-contract busy states
  const [inspecting, setInspecting] = useState<ClientContract | null>(null);
  const [inspectSource, setInspectSource] = useState<ContractBookingSource>('direct');
  const [inspectFeeRate, setInspectFeeRate] = useState<number>(DEFAULT_AIRBNB_HOST_FEE_PCT);
  const [inspectVatRate, setInspectVatRate] = useState<number>(DEFAULT_AIRBNB_VAT_PCT);
  const [inspectFeeOverride, setInspectFeeOverride] = useState<string>('');
  const [savingFinancials, setSavingFinancials] = useState(false);
  const [loadingInspect, setLoadingInspect] = useState(false);
  const [syncingKyc, setSyncingKyc] = useState(false);
  const [busyContract, setBusyContract] = useState<{ id: string; action: 'delete' | 'reopen' | 'cancel' | 'kyc' | 'sign' } | null>(null);
  const [markSignedTarget, setMarkSignedTarget] = useState<ClientContract | null>(null);
  const [markSignedPayout, setMarkSignedPayout] = useState<'pending' | 'paid'>('pending');
  const [markAsSignedOnCreate, setMarkAsSignedOnCreate] = useState(false);
  const [createPayoutStatus, setCreatePayoutStatus] = useState<'pending' | 'paid'>('paid');

  const counts = useMemo(() => {
    const active = contracts.filter((c) => !isContractPast(c, today));
    return {
      all: active.length,
      past: contracts.length - active.length,
      kyc_review: contracts.filter(isKycReviewContract).length,
      sent: active.filter((c) => c.status === 'sent').length,
      viewed: active.filter((c) => c.status === 'viewed').length,
      signed: active.filter((c) => c.status === 'signed').length,
      declined: contracts.filter((c) => c.status === 'declined').length,
      cancelled: contracts.filter((c) => c.status === 'cancelled').length,
    };
  }, [contracts, today]);

  const activeTotals = useMemo(() => {
    const valid = contracts.filter((c) => BLOCKING_CONTRACT_STATUSES.has(c.status));
    const grossMad = valid.reduce((acc, c) => acc + (c.rentMad || 0), 0);
    const feeMad = valid.reduce((acc, c) => acc + (c.bookingSource === 'airbnb' ? c.platformFeeMad || 0 : 0), 0);
    const netMad = valid.reduce((acc, c) => acc + getContractNetPayout(c), 0);
    const airbnbCount = valid.filter((c) => c.bookingSource === 'airbnb').length;
    const blockedCount = valid.filter(
      (c) =>
        !isContractPast(c, today) &&
        Boolean(c.propertyId && isValidDateStr(c.startDate) && isValidDateStr(c.endDate) && c.endDate > c.startDate)
    ).length;
    return { grossMad, feeMad, netMad, airbnbCount, blockedCount, validCount: valid.length };
  }, [contracts, today]);

  const composeNights = useMemo(() => computeNightsCount(startDate, endDate), [startDate, endDate]);

  const composeEarnings = useMemo(
    () =>
      computeContractEarnings({
        rentMad,
        bookingSource,
        feeRatePct,
        vatRatePct,
        feeOverrideMad: feeOverrideMad.trim() === '' ? null : Number(feeOverrideMad),
      }),
    [rentMad, bookingSource, feeRatePct, vatRatePct, feeOverrideMad]
  );

  const invalidDateRange = useMemo(
    () => Boolean(propertyId && startDate && endDate && (!isValidDateStr(startDate) || !isValidDateStr(endDate) || endDate <= startDate)),
    [propertyId, startDate, endDate]
  );

  const dateConflicts = useMemo(
    () => findContractDateConflicts(contracts, propertyId, startDate, endDate, editingContractId || undefined),
    [contracts, propertyId, startDate, endDate, editingContractId]
  );

  const selectedPropObj = useMemo(
    () => properties.find((x) => x.id === propertyId) ?? null,
    [properties, propertyId]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const toMs = (v?: string | null) => {
      if (!v) return 0;
      const n = Date.parse(v);
      return Number.isNaN(n) ? 0 : n;
    };
    return contracts
      .filter((c) => {
        const ended = isContractPast(c, today);
        if (filter === 'kyc_review') {
          if (!isKycReviewContract(c)) return false;
        } else if (filter === 'past') {
          if (!ended) return false;
        } else if (filter === 'declined' || filter === 'cancelled') {
          if (c.status !== filter) return false;
        } else {
          if (ended) return false;
          if (filter !== 'all' && c.status !== filter) return false;
        }
        if (
          q &&
          !`${c.title} ${c.userName} ${c.userEmail} ${c.userPhone ?? ''} ${c.propertyName}`
            .toLowerCase()
            .includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const aSigned = a.status === 'signed' ? 0 : 1;
        const bSigned = b.status === 'signed' ? 0 : 1;
        if (aSigned !== bSigned) return aSigned - bSigned;
        const aDate = aSigned === 0 ? a.signedAt || a.sentAt : a.sentAt;
        const bDate = bSigned === 0 ? b.signedAt || b.sentAt : b.sentAt;
        const diff = toMs(bDate) - toMs(aDate);
        if (diff !== 0) return diff;
        return toMs(b.sentAt) - toMs(a.sentAt);
      });
  }, [contracts, filter, search, today]);

  const pastSearchMatches = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q || filter === 'past') return 0;
    return contracts.filter(
      (c) =>
        isContractPast(c, today) &&
        `${c.title} ${c.userName} ${c.userEmail} ${c.userPhone ?? ''} ${c.propertyName}`
          .toLowerCase()
          .includes(q)
    ).length;
  }, [contracts, filter, search, today]);

  const ctFilterKey = `${filter}|${search.trim().toLowerCase()}`;
  const ctLimit = ctLimitState.key === ctFilterKey ? ctLimitState.count : CT_PAGE_SIZE;
  const shownContracts = useMemo(() => filtered.slice(0, ctLimit), [filtered, ctLimit]);

  const openCompose = () => {
    setEditingContractId(null);
    setExistingDocName('');
    setRemoveExistingDoc(false);
    setRecipientMode('direct');
    setUserId(clients[0]?.id ?? '');
    setGuestName('');
    setGuestPhone('+212 6 ');
    setGuestEmail('');
    const p = properties[0];
    const todayIso = new Date().toISOString().slice(0, 10);
    if (p) {
      setPropertyId(p.id);
      const nextSlot = findNextAvailableRange(contracts, p.id, todayIso, 2);
      setStartDate(nextSlot.startDate);
      setEndDate(nextSlot.endDate);
      setTitle(fr ? `Contrat de séjour — ${p.name}` : `Stay Agreement — ${p.name}`);
      const nights = computeNightsCount(nextSlot.startDate, nextSlot.endDate) || 2;
      setRentMad(p.nightlyRateMad > 0 ? p.nightlyRateMad * nights : p.baseRentMad);
      setDepositMad(p.depositMad);
    } else {
      const nextSlot = findNextAvailableRange(contracts, '', todayIso, 2);
      setStartDate(nextSlot.startDate);
      setEndDate(nextSlot.endDate);
    }
    setBookingSource('direct');
    setFeeRatePct(DEFAULT_AIRBNB_HOST_FEE_PCT);
    setVatRatePct(DEFAULT_AIRBNB_VAT_PCT);
    setFeeOverrideMad('');
    setEarningsTab('earn');
    setRequireDeposit(false);
    setAdultsCount(2);
    setChildrenCount(0);
    setTermsText(fr ? DEFAULT_TERMS_FR : DEFAULT_TERMS_EN);
    setSelectedRuleIds(HOUSE_RULE_PRESETS[0].ruleIds);
    setActivePreset(HOUSE_RULE_PRESETS[0].id);
    setCustomHouseRules('');
    setDocName('');
    setDocDataUrl('');
    setAirbnbQuoteNote('');
    setExpiryDays(30);
    setMarkAsSignedOnCreate(false);
    setCreatePayoutStatus('paid');
    setComposeOpen(true);
  };

  const openEditContract = (c: ClientContract) => {
    if (c.status === 'signed') return;
    setEditingContractId(c.id);
    setMarkAsSignedOnCreate(false);
    setCreatePayoutStatus(c.payoutStatus === 'paid' ? 'paid' : 'pending');
    setRecipientMode('direct');
    setGuestName(c.userName || '');
    setGuestPhone(c.userPhone || '');
    setGuestEmail(c.userEmail || '');
    setPropertyId(c.propertyId || '');
    setContractType(c.contractType || 'villa_rental');
    setTitle(c.title || '');
    setStartDate(c.startDate || '');
    setEndDate(c.endDate || '');
    setRentMad(Number(c.rentMad) || 0);
    setRequireDeposit((c.depositMad ?? 0) > 0);
    setDepositMad(Number(c.depositMad) || 0);
    {
      const total = Math.max(1, Number(c.guestsCount ?? 1));
      const kids = Math.max(0, Math.min(total - 1, Number(c.childrenCount ?? 0)));
      setAdultsCount(Math.max(1, total - kids));
      setChildrenCount(kids);
    }
    setBookingSource(c.bookingSource === 'airbnb' ? 'airbnb' : 'direct');
    setFeeRatePct(c.platformFeeRate || DEFAULT_AIRBNB_HOST_FEE_PCT);
    setVatRatePct(c.platformFeeVatRate || DEFAULT_AIRBNB_VAT_PCT);
    setFeeOverrideMad(
      c.bookingSource === 'airbnb' && typeof c.platformFeeMad === 'number'
        ? String(c.platformFeeMad)
        : ''
    );
    setEarningsTab('earn');
    setTermsText(c.termsText || (fr ? DEFAULT_TERMS_FR : DEFAULT_TERMS_EN));
    setSelectedRuleIds(Array.isArray(c.houseRules) ? c.houseRules.map((r) => r.id) : []);
    setActivePreset('');
    setCustomHouseRules(c.customHouseRules || '');
    setExistingDocName(c.documentName || '');
    setRemoveExistingDoc(false);
    setDocName('');
    setDocDataUrl('');
    setAirbnbQuoteNote('');
    setExpiryDays(30);
    setComposeOpen(true);
  };

  const handleSelectRegisteredClient = (nextId: string) => {
    setUserId(nextId);
    const cl = clients.find((c) => c.id === nextId);
    if (cl) {
      setGuestName(cl.fullName);
      setGuestEmail(cl.email);
      setGuestPhone(cl.phone || '+212 6 ');
    }
  };

  const handlePropertySelect = (nextPropId: string) => {
    setPropertyId(nextPropId);
    setAirbnbQuoteNote('');
    const p = properties.find((x) => x.id === nextPropId);
    if (p) {
      const stayNights = Math.max(1, computeNightsCount(startDate, endDate) || 2);
      const nextSlot = findContractDateConflicts(contracts, p.id, startDate, endDate).length > 0
        ? findNextAvailableRange(contracts, p.id, startDate, stayNights)
        : null;
      if (nextSlot) {
        setStartDate(nextSlot.startDate);
        setEndDate(nextSlot.endDate);
      }
      const effNights = nextSlot ? computeNightsCount(nextSlot.startDate, nextSlot.endDate) || stayNights : stayNights;
      setRentMad(p.nightlyRateMad > 0 ? p.nightlyRateMad * effNights : p.baseRentMad);
      setDepositMad(p.depositMad);
      if (p.type === 'private_room') {
        setContractType('private_room');
      }
      setTitle(fr ? `Contrat de séjour — ${p.name}` : `Stay Agreement — ${p.name}`);
      const isVilla = p.name.toLowerCase().includes('villa');
      if (isVilla) {
        setSelectedRuleIds(HOUSE_RULE_PRESETS[0].ruleIds);
        setActivePreset(HOUSE_RULE_PRESETS[0].id);
      } else {
        setSelectedRuleIds(HOUSE_RULE_PRESETS[1].ruleIds);
        setActivePreset(HOUSE_RULE_PRESETS[1].id);
      }
    }
  };

  const handleDatesChange = (nextStart: string, nextEnd: string) => {
    setStartDate(nextStart);
    setEndDate(nextEnd);
    setAirbnbQuoteNote('');
    if (selectedPropObj && selectedPropObj.nightlyRateMad > 0) {
      const n = computeNightsCount(nextStart, nextEnd);
      if (n > 0) setRentMad(selectedPropObj.nightlyRateMad * n);
    }
  };

  const handleQuoteAirbnbDates = async () => {
    if (!propertyId || !selectedPropObj?.airbnbUrl || quotingAirbnb) return;
    const nights = computeNightsCount(startDate, endDate);
    if (nights <= 0) {
      toast.err(fr ? 'Choisissez des dates valides.' : 'Select valid check-in/check-out dates.');
      return;
    }
    setQuotingAirbnb(true);
    setAirbnbQuoteNote('');
    try {
      const res = await fetch('/api/admin/portfolio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          action: 'airbnb.quote_dates',
          id: propertyId,
          data: { checkIn: startDate, checkOut: endDate },
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.quote) {
        toast.err(
          json.message ||
            (fr
              ? 'Indisponible sur Airbnb pour ces dates exactes.'
              : 'No open Airbnb price returned for those exact dates.')
        );
        return;
      }
      const q = json.quote as { nightlyRateMad: number; nights: number; totalMad: number; sourceLabel?: string };
      setRentMad(q.totalMad);
      const note = fr
        ? `Airbnb exact : ${formatMoney(q.totalMad, 'MAD', language)} (${q.nights} nuit(s) × ${q.nightlyRateMad} DH)`
        : `Exact Airbnb: ${formatMoney(q.totalMad, 'MAD', language)} (${q.nights} nights × ${q.nightlyRateMad} DH)`;
      setAirbnbQuoteNote(note);
      toast.ok(note);
    } catch {
      toast.err(fr ? 'Erreur réseau pendant la vérification Airbnb.' : 'Network error checking Airbnb price.');
    } finally {
      setQuotingAirbnb(false);
    }
  };

  const toggleRule = (ruleId: string) => {
    setActivePreset('');
    setSelectedRuleIds((prev) =>
      prev.includes(ruleId) ? prev.filter((id) => id !== ruleId) : [...prev, ruleId]
    );
  };

  const applyPreset = (presetId: string) => {
    const preset = HOUSE_RULE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setSelectedRuleIds(preset.ruleIds);
    setActivePreset(presetId);
  };

  const handleDocUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!ALLOWED_DOC_TYPES.has(file.type.toLowerCase())) {
      toast.err(
        fr
          ? 'Formats autorisés : PDF, PNG, JPG, WEBP uniquement.'
          : 'Allowed formats: PDF, PNG, JPG, WEBP only.'
      );
      e.target.value = '';
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      toast.err(fr ? 'Taille maximale : 4 Mo.' : 'Maximum file size is 4 MB.');
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setDocDataUrl(String(reader.result || ''));
      setDocName(file.name);
    };
    reader.readAsDataURL(file);
  };

  const copyShareLink = async (contract: ClientContract) => {
    if (!contract.shareToken) return;
    const msgLang = getContractMsgLang(contract.id);
    try {
      await navigator.clipboard.writeText(getContractShareUrl(contract.shareToken, msgLang));
      setCopiedId(contract.id);
      toast.ok(
        fr
          ? `Lien copié (${msgLang.toUpperCase()}) !`
          : `Contract link copied (${msgLang.toUpperCase()})!`
      );
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      toast.err(fr ? 'Copie impossible.' : 'Could not copy link.');
    }
  };

  const sendContract = async (e: React.FormEvent) => {
    e.preventDefault();
    const prop = properties.find((p) => p.id === propertyId);
    const chosenClient =
      recipientMode === 'registered' ? clients.find((c) => c.id === userId) : undefined;

    if (title.trim().length < 3) {
      toast.err(fr ? 'Indiquez un titre pour le contrat.' : 'Please enter a contract title.');
      return;
    }
    if (recipientMode === 'direct') {
      if (guestName.trim().length < 2) {
        toast.err(fr ? 'Entrez le nom complet du client.' : 'Enter the guest full name.');
        return;
      }
      const skipContact = !editingContractId && markAsSignedOnCreate;
      if (!skipContact && !guestPhone.trim() && !guestEmail.trim()) {
        toast.err(
          fr
            ? 'Saisissez un numéro WhatsApp ou une adresse email.'
            : 'Provide a WhatsApp phone number or email address.'
        );
        return;
      }
    } else if (!chosenClient) {
      toast.err(fr ? 'Sélectionnez un client inscrit.' : 'Select a registered guest.');
      return;
    }

    if (invalidDateRange) {
      toast.err(
        fr
          ? 'La date de départ doit être postérieure à la date d’arrivée.'
          : 'Check-out date must be after check-in date.'
      );
      return;
    }
    if (dateConflicts.length > 0) {
      const first = dateConflicts[0];
      toast.err(
        fr
          ? `Dates bloquées (${formatDate(first.startDate, language)} → ${formatDate(first.endDate, language)}) par ${first.userName || 'un client'}.`
          : `Dates already blocked (${formatDate(first.startDate, language)} → ${formatDate(first.endDate, language)}) by ${first.userName || 'another guest'}.`
      );
      return;
    }

    setSending(true);
    const isEditing = Boolean(editingContractId);
    const archivingSigned = !isEditing && markAsSignedOnCreate;
    const tid = toast.loading(
      isEditing
        ? fr
          ? 'Enregistrement des modifications...'
          : 'Saving contract changes...'
        : archivingSigned
          ? fr
            ? 'Enregistrement de la réservation signée...'
            : 'Saving signed reservation...'
          : fr
            ? 'Création du contrat sécurisé...'
            : 'Creating secure contract...',
      { variant: isEditing ? 'update' : 'create' }
    );
    try {
      const payload = isEditing
        ? {
            kind: 'contract.update',
            id: editingContractId,
            guestName: guestName.trim(),
            guestEmail: guestEmail.trim(),
            guestPhone: guestPhone.trim(),
            propertyId: prop?.id ?? '',
            propertyName: prop?.name ?? '',
            contractType,
            title: title.trim(),
            startDate,
            endDate,
            rentMad: Number(rentMad) || 0,
            depositMad: requireDeposit ? Number(depositMad) || 0 : 0,
            adultsCount: Math.max(1, Math.min(30, Math.round(Number(adultsCount) || 1))),
            childrenCount: Math.max(0, Math.min(Math.max(0, 30 - Math.max(1, Math.round(Number(adultsCount) || 1))), Math.round(Number(childrenCount) || 0))),
            guestsCount: Math.min(30, Math.max(1, Math.round(Number(adultsCount) || 1)) + Math.max(0, Math.round(Number(childrenCount) || 0))),
            bookingSource,
            platformFeeRate: bookingSource === 'airbnb' ? feeRatePct : 0,
            platformFeeVatRate: bookingSource === 'airbnb' ? vatRatePct : 0,
            platformFeeMad:
              bookingSource === 'airbnb' && feeOverrideMad.trim() !== ''
                ? Number(feeOverrideMad)
                : undefined,
            expiryDays,
            termsText: termsText.trim(),
            houseRuleIds: selectedRuleIds,
            customHouseRules: customHouseRules.trim(),
            documentDataUrl: docDataUrl || undefined,
            documentName: docName || undefined,
            removeDocument: removeExistingDoc && !docDataUrl,
          }
        : {
            kind: 'contract.send',
            userId: chosenClient?.id || undefined,
            guestName: recipientMode === 'registered' ? chosenClient?.fullName : guestName.trim(),
            guestEmail: recipientMode === 'registered' ? guestEmail.trim() || chosenClient?.email : guestEmail.trim(),
            guestPhone: guestPhone.trim(),
            propertyId: prop?.id ?? '',
            propertyName: prop?.name ?? '',
            contractType,
            title: title.trim(),
            startDate,
            endDate,
            rentMad: Number(rentMad) || 0,
            depositMad: requireDeposit ? Number(depositMad) || 0 : 0,
            adultsCount: Math.max(1, Math.min(30, Math.round(Number(adultsCount) || 1))),
            childrenCount: Math.max(0, Math.min(Math.max(0, 30 - Math.max(1, Math.round(Number(adultsCount) || 1))), Math.round(Number(childrenCount) || 0))),
            guestsCount: Math.min(30, Math.max(1, Math.round(Number(adultsCount) || 1)) + Math.max(0, Math.round(Number(childrenCount) || 0))),
            bookingSource,
            platformFeeRate: bookingSource === 'airbnb' ? feeRatePct : 0,
            platformFeeVatRate: bookingSource === 'airbnb' ? vatRatePct : 0,
            platformFeeMad:
              bookingSource === 'airbnb' && feeOverrideMad.trim() !== ''
                ? Number(feeOverrideMad)
                : undefined,
            expiryDays,
            termsText: termsText.trim(),
            houseRuleIds: selectedRuleIds,
            customHouseRules: customHouseRules.trim(),
            documentDataUrl: docDataUrl || undefined,
            documentName: docName || undefined,
            markAsSigned: archivingSigned,
            payoutStatus: archivingSigned ? createPayoutStatus : undefined,
          };

      const res = await fetch('/api/admin/clients', {
        method: isEditing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.contract) {
        toast.update(
          tid,
          'err',
          data.message ||
            (isEditing
              ? fr
                ? 'Modification impossible.'
                : 'Could not update contract.'
              : fr
                ? 'Création impossible.'
                : 'Could not create contract.'),
          { variant: isEditing ? 'update' : 'create' }
        );
        return;
      }
      const saved = data.contract as ClientContract;
      const ws = data?.walletSync as
        | { synced?: boolean; removed?: boolean; reason?: string; accountName?: string; amount?: number; currency?: string }
        | null
        | undefined;
      if (ws?.synced || ws?.removed) onRefreshWallet?.();
      setComposeOpen(false);
      setEditingContractId(null);
      if (!isEditing && !archivingSigned) {
        setShareTarget(saved);
      }
      const targetName = ws?.accountName || payoutAccount?.name;
      toast.update(
        tid,
        'ok',
        isEditing
          ? fr
            ? 'Contrat mis à jour avec succès.'
            : 'Contract updated successfully.'
          : archivingSigned
            ? ws?.reason === 'managed_for_other'
              ? fr
                ? 'Réservation enregistrée comme signée · exclue de Mon Argent.'
                : 'Reservation saved as signed · excluded from My Wallet.'
              : fr
                ? `Réservation enregistrée comme signée${ws?.synced && targetName ? ` · +${ws.amount ?? ''} ${ws.currency ?? 'MAD'} → ${targetName}` : ''}.`
                : `Reservation saved as signed${ws?.synced && targetName ? ` · +${ws.amount ?? ''} ${ws.currency ?? 'MAD'} → ${targetName}` : ''}.`
            : fr
              ? 'Contrat créé ! Dates bloquées et lien prêt à envoyer.'
              : 'Contract ready! Dates blocked & link ready to share.',
        { variant: isEditing ? 'update' : 'create' }
      );
      await onReload();
    } catch {
      toast.update(tid, 'err', fr ? 'Erreur réseau.' : 'Network error.', { variant: 'create' });
    } finally {
      setSending(false);
    }
  };

  const openMarkSigned = (c: ClientContract) => {
    setMarkSignedTarget(c);
    setMarkSignedPayout(c.payoutStatus === 'paid' ? 'paid' : c.bookingSource === 'airbnb' ? 'pending' : 'paid');
  };

  const confirmMarkSigned = async () => {
    if (!markSignedTarget || busyContract) return;
    const c = markSignedTarget;
    setBusyContract({ id: c.id, action: 'sign' });
    const tid = toast.loading(fr ? 'Validation manuelle du contrat...' : 'Marking contract as signed...', {
      variant: 'update',
    });
    try {
      const res = await fetch('/api/admin/clients', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          kind: 'contract.status',
          id: c.id,
          status: 'signed',
          payoutStatus: markSignedPayout,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        const ws = data?.walletSync as
          | { synced?: boolean; removed?: boolean; accountName?: string; amount?: number; currency?: string }
          | null
          | undefined;
        if (ws?.synced || ws?.removed) onRefreshWallet?.();
        const targetName = ws?.accountName || payoutAccount?.name;
        setMarkSignedTarget(null);
        toast.update(
          tid,
          'ok',
          markSignedPayout === 'paid'
            ? fr
              ? `Contrat marqué signé · Reçu${ws?.synced && targetName ? ` (+${ws.amount ?? ''} ${ws.currency ?? 'MAD'} → ${targetName})` : ''}.`
              : `Marked signed · Paid${ws?.synced && targetName ? ` (+${ws.amount ?? ''} ${ws.currency ?? 'MAD'} → ${targetName})` : ''}.`
            : fr
              ? 'Contrat marqué signé (paiement en attente).'
              : 'Contract marked signed (payout pending).',
          { variant: 'update' }
        );
        await onReload();
      } else {
        toast.update(
          tid,
          'err',
          data.message || (fr ? 'Impossible de marquer ce contrat signé.' : 'Could not mark contract signed.'),
          { variant: 'update' }
        );
      }
    } catch {
      toast.update(tid, 'err', fr ? 'Erreur réseau.' : 'Network error.', { variant: 'update' });
    } finally {
      setBusyContract(null);
    }
  };

  const reopenContract = async (id: string) => {
    if (busyContract) return;
    setBusyContract({ id, action: 'reopen' });
    const tid = toast.loading(fr ? 'Réouverture du contrat...' : 'Reopening contract...', {
      variant: 'update',
    });
    try {
      const res = await fetch('/api/admin/clients', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ kind: 'contract.status', id, status: 'sent' }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        toast.update(
          tid,
          'ok',
          fr ? 'Contrat réouvert et dates re-bloquées.' : 'Contract reopened & dates blocked again.',
          { variant: 'update' }
        );
        await onReload();
      } else {
        toast.update(
          tid,
          'err',
          data.message || (fr ? 'Réouverture impossible.' : 'Could not reopen contract.'),
          { variant: 'update' }
        );
      }
    } catch {
      toast.update(tid, 'err', fr ? 'Erreur réseau.' : 'Network error.', { variant: 'update' });
    } finally {
      setBusyContract(null);
    }
  };

  const cancelContract = async (contract: ClientContract) => {
    const ok = await confirm({
      tone: 'warning',
      badge: fr ? 'Annulation' : 'Cancel contract',
      title: fr ? 'Annuler ce contrat ?' : 'Cancel this contract?',
      description: fr
        ? `Le contrat « ${contract.title} » sera annulé et les dates bloquées redeviendront immédiatement disponibles.`
        : `"${contract.title}" will be cancelled and its blocked dates will become available again.`,
      compareRows:
        contract.startDate || contract.endDate
          ? [
              { label: fr ? 'Arrivée' : 'Check-in', value: contract.startDate ? formatDate(contract.startDate, language) : '—' },
              { label: fr ? 'Départ' : 'Check-out', value: contract.endDate ? formatDate(contract.endDate, language) : '—' },
            ]
          : undefined,
      confirmLabel: fr ? 'Annuler & libérer les dates' : 'Cancel & free dates',
      cancelLabel: fr ? 'Garder actif' : 'Keep active',
    });
    if (!ok || busyContract) return;
    setBusyContract({ id: contract.id, action: 'cancel' });
    const tid = toast.loading(fr ? 'Annulation et libération des dates...' : 'Cancelling & freeing dates...', {
      variant: 'update',
    });
    try {
      const res = await fetch('/api/admin/clients', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ kind: 'contract.status', id: contract.id, status: 'cancelled' }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        toast.update(
          tid,
          'ok',
          fr ? 'Contrat annulé — les dates sont à nouveau libres.' : 'Contract cancelled — dates are now available.',
          { variant: 'update' }
        );
        await onReload();
      } else {
        toast.update(tid, 'err', data.message || (fr ? 'Annulation impossible.' : 'Could not cancel contract.'), {
          variant: 'update',
        });
      }
    } catch {
      toast.update(tid, 'err', fr ? 'Erreur réseau.' : 'Network error.', { variant: 'update' });
    } finally {
      setBusyContract(null);
    }
  };

  const saveContractFinancials = async () => {
    if (!inspecting || savingFinancials) return;
    setSavingFinancials(true);
    const tid = toast.loading(fr ? 'Mise à jour des frais & revenu net...' : 'Updating fees & net payout...', {
      variant: 'save',
    });
    try {
      const res = await fetch('/api/admin/clients', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          kind: 'contract.financials',
          id: inspecting.id,
          bookingSource: inspectSource,
          platformFeeRate: inspectSource === 'airbnb' ? inspectFeeRate : 0,
          platformFeeVatRate: inspectSource === 'airbnb' ? inspectVatRate : 0,
          platformFeeMad:
            inspectSource === 'airbnb' && inspectFeeOverride.trim() !== ''
              ? Number(inspectFeeOverride)
              : undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.contract) {
        toast.update(tid, 'err', data.message || (fr ? 'Enregistrement impossible.' : 'Could not save fees.'), {
          variant: 'save',
        });
        return;
      }
      const updated = data.contract as ClientContract;
      setInspecting(updated);
      toast.update(
        tid,
        'ok',
        fr
          ? `Net mis à jour : ${formatMoney(getContractNetPayout(updated), 'MAD', language)}`
          : `Net payout updated: ${formatMoney(getContractNetPayout(updated), 'MAD', language)}`,
        { variant: 'save' }
      );
      await onReload();
    } catch {
      toast.update(tid, 'err', fr ? 'Erreur réseau.' : 'Network error.', { variant: 'save' });
    } finally {
      setSavingFinancials(false);
    }
  };

  const openInspect = async (contractId: string) => {
    setLoadingInspect(true);
    try {
      const res = await fetch(`/api/admin/clients?contractId=${encodeURIComponent(contractId)}`, {
        credentials: 'same-origin',
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.contract) {
        const loaded = data.contract as ClientContract;
        setInspecting(loaded);
        setInspectSource(loaded.bookingSource === 'airbnb' ? 'airbnb' : 'direct');
        setInspectFeeRate(
          loaded.bookingSource === 'airbnb' && (loaded.platformFeeRate ?? 0) > 0
            ? Number(loaded.platformFeeRate)
            : DEFAULT_AIRBNB_HOST_FEE_PCT
        );
        setInspectVatRate(
          loaded.bookingSource === 'airbnb' && loaded.platformFeeVatRate !== undefined && loaded.platformFeeVatRate > 0
            ? Number(loaded.platformFeeVatRate)
            : DEFAULT_AIRBNB_VAT_PCT
        );
        setInspectFeeOverride('');
      } else {
        toast.err(fr ? 'Impossible de charger le contrat.' : 'Could not load contract.');
      }
    } finally {
      setLoadingInspect(false);
    }
  };

  const deleteContract = async (contract: ClientContract) => {
    const ok = await confirm({
      tone: 'danger',
      badge: fr ? 'Suppression définitive' : 'Permanent delete',
      title: fr ? 'Supprimer ce contrat ?' : 'Delete this contract?',
      description: fr
        ? `Le contrat « ${contract.title} » (${contract.userName || 'client'}) sera supprimé définitivement.`
        : `"${contract.title}" (${contract.userName || 'guest'}) will be permanently deleted.`,
      confirmLabel: fr ? 'Supprimer définitivement' : 'Delete permanently',
      cancelLabel: fr ? 'Annuler' : 'Cancel',
    });
    if (!ok || busyContract) return;
    setBusyContract({ id: contract.id, action: 'delete' });
    const tid = toast.loading(
      fr ? `Suppression de « ${contract.title} »...` : `Deleting "${contract.title}"...`,
      { variant: 'delete' }
    );
    try {
      const res = await fetch('/api/admin/clients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ kind: 'contract.delete', id: contract.id }),
      });
      if (res.ok) {
        toast.update(tid, 'ok', fr ? 'Contrat supprimé.' : 'Contract deleted.', { variant: 'delete' });
        await onReload();
      } else {
        toast.update(tid, 'err', fr ? 'Impossible de supprimer le contrat.' : 'Failed to delete contract.', {
          variant: 'delete',
        });
      }
    } catch {
      toast.update(tid, 'err', fr ? 'Erreur réseau.' : 'Network error.', { variant: 'delete' });
    } finally {
      setBusyContract(null);
    }
  };

  const syncContractKyc = async (contractId: string) => {
    if (syncingKyc) return;
    const prevStatus = contracts.find((x) => x.id === contractId)?.kycStatus;
    setSyncingKyc(true);
    setBusyContract({ id: contractId, action: 'kyc' });
    const tid = toast.loading(fr ? 'Synchronisation ID Analyzer...' : 'Syncing KYC status...', {
      variant: 'sync',
    });
    try {
      const res = await fetch('/api/admin/clients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ kind: 'contract.kyc_sync', id: contractId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.contract) {
        toast.update(tid, 'err', data.message || (fr ? 'Impossible d’actualiser le KYC.' : 'Could not sync KYC status.'), {
          variant: 'sync',
        });
        return;
      }
      const updatedContract = data.contract as ClientContract;
      setInspecting((cur) => (cur && cur.id === contractId ? updatedContract : cur));
      if (updatedContract.kycStatus === 'pending' && !data.docupassCompleted) {
        const attempts = Number(data.intermediateCount ?? 0);
        toast.update(
          tid,
          'info',
          fr
            ? attempts > 0
              ? `ID Analyzer : toujours en attente (${attempts} tentative(s) en cours).`
              : 'ID Analyzer : toujours en attente (scan non finalisé).'
            : attempts > 0
              ? `ID Analyzer: still pending (${attempts} incomplete attempt(s)).`
              : 'ID Analyzer: still pending (scan not completed yet).',
          { variant: 'sync' }
        );
      } else {
        toast.update(
          tid,
          'ok',
          fr
            ? `Statut KYC actualisé : ${updatedContract.kycStatus || 'pending'}`
            : `KYC status updated: ${updatedContract.kycStatus || 'pending'}`,
          { variant: 'sync' }
        );
        if (
          (updatedContract.kycStatus === 'approved' || updatedContract.kycStatus === 'declined') &&
          prevStatus !== updatedContract.kycStatus
        ) {
          openNotifyModal(updatedContract, updatedContract.kycStatus);
        }
      }
      await onReload();
    } catch {
      toast.update(tid, 'err', fr ? 'Erreur réseau.' : 'Network error.', { variant: 'sync' });
    } finally {
      setSyncingKyc(false);
      setBusyContract(null);
    }
  };

  const manualContractKyc = async (contractId: string, decision: 'approved' | 'declined') => {
    if (syncingKyc) return;
    const targetRow = contracts.find((x) => x.id === contractId) || (inspecting?.id === contractId ? inspecting : null);
    const idCmp = targetRow ? compareContractIdentity(targetRow) : null;
    const isApprove = decision === 'approved';
    const hasMismatch = isApprove && Boolean(idCmp?.hasMismatch);
    const hasPartial = isApprove && !hasMismatch && Boolean(idCmp?.hasPartial);
    const ok = await confirm({
      tone: hasMismatch ? 'danger' : isApprove ? (hasPartial ? 'warning' : 'success') : 'danger',
      badge: hasMismatch
        ? fr ? 'Écart d’identité détecté' : 'Identity mismatch'
        : isApprove
          ? fr ? 'Validation KYC' : 'Approve KYC'
          : fr ? 'Refus KYC' : 'Decline KYC',
      title: hasMismatch
        ? fr ? 'Valider malgré un écart ?' : 'Approve despite mismatch?'
        : isApprove
          ? fr ? 'Confirmer l’identité du client ?' : 'Approve guest identity?'
          : fr ? 'Refuser ces documents KYC ?' : 'Decline these KYC documents?',
      description: isApprove
        ? fr
          ? 'Confirmez uniquement après vérification visuelle de la CNIE ou du passeport sur ID Analyzer. La signature du contrat sera débloquée.'
          : 'Confirm only after visually verifying the CNIE or passport in ID Analyzer. Contract signing will be unlocked.'
        : fr
          ? 'Le client sera invité à envoyer de nouvelles photos nettes. Vous pourrez ensuite ajuster le motif et l’envoyer via WhatsApp ou Email.'
          : 'The guest will be asked to upload new clear photos. You can customize the exact reason right after.',
      compareRows:
        idCmp && (hasMismatch || hasPartial)
          ? [
              {
                label: fr ? 'Saisi par le client' : 'Typed by guest',
                value: idCmp.typedName || '—',
                sub: idCmp.typedDob || undefined,
                highlight: 'normal',
              },
              {
                label: fr ? 'Lu sur la pièce (CNIE)' : 'Read from ID (OCR)',
                value: idCmp.verifiedName || '—',
                sub: idCmp.verifiedDob || undefined,
                highlight: hasMismatch ? 'danger' : 'normal',
              },
            ]
          : undefined,
      note: hasMismatch
        ? fr
          ? 'Attention : le nom ou la date saisis par le client figureront tels quels sur le contrat signé.'
          : 'Warning: the name/date entered by the guest will appear on the signed contract.'
        : undefined,
      confirmLabel: hasMismatch
        ? fr ? 'Valider quand même' : 'Approve anyway'
        : isApprove
          ? fr ? 'Valider KYC' : 'Approve KYC'
          : fr ? 'Refuser les documents' : 'Decline documents',
      cancelLabel: fr ? 'Annuler' : 'Cancel',
    });
    if (!ok) return;
    setSyncingKyc(true);
    setBusyContract({ id: contractId, action: 'kyc' });
    const tid = toast.loading(
      decision === 'approved'
        ? fr ? 'Validation manuelle du KYC...' : 'Approving KYC...'
        : fr ? 'Refus du KYC...' : 'Declining KYC...',
      { variant: 'update' }
    );
    try {
      const autoDeclineIssues =
        decision === 'declined' && targetRow
          ? buildDeclineIssues(targetRow, detectDefaultDeclineReasons(targetRow), '')
          : undefined;
      const res = await fetch('/api/admin/clients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          kind: 'contract.kyc_manual',
          id: contractId,
          decision,
          ...(autoDeclineIssues ? { issues: autoDeclineIssues } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.contract) {
        toast.update(tid, 'err', data.message || (fr ? 'Impossible de mettre à jour le KYC.' : 'Could not update KYC status.'), {
          variant: 'update',
        });
        return;
      }
      const updatedContract = data.contract as ClientContract;
      setInspecting((cur) => (cur && cur.id === contractId ? updatedContract : cur));
      toast.update(
        tid,
        'ok',
        decision === 'approved'
          ? fr
            ? 'KYC approuvé manuellement — le client peut maintenant signer.'
            : 'KYC manually approved — guest can now sign.'
          : fr
            ? 'KYC marqué comme refusé.'
            : 'KYC marked as declined.',
        { variant: 'update' }
      );
      openNotifyModal(updatedContract, decision);
      await onReload();
    } catch {
      toast.update(tid, 'err', fr ? 'Erreur réseau.' : 'Network error.', { variant: 'update' });
    } finally {
      setSyncingKyc(false);
      setBusyContract(null);
    }
  };

  const saveDeclineReasonsToContract = async (target: ClientContract) => {
    if (savingDeclineReasons) return;
    setSavingDeclineReasons(true);
    try {
      const issues = buildDeclineIssues(target, declineReasons, customDeclineNote);
      const res = await fetch('/api/admin/clients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          kind: 'contract.kyc_manual',
          id: target.id,
          decision: 'declined',
          issues,
          note: customDeclineNote.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.contract) {
        toast.err(data.message || (fr ? 'Enregistrement du motif impossible.' : 'Could not save reason.'));
        return;
      }
      setDeclineReasonsSaved(true);
      setNotifyKycTarget({ contract: data.contract as ClientContract, decision: 'declined' });
      toast.ok(fr ? 'Motif affiché sur la page du client !' : 'Reason saved to guest page!');
      await onReload();
    } catch {
      toast.err(fr ? 'Erreur réseau.' : 'Network error.');
    } finally {
      setSavingDeclineReasons(false);
    }
  };

  const statusBadge = (s: ClientContract['status']) => {
    if (s === 'signed') return 'badge-success';
    if (s === 'declined' || s === 'cancelled') return 'badge-danger';
    if (s === 'viewed') return 'badge-info';
    return 'badge-warning';
  };

  const statusLabel = (s: ClientContract['status']) => {
    if (s === 'signed') return fr ? 'SIGNÉ' : 'SIGNED';
    if (s === 'declined') return fr ? 'REFUSÉ' : 'DECLINED';
    if (s === 'cancelled') return fr ? 'ANNULÉ' : 'CANCELLED';
    if (s === 'viewed') return fr ? 'OUVERT' : 'VIEWED';
    return fr ? 'ENVOYÉ' : 'SENT';
  };

  const feeRatioTotal = activeTotals.grossMad > 0 ? activeTotals.grossMad : 0;
  const netPct = feeRatioTotal > 0 ? Math.max(0, Math.min(100, Math.round((activeTotals.netMad / feeRatioTotal) * 100))) : 0;
  const feePct = feeRatioTotal > 0 ? Math.max(0, 100 - netPct) : 0;
  const pendingSignCount = counts.sent + counts.viewed;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Luxury Obsidian-Coral Contrats Hero (matching Mon Argent / Réservations / Pockets) */}
      <section className="mw-hero mh-ct-hero">
        <div className="mw-hero-glow" aria-hidden="true" />
        <div className="mw-hero-grid-tex" aria-hidden="true" />

        <div className="mw-hero-top">
          <div className="mw-hero-eyebrow">
            <span className="mw-hero-live-dot" aria-hidden="true" />
            <span>{fr ? 'CONTRATS & KYC' : 'CONTRACTS & KYC'}</span>
          </div>
          <div className="mw-hero-controls">
            <span className="mw-hero-meta-chip" style={{ height: 32 }}>
              <Lock size={11} />
              {activeTotals.blockedCount} {fr ? 'bloqué(s)' : 'blocked'}
            </span>
          </div>
        </div>

        <div className="mw-hero-stage">
          <div className="mh-fin-stage-lbl">
            <span>{fr ? 'Vous gagnez (Net)' : 'You earn (Net)'}</span>
            {activeTotals.grossMad > 0 && (
              <span className="mw-rate-pill pos">{netPct}%</span>
            )}
          </div>

          {(() => {
            const full = formatMoney(activeTotals.netMad, 'MAD', language);
            const m = /^(.+?)\s+([A-Z€$£]+)$/.exec(full.trim());
            if (!m) return <h1 className="mw-hero-balance num">{full}</h1>;
            return (
              <h1 className="mw-hero-balance num">
                <span>{m[1]}</span>
                <small className="mw-hero-cur">{m[2]}</small>
              </h1>
            );
          })()}

          <div className="mw-hero-sub">
            <span className="mh-fin-pill ok">
              <CheckCircle2 size={11} />
              {fr ? 'Brut' : 'Gross'} {formatMoney(activeTotals.grossMad, 'MAD', language)}
            </span>
            {activeTotals.feeMad > 0 && (
              <span className="mh-fin-pill neutral" style={{ color: '#fda4af', borderColor: 'rgba(255,56,92,0.32)' }}>
                -{formatMoney(activeTotals.feeMad, 'MAD', language)} {fr ? 'frais' : 'fees'}
              </span>
            )}
            {counts.kyc_review > 0 && (
              <button
                type="button"
                className="mw-hero-pending mh-res-chip-btn"
                onClick={() => setFilter('kyc_review')}
              >
                <ShieldCheck size={11} />
                {counts.kyc_review} {fr ? 'KYC à valider' : 'KYC review'}
              </button>
            )}
            {counts.past > 0 && (
              <button
                type="button"
                className="mh-fin-pill neutral mh-res-chip-btn"
                onClick={() => setFilter('past')}
              >
                <CheckCircle2 size={11} />
                {counts.past} {fr ? (counts.past > 1 ? 'terminés' : 'terminé') : 'ended'}
              </button>
            )}
          </div>

          <div className="mw-hero-flowbar" aria-hidden="true">
            {feeRatioTotal > 0 ? (
              <>
                {netPct > 0 && <span className="mw-flow-inc" style={{ width: `${netPct}%` }} />}
                {feePct > 0 && <span className="mw-flow-exp" style={{ width: `${feePct}%` }} />}
              </>
            ) : (
              <span className="mw-flow-idle" />
            )}
          </div>
        </div>

        {/* Symmetrical 4-Col Desktop / 2×2 Mobile Glass Telemetry Strip */}
        <div className="mh-fin-kpis">
          <div className="mh-fin-kpi">
            <span className="mw-hero-kpi-lbl">{fr ? 'Brut clients' : 'Gross paid'}</span>
            <strong className="num">{formatMoney(activeTotals.grossMad, 'MAD', language)}</strong>
            <small>{activeTotals.validCount} {fr ? 'actif(s)' : 'active'}</small>
          </div>
          <div className="mh-fin-kpi">
            <span className="mw-hero-kpi-lbl">{fr ? 'Frais Airbnb' : 'Airbnb fees'}</span>
            <strong className="num" style={{ color: activeTotals.feeMad > 0 ? '#fda4af' : 'rgba(248,250,252,0.82)' }}>
              {activeTotals.feeMad > 0 ? `-${formatMoney(activeTotals.feeMad, 'MAD', language)}` : formatMoney(0, 'MAD', language)}
            </strong>
            <small>{activeTotals.airbnbCount} {fr ? 'Airbnb (18,6%)' : 'Airbnb (18.6%)'}</small>
          </div>
          <div className="mh-fin-kpi">
            <span className="mw-hero-kpi-lbl">{fr ? 'En attente' : 'Pending'}</span>
            <strong className="num">{pendingSignCount}</strong>
            <small>{counts.kyc_review} {fr ? 'KYC à valider' : 'KYC review'}</small>
          </div>
          <div className="mh-fin-kpi">
            <span className="mw-hero-kpi-lbl">{fr ? 'Signés' : 'Signed'}</span>
            <strong className="num" style={{ color: counts.signed > 0 ? '#6ee7b7' : 'rgba(248,250,252,0.82)' }}>
              {counts.signed}
            </strong>
            <small>{activeTotals.blockedCount} {fr ? 'dates bloquées' : 'blocked'}</small>
          </div>
        </div>

        {/* Symmetrical 3-Tile Action Dock */}
        <div className="mh-fin-actions">
          <button type="button" className="mw-act-btn expense" onClick={openCompose}>
            <span className="mw-act-ico"><Plus size={16} /></span>
            <span>{fr ? 'Nouveau' : 'New'}</span>
          </button>
          <button
            type="button"
            className={`mw-act-btn income ${filter === 'signed' ? 'mh-act-selected' : ''}`}
            onClick={() => setFilter(filter === 'signed' ? 'all' : 'signed')}
          >
            <span className="mw-act-ico"><CheckCircle2 size={15} /></span>
            <span>{fr ? `Signés (${counts.signed})` : `Signed (${counts.signed})`}</span>
          </button>
          <button
            type="button"
            className={`mw-act-btn ghost ${filter === 'kyc_review' ? 'mh-act-selected' : ''}`}
            onClick={() => setFilter(filter === 'kyc_review' ? 'all' : 'kyc_review')}
          >
            <span className="mw-act-ico"><ShieldCheck size={15} /></span>
            <span>{fr ? `KYC (${counts.kyc_review})` : `KYC (${counts.kyc_review})`}</span>
          </button>
        </div>
      </section>

      {/* Single-Row Floating Pill Rail (never wraps!) */}
      <nav className="mw-pill-rail" role="tablist" aria-label={fr ? 'Filtres contrats' : 'Contract filters'}>
        {(
          [
            { id: 'all' as const, label: fr ? 'Tous' : 'All', count: counts.all, urgent: false },
            ...((counts.kyc_review > 0 || filter === 'kyc_review')
              ? [{ id: 'kyc_review' as const, label: fr ? 'KYC à valider' : 'KYC review', count: counts.kyc_review, urgent: counts.kyc_review > 0 }]
              : []),
            { id: 'sent' as const, label: fr ? 'Envoyés' : 'Sent', count: counts.sent, urgent: false },
            { id: 'viewed' as const, label: fr ? 'Ouverts' : 'Viewed', count: counts.viewed, urgent: false },
            { id: 'signed' as const, label: fr ? 'Signés' : 'Signed', count: counts.signed, urgent: false },
            { id: 'past' as const, label: fr ? 'Passés' : 'Past', count: counts.past, urgent: false },
            { id: 'declined' as const, label: fr ? 'Refusés' : 'Declined', count: counts.declined, urgent: false },
            { id: 'cancelled' as const, label: fr ? 'Annulés' : 'Cancelled', count: counts.cancelled, urgent: false },
          ]
        ).map((tab) => {
          const active = filter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`mw-pill-tab ${active ? 'active' : ''} ${tab.urgent && !active ? 'has-urgent' : ''}`}
              onClick={() => setFilter(tab.id)}
            >
              <span>{tab.label}</span>
              <em className={`mw-pill-count ${tab.urgent ? 'urgent' : ''}`}>{tab.count}</em>
            </button>
          );
        })}
      </nav>

      {/* Full-Width Pill Search */}
      <div className="mh-res-filterbar">
        <div className="mh-search-box mh-res-search">
          <Search size={14} />
          <input
            type="search"
            placeholder={fr ? 'Rechercher client, tél., logement...' : 'Search guest, phone, stay...'}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button
              type="button"
              className="mh-res-search-clear"
              onClick={() => setSearch('')}
              aria-label={fr ? 'Effacer' : 'Clear'}
            >
              <X size={13} />
            </button>
          )}
        </div>
      </div>

      {/* Tight System-Design Contracts Grid */}
      {filtered.length === 0 ? (
        <div className="card card-pad" style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>
          <FileSignature size={28} style={{ marginBottom: 8, opacity: 0.55 }} />
          <div style={{ fontWeight: 700, marginBottom: 4 }}>
            {filter === 'past'
              ? fr ? 'Aucun contrat passé' : 'No past contracts'
              : fr ? 'Aucun contrat trouvé' : 'No contracts found'}
          </div>
          <p style={{ margin: 0, fontSize: 13 }}>
            {filter === 'past'
              ? fr
                ? 'Les contrats dont la date de fin est dépassée apparaîtront ici automatiquement.'
                : 'Contracts whose end date has passed automatically move here.'
              : fr
                ? 'Créez un contrat avec règles personnalisées pour générer un lien WhatsApp / Email prêt à envoyer.'
                : 'Create a contract with tailored house rules to generate a WhatsApp / Email signing link.'}
          </p>
          {pastSearchMatches > 0 && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              style={{ marginTop: 12 }}
              onClick={() => setFilter('past')}
            >
              {fr
                ? `Voir ${pastSearchMatches} résultat(s) dans Passés`
                : `View ${pastSearchMatches} match(es) in Past`}
            </button>
          )}
        </div>
      ) : (
        <div className="pro-contract-grid">
          {shownContracts.map((c) => {
            const rulesCount = (c.houseRules?.length ?? 0) + (c.customHouseRules?.trim() ? 1 : 0);
            const msgLang = getContractMsgLang(c.id);
            const propRef = properties.find((p) => p.id === c.propertyId);
            const waUrl = c.shareToken
              ? buildContractWhatsAppMessage(c, msgLang)
              : '';
            const locationWaUrl = c.status === 'signed'
              ? buildWhatsAppUrl(
                  c.userPhone || '',
                  buildLocationWhatsAppMessage(c, propRef, msgLang)
                )
              : '';
            const isDeleting = busyContract?.id === c.id && busyContract.action === 'delete';
            const isReopening = busyContract?.id === c.id && busyContract.action === 'reopen';
            const isCancelling = busyContract?.id === c.id && busyContract.action === 'cancel';
            const isKycBusy = busyContract?.id === c.id && busyContract.action === 'kyc';
            const isAirbnb = c.bookingSource === 'airbnb';
            const netPayout = getContractNetPayout(c);
            const nights = computeNightsCount(c.startDate, c.endDate);
            const isEnded = isContractPast(c, today);
            const holdsDates =
              BLOCKING_CONTRACT_STATUSES.has(c.status) &&
              !isEnded &&
              Boolean(c.propertyId && c.startDate && c.endDate && c.endDate > c.startDate);
            const initials = (c.userName || 'MH')
              .split(/\s+/)
              .filter(Boolean)
              .map((w) => w[0])
              .join('')
              .slice(0, 2)
              .toUpperCase();
            const totalGuests = Math.max(1, c.guestsCount ?? 1);
            const kids = Math.max(0, Math.min(totalGuests - 1, c.childrenCount ?? 0));
            const adults = totalGuests - kids;
            const guestBadge = kids > 0
              ? fr ? `${adults} ad. + ${kids} enf.` : `${adults} ad. + ${kids} ch.`
              : `${totalGuests} ${fr ? 'pers.' : totalGuests > 1 ? 'guests' : 'guest'}`;

            return (
              <article
                key={c.id}
                className={`pro-contract-card mh-ct-card ${isEnded ? 'is-ended' : ''} ${isDeleting ? 'mh-item-deleting' : isReopening || isCancelling || isKycBusy ? 'mh-item-busy' : ''}`}
              >
                {/* Header: Guest Avatar + Name + Status Pill */}
                <div className="mh-ct-head">
                  <span className={`mh-ct-avatar ${isAirbnb ? 'airbnb' : 'direct'}`} aria-hidden="true">
                    {initials}
                  </span>
                  <div className="mh-ct-head-main">
                    <div className="mh-ct-guest-row">
                      <strong className="mh-ct-guest">{c.userName || c.title}</strong>
                      {isEnded ? (
                        <span className={`badge mh-badge-ended mh-ct-status ${c.status !== 'signed' ? 'expired' : ''}`}>
                          {c.status === 'signed' ? <CheckCircle2 size={11} /> : <Clock size={11} />}
                          {c.status === 'signed'
                            ? fr ? 'TERMINÉ' : 'ENDED'
                            : fr ? 'EXPIRÉ' : 'ENDED'}
                        </span>
                      ) : (
                        <span className={`badge ${statusBadge(c.status)} mh-ct-status`}>
                          <span className="status-dot" />
                          {statusLabel(c.status)}
                        </span>
                      )}
                    </div>
                    <div className="mh-ct-subline">
                      <span className={`mh-source-badge ${isAirbnb ? 'airbnb' : 'direct'}`}>
                        {isAirbnb ? 'Airbnb' : 'Direct'}
                      </span>
                      <span>{guestBadge}</span>
                      {(c.userPhone || c.userEmail) && (
                        <span className="mh-ct-contact">{c.userPhone || c.userEmail}</span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Single-line Property Bar + Blocked / Ended Pill */}
                {c.propertyName && (
                  <div className="mh-ct-propbar">
                    <span className="mh-ct-propname" title={c.propertyName}>
                      {c.propertyName}
                    </span>
                    {holdsDates ? (
                      <span className="mh-ct-lock">
                        <Lock size={10} />
                        {fr ? 'Bloqué' : 'Blocked'}
                      </span>
                    ) : isEnded ? (
                      <span className={`mh-ct-ended-state ${c.status === 'signed' ? 'signed' : ''}`}>
                        {c.status === 'signed' && <CheckCircle2 size={10} />}
                        {c.status === 'signed'
                          ? fr ? 'Signé' : 'Signed'
                          : fr ? 'Non signé' : 'Unsigned'}
                      </span>
                    ) : null}
                  </div>
                )}

                {c.status === 'declined' && (
                  <div className="pro-declined-banner">
                    <Ban size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                    <div>
                      <strong>
                        {fr
                          ? 'Règlement refusé — Ne pas héberger'
                          : 'House rules declined — Cannot host'}
                      </strong>
                      {c.declineReason && <div style={{ marginTop: 2 }}>« {c.declineReason} »</div>}
                    </div>
                  </div>
                )}

                {/* Tight 2-Column Dates + Net Payout Bar (zero dead whitespace!) */}
                <div className="mh-ct-metrics">
                  <div className="mh-ct-metric">
                    <span className="mh-ct-metric-lbl">
                      {fr ? 'Séjour' : 'Stay'}{nights > 0 ? ` · ${nights}n` : ''}
                    </span>
                    <strong className="mh-ct-metric-val">
                      {c.startDate ? formatDate(c.startDate, language) : '—'}
                      {c.endDate ? ` → ${formatDate(c.endDate, language)}` : ''}
                    </strong>
                  </div>
                  <div className="mh-ct-metric right">
                    <span className="mh-ct-metric-lbl">
                      {isAirbnb ? (fr ? 'Net hôte' : 'Net payout') : fr ? 'Montant' : 'Amount'}
                    </span>
                    <strong className="mh-ct-metric-val num" style={{ color: '#059669' }}>
                      {formatMoney(netPayout, 'MAD', language)}
                    </strong>
                    {isAirbnb && (
                      <span className="mh-ct-fee-line num">
                        {fr ? 'Brut' : 'Gross'} {formatMoney(c.rentMad, 'MAD', language)} · -{formatMoney(c.platformFeeMad || 0, 'MAD', language)}
                      </span>
                    )}
                  </div>
                </div>

                {/* Compact Meta Chips */}
                <div className="mh-ct-chips">
                  {rulesCount > 0 && (
                    <span
                      className={`badge ${
                        c.houseRulesAccepted
                          ? 'badge-success'
                          : c.status === 'declined'
                            ? 'badge-danger'
                            : 'badge-neutral'
                      }`}
                    >
                      <ShieldCheck size={11} />
                      {c.houseRulesAccepted
                        ? fr ? `${rulesCount} acceptées` : `${rulesCount} accepted`
                        : fr ? `${rulesCount} règle(s)` : `${rulesCount} rule(s)`}
                    </span>
                  )}
                  {c.depositMad > 0 && (
                    <span className="badge badge-neutral num">
                      {fr ? 'Caution' : 'Deposit'} {formatMoney(c.depositMad, 'MAD', language)}
                    </span>
                  )}
                  {c.hasDocument && (
                    <span className="badge badge-neutral">📄 {c.documentName || 'PDF'}</span>
                  )}
                  {c.kycStatus === 'approved' ? (
                    <span className="badge badge-success">
                      <ShieldCheck size={11} />
                      {fr ? 'KYC OK' : 'KYC OK'}
                      {c.kycFaceMatch !== null && c.kycFaceMatch !== undefined ? ` ${Math.round(c.kycFaceMatch)}%` : ''}
                      {c.kycDocNumberMasked ? ` · ${c.kycDocNumberMasked}` : ''}
                    </span>
                  ) : c.kycStatus === 'pending' ? (
                    <span className="badge badge-warning">
                      {fr ? 'KYC Attente' : 'KYC Pending'}
                    </span>
                  ) : c.kycStatus === 'review' ? (
                    <span className="badge badge-warning">
                      {fr ? 'KYC À vérifier' : 'KYC Review'}
                      {c.kycFaceMatch !== null && c.kycFaceMatch !== undefined ? ` · ${Math.round(c.kycFaceMatch)}%` : ''}
                    </span>
                  ) : c.kycStatus === 'declined' ? (
                    <span className="badge badge-danger">
                      {fr ? 'KYC Refusé' : 'KYC Declined'}
                      {c.kycFaceMatch !== null && c.kycFaceMatch !== undefined ? ` · ${Math.round(c.kycFaceMatch)}%` : ''}
                    </span>
                  ) : c.hasGuestIdDoc ? (
                    <span className="badge badge-info">
                      🔒 ID ({c.guestIdNumber || 'verified'})
                    </span>
                  ) : null}
                  {c.hasSignature && (
                    <span className="badge badge-success">
                      ✍️ {c.signedAt ? formatDate(c.signedAt, language) : 'Signed'}
                    </span>
                  )}
                </div>

                {(c.kycReference || c.kycTransactionId) && (c.status === 'sent' || c.status === 'viewed') && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      flexWrap: 'wrap',
                      padding: '7px 10px',
                      borderRadius: 10,
                      background: 'rgba(245, 158, 11, 0.08)',
                      border: '1px solid rgba(217, 119, 6, 0.25)',
                      fontSize: 11.6,
                    }}
                  >
                    <span style={{ color: '#92400e', fontWeight: 600 }}>
                      {c.kycTransactionId
                        ? `ID Analyzer · ${c.kycTransactionId.slice(0, 10)}`
                        : fr
                          ? 'Session ID Analyzer ouverte'
                          : 'ID Analyzer session active'}
                    </span>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <a
                        href={ID_ANALYZER_PORTAL_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn-secondary btn-sm"
                        style={{ fontSize: 11.3, padding: '3px 9px', textDecoration: 'none' }}
                      >
                        <ExternalLink size={11} />
                        <span>{fr ? 'Ouvrir ID Analyzer' : 'Open ID Analyzer'}</span>
                      </a>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        style={{ fontSize: 11.3, padding: '3px 9px' }}
                        disabled={syncingKyc}
                        onClick={() => void syncContractKyc(c.id)}
                      >
                        <RefreshCw size={11} className={isKycBusy ? 'spin' : undefined} />
                        <span>{isKycBusy ? (fr ? 'Sync...' : 'Syncing...') : fr ? 'Sync ID Analyzer' : 'Sync ID Analyzer'}</span>
                      </button>
                    </div>
                  </div>
                )}

                {c.kycStatus === 'approved' && (c.status === 'sent' || c.status === 'viewed') && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      flexWrap: 'wrap',
                      padding: '8px 10px',
                      borderRadius: 10,
                      background: 'rgba(16, 185, 129, 0.09)',
                      border: '1px solid rgba(5, 150, 105, 0.3)',
                      fontSize: 11.8,
                    }}
                  >
                    <span style={{ color: '#047857', fontWeight: 700 }}>
                      {fr ? 'KYC validé — en attente de signature client' : 'KYC approved — awaiting guest signature'}
                    </span>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ background: '#16a34a', color: '#fff', borderColor: '#16a34a', fontSize: 11.5, padding: '4px 10px' }}
                      onClick={() => openNotifyModal(c, 'approved')}
                    >
                      <MessageCircle size={12} />
                      <span>{fr ? 'Prévenir client' : 'Notify guest'}</span>
                    </button>
                  </div>
                )}

                {(c.kycVerifiedName || c.kycDob) && (c.status === 'sent' || c.status === 'viewed') && (() => {
                  const idCmp = compareContractIdentity(c);
                  const stateCls = idCmp.hasMismatch ? 'mismatch' : idCmp.hasPartial ? 'partial' : idCmp.nameStatus === 'match' ? 'match' : '';
                  const headColor = idCmp.hasMismatch ? '#b91c1c' : idCmp.hasPartial ? '#92400e' : idCmp.nameStatus === 'match' ? '#047857' : 'var(--text-secondary)';
                  const headText = idCmp.hasMismatch
                    ? idCmp.nameStatus === 'mismatch' && idCmp.dobStatus === 'mismatch'
                      ? fr ? '⚠️ Nom et date différents — vérifier avant d’accepter' : '⚠️ Name & DOB mismatch — check before approving'
                      : idCmp.nameStatus === 'mismatch'
                        ? fr ? '⚠️ Nom différent de la pièce — vérifier !' : '⚠️ Name does not match ID — check!'
                        : fr ? '⚠️ Date de naissance différente de la pièce !' : '⚠️ DOB does not match ID!'
                    : idCmp.hasPartial
                      ? fr ? 'Orthographe proche — vérifier avant d’accepter' : 'Close spelling — check before approving'
                      : idCmp.nameStatus === 'match'
                        ? fr ? 'Identité conforme à la pièce (OCR)' : 'Name matches ID (OCR)'
                        : fr ? 'Comparaison identité (OCR)' : 'Identity check (OCR)';
                  return (
                    <div className={`mh-id-compare ${stateCls}`}>
                      <div className="mh-id-compare-head" style={{ color: headColor }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                          {idCmp.hasMismatch ? <AlertTriangle size={13} /> : idCmp.nameStatus === 'match' ? <CheckCircle2 size={13} /> : <ShieldCheck size={13} />}
                          <span>{headText}</span>
                        </span>
                        {idCmp.dobStatus === 'match' && (
                          <span style={{ fontSize: 10.5, color: '#047857' }}>
                            {fr ? 'Date OK' : 'DOB OK'}
                          </span>
                        )}
                      </div>
                      <div className="mh-id-compare-grid">
                        <div className="mh-id-compare-cell">
                          <span className="mh-id-compare-label">{fr ? 'Saisi par le client' : 'Typed by guest'}</span>
                          <span className="mh-id-compare-val">{idCmp.typedName || '—'}</span>
                          {idCmp.typedDob && (
                            <span className="mono" style={{ fontSize: 10.8, color: idCmp.dobStatus === 'mismatch' ? '#b91c1c' : 'var(--text-muted)' }}>
                              {idCmp.typedDob}
                            </span>
                          )}
                        </div>
                        <div className="mh-id-compare-cell">
                          <span className="mh-id-compare-label">{fr ? 'Lu sur la pièce (CNIE)' : 'Read from ID (OCR)'}</span>
                          <span className="mh-id-compare-val" style={{ color: idCmp.nameStatus === 'mismatch' ? '#b91c1c' : undefined }}>
                            {idCmp.verifiedName || '—'}
                          </span>
                          {idCmp.verifiedDob && (
                            <span className="mono" style={{ fontSize: 10.8, color: idCmp.dobStatus === 'mismatch' ? '#b91c1c' : 'var(--text-muted)' }}>
                              {idCmp.verifiedDob}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {(c.kycStatus === 'review' || c.kycStatus === 'declined') && (c.status === 'sent' || c.status === 'viewed') && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      flexWrap: 'wrap',
                      padding: '8px 10px',
                      borderRadius: 10,
                      background: 'rgba(245, 158, 11, 0.1)',
                      border: '1px solid rgba(217, 119, 6, 0.35)',
                      fontSize: 11.8,
                    }}
                  >
                    <span style={{ color: '#92400e', fontWeight: 700 }}>
                      {c.kycStatus === 'declined'
                        ? fr
                          ? 'KYC refusé — nouvelles photos requises'
                          : 'KYC declined — new ID photos needed'
                        : fr
                          ? `Validation admin requise${c.kycFaceMatch !== null && c.kycFaceMatch !== undefined ? ` (visage ${Math.round(c.kycFaceMatch)}%)` : ''}`
                          : `Admin review needed${c.kycFaceMatch !== null && c.kycFaceMatch !== undefined ? ` (face ${Math.round(c.kycFaceMatch)}%)` : ''}`}
                    </span>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <a
                        href={ID_ANALYZER_PORTAL_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn-secondary btn-sm"
                        style={{ fontSize: 11.3, padding: '4px 9px', textDecoration: 'none' }}
                      >
                        <ExternalLink size={11} />
                        <span>ID Analyzer</span>
                      </a>
                      {c.kycStatus === 'declined' && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          style={{ fontSize: 11.3, padding: '4px 9px', color: '#92400e', borderColor: 'rgba(217, 119, 6, 0.45)' }}
                          onClick={() => openNotifyModal(c, 'declined')}
                        >
                          <MessageCircle size={11} />
                          <span>{fr ? 'Prévenir client' : 'Notify guest'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ background: '#059669', color: '#fff', borderColor: '#059669', fontSize: 11.5, padding: '4px 10px' }}
                        disabled={syncingKyc}
                        onClick={() => void manualContractKyc(c.id, 'approved')}
                      >
                        {isKycBusy ? <Loader2 size={12} className="spin" /> : <ShieldCheck size={12} />}
                        <span>{fr ? 'Valider KYC' : 'Approve KYC'}</span>
                      </button>
                      {c.kycStatus === 'review' && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ color: '#b91c1c', fontSize: 11.5, padding: '4px 8px' }}
                          disabled={syncingKyc}
                          onClick={() => void manualContractKyc(c.id, 'declined')}
                        >
                          {fr ? 'Refuser' : 'Decline'}
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {c.status === 'signed' ? (
                  <div className="mh-ct-loc-strip">
                    <span className="mh-ct-loc-label">
                      <MapPin size={13} />
                      <span>{fr ? 'Contrat signé · Localisation client' : 'Signed · Guest location'}</span>
                    </span>
                    <a
                      href={locationWaUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-sm mh-ct-loc-btn"
                      title={
                        fr
                          ? `Renvoyer la localisation sur WhatsApp (${msgLang.toUpperCase()})`
                          : `Send location on WhatsApp (${msgLang.toUpperCase()})`
                      }
                    >
                      <MapPin size={12} />
                      <span>{fr ? 'Localisation' : 'Location'}</span>
                    </a>
                  </div>
                ) : (
                  <div className="mh-ct-sign-strip">
                    <span className="mh-ct-sign-label">
                      <CheckCircle2 size={13} />
                      <span>{fr ? 'Ancienne résa ou déjà signé ?' : 'Past stay or already signed?'}</span>
                    </span>
                    <button
                      type="button"
                      className="btn btn-sm mh-ct-sign-btn"
                      disabled={isDeleting || isCancelling || isReopening || busyContract?.id === c.id}
                      onClick={() => openMarkSigned(c)}
                    >
                      {busyContract?.id === c.id && busyContract.action === 'sign' ? (
                        <Loader2 size={12} className="spin" />
                      ) : (
                        <CheckCircle2 size={12} />
                      )}
                      <span>{fr ? 'Marquer signé' : 'Mark signed'}</span>
                    </button>
                  </div>
                )}

                <div className="mh-ct-foot">
                  <div className="mh-ct-foot-left">
                    {c.shareToken && c.status !== 'cancelled' && (
                      <>
                        <a
                          href={buildWhatsAppUrl(c.userPhone || '', waUrl)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-sm mh-ct-wa-btn"
                          title={
                            fr
                              ? `Envoyer sur WhatsApp (${msgLang.toUpperCase()})`
                              : `Send via WhatsApp (${msgLang.toUpperCase()})`
                          }
                        >
                          <MessageCircle size={13} />
                          <span>WhatsApp</span>
                        </a>
                        <button
                          type="button"
                          className="mh-ct-lang-btn"
                          onClick={() => setContractMsgLang(c.id, msgLang === 'fr' ? 'en' : 'fr')}
                          title={
                            fr
                              ? 'Changer la langue du message client (FR / EN)'
                              : 'Switch guest message language (FR / EN)'
                          }
                        >
                          {msgLang.toUpperCase()}
                        </button>
                        <a
                          href={buildContractEmailHref(c, msgLang)}
                          className="mh-ct-ico-btn"
                          title={`Email (${msgLang.toUpperCase()})`}
                          aria-label="Email"
                        >
                          <Mail size={14} />
                        </a>
                        <button
                          type="button"
                          className="mh-ct-ico-btn"
                          onClick={() => void copyShareLink(c)}
                          title={fr ? `Copier le lien (${msgLang.toUpperCase()})` : `Copy link (${msgLang.toUpperCase()})`}
                          aria-label={fr ? 'Copier le lien' : 'Copy link'}
                        >
                          {copiedId === c.id ? <Check size={14} /> : <Copy size={14} />}
                        </button>
                      </>
                    )}
                  </div>

                  <div className="mh-ct-foot-right">
                    {c.status !== 'signed' && (
                      <button
                        type="button"
                        className="mh-ct-ico-btn"
                        disabled={isDeleting || isCancelling}
                        onClick={() => openEditContract(c)}
                        title={fr ? 'Modifier avant signature' : 'Edit before signing'}
                        aria-label={fr ? 'Modifier' : 'Edit'}
                      >
                        <Pencil size={13} />
                      </button>
                    )}
                    {(c.status === 'sent' || c.status === 'viewed') && (
                      <button
                        type="button"
                        className="mh-ct-ico-btn"
                        disabled={isDeleting || isCancelling}
                        onClick={() => void cancelContract(c)}
                        title={fr ? 'Annuler & libérer les dates' : 'Cancel & free dates'}
                        aria-label={fr ? 'Annuler' : 'Cancel'}
                      >
                        {isCancelling ? <Loader2 size={13} className="spin" /> : <Ban size={13} />}
                      </button>
                    )}
                    {(c.status === 'declined' || c.status === 'cancelled') && (
                      <button
                        type="button"
                        className="mh-ct-ico-btn"
                        disabled={isDeleting || isReopening}
                        onClick={() => void reopenContract(c.id)}
                        title={fr ? 'Réouvrir' : 'Reopen'}
                        aria-label={fr ? 'Réouvrir' : 'Reopen'}
                      >
                        {isReopening ? <Loader2 size={13} className="spin" /> : <RotateCcw size={13} />}
                      </button>
                    )}
                    {c.status === 'signed' && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        style={{ height: 32, padding: '0 10px' }}
                        disabled={loadingInspect || isDeleting}
                        onClick={() => void openInspect(c.id)}
                      >
                        <Eye size={13} />
                        <span>{fr ? 'Voir' : 'Inspect'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      className="mh-ct-ico-btn danger"
                      disabled={isDeleting}
                      onClick={() => void deleteContract(c)}
                      title={fr ? 'Supprimer' : 'Delete'}
                      aria-label={fr ? 'Supprimer' : 'Delete'}
                    >
                      {isDeleting ? <Loader2 size={13} className="spin" /> : <Trash2 size={13} />}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {filtered.length > 0 && (
        <LoadMoreBar
          shown={shownContracts.length}
          total={filtered.length}
          step={CT_PAGE_SIZE}
          fr={fr}
          standalone
          onMore={() =>
            setCtLimitState((prev) => ({
              key: ctFilterKey,
              count: (prev.key === ctFilterKey ? prev.count : CT_PAGE_SIZE) + CT_PAGE_SIZE,
            }))
          }
          onReset={() => setCtLimitState({ key: ctFilterKey, count: CT_PAGE_SIZE })}
        />
      )}

      {/* Compose & Send Contract Modal */}
      {composeOpen && (
        <div className="auth-modal-backdrop" onClick={() => setComposeOpen(false)}>
          <form
            className="mk-modal-card"
            style={{ padding: 24, maxWidth: 820, maxHeight: '92vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 14 }}
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => void sendContract(e)}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
                  {editingContractId ? <Pencil size={18} color="#FF385C" /> : <Send size={18} color="#FF385C" />}
                  <span>
                    {editingContractId
                      ? fr
                        ? 'Modifier le contrat (avant signature)'
                        : 'Edit Contract (Before Signature)'
                      : fr
                        ? 'Préparer & envoyer un contrat'
                        : 'Prepare & Send Guest Contract'}
                  </span>
                </h2>
                <p style={{ margin: '3px 0 0', fontSize: 12.5, color: 'var(--text-muted)' }}>
                  {editingContractId
                    ? fr
                      ? 'Modifiez les dates, montants, règles ou coordonnées tant que le client n’a pas encore signé. Le lien reste identique.'
                      : 'Update dates, pricing, rules, or guest info while unsigned. The existing share link stays active.'
                    : fr
                      ? 'Personnalisez les règles de la maison pour ce client et obtenez un lien direct WhatsApp & Email.'
                      : 'Customize house rules per guest and generate a direct WhatsApp & Email signing link.'}
                </p>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setComposeOpen(false)}>
                <X size={16} />
              </button>
            </div>

            {/* Recipient Mode (hidden when editing existing contract) */}
            {!editingContractId && (
              <div>
                <span className="label">{fr ? 'Destinataire' : 'Recipient Mode'}</span>
                <div className="pro-recipient-toggle">
                  <button
                    type="button"
                    className={recipientMode === 'direct' ? 'active' : ''}
                    onClick={() => setRecipientMode('direct')}
                  >
                    {fr ? '📱 Client direct (WhatsApp / Email)' : '📱 Direct Guest (WhatsApp / Email)'}
                  </button>
                  <button
                    type="button"
                    className={recipientMode === 'registered' ? 'active' : ''}
                    onClick={() => {
                      setRecipientMode('registered');
                      if (clients[0]) handleSelectRegisteredClient(userId || clients[0].id);
                    }}
                    disabled={clients.length === 0}
                  >
                    {fr ? `👤 Compte inscrit (${clients.length})` : `👤 Registered Account (${clients.length})`}
                  </button>
                </div>
              </div>
            )}

            {recipientMode === 'registered' && clients.length > 0 ? (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10 }}>
                <label className="form-group" style={{ margin: 0 }}>
                  <span className="label">{fr ? 'Client inscrit *' : 'Select Guest *'}</span>
                  <select className="select" value={userId} onChange={(e) => handleSelectRegisteredClient(e.target.value)}>
                    {clients.map((cl) => (
                      <option key={cl.id} value={cl.id}>
                        {cl.fullName} ({cl.email})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="form-group" style={{ margin: 0 }}>
                  <span className="label">{fr ? 'WhatsApp (optionnel)' : 'WhatsApp Phone'}</span>
                  <input className="input" placeholder="+212 6 00 00 00 00" value={guestPhone} onChange={(e) => setGuestPhone(e.target.value)} />
                </label>
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 10 }}>
                <label className="form-group" style={{ margin: 0 }}>
                  <span className="label">{fr ? 'Nom complet du client *' : 'Guest Full Name *'}</span>
                  <input className="input" required placeholder="Ex : Youssef El Amrani" value={guestName} onChange={(e) => setGuestName(e.target.value)} />
                </label>
                <label className="form-group" style={{ margin: 0 }}>
                  <span className="label">{fr ? 'Téléphone WhatsApp' : 'WhatsApp Phone'}</span>
                  <input className="input" placeholder="+212 6 00 00 00 00" value={guestPhone} onChange={(e) => setGuestPhone(e.target.value)} />
                </label>
                <label className="form-group" style={{ margin: 0 }}>
                  <span className="label">Email</span>
                  <input type="email" className="input" placeholder="guest@email.com" value={guestEmail} onChange={(e) => setGuestEmail(e.target.value)} />
                </label>
              </div>
            )}

            {/* Stay & Dates */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
              <label className="form-group" style={{ margin: 0 }}>
                <span className="label">{fr ? 'Villa / Appartement' : 'Property / Stay'}</span>
                <select className="select" value={propertyId} onChange={(e) => handlePropertySelect(e.target.value)}>
                  <option value="">{fr ? '— Sans bien spécifique —' : '— Custom / None —'}</option>
                  {properties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.neighborhood || p.city})
                    </option>
                  ))}
                </select>
              </label>
              <label className="form-group" style={{ margin: 0 }}>
                <span className="label">{fr ? 'Titre du contrat *' : 'Contract Title *'}</span>
                <input className="input" required value={title} onChange={(e) => setTitle(e.target.value)} />
              </label>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(125px, 1fr))', gap: 10 }}>
              <label className="form-group" style={{ margin: 0 }}>
                <span className="label">Type</span>
                <select className="select" value={contractType} onChange={(e) => setContractType(e.target.value as ClientContract['contractType'])}>
                  <option value="villa_rental">Villa Rental</option>
                  <option value="private_room">{fr ? 'Chambre privée (appart. partagé)' : 'Private room (shared apt)'}</option>
                  <option value="short_stay">Short Stay</option>
                  <option value="long_term">Long-Term</option>
                  <option value="commercial">Commercial</option>
                  <option value="custom">Custom</option>
                </select>
              </label>
              <label className="form-group" style={{ margin: 0 }}>
                <span className="label">{fr ? 'Arrivée (check-in)' : 'Check-in'}</span>
                <input
                  type="date"
                  className="input"
                  value={startDate}
                  onChange={(e) => {
                    const nextStart = e.target.value;
                    if (!isValidDateStr(nextStart)) {
                      setStartDate(nextStart);
                      return;
                    }
                    const nextEnd =
                      isValidDateStr(endDate) && endDate > nextStart
                        ? endDate
                        : addDaysIso(nextStart, 1);
                    handleDatesChange(nextStart, nextEnd);
                  }}
                />
              </label>
              <label className="form-group" style={{ margin: 0 }}>
                <span className="label">{fr ? 'Départ (check-out)' : 'Check-out'}</span>
                <input
                  type="date"
                  className="input"
                  min={isValidDateStr(startDate) ? addDaysIso(startDate, 1) : undefined}
                  value={
                    isValidDateStr(startDate) && isValidDateStr(endDate) && endDate > startDate
                      ? endDate
                      : isValidDateStr(startDate)
                        ? addDaysIso(startDate, 1)
                        : endDate
                  }
                  onChange={(e) => {
                    const nextEnd = e.target.value;
                    if (!isValidDateStr(nextEnd)) return;
                    if (isValidDateStr(startDate) && nextEnd > startDate) {
                      handleDatesChange(startDate, nextEnd);
                    } else {
                      handleDatesChange(addDaysIso(nextEnd, -1), nextEnd);
                    }
                  }}
                />
              </label>
              <label className="form-group" style={{ margin: 0 }}>
                <span className="label">{fr ? 'Montant (MAD)' : 'Amount (MAD)'}</span>
                <input type="number" min={0} className="input" value={rentMad} onChange={(e) => setRentMad(Number(e.target.value))} />
              </label>
              <label className="form-group" style={{ margin: 0 }}>
                <span className="label">{fr ? 'Adultes (18+) *' : 'Adults (18+) *'}</span>
                <input
                  type="number"
                  min={1}
                  max={30}
                  required
                  className="input"
                  value={adultsCount}
                  onChange={(e) => {
                    const nextAdults = Math.max(1, Math.min(30, Number(e.target.value) || 1));
                    setAdultsCount(nextAdults);
                    setChildrenCount((prev) => Math.min(prev, Math.max(0, 30 - nextAdults)));
                  }}
                  title={
                    fr
                      ? 'Chaque adulte (18+) devra scanner sa CNIE ou son Passeport.'
                      : 'Every adult (18+) must scan a CNIE or Passport.'
                  }
                />
              </label>
              <label className="form-group" style={{ margin: 0 }}>
                <span className="label">{fr ? 'Enfants (< 18 ans)' : 'Children (< 18)'}</span>
                <input
                  type="number"
                  min={0}
                  max={Math.max(0, 30 - adultsCount)}
                  className="input"
                  value={childrenCount}
                  onChange={(e) =>
                    setChildrenCount(
                      Math.max(0, Math.min(Math.max(0, 30 - adultsCount), Number(e.target.value) || 0))
                    )
                  }
                  title={
                    fr
                      ? 'Aucun scan requis pour les enfants sans passeport (nom + date de naissance + parent présent).'
                      : 'No ID scan required for children without a passport (name + DOB + guardian confirmation).'
                  }
                />
              </label>
              <div className="form-group" style={{ margin: 0 }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 700, cursor: 'pointer', marginBottom: 4, color: 'var(--text-secondary)' }}>
                  <input
                    type="checkbox"
                    checked={requireDeposit}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setRequireDeposit(next);
                      if (next && depositMad === 0) {
                        const prop = properties.find((p) => p.id === propertyId);
                        setDepositMad(prop?.depositMad || 3000);
                      }
                    }}
                  />
                  <span>{fr ? 'Caution (optionnel)' : 'Deposit (optional)'}</span>
                </label>
                <input
                  type="number"
                  min={0}
                  className="input"
                  disabled={!requireDeposit}
                  placeholder={fr ? 'Aucune' : 'None'}
                  value={requireDeposit ? depositMad : ''}
                  onChange={(e) => setDepositMad(Number(e.target.value))}
                />
              </div>
              <label className="form-group" style={{ margin: 0 }}>
                <span className="label">{fr ? 'Validité lien' : 'Link expiry'}</span>
                <select className="select" value={expiryDays} onChange={(e) => setExpiryDays(Number(e.target.value))}>
                  <option value={7}>7 days</option>
                  <option value={14}>14 days</option>
                  <option value={30}>30 days</option>
                  <option value={60}>60 days</option>
                </select>
              </label>
            </div>

            {selectedPropObj && composeNights > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', fontSize: 12 }}>
                <span style={{ color: 'var(--text-muted)' }}>
                  <strong>{composeNights} {fr ? 'nuit(s)' : 'night(s)'}</strong>{' '}
                  ({fr ? 'arrivée' : 'check-in'}{' '}
                  {formatDate(startDate, language)} · {fr ? 'départ' : 'check-out'}{' '}
                  {formatDate(endDate, language)} {fr ? 'à 12h' : 'at 12:00'})
                  {selectedPropObj.nightlyRateMad > 0 && (
                    <>
                      {' · '}
                      {fr ? 'Tarif affiché' : 'Listed rate'} : <strong>{formatMoney(selectedPropObj.nightlyRateMad, 'MAD', language)}/{fr ? 'nuit' : 'night'}</strong>
                    </>
                  )}
                </span>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  {selectedPropObj.airbnbUrl && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      style={{ fontSize: 11.5, padding: '3px 9px' }}
                      disabled={quotingAirbnb}
                      onClick={() => void handleQuoteAirbnbDates()}
                    >
                      <RefreshCw size={12} className={quotingAirbnb ? 'spin' : undefined} />
                      <span>
                        {quotingAirbnb
                          ? fr ? 'Vérif...' : 'Checking...'
                          : fr ? 'Prix Airbnb exact' : 'Exact Airbnb price'}
                      </span>
                    </button>
                  )}
                  {selectedPropObj.nightlyRateMad > 0 && rentMad !== selectedPropObj.nightlyRateMad * composeNights && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ fontSize: 11.5, padding: '3px 9px', color: '#FF385C' }}
                      onClick={() => setRentMad(selectedPropObj.nightlyRateMad * composeNights)}
                    >
                      {fr ? `Appliquer ${formatMoney(selectedPropObj.nightlyRateMad * composeNights, 'MAD', language)}` : `Apply ${formatMoney(selectedPropObj.nightlyRateMad * composeNights, 'MAD', language)}`}
                    </button>
                  )}
                </div>
                {airbnbQuoteNote && (
                  <div style={{ width: '100%', fontSize: 11.5, fontWeight: 600, color: '#059669' }}>
                    ✓ {airbnbQuoteNote}
                  </div>
                )}
              </div>
            )}

            {/* Live Conflict Guard */}
            {invalidDateRange && (
              <div className="mh-conflict-banner" role="alert">
                <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                <div>
                  <strong>{fr ? 'Dates invalides' : 'Invalid date range'}</strong>
                  <div>{fr ? 'La date de départ doit être après la date d’arrivée.' : 'Check-out date must be after check-in date.'}</div>
                </div>
              </div>
            )}

            {dateConflicts.length > 0 && (
              <div className="mh-conflict-banner" role="alert">
                <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                <div>
                  <strong>
                    {fr
                      ? 'Impossible de créer ce contrat — Dates déjà bloquées !'
                      : 'Cannot create contract — Dates already blocked!'}
                  </strong>
                  <div style={{ marginTop: 2 }}>
                    {dateConflicts.map((cf) => (
                      <div key={cf.id}>
                        • {fr ? 'Réservé du' : 'Blocked'} <strong>{formatDate(cf.startDate, language)} → {formatDate(cf.endDate, language)}</strong> {fr ? 'pour' : 'by'} <strong>{cf.userName || 'Client'}</strong> ({cf.status === 'signed' ? (fr ? 'Signé' : 'Signed') : fr ? 'Envoyé / en cours' : 'Active / Pending'}).
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Visual Availability Calendar */}
            <ContractAvailabilityCalendar
              key={`${propertyId || 'no-prop'}-${editingContractId || 'new'}`}
              language={language}
              contracts={
                editingContractId
                  ? contracts.filter((item) => item.id !== editingContractId)
                  : contracts
              }
              propertyId={propertyId}
              startDate={startDate}
              endDate={endDate}
              onSelectRange={handleDatesChange}
            />

            {/* Booking Source & Airbnb Host Fee Earnings Calculator */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div>
                <span className="label">{fr ? 'Canal de réservation (privé — non affiché au client)' : 'Booking Source (private host payout — hidden from guest)'}</span>
                <div className="pro-recipient-toggle">
                  <button
                    type="button"
                    className={bookingSource === 'direct' ? 'active' : ''}
                    onClick={() => setBookingSource('direct')}
                  >
                    {fr ? '🤝 Direct / MarrakechHost (0% frais)' : '🤝 Direct / MarrakechHost (0% fee)'}
                  </button>
                  <button
                    type="button"
                    className={bookingSource === 'airbnb' ? 'active' : ''}
                    onClick={() => setBookingSource('airbnb')}
                  >
                    {fr ? '🏠 Airbnb (15,5% + TVA)' : '🏠 Airbnb (15.5% + VAT)'}
                  </button>
                </div>
              </div>

              {bookingSource === 'airbnb' && (
                <div className="mh-airbnb-card">
                  <div className="mh-airbnb-tabs" role="tablist">
                    <button
                      type="button"
                      className={earningsTab === 'earn' ? 'active' : ''}
                      onClick={() => setEarningsTab('earn')}
                    >
                      {fr ? 'Vous gagnez' : 'You earn'}
                    </button>
                    <button
                      type="button"
                      className={earningsTab === 'guest' ? 'active' : ''}
                      onClick={() => setEarningsTab('guest')}
                    >
                      {fr ? 'Payé par le client' : 'Guest paid'}
                    </button>
                  </div>

                  {earningsTab === 'earn' ? (
                    <>
                      <div className="mh-airbnb-hero-num net num">
                        {formatMoney(composeEarnings.exactNetPayoutMad, 'MAD', language, { decimals: 2 })}
                      </div>
                      <div className="mh-airbnb-rows">
                        <div className="mh-airbnb-row">
                          <span>
                            {composeNights > 0
                              ? fr
                                ? `${composeNights} nuit(s) tarif chambre`
                                : `${composeNights} nights room fee`
                              : fr
                                ? 'Montant brut séjour'
                                : 'Gross stay fee'}
                          </span>
                          <span className="num">{formatMoney(composeEarnings.grossMad, 'MAD', language, { decimals: 2 })}</span>
                        </div>
                        <div className="mh-airbnb-row deduct">
                          <span>
                            {fr
                              ? `Frais service hôte (${composeEarnings.feeRatePct}% + TVA ${composeEarnings.vatRatePct}%)`
                              : `Host service fee (${composeEarnings.feeRatePct}% + VAT ${composeEarnings.vatRatePct}%)`}
                          </span>
                          <span className="num">-{formatMoney(composeEarnings.exactTotalFeeMad, 'MAD', language, { decimals: 2 })}</span>
                        </div>
                        <div className="mh-airbnb-row total">
                          <span>{fr ? 'Total net (MAD)' : 'Total (MAD)'}</span>
                          <span className="num" style={{ color: '#059669' }}>
                            {formatMoney(composeEarnings.exactNetPayoutMad, 'MAD', language, { decimals: 2 })}
                          </span>
                        </div>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="mh-airbnb-hero-num num">
                        {formatMoney(composeEarnings.grossMad, 'MAD', language, { decimals: 2 })}
                      </div>
                      <div className="mh-airbnb-rows">
                        <div className="mh-airbnb-row">
                          <span>
                            {composeNights > 0
                              ? `${formatMoney(composeEarnings.grossMad / composeNights, 'MAD', language, { decimals: 2 })} × ${composeNights} ${fr ? 'nuit(s)' : 'nights'}`
                              : fr
                                ? 'Total séjour'
                                : 'Room subtotal'}
                          </span>
                          <span className="num">{formatMoney(composeEarnings.grossMad, 'MAD', language, { decimals: 2 })}</span>
                        </div>
                        <div className="mh-airbnb-row">
                          <span>{fr ? 'Frais de service voyageur' : 'Guest service fee'}</span>
                          <span className="num">{formatMoney(0, 'MAD', language, { decimals: 2 })}</span>
                        </div>
                        <div className="mh-airbnb-row total">
                          <span>{fr ? 'Total payé par le client' : 'Total (MAD)'}</span>
                          <span className="num">{formatMoney(composeEarnings.grossMad, 'MAD', language, { decimals: 2 })}</span>
                        </div>
                      </div>
                    </>
                  )}

                  <div className="mh-airbnb-controls">
                    <label className="form-group" style={{ margin: 0 }}>
                      <span className="label" style={{ fontSize: 11 }}>{fr ? 'Frais hôte (%)' : 'Host fee (%)'}</span>
                      <input
                        type="number"
                        step="0.1"
                        min={0}
                        max={50}
                        className="input"
                        value={feeRatePct}
                        onChange={(e) => {
                          setFeeRatePct(Number(e.target.value));
                          setFeeOverrideMad('');
                        }}
                      />
                    </label>
                    <label className="form-group" style={{ margin: 0 }}>
                      <span className="label" style={{ fontSize: 11 }}>{fr ? 'TVA sur frais (%)' : 'VAT on fee (%)'}</span>
                      <input
                        type="number"
                        step="1"
                        min={0}
                        max={35}
                        className="input"
                        value={vatRatePct}
                        onChange={(e) => {
                          setVatRatePct(Number(e.target.value));
                          setFeeOverrideMad('');
                        }}
                      />
                    </label>
                    <label className="form-group" style={{ margin: 0 }}>
                      <span className="label" style={{ fontSize: 11 }}>{fr ? 'Frais exacts (MAD)' : 'Exact fee (MAD)'}</span>
                      <input
                        type="number"
                        step="0.01"
                        min={0}
                        max={rentMad}
                        className="input"
                        placeholder={String(
                          computeContractEarnings({
                            rentMad,
                            bookingSource: 'airbnb',
                            feeRatePct,
                            vatRatePct,
                          }).exactTotalFeeMad
                        )}
                        value={feeOverrideMad}
                        onChange={(e) => setFeeOverrideMad(e.target.value)}
                      />
                    </label>
                  </div>
                </div>
              )}
            </div>

            {/* INTERACTIVE HOUSE RULES PICKER */}
            <div
              style={{
                padding: 16,
                borderRadius: 18,
                border: '1px solid var(--border-subtle)',
                background: 'var(--bg-subtle)',
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <div>
                  <div style={{ fontSize: 14.5, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 7 }}>
                    <ShieldCheck size={16} color="#FF385C" />
                    <span>{fr ? 'Règlement intérieur personnalisé' : 'Custom House Rules for This Guest'}</span>
                    <span className="badge badge-info">{selectedRuleIds.length} / {HOUSE_RULES_CATALOG.length}</span>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                    {fr
                      ? 'Cochez les règles à envoyer. Le client devra obligatoirement les accepter pour être hébergé.'
                      : 'Check only the rules for this booking. Guests must accept them before MarrakechHost can host them.'}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => {
                      setActivePreset('strict_all');
                      setSelectedRuleIds(HOUSE_RULES_CATALOG.map((r) => r.id));
                    }}
                  >
                    {fr ? 'Tout cocher' : 'Select all'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => {
                      setActivePreset('');
                      setSelectedRuleIds([]);
                    }}
                  >
                    {fr ? 'Vider' : 'Clear'}
                  </button>
                </div>
              </div>

              {/* 1-Click Presets */}
              <div className="pro-preset-bar">
                <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)', marginRight: 4 }}>
                  Presets:
                </span>
                {HOUSE_RULE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className={`pro-preset-pill ${activePreset === preset.id ? 'active' : ''}`}
                    onClick={() => applyPreset(preset.id)}
                  >
                    {fr ? preset.labelFr : preset.labelEn}
                  </button>
                ))}
              </div>

              {/* Categorized Checkboxes */}
              {CATEGORY_ORDER.map((cat) => {
                const rules = HOUSE_RULES_CATALOG.filter((r) => r.category === cat);
                const meta = HOUSE_RULE_CATEGORY_META[cat];
                return (
                  <div key={cat} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--text-muted)' }}>
                      {fr ? meta.labelFr : meta.labelEn}
                    </div>
                    <div className="pro-rules-grid">
                      {rules.map((rule) => {
                        const checked = selectedRuleIds.includes(rule.id);
                        return (
                          <button
                            key={rule.id}
                            type="button"
                            className={`pro-rule-toggle ${checked ? 'selected' : ''} ${rule.critical ? 'critical' : ''}`}
                            onClick={() => toggleRule(rule.id)}
                          >
                            <span className="pro-rule-check">{checked && <Check size={12} strokeWidth={3} />}</span>
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                <strong style={{ fontSize: 12.5, lineHeight: 1.25 }}>
                                  {fr ? rule.titleFr : rule.titleEn}
                                </strong>
                                {rule.critical && (
                                  <span className="pro-rule-chip-critical">
                                    {fr ? 'Essentiel' : 'Important'}
                                  </span>
                                )}
                              </div>
                              <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', lineHeight: 1.38, marginTop: 3 }}>
                                {fr ? rule.textFr : rule.textEn}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              <label className="form-group" style={{ margin: 0 }}>
                <span className="label">
                  {fr ? 'Règles spécifiques supplémentaires pour ce client (optionnel)' : 'Extra custom rules for this guest (optional)'}
                </span>
                <textarea
                  className="input"
                  rows={2}
                  placeholder={
                    fr
                      ? 'Ex : Piscine chauffée éteinte après 22h · Pas de livraison après 21h...'
                      : 'Ex: Pool heater turns off after 10 PM · No late-night deliveries...'
                  }
                  value={customHouseRules}
                  onChange={(e) => setCustomHouseRules(e.target.value)}
                />
              </label>
            </div>

            {/* Data Protection Assurance Badge */}
            <div className="pro-privacy-shield">
              <div className="pro-privacy-shield-icon">
                <ShieldCheck size={18} />
              </div>
              <div style={{ fontSize: 12, lineHeight: 1.45 }}>
                <strong>
                  {fr
                    ? 'Notice automatique de protection des données CIN / Passeport incluse'
                    : 'Protected CIN / Passport data notice included automatically'}
                </strong>
                <div style={{ color: 'var(--text-secondary)', marginTop: 2 }}>
                  {fr
                    ? 'Le client devra confirmer avoir lu que sa pièce d’identité est protégée (Loi 09-08), stockée en base sécurisée et masquée sur tout lien partagé.'
                    : 'Guests must acknowledge that their ID is protected personal data (Law 09-08), stored securely, and masked on public links.'}
                </div>
              </div>
            </div>

            <label className="form-group" style={{ margin: 0 }}>
              <span className="label">{fr ? 'Clauses générales du contrat' : 'General Contract Clauses'}</span>
              <textarea
                className="input"
                rows={4}
                value={termsText}
                onChange={(e) => setTermsText(e.target.value)}
              />
            </label>

            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '12px 14px',
                borderRadius: 14,
                border: '1px dashed rgba(20,17,15,0.22)',
                background: 'var(--bg-subtle)',
                cursor: 'pointer',
                fontSize: 13,
                fontWeight: 600,
              }}
            >
              <UploadCloud size={18} color="#FF385C" />
              <span style={{ flex: 1 }}>
                {docName
                  ? `${docName} (${fr ? 'prêt à joindre' : 'ready to attach'})`
                  : existingDocName && !removeExistingDoc
                    ? `${existingDocName} (${fr ? 'fichier actuel — cliquez pour remplacer' : 'current file — click to replace'})`
                    : fr
                      ? 'Joindre votre contrat PDF / image (optionnel · max 4 Mo)'
                      : 'Attach your contract PDF / image (optional · max 4 MB)'}
              </span>
              <input
                type="file"
                accept="application/pdf,image/png,image/jpeg,image/webp"
                style={{ display: 'none' }}
                onChange={handleDocUpload}
              />
            </label>

            {existingDocName && !docDataUrl && !removeExistingDoc && (
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: -8 }}>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ fontSize: 11.5, color: '#dc2626' }}
                  onClick={() => setRemoveExistingDoc(true)}
                >
                  <Trash2 size={12} />
                  <span>{fr ? 'Retirer le fichier actuel' : 'Remove current file'}</span>
                </button>
              </div>
            )}

            {!editingContractId && (
              <div className="mh-ct-old-box">
                <label className="mh-ct-old-check">
                  <input
                    type="checkbox"
                    checked={markAsSignedOnCreate}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setMarkAsSignedOnCreate(next);
                      if (next) setCreatePayoutStatus('paid');
                    }}
                  />
                  <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <strong style={{ fontSize: 13, color: 'var(--text-primary)' }}>
                      {fr
                        ? 'Ancienne réservation — enregistrer directement comme signée'
                        : 'Past reservation — save directly as signed'}
                    </strong>
                    <span style={{ fontSize: 11.8, color: 'var(--text-muted)', lineHeight: 1.35 }}>
                      {fr
                        ? 'Pas besoin de lien WhatsApp, d’email ou de scan CIN. Apparaît tout de suite dans Réservations & Revenus.'
                        : 'Skips WhatsApp/email requirement and ID scan. Appears immediately in Reservations & Income.'}
                    </span>
                  </span>
                </label>
                {markAsSignedOnCreate && (
                  <div className="mh-ct-old-payout-row">
                    <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)' }}>
                      {fr ? 'Statut du paiement' : 'Payment status'}
                    </span>
                    <div className="segmented" style={{ padding: 3 }}>
                      <button
                        type="button"
                        className={createPayoutStatus === 'pending' ? 'active' : ''}
                        onClick={() => setCreatePayoutStatus('pending')}
                      >
                        {fr ? 'En attente' : 'Pending'}
                      </button>
                      <button
                        type="button"
                        className={createPayoutStatus === 'paid' ? 'active' : ''}
                        onClick={() => setCreatePayoutStatus('paid')}
                      >
                        {fr
                          ? `Reçu${payoutAccount ? ` → ${payoutAccount.name}` : ''}`
                          : `Paid${payoutAccount ? ` → ${payoutAccount.name}` : ''}`}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, paddingTop: 4 }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setComposeOpen(false);
                  setEditingContractId(null);
                }}
              >
                {fr ? 'Annuler' : 'Cancel'}
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={sending || dateConflicts.length > 0 || invalidDateRange}
              >
                {sending ? (
                  <Loader2 size={14} className="spin" />
                ) : dateConflicts.length > 0 ? (
                  <Lock size={14} />
                ) : editingContractId ? (
                  <Check size={14} />
                ) : markAsSignedOnCreate ? (
                  <CheckCircle2 size={14} />
                ) : (
                  <Send size={14} />
                )}
                <span>
                  {sending
                    ? editingContractId
                      ? fr
                        ? 'Enregistrement...'
                        : 'Saving...'
                      : markAsSignedOnCreate
                        ? fr
                          ? 'Archivage...'
                          : 'Saving...'
                        : fr
                          ? 'Création...'
                          : 'Creating...'
                    : dateConflicts.length > 0
                      ? fr
                        ? 'Dates déjà bloquées'
                        : 'Dates Blocked'
                      : editingContractId
                        ? fr
                          ? 'Enregistrer les modifications'
                          : 'Save Changes'
                        : markAsSignedOnCreate
                          ? fr
                            ? 'Enregistrer comme signé'
                            : 'Save as Signed'
                          : fr
                            ? 'Créer & obtenir le lien WhatsApp / Email'
                            : 'Create & Get WhatsApp / Email Link'}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Post-Create Share Contract Link Modal (WhatsApp + Email + Copy + Preview + FR/EN Picker) */}
      {shareTarget && shareTarget.shareToken && (() => {
        const shareLang = getContractMsgLang(shareTarget.id);
        const shareUrl = getContractShareUrl(shareTarget.shareToken, shareLang);
        return (
          <div className="auth-modal-backdrop" onClick={() => setShareTarget(null)}>
            <div
              className="mk-modal-card"
              style={{ padding: 26, maxWidth: 560, display: 'flex', flexDirection: 'column', gap: 16 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                <div>
                  <span className="badge badge-success" style={{ marginBottom: 8 }}>
                    <CheckCircle2 size={12} />
                    {fr ? 'Contrat prêt à envoyer' : 'Contract Link Ready'}
                  </span>
                  <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>{shareTarget.title}</h2>
                  <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 3 }}>
                    {shareTarget.userName} · {(shareTarget.houseRules?.length ?? 0)} {fr ? 'règles sélectionnées' : 'house rules selected'}
                  </div>
                </div>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShareTarget(null)}>
                  <X size={16} />
                </button>
              </div>

              {/* Guest Message & Portal Language Picker */}
              <div className="mh-ct-share-lang-row">
                <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-secondary)' }}>
                  {fr ? 'Langue du message & du lien client' : 'Guest message & link language'}
                </span>
                <div className="segmented" style={{ padding: 3 }}>
                  <button
                    type="button"
                    className={shareLang === 'fr' ? 'active' : ''}
                    onClick={() => setContractMsgLang(shareTarget.id, 'fr')}
                  >
                    Français (FR)
                  </button>
                  <button
                    type="button"
                    className={shareLang === 'en' ? 'active' : ''}
                    onClick={() => setContractMsgLang(shareTarget.id, 'en')}
                  >
                    English (EN)
                  </button>
                </div>
              </div>

              <div className="pro-link-box">
                <span style={{ flex: 1 }}>{shareUrl}</span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => void copyShareLink(shareTarget)}
                >
                  {copiedId === shareTarget.id ? <Check size={14} /> : <Copy size={14} />}
                </button>
              </div>

              <div className="pro-share-grid">
                <a
                  href={buildWhatsAppUrl(
                    shareTarget.userPhone || '',
                    buildContractWhatsAppMessage(shareTarget, shareLang)
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="pro-share-btn whatsapp"
                >
                  <MessageCircle size={15} />
                  <span>WhatsApp ({shareLang.toUpperCase()})</span>
                </a>
                <a
                  href={buildContractEmailHref(shareTarget, shareLang)}
                  className="pro-share-btn email"
                >
                  <Mail size={15} />
                  <span>Email ({shareLang.toUpperCase()})</span>
                </a>
                <button
                  type="button"
                  className="pro-share-btn copy"
                  onClick={() => void copyShareLink(shareTarget)}
                >
                  {copiedId === shareTarget.id ? <Check size={15} /> : <Copy size={15} />}
                  <span>{fr ? 'Copier' : 'Copy Link'}</span>
                </button>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, paddingTop: 6, borderTop: '1px solid var(--border-subtle)', flexWrap: 'wrap' }}>
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  {fr
                    ? 'Le lien ouvrira automatiquement le contrat dans la langue choisie.'
                    : 'The link automatically opens the signing portal in the selected language.'}
                </div>
                {onPreviewContract ? (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      const tok = shareTarget.shareToken!;
                      setShareTarget(null);
                      onPreviewContract(tok);
                    }}
                  >
                    <ExternalLink size={13} />
                    <span>{fr ? 'Aperçu client' : 'Preview Steps'}</span>
                  </button>
                ) : (
                  <a
                    href={shareUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-secondary btn-sm"
                    style={{ textDecoration: 'none' }}
                  >
                    <ExternalLink size={13} />
                    <span>{fr ? 'Ouvrir' : 'Open Link'}</span>
                  </a>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* 1-Click Guest Notification Modal (KYC Approved / Declined) */}
      {notifyKycTarget && (() => {
        const { contract: target, decision } = notifyKycTarget;
        const isApproved = decision === 'approved';
        const activeReasons = isApproved ? [] : declineReasons;
        const activeNote = isApproved ? '' : customDeclineNote;
        const message = buildKycDecisionMessage(target, decision, language, activeReasons, activeNote);
        const waHref = buildWhatsAppUrl(target.userPhone || '', message);
        const emailHref = buildKycDecisionEmailHref(target, decision, language, activeReasons, activeNote);
        const toggleDeclineReason = (id: KycDeclineReasonId) => {
          setCopiedNotifyMsg(false);
          setDeclineReasonsSaved(false);
          setDeclineReasons((prev) =>
            prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
          );
        };
        const copyNotifyMessage = async () => {
          try {
            await navigator.clipboard.writeText(message);
            setCopiedNotifyMsg(true);
            toast.ok(fr ? 'Message copié !' : 'Message copied!');
            window.setTimeout(() => setCopiedNotifyMsg(false), 1800);
          } catch {
            toast.err(fr ? 'Copie impossible.' : 'Could not copy message.');
          }
        };
        return (
          <div className="auth-modal-backdrop" onClick={() => setNotifyKycTarget(null)}>
            <div
              className="mk-modal-card"
              style={{ padding: 26, maxWidth: 560, display: 'flex', flexDirection: 'column', gap: 16 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                <div>
                  <span
                    className={`badge ${isApproved ? 'badge-success' : 'badge-warning'}`}
                    style={{ marginBottom: 8 }}
                  >
                    {isApproved ? <CheckCircle2 size={12} /> : <AlertTriangle size={12} />}
                    {isApproved
                      ? fr
                        ? 'Documents validés — Prévenir le client'
                        : 'KYC Approved — Notify Guest'
                      : fr
                        ? 'Documents refusés — Demander nouvelles photos'
                        : 'KYC Declined — Request New Photos'}
                  </span>
                  <h2 style={{ margin: 0, fontSize: 19, fontWeight: 800 }}>
                    {target.userName || (fr ? 'Client' : 'Guest')}
                  </h2>
                  <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 3 }}>
                    {target.propertyName || target.title}
                    {target.userPhone ? ` · ${target.userPhone}` : ''}
                    {target.userEmail ? ` · ${target.userEmail}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setNotifyKycTarget(null)}
                >
                  <X size={16} />
                </button>
              </div>

              {!isApproved && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <span style={{ fontSize: 11.5, fontWeight: 800, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    {fr ? 'Motif(s) du refus (WhatsApp + page client)' : 'Rejection reason(s) (WhatsApp + guest page)'}
                  </span>
                  <div className="mh-reason-chips">
                    {KYC_DECLINE_REASON_OPTIONS.map((opt) => {
                      const active = declineReasons.includes(opt.id);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          className={`mh-reason-chip ${active ? 'active' : ''}`}
                          onClick={() => toggleDeclineReason(opt.id)}
                        >
                          {active && <Check size={11} strokeWidth={3} />}
                          <span>{fr ? opt.labelFr : opt.labelEn}</span>
                        </button>
                      );
                    })}
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    <input
                      type="text"
                      className="input"
                      style={{ fontSize: 12.5, padding: '8px 11px', flex: '1 1 200px' }}
                      placeholder={fr ? 'Précision supplémentaire (optionnel)...' : 'Extra detail (optional)...'}
                      value={customDeclineNote}
                      onChange={(e) => {
                        setCopiedNotifyMsg(false);
                        setDeclineReasonsSaved(false);
                        setCustomDeclineNote(e.target.value);
                      }}
                    />
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={savingDeclineReasons}
                      style={{
                        whiteSpace: 'nowrap',
                        borderColor: declineReasonsSaved ? 'rgba(5, 150, 105, 0.45)' : undefined,
                        color: declineReasonsSaved ? '#047857' : undefined,
                      }}
                      onClick={() => void saveDeclineReasonsToContract(target)}
                    >
                      {savingDeclineReasons ? (
                        <Loader2 size={13} className="spin" />
                      ) : declineReasonsSaved ? (
                        <CheckCircle2 size={13} />
                      ) : (
                        <ShieldCheck size={13} />
                      )}
                      <span>
                        {declineReasonsSaved
                          ? fr ? 'Affiché au client' : 'Saved on guest page'
                          : fr ? 'Afficher sur la page client' : 'Save to guest page'}
                      </span>
                    </button>
                  </div>
                </div>
              )}

              <div className="mh-kyc-msg-preview">{message}</div>

              <div className="pro-share-grid">
                <a
                  href={waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="pro-share-btn whatsapp"
                >
                  <MessageCircle size={15} />
                  <span>{fr ? 'Envoyer WhatsApp' : 'WhatsApp'}</span>
                </a>
                <a
                  href={emailHref}
                  className="pro-share-btn email"
                >
                  <Mail size={15} />
                  <span>{fr ? 'Envoyer Email' : 'Email'}</span>
                </a>
                <button
                  type="button"
                  className="pro-share-btn copy"
                  onClick={() => void copyNotifyMessage()}
                >
                  {copiedNotifyMsg ? <Check size={15} /> : <Copy size={15} />}
                  <span>{copiedNotifyMsg ? (fr ? 'Copié !' : 'Copied!') : fr ? 'Copier le message' : 'Copy Message'}</span>
                </button>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, paddingTop: 6, borderTop: '1px solid var(--border-subtle)', flexWrap: 'wrap' }}>
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  {isApproved
                    ? fr
                      ? 'La signature du client est déjà débloquée automatiquement sur son lien (actualisation toutes les 8s).'
                      : 'Signing is already unlocked automatically on the guest link (refreshes every 8s).'
                    : fr
                      ? 'Le client pourra re-soumettre de nouvelles photos directement depuis le même lien.'
                      : 'The guest can re-upload new photos straight from the same link.'}
                </span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setNotifyKycTarget(null)}
                >
                  {fr ? 'Fermer' : 'Done'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Inspect / Print Contract Modal */}
      {inspecting && (
        <div className="auth-modal-backdrop" onClick={() => setInspecting(null)}>
          <div
            className="mk-modal-card printable-document"
            style={{ padding: 24, maxWidth: 840, maxHeight: '92vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 14 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text-secondary)' }}>
                {fr ? 'Aperçu légal A4 · Auto-Entrepreneur' : 'Official A4 Legal Contract'}
                {!platformLegal.ice && (
                  <span style={{ marginLeft: 10, fontSize: 11.5, color: '#b45309', fontWeight: 600 }}>
                    ({fr ? 'Ajoutez votre ICE dans Paramètres' : 'Add your ICE in Settings'})
                  </span>
                )}
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {inspecting.documentDataUrl && (
                  <a
                    href={inspecting.documentDataUrl}
                    download={inspecting.documentName || 'contract'}
                    className="btn btn-secondary btn-sm"
                    style={{ textDecoration: 'none' }}
                  >
                    <Download size={13} />
                    <span>{inspecting.documentName || 'PDF'}</span>
                  </a>
                )}
                {inspecting.guestIdDocDataUrl && !inspecting.guestIdDocDataUrl.startsWith('data:image/') && (
                  <a
                    href={inspecting.guestIdDocDataUrl}
                    download={inspecting.guestIdDocName || 'guest-id.pdf'}
                    className="btn btn-secondary btn-sm"
                    style={{ textDecoration: 'none' }}
                  >
                    <FileText size={13} />
                    <span>{fr ? 'PDF Identité' : 'ID PDF'}</span>
                  </a>
                )}
                {(inspecting.kycReference || inspecting.kycTransactionId) && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={syncingKyc}
                    onClick={() => void syncContractKyc(inspecting.id)}
                  >
                    <RefreshCw size={13} className={busyContract?.id === inspecting.id && busyContract.action === 'kyc' ? 'spin' : undefined} />
                    <span>{syncingKyc ? (fr ? 'Sync...' : 'Syncing...') : fr ? 'Sync ID Analyzer' : 'Sync ID Analyzer'}</span>
                  </button>
                )}
                {inspecting.kycStatus !== 'approved' && (inspecting.status === 'sent' || inspecting.status === 'viewed') && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ borderColor: 'rgba(16, 185, 129, 0.5)', color: '#047857' }}
                    disabled={syncingKyc}
                    onClick={() => void manualContractKyc(inspecting.id, 'approved')}
                  >
                    {syncingKyc ? <Loader2 size={13} className="spin" /> : <ShieldCheck size={13} />}
                    <span>{fr ? 'Valider KYC' : 'Approve KYC'}</span>
                  </button>
                )}
                {inspecting.status === 'signed' && (
                  <a
                    href={buildWhatsAppUrl(
                      inspecting.userPhone || '',
                      buildLocationWhatsAppMessage(
                        inspecting,
                        properties.find((p) => p.id === inspecting.propertyId),
                        getContractMsgLang(inspecting.id)
                      )
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-sm mh-ct-loc-btn"
                  >
                    <MapPin size={13} />
                    <span>{fr ? 'Localisation' : 'Location'}</span>
                  </a>
                )}
                <PdfExportButton
                  targetSelector=".printable-document .legal-doc"
                  filename={`Contrat-${inspecting.id.slice(0, 8).toUpperCase()}-${inspecting.userName || 'client'}`}
                  title={inspecting.title}
                  label={fr ? 'Imprimer / PDF' : 'Print / Save PDF'}
                  loadingLabel={fr ? 'PDF...' : 'PDF...'}
                />
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setInspecting(null)}>
                  <X size={16} />
                </button>
              </div>
            </div>

            {/* Admin-only Host Payout Bar (hidden when printing & never visible to guest) */}
            {(() => {
              const preview = computeContractEarnings({
                rentMad: inspecting.rentMad,
                bookingSource: inspectSource,
                feeRatePct: inspectFeeRate,
                vatRatePct: inspectVatRate,
                feeOverrideMad: inspectFeeOverride.trim() === '' ? null : Number(inspectFeeOverride),
              });
              return (
                <div className="mh-inspect-earn no-print">
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: 12.5 }}>{fr ? 'Revenu hôte (privé)' : 'Host Payout (private)'}</strong>
                      <div className="segmented" style={{ padding: 2 }}>
                        <button
                          type="button"
                          className={inspectSource === 'direct' ? 'active' : ''}
                          onClick={() => setInspectSource('direct')}
                        >
                          Direct
                        </button>
                        <button
                          type="button"
                          className={inspectSource === 'airbnb' ? 'active' : ''}
                          onClick={() => setInspectSource('airbnb')}
                        >
                          Airbnb
                        </button>
                      </div>
                    </div>
                    <div className="num" style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                      {fr ? 'Brut' : 'Gross'} <strong>{formatMoney(preview.grossMad, 'MAD', language)}</strong>
                      {inspectSource === 'airbnb' && (
                        <>
                          {' · '}
                          <span style={{ color: '#dc2626', fontWeight: 700 }}>
                            {fr ? 'Frais' : 'Fee'} -{formatMoney(preview.totalFeeMad, 'MAD', language)}
                          </span>
                        </>
                      )}
                      {' · '}
                      <span style={{ color: '#059669', fontWeight: 800 }}>
                        {fr ? 'Vous gagnez' : 'You earn'} {formatMoney(preview.netPayoutMad, 'MAD', language)}
                      </span>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    {inspectSource === 'airbnb' && (
                      <>
                        <input
                          type="number"
                          step="0.1"
                          min={0}
                          max={50}
                          className="input"
                          style={{ width: 68, padding: '5px 8px', fontSize: 12 }}
                          title={fr ? 'Frais hôte (%)' : 'Host fee (%)'}
                          value={inspectFeeRate}
                          onChange={(e) => {
                            setInspectFeeRate(Number(e.target.value));
                            setInspectFeeOverride('');
                          }}
                        />
                        <input
                          type="number"
                          step="1"
                          min={0}
                          max={35}
                          className="input"
                          style={{ width: 60, padding: '5px 8px', fontSize: 12 }}
                          title={fr ? 'TVA (%)' : 'VAT (%)'}
                          value={inspectVatRate}
                          onChange={(e) => {
                            setInspectVatRate(Number(e.target.value));
                            setInspectFeeOverride('');
                          }}
                        />
                        <input
                          type="number"
                          min={0}
                          max={inspecting.rentMad}
                          className="input"
                          style={{ width: 82, padding: '5px 8px', fontSize: 12 }}
                          placeholder={String(preview.totalFeeMad)}
                          title={fr ? 'Frais exacts (MAD)' : 'Exact fee (MAD)'}
                          value={inspectFeeOverride}
                          onChange={(e) => setInspectFeeOverride(e.target.value)}
                        />
                      </>
                    )}
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={savingFinancials}
                      onClick={() => void saveContractFinancials()}
                    >
                      {savingFinancials ? <Loader2 size={12} className="spin" /> : <Check size={12} />}
                      <span>{fr ? 'Enregistrer' : 'Save'}</span>
                    </button>
                  </div>
                </div>
              );
            })()}

            <LegalContractDocument
              contract={inspecting}
              platform={platformLegal}
              language={language}
              showRawIdDoc
            />
          </div>
        </div>
      )}

      {/* Manual Mark Signed Confirmation Modal */}
      {markSignedTarget && (() => {
        const netMad = getContractNetPayout(markSignedTarget);
        const isSigningThis = busyContract?.id === markSignedTarget.id && busyContract.action === 'sign';
        return (
          <div className="auth-modal-backdrop" onClick={() => !isSigningThis && setMarkSignedTarget(null)}>
            <div
              className="mk-modal-card"
              style={{ padding: 24, maxWidth: 460, display: 'flex', flexDirection: 'column', gap: 14 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                <div>
                  <span className="badge badge-success" style={{ marginBottom: 8 }}>
                    <CheckCircle2 size={12} />
                    {fr ? 'Validation manuelle' : 'Manual Confirmation'}
                  </span>
                  <h2 style={{ margin: 0, fontSize: 19, fontWeight: 800 }}>
                    {fr ? 'Marquer ce contrat signé ?' : 'Mark this contract signed?'}
                  </h2>
                  <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 4 }}>
                    {markSignedTarget.userName || '—'} · {markSignedTarget.propertyName || '—'}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={isSigningThis}
                  onClick={() => setMarkSignedTarget(null)}
                >
                  <X size={16} />
                </button>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: 8,
                  padding: '10px 12px',
                  borderRadius: 12,
                  background: 'var(--bg-subtle)',
                  border: '1px solid var(--border-subtle)',
                  fontSize: 12.5,
                }}
              >
                <div>
                  <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    {fr ? 'Dates' : 'Dates'}
                  </div>
                  <div style={{ fontWeight: 700, marginTop: 2 }}>
                    {markSignedTarget.startDate ? formatDate(markSignedTarget.startDate, language) : '—'}
                    {markSignedTarget.endDate ? ` → ${formatDate(markSignedTarget.endDate, language)}` : ''}
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    {fr ? 'Net hôte' : 'Net payout'}
                  </div>
                  <div className="num" style={{ fontWeight: 800, color: '#059669', marginTop: 2 }}>
                    {formatMoney(netMad, state.currency, language)}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)' }}>
                  {fr ? 'Statut du paiement' : 'Payment status'}
                </span>
                <div className="segmented" style={{ padding: 3, width: '100%' }}>
                  <button
                    type="button"
                    style={{ flex: 1 }}
                    className={markSignedPayout === 'pending' ? 'active' : ''}
                    disabled={isSigningThis}
                    onClick={() => setMarkSignedPayout('pending')}
                  >
                    {fr ? 'En attente' : 'Pending'}
                  </button>
                  <button
                    type="button"
                    style={{ flex: 1 }}
                    className={markSignedPayout === 'paid' ? 'active' : ''}
                    disabled={isSigningThis}
                    onClick={() => setMarkSignedPayout('paid')}
                  >
                    {fr
                      ? `Déjà reçu${payoutAccount ? ` → ${payoutAccount.name}` : ''}`
                      : `Already paid${payoutAccount ? ` → ${payoutAccount.name}` : ''}`}
                  </button>
                </div>
              </div>

              <div style={{ fontSize: 11.8, color: 'var(--text-muted)', lineHeight: 1.4 }}>
                {fr
                  ? 'Le contrat apparaîtra immédiatement dans Réservations et Revenus (dates bloquées). Aucun scan CIN requis.'
                  : 'The contract will appear immediately in Reservations and Income (dates blocked). No ID scan required.'}
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, paddingTop: 2 }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={isSigningThis}
                  onClick={() => setMarkSignedTarget(null)}
                >
                  {fr ? 'Annuler' : 'Cancel'}
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ background: '#059669', borderColor: '#059669' }}
                  disabled={isSigningThis}
                  onClick={() => void confirmMarkSigned()}
                >
                  {isSigningThis ? <Loader2 size={14} className="spin" /> : <CheckCircle2 size={14} />}
                  <span>{fr ? 'Confirmer comme signé' : 'Confirm as signed'}</span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
