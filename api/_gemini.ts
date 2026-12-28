import type { getSql } from './_db.js';
import { sanitizeText } from './_security.js';

export interface GeminiChatMessage {
  role: 'user' | 'model';
  text: string;
}

export interface ProposedWalletTx {
  kind: 'wallet.tx';
  type: 'income' | 'expense' | 'transfer';
  amount: number;
  accountId: string;
  accountName: string;
  toAccountId?: string | null;
  toAccountName?: string | null;
  category: string;
  title: string;
  merchant?: string;
  date: string;
  status: 'completed' | 'pending';
  notes?: string;
}

export interface GeminiChatResult {
  ok: true;
  reply: string;
  model: string;
  proposedAction?: ProposedWalletTx | null;
}

export interface GeminiChatError {
  ok: false;
  code: 'not_configured' | 'invalid_key' | 'rate_limited' | 'provider_error' | 'timeout' | 'bad_request';
  message: string;
}

const VALID_WALLET_TYPES = ['income', 'expense', 'transfer'] as const;
const VALID_WALLET_CATEGORIES = [
  'housing', 'groceries', 'dining', 'transport', 'bills', 'shopping', 'health',
  'subscriptions', 'taxes', 'family', 'travel', 'business', 'marrakechhost',
  'salary', 'freelance', 'refund', 'investment', 'gift', 'transfer', 'other',
] as const;

const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const FALLBACK_MODEL = 'gemini-3.8-flash';
const REQUEST_TIMEOUT_MS = 28_000;

export function isGeminiConfigured(): boolean {
  return Boolean((process.env.GEMINI_API_KEY || '').trim());
}

export function getGeminiModel(): string {
  const configured = (process.env.GEMINI_MODEL || '').trim();
  return configured || DEFAULT_MODEL;
}

interface PortfolioContextBundle {
  systemInstruction: string;
  activeAccounts: Array<{ id: string; name: string; currency: string }>;
}

async function buildPortfolioContext(
  sql: ReturnType<typeof getSql>,
  ownerId: string,
  language: 'fr' | 'en'
): Promise<PortfolioContextBundle> {
  const [
    landlordRows,
    propRows,
    contractRows,
    expenseRows,
    maintRows,
    resRows,
    extraIncomeRows,
    walletAccRows,
    walletTxRows,
    walletBudgetRows,
    walletBillRows,
    walletGoalRows,
  ] = await Promise.all([
    sql`SELECT name, company, city, currency FROM landlord_settings WHERE owner_id = ${ownerId} LIMIT 1`,
    sql`
      SELECT id, name, type, status, city, neighborhood, nightly_rate_mad, max_guests, rooms, beds, bathrooms,
             surface_sqm, base_rent_mad, airbnb_url, airbnb_price_source, airbnb_last_synced_at
      FROM properties
      WHERE owner_id = ${ownerId}
      ORDER BY created_at DESC
      LIMIT 40
    `,
    sql`
      SELECT property_name, user_name, start_date, end_date, rent_mad, booking_source,
             platform_fee_mad, net_payout_mad, payout_status, status, guests_count, children_count, kyc_status
      FROM client_contracts
      ORDER BY sent_at DESC
      LIMIT 60
    `,
    sql`
      SELECT property_id, title, category, amount_mad, date, vendor
      FROM expenses
      WHERE owner_id = ${ownerId}
      ORDER BY date DESC
      LIMIT 50
    `,
    sql`
      SELECT property_id, title, category, priority, status, cost_mad, scheduled_date
      FROM maintenance_tickets
      WHERE owner_id = ${ownerId}
      ORDER BY reported_date DESC
      LIMIT 30
    `,
    sql`
      SELECT property_name, user_name, check_in, check_out, guests, amount_mad, status
      FROM client_reservations
      ORDER BY created_at DESC
      LIMIT 30
    `,
    sql`
      SELECT property_id, guest_name, source, amount_mad, payout_status, date, reference, notes
      FROM extra_incomes
      WHERE owner_id = ${ownerId}
      ORDER BY date DESC
      LIMIT 50
    `.catch(() => []),
    sql`
      SELECT id, name, type, currency, initial_balance, is_archived, is_payout_default
      FROM money_accounts
      WHERE owner_id = ${ownerId}
      ORDER BY is_archived ASC, is_payout_default DESC, created_at ASC
      LIMIT 30
    `.catch(() => []),
    sql`
      SELECT type, account_id, to_account_id, category, title, amount, currency, amount_mad, status, date, month, merchant
      FROM money_transactions
      WHERE owner_id = ${ownerId}
      ORDER BY date DESC, created_at DESC
      LIMIT 120
    `.catch(() => []),
    sql`
      SELECT category, monthly_limit_mad
      FROM money_budgets
      WHERE owner_id = ${ownerId}
    `.catch(() => []),
    sql`
      SELECT name, category, amount_mad, frequency, next_due_date, is_active, last_paid_month
      FROM money_recurring_bills
      WHERE owner_id = ${ownerId}
      ORDER BY is_active DESC, next_due_date ASC
      LIMIT 40
    `.catch(() => []),
    sql`
      SELECT name, target_amount_mad, current_amount_mad, linked_account_id, sync_with_account, target_date, is_completed
      FROM money_goals
      WHERE owner_id = ${ownerId}
      ORDER BY is_completed ASC, created_at ASC
      LIMIT 25
    `.catch(() => []),
  ]);

  const landlord = (landlordRows[0] ?? {}) as Record<string, unknown>;
  const propNameById = new Map<string, string>();
  for (const p of propRows as Array<Record<string, unknown>>) {
    propNameById.set(String(p.id), String(p.name ?? ''));
  }

  const getContractPayoutStatus = (c: Record<string, unknown>): 'pending' | 'paid' => {
    if (c.payout_status === 'paid') return 'paid';
    if (c.payout_status === 'pending') return 'pending';
    return String(c.booking_source) === 'airbnb' ? 'pending' : 'paid';
  };
  const getContractNet = (c: Record<string, unknown>): number => {
    if (String(c.booking_source) === 'airbnb') {
      const net = Number(c.net_payout_mad);
      if (Number.isFinite(net) && net > 0) return net;
      return Math.max(0, (Number(c.rent_mad) || 0) - (Number(c.platform_fee_mad) || 0));
    }
    return Number(c.rent_mad) || 0;
  };

  const signedContracts = (contractRows as Array<Record<string, unknown>>).filter(
    (c) => String(c.status) === 'signed'
  );
  const totalGrossMad = signedContracts.reduce((sum, c) => sum + (Number(c.rent_mad) || 0), 0);
  const totalFeesMad = signedContracts.reduce(
    (sum, c) => sum + (String(c.booking_source) === 'airbnb' ? Number(c.platform_fee_mad) || 0 : 0),
    0
  );
  const totalContractNetMad = signedContracts.reduce((sum, c) => sum + getContractNet(c), 0);
  const totalContractPendingMad = signedContracts.reduce(
    (sum, c) => sum + (getContractPayoutStatus(c) === 'pending' ? getContractNet(c) : 0),
    0
  );
  const totalExtraIncomeMad = (extraIncomeRows as Array<Record<string, unknown>>).reduce(
    (sum, x) => sum + (Number(x.amount_mad) || 0),
    0
  );
  const totalExtraPendingMad = (extraIncomeRows as Array<Record<string, unknown>>).reduce(
    (sum, x) => sum + (String(x.payout_status) === 'paid' ? 0 : Number(x.amount_mad) || 0),
    0
  );
  const totalNetMad = totalContractNetMad + totalExtraIncomeMad;
  const totalPendingMad = totalContractPendingMad + totalExtraPendingMad;
  const totalReceivedMad = Math.max(0, totalNetMad - totalPendingMad);
  const totalExpensesMad = (expenseRows as Array<Record<string, unknown>>).reduce(
    (sum, e) => sum + (Number(e.amount_mad) || 0),
    0
  );

  // Personal Wallet snapshot (no account digits / card numbers ever sent)
  const wAccs = (walletAccRows as Array<Record<string, unknown>>).filter((a) => !a.is_archived);
  const wTxs = walletTxRows as Array<Record<string, unknown>>;
  const accBalMap = new Map<string, number>();
  for (const a of wAccs) {
    accBalMap.set(String(a.id), Number(a.initial_balance || 0));
  }
  const currentMonth = new Date().toISOString().slice(0, 7);
  let walletMonthIncomeMad = 0;
  let walletMonthExpenseMad = 0;
  const walletCatSpend = new Map<string, number>();
  for (const tx of wTxs) {
    const amt = Number(tx.amount || 0);
    const amtMad = Number(tx.amount_mad || amt);
    if (String(tx.status) === 'completed') {
      const srcId = String(tx.account_id);
      if (tx.type === 'income' && accBalMap.has(srcId)) accBalMap.set(srcId, (accBalMap.get(srcId) || 0) + amt);
      if (tx.type === 'expense' && accBalMap.has(srcId)) accBalMap.set(srcId, (accBalMap.get(srcId) || 0) - amt);
      if (tx.type === 'transfer') {
        if (accBalMap.has(srcId)) accBalMap.set(srcId, (accBalMap.get(srcId) || 0) - amt);
        const dstId = String(tx.to_account_id || '');
        if (dstId && accBalMap.has(dstId)) accBalMap.set(dstId, (accBalMap.get(dstId) || 0) + amt);
      }
    }
    if (String(tx.month) === currentMonth) {
      if (tx.type === 'income') walletMonthIncomeMad += amtMad;
      if (tx.type === 'expense') {
        walletMonthExpenseMad += amtMad;
        const cat = String(tx.category || 'other');
        walletCatSpend.set(cat, (walletCatSpend.get(cat) || 0) + amtMad);
      }
    }
  }
  const walletAccountsSummary = wAccs.map(
    (a) =>
      `- ${String(a.name)} (${String(a.type)}, ${String(a.currency)}${a.is_payout_default ? ', DEFAULT PAYOUT ACCOUNT for Airbnb & reservation payouts' : ''}): ${Math.round((accBalMap.get(String(a.id)) || 0) * 100) / 100} ${String(a.currency)}`
  );
  const walletTopCats = [...walletCatSpend.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([cat, amt]) => `- ${cat}: ${Math.round(amt * 100) / 100} MAD`);
  const walletBudgetsSummary = (walletBudgetRows as Array<Record<string, unknown>>).map(
    (b) => `- ${String(b.category)}: limit ${Number(b.monthly_limit_mad || 0)} MAD/mo (spent ${Math.round((walletCatSpend.get(String(b.category)) || 0) * 100) / 100} MAD)`
  );
  const walletBillsSummary = (walletBillRows as Array<Record<string, unknown>>).map(
    (b) =>
      `- ${String(b.name)} | ${String(b.category)} | ${Number(b.amount_mad || 0)} MAD (${String(b.frequency)}) | next_due=${String(b.next_due_date)} | active=${b.is_active ? 'yes' : 'no'}`
  );
  const walletGoalsSummary = (walletGoalRows as Array<Record<string, unknown>>).map((g) => {
    const saved =
      g.sync_with_account && g.linked_account_id && accBalMap.has(String(g.linked_account_id))
        ? Math.round((accBalMap.get(String(g.linked_account_id)) || 0) * 100) / 100
        : Number(g.current_amount_mad || 0);
    return `- ${String(g.name)} | saved=${saved} MAD / target=${Number(g.target_amount_mad || 0)} MAD${g.target_date ? ` | deadline=${String(g.target_date)}` : ''}${g.is_completed ? ' | COMPLETED' : ''}`;
  });
  const activeAccounts = wAccs.map((a) => ({
    id: String(a.id),
    name: String(a.name),
    currency: String(a.currency || 'MAD'),
  }));
  const accountLookupBlock = activeAccounts.map((a) => `- id="${a.id}" name="${a.name}" (${a.currency})`);

  // Privacy-by-design: NO emails, NO phone numbers, NO CIN/passport numbers, NO ID docs, NO card digits or signatures are ever sent to Gemini.
  const propertiesSummary = (propRows as Array<Record<string, unknown>>).map((p) => {
    const syncInfo = p.airbnb_price_source ? ` | Airbnb sync: ${String(p.airbnb_price_source)}` : '';
    return `- ${String(p.name)} | type=${String(p.type)} | status=${String(p.status)} | ${String(p.neighborhood || '')}, ${String(p.city)} | ${Number(p.nightly_rate_mad || 0)} MAD/nuit | max ${Number(p.max_guests || 0)} pers. | ${Number(p.rooms || 0)} ch, ${Number(p.beds || 0)} lits, ${Number(p.bathrooms || 0)} sdb${p.airbnb_url ? ' | lié Airbnb' : ''}${syncInfo}`;
  });

  const contractsSummary = (contractRows as Array<Record<string, unknown>>).slice(0, 35).map((c) => {
    const gross = Number(c.rent_mad || 0);
    const fee = Number(c.platform_fee_mad || 0);
    const net = getContractNet(c);
    const payout = getContractPayoutStatus(c);
    return `- ${String(c.user_name || 'Guest')} @ ${String(c.property_name || '')} | ${String(c.start_date)} → ${String(c.end_date)} | ${String(c.status)} | payout=${payout} | KYC=${String(c.kyc_status || 'none')} | ${String(c.booking_source || 'direct')} | brut=${gross} MAD, frais=${fee} MAD, net=${net} MAD | ${Number(c.guests_count || 1)} voyageurs (${Number(c.children_count || 0)} enfants <18)`;
  });

  const extraIncomeSummary = (extraIncomeRows as Array<Record<string, unknown>>).slice(0, 20).map((x) => {
    const pName = propNameById.get(String(x.property_id)) || 'Général';
    const payout = String(x.payout_status) === 'paid' ? 'paid' : 'pending';
    return `- ${String(x.date)} | ${pName} | ${String(x.source)} | ${String(x.guest_name || 'Client')} | +${Number(x.amount_mad || 0)} MAD | payout=${payout}${x.reference ? ` (ref ${String(x.reference)})` : ''}`;
  });

  const expensesSummary = (expenseRows as Array<Record<string, unknown>>).slice(0, 25).map((e) => {
    const pName = propNameById.get(String(e.property_id)) || 'Général';
    return `- ${String(e.date)} | ${pName} | ${String(e.category)} | ${String(e.title)} | ${Number(e.amount_mad || 0)} MAD${e.vendor ? ` (${String(e.vendor)})` : ''}`;
  });

  const maintSummary = (maintRows as Array<Record<string, unknown>>).slice(0, 20).map((m) => {
    const pName = propNameById.get(String(m.property_id)) || 'Général';
    return `- ${pName} | ${String(m.title)} | priorité=${String(m.priority)} | statut=${String(m.status)} | coût=${Number(m.cost_mad || 0)} MAD`;
  });

  const resSummary = (resRows as Array<Record<string, unknown>>).slice(0, 15).map((r) => {
    return `- ${String(r.user_name || 'Client')} @ ${String(r.property_name || '')} | ${String(r.check_in)} → ${String(r.check_out)} | ${String(r.status)} | ${Number(r.guests || 1)} pers. | ${Number(r.amount_mad || 0)} MAD`;
  });

  const today = new Date().toISOString().slice(0, 10);
  const systemInstruction = [
    `You are MarrakechHost AI, an expert executive hospitality CFO assistant for a short-term rental host in Marrakech, Morocco.`,
    `Today's date (UTC): ${today}.`,
    `Host brand: ${String(landlord.company || 'MarrakechHost')} (${String(landlord.name || 'Host')}), City: ${String(landlord.city || 'Marrakech')}, Default display currency: ${String(landlord.currency || 'MAD')}.`,
    `Always reply in the user's language (default: ${language === 'fr' ? 'French' : 'English'}). Be sharp, concise, practical, and well-formatted with Markdown (headings, bullet lists, bold numbers, compact tables when helpful).`,
    `Airbnb Morocco host-only fee formula used by MarrakechHost: 15.5% + 20% VAT on the fee = 18.6% effective fee deducted from guest total.`,
    `Privacy rule: you do NOT have access to guest CIN/passport photos, raw ID numbers, card/account numbers, emails, or phone numbers (protected under Moroccan Law 09-08). Never invent missing data.`,
    `Contract rule: dates in our calendar use Airbnb-style inclusive nights in the UI, stored in the database as start_date (check-in) and end_date (check-out morning, exclusive).`,
    ``,
    `=== NATURAL-LANGUAGE TRANSACTION LOGGING ===`,
    `If the user clearly wants to log/record a personal expense, income, or internal transfer (e.g. "j'ai payé 180 DH café avec CIH", "virement 2000 DH de principal vers épargne", "reçu 500 DH freelance"), briefly summarize what you prepared and ask them to confirm via the card below, then append EXACTLY ONE fenced block at the VERY END of your reply:`,
    '```mh_action',
    `{"kind":"wallet.tx","type":"expense|income|transfer","amount":180,"accountId":"EXACT_ID_FROM_LIST","toAccountId":"","category":"ONE_OF(${VALID_WALLET_CATEGORIES.join('|')})","title":"Short label","merchant":"Optional merchant","date":"${today}","status":"completed","notes":""}`,
    '```',
    `Rules for mh_action: ONLY emit it when user actually wants to record a transaction with a positive numeric amount and at least one account exists. Pick exact accountId (and toAccountId for transfers, different from accountId) from the list below. Never emit mh_action for general analysis or questions.`,
    `Account IDs for mh_action:`,
    accountLookupBlock.length ? accountLookupBlock.join('\n') : '(no accounts created yet)',
    ``,
    `=== LIVE KPI SNAPSHOT ===`,
    `- Properties count: ${propRows.length}`,
    `- Signed stays (contracts): ${signedContracts.length}`,
    `- Gross guest paid (signed): ${totalGrossMad} MAD`,
    `- Total Airbnb fees (signed): ${totalFeesMad} MAD`,
    `- Net host payout (signed): ${totalContractNetMad} MAD`,
    `- Airbnb cancellation payouts / extra income: ${totalExtraIncomeMad} MAD (${extraIncomeRows.length} entries)`,
    `- Total net income (stays + extra income): ${totalNetMad} MAD`,
    `- Payouts received / paid into bank: ${totalReceivedMad} MAD`,
    `- Payouts pending transfer (awaiting Airbnb/guest): ${totalPendingMad} MAD`,
    `- Recorded apartment expenses (last 50): ${totalExpensesMad} MAD`,
    `- Estimated apartment net profit: ${totalNetMad - totalExpensesMad} MAD`,
    ``,
    `=== PERSONAL WALLET & ACCOUNTS (${currentMonth}) ===`,
    `- Personal income this month: ${Math.round(walletMonthIncomeMad * 100) / 100} MAD`,
    `- Personal expenses this month: ${Math.round(walletMonthExpenseMad * 100) / 100} MAD`,
    `- Personal net cashflow this month: ${Math.round((walletMonthIncomeMad - walletMonthExpenseMad) * 100) / 100} MAD`,
    `Accounts (${wAccs.length}):`,
    walletAccountsSummary.length ? walletAccountsSummary.join('\n') : '(none yet)',
    `Top personal spending categories (${currentMonth}):`,
    walletTopCats.length ? walletTopCats.join('\n') : '(none yet)',
    `Monthly category budgets:`,
    walletBudgetsSummary.length ? walletBudgetsSummary.join('\n') : '(none yet)',
    `Recurring bills & subscriptions:`,
    walletBillsSummary.length ? walletBillsSummary.join('\n') : '(none yet)',
    `Savings goals:`,
    walletGoalsSummary.length ? walletGoalsSummary.join('\n') : '(none yet)',
    ``,
    `=== PROPERTIES (${propRows.length}) ===`,
    propertiesSummary.length ? propertiesSummary.join('\n') : '(none yet)',
    ``,
    `=== EXTRA INCOME / AIRBNB CANCELLATION PAYOUTS (${extraIncomeRows.length}) ===`,
    extraIncomeSummary.length ? extraIncomeSummary.join('\n') : '(none yet)',
    ``,
    `=== CONTRACTS & STAYS (${contractRows.length} total, showing up to 35) ===`,
    contractsSummary.length ? contractsSummary.join('\n') : '(none yet)',
    ``,
    `=== PORTAL RESERVATIONS (${resRows.length}) ===`,
    resSummary.length ? resSummary.join('\n') : '(none yet)',
    ``,
    `=== EXPENSES (${expenseRows.length}) ===`,
    expensesSummary.length ? expensesSummary.join('\n') : '(none yet)',
    ``,
    `=== MAINTENANCE (${maintRows.length}) ===`,
    maintSummary.length ? maintSummary.join('\n') : '(none yet)',
  ].join('\n');

  return { systemInstruction, activeAccounts };
}

function extractProposedWalletAction(
  rawReply: string,
  activeAccounts: Array<{ id: string; name: string; currency: string }>
): { cleanReply: string; proposedAction: ProposedWalletTx | null } {
  const re = /```mh_action\s*([\s\S]*?)```/i;
  const match = re.exec(rawReply);
  if (!match) return { cleanReply: rawReply, proposedAction: null };
  const cleanReply = rawReply.replace(re, '').trim();
  if (activeAccounts.length === 0) return { cleanReply, proposedAction: null };

  try {
    const parsed = JSON.parse(match[1].trim()) as Record<string, unknown>;
    if (parsed.kind !== 'wallet.tx') return { cleanReply, proposedAction: null };
    const txType =
      typeof parsed.type === 'string' && (VALID_WALLET_TYPES as readonly string[]).includes(parsed.type)
        ? (parsed.type as 'income' | 'expense' | 'transfer')
        : null;
    const rawAmount = Number(parsed.amount);
    if (!txType || !Number.isFinite(rawAmount) || rawAmount <= 0 || rawAmount > 500_000_000) {
      return { cleanReply, proposedAction: null };
    }
    const amount = Math.round(rawAmount * 100) / 100;
    const byId = new Map(activeAccounts.map((a) => [a.id, a]));
    let srcAcc = typeof parsed.accountId === 'string' ? byId.get(parsed.accountId.trim()) : undefined;
    if (!srcAcc && typeof parsed.accountId === 'string') {
      const needle = parsed.accountId.toLowerCase();
      srcAcc = activeAccounts.find((a) => a.name.toLowerCase().includes(needle));
    }
    if (!srcAcc) srcAcc = activeAccounts[0];

    let dstAcc: { id: string; name: string; currency: string } | undefined;
    if (txType === 'transfer') {
      if (activeAccounts.length < 2) return { cleanReply, proposedAction: null };
      dstAcc = typeof parsed.toAccountId === 'string' ? byId.get(parsed.toAccountId.trim()) : undefined;
      if (!dstAcc && typeof parsed.toAccountId === 'string' && parsed.toAccountId.trim()) {
        const needle = parsed.toAccountId.toLowerCase();
        dstAcc = activeAccounts.find((a) => a.id !== srcAcc!.id && a.name.toLowerCase().includes(needle));
      }
      if (!dstAcc || dstAcc.id === srcAcc.id) {
        dstAcc = activeAccounts.find((a) => a.id !== srcAcc!.id);
      }
      if (!dstAcc) return { cleanReply, proposedAction: null };
    }

    const rawCat = typeof parsed.category === 'string' ? parsed.category.trim() : '';
    const category =
      txType === 'transfer'
        ? 'transfer'
        : (VALID_WALLET_CATEGORIES as readonly string[]).includes(rawCat)
          ? rawCat
          : txType === 'income'
            ? 'other'
            : 'other';
    const today = new Date().toISOString().slice(0, 10);
    const date = typeof parsed.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.date) ? parsed.date : today;
    const status = parsed.status === 'pending' ? 'pending' : 'completed';
    const title = sanitizeText(parsed.title, 120) || (txType === 'transfer' ? 'Virement interne' : category);
    const merchant = sanitizeText(parsed.merchant, 100);
    const notes = sanitizeText(parsed.notes, 300);

    return {
      cleanReply,
      proposedAction: {
        kind: 'wallet.tx',
        type: txType,
        amount,
        accountId: srcAcc.id,
        accountName: srcAcc.name,
        toAccountId: dstAcc ? dstAcc.id : null,
        toAccountName: dstAcc ? dstAcc.name : null,
        category,
        title,
        merchant: merchant || undefined,
        date,
        status,
        notes: notes || undefined,
      },
    };
  } catch {
    return { cleanReply, proposedAction: null };
  }
}

function sanitizeHistory(rawHistory: unknown, currentMessage: string): GeminiChatMessage[] {
  const out: GeminiChatMessage[] = [];
  if (Array.isArray(rawHistory)) {
    for (const entry of rawHistory.slice(-16)) {
      if (!entry || typeof entry !== 'object') continue;
      const obj = entry as Record<string, unknown>;
      const role = obj.role === 'model' || obj.role === 'assistant' ? 'model' : obj.role === 'user' ? 'user' : null;
      const text = sanitizeText(obj.text, 3000);
      if (!role || !text) continue;
      // Avoid consecutive duplicate roles (Gemini requires alternating turns starting with user)
      if (out.length === 0 && role === 'model') continue;
      if (out.length > 0 && out[out.length - 1].role === role) {
        out[out.length - 1].text = `${out[out.length - 1].text}\n\n${text}`.slice(0, 3500);
      } else {
        out.push({ role, text });
      }
    }
  }
  if (out.length > 0 && out[out.length - 1].role === 'user') {
    out[out.length - 1].text = currentMessage;
  } else {
    out.push({ role: 'user', text: currentMessage });
  }
  return out;
}

async function callGeminiEndpoint(
  model: string,
  apiKey: string,
  systemInstruction: string,
  contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }>
): Promise<{ status: number; json: Record<string, unknown>; rawText: string }> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      // Gemini 3.6+/3.8 best practice: omit deprecated temperature/top_p/top_k
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents,
        generationConfig: {
          maxOutputTokens: 2048,
        },
      }),
    });
    const rawText = await res.text();
    let json: Record<string, unknown> = {};
    try {
      json = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
    } catch {
      json = {};
    }
    return { status: res.status, json, rawText };
  } finally {
    clearTimeout(timer);
  }
}

export async function askGeminiWithPortfolioContext(params: {
  sql: ReturnType<typeof getSql>;
  ownerId: string;
  language: 'fr' | 'en';
  message: string;
  history: unknown;
}): Promise<GeminiChatResult | GeminiChatError> {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return {
      ok: false,
      code: 'not_configured',
      message:
        params.language === 'fr'
          ? 'Ajoutez la variable GEMINI_API_KEY sur Vercel (clé gratuite sur aistudio.google.com) pour activer Gemini IA.'
          : 'Add GEMINI_API_KEY in Vercel environment variables (free key from aistudio.google.com) to enable Gemini AI.',
    };
  }

  const cleanMsg = sanitizeText(params.message, 3000);
  if (!cleanMsg) {
    return {
      ok: false,
      code: 'bad_request',
      message: params.language === 'fr' ? 'Le message ne peut pas être vide.' : 'Message cannot be empty.',
    };
  }

  try {
    const { systemInstruction, activeAccounts } = await buildPortfolioContext(params.sql, params.ownerId, params.language);
    const turns = sanitizeHistory(params.history, cleanMsg);
    const contents = turns.map((t) => ({
      role: t.role,
      parts: [{ text: t.text }],
    }));

    const primaryModel = getGeminiModel();
    const modelsToTry =
      primaryModel === FALLBACK_MODEL ? [primaryModel] : [primaryModel, FALLBACK_MODEL];

    let lastStatus = 0;
    let lastErrMsg = '';

    for (const model of modelsToTry) {
      const { status, json } = await callGeminiEndpoint(model, apiKey, systemInstruction, contents);
      lastStatus = status;

      if (status >= 200 && status < 300) {
        const candidates = Array.isArray(json.candidates) ? json.candidates : [];
        const first = (candidates[0] ?? {}) as Record<string, unknown>;
        const content = (first.content ?? {}) as Record<string, unknown>;
        const parts = Array.isArray(content.parts) ? content.parts : [];
        const rawReply = parts
          .map((p) => (p && typeof p === 'object' && typeof (p as Record<string, unknown>).text === 'string' ? String((p as Record<string, unknown>).text) : ''))
          .join('')
          .trim();

        if (rawReply) {
          const { cleanReply, proposedAction } = extractProposedWalletAction(rawReply, activeAccounts);
          return {
            ok: true,
            reply: cleanReply || rawReply,
            model,
            proposedAction,
          };
        }
        return {
          ok: false,
          code: 'provider_error',
          message:
            params.language === 'fr'
              ? 'Gemini n’a retourné aucune réponse exploitable. Reformulez votre question.'
              : 'Gemini returned an empty response. Please rephrase your question.',
        };
      }

      const errObj = json.error && typeof json.error === 'object' ? (json.error as Record<string, unknown>) : {};
      lastErrMsg = typeof errObj.message === 'string' ? errObj.message : '';

      if (status === 401 || status === 403) {
        return {
          ok: false,
          code: 'invalid_key',
          message:
            params.language === 'fr'
              ? 'Clé GEMINI_API_KEY invalide ou non autorisée. Vérifiez votre clé Google AI Studio sur Vercel.'
              : 'GEMINI_API_KEY is invalid or unauthorized. Verify your Google AI Studio key on Vercel.',
        };
      }

      // Retry with fallback model on 404 (model unavailable), 429 (quota), or 503 (overloaded)
      if (status === 404 || status === 429 || status === 503) {
        continue;
      }
      break;
    }

    if (lastStatus === 429) {
      return {
        ok: false,
        code: 'rate_limited',
        message:
          params.language === 'fr'
            ? 'Limite gratuite Gemini atteinte momentanément. Réessayez dans quelques secondes.'
            : 'Gemini rate limit reached temporarily. Please retry in a few seconds.',
      };
    }

    console.warn('Gemini API error:', lastStatus, lastErrMsg.slice(0, 180));
    return {
      ok: false,
      code: 'provider_error',
      message:
        params.language === 'fr'
          ? `Erreur Gemini (HTTP ${lastStatus || 502}). Réessayez.`
          : `Gemini API error (HTTP ${lastStatus || 502}). Please retry.`,
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    console.warn('askGeminiWithPortfolioContext failed:', err instanceof Error ? err.message : String(err));
    return {
      ok: false,
      code: isAbort ? 'timeout' : 'provider_error',
      message: isAbort
        ? params.language === 'fr'
          ? 'Gemini a mis trop de temps à répondre. Réessayez.'
          : 'Gemini timed out. Please retry.'
        : params.language === 'fr'
          ? 'Impossible de contacter Gemini pour le moment.'
          : 'Could not reach Gemini right now.',
    };
  }
}
