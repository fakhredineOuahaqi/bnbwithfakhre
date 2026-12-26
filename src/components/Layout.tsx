import React from 'react';
import {
  Building2,
  CalendarCheck2,
  Compass,
  CreditCard,
  FileSignature,
  LayoutDashboard,
  LogOut,
  MessageCircle,
  Moon,
  RotateCcw,
  Search,
  ShieldAlert,
  Sparkles,
  Sun,
  UtensilsCrossed,
  Wrench,
} from 'lucide-react';
import type { AuthUser, Currency, NavTab } from '../types';
import { useApp } from '../context/AppContext';
import { getTranslations } from '../utils/i18n';
import { CURRENCY_META, formatMonthLabel } from '../utils/currency';
import { MenzilLogo } from './MenzilLogo';

interface LayoutProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  authUser: AuthUser;
  onLogout: () => void;
  onOpenCommandPalette: () => void;
  reservationsBadge?: number;
  contractsBadge?: number;
  children: React.ReactNode;
}

export const Layout: React.FC<LayoutProps> = ({
  activeTab,
  onSelectTab,
  authUser,
  onLogout,
  onOpenCommandPalette,
  reservationsBadge,
  contractsBadge,
  children,
}) => {
  const {
    state,
    availableMonths,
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

  const isAdmin = authUser.role === 'admin';

  const fr = state.language === 'fr';

  const navGroups: {
    label: string;
    items: {
      id: NavTab;
      label: string;
      icon: React.ReactNode;
      badge?: number;
      badgeNeutral?: boolean;
      isAdmin?: boolean;
    }[];
  }[] = [
    {
      label: 'MARRAKECH',
      items: [
        { id: 'overview', label: fr ? 'Tableau de bord' : 'Dashboard', icon: <LayoutDashboard size={17} /> },
        {
          id: 'properties',
          label: fr ? 'Villas & Apparts' : 'Stays & Villas',
          icon: <Building2 size={17} />,
          badge: state.properties.length,
          badgeNeutral: true,
        },
        {
          id: 'reservations',
          label: fr ? 'Réservations' : 'Reservations',
          icon: <CalendarCheck2 size={17} />,
          badge: reservationsBadge && reservationsBadge > 0 ? reservationsBadge : undefined,
          badgeNeutral: true,
        },
        { id: 'experiences', label: fr ? 'Tours & Events' : 'Tours & Events', icon: <Compass size={17} /> },
        { id: 'dining', label: fr ? 'Restaurants & Pins' : 'Dining Pins', icon: <UtensilsCrossed size={17} /> },
      ],
    },
    {
      label: fr ? 'CONTRATS & INVITÉS' : 'CONTRACTS & GUESTS',
      items: [
        {
          id: 'contracts',
          label: fr ? 'Contrats Clients' : 'Contracts',
          icon: <FileSignature size={17} />,
          badge: contractsBadge && contractsBadge > 0 ? contractsBadge : undefined,
        },
        { id: 'clients', label: fr ? 'Inbox & Tickets' : 'Inbox & Tickets', icon: <MessageCircle size={17} /> },
      ],
    },
    {
      label: fr ? 'FINANCES & OPS' : 'FINANCE & OPS',
      items: [
        {
          id: 'financials',
          label: fr ? 'Revenus & Dépenses' : 'Income & Expenses',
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
      ],
    },
    {
      label: fr ? 'SYSTÈME' : 'SYSTEM',
      items: [
        { id: 'assistant', label: t.nav.assistant, icon: <Sparkles size={17} /> },
        ...(isAdmin
          ? [
              {
                id: 'admin' as NavTab,
                label: fr ? 'Sécurité & Réglages' : 'Settings & Security',
                icon: <ShieldAlert size={17} />,
                isAdmin: true,
              },
            ]
          : []),
      ],
    },
  ];

  const displayName = authUser.fullName || state.landlord.name;
  const initials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .map((s) => s[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="app-shell">
      {/* Desktop Sidebar */}
      <aside className="sidebar" aria-label="Main navigation">
        <div className="sidebar-brand" style={{ paddingBottom: 16 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <MenzilLogo size="md" />
            <div className="brand-sub" style={{ paddingLeft: 2 }}>
              {fr ? 'Host Console · Marrakech' : 'Host Console · Marrakech'}
            </div>
          </div>
        </div>

        <nav className="sidebar-nav" style={{ overflowY: 'auto' }}>
          {navGroups.map((group) => (
            <div key={group.label} className="nav-group">
              <div className="nav-group-label">{group.label}</div>
              {group.items.map((item) => (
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
            </div>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="landlord-card">
            {authUser.avatarUrl ? (
              <img
                src={authUser.avatarUrl}
                alt={displayName}
                className="landlord-avatar"
                style={{ objectFit: 'cover' }}
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="landlord-avatar">{initials}</div>
            )}
            <div style={{ minWidth: 0, flex: 1 }}>
              <div
                className="landlord-name"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  overflow: 'hidden',
                }}
              >
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {displayName}
                </span>
                {authUser.role === 'admin' && (
                  <span className="mini-role-pill">ADMIN</span>
                )}
              </div>
              <div
                className="landlord-city"
                style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
              >
                {authUser.email}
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

          <button
            type="button"
            id="btn-logout"
            className="btn btn-danger-soft btn-sm"
            style={{ justifyContent: 'flex-start', width: '100%' }}
            onClick={onLogout}
          >
            <LogOut size={13} />
            <span>{state.language === 'fr' ? 'Déconnexion' : 'Sign out'}</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <div className="mobile-brand">
              <MenzilLogo size="sm" />
            </div>

            <select
              id="month-selector"
              aria-label={t.common.month}
              className="control-select"
              value={state.selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
            >
              {[...availableMonths].reverse().map((m) => (
                <option key={m} value={m}>
                  {formatMonthLabel(m, state.language)}
                </option>
              ))}
            </select>

            {isAdmin && (
              <button
                type="button"
                id="btn-command-palette"
                className="cmd-trigger-btn"
                onClick={onOpenCommandPalette}
                title="Quick Actions (Ctrl+K)"
              >
                <Search size={14} />
                <span>{state.language === 'fr' ? 'Actions rapides...' : 'Quick actions...'}</span>
                <kbd>Ctrl K</kbd>
              </button>
            )}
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
        {[
          { id: 'overview' as NavTab, label: fr ? 'Accueil' : 'Home', icon: <LayoutDashboard size={17} /> },
          { id: 'properties' as NavTab, label: fr ? 'Biens' : 'Stays', icon: <Building2 size={17} /> },
          { id: 'reservations' as NavTab, label: fr ? 'Résas' : 'Bookings', icon: <CalendarCheck2 size={17} /> },
          { id: 'contracts' as NavTab, label: fr ? 'Contrats' : 'Contracts', icon: <FileSignature size={17} /> },
          { id: 'financials' as NavTab, label: fr ? 'Finances' : 'Finance', icon: <CreditCard size={17} /> },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            className={`mobile-nav-btn ${activeTab === item.id ? 'active' : ''}`}
            onClick={() => onSelectTab(item.id)}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
};
