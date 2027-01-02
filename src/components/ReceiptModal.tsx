import React from 'react';
import { X } from 'lucide-react';
import type { Lease, Property, RentPayment, Tenant } from '../types';
import { useApp } from '../context/AppContext';
import { getTranslations } from '../utils/i18n';
import { formatDate, formatMoney, formatMonthLabel } from '../utils/currency';
import { PdfExportButton } from './PdfExportButton';

interface ReceiptModalProps {
  mode: 'receipt' | 'lease';
  property: Property;
  tenant: Tenant;
  payment?: RentPayment;
  lease?: Lease;
  onClose: () => void;
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({
  mode,
  property,
  tenant,
  payment,
  lease,
  onClose,
}) => {
  const { state } = useApp();
  const t = getTranslations(state.language);
  const lang = state.language;
  const cur = state.currency;

  const isReceipt = mode === 'receipt' && payment;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-dialog wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>
            {isReceipt
              ? `${t.financials.receiptTitle} — ${payment.receiptNumber || payment.month}`
              : `${t.tenants.leaseSummary} — ${property.name}`}
          </h2>
          <div style={{ display: 'flex', gap: 8 }}>
            <PdfExportButton
              targetSelector=".receipt-sheet.printable-document"
              filename={isReceipt ? `Quittance-${payment.receiptNumber || payment.month}` : `Bail-${property.name}`}
              title={isReceipt ? t.financials.receiptTitle : t.tenants.leaseSummary}
              label={t.common.print}
              iconSize={14}
            />
            <button type="button" className="icon-btn" onClick={onClose} aria-label={t.common.close}>
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="modal-body">
          <div
            className={`receipt-sheet printable-document${lang === 'ar' ? ' legal-contract-rtl' : ''}`}
            dir={lang === 'ar' ? 'rtl' : 'ltr'}
            lang={lang}
          >
            <div className="receipt-top">
              <div>
                <div style={{ fontSize: 19, fontWeight: 700, letterSpacing: lang === 'ar' ? 0 : '-0.02em' }}>
                  {isReceipt
                    ? t.financials.receiptTitle
                    : lang === 'ar'
                      ? 'ملخص عقد الكراء'
                      : lang === 'fr'
                        ? 'SYNTHÈSE DU CONTRAT DE BAIL'
                        : 'LEASE AGREEMENT SUMMARY'}
                </div>
                <div style={{ fontSize: 12.5, color: '#475569', marginTop: 3 }}>
                  {isReceipt
                    ? `${t.financials.receiptSubtitle} · ${formatMonthLabel(payment.month, lang)}`
                    : lease?.leaseType === 'commercial'
                      ? t.tenants.leaseTypeCommercial
                      : t.tenants.leaseTypeResidential}
                </div>
              </div>
              <div style={{ textAlign: lang === 'ar' ? 'left' : 'right', fontSize: 12 }}>
                <div style={{ fontWeight: 700, fontSize: 14 }}>{lang === 'ar' ? 'مراكش هوست' : 'MarrakechHost'}</div>
                <div className="mono" style={{ color: '#475569', marginTop: 2 }} dir="ltr">
                  {isReceipt
                    ? `${lang === 'ar' ? 'رقم' : 'N°'} ${payment.receiptNumber || `QL-${payment.month.replace('-', '')}`}`
                    : `REF-${lease?.id.toUpperCase()}`}
                </div>
                <div style={{ color: '#64748b', marginTop: 2 }}>
                  {state.landlord.city}, {formatDate(new Date().toISOString().slice(0, 10), lang)}
                </div>
              </div>
            </div>

            <div className="receipt-grid">
              <div className="receipt-box">
                <div style={{ fontWeight: 700, marginBottom: 6, textTransform: lang === 'ar' ? 'none' : 'uppercase', fontSize: 11, color: '#64748b' }}>
                  {lang === 'ar' ? 'المُكري / المالك' : lang === 'fr' ? 'Bailleur / Propriétaire' : 'Landlord / Owner'}
                </div>
                <div style={{ fontWeight: 600 }}>{state.landlord.name}</div>
                <div>{state.landlord.company}</div>
                <div>{state.landlord.address}</div>
                <div style={{ marginTop: 4, color: '#475569' }} dir="ltr">
                  ICE: {state.landlord.ice} · {state.landlord.phone}
                </div>
              </div>

              <div className="receipt-box">
                <div style={{ fontWeight: 700, marginBottom: 6, textTransform: lang === 'ar' ? 'none' : 'uppercase', fontSize: 11, color: '#64748b' }}>
                  {lang === 'ar' ? 'المستأجر' : lang === 'fr' ? 'Locataire' : 'Tenant'}
                </div>
                <div style={{ fontWeight: 600 }}>{tenant.fullName}</div>
                <div>{tenant.profession}</div>
                <div dir="ltr">
                  {tenant.idType.toUpperCase()}: <span className="mono">{tenant.idNumber}</span>
                </div>
                <div style={{ marginTop: 4, color: '#475569' }} dir="ltr">
                  {tenant.phone} · {tenant.email}
                </div>
              </div>
            </div>

            <div className="receipt-box" style={{ marginBottom: 18 }}>
              <div style={{ fontWeight: 700, marginBottom: 4, textTransform: lang === 'ar' ? 'none' : 'uppercase', fontSize: 11, color: '#64748b' }}>
                {lang === 'ar' ? 'تحديد العقار المؤجَّر' : lang === 'fr' ? 'Désignation du bien loué' : 'Leased Property'}
              </div>
              <div style={{ fontWeight: 600 }}>
                {property.name} ({t.propertyTypes[property.type]} · {property.surfaceSqm} {t.common.sqm})
              </div>
              <div style={{ color: '#475569' }}>{property.address}</div>
            </div>

            {isReceipt ? (
              <>
                <table className="receipt-table">
                  <thead>
                    <tr style={{ background: '#f8fafc' }}>
                      <th style={{ textAlign: lang === 'ar' ? 'right' : 'left' }}>
                        {lang === 'ar' ? 'البيان' : lang === 'fr' ? 'Désignation' : 'Description'}
                      </th>
                      <th style={{ textAlign: lang === 'ar' ? 'left' : 'right' }}>
                        {lang === 'ar' ? 'المبلغ' : lang === 'fr' ? 'Montant' : 'Amount'}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>
                        {t.properties.baseRent} — {formatMonthLabel(payment.month, lang)}
                      </td>
                      <td className="num" style={{ textAlign: lang === 'ar' ? 'left' : 'right' }}>
                        {formatMoney(payment.expectedBaseMad, cur, lang)}
                      </td>
                    </tr>
                    <tr>
                      <td>{t.properties.syndic}</td>
                      <td className="num" style={{ textAlign: lang === 'ar' ? 'left' : 'right' }}>
                        {formatMoney(payment.expectedSyndicMad, cur, lang)}
                      </td>
                    </tr>
                    <tr className="total-row">
                      <td>
                        {lang === 'ar' ? 'الإجمالي المؤدَّى' : lang === 'fr' ? 'Total acquitté' : 'Total paid'}
                      </td>
                      <td className="num" style={{ textAlign: lang === 'ar' ? 'left' : 'right', color: '#ff385c' }}>
                        {formatMoney(payment.paidAmountMad, cur, lang)}
                      </td>
                    </tr>
                  </tbody>
                </table>

                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, fontSize: 12.5, color: '#475569', marginBottom: 18 }}>
                  <div>
                    <strong>{t.financials.paymentMethod} :</strong>{' '}
                    {payment.paymentMethod ? t.paymentMethods[payment.paymentMethod] : '—'}
                  </div>
                  <div>
                    <strong>{t.financials.paymentDate} :</strong>{' '}
                    {formatDate(payment.paidDate, lang)}
                  </div>
                  {payment.reference && (
                    <div>
                      <strong>{t.financials.reference} :</strong>{' '}
                      <span className="mono" dir="ltr">{payment.reference}</span>
                    </div>
                  )}
                </div>

                <p style={{ fontSize: 12, color: '#475569', lineHeight: 1.7, margin: '14px 0 22px' }}>
                  {t.financials.receiptDeclaration}
                </p>

                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <div style={{ textAlign: 'center', minWidth: 200 }}>
                    <div style={{ fontSize: 11.5, color: '#64748b' }}>
                      {lang === 'ar' ? 'خاتم وتوقيع المُكري' : lang === 'fr' ? 'Cachet & Signature du bailleur' : 'Landlord Signature'}
                    </div>
                    <div style={{ fontStyle: 'italic', fontWeight: 600, fontSize: 17, marginTop: 10, color: '#0f172a' }}>
                      {state.landlord.name}
                    </div>
                  </div>
                </div>
              </>
            ) : (
              lease && (
                <>
                  <table className="receipt-table">
                    <tbody>
                      <tr>
                        <td>{t.tenants.leasePeriod}</td>
                        <td style={{ textAlign: lang === 'ar' ? 'left' : 'right', fontWeight: 600 }}>
                          {formatDate(lease.startDate, lang)} → {formatDate(lease.endDate, lang)}
                        </td>
                      </tr>
                      <tr>
                        <td>{t.properties.baseRent}</td>
                        <td className="num" style={{ textAlign: lang === 'ar' ? 'left' : 'right' }}>
                          {formatMoney(lease.baseRentMad, cur, lang)} {t.common.perMonth}
                        </td>
                      </tr>
                      <tr>
                        <td>{t.properties.syndic}</td>
                        <td className="num" style={{ textAlign: lang === 'ar' ? 'left' : 'right' }}>
                          {formatMoney(lease.syndicMad, cur, lang)} {t.common.perMonth}
                        </td>
                      </tr>
                      <tr>
                        <td>{t.properties.deposit}</td>
                        <td className="num" style={{ textAlign: lang === 'ar' ? 'left' : 'right' }}>
                          {formatMoney(lease.depositMad, cur, lang)} (
                          {lease.depositPaid ? t.tenants.depositPaid : t.tenants.depositPending})
                        </td>
                      </tr>
                      <tr className="total-row">
                        <td>{t.properties.totalMonthly}</td>
                        <td className="num" style={{ textAlign: lang === 'ar' ? 'left' : 'right', color: '#ff385c' }}>
                          {formatMoney(lease.baseRentMad + lease.syndicMad, cur, lang)}
                        </td>
                      </tr>
                    </tbody>
                  </table>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 24, gap: 16, flexWrap: 'wrap' }}>
                    <div>
                      <div style={{ fontSize: 11.5, color: '#64748b', marginBottom: 6 }}>
                        {lang === 'ar' ? 'توقيع المُكري' : lang === 'fr' ? 'Signature du bailleur' : 'Landlord signature'}
                      </div>
                      <div style={{ fontStyle: 'italic', fontWeight: 600, fontSize: 16 }}>
                        {state.landlord.name}
                      </div>
                    </div>
                    <div style={{ textAlign: lang === 'ar' ? 'left' : 'right' }}>
                      <div style={{ fontSize: 11.5, color: '#64748b', marginBottom: 6 }}>
                        {lang === 'ar' ? 'توقيع المستأجر' : lang === 'fr' ? 'Signature du locataire' : 'Tenant signature'}{' '}
                        {lease.signedAt ? `(${formatDate(lease.signedAt, lang)})` : ''}
                      </div>
                      {lease.signatureDataUrl || tenant.signatureDataUrl ? (
                        <img
                          src={lease.signatureDataUrl || tenant.signatureDataUrl}
                          alt="Tenant signature"
                          style={{ height: 52, objectFit: 'contain', borderBottom: '1px solid #cbd5e1' }}
                        />
                      ) : (
                        <div style={{ fontStyle: 'italic', fontWeight: 600, fontSize: 16 }}>
                          {tenant.fullName}
                        </div>
                      )}
                    </div>
                  </div>
                </>
              )
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
