export type Language = 'fr' | 'en' | 'ar';
export type Currency = 'MAD' | 'EUR' | 'USD' | 'GBP';
export type Theme = 'light' | 'dark';

export type UserRole = 'user' | 'admin';

export interface AuthUser {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  countryCode: string;
  role?: UserRole;
  avatarUrl?: string;
  isActive?: boolean;
  authProvider?: 'google' | 'password' | 'both';
  createdAt: string;
  lastLoginAt?: string | null;
}

export interface AuthConfig {
  googleEnabled: boolean;
  dbConfigured: boolean;
}

export interface LocalAuditEntry {
  id: string;
  timestamp: string;
  action: string;
  entity: string;
  summary: string;
}

export interface ClientReservation {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  propertyId: string;
  propertyName: string;
  reservationType: 'viewing' | 'lease_request' | 'short_stay';
  checkIn: string;
  checkOut: string;
  guests: number;
  amountMad: number;
  status: 'pending' | 'confirmed' | 'cancelled';
  notes: string;
  createdAt: string;
}

export interface ClientTicket {
  id: string;
  userId: string;
  userEmail: string;
  propertyName: string;
  category: string;
  title: string;
  description: string;
  priority: 'urgent' | 'high' | 'medium' | 'low';
  allowEntry: boolean;
  status: 'submitted' | 'assigned' | 'scheduled' | 'in_progress' | 'resolved';
  rating: number | null;
  adminNote: string;
  createdAt: string;
}

export interface ClientMessage {
  id: string;
  userId: string;
  clientEmail?: string;
  clientName?: string;
  senderRole: 'client' | 'admin';
  senderName: string;
  topic: string;
  body: string;
  createdAt: string;
}

export type ExperienceCategory =
  | 'desert'
  | 'atlas'
  | 'medina'
  | 'air'
  | 'wellness'
  | 'event';

export interface MarrakechExperience {
  id: string;
  titleFr: string;
  titleEn: string;
  category: ExperienceCategory;
  neighborhood: string;
  meetingPoint: string;
  durationLabel: string;
  priceMad: number;
  rating: number;
  reviewCount: number;
  maxGuests: number;
  summaryFr: string;
  summaryEn: string;
  highlightsFr: string[];
  highlightsEn: string[];
  availableTimes: string[];
  imageUrl: string;
  mapUrl: string;
  isFeatured: boolean;
  isActive?: boolean;
}

export interface MarrakechRestaurant {
  id: string;
  name: string;
  cuisine: string;
  priceTier: '$' | '$$' | '$$$';
  neighborhood: string;
  address: string;
  hours: string;
  phone: string;
  googleMapsUrl: string;
  pinX: number;
  pinY: number;
  tipFr: string;
  tipEn: string;
  signatureDishes: string[];
  imageUrl: string;
  vipOnly: boolean;
  locationUnlocked?: boolean;
  isFeatured: boolean;
  isActive?: boolean;
}

export interface ExperienceBooking {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  experienceId: string;
  experienceTitle: string;
  bookingDate: string;
  timeSlot: string;
  guests: number;
  unitPriceMad: number;
  totalMad: number;
  status: 'pending' | 'confirmed' | 'cancelled';
  notes: string;
  createdAt: string;
}

export type HouseRuleCategory = 'access' | 'energy' | 'interior' | 'outdoor' | 'checkout';

export interface HouseRuleItem {
  id: string;
  category: HouseRuleCategory;
  titleFr: string;
  titleEn: string;
  titleAr?: string;
  textFr: string;
  textEn: string;
  textAr?: string;
  critical: boolean;
  defaultSelected: boolean;
}

export interface KycIssue {
  field: 'name' | 'dob' | 'document' | 'photo' | 'expiry' | 'face' | 'back' | 'system';
  messageFr: string;
  messageEn: string;
  messageAr?: string;
  tipFr: string;
  tipEn: string;
  tipAr?: string;
}

export type ContractBookingSource = 'direct' | 'airbnb';

export interface CoGuestInfo {
  fullName: string;
  nationality: string;
  dob: string;
  idType: 'cin' | 'passport' | 'minor';
  idNumber: string;
  isMinor?: boolean;
  guardianConfirmed?: boolean;
  transactionId?: string;
  archivedAt?: string;
}

export interface ClientContract {
  id: string;
  userId: string | null;
  userEmail: string;
  userName: string;
  userPhone?: string;
  propertyId: string;
  propertyName: string;
  contractType: 'short_stay' | 'villa_rental' | 'private_room' | 'long_term' | 'commercial' | 'custom';
  title: string;
  startDate: string;
  endDate: string;
  rentMad: number;
  depositMad: number;
  guestsCount?: number;
  childrenCount?: number;
  coGuests?: CoGuestInfo[];
  bookingSource?: ContractBookingSource;
  platformFeeRate?: number;
  platformFeeVatRate?: number;
  platformFeeMad?: number;
  netPayoutMad?: number;
  payoutStatus?: PayoutStatus;
  payoutPaidAt?: string | null;
  ownerSettled?: boolean;
  ownerSettledAt?: string | null;
  termsText: string;
  houseRules?: HouseRuleItem[];
  customHouseRules?: string;
  houseRulesAccepted?: boolean;
  houseRulesAcceptedAt?: string | null;
  houseRulesDeclinedAt?: string | null;
  declineReason?: string;
  privacyConsentAccepted?: boolean;
  privacyConsentAt?: string | null;
  shareToken?: string | null;
  tokenExpiresAt?: string | null;
  viewedAt?: string | null;
  documentDataUrl?: string;
  documentName?: string;
  hasDocument?: boolean;
  status: 'sent' | 'viewed' | 'signed' | 'declined' | 'cancelled';
  guestIdType?: string;
  guestIdNumber?: string;
  guestIdNumberMasked?: string;
  guestIdDocDataUrl?: string;
  guestIdDocName?: string;
  hasGuestIdDoc?: boolean;
  signatureDataUrl?: string;
  signatureDraftUrl?: string;
  hasSignature?: boolean;
  guestFirstName?: string;
  guestLastName?: string;
  guestDob?: string;
  currentStep?: number;
  kycMode?: 'upload' | 'camera';
  kycIssues?: KycIssue[];
  kycWarnings?: string[];
  kycProvider?: string;
  kycReference?: string | null;
  kycUrl?: string;
  kycStatus?: '' | 'pending' | 'approved' | 'review' | 'declined';
  kycTransactionId?: string | null;
  kycVerifiedName?: string;
  kycDocType?: string;
  kycDocNumberMasked?: string;
  kycDob?: string;
  kycExpiry?: string;
  kycNationality?: string;
  kycFaceMatch?: number | null;
  kycLiveness?: string;
  kycVerifiedAt?: string | null;
  kycConfigured?: boolean;
  hasKycTransaction?: boolean;
  sentAt: string;
  signedAt?: string | null;
  propertyAddress?: string;
  propertyGoogleMapsUrl?: string;
}

export type NavTab =
  | 'overview'
  | 'properties'
  | 'calendar'
  | 'reservations'
  | 'experiences'
  | 'dining'
  | 'contracts'
  | 'clients'
  | 'tenants'
  | 'financials'
  | 'wallet'
  | 'pockets'
  | 'caisse'
  | 'maintenance'
  | 'brother'
  | 'assistant'
  | 'admin';

export type PropertyType =
  | 'apartment'
  | 'private_room'
  | 'villa'
  | 'studio'
  | 'office'
  | 'commercial'
  | 'warehouse';

export type PropertyStatus = 'occupied' | 'vacant' | 'maintenance';

export interface Property {
  id: string;
  name: string;
  type: PropertyType;
  status: PropertyStatus;
  city: string;
  neighborhood: string;
  address: string;
  surfaceSqm: number;
  rooms?: number;
  beds?: number;
  bathrooms?: number;
  floor?: string;
  baseRentMad: number; // Loyer hors charges
  syndicMad: number; // Charges de syndic
  depositMad: number; // Caution
  nightlyRateMad?: number; // Short-stay rate per night
  maxGuests?: number;
  isPublic?: boolean; // Visible on public website for reservations
  summaryFr?: string;
  summaryEn?: string;
  amenities: string[];
  notes: string;
  imageUrl?: string;
  photos?: string[];
  airbnbUrl?: string;
  airbnbLastSyncedAt?: string | null;
  airbnbSyncStatus?: string;
  airbnbSyncError?: string;
  airbnbPriceSource?: string;
  googleMapsUrl?: string;
  estimatedValueMad?: number;
  isManagedForOther?: boolean;
  ownerLabel?: string;
  ownerCommissionPct?: number;
}

export type TenantType = 'individual' | 'company';
export type IdDocType = 'cin' | 'passport' | 'rc';

export interface Tenant {
  id: string;
  fullName: string;
  type: TenantType;
  email: string;
  phone: string;
  idType: IdDocType;
  idNumber: string;
  profession: string;
  idDocumentDataUrl?: string;
  idDocumentName?: string;
  signatureDataUrl?: string;
  onboardedViaLink?: boolean;
  createdAt: string;
}

export type LeaseType = 'residential' | 'commercial';
export type LeaseStatus = 'active' | 'pending_signature' | 'ended';

export interface Lease {
  id: string;
  propertyId: string;
  tenantId: string;
  leaseType: LeaseType;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  baseRentMad: number;
  syndicMad: number;
  depositMad: number;
  depositPaid: boolean;
  dueDay: number;
  status: LeaseStatus;
  signedAt?: string;
  signatureDataUrl?: string;
}

export type PaymentStatus = 'paid' | 'partial' | 'pending' | 'overdue';
export type PaymentMethod = 'bank_transfer' | 'cash' | 'check' | 'card';

export interface RentPayment {
  id: string;
  leaseId: string;
  propertyId: string;
  tenantId: string;
  month: string; // YYYY-MM
  expectedBaseMad: number;
  expectedSyndicMad: number;
  paidAmountMad: number;
  status: PaymentStatus;
  paymentMethod?: PaymentMethod;
  paidDate?: string;
  reference?: string;
  receiptNumber?: string;
}

export type ExpenseCategory =
  | 'cleaning'
  | 'utilities'
  | 'internet'
  | 'supplies'
  | 'maintenance'
  | 'syndic'
  | 'insurance'
  | 'tax'
  | 'management'
  | 'other';

export interface Expense {
  id: string;
  propertyId: string;
  category: ExpenseCategory;
  title: string;
  amountMad: number;
  date: string; // YYYY-MM-DD
  month: string; // YYYY-MM
  vendor?: string;
  maintenanceTicketId?: string;
  notes?: string;
}

export type PayoutStatus = 'pending' | 'paid';

export type ExtraIncomeSource =
  | 'airbnb_cancellation'
  | 'airbnb_adjustment'
  | 'direct_cancellation'
  | 'other';

export interface ExtraIncome {
  id: string;
  propertyId: string;
  guestName: string;
  source: ExtraIncomeSource;
  amountMad: number;
  payoutStatus?: PayoutStatus;
  payoutPaidAt?: string | null;
  ownerSettled?: boolean;
  ownerSettledAt?: string | null;
  date: string; // YYYY-MM-DD
  month: string; // YYYY-MM
  reference?: string;
  notes?: string;
}

export type MaintenancePriority = 'urgent' | 'high' | 'medium' | 'low';
export type MaintenanceStatus = 'open' | 'in_progress' | 'resolved';
export type MaintenanceCategory =
  | 'plumbing'
  | 'electrical'
  | 'hvac'
  | 'carpentry'
  | 'painting'
  | 'elevator'
  | 'security'
  | 'general';

export interface MaintenanceTicket {
  id: string;
  propertyId: string;
  title: string;
  description: string;
  category: MaintenanceCategory;
  priority: MaintenancePriority;
  status: MaintenanceStatus;
  reportedDate: string;
  scheduledDate?: string;
  resolvedDate?: string;
  technicianName?: string;
  technicianPhone?: string;
  costMad: number;
}

export interface OnboardingInvite {
  token: string;
  propertyId: string;
  tenantName: string;
  tenantPhone: string;
  tenantEmail: string;
  leaseType: LeaseType;
  baseRentMad: number;
  syndicMad: number;
  depositMad: number;
  startDate: string;
  durationMonths: number;
  status: 'pending' | 'completed';
  createdAt: string;
  completedAt?: string;
  tenantId?: string;
  leaseId?: string;
}

export interface LandlordProfile {
  name: string;
  company: string;
  legalName?: string;
  aeNumber?: string;
  taxId?: string;
  businessTax?: string;
  city: string;
  address: string;
  phone: string;
  email: string;
  ice: string;
  rib: string;
}

export type ReminderTone = 'friendly' | 'professional' | 'firm';

export interface OwnerTransfer {
  id: string;
  propertyId: string;
  contractId?: string | null;
  amountMad: number;
  accountId?: string | null;
  accountName?: string;
  isExternal: boolean;
  date: string; // YYYY-MM-DD
  notes?: string;
  createdAt?: string;
}

export type CaisseDealCurrency = 'EUR' | 'USD' | 'GBP' | 'CHF' | 'CAD' | 'AED' | 'SAR' | 'OTHER';
export type CaisseDealStatus = 'open' | 'sold';

export interface CaisseEntry {
  id: string;
  date: string; // YYYY-MM-DD
  month: string; // YYYY-MM
  amountMad: number;
  originalAmount: number;
  currency: Currency;
  notes?: string;
  dealId?: string | null;
  createdAt?: string;
}

export interface CaisseDeal {
  id: string;
  dealDate: string; // YYYY-MM-DD (buy date)
  sellDate?: string; // YYYY-MM-DD (when resold)
  month: string; // YYYY-MM (sellDate month if sold, else dealDate month)
  currency: CaisseDealCurrency;
  amount: number;
  buyRate: number;
  sellRate: number;
  costMad: number;
  revenueMad: number;
  profitMad: number;
  status: CaisseDealStatus;
  buySource?: string;
  sellOffice?: string;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface AppState {
  language: Language;
  currency: Currency;
  theme: Theme;
  selectedMonth: string; // YYYY-MM
  landlord: LandlordProfile;
  properties: Property[];
  tenants: Tenant[];
  leases: Lease[];
  payments: RentPayment[];
  expenses: Expense[];
  extraIncomes?: ExtraIncome[];
  ownerTransfers?: OwnerTransfer[];
  caisseEntries?: CaisseEntry[];
  caisseDeals?: CaisseDeal[];
  caisseMonthlyGoalMad?: number;
  moneyAccounts?: MoneyAccount[];
  moneyTransactions?: MoneyTransaction[];
  moneyBudgets?: MoneyBudget[];
  moneyBills?: MoneyRecurringBill[];
  moneyGoals?: MoneyGoal[];
  maintenance: MaintenanceTicket[];
  onboardingInvites: OnboardingInvite[];
  customMonths?: string[];
  exchangeRates?: Record<Currency, number>;
  auditLog?: LocalAuditEntry[];
}

export type MoneyAccountType = 'bank' | 'cash' | 'savings' | 'card' | 'wallet' | 'investment';
export type MoneyTxType = 'income' | 'expense' | 'transfer';
export type MoneyTxStatus = 'completed' | 'pending';
export type MoneyCategory =
  | 'housing'
  | 'groceries'
  | 'dining'
  | 'transport'
  | 'bills'
  | 'shopping'
  | 'health'
  | 'subscriptions'
  | 'taxes'
  | 'family'
  | 'travel'
  | 'business'
  | 'marrakechhost'
  | 'salary'
  | 'freelance'
  | 'refund'
  | 'investment'
  | 'gift'
  | 'transfer'
  | 'other';

export interface MoneyAccount {
  id: string;
  name: string;
  type: MoneyAccountType;
  currency: Currency;
  initialBalance: number;
  color: string;
  lastFour?: string;
  notes?: string;
  isArchived?: boolean;
  isPayoutDefault?: boolean;
  includeInTotal?: boolean;
}

export interface MoneyTransaction {
  id: string;
  type: MoneyTxType;
  accountId: string;
  toAccountId?: string | null;
  category: MoneyCategory;
  title: string;
  amount: number;
  currency: Currency;
  amountMad: number;
  status: MoneyTxStatus;
  date: string; // YYYY-MM-DD
  month: string; // YYYY-MM
  merchant?: string;
  notes?: string;
  sourceType?: string;
  sourceId?: string;
}

export interface MoneyBudget {
  id: string;
  category: MoneyCategory;
  monthlyLimitMad: number;
}

export type MoneyBillFrequency = 'weekly' | 'monthly' | 'yearly';

export interface MoneyRecurringBill {
  id: string;
  name: string;
  category: MoneyCategory;
  accountId?: string | null;
  propertyId?: string | null;
  amount: number;
  currency: Currency;
  amountMad: number;
  frequency: MoneyBillFrequency;
  dueDay: number;
  nextDueDate: string; // YYYY-MM-DD
  autoRemind: boolean;
  isActive: boolean;
  lastPaidDate?: string | null;
  lastPaidMonth?: string | null;
  notes?: string;
}

export type MoneyGoalIcon =
  | 'target'
  | 'home'
  | 'car'
  | 'plane'
  | 'shield'
  | 'laptop'
  | 'gem'
  | 'rocket';

export interface MoneyGoal {
  id: string;
  name: string;
  targetAmountMad: number;
  currentAmountMad: number;
  linkedAccountId?: string | null;
  syncWithAccount: boolean;
  targetDate?: string | null;
  color: string;
  icon: MoneyGoalIcon;
  notes?: string;
  isCompleted: boolean;
}

export interface AiProposedWalletTx {
  kind: 'wallet.tx';
  type: MoneyTxType;
  amount: number;
  accountId: string;
  accountName: string;
  toAccountId?: string | null;
  toAccountName?: string | null;
  category: MoneyCategory;
  title: string;
  merchant?: string;
  date: string;
  status: MoneyTxStatus;
  notes?: string;
}

export interface ContractDraftInput {
  propertyId: string;
  startDate: string;
  endDate: string;
  guestName?: string;
  guestPhone?: string;
  guestEmail?: string;
  adultsCount?: number;
  childrenCount?: number;
  rentMad?: number;
  bookingSource?: ContractBookingSource;
  requireDeposit?: boolean;
  depositMad?: number;
  title?: string;
  contractType?: ClientContract['contractType'];
}

export interface AiProposedContractDraft {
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
  bookingSource: ContractBookingSource;
  requireDeposit?: boolean;
  depositMad?: number;
  contractType?: ClientContract['contractType'];
  title?: string;
  hasConflict?: boolean;
  conflictSummary?: string;
}

export interface AiProposedExpense {
  kind: 'expense.create';
  propertyId: string;
  propertyName: string;
  category: ExpenseCategory;
  title: string;
  amountMad: number;
  date: string;
  vendor?: string;
  notes?: string;
}

export interface AiProposedIncome {
  kind: 'income.create';
  propertyId: string;
  propertyName: string;
  guestName: string;
  source: ExtraIncomeSource;
  amountMad: number;
  payoutStatus: PayoutStatus;
  date: string;
  reference?: string;
  notes?: string;
}

export interface AiProposedMaintenance {
  kind: 'maintenance.create';
  propertyId: string;
  propertyName: string;
  title: string;
  description: string;
  category: MaintenanceCategory;
  priority: MaintenancePriority;
  costMad: number;
  technicianName?: string;
  scheduledDate?: string;
}

export interface AiProposedBillPay {
  kind: 'bill.pay';
  billId: string;
  billName: string;
  accountId: string;
  accountName: string;
  amount: number;
  paidDate: string;
}

export interface AiProposedContractPayout {
  kind: 'contract.payout';
  contractId: string;
  guestName: string;
  propertyName: string;
  amountMad: number;
  status: PayoutStatus;
}

export interface AiProposedNavigate {
  kind: 'navigate';
  tab: NavTab;
  subTab?: string;
  label: string;
  auto?: boolean;
}

export type AiProposedAction =
  | AiProposedWalletTx
  | AiProposedContractDraft
  | AiProposedExpense
  | AiProposedIncome
  | AiProposedMaintenance
  | AiProposedBillPay
  | AiProposedContractPayout
  | AiProposedNavigate;

