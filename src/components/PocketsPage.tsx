import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Eye,
  EyeOff,
  History,
  Plus,
  Sparkles,
  Wallet,
} from 'lucide-react';
import type { Currency } from '../types';
import { useApp } from '../context/AppContext';
import { formatDate, formatMoney } from '../utils/currency';
import {
  computeAccountBalancesMad,
  computeAccountStats,
  computeVirtualPocketsTotalMad,
} from '../utils/walletAccounts';
import {
  WalletGoalsSection,
  type PocketFilterMode,
  type WalletGoalsHandle,
} from './WalletGoalsSection';

interface PocketsPageProps {
  onOpenWallet: () => void;
}

const DEFAULT_RATES: Record<Currency, number> = {
  MAD: 1,
  EUR: 1 / 10.85,
  USD: 1 / 10.0,
  GBP: 1 / 12.75,
};

export const PocketsPage: React.FC<PocketsPageProps> = ({ onOpenWallet }) => {
  const { state } = useApp();
  const fr = state.language === 'fr';
  const cur = state.currency;
  const lang = state.language;

  const [filter, setFilter] = useState<PocketFilterMode>('all');
  const [hideBalances, setHideBalances] = useState(false);
  const sectionRef = useRef<WalletGoalsHandle | null>(null);

  const rates = useMemo<Record<Currency, number>>(
    () => ({
      ...DEFAULT_RATES,
      ...(state.exchangeRates || {}),
      MAD: 1,
    }),
    [state.exchangeRates]
  );

  const accounts = useMemo(
    () => (Array.isArray(state.moneyAccounts) ? state.moneyAccounts : []).filter((a) => !a.isArchived),
    [state.moneyAccounts]
  );
  const accountById = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const transactions = useMemo(
    () => (Array.isArray(state.moneyTransactions) ? state.moneyTransactions : []),
    [state.moneyTransactions]
  );
  const goals = useMemo(
    () => (Array.isArray(state.moneyGoals) ? state.moneyGoals : []),
    [state.moneyGoals]
  );

  const accountStats = useMemo(
    () => computeAccountStats(state.moneyAccounts ?? [], transactions, rates),
    [state.moneyAccounts, transactions, rates]
  );
  const accountBalanceMad = useMemo(
    () => computeAccountBalancesMad(accounts, accountStats, rates),
    [accounts, accountStats, rates]
  );

  const availableAccountsMad = useMemo(() => {
    return Math.round(
      accounts
        .filter((a) => a.includeInTotal !== false)
        .reduce((s, a) => s + (accountBalanceMad.get(a.id) ?? 0), 0) * 100
    ) / 100;
  }, [accounts, accountBalanceMad]);

  const virtualPocketsMad = useMemo(() => computeVirtualPocketsTotalMad(goals), [goals]);

  const avgMonthlySavingsMad = useMemo(() => {
    const byMonth = new Map<string, number>();
    for (const tx of transactions) {
      if (tx.type !== 'income' && tx.type !== 'expense') continue;
      const curNet = byMonth.get(tx.month) ?? 0;
      const amt = Number(tx.amountMad) || 0;
      byMonth.set(tx.month, tx.type === 'income' ? curNet + amt : curNet - amt);
    }
    const recent3 = [...byMonth.entries()]
      .sort((a, b) => b[0].localeCompare(a[0]))
      .slice(0, 3);
    if (recent3.length === 0) return 0;
    const sum = recent3.reduce((s, [, net]) => s + net, 0);
    return Math.round((sum / recent3.length) * 100) / 100;
  }, [transactions]);

  const summary = useMemo(() => {
    let totalSaved = 0;
    let totalTarget = 0;
    let activeCount = 0;
    let completedCount = 0;
    let syncedCount = 0;

    for (const g of goals) {
      const saved =
        g.syncWithAccount && g.linkedAccountId
          ? Math.max(0, accountBalanceMad.get(g.linkedAccountId) ?? 0)
          : Math.max(0, g.currentAmountMad || 0);
      totalSaved += saved;
      totalTarget += Math.max(0, g.targetAmountMad || 0);
      const done = saved >= Math.max(1, g.targetAmountMad || 1) || g.isCompleted;
      if (done) completedCount += 1;
      else activeCount += 1;
      if (g.syncWithAccount) syncedCount += 1;
    }

    const remaining = Math.max(0, totalTarget - totalSaved);
    const pct = totalTarget > 0 ? Math.min(100, Math.round((totalSaved / totalTarget) * 100)) : 0;
    return {
      totalSaved: Math.round(totalSaved * 100) / 100,
      totalTarget: Math.round(totalTarget * 100) / 100,
      remaining: Math.round(remaining * 100) / 100,
      pct,
      activeCount,
      completedCount,
      syncedCount,
    };
  }, [goals, accountBalanceMad]);

  const recentMovements = useMemo(() => {
    return transactions
      .filter((tx) => tx.sourceType === 'pocket_deposit' || tx.sourceType === 'pocket_withdraw')
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 8);
  }, [transactions]);

  const mask = (s: string) => (hideBalances ? '••••••' : s);
  const fmtMoney = (mad: number) => mask(formatMoney(mad, cur, lang));

  const fire = (kind: 'create' | 'deposit' | 'withdraw') => {
    if (kind === 'create') sectionRef.current?.openCreate();
    else if (kind === 'deposit') sectionRef.current?.openDeposit();
    else sectionRef.current?.openWithdraw();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Luxury Obsidian-Coral Pockets Hero (matching Mon Argent & Réservations) */}
      <section className="mw-hero mh-pockets-hero">
        <div className="mw-hero-glow" aria-hidden="true" />
        <div className="mw-hero-grid-tex" aria-hidden="true" />

        <div className="mw-hero-top">
          <div className="mw-hero-eyebrow">
            <span className="mw-hero-live-dot" aria-hidden="true" />
            <span>POCKETS</span>
          </div>
          <div className="mw-hero-controls">
            <button
              type="button"
              className="mw-hero-eye"
              onClick={() => setHideBalances((v) => !v)}
              title={hideBalances ? (fr ? 'Afficher' : 'Show') : fr ? 'Masquer' : 'Hide'}
              aria-label={hideBalances ? 'Show' : 'Hide'}
            >
              {hideBalances ? <Eye size={15} /> : <EyeOff size={15} />}
            </button>
          </div>
        </div>

        <div className="mw-hero-stage">
          <div className="mh-fin-stage-lbl">
            <span>{fr ? 'Total mis de côté' : 'Total saved in pockets'}</span>
            {summary.totalTarget > 0 && (
              <span className="mw-rate-pill pos">{summary.pct}%</span>
            )}
          </div>

          {hideBalances ? (
            <h1 className="mw-hero-balance num">••••••</h1>
          ) : (() => {
            const full = formatMoney(summary.totalSaved, cur, lang);
            const m = /^(.+?)\s+([A-Z€$£]+)$/.exec(full.trim());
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
              <Sparkles size={11} />
              {goals.length}{' '}
              {fr
                ? goals.length > 1
                  ? 'pockets'
                  : 'pocket'
                : goals.length > 1
                  ? 'pockets'
                  : 'pocket'}
            </span>
            {virtualPocketsMad > 0 && (
              <span className="mw-hero-meta-chip">
                {fr
                  ? `dont ${fmtMoney(virtualPocketsMad)} en dédié`
                  : `${fmtMoney(virtualPocketsMad)} in virtual`}
              </span>
            )}
            <button
              type="button"
              className="mh-fin-pill neutral mh-res-chip-btn"
              onClick={onOpenWallet}
            >
              <Wallet size={11} />
              {fr ? 'Mon Argent' : 'My Wallet'}
            </button>
          </div>

          {/* Slim Overall Progress Bar */}
          <div className="mw-hero-flowbar" aria-hidden="true">
            {summary.totalTarget > 0 && summary.pct > 0 ? (
              <span className="mw-flow-pocket" style={{ width: `${summary.pct}%` }} />
            ) : (
              <span className="mw-flow-idle" />
            )}
          </div>
        </div>

        {/* Unified 4-Col Desktop / Symmetrical 2×2 Mobile Telemetry Strip */}
        <div className="mh-fin-kpis">
          <div className="mh-fin-kpi">
            <span className="mw-hero-kpi-lbl">{fr ? 'Objectif total' : 'Total target'}</span>
            <strong className="num">{fmtMoney(summary.totalTarget)}</strong>
            <small>{summary.activeCount} {fr ? 'en cours' : 'active'}</small>
          </div>
          <div className="mh-fin-kpi">
            <span className="mw-hero-kpi-lbl">{fr ? 'Reste' : 'Remaining'}</span>
            <strong className="num" style={{ color: '#fda4af' }}>
              {fmtMoney(summary.remaining)}
            </strong>
            <small>{summary.completedCount} {fr ? 'atteint(s)' : 'reached'}</small>
          </div>
          <div className="mh-fin-kpi">
            <span className="mw-hero-kpi-lbl">{fr ? 'Dispo comptes' : 'Accounts avail.'}</span>
            <strong className="num" style={{ color: '#6ee7b7' }}>
              {fmtMoney(availableAccountsMad)}
            </strong>
            <small>{accounts.length} {fr ? 'compte(s)' : 'account(s)'}</small>
          </div>
          <div className="mh-fin-kpi">
            <span className="mw-hero-kpi-lbl">{fr ? 'Rythme / mois' : 'Avg / month'}</span>
            <strong className="num">
              {avgMonthlySavingsMad > 0 ? `+${fmtMoney(avgMonthlySavingsMad)}` : '—'}
            </strong>
            <small>{fr ? 'Cashflow 3 mois' : '3-mo cashflow'}</small>
          </div>
        </div>

        {/* Symmetrical 3-Tile Action Dock */}
        <div className="mh-fin-actions">
          <button type="button" className="mw-act-btn expense" onClick={() => fire('create')}>
            <span className="mw-act-ico"><Plus size={16} /></span>
            <span>{fr ? 'Nouveau' : 'New pocket'}</span>
          </button>
          <button
            type="button"
            className="mw-act-btn income"
            disabled={goals.length === 0}
            onClick={() => fire('deposit')}
          >
            <span className="mw-act-ico"><ArrowDownLeft size={16} /></span>
            <span>{fr ? 'Déposer' : 'Add money'}</span>
          </button>
          <button
            type="button"
            className="mw-act-btn ghost"
            disabled={summary.totalSaved <= 0}
            onClick={() => fire('withdraw')}
          >
            <span className="mw-act-ico"><ArrowUpRight size={16} /></span>
            <span>{fr ? 'Retirer' : 'Withdraw'}</span>
          </button>
        </div>
      </section>

      {/* Revolut Floating Pill Filter Rail */}
      <nav className="mw-pill-rail" role="tablist" aria-label={fr ? 'Filtres pockets' : 'Pocket filters'}>
        {(
          [
            { id: 'all' as PocketFilterMode, label: fr ? 'Tous' : 'All', count: goals.length },
            { id: 'active' as PocketFilterMode, label: fr ? 'En cours' : 'Active', count: summary.activeCount },
            { id: 'completed' as PocketFilterMode, label: fr ? 'Atteints' : 'Reached', count: summary.completedCount },
            { id: 'synced' as PocketFilterMode, label: fr ? 'Sync compte' : 'Synced', count: summary.syncedCount },
          ] as const
        ).map((tab) => {
          const active = filter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`mw-pill-tab ${active ? 'active' : ''}`}
              onClick={() => setFilter(tab.id)}
            >
              <span>{tab.label}</span>
              <em className="mw-pill-count">{tab.count}</em>
            </button>
          );
        })}
      </nav>

      {/* Pockets Cards Grid & All Action Modals */}
      <WalletGoalsSection
        ref={sectionRef}
        goals={goals}
        accounts={accounts}
        accountBalanceMad={accountBalanceMad}
        transactions={transactions}
        avgMonthlySavingsMad={avgMonthlySavingsMad}
        cur={cur}
        lang={lang}
        hideBalances={hideBalances}
        filterMode={filter}
        hideBanner
      />

      {/* Recent Movements Across All Pockets */}
      {recentMovements.length > 0 && (
        <section className="card" style={{ overflow: 'hidden' }}>
          <div className="mh-card-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <History size={15} color="#7C3AED" />
              <strong>{fr ? 'Derniers mouvements Pockets' : 'Recent Pocket Activity'}</strong>
            </div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenWallet}>
              {fr ? 'Voir Mon Argent' : 'Open Wallet'}
            </button>
          </div>
          <div className="mw-pocket-hist-list" style={{ padding: '4px 16px 12px' }}>
            {recentMovements.map((tx) => {
              const isDeposit = tx.sourceType === 'pocket_deposit';
              const accName = accountById.get(isDeposit ? tx.accountId : tx.toAccountId || tx.accountId)?.name || '—';
              return (
                <div key={tx.id} className="mw-pocket-hist-row">
                  <span className={`mw-pocket-hist-ico ${isDeposit ? 'in' : 'out'}`}>
                    {isDeposit ? <ArrowDownLeft size={14} /> : <ArrowUpRight size={14} />}
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13.2, fontWeight: 700, color: 'var(--text-primary)' }}>
                      {tx.title}
                    </div>
                    <div style={{ fontSize: 11.6, color: 'var(--text-muted)' }}>
                      {isDeposit ? (fr ? `Depuis ${accName}` : `From ${accName}`) : fr ? `Vers ${accName}` : `To ${accName}`}
                      {' · '}
                      {formatDate(tx.date, lang)}
                    </div>
                  </div>
                  <strong className="num" style={{ fontSize: 13.5, color: isDeposit ? '#059669' : '#e00b41' }}>
                    {isDeposit ? '+' : '-'}
                    {fmtMoney(tx.amountMad)}
                  </strong>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
