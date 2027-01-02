import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Ban, ShieldCheck, Trash2, X } from 'lucide-react';
import {
  ConfirmContext,
  type ConfirmFn,
  type ConfirmOptions,
  type ConfirmTone,
} from '../context/confirmContext';

interface PendingConfirm {
  options: ConfirmOptions;
  resolve: (value: boolean) => void;
}

function renderToneIcon(tone: ConfirmTone, title: string) {
  const lower = title.toLowerCase();
  if (tone === 'danger' && (lower.includes('supprim') || lower.includes('delete') || lower.includes('حذف'))) {
    return <Trash2 size={22} strokeWidth={2.2} />;
  }
  if (tone === 'danger' && (lower.includes('annul') || lower.includes('cancel') || lower.includes('إلغاء'))) {
    return <Ban size={22} strokeWidth={2.2} />;
  }
  if (tone === 'success') {
    return <ShieldCheck size={22} strokeWidth={2.2} />;
  }
  return <AlertTriangle size={22} strokeWidth={2.2} />;
}

export const ConfirmProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [pending, setPending] = useState<PendingConfirm | null>(null);
  const resolveRef = useRef<((value: boolean) => void) | null>(null);

  const settle = useCallback((value: boolean) => {
    const fn = resolveRef.current;
    resolveRef.current = null;
    setPending(null);
    fn?.(value);
  }, []);

  const confirm = useCallback<ConfirmFn>((options) => {
    // If another confirm was somehow open, resolve it as cancelled first.
    if (resolveRef.current) {
      resolveRef.current(false);
    }
    return new Promise<boolean>((resolve) => {
      resolveRef.current = resolve;
      setPending({ options, resolve });
    });
  }, []);

  useEffect(() => {
    if (!pending) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        settle(false);
      }
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [pending, settle]);

  const tone: ConfirmTone = pending?.options.tone ?? 'warning';

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {pending && (
        <div
          className="mh-confirm-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="mh-confirm-title"
          onClick={() => settle(false)}
        >
          <div
            className={`mh-confirm-card tone-${tone}`}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="mh-confirm-close"
              onClick={() => settle(false)}
              aria-label={
                typeof document !== 'undefined' && document.documentElement.lang === 'ar'
                  ? 'إغلاق'
                  : typeof document !== 'undefined' && document.documentElement.lang === 'fr'
                    ? 'Fermer'
                    : 'Close'
              }
            >
              <X size={16} />
            </button>

            <div className="mh-confirm-head">
              <span className={`mh-confirm-icon tone-${tone}`}>
                {renderToneIcon(tone, pending.options.title)}
              </span>
              <div style={{ minWidth: 0, flex: 1 }}>
                {pending.options.badge && (
                  <span className={`mh-confirm-badge tone-${tone}`}>
                    {pending.options.badge}
                  </span>
                )}
                <h3 id="mh-confirm-title" className="mh-confirm-title">
                  {pending.options.title}
                </h3>
              </div>
            </div>

            {pending.options.description && (
              <p className="mh-confirm-desc">{pending.options.description}</p>
            )}

            {pending.options.compareRows && pending.options.compareRows.length > 0 && (
              <div className="mh-confirm-compare">
                {pending.options.compareRows.map((row, idx) => (
                  <div
                    key={`${row.label}-${idx}`}
                    className={`mh-confirm-compare-cell ${row.highlight || 'normal'}`}
                  >
                    <span className="mh-confirm-compare-label">{row.label}</span>
                    <strong className="mh-confirm-compare-value">{row.value || '—'}</strong>
                    {row.sub && <span className="mh-confirm-compare-sub mono">{row.sub}</span>}
                  </div>
                ))}
              </div>
            )}

            {pending.options.note && (
              <div className={`mh-confirm-note tone-${tone}`}>
                {pending.options.note}
              </div>
            )}

            <div className="mh-confirm-actions">
              <button
                type="button"
                className="mh-confirm-btn cancel"
                onClick={() => settle(false)}
              >
                {pending.options.cancelLabel ||
                  (typeof document !== 'undefined' && document.documentElement.lang === 'ar'
                    ? 'إلغاء'
                    : typeof document !== 'undefined' && document.documentElement.lang === 'en'
                      ? 'Cancel'
                      : 'Annuler')}
              </button>
              <button
                type="button"
                className={`mh-confirm-btn confirm tone-${tone}`}
                onClick={() => settle(true)}
                autoFocus
              >
                {pending.options.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
};
