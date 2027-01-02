export interface ExportPdfOptions {
  /** Base filename without extension (auto-sanitized) */
  filename: string;
  /** Document title shown in OS share sheet */
  title?: string;
  /** Force pure CSS print instead? Defaults to false (real PDF generation). */
  preferPrintOnDesktop?: boolean;
}

export interface PdfReadyDetail {
  file: File;
  url: string;
  filename: string;
  title: string;
}

function sanitizeFilename(raw: string): string {
  const cleaned = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);
  const base = cleaned || 'marrakechhost-document';
  return base.toLowerCase().endsWith('.pdf') ? base : `${base}.pdf`;
}

function isMobileOrStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isIOS =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return isIOS || isAndroid || isStandalone;
}

/**
 * Force light-mode crisp A4 off-screen clone (794px = A4 width at 96dpi) so PDFs
 * generated from iPhone PWAs or dark mode always render cleanly like printed A4 paper.
 */
function buildOffscreenA4Clone(sourceEl: HTMLElement): {
  host: HTMLDivElement;
  clone: HTMLElement;
  avoidBreaksPx: number[];
} {
  const A4_WIDTH_PX = 794;
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.position = 'fixed';
  host.style.left = '-12000px';
  host.style.top = '0';
  host.style.width = `${A4_WIDTH_PX}px`;
  host.style.padding = '28px 34px';
  host.style.background = '#ffffff';
  host.style.color = '#0f172a';
  host.style.zIndex = '-1';
  host.style.boxSizing = 'border-box';
  host.style.pointerEvents = 'none';
  // Force light palette variables regardless of dark mode
  host.style.setProperty('--bg-surface', '#ffffff');
  host.style.setProperty('--bg-card', '#ffffff');
  host.style.setProperty('--bg-subtle', '#f8fafc');
  host.style.setProperty('--text-primary', '#0f172a');
  host.style.setProperty('--text-secondary', '#334155');
  host.style.setProperty('--text-muted', '#64748b');
  host.style.setProperty('--border-subtle', '#cbd5e1');
  host.style.setProperty('--border-strong', '#94a3b8');
  host.style.setProperty('--border', '#e2e8f0');

  const targetDir = sourceEl.getAttribute('dir') || document.documentElement.dir || 'ltr';
  const targetLang = sourceEl.getAttribute('lang') || document.documentElement.lang || 'fr';
  host.setAttribute('dir', targetDir);
  host.setAttribute('lang', targetLang);
  if (targetDir === 'rtl') {
    host.style.direction = 'rtl';
    host.style.textAlign = 'right';
    host.style.fontFamily = "'IBM Plex Sans Arabic', 'Cairo', sans-serif";
  }

  const clone = sourceEl.cloneNode(true) as HTMLElement;
  clone.setAttribute('dir', targetDir);
  clone.setAttribute('lang', targetLang);
  clone.style.width = '100%';
  clone.style.maxWidth = 'none';
  clone.style.maxHeight = 'none';
  clone.style.height = 'auto';
  clone.style.overflow = 'visible';
  clone.style.margin = '0';
  clone.style.padding = '0';
  clone.style.border = 'none';
  clone.style.borderRadius = '0';
  clone.style.boxShadow = 'none';
  clone.style.background = '#ffffff';
  clone.style.color = '#0f172a';

  // Hide UI-only buttons/bars inside cloned document
  clone.querySelectorAll('.no-print').forEach((node) => node.remove());
  // Ensure inner scroll containers expand completely
  clone.querySelectorAll<HTMLElement>('.mh-modal-scroll, .modal-body').forEach((node) => {
    node.style.maxHeight = 'none';
    node.style.height = 'auto';
    node.style.overflow = 'visible';
    node.style.padding = '0';
  });

  // Preserve A4 header/party horizontal grid even when generated on narrow mobile screen
  clone.querySelectorAll<HTMLElement>('.legal-parties, .legal-sig-grid, .legal-parties-grid, .legal-signatures-grid').forEach((el) => {
    el.style.display = 'grid';
    el.style.gridTemplateColumns = '1fr 1fr';
  });
  clone.querySelectorAll<HTMLElement>('.legal-doc').forEach((el) => {
    el.style.border = 'none';
    el.style.borderRadius = '0';
    el.style.padding = '0';
    el.style.boxShadow = 'none';
  });

  host.appendChild(clone);
  document.body.appendChild(host);

  const hostRect = host.getBoundingClientRect();
  const avoidBreaksPx: number[] = [];
  const blockNodes = host.querySelectorAll<HTMLElement>(
    '.legal-header, .legal-section, .legal-party-box, .legal-sig-box, .legal-sig-grid, .legal-signatures-grid, .legal-terms, .legal-summary-grid, .legal-footer, tr'
  );
  blockNodes.forEach((node) => {
    const r = node.getBoundingClientRect();
    const top = Math.round(r.top - hostRect.top);
    const bottom = Math.round(r.bottom - hostRect.top);
    if (bottom > top) {
      avoidBreaksPx.push(top);
    }
  });

  return { host, clone, avoidBreaksPx };
}

function triggerDownload(url: string, filename: string): void {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * Generates a crisp multi-page A4 PDF from any DOM element (prefers inner `.legal-doc` if present).
 * - iOS / Android / standalone PWA: triggers native Share Sheet (Save to Files, WhatsApp, AirPrint!).
 *   If iOS blocks share after async rendering (NotAllowedError), opens our 1-tap `PdfShareSheet`
 *   so the subsequent tap has fresh user activation and succeeds 100% of the time.
 * - Desktop: downloads the real `.pdf` file directly.
 */
export async function exportElementToPdf(
  rootEl: HTMLElement | null,
  options: ExportPdfOptions
): Promise<'shared' | 'downloaded' | 'sheet' | 'cancelled'> {
  if (!rootEl) {
    throw new Error('Missing printable element');
  }

  // Prefer the clean legal document sheet inside modals
  const targetEl = rootEl.querySelector<HTMLElement>('.legal-doc') || rootEl;
  const filename = sanitizeFilename(options.filename);
  const title = options.title || filename.replace(/\.pdf$/i, '');

  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
    import('html2canvas'),
    import('jspdf'),
  ]);

  const { host, avoidBreaksPx } = buildOffscreenA4Clone(targetEl);

  try {
    // Allow fonts (incl. Arabic webfonts for RTL contracts) & cloned images to settle
    if ('fonts' in document) {
      try {
        if (targetEl.getAttribute('dir') === 'rtl' || targetEl.classList.contains('legal-contract-rtl')) {
          await Promise.allSettled([
            document.fonts.load('400 14px "IBM Plex Sans Arabic"'),
            document.fonts.load('700 14px "IBM Plex Sans Arabic"'),
            document.fonts.load('700 20px "Cairo"'),
          ]);
        }
        await document.fonts.ready;
      } catch {
        // ignore font wait errors
      }
    }
    const imgs = Array.from(host.querySelectorAll('img'));
    await Promise.all(
      imgs.map(
        (img) =>
          img.complete
            ? Promise.resolve()
            : new Promise<void>((resolve) => {
                img.addEventListener('load', () => resolve(), { once: true });
                img.addEventListener('error', () => resolve(), { once: true });
                window.setTimeout(resolve, 1800);
              })
      )
    );

    const scale = 2;
    const canvas = await html2canvas(host, {
      scale,
      backgroundColor: '#ffffff',
      useCORS: true,
      allowTaint: false,
      logging: false,
      windowWidth: 794,
    });

    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });

    const pageW = pdf.internal.pageSize.getWidth(); // 210mm
    const pageH = pdf.internal.pageSize.getHeight(); // 297mm
    const marginX = 6;
    const marginY = 6;
    const printW = pageW - marginX * 2; // 198mm
    const printH = pageH - marginY * 2; // 285mm

    const pxPerMm = canvas.width / printW;
    const maxSlicePx = Math.floor(printH * pxPerMm);
    const scaledBreaks = [...new Set(avoidBreaksPx.map((p) => p * scale))]
      .filter((y) => y > 0 && y < canvas.height)
      .sort((a, b) => a - b);

    let y = 0;
    let pageIdx = 0;

    while (y < canvas.height) {
      let sliceH = Math.min(maxSlicePx, canvas.height - y);
      const naturalEnd = y + sliceH;

      // Snap page break to top of the nearest block inside bottom 28% so we never slice signatures/lines
      if (naturalEnd < canvas.height) {
        const minAccept = y + Math.floor(maxSlicePx * 0.58);
        const candidates = scaledBreaks.filter((b) => b > minAccept && b <= naturalEnd);
        if (candidates.length > 0) {
          sliceH = candidates[candidates.length - 1] - y;
        }
      }

      const sliceCanvas = document.createElement('canvas');
      sliceCanvas.width = canvas.width;
      sliceCanvas.height = Math.max(1, sliceH);
      const ctx = sliceCanvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
        ctx.drawImage(canvas, 0, y, canvas.width, sliceH, 0, 0, canvas.width, sliceH);
      }

      const imgData = sliceCanvas.toDataURL('image/jpeg', 0.92);
      const drawH = (sliceH / canvas.width) * printW;
      if (pageIdx > 0) pdf.addPage();
      pdf.addImage(imgData, 'JPEG', marginX, marginY, printW, drawH, undefined, 'FAST');

      y += sliceH;
      pageIdx += 1;
      if (pageIdx >= 20) break; // safety guard
    }

    const blob = pdf.output('blob');
    const url = URL.createObjectURL(blob);
    const file = new File([blob], filename, { type: 'application/pdf' });

    if (isMobileOrStandalonePwa()) {
      const canShareFiles =
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] });

      if (canShareFiles) {
        try {
          await navigator.share({ files: [file], title });
          window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
          return 'shared';
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') {
            window.setTimeout(() => URL.revokeObjectURL(url), 5_000);
            return 'cancelled';
          }
          // iOS transient user-activation expired during canvas render — show 1-tap share sheet!
          window.dispatchEvent(
            new CustomEvent<PdfReadyDetail>('mh-pdf-ready', {
              detail: { file, url, filename, title },
            })
          );
          return 'sheet';
        }
      }

      // Browser without file share: open crisp 1-tap sheet to view/save/print
      window.dispatchEvent(
        new CustomEvent<PdfReadyDetail>('mh-pdf-ready', {
          detail: { file, url, filename, title },
        })
      );
      return 'sheet';
    }

    triggerDownload(url, filename);
    return 'downloaded';
  } finally {
    host.remove();
  }
}
