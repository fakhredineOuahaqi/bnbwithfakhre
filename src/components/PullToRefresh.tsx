import React, { useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type { Language } from '../types';
import { refreshPwaApp } from '../utils/pwa';
import { tr } from '../utils/i18n';

const TRIGGER_PX = 72;
const MAX_PULL_PX = 108;

function isInsideBlockedArea(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (
    target.closest(
      'input, textarea, select, [contenteditable="true"], [role="dialog"], .modal-backdrop, .auth-modal-backdrop, .mh-ai-drawer, .mh-mobile-drawer, .mh-hm-scroll, .mh-hm-mini-grid, .mw-acc-strip'
    )
  ) {
    return true;
  }
  let node: Element | null = target;
  while (node && node !== document.body) {
    if (node.scrollTop > 0) {
      const st = window.getComputedStyle(node);
      if (st.overflowY === 'auto' || st.overflowY === 'scroll') return true;
    }
    node = node.parentElement;
  }
  return false;
}

export const PullToRefresh: React.FC<{ language: Language; disabled?: boolean }> = ({
  language,
  disabled = false,
}) => {
  const [pullPx, setPullPx] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const startYRef = useRef(0);
  const startXRef = useRef(0);
  const activeRef = useRef(false);
  const canceledRef = useRef(false);
  const pullRef = useRef(0);

  useEffect(() => {
    if (disabled) return;

    const onTouchStart = (e: TouchEvent) => {
      if (refreshing || e.touches.length !== 1) return;
      if (window.scrollY > 2) return;
      if (isInsideBlockedArea(e.target)) return;
      startYRef.current = e.touches[0].clientY;
      startXRef.current = e.touches[0].clientX;
      activeRef.current = true;
      canceledRef.current = false;
      pullRef.current = 0;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!activeRef.current || canceledRef.current || refreshing) return;
      if (window.scrollY > 2) {
        activeRef.current = false;
        pullRef.current = 0;
        setPullPx(0);
        return;
      }
      const dy = e.touches[0].clientY - startYRef.current;
      const dx = e.touches[0].clientX - startXRef.current;

      // Cancel cleanly if user is scrolling horizontally or upward
      if (dy < 0 || (Math.abs(dx) > 12 && Math.abs(dx) > dy)) {
        canceledRef.current = true;
        pullRef.current = 0;
        setPullPx(0);
        return;
      }

      if (dy > 8) {
        // Rubber-band damping so pulling feels tactile and native
        const damped = Math.min(MAX_PULL_PX, Math.round((dy - 8) * 0.52));
        pullRef.current = damped;
        setPullPx(damped);
      }
    };

    const onTouchEnd = () => {
      if (!activeRef.current) return;
      activeRef.current = false;
      const released = pullRef.current;
      pullRef.current = 0;
      if (released >= TRIGGER_PX && navigator.onLine) {
        setRefreshing(true);
        setPullPx(58);
        void refreshPwaApp().then((ok) => {
          if (!ok) {
            setRefreshing(false);
            setPullPx(0);
          }
        });
      } else {
        setPullPx(0);
      }
    };

    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onTouchEnd, { passive: true });
    return () => {
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [disabled, refreshing]);

  if (pullPx <= 0 && !refreshing) return null;

  const ready = refreshing || pullPx >= TRIGGER_PX;
  const progress = Math.min(1, pullPx / TRIGGER_PX);
  const rotateDeg = refreshing ? 0 : Math.round(progress * 260);
  const offsetY = Math.min(72, pullPx) - 18;

  return (
    <div
      className={`mh-ptr-pill ${ready ? 'ready' : ''} ${refreshing ? 'refreshing' : ''}`}
      style={{ transform: `translate(-50%, ${offsetY}px)`, opacity: Math.min(1, 0.35 + progress * 0.65) }}
      role="status"
      aria-live="polite"
    >
      <RefreshCw
        size={15}
        className={refreshing ? 'spin' : undefined}
        style={refreshing ? undefined : { transform: `rotate(${rotateDeg}deg)` }}
      />
      <span>
        {refreshing
          ? tr(language, 'Actualisation...', 'Refreshing...', 'جارٍ التحديث...')
          : ready
            ? tr(language, 'Relâchez pour actualiser', 'Release to refresh', 'أفلت للتحديث')
            : tr(language, 'Tirez pour actualiser', 'Pull to refresh', 'اسحب للتحديث')}
      </span>
    </div>
  );
};
