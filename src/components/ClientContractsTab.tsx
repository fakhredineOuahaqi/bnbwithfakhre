import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Eraser,
  FileSignature,
  FileText,
  Printer,
  UploadCloud,
  X,
} from 'lucide-react';
import type { ClientContract, Currency, Language } from '../types';
import { formatDate, formatMoney } from '../utils/currency';

interface ClientContractsTabProps {
  language: Language;
  currency: Currency;
  contracts: ClientContract[];
  onUpdated: (contract: ClientContract) => void;
  onNotify: (kind: 'ok' | 'err', text: string) => void;
}

const ALLOWED_ID_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'application/pdf',
]);

export const ClientContractsTab: React.FC<ClientContractsTabProps> = ({
  language,
  currency,
  contracts,
  onUpdated,
  onNotify,
}) => {
  const fr = language === 'fr';
  const [active, setActive] = useState<ClientContract | null>(null);
  const [idType, setIdType] = useState<'cin' | 'passport' | 'rc'>('cin');
  const [idNumber, setIdNumber] = useState('');
  const [idDocName, setIdDocName] = useState('');
  const [idDocDataUrl, setIdDocDataUrl] = useState('');
  const [hasStroke, setHasStroke] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);

  const openContract = (c: ClientContract) => {
    setActive(c);
    setIdType((c.guestIdType as 'cin' | 'passport' | 'rc') || 'cin');
    setIdNumber(c.guestIdNumber || '');
    setIdDocName('');
    setIdDocDataUrl('');
    setHasStroke(false);

    if (c.status === 'sent') {
      void fetch('/api/client/hub', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ kind: 'mark_contract_viewed', id: c.id }),
      });
      onUpdated({ ...c, status: 'viewed' });
    }
  };

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const startDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    drawingRef.current = true;
    const p = getCanvasPoint(e);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#14110f';
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const moveDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const p = getCanvasPoint(e);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    setHasStroke(true);
  };

  const endDraw = () => {
    drawingRef.current = false;
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasStroke(false);
  };

  const handleIdUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!ALLOWED_ID_TYPES.has(file.type.toLowerCase())) {
      onNotify('err', fr ? 'Formats autorisés : PNG, JPG, WEBP ou PDF.' : 'Allowed: PNG, JPG, WEBP, or PDF only.');
      e.target.value = '';
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      onNotify('err', fr ? 'Taille max : 4 Mo.' : 'Max size: 4 MB.');
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setIdDocDataUrl(String(reader.result || ''));
      setIdDocName(file.name);
    };
    reader.readAsDataURL(file);
  };

  const handleSign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!active || !canvasRef.current) return;
    if (!hasStroke) {
      onNotify('err', fr ? 'Veuillez signer dans la zone prévue.' : 'Please draw your signature first.');
      return;
    }
    if (idNumber.trim().length < 3) {
      onNotify('err', fr ? 'Veuillez saisir votre numéro CIN / Passeport.' : 'Enter your CIN or Passport number.');
      return;
    }

    setSubmitting(true);
    try {
      const signatureDataUrl = canvasRef.current.toDataURL('image/png');
      const res = await fetch('/api/client/hub', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          kind: 'sign_contract',
          id: active.id,
          guestIdType: idType,
          guestIdNumber: idNumber.trim(),
          guestIdDocDataUrl: idDocDataUrl || undefined,
          guestIdDocName: idDocName || undefined,
          signatureDataUrl,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.contract) {
        onNotify('err', data.message || (fr ? 'Signature impossible.' : 'Could not sign contract.'));
        return;
      }
      const updated = data.contract as ClientContract;
      onUpdated(updated);
      setActive(updated);
      onNotify('ok', fr ? 'Contrat signé ! L’équipe Menzil a été notifiée.' : 'Contract signed! The Menzil team has been notified.');
    } finally {
      setSubmitting(false);
    }
  };

  if (contracts.length === 0) {
    return (
      <div className="card card-pad" style={{ textAlign: 'center', padding: 36, color: 'var(--text-muted)' }}>
        <FileSignature size={30} style={{ marginBottom: 8, opacity: 0.55 }} />
        <div style={{ fontWeight: 700, marginBottom: 4, color: 'var(--text-primary)' }}>
          {fr ? 'Aucun contrat reçu pour le moment' : 'No contract sent yet'}
        </div>
        <p style={{ margin: 0, fontSize: 13.5 }}>
          {fr
            ? 'Dès confirmation de votre réservation, votre contrat officiel Menzil apparaîtra ici pour téléchargement et signature.'
            : 'Once your reservation is confirmed, your official Menzil contract will appear here ready to download and e-sign.'}
        </p>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {contracts.map((c) => (
        <div key={c.id} className="pro-contract-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontSize: 16.5, fontWeight: 800 }}>{c.title}</div>
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
                {c.propertyName || 'Marrakech'} · {c.startDate ? formatDate(c.startDate, language) : ''}
                {c.endDate ? ` → ${formatDate(c.endDate, language)}` : ''}
              </div>
            </div>
            <span className={`badge ${c.status === 'signed' ? 'badge-success' : c.status === 'cancelled' ? 'badge-danger' : 'badge-warning'}`}>
              <span className="status-dot" />
              {c.status === 'signed'
                ? fr ? 'Signé' : 'Signed'
                : c.status === 'cancelled'
                  ? fr ? 'Annulé' : 'Cancelled'
                  : fr ? 'À signer' : 'Action Needed'}
            </span>
          </div>

          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 13 }}>
            <span><strong>{formatMoney(c.rentMad, currency, language)}</strong></span>
            <span style={{ color: 'var(--text-muted)' }}>
              {fr ? 'Caution :' : 'Deposit:'} {formatMoney(c.depositMad, currency, language)}
            </span>
            {c.documentName && (
              <span style={{ color: 'var(--accent)', fontWeight: 600 }}>
                <FileText size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                {c.documentName}
              </span>
            )}
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className={c.status === 'signed' ? 'btn btn-secondary btn-sm' : 'btn btn-primary btn-sm'}
              onClick={() => openContract(c)}
            >
              <FileSignature size={14} />
              <span>
                {c.status === 'signed'
                  ? fr ? 'Consulter / Télécharger' : 'View / Download'
                  : fr ? 'Ouvrir & Signer' : 'Review & Sign'}
              </span>
            </button>
            {c.documentDataUrl && (
              <a
                href={c.documentDataUrl}
                download={c.documentName || 'contract'}
                className="btn btn-secondary btn-sm"
                style={{ textDecoration: 'none' }}
              >
                <Download size={14} />
                <span>{fr ? 'Télécharger PDF' : 'Download File'}</span>
              </a>
            )}
          </div>
        </div>
      ))}

      {/* Review & e-Sign Modal */}
      {active && (
        <div className="auth-modal-backdrop" onClick={() => setActive(null)}>
          <div
            className="mk-modal-card"
            style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 14 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>{active.title}</h2>
                <div style={{ fontSize: 12.5, color: '#6e635c' }}>
                  {active.propertyName} · {formatMoney(active.rentMad, currency, language)}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => window.print()}>
                  <Printer size={13} />
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setActive(null)}>
                  <X size={16} />
                </button>
              </div>
            </div>

            {active.termsText && (
              <div style={{ whiteSpace: 'pre-wrap', padding: 14, borderRadius: 14, background: '#faf7f2', fontSize: 13, lineHeight: 1.55, maxHeight: 210, overflowY: 'auto' }}>
                {active.termsText}
              </div>
            )}

            {active.documentDataUrl && (
              <a
                href={active.documentDataUrl}
                download={active.documentName || 'contract'}
                className="btn btn-secondary btn-sm"
                style={{ alignSelf: 'flex-start', textDecoration: 'none' }}
              >
                <Download size={14} />
                <span>{active.documentName || 'Download Contract Document'}</span>
              </a>
            )}

            {active.status === 'signed' ? (
              <div style={{ padding: 14, borderRadius: 14, background: '#ecfdf5', border: '1px solid #a7f3d0', display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ fontSize: 13, fontWeight: 800, color: '#047857', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <CheckCircle2 size={16} />
                  <span>
                    {fr ? 'Signé le' : 'Signed on'} {active.signedAt ? new Date(active.signedAt).toLocaleString() : ''}
                  </span>
                </div>
                {active.signatureDataUrl && (
                  <img src={active.signatureDataUrl} alt="Your signature" style={{ maxHeight: 90, background: '#fff', borderRadius: 8, padding: 6, alignSelf: 'flex-start' }} />
                )}
              </div>
            ) : active.status !== 'cancelled' ? (
              <form onSubmit={(e) => void handleSign(e)} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'grid', gridTemplateColumns: '140px 1fr', gap: 10 }}>
                  <label className="form-group" style={{ margin: 0 }}>
                    <span className="label">{fr ? 'Type pièce' : 'ID Type'}</span>
                    <select className="select" value={idType} onChange={(e) => setIdType(e.target.value as 'cin' | 'passport' | 'rc')}>
                      <option value="cin">CIN</option>
                      <option value="passport">Passport</option>
                      <option value="rc">RC</option>
                    </select>
                  </label>
                  <label className="form-group" style={{ margin: 0 }}>
                    <span className="label">{fr ? 'Numéro CIN / Passeport *' : 'ID Number *'}</span>
                    <input className="input" required placeholder="EE123456" value={idNumber} onChange={(e) => setIdNumber(e.target.value)} />
                  </label>
                </div>

                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '10px 12px',
                    borderRadius: 12,
                    border: '1px dashed rgba(20,17,15,0.22)',
                    background: '#faf7f2',
                    cursor: 'pointer',
                    fontSize: 12.5,
                    fontWeight: 600,
                  }}
                >
                  <UploadCloud size={17} color="#FF385C" />
                  <span>
                    {idDocName || (fr ? 'Déposer photo CIN / Passeport (PNG, JPG, PDF · max 4 Mo)' : 'Upload ID photo / PDF (max 4 MB)')}
                  </span>
                  <input type="file" accept="image/png,image/jpeg,image/webp,application/pdf" style={{ display: 'none' }} onChange={handleIdUpload} />
                </label>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <span className="label" style={{ margin: 0 }}>
                      {fr ? 'Signez ci-dessous *' : 'Draw your signature below *'}
                    </span>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={clearCanvas}>
                      <Eraser size={13} />
                      <span>{fr ? 'Effacer' : 'Clear'}</span>
                    </button>
                  </div>
                  <canvas
                    ref={canvasRef}
                    width={560}
                    height={150}
                    onPointerDown={startDraw}
                    onPointerMove={moveDraw}
                    onPointerUp={endDraw}
                    onPointerLeave={endDraw}
                    style={{
                      width: '100%',
                      height: 130,
                      borderRadius: 14,
                      border: '1.5px solid rgba(20,17,15,0.16)',
                      background: '#ffffff',
                      touchAction: 'none',
                      cursor: 'crosshair',
                    }}
                  />
                </div>

                <button type="submit" className="btn btn-primary" disabled={submitting}>
                  <FileSignature size={15} />
                  <span>{submitting ? '...' : fr ? 'Valider & Signer le contrat' : 'Submit & Sign Contract'}</span>
                </button>
              </form>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
};
