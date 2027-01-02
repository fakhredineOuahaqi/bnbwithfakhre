import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CalendarClock,
  CheckCircle2,
  Clock,
  Loader2,
  Pause,
  Pencil,
  Play,
  Plus,
  Repeat,
  Trash2,
  X,
} from 'lucide-react';
import type {
  Currency,
  Language,
  MoneyAccount,
  MoneyBillFrequency,
  MoneyCategory,
  MoneyRecurringBill,
  Property,
} from '../types';
import { useApp } from '../context/AppContext';
import { useConfirm } from '../context/confirmContext';
import { formatDate, formatMoney } from '../utils/currency';

interface WalletBillsSectionProps {
  bills: MoneyRecurringBill[];
  accounts: MoneyAccount[];
  properties: Property[];
  cur: Currency;
  lang: Language;
  hideBalances: boolean;
  todayIso: string;
  onNotify?: (kind: 'ok' | 'err', text: string) => void;
}

const BILL_PRESETS: Array<{
  name: string;
  nameEn: string;
  nameAr: string;
  category: MoneyCategory;
  amount: number;
  frequency: MoneyBillFrequency;
}> = [
  { name: 'Internet Fibre (IAM / Inwi)', nameEn: 'Fiber Internet (IAM / Inwi)', nameAr: 'إنترنت ألياف بصرية (اتصالات / إنوي)', category: 'bills', amount: 249, frequency: 'monthly' },
  { name: 'RADEEMA (Eau & Électricité)', nameEn: 'RADEEMA (Water & Electricity)', nameAr: 'الماء والكهرباء (RADEEMA)', category: 'bills', amount: 450, frequency: 'monthly' },
  { name: 'Loyer Appartement', nameEn: 'Apartment Rent', nameAr: 'إيجار الشقة', category: 'housing', amount: 4500, frequency: 'monthly' },
  { name: 'Femme de ménage', nameEn: 'Cleaning Service', nameAr: 'عاملة النظافة', category: 'business', amount: 1500, frequency: 'monthly' },
  { name: 'Netflix / Spotify / iCloud', nameEn: 'Netflix / Spotify / iCloud', nameAr: 'Netflix / Spotify / iCloud', category: 'subscriptions', amount: 120, frequency: 'monthly' },
  { name: 'Vercel / Apify / Domaine', nameEn: 'Vercel / Apify / Domain', nameAr: 'Vercel / Apify / اسم النطاق', category: 'subscriptions', amount: 200, frequency: 'monthly' },
];

const BILL_CATEGORIES: Array<{ id: MoneyCategory; fr: string; en: string; ar: string }> = [
  { id: 'bills', fr: 'Factures & Télécom', en: 'Bills & Telecom', ar: 'الفواتير والاتصالات' },
  { id: 'subscriptions', fr: 'Abonnements & SaaS', en: 'Subscriptions & SaaS', ar: 'الاشتراكات والخدمات الرقمية' },
  { id: 'housing', fr: 'Loyer & Logement', en: 'Rent & Housing', ar: 'الإيجار والسكن' },
  { id: 'business', fr: 'Business / Ménage', en: 'Business / Cleaner', ar: 'العمل / التنظيف' },
  { id: 'taxes', fr: 'Impôts & Auto-Entrepreneur', en: 'Taxes & Fees', ar: 'الضرائب والمقاول الذاتي' },
  { id: 'health', fr: 'Santé & Sport', en: 'Health & Gym', ar: 'الصحة والرياضة' },
  { id: 'transport', fr: 'Assurance / Transport', en: 'Insurance / Transport', ar: 'التأمين / النقل' },
  { id: 'other', fr: 'Autre', en: 'Other', ar: 'أخرى' },
];

function diffDaysIso(targetIso: string, todayIso: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(targetIso) || !/^\d{4}-\d{2}-\d{2}$/.test(todayIso)) return 999;
  const a = new Date(`${targetIso}T00:00:00Z`).getTime();
  const b = new Date(`${todayIso}T00:00:00Z`).getTime();
  return Math.round((a - b) / 86_400_000);
}

function monthlyEquivalent(bill: MoneyRecurringBill): number {
  if (bill.frequency === 'weekly') return (bill.amountMad || 0) * (52 / 12);
  if (bill.frequency === 'yearly') return (bill.amountMad || 0) / 12;
  return bill.amountMad || 0;
}

export const WalletBillsSection: React.FC<WalletBillsSectionProps> = ({
  bills,
  accounts,
  properties,
  cur,
  lang,
  hideBalances,
  todayIso,
}) => {
  const { addMoneyBill, updateMoneyBill, payMoneyBill, deleteMoneyBill, isBusy } = useApp();
  const confirm = useConfirm();
  const ar = lang === 'ar';
  const fr = lang === 'fr';
  const tx = (f: string, e: string, a: string) => (ar ? a : fr ? f : e);
  const mask = (s: string) => (hideBalances ? '••••••' : s);
  const fmtMoney = (mad: number) => mask(formatMoney(mad, cur, lang));

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(() => ({
    name: '',
    category: 'bills' as MoneyCategory,
    accountId: accounts[0]?.id || '',
    propertyId: '',
    amount: '',
    frequency: 'monthly' as MoneyBillFrequency,
    nextDueDate: todayIso,
    notes: '',
  }));

  const [payTarget, setPayTarget] = useState<MoneyRecurringBill | null>(null);
  const [paying, setPaying] = useState(false);
  const [payForm, setPayForm] = useState(() => ({
    accountId: accounts[0]?.id || '',
    amount: '',
    paidDate: todayIso,
    logPropertyExpense: true,
  }));

  const accountById = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const propById = useMemo(() => new Map(properties.map((p) => [p.id, p])), [properties]);

  const stats = useMemo(() => {
    const active = bills.filter((b) => b.isActive);
    const monthlyBurn = active.reduce((s, b) => s + monthlyEquivalent(b), 0);
    let dueSoon30 = 0;
    let overdueCount = 0;
    let due7Count = 0;
    for (const b of active) {
      const d = diffDaysIso(b.nextDueDate, todayIso);
      if (d < 0) overdueCount += 1;
      if (d <= 7) due7Count += 1;
      if (d <= 30) dueSoon30 += b.amountMad || 0;
    }
    return {
      activeCount: active.length,
      monthlyBurn: Math.round(monthlyBurn * 100) / 100,
      yearlyBurn: Math.round(monthlyBurn * 12 * 100) / 100,
      dueSoon30: Math.round(dueSoon30 * 100) / 100,
      overdueCount,
      due7Count,
    };
  }, [bills, todayIso]);

  const sortedBills = useMemo(
    () =>
      [...bills].sort((a, b) => {
        if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
        return (a.nextDueDate || '').localeCompare(b.nextDueDate || '');
      }),
    [bills]
  );

  const openAdd = (preset?: (typeof BILL_PRESETS)[number]) => {
    setEditingId(null);
    setForm({
      name: preset ? tx(preset.name, preset.nameEn, preset.nameAr) : '',
      category: preset?.category || 'bills',
      accountId: accounts.find((a) => a.isPayoutDefault)?.id || accounts[0]?.id || '',
      propertyId: '',
      amount: preset ? String(preset.amount) : '',
      frequency: preset?.frequency || 'monthly',
      nextDueDate: todayIso,
      notes: '',
    });
    setModalOpen(true);
  };

  const openEdit = (bill: MoneyRecurringBill) => {
    setEditingId(bill.id);
    setForm({
      name: bill.name,
      category: bill.category,
      accountId: bill.accountId || '',
      propertyId: bill.propertyId || '',
      amount: String(bill.amount),
      frequency: bill.frequency,
      nextDueDate: bill.nextDueDate || todayIso,
      notes: bill.notes || '',
    });
    setModalOpen(true);
  };

  const openPay = (bill: MoneyRecurringBill) => {
    setPayTarget(bill);
    setPayForm({
      accountId: bill.accountId || accounts.find((a) => a.isPayoutDefault)?.id || accounts[0]?.id || '',
      amount: String(bill.amount),
      paidDate: todayIso,
      logPropertyExpense: Boolean(bill.propertyId),
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(form.amount);
    if (!form.name.trim() || !Number.isFinite(amt) || amt <= 0) return;
    setSaving(true);
    try {
      const acc = form.accountId ? accountById.get(form.accountId) : undefined;
      const dueDay = Number(form.nextDueDate.slice(8, 10)) || 1;
      const payload = {
        name: form.name.trim(),
        category: form.category,
        accountId: form.accountId || null,
        propertyId: form.propertyId || null,
        amount: Math.round(amt * 100) / 100,
        currency: (acc?.currency || 'MAD') as Currency,
        frequency: form.frequency,
        dueDay,
        nextDueDate: form.nextDueDate,
        autoRemind: true,
        notes: form.notes.trim(),
      };
      const ok = editingId
        ? await updateMoneyBill(editingId, payload)
        : await addMoneyBill(payload);
      if (ok) {
        setModalOpen(false);
        setEditingId(null);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmPay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    const amt = Number(payForm.amount);
    if (!Number.isFinite(amt) || amt <= 0 || !payForm.accountId) return;
    setPaying(true);
    try {
      const ok = await payMoneyBill(payTarget.id, {
        accountId: payForm.accountId,
        amount: Math.round(amt * 100) / 100,
        paidDate: payForm.paidDate,
        logPropertyExpense: Boolean(payTarget.propertyId && payForm.logPropertyExpense),
      });
      if (ok) setPayTarget(null);
    } finally {
      setPaying(false);
    }
  };

  const handleDelete = async (bill: MoneyRecurringBill) => {
    const ok = await confirm({
      tone: 'danger',
      badge: tx('Suppression', 'Delete', 'حذف'),
      title: tx(`Supprimer « ${bill.name} » ?`, `Delete "${bill.name}"?`, `حذف «${bill.name}»؟`),
      description: tx(
        'Cette facture récurrente ne sera plus suivie (les paiements déjà enregistrés restent dans vos transactions).',
        'This recurring bill will no longer be tracked (past payments remain in your transactions).',
        'لن يتم تتبّع هذه الفاتورة المتكرّرة بعد الآن (تبقى الدفعات المسجّلة سابقًا ضمن معاملاتك).'
      ),
      confirmLabel: tx('Supprimer', 'Delete', 'حذف'),
      cancelLabel: tx('Annuler', 'Cancel', 'إلغاء'),
    });
    if (ok) await deleteMoneyBill(bill.id);
  };

  const freqLabel = (f: MoneyBillFrequency) =>
    f === 'weekly'
      ? tx('/ sem.', '/ wk', '/ أسبوع')
      : f === 'yearly'
        ? tx('/ an', '/ yr', '/ سنة')
        : tx('/ mois', '/ mo', '/ شهر');

  const renderDueBadge = (bill: MoneyRecurringBill) => {
    if (!bill.isActive) {
      return <span className="badge badge-neutral">{tx('En pause', 'Paused', 'متوقّفة')}</span>;
    }
    const d = diffDaysIso(bill.nextDueDate, todayIso);
    if (d < 0) {
      return (
        <span className="mw-due-pill overdue">
          <AlertTriangle size={11} />
          <span>{tx(`En retard de ${Math.abs(d)}j`, `Overdue ${Math.abs(d)}d`, `متأخرة ${Math.abs(d)} ي`)}</span>
        </span>
      );
    }
    if (d === 0) {
      return (
        <span className="mw-due-pill overdue">
          <Clock size={11} />
          <span>{tx('Aujourd’hui', 'Due today', 'تستحق اليوم')}</span>
        </span>
      );
    }
    if (d <= 7) {
      return (
        <span className="mw-due-pill soon">
          <Clock size={11} />
          <span>{tx(`Dans ${d}j`, `In ${d}d`, `خلال ${d} ي`)}</span>
        </span>
      );
    }
    return (
      <span className="mw-due-pill ok">
        <CalendarClock size={11} />
        <span>{tx(`Dans ${d}j`, `In ${d}d`, `بعد ${d} ي`)}</span>
      </span>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Summary KPI Row */}
      <div className="mw-mini-kpis">
        <div className="card mw-mini-kpi">
          <span>{tx('Charge mensuelle estimée', 'Monthly fixed burn', 'التكلفة الشهرية التقديرية')}</span>
          <strong className="num" style={{ color: '#e11d48' }}>
            -{fmtMoney(stats.monthlyBurn)}
          </strong>
          <small>
            <span className="num">{fmtMoney(stats.yearlyBurn)}</span> {tx('/ an', '/ yr', '/ سنة')}
          </small>
        </div>
        <div className="card mw-mini-kpi">
          <span>{tx('À payer sous 30 jours', 'Due in next 30 days', 'المستحق خلال 30 يومًا')}</span>
          <strong className="num" style={{ color: '#b45309' }}>
            {fmtMoney(stats.dueSoon30)}
          </strong>
          <small>
            {stats.activeCount} {tx('facture(s) active(s)', 'active bill(s)', 'فاتورة/فواتير نشطة')}
          </small>
        </div>
        <div className="card mw-mini-kpi">
          <span>{tx('Alertes urgentes (≤ 7j)', 'Urgent alerts (≤ 7d)', 'تنبيهات عاجلة (≤ 7 أيام)')}</span>
          <strong className="num" style={{ color: stats.overdueCount > 0 ? '#dc2626' : '#059669' }}>
            {stats.due7Count}
          </strong>
          <small>
            {stats.overdueCount > 0
              ? tx(`${stats.overdueCount} en retard`, `${stats.overdueCount} overdue`, `${stats.overdueCount} متأخرة`)
              : tx('Tout est à jour', 'All caught up', 'كل شيء محيّن')}
          </small>
        </div>
      </div>

      {/* Main Card */}
      <div className="card">
        <div className="mh-fin-head">
          <div className="mh-fin-head-title">
            <Repeat size={16} color="#8B5CF6" style={{ flexShrink: 0 }} />
            <strong>
              {tx('Abonnements & Charges fixes', 'Recurring Bills & Subscriptions', 'الفواتير المتكرّرة والاشتراكات')} ({bills.length})
            </strong>
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => openAdd()}>
            <Plus size={13} />
            <span>{tx('Nouvelle facture', 'Add bill', 'فاتورة جديدة')}</span>
          </button>
        </div>

        {sortedBills.length === 0 ? (
          <div className="mw-empty-hero" style={{ border: 'none', boxShadow: 'none', padding: '28px 18px' }}>
            <div className="mw-empty-icon" style={{ background: 'rgba(139,92,246,0.12)', color: '#7C3AED' }}>
              <CalendarClock size={26} />
            </div>
            <h2>{tx('Ne ratez plus jamais une échéance', 'Never miss a bill again', 'لا تفوّت أي موعد استحقاق بعد اليوم')}</h2>
            <p>
              {tx(
                'Ajoutez RADEEMA, Wi-Fi, loyer, femme de ménage ou abonnements SaaS en 1 clic :',
                'Add utilities, Wi-Fi, rent, cleaning, or SaaS subscriptions in one click:',
                'أضف الماء والكهرباء والإنترنت والإيجار والتنظيف أو الاشتراكات الرقمية بنقرة واحدة:'
              )}
            </p>
            <div className="mw-empty-presets">
              {BILL_PRESETS.map((p) => (
                <button key={p.name} type="button" className="btn btn-secondary btn-sm" onClick={() => openAdd(p)}>
                  <Plus size={12} />
                  <span>{tx(p.name, p.nameEn, p.nameAr)}</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            <div className="table-wrap mh-fin-table-desktop">
              <table className="data-table mh-fin-desktop-table">
                <thead>
                  <tr>
                    <th>{tx('Charge / Abonnement', 'Bill / Subscription', 'الفاتورة / الاشتراك')}</th>
                    <th>{tx('Compte', 'Account', 'الحساب')}</th>
                    <th>{tx('Prochaine échéance', 'Next due', 'موعد الاستحقاق')}</th>
                    <th>{tx('Urgence', 'Status', 'الحالة')}</th>
                    <th className="text-right">{tx('Montant', 'Amount', 'المبلغ')}</th>
                    <th className="text-right">{tx('Actions', 'Actions', 'إجراءات')}</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedBills.map((bill) => {
                    const acc = bill.accountId ? accountById.get(bill.accountId) : undefined;
                    const prop = bill.propertyId ? propById.get(bill.propertyId) : undefined;
                    const deleting = isBusy(`wallet.bill.delete:${bill.id}`);
                    const catMeta = BILL_CATEGORIES.find((c) => c.id === bill.category);
                    return (
                      <tr key={bill.id} className={deleting ? 'mh-item-deleting' : undefined} style={{ opacity: bill.isActive ? 1 : 0.6 }}>
                        <td>
                          <div className="mh-fin-prop-cell">{bill.name}</div>
                          <div className="mh-fin-note-cell">
                            {prop ? (
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                <Building2 size={10} /> {prop.name}
                              </span>
                            ) : (
                              (catMeta ? (ar ? catMeta.ar : fr ? catMeta.fr : catMeta.en) : bill.category)
                            )}
                            {bill.lastPaidDate ? (
                              <> · {tx('Dernier', 'Last', 'آخر دفعة')}: <span className="num">{formatDate(bill.lastPaidDate, lang)}</span></>
                            ) : ''}
                          </div>
                        </td>
                        <td style={{ whiteSpace: 'nowrap', fontSize: 12.5 }}>{acc?.name || '—'}</td>
                        <td style={{ whiteSpace: 'nowrap', color: 'var(--text-muted)' }}>
                          <span className="num">{formatDate(bill.nextDueDate, lang)}</span>
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>{renderDueBadge(bill)}</td>
                        <td className="text-right" style={{ whiteSpace: 'nowrap', fontWeight: 800, color: '#e11d48' }}>
                          <span className="num">{fmtMoney(bill.amountMad)}</span>
                          <span style={{ fontSize: 10.5, fontWeight: 600, color: 'var(--text-muted)', marginInlineStart: 3 }}>
                            {freqLabel(bill.frequency)}
                          </span>
                        </td>
                        <td className="text-right" style={{ whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                            {bill.isActive && (
                              <button type="button" className="btn btn-primary btn-sm" onClick={() => openPay(bill)}>
                                <CheckCircle2 size={12} />
                                <span>{tx('Payer', 'Pay', 'دفع')}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              className="icon-btn"
                              onClick={() => void updateMoneyBill(bill.id, { isActive: !bill.isActive })}
                              title={bill.isActive ? tx('Mettre en pause', 'Pause', 'إيقاف مؤقت') : tx('Reprendre', 'Resume', 'استئناف')}
                              aria-label={bill.isActive ? tx('Mettre en pause', 'Pause', 'إيقاف مؤقت') : tx('Reprendre', 'Resume', 'استئناف')}
                            >
                              {bill.isActive ? <Pause size={13} /> : <Play size={13} />}
                            </button>
                            <button type="button" className="icon-btn" onClick={() => openEdit(bill)} title={tx('Modifier', 'Edit', 'تعديل')} aria-label={tx('Modifier', 'Edit', 'تعديل')}>
                              <Pencil size={13} />
                            </button>
                            <button type="button" className="icon-btn" onClick={() => void handleDelete(bill)} title={tx('Supprimer', 'Delete', 'حذف')} aria-label={tx('Supprimer', 'Delete', 'حذف')}>
                              {deleting ? <Loader2 size={13} className="spin" /> : <Trash2 size={13} />}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="mh-fin-mobile-list">
              {sortedBills.map((bill) => {
                const acc = bill.accountId ? accountById.get(bill.accountId) : undefined;
                const deleting = isBusy(`wallet.bill.delete:${bill.id}`);
                return (
                  <div key={bill.id} className={`mh-fin-mcard ${deleting ? 'mh-item-deleting' : ''}`} style={{ opacity: bill.isActive ? 1 : 0.65 }}>
                    <div className="mh-fin-mcard-top">
                      <div style={{ minWidth: 0 }}>
                        <div className="mh-fin-mcard-title">{bill.name}</div>
                        <div className="mh-fin-mcard-sub">
                          <span className="num">{formatDate(bill.nextDueDate, lang)}</span> · {acc?.name || '—'}
                        </div>
                      </div>
                      <div style={{ fontWeight: 800, color: '#e11d48', whiteSpace: 'nowrap', textAlign: 'end' }}>
                        <span className="num">{fmtMoney(bill.amountMad)}</span>
                        <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>{freqLabel(bill.frequency)}</div>
                      </div>
                    </div>
                    <div className="mh-fin-mcard-foot">
                      {renderDueBadge(bill)}
                      <div style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                        {bill.isActive && (
                          <button type="button" className="btn btn-primary btn-sm" onClick={() => openPay(bill)}>
                            <CheckCircle2 size={12} />
                            <span>{tx('Payer', 'Pay', 'دفع')}</span>
                          </button>
                        )}
                        <button type="button" className="mw-mini-icon" onClick={() => openEdit(bill)} aria-label={tx('Modifier', 'Edit', 'تعديل')}>
                          <Pencil size={12} />
                        </button>
                        <button type="button" className="mw-mini-icon danger" onClick={() => void handleDelete(bill)} aria-label={tx('Supprimer', 'Delete', 'حذف')}>
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Add / Edit Bill Modal */}
      {modalOpen && (
        <div className="modal-backdrop" onClick={() => setModalOpen(false)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h2>{editingId ? tx('Modifier la charge', 'Edit Bill', 'تعديل الفاتورة') : tx('Nouvelle charge récurrente', 'New Recurring Bill', 'فاتورة متكرّرة جديدة')}</h2>
              </div>
              <button type="button" className="icon-btn" onClick={() => setModalOpen(false)} aria-label={tx('Fermer', 'Close', 'إغلاق')}>
                <X size={16} />
              </button>
            </div>
            <form onSubmit={(e) => void handleSave(e)}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="form-field full">
                    <label>{tx('Nom *', 'Name *', 'الاسم *')}</label>
                    <input
                      className="input"
                      required
                      placeholder={tx('Ex : RADEEMA, Internet Fibre, Netflix...', 'e.g. Electricity, Fiber Wi-Fi, Netflix...', 'مثال: الكهرباء، إنترنت ألياف، Netflix...')}
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label>{tx('Montant *', 'Amount *', 'المبلغ *')}</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      className="input"
                      required
                      value={form.amount}
                      onChange={(e) => setForm({ ...form, amount: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label>{tx('Fréquence', 'Frequency', 'التكرار')}</label>
                    <select className="select" value={form.frequency} onChange={(e) => setForm({ ...form, frequency: e.target.value as MoneyBillFrequency })}>
                      <option value="monthly">{tx('Mensuelle', 'Monthly', 'شهري')}</option>
                      <option value="weekly">{tx('Hebdomadaire', 'Weekly', 'أسبوعي')}</option>
                      <option value="yearly">{tx('Annuelle', 'Yearly', 'سنوي')}</option>
                    </select>
                  </div>
                  <div className="form-field">
                    <label>{tx('Prochaine échéance *', 'Next due date *', 'تاريخ الاستحقاق القادم *')}</label>
                    <input type="date" className="input" required value={form.nextDueDate} onChange={(e) => setForm({ ...form, nextDueDate: e.target.value })} />
                  </div>
                  <div className="form-field">
                    <label>{tx('Catégorie', 'Category', 'الفئة')}</label>
                    <select className="select" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as MoneyCategory })}>
                      {BILL_CATEGORIES.map((c) => (
                        <option key={c.id} value={c.id}>{ar ? c.ar : fr ? c.fr : c.en}</option>
                      ))}
                    </select>
                  </div>
                  <div className="form-field">
                    <label>{tx('Compte débité', 'Pay from account', 'الحساب المخصوم منه')}</label>
                    <select className="select" value={form.accountId} onChange={(e) => setForm({ ...form, accountId: e.target.value })}>
                      <option value="">{tx('— Choisir plus tard —', '— Choose later —', '— اختر لاحقًا —')}</option>
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>{a.name} ({'\u2066'}{a.currency}{'\u2069'})</option>
                      ))}
                    </select>
                  </div>
                  <div className="form-field">
                    <label>{tx('Logement lié (opt.)', 'Linked apartment (opt.)', 'العقار المرتبط (اختياري)')}</label>
                    <select className="select" value={form.propertyId} onChange={(e) => setForm({ ...form, propertyId: e.target.value })}>
                      <option value="">{tx('Personnel / Général', 'Personal / General', 'شخصي / عام')}</option>
                      {properties.map((p) => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="form-field full">
                    <label>{tx('Notes (opt.)', 'Notes (opt.)', 'ملاحظات (اختياري)')}</label>
                    <input className="input" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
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

      {/* Pay Bill Modal */}
      {payTarget && (
        <div className="modal-backdrop" onClick={() => setPayTarget(null)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 460 }}>
            <div className="modal-header">
              <div>
                <h2>{tx(`Payer « ${payTarget.name} »`, `Pay "${payTarget.name}"`, `دفع «${payTarget.name}»`)}</h2>
                <div style={{ fontSize: 12.2, color: 'var(--text-muted)' }}>
                  {tx(
                    'Déduit le montant de votre compte et planifie la prochaine échéance.',
                    'Deducts from your account and advances the next due date.',
                    'يُخصم المبلغ من حسابك ويُحدَّث موعد الاستحقاق القادم.'
                  )}
                </div>
              </div>
              <button type="button" className="icon-btn" onClick={() => setPayTarget(null)} aria-label={tx('Fermer', 'Close', 'إغلاق')}>
                <X size={16} />
              </button>
            </div>
            <form onSubmit={(e) => void handleConfirmPay(e)}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="form-field">
                    <label>{tx('Montant payé *', 'Amount paid *', 'المبلغ المدفوع *')}</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      className="input"
                      required
                      value={payForm.amount}
                      onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label>{tx('Date *', 'Date *', 'التاريخ *')}</label>
                    <input
                      type="date"
                      className="input"
                      required
                      value={payForm.paidDate}
                      onChange={(e) => setPayForm({ ...payForm, paidDate: e.target.value })}
                    />
                  </div>
                  <div className="form-field full">
                    <label>{tx('Compte débité *', 'Paid from account *', 'الحساب المخصوم منه *')}</label>
                    <select
                      className="select"
                      required
                      value={payForm.accountId}
                      onChange={(e) => setPayForm({ ...payForm, accountId: e.target.value })}
                    >
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>{a.name} ({'\u2066'}{a.currency}{'\u2069'})</option>
                      ))}
                    </select>
                  </div>
                  {payTarget.propertyId && (
                    <div className="form-field full">
                      <label className={`mw-checkbox-card ${payForm.logPropertyExpense ? 'checked' : ''}`}>
                        <input
                          type="checkbox"
                          checked={payForm.logPropertyExpense}
                          onChange={(e) => setPayForm({ ...payForm, logPropertyExpense: e.target.checked })}
                        />
                        <div>
                          <strong>{tx('Compter aussi en dépense du logement', 'Also log as apartment expense', 'إدراجها أيضًا ضمن مصاريف العقار')}</strong>
                          <span>
                            {propById.get(payTarget.propertyId)?.name || ''}
                          </span>
                        </div>
                      </label>
                    </div>
                  )}
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setPayTarget(null)}>
                  {tx('Annuler', 'Cancel', 'إلغاء')}
                </button>
                <button type="submit" className="btn btn-primary" disabled={paying || !payForm.accountId}>
                  {paying ? <Loader2 size={14} className="spin" /> : <CheckCircle2 size={14} />}
                  <span>{tx('Confirmer le paiement', 'Confirm payment', 'تأكيد الدفع')}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
