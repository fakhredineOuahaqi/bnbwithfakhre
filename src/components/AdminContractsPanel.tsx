import React, { useMemo, useState } from 'react';
import {
  Ban,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileSignature,
  FileText,
  Loader2,
  Mail,
  MessageCircle,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import type { ClientContract, HouseRuleCategory, Language } from '../types';
import {
  DEFAULT_HOUSE_RULE_IDS,
  HOUSE_RULE_CATEGORY_META,
  HOUSE_RULE_PRESETS,
  HOUSE_RULES_CATALOG,
} from '../data/houseRules';
import { formatDate, formatMoney } from '../utils/currency';
import { buildWhatsAppUrl } from '../utils/metrics';
import { useApp } from '../context/AppContext';
import { LegalContractDocument } from './LegalContractDocument';
import { useToast } from './ToastSystem';

interface ClientRef {
  id: string;
  fullName: string;
  email: string;
  phone?: string;
}

interface PropertyRef {
  id: string;
  name: string;
  city: string;
  neighborhood: string;
  status: string;
  baseRentMad: number;
  depositMad: number;
  nightlyRateMad: number;
  isPublic: boolean;
}

interface AdminContractsPanelProps {
  language: Language;
  contracts: ClientContract[];
  clients: ClientRef[];
  properties: PropertyRef[];
  onReload: () => Promise<void>;
  onNotify?: (kind: 'ok' | 'err', text: string) => void;
  onPreviewContract?: (shareToken: string) => void;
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
3. Vos documents d’identité sont des données strictement protégées (Loi 09-08) et ne sont jamais partagés publiquement.
4. Si une caution est prévue au contrat, elle est restituée après état des lieux de sortie conforme et respect du règlement intérieur.
5. L’acceptation du règlement intérieur est obligatoire pour confirmer l’accès au logement.`;

const DEFAULT_TERMS_EN = `General Stay Agreement Terms:
1. This contract confirms private use of the property for the agreed stay dates.
2. A valid national ID (CIN) or Passport must be submitted during electronic signing.
3. Your ID document is protected personal data (aligned with Moroccan Law 09-08) and is never exposed publicly.
4. If a security deposit applies, it is returned upon satisfactory check-out inspection and compliance with house rules.
5. Acceptance of the house rules is mandatory before Menzil can confirm and host your stay.`;

const CATEGORY_ORDER: HouseRuleCategory[] = [
  'access',
  'energy',
  'interior',
  'outdoor',
  'checkout',
];

function getContractShareUrl(token: string): string {
  return `${window.location.origin}/?contract=${encodeURIComponent(token)}`;
}

function buildContractWhatsAppMessage(c: ClientContract, lang: Language): string {
  const link = c.shareToken ? getContractShareUrl(c.shareToken) : window.location.origin;
  const rulesCount = (c.houseRules?.length ?? 0) + (c.customHouseRules?.trim() ? 1 : 0);
  const dates = c.startDate
    ? `${formatDate(c.startDate, lang)}${c.endDate ? ` → ${formatDate(c.endDate, lang)}` : ''}`
    : '';
  if (lang === 'fr') {
    return [
      `Bonjour ${c.userName},`,
      '',
      `Voici votre lien sécurisé Menzil pour consulter et signer votre contrat :`,
      `📄 ${c.title}${c.propertyName ? ` — ${c.propertyName}` : ''}`,
      dates ? `📅 Dates : ${dates}` : '',
      rulesCount > 0 ? `🛡️ ${rulesCount} règle(s) de la maison à accepter avant le séjour` : '',
      `🔒 Votre CIN / Passeport est une donnée strictement protégée.`,
      '',
      `Cliquez ici pour continuer (2 min) :`,
      link,
      '',
      `L’équipe Menzil Concierge`,
    ]
      .filter((l, i, arr) => l !== '' || (i > 0 && arr[i - 1] !== ''))
      .join('\n');
  }
  return [
    `Hello ${c.userName},`,
    '',
    `Here is your secure Menzil link to review and sign your stay contract:`,
    `📄 ${c.title}${c.propertyName ? ` — ${c.propertyName}` : ''}`,
    dates ? `📅 Dates: ${dates}` : '',
    rulesCount > 0 ? `🛡️ ${rulesCount} house rule(s) to confirm before check-in` : '',
    `🔒 Your CIN / Passport is treated as strictly protected personal data.`,
    '',
    `Continue in 2 minutes:`,
    link,
    '',
    `Menzil Concierge`,
  ]
    .filter((l, i, arr) => l !== '' || (i > 0 && arr[i - 1] !== ''))
    .join('\n');
}

function buildContractEmailHref(c: ClientContract, lang: Language): string {
  const link = c.shareToken ? getContractShareUrl(c.shareToken) : window.location.origin;
  const subject =
    lang === 'fr'
      ? `Contrat à signer — ${c.title} | Menzil`
      : `Stay Contract to Sign — ${c.title} | Menzil`;
  const body =
    lang === 'fr'
      ? `Bonjour ${c.userName},\n\nVotre contrat de séjour « ${c.title} »${c.propertyName ? ` (${c.propertyName})` : ''} est prêt.\n\nOuvrez ce lien sécurisé pour :\n1. Lire le contrat et accepter le règlement intérieur\n2. Déposer votre CIN ou Passeport (données strictement protégées)\n3. Signer électroniquement en ligne\n\nLien sécurisé :\n${link}\n\nNote : Sans acceptation du règlement intérieur, Menzil ne peut malheureusement pas confirmer l'hébergement.\n\nBien cordialement,\nMenzil Concierge`
      : `Hello ${c.userName},\n\nYour stay contract "${c.title}"${c.propertyName ? ` (${c.propertyName})` : ''} is ready.\n\nOpen this secure link to:\n1. Review the contract and accept the house rules\n2. Upload your CIN or Passport (protected personal data)\n3. Sign electronically online\n\nSecure link:\n${link}\n\nNote: Without acceptance of the house rules, Menzil cannot host this stay.\n\nBest regards,\nMenzil Concierge`;
  return `mailto:${encodeURIComponent(c.userEmail || '')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export const AdminContractsPanel: React.FC<AdminContractsPanelProps> = ({
  language,
  contracts,
  clients,
  properties,
  onReload,
  onPreviewContract,
}) => {
  const { state } = useApp();
  const toast = useToast();
  const fr = language === 'fr';
  const platformLegal = {
    company: state.landlord.company || 'Menzil',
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
  const [filter, setFilter] = useState<'all' | ClientContract['status']>('all');
  const [search, setSearch] = useState('');
  const [composeOpen, setComposeOpen] = useState(false);
  const [shareTarget, setShareTarget] = useState<ClientContract | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Compose Contract Form
  const [recipientMode, setRecipientMode] = useState<'direct' | 'registered'>('direct');
  const [userId, setUserId] = useState<string>(clients[0]?.id ?? '');
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('+212 6 ');
  const [guestEmail, setGuestEmail] = useState('');
  const [propertyId, setPropertyId] = useState<string>(properties[0]?.id ?? '');
  const [contractType, setContractType] = useState<ClientContract['contractType']>('villa_rental');
  const [title, setTitle] = useState('');
  const [startDate, setStartDate] = useState('2027-01-10');
  const [endDate, setEndDate] = useState('2027-01-17');
  const [rentMad, setRentMad] = useState<number>(
    properties[0]?.nightlyRateMad ? properties[0].nightlyRateMad * 7 : properties[0]?.baseRentMad ?? 14000
  );
  const [requireDeposit, setRequireDeposit] = useState<boolean>(false);
  const [depositMad, setDepositMad] = useState<number>(properties[0]?.depositMad ?? 0);
  const [expiryDays, setExpiryDays] = useState<number>(30);
  const [termsText, setTermsText] = useState(fr ? DEFAULT_TERMS_FR : DEFAULT_TERMS_EN);
  const [selectedRuleIds, setSelectedRuleIds] = useState<string[]>(DEFAULT_HOUSE_RULE_IDS);
  const [activePreset, setActivePreset] = useState<string>('');
  const [customHouseRules, setCustomHouseRules] = useState('');
  const [docName, setDocName] = useState('');
  const [docDataUrl, setDocDataUrl] = useState('');
  const [sending, setSending] = useState(false);

  // Inspect Contract Modal & per-contract busy states
  const [inspecting, setInspecting] = useState<ClientContract | null>(null);
  const [loadingInspect, setLoadingInspect] = useState(false);
  const [syncingKyc, setSyncingKyc] = useState(false);
  const [busyContract, setBusyContract] = useState<{ id: string; action: 'delete' | 'reopen' | 'kyc' } | null>(null);

  const counts = useMemo(() => {
    return {
      all: contracts.length,
      sent: contracts.filter((c) => c.status === 'sent').length,
      viewed: contracts.filter((c) => c.status === 'viewed').length,
      signed: contracts.filter((c) => c.status === 'signed').length,
      declined: contracts.filter((c) => c.status === 'declined').length,
      cancelled: contracts.filter((c) => c.status === 'cancelled').length,
    };
  }, [contracts]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return contracts.filter((c) => {
      if (filter !== 'all' && c.status !== filter) return false;
      if (
        q &&
        !`${c.title} ${c.userName} ${c.userEmail} ${c.userPhone ?? ''} ${c.propertyName}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [contracts, filter, search]);

  const openCompose = () => {
    setRecipientMode(clients.length > 0 ? 'direct' : 'direct');
    setUserId(clients[0]?.id ?? '');
    setGuestName('');
    setGuestPhone('+212 6 ');
    setGuestEmail('');
    const p = properties[0];
    if (p) {
      setPropertyId(p.id);
      setTitle(fr ? `Contrat de séjour — ${p.name}` : `Stay Agreement — ${p.name}`);
      setRentMad(p.nightlyRateMad > 0 ? p.nightlyRateMad * 7 : p.baseRentMad);
      setDepositMad(p.depositMad);
    }
    setRequireDeposit(false);
    setTermsText(fr ? DEFAULT_TERMS_FR : DEFAULT_TERMS_EN);
    setSelectedRuleIds(HOUSE_RULE_PRESETS[0].ruleIds);
    setActivePreset(HOUSE_RULE_PRESETS[0].id);
    setCustomHouseRules('');
    setDocName('');
    setDocDataUrl('');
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
    const p = properties.find((x) => x.id === nextPropId);
    if (p) {
      setRentMad(p.nightlyRateMad > 0 ? p.nightlyRateMad * 7 : p.baseRentMad);
      setDepositMad(p.depositMad);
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
    try {
      await navigator.clipboard.writeText(getContractShareUrl(contract.shareToken));
      setCopiedId(contract.id);
      toast.ok(fr ? 'Lien du contrat copié !' : 'Contract link copied!');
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
      if (!guestPhone.trim() && !guestEmail.trim()) {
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

    setSending(true);
    const tid = toast.loading(
      fr ? 'Création du contrat sécurisé...' : 'Creating secure contract...',
      { variant: 'create' }
    );
    try {
      const res = await fetch('/api/admin/clients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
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
          expiryDays,
          termsText: termsText.trim(),
          houseRuleIds: selectedRuleIds,
          customHouseRules: customHouseRules.trim(),
          documentDataUrl: docDataUrl || undefined,
          documentName: docName || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.contract) {
        toast.update(tid, 'err', data.message || (fr ? 'Création impossible.' : 'Could not create contract.'), {
          variant: 'create',
        });
        return;
      }
      const created = data.contract as ClientContract;
      setComposeOpen(false);
      setShareTarget(created);
      toast.update(
        tid,
        'ok',
        fr
          ? 'Contrat créé ! Envoyez le lien au client par WhatsApp ou Email.'
          : 'Contract ready! Share the secure link via WhatsApp or Email.',
        { variant: 'create' }
      );
      await onReload();
    } catch {
      toast.update(tid, 'err', fr ? 'Erreur réseau.' : 'Network error.', { variant: 'create' });
    } finally {
      setSending(false);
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
      if (res.ok) {
        toast.update(
          tid,
          'ok',
          fr ? 'Contrat réouvert et lien prolongé de 30 jours.' : 'Contract reopened with a fresh 30-day link.',
          { variant: 'update' }
        );
        await onReload();
      } else {
        toast.update(tid, 'err', fr ? 'Réouverture impossible.' : 'Could not reopen contract.', { variant: 'update' });
      }
    } catch {
      toast.update(tid, 'err', fr ? 'Erreur réseau.' : 'Network error.', { variant: 'update' });
    } finally {
      setBusyContract(null);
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
        setInspecting(data.contract as ClientContract);
      } else {
        toast.err(fr ? 'Impossible de charger le contrat.' : 'Could not load contract.');
      }
    } finally {
      setLoadingInspect(false);
    }
  };

  const deleteContract = async (contract: ClientContract) => {
    if (!window.confirm(fr ? 'Supprimer définitivement ce contrat ?' : 'Permanently delete this contract?')) return;
    if (busyContract) return;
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
    const msg =
      decision === 'approved'
        ? fr
          ? 'Confirmer manuellement l’identité de ce client (après vérification visuelle de sa CNIE/Passeport) ?'
          : 'Manually approve this guest identity after visually checking their ID?'
        : fr
          ? 'Marquer le KYC de ce client comme refusé ?'
          : 'Mark this guest KYC as declined?';
    if (!window.confirm(msg)) return;
    setSyncingKyc(true);
    setBusyContract({ id: contractId, action: 'kyc' });
    const tid = toast.loading(
      decision === 'approved'
        ? fr ? 'Validation manuelle du KYC...' : 'Approving KYC...'
        : fr ? 'Refus du KYC...' : 'Declining KYC...',
      { variant: 'update' }
    );
    try {
      const res = await fetch('/api/admin/clients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ kind: 'contract.kyc_manual', id: contractId, decision }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.contract) {
        toast.update(tid, 'err', data.message || (fr ? 'Impossible de mettre à jour le KYC.' : 'Could not update KYC status.'), {
          variant: 'update',
        });
        return;
      }
      setInspecting((cur) => (cur && cur.id === contractId ? (data.contract as ClientContract) : cur));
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
      await onReload();
    } catch {
      toast.update(tid, 'err', fr ? 'Erreur réseau.' : 'Network error.', { variant: 'update' });
    } finally {
      setSyncingKyc(false);
      setBusyContract(null);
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

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1>{fr ? 'Contrats, Règlement & Liens Sécurisés' : 'Contracts, House Rules & Share Links'}</h1>
          <p>
            {fr
              ? 'Sélectionnez les règles adaptées à chaque client, générez un lien sécurisé et envoyez-le en 1 clic par WhatsApp ou Email. Le client accepte le règlement, dépose sa CIN protégée et signe.'
              : 'Pick custom house rules per guest, generate a secure link, and send via WhatsApp or Email. Guests must accept the rules, submit protected ID, and e-sign.'}
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={openCompose}>
          <Plus size={15} />
          <span>{fr ? 'Nouveau contrat' : 'Create & Send Contract'}</span>
        </button>
      </div>

      {/* Filters */}
      <div className="toolbar" style={{ marginBottom: 0 }}>
        <div className="segmented" style={{ flexWrap: 'wrap' }}>
          {(['all', 'sent', 'viewed', 'signed', 'declined', 'cancelled'] as const).map((s) => (
            <button
              key={s}
              type="button"
              className={filter === s ? 'active' : ''}
              onClick={() => setFilter(s)}
            >
              {s.toUpperCase()} ({counts[s]})
            </button>
          ))}
        </div>
        <input
          type="text"
          className="input"
          style={{ maxWidth: 280 }}
          placeholder={fr ? 'Rechercher client, tél., bien...' : 'Search guest, phone, stay...'}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {/* Contracts Grid */}
      {filtered.length === 0 ? (
        <div className="card card-pad" style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>
          <FileSignature size={28} style={{ marginBottom: 8, opacity: 0.55 }} />
          <div style={{ fontWeight: 700, marginBottom: 4 }}>
            {fr ? 'Aucun contrat trouvé' : 'No contracts found'}
          </div>
          <p style={{ margin: 0, fontSize: 13 }}>
            {fr
              ? 'Créez un contrat avec règles personnalisées pour générer un lien WhatsApp / Email prêt à envoyer.'
              : 'Create a contract with tailored house rules to generate a WhatsApp / Email signing link.'}
          </p>
        </div>
      ) : (
        <div className="pro-contract-grid">
          {filtered.map((c) => {
            const rulesCount = (c.houseRules?.length ?? 0) + (c.customHouseRules?.trim() ? 1 : 0);
            const waUrl = c.shareToken
              ? buildContractWhatsAppMessage(c, language)
              : '';
            const isDeleting = busyContract?.id === c.id && busyContract.action === 'delete';
            const isReopening = busyContract?.id === c.id && busyContract.action === 'reopen';
            const isKycBusy = busyContract?.id === c.id && busyContract.action === 'kyc';
            return (
              <article
                key={c.id}
                className={`pro-contract-card ${isDeleting ? 'mh-item-deleting' : isReopening || isKycBusy ? 'mh-item-busy' : ''}`}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 800, fontSize: 15.5 }}>{c.title}</div>
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
                      <strong>{c.userName}</strong>
                      {c.userPhone ? ` · ${c.userPhone}` : ''}
                      {c.userEmail ? ` · ${c.userEmail}` : ''}
                    </div>
                    {c.propertyName && (
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                        {c.propertyName}
                      </div>
                    )}
                  </div>
                  <span className={`badge ${statusBadge(c.status)}`}>
                    <span className="status-dot" />
                    {statusLabel(c.status)}
                  </span>
                </div>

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

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(3, 1fr)',
                    gap: 8,
                    padding: '10px 12px',
                    borderRadius: 12,
                    background: 'var(--bg-subtle)',
                    fontSize: 12,
                  }}
                >
                  <div>
                    <div style={{ color: 'var(--text-muted)', fontWeight: 600 }}>Dates</div>
                    <div style={{ fontWeight: 700 }}>
                      {c.startDate ? formatDate(c.startDate, language) : '—'}
                    </div>
                  </div>
                  <div>
                    <div style={{ color: 'var(--text-muted)', fontWeight: 600 }}>
                      {fr ? 'Montant' : 'Amount'}
                    </div>
                    <div className="num" style={{ fontWeight: 700 }}>
                      {formatMoney(c.rentMad, 'MAD', language)}
                    </div>
                  </div>
                  <div>
                    <div style={{ color: 'var(--text-muted)', fontWeight: 600 }}>
                      {fr ? 'Caution' : 'Deposit'}
                    </div>
                    <div className="num" style={{ fontWeight: 700, color: c.depositMad > 0 ? undefined : 'var(--text-muted)' }}>
                      {c.depositMad > 0
                        ? formatMoney(c.depositMad, 'MAD', language)
                        : fr
                          ? 'Aucune'
                          : 'None'}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', fontSize: 11.5 }}>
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
                        ? fr
                          ? `${rulesCount} règles acceptées`
                          : `${rulesCount} rules accepted`
                        : fr
                          ? `${rulesCount} règle(s)`
                          : `${rulesCount} rule(s)`}
                    </span>
                  )}
                  {c.hasDocument && (
                    <span className="badge badge-neutral">📄 {c.documentName || 'PDF'}</span>
                  )}
                  {c.kycStatus === 'approved' ? (
                    <span className="badge badge-success">
                      <ShieldCheck size={11} />
                      {fr ? 'KYC Vérifié' : 'KYC Verified'}
                      {c.kycFaceMatch !== null && c.kycFaceMatch !== undefined ? ` ${Math.round(c.kycFaceMatch)}%` : ''}
                      {c.kycDocNumberMasked ? ` · ${c.kycDocNumberMasked}` : ''}
                    </span>
                  ) : c.kycStatus === 'pending' ? (
                    <span className="badge badge-warning">
                      {fr ? 'KYC En attente' : 'KYC Pending'}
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

                {c.kycStatus === 'pending' && c.kycReference && (c.status === 'sent' || c.status === 'viewed') && (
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
                      {fr ? 'Session DocuPass ouverte' : 'DocuPass session active'}
                    </span>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      style={{ fontSize: 11.3, padding: '3px 9px' }}
                      disabled={syncingKyc}
                      onClick={() => void syncContractKyc(c.id)}
                    >
                      <RefreshCw size={11} className={isKycBusy ? 'spin' : undefined} />
                      <span>{isKycBusy ? (fr ? 'Sync...' : 'Syncing...') : fr ? 'Actualiser KYC' : 'Sync KYC'}</span>
                    </button>
                  </div>
                )}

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
                      {fr
                        ? `Validation admin requise${c.kycFaceMatch !== null && c.kycFaceMatch !== undefined ? ` (visage ${Math.round(c.kycFaceMatch)}%)` : ''}`
                        : `Admin review needed${c.kycFaceMatch !== null && c.kycFaceMatch !== undefined ? ` (face ${Math.round(c.kycFaceMatch)}%)` : ''}`}
                    </span>
                    <div style={{ display: 'flex', gap: 6 }}>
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

                <div
                  style={{
                    display: 'flex',
                    gap: 6,
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginTop: 'auto',
                    paddingTop: 6,
                    borderTop: '1px solid var(--border-subtle)',
                  }}
                >
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {c.shareToken && c.status !== 'cancelled' && (
                      <>
                        <a
                          href={buildWhatsAppUrl(c.userPhone || '', waUrl)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-sm"
                          style={{ background: '#16a34a', color: '#fff', borderColor: '#16a34a', textDecoration: 'none' }}
                          title="Send via WhatsApp"
                        >
                          <MessageCircle size={13} />
                          <span>WhatsApp</span>
                        </a>
                        <a
                          href={buildContractEmailHref(c, language)}
                          className="btn btn-secondary btn-sm"
                          style={{ textDecoration: 'none' }}
                          title="Send via Email"
                        >
                          <Mail size={13} />
                          <span>Email</span>
                        </a>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => void copyShareLink(c)}
                          title="Copy link"
                        >
                          {copiedId === c.id ? <Check size={13} /> : <Copy size={13} />}
                        </button>
                      </>
                    )}
                  </div>

                  <div style={{ display: 'flex', gap: 6 }}>
                    {(c.status === 'declined' || c.status === 'cancelled') && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={isDeleting || isReopening}
                        onClick={() => void reopenContract(c.id)}
                        title={fr ? 'Réouvrir' : 'Reopen'}
                      >
                        {isReopening ? <Loader2 size={13} className="spin" /> : <RotateCcw size={13} />}
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={loadingInspect || isDeleting}
                      onClick={() => void openInspect(c.id)}
                    >
                      <Eye size={13} />
                      <span>{fr ? 'Voir' : 'Inspect'}</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger-soft btn-sm"
                      disabled={isDeleting}
                      onClick={() => void deleteContract(c)}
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
                  <Send size={18} color="#FF385C" />
                  <span>{fr ? 'Préparer & envoyer un contrat' : 'Prepare & Send Guest Contract'}</span>
                </h2>
                <p style={{ margin: '3px 0 0', fontSize: 12.5, color: 'var(--text-muted)' }}>
                  {fr
                    ? 'Personnalisez les règles de la maison pour ce client et obtenez un lien direct WhatsApp & Email.'
                    : 'Customize house rules per guest and generate a direct WhatsApp & Email signing link.'}
                </p>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setComposeOpen(false)}>
                <X size={16} />
              </button>
            </div>

            {/* Recipient Mode */}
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
                  <option value="short_stay">Short Stay</option>
                  <option value="long_term">Long-Term</option>
                  <option value="commercial">Commercial</option>
                  <option value="custom">Custom</option>
                </select>
              </label>
              <label className="form-group" style={{ margin: 0 }}>
                <span className="label">{fr ? 'Début' : 'Check-in'}</span>
                <input type="date" className="input" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
              </label>
              <label className="form-group" style={{ margin: 0 }}>
                <span className="label">{fr ? 'Fin' : 'Check-out'}</span>
                <input type="date" className="input" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
              </label>
              <label className="form-group" style={{ margin: 0 }}>
                <span className="label">{fr ? 'Montant (MAD)' : 'Amount (MAD)'}</span>
                <input type="number" min={0} className="input" value={rentMad} onChange={(e) => setRentMad(Number(e.target.value))} />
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
                      : 'Check only the rules for this booking. Guests must accept them before Menzil can host them.'}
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

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, paddingTop: 4 }}>
              <button type="button" className="btn btn-secondary" onClick={() => setComposeOpen(false)}>
                {fr ? 'Annuler' : 'Cancel'}
              </button>
              <button type="submit" className="btn btn-primary" disabled={sending}>
                {sending ? <Loader2 size={14} className="spin" /> : <Send size={14} />}
                <span>
                  {sending
                    ? fr
                      ? 'Création...'
                      : 'Creating...'
                    : fr
                      ? 'Créer & obtenir le lien WhatsApp / Email'
                      : 'Create & Get WhatsApp / Email Link'}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Post-Create Share Contract Link Modal (WhatsApp + Email + Copy + Preview) */}
      {shareTarget && shareTarget.shareToken && (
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

            <div className="pro-link-box">
              <span style={{ flex: 1 }}>{getContractShareUrl(shareTarget.shareToken)}</span>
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
                  buildContractWhatsAppMessage(shareTarget, language)
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="pro-share-btn whatsapp"
              >
                <MessageCircle size={15} />
                <span>WhatsApp</span>
              </a>
              <a
                href={buildContractEmailHref(shareTarget, language)}
                className="pro-share-btn email"
              >
                <Mail size={15} />
                <span>Email</span>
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
                  ? 'Le client ouvrira un parcours mobile en 4 étapes sans compte requis.'
                  : 'The guest gets a 4-step mobile signing wizard — no login needed.'}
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
                  href={getContractShareUrl(shareTarget.shareToken)}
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
      )}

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
                {inspecting.kycReference && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={syncingKyc}
                    onClick={() => void syncContractKyc(inspecting.id)}
                  >
                    <RefreshCw size={13} className={busyContract?.id === inspecting.id && busyContract.action === 'kyc' ? 'spin' : undefined} />
                    <span>{syncingKyc ? (fr ? 'Sync...' : 'Syncing...') : fr ? 'Actualiser KYC' : 'Sync KYC'}</span>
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
                <button type="button" className="btn btn-primary btn-sm" onClick={() => window.print()}>
                  <Printer size={13} />
                  <span>{fr ? 'Imprimer / PDF' : 'Print / Save PDF'}</span>
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setInspecting(null)}>
                  <X size={16} />
                </button>
              </div>
            </div>

            <LegalContractDocument
              contract={inspecting}
              platform={platformLegal}
              language={language}
              showRawIdDoc
            />
          </div>
        </div>
      )}
    </div>
  );
};
