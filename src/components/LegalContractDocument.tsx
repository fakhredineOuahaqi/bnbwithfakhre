import React from 'react';
import { Check, FileText, ShieldCheck, X } from 'lucide-react';
import type { ClientContract, Language } from '../types';
import { formatDate, formatMoney } from '../utils/currency';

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

function getContractTypeLabel(type: ClientContract['contractType'], fr: boolean): string {
  switch (type) {
    case 'villa_rental':
      return fr ? 'Location saisonnière — Villa' : 'Short-Term Villa Rental';
    case 'private_room':
      return fr ? 'Chambre privée — Appartement partagé' : 'Private Room — Shared Apartment';
    case 'short_stay':
      return fr ? 'Séjour courte durée' : 'Short-Term Stay';
    case 'long_term':
      return fr ? 'Bail résidentiel longue durée' : 'Long-Term Residential Lease';
    case 'commercial':
      return fr ? 'Bail commercial' : 'Commercial Lease';
    default:
      return fr ? 'Contrat de séjour' : 'Stay Agreement';
  }
}

export const LegalContractDocument: React.FC<LegalContractDocumentProps> = ({
  contract,
  platform,
  language,
  showRawIdDoc = false,
  maskGuestId = false,
}) => {
  const fr = language === 'fr';
  const rawCompany = platform.company?.trim() || 'MarrakechHost';
  const company = rawCompany.replace(/\bmenzil\b/gi, 'MarrakechHost');
  const legalName = platform.legalName?.trim() || '';
  const aeNumber = platform.aeNumber?.trim() || '';
  const taxId = platform.taxId?.trim() || '';
  const businessTax = platform.businessTax?.trim() || '';
  const city = platform.city?.trim() || 'Marrakech';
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
      ? fr
        ? 'SIGNÉ & VALIDE'
        : 'SIGNED & VALID'
      : contract.status === 'declined'
        ? fr
          ? 'RÈGLEMENT REFUSÉ'
          : 'RULES DECLINED'
        : contract.status === 'cancelled'
          ? fr
            ? 'ANNULÉ'
            : 'CANCELLED'
          : fr
            ? 'EN ATTENTE DE SIGNATURE'
            : 'PENDING SIGNATURE';

  const statusClass =
    contract.status === 'signed'
      ? 'signed'
      : contract.status === 'declined' || contract.status === 'cancelled'
        ? 'declined'
        : 'pending';

  return (
    <article className="legal-doc">
      {/* Top Letterhead */}
      <header className="legal-header">
        <div className="legal-brand">
          <div className="legal-brand-mark">M</div>
          <div>
            <div className="legal-brand-name">{company}</div>
            <div className="legal-brand-sub">
              {legalName ? `${legalName} · ` : ''}
              {fr
                ? 'Auto-Entrepreneur · Royaume du Maroc'
                : 'Auto-Entrepreneur · Kingdom of Morocco'}
            </div>
            <div className="legal-brand-meta">
              <span>
                <strong>ICE :</strong> {ice || (fr ? 'À renseigner' : 'Pending')}
              </span>
              {aeNumber && (
                <span> · <strong>N° AE :</strong> {aeNumber}</span>
              )}
              {taxId && (
                <span> · <strong>IF :</strong> {taxId}</span>
              )}
              {businessTax && (
                <span> · <strong>TP :</strong> {businessTax}</span>
              )}
            </div>
          </div>
        </div>

        <div className="legal-title-col">
          <div className="legal-doc-type">{getContractTypeLabel(contract.contractType, fr)}</div>
          <h1 className="legal-doc-title">
            {fr ? 'CONTRAT DE LOCATION' : 'RENTAL AGREEMENT'}
          </h1>
          <div className="legal-ref-row">
            <span>
              <strong>{fr ? 'Réf.' : 'Ref.'}</strong> {ref}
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
          {fr ? 'Article 1 — Parties au contrat' : 'Article 1 — Contracting Parties'}
        </h2>
        <div className="legal-parties-grid">
          <div className="legal-party-box">
            <div className="legal-party-label">
              {fr ? 'La Plateforme / Le Bailleur' : 'Platform / Host'}
            </div>
            <div className="legal-party-name">{company}</div>
            {legalName && (
              <div className="legal-kv">
                <span>{fr ? 'Titulaire AE' : 'Legal Holder'}</span>
                <strong>{legalName}</strong>
              </div>
            )}
            <div className="legal-kv">
              <span>{fr ? 'Statut juridique' : 'Legal status'}</span>
              <strong>Auto-Entrepreneur{aeNumber ? ` (${aeNumber})` : ''}</strong>
            </div>
            <div className="legal-kv">
              <span>ICE</span>
              <strong className="mono">{ice || '—'}</strong>
            </div>
            {(taxId || businessTax) && (
              <div className="legal-kv">
                <span>IF / TP</span>
                <strong className="mono">
                  {[taxId && `IF ${taxId}`, businessTax && `TP ${businessTax}`].filter(Boolean).join(' · ')}
                </strong>
              </div>
            )}
            {platform.address && (
              <div className="legal-kv">
                <span>{fr ? 'Adresse' : 'Address'}</span>
                <strong>{platform.address}</strong>
              </div>
            )}
            <div className="legal-kv">
              <span>{fr ? 'Contact' : 'Contact'}</span>
              <strong>
                {[platform.phone, platform.email].filter(Boolean).join(' · ') || '—'}
              </strong>
            </div>
          </div>

          <div className="legal-party-box">
            <div className="legal-party-label">
              {fr ? 'Le Locataire / Voyageur' : 'Guest / Tenant'}
            </div>
            <div className="legal-party-name">{contract.userName || '—'}</div>
            <div className="legal-kv">
              <span>{fr ? 'Téléphone' : 'Phone'}</span>
              <strong>{contract.userPhone || '—'}</strong>
            </div>
            <div className="legal-kv">
              <span>Email</span>
              <strong>{contract.userEmail || '—'}</strong>
            </div>
            <div className="legal-kv">
              <span>
                {fr ? 'Pièce d’identité' : 'ID Document'} ({(contract.guestIdType || 'cin').toUpperCase()})
              </span>
              <strong className="mono">{idDisplay}</strong>
            </div>
            <div className="legal-kv">
              <span>{fr ? 'Statut identité' : 'ID status'}</span>
              <strong>
                {contract.kycStatus === 'approved'
                  ? fr
                    ? `✓ Vérifiée (ID Analyzer${contract.kycFaceMatch !== null && contract.kycFaceMatch !== undefined ? ` · ${Math.round(contract.kycFaceMatch)}%` : ''})`
                    : `✓ Verified (ID Analyzer${contract.kycFaceMatch !== null && contract.kycFaceMatch !== undefined ? ` · ${Math.round(contract.kycFaceMatch)}%` : ''})`
                  : contract.hasGuestIdDoc
                    ? fr
                      ? '✓ Déposée & protégée'
                      : '✓ Verified & protected'
                    : contract.kycStatus === 'review'
                      ? fr
                        ? 'À contrôler'
                        : 'Needs review'
                      : contract.kycStatus === 'declined'
                        ? fr
                          ? 'Vérification refusée'
                          : 'Verification declined'
                        : contract.kycStatus === 'pending'
                          ? fr
                            ? 'Vérification en cours'
                            : 'Verification pending'
                          : fr
                            ? 'En attente de vérification'
                            : 'Pending verification'}
              </strong>
            </div>
            {contract.kycStatus === 'approved' && (contract.kycNationality || contract.kycLiveness || contract.kycReference) && (
              <div className="legal-kv">
                <span>{fr ? 'Preuve KYC' : 'KYC Proof'}</span>
                <strong className="mono" style={{ fontSize: 10.5 }}>
                  {[
                    contract.kycNationality,
                    contract.kycLiveness ? (fr ? `Vivant: ${contract.kycLiveness}` : `Liveness: ${contract.kycLiveness}`) : '',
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
          {fr ? 'Article 2 — Objet & Conditions Financières' : 'Article 2 — Property & Financial Terms'}
        </h2>
        <div className="legal-recap-table">
          <div className="legal-recap-cell span-2">
            <span>{fr ? 'Logement' : 'Property'}</span>
            <strong>{contract.propertyName || contract.title}</strong>
          </div>
          <div className="legal-recap-cell">
            <span>{fr ? 'Arrivée' : 'Check-in'}</span>
            <strong>{contract.startDate ? formatDate(contract.startDate, language) : '—'}</strong>
          </div>
          <div className="legal-recap-cell">
            <span>{fr ? 'Départ' : 'Check-out'}</span>
            <strong>
              {contract.endDate ? formatDate(contract.endDate, language) : '—'}
              {nightsCount ? ` (${nightsCount}n)` : ''}
            </strong>
          </div>
          <div className="legal-recap-cell">
            <span>{fr ? 'Voyageurs autorisés' : 'Allowed Guests'}</span>
            <strong>
              {(() => {
                const total = Math.max(1, contract.guestsCount ?? 1);
                const kids = Math.max(0, Math.min(total - 1, contract.childrenCount ?? 0));
                const adults = total - kids;
                if (kids > 0) {
                  return fr
                    ? `${total} (${adults} adulte${adults > 1 ? 's' : ''} + ${kids} enfant${kids > 1 ? 's' : ''} < 18)`
                    : `${total} (${adults} adult${adults > 1 ? 's' : ''} + ${kids} child${kids > 1 ? 'ren' : ''} < 18)`;
                }
                return `${total} ${fr ? (total > 1 ? 'voyageurs' : 'voyageur') : total > 1 ? 'guests' : 'guest'}`;
              })()}
            </strong>
          </div>
          <div className="legal-recap-cell">
            <span>{fr ? 'Montant du séjour' : 'Stay Amount'}</span>
            <strong className="num">{formatMoney(contract.rentMad, 'MAD', language)}</strong>
          </div>
          <div className="legal-recap-cell span-2">
            <span>{fr ? 'Caution (optionnelle)' : 'Security Deposit (optional)'}</span>
            <strong className="num">
              {hasDeposit
                ? `${formatMoney(contract.depositMad, 'MAD', language)} (${fr ? 'remboursable' : 'refundable'})`
                : fr
                  ? 'Aucune caution demandée'
                  : 'No deposit required'}
            </strong>
          </div>
        </div>

        {(contract.coGuests?.length ?? 0) > 0 && (
          <div style={{ marginTop: 10 }}>
            <div
              style={{
                fontSize: 10.5,
                fontWeight: 800,
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                color: '#475569',
                marginBottom: 6,
              }}
            >
              {fr
                ? 'Accompagnants déclarés — Fiche de séjour (Loi 80-14)'
                : 'Declared Accompanying Guests — Guest Registry (Law 80-14)'}
            </div>
            <div className="legal-recap-table" style={{ gridTemplateColumns: '2fr 1.2fr 1fr 1.4fr' }}>
              {(contract.coGuests ?? []).map((g, idx) => {
                const isMinor = Boolean(g.isMinor || g.idType === 'minor');
                return (
                <React.Fragment key={`${g.fullName}-${idx}`}>
                  <div className="legal-recap-cell">
                    <span>
                      {isMinor
                        ? fr ? `Voyageur #${idx + 2} (Enfant)` : `Guest #${idx + 2} (Minor)`
                        : fr ? `Voyageur #${idx + 2}` : `Guest #${idx + 2}`}
                    </span>
                    <strong>{g.fullName || '—'}</strong>
                  </div>
                  <div className="legal-recap-cell">
                    <span>{fr ? 'Nationalité' : 'Nationality'}</span>
                    <strong>{g.nationality || '—'}</strong>
                  </div>
                  <div className="legal-recap-cell">
                    <span>{fr ? 'Naissance' : 'DOB'}</span>
                    <strong className="mono">{g.dob || '—'}</strong>
                  </div>
                  <div className="legal-recap-cell">
                    <span>{isMinor ? (fr ? 'Statut' : 'Status') : (g.idType || 'cin').toUpperCase()}</span>
                    <strong className={isMinor ? undefined : 'mono'}>
                      {isMinor
                        ? fr ? 'Mineur (< 18 ans) · sans pièce' : 'Minor (< 18) · no ID'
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
      {contract.termsText && (
        <section className="legal-section">
          <h2 className="legal-section-title">
            {fr ? 'Article 3 — Clauses Générales' : 'Article 3 — General Terms'}
          </h2>
          <div className="legal-terms-box">{contract.termsText}</div>
          <p className="legal-statute-note">
            {fr
              ? `Le présent contrat est régi par le droit marocain (Dahir des Obligations et Contrats). Tout litige relève des juridictions compétentes de ${city}.`
              : `This agreement is governed by Moroccan law (Dahir des Obligations et Contrats). Any dispute falls under the jurisdiction of the courts of ${city}.`}
          </p>
        </section>
      )}

      {/* Article 4 — Short House Rules Checklist */}
      {hasRules && (
        <section className="legal-section">
          <div className="legal-section-head">
            <h2 className="legal-section-title" style={{ margin: 0 }}>
              {fr
                ? 'Article 4 — Règlement Intérieur (Obligatoire)'
                : 'Article 4 — Mandatory House Rules'}
            </h2>
            {contract.houseRulesAccepted ? (
              <span className="legal-inline-badge ok">
                <Check size={11} strokeWidth={3} />
                {fr ? 'Accepté & confirmé' : 'Confirmed & accepted'}
              </span>
            ) : contract.status === 'declined' ? (
              <span className="legal-inline-badge err">
                <X size={11} strokeWidth={3} />
                {fr ? 'Refusé' : 'Declined'}
              </span>
            ) : (
              <span className="legal-inline-badge wait">
                {fr ? 'À confirmer' : 'Pending confirmation'}
              </span>
            )}
          </div>

          <ul className="legal-rules-list">
            {rules.map((rule) => (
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
                  <strong>{fr ? rule.titleFr : rule.titleEn}</strong>
                  <span> — {fr ? rule.textFr : rule.textEn}</span>
                </div>
              </li>
            ))}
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
                  <strong>{fr ? 'Consignes particulières' : 'Additional rules'}</strong>
                  <span> — {contract.customHouseRules.trim()}</span>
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
                <strong>✓ {fr ? 'Confirmé par le voyageur :' : 'Confirmed by guest:'}</strong>{' '}
                {fr
                  ? `Règlement lu et approuvé intégralement le ${
                      contract.houseRulesAcceptedAt
                        ? new Date(contract.houseRulesAcceptedAt).toLocaleString()
                        : '—'
                    }.`
                  : `All rules read and approved on ${
                      contract.houseRulesAcceptedAt
                        ? new Date(contract.houseRulesAcceptedAt).toLocaleString()
                        : '—'
                    }.`}
              </>
            ) : contract.status === 'declined' ? (
              <>
                <strong>✕ {fr ? 'Règlement refusé :' : 'House rules declined:'}</strong>{' '}
                {fr
                  ? 'Sans acceptation du règlement intérieur, l’hébergement ne peut pas être honoré.'
                  : 'Without acceptance of these rules, the stay cannot be hosted.'}
                {contract.declineReason ? ` (« ${contract.declineReason} »)` : ''}
              </>
            ) : (
              <>
                {fr
                  ? 'Sans acceptation explicite de toutes les règles ci-dessus, MarrakechHost ne pourra pas héberger ce séjour.'
                  : 'Without explicit acceptance of all rules above, MarrakechHost cannot host this stay.'}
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
              {fr
                ? 'Article 5 — Protection des données (CIN / Passeport · Loi n° 09-08)'
                : 'Article 5 — Data Protection (CIN / Passport · Law n° 09-08)'}
            </strong>
            <span>
              {fr
                ? ' MarrakechHost ne stocke aucune image brute de pièce d’identité dans sa base PostgreSQL : la vérification et le traitement des documents (CIN / Passeport) sont effectués par notre partenaire KYC sécurisé (ID Analyzer) via connexion chiffrée. Seul le résultat de vérification est conservé pour les obligations légales du séjour.'
                : ' MarrakechHost does not store raw ID document images in its PostgreSQL database: document verification and handling (CIN / Passport) are processed by our secure KYC partner (ID Analyzer) over an encrypted connection. Only the verification result is retained for legal stay compliance.'}
            </span>
            {contract.privacyConsentAccepted && (
              <span className="legal-privacy-stamp">
                {' '}
                · ✓{' '}
                {fr ? 'Confirmé' : 'Acknowledged'}{' '}
                {contract.privacyConsentAt
                  ? `(${new Date(contract.privacyConsentAt).toLocaleDateString()})`
                  : ''}
              </span>
            )}
          </div>
        </div>
      </section>

      {/* Article 6 — Dual Legal Signatures */}
      <section className="legal-section legal-no-break">
        <h2 className="legal-section-title">
          {fr ? 'Article 6 — Signatures des parties' : 'Article 6 — Signatures'}
        </h2>
        <div className="legal-signatures-grid">
          {/* Platform / Host Side */}
          <div className="legal-sig-box">
            <div className="legal-sig-head">
              <strong>{fr ? 'Pour la Plateforme' : 'For the Platform'}</strong>
              <span>{company}</span>
            </div>
            <div className="legal-sig-meta">
              {legalName ? `${legalName} · ` : ''}Auto-Entrepreneur{aeNumber ? ` (${aeNumber})` : ''}
              <br />
              ICE : <span className="mono">{ice || '—'}</span>
              {taxId ? <> · IF : <span className="mono">{taxId}</span></> : null}
              {businessTax ? <> · TP : <span className="mono">{businessTax}</span></> : null}
              <br />
              {fr ? 'Émis à' : 'Issued in'} {city},{' '}
              {formatDate(contract.sentAt.slice(0, 10), language)}
            </div>
            <div className="legal-sig-stamp-area">
              <div className="legal-official-seal">
                <span className="seal-top">MARRAKECH<br />HOST</span>
                <span className="seal-mid">{fr ? 'VÉRIFIÉ' : 'VERIFIED'}</span>
                <span className="seal-bot">{city.toUpperCase()}</span>
              </div>
            </div>
          </div>

          {/* Guest Side */}
          <div className="legal-sig-box">
            <div className="legal-sig-head">
              <strong>{fr ? 'Le Locataire / Voyageur' : 'Guest / Tenant'}</strong>
              <span>{contract.userName || '—'}</span>
            </div>
            <div className="legal-sig-meta">
              {(contract.guestIdType || 'cin').toUpperCase()} :{' '}
              <span className="mono">{idDisplay}</span>
              <br />
              {[contract.userPhone, contract.userEmail].filter(Boolean).join(' · ') || '—'}
            </div>
            <div className="legal-sig-canvas-area">
              {contract.signatureDataUrl ? (
                <>
                  <img
                    src={contract.signatureDataUrl}
                    alt={fr ? 'Signature du voyageur' : 'Guest signature'}
                    className="legal-sig-img"
                  />
                  <div className="legal-sig-caption">
                    « {fr ? 'Lu et approuvé' : 'Read and approved'} » ·{' '}
                    {contract.signedAt ? new Date(contract.signedAt).toLocaleString() : ''}
                  </div>
                </>
              ) : (
                <div className="legal-sig-empty">
                  {contract.status === 'signed'
                    ? fr
                      ? 'Signé manuellement (archive hôte)'
                      : 'Manually marked signed (host archive)'
                    : contract.status === 'declined'
                      ? fr
                        ? 'Refusé — non signé'
                        : 'Declined — unsigned'
                      : fr
                        ? 'En attente de signature électronique'
                        : 'Awaiting electronic signature'}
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
                {fr
                  ? 'Annexe confidentielle — Pièce d’identité vérifiée (Admin uniquement)'
                  : 'Confidential Appendix — Verified ID Document (Admin Only)'}
              </span>
            </h2>
            <span className="mono" style={{ fontSize: 11, fontWeight: 700 }}>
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
              {fr
                ? `Document PDF joint : ${contract.guestIdDocName || 'id.pdf'}`
                : `Attached PDF ID: ${contract.guestIdDocName || 'id.pdf'}`}
            </div>
          )}
        </section>
      )}

      {/* Legal Footer */}
      <footer className="legal-footer">
        <span>
          {company}{legalName ? ` · ${legalName}` : ''} · Auto-Entrepreneur
          {aeNumber ? ` (${aeNumber})` : ''}
          {ice ? ` · ICE : ${ice}` : ''}
          {taxId ? ` · IF : ${taxId}` : ''}
          {businessTax ? ` · TP : ${businessTax}` : ''} · {city}
        </span>
        <span>
          {fr ? 'Réf.' : 'Ref.'} {ref} ·{' '}
          {fr ? 'Généré électroniquement via MarrakechHost' : 'Electronically generated via MarrakechHost'}
        </span>
      </footer>
    </article>
  );
};
