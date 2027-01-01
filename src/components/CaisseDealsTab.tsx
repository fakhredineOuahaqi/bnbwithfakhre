import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  Briefcase,
  CheckCircle2,
  Clock,
  Download,
  Pencil,
  Plus,
  Search,
  Trash2,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import type { CaisseDeal, CaisseDealCurrency, CaisseDealStatus } from '../types';
import { useApp } from '../context/AppContext';
import { useConfirm } from '../context/confirmContext';
import { formatDate, formatMoney, formatMonthLabel } from '../utils/currency';
import { parseDecimalInput, sanitizeDecimalInput } from '../utils/numberInput';
import { computeInvestedCapitalMad } from '../utils/walletAccounts';

const DEAL_CURRENCIES: CaisseDealCurrency[] = ['EUR', 'USD', 'GBP', 'CHF', 'CAD', 'AED', 'SAR', 'OTHER'];
const QUICK_AMOUNTS = [500, 1000, 2000, 3000, 5000];

const CURRENCY_BADGE_CLASS: Record<CaisseDealCurrency, string> = {
  EUR: 'cur-eur',
  USD: 'cur-usd',
  GBP: 'cur-gbp',
  CHF: 'cur-chf',
  CAD: 'cur-cad',
  AED: 'cur-aed',
  SAR: 'cur-sar',
  OTHER: 'cur-other',
};

function fmtNum(val: number, maxDecimals = 2, fr = true): string {
  return new Intl.NumberFormat(fr ? 'fr-FR' : 'en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDecimals,
  }).format(val);
}

function fmtRate(val: number): string {
  if (!Number.isFinite(val) || val <= 0) return '0';
  return val.toFixed(4).replace(/\.?0+$/, '');
}

function toCsvCell(val: string | number): string {
  const s = String(val ?? '');
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replaceAll('"', '""')}"`;
}

function computePreview(amountStr: string, buyStr: string, sellStr: string, sold: boolean) {
  const amount = parseDecimalInput(amountStr);
  const buyRate = parseDecimalInput(buyStr);
  const sellRate = sold ? parseDecimalInput(sellStr) : 0;
  const validBuy = Number.isFinite(amount) && amount > 0 && Number.isFinite(buyRate) && buyRate > 0;
  const validSell = sold && validBuy && Number.isFinite(sellRate) && sellRate > 0;
  const costMad = validBuy ? Math.round(amount * buyRate * 100) / 100 : 0;
  const revenueMad = validSell ? Math.round(amount * sellRate * 100) / 100 : 0;
  const spread = validSell ? Math.round((sellRate - buyRate) * 10000) / 10000 : 0;
  const profitMad = validSell ? Math.round((revenueMad - costMad) * 100) / 100 : 0;
  return { amount, buyRate, sellRate, validBuy, validSell, costMad, revenueMad, spread, profitMad };
}

interface CaisseDealsTabProps {
  todayIso: string;
  selectedMonth: string;
  hideBalances: boolean;
  onSelectMonth: (month: string) => void;
  focusDealId?: string | null;
  onClearFocusDeal?: () => void;
}

export const CaisseDealsTab: React.FC<CaisseDealsTabProps> = ({
  todayIso,
  selectedMonth,
  hideBalances,
  onSelectMonth,
  focusDealId,
  onClearFocusDeal,
}) => {
  const {
    state,
    addCaisseDeal,
    updateCaisseDeal,
    closeCaisseDeal,
    deleteCaisseDeal,
  } = useApp();
  const confirm = useConfirm();
  const fr = state.language === 'fr';
  const lang = state.language;
  const displayCur = state.currency;

  const deals = useMemo(
    () => (Array.isArray(state.caisseDeals) ? state.caisseDeals : []),
    [state.caisseDeals]
  );

  // Quick-add form state
  const [mode, setMode] = useState<CaisseDealStatus>('sold');
  const [dealDate, setDealDate] = useState(() => todayIso);
  const [sellDate, setSellDate] = useState(() => todayIso);
  const [currency, setCurrency] = useState<CaisseDealCurrency>('EUR');
  const [amount, setAmount] = useState('');
  const [buyRate, setBuyRate] = useState('');
  const [sellRate, setSellRate] = useState('');
  const [buySource, setBuySource] = useState('');
  const [sellOffice, setSellOffice] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // Search filter
  const [searchQuery, setSearchQuery] = useState('');

  // Sell (close) modal for an open position
  const [sellingDeal, setSellingDeal] = useState<CaisseDeal | null>(null);
  const [closeSellRate, setCloseSellRate] = useState('');
  const [closeSellDate, setCloseSellDate] = useState(() => todayIso);
  const [closeSellOffice, setCloseSellOffice] = useState('');
  const [closeNotes, setCloseNotes] = useState('');
  const [savingClose, setSavingClose] = useState(false);

  // Edit modal
  const [editingDeal, setEditingDeal] = useState<CaisseDeal | null>(null);
  const [editStatus, setEditStatus] = useState<CaisseDealStatus>('sold');
  const [editDealDate, setEditDealDate] = useState('');
  const [editSellDate, setEditSellDate] = useState('');
  const [editCurrency, setEditCurrency] = useState<CaisseDealCurrency>('EUR');
  const [editAmount, setEditAmount] = useState('');
  const [editBuyRate, setEditBuyRate] = useState('');
  const [editSellRate, setEditSellRate] = useState('');
  const [editBuySource, setEditBuySource] = useState('');
  const [editSellOffice, setEditSellOffice] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const openEdit = (d: CaisseDeal) => {
    setEditingDeal(d);
    setEditStatus(d.status);
    setEditDealDate(d.dealDate);
    setEditSellDate(d.sellDate || d.dealDate || todayIso);
    setEditCurrency(d.currency);
    setEditAmount(String(d.amount));
    setEditBuyRate(String(d.buyRate));
    setEditSellRate(d.sellRate > 0 ? String(d.sellRate) : '');
    setEditBuySource(d.buySource ?? '');
    setEditSellOffice(d.sellOffice ?? '');
    setEditNotes(d.notes ?? '');
  };

  // If parent asks to jump directly to a specific deal (e.g. clicked from Historique), handle without effect setState
  const requestedDeal = useMemo(
    () => (focusDealId ? deals.find((d) => d.id === focusDealId) ?? null : null),
    [focusDealId, deals]
  );

  const mask = (s: string) => (hideBalances ? '••••••' : s);
  const fmt = (mad: number, decimals = 0) =>
    mask(formatMoney(mad, displayCur, lang, { decimals }));

  const openDeals = useMemo(
    () =>
      deals
        .filter((d) => d.status === 'open')
        .sort((a, b) => b.dealDate.localeCompare(a.dealDate)),
    [deals]
  );

  const soldDealsScoped = useMemo(() => {
    const list = deals.filter((d) => d.status === 'sold');
    const scoped = selectedMonth === 'all' ? list : list.filter((d) => d.month === selectedMonth);
    return scoped.sort((a, b) => (b.sellDate || b.dealDate).localeCompare(a.sellDate || a.dealDate));
  }, [deals, selectedMonth]);

  const filteredSold = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return soldDealsScoped;
    return soldDealsScoped.filter(
      (d) =>
        d.currency.toLowerCase().includes(q) ||
        (d.buySource ?? '').toLowerCase().includes(q) ||
        (d.sellOffice ?? '').toLowerCase().includes(q) ||
        (d.notes ?? '').toLowerCase().includes(q) ||
        d.dealDate.includes(q) ||
        (d.sellDate ?? '').includes(q) ||
        String(d.amount).includes(q)
    );
  }, [soldDealsScoped, searchQuery]);

  const stats = useMemo(() => {
    const profitMad = Math.round(soldDealsScoped.reduce((s, d) => s + (Number(d.profitMad) || 0), 0) * 100) / 100;
    const costMad = Math.round(soldDealsScoped.reduce((s, d) => s + (Number(d.costMad) || 0), 0) * 100) / 100;
    const openCostMad = Math.round(openDeals.reduce((s, d) => s + (Number(d.costMad) || 0), 0) * 100) / 100;
    const openByCur = new Map<CaisseDealCurrency, number>();
    for (const d of openDeals) {
      openByCur.set(d.currency, Math.round(((openByCur.get(d.currency) ?? 0) + d.amount) * 100) / 100);
    }
    const soldByCur = new Map<CaisseDealCurrency, { count: number; amount: number; profitMad: number }>();
    for (const d of soldDealsScoped) {
      const b = soldByCur.get(d.currency) ?? { count: 0, amount: 0, profitMad: 0 };
      b.count += 1;
      b.amount = Math.round((b.amount + d.amount) * 100) / 100;
      b.profitMad = Math.round((b.profitMad + d.profitMad) * 100) / 100;
      soldByCur.set(d.currency, b);
    }
    return {
      profitMad,
      costMad,
      soldCount: soldDealsScoped.length,
      openCount: openDeals.length,
      openCostMad,
      openSummary: [...openByCur.entries()].map(([c, v]) => `${fmtNum(v, 2, fr)} ${c}`).join(' · '),
      soldByCur: [...soldByCur.entries()].sort((a, b) => b[1].profitMad - a[1].profitMad),
    };
  }, [soldDealsScoped, openDeals, fr]);

  const investedCapitalMad = useMemo(
    () => computeInvestedCapitalMad(Array.isArray(state.moneyTransactions) ? state.moneyTransactions : []),
    [state.moneyTransactions]
  );

  const formPreview = computePreview(amount, buyRate, sellRate, mode === 'sold');
  const closePreview = sellingDeal
    ? computePreview(String(sellingDeal.amount), String(sellingDeal.buyRate), closeSellRate, true)
    : null;
  const editPreview = computePreview(editAmount, editBuyRate, editSellRate, editStatus === 'sold');

  const canSubmit =
    !saving &&
    formPreview.validBuy &&
    (mode === 'open' || formPreview.validSell);

  const handleSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!canSubmit) return;
    setSaving(true);
    const ok = await addCaisseDeal({
      dealDate: dealDate || todayIso,
      sellDate: mode === 'sold' ? sellDate || dealDate || todayIso : undefined,
      currency,
      amount: formPreview.amount,
      buyRate: formPreview.buyRate,
      sellRate: mode === 'sold' ? formPreview.sellRate : 0,
      status: mode,
      buySource: buySource.trim(),
      sellOffice: sellOffice.trim(),
      notes: notes.trim(),
    });
    setSaving(false);
    if (ok) {
      setAmount('');
      setBuyRate('');
      setSellRate('');
      setBuySource('');
      setSellOffice('');
      setNotes('');
      const targetMonth = (mode === 'sold' ? sellDate || dealDate : dealDate).slice(0, 7);
      if (selectedMonth !== 'all' && targetMonth && selectedMonth !== targetMonth) {
        onSelectMonth(targetMonth);
      }
    }
  };

  const openCloseModal = (d: CaisseDeal) => {
    setSellingDeal(d);
    setCloseSellRate(d.sellRate > 0 ? String(d.sellRate) : '');
    setCloseSellDate(todayIso);
    setCloseSellOffice(d.sellOffice ?? '');
    setCloseNotes(d.notes ?? '');
  };

  const handleConfirmClose = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!sellingDeal || !closePreview?.validSell) return;
    setSavingClose(true);
    const ok = await closeCaisseDeal(sellingDeal.id, {
      sellRate: closePreview.sellRate,
      sellDate: closeSellDate || todayIso,
      sellOffice: closeSellOffice.trim(),
      notes: closeNotes.trim(),
    });
    setSavingClose(false);
    if (ok) setSellingDeal(null);
  };

  const handleSaveEdit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!editingDeal || !editPreview.validBuy || (editStatus === 'sold' && !editPreview.validSell)) return;
    setSavingEdit(true);
    const ok = await updateCaisseDeal(editingDeal.id, {
      status: editStatus,
      dealDate: editDealDate || todayIso,
      sellDate: editStatus === 'sold' ? editSellDate || editDealDate || todayIso : '',
      currency: editCurrency,
      amount: editPreview.amount,
      buyRate: editPreview.buyRate,
      sellRate: editStatus === 'sold' ? editPreview.sellRate : 0,
      buySource: editBuySource.trim(),
      sellOffice: editSellOffice.trim(),
      notes: editNotes.trim(),
    });
    setSavingEdit(false);
    if (ok) setEditingDeal(null);
  };

  const handleDelete = async (d: CaisseDeal) => {
    const ok = await confirm({
      tone: 'danger',
      badge: fr ? 'Change' : 'Exchange',
      title: fr ? 'Supprimer cette opération ?' : 'Delete this exchange deal?',
      description: `${fmtNum(d.amount, 2, fr)} ${d.currency} (${fmtRate(d.buyRate)}${
        d.status === 'sold' ? ` → ${fmtRate(d.sellRate)}` : ''
      })${d.status === 'sold' && d.profitMad > 0 ? (fr ? ' — le revenu lié en Caisse sera aussi supprimé.' : ' — its linked Caisse income will also be removed.') : ''}`,
      confirmLabel: fr ? 'Supprimer' : 'Delete',
      cancelLabel: fr ? 'Annuler' : 'Cancel',
    });
    if (!ok) return;
    await deleteCaisseDeal(d.id);
  };

  const handleExportCsv = () => {
    const rows = [
      ['Status', 'Buy Date', 'Sell Date', 'Currency', 'Amount', 'Buy Rate', 'Sell Rate', 'Cost MAD', 'Revenue MAD', 'Profit MAD', 'Client/Source', 'Sell Office', 'Notes'],
      ...deals
        .slice()
        .sort((a, b) => (b.sellDate || b.dealDate).localeCompare(a.sellDate || a.dealDate))
        .map((d) => [
          d.status,
          d.dealDate,
          d.sellDate ?? '',
          d.currency,
          d.amount,
          d.buyRate,
          d.sellRate,
          d.costMad,
          d.revenueMad,
          d.profitMad,
          d.buySource ?? '',
          d.sellOffice ?? '',
          d.notes ?? '',
        ]),
    ];
    const csv = rows.map((r) => r.map(toCsvCell).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `caisse-change-${selectedMonth}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const renderProfit = (profitMad: number) => {
    const cls = profitMad > 0 ? 'pos' : profitMad < 0 ? 'neg' : 'flat';
    const prefix = profitMad > 0 ? '+' : '';
    return (
      <strong className={`num mw-cs-deal-profit ${cls}`}>
        {prefix}
        {fmt(profitMad)}
      </strong>
    );
  };

  return (
    <div className="mw-cs-prog-stack">
      {/* Focused deal callout if navigated from Historique */}
      {requestedDeal && (
        <div className="mw-cs-focus-banner">
          <div>
            <ArrowLeftRight size={14} />
            <span>
              {fr
                ? `Opération liée : ${fmtNum(requestedDeal.amount, 2, fr)} ${requestedDeal.currency} (${fmtRate(requestedDeal.buyRate)} → ${fmtRate(requestedDeal.sellRate)})`
                : `Linked deal: ${fmtNum(requestedDeal.amount, 2, fr)} ${requestedDeal.currency} (${fmtRate(requestedDeal.buyRate)} → ${fmtRate(requestedDeal.sellRate)})`}
            </span>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="mw-cs-ghost-btn"
              onClick={() => {
                openEdit(requestedDeal);
                onClearFocusDeal?.();
              }}
            >
              <Pencil size={12} />
              <span>{fr ? 'Modifier' : 'Edit'}</span>
            </button>
            <button
              type="button"
              className="mw-cs-ico-btn"
              onClick={() => onClearFocusDeal?.()}
              aria-label={fr ? 'Fermer' : 'Dismiss'}
            >
              <X size={13} />
            </button>
          </div>
        </div>
      )}

      {/* KPI Summary Strip */}
      <div className="mw-cs-deal-kpis">
        <div className="mw-cs-deal-kpi profit">
          <span className="mw-cs-deal-kpi-lbl">
            {stats.profitMad >= 0 ? <TrendingUp size={13} /> : <TrendingDown size={13} />}
            {fr ? 'Bénéfice change' : 'Exchange profit'}
          </span>
          <strong className={`num ${stats.profitMad < 0 ? 'neg' : ''}`}>
            {stats.profitMad > 0 ? '+' : ''}
            {fmt(stats.profitMad)}
          </strong>
          <small>
            {selectedMonth === 'all'
              ? fr
                ? 'Tous les mois'
                : 'All months'
              : formatMonthLabel(selectedMonth, lang)}{' '}
            · {stats.soldCount} {fr ? 'vendu(s)' : 'sold'}
          </small>
        </div>

        <div className="mw-cs-deal-kpi">
          <span className="mw-cs-deal-kpi-lbl">
            <ArrowLeftRight size={13} />
            {fr ? 'Volume acheté' : 'Volume traded'}
          </span>
          <strong className="num">{fmt(stats.costMad)}</strong>
          <small>
            {fr
              ? `${stats.soldCount} opération(s) clôturée(s)`
              : `${stats.soldCount} closed deal(s)`}
          </small>
        </div>

        <div className={`mw-cs-deal-kpi ${stats.openCount > 0 ? 'open' : ''}`}>
          <span className="mw-cs-deal-kpi-lbl">
            <Clock size={13} />
            {fr ? 'En stock (à revendre)' : 'Open stock'}
          </span>
          <strong className="num">
            {stats.openCount > 0 ? fmt(stats.openCostMad) : '—'}
          </strong>
          <small>
            {stats.openCount > 0
              ? stats.openSummary
              : fr
                ? 'Aucune devise en attente'
                : 'No pending currency'}
          </small>
        </div>
      </div>

      {investedCapitalMad > 0 && (
        <div className="mw-cs-cap-banner">
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            <Briefcase size={14} style={{ color: '#7c3aed', flexShrink: 0 }} />
            <span>
              {fr ? 'Capital engagé depuis Mon Argent :' : 'Capital deployed from My Wallet:'}{' '}
              <strong className="num">{fmt(investedCapitalMad)}</strong>
            </span>
          </div>
          <small>
            {fr
              ? 'Exclu des dépenses dans Mon Argent'
              : 'Excluded from expenses in My Wallet'}
          </small>
        </div>
      )}

      {/* Buy & Resell Deal Calculator / Form */}
      <form className="mw-cs-card mw-cs-deal-form" onSubmit={handleSubmit}>
        <div className="mw-cs-card-head">
          <div>
            <h3>{fr ? 'Nouvelle opération d’achat / revente' : 'New buy & resell deal'}</h3>
            <small>
              {fr
                ? 'Le bénéfice (vente − achat) est ajouté automatiquement aux revenus Caisse'
                : 'The profit (sell − buy) is automatically added to your Caisse income'}
            </small>
          </div>
          <div className="mw-cs-seg" role="group" aria-label={fr ? 'Statut' : 'Status'}>
            <button
              type="button"
              className={mode === 'sold' ? 'active' : ''}
              onClick={() => setMode('sold')}
            >
              <CheckCircle2 size={13} />
              <span>{fr ? 'Vendu' : 'Sold'}</span>
            </button>
            <button
              type="button"
              className={mode === 'open' ? 'active' : ''}
              onClick={() => setMode('open')}
            >
              <Clock size={13} />
              <span>{fr ? 'En stock' : 'Open'}</span>
            </button>
          </div>
        </div>

        <div className="mw-cs-deal-amt-bar">
          <div className="mw-cs-chips">
            {QUICK_AMOUNTS.map((n) => (
              <button
                key={n}
                type="button"
                className={`mw-cs-chip num ${parseDecimalInput(amount) === n ? 'selected' : ''}`}
                onClick={() => setAmount(String(n))}
              >
                {fmtNum(n, 0, fr)}
              </button>
            ))}
          </div>
        </div>

        <div className="mw-cs-deal-grid">
          <label className="mw-cs-field">
            <span>{fr ? 'Devise' : 'Currency'}</span>
            <select
              className="mw-cs-input"
              value={currency}
              onChange={(e) => setCurrency(e.target.value as CaisseDealCurrency)}
            >
              {DEAL_CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>

          <label className="mw-cs-field">
            <span>{fr ? 'Montant acheté' : 'Amount bought'}</span>
            <input
              type="text"
              inputMode="decimal"
              autoComplete="off"
              className="mw-cs-input num amount"
              placeholder="3000"
              value={amount}
              onChange={(e) => setAmount(sanitizeDecimalInput(e.target.value, 2))}
              required
            />
          </label>

          <label className="mw-cs-field">
            <span>{fr ? 'Taux d’achat (MAD)' : 'Buy rate (MAD)'}</span>
            <input
              type="text"
              inputMode="decimal"
              autoComplete="off"
              className="mw-cs-input num"
              placeholder="10.50"
              value={buyRate}
              onChange={(e) => setBuyRate(sanitizeDecimalInput(e.target.value, 4))}
              required
            />
          </label>

          {mode === 'sold' && (
            <label className="mw-cs-field">
              <span>{fr ? 'Taux de vente (MAD)' : 'Sell rate (MAD)'}</span>
              <input
                type="text"
                inputMode="decimal"
                autoComplete="off"
                className="mw-cs-input num"
                placeholder="10.72"
                value={sellRate}
                onChange={(e) => setSellRate(sanitizeDecimalInput(e.target.value, 4))}
                required
              />
            </label>
          )}

          <label className="mw-cs-field">
            <span>{fr ? 'Date d’achat' : 'Buy date'}</span>
            <input
              type="date"
              className="mw-cs-input"
              value={dealDate}
              onChange={(e) => setDealDate(e.target.value)}
              required
            />
          </label>

          {mode === 'sold' && (
            <label className="mw-cs-field">
              <span>{fr ? 'Date de vente' : 'Sell date'}</span>
              <input
                type="date"
                className="mw-cs-input"
                value={sellDate}
                onChange={(e) => setSellDate(e.target.value)}
                required
              />
            </label>
          )}

          <label className="mw-cs-field">
            <span>{fr ? 'Client / Source (opt.)' : 'Client / Source (opt.)'}</span>
            <input
              type="text"
              maxLength={120}
              className="mw-cs-input"
              placeholder={fr ? 'Ex: Client touriste' : 'e.g. Walk-in client'}
              value={buySource}
              onChange={(e) => setBuySource(e.target.value)}
            />
          </label>

          {mode === 'sold' && (
            <label className="mw-cs-field">
              <span>{fr ? 'Bureau de vente (opt.)' : 'Resell office (opt.)'}</span>
              <input
                type="text"
                maxLength={120}
                className="mw-cs-input"
                placeholder={fr ? 'Ex: Bureau Guéliz' : 'e.g. Gueliz office'}
                value={sellOffice}
                onChange={(e) => setSellOffice(e.target.value)}
              />
            </label>
          )}

          <label className="mw-cs-field mw-cs-deal-note-field">
            <span>{fr ? 'Note (opt.)' : 'Note (opt.)'}</span>
            <input
              type="text"
              maxLength={300}
              className="mw-cs-input"
              placeholder={fr ? 'Détail optionnel...' : 'Optional note...'}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </label>
        </div>

        {/* Live Calculation Bar */}
        {formPreview.validBuy && (
          <div
            className={`mw-cs-deal-preview ${
              mode === 'sold' && formPreview.validSell
                ? formPreview.profitMad > 0
                  ? 'pos'
                  : formPreview.profitMad < 0
                    ? 'neg'
                    : ''
                : 'open'
            }`}
          >
            <div className="mw-cs-deal-prev-stats">
              <div>
                <small>{fr ? 'Coût achat' : 'Buy cost'}</small>
                <strong className="num">{formatMoney(formPreview.costMad, 'MAD', lang, { decimals: 2 })}</strong>
              </div>
              {mode === 'sold' && formPreview.validSell && (
                <>
                  <ArrowRight size={14} className="muted" />
                  <div>
                    <small>{fr ? 'Total vente' : 'Sell total'}</small>
                    <strong className="num">{formatMoney(formPreview.revenueMad, 'MAD', lang, { decimals: 2 })}</strong>
                  </div>
                  <div>
                    <small>{fr ? 'Écart / unité' : 'Spread / unit'}</small>
                    <strong className="num">
                      {formPreview.spread > 0 ? '+' : ''}
                      {fmtRate(formPreview.spread)}
                    </strong>
                  </div>
                </>
              )}
            </div>

            <div className="mw-cs-deal-prev-res">
              {mode === 'sold' && formPreview.validSell ? (
                <>
                  <strong className="num">
                    {formPreview.profitMad > 0 ? '+' : ''}
                    {formatMoney(formPreview.profitMad, 'MAD', lang, { decimals: 2 })}
                  </strong>
                  <small>
                    {formPreview.profitMad > 0
                      ? fr
                        ? 'Ajouté auto en Caisse'
                        : 'Auto-added to Caisse'
                      : fr
                        ? 'Non ajouté en Caisse (≤ 0)'
                        : 'Not added to Caisse (≤ 0)'}
                  </small>
                </>
              ) : (
                <>
                  <strong>{fr ? 'En attente de revente' : 'Holding in stock'}</strong>
                  <small>
                    {fr ? 'À clôturer plus tard' : 'Close once sold'}
                  </small>
                </>
              )}
            </div>
          </div>
        )}

        <div className="mw-cs-deal-submit-row">
          <button type="submit" className="mw-cs-submit" disabled={!canSubmit}>
            <Plus size={15} />
            <span>
              {saving
                ? '...'
                : mode === 'sold'
                  ? fr
                    ? 'Enregistrer & ajouter en Caisse'
                    : 'Save & add profit to Caisse'
                  : fr
                    ? 'Enregistrer en stock'
                    : 'Save open position'}
            </span>
          </button>
        </div>
      </form>

      {/* Open / Unsold Positions */}
      {openDeals.length > 0 && (
        <section className="mw-cs-card mw-cs-deal-open-card">
          <div className="mw-cs-card-head">
            <div>
              <h3>
                {fr
                  ? `Devises en stock (${openDeals.length})`
                  : `Open positions (${openDeals.length})`}
              </h3>
              <small>
                {fr
                  ? 'Cliquez sur « Vendre » dès que vous revendez à un autre bureau'
                  : 'Tap "Sell" as soon as you resell at another office'}
              </small>
            </div>
          </div>
          <div className="mw-cs-entry-list">
            {openDeals.map((d) => (
              <div key={d.id} className="mw-cs-deal-row open">
                <div className="mw-cs-entry-left">
                  <span className={`mw-cs-cur-badge ${CURRENCY_BADGE_CLASS[d.currency]}`}>
                    {d.currency}
                  </span>
                  <div className="mw-cs-deal-meta">
                    <div className="mw-cs-deal-title">
                      <strong className="num">
                        {fmtNum(d.amount, 2, fr)} {d.currency}
                      </strong>
                      <span className="mw-cs-rate-pill num">
                        {fr ? 'Achat' : 'Buy'} {fmtRate(d.buyRate)}
                      </span>
                    </div>
                    <small className="muted num">
                      {formatDate(d.dealDate, lang)} · {fr ? 'Coût' : 'Cost'} {fmt(d.costMad)}
                      {d.buySource ? ` · ${d.buySource}` : ''}
                      {d.notes ? ` · ${d.notes}` : ''}
                    </small>
                  </div>
                </div>
                <div className="mw-cs-deal-right">
                  <button
                    type="button"
                    className="mw-cs-sell-btn"
                    onClick={() => openCloseModal(d)}
                  >
                    <CheckCircle2 size={13} />
                    <span>{fr ? 'Vendre' : 'Sell'}</span>
                  </button>
                  <div className="mw-cs-entry-actions">
                    <button
                      type="button"
                      className="mw-cs-ico-btn"
                      onClick={() => openEdit(d)}
                      title={fr ? 'Modifier' : 'Edit'}
                      aria-label={fr ? 'Modifier' : 'Edit'}
                    >
                      <Pencil size={13} />
                    </button>
                    <button
                      type="button"
                      className="mw-cs-ico-btn danger"
                      onClick={() => void handleDelete(d)}
                      title={fr ? 'Supprimer' : 'Delete'}
                      aria-label={fr ? 'Supprimer' : 'Delete'}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Sold Deals History */}
      <section className="mw-cs-card">
        <div className="mw-cs-card-head">
          <div>
            <h3>{fr ? 'Opérations clôturées' : 'Completed deals'}</h3>
            <small>
              {selectedMonth === 'all'
                ? fr
                  ? 'Tous les mois'
                  : 'All months'
                : formatMonthLabel(selectedMonth, lang)}
            </small>
          </div>
          <button
            type="button"
            className="mw-cs-ghost-btn"
            onClick={handleExportCsv}
            disabled={deals.length === 0}
          >
            <Download size={14} />
            <span>CSV</span>
          </button>
        </div>

        {stats.soldByCur.length > 0 && (
          <div className="mw-cs-deal-cur-strip">
            {stats.soldByCur.map(([c, info]) => (
              <div key={c} className="mw-cs-deal-cur-pill">
                <span className={`mw-cs-cur-badge ${CURRENCY_BADGE_CLASS[c]}`}>{c}</span>
                <span className="num muted">
                  {fmtNum(info.amount, 0, fr)} ({info.count})
                </span>
                <strong className={`num ${info.profitMad < 0 ? 'neg' : 'pos'}`}>
                  {info.profitMad > 0 ? '+' : ''}
                  {fmt(info.profitMad)}
                </strong>
              </div>
            ))}
          </div>
        )}

        <div className="mw-cs-hist-toolbar">
          <div className="mw-cs-search-wrap">
            <Search size={14} />
            <input
              type="search"
              placeholder={
                fr ? 'Rechercher devise, bureau, client...' : 'Search currency, office, client...'
              }
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        {filteredSold.length === 0 ? (
          <div className="mw-cs-empty">
            <ArrowLeftRight size={22} />
            <span>
              {searchQuery
                ? fr
                  ? 'Aucun résultat pour cette recherche.'
                  : 'No deals match your search.'
                : fr
                  ? 'Aucune opération de change sur cette période.'
                  : 'No completed exchange deals for this period yet.'}
            </span>
          </div>
        ) : (
          <div className="mw-cs-entry-list">
            {filteredSold.map((d) => {
              const spread = Math.round((d.sellRate - d.buyRate) * 10000) / 10000;
              return (
                <div key={d.id} className="mw-cs-deal-row">
                  <div className="mw-cs-entry-left">
                    <span className={`mw-cs-cur-badge ${CURRENCY_BADGE_CLASS[d.currency]}`}>
                      {d.currency}
                    </span>
                    <div className="mw-cs-deal-meta">
                      <div className="mw-cs-deal-title">
                        <strong className="num">
                          {fmtNum(d.amount, 2, fr)} {d.currency}
                        </strong>
                        <span className={`mw-cs-rate-pill num ${spread > 0 ? 'pos' : spread < 0 ? 'neg' : ''}`}>
                          {fmtRate(d.buyRate)} → {fmtRate(d.sellRate)}
                          {spread !== 0 ? ` (${spread > 0 ? '+' : ''}${fmtRate(spread)})` : ''}
                        </span>
                      </div>
                      <small className="muted num">
                        {formatDate(d.sellDate || d.dealDate, lang)} · {fmt(d.costMad)} → {fmt(d.revenueMad)}
                        {d.buySource ? ` · ${d.buySource}` : ''}
                        {d.sellOffice ? ` → ${d.sellOffice}` : ''}
                        {d.notes ? ` · ${d.notes}` : ''}
                      </small>
                    </div>
                  </div>

                  <div className="mw-cs-deal-right">
                    <div className="mw-cs-deal-profit-col">
                      {renderProfit(d.profitMad)}
                      {d.profitMad > 0 && (
                        <small className="mw-cs-synced-tag">
                          {fr ? 'En Caisse' : 'In Caisse'}
                        </small>
                      )}
                    </div>
                    <div className="mw-cs-entry-actions">
                      <button
                        type="button"
                        className="mw-cs-ico-btn"
                        onClick={() => openEdit(d)}
                        title={fr ? 'Modifier' : 'Edit'}
                        aria-label={fr ? 'Modifier' : 'Edit'}
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        type="button"
                        className="mw-cs-ico-btn danger"
                        onClick={() => void handleDelete(d)}
                        title={fr ? 'Supprimer' : 'Delete'}
                        aria-label={fr ? 'Supprimer' : 'Delete'}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Sell / Close Open Deal Modal */}
      {sellingDeal && (
        <div className="modal-backdrop" onClick={() => setSellingDeal(null)}>
          <div className="modal-dialog mw-cs-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>
                {fr ? 'Clôturer la vente' : 'Sell open position'} ·{' '}
                {fmtNum(sellingDeal.amount, 2, fr)} {sellingDeal.currency}
              </h2>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setSellingDeal(null)}
                aria-label={fr ? 'Fermer' : 'Close'}
              >
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleConfirmClose}>
              <div className="modal-body mw-cs-modal-body">
                <div className="mw-cs-conv-note num">
                  {fr ? 'Achat initial' : 'Bought at'}: {fmtRate(sellingDeal.buyRate)} MAD ·{' '}
                  {formatMoney(sellingDeal.costMad, 'MAD', lang, { decimals: 2 })}
                </div>
                <div className="mw-cs-field-row">
                  <label className="mw-cs-field">
                    <span>{fr ? 'Taux de vente (MAD)' : 'Sell rate (MAD)'}</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      className="mw-cs-input num"
                      placeholder="10.72"
                      value={closeSellRate}
                      onChange={(e) => setCloseSellRate(sanitizeDecimalInput(e.target.value, 4))}
                      required
                      autoFocus
                    />
                  </label>
                  <label className="mw-cs-field">
                    <span>{fr ? 'Date de vente' : 'Sell date'}</span>
                    <input
                      type="date"
                      className="mw-cs-input"
                      value={closeSellDate}
                      onChange={(e) => setCloseSellDate(e.target.value)}
                      required
                    />
                  </label>
                </div>
                <label className="mw-cs-field">
                  <span>{fr ? 'Bureau de vente (opt.)' : 'Resell office (opt.)'}</span>
                  <input
                    type="text"
                    maxLength={120}
                    className="mw-cs-input"
                    value={closeSellOffice}
                    onChange={(e) => setCloseSellOffice(e.target.value)}
                  />
                </label>
                <label className="mw-cs-field">
                  <span>{fr ? 'Note (opt.)' : 'Note (opt.)'}</span>
                  <input
                    type="text"
                    maxLength={300}
                    className="mw-cs-input"
                    value={closeNotes}
                    onChange={(e) => setCloseNotes(e.target.value)}
                  />
                </label>
                {closePreview?.validSell && (
                  <div
                    className={`mw-cs-deal-preview modal ${
                      closePreview.profitMad > 0
                        ? 'pos'
                        : closePreview.profitMad < 0
                          ? 'neg'
                          : ''
                    }`}
                  >
                    <div>
                      <small>{fr ? 'Total vente' : 'Sell total'}</small>
                      <strong className="num">
                        {formatMoney(closePreview.revenueMad, 'MAD', lang, { decimals: 2 })}
                      </strong>
                    </div>
                    <div className="mw-cs-deal-prev-res">
                      <strong className="num">
                        {closePreview.profitMad > 0 ? '+' : ''}
                        {formatMoney(closePreview.profitMad, 'MAD', lang, { decimals: 2 })}
                      </strong>
                      <small>
                        {closePreview.profitMad > 0
                          ? fr
                            ? 'Ajouté en Caisse'
                            : 'Added to Caisse'
                          : fr
                            ? 'Non ajouté (≤ 0)'
                            : 'Not added (≤ 0)'}
                      </small>
                    </div>
                  </div>
                )}
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setSellingDeal(null)}
                >
                  {fr ? 'Annuler' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={savingClose || !closePreview?.validSell}
                >
                  {savingClose ? '...' : fr ? 'Confirmer la vente' : 'Confirm sale'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Deal Modal */}
      {editingDeal && (
        <div className="modal-backdrop" onClick={() => setEditingDeal(null)}>
          <div className="modal-dialog mw-cs-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>{fr ? 'Modifier l’opération' : 'Edit exchange deal'}</h2>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setEditingDeal(null)}
                aria-label={fr ? 'Fermer' : 'Close'}
              >
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleSaveEdit}>
              <div className="modal-body mw-cs-modal-body">
                <div className="mw-cs-seg" role="group">
                  <button
                    type="button"
                    className={editStatus === 'sold' ? 'active' : ''}
                    onClick={() => setEditStatus('sold')}
                  >
                    {fr ? 'Vendu' : 'Sold'}
                  </button>
                  <button
                    type="button"
                    className={editStatus === 'open' ? 'active' : ''}
                    onClick={() => setEditStatus('open')}
                  >
                    {fr ? 'En stock' : 'Open'}
                  </button>
                </div>
                <div className="mw-cs-field-row">
                  <label className="mw-cs-field">
                    <span>{fr ? 'Montant' : 'Amount'}</span>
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
                    <span>{fr ? 'Devise' : 'Currency'}</span>
                    <select
                      className="mw-cs-input"
                      value={editCurrency}
                      onChange={(e) => setEditCurrency(e.target.value as CaisseDealCurrency)}
                    >
                      {DEAL_CURRENCIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="mw-cs-field-row">
                  <label className="mw-cs-field">
                    <span>{fr ? 'Taux achat' : 'Buy rate'}</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      className="mw-cs-input num"
                      value={editBuyRate}
                      onChange={(e) => setEditBuyRate(sanitizeDecimalInput(e.target.value, 4))}
                      required
                    />
                  </label>
                  {editStatus === 'sold' && (
                    <label className="mw-cs-field">
                      <span>{fr ? 'Taux vente' : 'Sell rate'}</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        className="mw-cs-input num"
                        value={editSellRate}
                        onChange={(e) => setEditSellRate(sanitizeDecimalInput(e.target.value, 4))}
                        required
                      />
                    </label>
                  )}
                </div>
                <div className="mw-cs-field-row">
                  <label className="mw-cs-field">
                    <span>{fr ? 'Date achat' : 'Buy date'}</span>
                    <input
                      type="date"
                      className="mw-cs-input"
                      value={editDealDate}
                      onChange={(e) => setEditDealDate(e.target.value)}
                      required
                    />
                  </label>
                  {editStatus === 'sold' && (
                    <label className="mw-cs-field">
                      <span>{fr ? 'Date vente' : 'Sell date'}</span>
                      <input
                        type="date"
                        className="mw-cs-input"
                        value={editSellDate}
                        onChange={(e) => setEditSellDate(e.target.value)}
                        required
                      />
                    </label>
                  )}
                </div>
                <div className="mw-cs-field-row">
                  <label className="mw-cs-field">
                    <span>{fr ? 'Client / Source' : 'Client / Source'}</span>
                    <input
                      type="text"
                      maxLength={120}
                      className="mw-cs-input"
                      value={editBuySource}
                      onChange={(e) => setEditBuySource(e.target.value)}
                    />
                  </label>
                  {editStatus === 'sold' && (
                    <label className="mw-cs-field">
                      <span>{fr ? 'Bureau vente' : 'Sell office'}</span>
                      <input
                        type="text"
                        maxLength={120}
                        className="mw-cs-input"
                        value={editSellOffice}
                        onChange={(e) => setEditSellOffice(e.target.value)}
                      />
                    </label>
                  )}
                </div>
                <label className="mw-cs-field">
                  <span>{fr ? 'Note' : 'Note'}</span>
                  <input
                    type="text"
                    maxLength={300}
                    className="mw-cs-input"
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                  />
                </label>
                {editStatus === 'sold' && editPreview.validSell && (
                  <div
                    className={`mw-cs-deal-preview modal ${
                      editPreview.profitMad > 0
                        ? 'pos'
                        : editPreview.profitMad < 0
                          ? 'neg'
                          : ''
                    }`}
                  >
                    <div>
                      <small>{fr ? 'Nouveau profit' : 'Updated profit'}</small>
                    </div>
                    <div className="mw-cs-deal-prev-res">
                      <strong className="num">
                        {editPreview.profitMad > 0 ? '+' : ''}
                        {formatMoney(editPreview.profitMad, 'MAD', lang, { decimals: 2 })}
                      </strong>
                      <small>
                        {editPreview.profitMad > 0
                          ? fr
                            ? 'Revenu Caisse synchronisé'
                            : 'Caisse income synced'
                          : fr
                            ? 'Retiré de Caisse'
                            : 'Removed from Caisse'}
                      </small>
                    </div>
                  </div>
                )}
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setEditingDeal(null)}
                >
                  {fr ? 'Annuler' : 'Cancel'}
                </button>
                <button type="submit" className="btn btn-primary" disabled={savingEdit}>
                  {savingEdit ? '...' : fr ? 'Enregistrer' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
