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
import type { NavTab } from '../types';
import { useApp } from '../context/AppContext';

interface CommandAction {
  id: string;
  label: string;
  group: string;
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
  const fr = state.language === 'fr';

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const actions = useMemo<CommandAction[]>(() => {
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

    return [
      {
        id: 'go-calendar',
        label: fr ? 'Calendrier & Heatmap Marrakech' : 'Marrakech Calendar & Heatmap',
        group: fr ? 'Navigation' : 'Navigate',
        icon: <CalendarCheck2 size={16} />,
        run: () => go('calendar'),
      },
      {
        id: 'go-wallet',
        label: fr ? 'Mon Argent & Comptes' : 'My Wallet & Accounts',
        group: fr ? 'Navigation' : 'Navigate',
        icon: <Wallet size={16} />,
        run: () => go('wallet'),
      },
      {
        id: 'go-pockets',
        label: fr ? 'Pockets (Voiture, Maison...)' : 'Pockets (Car, Home...)',
        group: fr ? 'Navigation' : 'Navigate',
        hint: `${state.moneyGoals?.length ?? 0}`,
        icon: <PiggyBank size={16} />,
        run: () => go('pockets'),
      },
      {
        id: 'go-admin',
        label: fr ? 'Mon profil' : 'My Profile',
        group: fr ? 'Navigation' : 'Navigate',
        icon: <ShieldAlert size={16} />,
        run: () => go('admin'),
      },
      {
        id: 'go-guests',
        label: fr ? 'Voyageurs & Clients' : 'Guests & Travelers',
        group: fr ? 'Navigation' : 'Navigate',
        icon: <Users size={16} />,
        run: () => go('tenants'),
      },
      {
        id: 'go-overview',
        label: fr ? 'Tableau de bord' : 'Overview Dashboard',
        group: fr ? 'Navigation' : 'Navigate',
        icon: <LayoutDashboard size={16} />,
        run: () => go('overview'),
      },
      {
        id: 'go-properties',
        label: fr ? 'Patrimoine immobilier' : 'Property Portfolio',
        group: fr ? 'Navigation' : 'Navigate',
        hint: `${state.properties.length}`,
        icon: <Building2 size={16} />,
        run: () => go('properties'),
      },
      {
        id: 'go-contracts',
        label: fr ? 'Contrats Clients' : 'Guest Contracts',
        group: fr ? 'Navigation' : 'Navigate',
        icon: <Users size={16} />,
        run: () => go('contracts'),
      },
      {
        id: 'go-financials',
        label: fr ? 'Loyers, Dépenses & Quittances' : 'Rent, Expenses & Receipts',
        group: fr ? 'Navigation' : 'Navigate',
        icon: <CreditCard size={16} />,
        run: () => go('financials'),
      },
      {
        id: 'go-maintenance',
        label: fr ? 'Maintenance & Interventions' : 'Maintenance & Repairs',
        group: fr ? 'Navigation' : 'Navigate',
        icon: <Wrench size={16} />,
        run: () => go('maintenance'),
      },
      {
        id: 'go-assistant',
        label: fr ? 'Assistant IA & WhatsApp' : 'Smart Assistant & WhatsApp',
        group: fr ? 'Navigation' : 'Navigate',
        icon: <Sparkles size={16} />,
        run: () => go('assistant'),
      },
      {
        id: 'act-bulk-collect',
        label: fr
          ? `Encaisser tous les loyers (${state.selectedMonth})`
          : `Bulk collect all rents (${state.selectedMonth})`,
        group: fr ? 'Super Pouvoirs' : 'Power Actions',
        icon: <CheckCheck size={16} />,
        run: () => {
          bulkMarkMonthPaymentsPaid(state.selectedMonth);
          onClose();
        },
      },
      {
        id: 'act-gen-next-month',
        label: fr
          ? `Générer le mois suivant (${nextMonth})`
          : `Generate next month ledger (${nextMonth})`,
        group: fr ? 'Super Pouvoirs' : 'Power Actions',
        icon: <Zap size={16} />,
        run: () => {
          generateMonthPayments(nextMonth);
          onClose();
        },
      },
      {
        id: 'act-resolve-mt',
        label: fr
          ? 'Résoudre tous les tickets maintenance'
          : 'Resolve all open maintenance tickets',
        group: fr ? 'Super Pouvoirs' : 'Power Actions',
        icon: <Wrench size={16} />,
        run: () => {
          bulkResolveMaintenance();
          onClose();
        },
      },
      {
        id: 'act-export',
        label: fr ? 'Exporter sauvegarde JSON' : 'Export full JSON backup',
        group: fr ? 'Super Pouvoirs' : 'Power Actions',
        icon: <Download size={16} />,
        run: exportBackup,
      },
      {
        id: 'act-theme',
        label: state.theme === 'light'
          ? fr ? 'Activer mode sombre' : 'Switch to Dark mode'
          : fr ? 'Activer mode clair' : 'Switch to Light mode',
        group: fr ? 'Préférences' : 'Preferences',
        icon: state.theme === 'light' ? <Moon size={16} /> : <Sun size={16} />,
        run: () => {
          toggleTheme();
          onClose();
        },
      },
      {
        id: 'act-lang',
        label: fr ? 'Switch language to English' : 'Passer en Français',
        group: fr ? 'Préférences' : 'Preferences',
        icon: <Globe size={16} />,
        run: () => {
          setLanguage(fr ? 'en' : 'fr');
          onClose();
        },
      },
    ];
  }, [
    state,
    fr,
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
        a.label.toLowerCase().includes(q) || a.group.toLowerCase().includes(q)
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
      aria-label="Quick Command Palette"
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
            placeholder={
              fr
                ? 'Rechercher une page ou lancer une action admin...'
                : 'Jump to a page or trigger an admin action...'
            }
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
          <kbd>ESC</kbd>
        </div>

        <div className="cmd-list">
          {filtered.length === 0 ? (
            <div className="cmd-empty">
              {fr ? 'Aucune action trouvée.' : 'No matching commands.'}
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
                {action.hint && <span className="badge badge-neutral">{action.hint}</span>}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
