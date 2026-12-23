import React, { createContext, useContext, useEffect, useState } from 'react';
import type {
  AppState,
  Currency,
  Expense,
  IdDocType,
  Language,
  Lease,
  MaintenanceTicket,
  OnboardingInvite,
  PaymentMethod,
  Property,
  RentPayment,
  Tenant,
  Theme,
} from '../types';
import { createInitialState } from '../data/seedData';

const STORAGE_KEY = 'menzil_rental_app_v3';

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
  setLanguage: (lang: Language) => void;
  setCurrency: (currency: Currency) => void;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
  setSelectedMonth: (month: string) => void;
  resetDemoData: () => void;

  // Properties
  addProperty: (prop: Omit<Property, 'id'>) => void;
  updateProperty: (id: string, patch: Partial<Property>) => void;
  deleteProperty: (id: string) => void;

  // Payments
  recordPayment: (
    paymentId: string,
    payload: {
      paidAmountMad: number;
      paymentMethod: PaymentMethod;
      paidDate: string;
      reference?: string;
    }
  ) => void;

  // Expenses
  addExpense: (expense: Omit<Expense, 'id'>) => void;
  deleteExpense: (id: string) => void;

  // Maintenance (auto-synced with expenses!)
  addMaintenanceTicket: (ticket: Omit<MaintenanceTicket, 'id'>) => void;
  updateMaintenanceTicket: (id: string, patch: Partial<MaintenanceTicket>) => void;
  deleteMaintenanceTicket: (id: string) => void;

  // Onboarding
  createOnboardingInvite: (
    invite: Omit<OnboardingInvite, 'token' | 'status' | 'createdAt'>
  ) => OnboardingInvite;
  completeOnboarding: (payload: CompleteOnboardingPayload) => {
    tenant: Tenant;
    lease: Lease;
  } | null;
}

const AppContext = createContext<AppContextValue | null>(null);

function loadState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialState();
    const parsed = JSON.parse(raw) as AppState;
    if (!parsed || !Array.isArray(parsed.properties)) {
      return createInitialState();
    }
    return parsed;
  } catch {
    return createInitialState();
  }
}

function addMonthsToDate(dateStr: string, months: number): string {
  const parts = dateStr.split('-').map(Number);
  const d = new Date(parts[0], parts[1] - 1 + months, parts[2] - 1);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<AppState>(() => loadState());

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota errors for large base64 uploads
    }
  }, [state]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', state.theme);
    document.documentElement.lang = state.language;
  }, [state.theme, state.language]);

  const setLanguage = (language: Language) =>
    setState((prev) => ({ ...prev, language }));

  const setCurrency = (currency: Currency) =>
    setState((prev) => ({ ...prev, currency }));

  const setTheme = (theme: Theme) => setState((prev) => ({ ...prev, theme }));

  const toggleTheme = () =>
    setState((prev) => ({
      ...prev,
      theme: prev.theme === 'light' ? 'dark' : 'light',
    }));

  const setSelectedMonth = (selectedMonth: string) =>
    setState((prev) => ({ ...prev, selectedMonth }));

  const resetDemoData = () => {
    localStorage.removeItem(STORAGE_KEY);
    setState(createInitialState());
  };

  const addProperty = (prop: Omit<Property, 'id'>) => {
    const id = `prop-${Date.now()}`;
    setState((prev) => ({
      ...prev,
      properties: [{ ...prop, id }, ...prev.properties],
    }));
  };

  const updateProperty = (id: string, patch: Partial<Property>) => {
    setState((prev) => ({
      ...prev,
      properties: prev.properties.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    }));
  };

  const deleteProperty = (id: string) => {
    setState((prev) => ({
      ...prev,
      properties: prev.properties.filter((p) => p.id !== id),
    }));
  };

  const recordPayment: AppContextValue['recordPayment'] = (paymentId, payload) => {
    setState((prev) => ({
      ...prev,
      payments: prev.payments.map((p) => {
        if (p.id !== paymentId) return p;
        const expected = p.expectedBaseMad + p.expectedSyndicMad;
        const status: RentPayment['status'] =
          payload.paidAmountMad >= expected
            ? 'paid'
            : payload.paidAmountMad > 0
              ? 'partial'
              : p.status;
        const receiptNumber =
          status === 'paid'
            ? p.receiptNumber ||
              `QL-${p.month.replace('-', '')}-${Math.floor(1000 + Math.random() * 9000)}`
            : p.receiptNumber;
        return {
          ...p,
          paidAmountMad: payload.paidAmountMad,
          paymentMethod: payload.paymentMethod,
          paidDate: payload.paidDate,
          reference: payload.reference || p.reference,
          status,
          receiptNumber,
        };
      }),
    }));
  };

  const addExpense = (expense: Omit<Expense, 'id'>) => {
    const id = `exp-${Date.now()}`;
    setState((prev) => ({
      ...prev,
      expenses: [{ ...expense, id }, ...prev.expenses],
    }));
  };

  const deleteExpense = (id: string) => {
    setState((prev) => ({
      ...prev,
      expenses: prev.expenses.filter((e) => e.id !== id),
    }));
  };

  const syncMaintenanceExpense = (
    expenses: Expense[],
    ticket: MaintenanceTicket
  ): Expense[] => {
    const existingIdx = expenses.findIndex(
      (e) => e.maintenanceTicketId === ticket.id
    );
    const expenseDate = ticket.resolvedDate || ticket.scheduledDate || ticket.reportedDate;
    const month = expenseDate.slice(0, 7);

    if (ticket.costMad <= 0) {
      if (existingIdx >= 0) {
        return expenses.filter((e) => e.maintenanceTicketId !== ticket.id);
      }
      return expenses;
    }

    const syncedExpense: Expense = {
      id: existingIdx >= 0 ? expenses[existingIdx].id : `exp-maint-${ticket.id}`,
      propertyId: ticket.propertyId,
      category: 'maintenance',
      title: ticket.title,
      amountMad: ticket.costMad,
      date: expenseDate,
      month,
      vendor: ticket.technicianName || 'Intervention technique',
      maintenanceTicketId: ticket.id,
    };

    if (existingIdx >= 0) {
      return expenses.map((e, i) => (i === existingIdx ? syncedExpense : e));
    }
    return [syncedExpense, ...expenses];
  };

  const addMaintenanceTicket = (ticket: Omit<MaintenanceTicket, 'id'>) => {
    const id = `mt-${Date.now()}`;
    const created: MaintenanceTicket = { ...ticket, id };
    setState((prev) => ({
      ...prev,
      maintenance: [created, ...prev.maintenance],
      expenses: syncMaintenanceExpense(prev.expenses, created),
    }));
  };

  const updateMaintenanceTicket = (
    id: string,
    patch: Partial<MaintenanceTicket>
  ) => {
    setState((prev) => {
      let updatedTicket: MaintenanceTicket | null = null;
      const nextMaintenance = prev.maintenance.map((t) => {
        if (t.id !== id) return t;
        updatedTicket = { ...t, ...patch };
        return updatedTicket;
      });
      return {
        ...prev,
        maintenance: nextMaintenance,
        expenses: updatedTicket
          ? syncMaintenanceExpense(prev.expenses, updatedTicket)
          : prev.expenses,
      };
    });
  };

  const deleteMaintenanceTicket = (id: string) => {
    setState((prev) => ({
      ...prev,
      maintenance: prev.maintenance.filter((t) => t.id !== id),
      expenses: prev.expenses.filter((e) => e.maintenanceTicketId !== id),
    }));
  };

  const createOnboardingInvite: AppContextValue['createOnboardingInvite'] = (
    invite
  ) => {
    const slug = invite.tenantName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 18);
    const token = `${slug || 'bail'}-${Math.random().toString(36).slice(2, 7)}`;
    const newInvite: OnboardingInvite = {
      ...invite,
      token,
      status: 'pending',
      createdAt: new Date().toISOString().slice(0, 10),
    };
    setState((prev) => ({
      ...prev,
      onboardingInvites: [newInvite, ...prev.onboardingInvites],
    }));
    return newInvite;
  };

  const completeOnboarding: AppContextValue['completeOnboarding'] = (payload) => {
    const invite = state.onboardingInvites.find((i) => i.token === payload.token);
    if (!invite) return null;

    const today = new Date().toISOString().slice(0, 10);
    const tenant: Tenant = {
      id: `ten-${Date.now()}`,
      fullName: payload.fullName.trim(),
      type: invite.leaseType === 'commercial' ? 'company' : 'individual',
      email: payload.email.trim(),
      phone: payload.phone.trim(),
      idType: payload.idType,
      idNumber: payload.idNumber.trim().toUpperCase(),
      profession: payload.profession.trim(),
      idDocumentDataUrl: payload.idDocumentDataUrl,
      idDocumentName: payload.idDocumentName,
      signatureDataUrl: payload.signatureDataUrl,
      onboardedViaLink: true,
      createdAt: today,
    };

    const lease: Lease = {
      id: `lease-${Date.now()}`,
      propertyId: invite.propertyId,
      tenantId: tenant.id,
      leaseType: invite.leaseType,
      startDate: invite.startDate,
      endDate: addMonthsToDate(invite.startDate, invite.durationMonths),
      baseRentMad: invite.baseRentMad,
      syndicMad: invite.syndicMad,
      depositMad: invite.depositMad,
      depositPaid: false,
      dueDay: 5,
      status: 'active',
      signedAt: today,
      signatureDataUrl: payload.signatureDataUrl,
    };

    const newPayment: RentPayment = {
      id: `pay-${state.selectedMonth}-${lease.id}`,
      leaseId: lease.id,
      propertyId: invite.propertyId,
      tenantId: tenant.id,
      month: state.selectedMonth,
      expectedBaseMad: invite.baseRentMad,
      expectedSyndicMad: invite.syndicMad,
      paidAmountMad: 0,
      status: 'pending',
    };

    setState((prev) => ({
      ...prev,
      tenants: [tenant, ...prev.tenants],
      leases: [lease, ...prev.leases],
      payments: [newPayment, ...prev.payments],
      properties: prev.properties.map((p) =>
        p.id === invite.propertyId ? { ...p, status: 'occupied' } : p
      ),
      onboardingInvites: prev.onboardingInvites.map((inv) =>
        inv.token === payload.token
          ? {
              ...inv,
              status: 'completed',
              completedAt: today,
              tenantId: tenant.id,
              leaseId: lease.id,
            }
          : inv
      ),
    }));

    return { tenant, lease };
  };

  return (
    <AppContext.Provider
      value={{
        state,
        setLanguage,
        setCurrency,
        setTheme,
        toggleTheme,
        setSelectedMonth,
        resetDemoData,
        addProperty,
        updateProperty,
        deleteProperty,
        recordPayment,
        addExpense,
        deleteExpense,
        addMaintenanceTicket,
        updateMaintenanceTicket,
        deleteMaintenanceTicket,
        createOnboardingInvite,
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
