import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, Loader2, Trash2, X } from 'lucide-react';

export type ToastKind = 'loading' | 'ok' | 'err' | 'info';
export type ToastVariant = 'default' | 'delete' | 'save' | 'create' | 'update' | 'sync';

export interface ToastItem {
  id: string;
  kind: ToastKind;
  variant: ToastVariant;
  text: string;
  subtext?: string;
  durationMs: number;
  exiting: boolean;
  seq: number;
}

export interface ToastShowOptions {
  id?: string;
  subtext?: string;
  variant?: ToastVariant;
  durationMs?: number;
}

export interface ToastApi {
  show: (kind: ToastKind, text: string, options?: ToastShowOptions) => string;
  loading: (text: string, options?: ToastShowOptions) => string;
  ok: (text: string, options?: ToastShowOptions) => string;
  err: (text: string, options?: ToastShowOptions) => string;
  info: (text: string, options?: ToastShowOptions) => string;
  update: (id: string, kind: ToastKind, text: string, options?: ToastShowOptions) => void;
  dismiss: (id: string) => void;
  notify: (kind: 'ok' | 'err', text: string) => void;
  track: <T>(
    messages: {
      loading: string;
      ok: string | ((val: T) => string);
      err?: string | ((err: unknown) => string);
      variant?: ToastVariant;
    },
    run: () => Promise<T>
  ) => Promise<T>;
}

const DEFAULT_DURATIONS: Record<ToastKind, number> = {
  loading: 0,
  ok: 3200,
  err: 5000,
  info: 3600,
};

const MAX_VISIBLE = 4;

const ToastContext = createContext<ToastApi | null>(null);

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [items, setItems] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<string, number>>(new Map());
  const idCounterRef = useRef(0);

  const clearTimer = useCallback((id: string) => {
    const existing = timersRef.current.get(id);
    if (existing !== undefined) {
      window.clearTimeout(existing);
      timersRef.current.delete(id);
    }
  }, []);

  const dismiss = useCallback(
    (id: string) => {
      clearTimer(id);
      setItems((prev) => prev.map((item) => (item.id === id ? { ...item, exiting: true } : item)));
      const removeTimer = window.setTimeout(() => {
        timersRef.current.delete(id);
        setItems((prev) => prev.filter((item) => item.id !== id));
      }, 260);
      timersRef.current.set(id, removeTimer);
    },
    [clearTimer]
  );

  const scheduleAutoDismiss = useCallback(
    (id: string, durationMs: number) => {
      clearTimer(id);
      if (durationMs > 0) {
        const timer = window.setTimeout(() => dismiss(id), durationMs);
        timersRef.current.set(id, timer);
      }
    },
    [clearTimer, dismiss]
  );

  const show = useCallback(
    (kind: ToastKind, text: string, options?: ToastShowOptions): string => {
      const id = options?.id || `mh_toast_${++idCounterRef.current}`;
      const durationMs = options?.durationMs ?? DEFAULT_DURATIONS[kind];
      const variant = options?.variant ?? 'default';

      setItems((prev) => {
        const existingIdx = prev.findIndex((t) => t.id === id);
        if (existingIdx >= 0) {
          const next = [...prev];
          const cur = next[existingIdx];
          next[existingIdx] = {
            ...cur,
            kind,
            variant: options?.variant ?? cur.variant,
            text,
            subtext: options?.subtext,
            durationMs,
            exiting: false,
            seq: cur.seq + 1,
          };
          return next;
        }
        const created: ToastItem = {
          id,
          kind,
          variant,
          text,
          subtext: options?.subtext,
          durationMs,
          exiting: false,
          seq: 1,
        };
        const merged = [...prev, created];
        return merged.length > MAX_VISIBLE ? merged.slice(merged.length - MAX_VISIBLE) : merged;
      });

      scheduleAutoDismiss(id, durationMs);
      return id;
    },
    [scheduleAutoDismiss]
  );

  const update = useCallback(
    (id: string, kind: ToastKind, text: string, options?: ToastShowOptions) => {
      show(kind, text, { ...options, id });
    },
    [show]
  );

  const loading = useCallback(
    (text: string, options?: ToastShowOptions) => show('loading', text, options),
    [show]
  );
  const ok = useCallback(
    (text: string, options?: ToastShowOptions) => show('ok', text, options),
    [show]
  );
  const err = useCallback(
    (text: string, options?: ToastShowOptions) => show('err', text, options),
    [show]
  );
  const info = useCallback(
    (text: string, options?: ToastShowOptions) => show('info', text, options),
    [show]
  );
  const notify = useCallback(
    (kind: 'ok' | 'err', text: string) => {
      show(kind, text);
    },
    [show]
  );

  const track = useCallback(
    async <T,>(
      messages: {
        loading: string;
        ok: string | ((val: T) => string);
        err?: string | ((e: unknown) => string);
        variant?: ToastVariant;
      },
      run: () => Promise<T>
    ): Promise<T> => {
      const id = show('loading', messages.loading, { variant: messages.variant ?? 'default' });
      try {
        const result = await run();
        const okText = typeof messages.ok === 'function' ? messages.ok(result) : messages.ok;
        update(id, 'ok', okText, { variant: messages.variant ?? 'default' });
        return result;
      } catch (error) {
        const errText =
          typeof messages.err === 'function'
            ? messages.err(error)
            : messages.err ||
              (error instanceof Error
                ? error.message
                : typeof document !== 'undefined' && document.documentElement.lang === 'ar'
                  ? 'حدث خطأ ما.'
                  : typeof document !== 'undefined' && document.documentElement.lang === 'en'
                    ? 'An error occurred.'
                    : 'Une erreur est survenue.');
        update(id, 'err', errText, { variant: messages.variant ?? 'default' });
        throw error;
      }
    },
    [show, update]
  );

  const api = useMemo<ToastApi>(
    () => ({ show, loading, ok, err, info, update, dismiss, notify, track }),
    [show, loading, ok, err, info, update, dismiss, notify, track]
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      {items.length > 0 && (
        <div className="mh-toast-stack" aria-live="polite" aria-relevant="additions text">
          {items.map((item) => {
            const isDeleteLoading = item.kind === 'loading' && item.variant === 'delete';
            return (
              <div
                key={item.id}
                role={item.kind === 'err' ? 'alert' : 'status'}
                className={`mh-toast mh-toast-${item.kind} ${item.variant === 'delete' ? 'mh-toast-delete' : ''} ${item.exiting ? 'is-exiting' : ''}`}
              >
                <span key={`${item.id}-${item.seq}`} className="mh-toast-icon" aria-hidden="true">
                  {item.kind === 'loading' ? (
                    isDeleteLoading ? (
                      <span className="mh-toast-del-spin">
                        <Loader2 size={17} className="spin" />
                        <Trash2 size={9} className="mh-toast-del-inner" />
                      </span>
                    ) : (
                      <Loader2 size={17} className="spin" />
                    )
                  ) : item.kind === 'ok' ? (
                    <CheckCircle2 size={17} strokeWidth={2.4} />
                  ) : item.kind === 'err' ? (
                    <AlertCircle size={17} strokeWidth={2.3} />
                  ) : (
                    <Info size={17} strokeWidth={2.2} />
                  )}
                </span>

                <div className="mh-toast-body">
                  <div className="mh-toast-text">{item.text}</div>
                  {item.subtext && <div className="mh-toast-subtext">{item.subtext}</div>}
                </div>

                {item.kind !== 'loading' && (
                  <button
                    type="button"
                    className="mh-toast-close"
                    onClick={() => dismiss(item.id)}
                    aria-label={
                      typeof document !== 'undefined' && document.documentElement.lang === 'ar'
                        ? 'إغلاق'
                        : typeof document !== 'undefined' && document.documentElement.lang === 'fr'
                          ? 'Fermer'
                          : 'Close'
                    }
                  >
                    <X size={14} />
                  </button>
                )}

                <span className="mh-toast-track" aria-hidden="true">
                  {item.kind === 'loading' ? (
                    <span className="mh-toast-shimmer" />
                  ) : item.durationMs > 0 ? (
                    <span
                      key={`bar-${item.id}-${item.seq}`}
                      className="mh-toast-countdown"
                      style={{ animationDuration: `${item.durationMs}ms` }}
                    />
                  ) : null}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </ToastContext.Provider>
  );
};

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used inside ToastProvider');
  }
  return ctx;
}
