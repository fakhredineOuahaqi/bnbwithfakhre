import React, { useMemo, useState } from 'react';
import {
  Bath,
  BedDouble,
  Building,
  Building2,
  Check,
  ChevronDown,
  ClipboardPaste,
  Copy,
  Edit3,
  ExternalLink,
  Home,
  Image as ImageIcon,
  LayoutGrid,
  Link2,
  List,
  Loader2,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Star,
  Store,
  Trash2,
  UserPlus,
  Users,
  Warehouse,
  Wrench,
  X,
} from 'lucide-react';
import type { Property, PropertyStatus, PropertyType } from '../types';
import { useApp } from '../context/AppContext';
import { getTranslations, tr } from '../utils/i18n';
import { formatMoney } from '../utils/currency';
import { computeUnitMonthMetrics } from '../utils/metrics';
import { parsePastedAirbnbText } from '../utils/airbnbParser';

interface PropertiesPageProps {
  propertyScope?: 'all' | 'own' | 'managed';
  embedded?: boolean;
  onStartOnboarding: (propertyId: string) => void;
  onLogMaintenance: (propertyId: string) => void;
}

const PROPERTY_TYPES: PropertyType[] = [
  'apartment',
  'private_room',
  'villa',
  'studio',
  'office',
  'commercial',
  'warehouse',
];

const PROPERTY_STATUSES: PropertyStatus[] = ['vacant', 'occupied', 'maintenance'];

const QUICK_AMENITIES = [
  'Wi-Fi / Fibre',
  'Climatisation',
  'Cuisine équipée',
  'Smart TV',
  'Parking',
  'Piscine',
  'Terrasse',
  'Balcon',
  'Lave-linge',
  'Sèche-linge',
  'Ascenseur',
  'Chauffage',
  'Jardin',
  'Hammam',
  'Jacuzzi / Spa',
  'Sécurité / Conciergerie',
  'Espace de travail',
];

function TypeIcon({ type, size = 22 }: { type: PropertyType; size?: number }) {
  switch (type) {
    case 'villa':
      return <Home size={size} />;
    case 'private_room':
      return <BedDouble size={size} />;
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

function getPropertyPhotos(prop: Property): string[] {
  const list = Array.isArray(prop.photos) ? prop.photos.filter(Boolean) : [];
  if (list.length > 0) {
    if (prop.imageUrl && !list.includes(prop.imageUrl)) {
      return [prop.imageUrl, ...list];
    }
    return list;
  }
  return prop.imageUrl ? [prop.imageUrl] : [];
}

export const PropertiesPage: React.FC<PropertiesPageProps> = ({
  propertyScope = 'all',
  embedded = false,
  onStartOnboarding,
  onLogMaintenance,
}) => {
  const { state, isBusy, addProperty, updateProperty, deleteProperty, refreshPortfolio } = useApp();
  const t = getTranslations(state.language);
  const lang = state.language;
  const ar = lang === 'ar';
  const tx = (f: string, e: string, a: string) => tr(lang, f, e, a);
  const cur = state.currency;

  const scopedProperties = useMemo(() => {
    if (propertyScope === 'own') return state.properties.filter((p) => !p.isManagedForOther);
    if (propertyScope === 'managed') return state.properties.filter((p) => p.isManagedForOther);
    return state.properties;
  }, [state.properties, propertyScope]);

  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [search, setSearch] = useState('');
  const [cityFilter, setCityFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState<'all' | PropertyType>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | PropertyStatus>('all');

  const [selectedPropertyId, setSelectedPropertyId] = useState<string | null>(null);
  const [drawerActivePhoto, setDrawerActivePhoto] = useState<string>('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProp, setEditingProp] = useState<Property | null>(null);
  const [savingProp, setSavingProp] = useState(false);

  // Airbnb import & live price sync state
  const [airbnbUrl, setAirbnbUrl] = useState('');
  const [importingAirbnb, setImportingAirbnb] = useState(false);
  const [syncingAllPrices, setSyncingAllPrices] = useState(false);
  const [syncingPropId, setSyncingPropId] = useState<string | null>(null);
  const [priceSyncFeedback, setPriceSyncFeedback] = useState<{ kind: 'ok' | 'warn' | 'err'; text: string } | null>(null);
  const [importStatus, setImportStatus] = useState<{
    kind: 'ok' | 'warn' | 'err';
    text: string;
    rating?: number | null;
    reviewCount?: number | null;
  } | null>(null);
  const [showPasteFallback, setShowPasteFallback] = useState(false);
  const [pastedText, setPastedText] = useState('');
  const [newPhotoUrl, setNewPhotoUrl] = useState('');
  const [newAmenity, setNewAmenity] = useState('');
  const [copiedMapsId, setCopiedMapsId] = useState<string | null>(null);

  const cities = useMemo(
    () => Array.from(new Set(scopedProperties.map((p) => p.city))).sort(),
    [scopedProperties]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedProperties.filter((p) => {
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
  }, [scopedProperties, search, cityFilter, typeFilter, statusFilter]);

  const selectedProperty = useMemo(
    () => scopedProperties.find((p) => p.id === selectedPropertyId) ?? null,
    [scopedProperties, selectedPropertyId]
  );

  // Streamlined Airbnb-inspired form state
  const [form, setForm] = useState({
    name: '',
    type: 'apartment' as PropertyType,
    status: 'vacant' as PropertyStatus,
    city: 'Marrakech',
    neighborhood: '',
    address: '',
    googleMapsUrl: '',
    surfaceSqm: 0,
    rooms: 1,
    beds: 1,
    bathrooms: 1,
    floor: '',
    baseRentMad: 0,
    syndicMad: 0,
    depositMad: 0,
    nightlyRateMad: 0,
    maxGuests: 2,
    isPublic: true,
    amenities: ['Wi-Fi / Fibre', 'Climatisation', 'Cuisine équipée'] as string[],
    description: '',
    summaryEn: '',
    notes: '',
    imageUrl: '',
    photos: [] as string[],
    airbnbUrl: '',
    isManagedForOther: false,
    ownerLabel: '',
    ownerCommissionPct: 0,
  });

  const resetImportState = () => {
    setAirbnbUrl('');
    setImportingAirbnb(false);
    setImportStatus(null);
    setShowPasteFallback(false);
    setPastedText('');
    setNewPhotoUrl('');
    setNewAmenity('');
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
      googleMapsUrl: '',
      surfaceSqm: 0,
      rooms: 1,
      beds: 1,
      bathrooms: 1,
      floor: '',
      baseRentMad: 0,
      syndicMad: 0,
      depositMad: 0,
      nightlyRateMad: 0,
      maxGuests: 2,
      isPublic: true,
      amenities: ['Wi-Fi / Fibre', 'Climatisation', 'Cuisine équipée'],
      description: '',
      summaryEn: '',
      notes: '',
      imageUrl: '',
      photos: [],
      airbnbUrl: '',
      isManagedForOther: false,
      ownerLabel: '',
      ownerCommissionPct: 0,
    });
    setModalOpen(true);
  };

  const openEditModal = (prop: Property) => {
    setEditingProp(prop);
    resetImportState();
    const gallery = getPropertyPhotos(prop);
    setAirbnbUrl(prop.airbnbUrl ?? '');
    setForm({
      name: prop.name,
      type: prop.type,
      status: prop.status,
      city: prop.city,
      neighborhood: prop.neighborhood,
      address: prop.address,
      googleMapsUrl: prop.googleMapsUrl ?? '',
      surfaceSqm: prop.surfaceSqm ?? 0,
      rooms: prop.rooms ?? 1,
      beds: prop.beds ?? 1,
      bathrooms: prop.bathrooms ?? 1,
      floor: prop.floor ?? '',
      baseRentMad: prop.baseRentMad ?? 0,
      syndicMad: prop.syndicMad ?? 0,
      depositMad: prop.depositMad ?? 0,
      nightlyRateMad: prop.nightlyRateMad ?? 0,
      maxGuests: prop.maxGuests ?? 2,
      isPublic: prop.isPublic !== false,
      amenities: [...prop.amenities],
      description: prop.summaryFr || prop.summaryEn || prop.notes || '',
      summaryEn: prop.summaryEn ?? '',
      notes: prop.notes ?? '',
      imageUrl: prop.imageUrl ?? gallery[0] ?? '',
      photos: gallery,
      airbnbUrl: prop.airbnbUrl ?? '',
      isManagedForOther: Boolean(prop.isManagedForOther),
      ownerLabel: prop.ownerLabel ?? '',
      ownerCommissionPct: Number(prop.ownerCommissionPct ?? 0),
    });
    setModalOpen(true);
  };

  const toggleAmenity = (label: string) => {
    setForm((prev) => {
      const exists = prev.amenities.some((a) => a.toLowerCase() === label.toLowerCase());
      return {
        ...prev,
        amenities: exists
          ? prev.amenities.filter((a) => a.toLowerCase() !== label.toLowerCase())
          : [...prev.amenities, label],
      };
    });
  };

  const handleAddCustomAmenity = () => {
    const val = newAmenity.trim();
    if (!val) return;
    setForm((prev) => {
      if (prev.amenities.some((a) => a.toLowerCase() === val.toLowerCase())) return prev;
      return { ...prev, amenities: [...prev.amenities, val] };
    });
    setNewAmenity('');
  };

  const handleAddPhotoUrl = () => {
    const val = newPhotoUrl.trim();
    if (!val || (!val.startsWith('https://') && !val.startsWith('asset:'))) return;
    setForm((prev) => {
      const photos = prev.photos.includes(val) ? prev.photos : [...prev.photos, val];
      return {
        ...prev,
        photos,
        imageUrl: prev.imageUrl || val,
      };
    });
    setNewPhotoUrl('');
  };

  const handleRemovePhoto = (pic: string) => {
    setForm((prev) => {
      const nextPhotos = prev.photos.filter((p) => p !== pic);
      const nextCover = prev.imageUrl === pic ? nextPhotos[0] || '' : prev.imageUrl;
      return { ...prev, photos: nextPhotos, imageUrl: nextCover };
    });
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
            text: tx(
              'Airbnb a bloqué la lecture automatique. Copiez le texte de l’annonce Airbnb et collez-le ci-dessous.',
              data.message || 'Airbnb blocked automated fetching. Paste the listing text below.',
              'حظر Airbnb الجلب التلقائي. انسخ نص الإعلان من Airbnb وألصقه أدناه.'
            ),
          });
        } else {
          setImportStatus({
            kind: 'err',
            text:
              data.message ||
              tx(
                'Lien Airbnb invalide (utilisez airbnb.com, airbnb.fr ou abnb.me).',
                'Invalid Airbnb URL (use airbnb.com, airbnb.fr, or abnb.me).',
                'رابط Airbnb غير صالح (استخدم airbnb.com أو airbnb.fr أو abnb.me).'
              ),
          });
        }
        return;
      }

      const l = data.listing as {
        sourceUrl?: string;
        name?: string;
        type?: PropertyType;
        city?: string;
        neighborhood?: string;
        address?: string;
        rooms?: number | null;
        beds?: number | null;
        bathrooms?: number | null;
        maxGuests?: number | null;
        surfaceSqm?: number | null;
        nightlyRateMad?: number | null;
        rating?: number | null;
        reviewCount?: number | null;
        amenities?: string[];
        summary?: string;
        notes?: string;
        imageUrl?: string;
        photos?: string[];
      };

      const photos = Array.isArray(l.photos) ? l.photos : l.imageUrl ? [l.imageUrl] : [];
      setForm((prev) => ({
        ...prev,
        name: l.name || prev.name,
        type: l.type || prev.type,
        city: l.city || prev.city,
        neighborhood: l.neighborhood || prev.neighborhood,
        address: l.address || prev.address,
        rooms: l.rooms ?? prev.rooms,
        beds: l.beds ?? prev.beds,
        bathrooms: l.bathrooms ?? prev.bathrooms,
        maxGuests: l.maxGuests ?? prev.maxGuests,
        surfaceSqm: l.surfaceSqm ?? prev.surfaceSqm,
        nightlyRateMad: l.nightlyRateMad ?? prev.nightlyRateMad,
        amenities:
          Array.isArray(l.amenities) && l.amenities.length > 0 ? l.amenities : prev.amenities,
        description: l.summary || prev.description,
        summaryEn: l.summary || prev.summaryEn,
        notes: l.notes || prev.notes,
        imageUrl: l.imageUrl || photos[0] || prev.imageUrl,
        photos: photos.length > 0 ? photos : prev.photos,
        airbnbUrl: l.sourceUrl || url,
      }));
      setImportStatus({
        kind: 'ok',
        rating: l.rating,
        reviewCount: l.reviewCount,
        text: tx(
          `Import réussi · ${photos.length} photo${photos.length > 1 ? 's' : ''} récupérée${photos.length > 1 ? 's' : ''}`,
          `Imported · ${photos.length} photo${photos.length > 1 ? 's' : ''} fetched`,
          `تم الاستيراد بنجاح · تم جلب ${photos.length} صور`
        ),
      });
    } catch {
      setShowPasteFallback(true);
      setImportStatus({
        kind: 'err',
        text: tx(
          'Erreur réseau. Utilisez le collage rapide ci-dessous.',
          'Network error. Try the smart paste fallback below.',
          'خطأ في الشبكة. استخدم خيار اللصق السريع أدناه.'
        ),
      });
    } finally {
      setImportingAirbnb(false);
    }
  };

  const handleApplyPastedText = () => {
    if (!pastedText.trim()) return;
    const parsed = parsePastedAirbnbText(pastedText, airbnbUrl);
    setForm((prev) => {
      const nextPhotos =
        parsed.imageUrl && !prev.photos.includes(parsed.imageUrl)
          ? [parsed.imageUrl, ...prev.photos]
          : prev.photos;
      return {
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
        amenities: parsed.amenities.length > 0 ? parsed.amenities : prev.amenities,
        description: parsed.notes ? parsed.notes.slice(0, 1100) : prev.description,
        summaryEn: parsed.notes ? parsed.notes.slice(0, 1100) : prev.summaryEn,
        notes: parsed.notes || prev.notes,
        imageUrl: parsed.imageUrl || prev.imageUrl || nextPhotos[0] || '',
        photos: nextPhotos,
        airbnbUrl: airbnbUrl.trim() || prev.airbnbUrl,
      };
    });
    setImportStatus({
      kind: 'ok',
      text: tx(
        'Champs pré-remplis depuis le texte collé.',
        'Auto-filled from pasted text.',
        'تمت تعبئة الحقول تلقائيًا من النص الملصق.'
      ),
    });
  };

  const handleSaveProperty = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || savingProp) return;
    const cleanPhotos = form.photos.filter(Boolean);
    const cover = form.imageUrl.trim() || cleanPhotos[0] || undefined;
    const orderedPhotos =
      cover && cleanPhotos.includes(cover)
        ? [cover, ...cleanPhotos.filter((p) => p !== cover)]
        : cover
          ? [cover, ...cleanPhotos]
          : cleanPhotos;

    const payload = {
      name: form.name.trim(),
      type: form.type,
      status: form.status,
      city: form.city.trim() || 'Marrakech',
      neighborhood: form.neighborhood.trim() || form.city.trim() || 'Marrakech',
      address:
        form.address.trim() ||
        `${form.neighborhood.trim() || form.city.trim()}, ${form.city.trim() || 'Marrakech'}`,
      surfaceSqm: Number(form.surfaceSqm) || 0,
      rooms: Math.max(0, Number(form.rooms) || 0),
      beds: Math.max(0, Number(form.beds) || 0),
      bathrooms: Math.max(0, Number(form.bathrooms) || 0),
      floor: form.floor.trim(),
      baseRentMad: Number(form.baseRentMad) || 0,
      syndicMad: Number(form.syndicMad) || 0,
      depositMad: Number(form.depositMad) || 0,
      nightlyRateMad: Number(form.nightlyRateMad) || 0,
      maxGuests: Math.max(1, Number(form.maxGuests) || 2),
      isPublic: form.isPublic,
      amenities: form.amenities.filter(Boolean),
      notes: form.notes.trim() || form.description.trim(),
      imageUrl: cover,
      photos: orderedPhotos,
      airbnbUrl: form.airbnbUrl.trim() || undefined,
      googleMapsUrl: form.googleMapsUrl.trim() || undefined,
      summaryFr: form.description.trim() || undefined,
      summaryEn: form.summaryEn.trim() || form.description.trim() || undefined,
      isManagedForOther: form.isManagedForOther,
      ownerLabel: form.isManagedForOther ? (form.ownerLabel.trim() || tx('Propriétaire', 'Owner', 'المالك')) : '',
      ownerCommissionPct: form.isManagedForOther ? Math.max(0, Math.min(100, Number(form.ownerCommissionPct) || 0)) : 0,
    };
    setSavingProp(true);
    try {
      const ok = editingProp
        ? await updateProperty(editingProp.id, payload)
        : await addProperty(payload);
      if (ok) setModalOpen(false);
    } finally {
      setSavingProp(false);
    }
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

  const openDrawer = (prop: Property) => {
    setSelectedPropertyId(prop.id);
    const pics = getPropertyPhotos(prop);
    setDrawerActivePhoto(pics[0] || '');
  };

  const handleSyncAirbnbPrices = async (propertyId?: string) => {
    if (syncingAllPrices || syncingPropId) return;
    setPriceSyncFeedback(null);
    if (propertyId) setSyncingPropId(propertyId);
    else setSyncingAllPrices(true);
    try {
      const res = await fetch('/api/admin/portfolio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(
          propertyId
            ? { action: 'airbnb.sync_price', id: propertyId }
            : { action: 'airbnb.sync_all_prices' }
        ),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data.error === 'not_configured') {
          setPriceSyncFeedback({
            kind: 'warn',
            text: tx(
              'Synchro auto prête : créez un compte gratuit sur apify.com (5 $/mois offerts, sans carte), copiez votre token API et ajoutez APIFY_API_TOKEN sur Vercel.',
              'Auto-sync is wired! Create a free apify.com account ($5/mo free, no card) and add APIFY_API_TOKEN in Vercel env vars.',
              'المزامنة التلقائية جاهزة: أنشئ حسابًا مجانيًا على apify.com (رصيد 5$ شهريًا مجانًا دون بطاقة) وأضف APIFY_API_TOKEN في متغيرات Vercel.'
            ),
          });
        } else {
          setPriceSyncFeedback({
            kind: 'err',
            text:
              data.message ||
              tx(
                'Impossible de récupérer le prix Airbnb pour le moment.',
                'Could not sync Airbnb price right now.',
                'تعذّر جلب السعر من Airbnb حاليًا.'
              ),
          });
        }
        await refreshPortfolio();
        return;
      }
      await refreshPortfolio();
      const updatedList = Array.isArray(data.summary?.updated) ? data.summary.updated : [];
      const failedCount = Number(data.summary?.failed ?? 0);
      if (propertyId && updatedList[0]) {
        setPriceSyncFeedback({
          kind: 'ok',
          text: tx(
            `Prix mis à jour depuis Airbnb : ${updatedList[0].nightlyRateMad} MAD / nuit (${updatedList[0].sourceLabel}).`,
            `Price synced from Airbnb: ${updatedList[0].nightlyRateMad} MAD / night (${updatedList[0].sourceLabel}).`,
            `تم تحديث السعر من Airbnb: ${updatedList[0].nightlyRateMad} د.م. / ليلة (${updatedList[0].sourceLabel}).`
          ),
        });
      } else {
        setPriceSyncFeedback({
          kind: failedCount > 0 ? 'warn' : 'ok',
          text: tx(
            `${updatedList.length} tarif(s) mis à jour depuis Airbnb${failedCount > 0 ? ` · ${failedCount} indisponible(s)` : ''}.`,
            `Updated ${updatedList.length} Airbnb price(s)${failedCount > 0 ? ` · ${failedCount} unavailable` : ''}.`,
            `تم تحديث ${updatedList.length} سعر من Airbnb${failedCount > 0 ? ` · ${failedCount} غير متاح` : ''}.`
          ),
        });
      }
    } catch {
      setPriceSyncFeedback({
        kind: 'err',
        text: tx('Erreur réseau pendant la synchronisation.', 'Network error during sync.', 'خطأ في الشبكة أثناء المزامنة.'),
      });
    } finally {
      setSyncingAllPrices(false);
      setSyncingPropId(null);
    }
  };

  const airbnbLinkedCount = useMemo(
    () => scopedProperties.filter((p) => Boolean(p.airbnbUrl && /^https?:\/\//i.test(p.airbnbUrl))).length,
    [scopedProperties]
  );

  // Merge standard Airbnb pills + any custom imported amenities
  const displayedAmenityOptions = useMemo(() => {
    const list = [...QUICK_AMENITIES];
    for (const a of form.amenities) {
      if (!list.some((x) => x.toLowerCase() === a.toLowerCase())) {
        list.push(a);
      }
    }
    return list;
  }, [form.amenities]);

  return (
    <div>
      <div className="page-header" style={embedded ? { marginBottom: 14 } : undefined}>
        {embedded ? (
          <div>
            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>
              {tx('Fiche du bien', 'Property details', 'تفاصيل الشقة')}
            </h2>
            <p style={{ margin: '2px 0 0', fontSize: 12.5, color: 'var(--text-muted)' }}>
              {tx('Photos, règles, lien Airbnb et tarifs.', 'Photos, house rules, Airbnb link & rates.', 'الصور وقواعد المنزل ورابط Airbnb والأسعار.')}
            </p>
          </div>
        ) : (
          <div>
            <h1>{t.properties.title}</h1>
            <p>{t.properties.subtitle}</p>
          </div>
        )}
        <div className="header-actions">
          {airbnbLinkedCount > 0 && (
            <button
              type="button"
              className="btn btn-secondary"
              disabled={syncingAllPrices || Boolean(syncingPropId)}
              onClick={() => void handleSyncAirbnbPrices()}
              title={tx(
                'Mettre à jour les tarifs par nuit depuis Airbnb pour tous les biens liés',
                'Refresh nightly rates from Airbnb for all linked properties',
                'تحديث الأسعار الليلية من Airbnb لجميع العقارات المرتبطة'
              )}
            >
              <RefreshCw size={14} className={syncingAllPrices ? 'spin' : undefined} />
              <span>
                {syncingAllPrices
                  ? tx('Synchro...', 'Syncing...', 'جارٍ المزامنة...')
                  : tx('Sync prix Airbnb', 'Sync Airbnb Prices', 'مزامنة أسعار Airbnb')}
              </span>
            </button>
          )}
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

      {priceSyncFeedback && (
        <div
          style={{
            marginBottom: 14,
            padding: '10px 14px',
            borderRadius: 12,
            fontSize: 12.6,
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            background:
              priceSyncFeedback.kind === 'ok'
                ? 'rgba(16, 185, 129, 0.1)'
                : priceSyncFeedback.kind === 'warn'
                  ? 'rgba(245, 158, 11, 0.12)'
                  : 'rgba(239, 68, 68, 0.1)',
            border:
              priceSyncFeedback.kind === 'ok'
                ? '1px solid rgba(16, 185, 129, 0.35)'
                : priceSyncFeedback.kind === 'warn'
                  ? '1px solid rgba(245, 158, 11, 0.4)'
                  : '1px solid rgba(239, 68, 68, 0.35)',
            color:
              priceSyncFeedback.kind === 'ok'
                ? '#047857'
                : priceSyncFeedback.kind === 'warn'
                  ? '#b45309'
                  : '#b91c1c',
          }}
        >
          <span>{priceSyncFeedback.text}</span>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ padding: 2 }}
            onClick={() => setPriceSyncFeedback(null)}
          >
            <X size={13} />
          </button>
        </div>
      )}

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
            {t.common.all} ({scopedProperties.length})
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
            const pics = getPropertyPhotos(prop);
            const active = getActiveTenantForProp(prop.id);
            const hasNightly = (prop.nightlyRateMad ?? 0) > 0;
            const deleting = isBusy(`property.delete:${prop.id}`);
            const busy = deleting || isBusy(`property.update:${prop.id}`) || isBusy(`property.duplicate:${prop.id}`);
            return (
              <article
                key={prop.id}
                className={`property-card ${deleting ? 'mh-item-deleting' : busy ? 'mh-item-busy' : ''}`}
                onClick={() => openDrawer(prop)}
              >
                <div className="property-media">
                  {pics[0] ? (
                    <img src={pics[0]} alt={prop.name} loading="lazy" />
                  ) : (
                    <div className="property-media-fallback">
                      <TypeIcon type={prop.type} size={32} />
                      <span style={{ fontSize: 12, fontWeight: 600 }}>
                        {t.propertyTypes[prop.type]}
                      </span>
                    </div>
                  )}
                  <div className="property-media-badges">
                    <span className="glass-pill">
                      {t.propertyTypes[prop.type]}
                      {pics.length > 1
                        ? ` · ${pics.length} ${tx('photos', 'photos', 'صور')}`
                        : ''}
                    </span>
                    {prop.isManagedForOther && (
                      <span className="mh-owner-badge-pill">
                        {tx(
                          `Pour ${prop.ownerLabel || 'tiers'}`,
                          `For ${prop.ownerLabel || 'owner'}`,
                          `لصالح ${prop.ownerLabel || 'المالك'}`
                        )}
                      </span>
                    )}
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
                        {prop.neighborhood || prop.city}, {prop.city}
                        {prop.maxGuests ? ` · ${prop.maxGuests} ${tx('voy.', 'guests', 'ضيوف')}` : ''}
                        {prop.rooms ? ` · ${prop.rooms} ${tx('ch.', 'br.', 'غرف')}` : ''}
                        {prop.surfaceSqm > 0 ? ` · ${prop.surfaceSqm} ${t.common.sqm}` : ''}
                      </span>
                    </div>
                  </div>

                  <div className="property-metrics">
                    <div>
                      <div className="prop-metric-label">
                        {hasNightly
                          ? tx('Tarif / nuit', 'Per night', 'السعر / ليلة')
                          : tx('Loyer HC', 'Base rent', 'الإيجار الأساسي')}
                      </div>
                      <div className="prop-metric-val num" dir="ltr">
                        {formatMoney(hasNightly ? prop.nightlyRateMad! : prop.baseRentMad, cur, lang)}
                      </div>
                    </div>
                    <div>
                      <div className="prop-metric-label">
                        {tx('Voyageurs', 'Guests', 'الضيوف')}
                      </div>
                      <div className="prop-metric-val num">{prop.maxGuests ?? 2}</div>
                    </div>
                    <div>
                      <div className="prop-metric-label">
                        {tx('Chambres', 'Beds', 'الغرف')}
                      </div>
                      <div className="prop-metric-val num" dir="ltr">
                        {prop.rooms ?? 1}
                        {prop.beds ? ` / ${prop.beds}` : ''}
                      </div>
                    </div>
                  </div>

                  <div className="property-footer">
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {active
                        ? active.tenant.fullName
                        : prop.isPublic !== false
                          ? tx('En ligne', 'Published', 'منشور')
                          : t.properties.noTenant}
                    </span>
                    <span style={{ color: deleting ? '#dc2626' : 'var(--accent)', fontWeight: 600, flexShrink: 0, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      {deleting ? (
                        <>
                          <Loader2 size={12} className="spin" />
                          <span>{tx('Suppression...', 'Deleting...', 'جارٍ الحذف...')}</span>
                        </>
                      ) : (
                        `${t.common.view} ${ar ? '←' : '→'}`
                      )}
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
                  <th className="text-right">{tx('Photos', 'Photos', 'الصور')}</th>
                  <th className="text-right">{tx('Voyageurs', 'Guests', 'الضيوف')}</th>
                  <th className="text-right">{tx('Tarif / nuit', 'Nightly', 'السعر / ليلة')}</th>
                  <th className="text-right">{t.properties.surface}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((prop) => {
                  const pics = getPropertyPhotos(prop);
                  const deleting = isBusy(`property.delete:${prop.id}`);
                  const busy = deleting || isBusy(`property.update:${prop.id}`) || isBusy(`property.duplicate:${prop.id}`);
                  return (
                    <tr
                      key={prop.id}
                      className={deleting ? 'mh-item-deleting' : busy ? 'mh-item-busy' : undefined}
                      style={{ cursor: 'pointer' }}
                      onClick={() => openDrawer(prop)}
                    >
                      <td>
                        <div style={{ fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          {deleting && <Loader2 size={13} className="spin" />}
                          <span>{prop.name}</span>
                        </div>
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
                      <td className="text-right num">{pics.length}</td>
                      <td className="text-right num">{prop.maxGuests ?? 2}</td>
                      <td className="text-right num" dir="ltr" style={{ fontWeight: 600 }}>
                        {formatMoney(prop.nightlyRateMad || prop.baseRentMad, cur, lang)}
                      </td>
                      <td className="text-right num">
                        {prop.surfaceSqm > 0 ? `${prop.surfaceSqm} ${t.common.sqm}` : '—'}
                      </td>
                    </tr>
                  );
                })}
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
        const pics = getPropertyPhotos(selectedProperty);
        const mainPhoto = drawerActivePhoto && pics.includes(drawerActivePhoto) ? drawerActivePhoto : pics[0] || '';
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
                  aria-label={tx('Fermer', 'Close', 'إغلاق')}
                >
                  <X size={16} />
                </button>
              </div>

              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                {mainPhoto && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <img
                      src={mainPhoto}
                      alt={selectedProperty.name}
                      style={{
                        width: '100%',
                        height: 210,
                        objectFit: 'cover',
                        borderRadius: 12,
                      }}
                    />
                    {pics.length > 1 && (
                      <div className="drawer-gallery-strip">
                        {pics.map((pic, idx) => (
                          <button
                            key={pic}
                            type="button"
                            className={`drawer-gallery-thumb ${pic === mainPhoto ? 'active' : ''}`}
                            onClick={() => setDrawerActivePhoto(pic)}
                            title={`${tx('Photo', 'Photo', 'صورة')} ${idx + 1}`}
                          >
                            <img src={pic} alt={`${selectedProperty.name} ${idx + 1}`} loading="lazy" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <span className={`badge ${statusBadgeClass(selectedProperty.status)}`}>
                      <span className="status-dot" />
                      {t.propertyStatus[selectedProperty.status]}
                    </span>
                    {selectedProperty.isManagedForOther && (
                      <span className="mh-owner-badge-pill">
                        {tx(
                          `Pour ${selectedProperty.ownerLabel || 'tiers'}${selectedProperty.ownerCommissionPct ? ` · ${selectedProperty.ownerCommissionPct}% com.` : ''}`,
                          `For ${selectedProperty.ownerLabel || 'owner'}${selectedProperty.ownerCommissionPct ? ` · ${selectedProperty.ownerCommissionPct}% fee` : ''}`,
                          `لصالح ${selectedProperty.ownerLabel || 'المالك'}${selectedProperty.ownerCommissionPct ? ` · عمولة ${selectedProperty.ownerCommissionPct}%` : ''}`
                        )}
                      </span>
                    )}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 12.5, color: 'var(--text-secondary)' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <Users size={13} /> {selectedProperty.maxGuests ?? 2}
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <BedDouble size={13} /> {selectedProperty.beds ?? selectedProperty.rooms ?? 1}
                    </span>
                    {selectedProperty.bathrooms ? (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <Bath size={13} /> {selectedProperty.bathrooms}
                      </span>
                    ) : null}
                    {selectedProperty.surfaceSqm > 0 ? <span>{selectedProperty.surfaceSqm} {t.common.sqm}</span> : null}
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
                  <div className="card" style={{ padding: 12, boxShadow: 'none' }}>
                    <div className="prop-metric-label">
                      {tx('Tarif / nuit', 'Nightly rate', 'السعر / ليلة')}
                    </div>
                    <div className="prop-metric-val num" dir="ltr" style={{ color: 'var(--accent)' }}>
                      {formatMoney(selectedProperty.nightlyRateMad ?? 0, cur, lang)}
                    </div>
                  </div>
                  <div className="card" style={{ padding: 12, boxShadow: 'none' }}>
                    <div className="prop-metric-label">{t.properties.unitNet}</div>
                    <div className="prop-metric-val num" dir="ltr">
                      {formatMoney(metrics.netMad, cur, lang)}
                    </div>
                  </div>
                  <div className="card" style={{ padding: 12, boxShadow: 'none' }}>
                    <div className="prop-metric-label">{tx('Photos', 'Photos', 'الصور')}</div>
                    <div className="prop-metric-val num">{pics.length}</div>
                  </div>
                </div>

                {(selectedProperty.airbnbUrl || selectedProperty.googleMapsUrl) && (
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {selectedProperty.googleMapsUrl && /^https?:\/\//i.test(selectedProperty.googleMapsUrl) && (
                      <>
                        <a
                          href={selectedProperty.googleMapsUrl}
                          target="_blank"
                          rel="noreferrer noopener"
                          className="btn btn-primary btn-sm"
                          style={{ textDecoration: 'none' }}
                        >
                          <MapPin size={13} />
                          <span>{tx('Google Maps', 'Google Maps', 'خرائط Google')}</span>
                        </a>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => {
                            void navigator.clipboard?.writeText(selectedProperty.googleMapsUrl || '').then(() => {
                              setCopiedMapsId(selectedProperty.id);
                              window.setTimeout(
                                () => setCopiedMapsId((cur) => (cur === selectedProperty.id ? null : cur)),
                                2000
                              );
                            });
                          }}
                        >
                          {copiedMapsId === selectedProperty.id ? <Check size={13} color="#047857" /> : <Copy size={13} />}
                          <span>
                            {copiedMapsId === selectedProperty.id
                              ? tx('Copié !', 'Copied!', 'تم النسخ!')
                              : tx('Copier le lien', 'Copy Link', 'نسخ الرابط')}
                          </span>
                        </button>
                      </>
                    )}
                    {selectedProperty.airbnbUrl && /^https?:\/\//i.test(selectedProperty.airbnbUrl) && (
                      <>
                        <a
                          href={selectedProperty.airbnbUrl}
                          target="_blank"
                          rel="noreferrer noopener"
                          className="btn btn-secondary btn-sm"
                          style={{ textDecoration: 'none' }}
                        >
                          <ExternalLink size={13} />
                          <span>{tx('Ouvrir sur Airbnb', 'View on Airbnb', 'عرض على Airbnb')}</span>
                        </a>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={syncingAllPrices || Boolean(syncingPropId)}
                          onClick={() => void handleSyncAirbnbPrices(selectedProperty.id)}
                        >
                          <RefreshCw
                            size={13}
                            className={syncingPropId === selectedProperty.id ? 'spin' : undefined}
                          />
                          <span>
                            {syncingPropId === selectedProperty.id
                              ? tx('Synchro...', 'Syncing...', 'جارٍ المزامنة...')
                              : tx('Sync prix', 'Sync price', 'مزامنة السعر')}
                          </span>
                        </button>
                      </>
                    )}
                  </div>
                )}

                {selectedProperty.airbnbUrl && selectedProperty.airbnbLastSyncedAt && (
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: -4 }}>
                    {tx('Dernière synchro Airbnb :', 'Last Airbnb sync:', 'آخر مزامنة مع Airbnb:')}{' '}
                    <strong dir="ltr">
                      {new Date(selectedProperty.airbnbLastSyncedAt).toLocaleString(
                        ar ? 'ar-MA-u-nu-latn' : lang === 'fr' ? 'fr-FR' : 'en-US'
                      )}
                    </strong>
                    {selectedProperty.airbnbPriceSource ? ` · ${selectedProperty.airbnbPriceSource}` : ''}
                    {selectedProperty.airbnbSyncStatus && selectedProperty.airbnbSyncStatus !== 'ok' && selectedProperty.airbnbSyncError
                      ? ` · (${selectedProperty.airbnbSyncError})`
                      : ''}
                  </div>
                )}

                <div className="card" style={{ padding: 14, boxShadow: 'none' }}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>
                    {t.properties.currentLease}
                  </div>
                  {active ? (
                    <div>
                      <div style={{ fontWeight: 700 }}>{active.tenant.fullName}</div>
                      <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 2 }} dir="ltr">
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
                        <span>{tx('Envoyer un contrat', 'Send Contract', 'إرسال عقد')}</span>
                      </button>
                    </div>
                  )}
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

                {(selectedProperty.summaryFr || selectedProperty.notes) && (
                  <div>
                    <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 4 }}>
                      {tx('Description', 'Description', 'الوصف')}
                    </div>
                    <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.55, whiteSpace: 'pre-line' }}>
                      {selectedProperty.summaryFr || selectedProperty.notes}
                    </p>
                  </div>
                )}
              </div>

              <div className="modal-footer" style={{ justifyContent: 'space-between' }}>
                {(() => {
                  const deleting = isBusy(`property.delete:${selectedProperty.id}`);
                  return (
                    <>
                      <button
                        type="button"
                        className="btn btn-danger-soft btn-sm"
                        disabled={deleting}
                        onClick={async () => {
                          const ok = await deleteProperty(selectedProperty.id);
                          if (ok) setSelectedPropertyId(null);
                        }}
                      >
                        {deleting ? <Loader2 size={14} className="spin" /> : <Trash2 size={14} />}
                        <span>{deleting ? tx('Suppression...', 'Deleting...', 'جارٍ الحذف...') : t.common.delete}</span>
                      </button>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={deleting}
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
                          disabled={deleting}
                          onClick={() => {
                            openEditModal(selectedProperty);
                            setSelectedPropertyId(null);
                          }}
                        >
                    <Edit3 size={14} />
                    <span>{t.common.edit}</span>
                  </button>
                </div>
                    </>
                  );
                })()}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Airbnb-Inspired Streamlined Add / Edit Property Modal */}
      {modalOpen && (
        <div className="modal-backdrop" onClick={() => setModalOpen(false)}>
          <div className="modal-dialog wide" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h2>
                  {editingProp
                    ? tx('Modifier le logement', 'Edit Listing', 'تعديل الإعلان')
                    : tx('Ajouter un logement', 'Add Listing', 'إضافة عقار جديد')}
                </h2>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setModalOpen(false)}
                aria-label={tx('Fermer', 'Close', 'إغلاق')}
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSaveProperty}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {/* 1. Airbnb Link Importer */}
                <div
                  className="prop-modal-section"
                  style={{
                    borderColor: 'rgba(255, 56, 92, 0.3)',
                    background:
                      'linear-gradient(135deg, rgba(255, 56, 92, 0.065) 0%, rgba(255, 56, 92, 0.015) 100%)',
                  }}
                >
                  <div className="prop-modal-section-head">
                    <span className="prop-modal-section-title">
                      <Sparkles size={15} color="#FF385C" />
                      <span>
                        {tx('Importer depuis un lien Airbnb', 'Import from Airbnb', 'استيراد من رابط Airbnb')}
                      </span>
                    </span>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setShowPasteFallback((prev) => !prev)}
                      style={{ fontSize: 11.5 }}
                    >
                      <ClipboardPaste size={13} />
                      <span>{tx('Coller le texte', 'Paste text', 'لصق النص')}</span>
                    </button>
                  </div>

                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <div
                      dir="ltr"
                      style={{
                        flex: 1,
                        minWidth: 220,
                        position: 'relative',
                        display: 'flex',
                        alignItems: 'center',
                      }}
                    >
                      <Link2
                        size={14}
                        style={{ position: 'absolute', left: 11, color: 'var(--text-muted)' }}
                      />
                      <input
                        type="text"
                        inputMode="url"
                        dir="ltr"
                        className="input"
                        style={{ paddingLeft: 32, width: '100%' }}
                        placeholder="https://fr.airbnb.com/rooms/..."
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
                          <span>{tx('Import...', 'Fetching...', 'جارٍ الاستيراد...')}</span>
                        </>
                      ) : (
                        <>
                          <Sparkles size={14} />
                          <span>{tx('Importer', 'Auto-Fill', 'استيراد تلقائي')}</span>
                        </>
                      )}
                    </button>
                  </div>

                  {importStatus && (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        flexWrap: 'wrap',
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
                      <span>{importStatus.text}</span>
                      {importStatus.rating ? (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }} dir="ltr">
                          <Star size={12} fill="currentColor" />
                          {importStatus.rating}
                          {importStatus.reviewCount ? ` (${importStatus.reviewCount})` : ''}
                        </span>
                      ) : null}
                    </div>
                  )}

                  {showPasteFallback && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <textarea
                        className="textarea"
                        rows={3}
                        placeholder={tx(
                          'Collez ici le texte copié depuis la page Airbnb...',
                          'Paste listing text copied from Airbnb...',
                          'ألصق هنا النص المنسوخ من صفحة Airbnb...'
                        )}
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
                        <span>{tx('Pré-remplir', 'Auto-Fill', 'تعبئة تلقائية')}</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* 2. Full Photo Gallery (ALL photos from Airbnb shown!) */}
                <div className="prop-modal-section">
                  <div className="prop-modal-section-head">
                    <span className="prop-modal-section-title">
                      <ImageIcon size={15} />
                      <span>
                        {tx(
                          `Photos (${form.photos.length})`,
                          `Photos (${form.photos.length})`,
                          `الصور (${form.photos.length})`
                        )}
                      </span>
                    </span>
                    {form.photos.length > 0 && (
                      <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        {tx(
                          'Cliquez pour choisir la couverture',
                          'Click any photo to set cover',
                          'انقر على أي صورة لتعيينها كغلاف'
                        )}
                      </span>
                    )}
                  </div>

                  {form.photos.length > 0 && (
                    <div className="prop-photo-grid">
                      {form.photos.map((pic, idx) => {
                        const isCover = (form.imageUrl || form.photos[0]) === pic;
                        return (
                          <div
                            key={pic}
                            className={`prop-photo-tile ${isCover ? 'is-cover' : ''}`}
                          >
                            <button
                              type="button"
                              className="prop-photo-tile-btn"
                              onClick={() => setForm((prev) => ({ ...prev, imageUrl: pic }))}
                              title={`${tx('Photo', 'Photo', 'صورة')} ${idx + 1}`}
                            >
                              <img src={pic} alt={`${tx('Photo', 'Listing', 'صورة')} ${idx + 1}`} loading="lazy" />
                            </button>
                            {isCover && (
                              <span className="prop-photo-cover-badge">
                                {tx('Couverture', 'Cover', 'الغلاف')}
                              </span>
                            )}
                            <button
                              type="button"
                              className="prop-photo-remove"
                              onClick={() => handleRemovePhoto(pic)}
                              aria-label={tx('Supprimer la photo', 'Remove photo', 'حذف الصورة')}
                            >
                              <X size={11} strokeWidth={2.8} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      type="url"
                      dir="ltr"
                      className="input"
                      style={{ flex: 1 }}
                      placeholder={tx(
                        'Ajouter une URL photo (https://...)',
                        'Add a photo URL (https://...)',
                        'أضف رابط صورة (https://...)'
                      )}
                      value={newPhotoUrl}
                      onChange={(e) => setNewPhotoUrl(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddPhotoUrl();
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={handleAddPhotoUrl}
                      disabled={!newPhotoUrl.trim()}
                    >
                      <Plus size={14} />
                      <span>{tx('Ajouter', 'Add', 'إضافة')}</span>
                    </button>
                  </div>
                </div>

                {/* 3. Essentials (Airbnb-inspired) */}
                <div className="prop-modal-section">
                  <span className="prop-modal-section-title">
                    <Home size={15} />
                    <span>{tx('Informations essentielles', 'Essentials', 'المعلومات الأساسية')}</span>
                  </span>

                  <div className="form-grid">
                    <div className="form-field full">
                      <label>{tx('Titre de l’annonce', 'Listing title', 'عنوان الإعلان')}</label>
                      <input
                        className="input"
                        required
                        placeholder={tx(
                          'Ex : Appartement calme à Guéliz',
                          'Ex: Calm apartment in Guéliz',
                          'مثال: شقة هادئة في جيليز'
                        )}
                        value={form.name}
                        onChange={(e) => setForm({ ...form, name: e.target.value })}
                      />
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
                        placeholder={tx(
                          'Guéliz, Hivernage, Médina...',
                          'Guéliz, Hivernage, Medina...',
                          'جيليز، هيفرناج، المدينة...'
                        )}
                        value={form.neighborhood}
                        onChange={(e) =>
                          setForm({ ...form, neighborhood: e.target.value })
                        }
                      />
                    </div>

                    <div className="form-field full">
                      <label>
                        {tx(
                          'Adresse exacte (numéro, immeuble, repère)',
                          'Exact address (building, street, landmark)',
                          'العنوان الدقيق (العمارة، الشارع، معلم قريب)'
                        )}
                      </label>
                      <input
                        className="input"
                        placeholder={tx(
                          'Ex : Résidence Les Oliviers, Appt 12, Bd Mohammed V',
                          'Ex: Residence Les Oliviers, Apt 12, Blvd Mohammed V',
                          'مثال: إقامة الزيتون، شقة 12، شارع محمد الخامس'
                        )}
                        value={form.address}
                        onChange={(e) => setForm({ ...form, address: e.target.value })}
                      />
                    </div>

                    <div className="form-field full">
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <MapPin size={13} color="#FF385C" />
                        <span>
                          {tx(
                            'Lien Google Maps (adresse exacte)',
                            'Google Maps link (exact location)',
                            'رابط Google Maps (الموقع الدقيق)'
                          )}
                        </span>
                      </label>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <input
                          type="url"
                          dir="ltr"
                          className="input"
                          style={{ flex: 1 }}
                          placeholder={tx(
                            'https://maps.app.goo.gl/... ou https://www.google.com/maps?q=...',
                            'https://maps.app.goo.gl/... or https://www.google.com/maps?q=...',
                            'https://maps.app.goo.gl/... أو https://www.google.com/maps?q=...'
                          )}
                          value={form.googleMapsUrl}
                          onChange={(e) =>
                            setForm({ ...form, googleMapsUrl: e.target.value })
                          }
                        />
                        {form.googleMapsUrl.trim() && /^https?:\/\//i.test(form.googleMapsUrl.trim()) && (
                          <a
                            href={form.googleMapsUrl.trim()}
                            target="_blank"
                            rel="noreferrer noopener"
                            className="btn btn-secondary btn-sm"
                            style={{ textDecoration: 'none', flexShrink: 0 }}
                            title={tx('Tester dans Google Maps', 'Test in Google Maps', 'تجربة الرابط في Google Maps')}
                          >
                            <ExternalLink size={13} />
                            <span>{tx('Tester', 'Open', 'فتح')}</span>
                          </a>
                        )}
                      </div>
                      <span style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                        {tx(
                          '🔒 Affiché au client avec bouton Copier uniquement après signature du contrat.',
                          '🔒 Revealed to the guest with a Copy button only after signing the contract.',
                          '🔒 يظهر للضيف مع زر النسخ فقط بعد توقيع العقد.'
                        )}
                      </span>
                    </div>
                  </div>
                </div>

                {/* 4. Capacity & Pricing */}
                <div className="prop-modal-section">
                  <span className="prop-modal-section-title">
                    <Users size={15} />
                    <span>{tx('Capacité & tarif', 'Capacity & pricing', 'السعة والتسعير')}</span>
                  </span>

                  <div className="prop-capacity-grid">
                    <div className="form-field">
                      <label>{tx('Tarif / nuit (MAD)', 'Price / night (MAD)', 'السعر / ليلة (د.م.)')}</label>
                      <input
                        type="number"
                        dir="ltr"
                        className="input"
                        min={0}
                        placeholder="0"
                        value={form.nightlyRateMad}
                        onChange={(e) =>
                          setForm({ ...form, nightlyRateMad: Number(e.target.value) })
                        }
                      />
                    </div>

                    <div className="form-field">
                      <label>{tx('Voyageurs', 'Guests', 'الضيوف')}</label>
                      <input
                        type="number"
                        dir="ltr"
                        className="input"
                        min={1}
                        max={50}
                        value={form.maxGuests}
                        onChange={(e) =>
                          setForm({ ...form, maxGuests: Number(e.target.value) })
                        }
                      />
                    </div>

                    <div className="form-field">
                      <label>{tx('Chambres', 'Bedrooms', 'غرف النوم')}</label>
                      <input
                        type="number"
                        dir="ltr"
                        className="input"
                        min={0}
                        max={40}
                        value={form.rooms}
                        onChange={(e) =>
                          setForm({ ...form, rooms: Number(e.target.value) })
                        }
                      />
                    </div>

                    <div className="form-field">
                      <label>{tx('Lits', 'Beds', 'الأسرّة')}</label>
                      <input
                        type="number"
                        dir="ltr"
                        className="input"
                        min={0}
                        max={50}
                        value={form.beds}
                        onChange={(e) =>
                          setForm({ ...form, beds: Number(e.target.value) })
                        }
                      />
                    </div>

                    <div className="form-field">
                      <label>{tx('Salles de bain', 'Bathrooms', 'الحمامات')}</label>
                      <input
                        type="number"
                        dir="ltr"
                        className="input"
                        min={0}
                        max={30}
                        value={form.bathrooms}
                        onChange={(e) =>
                          setForm({ ...form, bathrooms: Number(e.target.value) })
                        }
                      />
                    </div>

                    <div className="form-field">
                      <label>{tx('Surface (m²)', 'Area (m²)', 'المساحة (م²)')}</label>
                      <input
                        type="number"
                        dir="ltr"
                        className="input"
                        min={0}
                        placeholder={tx('Optionnel', 'Optional', 'اختياري')}
                        value={form.surfaceSqm}
                        onChange={(e) =>
                          setForm({ ...form, surfaceSqm: Number(e.target.value) })
                        }
                      />
                    </div>
                  </div>
                </div>

                {/* 5. Amenities Chips */}
                <div className="prop-modal-section">
                  <span className="prop-modal-section-title">
                    <Check size={15} />
                    <span>
                      {tx(
                        `Équipements (${form.amenities.length})`,
                        `Amenities (${form.amenities.length})`,
                        `المرافق (${form.amenities.length})`
                      )}
                    </span>
                  </span>

                  <div className="prop-amenity-pills">
                    {displayedAmenityOptions.map((item) => {
                      const active = form.amenities.some(
                        (a) => a.toLowerCase() === item.toLowerCase()
                      );
                      return (
                        <button
                          key={item}
                          type="button"
                          className={`prop-amenity-pill ${active ? 'active' : ''}`}
                          onClick={() => toggleAmenity(item)}
                        >
                          {active && <Check size={12} strokeWidth={2.8} />}
                          <span>{item}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      className="input"
                      style={{ flex: 1 }}
                      placeholder={tx(
                        'Ajouter un équipement (ex: Machine Nespresso)...',
                        'Add amenity (e.g. Nespresso machine)...',
                        'أضف مرفقًا (مثال: آلة قهوة)...'
                      )}
                      value={newAmenity}
                      onChange={(e) => setNewAmenity(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddCustomAmenity();
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={handleAddCustomAmenity}
                      disabled={!newAmenity.trim()}
                    >
                      <Plus size={14} />
                      <span>{tx('Ajouter', 'Add', 'إضافة')}</span>
                    </button>
                  </div>
                </div>

                {/* 6. Description & Visibility */}
                <div className="prop-modal-section">
                  <label
                    className="prop-modal-section-title"
                    htmlFor="prop-description"
                  >
                    {tx('Description de l’annonce', 'Listing description', 'وصف الإعلان')}
                  </label>
                  <textarea
                    id="prop-description"
                    className="textarea"
                    rows={4}
                    placeholder={tx(
                      'Points forts du logement, quartier, accès...',
                      'Highlights, neighborhood, guest access...',
                      'مميزات العقار، الحي، طريقة الدخول...'
                    )}
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                  />

                  <label
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 8,
                      cursor: 'pointer',
                      fontSize: 13,
                      fontWeight: 700,
                      marginTop: 2,
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={form.isPublic}
                      onChange={(e) => setForm({ ...form, isPublic: e.target.checked })}
                    />
                    <span>
                      {tx(
                        'Afficher ce logement sur le site public',
                        'Publish on public website',
                        'نشر هذا العقار على الموقع العام'
                      )}
                    </span>
                  </label>

                  <div className="mh-owner-form-box">
                    <label
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 8,
                        cursor: 'pointer',
                        fontSize: 13,
                        fontWeight: 700,
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={form.isManagedForOther}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            isManagedForOther: e.target.checked,
                            ownerLabel: e.target.checked && !form.ownerLabel ? tx('Mon frère', 'My brother', 'أخي') : form.ownerLabel,
                          })
                        }
                      />
                      <span>
                        {tx(
                          'Bien géré pour un tiers (argent à reverser)',
                          'Managed for someone else (pass-through payout)',
                          'عقار مُدار لصالح الغير (مبلغ يُحوَّل للمالك)'
                        )}
                      </span>
                    </label>
                    <p style={{ margin: '4px 0 0', fontSize: 11.5, color: 'var(--text-muted)', lineHeight: 1.4 }}>
                      {tx(
                        'Seuls les contrats signés sont exclus de votre bénéfice personnel et suivis comme somme à reverser. Les remboursements / revenus additionnels restent 100 % pour vous.',
                        'Only signed contracts are excluded from personal profit and tracked as owed to the owner. Refunds and extra income stay 100% yours.',
                        'العقود الموقّعة فقط تُستثنى من ربحك الشخصي وتُتتبّع كمبلغ مستحق للمالك. أما المبالغ المستردة أو المداخيل الإضافية فتبقى لك بنسبة 100%.'
                      )}
                    </p>
                    {form.isManagedForOther && (
                      <div className="form-grid" style={{ marginTop: 10 }}>
                        <div className="form-field">
                          <label>{tx('Bénéficiaire (nom)', 'Owner label', 'المستفيد (الاسم)')}</label>
                          <input
                            className="input"
                            placeholder={tx('Ex. Mon frère', 'e.g. My brother', 'مثال: أخي')}
                            value={form.ownerLabel}
                            onChange={(e) => setForm({ ...form, ownerLabel: e.target.value })}
                          />
                        </div>
                        <div className="form-field">
                          <label>{tx('Ma commission (%)', 'My commission (%)', 'عمولتي (%)')}</label>
                          <input
                            type="number"
                            dir="ltr"
                            className="input"
                            min={0}
                            max={100}
                            step={0.5}
                            value={form.ownerCommissionPct}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                ownerCommissionPct: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                              })
                            }
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* 7. Collapsed Optional Advanced Fields */}
                <details className="prop-advanced-details">
                  <summary>
                    <span>
                      {tx(
                        'Options avancées (caution, étage, notes)',
                        'Advanced options (deposit, floor, notes)',
                        'خيارات متقدمة (الضمان، الطابق، ملاحظات)'
                      )}
                    </span>
                    <ChevronDown size={15} />
                  </summary>
                  <div className="form-grid">
                    <div className="form-field">
                      <label>{tx('Étage', 'Floor', 'الطابق')}</label>
                      <input
                        className="input"
                        value={form.floor}
                        onChange={(e) => setForm({ ...form, floor: e.target.value })}
                      />
                    </div>
                    <div className="form-field">
                      <label>{t.properties.deposit} ({tx('MAD', 'MAD', 'د.م.')})</label>
                      <input
                        type="number"
                        dir="ltr"
                        className="input"
                        min={0}
                        value={form.depositMad}
                        onChange={(e) =>
                          setForm({ ...form, depositMad: Number(e.target.value) })
                        }
                      />
                    </div>
                    <div className="form-field">
                      <label>{t.properties.baseRent} ({tx('MAD', 'MAD', 'د.م.')})</label>
                      <input
                        type="number"
                        dir="ltr"
                        className="input"
                        min={0}
                        value={form.baseRentMad}
                        onChange={(e) =>
                          setForm({ ...form, baseRentMad: Number(e.target.value) })
                        }
                      />
                    </div>
                    <div className="form-field">
                      <label>{t.properties.syndic} ({tx('MAD', 'MAD', 'د.م.')})</label>
                      <input
                        type="number"
                        dir="ltr"
                        className="input"
                        min={0}
                        value={form.syndicMad}
                        onChange={(e) =>
                          setForm({ ...form, syndicMad: Number(e.target.value) })
                        }
                      />
                    </div>
                    <div className="form-field full">
                      <label>{tx('Notes internes', 'Internal notes', 'ملاحظات داخلية')}</label>
                      <textarea
                        className="textarea"
                        rows={2}
                        value={form.notes}
                        onChange={(e) => setForm({ ...form, notes: e.target.value })}
                      />
                    </div>
                  </div>
                </details>
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={savingProp}
                  onClick={() => setModalOpen(false)}
                >
                  {t.common.cancel}
                </button>
                <button type="submit" className="btn btn-primary" disabled={savingProp}>
                  {savingProp && <Loader2 size={14} className="spin" />}
                  <span>
                    {savingProp
                      ? editingProp
                        ? tx('Enregistrement...', 'Saving...', 'جارٍ الحفظ...')
                        : tx('Publication...', 'Publishing...', 'جارٍ النشر...')
                      : editingProp
                        ? tx('Enregistrer', 'Save Changes', 'حفظ التغييرات')
                        : tx('Publier le logement', 'Save Listing', 'نشر العقار')}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
