import crypto from 'node:crypto';
import type { getSql } from './_db.js';

type SqlClient = ReturnType<typeof getSql>;

export interface WalletSyncResult {
  synced: boolean;
  removed?: boolean;
  reason?: 'no_account' | 'zero_amount' | 'managed_for_other';
  accountId?: string;
  accountName?: string;
  amount?: number;
  currency?: string;
  amountMad?: number;
}

export interface PayoutAccountInfo {
  id: string;
  name: string;
  currency: string;
}

const VALID_CURRENCIES = ['MAD', 'EUR', 'USD', 'GBP'] as const;

function normCurrency(raw: unknown): string {
  const s = String(raw ?? 'MAD').toUpperCase();
  return (VALID_CURRENCIES as readonly string[]).includes(s) ? s : 'MAD';
}

function makeTxId(ownerId: string): string {
  return `${ownerId.slice(0, 8)}-wtx-${crypto.randomBytes(6).toString('hex')}`;
}

function convertMadToCurrency(
  amountMad: number,
  targetCurrency: string,
  ratesObj: Record<string, unknown>
): number {
  const roundedMad = Math.round(amountMad * 100) / 100;
  if (targetCurrency === 'MAD') return roundedMad;
  const rawRate = Number(ratesObj[targetCurrency]);
  const fallback =
    targetCurrency === 'EUR'
      ? 1 / 10.85
      : targetCurrency === 'USD'
        ? 1 / 10.0
        : targetCurrency === 'GBP'
          ? 1 / 12.75
          : 1;
  const rate = Number.isFinite(rawRate) && rawRate > 0.0001 ? rawRate : fallback;
  return Math.round(roundedMad * rate * 100) / 100;
}

function isoDateOrToday(raw: unknown): string {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return raw.toISOString().slice(0, 10);
  }
  const s = String(raw ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  return new Date().toISOString().slice(0, 10);
}

export async function resolvePayoutAccount(
  sql: SqlClient,
  ownerId: string
): Promise<PayoutAccountInfo | null> {
  const rows = await sql`
    SELECT id, name, currency, type, is_payout_default
    FROM money_accounts
    WHERE owner_id = ${ownerId} AND is_archived = FALSE
    ORDER BY
      is_payout_default DESC,
      CASE
        WHEN LOWER(name) LIKE '%cih%' AND LOWER(name) LIKE '%principal%' THEN 0
        WHEN type = 'bank' THEN 1
        ELSE 2
      END ASC,
      created_at ASC
    LIMIT 1
  `;
  const r = rows[0];
  if (!r) return null;
  return {
    id: String(r.id),
    name: String(r.name),
    currency: normCurrency(r.currency),
  };
}

async function getOwnerRates(sql: SqlClient, ownerId: string): Promise<Record<string, unknown>> {
  const rows = await sql`
    SELECT exchange_rates FROM landlord_settings WHERE owner_id = ${ownerId} LIMIT 1
  `;
  const raw = rows[0]?.exchange_rates;
  return raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
}

export async function removePayoutFromWallet(
  sql: SqlClient,
  ownerId: string,
  sourceType: 'contract_payout' | 'extra_income_payout',
  sourceId: string
): Promise<boolean> {
  const deleted = await sql`
    DELETE FROM money_transactions
    WHERE owner_id = ${ownerId}
      AND source_type = ${sourceType}
      AND source_id = ${sourceId}
    RETURNING id
  `;
  return deleted.length > 0;
}

export async function syncReservationPayoutToWallet(
  sql: SqlClient,
  params: {
    ownerId: string;
    contract: Record<string, unknown>;
  }
): Promise<WalletSyncResult> {
  const { ownerId, contract } = params;
  const contractId = String(contract.id ?? '').trim();
  if (!contractId) return { synced: false, reason: 'zero_amount' };

  const isPaid = String(contract.payout_status ?? '') === 'paid';
  if (!isPaid) {
    const existing = await sql`
      SELECT a.name
      FROM money_transactions t
      LEFT JOIN money_accounts a ON a.id = t.account_id
      WHERE t.owner_id = ${ownerId}
        AND t.source_type = 'contract_payout'
        AND t.source_id = ${contractId}
      LIMIT 1
    `;
    const removed = await removePayoutFromWallet(sql, ownerId, 'contract_payout', contractId);
    return {
      synced: false,
      removed,
      accountName: existing[0]?.name ? String(existing[0].name) : undefined,
    };
  }

  const netMad = Number(contract.net_payout_mad ?? 0);
  const grossMad = Number(contract.rent_mad ?? 0);
  const fullAmountMad = Math.round((netMad > 0 ? netMad : grossMad) * 100) / 100;
  if (!Number.isFinite(fullAmountMad) || fullAmountMad <= 0) {
    return { synced: false, reason: 'zero_amount' };
  }

  let amountMad = fullAmountMad;
  const propId = String(contract.property_id ?? '').trim();
  if (propId) {
    const propRows = await sql`
      SELECT is_managed_for_other, owner_commission_pct
      FROM properties
      WHERE id = ${propId} AND owner_id = ${ownerId}
      LIMIT 1
    `;
    const prop = propRows[0];
    if (prop?.is_managed_for_other) {
      const { hostShareMad } = computeOwnerShareMad(fullAmountMad, prop.owner_commission_pct);
      if (hostShareMad <= 0) {
        return { synced: false, reason: 'managed_for_other' };
      }
      amountMad = hostShareMad;
    }
  }

  const existingRows = await sql`
    SELECT t.id, t.account_id, a.name AS account_name, a.currency AS account_currency
    FROM money_transactions t
    LEFT JOIN money_accounts a ON a.id = t.account_id
    WHERE t.owner_id = ${ownerId}
      AND t.source_type = 'contract_payout'
      AND t.source_id = ${contractId}
    LIMIT 1
  `;

  let targetAcc: PayoutAccountInfo | null = null;
  if (existingRows[0]?.account_id && existingRows[0]?.account_currency) {
    targetAcc = {
      id: String(existingRows[0].account_id),
      name: String(existingRows[0].account_name ?? ''),
      currency: normCurrency(existingRows[0].account_currency),
    };
  } else {
    targetAcc = await resolvePayoutAccount(sql, ownerId);
  }
  if (!targetAcc) {
    return { synced: false, reason: 'no_account' };
  }

  const rates = await getOwnerRates(sql, ownerId);
  const amount = convertMadToCurrency(amountMad, targetAcc.currency, rates);

  const src = String(contract.booking_source ?? 'direct');
  const sourceLabel = src === 'airbnb' ? 'Airbnb' : src === 'booking' ? 'Booking.com' : 'Direct';
  const guestName = String(contract.user_name ?? '').trim();
  const propName = String(contract.property_name ?? '').trim();
  const titleParts = [sourceLabel, guestName || propName || 'Réservation'].filter(Boolean);
  const title = titleParts.join(' · ').slice(0, 160);

  const startDate = String(contract.start_date ?? '').trim();
  const endDate = String(contract.end_date ?? '').trim();
  const stayRange = startDate && endDate ? `${startDate} → ${endDate}` : startDate;
  const notes = [propName, stayRange, `Auto-sync · ${sourceLabel}`].filter(Boolean).join(' · ').slice(0, 800);
  const paidDate = isoDateOrToday(contract.payout_paid_at);
  const month = paidDate.slice(0, 7);

  if (existingRows[0]) {
    await sql`
      UPDATE money_transactions
      SET type = 'income',
          category = 'marrakechhost',
          title = ${title},
          amount = ${amount},
          currency = ${targetAcc.currency},
          amount_mad = ${amountMad},
          status = 'completed',
          merchant = ${sourceLabel},
          notes = ${notes}
      WHERE owner_id = ${ownerId}
        AND source_type = 'contract_payout'
        AND source_id = ${contractId}
    `;
  } else {
    const newId = makeTxId(ownerId);
    await sql`
      INSERT INTO money_transactions (
        id, owner_id, type, account_id, category, title,
        amount, currency, amount_mad, status, date, month,
        merchant, notes, source_type, source_id
      )
      VALUES (
        ${newId}, ${ownerId}, 'income', ${targetAcc.id}, 'marrakechhost', ${title},
        ${amount}, ${targetAcc.currency}, ${amountMad}, 'completed', ${paidDate}, ${month},
        ${sourceLabel}, ${notes}, 'contract_payout', ${contractId}
      )
      ON CONFLICT (owner_id, source_type, source_id) WHERE source_id IS NOT NULL
      DO UPDATE SET
        amount = EXCLUDED.amount,
        currency = EXCLUDED.currency,
        amount_mad = EXCLUDED.amount_mad,
        title = EXCLUDED.title,
        merchant = EXCLUDED.merchant,
        notes = EXCLUDED.notes,
        status = 'completed'
    `;
  }

  return {
    synced: true,
    accountId: targetAcc.id,
    accountName: targetAcc.name,
    amount,
    currency: targetAcc.currency,
    amountMad,
  };
}

function extraIncomeLabel(source: string): { titlePrefix: string; merchant: string } {
  switch (source) {
    case 'airbnb_cancellation':
      return { titlePrefix: 'Annulation Airbnb', merchant: 'Airbnb' };
    case 'airbnb_adjustment':
      return { titlePrefix: 'Ajustement Airbnb', merchant: 'Airbnb' };
    case 'deposit_kept':
      return { titlePrefix: 'Caution retenue', merchant: 'MarrakechHost' };
    default:
      return { titlePrefix: 'Revenu MarrakechHost', merchant: 'MarrakechHost' };
  }
}

export async function syncExtraIncomePayoutToWallet(
  sql: SqlClient,
  params: {
    ownerId: string;
    income: Record<string, unknown>;
    propertyName?: string;
  }
): Promise<WalletSyncResult> {
  const { ownerId, income, propertyName } = params;
  const incomeId = String(income.id ?? '').trim();
  if (!incomeId) return { synced: false, reason: 'zero_amount' };

  const isPaid = String(income.payout_status ?? '') === 'paid';
  if (!isPaid) {
    const existing = await sql`
      SELECT a.name
      FROM money_transactions t
      LEFT JOIN money_accounts a ON a.id = t.account_id
      WHERE t.owner_id = ${ownerId}
        AND t.source_type = 'extra_income_payout'
        AND t.source_id = ${incomeId}
      LIMIT 1
    `;
    const removed = await removePayoutFromWallet(sql, ownerId, 'extra_income_payout', incomeId);
    return {
      synced: false,
      removed,
      accountName: existing[0]?.name ? String(existing[0].name) : undefined,
    };
  }

  const amountMad = Math.round(Number(income.amount_mad ?? 0) * 100) / 100;
  if (!Number.isFinite(amountMad) || amountMad <= 0) {
    return { synced: false, reason: 'zero_amount' };
  }

  const existingRows = await sql`
    SELECT t.id, t.account_id, a.name AS account_name, a.currency AS account_currency
    FROM money_transactions t
    LEFT JOIN money_accounts a ON a.id = t.account_id
    WHERE t.owner_id = ${ownerId}
      AND t.source_type = 'extra_income_payout'
      AND t.source_id = ${incomeId}
    LIMIT 1
  `;

  let targetAcc: PayoutAccountInfo | null = null;
  if (existingRows[0]?.account_id && existingRows[0]?.account_currency) {
    targetAcc = {
      id: String(existingRows[0].account_id),
      name: String(existingRows[0].account_name ?? ''),
      currency: normCurrency(existingRows[0].account_currency),
    };
  } else {
    targetAcc = await resolvePayoutAccount(sql, ownerId);
  }
  if (!targetAcc) {
    return { synced: false, reason: 'no_account' };
  }

  const rates = await getOwnerRates(sql, ownerId);
  const amount = convertMadToCurrency(amountMad, targetAcc.currency, rates);

  const src = String(income.source ?? 'airbnb_cancellation');
  const { titlePrefix, merchant } = extraIncomeLabel(src);
  const guestName = String(income.guest_name ?? '').trim();
  const title = (guestName ? `${titlePrefix} · ${guestName}` : titlePrefix).slice(0, 160);
  const ref = String(income.reference ?? '').trim();
  const notes = [propertyName, ref, String(income.notes ?? '').trim(), `Auto-sync · ${merchant}`]
    .filter(Boolean)
    .join(' · ')
    .slice(0, 800);

  const paidDate = income.payout_paid_at
    ? isoDateOrToday(income.payout_paid_at)
    : isoDateOrToday(income.date);
  const month = paidDate.slice(0, 7);

  if (existingRows[0]) {
    await sql`
      UPDATE money_transactions
      SET type = 'income',
          category = 'marrakechhost',
          title = ${title},
          amount = ${amount},
          currency = ${targetAcc.currency},
          amount_mad = ${amountMad},
          status = 'completed',
          merchant = ${merchant},
          notes = ${notes}
      WHERE owner_id = ${ownerId}
        AND source_type = 'extra_income_payout'
        AND source_id = ${incomeId}
    `;
  } else {
    const newId = makeTxId(ownerId);
    await sql`
      INSERT INTO money_transactions (
        id, owner_id, type, account_id, category, title,
        amount, currency, amount_mad, status, date, month,
        merchant, notes, source_type, source_id
      )
      VALUES (
        ${newId}, ${ownerId}, 'income', ${targetAcc.id}, 'marrakechhost', ${title},
        ${amount}, ${targetAcc.currency}, ${amountMad}, 'completed', ${paidDate}, ${month},
        ${merchant}, ${notes}, 'extra_income_payout', ${incomeId}
      )
      ON CONFLICT (owner_id, source_type, source_id) WHERE source_id IS NOT NULL
      DO UPDATE SET
        amount = EXCLUDED.amount,
        currency = EXCLUDED.currency,
        amount_mad = EXCLUDED.amount_mad,
        title = EXCLUDED.title,
        merchant = EXCLUDED.merchant,
        notes = EXCLUDED.notes,
        status = 'completed'
    `;
  }

  return {
    synced: true,
    accountId: targetAcc.id,
    accountName: targetAcc.name,
    amount,
    currency: targetAcc.currency,
    amountMad,
  };
}

export function computeOwnerShareMad(
  amountMad: number,
  commissionPctRaw: unknown
): { ownerShareMad: number; hostShareMad: number; commissionPct: number } {
  const amt = Math.max(0, Number(amountMad) || 0);
  const rawPct = Number(commissionPctRaw ?? 0);
  const commissionPct = Number.isFinite(rawPct) ? Math.max(0, Math.min(100, rawPct)) : 0;
  const hostShareMad = Math.round(amt * (commissionPct / 100) * 100) / 100;
  const ownerShareMad = Math.round((amt - hostShareMad) * 100) / 100;
  return { ownerShareMad, hostShareMad, commissionPct };
}

export async function removeOwnerSettlementFromWallet(
  sql: SqlClient,
  ownerId: string,
  sourceType: 'owner_settlement_contract' | 'owner_settlement_income',
  sourceId: string
): Promise<boolean> {
  const deleted = await sql`
    DELETE FROM money_transactions
    WHERE owner_id = ${ownerId}
      AND source_type = ${sourceType}
      AND source_id = ${sourceId}
    RETURNING id
  `;
  return deleted.length > 0;
}

export async function syncOwnerSettlementToWallet(
  sql: SqlClient,
  params: {
    ownerId: string;
    sourceType: 'owner_settlement_contract' | 'owner_settlement_income';
    sourceId: string;
    settled: boolean;
    amountMad: number;
    ownerLabel: string;
    guestName?: string;
    propertyName?: string;
    accountId?: string;
    settledAt?: unknown;
  }
): Promise<WalletSyncResult> {
  const {
    ownerId,
    sourceType,
    sourceId,
    settled,
    ownerLabel,
    guestName,
    propertyName,
    accountId,
    settledAt,
  } = params;
  if (!sourceId) return { synced: false, reason: 'zero_amount' };

  if (!settled) {
    const existing = await sql`
      SELECT a.name
      FROM money_transactions t
      LEFT JOIN money_accounts a ON a.id = t.account_id
      WHERE t.owner_id = ${ownerId}
        AND t.source_type = ${sourceType}
        AND t.source_id = ${sourceId}
      LIMIT 1
    `;
    const removed = await removeOwnerSettlementFromWallet(sql, ownerId, sourceType, sourceId);
    return {
      synced: false,
      removed,
      accountName: existing[0]?.name ? String(existing[0].name) : undefined,
    };
  }

  if (sourceType === 'owner_settlement_contract') {
    return { synced: false, reason: 'managed_for_other' };
  }

  const amountMad = Math.round(Math.max(0, Number(params.amountMad) || 0) * 100) / 100;
  if (!Number.isFinite(amountMad) || amountMad <= 0) {
    return { synced: false, reason: 'zero_amount' };
  }

  let targetAcc: PayoutAccountInfo | null = null;
  if (accountId) {
    const accRows = await sql`
      SELECT id, name, currency FROM money_accounts
      WHERE id = ${accountId} AND owner_id = ${ownerId} AND is_archived = FALSE
      LIMIT 1
    `;
    if (accRows[0]) {
      targetAcc = {
        id: String(accRows[0].id),
        name: String(accRows[0].name),
        currency: normCurrency(accRows[0].currency),
      };
    }
  }
  if (!targetAcc) {
    const existingRows = await sql`
      SELECT t.account_id, a.name AS account_name, a.currency AS account_currency
      FROM money_transactions t
      LEFT JOIN money_accounts a ON a.id = t.account_id
      WHERE t.owner_id = ${ownerId}
        AND t.source_type = ${sourceType}
        AND t.source_id = ${sourceId}
      LIMIT 1
    `;
    if (existingRows[0]?.account_id && existingRows[0]?.account_currency) {
      targetAcc = {
        id: String(existingRows[0].account_id),
        name: String(existingRows[0].account_name ?? ''),
        currency: normCurrency(existingRows[0].account_currency),
      };
    }
  }
  if (!targetAcc) {
    targetAcc = await resolvePayoutAccount(sql, ownerId);
  }
  if (!targetAcc) {
    return { synced: false, reason: 'no_account' };
  }

  const rates = await getOwnerRates(sql, ownerId);
  const amount = convertMadToCurrency(amountMad, targetAcc.currency, rates);

  const label = (ownerLabel || 'Propriétaire').trim();
  const titleParts = [`Reversement ${label}`, (guestName || '').trim()].filter(Boolean);
  const title = titleParts.join(' · ').slice(0, 160);
  const notes = [
    (propertyName || '').trim(),
    'Remboursement reversé',
    `Auto-sync · ${label}`,
  ]
    .filter(Boolean)
    .join(' · ')
    .slice(0, 800);
  const settledDate = isoDateOrToday(settledAt);
  const month = settledDate.slice(0, 7);

  const existing = await sql`
    SELECT id FROM money_transactions
    WHERE owner_id = ${ownerId} AND source_type = ${sourceType} AND source_id = ${sourceId}
    LIMIT 1
  `;

  if (existing[0]) {
    await sql`
      UPDATE money_transactions
      SET type = 'expense',
          account_id = ${targetAcc.id},
          category = 'family',
          title = ${title},
          amount = ${amount},
          currency = ${targetAcc.currency},
          amount_mad = ${amountMad},
          status = 'completed',
          merchant = ${label},
          notes = ${notes}
      WHERE owner_id = ${ownerId}
        AND source_type = ${sourceType}
        AND source_id = ${sourceId}
    `;
  } else {
    const newId = makeTxId(ownerId);
    await sql`
      INSERT INTO money_transactions (
        id, owner_id, type, account_id, category, title,
        amount, currency, amount_mad, status, date, month,
        merchant, notes, source_type, source_id
      )
      VALUES (
        ${newId}, ${ownerId}, 'expense', ${targetAcc.id}, 'family', ${title},
        ${amount}, ${targetAcc.currency}, ${amountMad}, 'completed', ${settledDate}, ${month},
        ${label}, ${notes}, ${sourceType}, ${sourceId}
      )
      ON CONFLICT (owner_id, source_type, source_id) WHERE source_id IS NOT NULL
      DO UPDATE SET
        account_id = EXCLUDED.account_id,
        amount = EXCLUDED.amount,
        currency = EXCLUDED.currency,
        amount_mad = EXCLUDED.amount_mad,
        title = EXCLUDED.title,
        merchant = EXCLUDED.merchant,
        notes = EXCLUDED.notes,
        status = 'completed'
    `;
  }

  return {
    synced: true,
    accountId: targetAcc.id,
    accountName: targetAcc.name,
    amount,
    currency: targetAcc.currency,
    amountMad,
  };
}

export async function removeOwnerTransferFromWallet(
  sql: SqlClient,
  ownerId: string,
  transferId: string
): Promise<{ removed: boolean; accountName?: string }> {
  const existing = await sql`
    SELECT a.name
    FROM money_transactions t
    LEFT JOIN money_accounts a ON a.id = t.account_id
    WHERE t.owner_id = ${ownerId}
      AND t.source_type = 'owner_transfer'
      AND t.source_id = ${transferId}
    LIMIT 1
  `;
  const deleted = await sql`
    DELETE FROM money_transactions
    WHERE owner_id = ${ownerId}
      AND source_type = 'owner_transfer'
      AND source_id = ${transferId}
    RETURNING id
  `;
  return {
    removed: deleted.length > 0,
    accountName: existing[0]?.name ? String(existing[0].name) : undefined,
  };
}

export async function syncOwnerTransferToWallet(
  sql: SqlClient,
  params: {
    ownerId: string;
    transferId: string;
    amountMad: number;
    ownerLabel: string;
    propertyId?: string;
    propertyName?: string;
    guestName?: string;
    accountId?: string | null;
    isExternal: boolean;
    transferDate: string;
    notes?: string;
  }
): Promise<WalletSyncResult & { direction?: 'out'; isExternal?: boolean }> {
  const {
    ownerId,
    transferId,
    ownerLabel,
    propertyId,
    propertyName,
    guestName,
    accountId,
    isExternal,
    transferDate,
    notes,
  } = params;
  if (isExternal || !transferId) {
    await removeOwnerTransferFromWallet(sql, ownerId, transferId);
    return { synced: false, isExternal: true };
  }
  if (propertyId) {
    const propRows = await sql`
      SELECT is_managed_for_other, owner_commission_pct
      FROM properties
      WHERE id = ${propertyId} AND owner_id = ${ownerId}
      LIMIT 1
    `;
    const prop = propRows[0];
    if (prop?.is_managed_for_other && Number(prop.owner_commission_pct ?? 0) <= 0) {
      return { synced: false, reason: 'managed_for_other' };
    }
  }
  const amountMad = Math.round(Math.max(0, Number(params.amountMad) || 0) * 100) / 100;
  if (!Number.isFinite(amountMad) || amountMad <= 0) {
    return { synced: false, reason: 'zero_amount' };
  }

  let targetAcc: PayoutAccountInfo | null = null;
  if (accountId) {
    const accRows = await sql`
      SELECT id, name, currency FROM money_accounts
      WHERE id = ${accountId} AND owner_id = ${ownerId} AND is_archived = FALSE
      LIMIT 1
    `;
    if (accRows[0]) {
      targetAcc = {
        id: String(accRows[0].id),
        name: String(accRows[0].name),
        currency: normCurrency(accRows[0].currency),
      };
    }
  }
  if (!targetAcc) {
    targetAcc = await resolvePayoutAccount(sql, ownerId);
  }
  if (!targetAcc) {
    return { synced: false, reason: 'no_account' };
  }

  const rates = await getOwnerRates(sql, ownerId);
  const amount = convertMadToCurrency(amountMad, targetAcc.currency, rates);
  const label = (ownerLabel || 'Propriétaire').trim();
  const titleParts = [`Reversement ${label}`, (guestName || '').trim()].filter(Boolean);
  const title = titleParts.join(' · ').slice(0, 160);
  const noteText = [
    (propertyName || '').trim(),
    (notes || '').trim(),
    `Auto-sync · ${label}`,
  ]
    .filter(Boolean)
    .join(' · ')
    .slice(0, 800);
  const date = isoDateOrToday(transferDate);
  const month = date.slice(0, 7);
  const newId = makeTxId(ownerId);

  await sql`
    INSERT INTO money_transactions (
      id, owner_id, type, account_id, category, title,
      amount, currency, amount_mad, status, date, month,
      merchant, notes, source_type, source_id
    )
    VALUES (
      ${newId}, ${ownerId}, 'expense', ${targetAcc.id}, 'family', ${title},
      ${amount}, ${targetAcc.currency}, ${amountMad}, 'completed', ${date}, ${month},
      ${label}, ${noteText}, 'owner_transfer', ${transferId}
    )
    ON CONFLICT (owner_id, source_type, source_id) WHERE source_id IS NOT NULL
    DO UPDATE SET
      account_id = EXCLUDED.account_id,
      amount = EXCLUDED.amount,
      currency = EXCLUDED.currency,
      amount_mad = EXCLUDED.amount_mad,
      title = EXCLUDED.title,
      merchant = EXCLUDED.merchant,
      notes = EXCLUDED.notes,
      date = EXCLUDED.date,
      month = EXCLUDED.month,
      status = 'completed'
  `;

  return {
    synced: true,
    direction: 'out',
    accountId: targetAcc.id,
    accountName: targetAcc.name,
    amount,
    currency: targetAcc.currency,
    amountMad,
  };
}


