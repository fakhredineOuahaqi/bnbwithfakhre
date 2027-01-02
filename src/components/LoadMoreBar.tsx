import React from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';

import type { Language } from '../types';

interface LoadMoreBarProps {
  shown: number;
  total: number;
  step?: number;
  fr: boolean;
  language?: Language;
  standalone?: boolean;
  onMore: () => void;
  onReset?: () => void;
}

export const LoadMoreBar: React.FC<LoadMoreBarProps> = ({
  shown,
  total,
  step = 10,
  fr,
  language,
  standalone = false,
  onMore,
  onReset,
}) => {
  if (total <= step) return null;
  const ar =
    language === 'ar' ||
    (!language && typeof document !== 'undefined' && document.documentElement.lang === 'ar');
  const clampedShown = Math.min(shown, total);
  const remaining = Math.max(0, total - clampedShown);
  const nextBatch = Math.min(step, remaining);
  const pct = total > 0 ? Math.min(100, Math.round((clampedShown / total) * 100)) : 100;

  return (
    <div className={`mh-load-more ${standalone ? 'standalone' : ''}`}>
      <div className="mh-load-more-meta">
        <span>
          {ar
            ? `عرض ${clampedShown} من أصل ${total}`
            : fr
              ? `${clampedShown} affiché${clampedShown > 1 ? 's' : ''} sur ${total}`
              : `Showing ${clampedShown} of ${total}`}
        </span>
        <div className="mh-load-more-track" aria-hidden="true">
          <div className="mh-load-more-fill" style={{ width: `${pct}%` }} />
        </div>
      </div>
      <div className="mh-load-more-actions">
        {remaining > 0 ? (
          <button type="button" className="mh-load-more-btn" onClick={onMore}>
            <ChevronDown size={14} />
            <span>
              {ar
                ? `عرض المزيد (+${nextBatch})`
                : fr
                  ? `Afficher plus (+${nextBatch})`
                  : `Load more (+${nextBatch})`}
            </span>
          </button>
        ) : onReset ? (
          <button type="button" className="mh-load-more-reset" onClick={onReset}>
            <ChevronUp size={13} />
            <span>
              {ar
                ? `عرض أول ${step}`
                : fr
                  ? `Réduire à ${step}`
                  : `Show first ${step}`}
            </span>
          </button>
        ) : null}
      </div>
    </div>
  );
};
