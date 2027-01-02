import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  FileText,
  Link2,
  MessageCircle,
  Plus,
  Search,
  ShieldCheck,
  Smartphone,
  Users,
  X,
} from 'lucide-react';
import type { Lease, LeaseType, OnboardingInvite, Property, Tenant } from '../types';
import { useApp } from '../context/AppContext';
import { getTranslations, tr } from '../utils/i18n';
import { formatDate, formatMoney } from '../utils/currency';
import { buildWhatsAppUrl } from '../utils/metrics';
import { ReceiptModal } from './ReceiptModal';

interface TenantsPageProps {
  preselectedPropertyId?: string | null;
  onClearPreselectedProperty?: () => void;
  onPreviewOnboarding: (token: string) => void;
}

export const TenantsPage: React.FC<TenantsPageProps> = ({
  preselectedPropertyId,
  onClearPreselectedProperty,
  onPreviewOnboarding,
}) => {
  const { state, createOnboardingInvite } = useApp();
  const t = getTranslations(state.language);
  const lang = state.language;
  const cur = state.currency;

  const [subTab, setSubTab] = useState<'directory' | 'onboarding'>('directory');
  const [search, setSearch] = useState('');
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [leaseModal, setLeaseModal] = useState<{
    lease: Lease;
    property: Property;
    tenant: Tenant;
  } | null>(null);

  const defaultProp =
    state.properties.find((p) => p.status === 'vacant') || state.properties[0];

  const [inviteForm, setInviteForm] = useState({
    propertyId: defaultProp?.id || '',
    tenantName: '',
    tenantPhone: '+212 6 ',
    tenantEmail: '',
    leaseType: 'residential' as LeaseType,
    baseRentMad: defaultProp?.baseRentMad || 8000,
    syndicMad: defaultProp?.syndicMad || 450,
    depositMad: defaultProp?.depositMad || 16000,
    startDate: '2027-01-01',
    durationMonths: 12,
  });

  useEffect(() => {
    if (preselectedPropertyId) {
      const prop = state.properties.find((p) => p.id === preselectedPropertyId);
      if (prop) {
        setInviteForm((prev) => ({
          ...prev,
          propertyId: prop.id,
          leaseType:
            prop.type === 'commercial' || prop.type === 'office' || prop.type === 'warehouse'
              ? 'commercial'
              : 'residential',
          baseRentMad: prop.baseRentMad,
          syndicMad: prop.syndicMad,
          depositMad: prop.depositMad,
        }));
        setSubTab('onboarding');
        setInviteModalOpen(true);
      }
      onClearPreselectedProperty?.();
    }
  }, [preselectedPropertyId, state.properties, onClearPreselectedProperty]);

  const leaseRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.leases
      .map((lease) => {
        const tenant = state.tenants.find((x) => x.id === lease.tenantId);
        const property = state.properties.find((p) => p.id === lease.propertyId);
        return { lease, tenant, property };
      })
      .filter((row) => {
        if (!row.tenant || !row.property) return false;
        if (
          q &&
          !`${row.tenant.fullName} ${row.tenant.idNumber} ${row.property.name} ${row.property.city}`
            .toLowerCase()
            .includes(q)
        ) {
          return false;
        }
        return true;
      });
  }, [state.leases, state.tenants, state.properties, search]);

  const getShareUrl = (token: string) => {
    const base = `${window.location.origin}${window.location.pathname}`;
    return `${base}?onboarding=${encodeURIComponent(token)}`;
  };

  const handleCopyInvite = async (token: string) => {
    try {
      await navigator.clipboard.writeText(getShareUrl(token));
      setCopiedToken(token);
      setTimeout(() => setCopiedToken(null), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const getInviteWhatsAppMessage = (invite: OnboardingInvite) => {
    const prop = state.properties.find((p) => p.id === invite.propertyId);
    const link = getShareUrl(invite.token);
    if (lang === 'ar') {
      return `مرحبًا ${invite.tenantName}،\n\nإليك رابطك الآمن عبر الهاتف لإتمام عقد إيجار « ${prop?.name ?? ''} » (${prop?.city ?? ''}):\n${link}\n\nيمكنك تأكيد بياناتك ورفع بطاقة الهوية الوطنية أو جواز السفر والتوقيع على العقد خلال دقيقتين.\n\nمع أطيب التحيات،\n${state.landlord.name}`;
    }
    if (lang === 'fr') {
      return `Bonjour ${invite.tenantName},\n\nVoici votre lien sécurisé pour finaliser la location de « ${prop?.name ?? ''} » (${prop?.city ?? ''}) depuis votre téléphone :\n${link}\n\nVous pourrez y vérifier vos coordonnées, déposer votre CIN/Passeport et signer votre bail en 2 minutes.\n\nCordialement,\n${state.landlord.name}`;
    }
    return `Hello ${invite.tenantName},\n\nHere is your secure mobile link to finalize your lease for "${prop?.name ?? ''}" (${prop?.city ?? ''}):\n${link}\n\nYou can confirm your details, upload your CIN/Passport, and sign the lease right from your phone.\n\nBest regards,\n${state.landlord.name}`;
  };

  const handlePropertyChange = (propertyId: string) => {
    const prop = state.properties.find((p) => p.id === propertyId);
    if (!prop) return;
    setInviteForm((prev) => ({
      ...prev,
      propertyId,
      leaseType:
        prop.type === 'commercial' || prop.type === 'office' || prop.type === 'warehouse'
          ? 'commercial'
          : 'residential',
      baseRentMad: prop.baseRentMad,
      syndicMad: prop.syndicMad,
      depositMad: prop.depositMad,
    }));
  };

  const handleCreateInvite = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteForm.tenantName.trim() || !inviteForm.propertyId) return;
    createOnboardingInvite({
      propertyId: inviteForm.propertyId,
      tenantName: inviteForm.tenantName.trim(),
      tenantPhone: inviteForm.tenantPhone.trim(),
      tenantEmail: inviteForm.tenantEmail.trim(),
      leaseType: inviteForm.leaseType,
      baseRentMad: Number(inviteForm.baseRentMad) || 0,
      syndicMad: Number(inviteForm.syndicMad) || 0,
      depositMad: Number(inviteForm.depositMad) || 0,
      startDate: inviteForm.startDate,
      durationMonths: Number(inviteForm.durationMonths) || 12,
    });
    setInviteModalOpen(false);
    setSubTab('onboarding');
    setInviteForm((prev) => ({ ...prev, tenantName: '', tenantEmail: '' }));
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>{t.tenants.title}</h1>
          <p>{t.tenants.subtitle}</p>
        </div>
        <div className="header-actions">
          <button
            id="btn-new-onboarding"
            type="button"
            className="btn btn-primary"
            onClick={() => setInviteModalOpen(true)}
          >
            <Plus size={15} />
            <span>{t.tenants.createInvite}</span>
          </button>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="tabs-bar">
        <button
          id="tab-tenants-directory"
          type="button"
          className={`tab-btn ${subTab === 'directory' ? 'active' : ''}`}
          onClick={() => setSubTab('directory')}
        >
          <Users size={15} />
          <span>
            {t.tenants.directoryTab} ({state.leases.length})
          </span>
        </button>
        <button
          id="tab-tenants-onboarding"
          type="button"
          className={`tab-btn ${subTab === 'onboarding' ? 'active' : ''}`}
          onClick={() => setSubTab('onboarding')}
        >
          <Smartphone size={15} />
          <span>
            {t.tenants.onboardingTab} ({state.onboardingInvites.length})
          </span>
        </button>
      </div>

      {subTab === 'directory' ? (
        <>
          <div className="toolbar">
            <div className="search-box">
              <Search size={15} />
              <input
                type="text"
                className="search-input"
                placeholder={t.common.search}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>

          <div className="card">
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{t.common.tenant}</th>
                    <th>{t.common.unit}</th>
                    <th>{t.tenants.cinOrPassport}</th>
                    <th>{t.tenants.leasePeriod}</th>
                    <th className="text-right">{t.properties.totalMonthly}</th>
                    <th>{t.tenants.depositStatus}</th>
                    <th className="text-right">{t.common.actions}</th>
                  </tr>
                </thead>
                <tbody>
                  {leaseRows.map(({ lease, tenant, property }) => {
                    if (!tenant || !property) return null;
                    return (
                      <tr key={lease.id}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{tenant.fullName}</div>
                          <div dir="ltr" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                            {tenant.phone} · {tenant.email}
                          </div>
                        </td>
                        <td>
                          <div style={{ fontWeight: 600 }}>{property.name}</div>
                          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                            {lease.leaseType === 'commercial'
                              ? t.tenants.leaseTypeCommercial
                              : t.tenants.leaseTypeResidential}
                          </div>
                        </td>
                        <td>
                          <div className="mono" dir="ltr" style={{ fontSize: 12.5, fontWeight: 600 }}>
                            {tenant.idType.toUpperCase()} · {tenant.idNumber}
                          </div>
                          {tenant.onboardedViaLink && (
                            <span className="badge badge-success" style={{ marginTop: 4 }}>
                              <ShieldCheck size={11} />
                              {t.tenants.idVerified}
                            </span>
                          )}
                        </td>
                        <td style={{ fontSize: 12.5 }}>
                          <div>{formatDate(lease.startDate, lang)}</div>
                          <div style={{ color: 'var(--text-muted)' }}>
                            <span dir="ltr">→ {formatDate(lease.endDate, lang)}</span>
                          </div>
                        </td>
                        <td className="text-right num">
                          <div dir="ltr" style={{ fontWeight: 700 }}>
                            {formatMoney(lease.baseRentMad + lease.syndicMad, cur, lang)}
                          </div>
                          <div dir="ltr" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                            {formatMoney(lease.baseRentMad, cur, lang)} +{' '}
                            {formatMoney(lease.syndicMad, cur, lang)}
                          </div>
                        </td>
                        <td>
                          <div className="num" dir="ltr" style={{ fontWeight: 600, fontSize: 12.5 }}>
                            {formatMoney(lease.depositMad, cur, lang)}
                          </div>
                          <span
                            className={`badge ${
                              lease.depositPaid ? 'badge-success' : 'badge-warning'
                            }`}
                            style={{ marginTop: 3 }}
                          >
                            {lease.depositPaid
                              ? t.tenants.depositPaid
                              : t.tenants.depositPending}
                          </span>
                        </td>
                        <td className="text-right">
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => setLeaseModal({ lease, property, tenant })}
                          >
                            <FileText size={13} />
                            <span>{t.tenants.leaseSummary}</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card card-pad" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
            <div style={{ maxWidth: 660 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 15 }}>
                <Link2 size={17} color="var(--accent)" />
                <span>
                  {tr(
                    lang,
                    'Onboarding locataire sans papier via WhatsApp',
                    'Paperless Mobile Tenant Onboarding via WhatsApp',
                    'تسجيل المستأجرين رقميًا بدون ورق عبر واتساب'
                  )}
                </span>
              </div>
              <p style={{ margin: '6px 0 0', color: 'var(--text-secondary)', fontSize: 13 }}>
                {t.tenants.inviteDesc}
              </p>
            </div>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setInviteModalOpen(true)}
            >
              <Plus size={15} />
              <span>{t.tenants.createInvite}</span>
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))', gap: 16 }}>
            {state.onboardingInvites.map((invite) => {
              const prop = state.properties.find((p) => p.id === invite.propertyId);
              const isCompleted = invite.status === 'completed';
              return (
                <div key={invite.token} className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 15 }}>{invite.tenantName}</div>
                      <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
                        {prop?.name} · {prop?.city}
                      </div>
                    </div>
                    <span className={`badge ${isCompleted ? 'badge-success' : 'badge-warning'}`}>
                      <span className="status-dot" />
                      {isCompleted ? t.tenants.completed : t.tenants.pendingSignature}
                    </span>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, padding: '10px 12px', borderRadius: 10, background: 'var(--bg-subtle)' }}>
                    <div>
                      <div className="prop-metric-label">{tr(lang, 'Loyer CC', 'Rent', 'الإيجار الشامل')}</div>
                      <div className="prop-metric-val num" dir="ltr">
                        {formatMoney(invite.baseRentMad + invite.syndicMad, cur, lang)}
                      </div>
                    </div>
                    <div>
                      <div className="prop-metric-label">{t.properties.deposit}</div>
                      <div className="prop-metric-val num" dir="ltr">
                        {formatMoney(invite.depositMad, cur, lang)}
                      </div>
                    </div>
                    <div>
                      <div className="prop-metric-label">{t.tenants.startDate}</div>
                      <div className="prop-metric-val" style={{ fontSize: 12.5 }}>
                        {formatDate(invite.startDate, lang)}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 'auto' }}>
                    {invite.token === 'generating' ? (
                      <span className="badge badge-neutral">
                        {tr(
                          lang,
                          'Génération du lien sécurisé...',
                          'Generating secure link...',
                          'جاري إنشاء الرابط الآمن...'
                        )}
                      </span>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => onPreviewOnboarding(invite.token)}
                        >
                          <Smartphone size={13} />
                          <span>{t.tenants.previewMobile}</span>
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => handleCopyInvite(invite.token)}
                        >
                          {copiedToken === invite.token ? <Check size={13} /> : <Copy size={13} />}
                          <span>
                            {copiedToken === invite.token ? t.common.copied : t.tenants.copyLink}
                          </span>
                        </button>
                        <a
                          href={buildWhatsAppUrl(
                            invite.tenantPhone,
                            getInviteWhatsAppMessage(invite)
                          )}
                          target="_blank"
                          rel="noreferrer"
                          className="btn btn-whatsapp btn-sm"
                        >
                          <MessageCircle size={13} />
                          <span>{t.common.whatsapp}</span>
                        </a>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Create Onboarding Link Modal */}
      {inviteModalOpen && (
        <div className="modal-backdrop" onClick={() => setInviteModalOpen(false)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>{t.tenants.createInvite}</h2>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setInviteModalOpen(false)}
                aria-label={t.common.close}
              >
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleCreateInvite}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="form-field full">
                    <label>{t.tenants.selectProperty}</label>
                    <select
                      className="select"
                      value={inviteForm.propertyId}
                      onChange={(e) => handlePropertyChange(e.target.value)}
                    >
                      {state.properties.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.city} — {t.propertyStatus[p.status]})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="form-field full">
                    <label>{t.tenants.tenantName}</label>
                    <input
                      className="input"
                      required
                      placeholder={tr(
                        lang,
                        'Ex : Yassine El Mansouri',
                        'e.g. Yassine El Mansouri',
                        'مثال: ياسين المنصوري'
                      )}
                      value={inviteForm.tenantName}
                      onChange={(e) =>
                        setInviteForm({ ...inviteForm, tenantName: e.target.value })
                      }
                    />
                  </div>

                  <div className="form-field">
                    <label>{t.tenants.tenantPhone}</label>
                    <input
                      className="input"
                      dir="ltr"
                      required
                      value={inviteForm.tenantPhone}
                      onChange={(e) =>
                        setInviteForm({ ...inviteForm, tenantPhone: e.target.value })
                      }
                    />
                  </div>

                  <div className="form-field">
                    <label>{t.tenants.tenantEmail}</label>
                    <input
                      type="email"
                      className="input"
                      dir="ltr"
                      placeholder="nom@email.com"
                      value={inviteForm.tenantEmail}
                      onChange={(e) =>
                        setInviteForm({ ...inviteForm, tenantEmail: e.target.value })
                      }
                    />
                  </div>

                  <div className="form-field">
                    <label>{t.properties.baseRent} (MAD)</label>
                    <input
                      type="number"
                      className="input"
                      dir="ltr"
                      value={inviteForm.baseRentMad}
                      onChange={(e) =>
                        setInviteForm({
                          ...inviteForm,
                          baseRentMad: Number(e.target.value),
                        })
                      }
                    />
                  </div>

                  <div className="form-field">
                    <label>{t.properties.syndic} (MAD)</label>
                    <input
                      type="number"
                      className="input"
                      dir="ltr"
                      value={inviteForm.syndicMad}
                      onChange={(e) =>
                        setInviteForm({
                          ...inviteForm,
                          syndicMad: Number(e.target.value),
                        })
                      }
                    />
                  </div>

                  <div className="form-field">
                    <label>{t.properties.deposit} (MAD)</label>
                    <input
                      type="number"
                      className="input"
                      dir="ltr"
                      value={inviteForm.depositMad}
                      onChange={(e) =>
                        setInviteForm({
                          ...inviteForm,
                          depositMad: Number(e.target.value),
                        })
                      }
                    />
                  </div>

                  <div className="form-field">
                    <label>{t.tenants.startDate}</label>
                    <input
                      type="date"
                      className="input"
                      dir="ltr"
                      value={inviteForm.startDate}
                      onChange={(e) =>
                        setInviteForm({ ...inviteForm, startDate: e.target.value })
                      }
                    />
                  </div>

                  <div className="form-field">
                    <label>{t.tenants.durationMonths}</label>
                    <input
                      type="number"
                      className="input"
                      dir="ltr"
                      min={1}
                      max={120}
                      value={inviteForm.durationMonths}
                      onChange={(e) =>
                        setInviteForm({
                          ...inviteForm,
                          durationMonths: Number(e.target.value),
                        })
                      }
                    />
                  </div>

                  <div className="form-field">
                    <label>{tr(lang, 'Type de bail', 'Lease type', 'نوع العقد')}</label>
                    <select
                      className="select"
                      value={inviteForm.leaseType}
                      onChange={(e) =>
                        setInviteForm({
                          ...inviteForm,
                          leaseType: e.target.value as LeaseType,
                        })
                      }
                    >
                      <option value="residential">{t.tenants.leaseTypeResidential}</option>
                      <option value="commercial">{t.tenants.leaseTypeCommercial}</option>
                    </select>
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setInviteModalOpen(false)}
                >
                  {t.common.cancel}
                </button>
                <button type="submit" className="btn btn-primary">
                  <Link2 size={15} />
                  <span>{tr(lang, 'Générer le lien', 'Generate link', 'إنشاء الرابط')}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Lease Summary Modal */}
      {leaseModal && (
        <ReceiptModal
          mode="lease"
          lease={leaseModal.lease}
          property={leaseModal.property}
          tenant={leaseModal.tenant}
          onClose={() => setLeaseModal(null)}
        />
      )}
    </div>
  );
};
