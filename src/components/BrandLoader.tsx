import React from 'react';
import { ShieldCheck } from 'lucide-react';
import { MenzilLogo } from './MenzilLogo';

export interface BrandLoaderProps {
  /** fullscreen = full viewport branded splash; panel = inside a portal card; skeleton = admin dashboard shimmer */
  mode?: 'fullscreen' | 'panel' | 'skeleton';
  label?: string;
  caption?: string;
  secureNote?: string;
  /** Force dark palette on dark-only auth screens (/admin/login) */
  dark?: boolean;
}

export const BrandLoader: React.FC<BrandLoaderProps> = ({
  mode = 'fullscreen',
  label,
  caption,
  secureNote,
  dark = false,
}) => {
  const docLang = typeof document !== 'undefined' ? document.documentElement.lang : 'fr';
  const defaultSkelAria = docLang === 'ar' ? 'جارٍ التحميل' : docLang === 'en' ? 'Loading' : 'Chargement';
  const defaultSkelLabel =
    docLang === 'ar'
      ? 'جارٍ تحميل لوحة التحكم...'
      : docLang === 'en'
        ? 'Loading your host console...'
        : 'Chargement de votre console hôte...';
  if (mode === 'skeleton') {
    return (
      <div className="mh-skel-wrap" role="status" aria-live="polite" aria-label={label || defaultSkelAria}>
        <div className="mh-skel-pill">
          <span className="mh-skel-dot" aria-hidden="true" />
          <span>{label || defaultSkelLabel}</span>
        </div>

        <div className="mh-skel-hero mh-shimmer-dark">
          <div className="mh-skel-line" style={{ width: '42%', height: 11, opacity: 0.5 }} />
          <div className="mh-skel-line" style={{ width: '74%', height: 24, marginTop: 12, opacity: 0.7 }} />
          <div className="mh-skel-line" style={{ width: '56%', height: 13, marginTop: 10, opacity: 0.4 }} />
          <div className="mh-skel-hero-btns">
            <div className="mh-skel-btn" style={{ width: 150, opacity: 0.75 }} />
            <div className="mh-skel-btn" style={{ width: 132, opacity: 0.35 }} />
          </div>
        </div>

        <div className="mh-skel-kpi-grid">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="mh-skel-card">
              <div className="mh-skel-line mh-shimmer" style={{ width: '55%', height: 12 }} />
              <div className="mh-skel-line mh-shimmer" style={{ width: '42%', height: 28, marginTop: 12 }} />
              <div className="mh-skel-line mh-shimmer" style={{ width: '68%', height: 11, marginTop: 12 }} />
            </div>
          ))}
        </div>

        <div className="mh-skel-card" style={{ padding: '16px 18px', gap: 14 }}>
          <div className="mh-skel-line mh-shimmer" style={{ width: '38%', height: 15 }} />
          {[0, 1, 2].map((i) => (
            <div key={i} className="mh-skel-row">
              <div className="mh-skel-avatar mh-shimmer" />
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 7, minWidth: 0 }}>
                <div className="mh-skel-line mh-shimmer" style={{ width: `${62 - i * 8}%`, height: 13 }} />
                <div className="mh-skel-line mh-shimmer" style={{ width: `${44 - i * 5}%`, height: 10 }} />
              </div>
              <div className="mh-skel-chip mh-shimmer" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  const inner = (
    <div className="mh-loader-card">
      <div className="mh-loader-emblem" aria-hidden="true">
        <span className="mh-loader-pulse" />
        <span className="mh-loader-orbit" />
        <div className="mh-loader-mark">
          <MenzilLogo showText={false} size="lg" />
        </div>
      </div>

      <div className="mh-loader-brand">MarrakechHost</div>

      {caption && <div className="mh-loader-eyebrow">{caption}</div>}

      <div className="mh-loader-track" aria-hidden="true">
        <div className="mh-loader-bar" />
      </div>

      {label && <p className="mh-loader-label">{label}</p>}

      {secureNote && (
        <div className="mh-loader-secure">
          <ShieldCheck size={13} />
          <span>{secureNote}</span>
        </div>
      )}
    </div>
  );

  if (mode === 'panel') {
    return (
      <div className="mh-loader-panel" role="status" aria-live="polite">
        {inner}
      </div>
    );
  }

  return (
    <div
      className={`mh-loader-screen ${dark ? 'mh-loader-dark' : ''}`}
      role="status"
      aria-live="polite"
    >
      <div className="mh-loader-glow mh-loader-glow-top" aria-hidden="true" />
      <div className="mh-loader-glow mh-loader-glow-bottom" aria-hidden="true" />
      {inner}
    </div>
  );
};
