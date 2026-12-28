import React, { useMemo, useState } from 'react';
import {
  Car,
  CheckCircle2,
  Gem,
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
  X,
} from 'lucide-react';
import type { Currency, MoneyAccount, MoneyGoal, MoneyGoalIcon } from '../types';
import { useApp } from '../context/AppContext';
import { useConfirm } from '../context/confirmContext';
import { formatDate, formatMoney } from '../utils/currency';

interface WalletGoalsSectionProps {
  goals: MoneyGoal[];
  accounts: MoneyAccount[];
  accountBalanceMad: Map<string, number>;
  avgMonthlySavingsMad: number;
  cur: Currency;
  lang: 'fr' | 'en';
  hideBalances: boolean;
}

const GOAL_COLORS = ['#7C3AED', '#059669', '#FF385C', '#2563EB', '#D97706', '#0891B2', '#DB2777', '#0F172A'];

const GOAL_ICONS: Array<{ id: MoneyGoalIcon; label: string }> = [
  { id: 'target', label: 'Target' },
  { id: 'home', label: 'Home' },
  { id: 'shield', label: 'Shield' },
  { id: 'car', label: 'Car' },
  { id: 'plane', label: 'Travel' },
  { id: 'laptop', label: 'Tech' },
  { id: 'gem', label: 'Luxury' },
  { id: 'rocket', label: 'Growth' },
];

const GOAL_PRESETS: Array<{
  name: string;
  target: number;
  icon: MoneyGoalIcon;
  color: string;
}> = [
  { name: '3ème Appartement (Apport)', target: 150000, icon: 'home', color: '#FF385C' },
  { name: 'Fonds d’urgence (6 mois)', target: 50000, icon: 'shield', color: '#059669' },
  { name: 'Réserve Impôts / AE', target: 20000, icon: 'gem', color: '#2563EB' },
  { name: 'Voyage / Voiture', target: 80000, icon: 'car', color: '#7C3AED' },
];

function renderGoalIcon(icon: MoneyGoalIcon, size = 18) {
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

export const WalletGoalsSection: React.FC<WalletGoalsSectionProps> = ({
  goals,
  accounts,
  accountBalanceMad,
  avgMonthlySavingsMad,
  cur,
  lang,
  hideBalances,
}) => {
  const { addMoneyGoal, updateMoneyGoal, contributeMoneyGoal, deleteMoneyGoal, isBusy } = useApp();
  const confirm = useConfirm();
  const fr = lang === 'fr';
  const mask = (s: string) => (hideBalances ? '••••••' : s);
  const fmtMoney = (mad: number) => mask(formatMoney(mad, cur, lang));

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: '',
    targetAmountMad: '',
    currentAmountMad: '0',
    linkedAccountId: '',
    syncWithAccount: false,
    targetDate: '',
    color: '#7C3AED',
    icon: 'target' as MoneyGoalIcon,
    notes: '',
  });

  const [contribTarget, setContribTarget] = useState<MoneyGoal | null>(null);
  const [contribAmt, setContribAmt] = useState('');
  const [contribFromAcc, setContribFromAcc] = useState('');
  const [contributing, setContributing] = useState(false);

  const accountById = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const savingsAcc = useMemo(
    () => accounts.find((a) => a.type === 'savings') || accounts.find((a) => a.name.toLowerCase().includes('epargne')),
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
      return { ...g, savedMad, remainingMad, pct, etaMonths, reached: savedMad >= targetMad || g.isCompleted };
    });
  }, [goals, accountBalanceMad, avgMonthlySavingsMad]);

  const totals = useMemo(() => {
    const saved = enriched.reduce((s, g) => s + g.savedMad, 0);
    const target = enriched.reduce((s, g) => s + g.targetAmountMad, 0);
    return {
      saved: Math.round(saved * 100) / 100,
      target: Math.round(target * 100) / 100,
      pct: target > 0 ? Math.min(100, Math.round((saved / target) * 100)) : 0,
    };
  }, [enriched]);

  const openAdd = (preset?: (typeof GOAL_PRESETS)[number]) => {
    setEditingId(null);
    setForm({
      name: preset?.name || '',
      targetAmountMad: preset ? String(preset.target) : '',
      currentAmountMad: '0',
      linkedAccountId: savingsAcc?.id || '',
      syncWithAccount: Boolean(savingsAcc && preset?.icon === 'shield'),
      targetDate: '',
      color: preset?.color || GOAL_COLORS[goals.length % GOAL_COLORS.length],
      icon: preset?.icon || 'target',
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
      linkedAccountId: g.linkedAccountId || '',
      syncWithAccount: Boolean(g.syncWithAccount),
      targetDate: g.targetDate || '',
      color: g.color || '#7C3AED',
      icon: g.icon || 'target',
      notes: g.notes || '',
    });
    setModalOpen(true);
  };

  const openContrib = (g: MoneyGoal) => {
    setContribTarget(g);
    setContribAmt('');
    const defaultSrc =
      accounts.find((a) => a.isPayoutDefault && a.id !== g.linkedAccountId)?.id ||
      accounts.find((a) => a.id !== g.linkedAccountId)?.id ||
      '';
    setContribFromAcc(g.linkedAccountId ? defaultSrc : '');
  };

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

  const handleContrib = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contribTarget) return;
    const amt = Number(contribAmt);
    if (!Number.isFinite(amt) || amt <= 0) return;
    setContributing(true);
    try {
      const ok = await contributeMoneyGoal(
        contribTarget.id,
        Math.round(amt * 100) / 100,
        contribFromAcc || undefined
      );
      if (ok) setContribTarget(null);
    } finally {
      setContributing(false);
    }
  };

  const handleDelete = async (g: MoneyGoal) => {
    const ok = await confirm({
      tone: 'danger',
      badge: fr ? 'Suppression' : 'Delete',
      title: fr ? `Supprimer l’objectif « ${g.name} » ?` : `Delete goal "${g.name}"?`,
      description: fr
        ? 'Votre solde bancaire ne sera pas affecté.'
        : 'Your real bank account balance will not be changed.',
      confirmLabel: fr ? 'Supprimer' : 'Delete',
      cancelLabel: fr ? 'Annuler' : 'Cancel',
    });
    if (ok) await deleteMoneyGoal(g.id);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Overall Goals Banner */}
      <div className="card" style={{ padding: 18 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              {fr ? 'Progression globale des objectifs' : 'Overall Goals Progress'}
            </div>
            <div className="num" style={{ fontSize: 24, fontWeight: 800, marginTop: 4 }}>
              {fmtMoney(totals.saved)}{' '}
              <span style={{ fontSize: 14, color: 'var(--text-muted)', fontWeight: 600 }}>
                / {fmtMoney(totals.target)}
              </span>
            </div>
            {avgMonthlySavingsMad > 50 && (
              <div style={{ fontSize: 12, color: '#059669', fontWeight: 600, marginTop: 3 }}>
                <Sparkles size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                {fr
                  ? `Rythme moyen (3 derniers mois) : +${fmtMoney(avgMonthlySavingsMad)} / mois`
                  : `Avg pace (last 3 months): +${fmtMoney(avgMonthlySavingsMad)} / mo`}
              </div>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="mw-goal-pct-badge">{totals.pct}%</span>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => openAdd()}>
              <Plus size={13} />
              <span>{fr ? 'Nouvel objectif' : 'New goal'}</span>
            </button>
          </div>
        </div>
        {totals.target > 0 && (
          <div className="mw-budget-track" style={{ marginTop: 12, height: 10 }}>
            <span style={{ width: `${totals.pct}%`, background: 'linear-gradient(90deg, #7C3AED, #FF385C)' }} />
          </div>
        )}
      </div>

      {/* Goal Cards Grid */}
      {enriched.length === 0 ? (
        <div className="card mw-empty-hero">
          <div className="mw-empty-icon" style={{ background: 'rgba(124,58,237,0.12)', color: '#7C3AED' }}>
            <Target size={26} />
          </div>
          <h2>{fr ? 'Visualisez vos prochains grands projets' : 'Turn savings into visible milestones'}</h2>
          <p>
            {fr
              ? 'Liez un objectif à CIH BANK EPARGNE ou gérez des enveloppes virtuelles avec calcul automatique de la date atteinte :'
              : 'Link directly to your savings account or track virtual jars with live ETA calculations:'}
          </p>
          <div className="mw-empty-presets">
            {GOAL_PRESETS.map((p) => (
              <button key={p.name} type="button" className="btn btn-secondary btn-sm" onClick={() => openAdd(p)}>
                <span className="mw-preset-dot" style={{ background: p.color }} />
                <span>{p.name}</span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="mw-goal-grid">
          {enriched.map((g) => {
            const linked = g.linkedAccountId ? accountById.get(g.linkedAccountId) : undefined;
            const deleting = isBusy(`wallet.goal.delete:${g.id}`);
            return (
              <div
                key={g.id}
                className={`card mw-goal-card ${deleting ? 'mh-item-deleting' : ''}`}
                style={{ ['--goal-color' as string]: g.color || '#7C3AED' }}
              >
                <div className="mw-goal-top">
                  <span className="mw-goal-ico" style={{ background: `${g.color}1c`, color: g.color }}>
                    {renderGoalIcon(g.icon, 20)}
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="mw-goal-title">{g.name}</div>
                    <div className="mw-goal-sub">
                      {linked
                        ? g.syncWithAccount
                          ? fr
                            ? `Sync auto · ${linked.name}`
                            : `Live sync · ${linked.name}`
                          : linked.name
                        : fr
                          ? 'Enveloppe manuelle'
                          : 'Manual jar'}
                      {g.targetDate ? ` · ${formatDate(g.targetDate, lang)}` : ''}
                    </div>
                  </div>
                  <span className="mw-goal-pct num" style={{ color: g.reached ? '#059669' : g.color }}>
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
                      {fr ? 'Objectif atteint !' : 'Goal reached!'}
                    </span>
                  ) : (
                    <span>
                      {fr ? 'Reste' : 'Left'}: <strong className="num">{fmtMoney(g.remainingMad)}</strong>
                    </span>
                  )}
                  {!g.reached && g.etaMonths !== null && (
                    <span className="mw-eta-pill">
                      {fr ? `ETA ~${g.etaMonths} mois` : `ETA ~${g.etaMonths} mo`}
                    </span>
                  )}
                </div>

                {g.notes && <div className="mh-fin-mcard-note">{g.notes}</div>}

                <div className="mw-acc-big-foot">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    style={{ background: g.color, borderColor: g.color }}
                    onClick={() => openContrib(g)}
                  >
                    <Plus size={12} />
                    <span>{fr ? 'Contribuer' : 'Add money'}</span>
                  </button>
                  <div style={{ display: 'inline-flex', gap: 6 }}>
                    <button type="button" className="icon-btn" onClick={() => openEdit(g)} title={fr ? 'Modifier' : 'Edit'}>
                      <Pencil size={13} />
                    </button>
                    <button type="button" className="icon-btn" onClick={() => void handleDelete(g)} title={fr ? 'Supprimer' : 'Delete'}>
                      {deleting ? <Loader2 size={13} className="spin" /> : <Trash2 size={13} />}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Goal Modal */}
      {modalOpen && (
        <div className="modal-backdrop" onClick={() => setModalOpen(false)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>{editingId ? (fr ? 'Modifier l’objectif' : 'Edit Goal') : fr ? 'Nouvel objectif d’épargne' : 'New Savings Goal'}</h2>
              <button type="button" className="icon-btn" onClick={() => setModalOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <form onSubmit={(e) => void handleSave(e)}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="form-field full">
                    <label>{fr ? 'Nom de l’objectif *' : 'Goal name *'}</label>
                    <input
                      className="input"
                      required
                      placeholder={fr ? 'Ex : 3ème appartement, Fonds d’urgence...' : 'e.g. 3rd Apartment, Emergency Fund...'}
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label>{fr ? 'Montant cible (MAD) *' : 'Target amount (MAD) *'}</label>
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
                      <label>{fr ? 'Déjà épargné (MAD)' : 'Already saved (MAD)'}</label>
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
                  <div className="form-field">
                    <label>{fr ? 'Date cible (opt.)' : 'Target date (opt.)'}</label>
                    <input type="date" className="input" value={form.targetDate} onChange={(e) => setForm({ ...form, targetDate: e.target.value })} />
                  </div>
                  <div className="form-field full">
                    <label>{fr ? 'Compte lié (opt.)' : 'Linked account (opt.)'}</label>
                    <select className="select" value={form.linkedAccountId} onChange={(e) => setForm({ ...form, linkedAccountId: e.target.value, syncWithAccount: e.target.value ? form.syncWithAccount : false })}>
                      <option value="">{fr ? '— Aucun (enveloppe manuelle) —' : '— None (manual jar) —'}</option>
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>
                      ))}
                    </select>
                  </div>
                  {form.linkedAccountId && (
                    <div className="form-field full">
                      <label className={`mw-checkbox-card ${form.syncWithAccount ? 'checked' : ''}`}>
                        <input
                          type="checkbox"
                          checked={form.syncWithAccount}
                          onChange={(e) => setForm({ ...form, syncWithAccount: e.target.checked })}
                        />
                        <div>
                          <strong>{fr ? 'Synchroniser avec le solde réel du compte' : 'Sync live with account balance'}</strong>
                          <span>
                            {fr
                              ? 'Parfait pour CIH BANK EPARGNE : le montant épargné suit automatiquement le solde réel.'
                              : 'Ideal for savings accounts: progress automatically reflects the live account balance.'}
                          </span>
                        </div>
                      </label>
                    </div>
                  )}
                  <div className="form-field full">
                    <label>{fr ? 'Icône' : 'Icon'}</label>
                    <div className="mw-color-row">
                      {GOAL_ICONS.map((ic) => (
                        <button
                          key={ic.id}
                          type="button"
                          className={`mw-icon-pick ${form.icon === ic.id ? 'active' : ''}`}
                          onClick={() => setForm({ ...form, icon: ic.id })}
                          title={ic.label}
                        >
                          {renderGoalIcon(ic.id, 16)}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="form-field full">
                    <label>{fr ? 'Couleur' : 'Color'}</label>
                    <div className="mw-color-row">
                      {GOAL_COLORS.map((hex) => (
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
                  {fr ? 'Annuler' : 'Cancel'}
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? <Loader2 size={14} className="spin" /> : <CheckCircle2 size={14} />}
                  <span>{fr ? 'Enregistrer' : 'Save'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Contribute Modal */}
      {contribTarget && (
        <div className="modal-backdrop" onClick={() => setContribTarget(null)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 440 }}>
            <div className="modal-header">
              <h2>{fr ? `Ajouter à « ${contribTarget.name} »` : `Add to "${contribTarget.name}"`}</h2>
              <button type="button" className="icon-btn" onClick={() => setContribTarget(null)}>
                <X size={16} />
              </button>
            </div>
            <form onSubmit={(e) => void handleContrib(e)}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="form-field full">
                    <label>{fr ? 'Montant à ajouter (MAD) *' : 'Amount to add (MAD) *'}</label>
                    <input
                      type="number"
                      step="0.01"
                      min="1"
                      className="input"
                      required
                      autoFocus
                      placeholder="1000"
                      value={contribAmt}
                      onChange={(e) => setContribAmt(e.target.value)}
                    />
                  </div>
                  {contribTarget.linkedAccountId && accounts.length > 1 && (
                    <div className="form-field full">
                      <label>{fr ? 'Virer depuis un compte réel (opt.)' : 'Transfer from real account (opt.)'}</label>
                      <select className="select" value={contribFromAcc} onChange={(e) => setContribFromAcc(e.target.value)}>
                        <option value="">{fr ? '— Mettre à jour l’objectif seulement —' : '— Update goal only —'}</option>
                        {accounts
                          .filter((a) => a.id !== contribTarget.linkedAccountId)
                          .map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.name} → {accountById.get(contribTarget.linkedAccountId!)?.name || ''}
                            </option>
                          ))}
                      </select>
                    </div>
                  )}
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setContribTarget(null)}>
                  {fr ? 'Annuler' : 'Cancel'}
                </button>
                <button type="submit" className="btn btn-primary" disabled={contributing}>
                  {contributing ? <Loader2 size={14} className="spin" /> : <Plus size={14} />}
                  <span>{fr ? 'Ajouter' : 'Contribute'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
