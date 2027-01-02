import React from 'react';
import { Check, FileText, ShieldCheck, X } from 'lucide-react';
import type { ClientContract, Language } from '../types';
import { formatDate, formatMoney } from '../utils/currency';
import { getLocalizedHouseRule } from '../data/houseRules';
import { tr } from '../utils/i18n';

export interface PlatformLegalInfo {
  company: string;
  legalName?: string;
  aeNumber?: string;
  taxId?: string;
  businessTax?: string;
  city: string;
  address?: string;
  phone?: string;
  email?: string;
  ice?: string;
}

interface LegalContractDocumentProps {
  contract: ClientContract;
  platform: PlatformLegalInfo;
  language: Language;
  /** True only inside authenticated admin inspection — never on public links */
  showRawIdDoc?: boolean;
  /** True on public share links so full CIN/passport number is masked */
  maskGuestId?: boolean;
}

function getRefCode(id: string): string {
  const clean = id.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 8);
  return `MKH-${clean || 'DRAFT'}`;
}

function getContractTypeLabel(type: ClientContract['contractType'], lang: Language): string {
  switch (type) {
    case 'villa_rental':
      return tr(lang, 'Location saisonnière — Villa', 'Short-Term Villa Rental', 'كراء موسمي — فيلا');
    case 'private_room':
      return tr(lang, 'Chambre privée — Appartement partagé', 'Private Room — Shared Apartment', 'غرفة خاصة — شقة مشتركة');
    case 'short_stay':
      return tr(lang, 'Séjour courte durée', 'Short-Term Stay', 'إقامة قصيرة المدة');
    case 'long_term':
      return tr(lang, 'Bail résidentiel longue durée', 'Long-Term Residential Lease', 'عقد كراء سكني طويل المدة');
    case 'commercial':
      return tr(lang, 'Bail commercial', 'Commercial Lease', 'عقد كراء تجاري');
    default:
      return tr(lang, 'Contrat de séjour', 'Stay Agreement', 'عقد إقامة');
  }
}

export const LegalContractDocument: React.FC<LegalContractDocumentProps> = ({
  contract,
  platform,
  language,
  showRawIdDoc = false,
  maskGuestId = false,
}) => {
  const ar = language === 'ar';
  const t = (frText: string, enText: string, arText: string) => tr(language, frText, enText, arText);
  const rawCompany = platform.company?.trim() || 'MarrakechHost';
  const company = rawCompany.replace(/\bmenzil\b/gi, 'MarrakechHost');
  const legalName = platform.legalName?.trim() || '';
  const aeNumber = platform.aeNumber?.trim() || '';
  const taxId = platform.taxId?.trim() || '';
  const businessTax = platform.businessTax?.trim() || '';
  const city = platform.city?.trim() || (ar ? 'مراكش' : 'Marrakech');
  const ice = platform.ice?.trim() || '';
  const ref = getRefCode(contract.id);
  const rules = contract.houseRules ?? [];
  const hasRules = rules.length > 0 || Boolean(contract.customHouseRules?.trim());
  const hasDeposit = (contract.depositMad ?? 0) > 0;
  const idDisplay = maskGuestId
    ? contract.guestIdNumberMasked || (contract.guestIdNumber ? `••••${contract.guestIdNumber.slice(-3)}` : '—')
    : contract.guestIdNumber || contract.guestIdNumberMasked || '—';

  const nightsCount = (() => {
    if (!contract.startDate || !contract.endDate) return null;
    const diff = Math.round(
      (new Date(contract.endDate).getTime() - new Date(contract.startDate).getTime()) /
        (1000 * 60 * 60 * 24)
    );
    return diff > 0 ? diff : null;
  })();

  const statusText =
    contract.status === 'signed'
      ? t('SIGNÉ & VALIDE', 'SIGNED & VALID', 'موقّع وساري المفعول')
      : contract.status === 'declined'
        ? t('RÈGLEMENT REFUSÉ', 'RULES DECLINED', 'تم رفض النظام الداخلي')
        : contract.status === 'cancelled'
          ? t('ANNULÉ', 'CANCELLED', 'ملغى')
          : t('EN ATTENTE DE SIGNATURE', 'PENDING SIGNATURE', 'بانتظار التوقيع');

  const statusClass =
    contract.status === 'signed'
      ? 'signed'
      : contract.status === 'declined' || contract.status === 'cancelled'
        ? 'declined'
        : 'pending';

  const dateLocale = ar ? 'ar-MA-u-nu-latn' : language === 'fr' ? 'fr-FR' : 'en-US';
  const defaultTermsAr =
    'يلتزم المستأجر بالاستعمال الهادئ والمسؤول للمسكن طوال مدة الإقامة المحددة أعلاه، وباحترام العدد الأقصى للنزلاء المصرّح بهم، وعدم التنازل عن العقد أو الكراء من الباطن، وإعادة العقار ومفاتيحه في الحالة التي تسلمه عليها عند موعد المغادرة المحدد على الساعة 12:00 ظهرًا. يتحمل المستأجر مسؤولية أي ضرر أو كسر يلحق بالأثاث أو التجهيزات نتيجة سوء الاستعمال.';

  return (
    <article
      className={`legal-doc${ar ? ' legal-contract-rtl' : ''}`}
      dir={ar ? 'rtl' : 'ltr'}
      lang={language}
    >
      {/* Top Letterhead */}
      <header className="legal-header">
        <div className="legal-brand">
          <div className="legal-brand-mark">M</div>
          <div>
            <div className="legal-brand-name">{company}</div>
            <div className="legal-brand-sub">
              {legalName ? `${legalName} · ` : ''}
              {t(
                'Auto-Entrepreneur · Royaume du Maroc',
                'Auto-Entrepreneur · Kingdom of Morocco',
                'مقاول ذاتي · المملكة المغربية'
              )}
            </div>
            <div className="legal-brand-meta">
              <span>
                <strong>ICE :</strong>{' '}
                <span className={ar ? 'ltr-inline' : undefined}>
                  {ice || t('À renseigner', 'Pending', 'قيد الاستكمال')}
                </span>
              </span>
              {aeNumber && (
                <span>
                  {' '}· <strong>{t('N° AE', 'AE #', 'رقم المقاول الذاتي')} :</strong>{' '}
                  <span className={ar ? 'ltr-inline' : undefined}>{aeNumber}</span>
                </span>
              )}
              {taxId && (
                <span>
                  {' '}· <strong>IF :</strong> <span className={ar ? 'ltr-inline' : undefined}>{taxId}</span>
                </span>
              )}
              {businessTax && (
                <span>
                  {' '}· <strong>TP :</strong> <span className={ar ? 'ltr-inline' : undefined}>{businessTax}</span>
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="legal-title-col" style={ar ? { textAlign: 'left' } : undefined}>
          <div className="legal-doc-type">{getContractTypeLabel(contract.contractType, language)}</div>
          <h1 className="legal-doc-title">
            {t('CONTRAT DE LOCATION', 'RENTAL AGREEMENT', 'عقد كراء قصير المدة')}
          </h1>
          <div className="legal-ref-row" style={ar ? { justifyContent: 'flex-start' } : undefined}>
            <span>
              <strong>{t('Réf.', 'Ref.', 'المرجع')}</strong>{' '}
              <span className={ar ? 'ltr-inline' : undefined}>{ref}</span>
            </span>
            <span>·</span>
            <span>{formatDate(contract.sentAt.slice(0, 10), language)}</span>
          </div>
          <span className={`legal-status-stamp ${statusClass}`}>{statusText}</span>
        </div>
      </header>

      {/* Article 1 — Parties */}
      <section className="legal-section">
        <h2 className="legal-section-title">
          {t('Article 1 — Parties au contrat', 'Article 1 — Contracting Parties', 'المادة 1 — أطراف العقد')}
        </h2>
        <div className="legal-parties-grid">
          <div className="legal-party-box">
            <div className="legal-party-label">
              {t('La Plateforme / Le Bailleur', 'Platform / Host', 'المنصة / المُكري')}
            </div>
            <div className="legal-party-name">{company}</div>
            {legalName && (
              <div className="legal-kv">
                <span>{t('Titulaire AE', 'Legal Holder', 'صاحب الصفة القانونية')}</span>
                <strong>{legalName}</strong>
              </div>
            )}
            <div className="legal-kv">
              <span>{t('Statut juridique', 'Legal status', 'الصفة القانونية')}</span>
              <strong>
                {t('Auto-Entrepreneur', 'Auto-Entrepreneur', 'مقاول ذاتي')}
                {aeNumber ? <span className={ar ? 'ltr-inline' : undefined}> ({aeNumber})</span> : ''}
              </strong>
            </div>
            <div className="legal-kv">
              <span>{t('ICE', 'ICE', 'التعريف الموحد (ICE)')}</span>
              <strong className="mono ltr-inline">{ice || '—'}</strong>
            </div>
            {(taxId || businessTax) && (
              <div className="legal-kv">
                <span>{t('IF / TP', 'IF / TP', 'الرقم الضريبي / المهني')}</span>
                <strong className="mono ltr-inline">
                  {[taxId && `IF ${taxId}`, businessTax && `TP ${businessTax}`].filter(Boolean).join(' · ')}
                </strong>
              </div>
            )}
            {platform.address && (
              <div className="legal-kv">
                <span>{t('Adresse', 'Address', 'العنوان')}</span>
                <strong>{platform.address}</strong>
              </div>
            )}
            <div className="legal-kv">
              <span>{t('Contact', 'Contact', 'التواصل')}</span>
              <strong className={ar ? 'ltr-inline' : undefined}>
                {[platform.phone, platform.email].filter(Boolean).join(' · ') || '—'}
              </strong>
            </div>
          </div>

          <div className="legal-party-box">
            <div className="legal-party-label">
              {t('Le Locataire / Voyageur', 'Guest / Tenant', 'المستأجر / النزيل')}
            </div>
            <div className="legal-party-name">{contract.userName || '—'}</div>
            <div className="legal-kv">
              <span>{t('Téléphone', 'Phone', 'رقم الهاتف')}</span>
              <strong className={ar ? 'ltr-inline' : undefined}>{contract.userPhone || '—'}</strong>
            </div>
            <div className="legal-kv">
              <span>{t('Email', 'Email', 'البريد الإلكتروني')}</span>
              <strong className={ar ? 'ltr-inline' : undefined}>{contract.userEmail || '—'}</strong>
            </div>
            <div className="legal-kv">
              <span>
                {t('Pièce d’identité', 'ID Document', 'وثيقة الهوية')} (
                <span className={ar ? 'ltr-inline' : undefined}>{(contract.guestIdType || 'cin').toUpperCase()}</span>)
              </span>
              <strong className="mono ltr-inline">{idDisplay}</strong>
            </div>
            <div className="legal-kv">
              <span>{t('Statut identité', 'ID status', 'حالة التحقق من الهوية')}</span>
              <strong>
                {contract.kycStatus === 'approved'
                  ? t(
                      `✓ Vérifiée (ID Analyzer${contract.kycFaceMatch !== null && contract.kycFaceMatch !== undefined ? ` · ${Math.round(contract.kycFaceMatch)}%` : ''})`,
                      `✓ Verified (ID Analyzer${contract.kycFaceMatch !== null && contract.kycFaceMatch !== undefined ? ` · ${Math.round(contract.kycFaceMatch)}%` : ''})`,
                      `✓ تم التحقق (ID Analyzer${contract.kycFaceMatch !== null && contract.kycFaceMatch !== undefined ? ` · ${Math.round(contract.kycFaceMatch)}%` : ''})`
                    )
                  : contract.hasGuestIdDoc
                    ? t('✓ Déposée & protégée', '✓ Verified & protected', '✓ مرفوعة ومحمية')
                    : contract.kycStatus === 'review'
                      ? t('À contrôler', 'Needs review', 'قيد المراجعة اليدوية')
                      : contract.kycStatus === 'declined'
                        ? t('Vérification refusée', 'Verification declined', 'تم رفض التحقق')
                        : contract.kycStatus === 'pending'
                          ? t('Vérification en cours', 'Verification pending', 'جارٍ التحقق')
                          : t('En attente de vérification', 'Pending verification', 'بانتظار التحقق')}
              </strong>
            </div>
            {contract.kycStatus === 'approved' && (contract.kycNationality || contract.kycLiveness || contract.kycReference) && (
              <div className="legal-kv">
                <span>{t('Preuve KYC', 'KYC Proof', 'مرجع التحقق (KYC)')}</span>
                <strong className="mono ltr-inline" style={{ fontSize: 10.5 }}>
                  {[
                    contract.kycNationality,
                    contract.kycLiveness
                      ? t(`Vivant: ${contract.kycLiveness}`, `Liveness: ${contract.kycLiveness}`, `الحيوية: ${contract.kycLiveness}`)
                      : '',
                    contract.kycReference ? `Ref ${contract.kycReference.slice(0, 12)}` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </strong>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Article 2 — Property & Stay Details */}
      <section className="legal-section">
        <h2 className="legal-section-title">
          {t(
            'Article 2 — Objet & Conditions Financières',
            'Article 2 — Property & Financial Terms',
            'المادة 2 — موضوع الإيجار والشروط المالية'
          )}
        </h2>
        <div className="legal-recap-table">
          <div className="legal-recap-cell span-2">
            <span>{t('Logement', 'Property', 'العقار المؤجَّر')}</span>
            <strong>{contract.propertyName || contract.title}</strong>
          </div>
          <div className="legal-recap-cell">
            <span>{t('Arrivée', 'Check-in', 'تاريخ الدخول (15:00)')}</span>
            <strong>{contract.startDate ? formatDate(contract.startDate, language) : '—'}</strong>
          </div>
          <div className="legal-recap-cell">
            <span>{t('Départ', 'Check-out', 'تاريخ المغادرة (12:00)')}</span>
            <strong>
              {contract.endDate ? formatDate(contract.endDate, language) : '—'}
              {nightsCount
                ? ` (${nightsCount}${ar ? (nightsCount === 1 ? ' ليلة' : nightsCount <= 10 ? ' ليالٍ' : ' ليلة') : 'n'})`
                : ''}
            </strong>
          </div>
          <div className="legal-recap-cell">
            <span>{t('Voyageurs autorisés', 'Allowed Guests', 'عدد النزلاء المصرَّح بهم')}</span>
            <strong>
              {(() => {
                const total = Math.max(1, contract.guestsCount ?? 1);
                const kids = Math.max(0, Math.min(total - 1, contract.childrenCount ?? 0));
                const adults = total - kids;
                if (kids > 0) {
                  return t(
                    `${total} (${adults} adulte${adults > 1 ? 's' : ''} + ${kids} enfant${kids > 1 ? 's' : ''} < 18)`,
                    `${total} (${adults} adult${adults > 1 ? 's' : ''} + ${kids} child${kids > 1 ? 'ren' : ''} < 18)`,
                    `${total} (${adults} بالغ + ${kids} طفل دون 18 سنة)`
                  );
                }
                return ar
                  ? `${total} ${total === 1 ? 'نزيل' : total <= 10 ? 'نزلاء' : 'نزيلاً'}`
                  : `${total} ${language === 'fr' ? (total > 1 ? 'voyageurs' : 'voyageur') : total > 1 ? 'guests' : 'guest'}`;
              })()}
            </strong>
          </div>
          <div className="legal-recap-cell">
            <span>{t('Montant du séjour', 'Stay Amount', 'مبلغ الإقامة')}</span>
            <strong className="num ltr-inline">{formatMoney(contract.rentMad, 'MAD', language)}</strong>
          </div>
          <div className="legal-recap-cell span-2">
            <span>{t('Caution (optionnelle)', 'Security Deposit (optional)', 'الضمان المالي (اختياري)')}</span>
            <strong className="num">
              {hasDeposit ? (
                <>
                  <span className="ltr-inline">{formatMoney(contract.depositMad, 'MAD', language)}</span>{' '}
                  ({t('remboursable', 'refundable', 'قابل للاسترداد عند سلامة العقار')})
                </>
              ) : (
                t('Aucune caution demandée', 'No deposit required', 'لا يُطلب ضمان مالي')
              )}
            </strong>
          </div>
        </div>

        {(contract.coGuests?.length ?? 0) > 0 && (
          <div style={{ marginTop: 10 }}>
            <div
              style={{
                fontSize: 10.5,
                fontWeight: 800,
                textTransform: ar ? 'none' : 'uppercase',
                letterSpacing: ar ? 0 : '0.06em',
                color: '#475569',
                marginBottom: 6,
              }}
            >
              {t(
                'Accompagnants déclarés — Fiche de séjour (Loi 80-14)',
                'Declared Accompanying Guests — Guest Registry (Law 80-14)',
                'المرافقون المصرَّح بهم — سجل الإقامة (القانون رقم \u206680-14\u2069)'
              )}
            </div>
            <div className="legal-recap-table" style={{ gridTemplateColumns: '2fr 1.2fr 1fr 1.4fr' }}>
              {(contract.coGuests ?? []).map((g, idx) => {
                const isMinor = Boolean(g.isMinor || g.idType === 'minor');
                return (
                  <React.Fragment key={`${g.fullName}-${idx}`}>
                    <div className="legal-recap-cell">
                      <span>
                        {isMinor
                          ? t(`Voyageur #${idx + 2} (Enfant)`, `Guest #${idx + 2} (Minor)`, `نزيل #${idx + 2} (قاصر)`)
                          : t(`Voyageur #${idx + 2}`, `Guest #${idx + 2}`, `نزيل #${idx + 2}`)}
                      </span>
                      <strong>{g.fullName || '—'}</strong>
                    </div>
                    <div className="legal-recap-cell">
                      <span>{t('Nationalité', 'Nationality', 'الجنسية')}</span>
                      <strong>{g.nationality || '—'}</strong>
                    </div>
                    <div className="legal-recap-cell">
                      <span>{t('Naissance', 'DOB', 'تاريخ الميلاد')}</span>
                      <strong className="mono ltr-inline">{g.dob || '—'}</strong>
                    </div>
                    <div className="legal-recap-cell">
                      <span>{isMinor ? t('Statut', 'Status', 'الصفة') : (g.idType || 'cin').toUpperCase()}</span>
                      <strong className={isMinor ? undefined : 'mono ltr-inline'}>
                        {isMinor
                          ? t('Mineur (< 18 ans) · sans pièce', 'Minor (< 18) · no ID', 'قاصر (أقل من 18) · دون وثيقة')
                          : maskGuestId && g.idNumber && !g.idNumber.startsWith('••')
                            ? `••••${g.idNumber.slice(-3)}`
                            : g.idNumber || '—'}
                      </strong>
                    </div>
                  </React.Fragment>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Article 3 — General Clauses */}
      {(contract.termsText || ar) && (
        <section className="legal-section">
          <h2 className="legal-section-title">
            {t('Article 3 — Clauses Générales', 'Article 3 — General Terms', 'المادة 3 — الشروط العامة')}
          </h2>
          <div className="legal-terms-box" dir={ar ? 'rtl' : 'ltr'}>
            {ar ? defaultTermsAr : contract.termsText}
            {ar && contract.termsText?.trim() ? (
              <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px dashed rgba(100,116,139,0.28)', fontSize: 10.5, color: '#475569' }} dir="auto">
                <strong>شروط إضافية من المالك: </strong>
                {contract.termsText}
              </div>
            ) : null}
          </div>
          <p className="legal-statute-note">
            {t(
              `Le présent contrat est régi par le droit marocain (Dahir des Obligations et Contrats). Tout litige relève des juridictions compétentes de ${city}.`,
              `This agreement is governed by Moroccan law (Dahir des Obligations et Contrats). Any dispute falls under the jurisdiction of the courts of ${city}.`,
              `يخضع هذا العقد للقانون المغربي (ظهير الالتزامات والعقود). وكل نزاع ينشأ عن تنفيذه أو تفسيره يعود اختصاص البت فيه إلى المحاكم المختصة بمدينة ${city}.`
            )}
          </p>
        </section>
      )}

      {/* Article 4 — Short House Rules Checklist */}
      {hasRules && (
        <section className="legal-section">
          <div className="legal-section-head">
            <h2 className="legal-section-title" style={{ margin: 0 }}>
              {t(
                'Article 4 — Règlement Intérieur (Obligatoire)',
                'Article 4 — Mandatory House Rules',
                'المادة 4 — النظام الداخلي (إلزامي)'
              )}
            </h2>
            {contract.houseRulesAccepted ? (
              <span className="legal-inline-badge ok">
                <Check size={11} strokeWidth={3} />
                {t('Accepté & confirmé', 'Confirmed & accepted', 'تمت الموافقة والتأكيد')}
              </span>
            ) : contract.status === 'declined' ? (
              <span className="legal-inline-badge err">
                <X size={11} strokeWidth={3} />
                {t('Refusé', 'Declined', 'مرفوض')}
              </span>
            ) : (
              <span className="legal-inline-badge wait">
                {t('À confirmer', 'Pending confirmation', 'بانتظار الموافقة')}
              </span>
            )}
          </div>

          <ul className="legal-rules-list">
            {rules.map((rule) => {
              const loc = getLocalizedHouseRule(rule, language);
              return (
                <li key={rule.id} className={rule.critical ? 'critical' : ''}>
                  <span
                    className={`legal-rule-mark ${
                      contract.houseRulesAccepted
                        ? 'checked'
                        : contract.status === 'declined'
                          ? 'declined'
                          : ''
                    }`}
                  >
                    {contract.houseRulesAccepted ? '✓' : contract.status === 'declined' ? '✕' : '•'}
                  </span>
                  <div>
                    <strong>{loc.title}</strong>
                    <span> — {loc.text}</span>
                  </div>
                </li>
              );
            })}
            {contract.customHouseRules?.trim() && (
              <li className="critical" style={{ gridColumn: '1 / -1' }}>
                <span
                  className={`legal-rule-mark ${
                    contract.houseRulesAccepted
                      ? 'checked'
                      : contract.status === 'declined'
                        ? 'declined'
                        : ''
                  }`}
                >
                  {contract.houseRulesAccepted ? '✓' : contract.status === 'declined' ? '✕' : '•'}
                </span>
                <div>
                  <strong>{t('Consignes particulières', 'Additional rules', 'تعليمات خاصة إضافية')}</strong>
                  <span dir="auto"> — {contract.customHouseRules.trim()}</span>
                </div>
              </li>
            )}
          </ul>

          <div
            className={`legal-rule-confirm ${
              contract.houseRulesAccepted
                ? 'ok'
                : contract.status === 'declined'
                  ? 'err'
                  : ''
            }`}
          >
            {contract.houseRulesAccepted ? (
              <>
                <strong>✓ {t('Confirmé par le voyageur :', 'Confirmed by guest:', 'تم التأكيد من طرف النزيل:')}</strong>{' '}
                {t(
                  `Règlement lu et approuvé intégralement le ${
                    contract.houseRulesAcceptedAt
                      ? new Date(contract.houseRulesAcceptedAt).toLocaleString(dateLocale)
                      : '—'
                  }.`,
                  `All rules read and approved on ${
                    contract.houseRulesAcceptedAt
                      ? new Date(contract.houseRulesAcceptedAt).toLocaleString(dateLocale)
                      : '—'
                  }.`,
                  `تمت قراءة النظام الداخلي والموافقة عليه بالكامل بتاريخ ${
                    contract.houseRulesAcceptedAt
                      ? new Date(contract.houseRulesAcceptedAt).toLocaleString(dateLocale)
                      : '—'
                  }.`
                )}
              </>
            ) : contract.status === 'declined' ? (
              <>
                <strong>✕ {t('Règlement refusé :', 'House rules declined:', 'تم رفض النظام الداخلي:')}</strong>{' '}
                {t(
                  'Sans acceptation du règlement intérieur, l’hébergement ne peut pas être honoré.',
                  'Without acceptance of these rules, the stay cannot be hosted.',
                  'دون الموافقة على النظام الداخلي لا يمكن إتمام الاستضافة.'
                )}
                {contract.declineReason ? ` («${contract.declineReason}»)` : ''}
              </>
            ) : (
              <>
                {t(
                  'Sans acceptation explicite de toutes les règles ci-dessus, MarrakechHost ne pourra pas héberger ce séjour.',
                  'Without explicit acceptance of all rules above, MarrakechHost cannot host this stay.',
                  'دون الموافقة الصريحة على جميع القواعد الواردة أعلاه، لا يمكن لمراكش هوست استقبال هذه الإقامة.'
                )}
              </>
            )}
          </div>
        </section>
      )}

      {/* Article 5 — Data Protection (Law 09-08) */}
      <section className="legal-section">
        <div className="legal-privacy-clause">
          <ShieldCheck size={15} className="legal-privacy-icon" />
          <div>
            <strong>
              {t(
                'Article 5 — Protection des données (CIN / Passeport · Loi n° 09-08)',
                'Article 5 — Data Protection (CIN / Passport · Law n° 09-08)',
                'المادة 5 — حماية المعطيات الشخصية (البطاقة الوطنية / الجواز · القانون رقم \u206609-08\u2069)'
              )}
            </strong>
            <span>
              {t(
                ' MarrakechHost ne stocke aucune image brute de pièce d’identité dans sa base PostgreSQL : la vérification et le traitement des documents (CIN / Passeport) sont effectués par notre partenaire KYC sécurisé (ID Analyzer) via connexion chiffrée. Seul le résultat de vérification est conservé pour les obligations légales du séjour.',
                ' MarrakechHost does not store raw ID document images in its PostgreSQL database: document verification and handling (CIN / Passport) are processed by our secure KYC partner (ID Analyzer) over an encrypted connection. Only the verification result is retained for legal stay compliance.',
                ' لا تخزّن منصة مراكش هوست أي صور خام لوثائق الهوية داخل قاعدة بياناتها PostgreSQL: بل تتم معالجة وفحص البطاقة الوطنية أو جواز السفر عبر شريك التحقق الأمني المعتمد (ID Analyzer) من خلال اتصال مشفّر. ولا يُحتفظ إلا بنتيجة التحقق لأغراض الامتثال القانوني للإقامة.'
              )}
            </span>
            {contract.privacyConsentAccepted && (
              <span className="legal-privacy-stamp">
                {' '}
                · ✓ {t('Confirmé', 'Acknowledged', 'مؤكَّد')}{' '}
                {contract.privacyConsentAt
                  ? `(${new Date(contract.privacyConsentAt).toLocaleDateString(dateLocale)})`
                  : ''}
              </span>
            )}
          </div>
        </div>
      </section>

      {/* Article 6 — Dual Legal Signatures */}
      <section className="legal-section legal-no-break">
        <h2 className="legal-section-title">
          {t('Article 6 — Signatures des parties', 'Article 6 — Signatures', 'المادة 6 — توقيعات الطرفين')}
        </h2>
        <div className="legal-signatures-grid">
          {/* Platform / Host Side */}
          <div className="legal-sig-box">
            <div className="legal-sig-head">
              <strong>{t('Pour la Plateforme', 'For the Platform', 'عن المنصة / المُكري')}</strong>
              <span>{company}</span>
            </div>
            <div className="legal-sig-meta">
              {legalName ? `${legalName} · ` : ''}
              {t('Auto-Entrepreneur', 'Auto-Entrepreneur', 'مقاول ذاتي')}
              {aeNumber ? <span className={ar ? 'ltr-inline' : undefined}> ({aeNumber})</span> : ''}
              <br />
              ICE : <span className="mono ltr-inline">{ice || '—'}</span>
              {taxId ? <> · IF : <span className="mono ltr-inline">{taxId}</span></> : null}
              {businessTax ? <> · TP : <span className="mono ltr-inline">{businessTax}</span></> : null}
              <br />
              {t('Émis à', 'Issued in', 'حُرّر في')} {city},{' '}
              {formatDate(contract.sentAt.slice(0, 10), language)}
            </div>
            <div className="legal-sig-stamp-area">
              <div className="legal-official-seal">
                <span className="seal-top">MARRAKECH<br />HOST</span>
                <span className="seal-mid">{t('VÉRIFIÉ', 'VERIFIED', 'مُوثَّق')}</span>
                <span className="seal-bot">{ar ? 'MARRAKECH' : city.toUpperCase()}</span>
              </div>
            </div>
          </div>

          {/* Guest Side */}
          <div className="legal-sig-box">
            <div className="legal-sig-head">
              <strong>{t('Le Locataire / Voyageur', 'Guest / Tenant', 'المستأجر / النزيل')}</strong>
              <span>{contract.userName || '—'}</span>
            </div>
            <div className="legal-sig-meta">
              <span className={ar ? 'ltr-inline' : undefined}>{(contract.guestIdType || 'cin').toUpperCase()}</span> :{' '}
              <span className="mono ltr-inline">{idDisplay}</span>
              <br />
              <span className={ar ? 'ltr-inline' : undefined}>
                {[contract.userPhone, contract.userEmail].filter(Boolean).join(' · ') || '—'}
              </span>
            </div>
            <div className="legal-sig-canvas-area">
              {contract.signatureDataUrl ? (
                <>
                  <img
                    src={contract.signatureDataUrl}
                    alt={t('Signature du voyageur', 'Guest signature', 'توقيع النزيل')}
                    className="legal-sig-img"
                  />
                  <div className="legal-sig-caption">
                    «{t('Lu et approuvé', 'Read and approved', 'قُرئ وصُودق عليه')}» ·{' '}
                    {contract.signedAt ? new Date(contract.signedAt).toLocaleString(dateLocale) : ''}
                  </div>
                </>
              ) : (
                <div className="legal-sig-empty">
                  {contract.status === 'signed'
                    ? t('Signé manuellement (archive hôte)', 'Manually marked signed (host archive)', 'موقّع يدويًا (أرشيف المضيف)')
                    : contract.status === 'declined'
                      ? t('Refusé — non signé', 'Declined — unsigned', 'مرفوض — غير موقّع')
                      : t('En attente de signature électronique', 'Awaiting electronic signature', 'بانتظار التوقيع الإلكتروني')}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Admin-only confidential ID document appendix */}
      {showRawIdDoc && contract.guestIdDocDataUrl && (
        <section className="legal-section legal-no-break legal-appendix">
          <div className="legal-section-head">
            <h2 className="legal-section-title" style={{ margin: 0, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <FileText size={13} />
              <span>
                {t(
                  'Annexe confidentielle — Pièce d’identité vérifiée (Admin uniquement)',
                  'Confidential Appendix — Verified ID Document (Admin Only)',
                  'ملحق سري — وثيقة الهوية المتحقق منها (للإدارة فقط)'
                )}
              </span>
            </h2>
            <span className="mono ltr-inline" style={{ fontSize: 11, fontWeight: 700 }}>
              {(contract.guestIdType || 'cin').toUpperCase()} · {contract.guestIdNumber || ''}
            </span>
          </div>
          {contract.guestIdDocDataUrl.startsWith('data:image/') ? (
            <img
              src={contract.guestIdDocDataUrl}
              alt="Guest ID"
              className="legal-id-img"
            />
          ) : (
            <div style={{ fontSize: 12, padding: '8px 0' }}>
              {t(
                `Document PDF joint : ${contract.guestIdDocName || 'id.pdf'}`,
                `Attached PDF ID: ${contract.guestIdDocName || 'id.pdf'}`,
                `ملف PDF مرفق: ${contract.guestIdDocName || 'id.pdf'}`
              )}
            </div>
          )}
        </section>
      )}

      {/* Legal Footer */}
      <footer className="legal-footer">
        <span>
          {company}{legalName ? ` · ${legalName}` : ''} · {t('Auto-Entrepreneur', 'Auto-Entrepreneur', 'مقاول ذاتي')}
          {aeNumber ? ` (${aeNumber})` : ''}
          {ice ? ` · ICE : ${ice}` : ''}
          {taxId ? ` · IF : ${taxId}` : ''}
          {businessTax ? ` · TP : ${businessTax}` : ''} · {city}
        </span>
        <span>
          {t('Réf.', 'Ref.', 'المرجع')} <span className={ar ? 'ltr-inline' : undefined}>{ref}</span> ·{' '}
          {t(
            'Généré électroniquement via MarrakechHost',
            'Electronically generated via MarrakechHost',
            'صادر إلكترونيًا عبر منصة مراكش هوست'
          )}
        </span>
      </footer>
    </article>
  );
};
