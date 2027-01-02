import React, { useState } from 'react';
import {
  CheckCircle2,
  Compass,
  Loader2,
  Lock,
  MapPin,
  Plus,
  Send,
  Trash2,
  Unlock,
  UtensilsCrossed,
} from 'lucide-react';
import type {
  ExperienceBooking,
  ExperienceCategory,
  Language,
  MarrakechExperience,
  MarrakechRestaurant,
} from '../types';
import { formatDate, formatMoney } from '../utils/currency';
import { tr } from '../utils/i18n';
import { MARRAKECH_MEDIA_OPTIONS } from '../data/marrakechSeed';
import { resolvePropertyImage } from '../utils/propertyAssets';
import { useConfirm } from '../context/confirmContext';
import { useToast } from './ToastSystem';

interface AdminClientRef {
  id: string;
  fullName: string;
  email: string;
}

interface AdminMarrakechPanelProps {
  language: Language;
  section: 'exp_bookings' | 'experiences' | 'restaurants';
  experiences: MarrakechExperience[];
  restaurants: MarrakechRestaurant[];
  bookings: ExperienceBooking[];
  clients: AdminClientRef[];
  onReload: () => Promise<void>;
  onNotify?: (kind: 'ok' | 'err', text: string) => void;
}

function bookingStatusLabel(status: ExperienceBooking['status'], language: Language): string {
  switch (status) {
    case 'confirmed':
      return tr(language, 'Confirmée', 'Confirmed', 'مؤكد');
    case 'cancelled':
      return tr(language, 'Annulée', 'Cancelled', 'ملغى');
    case 'pending':
      return tr(language, 'En attente', 'Pending', 'قيد الانتظار');
    default:
      return status;
  }
}

function experienceCategoryLabel(category: ExperienceCategory, language: Language): string {
  switch (category) {
    case 'desert':
      return tr(language, 'Désert / Agafay', 'Desert / Agafay', 'الصحراء / أكفاي');
    case 'air':
      return tr(language, 'Montgolfière', 'Hot Air Balloon', 'منطاد هوائي');
    case 'medina':
      return tr(language, 'Médina / Souks', 'Medina / Souks', 'المدينة العتيقة / الأسواق');
    case 'atlas':
      return tr(language, 'Atlas / Ourika', 'Atlas / Ourika', 'الأطلس / أوريكا');
    case 'wellness':
      return tr(language, 'Hammam & Spa', 'Hammam & Spa', 'حمام وسبا');
    case 'event':
      return tr(language, 'Événement / Rooftop', 'Event / Rooftop', 'فعالية / روف توب');
    default:
      return category;
  }
}

export const AdminMarrakechPanel: React.FC<AdminMarrakechPanelProps> = ({
  language,
  section,
  experiences,
  restaurants,
  bookings,
  clients,
  onReload,
}) => {
  const toast = useToast();
  const confirm = useConfirm();
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // New Experience form state
  const [eTitleFr, setETitleFr] = useState('');
  const [eTitleEn, setETitleEn] = useState('');
  const [eCat, setECat] = useState<ExperienceCategory>('desert');
  const [eHood, setEHood] = useState('Agafay');
  const [eDuration, setEDuration] = useState('4h');
  const [ePrice, setEPrice] = useState(650);
  const [eImage, setEImage] = useState(MARRAKECH_MEDIA_OPTIONS[0].key);
  const [eSummary, setESummary] = useState('');

  // New Restaurant form state
  const [rName, setRName] = useState('');
  const [rCuisine, setRCuisine] = useState('Marocaine Moderne');
  const [rTier, setRTier] = useState<'$' | '$$' | '$$$'>('$$');
  const [rHood, setRHood] = useState('Médina');
  const [rAddress, setRAddress] = useState('');
  const [rMaps, setRMaps] = useState('');
  const [rHours, setRHours] = useState('12:00 – 23:30');
  const [rTip, setRTip] = useState('');
  const [rImage, setRImage] = useState('asset:marrakech-rooftop-dining');
  const [rVip, setRVip] = useState(false);

  // Share Pin modal state
  const [shareTarget, setShareTarget] = useState<MarrakechRestaurant | null>(null);
  const [shareUserId, setShareUserId] = useState<string>(clients[0]?.id ?? '');
  const [shareNote, setShareNote] = useState('');

  const createExperience = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eTitleFr.trim() || busyKey) return;
    setBusyKey('exp:create');
    const titleTrim = eTitleFr.trim();
    const tid = toast.loading(
      tr(
        language,
        `Ajout de « ${titleTrim} »...`,
        `Adding "${titleTrim}"...`,
        `جاري إضافة «${titleTrim}»...`
      ),
      {
        variant: 'create',
      }
    );
    try {
      const res = await fetch('/api/admin/clients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          kind: 'experience.create',
          data: {
            titleFr: titleTrim,
            titleEn: (eTitleEn || eTitleFr).trim(),
            category: eCat,
            neighborhood: eHood.trim(),
            durationLabel: eDuration.trim(),
            priceMad: Number(ePrice) || 0,
            imageUrl: eImage,
            summaryFr: eSummary.trim(),
            summaryEn: eSummary.trim(),
            availableTimes: ['09:30', '16:30'],
          },
        }),
      });
      if (res.ok) {
        setETitleFr('');
        setETitleEn('');
        setESummary('');
        toast.update(
          tid,
          'ok',
          tr(language, 'Excursion ajoutée !', 'Experience created!', 'تمت إضافة التجربة!'),
          { variant: 'create' }
        );
        await onReload();
      } else {
        toast.update(
          tid,
          'err',
          tr(
            language,
            'Erreur création excursion.',
            'Failed to create experience.',
            'فشل إنشاء التجربة.'
          ),
          { variant: 'create' }
        );
      }
    } catch {
      toast.update(
        tid,
        'err',
        tr(language, 'Erreur réseau.', 'Network error.', 'خطأ في الشبكة.'),
        { variant: 'create' }
      );
    } finally {
      setBusyKey(null);
    }
  };

  const deleteExperience = async (exp: MarrakechExperience) => {
    const label = language === 'fr' ? exp.titleFr : language === 'en' ? exp.titleEn : exp.titleFr || exp.titleEn;
    const ok = await confirm({
      tone: 'danger',
      badge: tr(language, 'Suppression', 'Delete', 'حذف'),
      title: tr(language, 'Supprimer cette expérience ?', 'Delete this experience?', 'حذف هذه التجربة؟'),
      description: tr(
        language,
        `« ${label} » sera retirée définitivement de votre catalogue.`,
        `"${label}" will be permanently removed from your catalog.`,
        `سيتم حذف «${label}» نهائيًا من القائمة.`
      ),
      confirmLabel: tr(language, 'Supprimer', 'Delete', 'حذف'),
      cancelLabel: tr(language, 'Annuler', 'Cancel', 'إلغاء'),
    });
    if (!ok || busyKey) return;
    setBusyKey(`exp:del:${exp.id}`);
    const tid = toast.loading(
      tr(
        language,
        `Suppression de « ${label} »...`,
        `Deleting "${label}"...`,
        `جاري حذف «${label}»...`
      ),
      {
        variant: 'delete',
      }
    );
    try {
      const res = await fetch('/api/admin/clients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ kind: 'experience.delete', id: exp.id }),
      });
      if (res.ok) {
        toast.update(
          tid,
          'ok',
          tr(language, 'Excursion supprimée.', 'Experience deleted.', 'تم حذف التجربة.'),
          { variant: 'delete' }
        );
        await onReload();
      } else {
        toast.update(
          tid,
          'err',
          tr(language, 'Impossible de supprimer.', 'Failed to delete.', 'تعذّر الحذف.'),
          { variant: 'delete' }
        );
      }
    } catch {
      toast.update(
        tid,
        'err',
        tr(language, 'Erreur réseau.', 'Network error.', 'خطأ في الشبكة.'),
        { variant: 'delete' }
      );
    } finally {
      setBusyKey(null);
    }
  };

  const updateBookingStatus = async (id: string, status: ExperienceBooking['status']) => {
    if (busyKey) return;
    setBusyKey(`expb:${id}`);
    const tid = toast.loading(
      tr(
        language,
        'Mise à jour de la réservation...',
        'Updating booking...',
        'جاري تحديث الحجز...'
      ),
      {
        variant: 'update',
      }
    );
    try {
      const res = await fetch('/api/admin/clients', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ kind: 'experience_booking', id, status }),
      });
      if (res.ok) {
        const label = bookingStatusLabel(status, language);
        toast.update(
          tid,
          'ok',
          tr(language, `Réservation → ${label}`, `Booking → ${label}`, `الحجز ← ${label}`),
          { variant: 'update' }
        );
        await onReload();
      } else {
        toast.update(
          tid,
          'err',
          tr(language, 'Échec de mise à jour.', 'Update failed.', 'فشل التحديث.'),
          { variant: 'update' }
        );
      }
    } catch {
      toast.update(
        tid,
        'err',
        tr(language, 'Erreur réseau.', 'Network error.', 'خطأ في الشبكة.'),
        { variant: 'update' }
      );
    } finally {
      setBusyKey(null);
    }
  };

  const createRestaurant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rName.trim() || busyKey) return;
    setBusyKey('rest:create');
    const restName = rName.trim();
    const tid = toast.loading(
      tr(
        language,
        `Ajout de « ${restName} »...`,
        `Adding "${restName}"...`,
        `جاري إضافة «${restName}»...`
      ),
      {
        variant: 'create',
      }
    );
    try {
      const res = await fetch('/api/admin/clients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          kind: 'restaurant.create',
          data: {
            name: restName,
            cuisine: rCuisine.trim(),
            priceTier: rTier,
            neighborhood: rHood.trim(),
            address: rAddress.trim(),
            googleMapsUrl: rMaps.trim(),
            hours: rHours.trim(),
            tipFr: rTip.trim(),
            tipEn: rTip.trim(),
            imageUrl: rImage,
            vipOnly: rVip,
            pinX: Math.round(25 + Math.random() * 52),
            pinY: Math.round(24 + Math.random() * 50),
          },
        }),
      });
      if (res.ok) {
        setRName('');
        setRAddress('');
        setRMaps('');
        setRTip('');
        toast.update(
          tid,
          'ok',
          tr(
            language,
            'Restaurant ajouté à la carte !',
            'Restaurant added to map!',
            'تمت إضافة المطعم إلى الخريطة!'
          ),
          { variant: 'create' }
        );
        await onReload();
      } else {
        toast.update(
          tid,
          'err',
          tr(
            language,
            'Erreur ajout restaurant.',
            'Failed to create restaurant.',
            'فشل إضافة المطعم.'
          ),
          { variant: 'create' }
        );
      }
    } catch {
      toast.update(
        tid,
        'err',
        tr(language, 'Erreur réseau.', 'Network error.', 'خطأ في الشبكة.'),
        { variant: 'create' }
      );
    } finally {
      setBusyKey(null);
    }
  };

  const toggleVip = async (rest: MarrakechRestaurant) => {
    if (busyKey) return;
    setBusyKey(`rest:vip:${rest.id}`);
    const tid = toast.loading(
      tr(
        language,
        'Mise à jour du pin...',
        'Updating pin visibility...',
        'جاري تحديث ظهور الدبوس...'
      ),
      {
        variant: 'update',
      }
    );
    try {
      const res = await fetch('/api/admin/clients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          kind: 'restaurant.update',
          id: rest.id,
          data: { vipOnly: !rest.vipOnly },
        }),
      });
      if (res.ok) {
        toast.update(
          tid,
          'ok',
          !rest.vipOnly
            ? tr(language, 'Pin verrouillé VIP', 'Set to VIP-only pin', 'تم قفل الدبوس لكبار الشخصيات')
            : tr(language, 'Pin rendu public', 'Set to public pin', 'تم جعل الدبوس عامًا'),
          { variant: 'update' }
        );
        await onReload();
      } else {
        toast.update(
          tid,
          'err',
          tr(language, 'Échec de mise à jour.', 'Update failed.', 'فشل التحديث.'),
          { variant: 'update' }
        );
      }
    } catch {
      toast.update(
        tid,
        'err',
        tr(language, 'Erreur réseau.', 'Network error.', 'خطأ في الشبكة.'),
        { variant: 'update' }
      );
    } finally {
      setBusyKey(null);
    }
  };

  const deleteRestaurant = async (rest: MarrakechRestaurant) => {
    const ok = await confirm({
      tone: 'danger',
      badge: tr(language, 'Suppression', 'Delete', 'حذف'),
      title: tr(language, 'Supprimer ce restaurant ?', 'Delete this restaurant?', 'حذف هذا المطعم؟'),
      description: tr(
        language,
        `« ${rest.name} » sera retiré définitivement de votre carte.`,
        `"${rest.name}" will be permanently removed from your map.`,
        `سيتم حذف «${rest.name}» نهائيًا من الخريطة.`
      ),
      confirmLabel: tr(language, 'Supprimer', 'Delete', 'حذف'),
      cancelLabel: tr(language, 'Annuler', 'Cancel', 'إلغاء'),
    });
    if (!ok || busyKey) return;
    setBusyKey(`rest:del:${rest.id}`);
    const tid = toast.loading(
      tr(
        language,
        `Suppression de « ${rest.name} »...`,
        `Deleting "${rest.name}"...`,
        `جاري حذف «${rest.name}»...`
      ),
      {
        variant: 'delete',
      }
    );
    try {
      const res = await fetch('/api/admin/clients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ kind: 'restaurant.delete', id: rest.id }),
      });
      if (res.ok) {
        toast.update(
          tid,
          'ok',
          tr(language, 'Restaurant supprimé.', 'Restaurant deleted.', 'تم حذف المطعم.'),
          { variant: 'delete' }
        );
        await onReload();
      } else {
        toast.update(
          tid,
          'err',
          tr(language, 'Impossible de supprimer.', 'Failed to delete.', 'تعذّر الحذف.'),
          { variant: 'delete' }
        );
      }
    } catch {
      toast.update(
        tid,
        'err',
        tr(language, 'Erreur réseau.', 'Network error.', 'خطأ في الشبكة.'),
        { variant: 'delete' }
      );
    } finally {
      setBusyKey(null);
    }
  };

  const sendRestaurantToGuest = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetUser = shareUserId || clients[0]?.id;
    if (!shareTarget || !targetUser || busyKey) return;
    setBusyKey('rest:share');
    const tid = toast.loading(
      tr(
        language,
        'Envoi du pin Google Maps...',
        'Sending Google Maps pin...',
        'جاري إرسال موقع خرائط Google...'
      ),
      {
        variant: 'sync',
      }
    );
    try {
      const res = await fetch('/api/admin/clients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          kind: 'share_restaurant',
          userId: targetUser,
          restaurantId: shareTarget.id,
          note: shareNote.trim(),
        }),
      });
      if (res.ok) {
        toast.update(
          tid,
          'ok',
          tr(
            language,
            'Localisation envoyée dans le chat du client !',
            'Google Maps pin sent to guest inbox!',
            'تم إرسال الموقع إلى صندوق رسائل الضيف!'
          ),
          { variant: 'sync' }
        );
        setShareTarget(null);
        setShareNote('');
        await onReload();
      } else {
        toast.update(
          tid,
          'err',
          tr(language, 'Impossible d’envoyer le pin.', 'Failed to send pin.', 'تعذّر إرسال الموقع.'),
          { variant: 'sync' }
        );
      }
    } catch {
      toast.update(
        tid,
        'err',
        tr(language, 'Erreur réseau.', 'Network error.', 'خطأ في الشبكة.'),
        { variant: 'sync' }
      );
    } finally {
      setBusyKey(null);
    }
  };

  if (section === 'exp_bookings') {
    return (
      <div className="card">
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>{tr(language, 'Client', 'Client', 'العميل')}</th>
                <th>{tr(language, 'Expérience', 'Tour / Event', 'التجربة / الفعالية')}</th>
                <th>{tr(language, 'Date', 'Date', 'التاريخ')}</th>
                <th>{tr(language, 'Pers.', 'Guests', 'الأشخاص')}</th>
                <th className="text-right">{tr(language, 'Total', 'Total', 'المجموع')}</th>
                <th>{tr(language, 'Statut', 'Status', 'الحالة')}</th>
                <th className="text-right">{tr(language, 'Actions', 'Actions', 'إجراءات')}</th>
              </tr>
            </thead>
            <tbody>
              {bookings.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                    {tr(
                      language,
                      'Aucune réservation tour / event.',
                      'No tour or event bookings yet.',
                      'لا توجد حجوزات للجولات أو الفعاليات بعد.'
                    )}
                  </td>
                </tr>
              ) : (
                bookings.map((b) => {
                  const busy = busyKey === `expb:${b.id}`;
                  return (
                    <tr key={b.id} className={busy ? 'mh-item-busy' : undefined}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{b.userName}</div>
                        <div dir="ltr" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                          {b.userEmail}
                        </div>
                      </td>
                      <td style={{ fontWeight: 600 }}>{b.experienceTitle}</td>
                      <td>
                        {formatDate(b.bookingDate, language)} · <span dir="ltr">{b.timeSlot}</span>
                      </td>
                      <td className="num">{b.guests}</td>
                      <td className="text-right num" dir="ltr">
                        {formatMoney(b.totalMad, 'MAD', language)}
                      </td>
                      <td>
                        <span
                          className={`badge ${
                            b.status === 'confirmed'
                              ? 'badge-success'
                              : b.status === 'cancelled'
                                ? 'badge-danger'
                                : 'badge-warning'
                          }`}
                        >
                          {bookingStatusLabel(b.status, language)}
                        </span>
                      </td>
                      <td className="text-right" style={{ whiteSpace: 'nowrap' }}>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          style={{ marginInlineEnd: 5 }}
                          disabled={busy}
                          onClick={() => void updateBookingStatus(b.id, 'confirmed')}
                        >
                          {busy ? (
                            <Loader2 size={12} className="spin" />
                          ) : (
                            tr(language, 'Confirmer', 'Confirm', 'تأكيد')
                          )}
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger-soft btn-sm"
                          disabled={busy}
                          onClick={() => void updateBookingStatus(b.id, 'cancelled')}
                        >
                          {tr(language, 'Annuler', 'Cancel', 'إلغاء')}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (section === 'experiences') {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <form className="card card-pad" onSubmit={(e) => void createExperience(e)} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Compass size={16} color="var(--accent)" />
            <span>
              {tr(
                language,
                'Ajouter un Tour ou Event (Marrakech)',
                'Add Marrakech Tour or Event',
                'إضافة جولة أو فعالية في مراكش'
              )}
            </span>
          </h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
            <input
              className="input"
              placeholder={tr(language, 'Titre (FR) *', 'Title (FR) *', 'العنوان (بالفرنسية) *')}
              required
              value={eTitleFr}
              onChange={(e) => setETitleFr(e.target.value)}
            />
            <input
              className="input"
              placeholder={tr(language, 'Titre (EN)', 'Title (EN)', 'العنوان (بالإنجليزية)')}
              value={eTitleEn}
              onChange={(e) => setETitleEn(e.target.value)}
            />
            <select className="select" value={eCat} onChange={(e) => setECat(e.target.value as ExperienceCategory)}>
              <option value="desert">{experienceCategoryLabel('desert', language)}</option>
              <option value="air">{experienceCategoryLabel('air', language)}</option>
              <option value="medina">{experienceCategoryLabel('medina', language)}</option>
              <option value="atlas">{experienceCategoryLabel('atlas', language)}</option>
              <option value="wellness">{experienceCategoryLabel('wellness', language)}</option>
              <option value="event">{experienceCategoryLabel('event', language)}</option>
            </select>
            <input
              className="input"
              placeholder={tr(language, 'Quartier', 'Neighborhood', 'الحي / المنطقة')}
              value={eHood}
              onChange={(e) => setEHood(e.target.value)}
            />
            <input
              className="input"
              placeholder={tr(language, 'Durée (ex: 4h)', 'Duration (e.g. 4h)', 'المدة (مثال: 4 ساعات)')}
              value={eDuration}
              onChange={(e) => setEDuration(e.target.value)}
            />
            <input
              className="input"
              dir="ltr"
              type="number"
              min={0}
              placeholder={tr(language, 'Prix MAD', 'Price MAD', 'السعر (د.م.)')}
              value={ePrice}
              onChange={(e) => setEPrice(Number(e.target.value))}
            />
            <select className="select" value={eImage} onChange={(e) => setEImage(e.target.value)}>
              {MARRAKECH_MEDIA_OPTIONS.map((m) => (
                <option key={m.key} value={m.key}>{m.label}</option>
              ))}
            </select>
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <input
              className="input"
              style={{ flex: 1 }}
              placeholder={tr(language, 'Courte description...', 'Short description...', 'وصف مختصر...')}
              value={eSummary}
              onChange={(e) => setESummary(e.target.value)}
            />
            <button type="submit" className="btn btn-primary" disabled={busyKey === 'exp:create'}>
              {busyKey === 'exp:create' ? <Loader2 size={14} className="spin" /> : <Plus size={14} />}
              <span>
                {busyKey === 'exp:create'
                  ? tr(language, 'Ajout...', 'Adding...', 'جاري الإضافة...')
                  : tr(language, 'Ajouter', 'Add', 'إضافة')}
              </span>
            </button>
          </div>
        </form>

        <div className="card">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{tr(language, 'Expérience', 'Experience', 'التجربة')}</th>
                  <th>{tr(language, 'Catégorie', 'Category', 'الفئة')}</th>
                  <th>{tr(language, 'Durée', 'Duration', 'المدة')}</th>
                  <th className="text-right">{tr(language, 'Prix', 'Price', 'السعر')}</th>
                  <th className="text-right">{tr(language, 'Action', 'Action', 'إجراء')}</th>
                </tr>
              </thead>
              <tbody>
                {experiences.map((exp) => {
                  const deleting = busyKey === `exp:del:${exp.id}`;
                  const expTitle =
                    language === 'fr' ? exp.titleFr : language === 'en' ? exp.titleEn : exp.titleFr || exp.titleEn;
                  return (
                    <tr key={exp.id} className={deleting ? 'mh-item-deleting' : undefined}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <img
                            src={resolvePropertyImage(exp.imageUrl) || exp.imageUrl}
                            alt={expTitle}
                            style={{ width: 42, height: 32, borderRadius: 8, objectFit: 'cover' }}
                          />
                          <div>
                            <div style={{ fontWeight: 600 }}>{expTitle}</div>
                            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{exp.neighborhood}</div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className="badge badge-neutral">
                          {experienceCategoryLabel(exp.category, language)}
                        </span>
                      </td>
                      <td>{exp.durationLabel}</td>
                      <td className="text-right num" dir="ltr">
                        {formatMoney(exp.priceMad, 'MAD', language)}
                      </td>
                      <td className="text-right">
                        <button
                          type="button"
                          className="btn btn-danger-soft btn-sm"
                          disabled={deleting}
                          aria-label={tr(language, 'Supprimer', 'Delete', 'حذف')}
                          onClick={() => void deleteExperience(exp)}
                        >
                          {deleting ? <Loader2 size={13} className="spin" /> : <Trash2 size={13} />}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  // Restaurants & Location Pins
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <form className="card card-pad" onSubmit={(e) => void createRestaurant(e)} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <UtensilsCrossed size={16} color="var(--accent)" />
          <span>
            {tr(
              language,
              'Ajouter un restaurant & pin Google Maps',
              'Add Restaurant & Shareable Google Maps Pin',
              'إضافة مطعم ودبوس خرائط Google قابل للمشاركة'
            )}
          </span>
        </h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
          <input
            className="input"
            placeholder={tr(language, 'Nom *', 'Name *', 'الاسم *')}
            required
            value={rName}
            onChange={(e) => setRName(e.target.value)}
          />
          <input
            className="input"
            placeholder={tr(language, 'Cuisine', 'Cuisine', 'نوع المطبخ')}
            value={rCuisine}
            onChange={(e) => setRCuisine(e.target.value)}
          />
          <select className="select" value={rTier} onChange={(e) => setRTier(e.target.value as '$' | '$$' | '$$$')}>
            <option value="$">$</option>
            <option value="$$">$$</option>
            <option value="$$$">$$$</option>
          </select>
          <input
            className="input"
            placeholder={tr(language, 'Quartier', 'Neighborhood', 'الحي')}
            value={rHood}
            onChange={(e) => setRHood(e.target.value)}
          />
          <input
            className="input"
            placeholder={tr(language, 'Adresse', 'Address', 'العنوان')}
            value={rAddress}
            onChange={(e) => setRAddress(e.target.value)}
          />
          <input
            className="input"
            dir="ltr"
            placeholder="https://maps.google.com/..."
            value={rMaps}
            onChange={(e) => setRMaps(e.target.value)}
          />
          <input
            className="input"
            dir="ltr"
            placeholder={tr(language, 'Horaires', 'Hours', 'ساعات العمل')}
            value={rHours}
            onChange={(e) => setRHours(e.target.value)}
          />
          <select className="select" value={rImage} onChange={(e) => setRImage(e.target.value)}>
            {MARRAKECH_MEDIA_OPTIONS.map((m) => (
              <option key={m.key} value={m.key}>{m.label}</option>
            ))}
          </select>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <input
            className="input"
            style={{ flex: 1, minWidth: 200 }}
            placeholder={tr(
              language,
              'Conseil d’initié (ex: demander table terrasse)...',
              'Insider tip...',
              'نصيحة خاصة (مثال: اطلب طاولة على السطح)...'
            )}
            value={rTip}
            onChange={(e) => setRTip(e.target.value)}
          />
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 600 }}>
            <input type="checkbox" checked={rVip} onChange={(e) => setRVip(e.target.checked)} />
            <span>{tr(language, 'Pin VIP (réservés)', 'VIP-only pin', 'دبوس خاص بكبار الشخصيات (VIP)')}</span>
          </label>
          <button type="submit" className="btn btn-primary" disabled={busyKey === 'rest:create'}>
            {busyKey === 'rest:create' ? <Loader2 size={14} className="spin" /> : <Plus size={14} />}
            <span>
              {busyKey === 'rest:create'
                ? tr(language, 'Ajout...', 'Adding...', 'جاري الإضافة...')
                : tr(language, 'Ajouter', 'Add', 'إضافة')}
            </span>
          </button>
        </div>
      </form>

      <div className="card">
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>{tr(language, 'Restaurant', 'Restaurant', 'المطعم')}</th>
                <th>{tr(language, 'Quartier', 'Neighborhood', 'الحي')}</th>
                <th>{tr(language, 'Pin', 'Pin', 'الدبوس')}</th>
                <th className="text-right">{tr(language, 'Actions', 'Actions', 'إجراءات')}</th>
              </tr>
            </thead>
            <tbody>
              {restaurants.map((rest) => {
                const deleting = busyKey === `rest:del:${rest.id}`;
                const vipBusy = busyKey === `rest:vip:${rest.id}`;
                return (
                  <tr key={rest.id} className={deleting ? 'mh-item-deleting' : vipBusy ? 'mh-item-busy' : undefined}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <img
                          src={resolvePropertyImage(rest.imageUrl) || rest.imageUrl}
                          alt={rest.name}
                          style={{ width: 42, height: 32, borderRadius: 8, objectFit: 'cover' }}
                        />
                        <div>
                          <div style={{ fontWeight: 600 }}>{rest.name}</div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                            {rest.cuisine} · <span dir="ltr">{rest.priceTier}</span>
                          </div>
                        </div>
                      </div>
                    </td>
                    <td>{rest.neighborhood}</td>
                    <td>
                      <button
                        type="button"
                        className={`badge ${rest.vipOnly ? 'badge-warning' : 'badge-success'}`}
                        style={{ border: 'none', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                        disabled={vipBusy || deleting}
                        onClick={() => void toggleVip(rest)}
                        title={tr(language, 'Basculer accès VIP', 'Toggle VIP lock', 'تبديل قفل VIP')}
                      >
                        {vipBusy ? <Loader2 size={11} className="spin" /> : rest.vipOnly ? <Lock size={11} /> : <Unlock size={11} />}
                        <span>
                          {rest.vipOnly
                            ? tr(language, 'VIP uniquement', 'VIP Only', 'خاص بـ VIP')
                            : tr(language, 'Public', 'Public', 'عام')}
                        </span>
                      </button>
                    </td>
                    <td className="text-right" style={{ whiteSpace: 'nowrap' }}>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        style={{ marginInlineEnd: 5 }}
                        disabled={deleting}
                        onClick={() => {
                          setShareTarget(rest);
                          setShareUserId(clients[0]?.id ?? '');
                        }}
                      >
                        <Send size={12} />
                        <span>{tr(language, 'Partager Pin', 'Share Pin', 'مشاركة الموقع')}</span>
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger-soft btn-sm"
                        disabled={deleting}
                        aria-label={tr(language, 'Supprimer', 'Delete', 'حذف')}
                        onClick={() => void deleteRestaurant(rest)}
                      >
                        {deleting ? <Loader2 size={13} className="spin" /> : <Trash2 size={13} />}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Share Restaurant Pin Modal */}
      {shareTarget && (
        <div className="auth-modal-backdrop" onClick={() => setShareTarget(null)}>
          <form
            className="card card-pad"
            style={{ width: 'min(440px, calc(100vw - 24px))', display: 'flex', flexDirection: 'column', gap: 12 }}
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => void sendRestaurantToGuest(e)}
          >
            <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <MapPin size={16} color="var(--accent)" />
              <span>
                {tr(
                  language,
                  `Partager « ${shareTarget.name} »`,
                  `Share "${shareTarget.name}"`,
                  `مشاركة «${shareTarget.name}»`
                )}
              </span>
            </h3>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>
              {tr(
                language,
                'Le lien Google Maps, l’adresse, les horaires et votre conseil seront envoyés dans le chat du client.',
                'Sends exact Google Maps pin, address, hours, and your insider tip directly into the guest’s inbox.',
                'سيتم إرسال رابط خرائط Google والعنوان وساعات العمل ونصيحتك مباشرةً إلى رسائل الضيف.'
              )}
            </p>
            <label className="form-group" style={{ margin: 0 }}>
              <span className="label">{tr(language, 'Client destinataire', 'Select Guest', 'اختر الضيف')}</span>
              <select className="select" value={shareUserId} onChange={(e) => setShareUserId(e.target.value)} required>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>{c.fullName} ({c.email})</option>
                ))}
              </select>
            </label>
            <label className="form-group" style={{ margin: 0 }}>
              <span className="label">{tr(language, 'Note personnelle', 'Personal Note', 'ملاحظة شخصية')}</span>
              <input
                className="input"
                placeholder={tr(
                  language,
                  'Ex: Demander table face à la Koutoubia à 19h!',
                  'e.g. Mention MarrakechHost for sunset terrace table!',
                  'مثال: اطلب طاولة مطلة على الكتبية الساعة 19:00!'
                )}
                value={shareNote}
                onChange={(e) => setShareNote(e.target.value)}
              />
            </label>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn btn-secondary" onClick={() => setShareTarget(null)}>
                {tr(language, 'Annuler', 'Cancel', 'إلغاء')}
              </button>
              <button type="submit" className="btn btn-primary" disabled={!clients.length || busyKey === 'rest:share'}>
                {busyKey === 'rest:share' ? <Loader2 size={14} className="spin" /> : <CheckCircle2 size={14} />}
                <span>
                  {busyKey === 'rest:share'
                    ? tr(language, 'Envoi...', 'Sending...', 'جاري الإرسال...')
                    : tr(language, 'Envoyer le Pin', 'Send Pin', 'إرسال الموقع')}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
