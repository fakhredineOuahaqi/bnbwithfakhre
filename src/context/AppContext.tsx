import React, { createContext, useContext, useEffect, useState } from 'react';
import type {
  AppState,
  Currency,
  Expense,
  IdDocType,
  LandlordProfile,
  Language,
  Lease,
  LocalAuditEntry,
  MaintenanceTicket,
  OnboardingInvite,
  PaymentMethod,
  Property,
  PropertyStatus,
  RentPayment,
  Tenant,
  Theme,
} from '../types';
import { AVAILABLE_MONTHS, createInitialState } from '../data/seedData';
import { applyExchangeRates, DEFAULT_MAD_TO_CURRENCY } from '../utils/currency';

const STORAGE_KEY = 'menzil_rental_app_v3';
const MAX_AUDIT_ENTRIES = 200;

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

  // Maintenance (auto-synced with expenses!)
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

function appendAudit(
  existing: LocalAuditEntry[] | undefined,
  action: string,
  entity: string,
  summary: string
): LocalAuditEntry[] {
  const entry: LocalAuditEntry = {
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    action,
    entity,
    summary,
  };
  return [entry, ...(existing ?? [])].slice(0, MAX_AUDIT_ENTRIES);
}

function loadState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialState();
    const parsed = JSON.parse(raw) as AppState;
    if (!parsed || !Array.isArray(parsed.properties)) {
      return createInitialState();
    }
    applyExchangeRates(parsed.exchangeRates);
    return {
      ...createInitialState(),
      ...parsed,
      customMonths: Array.isArray(parsed.customMonths) ? parsed.customMonths : [],
      auditLog: Array.isArray(parsed.auditLog) ? parsed.auditLog : [],
    };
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

  const availableMonths = Array.from(
    new Set([...AVAILABLE_MONTHS, ...(state.customMonths ?? [])])
  ).sort();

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

  useEffect(() => {
    applyExchangeRates(state.exchangeRates);
  }, [state.exchangeRates]);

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
    applyExchangeRates(undefined);
    const fresh = createInitialState();
    setState({
      ...fresh,
      auditLog: appendAudit([], 'system.reset', 'workspace', 'Reset workspace to demo dataset'),
    });
  };

  const updateLandlord = (patch: Partial<LandlordProfile>) => {
    setState((prev) => ({
      ...prev,
      landlord: { ...prev.landlord, ...patch },
      auditLog: appendAudit(
        prev.auditLog,
        'settings.landlord_update',
        'landlord',
        `Updated landlord profile (${Object.keys(patch).join(', ')})`
      ),
    }));
  };

  const updateExchangeRates = (rates: Record<Currency, number>) => {
    applyExchangeRates(rates);
    setState((prev) => ({
      ...prev,
      exchangeRates: { ...rates, MAD: 1 },
      auditLog: appendAudit(
        prev.auditLog,
        'settings.fx_update',
        'currency',
        `Updated FX rates (EUR=${rates.EUR.toFixed(4)}, USD=${rates.USD.toFixed(4)}, GBP=${rates.GBP.toFixed(4)})`
      ),
    }));
  };

  const resetExchangeRates = () => {
    applyExchangeRates(undefined);
    setState((prev) => ({
      ...prev,
      exchangeRates: { ...DEFAULT_MAD_TO_CURRENCY },
      auditLog: appendAudit(prev.auditLog, 'settings.fx_reset', 'currency', 'Reset FX rates to defaults'),
    }));
  };

  const addCustomMonth = (month: string) => {
    if (!/^\d{4}-\d{2}$/.test(month)) return;
    setState((prev) => {
      const next = Array.from(new Set([...(prev.customMonths ?? []), month])).sort();
      return {
        ...prev,
        customMonths: next,
        selectedMonth: month,
        auditLog: appendAudit(prev.auditLog, 'month.add', 'calendar', `Added billing month ${month}`),
      };
    });
  };

  const importFullState = (nextState: AppState) => {
    applyExchangeRates(nextState.exchangeRates);
    setState({
      ...nextState,
      customMonths: Array.isArray(nextState.customMonths) ? nextState.customMonths : [],
      auditLog: appendAudit(
        nextState.auditLog,
        'system.import',
        'workspace',
        `Imported workspace snapshot (${nextState.properties.length} properties, ${nextState.tenants.length} tenants)`
      ),
    });
  };

  const clearLocalAuditLog = () => {
    setState((prev) => ({ ...prev, auditLog: [] }));
  };

  const addProperty = (prop: Omit<Property, 'id'>) => {
    const id = `prop-${Date.now()}`;
    setState((prev) => ({
      ...prev,
      properties: [{ ...prop, id }, ...prev.properties],
      auditLog: appendAudit(prev.auditLog, 'property.create', id, `Created property "${prop.name}"`),
    }));
  };

  const updateProperty = (id: string, patch: Partial<Property>) => {
    setState((prev) => ({
      ...prev,
      properties: prev.properties.map((p) => (p.id === id ? { ...p, ...patch } : p)),
      auditLog: appendAudit(
        prev.auditLog,
        'property.update',
        id,
        `Updated property ${id} (${Object.keys(patch).join(', ')})`
      ),
    }));
  };

  const deleteProperty = (id: string) => {
    setState((prev) => {
      const target = prev.properties.find((p) => p.id === id);
      return {
        ...prev,
        properties: prev.properties.filter((p) => p.id !== id),
        auditLog: appendAudit(
          prev.auditLog,
          'property.delete',
          id,
          `Deleted property "${target?.name ?? id}"`
        ),
      };
    });
  };

  const duplicateProperty = (id: string) => {
    setState((prev) => {
      const src = prev.properties.find((p) => p.id === id);
      if (!src) return prev;
      const copy: Property = {
        ...src,
        id: `prop-${Date.now()}`,
        name: `${src.name} (Copy)`,
        status: 'vacant',
      };
      return {
        ...prev,
        properties: [copy, ...prev.properties],
        auditLog: appendAudit(prev.auditLog, 'property.duplicate', copy.id, `Duplicated "${src.name}"`),
      };
    });
  };

  const bulkUpdatePropertyStatus = (ids: string[], status: PropertyStatus) => {
    const idSet = new Set(ids);
    setState((prev) => ({
      ...prev,
      properties: prev.properties.map((p) => (idSet.has(p.id) ? { ...p, status } : p)),
      auditLog: appendAudit(
        prev.auditLog,
        'property.bulk_status',
        'properties',
        `Set ${ids.length} property(ies) to "${status}"`
      ),
    }));
  };

  const addTenant = (tenant: Omit<Tenant, 'id' | 'createdAt'>): Tenant => {
    const created: Tenant = {
      ...tenant,
      id: `ten-${Date.now()}`,
      createdAt: new Date().toISOString().slice(0, 10),
    };
    setState((prev) => ({
      ...prev,
      tenants: [created, ...prev.tenants],
      auditLog: appendAudit(prev.auditLog, 'tenant.create', created.id, `Created tenant "${created.fullName}"`),
    }));
    return created;
  };

  const updateTenant = (id: string, patch: Partial<Tenant>) => {
    setState((prev) => ({
      ...prev,
      tenants: prev.tenants.map((t) => (t.id === id ? { ...t, ...patch } : t)),
      auditLog: appendAudit(prev.auditLog, 'tenant.update', id, `Updated tenant ${id}`),
    }));
  };

  const deleteTenant = (id: string) => {
    setState((prev) => {
      const target = prev.tenants.find((t) => t.id === id);
      return {
        ...prev,
        tenants: prev.tenants.filter((t) => t.id !== id),
        auditLog: appendAudit(prev.auditLog, 'tenant.delete', id, `Deleted tenant "${target?.fullName ?? id}"`),
      };
    });
  };

  const addLease = (lease: Omit<Lease, 'id'>): Lease => {
    const created: Lease = { ...lease, id: `lease-${Date.now()}` };
    setState((prev) => ({
      ...prev,
      leases: [created, ...prev.leases],
      properties:
        created.status === 'active'
          ? prev.properties.map((p) =>
              p.id === created.propertyId ? { ...p, status: 'occupied' } : p
            )
          : prev.properties,
      auditLog: appendAudit(prev.auditLog, 'lease.create', created.id, `Created lease for property ${created.propertyId}`),
    }));
    return created;
  };

  const updateLease = (id: string, patch: Partial<Lease>) => {
    setState((prev) => ({
      ...prev,
      leases: prev.leases.map((l) => (l.id === id ? { ...l, ...patch } : l)),
      auditLog: appendAudit(prev.auditLog, 'lease.update', id, `Updated lease ${id}`),
    }));
  };

  const deleteLease = (id: string) => {
    setState((prev) => ({
      ...prev,
      leases: prev.leases.filter((l) => l.id !== id),
      auditLog: appendAudit(prev.auditLog, 'lease.delete', id, `Deleted lease ${id}`),
    }));
  };

  const addPayment = (payment: Omit<RentPayment, 'id'>) => {
    const id = `pay-${payment.month}-${Date.now()}`;
    setState((prev) => ({
      ...prev,
      payments: [{ ...payment, id }, ...prev.payments],
      auditLog: appendAudit(prev.auditLog, 'payment.create', id, `Created payment entry for ${payment.month}`),
    }));
  };

  const updatePayment = (id: string, patch: Partial<RentPayment>) => {
    setState((prev) => ({
      ...prev,
      payments: prev.payments.map((p) => (p.id === id ? { ...p, ...patch } : p)),
      auditLog: appendAudit(prev.auditLog, 'payment.update', id, `Updated payment ${id}`),
    }));
  };

  const deletePayment = (id: string) => {
    setState((prev) => ({
      ...prev,
      payments: prev.payments.filter((p) => p.id !== id),
      auditLog: appendAudit(prev.auditLog, 'payment.delete', id, `Deleted payment ${id}`),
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
      auditLog: appendAudit(
        prev.auditLog,
        'payment.record',
        paymentId,
        `Recorded ${payload.paidAmountMad} MAD via ${payload.paymentMethod}`
      ),
    }));
  };

  const bulkMarkMonthPaymentsPaid = (
    month: string,
    method: PaymentMethod = 'bank_transfer'
  ): number => {
    const today = new Date().toISOString().slice(0, 10);
    let count = 0;
    setState((prev) => {
      const nextPayments = prev.payments.map((p) => {
        if (p.month !== month || p.status === 'paid') return p;
        count += 1;
        const expected = p.expectedBaseMad + p.expectedSyndicMad;
        return {
          ...p,
          paidAmountMad: expected,
          status: 'paid' as const,
          paymentMethod: p.paymentMethod || method,
          paidDate: p.paidDate || today,
          reference: p.reference || `BLK-${month.replace('-', '')}-${count}`,
          receiptNumber:
            p.receiptNumber ||
            `QL-${month.replace('-', '')}-${Math.floor(1000 + Math.random() * 9000)}`,
        };
      });
      if (count === 0) return prev;
      return {
        ...prev,
        payments: nextPayments,
        auditLog: appendAudit(
          prev.auditLog,
          'payment.bulk_collect',
          month,
          `Bulk marked ${count} payment(s) as paid for ${month}`
        ),
      };
    });
    return count;
  };

  const generateMonthPayments = (month: string): number => {
    if (!/^\d{4}-\d{2}$/.test(month)) return 0;
    let created = 0;
    setState((prev) => {
      const activeLeases = prev.leases.filter((l) => l.status === 'active');
      const newRows: RentPayment[] = [];
      for (const lease of activeLeases) {
        const exists = prev.payments.some(
          (p) => p.month === month && p.leaseId === lease.id
        );
        if (!exists) {
          created += 1;
          newRows.push({
            id: `pay-${month}-${lease.id}`,
            leaseId: lease.id,
            propertyId: lease.propertyId,
            tenantId: lease.tenantId,
            month,
            expectedBaseMad: lease.baseRentMad,
            expectedSyndicMad: lease.syndicMad,
            paidAmountMad: 0,
            status: 'pending',
          });
        }
      }
      const nextMonths = Array.from(new Set([...(prev.customMonths ?? []), month])).sort();
      return {
        ...prev,
        customMonths: nextMonths,
        selectedMonth: month,
        payments: [...newRows, ...prev.payments],
        auditLog: appendAudit(
          prev.auditLog,
          'ledger.generate_month',
          month,
          `Generated ${created} pending rent ledger row(s) for ${month}`
        ),
      };
    });
    return created;
  };

  const addExpense = (expense: Omit<Expense, 'id'>) => {
    const id = `exp-${Date.now()}`;
    setState((prev) => ({
      ...prev,
      expenses: [{ ...expense, id }, ...prev.expenses],
      auditLog: appendAudit(prev.auditLog, 'expense.create', id, `Logged expense "${expense.title}" (${expense.amountMad} MAD)`),
    }));
  };

  const updateExpense = (id: string, patch: Partial<Expense>) => {
    setState((prev) => ({
      ...prev,
      expenses: prev.expenses.map((e) => (e.id === id ? { ...e, ...patch } : e)),
      auditLog: appendAudit(prev.auditLog, 'expense.update', id, `Updated expense ${id}`),
    }));
  };

  const deleteExpense = (id: string) => {
    setState((prev) => ({
      ...prev,
      expenses: prev.expenses.filter((e) => e.id !== id),
      auditLog: appendAudit(prev.auditLog, 'expense.delete', id, `Deleted expense ${id}`),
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
      auditLog: appendAudit(prev.auditLog, 'maintenance.create', id, `Logged ticket "${ticket.title}"`),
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
        auditLog: appendAudit(prev.auditLog, 'maintenance.update', id, `Updated ticket ${id}`),
      };
    });
  };

  const deleteMaintenanceTicket = (id: string) => {
    setState((prev) => ({
      ...prev,
      maintenance: prev.maintenance.filter((t) => t.id !== id),
      expenses: prev.expenses.filter((e) => e.maintenanceTicketId !== id),
      auditLog: appendAudit(prev.auditLog, 'maintenance.delete', id, `Deleted ticket ${id}`),
    }));
  };

  const bulkResolveMaintenance = (): number => {
    const today = new Date().toISOString().slice(0, 10);
    let count = 0;
    setState((prev) => {
      const nextMaintenance = prev.maintenance.map((t) => {
        if (t.status === 'resolved') return t;
        count += 1;
        return { ...t, status: 'resolved' as const, resolvedDate: today };
      });
      if (count === 0) return prev;
      return {
        ...prev,
        maintenance: nextMaintenance,
        auditLog: appendAudit(
          prev.auditLog,
          'maintenance.bulk_resolve',
          'maintenance',
          `Bulk resolved ${count} ticket(s)`
        ),
      };
    });
    return count;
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
      auditLog: appendAudit(prev.auditLog, 'onboarding.create', token, `Created invite for "${invite.tenantName}"`),
    }));
    return newInvite;
  };

  const updateOnboardingInvite = (token: string, patch: Partial<OnboardingInvite>) => {
    setState((prev) => ({
      ...prev,
      onboardingInvites: prev.onboardingInvites.map((inv) =>
        inv.token === token ? { ...inv, ...patch } : inv
      ),
      auditLog: appendAudit(prev.auditLog, 'onboarding.update', token, `Updated invite ${token}`),
    }));
  };

  const deleteOnboardingInvite = (token: string) => {
    setState((prev) => ({
      ...prev,
      onboardingInvites: prev.onboardingInvites.filter((inv) => inv.token !== token),
      auditLog: appendAudit(prev.auditLog, 'onboarding.delete', token, `Deleted invite ${token}`),
    }));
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
      auditLog: appendAudit(
        prev.auditLog,
        'onboarding.complete',
        invite.token,
        `Tenant "${tenant.fullName}" signed lease for ${invite.propertyId}`
      ),
    }));

    return { tenant, lease };
  };

  return (
    <AppContext.Provider
      value={{
        state,
        availableMonths,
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
