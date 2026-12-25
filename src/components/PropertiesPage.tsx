import React, { useMemo, useState } from 'react';
import {
  Building,
  Building2,
  Check,
  ClipboardPaste,
  Edit3,
  Home,
  Image as ImageIcon,
  LayoutGrid,
  Link2,
  List,
  Loader2,
  MapPin,
  Plus,
  Search,
  Sparkles,
  Store,
  Trash2,
  UserPlus,
  Warehouse,
  Wrench,
  X,
} from 'lucide-react';
import type { Property, PropertyStatus, PropertyType } from '../types';
import { useApp } from '../context/AppContext';
import { getTranslations } from '../utils/i18n';
import { formatMoney } from '../utils/currency';
import { computeUnitMonthMetrics } from '../utils/metrics';
import { parsePastedAirbnbText } from '../utils/airbnbParser';

interface PropertiesPageProps {
  onStartOnboarding: (propertyId: string) => void;
  onLogMaintenance: (propertyId: string) => void;
}

const PROPERTY_TYPES: PropertyType[] = [
  'apartment',
  'villa',
  'studio',
  'office',
  'commercial',
  'warehouse',
];

const PROPERTY_STATUSES: PropertyStatus[] = ['occupied', 'vacant', 'maintenance'];

function TypeIcon({ type, size = 22 }: { type: PropertyType; size?: number }) {
  switch (type) {
    case 'villa':
      return <Home size={size} />;
    case 'commercial':
      return <Store size={size} />;
    case 'warehouse':
      return <Warehouse size={size} />;
    case 'office':
      return <Building size={size} />;
    default:
      return <Building2 size={size} />;
  }
}

export const PropertiesPage: React.FC<PropertiesPageProps> = ({
  onStartOnboarding,
  onLogMaintenance,
}) => {
  const { state, addProperty, updateProperty, deleteProperty } = useApp();
  const t = getTranslations(state.language);
  const lang = state.language;
  const cur = state.currency;

  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [search, setSearch] = useState('');
  const [cityFilter, setCityFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState<'all' | PropertyType>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | PropertyStatus>('all');

  const [selectedPropertyId, setSelectedPropertyId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProp, setEditingProp] = useState<Property | null>(null);

  // Airbnb import state
  const [airbnbUrl, setAirbnbUrl] = useState('');
  const [importingAirbnb, setImportingAirbnb] = useState(false);
  const [importStatus, setImportStatus] = useState<{ kind: 'ok' | 'warn' | 'err'; text: string } | null>(null);
  const [importedPhotos, setImportedPhotos] = useState<string[]>([]);
  const [showPasteFallback, setShowPasteFallback] = useState(false);
  const [pastedText, setPastedText] = useState('');

  const cities = useMemo(
    () => Array.from(new Set(state.properties.map((p) => p.city))).sort(),
    [state.properties]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.properties.filter((p) => {
      if (cityFilter !== 'all' && p.city !== cityFilter) return false;
      if (typeFilter !== 'all' && p.type !== typeFilter) return false;
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (
        q &&
        !`${p.name} ${p.city} ${p.neighborhood} ${p.address}`.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [state.properties, search, cityFilter, typeFilter, statusFilter]);

  const selectedProperty = useMemo(
    () => state.properties.find((p) => p.id === selectedPropertyId) ?? null,
    [state.properties, selectedPropertyId]
  );

  // Form state for Add/Edit
  const [form, setForm] = useState({
    name: '',
    type: 'apartment' as PropertyType,
    status: 'vacant' as PropertyStatus,
    city: 'Marrakech',
    neighborhood: '',
    address: '',
    surfaceSqm: 100,
    rooms: 3,
    floor: '',
    baseRentMad: 10000,
    syndicMad: 500,
    depositMad: 0,
    nightlyRateMad: 1450,
    maxGuests: 4,
    isPublic: true,
    amenitiesText: 'Parking, Ascenseur, Climatisation, Fibre optique',
    notes: '',
    imageUrl: '',
    summaryFr: '',
    summaryEn: '',
  });

  const resetImportState = () => {
    setAirbnbUrl('');
    setImportingAirbnb(false);
    setImportStatus(null);
    setImportedPhotos([]);
    setShowPasteFallback(false);
    setPastedText('');
  };

  const openAddModal = () => {
    setEditingProp(null);
    resetImportState();
    setForm({
      name: '',
      type: 'apartment',
      status: 'vacant',
      city: 'Marrakech',
      neighborhood: 'Guéliz',
      address: '',
      surfaceSqm: 95,
      rooms: 3,
      floor: '',
      baseRentMad: 0,
      syndicMad: 0,
      depositMad: 0,
      nightlyRateMad: 1450,
      maxGuests: 4,
      isPublic: true,
      amenitiesText: 'Wi-Fi / Fibre, Climatisation, Cuisine équipée',
      notes: '',
      imageUrl: '',
      summaryFr: '',
      summaryEn: '',
    });
    setModalOpen(true);
  };

  const openEditModal = (prop: Property) => {
    setEditingProp(prop);
    resetImportState();
    setForm({
      name: prop.name,
      type: prop.type,
      status: prop.status,
      city: prop.city,
      neighborhood: prop.neighborhood,
      address: prop.address,
      surfaceSqm: prop.surfaceSqm,
      rooms: prop.rooms ?? 2,
      floor: prop.floor ?? '',
      baseRentMad: prop.baseRentMad,
      syndicMad: prop.syndicMad,
      depositMad: prop.depositMad,
      nightlyRateMad: prop.nightlyRateMad ?? 0,
      maxGuests: prop.maxGuests ?? 4,
      isPublic: prop.isPublic !== false,
      amenitiesText: prop.amenities.join(', '),
      notes: prop.notes,
      imageUrl: prop.imageUrl ?? '',
      summaryFr: prop.summaryFr ?? '',
      summaryEn: prop.summaryEn ?? '',
    });
    setModalOpen(true);
  };

  const handleImportAirbnb = async () => {
    const url = airbnbUrl.trim();
    if (!url || importingAirbnb) return;
    setImportingAirbnb(true);
    setImportStatus(null);
    try {
      const res = await fetch('/api/admin/portfolio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          action: 'airbnb.import',
          data: { url },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.listing) {
        if (data.blocked) {
          setShowPasteFallback(true);
          setImportStatus({
            kind: 'warn',
            text:
              lang === 'fr'
                ? 'Airbnb a bloqué la lecture automatique (pas d’API publique). Copiez le texte de la page Airbnb ouverte dans votre navigateur et collez-le ci-dessous pour pré-remplir en 1 clic.'
                : data.message || 'Airbnb blocked automated fetching. Paste the listing text from your browser below to auto-fill instantly.',
          });
        } else {
          setImportStatus({
            kind: 'err',
            text:
              data.message ||
              (lang === 'fr'
                ? 'Lien Airbnb invalide (utilisez airbnb.com, airbnb.fr ou abnb.me).'
                : 'Invalid Airbnb URL (use airbnb.com, airbnb.fr, or abnb.me).'),
          });
        }
        return;
      }

      const l = data.listing as {
        name?: string;
        type?: PropertyType;
        city?: string;
        neighborhood?: string;
        address?: string;
        rooms?: number | null;
        maxGuests?: number | null;
        surfaceSqm?: number | null;
        nightlyRateMad?: number | null;
        amenities?: string[];
        summary?: string;
        notes?: string;
        imageUrl?: string;
        photos?: string[];
      };

      const photos = Array.isArray(l.photos) ? l.photos : l.imageUrl ? [l.imageUrl] : [];
      setImportedPhotos(photos);
      setForm((prev) => ({
        ...prev,
        name: l.name || prev.name,
        type: l.type || prev.type,
        city: l.city || prev.city,
        neighborhood: l.neighborhood || prev.neighborhood,
        address: l.address || prev.address,
        rooms: l.rooms ?? prev.rooms,
        maxGuests: l.maxGuests ?? prev.maxGuests,
        surfaceSqm: l.surfaceSqm ?? prev.surfaceSqm,
        nightlyRateMad: l.nightlyRateMad ?? prev.nightlyRateMad,
        amenitiesText:
          Array.isArray(l.amenities) && l.amenities.length > 0
            ? l.amenities.join(', ')
            : prev.amenitiesText,
        summaryFr: l.summary ? l.summary.slice(0, 750) : prev.summaryFr,
        summaryEn: l.summary ? l.summary.slice(0, 750) : prev.summaryEn,
        notes: l.notes || prev.notes,
        imageUrl: l.imageUrl || photos[0] || prev.imageUrl,
      }));
      setImportStatus({
        kind: 'ok',
        text:
          lang === 'fr'
            ? `Import réussi ! Infos${photos.length ? ` & ${photos.length} photo(s)` : ''} récupérées — vérifiez avant d’enregistrer.`
            : `Imported! Details${photos.length ? ` & ${photos.length} photo(s)` : ''} filled — review before saving.`,
      });
    } catch {
      setShowPasteFallback(true);
      setImportStatus({
        kind: 'err',
        text:
          lang === 'fr'
            ? 'Erreur réseau. Utilisez le collage rapide ci-dessous.'
            : 'Network error. Try the smart paste fallback below.',
      });
    } finally {
      setImportingAirbnb(false);
    }
  };

  const handleApplyPastedText = () => {
    if (!pastedText.trim()) return;
    const parsed = parsePastedAirbnbText(pastedText, airbnbUrl);
    if (parsed.imageUrl && !importedPhotos.includes(parsed.imageUrl)) {
      setImportedPhotos((prev) => [parsed.imageUrl!, ...prev]);
    }
    setForm((prev) => ({
      ...prev,
      name: parsed.name || prev.name,
      type: parsed.type || prev.type,
      city: parsed.city || prev.city,
      neighborhood: parsed.neighborhood || prev.neighborhood,
      address: parsed.neighborhood
        ? `${parsed.neighborhood}, ${parsed.city || prev.city}`
        : prev.address,
      rooms: parsed.rooms ?? prev.rooms,
      maxGuests: parsed.maxGuests ?? prev.maxGuests,
      surfaceSqm: parsed.surfaceSqm ?? prev.surfaceSqm,
      nightlyRateMad: parsed.nightlyRateMad ?? prev.nightlyRateMad,
      amenitiesText:
        parsed.amenities.length > 0 ? parsed.amenities.join(', ') : prev.amenitiesText,
      notes: parsed.notes || prev.notes,
      imageUrl: parsed.imageUrl || prev.imageUrl,
      summaryFr: parsed.notes ? parsed.notes.slice(0, 600) : prev.summaryFr,
      summaryEn: parsed.notes ? parsed.notes.slice(0, 600) : prev.summaryEn,
    }));
    setImportStatus({
      kind: 'ok',
      text:
        lang === 'fr'
          ? 'Champs pré-remplis depuis le texte collé ! Vérifiez et ajoutez une photo si besoin.'
          : 'Auto-filled from pasted text! Review details and add a photo URL if needed.',
    });
  };

  const handleSaveProperty = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    const payload = {
      name: form.name.trim(),
      type: form.type,
      status: form.status,
      city: form.city.trim() || 'Marrakech',
      neighborhood: form.neighborhood.trim() || form.city.trim(),
      address: form.address.trim() || `${form.neighborhood}, ${form.city}`,
      surfaceSqm: Number(form.surfaceSqm) || 50,
      rooms: Number(form.rooms) || 1,
      floor: form.floor.trim(),
      baseRentMad: Number(form.baseRentMad) || 0,
      syndicMad: Number(form.syndicMad) || 0,
      depositMad: Number(form.depositMad) || 0,
      nightlyRateMad: Number(form.nightlyRateMad) || 0,
      maxGuests: Number(form.maxGuests) || 4,
      isPublic: form.isPublic,
      amenities: form.amenitiesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      notes: form.notes.trim(),
      imageUrl: form.imageUrl.trim() || undefined,
      summaryFr: form.summaryFr.trim() || undefined,
      summaryEn: form.summaryEn.trim() || undefined,
    };
    if (editingProp) {
      updateProperty(editingProp.id, payload);
    } else {
      addProperty(payload);
    }
    setModalOpen(false);
  };

  const statusBadgeClass = (s: PropertyStatus) =>
    s === 'occupied'
      ? 'badge-success'
      : s === 'vacant'
        ? 'badge-info'
        : 'badge-warning';

  const getActiveTenantForProp = (propertyId: string) => {
    const lease = state.leases.find(
      (l) => l.propertyId === propertyId && l.status === 'active'
    );
    if (!lease) return null;
    const tenant = state.tenants.find((x) => x.id === lease.tenantId);
    return tenant ? { lease, tenant } : null;
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>{t.properties.title}</h1>
          <p>{t.properties.subtitle}</p>
        </div>
        <div className="header-actions">
          <div className="segmented">
            <button
              type="button"
              className={viewMode === 'grid' ? 'active' : ''}
              onClick={() => setViewMode('grid')}
              title={t.properties.gridView}
            >
              <LayoutGrid size={14} />
            </button>
            <button
              type="button"
              className={viewMode === 'list' ? 'active' : ''}
              onClick={() => setViewMode('list')}
              title={t.properties.listView}
            >
              <List size={14} />
            </button>
          </div>

          <button
            id="btn-add-property"
            type="button"
            className="btn btn-primary"
            onClick={openAddModal}
          >
            <Plus size={15} />
            <span>{t.properties.addProperty}</span>
          </button>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="toolbar">
        <div className="toolbar-group">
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

          <select
            className="control-select"
            value={cityFilter}
            onChange={(e) => setCityFilter(e.target.value)}
          >
            <option value="all">{t.properties.allCities}</option>
            {cities.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            className="control-select"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'all' | PropertyType)}
          >
            <option value="all">{t.properties.allTypes}</option>
            {PROPERTY_TYPES.map((tp) => (
              <option key={tp} value={tp}>
                {t.propertyTypes[tp]}
              </option>
            ))}
          </select>
        </div>

        <div className="segmented">
          <button
            type="button"
            className={statusFilter === 'all' ? 'active' : ''}
            onClick={() => setStatusFilter('all')}
          >
            {t.common.all} ({state.properties.length})
          </button>
          {PROPERTY_STATUSES.map((st) => (
            <button
              key={st}
              type="button"
              className={statusFilter === st ? 'active' : ''}
              onClick={() => setStatusFilter(st)}
            >
              {t.propertyStatus[st]}
            </button>
          ))}
        </div>
      </div>

      {/* Portfolio Grid or List */}
      {filtered.length === 0 ? (
        <div className="card card-pad" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 48 }}>
          {t.common.noResults}
        </div>
      ) : viewMode === 'grid' ? (
        <div className="property-grid">
          {filtered.map((prop) => {
            const active = getActiveTenantForProp(prop.id);
            return (
              <article
                key={prop.id}
                className="property-card"
                onClick={() => setSelectedPropertyId(prop.id)}
              >
                <div className="property-media">
                  {prop.imageUrl ? (
                    <img src={prop.imageUrl} alt={prop.name} loading="lazy" />
                  ) : (
                    <div className="property-media-fallback">
                      <TypeIcon type={prop.type} size={32} />
                      <span style={{ fontSize: 12, fontWeight: 600 }}>
                        {t.propertyTypes[prop.type]}
                      </span>
                    </div>
                  )}
                  <div className="property-media-badges">
                    <span className="glass-pill">{t.propertyTypes[prop.type]}</span>
                    <span className={`badge ${statusBadgeClass(prop.status)}`} style={{ background: 'var(--bg-surface)' }}>
                      <span className="status-dot" />
                      {t.propertyStatus[prop.status]}
                    </span>
                  </div>
                </div>

                <div className="property-body">
                  <div>
                    <h3 className="property-title">{prop.name}</h3>
                    <div className="property-loc">
                      <MapPin size={12.5} />
                      <span>
                        {prop.city} · {prop.neighborhood} · {prop.surfaceSqm} m²
                      </span>
                    </div>
                  </div>

                  <div className="property-metrics">
                    <div>
                      <div className="prop-metric-label">
                        {lang === 'fr' ? 'Loyer HC' : 'Base rent'}
                      </div>
                      <div className="prop-metric-val num">
                        {formatMoney(prop.baseRentMad, cur, lang)}
                      </div>
                    </div>
                    <div>
                      <div className="prop-metric-label">Syndic</div>
                      <div className="prop-metric-val num">
                        {formatMoney(prop.syndicMad, cur, lang)}
                      </div>
                    </div>
                    <div>
                      <div className="prop-metric-label">
                        {lang === 'fr' ? 'Caution' : 'Deposit'}
                      </div>
                      <div className="prop-metric-val num">
                        {formatMoney(prop.depositMad, cur, lang)}
                      </div>
                    </div>
                  </div>

                  <div className="property-footer">
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {active ? active.tenant.fullName : t.properties.noTenant}
                    </span>
                    <span style={{ color: 'var(--accent)', fontWeight: 600, flexShrink: 0 }}>
                      {t.common.view} →
                    </span>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="card">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t.common.unit}</th>
                  <th>{t.properties.type}</th>
                  <th>{t.common.status}</th>
                  <th className="text-right">{t.properties.surface}</th>
                  <th className="text-right">{t.properties.baseRent}</th>
                  <th className="text-right">{t.properties.syndic}</th>
                  <th className="text-right">{t.properties.deposit}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((prop) => (
                  <tr
                    key={prop.id}
                    style={{ cursor: 'pointer' }}
                    onClick={() => setSelectedPropertyId(prop.id)}
                  >
                    <td>
                      <div style={{ fontWeight: 600 }}>{prop.name}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        {prop.city} · {prop.neighborhood}
                      </div>
                    </td>
                    <td>{t.propertyTypes[prop.type]}</td>
                    <td>
                      <span className={`badge ${statusBadgeClass(prop.status)}`}>
                        <span className="status-dot" />
                        {t.propertyStatus[prop.status]}
                      </span>
                    </td>
                    <td className="text-right num">{prop.surfaceSqm} m²</td>
                    <td className="text-right num" style={{ fontWeight: 600 }}>
                      {formatMoney(prop.baseRentMad, cur, lang)}
                    </td>
                    <td className="text-right num">
                      {formatMoney(prop.syndicMad, cur, lang)}
                    </td>
                    <td className="text-right num">
                      {formatMoney(prop.depositMad, cur, lang)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Property Detail Drawer */}
      {selectedProperty && (() => {
        const metrics = computeUnitMonthMetrics(
          state,
          selectedProperty.id,
          state.selectedMonth
        );
        const active = getActiveTenantForProp(selectedProperty.id);
        return (
          <div className="drawer-backdrop" onClick={() => setSelectedPropertyId(null)}>
            <div className="drawer-panel" onClick={(e) => e.stopPropagation()}>
              <div className="modal-header">
                <div>
                  <h2>{selectedProperty.name}</h2>
                  <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
                    {t.propertyTypes[selectedProperty.type]} · {selectedProperty.city},{' '}
                    {selectedProperty.neighborhood}
                  </div>
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setSelectedPropertyId(null)}
                >
                  <X size={16} />
                </button>
              </div>

              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                {selectedProperty.imageUrl && (
                  <img
                    src={selectedProperty.imageUrl}
                    alt={selectedProperty.name}
                    style={{
                      width: '100%',
                      height: 170,
                      objectFit: 'cover',
                      borderRadius: 12,
                    }}
                  />
                )}

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                  <span className={`badge ${statusBadgeClass(selectedProperty.status)}`}>
                    <span className="status-dot" />
                    {t.propertyStatus[selectedProperty.status]}
                  </span>
                  <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                    {selectedProperty.surfaceSqm} m²
                    {selectedProperty.floor ? ` · ${selectedProperty.floor}` : ''}
                    {selectedProperty.rooms ? ` · ${selectedProperty.rooms} ${lang === 'fr' ? 'pièces' : 'rooms'}` : ''}
                  </div>
                </div>

                {/* Unit Monthly P&L */}
                <div className="card card-pad" style={{ background: 'var(--bg-subtle)', boxShadow: 'none' }}>
                  <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--text-muted)', marginBottom: 10 }}>
                    {t.properties.unitProfitability}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
                    <div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        {t.overview.collectedLabel}
                      </div>
                      <div className="num" style={{ fontWeight: 700, fontSize: 15, marginTop: 2 }}>
                        {formatMoney(metrics.collectedMad, cur, lang)}
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        {t.properties.monthlyExpenses}
                      </div>
                      <div className="num" style={{ fontWeight: 700, fontSize: 15, marginTop: 2, color: 'var(--warning)' }}>
                        {formatMoney(metrics.totalExpensesMad, cur, lang)}
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        {t.properties.unitNet}
                      </div>
                      <div className="num" style={{ fontWeight: 700, fontSize: 15, marginTop: 2, color: 'var(--accent)' }}>
                        {formatMoney(metrics.netMad, cur, lang)}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Financial Terms */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
                  <div className="card" style={{ padding: 12, boxShadow: 'none' }}>
                    <div className="prop-metric-label">{t.properties.baseRent}</div>
                    <div className="prop-metric-val num">
                      {formatMoney(selectedProperty.baseRentMad, cur, lang)}
                    </div>
                  </div>
                  <div className="card" style={{ padding: 12, boxShadow: 'none' }}>
                    <div className="prop-metric-label">{t.properties.syndic}</div>
                    <div className="prop-metric-val num">
                      {formatMoney(selectedProperty.syndicMad, cur, lang)}
                    </div>
                  </div>
                  <div className="card" style={{ padding: 12, boxShadow: 'none' }}>
                    <div className="prop-metric-label">{t.properties.deposit}</div>
                    <div className="prop-metric-val num">
                      {formatMoney(selectedProperty.depositMad, cur, lang)}
                    </div>
                  </div>
                </div>

                {/* Active Tenant or Onboarding CTA */}
                <div className="card" style={{ padding: 14, boxShadow: 'none' }}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>
                    {t.properties.currentLease}
                  </div>
                  {active ? (
                    <div>
                      <div style={{ fontWeight: 700 }}>{active.tenant.fullName}</div>
                      <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                        {active.tenant.phone} · {active.tenant.email}
                      </div>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                      <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>
                        {t.properties.noTenant}
                      </span>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => {
                          setSelectedPropertyId(null);
                          onStartOnboarding(selectedProperty.id);
                        }}
                      >
                        <UserPlus size={13} />
                        <span>{state.language === 'fr' ? 'Envoyer un contrat' : 'Send Contract'}</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Address & Amenities */}
                <div>
                  <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 4 }}>
                    {t.properties.address}
                  </div>
                  <div style={{ fontSize: 13.5 }}>{selectedProperty.address}</div>
                </div>

                <div>
                  <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 8 }}>
                    {t.properties.amenities}
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {selectedProperty.amenities.map((a) => (
                      <span key={a} className="badge badge-neutral">
                        {a}
                      </span>
                    ))}
                  </div>
                </div>

                {selectedProperty.notes && (
                  <div>
                    <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 4 }}>
                      {t.properties.notes}
                    </div>
                    <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                      {selectedProperty.notes}
                    </p>
                  </div>
                )}
              </div>

              <div className="modal-footer" style={{ justifyContent: 'space-between' }}>
                <button
                  type="button"
                  className="btn btn-danger-soft btn-sm"
                  onClick={() => {
                    deleteProperty(selectedProperty.id);
                    setSelectedPropertyId(null);
                  }}
                >
                  <Trash2 size={14} />
                  <span>{t.common.delete}</span>
                </button>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      setSelectedPropertyId(null);
                      onLogMaintenance(selectedProperty.id);
                    }}
                  >
                    <Wrench size={14} />
                    <span>{t.properties.logMaintenance}</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => {
                      openEditModal(selectedProperty);
                      setSelectedPropertyId(null);
                    }}
                  >
                    <Edit3 size={14} />
                    <span>{t.common.edit}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Add / Edit Property Modal */}
      {modalOpen && (
        <div className="modal-backdrop" onClick={() => setModalOpen(false)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>
                {editingProp ? t.properties.editProperty : t.properties.addProperty}
              </h2>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setModalOpen(false)}
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSaveProperty}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                {/* Airbnb Listing Link Importer */}
                <div
                  style={{
                    padding: '14px 16px',
                    borderRadius: 16,
                    border: '1px solid rgba(255, 56, 92, 0.28)',
                    background: 'linear-gradient(135deg, rgba(255, 56, 92, 0.065) 0%, rgba(255, 56, 92, 0.02) 100%)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontWeight: 800, fontSize: 13.5 }}>
                      <Sparkles size={15} color="#FF385C" />
                      <span>
                        {lang === 'fr' ? 'Importer depuis un lien Airbnb' : 'Import from Airbnb Link'}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setShowPasteFallback((prev) => !prev)}
                      style={{ fontSize: 11.5 }}
                    >
                      <ClipboardPaste size={13} />
                      <span>{lang === 'fr' ? 'Ou coller le texte' : 'Or paste text'}</span>
                    </button>
                  </div>

                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <div style={{ flex: 1, minWidth: 220, position: 'relative', display: 'flex', alignItems: 'center' }}>
                      <Link2 size={14} style={{ position: 'absolute', left: 11, color: 'var(--text-muted)' }} />
                      <input
                        type="url"
                        className="input"
                        style={{ paddingLeft: 32, width: '100%' }}
                        placeholder="https://www.airbnb.com/rooms/..."
                        value={airbnbUrl}
                        onChange={(e) => setAirbnbUrl(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleImportAirbnb();
                          }
                        }}
                      />
                    </div>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={importingAirbnb || !airbnbUrl.trim()}
                      onClick={() => void handleImportAirbnb()}
                      style={{ minWidth: 116 }}
                    >
                      {importingAirbnb ? (
                        <>
                          <Loader2 size={14} className="spin" />
                          <span>{lang === 'fr' ? 'Lecture...' : 'Fetching...'}</span>
                        </>
                      ) : (
                        <>
                          <Sparkles size={14} />
                          <span>{lang === 'fr' ? 'Importer' : 'Auto-Fill'}</span>
                        </>
                      )}
                    </button>
                  </div>

                  {importStatus && (
                    <div
                      style={{
                        fontSize: 12,
                        fontWeight: 600,
                        padding: '8px 11px',
                        borderRadius: 10,
                        background:
                          importStatus.kind === 'ok'
                            ? 'rgba(16, 185, 129, 0.12)'
                            : importStatus.kind === 'warn'
                              ? 'rgba(245, 158, 11, 0.14)'
                              : 'rgba(220, 38, 38, 0.1)',
                        color:
                          importStatus.kind === 'ok'
                            ? '#047857'
                            : importStatus.kind === 'warn'
                              ? '#b45309'
                              : '#b91c1c',
                      }}
                    >
                      {importStatus.text}
                    </div>
                  )}

                  {importedPhotos.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-secondary)' }}>
                        {lang === 'fr'
                          ? `Photos trouvées (${importedPhotos.length}) — cliquez pour choisir la couverture :`
                          : `Imported photos (${importedPhotos.length}) — click to pick cover:`}
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(84px, 1fr))', gap: 7 }}>
                        {importedPhotos.map((pic) => {
                          const selected = form.imageUrl === pic;
                          return (
                            <button
                              key={pic}
                              type="button"
                              onClick={() => setForm((prev) => ({ ...prev, imageUrl: pic }))}
                              style={{
                                position: 'relative',
                                padding: 0,
                                borderRadius: 10,
                                overflow: 'hidden',
                                height: 62,
                                cursor: 'pointer',
                                border: selected ? '2.5px solid #FF385C' : '1.5px solid var(--border-subtle)',
                                background: '#14110f',
                              }}
                            >
                              <img
                                src={pic}
                                alt="Airbnb listing"
                                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                              />
                              {selected && (
                                <span
                                  style={{
                                    position: 'absolute',
                                    top: 4,
                                    right: 4,
                                    width: 18,
                                    height: 18,
                                    borderRadius: '50%',
                                    background: '#FF385C',
                                    color: '#fff',
                                    display: 'grid',
                                    placeItems: 'center',
                                  }}
                                >
                                  <Check size={11} strokeWidth={3} />
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {showPasteFallback && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 4 }}>
                      <textarea
                        className="textarea"
                        rows={3}
                        placeholder={
                          lang === 'fr'
                            ? 'Ouvrez l’annonce Airbnb, faites Ctrl+A / Copier (ou copiez titre + description + équipements) et collez ici...'
                            : 'Open the Airbnb listing in your browser, copy the title/details/amenities, and paste here...'
                        }
                        value={pastedText}
                        onChange={(e) => setPastedText(e.target.value)}
                      />
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        style={{ alignSelf: 'flex-start' }}
                        disabled={!pastedText.trim()}
                        onClick={handleApplyPastedText}
                      >
                        <ClipboardPaste size={13} />
                        <span>
                          {lang === 'fr' ? 'Pré-remplir depuis le texte collé' : 'Auto-Fill from Pasted Text'}
                        </span>
                      </button>
                    </div>
                  )}
                </div>

                <div className="form-grid">
                  <div className="form-field full">
                    <label>{lang === 'fr' ? 'Nom du bien' : 'Property name'}</label>
                    <input
                      className="input"
                      required
                      placeholder="Ex : Appartement Guéliz Standing"
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                    />
                  </div>

                  <div className="form-field full">
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <ImageIcon size={13} />
                      <span>{lang === 'fr' ? 'Photo de couverture (URL HTTPS)' : 'Cover photo URL (HTTPS)'}</span>
                    </label>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                      <input
                        className="input"
                        style={{ flex: 1 }}
                        placeholder="https://a0.muscache.com/..."
                        value={form.imageUrl}
                        onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
                      />
                      {form.imageUrl && (form.imageUrl.startsWith('https://') || form.imageUrl.startsWith('http://')) && (
                        <img
                          src={form.imageUrl}
                          alt="Cover preview"
                          style={{ width: 58, height: 42, objectFit: 'cover', borderRadius: 8, border: '1px solid var(--border-subtle)', flexShrink: 0 }}
                        />
                      )}
                    </div>
                  </div>

                  <div className="form-field">
                    <label>{t.properties.type}</label>
                    <select
                      className="select"
                      value={form.type}
                      onChange={(e) =>
                        setForm({ ...form, type: e.target.value as PropertyType })
                      }
                    >
                      {PROPERTY_TYPES.map((tp) => (
                        <option key={tp} value={tp}>
                          {t.propertyTypes[tp]}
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
                        setForm({ ...form, status: e.target.value as PropertyStatus })
                      }
                    >
                      {PROPERTY_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {t.propertyStatus[st]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="form-field">
                    <label>{t.properties.city}</label>
                    <input
                      className="input"
                      value={form.city}
                      onChange={(e) => setForm({ ...form, city: e.target.value })}
                    />
                  </div>

                  <div className="form-field">
                    <label>{t.properties.neighborhood}</label>
                    <input
                      className="input"
                      placeholder="Anfa, Agdal, Guéliz..."
                      value={form.neighborhood}
                      onChange={(e) =>
                        setForm({ ...form, neighborhood: e.target.value })
                      }
                    />
                  </div>

                  <div className="form-field full">
                    <label>{t.properties.address}</label>
                    <input
                      className="input"
                      value={form.address}
                      onChange={(e) => setForm({ ...form, address: e.target.value })}
                    />
                  </div>

                  <div className="form-field">
                    <label>{t.properties.baseRent} (MAD)</label>
                    <input
                      type="number"
                      className="input"
                      min={0}
                      value={form.baseRentMad}
                      onChange={(e) =>
                        setForm({ ...form, baseRentMad: Number(e.target.value) })
                      }
                    />
                  </div>

                  <div className="form-field">
                    <label>{t.properties.syndic} (MAD)</label>
                    <input
                      type="number"
                      className="input"
                      min={0}
                      value={form.syndicMad}
                      onChange={(e) =>
                        setForm({ ...form, syndicMad: Number(e.target.value) })
                      }
                    />
                  </div>

                  <div className="form-field">
                    <label>{t.properties.deposit} (MAD)</label>
                    <input
                      type="number"
                      className="input"
                      min={0}
                      value={form.depositMad}
                      onChange={(e) =>
                        setForm({ ...form, depositMad: Number(e.target.value) })
                      }
                    />
                  </div>

                  <div className="form-field">
                    <label>{t.properties.surface} (m²)</label>
                    <input
                      type="number"
                      className="input"
                      min={1}
                      value={form.surfaceSqm}
                      onChange={(e) =>
                        setForm({ ...form, surfaceSqm: Number(e.target.value) })
                      }
                    />
                  </div>

                  <div className="form-field">
                    <label>{lang === 'fr' ? 'Tarif / nuit (MAD)' : 'Nightly Rate (MAD)'}</label>
                    <input
                      type="number"
                      className="input"
                      min={0}
                      value={form.nightlyRateMad}
                      onChange={(e) =>
                        setForm({ ...form, nightlyRateMad: Number(e.target.value) })
                      }
                    />
                  </div>

                  <div className="form-field">
                    <label>{lang === 'fr' ? 'Capacité (invités)' : 'Max Guests'}</label>
                    <input
                      type="number"
                      className="input"
                      min={1}
                      max={50}
                      value={form.maxGuests}
                      onChange={(e) =>
                        setForm({ ...form, maxGuests: Number(e.target.value) })
                      }
                    />
                  </div>

                  <div className="form-field full">
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 700 }}>
                      <input
                        type="checkbox"
                        checked={form.isPublic}
                        onChange={(e) => setForm({ ...form, isPublic: e.target.checked })}
                      />
                      <span>
                        {lang === 'fr'
                          ? 'Afficher ce logement sur le site public (réservable en ligne)'
                          : 'Publish this stay on the public website (open for reservations)'}
                      </span>
                    </label>
                  </div>

                  <div className="form-field full">
                    <label>{t.properties.amenities}</label>
                    <input
                      className="input"
                      value={form.amenitiesText}
                      onChange={(e) =>
                        setForm({ ...form, amenitiesText: e.target.value })
                      }
                    />
                  </div>

                  <div className="form-field full">
                    <label>{t.properties.notes}</label>
                    <textarea
                      className="textarea"
                      value={form.notes}
                      onChange={(e) => setForm({ ...form, notes: e.target.value })}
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
