import React, { useMemo, useState } from 'react';
import {
  AlarmClock,
  AlertTriangle,
  Building2,
  CalendarClock,
  CheckCircle2,
  Clock,
  Landmark,
  Loader2,
  PartyPopper,
  Receipt,
  Sparkles,
  Wallet,
  X,
} from 'lucide-react';
import type { MoneyRecurringBill } from '../types';
import { useApp } from '../context/AppContext';
import { formatDate, formatMoney } from '../utils/currency';
import { addDaysIso } from '../utils/contractMath';

const SNOOZE_OPTIONS = [1, 2, 4, 7] as const;

interface BillDueReminderModalProps {
  open: boolean;
  dueBills: MoneyRecurringBill[];
  todayIso: string;
  onCloseSnooze: () => void;
  onViewAllBills: () => void;
  onAddAccount: () => void;
}

function diffDaysIso(targetIso: string, todayIso: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(targetIso) || !/^\d{4}-\d{2}-\d{2}$/.test(todayIso)) return 0;
  const a = new Date(`${targetIso}T00:00:00Z`).getTime();
  const b = new Date(`${todayIso}T00:00:00Z`).getTime();
  return Math.round((a - b) / 86_400_000);
}

export const BillDueReminderModal: React.FC<BillDueReminderModalProps> = ({
  open,
  dueBills,
  todayIso,
  onCloseSnooze,
  onViewAllBills,
  onAddAccount,
}) => {
  const { state, payMoneyBill, updateMoneyBill } = useApp();
  const lang = state.language;
  const fr = lang === 'fr';
  const cur = state.currency;

  const activeAccounts = useMemo(
    () => (state.moneyAccounts ?? []).filter((a) => !a.isArchived),
    [state.moneyAccounts]
  );
  const propById = useMemo(
    () => new Map((state.properties ?? []).map((p) => [p.id, p])),
    [state.properties]
  );

  const defaultAccountId = useMemo(
    () =>
      activeAccounts.find((a) => a.isPayoutDefault)?.id ||
      activeAccounts.find((a) => a.type === 'bank')?.id ||
      activeAccounts[0]?.id ||
      '',
    [activeAccounts]
  );

  const [selectedAccounts, setSelectedAccounts] = useState<Record<string, string>>({});
  const [logPropFlags, setLogPropFlags] = useState<Record<string, boolean>>({});
  const [payingId, setPayingId] = useState<string | null>(null);
  const [snoozingKey, setSnoozingKey] = useState<string | null>(null);
  const [paidCountSession, setPaidCountSession] = useState(0);

  if (!open) return null;

  const totalDueMad = Math.round(dueBills.reduce((s, b) => s + (b.amountMad || 0), 0) * 100) / 100;
  const overdueCount = dueBills.filter((b) => diffDaysIso(b.nextDueDate, todayIso) < 0).length;
  const allCleared = dueBills.length === 0;

  const handlePayNow = async (bill: MoneyRecurringBill) => {
    const accountId = selectedAccounts[bill.id] || bill.accountId || defaultAccountId;
    if (!accountId || payingId || snoozingKey) return;
    const logPropertyExpense = Boolean(
      bill.propertyId && (logPropFlags[bill.id] !== undefined ? logPropFlags[bill.id] : true)
    );
    setPayingId(bill.id);
    try {
      const ok = await payMoneyBill(bill.id, {
        accountId,
        amount: bill.amount,
        paidDate: todayIso,
        logPropertyExpense,
      });
      if (ok) {
        setPaidCountSession((c) => c + 1);
      }
    } finally {
      setPayingId(null);
    }
  };

  const handleSnooze = async (bill: MoneyRecurringBill, days: number) => {
    if (payingId || snoozingKey) return;
    const nextDueDate = addDaysIso(todayIso, days);
    const preservedDueDay = bill.dueDay || Number(bill.nextDueDate.slice(8, 10)) || 1;
    setSnoozingKey(`${bill.id}:${days}`);
    try {
      await updateMoneyBill(bill.id, {
        nextDueDate,
        dueDay: preservedDueDay,
      });
    } finally {
      setSnoozingKey(null);
    }
  };

  const handleSnoozeAll = async (days: number) => {
    if (payingId || snoozingKey || dueBills.length === 0) return;
    const nextDueDate = addDaysIso(todayIso, days);
    setSnoozingKey(`all:${days}`);
    try {
      for (const bill of dueBills) {
        const preservedDueDay = bill.dueDay || Number(bill.nextDueDate.slice(8, 10)) || 1;
        await updateMoneyBill(bill.id, {
          nextDueDate,
          dueDay: preservedDueDay,
        });
      }
    } finally {
      setSnoozingKey(null);
    }
  };

  const canDismiss = allCleared || activeAccounts.length === 0;

  return (
    <div
      className="modal-backdrop mh-due-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="due-bills-modal-title"
      onClick={canDismiss ? onCloseSnooze : undefined}
    >
      <div className="mh-due-dialog" onClick={(e) => e.stopPropagation()}>
        {/* Obsidian-Crimson Glowing Hero Header */}
        <div className={`mh-due-hero ${allCleared ? 'cleared' : overdueCount > 0 ? 'overdue' : 'today'}`}>
          <div className="mh-due-hero-glow" aria-hidden="true" />
          {canDismiss && (
            <button
              type="button"
              className="mh-due-close"
              onClick={onCloseSnooze}
              aria-label={fr ? 'Fermer' : 'Close'}
            >
              <X size={16} />
            </button>
          )}

          <div className="mh-due-hero-row">
            <span className="mh-due-hero-icon" aria-hidden="true">
              {allCleared ? <PartyPopper size={24} /> : overdueCount > 0 ? <AlertTriangle size={24} /> : <CalendarClock size={24} />}
            </span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="mh-due-eyebrow">
                {allCleared
                  ? fr ? 'Bravo · Tout est réglé' : 'All caught up'
                  : overdueCount > 0
                    ? fr ? 'Action requise · Échéance dépassée' : 'Action required · Overdue'
                    : fr ? 'Action requise · À payer aujourd’hui' : 'Action required · Due today'}
              </div>
              <h2 id="due-bills-modal-title" className="mh-due-title">
                {allCleared
                  ? fr
                    ? `${paidCountSession > 0 ? `${paidCountSession} facture(s) payée(s)` : 'Aucune facture due'} !`
                    : `${paidCountSession > 0 ? `${paidCountSession} bill(s) paid` : 'No bills due'}!`
                  : dueBills.length === 1
                    ? fr
                      ? '1 facture à régler pour continuer'
                      : '1 bill to mark paid'
                    : fr
                      ? `${dueBills.length} factures à régler pour continuer`
                      : `${dueBills.length} bills to mark paid`}
              </h2>
            </div>
          </div>

          {!allCleared && (
            <div className="mh-due-total-bar">
              <span>{fr ? 'Total à régler maintenant' : 'Total due now'}</span>
              <strong className="num">{formatMoney(totalDueMad, cur, lang)}</strong>
            </div>
          )}
        </div>

        {/* Body */}
        <div className="mh-due-body">
          {allCleared ? (
            <div className="mh-due-cleared">
              <CheckCircle2 size={38} color="#059669" />
              <p>
                {fr
                  ? 'Vos soldes bancaires et vos prochaines échéances ont été mis à jour automatiquement.'
                  : 'Your bank balances and next due dates have been updated automatically.'}
              </p>
            </div>
          ) : activeAccounts.length === 0 ? (
            <div className="mh-due-cleared">
              <Wallet size={32} color="#FF385C" />
              <p>
                {fr
                  ? 'Créez d’abord un compte bancaire (ex : CIH Bank Principal) pour régler vos factures en 1 clic.'
                  : 'Create a bank account first so you can pay bills in one click.'}
              </p>
              <button type="button" className="btn btn-primary btn-sm" onClick={onAddAccount}>
                <Landmark size={14} />
                <span>{fr ? 'Créer un compte' : 'Create account'}</span>
              </button>
            </div>
          ) : (
            <div className="mh-due-list">
              {dueBills.map((bill) => {
                const days = diffDaysIso(bill.nextDueDate, todayIso);
                const isOverdue = days < 0;
                const prop = bill.propertyId ? propById.get(bill.propertyId) : undefined;
                const accId = selectedAccounts[bill.id] || bill.accountId || defaultAccountId;
                const isPaying = payingId === bill.id;
                const logProp = logPropFlags[bill.id] !== undefined ? logPropFlags[bill.id] : true;

                return (
                  <div key={bill.id} className={`mh-due-item ${isOverdue ? 'overdue' : ''}`}>
                    <div className="mh-due-item-top">
                      <span className="mh-due-item-ico" aria-hidden="true">
                        <Receipt size={18} />
                      </span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="mh-due-item-name">{bill.name}</div>
                        <div className="mh-due-item-meta">
                          <span className={`mw-due-pill ${isOverdue ? 'overdue' : 'soon'}`}>
                            {isOverdue ? <AlertTriangle size={10} /> : <Clock size={10} />}
                            <span>
                              {isOverdue
                                ? fr
                                  ? `En retard ${Math.abs(days)}j`
                                  : `Overdue ${Math.abs(days)}d`
                                : fr
                                  ? 'Aujourd’hui'
                                  : 'Today'}
                            </span>
                          </span>
                          <span>{formatDate(bill.nextDueDate, lang)}</span>
                          {prop && (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                              <Building2 size={10} />
                              <span>{prop.name}</span>
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="mh-due-item-amt num">
                        <strong>{formatMoney(bill.amountMad, cur, lang)}</strong>
                        <span>
                          {bill.frequency === 'weekly'
                            ? fr ? '/ sem.' : '/ wk'
                            : bill.frequency === 'yearly'
                              ? fr ? '/ an' : '/ yr'
                              : fr ? '/ mois' : '/ mo'}
                        </span>
                      </div>
                    </div>

                    <div className="mh-due-item-controls">
                      <div className="mh-due-acc-wrap">
                        <Landmark size={13} color="var(--text-muted)" style={{ flexShrink: 0 }} />
                        <select
                          className="mh-due-select"
                          value={accId}
                          onChange={(e) =>
                            setSelectedAccounts((prev) => ({ ...prev, [bill.id]: e.target.value }))
                          }
                          aria-label={fr ? 'Compte à débiter' : 'Account to debit'}
                          disabled={isPaying || Boolean(snoozingKey)}
                        >
                          {activeAccounts.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.name} ({a.currency})
                            </option>
                          ))}
                        </select>
                      </div>

                      <button
                        type="button"
                        className="mh-due-pay-btn"
                        disabled={isPaying || Boolean(snoozingKey) || !accId}
                        onClick={() => void handlePayNow(bill)}
                      >
                        {isPaying ? (
                          <Loader2 size={14} className="spin" />
                        ) : (
                          <CheckCircle2 size={14} />
                        )}
                        <span>
                          {isPaying
                            ? fr ? 'Paiement...' : 'Paying...'
                            : fr ? 'Payer maintenant' : 'Pay now'}
                        </span>
                      </button>
                    </div>

                    {prop && (
                      <label className="mh-due-prop-check">
                        <input
                          type="checkbox"
                          checked={logProp}
                          onChange={(e) =>
                            setLogPropFlags((prev) => ({ ...prev, [bill.id]: e.target.checked }))
                          }
                        />
                        <span>
                          {fr
                            ? `Compter aussi comme dépense de « ${prop.name} »`
                            : `Also log as expense for "${prop.name}"`}
                        </span>
                      </label>
                    )}

                    <div className="mh-due-snooze-box">
                      <div className="mh-due-snooze-head">
                        <AlarmClock size={12} />
                        <span>
                          {fr ? 'Pas encore payée ? Me rappeler dans :' : 'Not paid yet? Remind me in:'}
                        </span>
                      </div>
                      <div className="mh-due-snooze-row">
                        {SNOOZE_OPTIONS.map((days) => {
                          const target = addDaysIso(todayIso, days);
                          const isBusy = snoozingKey === `${bill.id}:${days}`;
                          return (
                            <button
                              key={days}
                              type="button"
                              className="mh-due-snooze-btn"
                              disabled={isPaying || Boolean(snoozingKey)}
                              onClick={() => void handleSnooze(bill, days)}
                              title={
                                fr
                                  ? `Reporter au ${formatDate(target, lang)}`
                                  : `Remind on ${formatDate(target, lang)}`
                              }
                            >
                              {isBusy && <Loader2 size={12} className="spin" />}
                              <span>
                                {days === 1
                                  ? fr ? 'Demain' : '1 day'
                                  : fr ? `${days} jours` : `${days} days`}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="mh-due-foot">
          {canDismiss ? (
            <>
              <button type="button" className="btn btn-secondary btn-sm" onClick={onViewAllBills}>
                <Sparkles size={13} />
                <span>{fr ? 'Voir toutes les factures' : 'View all bills'}</span>
              </button>
              <button type="button" className="btn btn-primary btn-sm" onClick={onCloseSnooze}>
                {fr ? 'Fermer' : 'Done'}
              </button>
            </>
          ) : dueBills.length > 1 ? (
            <div className="mh-due-foot-snooze-all">
              <span>
                <AlarmClock size={13} />
                {fr ? 'Tout reporter :' : 'Snooze all:'}
              </span>
              <div className="mh-due-foot-snooze-btns">
                {([2, 4, 7] as const).map((days) => {
                  const isBusy = snoozingKey === `all:${days}`;
                  return (
                    <button
                      key={days}
                      type="button"
                      className="mh-due-snooze-btn"
                      style={{ minWidth: 52 }}
                      disabled={Boolean(payingId) || Boolean(snoozingKey)}
                      onClick={() => void handleSnoozeAll(days)}
                    >
                      {isBusy ? <Loader2 size={12} className="spin" /> : `+${days}${fr ? 'j' : 'd'}`}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="mh-due-foot-note">
              <AlarmClock size={13} style={{ flexShrink: 0, color: '#d97706' }} />
              <span>
                {fr
                  ? 'Payez maintenant ou choisissez un rappel (Demain, 2j, 4j, 7j) pour continuer.'
                  : 'Pay now or pick a reminder (1d, 2d, 4d, 7d) to continue.'}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
