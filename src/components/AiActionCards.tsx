import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileSignature,
  MessageCircle,
  Receipt,
  RefreshCw,
  TrendingUp,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import type {
  AiProposedAction,
  AiProposedBillPay,
  AiProposedContractDraft,
  AiProposedContractPayout,
  AiProposedExpense,
  AiProposedIncome,
  AiProposedMaintenance,
  AiProposedNavigate,
  AiProposedWalletTx,
  ClientContract,
  ContractDraftInput,
  ExpenseCategory,
  ExtraIncomeSource,
  MaintenanceCategory,
  MaintenancePriority,
  MoneyCategory,
  MoneyTxType,
  NavTab,
} from '../types';
import { useApp } from '../context/AppContext';
import { DEFAULT_HOUSE_RULE_IDS } from '../data/houseRules';
import {
  addDaysIso,
  computeContractEarnings,
  computeNightsCount,
  DEFAULT_AIRBNB_HOST_FEE_PCT,
  DEFAULT_AIRBNB_VAT_PCT,
  findContractDateConflicts,
  isValidDateStr,
} from '../utils/contractMath';
import { formatDate } from '../utils/currency';

export interface AiActionResultMeta {
  shareUrl?: string;
  shareToken?: string;
  guestName?: string;
  guestPhone?: string;
  summary?: string;
}

interface AiActionCardsProps {
  action: AiProposedAction;
  status: 'pending' | 'executed' | 'dismissed';
  resultMeta?: AiActionResultMeta;
  fr: boolean;
  contracts: ClientContract[];
  onExecuteDone: (meta?: AiActionResultMeta) => void;
  onDismiss: () => void;
  onNavigate?: (tab: NavTab, subTab?: string) => void;
  onOpenContractDraft?: (draft: ContractDraftInput) => void;
  onRefreshHub?: () => Promise<void>;
  onPreviewContract?: (shareToken: string) => void;
  onNotify?: (kind: 'ok' | 'err', text: string) => void;
}

const NL_CATEGORIES: Array<{ id: MoneyCategory; fr: string; en: string }> = [
  { id: 'dining', fr: 'Restaurants & Cafés', en: 'Dining & Cafés' },
  { id: 'groceries', fr: 'Courses', en: 'Groceries' },
  { id: 'transport', fr: 'Transport & Essence', en: 'Transport & Fuel' },
  { id: 'bills', fr: 'Factures & Télécom', en: 'Bills & Telecom' },
  { id: 'housing', fr: 'Logement & Loyer', en: 'Housing' },
  { id: 'shopping', fr: 'Shopping', en: 'Shopping' },
  { id: 'health', fr: 'Santé & Sport', en: 'Health' },
  { id: 'subscriptions', fr: 'Abonnements', en: 'Subscriptions' },
  { id: 'taxes', fr: 'Impôts & Taxes', en: 'Taxes' },
  { id: 'family', fr: 'Famille', en: 'Family' },
  { id: 'travel', fr: 'Voyages', en: 'Travel' },
  { id: 'business', fr: 'Business / Pro', en: 'Business' },
  { id: 'marrakechhost', fr: 'MarrakechHost', en: 'MarrakechHost' },
  { id: 'salary', fr: 'Salaire', en: 'Salary' },
  { id: 'freelance', fr: 'Freelance', en: 'Freelance' },
  { id: 'refund', fr: 'Remboursement', en: 'Refund' },
  { id: 'transfer', fr: 'Virement interne', en: 'Transfer' },
  { id: 'other', fr: 'Autre', en: 'Other' },
];

const EXP_CATEGORIES: Array<{ id: ExpenseCategory; fr: string; en: string }> = [
  { id: 'cleaning', fr: 'Ménage', en: 'Cleaning' },
  { id: 'utilities', fr: 'Eau / Électricité', en: 'Utilities' },
  { id: 'internet', fr: 'Internet / Wi-Fi', en: 'Internet' },
  { id: 'supplies', fr: 'Fournitures', en: 'Supplies' },
  { id: 'maintenance', fr: 'Maintenance', en: 'Maintenance' },
  { id: 'syndic', fr: 'Syndic', en: 'HOA / Syndic' },
  { id: 'insurance', fr: 'Assurance', en: 'Insurance' },
  { id: 'tax', fr: 'Taxes', en: 'Tax' },
  { id: 'management', fr: 'Gestion', en: 'Management' },
  { id: 'other', fr: 'Autre', en: 'Other' },
];

const INC_SOURCES: Array<{ id: ExtraIncomeSource; fr: string; en: string }> = [
  { id: 'airbnb_cancellation', fr: 'Annulation Airbnb', en: 'Airbnb Cancellation' },
  { id: 'airbnb_adjustment', fr: 'Ajustement Airbnb', en: 'Airbnb Adjustment' },
  { id: 'direct_cancellation', fr: 'Annulation directe', en: 'Direct Cancellation' },
  { id: 'other', fr: 'Autre revenu', en: 'Other Income' },
];

const MAINT_CATEGORIES: Array<{ id: MaintenanceCategory; fr: string; en: string }> = [
  { id: 'hvac', fr: 'Climatisation / Chauffage', en: 'HVAC / AC' },
  { id: 'plumbing', fr: 'Plomberie', en: 'Plumbing' },
  { id: 'electrical', fr: 'Électricité', en: 'Electrical' },
  { id: 'carpentry', fr: 'Menuiserie / Serrures', en: 'Carpentry' },
  { id: 'painting', fr: 'Peinture', en: 'Painting' },
  { id: 'security', fr: 'Sécurité', en: 'Security' },
  { id: 'elevator', fr: 'Ascenseur', en: 'Elevator' },
  { id: 'general', fr: 'Général', en: 'General' },
];

const DEFAULT_AI_TERMS_FR = `Conditions générales du séjour :
1. Le présent contrat confirme la mise à disposition privée du logement aux dates convenues.
2. Une pièce d’identité valide (CIN ou Passeport) doit être déposée lors de la signature électronique.
3. MarrakechHost ne stocke pas votre pièce d’identité dans sa base PostgreSQL : la vérification est traitée par notre partenaire KYC certifié (Loi 09-08).
4. Arrivée 15h · Départ 12h. Tout départ tardif non validé pourra être facturé.
5. L’acceptation du règlement intérieur est obligatoire pour confirmer l’accès au logement.`;

const DEFAULT_AI_TERMS_EN = `General Stay Agreement Terms:
1. This contract confirms private use of the property for the agreed stay dates.
2. A valid ID document (CIN or Passport) must be provided during electronic signing.
3. MarrakechHost does not store your ID document in PostgreSQL: verification is processed by our certified KYC partner (Law 09-08).
4. Check-in 3 PM · Check-out 12 PM. Unauthorized late check-outs may incur a fee.
5. Accepting house rules is mandatory to confirm access.`;

export const AiActionCard: React.FC<AiActionCardsProps> = ({ action, ...rest }) => {
  if (action.kind === 'navigate') return <NavigateCard action={action} {...rest} />;
  if (action.kind === 'contract.draft') return <ContractDraftCard action={action} {...rest} />;
  if (action.kind === 'wallet.tx') return <WalletTxCard action={action} {...rest} />;
  if (action.kind === 'expense.create') return <ExpenseCard action={action} {...rest} />;
  if (action.kind === 'income.create') return <IncomeCard action={action} {...rest} />;
  if (action.kind === 'maintenance.create') return <MaintenanceCard action={action} {...rest} />;
  if (action.kind === 'bill.pay') return <BillPayCard action={action} {...rest} />;
  if (action.kind === 'contract.payout') return <ContractPayoutCard action={action} {...rest} />;
  return null;
};

const NavigateCard: React.FC<{
  action: AiProposedNavigate;
  fr: boolean;
  onNavigate?: (tab: NavTab, subTab?: string) => void;
}> = ({ action, fr, onNavigate }) => {
  if (!onNavigate) return null;
  return (
    <button
      type="button"
      className="mh-ai-nav-chip"
      onClick={() => onNavigate(action.tab, action.subTab)}
    >
      <ArrowRight size={13} />
      <span>{action.label || (fr ? `Ouvrir ${action.tab}` : `Open ${action.tab}`)}</span>
    </button>
  );
};

const ContractDraftCard: React.FC<{
  action: AiProposedContractDraft;
  status: 'pending' | 'executed' | 'dismissed';
  resultMeta?: AiActionResultMeta;
  fr: boolean;
  contracts: ClientContract[];
  onExecuteDone: (meta?: AiActionResultMeta) => void;
  onDismiss: () => void;
  onOpenContractDraft?: (draft: ContractDraftInput) => void;
  onRefreshHub?: () => Promise<void>;
  onPreviewContract?: (shareToken: string) => void;
  onNotify?: (kind: 'ok' | 'err', text: string) => void;
}> = ({
  action,
  status,
  resultMeta,
  fr,
  contracts,
  onExecuteDone,
  onDismiss,
  onOpenContractDraft,
  onRefreshHub,
  onPreviewContract,
  onNotify,
}) => {
  const { state } = useApp();
  const properties = useMemo(() => state.properties ?? [], [state.properties]);
  const [draft, setDraft] = useState<AiProposedContractDraft>(action);
  const [creating, setCreating] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [copied, setCopied] = useState(false);

  const selectedProp = useMemo(
    () => properties.find((p) => p.id === draft.propertyId) ?? properties[0],
    [properties, draft.propertyId]
  );

  const nights = useMemo(() => {
    if (!isValidDateStr(draft.startDate) || !isValidDateStr(draft.endDate) || draft.endDate <= draft.startDate) return 0;
    return computeNightsCount(draft.startDate, draft.endDate);
  }, [draft.startDate, draft.endDate]);

  const conflicts = useMemo(() => {
    if (!draft.propertyId || !isValidDateStr(draft.startDate) || !isValidDateStr(draft.endDate) || draft.endDate <= draft.startDate) {
      return [];
    }
    return findContractDateConflicts(contracts, draft.propertyId, draft.startDate, draft.endDate);
  }, [contracts, draft.propertyId, draft.startDate, draft.endDate]);

  const earnings = useMemo(
    () =>
      computeContractEarnings({
        rentMad: draft.rentMad,
        bookingSource: draft.bookingSource,
        feeRatePct: DEFAULT_AIRBNB_HOST_FEE_PCT,
        vatRatePct: DEFAULT_AIRBNB_VAT_PCT,
      }),
    [draft.rentMad, draft.bookingSource]
  );

  if (status === 'dismissed') {
    return (
      <div className="mh-ai-action-card dismissed">
        <span>{fr ? 'Brouillon de contrat annulé.' : 'Contract draft cancelled.'}</span>
      </div>
    );
  }

  if (status === 'executed') {
    const shareUrl = resultMeta?.shareUrl || '';
    const waDigits = (resultMeta?.guestPhone || '').replace(/[^\d]/g, '');
    const waText = encodeURIComponent(
      fr
        ? `Bonjour ${resultMeta?.guestName || ''},\n\nVoici votre lien sécurisé MarrakechHost pour consulter votre contrat et compléter votre vérification d'identité :\n${shareUrl}\n\nArrivée : 15h · Départ : 12h.`
        : `Hello ${resultMeta?.guestName || ''},\n\nHere is your secure MarrakechHost link to review your contract and complete ID verification:\n${shareUrl}\n\nCheck-in: 3 PM · Check-out: 12 PM.`
    );
    return (
      <div className="mh-ai-action-card done-col">
        <div className="mh-ai-done-row">
          <CheckCircle2 size={15} color="#059669" />
          <span>
            {resultMeta?.summary ||
              (fr ? 'Contrat créé et prêt à être envoyé !' : 'Contract created and ready to send!')}
          </span>
        </div>
        {shareUrl && (
          <div className="mh-ai-share-row">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(shareUrl);
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 1600);
                } catch {
                  // ignore clipboard failure
                }
              }}
            >
              {copied ? <Check size={12} /> : <Copy size={12} />}
              <span>{copied ? (fr ? 'Lien copié' : 'Copied') : fr ? 'Copier le lien' : 'Copy link'}</span>
            </button>
            <a
              href={`https://wa.me/${waDigits}?text=${waText}`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-primary btn-sm"
              style={{ textDecoration: 'none' }}
            >
              <MessageCircle size={12} />
              <span>WhatsApp</span>
            </a>
            {resultMeta?.shareToken && onPreviewContract && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => onPreviewContract(resultMeta.shareToken!)}
              >
                <ExternalLink size={12} />
                <span>{fr ? 'Aperçu' : 'Preview'}</span>
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  const handlePropertyChange = (nextPropId: string) => {
    const p = properties.find((x) => x.id === nextPropId);
    const rate = p?.nightlyRateMad ?? 0;
    const nextRent = p ? (rate > 0 && nights > 0 ? rate * nights : p.baseRentMad) : draft.rentMad;
    setDraft({
      ...draft,
      propertyId: nextPropId,
      propertyName: p?.name || '',
      rentMad: nextRent,
      contractType: p?.type === 'private_room' ? 'private_room' : 'villa_rental',
    });
  };

  const handleCreateDirect = async () => {
    setErrorMsg('');
    if (!draft.guestName.trim()) {
      setErrorMsg(fr ? 'Entrez le nom du client.' : 'Enter the guest name.');
      return;
    }
    if (!draft.guestPhone?.trim() && !draft.guestEmail?.trim()) {
      setErrorMsg(fr ? 'Ajoutez un WhatsApp ou un email.' : 'Add a WhatsApp phone or email.');
      return;
    }
    if (conflicts.length > 0) {
      setErrorMsg(fr ? 'Ces dates chevauchent un autre contrat.' : 'These dates overlap another contract.');
      return;
    }
    setCreating(true);
    try {
      const propName = selectedProp?.name || draft.propertyName;
      const res = await fetch('/api/admin/clients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          kind: 'contract.send',
          guestName: draft.guestName.trim(),
          guestPhone: (draft.guestPhone || '').trim(),
          guestEmail: (draft.guestEmail || '').trim(),
          propertyId: draft.propertyId,
          propertyName: propName,
          contractType: draft.contractType || (selectedProp?.type === 'private_room' ? 'private_room' : 'villa_rental'),
          title: draft.title || (fr ? `Contrat de séjour — ${propName}` : `Stay Agreement — ${propName}`),
          startDate: draft.startDate,
          endDate: draft.endDate,
          rentMad: draft.rentMad,
          depositMad: draft.requireDeposit ? draft.depositMad || 0 : 0,
          adultsCount: draft.adultsCount,
          childrenCount: draft.childrenCount,
          bookingSource: draft.bookingSource,
          platformFeeRate: draft.bookingSource === 'airbnb' ? DEFAULT_AIRBNB_HOST_FEE_PCT : 0,
          platformFeeVatRate: draft.bookingSource === 'airbnb' ? DEFAULT_AIRBNB_VAT_PCT : 0,
          termsText: fr ? DEFAULT_AI_TERMS_FR : DEFAULT_AI_TERMS_EN,
          houseRuleIds: DEFAULT_HOUSE_RULE_IDS,
          expiryDays: 30,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        contract?: ClientContract;
        message?: string;
        error?: string;
      };
      if (!res.ok || !json.contract) {
        setErrorMsg(json.message || (fr ? 'Impossible de créer le contrat.' : 'Could not create contract.'));
        return;
      }
      const origin = window.location.origin;
      const shareToken = json.contract.shareToken || undefined;
      const shareUrl = shareToken ? `${origin}/?contract=${shareToken}` : '';
      onNotify?.('ok', fr ? `Contrat créé pour ${draft.guestName}` : `Contract created for ${draft.guestName}`);
      if (onRefreshHub) await onRefreshHub();
      onExecuteDone({
        shareUrl,
        shareToken,
        guestName: draft.guestName.trim(),
        guestPhone: (draft.guestPhone || '').trim(),
        summary: fr
          ? `Contrat créé pour ${draft.guestName} (${nights} nuit(s) · ${draft.rentMad} MAD)`
          : `Contract created for ${draft.guestName} (${nights} night(s) · ${draft.rentMad} MAD)`,
      });
    } catch {
      setErrorMsg(fr ? 'Erreur réseau. Réessayez.' : 'Network error. Please retry.');
    } finally {
      setCreating(false);
    }
  };

  const lastNightValue =
    isValidDateStr(draft.startDate) && isValidDateStr(draft.endDate) && draft.endDate > draft.startDate
      ? addDaysIso(draft.endDate, -1)
      : draft.startDate;

  return (
    <div className="mh-ai-action-card contract">
      <div className="mh-ai-action-head">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 800, color: '#FF385C' }}>
          <FileSignature size={14} />
          {fr ? 'Contrat / Réservation' : 'Contract / Reservation'}
        </span>
        <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
          {nights > 0 ? `${nights} ${fr ? 'nuit(s)' : 'night(s)'}` : ''}
        </span>
      </div>

      {conflicts.length > 0 && (
        <div className="mh-ai-inline-warn">
          <AlertTriangle size={13} style={{ flexShrink: 0 }} />
          <span>
            {fr
              ? `Conflit avec ${conflicts[0].userName || 'un client'} (${formatDate(conflicts[0].startDate, 'fr')} → ${formatDate(conflicts[0].endDate, 'fr')}).`
              : `Overlaps with ${conflicts[0].userName || 'a guest'} (${formatDate(conflicts[0].startDate, 'en')} → ${formatDate(conflicts[0].endDate, 'en')}).`}
          </span>
        </div>
      )}

      <div className="mh-ai-action-grid">
        <select
          className="select"
          value={draft.propertyId}
          onChange={(e) => handlePropertyChange(e.target.value)}
          aria-label={fr ? 'Logement' : 'Property'}
          style={{ gridColumn: '1 / -1' }}
        >
          {properties.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
        <input
          className="input"
          placeholder={fr ? 'Nom complet du client *' : 'Guest full name *'}
          value={draft.guestName}
          onChange={(e) => setDraft({ ...draft, guestName: e.target.value })}
        />
        <input
          className="input"
          placeholder="+212 6 00 00 00 00"
          value={draft.guestPhone || ''}
          onChange={(e) => setDraft({ ...draft, guestPhone: e.target.value })}
        />
        <input
          type="date"
          className="input"
          value={draft.startDate}
          onChange={(e) => {
            const ns = e.target.value;
            if (!isValidDateStr(ns)) return setDraft({ ...draft, startDate: ns });
            const nextEnd = draft.endDate > ns ? draft.endDate : addDaysIso(ns, 1);
            const nextNights = computeNightsCount(ns, nextEnd);
            const rate = selectedProp?.nightlyRateMad ?? 0;
            const nextRent = rate > 0 ? rate * nextNights : draft.rentMad;
            setDraft({ ...draft, startDate: ns, endDate: nextEnd, rentMad: nextRent });
          }}
          aria-label={fr ? 'Arrivée' : 'Check-in'}
        />
        <input
          type="date"
          className="input"
          min={isValidDateStr(draft.startDate) ? draft.startDate : undefined}
          value={lastNightValue}
          onChange={(e) => {
            const last = e.target.value;
            if (!isValidDateStr(last)) return;
            const nextEnd = addDaysIso(last, 1);
            if (isValidDateStr(draft.startDate) && nextEnd > draft.startDate) {
              const nextNights = computeNightsCount(draft.startDate, nextEnd);
              const rate = selectedProp?.nightlyRateMad ?? 0;
              const nextRent = rate > 0 ? rate * nextNights : draft.rentMad;
              setDraft({ ...draft, endDate: nextEnd, rentMad: nextRent });
            }
          }}
          aria-label={fr ? 'Dernière nuit' : 'Last night'}
        />
        <input
          type="number"
          min={0}
          className="input num"
          value={String(draft.rentMad)}
          onChange={(e) => setDraft({ ...draft, rentMad: Math.max(0, Number(e.target.value) || 0) })}
          placeholder="MAD"
          aria-label={fr ? 'Montant MAD' : 'Amount MAD'}
        />
        <select
          className="select"
          value={draft.bookingSource}
          onChange={(e) => setDraft({ ...draft, bookingSource: e.target.value === 'airbnb' ? 'airbnb' : 'direct' })}
        >
          <option value="direct">{fr ? 'Direct (0% frais)' : 'Direct (0% fee)'}</option>
          <option value="airbnb">{fr ? 'Airbnb (18,6%)' : 'Airbnb (18.6%)'}</option>
        </select>
      </div>

      <div className="mh-ai-mini-meta">
        <span>
          <Calendar size={11} /> {fr ? 'Départ 12h le' : 'Check-out 12 PM:'}{' '}
          <strong>{isValidDateStr(draft.endDate) ? formatDate(draft.endDate, fr ? 'fr' : 'en') : '—'}</strong>
        </span>
        <span>
          {fr ? 'Net hôte :' : 'Host net:'}{' '}
          <strong style={{ color: '#059669' }}>{earnings.netPayoutMad} MAD</strong>
        </span>
      </div>

      {errorMsg && <div className="mh-ai-inline-err">{errorMsg}</div>}

      <div className="mh-ai-action-foot">
        <button type="button" className="btn btn-ghost btn-sm" onClick={onDismiss} disabled={creating}>
          <X size={13} />
        </button>
        {onOpenContractDraft && (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={creating}
            onClick={() =>
              onOpenContractDraft({
                propertyId: draft.propertyId,
                startDate: draft.startDate,
                endDate: draft.endDate,
                guestName: draft.guestName,
                guestPhone: draft.guestPhone,
                guestEmail: draft.guestEmail,
                adultsCount: draft.adultsCount,
                childrenCount: draft.childrenCount,
                rentMad: draft.rentMad,
                bookingSource: draft.bookingSource,
                requireDeposit: draft.requireDeposit,
                depositMad: draft.depositMad,
                title: draft.title,
                contractType: draft.contractType,
              })
            }
          >
            <ExternalLink size={12} />
            <span>{fr ? 'Formulaire' : 'Open form'}</span>
          </button>
        )}
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={creating || conflicts.length > 0 || !draft.propertyId}
          onClick={() => void handleCreateDirect()}
        >
          {creating ? <RefreshCw size={13} className="spin" /> : <FileSignature size={13} />}
          <span>{fr ? 'Créer & lien' : 'Create & link'}</span>
        </button>
      </div>
    </div>
  );
};

const WalletTxCard: React.FC<{
  action: AiProposedWalletTx;
  status: 'pending' | 'executed' | 'dismissed';
  fr: boolean;
  onExecuteDone: (meta?: AiActionResultMeta) => void;
  onDismiss: () => void;
}> = ({ action, status, fr, onExecuteDone, onDismiss }) => {
  const { state, addMoneyTransaction } = useApp();
  const activeAccounts = (state.moneyAccounts ?? []).filter((a) => !a.isArchived);
  const [draft, setDraft] = useState<AiProposedWalletTx>(action);
  const [saving, setSaving] = useState(false);

  if (status === 'executed') {
    return (
      <div className="mh-ai-action-card done">
        <CheckCircle2 size={15} color="#059669" />
        <span>
          {fr
            ? `Enregistré : ${draft.type === 'expense' ? '-' : draft.type === 'income' ? '+' : '⇄ '}${draft.amount} MAD (${draft.title}).`
            : `Saved: ${draft.type === 'expense' ? '-' : draft.type === 'income' ? '+' : '⇄ '}${draft.amount} MAD (${draft.title}).`}
        </span>
      </div>
    );
  }
  if (status === 'dismissed') {
    return (
      <div className="mh-ai-action-card dismissed">
        <span>{fr ? 'Proposition annulée.' : 'Proposal cancelled.'}</span>
      </div>
    );
  }

  const toneColor = draft.type === 'income' ? '#059669' : draft.type === 'expense' ? '#e11d48' : '#4f46e5';
  return (
    <div className="mh-ai-action-card">
      <div className="mh-ai-action-head">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 800, color: toneColor }}>
          <Wallet size={14} />
          {draft.type === 'income'
            ? fr ? 'Revenu proposé' : 'Proposed Income'
            : draft.type === 'expense'
              ? fr ? 'Dépense proposée' : 'Proposed Expense'
              : fr ? 'Virement proposé' : 'Proposed Transfer'}
        </span>
      </div>
      <div className="mh-ai-action-grid">
        <input className="input" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
        <input
          type="number"
          step="0.01"
          min="0.01"
          className="input num"
          value={String(draft.amount)}
          onChange={(e) => setDraft({ ...draft, amount: Number(e.target.value) || 0 })}
        />
        <select className="select" value={draft.accountId} onChange={(e) => setDraft({ ...draft, accountId: e.target.value })}>
          {activeAccounts.map((a) => (
            <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>
          ))}
        </select>
        {draft.type === 'transfer' ? (
          <select
            className="select"
            value={draft.toAccountId || ''}
            onChange={(e) => setDraft({ ...draft, toAccountId: e.target.value })}
          >
            {activeAccounts
              .filter((a) => a.id !== draft.accountId)
              .map((a) => (
                <option key={a.id} value={a.id}>→ {a.name}</option>
              ))}
          </select>
        ) : (
          <select
            className="select"
            value={draft.category}
            onChange={(e) => setDraft({ ...draft, category: e.target.value as MoneyCategory })}
          >
            {NL_CATEGORIES.filter((c) => c.id !== 'transfer').map((c) => (
              <option key={c.id} value={c.id}>{fr ? c.fr : c.en}</option>
            ))}
          </select>
        )}
      </div>
      <div className="mh-ai-action-foot">
        <button type="button" className="btn btn-secondary btn-sm" onClick={onDismiss} disabled={saving}>
          <X size={13} />
          <span>{fr ? 'Annuler' : 'Cancel'}</span>
        </button>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={saving || draft.amount <= 0 || !draft.accountId || (draft.type === 'transfer' && (!draft.toAccountId || draft.toAccountId === draft.accountId))}
          onClick={async () => {
            setSaving(true);
            try {
              const ok = await addMoneyTransaction({
                type: draft.type as MoneyTxType,
                accountId: draft.accountId,
                toAccountId: draft.type === 'transfer' ? draft.toAccountId || null : null,
                category: draft.type === 'transfer' ? 'transfer' : (draft.category as MoneyCategory),
                title: draft.title.trim() || draft.category,
                amount: draft.amount,
                status: draft.status || 'completed',
                date: draft.date,
                month: draft.date.slice(0, 7),
                merchant: draft.merchant || '',
                notes: draft.notes || (fr ? 'Ajouté via MarrakechHost AI' : 'Logged via MarrakechHost AI'),
              });
              if (ok) onExecuteDone();
            } finally {
              setSaving(false);
            }
          }}
        >
          {saving ? <RefreshCw size={13} className="spin" /> : <CheckCircle2 size={13} />}
          <span>{fr ? 'Confirmer' : 'Confirm'}</span>
        </button>
      </div>
    </div>
  );
};

const ExpenseCard: React.FC<{
  action: AiProposedExpense;
  status: 'pending' | 'executed' | 'dismissed';
  fr: boolean;
  onExecuteDone: (meta?: AiActionResultMeta) => void;
  onDismiss: () => void;
}> = ({ action, status, fr, onExecuteDone, onDismiss }) => {
  const { state, addExpense } = useApp();
  const properties = state.properties ?? [];
  const [draft, setDraft] = useState<AiProposedExpense>(action);

  if (status === 'executed') {
    return (
      <div className="mh-ai-action-card done">
        <CheckCircle2 size={15} color="#059669" />
        <span>{fr ? `Dépense enregistrée : -${draft.amountMad} MAD (${draft.title})` : `Expense saved: -${draft.amountMad} MAD (${draft.title})`}</span>
      </div>
    );
  }
  if (status === 'dismissed') {
    return <div className="mh-ai-action-card dismissed"><span>{fr ? 'Annulé.' : 'Cancelled.'}</span></div>;
  }

  return (
    <div className="mh-ai-action-card">
      <div className="mh-ai-action-head">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 800, color: '#e11d48' }}>
          <Receipt size={14} />
          {fr ? 'Dépense logement' : 'Property Expense'}
        </span>
      </div>
      <div className="mh-ai-action-grid">
        <input className="input" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
        <input
          type="number"
          min="1"
          className="input num"
          value={String(draft.amountMad)}
          onChange={(e) => setDraft({ ...draft, amountMad: Math.max(0, Number(e.target.value) || 0) })}
        />
        <select className="select" value={draft.propertyId} onChange={(e) => setDraft({ ...draft, propertyId: e.target.value })}>
          {properties.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
        <select
          className="select"
          value={draft.category}
          onChange={(e) => setDraft({ ...draft, category: e.target.value as ExpenseCategory })}
        >
          {EXP_CATEGORIES.map((c) => (
            <option key={c.id} value={c.id}>{fr ? c.fr : c.en}</option>
          ))}
        </select>
      </div>
      <div className="mh-ai-action-foot">
        <button type="button" className="btn btn-secondary btn-sm" onClick={onDismiss}>{fr ? 'Annuler' : 'Cancel'}</button>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={draft.amountMad <= 0 || !draft.propertyId}
          onClick={() => {
            addExpense({
              propertyId: draft.propertyId,
              category: draft.category,
              title: draft.title.trim() || draft.category,
              amountMad: draft.amountMad,
              date: draft.date,
              month: draft.date.slice(0, 7),
              vendor: draft.vendor || '',
              notes: draft.notes || (fr ? 'Ajouté via MarrakechHost AI' : 'Logged via MarrakechHost AI'),
            });
            onExecuteDone();
          }}
        >
          <CheckCircle2 size={13} />
          <span>{fr ? 'Enregistrer' : 'Save'}</span>
        </button>
      </div>
    </div>
  );
};

const IncomeCard: React.FC<{
  action: AiProposedIncome;
  status: 'pending' | 'executed' | 'dismissed';
  fr: boolean;
  onExecuteDone: (meta?: AiActionResultMeta) => void;
  onDismiss: () => void;
}> = ({ action, status, fr, onExecuteDone, onDismiss }) => {
  const { state, addExtraIncome } = useApp();
  const properties = state.properties ?? [];
  const [draft, setDraft] = useState<AiProposedIncome>(action);
  const [saving, setSaving] = useState(false);

  if (status === 'executed') {
    return (
      <div className="mh-ai-action-card done">
        <CheckCircle2 size={15} color="#059669" />
        <span>{fr ? `Revenu ajouté : +${draft.amountMad} MAD (${draft.guestName})` : `Income added: +${draft.amountMad} MAD (${draft.guestName})`}</span>
      </div>
    );
  }
  if (status === 'dismissed') {
    return <div className="mh-ai-action-card dismissed"><span>{fr ? 'Annulé.' : 'Cancelled.'}</span></div>;
  }

  return (
    <div className="mh-ai-action-card">
      <div className="mh-ai-action-head">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 800, color: '#059669' }}>
          <TrendingUp size={14} />
          {fr ? 'Remboursement / Revenu extra' : 'Refund / Extra Income'}
        </span>
      </div>
      <div className="mh-ai-action-grid">
        <input className="input" value={draft.guestName} onChange={(e) => setDraft({ ...draft, guestName: e.target.value })} />
        <input
          type="number"
          min="1"
          className="input num"
          value={String(draft.amountMad)}
          onChange={(e) => setDraft({ ...draft, amountMad: Math.max(0, Number(e.target.value) || 0) })}
        />
        <select className="select" value={draft.propertyId} onChange={(e) => setDraft({ ...draft, propertyId: e.target.value })}>
          {properties.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
        <select
          className="select"
          value={draft.source}
          onChange={(e) => setDraft({ ...draft, source: e.target.value as ExtraIncomeSource })}
        >
          {INC_SOURCES.map((s) => (
            <option key={s.id} value={s.id}>{fr ? s.fr : s.en}</option>
          ))}
        </select>
      </div>
      <div className="mh-ai-action-foot">
        <button type="button" className="btn btn-secondary btn-sm" onClick={onDismiss} disabled={saving}>{fr ? 'Annuler' : 'Cancel'}</button>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={saving || draft.amountMad <= 0 || !draft.propertyId}
          onClick={async () => {
            setSaving(true);
            try {
              const ok = await addExtraIncome({
                propertyId: draft.propertyId,
                guestName: draft.guestName.trim() || 'Airbnb',
                source: draft.source,
                amountMad: draft.amountMad,
                payoutStatus: draft.payoutStatus,
                date: draft.date,
                month: draft.date.slice(0, 7),
                reference: draft.reference || '',
                notes: draft.notes || '',
              });
              if (ok) onExecuteDone();
            } finally {
              setSaving(false);
            }
          }}
        >
          {saving ? <RefreshCw size={13} className="spin" /> : <CheckCircle2 size={13} />}
          <span>{fr ? 'Enregistrer' : 'Save'}</span>
        </button>
      </div>
    </div>
  );
};

const MaintenanceCard: React.FC<{
  action: AiProposedMaintenance;
  status: 'pending' | 'executed' | 'dismissed';
  fr: boolean;
  onExecuteDone: (meta?: AiActionResultMeta) => void;
  onDismiss: () => void;
}> = ({ action, status, fr, onExecuteDone, onDismiss }) => {
  const { state, addMaintenanceTicket } = useApp();
  const properties = state.properties ?? [];
  const [draft, setDraft] = useState<AiProposedMaintenance>(action);

  if (status === 'executed') {
    return (
      <div className="mh-ai-action-card done">
        <CheckCircle2 size={15} color="#059669" />
        <span>{fr ? `Ticket créé : ${draft.title}` : `Ticket created: ${draft.title}`}</span>
      </div>
    );
  }
  if (status === 'dismissed') {
    return <div className="mh-ai-action-card dismissed"><span>{fr ? 'Annulé.' : 'Cancelled.'}</span></div>;
  }

  return (
    <div className="mh-ai-action-card">
      <div className="mh-ai-action-head">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 800, color: '#d97706' }}>
          <Wrench size={14} />
          {fr ? 'Ticket maintenance' : 'Maintenance Ticket'}
        </span>
      </div>
      <div className="mh-ai-action-grid">
        <input className="input" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} style={{ gridColumn: '1 / -1' }} />
        <select className="select" value={draft.propertyId} onChange={(e) => setDraft({ ...draft, propertyId: e.target.value })}>
          {properties.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
        <select
          className="select"
          value={draft.category}
          onChange={(e) => setDraft({ ...draft, category: e.target.value as MaintenanceCategory })}
        >
          {MAINT_CATEGORIES.map((c) => (
            <option key={c.id} value={c.id}>{fr ? c.fr : c.en}</option>
          ))}
        </select>
        <select
          className="select"
          value={draft.priority}
          onChange={(e) => setDraft({ ...draft, priority: e.target.value as MaintenancePriority })}
        >
          <option value="urgent">{fr ? 'Urgent' : 'Urgent'}</option>
          <option value="high">{fr ? 'Haute' : 'High'}</option>
          <option value="medium">{fr ? 'Moyenne' : 'Medium'}</option>
          <option value="low">{fr ? 'Basse' : 'Low'}</option>
        </select>
        <input
          type="number"
          min={0}
          className="input num"
          value={String(draft.costMad)}
          onChange={(e) => setDraft({ ...draft, costMad: Math.max(0, Number(e.target.value) || 0) })}
          placeholder={fr ? 'Coût (MAD)' : 'Cost (MAD)'}
        />
      </div>
      <div className="mh-ai-action-foot">
        <button type="button" className="btn btn-secondary btn-sm" onClick={onDismiss}>{fr ? 'Annuler' : 'Cancel'}</button>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={!draft.title.trim() || !draft.propertyId}
          onClick={() => {
            addMaintenanceTicket({
              propertyId: draft.propertyId,
              title: draft.title.trim(),
              description: draft.description || draft.title.trim(),
              category: draft.category,
              priority: draft.priority,
              status: 'open',
              reportedDate: draft.scheduledDate || new Date().toISOString().slice(0, 10),
              scheduledDate: draft.scheduledDate,
              technicianName: draft.technicianName || '',
              costMad: draft.costMad,
            });
            onExecuteDone();
          }}
        >
          <CheckCircle2 size={13} />
          <span>{fr ? 'Créer ticket' : 'Create ticket'}</span>
        </button>
      </div>
    </div>
  );
};

const BillPayCard: React.FC<{
  action: AiProposedBillPay;
  status: 'pending' | 'executed' | 'dismissed';
  fr: boolean;
  onExecuteDone: (meta?: AiActionResultMeta) => void;
  onDismiss: () => void;
}> = ({ action, status, fr, onExecuteDone, onDismiss }) => {
  const { state, payMoneyBill } = useApp();
  const activeAccounts = (state.moneyAccounts ?? []).filter((a) => !a.isArchived);
  const [accountId, setAccountId] = useState(action.accountId);
  const [amount, setAmount] = useState(action.amount);
  const [saving, setSaving] = useState(false);

  if (status === 'executed') {
    return (
      <div className="mh-ai-action-card done">
        <CheckCircle2 size={15} color="#059669" />
        <span>{fr ? `Facture payée : ${action.billName} (-${amount} MAD)` : `Bill paid: ${action.billName} (-${amount} MAD)`}</span>
      </div>
    );
  }
  if (status === 'dismissed') {
    return <div className="mh-ai-action-card dismissed"><span>{fr ? 'Annulé.' : 'Cancelled.'}</span></div>;
  }

  return (
    <div className="mh-ai-action-card">
      <div className="mh-ai-action-head">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 800, color: '#4f46e5' }}>
          <CalendarClock size={14} />
          {fr ? `Payer : ${action.billName}` : `Pay bill: ${action.billName}`}
        </span>
      </div>
      <div className="mh-ai-action-grid">
        <select className="select" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
          {activeAccounts.map((a) => (
            <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>
          ))}
        </select>
        <input
          type="number"
          step="0.01"
          min="0.01"
          className="input num"
          value={String(amount)}
          onChange={(e) => setAmount(Number(e.target.value) || 0)}
        />
      </div>
      <div className="mh-ai-action-foot">
        <button type="button" className="btn btn-secondary btn-sm" onClick={onDismiss} disabled={saving}>{fr ? 'Annuler' : 'Cancel'}</button>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={saving || amount <= 0 || !accountId}
          onClick={async () => {
            setSaving(true);
            try {
              const ok = await payMoneyBill(action.billId, {
                accountId,
                paidDate: action.paidDate,
                amount,
              });
              if (ok) onExecuteDone();
            } finally {
              setSaving(false);
            }
          }}
        >
          {saving ? <RefreshCw size={13} className="spin" /> : <CheckCircle2 size={13} />}
          <span>{fr ? 'Payer maintenant' : 'Pay now'}</span>
        </button>
      </div>
    </div>
  );
};

const ContractPayoutCard: React.FC<{
  action: AiProposedContractPayout;
  status: 'pending' | 'executed' | 'dismissed';
  fr: boolean;
  onExecuteDone: (meta?: AiActionResultMeta) => void;
  onDismiss: () => void;
  onRefreshHub?: () => Promise<void>;
  onNotify?: (kind: 'ok' | 'err', text: string) => void;
}> = ({ action, status, fr, onExecuteDone, onDismiss, onRefreshHub, onNotify }) => {
  const { refreshPortfolioSilent } = useApp();
  const [saving, setSaving] = useState(false);

  if (status === 'executed') {
    return (
      <div className="mh-ai-action-card done">
        <CheckCircle2 size={15} color="#059669" />
        <span>
          {fr
            ? `Versement mis à jour (${action.status === 'paid' ? 'Reçu & crédité sur votre compte' : 'En attente'}).`
            : `Payout updated (${action.status === 'paid' ? 'Received & synced to bank account' : 'Pending'}).`}
        </span>
      </div>
    );
  }
  if (status === 'dismissed') {
    return <div className="mh-ai-action-card dismissed"><span>{fr ? 'Annulé.' : 'Cancelled.'}</span></div>;
  }

  return (
    <div className="mh-ai-action-card">
      <div className="mh-ai-action-head">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 800, color: '#059669' }}>
          <Wallet size={14} />
          {fr ? 'Statut versement réservation' : 'Reservation Payout Status'}
        </span>
      </div>
      <div style={{ fontSize: 12.6, color: 'var(--text-primary)' }}>
        <strong>{action.guestName}</strong> · {action.propertyName} — <strong className="num">{action.amountMad} MAD</strong> →{' '}
        <strong>{action.status === 'paid' ? (fr ? 'Reçu (CIH Bank)' : 'Received') : (fr ? 'En attente' : 'Pending')}</strong>
      </div>
      <div className="mh-ai-action-foot">
        <button type="button" className="btn btn-secondary btn-sm" onClick={onDismiss} disabled={saving}>{fr ? 'Annuler' : 'Cancel'}</button>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={saving}
          onClick={async () => {
            setSaving(true);
            try {
              const res = await fetch('/api/admin/clients', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'same-origin',
                body: JSON.stringify({
                  kind: 'contract.payout',
                  id: action.contractId,
                  status: action.status,
                }),
              });
              if (!res.ok) {
                onNotify?.('err', fr ? 'Échec de mise à jour du versement.' : 'Failed to update payout.');
                return;
              }
              await Promise.all([onRefreshHub?.(), refreshPortfolioSilent()]);
              onNotify?.('ok', fr ? 'Versement synchronisé dans Mon Argent !' : 'Payout synced to My Wallet!');
              onExecuteDone();
            } finally {
              setSaving(false);
            }
          }}
        >
          {saving ? <RefreshCw size={13} className="spin" /> : <CheckCircle2 size={13} />}
          <span>{fr ? 'Confirmer' : 'Confirm'}</span>
        </button>
      </div>
    </div>
  );
};
