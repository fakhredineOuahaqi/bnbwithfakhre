import type {
  AppState,
  Currency,
  Language,
  Property,
  ReminderTone,
  RentPayment,
  Tenant,
} from '../types';
import { AVAILABLE_MONTHS } from '../data/seedData';
import { formatMoney, formatMonthLabel, formatShortMonth } from './currency';

export interface MonthFinancialSummary {
  expectedBaseMad: number;
  expectedSyndicMad: number;
  expectedTotalMad: number;
  collectedMad: number;
  outstandingMad: number;
  collectionRate: number;
  occupancyRate: number;
  occupiedCount: number;
  vacantCount: number;
  maintenanceUnitCount: number;
  totalUnits: number;
  operatingExpensesMad: number;
  maintenanceExpensesMad: number;
  totalExpensesMad: number;
  noiMad: number;
  noiMargin: number;
  estimatedAnnualYieldPct: number;
}

export interface CashflowPoint {
  month: string;
  shortLabel: string;
  expectedMad: number;
  collectedMad: number;
  expensesMad: number;
  noiMad: number;
}

export interface PortfolioAlert {
  id: string;
  severity: 'danger' | 'warning' | 'info';
  kind: 'overdue' | 'partial' | 'vacant' | 'maintenance';
  title: string;
  subtitle: string;
  amountMad?: number;
  propertyId: string;
  paymentId?: string;
  tenantId?: string;
}

export function computeMonthSummary(state: AppState, month: string): MonthFinancialSummary {
  const monthPayments = state.payments.filter((p) => p.month === month);
  const expectedBaseMad = monthPayments.reduce((s, p) => s + p.expectedBaseMad, 0);
  const expectedSyndicMad = monthPayments.reduce((s, p) => s + p.expectedSyndicMad, 0);
  const expectedTotalMad = expectedBaseMad + expectedSyndicMad;
  const collectedMad = monthPayments.reduce((s, p) => s + p.paidAmountMad, 0);
  const outstandingMad = Math.max(0, expectedTotalMad - collectedMad);
  const collectionRate = expectedTotalMad > 0 ? (collectedMad / expectedTotalMad) * 100 : 100;

  const totalUnits = state.properties.length;
  const occupiedCount = state.properties.filter((p) => p.status === 'occupied').length;
  const vacantCount = state.properties.filter((p) => p.status === 'vacant').length;
  const maintenanceUnitCount = state.properties.filter((p) => p.status === 'maintenance').length;
  const occupancyRate = totalUnits > 0 ? (occupiedCount / totalUnits) * 100 : 0;

  const monthExpenses = state.expenses.filter((e) => e.month === month);
  const maintenanceExpensesMad = monthExpenses
    .filter((e) => e.category === 'maintenance')
    .reduce((s, e) => s + e.amountMad, 0);
  const operatingExpensesMad = monthExpenses
    .filter((e) => e.category !== 'maintenance')
    .reduce((s, e) => s + e.amountMad, 0);
  const totalExpensesMad = operatingExpensesMad + maintenanceExpensesMad;

  const noiMad = collectedMad - totalExpensesMad;
  const noiMargin = collectedMad > 0 ? (noiMad / collectedMad) * 100 : 0;

  const totalEstimatedValue = state.properties.reduce(
    (s, p) => s + (p.estimatedValueMad ?? p.baseRentMad * 200),
    0
  );
  const annualizedExpectedNoi = Math.max(0, (expectedTotalMad - totalExpensesMad) * 12);
  const estimatedAnnualYieldPct =
    totalEstimatedValue > 0 ? (annualizedExpectedNoi / totalEstimatedValue) * 100 : 0;

  return {
    expectedBaseMad,
    expectedSyndicMad,
    expectedTotalMad,
    collectedMad,
    outstandingMad,
    collectionRate,
    occupancyRate,
    occupiedCount,
    vacantCount,
    maintenanceUnitCount,
    totalUnits,
    operatingExpensesMad,
    maintenanceExpensesMad,
    totalExpensesMad,
    noiMad,
    noiMargin,
    estimatedAnnualYieldPct,
  };
}

export function getAllMonths(state: AppState): string[] {
  const set = new Set<string>([...AVAILABLE_MONTHS, ...(state.customMonths ?? [])]);
  return Array.from(set).sort();
}

export function computeCashflowSeries(state: AppState): CashflowPoint[] {
  return getAllMonths(state).slice(-6).map((month) => {
    const mPayments = state.payments.filter((p) => p.month === month);
    const mExpenses = state.expenses.filter((e) => e.month === month);
    const expectedMad = mPayments.reduce(
      (s, p) => s + p.expectedBaseMad + p.expectedSyndicMad,
      0
    );
    const collectedMad = mPayments.reduce((s, p) => s + p.paidAmountMad, 0);
    const expensesMad = mExpenses.reduce((s, e) => s + e.amountMad, 0);
    return {
      month,
      shortLabel: formatShortMonth(month, state.language),
      expectedMad,
      collectedMad,
      expensesMad,
      noiMad: collectedMad - expensesMad,
    };
  });
}

export function computeUnitMonthMetrics(
  state: AppState,
  propertyId: string,
  month: string
) {
  const payment = state.payments.find(
    (p) => p.propertyId === propertyId && p.month === month
  );
  const unitExpenses = state.expenses.filter(
    (e) => e.propertyId === propertyId && e.month === month
  );
  const totalExpensesMad = unitExpenses.reduce((s, e) => s + e.amountMad, 0);
  const maintenanceMad = unitExpenses
    .filter((e) => e.category === 'maintenance')
    .reduce((s, e) => s + e.amountMad, 0);
  const collectedMad = payment?.paidAmountMad ?? 0;
  const expectedMad = payment ? payment.expectedBaseMad + payment.expectedSyndicMad : 0;
  return {
    expectedMad,
    collectedMad,
    totalExpensesMad,
    maintenanceMad,
    netMad: collectedMad - totalExpensesMad,
  };
}

export function computeAlerts(state: AppState, month: string): PortfolioAlert[] {
  const alerts: PortfolioAlert[] = [];
  const lang = state.language;

  const monthPayments = state.payments.filter((p) => p.month === month);
  for (const payment of monthPayments) {
    const property = state.properties.find((p) => p.id === payment.propertyId);
    const tenant = state.tenants.find((t) => t.id === payment.tenantId);
    if (!property || !tenant) continue;
    const due = payment.expectedBaseMad + payment.expectedSyndicMad - payment.paidAmountMad;

    if (payment.status === 'overdue' && due > 0) {
      alerts.push({
        id: `alert-${payment.id}`,
        severity: 'danger',
        kind: 'overdue',
        title:
          lang === 'fr'
            ? `Loyer en retard — ${property.name}`
            : `Overdue rent — ${property.name}`,
        subtitle:
          lang === 'fr'
            ? `${tenant.fullName} · Solde dû`
            : `${tenant.fullName} · Balance due`,
        amountMad: due,
        propertyId: property.id,
        paymentId: payment.id,
        tenantId: tenant.id,
      });
    } else if (payment.status === 'partial' && due > 0) {
      alerts.push({
        id: `alert-${payment.id}`,
        severity: 'warning',
        kind: 'partial',
        title:
          lang === 'fr'
            ? `Paiement partiel — ${property.name}`
            : `Partial payment — ${property.name}`,
        subtitle:
          lang === 'fr'
            ? `${tenant.fullName} · Reste à encaisser`
            : `${tenant.fullName} · Remaining balance`,
        amountMad: due,
        propertyId: property.id,
        paymentId: payment.id,
        tenantId: tenant.id,
      });
    }
  }

  for (const prop of state.properties) {
    if (prop.status === 'vacant') {
      alerts.push({
        id: `alert-vacant-${prop.id}`,
        severity: 'info',
        kind: 'vacant',
        title:
          lang === 'fr'
            ? `Bien vacant — ${prop.name}`
            : `Vacant unit — ${prop.name}`,
        subtitle: `${prop.city}, ${prop.neighborhood} · ${prop.surfaceSqm} m²`,
        amountMad: prop.baseRentMad + prop.syndicMad,
        propertyId: prop.id,
      });
    }
  }

  for (const ticket of state.maintenance) {
    if (ticket.status !== 'resolved' && ticket.priority === 'urgent') {
      const property = state.properties.find((p) => p.id === ticket.propertyId);
      alerts.push({
        id: `alert-mt-${ticket.id}`,
        severity: 'danger',
        kind: 'maintenance',
        title:
          lang === 'fr'
            ? `Maintenance urgente — ${property?.name ?? ''}`
            : `Urgent maintenance — ${property?.name ?? ''}`,
        subtitle: ticket.title,
        amountMad: ticket.costMad > 0 ? ticket.costMad : undefined,
        propertyId: ticket.propertyId,
      });
    }
  }

  return alerts;
}

export function buildWhatsAppReminder(params: {
  language: Language;
  currency: Currency;
  tone: ReminderTone;
  tenant: Tenant;
  property: Property;
  payment: RentPayment;
  landlordName: string;
}): string {
  const { language, currency, tone, tenant, property, payment, landlordName } = params;
  const totalDue = payment.expectedBaseMad + payment.expectedSyndicMad;
  const remaining = Math.max(0, totalDue - payment.paidAmountMad);
  const amountText = formatMoney(remaining, currency, language);
  const monthLabel = formatMonthLabel(payment.month, language);
  const parenMatch = tenant.fullName.match(/\(([^)]+)\)/);
  const contactName = parenMatch ? parenMatch[1].trim() : tenant.fullName;
  const firstName = contactName.split(' ')[0];
  const isPartial = payment.paidAmountMad > 0 && remaining > 0;

  if (language === 'fr') {
    if (tone === 'friendly') {
      return `Bonjour ${firstName}, j’espère que vous allez bien ! 😊\n\nPetit rappel amical concernant ${
        isPartial ? 'le solde du loyer' : 'le loyer'
      } de ${monthLabel} pour « ${property.name} », d’un montant de ${amountText} (charges de syndic incluses).\n\nPourriez-vous me confirmer dès que le règlement est effectué afin que je vous envoie votre quittance de loyer ?\n\nMerci beaucoup et excellente journée,\n${landlordName}`;
    }
    if (tone === 'professional') {
      return `Bonjour ${tenant.fullName},\n\nSauf erreur de notre part, nous n’avons pas encore enregistré ${
        isPartial ? 'le solde restant' : 'le règlement'
      } du loyer de ${monthLabel} relatif au bien « ${property.name} » (${property.city}), soit un montant de ${amountText}.\n\nNous vous remercions de bien vouloir procéder au règlement par virement bancaire et de nous transmettre le justificatif afin d’éditer votre quittance de loyer.\n\nCordialement,\n${landlordName}`;
    }
    return `Bonjour ${tenant.fullName},\n\nNous constatons un retard concernant ${
      isPartial ? 'le solde du loyer' : 'le loyer'
    } de ${monthLabel} pour « ${property.name} » (montant dû : ${amountText}), dont l’échéance est dépassée.\n\nMerci de régulariser la situation sous 48 heures et de nous faire parvenir l’avis de virement ou convenir d’un règlement immédiat.\n\nCordialement,\n${landlordName}`;
  }

  // English templates
  if (tone === 'friendly') {
    return `Hello ${firstName}, hope you're doing well! 😊\n\nJust a friendly reminder regarding ${
      isPartial ? 'the remaining rent balance' : 'the rent'
    } for ${monthLabel} at "${property.name}" (${amountText}, including syndic fees).\n\nCould you let me know once the transfer is sent so I can issue your rent receipt (quittance)?\n\nMany thanks,\n${landlordName}`;
  }
  if (tone === 'professional') {
    return `Dear ${tenant.fullName},\n\nOur records show ${
      isPartial ? 'an unpaid balance' : 'an outstanding rent payment'
    } for ${monthLabel} for "${property.name}" (${property.city}) totaling ${amountText}.\n\nPlease arrange payment at your earliest convenience and share the transfer confirmation so we can promptly send your official rent receipt.\n\nBest regards,\n${landlordName}`;
  }
  return `Dear ${tenant.fullName},\n\nThis is a formal notice that ${
    isPartial ? 'the remaining rent balance' : 'the rent'
  } for ${monthLabel} at "${property.name}" (${amountText}) is now past due.\n\nKindly settle the outstanding amount within 48 hours and send proof of payment.\n\nRegards,\n${landlordName}`;
}

export function buildWhatsAppUrl(phone: string, message: string): string {
  const digits = phone.replace(/[^0-9]/g, '');
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

export interface AssistantReply {
  answer: string;
  highlights?: { label: string; value: string; tone?: 'positive' | 'warning' | 'danger' }[];
  actionTab?: 'financials' | 'properties' | 'tenants' | 'maintenance';
  actionLabel?: string;
}

export function answerPortfolioQuestion(
  question: string,
  state: AppState
): AssistantReply {
  const q = question.toLowerCase();
  const lang = state.language;
  const cur = state.currency;
  const month = state.selectedMonth;
  const summary = computeMonthSummary(state, month);
  const monthLabel = formatMonthLabel(month, lang);

  // 1. Overdue / unpaid / late / retard / impayé / whatsapp reminder
  if (
    q.includes('retard') ||
    q.includes('impay') ||
    q.includes('overdue') ||
    q.includes('late') ||
    q.includes('unpaid') ||
    q.includes('attente') ||
    q.includes('pending') ||
    q.includes('whatsapp') ||
    q.includes('relance') ||
    q.includes('remind')
  ) {
    const unpaid = state.payments.filter(
      (p) => p.month === month && p.status !== 'paid'
    );
    if (unpaid.length === 0) {
      return {
        answer:
          lang === 'fr'
            ? `Excellente nouvelle : tous les loyers de ${monthLabel} sont intégralement encaissés (${formatMoney(summary.collectedMad, cur, lang)}). Aucun retard détecté.`
            : `Great news: all rents for ${monthLabel} are fully collected (${formatMoney(summary.collectedMad, cur, lang)}). No overdue tenants.`,
        highlights: [
          {
            label: lang === 'fr' ? 'Recouvrement' : 'Collection rate',
            value: '100%',
            tone: 'positive',
          },
        ],
      };
    }

    const lines = unpaid.map((p) => {
      const prop = state.properties.find((x) => x.id === p.propertyId);
      const ten = state.tenants.find((x) => x.id === p.tenantId);
      const due = p.expectedBaseMad + p.expectedSyndicMad - p.paidAmountMad;
      const statusText =
        p.status === 'overdue'
          ? lang === 'fr'
            ? 'En retard'
            : 'Overdue'
          : p.status === 'partial'
            ? lang === 'fr'
              ? 'Partiel'
              : 'Partial'
            : lang === 'fr'
              ? 'En attente'
              : 'Pending';
      return `• ${ten?.fullName ?? 'Locataire'} (${prop?.name ?? ''}) — ${statusText} : ${formatMoney(due, cur, lang)}`;
    });

    return {
      answer:
        lang === 'fr'
          ? `Pour ${monthLabel}, ${unpaid.length} loyer(s) restent à encaisser pour un solde total de ${formatMoney(summary.outstandingMad, cur, lang)} :\n\n${lines.join('\n')}\n\nVous pouvez envoyer une relance WhatsApp courtoise en un clic depuis le panneau ci-contre.`
          : `For ${monthLabel}, ${unpaid.length} rent payment(s) remain unpaid totaling ${formatMoney(summary.outstandingMad, cur, lang)}:\n\n${lines.join('\n')}\n\nYou can send a polite WhatsApp reminder in one click using the reminder cards.`,
      highlights: [
        {
          label: lang === 'fr' ? 'Reste à encaisser' : 'Outstanding',
          value: formatMoney(summary.outstandingMad, cur, lang),
          tone: 'danger',
        },
        {
          label: lang === 'fr' ? 'Taux de recouvrement' : 'Collection rate',
          value: `${summary.collectionRate.toFixed(0)}%`,
          tone: 'warning',
        },
      ],
      actionTab: 'financials',
      actionLabel: lang === 'fr' ? 'Voir le suivi des loyers' : 'Open Rent Ledger',
    };
  }

  // 2. Vacant / available / libre
  if (
    q.includes('vacant') ||
    q.includes('libre') ||
    q.includes('disponible') ||
    q.includes('empty') ||
    q.includes('available') ||
    q.includes('occupation') ||
    q.includes('occupancy')
  ) {
    const nonOccupied = state.properties.filter((p) => p.status !== 'occupied');
    const potentialLost = nonOccupied.reduce(
      (s, p) => s + p.baseRentMad + p.syndicMad,
      0
    );
    const lines = nonOccupied.map(
      (p) =>
        `• ${p.name} (${p.city}, ${p.neighborhood}) — ${
          p.status === 'vacant'
            ? lang === 'fr'
              ? 'Vacant'
              : 'Vacant'
            : lang === 'fr'
              ? 'En travaux'
              : 'In maintenance'
        } · ${formatMoney(p.baseRentMad + p.syndicMad, cur, lang)}/mois`
    );

    return {
      answer:
        nonOccupied.length === 0
          ? lang === 'fr'
            ? `Votre portefeuille affiche 100% d’occupation (${summary.totalUnits}/${summary.totalUnits} biens loués).`
            : `Your portfolio is at 100% occupancy (${summary.totalUnits}/${summary.totalUnits} units leased).`
          : lang === 'fr'
            ? `Votre taux d’occupation est de ${summary.occupancyRate.toFixed(0)}% (${summary.occupiedCount}/${summary.totalUnits} biens loués). Voici les biens non occupés :\n\n${lines.join('\n')}\n\nPotentiel locatif mensuel à activer : ${formatMoney(potentialLost, cur, lang)}.`
            : `Your occupancy rate is ${summary.occupancyRate.toFixed(0)}% (${summary.occupiedCount}/${summary.totalUnits} leased). Non-occupied units:\n\n${lines.join('\n')}\n\nMonthly rental potential: ${formatMoney(potentialLost, cur, lang)}.`,
      highlights: [
        {
          label: lang === 'fr' ? 'Occupation' : 'Occupancy',
          value: `${summary.occupancyRate.toFixed(0)}%`,
          tone: summary.occupancyRate >= 80 ? 'positive' : 'warning',
        },
        {
          label: lang === 'fr' ? 'Potentiel mensuel' : 'Monthly upside',
          value: formatMoney(potentialLost, cur, lang),
          tone: 'warning',
        },
      ],
      actionTab: 'properties',
      actionLabel: lang === 'fr' ? 'Voir le patrimoine' : 'Open Portfolio',
    };
  }

  // 3. Maintenance / repairs / travaux / technicien
  if (
    q.includes('maint') ||
    q.includes('répar') ||
    q.includes('repar') ||
    q.includes('travaux') ||
    q.includes('panne') ||
    q.includes('fuite') ||
    q.includes('ticket') ||
    q.includes('repair')
  ) {
    const active = state.maintenance.filter((m) => m.status !== 'resolved');
    const totalCost = state.maintenance.reduce((s, m) => s + m.costMad, 0);
    const lines = active.map((m) => {
      const prop = state.properties.find((p) => p.id === m.propertyId);
      return `• [${m.priority.toUpperCase()}] ${m.title} — ${prop?.name ?? ''} (${
        m.costMad > 0 ? formatMoney(m.costMad, cur, lang) : lang === 'fr' ? 'Devis en attente' : 'Quote pending'
      })`;
    });
    return {
      answer:
        lang === 'fr'
          ? `Vous avez ${active.length} intervention(s) ouverte(s) ou en cours :\n\n${
              lines.length > 0 ? lines.join('\n') : 'Aucune intervention ouverte.'
            }\n\nLes coûts de maintenance engagés (${formatMoney(totalCost, cur, lang)} au total) sont automatiquement déduits de votre revenu net.`
          : `You have ${active.length} open or in-progress maintenance ticket(s):\n\n${
              lines.length > 0 ? lines.join('\n') : 'No open tickets.'
            }\n\nLogged technician costs (${formatMoney(totalCost, cur, lang)} total) are automatically reflected in your unit profitability.`,
      highlights: [
        {
          label: lang === 'fr' ? 'Tickets actifs' : 'Active tickets',
          value: String(active.length),
          tone: active.some((m) => m.priority === 'urgent') ? 'danger' : 'warning',
        },
        {
          label: lang === 'fr' ? 'Coût maintenance' : 'Maintenance cost',
          value: formatMoney(summary.maintenanceExpensesMad, cur, lang),
          tone: 'warning',
        },
      ],
      actionTab: 'maintenance',
      actionLabel: lang === 'fr' ? 'Gérer la maintenance' : 'Open Maintenance',
    };
  }

  // 4. Net return / NOI / profitability / cashflow / rendement / rentabilité / summary
  return {
    answer:
      lang === 'fr'
        ? `Synthèse financière de votre portefeuille pour ${monthLabel} :\n\n• Loyers attendus (CC) : ${formatMoney(summary.expectedTotalMad, cur, lang)}\n• Loyers réellement encaissés : ${formatMoney(summary.collectedMad, cur, lang)} (${summary.collectionRate.toFixed(0)}%)\n• Charges d’exploitation & maintenance : ${formatMoney(summary.totalExpensesMad, cur, lang)} (dont ${formatMoney(summary.maintenanceExpensesMad, cur, lang)} de maintenance)\n• Revenu Net d’Exploitation (NOI) : ${formatMoney(summary.noiMad, cur, lang)} (marge nette de ${summary.noiMargin.toFixed(1)}%)\n• Rendement net annualisé estimé : ~${summary.estimatedAnnualYieldPct.toFixed(1)}% sur la valeur estimée du patrimoine.`
        : `Portfolio financial snapshot for ${monthLabel}:\n\n• Expected monthly rent (incl. syndic): ${formatMoney(summary.expectedTotalMad, cur, lang)}\n• Actually collected: ${formatMoney(summary.collectedMad, cur, lang)} (${summary.collectionRate.toFixed(0)}%)\n• Operating & maintenance expenses: ${formatMoney(summary.totalExpensesMad, cur, lang)} (incl. ${formatMoney(summary.maintenanceExpensesMad, cur, lang)} maintenance)\n• Net Operating Income (NOI): ${formatMoney(summary.noiMad, cur, lang)} (${summary.noiMargin.toFixed(1)}% net margin)\n• Estimated annualized net yield: ~${summary.estimatedAnnualYieldPct.toFixed(1)}%.`,
    highlights: [
      {
        label: lang === 'fr' ? 'Revenu Net (NOI)' : 'Net Operating Income',
        value: formatMoney(summary.noiMad, cur, lang),
        tone: 'positive',
      },
      {
        label: lang === 'fr' ? 'Rendement net est.' : 'Est. net yield',
        value: `${summary.estimatedAnnualYieldPct.toFixed(1)}%`,
        tone: 'positive',
      },
      {
        label: lang === 'fr' ? 'Reste à percevoir' : 'Outstanding',
        value: formatMoney(summary.outstandingMad, cur, lang),
        tone: summary.outstandingMad > 0 ? 'warning' : 'positive',
      },
    ],
    actionTab: 'financials',
    actionLabel: lang === 'fr' ? 'Explorer les finances' : 'View Financials',
  };
}
