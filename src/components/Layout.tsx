import React, { useState } from 'react';
import {
  Banknote,
  Bell,
  Building2,
  CalendarCheck2,
  CalendarClock,
  CalendarDays,
  CreditCard,
  Download,
  FileSignature,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageCircle,
  Moon,
  PiggyBank,
  PlusSquare,
  RefreshCw,
  Search,
  Share,
  Sparkles,
  Sun,
  UserCircle,
  Users,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import type { AuthUser, Currency, NavTab } from '../types';
import { useApp } from '../context/AppContext';
import { usePwa } from '../hooks/usePwa';
import { refreshPwaApp } from '../utils/pwa';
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
  guestsBadge?: number;
  kycReviewBadge?: number;
  onOpenKycReview?: () => void;
  dueBillsBadge?: number;
  onOpenDueBills?: () => void;
  tomorrowCheckoutsBadge?: number;
  onOpenTomorrowCheckouts?: () => void;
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
  guestsBadge,
  kycReviewBadge = 0,
  onOpenKycReview,
  dueBillsBadge = 0,
  onOpenDueBills,
  tomorrowCheckoutsBadge = 0,
  onOpenTomorrowCheckouts,
  children,
}) => {
  const {
    state,
    availableMonths,
    setLanguage,
    setCurrency,
    toggleTheme,
    setSelectedMonth,
  } = useApp();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [iosGuideOpen, setIosGuideOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const { canInstall, promptInstall } = usePwa();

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
      badgeUrgent?: boolean;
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
          id: 'calendar',
          label: fr ? 'Calendrier' : 'Calendar',
          icon: <CalendarDays size={17} />,
        },
        {
          id: 'reservations',
          label: fr ? 'Réservations' : 'Reservations',
          icon: <CalendarCheck2 size={17} />,
          badge: reservationsBadge && reservationsBadge > 0 ? reservationsBadge : undefined,
          badgeNeutral: true,
        },
      ],
    },
    {
      label: fr ? 'CONTRATS & INVITÉS' : 'CONTRACTS & GUESTS',
      items: [
        {
          id: 'contracts',
          label: fr ? 'Contrats Clients' : 'Contracts',
          icon: <FileSignature size={17} />,
          badge: kycReviewBadge > 0 ? kycReviewBadge : contractsBadge && contractsBadge > 0 ? contractsBadge : undefined,
          badgeUrgent: kycReviewBadge > 0,
        },
        {
          id: 'tenants',
          label: fr ? 'Voyageurs' : 'Guests',
          icon: <Users size={17} />,
          badge: guestsBadge && guestsBadge > 0 ? guestsBadge : undefined,
          badgeNeutral: true,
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
          id: 'wallet',
          label: fr ? 'Mon Argent' : 'My Wallet',
          icon: <Wallet size={17} />,
          badge: dueBillsBadge > 0 ? dueBillsBadge : undefined,
          badgeUrgent: dueBillsBadge > 0,
        },
        {
          id: 'pockets',
          label: 'Pockets',
          icon: <PiggyBank size={17} />,
          badge: (state.moneyGoals?.length ?? 0) > 0 ? state.moneyGoals?.length : undefined,
          badgeNeutral: true,
        },
        {
          id: 'caisse',
          label: 'Caisse',
          icon: <Banknote size={17} />,
          badge: (state.caisseEntries?.length ?? 0) > 0 ? state.caisseEntries?.length : undefined,
          badgeNeutral: true,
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
      label: fr ? 'MON COMPTE' : 'ACCOUNT',
      items: [
        { id: 'assistant', label: t.nav.assistant, icon: <Sparkles size={17} /> },
        ...(isAdmin
          ? [
              {
                id: 'admin' as NavTab,
                label: fr ? 'Mon profil' : 'My Profile',
                icon: <UserCircle size={17} />,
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

  const handleSelectNav = (tab: NavTab) => {
    setMobileMenuOpen(false);
    onSelectTab(tab);
  };

  const renderSidebarBody = (onClose?: () => void) => (
    <>
      <div
        className="sidebar-brand"
        style={{ paddingBottom: 16, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <MenzilLogo size="md" />
          <div className="brand-sub" style={{ paddingLeft: 2 }}>
            Host Console · Marrakech
          </div>
        </div>
        {onClose && (
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label={fr ? 'Fermer le menu' : 'Close menu'}
          >
            <X size={18} />
          </button>
        )}
      </div>

      <nav className="sidebar-nav" style={{ overflowY: 'auto' }}>
        {navGroups.map((group) => (
          <div key={group.label} className="nav-group">
            <div className="nav-group-label">{group.label}</div>
            {group.items.map((item) => (
              <button
                key={item.id}
                id={onClose ? undefined : `nav-${item.id}`}
                type="button"
                className={`nav-item ${activeTab === item.id ? 'active' : ''}`}
                onClick={() => handleSelectNav(item.id)}
              >
                <span className="nav-item-left">
                  {item.icon}
                  <span>{item.label}</span>
                </span>
                {item.badge !== undefined && (
                  <span
                    className={`nav-badge ${item.badgeUrgent ? 'urgent' : item.badgeNeutral ? 'neutral' : ''}`}
                    title={
                      item.badgeUrgent
                        ? fr
                          ? `${item.badge} document(s) KYC à vérifier`
                          : `${item.badge} KYC document(s) to review`
                        : undefined
                    }
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            ))}
          </div>
        ))}
      </nav>

      <div className="sidebar-footer">
        <button
          type="button"
          className="landlord-card"
          style={{
            width: '100%',
            textAlign: 'left',
            cursor: isAdmin ? 'pointer' : 'default',
            border: '1px solid transparent',
            background: 'var(--bg-subtle)',
          }}
          onClick={() => {
            if (isAdmin) handleSelectNav('admin');
          }}
          title={isAdmin ? (fr ? 'Mon profil' : 'My Profile') : undefined}
        >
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
        </button>

        {canInstall && (
          <button
            type="button"
            className="btn btn-secondary btn-sm mh-sidebar-install-btn"
            style={{ justifyContent: 'flex-start', width: '100%' }}
            onClick={async () => {
              setMobileMenuOpen(false);
              const res = await promptInstall();
              if (res === 'ios') setIosGuideOpen(true);
            }}
          >
            <Download size={13} color="#FF385C" />
            <span>{fr ? 'Installer l’application' : 'Install App'}</span>
          </button>
        )}

        <button
          type="button"
          id={onClose ? undefined : 'btn-logout'}
          className="btn btn-danger-soft btn-sm"
          style={{ justifyContent: 'flex-start', width: '100%' }}
          onClick={() => {
            setMobileMenuOpen(false);
            onLogout();
          }}
        >
          <LogOut size={13} />
          <span>{fr ? 'Déconnexion' : 'Sign out'}</span>
        </button>
      </div>
    </>
  );

  return (
    <div className="app-shell">
      {/* Desktop Sidebar */}
      <aside className="sidebar" aria-label="Main navigation">
        {renderSidebarBody()}
      </aside>

      {/* Mobile Slide-Out Full Navigation Drawer */}
      {mobileMenuOpen && (
        <div
          className="mh-mobile-drawer-backdrop"
          onClick={() => setMobileMenuOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label={fr ? 'Menu de navigation' : 'Navigation menu'}
        >
          <aside
            className="mh-mobile-drawer"
            onClick={(e) => e.stopPropagation()}
          >
            {renderSidebarBody(() => setMobileMenuOpen(false))}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="main-area">
        <header className="topbar topbar-admin">
          <div className="topbar-main-row">
            <div className="mobile-brand">
              <button
                type="button"
                className="icon-btn"
                onClick={() => setMobileMenuOpen(true)}
                aria-label={fr ? 'Ouvrir le menu' : 'Open menu'}
              >
                <Menu size={18} />
              </button>
              <MenzilLogo size="sm" />
            </div>

            <div className="topbar-icon-actions">
              {/* Due Recurring Bills Pop-up Button */}
              {isAdmin && dueBillsBadge > 0 && (
                <button
                  id="btn-due-bills"
                  type="button"
                  className="icon-btn mh-bell-btn mh-bill-bell-btn"
                  onClick={() => (onOpenDueBills ? onOpenDueBills() : handleSelectNav('wallet'))}
                  title={
                    fr
                      ? `${dueBillsBadge} facture(s) à payer aujourd’hui`
                      : `${dueBillsBadge} bill(s) due today`
                  }
                  aria-label={
                    fr
                      ? `${dueBillsBadge} facture(s) à payer`
                      : `${dueBillsBadge} bill(s) due`
                  }
                >
                  <CalendarClock size={16} />
                  <span className="mh-bell-count">{dueBillsBadge > 9 ? '9+' : dueBillsBadge}</span>
                </button>
              )}

              {/* Tomorrow Check-Out Reminder Button */}
              {isAdmin && tomorrowCheckoutsBadge > 0 && (
                <button
                  id="btn-tomorrow-checkouts"
                  type="button"
                  className="icon-btn mh-bell-btn mh-checkout-bell-btn"
                  onClick={() => (onOpenTomorrowCheckouts ? onOpenTomorrowCheckouts() : handleSelectNav('reservations'))}
                  title={
                    fr
                      ? `${tomorrowCheckoutsBadge} départ(s) prévu(s) demain à 12h`
                      : `${tomorrowCheckoutsBadge} check-out(s) tomorrow at 12:00`
                  }
                  aria-label={
                    fr
                      ? `${tomorrowCheckoutsBadge} départ(s) demain`
                      : `${tomorrowCheckoutsBadge} check-out(s) tomorrow`
                  }
                >
                  <LogOut size={15} />
                  <span className="mh-bell-count">{tomorrowCheckoutsBadge > 9 ? '9+' : tomorrowCheckoutsBadge}</span>
                </button>
              )}

              {/* KYC Review Notification Bell (Admin) */}
              {isAdmin && (
                <button
                  id="btn-kyc-notifications"
                  type="button"
                  className={`icon-btn mh-bell-btn ${kycReviewBadge > 0 ? 'has-alert' : ''}`}
                  onClick={() => (onOpenKycReview ? onOpenKycReview() : handleSelectNav('contracts'))}
                  title={
                    kycReviewBadge > 0
                      ? fr
                        ? `${kycReviewBadge} document(s) KYC reçu(s) à vérifier`
                        : `${kycReviewBadge} submitted KYC document(s) to review`
                      : fr
                        ? 'Aucune validation KYC en attente'
                        : 'No pending KYC reviews'
                  }
                  aria-label={
                    kycReviewBadge > 0
                      ? fr
                        ? `${kycReviewBadge} document(s) KYC à vérifier`
                        : `${kycReviewBadge} KYC document(s) to review`
                      : fr
                        ? 'Notifications KYC'
                        : 'KYC notifications'
                  }
                >
                  <Bell size={16} />
                  {kycReviewBadge > 0 && (
                    <span className="mh-bell-count">{kycReviewBadge > 9 ? '9+' : kycReviewBadge}</span>
                  )}
                </button>
              )}

              {/* 1-Tap Refresh (essential for standalone iOS/Android PWA) */}
              <button
                id="btn-app-refresh"
                type="button"
                className="icon-btn"
                disabled={refreshing}
                onClick={async () => {
                  setRefreshing(true);
                  const ok = await refreshPwaApp();
                  if (!ok) setRefreshing(false);
                }}
                title={fr ? 'Actualiser la page' : 'Refresh page'}
                aria-label={fr ? 'Actualiser la page' : 'Refresh page'}
              >
                <RefreshCw size={15} className={refreshing ? 'spin' : undefined} />
              </button>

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
          </div>

          <div className="topbar-utility-row">
            <select
              id="month-selector"
              aria-label={t.common.month}
              className="control-select topbar-month-select"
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
                <span>{fr ? 'Actions rapides...' : 'Quick actions...'}</span>
                <kbd>Ctrl K</kbd>
              </button>
            )}

            {/* Currency Switcher */}
            <select
              id="currency-selector"
              aria-label="Currency"
              className="control-select mono topbar-currency-select"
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
            <div className="segmented topbar-lang-toggle" role="group" aria-label="Language">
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
            onClick={() => handleSelectNav(item.id)}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
        <button
          type="button"
          className={`mobile-nav-btn ${
            mobileMenuOpen ||
            activeTab === 'admin' ||
            activeTab === 'calendar' ||
            activeTab === 'wallet' ||
            activeTab === 'pockets' ||
            activeTab === 'caisse' ||
            activeTab === 'tenants' ||
            activeTab === 'clients' ||
            activeTab === 'maintenance' ||
            activeTab === 'assistant'
              ? 'active'
              : ''
          }`}
          onClick={() => setMobileMenuOpen(true)}
          aria-label={fr ? 'Plus de menus & Profil' : 'More & Profile'}
        >
          <Menu size={17} />
          <span>{fr ? 'Plus' : 'More'}</span>
        </button>
      </nav>

      {iosGuideOpen && (
        <div className="modal-backdrop" onClick={() => setIosGuideOpen(false)}>
          <div className="modal-dialog mh-ios-guide-dialog" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 380 }}>
            <div className="modal-header">
              <h2 style={{ margin: 0, fontSize: 16 }}>{fr ? 'Installer sur iPhone' : 'Install on iPhone'}</h2>
              <button type="button" className="icon-btn" onClick={() => setIosGuideOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="mh-ios-step">
                <span className="mh-ios-step-num">1</span>
                <Share size={17} color="#FF385C" />
                <span>{fr ? 'Appuyez sur Partager dans Safari.' : 'Tap Share in Safari.'}</span>
              </div>
              <div className="mh-ios-step">
                <span className="mh-ios-step-num">2</span>
                <PlusSquare size={17} color="#FF385C" />
                <span>{fr ? 'Choisissez « Sur l’écran d’accueil ».' : 'Select “Add to Home Screen”.'}</span>
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-primary" style={{ width: '100%' }} onClick={() => setIosGuideOpen(false)}>
                {fr ? 'Compris' : 'Got it'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
