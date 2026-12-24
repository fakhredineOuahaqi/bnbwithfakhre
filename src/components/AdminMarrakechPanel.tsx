import React, { useState } from 'react';
import {
  CheckCircle2,
  Compass,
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
import { MARRAKECH_MEDIA_OPTIONS } from '../data/marrakechSeed';
import { resolvePropertyImage } from '../utils/propertyAssets';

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
  onNotify: (kind: 'ok' | 'err', text: string) => void;
}

export const AdminMarrakechPanel: React.FC<AdminMarrakechPanelProps> = ({
  language,
  section,
  experiences,
  restaurants,
  bookings,
  clients,
  onReload,
  onNotify,
}) => {
  const fr = language === 'fr';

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
    if (!eTitleFr.trim()) return;
    const res = await fetch('/api/admin/clients', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({
        kind: 'experience.create',
        data: {
          titleFr: eTitleFr.trim(),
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
      onNotify('ok', fr ? 'Excursion ajoutée !' : 'Experience created!');
      await onReload();
    } else {
      onNotify('err', fr ? 'Erreur création excursion.' : 'Failed to create experience.');
    }
  };

  const deleteExperience = async (id: string) => {
    if (!window.confirm(fr ? 'Supprimer cette expérience ?' : 'Delete this experience?')) return;
    const res = await fetch('/api/admin/clients', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ kind: 'experience.delete', id }),
    });
    if (res.ok) {
      onNotify('ok', fr ? 'Supprimée.' : 'Deleted.');
      await onReload();
    }
  };

  const updateBookingStatus = async (id: string, status: ExperienceBooking['status']) => {
    const res = await fetch('/api/admin/clients', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ kind: 'experience_booking', id, status }),
    });
    if (res.ok) {
      onNotify('ok', `Booking → ${status}`);
      await onReload();
    }
  };

  const createRestaurant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rName.trim()) return;
    const res = await fetch('/api/admin/clients', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({
        kind: 'restaurant.create',
        data: {
          name: rName.trim(),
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
      onNotify('ok', fr ? 'Restaurant ajouté à la carte !' : 'Restaurant added to map!');
      await onReload();
    } else {
      onNotify('err', fr ? 'Erreur ajout restaurant.' : 'Failed to create restaurant.');
    }
  };

  const toggleVip = async (rest: MarrakechRestaurant) => {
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
      onNotify('ok', !rest.vipOnly ? 'Set to VIP-only pin' : 'Set to public pin');
      await onReload();
    }
  };

  const deleteRestaurant = async (id: string) => {
    if (!window.confirm(fr ? 'Supprimer ce restaurant ?' : 'Delete this restaurant?')) return;
    const res = await fetch('/api/admin/clients', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ kind: 'restaurant.delete', id }),
    });
    if (res.ok) {
      onNotify('ok', fr ? 'Supprimé.' : 'Deleted.');
      await onReload();
    }
  };

  const sendRestaurantToGuest = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetUser = shareUserId || clients[0]?.id;
    if (!shareTarget || !targetUser) return;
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
      onNotify('ok', fr ? 'Localisation envoyée dans le chat du client !' : 'Google Maps pin sent to guest inbox!');
      setShareTarget(null);
      setShareNote('');
      await onReload();
    } else {
      onNotify('err', fr ? 'Impossible d’envoyer le pin.' : 'Failed to send pin.');
    }
  };

  if (section === 'exp_bookings') {
    return (
      <div className="card">
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Client</th>
                <th>{fr ? 'Expérience' : 'Tour / Event'}</th>
                <th>Date</th>
                <th>{fr ? 'Pers.' : 'Guests'}</th>
                <th className="text-right">Total</th>
                <th>Statut</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {bookings.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                    {fr ? 'Aucune réservation tour / event.' : 'No tour or event bookings yet.'}
                  </td>
                </tr>
              ) : (
                bookings.map((b) => (
                  <tr key={b.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{b.userName}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{b.userEmail}</div>
                    </td>
                    <td style={{ fontWeight: 600 }}>{b.experienceTitle}</td>
                    <td>{formatDate(b.bookingDate, language)} · {b.timeSlot}</td>
                    <td>{b.guests}</td>
                    <td className="text-right num">{formatMoney(b.totalMad, 'MAD', language)}</td>
                    <td>
                      <span className={`badge ${b.status === 'confirmed' ? 'badge-success' : b.status === 'cancelled' ? 'badge-danger' : 'badge-warning'}`}>
                        {b.status}
                      </span>
                    </td>
                    <td className="text-right" style={{ whiteSpace: 'nowrap' }}>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        style={{ marginRight: 5 }}
                        onClick={() => void updateBookingStatus(b.id, 'confirmed')}
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger-soft btn-sm"
                        onClick={() => void updateBookingStatus(b.id, 'cancelled')}
                      >
                        Cancel
                      </button>
                    </td>
                  </tr>
                ))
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
            <span>{fr ? 'Ajouter un Tour ou Event (Marrakech)' : 'Add Marrakech Tour or Event'}</span>
          </h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
            <input className="input" placeholder="Titre (FR) *" required value={eTitleFr} onChange={(e) => setETitleFr(e.target.value)} />
            <input className="input" placeholder="Title (EN)" value={eTitleEn} onChange={(e) => setETitleEn(e.target.value)} />
            <select className="select" value={eCat} onChange={(e) => setECat(e.target.value as ExperienceCategory)}>
              <option value="desert">Desert / Agafay</option>
              <option value="air">Hot Air Balloon</option>
              <option value="medina">Medina / Souks</option>
              <option value="atlas">Atlas / Ourika</option>
              <option value="wellness">Hammam & Spa</option>
              <option value="event">Event / Rooftop</option>
            </select>
            <input className="input" placeholder="Neighborhood" value={eHood} onChange={(e) => setEHood(e.target.value)} />
            <input className="input" placeholder="Duration (e.g. 4h)" value={eDuration} onChange={(e) => setEDuration(e.target.value)} />
            <input className="input" type="number" min={0} placeholder="Price MAD" value={ePrice} onChange={(e) => setEPrice(Number(e.target.value))} />
            <select className="select" value={eImage} onChange={(e) => setEImage(e.target.value)}>
              {MARRAKECH_MEDIA_OPTIONS.map((m) => (
                <option key={m.key} value={m.key}>{m.label}</option>
              ))}
            </select>
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <input className="input" style={{ flex: 1 }} placeholder={fr ? 'Courte description...' : 'Short description...'} value={eSummary} onChange={(e) => setESummary(e.target.value)} />
            <button type="submit" className="btn btn-primary">
              <Plus size={14} />
              <span>{fr ? 'Ajouter' : 'Add'}</span>
            </button>
          </div>
        </form>

        <div className="card">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{fr ? 'Expérience' : 'Experience'}</th>
                  <th>{fr ? 'Catégorie' : 'Category'}</th>
                  <th>{fr ? 'Durée' : 'Duration'}</th>
                  <th className="text-right">{fr ? 'Prix' : 'Price'}</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {experiences.map((exp) => (
                  <tr key={exp.id}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <img
                          src={resolvePropertyImage(exp.imageUrl) || exp.imageUrl}
                          alt={exp.titleEn}
                          style={{ width: 42, height: 32, borderRadius: 8, objectFit: 'cover' }}
                        />
                        <div>
                          <div style={{ fontWeight: 600 }}>{fr ? exp.titleFr : exp.titleEn}</div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{exp.neighborhood}</div>
                        </div>
                      </div>
                    </td>
                    <td><span className="badge badge-neutral">{exp.category}</span></td>
                    <td>{exp.durationLabel}</td>
                    <td className="text-right num">{formatMoney(exp.priceMad, 'MAD', language)}</td>
                    <td className="text-right">
                      <button type="button" className="btn btn-danger-soft btn-sm" onClick={() => void deleteExperience(exp.id)}>
                        <Trash2 size={13} />
                      </button>
                    </td>
                  </tr>
                ))}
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
          <span>{fr ? 'Ajouter un restaurant & pin Google Maps' : 'Add Restaurant & Shareable Google Maps Pin'}</span>
        </h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
          <input className="input" placeholder="Name *" required value={rName} onChange={(e) => setRName(e.target.value)} />
          <input className="input" placeholder="Cuisine" value={rCuisine} onChange={(e) => setRCuisine(e.target.value)} />
          <select className="select" value={rTier} onChange={(e) => setRTier(e.target.value as '$' | '$$' | '$$$')}>
            <option value="$">$</option>
            <option value="$$">$$</option>
            <option value="$$$">$$$</option>
          </select>
          <input className="input" placeholder="Neighborhood" value={rHood} onChange={(e) => setRHood(e.target.value)} />
          <input className="input" placeholder="Address" value={rAddress} onChange={(e) => setRAddress(e.target.value)} />
          <input className="input" placeholder="https://maps.google.com/..." value={rMaps} onChange={(e) => setRMaps(e.target.value)} />
          <input className="input" placeholder="Hours" value={rHours} onChange={(e) => setRHours(e.target.value)} />
          <select className="select" value={rImage} onChange={(e) => setRImage(e.target.value)}>
            {MARRAKECH_MEDIA_OPTIONS.map((m) => (
              <option key={m.key} value={m.key}>{m.label}</option>
            ))}
          </select>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <input className="input" style={{ flex: 1, minWidth: 200 }} placeholder={fr ? 'Conseil d’initié (ex: demander table terrasse)...' : 'Insider tip...'} value={rTip} onChange={(e) => setRTip(e.target.value)} />
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 600 }}>
            <input type="checkbox" checked={rVip} onChange={(e) => setRVip(e.target.checked)} />
            <span>{fr ? 'Pin VIP (réservés)' : 'VIP-only pin'}</span>
          </label>
          <button type="submit" className="btn btn-primary">
            <Plus size={14} />
            <span>{fr ? 'Ajouter' : 'Add'}</span>
          </button>
        </div>
      </form>

      <div className="card">
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Restaurant</th>
                <th>{fr ? 'Quartier' : 'Neighborhood'}</th>
                <th>Pin</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {restaurants.map((rest) => (
                <tr key={rest.id}>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <img
                        src={resolvePropertyImage(rest.imageUrl) || rest.imageUrl}
                        alt={rest.name}
                        style={{ width: 42, height: 32, borderRadius: 8, objectFit: 'cover' }}
                      />
                      <div>
                        <div style={{ fontWeight: 600 }}>{rest.name}</div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{rest.cuisine} · {rest.priceTier}</div>
                      </div>
                    </div>
                  </td>
                  <td>{rest.neighborhood}</td>
                  <td>
                    <button
                      type="button"
                      className={`badge ${rest.vipOnly ? 'badge-warning' : 'badge-success'}`}
                      style={{ border: 'none', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                      onClick={() => void toggleVip(rest)}
                      title="Toggle VIP lock"
                    >
                      {rest.vipOnly ? <Lock size={11} /> : <Unlock size={11} />}
                      <span>{rest.vipOnly ? 'VIP Only' : 'Public'}</span>
                    </button>
                  </td>
                  <td className="text-right" style={{ whiteSpace: 'nowrap' }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      style={{ marginRight: 5 }}
                      onClick={() => {
                        setShareTarget(rest);
                        setShareUserId(clients[0]?.id ?? '');
                      }}
                    >
                      <Send size={12} />
                      <span>{fr ? 'Partager Pin' : 'Share Pin'}</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger-soft btn-sm"
                      onClick={() => void deleteRestaurant(rest.id)}
                    >
                      <Trash2 size={13} />
                    </button>
                  </td>
                </tr>
              ))}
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
              <span>{fr ? `Partager « ${shareTarget.name} »` : `Share "${shareTarget.name}"`}</span>
            </h3>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>
              {fr
                ? 'Le lien Google Maps, l’adresse, les horaires et votre conseil seront envoyés dans le chat du client.'
                : 'Sends exact Google Maps pin, address, hours, and your insider tip directly into the guest’s inbox.'}
            </p>
            <label className="form-group" style={{ margin: 0 }}>
              <span className="label">{fr ? 'Client destinataire' : 'Select Guest'}</span>
              <select className="select" value={shareUserId} onChange={(e) => setShareUserId(e.target.value)} required>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>{c.fullName} ({c.email})</option>
                ))}
              </select>
            </label>
            <label className="form-group" style={{ margin: 0 }}>
              <span className="label">{fr ? 'Note personnelle' : 'Personal Note'}</span>
              <input
                className="input"
                placeholder={fr ? 'Ex: Demander table face à la Koutoubia à 19h!' : 'e.g. Mention Menzil for sunset terrace table!'}
                value={shareNote}
                onChange={(e) => setShareNote(e.target.value)}
              />
            </label>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn btn-secondary" onClick={() => setShareTarget(null)}>
                {fr ? 'Annuler' : 'Cancel'}
              </button>
              <button type="submit" className="btn btn-primary" disabled={!clients.length}>
                <CheckCircle2 size={14} />
                <span>{fr ? 'Envoyer le Pin' : 'Send Pin'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
