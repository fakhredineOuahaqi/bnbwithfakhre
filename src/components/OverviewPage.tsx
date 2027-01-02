import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Home,
  MessageCircle,
  Sparkles,
  TrendingUp,
  UserPlus,
  Wallet,
  Wrench,
} from 'lucide-react';
import type { NavTab, Property, RentPayment, Tenant } from '../types';
import { useApp } from '../context/AppContext';
import { getTranslations, tr } from '../utils/i18n';
import {
  computeAlerts,
  computeCashflowSeries,
  computeMonthSummary,
} from '../utils/metrics';
import {
  formatCompactMoney,
  formatDate,
  formatMoney,
  formatMonthLabel,
} from '../utils/currency';
import { WhatsAppModal } from './WhatsAppModal';

interface OverviewPageProps {
  onNavigate: (tab: NavTab) => void;
  onStartOnboardingForProperty: (propertyId: string) => void;
}

export const OverviewPage: React.FC<OverviewPageProps> = ({
  onNavigate,
  onStartOnboardingForProperty,
}) => {
  const { state } = useApp();
  const t = getTranslations(state.language);
  const lang = state.language;
  const tx = (f: string, e: string, a: string) => tr(lang, f, e, a);
  const cur = state.currency;

  const summary = useMemo(
    () => computeMonthSummary(state, state.selectedMonth),
    [state]
  );
  const cashflow = useMemo(() => computeCashflowSeries(state), [state]);
  const alerts = useMemo(
    () => computeAlerts(state, state.selectedMonth),
    [state]
  );

  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [waTarget, setWaTarget] = useState<{
    payment: RentPayment;
    property: Property;
    tenant: Tenant;
  } | null>(null);

  // Portfolio breakdown by city
  const cityBreakdown = useMemo(() => {
    const map = new Map<
      string,
      { city: string; units: number; occupied: number; monthlyRentMad: number }
    >();
    for (const p of state.properties) {
      const existing = map.get(p.city) ?? {
        city: p.city,
        units: 0,
        occupied: 0,
        monthlyRentMad: 0,
      };
      existing.units += 1;
      if (p.status === 'occupied') existing.occupied += 1;
      existing.monthlyRentMad += p.baseRentMad + p.syndicMad;
      map.set(p.city, existing);
    }
    return Array.from(map.values()).sort(
      (a, b) => b.monthlyRentMad - a.monthlyRentMad
    );
  }, [state.properties]);

  // Recent payments in selected month
  const recentPayments = useMemo(() => {
    return state.payments
      .filter((p) => p.month === state.selectedMonth)
      .sort((a, b) => {
        const order = { overdue: 0, partial: 1, pending: 2, paid: 3 };
        return order[a.status] - order[b.status];
      });
  }, [state.payments, state.selectedMonth]);

  // SVG Chart geometry
  const maxChartVal = Math.max(
    1,
    ...cashflow.map((d) => Math.max(d.expectedMad, d.collectedMad, d.expensesMad))
  );
  const chartHeight = 215;
  const chartWidth = 640;
  const padLeft = 56;
  const padRight = 18;
  const padTop = 18;
  const padBottom = 28;
  const innerW = chartWidth - padLeft - padRight;
  const innerH = chartHeight - padTop - padBottom;

  const yPos = (val: number) => padTop + innerH - (val / (maxChartVal * 1.12)) * innerH;
  const groupW = innerW / cashflow.length;

  const noiLinePath = cashflow
    .map((d, i) => {
      const cx = padLeft + i * groupW + groupW / 2;
      const cy = yPos(Math.max(0, d.noiMad));
      return `${i === 0 ? 'M' : 'L'} ${cx} ${cy}`;
    })
    .join(' ');

  const openWhatsAppForPayment = (paymentId?: string) => {
    if (!paymentId) return;
    const payment = state.payments.find((p) => p.id === paymentId);
    if (!payment) return;
    const property = state.properties.find((p) => p.id === payment.propertyId);
    const tenant = state.tenants.find((x) => x.id === payment.tenantId);
    if (property && tenant) {
      setWaTarget({ payment, property, tenant });
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>{t.overview.title}</h1>
          <p>
            {t.overview.subtitle} ·{' '}
            <strong>{formatMonthLabel(state.selectedMonth, lang)}</strong>
          </p>
        </div>
        <div className="header-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => onNavigate('assistant')}
          >
            <Sparkles size={15} />
            <span>{t.overview.quickAssistant}</span>
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => onNavigate('financials')}
          >
            <Wallet size={15} />
            <span>{t.financials.recordPayment}</span>
          </button>
        </div>
      </div>

      {/* Primary KPI Strip */}
      <section className="kpi-grid" aria-label={tx('Indicateurs financiers clés', 'Key Financial Metrics', 'المؤشرات المالية الرئيسية')}>
        {/* KPI 1: Collected vs Expected */}
        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">{t.overview.collectedVsExpected}</span>
            <span className="kpi-icon accent">
              <Wallet size={16} />
            </span>
          </div>
          <div className="kpi-value num" dir="ltr">
            {formatMoney(summary.collectedMad, cur, lang)}
          </div>
          <div className="progress-track">
            <div
              className={`progress-fill ${summary.collectionRate < 85 ? 'warning' : ''}`}
              style={{ width: `${Math.min(100, summary.collectionRate)}%` }}
            />
          </div>
          <div className="kpi-meta">
            <span>
              {t.overview.expectedLabel}:{' '}
              <strong className="num" dir="ltr">
                {formatMoney(summary.expectedTotalMad, cur, lang)}
              </strong>
            </span>
            <span
              className={`badge ${
                summary.collectionRate >= 90
                  ? 'badge-success'
                  : summary.collectionRate >= 70
                    ? 'badge-warning'
                    : 'badge-danger'
              }`}
              dir="ltr"
            >
              {summary.collectionRate.toFixed(0)}%
            </span>
          </div>
        </div>

        {/* KPI 2: Occupancy Rate */}
        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">{t.overview.occupancyRate}</span>
            <span className="kpi-icon info">
              <Home size={16} />
            </span>
          </div>
          <div className="kpi-value num" dir="ltr">{summary.occupancyRate.toFixed(0)}%</div>
          <div className="progress-track">
            <div
              className="progress-fill"
              style={{ width: `${Math.min(100, summary.occupancyRate)}%` }}
            />
          </div>
          <div className="kpi-meta">
            <span>
              {summary.occupiedCount} {t.overview.occupiedOf} {summary.totalUnits}{' '}
              {t.common.units}
            </span>
            <span>
              {summary.vacantCount}{' '}
              {tx('vacant', 'vacant', 'شاغر')}
            </span>
          </div>
        </div>

        {/* KPI 3: Operating Expenses & Maintenance */}
        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">{t.overview.operatingExpenses}</span>
            <span className="kpi-icon warning">
              <Wrench size={16} />
            </span>
          </div>
          <div className="kpi-value num" dir="ltr">
            {formatMoney(summary.totalExpensesMad, cur, lang)}
          </div>
          <div className="kpi-meta" style={{ marginTop: 'auto' }}>
            <span>
              {t.overview.includesMaintenance}:{' '}
              <strong className="num" dir="ltr">
                {formatMoney(summary.maintenanceExpensesMad, cur, lang)}
              </strong>
            </span>
          </div>
        </div>

        {/* KPI 4: Net Operating Income (NOI) */}
        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">{t.overview.netOperatingIncome}</span>
            <span className="kpi-icon accent">
              <TrendingUp size={16} />
            </span>
          </div>
          <div className="kpi-value num" dir="ltr" style={{ color: 'var(--accent)' }}>
            {formatMoney(summary.noiMad, cur, lang)}
          </div>
          <div className="kpi-meta" style={{ marginTop: 'auto' }}>
            <span>
              {t.overview.noiMargin}:{' '}
              <strong className="num" dir="ltr">{summary.noiMargin.toFixed(1)}%</strong>
            </span>
            <span className="badge badge-success num" dir="ltr">
              ~{summary.estimatedAnnualYieldPct.toFixed(1)}% / {tx('an', 'yr', 'سنة')}
            </span>
          </div>
        </div>
      </section>

      {/* Cashflow Trends + Smart Alerts */}
      <div className="overview-grid">
        {/* Cashflow Chart Card */}
        <section className="card card-pad" style={{ display: 'flex', flexDirection: 'column' }}>
          <div className="card-header">
            <div>
              <h2 className="card-title">{t.overview.cashflowTitle}</h2>
              <p className="card-subtitle">{t.overview.cashflowSubtitle}</p>
            </div>
            <div className="chart-legend">
              <span className="legend-item">
                <span className="legend-swatch" style={{ background: 'var(--chart-expected)' }} />
                {t.overview.expectedLabel}
              </span>
              <span className="legend-item">
                <span className="legend-swatch" style={{ background: 'var(--chart-collected)' }} />
                {t.overview.collectedLabel}
              </span>
              <span className="legend-item">
                <span className="legend-swatch" style={{ background: 'var(--chart-expenses)' }} />
                {tx('Dépenses', 'Expenses', 'المصاريف')}
              </span>
              <span className="legend-item">
                <span className="legend-swatch" style={{ background: 'var(--chart-noi)', borderRadius: '50%' }} />
                NOI
              </span>
            </div>
          </div>

          <div className="chart-wrap">
            {hoveredIdx !== null && cashflow[hoveredIdx] && (
              <div className="chart-tooltip">
                <div style={{ fontWeight: 700, marginBottom: 4 }}>
                  {formatMonthLabel(cashflow[hoveredIdx].month, lang)}
                </div>
                <div className="chart-tooltip-row">
                  <span style={{ color: 'var(--text-muted)' }}>{t.overview.expectedLabel}</span>
                  <span className="num" dir="ltr" style={{ fontWeight: 600 }}>
                    {formatMoney(cashflow[hoveredIdx].expectedMad, cur, lang)}
                  </span>
                </div>
                <div className="chart-tooltip-row">
                  <span style={{ color: 'var(--accent)' }}>{t.overview.collectedLabel}</span>
                  <span className="num" dir="ltr" style={{ fontWeight: 600 }}>
                    {formatMoney(cashflow[hoveredIdx].collectedMad, cur, lang)}
                  </span>
                </div>
                <div className="chart-tooltip-row">
                  <span style={{ color: 'var(--warning)' }}>
                    {tx('Dépenses', 'Expenses', 'المصاريف')}
                  </span>
                  <span className="num" dir="ltr" style={{ fontWeight: 600 }}>
                    {formatMoney(cashflow[hoveredIdx].expensesMad, cur, lang)}
                  </span>
                </div>
                <div className="chart-tooltip-row" style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 4, marginTop: 6 }}>
                  <span style={{ fontWeight: 700 }}>NOI</span>
                  <span className="num" dir="ltr" style={{ fontWeight: 700, color: 'var(--info)' }}>
                    {formatMoney(cashflow[hoveredIdx].noiMad, cur, lang)}
                  </span>
                </div>
              </div>
            )}

            <svg
              viewBox={`0 0 ${chartWidth} ${chartHeight}`}
              style={{ width: '100%', height: 'auto', display: 'block', direction: 'ltr' }}
              role="img"
              aria-label={t.overview.cashflowTitle}
            >
              {/* Horizontal gridlines */}
              {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                const val = maxChartVal * 1.12 * ratio;
                const y = padTop + innerH - innerH * ratio;
                return (
                  <g key={ratio}>
                    <line
                      x1={padLeft}
                      x2={chartWidth - padRight}
                      y1={y}
                      y2={y}
                      stroke="var(--border-subtle)"
                      strokeDasharray={ratio === 0 ? undefined : '3 3'}
                    />
                    <text
                      x={padLeft - 8}
                      y={y + 4}
                      textAnchor="end"
                      fontSize="10.5"
                      fill="var(--text-muted)"
                    >
                      {formatCompactMoney(val, cur, lang)}
                    </text>
                  </g>
                );
              })}

              {/* Bars */}
              {cashflow.map((d, i) => {
                const gx = padLeft + i * groupW;
                const barW = Math.min(20, groupW * 0.22);
                const center = gx + groupW / 2;
                const isSelected = d.month === state.selectedMonth;

                const expH = padTop + innerH - yPos(d.expectedMad);
                const colH = padTop + innerH - yPos(d.collectedMad);
                const costH = padTop + innerH - yPos(d.expensesMad);

                return (
                  <g
                    key={d.month}
                    onMouseEnter={() => setHoveredIdx(i)}
                    onMouseLeave={() => setHoveredIdx(null)}
                    style={{ cursor: 'pointer' }}
                  >
                    {hoveredIdx === i && (
                      <rect
                        x={gx + 4}
                        y={padTop}
                        width={groupW - 8}
                        height={innerH}
                        rx={8}
                        fill="var(--bg-subtle)"
                        opacity={0.7}
                      />
                    )}
                    {/* Expected Rent Bar */}
                    <rect
                      x={center - barW * 1.55}
                      y={yPos(d.expectedMad)}
                      width={barW}
                      height={Math.max(2, expH)}
                      rx={4}
                      fill="var(--chart-expected)"
                    />
                    {/* Collected Rent Bar */}
                    <rect
                      x={center - barW * 0.45}
                      y={yPos(d.collectedMad)}
                      width={barW}
                      height={Math.max(2, colH)}
                      rx={4}
                      fill="var(--chart-collected)"
                    />
                    {/* Expenses Bar */}
                    <rect
                      x={center + barW * 0.65}
                      y={yPos(d.expensesMad)}
                      width={barW}
                      height={Math.max(2, costH)}
                      rx={4}
                      fill="var(--chart-expenses)"
                    />
                    <text
                      x={center}
                      y={chartHeight - 6}
                      textAnchor="middle"
                      fontSize="11.5"
                      fontWeight={isSelected ? 700 : 500}
                      fill={isSelected ? 'var(--text-primary)' : 'var(--text-muted)'}
                    >
                      {d.shortLabel}
                    </text>
                  </g>
                );
              })}

              {/* Net Operating Income (NOI) Trend Line */}
              <path
                d={noiLinePath}
                fill="none"
                stroke="var(--chart-noi)"
                strokeWidth={2.2}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {cashflow.map((d, i) => {
                const cx = padLeft + i * groupW + groupW / 2;
                const cy = yPos(Math.max(0, d.noiMad));
                return (
                  <circle
                    key={`noi-${d.month}`}
                    cx={cx}
                    cy={cy}
                    r={hoveredIdx === i ? 4.5 : 3}
                    fill="var(--bg-surface)"
                    stroke="var(--chart-noi)"
                    strokeWidth={2}
                  />
                );
              })}
            </svg>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
              gap: 12,
              marginTop: 'auto',
              paddingTop: 16,
              borderTop: '1px solid var(--border-subtle)',
            }}
          >
            <div>
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                {tx('Encaissé (6 mois)', '6-Mo Collected', 'المحصَّل (6 أشهر)')}
              </div>
              <div className="num" dir="ltr" style={{ fontSize: 15, fontWeight: 700, marginTop: 2 }}>
                {formatMoney(
                  cashflow.reduce((s, c) => s + c.collectedMad, 0),
                  cur,
                  lang
                )}
              </div>
            </div>
            <div>
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                {tx('Dépenses (6 mois)', '6-Mo Expenses', 'المصاريف (6 أشهر)')}
              </div>
              <div className="num" dir="ltr" style={{ fontSize: 15, fontWeight: 700, marginTop: 2, color: 'var(--warning)' }}>
                {formatMoney(
                  cashflow.reduce((s, c) => s + c.expensesMad, 0),
                  cur,
                  lang
                )}
              </div>
            </div>
            <div>
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                {tx('NOI cumulé (6 mois)', '6-Mo Net Income', 'صافي الدخل (6 أشهر)')}
              </div>
              <div className="num" dir="ltr" style={{ fontSize: 15, fontWeight: 700, marginTop: 2, color: 'var(--accent)' }}>
                {formatMoney(
                  cashflow.reduce((s, c) => s + c.noiMad, 0),
                  cur,
                  lang
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Smart Alerts Card */}
        <section className="card card-pad">
          <div className="card-header">
            <div>
              <h2 className="card-title">{t.overview.alertsTitle}</h2>
              <p className="card-subtitle">
                {alerts.length}{' '}
                {tx('point(s) d’attention', 'action item(s)', 'تنبيه')}
              </p>
            </div>
            <AlertTriangle size={17} color="var(--warning)" />
          </div>

          {alerts.length === 0 ? (
            <div style={{ padding: '28px 12px', textAlign: 'center', color: 'var(--text-muted)' }}>
              <CheckCircle2 size={28} color="var(--success)" style={{ marginBottom: 8 }} />
              <div>{t.overview.alertsEmpty}</div>
            </div>
          ) : (
            <div className="alert-list">
              {alerts.map((alert) => (
                <div key={alert.id} className="alert-row">
                  <div className="alert-row-left">
                    <span className={`alert-indicator ${alert.severity}`} />
                    <div>
                      <div className="alert-title">{alert.title}</div>
                      <div className="alert-sub">
                        {alert.subtitle}
                        {alert.amountMad !== undefined && (
                          <>
                            {' · '}
                            <strong className="num" dir="ltr" style={{ color: 'var(--text-primary)' }}>
                              {formatMoney(alert.amountMad, cur, lang)}
                            </strong>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {(alert.kind === 'overdue' || alert.kind === 'partial') && (
                    <button
                      type="button"
                      className="btn btn-whatsapp btn-sm"
                      onClick={() => openWhatsAppForPayment(alert.paymentId)}
                    >
                      <MessageCircle size={13} />
                      <span>{t.overview.remindWhatsApp}</span>
                    </button>
                  )}

                  {alert.kind === 'vacant' && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => onStartOnboardingForProperty(alert.propertyId)}
                    >
                      <UserPlus size={13} />
                      <span>{t.overview.onboardTenant}</span>
                    </button>
                  )}

                  {alert.kind === 'maintenance' && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => onNavigate('maintenance')}
                    >
                      <ArrowUpRight size={13} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Bottom Row: Portfolio by City + Monthly Rent Status */}
      <div className="overview-bottom-grid">
        {/* City Breakdown */}
        <section className="card card-pad">
          <div className="card-header">
            <div>
              <h2 className="card-title">{t.overview.portfolioMixTitle}</h2>
              <p className="card-subtitle">
                {state.properties.length} {t.common.units} ·{' '}
                {tx('Maroc', 'Morocco', 'المغرب')}
              </p>
            </div>
            <Building2 size={17} color="var(--text-muted)" />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {cityBreakdown.map((item) => {
              const totalPortfolioRent = cityBreakdown.reduce(
                (s, c) => s + c.monthlyRentMad,
                0
              );
              const share =
                totalPortfolioRent > 0
                  ? (item.monthlyRentMad / totalPortfolioRent) * 100
                  : 0;
              return (
                <div key={item.city}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'baseline',
                      marginBottom: 5,
                    }}
                  >
                    <div>
                      <strong style={{ fontSize: 13.5 }}>{item.city}</strong>
                      <span style={{ fontSize: 12, color: 'var(--text-muted)', marginInlineStart: 8 }}>
                        <span dir="ltr">{`${item.occupied}/${item.units}`}</span>{' '}
                        {tx('loués', 'leased', 'مؤجَّر')}
                      </span>
                    </div>
                    <span className="num" dir="ltr" style={{ fontWeight: 600, fontSize: 13 }}>
                      {formatMoney(item.monthlyRentMad, cur, lang)}
                    </span>
                  </div>
                  <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${share}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Monthly Rent Collections Snapshot */}
        <section className="card card-pad">
          <div className="card-header">
            <div>
              <h2 className="card-title">{t.overview.recentPaymentsTitle}</h2>
              <p className="card-subtitle">
                {formatMonthLabel(state.selectedMonth, lang)}
              </p>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => onNavigate('financials')}
            >
              <span>{t.common.view}</span>
              <ArrowUpRight size={14} />
            </button>
          </div>

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t.common.unit}</th>
                  <th>{t.common.status}</th>
                  <th className="text-right">{t.financials.paidAmount}</th>
                  <th className="text-right">{t.common.date}</th>
                </tr>
              </thead>
              <tbody>
                {recentPayments.map((pay) => {
                  const prop = state.properties.find((p) => p.id === pay.propertyId);
                  const ten = state.tenants.find((x) => x.id === pay.tenantId);
                  const expected = pay.expectedBaseMad + pay.expectedSyndicMad;
                  const badgeClass =
                    pay.status === 'paid'
                      ? 'badge-success'
                      : pay.status === 'partial'
                        ? 'badge-warning'
                        : pay.status === 'overdue'
                          ? 'badge-danger'
                          : 'badge-info';
                  return (
                    <tr key={pay.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{prop?.name}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          {ten?.fullName}
                        </div>
                      </td>
                      <td>
                        <span className={`badge ${badgeClass}`}>
                          <span className="status-dot" />
                          {t.paymentStatus[pay.status]}
                        </span>
                      </td>
                      <td className="text-right num">
                        <div dir="ltr" style={{ fontWeight: 600 }}>
                          {formatMoney(pay.paidAmountMad, cur, lang)}
                        </div>
                        <div dir="ltr" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                          / {formatMoney(expected, cur, lang)}
                        </div>
                      </td>
                      <td className="text-right" style={{ color: 'var(--text-muted)', fontSize: 12.5 }}>
                        {formatDate(pay.paidDate, lang)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {waTarget && (
        <WhatsAppModal
          payment={waTarget.payment}
          property={waTarget.property}
          tenant={waTarget.tenant}
          onClose={() => setWaTarget(null)}
        />
      )}
    </div>
  );
};
