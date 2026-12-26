import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  FileText,
  Loader2,
  MessageCircle,
  Plus,
  Receipt,
  Trash2,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import type {
  ExpenseCategory,
  PaymentMethod,
  PaymentStatus,
  Property,
  RentPayment,
  Tenant,
} from '../types';
import { useApp } from '../context/AppContext';
import { getTranslations } from '../utils/i18n';
import { formatDate, formatMoney, formatMonthLabel } from '../utils/currency';
import { computeMonthSummary } from '../utils/metrics';
import { ReceiptModal } from './ReceiptModal';
import { WhatsAppModal } from './WhatsAppModal';

const PAYMENT_METHODS: PaymentMethod[] = ['bank_transfer', 'cash', 'check', 'card'];
const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'syndic',
  'insurance',
  'tax',
  'utilities',
  'management',
  'maintenance',
  'other',
];

export const FinancialsPage: React.FC = () => {
  const { state, isBusy, recordPayment, addExpense, deleteExpense } = useApp();
  const t = getTranslations(state.language);
  const lang = state.language;
  const cur = state.currency;

  const [subTab, setSubTab] = useState<'rents' | 'expenses'>('rents');
  const [statusFilter, setStatusFilter] = useState<'all' | PaymentStatus>('all');
  const [propertyFilter, setPropertyFilter] = useState('all');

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
  const [expenseForm, setExpenseForm] = useState({
    propertyId: state.properties[0]?.id || '',
    category: 'syndic' as ExpenseCategory,
    title: '',
    amountMad: 500,
    date: `${state.selectedMonth}-15`,
    vendor: '',
  });

  const summary = useMemo(
    () => computeMonthSummary(state, state.selectedMonth),
    [state]
  );

  const monthPayments = useMemo(() => {
    return state.payments
      .filter((p) => p.month === state.selectedMonth)
      .filter((p) => (statusFilter === 'all' ? true : p.status === statusFilter))
      .filter((p) => (propertyFilter === 'all' ? true : p.propertyId === propertyFilter));
  }, [state.payments, state.selectedMonth, statusFilter, propertyFilter]);

  const monthExpenses = useMemo(() => {
    return state.expenses
      .filter((e) => e.month === state.selectedMonth)
      .filter((e) => (propertyFilter === 'all' ? true : e.propertyId === propertyFilter));
  }, [state.expenses, state.selectedMonth, propertyFilter]);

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
    recordPayment(payModalTarget.id, {
      paidAmountMad: Number(payForm.paidAmountMad) || 0,
      paymentMethod: payForm.paymentMethod,
      paidDate: payForm.paidDate,
      reference: payForm.reference.trim(),
    });
    setPayModalTarget(null);
  };

  const handleAddExpense = (e: React.FormEvent) => {
    e.preventDefault();
    if (!expenseForm.title.trim() || !expenseForm.propertyId) return;
    addExpense({
      propertyId: expenseForm.propertyId,
      category: expenseForm.category,
      title: expenseForm.title.trim(),
      amountMad: Number(expenseForm.amountMad) || 0,
      date: expenseForm.date,
      month: expenseForm.date.slice(0, 7),
      vendor: expenseForm.vendor.trim(),
    });
    setExpenseModalOpen(false);
    setExpenseForm((prev) => ({ ...prev, title: '', vendor: '', amountMad: 500 }));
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
    <div>
      <div className="page-header">
        <div>
          <h1>{t.financials.title}</h1>
          <p>
            {t.financials.subtitle} ·{' '}
            <strong>{formatMonthLabel(state.selectedMonth, lang)}</strong>
          </p>
        </div>
        <div className="header-actions">
          <button
            id="btn-add-expense"
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setExpenseForm((prev) => ({
                ...prev,
                date: `${state.selectedMonth}-15`,
              }));
              setExpenseModalOpen(true);
            }}
          >
            <Plus size={15} />
            <span>{t.financials.addExpense}</span>
          </button>
        </div>
      </div>

      {/* Compact Financial Summary Strip */}
      <div className="kpi-grid" style={{ marginBottom: 20 }}>
        <div className="kpi-card">
          <span className="kpi-label">{t.overview.expectedLabel} (CC)</span>
          <div className="kpi-value num">
            {formatMoney(summary.expectedTotalMad, cur, lang)}
          </div>
          <div className="kpi-meta">
            <span>
              HC: {formatMoney(summary.expectedBaseMad, cur, lang)} · Syndic:{' '}
              {formatMoney(summary.expectedSyndicMad, cur, lang)}
            </span>
          </div>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">{t.overview.collectedLabel}</span>
          <div className="kpi-value num" style={{ color: 'var(--success)' }}>
            {formatMoney(summary.collectedMad, cur, lang)}
          </div>
          <div className="kpi-meta">
            <span>
              {t.overview.collectionRate}:{' '}
              <strong>{summary.collectionRate.toFixed(0)}%</strong>
            </span>
          </div>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">{t.overview.remainingLabel}</span>
          <div
            className="kpi-value num"
            style={{ color: summary.outstandingMad > 0 ? 'var(--danger)' : 'var(--text-primary)' }}
          >
            {formatMoney(summary.outstandingMad, cur, lang)}
          </div>
          <div className="kpi-meta">
            <span>
              {monthPayments.filter((p) => p.status !== 'paid').length}{' '}
              {lang === 'fr' ? 'loyer(s) non soldé(s)' : 'unsettled rent(s)'}
            </span>
          </div>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">{t.overview.netOperatingIncome}</span>
          <div className="kpi-value num" style={{ color: 'var(--accent)' }}>
            {formatMoney(summary.noiMad, cur, lang)}
          </div>
          <div className="kpi-meta">
            <span>
              {t.overview.operatingExpenses}:{' '}
              {formatMoney(summary.totalExpensesMad, cur, lang)}
            </span>
          </div>
        </div>
      </div>

      {/* Tabs + Filters */}
      <div className="toolbar">
        <div className="tabs-bar" style={{ marginBottom: 0 }}>
          <button
            id="tab-fin-rents"
            type="button"
            className={`tab-btn ${subTab === 'rents' ? 'active' : ''}`}
            onClick={() => setSubTab('rents')}
          >
            <CreditCard size={15} />
            <span>{t.financials.rentsTab}</span>
          </button>
          <button
            id="tab-fin-expenses"
            type="button"
            className={`tab-btn ${subTab === 'expenses' ? 'active' : ''}`}
            onClick={() => setSubTab('expenses')}
          >
            <Receipt size={15} />
            <span>
              {t.financials.expensesTab} ({monthExpenses.length})
            </span>
          </button>
        </div>

        <div className="toolbar-group">
          <select
            className="control-select"
            value={propertyFilter}
            onChange={(e) => setPropertyFilter(e.target.value)}
          >
            <option value="all">{t.common.all} ({t.common.units})</option>
            {state.properties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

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

      {/* Rent Ledger Table */}
      {subTab === 'rents' ? (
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
                  <th className="text-right">{lang === 'fr' ? 'Attendu (CC)' : 'Total due'}</th>
                  <th className="text-right">{t.financials.paidAmount}</th>
                  <th>{lang === 'fr' ? 'Paiement' : 'Payment'}</th>
                  <th className="text-right">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody>
                {monthPayments.map((pay) => {
                  const property = state.properties.find((p) => p.id === pay.propertyId);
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
                      <td className="text-right num" style={{ whiteSpace: 'nowrap' }}>
                        <div style={{ fontWeight: 700, color: pay.status === 'paid' ? 'var(--success)' : 'var(--text-primary)' }}>
                          {formatMoney(pay.paidAmountMad, cur, lang)}
                        </div>
                        {balance > 0 && (
                          <div style={{ fontSize: 10.5, color: 'var(--danger)' }}>
                            {lang === 'fr' ? 'Reste' : 'Due'}:{' '}
                            {formatMoney(balance, cur, lang)}
                          </div>
                        )}
                      </td>
                      <td>
                        <div style={{ fontSize: 12, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {pay.paymentMethod
                            ? t.paymentMethods[pay.paymentMethod]
                            : '—'}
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
                                <span>{lang === 'fr' ? 'Encaisser' : 'Record'}</span>
                              </button>
                              <button
                                type="button"
                                className="btn btn-whatsapp btn-sm"
                                style={{ padding: '0 7px' }}
                                title={t.overview.remindWhatsApp}
                                onClick={() =>
                                  setWaTarget({ payment: pay, property, tenant })
                                }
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
                              onClick={() =>
                                setReceiptTarget({ payment: pay, property, tenant })
                              }
                            >
                              <FileText size={12} />
                              {pay.status === 'paid' && <span>{t.financials.quittance}</span>}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Operating Expenses Table */
        <div className="card">
          <div className="table-wrap">
            <table className="data-table">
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
                {monthExpenses.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: 36, color: 'var(--text-muted)' }}>
                      {t.common.noResults}
                    </td>
                  </tr>
                ) : (
                  monthExpenses.map((exp) => {
                    const prop = state.properties.find((p) => p.id === exp.propertyId);
                    const deleting = isBusy(`expense.delete:${exp.id}`);
                    return (
                      <tr key={exp.id} className={deleting ? 'mh-item-deleting' : undefined}>
                        <td style={{ whiteSpace: 'nowrap', color: 'var(--text-muted)' }}>
                          {formatDate(exp.date, lang)}
                        </td>
                        <td style={{ fontWeight: 600 }}>{prop?.name || '—'}</td>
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
                        <td className="text-right num" style={{ fontWeight: 700, color: 'var(--warning)' }}>
                          -{formatMoney(exp.amountMad, cur, lang)}
                        </td>
                        <td className="text-right">
                          {!exp.maintenanceTicketId && (
                            <button
                              type="button"
                              className="icon-btn"
                              style={{ marginLeft: 'auto' }}
                              disabled={deleting}
                              onClick={() => void deleteExpense(exp.id)}
                              title={t.common.delete}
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
        </div>
      )}

      {/* Record Payment Modal */}
      {payModalTarget && (() => {
        const prop = state.properties.find((p) => p.id === payModalTarget.propertyId);
        const ten = state.tenants.find((x) => x.id === payModalTarget.tenantId);
        const expected =
          payModalTarget.expectedBaseMad + payModalTarget.expectedSyndicMad;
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
                >
                  <X size={16} />
                </button>
              </div>
              <form onSubmit={handleSavePayment}>
                <div className="modal-body">
                  <div className="form-grid">
                    <div className="form-field full">
                      <label>
                        {t.financials.paidAmount} (MAD) —{' '}
                        {t.financials.expectedTotal}:{' '}
                        <strong className="num">{expected} MAD</strong>
                      </label>
                      <input
                        type="number"
                        className="input"
                        required
                        min={0}
                        value={payForm.paidAmountMad}
                        onChange={(e) =>
                          setPayForm({
                            ...payForm,
                            paidAmountMad: Number(e.target.value),
                          })
                        }
                      />
                    </div>
                    <div className="form-field">
                      <label>{t.financials.paymentMethod}</label>
                      <select
                        className="select"
                        value={payForm.paymentMethod}
                        onChange={(e) =>
                          setPayForm({
                            ...payForm,
                            paymentMethod: e.target.value as PaymentMethod,
                          })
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
                        onChange={(e) =>
                          setPayForm({ ...payForm, paidDate: e.target.value })
                        }
                      />
                    </div>
                    <div className="form-field full">
                      <label>{t.financials.reference}</label>
                      <input
                        className="input mono"
                        placeholder="Ex : VIR-ATW-202612"
                        value={payForm.reference}
                        onChange={(e) =>
                          setPayForm({ ...payForm, reference: e.target.value })
                        }
                      />
                    </div>
                  </div>
                </div>
                <div className="modal-footer">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setPayModalTarget(null)}
                  >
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
              <h2>{t.financials.addExpense}</h2>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setExpenseModalOpen(false)}
              >
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleAddExpense}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="form-field full">
                    <label>{t.common.unit}</label>
                    <select
                      className="select"
                      value={expenseForm.propertyId}
                      onChange={(e) =>
                        setExpenseForm({ ...expenseForm, propertyId: e.target.value })
                      }
                    >
                      {state.properties.map((p) => (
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
                      placeholder="Ex : Cotisation syndic trimestrielle"
                      value={expenseForm.title}
                      onChange={(e) =>
                        setExpenseForm({ ...expenseForm, title: e.target.value })
                      }
                    />
                  </div>
                  <div className="form-field">
                    <label>{t.financials.category}</label>
                    <select
                      className="select"
                      value={expenseForm.category}
                      onChange={(e) =>
                        setExpenseForm({
                          ...expenseForm,
                          category: e.target.value as ExpenseCategory,
                        })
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
                    <label>{t.common.amount} (MAD)</label>
                    <input
                      type="number"
                      className="input"
                      required
                      min={1}
                      value={expenseForm.amountMad}
                      onChange={(e) =>
                        setExpenseForm({
                          ...expenseForm,
                          amountMad: Number(e.target.value),
                        })
                      }
                    />
                  </div>
                  <div className="form-field">
                    <label>{t.common.date}</label>
                    <input
                      type="date"
                      className="input"
                      value={expenseForm.date}
                      onChange={(e) =>
                        setExpenseForm({ ...expenseForm, date: e.target.value })
                      }
                    />
                  </div>
                  <div className="form-field">
                    <label>{t.financials.vendor}</label>
                    <input
                      className="input"
                      placeholder="Syndic, Assurance, Prestataire..."
                      value={expenseForm.vendor}
                      onChange={(e) =>
                        setExpenseForm({ ...expenseForm, vendor: e.target.value })
                      }
                    />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setExpenseModalOpen(false)}
                >
                  {t.common.cancel}
                </button>
                <button type="submit" className="btn btn-primary">
                  {t.common.save}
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
