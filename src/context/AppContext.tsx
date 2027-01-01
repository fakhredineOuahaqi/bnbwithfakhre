import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type {
  AppState,
  CaisseDealCurrency,
  CaisseDealStatus,
  Currency,
  Expense,
  ExtraIncome,
  IdDocType,
  LandlordProfile,
  Language,
  Lease,
  MaintenanceTicket,
  MoneyAccount,
  MoneyBudget,
  MoneyCategory,
  MoneyGoal,
  MoneyRecurringBill,
  MoneyTransaction,
  MoneyTxStatus,
  OnboardingInvite,
  OwnerTransfer,
  PaymentMethod,
  Property,
  PropertyStatus,
  RentPayment,
  Tenant,
  Theme,
} from '../types';
import { AVAILABLE_MONTHS } from '../data/seedData';
import { applyExchangeRates, DEFAULT_MAD_TO_CURRENCY } from '../utils/currency';
import { resolvePropertyImage } from '../utils/propertyAssets';
import { useToast, type ToastVariant } from '../components/ToastSystem';

interface CompleteOnboardingPayload {
  token: string;
  fullName: string;
  phone: string;
  email: string;
  idType: IdDocType;
  idNumber: string;
  profession: string;
  idDocumentDataUrl?: string;
  idDocumentName?: string;
  signatureDataUrl: string;
}

interface AppContextValue {
  state: AppState;
  availableMonths: string[];
  dbLoading: boolean;
  dbError: string | null;
  isBusy: (key: string) => boolean;
  refreshPortfolio: () => Promise<void>;
  refreshPortfolioSilent: () => Promise<void>;
  setLanguage: (lang: Language) => void;
  setCurrency: (currency: Currency) => void;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
  setSelectedMonth: (month: string) => void;
  resetDemoData: () => void;

  // Landlord & Global Config
  updateLandlord: (patch: Partial<LandlordProfile>) => void;
  updateExchangeRates: (rates: Record<Currency, number>) => void;
  resetExchangeRates: () => void;
  addCustomMonth: (month: string) => void;
  importFullState: (nextState: AppState) => void;
  clearLocalAuditLog: () => void;

  // Properties
  addProperty: (prop: Omit<Property, 'id'>) => Promise<boolean>;
  updateProperty: (id: string, patch: Partial<Property>) => Promise<boolean>;
  deleteProperty: (id: string) => Promise<boolean>;
  duplicateProperty: (id: string) => Promise<boolean>;
  bulkUpdatePropertyStatus: (ids: string[], status: PropertyStatus) => Promise<boolean>;

  // Tenants
  addTenant: (tenant: Omit<Tenant, 'id' | 'createdAt'>) => Tenant;
  updateTenant: (id: string, patch: Partial<Tenant>) => void;
  deleteTenant: (id: string) => Promise<boolean>;

  // Leases
  addLease: (lease: Omit<Lease, 'id'>) => Lease;
  updateLease: (id: string, patch: Partial<Lease>) => void;
  deleteLease: (id: string) => Promise<boolean>;

  // Payments
  addPayment: (payment: Omit<RentPayment, 'id'>) => void;
  updatePayment: (id: string, patch: Partial<RentPayment>) => void;
  deletePayment: (id: string) => Promise<boolean>;
  recordPayment: (
    paymentId: string,
    payload: {
      paidAmountMad: number;
      paymentMethod: PaymentMethod;
      paidDate: string;
      reference?: string;
    }
  ) => void;
  bulkMarkMonthPaymentsPaid: (month: string, method?: PaymentMethod) => number;
  generateMonthPayments: (month: string) => number;

  // Expenses
  addExpense: (expense: Omit<Expense, 'id'>) => void;
  updateExpense: (id: string, patch: Partial<Expense>) => void;
  deleteExpense: (id: string) => Promise<boolean>;

  // Extra Incomes (Airbnb cancellation payouts, adjustments, retained deposits)
  addExtraIncome: (income: Omit<ExtraIncome, 'id'>) => Promise<boolean>;
  updateExtraIncome: (id: string, patch: Partial<Omit<ExtraIncome, 'id'>>) => Promise<boolean>;
  setExtraIncomeStatus: (id: string, payoutStatus: 'pending' | 'paid') => Promise<boolean>;
  setExtraIncomeOwnerSettled: (id: string, settled: boolean, accountId?: string) => Promise<boolean>;
  settleOwnerBatch: (propertyId: string, accountId?: string) => Promise<boolean>;
  addOwnerTransfer: (payload: Omit<OwnerTransfer, 'id' | 'accountName' | 'createdAt'>) => Promise<boolean>;
  deleteOwnerTransfer: (id: string) => Promise<boolean>;
  deleteExtraIncome: (id: string) => Promise<boolean>;

  // Personal Money Wallet (general accounts, transactions, transfers, budgets)
  addMoneyAccount: (account: Omit<MoneyAccount, 'id'>) => Promise<boolean>;
  updateMoneyAccount: (id: string, patch: Partial<Omit<MoneyAccount, 'id'>>) => Promise<boolean>;
  deleteMoneyAccount: (id: string) => Promise<boolean>;
  addMoneyTransaction: (tx: Omit<MoneyTransaction, 'id' | 'amountMad' | 'currency'> & { amountMad?: number; currency?: Currency }) => Promise<boolean>;
  updateMoneyTransaction: (id: string, patch: Partial<Omit<MoneyTransaction, 'id'>>) => Promise<boolean>;
  setMoneyTransactionStatus: (id: string, status: MoneyTxStatus) => Promise<boolean>;
  deleteMoneyTransaction: (id: string) => Promise<boolean>;
  setMoneyBudget: (category: MoneyCategory, monthlyLimitMad: number) => Promise<boolean>;
  addMoneyBill: (bill: Omit<MoneyRecurringBill, 'id' | 'amountMad' | 'lastPaidDate' | 'lastPaidMonth' | 'isActive'> & { amountMad?: number }) => Promise<boolean>;
  updateMoneyBill: (id: string, patch: Partial<Omit<MoneyRecurringBill, 'id'>>) => Promise<boolean>;
  payMoneyBill: (id: string, opts?: { accountId?: string; paidDate?: string; amount?: number; logPropertyExpense?: boolean }) => Promise<boolean>;
  deleteMoneyBill: (id: string) => Promise<boolean>;
  addMoneyGoal: (goal: Omit<MoneyGoal, 'id' | 'isCompleted'> & { depositFromAccountId?: string }) => Promise<boolean>;
  updateMoneyGoal: (id: string, patch: Partial<Omit<MoneyGoal, 'id'>>) => Promise<boolean>;
  contributeMoneyGoal: (id: string, amountMad: number, fromAccountId?: string, notes?: string) => Promise<boolean>;
  withdrawMoneyGoal: (id: string, amountMad: number, toAccountId?: string, notes?: string) => Promise<boolean>;
  deleteMoneyGoal: (id: string, refundAccountId?: string) => Promise<boolean>;

  // Exchange-office daily caisse extras (kept separate from Mon Argent balances)
  addCaisseEntry: (payload: {
    date: string;
    amount: number;
    currency: Currency;
    notes?: string;
    amountMad?: number;
  }) => Promise<boolean>;
  updateCaisseEntry: (
    id: string,
    patch: Partial<{ date: string; amount: number; currency: Currency; notes: string; amountMad: number }>
  ) => Promise<boolean>;
  deleteCaisseEntry: (id: string) => Promise<boolean>;
  setCaisseMonthlyGoal: (monthlyGoalMad: number) => Promise<boolean>;
  addCaisseDeal: (payload: {
    dealDate: string;
    sellDate?: string;
    currency: CaisseDealCurrency;
    amount: number;
    buyRate: number;
    sellRate?: number;
    status?: CaisseDealStatus;
    buySource?: string;
    sellOffice?: string;
    notes?: string;
  }) => Promise<boolean>;
  updateCaisseDeal: (
    id: string,
    patch: Partial<{
      dealDate: string;
      sellDate: string;
      currency: CaisseDealCurrency;
      amount: number;
      buyRate: number;
      sellRate: number;
      status: CaisseDealStatus;
      buySource: string;
      sellOffice: string;
      notes: string;
    }>
  ) => Promise<boolean>;
  closeCaisseDeal: (
    id: string,
    payload: { sellRate: number; sellDate?: string; sellOffice?: string; notes?: string }
  ) => Promise<boolean>;
  deleteCaisseDeal: (id: string) => Promise<boolean>;

  // Maintenance (auto-synced with expenses in PostgreSQL!)
  addMaintenanceTicket: (ticket: Omit<MaintenanceTicket, 'id'>) => void;
  updateMaintenanceTicket: (id: string, patch: Partial<MaintenanceTicket>) => void;
  deleteMaintenanceTicket: (id: string) => Promise<boolean>;
  bulkResolveMaintenance: () => number;

  // Onboarding
  createOnboardingInvite: (
    invite: Omit<OnboardingInvite, 'token' | 'status' | 'createdAt'>
  ) => OnboardingInvite;
  updateOnboardingInvite: (token: string, patch: Partial<OnboardingInvite>) => void;
  deleteOnboardingInvite: (token: string) => Promise<boolean>;
  completeOnboarding: (payload: CompleteOnboardingPayload) => {
    tenant: Tenant;
    lease: Lease;
  } | null;
}

const AppContext = createContext<AppContextValue | null>(null);

function emptyState(): AppState {
  return {
    language: 'fr',
    currency: 'MAD',
    theme: 'light',
    selectedMonth: '2026-12',
    customMonths: [],
    exchangeRates: { ...DEFAULT_MAD_TO_CURRENCY },
    auditLog: [],
    landlord: {
      name: '',
      company: '',
      city: 'Casablanca',
      address: '',
      phone: '',
      email: '',
      ice: '',
      rib: '',
    },
    properties: [],
    tenants: [],
    leases: [],
    payments: [],
    expenses: [],
    extraIncomes: [],
    ownerTransfers: [],
    caisseEntries: [],
    caisseDeals: [],
    caisseMonthlyGoalMad: 0,
    moneyAccounts: [],
    moneyTransactions: [],
    moneyBudgets: [],
    maintenance: [],
    onboardingInvites: [],
  };
}

function hydrateSnapshot(raw: AppState): AppState {
  applyExchangeRates(raw.exchangeRates);
  return {
    ...raw,
    customMonths: Array.isArray(raw.customMonths) ? raw.customMonths : [],
    auditLog: Array.isArray(raw.auditLog) ? raw.auditLog : [],
    extraIncomes: Array.isArray(raw.extraIncomes) ? raw.extraIncomes : [],
    ownerTransfers: Array.isArray(raw.ownerTransfers) ? raw.ownerTransfers : [],
    caisseEntries: Array.isArray(raw.caisseEntries) ? raw.caisseEntries : [],
    caisseDeals: Array.isArray(raw.caisseDeals) ? raw.caisseDeals : [],
    caisseMonthlyGoalMad: Math.max(0, Number(raw.caisseMonthlyGoalMad ?? 0)),
    moneyAccounts: Array.isArray(raw.moneyAccounts) ? raw.moneyAccounts : [],
    moneyTransactions: Array.isArray(raw.moneyTransactions) ? raw.moneyTransactions : [],
    moneyBudgets: Array.isArray(raw.moneyBudgets) ? (raw.moneyBudgets as MoneyBudget[]) : [],
    moneyBills: Array.isArray(raw.moneyBills) ? (raw.moneyBills as MoneyRecurringBill[]) : [],
    moneyGoals: Array.isArray(raw.moneyGoals) ? (raw.moneyGoals as MoneyGoal[]) : [],
    properties: (raw.properties ?? []).map((p) => ({
      ...p,
      imageUrl: resolvePropertyImage(p.imageUrl),
    })),
  };
}

function getActionToastLabels(
  action: string,
  lang: Language,
  itemLabel?: string
): { loading: string; ok: string; err: string; variant: ToastVariant } {
  const fr = lang === 'fr';
  const suffix = itemLabel ? ` « ${itemLabel} »` : '';
  const map: Record<string, { loading: [string, string]; ok: [string, string]; err: [string, string]; variant: ToastVariant }> = {
    'property.create': {
      loading: [`Ajout du logement${suffix}...`, `Adding listing${suffix}...`],
      ok: [`Logement ajouté${suffix} !`, `Listing added${suffix}!`],
      err: ['Impossible d’ajouter le logement.', 'Failed to add listing.'],
      variant: 'create',
    },
    'property.update': {
      loading: [`Mise à jour du logement${suffix}...`, `Updating listing${suffix}...`],
      ok: [`Logement mis à jour${suffix} !`, `Listing updated${suffix}!`],
      err: ['Impossible de mettre à jour le logement.', 'Failed to update listing.'],
      variant: 'update',
    },
    'property.delete': {
      loading: [`Suppression du logement${suffix}...`, `Deleting listing${suffix}...`],
      ok: [`Logement supprimé${suffix}.`, `Listing deleted${suffix}.`],
      err: ['Impossible de supprimer le logement.', 'Failed to delete listing.'],
      variant: 'delete',
    },
    'property.duplicate': {
      loading: [`Duplication du logement${suffix}...`, `Duplicating listing${suffix}...`],
      ok: [`Logement dupliqué${suffix} !`, `Listing duplicated${suffix}!`],
      err: ['Impossible de dupliquer le logement.', 'Failed to duplicate listing.'],
      variant: 'create',
    },
    'property.bulk_status': {
      loading: ['Mise à jour groupée des logements...', 'Updating selected listings...'],
      ok: ['Statuts mis à jour !', 'Statuses updated!'],
      err: ['Échec de la mise à jour groupée.', 'Bulk update failed.'],
      variant: 'update',
    },
    'tenant.create': {
      loading: [`Ajout du locataire${suffix}...`, `Adding tenant${suffix}...`],
      ok: [`Locataire ajouté${suffix} !`, `Tenant added${suffix}!`],
      err: ['Impossible d’ajouter le locataire.', 'Failed to add tenant.'],
      variant: 'create',
    },
    'tenant.update': {
      loading: [`Mise à jour du locataire${suffix}...`, `Updating tenant${suffix}...`],
      ok: [`Locataire mis à jour${suffix} !`, `Tenant updated${suffix}!`],
      err: ['Impossible de mettre à jour le locataire.', 'Failed to update tenant.'],
      variant: 'update',
    },
    'tenant.delete': {
      loading: [`Suppression du locataire${suffix}...`, `Deleting tenant${suffix}...`],
      ok: [`Locataire supprimé${suffix}.`, `Tenant deleted${suffix}.`],
      err: ['Impossible de supprimer le locataire.', 'Failed to delete tenant.'],
      variant: 'delete',
    },
    'lease.create': {
      loading: ['Création du bail...', 'Creating lease...'],
      ok: ['Bail créé !', 'Lease created!'],
      err: ['Impossible de créer le bail.', 'Failed to create lease.'],
      variant: 'create',
    },
    'lease.update': {
      loading: ['Mise à jour du bail...', 'Updating lease...'],
      ok: ['Bail mis à jour !', 'Lease updated!'],
      err: ['Impossible de mettre à jour le bail.', 'Failed to update lease.'],
      variant: 'update',
    },
    'lease.delete': {
      loading: ['Suppression du bail...', 'Deleting lease...'],
      ok: ['Bail supprimé.', 'Lease deleted.'],
      err: ['Impossible de supprimer le bail.', 'Failed to delete lease.'],
      variant: 'delete',
    },
    'payment.create': {
      loading: ['Enregistrement du loyer...', 'Adding payment...'],
      ok: ['Paiement ajouté !', 'Payment added!'],
      err: ['Impossible d’ajouter le paiement.', 'Failed to add payment.'],
      variant: 'create',
    },
    'payment.update': {
      loading: ['Mise à jour du paiement...', 'Updating payment...'],
      ok: ['Paiement mis à jour !', 'Payment updated!'],
      err: ['Impossible de mettre à jour le paiement.', 'Failed to update payment.'],
      variant: 'update',
    },
    'payment.delete': {
      loading: ['Suppression du paiement...', 'Deleting payment...'],
      ok: ['Paiement supprimé.', 'Payment deleted.'],
      err: ['Impossible de supprimer le paiement.', 'Failed to delete payment.'],
      variant: 'delete',
    },
    'payment.record': {
      loading: ['Validation de l’encaissement...', 'Recording payment...'],
      ok: ['Paiement encaissé !', 'Payment recorded!'],
      err: ['Impossible d’enregistrer le paiement.', 'Failed to record payment.'],
      variant: 'save',
    },
    'payment.bulk_collect': {
      loading: ['Encaissement groupé en cours...', 'Collecting payments...'],
      ok: ['Tous les loyers marqués payés !', 'All payments marked paid!'],
      err: ['Échec de l’encaissement groupé.', 'Bulk collection failed.'],
      variant: 'save',
    },
    'ledger.generate_month': {
      loading: ['Génération des loyers du mois...', 'Generating monthly ledger...'],
      ok: ['Loyers générés !', 'Monthly ledger generated!'],
      err: ['Impossible de générer le mois.', 'Failed to generate month.'],
      variant: 'create',
    },
    'expense.create': {
      loading: [`Ajout de la dépense${suffix}...`, `Adding expense${suffix}...`],
      ok: [`Dépense ajoutée${suffix} !`, `Expense added${suffix}!`],
      err: ['Impossible d’ajouter la dépense.', 'Failed to add expense.'],
      variant: 'create',
    },
    'expense.update': {
      loading: [`Mise à jour de la dépense${suffix}...`, `Updating expense${suffix}...`],
      ok: [`Dépense mise à jour${suffix} !`, `Expense updated${suffix}!`],
      err: ['Impossible de mettre à jour la dépense.', 'Failed to update expense.'],
      variant: 'update',
    },
    'expense.delete': {
      loading: [`Suppression de la dépense${suffix}...`, `Deleting expense${suffix}...`],
      ok: [`Dépense supprimée${suffix}.`, `Expense deleted${suffix}.`],
      err: ['Impossible de supprimer la dépense.', 'Failed to delete expense.'],
      variant: 'delete',
    },
    'income.create': {
      loading: [`Ajout du revenu${suffix}...`, `Adding income${suffix}...`],
      ok: [`Revenu ajouté${suffix} !`, `Income added${suffix}!`],
      err: ['Impossible d’ajouter le revenu.', 'Failed to add income.'],
      variant: 'create',
    },
    'income.update': {
      loading: [`Modification du revenu${suffix}...`, `Updating income${suffix}...`],
      ok: [`Revenu modifié${suffix} !`, `Income updated${suffix}!`],
      err: ['Impossible de modifier le revenu.', 'Failed to update income.'],
      variant: 'update',
    },
    'income.status': {
      loading: [`Mise à jour du paiement${suffix}...`, `Updating payout status${suffix}...`],
      ok: [`Statut mis à jour${suffix} !`, `Payout status updated${suffix}!`],
      err: ['Impossible de mettre à jour le statut.', 'Failed to update payout status.'],
      variant: 'update',
    },
    'income.owner_settle': {
      loading: [`Enregistrement du reversement${suffix}...`, `Updating owner transfer${suffix}...`],
      ok: [`Reversement mis à jour${suffix} !`, `Owner transfer updated${suffix}!`],
      err: ['Impossible de mettre à jour le reversement.', 'Failed to update owner transfer.'],
      variant: 'save',
    },
    'owner.settle_batch': {
      loading: [`Reversement groupé en cours...`, `Recording batch transfer...`],
      ok: [`Reversement enregistré !`, `Owner transfer recorded!`],
      err: ['Impossible d’enregistrer le reversement.', 'Failed to record owner transfer.'],
      variant: 'save',
    },
    'owner.transfer.create': {
      loading: [`Enregistrement du virement...`, `Recording transfer...`],
      ok: [`Virement enregistré !`, `Transfer recorded!`],
      err: ['Impossible d’enregistrer le virement.', 'Failed to record transfer.'],
      variant: 'save',
    },
    'owner.transfer.delete': {
      loading: [`Suppression du virement...`, `Deleting transfer...`],
      ok: [`Virement supprimé.`, `Transfer deleted.`],
      err: ['Impossible de supprimer le virement.', 'Failed to delete transfer.'],
      variant: 'delete',
    },
    'income.delete': {
      loading: [`Suppression du revenu${suffix}...`, `Deleting income${suffix}...`],
      ok: [`Revenu supprimé${suffix}.`, `Income deleted${suffix}.`],
      err: ['Impossible de supprimer le revenu.', 'Failed to delete income.'],
      variant: 'delete',
    },
    'wallet.account.create': {
      loading: [`Création du compte${suffix}...`, `Creating account${suffix}...`],
      ok: [`Compte créé${suffix} !`, `Account created${suffix}!`],
      err: ['Impossible de créer le compte.', 'Failed to create account.'],
      variant: 'create',
    },
    'wallet.account.update': {
      loading: [`Mise à jour du compte${suffix}...`, `Updating account${suffix}...`],
      ok: [`Compte mis à jour${suffix} !`, `Account updated${suffix}!`],
      err: ['Impossible de mettre à jour le compte.', 'Failed to update account.'],
      variant: 'update',
    },
    'wallet.account.delete': {
      loading: [`Suppression du compte${suffix}...`, `Deleting account${suffix}...`],
      ok: [`Compte supprimé${suffix}.`, `Account deleted${suffix}.`],
      err: ['Impossible de supprimer le compte.', 'Failed to delete account.'],
      variant: 'delete',
    },
    'wallet.tx.create': {
      loading: [`Enregistrement${suffix}...`, `Saving transaction${suffix}...`],
      ok: [`Transaction enregistrée${suffix} !`, `Transaction saved${suffix}!`],
      err: ['Impossible d’enregistrer la transaction.', 'Failed to save transaction.'],
      variant: 'create',
    },
    'wallet.tx.update': {
      loading: [`Modification${suffix}...`, `Updating transaction${suffix}...`],
      ok: [`Transaction modifiée${suffix} !`, `Transaction updated${suffix}!`],
      err: ['Impossible de modifier la transaction.', 'Failed to update transaction.'],
      variant: 'update',
    },
    'wallet.tx.status': {
      loading: [`Mise à jour du statut${suffix}...`, `Updating status${suffix}...`],
      ok: [`Statut mis à jour${suffix} !`, `Status updated${suffix}!`],
      err: ['Impossible de changer le statut.', 'Failed to update status.'],
      variant: 'update',
    },
    'wallet.tx.delete': {
      loading: [`Suppression${suffix}...`, `Deleting transaction${suffix}...`],
      ok: [`Transaction supprimée${suffix}.`, `Transaction deleted${suffix}.`],
      err: ['Impossible de supprimer la transaction.', 'Failed to delete transaction.'],
      variant: 'delete',
    },
    'wallet.budget.set': {
      loading: [`Enregistrement du budget${suffix}...`, `Saving budget${suffix}...`],
      ok: [`Budget enregistré${suffix} !`, `Budget saved${suffix}!`],
      err: ['Impossible d’enregistrer le budget.', 'Failed to save budget.'],
      variant: 'save',
    },
    'wallet.bill.create': {
      loading: [`Ajout de la charge${suffix}...`, `Adding bill${suffix}...`],
      ok: [`Charge récurrente ajoutée${suffix} !`, `Recurring bill added${suffix}!`],
      err: ['Impossible d’ajouter la charge.', 'Failed to add bill.'],
      variant: 'create',
    },
    'wallet.bill.update': {
      loading: [`Mise à jour de la charge${suffix}...`, `Updating bill${suffix}...`],
      ok: [`Charge mise à jour${suffix} !`, `Bill updated${suffix}!`],
      err: ['Impossible de mettre à jour la charge.', 'Failed to update bill.'],
      variant: 'update',
    },
    'wallet.bill.pay': {
      loading: [`Paiement de la charge${suffix}...`, `Paying bill${suffix}...`],
      ok: [`Facture payée${suffix} !`, `Bill marked paid${suffix}!`],
      err: ['Impossible de payer la charge.', 'Failed to pay bill.'],
      variant: 'save',
    },
    'wallet.bill.delete': {
      loading: [`Suppression de la charge${suffix}...`, `Deleting bill${suffix}...`],
      ok: [`Charge supprimée${suffix}.`, `Bill deleted${suffix}.`],
      err: ['Impossible de supprimer la charge.', 'Failed to delete bill.'],
      variant: 'delete',
    },
    'wallet.goal.create': {
      loading: [`Création du pocket${suffix}...`, `Creating pocket${suffix}...`],
      ok: [`Pocket créé${suffix} !`, `Pocket created${suffix}!`],
      err: ['Impossible de créer le pocket.', 'Failed to create pocket.'],
      variant: 'create',
    },
    'wallet.goal.update': {
      loading: [`Mise à jour du pocket${suffix}...`, `Updating pocket${suffix}...`],
      ok: [`Pocket mis à jour${suffix} !`, `Pocket updated${suffix}!`],
      err: ['Impossible de mettre à jour le pocket.', 'Failed to update pocket.'],
      variant: 'update',
    },
    'wallet.goal.contribute': {
      loading: [`Dépôt vers le pocket${suffix}...`, `Adding money to pocket${suffix}...`],
      ok: [`Montant déposé${suffix} !`, `Money added${suffix}!`],
      err: ['Impossible de déposer dans le pocket.', 'Failed to add money to pocket.'],
      variant: 'save',
    },
    'wallet.goal.withdraw': {
      loading: [`Retrait depuis le pocket${suffix}...`, `Withdrawing from pocket${suffix}...`],
      ok: [`Montant retiré${suffix} !`, `Money withdrawn${suffix}!`],
      err: ['Impossible de retirer du pocket.', 'Failed to withdraw from pocket.'],
      variant: 'update',
    },
    'wallet.goal.delete': {
      loading: [`Suppression du pocket${suffix}...`, `Deleting pocket${suffix}...`],
      ok: [`Pocket supprimé${suffix}.`, `Pocket deleted${suffix}.`],
      err: ['Impossible de supprimer le pocket.', 'Failed to delete pocket.'],
      variant: 'delete',
    },
    'caisse.create': {
      loading: [`Ajout caisse${suffix}...`, `Saving caisse entry${suffix}...`],
      ok: [`Extra enregistré${suffix} !`, `Extra logged${suffix}!`],
      err: ['Impossible d’enregistrer l’extra.', 'Failed to log extra.'],
      variant: 'create',
    },
    'caisse.update': {
      loading: [`Modification caisse${suffix}...`, `Updating caisse entry${suffix}...`],
      ok: [`Entrée mise à jour${suffix} !`, `Entry updated${suffix}!`],
      err: ['Impossible de modifier l’entrée.', 'Failed to update entry.'],
      variant: 'update',
    },
    'caisse.delete': {
      loading: [`Suppression caisse${suffix}...`, `Deleting caisse entry${suffix}...`],
      ok: [`Entrée supprimée${suffix}.`, `Entry deleted${suffix}.`],
      err: ['Impossible de supprimer l’entrée.', 'Failed to delete entry.'],
      variant: 'delete',
    },
    'caisse.goal': {
      loading: [`Enregistrement de l’objectif...`, `Saving monthly goal...`],
      ok: [`Objectif mensuel mis à jour !`, `Monthly goal updated!`],
      err: ['Impossible d’enregistrer l’objectif.', 'Failed to save goal.'],
      variant: 'save',
    },
    'caisse.deal.create': {
      loading: [`Enregistrement change${suffix}...`, `Saving exchange deal${suffix}...`],
      ok: [`Opération enregistrée${suffix} !`, `Exchange deal saved${suffix}!`],
      err: ['Impossible d’enregistrer l’opération.', 'Failed to save exchange deal.'],
      variant: 'create',
    },
    'caisse.deal.update': {
      loading: [`Mise à jour change${suffix}...`, `Updating exchange deal${suffix}...`],
      ok: [`Opération mise à jour${suffix} !`, `Exchange deal updated${suffix}!`],
      err: ['Impossible de modifier l’opération.', 'Failed to update exchange deal.'],
      variant: 'update',
    },
    'caisse.deal.close': {
      loading: [`Clôture de la vente${suffix}...`, `Closing sale${suffix}...`],
      ok: [`Vente enregistrée & ajoutée en Caisse !`, `Sale closed & profit added to Caisse!`],
      err: ['Impossible de clôturer la vente.', 'Failed to close sale.'],
      variant: 'save',
    },
    'caisse.deal.delete': {
      loading: [`Suppression opération${suffix}...`, `Deleting exchange deal${suffix}...`],
      ok: [`Opération supprimée${suffix}.`, `Exchange deal deleted${suffix}.`],
      err: ['Impossible de supprimer l’opération.', 'Failed to delete exchange deal.'],
      variant: 'delete',
    },
    'maintenance.create': {
      loading: [`Création du ticket${suffix}...`, `Creating ticket${suffix}...`],
      ok: [`Ticket créé${suffix} !`, `Ticket created${suffix}!`],
      err: ['Impossible de créer le ticket.', 'Failed to create ticket.'],
      variant: 'create',
    },
    'maintenance.update': {
      loading: [`Mise à jour du ticket${suffix}...`, `Updating ticket${suffix}...`],
      ok: [`Ticket mis à jour${suffix} !`, `Ticket updated${suffix}!`],
      err: ['Impossible de mettre à jour le ticket.', 'Failed to update ticket.'],
      variant: 'update',
    },
    'maintenance.delete': {
      loading: [`Suppression du ticket${suffix}...`, `Deleting ticket${suffix}...`],
      ok: [`Ticket supprimé${suffix}.`, `Ticket deleted${suffix}.`],
      err: ['Impossible de supprimer le ticket.', 'Failed to delete ticket.'],
      variant: 'delete',
    },
    'maintenance.bulk_resolve': {
      loading: ['Clôture des tickets en cours...', 'Resolving tickets...'],
      ok: ['Tickets résolus !', 'Tickets resolved!'],
      err: ['Impossible de résoudre les tickets.', 'Failed to resolve tickets.'],
      variant: 'update',
    },
    'invite.create': {
      loading: ['Création de l’invitation...', 'Creating invite...'],
      ok: ['Invitation créée !', 'Invite created!'],
      err: ['Impossible de créer l’invitation.', 'Failed to create invite.'],
      variant: 'create',
    },
    'invite.update': {
      loading: ['Mise à jour de l’invitation...', 'Updating invite...'],
      ok: ['Invitation mise à jour !', 'Invite updated!'],
      err: ['Impossible de mettre à jour l’invitation.', 'Failed to update invite.'],
      variant: 'update',
    },
    'invite.delete': {
      loading: ['Suppression de l’invitation...', 'Deleting invite...'],
      ok: ['Invitation supprimée.', 'Invite deleted.'],
      err: ['Impossible de supprimer l’invitation.', 'Failed to delete invite.'],
      variant: 'delete',
    },
    reset_demo: {
      loading: ['Réinitialisation des données...', 'Resetting demo data...'],
      ok: ['Données réinitialisées !', 'Demo data reset!'],
      err: ['Échec de la réinitialisation.', 'Reset failed.'],
      variant: 'update',
    },
  };
  const entry = map[action];
  if (!entry) {
    return {
      loading: fr ? 'Enregistrement...' : 'Saving...',
      ok: fr ? 'Enregistré !' : 'Saved!',
      err: fr ? 'Action échouée.' : 'Action failed.',
      variant: 'save',
    };
  }
  const idx = fr ? 0 : 1;
  return {
    loading: entry.loading[idx],
    ok: entry.ok[idx],
    err: entry.err[idx],
    variant: entry.variant,
  };
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const toast = useToast();
  const [state, setState] = useState<AppState>(() => emptyState());
  const [dbLoading, setDbLoading] = useState<boolean>(true);
  const [dbError, setDbError] = useState<string | null>(null);
  const [busyKeys, setBusyKeys] = useState<Record<string, boolean>>({});

  const setBusy = useCallback((key: string, active: boolean) => {
    setBusyKeys((prev) => {
      if (active) return { ...prev, [key]: true };
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }, []);

  const isBusy = useCallback((key: string) => Boolean(busyKeys[key]), [busyKeys]);

  const availableMonths = Array.from(
    new Set([...AVAILABLE_MONTHS, ...(state.customMonths ?? [])])
  ).sort();

  const applyServerState = useCallback((next: AppState | undefined) => {
    if (!next) return;
    setState(hydrateSnapshot(next));
    setDbError(null);
  }, []);

  const refreshPortfolio = useCallback(async () => {
    setDbLoading(true);
    try {
      const res = await fetch('/api/admin/portfolio', { credentials: 'same-origin' });
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          setDbError(null);
          return;
        }
        throw new Error(`HTTP ${res.status}`);
      }
      const data = await res.json();
      if (data?.state) {
        applyServerState(data.state as AppState);
      }
    } catch (err) {
      console.error('Portfolio load error:', err);
      setDbError('Unable to load portfolio from PostgreSQL.');
    } finally {
      setDbLoading(false);
    }
  }, [applyServerState]);

  const refreshPortfolioSilent = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/portfolio', { credentials: 'same-origin' });
      if (!res.ok) return;
      const data = await res.json();
      if (data?.state) {
        applyServerState(data.state as AppState);
      }
    } catch {
      // silent background sync
    }
  }, [applyServerState]);

  useEffect(() => {
    void refreshPortfolio();
  }, [refreshPortfolio]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', state.theme);
    document.documentElement.lang = state.language;
  }, [state.theme, state.language]);

  useEffect(() => {
    applyExchangeRates(state.exchangeRates);
  }, [state.exchangeRates]);

  const mutateSettings = useCallback(
    (patch: Record<string, unknown>, toastMessages?: { loading: string; ok: string; err: string }) => {
      const tid = toastMessages
        ? toast.loading(toastMessages.loading, { variant: 'save' })
        : null;
      void fetch('/api/admin/portfolio', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(patch),
      })
        .then(async (res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const data = await res.json();
          if (data?.state) applyServerState(data.state as AppState);
          if (tid) toast.update(tid, 'ok', toastMessages!.ok, { variant: 'save' });
        })
        .catch((err) => {
          console.error('Settings sync failed:', err);
          setDbError('Failed to save settings to PostgreSQL.');
          if (tid) toast.update(tid, 'err', toastMessages!.err, { variant: 'save' });
        });
    },
    [applyServerState, toast]
  );

  const mutateEntity = useCallback(
    async (
      action: string,
      payload?: { id?: string; data?: Record<string, unknown>; itemLabel?: string }
    ): Promise<boolean> => {
      const busyKey = payload?.id ? `${action}:${payload.id}` : action;
      const labels = getActionToastLabels(action, state.language, payload?.itemLabel);
      setBusy(busyKey, true);
      const tid = toast.loading(labels.loading, { variant: labels.variant });
      try {
        const res = await fetch('/api/admin/portfolio', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ action, id: payload?.id, data: payload?.data ?? {} }),
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.message || `HTTP ${res.status}`);
        }
        const data = await res.json();
        if (data?.state) applyServerState(data.state as AppState);
        const ws = data?.walletSync as
          | {
              synced?: boolean;
              removed?: boolean;
              isExternal?: boolean;
              reason?: string;
              direction?: string;
              accountName?: string;
              amount?: number;
              currency?: string;
            }
          | null
          | undefined;
        let subtext: string | undefined;
        if (ws?.synced && ws.accountName) {
          if (
            action === 'wallet.bill.pay' ||
            action === 'income.owner_settle' ||
            action === 'owner.settle_batch' ||
            action === 'owner.transfer.create' ||
            ws.direction === 'out'
          ) {
            subtext =
              state.language === 'fr'
                ? `-${ws.amount ?? ''} ${ws.currency ?? 'MAD'} débité de ${ws.accountName}`
                : `-${ws.amount ?? ''} ${ws.currency ?? 'MAD'} debited from ${ws.accountName}`;
          } else {
            subtext =
              state.language === 'fr'
                ? `+${ws.amount ?? ''} ${ws.currency ?? 'MAD'} ajouté à ${ws.accountName}`
                : `+${ws.amount ?? ''} ${ws.currency ?? 'MAD'} added to ${ws.accountName}`;
          }
        } else if (ws?.reason === 'managed_for_other') {
          subtext =
            state.language === 'fr'
              ? 'Exclu de Mon Argent (logement géré pour un tiers)'
              : 'Excluded from My Wallet (managed for another owner)';
        } else if (ws?.isExternal) {
          subtext =
            state.language === 'fr'
              ? 'Hors de vos comptes (soldes bancaires inchangés)'
              : 'Outside your accounts (bank balances unchanged)';
        } else if (ws?.removed && ws.accountName) {
          subtext =
            state.language === 'fr'
              ? `Retiré de ${ws.accountName}`
              : `Removed from ${ws.accountName}`;
        }
        toast.update(tid, 'ok', labels.ok, { variant: labels.variant, subtext });
        return true;
      } catch (err) {
        console.error(`Portfolio mutation failed (${action}):`, err);
        const detail = err instanceof Error && err.message ? err.message : labels.err;
        toast.update(tid, 'err', labels.err, { subtext: detail !== labels.err ? detail : undefined, variant: labels.variant });
        setDbError(`Sync failed (${action}). Refreshing...`);
        void refreshPortfolio();
        return false;
      } finally {
        setBusy(busyKey, false);
      }
    },
    [applyServerState, refreshPortfolio, setBusy, state.language, toast]
  );

  // Settings & preferences persisted to PostgreSQL
  const setLanguage = (language: Language) => {
    setState((prev) => ({ ...prev, language }));
    mutateSettings({ language });
  };

  const setCurrency = (currency: Currency) => {
    setState((prev) => ({ ...prev, currency }));
    mutateSettings({ currency });
  };

  const setTheme = (theme: Theme) => {
    setState((prev) => ({ ...prev, theme }));
    mutateSettings({ theme });
  };

  const toggleTheme = () => {
    setState((prev) => {
      const next: Theme = prev.theme === 'light' ? 'dark' : 'light';
      mutateSettings({ theme: next });
      return { ...prev, theme: next };
    });
  };

  const setSelectedMonth = (selectedMonth: string) => {
    setState((prev) => ({ ...prev, selectedMonth }));
    mutateSettings({ selectedMonth });
  };

  const resetDemoData = () => {
    void mutateEntity('reset_demo');
  };

  const updateLandlord = (patch: Partial<LandlordProfile>) => {
    const fr = state.language === 'fr';
    setState((prev) => ({ ...prev, landlord: { ...prev.landlord, ...patch } }));
    mutateSettings(
      { landlord: patch },
      {
        loading: fr ? 'Enregistrement du profil...' : 'Saving profile...',
        ok: fr ? 'Profil enregistré !' : 'Profile saved!',
        err: fr ? 'Échec de la sauvegarde.' : 'Failed to save profile.',
      }
    );
  };

  const updateExchangeRates = (rates: Record<Currency, number>) => {
    const fr = state.language === 'fr';
    applyExchangeRates(rates);
    const next = { ...rates, MAD: 1 };
    setState((prev) => ({ ...prev, exchangeRates: next }));
    mutateSettings(
      { exchangeRates: next },
      {
        loading: fr ? 'Mise à jour des taux...' : 'Updating exchange rates...',
        ok: fr ? 'Taux mis à jour !' : 'Exchange rates updated!',
        err: fr ? 'Échec mise à jour des taux.' : 'Failed to update rates.',
      }
    );
  };

  const resetExchangeRates = () => {
    const fr = state.language === 'fr';
    applyExchangeRates(undefined);
    const next = { ...DEFAULT_MAD_TO_CURRENCY };
    setState((prev) => ({ ...prev, exchangeRates: next }));
    mutateSettings(
      { exchangeRates: next },
      {
        loading: fr ? 'Réinitialisation des taux...' : 'Resetting rates...',
        ok: fr ? 'Taux réinitialisés !' : 'Rates reset!',
        err: fr ? 'Échec de réinitialisation.' : 'Reset failed.',
      }
    );
  };

  const addCustomMonth = (month: string) => {
    if (!/^\d{4}-\d{2}$/.test(month)) return;
    const fr = state.language === 'fr';
    const next = Array.from(new Set([...(state.customMonths ?? []), month])).sort();
    setState((prev) => ({ ...prev, customMonths: next, selectedMonth: month }));
    mutateSettings(
      { customMonths: next, selectedMonth: month },
      {
        loading: fr ? `Ajout de la période ${month}...` : `Adding period ${month}...`,
        ok: fr ? `Période ${month} ajoutée !` : `Period ${month} added!`,
        err: fr ? 'Échec ajout période.' : 'Failed to add period.',
      }
    );
  };

  const importFullState = (_nextState: AppState) => {
    // Snapshot import intentionally routes through reload for PostgreSQL integrity
    setDbError('Direct client-side snapshot overwrite is disabled for PostgreSQL security. Use individual actions or Reset demo data.');
  };

  const clearLocalAuditLog = () => {
    // Audit logs are immutable in PostgreSQL for security compliance
    setDbError('Security audit logs are append-only in PostgreSQL and cannot be cleared.');
  };

  // Properties (server-confirmed delete so deleting animation stays visible until confirmed!)
  const addProperty = (prop: Omit<Property, 'id'>) =>
    mutateEntity('property.create', { data: prop as unknown as Record<string, unknown>, itemLabel: prop.name });

  const updateProperty = (id: string, patch: Partial<Property>) => {
    const existingName = patch.name || state.properties.find((p) => p.id === id)?.name;
    return mutateEntity('property.update', { id, data: patch as unknown as Record<string, unknown>, itemLabel: existingName });
  };

  const deleteProperty = (id: string) => {
    const existingName = state.properties.find((p) => p.id === id)?.name;
    return mutateEntity('property.delete', { id, itemLabel: existingName });
  };

  const duplicateProperty = (id: string) => {
    const existingName = state.properties.find((p) => p.id === id)?.name;
    return mutateEntity('property.duplicate', { id, itemLabel: existingName });
  };

  const bulkUpdatePropertyStatus = (ids: string[], status: PropertyStatus) =>
    mutateEntity('property.bulk_status', { data: { ids, status } });

  // Tenants
  const addTenant = (tenant: Omit<Tenant, 'id' | 'createdAt'>): Tenant => {
    const temp: Tenant = {
      ...tenant,
      id: `pending-${Date.now()}`,
      createdAt: new Date().toISOString().slice(0, 10),
    };
    void mutateEntity('tenant.create', { data: tenant as unknown as Record<string, unknown>, itemLabel: tenant.fullName });
    return temp;
  };

  const updateTenant = (id: string, patch: Partial<Tenant>) => {
    const label = patch.fullName || state.tenants.find((t) => t.id === id)?.fullName;
    void mutateEntity('tenant.update', { id, data: patch as unknown as Record<string, unknown>, itemLabel: label });
  };

  const deleteTenant = (id: string) => {
    const label = state.tenants.find((t) => t.id === id)?.fullName;
    return mutateEntity('tenant.delete', { id, itemLabel: label });
  };

  // Leases
  const addLease = (lease: Omit<Lease, 'id'>): Lease => {
    const temp: Lease = { ...lease, id: `pending-${Date.now()}` };
    void mutateEntity('lease.create', { data: lease as unknown as Record<string, unknown> });
    return temp;
  };

  const updateLease = (id: string, patch: Partial<Lease>) => {
    void mutateEntity('lease.update', { id, data: patch as unknown as Record<string, unknown> });
  };

  const deleteLease = (id: string) => mutateEntity('lease.delete', { id });

  // Payments
  const addPayment = (payment: Omit<RentPayment, 'id'>) => {
    void mutateEntity('payment.create', { data: payment as unknown as Record<string, unknown> });
  };

  const updatePayment = (id: string, patch: Partial<RentPayment>) => {
    void mutateEntity('payment.update', { id, data: patch as unknown as Record<string, unknown> });
  };

  const deletePayment = (id: string) => mutateEntity('payment.delete', { id });

  const recordPayment: AppContextValue['recordPayment'] = (paymentId, payload) => {
    void mutateEntity('payment.record', {
      id: paymentId,
      data: payload as unknown as Record<string, unknown>,
    });
  };

  const bulkMarkMonthPaymentsPaid = (
    month: string,
    method: PaymentMethod = 'bank_transfer'
  ): number => {
    const count = state.payments.filter((p) => p.month === month && p.status !== 'paid').length;
    if (count > 0) {
      void mutateEntity('payment.bulk_collect', { data: { month, method } });
    }
    return count;
  };

  const generateMonthPayments = (month: string): number => {
    if (!/^\d{4}-\d{2}$/.test(month)) return 0;
    const activeCount = state.leases.filter((l) => l.status === 'active').length;
    void mutateEntity('ledger.generate_month', { data: { month } });
    return activeCount;
  };

  // Expenses
  const addExpense = (expense: Omit<Expense, 'id'>) => {
    void mutateEntity('expense.create', { data: expense as unknown as Record<string, unknown>, itemLabel: expense.title });
  };

  const updateExpense = (id: string, patch: Partial<Expense>) => {
    const label = patch.title || state.expenses.find((e) => e.id === id)?.title;
    void mutateEntity('expense.update', { id, data: patch as unknown as Record<string, unknown>, itemLabel: label });
  };

  const deleteExpense = (id: string) => {
    const label = state.expenses.find((e) => e.id === id)?.title;
    return mutateEntity('expense.delete', { id, itemLabel: label });
  };

  // Extra Incomes (Airbnb cancellation payouts, adjustments, retained deposits)
  const addExtraIncome = (income: Omit<ExtraIncome, 'id'>) => {
    return mutateEntity('income.create', {
      data: income as unknown as Record<string, unknown>,
      itemLabel: income.guestName,
    });
  };

  const updateExtraIncome = (id: string, patch: Partial<Omit<ExtraIncome, 'id'>>) => {
    const label = patch.guestName || (state.extraIncomes ?? []).find((x) => x.id === id)?.guestName;
    return mutateEntity('income.update', {
      id,
      data: patch as unknown as Record<string, unknown>,
      itemLabel: label,
    });
  };

  const setExtraIncomeStatus = (id: string, payoutStatus: 'pending' | 'paid') => {
    const label = (state.extraIncomes ?? []).find((x) => x.id === id)?.guestName;
    return mutateEntity('income.status', {
      id,
      data: { payoutStatus },
      itemLabel: label,
    });
  };

  const setExtraIncomeOwnerSettled = (id: string, settled: boolean, accountId?: string) => {
    const label = (state.extraIncomes ?? []).find((x) => x.id === id)?.guestName;
    return mutateEntity('income.owner_settle', {
      id,
      data: { settled, accountId },
      itemLabel: label,
    });
  };

  const settleOwnerBatch = (propertyId: string, accountId?: string) => {
    const label = state.properties.find((p) => p.id === propertyId)?.ownerLabel || undefined;
    return mutateEntity('owner.settle_batch', {
      data: { propertyId, accountId },
      itemLabel: label,
    });
  };

  const addOwnerTransfer: AppContextValue['addOwnerTransfer'] = (payload) => {
    const label = state.properties.find((p) => p.id === payload.propertyId)?.ownerLabel || undefined;
    return mutateEntity('owner.transfer.create', {
      data: payload as unknown as Record<string, unknown>,
      itemLabel: label,
    });
  };

  const deleteOwnerTransfer: AppContextValue['deleteOwnerTransfer'] = (id) => {
    return mutateEntity('owner.transfer.delete', { id });
  };

  const deleteExtraIncome = (id: string) => {
    const label = (state.extraIncomes ?? []).find((x) => x.id === id)?.guestName;
    return mutateEntity('income.delete', { id, itemLabel: label });
  };

  // Personal Money Wallet (general accounts, transactions, transfers, budgets)
  const addMoneyAccount: AppContextValue['addMoneyAccount'] = (account) =>
    mutateEntity('wallet.account.create', {
      data: account as unknown as Record<string, unknown>,
      itemLabel: account.name,
    });

  const updateMoneyAccount: AppContextValue['updateMoneyAccount'] = (id, patch) => {
    const label = patch.name || (state.moneyAccounts ?? []).find((a) => a.id === id)?.name;
    return mutateEntity('wallet.account.update', {
      id,
      data: patch as unknown as Record<string, unknown>,
      itemLabel: label,
    });
  };

  const deleteMoneyAccount: AppContextValue['deleteMoneyAccount'] = (id) => {
    const label = (state.moneyAccounts ?? []).find((a) => a.id === id)?.name;
    return mutateEntity('wallet.account.delete', { id, itemLabel: label });
  };

  const addMoneyTransaction: AppContextValue['addMoneyTransaction'] = (tx) =>
    mutateEntity('wallet.tx.create', {
      data: tx as unknown as Record<string, unknown>,
      itemLabel: tx.title,
    });

  const updateMoneyTransaction: AppContextValue['updateMoneyTransaction'] = (id, patch) => {
    const label = patch.title || (state.moneyTransactions ?? []).find((t) => t.id === id)?.title;
    return mutateEntity('wallet.tx.update', {
      id,
      data: patch as unknown as Record<string, unknown>,
      itemLabel: label,
    });
  };

  const setMoneyTransactionStatus: AppContextValue['setMoneyTransactionStatus'] = (id, status) => {
    const label = (state.moneyTransactions ?? []).find((t) => t.id === id)?.title;
    return mutateEntity('wallet.tx.status', { id, data: { status }, itemLabel: label });
  };

  const deleteMoneyTransaction: AppContextValue['deleteMoneyTransaction'] = (id) => {
    const label = (state.moneyTransactions ?? []).find((t) => t.id === id)?.title;
    return mutateEntity('wallet.tx.delete', { id, itemLabel: label });
  };

  const setMoneyBudget: AppContextValue['setMoneyBudget'] = (category, monthlyLimitMad) =>
    mutateEntity('wallet.budget.set', {
      data: { category, monthlyLimitMad },
      itemLabel: category,
    });

  const addMoneyBill: AppContextValue['addMoneyBill'] = (bill) =>
    mutateEntity('wallet.bill.create', {
      data: bill as unknown as Record<string, unknown>,
      itemLabel: bill.name,
    });

  const updateMoneyBill: AppContextValue['updateMoneyBill'] = (id, patch) => {
    const label = patch.name || (state.moneyBills ?? []).find((b) => b.id === id)?.name;
    return mutateEntity('wallet.bill.update', {
      id,
      data: patch as unknown as Record<string, unknown>,
      itemLabel: label,
    });
  };

  const payMoneyBill: AppContextValue['payMoneyBill'] = (id, opts) => {
    const label = (state.moneyBills ?? []).find((b) => b.id === id)?.name;
    return mutateEntity('wallet.bill.pay', {
      id,
      data: (opts ?? {}) as unknown as Record<string, unknown>,
      itemLabel: label,
    });
  };

  const deleteMoneyBill: AppContextValue['deleteMoneyBill'] = (id) => {
    const label = (state.moneyBills ?? []).find((b) => b.id === id)?.name;
    return mutateEntity('wallet.bill.delete', { id, itemLabel: label });
  };

  const addMoneyGoal: AppContextValue['addMoneyGoal'] = (goal) =>
    mutateEntity('wallet.goal.create', {
      data: goal as unknown as Record<string, unknown>,
      itemLabel: goal.name,
    });

  const updateMoneyGoal: AppContextValue['updateMoneyGoal'] = (id, patch) => {
    const label = patch.name || (state.moneyGoals ?? []).find((g) => g.id === id)?.name;
    return mutateEntity('wallet.goal.update', {
      id,
      data: patch as unknown as Record<string, unknown>,
      itemLabel: label,
    });
  };

  const contributeMoneyGoal: AppContextValue['contributeMoneyGoal'] = (id, amountMad, fromAccountId, notes) => {
    const label = (state.moneyGoals ?? []).find((g) => g.id === id)?.name;
    return mutateEntity('wallet.goal.contribute', {
      id,
      data: { amountMad, fromAccountId, notes },
      itemLabel: label,
    });
  };

  const withdrawMoneyGoal: AppContextValue['withdrawMoneyGoal'] = (id, amountMad, toAccountId, notes) => {
    const label = (state.moneyGoals ?? []).find((g) => g.id === id)?.name;
    return mutateEntity('wallet.goal.withdraw', {
      id,
      data: { amountMad, toAccountId, notes },
      itemLabel: label,
    });
  };

  const deleteMoneyGoal: AppContextValue['deleteMoneyGoal'] = (id, refundAccountId) => {
    const label = (state.moneyGoals ?? []).find((g) => g.id === id)?.name;
    return mutateEntity('wallet.goal.delete', {
      id,
      data: refundAccountId ? { refundAccountId } : undefined,
      itemLabel: label,
    });
  };

  // Exchange-office daily caisse extras (kept separate from Mon Argent balances)
  const addCaisseEntry: AppContextValue['addCaisseEntry'] = (payload) =>
    mutateEntity('caisse.create', {
      data: payload as unknown as Record<string, unknown>,
      itemLabel: `${payload.amount} ${payload.currency}`,
    });

  const updateCaisseEntry: AppContextValue['updateCaisseEntry'] = (id, patch) => {
    const label = patch.amount !== undefined
      ? `${patch.amount} ${patch.currency ?? (state.caisseEntries ?? []).find((e) => e.id === id)?.currency ?? 'MAD'}`
      : undefined;
    return mutateEntity('caisse.update', {
      id,
      data: patch as unknown as Record<string, unknown>,
      itemLabel: label,
    });
  };

  const deleteCaisseEntry: AppContextValue['deleteCaisseEntry'] = (id) =>
    mutateEntity('caisse.delete', { id });

  const setCaisseMonthlyGoal: AppContextValue['setCaisseMonthlyGoal'] = (monthlyGoalMad) =>
    mutateEntity('caisse.goal', { data: { monthlyGoalMad } });

  const addCaisseDeal: AppContextValue['addCaisseDeal'] = (payload) =>
    mutateEntity('caisse.deal.create', {
      data: payload as unknown as Record<string, unknown>,
      itemLabel: `${payload.amount} ${payload.currency}`,
    });

  const updateCaisseDeal: AppContextValue['updateCaisseDeal'] = (id, patch) => {
    const existing = (state.caisseDeals ?? []).find((d) => d.id === id);
    const label = patch.amount !== undefined
      ? `${patch.amount} ${patch.currency ?? existing?.currency ?? 'EUR'}`
      : existing
        ? `${existing.amount} ${existing.currency}`
        : undefined;
    return mutateEntity('caisse.deal.update', {
      id,
      data: patch as unknown as Record<string, unknown>,
      itemLabel: label,
    });
  };

  const closeCaisseDeal: AppContextValue['closeCaisseDeal'] = (id, payload) => {
    const existing = (state.caisseDeals ?? []).find((d) => d.id === id);
    return mutateEntity('caisse.deal.close', {
      id,
      data: payload as unknown as Record<string, unknown>,
      itemLabel: existing ? `${existing.amount} ${existing.currency}` : undefined,
    });
  };

  const deleteCaisseDeal: AppContextValue['deleteCaisseDeal'] = (id) =>
    mutateEntity('caisse.deal.delete', { id });

  // Maintenance (auto-synced with expenses server-side in PostgreSQL)
  const addMaintenanceTicket = (ticket: Omit<MaintenanceTicket, 'id'>) => {
    void mutateEntity('maintenance.create', { data: ticket as unknown as Record<string, unknown>, itemLabel: ticket.title });
  };

  const updateMaintenanceTicket = (id: string, patch: Partial<MaintenanceTicket>) => {
    const label = patch.title || state.maintenance.find((t) => t.id === id)?.title;
    void mutateEntity('maintenance.update', { id, data: patch as unknown as Record<string, unknown>, itemLabel: label });
  };

  const deleteMaintenanceTicket = (id: string) => {
    const label = state.maintenance.find((t) => t.id === id)?.title;
    return mutateEntity('maintenance.delete', { id, itemLabel: label });
  };

  const bulkResolveMaintenance = (): number => {
    const count = state.maintenance.filter((m) => m.status !== 'resolved').length;
    if (count > 0) {
      void mutateEntity('maintenance.bulk_resolve');
    }
    return count;
  };

  // Onboarding Invites
  const createOnboardingInvite: AppContextValue['createOnboardingInvite'] = (invite) => {
    const temp: OnboardingInvite = {
      ...invite,
      token: 'generating',
      status: 'pending',
      createdAt: new Date().toISOString().slice(0, 10),
    };
    void mutateEntity('invite.create', { data: invite as unknown as Record<string, unknown> });
    return temp;
  };

  const updateOnboardingInvite = (token: string, patch: Partial<OnboardingInvite>) => {
    void mutateEntity('invite.update', { id: token, data: patch as unknown as Record<string, unknown> });
  };

  const deleteOnboardingInvite = (token: string) => mutateEntity('invite.delete', { id: token });

  // Preview onboarding completion refreshes from Postgres directly (OnboardingPortal posts to /api/onboarding)
  const completeOnboarding: AppContextValue['completeOnboarding'] = () => {
    void refreshPortfolio();
    return null;
  };

  return (
    <AppContext.Provider
      value={{
        state,
        availableMonths,
        dbLoading,
        dbError,
        isBusy,
        refreshPortfolio,
        refreshPortfolioSilent,
        setLanguage,
        setCurrency,
        setTheme,
        toggleTheme,
        setSelectedMonth,
        resetDemoData,
        updateLandlord,
        updateExchangeRates,
        resetExchangeRates,
        addCustomMonth,
        importFullState,
        clearLocalAuditLog,
        addProperty,
        updateProperty,
        deleteProperty,
        duplicateProperty,
        bulkUpdatePropertyStatus,
        addTenant,
        updateTenant,
        deleteTenant,
        addLease,
        updateLease,
        deleteLease,
        addPayment,
        updatePayment,
        deletePayment,
        recordPayment,
        bulkMarkMonthPaymentsPaid,
        generateMonthPayments,
        addExpense,
        updateExpense,
        deleteExpense,
        addExtraIncome,
        updateExtraIncome,
        setExtraIncomeStatus,
        setExtraIncomeOwnerSettled,
        settleOwnerBatch,
        addOwnerTransfer,
        deleteOwnerTransfer,
        deleteExtraIncome,
        addMoneyAccount,
        updateMoneyAccount,
        deleteMoneyAccount,
        addMoneyTransaction,
        updateMoneyTransaction,
        setMoneyTransactionStatus,
        deleteMoneyTransaction,
        setMoneyBudget,
        addMoneyBill,
        updateMoneyBill,
        payMoneyBill,
        deleteMoneyBill,
        addMoneyGoal,
        updateMoneyGoal,
        contributeMoneyGoal,
        withdrawMoneyGoal,
        deleteMoneyGoal,
        addCaisseEntry,
        updateCaisseEntry,
        deleteCaisseEntry,
        setCaisseMonthlyGoal,
        addCaisseDeal,
        updateCaisseDeal,
        closeCaisseDeal,
        deleteCaisseDeal,
        addMaintenanceTicket,
        updateMaintenanceTicket,
        deleteMaintenanceTicket,
        bulkResolveMaintenance,
        createOnboardingInvite,
        updateOnboardingInvite,
        deleteOnboardingInvite,
        completeOnboarding,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
