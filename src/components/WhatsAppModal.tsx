import React, { useMemo, useState } from 'react';
import { Check, Copy, ExternalLink, MessageCircle, X } from 'lucide-react';
import type { Property, ReminderTone, RentPayment, Tenant } from '../types';
import { useApp } from '../context/AppContext';
import { getTranslations } from '../utils/i18n';
import { buildWhatsAppReminder, buildWhatsAppUrl } from '../utils/metrics';
import { formatMoney } from '../utils/currency';

interface WhatsAppModalProps {
  payment: RentPayment;
  property: Property;
  tenant: Tenant;
  onClose: () => void;
}

export const WhatsAppModal: React.FC<WhatsAppModalProps> = ({
  payment,
  property,
  tenant,
  onClose,
}) => {
  const { state } = useApp();
  const t = getTranslations(state.language);
  const [tone, setTone] = useState<ReminderTone>('friendly');
  const [customDraft, setCustomDraft] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const generatedMessage = useMemo(
    () =>
      buildWhatsAppReminder({
        language: state.language,
        currency: state.currency,
        tone,
        tenant,
        property,
        payment,
        landlordName: state.landlord.name,
      }),
    [state.language, state.currency, tone, tenant, property, payment, state.landlord.name]
  );

  const message = customDraft ?? generatedMessage;
  const remaining = Math.max(
    0,
    payment.expectedBaseMad + payment.expectedSyndicMad - payment.paidAmountMad
  );

  const handleToneChange = (nextTone: ReminderTone) => {
    setTone(nextTone);
    setCustomDraft(null);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className="kpi-icon accent">
              <MessageCircle size={17} />
            </div>
            <div>
              <h2>
                {state.language === 'ar'
                  ? 'تذكير واتساب ذكي'
                  : state.language === 'fr'
                    ? 'Relance WhatsApp intelligente'
                    : 'Smart WhatsApp Reminder'}
              </h2>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                {tenant.fullName} · {property.name} ·{' '}
                <strong className="num">
                  {formatMoney(remaining, state.currency, state.language)}
                </strong>
              </div>
            </div>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t.common.close}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
            <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-secondary)' }}>
              {state.language === 'ar' ? 'نبرة الرسالة:' : state.language === 'fr' ? 'Ton du message :' : 'Message tone:'}
            </span>
            <div className="segmented">
              <button
                type="button"
                className={tone === 'friendly' ? 'active' : ''}
                onClick={() => handleToneChange('friendly')}
              >
                {t.assistant.toneFriendly}
              </button>
              <button
                type="button"
                className={tone === 'professional' ? 'active' : ''}
                onClick={() => handleToneChange('professional')}
              >
                {t.assistant.toneProfessional}
              </button>
              <button
                type="button"
                className={tone === 'firm' ? 'active' : ''}
                onClick={() => handleToneChange('firm')}
              >
                {t.assistant.toneFirm}
              </button>
            </div>
          </div>

          <div className="form-field">
            <label>
              {state.language === 'ar'
                ? `المستلم: ${tenant.phone}`
                : state.language === 'fr'
                  ? `Destinataire : ${tenant.phone}`
                  : `Recipient: ${tenant.phone}`}
            </label>
            <textarea
              className="textarea"
              rows={8}
              value={message}
              onChange={(e) => setCustomDraft(e.target.value)}
            />
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={handleCopy}>
            {copied ? <Check size={15} /> : <Copy size={15} />}
            <span>{copied ? t.common.copied : t.assistant.copyMessage}</span>
          </button>
          <a
            href={buildWhatsAppUrl(tenant.phone, message)}
            target="_blank"
            rel="noreferrer"
            className="btn btn-whatsapp"
          >
            <ExternalLink size={15} />
            <span>{t.assistant.openWhatsApp}</span>
          </a>
        </div>
      </div>
    </div>
  );
};
