import React, { useState } from 'react';
import { Loader2, Printer } from 'lucide-react';
import { exportElementToPdf } from '../utils/exportPdf';

interface PdfExportButtonProps {
  /** Ref to the element to export, or fallback CSS selector searched in document */
  targetRef?: React.RefObject<HTMLElement | null>;
  targetSelector?: string;
  filename: string;
  title?: string;
  label: string;
  loadingLabel?: string;
  className?: string;
  iconSize?: number;
  onResult?: (status: 'shared' | 'downloaded' | 'sheet' | 'cancelled' | 'error') => void;
}

/**
 * Drop-in replacement for `window.print()` that works reliably in iOS standalone PWAs,
 * Android Chrome, and Desktop browsers by generating a real multi-page A4 PDF.
 */
export const PdfExportButton: React.FC<PdfExportButtonProps> = ({
  targetRef,
  targetSelector = '.printable-document',
  filename,
  title,
  label,
  loadingLabel,
  className = 'btn btn-primary btn-sm',
  iconSize = 13,
  onResult,
}) => {
  const [busy, setBusy] = useState(false);

  const handleClick = async () => {
    if (busy) return;
    const targetEl =
      targetRef?.current ||
      (typeof document !== 'undefined'
        ? document.querySelector<HTMLElement>(targetSelector)
        : null);

    if (!targetEl) {
      window.print();
      return;
    }

    setBusy(true);
    try {
      const status = await exportElementToPdf(targetEl, { filename, title });
      onResult?.(status);
    } catch {
      onResult?.('error');
      // Last-resort fallback for exotic browser errors
      try {
        window.print();
      } catch {
        // ignore
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      className={className}
      disabled={busy}
      onClick={() => void handleClick()}
    >
      {busy ? <Loader2 size={iconSize} className="spin" /> : <Printer size={iconSize} />}
      <span>{busy ? loadingLabel || 'PDF...' : label}</span>
    </button>
  );
};
