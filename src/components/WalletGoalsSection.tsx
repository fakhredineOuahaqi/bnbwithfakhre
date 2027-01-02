import React, { forwardRef, useImperativeHandle, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Car,
  CheckCircle2,
  Gem,
  History,
  Home,
  Laptop,
  Loader2,
  Pencil,
  Plane,
  Plus,
  Rocket,
  ShieldCheck,
  Sparkles,
  Target,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import type { Currency, Language, MoneyAccount, MoneyGoal, MoneyGoalIcon, MoneyTransaction } from '../types';
import { useApp } from '../context/AppContext';
import { useConfirm } from '../context/confirmContext';
import { formatDate, formatMoney } from '../utils/currency';
import { isPocketTransactionForGoal } from '../utils/walletAccounts';

export type PocketFilterMode = 'all' | 'active' | 'completed' | 'synced';

export interface WalletGoalsHandle {
  openCreate: () => void;
  openDeposit: () => void;
  openWithdraw: () => void;
}

interface WalletGoalsSectionProps {
  goals: MoneyGoal[];
  accounts: MoneyAccount[];
  accountBalanceMad: Map<string, number>;
  transactions?: MoneyTransaction[];
  avgMonthlySavingsMad: number;
  cur: Currency;
  lang: Language;
  hideBalances: boolean;
  /** Optional filter driven by PocketsPage floating pill rail */
  filterMode?: PocketFilterMode;
  /** Hide compact banner when rendered inside PocketsPage hero */
  hideBanner?: boolean;
}

const POCKET_COLORS = ['#FF385C', '#7C3AED', '#059669', '#2563EB', '#D97706', '#0891B2', '#DB2777', '#0F172A'];

const POCKET_ICONS: Array<{ id: MoneyGoalIcon; label: string; labelFr: string; labelAr: string }> = [
  { id: 'car', label: 'Car', labelFr: 'Voiture', labelAr: 'سيارة' },
  { id: 'home', label: 'Home', labelFr: 'Maison', labelAr: 'منزل' },
  { id: 'plane', label: 'Travel', labelFr: 'Voyage', labelAr: 'سفر' },
  { id: 'shield', label: 'Emergency', labelFr: 'Urgence', labelAr: 'طوارئ' },
  { id: 'laptop', label: 'Tech', labelFr: 'Tech', labelAr: 'تقنية' },
  { id: 'gem', label: 'Luxury', labelFr: 'Réserve', labelAr: 'احتياطي' },
  { id: 'rocket', label: 'Project', labelFr: 'Projet', labelAr: 'مشروع' },
  { id: 'target', label: 'Goal', labelFr: 'Objectif', labelAr: 'هدف' },
];

const POCKET_PRESETS: Array<{
  nameFr: string;
  nameEn: string;
  nameAr: string;
  target: number;
  icon: MoneyGoalIcon;
  color: string;
}> = [
  { nameFr: 'Voiture', nameEn: 'New Car', nameAr: 'سيارة جديدة', target: 120000, icon: 'car', color: '#7C3AED' },
  { nameFr: 'Maison / Apport', nameEn: 'Home Down Payment', nameAr: 'دفعة أولى لمنزل', target: 250000, icon: 'home', color: '#FF385C' },
  { nameFr: 'Voyage', nameEn: 'Travel Fund', nameAr: 'صندوق السفر', target: 20000, icon: 'plane', color: '#0891B2' },
  { nameFr: 'Fonds d’urgence', nameEn: 'Emergency Fund', nameAr: 'صندوق الطوارئ', target: 50000, icon: 'shield', color: '#059669' },
  { nameFr: 'Réserve Impôts / AE', nameEn: 'Taxes Reserve', nameAr: 'احتياطي الضرائب والمقاول الذاتي', target: 20000, icon: 'gem', color: '#2563EB' },
  { nameFr: 'Tech / MacBook', nameEn: 'Tech / MacBook', nameAr: 'تقنية / ماك بوك', target: 18000, icon: 'laptop', color: '#0F172A' },
];

function renderPocketIcon(icon: MoneyGoalIcon, size = 18) {
  switch (icon) {
    case 'home':
      return <Home size={size} />;
    case 'car':
      return <Car size={size} />;
    case 'plane':
      return <Plane size={size} />;
    case 'shield':
      return <ShieldCheck size={size} />;
    case 'laptop':
      return <Laptop size={size} />;
    case 'gem':
      return <Gem size={size} />;
    case 'rocket':
      return <Rocket size={size} />;
    default:
      return <Target size={size} />;
  }
}

export const WalletGoalsSection = forwardRef<WalletGoalsHandle, WalletGoalsSectionProps>(({
  goals,
  accounts,
  accountBalanceMad,
  transactions = [],
  avgMonthlySavingsMad,
  cur,
  lang,
  hideBalances,
  filterMode = 'all',
  hideBanner = false,
}, ref) => {
  const {
    addMoneyGoal,
    updateMoneyGoal,
    contributeMoneyGoal,
    withdrawMoneyGoal,
    deleteMoneyGoal,
    isBusy,
  } = useApp();
  const confirm = useConfirm();
  const ar = lang === 'ar';
  const fr = lang === 'fr';
  const tx = (f: string, e: string, a: string) => (ar ? a : fr ? f : e);
  const mask = (s: string) => (hideBalances ? '••••••' : s);
  const fmtMoney = (mad: number) => mask(formatMoney(mad, cur, lang));

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: '',
    targetAmountMad: '',
    currentAmountMad: '0',
    depositFromAccountId: '',
    linkedAccountId: '',
    syncWithAccount: false,
    targetDate: '',
    color: '#FF385C',
    icon: 'car' as MoneyGoalIcon,
    notes: '',
  });

  // Deposit modal
  const [depositTarget, setDepositTarget] = useState<MoneyGoal | null>(null);
  const [depositAmt, setDepositAmt] = useState('');
  const [depositFromAcc, setDepositFromAcc] = useState('');
  const [depositNote, setDepositNote] = useState('');
  const [depositing, setDepositing] = useState(false);

  // Withdraw modal
  const [withdrawTarget, setWithdrawTarget] = useState<MoneyGoal | null>(null);
  const [withdrawAmt, setWithdrawAmt] = useState('');
  const [withdrawToAcc, setWithdrawToAcc] = useState('');
  const [withdrawNote, setWithdrawNote] = useState('');
  const [withdrawing, setWithdrawing] = useState(false);

  // History modal
  const [historyGoal, setHistoryGoal] = useState<MoneyGoal | null>(null);

  // Custom delete-with-refund modal for funded virtual pockets
  const [deleteTarget, setDeleteTarget] = useState<MoneyGoal | null>(null);
  const [refundAccId, setRefundAccId] = useState('');
  const [deletingModal, setDeletingModal] = useState(false);

  const accountById = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const defaultSourceAcc = useMemo(
    () =>
      accounts.find((a) => a.isPayoutDefault) ||
      accounts.find((a) => a.type === 'bank') ||
      accounts[0] ||
      null,
    [accounts]
  );

  const enriched = useMemo(() => {
    return goals.map((g) => {
      const savedMad =
        g.syncWithAccount && g.linkedAccountId
          ? Math.max(0, accountBalanceMad.get(g.linkedAccountId) ?? 0)
          : Math.max(0, g.currentAmountMad || 0);
      const targetMad = Math.max(1, g.targetAmountMad || 1);
      const pct = Math.min(100, Math.round((savedMad / targetMad) * 100));
      const remainingMad = Math.max(0, Math.round((targetMad - savedMad) * 100) / 100);
      const etaMonths =
        remainingMad > 0 && avgMonthlySavingsMad > 50
          ? Math.ceil((remainingMad / avgMonthlySavingsMad) * 10) / 10
          : null;
      const txCount = transactions.filter((t) => isPocketTransactionForGoal(t, g.id)).length;
      return {
        ...g,
        savedMad,
        remainingMad,
        pct,
        etaMonths,
        txCount,
        reached: savedMad >= targetMad || g.isCompleted,
      };
    });
  }, [goals, accountBalanceMad, avgMonthlySavingsMad, transactions]);

  const filtered = useMemo(() => {
    return enriched.filter((g) => {
      if (filterMode === 'active') return !g.reached;
      if (filterMode === 'completed') return g.reached;
      if (filterMode === 'synced') return g.syncWithAccount;
      return true;
    });
  }, [enriched, filterMode]);

  const totals = useMemo(() => {
    const saved = enriched.reduce((s, g) => s + g.savedMad, 0);
    const target = enriched.reduce((s, g) => s + g.targetAmountMad, 0);
    return {
      saved: Math.round(saved * 100) / 100,
      target: Math.round(target * 100) / 100,
      pct: target > 0 ? Math.min(100, Math.round((saved / target) * 100)) : 0,
    };
  }, [enriched]);

  const openAdd = (preset?: (typeof POCKET_PRESETS)[number]) => {
    setEditingId(null);
    setForm({
      name: preset ? tx(preset.nameFr, preset.nameEn, preset.nameAr) : '',
      targetAmountMad: preset ? String(preset.target) : '',
      currentAmountMad: '0',
      depositFromAccountId: defaultSourceAcc?.id || '',
      linkedAccountId: '',
      syncWithAccount: false,
      targetDate: '',
      color: preset?.color || POCKET_COLORS[goals.length % POCKET_COLORS.length],
      icon: preset?.icon || 'car',
      notes: '',
    });
    setModalOpen(true);
  };

  const openEdit = (g: MoneyGoal) => {
    setEditingId(g.id);
    setForm({
      name: g.name,
      targetAmountMad: String(g.targetAmountMad),
      currentAmountMad: String(g.currentAmountMad),
      depositFromAccountId: '',
      linkedAccountId: g.linkedAccountId || '',
      syncWithAccount: Boolean(g.syncWithAccount),
      targetDate: g.targetDate || '',
      color: g.color || '#FF385C',
      icon: g.icon || 'target',
      notes: g.notes || '',
    });
    setModalOpen(true);
  };

  const openDeposit = (g: MoneyGoal) => {
    setDepositTarget(g);
    setDepositAmt('');
    setDepositNote('');
    const src =
      accounts.find((a) => a.isPayoutDefault && (!g.syncWithAccount || a.id !== g.linkedAccountId))?.id ||
      accounts.find((a) => !g.syncWithAccount || a.id !== g.linkedAccountId)?.id ||
      '';
    setDepositFromAcc(src);
  };

  const openWithdraw = (g: MoneyGoal) => {
    setWithdrawTarget(g);
    setWithdrawAmt('');
    setWithdrawNote('');
    const dst =
      accounts.find((a) => a.isPayoutDefault && (!g.syncWithAccount || a.id !== g.linkedAccountId))?.id ||
      accounts.find((a) => !g.syncWithAccount || a.id !== g.linkedAccountId)?.id ||
      '';
    setWithdrawToAcc(dst);
  };

  useImperativeHandle(ref, () => ({
    openCreate: () => openAdd(),
    openDeposit: () => {
      if (enriched.length === 0) {
        openAdd();
        return;
      }
      openDeposit(enriched.find((g) => !g.reached) || enriched[0]);
    },
    openWithdraw: () => {
      const funded = enriched.find((g) => g.savedMad > 0);
      if (funded) openWithdraw(funded);
    },
  }));

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = Number(form.targetAmountMad);
    const current = Number(form.currentAmountMad || 0);
    if (!form.name.trim() || !Number.isFinite(target) || target <= 0) return;
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        targetAmountMad: Math.round(target * 100) / 100,
        currentAmountMad: Number.isFinite(current) && current >= 0 ? Math.round(current * 100) / 100 : 0,
        depositFromAccountId: !editingId && !form.syncWithAccount && current > 0 ? form.depositFromAccountId || undefined : undefined,
        linkedAccountId: form.linkedAccountId || null,
        syncWithAccount: Boolean(form.syncWithAccount && form.linkedAccountId),
        targetDate: form.targetDate || null,
        color: form.color,
        icon: form.icon,
        notes: form.notes.trim(),
      };
      const ok = editingId
        ? await updateMoneyGoal(editingId, payload)
        : await addMoneyGoal(payload);
      if (ok) {
        setModalOpen(false);
        setEditingId(null);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!depositTarget) return;
    const amt = Number(depositAmt);
    if (!Number.isFinite(amt) || amt <= 0) return;
    setDepositing(true);
    try {
      const ok = await contributeMoneyGoal(
        depositTarget.id,
        Math.round(amt * 100) / 100,
        depositFromAcc || undefined,
        depositNote.trim() || undefined
      );
      if (ok) setDepositTarget(null);
    } finally {
      setDepositing(false);
    }
  };

  const handleWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!withdrawTarget) return;
    const amt = Number(withdrawAmt);
    if (!Number.isFinite(amt) || amt <= 0) return;
    setWithdrawing(true);
    try {
      const ok = await withdrawMoneyGoal(
        withdrawTarget.id,
        Math.round(amt * 100) / 100,
        withdrawToAcc || undefined,
        withdrawNote.trim() || undefined
      );
      if (ok) setWithdrawTarget(null);
    } finally {
      setWithdrawing(false);
    }
  };

  const handleDelete = async (g: MoneyGoal & { savedMad: number }) => {
    if (!g.syncWithAccount && g.savedMad > 0 && accounts.length > 0) {
      setDeleteTarget(g);
      setRefundAccId(defaultSourceAcc?.id || accounts[0].id);
      return;
    }
    const ok = await confirm({
      tone: 'danger',
      badge: tx('Suppression', 'Delete', 'حذف'),
      title: tx(`Supprimer le pocket « ${g.name} » ?`, `Delete pocket "${g.name}"?`, `حذف الحصّالة «${g.name}»؟`),
      description: tx(
        'Votre solde bancaire ne sera pas affecté.',
        'Your real bank account balance will not be changed.',
        'لن يتأثر رصيد حسابك البنكي الفعلي.'
      ),
      confirmLabel: tx('Supprimer', 'Delete', 'حذف'),
      cancelLabel: tx('Annuler', 'Cancel', 'إلغاء'),
    });
    if (ok) await deleteMoneyGoal(g.id);
  };

  const handleConfirmDeleteFunded = async () => {
    if (!deleteTarget) return;
    setDeletingModal(true);
    try {
      const ok = await deleteMoneyGoal(deleteTarget.id, refundAccId || undefined);
      if (ok) setDeleteTarget(null);
    } finally {
      setDeletingModal(false);
    }
  };

  const depositEnriched = depositTarget ? enriched.find((x) => x.id === depositTarget.id) : null;
  const withdrawEnriched = withdrawTarget ? enriched.find((x) => x.id === withdrawTarget.id) : null;
  const depositSrcBal = depositFromAcc ? accountBalanceMad.get(depositFromAcc) ?? 0 : null;
  const depositAmtNum = Number(depositAmt) || 0;
  const withdrawAmtNum = Number(withdrawAmt) || 0;
  const withdrawDstBal = withdrawToAcc ? accountBalanceMad.get(withdrawToAcc) ?? 0 : null;
  const historyRows = useMemo(() => {
    if (!historyGoal) return [];
    return transactions
      .filter((t) => isPocketTransactionForGoal(t, historyGoal.id))
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [historyGoal, transactions]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Optional compact banner (shown when embedded inside Mon Argent -> Pockets) */}
      {!hideBanner && (
        <div className="card" style={{ padding: 18 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: ar ? '0' : '0.04em' }}>
                {tx('Total dans vos Pockets', 'Total Saved in Pockets', 'إجمالي المدّخرات في الحصّالات')}
              </div>
              <div className="num" style={{ fontSize: 24, fontWeight: 800, marginTop: 4 }}>
                {fmtMoney(totals.saved)}{' '}
                <span style={{ fontSize: 14, color: 'var(--text-muted)', fontWeight: 600 }}>
                  / {fmtMoney(totals.target)}
                </span>
              </div>
              {avgMonthlySavingsMad > 50 && (
                <div style={{ fontSize: 12, color: '#059669', fontWeight: 600, marginTop: 3 }}>
                  <Sparkles size={12} style={{ verticalAlign: 'middle', marginInlineEnd: 4 }} />
                  {ar ? (
                    <>المعدّل الشهري: <span className="num">+{fmtMoney(avgMonthlySavingsMad)}</span> / شهر</>
                  ) : fr ? (
                    `Rythme moyen : +${fmtMoney(avgMonthlySavingsMad)} / mois`
                  ) : (
                    `Avg pace: +${fmtMoney(avgMonthlySavingsMad)} / mo`
                  )}
                </div>
              )}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span className="mw-goal-pct-badge num">{totals.pct}%</span>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => openAdd()}>
                <Plus size={13} />
                <span>{tx('Nouveau pocket', 'New pocket', 'حصّالة جديدة')}</span>
              </button>
            </div>
          </div>
          {totals.target > 0 && (
            <div className="mw-budget-track" style={{ marginTop: 12, height: 10 }}>
              <span style={{ width: `${totals.pct}%`, background: 'linear-gradient(90deg, #7C3AED, #FF385C)' }} />
            </div>
          )}
        </div>
      )}

      {/* Pockets Grid */}
      {enriched.length === 0 ? (
        <div className="card mw-empty-hero">
          <div className="mw-empty-icon" style={{ background: 'rgba(255,56,92,0.12)', color: '#FF385C' }}>
            <Car size={26} />
          </div>
          <h2>{tx('Créez vos Pockets comme sur Revolut', 'Create Revolut-style Pockets', 'أنشئ حصّالاتك الادّخارية بسهولة')}</h2>
          <p>
            {tx(
              'Mettez de l’argent de côté pour votre voiture, maison, voyage ou impôts en transférant directement depuis vos comptes réels :',
              'Set money aside for your car, home, travel, or taxes directly from your real bank accounts:',
              'ادّخر المال لسيارتك أو منزلك أو سفرك أو ضرائبك بالتحويل المباشر من حساباتك الحقيقية:'
            )}
          </p>
          <div className="mw-empty-presets">
            {POCKET_PRESETS.map((p) => (
              <button key={p.nameFr} type="button" className="btn btn-secondary btn-sm" onClick={() => openAdd(p)}>
                <span className="mw-preset-dot" style={{ background: p.color }} />
                <span>{tx(p.nameFr, p.nameEn, p.nameAr)}</span>
              </button>
            ))}
          </div>
        </div>
      ) : filtered.length === 0 ? (
        <div className="card mw-empty-mini">
          <p>{tx('Aucun pocket dans ce filtre.', 'No pockets match this filter.', 'لا توجد حصّالات مطابقة لهذا الفلتر.')}</p>
        </div>
      ) : (
        <div className="mw-goal-grid">
          {filtered.map((g) => {
            const linked = g.linkedAccountId ? accountById.get(g.linkedAccountId) : undefined;
            const deleting = isBusy(`wallet.goal.delete:${g.id}`);
            return (
              <article
                key={g.id}
                className={`card mw-pocket-card ${deleting ? 'mh-item-deleting' : ''}`}
                style={{ ['--pocket-color' as string]: g.color || '#FF385C' }}
              >
                <div className="mw-pocket-accent" aria-hidden="true" />

                <div className="mw-goal-top">
                  <span className="mw-goal-ico" style={{ background: `${g.color}1c`, color: g.color }}>
                    {renderPocketIcon(g.icon, 20)}
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="mw-goal-title">{g.name}</div>
                    <div className="mw-goal-sub">
                      {g.syncWithAccount && linked
                        ? tx(`Sync · ${linked.name}`, `Synced · ${linked.name}`, `مرتبطة · ${linked.name}`)
                        : tx('Pocket dédié', 'Virtual pocket', 'حصّالة افتراضية')}
                      {g.targetDate ? (
                        <> · <span className="num">{formatDate(g.targetDate, lang)}</span></>
                      ) : ''}
                    </div>
                  </div>
                  <span className="mw-pocket-pct-pill num" style={{ color: g.reached ? '#059669' : g.color, borderColor: g.reached ? 'rgba(16,185,129,0.35)' : `${g.color}40`, background: g.reached ? 'rgba(16,185,129,0.1)' : `${g.color}12` }}>
                    {g.pct}%
                  </span>
                </div>

                <div className="mw-goal-amounts num">
                  <strong>{fmtMoney(g.savedMad)}</strong>
                  <span>/ {fmtMoney(g.targetAmountMad)}</span>
                </div>

                <div className="mw-budget-track" style={{ height: 9 }}>
                  <span style={{ width: `${g.pct}%`, background: g.reached ? '#059669' : g.color }} />
                </div>

                <div className="mw-goal-meta">
                  {g.reached ? (
                    <span style={{ color: '#059669', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <CheckCircle2 size={13} />
                      {tx('Objectif atteint !', 'Goal reached!', 'تم تحقيق الهدف!')}
                    </span>
                  ) : (
                    <span>
                      {tx('Reste', 'Left', 'المتبقي')}: <strong className="num">{fmtMoney(g.remainingMad)}</strong>
                    </span>
                  )}
                  {!g.reached && g.etaMonths !== null && (
                    <span className="mw-eta-pill">
                      {ar ? (
                        <>الوقت المتوقّع ~<span className="num">{g.etaMonths}</span> شهر</>
                      ) : fr ? (
                        `ETA ~${g.etaMonths} mois`
                      ) : (
                        `ETA ~${g.etaMonths} mo`
                      )}
                    </span>
                  )}
                </div>

                {g.notes && <div className="mh-fin-mcard-note">{g.notes}</div>}

                {/* Primary Revolut actions: Add Money & Withdraw + Compact Utility Icons */}
                <div className="mw-pocket-actions">
                  <div className="mw-pocket-primary-btns">
                    <button
                      type="button"
                      className="btn btn-primary btn-sm mw-pocket-deposit-btn"
                      style={{ background: g.color, borderColor: g.color }}
                      onClick={() => openDeposit(g)}
                    >
                      <ArrowDownLeft size={13} />
                      <span>{tx('Déposer', 'Add money', 'إيداع')}</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={g.savedMad <= 0}
                      onClick={() => openWithdraw(g)}
                    >
                      <ArrowUpRight size={13} />
                      <span>{tx('Retirer', 'Withdraw', 'سحب')}</span>
                    </button>
                  </div>

                  <div className="mw-pocket-util-btns">
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => setHistoryGoal(g)}
                      title={tx(`Historique (${g.txCount})`, `History (${g.txCount})`, `السجل (${g.txCount})`)}
                      aria-label={tx(`Historique (${g.txCount})`, `History (${g.txCount})`, `السجل (${g.txCount})`)}
                    >
                      <History size={13} />
                    </button>
                    <button type="button" className="icon-btn" onClick={() => openEdit(g)} title={tx('Modifier', 'Edit', 'تعديل')} aria-label={tx('Modifier', 'Edit', 'تعديل')}>
                      <Pencil size={13} />
                    </button>
                    <button type="button" className="icon-btn" onClick={() => void handleDelete(g)} title={tx('Supprimer', 'Delete', 'حذف')} aria-label={tx('Supprimer', 'Delete', 'حذف')}>
                      {deleting ? <Loader2 size={13} className="spin" /> : <Trash2 size={13} />}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* CREATE / EDIT POCKET MODAL */}
      {modalOpen && (
        <div className="modal-backdrop" onClick={() => setModalOpen(false)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>{editingId ? tx('Modifier le pocket', 'Edit Pocket', 'تعديل الحصّالة') : tx('Nouveau pocket', 'New Pocket', 'حصّالة جديدة')}</h2>
              <button type="button" className="icon-btn" onClick={() => setModalOpen(false)} aria-label={tx('Fermer', 'Close', 'إغلاق')}>
                <X size={16} />
              </button>
            </div>
            <form onSubmit={(e) => void handleSave(e)}>
              <div className="modal-body">
                {!editingId && (
                  <div className="mw-preset-chips">
                    {POCKET_PRESETS.slice(0, 4).map((p) => (
                      <button
                        key={p.nameFr}
                        type="button"
                        className="mw-quick-chip"
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            name: tx(p.nameFr, p.nameEn, p.nameAr),
                            targetAmountMad: String(p.target),
                            icon: p.icon,
                            color: p.color,
                          }))
                        }
                      >
                        <span className="mw-preset-dot" style={{ background: p.color }} />
                        <span>{tx(p.nameFr, p.nameEn, p.nameAr)}</span>
                      </button>
                    ))}
                  </div>
                )}

                <div className="form-grid" style={{ marginTop: editingId ? 0 : 12 }}>
                  <div className="form-field full">
                    <label>{tx('Nom du pocket *', 'Pocket name *', 'اسم الحصّالة *')}</label>
                    <input
                      className="input"
                      required
                      placeholder={tx('Ex : Voiture, Maison, Voyage...', 'e.g. Car, House, Travel...', 'مثال: سيارة، منزل، سفر...')}
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label>{tx('Objectif (MAD) *', 'Target (MAD) *', 'الهدف (د.م.) *')}</label>
                    <input
                      type="number"
                      step="0.01"
                      min="1"
                      className="input"
                      required
                      value={form.targetAmountMad}
                      onChange={(e) => setForm({ ...form, targetAmountMad: e.target.value })}
                    />
                  </div>
                  {!form.syncWithAccount && (
                    <div className="form-field">
                      <label>{editingId ? tx('Solde actuel (MAD)', 'Current balance (MAD)', 'الرصيد الحالي (د.م.)') : tx('Dépôt initial (MAD)', 'Initial deposit (MAD)', 'الإيداع الأولي (د.م.)')}</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        className="input"
                        value={form.currentAmountMad}
                        onChange={(e) => setForm({ ...form, currentAmountMad: e.target.value })}
                      />
                    </div>
                  )}

                  {/* Fund initial deposit directly from a real account */}
                  {!editingId && !form.syncWithAccount && Number(form.currentAmountMad) > 0 && accounts.length > 0 && (
                    <div className="form-field full">
                      <label>{tx('Prélever ce dépôt initial depuis', 'Fund initial deposit from', 'تمويل الإيداع الأولي من الحساب')}</label>
                      <select
                        className="select"
                        value={form.depositFromAccountId}
                        onChange={(e) => setForm({ ...form, depositFromAccountId: e.target.value })}
                      >
                        <option value="">{tx('— Ajout manuel (sans débiter un compte) —', '— Manual entry (no account debit) —', '— إضافة يدوية (دون خصم من حساب) —')}</option>
                        {accounts.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name} · {'\u2066'}{fmtMoney(accountBalanceMad.get(a.id) ?? 0)}{'\u2069'}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="form-field">
                    <label>{tx('Date cible (opt.)', 'Target date (opt.)', 'التاريخ المستهدف (اختياري)')}</label>
                    <input type="date" className="input" value={form.targetDate} onChange={(e) => setForm({ ...form, targetDate: e.target.value })} />
                  </div>
                  <div className="form-field">
                    <label>{tx('Note (opt.)', 'Note (opt.)', 'ملاحظة (اختياري)')}</label>
                    <input
                      className="input"
                      placeholder={tx('Ex : Apport villa', 'e.g. Villa down payment', 'مثال: دفعة أولى لشقة')}
                      value={form.notes}
                      onChange={(e) => setForm({ ...form, notes: e.target.value })}
                    />
                  </div>

                  {/* Advanced optional live bank account sync */}
                  {accounts.length > 0 && (
                    <div className="form-field full">
                      <label className={`mw-checkbox-card ${form.syncWithAccount ? 'checked' : ''}`}>
                        <input
                          type="checkbox"
                          checked={form.syncWithAccount}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              syncWithAccount: e.target.checked,
                              linkedAccountId: e.target.checked
                                ? form.linkedAccountId || accounts.find((a) => a.type === 'savings')?.id || accounts[0].id
                                : '',
                            })
                          }
                        />
                        <div>
                          <strong>{tx('Lier au solde entier d’un compte bancaire', 'Mirror a full bank account balance', 'ربط بكامل رصيد حساب بنكي')}</strong>
                          <span>
                            {tx(
                              'Optionnel : laissez décoché pour un pocket virtuel où vous déposez depuis n’importe quel compte.',
                              'Optional: keep unchecked for a virtual pocket funded from any account.',
                              'اختياري: اتركه غير محدد لإنشاء حصّالة افتراضية تُموَّل من أي حساب.'
                            )}
                          </span>
                        </div>
                      </label>
                    </div>
                  )}

                  {form.syncWithAccount && (
                    <div className="form-field full">
                      <label>{tx('Compte miroir', 'Mirror account', 'الحساب المرتبط')}</label>
                      <select
                        className="select"
                        value={form.linkedAccountId}
                        onChange={(e) => setForm({ ...form, linkedAccountId: e.target.value })}
                      >
                        {accounts.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name} ({'\u2066'}{a.currency}{'\u2069'}) · {'\u2066'}{fmtMoney(accountBalanceMad.get(a.id) ?? 0)}{'\u2069'}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="form-field full">
                    <label>{tx('Icône', 'Icon', 'الأيقونة')}</label>
                    <div className="mw-color-row">
                      {POCKET_ICONS.map((ic) => (
                        <button
                          key={ic.id}
                          type="button"
                          className={`mw-icon-pick ${form.icon === ic.id ? 'active' : ''}`}
                          onClick={() => setForm({ ...form, icon: ic.id })}
                          title={tx(ic.labelFr, ic.label, ic.labelAr)}
                          aria-label={tx(ic.labelFr, ic.label, ic.labelAr)}
                        >
                          {renderPocketIcon(ic.id, 16)}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="form-field full">
                    <label>{tx('Couleur', 'Color', 'اللون')}</label>
                    <div className="mw-color-row">
                      {POCKET_COLORS.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          className={`mw-color-dot ${form.color === hex ? 'active' : ''}`}
                          style={{ background: hex }}
                          onClick={() => setForm({ ...form, color: hex })}
                          aria-label={hex}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>
                  {tx('Annuler', 'Cancel', 'إلغاء')}
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? <Loader2 size={14} className="spin" /> : <CheckCircle2 size={14} />}
                  <span>{tx('Enregistrer', 'Save', 'حفظ')}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DEPOSIT FROM ACCOUNT MODAL */}
      {depositTarget && depositEnriched && (
        <div className="modal-backdrop" onClick={() => setDepositTarget(null)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 460 }}>
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="mw-goal-ico" style={{ width: 34, height: 34, background: `${depositTarget.color}1c`, color: depositTarget.color }}>
                  {renderPocketIcon(depositTarget.icon, 17)}
                </span>
                <div>
                  <h2 style={{ margin: 0, fontSize: 17 }}>{tx(`Déposer · ${depositTarget.name}`, `Add money · ${depositTarget.name}`, `إيداع · ${depositTarget.name}`)}</h2>
                  <div className="num" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    {fmtMoney(depositEnriched.savedMad)} / {fmtMoney(depositEnriched.targetAmountMad)} ({depositEnriched.pct}%)
                  </div>
                </div>
              </div>
              <button type="button" className="icon-btn" onClick={() => setDepositTarget(null)} aria-label={tx('Fermer', 'Close', 'إغلاق')}>
                <X size={16} />
              </button>
            </div>
            <form onSubmit={(e) => void handleDeposit(e)}>
              <div className="modal-body">
                <div className="form-grid">
                  {goals.length > 1 && (
                    <div className="form-field full">
                      <label>{tx('Pocket destination', 'Destination pocket', 'الحصّالة المستهدفة')}</label>
                      <select
                        className="select"
                        value={depositTarget.id}
                        onChange={(e) => {
                          const next = goals.find((g) => g.id === e.target.value);
                          if (next) setDepositTarget(next);
                        }}
                      >
                        {goals.map((g) => (
                          <option key={g.id} value={g.id}>{g.name}</option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="form-field full">
                    <label>{tx('Depuis quel compte ?', 'From which account?', 'من أي حساب؟')}</label>
                    <select className="select" value={depositFromAcc} onChange={(e) => setDepositFromAcc(e.target.value)}>
                      {accounts
                        .filter((a) => !depositTarget.syncWithAccount || a.id !== depositTarget.linkedAccountId)
                        .map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name} · {'\u2066'}{fmtMoney(accountBalanceMad.get(a.id) ?? 0)}{'\u2069'}
                          </option>
                        ))}
                      {!depositTarget.syncWithAccount && (
                        <option value="">{tx('— Ajout manuel (sans débiter de compte) —', '— Manual entry (no debit) —', '— إضافة يدوية (دون خصم) —')}</option>
                      )}
                    </select>
                  </div>

                  <div className="form-field full">
                    <label>{tx('Montant à mettre de côté (MAD) *', 'Amount to move (MAD) *', 'المبلغ المراد تحويله (د.م.) *')}</label>
                    <input
                      type="number"
                      step="0.01"
                      min="1"
                      className="input"
                      required
                      autoFocus
                      placeholder="1000"
                      value={depositAmt}
                      onChange={(e) => setDepositAmt(e.target.value)}
                    />
                    <div className="mw-preset-chips" style={{ marginTop: 8 }}>
                      {[500, 1000, 2500, 5000].map((v) => (
                        <button key={v} type="button" className="mw-quick-chip num" onClick={() => setDepositAmt(String(v))}>
                          +{v}
                        </button>
                      ))}
                      {depositEnriched.remainingMad > 0 && (
                        <button
                          type="button"
                          className="mw-quick-chip"
                          onClick={() => setDepositAmt(String(Math.round(depositEnriched.remainingMad * 100) / 100))}
                        >
                          {tx('Tout le reste', 'Remaining', 'كامل المتبقي')}
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="form-field full">
                    <label>{tx('Note (opt.)', 'Note (opt.)', 'ملاحظة (اختياري)')}</label>
                    <input
                      className="input"
                      placeholder={tx('Ex : Épargne décembre', 'e.g. December savings', 'مثال: ادّخار ديسمبر')}
                      value={depositNote}
                      onChange={(e) => setDepositNote(e.target.value)}
                    />
                  </div>
                </div>

                {/* Live Before → After Transfer Preview */}
                {depositAmtNum > 0 && (
                  <div className="mw-pocket-preview">
                    {depositFromAcc && depositSrcBal !== null && (
                      <div className="mw-pocket-preview-row">
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                          <Wallet size={12} />
                          {accountById.get(depositFromAcc)?.name}
                        </span>
                        <strong className="num" style={{ color: depositSrcBal - depositAmtNum < 0 ? '#dc2626' : 'var(--text-primary)' }}>
                          {fmtMoney(depositSrcBal)} → {fmtMoney(Math.round((depositSrcBal - depositAmtNum) * 100) / 100)}
                        </strong>
                      </div>
                    )}
                    <div className="mw-pocket-preview-row">
                      <span>{depositTarget.name}</span>
                      <strong className="num" style={{ color: '#059669' }}>
                        {fmtMoney(depositEnriched.savedMad)} → {fmtMoney(Math.round((depositEnriched.savedMad + depositAmtNum) * 100) / 100)}
                      </strong>
                    </div>
                    {depositFromAcc && depositSrcBal !== null && depositAmtNum > depositSrcBal && (
                      <div className="mw-pocket-warn">
                        <AlertTriangle size={13} />
                        <span>
                          {tx(
                            'Ce montant dépasse le solde disponible de ce compte.',
                            'This amount exceeds the available balance of this account.',
                            'يتجاوز هذا المبلغ الرصيد المتاح في هذا الحساب.'
                          )}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setDepositTarget(null)}>
                  {tx('Annuler', 'Cancel', 'إلغاء')}
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  style={{ background: depositTarget.color, borderColor: depositTarget.color }}
                  disabled={depositing}
                >
                  {depositing ? <Loader2 size={14} className="spin" /> : <ArrowDownLeft size={14} />}
                  <span>{tx('Déposer', 'Add money', 'إيداع')}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* WITHDRAW TO ACCOUNT MODAL */}
      {withdrawTarget && withdrawEnriched && (
        <div className="modal-backdrop" onClick={() => setWithdrawTarget(null)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 460 }}>
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="mw-goal-ico" style={{ width: 34, height: 34, background: `${withdrawTarget.color}1c`, color: withdrawTarget.color }}>
                  {renderPocketIcon(withdrawTarget.icon, 17)}
                </span>
                <div>
                  <h2 style={{ margin: 0, fontSize: 17 }}>{tx(`Retirer · ${withdrawTarget.name}`, `Withdraw · ${withdrawTarget.name}`, `سحب · ${withdrawTarget.name}`)}</h2>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    {tx('Disponible', 'Available', 'المتاح')}: <strong className="num">{fmtMoney(withdrawEnriched.savedMad)}</strong>
                  </div>
                </div>
              </div>
              <button type="button" className="icon-btn" onClick={() => setWithdrawTarget(null)} aria-label={tx('Fermer', 'Close', 'إغلاق')}>
                <X size={16} />
              </button>
            </div>
            <form onSubmit={(e) => void handleWithdraw(e)}>
              <div className="modal-body">
                <div className="form-grid">
                  {goals.length > 1 && (
                    <div className="form-field full">
                      <label>{tx('Depuis quel pocket ?', 'From which pocket?', 'من أي حصّالة؟')}</label>
                      <select
                        className="select"
                        value={withdrawTarget.id}
                        onChange={(e) => {
                          const next = goals.find((g) => g.id === e.target.value);
                          if (next) setWithdrawTarget(next);
                        }}
                      >
                        {goals.map((g) => (
                          <option key={g.id} value={g.id}>{g.name}</option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="form-field full">
                    <label>{tx('Vers quel compte ?', 'Return to account', 'إرجاع إلى الحساب')}</label>
                    <select className="select" value={withdrawToAcc} onChange={(e) => setWithdrawToAcc(e.target.value)}>
                      {accounts
                        .filter((a) => !withdrawTarget.syncWithAccount || a.id !== withdrawTarget.linkedAccountId)
                        .map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name} · {'\u2066'}{fmtMoney(accountBalanceMad.get(a.id) ?? 0)}{'\u2069'}
                          </option>
                        ))}
                      {!withdrawTarget.syncWithAccount && (
                        <option value="">{tx('— Retrait manuel (sans créditer un compte) —', '— Manual adjustment —', '— سحب يدوي (دون إضافة لحساب) —')}</option>
                      )}
                    </select>
                  </div>

                  <div className="form-field full">
                    <label>{tx('Montant à retirer (MAD) *', 'Amount to withdraw (MAD) *', 'المبلغ المراد سحبه (د.م.) *')}</label>
                    <input
                      type="number"
                      step="0.01"
                      min="1"
                      max={!withdrawTarget.syncWithAccount ? withdrawEnriched.savedMad : undefined}
                      className="input"
                      required
                      autoFocus
                      placeholder="500"
                      value={withdrawAmt}
                      onChange={(e) => setWithdrawAmt(e.target.value)}
                    />
                    {withdrawEnriched.savedMad > 0 && (
                      <div className="mw-preset-chips" style={{ marginTop: 8 }}>
                        {[0.25, 0.5, 1].map((frac) => (
                          <button
                            key={frac}
                            type="button"
                            className="mw-quick-chip"
                            onClick={() => setWithdrawAmt(String(Math.round(withdrawEnriched.savedMad * frac * 100) / 100))}
                          >
                            {frac === 1 ? tx('Tout', 'All', 'الكل') : <span className="num">{Math.round(frac * 100)}%</span>}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="form-field full">
                    <label>{tx('Note (opt.)', 'Note (opt.)', 'ملاحظة (اختياري)')}</label>
                    <input
                      className="input"
                      placeholder={tx('Ex : Achat véhicule', 'e.g. Car purchase', 'مثال: شراء سيارة')}
                      value={withdrawNote}
                      onChange={(e) => setWithdrawNote(e.target.value)}
                    />
                  </div>
                </div>

                {withdrawAmtNum > 0 && (
                  <div className="mw-pocket-preview">
                    <div className="mw-pocket-preview-row">
                      <span>{withdrawTarget.name}</span>
                      <strong className="num" style={{ color: '#e00b41' }}>
                        {fmtMoney(withdrawEnriched.savedMad)} → {fmtMoney(Math.max(0, Math.round((withdrawEnriched.savedMad - withdrawAmtNum) * 100) / 100))}
                      </strong>
                    </div>
                    {withdrawToAcc && withdrawDstBal !== null && (
                      <div className="mw-pocket-preview-row">
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                          <Wallet size={12} />
                          {accountById.get(withdrawToAcc)?.name}
                        </span>
                        <strong className="num" style={{ color: '#059669' }}>
                          {fmtMoney(withdrawDstBal)} → {fmtMoney(Math.round((withdrawDstBal + withdrawAmtNum) * 100) / 100)}
                        </strong>
                      </div>
                    )}
                  </div>
                )}
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setWithdrawTarget(null)}>
                  {tx('Annuler', 'Cancel', 'إلغاء')}
                </button>
                <button type="submit" className="btn btn-primary" disabled={withdrawing || withdrawEnriched.savedMad <= 0}>
                  {withdrawing ? <Loader2 size={14} className="spin" /> : <ArrowUpRight size={14} />}
                  <span>{tx('Retirer', 'Withdraw', 'سحب')}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* POCKET HISTORY MODAL */}
      {historyGoal && (
        <div className="modal-backdrop" onClick={() => setHistoryGoal(null)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 480 }}>
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="mw-goal-ico" style={{ width: 34, height: 34, background: `${historyGoal.color}1c`, color: historyGoal.color }}>
                  {renderPocketIcon(historyGoal.icon, 17)}
                </span>
                <div>
                  <h2 style={{ margin: 0, fontSize: 17 }}>{historyGoal.name}</h2>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    {tx('Historique des mouvements', 'Pocket activity', 'سجل حركات الحصّالة')} ({historyRows.length})
                  </div>
                </div>
              </div>
              <button type="button" className="icon-btn" onClick={() => setHistoryGoal(null)} aria-label={tx('Fermer', 'Close', 'إغلاق')}>
                <X size={16} />
              </button>
            </div>
            <div className="modal-body">
              {historyRows.length === 0 ? (
                <div className="mw-empty-mini">
                  <p>
                    {tx(
                      'Aucun mouvement enregistré depuis un compte pour ce pocket.',
                      'No account transfers recorded for this pocket yet.',
                      'لا توجد تحويلات مسجّلة من حساباتك لهذه الحصّالة بعد.'
                    )}
                  </p>
                </div>
              ) : (
                <div className="mw-pocket-hist-list">
                  {historyRows.map((txItem) => {
                    const isDeposit = txItem.sourceType === 'pocket_deposit';
                    const accName = accountById.get(isDeposit ? txItem.accountId : txItem.toAccountId || txItem.accountId)?.name || '—';
                    return (
                      <div key={txItem.id} className="mw-pocket-hist-row">
                        <span className={`mw-pocket-hist-ico ${isDeposit ? 'in' : 'out'}`}>
                          {isDeposit ? <ArrowDownLeft size={14} /> : <ArrowUpRight size={14} />}
                        </span>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>
                            {isDeposit
                              ? tx(`Depuis ${accName}`, `From ${accName}`, `من ${accName}`)
                              : tx(`Vers ${accName}`, `To ${accName}`, `إلى ${accName}`)}
                          </div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                            <span className="num">{formatDate(txItem.date, lang)}</span>
                            {txItem.notes ? ` · ${txItem.notes}` : ''}
                          </div>
                        </div>
                        <strong className="num" style={{ fontSize: 13.5, color: isDeposit ? '#059669' : '#e00b41' }}>
                          {isDeposit ? '+' : '-'}
                          {fmtMoney(txItem.amountMad)}
                        </strong>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* DELETE FUNDED POCKET MODAL (offers returning funds cleanly to an account!) */}
      {deleteTarget && (
        <div className="modal-backdrop" onClick={() => setDeleteTarget(null)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 440 }}>
            <div className="modal-header">
              <h2>{tx(`Supprimer « ${deleteTarget.name} » ?`, `Delete "${deleteTarget.name}"?`, `حذف «${deleteTarget.name}»؟`)}</h2>
              <button type="button" className="icon-btn" onClick={() => setDeleteTarget(null)} aria-label={tx('Fermer', 'Close', 'إغلاق')}>
                <X size={16} />
              </button>
            </div>
            <div className="modal-body">
              <p style={{ margin: '0 0 12px', fontSize: 13.5, color: 'var(--text-secondary)' }}>
                {ar ? (
                  <>لا تزال هذه الحصّالة تحتوي على <span className="num">{fmtMoney(deleteTarget.currentAmountMad)}</span>. اختر الحساب الذي ترغب في إرجاع المبلغ إليه:</>
                ) : fr ? (
                  `Ce pocket contient encore ${fmtMoney(deleteTarget.currentAmountMad)}. Choisissez le compte où restituer cet argent :`
                ) : (
                  `This pocket still holds ${fmtMoney(deleteTarget.currentAmountMad)}. Choose which account to return it to:`
                )}
              </p>
              <div className="form-field">
                <label>{tx('Restituer le solde vers', 'Return balance to', 'إرجاع الرصيد إلى الحساب')}</label>
                <select className="select" value={refundAccId} onChange={(e) => setRefundAccId(e.target.value)}>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} · {'\u2066'}{fmtMoney(accountBalanceMad.get(a.id) ?? 0)}{'\u2069'}
                    </option>
                  ))}
                  <option value="">{tx('— Supprimer sans restituer —', '— Delete without returning —', '— حذف دون إرجاع المبلغ —')}</option>
                </select>
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setDeleteTarget(null)}>
                {tx('Annuler', 'Cancel', 'إلغاء')}
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={deletingModal}
                onClick={() => void handleConfirmDeleteFunded()}
              >
                {deletingModal ? <Loader2 size={14} className="spin" /> : <Trash2 size={14} />}
                <span>{tx('Supprimer', 'Delete', 'حذف')}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
});

WalletGoalsSection.displayName = 'WalletGoalsSection';
