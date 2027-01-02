import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpRight,
  Banknote,
  Briefcase,
  Building2,
  CalendarClock,
  Car,
  CheckCircle2,
  ChevronDown,
  Clock,
  CreditCard,
  Download,
  Eye,
  EyeOff,
  Gift,
  HeartPulse,
  Home,
  Landmark,
  Laptop,
  Layers,
  Loader2,
  MoreHorizontal,
  Pencil,
  PieChart,
  PiggyBank,
  Plane,
  Plus,
  Receipt,
  Repeat,
  RotateCcw,
  Search,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Target,
  Trash2,
  TrendingUp,
  Utensils,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import type {
  ClientContract,
  Currency,
  Language,
  MoneyAccount,
  MoneyAccountType,
  MoneyCategory,
  MoneyTransaction,
  MoneyTxStatus,
  MoneyTxType,
} from '../types';
import { useApp } from '../context/AppContext';
import { useConfirm } from '../context/confirmContext';
import { formatDate, formatMoney, formatMonthLabel } from '../utils/currency';
import { getContractNetPayout } from '../utils/contractMath';
import {
  computeAccountBalancesMad,
  computeAccountStats,
  computeInvestedCapitalMad,
  computeVirtualPocketsTotalMad,
} from '../utils/walletAccounts';
import { parseDecimalInput, sanitizeDecimalInput } from '../utils/numberInput';
import { WalletBillsSection } from './WalletBillsSection';
import { WalletGoalsSection } from './WalletGoalsSection';
import { CfoBriefCard } from './CfoBriefCard';

type WalletSubTab = 'overview' | 'categories' | 'transactions' | 'bills' | 'goals' | 'accounts' | 'budgets';

interface PersonalWalletPageProps {
  contracts?: ClientContract[];
  onOpenFinancials?: () => void;
  onOpenAssistant?: () => void;
  onOpenPockets?: () => void;
}

const ACCOUNT_TYPES: { id: MoneyAccountType; fr: string; en: string; ar: string }[] = [
  { id: 'bank', fr: 'Compte bancaire', en: 'Bank account', ar: 'حساب بنكي' },
  { id: 'cash', fr: 'Espèces / Cash', en: 'Cash wallet', ar: 'نقدًا / كاش' },
  { id: 'savings', fr: 'Épargne', en: 'Savings', ar: 'حساب ادّخار' },
  { id: 'card', fr: 'Carte bancaire', en: 'Card / Credit', ar: 'بطاقة بنكية' },
  { id: 'wallet', fr: 'Portefeuille en ligne', en: 'Digital wallet', ar: 'محفظة إلكترونية' },
  { id: 'investment', fr: 'Investissement', en: 'Investment', ar: 'استثمار' },
];

const ACCOUNT_COLORS = [
  '#FF385C',
  '#059669',
  '#2563EB',
  '#7C3AED',
  '#D97706',
  '#0F172A',
  '#0891B2',
  '#DB2777',
];

const CURRENCY_LIST: Currency[] = ['MAD', 'EUR', 'USD', 'GBP'];

const EXPENSE_CATEGORIES: MoneyCategory[] = [
  'housing',
  'groceries',
  'dining',
  'transport',
  'bills',
  'shopping',
  'health',
  'subscriptions',
  'taxes',
  'family',
  'travel',
  'business',
  'other',
];

const INCOME_CATEGORIES: MoneyCategory[] = [
  'marrakechhost',
  'salary',
  'freelance',
  'refund',
  'investment',
  'gift',
  'other',
];

const CATEGORY_META: Record<
  MoneyCategory,
  { fr: string; en: string; ar: string; color: string; bg: string }
> = {
  housing: { fr: 'Logement & Loyer', en: 'Housing & Rent', ar: 'السكن والإيجار', color: '#6366F1', bg: 'rgba(99,102,241,0.14)' },
  groceries: { fr: 'Courses & Alimentation', en: 'Groceries', ar: 'التسوّق والمواد الغذائية', color: '#10B981', bg: 'rgba(16,185,129,0.14)' },
  dining: { fr: 'Restaurants & Cafés', en: 'Dining & Cafés', ar: 'المطاعم والمقاهي', color: '#F59E0B', bg: 'rgba(245,158,11,0.14)' },
  transport: { fr: 'Transport & Essence', en: 'Transport & Fuel', ar: 'النقل والوقود', color: '#0EA5E9', bg: 'rgba(14,165,233,0.14)' },
  bills: { fr: 'Factures & Télécom', en: 'Bills & Telecom', ar: 'الفواتير والاتصالات', color: '#8B5CF6', bg: 'rgba(139,92,246,0.14)' },
  shopping: { fr: 'Shopping & Lifestyle', en: 'Shopping', ar: 'التسوّق والمشتريات', color: '#EC4899', bg: 'rgba(236,72,153,0.14)' },
  health: { fr: 'Santé & Sport', en: 'Health & Fitness', ar: 'الصحة والرياضة', color: '#EF4444', bg: 'rgba(239,68,68,0.14)' },
  subscriptions: { fr: 'Abonnements & SaaS', en: 'Subscriptions', ar: 'الاشتراكات والخدمات', color: '#14B8A6', bg: 'rgba(20,184,166,0.14)' },
  taxes: { fr: 'Impôts & Taxes', en: 'Taxes & Fees', ar: 'الضرائب والرسوم', color: '#64748B', bg: 'rgba(100,116,139,0.14)' },
  family: { fr: 'Famille & Cadeaux', en: 'Family & Gifts', ar: 'العائلة والهدايا', color: '#F43F5E', bg: 'rgba(244,63,94,0.14)' },
  travel: { fr: 'Voyages & Sorties', en: 'Travel & Leisure', ar: 'السفر والترفيه', color: '#2563EB', bg: 'rgba(37,99,235,0.14)' },
  business: { fr: 'Business / Pro', en: 'Business', ar: 'الأعمال والعمل', color: '#0F172A', bg: 'rgba(15,23,42,0.1)' },
  marrakechhost: { fr: 'Revenus MarrakechHost', en: 'MarrakechHost Payout', ar: 'مداخيل MarrakechHost', color: '#FF385C', bg: 'rgba(255,56,92,0.14)' },
  salary: { fr: 'Salaire / Honoraires', en: 'Salary / Income', ar: 'الراتب / الأتعاب', color: '#059669', bg: 'rgba(5,150,105,0.14)' },
  freelance: { fr: 'Freelance / Mission', en: 'Freelance', ar: 'عمل حر / مهام', color: '#0891B2', bg: 'rgba(8,145,178,0.14)' },
  refund: { fr: 'Remboursement', en: 'Refund', ar: 'استرداد', color: '#16A34A', bg: 'rgba(22,163,74,0.14)' },
  investment: { fr: 'Investissement / Div.', en: 'Investment', ar: 'استثمار / أرباح', color: '#7C3AED', bg: 'rgba(124,58,237,0.14)' },
  gift: { fr: 'Cadeau / Autre entrée', en: 'Gift / Bonus', ar: 'هدية / مدخول إضافي', color: '#D97706', bg: 'rgba(217,119,6,0.14)' },
  transfer: { fr: 'Virement interne', en: 'Transfer', ar: 'تحويل داخلي', color: '#4F46E5', bg: 'rgba(79,70,229,0.14)' },
  other: { fr: 'Autre', en: 'Other', ar: 'أخرى', color: '#64748B', bg: 'rgba(100,116,139,0.14)' },
};

function renderCategoryIcon(cat: MoneyCategory, size = 16) {
  switch (cat) {
    case 'housing':
      return <Home size={size} />;
    case 'groceries':
      return <ShoppingBag size={size} />;
    case 'dining':
      return <Utensils size={size} />;
    case 'transport':
      return <Car size={size} />;
    case 'bills':
      return <Zap size={size} />;
    case 'shopping':
      return <ShoppingBag size={size} />;
    case 'health':
      return <HeartPulse size={size} />;
    case 'subscriptions':
      return <Smartphone size={size} />;
    case 'taxes':
      return <Receipt size={size} />;
    case 'family':
      return <Gift size={size} />;
    case 'travel':
      return <Plane size={size} />;
    case 'business':
      return <Briefcase size={size} />;
    case 'marrakechhost':
      return <Building2 size={size} />;
    case 'salary':
      return <Banknote size={size} />;
    case 'freelance':
      return <Laptop size={size} />;
    case 'refund':
      return <RotateCcw size={size} />;
    case 'investment':
      return <TrendingUp size={size} />;
    case 'gift':
      return <Gift size={size} />;
    case 'transfer':
      return <ArrowLeftRight size={size} />;
    default:
      return <MoreHorizontal size={size} />;
  }
}

function renderAccountIcon(type: MoneyAccountType, size = 17) {
  switch (type) {
    case 'bank':
      return <Landmark size={size} />;
    case 'cash':
      return <Banknote size={size} />;
    case 'savings':
      return <PiggyBank size={size} />;
    case 'card':
      return <CreditCard size={size} />;
    case 'wallet':
      return <Wallet size={size} />;
    case 'investment':
      return <TrendingUp size={size} />;
  }
}

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function getRecentMonths(baseMonth: string, count = 6): string[] {
  const [y, m] = baseMonth.split('-').map(Number);
  const out: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(y, m - 1 - i, 1);
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }
  return out;
}

function formatShortMonth(ym: string, lang: Language): string {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, (m || 1) - 1, 1);
  const locale = lang === 'ar' ? 'ar-MA-u-nu-latn' : lang === 'fr' ? 'fr-FR' : 'en-US';
  return d.toLocaleDateString(locale, { month: 'short' }).replace('.', '');
}

function formatDayGroupLabel(iso: string, todayIso: string, lang: Language): string {
  if (iso === todayIso) return lang === 'ar' ? 'اليوم' : lang === 'fr' ? "Aujourd'hui" : 'Today';
  const [ty, tm, td] = todayIso.split('-').map(Number);
  const yest = new Date(Date.UTC(ty, tm - 1, td - 1)).toISOString().slice(0, 10);
  if (iso === yest) return lang === 'ar' ? 'أمس' : lang === 'fr' ? 'Hier' : 'Yesterday';
  return formatDate(iso, lang);
}

function formatNativeAmount(amount: number, currency: Currency, lang: Language): string {
  const locale = lang === 'ar' ? 'ar-MA-u-nu-latn' : lang === 'fr' ? 'fr-FR' : 'en-US';
  const formatted = new Intl.NumberFormat(locale, {
    minimumFractionDigits: Math.abs(amount) % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);
  if (currency === 'MAD') return lang === 'ar' ? `${formatted} د.م.` : `${formatted} DH`;
  if (currency === 'EUR') return lang === 'fr' ? `${formatted} €` : `€${formatted}`;
  if (currency === 'USD') return `$${formatted}`;
  return `£${formatted}`;
}

function convertBetweenCurrencies(
  amount: number,
  from: Currency,
  to: Currency,
  rates: Record<Currency, number>
): number {
  if (from === to) return amount;
  const fromRate = rates[from] > 0 ? rates[from] : 1;
  const toRate = rates[to] > 0 ? rates[to] : 1;
  const inMad = from === 'MAD' ? amount : amount / fromRate;
  return to === 'MAD' ? inMad : inMad * toRate;
}

function getInitialWalletSubTab(): WalletSubTab {
  const valid = new Set<WalletSubTab>(['overview', 'categories', 'transactions', 'bills', 'goals', 'accounts', 'budgets']);
  try {
    const fromUrl = new URLSearchParams(window.location.search).get('wtab');
    if (fromUrl && valid.has(fromUrl as WalletSubTab)) return fromUrl as WalletSubTab;
    const saved = sessionStorage.getItem('mh_wallet_subtab');
    if (saved && valid.has(saved as WalletSubTab)) return saved as WalletSubTab;
  } catch {
    // ignore
  }
  return 'overview';
}

export const PersonalWalletPage: React.FC<PersonalWalletPageProps> = ({
  contracts = [],
  onOpenFinancials,
  onOpenAssistant,
  onOpenPockets,
}) => {
  const {
    state,
    availableMonths,
    isBusy,
    addMoneyAccount,
    updateMoneyAccount,
    deleteMoneyAccount,
    addMoneyTransaction,
    updateMoneyTransaction,
    setMoneyTransactionStatus,
    deleteMoneyTransaction,
    setMoneyBudget,
  } = useApp();
  const confirm = useConfirm();
  const lang = state.language;
  const ar = lang === 'ar';
  const fr = lang === 'fr';
  const tx = (f: string, e: string, a: string) => (ar ? a : fr ? f : e);
  const catName = (cat: MoneyCategory) => {
    const m = CATEGORY_META[cat] || CATEGORY_META.other;
    return ar ? m.ar : fr ? m.fr : m.en;
  };
  const accTypeName = (type?: MoneyAccountType) => {
    const t = ACCOUNT_TYPES.find((x) => x.id === type);
    return t ? (ar ? t.ar : fr ? t.fr : t.en) : '';
  };
  const cur = state.currency;

  const rates: Record<Currency, number> = useMemo(
    () => ({
      MAD: 1,
      EUR: state.exchangeRates?.EUR || 1 / 10.85,
      USD: state.exchangeRates?.USD || 1 / 10.0,
      GBP: state.exchangeRates?.GBP || 1 / 12.75,
    }),
    [state.exchangeRates]
  );

  const [todayIso] = useState(() => getTodayIso());
  const thisMonth = todayIso.slice(0, 7);

  const [subTab, setSubTab] = useState<WalletSubTab>(() => getInitialWalletSubTab());
  const [safeOpen, setSafeOpen] = useState(false);
  const [includePendingInSafe, setIncludePendingInSafe] = useState(true);
  const [periodFilter, setPeriodFilter] = useState<string>(() => thisMonth);
  const [selectedAccountId, setSelectedAccountId] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | MoneyTxType>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | MoneyCategory>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | MoneyTxStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [donutMode, setDonutMode] = useState<'expense' | 'income'>('expense');
  const [catViewMode, setCatViewMode] = useState<'both' | 'income' | 'expense'>('both');
  const [expandedCats, setExpandedCats] = useState<Record<string, boolean>>({});
  const [hideBalances, setHideBalances] = useState<boolean>(() => {
    try {
      return localStorage.getItem('mh_wallet_privacy') === '1';
    } catch {
      return false;
    }
  });
  const [activeChartMonth, setActiveChartMonth] = useState<string | null>(null);

  // Account Modal
  const [accModalOpen, setAccModalOpen] = useState(false);
  const [editingAccId, setEditingAccId] = useState<string | null>(null);
  const [savingAcc, setSavingAcc] = useState(false);
  const [accForm, setAccForm] = useState({
    name: '',
    type: 'bank' as MoneyAccountType,
    currency: 'MAD' as Currency,
    initialBalance: '0',
    color: '#FF385C',
    lastFour: '',
    notes: '',
    isPayoutDefault: false,
    includeInTotal: true,
  });

  // Transaction Modal
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [editingTxId, setEditingTxId] = useState<string | null>(null);
  const [savingTx, setSavingTx] = useState(false);
  const [txForm, setTxForm] = useState(() => ({
    type: 'expense' as MoneyTxType,
    accountId: '',
    toAccountId: '',
    category: 'groceries' as MoneyCategory,
    sourceType: '' as '' | 'investment_out' | 'investment_in',
    title: '',
    amount: '',
    status: 'completed' as MoneyTxStatus,
    date: getTodayIso(),
    merchant: '',
    notes: '',
  }));

  // Budget Modal
  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [savingBudget, setSavingBudget] = useState(false);
  const [budgetForm, setBudgetForm] = useState({
    category: 'groceries' as MoneyCategory,
    limitMad: '',
  });

  // Sync subTab with URL & sessionStorage
  useEffect(() => {
    try {
      sessionStorage.setItem('mh_wallet_subtab', subTab);
      const url = new URL(window.location.href);
      if (subTab === 'overview') url.searchParams.delete('wtab');
      else url.searchParams.set('wtab', subTab);
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    } catch {
      // ignore
    }
  }, [subTab]);

  useEffect(() => {
    try {
      localStorage.setItem('mh_wallet_privacy', hideBalances ? '1' : '0');
    } catch {
      // ignore
    }
  }, [hideBalances]);

  const accounts = useMemo<MoneyAccount[]>(
    () => (Array.isArray(state.moneyAccounts) ? state.moneyAccounts : []),
    [state.moneyAccounts]
  );
  const activeAccounts = useMemo(() => accounts.filter((a) => !a.isArchived), [accounts]);
  const transactions = useMemo<MoneyTransaction[]>(
    () => (Array.isArray(state.moneyTransactions) ? state.moneyTransactions : []),
    [state.moneyTransactions]
  );
  const budgets = useMemo(
    () => (Array.isArray(state.moneyBudgets) ? state.moneyBudgets : []),
    [state.moneyBudgets]
  );

  const accountById = useMemo(() => {
    const map = new Map<string, MoneyAccount>();
    for (const a of accounts) map.set(a.id, a);
    return map;
  }, [accounts]);

  // Live double-entry balance calculation per account (shared with PocketsPage)
  const accountStats = useMemo(
    () => computeAccountStats(accounts, transactions, rates),
    [accounts, transactions, rates]
  );

  const goals = useMemo(() => (Array.isArray(state.moneyGoals) ? state.moneyGoals : []), [state.moneyGoals]);
  const virtualPocketsMad = useMemo(() => computeVirtualPocketsTotalMad(goals), [goals]);
  const investedCapitalMad = useMemo(() => computeInvestedCapitalMad(transactions), [transactions]);

  const includedAccounts = useMemo(
    () => activeAccounts.filter((a) => a.includeInTotal !== false),
    [activeAccounts]
  );
  const excludedCount = activeAccounts.length - includedAccounts.length;

  // Net worth across active included accounts + virtual Revolut-style pockets + deployed capital (MAD)
  const netWorthMad = useMemo(() => {
    let total = 0;
    for (const a of includedAccounts) {
      const st = accountStats.get(a.id);
      const bal = st ? st.completedBalance : a.initialBalance;
      total += convertBetweenCurrencies(bal, a.currency, 'MAD', rates);
    }
    return Math.round((total + virtualPocketsMad + investedCapitalMad) * 100) / 100;
  }, [includedAccounts, accountStats, rates, virtualPocketsMad, investedCapitalMad]);

  const totalPendingDeltaMad = useMemo(() => {
    let total = 0;
    for (const a of includedAccounts) {
      const st = accountStats.get(a.id);
      if (st && st.pendingDelta !== 0) {
        total += convertBetweenCurrencies(st.pendingDelta, a.currency, 'MAD', rates);
      }
    }
    return Math.round(total * 100) / 100;
  }, [includedAccounts, accountStats, rates]);

  // Exclude 100%-managed-for-other stays (e.g., Appartement cosy / Mon frère) and their
  // pass-through transfers from all Mon Argent reports, categories, charts, and lists,
  // while keeping raw `transactions` inside `computeAccountStats` so real bank balances stay exact.
  const managedOtherContractIds = useMemo(() => {
    const managedPropIds = new Set(
      state.properties
        .filter((p) => p.isManagedForOther && Number(p.ownerCommissionPct ?? 0) <= 0)
        .map((p) => p.id)
    );
    const ids = new Set<string>();
    if (managedPropIds.size === 0) return ids;
    for (const c of contracts) {
      if (managedPropIds.has(c.propertyId)) ids.add(c.id);
    }
    return ids;
  }, [state.properties, contracts]);

  const isOwnerSettlementTx = (tx: MoneyTransaction) =>
    tx.sourceType === 'owner_settlement_contract' ||
    tx.sourceType === 'owner_settlement_income' ||
    tx.sourceType === 'owner_transfer';

  const personalTransactions = useMemo(() => {
    return transactions.filter((tx) => {
      if (
        tx.sourceType === 'owner_settlement_contract' ||
        tx.sourceType === 'owner_settlement_income' ||
        tx.sourceType === 'owner_transfer'
      ) {
        return false;
      }
      if (tx.sourceType === 'contract_payout' && tx.sourceId && managedOtherContractIds.has(tx.sourceId)) {
        return false;
      }
      return true;
    });
  }, [transactions, managedOtherContractIds]);

  // Period options union
  const periodOptions = useMemo(() => {
    const set = new Set<string>([thisMonth, ...availableMonths]);
    for (const tx of personalTransactions) {
      if (tx.month) set.add(tx.month);
    }
    return [...set].filter(Boolean).sort((a, b) => b.localeCompare(a));
  }, [availableMonths, personalTransactions, thisMonth]);

  // Period + account scoped transactions for analytics
  const periodTransactions = useMemo(() => {
    return personalTransactions.filter((tx) => {
      if (periodFilter !== 'all' && tx.month !== periodFilter) return false;
      if (selectedAccountId !== 'all') {
        if (tx.accountId !== selectedAccountId && tx.toAccountId !== selectedAccountId) return false;
      }
      return true;
    });
  }, [personalTransactions, periodFilter, selectedAccountId]);

  const periodSummary = useMemo(() => {
    let incomeMad = 0;
    let expenseMad = 0;
    let pendingMad = 0;
    let transferCount = 0;
    for (const tx of periodTransactions) {
      if (tx.type === 'transfer') {
        transferCount += 1;
        continue;
      }
      if (isOwnerSettlementTx(tx)) continue;
      if (tx.type === 'income') {
        incomeMad += tx.amountMad || 0;
        if (tx.status === 'pending') pendingMad += tx.amountMad || 0;
      } else if (tx.type === 'expense') {
        expenseMad += tx.amountMad || 0;
        if (tx.status === 'pending') pendingMad -= tx.amountMad || 0;
      }
    }
    const netMad = incomeMad - expenseMad;
    const savingsRate = incomeMad > 0 ? Math.round((netMad / incomeMad) * 100) : 0;
    return {
      incomeMad: Math.round(incomeMad * 100) / 100,
      expenseMad: Math.round(expenseMad * 100) / 100,
      netMad: Math.round(netMad * 100) / 100,
      pendingMad: Math.round(pendingMad * 100) / 100,
      savingsRate,
      transferCount,
    };
  }, [periodTransactions]);

  // 6-month Cashflow Bar Chart series
  const cashflowSeries = useMemo(() => {
    const base = periodFilter === 'all' ? thisMonth : periodFilter;
    const months = getRecentMonths(base, 6);
    return months.map((m) => {
      let inc = 0;
      let exp = 0;
      for (const tx of personalTransactions) {
        if (tx.month !== m) continue;
        if (selectedAccountId !== 'all' && tx.accountId !== selectedAccountId) continue;
        if (isOwnerSettlementTx(tx)) continue;
        if (tx.type === 'income') inc += tx.amountMad || 0;
        if (tx.type === 'expense') exp += tx.amountMad || 0;
      }
      return {
        month: m,
        label: formatShortMonth(m, lang),
        incomeMad: Math.round(inc * 100) / 100,
        expenseMad: Math.round(exp * 100) / 100,
        netMad: Math.round((inc - exp) * 100) / 100,
      };
    });
  }, [periodFilter, thisMonth, personalTransactions, selectedAccountId, lang]);

  const chartMaxVal = useMemo(
    () => Math.max(100, ...cashflowSeries.flatMap((d) => [d.incomeMad, d.expenseMad])),
    [cashflowSeries]
  );

  // Grouped Category Breakdowns (Revenue & Expenses) with full line-item details
  const { incomeBreakdown, expenseBreakdown } = useMemo(() => {
    const build = (kind: 'income' | 'expense') => {
      const map = new Map<
        MoneyCategory,
        { amountMad: number; pendingMad: number; pendingCount: number; count: number; txs: MoneyTransaction[] }
      >();
      let total = 0;
      let txCount = 0;
      let totalPendingMad = 0;
      for (const tx of periodTransactions) {
        if (tx.type !== kind || isOwnerSettlementTx(tx)) continue;
        const curEntry = map.get(tx.category) || {
          amountMad: 0,
          pendingMad: 0,
          pendingCount: 0,
          count: 0,
          txs: [],
        };
        const amt = tx.amountMad || 0;
        curEntry.amountMad += amt;
        curEntry.count += 1;
        curEntry.txs.push(tx);
        if (tx.status === 'pending') {
          curEntry.pendingMad += amt;
          curEntry.pendingCount += 1;
          totalPendingMad += amt;
        }
        map.set(tx.category, curEntry);
        total += amt;
        txCount += 1;
      }
      const items = [...map.entries()]
        .map(([category, info]) => ({
          category,
          amountMad: Math.round(info.amountMad * 100) / 100,
          pendingMad: Math.round(info.pendingMad * 100) / 100,
          pendingCount: info.pendingCount,
          count: info.count,
          txs: [...info.txs].sort((a, b) => b.date.localeCompare(a.date) || (b.amountMad || 0) - (a.amountMad || 0)),
          pct: total > 0 ? Math.round((info.amountMad / total) * 100) : 0,
        }))
        .sort((a, b) => b.amountMad - a.amountMad);
      return {
        items,
        total: Math.round(total * 100) / 100,
        txCount,
        pendingMad: Math.round(totalPendingMad * 100) / 100,
      };
    };
    return {
      incomeBreakdown: build('income'),
      expenseBreakdown: build('expense'),
    };
  }, [periodTransactions]);

  const activeDonutBreakdown = donutMode === 'income' ? incomeBreakdown : expenseBreakdown;

  const toggleCatExpanded = (key: string) => {
    setExpandedCats((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const openCategoryDetails = (kind: 'income' | 'expense', category: MoneyCategory) => {
    setCatViewMode((prev) => (prev === 'both' || prev === kind ? prev : kind));
    setExpandedCats((prev) => ({ ...prev, [`${kind}:${category}`]: true }));
    setSubTab('categories');
  };

  // Top Merchants / Destinations ("where does my money go?")
  const topMerchants = useMemo(() => {
    const map = new Map<string, { amountMad: number; count: number; category: MoneyCategory }>();
    for (const tx of periodTransactions) {
      if (tx.type !== 'expense' || isOwnerSettlementTx(tx)) continue;
      const key = (tx.merchant || tx.title || '').trim();
      if (!key) continue;
      const existing = map.get(key) || { amountMad: 0, count: 0, category: tx.category };
      existing.amountMad += tx.amountMad || 0;
      existing.count += 1;
      map.set(key, existing);
    }
    return [...map.entries()]
      .map(([name, info]) => ({ name, ...info }))
      .sort((a, b) => b.amountMad - a.amountMad)
      .slice(0, 5);
  }, [periodTransactions]);

  // Filtered Transactions list (for Transactions tab)
  const filteredTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return periodTransactions
      .filter((tx) => (typeFilter === 'all' ? true : tx.type === typeFilter))
      .filter((tx) => (categoryFilter === 'all' ? true : tx.category === categoryFilter))
      .filter((tx) => (statusFilter === 'all' ? true : tx.status === statusFilter))
      .filter((txItem) => {
        if (!q) return true;
        const accName = accountById.get(txItem.accountId)?.name || '';
        const catMeta = CATEGORY_META[txItem.category];
        const catLabel = catMeta ? (ar ? catMeta.ar : fr ? catMeta.fr : catMeta.en) : txItem.category;
        return (
          txItem.title.toLowerCase().includes(q) ||
          (txItem.merchant || '').toLowerCase().includes(q) ||
          (txItem.notes || '').toLowerCase().includes(q) ||
          accName.toLowerCase().includes(q) ||
          catLabel.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [periodTransactions, typeFilter, categoryFilter, statusFilter, searchQuery, accountById, fr, ar]);

  // Grouped by date for smooth banking-app mobile view
  const groupedTransactions = useMemo(() => {
    const map = new Map<string, MoneyTransaction[]>();
    for (const txItem of filteredTransactions) {
      const arr = map.get(txItem.date) || [];
      arr.push(txItem);
      map.set(txItem.date, arr);
    }
    return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [filteredTransactions]);

  // MarrakechHost Business Payout Bridge (read-only live check, excludes pass-through signed contracts minus owner_transfers!)
  const businessBridge = useMemo(() => {
    const propById = new Map(state.properties.map((p) => [p.id, p]));
    const splitOwnerShare = (amount: number, propertyId: string) => {
      const p = propById.get(propertyId);
      if (!p?.isManagedForOther) return { hostShare: amount, ownerShare: 0, label: '' };
      const pct = Math.max(0, Math.min(100, Number(p.ownerCommissionPct ?? 0)));
      const hostShare = Math.round(amount * (pct / 100) * 100) / 100;
      const ownerShare = Math.round((amount - hostShare) * 100) / 100;
      return { hostShare, ownerShare, label: p.ownerLabel || (ar ? 'المالك' : fr ? 'Propriétaire' : 'Owner') };
    };
    const extraIncs = Array.isArray(state.extraIncomes) ? state.extraIncomes : [];
    const ownerTrans = Array.isArray(state.ownerTransfers) ? state.ownerTransfers : [];
    const signed = contracts.filter((c) => c.status === 'signed');
    let receivedMad = 0;
    let pendingMad = 0;
    const ownerReceivedByProp = new Map<string, { amount: number; label: string }>();
    const ownerSentByProp = new Map<string, number>();
    for (const trItem of ownerTrans) {
      ownerSentByProp.set(trItem.propertyId, (ownerSentByProp.get(trItem.propertyId) || 0) + (trItem.amountMad || 0));
    }
    for (const c of signed) {
      const net = getContractNetPayout(c);
      const { hostShare, ownerShare, label } = splitOwnerShare(net, c.propertyId);
      const isPaid =
        c.payoutStatus === 'paid' || (c.payoutStatus !== 'pending' && c.bookingSource !== 'airbnb');
      if (isPaid) {
        receivedMad += hostShare;
        if (ownerShare > 0) {
          const prev = ownerReceivedByProp.get(c.propertyId) || { amount: 0, label };
          ownerReceivedByProp.set(c.propertyId, { amount: prev.amount + ownerShare, label });
        }
      } else {
        pendingMad += hostShare;
      }
    }
    let ownerReservedMad = 0;
    const ownerLabels = new Set<string>();
    for (const [pid, info] of ownerReceivedByProp.entries()) {
      const sent = ownerSentByProp.get(pid) || 0;
      const rem = Math.max(0, info.amount - sent);
      if (rem > 0.01) {
        ownerReservedMad += rem;
        ownerLabels.add(info.label);
      }
    }
    for (const inc of extraIncs) {
      if (inc.payoutStatus === 'paid') receivedMad += inc.amountMad || 0;
      else pendingMad += inc.amountMad || 0;
    }
    return {
      receivedMad: Math.round(receivedMad * 100) / 100,
      pendingMad: Math.round(pendingMad * 100) / 100,
      ownerReservedMad: Math.round(ownerReservedMad * 100) / 100,
      ownerReservedLabel: [...ownerLabels].join(' / ') || (ar ? 'المالك' : fr ? 'tiers' : 'owner'),
    };
  }, [contracts, state.extraIncomes, state.ownerTransfers, state.properties, fr, ar]);

  const bills = useMemo(() => (Array.isArray(state.moneyBills) ? state.moneyBills : []), [state.moneyBills]);

  const accountBalanceMad = useMemo(
    () => computeAccountBalancesMad(activeAccounts, accountStats, rates),
    [activeAccounts, accountStats, rates]
  );

  // Average monthly net cashflow over last 3 months for Goal ETA calculation
  const avgMonthlySavingsMad = useMemo(() => {
    const recent3 = cashflowSeries.slice(-3);
    if (recent3.length === 0) return 0;
    const activeMonths = recent3.filter((m) => m.incomeMad > 0 || m.expenseMad > 0);
    if (activeMonths.length === 0) return 0;
    const total = activeMonths.reduce((s, m) => s + m.netMad, 0);
    return Math.round((total / activeMonths.length) * 100) / 100;
  }, [cashflowSeries]);

  // Idea #2: Safe-to-Spend & Real Cash Runway
  const safeToSpend = useMemo(() => {
    const liquidTypes = new Set<MoneyAccountType>(['bank', 'cash', 'card', 'wallet']);
    let liquidCashMad = 0;
    for (const acc of includedAccounts) {
      if (liquidTypes.has(acc.type)) {
        liquidCashMad += accountBalanceMad.get(acc.id) ?? 0;
      }
    }
    const pendingInMad = includePendingInSafe ? businessBridge.pendingMad : 0;
    const activeBills = bills.filter((b) => b.isActive);
    const billsNext30Mad = activeBills.reduce((sum, b) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(b.nextDueDate)) return sum;
      const days = Math.round(
        (new Date(`${b.nextDueDate}T00:00:00Z`).getTime() - new Date(`${todayIso}T00:00:00Z`).getTime()) /
          86_400_000
      );
      return days <= 30 ? sum + (b.amountMad || 0) : sum;
    }, 0);
    const monthlyBurnBills = activeBills.reduce((s, b) => {
      if (b.frequency === 'weekly') return s + (b.amountMad || 0) * (52 / 12);
      if (b.frequency === 'yearly') return s + (b.amountMad || 0) / 12;
      return s + (b.amountMad || 0);
    }, 0);
    // Use monthly burn (bills + avg last-3-mo expenses, fallback 1) for runway calculation
    const avgMonthlyExp = (() => {
      const m3 = cashflowSeries.slice(-3).filter((m) => m.expenseMad > 0);
      if (m3.length === 0) return 0;
      return m3.reduce((s, m) => s + m.expenseMad, 0) / m3.length;
    })();
    const effectiveBurn = Math.max(monthlyBurnBills, avgMonthlyExp);
    const totalAllActiveMad = includedAccounts.reduce((s, a) => s + (accountBalanceMad.get(a.id) ?? 0), 0);
    const runwayMonths = effectiveBurn > 100 ? Math.round((totalAllActiveMad / effectiveBurn) * 10) / 10 : null;
    const safeMad = Math.round((liquidCashMad + pendingInMad - billsNext30Mad) * 100) / 100;
    const urgentBillsCount = activeBills.filter((b) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(b.nextDueDate)) return false;
      const days = Math.round(
        (new Date(`${b.nextDueDate}T00:00:00Z`).getTime() - new Date(`${todayIso}T00:00:00Z`).getTime()) /
          86_400_000
      );
      return days <= 7;
    }).length;
    return {
      liquidCashMad: Math.round(liquidCashMad * 100) / 100,
      pendingInMad: Math.round(pendingInMad * 100) / 100,
      billsNext30Mad: Math.round(billsNext30Mad * 100) / 100,
      safeMad,
      runwayMonths,
      urgentBillsCount,
    };
  }, [includedAccounts, accountBalanceMad, includePendingInSafe, businessBridge.pendingMad, bills, todayIso, cashflowSeries]);

  // Budgets calculation (always monthly vs selected month or current month)
  const budgetMonth = periodFilter === 'all' ? thisMonth : periodFilter;
  const budgetRows = useMemo(() => {
    const spentMap = new Map<MoneyCategory, number>();
    for (const txItem of personalTransactions) {
      if (txItem.type !== 'expense' || txItem.month !== budgetMonth) continue;
      spentMap.set(txItem.category, (spentMap.get(txItem.category) || 0) + (txItem.amountMad || 0));
    }
    return budgets
      .map((b) => {
        const spentMad = Math.round((spentMap.get(b.category) || 0) * 100) / 100;
        const limitMad = b.monthlyLimitMad || 0;
        const pct = limitMad > 0 ? Math.round((spentMad / limitMad) * 100) : 0;
        return {
          ...b,
          spentMad,
          remainingMad: Math.round((limitMad - spentMad) * 100) / 100,
          pct,
        };
      })
      .sort((a, b) => b.pct - a.pct);
  }, [budgets, personalTransactions, budgetMonth]);

  const budgetTotals = useMemo(() => {
    const limit = budgetRows.reduce((s, r) => s + r.monthlyLimitMad, 0);
    const spent = budgetRows.reduce((s, r) => s + r.spentMad, 0);
    return {
      limit: Math.round(limit * 100) / 100,
      spent: Math.round(spent * 100) / 100,
      pct: limit > 0 ? Math.round((spent / limit) * 100) : 0,
    };
  }, [budgetRows]);

  const mask = (formatted: string) => (hideBalances ? '••••••' : formatted);
  const fmtMoney = (mad: number) => mask(formatMoney(mad, cur, lang));
  const fmtNative = (amount: number, accCur: Currency) => mask(formatNativeAmount(amount, accCur, lang));

  // Modal Openers
  const openCreateAccount = () => {
    setEditingAccId(null);
    setAccForm({
      name: '',
      type: 'bank',
      currency: 'MAD',
      initialBalance: '0',
      color: ACCOUNT_COLORS[accounts.length % ACCOUNT_COLORS.length],
      lastFour: '',
      notes: '',
      isPayoutDefault: activeAccounts.length === 0,
      includeInTotal: true,
    });
    setAccModalOpen(true);
  };

  const openEditAccount = (acc: MoneyAccount) => {
    setEditingAccId(acc.id);
    setAccForm({
      name: acc.name,
      type: acc.type,
      currency: acc.currency,
      initialBalance: String(acc.initialBalance ?? 0),
      color: acc.color || '#FF385C',
      lastFour: acc.lastFour || '',
      notes: acc.notes || '',
      isPayoutDefault: Boolean(acc.isPayoutDefault),
      includeInTotal: acc.includeInTotal !== false,
    });
    setAccModalOpen(true);
  };

  const openCreateTx = (
    txType: MoneyTxType,
    opts?: { accountId?: string; category?: MoneyCategory; sourceType?: '' | 'investment_out' | 'investment_in'; title?: string; amount?: string; merchant?: string }
  ) => {
    if (activeAccounts.length === 0) {
      openCreateAccount();
      return;
    }
    const defaultAccId =
      opts?.accountId ||
      (selectedAccountId !== 'all' ? selectedAccountId : activeAccounts[0]?.id || '');
    const otherAcc = activeAccounts.find((a) => a.id !== defaultAccId);
    const isCapital = opts?.sourceType === 'investment_out' || opts?.sourceType === 'investment_in';
    setEditingTxId(null);
    setTxForm({
      type: isCapital ? 'transfer' : txType,
      accountId: defaultAccId,
      toAccountId: !isCapital && txType === 'transfer' ? otherAcc?.id || '' : '',
      category:
        isCapital
          ? 'investment'
          : opts?.category ||
            (txType === 'income' ? 'marrakechhost' : txType === 'transfer' ? 'transfer' : 'groceries'),
      sourceType: opts?.sourceType || '',
      title: opts?.title || '',
      amount: opts?.amount || '',
      status: 'completed',
      date: getTodayIso(),
      merchant: opts?.merchant || '',
      notes: '',
    });
    setTxModalOpen(true);
  };

  const openEditTx = (txItem: MoneyTransaction) => {
    setEditingTxId(txItem.id);
    const capSrc =
      txItem.sourceType === 'investment_out' || txItem.sourceType === 'investment_in'
        ? txItem.sourceType
        : '';
    setTxForm({
      type: txItem.type,
      accountId: txItem.accountId,
      toAccountId: txItem.toAccountId || '',
      category: txItem.category,
      sourceType: capSrc,
      title: txItem.title,
      amount: String(txItem.amount),
      status: txItem.status,
      date: txItem.date,
      merchant: txItem.merchant || '',
      notes: txItem.notes || '',
    });
    setTxModalOpen(true);
  };

  const openBudgetModal = (cat?: MoneyCategory) => {
    const existing = cat ? budgets.find((b) => b.category === cat) : undefined;
    setBudgetForm({
      category: cat || 'groceries',
      limitMad: existing ? String(existing.monthlyLimitMad) : '',
    });
    setBudgetModalOpen(true);
  };

  // Submit handlers
  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accForm.name.trim()) return;
    const initBal = Number(accForm.initialBalance || 0);
    if (!Number.isFinite(initBal)) return;
    setSavingAcc(true);
    try {
      const payload = {
        name: accForm.name.trim(),
        type: accForm.type,
        currency: accForm.currency,
        initialBalance: Math.round(initBal * 100) / 100,
        color: accForm.color,
        lastFour: accForm.lastFour.trim().slice(0, 8),
        notes: accForm.notes.trim(),
        isPayoutDefault: accForm.isPayoutDefault,
        includeInTotal: accForm.includeInTotal,
      };
      const ok = editingAccId
        ? await updateMoneyAccount(editingAccId, payload)
        : await addMoneyAccount(payload);
      if (ok) {
        setAccModalOpen(false);
        setEditingAccId(null);
      }
    } finally {
      setSavingAcc(false);
    }
  };

  const handleDeleteAccount = async (acc: MoneyAccount) => {
    const st = accountStats.get(acc.id);
    const ok = await confirm({
      tone: 'danger',
      badge: tx('Suppression', 'Delete', 'حذف'),
      title: tx(`Supprimer « ${acc.name} » ?`, `Delete "${acc.name}"?`, `حذف الحساب «${acc.name}»؟`),
      description: tx(
        `Ce compte${st?.txCount ? ` et ses ${st.txCount} transaction(s) liée(s)` : ''} seront définitivement supprimés.`,
        `This account${st?.txCount ? ` and its ${st.txCount} linked transaction(s)` : ''} will be permanently deleted.`,
        `سيتم حذف هذا الحساب${st?.txCount ? ` و${st.txCount} معاملة مرتبطة به` : ''} نهائيًا.`
      ),
      confirmLabel: tx('Supprimer', 'Delete', 'حذف'),
      cancelLabel: tx('Annuler', 'Cancel', 'إلغاء'),
    });
    if (!ok) return;
    const done = await deleteMoneyAccount(acc.id);
    if (done && selectedAccountId === acc.id) setSelectedAccountId('all');
  };

  const handleSaveTx = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawAmt = parseDecimalInput(txForm.amount);
    if (!txForm.accountId || !Number.isFinite(rawAmt) || rawAmt <= 0) return;
    const isCapital =
      txForm.type === 'transfer' &&
      (txForm.sourceType === 'investment_out' || txForm.sourceType === 'investment_in');
    if (
      txForm.type === 'transfer' &&
      !isCapital &&
      (!txForm.toAccountId || txForm.toAccountId === txForm.accountId)
    ) {
      return;
    }
    const finalTitle =
      txForm.title.trim() ||
      (isCapital
        ? txForm.sourceType === 'investment_in'
          ? tx('Retour capital Change', 'Exchange capital return', 'استرجاع رأس مال الصرف')
          : tx('Capital Change', 'Exchange capital', 'رأس مال الصرف')
        : txForm.type === 'transfer'
          ? tx('Virement interne', 'Internal transfer', 'تحويل داخلي')
          : catName(txForm.category));

    setSavingTx(true);
    try {
      const payload = {
        type: txForm.type,
        accountId: txForm.accountId,
        toAccountId: txForm.type === 'transfer' && !isCapital ? txForm.toAccountId : null,
        category: isCapital
          ? ('investment' as MoneyCategory)
          : txForm.type === 'transfer'
            ? ('transfer' as MoneyCategory)
            : txForm.category,
        sourceType: isCapital ? txForm.sourceType : '',
        title: finalTitle,
        amount: Math.round(rawAmt * 100) / 100,
        status: txForm.status,
        date: txForm.date,
        month: txForm.date.slice(0, 7),
        merchant: txForm.merchant.trim(),
        notes: txForm.notes.trim(),
      };
      const ok = editingTxId
        ? await updateMoneyTransaction(editingTxId, payload)
        : await addMoneyTransaction(payload);
      if (ok) {
        setTxModalOpen(false);
        setEditingTxId(null);
      }
    } finally {
      setSavingTx(false);
    }
  };

  const handleDeleteTx = async (txItem: MoneyTransaction) => {
    const ok = await confirm({
      tone: 'danger',
      badge: tx('Suppression', 'Delete', 'حذف'),
      title: tx('Supprimer cette transaction ?', 'Delete this transaction?', 'حذف هذه المعاملة؟'),
      description: tx(
        `« ${txItem.title} » (${formatNativeAmount(txItem.amount, txItem.currency, lang)}) sera retirée et les soldes seront recalculés.`,
        `"${txItem.title}" (${formatNativeAmount(txItem.amount, txItem.currency, lang)}) will be removed and balances recalculated.`,
        `ستُحذف «${txItem.title}» (${formatNativeAmount(txItem.amount, txItem.currency, lang)}) وتُعاد تسوية الأرصدة.`
      ),
      confirmLabel: tx('Supprimer', 'Delete', 'حذف'),
      cancelLabel: tx('Annuler', 'Cancel', 'إلغاء'),
    });
    if (!ok) return;
    await deleteMoneyTransaction(txItem.id);
  };

  const handleSaveBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    const limit = Number(budgetForm.limitMad || 0);
    if (!Number.isFinite(limit) || limit < 0) return;
    setSavingBudget(true);
    try {
      const ok = await setMoneyBudget(budgetForm.category, Math.round(limit * 100) / 100);
      if (ok) setBudgetModalOpen(false);
    } finally {
      setSavingBudget(false);
    }
  };

  const handleExportCsv = () => {
    const header = [
      tx('Date', 'Date', 'التاريخ'),
      tx('Type', 'Type', 'النوع'),
      tx('Titre', 'Title', 'العنوان'),
      tx('Catégorie', 'Category', 'الفئة'),
      tx('Compte', 'Account', 'الحساب'),
      tx('Vers', 'To', 'إلى'),
      tx('Bénéficiaire', 'Merchant', 'المستفيد'),
      tx('Montant', 'Amount', 'المبلغ'),
      tx('Devise', 'Currency', 'العملة'),
      'MAD',
      tx('Statut', 'Status', 'الحالة'),
      tx('Notes', 'Notes', 'ملاحظات'),
    ];
    const escape = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [
      header.map(escape).join(','),
      ...filteredTransactions.map((txItem) => {
        const src = accountById.get(txItem.accountId)?.name || '';
        const dst = txItem.toAccountId ? accountById.get(txItem.toAccountId)?.name || '' : '';
        const catLabel = catName(txItem.category);
        return [
          txItem.date,
          txItem.type,
          txItem.title,
          catLabel,
          src,
          dst,
          txItem.merchant || '',
          txItem.type === 'expense' ? -txItem.amount : txItem.amount,
          txItem.currency,
          txItem.type === 'expense' ? -txItem.amountMad : txItem.amountMad,
          txItem.status,
          txItem.notes || '',
        ]
          .map(escape)
          .join(',');
      }),
    ];
    const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mon-argent-${periodFilter}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Donut SVG segments (switches smoothly between Expenses and Revenue)
  const donutSegments = useMemo(() => {
    const r = 56;
    const circ = 2 * Math.PI * r;
    const items = activeDonutBreakdown.items.slice(0, 7);
    const total = activeDonutBreakdown.total || 1;
    let offset = 0;
    return items.map((item) => {
      const frac = item.amountMad / total;
      const len = Math.max(0, frac * circ);
      const seg = {
        ...item,
        r,
        circ,
        dashArray: `${len} ${Math.max(0, circ - len)}`,
        dashOffset: -offset,
      };
      offset += len;
      return seg;
    });
  }, [activeDonutBreakdown]);

  const renderCategoryPanel = (kind: 'income' | 'expense') => {
    const isIncome = kind === 'income';
    const data = isIncome ? incomeBreakdown : expenseBreakdown;
    const sign = isIncome ? '+' : '-';
    const accentColor = isIncome ? '#059669' : '#e11d48';

    return (
      <section
        className="card mw-cat-panel"
        aria-label={isIncome
          ? tx('Revenus par catégorie', 'Revenue by category', 'المداخيل حسب الفئة')
          : tx('Dépenses par catégorie', 'Expenses by category', 'المصاريف حسب الفئة')}
      >
        <div className="mw-cat-panel-head">
          <div className="mw-cat-panel-title">
            <span className={`mw-cat-panel-ico ${kind}`} aria-hidden="true">
              {isIncome ? <ArrowDownLeft size={17} /> : <ArrowUpRight size={17} />}
            </span>
            <div style={{ minWidth: 0 }}>
              <strong>
                {isIncome
                  ? tx('Revenus par catégorie', 'Revenue by category', 'المداخيل حسب الفئة')
                  : tx('Dépenses par catégorie', 'Expenses by category', 'المصاريف حسب الفئة')}
              </strong>
              <small>
                <span className="num">{data.items.length}</span> {tx('cat.', 'cat.', 'فئة')} · <span className="num">{data.txCount}</span> {tx('op.', 'tx', 'معاملة')}
                {data.pendingMad > 0
                  ? ar
                    ? <> · <span className="num">{fmtMoney(data.pendingMad)}</span> قيد الانتظار</>
                    : fr
                      ? ` · ${fmtMoney(data.pendingMad)} en attente`
                      : ` · ${fmtMoney(data.pendingMad)} pending`
                  : ''}
              </small>
            </div>
          </div>
          <div className="mw-cat-panel-right">
            <strong className={`mw-cat-panel-total num ${kind}`}>
              {data.total > 0 ? `${sign}${fmtMoney(data.total)}` : fmtMoney(0)}
            </strong>
            <button
              type="button"
              className="mh-ct-ico-btn"
              onClick={() => openCreateTx(kind)}
              title={isIncome ? tx('Ajouter un revenu', 'Add revenue', 'إضافة مدخول') : tx('Ajouter une dépense', 'Add expense', 'إضافة مصروف')}
              aria-label={isIncome ? tx('Ajouter un revenu', 'Add revenue', 'إضافة مدخول') : tx('Ajouter une dépense', 'Add expense', 'إضافة مصروف')}
            >
              <Plus size={14} />
            </button>
          </div>
        </div>

        {data.items.length === 0 ? (
          <div className="mw-empty-mini">
            <p>
              {isIncome
                ? tx('Aucun revenu enregistré sur cette période.', 'No revenue recorded for this period.', 'لا توجد مداخيل مسجّلة في هذه الفترة.')
                : tx('Aucune dépense enregistrée sur cette période.', 'No expenses recorded for this period.', 'لا توجد مصاريف مسجّلة في هذه الفترة.')}
            </p>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => openCreateTx(kind)}>
              <Plus size={13} />
              <span>{isIncome ? tx('Ajouter un revenu', 'Add revenue', 'إضافة مدخول') : tx('Ajouter une dépense', 'Add expense', 'إضافة مصروف')}</span>
            </button>
          </div>
        ) : (
          <>
            <div className="mw-cat-stackwrap" aria-hidden="true">
              <div className="mw-cat-stackbar">
                {data.items.map((item) => {
                  const meta = CATEGORY_META[item.category] || CATEGORY_META.other;
                  const share = data.total > 0 ? (item.amountMad / data.total) * 100 : 0;
                  return (
                    <span
                      key={item.category}
                      className="mw-cat-stackseg"
                      style={{ width: `${Math.max(1.5, share)}%`, background: meta.color }}
                      title={`${catName(item.category)}: ${fmtMoney(item.amountMad)} (${item.pct}%)`}
                    />
                  );
                })}
              </div>
            </div>

            <div className="mw-cat-acc-list">
              {data.items.map((item) => {
                const meta = CATEGORY_META[item.category] || CATEGORY_META.other;
                const key = `${kind}:${item.category}`;
                const isOpen = Boolean(expandedCats[key]);
                return (
                  <div key={key} className={`mw-cat-acc ${isOpen ? 'open' : ''}`}>
                    <button
                      type="button"
                      className="mw-cat-acc-head"
                      aria-expanded={isOpen}
                      onClick={() => toggleCatExpanded(key)}
                    >
                      <span className="mw-cat-ico" style={{ background: meta.bg, color: meta.color }}>
                        {renderCategoryIcon(item.category, 15)}
                      </span>
                      <div className="mw-cat-acc-mid">
                        <div className="mw-cat-acc-line">
                          <span className="mw-cat-acc-name">{catName(item.category)}</span>
                          <span className="mw-cat-acc-count">
                            <span className="num">{item.count}</span> {tx('op.', 'tx', 'معاملة')}
                          </span>
                          {item.pendingCount > 0 && (
                            <span className="mw-cat-acc-pend num">
                              <Clock size={10} />
                              {item.pendingCount}
                            </span>
                          )}
                        </div>
                        <div className="mw-cat-bar-bg">
                          <span
                            className="mw-cat-bar-fill"
                            style={{ width: `${Math.max(4, item.pct)}%`, background: meta.color }}
                          />
                        </div>
                      </div>
                      <div className="mw-cat-acc-right">
                        <div className="mw-cat-acc-amt">
                          <strong className="num" style={{ color: accentColor }}>
                            {sign}{fmtMoney(item.amountMad)}
                          </strong>
                          <span className="num">{item.pct}%</span>
                        </div>
                        <ChevronDown size={15} className="mw-cat-chev" />
                      </div>
                    </button>

                    {isOpen && (
                      <div className="mw-cat-acc-body">
                        {item.txs.map((txItem) => {
                          const accName = accountById.get(txItem.accountId)?.name || '';
                          const isAuto = Boolean(txItem.sourceType);
                          const hasForeign = txItem.currency !== 'MAD';
                          return (
                            <div key={txItem.id} className="mw-cat-tx-row">
                              <div className="mw-cat-tx-main">
                                <div className="mw-cat-tx-title">{txItem.title}</div>
                                <div className="mw-cat-tx-meta">
                                  <span className="num">{formatDate(txItem.date, lang)}</span>
                                  {accName && <span className="mw-cat-tx-tag">{accName}</span>}
                                  {txItem.merchant && txItem.merchant !== txItem.title && (
                                    <span>· {txItem.merchant}</span>
                                  )}
                                  {txItem.status === 'pending' && (
                                    <span className="mw-cat-tx-tag pending">
                                      {tx('En attente', 'Pending', 'قيد الانتظار')}
                                    </span>
                                  )}
                                  {isAuto && (
                                    <span className="mw-cat-tx-tag auto">{tx('Auto', 'Auto', 'تلقائي')}</span>
                                  )}
                                </div>
                              </div>
                              <div className="mw-cat-tx-right">
                                <div className="mw-cat-tx-amt">
                                  <strong className="num" style={{ color: accentColor }}>
                                    {hideBalances
                                      ? '••••'
                                      : `${sign}${hasForeign ? formatNativeAmount(txItem.amount, txItem.currency, lang) : fmtMoney(txItem.amountMad)}`}
                                  </strong>
                                  {hasForeign && !hideBalances && (
                                    <small className="num">≈ {fmtMoney(txItem.amountMad)}</small>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  className="mh-ct-ico-btn"
                                  style={{ width: 28, height: 28, borderRadius: 8 }}
                                  onClick={() => openEditTx(txItem)}
                                  title={tx('Modifier', 'Edit', 'تعديل')}
                                  aria-label={tx('Modifier', 'Edit', 'تعديل')}
                                >
                                  <Pencil size={12} />
                                </button>
                              </div>
                            </div>
                          );
                        })}

                        <div className="mw-cat-acc-foot">
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => openCreateTx(kind, { category: item.category })}
                          >
                            <Plus size={12} />
                            <span>{tx('Ajouter ici', 'Add here', 'إضافة هنا')}</span>
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => {
                              setTypeFilter(kind);
                              setCategoryFilter(item.category);
                              setSubTab('transactions');
                            }}
                          >
                            <span>{tx('Voir dans Transactions', 'View in Activity', 'عرض في المعاملات')}</span>
                            <ArrowRight size={12} className="rtl-flip" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>
    );
  };

  const txModalAccount = accountById.get(txForm.accountId);
  const txModalCurrency: Currency = txModalAccount?.currency || 'MAD';
  const txModalMadPreview = useMemo(() => {
    const amt = parseDecimalInput(txForm.amount);
    if (!Number.isFinite(amt) || amt <= 0 || txModalCurrency === 'MAD') return null;
    return Math.round(convertBetweenCurrencies(amt, txModalCurrency, 'MAD', rates) * 100) / 100;
  }, [txForm.amount, txModalCurrency, rates]);

  const displayedAccounts = showArchived ? accounts : activeAccounts;

  return (
    <div className="mw-page">
      {/* Luxury Obsidian-Coral Net Worth Hero (Revolut / Mercury Style) */}
      <section className="mw-hero">
        <div className="mw-hero-glow" aria-hidden="true" />
        <div className="mw-hero-grid-tex" aria-hidden="true" />

        {/* Single balanced top bar: Brand eyebrow + compact period & privacy controls */}
        <div className="mw-hero-top">
          <div className="mw-hero-eyebrow">
            <span className="mw-hero-live-dot" aria-hidden="true" />
            <span>{tx('MON ARGENT', 'MY WALLET', 'أموالي')}</span>
          </div>

          <div className="mw-hero-controls">
            <select
              className="mw-hero-select"
              value={periodFilter}
              onChange={(e) => setPeriodFilter(e.target.value)}
              aria-label={tx('Période', 'Period', 'الفترة')}
            >
              <option value="all">{tx('Tout', 'All', 'الكل')}</option>
              {periodOptions.map((m) => (
                <option key={m} value={m}>
                  {formatMonthLabel(m, lang)}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="mw-eye-btn"
              onClick={() => setHideBalances((v) => !v)}
              aria-label={hideBalances ? tx('Afficher les montants', 'Show balances', 'إظهار الأرصدة') : tx('Masquer les montants', 'Hide balances', 'إخفاء الأرصدة')}
              title={hideBalances ? tx('Afficher', 'Show', 'إظهار') : tx('Masquer', 'Hide', 'إخفاء')}
            >
              {hideBalances ? <Eye size={15} /> : <EyeOff size={15} />}
            </button>
          </div>
        </div>

        {/* Centerpiece Net Worth Stage */}
        <div className="mw-hero-stage">
          {hideBalances ? (
            <h1 className="mw-hero-balance num">••••••</h1>
          ) : (() => {
            const full = formatMoney(netWorthMad, cur, lang);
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
            <span className="mw-hero-meta-chip">
              <Wallet size={11} />
              {excludedCount > 0 ? (
                ar ? (
                  <><span className="num">{includedAccounts.length}/{activeAccounts.length}</span> حسابات مُدرَجة</>
                ) : fr ? (
                  `${includedAccounts.length}/${activeAccounts.length} comptes inclus`
                ) : (
                  `${includedAccounts.length}/${activeAccounts.length} included`
                )
              ) : ar ? (
                <><span className="num">{activeAccounts.length}</span> {activeAccounts.length === 1 ? 'حساب نشط' : 'حسابات نشطة'}</>
              ) : (
                `${activeAccounts.length} ${
                  fr
                    ? activeAccounts.length > 1
                      ? 'comptes actifs'
                      : 'compte actif'
                    : activeAccounts.length > 1
                      ? 'active accounts'
                      : 'active account'
                }`
              )}
            </span>
            {totalPendingDeltaMad !== 0 && (
              <span className="mw-hero-pending">
                <Clock size={11} />
                <span className="num">
                  {totalPendingDeltaMad > 0 ? '+' : ''}
                  {fmtMoney(totalPendingDeltaMad)}
                </span>{' '}
                {tx('en attente', 'pending', 'قيد الانتظار')}
              </span>
            )}
            {virtualPocketsMad > 0 && (
              <button
                type="button"
                className="mh-fin-pill neutral mh-res-chip-btn"
                onClick={() => (onOpenPockets ? onOpenPockets() : setSubTab('goals'))}
              >
                <Target size={11} />
                {ar ? (
                  <>منها <span className="num">{fmtMoney(virtualPocketsMad)}</span> حصّالات</>
                ) : fr ? (
                  `dont ${fmtMoney(virtualPocketsMad)} pockets`
                ) : (
                  `incl. ${fmtMoney(virtualPocketsMad)} pockets`
                )}
              </button>
            )}
            {investedCapitalMad > 0 && (
              <button
                type="button"
                className="mh-fin-pill neutral mh-res-chip-btn"
                onClick={() => {
                  setCategoryFilter('investment');
                  setTypeFilter('all');
                  setSubTab('transactions');
                }}
              >
                <Briefcase size={11} />
                {ar ? (
                  <>منها <span className="num">{fmtMoney(investedCapitalMad)}</span> رأس مال</>
                ) : fr ? (
                  `dont ${fmtMoney(investedCapitalMad)} capital`
                ) : (
                  `incl. ${fmtMoney(investedCapitalMad)} capital`
                )}
              </button>
            )}
          </div>

          {/* Slim Cashflow Ratio Bar */}
          {(() => {
            const totalFlow = periodSummary.incomeMad + periodSummary.expenseMad;
            const incPct = totalFlow > 0 ? Math.round((periodSummary.incomeMad / totalFlow) * 100) : 0;
            const expPct = totalFlow > 0 ? 100 - incPct : 0;
            return (
              <div className="mw-hero-flowbar" aria-hidden="true">
                {totalFlow > 0 ? (
                  <>
                    <span className="mw-flow-inc" style={{ width: `${incPct}%` }} />
                    <span className="mw-flow-exp" style={{ width: `${expPct}%` }} />
                  </>
                ) : (
                  <span className="mw-flow-idle" />
                )}
              </div>
            );
          })()}
        </div>

        {/* Unified 3-Column Glass Telemetry Strip (never wraps 2+1!) */}
        <div className="mw-hero-kpis">
          <div className="mw-hero-kpi">
            <span className="mw-hero-kpi-lbl">
              <ArrowDownLeft size={12} style={{ color: '#34d399' }} />
              {tx('Revenus', 'Income', 'المداخيل')}
            </span>
            <strong className="num" style={{ color: periodSummary.incomeMad > 0 ? '#6ee7b7' : 'rgba(248,250,252,0.72)' }}>
              {periodSummary.incomeMad > 0 ? `+${fmtMoney(periodSummary.incomeMad)}` : fmtMoney(0)}
            </strong>
          </div>
          <div className="mw-hero-kpi">
            <span className="mw-hero-kpi-lbl">
              <ArrowUpRight size={12} style={{ color: '#fb7185' }} />
              {tx('Dépenses', 'Expenses', 'المصاريف')}
            </span>
            <strong className="num" style={{ color: periodSummary.expenseMad > 0 ? '#fda4af' : 'rgba(248,250,252,0.72)' }}>
              {periodSummary.expenseMad > 0 ? `-${fmtMoney(periodSummary.expenseMad)}` : fmtMoney(0)}
            </strong>
          </div>
          <div className="mw-hero-kpi">
            <span className="mw-hero-kpi-lbl">
              <TrendingUp size={12} style={{ color: periodSummary.netMad >= 0 ? '#60a5fa' : '#fbbf24' }} />
              {tx('Net', 'Net', 'الصافي')}
            </span>
            <strong className="num">
              {periodSummary.netMad > 0 ? '+' : ''}
              {fmtMoney(periodSummary.netMad)}
              {periodSummary.incomeMad > 0 && (
                <em className={`mw-rate-pill ${periodSummary.savingsRate >= 0 ? 'pos' : 'neg'}`}>
                  {periodSummary.savingsRate}%
                </em>
              )}
            </strong>
          </div>
        </div>

        {/* Symmetrical 4-Action Dock (Revolut Icon Tiles on Mobile, Sleek Pills on Desktop) */}
        <div className="mw-hero-actions">
          <button
            id="btn-wallet-expense"
            type="button"
            className="mw-act-btn expense"
            onClick={() => openCreateTx('expense')}
          >
            <span className="mw-act-ico"><ArrowUpRight size={16} /></span>
            <span>{tx('Dépense', 'Expense', 'مصروف')}</span>
          </button>
          <button
            id="btn-wallet-income"
            type="button"
            className="mw-act-btn income"
            onClick={() => openCreateTx('income')}
          >
            <span className="mw-act-ico"><ArrowDownLeft size={16} /></span>
            <span>{tx('Revenu', 'Income', 'مدخول')}</span>
          </button>
          <button
            id="btn-wallet-transfer"
            type="button"
            className="mw-act-btn ghost"
            onClick={() => openCreateTx('transfer')}
            disabled={activeAccounts.length < 2}
            title={
              activeAccounts.length < 2
                ? tx('Ajoutez au moins 2 comptes pour transférer', 'Add at least 2 accounts to transfer', 'أضف حسابين على الأقل لإجراء تحويل')
                : undefined
            }
          >
            <span className="mw-act-ico"><ArrowLeftRight size={15} /></span>
            <span>{tx('Transfert', 'Transfer', 'تحويل')}</span>
          </button>
          <button
            id="btn-wallet-account"
            type="button"
            className="mw-act-btn ghost"
            onClick={openCreateAccount}
          >
            <span className="mw-act-ico"><Plus size={16} /></span>
            <span>{tx('Compte', 'Account', 'حساب')}</span>
          </button>
        </div>
      </section>

      {/* Horizontal Swipeable Account Cards Strip */}
      <section className="mw-acc-strip" aria-label={tx('Mes comptes', 'My accounts', 'حساباتي')}>
        {activeAccounts.map((acc) => {
          const st = accountStats.get(acc.id);
          const bal = st ? st.completedBalance : acc.initialBalance;
          const pending = st ? st.pendingDelta : 0;
          const selected = selectedAccountId === acc.id;
          return (
            <button
              key={acc.id}
              type="button"
              className={`mw-acc-card ${selected ? 'selected' : ''}`}
              style={{ ['--acc-color' as string]: acc.color || '#FF385C' }}
              onClick={() => setSelectedAccountId((prev) => (prev === acc.id ? 'all' : acc.id))}
            >
              <div className="mw-acc-card-top">
                <span className="mw-acc-icon" style={{ background: `${acc.color}1c`, color: acc.color }}>
                  {renderAccountIcon(acc.type, 16)}
                </span>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  {acc.isPayoutDefault && (
                    <span className="mw-payout-badge" title={tx('Reçoit les versements Airbnb & réservations', 'Receives Airbnb & reservation payouts', 'يستقبل تحويلات Airbnb والحجوزات')}>
                      Airbnb
                    </span>
                  )}
                  {acc.includeInTotal === false && (
                    <span className="mw-excluded-badge" title={tx('Exclu du solde total', 'Excluded from total balance', 'مستثنى من الرصيد الإجمالي')}>
                      <EyeOff size={9} />
                      <span>{tx('Hors total', 'Excluded', 'خارج الإجمالي')}</span>
                    </span>
                  )}
                  <span className="mw-acc-cur">{acc.currency}</span>
                </div>
              </div>
              <div className="mw-acc-name">
                {acc.name}
                {acc.lastFour ? <span className="mono"> ·•{acc.lastFour}</span> : null}
              </div>
              <div className="mw-acc-bal num" style={{ color: bal < 0 ? '#dc2626' : undefined }}>
                {fmtNative(bal, acc.currency)}
              </div>
              {pending !== 0 && (
                <div className="mw-acc-pending">
                  <Clock size={10} />
                  <span className="num">
                    {pending > 0 ? '+' : ''}
                    {fmtNative(pending, acc.currency)}
                  </span>
                </div>
              )}
            </button>
          );
        })}

        <button type="button" className="mw-acc-card add" onClick={openCreateAccount}>
          <span className="mw-acc-add-circle">
            <Plus size={18} />
          </span>
          <strong>{tx('Nouveau compte', 'Add account', 'حساب جديد')}</strong>
          <span>{tx('Banque, Cash, Épargne...', 'Bank, Cash, Savings...', 'بنك، نقد، ادّخار...')}</span>
        </button>
      </section>

      {selectedAccountId !== 'all' && accountById.get(selectedAccountId) && (
        <div className="mw-filter-banner">
          <span>
            {tx('Filtre actif sur le compte :', 'Filtered by account:', 'التصفية حسب الحساب:')}{' '}
            <strong>{accountById.get(selectedAccountId)?.name}</strong>
          </span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSelectedAccountId('all')}>
            <X size={13} />
            <span>{tx('Voir tous les comptes', 'Show all accounts', 'عرض جميع الحسابات')}</span>
          </button>
        </div>
      )}

      {/* Idea #2: Safe-to-Spend & Real Cash Runway */}
      {activeAccounts.length > 0 && (
        <section className="card mw-safe-card">
          <button
            type="button"
            className="mw-safe-head"
            onClick={() => setSafeOpen((v) => !v)}
            aria-expanded={safeOpen}
          >
            <div className="mw-safe-left">
              <span className="mw-safe-ico" style={{ background: safeToSpend.safeMad >= 0 ? 'rgba(5,150,105,0.12)' : 'rgba(225,29,72,0.12)', color: safeToSpend.safeMad >= 0 ? '#059669' : '#e11d48' }}>
                <ShieldCheck size={18} />
              </span>
              <div>
                <div className="mw-safe-lbl">
                  {tx('Disponible réel (Safe to Spend)', 'Safe to Spend (Real cash)', 'المتاح الفعلي للإنفاق')}
                </div>
                <div className="mw-safe-val num" style={{ color: safeToSpend.safeMad >= 0 ? '#059669' : '#dc2626' }}>
                  {fmtMoney(safeToSpend.safeMad)}
                </div>
              </div>
            </div>
            <div className="mw-safe-right">
              {safeToSpend.runwayMonths !== null && (
                <span className="mw-runway-pill">
                  {ar ? (
                    <>يكفي ~<span className="num">{safeToSpend.runwayMonths}</span> شهر</>
                  ) : fr ? (
                    `Autonomie ~${safeToSpend.runwayMonths} mois`
                  ) : (
                    `Runway ~${safeToSpend.runwayMonths} mo`
                  )}
                </span>
              )}
              {safeToSpend.urgentBillsCount > 0 && (
                <span className="mw-due-pill overdue">
                  <CalendarClock size={11} />
                  <span>
                    <span className="num">{safeToSpend.urgentBillsCount}</span> {tx('≤ 7j', 'due ≤7d', '≤ 7 أيام')}
                  </span>
                </span>
              )}
              <ChevronDown size={16} style={{ transform: safeOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s ease', color: 'var(--text-muted)' }} />
            </div>
          </button>

          {safeOpen && (
            <div className="mw-safe-body">
              <div className="mw-safe-row">
                <span>{tx('Cash disponible (Banque + Cash + Cartes)', 'Liquid cash (Bank + Cash + Cards)', 'السيولة المتاحة (البنك + النقد + البطاقات)')}</span>
                <strong className="num" style={{ color: '#059669' }}>+{fmtMoney(safeToSpend.liquidCashMad)}</strong>
              </div>
              <div className="mw-safe-row">
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={includePendingInSafe}
                    onChange={(e) => setIncludePendingInSafe(e.target.checked)}
                    style={{ accentColor: '#059669' }}
                  />
                  <span>{tx('Inclure mes versements Airbnb en attente', 'Include my pending Airbnb payouts', 'إدراج تحويلات Airbnb قيد الانتظار')}</span>
                </label>
                <strong className="num" style={{ color: includePendingInSafe ? '#059669' : 'var(--text-muted)' }}>
                  +{fmtMoney(businessBridge.pendingMad)}
                </strong>
              </div>
              <div className="mw-safe-row">
                <span>{tx('Factures & abonnements à venir (30j)', 'Upcoming bills & subscriptions (30d)', 'الفواتير والاشتراكات القادمة (30 يومًا)')}</span>
                <strong className="num" style={{ color: safeToSpend.billsNext30Mad > 0 ? '#e11d48' : 'var(--text-muted)' }}>
                  -{fmtMoney(safeToSpend.billsNext30Mad)}
                </strong>
              </div>
              <div style={{ fontSize: 11.3, color: 'var(--text-muted)' }}>
                {tx(
                  'Ton épargne (CIH BANK EPARGNE) reste protégée hors de ce montant pour éviter de la dépenser.',
                  'Your savings accounts are kept separate from Safe-to-Spend so they stay protected.',
                  'تبقى حسابات الادّخار معزولة عن هذا المبلغ لحمايتها من الإنفاق اليومي.'
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Sub-tab Floating Pill Rail (Revolut-style, never wraps!) */}
      <nav className="mw-pill-rail" role="tablist" aria-label={tx('Sections Mon Argent', 'Wallet sections', 'أقسام أموالي')}>
        {(
          [
            {
              id: 'overview' as WalletSubTab,
              label: tx('Aperçu', 'Overview', 'نظرة عامة'),
              icon: <Layers size={14} />,
              count: undefined,
              urgent: false,
            },
            {
              id: 'categories' as WalletSubTab,
              label: tx('Catégories', 'Categories', 'الفئات'),
              icon: <PieChart size={14} />,
              count: incomeBreakdown.items.length + expenseBreakdown.items.length,
              urgent: false,
            },
            {
              id: 'transactions' as WalletSubTab,
              label: tx('Transactions', 'Activity', 'المعاملات'),
              icon: <Repeat size={14} />,
              count: periodTransactions.length,
              urgent: false,
            },
            {
              id: 'bills' as WalletSubTab,
              label: tx('Factures', 'Bills', 'الفواتير'),
              icon: <CalendarClock size={14} />,
              count: bills.filter((b) => b.isActive).length,
              urgent: bills.some((b) => b.isActive && /^\d{4}-\d{2}-\d{2}$/.test(b.nextDueDate) && b.nextDueDate <= todayIso),
            },
            {
              id: 'goals' as WalletSubTab,
              label: tx('Pockets', 'Pockets', 'الحصّالات'),
              icon: <Target size={14} />,
              count: goals.length,
              urgent: false,
            },
            {
              id: 'accounts' as WalletSubTab,
              label: tx('Comptes', 'Accounts', 'الحسابات'),
              icon: <Landmark size={14} />,
              count: activeAccounts.length,
              urgent: false,
            },
            {
              id: 'budgets' as WalletSubTab,
              label: tx('Budgets', 'Budgets', 'الميزانيات'),
              icon: <PiggyBank size={14} />,
              count: budgets.length,
              urgent: false,
            },
          ] as const
        ).map((tab) => {
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`mw-pill-tab ${active ? 'active' : ''} ${tab.urgent && !active ? 'has-urgent' : ''}`}
              onClick={() => setSubTab(tab.id)}
            >
              {tab.icon}
              <span>{tab.label}</span>
              {tab.count !== undefined && (
                <em className={`mw-pill-count num ${tab.urgent ? 'urgent' : ''}`}>{tab.count}</em>
              )}
            </button>
          );
        })}
      </nav>

      {/* Onboarding empty state when 0 accounts exist */}
      {accounts.length === 0 && subTab === 'overview' && (
        <div className="card mw-empty-hero">
          <div className="mw-empty-icon">
            <Wallet size={28} />
          </div>
          <h2>{tx('Créez vos comptes pour tout suivre', 'Add your accounts to track everything', 'أنشئ حساباتك لتتبّع كل أموالك')}</h2>
          <p>
            {tx(
              'Ajoutez votre banque (CIH, Attijari, etc.), votre cash, vos cartes ou portefeuilles (Payoneer, Revolut, Épargne) et suivez chaque dirham qui entre et qui sort.',
              'Add your bank accounts, cash wallet, savings, or cards (Payoneer, Revolut, CIH, etc.) and see where every dirham goes.',
              'أضف حساباتك البنكية أو النقد أو الادّخار أو البطاقات والمحافظ الإلكترونية وتابع كل درهم يدخل أو يخرج.'
            )}
          </p>
          <div className="mw-empty-presets">
            {[
              { name: 'CIH Bank', label: 'CIH Bank', type: 'bank' as MoneyAccountType, color: '#2563EB' },
              { name: tx('Cash / Espèces', 'Cash', 'النقد / الكاش'), label: tx('Cash / Espèces', 'Cash', 'النقد / الكاش'), type: 'cash' as MoneyAccountType, color: '#059669' },
              { name: tx('Épargne', 'Savings', 'الادّخار'), label: tx('Épargne', 'Savings', 'الادّخار'), type: 'savings' as MoneyAccountType, color: '#7C3AED' },
              { name: tx('Carte / En ligne', 'Card / Digital', 'بطاقة / رقمي'), label: tx('Carte / En ligne', 'Card / Digital', 'بطاقة / رقمي'), type: 'wallet' as MoneyAccountType, color: '#FF385C' },
            ].map((p) => (
              <button
                key={p.type}
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setEditingAccId(null);
                  setAccForm({
                    name: p.name,
                    type: p.type,
                    currency: 'MAD',
                    initialBalance: '0',
                    color: p.color,
                    lastFour: '',
                    notes: '',
                    isPayoutDefault: p.type === 'bank' && activeAccounts.length === 0,
                    includeInTotal: true,
                  });
                  setAccModalOpen(true);
                }}
              >
                <span className="mw-preset-dot" style={{ background: p.color }} />
                <span>+ {p.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* SUB-TAB 1: OVERVIEW (Charts, Donut Breakdown, Top Merchants, MarrakechHost Bridge) */}
      {subTab === 'overview' && (
        <div className="mw-overview-grid">
          <div style={{ gridColumn: '1 / -1' }}>
            <CfoBriefCard
              compact
              contracts={contracts}
              onAskGemini={onOpenAssistant ? () => onOpenAssistant() : undefined}
            />
          </div>
          {/* 6-Month Cashflow Bar Chart */}
          <div className="card mw-panel">
            <div className="mh-fin-head" style={{ padding: '14px 18px' }}>
              <div className="mh-fin-head-title">
                <TrendingUp size={16} color="#FF385C" style={{ flexShrink: 0 }} />
                <strong>{tx('Cashflow sur 6 mois', '6-Month Cashflow', 'التدفق النقدي لـ 6 أشهر')}</strong>
              </div>
              <div className="mw-legend">
                <span>
                  <i style={{ background: '#059669' }} />
                  {tx('Entrées', 'In', 'الداخل')}
                </span>
                <span>
                  <i style={{ background: '#FF385C' }} />
                  {tx('Sorties', 'Out', 'الخارج')}
                </span>
              </div>
            </div>
            <div className="mw-chart-body">
              {(() => {
                const focused =
                  cashflowSeries.find((d) => d.month === activeChartMonth) ||
                  cashflowSeries[cashflowSeries.length - 1];
                return focused ? (
                  <div className="mw-chart-focus">
                    <strong>{formatMonthLabel(focused.month, lang)}</strong>
                    <span className="num" style={{ color: '#059669' }}>
                      +{fmtMoney(focused.incomeMad)}
                    </span>
                    <span className="num" style={{ color: '#e11d48' }}>
                      -{fmtMoney(focused.expenseMad)}
                    </span>
                    <span
                      style={{
                        fontWeight: 800,
                        color: focused.netMad >= 0 ? '#059669' : '#dc2626',
                      }}
                    >
                      {tx('Net', 'Net', 'الصافي')}{' '}
                      <span className="num">
                        {focused.netMad >= 0 ? '+' : ''}
                        {fmtMoney(focused.netMad)}
                      </span>
                    </span>
                  </div>
                ) : null;
              })()}
              <div className="mw-bars">
                {cashflowSeries.map((d) => {
                  const incH = d.incomeMad > 0 ? Math.max(4, Math.round((d.incomeMad / chartMaxVal) * 100)) : 2;
                  const expH = d.expenseMad > 0 ? Math.max(4, Math.round((d.expenseMad / chartMaxVal) * 100)) : 2;
                  const active = (activeChartMonth || cashflowSeries[cashflowSeries.length - 1]?.month) === d.month;
                  return (
                    <button
                      key={d.month}
                      type="button"
                      className={`mw-bar-col ${active ? 'active' : ''}`}
                      onClick={() => setActiveChartMonth(d.month)}
                      onMouseEnter={() => setActiveChartMonth(d.month)}
                    >
                      <div className="mw-bar-track">
                        <span className="mw-bar inc" style={{ height: `${incH}%` }} />
                        <span className="mw-bar exp" style={{ height: `${expH}%` }} />
                      </div>
                      <span className="mw-bar-lbl">{d.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Revenue & Expenses Donut — Toggle + Drilldown to Categories */}
          <div className="card mw-panel">
            <div className="mh-fin-head" style={{ padding: '14px 18px', gap: 10, flexWrap: 'wrap' }}>
              <div className="mh-fin-head-title">
                <PieChart
                  size={16}
                  color={donutMode === 'income' ? '#059669' : '#FF385C'}
                  style={{ flexShrink: 0 }}
                />
                <strong>
                  {donutMode === 'income'
                    ? tx('Sources de revenus', 'Revenue sources', 'مصادر المداخيل')
                    : tx('Où va mon argent ?', 'Where does my money go?', 'أين تذهب أموالي؟')}
                </strong>
              </div>
              <div className="mw-donut-head-actions">
                <div className="mw-donut-seg" role="tablist" aria-label={tx('Type de répartition', 'Breakdown type', 'نوع التوزيع')}>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={donutMode === 'expense'}
                    className={donutMode === 'expense' ? 'active exp' : ''}
                    onClick={() => setDonutMode('expense')}
                  >
                    {tx('Dépenses', 'Expenses', 'المصاريف')}
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={donutMode === 'income'}
                    className={donutMode === 'income' ? 'active inc' : ''}
                    onClick={() => setDonutMode('income')}
                  >
                    {tx('Revenus', 'Revenue', 'المداخيل')}
                  </button>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ height: 28, padding: '0 9px', fontSize: 11.4 }}
                  onClick={() => {
                    setCatViewMode('both');
                    setSubTab('categories');
                  }}
                >
                  <span>{tx('Détails', 'Details', 'التفاصيل')}</span>
                  <ArrowRight size={12} className="rtl-flip" />
                </button>
              </div>
            </div>
            {activeDonutBreakdown.items.length === 0 ? (
              <div className="mw-empty-mini">
                <p>
                  {donutMode === 'income'
                    ? tx('Aucun revenu enregistré sur cette période.', 'No revenue recorded for this period yet.', 'لا توجد مداخيل مسجّلة في هذه الفترة بعد.')
                    : tx('Aucune dépense enregistrée sur cette période.', 'No expenses recorded for this period yet.', 'لا توجد مصاريف مسجّلة في هذه الفترة بعد.')}
                </p>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => openCreateTx(donutMode)}>
                  <Plus size={13} />
                  <span>
                    {donutMode === 'income'
                      ? tx('Ajouter un revenu', 'Add revenue', 'إضافة مدخول')
                      : tx('Ajouter une dépense', 'Add an expense', 'إضافة مصروف')}
                  </span>
                </button>
              </div>
            ) : (
              <div className="mw-donut-layout">
                <div className="mw-donut-wrap">
                  <svg viewBox="0 0 140 140" className="mw-donut-svg" aria-hidden="true">
                    <circle cx="70" cy="70" r="56" fill="none" stroke="var(--bg-subtle)" strokeWidth="16" />
                    {donutSegments.map((seg) => (
                      <circle
                        key={seg.category}
                        cx="70"
                        cy="70"
                        r={seg.r}
                        fill="none"
                        stroke={(CATEGORY_META[seg.category] || CATEGORY_META.other).color}
                        strokeWidth="16"
                        strokeDasharray={seg.dashArray}
                        strokeDashoffset={seg.dashOffset}
                        transform="rotate(-90 70 70)"
                        style={{ cursor: 'pointer', transition: 'stroke-dasharray 0.35s ease' }}
                        onClick={() => openCategoryDetails(donutMode, seg.category)}
                      />
                    ))}
                  </svg>
                  <div className="mw-donut-center">
                    <span>{donutMode === 'income' ? tx('Reçu', 'Earned', 'المُحصَّل') : tx('Dépensé', 'Spent', 'المُنفق')}</span>
                    <strong
                      className="num"
                      style={{ color: donutMode === 'income' ? '#059669' : undefined }}
                    >
                      {fmtMoney(activeDonutBreakdown.total)}
                    </strong>
                  </div>
                </div>

                <div className="mw-cat-list">
                  {activeDonutBreakdown.items.slice(0, 6).map((item) => {
                    const meta = CATEGORY_META[item.category] || CATEGORY_META.other;
                    return (
                      <button
                        key={item.category}
                        type="button"
                        className="mw-cat-row"
                        onClick={() => openCategoryDetails(donutMode, item.category)}
                      >
                        <span className="mw-cat-ico" style={{ background: meta.bg, color: meta.color }}>
                          {renderCategoryIcon(item.category, 14)}
                        </span>
                        <div className="mw-cat-info">
                          <div className="mw-cat-top">
                            <span>{catName(item.category)}</span>
                            <strong
                              className="num"
                              style={{ color: donutMode === 'income' ? '#059669' : undefined }}
                            >
                              {fmtMoney(item.amountMad)}
                            </strong>
                          </div>
                          <div className="mw-cat-bar-bg">
                            <span
                              className="mw-cat-bar-fill"
                              style={{ width: `${Math.max(4, item.pct)}%`, background: meta.color }}
                            />
                          </div>
                        </div>
                        <span className="mw-cat-pct num">{item.pct}%</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* MarrakechHost Business Bridge (auto-synced to default payout account) */}
          <div className="card mw-panel mw-bridge-card">
            <div className="mh-fin-head" style={{ padding: '14px 18px' }}>
              <div className="mh-fin-head-title">
                <Building2 size={16} color="#FF385C" style={{ flexShrink: 0 }} />
                <strong>{tx('Pont MarrakechHost', 'MarrakechHost Bridge', 'ربط MarrakechHost')}</strong>
              </div>
              {onOpenFinancials && (
                <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenFinancials}>
                  <span>{tx('Voir appartements', 'Open stays', 'عرض الإقامات')}</span>
                  <ArrowRight size={13} className="rtl-flip" />
                </button>
              )}
            </div>
            <div className="mw-bridge-body">
              {(() => {
                const payoutTarget =
                  activeAccounts.find((a) => a.isPayoutDefault) ||
                  activeAccounts.find(
                    (a) => a.name.toLowerCase().includes('cih') && a.name.toLowerCase().includes('principal')
                  ) ||
                  activeAccounts.find((a) => a.type === 'bank') ||
                  activeAccounts[0] ||
                  null;
                const syncedCount = personalTransactions.filter(
                  (t) => t.sourceType === 'contract_payout' || t.sourceType === 'extra_income_payout'
                ).length;
                return (
                  <>
                    <div className="mw-bridge-stat">
                      <span>{tx('Compte de versement Airbnb', 'Airbnb payout account', 'حساب استقبال تحويلات Airbnb')}</span>
                      <strong style={{ color: payoutTarget ? '#059669' : '#b45309', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        <Landmark size={13} />
                        <span>{payoutTarget ? payoutTarget.name : tx('Aucun compte', 'No account', 'لا يوجد حساب')}</span>
                      </strong>
                    </div>
                    <div className="mw-bridge-stat">
                      <span>{tx('Versements reçus (logements)', 'Received stay payouts', 'التحويلات المُستلمة (العقارات)')}</span>
                      <strong className="num" style={{ color: '#059669' }}>
                        {fmtMoney(businessBridge.receivedMad)}
                      </strong>
                    </div>
                    <div className="mw-bridge-stat">
                      <span>{tx('Airbnb en attente de virement', 'Pending Airbnb payouts', 'تحويلات Airbnb قيد الانتظار')}</span>
                      <strong className="num" style={{ color: '#b45309' }}>
                        {fmtMoney(businessBridge.pendingMad)}
                      </strong>
                    </div>
                    <p className="mw-bridge-note">
                      {payoutTarget
                        ? tx(
                            `Sync auto active : dès que vous passez une réservation ou un remboursement en « Reçu », le net arrive automatiquement dans ${payoutTarget.name} (${syncedCount} opération${syncedCount > 1 ? 's' : ''} sync).`,
                            `Auto-sync active: marking any reservation or refund as Paid automatically credits ${payoutTarget.name} (${syncedCount} synced).`,
                            `المزامنة التلقائية مفعّلة: فور تحديد أي حجز أو استرداد كـ «مُستلم»، يُضاف صافي المبلغ تلقائيًا إلى ${payoutTarget.name} (${syncedCount} عملية متزامنة).`
                          )
                        : tx(
                            'Créez un compte bancaire pour recevoir automatiquement vos versements Airbnb.',
                            'Create a bank account to automatically receive Airbnb payouts.',
                            'أنشئ حسابًا بنكيًا لاستقبال تحويلات Airbnb تلقائيًا.'
                          )}
                    </p>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {onOpenFinancials && (
                        <button type="button" className="btn btn-primary btn-sm" onClick={onOpenFinancials}>
                          <CheckCircle2 size={14} />
                          <span>{tx('Gérer mes versements', 'Manage payouts', 'إدارة التحويلات')}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setSubTab('accounts')}
                      >
                        <Landmark size={13} />
                        <span>{tx('Changer de compte', 'Switch account', 'تغيير الحساب')}</span>
                      </button>
                    </div>
                  </>
                );
              })()}
            </div>
          </div>

          {/* Top Spending Destinations & Recent Activity */}
          <div className="card mw-panel">
            <div className="mh-fin-head" style={{ padding: '14px 18px' }}>
              <div className="mh-fin-head-title">
                <ShoppingBag size={16} color="#7C3AED" style={{ flexShrink: 0 }} />
                <strong>{tx('Principaux postes de dépenses', 'Top Spending Places', 'أبرز أوجه الإنفاق')}</strong>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSubTab('transactions')}>
                <span>{tx('Tout voir', 'View all', 'عرض الكل')}</span>
              </button>
            </div>
            {topMerchants.length === 0 ? (
              <div className="mw-empty-mini">
                <p>{tx('Les bénéficiaires fréquents apparaîtront ici.', 'Frequent merchants will appear here.', 'سيظهر هنا أكثر المستفيدين تكرارًا.')}</p>
              </div>
            ) : (
              <div className="mw-merchant-list">
                {topMerchants.map((m) => {
                  const meta = CATEGORY_META[m.category];
                  return (
                    <div key={m.name} className="mw-merchant-row">
                      <span className="mw-cat-ico" style={{ background: meta.bg, color: meta.color }}>
                        {renderCategoryIcon(m.category, 14)}
                      </span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="mw-merchant-name">{m.name}</div>
                        <div className="mw-merchant-sub">
                          {catName(m.category)} · <span className="num">{m.count}</span> {tx('op.', 'tx', 'معاملة')}
                        </div>
                      </div>
                      <strong className="num" style={{ color: '#e11d48', whiteSpace: 'nowrap' }}>
                        -{fmtMoney(m.amountMad)}
                      </strong>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 1B: CATEGORIES BREAKDOWN (Revenue & Expenses grouped with expandable line items) */}
      {subTab === 'categories' && (() => {
        const visibleKinds: ('income' | 'expense')[] =
          catViewMode === 'both'
            ? ['income', 'expense']
            : [catViewMode];
        const visibleKeys = visibleKinds.flatMap((k) =>
          (k === 'income' ? incomeBreakdown.items : expenseBreakdown.items).map((it) => `${k}:${it.category}`)
        );
        const allOpen = visibleKeys.length > 0 && visibleKeys.every((k) => expandedCats[k]);
        const netMad = incomeBreakdown.total - expenseBreakdown.total;

        return (
          <div className="mw-cat-tab">
            {/* Compact 3-KPI Reconciliation Strip */}
            <div className="mw-cat-kpis">
              <div className="mw-cat-kpi income">
                <span className="mw-cat-kpi-lbl">
                  <ArrowDownLeft size={12} style={{ color: '#059669' }} />
                  {tx('Revenus', 'Revenue', 'المداخيل')}
                </span>
                <strong className="num" style={{ color: '#059669' }}>
                  {incomeBreakdown.total > 0 ? `+${fmtMoney(incomeBreakdown.total)}` : fmtMoney(0)}
                </strong>
                <small>
                  <span className="num">{incomeBreakdown.items.length}</span> {tx('cat.', 'cat.', 'فئة')} · <span className="num">{incomeBreakdown.txCount}</span> {tx('op.', 'tx', 'معاملة')}
                </small>
              </div>
              <div className="mw-cat-kpi expense">
                <span className="mw-cat-kpi-lbl">
                  <ArrowUpRight size={12} style={{ color: '#e11d48' }} />
                  {tx('Dépenses', 'Expenses', 'المصاريف')}
                </span>
                <strong className="num" style={{ color: '#e11d48' }}>
                  {expenseBreakdown.total > 0 ? `-${fmtMoney(expenseBreakdown.total)}` : fmtMoney(0)}
                </strong>
                <small>
                  <span className="num">{expenseBreakdown.items.length}</span> {tx('cat.', 'cat.', 'فئة')} · <span className="num">{expenseBreakdown.txCount}</span> {tx('op.', 'tx', 'معاملة')}
                </small>
              </div>
              <div className="mw-cat-kpi net">
                <span className="mw-cat-kpi-lbl">
                  <TrendingUp size={12} style={{ color: '#6366f1' }} />
                  {tx('Solde net', 'Net flow', 'الرصيد الصافي')}
                </span>
                <strong className="num" style={{ color: netMad >= 0 ? '#059669' : '#dc2626' }}>
                  {netMad >= 0 ? '+' : ''}
                  {fmtMoney(netMad)}
                </strong>
                <small>
                  {incomeBreakdown.total > 0 ? (
                    ar ? (
                      <>معدّل الادّخار: <span className="num">{periodSummary.savingsRate}%</span></>
                    ) : fr ? (
                      `Taux d’épargne : ${periodSummary.savingsRate}%`
                    ) : (
                      `Savings rate: ${periodSummary.savingsRate}%`
                    )
                  ) : periodFilter === 'all' ? (
                    tx('Total cumulé', 'All time', 'الإجمالي التراكمي')
                  ) : (
                    formatMonthLabel(periodFilter, lang)
                  )}
                </small>
              </div>
            </div>

            {/* Clean Toolbar: Both / Revenue / Expenses + Expand All */}
            <div className="mw-cat-toolbar">
              <div className="mw-cat-view-seg" role="tablist" aria-label={tx('Filtrer catégories', 'Filter categories', 'تصفية الفئات')}>
                <button
                  type="button"
                  role="tab"
                  aria-selected={catViewMode === 'both'}
                  className={catViewMode === 'both' ? 'active' : ''}
                  onClick={() => setCatViewMode('both')}
                >
                  <span>{tx('Tout', 'Both', 'الكل')}</span>
                  <em className="num">{incomeBreakdown.items.length + expenseBreakdown.items.length}</em>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={catViewMode === 'income'}
                  className={catViewMode === 'income' ? 'active' : ''}
                  onClick={() => setCatViewMode('income')}
                >
                  <span>{tx('Revenus', 'Revenue', 'المداخيل')}</span>
                  <em className="num">{incomeBreakdown.items.length}</em>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={catViewMode === 'expense'}
                  className={catViewMode === 'expense' ? 'active' : ''}
                  onClick={() => setCatViewMode('expense')}
                >
                  <span>{tx('Dépenses', 'Expenses', 'المصاريف')}</span>
                  <em className="num">{expenseBreakdown.items.length}</em>
                </button>
              </div>

              {visibleKeys.length > 0 && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    if (allOpen) {
                      setExpandedCats({});
                    } else {
                      const next: Record<string, boolean> = {};
                      for (const k of visibleKeys) next[k] = true;
                      setExpandedCats(next);
                    }
                  }}
                >
                  <ChevronDown
                    size={13}
                    style={{
                      transform: allOpen ? 'rotate(180deg)' : undefined,
                      transition: 'transform 0.16s ease',
                    }}
                  />
                  <span>
                    {allOpen
                      ? tx('Tout réduire', 'Collapse all', 'طيّ الكل')
                      : tx('Tout déplier', 'Expand all', 'توسيع الكل')}
                  </span>
                </button>
              )}
            </div>

            <div className={`mw-cat-grid ${catViewMode !== 'both' ? 'single' : ''}`}>
              {visibleKinds.map((kind) => (
                <React.Fragment key={kind}>{renderCategoryPanel(kind)}</React.Fragment>
              ))}
            </div>

            {periodSummary.transferCount > 0 && (
              <p className="mw-cat-footnote">
                {tx(
                  'Hors virements internes entre vos comptes.',
                  'Excludes internal transfers between your accounts.',
                  'باستثناء التحويلات الداخلية بين حساباتك.'
                )}
              </p>
            )}
          </div>
        );
      })()}

      {/* SUB-TAB 2: TRANSACTIONS LEDGER (Desktop Table + Zero-Scroll Grouped Mobile Cards) */}
      {subTab === 'transactions' && (
        <div className="card">
          <div className="mh-fin-head">
            <div className="mh-fin-head-title">
              <Repeat size={16} color="#FF385C" style={{ flexShrink: 0 }} />
              <strong>
                {tx('Journal des mouvements', 'Transactions Ledger', 'سجلّ المعاملات')} (
                <span className="num">{filteredTransactions.length}</span>)
              </strong>
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleExportCsv}
                disabled={filteredTransactions.length === 0}
              >
                <Download size={13} />
                <span>CSV</span>
              </button>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => openCreateTx('expense')}>
                <Plus size={13} />
                <span>{tx('Ajouter', 'Add', 'إضافة')}</span>
              </button>
            </div>
          </div>

          <div className="mw-filters-bar">
            <div className="mh-search-box" style={{ flex: '1 1 200px', minWidth: 160 }}>
              <Search size={14} />
              <input
                placeholder={tx(
                  'Rechercher titre, commerce, note...',
                  'Search title, merchant, note...',
                  'ابحث بالعنوان أو المتجر أو الملاحظة...'
                )}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            <div className="segmented">
              {(['all', 'income', 'expense', 'transfer'] as const).map((tp) => (
                <button
                  key={tp}
                  type="button"
                  className={typeFilter === tp ? 'active' : ''}
                  onClick={() => setTypeFilter(tp)}
                >
                  {tp === 'all'
                    ? tx('Tout', 'All', 'الكل')
                    : tp === 'income'
                      ? tx('Revenus', 'In', 'المداخيل')
                      : tp === 'expense'
                        ? tx('Dépenses', 'Out', 'المصاريف')
                        : tx('Transferts', 'Transfers', 'التحويلات')}
                </button>
              ))}
            </div>

            <select
              className="control-select"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'all' | MoneyCategory)}
            >
              <option value="all">{tx('Toutes catégories', 'All categories', 'جميع الفئات')}</option>
              {(Object.keys(CATEGORY_META) as MoneyCategory[]).map((cat) => (
                <option key={cat} value={cat}>
                  {catName(cat)}
                </option>
              ))}
            </select>

            <select
              className="control-select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | MoneyTxStatus)}
            >
              <option value="all">{tx('Tous statuts', 'All statuses', 'جميع الحالات')}</option>
              <option value="completed">{tx('Validé', 'Completed', 'مُكتمل')}</option>
              <option value="pending">{tx('En attente', 'Pending', 'قيد الانتظار')}</option>
            </select>
          </div>

          {/* Desktop Ledger Table */}
          <div className="table-wrap mh-fin-table-desktop">
            <table className="data-table mh-fin-desktop-table">
              <thead>
                <tr>
                  <th>{tx('Date', 'Date', 'التاريخ')}</th>
                  <th>{tx('Opération', 'Transaction', 'المعاملة')}</th>
                  <th>{tx('Catégorie', 'Category', 'الفئة')}</th>
                  <th>{tx('Compte', 'Account', 'الحساب')}</th>
                  <th>{tx('Statut', 'Status', 'الحالة')}</th>
                  <th className="text-right">{tx('Montant', 'Amount', 'المبلغ')}</th>
                  <th className="text-right">{tx('Actions', 'Actions', 'إجراءات')}</th>
                </tr>
              </thead>
              <tbody>
                {filteredTransactions.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: 36, color: 'var(--text-muted)' }}>
                      {tx(
                        'Aucune transaction pour ces filtres.',
                        'No transactions match these filters.',
                        'لا توجد معاملات تطابق عوامل التصفية هذه.'
                      )}
                    </td>
                  </tr>
                ) : (
                  filteredTransactions.map((txItem) => {
                    const meta = CATEGORY_META[txItem.category];
                    const src = accountById.get(txItem.accountId);
                    const dst = txItem.toAccountId ? accountById.get(txItem.toAccountId) : undefined;
                    const deleting = isBusy(`wallet.tx.delete:${txItem.id}`);
                    const toggling = isBusy(`wallet.tx.status:${txItem.id}`);
                    const amtColor =
                      txItem.type === 'income' ? '#059669' : txItem.type === 'expense' ? '#e11d48' : '#4f46e5';
                    const prefix = txItem.type === 'income' ? '+' : txItem.type === 'expense' ? '-' : '⇄ ';
                    const arrowOut = ar ? ' ← ' : ' → ';
                    const arrowIn = ar ? ' → ' : ' ← ';
                    return (
                      <tr key={txItem.id} className={deleting ? 'mh-item-deleting' : undefined}>
                        <td style={{ whiteSpace: 'nowrap', color: 'var(--text-muted)' }}>
                          {formatDate(txItem.date, lang)}
                        </td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <span className="mw-cat-ico" style={{ background: meta.bg, color: meta.color }}>
                              {renderCategoryIcon(txItem.category, 14)}
                            </span>
                            <div style={{ minWidth: 0 }}>
                              <div className="mh-fin-prop-cell" title={txItem.title} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{txItem.title}</span>
                                {(txItem.sourceType === 'contract_payout' ||
                                  txItem.sourceType === 'extra_income_payout' ||
                                  txItem.sourceType === 'owner_settlement_contract' ||
                                  txItem.sourceType === 'owner_settlement_income' ||
                                  txItem.sourceType === 'owner_transfer' ||
                                  txItem.sourceType === 'investment_out' ||
                                  txItem.sourceType === 'investment_in') && (
                                  <span
                                    className={`mw-auto-pill${
                                      txItem.sourceType.startsWith('owner_')
                                        ? ' owner'
                                        : txItem.sourceType.startsWith('investment_')
                                          ? ' capital'
                                          : ''
                                    }`}
                                  >
                                    {txItem.sourceType === 'contract_payout'
                                      ? tx('Auto · Séjour', 'Auto · Stay', 'تلقائي · إقامة')
                                      : txItem.sourceType === 'extra_income_payout'
                                        ? tx('Auto · Remb.', 'Auto · Refund', 'تلقائي · استرداد')
                                        : txItem.sourceType === 'investment_out'
                                          ? tx('Capital · Invest.', 'Capital · Out', 'رأس مال · استثمار')
                                          : txItem.sourceType === 'investment_in'
                                            ? tx('Retour Capital', 'Capital · Return', 'استرجاع رأس المال')
                                            : tx('Auto · Reversement', 'Auto · Transfer', 'تلقائي · تحويل')}
                                  </span>
                                )}
                              </div>
                              {(txItem.merchant || txItem.notes) && (
                                <div className="mh-fin-note-cell" title={[txItem.merchant, txItem.notes].filter(Boolean).join(' · ')}>
                                  {[txItem.merchant, txItem.notes].filter(Boolean).join(' · ')}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td>
                          <span className="mw-cat-chip" style={{ background: meta.bg, color: meta.color }}>
                            {catName(txItem.category)}
                          </span>
                        </td>
                        <td style={{ whiteSpace: 'nowrap', fontSize: 12.5, fontWeight: 600 }}>
                          {src?.name || '—'}
                          {txItem.type === 'transfer' && dst && (
                            <span style={{ color: 'var(--text-muted)' }}>{arrowOut}{dst.name}</span>
                          )}
                          {txItem.type === 'transfer' && !dst && txItem.sourceType === 'pocket_deposit' && (
                            <span style={{ color: '#7C3AED' }}>
                              {arrowOut}{txItem.merchant || tx('Pocket', 'Pocket', 'الحصّالة')}
                            </span>
                          )}
                          {txItem.type === 'transfer' && !dst && txItem.sourceType === 'pocket_withdraw' && (
                            <span style={{ color: '#059669' }}>
                              {arrowIn}{txItem.merchant || tx('Pocket', 'Pocket', 'الحصّالة')}
                            </span>
                          )}
                          {txItem.type === 'transfer' && !dst && txItem.sourceType === 'investment_out' && (
                            <span style={{ color: '#7C3AED' }}>
                              {arrowOut}{txItem.merchant || tx('Capital investi', 'Capital', 'رأس مال مستثمر')}
                            </span>
                          )}
                          {txItem.type === 'transfer' && !dst && txItem.sourceType === 'investment_in' && (
                            <span style={{ color: '#059669' }}>
                              {arrowIn}{txItem.merchant || tx('Capital investi', 'Capital', 'رأس مال مستثمر')}
                            </span>
                          )}
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <button
                            type="button"
                            className={`mh-payout-pill ${txItem.status === 'completed' ? 'paid' : 'pending'}`}
                            disabled={toggling || deleting}
                            onClick={() =>
                              void setMoneyTransactionStatus(
                                txItem.id,
                                txItem.status === 'completed' ? 'pending' : 'completed'
                              )
                            }
                          >
                            {toggling ? (
                              <Loader2 size={11} className="spin" />
                            ) : txItem.status === 'completed' ? (
                              <CheckCircle2 size={11} />
                            ) : (
                              <Clock size={11} />
                            )}
                            <span>
                              {txItem.status === 'completed'
                                ? tx('Validé', 'Done', 'مُكتمل')
                                : tx('En attente', 'Pending', 'قيد الانتظار')}
                            </span>
                          </button>
                        </td>
                        <td className="text-right num" style={{ whiteSpace: 'nowrap', fontWeight: 800, color: amtColor }}>
                          <div>
                            {prefix}
                            {fmtNative(txItem.amount, txItem.currency)}
                          </div>
                          {txItem.currency !== 'MAD' && (
                            <div style={{ fontSize: 10.5, color: 'var(--text-muted)', fontWeight: 600 }}>
                              ≈ {fmtMoney(txItem.amountMad)}
                            </div>
                          )}
                        </td>
                        <td className="text-right" style={{ whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'inline-flex', gap: 6 }}>
                            <button
                              type="button"
                              className="icon-btn"
                              disabled={deleting}
                              onClick={() => openEditTx(txItem)}
                              title={tx('Modifier', 'Edit', 'تعديل')}
                              aria-label={tx('Modifier', 'Edit', 'تعديل')}
                            >
                              <Pencil size={14} />
                            </button>
                            <button
                              type="button"
                              className="icon-btn"
                              disabled={deleting}
                              onClick={() => void handleDeleteTx(txItem)}
                              title={tx('Supprimer', 'Delete', 'حذف')}
                              aria-label={tx('Supprimer', 'Delete', 'حذف')}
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

          {/* Mobile Banking-App Grouped Cards */}
          <div className="mh-fin-mobile-list">
            {groupedTransactions.length === 0 ? (
              <div className="mh-fin-empty-mobile">
                {tx(
                  'Aucune transaction pour ces filtres.',
                  'No transactions match these filters.',
                  'لا توجد معاملات تطابق عوامل التصفية هذه.'
                )}
              </div>
            ) : (
              groupedTransactions.map(([day, items]) => (
                <div key={day}>
                  <div className="mw-day-header">{formatDayGroupLabel(day, todayIso, lang)}</div>
                  {items.map((txItem) => {
                    const meta = CATEGORY_META[txItem.category];
                    const src = accountById.get(txItem.accountId);
                    const dst = txItem.toAccountId ? accountById.get(txItem.toAccountId) : undefined;
                    const deleting = isBusy(`wallet.tx.delete:${txItem.id}`);
                    const amtColor =
                      txItem.type === 'income' ? '#059669' : txItem.type === 'expense' ? '#e11d48' : '#4f46e5';
                    const prefix = txItem.type === 'income' ? '+' : txItem.type === 'expense' ? '-' : '⇄ ';
                    const arrowOut = ar ? ' ← ' : ' → ';
                    const arrowIn = ar ? ' → ' : ' ← ';
                    return (
                      <div key={txItem.id} className={`mw-mtx-row ${deleting ? 'mh-item-deleting' : ''}`}>
                        <span className="mw-cat-ico lg" style={{ background: meta.bg, color: meta.color }}>
                          {renderCategoryIcon(txItem.category, 17)}
                        </span>
                        <div className="mw-mtx-mid">
                          <div className="mw-mtx-title" style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                            <span>{txItem.title}</span>
                            {(txItem.sourceType === 'contract_payout' ||
                              txItem.sourceType === 'extra_income_payout' ||
                              txItem.sourceType === 'owner_settlement_contract' ||
                              txItem.sourceType === 'owner_settlement_income' ||
                              txItem.sourceType === 'owner_transfer' ||
                              txItem.sourceType === 'investment_out' ||
                              txItem.sourceType === 'investment_in') && (
                              <span
                                className={`mw-auto-pill${
                                  txItem.sourceType.startsWith('owner_')
                                    ? ' owner'
                                    : txItem.sourceType.startsWith('investment_')
                                      ? ' capital'
                                      : ''
                                }`}
                              >
                                {txItem.sourceType === 'contract_payout'
                                  ? tx('Auto · Séjour', 'Auto · Stay', 'تلقائي · إقامة')
                                  : txItem.sourceType === 'extra_income_payout'
                                    ? tx('Auto · Remb.', 'Auto · Refund', 'تلقائي · استرداد')
                                    : txItem.sourceType === 'investment_out'
                                      ? tx('Capital · Invest.', 'Capital · Out', 'رأس مال · استثمار')
                                      : txItem.sourceType === 'investment_in'
                                        ? tx('Retour Capital', 'Capital · Return', 'استرجاع رأس المال')
                                        : tx('Auto · Reversement', 'Auto · Transfer', 'تلقائي · تحويل')}
                              </span>
                            )}
                          </div>
                          <div className="mw-mtx-sub">
                            {src?.name || '—'}
                            {txItem.type === 'transfer' && dst ? `${arrowOut}${dst.name}` : ''}
                            {txItem.type === 'transfer' && !dst && txItem.sourceType === 'pocket_deposit'
                              ? `${arrowOut}${txItem.merchant || tx('Pocket', 'Pocket', 'الحصّالة')}`
                              : ''}
                            {txItem.type === 'transfer' && !dst && txItem.sourceType === 'pocket_withdraw'
                              ? `${arrowIn}${txItem.merchant || tx('Pocket', 'Pocket', 'الحصّالة')}`
                              : ''}
                            {txItem.type === 'transfer' && !dst && txItem.sourceType === 'investment_out'
                              ? `${arrowOut}${txItem.merchant || tx('Capital investi', 'Capital', 'رأس مال مستثمر')}`
                              : ''}
                            {txItem.type === 'transfer' && !dst && txItem.sourceType === 'investment_in'
                              ? `${arrowIn}${txItem.merchant || tx('Capital investi', 'Capital', 'رأس مال مستثمر')}`
                              : ''}
                            {txItem.merchant &&
                            txItem.sourceType !== 'pocket_deposit' &&
                            txItem.sourceType !== 'pocket_withdraw' &&
                            txItem.sourceType !== 'investment_out' &&
                            txItem.sourceType !== 'investment_in'
                              ? ` · ${txItem.merchant}`
                              : ''}
                          </div>
                          <div className="mw-mtx-actions">
                            <button
                              type="button"
                              className={`mh-payout-pill ${txItem.status === 'completed' ? 'paid' : 'pending'}`}
                              style={{ padding: '2px 8px', fontSize: 10.5 }}
                              onClick={() =>
                                void setMoneyTransactionStatus(
                                  txItem.id,
                                  txItem.status === 'completed' ? 'pending' : 'completed'
                                )
                              }
                            >
                              {txItem.status === 'completed'
                                ? tx('Validé', 'Done', 'مُكتمل')
                                : tx('En attente', 'Pending', 'قيد الانتظار')}
                            </button>
                            <button
                              type="button"
                              className="mw-mini-icon"
                              onClick={() => openEditTx(txItem)}
                              aria-label={tx('Modifier', 'Edit', 'تعديل')}
                            >
                              <Pencil size={12} />
                            </button>
                            <button
                              type="button"
                              className="mw-mini-icon danger"
                              onClick={() => void handleDeleteTx(txItem)}
                              aria-label={tx('Supprimer', 'Delete', 'حذف')}
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>
                        <div className="mw-mtx-right num" style={{ color: amtColor }}>
                          <strong>
                            {prefix}
                            {fmtNative(txItem.amount, txItem.currency)}
                          </strong>
                          {txItem.currency !== 'MAD' && <span>≈ {fmtMoney(txItem.amountMad)}</span>}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 3: RECURRING BILLS & SUBSCRIPTIONS */}
      {subTab === 'bills' && (
        <WalletBillsSection
          bills={bills}
          accounts={activeAccounts}
          properties={state.properties ?? []}
          cur={cur}
          lang={lang}
          hideBalances={hideBalances}
          todayIso={todayIso}
        />
      )}

      {/* SUB-TAB 4: SAVINGS GOAL JARS */}
      {subTab === 'goals' && (
        <WalletGoalsSection
          goals={goals}
          accounts={activeAccounts}
          accountBalanceMad={accountBalanceMad}
          transactions={personalTransactions}
          avgMonthlySavingsMad={avgMonthlySavingsMad}
          cur={cur}
          lang={lang}
          hideBalances={hideBalances}
        />
      )}

      {/* SUB-TAB 5: ACCOUNTS MANAGEMENT */}
      {subTab === 'accounts' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="mh-fin-head card" style={{ borderRadius: 16 }}>
            <div className="mh-fin-head-title">
              <Landmark size={16} color="#FF385C" style={{ flexShrink: 0 }} />
              <strong>
                {tx('Tous mes comptes', 'All Accounts', 'جميع حساباتي')} (
                <span className="num">{displayedAccounts.length}</span>)
              </strong>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {accounts.some((a) => a.isArchived) && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setShowArchived((v) => !v)}
                >
                  <Archive size={13} />
                  <span>
                    {showArchived
                      ? tx('Masquer archivés', 'Hide archived', 'إخفاء المؤرشفة')
                      : tx('Voir archivés', 'Show archived', 'عرض المؤرشفة')}
                  </span>
                </button>
              )}
              <button type="button" className="btn btn-primary btn-sm" onClick={openCreateAccount}>
                <Plus size={13} />
                <span>{tx('Nouveau compte', 'New account', 'حساب جديد')}</span>
              </button>
            </div>
          </div>

          <div className="mw-acc-grid">
            {displayedAccounts.length === 0 ? (
              <div className="card mw-empty-mini" style={{ gridColumn: '1 / -1' }}>
                <p>
                  {tx(
                    'Aucun compte configuré pour l’instant.',
                    'No accounts configured yet.',
                    'لم تتم إضافة أي حساب بعد.'
                  )}
                </p>
                <button type="button" className="btn btn-primary btn-sm" onClick={openCreateAccount}>
                  <Plus size={13} />
                  <span>{tx('Créer mon premier compte', 'Create my first account', 'إنشاء أول حساب')}</span>
                </button>
              </div>
            ) : (
              displayedAccounts.map((acc) => {
                const st = accountStats.get(acc.id);
                const bal = st ? st.completedBalance : acc.initialBalance;
                const pending = st ? st.pendingDelta : 0;
                const inVal = Math.round((st?.inNative || 0) * 100) / 100;
                const outVal = Math.round((st?.outNative || 0) * 100) / 100;
                const transferNet = Math.round((st?.transferNetNative || 0) * 100) / 100;
                const balFormatted = fmtNative(bal, acc.currency);
                const balParts = /^(.+?)\s+(د\.م\.|DH|€|\$|£|MAD|EUR|USD|GBP)$/i.exec(balFormatted.trim());
                return (
                  <div
                    key={acc.id}
                    className={`card mw-acc-big ${acc.isArchived ? 'archived' : ''}`}
                    style={{ ['--acc-color' as string]: acc.color || '#FF385C' }}
                  >
                    <div className="mw-acc-big-top">
                      <span className="mw-acc-icon lg" style={{ background: `${acc.color}1a`, color: acc.color }}>
                        {renderAccountIcon(acc.type, 19)}
                      </span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="mw-acc-big-title" title={acc.name}>
                          {acc.name}
                        </div>
                        <div className="mw-acc-big-sub">
                          {accTypeName(acc.type)} · <span dir="ltr">{acc.currency}</span>
                          {acc.lastFour ? <span dir="ltr">{` · •••• ${acc.lastFour}`}</span> : ''}
                        </div>
                      </div>
                    </div>

                    <div className="mw-acc-big-tags">
                      {acc.isPayoutDefault && !acc.isArchived && (
                        <span className="mw-payout-badge">
                          <CheckCircle2 size={10} />
                          <span>{tx('Versements Airbnb', 'Airbnb Payouts', 'تحويلات Airbnb')}</span>
                        </span>
                      )}
                      {acc.includeInTotal === false && !acc.isArchived && (
                        <span className="mw-excluded-badge">
                          <EyeOff size={10} />
                          <span>{tx('Hors solde total', 'Excluded from total', 'خارج الرصيد الإجمالي')}</span>
                        </span>
                      )}
                      {acc.isArchived && (
                        <span className="badge badge-neutral">
                          {tx('Archivé', 'Archived', 'مؤرشف')}
                        </span>
                      )}
                    </div>

                    <div className="mw-acc-big-bal-wrap">
                      <div className="mw-acc-big-bal num" style={{ color: bal < 0 ? '#dc2626' : undefined }}>
                        {balParts ? (
                          <>
                            <span>{balParts[1]}</span>
                            <small>{balParts[2]}</small>
                          </>
                        ) : (
                          balFormatted
                        )}
                      </div>
                      {acc.currency !== 'MAD' && (
                        <div className="mw-acc-big-fx num">
                          ≈ {fmtMoney(convertBetweenCurrencies(bal, acc.currency, 'MAD', rates))}
                        </div>
                      )}
                    </div>

                    <div className="mw-acc-big-metrics-box">
                      <div className="mw-acc-big-metrics">
                        <div>
                          <span>{tx('Initial', 'Start', 'الابتدائي')}</span>
                          <strong className="num">{fmtNative(acc.initialBalance, acc.currency)}</strong>
                        </div>
                        <div>
                          <span>{tx('Entrées', 'In', 'الداخل')}</span>
                          <strong className="num" style={{ color: inVal > 0 ? '#059669' : 'var(--text-muted)' }}>
                            {inVal > 0 ? `+${fmtNative(inVal, acc.currency)}` : fmtNative(0, acc.currency)}
                          </strong>
                        </div>
                        <div>
                          <span>{tx('Sorties', 'Out', 'الخارج')}</span>
                          <strong className="num" style={{ color: outVal > 0 ? '#e11d48' : 'var(--text-muted)' }}>
                            {outVal > 0 ? `-${fmtNative(outVal, acc.currency)}` : fmtNative(0, acc.currency)}
                          </strong>
                        </div>
                      </div>
                      {transferNet !== 0 && (
                        <div className="mw-acc-big-xfer">
                          <span>{tx('Virements internes', 'Transfers', 'التحويلات الداخلية')}</span>
                          <strong className="num" style={{ color: transferNet > 0 ? '#059669' : 'var(--text-secondary)' }}>
                            {transferNet > 0 ? `+${fmtNative(transferNet, acc.currency)}` : fmtNative(transferNet, acc.currency)}
                          </strong>
                        </div>
                      )}
                    </div>

                    {pending !== 0 && (
                      <div className="mw-acc-pending" style={{ fontSize: 11.5 }}>
                        <Clock size={12} />
                        <span>
                          <span className="num">
                            {pending > 0 ? '+' : ''}
                            {fmtNative(pending, acc.currency)}
                          </span>{' '}
                          {tx('en attente', 'pending', 'قيد الانتظار')}
                        </span>
                      </div>
                    )}

                    {acc.notes && <div className="mh-fin-mcard-note">{acc.notes}</div>}

                    <div className="mw-acc-big-foot">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm mw-acc-log-btn"
                        onClick={() => openCreateTx('expense', { accountId: acc.id })}
                      >
                        <Plus size={12} />
                        <span>{tx('Opération', 'Log tx', 'معاملة')}</span>
                      </button>
                      <div className="mw-acc-foot-icons">
                        {!acc.isArchived && (
                          <button
                            type="button"
                            className={`icon-btn mw-acc-payout-btn${acc.isPayoutDefault ? ' active' : ''}`}
                            disabled={acc.isPayoutDefault}
                            onClick={() => void updateMoneyAccount(acc.id, { isPayoutDefault: true })}
                            title={
                              acc.isPayoutDefault
                                ? tx(
                                    'Compte par défaut pour les versements Airbnb',
                                    'Default Airbnb payout account',
                                    'الحساب الافتراضي لتحويلات Airbnb'
                                  )
                                : tx(
                                    'Définir comme compte de versements Airbnb',
                                    'Set as Airbnb payout account',
                                    'تعيين كحساب افتراضي لتحويلات Airbnb'
                                  )
                            }
                            aria-label={tx(
                              'Compte de versements Airbnb',
                              'Airbnb payout account',
                              'حساب تحويلات Airbnb'
                            )}
                          >
                            <Landmark size={13} />
                          </button>
                        )}
                        <button
                          type="button"
                          className="icon-btn"
                          onClick={() => openEditAccount(acc)}
                          title={tx('Modifier', 'Edit', 'تعديل')}
                          aria-label={tx('Modifier', 'Edit', 'تعديل')}
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          onClick={() => void updateMoneyAccount(acc.id, { isArchived: !acc.isArchived })}
                          title={
                            acc.isArchived
                              ? tx('Restaurer', 'Restore', 'استعادة')
                              : tx('Archiver', 'Archive', 'أرشفة')
                          }
                          aria-label={
                            acc.isArchived
                              ? tx('Restaurer', 'Restore', 'استعادة')
                              : tx('Archiver', 'Archive', 'أرشفة')
                          }
                        >
                          <Archive size={13} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn mw-acc-del-btn"
                          onClick={() => void handleDeleteAccount(acc)}
                          title={tx('Supprimer', 'Delete', 'حذف')}
                          aria-label={tx('Supprimer', 'Delete', 'حذف')}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 4: MONTHLY BUDGETS */}
      {subTab === 'budgets' && (
        <div className="card">
          <div className="mh-fin-head">
            <div className="mh-fin-head-title">
              <Target size={16} color="#059669" style={{ flexShrink: 0 }} />
              <strong>
                {tx('Budgets mensuels', 'Monthly Budgets', 'الميزانيات الشهرية')} · {formatMonthLabel(budgetMonth, lang)}
              </strong>
            </div>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => openBudgetModal()}>
              <Plus size={13} />
              <span>{tx('Définir un budget', 'Set budget', 'تحديد ميزانية')}</span>
            </button>
          </div>

          {budgetTotals.limit > 0 && (
            <div className="mw-budget-summary">
              <div className="mw-budget-sum-top">
                <span>
                  {tx('Consommé ce mois :', 'Spent this month:', 'المُستهلك هذا الشهر:')}{' '}
                  <strong className="num">{fmtMoney(budgetTotals.spent)}</strong> /{' '}
                  <span className="num">{fmtMoney(budgetTotals.limit)}</span>
                </span>
                <strong
                  className="num"
                  style={{
                    color: budgetTotals.pct >= 100 ? '#dc2626' : budgetTotals.pct >= 75 ? '#d97706' : '#059669',
                  }}
                >
                  {budgetTotals.pct}%
                </strong>
              </div>
              <div className="mw-budget-track lg">
                <span
                  style={{
                    width: `${Math.min(100, budgetTotals.pct)}%`,
                    background: budgetTotals.pct >= 100 ? '#dc2626' : budgetTotals.pct >= 75 ? '#f59e0b' : '#059669',
                  }}
                />
              </div>
            </div>
          )}

          {budgetRows.length === 0 ? (
            <div className="mw-empty-mini">
              <p>
                {tx(
                  'Fixez une limite mensuelle par catégorie (ex : Courses 3 000 DH, Restos 1 500 DH) pour garder le contrôle total.',
                  'Set monthly limits per category (e.g. Groceries 3,000 MAD, Dining 1,500 MAD) to stay in control.',
                  'حدّد سقفًا شهريًا لكل فئة (مثل: البقالة 3,000 د.م.، المطاعم 1,500 د.م.) للبقاء متحكّمًا بالكامل.'
                )}
              </p>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => openBudgetModal('groceries')}>
                <Plus size={13} />
                <span>{tx('Créer mon premier budget', 'Create first budget', 'إنشاء أول ميزانية')}</span>
              </button>
            </div>
          ) : (
            <div className="mw-budget-list">
              {budgetRows.map((b) => {
                const meta = CATEGORY_META[b.category];
                const tone = b.pct >= 100 ? '#dc2626' : b.pct >= 75 ? '#d97706' : '#059669';
                return (
                  <div key={b.id} className="mw-budget-row">
                    <div className="mw-budget-head">
                      <span className="mw-cat-ico" style={{ background: meta.bg, color: meta.color }}>
                        {renderCategoryIcon(b.category, 15)}
                      </span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <strong>{catName(b.category)}</strong>
                        <div className="mw-budget-sub">
                          <span className="num">
                            {fmtMoney(b.spentMad)} / {fmtMoney(b.monthlyLimitMad)}
                          </span>
                          {' · '}
                          <span style={{ color: tone, fontWeight: 700 }}>
                            {b.remainingMad >= 0 ? (
                              ar ? (
                                <>
                                  المتبقي <span className="num">{fmtMoney(b.remainingMad)}</span>
                                </>
                              ) : fr ? (
                                <>
                                  Reste <span className="num">{fmtMoney(b.remainingMad)}</span>
                                </>
                              ) : (
                                <>
                                  <span className="num">{fmtMoney(b.remainingMad)}</span> left
                                </>
                              )
                            ) : ar ? (
                              <>
                                تجاوز بمقدار <span className="num">{fmtMoney(Math.abs(b.remainingMad))}</span>
                              </>
                            ) : fr ? (
                              <>
                                Dépassé de <span className="num">{fmtMoney(Math.abs(b.remainingMad))}</span>
                              </>
                            ) : (
                              <>
                                Over by <span className="num">{fmtMoney(Math.abs(b.remainingMad))}</span>
                              </>
                            )}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => openBudgetModal(b.category)}
                        title={tx('Modifier', 'Edit', 'تعديل')}
                        aria-label={tx('Modifier', 'Edit', 'تعديل')}
                      >
                        <Pencil size={14} />
                      </button>
                    </div>
                    <div className="mw-budget-track">
                      <span style={{ width: `${Math.min(100, b.pct)}%`, background: tone }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* MODAL 1: ADD / EDIT ACCOUNT */}
      {accModalOpen && (
        <div className="modal-backdrop" onClick={() => setAccModalOpen(false)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h2>
                  {editingAccId
                    ? tx('Modifier le compte', 'Edit Account', 'تعديل الحساب')
                    : tx('Nouveau compte', 'New Account', 'حساب جديد')}
                </h2>
                <div style={{ fontSize: 12.2, color: 'var(--text-muted)', marginTop: 2 }}>
                  {tx(
                    'Banque, espèces, épargne, carte ou portefeuille (CIH, Attijari, Revolut, Payoneer...).',
                    'Bank, cash, savings, card, or digital wallet (CIH, Revolut, Payoneer, etc.).',
                    'بنك، نقد، ادّخار، بطاقة أو محفظة إلكترونية (CIH، التجاري، Revolut، Payoneer...).'
                  )}
                </div>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setAccModalOpen(false)}
                aria-label={tx('Fermer', 'Close', 'إغلاق')}
              >
                <X size={16} />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveAccount(e)}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="form-field full">
                    <label>{tx('Nom du compte *', 'Account name *', 'اسم الحساب *')}</label>
                    <input
                      className="input"
                      required
                      placeholder={tx('Ex : CIH Bank Principal', 'e.g. CIH Main Account', 'مثال: حساب CIH الرئيسي')}
                      value={accForm.name}
                      onChange={(e) => setAccForm({ ...accForm, name: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label>{tx('Type', 'Type', 'النوع')}</label>
                    <select
                      className="select"
                      value={accForm.type}
                      onChange={(e) => setAccForm({ ...accForm, type: e.target.value as MoneyAccountType })}
                    >
                      {ACCOUNT_TYPES.map((t) => (
                        <option key={t.id} value={t.id}>
                          {accTypeName(t.id)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-field">
                    <label>{tx('Devise', 'Currency', 'العملة')}</label>
                    <select
                      className="select"
                      value={accForm.currency}
                      onChange={(e) => setAccForm({ ...accForm, currency: e.target.value as Currency })}
                    >
                      {CURRENCY_LIST.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-field">
                    <label>{tx('Solde initial', 'Starting balance', 'الرصيد الابتدائي')}</label>
                    <input
                      type="number"
                      step="0.01"
                      className="input"
                      value={accForm.initialBalance}
                      onChange={(e) => setAccForm({ ...accForm, initialBalance: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label>{tx('4 derniers chiffres (opt.)', 'Last 4 digits (opt.)', 'آخر 4 أرقام (اختياري)')}</label>
                    <input
                      className="input mono"
                      maxLength={8}
                      placeholder="4821"
                      value={accForm.lastFour}
                      onChange={(e) => setAccForm({ ...accForm, lastFour: e.target.value })}
                    />
                  </div>
                  <div className="form-field full">
                    <label>{tx('Couleur', 'Color', 'اللون')}</label>
                    <div className="mw-color-row">
                      {ACCOUNT_COLORS.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          className={`mw-color-dot ${accForm.color === hex ? 'active' : ''}`}
                          style={{ background: hex }}
                          onClick={() => setAccForm({ ...accForm, color: hex })}
                          aria-label={hex}
                        />
                      ))}
                    </div>
                  </div>
                  <div className="form-field full">
                    <label>{tx('Notes (optionnel)', 'Notes (optional)', 'ملاحظات (اختياري)')}</label>
                    <input
                      className="input"
                      placeholder={tx(
                        'Ex : Compte réservé aux charges & impôts',
                        'e.g. Dedicated savings account',
                        'مثال: حساب مخصّص للمصاريف والضرائب'
                      )}
                      value={accForm.notes}
                      onChange={(e) => setAccForm({ ...accForm, notes: e.target.value })}
                    />
                  </div>
                  <div className="form-field full">
                    <label className={`mw-checkbox-card ${accForm.includeInTotal ? 'checked' : ''}`}>
                      <input
                        type="checkbox"
                        checked={accForm.includeInTotal}
                        onChange={(e) => setAccForm({ ...accForm, includeInTotal: e.target.checked })}
                      />
                      <div>
                        <strong>
                          {tx(
                            'Inclure ce compte dans le solde total',
                            'Include this account in total balance',
                            'إدراج هذا الحساب في الرصيد الإجمالي'
                          )}
                        </strong>
                        <span>
                          {tx(
                            'Décochez pour suivre ce compte séparément sans l’additionner au total affiché en haut de Mon Argent.',
                            'Uncheck to track this account separately without adding its balance to your main total.',
                            'ألغِ التحديد لتتبّع هذا الحساب منفصلًا دون إضافته إلى الرصيد الإجمالي في أعلى أموالي.'
                          )}
                        </span>
                      </div>
                    </label>
                  </div>
                  <div className="form-field full">
                    <label className={`mw-checkbox-card ${accForm.isPayoutDefault ? 'checked' : ''}`}>
                      <input
                        type="checkbox"
                        checked={accForm.isPayoutDefault}
                        onChange={(e) => setAccForm({ ...accForm, isPayoutDefault: e.target.checked })}
                      />
                      <div>
                        <strong>
                          {tx(
                            'Recevoir les versements Airbnb & réservations ici',
                            'Receive Airbnb & reservation payouts here',
                            'استلام تحويلات Airbnb والحجوزات في هذا الحساب'
                          )}
                        </strong>
                        <span>
                          {tx(
                            'Dès qu’un séjour ou remboursement passe en « Reçu », le montant net est crédité automatiquement sur ce compte.',
                            'Whenever a stay or refund is marked Paid, the net payout is automatically credited to this account.',
                            'عندما تصبح إقامة أو استرداد بحالة «مُستلم»، يُودع صافي المبلغ تلقائيًا في هذا الحساب.'
                          )}
                        </span>
                      </div>
                    </label>
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setAccModalOpen(false)}>
                  {tx('Annuler', 'Cancel', 'إلغاء')}
                </button>
                <button type="submit" className="btn btn-primary" disabled={savingAcc}>
                  {savingAcc ? <Loader2 size={14} className="spin" /> : <CheckCircle2 size={14} />}
                  <span>
                    {savingAcc
                      ? tx('Enregistrement...', 'Saving...', 'جارٍ الحفظ...')
                      : tx('Enregistrer', 'Save', 'حفظ')}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: ADD / EDIT TRANSACTION */}
      {txModalOpen && (
        <div className="modal-backdrop" onClick={() => setTxModalOpen(false)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 560 }}>
            <div className="modal-header">
              <div>
                <h2>
                  {editingTxId
                    ? tx('Modifier l’opération', 'Edit Transaction', 'تعديل المعاملة')
                    : txForm.sourceType === 'investment_out' || txForm.sourceType === 'investment_in'
                      ? tx('Capital / Investissement', 'Capital / Investment', 'رأس المال / استثمار')
                      : txForm.type === 'income'
                        ? tx('Nouveau revenu', 'New Income', 'مدخول جديد')
                        : txForm.type === 'transfer'
                          ? tx('Transfert entre comptes', 'Transfer Between Accounts', 'تحويل بين الحسابات')
                          : tx('Nouvelle dépense', 'New Expense', 'مصروف جديد')}
                </h2>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setTxModalOpen(false)}
                aria-label={tx('Fermer', 'Close', 'إغلاق')}
              >
                <X size={16} />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveTx(e)}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {(() => {
                  const isCapMode =
                    txForm.type === 'transfer' &&
                    (txForm.sourceType === 'investment_out' || txForm.sourceType === 'investment_in');
                  return (
                    <>
                      <div className="mw-type-switch">
                        {(['expense', 'income', 'transfer'] as MoneyTxType[]).map((tp) => (
                          <button
                            key={tp}
                            type="button"
                            className={`${tp} ${!isCapMode && txForm.type === tp ? 'active' : ''}`}
                            disabled={tp === 'transfer' && activeAccounts.length < 2}
                            onClick={() => {
                              const otherAcc = activeAccounts.find((a) => a.id !== txForm.accountId);
                              setTxForm({
                                ...txForm,
                                type: tp,
                                sourceType: '',
                                category:
                                  tp === 'income'
                                    ? INCOME_CATEGORIES.includes(txForm.category)
                                      ? txForm.category
                                      : 'marrakechhost'
                                    : tp === 'transfer'
                                      ? 'transfer'
                                      : EXPENSE_CATEGORIES.includes(txForm.category)
                                        ? txForm.category
                                        : 'groceries',
                                toAccountId: tp === 'transfer' ? txForm.toAccountId || otherAcc?.id || '' : '',
                              });
                            }}
                          >
                            {tp === 'expense'
                              ? tx('Dépense', 'Expense', 'مصروف')
                              : tp === 'income'
                                ? tx('Revenu', 'Income', 'مدخول')
                                : tx('Transfert', 'Transfer', 'تحويل')}
                          </button>
                        ))}
                        <button
                          type="button"
                          className={`capital ${isCapMode ? 'active' : ''}`}
                          onClick={() => {
                            const savingsAcc = activeAccounts.find((a) => a.type === 'savings');
                            setTxForm({
                              ...txForm,
                              type: 'transfer',
                              sourceType:
                                txForm.sourceType === 'investment_in'
                                  ? 'investment_in'
                                  : 'investment_out',
                              category: 'investment',
                              toAccountId: '',
                              accountId: txForm.accountId || savingsAcc?.id || activeAccounts[0]?.id || '',
                              merchant: txForm.merchant || tx('Capital Change', 'Exchange Capital', 'رأس مال الصرف'),
                            });
                          }}
                        >
                          {tx('Capital', 'Capital', 'رأس المال')}
                        </button>
                      </div>

                      {isCapMode && (
                        <>
                          <div className="mw-cap-dir-switch" role="group">
                            <button
                              type="button"
                              className={`mw-cap-dir-btn out ${txForm.sourceType === 'investment_out' ? 'active' : ''}`}
                              onClick={() => setTxForm({ ...txForm, sourceType: 'investment_out' })}
                            >
                              <ArrowUpRight size={14} className="rtl-flip" />
                              <span>
                                {tx('Sortie → Invest.', 'Out → Invest.', 'خروج ← استثمار')}
                              </span>
                            </button>
                            <button
                              type="button"
                              className={`mw-cap-dir-btn in ${txForm.sourceType === 'investment_in' ? 'active' : ''}`}
                              onClick={() => setTxForm({ ...txForm, sourceType: 'investment_in' })}
                            >
                              <ArrowDownLeft size={14} className="rtl-flip" />
                              <span>
                                {tx('← Retour compte', '← Return cash', '→ استرجاع للحساب')}
                              </span>
                            </button>
                          </div>
                          <div className="mw-cap-info-box">
                            {txForm.sourceType === 'investment_in' ? (
                              <span>
                                {ar ? (
                                  <>
                                    <strong>لا يُحتسب كمدخول:</strong> يعود رأس المال المُستثمر ببساطة إلى الحساب المحدّد.
                                  </>
                                ) : fr ? (
                                  <>
                                    <strong>Non compté comme revenu :</strong> votre capital revient simplement sur le compte sélectionné.
                                  </>
                                ) : (
                                  <>
                                    <strong>Not counted as income:</strong> your deployed capital simply returns to the selected account.
                                  </>
                                )}
                              </span>
                            ) : (
                              <span>
                                {ar ? (
                                  <>
                                    <strong>لا يُحتسب كمصروف:</strong> يُخصم من الحساب لكنه يبقى ضمن <strong>رأس المال المستثمر</strong> (صافي الثروة لا يتغيّر).
                                  </>
                                ) : fr ? (
                                  <>
                                    <strong>Non compté comme dépense :</strong> déduit du compte mais conservé dans votre <strong>Capital investi</strong> (patrimoine inchangé).
                                  </>
                                ) : (
                                  <>
                                    <strong>Not counted as an expense:</strong> deducted from the account but tracked in <strong>Deployed capital</strong> (net worth unchanged).
                                  </>
                                )}
                              </span>
                            )}
                          </div>
                        </>
                      )}

                      {/* Big Amount Input */}
                      <div className="mw-amount-box">
                        <input
                          type="text"
                          inputMode="decimal"
                          autoComplete="off"
                          required
                          placeholder="0.00"
                          value={txForm.amount}
                          onChange={(e) => setTxForm({ ...txForm, amount: sanitizeDecimalInput(e.target.value, 2) })}
                        />
                        <span className="mw-amount-cur" dir="ltr">{txModalCurrency}</span>
                      </div>
                      {txModalMadPreview !== null && (
                        <div style={{ fontSize: 12, color: 'var(--text-muted)', textAlign: 'center', marginTop: -8 }}>
                          ≈ <span className="num">{formatMoney(txModalMadPreview, 'MAD', lang)}</span> (
                          {tx('converti automatiquement', 'auto-converted', 'تحويل تلقائي')})
                        </div>
                      )}

                      {isCapMode && (
                        <div className="mw-cs-chips" style={{ justifyContent: 'center' }}>
                          {(ar
                            ? ['رأس مال الصرف', 'رصيد العملات', 'استثمار آخر']
                            : fr
                              ? ['Capital Change', 'Stock Devises', 'Autre invest.']
                              : ['Exchange Capital', 'FX Stock', 'Other invest.']
                          ).map((tag) => (
                            <button
                              key={tag}
                              type="button"
                              className={`mw-cs-chip ${txForm.merchant === tag ? 'selected' : ''}`}
                              onClick={() =>
                                setTxForm({
                                  ...txForm,
                                  merchant: tag,
                                  title:
                                    txForm.title ||
                                    (txForm.sourceType === 'investment_in'
                                      ? tx(`Retour ${tag}`, `${tag} return`, `استرجاع ${tag}`)
                                      : tag),
                                })
                              }
                            >
                              {tag}
                            </button>
                          ))}
                        </div>
                      )}
                    </>
                  );
                })()}

                <div className="form-grid">
                  {(() => {
                    const isCapMode =
                      txForm.type === 'transfer' &&
                      (txForm.sourceType === 'investment_out' || txForm.sourceType === 'investment_in');
                    const getAccBal = (a: MoneyAccount) => {
                      const st = accountStats.get(a.id);
                      return st ? st.completedBalance : a.initialBalance;
                    };
                    const fmtAccOpt = (a: MoneyAccount) =>
                      `${a.name} — \u2066${fmtNative(getAccBal(a), a.currency)}\u2069`;
                    const enteredAmt = parseDecimalInput(txForm.amount);
                    const hasValidAmt = Number.isFinite(enteredAmt) && enteredAmt > 0;
                    const srcAcc = accountById.get(txForm.accountId);
                    const dstAcc = !isCapMode && txForm.type === 'transfer'
                      ? accountById.get(txForm.toAccountId)
                      : undefined;
                    const isSrcInflow = isCapMode && txForm.sourceType === 'investment_in';
                    const srcBal = srcAcc ? getAccBal(srcAcc) : 0;
                    const srcNext = srcAcc && hasValidAmt
                      ? isSrcInflow
                        ? srcBal + enteredAmt
                        : txForm.type === 'income'
                          ? srcBal + enteredAmt
                          : srcBal - enteredAmt
                      : null;
                    const dstBal = dstAcc ? getAccBal(dstAcc) : 0;
                    const dstCredited = dstAcc && srcAcc && hasValidAmt
                      ? srcAcc.currency === dstAcc.currency
                        ? enteredAmt
                        : convertBetweenCurrencies(enteredAmt, srcAcc.currency, dstAcc.currency, rates)
                      : 0;
                    const dstNext = dstAcc && hasValidAmt ? dstBal + dstCredited : null;
                    return (
                      <>
                        <div className="form-field">
                          <label>
                            {isCapMode
                              ? txForm.sourceType === 'investment_in'
                                ? tx('Compte crédité *', 'Account credited *', 'الحساب المُودَع فيه *')
                                : tx(
                                    'Compte débité (ex : Épargne) *',
                                    'From account (e.g. Savings) *',
                                    'الحساب المخصوم منه (مثل: الادّخار) *'
                                  )
                              : txForm.type === 'transfer'
                                ? tx('Compte source *', 'From account *', 'الحساب المصدر *')
                                : tx('Compte *', 'Account *', 'الحساب *')}
                          </label>
                          <select
                            className="select"
                            required
                            value={txForm.accountId}
                            onChange={(e) => {
                              const nextSrcId = e.target.value;
                              const nextTo =
                                txForm.type === 'transfer' && !isCapMode && txForm.toAccountId === nextSrcId
                                  ? accounts.find((a) => a.id !== nextSrcId)?.id || ''
                                  : txForm.toAccountId;
                              setTxForm({ ...txForm, accountId: nextSrcId, toAccountId: nextTo });
                            }}
                          >
                            {accounts.map((a) => (
                              <option key={a.id} value={a.id}>
                                {fmtAccOpt(a)}
                              </option>
                            ))}
                          </select>
                          {srcAcc && (
                            <div className="mw-acc-bal-hint">
                              <span>
                                {tx('Solde :', 'Balance:', 'الرصيد:')}{' '}
                                <strong className="num">{fmtNative(srcBal, srcAcc.currency)}</strong>
                              </span>
                              {!editingTxId && srcNext !== null && (
                                <span className={srcNext < 0 ? 'neg' : 'after'}>
                                  {ar ? '←' : '→'} <span className="num">{fmtNative(srcNext, srcAcc.currency)}</span>
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        {txForm.type === 'transfer' && !isCapMode ? (
                          <div className="form-field">
                            <label>{tx('Compte destination *', 'To account *', 'الحساب المستلم *')}</label>
                            <select
                              className="select"
                              required
                              value={txForm.toAccountId}
                              onChange={(e) => setTxForm({ ...txForm, toAccountId: e.target.value })}
                            >
                              {accounts
                                .filter((a) => a.id !== txForm.accountId)
                                .map((a) => (
                                  <option key={a.id} value={a.id}>
                                    {fmtAccOpt(a)}
                                  </option>
                                ))}
                            </select>
                            {dstAcc && (
                              <div className="mw-acc-bal-hint">
                                <span>
                                  {tx('Solde :', 'Balance:', 'الرصيد:')}{' '}
                                  <strong className="num">{fmtNative(dstBal, dstAcc.currency)}</strong>
                                </span>
                                {!editingTxId && dstNext !== null && (
                                  <span className="pos">
                                    {ar ? '←' : '→'} <span className="num">{fmtNative(dstNext, dstAcc.currency)}</span>
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="form-field">
                            <label>{tx('Titre / Libellé', 'Title', 'العنوان / الوصف')}</label>
                            <input
                              className="input"
                              placeholder={
                                isCapMode
                                  ? tx(
                                      'Ex : Capital Change (3 000 €)',
                                      'e.g. Exchange capital (€3,000)',
                                      'مثال: رأس مال الصرف (3,000 €)'
                                    )
                                  : txForm.type === 'income'
                                    ? tx('Ex : Virement Airbnb', 'e.g. Airbnb payout', 'مثال: تحويل Airbnb')
                                    : tx('Ex : Courses Marjane', 'e.g. Marjane groceries', 'مثال: بقالة مرجان')
                              }
                              value={txForm.title}
                              onChange={(e) => setTxForm({ ...txForm, title: e.target.value })}
                            />
                          </div>
                        )}
                      </>
                    );
                  })()}

                  {txForm.type !== 'transfer' && (
                    <div className="form-field full">
                      <label>{tx('Catégorie', 'Category', 'الفئة')}</label>
                      <div className="mw-cat-picker">
                        {(txForm.type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES).map((cat) => {
                          const meta = CATEGORY_META[cat];
                          const active = txForm.category === cat;
                          return (
                            <button
                              key={cat}
                              type="button"
                              className={`mw-cat-pick ${active ? 'active' : ''}`}
                              style={
                                active
                                  ? { background: meta.bg, borderColor: meta.color, color: meta.color }
                                  : undefined
                              }
                              onClick={() => setTxForm({ ...txForm, category: cat })}
                            >
                              {renderCategoryIcon(cat, 13)}
                              <span>{catName(cat)}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="form-field">
                    <label>{tx('Date *', 'Date *', 'التاريخ *')}</label>
                    <input
                      type="date"
                      className="input"
                      required
                      value={txForm.date}
                      onChange={(e) => setTxForm({ ...txForm, date: e.target.value })}
                    />
                  </div>

                  <div className="form-field">
                    <label>{tx('Statut', 'Status', 'الحالة')}</label>
                    <select
                      className="select"
                      value={txForm.status}
                      onChange={(e) => setTxForm({ ...txForm, status: e.target.value as MoneyTxStatus })}
                    >
                      <option value="completed">{tx('Validé / Payé', 'Completed', 'مُكتمل / مدفوع')}</option>
                      <option value="pending">{tx('En attente', 'Pending', 'قيد الانتظار')}</option>
                    </select>
                  </div>

                  {txForm.type !== 'transfer' && (
                    <div className="form-field full">
                      <label>
                        {tx(
                          'Bénéficiaire / Commerce (optionnel)',
                          'Merchant / Source (optional)',
                          'المستفيد / المتجر (اختياري)'
                        )}
                      </label>
                      <input
                        className="input"
                        placeholder={tx(
                          'Ex : Marjane, Shell, Airbnb...',
                          'e.g. Marjane, Shell, Airbnb...',
                          'مثال: مرجان، شيل، Airbnb...'
                        )}
                        value={txForm.merchant}
                        onChange={(e) => setTxForm({ ...txForm, merchant: e.target.value })}
                      />
                    </div>
                  )}

                  <div className="form-field full">
                    <label>{tx('Notes (optionnel)', 'Notes (optional)', 'ملاحظات (اختياري)')}</label>
                    <input
                      className="input"
                      placeholder={tx('Détail utile pour vous...', 'Optional memo...', 'ملاحظة اختيارية...')}
                      value={txForm.notes}
                      onChange={(e) => setTxForm({ ...txForm, notes: e.target.value })}
                    />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setTxModalOpen(false)}>
                  {tx('Annuler', 'Cancel', 'إلغاء')}
                </button>
                <button type="submit" className="btn btn-primary" disabled={savingTx}>
                  {savingTx ? <Loader2 size={14} className="spin" /> : <CheckCircle2 size={14} />}
                  <span>
                    {savingTx
                      ? tx('Enregistrement...', 'Saving...', 'جارٍ الحفظ...')
                      : tx('Enregistrer', 'Save', 'حفظ')}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: SET / EDIT BUDGET */}
      {budgetModalOpen && (
        <div className="modal-backdrop" onClick={() => setBudgetModalOpen(false)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h2>{tx('Budget mensuel', 'Monthly Budget', 'الميزانية الشهرية')}</h2>
                <div style={{ fontSize: 12.2, color: 'var(--text-muted)', marginTop: 2 }}>
                  {tx(
                    'Mettez 0 pour supprimer ce budget.',
                    'Enter 0 to remove this budget.',
                    'أدخل 0 لحذف هذه الميزانية.'
                  )}
                </div>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setBudgetModalOpen(false)}
                aria-label={tx('Fermer', 'Close', 'إغلاق')}
              >
                <X size={16} />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveBudget(e)}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="form-field full">
                    <label>{tx('Catégorie de dépense', 'Expense category', 'فئة المصروف')}</label>
                    <select
                      className="select"
                      value={budgetForm.category}
                      onChange={(e) => {
                        const cat = e.target.value as MoneyCategory;
                        const existing = budgets.find((b) => b.category === cat);
                        setBudgetForm({
                          category: cat,
                          limitMad: existing ? String(existing.monthlyLimitMad) : '',
                        });
                      }}
                    >
                      {EXPENSE_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {catName(cat)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-field full">
                    <label>{tx('Limite mensuelle (MAD)', 'Monthly limit (MAD)', 'الحدّ الشهري (د.م.)')}</label>
                    <input
                      type="number"
                      step="1"
                      min="0"
                      className="input"
                      required
                      placeholder={tx('Ex : 3000', 'e.g. 3000', 'مثال: 3000')}
                      value={budgetForm.limitMad}
                      onChange={(e) => setBudgetForm({ ...budgetForm, limitMad: e.target.value })}
                    />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setBudgetModalOpen(false)}>
                  {tx('Annuler', 'Cancel', 'إلغاء')}
                </button>
                <button type="submit" className="btn btn-primary" disabled={savingBudget}>
                  {savingBudget ? <Loader2 size={14} className="spin" /> : <CheckCircle2 size={14} />}
                  <span>{tx('Enregistrer', 'Save', 'حفظ')}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
