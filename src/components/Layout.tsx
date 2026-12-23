import React from 'react';
import {
  Building2,
  CreditCard,
  LayoutDashboard,
  Moon,
  RotateCcw,
  Sparkles,
  Sun,
  Users,
  Wrench,
} from 'lucide-react';
import type { Currency, NavTab } from '../types';
import { useApp } from '../context/AppContext';
import { getTranslations } from '../utils/i18n';
import { AVAILABLE_MONTHS } from '../data/seedData';
import { CURRENCY_META, formatMonthLabel } from '../utils/currency';

interface LayoutProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  children: React.ReactNode;
}

export const Layout: React.FC<LayoutProps> = ({
  activeTab,
  onSelectTab,
  children,
}) => {
  const {
    state,
    setLanguage,
    setCurrency,
    toggleTheme,
    setSelectedMonth,
    resetDemoData,
  } = useApp();

  const t = getTranslations(state.language);

  const overdueOrPendingCount = state.payments.filter(
    (p) => p.month === state.selectedMonth && (p.status === 'overdue' || p.status === 'partial')
  ).length;

  const openMaintenanceCount = state.maintenance.filter(
    (m) => m.status !== 'resolved'
  ).length;

  const navItems: {
    id: NavTab;
    label: string;
    icon: React.ReactNode;
    badge?: number;
    badgeNeutral?: boolean;
  }[] = [
    {
      id: 'overview',
      label: t.nav.overview,
      icon: <LayoutDashboard size={17} />,
    },
    {
      id: 'properties',
      label: t.nav.properties,
      icon: <Building2 size={17} />,
      badge: state.properties.length,
      badgeNeutral: true,
    },
    {
      id: 'tenants',
      label: t.nav.tenants,
      icon: <Users size={17} />,
    },
    {
      id: 'financials',
      label: t.nav.financials,
      icon: <CreditCard size={17} />,
      badge: overdueOrPendingCount > 0 ? overdueOrPendingCount : undefined,
    },
    {
      id: 'maintenance',
      label: t.nav.maintenance,
      icon: <Wrench size={17} />,
      badge: openMaintenanceCount > 0 ? openMaintenanceCount : undefined,
      badgeNeutral: true,
    },
    {
      id: 'assistant',
      label: t.nav.assistant,
      icon: <Sparkles size={17} />,
    },
  ];

  const initials = state.landlord.name
    .split(' ')
    .map((s) => s[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="app-shell">
      {/* Desktop Sidebar */}
      <aside className="sidebar" aria-label="Main navigation">
        <div className="sidebar-brand">
          <div className="brand-mark">M</div>
          <div>
            <div className="brand-title">Menzil</div>
            <div className="brand-sub">{t.brandSubtitle}</div>
          </div>
        </div>

        <nav className="sidebar-nav">
          {navItems.map((item) => (
            <button
              key={item.id}
              id={`nav-${item.id}`}
              type="button"
              className={`nav-item ${activeTab === item.id ? 'active' : ''}`}
              onClick={() => onSelectTab(item.id)}
            >
              <span className="nav-item-left">
                {item.icon}
                <span>{item.label}</span>
              </span>
              {item.badge !== undefined && (
                <span className={`nav-badge ${item.badgeNeutral ? 'neutral' : ''}`}>
                  {item.badge}
                </span>
              )}
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="landlord-card">
            <div className="landlord-avatar">{initials}</div>
            <div style={{ minWidth: 0 }}>
              <div className="landlord-name" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {state.landlord.name}
              </div>
              <div className="landlord-city">
                {state.landlord.city} · {state.properties.length} {t.common.units}
              </div>
            </div>
          </div>

          <button
            type="button"
            id="btn-reset-demo"
            className="btn btn-ghost btn-sm"
            style={{ justifyContent: 'flex-start', width: '100%' }}
            onClick={resetDemoData}
          >
            <RotateCcw size={13} />
            <span>{t.common.resetDemo}</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <div className="mobile-brand">
              <div className="brand-mark" style={{ width: 28, height: 28, fontSize: 13 }}>
                M
              </div>
              <span>Menzil</span>
            </div>

            <select
              id="month-selector"
              aria-label={t.common.month}
              className="control-select"
              value={state.selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
            >
              {[...AVAILABLE_MONTHS].reverse().map((m) => (
                <option key={m} value={m}>
                  {formatMonthLabel(m, state.language)}
                </option>
              ))}
            </select>
          </div>

          <div className="topbar-controls">
            {/* Currency Switcher */}
            <select
              id="currency-selector"
              aria-label="Currency"
              className="control-select mono"
              value={state.currency}
              onChange={(e) => setCurrency(e.target.value as Currency)}
            >
              {(Object.keys(CURRENCY_META) as Currency[]).map((code) => (
                <option key={code} value={code}>
                  {CURRENCY_META[code].label}
                </option>
              ))}
            </select>

            {/* FR / EN Toggle */}
            <div className="segmented" role="group" aria-label="Language">
              <button
                id="lang-fr"
                type="button"
                className={state.language === 'fr' ? 'active' : ''}
                onClick={() => setLanguage('fr')}
              >
                FR
              </button>
              <button
                id="lang-en"
                type="button"
                className={state.language === 'en' ? 'active' : ''}
                onClick={() => setLanguage('en')}
              >
                EN
              </button>
            </div>

            {/* Light / Dark Toggle */}
            <button
              id="theme-toggle"
              type="button"
              className="icon-btn"
              onClick={toggleTheme}
              title={state.theme === 'light' ? t.common.darkMode : t.common.lightMode}
              aria-label={state.theme === 'light' ? t.common.darkMode : t.common.lightMode}
            >
              {state.theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
            </button>
          </div>
        </header>

        <main className="page-content">{children}</main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`mobile-nav-btn ${activeTab === item.id ? 'active' : ''}`}
            onClick={() => onSelectTab(item.id)}
          >
            {item.icon}
            <span>{item.label.split(' ')[0]}</span>
          </button>
        ))}
      </nav>
    </div>
  );
};
