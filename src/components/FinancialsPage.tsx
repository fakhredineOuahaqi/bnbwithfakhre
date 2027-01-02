import React, { useMemo, useState } from 'react';
import {
  Building2,
  CalendarCheck2,
  CheckCircle2,
  ChevronDown,
  Clock,
  CreditCard,
  FileText,
  Landmark,
  Loader2,
  MessageCircle,
  Pencil,
  Plus,
  Receipt,
  RotateCcw,
  Search,
  Send,
  Trash2,
  TrendingUp,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import type {
  ClientContract,
  ExpenseCategory,
  ExtraIncome,
  ExtraIncomeSource,
  Language,
  PaymentMethod,
  PaymentStatus,
  PayoutStatus,
  Property,
  RentPayment,
  Tenant,
} from '../types';
import { useApp } from '../context/AppContext';
import { useConfirm } from '../context/confirmContext';
import { getTranslations } from '../utils/i18n';
import { formatDate, formatMoney, formatMonthLabel } from '../utils/currency';
import { computeNightsCount, getContractNetPayout } from '../utils/contractMath';
import { ReceiptModal } from './ReceiptModal';
import { WhatsAppModal } from './WhatsAppModal';
import { LoadMoreBar } from './LoadMoreBar';

const PAYMENT_METHODS: PaymentMethod[] = ['bank_transfer', 'cash', 'check', 'card'];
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

function getIncomeSourceLabel(src: ExtraIncomeSource, lang: Language): string {
  switch (src) {
    case 'airbnb_cancellation':
      return lang === 'ar'
        ? 'استرداد إلغاء Airbnb'
        : lang === 'fr'
          ? 'Remb. annulation Airbnb'
          : 'Airbnb cancellation payout';
    case 'airbnb_adjustment':
      return lang === 'ar'
        ? 'تعديل / تسوية Airbnb'
        : lang === 'fr'
          ? 'Ajustement Airbnb'
          : 'Airbnb adjustment';
    case 'direct_cancellation':
      return lang === 'ar'
        ? 'عربون محتفظ به (حجز مباشر)'
        : lang === 'fr'
          ? 'Acompte conservé (Direct)'
          : 'Retained deposit (Direct)';
    default:
      return lang === 'ar'
        ? 'مدخول إضافي آخر'
        : lang === 'fr'
          ? 'Autre revenu'
          : 'Other income';
  }
}

function getIncomeSourceShortLabel(src: ExtraIncomeSource, lang: Language): string {
  switch (src) {
    case 'airbnb_cancellation':
      return lang === 'ar' ? 'استرداد Airbnb' : lang === 'fr' ? 'Remb. Airbnb' : 'Airbnb payout';
    case 'airbnb_adjustment':
      return lang === 'ar' ? 'تعديل Airbnb' : lang === 'fr' ? 'Ajust. Airbnb' : 'Airbnb adj.';
    case 'direct_cancellation':
      return lang === 'ar' ? 'عربون مباشر' : lang === 'fr' ? 'Acompte Direct' : 'Direct deposit';
    default:
      return lang === 'ar' ? 'أخرى' : lang === 'fr' ? 'Autre' : 'Other';
  }
}

function getDefaultIncomePayoutStatus(src: ExtraIncomeSource): PayoutStatus {
  return src === 'airbnb_cancellation' || src === 'airbnb_adjustment' ? 'pending' : 'paid';
}

function getContractPayoutStatus(c: ClientContract): PayoutStatus {
  if (c.payoutStatus === 'paid') return 'paid';
  if (c.payoutStatus === 'pending') return 'pending';
  return c.bookingSource === 'airbnb' ? 'pending' : 'paid';
}

function getExtraIncomePayoutStatus(inc: ExtraIncome): PayoutStatus {
  return inc.payoutStatus === 'paid' ? 'paid' : 'pending';
}

function splitOwnerShare(
  amountMad: number,
  prop: Property | undefined,
  lang: Language
): { isManaged: boolean; ownerShareMad: number; hostShareMad: number; ownerLabel: string; commissionPct: number } {
  const amt = Math.max(0, Number(amountMad) || 0);
  if (!prop?.isManagedForOther) {
    return { isManaged: false, ownerShareMad: 0, hostShareMad: amt, ownerLabel: '', commissionPct: 100 };
  }
  const pct = Math.max(0, Math.min(100, Number(prop.ownerCommissionPct ?? 0)));
  const hostShareMad = Math.round(amt * (pct / 100) * 100) / 100;
  const ownerShareMad = Math.round((amt - hostShareMad) * 100) / 100;
  return {
    isManaged: true,
    ownerShareMad,
    hostShareMad,
    ownerLabel: prop.ownerLabel?.trim() || (lang === 'ar' ? 'المالك' : lang === 'fr' ? 'Propriétaire' : 'Owner'),
    commissionPct: pct,
  };
}

interface FinancialsPageProps {
  contracts?: ClientContract[];
  propertyScope?: 'all' | 'own' | 'managed';
  onOpenReservations?: () => void;
  onRefreshWallet?: () => void;
  onPatchContract?: (updated: ClientContract) => void;
  onNotify?: (kind: 'ok' | 'err', text: string) => void;
}

function getContractMonth(c: ClientContract): string {
  const raw = c.startDate || c.signedAt || c.sentAt || '';
  return /^\d{4}-\d{2}/.test(raw) ? raw.slice(0, 7) : '';
}

function getRefCode(id: string): string {
  const clean = id.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 8);
  return `MKH-${clean || 'DRAFT'}`;
}

export const FinancialsPage: React.FC<FinancialsPageProps> = ({
  contracts = [],
  propertyScope = 'all',
  onOpenReservations,
  onRefreshWallet,
  onPatchContract,
  onNotify,
}) => {
  const {
    state,
    availableMonths,
    isBusy,
    recordPayment,
    addExpense,
    deleteExpense,
    addExtraIncome,
    updateExtraIncome,
    setExtraIncomeStatus,
    addOwnerTransfer,
    deleteOwnerTransfer,
    deleteExtraIncome,
  } = useApp();
  const confirm = useConfirm();
  const t = getTranslations(state.language);
  const lang = state.language;
  const ar = lang === 'ar';
  const fr = lang === 'fr';
  const tx = (f: string, e: string, a: string) => (ar ? a : fr ? f : e);
  const cur = state.currency;
  const scopedProperties = useMemo(() => {
    if (propertyScope === 'own') return state.properties.filter((p) => !p.isManagedForOther);
    if (propertyScope === 'managed') return state.properties.filter((p) => p.isManagedForOther);
    return state.properties;
  }, [state.properties, propertyScope]);
  const scopedPropIds = useMemo(
    () => new Set(scopedProperties.map((p) => p.id)),
    [scopedProperties]
  );
  const managedPropIds = useMemo(
    () => new Set(state.properties.filter((p) => p.isManagedForOther).map((p) => p.id)),
    [state.properties]
  );
  const scopedContracts = useMemo(() => {
    if (propertyScope === 'own') return contracts.filter((c) => !managedPropIds.has(c.propertyId || ''));
    if (propertyScope === 'managed') return contracts.filter((c) => managedPropIds.has(c.propertyId || ''));
    return contracts;
  }, [contracts, propertyScope, managedPropIds]);
  const scopedExpenses = useMemo(() => {
    if (propertyScope === 'all') return state.expenses;
    return state.expenses.filter((e) => scopedPropIds.has(e.propertyId));
  }, [state.expenses, propertyScope, scopedPropIds]);
  const scopedPayments = useMemo(() => {
    if (propertyScope === 'all') return state.payments;
    return state.payments.filter((p) => scopedPropIds.has(p.propertyId));
  }, [state.payments, propertyScope, scopedPropIds]);
  const activeWalletAccounts = useMemo(
    () => (state.moneyAccounts ?? []).filter((a) => !a.isArchived),
    [state.moneyAccounts]
  );
  const payoutAccount = useMemo(() => {
    return (
      activeWalletAccounts.find((a) => a.isPayoutDefault) ||
      activeWalletAccounts.find((a) => a.name.toLowerCase().includes('cih') && a.name.toLowerCase().includes('principal')) ||
      activeWalletAccounts.find((a) => a.type === 'bank') ||
      activeWalletAccounts[0] ||
      null
    );
  }, [activeWalletAccounts]);
  const propById = useMemo(() => new Map(scopedProperties.map((p) => [p.id, p])), [scopedProperties]);
  const allOwnerTransfers = useMemo(
    () => (propertyScope === 'own' ? [] : Array.isArray(state.ownerTransfers) ? state.ownerTransfers : []),
    [state.ownerTransfers, propertyScope]
  );
  const [ownerHistoryOpen, setOwnerHistoryOpen] = useState<Record<string, boolean>>({});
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

  const [subTab, setSubTab] = useState<'by_property' | 'income' | 'expenses' | 'rents'>(() => {
    const valid = new Set(['by_property', 'income', 'expenses', 'rents']);
    try {
      const fromUrl = new URLSearchParams(window.location.search).get('sub');
      if (fromUrl && valid.has(fromUrl)) return fromUrl as 'by_property' | 'income' | 'expenses' | 'rents';
      const saved = sessionStorage.getItem('mh_fin_subtab');
      if (saved && valid.has(saved)) return saved as 'by_property' | 'income' | 'expenses' | 'rents';
    } catch {
      // ignore storage/URL errors
    }
    return 'by_property';
  });

  React.useEffect(() => {
    try {
      sessionStorage.setItem('mh_fin_subtab', subTab);
      const url = new URL(window.location.href);
      if (subTab === 'by_property') url.searchParams.delete('sub');
      else url.searchParams.set('sub', subTab);
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    } catch {
      // ignore
    }
  }, [subTab]);
  const [periodFilter, setPeriodFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | PaymentStatus>('all');
  const [payoutFilter, setPayoutFilter] = useState<'all' | PayoutStatus>('all');
  const [propertyFilter, setPropertyFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [updatingContractId, setUpdatingContractId] = useState<string | null>(null);
  const [editingIncomeId, setEditingIncomeId] = useState<string | null>(null);
  const [expandedAccIds, setExpandedAccIds] = useState<Set<string>>(() => new Set());
  const FIN_PAGE_SIZE = 10;
  const [finLimits, setFinLimits] = useState<{ key: string; inc: number; stay: number; exp: number }>({
    key: '',
    inc: FIN_PAGE_SIZE,
    stay: FIN_PAGE_SIZE,
    exp: FIN_PAGE_SIZE,
  });

  const toggleAcc = (key: string) => {
    setExpandedAccIds((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const areAllAccOpen = (keys: string[]) =>
    keys.length > 0 && keys.every((k) => expandedAccIds.has(k));

  const toggleAllAcc = (keys: string[]) => {
    setExpandedAccIds((prev) => {
      const next = new Set(prev);
      const shouldCollapse = keys.length > 0 && keys.every((k) => prev.has(k));
      for (const k of keys) {
        if (shouldCollapse) next.delete(k);
        else next.add(k);
      }
      return next;
    });
  };

  const [payModalTarget, setPayModalTarget] = useState<RentPayment | null>(null);
  const [payForm, setPayForm] = useState({
    paidAmountMad: 0,
    paymentMethod: 'bank_transfer' as PaymentMethod,
    paidDate: new Date().toISOString().slice(0, 10),
    reference: '',
  });

  const [receiptTarget, setReceiptTarget] = useState<{
    payment: RentPayment;
    property: Property;
    tenant: Tenant;
  } | null>(null);

  const [waTarget, setWaTarget] = useState<{
    payment: RentPayment;
    property: Property;
    tenant: Tenant;
  } | null>(null);

  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [savingExpense, setSavingExpense] = useState(false);
  const [expenseForm, setExpenseForm] = useState({
    propertyId: scopedProperties[0]?.id || '',
    category: 'cleaning' as ExpenseCategory,
    title: '',
    amountMad: 250,
    date: new Date().toISOString().slice(0, 10),
    vendor: '',
    notes: '',
  });

  const [incomeModalOpen, setIncomeModalOpen] = useState(false);
  const [savingIncome, setSavingIncome] = useState(false);
  const [selectedCancelledId, setSelectedCancelledId] = useState('');
  const [incomeForm, setIncomeForm] = useState(() => ({
    propertyId: scopedProperties[0]?.id || '',
    guestName: '',
    source: 'airbnb_cancellation' as ExtraIncomeSource,
    payoutStatus: 'pending' as PayoutStatus,
    amountMad: 0,
    date: new Date().toISOString().slice(0, 10),
    reference: '',
    notes: '',
  }));

  const allExtraIncomes: ExtraIncome[] = useMemo(() => {
    const base = Array.isArray(state.extraIncomes) ? state.extraIncomes : [];
    if (propertyScope === 'all') return base;
    return base.filter((x) => scopedPropIds.has(x.propertyId));
  }, [state.extraIncomes, propertyScope, scopedPropIds]);

  const cancelledContracts = useMemo(
    () =>
      scopedContracts
        .filter((c) => c.status === 'cancelled' || c.status === 'declined')
        .sort((a, b) => (b.startDate || b.sentAt).localeCompare(a.startDate || a.sentAt)),
    [scopedContracts]
  );

  // Union of all relevant months across signed contracts, extra incomes, expenses & configured months
  const periodOptions = useMemo(() => {
    const set = new Set<string>(availableMonths);
    for (const c of scopedContracts) {
      if (c.status === 'signed') {
        const m = getContractMonth(c);
        if (m) set.add(m);
      }
    }
    for (const inc of allExtraIncomes) {
      if (inc.month) set.add(inc.month);
    }
    for (const e of scopedExpenses) {
      if (e.month) set.add(e.month);
    }
    return [...set].filter(Boolean).sort((a, b) => b.localeCompare(a));
  }, [availableMonths, scopedContracts, allExtraIncomes, scopedExpenses]);

  const signedContracts = useMemo(() => {
    return scopedContracts
      .filter((c) => c.status === 'signed')
      .filter((c) => (periodFilter === 'all' ? true : getContractMonth(c) === periodFilter))
      .filter((c) => (propertyFilter === 'all' ? true : c.propertyId === propertyFilter))
      .sort((a, b) => {
        const toMs = (v?: string | null) => {
          if (!v) return 0;
          const n = Date.parse(v);
          return Number.isNaN(n) ? 0 : n;
        };
        const diff = toMs(b.signedAt || b.sentAt) - toMs(a.signedAt || a.sentAt);
        if (diff !== 0) return diff;
        return (b.startDate || b.sentAt || '').localeCompare(a.startDate || a.sentAt || '');
      });
  }, [scopedContracts, periodFilter, propertyFilter]);

  const filteredExtraIncomes = useMemo(() => {
    return allExtraIncomes
      .filter((inc) => (periodFilter === 'all' ? true : inc.month === periodFilter))
      .filter((inc) => (propertyFilter === 'all' ? true : inc.propertyId === propertyFilter))
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [allExtraIncomes, periodFilter, propertyFilter]);

  const filteredExpenses = useMemo(() => {
    return scopedExpenses
      .filter((e) => (periodFilter === 'all' ? true : e.month === periodFilter))
      .filter((e) => (propertyFilter === 'all' ? true : e.propertyId === propertyFilter))
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [scopedExpenses, periodFilter, propertyFilter]);

  const transferSumByContractId = useMemo(() => {
    const map = new Map<string, number>();
    for (const tr of allOwnerTransfers) {
      if (!tr.contractId) continue;
      map.set(tr.contractId, Math.round(((map.get(tr.contractId) || 0) + (tr.amountMad || 0)) * 100) / 100);
    }
    return map;
  }, [allOwnerTransfers]);

  const allSignedContracts = useMemo(
    () => scopedContracts.filter((c) => c.status === 'signed'),
    [scopedContracts]
  );

  const ownerSummaries = useMemo(() => {
    if (propertyScope === 'own') return [];
    const managedProps = scopedProperties.filter(
      (p) => p.isManagedForOther && (propertyFilter === 'all' || p.id === propertyFilter)
    );
    return managedProps.map((p) => {
      const label = p.ownerLabel?.trim() || (ar ? 'المالك' : fr ? 'Propriétaire' : 'Owner');
      const pct = Math.max(0, Math.min(100, Number(p.ownerCommissionPct ?? 0)));
      const propContracts = allSignedContracts.filter((c) => c.propertyId === p.id);
      const transfers = allOwnerTransfers
        .filter((tr) => tr.propertyId === p.id)
        .sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || '').localeCompare(a.createdAt || ''));
      const propExpensesMad = filteredExpenses
        .filter((e) => e.propertyId === p.id)
        .reduce((acc, e) => acc + (e.amountMad || 0), 0);

      let totalReceivedOwnerMad = 0;
      let paidContractCount = 0;
      let pendingAirbnbMad = 0;
      let pendingAirbnbCount = 0;
      let hostCommissionMad = 0;

      for (const c of propContracts) {
        const split = splitOwnerShare(getContractNetPayout(c), p, lang);
        const isPaid = getContractPayoutStatus(c) === 'paid';
        hostCommissionMad += split.hostShareMad;
        if (split.ownerShareMad <= 0) continue;
        if (isPaid) {
          totalReceivedOwnerMad += split.ownerShareMad;
          paidContractCount += 1;
        } else {
          pendingAirbnbMad += split.ownerShareMad;
          pendingAirbnbCount += 1;
        }
      }
      const settledMad = transfers.reduce((acc, tr) => acc + (tr.amountMad || 0), 0);
      const owedNowMad = Math.max(0, Math.round((totalReceivedOwnerMad - settledMad) * 100) / 100);

      return {
        property: p,
        ownerLabel: label,
        commissionPct: pct,
        totalReceivedOwnerMad: Math.round(totalReceivedOwnerMad * 100) / 100,
        owedNowMad,
        owedNowCount: owedNowMad > 0.01 ? paidContractCount : 0,
        pendingAirbnbMad: Math.round(pendingAirbnbMad * 100) / 100,
        pendingAirbnbCount,
        settledMad: Math.round(settledMad * 100) / 100,
        settledCount: transfers.length,
        transfers,
        hostCommissionMad: Math.round(hostCommissionMad * 100) / 100,
        propExpensesMad: Math.round(propExpensesMad * 100) / 100,
      };
    });
  }, [propertyScope, scopedProperties, propertyFilter, allSignedContracts, allOwnerTransfers, filteredExpenses, lang, ar, fr]);

  const totals = useMemo(() => {
    const grossMad = signedContracts.reduce((acc, c) => acc + (c.rentMad || 0), 0);
    const feeMad = signedContracts.reduce(
      (acc, c) => acc + (c.bookingSource === 'airbnb' ? c.platformFeeMad || 0 : 0),
      0
    );
    let signedNetMad = 0;
    let signedPendingMad = 0;
    for (const c of signedContracts) {
      const split = splitOwnerShare(getContractNetPayout(c), propById.get(c.propertyId), lang);
      const isPaid = getContractPayoutStatus(c) === 'paid';
      signedNetMad += split.hostShareMad;
      if (!isPaid) signedPendingMad += split.hostShareMad;
    }
    let extraIncomeMad = 0;
    let extraPendingMad = 0;
    for (const x of filteredExtraIncomes) {
      const amt = x.amountMad || 0;
      const isPaid = getExtraIncomePayoutStatus(x) === 'paid';
      extraIncomeMad += amt;
      if (!isPaid) extraPendingMad += amt;
    }
    const netIncomeMad = signedNetMad + extraIncomeMad;
    const pendingMad = signedPendingMad + extraPendingMad;
    const receivedMad = Math.max(0, netIncomeMad - pendingMad);
    const pendingCount =
      signedContracts.filter((c) => getContractPayoutStatus(c) === 'pending').length +
      filteredExtraIncomes.filter((x) => getExtraIncomePayoutStatus(x) === 'pending').length;
    const paidCount = signedContracts.length + filteredExtraIncomes.length - pendingCount;
    const totalNights = signedContracts.reduce(
      (acc, c) => acc + computeNightsCount(c.startDate, c.endDate),
      0
    );
    const expensesMad = filteredExpenses.reduce((acc, e) => acc + (e.amountMad || 0), 0);
    const realProfitMad = netIncomeMad - expensesMad;
    const marginPct = netIncomeMad > 0 ? Math.round((realProfitMad / netIncomeMad) * 100) : 0;
    const airbnbCount = signedContracts.filter((c) => c.bookingSource === 'airbnb').length;
    const ownerOwedNowMad = ownerSummaries.reduce((acc, s) => acc + s.owedNowMad, 0);
    const ownerPendingMad = ownerSummaries.reduce((acc, s) => acc + s.pendingAirbnbMad, 0);
    const ownerSettledMad = ownerSummaries.reduce((acc, s) => acc + s.settledMad, 0);
    const ownerLabelsText =
      [...new Set(ownerSummaries.map((s) => s.ownerLabel))].join(' / ') || (ar ? 'المالك' : fr ? 'Propriétaire' : 'Owner');
    return {
      staysCount: signedContracts.length,
      extraCount: filteredExtraIncomes.length,
      airbnbCount,
      totalNights,
      grossMad,
      feeMad,
      signedNetMad,
      extraIncomeMad,
      netIncomeMad,
      pendingMad,
      receivedMad,
      pendingCount,
      paidCount,
      expensesMad,
      realProfitMad,
      marginPct,
      ownerOwedNowMad: Math.round(ownerOwedNowMad * 100) / 100,
      ownerPendingMad: Math.round(ownerPendingMad * 100) / 100,
      ownerSettledMad: Math.round(ownerSettledMad * 100) / 100,
      ownerLabelsText,
    };
  }, [signedContracts, filteredExtraIncomes, filteredExpenses, propById, ownerSummaries, lang, ar, fr]);

  const searchQuery = search.trim().toLowerCase();

  const visibleSignedContracts = useMemo(() => {
    return signedContracts
      .filter((c) => (payoutFilter === 'all' ? true : getContractPayoutStatus(c) === payoutFilter))
      .filter((c) => {
        if (!searchQuery) return true;
        return [
          c.userName || '',
          c.userEmail || '',
          c.userPhone || '',
          c.propertyName || '',
          getRefCode(c.id),
        ]
          .join(' ')
          .toLowerCase()
          .includes(searchQuery);
      });
  }, [signedContracts, payoutFilter, searchQuery]);

  const visibleExtraIncomes = useMemo(() => {
    return filteredExtraIncomes
      .filter((x) => (payoutFilter === 'all' ? true : getExtraIncomePayoutStatus(x) === payoutFilter))
      .filter((x) => {
        if (!searchQuery) return true;
        const propName = scopedProperties.find((p) => p.id === x.propertyId)?.name || '';
        return [x.guestName || '', x.reference || '', x.notes || '', propName]
          .join(' ')
          .toLowerCase()
          .includes(searchQuery);
      });
  }, [filteredExtraIncomes, payoutFilter, searchQuery, scopedProperties]);

  const visibleExpenses = useMemo(() => {
    if (!searchQuery) return filteredExpenses;
    return filteredExpenses.filter((e) => {
      const propName = scopedProperties.find((p) => p.id === e.propertyId)?.name || '';
      const catLabel = t.expenseCategories[e.category] || '';
      return [e.title || '', e.vendor || '', e.notes || '', propName, catLabel]
        .join(' ')
        .toLowerCase()
        .includes(searchQuery);
    });
  }, [filteredExpenses, searchQuery, scopedProperties, t.expenseCategories]);

  const finFilterKey = `${periodFilter}|${propertyFilter}|${payoutFilter}|${searchQuery}`;
  const incLimit = finLimits.key === finFilterKey ? finLimits.inc : FIN_PAGE_SIZE;
  const stayLimit = finLimits.key === finFilterKey ? finLimits.stay : FIN_PAGE_SIZE;
  const expLimit = finLimits.key === finFilterKey ? finLimits.exp : FIN_PAGE_SIZE;

  const shownExtraIncomes = useMemo(
    () => visibleExtraIncomes.slice(0, incLimit),
    [visibleExtraIncomes, incLimit]
  );
  const shownSignedContracts = useMemo(
    () => visibleSignedContracts.slice(0, stayLimit),
    [visibleSignedContracts, stayLimit]
  );
  const shownExpenses = useMemo(
    () => visibleExpenses.slice(0, expLimit),
    [visibleExpenses, expLimit]
  );

  const bumpFinLimit = (bucket: 'inc' | 'stay' | 'exp', delta: number | 'reset') => {
    setFinLimits((prev) => {
      const base =
        prev.key === finFilterKey
          ? prev
          : { key: finFilterKey, inc: FIN_PAGE_SIZE, stay: FIN_PAGE_SIZE, exp: FIN_PAGE_SIZE };
      return {
        ...base,
        [bucket]: delta === 'reset' ? FIN_PAGE_SIZE : base[bucket] + delta,
      };
    });
  };

  const propertyBreakdown = useMemo(() => {
    const rowsMap = new Map<
      string,
      {
        propertyId: string;
        name: string;
        subtitle: string;
        isManagedForOther: boolean;
        ownerLabel: string;
        ownerOwedMad: number;
        ownerTotalMad: number;
        stays: number;
        nights: number;
        grossMad: number;
        feeMad: number;
        extraIncomeMad: number;
        extraCount: number;
        pendingMad: number;
        netMad: number;
        expensesMad: number;
        expenseCount: number;
        profitMad: number;
      }
    >();

    for (const p of scopedProperties) {
      if (propertyFilter !== 'all' && p.id !== propertyFilter) continue;
      rowsMap.set(p.id, {
        propertyId: p.id,
        name: p.name,
        subtitle: [p.neighborhood, p.city].filter(Boolean).join(' · '),
        isManagedForOther: Boolean(p.isManagedForOther),
        ownerLabel: p.ownerLabel?.trim() || (ar ? 'المالك' : fr ? 'Propriétaire' : 'Owner'),
        ownerOwedMad: 0,
        ownerTotalMad: 0,
        stays: 0,
        nights: 0,
        grossMad: 0,
        feeMad: 0,
        extraIncomeMad: 0,
        extraCount: 0,
        pendingMad: 0,
        netMad: 0,
        expensesMad: 0,
        expenseCount: 0,
        profitMad: 0,
      });
    }

    for (const c of signedContracts) {
      const key = c.propertyId || `unlinked:${c.propertyName}`;
      if (!rowsMap.has(key)) {
        rowsMap.set(key, {
          propertyId: c.propertyId || '',
          name: c.propertyName || (ar ? 'العقار' : fr ? 'Logement' : 'Property'),
          subtitle: '',
          isManagedForOther: false,
          ownerLabel: '',
          ownerOwedMad: 0,
          ownerTotalMad: 0,
          stays: 0,
          nights: 0,
          grossMad: 0,
          feeMad: 0,
          extraIncomeMad: 0,
          extraCount: 0,
          pendingMad: 0,
          netMad: 0,
          expensesMad: 0,
          expenseCount: 0,
          profitMad: 0,
        });
      }
      const row = rowsMap.get(key)!;
      const net = getContractNetPayout(c);
      const split = splitOwnerShare(net, propById.get(c.propertyId), lang);
      const isPaid = getContractPayoutStatus(c) === 'paid';
      row.stays += 1;
      row.nights += computeNightsCount(c.startDate, c.endDate);
      row.grossMad += c.rentMad || 0;
      row.feeMad += c.bookingSource === 'airbnb' ? c.platformFeeMad || 0 : 0;
      row.netMad += net;
      if (!isPaid) row.pendingMad += net;
      if (split.isManaged) {
        row.ownerTotalMad += split.ownerShareMad;
        if (isPaid && !c.ownerSettled) row.ownerOwedMad += split.ownerShareMad;
      }
    }

    for (const inc of filteredExtraIncomes) {
      const key = inc.propertyId;
      if (!rowsMap.has(key)) continue;
      const row = rowsMap.get(key)!;
      const amt = inc.amountMad || 0;
      const isPaid = getExtraIncomePayoutStatus(inc) === 'paid';
      row.extraIncomeMad += amt;
      row.extraCount += 1;
      row.netMad += amt;
      if (!isPaid) row.pendingMad += amt;
    }

    for (const exp of filteredExpenses) {
      const key = exp.propertyId;
      if (!rowsMap.has(key)) continue;
      const row = rowsMap.get(key)!;
      row.expensesMad += exp.amountMad || 0;
      row.expenseCount += 1;
    }

    const ownerOwedByProp = new Map(ownerSummaries.map((s) => [s.property.id, s.owedNowMad]));
    const rows = [...rowsMap.values()].map((r) => ({
      ...r,
      ownerOwedMad: r.isManagedForOther ? (ownerOwedByProp.get(r.propertyId) ?? r.ownerOwedMad) : 0,
      profitMad: r.netMad - r.expensesMad,
    }));

    return rows.sort((a, b) => Number(a.isManagedForOther) - Number(b.isManagedForOther) || b.profitMad - a.profitMad || b.netMad - a.netMad);
  }, [scopedProperties, signedContracts, filteredExtraIncomes, filteredExpenses, propertyFilter, propById, ownerSummaries, lang, ar, fr]);

  const maxAbsBar = useMemo(() => {
    return Math.max(
      1,
      ...propertyBreakdown.map((r) => Math.max(Math.abs(r.profitMad), r.netMad, r.expensesMad))
    );
  }, [propertyBreakdown]);

  const expenseByCategory = useMemo(() => {
    const map = new Map<ExpenseCategory, number>();
    for (const e of filteredExpenses) {
      map.set(e.category, (map.get(e.category) || 0) + (e.amountMad || 0));
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  }, [filteredExpenses]);

  const monthPayments = useMemo(() => {
    return scopedPayments
      .filter((p) => (periodFilter === 'all' ? p.month === state.selectedMonth : p.month === periodFilter))
      .filter((p) => (statusFilter === 'all' ? true : p.status === statusFilter))
      .filter((p) => (propertyFilter === 'all' ? true : p.propertyId === propertyFilter));
  }, [scopedPayments, state.selectedMonth, periodFilter, statusFilter, propertyFilter]);

  const openAddExpense = (preselectPropertyId?: string) => {
    const defaultDate =
      periodFilter !== 'all'
        ? `${periodFilter}-15`
        : new Date().toISOString().slice(0, 10);
    setExpenseForm({
      propertyId:
        preselectPropertyId ||
        (propertyFilter !== 'all' ? propertyFilter : scopedProperties[0]?.id || ''),
      category: 'cleaning',
      title: '',
      amountMad: 250,
      date: defaultDate,
      vendor: '',
      notes: '',
    });
    setExpenseModalOpen(true);
  };

  const openRecordPayment = (payment: RentPayment) => {
    const total = payment.expectedBaseMad + payment.expectedSyndicMad;
    setPayModalTarget(payment);
    setPayForm({
      paidAmountMad: total,
      paymentMethod: payment.paymentMethod || 'bank_transfer',
      paidDate: payment.paidDate || new Date().toISOString().slice(0, 10),
      reference: payment.reference || '',
    });
  };

  const handleSavePayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payModalTarget) return;
    void recordPayment(payModalTarget.id, {
      paidAmountMad: Number(payForm.paidAmountMad) || 0,
      paymentMethod: payForm.paymentMethod,
      paidDate: payForm.paidDate,
      reference: payForm.reference.trim(),
    });
    setPayModalTarget(null);
  };

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!expenseForm.title.trim() || !expenseForm.propertyId) return;
    setSavingExpense(true);
    try {
      await addExpense({
        propertyId: expenseForm.propertyId,
        category: expenseForm.category,
        title: expenseForm.title.trim(),
        amountMad: Number(expenseForm.amountMad) || 0,
        date: expenseForm.date,
        month: expenseForm.date.slice(0, 7),
        vendor: expenseForm.vendor.trim(),
        notes: expenseForm.notes.trim(),
      });
      setExpenseModalOpen(false);
    } finally {
      setSavingExpense(false);
    }
  };

  const openAddIncome = (preselectPropertyId?: string) => {
    const defaultDate =
      periodFilter !== 'all'
        ? `${periodFilter}-15`
        : new Date().toISOString().slice(0, 10);
    setEditingIncomeId(null);
    setSelectedCancelledId('');
    setIncomeForm({
      propertyId:
        preselectPropertyId ||
        (propertyFilter !== 'all' ? propertyFilter : scopedProperties[0]?.id || ''),
      guestName: '',
      source: 'airbnb_cancellation',
      payoutStatus: 'pending',
      amountMad: 0,
      date: defaultDate,
      reference: '',
      notes: '',
    });
    setIncomeModalOpen(true);
  };

  const openEditIncome = (inc: ExtraIncome) => {
    setEditingIncomeId(inc.id);
    setSelectedCancelledId('');
    setIncomeForm({
      propertyId: inc.propertyId || scopedProperties[0]?.id || '',
      guestName: inc.guestName || '',
      source: inc.source,
      payoutStatus: getExtraIncomePayoutStatus(inc),
      amountMad: Number(inc.amountMad) || 0,
      date: inc.date || new Date().toISOString().slice(0, 10),
      reference: inc.reference || '',
      notes: inc.notes || '',
    });
    setIncomeModalOpen(true);
  };

  const handlePickCancelledContract = (contractId: string) => {
    setSelectedCancelledId(contractId);
    const found = cancelledContracts.find((c) => c.id === contractId);
    if (!found) return;
    const nextSource: ExtraIncomeSource =
      found.bookingSource === 'airbnb' ? 'airbnb_cancellation' : 'direct_cancellation';
    setIncomeForm((prev) => ({
      ...prev,
      propertyId: found.propertyId || prev.propertyId,
      guestName: found.userName || prev.guestName,
      source: nextSource,
      payoutStatus: getDefaultIncomePayoutStatus(nextSource),
      date: found.startDate || prev.date,
      reference: getRefCode(found.id),
      notes:
        prev.notes ||
        tx(
          `Annulation séjour (${found.startDate || '—'} → ${found.endDate || '—'})`,
          `Cancelled stay (${found.startDate || '—'} → ${found.endDate || '—'})`,
          `إلغاء إقامة (${found.startDate || '—'} ← ${found.endDate || '—'})`
        ),
    }));
  };

  const handleSaveIncome = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!incomeForm.guestName.trim() || !incomeForm.propertyId || !(Number(incomeForm.amountMad) > 0)) {
      return;
    }
    setSavingIncome(true);
    try {
      const payload = {
        propertyId: incomeForm.propertyId,
        guestName: incomeForm.guestName.trim(),
        source: incomeForm.source,
        payoutStatus: incomeForm.payoutStatus,
        amountMad: Math.round(Number(incomeForm.amountMad) * 100) / 100,
        date: incomeForm.date,
        month: incomeForm.date.slice(0, 7),
        reference: incomeForm.reference.trim(),
        notes: incomeForm.notes.trim(),
      };
      const ok = editingIncomeId
        ? await updateExtraIncome(editingIncomeId, payload)
        : await addExtraIncome(payload);
      if (ok) {
        setIncomeModalOpen(false);
        setEditingIncomeId(null);
        setSubTab('income');
      }
    } finally {
      setSavingIncome(false);
    }
  };

  const handleToggleIncomeStatus = async (inc: ExtraIncome) => {
    const nextStatus: PayoutStatus = getExtraIncomePayoutStatus(inc) === 'paid' ? 'pending' : 'paid';
    await setExtraIncomeStatus(inc.id, nextStatus);
  };

  const handleToggleContractPayout = async (c: ClientContract) => {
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
        onNotify?.('err', tx('Impossible de mettre à jour le versement.', 'Failed to update payout status.', 'تعذّر تحديث حالة التحويل.'));
        return;
      }
      onPatchContract?.(data.contract as ClientContract);
      const ws = data?.walletSync as
        | { synced?: boolean; removed?: boolean; reason?: string; accountName?: string; amount?: number; currency?: string }
        | null
        | undefined;
      if (ws?.synced || ws?.removed || (nextStatus === 'pending' && c.ownerSettled)) onRefreshWallet?.();
      const targetName = ws?.accountName || payoutAccount?.name;
      onNotify?.(
        'ok',
        nextStatus === 'paid'
          ? ws?.reason === 'managed_for_other'
            ? tx(
                `Versement marqué reçu (${c.userName || c.propertyName}) · exclu de Mon Argent.`,
                `Marked as received (${c.userName || c.propertyName}) · excluded from My Wallet.`,
                `تم تحديد التحويل كمُستلم (${c.userName || c.propertyName}) · مستثنى من أموالي.`
              )
            : tx(
                `Versement marqué reçu (${c.userName || c.propertyName})${ws?.synced && targetName ? ` · +${ws.amount ?? ''} ${ws.currency ?? 'MAD'} → ${targetName}` : ''}.`,
                `Marked as received (${c.userName || c.propertyName})${ws?.synced && targetName ? ` · +${ws.amount ?? ''} ${ws.currency ?? 'MAD'} → ${targetName}` : ''}.`,
                `تم تحديد التحويل كمُستلم (${c.userName || c.propertyName})${ws?.synced && targetName ? ` · +${ws.amount ?? ''} ${ws.currency ?? 'MAD'} ← ${targetName}` : ''}.`
              )
          : tx(
              `Versement remis en attente (${c.userName || c.propertyName})${ws?.removed && targetName ? ` · retiré de ${targetName}` : ''}.`,
              `Marked as pending (${c.userName || c.propertyName})${ws?.removed && targetName ? ` · removed from ${targetName}` : ''}.`,
              `أُعيد التحويل إلى قيد الانتظار (${c.userName || c.propertyName})${ws?.removed && targetName ? ` · سُحب من ${targetName}` : ''}.`
            )
      );
    } catch {
      onNotify?.('err', tx('Erreur réseau lors de la mise à jour.', 'Network error while updating payout.', 'خطأ في الشبكة أثناء تحديث حالة التحويل.'));
    } finally {
      setUpdatingContractId(null);
    }
  };

  const openTransferModal = (opts: {
    property: Property;
    ownerLabel: string;
    remainingMad: number;
    contractId?: string | null;
    guestName?: string;
  }) => {
    const cleanRem = Math.max(0, Math.round(opts.remainingMad * 100) / 100);
    setTransferModal({ ...opts, remainingMad: cleanRem });
    setTransferForm({
      amountMad: cleanRem > 0 ? String(cleanRem) : '',
      isExternal: activeWalletAccounts.length === 0,
      accountId: payoutAccount?.id || activeWalletAccounts[0]?.id || '',
      date: new Date().toISOString().slice(0, 10),
      notes: opts.guestName ? tx(`Contrat ${opts.guestName}`, `Contract ${opts.guestName}`, `عقد ${opts.guestName}`) : '',
    });
  };

  const handleSaveOwnerTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferModal || savingTransfer) return;
    const parsedAmount = Number(String(transferForm.amountMad).replace(',', '.'));
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      onNotify?.('err', tx('Entrez un montant supérieur à 0.', 'Enter an amount greater than 0.', 'أدخل مبلغًا أكبر من 0.'));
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
          const cTarget = allSignedContracts.find((c) => c.id === transferModal.contractId);
          if (cTarget) {
            const share = splitOwnerShare(getContractNetPayout(cTarget), transferModal.property, lang).ownerShareMad;
            if (totalAfter + 0.01 >= share) {
              onPatchContract?.({
                ...cTarget,
                ownerSettled: true,
                ownerSettledAt: new Date().toISOString(),
              });
            }
          }
        }
        onRefreshWallet?.();
        setTransferModal(null);
      }
    } finally {
      setSavingTransfer(false);
    }
  };

  const handleDeleteOwnerTransfer = async (
    tr: { id: string; amountMad: number; accountName?: string; isExternal: boolean; date: string; contractId?: string | null },
    ownerLabel: string
  ) => {
    const ok = await confirm({
      tone: 'danger',
      badge: tx('Suppression virement', 'Delete transfer', 'حذف التحويل'),
      title: tx(
        `Supprimer ce virement de ${formatMoney(tr.amountMad, cur, lang)} ?`,
        `Delete this ${formatMoney(tr.amountMad, cur, lang)} transfer?`,
        `حذف هذا التحويل بمبلغ ${formatMoney(tr.amountMad, cur, lang)}؟`
      ),
      description: tr.isExternal
        ? tx(
            `Le solde restant à reverser à ${ownerLabel} sera augmenté de ${formatMoney(tr.amountMad, cur, lang)}. Aucun compte bancaire n'est affecté.`,
            `The remaining balance owed to ${ownerLabel} will increase by ${formatMoney(tr.amountMad, cur, lang)}. No bank account is affected.`,
            `سيزيد الرصيد المتبقي المستحق لـ ${ownerLabel} بمبلغ ${formatMoney(tr.amountMad, cur, lang)}. لن يتأثر أي حساب بنكي.`
          )
        : tx(
            `Le solde à reverser à ${ownerLabel} sera réajusté et la transaction débitée sur ${tr.accountName || 'votre compte'} sera retirée.`,
            `The balance owed to ${ownerLabel} will be restored and the debit on ${tr.accountName || 'your account'} will be removed.`,
            `ستتم استعادة الرصيد المستحق لـ ${ownerLabel} وإلغاء الخصم من ${tr.accountName || 'حسابك'}.`
          ),
      confirmLabel: tx('Supprimer', 'Delete', 'حذف'),
      cancelLabel: tx('Annuler', 'Cancel', 'إلغاء'),
    });
    if (!ok) return;
    const done = await deleteOwnerTransfer(tr.id);
    if (done) {
      if (tr.contractId) {
        const cTarget = allSignedContracts.find((c) => c.id === tr.contractId);
        if (cTarget) {
          onPatchContract?.({ ...cTarget, ownerSettled: false, ownerSettledAt: null });
        }
      }
      onRefreshWallet?.();
    }
  };

  const handleDeleteIncome = async (inc: ExtraIncome) => {
    const ok = await confirm({
      tone: 'danger',
      badge: tx('Suppression', 'Delete', 'حذف'),
      title: tx('Supprimer ce revenu ?', 'Delete this income entry?', 'حذف هذا المدخول؟'),
      description: tx(
        `Le versement de +${formatMoney(inc.amountMad, cur, lang)} (${inc.guestName}) sera retiré de vos revenus.`,
        `The +${formatMoney(inc.amountMad, cur, lang)} payout (${inc.guestName}) will be removed from your income.`,
        `سيتم حذف مبلغ +${formatMoney(inc.amountMad, cur, lang)} (${inc.guestName}) من مداخيلك.`
      ),
      confirmLabel: tx('Supprimer', 'Delete', 'حذف'),
      cancelLabel: tx('Annuler', 'Cancel', 'إلغاء'),
    });
    if (!ok) return;
    await deleteExtraIncome(inc.id);
  };

  const statusBadge = (s: PaymentStatus) =>
    s === 'paid'
      ? 'badge-success'
      : s === 'partial'
        ? 'badge-warning'
        : s === 'overdue'
          ? 'badge-danger'
          : 'badge-info';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Luxury Obsidian-Coral Financials Hero (matching Mon Argent) */}
      <section className="mw-hero mh-fin-hero">
        <div className="mw-hero-glow" aria-hidden="true" />
        <div className="mw-hero-grid-tex" aria-hidden="true" />

        {/* Single balanced top row */}
        <div className="mw-hero-top">
          <div className="mw-hero-eyebrow">
            <span className="mw-hero-live-dot" aria-hidden="true" />
            <span>{tx('REVENUS & DÉPENSES', 'INCOME & EXPENSES', 'المداخيل والمصاريف')}</span>
          </div>
          <div className="mw-hero-controls">
            <select
              className="mw-hero-select"
              value={periodFilter}
              onChange={(e) => setPeriodFilter(e.target.value)}
              aria-label={tx('Période', 'Period', 'الفترة')}
            >
              <option value="all">{tx('Tous les mois', 'All months', 'جميع الأشهر')}</option>
              {periodOptions.map((m) => (
                <option key={m} value={m}>
                  {formatMonthLabel(m, lang)}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Centerpiece Real Net Profit Stage */}
        <div className="mw-hero-stage">
          <div className="mh-fin-stage-lbl">
            <span>{tx('Bénéfice net réel', 'Real net profit', 'صافي الربح الفعلي')}</span>
            {totals.netIncomeMad > 0 && (
              <span className={`mw-rate-pill ${totals.realProfitMad >= 0 ? 'pos' : 'neg'}`}>
                <TrendingUp size={10} />
                {tx('Marge', 'Margin', 'الهامش')} <span className="num">{totals.marginPct}%</span>
              </span>
            )}
          </div>

          {(() => {
            const full = formatMoney(totals.realProfitMad, cur, lang);
            const m = /^(.+?)\s+(د\.م\.|[A-Z€$£]+)$/.exec(full.trim());
            const toneStyle = totals.realProfitMad < 0 ? { color: '#fda4af' } : undefined;
            if (!m) return <h1 className="mw-hero-balance num" style={toneStyle}>{full}</h1>;
            return (
              <h1 className="mw-hero-balance num" style={toneStyle}>
                <span>{m[1]}</span>
                <small className="mw-hero-cur">{m[2]}</small>
              </h1>
            );
          })()}

          <div className="mw-hero-sub">
            <span className="mh-fin-pill ok">
              <CheckCircle2 size={11} />
              <span className="num">{formatMoney(totals.receivedMad, cur, lang)}</span> {tx('reçu', 'paid', 'مُستلم')}
            </span>
            {totals.pendingMad > 0 && (
              <span className="mw-hero-pending">
                <Clock size={11} />
                <span className="num">{formatMoney(totals.pendingMad, cur, lang)}</span> {tx('en attente', 'pending', 'قيد الانتظار')}
              </span>
            )}
            {totals.extraIncomeMad > 0 && (
              <span className="mh-fin-pill neutral">
                <Wallet size={11} />
                {ar ? (
                  <>منها <span className="num">+{formatMoney(totals.extraIncomeMad, cur, lang)}</span> استرداد</>
                ) : fr ? (
                  `dont +${formatMoney(totals.extraIncomeMad, cur, lang)} remb.`
                ) : (
                  `incl. +${formatMoney(totals.extraIncomeMad, cur, lang)} ref.`
                )}
              </span>
            )}
            {(totals.ownerOwedNowMad > 0 || totals.ownerPendingMad > 0) && (
              <span className="mh-fin-pill owner">
                <Send size={11} />
                {totals.ownerOwedNowMad > 0 ? (
                  ar ? (
                    <>المستحق لـ {totals.ownerLabelsText}: <span className="num">{formatMoney(totals.ownerOwedNowMad, cur, lang)}</span></>
                  ) : fr ? (
                    `À reverser ${totals.ownerLabelsText} : ${formatMoney(totals.ownerOwedNowMad, cur, lang)}`
                  ) : (
                    `Owed to ${totals.ownerLabelsText}: ${formatMoney(totals.ownerOwedNowMad, cur, lang)}`
                  )
                ) : ar ? (
                  <>قيد الانتظار ({totals.ownerLabelsText}): <span className="num">{formatMoney(totals.ownerPendingMad, cur, lang)}</span></>
                ) : fr ? (
                  `En attente ${totals.ownerLabelsText} : ${formatMoney(totals.ownerPendingMad, cur, lang)}`
                ) : (
                  `Pending ${totals.ownerLabelsText}: ${formatMoney(totals.ownerPendingMad, cur, lang)}`
                )}
              </span>
            )}
          </div>

          {/* Slim Received / Pending / Expenses Ratio Bar */}
          {(() => {
            const totalFlow = totals.receivedMad + totals.pendingMad + totals.expensesMad;
            const recPct = totalFlow > 0 ? Math.round((totals.receivedMad / totalFlow) * 100) : 0;
            const pendPct = totalFlow > 0 ? Math.round((totals.pendingMad / totalFlow) * 100) : 0;
            const expPct = totalFlow > 0 ? Math.max(0, 100 - recPct - pendPct) : 0;
            return (
              <div className="mw-hero-flowbar" aria-hidden="true">
                {totalFlow > 0 ? (
                  <>
                    {recPct > 0 && <span className="mw-flow-inc" style={{ width: `${recPct}%` }} />}
                    {pendPct > 0 && <span className="mh-flow-pend" style={{ width: `${pendPct}%` }} />}
                    {expPct > 0 && <span className="mw-flow-exp" style={{ width: `${expPct}%` }} />}
                  </>
                ) : (
                  <span className="mw-flow-idle" />
                )}
              </div>
            );
          })()}
        </div>

        {/* Unified 4-Col (Desktop) / Symmetrical 2×2 (Mobile) Glass Telemetry Strip */}
        <div className="mh-fin-kpis">
          <div className="mh-fin-kpi">
            <span className="mw-hero-kpi-lbl">{tx('Brut clients', 'Gross paid', 'إجمالي الضيوف')}</span>
            <strong className="num">{formatMoney(totals.grossMad, cur, lang)}</strong>
            <small>
              <span className="num">{totals.staysCount}</span>{' '}
              {ar ? (totals.staysCount === 1 ? 'إقامة' : 'إقامات') : fr ? (totals.staysCount > 1 ? 'séjours' : 'séjour') : totals.staysCount > 1 ? 'stays' : 'stay'} · <span className="num">{totals.totalNights}</span>{ar ? ' ل' : 'n'}
            </small>
          </div>
          <div className="mh-fin-kpi">
            <span className="mw-hero-kpi-lbl">{tx('Frais Airbnb', 'Airbnb fees', 'رسوم Airbnb')}</span>
            <strong className="num" style={{ color: totals.feeMad > 0 ? '#fda4af' : 'rgba(248,250,252,0.78)' }}>
              {totals.feeMad > 0 ? `-${formatMoney(totals.feeMad, cur, lang)}` : formatMoney(0, cur, lang)}
            </strong>
            <small>
              <span className="num">{totals.airbnbCount}</span> {tx('résa(s)', 'booking(s)', 'حجز/حجوزات')}
            </small>
          </div>
          <div className="mh-fin-kpi">
            <span className="mw-hero-kpi-lbl">{tx('Revenu net', 'Net payout', 'صافي الدخل')}</span>
            <strong className="num" style={{ color: totals.netIncomeMad > 0 ? '#6ee7b7' : 'rgba(248,250,252,0.78)' }}>
              {formatMoney(totals.netIncomeMad, cur, lang)}
            </strong>
            <small>
              {totals.netIncomeMad > 0
                ? ar
                  ? <><span className="num">{totals.paidCount}</span> مُستلم · <span className="num">{totals.pendingCount}</span> منتظر</>
                  : `${totals.paidCount} ${fr ? 'reçu(s)' : 'paid'} · ${totals.pendingCount} ${fr ? 'att.' : 'pend.'}`
                : tx('Après frais', 'After fees', 'بعد الرسوم')}
            </small>
          </div>
          <div className="mh-fin-kpi">
            <span className="mw-hero-kpi-lbl">{tx('Dépenses', 'Expenses', 'المصاريف')}</span>
            <strong className="num" style={{ color: totals.expensesMad > 0 ? '#fcd34d' : 'rgba(248,250,252,0.78)' }}>
              {totals.expensesMad > 0 ? `-${formatMoney(totals.expensesMad, cur, lang)}` : formatMoney(0, cur, lang)}
            </strong>
            <small>
              <span className="num">{filteredExpenses.length}</span> {tx('dépense(s)', 'entry(s)', 'مصروف/مصاريف')}
            </small>
          </div>
        </div>

        {/* Symmetrical 3-Tile Action Dock (matches Mon Argent!) */}
        <div className="mh-fin-actions">
          <button
            id="btn-add-expense"
            type="button"
            className="mw-act-btn expense"
            onClick={() => openAddExpense()}
          >
            <span className="mw-act-ico"><Plus size={16} /></span>
            <span>{tx('Dépense', 'Expense', 'مصروف')}</span>
          </button>
          <button
            id="btn-add-income"
            type="button"
            className="mw-act-btn income"
            onClick={() => openAddIncome()}
          >
            <span className="mw-act-ico"><RotateCcw size={15} /></span>
            <span>{tx('Revenu / Remb.', 'Refund / Inc.', 'مدخول / استرداد')}</span>
          </button>
          {onOpenReservations && (
            <button
              type="button"
              className="mw-act-btn ghost"
              onClick={onOpenReservations}
            >
              <span className="mw-act-ico"><CalendarCheck2 size={15} /></span>
              <span>{tx('Réservations', 'Bookings', 'الحجوزات')}</span>
            </button>
          )}
        </div>
      </section>

      {/* Dedicated Pass-Through Settlement Card (e.g. Mon frère — Appartement cosy et calme) */}
      {ownerSummaries.length > 0 &&
        ownerSummaries.map((s) => {
          const histOpen = Boolean(ownerHistoryOpen[s.property.id]);
          return (
            <section key={s.property.id} className="mh-owner-card">
              <div className="mh-owner-card-head">
                <div className="mh-owner-card-title-wrap">
                  <span className="mh-owner-card-ico" aria-hidden="true">
                    <Send size={16} />
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div className="mh-owner-card-eyebrow">
                      {tx(
                        'CONTRATS SIGNÉS · SOLDE CUMULÉ HORS BÉNÉFICE',
                        'SIGNED CONTRACTS · CUMULATIVE PASS-THROUGH',
                        'عقود موقّعة · رصيد تراكمي مستحق للمالك (خارج الأرباح)'
                      )}
                    </div>
                    <h2 className="mh-owner-card-title">
                      {tx(`Pour ${s.ownerLabel}`, `For ${s.ownerLabel}`, `لـ ${s.ownerLabel}`)} — <span>{s.property.name}</span>
                    </h2>
                  </div>
                </div>
                {s.transfers.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() =>
                      setOwnerHistoryOpen((prev) => ({ ...prev, [s.property.id]: !prev[s.property.id] }))
                    }
                  >
                    <span>
                      {tx(`Historique (${s.transfers.length})`, `History (${s.transfers.length})`, `السجل (${s.transfers.length})`)}
                    </span>
                    <ChevronDown
                      size={13}
                      style={{
                        transform: histOpen ? 'rotate(180deg)' : 'none',
                        transition: 'transform 0.18s ease',
                      }}
                    />
                  </button>
                )}
              </div>

              <div className="mh-owner-stats">
                <div className={`mh-owner-stat ${s.owedNowMad > 0 ? 'due' : ''}`}>
                  <span>{tx('Reçu · À reverser', 'Received · Owed now', 'مُستلم · مستحق التحويل')}</span>
                  <strong className="num">{formatMoney(s.owedNowMad, cur, lang)}</strong>
                  <small>
                    {s.owedNowMad > 0
                      ? ar
                        ? <>من أصل <span className="num">{formatMoney(s.totalReceivedOwnerMad, cur, lang)}</span> مُستلمة (يمكن الدفع جزئيًا)</>
                        : fr
                          ? `Sur ${formatMoney(s.totalReceivedOwnerMad, cur, lang)} reçus (partiel possible)`
                          : `Of ${formatMoney(s.totalReceivedOwnerMad, cur, lang)} received (partial OK)`
                      : tx('Rien à virer pour le moment', 'Nothing owed right now', 'لا يوجد مبلغ مستحق حاليًا')}
                  </small>
                </div>
                <div className="mh-owner-stat pending">
                  <span>{tx('En attente Airbnb', 'Pending Airbnb', 'قيد انتظار Airbnb')}</span>
                  <strong className="num">{formatMoney(s.pendingAirbnbMad, cur, lang)}</strong>
                  <small>
                    <span className="num">{s.pendingAirbnbCount}</span>{' '}
                    {tx('contrat(s) signé(s) non reçu(s)', 'signed contract(s) pending', 'عقد/عقود موقّعة قيد الانتظار')}
                  </small>
                </div>
                <div className="mh-owner-stat settled">
                  <span>{tx('Déjà reversé', 'Already transferred', 'تم تحويله مسبقًا')}</span>
                  <strong className="num">{formatMoney(s.settledMad, cur, lang)}</strong>
                  <small>
                    <span className="num">{s.settledCount}</span> {tx('virement(s) enregistré(s)', 'recorded transfer(s)', 'تحويل(ات) مسجّلة')}
                  </small>
                </div>
              </div>

              {histOpen && s.transfers.length > 0 && (
                <div className="mh-owner-hist">
                  {s.transfers.map((tr) => {
                    const deleting = isBusy(`owner.transfer.delete:${tr.id}`);
                    return (
                      <div key={tr.id} className="mh-owner-hist-row">
                        <div className="mh-owner-hist-left">
                          <span className="mh-owner-hist-date num">{formatDate(tr.date, lang)}</span>
                          <span className={`mh-owner-src-pill ${tr.isExternal ? 'ext' : 'bank'}`}>
                            {tr.isExternal ? (
                              <>
                                <Wallet size={10} />
                                <span>{tx('Hors mes comptes', 'Outside accounts', 'خارج حساباتي')}</span>
                              </>
                            ) : (
                              <>
                                <Landmark size={10} />
                                <span>{tr.accountName || tx('Compte', 'Account', 'الحساب')}</span>
                              </>
                            )}
                          </span>
                          {tr.notes && <span className="mh-owner-hist-note">{tr.notes}</span>}
                        </div>
                        <div className="mh-owner-hist-right">
                          <strong className="num">-{formatMoney(tr.amountMad, cur, lang)}</strong>
                          <button
                            type="button"
                            className="icon-btn"
                            disabled={deleting}
                            onClick={() => void handleDeleteOwnerTransfer(tr, s.ownerLabel)}
                            title={tx('Supprimer ce virement', 'Delete transfer', 'حذف هذا التحويل')}
                            aria-label={tx('Supprimer ce virement', 'Delete transfer', 'حذف هذا التحويل')}
                          >
                            {deleting ? <Loader2 size={13} className="spin" /> : <Trash2 size={13} />}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="mh-owner-card-foot">
                <div className="mh-owner-card-note">
                  {s.commissionPct > 0
                    ? ar
                      ? <>العقود الموقّعة فقط · العمولة: <span className="num">{s.commissionPct}%</span> (<span className="num">{formatMoney(s.hostCommissionMad, cur, lang)}</span> لك). يمكنك التحويل بالكامل أو جزئيًا، من حسابك أو خارجيًا.</>
                      : fr
                        ? `Contrats signés uniquement · Commission : ${s.commissionPct}% (${formatMoney(s.hostCommissionMad, cur, lang)} pour vous). Vous pouvez envoyer tout ou une partie, depuis un compte ou en externe.`
                        : `Signed contracts only · Commission: ${s.commissionPct}% (${formatMoney(s.hostCommissionMad, cur, lang)} yours). Send full or partial, from an account or externally.`
                    : ar
                      ? <>100% من العقود الموقّعة تعود إلى {s.ownerLabel} (0% عمولة). أرسل المبلغ كاملًا أو جزئيًا، من حسابك أو خارجيًا.</>
                      : fr
                        ? `100 % des contrats signés reviennent à ${s.ownerLabel} (0 % com.). Envoyez tout ou partie, depuis votre compte ou hors compte.`
                        : `100% of signed contracts go to ${s.ownerLabel} (0% fee). Send full or partial, from your account or externally.`}
                  {s.propExpensesMad > 0 && (
                    <span className="mh-owner-exp-warn">
                      {' '}
                      {ar
                        ? <>· ملاحظة: تم تسجيل مصاريف بقيمة <span className="num">{formatMoney(s.propExpensesMad, cur, lang)}</span> لهذا العقار.</>
                        : fr
                          ? `· Note : ${formatMoney(s.propExpensesMad, cur, lang)} de dépenses sont enregistrées sur ce logement.`
                          : `· Note: ${formatMoney(s.propExpensesMad, cur, lang)} in expenses are logged for this apartment.`}
                    </span>
                  )}
                </div>
                <div className="mh-owner-card-actions">
                  <button
                    type="button"
                    className="mh-owner-settle-btn"
                    onClick={() =>
                      openTransferModal({
                        property: s.property,
                        ownerLabel: s.ownerLabel,
                        remainingMad: s.owedNowMad,
                      })
                    }
                  >
                    <Send size={14} />
                    <span>
                      {s.owedNowMad > 0
                        ? ar
                          ? <>تسجيل تحويل (<span className="num">{formatMoney(s.owedNowMad, cur, lang)}</span>)</>
                          : fr
                            ? `Enregistrer un virement (${formatMoney(s.owedNowMad, cur, lang)})`
                            : `Record transfer (${formatMoney(s.owedNowMad, cur, lang)})`
                        : tx('Ajouter un virement', 'Add transfer', 'إضافة تحويل')}
                    </span>
                  </button>
                  {subTab !== 'income' && (s.owedNowCount > 0 || s.pendingAirbnbCount > 0) && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setSubTab('income')}
                    >
                      <span>{tx('Voir le détail', 'See items', 'عرض التفاصيل')}</span>
                    </button>
                  )}
                </div>
              </div>
            </section>
          );
        })}

      {/* Single-Row Scrollable Tabs + Compact Filter Bar */}
      <div className="mh-fin-toolbar">
        <div
          className="mh-fin-tabs"
          role="tablist"
          aria-label={tx('Sections finances', 'Financial sections', 'أقسام المالية')}
        >
          <button
            id="tab-fin-by-property"
            type="button"
            role="tab"
            aria-selected={subTab === 'by_property'}
            className={`mh-fin-tab ${subTab === 'by_property' ? 'active' : ''}`}
            onClick={() => setSubTab('by_property')}
          >
            <Building2 size={14} />
            <span>{tx('Biens', 'Stays', 'العقارات')}</span>
            <span className="mh-tab-count num">{propertyBreakdown.length}</span>
          </button>
          <button
            id="tab-fin-income"
            type="button"
            role="tab"
            aria-selected={subTab === 'income'}
            className={`mh-fin-tab ${subTab === 'income' ? 'active' : ''}`}
            onClick={() => setSubTab('income')}
          >
            <Wallet size={14} />
            <span>{tx('Revenus', 'Income', 'المداخيل')}</span>
            <span className="mh-tab-count num">{signedContracts.length + filteredExtraIncomes.length}</span>
          </button>
          <button
            id="tab-fin-expenses"
            type="button"
            role="tab"
            aria-selected={subTab === 'expenses'}
            className={`mh-fin-tab ${subTab === 'expenses' ? 'active' : ''}`}
            onClick={() => setSubTab('expenses')}
          >
            <Receipt size={14} />
            <span>{tx('Dépenses', 'Expenses', 'المصاريف')}</span>
            <span className="mh-tab-count num">{filteredExpenses.length}</span>
          </button>
          <button
            id="tab-fin-rents"
            type="button"
            role="tab"
            aria-selected={subTab === 'rents'}
            className={`mh-fin-tab ${subTab === 'rents' ? 'active' : ''}`}
            onClick={() => setSubTab('rents')}
          >
            <CreditCard size={14} />
            <span>{tx('Loyers', 'Rents', 'الإيجارات')}</span>
          </button>
        </div>

        <div className="mh-fin-filters">
          <select
            className="control-select mh-fin-prop-select"
            value={propertyFilter}
            onChange={(e) => setPropertyFilter(e.target.value)}
            aria-label={tx('Logement', 'Property', 'العقار')}
          >
            <option value="all">{tx('Tous les logements', 'All properties', 'جميع العقارات')}</option>
            {scopedProperties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          {subTab === 'income' && payoutAccount && (
            <span
              className="mh-fin-account-chip"
              title={tx(
                'Les versements marqués « Reçu » sont ajoutés automatiquement à ce compte.',
                'Payouts marked as Paid are automatically deposited into this account.',
                'المدفوعات المعلّمة كـ «مُستلم» تُضاف تلقائيًا إلى هذا الحساب.'
              )}
            >
              <Landmark size={12} />
              <span>{ar ? '←' : '→'} {payoutAccount.name}</span>
            </span>
          )}

          {(subTab === 'income' || subTab === 'expenses') && (
            <div className="mh-search-box mh-res-search mh-fin-search">
              <Search size={14} />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={
                  subTab === 'income'
                    ? tx(
                        'Rechercher client, réf., bien...',
                        'Search guest, ref, property...',
                        'ابحث بالضيف أو المرجع أو العقار...'
                      )
                    : tx(
                        'Rechercher dépense, prestataire...',
                        'Search expense, vendor...',
                        'ابحث بالمصروف أو المورّد...'
                      )
                }
                aria-label={tx('Rechercher', 'Search', 'بحث')}
              />
              {search && (
                <button
                  type="button"
                  className="mh-res-search-clear"
                  onClick={() => setSearch('')}
                  aria-label={tx('Effacer la recherche', 'Clear search', 'مسح البحث')}
                >
                  <X size={13} />
                </button>
              )}
            </div>
          )}

          {subTab === 'income' && (
            <div className="segmented">
              <button
                type="button"
                className={payoutFilter === 'all' ? 'active' : ''}
                onClick={() => setPayoutFilter('all')}
              >
                {tx('Tout', 'All', 'الكل')}
              </button>
              <button
                type="button"
                className={payoutFilter === 'pending' ? 'active' : ''}
                onClick={() => setPayoutFilter('pending')}
              >
                {tx('En attente', 'Pending', 'قيد الانتظار')} (<span className="num">{totals.pendingCount}</span>)
              </button>
              <button
                type="button"
                className={payoutFilter === 'paid' ? 'active' : ''}
                onClick={() => setPayoutFilter('paid')}
              >
                {tx('Reçu', 'Paid', 'مُستلم')} (<span className="num">{totals.paidCount}</span>)
              </button>
            </div>
          )}

          {subTab === 'rents' && (
            <div className="segmented">
              {(['all', 'paid', 'partial', 'pending', 'overdue'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  className={statusFilter === st ? 'active' : ''}
                  onClick={() => setStatusFilter(st)}
                >
                  {st === 'all' ? t.common.all : t.paymentStatus[st]}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Sub-tab 1: Per-Apartment Breakdown */}
      {subTab === 'by_property' && (
        <div className="card">
          <div className="mh-fin-head">
            <div className="mh-fin-head-title">
              <Building2 size={16} color="#FF385C" style={{ flexShrink: 0 }} />
              <strong>
                {tx('Rentabilité par logement', 'Profitability by Apartment', 'الربحية حسب العقار')}
              </strong>
            </div>
            <span className="mh-fin-head-sub">
              {periodFilter === 'all'
                ? tx('Cumul de tous les mois', 'All-time cumulative totals', 'المجموع التراكمي لجميع الأشهر')
                : formatMonthLabel(periodFilter, lang)}
            </span>
          </div>

          <div className="table-wrap mh-fin-table-desktop">
            <table className="data-table mh-res-table">
              <thead>
                <tr>
                  <th>{tx('Logement', 'Property', 'العقار')}</th>
                  <th className="text-right">{tx('Séjours', 'Stays', 'الإقامات')}</th>
                  <th className="text-right">{tx('Nuits', 'Nights', 'الليالي')}</th>
                  <th className="text-right">{tx('Brut clients', 'Gross', 'الإجمالي')}</th>
                  <th className="text-right">{tx('Frais Airbnb', 'Airbnb fees', 'رسوم Airbnb')}</th>
                  <th className="text-right">{tx('Revenu Net', 'Net income', 'صافي المدخول')}</th>
                  <th className="text-right">{tx('Dépenses', 'Expenses', 'المصاريف')}</th>
                  <th className="text-right">{tx('Bénéfice Net', 'Real Profit', 'الربح الصافي')}</th>
                  <th className="text-right">{tx('Action', 'Action', 'إجراء')}</th>
                </tr>
              </thead>
              <tbody>
                {propertyBreakdown.length === 0 ? (
                  <tr>
                    <td colSpan={9} style={{ textAlign: 'center', padding: 36, color: 'var(--text-muted)' }}>
                      {tx('Aucun logement enregistré.', 'No properties yet.', 'لا توجد عقارات مسجّلة بعد.')}
                    </td>
                  </tr>
                ) : (
                  propertyBreakdown.map((row) => {
                    const margin = row.netMad > 0 ? Math.round((row.profitMad / row.netMad) * 100) : 0;
                    const barWidth = Math.min(100, Math.round((Math.abs(row.profitMad) / maxAbsBar) * 100));
                    return (
                      <tr key={row.propertyId || row.name}>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <div className="mh-fin-prop-cell" title={row.name}>{row.name}</div>
                            {row.isManagedForOther && (
                              <span className="mh-owner-tag">
                                {tx(`Pour ${row.ownerLabel}`, `For ${row.ownerLabel}`, `لـ ${row.ownerLabel}`)}
                              </span>
                            )}
                          </div>
                          {row.subtitle && (
                            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                              {row.subtitle}
                            </div>
                          )}
                        </td>
                        <td className="text-right num" style={{ fontWeight: 600 }}>
                          {row.stays}
                        </td>
                        <td className="text-right num" style={{ color: 'var(--text-secondary)' }}>
                          {row.nights}
                        </td>
                        <td className="text-right num" style={{ whiteSpace: 'nowrap' }}>
                          {formatMoney(row.grossMad, cur, lang)}
                        </td>
                        <td
                          className="text-right num"
                          style={{
                            whiteSpace: 'nowrap',
                            color: row.feeMad > 0 ? '#dc2626' : 'var(--text-muted)',
                            fontWeight: row.feeMad > 0 ? 600 : 400,
                          }}
                        >
                          {row.feeMad > 0 ? `-${formatMoney(row.feeMad, cur, lang)}` : '—'}
                        </td>
                        <td className="text-right" style={{ whiteSpace: 'nowrap', fontWeight: 700, color: 'var(--success)' }}>
                          <div className="num">{formatMoney(row.netMad, cur, lang)}</div>
                          {row.extraIncomeMad > 0 && (
                            <div style={{ fontSize: 10.5, color: '#047857', fontWeight: 600 }}>
                              <span className="num">+{formatMoney(row.extraIncomeMad, cur, lang)}</span>{' '}
                              {tx('remb.', 'refund', 'استرداد')}
                            </div>
                          )}
                          {row.pendingMad > 0 && (
                            <div style={{ fontSize: 10.5, color: '#b45309', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                              <Clock size={10} />
                              <span className="num">{formatMoney(row.pendingMad, cur, lang)}</span>{' '}
                              {tx('en attente', 'pending', 'قيد الانتظار')}
                            </div>
                          )}
                        </td>
                        <td
                          className="text-right"
                          style={{
                            whiteSpace: 'nowrap',
                            color: row.expensesMad > 0 ? 'var(--warning)' : 'var(--text-muted)',
                            fontWeight: row.expensesMad > 0 ? 600 : 400,
                          }}
                        >
                          <div className="num">
                            {row.expensesMad > 0 ? `-${formatMoney(row.expensesMad, cur, lang)}` : '—'}
                          </div>
                          {row.expenseCount > 0 && (
                            <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                              <span className="num">{row.expenseCount}</span>{' '}
                              {tx('ligne(s)', 'item(s)', 'بند')}
                            </div>
                          )}
                        </td>
                        <td className="text-right" style={{ whiteSpace: 'nowrap', minWidth: 130 }}>
                          {row.isManagedForOther ? (
                            <div>
                              <div style={{ fontWeight: 800, color: '#7c3aed' }}>
                                {tx('À reverser :', 'Owed:', 'المستحق للتحويل:')}{' '}
                                <span className="num">{formatMoney(row.ownerOwedMad, cur, lang)}</span>
                              </div>
                              <div style={{ fontSize: 10.5, color: 'var(--text-muted)', marginTop: 2 }}>
                                {tx(
                                  `Contrats hors bénéfice (${row.ownerLabel})`,
                                  `Contracts excluded (${row.ownerLabel})`,
                                  `العقود مستبعدة من الربح (${row.ownerLabel})`
                                )}
                              </div>
                              {row.extraIncomeMad > 0 && (
                                <div style={{ fontSize: 10.5, color: '#047857', fontWeight: 700, marginTop: 2 }}>
                                  <span className="num">+{formatMoney(row.extraIncomeMad, cur, lang)}</span>{' '}
                                  {tx('remb. (pour vous)', 'ref. (yours)', 'استرداد (لك)')}
                                </div>
                              )}
                            </div>
                          ) : (
                            <>
                              <div
                                className="num"
                                style={{
                                  fontWeight: 800,
                                  color: row.profitMad >= 0 ? '#059669' : '#dc2626',
                                }}
                              >
                                {formatMoney(row.profitMad, cur, lang)}
                              </div>
                              {(row.netMad > 0 || row.expensesMad > 0) && (
                                <div className="mh-profit-track">
                                  <div
                                    className={`mh-profit-fill ${row.profitMad >= 0 ? 'pos' : 'neg'}`}
                                    style={{ width: `${Math.max(4, barWidth)}%` }}
                                  />
                                </div>
                              )}
                              {row.netMad > 0 && (
                                <div style={{ fontSize: 10.5, color: 'var(--text-muted)', marginTop: 2 }}>
                                  {tx('Marge', 'Margin', 'الهامش')} <span className="num">{margin}%</span>
                                </div>
                              )}
                            </>
                          )}
                        </td>
                        <td className="text-right" style={{ whiteSpace: 'nowrap' }}>
                          {row.propertyId && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => openAddExpense(row.propertyId)}
                            >
                              <Plus size={12} />
                              <span>{tx('Dépense', 'Expense', 'مصروف')}</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="mh-fin-mobile-list">
            {propertyBreakdown.length === 0 ? (
              <div className="mh-fin-empty-mobile">
                {tx('Aucun logement enregistré.', 'No properties yet.', 'لا توجد عقارات مسجّلة بعد.')}
              </div>
            ) : (
              propertyBreakdown.map((row) => {
                const margin = row.netMad > 0 ? Math.round((row.profitMad / row.netMad) * 100) : 0;
                const barWidth = Math.min(100, Math.round((Math.abs(row.profitMad) / maxAbsBar) * 100));
                return (
                  <div key={row.propertyId || row.name} className={`mh-fin-mcard${row.isManagedForOther ? ' owner' : ''}`}>
                    <div className="mh-fin-mcard-top">
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <div className="mh-fin-mcard-name" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {row.name}
                          </div>
                          {row.isManagedForOther && (
                            <span className="mh-owner-tag">
                              {tx(`Pour ${row.ownerLabel}`, `For ${row.ownerLabel}`, `لـ ${row.ownerLabel}`)}
                            </span>
                          )}
                        </div>
                        <div className="mh-fin-mcard-meta" style={{ marginTop: 2 }}>
                          <span>
                            <span className="num">{row.stays}</span> {tx('séj.', 'stays', 'إقامة')} ·{' '}
                            <span className="num">{row.nights}</span> {tx('nuits', 'nights', 'ليلة')}
                          </span>
                          {row.subtitle && (
                            <>
                              <span>·</span>
                              <span>{row.subtitle}</span>
                            </>
                          )}
                        </div>
                      </div>
                      <div
                        className="mh-fin-mcard-amount num"
                        style={{ color: row.isManagedForOther ? '#7c3aed' : row.profitMad >= 0 ? '#059669' : '#dc2626' }}
                      >
                        {row.isManagedForOther ? formatMoney(row.ownerOwedMad, cur, lang) : formatMoney(row.profitMad, cur, lang)}
                      </div>
                    </div>

                    {!row.isManagedForOther && (row.netMad > 0 || row.expensesMad > 0) && (
                      <div className="mh-profit-track">
                        <div
                          className={`mh-profit-fill ${row.profitMad >= 0 ? 'pos' : 'neg'}`}
                          style={{ width: `${Math.max(4, barWidth)}%` }}
                        />
                      </div>
                    )}

                    <div className="mh-fin-mcard-metrics">
                      <div className="mh-fin-mcard-metric">
                        <span>{tx('Revenu Net', 'Net', 'الصافي')}</span>
                        <strong className="num" style={{ color: 'var(--success)' }}>
                          {formatMoney(row.netMad, cur, lang)}
                        </strong>
                      </div>
                      <div className="mh-fin-mcard-metric">
                        <span>{tx('Frais', 'Fees', 'الرسوم')}</span>
                        <strong className="num" style={{ color: row.feeMad > 0 ? '#dc2626' : 'var(--text-muted)' }}>
                          {row.feeMad > 0 ? `-${formatMoney(row.feeMad, cur, lang)}` : '—'}
                        </strong>
                      </div>
                      <div className="mh-fin-mcard-metric">
                        <span>{tx('Dépenses', 'Expenses', 'المصاريف')}</span>
                        <strong className="num" style={{ color: row.expensesMad > 0 ? 'var(--warning)' : 'var(--text-muted)' }}>
                          {row.expensesMad > 0 ? `-${formatMoney(row.expensesMad, cur, lang)}` : '—'}
                        </strong>
                      </div>
                    </div>

                    <div className="mh-fin-mcard-foot">
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', fontSize: 11.5 }}>
                        {row.pendingMad > 0 && (
                          <span style={{ color: '#b45309', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                            <Clock size={11} />
                            <span className="num">{formatMoney(row.pendingMad, cur, lang)}</span>{' '}
                            {tx('en attente', 'pending', 'قيد الانتظار')}
                          </span>
                        )}
                        {row.extraIncomeMad > 0 && row.pendingMad === 0 && (
                          <span style={{ color: '#047857', fontWeight: 600 }}>
                            <span className="num">+{formatMoney(row.extraIncomeMad, cur, lang)}</span>{' '}
                            {tx('remb.', 'refund', 'استرداد')}
                          </span>
                        )}
                        {row.isManagedForOther ? (
                          <span style={{ color: '#6d28d9', fontWeight: 600 }}>
                            {tx(
                              `Hors bénéfice perso · À reverser (${row.ownerLabel})`,
                              `Excluded from profit · Owed (${row.ownerLabel})`,
                              `مستبعد من الربح · مستحق لـ ${row.ownerLabel}`
                            )}
                          </span>
                        ) : row.netMad > 0 ? (
                          <span style={{ color: 'var(--text-muted)' }}>
                            {tx('Marge', 'Margin', 'الهامش')} <span className="num">{margin}%</span>
                          </span>
                        ) : null}
                      </div>
                      {row.propertyId && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => openAddExpense(row.propertyId)}
                        >
                          <Plus size={12} />
                          <span>{tx('Dépense', 'Expense', 'مصروف')}</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Sub-tab 2: Itemized Income (Signed Contracts + Airbnb Refunds / Extra Income) */}
      {subTab === 'income' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card">
            <div className="mh-fin-head">
              <div className="mh-fin-head-title">
                <RotateCcw size={16} color="#059669" style={{ flexShrink: 0 }} />
                <strong>
                  {tx('Remboursements & autres', 'Refunds & Other Income', 'الاستردادات والمداخيل الأخرى')} (
                  <span className="num">{visibleExtraIncomes.length}</span>)
                </strong>
              </div>
              <div className="mh-fin-head-actions">
                {shownExtraIncomes.length > 1 && (
                  <button
                    type="button"
                    className="mh-acc-toggle-all"
                    onClick={() => toggleAllAcc(shownExtraIncomes.map((i) => `inc:${i.id}`))}
                  >
                    {areAllAccOpen(shownExtraIncomes.map((i) => `inc:${i.id}`))
                      ? tx('Tout réduire', 'Collapse all', 'طيّ الكل')
                      : tx('Tout ouvrir', 'Expand all', 'توسيع الكل')}
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ borderColor: 'rgba(5, 150, 105, 0.4)', color: '#047857', whiteSpace: 'nowrap', flexShrink: 0 }}
                  onClick={() => openAddIncome()}
                >
                  <Plus size={13} />
                  <span>{tx('Ajouter', 'Add refund', 'إضافة استرداد')}</span>
                </button>
              </div>
            </div>

            {/* Desktop Table */}
            <div className="table-wrap mh-fin-table-desktop">
              <table className="data-table mh-fin-desktop-table">
                <thead>
                  <tr>
                    <th>{t.common.date}</th>
                    <th>{tx('Logement', 'Property', 'العقار')}</th>
                    <th>{tx('Client', 'Guest', 'الضيف')}</th>
                    <th>{tx('Type', 'Type', 'النوع')}</th>
                    <th>{tx('Réf. / Notes', 'Ref / Notes', 'المرجع / ملاحظات')}</th>
                    <th>{tx('Statut', 'Status', 'الحالة')}</th>
                    <th className="text-right">{tx('Versement', 'Payout', 'الدفعة')}</th>
                    <th className="text-right">{t.common.actions}</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleExtraIncomes.length === 0 ? (
                    <tr>
                      <td colSpan={8} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)', fontSize: 13 }}>
                        {payoutFilter !== 'all'
                          ? tx(
                              'Aucun remboursement ne correspond à ce filtre de statut.',
                              'No refunds match this status filter.',
                              'لا توجد استردادات تطابق تصفية الحالة هذه.'
                            )
                          : tx(
                              'Aucun remboursement Airbnb ou revenu additionnel enregistré. Cliquez sur « Ajouter » lorsqu’un client annule.',
                              'No Airbnb cancellation payouts or extra income logged yet. Click "Add refund" when a guest cancels.',
                              'لم يتم تسجيل أي استردادات إلغاء من Airbnb أو مداخيل إضافية بعد. انقر على «إضافة استرداد» عند إلغاء ضيف.'
                            )}
                      </td>
                    </tr>
                  ) : (
                    shownExtraIncomes.map((inc) => {
                      const prop = propById.get(inc.propertyId);
                      const deleting = isBusy(`income.delete:${inc.id}`);
                      const toggling = isBusy(`income.status:${inc.id}`);
                      const payout = getExtraIncomePayoutStatus(inc);
                      const isAirbnb = inc.source === 'airbnb_cancellation' || inc.source === 'airbnb_adjustment';
                      return (
                        <tr key={inc.id} className={deleting ? 'mh-item-deleting' : undefined}>
                          <td style={{ whiteSpace: 'nowrap', color: 'var(--text-muted)' }}>
                            {formatDate(inc.date, lang)}
                          </td>
                          <td>
                            <div className="mh-fin-prop-cell" title={prop?.name || ''}>
                              {prop?.name || '—'}
                            </div>
                          </td>
                          <td style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{inc.guestName || '—'}</td>
                          <td>
                            <span className={`mh-channel-pill ${isAirbnb ? 'airbnb' : 'direct'}`}>
                              {getIncomeSourceShortLabel(inc.source, lang)}
                            </span>
                          </td>
                          <td>
                            <div
                              className="mh-fin-note-cell"
                              title={[inc.reference, inc.notes].filter(Boolean).join(' — ')}
                            >
                              {inc.reference && (
                                <span className="mono" style={{ fontWeight: 700, marginInlineEnd: inc.notes ? 6 : 0 }}>
                                  {inc.reference}
                                </span>
                              )}
                              {inc.notes || (!inc.reference ? '—' : '')}
                            </div>
                          </td>
                          <td style={{ whiteSpace: 'nowrap' }}>
                            <button
                              type="button"
                              className={`mh-payout-pill ${payout}`}
                              disabled={toggling || deleting}
                              onClick={() => void handleToggleIncomeStatus(inc)}
                              title={
                                payout === 'pending'
                                  ? tx(
                                      'Cliquer pour marquer comme reçu sur votre compte',
                                      'Click to mark as received',
                                      'انقر لتعليمه كمُستلم في حسابك'
                                    )
                                  : tx(
                                      'Cliquer pour remettre en attente',
                                      'Click to mark as pending',
                                      'انقر لإعادته إلى قيد الانتظار'
                                    )
                              }
                            >
                              {toggling ? (
                                <Loader2 size={11} className="spin" />
                              ) : payout === 'paid' ? (
                                <CheckCircle2 size={11} />
                              ) : (
                                <Clock size={11} />
                              )}
                              <span>
                                {payout === 'paid'
                                  ? tx('Reçu', 'Paid', 'مُستلم')
                                  : tx('En attente', 'Pending', 'قيد الانتظار')}
                              </span>
                            </button>
                            {payout === 'paid' && inc.payoutPaidAt && (
                              <div style={{ fontSize: 10.5, color: 'var(--text-muted)', marginTop: 2 }}>
                                {formatDate(inc.payoutPaidAt.slice(0, 10), lang)}
                              </div>
                            )}
                          </td>
                          <td
                            className="text-right num"
                            style={{ whiteSpace: 'nowrap', fontWeight: 800, color: payout === 'paid' ? '#059669' : '#b45309' }}
                          >
                            +{formatMoney(inc.amountMad, cur, lang)}
                          </td>
                          <td className="text-right" style={{ whiteSpace: 'nowrap' }}>
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                              <button
                                type="button"
                                className="icon-btn"
                                disabled={deleting}
                                onClick={() => openEditIncome(inc)}
                                title={tx('Modifier', 'Edit', 'تعديل')}
                                aria-label={tx('Modifier ce remboursement', 'Edit this refund', 'تعديل هذا الاسترداد')}
                              >
                                <Pencil size={14} />
                              </button>
                              <button
                                type="button"
                                className="icon-btn"
                                disabled={deleting}
                                onClick={() => void handleDeleteIncome(inc)}
                                title={t.common.delete}
                                aria-label={t.common.delete}
                              >
                                {deleting ? <Loader2 size={14} className="spin" /> : <Trash2 size={14} />}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Mobile Card List (zero horizontal scroll) */}
            <div className="mh-fin-mobile-list">
              {visibleExtraIncomes.length === 0 ? (
                <div className="mh-fin-empty-mobile">
                  {payoutFilter !== 'all'
                    ? tx(
                        'Aucun remboursement ne correspond à ce filtre.',
                        'No refunds match this status filter.',
                        'لا توجد استردادات تطابق تصفية الحالة هذه.'
                      )
                    : tx(
                        'Aucun remboursement Airbnb enregistré pour cette période.',
                        'No Airbnb refunds logged for this period.',
                        'لا توجد استردادات Airbnb مسجّلة لهذه الفترة.'
                      )}
                </div>
              ) : (
                shownExtraIncomes.map((inc) => {
                  const prop = propById.get(inc.propertyId);
                  const deleting = isBusy(`income.delete:${inc.id}`);
                  const toggling = isBusy(`income.status:${inc.id}`);
                  const payout = getExtraIncomePayoutStatus(inc);
                  const isAirbnb = inc.source === 'airbnb_cancellation' || inc.source === 'airbnb_adjustment';
                  const accKey = `inc:${inc.id}`;
                  const isOpen = expandedAccIds.has(accKey);
                  return (
                    <div
                      key={inc.id}
                      className={`mh-acc-item ${isOpen ? 'open' : ''} ${deleting ? 'mh-item-deleting' : ''}`}
                    >
                      <button
                        type="button"
                        className="mh-acc-head"
                        aria-expanded={isOpen}
                        onClick={() => toggleAcc(accKey)}
                      >
                        <div className="mh-acc-left">
                          <span className={`mh-acc-dot ${payout}`} aria-hidden="true" />
                          <span className="mh-acc-title">{inc.guestName || '—'}</span>
                        </div>
                        <div className="mh-acc-right">
                          <div className="mh-acc-amount-col">
                            <span
                              className="mh-acc-amount num"
                              style={{ color: payout === 'paid' ? '#059669' : '#b45309' }}
                            >
                              +{formatMoney(inc.amountMad, cur, lang)}
                            </span>
                            <span className={`mh-acc-status ${payout}`}>
                              {payout === 'paid'
                                ? tx('Reçu', 'Paid', 'مُستلم')
                                : tx('En attente', 'Pending', 'قيد الانتظار')}
                            </span>
                          </div>
                          <ChevronDown size={16} className="mh-acc-chevron" aria-hidden="true" />
                        </div>
                      </button>
                      <div className="mh-acc-body" aria-hidden={!isOpen}>
                        <div className="mh-acc-body-clip">
                          <div className="mh-acc-body-inner">
                            <div className="mh-fin-mcard-meta">
                              <span className={`mh-channel-pill ${isAirbnb ? 'airbnb' : 'direct'}`}>
                                {getIncomeSourceShortLabel(inc.source, lang)}
                              </span>
                              <span>·</span>
                              <span>{formatDate(inc.date, lang)}</span>
                              {inc.reference && (
                                <>
                                  <span>·</span>
                                  <span className="mono" style={{ fontWeight: 700, color: 'var(--text-secondary)' }}>
                                    {inc.reference}
                                  </span>
                                </>
                              )}
                            </div>
                            <div className="mh-fin-mcard-prop" title={prop?.name || ''}>
                              {prop?.name || '—'}
                            </div>
                            {inc.notes && <div className="mh-fin-mcard-note">{inc.notes}</div>}
                            <div className="mh-fin-mcard-foot">
                              <div className="mh-payout-act-row">
                                {payout === 'pending' ? (
                                  <button
                                    type="button"
                                    className="mh-payout-act-btn mark-paid"
                                    disabled={toggling || deleting}
                                    onClick={() => void handleToggleIncomeStatus(inc)}
                                  >
                                    {toggling ? (
                                      <Loader2 size={13} className="spin" />
                                    ) : (
                                      <CheckCircle2 size={13} />
                                    )}
                                    <span>{tx('Marquer reçu', 'Mark received', 'تعليم كمُستلم')}</span>
                                  </button>
                                ) : (
                                  <>
                                    <span className="mh-payout-paid-chip">
                                      <CheckCircle2 size={12} />
                                      <span>
                                        {tx('Reçu', 'Paid', 'مُستلم')}
                                        {inc.payoutPaidAt ? ` · ${formatDate(inc.payoutPaidAt.slice(0, 10), lang)}` : ''}
                                      </span>
                                    </span>
                                    <button
                                      type="button"
                                      className="mh-payout-act-btn mark-pending"
                                      disabled={toggling || deleting}
                                      onClick={() => void handleToggleIncomeStatus(inc)}
                                      title={tx('Remettre en attente', 'Mark as pending', 'إعادة إلى قيد الانتظار')}
                                    >
                                      {toggling ? (
                                        <Loader2 size={11} className="spin" />
                                      ) : (
                                        <RotateCcw size={11} />
                                      )}
                                      <span>{tx('En attente', 'Pending', 'قيد الانتظار')}</span>
                                    </button>
                                  </>
                                )}
                              </div>
                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                                <button
                                  type="button"
                                  className="icon-btn"
                                  disabled={deleting}
                                  onClick={() => openEditIncome(inc)}
                                  title={tx('Modifier', 'Edit', 'تعديل')}
                                  aria-label={tx('Modifier ce remboursement', 'Edit this refund', 'تعديل هذا الاسترداد')}
                                >
                                  <Pencil size={14} />
                                </button>
                                <button
                                  type="button"
                                  className="icon-btn"
                                  disabled={deleting}
                                  onClick={() => void handleDeleteIncome(inc)}
                                  title={t.common.delete}
                                  aria-label={t.common.delete}
                                >
                                  {deleting ? <Loader2 size={14} className="spin" /> : <Trash2 size={14} />}
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
            <LoadMoreBar
              shown={shownExtraIncomes.length}
              total={visibleExtraIncomes.length}
              step={FIN_PAGE_SIZE}
              fr={fr}
              language={lang}
              onMore={() => bumpFinLimit('inc', FIN_PAGE_SIZE)}
              onReset={() => bumpFinLimit('inc', 'reset')}
            />
          </div>

          <div className="card">
            <div className="mh-fin-head">
              <div className="mh-fin-head-title">
                <Wallet size={16} color="#059669" style={{ flexShrink: 0 }} />
                <strong>
                  {tx('Contrats signés', 'Signed Contracts', 'العقود الموقّعة')} (
                  <span className="num">{visibleSignedContracts.length}</span>)
                </strong>
              </div>
              <div className="mh-fin-head-actions">
                {shownSignedContracts.length > 1 && (
                  <button
                    type="button"
                    className="mh-acc-toggle-all"
                    onClick={() => toggleAllAcc(shownSignedContracts.map((c) => `stay:${c.id}`))}
                  >
                    {areAllAccOpen(shownSignedContracts.map((c) => `stay:${c.id}`))
                      ? tx('Tout réduire', 'Collapse all', 'طيّ الكل')
                      : tx('Tout ouvrir', 'Expand all', 'توسيع الكل')}
                  </button>
                )}
                <span className="mh-fin-head-sub mh-fin-head-sub-desktop">
                  {tx(
                    'Brut · frais Airbnb · net hôte',
                    'Gross · Airbnb fee · net host',
                    'الإجمالي · رسوم Airbnb · صافي المضيف'
                  )}
                </span>
              </div>
            </div>

            {/* Desktop Table */}
            <div className="table-wrap mh-fin-table-desktop">
              <table className="data-table mh-fin-desktop-table">
                <thead>
                  <tr>
                    <th>{tx('Arrivée', 'Check-in', 'تسجيل الدخول')}</th>
                    <th>{tx('Logement & Réf.', 'Property & Ref', 'العقار والمرجع')}</th>
                    <th>{tx('Voyageur', 'Guest', 'الضيف')}</th>
                    <th>{tx('Canal', 'Channel', 'القناة')}</th>
                    <th>{tx('Statut', 'Status', 'الحالة')}</th>
                    <th className="text-right">{tx('Brut payé', 'Gross', 'الإجمالي المدفوع')}</th>
                    <th className="text-right">{tx('Frais Airbnb', 'Airbnb fee', 'رسوم Airbnb')}</th>
                    <th className="text-right">{tx('Revenu Net', 'Net payout', 'صافي الدفعة')}</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleSignedContracts.length === 0 ? (
                    <tr>
                      <td colSpan={8} style={{ textAlign: 'center', padding: 36, color: 'var(--text-muted)' }}>
                        {payoutFilter !== 'all'
                          ? tx(
                              'Aucun contrat signé ne correspond à ce filtre de statut.',
                              'No signed contracts match this status filter.',
                              'لا توجد عقود موقّعة تطابق تصفية الحالة هذه.'
                            )
                          : tx(
                              'Aucun contrat signé pour cette période.',
                              'No signed contracts for this period.',
                              'لا توجد عقود موقّعة لهذه الفترة.'
                            )}
                      </td>
                    </tr>
                  ) : (
                    shownSignedContracts.map((c) => {
                      const prop = propById.get(c.propertyId);
                      const isAirbnb = c.bookingSource === 'airbnb';
                      const feeMad = isAirbnb ? c.platformFeeMad || 0 : 0;
                      const netMad = getContractNetPayout(c);
                      const ownerSplit = splitOwnerShare(netMad, prop, lang);
                      const linkedPaid = transferSumByContractId.get(c.id) || 0;
                      const propSummary = ownerSummaries.find((s) => s.property.id === c.propertyId);
                      const contractRemaining = Math.max(0, Math.round((ownerSplit.ownerShareMad - linkedPaid) * 100) / 100);
                      const propRemaining = propSummary ? propSummary.owedNowMad : contractRemaining;
                      const isContractFullySettled =
                        ownerSplit.isManaged &&
                        (Boolean(c.ownerSettled) || (ownerSplit.ownerShareMad > 0 && linkedPaid + 0.01 >= ownerSplit.ownerShareMad));
                      const isCoveredByBalance = ownerSplit.isManaged && !isContractFullySettled && propRemaining <= 0.01;
                      const isContractPartial = ownerSplit.isManaged && !isContractFullySettled && !isCoveredByBalance && linkedPaid > 0;
                      const nights = computeNightsCount(c.startDate, c.endDate);
                      const payout = getContractPayoutStatus(c);
                      const toggling = updatingContractId === c.id;
                      const restAmt = Math.min(contractRemaining, propRemaining);
                      return (
                        <tr key={c.id}>
                          <td style={{ whiteSpace: 'nowrap', color: 'var(--text-muted)' }}>
                            <div>{c.startDate ? formatDate(c.startDate, lang) : '—'}</div>
                            {nights > 0 && (
                              <div style={{ fontSize: 11 }}>
                                <span className="num">{nights}</span> {tx('nuits', 'nights', 'ليلة')}
                              </div>
                            )}
                          </td>
                          <td>
                            <div className="mh-fin-prop-cell" title={c.propertyName || ''}>
                              {c.propertyName || '—'}
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap', marginTop: 2 }}>
                              <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                                {getRefCode(c.id)}
                              </span>
                              {ownerSplit.isManaged && (
                                <span className="mh-owner-tag">
                                  {tx(`Pour ${ownerSplit.ownerLabel}`, `For ${ownerSplit.ownerLabel}`, `لـ ${ownerSplit.ownerLabel}`)}
                                </span>
                              )}
                            </div>
                          </td>
                          <td>
                            <div style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{c.userName || '—'}</div>
                            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                              {c.userEmail || c.userPhone || ''}
                            </div>
                          </td>
                          <td>
                            <span className={`mh-channel-pill ${isAirbnb ? 'airbnb' : 'direct'}`}>
                              {isAirbnb ? 'Airbnb' : tx('Direct', 'Direct', 'مباشر')}
                            </span>
                          </td>
                          <td style={{ whiteSpace: 'nowrap' }}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-start' }}>
                              <button
                                type="button"
                                className={`mh-payout-pill ${payout}`}
                                disabled={toggling}
                                onClick={() => void handleToggleContractPayout(c)}
                                title={
                                  payout === 'pending'
                                    ? tx(
                                        'Cliquer pour marquer comme reçu sur votre compte',
                                        'Click to mark as received',
                                        'انقر لتعليمه كمُستلم في حسابك'
                                      )
                                    : tx(
                                        'Cliquer pour remettre en attente',
                                        'Click to mark as pending',
                                        'انقر لإعادته إلى قيد الانتظار'
                                      )
                                }
                              >
                                {toggling ? (
                                  <Loader2 size={11} className="spin" />
                                ) : payout === 'paid' ? (
                                  <CheckCircle2 size={11} />
                                ) : (
                                  <Clock size={11} />
                                )}
                                <span>
                                  {payout === 'paid'
                                    ? tx('Reçu', 'Paid', 'مُستلم')
                                    : tx('En attente', 'Pending', 'قيد الانتظار')}
                                </span>
                              </button>
                              {payout === 'paid' && c.payoutPaidAt && (
                                <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                                  {formatDate(c.payoutPaidAt.slice(0, 10), lang)}
                                </div>
                              )}
                              {ownerSplit.isManaged && payout === 'paid' && ownerSplit.ownerShareMad > 0 && prop && (
                                isContractFullySettled || isCoveredByBalance ? (
                                  <span className="mh-owner-settled-chip">
                                    <CheckCircle2 size={10} />
                                    <span>
                                      {isContractFullySettled
                                        ? tx('Reversé', 'Sent', 'مُحوَّل')
                                        : tx('Couvert', 'Covered', 'مُغطّى')}
                                      {c.ownerSettledAt && isContractFullySettled ? ` · ${formatDate(c.ownerSettledAt.slice(0, 10), lang)}` : ''}
                                    </span>
                                  </span>
                                ) : (
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: 3, alignItems: 'flex-start' }}>
                                    {isContractPartial && (
                                      <span className="mh-owner-partial-chip">
                                        {tx('Partiel', 'Partial', 'جزئي')} ·{' '}
                                        <span className="num">
                                          {formatMoney(linkedPaid, cur, lang)} / {formatMoney(ownerSplit.ownerShareMad, cur, lang)}
                                        </span>
                                      </span>
                                    )}
                                    <button
                                      type="button"
                                      className="mh-owner-settle-mini"
                                      disabled={toggling}
                                      onClick={() =>
                                        openTransferModal({
                                          property: prop,
                                          ownerLabel: ownerSplit.ownerLabel,
                                          contractId: c.id,
                                          guestName: c.userName || undefined,
                                          remainingMad: restAmt,
                                        })
                                      }
                                    >
                                      <Send size={10} />
                                      <span>
                                        {isContractPartial ? (
                                          <>
                                            {tx('Verser le reste', 'Send rest', 'تحويل المتبقي')} (
                                            <span className="num">{formatMoney(restAmt, cur, lang)}</span>)
                                          </>
                                        ) : (
                                          tx(
                                            `Verser à ${ownerSplit.ownerLabel}`,
                                            `Send to ${ownerSplit.ownerLabel}`,
                                            `تحويل إلى ${ownerSplit.ownerLabel}`
                                          )
                                        )}
                                      </span>
                                    </button>
                                  </div>
                                )
                              )}
                            </div>
                          </td>
                          <td className="text-right num" style={{ whiteSpace: 'nowrap' }}>
                            {formatMoney(c.rentMad || 0, cur, lang)}
                          </td>
                          <td
                            className="text-right num"
                            style={{
                              whiteSpace: 'nowrap',
                              color: feeMad > 0 ? '#dc2626' : 'var(--text-muted)',
                              fontWeight: feeMad > 0 ? 600 : 400,
                            }}
                          >
                            {feeMad > 0 ? `-${formatMoney(feeMad, cur, lang)}` : '—'}
                          </td>
                          <td
                            className="text-right"
                            style={{ whiteSpace: 'nowrap', fontWeight: 800, color: ownerSplit.isManaged ? '#7c3aed' : payout === 'paid' ? '#059669' : '#b45309' }}
                          >
                            <div className="num">{formatMoney(netMad, cur, lang)}</div>
                            {ownerSplit.isManaged && ownerSplit.ownerShareMad > 0 && (
                              <div style={{ fontSize: 10, fontWeight: 600, color: 'var(--text-muted)' }}>
                                {tx(
                                  `Part ${ownerSplit.ownerLabel}`,
                                  `${ownerSplit.ownerLabel} share`,
                                  `حصّة ${ownerSplit.ownerLabel}`
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Mobile Card List */}
            <div className="mh-fin-mobile-list">
              {visibleSignedContracts.length === 0 ? (
                <div className="mh-fin-empty-mobile">
                  {payoutFilter !== 'all'
                    ? tx(
                        'Aucun contrat signé ne correspond à ce filtre.',
                        'No signed contracts match this status filter.',
                        'لا توجد عقود موقّعة تطابق تصفية الحالة هذه.'
                      )
                    : tx(
                        'Aucun contrat signé pour cette période.',
                        'No signed contracts for this period.',
                        'لا توجد عقود موقّعة لهذه الفترة.'
                      )}
                </div>
              ) : (
                shownSignedContracts.map((c) => {
                  const prop = propById.get(c.propertyId);
                  const isAirbnb = c.bookingSource === 'airbnb';
                  const feeMad = isAirbnb ? c.platformFeeMad || 0 : 0;
                  const netMad = getContractNetPayout(c);
                  const ownerSplit = splitOwnerShare(netMad, prop, lang);
                  const linkedPaid = transferSumByContractId.get(c.id) || 0;
                  const propSummary = ownerSummaries.find((s) => s.property.id === c.propertyId);
                  const contractRemaining = Math.max(0, Math.round((ownerSplit.ownerShareMad - linkedPaid) * 100) / 100);
                  const propRemaining = propSummary ? propSummary.owedNowMad : contractRemaining;
                  const isContractFullySettled =
                    ownerSplit.isManaged &&
                    (Boolean(c.ownerSettled) || (ownerSplit.ownerShareMad > 0 && linkedPaid + 0.01 >= ownerSplit.ownerShareMad));
                  const isCoveredByBalance = ownerSplit.isManaged && !isContractFullySettled && propRemaining <= 0.01;
                  const isContractPartial = ownerSplit.isManaged && !isContractFullySettled && !isCoveredByBalance && linkedPaid > 0;
                  const nights = computeNightsCount(c.startDate, c.endDate);
                  const payout = getContractPayoutStatus(c);
                  const toggling = updatingContractId === c.id;
                  const accKey = `stay:${c.id}`;
                  const isOpen = expandedAccIds.has(accKey);
                  const restAmt = Math.min(contractRemaining, propRemaining);
                  return (
                    <div key={c.id} className={`mh-acc-item ${isOpen ? 'open' : ''}`}>
                      <button
                        type="button"
                        className="mh-acc-head"
                        aria-expanded={isOpen}
                        onClick={() => toggleAcc(accKey)}
                      >
                        <div className="mh-acc-left">
                          <span className={`mh-acc-dot ${ownerSplit.isManaged && payout === 'paid' && !isContractFullySettled && !isCoveredByBalance ? 'owner' : payout}`} aria-hidden="true" />
                          <span className="mh-acc-title">{c.userName || '—'}</span>
                          {ownerSplit.isManaged && (
                            <span className="mh-owner-tag compact">
                              {ownerSplit.ownerLabel}
                            </span>
                          )}
                        </div>
                        <div className="mh-acc-right">
                          <div className="mh-acc-amount-col">
                            <span
                              className="mh-acc-amount num"
                              style={{ color: ownerSplit.isManaged ? '#7c3aed' : payout === 'paid' ? '#059669' : '#b45309' }}
                            >
                              {formatMoney(netMad, cur, lang)}
                            </span>
                            <span className={`mh-acc-status ${ownerSplit.isManaged && payout === 'paid' ? (isContractFullySettled || isCoveredByBalance ? 'paid' : 'owner') : payout}`}>
                              {ownerSplit.isManaged && payout === 'paid'
                                ? isContractFullySettled
                                  ? tx('Reversé', 'Sent', 'مُحوَّل')
                                  : isCoveredByBalance
                                    ? tx('Couvert', 'Covered', 'مُغطّى')
                                    : isContractPartial
                                      ? tx('Partiel', 'Partial', 'جزئي')
                                      : tx('À reverser', 'Owed', 'مستحق')
                                : payout === 'paid'
                                  ? tx('Reçu', 'Paid', 'مُستلم')
                                  : tx('En attente', 'Pending', 'قيد الانتظار')}
                            </span>
                          </div>
                          <ChevronDown size={16} className="mh-acc-chevron" aria-hidden="true" />
                        </div>
                      </button>
                      <div className="mh-acc-body" aria-hidden={!isOpen}>
                        <div className="mh-acc-body-clip">
                          <div className="mh-acc-body-inner">
                            <div className="mh-fin-mcard-meta">
                              <span className={`mh-channel-pill ${isAirbnb ? 'airbnb' : 'direct'}`}>
                                {isAirbnb ? 'Airbnb' : tx('Direct', 'Direct', 'مباشر')}
                              </span>
                              <span>·</span>
                              <span>{c.startDate ? formatDate(c.startDate, lang) : '—'}</span>
                              {nights > 0 && (
                                <span>
                                  (<span className="num">{nights}</span> {tx('nuits', 'nights', 'ليلة')})
                                </span>
                              )}
                            </div>
                            <div className="mh-fin-mcard-prop">
                              {c.propertyName || '—'} · <span className="mono">{getRefCode(c.id)}</span>
                            </div>
                            <div className="mh-fin-mcard-metrics" style={{ gridTemplateColumns: '1fr 1fr' }}>
                              <div className="mh-fin-mcard-metric">
                                <span>{tx('Brut payé', 'Gross', 'الإجمالي')}</span>
                                <strong className="num">{formatMoney(c.rentMad || 0, cur, lang)}</strong>
                              </div>
                              <div className="mh-fin-mcard-metric">
                                <span>{tx('Frais Airbnb', 'Airbnb fee', 'رسوم Airbnb')}</span>
                                <strong className="num" style={{ color: feeMad > 0 ? '#dc2626' : 'var(--text-muted)' }}>
                                  {feeMad > 0 ? `-${formatMoney(feeMad, cur, lang)}` : '—'}
                                </strong>
                              </div>
                            </div>
                            {ownerSplit.isManaged && payout === 'paid' && ownerSplit.ownerShareMad > 0 && prop && (
                              <div className="mh-owner-row-bar" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                                {isContractFullySettled || isCoveredByBalance ? (
                                  <span className="mh-owner-settled-chip" style={{ alignSelf: 'flex-start' }}>
                                    <CheckCircle2 size={12} />
                                    <span>
                                      {isContractFullySettled
                                        ? tx(
                                            `Reversé à ${ownerSplit.ownerLabel}`,
                                            `Sent to ${ownerSplit.ownerLabel}`,
                                            `مُحوَّل إلى ${ownerSplit.ownerLabel}`
                                          )
                                        : tx(
                                            `Couvert par virements (${ownerSplit.ownerLabel})`,
                                            `Covered by transfers (${ownerSplit.ownerLabel})`,
                                            `مُغطّى بالتحويلات (${ownerSplit.ownerLabel})`
                                          )}
                                    </span>
                                  </span>
                                ) : (
                                  <>
                                    {isContractPartial && (
                                      <span className="mh-owner-partial-chip" style={{ alignSelf: 'flex-start' }}>
                                        {tx('Déjà versé :', 'Already sent:', 'تم تحويله:')}{' '}
                                        <span className="num">
                                          {formatMoney(linkedPaid, cur, lang)} / {formatMoney(ownerSplit.ownerShareMad, cur, lang)}
                                        </span>
                                      </span>
                                    )}
                                    <button
                                      type="button"
                                      className="mh-owner-settle-btn sm"
                                      disabled={toggling}
                                      onClick={() =>
                                        openTransferModal({
                                          property: prop,
                                          ownerLabel: ownerSplit.ownerLabel,
                                          contractId: c.id,
                                          guestName: c.userName || undefined,
                                          remainingMad: restAmt,
                                        })
                                      }
                                    >
                                      <Send size={13} />
                                      <span>
                                        {isContractPartial ? (
                                          <>
                                            {tx('Verser le reste', 'Send rest', 'تحويل المتبقي')} (
                                            <span className="num">{formatMoney(restAmt, cur, lang)}</span>)
                                          </>
                                        ) : (
                                          <>
                                            {tx(
                                              `Verser à ${ownerSplit.ownerLabel}`,
                                              `Send to ${ownerSplit.ownerLabel}`,
                                              `تحويل إلى ${ownerSplit.ownerLabel}`
                                            )}{' '}
                                            (<span className="num">{formatMoney(restAmt, cur, lang)}</span>)
                                          </>
                                        )}
                                      </span>
                                    </button>
                                  </>
                                )}
                              </div>
                            )}
                            <div className="mh-fin-mcard-foot">
                              <div className="mh-payout-act-row" style={{ width: '100%', justifyContent: 'space-between' }}>
                                {payout === 'pending' ? (
                                  <button
                                    type="button"
                                    className="mh-payout-act-btn mark-paid"
                                    style={{ width: '100%' }}
                                    disabled={toggling}
                                    onClick={() => void handleToggleContractPayout(c)}
                                  >
                                    {toggling ? (
                                      <Loader2 size={14} className="spin" />
                                    ) : (
                                      <CheckCircle2 size={14} />
                                    )}
                                    <span>
                                      {tx('Marquer reçu', 'Mark received', 'تعليم كمُستلم')}
                                      {payoutAccount ? ` ${ar ? '←' : '→'} ${payoutAccount.name}` : ''}
                                    </span>
                                  </button>
                                ) : (
                                  <>
                                    <span className="mh-payout-paid-chip">
                                      <CheckCircle2 size={12} />
                                      <span>
                                        {tx('Reçu', 'Paid', 'مُستلم')}
                                        {c.payoutPaidAt ? ` · ${formatDate(c.payoutPaidAt.slice(0, 10), lang)}` : ''}
                                      </span>
                                    </span>
                                    <button
                                      type="button"
                                      className="mh-payout-act-btn mark-pending"
                                      disabled={toggling}
                                      onClick={() => void handleToggleContractPayout(c)}
                                      title={tx('Remettre en attente', 'Mark as pending', 'إعادة إلى قيد الانتظار')}
                                    >
                                      {toggling ? (
                                        <Loader2 size={11} className="spin" />
                                      ) : (
                                        <RotateCcw size={11} />
                                      )}
                                      <span>{tx('Remettre en attente', 'Mark pending', 'إعادة لقيد الانتظار')}</span>
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
            <LoadMoreBar
              shown={shownSignedContracts.length}
              total={visibleSignedContracts.length}
              step={FIN_PAGE_SIZE}
              fr={fr}
              language={lang}
              onMore={() => bumpFinLimit('stay', FIN_PAGE_SIZE)}
              onReset={() => bumpFinLimit('stay', 'reset')}
            />
          </div>
        </div>
      )}

      {/* Sub-tab 3: Expenses */}
      {subTab === 'expenses' && (
        <div className="card">
          {expenseByCategory.length > 0 && (
            <div className="mh-fin-cat-row">
              {expenseByCategory.map(([cat, amount]) => (
                <span key={cat} className="mh-fin-cat-chip">
                  <span>{t.expenseCategories[cat]}</span>
                  <strong className="num" style={{ color: 'var(--warning)' }}>
                    -{formatMoney(amount, cur, lang)}
                  </strong>
                </span>
              ))}
            </div>
          )}
          <div className="table-wrap mh-fin-table-desktop">
            <table className="data-table mh-fin-desktop-table">
              <thead>
                <tr>
                  <th>{t.common.date}</th>
                  <th>{t.common.unit}</th>
                  <th>{t.financials.expenseTitle}</th>
                  <th>{t.financials.category}</th>
                  <th>{t.financials.vendor}</th>
                  <th className="text-right">{t.common.amount}</th>
                  <th className="text-right">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody>
                {visibleExpenses.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: 36, color: 'var(--text-muted)' }}>
                      {searchQuery
                        ? tx(
                            'Aucune dépense ne correspond à cette recherche.',
                            'No expenses match this search.',
                            'لا توجد مصاريف تطابق هذا البحث.'
                          )
                        : tx(
                            'Aucune dépense enregistrée pour cette période.',
                            'No expenses logged for this period.',
                            'لا توجد مصاريف مسجّلة لهذه الفترة.'
                          )}
                    </td>
                  </tr>
                ) : (
                  shownExpenses.map((exp) => {
                    const prop = scopedProperties.find((p) => p.id === exp.propertyId);
                    const deleting = isBusy(`expense.delete:${exp.id}`);
                    return (
                      <tr key={exp.id} className={deleting ? 'mh-item-deleting' : undefined}>
                        <td style={{ whiteSpace: 'nowrap', color: 'var(--text-muted)' }}>
                          {formatDate(exp.date, lang)}
                        </td>
                        <td>
                          <div className="mh-fin-prop-cell" title={prop?.name || ''}>
                            {prop?.name || '—'}
                          </div>
                        </td>
                        <td>
                          <div>{exp.title}</div>
                          {exp.maintenanceTicketId && (
                            <span className="badge badge-info" style={{ marginTop: 4 }}>
                              <Wrench size={11} />
                              {t.financials.linkedMaintenance}
                            </span>
                          )}
                        </td>
                        <td>
                          <span className="badge badge-neutral">
                            {t.expenseCategories[exp.category]}
                          </span>
                        </td>
                        <td style={{ color: 'var(--text-secondary)' }}>
                          {exp.vendor || '—'}
                        </td>
                        <td className="text-right num" style={{ whiteSpace: 'nowrap', fontWeight: 700, color: 'var(--warning)' }}>
                          -{formatMoney(exp.amountMad, cur, lang)}
                        </td>
                        <td className="text-right">
                          {!exp.maintenanceTicketId && (
                            <button
                              type="button"
                              className="icon-btn"
                              style={{ marginInlineStart: 'auto' }}
                              disabled={deleting}
                              onClick={() => void deleteExpense(exp.id)}
                              title={t.common.delete}
                              aria-label={t.common.delete}
                            >
                              {deleting ? <Loader2 size={14} className="spin" /> : <Trash2 size={14} />}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {visibleExpenses.length > 0 && (
            <div className="mh-fin-exp-mobile-head">
              <strong>
                {tx('Dépenses', 'Expenses', 'المصاريف')} (<span className="num">{visibleExpenses.length}</span>)
              </strong>
              {shownExpenses.length > 1 && (
                <button
                  type="button"
                  className="mh-acc-toggle-all"
                  onClick={() => toggleAllAcc(shownExpenses.map((e) => `exp:${e.id}`))}
                >
                  {areAllAccOpen(shownExpenses.map((e) => `exp:${e.id}`))
                    ? tx('Tout réduire', 'Collapse all', 'طيّ الكل')
                    : tx('Tout ouvrir', 'Expand all', 'توسيع الكل')}
                </button>
              )}
            </div>
          )}

          <div className="mh-fin-mobile-list">
            {visibleExpenses.length === 0 ? (
              <div className="mh-fin-empty-mobile">
                {searchQuery
                  ? tx(
                      'Aucune dépense ne correspond à cette recherche.',
                      'No expenses match this search.',
                      'لا توجد مصاريف تطابق هذا البحث.'
                    )
                  : tx(
                      'Aucune dépense enregistrée pour cette période.',
                      'No expenses logged for this period.',
                      'لا توجد مصاريف مسجّلة لهذه الفترة.'
                    )}
              </div>
            ) : (
              shownExpenses.map((exp) => {
                const prop = scopedProperties.find((p) => p.id === exp.propertyId);
                const deleting = isBusy(`expense.delete:${exp.id}`);
                const accKey = `exp:${exp.id}`;
                const isOpen = expandedAccIds.has(accKey);
                return (
                  <div
                    key={exp.id}
                    className={`mh-acc-item ${isOpen ? 'open' : ''} ${deleting ? 'mh-item-deleting' : ''}`}
                  >
                    <button
                      type="button"
                      className="mh-acc-head"
                      aria-expanded={isOpen}
                      onClick={() => toggleAcc(accKey)}
                    >
                      <div className="mh-acc-left">
                        <span className="mh-acc-dot expense" aria-hidden="true" />
                        <span className="mh-acc-title">{exp.title}</span>
                      </div>
                      <div className="mh-acc-right">
                        <div className="mh-acc-amount-col">
                          <span className="mh-acc-amount num" style={{ color: 'var(--warning)' }}>
                            -{formatMoney(exp.amountMad, cur, lang)}
                          </span>
                          <span className="mh-acc-status muted">{formatDate(exp.date, lang)}</span>
                        </div>
                        <ChevronDown size={16} className="mh-acc-chevron" aria-hidden="true" />
                      </div>
                    </button>
                    <div className="mh-acc-body" aria-hidden={!isOpen}>
                      <div className="mh-acc-body-clip">
                        <div className="mh-acc-body-inner">
                          <div className="mh-fin-mcard-meta">
                            <span className="badge badge-neutral">{t.expenseCategories[exp.category]}</span>
                            {exp.vendor && (
                              <>
                                <span>·</span>
                                <span>{exp.vendor}</span>
                              </>
                            )}
                          </div>
                          <div className="mh-fin-mcard-prop">{prop?.name || '—'}</div>
                          <div className="mh-fin-mcard-foot">
                            <div>
                              {exp.maintenanceTicketId && (
                                <span className="badge badge-info">
                                  <Wrench size={11} />
                                  {t.financials.linkedMaintenance}
                                </span>
                              )}
                            </div>
                            {!exp.maintenanceTicketId && (
                              <button
                                type="button"
                                className="icon-btn"
                                disabled={deleting}
                                onClick={() => void deleteExpense(exp.id)}
                                title={t.common.delete}
                                aria-label={t.common.delete}
                              >
                                {deleting ? <Loader2 size={14} className="spin" /> : <Trash2 size={14} />}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
          <LoadMoreBar
            shown={shownExpenses.length}
            total={visibleExpenses.length}
            step={FIN_PAGE_SIZE}
            fr={fr}
            language={lang}
            onMore={() => bumpFinLimit('exp', FIN_PAGE_SIZE)}
            onReset={() => bumpFinLimit('exp', 'reset')}
          />
        </div>
      )}

      {/* Sub-tab 4: Legacy Rent Payments */}
      {subTab === 'rents' && (
        <div className="card">
          <div className="table-wrap">
            <table className="data-table" style={{ tableLayout: 'fixed', minWidth: 820 }}>
              <colgroup>
                <col style={{ width: '25%' }} />
                <col style={{ width: '12%' }} />
                <col style={{ width: '15%' }} />
                <col style={{ width: '15%' }} />
                <col style={{ width: '14%' }} />
                <col style={{ width: '19%' }} />
              </colgroup>
              <thead>
                <tr>
                  <th>{t.common.unit} &amp; {t.common.tenant}</th>
                  <th>{t.common.status}</th>
                  <th className="text-right">{tx('Attendu (CC)', 'Total due', 'المبلغ المستحق')}</th>
                  <th className="text-right">{t.financials.paidAmount}</th>
                  <th>{tx('Paiement', 'Payment', 'الدفع')}</th>
                  <th className="text-right">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody>
                {monthPayments.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', padding: 36, color: 'var(--text-muted)' }}>
                      {t.common.noResults}
                    </td>
                  </tr>
                ) : (
                  monthPayments.map((pay) => {
                    const property = scopedProperties.find((p) => p.id === pay.propertyId);
                    const tenant = state.tenants.find((x) => x.id === pay.tenantId);
                    if (!property || !tenant) return null;
                    const total = pay.expectedBaseMad + pay.expectedSyndicMad;
                    const balance = Math.max(0, total - pay.paidAmountMad);

                    return (
                      <tr key={pay.id}>
                        <td>
                          <div style={{ fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {property.name}
                          </div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {tenant.fullName}
                          </div>
                        </td>
                        <td>
                          <span className={`badge ${statusBadge(pay.status)}`}>
                            <span className="status-dot" />
                            {t.paymentStatus[pay.status]}
                          </span>
                        </td>
                        <td className="text-right num" style={{ whiteSpace: 'nowrap' }}>
                          <div style={{ fontWeight: 600 }}>
                            {formatMoney(total, cur, lang)}
                          </div>
                          <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                            {formatMoney(pay.expectedBaseMad, cur, lang)} +{' '}
                            {formatMoney(pay.expectedSyndicMad, cur, lang)}
                          </div>
                        </td>
                        <td className="text-right" style={{ whiteSpace: 'nowrap' }}>
                          <div className="num" style={{ fontWeight: 700, color: pay.status === 'paid' ? 'var(--success)' : 'var(--text-primary)' }}>
                            {formatMoney(pay.paidAmountMad, cur, lang)}
                          </div>
                          {balance > 0 && (
                            <div style={{ fontSize: 10.5, color: 'var(--danger)' }}>
                              {tx('Reste', 'Due', 'المتبقي')}: <span className="num">{formatMoney(balance, cur, lang)}</span>
                            </div>
                          )}
                        </td>
                        <td>
                          <div style={{ fontSize: 12, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {pay.paymentMethod ? t.paymentMethods[pay.paymentMethod] : '—'}
                          </div>
                          {pay.paidDate && (
                            <div style={{ fontSize: 11, color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {formatDate(pay.paidDate, lang)}
                            </div>
                          )}
                        </td>
                        <td className="text-right" style={{ whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'inline-flex', gap: 5, justifyContent: 'flex-end' }}>
                            {pay.status !== 'paid' && (
                              <>
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  style={{ padding: '0 8px' }}
                                  onClick={() => openRecordPayment(pay)}
                                >
                                  <Wallet size={12} />
                                  <span>{tx('Encaisser', 'Record', 'تحصيل')}</span>
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-whatsapp btn-sm"
                                  style={{ padding: '0 7px' }}
                                  title={t.overview.remindWhatsApp}
                                  aria-label={t.overview.remindWhatsApp}
                                  onClick={() => setWaTarget({ payment: pay, property, tenant })}
                                >
                                  <MessageCircle size={13} />
                                </button>
                              </>
                            )}
                            {pay.paidAmountMad > 0 && (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                style={{ padding: '0 8px' }}
                                title={t.financials.quittance}
                                onClick={() => setReceiptTarget({ payment: pay, property, tenant })}
                              >
                                <FileText size={12} />
                                {pay.status === 'paid' && <span>{t.financials.quittance}</span>}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Record Legacy Payment Modal */}
      {payModalTarget && (() => {
        const prop = scopedProperties.find((p) => p.id === payModalTarget.propertyId);
        const ten = state.tenants.find((x) => x.id === payModalTarget.tenantId);
        const expected = payModalTarget.expectedBaseMad + payModalTarget.expectedSyndicMad;
        return (
          <div className="modal-backdrop" onClick={() => setPayModalTarget(null)}>
            <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
              <div className="modal-header">
                <div>
                  <h2>{t.financials.recordPayment}</h2>
                  <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                    {prop?.name} · {ten?.fullName}
                  </div>
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setPayModalTarget(null)}
                  aria-label={t.common.close}
                >
                  <X size={16} />
                </button>
              </div>
              <form onSubmit={handleSavePayment}>
                <div className="modal-body">
                  <div className="form-grid">
                    <div className="form-field full">
                      <label>
                        {t.financials.paidAmount} ({ar ? 'د.م.' : 'MAD'}) — {t.financials.expectedTotal}:{' '}
                        <strong className="num">{expected} {ar ? 'د.م.' : 'MAD'}</strong>
                      </label>
                      <input
                        type="number"
                        className="input"
                        required
                        min={0}
                        value={payForm.paidAmountMad}
                        onChange={(e) =>
                          setPayForm({ ...payForm, paidAmountMad: Number(e.target.value) })
                        }
                      />
                    </div>
                    <div className="form-field">
                      <label>{t.financials.paymentMethod}</label>
                      <select
                        className="select"
                        value={payForm.paymentMethod}
                        onChange={(e) =>
                          setPayForm({ ...payForm, paymentMethod: e.target.value as PaymentMethod })
                        }
                      >
                        {PAYMENT_METHODS.map((m) => (
                          <option key={m} value={m}>
                            {t.paymentMethods[m]}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="form-field">
                      <label>{t.financials.paymentDate}</label>
                      <input
                        type="date"
                        className="input"
                        value={payForm.paidDate}
                        onChange={(e) => setPayForm({ ...payForm, paidDate: e.target.value })}
                      />
                    </div>
                    <div className="form-field full">
                      <label>{t.financials.reference}</label>
                      <input
                        className="input mono"
                        placeholder={tx('Ex : VIR-ATW-202612', 'e.g. VIR-ATW-202612', 'مثال: VIR-ATW-202612')}
                        value={payForm.reference}
                        onChange={(e) => setPayForm({ ...payForm, reference: e.target.value })}
                      />
                    </div>
                  </div>
                </div>
                <div className="modal-footer">
                  <button type="button" className="btn btn-secondary" onClick={() => setPayModalTarget(null)}>
                    {t.common.cancel}
                  </button>
                  <button type="submit" className="btn btn-primary">
                    <CheckCircle2 size={15} />
                    <span>{t.common.save}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* Add Expense Modal */}
      {expenseModalOpen && (
        <div className="modal-backdrop" onClick={() => setExpenseModalOpen(false)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>{tx('Ajouter une dépense', 'Add Expense', 'إضافة مصروف')}</h2>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setExpenseModalOpen(false)}
                aria-label={t.common.close}
              >
                <X size={16} />
              </button>
            </div>
            <form onSubmit={(e) => void handleAddExpense(e)}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="form-field full">
                    <label>{tx('Logement concerné', 'Apartment / Villa', 'العقار المعني')}</label>
                    <select
                      className="select"
                      required
                      value={expenseForm.propertyId}
                      onChange={(e) => setExpenseForm({ ...expenseForm, propertyId: e.target.value })}
                    >
                      {scopedProperties.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.city})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-field full">
                    <label>{t.financials.expenseTitle}</label>
                    <input
                      className="input"
                      required
                      placeholder={tx(
                        'Ex : Ménage check-out, facture Fibre, draps...',
                        'e.g. Check-out cleaning, fiber bill, linens...',
                        'مثال: تنظيف بعد المغادرة، فاتورة الإنترنت، أغطية...'
                      )}
                      value={expenseForm.title}
                      onChange={(e) => setExpenseForm({ ...expenseForm, title: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label>{t.financials.category}</label>
                    <select
                      className="select"
                      value={expenseForm.category}
                      onChange={(e) =>
                        setExpenseForm({ ...expenseForm, category: e.target.value as ExpenseCategory })
                      }
                    >
                      {EXPENSE_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {t.expenseCategories[c]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-field">
                    <label>{t.common.amount} ({ar ? 'د.م.' : 'MAD'})</label>
                    <input
                      type="number"
                      className="input"
                      required
                      min={1}
                      value={expenseForm.amountMad}
                      onChange={(e) =>
                        setExpenseForm({ ...expenseForm, amountMad: Number(e.target.value) })
                      }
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
                    <label>{t.financials.vendor}</label>
                    <input
                      className="input"
                      placeholder={tx(
                        'Femme de ménage, Orange, Lydec...',
                        'Cleaner, ISP, Utility...',
                        'عاملة نظافة، إنترنت، ماء وكهرباء...'
                      )}
                      value={expenseForm.vendor}
                      onChange={(e) => setExpenseForm({ ...expenseForm, vendor: e.target.value })}
                    />
                  </div>
                  <div className="form-field full">
                    <label>{tx('Notes (optionnel)', 'Notes (optional)', 'ملاحظات (اختياري)')}</label>
                    <input
                      className="input"
                      placeholder={tx('Détail rapide...', 'Short note...', 'ملاحظة سريعة...')}
                      value={expenseForm.notes}
                      onChange={(e) => setExpenseForm({ ...expenseForm, notes: e.target.value })}
                    />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setExpenseModalOpen(false)}>
                  {t.common.cancel}
                </button>
                <button type="submit" className="btn btn-primary" disabled={savingExpense}>
                  {savingExpense ? <Loader2 size={14} className="spin" /> : <CheckCircle2 size={14} />}
                  <span>
                    {savingExpense
                      ? tx('Ajout...', 'Saving...', 'جارٍ الحفظ...')
                      : t.common.save}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add / Edit Income or Airbnb Cancellation Refund Modal */}
      {incomeModalOpen && (
        <div
          className="modal-backdrop"
          onClick={() => {
            setIncomeModalOpen(false);
            setEditingIncomeId(null);
          }}
        >
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h2>
                  {editingIncomeId
                    ? tx(
                        'Modifier le remboursement / revenu',
                        'Edit Refund / Extra Income',
                        'تعديل الاسترداد / المدخول'
                      )
                    : tx(
                        'Ajouter un revenu / Remb. Airbnb',
                        'Add Refund / Extra Income',
                        'إضافة مدخول / استرداد Airbnb'
                      )}
                </h2>
                <div style={{ fontSize: 12.2, color: 'var(--text-muted)', marginTop: 2 }}>
                  {editingIncomeId
                    ? tx(
                        'Corrigez le client, le montant, la date, la référence ou le statut du versement.',
                        'Fix the guest name, amount, date, reference, or payout status.',
                        'عدّل اسم الضيف أو المبلغ أو التاريخ أو المرجع أو حالة الدفعة.'
                      )
                    : tx(
                        'Ajoutez un client ayant annulé et le montant versé par Airbnb (sans bloquer le calendrier).',
                        'Log a cancelled guest and the Airbnb payout (does not block dates).',
                        'سجّل ضيفًا ألغى حجزه والمبلغ المدفوع من Airbnb (دون حجز التواريخ في التقويم).'
                      )}
                </div>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => {
                  setIncomeModalOpen(false);
                  setEditingIncomeId(null);
                }}
                aria-label={t.common.close}
              >
                <X size={16} />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveIncome(e)}>
              <div className="modal-body">
                <div className="form-grid">
                  {!editingIncomeId && cancelledContracts.length > 0 && (
                    <div className="form-field full">
                      <label>
                        {tx(
                          'Pré-remplir depuis un contrat annulé (optionnel)',
                          'Prefill from cancelled contract (optional)',
                          'تعبئة تلقائية من عقد ملغى (اختياري)'
                        )}
                      </label>
                      <select
                        className="select"
                        value={selectedCancelledId}
                        onChange={(e) => handlePickCancelledContract(e.target.value)}
                      >
                        <option value="">
                          {tx(
                            '— Saisir un client manuellement —',
                            '— Enter guest manually —',
                            '— إدخال الضيف يدويًا —'
                          )}
                        </option>
                        {cancelledContracts.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.userName || tx('Voyageur', 'Guest', 'ضيف')} · {c.propertyName || '—'} ({'\u2066'}
                            {c.startDate || '—'}
                            {'\u2069'})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="form-field full">
                    <label>{tx('Logement concerné *', 'Apartment / Villa *', 'العقار المعني *')}</label>
                    <select
                      className="select"
                      required
                      value={incomeForm.propertyId}
                      onChange={(e) => setIncomeForm({ ...incomeForm, propertyId: e.target.value })}
                    >
                      {scopedProperties.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.city})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="form-field full">
                    <label>{tx('Nom du client *', 'Guest name *', 'اسم الضيف *')}</label>
                    <input
                      className="input"
                      required
                      placeholder={tx('Ex : Sophie Martin', 'e.g. Sophie Martin', 'مثال: Sophie Martin')}
                      value={incomeForm.guestName}
                      onChange={(e) => setIncomeForm({ ...incomeForm, guestName: e.target.value })}
                    />
                  </div>

                  <div className="form-field">
                    <label>{tx('Type de revenu', 'Income type', 'نوع المدخول')}</label>
                    <select
                      className="select"
                      value={incomeForm.source}
                      onChange={(e) => {
                        const nextSrc = e.target.value as ExtraIncomeSource;
                        setIncomeForm({
                          ...incomeForm,
                          source: nextSrc,
                          payoutStatus: editingIncomeId
                            ? incomeForm.payoutStatus
                            : getDefaultIncomePayoutStatus(nextSrc),
                        });
                      }}
                    >
                      {EXTRA_INCOME_SOURCES.map((src) => (
                        <option key={src} value={src}>
                          {getIncomeSourceLabel(src, lang)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="form-field">
                    <label>
                      {tx('Montant du versement (MAD) *', 'Payout amount (MAD) *', 'مبلغ الدفعة (د.م.) *')}
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      className="input"
                      required
                      placeholder={tx('Ex : 450.00', 'e.g. 450.00', 'مثال: 450.00')}
                      value={incomeForm.amountMad > 0 ? incomeForm.amountMad : ''}
                      onChange={(e) =>
                        setIncomeForm({ ...incomeForm, amountMad: Number(e.target.value) })
                      }
                    />
                  </div>

                  <div className="form-field full">
                    <label>{tx('Statut du versement', 'Payout status', 'حالة الدفعة')}</label>
                    <div className="segmented" style={{ width: '100%', display: 'grid', gridTemplateColumns: '1fr 1fr' }}>
                      <button
                        type="button"
                        className={incomeForm.payoutStatus === 'pending' ? 'active' : ''}
                        style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '7px 10px' }}
                        onClick={() => setIncomeForm({ ...incomeForm, payoutStatus: 'pending' })}
                      >
                        <Clock size={13} />
                        <span>{tx('En attente (Airbnb)', 'Pending payout', 'قيد الانتظار (Airbnb)')}</span>
                      </button>
                      <button
                        type="button"
                        className={incomeForm.payoutStatus === 'paid' ? 'active' : ''}
                        style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '7px 10px' }}
                        onClick={() => setIncomeForm({ ...incomeForm, payoutStatus: 'paid' })}
                      >
                        <CheckCircle2 size={13} />
                        <span>{tx('Reçu / Payé', 'Received / Paid', 'مُستلم / مدفوع')}</span>
                      </button>
                    </div>
                  </div>

                  <div className="form-field">
                    <label>{t.common.date} *</label>
                    <input
                      type="date"
                      className="input"
                      required
                      value={incomeForm.date}
                      onChange={(e) => setIncomeForm({ ...incomeForm, date: e.target.value })}
                    />
                  </div>

                  <div className="form-field">
                    <label>{tx('Réf. Airbnb (optionnel)', 'Airbnb Ref (optional)', 'مرجع Airbnb (اختياري)')}</label>
                    <input
                      className="input mono"
                      placeholder={tx('Ex : HM9XABC123', 'e.g. HM9XABC123', 'مثال: HM9XABC123')}
                      value={incomeForm.reference}
                      onChange={(e) => setIncomeForm({ ...incomeForm, reference: e.target.value })}
                    />
                  </div>

                  <div className="form-field full">
                    <label>{tx('Notes (optionnel)', 'Notes (optional)', 'ملاحظات (اختياري)')}</label>
                    <input
                      className="input"
                      placeholder={tx(
                        'Ex : Annulation 48h avant arrivée — 50% versé par Airbnb',
                        'e.g. Cancelled 48h before check-in — 50% Airbnb payout',
                        'مثال: إلغاء قبل 48 ساعة من الدخول — دفع 50% عبر Airbnb'
                      )}
                      value={incomeForm.notes}
                      onChange={(e) => setIncomeForm({ ...incomeForm, notes: e.target.value })}
                    />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setIncomeModalOpen(false);
                    setEditingIncomeId(null);
                  }}
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  style={{ background: '#059669', borderColor: '#059669' }}
                  disabled={savingIncome}
                >
                  {savingIncome ? <Loader2 size={14} className="spin" /> : <CheckCircle2 size={14} />}
                  <span>
                    {savingIncome
                      ? tx('Enregistrement...', 'Saving...', 'جارٍ الحفظ...')
                      : editingIncomeId
                        ? tx('Enregistrer la modification', 'Save changes', 'حفظ التعديلات')
                        : t.common.save}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Owner Transfer Modal (partial or full, from account or external) */}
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
                      `Virement à ${transferModal.ownerLabel}`,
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
                        {tx('Reste dû :', 'Remaining:', 'المتبقي المستحق:')}{' '}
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
            <form onSubmit={(e) => void handleSaveOwnerTransfer(e)}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="form-field">
                  <label>{tx('Montant transféré (MAD)', 'Amount transferred (MAD)', 'المبلغ المحوّل (د.م.)')}</label>
                  <input
                    type="number"
                    className="input num"
                    min={0.01}
                    step="any"
                    required
                    placeholder={tx('Ex. 300', 'e.g. 300', 'مثال: 300')}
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
                      disabled={activeWalletAccounts.length === 0}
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

                {!transferForm.isExternal && activeWalletAccounts.length > 0 ? (
                  <div className="form-field">
                    <label>{tx('Compte débité', 'Account to debit', 'الحساب المخصوم منه')}</label>
                    <select
                      className="input"
                      value={transferForm.accountId}
                      onChange={(e) => setTransferForm({ ...transferForm, accountId: e.target.value })}
                    >
                      {activeWalletAccounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.name} ({'\u2066'}{acc.currency}{'\u2069'})
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div className="mh-owner-ext-note">
                    {tx(
                      `Aucun compte dans Mon Argent ne sera débité — seul le solde restant dû à ${transferModal.ownerLabel} sera mis à jour.`,
                      `No account in My Money will be debited — only the remaining balance owed to ${transferModal.ownerLabel} will update.`,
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
                      placeholder={tx('Ex. Espèces, virement CIH...', 'e.g. Cash, bank transfer...', 'مثال: نقد، تحويل بنكي CIH...')}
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
                        : tx('Enregistrer le virement', 'Save transfer', 'حفظ التحويل')}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Official Quittance Modal */}
      {receiptTarget && (
        <ReceiptModal
          mode="receipt"
          payment={receiptTarget.payment}
          property={receiptTarget.property}
          tenant={receiptTarget.tenant}
          onClose={() => setReceiptTarget(null)}
        />
      )}

      {/* WhatsApp Reminder Modal */}
      {waTarget && (
        <WhatsAppModal
          payment={waTarget.payment}
          property={waTarget.property}
          tenant={waTarget.tenant}
          onClose={() => setWaTarget(null)}
        />
      )}
    </div>
  );
};
