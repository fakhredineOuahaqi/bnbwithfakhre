import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Eraser, PenTool, Save, Undo2 } from 'lucide-react';
import type { Language } from '../types';

interface Point {
  x: number;
  y: number;
}

interface Stroke {
  color: string;
  size: number;
  points: Point[];
}

export type SaveDraftResult = boolean | { ok: boolean; error?: string };

interface SignaturePaintPadProps {
  fr: boolean;
  language?: Language;
  initialDataUrl?: string;
  onChange: (dataUrl: string, hasInk: boolean) => void;
  onSaveDraft: (dataUrl: string) => Promise<SaveDraftResult> | SaveDraftResult;
}

const INK_COLORS = [
  { id: 'black', value: '#111827', labelFr: 'Noir', labelEn: 'Black', labelAr: 'أسود' },
  { id: 'blue', value: '#1d4ed8', labelFr: 'Bleu', labelEn: 'Blue', labelAr: 'أزرق' },
  { id: 'menzil', value: '#be123c', labelFr: 'Bordeaux', labelEn: 'Crimson', labelAr: 'عنّابي' },
];

const BRUSH_SIZES = [
  { id: 'thin', value: 2, dot: 5, labelFr: 'Fin', labelEn: 'Fine', labelAr: 'رفيع' },
  { id: 'mid', value: 3.2, dot: 8, labelFr: 'Normal', labelEn: 'Medium', labelAr: 'متوسط' },
  { id: 'bold', value: 5, dot: 11, labelFr: 'Épais', labelEn: 'Bold', labelAr: 'عريض' },
];

export const SignaturePaintPad: React.FC<SignaturePaintPadProps> = ({
  fr,
  language,
  initialDataUrl = '',
  onChange,
  onSaveDraft,
}) => {
  const ar = language === 'ar';
  const t = (frText: string, enText: string, arText: string) => (ar ? arText : fr ? frText : enText);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const strokesRef = useRef<Stroke[]>([]);
  const baseImageRef = useRef<HTMLImageElement | null>(null);
  const activeStrokeRef = useRef<Stroke | null>(null);
  const drawingRef = useRef(false);
  const cssSizeRef = useRef<{ w: number; h: number }>({ w: 560, h: 210 });

  const [color, setColor] = useState('#111827');
  const [size, setSize] = useState(3.2);
  const [hasInk, setHasInk] = useState(Boolean(initialDataUrl));
  const [canUndo, setCanUndo] = useState(false);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>(
    initialDataUrl ? 'saved' : 'idle'
  );
  const [saveError, setSaveError] = useState<string>('');
  const saveTimerRef = useRef<number | null>(null);
  const saveSeqRef = useRef(0);

  const renderAll = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { w, h } = cssSizeRef.current;
    ctx.clearRect(0, 0, w, h);

    if (baseImageRef.current && baseImageRef.current.complete && baseImageRef.current.naturalWidth > 0) {
      ctx.drawImage(baseImageRef.current, 0, 0, w, h);
    }

    for (const s of strokesRef.current) {
      drawStroke(ctx, s);
    }
    if (activeStrokeRef.current) {
      drawStroke(ctx, activeStrokeRef.current);
    }
  };

  const drawStroke = (ctx: CanvasRenderingContext2D, stroke: Stroke) => {
    const pts = stroke.points;
    if (pts.length === 0) return;
    ctx.save();
    ctx.strokeStyle = stroke.color;
    ctx.fillStyle = stroke.color;
    ctx.lineWidth = stroke.size;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (pts.length === 1) {
      ctx.beginPath();
      ctx.arc(pts[0].x, pts[0].y, stroke.size / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length - 1; i++) {
      const midX = (pts[i].x + pts[i + 1].x) / 2;
      const midY = (pts[i].y + pts[i + 1].y) / 2;
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last.x, last.y);
    ctx.stroke();
    ctx.restore();
  };

  const exportWhiteBgPng = (): string => {
    const canvas = canvasRef.current;
    if (!canvas) return '';
    const { w, h } = cssSizeRef.current;
    const out = document.createElement('canvas');
    // Save crisp 2x resolution PNG with pure white background
    const scale = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    out.width = Math.max(1, Math.round(w * scale));
    out.height = Math.max(1, Math.round(h * scale));
    const octx = out.getContext('2d');
    if (!octx) return canvas.toDataURL('image/png');
    octx.fillStyle = '#ffffff';
    octx.fillRect(0, 0, out.width, out.height);
    octx.drawImage(canvas, 0, 0, out.width, out.height);
    const png = out.toDataURL('image/png');
    // Guarantee signature payload stays comfortably below the 512 KB API limit on large screens
    if (png.length > 520_000) {
      return out.toDataURL('image/jpeg', 0.88);
    }
    return png;
  };

  const triggerSave = async (dataUrl: string) => {
    const seq = ++saveSeqRef.current;
    setSaveState('saving');
    setSaveError('');
    try {
      const result = await onSaveDraft(dataUrl);
      if (seq !== saveSeqRef.current) return;
      const ok = typeof result === 'boolean' ? result : result.ok;
      if (ok) {
        setSaveState(dataUrl ? 'saved' : 'idle');
        setSaveError('');
      } else {
        setSaveState('error');
        setSaveError(
          typeof result === 'object' && result.error
            ? result.error
            : t('Erreur de sauvegarde — réessayez', 'Save failed — retry', 'تعذّر الحفظ — أعد المحاولة')
        );
      }
    } catch {
      if (seq !== saveSeqRef.current) return;
      setSaveState('error');
      setSaveError(t('Erreur de sauvegarde — réessayez', 'Save failed — retry', 'تعذّر الحفظ — أعد المحاولة'));
    }
  };

  const scheduleAutoSave = (dataUrl: string) => {
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    setSaveState('saving');
    setSaveError('');
    saveTimerRef.current = window.setTimeout(() => {
      void triggerSave(dataUrl);
    }, 900);
  };

  const syncCanvasSize = () => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const rect = wrap.getBoundingClientRect();
    const w = Math.max(240, Math.round(rect.width));
    const h = 210;
    const dpr = Math.min(3, Math.max(1, window.devicePixelRatio || 1));
    cssSizeRef.current = { w, h };
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    renderAll();
  };

  useEffect(() => {
    syncCanvasSize();
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => syncCanvasSize()) : null;
    if (ro && wrapRef.current) ro.observe(wrapRef.current);
    window.addEventListener('resize', syncCanvasSize);
    return () => {
      if (ro) ro.disconnect();
      window.removeEventListener('resize', syncCanvasSize);
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load saved signature draft onto the canvas once when provided
  useEffect(() => {
    if (!initialDataUrl || strokesRef.current.length > 0 || baseImageRef.current) return;
    const img = new Image();
    img.onload = () => {
      baseImageRef.current = img;
      setHasInk(true);
      setSaveState('saved');
      renderAll();
      onChange(initialDataUrl, true);
    };
    img.src = initialDataUrl;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialDataUrl]);

  const getPoint = (e: React.PointerEvent<HTMLCanvasElement>): Point => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = getPoint(e);
    drawingRef.current = true;
    activeStrokeRef.current = { color, size, points: [p] };
    renderAll();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !activeStrokeRef.current) return;
    e.preventDefault();
    const p = getPoint(e);
    const pts = activeStrokeRef.current.points;
    const last = pts[pts.length - 1];
    if (last && Math.hypot(p.x - last.x, p.y - last.y) < 1.2) return;
    pts.push(p);
    renderAll();
  };

  const handlePointerUp = () => {
    if (!drawingRef.current || !activeStrokeRef.current) return;
    drawingRef.current = false;
    strokesRef.current.push(activeStrokeRef.current);
    activeStrokeRef.current = null;
    setHasInk(true);
    setCanUndo(strokesRef.current.length > 0);
    renderAll();
    const png = exportWhiteBgPng();
    onChange(png, true);
    scheduleAutoSave(png);
  };

  const handleUndo = () => {
    if (strokesRef.current.length === 0) return;
    strokesRef.current.pop();
    const stillHasInk = strokesRef.current.length > 0 || Boolean(baseImageRef.current);
    setCanUndo(strokesRef.current.length > 0);
    setHasInk(stillHasInk);
    renderAll();
    if (stillHasInk) {
      const png = exportWhiteBgPng();
      onChange(png, true);
      scheduleAutoSave(png);
    } else {
      onChange('', false);
      scheduleAutoSave('');
    }
  };

  const handleClear = () => {
    strokesRef.current = [];
    activeStrokeRef.current = null;
    baseImageRef.current = null;
    setCanUndo(false);
    setHasInk(false);
    renderAll();
    onChange('', false);
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    void triggerSave('');
  };

  const handleManualSave = () => {
    if (!hasInk) return;
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    const png = exportWhiteBgPng();
    onChange(png, true);
    void triggerSave(png);
  };

  return (
    <div className="sig-paint-box">
      {/* Paint Toolbar */}
      <div className="sig-paint-toolbar">
        <div className="sig-paint-group" role="group" aria-label={t('Couleur du stylo', 'Pen color', 'لون القلم')}>
          {INK_COLORS.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`sig-paint-swatch ${color === c.value ? 'active' : ''}`}
              title={t(c.labelFr, c.labelEn, c.labelAr)}
              aria-label={t(c.labelFr, c.labelEn, c.labelAr)}
              style={{ background: c.value }}
              onClick={() => setColor(c.value)}
            />
          ))}
        </div>

        <div className="sig-paint-divider" />

        <div className="sig-paint-group" role="group" aria-label={t('Épaisseur', 'Brush width', 'سمك الخط')}>
          {BRUSH_SIZES.map((b) => (
            <button
              key={b.id}
              type="button"
              className={`sig-paint-size ${size === b.value ? 'active' : ''}`}
              title={t(b.labelFr, b.labelEn, b.labelAr)}
              aria-label={t(b.labelFr, b.labelEn, b.labelAr)}
              onClick={() => setSize(b.value)}
            >
              <span
                style={{
                  width: b.dot,
                  height: b.dot,
                  borderRadius: 999,
                  background: color,
                  display: 'block',
                }}
              />
            </button>
          ))}
        </div>

        <div className="sig-paint-actions">
          <button
            type="button"
            className="sig-paint-tool-btn"
            disabled={!canUndo}
            onClick={handleUndo}
            title={t('Annuler', 'Undo', 'تراجع')}
          >
            <Undo2 size={14} />
            <span>{t('Annuler', 'Undo', 'تراجع')}</span>
          </button>
          <button
            type="button"
            className="sig-paint-tool-btn danger"
            disabled={!hasInk}
            onClick={handleClear}
            title={t('Effacer', 'Clear', 'مسح')}
          >
            <Eraser size={14} />
            <span>{t('Effacer', 'Clear', 'مسح')}</span>
          </button>
        </div>
      </div>

      {/* White Paper Canvas */}
      <div ref={wrapRef} className="sig-paint-canvas-wrap">
        <div className="sig-paint-baseline" aria-hidden="true">
          <span className="sig-paint-x">✕</span>
          <span className="sig-paint-line" />
        </div>
        {!hasInk && (
          <div className="sig-paint-placeholder" aria-hidden="true">
            <PenTool size={18} />
            <span>{t('Dessinez votre signature ici', 'Draw your signature here', 'ارسم توقيعك هنا')}</span>
          </div>
        )}
        <canvas
          ref={canvasRef}
          className="sig-paint-canvas"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onPointerLeave={handlePointerUp}
        />
      </div>

      {/* Footer Save Status + Explicit Save Button */}
      <div className="sig-paint-footer">
        <span className={`sig-paint-status ${saveState}`}>
          {saveState === 'saving' ? (
            t('Sauvegarde en cours...', 'Saving...', 'جارٍ الحفظ...')
          ) : saveState === 'saved' && hasInk ? (
            <>
              <CheckCircle2 size={14} />
              <span>{t('Signature enregistrée', 'Signature saved', 'تم حفظ التوقيع')}</span>
            </>
          ) : saveState === 'error' ? (
            saveError || t('Erreur de sauvegarde — réessayez', 'Save failed — retry', 'تعذّر الحفظ — أعد المحاولة')
          ) : (
            t('Sauvegarde automatique activée', 'Auto-save enabled', 'الحفظ التلقائي مفعّل')
          )}
        </span>

        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={!hasInk || saveState === 'saving'}
          onClick={handleManualSave}
        >
          <Save size={13} />
          <span>{t('Sauvegarder', 'Save', 'حفظ')}</span>
        </button>
      </div>
    </div>
  );
};
