import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  CalendarCheck2,
  CalendarDays,
  CheckCircle2,
  Clock,
  FileSignature,
  Info,
  KeyRound,
  Landmark,
  Loader2,
  Plus,
  Receipt,
  RotateCcw,
  Send,
  Trash2,
  Users,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import type {
  ClientContract,
  ClientReservation,
  ContractDraftInput,
  Currency,
  ExpenseCategory,
  ExtraIncome,
  ExtraIncomeSource,
  Language,
  PayoutStatus,
  Property,
} from '../types';
import { useApp } from '../context/AppContext';
import { useConfirm } from '../context/confirmContext';
import { getTranslations, tr } from '../utils/i18n';
import { DEFAULT_MAD_TO_CURRENCY, formatDate, formatMoney } from '../utils/currency';
import { computeNightsCount, getContractNetPayout, isContractPast } from '../utils/contractMath';
import { computeAccountBalancesMad, computeAccountStats } from '../utils/walletAccounts';
import { AdminContractsPanel } from './AdminContractsPanel';
import { AdminReservationsPage } from './AdminReservationsPage';
import { CalendarHeatmapPage } from './CalendarHeatmapPage';
import { AdminGuestsPage, type GuestClientRef } from './AdminGuestsPage';
import { PropertiesPage } from './PropertiesPage';
import { MaintenancePage } from './MaintenancePage';

export type BrotherSubTab =
  | 'overview'
  | 'contracts'
  | 'reservations'
  | 'calendar'
  | 'guests'
  | 'property';

const BROTHER_SUBTAB_KEY = 'mh_brother_subtab';
const VALID_SUBTABS = new Set<BrotherSubTab>([
  'overview',
  'contracts',
  'reservations',
  'calendar',
  'guests',
  'property',
]);

const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'cleaning',
  'utilities',
  'internet',
  'supplies',
  'maintenance',
  'syndic',
  'insurance',
  'tax',
  'management',
  'other',
];

const EXTRA_INCOME_SOURCES: ExtraIncomeSource[] = [
  'airbnb_cancellation',
  'airbnb_adjustment',
  'direct_cancellation',
  'other',
];

function getInitialSubTab(): BrotherSubTab {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get('btab');
    if (fromUrl && VALID_SUBTABS.has(fromUrl as BrotherSubTab)) return fromUrl as BrotherSubTab;
    const saved = sessionStorage.getItem(BROTHER_SUBTAB_KEY);
    if (saved && VALID_SUBTABS.has(saved as BrotherSubTab)) return saved as BrotherSubTab;
  } catch {
    // ignore storage/URL errors
  }
  return 'overview';
}

function getContractPayoutStatus(c: ClientContract): PayoutStatus {
  if (c.payoutStatus === 'paid') return 'paid';
  if (c.payoutStatus === 'pending') return 'pending';
  return c.bookingSource === 'airbnb' ? 'pending' : 'paid';
}

function getExtraIncomePayoutStatus(inc: ExtraIncome): PayoutStatus {
  return inc.payoutStatus === 'paid' ? 'paid' : 'pending';
}

function getIncomeSourceLabel(src: ExtraIncomeSource, lang: Language): string {
  switch (src) {
    case 'airbnb_cancellation':
      return lang === 'ar'
        ? 'استرداد إلغاء Airbnb'
        : lang === 'fr'
          ? 'Remb. annulation Airbnb'
          : 'Airbnb cancellation refund';
    case 'airbnb_adjustment':
      return lang === 'ar'
        ? 'تعديل Airbnb'
        : lang === 'fr'
          ? 'Ajustement Airbnb'
          : 'Airbnb adjustment';
    case 'direct_cancellation':
      return lang === 'ar'
        ? 'عربون محتفظ به'
        : lang === 'fr'
          ? 'Acompte conservé'
          : 'Retained deposit';
    default:
      return lang === 'ar' ? 'مدخول آخر' : lang === 'fr' ? 'Autre revenu' : 'Other income';
  }
}

function splitOwnerShare(
  amountMad: number,
  prop: Property | undefined
): { ownerShareMad: number; hostShareMad: number; commissionPct: number } {
  const amt = Math.max(0, Number(amountMad) || 0);
  const pct = Math.max(0, Math.min(100, Number(prop?.ownerCommissionPct ?? 0)));
  const hostShareMad = Math.round(amt * (pct / 100) * 100) / 100;
  const ownerShareMad = Math.round((amt - hostShareMad) * 100) / 100;
  return { ownerShareMad, hostShareMad, commissionPct: pct };
}

interface BrotherPropertyTabProps {
  contracts: ClientContract[];
  reservations: ClientReservation[];
  propertiesList: {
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
  }[];
  clients: GuestClientRef[];
  subTabPreset?: { tab: BrotherSubTab; filter?: 'all' | 'kyc_review'; seq: number };
  onReload: () => Promise<void>;
  onRefreshWallet: () => void;
  onPatchContract: (updated: ClientContract) => void;
  onUpdateReservation: (id: string, status: ClientReservation['status']) => Promise<void>;
  onPreviewContract: (token: string) => void;
  onNotify: (kind: 'ok' | 'err', text: string) => void;
}

export const BrotherPropertyTab: React.FC<BrotherPropertyTabProps> = ({
  contracts,
  reservations,
  propertiesList,
  clients,
  subTabPreset,
  onReload,
  onRefreshWallet,
  onPatchContract,
  onUpdateReservation,
  onPreviewContract,
  onNotify,
}) => {
  const {
    state,
    isBusy,
    addOwnerTransfer,
    deleteOwnerTransfer,
    addExpense,
    deleteExpense,
    addExtraIncome,
    setExtraIncomeStatus,
    deleteExtraIncome,
  } = useApp();
  const confirm = useConfirm();
  const t = getTranslations(state.language);
  const lang = state.language;
  const ar = lang === 'ar';
  const fr = lang === 'fr';
  const cur: Currency = state.currency;
  const tx = (f: string, e: string, a: string) => tr(lang, f, e, a);

  const [todayIso] = useState(() => new Date().toISOString().slice(0, 10));
  const [subTab, setSubTab] = useState<BrotherSubTab>(() =>
    subTabPreset && subTabPreset.seq > 0 ? subTabPreset.tab : getInitialSubTab()
  );
  const [contractsPreset, setContractsPreset] = useState<{
    filter: 'all' | 'kyc_review';
    seq: number;
    draft: ContractDraftInput | null;
  }>(() => ({
    filter: subTabPreset && subTabPreset.seq > 0 ? (subTabPreset.filter ?? 'all') : 'all',
    seq: subTabPreset?.seq ?? 0,
    draft: null,
  }));
  const [selectedPropId, setSelectedPropId] = useState<string>('all');
  const [maintenancePropId, setMaintenancePropId] = useState<string | null>(null);
  const [updatingContractId, setUpdatingContractId] = useState<string | null>(null);

  const [transferModal, setTransferModal] = useState<{
    property: Property;
    ownerLabel: string;
    contractId?: string | null;
    guestName?: string;
    remainingMad: number;
  } | null>(null);
  const [transferForm, setTransferForm] = useState(() => ({
    amountMad: '',
    isExternal: false,
    accountId: '',
    date: new Date().toISOString().slice(0, 10),
    notes: '',
  }));
  const [savingTransfer, setSavingTransfer] = useState(false);

  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [savingExpense, setSavingExpense] = useState(false);
  const [expenseForm, setExpenseForm] = useState(() => ({
    propertyId: '',
    category: 'cleaning' as ExpenseCategory,
    title: '',
    amountMad: 200,
    date: new Date().toISOString().slice(0, 10),
    vendor: '',
  }));

  const [refundModalOpen, setRefundModalOpen] = useState(false);
  const [savingRefund, setSavingRefund] = useState(false);
  const [refundForm, setRefundForm] = useState(() => ({
    propertyId: '',
    guestName: '',
    source: 'airbnb_cancellation' as ExtraIncomeSource,
    payoutStatus: 'pending' as PayoutStatus,
    amountMad: 0,
    date: new Date().toISOString().slice(0, 10),
    reference: '',
    notes: '',
  }));

  useEffect(() => {
    try {
      sessionStorage.setItem(BROTHER_SUBTAB_KEY, subTab);
      const url = new URL(window.location.href);
      if (subTab === 'overview') url.searchParams.delete('btab');
      else url.searchParams.set('btab', subTab);
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    } catch {
      // ignore
    }
  }, [subTab]);

  const managedProps = useMemo(
    () => state.properties.filter((p) => p.isManagedForOther),
    [state.properties]
  );

  const activePropIds = useMemo(() => {
    if (selectedPropId !== 'all' && managedProps.some((p) => p.id === selectedPropId)) {
      return new Set([selectedPropId]);
    }
    return new Set(managedProps.map((p) => p.id));
  }, [managedProps, selectedPropId]);

  const activeProps = useMemo(
    () => managedProps.filter((p) => activePropIds.has(p.id)),
    [managedProps, activePropIds]
  );

  const propById = useMemo(
    () => new Map(managedProps.map((p) => [p.id, p])),
    [managedProps]
  );

  const defaultProp = activeProps[0] ?? managedProps[0] ?? null;
  const ownerLabel =
    defaultProp?.ownerLabel?.trim() || (ar ? 'أخي' : fr ? 'Mon frère' : 'My brother');

  const rates = useMemo<Record<Currency, number>>(
    () => ({
      MAD: 1,
      EUR: state.exchangeRates?.EUR ?? DEFAULT_MAD_TO_CURRENCY.EUR,
      USD: state.exchangeRates?.USD ?? DEFAULT_MAD_TO_CURRENCY.USD,
      GBP: state.exchangeRates?.GBP ?? DEFAULT_MAD_TO_CURRENCY.GBP,
    }),
    [state.exchangeRates]
  );

  const activeAccounts = useMemo(
    () => (state.moneyAccounts ?? []).filter((a) => !a.isArchived),
    [state.moneyAccounts]
  );

  const accountStats = useMemo(
    () => computeAccountStats(activeAccounts, state.moneyTransactions ?? [], rates),
    [activeAccounts, state.moneyTransactions, rates]
  );

  const accountBalanceMad = useMemo(
    () => computeAccountBalancesMad(activeAccounts, accountStats, rates),
    [activeAccounts, accountStats, rates]
  );

  const payoutAccount = useMemo(() => {
    return (
      activeAccounts.find((a) => a.isPayoutDefault) ||
      activeAccounts.find(
        (a) => a.name.toLowerCase().includes('cih') && a.name.toLowerCase().includes('principal')
      ) ||
      activeAccounts.find((a) => a.type === 'bank') ||
      activeAccounts[0] ||
      null
    );
  }, [activeAccounts]);

  const scopedContracts = useMemo(
    () => contracts.filter((c) => activePropIds.has(c.propertyId || '')),
    [contracts, activePropIds]
  );

  const signedContracts = useMemo(
    () =>
      scopedContracts
        .filter((c) => c.status === 'signed')
        .sort((a, b) => {
          const toMs = (v?: string | null) => {
            if (!v) return 0;
            const n = Date.parse(v);
            return Number.isNaN(n) ? 0 : n;
          };
          const diff = toMs(b.signedAt || b.sentAt) - toMs(a.signedAt || a.sentAt);
          if (diff !== 0) return diff;
          return (b.startDate || '').localeCompare(a.startDate || '');
        }),
    [scopedContracts]
  );

  const scopedReservations = useMemo(
    () => reservations.filter((r) => activePropIds.has(r.propertyId || '')),
    [reservations, activePropIds]
  );

  const scopedTransfers = useMemo(
    () =>
      (state.ownerTransfers ?? [])
        .filter((trItem) => activePropIds.has(trItem.propertyId))
        .sort(
          (a, b) =>
            b.date.localeCompare(a.date) || (b.createdAt || '').localeCompare(a.createdAt || '')
        ),
    [state.ownerTransfers, activePropIds]
  );

  const scopedRefunds = useMemo(
    () =>
      (state.extraIncomes ?? [])
        .filter((x) => activePropIds.has(x.propertyId))
        .sort((a, b) => b.date.localeCompare(a.date)),
    [state.extraIncomes, activePropIds]
  );

  const scopedExpenses = useMemo(
    () =>
      (state.expenses ?? [])
        .filter((e) => activePropIds.has(e.propertyId))
        .sort((a, b) => b.date.localeCompare(a.date)),
    [state.expenses, activePropIds]
  );

  const transferSumByContractId = useMemo(() => {
    const map = new Map<string, number>();
    for (const trItem of scopedTransfers) {
      if (!trItem.contractId) continue;
      map.set(
        trItem.contractId,
        Math.round(((map.get(trItem.contractId) || 0) + (trItem.amountMad || 0)) * 100) / 100
      );
    }
    return map;
  }, [scopedTransfers]);

  const summary = useMemo(() => {
    let totalReceivedOwnerMad = 0;
    let receivedCount = 0;
    let pendingAirbnbMad = 0;
    let pendingCount = 0;
    let hostCommissionMad = 0;
    let totalGrossMad = 0;

    for (const c of signedContracts) {
      const prop = propById.get(c.propertyId);
      const net = getContractNetPayout(c);
      totalGrossMad += c.rentMad || 0;
      const split = splitOwnerShare(net, prop);
      hostCommissionMad += split.hostShareMad;
      if (getContractPayoutStatus(c) === 'paid') {
        totalReceivedOwnerMad += split.ownerShareMad;
        receivedCount += 1;
      } else {
        pendingAirbnbMad += split.ownerShareMad;
        pendingCount += 1;
      }
    }

    const settledMad = scopedTransfers.reduce((acc, trItem) => acc + (trItem.amountMad || 0), 0);
    const owedNowMad = Math.max(0, Math.round((totalReceivedOwnerMad - settledMad) * 100) / 100);
    const refundsTotalMad = scopedRefunds.reduce((acc, x) => acc + (x.amountMad || 0), 0);
    const expensesTotalMad = scopedExpenses.reduce((acc, e) => acc + (e.amountMad || 0), 0);

    const activeStays = signedContracts
      .filter((c) => !isContractPast(c, todayIso))
      .sort((a, b) => (a.startDate || '9999').localeCompare(b.startDate || '9999'));
    const nextStay = activeStays[0] ?? null;

    return {
      totalReceivedOwnerMad: Math.round(totalReceivedOwnerMad * 100) / 100,
      receivedCount,
      pendingAirbnbMad: Math.round(pendingAirbnbMad * 100) / 100,
      pendingCount,
      settledMad: Math.round(settledMad * 100) / 100,
      owedNowMad,
      hostCommissionMad: Math.round(hostCommissionMad * 100) / 100,
      totalGrossMad: Math.round(totalGrossMad * 100) / 100,
      refundsTotalMad: Math.round(refundsTotalMad * 100) / 100,
      expensesTotalMad: Math.round(expensesTotalMad * 100) / 100,
      nextStay,
      activeStaysCount: activeStays.length,
    };
  }, [signedContracts, propById, scopedTransfers, scopedRefunds, scopedExpenses, todayIso]);

  const kycReviewCount = useMemo(
    () =>
      scopedContracts.filter(
        (c) => c.kycStatus === 'review' && (c.status === 'sent' || c.status === 'viewed')
      ).length,
    [scopedContracts]
  );

  const openTransferModal = (opts: {
    property: Property;
    contractId?: string | null;
    guestName?: string;
    remainingMad: number;
  }) => {
    const cleanRem = Math.max(0, Math.round(opts.remainingMad * 100) / 100);
    setTransferModal({
      ...opts,
      ownerLabel: opts.property.ownerLabel?.trim() || ownerLabel,
      remainingMad: cleanRem,
    });
    setTransferForm({
      amountMad: cleanRem > 0 ? String(cleanRem) : '',
      isExternal: activeAccounts.length === 0,
      accountId: payoutAccount?.id || activeAccounts[0]?.id || '',
      date: new Date().toISOString().slice(0, 10),
      notes: opts.guestName
        ? tx(`Contrat ${opts.guestName}`, `Contract ${opts.guestName}`, `عقد ${opts.guestName}`)
        : '',
    });
  };

  const handleSaveTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferModal || savingTransfer) return;
    const parsedAmount = Number(String(transferForm.amountMad).replace(',', '.'));
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      onNotify(
        'err',
        tx('Entrez un montant supérieur à 0.', 'Enter an amount greater than 0.', 'أدخل مبلغًا أكبر من 0.')
      );
      return;
    }
    setSavingTransfer(true);
    try {
      const ok = await addOwnerTransfer({
        propertyId: transferModal.property.id,
        contractId: transferModal.contractId || null,
        amountMad: Math.round(parsedAmount * 100) / 100,
        isExternal: transferForm.isExternal,
        accountId: transferForm.isExternal ? null : transferForm.accountId || payoutAccount?.id || null,
        date: transferForm.date || new Date().toISOString().slice(0, 10),
        notes: transferForm.notes.trim() || undefined,
      });
      if (ok) {
        if (transferModal.contractId) {
          const prevPaid = transferSumByContractId.get(transferModal.contractId) || 0;
          const totalAfter = prevPaid + parsedAmount;
          const target = signedContracts.find((c) => c.id === transferModal.contractId);
          if (target) {
            const share = splitOwnerShare(getContractNetPayout(target), transferModal.property).ownerShareMad;
            if (totalAfter + 0.01 >= share) {
              onPatchContract({
                ...target,
                ownerSettled: true,
                ownerSettledAt: new Date().toISOString(),
              });
            }
          }
        }
        onRefreshWallet();
        setTransferModal(null);
      }
    } finally {
      setSavingTransfer(false);
    }
  };

  const handleDeleteTransfer = async (
    trItem: { id: string; amountMad: number; accountName?: string; isExternal: boolean; contractId?: string | null },
    label: string
  ) => {
    const ok = await confirm({
      tone: 'danger',
      badge: tx('Suppression transfert', 'Delete transfer', 'حذف التحويل'),
      title: tx(
        `Supprimer ce transfert de ${formatMoney(trItem.amountMad, cur, lang)} ?`,
        `Delete this ${formatMoney(trItem.amountMad, cur, lang)} transfer?`,
        `حذف هذا التحويل بمبلغ ${formatMoney(trItem.amountMad, cur, lang)}؟`
      ),
      description: trItem.isExternal
        ? tx(
            `Le montant dû à ${label} sera réajusté. Aucun compte bancaire n’est affecté.`,
            `The balance owed to ${label} will be restored. No bank account is affected.`,
            `ستتم استعادة الرصيد المستحق لـ ${label}. لن يتأثر أي حساب بنكي.`
          )
        : tx(
            `Le montant dû à ${label} sera réajusté et le débit sur ${trItem.accountName || 'votre compte'} sera retiré.`,
            `The balance owed to ${label} will be restored and the debit on ${trItem.accountName || 'your account'} will be removed.`,
            `ستتم استعادة الرصيد المستحق لـ ${label} وإلغاء الخصم من ${trItem.accountName || 'حسابك'}.`
          ),
      confirmLabel: tx('Supprimer', 'Delete', 'حذف'),
      cancelLabel: tx('Annuler', 'Cancel', 'إلغاء'),
    });
    if (!ok) return;
    const done = await deleteOwnerTransfer(trItem.id);
    if (done) {
      if (trItem.contractId) {
        const target = signedContracts.find((c) => c.id === trItem.contractId);
        if (target) onPatchContract({ ...target, ownerSettled: false, ownerSettledAt: null });
      }
      onRefreshWallet();
    }
  };

  const handleTogglePayout = async (c: ClientContract) => {
    if (updatingContractId === c.id) return;
    const nextStatus: PayoutStatus = getContractPayoutStatus(c) === 'paid' ? 'pending' : 'paid';
    setUpdatingContractId(c.id);
    try {
      const res = await fetch('/api/admin/clients', {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: 'contract.payout', id: c.id, status: nextStatus }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.contract) {
        onNotify(
          'err',
          tx(
            'Impossible de mettre à jour le versement.',
            'Failed to update payout status.',
            'تعذّر تحديث حالة التحويل.'
          )
        );
        return;
      }
      onPatchContract(data.contract as ClientContract);
      onRefreshWallet();
      onNotify(
        'ok',
        nextStatus === 'paid'
          ? tx(
              `Versement Airbnb marqué reçu (${c.userName || c.propertyName}).`,
              `Airbnb payout marked received (${c.userName || c.propertyName}).`,
              `تم تحديد الدفعة كمُستلمة (${c.userName || c.propertyName}).`
            )
          : tx(
              `Versement remis en attente (${c.userName || c.propertyName}).`,
              `Payout marked pending (${c.userName || c.propertyName}).`,
              `أُعيدت الدفعة إلى قيد الانتظار (${c.userName || c.propertyName}).`
            )
      );
    } catch {
      onNotify(
        'err',
        tx('Erreur réseau.', 'Network error.', 'خطأ في الشبكة.')
      );
    } finally {
      setUpdatingContractId(null);
    }
  };

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetPropId = expenseForm.propertyId || defaultProp?.id || '';
    if (!expenseForm.title.trim() || !targetPropId) return;
    setSavingExpense(true);
    try {
      await addExpense({
        propertyId: targetPropId,
        category: expenseForm.category,
        title: expenseForm.title.trim(),
        amountMad: Number(expenseForm.amountMad) || 0,
        date: expenseForm.date,
        month: expenseForm.date.slice(0, 7),
        vendor: expenseForm.vendor.trim(),
        notes: '',
      });
      setExpenseModalOpen(false);
    } finally {
      setSavingExpense(false);
    }
  };

  const handleSaveRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetPropId = refundForm.propertyId || defaultProp?.id || '';
    if (!refundForm.guestName.trim() || !targetPropId || !(Number(refundForm.amountMad) > 0)) return;
    setSavingRefund(true);
    try {
      const ok = await addExtraIncome({
        propertyId: targetPropId,
        guestName: refundForm.guestName.trim(),
        source: refundForm.source,
        payoutStatus: refundForm.payoutStatus,
        amountMad: Math.round(Number(refundForm.amountMad) * 100) / 100,
        date: refundForm.date,
        month: refundForm.date.slice(0, 7),
        reference: refundForm.reference.trim(),
        notes: refundForm.notes.trim(),
      });
      if (ok) setRefundModalOpen(false);
    } finally {
      setSavingRefund(false);
    }
  };

  const handleDeleteRefund = async (inc: ExtraIncome) => {
    const ok = await confirm({
      tone: 'danger',
      badge: tx('Suppression', 'Delete', 'حذف'),
      title: tx(
        `Supprimer ce remboursement de ${formatMoney(inc.amountMad, cur, lang)} ?`,
        `Delete this ${formatMoney(inc.amountMad, cur, lang)} refund?`,
        `حذف هذا الاسترداد بمبلغ ${formatMoney(inc.amountMad, cur, lang)}؟`
      ),
      description: inc.guestName,
      confirmLabel: tx('Supprimer', 'Delete', 'حذف'),
      cancelLabel: tx('Annuler', 'Cancel', 'إلغاء'),
    });
    if (!ok) return;
    await deleteExtraIncome(inc.id);
  };

  const openBrotherContractDraft = (draft: ContractDraftInput | null = null) => {
    setContractsPreset((prev) => ({
      filter: 'all',
      seq: prev.seq + 1,
      draft: draft ?? (defaultProp ? { propertyId: defaultProp.id, startDate: '', endDate: '' } : null),
    }));
    setSubTab('contracts');
  };

  const enrichedProps = useMemo(
    () =>
      propertiesList
        .filter((p) => activePropIds.has(p.id))
        .map((p) => {
          const full = propById.get(p.id);
          return {
            ...p,
            address: full?.address,
            googleMapsUrl: full?.googleMapsUrl,
          };
        }),
    [propertiesList, activePropIds, propById]
  );

  if (managedProps.length === 0) {
    return (
      <div className="card card-pad" style={{ textAlign: 'center', padding: 48 }}>
        <KeyRound size={28} color="var(--text-muted)" style={{ marginBottom: 10 }} />
        <h2 style={{ margin: '0 0 6px', fontSize: 18 }}>
          {tx('Aucun appartement tiers configuré', 'No managed apartment configured', 'لا توجد شقة مُدارة لطرف آخر')}
        </h2>
        <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-muted)' }}>
          {tx(
            'Activez l’option « Géré pour un autre propriétaire » sur un logement pour le suivre séparément ici.',
            'Enable "Managed for another owner" on a property to isolate all its tracking here.',
            'فعّل خيار «مُدار لحساب مالك آخر» على العقار لتتبّعه هنا بشكل منفصل تمامًا.'
          )}
        </p>
      </div>
    );
  }

  const totalFlow = summary.settledMad + summary.owedNowMad + summary.pendingAirbnbMad;
  const settledPct = totalFlow > 0 ? Math.round((summary.settledMad / totalFlow) * 100) : 0;
  const owedPct = totalFlow > 0 ? Math.round((summary.owedNowMad / totalFlow) * 100) : 0;
  const pendPct = totalFlow > 0 ? Math.max(0, 100 - settledPct - owedPct) : 0;

  return (
    <div className="mw-page mw-br-page">
      {/* Focused Obsidian-Violet Hero */}
      <section className="mw-hero mw-br-hero">
        <div className="mw-hero-glow mw-br-glow" aria-hidden="true" />
        <div className="mw-hero-grid-tex" aria-hidden="true" />

        <div className="mw-hero-top">
          <div className="mw-hero-eyebrow mw-br-eyebrow">
            <span className="mw-hero-live-dot mw-br-live-dot" aria-hidden="true" />
            <span>
              {tx(
                `ESPACE SÉPARÉ · ${ownerLabel.toUpperCase()}`,
                `SEPARATE SPACE · ${ownerLabel.toUpperCase()}`,
                `مساحة منفصلة · ${ownerLabel}`
              )}
            </span>
          </div>

          <div className="mw-hero-controls">
            {managedProps.length > 1 ? (
              <select
                className="mw-hero-select"
                value={selectedPropId}
                onChange={(e) => setSelectedPropId(e.target.value)}
                aria-label={tx('Appartement', 'Apartment', 'الشقة')}
              >
                <option value="all">{tx('Tous ses biens', 'All apartments', 'كل الشقق')}</option>
                {managedProps.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            ) : (
              defaultProp && (
                <span className="mw-br-prop-pill" title={defaultProp.name}>
                  <Building2 size={12} />
                  <span>{defaultProp.name}</span>
                </span>
              )
            )}
          </div>
        </div>

        <div className="mw-hero-stage">
          <div className="mh-fin-stage-lbl">
            <span>
              {tx(
                `À transférer à ${ownerLabel} maintenant`,
                `Owed to ${ownerLabel} now`,
                `المستحق تحويله إلى ${ownerLabel} الآن`
              )}
            </span>
            <span className="mw-rate-pill mw-br-comm-pill">
              {(defaultProp?.ownerCommissionPct ?? 0) > 0
                ? tx(
                    `${defaultProp?.ownerCommissionPct}% commission`,
                    `${defaultProp?.ownerCommissionPct}% fee`,
                    `عمولة ${defaultProp?.ownerCommissionPct}%`
                  )
                : tx('100% pour lui · 0% com.', '100% to him · 0% fee', '100% له · 0% عمولة')}
            </span>
          </div>

          {(() => {
            const full = formatMoney(summary.owedNowMad, cur, lang);
            const m = /^(.+?)\s+(د\.م\.|[A-Z€$£]+)$/.exec(full.trim());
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
              <span className="num">{formatMoney(summary.settledMad, cur, lang)}</span>{' '}
              {tx('déjà transféré', 'transferred', 'تم تحويله')}
            </span>
            {summary.pendingAirbnbMad > 0 && (
              <span className="mw-hero-pending">
                <Clock size={11} />
                <span className="num">{formatMoney(summary.pendingAirbnbMad, cur, lang)}</span>{' '}
                {tx('en attente Airbnb', 'pending Airbnb', 'قيد انتظار Airbnb')}
              </span>
            )}
            <span className="mh-fin-pill neutral">
              <Info size={11} />
              {tx(
                'Séparé de vos appartements',
                'Isolated from your stays',
                'منفصل عن شققك'
              )}
            </span>
          </div>

          <div className="mw-hero-flowbar" aria-hidden="true">
            {totalFlow > 0 ? (
              <>
                {settledPct > 0 && <span className="mw-flow-inc" style={{ width: `${settledPct}%` }} />}
                {owedPct > 0 && <span className="mw-br-flow-owed" style={{ width: `${owedPct}%` }} />}
                {pendPct > 0 && <span className="mh-flow-pend" style={{ width: `${pendPct}%` }} />}
              </>
            ) : (
              <span className="mw-flow-idle" />
            )}
          </div>
        </div>

        {/* 4 Clear, Essential KPIs */}
        <div className="mh-fin-kpis">
          <div className="mh-fin-kpi">
            <span className="mw-hero-kpi-lbl">{tx('À transférer', 'To transfer', 'مستحق التحويل')}</span>
            <strong className="num" style={{ color: summary.owedNowMad > 0 ? '#c4b5fd' : '#6ee7b7' }}>
              {formatMoney(summary.owedNowMad, cur, lang)}
            </strong>
            <small>
              <span className="num">{summary.receivedCount}</span>{' '}
              {tx('séjour(s) reçu(s)', 'received stay(s)', 'إقامة مستلمة')}
            </small>
          </div>
          <div className="mh-fin-kpi">
            <span className="mw-hero-kpi-lbl">{tx('En attente Airbnb', 'Pending Airbnb', 'قيد الانتظار')}</span>
            <strong className="num" style={{ color: summary.pendingAirbnbMad > 0 ? '#fcd34d' : 'rgba(248,250,252,0.78)' }}>
              {formatMoney(summary.pendingAirbnbMad, cur, lang)}
            </strong>
            <small>
              <span className="num">{summary.pendingCount}</span>{' '}
              {tx('contrat(s) signé(s)', 'signed contract(s)', 'عقد موقّع')}
            </small>
          </div>
          <div className="mh-fin-kpi">
            <span className="mw-hero-kpi-lbl">{tx('Total transféré', 'Transferred', 'إجمالي المحوّل')}</span>
            <strong className="num" style={{ color: '#6ee7b7' }}>
              {formatMoney(summary.settledMad, cur, lang)}
            </strong>
            <small>
              <span className="num">{scopedTransfers.length}</span>{' '}
              {tx('virement(s)', 'transfer(s)', 'تحويلات')}
            </small>
          </div>
          <div className="mh-fin-kpi">
            <span className="mw-hero-kpi-lbl">{tx('Prochain séjour', 'Next stay', 'الإقامة القادمة')}</span>
            <strong className="num" style={{ fontSize: 15 }}>
              {summary.nextStay?.startDate ? formatDate(summary.nextStay.startDate, lang) : '—'}
            </strong>
            <small style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {summary.nextStay
                ? summary.nextStay.userName || tx('Voyageur', 'Guest', 'ضيف')
                : tx('Aucun séjour actif', 'No active stay', 'لا توجد إقامة قادمة')}
            </small>
          </div>
        </div>

        <div className="mh-fin-actions mw-br-actions">
          <button
            type="button"
            className="mw-act-btn mw-br-act-primary"
            disabled={!defaultProp}
            onClick={() =>
              defaultProp &&
              openTransferModal({
                property: defaultProp,
                remainingMad: summary.owedNowMad,
              })
            }
          >
            <span className="mw-act-ico"><Send size={15} /></span>
            <span>{tx('Enregistrer un transfert', 'Record transfer', 'تسجيل تحويل')}</span>
          </button>
          <button
            type="button"
            className="mw-act-btn ghost"
            onClick={() => openBrotherContractDraft(null)}
          >
            <span className="mw-act-ico"><FileSignature size={15} /></span>
            <span>{tx('Nouveau contrat', 'New contract', 'عقد جديد')}</span>
          </button>
        </div>
      </section>

      {/* Clean Single-Row Sub-Navigation */}
      <div className="mh-fin-toolbar mw-br-toolbar">
        <div
          className="mh-fin-tabs"
          role="tablist"
          aria-label={tx('Sections appartement frère', "Brother's apartment sections", 'أقسام شقة أخي')}
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'overview'}
            className={`mh-fin-tab ${subTab === 'overview' ? 'active' : ''}`}
            onClick={() => setSubTab('overview')}
          >
            <Send size={14} />
            <span>{tx('Résumé & Transferts', 'Summary & Transfers', 'الملخص والتحويلات')}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'contracts'}
            className={`mh-fin-tab ${subTab === 'contracts' ? 'active' : ''}`}
            onClick={() => setSubTab('contracts')}
          >
            <FileSignature size={14} />
            <span>{tx('Contrats', 'Contracts', 'العقود')}</span>
            <span className="mh-tab-count num">
              {kycReviewCount > 0 ? kycReviewCount : scopedContracts.length}
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'reservations'}
            className={`mh-fin-tab ${subTab === 'reservations' ? 'active' : ''}`}
            onClick={() => setSubTab('reservations')}
          >
            <CalendarCheck2 size={14} />
            <span>{tx('Réservations', 'Bookings', 'الحجوزات')}</span>
            <span className="mh-tab-count num">{summary.activeStaysCount}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'calendar'}
            className={`mh-fin-tab ${subTab === 'calendar' ? 'active' : ''}`}
            onClick={() => setSubTab('calendar')}
          >
            <CalendarDays size={14} />
            <span>{tx('Calendrier', 'Calendar', 'التقويم')}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'guests'}
            className={`mh-fin-tab ${subTab === 'guests' ? 'active' : ''}`}
            onClick={() => setSubTab('guests')}
          >
            <Users size={14} />
            <span>{tx('Voyageurs', 'Guests', 'الضيوف')}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'property'}
            className={`mh-fin-tab ${subTab === 'property' ? 'active' : ''}`}
            onClick={() => setSubTab('property')}
          >
            <Building2 size={14} />
            <span>{tx('Bien & Dépenses', 'Property & Costs', 'الشقة والمصاريف')}</span>
          </button>
        </div>
      </div>

      {/* Sub-Tab 1: Clear Summary & Transfers */}
      {subTab === 'overview' && (
        <div className="mw-br-overview-grid">
          {/* Signed Stays Tracking */}
          <section className="card mw-br-panel">
            <div className="mw-br-panel-head">
              <div>
                <h2>{tx('Contrats signés', 'Signed contracts', 'العقود الموقّعة')}</h2>
                <p>
                  {tx(
                    'Seuls les contrats signés marqués « Reçu » entrent dans le montant à transférer.',
                    'Only signed contracts marked Received count toward the balance owed.',
                    'العقود الموقّعة المعلّمة كمُستلمة فقط تُحتسب ضمن المبلغ المستحق.'
                  )}
                </p>
              </div>
              <span className="badge badge-neutral num">{signedContracts.length}</span>
            </div>

            {signedContracts.length === 0 ? (
              <div className="mw-br-empty">
                {tx('Aucun contrat signé pour ce logement.', 'No signed contracts yet.', 'لا توجد عقود موقّعة لهذه الشقة بعد.')}
              </div>
            ) : (
              <div className="mw-br-list">
                {signedContracts.map((c) => {
                  const prop = propById.get(c.propertyId);
                  const net = getContractNetPayout(c);
                  const split = splitOwnerShare(net, prop);
                  const isPaid = getContractPayoutStatus(c) === 'paid';
                  const sent = transferSumByContractId.get(c.id) || 0;
                  const rem = Math.max(0, Math.round((split.ownerShareMad - sent) * 100) / 100);
                  const isSettled = Boolean(c.ownerSettled) || (sent > 0 && rem <= 0.01);
                  const nights = computeNightsCount(c.startDate, c.endDate);
                  const busy = updatingContractId === c.id;

                  return (
                    <div key={c.id} className={`mw-br-row${isSettled ? ' is-settled' : ''}`}>
                      <div className="mw-br-row-main">
                        <div className="mw-br-row-top">
                          <strong>{c.userName || tx('Voyageur', 'Guest', 'ضيف')}</strong>
                          <span className={`mh-source-badge ${c.bookingSource === 'airbnb' ? 'airbnb' : 'direct'}`}>
                            {c.bookingSource === 'airbnb' ? 'Airbnb' : tx('Direct', 'Direct', 'مباشر')}
                          </span>
                          {isSettled && (
                            <span className="badge badge-success">
                              {tx('Transféré', 'Transferred', 'مُحوَّل')}
                            </span>
                          )}
                          {!isSettled && isPaid && sent > 0 && (
                            <span className="badge badge-warning">
                              {tx(`Partiel (${formatMoney(sent, cur, lang)})`, `Partial (${formatMoney(sent, cur, lang)})`, `جزئي (${formatMoney(sent, cur, lang)})`)}
                            </span>
                          )}
                        </div>
                        <div className="mw-br-row-meta">
                          <span dir="ltr">
                            {c.startDate ? formatDate(c.startDate, lang) : '—'}
                            {c.endDate ? ` → ${formatDate(c.endDate, lang)}` : ''}
                            {nights > 0 ? ` · ${nights}n` : ''}
                          </span>
                        </div>
                      </div>

                      <div className="mw-br-row-right">
                        <div className="mw-br-row-amt">
                          <strong className="num">{formatMoney(split.ownerShareMad, cur, lang)}</strong>
                          <small>
                            {isPaid
                              ? tx('Reçu', 'Received', 'مُستلم')
                              : tx('En attente', 'Pending', 'قيد الانتظار')}
                          </small>
                        </div>

                        <div className="mw-br-row-actions">
                          <button
                            type="button"
                            className={`btn btn-sm ${isPaid ? 'btn-secondary' : 'btn-primary'}`}
                            disabled={busy}
                            onClick={() => void handleTogglePayout(c)}
                          >
                            {busy ? (
                              <Loader2 size={13} className="spin" />
                            ) : isPaid ? (
                              <CheckCircle2 size={13} />
                            ) : (
                              <Clock size={13} />
                            )}
                            <span>
                              {isPaid
                                ? tx('Reçu', 'Paid', 'مُستلم')
                                : tx('Marquer reçu', 'Mark paid', 'تحديد كمُستلم')}
                            </span>
                          </button>

                          {isPaid && !isSettled && prop && (
                            <button
                              type="button"
                              className="btn btn-sm mw-br-send-btn"
                              onClick={() =>
                                openTransferModal({
                                  property: prop,
                                  contractId: c.id,
                                  guestName: c.userName,
                                  remainingMad: rem > 0 ? rem : split.ownerShareMad,
                                })
                              }
                            >
                              <Send size={12} />
                              <span>{tx('Transférer', 'Send', 'تحويل')}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Right Column: Transfer History + Excluded Refunds Note */}
          <div className="mw-br-side-col">
            <section className="card mw-br-panel">
              <div className="mw-br-panel-head">
                <div>
                  <h2>{tx('Historique des transferts', 'Transfer history', 'سجل التحويلات')}</h2>
                  <p>
                    {tx(
                      'Partiels ou complets, depuis un compte ou hors compte.',
                      'Full or partial, from an account or external.',
                      'كاملة أو جزئية، من حسابك أو خارجه.'
                    )}
                  </p>
                </div>
                {defaultProp && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() =>
                      openTransferModal({
                        property: defaultProp,
                        remainingMad: summary.owedNowMad,
                      })
                    }
                  >
                    <Plus size={13} />
                    <span>{tx('Ajouter', 'Add', 'إضافة')}</span>
                  </button>
                )}
              </div>

              {scopedTransfers.length === 0 ? (
                <div className="mw-br-empty">
                  {tx('Aucun transfert enregistré.', 'No transfers recorded yet.', 'لا توجد تحويلات مسجلة بعد.')}
                </div>
              ) : (
                <div className="mh-owner-hist mw-br-hist">
                  {scopedTransfers.map((trItem) => {
                    const deleting = isBusy(`owner.transfer.delete:${trItem.id}`);
                    return (
                      <div key={trItem.id} className="mh-owner-hist-row">
                        <div className="mh-owner-hist-left">
                          <span className="mh-owner-hist-date num">{formatDate(trItem.date, lang)}</span>
                          <span className={`mh-owner-src-pill ${trItem.isExternal ? 'ext' : 'bank'}`}>
                            {trItem.isExternal ? (
                              <>
                                <Wallet size={10} />
                                <span>{tx('Hors mes comptes', 'External', 'خارج حساباتي')}</span>
                              </>
                            ) : (
                              <>
                                <Landmark size={10} />
                                <span>{trItem.accountName || tx('Compte', 'Account', 'الحساب')}</span>
                              </>
                            )}
                          </span>
                          {trItem.notes && <span className="mh-owner-hist-note">{trItem.notes}</span>}
                        </div>
                        <div className="mh-owner-hist-right">
                          <strong className="num">-{formatMoney(trItem.amountMad, cur, lang)}</strong>
                          <button
                            type="button"
                            className="icon-btn"
                            disabled={deleting}
                            onClick={() => void handleDeleteTransfer(trItem, ownerLabel)}
                            title={tx('Supprimer', 'Delete', 'حذف')}
                            aria-label={tx('Supprimer', 'Delete', 'حذف')}
                          >
                            {deleting ? <Loader2 size={13} className="spin" /> : <Trash2 size={13} />}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Refunds (explicitly excluded from transfers to brother) */}
            <section className="card mw-br-panel mw-br-refunds-card">
              <div className="mw-br-panel-head">
                <div>
                  <h2 style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <RotateCcw size={15} color="#059669" />
                    <span>{tx('Remboursements (exclus)', 'Refunds (excluded)', 'الاستردادات (مستبعدة)')}</span>
                  </h2>
                  <p>
                    {tx(
                      `Les remboursements d’annulation ne sont PAS ajoutés au montant dû à ${ownerLabel}.`,
                      `Cancellation refunds are NOT added to what you owe ${ownerLabel}.`,
                      `لا تُضاف استردادات الإلغاء إلى المبلغ المستحق لـ ${ownerLabel}.`
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    setRefundForm({
                      propertyId: defaultProp?.id || '',
                      guestName: '',
                      source: 'airbnb_cancellation',
                      payoutStatus: 'pending',
                      amountMad: 0,
                      date: todayIso,
                      reference: '',
                      notes: '',
                    });
                    setRefundModalOpen(true);
                  }}
                >
                  <Plus size={13} />
                  <span>{tx('Ajouter', 'Add', 'إضافة')}</span>
                </button>
              </div>

              {scopedRefunds.length === 0 ? (
                <div className="mw-br-empty-inline">
                  {tx('Aucun remboursement enregistré pour cet appartement.', 'No refunds logged for this apartment.', 'لا توجد استردادات مسجلة لهذه الشقة.')}
                </div>
              ) : (
                <div className="mw-br-mini-list">
                  {scopedRefunds.map((inc) => {
                    const isPaid = getExtraIncomePayoutStatus(inc) === 'paid';
                    return (
                      <div key={inc.id} className="mw-br-mini-row">
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 700, fontSize: 13 }}>{inc.guestName}</div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                            {getIncomeSourceLabel(inc.source, lang)} · {formatDate(inc.date, lang)}
                          </div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                          <strong className="num" style={{ color: '#059669', fontSize: 13 }}>
                            +{formatMoney(inc.amountMad, cur, lang)}
                          </strong>
                          <button
                            type="button"
                            className={`badge ${isPaid ? 'badge-success' : 'badge-warning'}`}
                            style={{ border: 'none', cursor: 'pointer' }}
                            onClick={() =>
                              void setExtraIncomeStatus(inc.id, isPaid ? 'pending' : 'paid')
                            }
                          >
                            {isPaid ? tx('Reçu', 'Paid', 'مُستلم') : tx('Att.', 'Pend.', 'منتظر')}
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            onClick={() => void handleDeleteRefund(inc)}
                            aria-label={tx('Supprimer', 'Delete', 'حذف')}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* Sub-Tab 2: Contracts */}
      {subTab === 'contracts' && (
        <AdminContractsPanel
          key={contractsPreset.seq}
          initialFilter={contractsPreset.filter}
          initialDraft={contractsPreset.draft}
          language={lang}
          contracts={scopedContracts}
          clients={clients}
          properties={enrichedProps}
          onReload={onReload}
          onRefreshWallet={onRefreshWallet}
          onNotify={onNotify}
          onPreviewContract={onPreviewContract}
        />
      )}

      {/* Sub-Tab 3: Reservations */}
      {subTab === 'reservations' && (
        <AdminReservationsPage
          language={lang}
          contracts={scopedContracts}
          reservations={scopedReservations}
          properties={enrichedProps}
          onReload={onReload}
          onUpdateReservation={onUpdateReservation}
          onOpenContracts={() => openBrotherContractDraft(null)}
        />
      )}

      {/* Sub-Tab 4: Calendar */}
      {subTab === 'calendar' && (
        <CalendarHeatmapPage
          contracts={scopedContracts}
          reservations={scopedReservations}
          propertyScope="managed"
          onOpenContracts={() => openBrotherContractDraft(null)}
          onCreateContractForRange={(draft) => openBrotherContractDraft(draft)}
          onOpenProperties={() => setSubTab('property')}
        />
      )}

      {/* Sub-Tab 5: Guests */}
      {subTab === 'guests' && (
        <AdminGuestsPage
          language={lang}
          currency={cur}
          contracts={scopedContracts}
          reservations={scopedReservations}
          clients={clients}
          properties={enrichedProps}
          onOpenContracts={() => openBrotherContractDraft(null)}
          onOpenReservations={() => setSubTab('reservations')}
        />
      )}

      {/* Sub-Tab 6: Property Info, Expenses & Maintenance */}
      {subTab === 'property' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
          <PropertiesPage
            propertyScope="managed"
            embedded
            onStartOnboarding={(propId) =>
              openBrotherContractDraft({ propertyId: propId, startDate: '', endDate: '' })
            }
            onLogMaintenance={(propId) => setMaintenancePropId(propId)}
          />

          <section className="card mw-br-panel">
            <div className="mw-br-panel-head">
              <div>
                <h2 style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                  <Receipt size={16} color="var(--warning)" />
                  <span>{tx('Dépenses de cet appartement', 'Expenses for this apartment', 'مصاريف هذه الشقة')}</span>
                </h2>
                <p>
                  {tx(
                    `Total enregistré : ${formatMoney(summary.expensesTotalMad, cur, lang)} — séparé de vos propres finances.`,
                    `Total logged: ${formatMoney(summary.expensesTotalMad, cur, lang)} — isolated from your own finances.`,
                    `الإجمالي المسجل: ${formatMoney(summary.expensesTotalMad, cur, lang)} — منفصل عن ماليتك الخاصة.`
                  )}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  setExpenseForm({
                    propertyId: defaultProp?.id || '',
                    category: 'cleaning',
                    title: '',
                    amountMad: 200,
                    date: todayIso,
                    vendor: '',
                  });
                  setExpenseModalOpen(true);
                }}
              >
                <Plus size={13} />
                <span>{tx('Ajouter une dépense', 'Add expense', 'إضافة مصروف')}</span>
              </button>
            </div>

            {scopedExpenses.length === 0 ? (
              <div className="mw-br-empty">
                {tx('Aucune dépense enregistrée pour cet appartement.', 'No expenses logged for this apartment.', 'لا توجد مصاريف مسجلة لهذه الشقة.')}
              </div>
            ) : (
              <div className="mw-br-mini-list">
                {scopedExpenses.map((exp) => {
                  const deleting = isBusy(`expense.delete:${exp.id}`);
                  return (
                    <div key={exp.id} className="mw-br-mini-row">
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 700, fontSize: 13 }}>{exp.title}</div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                          {t.expenseCategories[exp.category]} · {formatDate(exp.date, lang)}
                          {exp.vendor ? ` · ${exp.vendor}` : ''}
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                        <strong className="num" style={{ color: 'var(--warning)', fontSize: 13 }}>
                          -{formatMoney(exp.amountMad, cur, lang)}
                        </strong>
                        {!exp.maintenanceTicketId ? (
                          <button
                            type="button"
                            className="icon-btn"
                            disabled={deleting}
                            onClick={() => void deleteExpense(exp.id)}
                            aria-label={t.common.delete}
                          >
                            {deleting ? <Loader2 size={13} className="spin" /> : <Trash2 size={13} />}
                          </button>
                        ) : (
                          <span className="badge badge-info">
                            <Wrench size={10} />
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <MaintenancePage
            propertyScope="managed"
            embedded
            preselectedPropertyId={maintenancePropId}
            onClearPreselectedProperty={() => setMaintenancePropId(null)}
          />
        </div>
      )}

      {/* Transfer Modal (partial/full, account balance visible, or external) */}
      {transferModal && (
        <div
          className="modal-backdrop"
          onClick={() => !savingTransfer && setTransferModal(null)}
        >
          <div
            className="modal-dialog"
            role="dialog"
            aria-modal="true"
            style={{ maxWidth: 490 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <div>
                <h2 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Send size={17} color="#7c3aed" />
                  <span>
                    {tx(
                      `Transfert à ${transferModal.ownerLabel}`,
                      `Transfer to ${transferModal.ownerLabel}`,
                      `تحويل إلى ${transferModal.ownerLabel}`
                    )}
                  </span>
                </h2>
                <div style={{ fontSize: 12.2, color: 'var(--text-muted)', marginTop: 3 }}>
                  {transferModal.guestName
                    ? `${transferModal.guestName} · ${transferModal.property.name}`
                    : transferModal.property.name}
                  {transferModal.remainingMad > 0 && (
                    <>
                      {' · '}
                      <strong style={{ color: '#7c3aed' }}>
                        {tx('Reste dû :', 'Remaining:', 'المتبقي:')}{' '}
                        <span className="num">{formatMoney(transferModal.remainingMad, cur, lang)}</span>
                      </strong>
                    </>
                  )}
                </div>
              </div>
              <button
                type="button"
                className="icon-btn"
                disabled={savingTransfer}
                onClick={() => setTransferModal(null)}
                aria-label={t.common.close}
              >
                <X size={16} />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveTransfer(e)}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="form-field">
                  <label>{tx('Montant transféré (MAD)', 'Amount transferred (MAD)', 'المبلغ المحوّل (د.م.)')}</label>
                  <input
                    type="number"
                    className="input num"
                    min={0.01}
                    step="any"
                    required
                    placeholder={tx('Ex. 500', 'e.g. 500', 'مثال: 500')}
                    value={transferForm.amountMad}
                    onChange={(e) => setTransferForm({ ...transferForm, amountMad: e.target.value })}
                    style={{ fontSize: 18, fontWeight: 800, padding: '10px 12px' }}
                  />
                  {transferModal.remainingMad > 0 && (
                    <div className="mh-owner-presets">
                      {[1, 0.5, 0.25].map((ratio) => {
                        const presetVal = Math.round(transferModal.remainingMad * ratio * 100) / 100;
                        return (
                          <button
                            key={ratio}
                            type="button"
                            className={`mh-owner-preset-btn${Number(transferForm.amountMad) === presetVal ? ' active' : ''}`}
                            onClick={() => setTransferForm({ ...transferForm, amountMad: String(presetVal) })}
                          >
                            {ratio === 1 ? tx('Tout', 'All', 'الكل') : <span className="num">{Math.round(ratio * 100)}%</span>}{' '}
                            (<span className="num">{formatMoney(presetVal, cur, lang)}</span>)
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="form-field">
                  <label>{tx('Origine du paiement', 'Payment source', 'مصدر الدفع')}</label>
                  <div className="mh-owner-source-grid">
                    <button
                      type="button"
                      className={`mh-owner-src-card${!transferForm.isExternal ? ' active' : ''}`}
                      disabled={activeAccounts.length === 0}
                      onClick={() => setTransferForm({ ...transferForm, isExternal: false })}
                    >
                      <Landmark size={16} />
                      <div>
                        <strong>{tx('Depuis mon compte', 'From my account', 'من حسابي')}</strong>
                        <small>{tx('Déduit du solde bancaire', 'Debits account balance', 'يُخصم من رصيد الحساب')}</small>
                      </div>
                    </button>
                    <button
                      type="button"
                      className={`mh-owner-src-card${transferForm.isExternal ? ' active ext' : ''}`}
                      onClick={() => setTransferForm({ ...transferForm, isExternal: true })}
                    >
                      <Wallet size={16} />
                      <div>
                        <strong>{tx('Hors mes comptes', 'Outside my accounts', 'خارج حساباتي')}</strong>
                        <small>{tx('Espèces / autre banque', 'Cash / other bank', 'نقد / بنك آخر')}</small>
                      </div>
                    </button>
                  </div>
                </div>

                {!transferForm.isExternal && activeAccounts.length > 0 ? (
                  <div className="form-field">
                    <label>{tx('Compte débité (solde actuel)', 'Account to debit (current balance)', 'الحساب المخصوم منه (الرصيد الحالي)')}</label>
                    <select
                      className="input"
                      value={transferForm.accountId}
                      onChange={(e) => setTransferForm({ ...transferForm, accountId: e.target.value })}
                    >
                      {activeAccounts.map((acc) => {
                        const balMad = accountBalanceMad.get(acc.id) ?? 0;
                        return (
                          <option key={acc.id} value={acc.id}>
                            {acc.name} — {formatMoney(balMad, cur, lang)}
                          </option>
                        );
                      })}
                    </select>
                  </div>
                ) : (
                  <div className="mh-owner-ext-note">
                    {tx(
                      `Aucun compte dans Mon Argent ne sera débité — seul le solde restant dû à ${transferModal.ownerLabel} sera mis à jour.`,
                      `No account in My Wallet will be debited — only the remaining balance owed to ${transferModal.ownerLabel} will update.`,
                      `لن يُخصم أي حساب في أموالي — سيتم تحديث الرصيد المتبقي المستحق لـ ${transferModal.ownerLabel} فقط.`
                    )}
                  </div>
                )}

                <div className="form-grid">
                  <div className="form-field">
                    <label>{t.common.date}</label>
                    <input
                      type="date"
                      className="input"
                      required
                      value={transferForm.date}
                      onChange={(e) => setTransferForm({ ...transferForm, date: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label>{tx('Note (optionnel)', 'Note (optional)', 'ملاحظة (اختياري)')}</label>
                    <input
                      className="input"
                      placeholder={tx('Ex. Virement CIH, espèces...', 'e.g. Bank transfer, cash...', 'مثال: تحويل بنكي، نقد...')}
                      value={transferForm.notes}
                      onChange={(e) => setTransferForm({ ...transferForm, notes: e.target.value })}
                    />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={savingTransfer}
                  onClick={() => setTransferModal(null)}
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  className="mh-owner-settle-btn"
                  disabled={savingTransfer}
                >
                  {savingTransfer ? <Loader2 size={14} className="spin" /> : <Send size={14} />}
                  <span>
                    {savingTransfer
                      ? tx('Enregistrement...', 'Saving...', 'جارٍ الحفظ...')
                      : transferForm.isExternal
                        ? tx('Enregistrer (hors compte)', 'Save (external)', 'حفظ (خارج الحساب)')
                        : tx('Enregistrer le transfert', 'Save transfer', 'حفظ التحويل')}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Expense Modal */}
      {expenseModalOpen && (
        <div className="modal-backdrop" onClick={() => !savingExpense && setExpenseModalOpen(false)}>
          <div
            className="modal-dialog"
            role="dialog"
            aria-modal="true"
            style={{ maxWidth: 460 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h2 style={{ margin: 0 }}>
                {tx('Nouvelle dépense', 'New expense', 'مصروف جديد')}
              </h2>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setExpenseModalOpen(false)}
                aria-label={t.common.close}
              >
                <X size={16} />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveExpense(e)}>
              <div className="modal-body">
                <div className="form-grid">
                  {managedProps.length > 1 && (
                    <div className="form-field full">
                      <label>{tx('Appartement', 'Apartment', 'الشقة')}</label>
                      <select
                        className="select"
                        value={expenseForm.propertyId}
                        onChange={(e) => setExpenseForm({ ...expenseForm, propertyId: e.target.value })}
                      >
                        {managedProps.map((p) => (
                          <option key={p.id} value={p.id}>{p.name}</option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div className="form-field full">
                    <label>{t.financials.expenseTitle}</label>
                    <input
                      className="input"
                      required
                      value={expenseForm.title}
                      onChange={(e) => setExpenseForm({ ...expenseForm, title: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label>{tx('Catégorie', 'Category', 'الفئة')}</label>
                    <select
                      className="select"
                      value={expenseForm.category}
                      onChange={(e) => setExpenseForm({ ...expenseForm, category: e.target.value as ExpenseCategory })}
                    >
                      {EXPENSE_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>{t.expenseCategories[cat]}</option>
                      ))}
                    </select>
                  </div>
                  <div className="form-field">
                    <label>{tx('Montant (MAD)', 'Amount (MAD)', 'المبلغ (د.م.)')}</label>
                    <input
                      type="number"
                      step="any"
                      min="0.01"
                      className="input num"
                      required
                      value={expenseForm.amountMad || ''}
                      onChange={(e) => setExpenseForm({ ...expenseForm, amountMad: Number(e.target.value) })}
                    />
                  </div>
                  <div className="form-field">
                    <label>{t.common.date}</label>
                    <input
                      type="date"
                      className="input"
                      required
                      value={expenseForm.date}
                      onChange={(e) => setExpenseForm({ ...expenseForm, date: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label>{tx('Prestataire', 'Vendor', 'المورّد')}</label>
                    <input
                      className="input"
                      value={expenseForm.vendor}
                      onChange={(e) => setExpenseForm({ ...expenseForm, vendor: e.target.value })}
                    />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setExpenseModalOpen(false)}>
                  {t.common.cancel}
                </button>
                <button type="submit" className="btn btn-primary" disabled={savingExpense}>
                  {savingExpense ? <Loader2 size={14} className="spin" /> : <Plus size={14} />}
                  <span>{t.common.save}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Excluded Refund Modal */}
      {refundModalOpen && (
        <div className="modal-backdrop" onClick={() => !savingRefund && setRefundModalOpen(false)}>
          <div
            className="modal-dialog"
            role="dialog"
            aria-modal="true"
            style={{ maxWidth: 460 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h2 style={{ margin: 0 }}>
                {tx('Ajouter un remboursement', 'Add refund', 'إضافة استرداد')}
              </h2>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setRefundModalOpen(false)}
                aria-label={t.common.close}
              >
                <X size={16} />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveRefund(e)}>
              <div className="modal-body">
                <div className="form-grid">
                  {managedProps.length > 1 && (
                    <div className="form-field full">
                      <label>{tx('Appartement', 'Apartment', 'الشقة')}</label>
                      <select
                        className="select"
                        value={refundForm.propertyId}
                        onChange={(e) => setRefundForm({ ...refundForm, propertyId: e.target.value })}
                      >
                        {managedProps.map((p) => (
                          <option key={p.id} value={p.id}>{p.name}</option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div className="form-field full">
                    <label>{tx('Nom du client *', 'Guest name *', 'اسم الضيف *')}</label>
                    <input
                      className="input"
                      required
                      value={refundForm.guestName}
                      onChange={(e) => setRefundForm({ ...refundForm, guestName: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label>{tx('Type', 'Type', 'النوع')}</label>
                    <select
                      className="select"
                      value={refundForm.source}
                      onChange={(e) => setRefundForm({ ...refundForm, source: e.target.value as ExtraIncomeSource })}
                    >
                      {EXTRA_INCOME_SOURCES.map((src) => (
                        <option key={src} value={src}>{getIncomeSourceLabel(src, lang)}</option>
                      ))}
                    </select>
                  </div>
                  <div className="form-field">
                    <label>{tx('Montant (MAD) *', 'Amount (MAD) *', 'المبلغ (د.م.) *')}</label>
                    <input
                      type="number"
                      step="any"
                      min="0.01"
                      className="input num"
                      required
                      value={refundForm.amountMad || ''}
                      onChange={(e) => setRefundForm({ ...refundForm, amountMad: Number(e.target.value) })}
                    />
                  </div>
                  <div className="form-field">
                    <label>{t.common.date}</label>
                    <input
                      type="date"
                      className="input"
                      required
                      value={refundForm.date}
                      onChange={(e) => setRefundForm({ ...refundForm, date: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label>{tx('Statut', 'Status', 'الحالة')}</label>
                    <select
                      className="select"
                      value={refundForm.payoutStatus}
                      onChange={(e) => setRefundForm({ ...refundForm, payoutStatus: e.target.value as PayoutStatus })}
                    >
                      <option value="pending">{tx('En attente', 'Pending', 'قيد الانتظار')}</option>
                      <option value="paid">{tx('Reçu', 'Paid', 'مُستلم')}</option>
                    </select>
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setRefundModalOpen(false)}>
                  {t.common.cancel}
                </button>
                <button type="submit" className="btn btn-primary" disabled={savingRefund}>
                  {savingRefund ? <Loader2 size={14} className="spin" /> : <CheckCircle2 size={14} />}
                  <span>{t.common.save}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
