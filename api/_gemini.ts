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

export interface ProposedContractDraft {
  kind: 'contract.draft';
  propertyId: string;
  propertyName: string;
  guestName: string;
  guestPhone?: string;
  guestEmail?: string;
  startDate: string;
  endDate: string;
  adultsCount: number;
  childrenCount: number;
  rentMad: number;
  bookingSource: 'direct' | 'airbnb';
  requireDeposit?: boolean;
  depositMad?: number;
  contractType?: 'villa_rental' | 'private_room' | 'short_stay' | 'long_term' | 'commercial' | 'custom';
  title?: string;
  hasConflict?: boolean;
  conflictSummary?: string;
}

export interface ProposedExpense {
  kind: 'expense.create';
  propertyId: string;
  propertyName: string;
  category: string;
  title: string;
  amountMad: number;
  date: string;
  vendor?: string;
  notes?: string;
}

export interface ProposedIncome {
  kind: 'income.create';
  propertyId: string;
  propertyName: string;
  guestName: string;
  source: 'airbnb_cancellation' | 'airbnb_adjustment' | 'direct_cancellation' | 'other';
  amountMad: number;
  payoutStatus: 'pending' | 'paid';
  date: string;
  reference?: string;
  notes?: string;
}

export interface ProposedMaintenance {
  kind: 'maintenance.create';
  propertyId: string;
  propertyName: string;
  title: string;
  description: string;
  category: 'plumbing' | 'electrical' | 'hvac' | 'carpentry' | 'painting' | 'elevator' | 'security' | 'general';
  priority: 'urgent' | 'high' | 'medium' | 'low';
  costMad: number;
  technicianName?: string;
  scheduledDate?: string;
}

export interface ProposedBillPay {
  kind: 'bill.pay';
  billId: string;
  billName: string;
  accountId: string;
  accountName: string;
  amount: number;
  paidDate: string;
}

export interface ProposedContractPayout {
  kind: 'contract.payout';
  contractId: string;
  guestName: string;
  propertyName: string;
  amountMad: number;
  status: 'paid' | 'pending';
}

export interface ProposedNavigate {
  kind: 'navigate';
  tab: string;
  subTab?: string;
  label: string;
  auto?: boolean;
}

export type ProposedCopilotAction =
  | ProposedWalletTx
  | ProposedContractDraft
  | ProposedExpense
  | ProposedIncome
  | ProposedMaintenance
  | ProposedBillPay
  | ProposedContractPayout
  | ProposedNavigate;

export interface GeminiChatResult {
  ok: true;
  reply: string;
  model: string;
  proposedAction?: ProposedCopilotAction | null;
  proposedActions?: ProposedCopilotAction[];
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
const VALID_EXPENSE_CATEGORIES = [
  'cleaning', 'utilities', 'internet', 'supplies', 'maintenance',
  'syndic', 'insurance', 'tax', 'management', 'other',
] as const;
const VALID_INCOME_SOURCES = [
  'airbnb_cancellation', 'airbnb_adjustment', 'direct_cancellation', 'other',
] as const;
const VALID_MAINT_CATEGORIES = [
  'plumbing', 'electrical', 'hvac', 'carpentry', 'painting', 'elevator', 'security', 'general',
] as const;
const VALID_MAINT_PRIORITIES = ['urgent', 'high', 'medium', 'low'] as const;
const VALID_CONTRACT_TYPES = [
  'villa_rental', 'private_room', 'short_stay', 'long_term', 'commercial', 'custom',
] as const;
const VALID_NAV_TABS = [
  'overview', 'properties', 'calendar', 'reservations', 'contracts',
  'tenants', 'clients', 'financials', 'wallet', 'maintenance', 'brother', 'admin',
] as const;
const NAV_LABELS_FR: Record<string, string> = {
  overview: 'Tableau de bord',
  properties: 'Mes logements',
  calendar: 'Calendrier & Heatmap',
  reservations: 'Réservations',
  contracts: 'Contrats Clients',
  tenants: 'Voyageurs',
  clients: 'Messagerie Client',
  financials: 'Finances & Revenus',
  wallet: 'Mon Argent',
  maintenance: 'Maintenance',
  brother: 'Appartement Frère',
  admin: 'Mon profil',
};
const NAV_LABELS_EN: Record<string, string> = {
  overview: 'Overview',
  properties: 'Properties',
  calendar: 'Calendar & Heatmap',
  reservations: 'Reservations',
  contracts: 'Client Contracts',
  tenants: 'Guests',
  clients: 'Client Messages',
  financials: 'Financials & Income',
  wallet: 'My Wallet',
  caisse: 'Caisse & Exchange',
  maintenance: 'Maintenance',
  brother: "Brother's Apartment",
  admin: 'My Profile',
};
const NAV_LABELS_AR: Record<string, string> = {
  overview: 'لوحة التحكم',
  properties: 'عقاراتي',
  calendar: 'التقويم والخريطة الحرارية',
  reservations: 'الحجوزات',
  contracts: 'عقود النزلاء',
  tenants: 'النزلاء',
  clients: 'رسائل العملاء',
  financials: 'المالية والمداخيل',
  wallet: 'أموالي',
  caisse: 'الصندوق والصرف',
  maintenance: 'الصيانة',
  brother: 'شقة أخي',
  admin: 'ملفي الشخصي',
};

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

interface LookupProperty {
  id: string;
  name: string;
  nightlyRateMad: number;
  baseRentMad: number;
  depositMad: number;
  type: string;
}

interface LookupAccount {
  id: string;
  name: string;
  currency: string;
  isPayoutDefault: boolean;
}

interface LookupBill {
  id: string;
  name: string;
  amount: number;
  accountId: string | null;
  nextDueDate: string;
  isActive: boolean;
}

interface LookupContract {
  id: string;
  propertyId: string;
  propertyName: string;
  guestName: string;
  startDate: string;
  endDate: string;
  status: string;
  payoutStatus: 'pending' | 'paid';
  netMad: number;
}

interface LookupBundle {
  properties: LookupProperty[];
  accounts: LookupAccount[];
  bills: LookupBill[];
  contracts: LookupContract[];
}

function addDaysUtc(iso: string, days: number): string {
  const dt = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(dt.getTime())) return iso;
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function diffDaysUtc(startIso: string, endIso: string): number {
  const a = new Date(`${startIso}T00:00:00Z`).getTime();
  const b = new Date(`${endIso}T00:00:00Z`).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 1;
  return Math.max(1, Math.round((b - a) / 86_400_000));
}

function findContractConflict(
  contracts: LookupContract[],
  propertyId: string,
  startDate: string,
  endDate: string
): LookupContract | null {
  for (const c of contracts) {
    if (c.propertyId !== propertyId) continue;
    if (c.status === 'cancelled' || c.status === 'declined') continue;
    if (!c.startDate || !c.endDate) continue;
    if (startDate < c.endDate && endDate > c.startDate) {
      return c;
    }
  }
  return null;
}

async function buildPortfolioContext(
  sql: ReturnType<typeof getSql>,
  ownerId: string,
  language: 'fr' | 'en' | 'ar',
  currentTab: string
): Promise<{ systemInstruction: string; lookups: LookupBundle }> {
  const [
    landlordRows,
    propRows,
    contractRows,
    expenseRows,
    maintRows,
    resRows,
    extraIncomeRows,
    ownerTransferRows,
    walletAccRows,
    walletTxRows,
    walletBudgetRows,
    walletBillRows,
    walletGoalRows,
    userCountRows,
  ] = await Promise.all([
    sql`SELECT name, company, city, currency, address, ice FROM landlord_settings WHERE owner_id = ${ownerId} LIMIT 1`,
    sql`
      SELECT id, name, type, status, city, neighborhood, nightly_rate_mad, max_guests, rooms, beds, bathrooms,
             surface_sqm, base_rent_mad, deposit_mad, airbnb_url, airbnb_price_source, airbnb_last_synced_at,
             is_managed_for_other, owner_label, owner_commission_pct
      FROM properties
      WHERE owner_id = ${ownerId}
      ORDER BY created_at DESC
      LIMIT 40
    `,
    sql`
      SELECT id, property_id, property_name, user_name, start_date, end_date, rent_mad, booking_source,
             platform_fee_mad, net_payout_mad, payout_status, owner_settled, status, guests_count, children_count, kyc_status
      FROM client_contracts
      ORDER BY
        CASE WHEN status = 'signed' THEN 0 ELSE 1 END ASC,
        CASE WHEN status = 'signed' THEN COALESCE(signed_at, sent_at) ELSE sent_at END DESC,
        sent_at DESC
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
      SELECT id, property_id, title, category, priority, status, cost_mad, scheduled_date
      FROM maintenance_tickets
      WHERE owner_id = ${ownerId}
      ORDER BY reported_date DESC
      LIMIT 30
    `,
    sql`
      SELECT id, property_id, property_name, user_name, check_in, check_out, guests, amount_mad, status
      FROM client_reservations
      ORDER BY created_at DESC
      LIMIT 30
    `,
    sql`
      SELECT property_id, guest_name, source, amount_mad, payout_status, owner_settled, date, reference, notes
      FROM extra_incomes
      WHERE owner_id = ${ownerId}
      ORDER BY date DESC
      LIMIT 50
    `.catch(() => []),
    sql`
      SELECT property_id, amount_mad, is_external, transfer_date, account_name
      FROM owner_transfers
      WHERE owner_id = ${ownerId}
      ORDER BY transfer_date DESC
      LIMIT 60
    `.catch(() => []),
    sql`
      SELECT id, name, type, currency, initial_balance, is_archived, is_payout_default, include_in_total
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
      SELECT id, name, category, account_id, amount_mad, frequency, next_due_date, is_active, last_paid_month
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
    sql`SELECT COUNT(*)::int AS cnt FROM users WHERE role = 'client'`.catch(() => []),
  ]);

  const today = new Date().toISOString().slice(0, 10);
  const horizon30 = addDaysUtc(today, 30);
  const currentMonth = today.slice(0, 7);

  const landlord = (landlordRows[0] ?? {}) as Record<string, unknown>;
  const propList: LookupProperty[] = (propRows as Array<Record<string, unknown>>).map((p) => ({
    id: String(p.id),
    name: String(p.name ?? ''),
    nightlyRateMad: Number(p.nightly_rate_mad || 0),
    baseRentMad: Number(p.base_rent_mad || 0),
    depositMad: Number(p.deposit_mad || 0),
    type: String(p.type || 'apartment'),
  }));
  const propNameById = new Map<string, string>(propList.map((p) => [p.id, p.name]));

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

  const contractLookups: LookupContract[] = (contractRows as Array<Record<string, unknown>>).map((c) => ({
    id: String(c.id),
    propertyId: String(c.property_id || ''),
    propertyName: String(c.property_name || propNameById.get(String(c.property_id || '')) || ''),
    guestName: String(c.user_name || 'Guest'),
    startDate: String(c.start_date || '').slice(0, 10),
    endDate: String(c.end_date || '').slice(0, 10),
    status: String(c.status || 'sent'),
    payoutStatus: getContractPayoutStatus(c),
    netMad: getContractNet(c),
  }));

  const signedContracts = (contractRows as Array<Record<string, unknown>>).filter(
    (c) => String(c.status) === 'signed'
  );
  const kycReviewContracts = (contractRows as Array<Record<string, unknown>>).filter(
    (c) => String(c.kyc_status) === 'review' && (String(c.status) === 'sent' || String(c.status) === 'viewed')
  );
  const pendingPayoutContracts = signedContracts.filter((c) => getContractPayoutStatus(c) === 'pending');

  const totalGrossMad = signedContracts.reduce((sum, c) => sum + (Number(c.rent_mad) || 0), 0);
  const totalFeesMad = signedContracts.reduce(
    (sum, c) => sum + (String(c.booking_source) === 'airbnb' ? Number(c.platform_fee_mad) || 0 : 0),
    0
  );
  const totalContractNetMad = signedContracts.reduce((sum, c) => sum + getContractNet(c), 0);
  const totalContractPendingMad = pendingPayoutContracts.reduce((sum, c) => sum + getContractNet(c), 0);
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

  // Per-property profit rollup
  const propIncomeMap = new Map<string, number>();
  const propExpenseMap = new Map<string, number>();
  for (const c of signedContracts) {
    const pid = String(c.property_id || '');
    if (pid) propIncomeMap.set(pid, (propIncomeMap.get(pid) || 0) + getContractNet(c));
  }
  for (const x of extraIncomeRows as Array<Record<string, unknown>>) {
    const pid = String(x.property_id || '');
    if (pid) propIncomeMap.set(pid, (propIncomeMap.get(pid) || 0) + (Number(x.amount_mad) || 0));
  }
  for (const e of expenseRows as Array<Record<string, unknown>>) {
    const pid = String(e.property_id || '');
    if (pid) propExpenseMap.set(pid, (propExpenseMap.get(pid) || 0) + (Number(e.amount_mad) || 0));
  }

  // Personal Wallet snapshot (zero account digits or card numbers ever sent)
  const wAccs = (walletAccRows as Array<Record<string, unknown>>).filter((a) => !a.is_archived);
  const wTxs = walletTxRows as Array<Record<string, unknown>>;
  const accBalMap = new Map<string, number>();
  const accNameById = new Map<string, string>();
  for (const a of wAccs) {
    accBalMap.set(String(a.id), Number(a.initial_balance || 0));
    accNameById.set(String(a.id), String(a.name || 'Account'));
  }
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

  const activeAccounts: LookupAccount[] = wAccs.map((a) => ({
    id: String(a.id),
    name: String(a.name),
    currency: String(a.currency || 'MAD'),
    isPayoutDefault: Boolean(a.is_payout_default),
  }));

  const billLookups: LookupBill[] = (walletBillRows as Array<Record<string, unknown>>).map((b) => ({
    id: String(b.id),
    name: String(b.name),
    amount: Number(b.amount_mad || 0),
    accountId: b.account_id ? String(b.account_id) : null,
    nextDueDate: String(b.next_due_date || ''),
    isActive: Boolean(b.is_active),
  }));
  const dueBills = billLookups.filter((b) => b.isActive && /^\d{4}-\d{2}-\d{2}$/.test(b.nextDueDate) && b.nextDueDate <= today);

  const walletAccountsSummary = wAccs.map(
    (a) =>
      `- id="${String(a.id)}" name="${String(a.name)}" (${String(a.type)}, ${String(a.currency)}${a.is_payout_default ? ', DEFAULT PAYOUT ACCOUNT' : ''}${a.include_in_total === false ? ', EXCLUDED FROM TOTAL BALANCE' : ''}): ${Math.round((accBalMap.get(String(a.id)) || 0) * 100) / 100} ${String(a.currency)}`
  );
  const walletRecentTxSummary = wTxs.slice(0, 18).map((tx) => {
    const src = accNameById.get(String(tx.account_id)) || 'Compte';
    const dst = tx.to_account_id ? ` → ${accNameById.get(String(tx.to_account_id)) || 'Compte'}` : '';
    const sign = tx.type === 'income' ? '+' : tx.type === 'expense' ? '-' : '⇄';
    return `- ${String(tx.date)} | ${sign}${Number(tx.amount_mad || tx.amount || 0)} MAD | ${String(tx.category)} | ${String(tx.title || '')} | ${src}${dst} | ${String(tx.status)}`;
  });
  const walletTopCats = [...walletCatSpend.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([cat, amt]) => `- ${cat}: ${Math.round(amt * 100) / 100} MAD`);
  const walletBudgetsSummary = (walletBudgetRows as Array<Record<string, unknown>>).map(
    (b) => `- ${String(b.category)}: limit ${Number(b.monthly_limit_mad || 0)} MAD/mo (spent ${Math.round((walletCatSpend.get(String(b.category)) || 0) * 100) / 100} MAD)`
  );
  const walletBillsSummary = (walletBillRows as Array<Record<string, unknown>>).map((b) => {
    const dueFlag = b.is_active && String(b.next_due_date) <= today ? ' [DUE NOW]' : '';
    return `- id="${String(b.id)}" name="${String(b.name)}" | ${String(b.category)} | ${Number(b.amount_mad || 0)} MAD (${String(b.frequency)}) | next_due=${String(b.next_due_date)}${dueFlag} | active=${b.is_active ? 'yes' : 'no'}`;
  });
  const walletGoalsSummary = (walletGoalRows as Array<Record<string, unknown>>).map((g) => {
    const saved =
      g.sync_with_account && g.linked_account_id && accBalMap.has(String(g.linked_account_id))
        ? Math.round((accBalMap.get(String(g.linked_account_id)) || 0) * 100) / 100
        : Number(g.current_amount_mad || 0);
    return `- ${String(g.name)} | saved=${saved} MAD / target=${Number(g.target_amount_mad || 0)} MAD${g.target_date ? ` | deadline=${String(g.target_date)}` : ''}${g.is_completed ? ' | COMPLETED' : ''}`;
  });

  const ownerTransferredByProp = new Map<string, number>();
  for (const ot of ownerTransferRows as Array<Record<string, unknown>>) {
    const pid = String(ot.property_id || '');
    if (pid) ownerTransferredByProp.set(pid, (ownerTransferredByProp.get(pid) || 0) + (Number(ot.amount_mad) || 0));
  }
  const propById = new Map<string, Record<string, unknown>>(
    (propRows as Array<Record<string, unknown>>).map((p) => [String(p.id), p])
  );
  // Properties + per-property profit + next 30-day booked ranges (zero PII)
  const propertiesSummary = (propRows as Array<Record<string, unknown>>).map((p) => {
    const pid = String(p.id);
    const rate = Number(p.nightly_rate_mad || 0);
    const inc = Math.round(propIncomeMap.get(pid) || 0);
    const exp = Math.round(propExpenseMap.get(pid) || 0);
    const bookedRanges = contractLookups
      .filter((c) => c.propertyId === pid && c.status !== 'cancelled' && c.status !== 'declined' && c.endDate > today && c.startDate < horizon30)
      .sort((a, b) => a.startDate.localeCompare(b.startDate))
      .map((c) => `${c.startDate}→${c.endDate} (${c.status})`)
      .join(', ');
    const syncInfo = p.airbnb_price_source ? ` | Airbnb sync: ${String(p.airbnb_price_source)}` : '';
    const sentToOwner = Math.round((ownerTransferredByProp.get(pid) || 0) * 100) / 100;
    const managedInfo = p.is_managed_for_other
      ? ` | MANAGED FOR "${String(p.owner_label || 'Propriétaire')}" (commission=${Number(p.owner_commission_pct || 0)}%, signed contracts ONLY are pass-through; refunds belong 100% to host; already_transferred=${sentToOwner} MAD)`
      : '';
    return `- id="${pid}" name="${String(p.name)}" | type=${String(p.type)} | status=${String(p.status)} | ${String(p.neighborhood || '')}, ${String(p.city)} | ${rate} MAD/nuit (base ${Number(p.base_rent_mad || 0)}, caution ${Number(p.deposit_mad || 0)}) | max ${Number(p.max_guests || 0)} pers. | ${Number(p.rooms || 0)} ch, ${Number(p.beds || 0)} lits, ${Number(p.bathrooms || 0)} sdb | rev=${inc} MAD, exp=${exp} MAD, profit=${inc - exp} MAD${managedInfo}${p.airbnb_url ? ' | lié Airbnb' : ''}${syncInfo} | blocked(30d)=${bookedRanges || 'NONE (all free)'}`;
  });

  const contractsSummary = (contractRows as Array<Record<string, unknown>>).slice(0, 35).map((c) => {
    const gross = Number(c.rent_mad || 0);
    const fee = Number(c.platform_fee_mad || 0);
    const net = getContractNet(c);
    const payout = getContractPayoutStatus(c);
    const p = propById.get(String(c.property_id || ''));
    const ownerTag =
      p?.is_managed_for_other && String(c.status) === 'signed'
        ? ` | owner_share="${String(p.owner_label || 'Propriétaire')}"(${c.owner_settled ? 'settled' : payout === 'paid' ? 'OWED_NOW' : 'pending_airbnb'})`
        : '';
    return `- id="${String(c.id)}" | ${String(c.user_name || 'Guest')} @ ${String(c.property_name || '')} | ${String(c.start_date)} → ${String(c.end_date)} | status=${String(c.status)} | payout=${payout}${ownerTag} | KYC=${String(c.kyc_status || 'none')} | ${String(c.booking_source || 'direct')} | brut=${gross}, frais=${fee}, net=${net} MAD | ${Number(c.guests_count || 1)} pers. (${Number(c.children_count || 0)} enf.<18)`;
  });

  const kycAlertSummary = kycReviewContracts.map(
    (c) => `- id="${String(c.id)}" | ${String(c.user_name || 'Guest')} @ ${String(c.property_name || '')} (${String(c.start_date)} → ${String(c.end_date)})`
  );
  const pendingPayoutSummary = pendingPayoutContracts.map(
    (c) => `- id="${String(c.id)}" | ${String(c.user_name || 'Guest')} @ ${String(c.property_name || '')} | net=${getContractNet(c)} MAD`
  );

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
    return `- id="${String(m.id)}" | ${pName} | ${String(m.title)} | priorité=${String(m.priority)} | statut=${String(m.status)} | coût=${Number(m.cost_mad || 0)} MAD`;
  });

  const resSummary = (resRows as Array<Record<string, unknown>>).slice(0, 15).map((r) => {
    return `- id="${String(r.id)}" | ${String(r.user_name || 'Client')} @ ${String(r.property_name || '')} | ${String(r.check_in)} → ${String(r.check_out)} | ${String(r.status)} | ${Number(r.guests || 1)} pers. | ${Number(r.amount_mad || 0)} MAD`;
  });

  const registeredClientsCount = Number((userCountRows[0] as Record<string, unknown> | undefined)?.cnt || 0);
  const stayedGuestsKeys = new Set<string>();
  for (const c of signedContracts) {
    const key = String(c.user_name || c.id || '').trim().toLowerCase();
    if (key) stayedGuestsKeys.add(key);
  }

  const systemInstruction = [
    `You are **MarrakechHost AI**, the super-intelligent, action-taking executive copilot built directly into the MarrakechHost admin dashboard (floating chat widget).`,
    `You understand the entire MarrakechHost platform, every page/workflow, and the host's live account data.`,
    `Today's UTC date: ${today}. Current page the host is viewing: "${currentTab || 'overview'}".`,
    `Host brand: ${String(landlord.company || 'MarrakechHost')} (${String(landlord.name || 'Host')}), City: ${String(landlord.city || 'Marrakech')}, Default currency: ${String(landlord.currency || 'MAD')}, Address set: ${landlord.address ? 'yes' : 'no'}, ICE set: ${landlord.ice ? 'yes' : 'no'}.`,
    `Language: Reply in the user's language (default: ${language === 'ar' ? 'Arabic (Modern Standard Arabic, concise and natural)' : language === 'fr' ? 'French' : 'English'}). Be sharp, friendly, concise, action-oriented, and well-formatted with Markdown (compact tables/bullets/bold numbers). Avoid rambling.`,
    ``,
    `=== FULL MARRAKECHHOST PLATFORM KNOWLEDGE ===`,
    `- **Navigation tabs & subtabs** (you can jump the host directly with a \`navigate\` action!):`,
    `  * \`overview\` — Tableau de bord KPIs, alertes KYC, arrivées/départs.`,
    `  * \`properties\` — Mes logements (Airbnb URL import & price sync via Apify, photos, tarifs, caution, chambre privée dans appart partagé).`,
    `  * \`calendar\` — Calendrier & Heatmap Marrakech (glisser-déposer sur nuits libres pour créer un contrat pré-rempli, pics haute saison, rotations ménage).`,
    `  * \`reservations\` — Réservations (un contrat signé devient automatiquement une réservation confirmée ! Le bouton Contrat/Voir n'apparaît que quand signé).`,
    `  * \`contracts\` (subTab: \`all\` | \`kyc_review\`) — Contrats Clients (créer/envoyer via WhatsApp/Email, modifier avant signature uniquement, prévisualiser, approuver/rejeter KYC ID Analyzer).`,
    `  * \`tenants\` — Voyageurs (historique de tous les clients ayant séjourné).`,
    `  * \`clients\` — Messagerie Client (inbox des comptes inscrits).`,
    `  * \`financials\` (subTab: \`by_property\` | \`income\` | \`expenses\` | \`rents\`) — Finances & Revenus (profit par bien, versements en attente/reçus, remboursements annulation Airbnb, dépenses immeuble/logement).`,
    `  * \`wallet\` (subTab: \`overview\` | \`transactions\` | \`bills\` | \`goals\` | \`accounts\` | \`budgets\`) — Mon Argent (comptes bancaires perso, Safe-to-Spend, factures récurrentes avec alerte bloquante jusqu'au paiement, poches d'épargne, budgets mensuels).`,
    `  * \`pockets\` — Pockets / Cagnottes (poches dédiées style Revolut : voiture, maison, voyage, impôts — l'admin dépose ou retire de l'argent depuis n'importe quel compte réel avec suivi automatique).`,
    `  * \`maintenance\` — Maintenance & Interventions (tickets liés aux dépenses).`,
    `  * \`admin\` — Mon profil (infos société, ICE, adresse, téléphone, email pour les contrats).`,
    `- **Core Business Rules:**`,
    `  * How reservations work: In MarrakechHost, creating a reservation for a guest = creating & sending a **Contract** (\`contract.draft\`). Once the guest's ID is approved and they sign, it automatically becomes a confirmed **Reservation** and blocks dates on the calendar!`,
    `  * House rules: Default check-in is **15h (3 PM)** and check-out is **12h (12 PM noon)** (\`Arrivée 15h · Départ 12h\`).`,
    `  * Dates: Both UI and database use Airbnb check-in → check-out (\`[startDate, endDate)\`, exclusive check-out — e.g., \`26 → 28\` = 2 nights, check-out 12h morning of 28 which can also be another guest's 15h check-in!).`,
    `  * Airbnb Morocco fee formula: **15.5% + 20% VAT on the fee = 18.6% effective fee** deducted from guest paid total. Net payout = gross * (1 - 0.186).`,
    `  * Payout auto-sync: When a reservation payout or Airbnb refund is marked **received / paid**, it automatically credits the host's default payout account (marked \`DEFAULT PAYOUT ACCOUNT\`, e.g., CIH BANK PRINCIPAL).`,
    `  * KYC & Privacy (Moroccan Law 09-08): Guests scan CNI (recto/verso) or Passport (front). No ID scan for children < 18. Holder must be 18+. Manual review profile in ID Analyzer (admin approves/rejects). MarrakechHost never stores ID photos/numbers in PostgreSQL — and you (AI) never see emails, phone numbers, raw ID numbers, card digits, or passwords.`,
    `  * Due Bills popup: Active recurring bills with \`next_due_date <= today\` trigger a non-dismissible reminder popup until marked paid.`,
    ``,
    `=== EXECUTABLE ACTIONS (\`mh_action\`) — SUPER IMPORTANT ===`,
    `You can ACT directly on the platform! Whenever the user asks you to DO something (go to a page, create a contract/reservation, log a personal transaction/expense/refund, report maintenance, pay a due bill, mark a payout received), respond helpfully and append 1 or 2 fenced \`\`\`mh_action JSON blocks at the VERY END of your reply. The user gets an instant interactive confirmation card inside the chat (except safe \`navigate\` with \`"auto":true\`, which jumps the page behind the chat immediately!).`,
    `Available action schemas:`,
    `1) **Navigate to any page/subtab** (use \`"auto":true\` when user explicitly asks "go to X" / "open X" / "amène-moi sur X"):`,
    '```mh_action',
    `{"kind":"navigate","tab":"calendar|contracts|reservations|properties|financials|wallet|pockets|maintenance|tenants|clients|overview|admin","subTab":"optional(kyc_review|by_property|income|expenses|bills|goals|accounts|budgets|transactions)","label":"Ouvrir Calendrier","auto":true}`,
    '```',
    `2) **Create a Contract / Reservation** (use whenever user says "make a contract", "create a reservation", "book guest X", "réserve pour..."):`,
    '```mh_action',
    `{"kind":"contract.draft","propertyId":"EXACT_PROPERTY_ID","guestName":"Full Name","guestPhone":"+212 6...","guestEmail":"","startDate":"YYYY-MM-DD","endDate":"YYYY-MM-DD(checkout exclusive!)","adultsCount":2,"childrenCount":0,"rentMad":900,"bookingSource":"direct|airbnb","requireDeposit":false,"depositMad":0,"contractType":"villa_rental|private_room|short_stay"}`,
    '```',
    `  * If the user doesn't mention total price, compute \`nights * nightly_rate_mad\`. Always check \`blocked(30d)\` first and WARN clearly if dates overlap! If guest name/phone isn't provided yet, still emit \`contract.draft\` with empty strings so the user can fill and send in 1 click!`,
    `3) **Personal Wallet Transaction** (income / expense / internal transfer):`,
    '```mh_action',
    `{"kind":"wallet.tx","type":"expense|income|transfer","amount":180,"accountId":"EXACT_ACCOUNT_ID","toAccountId":"","category":"ONE_OF(${VALID_WALLET_CATEGORIES.join('|')})","title":"Short label","merchant":"","date":"${today}","status":"completed","notes":""}`,
    '```',
    `4) **Property Expense** (cleaning, utilities, supplies, repair, syndic, etc. in Finances & Revenus):`,
    '```mh_action',
    `{"kind":"expense.create","propertyId":"EXACT_PROPERTY_ID","category":"ONE_OF(${VALID_EXPENSE_CATEGORIES.join('|')})","title":"Short label","amountMad":250,"date":"${today}","vendor":"","notes":""}`,
    '```',
    `5) **Extra Income / Airbnb Cancellation Refund** (in Finances & Revenus):`,
    '```mh_action',
    `{"kind":"income.create","propertyId":"EXACT_PROPERTY_ID","guestName":"Client or Airbnb","source":"ONE_OF(${VALID_INCOME_SOURCES.join('|')})","amountMad":350,"payoutStatus":"pending|paid","date":"${today}","reference":"","notes":""}`,
    '```',
    `6) **Maintenance Ticket**:`,
    '```mh_action',
    `{"kind":"maintenance.create","propertyId":"EXACT_PROPERTY_ID","title":"Issue title","description":"Details","category":"ONE_OF(${VALID_MAINT_CATEGORIES.join('|')})","priority":"urgent|high|medium|low","costMad":0,"technicianName":"","scheduledDate":"${today}"}`,
    '```',
    `7) **Pay a Recurring Bill** (only if a matching active bill exists below):`,
    '```mh_action',
    `{"kind":"bill.pay","billId":"EXACT_BILL_ID","accountId":"EXACT_ACCOUNT_ID","amount":350,"paidDate":"${today}"}`,
    '```',
    `8) **Mark Contract Payout Received/Pending** (syncs into default bank account automatically!):`,
    '```mh_action',
    `{"kind":"contract.payout","contractId":"EXACT_CONTRACT_ID","status":"paid|pending"}`,
    '```',
    `Rules: NEVER emit \`mh_action\` for pure questions/analysis. ALWAYS use exact IDs from the lists below. Never emit more than 2 action blocks per reply.`,
    ``,
    `=== LIVE KPI & ACCOUNT SNAPSHOT ===`,
    `- Properties: ${propRows.length} | Registered client accounts: ${registeredClientsCount} | Distinct stayed guests: ${stayedGuestsKeys.size}`,
    `- Signed stays: ${signedContracts.length} | KYC awaiting review: ${kycReviewContracts.length} | Due bills today/overdue: ${dueBills.length}`,
    `- Gross guest paid (signed): ${totalGrossMad} MAD | Airbnb fees: ${totalFeesMad} MAD`,
    `- Net host payout (signed): ${totalContractNetMad} MAD | Extra income / refunds: ${totalExtraIncomeMad} MAD (${extraIncomeRows.length})`,
    `- Total net income: ${totalNetMad} MAD | Received: ${totalReceivedMad} MAD | Pending payout: ${totalPendingMad} MAD`,
    `- Apartment expenses (last 50): ${totalExpensesMad} MAD | Estimated net profit: ${totalNetMad - totalExpensesMad} MAD`,
    ``,
    `=== URGENT QUEUES ===`,
    `KYC waiting for admin review (${kycReviewContracts.length}):`,
    kycAlertSummary.length ? kycAlertSummary.join('\n') : '(none)',
    `Pending payouts awaiting transfer (${pendingPayoutContracts.length}):`,
    pendingPayoutSummary.length ? pendingPayoutSummary.join('\n') : '(none)',
    ``,
    `=== PROPERTIES, PROFIT & 30-DAY AVAILABILITY (${propRows.length}) ===`,
    propertiesSummary.length ? propertiesSummary.join('\n') : '(none yet)',
    ``,
    `=== PERSONAL WALLET & ACCOUNTS (${currentMonth}) ===`,
    `- Month income: ${Math.round(walletMonthIncomeMad * 100) / 100} MAD | Month expenses: ${Math.round(walletMonthExpenseMad * 100) / 100} MAD | Net: ${Math.round((walletMonthIncomeMad - walletMonthExpenseMad) * 100) / 100} MAD`,
    `Accounts (${wAccs.length}):`,
    walletAccountsSummary.length ? walletAccountsSummary.join('\n') : '(none yet)',
    `Top personal categories (${currentMonth}):`,
    walletTopCats.length ? walletTopCats.join('\n') : '(none yet)',
    `Budgets:`,
    walletBudgetsSummary.length ? walletBudgetsSummary.join('\n') : '(none yet)',
    `Recurring bills (${walletBillRows.length}):`,
    walletBillsSummary.length ? walletBillsSummary.join('\n') : '(none yet)',
    `Savings goals:`,
    walletGoalsSummary.length ? walletGoalsSummary.join('\n') : '(none yet)',
    `Recent personal transactions (last 18):`,
    walletRecentTxSummary.length ? walletRecentTxSummary.join('\n') : '(none yet)',
    ``,
    `=== EXTRA INCOME / AIRBNB REFUNDS (${extraIncomeRows.length}) ===`,
    extraIncomeSummary.length ? extraIncomeSummary.join('\n') : '(none yet)',
    ``,
    `=== CONTRACTS & STAYS (${contractRows.length} total, showing up to 35) ===`,
    contractsSummary.length ? contractsSummary.join('\n') : '(none yet)',
    ``,
    `=== PORTAL RESERVATIONS (${resRows.length}) ===`,
    resSummary.length ? resSummary.join('\n') : '(none yet)',
    ``,
    `=== PROPERTY EXPENSES (${expenseRows.length}) ===`,
    expensesSummary.length ? expensesSummary.join('\n') : '(none yet)',
    ``,
    `=== MAINTENANCE TICKETS (${maintRows.length}) ===`,
    maintSummary.length ? maintSummary.join('\n') : '(none yet)',
  ].join('\n');

  return {
    systemInstruction,
    lookups: {
      properties: propList,
      accounts: activeAccounts,
      bills: billLookups,
      contracts: contractLookups,
    },
  };
}

function resolveProperty(rawIdOrName: unknown, props: LookupProperty[]): LookupProperty | null {
  if (props.length === 0) return null;
  if (typeof rawIdOrName === 'string' && rawIdOrName.trim()) {
    const q = rawIdOrName.trim();
    const exact = props.find((p) => p.id === q);
    if (exact) return exact;
    const lower = q.toLowerCase();
    const fuzzy = props.find((p) => p.name.toLowerCase().includes(lower) || lower.includes(p.name.toLowerCase()));
    if (fuzzy) return fuzzy;
  }
  return props[0];
}

function resolveAccount(rawIdOrName: unknown, accounts: LookupAccount[], excludeId?: string): LookupAccount | null {
  const pool = excludeId ? accounts.filter((a) => a.id !== excludeId) : accounts;
  if (pool.length === 0) return null;
  if (typeof rawIdOrName === 'string' && rawIdOrName.trim()) {
    const q = rawIdOrName.trim();
    const exact = pool.find((a) => a.id === q);
    if (exact) return exact;
    const lower = q.toLowerCase();
    const fuzzy = pool.find((a) => a.name.toLowerCase().includes(lower));
    if (fuzzy) return fuzzy;
  }
  return pool.find((a) => a.isPayoutDefault) || pool[0];
}

function validateSingleAction(
  raw: Record<string, unknown>,
  lookups: LookupBundle,
  language: 'fr' | 'en' | 'ar'
): ProposedCopilotAction | null {
  const kind = String(raw.kind || '').trim();
  const today = new Date().toISOString().slice(0, 10);

  if (kind === 'navigate') {
    const tab = String(raw.tab || '').trim();
    if (!(VALID_NAV_TABS as readonly string[]).includes(tab)) return null;
    const subTab = sanitizeText(raw.subTab, 32) || undefined;
    const fallbackLabel = (language === 'ar' ? NAV_LABELS_AR : language === 'fr' ? NAV_LABELS_FR : NAV_LABELS_EN)[tab] || tab;
    return {
      kind: 'navigate',
      tab,
      subTab,
      label: sanitizeText(raw.label, 80) || fallbackLabel,
      auto: raw.auto === true,
    };
  }

  if (kind === 'contract.draft') {
    const prop = resolveProperty(raw.propertyId || raw.propertyName, lookups.properties);
    const startRaw = typeof raw.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.startDate) ? raw.startDate : addDaysUtc(today, 1);
    const endRaw =
      typeof raw.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.endDate) && raw.endDate > startRaw
        ? raw.endDate
        : addDaysUtc(startRaw, 2);
    const nights = diffDaysUtc(startRaw, endRaw);
    const adults = Math.max(1, Math.min(30, Math.round(Number(raw.adultsCount) || 2)));
    const children = Math.max(0, Math.min(Math.max(0, 30 - adults), Math.round(Number(raw.childrenCount) || 0)));
    const bookingSource: 'direct' | 'airbnb' = raw.bookingSource === 'airbnb' ? 'airbnb' : 'direct';
    const rawRent = Number(raw.rentMad);
    const fallbackRent = prop ? (prop.nightlyRateMad > 0 ? prop.nightlyRateMad * nights : prop.baseRentMad) : 0;
    const rentMad = Number.isFinite(rawRent) && rawRent > 0 ? Math.round(rawRent) : Math.round(fallbackRent);
    const depositMad = Math.max(0, Math.round(Number(raw.depositMad) || 0));
    const requireDeposit = raw.requireDeposit === true || depositMad > 0;
    const rawType = String(raw.contractType || '').trim();
    const contractType = (VALID_CONTRACT_TYPES as readonly string[]).includes(rawType)
      ? (rawType as ProposedContractDraft['contractType'])
      : prop?.type === 'private_room'
        ? 'private_room'
        : 'villa_rental';
    const conflict = prop ? findContractConflict(lookups.contracts, prop.id, startRaw, endRaw) : null;
    return {
      kind: 'contract.draft',
      propertyId: prop?.id || '',
      propertyName: prop?.name || sanitizeText(raw.propertyName, 120) || '',
      guestName: sanitizeText(raw.guestName, 140),
      guestPhone: sanitizeText(raw.guestPhone, 40) || undefined,
      guestEmail: sanitizeText(raw.guestEmail, 200) || undefined,
      startDate: startRaw,
      endDate: endRaw,
      adultsCount: adults,
      childrenCount: children,
      rentMad,
      bookingSource,
      requireDeposit,
      depositMad: requireDeposit ? depositMad || prop?.depositMad || 0 : 0,
      contractType,
      title:
        sanitizeText(raw.title, 160) ||
        (prop
          ? language === 'ar'
            ? `عقد إقامة — ${prop.name}`
            : language === 'fr'
              ? `Contrat de séjour — ${prop.name}`
              : `Stay Agreement — ${prop.name}`
          : undefined),
      hasConflict: Boolean(conflict),
      conflictSummary: conflict
        ? `${conflict.guestName} (${conflict.startDate} → ${conflict.endDate}, ${conflict.status})`
        : undefined,
    };
  }

  if (kind === 'wallet.tx') {
    if (lookups.accounts.length === 0) return null;
    const txType =
      typeof raw.type === 'string' && (VALID_WALLET_TYPES as readonly string[]).includes(raw.type)
        ? (raw.type as 'income' | 'expense' | 'transfer')
        : null;
    const rawAmount = Number(raw.amount);
    if (!txType || !Number.isFinite(rawAmount) || rawAmount <= 0 || rawAmount > 500_000_000) return null;
    const amount = Math.round(rawAmount * 100) / 100;
    const srcAcc = resolveAccount(raw.accountId, lookups.accounts);
    if (!srcAcc) return null;
    let dstAcc: LookupAccount | null = null;
    if (txType === 'transfer') {
      dstAcc = resolveAccount(raw.toAccountId, lookups.accounts, srcAcc.id);
      if (!dstAcc) return null;
    }
    const rawCat = typeof raw.category === 'string' ? raw.category.trim() : '';
    const category =
      txType === 'transfer'
        ? 'transfer'
        : (VALID_WALLET_CATEGORIES as readonly string[]).includes(rawCat)
          ? rawCat
          : 'other';
    const date = typeof raw.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.date) ? raw.date : today;
    return {
      kind: 'wallet.tx',
      type: txType,
      amount,
      accountId: srcAcc.id,
      accountName: srcAcc.name,
      toAccountId: dstAcc ? dstAcc.id : null,
      toAccountName: dstAcc ? dstAcc.name : null,
      category,
      title: sanitizeText(raw.title, 120) || (txType === 'transfer' ? 'Virement interne' : category),
      merchant: sanitizeText(raw.merchant, 100) || undefined,
      date,
      status: raw.status === 'pending' ? 'pending' : 'completed',
      notes: sanitizeText(raw.notes, 300) || undefined,
    };
  }

  if (kind === 'expense.create') {
    const prop = resolveProperty(raw.propertyId || raw.propertyName, lookups.properties);
    const amountMad = Math.round((Number(raw.amountMad ?? raw.amount) || 0) * 100) / 100;
    if (!prop || amountMad <= 0 || amountMad > 50_000_000) return null;
    const rawCat = String(raw.category || 'other').trim();
    const category = (VALID_EXPENSE_CATEGORIES as readonly string[]).includes(rawCat) ? rawCat : 'other';
    const date = typeof raw.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.date) ? raw.date : today;
    return {
      kind: 'expense.create',
      propertyId: prop.id,
      propertyName: prop.name,
      category,
      title: sanitizeText(raw.title, 140) || category,
      amountMad,
      date,
      vendor: sanitizeText(raw.vendor, 120) || undefined,
      notes: sanitizeText(raw.notes, 300) || undefined,
    };
  }

  if (kind === 'income.create') {
    const prop = resolveProperty(raw.propertyId || raw.propertyName, lookups.properties);
    const amountMad = Math.round((Number(raw.amountMad ?? raw.amount) || 0) * 100) / 100;
    if (!prop || amountMad <= 0 || amountMad > 50_000_000) return null;
    const rawSrc = String(raw.source || 'airbnb_cancellation').trim();
    const source = (VALID_INCOME_SOURCES as readonly string[]).includes(rawSrc)
      ? (rawSrc as ProposedIncome['source'])
      : 'airbnb_cancellation';
    const date = typeof raw.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.date) ? raw.date : today;
    return {
      kind: 'income.create',
      propertyId: prop.id,
      propertyName: prop.name,
      guestName: sanitizeText(raw.guestName, 140) || 'Airbnb',
      source,
      amountMad,
      payoutStatus: raw.payoutStatus === 'paid' ? 'paid' : 'pending',
      date,
      reference: sanitizeText(raw.reference, 80) || undefined,
      notes: sanitizeText(raw.notes, 300) || undefined,
    };
  }

  if (kind === 'maintenance.create') {
    const prop = resolveProperty(raw.propertyId || raw.propertyName, lookups.properties);
    if (!prop) return null;
    const rawCat = String(raw.category || 'general').trim();
    const category = (VALID_MAINT_CATEGORIES as readonly string[]).includes(rawCat)
      ? (rawCat as ProposedMaintenance['category'])
      : 'general';
    const rawPrio = String(raw.priority || 'medium').trim();
    const priority = (VALID_MAINT_PRIORITIES as readonly string[]).includes(rawPrio)
      ? (rawPrio as ProposedMaintenance['priority'])
      : 'medium';
    const title = sanitizeText(raw.title, 140);
    if (!title) return null;
    return {
      kind: 'maintenance.create',
      propertyId: prop.id,
      propertyName: prop.name,
      title,
      description: sanitizeText(raw.description, 400) || title,
      category,
      priority,
      costMad: Math.max(0, Math.round(Number(raw.costMad) || 0)),
      technicianName: sanitizeText(raw.technicianName, 100) || undefined,
      scheduledDate:
        typeof raw.scheduledDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.scheduledDate)
          ? raw.scheduledDate
          : today,
    };
  }

  if (kind === 'bill.pay') {
    if (lookups.bills.length === 0 || lookups.accounts.length === 0) return null;
    const rawBillId = String(raw.billId || '').trim();
    let bill = lookups.bills.find((b) => b.id === rawBillId);
    if (!bill && rawBillId) {
      const needle = rawBillId.toLowerCase();
      bill = lookups.bills.find((b) => b.name.toLowerCase().includes(needle));
    }
    if (!bill) return null;
    const acc = resolveAccount(raw.accountId || bill.accountId, lookups.accounts);
    if (!acc) return null;
    const amount = Math.round(((Number(raw.amount) || bill.amount) || 0) * 100) / 100;
    if (amount <= 0) return null;
    return {
      kind: 'bill.pay',
      billId: bill.id,
      billName: bill.name,
      accountId: acc.id,
      accountName: acc.name,
      amount,
      paidDate: typeof raw.paidDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.paidDate) ? raw.paidDate : today,
    };
  }

  if (kind === 'contract.payout') {
    const rawCid = String(raw.contractId || '').trim();
    let c = lookups.contracts.find((x) => x.id === rawCid);
    if (!c && rawCid) {
      const needle = rawCid.toLowerCase();
      c = lookups.contracts.find((x) => x.guestName.toLowerCase().includes(needle));
    }
    if (!c) return null;
    return {
      kind: 'contract.payout',
      contractId: c.id,
      guestName: c.guestName,
      propertyName: c.propertyName,
      amountMad: c.netMad,
      status: raw.status === 'pending' ? 'pending' : 'paid',
    };
  }

  return null;
}

function extractProposedActions(
  rawReply: string,
  lookups: LookupBundle,
  language: 'fr' | 'en' | 'ar'
): { cleanReply: string; proposedActions: ProposedCopilotAction[] } {
  const re = /```mh_action\s*([\s\S]*?)```/gi;
  const actions: ProposedCopilotAction[] = [];
  let match: RegExpExecArray | null;
  while ((match = re.exec(rawReply)) !== null && actions.length < 2) {
    const snippet = match[1].trim();
    try {
      const parsed = JSON.parse(snippet) as unknown;
      const items = Array.isArray(parsed) ? parsed : [parsed];
      for (const item of items) {
        if (actions.length >= 2) break;
        if (item && typeof item === 'object') {
          const valid = validateSingleAction(item as Record<string, unknown>, lookups, language);
          if (valid) actions.push(valid);
        }
      }
    } catch {
      // Ignore malformed action JSON cleanly
    }
  }
  const cleanReply = rawReply.replace(re, '').trim();
  return { cleanReply, proposedActions: actions };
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
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents,
        generationConfig: {
          maxOutputTokens: 2400,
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
  language: 'fr' | 'en' | 'ar';
  message: string;
  history: unknown;
  currentTab?: string;
}): Promise<GeminiChatResult | GeminiChatError> {
  const t = (fr: string, en: string, ar: string) =>
    params.language === 'ar' ? ar : params.language === 'fr' ? fr : en;
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return {
      ok: false,
      code: 'not_configured',
      message: t(
        'Ajoutez la variable GEMINI_API_KEY sur Vercel (clé gratuite sur aistudio.google.com) pour activer Gemini IA.',
        'Add GEMINI_API_KEY in Vercel environment variables (free key from aistudio.google.com) to enable Gemini AI.',
        'أضف متغير البيئة GEMINI_API_KEY على Vercel (مفتاح مجاني من aistudio.google.com) لتفعيل مساعد Gemini الذكي.'
      ),
    };
  }

  const cleanMsg = sanitizeText(params.message, 3000);
  if (!cleanMsg) {
    return {
      ok: false,
      code: 'bad_request',
      message: t(
        'Le message ne peut pas être vide.',
        'Message cannot be empty.',
        'لا يمكن إرسال رسالة فارغة.'
      ),
    };
  }

  try {
    const { systemInstruction, lookups } = await buildPortfolioContext(
      params.sql,
      params.ownerId,
      params.language,
      sanitizeText(params.currentTab, 40)
    );
    const turns = sanitizeHistory(params.history, cleanMsg);
    const contents = turns.map((turn) => ({
      role: turn.role,
      parts: [{ text: turn.text }],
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
          const { cleanReply, proposedActions } = extractProposedActions(rawReply, lookups, params.language);
          return {
            ok: true,
            reply:
              cleanReply ||
              (proposedActions.length > 0
                ? t(
                    'Voici ce que j’ai préparé pour vous :',
                    'Here is what I prepared for you:',
                    'إليك ما قمت بإعداده لك:'
                  )
                : rawReply),
            model,
            proposedAction: proposedActions[0] ?? null,
            proposedActions,
          };
        }
        return {
          ok: false,
          code: 'provider_error',
          message: t(
            'Gemini n’a retourné aucune réponse exploitable. Reformulez votre question.',
            'Gemini returned an empty response. Please rephrase your question.',
            'لم يُرجع Gemini إجابة صالحة. يرجى إعادة صياغة سؤالك.'
          ),
        };
      }

      const errObj = json.error && typeof json.error === 'object' ? (json.error as Record<string, unknown>) : {};
      lastErrMsg = typeof errObj.message === 'string' ? errObj.message : '';

      if (status === 401 || status === 403) {
        return {
          ok: false,
          code: 'invalid_key',
          message: t(
            'Clé GEMINI_API_KEY invalide ou non autorisée. Vérifiez votre clé Google AI Studio sur Vercel.',
            'GEMINI_API_KEY is invalid or unauthorized. Verify your Google AI Studio key on Vercel.',
            'مفتاح GEMINI_API_KEY غير صالح أو غير مصرح به. يرجى التحقق منه على Vercel.'
          ),
        };
      }

      if (status === 404 || status === 429 || status === 503) {
        continue;
      }
      break;
    }

    if (lastStatus === 429) {
      return {
        ok: false,
        code: 'rate_limited',
        message: t(
          'Limite gratuite Gemini atteinte momentanément. Réessayez dans quelques secondes.',
          'Gemini rate limit reached temporarily. Please retry in a few seconds.',
          'تم بلوغ الحد المجاني لـ Gemini مؤقتًا. يرجى المحاولة بعد ثوانٍ.'
        ),
      };
    }

    console.warn('Gemini API error:', lastStatus, lastErrMsg.slice(0, 180));
    return {
      ok: false,
      code: 'provider_error',
      message: t(
        `Erreur Gemini (HTTP ${lastStatus || 502}). Réessayez.`,
        `Gemini API error (HTTP ${lastStatus || 502}). Please retry.`,
        `حدث خطأ في Gemini (HTTP ${lastStatus || 502}). يرجى المحاولة مجددًا.`
      ),
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    console.warn('askGeminiWithPortfolioContext failed:', err instanceof Error ? err.message : String(err));
    return {
      ok: false,
      code: isAbort ? 'timeout' : 'provider_error',
      message: isAbort
        ? t(
            'Gemini a mis trop de temps à répondre. Réessayez.',
            'Gemini timed out. Please retry.',
            'استغرق Gemini وقتًا أطول من المتوقع. يرجى المحاولة مجددًا.'
          )
        : t(
            'Impossible de contacter Gemini pour le moment.',
            'Could not reach Gemini right now.',
            'تعذّر الاتصال بـ Gemini في الوقت الحالي.'
          ),
    };
  }
}
