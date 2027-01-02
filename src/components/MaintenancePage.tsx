import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Edit3,
  Loader2,
  Phone,
  Plus,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import type {
  MaintenanceCategory,
  MaintenancePriority,
  MaintenanceStatus,
  MaintenanceTicket,
} from '../types';
import { useApp } from '../context/AppContext';
import { getTranslations, tr } from '../utils/i18n';
import { formatDate, formatMoney } from '../utils/currency';

interface MaintenancePageProps {
  propertyScope?: 'all' | 'own' | 'managed';
  embedded?: boolean;
  preselectedPropertyId?: string | null;
  onClearPreselectedProperty?: () => void;
}

const CATEGORIES: MaintenanceCategory[] = [
  'plumbing',
  'electrical',
  'hvac',
  'carpentry',
  'painting',
  'elevator',
  'security',
  'general',
];

const PRIORITIES: MaintenancePriority[] = ['urgent', 'high', 'medium', 'low'];
const STATUSES: MaintenanceStatus[] = ['open', 'in_progress', 'resolved'];

export const MaintenancePage: React.FC<MaintenancePageProps> = ({
  propertyScope = 'all',
  embedded = false,
  preselectedPropertyId,
  onClearPreselectedProperty,
}) => {
  const {
    state,
    isBusy,
    addMaintenanceTicket,
    updateMaintenanceTicket,
    deleteMaintenanceTicket,
  } = useApp();
  const t = getTranslations(state.language);
  const lang = state.language;
  const cur = state.currency;

  const scopedProperties = useMemo(() => {
    if (propertyScope === 'own') return state.properties.filter((p) => !p.isManagedForOther);
    if (propertyScope === 'managed') return state.properties.filter((p) => p.isManagedForOther);
    return state.properties;
  }, [state.properties, propertyScope]);

  const scopedPropIds = useMemo(
    () => new Set(scopedProperties.map((p) => p.id)),
    [scopedProperties]
  );

  const scopedMaintenance = useMemo(() => {
    if (propertyScope === 'all') return state.maintenance;
    return state.maintenance.filter((m) => scopedPropIds.has(m.propertyId));
  }, [state.maintenance, propertyScope, scopedPropIds]);

  const [statusFilter, setStatusFilter] = useState<'all' | MaintenanceStatus>('all');
  const [propertyFilter, setPropertyFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<MaintenanceTicket | null>(null);

  const [form, setForm] = useState({
    propertyId: scopedProperties[0]?.id || '',
    title: '',
    description: '',
    category: 'plumbing' as MaintenanceCategory,
    priority: 'medium' as MaintenancePriority,
    status: 'open' as MaintenanceStatus,
    scheduledDate: new Date().toISOString().slice(0, 10),
    technicianName: '',
    technicianPhone: '+212 6 ',
    costMad: 0,
  });

  useEffect(() => {
    if (preselectedPropertyId) {
      setEditing(null);
      setForm((prev) => ({
        ...prev,
        propertyId: preselectedPropertyId,
        title: '',
        description: '',
        costMad: 0,
      }));
      setModalOpen(true);
      onClearPreselectedProperty?.();
    }
  }, [preselectedPropertyId, onClearPreselectedProperty]);

  const filtered = useMemo(() => {
    return scopedMaintenance.filter((m) => {
      if (statusFilter !== 'all' && m.status !== statusFilter) return false;
      if (propertyFilter !== 'all' && m.propertyId !== propertyFilter) return false;
      return true;
    });
  }, [scopedMaintenance, statusFilter, propertyFilter]);

  const totalCostMad = scopedMaintenance.reduce((s, m) => s + m.costMad, 0);
  const openCount = scopedMaintenance.filter((m) => m.status !== 'resolved').length;
  const urgentCount = scopedMaintenance.filter(
    (m) => m.status !== 'resolved' && m.priority === 'urgent'
  ).length;

  const openNewModal = () => {
    setEditing(null);
    setForm({
      propertyId: scopedProperties[0]?.id || '',
      title: '',
      description: '',
      category: 'plumbing',
      priority: 'medium',
      status: 'open',
      scheduledDate: new Date().toISOString().slice(0, 10),
      technicianName: '',
      technicianPhone: '+212 6 ',
      costMad: 0,
    });
    setModalOpen(true);
  };

  const openEditModal = (ticket: MaintenanceTicket) => {
    setEditing(ticket);
    setForm({
      propertyId: ticket.propertyId,
      title: ticket.title,
      description: ticket.description,
      category: ticket.category,
      priority: ticket.priority,
      status: ticket.status,
      scheduledDate: ticket.scheduledDate || ticket.reportedDate,
      technicianName: ticket.technicianName || '',
      technicianPhone: ticket.technicianPhone || '',
      costMad: ticket.costMad,
    });
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim() || !form.propertyId) return;
    const today = new Date().toISOString().slice(0, 10);
    if (editing) {
      updateMaintenanceTicket(editing.id, {
        propertyId: form.propertyId,
        title: form.title.trim(),
        description: form.description.trim(),
        category: form.category,
        priority: form.priority,
        status: form.status,
        scheduledDate: form.scheduledDate,
        resolvedDate: form.status === 'resolved' ? today : undefined,
        technicianName: form.technicianName.trim(),
        technicianPhone: form.technicianPhone.trim(),
        costMad: Number(form.costMad) || 0,
      });
    } else {
      addMaintenanceTicket({
        propertyId: form.propertyId,
        title: form.title.trim(),
        description: form.description.trim(),
        category: form.category,
        priority: form.priority,
        status: form.status,
        reportedDate: today,
        scheduledDate: form.scheduledDate,
        resolvedDate: form.status === 'resolved' ? today : undefined,
        technicianName: form.technicianName.trim(),
        technicianPhone: form.technicianPhone.trim(),
        costMad: Number(form.costMad) || 0,
      });
    }
    setModalOpen(false);
  };

  const priorityClass = (p: MaintenancePriority) =>
    p === 'urgent'
      ? 'badge-danger'
      : p === 'high'
        ? 'badge-warning'
        : p === 'medium'
          ? 'badge-info'
          : 'badge-neutral';

  const statusClass = (s: MaintenanceStatus) =>
    s === 'resolved'
      ? 'badge-success'
      : s === 'in_progress'
        ? 'badge-warning'
        : 'badge-info';

  return (
    <div>
      <div className="page-header" style={embedded ? { marginBottom: 14 } : undefined}>
        {embedded ? (
          <div>
            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>
              {t.maintenance.title}
            </h2>
            <p style={{ margin: '2px 0 0', fontSize: 12.5, color: 'var(--text-muted)' }}>
              {t.maintenance.subtitle}
            </p>
          </div>
        ) : (
          <div>
            <h1>{t.maintenance.title}</h1>
            <p>{t.maintenance.subtitle}</p>
          </div>
        )}
        <div className="header-actions">
          <button
            id="btn-new-maintenance"
            type="button"
            className="btn btn-primary"
            onClick={openNewModal}
          >
            <Plus size={15} />
            <span>{t.maintenance.newTicket}</span>
          </button>
        </div>
      </div>

      {/* Maintenance KPIs */}
      <div className="kpi-grid" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">{t.maintenance.openTickets}</span>
            <span className="kpi-icon info">
              <Clock size={16} />
            </span>
          </div>
          <div className="kpi-value num">{openCount}</div>
          <div className="kpi-meta">
            <span>
              {scopedMaintenance.length}{' '}
              {tr(lang, 'au total', 'total logged', 'إجمالي الطلبات')}
            </span>
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">{t.maintenance.urgentCount}</span>
            <span className="kpi-icon warning">
              <AlertCircle size={16} />
            </span>
          </div>
          <div className="kpi-value num" style={{ color: urgentCount > 0 ? 'var(--danger)' : 'var(--text-primary)' }}>
            {urgentCount}
          </div>
          <div className="kpi-meta">
            <span>
              {tr(
                lang,
                'Action prioritaire requise',
                'Requires priority action',
                'يتطلب إجراءً عاجلاً'
              )}
            </span>
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">{t.maintenance.totalCostMonth}</span>
            <span className="kpi-icon accent">
              <Wrench size={16} />
            </span>
          </div>
          <div className="kpi-value num" dir="ltr">
            {formatMoney(totalCostMad, cur, lang)}
          </div>
          <div className="kpi-meta">
            <span style={{ color: 'var(--accent)' }}>{t.maintenance.syncedNote}</span>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="toolbar">
        <div className="segmented">
          <button
            type="button"
            className={statusFilter === 'all' ? 'active' : ''}
            onClick={() => setStatusFilter('all')}
          >
            {t.common.all} ({scopedMaintenance.length})
          </button>
          {STATUSES.map((st) => (
            <button
              key={st}
              type="button"
              className={statusFilter === st ? 'active' : ''}
              onClick={() => setStatusFilter(st)}
            >
              {t.maintenanceStatus[st]}
            </button>
          ))}
        </div>

        <select
          className="control-select"
          value={propertyFilter}
          onChange={(e) => setPropertyFilter(e.target.value)}
        >
          <option value="all">{t.common.all} ({t.common.units})</option>
          {scopedProperties.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>

      {/* Tickets List */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {filtered.length === 0 ? (
          <div className="card card-pad" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 40 }}>
            {t.common.noResults}
          </div>
        ) : (
          filtered.map((ticket) => {
            const prop = scopedProperties.find((p) => p.id === ticket.propertyId);
            const deleting = isBusy(`maintenance.delete:${ticket.id}`);
            const updating = isBusy(`maintenance.update:${ticket.id}`);
            return (
              <div
                key={ticket.id}
                className={`card card-pad ${deleting ? 'mh-item-deleting' : updating ? 'mh-item-busy' : ''}`}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
                  <div style={{ flex: 1, minWidth: 260 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
                      <span className={`badge ${priorityClass(ticket.priority)}`}>
                        {t.maintenancePriority[ticket.priority]}
                      </span>
                      <span className={`badge ${statusClass(ticket.status)}`}>
                        <span className="status-dot" />
                        {t.maintenanceStatus[ticket.status]}
                      </span>
                      <span className="badge badge-neutral">
                        {t.maintenanceCategory[ticket.category]}
                      </span>
                    </div>

                    <h3 style={{ margin: '4px 0', fontSize: 15.5, fontWeight: 700 }}>
                      {ticket.title}
                    </h3>
                    <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--accent)' }}>
                      {prop?.name} · {prop?.city}
                    </div>
                    {ticket.description && (
                      <p style={{ margin: '8px 0 0', fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                        {ticket.description}
                      </p>
                    )}

                    <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginTop: 12, fontSize: 12.5, color: 'var(--text-muted)' }}>
                      {ticket.technicianName && (
                        <span>
                          <strong>{t.maintenance.technician}:</strong> {ticket.technicianName}
                        </span>
                      )}
                      {ticket.technicianPhone && (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <Phone size={12} /> <span dir="ltr">{ticket.technicianPhone}</span>
                        </span>
                      )}
                      <span>
                        <strong>{t.maintenance.scheduledDate}:</strong>{' '}
                        {formatDate(ticket.scheduledDate || ticket.reportedDate, lang)}
                      </span>
                    </div>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 10 }}>
                    <div style={{ textAlign: 'end' }}>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        {tr(lang, 'Coût imputé', 'Logged cost', 'التكلفة المسجّلة')}
                      </div>
                      <div className="num" dir={ticket.costMad > 0 ? 'ltr' : undefined} style={{ fontSize: 18, fontWeight: 700 }}>
                        {ticket.costMad > 0
                          ? formatMoney(ticket.costMad, cur, lang)
                          : tr(lang, 'Devis en attente', 'Quote pending', 'بانتظار عرض السعر')}
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {ticket.status === 'open' && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={deleting || updating}
                          onClick={() =>
                            updateMaintenanceTicket(ticket.id, {
                              status: 'in_progress',
                            })
                          }
                        >
                          {t.maintenance.markInProgress}
                        </button>
                      )}
                      {ticket.status !== 'resolved' && (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={deleting || updating}
                          onClick={() =>
                            updateMaintenanceTicket(ticket.id, {
                              status: 'resolved',
                              resolvedDate: new Date().toISOString().slice(0, 10),
                            })
                          }
                        >
                          <CheckCircle2 size={13} />
                          <span>{t.maintenance.markResolved}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ width: 30, height: 30 }}
                        disabled={deleting}
                        onClick={() => openEditModal(ticket)}
                        title={t.common.edit}
                        aria-label={t.common.edit}
                      >
                        <Edit3 size={13} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ width: 30, height: 30 }}
                        disabled={deleting}
                        onClick={() => void deleteMaintenanceTicket(ticket.id)}
                        title={t.common.delete}
                        aria-label={t.common.delete}
                      >
                        {deleting ? <Loader2 size={13} className="spin" /> : <Trash2 size={13} />}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Add / Edit Ticket Modal */}
      {modalOpen && (
        <div className="modal-backdrop" onClick={() => setModalOpen(false)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>{editing ? t.maintenance.editTicket : t.maintenance.newTicket}</h2>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setModalOpen(false)}
                aria-label={t.common.close}
              >
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleSave}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="form-field full">
                    <label>{t.common.unit}</label>
                    <select
                      className="select"
                      value={form.propertyId}
                      onChange={(e) =>
                        setForm({ ...form, propertyId: e.target.value })
                      }
                    >
                      {scopedProperties.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.city})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-field full">
                    <label>{t.maintenance.issueTitle}</label>
                    <input
                      className="input"
                      required
                      placeholder={tr(
                        lang,
                        'Ex : Remplacement chauffe-eau salle de bain',
                        'e.g. Bathroom water heater replacement',
                        'مثال: استبدال سخان المياه في الحمام'
                      )}
                      value={form.title}
                      onChange={(e) => setForm({ ...form, title: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label>{t.maintenance.category}</label>
                    <select
                      className="select"
                      value={form.category}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          category: e.target.value as MaintenanceCategory,
                        })
                      }
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {t.maintenanceCategory[c]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-field">
                    <label>{t.maintenance.priority}</label>
                    <select
                      className="select"
                      value={form.priority}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          priority: e.target.value as MaintenancePriority,
                        })
                      }
                    >
                      {PRIORITIES.map((p) => (
                        <option key={p} value={p}>
                          {t.maintenancePriority[p]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-field">
                    <label>{t.common.status}</label>
                    <select
                      className="select"
                      value={form.status}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          status: e.target.value as MaintenanceStatus,
                        })
                      }
                    >
                      {STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {t.maintenanceStatus[s]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-field">
                    <label>{t.maintenance.costMad}</label>
                    <input
                      type="number"
                      className="input"
                      dir="ltr"
                      min={0}
                      value={form.costMad}
                      onChange={(e) =>
                        setForm({ ...form, costMad: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="form-field">
                    <label>{t.maintenance.technician}</label>
                    <input
                      className="input"
                      placeholder={tr(lang, 'Nom ou entreprise', 'Name or company', 'الاسم أو الشركة')}
                      value={form.technicianName}
                      onChange={(e) =>
                        setForm({ ...form, technicianName: e.target.value })
                      }
                    />
                  </div>
                  <div className="form-field">
                    <label>{t.maintenance.technicianPhone}</label>
                    <input
                      className="input"
                      dir="ltr"
                      value={form.technicianPhone}
                      onChange={(e) =>
                        setForm({ ...form, technicianPhone: e.target.value })
                      }
                    />
                  </div>
                  <div className="form-field full">
                    <label>{t.maintenance.scheduledDate}</label>
                    <input
                      type="date"
                      className="input"
                      dir="ltr"
                      value={form.scheduledDate}
                      onChange={(e) =>
                        setForm({ ...form, scheduledDate: e.target.value })
                      }
                    />
                  </div>
                  <div className="form-field full">
                    <label>{t.maintenance.description}</label>
                    <textarea
                      className="textarea"
                      value={form.description}
                      onChange={(e) =>
                        setForm({ ...form, description: e.target.value })
                      }
                    />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setModalOpen(false)}
                >
                  {t.common.cancel}
                </button>
                <button type="submit" className="btn btn-primary">
                  {t.common.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
