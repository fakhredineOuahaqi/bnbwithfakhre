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
  KeyRound,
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
import { getLangDir, getTranslations, tr } from '../utils/i18n';
import { CURRENCY_META, formatMonthLabel } from '../utils/currency';
import { MenzilLogo } from './MenzilLogo';

interface LayoutProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  authUser: AuthUser;
  onLogout: () => void;
  onOpenCommandPalette: () => void;
  ownPropertiesCount?: number;
  ownPaymentsBadge?: number;
  ownMaintenanceBadge?: number;
  reservationsBadge?: number;
  contractsBadge?: number;
  guestsBadge?: number;
  kycReviewBadge?: number;
  onOpenKycReview?: () => void;
  dueBillsBadge?: number;
  onOpenDueBills?: () => void;
  tomorrowCheckoutsBadge?: number;
  onOpenTomorrowCheckouts?: () => void;
  brotherPropsCount?: number;
  brotherLabel?: string;
  brotherBadge?: number;
  brotherKycUrgent?: boolean;
  children: React.ReactNode;
}

export const Layout: React.FC<LayoutProps> = ({
  activeTab,
  onSelectTab,
  authUser,
  onLogout,
  onOpenCommandPalette,
  ownPropertiesCount,
  ownPaymentsBadge,
  ownMaintenanceBadge,
  reservationsBadge,
  contractsBadge,
  guestsBadge,
  kycReviewBadge = 0,
  onOpenKycReview,
  dueBillsBadge = 0,
  onOpenDueBills,
  tomorrowCheckoutsBadge = 0,
  onOpenTomorrowCheckouts,
  brotherPropsCount = 0,
  brotherLabel,
  brotherBadge,
  brotherKycUrgent = false,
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

  const overdueOrPendingCount =
    ownPaymentsBadge !== undefined
      ? ownPaymentsBadge
      : state.payments.filter(
          (p) => p.month === state.selectedMonth && (p.status === 'overdue' || p.status === 'partial')
        ).length;

  const openMaintenanceCount =
    ownMaintenanceBadge !== undefined
      ? ownMaintenanceBadge
      : state.maintenance.filter((m) => m.status !== 'resolved').length;

  const displayedPropertiesCount = ownPropertiesCount ?? state.properties.length;

  const isAdmin = authUser.role === 'admin';
  const tx = (f: string, e: string, a: string) => tr(state.language, f, e, a);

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
      label: tx('MES APPARTEMENTS', 'MY PROPERTIES', 'شققي الخاصة'),
      items: [
        { id: 'overview', label: tx('Tableau de bord', 'Dashboard', 'لوحة التحكم'), icon: <LayoutDashboard size={17} /> },
        {
          id: 'properties',
          label: tx('Villas & Apparts', 'Stays & Villas', 'الفيلات والشقق'),
          icon: <Building2 size={17} />,
          badge: displayedPropertiesCount,
          badgeNeutral: true,
        },
        {
          id: 'calendar',
          label: tx('Calendrier', 'Calendar', 'التقويم'),
          icon: <CalendarDays size={17} />,
        },
        {
          id: 'reservations',
          label: tx('Réservations', 'Reservations', 'الحجوزات'),
          icon: <CalendarCheck2 size={17} />,
          badge: reservationsBadge && reservationsBadge > 0 ? reservationsBadge : undefined,
          badgeNeutral: true,
        },
      ],
    },
    {
      label: tx('CONTRATS & INVITÉS', 'CONTRACTS & GUESTS', 'العقود والضيوف'),
      items: [
        {
          id: 'contracts',
          label: tx('Contrats Clients', 'Contracts', 'عقود الضيوف'),
          icon: <FileSignature size={17} />,
          badge: kycReviewBadge > 0 ? kycReviewBadge : contractsBadge && contractsBadge > 0 ? contractsBadge : undefined,
          badgeUrgent: kycReviewBadge > 0,
        },
        {
          id: 'tenants',
          label: tx('Voyageurs', 'Guests', 'الضيوف'),
          icon: <Users size={17} />,
          badge: guestsBadge && guestsBadge > 0 ? guestsBadge : undefined,
          badgeNeutral: true,
        },
        { id: 'clients', label: tx('Inbox & Tickets', 'Inbox & Tickets', 'الرسائل والطلبات'), icon: <MessageCircle size={17} /> },
      ],
    },
    {
      label: tx('FINANCES & OPS', 'FINANCE & OPS', 'المالية والعمليات'),
      items: [
        {
          id: 'financials',
          label: tx('Revenus & Dépenses', 'Income & Expenses', 'الإيرادات والمصاريف'),
          icon: <CreditCard size={17} />,
          badge: overdueOrPendingCount > 0 ? overdueOrPendingCount : undefined,
        },
        {
          id: 'wallet',
          label: tx('Mon Argent', 'My Wallet', 'محفظتي'),
          icon: <Wallet size={17} />,
          badge: dueBillsBadge > 0 ? dueBillsBadge : undefined,
          badgeUrgent: dueBillsBadge > 0,
        },
        {
          id: 'pockets',
          label: tx('Pockets', 'Pockets', 'الأظرف'),
          icon: <PiggyBank size={17} />,
          badge: (state.moneyGoals?.length ?? 0) > 0 ? state.moneyGoals?.length : undefined,
          badgeNeutral: true,
        },
        {
          id: 'caisse',
          label: tx('Caisse', 'Cashbox', 'الصندوق'),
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
    ...(brotherPropsCount > 0
      ? [
          {
            label: tx('ESPACE SÉPARÉ', 'SEPARATE SPACE', 'مساحة منفصلة'),
            items: [
              {
                id: 'brother' as NavTab,
                label: brotherLabel || tx('Appart. frère', "Brother's Apt", 'شقة أخي'),
                icon: <KeyRound size={17} />,
                badge: brotherBadge && brotherBadge > 0 ? brotherBadge : undefined,
                badgeUrgent: brotherKycUrgent,
                badgeNeutral: !brotherKycUrgent,
              },
            ],
          },
        ]
      : []),
    {
      label: tx('MON COMPTE', 'ACCOUNT', 'حسابي'),
      items: [
        { id: 'assistant', label: t.nav.assistant, icon: <Sparkles size={17} /> },
        ...(isAdmin
          ? [
              {
                id: 'admin' as NavTab,
                label: tx('Mon profil', 'My Profile', 'ملفي الشخصي'),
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
          <div className="brand-sub" style={{ paddingInlineStart: 2 }}>
            {tx('Console Hôte · Marrakech', 'Host Console · Marrakech', 'لوحة المضيف · مراكش')}
          </div>
        </div>
        {onClose && (
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label={tx('Fermer le menu', 'Close menu', 'إغلاق القائمة')}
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
                    className={`nav-badge num ${item.badgeUrgent ? 'urgent' : item.badgeNeutral ? 'neutral' : ''}`}
                    title={
                      item.badgeUrgent
                        ? item.id === 'wallet'
                          ? tx(
                              `${item.badge} facture(s) à payer aujourd’hui`,
                              `${item.badge} bill(s) due today`,
                              `${item.badge} فاتورة مستحقة اليوم`
                            )
                          : tx(
                              `${item.badge} document(s) KYC à vérifier`,
                              `${item.badge} KYC document(s) to review`,
                              `${item.badge} وثيقة هوية بانتظار المراجعة`
                            )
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
            textAlign: 'start',
            cursor: isAdmin ? 'pointer' : 'default',
            border: '1px solid transparent',
            background: 'var(--bg-subtle)',
          }}
          onClick={() => {
            if (isAdmin) handleSelectNav('admin');
          }}
          title={isAdmin ? tx('Mon profil', 'My Profile', 'ملفي الشخصي') : undefined}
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
                <span className="mini-role-pill">{tx('ADMIN', 'ADMIN', 'مشرف')}</span>
              )}
            </div>
            <div
              className="landlord-city"
              dir="ltr"
              style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textAlign: 'start' }}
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
            <span>{tx('Installer l’application', 'Install App', 'تثبيت التطبيق')}</span>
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
          <LogOut size={13} className="rtl-flip" />
          <span>{tx('Déconnexion', 'Sign out', 'تسجيل الخروج')}</span>
        </button>
      </div>
    </>
  );

  return (
    <div className="app-shell" dir={getLangDir(state.language)}>
      {/* Desktop Sidebar */}
      <aside className="sidebar" aria-label={tx('Navigation principale', 'Main navigation', 'القائمة الرئيسية')}>
        {renderSidebarBody()}
      </aside>

      {/* Mobile Slide-Out Full Navigation Drawer */}
      {mobileMenuOpen && (
        <div
          className="mh-mobile-drawer-backdrop"
          onClick={() => setMobileMenuOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label={tx('Menu de navigation', 'Navigation menu', 'قائمة التنقل')}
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
                aria-label={tx('Ouvrir le menu', 'Open menu', 'فتح القائمة')}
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
                  title={tx(
                    `${dueBillsBadge} facture(s) à payer aujourd’hui`,
                    `${dueBillsBadge} bill(s) due today`,
                    `${dueBillsBadge} فاتورة مستحقة اليوم`
                  )}
                  aria-label={tx(
                    `${dueBillsBadge} facture(s) à payer`,
                    `${dueBillsBadge} bill(s) due`,
                    `${dueBillsBadge} فاتورة مستحقة`
                  )}
                >
                  <CalendarClock size={16} />
                  <span className="mh-bell-count num">{dueBillsBadge > 9 ? '9+' : dueBillsBadge}</span>
                </button>
              )}

              {/* Tomorrow Check-Out Reminder Button */}
              {isAdmin && tomorrowCheckoutsBadge > 0 && (
                <button
                  id="btn-tomorrow-checkouts"
                  type="button"
                  className="icon-btn mh-bell-btn mh-checkout-bell-btn"
                  onClick={() => (onOpenTomorrowCheckouts ? onOpenTomorrowCheckouts() : handleSelectNav('reservations'))}
                  title={tx(
                    `${tomorrowCheckoutsBadge} départ(s) prévu(s) demain à 12h`,
                    `${tomorrowCheckoutsBadge} check-out(s) tomorrow at 12:00`,
                    `${tomorrowCheckoutsBadge} مغادرة متوقعة غدًا الساعة 12:00`
                  )}
                  aria-label={tx(
                    `${tomorrowCheckoutsBadge} départ(s) demain`,
                    `${tomorrowCheckoutsBadge} check-out(s) tomorrow`,
                    `${tomorrowCheckoutsBadge} مغادرة غدًا`
                  )}
                >
                  <LogOut size={15} className="rtl-flip" />
                  <span className="mh-bell-count num">{tomorrowCheckoutsBadge > 9 ? '9+' : tomorrowCheckoutsBadge}</span>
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
                      ? tx(
                          `${kycReviewBadge} document(s) KYC reçu(s) à vérifier`,
                          `${kycReviewBadge} submitted KYC document(s) to review`,
                          `${kycReviewBadge} وثيقة هوية مرسلة بانتظار المراجعة`
                        )
                      : tx(
                          'Aucune validation KYC en attente',
                          'No pending KYC reviews',
                          'لا توجد وثائق هوية بانتظار المراجعة'
                        )
                  }
                  aria-label={
                    kycReviewBadge > 0
                      ? tx(
                          `${kycReviewBadge} document(s) KYC à vérifier`,
                          `${kycReviewBadge} KYC document(s) to review`,
                          `${kycReviewBadge} وثيقة هوية بانتظار المراجعة`
                        )
                      : tx('Notifications KYC', 'KYC notifications', 'إشعارات التحقق من الهوية')
                  }
                >
                  <Bell size={16} />
                  {kycReviewBadge > 0 && (
                    <span className="mh-bell-count num">{kycReviewBadge > 9 ? '9+' : kycReviewBadge}</span>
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
                title={tx('Actualiser la page', 'Refresh page', 'تحديث الصفحة')}
                aria-label={tx('Actualiser la page', 'Refresh page', 'تحديث الصفحة')}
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
                title={tx('Actions rapides (Ctrl+K)', 'Quick Actions (Ctrl+K)', 'إجراءات سريعة (Ctrl+K)')}
              >
                <Search size={14} />
                <span>{tx('Actions rapides...', 'Quick actions...', 'إجراءات سريعة...')}</span>
                <kbd dir="ltr">Ctrl K</kbd>
              </button>
            )}

            {/* Currency Switcher */}
            <select
              id="currency-selector"
              aria-label={tx('Devise', 'Currency', 'العملة')}
              className="control-select mono topbar-currency-select"
              value={state.currency}
              onChange={(e) => setCurrency(e.target.value as Currency)}
              dir="ltr"
            >
              {(Object.keys(CURRENCY_META) as Currency[]).map((code) => (
                <option key={code} value={code}>
                  {CURRENCY_META[code].label}
                </option>
              ))}
            </select>

            {/* FR / EN / AR Toggle */}
            <div
              className="segmented topbar-lang-toggle lang-toggle-3"
              role="group"
              aria-label={tx('Langue', 'Language', 'اللغة')}
            >
              <button
                id="lang-fr"
                type="button"
                className={state.language === 'fr' ? 'active' : ''}
                onClick={() => setLanguage('fr')}
                aria-label="Français"
              >
                FR
              </button>
              <button
                id="lang-en"
                type="button"
                className={state.language === 'en' ? 'active' : ''}
                onClick={() => setLanguage('en')}
                aria-label="English"
              >
                EN
              </button>
              <button
                id="lang-ar"
                type="button"
                className={state.language === 'ar' ? 'active' : ''}
                onClick={() => setLanguage('ar')}
                aria-label="العربية"
              >
                ع
              </button>
            </div>
          </div>
        </header>

        <main className="page-content">{children}</main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="mobile-bottom-nav" aria-label={tx('Navigation mobile', 'Mobile navigation', 'قائمة الجوال')}>
        {[
          { id: 'overview' as NavTab, label: tx('Accueil', 'Home', 'الرئيسية'), icon: <LayoutDashboard size={17} /> },
          { id: 'properties' as NavTab, label: tx('Biens', 'Stays', 'العقارات'), icon: <Building2 size={17} /> },
          { id: 'reservations' as NavTab, label: tx('Résas', 'Bookings', 'الحجوزات'), icon: <CalendarCheck2 size={17} /> },
          { id: 'contracts' as NavTab, label: tx('Contrats', 'Contracts', 'العقود'), icon: <FileSignature size={17} /> },
          { id: 'financials' as NavTab, label: tx('Finances', 'Finance', 'المالية'), icon: <CreditCard size={17} /> },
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
          aria-label={tx('Plus de menus & Profil', 'More & Profile', 'المزيد والملف الشخصي')}
        >
          <Menu size={17} />
          <span>{tx('Plus', 'More', 'المزيد')}</span>
        </button>
      </nav>

      {iosGuideOpen && (
        <div className="modal-backdrop" onClick={() => setIosGuideOpen(false)}>
          <div className="modal-dialog mh-ios-guide-dialog" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 380 }}>
            <div className="modal-header">
              <h2 style={{ margin: 0, fontSize: 16 }}>
                {tx('Installer sur iPhone', 'Install on iPhone', 'التثبيت على iPhone')}
              </h2>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setIosGuideOpen(false)}
                aria-label={t.common.close}
              >
                <X size={16} />
              </button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="mh-ios-step">
                <span className="mh-ios-step-num num">1</span>
                <Share size={17} color="#FF385C" />
                <span>{tx('Appuyez sur Partager dans Safari.', 'Tap Share in Safari.', 'اضغط على «مشاركة» في Safari.')}</span>
              </div>
              <div className="mh-ios-step">
                <span className="mh-ios-step-num num">2</span>
                <PlusSquare size={17} color="#FF385C" />
                <span>{tx('Choisissez « Sur l’écran d’accueil ».', 'Select “Add to Home Screen”.', 'اختر «إضافة إلى الشاشة الرئيسية».')}</span>
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-primary" style={{ width: '100%' }} onClick={() => setIosGuideOpen(false)}>
                {tx('Compris', 'Got it', 'حسنًا')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
