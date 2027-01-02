import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileSignature,
  MessageCircle,
  Receipt,
  RefreshCw,
  TrendingUp,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import type {
  AiProposedAction,
  AiProposedBillPay,
  AiProposedContractDraft,
  AiProposedContractPayout,
  AiProposedExpense,
  AiProposedIncome,
  AiProposedMaintenance,
  AiProposedNavigate,
  AiProposedWalletTx,
  ClientContract,
  ContractDraftInput,
  ExpenseCategory,
  ExtraIncomeSource,
  Language,
  MaintenanceCategory,
  MaintenancePriority,
  MoneyCategory,
  MoneyTxType,
  NavTab,
} from '../types';
import { useApp } from '../context/AppContext';
import { tr } from '../utils/i18n';
import { DEFAULT_HOUSE_RULE_IDS } from '../data/houseRules';
import {
  addDaysIso,
  computeContractEarnings,
  computeNightsCount,
  DEFAULT_AIRBNB_HOST_FEE_PCT,
  DEFAULT_AIRBNB_VAT_PCT,
  findContractDateConflicts,
  isValidDateStr,
} from '../utils/contractMath';
import { formatDate } from '../utils/currency';

export interface AiActionResultMeta {
  shareUrl?: string;
  shareToken?: string;
  guestName?: string;
  guestPhone?: string;
  summary?: string;
}

interface AiActionCardsProps {
  action: AiProposedAction;
  status: 'pending' | 'executed' | 'dismissed';
  resultMeta?: AiActionResultMeta;
  fr: boolean;
  language?: Language;
  contracts: ClientContract[];
  onExecuteDone: (meta?: AiActionResultMeta) => void;
  onDismiss: () => void;
  onNavigate?: (tab: NavTab, subTab?: string) => void;
  onOpenContractDraft?: (draft: ContractDraftInput) => void;
  onRefreshHub?: () => Promise<void>;
  onPreviewContract?: (shareToken: string) => void;
  onNotify?: (kind: 'ok' | 'err', text: string) => void;
}

function resolveLang(language: Language | undefined, fr: boolean): Language {
  if (language) return language;
  if (typeof document !== 'undefined' && document.documentElement.lang === 'ar') return 'ar';
  return fr ? 'fr' : 'en';
}

const NL_CATEGORIES: Array<{ id: MoneyCategory; fr: string; en: string; ar: string }> = [
  { id: 'dining', fr: 'Restaurants & Cafés', en: 'Dining & Cafés', ar: 'مطاعم ومقاهي' },
  { id: 'groceries', fr: 'Courses', en: 'Groceries', ar: 'بقالة وتسوق غذائي' },
  { id: 'transport', fr: 'Transport & Essence', en: 'Transport & Fuel', ar: 'نقل ووقود' },
  { id: 'bills', fr: 'Factures & Télécom', en: 'Bills & Telecom', ar: 'فواتير واتصالات' },
  { id: 'housing', fr: 'Logement & Loyer', en: 'Housing', ar: 'سكن وإيجار' },
  { id: 'shopping', fr: 'Shopping', en: 'Shopping', ar: 'تسوق' },
  { id: 'health', fr: 'Santé & Sport', en: 'Health', ar: 'صحة ورياضة' },
  { id: 'subscriptions', fr: 'Abonnements', en: 'Subscriptions', ar: 'اشتراكات' },
  { id: 'taxes', fr: 'Impôts & Taxes', en: 'Taxes', ar: 'ضرائب ورسوم' },
  { id: 'family', fr: 'Famille', en: 'Family', ar: 'عائلة' },
  { id: 'travel', fr: 'Voyages', en: 'Travel', ar: 'سفر' },
  { id: 'business', fr: 'Business / Pro', en: 'Business', ar: 'عمل ومصاريف مهنية' },
  { id: 'marrakechhost', fr: 'MarrakechHost', en: 'MarrakechHost', ar: 'مراكش هوست' },
  { id: 'salary', fr: 'Salaire', en: 'Salary', ar: 'راتب' },
  { id: 'freelance', fr: 'Freelance', en: 'Freelance', ar: 'عمل حر' },
  { id: 'refund', fr: 'Remboursement', en: 'Refund', ar: 'استرداد' },
  { id: 'transfer', fr: 'Virement interne', en: 'Transfer', ar: 'تحويل داخلي' },
  { id: 'other', fr: 'Autre', en: 'Other', ar: 'أخرى' },
];

const EXP_CATEGORIES: Array<{ id: ExpenseCategory; fr: string; en: string; ar: string }> = [
  { id: 'cleaning', fr: 'Ménage', en: 'Cleaning', ar: 'تنظيف' },
  { id: 'utilities', fr: 'Eau / Électricité', en: 'Utilities', ar: 'ماء وكهرباء' },
  { id: 'internet', fr: 'Internet / Wi-Fi', en: 'Internet', ar: 'إنترنت / واي فاي' },
  { id: 'supplies', fr: 'Fournitures', en: 'Supplies', ar: 'مستلزمات' },
  { id: 'maintenance', fr: 'Maintenance', en: 'Maintenance', ar: 'صيانة' },
  { id: 'syndic', fr: 'Syndic', en: 'HOA / Syndic', ar: 'سانديك / رسوم الإقامة' },
  { id: 'insurance', fr: 'Assurance', en: 'Insurance', ar: 'تأمين' },
  { id: 'tax', fr: 'Taxes', en: 'Tax', ar: 'ضرائب' },
  { id: 'management', fr: 'Gestion', en: 'Management', ar: 'إدارة' },
  { id: 'other', fr: 'Autre', en: 'Other', ar: 'أخرى' },
];

const INC_SOURCES: Array<{ id: ExtraIncomeSource; fr: string; en: string; ar: string }> = [
  { id: 'airbnb_cancellation', fr: 'Annulation Airbnb', en: 'Airbnb Cancellation', ar: 'إلغاء Airbnb' },
  { id: 'airbnb_adjustment', fr: 'Ajustement Airbnb', en: 'Airbnb Adjustment', ar: 'تعديل Airbnb' },
  { id: 'direct_cancellation', fr: 'Annulation directe', en: 'Direct Cancellation', ar: 'إلغاء مباشر' },
  { id: 'other', fr: 'Autre revenu', en: 'Other Income', ar: 'دخل إضافي آخر' },
];

const MAINT_CATEGORIES: Array<{ id: MaintenanceCategory; fr: string; en: string; ar: string }> = [
  { id: 'hvac', fr: 'Climatisation / Chauffage', en: 'HVAC / AC', ar: 'تكييف وتدفئة' },
  { id: 'plumbing', fr: 'Plomberie', en: 'Plumbing', ar: 'سباكة' },
  { id: 'electrical', fr: 'Électricité', en: 'Electrical', ar: 'كهرباء' },
  { id: 'carpentry', fr: 'Menuiserie / Serrures', en: 'Carpentry', ar: 'نجارة وأقفال' },
  { id: 'painting', fr: 'Peinture', en: 'Painting', ar: 'طلاء' },
  { id: 'security', fr: 'Sécurité', en: 'Security', ar: 'أمن' },
  { id: 'elevator', fr: 'Ascenseur', en: 'Elevator', ar: 'مصعد' },
  { id: 'general', fr: 'Général', en: 'General', ar: 'عام' },
];

const DEFAULT_AI_TERMS_FR = `Conditions générales du séjour :
1. Le présent contrat confirme la mise à disposition privée du logement aux dates convenues.
2. Une pièce d’identité valide (CIN ou Passeport) doit être déposée lors de la signature électronique.
3. MarrakechHost ne stocke pas votre pièce d’identité dans sa base PostgreSQL : la vérification est traitée par notre partenaire KYC certifié (Loi 09-08).
4. Arrivée 15h · Départ 12h. Tout départ tardif non validé pourra être facturé.
5. L’acceptation du règlement intérieur est obligatoire pour confirmer l’accès au logement.`;

const DEFAULT_AI_TERMS_EN = `General Stay Agreement Terms:
1. This contract confirms private use of the property for the agreed stay dates.
2. A valid ID document (CIN or Passport) must be provided during electronic signing.
3. MarrakechHost does not store your ID document in PostgreSQL: verification is processed by our certified KYC partner (Law 09-08).
4. Check-in 3 PM · Check-out 12 PM. Unauthorized late check-outs may incur a fee.
5. Accepting house rules is mandatory to confirm access.`;

const DEFAULT_AI_TERMS_AR = `الشروط العامة للإقامة:
1. يؤكد هذا العقد تخصيص العقار للاستخدام الخاص خلال التواريخ المتفق عليها.
2. يجب تقديم وثيقة هوية سارية (البطاقة الوطنية أو جواز السفر) عند التوقيع الإلكتروني.
3. لا تخزّن MarrakechHost وثيقة هويتك في قاعدة بيانات PostgreSQL: تتم عملية التحقق عبر شريك التحقق المعتمد (القانون 09-08).
4. تسجيل الوصول الساعة 15:00 · المغادرة الساعة 12:00. قد تُفرض رسوم على المغادرة المتأخرة غير المصرح بها.
5. الموافقة على قواعد المنزل إلزامية لتأكيد الدخول إلى العقار.`;

export const AiActionCard: React.FC<AiActionCardsProps> = ({ action, language, fr, ...rest }) => {
  const lang = resolveLang(language, fr);
  if (action.kind === 'navigate') return <NavigateCard action={action} lang={lang} {...rest} />;
  if (action.kind === 'contract.draft') return <ContractDraftCard action={action} lang={lang} {...rest} />;
  if (action.kind === 'wallet.tx') return <WalletTxCard action={action} lang={lang} {...rest} />;
  if (action.kind === 'expense.create') return <ExpenseCard action={action} lang={lang} {...rest} />;
  if (action.kind === 'income.create') return <IncomeCard action={action} lang={lang} {...rest} />;
  if (action.kind === 'maintenance.create') return <MaintenanceCard action={action} lang={lang} {...rest} />;
  if (action.kind === 'bill.pay') return <BillPayCard action={action} lang={lang} {...rest} />;
  if (action.kind === 'contract.payout') return <ContractPayoutCard action={action} lang={lang} {...rest} />;
  return null;
};

const NavigateCard: React.FC<{
  action: AiProposedNavigate;
  lang: Language;
  onNavigate?: (tab: NavTab, subTab?: string) => void;
}> = ({ action, lang, onNavigate }) => {
  if (!onNavigate) return null;
  return (
    <button
      type="button"
      className="mh-ai-nav-chip"
      onClick={() => onNavigate(action.tab, action.subTab)}
    >
      <ArrowRight size={13} />
      <span>
        {action.label ||
          tr(lang, `Ouvrir ${action.tab}`, `Open ${action.tab}`, `فتح ${action.tab}`)}
      </span>
    </button>
  );
};

const ContractDraftCard: React.FC<{
  action: AiProposedContractDraft;
  status: 'pending' | 'executed' | 'dismissed';
  resultMeta?: AiActionResultMeta;
  lang: Language;
  contracts: ClientContract[];
  onExecuteDone: (meta?: AiActionResultMeta) => void;
  onDismiss: () => void;
  onOpenContractDraft?: (draft: ContractDraftInput) => void;
  onRefreshHub?: () => Promise<void>;
  onPreviewContract?: (shareToken: string) => void;
  onNotify?: (kind: 'ok' | 'err', text: string) => void;
}> = ({
  action,
  status,
  resultMeta,
  lang,
  contracts,
  onExecuteDone,
  onDismiss,
  onOpenContractDraft,
  onRefreshHub,
  onPreviewContract,
  onNotify,
}) => {
  const { state } = useApp();
  const properties = useMemo(() => state.properties ?? [], [state.properties]);
  const [draft, setDraft] = useState<AiProposedContractDraft>(action);
  const [creating, setCreating] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [copied, setCopied] = useState(false);

  const selectedProp = useMemo(
    () => properties.find((p) => p.id === draft.propertyId) ?? properties[0],
    [properties, draft.propertyId]
  );

  const nights = useMemo(() => {
    if (!isValidDateStr(draft.startDate) || !isValidDateStr(draft.endDate) || draft.endDate <= draft.startDate) return 0;
    return computeNightsCount(draft.startDate, draft.endDate);
  }, [draft.startDate, draft.endDate]);

  const conflicts = useMemo(() => {
    if (!draft.propertyId || !isValidDateStr(draft.startDate) || !isValidDateStr(draft.endDate) || draft.endDate <= draft.startDate) {
      return [];
    }
    return findContractDateConflicts(contracts, draft.propertyId, draft.startDate, draft.endDate);
  }, [contracts, draft.propertyId, draft.startDate, draft.endDate]);

  const earnings = useMemo(
    () =>
      computeContractEarnings({
        rentMad: draft.rentMad,
        bookingSource: draft.bookingSource,
        feeRatePct: DEFAULT_AIRBNB_HOST_FEE_PCT,
        vatRatePct: DEFAULT_AIRBNB_VAT_PCT,
      }),
    [draft.rentMad, draft.bookingSource]
  );

  if (status === 'dismissed') {
    return (
      <div className="mh-ai-action-card dismissed">
        <span>
          {tr(lang, 'Brouillon de contrat annulé.', 'Contract draft cancelled.', 'تم إلغاء مسودة العقد.')}
        </span>
      </div>
    );
  }

  if (status === 'executed') {
    const shareUrl = resultMeta?.shareUrl || '';
    const waDigits = (resultMeta?.guestPhone || '').replace(/[^\d]/g, '');
    const waText = encodeURIComponent(
      tr(
        lang,
        `Bonjour ${resultMeta?.guestName || ''},\n\nVoici votre lien sécurisé MarrakechHost pour consulter votre contrat et compléter votre vérification d'identité :\n${shareUrl}\n\nArrivée : 15h · Départ : 12h.`,
        `Hello ${resultMeta?.guestName || ''},\n\nHere is your secure MarrakechHost link to review your contract and complete ID verification:\n${shareUrl}\n\nCheck-in: 3 PM · Check-out: 12 PM.`,
        `مرحبًا ${resultMeta?.guestName || ''}،\n\nإليك رابطك الآمن من MarrakechHost لمراجعة عقدك وإتمام التحقق من الهوية:\n${shareUrl}\n\nتسجيل الوصول: 15:00 · المغادرة: 12:00.`
      )
    );
    return (
      <div className="mh-ai-action-card done-col">
        <div className="mh-ai-done-row">
          <CheckCircle2 size={15} color="#059669" />
          <span>
            {resultMeta?.summary ||
              tr(
                lang,
                'Contrat créé et prêt à être envoyé !',
                'Contract created and ready to send!',
                'تم إنشاء العقد وهو جاهز للإرسال!'
              )}
          </span>
        </div>
        {shareUrl && (
          <div className="mh-ai-share-row">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(shareUrl);
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 1600);
                } catch {
                  // ignore clipboard failure
                }
              }}
            >
              {copied ? <Check size={12} /> : <Copy size={12} />}
              <span>
                {copied
                  ? tr(lang, 'Lien copié', 'Copied', 'تم النسخ')
                  : tr(lang, 'Copier le lien', 'Copy link', 'نسخ الرابط')}
              </span>
            </button>
            <a
              href={`https://wa.me/${waDigits}?text=${waText}`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-primary btn-sm"
              style={{ textDecoration: 'none' }}
            >
              <MessageCircle size={12} />
              <span>{tr(lang, 'WhatsApp', 'WhatsApp', 'واتساب')}</span>
            </a>
            {resultMeta?.shareToken && onPreviewContract && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => onPreviewContract(resultMeta.shareToken!)}
              >
                <ExternalLink size={12} />
                <span>{tr(lang, 'Aperçu', 'Preview', 'معاينة')}</span>
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  const handlePropertyChange = (nextPropId: string) => {
    const p = properties.find((x) => x.id === nextPropId);
    const rate = p?.nightlyRateMad ?? 0;
    const nextRent = p ? (rate > 0 && nights > 0 ? rate * nights : p.baseRentMad) : draft.rentMad;
    setDraft({
      ...draft,
      propertyId: nextPropId,
      propertyName: p?.name || '',
      rentMad: nextRent,
      contractType: p?.type === 'private_room' ? 'private_room' : 'villa_rental',
    });
  };

  const handleCreateDirect = async () => {
    setErrorMsg('');
    if (!draft.guestName.trim()) {
      setErrorMsg(tr(lang, 'Entrez le nom du client.', 'Enter the guest name.', 'أدخل اسم الضيف.'));
      return;
    }
    if (!draft.guestPhone?.trim() && !draft.guestEmail?.trim()) {
      setErrorMsg(
        tr(
          lang,
          'Ajoutez un WhatsApp ou un email.',
          'Add a WhatsApp phone or email.',
          'أضف رقم واتساب أو بريدًا إلكترونيًا.'
        )
      );
      return;
    }
    if (conflicts.length > 0) {
      setErrorMsg(
        tr(
          lang,
          'Ces dates chevauchent un autre contrat.',
          'These dates overlap another contract.',
          'هذه التواريخ تتعارض مع عقد آخر.'
        )
      );
      return;
    }
    setCreating(true);
    try {
      const propName = selectedProp?.name || draft.propertyName;
      const res = await fetch('/api/admin/clients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          kind: 'contract.send',
          guestName: draft.guestName.trim(),
          guestPhone: (draft.guestPhone || '').trim(),
          guestEmail: (draft.guestEmail || '').trim(),
          propertyId: draft.propertyId,
          propertyName: propName,
          contractType: draft.contractType || (selectedProp?.type === 'private_room' ? 'private_room' : 'villa_rental'),
          title:
            draft.title ||
            tr(
              lang,
              `Contrat de séjour — ${propName}`,
              `Stay Agreement — ${propName}`,
              `عقد إقامة — ${propName}`
            ),
          startDate: draft.startDate,
          endDate: draft.endDate,
          rentMad: draft.rentMad,
          depositMad: draft.requireDeposit ? draft.depositMad || 0 : 0,
          adultsCount: draft.adultsCount,
          childrenCount: draft.childrenCount,
          bookingSource: draft.bookingSource,
          platformFeeRate: draft.bookingSource === 'airbnb' ? DEFAULT_AIRBNB_HOST_FEE_PCT : 0,
          platformFeeVatRate: draft.bookingSource === 'airbnb' ? DEFAULT_AIRBNB_VAT_PCT : 0,
          termsText:
            lang === 'ar'
              ? DEFAULT_AI_TERMS_AR
              : lang === 'fr'
                ? DEFAULT_AI_TERMS_FR
                : DEFAULT_AI_TERMS_EN,
          houseRuleIds: DEFAULT_HOUSE_RULE_IDS,
          expiryDays: 30,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        contract?: ClientContract;
        message?: string;
        error?: string;
      };
      if (!res.ok || !json.contract) {
        setErrorMsg(
          json.message ||
            tr(lang, 'Impossible de créer le contrat.', 'Could not create contract.', 'تعذّر إنشاء العقد.')
        );
        return;
      }
      const origin = window.location.origin;
      const shareToken = json.contract.shareToken || undefined;
      const shareUrl = shareToken ? `${origin}/?contract=${shareToken}` : '';
      onNotify?.(
        'ok',
        tr(
          lang,
          `Contrat créé pour ${draft.guestName}`,
          `Contract created for ${draft.guestName}`,
          `تم إنشاء عقد لـ ${draft.guestName}`
        )
      );
      if (onRefreshHub) await onRefreshHub();
      onExecuteDone({
        shareUrl,
        shareToken,
        guestName: draft.guestName.trim(),
        guestPhone: (draft.guestPhone || '').trim(),
        summary: tr(
          lang,
          `Contrat créé pour ${draft.guestName} (${nights} nuit(s) · ${draft.rentMad} MAD)`,
          `Contract created for ${draft.guestName} (${nights} night(s) · ${draft.rentMad} MAD)`,
          `تم إنشاء عقد لـ ${draft.guestName} (${nights} ليلة/ليالٍ · ${draft.rentMad} د.م.)`
        ),
      });
    } catch {
      setErrorMsg(
        tr(lang, 'Erreur réseau. Réessayez.', 'Network error. Please retry.', 'خطأ في الشبكة. أعد المحاولة.')
      );
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="mh-ai-action-card contract">
      <div className="mh-ai-action-head">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 800, color: '#FF385C' }}>
          <FileSignature size={14} />
          {tr(lang, 'Contrat / Réservation', 'Contract / Reservation', 'عقد / حجز')}
        </span>
        <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
          {nights > 0 ? `${nights} ${tr(lang, 'nuit(s)', 'night(s)', 'ليلة/ليالٍ')}` : ''}
        </span>
      </div>

      {conflicts.length > 0 && (
        <div className="mh-ai-inline-warn">
          <AlertTriangle size={13} style={{ flexShrink: 0 }} />
          <span>
            {tr(
              lang,
              `Conflit avec ${conflicts[0].userName || 'un client'} (${formatDate(conflicts[0].startDate, 'fr')} → ${formatDate(conflicts[0].endDate, 'fr')}).`,
              `Overlaps with ${conflicts[0].userName || 'a guest'} (${formatDate(conflicts[0].startDate, 'en')} → ${formatDate(conflicts[0].endDate, 'en')}).`,
              `تعارض مع ${conflicts[0].userName || 'ضيف'} (${formatDate(conflicts[0].startDate, 'ar')} ← ${formatDate(conflicts[0].endDate, 'ar')}).`
            )}
          </span>
        </div>
      )}

      <div className="mh-ai-action-grid">
        <select
          className="select"
          value={draft.propertyId}
          onChange={(e) => handlePropertyChange(e.target.value)}
          aria-label={tr(lang, 'Logement', 'Property', 'العقار')}
          style={{ gridColumn: '1 / -1' }}
        >
          {properties.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
        <input
          className="input"
          placeholder={tr(lang, 'Nom complet du client *', 'Guest full name *', 'الاسم الكامل للضيف *')}
          value={draft.guestName}
          onChange={(e) => setDraft({ ...draft, guestName: e.target.value })}
        />
        <input
          className="input"
          dir="ltr"
          placeholder="+212 6 00 00 00 00"
          value={draft.guestPhone || ''}
          onChange={(e) => setDraft({ ...draft, guestPhone: e.target.value })}
        />
        <input
          type="date"
          className="input"
          dir="ltr"
          value={draft.startDate}
          onChange={(e) => {
            const ns = e.target.value;
            if (!isValidDateStr(ns)) return setDraft({ ...draft, startDate: ns });
            const nextEnd = draft.endDate > ns ? draft.endDate : addDaysIso(ns, 1);
            const nextNights = computeNightsCount(ns, nextEnd);
            const rate = selectedProp?.nightlyRateMad ?? 0;
            const nextRent = rate > 0 ? rate * nextNights : draft.rentMad;
            setDraft({ ...draft, startDate: ns, endDate: nextEnd, rentMad: nextRent });
          }}
          aria-label={tr(lang, 'Arrivée', 'Check-in', 'تاريخ الوصول')}
        />
        <input
          type="date"
          className="input"
          dir="ltr"
          min={isValidDateStr(draft.startDate) ? addDaysIso(draft.startDate, 1) : undefined}
          value={draft.endDate}
          onChange={(e) => {
            const nextEnd = e.target.value;
            if (!isValidDateStr(nextEnd)) return;
            if (isValidDateStr(draft.startDate) && nextEnd > draft.startDate) {
              const nextNights = computeNightsCount(draft.startDate, nextEnd);
              const rate = selectedProp?.nightlyRateMad ?? 0;
              const nextRent = rate > 0 ? rate * nextNights : draft.rentMad;
              setDraft({ ...draft, endDate: nextEnd, rentMad: nextRent });
            }
          }}
          aria-label={tr(lang, 'Départ (check-out)', 'Check-out', 'تاريخ المغادرة')}
        />
        <input
          type="number"
          min={0}
          className="input num"
          dir="ltr"
          value={String(draft.rentMad)}
          onChange={(e) => setDraft({ ...draft, rentMad: Math.max(0, Number(e.target.value) || 0) })}
          placeholder="MAD"
          aria-label={tr(lang, 'Montant MAD', 'Amount MAD', 'المبلغ (د.م.)')}
        />
        <select
          className="select"
          value={draft.bookingSource}
          onChange={(e) => setDraft({ ...draft, bookingSource: e.target.value === 'airbnb' ? 'airbnb' : 'direct' })}
        >
          <option value="direct">{tr(lang, 'Direct (0% frais)', 'Direct (0% fee)', 'مباشر (0% عمولة)')}</option>
          <option value="airbnb">{tr(lang, 'Airbnb (18,6%)', 'Airbnb (18.6%)', 'Airbnb (18.6%)')}</option>
        </select>
      </div>

      <div className="mh-ai-mini-meta">
        <span>
          <Calendar size={11} />{' '}
          {tr(lang, 'Départ 12h le', 'Check-out 12 PM:', 'المغادرة الساعة 12:00:')}{' '}
          <strong>{isValidDateStr(draft.endDate) ? formatDate(draft.endDate, lang) : '—'}</strong>
        </span>
        <span>
          {tr(lang, 'Net hôte :', 'Host net:', 'صافي المضيف:')}{' '}
          <strong dir="ltr" style={{ color: '#059669' }}>{earnings.netPayoutMad} {lang === 'ar' ? 'د.م.' : 'MAD'}</strong>
        </span>
      </div>

      {errorMsg && <div className="mh-ai-inline-err">{errorMsg}</div>}

      <div className="mh-ai-action-foot">
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={onDismiss}
          disabled={creating}
          aria-label={tr(lang, 'Annuler', 'Cancel', 'إلغاء')}
        >
          <X size={13} />
        </button>
        {onOpenContractDraft && (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={creating}
            onClick={() =>
              onOpenContractDraft({
                propertyId: draft.propertyId,
                startDate: draft.startDate,
                endDate: draft.endDate,
                guestName: draft.guestName,
                guestPhone: draft.guestPhone,
                guestEmail: draft.guestEmail,
                adultsCount: draft.adultsCount,
                childrenCount: draft.childrenCount,
                rentMad: draft.rentMad,
                bookingSource: draft.bookingSource,
                requireDeposit: draft.requireDeposit,
                depositMad: draft.depositMad,
                title: draft.title,
                contractType: draft.contractType,
              })
            }
          >
            <ExternalLink size={12} />
            <span>{tr(lang, 'Formulaire', 'Open form', 'فتح النموذج')}</span>
          </button>
        )}
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={creating || conflicts.length > 0 || !draft.propertyId}
          onClick={() => void handleCreateDirect()}
        >
          {creating ? <RefreshCw size={13} className="spin" /> : <FileSignature size={13} />}
          <span>{tr(lang, 'Créer & lien', 'Create & link', 'إنشاء ورابط')}</span>
        </button>
      </div>
    </div>
  );
};

const WalletTxCard: React.FC<{
  action: AiProposedWalletTx;
  status: 'pending' | 'executed' | 'dismissed';
  lang: Language;
  onExecuteDone: (meta?: AiActionResultMeta) => void;
  onDismiss: () => void;
}> = ({ action, status, lang, onExecuteDone, onDismiss }) => {
  const { state, addMoneyTransaction } = useApp();
  const activeAccounts = (state.moneyAccounts ?? []).filter((a) => !a.isArchived);
  const [draft, setDraft] = useState<AiProposedWalletTx>(action);
  const [saving, setSaving] = useState(false);

  if (status === 'executed') {
    const sign = draft.type === 'expense' ? '-' : draft.type === 'income' ? '+' : '⇄ ';
    return (
      <div className="mh-ai-action-card done">
        <CheckCircle2 size={15} color="#059669" />
        <span>
          {tr(
            lang,
            `Enregistré : ${sign}${draft.amount} MAD (${draft.title}).`,
            `Saved: ${sign}${draft.amount} MAD (${draft.title}).`,
            `تم الحفظ: ${sign}${draft.amount} د.م. (${draft.title}).`
          )}
        </span>
      </div>
    );
  }
  if (status === 'dismissed') {
    return (
      <div className="mh-ai-action-card dismissed">
        <span>{tr(lang, 'Proposition annulée.', 'Proposal cancelled.', 'تم إلغاء الاقتراح.')}</span>
      </div>
    );
  }

  const toneColor = draft.type === 'income' ? '#059669' : draft.type === 'expense' ? '#e11d48' : '#4f46e5';
  return (
    <div className="mh-ai-action-card">
      <div className="mh-ai-action-head">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 800, color: toneColor }}>
          <Wallet size={14} />
          {draft.type === 'income'
            ? tr(lang, 'Revenu proposé', 'Proposed Income', 'دخل مقترح')
            : draft.type === 'expense'
              ? tr(lang, 'Dépense proposée', 'Proposed Expense', 'مصروف مقترح')
              : tr(lang, 'Virement proposé', 'Proposed Transfer', 'تحويل مقترح')}
        </span>
      </div>
      <div className="mh-ai-action-grid">
        <input className="input" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
        <input
          type="number"
          step="0.01"
          min="0.01"
          className="input num"
          dir="ltr"
          value={String(draft.amount)}
          onChange={(e) => setDraft({ ...draft, amount: Number(e.target.value) || 0 })}
        />
        <select className="select" value={draft.accountId} onChange={(e) => setDraft({ ...draft, accountId: e.target.value })}>
          {activeAccounts.map((a) => (
            <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>
          ))}
        </select>
        {draft.type === 'transfer' ? (
          <select
            className="select"
            value={draft.toAccountId || ''}
            onChange={(e) => setDraft({ ...draft, toAccountId: e.target.value })}
          >
            {activeAccounts
              .filter((a) => a.id !== draft.accountId)
              .map((a) => (
                <option key={a.id} value={a.id}>→ {a.name}</option>
              ))}
          </select>
        ) : (
          <select
            className="select"
            value={draft.category}
            onChange={(e) => setDraft({ ...draft, category: e.target.value as MoneyCategory })}
          >
            {NL_CATEGORIES.filter((c) => c.id !== 'transfer').map((c) => (
              <option key={c.id} value={c.id}>{c[lang]}</option>
            ))}
          </select>
        )}
      </div>
      <div className="mh-ai-action-foot">
        <button type="button" className="btn btn-secondary btn-sm" onClick={onDismiss} disabled={saving}>
          <X size={13} />
          <span>{tr(lang, 'Annuler', 'Cancel', 'إلغاء')}</span>
        </button>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={saving || draft.amount <= 0 || !draft.accountId || (draft.type === 'transfer' && (!draft.toAccountId || draft.toAccountId === draft.accountId))}
          onClick={async () => {
            setSaving(true);
            try {
              const ok = await addMoneyTransaction({
                type: draft.type as MoneyTxType,
                accountId: draft.accountId,
                toAccountId: draft.type === 'transfer' ? draft.toAccountId || null : null,
                category: draft.type === 'transfer' ? 'transfer' : (draft.category as MoneyCategory),
                title: draft.title.trim() || draft.category,
                amount: draft.amount,
                status: draft.status || 'completed',
                date: draft.date,
                month: draft.date.slice(0, 7),
                merchant: draft.merchant || '',
                notes:
                  draft.notes ||
                  tr(
                    lang,
                    'Ajouté via MarrakechHost AI',
                    'Logged via MarrakechHost AI',
                    'أُضيف عبر مساعد MarrakechHost الذكي'
                  ),
              });
              if (ok) onExecuteDone();
            } finally {
              setSaving(false);
            }
          }}
        >
          {saving ? <RefreshCw size={13} className="spin" /> : <CheckCircle2 size={13} />}
          <span>{tr(lang, 'Confirmer', 'Confirm', 'تأكيد')}</span>
        </button>
      </div>
    </div>
  );
};

const ExpenseCard: React.FC<{
  action: AiProposedExpense;
  status: 'pending' | 'executed' | 'dismissed';
  lang: Language;
  onExecuteDone: (meta?: AiActionResultMeta) => void;
  onDismiss: () => void;
}> = ({ action, status, lang, onExecuteDone, onDismiss }) => {
  const { state, addExpense } = useApp();
  const properties = state.properties ?? [];
  const [draft, setDraft] = useState<AiProposedExpense>(action);

  if (status === 'executed') {
    return (
      <div className="mh-ai-action-card done">
        <CheckCircle2 size={15} color="#059669" />
        <span>
          {tr(
            lang,
            `Dépense enregistrée : -${draft.amountMad} MAD (${draft.title})`,
            `Expense saved: -${draft.amountMad} MAD (${draft.title})`,
            `تم تسجيل المصروف: -${draft.amountMad} د.م. (${draft.title})`
          )}
        </span>
      </div>
    );
  }
  if (status === 'dismissed') {
    return (
      <div className="mh-ai-action-card dismissed">
        <span>{tr(lang, 'Annulé.', 'Cancelled.', 'تم الإلغاء.')}</span>
      </div>
    );
  }

  return (
    <div className="mh-ai-action-card">
      <div className="mh-ai-action-head">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 800, color: '#e11d48' }}>
          <Receipt size={14} />
          {tr(lang, 'Dépense logement', 'Property Expense', 'مصروف عقار')}
        </span>
      </div>
      <div className="mh-ai-action-grid">
        <input className="input" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
        <input
          type="number"
          min="1"
          className="input num"
          dir="ltr"
          value={String(draft.amountMad)}
          onChange={(e) => setDraft({ ...draft, amountMad: Math.max(0, Number(e.target.value) || 0) })}
        />
        <select className="select" value={draft.propertyId} onChange={(e) => setDraft({ ...draft, propertyId: e.target.value })}>
          {properties.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
        <select
          className="select"
          value={draft.category}
          onChange={(e) => setDraft({ ...draft, category: e.target.value as ExpenseCategory })}
        >
          {EXP_CATEGORIES.map((c) => (
            <option key={c.id} value={c.id}>{c[lang]}</option>
          ))}
        </select>
      </div>
      <div className="mh-ai-action-foot">
        <button type="button" className="btn btn-secondary btn-sm" onClick={onDismiss}>
          {tr(lang, 'Annuler', 'Cancel', 'إلغاء')}
        </button>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={draft.amountMad <= 0 || !draft.propertyId}
          onClick={() => {
            addExpense({
              propertyId: draft.propertyId,
              category: draft.category,
              title: draft.title.trim() || draft.category,
              amountMad: draft.amountMad,
              date: draft.date,
              month: draft.date.slice(0, 7),
              vendor: draft.vendor || '',
              notes:
                draft.notes ||
                tr(
                  lang,
                  'Ajouté via MarrakechHost AI',
                  'Logged via MarrakechHost AI',
                  'أُضيف عبر مساعد MarrakechHost الذكي'
                ),
            });
            onExecuteDone();
          }}
        >
          <CheckCircle2 size={13} />
          <span>{tr(lang, 'Enregistrer', 'Save', 'حفظ')}</span>
        </button>
      </div>
    </div>
  );
};

const IncomeCard: React.FC<{
  action: AiProposedIncome;
  status: 'pending' | 'executed' | 'dismissed';
  lang: Language;
  onExecuteDone: (meta?: AiActionResultMeta) => void;
  onDismiss: () => void;
}> = ({ action, status, lang, onExecuteDone, onDismiss }) => {
  const { state, addExtraIncome } = useApp();
  const properties = state.properties ?? [];
  const [draft, setDraft] = useState<AiProposedIncome>(action);
  const [saving, setSaving] = useState(false);

  if (status === 'executed') {
    return (
      <div className="mh-ai-action-card done">
        <CheckCircle2 size={15} color="#059669" />
        <span>
          {tr(
            lang,
            `Revenu ajouté : +${draft.amountMad} MAD (${draft.guestName})`,
            `Income added: +${draft.amountMad} MAD (${draft.guestName})`,
            `تمت إضافة الدخل: +${draft.amountMad} د.م. (${draft.guestName})`
          )}
        </span>
      </div>
    );
  }
  if (status === 'dismissed') {
    return (
      <div className="mh-ai-action-card dismissed">
        <span>{tr(lang, 'Annulé.', 'Cancelled.', 'تم الإلغاء.')}</span>
      </div>
    );
  }

  return (
    <div className="mh-ai-action-card">
      <div className="mh-ai-action-head">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 800, color: '#059669' }}>
          <TrendingUp size={14} />
          {tr(lang, 'Remboursement / Revenu extra', 'Refund / Extra Income', 'استرداد / دخل إضافي')}
        </span>
      </div>
      <div className="mh-ai-action-grid">
        <input className="input" value={draft.guestName} onChange={(e) => setDraft({ ...draft, guestName: e.target.value })} />
        <input
          type="number"
          min="1"
          className="input num"
          dir="ltr"
          value={String(draft.amountMad)}
          onChange={(e) => setDraft({ ...draft, amountMad: Math.max(0, Number(e.target.value) || 0) })}
        />
        <select className="select" value={draft.propertyId} onChange={(e) => setDraft({ ...draft, propertyId: e.target.value })}>
          {properties.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
        <select
          className="select"
          value={draft.source}
          onChange={(e) => setDraft({ ...draft, source: e.target.value as ExtraIncomeSource })}
        >
          {INC_SOURCES.map((s) => (
            <option key={s.id} value={s.id}>{s[lang]}</option>
          ))}
        </select>
      </div>
      <div className="mh-ai-action-foot">
        <button type="button" className="btn btn-secondary btn-sm" onClick={onDismiss} disabled={saving}>
          {tr(lang, 'Annuler', 'Cancel', 'إلغاء')}
        </button>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={saving || draft.amountMad <= 0 || !draft.propertyId}
          onClick={async () => {
            setSaving(true);
            try {
              const ok = await addExtraIncome({
                propertyId: draft.propertyId,
                guestName: draft.guestName.trim() || 'Airbnb',
                source: draft.source,
                amountMad: draft.amountMad,
                payoutStatus: draft.payoutStatus,
                date: draft.date,
                month: draft.date.slice(0, 7),
                reference: draft.reference || '',
                notes: draft.notes || '',
              });
              if (ok) onExecuteDone();
            } finally {
              setSaving(false);
            }
          }}
        >
          {saving ? <RefreshCw size={13} className="spin" /> : <CheckCircle2 size={13} />}
          <span>{tr(lang, 'Enregistrer', 'Save', 'حفظ')}</span>
        </button>
      </div>
    </div>
  );
};

const MaintenanceCard: React.FC<{
  action: AiProposedMaintenance;
  status: 'pending' | 'executed' | 'dismissed';
  lang: Language;
  onExecuteDone: (meta?: AiActionResultMeta) => void;
  onDismiss: () => void;
}> = ({ action, status, lang, onExecuteDone, onDismiss }) => {
  const { state, addMaintenanceTicket } = useApp();
  const properties = state.properties ?? [];
  const [draft, setDraft] = useState<AiProposedMaintenance>(action);

  if (status === 'executed') {
    return (
      <div className="mh-ai-action-card done">
        <CheckCircle2 size={15} color="#059669" />
        <span>
          {tr(
            lang,
            `Ticket créé : ${draft.title}`,
            `Ticket created: ${draft.title}`,
            `تم إنشاء التذكرة: ${draft.title}`
          )}
        </span>
      </div>
    );
  }
  if (status === 'dismissed') {
    return (
      <div className="mh-ai-action-card dismissed">
        <span>{tr(lang, 'Annulé.', 'Cancelled.', 'تم الإلغاء.')}</span>
      </div>
    );
  }

  return (
    <div className="mh-ai-action-card">
      <div className="mh-ai-action-head">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 800, color: '#d97706' }}>
          <Wrench size={14} />
          {tr(lang, 'Ticket maintenance', 'Maintenance Ticket', 'تذكرة صيانة')}
        </span>
      </div>
      <div className="mh-ai-action-grid">
        <input className="input" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} style={{ gridColumn: '1 / -1' }} />
        <select className="select" value={draft.propertyId} onChange={(e) => setDraft({ ...draft, propertyId: e.target.value })}>
          {properties.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
        <select
          className="select"
          value={draft.category}
          onChange={(e) => setDraft({ ...draft, category: e.target.value as MaintenanceCategory })}
        >
          {MAINT_CATEGORIES.map((c) => (
            <option key={c.id} value={c.id}>{c[lang]}</option>
          ))}
        </select>
        <select
          className="select"
          value={draft.priority}
          onChange={(e) => setDraft({ ...draft, priority: e.target.value as MaintenancePriority })}
        >
          <option value="urgent">{tr(lang, 'Urgent', 'Urgent', 'عاجلة')}</option>
          <option value="high">{tr(lang, 'Haute', 'High', 'عالية')}</option>
          <option value="medium">{tr(lang, 'Moyenne', 'Medium', 'متوسطة')}</option>
          <option value="low">{tr(lang, 'Basse', 'Low', 'منخفضة')}</option>
        </select>
        <input
          type="number"
          min={0}
          className="input num"
          dir="ltr"
          value={String(draft.costMad)}
          onChange={(e) => setDraft({ ...draft, costMad: Math.max(0, Number(e.target.value) || 0) })}
          placeholder={tr(lang, 'Coût (MAD)', 'Cost (MAD)', 'التكلفة (د.م.)')}
        />
      </div>
      <div className="mh-ai-action-foot">
        <button type="button" className="btn btn-secondary btn-sm" onClick={onDismiss}>
          {tr(lang, 'Annuler', 'Cancel', 'إلغاء')}
        </button>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={!draft.title.trim() || !draft.propertyId}
          onClick={() => {
            addMaintenanceTicket({
              propertyId: draft.propertyId,
              title: draft.title.trim(),
              description: draft.description || draft.title.trim(),
              category: draft.category,
              priority: draft.priority,
              status: 'open',
              reportedDate: draft.scheduledDate || new Date().toISOString().slice(0, 10),
              scheduledDate: draft.scheduledDate,
              technicianName: draft.technicianName || '',
              costMad: draft.costMad,
            });
            onExecuteDone();
          }}
        >
          <CheckCircle2 size={13} />
          <span>{tr(lang, 'Créer ticket', 'Create ticket', 'إنشاء التذكرة')}</span>
        </button>
      </div>
    </div>
  );
};

const BillPayCard: React.FC<{
  action: AiProposedBillPay;
  status: 'pending' | 'executed' | 'dismissed';
  lang: Language;
  onExecuteDone: (meta?: AiActionResultMeta) => void;
  onDismiss: () => void;
}> = ({ action, status, lang, onExecuteDone, onDismiss }) => {
  const { state, payMoneyBill } = useApp();
  const activeAccounts = (state.moneyAccounts ?? []).filter((a) => !a.isArchived);
  const [accountId, setAccountId] = useState(action.accountId);
  const [amount, setAmount] = useState(action.amount);
  const [saving, setSaving] = useState(false);

  if (status === 'executed') {
    return (
      <div className="mh-ai-action-card done">
        <CheckCircle2 size={15} color="#059669" />
        <span>
          {tr(
            lang,
            `Facture payée : ${action.billName} (-${amount} MAD)`,
            `Bill paid: ${action.billName} (-${amount} MAD)`,
            `تم دفع الفاتورة: ${action.billName} (-${amount} د.م.)`
          )}
        </span>
      </div>
    );
  }
  if (status === 'dismissed') {
    return (
      <div className="mh-ai-action-card dismissed">
        <span>{tr(lang, 'Annulé.', 'Cancelled.', 'تم الإلغاء.')}</span>
      </div>
    );
  }

  return (
    <div className="mh-ai-action-card">
      <div className="mh-ai-action-head">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 800, color: '#4f46e5' }}>
          <CalendarClock size={14} />
          {tr(
            lang,
            `Payer : ${action.billName}`,
            `Pay bill: ${action.billName}`,
            `دفع فاتورة: ${action.billName}`
          )}
        </span>
      </div>
      <div className="mh-ai-action-grid">
        <select className="select" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
          {activeAccounts.map((a) => (
            <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>
          ))}
        </select>
        <input
          type="number"
          step="0.01"
          min="0.01"
          className="input num"
          dir="ltr"
          value={String(amount)}
          onChange={(e) => setAmount(Number(e.target.value) || 0)}
        />
      </div>
      <div className="mh-ai-action-foot">
        <button type="button" className="btn btn-secondary btn-sm" onClick={onDismiss} disabled={saving}>
          {tr(lang, 'Annuler', 'Cancel', 'إلغاء')}
        </button>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={saving || amount <= 0 || !accountId}
          onClick={async () => {
            setSaving(true);
            try {
              const ok = await payMoneyBill(action.billId, {
                accountId,
                paidDate: action.paidDate,
                amount,
              });
              if (ok) onExecuteDone();
            } finally {
              setSaving(false);
            }
          }}
        >
          {saving ? <RefreshCw size={13} className="spin" /> : <CheckCircle2 size={13} />}
          <span>{tr(lang, 'Payer maintenant', 'Pay now', 'ادفع الآن')}</span>
        </button>
      </div>
    </div>
  );
};

const ContractPayoutCard: React.FC<{
  action: AiProposedContractPayout;
  status: 'pending' | 'executed' | 'dismissed';
  lang: Language;
  onExecuteDone: (meta?: AiActionResultMeta) => void;
  onDismiss: () => void;
  onRefreshHub?: () => Promise<void>;
  onNotify?: (kind: 'ok' | 'err', text: string) => void;
}> = ({ action, status, lang, onExecuteDone, onDismiss, onRefreshHub, onNotify }) => {
  const { refreshPortfolioSilent } = useApp();
  const [saving, setSaving] = useState(false);

  if (status === 'executed') {
    return (
      <div className="mh-ai-action-card done">
        <CheckCircle2 size={15} color="#059669" />
        <span>
          {action.status === 'paid'
            ? tr(
                lang,
                'Versement mis à jour (Reçu & crédité sur votre compte).',
                'Payout updated (Received & synced to bank account).',
                'تم تحديث الدفعة (مستلمة ومضافة إلى حسابك البنكي).'
              )
            : tr(
                lang,
                'Versement mis à jour (En attente).',
                'Payout updated (Pending).',
                'تم تحديث الدفعة (قيد الانتظار).'
              )}
        </span>
      </div>
    );
  }
  if (status === 'dismissed') {
    return (
      <div className="mh-ai-action-card dismissed">
        <span>{tr(lang, 'Annulé.', 'Cancelled.', 'تم الإلغاء.')}</span>
      </div>
    );
  }

  return (
    <div className="mh-ai-action-card">
      <div className="mh-ai-action-head">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 800, color: '#059669' }}>
          <Wallet size={14} />
          {tr(lang, 'Statut versement réservation', 'Reservation Payout Status', 'حالة دفعة الحجز')}
        </span>
      </div>
      <div style={{ fontSize: 12.6, color: 'var(--text-primary)' }}>
        <strong>{action.guestName}</strong> · {action.propertyName} —{' '}
        <strong className="num" dir="ltr">
          {action.amountMad} {lang === 'ar' ? 'د.م.' : 'MAD'}
        </strong>{' '}
        →{' '}
        <strong>
          {action.status === 'paid'
            ? tr(lang, 'Reçu (CIH Bank)', 'Received', 'مستلمة (CIH Bank)')
            : tr(lang, 'En attente', 'Pending', 'قيد الانتظار')}
        </strong>
      </div>
      <div className="mh-ai-action-foot">
        <button type="button" className="btn btn-secondary btn-sm" onClick={onDismiss} disabled={saving}>
          {tr(lang, 'Annuler', 'Cancel', 'إلغاء')}
        </button>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={saving}
          onClick={async () => {
            setSaving(true);
            try {
              const res = await fetch('/api/admin/clients', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'same-origin',
                body: JSON.stringify({
                  kind: 'contract.payout',
                  id: action.contractId,
                  status: action.status,
                }),
              });
              if (!res.ok) {
                onNotify?.(
                  'err',
                  tr(
                    lang,
                    'Échec de mise à jour du versement.',
                    'Failed to update payout.',
                    'فشل تحديث الدفعة.'
                  )
                );
                return;
              }
              await Promise.all([onRefreshHub?.(), refreshPortfolioSilent()]);
              onNotify?.(
                'ok',
                tr(
                  lang,
                  'Versement synchronisé dans Mon Argent !',
                  'Payout synced to My Wallet!',
                  'تمت مزامنة الدفعة مع محفظتي!'
                )
              );
              onExecuteDone();
            } finally {
              setSaving(false);
            }
          }}
        >
          {saving ? <RefreshCw size={13} className="spin" /> : <CheckCircle2 size={13} />}
          <span>{tr(lang, 'Confirmer', 'Confirm', 'تأكيد')}</span>
        </button>
      </div>
    </div>
  );
};
