import crypto from 'node:crypto';
import {
  type ApiRequest,
  type ApiResponse,
  enforceCsrf,
  enforceRateLimit,
  ensureSchema,
  getSql,
  InvalidJsonError,
  logAudit,
  PayloadTooLargeError,
  readJsonBody,
  requireAdmin,
  sendJson,
} from '../_db.js';
import {
  extractAirbnbRoomId,
  fetchAirbnbPricesViaApify,
  importAirbnbListing,
  isAirbnbPriceSyncConfigured,
} from '../_airbnbImport.js';
import {
  askGeminiWithPortfolioContext,
  getGeminiModel,
  isGeminiConfigured,
} from '../_gemini.js';
import {
  computeOwnerShareMad,
  removeOwnerSettlementFromWallet,
  removeOwnerTransferFromWallet,
  removePayoutFromWallet,
  syncExtraIncomePayoutToWallet,
  syncOwnerTransferToWallet,
} from '../_walletSync.js';
import { seedOwnerPortfolio } from '../_seedPortfolio.js';
import {
  generateOpaqueToken,
  isValidDocumentDataUrl,
  isValidIsoDate,
  isValidMonth,
  isValidSafeHttpsUrl,
  SAFE_ID_REGEX,
  safeInt,
  safeNumber,
  sanitizeText,
} from '../_security.js';

const PROPERTY_TYPES = ['apartment', 'private_room', 'villa', 'studio', 'office', 'commercial', 'warehouse'];
const PROPERTY_STATUSES = ['occupied', 'vacant', 'maintenance'];
const PAYMENT_STATUSES = ['paid', 'partial', 'pending', 'overdue'];
const PAYMENT_METHODS = ['bank_transfer', 'cash', 'check', 'card'];
const EXPENSE_CATEGORIES = ['cleaning', 'utilities', 'internet', 'supplies', 'maintenance', 'syndic', 'insurance', 'tax', 'management', 'other'];
const EXTRA_INCOME_SOURCES = ['airbnb_cancellation', 'airbnb_adjustment', 'direct_cancellation', 'other'];
const PAYOUT_STATUSES = ['pending', 'paid'] as const;
const MONEY_ACCOUNT_TYPES = ['bank', 'cash', 'savings', 'card', 'wallet', 'investment'] as const;
const MONEY_TX_TYPES = ['income', 'expense', 'transfer'] as const;
const MONEY_TX_STATUSES = ['completed', 'pending'] as const;
const MONEY_CURRENCIES = ['MAD', 'EUR', 'USD', 'GBP'] as const;
const MONEY_CATEGORIES = [
  'housing',
  'groceries',
  'dining',
  'transport',
  'bills',
  'shopping',
  'health',
  'subscriptions',
  'taxes',
  'family',
  'travel',
  'business',
  'marrakechhost',
  'salary',
  'freelance',
  'refund',
  'investment',
  'gift',
  'transfer',
  'other',
] as const;
const MONEY_BILL_FREQUENCIES = ['weekly', 'monthly', 'yearly'] as const;
const MONEY_GOAL_ICONS = ['target', 'home', 'car', 'plane', 'shield', 'laptop', 'gem', 'rocket'] as const;
const MAINT_PRIORITIES = ['urgent', 'high', 'medium', 'low'];
const MAINT_STATUSES = ['open', 'in_progress', 'resolved'];
const MAINT_CATEGORIES = ['plumbing', 'electrical', 'hvac', 'carpentry', 'painting', 'elevator', 'security', 'general'];
const ID_DOC_TYPES = ['cin', 'passport', 'rc'];
const LEASE_TYPES = ['residential', 'commercial'];
const LEASE_STATUSES = ['active', 'pending_signature', 'ended'];

function enumOr<T extends string>(val: unknown, allowed: readonly T[], fallback: T): T {
  return typeof val === 'string' && (allowed as readonly string[]).includes(val)
    ? (val as T)
    : fallback;
}

function makeId(prefix: string, ownerId: string): string {
  return `${ownerId.slice(0, 8)}-${prefix}-${crypto.randomBytes(6).toString('hex')}`;
}

async function syncMaintenanceExpenseInDb(
  ownerId: string,
  ticket: {
    id: string;
    propertyId: string;
    title: string;
    costMad: number;
    date: string;
    vendor: string;
  }
) {
  const sql = getSql();
  const existing = await sql`
    SELECT id FROM expenses WHERE owner_id = ${ownerId} AND maintenance_ticket_id = ${ticket.id} LIMIT 1
  `;
  if (ticket.costMad <= 0) {
    if (existing.length > 0) {
      await sql`DELETE FROM expenses WHERE owner_id = ${ownerId} AND maintenance_ticket_id = ${ticket.id}`;
    }
    return;
  }
  const month = ticket.date.slice(0, 7);
  if (existing.length > 0) {
    await sql`
      UPDATE expenses
      SET property_id = ${ticket.propertyId},
          title = ${ticket.title},
          amount_mad = ${ticket.costMad},
          date = ${ticket.date},
          month = ${month},
          vendor = ${ticket.vendor || 'Intervention technique'}
      WHERE id = ${existing[0].id} AND owner_id = ${ownerId}
    `;
  } else {
    const expId = makeId('expm', ownerId);
    await sql`
      INSERT INTO expenses (
        id, owner_id, property_id, category, title, amount_mad, date, month, vendor, maintenance_ticket_id
      )
      VALUES (
        ${expId}, ${ownerId}, ${ticket.propertyId}, 'maintenance', ${ticket.title},
        ${ticket.costMad}, ${ticket.date}, ${month}, ${ticket.vendor || 'Intervention technique'}, ${ticket.id}
      )
    `;
  }
}

function sanitizePhotoList(raw: unknown, fallbackUrl?: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const pushUrl = (candidate: unknown) => {
    const clean = sanitizeText(candidate, 800);
    if (!clean) return;
    if (!(clean.startsWith('asset:') || isValidSafeHttpsUrl(clean))) return;
    if (seen.has(clean) || out.length >= 60) return;
    seen.add(clean);
    out.push(clean);
  };
  if (fallbackUrl) pushUrl(fallbackUrl);
  if (Array.isArray(raw)) {
    for (const item of raw) pushUrl(item);
  }
  return out;
}

function mapProperty(r: Record<string, unknown>) {
  const imageUrl = r.image_url ? String(r.image_url) : undefined;
  const rawPhotos = Array.isArray(r.photos) ? r.photos.map(String).filter(Boolean) : [];
  const photos = rawPhotos.length > 0 ? rawPhotos : imageUrl ? [imageUrl] : [];
  return {
    id: String(r.id),
    name: String(r.name),
    type: String(r.type),
    status: String(r.status),
    city: String(r.city),
    neighborhood: String(r.neighborhood ?? ''),
    address: String(r.address ?? ''),
    surfaceSqm: Number(r.surface_sqm ?? 0),
    rooms: r.rooms !== null && r.rooms !== undefined ? Number(r.rooms) : undefined,
    beds: r.beds !== null && r.beds !== undefined ? Number(r.beds) : undefined,
    bathrooms: r.bathrooms !== null && r.bathrooms !== undefined ? Number(r.bathrooms) : undefined,
    floor: String(r.floor ?? ''),
    baseRentMad: Number(r.base_rent_mad ?? 0),
    syndicMad: Number(r.syndic_mad ?? 0),
    depositMad: Number(r.deposit_mad ?? 0),
    nightlyRateMad: Number(r.nightly_rate_mad ?? 0),
    maxGuests: Number(r.max_guests ?? 4),
    isPublic: r.is_public === undefined ? true : Boolean(r.is_public),
    summaryFr: String(r.summary_fr ?? ''),
    summaryEn: String(r.summary_en ?? ''),
    amenities: Array.isArray(r.amenities) ? r.amenities.map(String) : [],
    notes: String(r.notes ?? ''),
    imageUrl: imageUrl || photos[0] || undefined,
    photos,
    airbnbUrl: r.airbnb_url ? String(r.airbnb_url) : undefined,
    isManagedForOther: Boolean(r.is_managed_for_other),
    ownerLabel: String(r.owner_label ?? ''),
    ownerCommissionPct: Number(r.owner_commission_pct ?? 0),
    airbnbLastSyncedAt: r.airbnb_last_synced_at
      ? r.airbnb_last_synced_at instanceof Date
        ? r.airbnb_last_synced_at.toISOString()
        : String(r.airbnb_last_synced_at)
      : null,
    airbnbSyncStatus: r.airbnb_sync_status ? String(r.airbnb_sync_status) : undefined,
    airbnbSyncError: r.airbnb_sync_error ? String(r.airbnb_sync_error) : undefined,
    airbnbPriceSource: r.airbnb_price_source ? String(r.airbnb_price_source) : undefined,
    googleMapsUrl: r.google_maps_url ? String(r.google_maps_url) : undefined,
    estimatedValueMad:
      r.estimated_value_mad !== null && r.estimated_value_mad !== undefined
        ? Number(r.estimated_value_mad)
        : undefined,
  };
}

function mapTenant(r: Record<string, unknown>) {
  return {
    id: String(r.id),
    fullName: String(r.full_name),
    type: r.type === 'company' ? 'company' : 'individual',
    email: String(r.email ?? ''),
    phone: String(r.phone ?? ''),
    idType: enumOr(r.id_type, ID_DOC_TYPES, 'cin'),
    idNumber: String(r.id_number ?? ''),
    profession: String(r.profession ?? ''),
    idDocumentDataUrl: r.id_document_data_url ? String(r.id_document_data_url) : undefined,
    idDocumentName: r.id_document_name ? String(r.id_document_name) : undefined,
    signatureDataUrl: r.signature_data_url ? String(r.signature_data_url) : undefined,
    onboardedViaLink: Boolean(r.onboarded_via_link),
    createdAt: String(r.created_at ?? ''),
  };
}

function mapLease(r: Record<string, unknown>) {
  return {
    id: String(r.id),
    propertyId: String(r.property_id),
    tenantId: String(r.tenant_id),
    leaseType: enumOr(r.lease_type, LEASE_TYPES, 'residential'),
    startDate: String(r.start_date),
    endDate: String(r.end_date),
    baseRentMad: Number(r.base_rent_mad ?? 0),
    syndicMad: Number(r.syndic_mad ?? 0),
    depositMad: Number(r.deposit_mad ?? 0),
    depositPaid: Boolean(r.deposit_paid),
    dueDay: Number(r.due_day ?? 5),
    status: enumOr(r.status, LEASE_STATUSES, 'active'),
    signedAt: r.signed_at ? String(r.signed_at) : undefined,
    signatureDataUrl: r.signature_data_url ? String(r.signature_data_url) : undefined,
  };
}

function mapPayment(r: Record<string, unknown>) {
  return {
    id: String(r.id),
    leaseId: String(r.lease_id),
    propertyId: String(r.property_id),
    tenantId: String(r.tenant_id),
    month: String(r.month),
    expectedBaseMad: Number(r.expected_base_mad ?? 0),
    expectedSyndicMad: Number(r.expected_syndic_mad ?? 0),
    paidAmountMad: Number(r.paid_amount_mad ?? 0),
    status: enumOr(r.status, PAYMENT_STATUSES, 'pending'),
    paymentMethod: r.payment_method ? enumOr(r.payment_method, PAYMENT_METHODS, 'bank_transfer') : undefined,
    paidDate: r.paid_date ? String(r.paid_date) : undefined,
    reference: r.reference ? String(r.reference) : undefined,
    receiptNumber: r.receipt_number ? String(r.receipt_number) : undefined,
  };
}

function mapExpense(r: Record<string, unknown>) {
  return {
    id: String(r.id),
    propertyId: String(r.property_id),
    category: enumOr(r.category, EXPENSE_CATEGORIES, 'other'),
    title: String(r.title),
    amountMad: Number(r.amount_mad ?? 0),
    date: String(r.date),
    month: String(r.month),
    vendor: r.vendor ? String(r.vendor) : undefined,
    maintenanceTicketId: r.maintenance_ticket_id ? String(r.maintenance_ticket_id) : undefined,
    notes: r.notes ? String(r.notes) : undefined,
  };
}

function mapExtraIncome(r: Record<string, unknown>) {
  return {
    id: String(r.id),
    propertyId: String(r.property_id),
    guestName: String(r.guest_name ?? ''),
    source: enumOr(r.source, EXTRA_INCOME_SOURCES, 'airbnb_cancellation'),
    amountMad: Number(r.amount_mad ?? 0),
    payoutStatus: r.payout_status === 'paid' ? 'paid' : 'pending',
    payoutPaidAt: r.payout_paid_at
      ? r.payout_paid_at instanceof Date
        ? r.payout_paid_at.toISOString()
        : String(r.payout_paid_at)
      : null,
    ownerSettled: Boolean(r.owner_settled),
    ownerSettledAt: r.owner_settled_at
      ? r.owner_settled_at instanceof Date
        ? r.owner_settled_at.toISOString()
        : String(r.owner_settled_at)
      : null,
    date: String(r.date),
    month: String(r.month),
    reference: r.reference ? String(r.reference) : undefined,
    notes: r.notes ? String(r.notes) : undefined,
  };
}

function mapTicket(r: Record<string, unknown>) {
  return {
    id: String(r.id),
    propertyId: String(r.property_id),
    title: String(r.title),
    description: String(r.description ?? ''),
    category: enumOr(r.category, MAINT_CATEGORIES, 'general'),
    priority: enumOr(r.priority, MAINT_PRIORITIES, 'medium'),
    status: enumOr(r.status, MAINT_STATUSES, 'open'),
    reportedDate: String(r.reported_date),
    scheduledDate: r.scheduled_date ? String(r.scheduled_date) : undefined,
    resolvedDate: r.resolved_date ? String(r.resolved_date) : undefined,
    technicianName: r.technician_name ? String(r.technician_name) : undefined,
    technicianPhone: r.technician_phone ? String(r.technician_phone) : undefined,
    costMad: Number(r.cost_mad ?? 0),
  };
}

function mapInvite(r: Record<string, unknown>) {
  return {
    token: String(r.token),
    propertyId: String(r.property_id),
    tenantName: String(r.tenant_name),
    tenantPhone: String(r.tenant_phone ?? ''),
    tenantEmail: String(r.tenant_email ?? ''),
    leaseType: enumOr(r.lease_type, LEASE_TYPES, 'residential'),
    baseRentMad: Number(r.base_rent_mad ?? 0),
    syndicMad: Number(r.syndic_mad ?? 0),
    depositMad: Number(r.deposit_mad ?? 0),
    startDate: String(r.start_date),
    durationMonths: Number(r.duration_months ?? 12),
    status: r.status === 'completed' ? 'completed' : 'pending',
    createdAt: String(r.created_at),
    completedAt: r.completed_at ? String(r.completed_at) : undefined,
    tenantId: r.tenant_id ? String(r.tenant_id) : undefined,
    leaseId: r.lease_id ? String(r.lease_id) : undefined,
  };
}

function mapMoneyAccount(r: Record<string, unknown>) {
  return {
    id: String(r.id),
    name: String(r.name ?? ''),
    type: enumOr(r.type, MONEY_ACCOUNT_TYPES, 'bank'),
    currency: enumOr(r.currency, MONEY_CURRENCIES, 'MAD'),
    initialBalance: Number(r.initial_balance ?? 0),
    color: /^#[0-9a-fA-F]{6}$/.test(String(r.color ?? '')) ? String(r.color) : '#FF385C',
    lastFour: r.last_four ? String(r.last_four) : undefined,
    notes: r.notes ? String(r.notes) : undefined,
    isArchived: Boolean(r.is_archived),
    isPayoutDefault: Boolean(r.is_payout_default),
    includeInTotal: r.include_in_total !== false,
  };
}

function mapMoneyTransaction(r: Record<string, unknown>) {
  return {
    id: String(r.id),
    type: enumOr(r.type, MONEY_TX_TYPES, 'expense'),
    accountId: String(r.account_id),
    toAccountId: r.to_account_id ? String(r.to_account_id) : null,
    category: enumOr(r.category, MONEY_CATEGORIES, 'other'),
    title: String(r.title ?? ''),
    amount: Number(r.amount ?? 0),
    currency: enumOr(r.currency, MONEY_CURRENCIES, 'MAD'),
    amountMad: Number(r.amount_mad ?? r.amount ?? 0),
    status: enumOr(r.status, MONEY_TX_STATUSES, 'completed'),
    date: String(r.date),
    month: String(r.month),
    merchant: r.merchant ? String(r.merchant) : undefined,
    notes: r.notes ? String(r.notes) : undefined,
    sourceType: r.source_type ? String(r.source_type) : undefined,
    sourceId: r.source_id ? String(r.source_id) : undefined,
  };
}

function mapMoneyBudget(r: Record<string, unknown>) {
  return {
    id: String(r.id),
    category: enumOr(r.category, MONEY_CATEGORIES, 'other'),
    monthlyLimitMad: Number(r.monthly_limit_mad ?? 0),
  };
}

function mapMoneyBill(r: Record<string, unknown>) {
  return {
    id: String(r.id),
    name: String(r.name ?? ''),
    category: enumOr(r.category, MONEY_CATEGORIES, 'bills'),
    accountId: r.account_id ? String(r.account_id) : null,
    propertyId: r.property_id ? String(r.property_id) : null,
    amount: Number(r.amount ?? 0),
    currency: enumOr(r.currency, MONEY_CURRENCIES, 'MAD'),
    amountMad: Number(r.amount_mad ?? r.amount ?? 0),
    frequency: enumOr(r.frequency, MONEY_BILL_FREQUENCIES, 'monthly'),
    dueDay: Number(r.due_day ?? 1),
    nextDueDate: String(r.next_due_date ?? ''),
    autoRemind: r.auto_remind !== false,
    isActive: r.is_active !== false,
    lastPaidDate: r.last_paid_date ? String(r.last_paid_date) : null,
    lastPaidMonth: r.last_paid_month ? String(r.last_paid_month) : null,
    notes: r.notes ? String(r.notes) : undefined,
  };
}

function mapMoneyGoal(r: Record<string, unknown>) {
  return {
    id: String(r.id),
    name: String(r.name ?? ''),
    targetAmountMad: Number(r.target_amount_mad ?? 0),
    currentAmountMad: Number(r.current_amount_mad ?? 0),
    linkedAccountId: r.linked_account_id ? String(r.linked_account_id) : null,
    syncWithAccount: Boolean(r.sync_with_account),
    targetDate: r.target_date ? String(r.target_date) : null,
    color: /^#[0-9a-fA-F]{6}$/.test(String(r.color ?? '')) ? String(r.color) : '#7C3AED',
    icon: enumOr(r.icon, MONEY_GOAL_ICONS, 'target'),
    notes: r.notes ? String(r.notes) : undefined,
    isCompleted: Boolean(r.is_completed),
  };
}

function mapOwnerTransfer(r: Record<string, unknown>) {
  return {
    id: String(r.id),
    propertyId: String(r.property_id),
    contractId: r.contract_id ? String(r.contract_id) : null,
    amountMad: Number(r.amount_mad ?? 0),
    accountId: r.account_id ? String(r.account_id) : null,
    accountName: r.account_name ? String(r.account_name) : '',
    isExternal: Boolean(r.is_external),
    date: String(r.transfer_date ?? ''),
    notes: r.notes ? String(r.notes) : undefined,
    createdAt: r.created_at
      ? r.created_at instanceof Date
        ? r.created_at.toISOString()
        : String(r.created_at)
      : undefined,
  };
}

const CAISSE_DEAL_CURRENCIES = ['EUR', 'USD', 'GBP', 'CHF', 'CAD', 'AED', 'SAR', 'OTHER'] as const;

function mapCaisseEntry(r: Record<string, unknown>) {
  const date = String(r.entry_date ?? '');
  return {
    id: String(r.id),
    date,
    month: String(r.month ?? date.slice(0, 7)),
    amountMad: Number(r.amount_mad ?? 0),
    originalAmount: Number(r.original_amount ?? r.amount_mad ?? 0),
    currency: enumOr(r.currency, MONEY_CURRENCIES, 'MAD'),
    notes: r.notes ? String(r.notes) : undefined,
    dealId: r.deal_id ? String(r.deal_id) : null,
    createdAt: r.created_at
      ? r.created_at instanceof Date
        ? r.created_at.toISOString()
        : String(r.created_at)
      : undefined,
  };
}

function mapCaisseDeal(r: Record<string, unknown>) {
  const dealDate = String(r.deal_date ?? '');
  const sellDate = r.sell_date ? String(r.sell_date) : '';
  return {
    id: String(r.id),
    dealDate,
    sellDate: sellDate || undefined,
    month: String(r.month ?? (sellDate || dealDate).slice(0, 7)),
    currency: enumOr(r.currency, CAISSE_DEAL_CURRENCIES, 'EUR'),
    amount: Number(r.amount ?? 0),
    buyRate: Number(r.buy_rate ?? 0),
    sellRate: Number(r.sell_rate ?? 0),
    costMad: Number(r.cost_mad ?? 0),
    revenueMad: Number(r.revenue_mad ?? 0),
    profitMad: Number(r.profit_mad ?? 0),
    status: r.status === 'sold' ? 'sold' : 'open',
    buySource: r.buy_source ? String(r.buy_source) : undefined,
    sellOffice: r.sell_office ? String(r.sell_office) : undefined,
    notes: r.notes ? String(r.notes) : undefined,
    createdAt: r.created_at
      ? r.created_at instanceof Date
        ? r.created_at.toISOString()
        : String(r.created_at)
      : undefined,
    updatedAt: r.updated_at
      ? r.updated_at instanceof Date
        ? r.updated_at.toISOString()
        : String(r.updated_at)
      : undefined,
  };
}

async function fetchFullSnapshot(ownerId: string, ownerName: string, ownerEmail: string) {
  await seedOwnerPortfolio(ownerId, ownerName, ownerEmail, false);
  const sql = getSql();

  const [
    settingsRows,
    props,
    tens,
    leas,
    pays,
    exps,
    extraIncs,
    ownerTrans,
    caisseRows,
    caisseDealRows,
    moneyAccs,
    moneyTxs,
    moneyBuds,
    moneyBills,
    moneyGoals,
    maints,
    invs,
    logs,
  ] = await Promise.all([
    sql`SELECT * FROM landlord_settings WHERE owner_id = ${ownerId} LIMIT 1`,
    sql`SELECT * FROM properties WHERE owner_id = ${ownerId} ORDER BY created_at DESC`,
    sql`SELECT * FROM tenants WHERE owner_id = ${ownerId} ORDER BY created_at DESC`,
    sql`SELECT * FROM leases WHERE owner_id = ${ownerId} ORDER BY created_at DESC`,
    sql`SELECT * FROM rent_payments WHERE owner_id = ${ownerId} ORDER BY month DESC, created_at DESC`,
    sql`SELECT * FROM expenses WHERE owner_id = ${ownerId} ORDER BY date DESC, created_at DESC`,
    sql`SELECT * FROM extra_incomes WHERE owner_id = ${ownerId} ORDER BY date DESC, created_at DESC`,
    sql`SELECT * FROM owner_transfers WHERE owner_id = ${ownerId} ORDER BY transfer_date DESC, created_at DESC`.catch(() => []),
    sql`SELECT * FROM caisse_entries WHERE owner_id = ${ownerId} ORDER BY entry_date DESC, created_at DESC LIMIT 2000`.catch(() => []),
    sql`SELECT * FROM caisse_deals WHERE owner_id = ${ownerId} ORDER BY COALESCE(NULLIF(sell_date, ''), deal_date) DESC, created_at DESC LIMIT 2000`.catch(() => []),
    sql`SELECT * FROM money_accounts WHERE owner_id = ${ownerId} ORDER BY is_archived ASC, created_at ASC`,
    sql`SELECT * FROM money_transactions WHERE owner_id = ${ownerId} ORDER BY date DESC, created_at DESC LIMIT 1000`,
    sql`SELECT * FROM money_budgets WHERE owner_id = ${ownerId} ORDER BY category ASC`,
    sql`SELECT * FROM money_recurring_bills WHERE owner_id = ${ownerId} ORDER BY is_active DESC, next_due_date ASC`,
    sql`SELECT * FROM money_goals WHERE owner_id = ${ownerId} ORDER BY is_completed ASC, created_at ASC`,
    sql`SELECT * FROM maintenance_tickets WHERE owner_id = ${ownerId} ORDER BY reported_date DESC, created_at DESC`,
    sql`SELECT * FROM onboarding_invites WHERE owner_id = ${ownerId} ORDER BY created_at DESC`,
    sql`
      SELECT id, action, target_type, details, created_at
      FROM audit_logs
      WHERE actor_user_id = ${ownerId}
      ORDER BY created_at DESC
      LIMIT 200
    `,
  ]);

  const s = settingsRows[0] ?? {};
  const ratesRaw = (s.exchange_rates && typeof s.exchange_rates === 'object')
    ? (s.exchange_rates as Record<string, unknown>)
    : {};

  return {
    language: s.language === 'ar' ? 'ar' : s.language === 'en' ? 'en' : 'fr',
    currency: enumOr(s.currency, ['MAD', 'EUR', 'USD', 'GBP'], 'MAD'),
    theme: s.theme === 'dark' ? 'dark' : 'light',
    selectedMonth: isValidMonth(s.selected_month) ? s.selected_month : '2026-12',
    customMonths: Array.isArray(s.custom_months) ? s.custom_months.filter(isValidMonth) : [],
    exchangeRates: {
      MAD: 1,
      EUR: safeNumber(ratesRaw.EUR, 1 / 10.85, 0.0001, 100),
      USD: safeNumber(ratesRaw.USD, 1 / 10.0, 0.0001, 100),
      GBP: safeNumber(ratesRaw.GBP, 1 / 12.75, 0.0001, 100),
    },
    landlord: {
      name: String(s.name ?? ownerName),
      company: String(s.company ?? ''),
      legalName: String(s.legal_name ?? ''),
      aeNumber: String(s.ae_number ?? ''),
      taxId: String(s.tax_id ?? ''),
      businessTax: String(s.business_tax ?? ''),
      city: String(s.city ?? 'Casablanca'),
      address: String(s.address ?? ''),
      phone: String(s.phone ?? ''),
      email: String(s.email ?? ownerEmail),
      ice: String(s.ice ?? ''),
      rib: String(s.rib ?? ''),
    },
    properties: props.map(mapProperty),
    tenants: tens.map(mapTenant),
    leases: leas.map(mapLease),
    payments: pays.map(mapPayment),
    expenses: exps.map(mapExpense),
    extraIncomes: extraIncs.map(mapExtraIncome),
    ownerTransfers: (ownerTrans as Array<Record<string, unknown>>).map(mapOwnerTransfer),
    caisseEntries: (caisseRows as Array<Record<string, unknown>>).map(mapCaisseEntry),
    caisseDeals: (caisseDealRows as Array<Record<string, unknown>>).map(mapCaisseDeal),
    caisseMonthlyGoalMad: Math.max(0, Number(s.caisse_monthly_goal_mad ?? 0)),
    moneyAccounts: moneyAccs.map(mapMoneyAccount),
    moneyTransactions: moneyTxs.map(mapMoneyTransaction),
    moneyBudgets: moneyBuds.map(mapMoneyBudget),
    moneyBills: moneyBills.map(mapMoneyBill),
    moneyGoals: moneyGoals.map(mapMoneyGoal),
    maintenance: maints.map(mapTicket),
    onboardingInvites: invs.map(mapInvite),
    auditLog: logs.map((r) => ({
      id: String(r.id),
      timestamp: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
      action: String(r.action),
      entity: String(r.target_type ?? ''),
      summary: String(r.details ?? ''),
    })),
  };
}

function isValidCronAuth(req: ApiRequest): boolean {
  const secret = (process.env.CRON_SECRET || '').trim();
  if (!secret) return false;
  const authHeader = String(req.headers.authorization || '').trim();
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(authHeader);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function syncPropertiesAirbnbPrices(
  sql: ReturnType<typeof getSql>,
  rows: Array<Record<string, unknown>>
): Promise<{
  ok: boolean;
  code?: string;
  message?: string;
  updated: Array<{ id: string; name: string; nightlyRateMad: number; sourceLabel: string }>;
  skipped: number;
  failed: number;
}> {
  const targets = rows
    .map((r) => ({
      id: String(r.id),
      name: String(r.name ?? ''),
      airbnbUrl: String(r.airbnb_url ?? '').trim(),
      roomId: extractAirbnbRoomId(String(r.airbnb_url ?? '').trim()),
    }))
    .filter((t) => Boolean(t.roomId));

  if (targets.length === 0) {
    return { ok: true, updated: [], skipped: rows.length, failed: 0 };
  }

  const syncRes = await fetchAirbnbPricesViaApify(targets.map((t) => t.airbnbUrl));
  if (!syncRes.ok) {
    const errCode = syncRes.code;
    const errMsg = sanitizeText(syncRes.message, 260);
    await Promise.all(
      targets.map((t) =>
        sql`
          UPDATE properties
          SET airbnb_sync_status = ${errCode},
              airbnb_sync_error = ${errMsg},
              updated_at = NOW()
          WHERE id = ${t.id}
        `
      )
    );
    return { ok: false, code: errCode, message: syncRes.message, updated: [], skipped: 0, failed: targets.length };
  }

  const updated: Array<{ id: string; name: string; nightlyRateMad: number; sourceLabel: string }> = [];
  let failed = 0;

  await Promise.all(
    targets.map(async (t) => {
      const q = t.roomId ? syncRes.quotesByRoomId[t.roomId] : undefined;
      if (!q) {
        failed += 1;
        await sql`
          UPDATE properties
          SET airbnb_sync_status = 'unavailable',
              airbnb_sync_error = 'No open-date quote returned by Airbnb for this listing.',
              airbnb_last_synced_at = NOW(),
              updated_at = NOW()
          WHERE id = ${t.id}
        `;
        return;
      }
      updated.push({
        id: t.id,
        name: t.name,
        nightlyRateMad: q.nightlyRateMad,
        sourceLabel: q.sourceLabel,
      });
      await sql`
        UPDATE properties
        SET nightly_rate_mad = ${q.nightlyRateMad},
            airbnb_sync_status = 'ok',
            airbnb_sync_error = '',
            airbnb_price_source = ${q.sourceLabel},
            airbnb_last_synced_at = NOW(),
            updated_at = NOW()
        WHERE id = ${t.id}
      `;
    })
  );

  return {
    ok: true,
    updated,
    skipped: Math.max(0, rows.length - targets.length),
    failed,
  };
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  try {
    // Vercel Cron (daily) or external scheduler (e.g. cron-job.org) for automatic Airbnb price sync
    const cronParam = new URL(req.url || '/', 'http://localhost').searchParams.get('cron');
    if (req.method === 'GET' && cronParam === 'airbnb_prices') {
      if (!isValidCronAuth(req)) {
        return sendJson(res, 401, { error: 'unauthorized_cron' });
      }
      await ensureSchema();
      const sql = getSql();
      const rows = (await sql`
        SELECT id, owner_id, name, airbnb_url
        FROM properties
        WHERE airbnb_url <> ''
        ORDER BY updated_at ASC
        LIMIT 50
      `) as Array<Record<string, unknown>>;
      const summary = await syncPropertiesAirbnbPrices(sql, rows);
      return sendJson(res, summary.ok ? 200 : summary.code === 'not_configured' ? 503 : 502, summary);
    }

    const admin = await requireAdmin(req, res);
    if (!admin) return;
    if (!enforceCsrf(req, res)) return;

    const ownerId = admin.id;
    const sql = getSql();

    // GET full portfolio snapshot from PostgreSQL
    if (req.method === 'GET') {
      const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
      return sendJson(res, 200, { state });
    }

    // PATCH landlord settings & preferences
    if (req.method === 'PATCH') {
      const body = await readJsonBody<Record<string, unknown>>(req, 64 * 1024);
      await seedOwnerPortfolio(ownerId, admin.fullName, admin.email, false);

      const curRows = await sql`SELECT * FROM landlord_settings WHERE owner_id = ${ownerId} LIMIT 1`;
      const cur = curRows[0] ?? {};
      const landlordPatch =
        body.landlord && typeof body.landlord === 'object'
          ? (body.landlord as Record<string, unknown>)
          : null;

      const name = landlordPatch ? sanitizeText(landlordPatch.name, 140) || String(cur.name) : String(cur.name);
      const company = landlordPatch ? sanitizeText(landlordPatch.company, 160) : String(cur.company);
      const legalName = landlordPatch && landlordPatch.legalName !== undefined ? sanitizeText(landlordPatch.legalName, 160) : String(cur.legal_name ?? '');
      const aeNumber = landlordPatch && landlordPatch.aeNumber !== undefined ? sanitizeText(landlordPatch.aeNumber, 60) : String(cur.ae_number ?? '');
      const taxId = landlordPatch && landlordPatch.taxId !== undefined ? sanitizeText(landlordPatch.taxId, 40) : String(cur.tax_id ?? '');
      const businessTax = landlordPatch && landlordPatch.businessTax !== undefined ? sanitizeText(landlordPatch.businessTax, 40) : String(cur.business_tax ?? '');
      const city = landlordPatch ? sanitizeText(landlordPatch.city, 80) : String(cur.city);
      const address = landlordPatch ? sanitizeText(landlordPatch.address, 260) : String(cur.address);
      const phone = landlordPatch ? sanitizeText(landlordPatch.phone, 40) : String(cur.phone);
      const email = landlordPatch ? sanitizeText(landlordPatch.email, 254) : String(cur.email);
      const ice = landlordPatch ? sanitizeText(landlordPatch.ice, 40) : String(cur.ice);
      const rib = landlordPatch ? sanitizeText(landlordPatch.rib, 100) : String(cur.rib);

      const language = body.language === 'en' || body.language === 'fr' || body.language === 'ar' ? body.language : String(cur.language ?? 'fr');
      const currency = enumOr(body.currency, ['MAD', 'EUR', 'USD', 'GBP'], enumOr(cur.currency, ['MAD', 'EUR', 'USD', 'GBP'], 'MAD'));
      const theme = body.theme === 'dark' || body.theme === 'light' ? body.theme : String(cur.theme ?? 'light');
      const selectedMonth = isValidMonth(body.selectedMonth) ? body.selectedMonth : String(cur.selected_month ?? '2026-12');

      let exchangeRates = cur.exchange_rates ?? { MAD: 1, EUR: 1 / 10.85, USD: 1 / 10.0, GBP: 1 / 12.75 };
      if (body.exchangeRates && typeof body.exchangeRates === 'object') {
        const er = body.exchangeRates as Record<string, unknown>;
        exchangeRates = {
          MAD: 1,
          EUR: safeNumber(er.EUR, 1 / 10.85, 0.0001, 100),
          USD: safeNumber(er.USD, 1 / 10.0, 0.0001, 100),
          GBP: safeNumber(er.GBP, 1 / 12.75, 0.0001, 100),
        };
      }

      let customMonths = Array.isArray(cur.custom_months) ? cur.custom_months : [];
      if (Array.isArray(body.customMonths)) {
        customMonths = Array.from(new Set(body.customMonths.filter(isValidMonth))).sort().slice(0, 120);
      }

      await sql`
        UPDATE landlord_settings
        SET name = ${name},
            company = ${company},
            legal_name = ${legalName},
            ae_number = ${aeNumber},
            tax_id = ${taxId},
            business_tax = ${businessTax},
            city = ${city},
            address = ${address},
            phone = ${phone},
            email = ${email},
            ice = ${ice},
            rib = ${rib},
            language = ${language},
            currency = ${currency},
            theme = ${theme},
            selected_month = ${selectedMonth},
            exchange_rates = ${JSON.stringify(exchangeRates)}::jsonb,
            custom_months = ${JSON.stringify(customMonths)}::jsonb,
            updated_at = NOW()
        WHERE owner_id = ${ownerId}
      `;

      if (landlordPatch || body.exchangeRates) {
        await logAudit(
          { id: admin.id, email: admin.email },
          'settings.update',
          'landlord_settings',
          ownerId,
          landlordPatch ? 'Updated landlord profile in PostgreSQL' : 'Updated exchange rates in PostgreSQL'
        );
      }

      const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
      return sendJson(res, 200, { state });
    }

    // POST mutations (all entity CRUD + bulk operations + reset)
    if (req.method === 'POST') {
      const body = await readJsonBody<Record<string, unknown>>(req, 5 * 1024 * 1024);
      const action = sanitizeText(body.action, 60);
      const data = (body.data && typeof body.data === 'object' ? body.data : {}) as Record<string, unknown>;
      const id = sanitizeText(body.id, 120);

      await seedOwnerPortfolio(ownerId, admin.fullName, admin.email, false);

      // Reset to demo dataset
      if (action === 'reset_demo') {
        await seedOwnerPortfolio(ownerId, admin.fullName, admin.email, true);
        await logAudit({ id: admin.id, email: admin.email }, 'system.reset', 'workspace', ownerId, 'Reset portfolio to demo dataset in PostgreSQL');
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 200, { state });
      }

      // Import public listing metadata from an Airbnb link (SSRF-safe, rate-limited, no CAPTCHA bypass)
      if (action === 'airbnb.import') {
        if (!(await enforceRateLimit(req, res, 'airbnb:import', admin.id, 15, 300))) return;
        const url = sanitizeText(data.url, 1000);
        const result = await importAirbnbListing(url);
        if (!result.ok) {
          console.warn(`airbnb.import failed error=${result.error} blocked=${result.blocked} host=${(() => { try { return new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`).hostname; } catch { return 'invalid'; } })()}`);
          return sendJson(res, result.blocked ? 422 : 400, {
            error: result.error,
            blocked: result.blocked,
            message: result.message,
          });
        }
        // If Airbnb SSR HTML didn't include a nightly price and Apify is configured, fetch live price automatically
        if (!result.listing.nightlyRateMad && isAirbnbPriceSyncConfigured()) {
          const priceRes = await fetchAirbnbPricesViaApify([result.listing.sourceUrl || url], { timeoutMs: 25_000 });
          const roomId = result.listing.roomId || extractAirbnbRoomId(result.listing.sourceUrl || url);
          if (priceRes.ok && roomId && priceRes.quotesByRoomId[roomId]) {
            result.listing.nightlyRateMad = priceRes.quotesByRoomId[roomId].nightlyRateMad;
          }
        }
        await logAudit(
          { id: admin.id, email: admin.email },
          'property.airbnb_import',
          'property',
          'import',
          `Imported metadata from Airbnb listing "${result.listing.name}" (${result.listing.photos.length} photos${result.listing.nightlyRateMad ? `, ${result.listing.nightlyRateMad} MAD/night` : ''})`
        );
        return sendJson(res, 200, { listing: result.listing });
      }

      // Live Airbnb nightly price sync for a single property
      if (action === 'airbnb.sync_price') {
        if (!(await enforceRateLimit(req, res, 'airbnb:sync', admin.id, 20, 300))) return;
        if (!id || !SAFE_ID_REGEX.test(id)) {
          return sendJson(res, 400, { error: 'invalid_id', message: 'Invalid property ID.' });
        }
        const rows = (await sql`
          SELECT id, name, airbnb_url
          FROM properties
          WHERE id = ${id} AND owner_id = ${ownerId}
          LIMIT 1
        `) as Array<Record<string, unknown>>;
        if (!rows[0]) {
          return sendJson(res, 404, { error: 'not_found', message: 'Property not found.' });
        }
        if (!String(rows[0].airbnb_url ?? '').trim()) {
          return sendJson(res, 400, {
            error: 'missing_airbnb_url',
            message: 'Add an Airbnb room link on this property first.',
          });
        }
        const summary = await syncPropertiesAirbnbPrices(sql, rows);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        if (!summary.ok) {
          return sendJson(res, summary.code === 'not_configured' ? 503 : 502, {
            error: summary.code,
            message: summary.message,
            summary,
            state,
          });
        }
        if (summary.updated.length > 0) {
          await logAudit(
            { id: admin.id, email: admin.email },
            'property.airbnb_price_sync',
            'property',
            id,
            `Synced Airbnb price for "${summary.updated[0].name}" -> ${summary.updated[0].nightlyRateMad} MAD/night (${summary.updated[0].sourceLabel})`
          );
        }
        return sendJson(res, 200, { ok: true, summary, state });
      }

      // Live Airbnb nightly price sync for ALL owner properties linked to Airbnb
      if (action === 'airbnb.sync_all_prices') {
        if (!(await enforceRateLimit(req, res, 'airbnb:sync_all', admin.id, 6, 300))) return;
        const rows = (await sql`
          SELECT id, name, airbnb_url
          FROM properties
          WHERE owner_id = ${ownerId} AND airbnb_url <> ''
          ORDER BY updated_at ASC
          LIMIT 40
        `) as Array<Record<string, unknown>>;
        if (rows.length === 0) {
          return sendJson(res, 400, {
            error: 'no_airbnb_properties',
            message: 'No properties have an Airbnb link yet.',
          });
        }
        const summary = await syncPropertiesAirbnbPrices(sql, rows);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        if (!summary.ok) {
          return sendJson(res, summary.code === 'not_configured' ? 503 : 502, {
            error: summary.code,
            message: summary.message,
            summary,
            state,
          });
        }
        await logAudit(
          { id: admin.id, email: admin.email },
          'property.airbnb_price_sync_all',
          'workspace',
          ownerId,
          `Synced ${summary.updated.length}/${rows.length} Airbnb property prices (${summary.failed} unavailable)`
        );
        return sendJson(res, 200, { ok: true, summary, state });
      }

      // Live exact-date Airbnb quote for contract composer (does NOT overwrite listing's default nightly rate)
      if (action === 'airbnb.quote_dates') {
        if (!(await enforceRateLimit(req, res, 'airbnb:quote_dates', admin.id, 20, 300))) return;
        if (!id || !SAFE_ID_REGEX.test(id)) {
          return sendJson(res, 400, { error: 'invalid_id', message: 'Invalid property ID.' });
        }
        const checkIn = sanitizeText(data.checkIn, 12);
        const checkOut = sanitizeText(data.checkOut, 12);
        const dateRe = /^\d{4}-\d{2}-\d{2}$/;
        if (!dateRe.test(checkIn) || !dateRe.test(checkOut) || checkOut <= checkIn) {
          return sendJson(res, 400, {
            error: 'invalid_dates',
            message: 'Select a valid check-in and check-out date range.',
          });
        }
        const rows = (await sql`
          SELECT id, name, airbnb_url
          FROM properties
          WHERE id = ${id} AND owner_id = ${ownerId}
          LIMIT 1
        `) as Array<Record<string, unknown>>;
        const airbnbUrl = String(rows[0]?.airbnb_url ?? '').trim();
        const roomId = extractAirbnbRoomId(airbnbUrl);
        if (!rows[0] || !roomId) {
          return sendJson(res, 400, {
            error: 'missing_airbnb_url',
            message: 'This property has no linked Airbnb room URL.',
          });
        }
        const quoteRes = await fetchAirbnbPricesViaApify([airbnbUrl], {
          checkIn,
          checkOut,
          timeoutMs: 25_000,
          disableFallback: true,
        });
        if (!quoteRes.ok) {
          return sendJson(res, quoteRes.code === 'not_configured' ? 503 : 502, {
            error: quoteRes.code,
            message: quoteRes.message,
          });
        }
        const q = quoteRes.quotesByRoomId[roomId];
        if (!q) {
          return sendJson(res, 404, {
            error: 'unavailable',
            message: 'Airbnb returned no open price for those exact dates.',
          });
        }
        const nights = Math.max(
          1,
          Math.round((Date.parse(`${checkOut}T00:00:00Z`) - Date.parse(`${checkIn}T00:00:00Z`)) / 86_400_000)
        );
        const totalMad = Math.round(q.nightlyRateMad * nights);
        return sendJson(res, 200, {
          ok: true,
          quote: {
            ...q,
            nights,
            totalMad,
          },
        });
      }

      // ---- GEMINI AI ASSISTANT ----
      if (action === 'assistant.status') {
        return sendJson(res, 200, {
          configured: isGeminiConfigured(),
          model: getGeminiModel(),
        });
      }

      if (action === 'assistant.chat') {
        if (!(await enforceRateLimit(req, res, 'assistant:chat', admin.id, 30, 300))) return;
        const lang = data.language === 'ar' ? 'ar' : data.language === 'en' ? 'en' : 'fr';
        const message = sanitizeText(data.message, 3000);
        const currentTab = sanitizeText(data.currentTab, 40);
        const result = await askGeminiWithPortfolioContext({
          sql,
          ownerId,
          language: lang,
          message,
          history: data.history,
          currentTab,
        });
        if (!result.ok) {
          const httpCode =
            result.code === 'not_configured'
              ? 503
              : result.code === 'bad_request'
                ? 400
                : result.code === 'rate_limited'
                  ? 429
                  : result.code === 'invalid_key'
                    ? 401
                    : 502;
          return sendJson(res, httpCode, {
            error: result.code,
            configured: result.code !== 'not_configured',
            message: result.message,
          });
        }
        return sendJson(res, 200, {
          ok: true,
          reply: result.reply,
          model: result.model,
          proposedAction: result.proposedAction ?? null,
          proposedActions: result.proposedActions ?? (result.proposedAction ? [result.proposedAction] : []),
          timestamp: new Date().toISOString(),
        });
      }

      // ---- PROPERTIES ----
      if (action === 'property.create') {
        const newId = makeId('prop', ownerId);
        const name = sanitizeText(data.name, 160);
        if (!name) return sendJson(res, 400, { error: 'invalid_name' });
        const imgRaw = sanitizeText(data.imageUrl, 800);
        const safeImgInitial = imgRaw.startsWith('asset:') || isValidSafeHttpsUrl(imgRaw) ? imgRaw : '';
        const safePhotos = sanitizePhotoList(data.photos, safeImgInitial);
        const safeImg = safeImgInitial || safePhotos[0] || '';
        const airbnbRaw = sanitizeText(data.airbnbUrl, 800);
        const safeAirbnbUrl = isValidSafeHttpsUrl(airbnbRaw) ? airbnbRaw : '';
        const mapsRaw = sanitizeText(data.googleMapsUrl, 800);
        const safeMapsUrl = isValidSafeHttpsUrl(mapsRaw) ? mapsRaw : '';
        const amenities = Array.isArray(data.amenities) ? data.amenities.map((a) => sanitizeText(a, 80)).filter(Boolean).slice(0, 30) : [];
        const isManagedForOther = Boolean(data.isManagedForOther);
        const ownerLabel = sanitizeText(data.ownerLabel, 80);
        const rawComm = Number(data.ownerCommissionPct ?? 0);
        const ownerCommissionPct = Number.isFinite(rawComm) ? Math.max(0, Math.min(100, Math.round(rawComm * 100) / 100)) : 0;

        await sql`
          INSERT INTO properties (
            id, owner_id, name, type, status, city, neighborhood, address,
            surface_sqm, rooms, beds, bathrooms, floor, base_rent_mad, syndic_mad, deposit_mad,
            nightly_rate_mad, max_guests, is_public, summary_fr, summary_en,
            amenities, notes, image_url, photos, airbnb_url, google_maps_url, estimated_value_mad,
            is_managed_for_other, owner_label, owner_commission_pct
          )
          VALUES (
            ${newId}, ${ownerId}, ${name},
            ${enumOr(data.type, PROPERTY_TYPES, 'apartment')},
            ${enumOr(data.status, PROPERTY_STATUSES, 'vacant')},
            ${sanitizeText(data.city, 80) || 'Marrakech'},
            ${sanitizeText(data.neighborhood, 120)},
            ${sanitizeText(data.address, 260)},
            ${safeInt(data.surfaceSqm, 0, 0, 100000)},
            ${data.rooms !== undefined && data.rooms !== null ? safeInt(data.rooms, 1, 0, 200) : null},
            ${data.beds !== undefined && data.beds !== null ? safeInt(data.beds, 1, 0, 200) : null},
            ${data.bathrooms !== undefined && data.bathrooms !== null ? safeInt(data.bathrooms, 1, 0, 100) : null},
            ${sanitizeText(data.floor, 60)},
            ${safeInt(data.baseRentMad, 0, 0, 50_000_000)},
            ${safeInt(data.syndicMad, 0, 0, 10_000_000)},
            ${safeInt(data.depositMad, 0, 0, 100_000_000)},
            ${safeInt(data.nightlyRateMad, 0, 0, 500_000)},
            ${safeInt(data.maxGuests, 4, 1, 50)},
            ${data.isPublic === undefined ? true : Boolean(data.isPublic)},
            ${sanitizeText(data.summaryFr, 1200)},
            ${sanitizeText(data.summaryEn, 1200)},
            ${JSON.stringify(amenities)}::jsonb,
            ${sanitizeText(data.notes, 2000)},
            ${safeImg},
            ${JSON.stringify(safePhotos)}::jsonb,
            ${safeAirbnbUrl},
            ${safeMapsUrl},
            ${data.estimatedValueMad !== undefined ? safeInt(data.estimatedValueMad, 0, 0, 1_000_000_000) : null},
            ${isManagedForOther},
            ${ownerLabel},
            ${ownerCommissionPct}
          )
        `;
        await logAudit({ id: admin.id, email: admin.email }, 'property.create', 'property', newId, `Created property "${name}" (${safePhotos.length} photos)`);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 201, { state, id: newId });
      }

      if (action === 'property.update' && SAFE_ID_REGEX.test(id)) {
        const curRows = await sql`SELECT * FROM properties WHERE id = ${id} AND owner_id = ${ownerId} LIMIT 1`;
        if (!curRows[0]) return sendJson(res, 404, { error: 'not_found' });
        const cur = curRows[0];
        const imgRaw = data.imageUrl !== undefined ? sanitizeText(data.imageUrl, 800) : String(cur.image_url ?? '');
        const safeImgInitial = imgRaw.startsWith('asset:') || isValidSafeHttpsUrl(imgRaw) ? imgRaw : String(cur.image_url ?? '');
        const safePhotos =
          data.photos !== undefined
            ? sanitizePhotoList(data.photos, safeImgInitial)
            : sanitizePhotoList(cur.photos, safeImgInitial);
        const safeImg = safeImgInitial || safePhotos[0] || '';
        const airbnbRaw = data.airbnbUrl !== undefined ? sanitizeText(data.airbnbUrl, 800) : String(cur.airbnb_url ?? '');
        const safeAirbnbUrl = airbnbRaw === '' ? '' : isValidSafeHttpsUrl(airbnbRaw) ? airbnbRaw : String(cur.airbnb_url ?? '');
        const mapsRaw = data.googleMapsUrl !== undefined ? sanitizeText(data.googleMapsUrl, 800) : String(cur.google_maps_url ?? '');
        const safeMapsUrl = mapsRaw === '' ? '' : isValidSafeHttpsUrl(mapsRaw) ? mapsRaw : String(cur.google_maps_url ?? '');
        const amenities = Array.isArray(data.amenities)
          ? data.amenities.map((a) => sanitizeText(a, 80)).filter(Boolean).slice(0, 30)
          : cur.amenities;
        const isManagedForOther =
          data.isManagedForOther !== undefined ? Boolean(data.isManagedForOther) : Boolean(cur.is_managed_for_other);
        const ownerLabel =
          data.ownerLabel !== undefined ? sanitizeText(data.ownerLabel, 80) : String(cur.owner_label ?? '');
        const rawComm = data.ownerCommissionPct !== undefined ? Number(data.ownerCommissionPct) : Number(cur.owner_commission_pct ?? 0);
        const ownerCommissionPct = Number.isFinite(rawComm) ? Math.max(0, Math.min(100, Math.round(rawComm * 100) / 100)) : 0;

        await sql`
          UPDATE properties
          SET name = ${data.name !== undefined ? sanitizeText(data.name, 160) || String(cur.name) : String(cur.name)},
              type = ${enumOr(data.type, PROPERTY_TYPES, enumOr(cur.type, PROPERTY_TYPES, 'apartment'))},
              status = ${enumOr(data.status, PROPERTY_STATUSES, enumOr(cur.status, PROPERTY_STATUSES, 'vacant'))},
              city = ${data.city !== undefined ? sanitizeText(data.city, 80) : String(cur.city)},
              neighborhood = ${data.neighborhood !== undefined ? sanitizeText(data.neighborhood, 120) : String(cur.neighborhood)},
              address = ${data.address !== undefined ? sanitizeText(data.address, 260) : String(cur.address)},
              surface_sqm = ${data.surfaceSqm !== undefined ? safeInt(data.surfaceSqm, 0, 0, 100000) : Number(cur.surface_sqm)},
              rooms = ${data.rooms !== undefined ? (data.rooms === null ? null : safeInt(data.rooms, 1, 0, 200)) : cur.rooms},
              beds = ${data.beds !== undefined ? (data.beds === null ? null : safeInt(data.beds, 1, 0, 200)) : cur.beds},
              bathrooms = ${data.bathrooms !== undefined ? (data.bathrooms === null ? null : safeInt(data.bathrooms, 1, 0, 100)) : cur.bathrooms},
              floor = ${data.floor !== undefined ? sanitizeText(data.floor, 60) : String(cur.floor)},
              base_rent_mad = ${data.baseRentMad !== undefined ? safeInt(data.baseRentMad, 0, 0, 50_000_000) : Number(cur.base_rent_mad)},
              syndic_mad = ${data.syndicMad !== undefined ? safeInt(data.syndicMad, 0, 0, 10_000_000) : Number(cur.syndic_mad)},
              deposit_mad = ${data.depositMad !== undefined ? safeInt(data.depositMad, 0, 0, 100_000_000) : Number(cur.deposit_mad)},
              nightly_rate_mad = ${data.nightlyRateMad !== undefined ? safeInt(data.nightlyRateMad, 0, 0, 500_000) : Number(cur.nightly_rate_mad ?? 0)},
              max_guests = ${data.maxGuests !== undefined ? safeInt(data.maxGuests, 4, 1, 50) : Number(cur.max_guests ?? 4)},
              is_public = ${data.isPublic !== undefined ? Boolean(data.isPublic) : Boolean(cur.is_public ?? true)},
              summary_fr = ${data.summaryFr !== undefined ? sanitizeText(data.summaryFr, 1200) : String(cur.summary_fr ?? '')},
              summary_en = ${data.summaryEn !== undefined ? sanitizeText(data.summaryEn, 1200) : String(cur.summary_en ?? '')},
              amenities = ${JSON.stringify(amenities)}::jsonb,
              notes = ${data.notes !== undefined ? sanitizeText(data.notes, 2000) : String(cur.notes)},
              image_url = ${safeImg},
              photos = ${JSON.stringify(safePhotos)}::jsonb,
              airbnb_url = ${safeAirbnbUrl},
              google_maps_url = ${safeMapsUrl},
              estimated_value_mad = ${data.estimatedValueMad !== undefined ? safeInt(data.estimatedValueMad, 0, 0, 1_000_000_000) : cur.estimated_value_mad},
              is_managed_for_other = ${isManagedForOther},
              owner_label = ${ownerLabel},
              owner_commission_pct = ${ownerCommissionPct},
              updated_at = NOW()
          WHERE id = ${id} AND owner_id = ${ownerId}
        `;
        await logAudit({ id: admin.id, email: admin.email }, 'property.update', 'property', id, `Updated property ${id} (${safePhotos.length} photos)`);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 200, { state });
      }

      if (action === 'property.delete' && SAFE_ID_REGEX.test(id)) {
        await sql`DELETE FROM properties WHERE id = ${id} AND owner_id = ${ownerId}`;
        await logAudit({ id: admin.id, email: admin.email }, 'property.delete', 'property', id, `Deleted property ${id}`);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 200, { state });
      }

      if (action === 'property.duplicate' && SAFE_ID_REGEX.test(id)) {
        const curRows = await sql`SELECT * FROM properties WHERE id = ${id} AND owner_id = ${ownerId} LIMIT 1`;
        if (!curRows[0]) return sendJson(res, 404, { error: 'not_found' });
        const src = curRows[0];
        const copyId = makeId('prop', ownerId);
        await sql`
          INSERT INTO properties (
            id, owner_id, name, type, status, city, neighborhood, address,
            surface_sqm, rooms, beds, bathrooms, floor, base_rent_mad, syndic_mad, deposit_mad,
            nightly_rate_mad, max_guests, is_public, summary_fr, summary_en,
            amenities, notes, image_url, photos, airbnb_url, google_maps_url, estimated_value_mad
          )
          VALUES (
            ${copyId}, ${ownerId}, ${`${String(src.name)} (Copy)`}, ${src.type}, 'vacant',
            ${src.city}, ${src.neighborhood}, ${src.address}, ${src.surface_sqm}, ${src.rooms},
            ${src.beds}, ${src.bathrooms}, ${src.floor}, ${src.base_rent_mad}, ${src.syndic_mad}, ${src.deposit_mad},
            ${src.nightly_rate_mad ?? 0}, ${src.max_guests ?? 4}, ${Boolean(src.is_public ?? true)},
            ${String(src.summary_fr ?? '')}, ${String(src.summary_en ?? '')},
            ${JSON.stringify(src.amenities ?? [])}::jsonb, ${src.notes}, ${src.image_url},
            ${JSON.stringify(src.photos ?? [])}::jsonb, ${String(src.airbnb_url ?? '')}, ${String(src.google_maps_url ?? '')}, ${src.estimated_value_mad}
          )
        `;
        await logAudit({ id: admin.id, email: admin.email }, 'property.duplicate', 'property', copyId, `Duplicated "${src.name}"`);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 201, { state, id: copyId });
      }

      if (action === 'property.bulk_status') {
        const ids = Array.isArray(data.ids) ? data.ids.map(String).filter((x) => SAFE_ID_REGEX.test(x)).slice(0, 200) : [];
        const status = enumOr(data.status, PROPERTY_STATUSES, 'vacant');
        for (const pid of ids) {
          await sql`UPDATE properties SET status = ${status}, updated_at = NOW() WHERE id = ${pid} AND owner_id = ${ownerId}`;
        }
        await logAudit({ id: admin.id, email: admin.email }, 'property.bulk_status', 'properties', String(ids.length), `Set ${ids.length} properties to ${status}`);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 200, { state });
      }

      // ---- TENANTS ----
      if (action === 'tenant.create') {
        const newId = makeId('ten', ownerId);
        const fullName = sanitizeText(data.fullName, 160);
        if (!fullName) return sendJson(res, 400, { error: 'invalid_name' });
        const docUrl = data.idDocumentDataUrl ? String(data.idDocumentDataUrl) : null;
        const sigUrl = data.signatureDataUrl ? String(data.signatureDataUrl) : null;
        if (!isValidDocumentDataUrl(docUrl, 4 * 1024 * 1024, false) || !isValidDocumentDataUrl(sigUrl, 512 * 1024, true)) {
          return sendJson(res, 400, { error: 'invalid_file_type' });
        }
        const createdAt = new Date().toISOString().slice(0, 10);
        await sql`
          INSERT INTO tenants (
            id, owner_id, full_name, type, email, phone, id_type, id_number,
            profession, id_document_data_url, id_document_name, signature_data_url, onboarded_via_link, created_at
          )
          VALUES (
            ${newId}, ${ownerId}, ${fullName}, ${data.type === 'company' ? 'company' : 'individual'},
            ${sanitizeText(data.email, 254)}, ${sanitizeText(data.phone, 40)},
            ${enumOr(data.idType, ID_DOC_TYPES, 'cin')}, ${sanitizeText(data.idNumber, 60)},
            ${sanitizeText(data.profession, 120)}, ${docUrl},
            ${sanitizeText(data.idDocumentName, 180) || null}, ${sigUrl},
            ${Boolean(data.onboardedViaLink)}, ${createdAt}
          )
        `;
        await logAudit({ id: admin.id, email: admin.email }, 'tenant.create', 'tenant', newId, `Created tenant "${fullName}"`);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 201, { state, id: newId });
      }

      if (action === 'tenant.update' && SAFE_ID_REGEX.test(id)) {
        const curRows = await sql`SELECT * FROM tenants WHERE id = ${id} AND owner_id = ${ownerId} LIMIT 1`;
        if (!curRows[0]) return sendJson(res, 404, { error: 'not_found' });
        const cur = curRows[0];
        await sql`
          UPDATE tenants
          SET full_name = ${data.fullName !== undefined ? sanitizeText(data.fullName, 160) || String(cur.full_name) : String(cur.full_name)},
              type = ${data.type === 'company' || data.type === 'individual' ? data.type : String(cur.type)},
              email = ${data.email !== undefined ? sanitizeText(data.email, 254) : String(cur.email)},
              phone = ${data.phone !== undefined ? sanitizeText(data.phone, 40) : String(cur.phone)},
              id_type = ${enumOr(data.idType, ID_DOC_TYPES, enumOr(cur.id_type, ID_DOC_TYPES, 'cin'))},
              id_number = ${data.idNumber !== undefined ? sanitizeText(data.idNumber, 60) : String(cur.id_number)},
              profession = ${data.profession !== undefined ? sanitizeText(data.profession, 120) : String(cur.profession)}
          WHERE id = ${id} AND owner_id = ${ownerId}
        `;
        await logAudit({ id: admin.id, email: admin.email }, 'tenant.update', 'tenant', id, `Updated tenant ${id}`);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 200, { state });
      }

      if (action === 'tenant.delete' && SAFE_ID_REGEX.test(id)) {
        await sql`DELETE FROM tenants WHERE id = ${id} AND owner_id = ${ownerId}`;
        await logAudit({ id: admin.id, email: admin.email }, 'tenant.delete', 'tenant', id, `Deleted tenant ${id}`);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 200, { state });
      }

      // ---- LEASES ----
      if (action === 'lease.create') {
        const propertyId = sanitizeText(data.propertyId, 120);
        const tenantId = sanitizeText(data.tenantId, 120);
        const [propCheck, tenCheck] = await Promise.all([
          sql`SELECT id FROM properties WHERE id = ${propertyId} AND owner_id = ${ownerId} LIMIT 1`,
          sql`SELECT id FROM tenants WHERE id = ${tenantId} AND owner_id = ${ownerId} LIMIT 1`,
        ]);
        if (!propCheck[0] || !tenCheck[0]) {
          return sendJson(res, 400, { error: 'invalid_reference' });
        }
        const newId = makeId('lease', ownerId);
        const status = enumOr(data.status, LEASE_STATUSES, 'active');
        await sql`
          INSERT INTO leases (
            id, owner_id, property_id, tenant_id, lease_type, start_date, end_date,
            base_rent_mad, syndic_mad, deposit_mad, deposit_paid, due_day, status, signed_at
          )
          VALUES (
            ${newId}, ${ownerId}, ${propertyId}, ${tenantId},
            ${enumOr(data.leaseType, LEASE_TYPES, 'residential')},
            ${isValidIsoDate(data.startDate) ? data.startDate : new Date().toISOString().slice(0, 10)},
            ${isValidIsoDate(data.endDate) ? data.endDate : '2027-12-31'},
            ${safeInt(data.baseRentMad, 0, 0, 50_000_000)},
            ${safeInt(data.syndicMad, 0, 0, 10_000_000)},
            ${safeInt(data.depositMad, 0, 0, 100_000_000)},
            ${Boolean(data.depositPaid)},
            ${safeInt(data.dueDay, 5, 1, 28)},
            ${status},
            ${isValidIsoDate(data.signedAt) ? data.signedAt : null}
          )
        `;
        if (status === 'active') {
          await sql`UPDATE properties SET status = 'occupied', updated_at = NOW() WHERE id = ${propertyId} AND owner_id = ${ownerId}`;
        }
        await logAudit({ id: admin.id, email: admin.email }, 'lease.create', 'lease', newId, `Created lease for ${propertyId}`);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 201, { state, id: newId });
      }

      if (action === 'lease.update' && SAFE_ID_REGEX.test(id)) {
        const curRows = await sql`SELECT * FROM leases WHERE id = ${id} AND owner_id = ${ownerId} LIMIT 1`;
        if (!curRows[0]) return sendJson(res, 404, { error: 'not_found' });
        const cur = curRows[0];
        await sql`
          UPDATE leases
          SET lease_type = ${enumOr(data.leaseType, LEASE_TYPES, enumOr(cur.lease_type, LEASE_TYPES, 'residential'))},
              start_date = ${isValidIsoDate(data.startDate) ? data.startDate : String(cur.start_date)},
              end_date = ${isValidIsoDate(data.endDate) ? data.endDate : String(cur.end_date)},
              base_rent_mad = ${data.baseRentMad !== undefined ? safeInt(data.baseRentMad, 0, 0, 50_000_000) : Number(cur.base_rent_mad)},
              syndic_mad = ${data.syndicMad !== undefined ? safeInt(data.syndicMad, 0, 0, 10_000_000) : Number(cur.syndic_mad)},
              deposit_mad = ${data.depositMad !== undefined ? safeInt(data.depositMad, 0, 0, 100_000_000) : Number(cur.deposit_mad)},
              deposit_paid = ${data.depositPaid !== undefined ? Boolean(data.depositPaid) : Boolean(cur.deposit_paid)},
              due_day = ${data.dueDay !== undefined ? safeInt(data.dueDay, 5, 1, 28) : Number(cur.due_day)},
              status = ${enumOr(data.status, LEASE_STATUSES, enumOr(cur.status, LEASE_STATUSES, 'active'))}
          WHERE id = ${id} AND owner_id = ${ownerId}
        `;
        await logAudit({ id: admin.id, email: admin.email }, 'lease.update', 'lease', id, `Updated lease ${id}`);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 200, { state });
      }

      if (action === 'lease.delete' && SAFE_ID_REGEX.test(id)) {
        await sql`DELETE FROM leases WHERE id = ${id} AND owner_id = ${ownerId}`;
        await logAudit({ id: admin.id, email: admin.email }, 'lease.delete', 'lease', id, `Deleted lease ${id}`);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 200, { state });
      }

      // ---- PAYMENTS ----
      if (action === 'payment.create') {
        const leaseId = sanitizeText(data.leaseId, 120);
        const propertyId = sanitizeText(data.propertyId, 120);
        const tenantId = sanitizeText(data.tenantId, 120);
        const leaseCheck = await sql`SELECT id FROM leases WHERE id = ${leaseId} AND owner_id = ${ownerId} LIMIT 1`;
        if (!leaseCheck[0]) return sendJson(res, 400, { error: 'invalid_reference' });
        const month = isValidMonth(data.month) ? data.month : '2026-12';
        const newId = makeId('pay', ownerId);
        await sql`
          INSERT INTO rent_payments (
            id, owner_id, lease_id, property_id, tenant_id, month,
            expected_base_mad, expected_syndic_mad, paid_amount_mad, status,
            payment_method, paid_date, reference, receipt_number
          )
          VALUES (
            ${newId}, ${ownerId}, ${leaseId}, ${propertyId}, ${tenantId}, ${month},
            ${safeInt(data.expectedBaseMad, 0, 0, 50_000_000)},
            ${safeInt(data.expectedSyndicMad, 0, 0, 10_000_000)},
            ${safeInt(data.paidAmountMad, 0, 0, 60_000_000)},
            ${enumOr(data.status, PAYMENT_STATUSES, 'pending')},
            ${data.paymentMethod ? enumOr(data.paymentMethod, PAYMENT_METHODS, 'bank_transfer') : null},
            ${isValidIsoDate(data.paidDate) ? data.paidDate : null},
            ${sanitizeText(data.reference, 80) || null},
            ${sanitizeText(data.receiptNumber, 60) || null}
          )
        `;
        await logAudit({ id: admin.id, email: admin.email }, 'payment.create', 'payment', newId, `Created payment for ${month}`);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 201, { state, id: newId });
      }

      if (action === 'payment.record' && SAFE_ID_REGEX.test(id)) {
        const curRows = await sql`SELECT * FROM rent_payments WHERE id = ${id} AND owner_id = ${ownerId} LIMIT 1`;
        if (!curRows[0]) return sendJson(res, 404, { error: 'not_found' });
        const cur = curRows[0];
        const paidAmountMad = safeInt(data.paidAmountMad, 0, 0, 60_000_000);
        const expected = Number(cur.expected_base_mad) + Number(cur.expected_syndic_mad);
        const status =
          paidAmountMad >= expected
            ? 'paid'
            : paidAmountMad > 0
              ? 'partial'
              : String(cur.status);
        const receiptNumber =
          status === 'paid'
            ? String(cur.receipt_number || `QL-${String(cur.month).replace('-', '')}-${crypto.randomInt(1000, 9999)}`)
            : cur.receipt_number;
        const method = enumOr(data.paymentMethod, PAYMENT_METHODS, 'bank_transfer');
        const paidDate = isValidIsoDate(data.paidDate) ? data.paidDate : new Date().toISOString().slice(0, 10);
        const reference = sanitizeText(data.reference, 80) || (cur.reference ? String(cur.reference) : null);

        await sql`
          UPDATE rent_payments
          SET paid_amount_mad = ${paidAmountMad},
              payment_method = ${method},
              paid_date = ${paidDate},
              reference = ${reference},
              status = ${status},
              receipt_number = ${receiptNumber}
          WHERE id = ${id} AND owner_id = ${ownerId}
        `;
        await logAudit({ id: admin.id, email: admin.email }, 'payment.record', 'payment', id, `Recorded ${paidAmountMad} MAD via ${method}`);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 200, { state });
      }

      if (action === 'payment.update' && SAFE_ID_REGEX.test(id)) {
        const curRows = await sql`SELECT * FROM rent_payments WHERE id = ${id} AND owner_id = ${ownerId} LIMIT 1`;
        if (!curRows[0]) return sendJson(res, 404, { error: 'not_found' });
        const cur = curRows[0];
        await sql`
          UPDATE rent_payments
          SET paid_amount_mad = ${data.paidAmountMad !== undefined ? safeInt(data.paidAmountMad, 0, 0, 60_000_000) : Number(cur.paid_amount_mad)},
              status = ${enumOr(data.status, PAYMENT_STATUSES, enumOr(cur.status, PAYMENT_STATUSES, 'pending'))},
              payment_method = ${data.paymentMethod ? enumOr(data.paymentMethod, PAYMENT_METHODS, 'bank_transfer') : cur.payment_method},
              paid_date = ${isValidIsoDate(data.paidDate) ? data.paidDate : cur.paid_date},
              reference = ${data.reference !== undefined ? sanitizeText(data.reference, 80) || null : cur.reference}
          WHERE id = ${id} AND owner_id = ${ownerId}
        `;
        await logAudit({ id: admin.id, email: admin.email }, 'payment.update', 'payment', id, `Updated payment ${id}`);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 200, { state });
      }

      if (action === 'payment.delete' && SAFE_ID_REGEX.test(id)) {
        await sql`DELETE FROM rent_payments WHERE id = ${id} AND owner_id = ${ownerId}`;
        await logAudit({ id: admin.id, email: admin.email }, 'payment.delete', 'payment', id, `Deleted payment ${id}`);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 200, { state });
      }

      if (action === 'payment.bulk_collect') {
        const month = isValidMonth(data.month) ? data.month : '2026-12';
        const method = enumOr(data.method, PAYMENT_METHODS, 'bank_transfer');
        const today = new Date().toISOString().slice(0, 10);
        const rows = await sql`
          SELECT id, expected_base_mad, expected_syndic_mad, payment_method, paid_date, reference, receipt_number
          FROM rent_payments
          WHERE owner_id = ${ownerId} AND month = ${month} AND status <> 'paid'
        `;
        let count = 0;
        for (const r of rows) {
          count += 1;
          const total = Number(r.expected_base_mad) + Number(r.expected_syndic_mad);
          const ref = r.reference ? String(r.reference) : `BLK-${month.replace('-', '')}-${count}`;
          const rec = r.receipt_number ? String(r.receipt_number) : `QL-${month.replace('-', '')}-${crypto.randomInt(1000, 9999)}`;
          await sql`
            UPDATE rent_payments
            SET paid_amount_mad = ${total},
                status = 'paid',
                payment_method = ${r.payment_method || method},
                paid_date = ${r.paid_date || today},
                reference = ${ref},
                receipt_number = ${rec}
            WHERE id = ${r.id} AND owner_id = ${ownerId}
          `;
        }
        await logAudit({ id: admin.id, email: admin.email }, 'payment.bulk_collect', 'payment', month, `Bulk marked ${count} payment(s) paid for ${month}`);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 200, { state, count });
      }

      if (action === 'ledger.generate_month') {
        const month = isValidMonth(data.month) ? data.month : '';
        if (!month) return sendJson(res, 400, { error: 'invalid_month' });
        const leases = await sql`SELECT * FROM leases WHERE owner_id = ${ownerId} AND status = 'active'`;
        let created = 0;
        for (const l of leases) {
          const exists = await sql`
            SELECT id FROM rent_payments WHERE owner_id = ${ownerId} AND month = ${month} AND lease_id = ${l.id} LIMIT 1
          `;
          if (exists.length === 0) {
            created += 1;
            const newId = `${ownerId.slice(0, 8)}-pay-${month}-${crypto.randomBytes(4).toString('hex')}`;
            await sql`
              INSERT INTO rent_payments (
                id, owner_id, lease_id, property_id, tenant_id, month,
                expected_base_mad, expected_syndic_mad, paid_amount_mad, status
              )
              VALUES (
                ${newId}, ${ownerId}, ${l.id}, ${l.property_id}, ${l.tenant_id}, ${month},
                ${l.base_rent_mad}, ${l.syndic_mad}, 0, 'pending'
              )
            `;
          }
        }
        const curSet = await sql`SELECT custom_months FROM landlord_settings WHERE owner_id = ${ownerId} LIMIT 1`;
        const curMonths = Array.isArray(curSet[0]?.custom_months) ? curSet[0].custom_months : [];
        const nextMonths = Array.from(new Set([...curMonths, month])).sort();
        await sql`
          UPDATE landlord_settings
          SET custom_months = ${JSON.stringify(nextMonths)}::jsonb, selected_month = ${month}, updated_at = NOW()
          WHERE owner_id = ${ownerId}
        `;
        await logAudit({ id: admin.id, email: admin.email }, 'ledger.generate_month', 'calendar', month, `Generated ${created} ledger row(s) for ${month}`);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 200, { state, count: created });
      }

      // ---- EXPENSES ----
      if (action === 'expense.create') {
        const propertyId = sanitizeText(data.propertyId, 120);
        const propCheck = await sql`SELECT id FROM properties WHERE id = ${propertyId} AND owner_id = ${ownerId} LIMIT 1`;
        if (!propCheck[0]) return sendJson(res, 400, { error: 'invalid_reference' });
        const newId = makeId('exp', ownerId);
        const date = isValidIsoDate(data.date) ? data.date : new Date().toISOString().slice(0, 10);
        const month = isValidMonth(data.month) ? data.month : date.slice(0, 7);
        const title = sanitizeText(data.title, 180);
        if (!title) return sendJson(res, 400, { error: 'invalid_title' });

        await sql`
          INSERT INTO expenses (id, owner_id, property_id, category, title, amount_mad, date, month, vendor, notes)
          VALUES (
            ${newId}, ${ownerId}, ${propertyId},
            ${enumOr(data.category, EXPENSE_CATEGORIES, 'other')},
            ${title}, ${safeInt(data.amountMad, 0, 0, 50_000_000)},
            ${date}, ${month}, ${sanitizeText(data.vendor, 160)}, ${sanitizeText(data.notes, 1000)}
          )
        `;
        await logAudit({ id: admin.id, email: admin.email }, 'expense.create', 'expense', newId, `Logged expense "${title}"`);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 201, { state, id: newId });
      }

      if (action === 'expense.update' && SAFE_ID_REGEX.test(id)) {
        const curRows = await sql`SELECT * FROM expenses WHERE id = ${id} AND owner_id = ${ownerId} LIMIT 1`;
        if (!curRows[0]) return sendJson(res, 404, { error: 'not_found' });
        const cur = curRows[0];
        const nextDate = isValidIsoDate(data.date) ? data.date : String(cur.date);
        await sql`
          UPDATE expenses
          SET title = ${data.title !== undefined ? sanitizeText(data.title, 180) || String(cur.title) : String(cur.title)},
              category = ${enumOr(data.category, EXPENSE_CATEGORIES, enumOr(cur.category, EXPENSE_CATEGORIES, 'other'))},
              amount_mad = ${data.amountMad !== undefined ? safeInt(data.amountMad, 0, 0, 50_000_000) : Number(cur.amount_mad)},
              date = ${nextDate},
              month = ${isValidMonth(data.month) ? data.month : nextDate.slice(0, 7)},
              vendor = ${data.vendor !== undefined ? sanitizeText(data.vendor, 160) : String(cur.vendor)},
              notes = ${data.notes !== undefined ? sanitizeText(data.notes, 1000) : String(cur.notes)}
          WHERE id = ${id} AND owner_id = ${ownerId}
        `;
        await logAudit({ id: admin.id, email: admin.email }, 'expense.update', 'expense', id, `Updated expense ${id}`);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 200, { state });
      }

      if (action === 'expense.delete' && SAFE_ID_REGEX.test(id)) {
        await sql`DELETE FROM expenses WHERE id = ${id} AND owner_id = ${ownerId}`;
        await logAudit({ id: admin.id, email: admin.email }, 'expense.delete', 'expense', id, `Deleted expense ${id}`);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 200, { state });
      }

      // ---- EXTRA INCOMES (Airbnb cancellation payouts, adjustments, retained deposits) ----
      if (action === 'income.create') {
        const propertyId = sanitizeText(data.propertyId, 120);
        const propCheck = await sql`SELECT id, name FROM properties WHERE id = ${propertyId} AND owner_id = ${ownerId} LIMIT 1`;
        if (!propCheck[0]) return sendJson(res, 400, { error: 'invalid_reference' });
        const guestName = sanitizeText(data.guestName, 160);
        if (!guestName) return sendJson(res, 400, { error: 'invalid_guest_name', message: 'Guest name is required.' });
        const rawAmount = Number(data.amountMad);
        if (!Number.isFinite(rawAmount) || rawAmount <= 0 || rawAmount > 50_000_000) {
          return sendJson(res, 400, { error: 'invalid_amount', message: 'Amount must be greater than 0.' });
        }
        const amountMad = Math.round(rawAmount * 100) / 100;
        if (!(amountMad > 0)) return sendJson(res, 400, { error: 'invalid_amount', message: 'Amount must be greater than 0.' });
        const newId = makeId('inc', ownerId);
        const date = isValidIsoDate(data.date) ? data.date : new Date().toISOString().slice(0, 10);
        const month = isValidMonth(data.month) ? data.month : date.slice(0, 7);
        const source = enumOr(data.source, EXTRA_INCOME_SOURCES, 'airbnb_cancellation');
        const defaultPayout =
          source === 'airbnb_cancellation' || source === 'airbnb_adjustment' ? 'pending' : 'paid';
        const payoutStatus = enumOr(data.payoutStatus, PAYOUT_STATUSES, defaultPayout);
        const payoutPaidAt = payoutStatus === 'paid' ? new Date().toISOString() : null;
        const reference = sanitizeText(data.reference, 120);
        const notes = sanitizeText(data.notes, 1000);

        const inserted = await sql`
          INSERT INTO extra_incomes (
            id, owner_id, property_id, guest_name, source, amount_mad,
            payout_status, payout_paid_at, date, month, reference, notes
          )
          VALUES (
            ${newId}, ${ownerId}, ${propertyId}, ${guestName}, ${source}, ${amountMad},
            ${payoutStatus}, ${payoutPaidAt}, ${date}, ${month}, ${reference}, ${notes}
          )
          RETURNING *
        `;
        const walletSync =
          payoutStatus === 'paid'
            ? await syncExtraIncomePayoutToWallet(sql, {
                ownerId,
                income: inserted[0],
                propertyName: propCheck[0]?.name ? String(propCheck[0].name) : undefined,
              })
            : null;
        await logAudit(
          { id: admin.id, email: admin.email },
          'income.create',
          'extra_income',
          newId,
          `Logged ${source} income +${amountMad} MAD (${payoutStatus}) for ${guestName}${walletSync?.synced ? ` -> ${walletSync.accountName}` : ''}`
        );
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 201, { state, id: newId, walletSync });
      }

      if (action === 'income.status' && SAFE_ID_REGEX.test(id)) {
        const nextStatus = enumOr(data.payoutStatus ?? body.status, PAYOUT_STATUSES, 'pending');
        const updated =
          nextStatus === 'pending'
            ? await sql`
                UPDATE extra_incomes
                SET payout_status = 'pending',
                    payout_paid_at = NULL,
                    owner_settled = FALSE,
                    owner_settled_at = NULL
                WHERE id = ${id} AND owner_id = ${ownerId}
                RETURNING *
              `
            : await sql`
                UPDATE extra_incomes
                SET payout_status = 'paid',
                    payout_paid_at = ${new Date().toISOString()}
                WHERE id = ${id} AND owner_id = ${ownerId}
                RETURNING *
              `;
        if (!updated[0]) return sendJson(res, 404, { error: 'not_found' });
        const propRows = await sql`
          SELECT name FROM properties WHERE id = ${String(updated[0].property_id)} AND owner_id = ${ownerId} LIMIT 1
        `;
        const walletSync = await syncExtraIncomePayoutToWallet(sql, {
          ownerId,
          income: updated[0],
          propertyName: propRows[0]?.name ? String(propRows[0].name) : undefined,
        });
        if (nextStatus === 'pending') {
          await removeOwnerSettlementFromWallet(sql, ownerId, 'owner_settlement_income', id);
        }
        await logAudit(
          { id: admin.id, email: admin.email },
          'income.status',
          'extra_income',
          id,
          `Updated extra income ${id} payout status to ${nextStatus}${walletSync.synced ? ` -> ${walletSync.accountName}` : walletSync.removed ? ' (removed from wallet)' : ''}`
        );
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 200, { state, walletSync });
      }

      if (action === 'income.update' && SAFE_ID_REGEX.test(id)) {
        const curRows = await sql`
          SELECT * FROM extra_incomes WHERE id = ${id} AND owner_id = ${ownerId} LIMIT 1
        `;
        const cur = curRows[0];
        if (!cur) return sendJson(res, 404, { error: 'not_found' });

        const propertyId = data.propertyId !== undefined ? sanitizeText(data.propertyId, 120) : String(cur.property_id);
        const propCheck = await sql`
          SELECT id, name, is_managed_for_other, owner_label, owner_commission_pct
          FROM properties WHERE id = ${propertyId} AND owner_id = ${ownerId} LIMIT 1
        `;
        if (!propCheck[0]) return sendJson(res, 400, { error: 'invalid_reference' });

        const guestName = data.guestName !== undefined ? sanitizeText(data.guestName, 160) : String(cur.guest_name ?? '');
        if (!guestName) return sendJson(res, 400, { error: 'invalid_guest_name', message: 'Guest name is required.' });

        const rawAmount = data.amountMad !== undefined ? Number(data.amountMad) : Number(cur.amount_mad ?? 0);
        if (!Number.isFinite(rawAmount) || rawAmount <= 0 || rawAmount > 50_000_000) {
          return sendJson(res, 400, { error: 'invalid_amount', message: 'Amount must be greater than 0.' });
        }
        const amountMad = Math.round(rawAmount * 100) / 100;
        if (!(amountMad > 0)) return sendJson(res, 400, { error: 'invalid_amount', message: 'Amount must be greater than 0.' });

        const date = data.date !== undefined && isValidIsoDate(data.date) ? data.date : String(cur.date);
        const month = data.month !== undefined && isValidMonth(data.month) ? data.month : date.slice(0, 7);
        const source = enumOr(data.source ?? cur.source, EXTRA_INCOME_SOURCES, 'airbnb_cancellation');
        const payoutStatus = enumOr(data.payoutStatus ?? cur.payout_status, PAYOUT_STATUSES, 'pending');
        const payoutPaidAt =
          payoutStatus === 'paid'
            ? cur.payout_status === 'paid' && cur.payout_paid_at
              ? cur.payout_paid_at
              : new Date().toISOString()
            : null;
        const reference = data.reference !== undefined ? sanitizeText(data.reference, 120) : String(cur.reference ?? '');
        const notes = data.notes !== undefined ? sanitizeText(data.notes, 1000) : String(cur.notes ?? '');

        const updated = await sql`
          UPDATE extra_incomes
          SET property_id = ${propertyId},
              guest_name = ${guestName},
              source = ${source},
              amount_mad = ${amountMad},
              payout_status = ${payoutStatus},
              payout_paid_at = ${payoutPaidAt},
              owner_settled = FALSE,
              owner_settled_at = NULL,
              date = ${date},
              month = ${month},
              reference = ${reference},
              notes = ${notes}
          WHERE id = ${id} AND owner_id = ${ownerId}
          RETURNING *
        `;
        const walletSync = await syncExtraIncomePayoutToWallet(sql, {
          ownerId,
          income: updated[0],
          propertyName: propCheck[0]?.name ? String(propCheck[0].name) : undefined,
        });
        await removeOwnerSettlementFromWallet(sql, ownerId, 'owner_settlement_income', id);
        await logAudit(
          { id: admin.id, email: admin.email },
          'income.update',
          'extra_income',
          id,
          `Edited ${source} income ${amountMad} MAD (${payoutStatus}) for ${guestName}${walletSync.synced ? ` -> ${walletSync.accountName}` : ''}`
        );
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 200, { state, walletSync });
      }

      if (action === 'income.owner_settle' && SAFE_ID_REGEX.test(id)) {
        await removeOwnerSettlementFromWallet(sql, ownerId, 'owner_settlement_income', id);
        await sql`
          UPDATE extra_incomes
          SET owner_settled = FALSE, owner_settled_at = NULL
          WHERE id = ${id} AND owner_id = ${ownerId}
        `;
        return sendJson(res, 400, {
          error: 'refund_not_pass_through',
          message: 'Les remboursements et revenus additionnels restent à 100 % pour vous — seuls les contrats signés sont reversés.',
        });
      }

      if (action === 'owner.transfer.create') {
        const propertyId = sanitizeText(data.propertyId, 120);
        const contractId = typeof data.contractId === 'string' && data.contractId.trim() ? data.contractId.trim() : null;
        const isExternal = data.isExternal === true;
        const accountIdRaw = typeof data.accountId === 'string' && data.accountId.trim() ? data.accountId.trim() : null;
        const rawAmount = Number(data.amountMad ?? 0);
        if (!propertyId) return sendJson(res, 400, { error: 'invalid_property' });
        if (!Number.isFinite(rawAmount) || rawAmount <= 0 || rawAmount > 50_000_000) {
          return sendJson(res, 400, {
            error: 'invalid_amount',
            message: 'Le montant du virement doit être supérieur à 0.',
          });
        }
        const amountMad = Math.round(rawAmount * 100) / 100;
        const transferDate = isValidIsoDate(data.date) ? String(data.date) : new Date().toISOString().slice(0, 10);
        const notes = sanitizeText(data.notes, 500);

        const propRows = await sql`
          SELECT id, name, is_managed_for_other, owner_label, owner_commission_pct
          FROM properties WHERE id = ${propertyId} AND owner_id = ${ownerId} LIMIT 1
        `;
        const prop = propRows[0];
        if (!prop || !prop.is_managed_for_other) {
          return sendJson(res, 400, { error: 'not_managed_property', message: 'Ce logement n’est pas géré pour un tiers.' });
        }
        const ownerLabel = String(prop.owner_label || 'Propriétaire');

        let guestName = '';
        let linkedContractShareMad = 0;
        if (contractId) {
          const cRows = await sql`
            SELECT id, user_name, rent_mad, booking_source, platform_fee_mad, net_payout_mad, payout_status, status
            FROM client_contracts WHERE id = ${contractId} AND property_id = ${propertyId} LIMIT 1
          `;
          if (cRows[0]) {
            guestName = String(cRows[0].user_name || '');
            const rMad = Number(cRows[0].rent_mad ?? 0);
            const fMad = Number(cRows[0].platform_fee_mad ?? 0);
            const rn = Number(cRows[0].net_payout_mad ?? 0);
            const net =
              String(cRows[0].booking_source) === 'airbnb'
                ? Math.max(0, rn > 0 || fMad > 0 ? rn : rMad - fMad)
                : rMad;
            linkedContractShareMad = computeOwnerShareMad(net, prop.owner_commission_pct).ownerShareMad;
          }
        }

        let resolvedAccId: string | null = null;
        let resolvedAccName = '';
        if (!isExternal && accountIdRaw) {
          const accRows = await sql`
            SELECT id, name FROM money_accounts
            WHERE id = ${accountIdRaw} AND owner_id = ${ownerId} AND is_archived = FALSE
            LIMIT 1
          `;
          if (accRows[0]) {
            resolvedAccId = String(accRows[0].id);
            resolvedAccName = String(accRows[0].name);
          }
        }

        const transferId = makeId('otr', ownerId);
        const walletSync = await syncOwnerTransferToWallet(sql, {
          ownerId,
          transferId,
          amountMad,
          ownerLabel,
          propertyId,
          propertyName: String(prop.name || ''),
          guestName,
          accountId: resolvedAccId,
          isExternal,
          transferDate,
          notes,
        });
        if (!isExternal && walletSync.accountId) {
          resolvedAccId = walletSync.accountId;
          resolvedAccName = walletSync.accountName || resolvedAccName;
        }

        await sql`
          INSERT INTO owner_transfers (
            id, owner_id, property_id, contract_id, amount_mad,
            account_id, account_name, is_external, transfer_date, notes
          )
          VALUES (
            ${transferId}, ${ownerId}, ${propertyId}, ${contractId}, ${amountMad},
            ${isExternal ? null : resolvedAccId},
            ${isExternal ? '' : resolvedAccName},
            ${isExternal}, ${transferDate}, ${notes}
          )
        `;

        if (contractId && linkedContractShareMad > 0) {
          const sumRows = await sql`
            SELECT COALESCE(SUM(amount_mad), 0)::numeric AS paid_total
            FROM owner_transfers
            WHERE owner_id = ${ownerId} AND contract_id = ${contractId}
          `;
          const paidTotal = Number(sumRows[0]?.paid_total ?? 0);
          const isFullyPaid = paidTotal + 0.01 >= linkedContractShareMad;
          await sql`
            UPDATE client_contracts
            SET owner_settled = ${isFullyPaid},
                owner_settled_at = ${isFullyPaid ? new Date().toISOString() : null},
                updated_at = NOW()
            WHERE id = ${contractId}
          `;
        }

        await logAudit(
          { id: admin.id, email: admin.email },
          'owner.transfer.create',
          'owner_transfer',
          transferId,
          `Transferred ${amountMad} MAD to "${ownerLabel}"${isExternal ? ' (external / outside accounts)' : walletSync.accountName ? ` <- ${walletSync.accountName}` : ''}`
        );
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 201, { state, id: transferId, walletSync });
      }

      if (action === 'owner.transfer.delete' && SAFE_ID_REGEX.test(id)) {
        const ws = await removeOwnerTransferFromWallet(sql, ownerId, id);
        const deleted = await sql`
          DELETE FROM owner_transfers
          WHERE id = ${id} AND owner_id = ${ownerId}
          RETURNING property_id, contract_id, amount_mad
        `;
        const del = deleted[0];
        if (del?.contract_id) {
          const cid = String(del.contract_id);
          const cRows = await sql`
            SELECT c.rent_mad, c.booking_source, c.platform_fee_mad, c.net_payout_mad, p.owner_commission_pct
            FROM client_contracts c
            LEFT JOIN properties p ON p.id = c.property_id
            WHERE c.id = ${cid} LIMIT 1
          `;
          if (cRows[0]) {
            const rMad = Number(cRows[0].rent_mad ?? 0);
            const fMad = Number(cRows[0].platform_fee_mad ?? 0);
            const rn = Number(cRows[0].net_payout_mad ?? 0);
            const net =
              String(cRows[0].booking_source) === 'airbnb'
                ? Math.max(0, rn > 0 || fMad > 0 ? rn : rMad - fMad)
                : rMad;
            const share = computeOwnerShareMad(net, cRows[0].owner_commission_pct).ownerShareMad;
            const sumRows = await sql`
              SELECT COALESCE(SUM(amount_mad), 0)::numeric AS paid_total
              FROM owner_transfers
              WHERE owner_id = ${ownerId} AND contract_id = ${cid}
            `;
            const isFullyPaid = share > 0 && Number(sumRows[0]?.paid_total ?? 0) + 0.01 >= share;
            await sql`
              UPDATE client_contracts
              SET owner_settled = ${isFullyPaid},
                  owner_settled_at = ${isFullyPaid ? new Date().toISOString() : null},
                  updated_at = NOW()
              WHERE id = ${cid}
            `;
          }
        }
        await logAudit({ id: admin.id, email: admin.email }, 'owner.transfer.delete', 'owner_transfer', id, `Deleted owner transfer ${id}`);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 200, { state, walletSync: ws.removed ? { removed: true, accountName: ws.accountName } : null });
      }

      if (action === 'owner.settle_batch') {
        const propertyId = sanitizeText(data.propertyId, 120);
        const isExternal = data.isExternal === true;
        const accountId = typeof data.accountId === 'string' && data.accountId.trim() ? data.accountId.trim() : null;
        if (!propertyId) return sendJson(res, 400, { error: 'invalid_property' });
        const propRows = await sql`
          SELECT id, name, is_managed_for_other, owner_label, owner_commission_pct
          FROM properties WHERE id = ${propertyId} AND owner_id = ${ownerId} LIMIT 1
        `;
        const prop = propRows[0];
        if (!prop || !prop.is_managed_for_other) {
          return sendJson(res, 400, { error: 'not_managed_property', message: 'Ce logement n’est pas géré pour un tiers.' });
        }
        const ownerLabel = String(prop.owner_label || 'Propriétaire');
        const transferDate = isValidIsoDate(data.date) ? String(data.date) : new Date().toISOString().slice(0, 10);
        const notes = sanitizeText(data.notes, 500) || 'Virement groupé';

        const paidContracts = await sql`
          SELECT id, rent_mad, booking_source, platform_fee_mad, net_payout_mad
          FROM client_contracts
          WHERE property_id = ${propertyId}
            AND status = 'signed'
            AND (payout_status = 'paid' OR (payout_status IS NULL AND booking_source <> 'airbnb'))
        `;
        let totalReceivedOwnerMad = 0;
        for (const c of paidContracts) {
          const rentMad = Number(c.rent_mad ?? 0);
          const feeMad = Number(c.platform_fee_mad ?? 0);
          const rawNet = Number(c.net_payout_mad ?? 0);
          const netMad =
            String(c.booking_source) === 'airbnb'
              ? Math.max(0, rawNet > 0 || feeMad > 0 ? rawNet : rentMad - feeMad)
              : rentMad;
          totalReceivedOwnerMad += computeOwnerShareMad(netMad, prop.owner_commission_pct).ownerShareMad;
        }
        const paidTransRows = await sql`
          SELECT COALESCE(SUM(amount_mad), 0)::numeric AS total_sent
          FROM owner_transfers
          WHERE owner_id = ${ownerId} AND property_id = ${propertyId}
        `;
        const alreadySentMad = Number(paidTransRows[0]?.total_sent ?? 0);
        const remainingMad = Math.max(0, Math.round((totalReceivedOwnerMad - alreadySentMad) * 100) / 100);
        const requestedAmt = data.amountMad !== undefined ? Number(data.amountMad) : remainingMad;
        const totalMad = Math.round(Math.max(0, requestedAmt) * 100) / 100;
        if (totalMad <= 0) {
          return sendJson(res, 400, { error: 'nothing_owed', message: 'Aucun montant restant à reverser.' });
        }

        const transferId = makeId('otr', ownerId);
        const walletSync = await syncOwnerTransferToWallet(sql, {
          ownerId,
          transferId,
          amountMad: totalMad,
          ownerLabel,
          propertyId,
          propertyName: String(prop.name || ''),
          accountId,
          isExternal,
          transferDate,
          notes,
        });
        await sql`
          INSERT INTO owner_transfers (
            id, owner_id, property_id, contract_id, amount_mad,
            account_id, account_name, is_external, transfer_date, notes
          )
          VALUES (
            ${transferId}, ${ownerId}, ${propertyId}, NULL, ${totalMad},
            ${isExternal ? null : walletSync.accountId || accountId},
            ${isExternal ? '' : walletSync.accountName || ''},
            ${isExternal}, ${transferDate}, ${notes}
          )
        `;
        if (totalMad + 0.01 >= remainingMad) {
          await sql`
            UPDATE client_contracts
            SET owner_settled = TRUE, owner_settled_at = ${new Date().toISOString()}, updated_at = NOW()
            WHERE property_id = ${propertyId}
              AND status = 'signed'
              AND (payout_status = 'paid' OR (payout_status IS NULL AND booking_source <> 'airbnb'))
          `;
        }
        await logAudit(
          { id: admin.id, email: admin.email },
          'owner.settle_batch',
          'property',
          propertyId,
          `Settled ${totalMad} MAD to "${ownerLabel}"${isExternal ? ' (external)' : walletSync.accountName ? ` <- ${walletSync.accountName}` : ''}`
        );
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 200, {
          state,
          id: transferId,
          count: 1,
          totalMad,
          accountName: walletSync.accountName,
          walletSync: isExternal ? { synced: false, isExternal: true } : walletSync,
        });
      }

      if (action === 'income.delete' && SAFE_ID_REGEX.test(id)) {
        await removePayoutFromWallet(sql, ownerId, 'extra_income_payout', id);
        await removeOwnerSettlementFromWallet(sql, ownerId, 'owner_settlement_income', id);
        await sql`DELETE FROM extra_incomes WHERE id = ${id} AND owner_id = ${ownerId}`;
        await logAudit({ id: admin.id, email: admin.email }, 'income.delete', 'extra_income', id, `Deleted extra income ${id}`);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 200, { state });
      }

      // ---- PERSONAL MONEY WALLET (accounts, transactions, transfers, budgets) ----
      const safeHexColor = (val: unknown, fallback = '#FF385C') =>
        typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val.trim()) ? val.trim() : fallback;
      const toMadAmount = (amount: number, currency: string, ratesObj: Record<string, unknown>, explicitMad?: unknown): number => {
        const parsedExplicit = Number(explicitMad);
        if (Number.isFinite(parsedExplicit) && parsedExplicit > 0 && parsedExplicit <= 500_000_000) {
          return Math.round(parsedExplicit * 100) / 100;
        }
        if (currency === 'MAD') return Math.round(amount * 100) / 100;
        const rate = Number(ratesObj[currency]);
        const fallbackRate = currency === 'EUR' ? 1 / 10.85 : currency === 'USD' ? 1 / 10.0 : currency === 'GBP' ? 1 / 12.75 : 1;
        const effectiveRate = Number.isFinite(rate) && rate > 0.0001 ? rate : fallbackRate;
        return Math.round((amount / effectiveRate) * 100) / 100;
      };

      if (action === 'wallet.account.create') {
        const name = sanitizeText(data.name, 80);
        if (!name) return sendJson(res, 400, { error: 'invalid_name', message: 'Account name is required.' });
        const type = enumOr(data.type, MONEY_ACCOUNT_TYPES, 'bank');
        const currency = enumOr(data.currency, MONEY_CURRENCIES, 'MAD');
        const rawBal = Number(data.initialBalance ?? 0);
        if (!Number.isFinite(rawBal) || rawBal < -50_000_000 || rawBal > 500_000_000) {
          return sendJson(res, 400, { error: 'invalid_balance', message: 'Invalid starting balance.' });
        }
        const initialBalance = Math.round(rawBal * 100) / 100;
        const color = safeHexColor(data.color, '#FF385C');
        const lastFour = sanitizeText(data.lastFour, 8).replace(/[^a-zA-Z0-9]/g, '').slice(0, 8);
        const notes = sanitizeText(data.notes, 500);
        const existingDef = await sql`
          SELECT id FROM money_accounts WHERE owner_id = ${ownerId} AND is_payout_default = TRUE AND is_archived = FALSE LIMIT 1
        `;
        const isPayoutDefault =
          data.isPayoutDefault === true ||
          (!existingDef[0] && name.toLowerCase().includes('cih') && name.toLowerCase().includes('principal'));
        const includeInTotal = data.includeInTotal !== false;
        const newId = makeId('wacc', ownerId);

        if (isPayoutDefault) {
          await sql`UPDATE money_accounts SET is_payout_default = FALSE WHERE owner_id = ${ownerId}`;
        }
        await sql`
          INSERT INTO money_accounts (id, owner_id, name, type, currency, initial_balance, color, last_four, notes, is_payout_default, include_in_total)
          VALUES (${newId}, ${ownerId}, ${name}, ${type}, ${currency}, ${initialBalance}, ${color}, ${lastFour}, ${notes}, ${isPayoutDefault}, ${includeInTotal})
        `;
        await logAudit({ id: admin.id, email: admin.email }, 'wallet.account.create', 'money_account', newId, `Created account "${name}" (${type}, ${currency}${isPayoutDefault ? ', payout default' : ''}${includeInTotal ? '' : ', excluded from total'})`);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 201, { state, id: newId });
      }

      if (action === 'wallet.account.update' && SAFE_ID_REGEX.test(id)) {
        const curRows = await sql`SELECT * FROM money_accounts WHERE id = ${id} AND owner_id = ${ownerId} LIMIT 1`;
        const cur = curRows[0];
        if (!cur) return sendJson(res, 404, { error: 'not_found' });
        const name = data.name !== undefined ? sanitizeText(data.name, 80) : String(cur.name);
        if (!name) return sendJson(res, 400, { error: 'invalid_name', message: 'Account name is required.' });
        const type = enumOr(data.type ?? cur.type, MONEY_ACCOUNT_TYPES, 'bank');
        const currency = enumOr(data.currency ?? cur.currency, MONEY_CURRENCIES, 'MAD');
        const rawBal = data.initialBalance !== undefined ? Number(data.initialBalance) : Number(cur.initial_balance ?? 0);
        if (!Number.isFinite(rawBal) || rawBal < -50_000_000 || rawBal > 500_000_000) {
          return sendJson(res, 400, { error: 'invalid_balance', message: 'Invalid starting balance.' });
        }
        const initialBalance = Math.round(rawBal * 100) / 100;
        const color = data.color !== undefined ? safeHexColor(data.color, String(cur.color ?? '#FF385C')) : String(cur.color ?? '#FF385C');
        const lastFour = data.lastFour !== undefined ? sanitizeText(data.lastFour, 8).replace(/[^a-zA-Z0-9]/g, '').slice(0, 8) : String(cur.last_four ?? '');
        const notes = data.notes !== undefined ? sanitizeText(data.notes, 500) : String(cur.notes ?? '');
        const isArchived = data.isArchived !== undefined ? Boolean(data.isArchived) : Boolean(cur.is_archived);
        const requestedDefault = data.isPayoutDefault !== undefined ? Boolean(data.isPayoutDefault) : Boolean(cur.is_payout_default);
        const isPayoutDefault = isArchived ? false : requestedDefault;
        const includeInTotal = data.includeInTotal !== undefined ? Boolean(data.includeInTotal) : cur.include_in_total !== false;

        if (isPayoutDefault) {
          await sql`UPDATE money_accounts SET is_payout_default = FALSE WHERE owner_id = ${ownerId} AND id <> ${id}`;
        }
        await sql`
          UPDATE money_accounts
          SET name = ${name},
              type = ${type},
              currency = ${currency},
              initial_balance = ${initialBalance},
              color = ${color},
              last_four = ${lastFour},
              notes = ${notes},
              is_archived = ${isArchived},
              is_payout_default = ${isPayoutDefault},
              include_in_total = ${includeInTotal},
              updated_at = NOW()
          WHERE id = ${id} AND owner_id = ${ownerId}
        `;
        await logAudit({ id: admin.id, email: admin.email }, 'wallet.account.update', 'money_account', id, `Updated account "${name}"${isPayoutDefault ? ' (payout default)' : ''}${includeInTotal ? '' : ' (excluded from total)'}`);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 200, { state });
      }

      if (action === 'wallet.account.delete' && SAFE_ID_REGEX.test(id)) {
        await sql`DELETE FROM money_accounts WHERE id = ${id} AND owner_id = ${ownerId}`;
        await logAudit({ id: admin.id, email: admin.email }, 'wallet.account.delete', 'money_account', id, `Deleted account ${id}`);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 200, { state });
      }

      if (action === 'wallet.tx.create') {
        const txType = enumOr(data.type, MONEY_TX_TYPES, 'expense');
        const accountId = sanitizeText(data.accountId, 120);
        const accRows = await sql`SELECT id, currency FROM money_accounts WHERE id = ${accountId} AND owner_id = ${ownerId} LIMIT 1`;
        const srcAcc = accRows[0];
        if (!srcAcc) return sendJson(res, 400, { error: 'invalid_account', message: 'Please choose a valid account.' });

        const reqSourceType = sanitizeText(data.sourceType, 40);
        const isCapitalTransfer =
          txType === 'transfer' && (reqSourceType === 'investment_out' || reqSourceType === 'investment_in');

        let toAccountId: string | null = null;
        if (txType === 'transfer' && !isCapitalTransfer) {
          const rawTo = sanitizeText(data.toAccountId, 120);
          if (!rawTo || rawTo === accountId) {
            return sendJson(res, 400, { error: 'invalid_destination', message: 'Choose a different destination account.' });
          }
          const toRows = await sql`SELECT id FROM money_accounts WHERE id = ${rawTo} AND owner_id = ${ownerId} LIMIT 1`;
          if (!toRows[0]) return sendJson(res, 400, { error: 'invalid_destination', message: 'Destination account not found.' });
          toAccountId = rawTo;
        }

        const rawAmount = Number(data.amount);
        if (!Number.isFinite(rawAmount) || rawAmount <= 0 || rawAmount > 500_000_000) {
          return sendJson(res, 400, { error: 'invalid_amount', message: 'Amount must be greater than 0.' });
        }
        const amount = Math.round(rawAmount * 100) / 100;
        const currency = enumOr(srcAcc.currency, MONEY_CURRENCIES, 'MAD');
        const settingsRow = (await sql`SELECT exchange_rates FROM landlord_settings WHERE owner_id = ${ownerId} LIMIT 1`)[0];
        const ratesObj = (settingsRow?.exchange_rates && typeof settingsRow.exchange_rates === 'object')
          ? (settingsRow.exchange_rates as Record<string, unknown>)
          : {};
        const amountMad = toMadAmount(amount, currency, ratesObj, data.amountMad);

        const category = isCapitalTransfer
          ? 'investment'
          : txType === 'transfer'
            ? 'transfer'
            : enumOr(data.category, MONEY_CATEGORIES, 'other');
        const sourceType = isCapitalTransfer ? reqSourceType : '';
        const title =
          sanitizeText(data.title, 160) ||
          (isCapitalTransfer
            ? reqSourceType === 'investment_in'
              ? 'Retour capital Change'
              : 'Capital Change'
            : txType === 'transfer'
              ? 'Virement interne'
              : category);
        const status = enumOr(data.status, MONEY_TX_STATUSES, 'completed');
        const date = isValidIsoDate(data.date) ? data.date : new Date().toISOString().slice(0, 10);
        const month = isValidMonth(data.month) ? data.month : date.slice(0, 7);
        const merchant = sanitizeText(data.merchant, 140);
        const notes = sanitizeText(data.notes, 800);
        const newId = makeId('wtx', ownerId);

        await sql`
          INSERT INTO money_transactions (
            id, owner_id, type, account_id, to_account_id, category, title,
            amount, currency, amount_mad, status, date, month, merchant, notes, source_type
          )
          VALUES (
            ${newId}, ${ownerId}, ${txType}, ${accountId}, ${toAccountId}, ${category}, ${title},
            ${amount}, ${currency}, ${amountMad}, ${status}, ${date}, ${month}, ${merchant}, ${notes}, ${sourceType}
          )
        `;
        await logAudit({ id: admin.id, email: admin.email }, 'wallet.tx.create', 'money_tx', newId, `Logged ${isCapitalTransfer ? reqSourceType : txType} ${amount} ${currency} (${category}) "${title}"`);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 201, { state, id: newId });
      }

      if (action === 'wallet.tx.update' && SAFE_ID_REGEX.test(id)) {
        const curRows = await sql`SELECT * FROM money_transactions WHERE id = ${id} AND owner_id = ${ownerId} LIMIT 1`;
        const cur = curRows[0];
        if (!cur) return sendJson(res, 404, { error: 'not_found' });

        const txType = enumOr(data.type ?? cur.type, MONEY_TX_TYPES, 'expense');
        const accountId = data.accountId !== undefined ? sanitizeText(data.accountId, 120) : String(cur.account_id);
        const accRows = await sql`SELECT id, currency FROM money_accounts WHERE id = ${accountId} AND owner_id = ${ownerId} LIMIT 1`;
        const srcAcc = accRows[0];
        if (!srcAcc) return sendJson(res, 400, { error: 'invalid_account', message: 'Invalid account.' });

        const curSourceType = String(cur.source_type ?? '');
        const hasSourcePatch = data.sourceType !== undefined;
        const reqSourceType = hasSourcePatch ? sanitizeText(data.sourceType, 40) : curSourceType;
        const isCapitalTransfer =
          txType === 'transfer' && (reqSourceType === 'investment_out' || reqSourceType === 'investment_in');
        const nextSourceType = isCapitalTransfer
          ? reqSourceType
          : curSourceType === 'investment_out' || curSourceType === 'investment_in'
            ? ''
            : curSourceType;
        const nextSourceId =
          isCapitalTransfer ||
          (curSourceType === 'investment_out' || curSourceType === 'investment_in')
            ? null
            : cur.source_id
              ? String(cur.source_id)
              : null;

        let toAccountId: string | null = null;
        if (txType === 'transfer' && !isCapitalTransfer) {
          const rawTo = data.toAccountId !== undefined ? sanitizeText(data.toAccountId, 120) : String(cur.to_account_id ?? '');
          if (!rawTo || rawTo === accountId) {
            return sendJson(res, 400, { error: 'invalid_destination', message: 'Choose a different destination account.' });
          }
          const toRows = await sql`SELECT id FROM money_accounts WHERE id = ${rawTo} AND owner_id = ${ownerId} LIMIT 1`;
          if (!toRows[0]) return sendJson(res, 400, { error: 'invalid_destination', message: 'Destination account not found.' });
          toAccountId = rawTo;
        }

        const rawAmount = data.amount !== undefined ? Number(data.amount) : Number(cur.amount ?? 0);
        if (!Number.isFinite(rawAmount) || rawAmount <= 0 || rawAmount > 500_000_000) {
          return sendJson(res, 400, { error: 'invalid_amount', message: 'Amount must be greater than 0.' });
        }
        const amount = Math.round(rawAmount * 100) / 100;
        const currency = enumOr(srcAcc.currency, MONEY_CURRENCIES, 'MAD');
        const settingsRow = (await sql`SELECT exchange_rates FROM landlord_settings WHERE owner_id = ${ownerId} LIMIT 1`)[0];
        const ratesObj = (settingsRow?.exchange_rates && typeof settingsRow.exchange_rates === 'object')
          ? (settingsRow.exchange_rates as Record<string, unknown>)
          : {};
        const amountMad = toMadAmount(
          amount,
          currency,
          ratesObj,
          data.amountMad !== undefined
            ? data.amountMad
            : currency === cur.currency && amount === Number(cur.amount)
              ? cur.amount_mad
              : undefined
        );

        const category = isCapitalTransfer
          ? 'investment'
          : txType === 'transfer'
            ? 'transfer'
            : enumOr(data.category ?? cur.category, MONEY_CATEGORIES, 'other');
        const title = data.title !== undefined ? sanitizeText(data.title, 160) : String(cur.title ?? '');
        if (!title) return sendJson(res, 400, { error: 'invalid_title', message: 'Title is required.' });
        const status = enumOr(data.status ?? cur.status, MONEY_TX_STATUSES, 'completed');
        const date = data.date !== undefined && isValidIsoDate(data.date) ? data.date : String(cur.date);
        const month = data.month !== undefined && isValidMonth(data.month) ? data.month : date.slice(0, 7);
        const merchant = data.merchant !== undefined ? sanitizeText(data.merchant, 140) : String(cur.merchant ?? '');
        const notes = data.notes !== undefined ? sanitizeText(data.notes, 800) : String(cur.notes ?? '');

        await sql`
          UPDATE money_transactions
          SET type = ${txType},
              account_id = ${accountId},
              to_account_id = ${toAccountId},
              category = ${category},
              title = ${title},
              amount = ${amount},
              currency = ${currency},
              amount_mad = ${amountMad},
              status = ${status},
              date = ${date},
              month = ${month},
              merchant = ${merchant},
              notes = ${notes},
              source_type = ${nextSourceType},
              source_id = ${nextSourceId}
          WHERE id = ${id} AND owner_id = ${ownerId}
        `;
        await logAudit({ id: admin.id, email: admin.email }, 'wallet.tx.update', 'money_tx', id, `Updated ${isCapitalTransfer ? nextSourceType : txType} ${amount} ${currency} "${title}"`);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 200, { state });
      }

      if (action === 'wallet.tx.status' && SAFE_ID_REGEX.test(id)) {
        const nextStatus = enumOr(data.status ?? body.status, MONEY_TX_STATUSES, 'completed');
        const updated = await sql`
          UPDATE money_transactions
          SET status = ${nextStatus}
          WHERE id = ${id} AND owner_id = ${ownerId}
          RETURNING id
        `;
        if (!updated[0]) return sendJson(res, 404, { error: 'not_found' });
        await logAudit({ id: admin.id, email: admin.email }, 'wallet.tx.status', 'money_tx', id, `Set tx ${id} status to ${nextStatus}`);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 200, { state });
      }

      if (action === 'wallet.tx.delete' && SAFE_ID_REGEX.test(id)) {
        const existingTx = (await sql`
          SELECT source_type, source_id, to_account_id, amount_mad
          FROM money_transactions
          WHERE id = ${id} AND owner_id = ${ownerId}
          LIMIT 1
        `)[0];
        await sql`DELETE FROM money_transactions WHERE id = ${id} AND owner_id = ${ownerId}`;
        if (existingTx?.source_type === 'owner_transfer' && existingTx.source_id) {
          const deletedOt = await sql`
            DELETE FROM owner_transfers
            WHERE id = ${String(existingTx.source_id)} AND owner_id = ${ownerId}
            RETURNING contract_id
          `;
          if (deletedOt[0]?.contract_id) {
            const cid = String(deletedOt[0].contract_id);
            const cRows = await sql`
              SELECT c.rent_mad, c.booking_source, c.platform_fee_mad, c.net_payout_mad, p.owner_commission_pct
              FROM client_contracts c
              LEFT JOIN properties p ON p.id = c.property_id
              WHERE c.id = ${cid} LIMIT 1
            `;
            if (cRows[0]) {
              const rMad = Number(cRows[0].rent_mad ?? 0);
              const fMad = Number(cRows[0].platform_fee_mad ?? 0);
              const rn = Number(cRows[0].net_payout_mad ?? 0);
              const net =
                String(cRows[0].booking_source) === 'airbnb'
                  ? Math.max(0, rn > 0 || fMad > 0 ? rn : rMad - fMad)
                  : rMad;
              const share = computeOwnerShareMad(net, cRows[0].owner_commission_pct).ownerShareMad;
              const sumRows = await sql`
                SELECT COALESCE(SUM(amount_mad), 0)::numeric AS paid_total
                FROM owner_transfers
                WHERE owner_id = ${ownerId} AND contract_id = ${cid}
              `;
              const isFullyPaid = share > 0 && Number(sumRows[0]?.paid_total ?? 0) + 0.01 >= share;
              await sql`
                UPDATE client_contracts
                SET owner_settled = ${isFullyPaid},
                    owner_settled_at = ${isFullyPaid ? new Date().toISOString() : null},
                    updated_at = NOW()
                WHERE id = ${cid}
              `;
            }
          }
        }
        // Reverse virtual pocket balance if a pocket transfer is deleted manually
        if (existingTx && !existingTx.to_account_id && existingTx.source_id) {
          const srcType = String(existingTx.source_type ?? '');
          const srcId = String(existingTx.source_id ?? '');
          const goalId = srcId.includes(':') ? srcId.split(':')[0] : srcId;
          const amtMad = Number(existingTx.amount_mad ?? 0);
          if ((srcType === 'pocket_deposit' || srcType === 'pocket_withdraw') && SAFE_ID_REGEX.test(goalId) && amtMad > 0) {
            const gRow = (await sql`SELECT id, current_amount_mad, target_amount_mad, sync_with_account FROM money_goals WHERE id = ${goalId} AND owner_id = ${ownerId} LIMIT 1`)[0];
            if (gRow && !gRow.sync_with_account) {
              const curAmt = Number(gRow.current_amount_mad ?? 0);
              const nextAmt = Math.max(0, Math.round((srcType === 'pocket_deposit' ? curAmt - amtMad : curAmt + amtMad) * 100) / 100);
              const nextDone = nextAmt >= Number(gRow.target_amount_mad ?? 0);
              await sql`
                UPDATE money_goals
                SET current_amount_mad = ${nextAmt},
                    is_completed = ${nextDone},
                    updated_at = NOW()
                WHERE id = ${goalId} AND owner_id = ${ownerId}
              `;
            }
          }
        }
        await logAudit({ id: admin.id, email: admin.email }, 'wallet.tx.delete', 'money_tx', id, `Deleted tx ${id}`);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 200, { state });
      }

      if (action === 'wallet.budget.set') {
        const category = enumOr(data.category, MONEY_CATEGORIES, 'other');
        const rawLimit = Number(data.monthlyLimitMad ?? 0);
        if (!Number.isFinite(rawLimit) || rawLimit < 0 || rawLimit > 500_000_000) {
          return sendJson(res, 400, { error: 'invalid_amount', message: 'Invalid budget limit.' });
        }
        const limit = Math.round(rawLimit * 100) / 100;
        if (limit <= 0) {
          await sql`DELETE FROM money_budgets WHERE owner_id = ${ownerId} AND category = ${category}`;
        } else {
          const newId = makeId('wbud', ownerId);
          await sql`
            INSERT INTO money_budgets (id, owner_id, category, monthly_limit_mad, updated_at)
            VALUES (${newId}, ${ownerId}, ${category}, ${limit}, NOW())
            ON CONFLICT (owner_id, category) DO UPDATE SET
              monthly_limit_mad = EXCLUDED.monthly_limit_mad,
              updated_at = NOW()
          `;
        }
        await logAudit({ id: admin.id, email: admin.email }, 'wallet.budget.set', 'money_budget', category, `Set budget ${category} = ${limit} MAD/month`);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 200, { state });
      }

      // ---- RECURRING BILLS & SUBSCRIPTIONS ----
      const advanceBillDate = (isoDate: string, frequency: string, dueDay: number): string => {
        const base = /^\d{4}-\d{2}-\d{2}$/.test(isoDate) ? isoDate : new Date().toISOString().slice(0, 10);
        const [y, m, d] = base.split('-').map(Number);
        if (frequency === 'weekly') {
          const dt = new Date(Date.UTC(y, m - 1, d + 7));
          return dt.toISOString().slice(0, 10);
        }
        if (frequency === 'yearly') {
          const dt = new Date(Date.UTC(y + 1, m - 1, 1));
          const maxD = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)).getUTCDate();
          dt.setUTCDate(Math.min(Math.max(1, dueDay || d), maxD));
          return dt.toISOString().slice(0, 10);
        }
        // monthly (default): clamp dueDay to next month's length (e.g. Feb 28/29)
        const dt = new Date(Date.UTC(y, m, 1));
        const maxD = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)).getUTCDate();
        dt.setUTCDate(Math.min(Math.max(1, dueDay || d), maxD));
        return dt.toISOString().slice(0, 10);
      };

      if (action === 'wallet.bill.create') {
        const name = sanitizeText(data.name, 120);
        if (!name) return sendJson(res, 400, { error: 'invalid_name', message: 'Bill name is required.' });
        const rawAmount = Number(data.amount);
        if (!Number.isFinite(rawAmount) || rawAmount <= 0 || rawAmount > 500_000_000) {
          return sendJson(res, 400, { error: 'invalid_amount', message: 'Amount must be greater than 0.' });
        }
        const amount = Math.round(rawAmount * 100) / 100;
        const frequency = enumOr(data.frequency, MONEY_BILL_FREQUENCIES, 'monthly');
        const category = enumOr(data.category, MONEY_CATEGORIES, 'bills');
        const accountIdRaw = sanitizeText(data.accountId, 120);
        let accountId: string | null = null;
        let currency: (typeof MONEY_CURRENCIES)[number] = enumOr(data.currency, MONEY_CURRENCIES, 'MAD');
        if (accountIdRaw) {
          const accRow = (await sql`SELECT id, currency FROM money_accounts WHERE id = ${accountIdRaw} AND owner_id = ${ownerId} LIMIT 1`)[0];
          if (accRow) {
            accountId = String(accRow.id);
            currency = enumOr(accRow.currency, MONEY_CURRENCIES, 'MAD');
          }
        }
        const propIdRaw = sanitizeText(data.propertyId, 120);
        let propertyId: string | null = null;
        if (propIdRaw) {
          const propRow = (await sql`SELECT id FROM properties WHERE id = ${propIdRaw} AND owner_id = ${ownerId} LIMIT 1`)[0];
          if (propRow) propertyId = String(propRow.id);
        }
        const settingsRow = (await sql`SELECT exchange_rates FROM landlord_settings WHERE owner_id = ${ownerId} LIMIT 1`)[0];
        const ratesObj = (settingsRow?.exchange_rates && typeof settingsRow.exchange_rates === 'object')
          ? (settingsRow.exchange_rates as Record<string, unknown>)
          : {};
        const amountMad = toMadAmount(amount, currency, ratesObj, data.amountMad);
        const nextDueDate = isValidIsoDate(data.nextDueDate) ? data.nextDueDate : new Date().toISOString().slice(0, 10);
        const dueDay = safeInt(data.dueDay, Number(nextDueDate.slice(8, 10)) || 1, 1, 31);
        const autoRemind = data.autoRemind !== false;
        const notes = sanitizeText(data.notes, 500);
        const newId = makeId('wbill', ownerId);

        await sql`
          INSERT INTO money_recurring_bills (
            id, owner_id, name, category, account_id, property_id,
            amount, currency, amount_mad, frequency, due_day, next_due_date,
            auto_remind, is_active, notes
          )
          VALUES (
            ${newId}, ${ownerId}, ${name}, ${category}, ${accountId}, ${propertyId},
            ${amount}, ${currency}, ${amountMad}, ${frequency}, ${dueDay}, ${nextDueDate},
            ${autoRemind}, TRUE, ${notes}
          )
        `;
        await logAudit({ id: admin.id, email: admin.email }, 'wallet.bill.create', 'money_bill', newId, `Added recurring bill "${name}" (${amount} ${currency}/${frequency})`);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 201, { state, id: newId });
      }

      if (action === 'wallet.bill.update' && SAFE_ID_REGEX.test(id)) {
        const cur = (await sql`SELECT * FROM money_recurring_bills WHERE id = ${id} AND owner_id = ${ownerId} LIMIT 1`)[0];
        if (!cur) return sendJson(res, 404, { error: 'not_found' });
        const name = data.name !== undefined ? sanitizeText(data.name, 120) : String(cur.name);
        if (!name) return sendJson(res, 400, { error: 'invalid_name', message: 'Bill name is required.' });
        const rawAmount = data.amount !== undefined ? Number(data.amount) : Number(cur.amount ?? 0);
        if (!Number.isFinite(rawAmount) || rawAmount <= 0 || rawAmount > 500_000_000) {
          return sendJson(res, 400, { error: 'invalid_amount', message: 'Amount must be greater than 0.' });
        }
        const amount = Math.round(rawAmount * 100) / 100;
        const frequency = enumOr(data.frequency ?? cur.frequency, MONEY_BILL_FREQUENCIES, 'monthly');
        const category = enumOr(data.category ?? cur.category, MONEY_CATEGORIES, 'bills');
        let accountId: string | null = cur.account_id ? String(cur.account_id) : null;
        let currency = enumOr(data.currency ?? cur.currency, MONEY_CURRENCIES, 'MAD');
        if (data.accountId !== undefined) {
          const rawAcc = sanitizeText(data.accountId, 120);
          if (!rawAcc) {
            accountId = null;
          } else {
            const accRow = (await sql`SELECT id, currency FROM money_accounts WHERE id = ${rawAcc} AND owner_id = ${ownerId} LIMIT 1`)[0];
            if (accRow) {
              accountId = String(accRow.id);
              currency = enumOr(accRow.currency, MONEY_CURRENCIES, 'MAD');
            }
          }
        }
        let propertyId: string | null = cur.property_id ? String(cur.property_id) : null;
        if (data.propertyId !== undefined) {
          const rawProp = sanitizeText(data.propertyId, 120);
          if (!rawProp) {
            propertyId = null;
          } else {
            const propRow = (await sql`SELECT id FROM properties WHERE id = ${rawProp} AND owner_id = ${ownerId} LIMIT 1`)[0];
            propertyId = propRow ? String(propRow.id) : null;
          }
        }
        const settingsRow = (await sql`SELECT exchange_rates FROM landlord_settings WHERE owner_id = ${ownerId} LIMIT 1`)[0];
        const ratesObj = (settingsRow?.exchange_rates && typeof settingsRow.exchange_rates === 'object')
          ? (settingsRow.exchange_rates as Record<string, unknown>)
          : {};
        const amountMad = toMadAmount(
          amount,
          currency,
          ratesObj,
          data.amountMad !== undefined
            ? data.amountMad
            : currency === cur.currency && amount === Number(cur.amount)
              ? cur.amount_mad
              : undefined
        );
        const nextDueDate = data.nextDueDate !== undefined && isValidIsoDate(data.nextDueDate)
          ? data.nextDueDate
          : String(cur.next_due_date);
        const dueDay = safeInt(data.dueDay, Number(nextDueDate.slice(8, 10)) || Number(cur.due_day) || 1, 1, 31);
        const autoRemind = data.autoRemind !== undefined ? Boolean(data.autoRemind) : cur.auto_remind !== false;
        const isActive = data.isActive !== undefined ? Boolean(data.isActive) : cur.is_active !== false;
        const notes = data.notes !== undefined ? sanitizeText(data.notes, 500) : String(cur.notes ?? '');

        await sql`
          UPDATE money_recurring_bills
          SET name = ${name},
              category = ${category},
              account_id = ${accountId},
              property_id = ${propertyId},
              amount = ${amount},
              currency = ${currency},
              amount_mad = ${amountMad},
              frequency = ${frequency},
              due_day = ${dueDay},
              next_due_date = ${nextDueDate},
              auto_remind = ${autoRemind},
              is_active = ${isActive},
              notes = ${notes},
              updated_at = NOW()
          WHERE id = ${id} AND owner_id = ${ownerId}
        `;
        await logAudit({ id: admin.id, email: admin.email }, 'wallet.bill.update', 'money_bill', id, `Updated recurring bill "${name}"`);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 200, { state });
      }

      if (action === 'wallet.bill.pay' && SAFE_ID_REGEX.test(id)) {
        const cur = (await sql`SELECT * FROM money_recurring_bills WHERE id = ${id} AND owner_id = ${ownerId} LIMIT 1`)[0];
        if (!cur) return sendJson(res, 404, { error: 'not_found' });
        const accIdReq = sanitizeText(data.accountId, 120) || (cur.account_id ? String(cur.account_id) : '');
        const accRow = accIdReq
          ? (await sql`SELECT id, name, currency FROM money_accounts WHERE id = ${accIdReq} AND owner_id = ${ownerId} LIMIT 1`)[0]
          : (await sql`SELECT id, name, currency FROM money_accounts WHERE owner_id = ${ownerId} AND is_archived = FALSE ORDER BY is_payout_default DESC, created_at ASC LIMIT 1`)[0];
        if (!accRow) {
          return sendJson(res, 400, { error: 'invalid_account', message: 'Please select an account to pay from.' });
        }
        const paidDate = isValidIsoDate(data.paidDate) ? data.paidDate : new Date().toISOString().slice(0, 10);
        const paidMonth = paidDate.slice(0, 7);
        const rawAmt = data.amount !== undefined ? Number(data.amount) : Number(cur.amount ?? 0);
        if (!Number.isFinite(rawAmt) || rawAmt <= 0 || rawAmt > 500_000_000) {
          return sendJson(res, 400, { error: 'invalid_amount', message: 'Amount must be greater than 0.' });
        }
        const amountMadBase = Number(cur.amount_mad ?? rawAmt);
        const accCurrency = enumOr(accRow.currency, MONEY_CURRENCIES, 'MAD');
        const settingsRow = (await sql`SELECT exchange_rates FROM landlord_settings WHERE owner_id = ${ownerId} LIMIT 1`)[0];
        const ratesObj = (settingsRow?.exchange_rates && typeof settingsRow.exchange_rates === 'object')
          ? (settingsRow.exchange_rates as Record<string, unknown>)
          : {};
        const finalAmount =
          accCurrency === cur.currency
            ? Math.round(rawAmt * 100) / 100
            : accCurrency === 'MAD'
              ? Math.round(amountMadBase * 100) / 100
              : Math.round(
                  amountMadBase *
                    (Number(ratesObj[accCurrency]) > 0.0001
                      ? Number(ratesObj[accCurrency])
                      : accCurrency === 'EUR'
                        ? 1 / 10.85
                        : accCurrency === 'USD'
                          ? 1 / 10.0
                          : 1 / 12.75) *
                    100
                ) / 100;
        const amountMad = toMadAmount(finalAmount, accCurrency, ratesObj);
        const billName = String(cur.name ?? 'Facture');
        const txId = makeId('wtx', ownerId);
        const cycleSourceId = `${id}:${String(cur.next_due_date || paidDate)}`;

        await sql`
          INSERT INTO money_transactions (
            id, owner_id, type, account_id, category, title,
            amount, currency, amount_mad, status, date, month, merchant, notes,
            source_type, source_id
          )
          VALUES (
            ${txId}, ${ownerId}, 'expense', ${String(accRow.id)}, ${enumOr(cur.category, MONEY_CATEGORIES, 'bills')},
            ${billName}, ${finalAmount}, ${accCurrency}, ${amountMad}, 'completed', ${paidDate}, ${paidMonth},
            ${billName}, ${`Paiement récurrent (${String(cur.frequency)})`}, 'recurring_bill', ${cycleSourceId}
          )
          ON CONFLICT (owner_id, source_type, source_id) WHERE source_id IS NOT NULL DO NOTHING
        `;

        // Optionally also log as apartment expense if bill is linked to a property
        if (cur.property_id && data.logPropertyExpense === true) {
          const expId = makeId('exp', ownerId);
          await sql`
            INSERT INTO expenses (id, owner_id, property_id, category, title, amount_mad, date, month, vendor, notes)
            VALUES (
              ${expId}, ${ownerId}, ${String(cur.property_id)}, 'utilities',
              ${billName}, ${Math.round(amountMad)}, ${paidDate}, ${paidMonth},
              ${billName}, ${'Loggé depuis Abonnements & Charges'}
            )
          `;
        }

        const nextDue = advanceBillDate(String(cur.next_due_date || paidDate), String(cur.frequency || 'monthly'), Number(cur.due_day || 1));
        await sql`
          UPDATE money_recurring_bills
          SET last_paid_date = ${paidDate},
              last_paid_month = ${paidMonth},
              next_due_date = ${nextDue},
              updated_at = NOW()
          WHERE id = ${id} AND owner_id = ${ownerId}
        `;
        await logAudit({ id: admin.id, email: admin.email }, 'wallet.bill.pay', 'money_bill', id, `Paid recurring bill "${billName}" ${finalAmount} ${accCurrency} from ${String(accRow.name)}`);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 200, {
          state,
          walletSync: {
            synced: true,
            accountName: String(accRow.name),
            amount: finalAmount,
            currency: accCurrency,
          },
        });
      }

      if (action === 'wallet.bill.delete' && SAFE_ID_REGEX.test(id)) {
        await sql`DELETE FROM money_recurring_bills WHERE id = ${id} AND owner_id = ${ownerId}`;
        await logAudit({ id: admin.id, email: admin.email }, 'wallet.bill.delete', 'money_bill', id, `Deleted recurring bill ${id}`);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 200, { state });
      }

      // ---- SAVINGS GOALS / REVOLUT POCKETS ----
      const resolveMadToCurrencyAmount = async (amountMad: number, currency: string) => {
        if (currency === 'MAD') return amountMad;
        const settingsRow = (await sql`SELECT exchange_rates FROM landlord_settings WHERE owner_id = ${ownerId} LIMIT 1`)[0];
        const ratesObj =
          settingsRow?.exchange_rates && typeof settingsRow.exchange_rates === 'object'
            ? (settingsRow.exchange_rates as Record<string, unknown>)
            : {};
        const rate =
          Number(ratesObj[currency]) > 0.0001
            ? Number(ratesObj[currency])
            : currency === 'EUR'
              ? 1 / 10.85
              : currency === 'USD'
                ? 1 / 10.0
                : 1 / 12.75;
        return Math.round(amountMad * rate * 100) / 100;
      };

      if (action === 'wallet.goal.create') {
        const name = sanitizeText(data.name, 120);
        if (!name) return sendJson(res, 400, { error: 'invalid_name', message: 'Pocket name is required.' });
        const rawTarget = Number(data.targetAmountMad);
        if (!Number.isFinite(rawTarget) || rawTarget <= 0 || rawTarget > 500_000_000) {
          return sendJson(res, 400, { error: 'invalid_amount', message: 'Target amount must be greater than 0.' });
        }
        const targetAmountMad = Math.round(rawTarget * 100) / 100;
        const rawCurrent = Number(data.currentAmountMad ?? 0);
        const currentAmountMad = Number.isFinite(rawCurrent) && rawCurrent >= 0
          ? Math.round(Math.min(rawCurrent, 500_000_000) * 100) / 100
          : 0;
        const linkedRaw = sanitizeText(data.linkedAccountId, 120);
        let linkedAccountId: string | null = null;
        if (linkedRaw) {
          const accRow = (await sql`SELECT id FROM money_accounts WHERE id = ${linkedRaw} AND owner_id = ${ownerId} LIMIT 1`)[0];
          if (accRow) linkedAccountId = String(accRow.id);
        }
        const syncWithAccount = Boolean(data.syncWithAccount && linkedAccountId);
        const depositFromRaw = sanitizeText(data.depositFromAccountId, 120);
        const targetDate = isValidIsoDate(data.targetDate) ? data.targetDate : null;
        const color = safeHexColor(data.color, '#7C3AED');
        const icon = enumOr(data.icon, MONEY_GOAL_ICONS, 'target');
        const notes = sanitizeText(data.notes, 500);
        const storedCurrent = syncWithAccount ? 0 : currentAmountMad;
        const isCompleted = !syncWithAccount && storedCurrent >= targetAmountMad;
        const newId = makeId('wgoal', ownerId);

        await sql`
          INSERT INTO money_goals (
            id, owner_id, name, target_amount_mad, current_amount_mad,
            linked_account_id, sync_with_account, target_date, color, icon, notes, is_completed
          )
          VALUES (
            ${newId}, ${ownerId}, ${name}, ${targetAmountMad}, ${storedCurrent},
            ${linkedAccountId}, ${syncWithAccount}, ${targetDate}, ${color}, ${icon}, ${notes}, ${isCompleted}
          )
        `;

        // Optional initial funding debited straight from a real account
        if (depositFromRaw && currentAmountMad > 0 && (!syncWithAccount || depositFromRaw !== linkedAccountId)) {
          const srcAcc = (await sql`SELECT id, name, currency FROM money_accounts WHERE id = ${depositFromRaw} AND owner_id = ${ownerId} LIMIT 1`)[0];
          if (srcAcc) {
            const srcCur = enumOr(srcAcc.currency, MONEY_CURRENCIES, 'MAD');
            const txAmt = await resolveMadToCurrencyAmount(currentAmountMad, srcCur);
            const today = new Date().toISOString().slice(0, 10);
            const txId = makeId('wtx', ownerId);
            const toAccId = syncWithAccount && linkedAccountId ? linkedAccountId : null;
            await sql`
              INSERT INTO money_transactions (
                id, owner_id, type, account_id, to_account_id, category, title,
                amount, currency, amount_mad, status, date, month, merchant, notes,
                source_type, source_id
              )
              VALUES (
                ${txId}, ${ownerId}, 'transfer', ${String(srcAcc.id)}, ${toAccId},
                'transfer', ${`Dépôt · ${name}`}, ${txAmt}, ${srcCur}, ${currentAmountMad},
                'completed', ${today}, ${today.slice(0, 7)}, ${name}, ${'Dépôt initial pocket'},
                'pocket_deposit', ${`${newId}:${txId}`}
              )
            `;
          }
        }

        await logAudit({ id: admin.id, email: admin.email }, 'wallet.goal.create', 'money_goal', newId, `Created pocket "${name}" (${targetAmountMad} MAD)`);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 201, { state, id: newId });
      }

      if (action === 'wallet.goal.update' && SAFE_ID_REGEX.test(id)) {
        const cur = (await sql`SELECT * FROM money_goals WHERE id = ${id} AND owner_id = ${ownerId} LIMIT 1`)[0];
        if (!cur) return sendJson(res, 404, { error: 'not_found' });
        const name = data.name !== undefined ? sanitizeText(data.name, 120) : String(cur.name);
        if (!name) return sendJson(res, 400, { error: 'invalid_name', message: 'Pocket name is required.' });
        const rawTarget = data.targetAmountMad !== undefined ? Number(data.targetAmountMad) : Number(cur.target_amount_mad ?? 0);
        if (!Number.isFinite(rawTarget) || rawTarget <= 0 || rawTarget > 500_000_000) {
          return sendJson(res, 400, { error: 'invalid_amount', message: 'Target amount must be greater than 0.' });
        }
        const targetAmountMad = Math.round(rawTarget * 100) / 100;
        const rawCurrent = data.currentAmountMad !== undefined ? Number(data.currentAmountMad) : Number(cur.current_amount_mad ?? 0);
        const currentAmountMad = Number.isFinite(rawCurrent) && rawCurrent >= 0
          ? Math.round(Math.min(rawCurrent, 500_000_000) * 100) / 100
          : Number(cur.current_amount_mad ?? 0);
        let linkedAccountId: string | null = cur.linked_account_id ? String(cur.linked_account_id) : null;
        if (data.linkedAccountId !== undefined) {
          const rawLink = sanitizeText(data.linkedAccountId, 120);
          if (!rawLink) {
            linkedAccountId = null;
          } else {
            const accRow = (await sql`SELECT id FROM money_accounts WHERE id = ${rawLink} AND owner_id = ${ownerId} LIMIT 1`)[0];
            linkedAccountId = accRow ? String(accRow.id) : null;
          }
        }
        const syncWithAccount = (data.syncWithAccount !== undefined ? Boolean(data.syncWithAccount) : Boolean(cur.sync_with_account)) && Boolean(linkedAccountId);
        const targetDate = data.targetDate !== undefined ? (isValidIsoDate(data.targetDate) ? data.targetDate : null) : (cur.target_date ? String(cur.target_date) : null);
        const color = data.color !== undefined ? safeHexColor(data.color, String(cur.color ?? '#7C3AED')) : String(cur.color ?? '#7C3AED');
        const icon = enumOr(data.icon ?? cur.icon, MONEY_GOAL_ICONS, 'target');
        const notes = data.notes !== undefined ? sanitizeText(data.notes, 500) : String(cur.notes ?? '');
        const isCompleted = data.isCompleted !== undefined ? Boolean(data.isCompleted) : (!syncWithAccount && currentAmountMad >= targetAmountMad);

        await sql`
          UPDATE money_goals
          SET name = ${name},
              target_amount_mad = ${targetAmountMad},
              current_amount_mad = ${currentAmountMad},
              linked_account_id = ${linkedAccountId},
              sync_with_account = ${syncWithAccount},
              target_date = ${targetDate},
              color = ${color},
              icon = ${icon},
              notes = ${notes},
              is_completed = ${isCompleted},
              updated_at = NOW()
          WHERE id = ${id} AND owner_id = ${ownerId}
        `;
        await logAudit({ id: admin.id, email: admin.email }, 'wallet.goal.update', 'money_goal', id, `Updated pocket "${name}"`);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 200, { state });
      }

      if (action === 'wallet.goal.contribute' && SAFE_ID_REGEX.test(id)) {
        const cur = (await sql`SELECT * FROM money_goals WHERE id = ${id} AND owner_id = ${ownerId} LIMIT 1`)[0];
        if (!cur) return sendJson(res, 404, { error: 'not_found' });
        const rawAmt = Number(data.amountMad);
        if (!Number.isFinite(rawAmt) || rawAmt <= 0 || rawAmt > 500_000_000) {
          return sendJson(res, 400, { error: 'invalid_amount', message: 'Deposit must be greater than 0.' });
        }
        const amountMad = Math.round(rawAmt * 100) / 100;
        const fromAccId = sanitizeText(data.fromAccountId, 120);
        const noteText = sanitizeText(data.notes, 300) || 'Dépôt pocket';
        const txDate = isValidIsoDate(data.date) ? data.date : new Date().toISOString().slice(0, 10);
        const linkedAccId = cur.linked_account_id ? String(cur.linked_account_id) : '';
        const isSynced = Boolean(cur.sync_with_account && linkedAccId);
        let walletSync: { synced: boolean; accountName?: string; amount?: number; currency?: string } | null = null;

        // Debit source account (for bank-synced pockets, transfer to linkedAccId; for virtual pockets, to_account_id = NULL)
        if (fromAccId && (!isSynced || fromAccId !== linkedAccId)) {
          const srcAcc = (await sql`SELECT id, name, currency FROM money_accounts WHERE id = ${fromAccId} AND owner_id = ${ownerId} LIMIT 1`)[0];
          const dstAcc = isSynced
            ? (await sql`SELECT id, name, currency FROM money_accounts WHERE id = ${linkedAccId} AND owner_id = ${ownerId} LIMIT 1`)[0]
            : null;
          if (srcAcc && (!isSynced || dstAcc)) {
            const srcCur = enumOr(srcAcc.currency, MONEY_CURRENCIES, 'MAD');
            const txAmt = await resolveMadToCurrencyAmount(amountMad, srcCur);
            const txId = makeId('wtx', ownerId);
            await sql`
              INSERT INTO money_transactions (
                id, owner_id, type, account_id, to_account_id, category, title,
                amount, currency, amount_mad, status, date, month, merchant, notes,
                source_type, source_id
              )
              VALUES (
                ${txId}, ${ownerId}, 'transfer', ${String(srcAcc.id)}, ${dstAcc ? String(dstAcc.id) : null},
                'transfer', ${`Dépôt · ${String(cur.name)}`}, ${txAmt}, ${srcCur}, ${amountMad},
                'completed', ${txDate}, ${txDate.slice(0, 7)}, ${String(cur.name)}, ${noteText},
                'pocket_deposit', ${`${id}:${txId}`}
              )
            `;
            walletSync = {
              synced: true,
              accountName: String(srcAcc.name),
              amount: txAmt,
              currency: srcCur,
            };
          }
        }

        // Increment virtual pocket balance (synced pockets derive live balance from their linked account)
        if (!isSynced) {
          const nextAmt = Math.round((Number(cur.current_amount_mad ?? 0) + amountMad) * 100) / 100;
          const nextDone = nextAmt >= Number(cur.target_amount_mad ?? 0);
          await sql`
            UPDATE money_goals
            SET current_amount_mad = ${nextAmt},
                is_completed = ${nextDone},
                updated_at = NOW()
            WHERE id = ${id} AND owner_id = ${ownerId}
          `;
        }
        await logAudit({ id: admin.id, email: admin.email }, 'wallet.goal.contribute', 'money_goal', id, `Deposited +${amountMad} MAD to pocket "${String(cur.name)}"`);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 200, { state, walletSync });
      }

      if (action === 'wallet.goal.withdraw' && SAFE_ID_REGEX.test(id)) {
        const cur = (await sql`SELECT * FROM money_goals WHERE id = ${id} AND owner_id = ${ownerId} LIMIT 1`)[0];
        if (!cur) return sendJson(res, 404, { error: 'not_found' });
        const rawAmt = Number(data.amountMad);
        if (!Number.isFinite(rawAmt) || rawAmt <= 0 || rawAmt > 500_000_000) {
          return sendJson(res, 400, { error: 'invalid_amount', message: 'Withdrawal must be greater than 0.' });
        }
        const amountMad = Math.round(rawAmt * 100) / 100;
        const toAccId = sanitizeText(data.toAccountId, 120);
        const noteText = sanitizeText(data.notes, 300) || 'Retrait pocket';
        const txDate = isValidIsoDate(data.date) ? data.date : new Date().toISOString().slice(0, 10);
        const linkedAccId = cur.linked_account_id ? String(cur.linked_account_id) : '';
        const isSynced = Boolean(cur.sync_with_account && linkedAccId);

        if (!isSynced) {
          const curSaved = Number(cur.current_amount_mad ?? 0);
          if (amountMad > curSaved + 0.01) {
            return sendJson(res, 400, { error: 'insufficient_pocket', message: 'Amount exceeds the pocket balance.' });
          }
          const nextAmt = Math.max(0, Math.round((curSaved - amountMad) * 100) / 100);
          const nextDone = nextAmt >= Number(cur.target_amount_mad ?? 0);
          await sql`
            UPDATE money_goals
            SET current_amount_mad = ${nextAmt},
                is_completed = ${nextDone},
                updated_at = NOW()
            WHERE id = ${id} AND owner_id = ${ownerId}
          `;
        }

        let walletSync: { synced: boolean; accountName?: string; amount?: number; currency?: string } | null = null;
        if (toAccId && (!isSynced || toAccId !== linkedAccId)) {
          const dstAcc = (await sql`SELECT id, name, currency FROM money_accounts WHERE id = ${toAccId} AND owner_id = ${ownerId} LIMIT 1`)[0];
          const srcAcc = isSynced
            ? (await sql`SELECT id, name, currency FROM money_accounts WHERE id = ${linkedAccId} AND owner_id = ${ownerId} LIMIT 1`)[0]
            : null;
          if (dstAcc && (!isSynced || srcAcc)) {
            const txCur = isSynced && srcAcc
              ? enumOr(srcAcc.currency, MONEY_CURRENCIES, 'MAD')
              : enumOr(dstAcc.currency, MONEY_CURRENCIES, 'MAD');
            const txAmt = await resolveMadToCurrencyAmount(amountMad, txCur);
            const txId = makeId('wtx', ownerId);
            await sql`
              INSERT INTO money_transactions (
                id, owner_id, type, account_id, to_account_id, category, title,
                amount, currency, amount_mad, status, date, month, merchant, notes,
                source_type, source_id
              )
              VALUES (
                ${txId}, ${ownerId}, 'transfer',
                ${isSynced && srcAcc ? String(srcAcc.id) : String(dstAcc.id)},
                ${isSynced ? String(dstAcc.id) : null},
                'transfer', ${`Retrait · ${String(cur.name)}`}, ${txAmt}, ${txCur}, ${amountMad},
                'completed', ${txDate}, ${txDate.slice(0, 7)}, ${String(cur.name)}, ${noteText},
                'pocket_withdraw', ${`${id}:${txId}`}
              )
            `;
            walletSync = {
              synced: true,
              accountName: String(dstAcc.name),
              amount: txAmt,
              currency: txCur,
            };
          }
        }

        await logAudit({ id: admin.id, email: admin.email }, 'wallet.goal.withdraw', 'money_goal', id, `Withdrew -${amountMad} MAD from pocket "${String(cur.name)}"`);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 200, { state, walletSync });
      }

      if (action === 'wallet.goal.delete' && SAFE_ID_REGEX.test(id)) {
        const cur = (await sql`SELECT * FROM money_goals WHERE id = ${id} AND owner_id = ${ownerId} LIMIT 1`)[0];
        if (!cur) return sendJson(res, 404, { error: 'not_found' });
        const refundAccountId = sanitizeText(data.refundAccountId ?? body.refundAccountId, 120);
        const curAmt = Number(cur.current_amount_mad ?? 0);
        if (!cur.sync_with_account && curAmt > 0 && refundAccountId) {
          const dstAcc = (await sql`SELECT id, name, currency FROM money_accounts WHERE id = ${refundAccountId} AND owner_id = ${ownerId} LIMIT 1`)[0];
          if (dstAcc) {
            const dstCur = enumOr(dstAcc.currency, MONEY_CURRENCIES, 'MAD');
            const txAmt = await resolveMadToCurrencyAmount(curAmt, dstCur);
            const today = new Date().toISOString().slice(0, 10);
            const txId = makeId('wtx', ownerId);
            await sql`
              INSERT INTO money_transactions (
                id, owner_id, type, account_id, to_account_id, category, title,
                amount, currency, amount_mad, status, date, month, merchant, notes,
                source_type, source_id
              )
              VALUES (
                ${txId}, ${ownerId}, 'transfer', ${String(dstAcc.id)}, NULL,
                'transfer', ${`Clôture · ${String(cur.name)}`}, ${txAmt}, ${dstCur}, ${curAmt},
                'completed', ${today}, ${today.slice(0, 7)}, ${String(cur.name)}, ${'Solde restitué après suppression du pocket'},
                'pocket_withdraw', ${`${id}:${txId}`}
              )
            `;
          }
        }
        await sql`DELETE FROM money_goals WHERE id = ${id} AND owner_id = ${ownerId}`;
        await logAudit({ id: admin.id, email: admin.email }, 'wallet.goal.delete', 'money_goal', id, `Deleted pocket ${id}`);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 200, { state });
      }

      // ---- MAINTENANCE (auto-synced with expenses!) ----
      if (action === 'maintenance.create') {
        const propertyId = sanitizeText(data.propertyId, 120);
        const propCheck = await sql`SELECT id FROM properties WHERE id = ${propertyId} AND owner_id = ${ownerId} LIMIT 1`;
        if (!propCheck[0]) return sendJson(res, 400, { error: 'invalid_reference' });
        const newId = makeId('mt', ownerId);
        const title = sanitizeText(data.title, 180);
        if (!title) return sendJson(res, 400, { error: 'invalid_title' });
        const reportedDate = isValidIsoDate(data.reportedDate) ? data.reportedDate : new Date().toISOString().slice(0, 10);
        const scheduledDate = isValidIsoDate(data.scheduledDate) ? data.scheduledDate : null;
        const resolvedDate = isValidIsoDate(data.resolvedDate) ? data.resolvedDate : null;
        const technicianName = sanitizeText(data.technicianName, 140);
        const costMad = safeInt(data.costMad, 0, 0, 50_000_000);

        await sql`
          INSERT INTO maintenance_tickets (
            id, owner_id, property_id, title, description, category, priority, status,
            reported_date, scheduled_date, resolved_date, technician_name, technician_phone, cost_mad
          )
          VALUES (
            ${newId}, ${ownerId}, ${propertyId}, ${title}, ${sanitizeText(data.description, 2000)},
            ${enumOr(data.category, MAINT_CATEGORIES, 'general')},
            ${enumOr(data.priority, MAINT_PRIORITIES, 'medium')},
            ${enumOr(data.status, MAINT_STATUSES, 'open')},
            ${reportedDate}, ${scheduledDate}, ${resolvedDate},
            ${technicianName}, ${sanitizeText(data.technicianPhone, 40)}, ${costMad}
          )
        `;
        await syncMaintenanceExpenseInDb(ownerId, {
          id: newId,
          propertyId,
          title,
          costMad,
          date: resolvedDate || scheduledDate || reportedDate,
          vendor: technicianName,
        });
        await logAudit({ id: admin.id, email: admin.email }, 'maintenance.create', 'maintenance', newId, `Logged ticket "${title}"`);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 201, { state, id: newId });
      }

      if (action === 'maintenance.update' && SAFE_ID_REGEX.test(id)) {
        const curRows = await sql`SELECT * FROM maintenance_tickets WHERE id = ${id} AND owner_id = ${ownerId} LIMIT 1`;
        if (!curRows[0]) return sendJson(res, 404, { error: 'not_found' });
        const cur = curRows[0];
        const propertyId = data.propertyId ? sanitizeText(data.propertyId, 120) : String(cur.property_id);
        const title = data.title !== undefined ? sanitizeText(data.title, 180) || String(cur.title) : String(cur.title);
        const status = enumOr(data.status, MAINT_STATUSES, enumOr(cur.status, MAINT_STATUSES, 'open'));
        const scheduledDate = data.scheduledDate !== undefined ? (isValidIsoDate(data.scheduledDate) ? data.scheduledDate : null) : (cur.scheduled_date ? String(cur.scheduled_date) : null);
        const resolvedDate = data.resolvedDate !== undefined ? (isValidIsoDate(data.resolvedDate) ? data.resolvedDate : null) : (status === 'resolved' ? (cur.resolved_date ? String(cur.resolved_date) : new Date().toISOString().slice(0, 10)) : null);
        const technicianName = data.technicianName !== undefined ? sanitizeText(data.technicianName, 140) : String(cur.technician_name ?? '');
        const costMad = data.costMad !== undefined ? safeInt(data.costMad, 0, 0, 50_000_000) : Number(cur.cost_mad);

        await sql`
          UPDATE maintenance_tickets
          SET property_id = ${propertyId},
              title = ${title},
              description = ${data.description !== undefined ? sanitizeText(data.description, 2000) : String(cur.description)},
              category = ${enumOr(data.category, MAINT_CATEGORIES, enumOr(cur.category, MAINT_CATEGORIES, 'general'))},
              priority = ${enumOr(data.priority, MAINT_PRIORITIES, enumOr(cur.priority, MAINT_PRIORITIES, 'medium'))},
              status = ${status},
              scheduled_date = ${scheduledDate},
              resolved_date = ${resolvedDate},
              technician_name = ${technicianName},
              technician_phone = ${data.technicianPhone !== undefined ? sanitizeText(data.technicianPhone, 40) : String(cur.technician_phone)},
              cost_mad = ${costMad}
          WHERE id = ${id} AND owner_id = ${ownerId}
        `;
        await syncMaintenanceExpenseInDb(ownerId, {
          id,
          propertyId,
          title,
          costMad,
          date: resolvedDate || scheduledDate || String(cur.reported_date),
          vendor: technicianName,
        });
        await logAudit({ id: admin.id, email: admin.email }, 'maintenance.update', 'maintenance', id, `Updated ticket ${id}`);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 200, { state });
      }

      if (action === 'maintenance.delete' && SAFE_ID_REGEX.test(id)) {
        await sql`DELETE FROM maintenance_tickets WHERE id = ${id} AND owner_id = ${ownerId}`;
        await sql`DELETE FROM expenses WHERE owner_id = ${ownerId} AND maintenance_ticket_id = ${id}`;
        await logAudit({ id: admin.id, email: admin.email }, 'maintenance.delete', 'maintenance', id, `Deleted ticket ${id}`);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 200, { state });
      }

      if (action === 'maintenance.bulk_resolve') {
        const today = new Date().toISOString().slice(0, 10);
        const updated = await sql`
          UPDATE maintenance_tickets
          SET status = 'resolved', resolved_date = ${today}
          WHERE owner_id = ${ownerId} AND status <> 'resolved'
          RETURNING id
        `;
        await logAudit({ id: admin.id, email: admin.email }, 'maintenance.bulk_resolve', 'maintenance', String(updated.length), `Bulk resolved ${updated.length} ticket(s)`);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 200, { state, count: updated.length });
      }

      // ---- ONBOARDING INVITES (192-bit cryptographic tokens, 14-day expiry) ----
      if (action === 'invite.create') {
        const propertyId = sanitizeText(data.propertyId, 120);
        const propCheck = await sql`SELECT id FROM properties WHERE id = ${propertyId} AND owner_id = ${ownerId} LIMIT 1`;
        if (!propCheck[0]) return sendJson(res, 400, { error: 'invalid_reference' });
        const tenantName = sanitizeText(data.tenantName, 160);
        if (!tenantName) return sendJson(res, 400, { error: 'invalid_name' });
        const token = generateOpaqueToken(24);
        const createdAt = new Date().toISOString().slice(0, 10);
        await sql`
          INSERT INTO onboarding_invites (
            token, owner_id, property_id, tenant_name, tenant_phone, tenant_email,
            lease_type, base_rent_mad, syndic_mad, deposit_mad, start_date,
            duration_months, status, created_at, expires_at
          )
          VALUES (
            ${token}, ${ownerId}, ${propertyId}, ${tenantName},
            ${sanitizeText(data.tenantPhone, 40)}, ${sanitizeText(data.tenantEmail, 254)},
            ${enumOr(data.leaseType, LEASE_TYPES, 'residential')},
            ${safeInt(data.baseRentMad, 0, 0, 50_000_000)},
            ${safeInt(data.syndicMad, 0, 0, 10_000_000)},
            ${safeInt(data.depositMad, 0, 0, 100_000_000)},
            ${isValidIsoDate(data.startDate) ? data.startDate : createdAt},
            ${safeInt(data.durationMonths, 12, 1, 120)},
            'pending', ${createdAt}, NOW() + INTERVAL '14 days'
          )
        `;
        await logAudit({ id: admin.id, email: admin.email }, 'onboarding.create', 'invite', token.slice(0, 10), `Created onboarding link for "${tenantName}"`);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 201, { state, token });
      }

      if (action === 'invite.update' && SAFE_ID_REGEX.test(id)) {
        const curRows = await sql`SELECT * FROM onboarding_invites WHERE token = ${id} AND owner_id = ${ownerId} LIMIT 1`;
        if (!curRows[0]) return sendJson(res, 404, { error: 'not_found' });
        const cur = curRows[0];
        await sql`
          UPDATE onboarding_invites
          SET tenant_name = ${data.tenantName !== undefined ? sanitizeText(data.tenantName, 160) || String(cur.tenant_name) : String(cur.tenant_name)},
              tenant_phone = ${data.tenantPhone !== undefined ? sanitizeText(data.tenantPhone, 40) : String(cur.tenant_phone)},
              tenant_email = ${data.tenantEmail !== undefined ? sanitizeText(data.tenantEmail, 254) : String(cur.tenant_email)},
              status = ${data.status === 'completed' || data.status === 'pending' ? data.status : String(cur.status)}
          WHERE token = ${id} AND owner_id = ${ownerId}
        `;
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 200, { state });
      }

      if (action === 'invite.delete' && SAFE_ID_REGEX.test(id)) {
        await sql`DELETE FROM onboarding_invites WHERE token = ${id} AND owner_id = ${ownerId}`;
        await logAudit({ id: admin.id, email: admin.email }, 'onboarding.delete', 'invite', id.slice(0, 10), 'Revoked onboarding invite');
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 200, { state });
      }

      if (action === 'caisse.create') {
        const rawAmount = Number(data.amount);
        if (!Number.isFinite(rawAmount) || rawAmount <= 0 || rawAmount > 500_000_000) {
          return sendJson(res, 400, { error: 'invalid_amount', message: 'Amount must be greater than 0.' });
        }
        const originalAmount = Math.round(rawAmount * 100) / 100;
        const currency = enumOr(data.currency, MONEY_CURRENCIES, 'MAD');
        const date = isValidIsoDate(data.date) ? data.date : new Date().toISOString().slice(0, 10);
        const month = date.slice(0, 7);
        const notes = sanitizeText(data.notes, 300);

        const settingsRow = (await sql`SELECT exchange_rates FROM landlord_settings WHERE owner_id = ${ownerId} LIMIT 1`)[0];
        const ratesObj = (settingsRow?.exchange_rates && typeof settingsRow.exchange_rates === 'object')
          ? (settingsRow.exchange_rates as Record<string, unknown>)
          : {};
        const amountMad = toMadAmount(originalAmount, currency, ratesObj, data.amountMad);
        const newId = makeId('cse', ownerId);

        await sql`
          INSERT INTO caisse_entries (
            id, owner_id, entry_date, month, amount_mad, original_amount, currency, notes
          )
          VALUES (
            ${newId}, ${ownerId}, ${date}, ${month}, ${amountMad}, ${originalAmount}, ${currency}, ${notes}
          )
        `;
        await logAudit({ id: admin.id, email: admin.email }, 'caisse.create', 'caisse_entry', newId, `Logged caisse extra ${originalAmount} ${currency} (${amountMad} MAD) on ${date}`);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 201, { state, id: newId });
      }

      if (action === 'caisse.update' && SAFE_ID_REGEX.test(id)) {
        const curRows = await sql`SELECT * FROM caisse_entries WHERE id = ${id} AND owner_id = ${ownerId} LIMIT 1`;
        const cur = curRows[0];
        if (!cur) return sendJson(res, 404, { error: 'not_found' });
        if (cur.deal_id) {
          return sendJson(res, 409, {
            error: 'linked_deal',
            message: 'Modifiez ce revenu directement depuis l’onglet Change.',
          });
        }

        const date = data.date !== undefined && isValidIsoDate(data.date) ? data.date : String(cur.entry_date);
        const month = date.slice(0, 7);
        const currency = data.currency !== undefined
          ? enumOr(data.currency, MONEY_CURRENCIES, 'MAD')
          : enumOr(cur.currency, MONEY_CURRENCIES, 'MAD');
        let originalAmount = Number(cur.original_amount ?? cur.amount_mad ?? 0);
        if (data.amount !== undefined) {
          const rawAmount = Number(data.amount);
          if (!Number.isFinite(rawAmount) || rawAmount <= 0 || rawAmount > 500_000_000) {
            return sendJson(res, 400, { error: 'invalid_amount', message: 'Amount must be greater than 0.' });
          }
          originalAmount = Math.round(rawAmount * 100) / 100;
        }
        const notes = data.notes !== undefined ? sanitizeText(data.notes, 300) : String(cur.notes ?? '');

        let amountMad = Number(cur.amount_mad ?? 0);
        if (data.amount !== undefined || data.currency !== undefined || data.amountMad !== undefined) {
          const settingsRow = (await sql`SELECT exchange_rates FROM landlord_settings WHERE owner_id = ${ownerId} LIMIT 1`)[0];
          const ratesObj = (settingsRow?.exchange_rates && typeof settingsRow.exchange_rates === 'object')
            ? (settingsRow.exchange_rates as Record<string, unknown>)
            : {};
          amountMad = toMadAmount(originalAmount, currency, ratesObj, data.amountMad);
        }

        await sql`
          UPDATE caisse_entries
          SET entry_date = ${date},
              month = ${month},
              amount_mad = ${amountMad},
              original_amount = ${originalAmount},
              currency = ${currency},
              notes = ${notes}
          WHERE id = ${id} AND owner_id = ${ownerId}
        `;
        await logAudit({ id: admin.id, email: admin.email }, 'caisse.update', 'caisse_entry', id, `Updated caisse entry ${originalAmount} ${currency} (${amountMad} MAD) on ${date}`);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 200, { state });
      }

      if (action === 'caisse.delete' && SAFE_ID_REGEX.test(id)) {
        const curRows = await sql`SELECT deal_id FROM caisse_entries WHERE id = ${id} AND owner_id = ${ownerId} LIMIT 1`;
        if (curRows[0]?.deal_id) {
          return sendJson(res, 409, {
            error: 'linked_deal',
            message: 'Supprimez ce revenu directement depuis l’onglet Change.',
          });
        }
        await sql`DELETE FROM caisse_entries WHERE id = ${id} AND owner_id = ${ownerId}`;
        await logAudit({ id: admin.id, email: admin.email }, 'caisse.delete', 'caisse_entry', id, `Deleted caisse entry ${id}`);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 200, { state });
      }

      if (action === 'caisse.goal') {
        const rawGoal = Number(data.monthlyGoalMad);
        if (!Number.isFinite(rawGoal) || rawGoal < 0 || rawGoal > 500_000_000) {
          return sendJson(res, 400, { error: 'invalid_amount', message: 'Goal must be 0 or greater.' });
        }
        const monthlyGoalMad = Math.round(rawGoal * 100) / 100;
        await sql`
          UPDATE landlord_settings
          SET caisse_monthly_goal_mad = ${monthlyGoalMad},
              updated_at = NOW()
          WHERE owner_id = ${ownerId}
        `;
        await logAudit({ id: admin.id, email: admin.email }, 'caisse.goal', 'settings', ownerId, `Updated caisse monthly goal to ${monthlyGoalMad} MAD`);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 200, { state });
      }

      const syncDealToCaisseEntry = async (deal: {
        id: string;
        status: string;
        sellDate: string;
        currency: string;
        amount: number;
        buyRate: number;
        sellRate: number;
        profitMad: number;
        sellOffice: string;
      }) => {
        if (deal.status === 'sold' && deal.profitMad > 0 && isValidIsoDate(deal.sellDate)) {
          const month = deal.sellDate.slice(0, 7);
          const officeSuffix = deal.sellOffice ? ` · ${deal.sellOffice}` : '';
          const noteText = sanitizeText(
            `Change ${deal.amount} ${deal.currency} (${deal.buyRate} → ${deal.sellRate})${officeSuffix}`,
            300
          );
          const existing = await sql`
            SELECT id FROM caisse_entries WHERE owner_id = ${ownerId} AND deal_id = ${deal.id} LIMIT 1
          `;
          if (existing[0]) {
            await sql`
              UPDATE caisse_entries
              SET entry_date = ${deal.sellDate},
                  month = ${month},
                  amount_mad = ${deal.profitMad},
                  original_amount = ${deal.profitMad},
                  currency = 'MAD',
                  notes = ${noteText}
              WHERE id = ${String(existing[0].id)} AND owner_id = ${ownerId}
            `;
          } else {
            const entryId = makeId('csed', ownerId);
            await sql`
              INSERT INTO caisse_entries (
                id, owner_id, entry_date, month, amount_mad, original_amount, currency, notes, deal_id
              )
              VALUES (
                ${entryId}, ${ownerId}, ${deal.sellDate}, ${month}, ${deal.profitMad}, ${deal.profitMad}, 'MAD', ${noteText}, ${deal.id}
              )
            `;
          }
        } else {
          await sql`DELETE FROM caisse_entries WHERE owner_id = ${ownerId} AND deal_id = ${deal.id}`;
        }
      };

      if (action === 'caisse.deal.create') {
        const rawAmount = Number(data.amount);
        if (!Number.isFinite(rawAmount) || rawAmount <= 0 || rawAmount > 500_000_000) {
          return sendJson(res, 400, { error: 'invalid_amount', message: 'Amount must be greater than 0.' });
        }
        const rawBuyRate = Number(data.buyRate);
        if (!Number.isFinite(rawBuyRate) || rawBuyRate <= 0 || rawBuyRate > 10_000) {
          return sendJson(res, 400, { error: 'invalid_rate', message: 'Buy rate must be greater than 0.' });
        }
        const rawSellRate = data.sellRate === '' || data.sellRate === undefined || data.sellRate === null
          ? 0
          : Number(data.sellRate);
        if (!Number.isFinite(rawSellRate) || rawSellRate < 0 || rawSellRate > 10_000) {
          return sendJson(res, 400, { error: 'invalid_rate', message: 'Sell rate must be 0 or greater.' });
        }
        const amount = Math.round(rawAmount * 100) / 100;
        const buyRate = Math.round(rawBuyRate * 10000) / 10000;
        const requestedOpen = data.status === 'open';
        const isSold = !requestedOpen && rawSellRate > 0;
        const sellRate = isSold ? Math.round(rawSellRate * 10000) / 10000 : 0;
        const currency = enumOr(data.currency, CAISSE_DEAL_CURRENCIES, 'EUR');
        const dealDate = isValidIsoDate(data.dealDate) ? data.dealDate : new Date().toISOString().slice(0, 10);
        const sellDate = isSold ? (isValidIsoDate(data.sellDate) ? data.sellDate : dealDate) : '';
        const month = (isSold ? sellDate : dealDate).slice(0, 7);
        const costMad = Math.round(amount * buyRate * 100) / 100;
        const revenueMad = isSold ? Math.round(amount * sellRate * 100) / 100 : 0;
        const profitMad = isSold ? Math.round((revenueMad - costMad) * 100) / 100 : 0;
        const status = isSold ? 'sold' : 'open';
        const buySource = sanitizeText(data.buySource, 120);
        const sellOffice = sanitizeText(data.sellOffice, 120);
        const notes = sanitizeText(data.notes, 300);
        const newId = makeId('cdl', ownerId);

        await sql`
          INSERT INTO caisse_deals (
            id, owner_id, deal_date, sell_date, month, currency, amount,
            buy_rate, sell_rate, cost_mad, revenue_mad, profit_mad,
            status, buy_source, sell_office, notes
          )
          VALUES (
            ${newId}, ${ownerId}, ${dealDate}, ${sellDate}, ${month}, ${currency}, ${amount},
            ${buyRate}, ${sellRate}, ${costMad}, ${revenueMad}, ${profitMad},
            ${status}, ${buySource}, ${sellOffice}, ${notes}
          )
        `;
        await syncDealToCaisseEntry({
          id: newId,
          status,
          sellDate,
          currency,
          amount,
          buyRate,
          sellRate,
          profitMad,
          sellOffice,
        });
        await logAudit(
          { id: admin.id, email: admin.email },
          'caisse.deal.create',
          'caisse_deal',
          newId,
          `${status === 'sold' ? 'Sold' : 'Opened'} exchange deal ${amount} ${currency} (${buyRate}${isSold ? ` -> ${sellRate}, profit ${profitMad} MAD` : ''})`
        );
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 201, { state, id: newId });
      }

      if ((action === 'caisse.deal.update' || action === 'caisse.deal.close') && SAFE_ID_REGEX.test(id)) {
        const curRows = await sql`SELECT * FROM caisse_deals WHERE id = ${id} AND owner_id = ${ownerId} LIMIT 1`;
        const cur = curRows[0];
        if (!cur) return sendJson(res, 404, { error: 'not_found' });

        const rawAmount = data.amount !== undefined ? Number(data.amount) : Number(cur.amount ?? 0);
        if (!Number.isFinite(rawAmount) || rawAmount <= 0 || rawAmount > 500_000_000) {
          return sendJson(res, 400, { error: 'invalid_amount', message: 'Amount must be greater than 0.' });
        }
        const rawBuyRate = data.buyRate !== undefined ? Number(data.buyRate) : Number(cur.buy_rate ?? 0);
        if (!Number.isFinite(rawBuyRate) || rawBuyRate <= 0 || rawBuyRate > 10_000) {
          return sendJson(res, 400, { error: 'invalid_rate', message: 'Buy rate must be greater than 0.' });
        }
        let rawSellRate = Number(cur.sell_rate ?? 0);
        if (data.sellRate !== undefined) {
          rawSellRate = data.sellRate === '' || data.sellRate === null ? 0 : Number(data.sellRate);
        }
        if (action === 'caisse.deal.close' && (!Number.isFinite(rawSellRate) || rawSellRate <= 0)) {
          return sendJson(res, 400, { error: 'invalid_rate', message: 'Sell rate must be greater than 0.' });
        }
        if (!Number.isFinite(rawSellRate) || rawSellRate < 0 || rawSellRate > 10_000) {
          return sendJson(res, 400, { error: 'invalid_rate', message: 'Sell rate must be 0 or greater.' });
        }

        const amount = Math.round(rawAmount * 100) / 100;
        const buyRate = Math.round(rawBuyRate * 10000) / 10000;
        const currency = data.currency !== undefined
          ? enumOr(data.currency, CAISSE_DEAL_CURRENCIES, 'EUR')
          : enumOr(cur.currency, CAISSE_DEAL_CURRENCIES, 'EUR');
        const dealDate = data.dealDate !== undefined && isValidIsoDate(data.dealDate)
          ? data.dealDate
          : String(cur.deal_date);
        const requestedOpen = action !== 'caisse.deal.close' && data.status === 'open';
        const isSold = !requestedOpen && rawSellRate > 0;
        const sellRate = isSold ? Math.round(rawSellRate * 10000) / 10000 : 0;
        const fallbackSellDate = cur.sell_date ? String(cur.sell_date) : (action === 'caisse.deal.close' ? new Date().toISOString().slice(0, 10) : dealDate);
        const sellDate = isSold
          ? (data.sellDate !== undefined && isValidIsoDate(data.sellDate) ? data.sellDate : fallbackSellDate)
          : '';
        const month = (isSold ? sellDate : dealDate).slice(0, 7);
        const costMad = Math.round(amount * buyRate * 100) / 100;
        const revenueMad = isSold ? Math.round(amount * sellRate * 100) / 100 : 0;
        const profitMad = isSold ? Math.round((revenueMad - costMad) * 100) / 100 : 0;
        const status = isSold ? 'sold' : 'open';
        const buySource = data.buySource !== undefined ? sanitizeText(data.buySource, 120) : String(cur.buy_source ?? '');
        const sellOffice = data.sellOffice !== undefined ? sanitizeText(data.sellOffice, 120) : String(cur.sell_office ?? '');
        const notes = data.notes !== undefined ? sanitizeText(data.notes, 300) : String(cur.notes ?? '');

        await sql`
          UPDATE caisse_deals
          SET deal_date = ${dealDate},
              sell_date = ${sellDate},
              month = ${month},
              currency = ${currency},
              amount = ${amount},
              buy_rate = ${buyRate},
              sell_rate = ${sellRate},
              cost_mad = ${costMad},
              revenue_mad = ${revenueMad},
              profit_mad = ${profitMad},
              status = ${status},
              buy_source = ${buySource},
              sell_office = ${sellOffice},
              notes = ${notes},
              updated_at = NOW()
          WHERE id = ${id} AND owner_id = ${ownerId}
        `;
        await syncDealToCaisseEntry({
          id,
          status,
          sellDate,
          currency,
          amount,
          buyRate,
          sellRate,
          profitMad,
          sellOffice,
        });
        await logAudit(
          { id: admin.id, email: admin.email },
          action,
          'caisse_deal',
          id,
          `${status === 'sold' ? 'Sold' : 'Updated'} exchange deal ${amount} ${currency} (${buyRate}${isSold ? ` -> ${sellRate}, profit ${profitMad} MAD` : ''})`
        );
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 200, { state });
      }

      if (action === 'caisse.deal.delete' && SAFE_ID_REGEX.test(id)) {
        await sql`DELETE FROM caisse_entries WHERE owner_id = ${ownerId} AND deal_id = ${id}`;
        await sql`DELETE FROM caisse_deals WHERE id = ${id} AND owner_id = ${ownerId}`;
        await logAudit({ id: admin.id, email: admin.email }, 'caisse.deal.delete', 'caisse_deal', id, `Deleted exchange deal ${id}`);
        const state = await fetchFullSnapshot(ownerId, admin.fullName, admin.email);
        return sendJson(res, 200, { state });
      }

      return sendJson(res, 400, { error: 'unknown_action' });
    }

    return sendJson(res, 405, { error: 'method_not_allowed' });
  } catch (err) {
    if (err instanceof PayloadTooLargeError) {
      return sendJson(res, 413, { error: 'payload_too_large' });
    }
    if (err instanceof InvalidJsonError) {
      return sendJson(res, 400, { error: 'invalid_json' });
    }
    console.error('Admin portfolio API error:', err);
    return sendJson(res, 500, { error: 'server_error' });
  }
}
