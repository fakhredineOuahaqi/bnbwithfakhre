import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Banknote,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  EyeOff,
  List,
  Pencil,
  Plus,
  Search,
  Target,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import type { CaisseEntry, Currency } from '../types';
import { useApp } from '../context/AppContext';
import { useConfirm } from '../context/confirmContext';
import {
  CURRENCY_META,
  formatCompactMoney,
  formatDate,
  formatMoney,
  formatMonthLabel,
  formatShortMonth,
} from '../utils/currency';
import { getTodayIso } from '../utils/contractMath';
import { parseDecimalInput, sanitizeDecimalInput } from '../utils/numberInput';
import { CaisseDealsTab } from './CaisseDealsTab';

type CaisseView = 'progression' | 'deals' | 'calendar' | 'history';

const DEFAULT_RATES: Record<Currency, number> = {
  MAD: 1,
  EUR: 1 / 10.85,
  USD: 1 / 10.0,
  GBP: 1 / 12.75,
};

const QUICK_AMOUNTS = [50, 100, 200, 500];
const GOAL_PRESETS_MAD = [2000, 3000, 5000, 8000, 10000];
const CURRENCIES: Currency[] = ['MAD', 'EUR', 'USD', 'GBP'];

function shiftMonth(monthStr: string, delta: number): string {
  const [y, m] = monthStr.split('-').map(Number);
  const d = new Date(y, (m || 1) - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function getDaysInMonth(monthStr: string): number {
  const [y, m] = monthStr.split('-').map(Number);
  return new Date(y, m || 1, 0).getDate();
}

function getFirstWeekdayMon(monthStr: string): number {
  const [y, m] = monthStr.split('-').map(Number);
  const day = new Date(y, (m || 1) - 1, 1).getDay(); // 0=Sun..6=Sat
  return (day + 6) % 7; // 0=Mon..6=Sun
}

function toCsvCell(val: string | number): string {
  const s = String(val ?? '');
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replaceAll('"', '""')}"`;
}

function convertToMadPreview(
  amount: number,
  currency: Currency,
  rates: Record<Currency, number>
): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  if (currency === 'MAD') return Math.round(amount * 100) / 100;
  const rate = rates[currency] > 0 ? rates[currency] : DEFAULT_RATES[currency];
  return Math.round((amount / rate) * 100) / 100;
}

export const CaissePage: React.FC = () => {
  const {
    state,
    addCaisseEntry,
    updateCaisseEntry,
    deleteCaisseEntry,
    setCaisseMonthlyGoal,
  } = useApp();
  const confirm = useConfirm();
  const lang = state.language;
  const ar = lang === 'ar';
  const fr = lang === 'fr';
  const tx = (f: string, e: string, a: string) => (ar ? a : fr ? f : e);
  const numLocale = ar ? 'ar-MA-u-nu-latn' : fr ? 'fr-FR' : 'en-US';
  const displayCur = state.currency;

  const [todayIso] = useState(() => getTodayIso());
  const currentMonthIso = todayIso.slice(0, 7);

  const [selectedMonth, setSelectedMonth] = useState<string>(() => todayIso.slice(0, 7));
  const [view, setView] = useState<CaisseView>('progression');
  const [hideBalances, setHideBalances] = useState(false);
  const [focusDealId, setFocusDealId] = useState<string | null>(null);

  // Quick-add form state
  const [quickDate, setQuickDate] = useState<string>(() => todayIso);
  const [quickAmount, setQuickAmount] = useState<string>('');
  const [quickCurrency, setQuickCurrency] = useState<Currency>('MAD');
  const [quickNotes, setQuickNotes] = useState<string>('');
  const [savingQuick, setSavingQuick] = useState(false);
  const amountInputRef = useRef<HTMLInputElement | null>(null);

  // Selected day for chart / calendar inspection
  const [focusedDay, setFocusedDay] = useState<string>(() => todayIso);

  // History search
  const [searchQuery, setSearchQuery] = useState('');

  // Edit entry modal state
  const [editingEntry, setEditingEntry] = useState<CaisseEntry | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editAmount, setEditAmount] = useState('');
  const [editCurrency, setEditCurrency] = useState<Currency>('MAD');
  const [editNotes, setEditNotes] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Goal modal state
  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [goalInput, setGoalInput] = useState('');
  const [savingGoal, setSavingGoal] = useState(false);

  const rates = useMemo<Record<Currency, number>>(
    () => ({
      ...DEFAULT_RATES,
      ...(state.exchangeRates || {}),
      MAD: 1,
    }),
    [state.exchangeRates]
  );

  const entries = useMemo(
    () => (Array.isArray(state.caisseEntries) ? state.caisseEntries : []),
    [state.caisseEntries]
  );
  // Strictly separate daily "Extra du jour" from FX / Investment deals revenue
  const extraEntries = useMemo(
    () => entries.filter((e) => !e.dealId),
    [entries]
  );
  const deals = useMemo(
    () => (Array.isArray(state.caisseDeals) ? state.caisseDeals : []),
    [state.caisseDeals]
  );
  const soldDeals = useMemo(
    () => deals.filter((d) => d.status === 'sold'),
    [deals]
  );
  const openDealsCount = useMemo(
    () => deals.filter((d) => d.status === 'open').length,
    [deals]
  );
  const goalMad = Math.max(0, Number(state.caisseMonthlyGoalMad ?? 0));

  const focusMonth = selectedMonth === 'all' ? currentMonthIso : selectedMonth;

  // Map daily totals strictly for Extra du jour
  const dayTotalsAll = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of extraEntries) {
      map.set(e.date, Math.round(((map.get(e.date) ?? 0) + (Number(e.amountMad) || 0)) * 100) / 100);
    }
    return map;
  }, [extraEntries]);

  // Scoped Extra du jour entries by selectedMonth (or all)
  const scopedEntries = useMemo(() => {
    if (selectedMonth === 'all') return extraEntries;
    return extraEntries.filter((e) => e.month === selectedMonth);
  }, [extraEntries, selectedMonth]);

  // Separate Change / Investment deal revenue metrics (tracked independently from Extra du jour)
  const scopedSoldDeals = useMemo(() => {
    if (selectedMonth === 'all') return soldDeals;
    return soldDeals.filter((d) => d.month === selectedMonth);
  }, [soldDeals, selectedMonth]);

  const dealMonthTotals = useMemo(() => {
    const map = new Map<string, number>();
    for (const d of soldDeals) {
      const m = d.month || (d.sellDate || d.dealDate).slice(0, 7);
      map.set(m, Math.round(((map.get(m) ?? 0) + (Number(d.profitMad) || 0)) * 100) / 100);
    }
    return map;
  }, [soldDeals]);

  const dealScopedStats = useMemo(() => {
    const profitMad = Math.round(scopedSoldDeals.reduce((s, d) => s + (Number(d.profitMad) || 0), 0) * 100) / 100;
    const costMad = Math.round(scopedSoldDeals.reduce((s, d) => s + (Number(d.costMad) || 0), 0) * 100) / 100;
    const count = scopedSoldDeals.length;
    const avgProfitMad = count > 0 ? Math.round((profitMad / count) * 100) / 100 : 0;
    let bestMad = 0;
    let bestDate = '';
    for (const d of scopedSoldDeals) {
      const p = Number(d.profitMad) || 0;
      if (bestDate === '' || p > bestMad) {
        bestMad = p;
        bestDate = d.sellDate || d.dealDate;
      }
    }
    return { profitMad, costMad, count, avgProfitMad, bestMad, bestDate };
  }, [scopedSoldDeals]);

  const dealTodayStats = useMemo(() => {
    let profitMad = 0;
    let count = 0;
    for (const d of soldDeals) {
      if ((d.sellDate || d.dealDate) === todayIso) {
        profitMad += Number(d.profitMad) || 0;
        count += 1;
      }
    }
    return { profitMad: Math.round(profitMad * 100) / 100, count };
  }, [soldDeals, todayIso]);

  const dealAllTimeMad = useMemo(
    () => Math.round(soldDeals.reduce((s, d) => s + (Number(d.profitMad) || 0), 0) * 100) / 100,
    [soldDeals]
  );

  const dealMonthsCount = dealMonthTotals.size;

  // Month stats (strictly Extra du jour across all recorded months)
  const monthlySummaries = useMemo(() => {
    const byMonth = new Map<
      string,
      {
        month: string;
        totalMad: number;
        count: number;
        days: Map<string, number>;
      }
    >();
    for (const e of extraEntries) {
      const m = e.month || e.date.slice(0, 7);
      let bucket = byMonth.get(m);
      if (!bucket) {
        bucket = { month: m, totalMad: 0, count: 0, days: new Map() };
        byMonth.set(m, bucket);
      }
      const amt = Number(e.amountMad) || 0;
      bucket.totalMad = Math.round((bucket.totalMad + amt) * 100) / 100;
      bucket.count += 1;
      bucket.days.set(e.date, Math.round(((bucket.days.get(e.date) ?? 0) + amt) * 100) / 100);
    }
    return [...byMonth.values()]
      .map((b) => {
        const activeDays = b.days.size;
        let bestDay = '';
        let bestMad = 0;
        for (const [d, v] of b.days.entries()) {
          if (v > bestMad) {
            bestMad = v;
            bestDay = d;
          }
        }
        return {
          month: b.month,
          totalMad: b.totalMad,
          count: b.count,
          activeDays,
          avgPerDayMad: activeDays > 0 ? Math.round((b.totalMad / activeDays) * 100) / 100 : 0,
          bestDay,
          bestMad,
        };
      })
      .sort((a, b) => b.month.localeCompare(a.month));
  }, [extraEntries]);

  const monthTotalByKey = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of monthlySummaries) m.set(s.month, s.totalMad);
    return m;
  }, [monthlySummaries]);

  // Scoped KPIs (Extra du jour ONLY)
  const scopedStats = useMemo(() => {
    let totalMad = 0;
    const byDay = new Map<string, number>();
    const byCurrency = new Map<Currency, { original: number; mad: number; count: number }>();

    for (const e of scopedEntries) {
      const amtMad = Number(e.amountMad) || 0;
      totalMad += amtMad;
      byDay.set(e.date, Math.round(((byDay.get(e.date) ?? 0) + amtMad) * 100) / 100);
      const curBucket = byCurrency.get(e.currency) ?? { original: 0, mad: 0, count: 0 };
      curBucket.original = Math.round((curBucket.original + (Number(e.originalAmount) || 0)) * 100) / 100;
      curBucket.mad = Math.round((curBucket.mad + amtMad) * 100) / 100;
      curBucket.count += 1;
      byCurrency.set(e.currency, curBucket);
    }

    totalMad = Math.round(totalMad * 100) / 100;
    const activeDays = byDay.size;
    let bestDay = '';
    let bestMad = 0;
    for (const [d, v] of byDay.entries()) {
      if (v > bestMad) {
        bestMad = v;
        bestDay = d;
      }
    }

    return {
      totalMad,
      count: scopedEntries.length,
      activeDays,
      avgPerDayMad: activeDays > 0 ? Math.round((totalMad / activeDays) * 100) / 100 : 0,
      bestDay,
      bestMad,
      byDay,
      byCurrency,
    };
  }, [scopedEntries]);

  const todayStats = useMemo(() => {
    let total = 0;
    let count = 0;
    for (const e of extraEntries) {
      if (e.date === todayIso) {
        total += Number(e.amountMad) || 0;
        count += 1;
      }
    }
    return { totalMad: Math.round(total * 100) / 100, count };
  }, [extraEntries, todayIso]);

  const allTimeTotalMad = useMemo(
    () => Math.round(extraEntries.reduce((s, e) => s + (Number(e.amountMad) || 0), 0) * 100) / 100,
    [extraEntries]
  );

  // Month-over-month delta (Extra du jour vs Change separately)
  const prevMonthKey = selectedMonth === 'all' ? null : shiftMonth(selectedMonth, -1);
  const prevMonthTotalMad = prevMonthKey ? (monthTotalByKey.get(prevMonthKey) ?? 0) : 0;
  const prevDealMonthMad = prevMonthKey ? (dealMonthTotals.get(prevMonthKey) ?? 0) : 0;
  const momDeltaPct =
    prevMonthKey && prevMonthTotalMad > 0
      ? Math.round(((scopedStats.totalMad - prevMonthTotalMad) / prevMonthTotalMad) * 100)
      : null;

  // Goal progress (applies to selected month)
  const goalProgress = useMemo(() => {
    if (goalMad <= 0 || selectedMonth === 'all') return null;
    const pct = Math.round((scopedStats.totalMad / goalMad) * 100);
    const barPct = Math.min(100, Math.max(0, pct));
    const diffMad = Math.round((goalMad - scopedStats.totalMad) * 100) / 100;
    return { pct, barPct, diffMad, reached: scopedStats.totalMad >= goalMad };
  }, [goalMad, scopedStats.totalMad, selectedMonth]);

  // Daily bar chart data (for focusMonth)
  const dailyBars = useMemo(() => {
    const count = getDaysInMonth(focusMonth);
    const items: { date: string; day: number; totalMad: number }[] = [];
    let maxMad = 0;
    for (let d = 1; d <= count; d += 1) {
      const date = `${focusMonth}-${String(d).padStart(2, '0')}`;
      const val = dayTotalsAll.get(date) ?? 0;
      if (val > maxMad) maxMad = val;
      items.push({ date, day: d, totalMad: val });
    }
    const paceMad = goalMad > 0 ? Math.round((goalMad / count) * 100) / 100 : 0;
    if (paceMad > maxMad) maxMad = paceMad;
    return { items, maxMad: maxMad > 0 ? maxMad : 100, paceMad, daysInMonth: count };
  }, [focusMonth, dayTotalsAll, goalMad]);

  // 6-month trend bars
  const sixMonthBars = useMemo(() => {
    const list: { month: string; label: string; totalMad: number }[] = [];
    let maxMad = 0;
    for (let i = -5; i <= 0; i += 1) {
      const m = shiftMonth(focusMonth, i);
      const total = monthTotalByKey.get(m) ?? 0;
      if (total > maxMad) maxMad = total;
      list.push({
        month: m,
        label: formatShortMonth(m, lang),
        totalMad: total,
      });
    }
    if (goalMad > maxMad) maxMad = goalMad;
    return { list, maxMad: maxMad > 0 ? maxMad : 100 };
  }, [focusMonth, monthTotalByKey, goalMad, lang]);

  // Calendar grid (Mon–Sun)
  const calendarCells = useMemo(() => {
    const leadEmpty = getFirstWeekdayMon(focusMonth);
    const count = getDaysInMonth(focusMonth);
    let maxVal = 0;
    for (let d = 1; d <= count; d += 1) {
      const v = dayTotalsAll.get(`${focusMonth}-${String(d).padStart(2, '0')}`) ?? 0;
      if (v > maxVal) maxVal = v;
    }
    const cells: Array<{ date: string; day: number; totalMad: number; level: number } | null> = [];
    for (let i = 0; i < leadEmpty; i += 1) cells.push(null);
    for (let d = 1; d <= count; d += 1) {
      const date = `${focusMonth}-${String(d).padStart(2, '0')}`;
      const val = dayTotalsAll.get(date) ?? 0;
      let level = 0;
      if (val > 0 && maxVal > 0) {
        const r = val / maxVal;
        level = r >= 0.75 ? 4 : r >= 0.45 ? 3 : r >= 0.2 ? 2 : 1;
      }
      cells.push({ date, day: d, totalMad: val, level });
    }
    return cells;
  }, [focusMonth, dayTotalsAll]);

  const dealMomDeltaPct =
    prevMonthKey && prevDealMonthMad > 0
      ? Math.round(((dealScopedStats.profitMad - prevDealMonthMad) / prevDealMonthMad) * 100)
      : null;

  const isDealsView = view === 'deals';

  const focusedDayEntries = useMemo(
    () =>
      extraEntries
        .filter((e) => e.date === focusedDay)
        .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? '')),
    [extraEntries, focusedDay]
  );

  // History filtered & grouped by day
  const historyGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = scopedEntries.filter((e) => {
      if (!q) return true;
      return (
        e.date.toLowerCase().includes(q) ||
        (e.notes ?? '').toLowerCase().includes(q) ||
        e.currency.toLowerCase().includes(q) ||
        String(e.originalAmount).includes(q) ||
        String(e.amountMad).includes(q)
      );
    });
    const map = new Map<string, { date: string; totalMad: number; items: CaisseEntry[] }>();
    for (const e of filtered) {
      let g = map.get(e.date);
      if (!g) {
        g = { date: e.date, totalMad: 0, items: [] };
        map.set(e.date, g);
      }
      g.totalMad = Math.round((g.totalMad + (Number(e.amountMad) || 0)) * 100) / 100;
      g.items.push(e);
    }
    return [...map.values()].sort((a, b) => b.date.localeCompare(a.date));
  }, [scopedEntries, searchQuery]);

  const mask = (s: string) => (hideBalances ? '••••••' : s);
  const fmt = (mad: number, decimals = 0) =>
    mask(formatMoney(mad, displayCur, lang, { decimals }));
  const fmtCompact = (mad: number) =>
    hideBalances ? '•••' : formatCompactMoney(mad, displayCur, lang);

  const quickAmountNum = parseDecimalInput(quickAmount);
  const quickPreviewMad = convertToMadPreview(quickAmountNum, quickCurrency, rates);
  const editAmountNum = parseDecimalInput(editAmount);
  const editPreviewMad = convertToMadPreview(editAmountNum, editCurrency, rates);

  const handleSelectMonth = (m: string) => {
    setSelectedMonth(m);
    if (m !== 'all') {
      const preferredDay = m === currentMonthIso ? todayIso : `${m}-01`;
      setFocusedDay(preferredDay);
      setQuickDate(preferredDay);
    }
  };

  const handleShiftMonth = (delta: number) => {
    const next = shiftMonth(focusMonth, delta);
    handleSelectMonth(next);
  };

  const handleQuickChip = (delta: number) => {
    const curVal = parseDecimalInput(quickAmount);
    const nextVal = Number.isFinite(curVal) && curVal > 0 ? curVal + delta : delta;
    setQuickAmount(String(Math.round(nextVal * 100) / 100));
    amountInputRef.current?.focus();
  };

  const handlePickDayForQuickAdd = (date: string) => {
    setFocusedDay(date);
    setQuickDate(date);
    amountInputRef.current?.focus();
    amountInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const handleQuickSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!Number.isFinite(quickAmountNum) || quickAmountNum <= 0) return;
    setSavingQuick(true);
    const ok = await addCaisseEntry({
      date: quickDate || todayIso,
      amount: quickAmountNum,
      currency: quickCurrency,
      notes: quickNotes.trim(),
    });
    setSavingQuick(false);
    if (ok) {
      setQuickAmount('');
      setQuickNotes('');
      const entryMonth = (quickDate || todayIso).slice(0, 7);
      if (selectedMonth !== 'all' && selectedMonth !== entryMonth) {
        setSelectedMonth(entryMonth);
      }
      setFocusedDay(quickDate || todayIso);
    }
  };

  const openEdit = (entry: CaisseEntry) => {
    setEditingEntry(entry);
    setEditDate(entry.date);
    setEditAmount(String(entry.originalAmount));
    setEditCurrency(entry.currency);
    setEditNotes(entry.notes ?? '');
  };

  const handleSaveEdit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!editingEntry || !Number.isFinite(editAmountNum) || editAmountNum <= 0) return;
    setSavingEdit(true);
    const ok = await updateCaisseEntry(editingEntry.id, {
      date: editDate,
      amount: editAmountNum,
      currency: editCurrency,
      notes: editNotes.trim(),
    });
    setSavingEdit(false);
    if (ok) setEditingEntry(null);
  };

  const handleDelete = async (entry: CaisseEntry) => {
    const ok = await confirm({
      tone: 'danger',
      badge: tx('Extra du jour', 'Daily Extra', 'إضافي اليوم'),
      title: tx('Supprimer cette entrée ?', 'Delete this entry?', 'حذف هذا الإدخال؟'),
      description: `${formatDate(entry.date, lang)} — ${formatMoney(entry.amountMad, displayCur, lang)}${
        entry.notes ? ` · ${entry.notes}` : ''
      }`,
      confirmLabel: tx('Supprimer', 'Delete', 'حذف'),
      cancelLabel: tx('Annuler', 'Cancel', 'إلغاء'),
    });
    if (!ok) return;
    await deleteCaisseEntry(entry.id);
  };

  const openGoalModal = () => {
    setGoalInput(goalMad > 0 ? String(goalMad) : '');
    setGoalModalOpen(true);
  };

  const handleSaveGoal = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const cleaned = goalInput.trim() === '' ? 0 : parseDecimalInput(goalInput);
    if (!Number.isFinite(cleaned) || cleaned < 0) return;
    setSavingGoal(true);
    const ok = await setCaisseMonthlyGoal(cleaned);
    setSavingGoal(false);
    if (ok) setGoalModalOpen(false);
  };

  const handleExportCsv = () => {
    const rows = [
      ['Type', 'Date', 'Month', 'Original Amount', 'Currency', 'Amount MAD', 'Notes'],
      ...scopedEntries
        .slice()
        .sort((a, b) => b.date.localeCompare(a.date))
        .map((e) => ['Extra du jour', e.date, e.month, e.originalAmount, e.currency, e.amountMad, e.notes ?? '']),
    ];
    const csv = rows.map((r) => r.map(toCsvCell).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `caisse-extra-${selectedMonth}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const currencyList = useMemo(
    () =>
      [...scopedStats.byCurrency.entries()].sort((a, b) => b[1].mad - a[1].mad),
    [scopedStats.byCurrency]
  );

  const weekdayLabels = ar
    ? ['إثن', 'ثلا', 'أرب', 'خمي', 'جمع', 'سبت', 'أحد']
    : fr
      ? ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim']
      : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

  const heroTitleLabel = isDealsView
    ? selectedMonth === 'all'
      ? tx('Revenu Change / Invest. · Tous les mois', 'FX / Investment revenue · All months', 'ربح الصرف والاستثمار · جميع الأشهر')
      : tx(
          `Revenu Change / Invest. · ${formatMonthLabel(selectedMonth, lang)}`,
          `FX / Investment revenue · ${formatMonthLabel(selectedMonth, lang)}`,
          `ربح الصرف والاستثمار · ${formatMonthLabel(selectedMonth, lang)}`
        )
    : selectedMonth === 'all'
      ? tx('Extra du jour · Tous les mois', 'Daily extra · All months', 'المدخول الإضافي اليومي · جميع الأشهر')
      : tx(
          `Extra du jour · ${formatMonthLabel(selectedMonth, lang)}`,
          `Daily extra · ${formatMonthLabel(selectedMonth, lang)}`,
          `المدخول الإضافي اليومي · ${formatMonthLabel(selectedMonth, lang)}`
        );

  const activeHeroAmountMad = isDealsView ? dealScopedStats.profitMad : scopedStats.totalMad;
  const activeHeroDeltaPct = isDealsView ? dealMomDeltaPct : momDeltaPct;

  const renderEntryRow = (e: CaisseEntry, compact = false) => (
    <div key={e.id} className={`mw-cs-entry-row ${compact ? 'compact' : ''}`}>
      <div className="mw-cs-entry-left">
        <span className={`mw-cs-cur-badge cur-${e.currency.toLowerCase()}`}>{e.currency}</span>
        <div className="mw-cs-entry-meta">
          <div className="mw-cs-entry-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {e.notes ? (
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{e.notes}</span>
            ) : (
              <span className="muted">{tx('Extra bureau de change', 'Exchange office extra', 'مدخول إضافي من مكتب الصرف')}</span>
            )}
          </div>
          {e.currency !== 'MAD' && (
            <small className="num muted">
              {new Intl.NumberFormat(numLocale, {
                maximumFractionDigits: 2,
              }).format(e.originalAmount)}{' '}
              {CURRENCY_META[e.currency].symbol} → {formatMoney(e.amountMad, 'MAD', lang)}
            </small>
          )}
        </div>
      </div>
      <div className="mw-cs-entry-right">
        <strong className="num mw-cs-entry-amt">+{fmt(e.amountMad)}</strong>
        <div className="mw-cs-entry-actions">
          <button
            type="button"
            className="mw-cs-ico-btn"
            onClick={() => openEdit(e)}
            title={tx('Modifier', 'Edit', 'تعديل')}
            aria-label={tx('Modifier', 'Edit', 'تعديل')}
          >
            <Pencil size={13} />
          </button>
          <button
            type="button"
            className="mw-cs-ico-btn danger"
            onClick={() => void handleDelete(e)}
            title={tx('Supprimer', 'Delete', 'حذف')}
            aria-label={tx('Supprimer', 'Delete', 'حذف')}
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="mw-cs-page">
      {/* Luxury Obsidian-Emerald (Extra du jour) / Sky (Change & Investment) Hero */}
      <section className={`mw-hero mw-cs-hero ${isDealsView ? 'is-deals' : ''}`}>
        <div className="mw-hero-glow" aria-hidden="true" />
        <div className="mw-hero-grid-tex" aria-hidden="true" />

        <div className="mw-hero-top">
          <div className="mw-hero-eyebrow">
            <span className="mw-hero-live-dot mw-cs-dot" aria-hidden="true" />
            <span>
              {isDealsView
                ? tx('CAISSE · CHANGE & INVESTISSEMENT', 'CAISSE · FX & INVESTMENT', 'الصندوق · الصرف والاستثمار')
                : tx('CAISSE · EXTRA DU JOUR', 'CAISSE · DAILY EXTRA', 'الصندوق · الإضافي اليومي')}
            </span>
          </div>
          <div className="mw-hero-controls">
            <div className="mw-cs-month-nav" role="group" aria-label={tx('Mois', 'Month', 'الشهر')}>
              <button
                type="button"
                className="mw-cs-mbtn"
                onClick={() => handleShiftMonth(-1)}
                title={tx('Mois précédent', 'Previous month', 'الشهر السابق')}
                aria-label={tx('Mois précédent', 'Previous month', 'الشهر السابق')}
              >
                <ChevronLeft size={14} className="rtl-flip" />
              </button>
              <span className="mw-cs-mlabel">
                {selectedMonth === 'all'
                  ? tx('Tous les mois', 'All months', 'جميع الأشهر')
                  : formatMonthLabel(selectedMonth, lang)}
              </span>
              <button
                type="button"
                className="mw-cs-mbtn"
                onClick={() => handleShiftMonth(1)}
                title={tx('Mois suivant', 'Next month', 'الشهر التالي')}
                aria-label={tx('Mois suivant', 'Next month', 'الشهر التالي')}
              >
                <ChevronRight size={14} className="rtl-flip" />
              </button>
            </div>
            <button
              type="button"
              className={`mw-cs-all-btn ${selectedMonth === 'all' ? 'active' : ''}`}
              onClick={() =>
                handleSelectMonth(selectedMonth === 'all' ? currentMonthIso : 'all')
              }
            >
              {tx('Tout', 'All', 'الكل')}
            </button>
            <button
              type="button"
              className="mw-hero-eye"
              onClick={() => setHideBalances((v) => !v)}
              title={hideBalances ? tx('Afficher', 'Show', 'إظهار') : tx('Masquer', 'Hide', 'إخفاء')}
              aria-label={hideBalances ? tx('Afficher', 'Show', 'إظهار') : tx('Masquer', 'Hide', 'إخفاء')}
            >
              {hideBalances ? <Eye size={15} /> : <EyeOff size={15} />}
            </button>
          </div>
        </div>

        <div className="mw-hero-stage">
          <div className="mh-fin-stage-lbl">
            <span>{heroTitleLabel}</span>
            {activeHeroDeltaPct !== null && (
              <span className={`mw-rate-pill ${activeHeroDeltaPct >= 0 ? 'pos' : 'neg'}`}>
                <span className="num">
                  {activeHeroDeltaPct >= 0 ? '+' : ''}
                  {activeHeroDeltaPct}%
                </span>{' '}
                {tx('vs préc.', 'vs prev', 'مقارنة بالسابق')}
              </span>
            )}
          </div>

          {hideBalances ? (
            <h1 className="mw-hero-balance num">••••••</h1>
          ) : (() => {
            const full = formatMoney(activeHeroAmountMad, displayCur, lang);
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
            {isDealsView ? (
              <>
                <span className="mh-fin-pill ok">
                  <ArrowLeftRight size={11} />
                  <span className="num">{dealScopedStats.count}</span>{' '}
                  {tx('vendue(s)', 'sold', 'مُباعة')}
                </span>
                {openDealsCount > 0 && (
                  <span className="mw-hero-meta-chip">
                    <span className="num">{openDealsCount}</span>{' '}
                    {tx('en stock', 'open', 'في المخزون')}
                  </span>
                )}
                <button
                  type="button"
                  className="mw-cs-extra-chip-hero"
                  onClick={() => setView('progression')}
                >
                  <Banknote size={11} />
                  <span>
                    {tx('Extra du jour', 'Daily extra', 'إضافي اليوم')}:{' '}
                    <span className="num">{fmt(scopedStats.totalMad)}</span>
                  </span>
                </button>
                <span className="mw-hero-meta-chip mw-cs-sep-chip">
                  {tx("Séparé d'Extra du jour & Mon Argent", 'Separate from Daily extra & My Wallet', 'منفصل عن الإضافي اليومي وأموالي')}
                </span>
              </>
            ) : (
              <>
                <span className="mh-fin-pill ok">
                  <Banknote size={11} />
                  <span className="num">{scopedStats.activeDays}</span>{' '}
                  {ar
                    ? scopedStats.activeDays === 1
                      ? 'يوم نشط'
                      : 'أيام نشطة'
                    : fr
                      ? scopedStats.activeDays > 1
                        ? 'jours actifs'
                        : 'jour actif'
                      : scopedStats.activeDays > 1
                        ? 'active days'
                        : 'active day'}
                </span>
                <span className="mw-hero-meta-chip">
                  <span className="num">{scopedStats.count}</span>{' '}
                  {ar
                    ? scopedStats.count === 1
                      ? 'إدخال'
                      : 'إدخالات'
                    : fr
                      ? scopedStats.count > 1
                        ? 'entrées'
                        : 'entrée'
                      : scopedStats.count > 1
                        ? 'entries'
                        : 'entry'}
                </span>
                {(dealScopedStats.profitMad !== 0 || dealScopedStats.count > 0 || openDealsCount > 0) && (
                  <button
                    type="button"
                    className="mw-cs-deal-chip-hero"
                    onClick={() => setView('deals')}
                  >
                    <ArrowLeftRight size={11} />
                    <span>
                      {tx('Change / Invest.', 'FX / Invest.', 'الصرف / الاستثمار')}:{' '}
                      <span className="num">
                        {dealScopedStats.profitMad > 0 ? '+' : ''}
                        {fmt(dealScopedStats.profitMad)}
                      </span>
                    </span>
                  </button>
                )}
                <span className="mw-hero-meta-chip mw-cs-sep-chip">
                  {tx('Séparé du Change & Mon Argent', 'Separate from FX & My Wallet', 'منفصل عن الصرف وأموالي')}
                </span>
              </>
            )}
          </div>

          {/* Clickable Monthly Goal Progress Bar (Extra du jour only) */}
          {!isDealsView && selectedMonth !== 'all' && (
            <button
              type="button"
              className={`mw-cs-goal-bar ${goalProgress ? '' : 'empty'}`}
              onClick={openGoalModal}
            >
              {goalProgress ? (
                <>
                  <div className="mw-cs-goal-head">
                    <span>
                      <Target size={12} />{' '}
                      {tx('Objectif Extra du jour', 'Daily extra goal', 'هدف الإضافي اليومي')}:{' '}
                      <strong className="num">{fmt(goalMad)}</strong>
                    </span>
                    <span>
                      <span className="num">{goalProgress.pct}%</span> ·{' '}
                      {goalProgress.reached
                        ? ar
                          ? <><span className="num">+{fmt(Math.abs(goalProgress.diffMad))}</span> فوق الهدف</>
                          : fr
                            ? `+${fmt(Math.abs(goalProgress.diffMad))} dépassé`
                            : `+${fmt(Math.abs(goalProgress.diffMad))} over`
                        : ar
                          ? <>متبقٍ <span className="num">{fmt(goalProgress.diffMad)}</span></>
                          : fr
                            ? `reste ${fmt(goalProgress.diffMad)}`
                            : `${fmt(goalProgress.diffMad)} left`}
                    </span>
                  </div>
                  <div className="mw-hero-flowbar" aria-hidden="true">
                    <span
                      className={`mw-cs-goal-fill ${goalProgress.reached ? 'done' : ''}`}
                      style={{ width: `${goalProgress.barPct}%` }}
                    />
                  </div>
                </>
              ) : (
                <span className="mw-cs-goal-empty">
                  <Target size={13} />
                  {tx('Définir un objectif mensuel (optionnel)', 'Set a monthly goal (optional)', 'تحديد هدف شهري (اختياري)')}
                  <Pencil size={11} />
                </span>
              )}
            </button>
          )}
        </div>

        {/* 4-Col Desktop / 2×2 Mobile Telemetry Strip */}
        {isDealsView ? (
          <div className="mh-fin-kpis">
            <div className="mh-fin-kpi">
              <span className="mw-hero-kpi-lbl">{tx("Aujourd'hui", 'Today', 'اليوم')}</span>
              <strong className="num" style={{ color: '#7dd3fc' }}>
                {dealTodayStats.profitMad > 0 ? '+' : ''}
                {fmt(dealTodayStats.profitMad)}
              </strong>
              <small>
                {dealTodayStats.count > 0
                  ? `${dealTodayStats.count} ${tx('opér.', 'deal(s)', 'عملية')}`
                  : tx('Aucune vente', 'No sales today', 'لا توجد مبيعات اليوم')}
              </small>
            </div>
            <div className="mh-fin-kpi">
              <span className="mw-hero-kpi-lbl">{tx('Moy. / opération', 'Avg / deal', 'المتوسط / عملية')}</span>
              <strong className="num">{dealScopedStats.count > 0 ? fmt(dealScopedStats.avgProfitMad) : '—'}</strong>
              <small>
                {dealScopedStats.count} {tx('vendue(s)', 'sold', 'مُباعة')}
              </small>
            </div>
            <div className="mh-fin-kpi">
              <span className="mw-hero-kpi-lbl">{tx('Meilleure opér.', 'Best deal', 'أفضل عملية')}</span>
              <strong className="num">{dealScopedStats.bestDate ? fmt(dealScopedStats.bestMad) : '—'}</strong>
              <small className={dealScopedStats.bestDate ? 'num' : undefined}>
                {dealScopedStats.bestDate ? formatDate(dealScopedStats.bestDate, lang) : '—'}
              </small>
            </div>
            <div className="mh-fin-kpi">
              <span className="mw-hero-kpi-lbl">{tx('Cumul Change', 'All-time FX', 'إجمالي الصرف')}</span>
              <strong className="num">{fmt(dealAllTimeMad)}</strong>
              <small>
                {dealMonthsCount} {tx('mois', 'month(s)', 'شهر')}
              </small>
            </div>
          </div>
        ) : (
          <div className="mh-fin-kpis">
            <div className="mh-fin-kpi">
              <span className="mw-hero-kpi-lbl">{tx("Aujourd'hui", 'Today', 'اليوم')}</span>
              <strong className="num" style={{ color: '#6ee7b7' }}>
                {fmt(todayStats.totalMad)}
              </strong>
              <small>
                {todayStats.count > 0
                  ? `${todayStats.count} ${tx('entrée(s)', 'entry(s)', 'إدخال(ات)')}`
                  : tx('Aucune entrée', 'No entries yet', 'لا توجد إدخالات بعد')}
              </small>
            </div>
            <div className="mh-fin-kpi">
              <span className="mw-hero-kpi-lbl">{tx('Moyenne / jour', 'Avg / day', 'المتوسط / يوم')}</span>
              <strong className="num">{fmt(scopedStats.avgPerDayMad)}</strong>
              <small>
                {scopedStats.activeDays} {tx('j travaillé(s)', 'active day(s)', 'يوم نشط')}
              </small>
            </div>
            <div className="mh-fin-kpi">
              <span className="mw-hero-kpi-lbl">{tx('Meilleur jour', 'Best day', 'أفضل يوم')}</span>
              <strong className="num">{scopedStats.bestMad > 0 ? fmt(scopedStats.bestMad) : '—'}</strong>
              <small className={scopedStats.bestDay ? 'num' : undefined}>{scopedStats.bestDay ? formatDate(scopedStats.bestDay, lang) : '—'}</small>
            </div>
            <div className="mh-fin-kpi">
              <span className="mw-hero-kpi-lbl">{tx('Cumul Extra', 'All-time Extra', 'إجمالي الإضافي')}</span>
              <strong className="num">{fmt(allTimeTotalMad)}</strong>
              <small>
                {monthlySummaries.length} {tx('mois', 'month(s)', 'شهر')}
              </small>
            </div>
          </div>
        )}
      </section>

      {/* Ultra-Fast 1-Line Quick-Add Card (shown outside Change tab to stay focused) */}
      {view !== 'deals' && (
        <form className="mw-cs-quick" onSubmit={handleQuickSubmit}>
          <div className="mw-cs-quick-top">
            <div className="mw-cs-quick-title">
              <span className="mw-cs-quick-ico">
                <Plus size={14} />
              </span>
              <span>{tx('Ajouter un extra du jour', 'Log daily extra', 'إضافة مدخول يومي إضافي')}</span>
              {quickCurrency !== 'MAD' && quickPreviewMad > 0 && (
                <span className="mw-cs-conv-pill num">
                  ≈ {formatMoney(quickPreviewMad, 'MAD', lang)}
                </span>
              )}
            </div>
            <div className="mw-cs-chips" aria-label={tx('Montants rapides', 'Quick amounts', 'مبالغ سريعة')}>
              {QUICK_AMOUNTS.map((n) => (
                <button
                  key={n}
                  type="button"
                  className="mw-cs-chip num"
                  onClick={() => handleQuickChip(n)}
                >
                  +{n}
                </button>
              ))}
            </div>
          </div>

          <div className="mw-cs-quick-row">
            <input
              type="date"
              className="mw-cs-input date"
              value={quickDate}
              onChange={(e) => setQuickDate(e.target.value)}
              aria-label={tx('Date', 'Date', 'التاريخ')}
              required
            />
            <input
              ref={amountInputRef}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              className="mw-cs-input amount num"
              placeholder={tx('Montant', 'Amount', 'المبلغ')}
              value={quickAmount}
              onChange={(e) => setQuickAmount(sanitizeDecimalInput(e.target.value, 2))}
              aria-label={tx('Montant', 'Amount', 'المبلغ')}
              required
            />
            <select
              className="mw-cs-input cur"
              value={quickCurrency}
              onChange={(e) => setQuickCurrency(e.target.value as Currency)}
              aria-label={tx('Devise', 'Currency', 'العملة')}
            >
              {CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <input
              type="text"
              className="mw-cs-input note"
              maxLength={300}
              placeholder={tx('Note (optionnel)...', 'Note (optional)...', 'ملاحظة (اختياري)...')}
              value={quickNotes}
              onChange={(e) => setQuickNotes(e.target.value)}
              aria-label={tx('Note', 'Note', 'ملاحظة')}
            />
            <button
              type="submit"
              className="mw-cs-submit"
              disabled={savingQuick || !Number.isFinite(quickAmountNum) || quickAmountNum <= 0}
            >
              <Plus size={15} />
              <span>{savingQuick ? '...' : tx('Ajouter', 'Add', 'إضافة')}</span>
            </button>
          </div>
        </form>
      )}

      {/* Sub-view Pill Rail */}
      <nav className="mw-pill-rail" role="tablist" aria-label={tx('Vues caisse', 'Caisse views', 'أقسام الصندوق')}>
        {(
          [
            {
              id: 'progression' as CaisseView,
              label: tx('Progression', 'Progress', 'التطوّر'),
              icon: <TrendingUp size={14} />,
            },
            {
              id: 'deals' as CaisseView,
              label: tx('Change', 'Exchange', 'الصرف'),
              icon: <ArrowLeftRight size={14} />,
              count: openDealsCount > 0 ? openDealsCount : deals.length,
            },
            {
              id: 'calendar' as CaisseView,
              label: tx('Calendrier', 'Calendar', 'التقويم'),
              icon: <CalendarDays size={14} />,
            },
            {
              id: 'history' as CaisseView,
              label: tx('Historique', 'History', 'السجل'),
              icon: <List size={14} />,
              count: scopedEntries.length,
            },
          ] as const
        ).map((tab) => {
          const active = view === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`mw-pill-tab ${active ? 'active' : ''}`}
              onClick={() => setView(tab.id)}
            >
              {tab.icon}
              <span>{tab.label}</span>
              {'count' in tab && tab.count > 0 && (
                <span className="mw-pill-count num">{tab.count}</span>
              )}
            </button>
          );
        })}
      </nav>

      {/* VIEW: EXCHANGE BUY / RESELL DEALS */}
      {view === 'deals' && (
        <CaisseDealsTab
          todayIso={todayIso}
          selectedMonth={selectedMonth}
          hideBalances={hideBalances}
          onSelectMonth={handleSelectMonth}
          focusDealId={focusDealId}
          onClearFocusDeal={() => setFocusDealId(null)}
        />
      )}

      {/* VIEW 1: PROGRESSION (Extra du jour only) */}
      {view === 'progression' && (
        <div className="mw-cs-prog-stack">
          {/* Separate Tracker Comparison Cards */}
          <div className="mw-cs-split-grid">
            <button
              type="button"
              className="mw-cs-split-card extra active"
              onClick={() => amountInputRef.current?.focus()}
            >
              <div className="mw-cs-split-top">
                <span className="mw-cs-split-lbl">
                  <span className="mw-cs-split-dot" aria-hidden="true" />
                  {tx('Extra du jour', 'Daily extra', 'الإضافي اليومي')}
                </span>
                <span className="mw-cs-cur-badge cur-mad">
                  {tx('Actif', 'Active', 'النشط')}
                </span>
              </div>
              <strong className="mw-cs-split-val pos num">
                {fmt(scopedStats.totalMad)}
              </strong>
              <div className="mw-cs-split-sub">
                <span>
                  <span className="num">{scopedStats.activeDays}</span>{' '}
                  {tx('j actif(s)', 'active d', 'يوم نشط')} ·{' '}
                  <span className="num">{scopedStats.count}</span>{' '}
                  {tx('entrée(s)', 'entry(s)', 'إدخال')}
                </span>
                <span className="num">
                  {tx('Cumul', 'All-time', 'الكل')}: {fmtCompact(allTimeTotalMad)}
                </span>
              </div>
            </button>

            <button
              type="button"
              className="mw-cs-split-card deals"
              onClick={() => setView('deals')}
            >
              <div className="mw-cs-split-top">
                <span className="mw-cs-split-lbl">
                  <span className="mw-cs-split-dot deals" aria-hidden="true" />
                  {tx('Revenu Change / Invest.', 'FX / Investment revenue', 'ربح الصرف والاستثمار')}
                </span>
                <span className="mw-cs-cur-badge cur-eur">
                  {tx('Ouvrir', 'Open', 'فتح')}
                </span>
              </div>
              <strong
                className={`mw-cs-split-val num ${
                  dealScopedStats.profitMad < 0 ? 'neg' : 'deals'
                }`}
              >
                {dealScopedStats.profitMad > 0 ? '+' : ''}
                {fmt(dealScopedStats.profitMad)}
              </strong>
              <div className="mw-cs-split-sub">
                <span>
                  <span className="num">{dealScopedStats.count}</span>{' '}
                  {tx('vendue(s)', 'sold', 'مُباعة')}
                  {openDealsCount > 0 ? (
                    <>
                      {' · '}
                      <span className="num">{openDealsCount}</span>{' '}
                      {tx('en stock', 'open', 'في المخزون')}
                    </>
                  ) : null}
                </span>
                <span className="num">
                  {tx('Cumul', 'All-time', 'الكل')}: {fmtCompact(dealAllTimeMad)}
                </span>
              </div>
            </button>
          </div>

          <div className="mw-cs-grid-2">
            {/* Daily Bar Chart */}
            <section className="mw-cs-card">
              <div className="mw-cs-card-head">
                <div>
                  <h3>{tx('Progression journalière', 'Daily progress', 'التقدّم اليومي')}</h3>
                  <small>{formatMonthLabel(focusMonth, lang)}</small>
                </div>
                {dailyBars.paceMad > 0 && (
                  <span className="mw-cs-pace-tag">
                    {tx('Rythme', 'Pace', 'المعدّل')}: <span className="num">{fmtCompact(dailyBars.paceMad)}</span>{tx('/j', '/d', '/ي')}
                  </span>
                )}
              </div>

              <div className="mw-cs-daily-scroll">
                <div className="mw-cs-daily-chart">
                  {dailyBars.paceMad > 0 && (
                    <div
                      className="mw-cs-pace-line"
                      style={{
                        bottom: `${Math.min(100, (dailyBars.paceMad / dailyBars.maxMad) * 100)}%`,
                      }}
                      aria-hidden="true"
                    />
                  )}
                  {dailyBars.items.map((d) => {
                    const h =
                      d.totalMad > 0
                        ? Math.max(8, Math.round((d.totalMad / dailyBars.maxMad) * 100))
                        : 3;
                    const isToday = d.date === todayIso;
                    const isSel = d.date === focusedDay;
                    return (
                      <button
                        key={d.date}
                        type="button"
                        className={`mw-cs-bar-col ${d.totalMad > 0 ? 'has-val' : ''} ${isToday ? 'today' : ''} ${isSel ? 'selected' : ''}`}
                        onClick={() => setFocusedDay(d.date)}
                        title={`${formatDate(d.date, lang)}: ${formatMoney(d.totalMad, displayCur, lang)}`}
                      >
                        <div className="mw-cs-bar-track">
                          <span className="mw-cs-bar-fill" style={{ height: `${h}%` }} />
                        </div>
                        <span className="mw-cs-bar-lbl num">{d.day}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Focused Day Summary Footer */}
              <div className="mw-cs-day-strip">
                <div>
                  <span className="mw-cs-day-strip-lbl">
                    <span className="num">{formatDate(focusedDay, lang)}</span>
                    {focusedDay === todayIso ? ` · ${tx("Aujourd'hui", 'Today', 'اليوم')}` : ''}
                  </span>
                  <strong>
                    <span className="num">{fmt(dayTotalsAll.get(focusedDay) ?? 0)}</span>
                    <small>
                      {' '}
                      (<span className="num">{focusedDayEntries.length}</span>{' '}
                      {tx('entrée(s)', 'entry(s)', 'إدخال(ات)')})
                    </small>
                  </strong>
                </div>
                <button
                  type="button"
                  className="mw-cs-ghost-btn"
                  onClick={() => handlePickDayForQuickAdd(focusedDay)}
                >
                  <Plus size={13} />
                  <span>{tx('Ajouter ce jour', 'Add this day', 'إضافة في هذا اليوم')}</span>
                </button>
              </div>
            </section>

            {/* 6-Month Comparison */}
            <section className="mw-cs-card">
              <div className="mw-cs-card-head">
                <div>
                  <h3>{tx('Comparaison 6 mois', '6-month comparison', 'مقارنة 6 أشهر')}</h3>
                  <small>
                    {tx('Cliquez un mois pour explorer', 'Click a month to explore', 'اضغط على أي شهر لاستعراضه')}
                  </small>
                </div>
              </div>
              <div className="mw-cs-6m-chart">
                {sixMonthBars.list.map((m) => {
                  const h =
                    m.totalMad > 0
                      ? Math.max(10, Math.round((m.totalMad / sixMonthBars.maxMad) * 100))
                      : 4;
                  const active = m.month === focusMonth;
                  return (
                    <button
                      key={m.month}
                      type="button"
                      className={`mw-cs-6m-col ${active ? 'active' : ''} ${m.totalMad > 0 ? 'has-val' : ''}`}
                      onClick={() => handleSelectMonth(m.month)}
                    >
                      <span className="mw-cs-6m-val num">
                        {m.totalMad > 0 ? fmtCompact(m.totalMad) : '—'}
                      </span>
                      <div className="mw-cs-6m-track">
                        <span className="mw-cs-6m-fill" style={{ height: `${h}%` }} />
                      </div>
                      <span className="mw-cs-6m-lbl">{m.label}</span>
                    </button>
                  );
                })}
              </div>
              {goalMad > 0 && (
                <div className="mw-cs-6m-foot">
                  <Target size={12} />
                  <span>
                    {tx('Objectif mensuel', 'Monthly goal', 'الهدف الشهري')}:{' '}
                    <strong className="num">{fmt(goalMad)}</strong>
                  </span>
                </div>
              )}
            </section>
          </div>

          {/* Currency Breakdown Strip */}
          {currencyList.length > 0 && (
            <section className="mw-cs-card">
              <div className="mw-cs-card-head">
                <div>
                  <h3>{tx('Répartition par devise', 'Breakdown by currency', 'التوزيع حسب العملة')}</h3>
                  <small>
                    {selectedMonth === 'all'
                      ? tx('Tous les mois', 'All months', 'جميع الأشهر')
                      : formatMonthLabel(selectedMonth, lang)}
                  </small>
                </div>
              </div>
              <div className="mw-cs-cur-grid">
                {currencyList.map(([c, data]) => {
                  const share =
                    scopedStats.totalMad > 0
                      ? Math.round((data.mad / scopedStats.totalMad) * 100)
                      : 0;
                  return (
                    <div key={c} className="mw-cs-cur-tile">
                      <div className="mw-cs-cur-tile-top">
                        <span className={`mw-cs-cur-badge cur-${c.toLowerCase()}`}>{c}</span>
                        <span className="num mw-cs-cur-pct">{share}%</span>
                      </div>
                      <strong className="num">
                        {hideBalances
                          ? '••••'
                          : `${new Intl.NumberFormat(numLocale, {
                              maximumFractionDigits: 2,
                            }).format(data.original)} ${CURRENCY_META[c].symbol}`}
                      </strong>
                      <small className="muted">
                        {c !== 'MAD' ? <><span className="num">{fmt(data.mad)}</span> · </> : ''}
                        <span className="num">{data.count}</span> {tx('entrée(s)', 'entry(s)', 'إدخال(ات)')}
                      </small>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}

      {/* VIEW 2: CALENDRIER */}
      {view === 'calendar' && (
        <div className="mw-cs-prog-stack">
          <section className="mw-cs-card">
            <div className="mw-cs-card-head">
              <div>
                <h3>{formatMonthLabel(focusMonth, lang)}</h3>
                <small>
                  {tx(
                    'Appuyez sur un jour pour voir ou ajouter',
                    'Tap any day to view or add entries',
                    'اضغط على أي يوم للعرض أو الإضافة'
                  )}
                </small>
              </div>
              <div className="mw-cs-cal-nav">
                <button
                  type="button"
                  className="mw-cs-ico-btn"
                  onClick={() => handleShiftMonth(-1)}
                  aria-label={tx('Mois précédent', 'Previous month', 'الشهر السابق')}
                >
                  <ChevronLeft size={15} className="rtl-flip" />
                </button>
                <button
                  type="button"
                  className="mw-cs-ghost-btn"
                  onClick={() => handleSelectMonth(currentMonthIso)}
                >
                  {tx("Aujourd'hui", 'Today', 'اليوم')}
                </button>
                <button
                  type="button"
                  className="mw-cs-ico-btn"
                  onClick={() => handleShiftMonth(1)}
                  aria-label={tx('Mois suivant', 'Next month', 'الشهر التالي')}
                >
                  <ChevronRight size={15} className="rtl-flip" />
                </button>
              </div>
            </div>

            <div className="mw-cs-cal-weekdays">
              {weekdayLabels.map((wd) => (
                <span key={wd}>{wd}</span>
              ))}
            </div>
            <div className="mw-cs-cal-grid">
              {calendarCells.map((cell, idx) => {
                if (!cell) return <div key={`empty-${idx}`} className="mw-cs-cal-empty" />;
                const isToday = cell.date === todayIso;
                const isSel = cell.date === focusedDay;
                return (
                  <button
                    key={cell.date}
                    type="button"
                    className={`mw-cs-cal-cell lvl-${cell.level} ${isToday ? 'today' : ''} ${isSel ? 'selected' : ''}`}
                    onClick={() => setFocusedDay(cell.date)}
                  >
                    <span className="mw-cs-cal-num num">{cell.day}</span>
                    {cell.totalMad > 0 && (
                      <span className="mw-cs-cal-amt num">{fmtCompact(cell.totalMad)}</span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="mw-cs-legend">
              <span>{tx('Moins', 'Less', 'أقل')}</span>
              {[0, 1, 2, 3, 4].map((lvl) => (
                <i key={lvl} className={`mw-cs-leg-dot lvl-${lvl}`} aria-hidden="true" />
              ))}
              <span>{tx('Plus', 'More', 'أكثر')}</span>
            </div>
          </section>

          {/* Focused Day Entries Card */}
          <section className="mw-cs-card">
            <div className="mw-cs-card-head">
              <div>
                <h3 className="num">{formatDate(focusedDay, lang)}</h3>
                <small>
                  {tx('Total', 'Total', 'الإجمالي')}: <span className="num">{fmt(dayTotalsAll.get(focusedDay) ?? 0)}</span> ·{' '}
                  <span className="num">{focusedDayEntries.length}</span> {tx('entrée(s)', 'entry(s)', 'إدخال(ات)')}
                </small>
              </div>
              <button
                type="button"
                className="mw-cs-ghost-btn"
                onClick={() => handlePickDayForQuickAdd(focusedDay)}
              >
                <Plus size={13} />
                <span>{tx('Ajouter', 'Add', 'إضافة')}</span>
              </button>
            </div>
            {focusedDayEntries.length === 0 ? (
              <div className="mw-cs-empty">
                <Banknote size={20} />
                <span>
                  {tx(
                    'Aucune entrée enregistrée pour ce jour.',
                    'No entries logged for this day.',
                    'لا توجد إدخالات مسجّلة لهذا اليوم.'
                  )}
                </span>
              </div>
            ) : (
              <div className="mw-cs-entry-list">
                {focusedDayEntries.map((e) => renderEntryRow(e, true))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* VIEW 3: HISTORIQUE (Extra du jour only) */}
      {view === 'history' && (
        <div className="mw-cs-prog-stack">
          {(dealScopedStats.count > 0 || openDealsCount > 0) && (
            <div className="mw-cs-sep-banner">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                <ArrowLeftRight size={14} style={{ color: '#0284c7', flexShrink: 0 }} />
                <span>
                  {tx(
                    'Cet historique affiche uniquement l’Extra du jour. Les revenus Change / Investissement sont suivis séparément.',
                    'This history shows Daily extra only. FX / Investment revenue is tracked separately.',
                    'يعرض هذا السجل الإضافي اليومي فقط. تُتابَع أرباح الصرف والاستثمار بشكل منفصل.'
                  )}
                </span>
              </span>
              <button
                type="button"
                className="mw-cs-ghost-btn"
                onClick={() => setView('deals')}
              >
                <ArrowLeftRight size={12} />
                <span>
                  {tx('Voir Change', 'Open FX tab', 'فتح الصرف')}{' '}
                  <span className="num">
                    ({dealScopedStats.profitMad > 0 ? '+' : ''}
                    {fmt(dealScopedStats.profitMad)})
                  </span>
                </span>
              </button>
            </div>
          )}

          <section className="mw-cs-card">
            <div className="mw-cs-hist-toolbar">
              <div className="mw-cs-search-wrap">
                <Search size={14} />
                <input
                  type="search"
                  placeholder={tx('Rechercher note, date, devise...', 'Search note, date, currency...', 'ابحث عن ملاحظة أو تاريخ أو عملة...')}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
              <button
                type="button"
                className="mw-cs-ghost-btn"
                onClick={handleExportCsv}
                disabled={scopedEntries.length === 0}
              >
                <Download size={14} />
                <span>CSV</span>
              </button>
            </div>

            {historyGroups.length === 0 ? (
              <div className="mw-cs-empty">
                <Banknote size={22} />
                <span>
                  {searchQuery
                    ? tx('Aucun résultat pour cette recherche.', 'No entries match your search.', 'لا توجد نتائج مطابقة للبحث.')
                    : tx(
                        'Aucune entrée sur cette période. Utilisez l’ajout rapide ci-dessus !',
                        'No entries for this period yet. Use quick add above!',
                        'لا توجد إدخالات خلال هذه الفترة. استخدم الإضافة السريعة أعلاه!'
                      )}
                </span>
              </div>
            ) : (
              <div className="mw-cs-group-list">
                {historyGroups.map((g) => (
                  <div key={g.date} className="mw-cs-day-group">
                    <div className="mw-cs-day-group-head">
                      <span>
                        <span className="num">{formatDate(g.date, lang)}</span>
                        {g.date === todayIso ? ` · ${tx("Aujourd'hui", 'Today', 'اليوم')}` : ''}
                      </span>
                      <strong className="num">+{fmt(g.totalMad)}</strong>
                    </div>
                    <div className="mw-cs-entry-list">
                      {g.items.map((e) => renderEntryRow(e))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Monthly Summary Table */}
          {monthlySummaries.length > 0 && (
            <section className="mw-cs-card">
              <div className="mw-cs-card-head">
                <div>
                  <h3>{tx('Récapitulatif par mois', 'Monthly summary', 'ملخّص شهري')}</h3>
                  <small>{tx('Tous les mois enregistrés', 'All recorded months', 'جميع الأشهر المسجّلة')}</small>
                </div>
              </div>
              <div className="mw-cs-table-wrap">
                <table className="mw-cs-table">
                  <thead>
                    <tr>
                      <th>{tx('Mois', 'Month', 'الشهر')}</th>
                      <th style={{ textAlign: 'end' }}>{tx('Total', 'Total', 'الإجمالي')}</th>
                      <th style={{ textAlign: 'end' }}>{tx('Jours', 'Days', 'الأيام')}</th>
                      <th style={{ textAlign: 'end' }}>{tx('Moy./j', 'Avg/day', 'المتوسط/يوم')}</th>
                      <th style={{ textAlign: 'end' }}>{tx('Meilleur j', 'Best day', 'أفضل يوم')}</th>
                      {goalMad > 0 && <th style={{ textAlign: 'end' }}>{tx('Objectif', 'Goal', 'الهدف')}</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {monthlySummaries.map((m) => {
                      const pct = goalMad > 0 ? Math.round((m.totalMad / goalMad) * 100) : 0;
                      return (
                        <tr
                          key={m.month}
                          className={selectedMonth === m.month ? 'active' : ''}
                          onClick={() => handleSelectMonth(m.month)}
                        >
                          <td className="mw-cs-t-month">{formatMonthLabel(m.month, lang)}</td>
                          <td style={{ textAlign: 'end' }} className="num strong">
                            {fmt(m.totalMad)}
                          </td>
                          <td style={{ textAlign: 'end' }} className="num">
                            {m.activeDays}
                          </td>
                          <td style={{ textAlign: 'end' }} className="num">
                            {fmt(m.avgPerDayMad)}
                          </td>
                          <td style={{ textAlign: 'end' }} className="num">
                            {fmt(m.bestMad)}
                          </td>
                          {goalMad > 0 && (
                            <td style={{ textAlign: 'end' }} className="num">
                              <span className={`mw-cs-pct-pill ${pct >= 100 ? 'done' : ''}`}>
                                {pct}%
                              </span>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}

      {/* Edit Entry Modal */}
      {editingEntry && (
        <div className="modal-backdrop" onClick={() => setEditingEntry(null)}>
          <div className="modal-dialog mw-cs-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>{tx('Modifier l’entrée', 'Edit entry', 'تعديل الإدخال')}</h2>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setEditingEntry(null)}
                aria-label={tx('Fermer', 'Close', 'إغلاق')}
              >
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleSaveEdit}>
              <div className="modal-body mw-cs-modal-body">
                <label className="mw-cs-field">
                  <span>{tx('Date', 'Date', 'التاريخ')}</span>
                  <input
                    type="date"
                    className="mw-cs-input"
                    value={editDate}
                    onChange={(e) => setEditDate(e.target.value)}
                    required
                  />
                </label>
                <div className="mw-cs-field-row">
                  <label className="mw-cs-field">
                    <span>{tx('Montant', 'Amount', 'المبلغ')}</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      className="mw-cs-input num"
                      value={editAmount}
                      onChange={(e) => setEditAmount(sanitizeDecimalInput(e.target.value, 2))}
                      required
                    />
                  </label>
                  <label className="mw-cs-field">
                    <span>{tx('Devise', 'Currency', 'العملة')}</span>
                    <select
                      className="mw-cs-input"
                      value={editCurrency}
                      onChange={(e) => setEditCurrency(e.target.value as Currency)}
                    >
                      {CURRENCIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                {editCurrency !== 'MAD' && editPreviewMad > 0 && (
                  <div className="mw-cs-conv-note">
                    <span className="num">≈ {formatMoney(editPreviewMad, 'MAD', lang)}</span>{' '}
                    {tx('au taux actuel', 'at current rate', 'بسعر الصرف الحالي')}
                  </div>
                )}
                <label className="mw-cs-field">
                  <span>{tx('Note (optionnel)', 'Note (optional)', 'ملاحظة (اختياري)')}</span>
                  <input
                    type="text"
                    maxLength={300}
                    className="mw-cs-input"
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                  />
                </label>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setEditingEntry(null)}
                >
                  {tx('Annuler', 'Cancel', 'إلغاء')}
                </button>
                <button type="submit" className="btn btn-primary" disabled={savingEdit}>
                  {savingEdit ? '...' : tx('Enregistrer', 'Save', 'حفظ')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Monthly Goal Modal */}
      {goalModalOpen && (
        <div className="modal-backdrop" onClick={() => setGoalModalOpen(false)}>
          <div className="modal-dialog mw-cs-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>{tx('Objectif mensuel (MAD)', 'Monthly goal (MAD)', 'الهدف الشهري (د.م.)')}</h2>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setGoalModalOpen(false)}
                aria-label={tx('Fermer', 'Close', 'إغلاق')}
              >
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleSaveGoal}>
              <div className="modal-body mw-cs-modal-body">
                <label className="mw-cs-field">
                  <span>
                    {tx(
                      'Montant cible par mois (0 pour désactiver)',
                      'Monthly target amount (0 to disable)',
                      'المبلغ المستهدف شهريًا (0 لتعطيله)'
                    )}
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    className="mw-cs-input num"
                    placeholder="5000"
                    value={goalInput}
                    onChange={(e) => setGoalInput(sanitizeDecimalInput(e.target.value, 2))}
                  />
                </label>
                <div className="mw-cs-chips">
                  {GOAL_PRESETS_MAD.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      className="mw-cs-chip num"
                      onClick={() => setGoalInput(String(preset))}
                    >
                      {new Intl.NumberFormat(numLocale).format(preset)}
                    </button>
                  ))}
                </div>
                {parseDecimalInput(goalInput) > 0 && (
                  <div className="mw-cs-conv-note">
                    {tx('Rythme conseillé', 'Daily pace', 'المعدّل اليومي المقترح')}:{' '}
                    <span className="num">
                      ≈ {formatMoney(parseDecimalInput(goalInput) / getDaysInMonth(focusMonth), 'MAD', lang)}
                    </span>{' '}
                    / {tx('jour', 'day', 'يوم')}
                  </div>
                )}
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setGoalModalOpen(false)}
                >
                  {tx('Annuler', 'Cancel', 'إلغاء')}
                </button>
                <button type="submit" className="btn btn-primary" disabled={savingGoal}>
                  {savingGoal ? '...' : tx('Enregistrer', 'Save', 'حفظ')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
