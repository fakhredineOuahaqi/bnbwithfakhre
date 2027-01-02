import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarCheck2,
  Compass,
  Loader2,
  MessageCircle,
  RefreshCw,
  Send,
  UtensilsCrossed,
  Wrench,
} from 'lucide-react';
import type {
  ClientMessage,
  ClientReservation,
  ClientTicket,
  ExperienceBooking,
  Language,
  MarrakechExperience,
  MarrakechRestaurant,
} from '../types';
import { formatDate } from '../utils/currency';
import { tr } from '../utils/i18n';
import { AdminMarrakechPanel } from './AdminMarrakechPanel';
import { useToast } from './ToastSystem';

const TICKET_STATUSES: ClientTicket['status'][] = [
  'submitted',
  'assigned',
  'scheduled',
  'in_progress',
  'resolved',
];

function reservationStatusLabel(status: ClientReservation['status'], language: Language): string {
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

function reservationTypeLabel(type: ClientReservation['reservationType'], language: Language): string {
  switch (type) {
    case 'short_stay':
      return tr(language, 'Séjour court', 'Short stay', 'إقامة قصيرة');
    case 'lease_request':
      return tr(language, 'Demande de bail', 'Lease request', 'طلب إيجار');
    case 'viewing':
      return tr(language, 'Visite', 'Viewing', 'معاينة');
    default:
      return type;
  }
}

function ticketStatusLabel(status: ClientTicket['status'], language: Language): string {
  switch (status) {
    case 'submitted':
      return tr(language, 'Soumis', 'Submitted', 'مُقدَّم');
    case 'assigned':
      return tr(language, 'Assigné', 'Assigned', 'مُعيَّن');
    case 'scheduled':
      return tr(language, 'Planifié', 'Scheduled', 'مُجدوَل');
    case 'in_progress':
      return tr(language, 'En cours', 'In progress', 'قيد التنفيذ');
    case 'resolved':
      return tr(language, 'Résolu', 'Resolved', 'تم الحل');
    default:
      return status;
  }
}

interface AdminClientHubPanelProps {
  language: Language;
}

export const AdminClientHubPanel: React.FC<AdminClientHubPanelProps> = ({
  language,
}) => {
  const toast = useToast();
  const [section, setSection] = useState<
    'reservations' | 'exp_bookings' | 'experiences' | 'restaurants' | 'tickets' | 'messages'
  >('reservations');
  const [reservations, setReservations] = useState<ClientReservation[]>([]);
  const [tickets, setTickets] = useState<ClientTicket[]>([]);
  const [messages, setMessages] = useState<ClientMessage[]>([]);
  const [experiences, setExperiences] = useState<MarrakechExperience[]>([]);
  const [restaurants, setRestaurants] = useState<MarrakechRestaurant[]>([]);
  const [expBookings, setExpBookings] = useState<ExperienceBooking[]>([]);
  const [clients, setClients] = useState<{ id: string; fullName: string; email: string }[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [activeClientId, setActiveClientId] = useState<string>('');
  const [replyText, setReplyText] = useState('');
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/clients', { credentials: 'same-origin' });
      if (!res.ok) {
        toast.err(`HTTP ${res.status}`);
        setLoading(false);
        return;
      }
      const data = await res.json();
      setReservations(Array.isArray(data.reservations) ? data.reservations : []);
      setTickets(Array.isArray(data.tickets) ? data.tickets : []);
      setExperiences(Array.isArray(data.experiences) ? data.experiences : []);
      setRestaurants(Array.isArray(data.restaurants) ? data.restaurants : []);
      setExpBookings(Array.isArray(data.experienceBookings) ? data.experienceBookings : []);
      setClients(Array.isArray(data.clients) ? data.clients : []);
      const loadedMsgs: ClientMessage[] = Array.isArray(data.messages) ? data.messages : [];
      setMessages(loadedMsgs);
      if (loadedMsgs.length > 0 && !activeClientId) {
        setActiveClientId(loadedMsgs[0].userId);
      }
    } catch {
      toast.err(
        tr(
          language,
          'Erreur chargement hub client.',
          'Failed to load client hub.',
          'تعذّر تحميل مركز العملاء.'
        )
      );
    } finally {
      setLoading(false);
    }
  }, [language, activeClientId, toast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const threads = useMemo(() => {
    const map = new Map<string, { userId: string; name: string; email: string; msgs: ClientMessage[] }>();
    for (const m of [...messages].reverse()) {
      const existing = map.get(m.userId) ?? {
        userId: m.userId,
        name: m.clientName || m.senderName || tr(language, 'Client', 'Client', 'العميل'),
        email: m.clientEmail || '',
        msgs: [],
      };
      existing.msgs.push(m);
      map.set(m.userId, existing);
    }
    return Array.from(map.values());
  }, [messages, language]);

  const updateResStatus = async (id: string, status: ClientReservation['status']) => {
    if (busyKey) return;
    setBusyKey(`res:${id}`);
    const tid = toast.loading(
      tr(
        language,
        'Mise à jour de la réservation...',
        'Updating reservation...',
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
        body: JSON.stringify({ kind: 'reservation', id, status }),
      });
      if (res.ok) {
        setReservations((prev) => prev.map((r) => (r.id === id ? { ...r, status } : r)));
        const label = reservationStatusLabel(status, language);
        toast.update(
          tid,
          'ok',
          tr(language, `Réservation → ${label}`, `Reservation → ${label}`, `الحجز ← ${label}`),
          { variant: 'update' }
        );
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

  const updateTicket = async (id: string, status: ClientTicket['status'], adminNote: string) => {
    if (busyKey) return;
    setBusyKey(`tkt:${id}`);
    const tid = toast.loading(
      tr(language, 'Sauvegarde du ticket...', 'Updating ticket...', 'جاري حفظ التذكرة...'),
      {
        variant: 'update',
      }
    );
    try {
      const res = await fetch('/api/admin/clients', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ kind: 'ticket', id, status, adminNote }),
      });
      if (res.ok) {
        setTickets((prev) => prev.map((t) => (t.id === id ? { ...t, status, adminNote } : t)));
        const label = ticketStatusLabel(status, language);
        toast.update(
          tid,
          'ok',
          tr(language, `Ticket → ${label}`, `Ticket → ${label}`, `التذكرة ← ${label}`),
          { variant: 'update' }
        );
      } else {
        toast.update(
          tid,
          'err',
          tr(language, 'Échec de sauvegarde.', 'Update failed.', 'فشل الحفظ.'),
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

  const sendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeClientId || !replyText.trim() || busyKey) return;
    setBusyKey('msg:send');
    const tid = toast.loading(
      tr(language, 'Envoi de la réponse...', 'Sending reply...', 'جاري إرسال الرد...'),
      {
        variant: 'sync',
      }
    );
    try {
      const res = await fetch('/api/admin/clients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ userId: activeClientId, body: replyText.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.message) {
        setMessages((prev) => [data.message as ClientMessage, ...prev]);
        setReplyText('');
        toast.update(
          tid,
          'ok',
          tr(language, 'Réponse envoyée.', 'Reply sent.', 'تم إرسال الرد.'),
          { variant: 'sync' }
        );
      } else {
        toast.update(
          tid,
          'err',
          tr(language, 'Envoi impossible.', 'Failed to send reply.', 'تعذّر إرسال الرد.'),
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

  const selectedThread = threads.find((t) => t.userId === activeClientId) ?? threads[0] ?? null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="toolbar" style={{ marginBottom: 0 }}>
        <div className="tabs-bar" style={{ marginBottom: 0, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`tab-btn ${section === 'reservations' ? 'active' : ''}`}
            onClick={() => setSection('reservations')}
          >
            <CalendarCheck2 size={14} />
            <span>
              {tr(language, 'Réservations', 'Stays', 'الحجوزات')} ({reservations.length})
            </span>
          </button>
          <button
            type="button"
            className={`tab-btn ${section === 'exp_bookings' ? 'active' : ''}`}
            onClick={() => setSection('exp_bookings')}
          >
            <Compass size={14} />
            <span>
              {tr(language, 'Résas Tours', 'Tour Bookings', 'حجوزات الجولات')} ({expBookings.length})
            </span>
          </button>
          <button
            type="button"
            className={`tab-btn ${section === 'experiences' ? 'active' : ''}`}
            onClick={() => setSection('experiences')}
          >
            <Compass size={14} />
            <span>
              {tr(language, 'Tours & Events', 'Tours & Events', 'الجولات والفعاليات')} ({experiences.length})
            </span>
          </button>
          <button
            type="button"
            className={`tab-btn ${section === 'restaurants' ? 'active' : ''}`}
            onClick={() => setSection('restaurants')}
          >
            <UtensilsCrossed size={14} />
            <span>
              {tr(language, 'Restaurants & Pins', 'Dining Pins', 'المطاعم والدبابيس')} ({restaurants.length})
            </span>
          </button>
          <button
            type="button"
            className={`tab-btn ${section === 'tickets' ? 'active' : ''}`}
            onClick={() => setSection('tickets')}
          >
            <Wrench size={14} />
            <span>
              {tr(language, 'Tickets', 'Tickets', 'التذاكر')} ({tickets.length})
            </span>
          </button>
          <button
            type="button"
            className={`tab-btn ${section === 'messages' ? 'active' : ''}`}
            onClick={() => setSection('messages')}
          >
            <MessageCircle size={14} />
            <span>
              {tr(language, 'Messages', 'Inbox', 'الرسائل')} ({threads.length})
            </span>
          </button>
        </div>

        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => void loadData()}
          disabled={loading}
        >
          <RefreshCw size={13} className={loading ? 'spin' : undefined} />
          <span>
            {loading
              ? tr(language, 'Chargement...', 'Loading...', 'جاري التحميل...')
              : tr(language, 'Actualiser', 'Refresh', 'تحديث')}
          </span>
        </button>
      </div>

      {(section === 'exp_bookings' || section === 'experiences' || section === 'restaurants') && (
        <AdminMarrakechPanel
          language={language}
          section={section}
          experiences={experiences}
          restaurants={restaurants}
          bookings={expBookings}
          clients={clients}
          onReload={loadData}
          onNotify={(kind, text) => toast.notify(kind, text)}
        />
      )}

      {section === 'reservations' && (
        <div className="card">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{tr(language, 'Client', 'Client', 'العميل')}</th>
                  <th>{tr(language, 'Bien', 'Property', 'العقار')}</th>
                  <th>{tr(language, 'Type', 'Type', 'النوع')}</th>
                  <th>{tr(language, 'Dates', 'Dates', 'التواريخ')}</th>
                  <th>{tr(language, 'Statut', 'Status', 'الحالة')}</th>
                  <th className="text-right">{tr(language, 'Actions', 'Actions', 'إجراءات')}</th>
                </tr>
              </thead>
              <tbody>
                {reservations.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                      {tr(
                        language,
                        'Aucune réservation client reçue.',
                        'No client reservations yet.',
                        'لا توجد حجوزات عملاء بعد.'
                      )}
                    </td>
                  </tr>
                ) : (
                  reservations.map((r) => {
                    const busy = busyKey === `res:${r.id}`;
                    return (
                      <tr key={r.id} className={busy ? 'mh-item-busy' : undefined}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{r.userName}</div>
                          <div dir="ltr" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                            {r.userEmail}
                          </div>
                        </td>
                        <td style={{ fontWeight: 600 }}>{r.propertyName}</td>
                        <td>
                          <span className="badge badge-neutral">
                            {reservationTypeLabel(r.reservationType, language)}
                          </span>
                        </td>
                        <td style={{ fontSize: 12 }}>
                          <span dir="ltr">
                            {formatDate(r.checkIn, language)}
                            {r.checkOut ? ` → ${formatDate(r.checkOut, language)}` : ''}
                          </span>
                        </td>
                        <td>
                          <span
                            className={`badge ${
                              r.status === 'confirmed'
                                ? 'badge-success'
                                : r.status === 'cancelled'
                                  ? 'badge-danger'
                                  : 'badge-warning'
                            }`}
                          >
                            {reservationStatusLabel(r.status, language)}
                          </span>
                        </td>
                        <td className="text-right" style={{ whiteSpace: 'nowrap' }}>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            style={{ marginInlineEnd: 5 }}
                            disabled={busy}
                            onClick={() => void updateResStatus(r.id, 'confirmed')}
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
                            onClick={() => void updateResStatus(r.id, 'cancelled')}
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
      )}

      {section === 'tickets' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {tickets.length === 0 ? (
            <div className="card card-pad" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
              {tr(language, 'Aucun ticket client.', 'No client repair tickets yet.', 'لا توجد تذاكر صيانة من العملاء بعد.')}
            </div>
          ) : (
            tickets.map((tkt) => {
              const busy = busyKey === `tkt:${tkt.id}`;
              return (
                <div
                  key={tkt.id}
                  className={`card card-pad ${busy ? 'mh-item-busy' : ''}`}
                  style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                    <div>
                      <strong>{tkt.title}</strong> ·{' '}
                      <span dir="ltr" style={{ color: 'var(--text-muted)' }}>
                        {tkt.userEmail}
                      </span>
                      <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                        {tkt.propertyName} · {tkt.category} ·{' '}
                        {tkt.priority === 'urgent'
                          ? tr(language, 'Urgente', 'Urgent', 'عاجلة')
                          : tkt.priority === 'high'
                            ? tr(language, 'Haute', 'High', 'عالية')
                            : tkt.priority === 'medium'
                              ? tr(language, 'Moyenne', 'Medium', 'متوسطة')
                              : tr(language, 'Basse', 'Low', 'منخفضة')}
                      </div>
                    </div>
                    <select
                      className="control-select"
                      disabled={busy}
                      value={tkt.status}
                      onChange={(e) =>
                        void updateTicket(
                          tkt.id,
                          e.target.value as ClientTicket['status'],
                          noteDrafts[tkt.id] ?? tkt.adminNote
                        )
                      }
                    >
                      {TICKET_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {ticketStatusLabel(s, language)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      className="input"
                      placeholder={tr(
                        language,
                        'Note visible par le client...',
                        'Update note visible to client...',
                        'ملاحظة ظاهرة للعميل...'
                      )}
                      value={noteDrafts[tkt.id] ?? tkt.adminNote}
                      onChange={(e) => setNoteDrafts((prev) => ({ ...prev, [tkt.id]: e.target.value }))}
                    />
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={busy}
                      onClick={() => void updateTicket(tkt.id, tkt.status, noteDrafts[tkt.id] ?? tkt.adminNote)}
                    >
                      {busy ? (
                        <Loader2 size={12} className="spin" />
                      ) : (
                        tr(language, 'Enregistrer', 'Save', 'حفظ')
                      )}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {section === 'messages' && (
        <div className="admin-two-col">
          <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <h3 className="card-title">
              {tr(language, 'Conversations clients', 'Client Threads', 'محادثات العملاء')}
            </h3>
            {threads.length === 0 ? (
              <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>
                {tr(language, 'Aucun message client.', 'No messages yet.', 'لا توجد رسائل بعد.')}
              </p>
            ) : (
              threads.map((th) => (
                <button
                  key={th.userId}
                  type="button"
                  className={`nav-item ${selectedThread?.userId === th.userId ? 'active' : ''}`}
                  onClick={() => setActiveClientId(th.userId)}
                >
                  <div>
                    <div style={{ fontWeight: 700 }}>{th.name}</div>
                    <div dir="ltr" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                      {th.email}
                    </div>
                  </div>
                  <span className="nav-badge neutral">{th.msgs.length}</span>
                </button>
              ))
            )}
          </div>

          <div className="card chat-box" style={{ height: 420 }}>
            <div className="chat-messages">
              {selectedThread?.msgs.map((m) => (
                <div
                  key={m.id}
                  className={`chat-bubble ${m.senderRole === 'admin' ? 'user' : 'assistant'}`}
                >
                  <div style={{ fontSize: 11, opacity: 0.75, marginBottom: 3 }}>
                    {m.senderName}
                  </div>
                  <div>{m.body}</div>
                </div>
              ))}
            </div>
            {selectedThread && (
              <form className="chat-input-bar" onSubmit={(e) => void sendReply(e)}>
                <input
                  className="input"
                  placeholder={tr(
                    language,
                    `Répondre à ${selectedThread.name}...`,
                    `Reply to ${selectedThread.name}...`,
                    `الرد على ${selectedThread.name}...`
                  )}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                />
                <button type="submit" className="btn btn-primary" disabled={!replyText.trim() || busyKey === 'msg:send'}>
                  {busyKey === 'msg:send' ? <Loader2 size={14} className="spin" /> : <Send size={14} />}
                  <span>
                    {busyKey === 'msg:send'
                      ? tr(language, 'Envoi...', 'Sending...', 'جاري الإرسال...')
                      : tr(language, 'Répondre', 'Reply', 'رد')}
                  </span>
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
