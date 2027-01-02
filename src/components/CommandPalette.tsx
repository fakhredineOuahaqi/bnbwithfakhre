import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  CalendarCheck2,
  CheckCheck,
  CreditCard,
  Download,
  Globe,
  LayoutDashboard,
  Moon,
  PiggyBank,
  Search,
  ShieldAlert,
  Sparkles,
  Sun,
  Users,
  Wallet,
  Wrench,
  Zap,
} from 'lucide-react';
import type { Language, NavTab } from '../types';
import { useApp } from '../context/AppContext';
import { tr } from '../utils/i18n';

interface CommandAction {
  id: string;
  label: string;
  group: string;
  keywords?: string;
  hint?: string;
  icon: React.ReactNode;
  run: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (tab: NavTab) => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  onNavigate,
}) => {
  const {
    state,
    toggleTheme,
    setLanguage,
    bulkMarkMonthPaymentsPaid,
    bulkResolveMaintenance,
    generateMonthPayments,
  } = useApp();
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);
  const lang: Language = state.language;

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const actions = useMemo<CommandAction[]>(() => {
    const tx = (f: string, e: string, a: string) => tr(lang, f, e, a);
    const go = (tab: NavTab) => {
      onNavigate(tab);
      onClose();
    };

    const exportBackup = () => {
      const blob = new Blob([JSON.stringify(state, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `marrakechhost-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      onClose();
    };

    const nextMonth = (() => {
      const [y, m] = state.selectedMonth.split('-').map(Number);
      const d = new Date(y, m, 1);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    })();

    const navGroup = tx('Navigation', 'Navigate', 'التنقل');
    const powerGroup = tx('Super Pouvoirs', 'Power Actions', 'إجراءات سريعة');
    const prefGroup = tx('Préférences', 'Preferences', 'التفضيلات');

    const langSwitchActions: CommandAction[] = (
      [
        {
          code: 'fr' as Language,
          label: tx('Passer en Français (FR)', 'Switch language to French (FR)', 'التبديل إلى الفرنسية (FR)'),
          keywords: 'french francais fr لغة فرنسية',
        },
        {
          code: 'en' as Language,
          label: tx('Passer en Anglais (EN)', 'Switch language to English (EN)', 'التبديل إلى الإنجليزية (EN)'),
          keywords: 'english anglais en لغة إنجليزية',
        },
        {
          code: 'ar' as Language,
          label: tx('Passer en Arabe (عربي)', 'Switch language to Arabic (عربي)', 'التبديل إلى العربية (ع)'),
          keywords: 'arabic arabe ar عربي لغة عربية rtl',
        },
      ]
    )
      .filter((item) => item.code !== lang)
      .map((item) => ({
        id: `act-lang-${item.code}`,
        label: item.label,
        group: prefGroup,
        keywords: item.keywords,
        icon: <Globe size={16} />,
        run: () => {
          setLanguage(item.code);
          onClose();
        },
      }));

    return [
      {
        id: 'go-calendar',
        label: tx(
          'Calendrier & Heatmap Marrakech',
          'Marrakech Calendar & Heatmap',
          'التقويم والخريطة الحرارية مراكش'
        ),
        group: navGroup,
        keywords: 'calendar heatmap calendrier تقويم حرارة',
        icon: <CalendarCheck2 size={16} />,
        run: () => go('calendar'),
      },
      {
        id: 'go-wallet',
        label: tx('Mon Argent & Comptes', 'My Wallet & Accounts', 'أموالي والحسابات'),
        group: navGroup,
        keywords: 'wallet argent comptes accounts محفظة حسابات مال',
        icon: <Wallet size={16} />,
        run: () => go('wallet'),
      },
      {
        id: 'go-pockets',
        label: tx(
          'Pockets (Voiture, Maison...)',
          'Pockets (Car, Home...)',
          'الجيوب الادخارية (سيارة، منزل...)'
        ),
        group: navGroup,
        keywords: 'pockets goals savings أهداف ادخار جيوب',
        hint: `${state.moneyGoals?.length ?? 0}`,
        icon: <PiggyBank size={16} />,
        run: () => go('pockets'),
      },
      {
        id: 'go-admin',
        label: tx('Mon profil', 'My Profile', 'ملفي الشخصي'),
        group: navGroup,
        keywords: 'profile admin profil ملف حساب إعدادات',
        icon: <ShieldAlert size={16} />,
        run: () => go('admin'),
      },
      {
        id: 'go-guests',
        label: tx('Voyageurs & Clients', 'Guests & Travelers', 'الضيوف والمسافرون'),
        group: navGroup,
        keywords: 'guests travelers voyageurs clients ضيوف عملاء مسافرون',
        icon: <Users size={16} />,
        run: () => go('tenants'),
      },
      {
        id: 'go-overview',
        label: tx('Tableau de bord', 'Overview Dashboard', 'لوحة التحكم'),
        group: navGroup,
        keywords: 'overview dashboard tableau de bord رئيسية لوحة',
        icon: <LayoutDashboard size={16} />,
        run: () => go('overview'),
      },
      {
        id: 'go-properties',
        label: tx('Patrimoine immobilier', 'Property Portfolio', 'المحفظة العقارية'),
        group: navGroup,
        keywords: 'properties stays patrimoine عقارات شقق فيلات',
        hint: `${state.properties.filter((p) => !p.isManagedForOther).length}`,
        icon: <Building2 size={16} />,
        run: () => go('properties'),
      },
      ...(state.properties.some((p) => p.isManagedForOther)
        ? [
            {
              id: 'go-brother',
              label: tx(
                'Appartement Frère (espace séparé)',
                "Brother's Apartment (separate space)",
                'شقة أخي (مساحة منفصلة)'
              ),
              group: navGroup,
              keywords: 'brother frere cosy transfer virement شقة أخي تحويل',
              hint: `${state.properties.filter((p) => p.isManagedForOther).length}`,
              icon: <Building2 size={16} />,
              run: () => go('brother'),
            },
          ]
        : []),
      {
        id: 'go-contracts',
        label: tx('Contrats Clients', 'Guest Contracts', 'عقود الضيوف'),
        group: navGroup,
        keywords: 'contracts contrats kyc عقود توقيع',
        icon: <Users size={16} />,
        run: () => go('contracts'),
      },
      {
        id: 'go-financials',
        label: tx(
          'Loyers, Dépenses & Quittances',
          'Rent, Expenses & Receipts',
          'الإيجارات، المصاريف والوصولات'
        ),
        group: navGroup,
        keywords: 'financials rent expenses loyers dépenses مالية إيجار مصاريف',
        icon: <CreditCard size={16} />,
        run: () => go('financials'),
      },
      {
        id: 'go-maintenance',
        label: tx('Maintenance & Interventions', 'Maintenance & Repairs', 'الصيانة والإصلاحات'),
        group: navGroup,
        keywords: 'maintenance repairs صيانة إصلاح أعطال',
        icon: <Wrench size={16} />,
        run: () => go('maintenance'),
      },
      {
        id: 'go-assistant',
        label: tx('Assistant IA & WhatsApp', 'Smart Assistant & WhatsApp', 'المساعد الذكي وواتساب'),
        group: navGroup,
        keywords: 'assistant ai whatsapp مساعد ذكي واتساب',
        icon: <Sparkles size={16} />,
        run: () => go('assistant'),
      },
      {
        id: 'act-bulk-collect',
        label: tx(
          `Encaisser tous les loyers (${state.selectedMonth})`,
          `Bulk collect all rents (${state.selectedMonth})`,
          `تحصيل جميع الإيجارات (${state.selectedMonth})`
        ),
        group: powerGroup,
        keywords: 'collect bulk rent encaisser تحصيل إيجار',
        icon: <CheckCheck size={16} />,
        run: () => {
          bulkMarkMonthPaymentsPaid(state.selectedMonth);
          onClose();
        },
      },
      {
        id: 'act-gen-next-month',
        label: tx(
          `Générer le mois suivant (${nextMonth})`,
          `Generate next month ledger (${nextMonth})`,
          `توليد سجل الشهر التالي (${nextMonth})`
        ),
        group: powerGroup,
        keywords: 'generate next month ledger توليد شهر',
        icon: <Zap size={16} />,
        run: () => {
          generateMonthPayments(nextMonth);
          onClose();
        },
      },
      {
        id: 'act-resolve-mt',
        label: tx(
          'Résoudre tous les tickets maintenance',
          'Resolve all open maintenance tickets',
          'إغلاق جميع طلبات الصيانة المفتوحة'
        ),
        group: powerGroup,
        keywords: 'resolve maintenance tickets حل صيانة',
        icon: <Wrench size={16} />,
        run: () => {
          bulkResolveMaintenance();
          onClose();
        },
      },
      {
        id: 'act-export',
        label: tx('Exporter sauvegarde JSON', 'Export full JSON backup', 'تصدير نسخة احتياطية JSON'),
        group: powerGroup,
        keywords: 'export backup json تصدير نسخة احتياطية',
        icon: <Download size={16} />,
        run: exportBackup,
      },
      {
        id: 'act-theme',
        label: state.theme === 'light'
          ? tx('Activer mode sombre', 'Switch to Dark mode', 'تفعيل الوضع الداكن')
          : tx('Activer mode clair', 'Switch to Light mode', 'تفعيل الوضع الفاتح'),
        group: prefGroup,
        keywords: 'theme dark light mode وضع داكن فاتح',
        icon: state.theme === 'light' ? <Moon size={16} /> : <Sun size={16} />,
        run: () => {
          toggleTheme();
          onClose();
        },
      },
      ...langSwitchActions,
    ];
  }, [
    state,
    lang,
    onNavigate,
    onClose,
    toggleTheme,
    setLanguage,
    bulkMarkMonthPaymentsPaid,
    bulkResolveMaintenance,
    generateMonthPayments,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter(
      (a) =>
        a.label.toLowerCase().includes(q) ||
        a.group.toLowerCase().includes(q) ||
        (a.keywords ? a.keywords.toLowerCase().includes(q) : false)
    );
  }, [actions, query]);

  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      onClick={() => {
        setQuery('');
        onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={tr(lang, 'Palette de commandes rapides', 'Quick Command Palette', 'لوحة الأوامر السريعة')}
    >
      <div
        className="cmd-palette"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="cmd-search-row">
          <Search size={17} />
          <input
            ref={inputRef}
            type="text"
            placeholder={tr(
              lang,
              'Rechercher une page ou lancer une action admin...',
              'Jump to a page or trigger an admin action...',
              'ابحث عن صفحة أو نفّذ إجراءً سريعًا...'
            )}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setQuery('');
                onClose();
              } else if (e.key === 'Enter' && filtered[0]) {
                setQuery('');
                filtered[0].run();
              }
            }}
          />
          <kbd dir="ltr">ESC</kbd>
        </div>

        <div className="cmd-list">
          {filtered.length === 0 ? (
            <div className="cmd-empty">
              {tr(lang, 'Aucune action trouvée.', 'No matching commands.', 'لم يتم العثور على أوامر مطابقة.')}
            </div>
          ) : (
            filtered.map((action) => (
              <button
                key={action.id}
                type="button"
                className="cmd-item"
                onClick={() => {
                  setQuery('');
                  action.run();
                }}
              >
                <span className="cmd-item-left">
                  <span className="cmd-item-icon">{action.icon}</span>
                  <span>
                    <strong>{action.label}</strong>
                    <small>{action.group}</small>
                  </span>
                </span>
                {action.hint && <span className="badge badge-neutral" dir="ltr">{action.hint}</span>}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
