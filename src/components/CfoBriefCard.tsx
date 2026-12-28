import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CalendarClock,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import type { ClientContract } from '../types';
import { useApp } from '../context/AppContext';
import { formatMoney } from '../utils/currency';
import { getContractNetPayout } from '../utils/contractMath';

interface CfoBriefCardProps {
  contracts?: ClientContract[];
  compact?: boolean;
  onAskGemini?: (prompt: string) => void;
  onOpenWallet?: () => void;
}

function daysBetweenIso(fromIso: string, toIso: string): number {
  if (!/^\d{4}-\d{2}-\d{2}/.test(fromIso) || !/^\d{4}-\d{2}-\d{2}/.test(toIso)) return 0;
  const a = new Date(`${fromIso.slice(0, 10)}T00:00:00Z`).getTime();
  const b = new Date(`${toIso.slice(0, 10)}T00:00:00Z`).getTime();
  return Math.round((b - a) / 86_400_000);
}

export const CfoBriefCard: React.FC<CfoBriefCardProps> = ({
  contracts = [],
  compact = false,
  onAskGemini,
  onOpenWallet,
}) => {
  const { state } = useApp();
  const lang = state.language;
  const fr = lang === 'fr';
  const cur = state.currency;
  const [todayIso] = useState(() => new Date().toISOString().slice(0, 10));
  const thisMonth = todayIso.slice(0, 7);

  const brief = useMemo(() => {
    const txs = state.moneyTransactions ?? [];
    const bills = (state.moneyBills ?? []).filter((b) => b.isActive);
    const extraIncs = state.extraIncomes ?? [];
    const props = state.properties ?? [];
    const signed = contracts.filter((c) => c.status === 'signed');

    // Overdue pending Airbnb payouts (> 5 days)
    let overduePayoutCount = 0;
    let overduePayoutMad = 0;
    let totalPendingMad = 0;
    const profitByProp = new Map<string, { name: string; net: number; exp: number }>();
    for (const p of props) profitByProp.set(p.id, { name: p.name, net: 0, exp: 0 });

    for (const c of signed) {
      const net = getContractNetPayout(c);
      const isPaid = c.payoutStatus === 'paid' || (c.payoutStatus !== 'pending' && c.bookingSource !== 'airbnb');
      const refDate = c.startDate || c.signedAt || todayIso;
      if (!isPaid) {
        totalPendingMad += net;
        if (daysBetweenIso(refDate, todayIso) > 5) {
          overduePayoutCount += 1;
          overduePayoutMad += net;
        }
      }
      if (c.propertyId && profitByProp.has(c.propertyId)) {
        profitByProp.get(c.propertyId)!.net += net;
      }
    }
    for (const inc of extraIncs) {
      if (inc.payoutStatus !== 'paid') {
        totalPendingMad += inc.amountMad || 0;
        if (daysBetweenIso(inc.date, todayIso) > 5) {
          overduePayoutCount += 1;
          overduePayoutMad += inc.amountMad || 0;
        }
      }
      if (inc.propertyId && profitByProp.has(inc.propertyId)) {
        profitByProp.get(inc.propertyId)!.net += inc.amountMad || 0;
      }
    }
    for (const e of state.expenses ?? []) {
      if (e.propertyId && profitByProp.has(e.propertyId)) {
        profitByProp.get(e.propertyId)!.exp += e.amountMad || 0;
      }
    }

    const propList = [...profitByProp.values()]
      .map((p) => ({ ...p, profit: p.net - p.exp }))
      .sort((a, b) => b.profit - a.profit);
    const bestProp = propList[0] ?? null;

    // Top personal spend category this month
    const catTotals = new Map<string, number>();
    for (const tx of txs) {
      if (tx.type !== 'expense' || tx.month !== thisMonth) continue;
      catTotals.set(tx.category, (catTotals.get(tx.category) || 0) + (tx.amountMad || 0));
    }
    const topCatEntry = [...catTotals.entries()].sort((a, b) => b[1] - a[1])[0] || null;

    // Bills due within 7 days (or overdue)
    const urgentBills = bills.filter((b) => daysBetweenIso(todayIso, b.nextDueDate) <= 7);
    const urgentBillsMad = urgentBills.reduce((s, b) => s + (b.amountMad || 0), 0);

    // One sharp actionable move
    let actionMove: string;
    if (overduePayoutCount > 0) {
      actionMove = fr
        ? `Vérifiez vos ${overduePayoutCount} versement(s) Airbnb en attente depuis >5j (${formatMoney(overduePayoutMad, cur, lang)}) et passez-les en « Reçu » dès l’arrivée sur CIH.`
        : `Check your ${overduePayoutCount} pending Airbnb payout(s) older than 5 days (${formatMoney(overduePayoutMad, cur, lang)}) and mark them Paid once landed.`;
    } else if (urgentBills.length > 0) {
      actionMove = fr
        ? `Réservez ${formatMoney(urgentBillsMad, cur, lang)} pour ${urgentBills.length} échéance(s) dans les 7 prochains jours (${urgentBills[0].name}...).`
        : `Set aside ${formatMoney(urgentBillsMad, cur, lang)} for ${urgentBills.length} bill(s) due within 7 days (${urgentBills[0].name}...).`;
    } else if (topCatEntry && topCatEntry[1] > 1000) {
      actionMove = fr
        ? `Votre premier poste de dépense ce mois est « ${topCatEntry[0]} » (${formatMoney(topCatEntry[1], cur, lang)}) — fixez un plafond dans Budgets pour protéger votre cashflow.`
        : `Your top personal spend this month is "${topCatEntry[0]}" (${formatMoney(topCatEntry[1], cur, lang)}) — cap it inside Budgets to protect cashflow.`;
    } else {
      actionMove = fr
        ? 'Votre trésorerie est propre. Transférez l’excédent vers CIH BANK EPARGNE ou vérifiez les week-ends libres dans le Calendrier Marrakech.'
        : 'Cashflow looks clean. Move surplus cash to savings or optimize open peak weekends in the Calendar tab.';
    }

    return {
      bestProp,
      topCatEntry,
      totalPendingMad,
      overduePayoutCount,
      overduePayoutMad,
      urgentBillsCount: urgentBills.length,
      urgentBillsMad,
      actionMove,
    };
  }, [contracts, state.moneyTransactions, state.moneyBills, state.extraIncomes, state.properties, state.expenses, todayIso, thisMonth, cur, lang, fr]);

  const geminiPrompt = fr
    ? 'Fais-moi mon Brief CFO de la semaine complet : rentabilité par logement, versements Airbnb en attente, factures à venir, où je dépense le plus en personnel, et 3 actions concrètes pour gagner ou économiser plus cette semaine.'
    : 'Give me my full Weekly CFO Brief: profit per apartment, pending Airbnb payouts, upcoming bills, top personal spending leaks, and 3 concrete moves to earn or save more this week.';

  return (
    <div className={`mw-cfo-card ${compact ? 'compact' : ''}`}>
      <div className="mw-cfo-head">
        <div className="mw-cfo-badge">
          <Sparkles size={14} />
          <span>{fr ? 'Brief CFO de la semaine' : 'Weekly CFO Brief'}</span>
        </div>
        {onAskGemini && (
          <button
            type="button"
            className="mw-cfo-cta"
            onClick={() => onAskGemini(geminiPrompt)}
          >
            <span>{fr ? 'Analyse Gemini' : 'Ask Gemini'}</span>
            <ArrowRight size={13} />
          </button>
        )}
        {!onAskGemini && onOpenWallet && (
          <button type="button" className="mw-cfo-cta" onClick={onOpenWallet}>
            <span>{fr ? 'Mon Argent' : 'My Wallet'}</span>
            <ArrowRight size={13} />
          </button>
        )}
      </div>

      <div className="mw-cfo-grid">
        <div className="mw-cfo-stat">
          <span className="mw-cfo-lbl">
            <Building2 size={12} /> {fr ? 'Meilleur bien' : 'Top property'}
          </span>
          <strong className="num">
            {brief.bestProp ? formatMoney(brief.bestProp.profit, cur, lang) : '—'}
          </strong>
          <small>{brief.bestProp ? brief.bestProp.name : fr ? 'Aucun logement' : 'No listings'}</small>
        </div>

        <div className="mw-cfo-stat">
          <span className="mw-cfo-lbl">
            <AlertTriangle size={12} /> {fr ? 'Airbnb en attente' : 'Pending payouts'}
          </span>
          <strong className="num" style={{ color: brief.overduePayoutCount > 0 ? '#fbbf24' : '#6ee7b7' }}>
            {formatMoney(brief.totalPendingMad, cur, lang)}
          </strong>
          <small>
            {brief.overduePayoutCount > 0
              ? fr ? `${brief.overduePayoutCount} > 5 jours` : `${brief.overduePayoutCount} > 5 days`
              : fr ? 'Aucun retard' : 'None overdue'}
          </small>
        </div>

        <div className="mw-cfo-stat">
          <span className="mw-cfo-lbl">
            <CalendarClock size={12} /> {fr ? 'Factures ≤ 7j' : 'Bills ≤ 7d'}
          </span>
          <strong className="num" style={{ color: brief.urgentBillsCount > 0 ? '#fda4af' : '#6ee7b7' }}>
            {brief.urgentBillsCount > 0 ? formatMoney(brief.urgentBillsMad, cur, lang) : '0'}
          </strong>
          <small>
            {brief.urgentBillsCount > 0
              ? `${brief.urgentBillsCount} ${fr ? 'à payer' : 'due soon'}`
              : fr ? 'Rien d’urgent' : 'All clear'}
          </small>
        </div>
      </div>

      <div className="mw-cfo-action">
        <TrendingUp size={14} style={{ flexShrink: 0, color: '#34d399' }} />
        <span>{brief.actionMove}</span>
      </div>
    </div>
  );
};
