import type { Currency, MoneyAccount, MoneyGoal, MoneyTransaction } from '../types';

export function convertBetweenCurrencies(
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

export interface AccountStatEntry {
  completedBalance: number;
  pendingDelta: number;
  inMad: number;
  outMad: number;
  inNative: number;
  outNative: number;
  transferNetNative: number;
  txCount: number;
}

/**
 * Single source of truth for wallet account balances across Mon Argent & Pockets.
 *
 * Pocket accounting rules (Revolut-style, zero double-counting):
 * - Virtual pocket deposit: type='transfer', sourceType='pocket_deposit', toAccountId=null
 *   -> subtracts from source account; adds to virtual pocket balance.
 * - Virtual pocket withdraw: type='transfer', sourceType='pocket_withdraw', toAccountId=null
 *   -> adds back to destination `accountId` (never treated as income/expense!).
 * - Bank-synced pocket deposit/withdraw: normal transfer between `accountId` and `toAccountId`.
 */
export function computeAccountStats(
  accounts: MoneyAccount[],
  transactions: MoneyTransaction[],
  rates: Record<Currency, number>
): Map<string, AccountStatEntry> {
  const accountById = new Map(accounts.map((a) => [a.id, a]));
  const map = new Map<string, AccountStatEntry>();

  for (const a of accounts) {
    map.set(a.id, {
      completedBalance: Number(a.initialBalance) || 0,
      pendingDelta: 0,
      inMad: 0,
      outMad: 0,
      inNative: 0,
      outNative: 0,
      transferNetNative: 0,
      txCount: 0,
    });
  }

  for (const tx of transactions) {
    const srcAcc = accountById.get(tx.accountId);
    const srcStat = map.get(tx.accountId);
    const amt = Number(tx.amount) || 0;
    const amtMad = Number(tx.amountMad) || convertBetweenCurrencies(amt, tx.currency, 'MAD', rates);
    const isVirtualInflow =
      (tx.sourceType === 'pocket_withdraw' || tx.sourceType === 'investment_in') && !tx.toAccountId;

    if (srcStat) {
      srcStat.txCount += 1;
      if (tx.type === 'income') {
        if (tx.status === 'completed') {
          srcStat.completedBalance += amt;
          srcStat.inNative += amt;
        } else {
          srcStat.pendingDelta += amt;
        }
        srcStat.inMad += amtMad;
      } else if (tx.type === 'expense') {
        if (tx.status === 'completed') {
          srcStat.completedBalance -= amt;
          srcStat.outNative += amt;
        } else {
          srcStat.pendingDelta -= amt;
        }
        srcStat.outMad += amtMad;
      } else if (tx.type === 'transfer') {
        if (isVirtualInflow) {
          if (tx.status === 'completed') {
            srcStat.completedBalance += amt;
            srcStat.transferNetNative += amt;
          } else {
            srcStat.pendingDelta += amt;
          }
        } else {
          if (tx.status === 'completed') {
            srcStat.completedBalance -= amt;
            srcStat.transferNetNative -= amt;
          } else {
            srcStat.pendingDelta -= amt;
          }
        }
      }
    }

    if (tx.type === 'transfer' && tx.toAccountId) {
      const dstAcc = accountById.get(tx.toAccountId);
      const dstStat = map.get(tx.toAccountId);
      if (dstAcc && dstStat) {
        dstStat.txCount += 1;
        const credited =
          srcAcc && srcAcc.currency === dstAcc.currency
            ? amt
            : convertBetweenCurrencies(amtMad, 'MAD', dstAcc.currency, rates);
        if (tx.status === 'completed') {
          dstStat.completedBalance += credited;
          dstStat.transferNetNative += credited;
        } else {
          dstStat.pendingDelta += credited;
        }
      }
    }
  }

  return map;
}

export function computeAccountBalancesMad(
  accounts: MoneyAccount[],
  accountStats: Map<string, AccountStatEntry>,
  rates: Record<Currency, number>
): Map<string, number> {
  const map = new Map<string, number>();
  for (const acc of accounts) {
    const st = accountStats.get(acc.id);
    const nativeBal = st ? st.completedBalance : acc.initialBalance;
    map.set(acc.id, Math.round(convertBetweenCurrencies(nativeBal, acc.currency, 'MAD', rates) * 100) / 100);
  }
  return map;
}

export function computeVirtualPocketsTotalMad(goals: MoneyGoal[]): number {
  const sum = goals.reduce((acc, g) => {
    if (g.syncWithAccount) return acc;
    return acc + Math.max(0, Number(g.currentAmountMad) || 0);
  }, 0);
  return Math.round(sum * 100) / 100;
}

/**
 * Net capital currently deployed into working-capital / exchange-office investments
 * (tagged as virtual transfers `investment_out` minus `investment_in`), clamped at >= 0.
 * Never counted as expenses or income in Mon Argent cashflow/budgets.
 */
export function computeInvestedCapitalMad(transactions: MoneyTransaction[]): number {
  let outMad = 0;
  let inMad = 0;
  for (const tx of transactions) {
    if (tx.type !== 'transfer' || tx.status !== 'completed') continue;
    const amt = Number(tx.amountMad) || 0;
    if (tx.sourceType === 'investment_out') outMad += amt;
    else if (tx.sourceType === 'investment_in') inMad += amt;
  }
  return Math.round(Math.max(0, outMad - inMad) * 100) / 100;
}

export function isPocketTransactionForGoal(tx: MoneyTransaction, goalId: string): boolean {
  if (tx.sourceType !== 'pocket_deposit' && tx.sourceType !== 'pocket_withdraw') return false;
  if (!tx.sourceId) return false;
  return tx.sourceId === goalId || tx.sourceId.startsWith(`${goalId}:`);
}
