import React from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';

interface LoadMoreBarProps {
  shown: number;
  total: number;
  step?: number;
  fr: boolean;
  standalone?: boolean;
  onMore: () => void;
  onReset?: () => void;
}

export const LoadMoreBar: React.FC<LoadMoreBarProps> = ({
  shown,
  total,
  step = 10,
  fr,
  standalone = false,
  onMore,
  onReset,
}) => {
  if (total <= step) return null;
  const clampedShown = Math.min(shown, total);
  const remaining = Math.max(0, total - clampedShown);
  const nextBatch = Math.min(step, remaining);
  const pct = total > 0 ? Math.min(100, Math.round((clampedShown / total) * 100)) : 100;

  return (
    <div className={`mh-load-more ${standalone ? 'standalone' : ''}`}>
      <div className="mh-load-more-meta">
        <span>
          {fr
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
            <span>{fr ? `Afficher plus (+${nextBatch})` : `Load more (+${nextBatch})`}</span>
          </button>
        ) : onReset ? (
          <button type="button" className="mh-load-more-reset" onClick={onReset}>
            <ChevronUp size={13} />
            <span>{fr ? `Réduire à ${step}` : `Show first ${step}`}</span>
          </button>
        ) : null}
      </div>
    </div>
  );
};
