import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Eye,
  FileSignature,
  FileText,
  Plus,
  Printer,
  Send,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import type { ClientContract, Language } from '../types';
import { formatDate, formatMoney } from '../utils/currency';

interface ClientRef {
  id: string;
  fullName: string;
  email: string;
}

interface PropertyRef {
  id: string;
  name: string;
  city: string;
  neighborhood: string;
  status: string;
  baseRentMad: number;
  depositMad: number;
  nightlyRateMad: number;
  isPublic: boolean;
}

interface AdminContractsPanelProps {
  language: Language;
  contracts: ClientContract[];
  clients: ClientRef[];
  properties: PropertyRef[];
  onReload: () => Promise<void>;
  onNotify: (kind: 'ok' | 'err', text: string) => void;
}

const ALLOWED_DOC_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
]);

const DEFAULT_TERMS_FR = `Conditions générales du séjour / bail :
1. Le présent contrat confirme la mise à disposition du logement aux dates convenues.
2. Une pièce d’identité valide (CIN ou Passeport) doit être déposée lors de la signature.
3. Le dépôt de garantie (caution) est restitué après état des lieux de sortie conforme.
4. Respect du voisinage, du calme après 22h30 et des équipements mis à disposition.
5. Check-in flexible à partir de 15h00 — Check-out avant 11h00 sauf accord écrit.`;

const DEFAULT_TERMS_EN = `General Stay / Rental Agreement Terms:
1. This contract confirms private use of the property for the agreed dates.
2. A valid national ID (CIN) or Passport must be provided when signing.
3. The security deposit is returned in full upon satisfactory check-out inspection.
4. Please respect neighbors, quiet hours after 10:30 PM, and property furnishings.
5. Check-in from 3:00 PM — Check-out by 11:00 AM unless confirmed otherwise.`;

export const AdminContractsPanel: React.FC<AdminContractsPanelProps> = ({
  language,
  contracts,
  clients,
  properties,
  onReload,
  onNotify,
}) => {
  const fr = language === 'fr';
  const [filter, setFilter] = useState<'all' | ClientContract['status']>('all');
  const [search, setSearch] = useState('');
  const [composeOpen, setComposeOpen] = useState(false);

  // Compose Contract Form
  const [userId, setUserId] = useState<string>(clients[0]?.id ?? '');
  const [propertyId, setPropertyId] = useState<string>(properties[0]?.id ?? '');
  const [contractType, setContractType] = useState<ClientContract['contractType']>('villa_rental');
  const [title, setTitle] = useState('');
  const [startDate, setStartDate] = useState('2027-01-10');
  const [endDate, setEndDate] = useState('2027-01-17');
  const [rentMad, setRentMad] = useState<number>(properties[0]?.nightlyRateMad ? properties[0].nightlyRateMad * 7 : properties[0]?.baseRentMad ?? 14000);
  const [depositMad, setDepositMad] = useState<number>(properties[0]?.depositMad ?? 10000);
  const [termsText, setTermsText] = useState(fr ? DEFAULT_TERMS_FR : DEFAULT_TERMS_EN);
  const [docName, setDocName] = useState('');
  const [docDataUrl, setDocDataUrl] = useState('');
  const [sending, setSending] = useState(false);

  // Inspect Contract Modal
  const [inspecting, setInspecting] = useState<ClientContract | null>(null);
  const [loadingInspect, setLoadingInspect] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return contracts.filter((c) => {
      if (filter !== 'all' && c.status !== filter) return false;
      if (q && !`${c.title} ${c.userName} ${c.userEmail} ${c.propertyName}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [contracts, filter, search]);

  const handlePropertySelect = (nextPropId: string) => {
    setPropertyId(nextPropId);
    const p = properties.find((x) => x.id === nextPropId);
    if (p) {
      setRentMad(p.nightlyRateMad > 0 ? p.nightlyRateMad * 7 : p.baseRentMad);
      setDepositMad(p.depositMad);
      setTitle(
        fr
          ? `Contrat de séjour — ${p.name}`
          : `Stay Agreement — ${p.name}`
      );
    }
  };

  const handleDocUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!ALLOWED_DOC_TYPES.has(file.type.toLowerCase())) {
      onNotify('err', fr ? 'Formats autorisés : PDF, PNG, JPG, WEBP uniquement.' : 'Allowed formats: PDF, PNG, JPG, WEBP only.');
      e.target.value = '';
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      onNotify('err', fr ? 'Taille maximale : 4 Mo.' : 'Maximum file size is 4 MB.');
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setDocDataUrl(String(reader.result || ''));
      setDocName(file.name);
    };
    reader.readAsDataURL(file);
  };

  const sendContract = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetUser = userId || clients[0]?.id;
    const prop = properties.find((p) => p.id === propertyId);
    if (!targetUser || title.trim().length < 3) return;
    setSending(true);
    try {
      const res = await fetch('/api/admin/clients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          kind: 'contract.send',
          userId: targetUser,
          propertyId: prop?.id ?? '',
          propertyName: prop?.name ?? '',
          contractType,
          title: title.trim(),
          startDate,
          endDate,
          rentMad: Number(rentMad) || 0,
          depositMad: Number(depositMad) || 0,
          termsText: termsText.trim(),
          documentDataUrl: docDataUrl || undefined,
          documentName: docName || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onNotify('err', data.message || (fr ? 'Envoi impossible.' : 'Could not send contract.'));
        return;
      }
      setComposeOpen(false);
      setTitle('');
      setDocDataUrl('');
      setDocName('');
      onNotify('ok', fr ? 'Contrat envoyé au client & notification ajoutée dans son inbox !' : 'Contract sent directly to guest portal & inbox!');
      await onReload();
    } finally {
      setSending(false);
    }
  };

  const openInspect = async (contractId: string) => {
    setLoadingInspect(true);
    try {
      const res = await fetch(`/api/admin/clients?contractId=${encodeURIComponent(contractId)}`, {
        credentials: 'same-origin',
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.contract) {
        setInspecting(data.contract as ClientContract);
      } else {
        onNotify('err', fr ? 'Impossible de charger le contrat.' : 'Could not load contract.');
      }
    } finally {
      setLoadingInspect(false);
    }
  };

  const deleteContract = async (id: string) => {
    if (!window.confirm(fr ? 'Supprimer définitivement ce contrat ?' : 'Permanently delete this contract?')) return;
    const res = await fetch('/api/admin/clients', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ kind: 'contract.delete', id }),
    });
    if (res.ok) {
      onNotify('ok', fr ? 'Contrat supprimé.' : 'Contract deleted.');
      await onReload();
    }
  };

  const statusBadge = (s: ClientContract['status']) => {
    if (s === 'signed') return 'badge-success';
    if (s === 'cancelled') return 'badge-danger';
    if (s === 'viewed') return 'badge-info';
    return 'badge-warning';
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1>{fr ? 'Contrats Envoyés aux Clients' : 'Contracts & Guest Signatures'}</h1>
          <p>
            {fr
              ? 'Envoyez vos contrats (PDF ou conditions) directement dans l’espace de chaque client. Ils téléchargent, déposent leur CIN et signent en ligne.'
              : 'Send contracts directly to any guest portal. Clients download, upload CIN/Passport, and e-sign from their phone.'}
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            setUserId(clients[0]?.id ?? '');
            const p = properties[0];
            if (p) {
              setPropertyId(p.id);
              setTitle(fr ? `Contrat de séjour — ${p.name}` : `Stay Agreement — ${p.name}`);
              setRentMad(p.nightlyRateMad > 0 ? p.nightlyRateMad * 7 : p.baseRentMad);
              setDepositMad(p.depositMad);
            }
            setComposeOpen(true);
          }}
        >
          <Plus size={15} />
          <span>{fr ? 'Envoyer un contrat' : 'Send New Contract'}</span>
        </button>
      </div>

      {/* Filters */}
      <div className="toolbar" style={{ marginBottom: 0 }}>
        <div className="segmented">
          {(['all', 'sent', 'viewed', 'signed', 'cancelled'] as const).map((s) => (
            <button
              key={s}
              type="button"
              className={filter === s ? 'active' : ''}
              onClick={() => setFilter(s)}
            >
              {s.toUpperCase()}
            </button>
          ))}
        </div>
        <input
          type="text"
          className="input"
          style={{ maxWidth: 260 }}
          placeholder={fr ? 'Rechercher client ou bien...' : 'Search guest or property...'}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {/* Contracts Grid */}
      {filtered.length === 0 ? (
        <div className="card card-pad" style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>
          <FileSignature size={28} style={{ marginBottom: 8, opacity: 0.55 }} />
          <div style={{ fontWeight: 700, marginBottom: 4 }}>
            {fr ? 'Aucun contrat envoyé pour le moment' : 'No contracts sent yet'}
          </div>
          <p style={{ margin: 0, fontSize: 13 }}>
            {fr
              ? 'Cliquez sur « Envoyer un contrat » pour transmettre un document PDF ou des conditions prêtes à signer.'
              : 'Click "Send New Contract" to send a PDF or stay terms to any registered guest.'}
          </p>
        </div>
      ) : (
        <div className="pro-contract-grid">
          {filtered.map((c) => (
            <article key={c.id} className="pro-contract-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                <div>
                  <div style={{ fontWeight: 800, fontSize: 15.5 }}>{c.title}</div>
                  <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
                    {c.userName} ({c.userEmail}) {c.propertyName ? `· ${c.propertyName}` : ''}
                  </div>
                </div>
                <span className={`badge ${statusBadge(c.status)}`}>
                  <span className="status-dot" />
                  {c.status.toUpperCase()}
                </span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, padding: '10px 12px', borderRadius: 12, background: 'var(--bg-subtle)', fontSize: 12 }}>
                <div>
                  <div style={{ color: 'var(--text-muted)', fontWeight: 600 }}>Dates</div>
                  <div style={{ fontWeight: 700 }}>
                    {c.startDate ? formatDate(c.startDate, language) : '—'}
                  </div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)', fontWeight: 600 }}>{fr ? 'Montant' : 'Amount'}</div>
                  <div className="num" style={{ fontWeight: 700 }}>{formatMoney(c.rentMad, 'MAD', language)}</div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)', fontWeight: 600 }}>{fr ? 'Caution' : 'Deposit'}</div>
                  <div className="num" style={{ fontWeight: 700 }}>{formatMoney(c.depositMad, 'MAD', language)}</div>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', fontSize: 11.5 }}>
                {c.hasDocument && <span className="badge badge-neutral">📄 {c.documentName || 'PDF attached'}</span>}
                {c.hasGuestIdDoc && <span className="badge badge-info">🪪 ID uploaded ({c.guestIdNumber || 'verified'})</span>}
                {c.hasSignature && <span className="badge badge-success">✍️ Signed {c.signedAt ? formatDate(c.signedAt, language) : ''}</span>}
              </div>

              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 'auto' }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={loadingInspect}
                  onClick={() => void openInspect(c.id)}
                >
                  <Eye size={13} />
                  <span>{fr ? 'Voir / Imprimer' : 'Inspect / Print'}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-danger-soft btn-sm"
                  onClick={() => void deleteContract(c.id)}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Compose & Send Contract Modal */}
      {composeOpen && (
        <div className="auth-modal-backdrop" onClick={() => setComposeOpen(false)}>
          <form
            className="mk-modal-card"
            style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 12 }}
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => void sendContract(e)}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Send size={18} color="#FF385C" />
                <span>{fr ? 'Envoyer un contrat à un client' : 'Send Contract to Guest Portal'}</span>
              </h2>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setComposeOpen(false)}>
                <X size={16} />
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
              <label className="form-group" style={{ margin: 0 }}>
                <span className="label">{fr ? 'Client destinataire *' : 'Select Guest *'}</span>
                <select className="select" required value={userId} onChange={(e) => setUserId(e.target.value)}>
                  {clients.map((cl) => (
                    <option key={cl.id} value={cl.id}>{cl.fullName} ({cl.email})</option>
                  ))}
                </select>
              </label>
              <label className="form-group" style={{ margin: 0 }}>
                <span className="label">{fr ? 'Villa / Appartement' : 'Property / Stay'}</span>
                <select className="select" value={propertyId} onChange={(e) => handlePropertySelect(e.target.value)}>
                  <option value="">{fr ? '— Sans bien spécifique —' : '— Custom / None —'}</option>
                  {properties.map((p) => (
                    <option key={p.id} value={p.id}>{p.name} ({p.neighborhood || p.city})</option>
                  ))}
                </select>
              </label>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 10 }}>
              <label className="form-group" style={{ margin: 0 }}>
                <span className="label">{fr ? 'Titre du contrat *' : 'Contract Title *'}</span>
                <input className="input" required placeholder="Villa Les Palmiers — Stay Agreement" value={title} onChange={(e) => setTitle(e.target.value)} />
              </label>
              <label className="form-group" style={{ margin: 0 }}>
                <span className="label">Type</span>
                <select className="select" value={contractType} onChange={(e) => setContractType(e.target.value as ClientContract['contractType'])}>
                  <option value="villa_rental">Villa Rental</option>
                  <option value="short_stay">Short Stay</option>
                  <option value="long_term">Long-Term Lease</option>
                  <option value="commercial">Commercial</option>
                  <option value="custom">Custom</option>
                </select>
              </label>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 10 }}>
              <label className="form-group" style={{ margin: 0 }}>
                <span className="label">{fr ? 'Début' : 'Start'}</span>
                <input type="date" className="input" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
              </label>
              <label className="form-group" style={{ margin: 0 }}>
                <span className="label">{fr ? 'Fin' : 'End'}</span>
                <input type="date" className="input" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
              </label>
              <label className="form-group" style={{ margin: 0 }}>
                <span className="label">{fr ? 'Loyer / Séjour' : 'Amount (MAD)'}</span>
                <input type="number" min={0} className="input" value={rentMad} onChange={(e) => setRentMad(Number(e.target.value))} />
              </label>
              <label className="form-group" style={{ margin: 0 }}>
                <span className="label">{fr ? 'Caution' : 'Deposit (MAD)'}</span>
                <input type="number" min={0} className="input" value={depositMad} onChange={(e) => setDepositMad(Number(e.target.value))} />
              </label>
            </div>

            <label className="form-group" style={{ margin: 0 }}>
              <span className="label">{fr ? 'Clauses & conditions (visibles par le client)' : 'Contract Terms (visible to guest)'}</span>
              <textarea
                className="input"
                rows={5}
                value={termsText}
                onChange={(e) => setTermsText(e.target.value)}
              />
            </label>

            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '12px 14px',
                borderRadius: 14,
                border: '1px dashed rgba(20,17,15,0.22)',
                background: '#faf7f2',
                cursor: 'pointer',
                fontSize: 13,
                fontWeight: 600,
              }}
            >
              <UploadCloud size={18} color="#FF385C" />
              <span style={{ flex: 1 }}>
                {docName
                  ? `${docName} (${fr ? 'prêt à envoyer' : 'ready to attach'})`
                  : fr
                    ? 'Joindre votre contrat PDF / image (optionnel · max 4 Mo)'
                    : 'Attach your contract PDF / image (optional · max 4 MB)'}
              </span>
              <input
                type="file"
                accept="application/pdf,image/png,image/jpeg,image/webp"
                style={{ display: 'none' }}
                onChange={handleDocUpload}
              />
            </label>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, paddingTop: 4 }}>
              <button type="button" className="btn btn-secondary" onClick={() => setComposeOpen(false)}>
                {fr ? 'Annuler' : 'Cancel'}
              </button>
              <button type="submit" className="btn btn-primary" disabled={sending || !clients.length}>
                <Send size={14} />
                <span>{sending ? '...' : fr ? 'Envoyer au client' : 'Send to Guest'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Inspect Signed Contract Modal */}
      {inspecting && (
        <div className="auth-modal-backdrop" onClick={() => setInspecting(null)}>
          <div
            className="mk-modal-card"
            style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 14 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 19, fontWeight: 800 }}>{inspecting.title}</h2>
                <div style={{ fontSize: 12.5, color: '#6e635c' }}>
                  {inspecting.userName} ({inspecting.userEmail}) · {inspecting.status.toUpperCase()}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => window.print()}>
                  <Printer size={13} />
                  <span>Print</span>
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setInspecting(null)}>
                  <X size={16} />
                </button>
              </div>
            </div>

            <div style={{ whiteSpace: 'pre-wrap', padding: 14, borderRadius: 14, background: '#faf7f2', fontSize: 13, lineHeight: 1.55, maxHeight: 220, overflowY: 'auto' }}>
              {inspecting.termsText || '—'}
            </div>

            {inspecting.documentDataUrl && (
              <a
                href={inspecting.documentDataUrl}
                download={inspecting.documentName || 'contract'}
                className="btn btn-secondary btn-sm"
                style={{ alignSelf: 'flex-start', textDecoration: 'none' }}
              >
                <Download size={14} />
                <span>{inspecting.documentName || 'Download Attached Contract'}</span>
              </a>
            )}

            {inspecting.guestIdDocDataUrl && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ fontSize: 12, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <FileText size={14} />
                  <span>Guest ID: {inspecting.guestIdType?.toUpperCase()} · {inspecting.guestIdNumber}</span>
                </div>
                {inspecting.guestIdDocDataUrl.startsWith('data:image/') ? (
                  <img src={inspecting.guestIdDocDataUrl} alt="Guest ID" style={{ maxHeight: 180, objectFit: 'contain', borderRadius: 12, border: '1px solid #e5e0d8' }} />
                ) : (
                  <a href={inspecting.guestIdDocDataUrl} download={inspecting.guestIdDocName || 'guest-id.pdf'} className="btn btn-secondary btn-sm" style={{ alignSelf: 'flex-start', textDecoration: 'none' }}>
                    <Download size={13} /> Download Guest ID PDF
                  </a>
                )}
              </div>
            )}

            {inspecting.signatureDataUrl && (
              <div style={{ padding: 12, borderRadius: 12, border: '1px solid #d1fae5', background: '#ecfdf5' }}>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: '#047857', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <CheckCircle2 size={14} />
                  <span>Signed {inspecting.signedAt ? new Date(inspecting.signedAt).toLocaleString() : ''}</span>
                </div>
                <img src={inspecting.signatureDataUrl} alt="Guest signature" style={{ maxHeight: 90, background: '#fff', borderRadius: 8, padding: 6 }} />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
