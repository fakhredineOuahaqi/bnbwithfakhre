import React, { useEffect, useState } from 'react';
import { Download, ExternalLink, FileText, Share2, X } from 'lucide-react';
import type { PdfReadyDetail } from '../utils/exportPdf';

interface PdfShareSheetProps {
  language?: 'fr' | 'en' | 'ar';
}

/**
 * Fallback 1-tap sheet displayed on iOS PWAs if transient user activation expires
 * while rendering html2canvas -> jsPDF. Tapping a button here always grants fresh
 * synchronous user activation so Share Sheet (Save to Files, WhatsApp, AirPrint) works 100%.
 */
export const PdfShareSheet: React.FC<PdfShareSheetProps> = ({ language = 'fr' }) => {
  const ar = language === 'ar';
  const fr = language === 'fr';
  const t = (frText: string, enText: string, arText: string) => (ar ? arText : fr ? frText : enText);
  const [detail, setDetail] = useState<PdfReadyDetail | null>(null);

  useEffect(() => {
    const onReady = (ev: Event) => {
      const custom = ev as CustomEvent<PdfReadyDetail>;
      if (custom.detail?.url) {
        setDetail(custom.detail);
      }
    };
    window.addEventListener('mh-pdf-ready', onReady);
    return () => window.removeEventListener('mh-pdf-ready', onReady);
  }, []);

  if (!detail) return null;

  const close = () => {
    const oldUrl = detail.url;
    setDetail(null);
    window.setTimeout(() => URL.revokeObjectURL(oldUrl), 5_000);
  };

  const canShareFiles =
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [detail.file] });

  const handleShare = async () => {
    try {
      await navigator.share({ files: [detail.file], title: detail.title });
      close();
    } catch {
      // User dismissed share sheet — keep sheet available
    }
  };

  return (
    <div className="modal-backdrop" style={{ zIndex: 1100 }} onClick={close}>
      <div
        className="modal-dialog"
        style={{ maxWidth: 400 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <span
              style={{
                width: 34,
                height: 34,
                borderRadius: 11,
                background: 'rgba(255, 56, 92, 0.12)',
                color: '#FF385C',
                display: 'grid',
                placeItems: 'center',
              }}
            >
              <FileText size={17} />
            </span>
            <div>
              <h2 style={{ margin: 0, fontSize: 16.5 }}>
                {t('PDF A4 prêt !', 'A4 PDF ready!', 'ملف PDF جاهز!')}
              </h2>
              <div style={{ fontSize: 11.8, color: 'var(--text-muted)' }} dir="ltr">
                {detail.filename}
              </div>
            </div>
          </div>
          <button type="button" className="icon-btn" onClick={close} aria-label={t('Fermer', 'Close', 'إغلاق')}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>
            {t(
              'Partagez pour enregistrer dans Fichiers, envoyer sur WhatsApp ou imprimer via AirPrint.',
              'Share to save to Files, send on WhatsApp, or print with AirPrint.',
              'شارك الملف لحفظه، أو إرساله عبر واتساب، أو طباعته عبر AirPrint.'
            )}
          </p>

          {canShareFiles && (
            <button type="button" className="btn btn-primary" style={{ justifyContent: 'center' }} onClick={() => void handleShare()}>
              <Share2 size={15} />
              <span>{t('Partager / Imprimer (AirPrint)', 'Share / Print (AirPrint)', 'مشاركة / طباعة (AirPrint)')}</span>
            </button>
          )}

          <a
            href={detail.url}
            download={detail.filename}
            className="btn btn-secondary"
            style={{ justifyContent: 'center', textDecoration: 'none' }}
          >
            <Download size={15} />
            <span>{t('Télécharger le PDF', 'Download PDF', 'تحميل ملف PDF')}</span>
          </a>

          <a
            href={detail.url}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-ghost"
            style={{ justifyContent: 'center', textDecoration: 'none' }}
          >
            <ExternalLink size={14} />
            <span>{t('Ouvrir dans un nouvel onglet', 'Open PDF preview', 'فتح المعاينة في تبويب جديد')}</span>
          </a>
        </div>
      </div>
    </div>
  );
};
