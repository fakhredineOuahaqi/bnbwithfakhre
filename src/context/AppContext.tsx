import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type {
  AppState,
  Currency,
  Expense,
  IdDocType,
  LandlordProfile,
  Language,
  Lease,
  MaintenanceTicket,
  OnboardingInvite,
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
  refreshPortfolio: () => Promise<void>;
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
  addProperty: (prop: Omit<Property, 'id'>) => void;
  updateProperty: (id: string, patch: Partial<Property>) => void;
  deleteProperty: (id: string) => void;
  duplicateProperty: (id: string) => void;
  bulkUpdatePropertyStatus: (ids: string[], status: PropertyStatus) => void;

  // Tenants
  addTenant: (tenant: Omit<Tenant, 'id' | 'createdAt'>) => Tenant;
  updateTenant: (id: string, patch: Partial<Tenant>) => void;
  deleteTenant: (id: string) => void;

  // Leases
  addLease: (lease: Omit<Lease, 'id'>) => Lease;
  updateLease: (id: string, patch: Partial<Lease>) => void;
  deleteLease: (id: string) => void;

  // Payments
  addPayment: (payment: Omit<RentPayment, 'id'>) => void;
  updatePayment: (id: string, patch: Partial<RentPayment>) => void;
  deletePayment: (id: string) => void;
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
  deleteExpense: (id: string) => void;

  // Maintenance (auto-synced with expenses in PostgreSQL!)
  addMaintenanceTicket: (ticket: Omit<MaintenanceTicket, 'id'>) => void;
  updateMaintenanceTicket: (id: string, patch: Partial<MaintenanceTicket>) => void;
  deleteMaintenanceTicket: (id: string) => void;
  bulkResolveMaintenance: () => number;

  // Onboarding
  createOnboardingInvite: (
    invite: Omit<OnboardingInvite, 'token' | 'status' | 'createdAt'>
  ) => OnboardingInvite;
  updateOnboardingInvite: (token: string, patch: Partial<OnboardingInvite>) => void;
  deleteOnboardingInvite: (token: string) => void;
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
    properties: (raw.properties ?? []).map((p) => ({
      ...p,
      imageUrl: resolvePropertyImage(p.imageUrl),
    })),
  };
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<AppState>(() => emptyState());
  const [dbLoading, setDbLoading] = useState<boolean>(true);
  const [dbError, setDbError] = useState<string | null>(null);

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
    (patch: Record<string, unknown>) => {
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
        })
        .catch((err) => {
          console.error('Settings sync failed:', err);
          setDbError('Failed to save settings to PostgreSQL.');
        });
    },
    [applyServerState]
  );

  const mutateEntity = useCallback(
    (action: string, payload?: { id?: string; data?: Record<string, unknown> }) => {
      void fetch('/api/admin/portfolio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ action, id: payload?.id, data: payload?.data ?? {} }),
      })
        .then(async (res) => {
          if (!res.ok) {
            const errData = await res.json().catch(() => ({}));
            throw new Error(errData.message || `HTTP ${res.status}`);
          }
          const data = await res.json();
          if (data?.state) applyServerState(data.state as AppState);
        })
        .catch((err) => {
          console.error(`Portfolio mutation failed (${action}):`, err);
          setDbError(`Sync failed (${action}). Refreshing...`);
          void refreshPortfolio();
        });
    },
    [applyServerState, refreshPortfolio]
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
    mutateEntity('reset_demo');
  };

  const updateLandlord = (patch: Partial<LandlordProfile>) => {
    setState((prev) => ({ ...prev, landlord: { ...prev.landlord, ...patch } }));
    mutateSettings({ landlord: patch });
  };

  const updateExchangeRates = (rates: Record<Currency, number>) => {
    applyExchangeRates(rates);
    const next = { ...rates, MAD: 1 };
    setState((prev) => ({ ...prev, exchangeRates: next }));
    mutateSettings({ exchangeRates: next });
  };

  const resetExchangeRates = () => {
    applyExchangeRates(undefined);
    const next = { ...DEFAULT_MAD_TO_CURRENCY };
    setState((prev) => ({ ...prev, exchangeRates: next }));
    mutateSettings({ exchangeRates: next });
  };

  const addCustomMonth = (month: string) => {
    if (!/^\d{4}-\d{2}$/.test(month)) return;
    const next = Array.from(new Set([...(state.customMonths ?? []), month])).sort();
    setState((prev) => ({ ...prev, customMonths: next, selectedMonth: month }));
    mutateSettings({ customMonths: next, selectedMonth: month });
  };

  const importFullState = (_nextState: AppState) => {
    // Snapshot import intentionally routes through reload for PostgreSQL integrity
    setDbError('Direct client-side snapshot overwrite is disabled for PostgreSQL security. Use individual actions or Reset demo data.');
  };

  const clearLocalAuditLog = () => {
    // Audit logs are immutable in PostgreSQL for security compliance
    setDbError('Security audit logs are append-only in PostgreSQL and cannot be cleared.');
  };

  // Properties
  const addProperty = (prop: Omit<Property, 'id'>) => {
    mutateEntity('property.create', { data: prop as unknown as Record<string, unknown> });
  };

  const updateProperty = (id: string, patch: Partial<Property>) => {
    mutateEntity('property.update', { id, data: patch as unknown as Record<string, unknown> });
  };

  const deleteProperty = (id: string) => {
    setState((prev) => ({ ...prev, properties: prev.properties.filter((p) => p.id !== id) }));
    mutateEntity('property.delete', { id });
  };

  const duplicateProperty = (id: string) => {
    mutateEntity('property.duplicate', { id });
  };

  const bulkUpdatePropertyStatus = (ids: string[], status: PropertyStatus) => {
    mutateEntity('property.bulk_status', { data: { ids, status } });
  };

  // Tenants
  const addTenant = (tenant: Omit<Tenant, 'id' | 'createdAt'>): Tenant => {
    const temp: Tenant = {
      ...tenant,
      id: `pending-${Date.now()}`,
      createdAt: new Date().toISOString().slice(0, 10),
    };
    mutateEntity('tenant.create', { data: tenant as unknown as Record<string, unknown> });
    return temp;
  };

  const updateTenant = (id: string, patch: Partial<Tenant>) => {
    mutateEntity('tenant.update', { id, data: patch as unknown as Record<string, unknown> });
  };

  const deleteTenant = (id: string) => {
    setState((prev) => ({ ...prev, tenants: prev.tenants.filter((t) => t.id !== id) }));
    mutateEntity('tenant.delete', { id });
  };

  // Leases
  const addLease = (lease: Omit<Lease, 'id'>): Lease => {
    const temp: Lease = { ...lease, id: `pending-${Date.now()}` };
    mutateEntity('lease.create', { data: lease as unknown as Record<string, unknown> });
    return temp;
  };

  const updateLease = (id: string, patch: Partial<Lease>) => {
    mutateEntity('lease.update', { id, data: patch as unknown as Record<string, unknown> });
  };

  const deleteLease = (id: string) => {
    setState((prev) => ({ ...prev, leases: prev.leases.filter((l) => l.id !== id) }));
    mutateEntity('lease.delete', { id });
  };

  // Payments
  const addPayment = (payment: Omit<RentPayment, 'id'>) => {
    mutateEntity('payment.create', { data: payment as unknown as Record<string, unknown> });
  };

  const updatePayment = (id: string, patch: Partial<RentPayment>) => {
    mutateEntity('payment.update', { id, data: patch as unknown as Record<string, unknown> });
  };

  const deletePayment = (id: string) => {
    setState((prev) => ({ ...prev, payments: prev.payments.filter((p) => p.id !== id) }));
    mutateEntity('payment.delete', { id });
  };

  const recordPayment: AppContextValue['recordPayment'] = (paymentId, payload) => {
    mutateEntity('payment.record', {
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
      mutateEntity('payment.bulk_collect', { data: { month, method } });
    }
    return count;
  };

  const generateMonthPayments = (month: string): number => {
    if (!/^\d{4}-\d{2}$/.test(month)) return 0;
    const activeCount = state.leases.filter((l) => l.status === 'active').length;
    mutateEntity('ledger.generate_month', { data: { month } });
    return activeCount;
  };

  // Expenses
  const addExpense = (expense: Omit<Expense, 'id'>) => {
    mutateEntity('expense.create', { data: expense as unknown as Record<string, unknown> });
  };

  const updateExpense = (id: string, patch: Partial<Expense>) => {
    mutateEntity('expense.update', { id, data: patch as unknown as Record<string, unknown> });
  };

  const deleteExpense = (id: string) => {
    setState((prev) => ({ ...prev, expenses: prev.expenses.filter((e) => e.id !== id) }));
    mutateEntity('expense.delete', { id });
  };

  // Maintenance (auto-synced with expenses server-side in PostgreSQL)
  const addMaintenanceTicket = (ticket: Omit<MaintenanceTicket, 'id'>) => {
    mutateEntity('maintenance.create', { data: ticket as unknown as Record<string, unknown> });
  };

  const updateMaintenanceTicket = (id: string, patch: Partial<MaintenanceTicket>) => {
    mutateEntity('maintenance.update', { id, data: patch as unknown as Record<string, unknown> });
  };

  const deleteMaintenanceTicket = (id: string) => {
    setState((prev) => ({
      ...prev,
      maintenance: prev.maintenance.filter((t) => t.id !== id),
      expenses: prev.expenses.filter((e) => e.maintenanceTicketId !== id),
    }));
    mutateEntity('maintenance.delete', { id });
  };

  const bulkResolveMaintenance = (): number => {
    const count = state.maintenance.filter((m) => m.status !== 'resolved').length;
    if (count > 0) {
      mutateEntity('maintenance.bulk_resolve');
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
    mutateEntity('invite.create', { data: invite as unknown as Record<string, unknown> });
    return temp;
  };

  const updateOnboardingInvite = (token: string, patch: Partial<OnboardingInvite>) => {
    mutateEntity('invite.update', { id: token, data: patch as unknown as Record<string, unknown> });
  };

  const deleteOnboardingInvite = (token: string) => {
    setState((prev) => ({
      ...prev,
      onboardingInvites: prev.onboardingInvites.filter((inv) => inv.token !== token),
    }));
    mutateEntity('invite.delete', { id: token });
  };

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
        refreshPortfolio,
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
