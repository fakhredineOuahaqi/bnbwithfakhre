import React, { useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  ExternalLink,
  Lock,
  MapPin,
  MessageCircle,
  Navigation,
  Phone,
  Sparkles,
  UtensilsCrossed,
} from 'lucide-react';
import type { Language, MarrakechRestaurant } from '../types';
import { resolvePropertyImage } from '../utils/propertyAssets';

interface MarrakechMapShowcaseProps {
  restaurants: MarrakechRestaurant[];
  language: Language;
  embedded?: boolean;
  hostPhone?: string;
  onUnlockClick?: () => void;
  onShareClick?: (restaurant: MarrakechRestaurant) => void;
}

function safeExternalUrl(raw?: string): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export const MarrakechMapShowcase: React.FC<MarrakechMapShowcaseProps> = ({
  restaurants,
  language,
  embedded = false,
  hostPhone = '+212 6 61 42 88 15',
  onUnlockClick,
  onShareClick,
}) => {
  const fr = language === 'fr';
  const [selectedId, setSelectedId] = useState<string>(restaurants[0]?.id ?? '');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const selected =
    restaurants.find((r) => r.id === selectedId) ?? restaurants[0] ?? null;

  if (!selected) return null;

  const isUnlocked = selected.locationUnlocked !== false;
  const mapsUrl = isUnlocked ? safeExternalUrl(selected.googleMapsUrl) : null;
  const imgSrc = resolvePropertyImage(selected.imageUrl) || selected.imageUrl;

  const handleCopyLocation = async (rest: MarrakechRestaurant) => {
    const text = [
      `${rest.name} — ${rest.neighborhood}, Marrakech`,
      rest.address,
      rest.googleMapsUrl,
    ]
      .filter(Boolean)
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(rest.id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleWhatsAppTable = (rest: MarrakechRestaurant) => {
    const digits = hostPhone.replace(/[^0-9]/g, '');
    const msg = fr
      ? `Bonjour, je souhaite réserver une table à « ${rest.name} » (${rest.neighborhood}) et recevoir la localisation exacte.`
      : `Hi! I would like to reserve a table at "${rest.name}" (${rest.neighborhood}) and get the exact location pin.`;
    window.open(
      `https://wa.me/${digits}?text=${encodeURIComponent(msg)}`,
      '_blank',
      'noopener,noreferrer'
    );
  };

  return (
    <div className={embedded ? 'mk-dining-band embedded' : ''}>
      <div className="mk-dining-grid">
        {/* Stylized Interactive Marrakech Neighborhood Pin Map */}
        <div
          className="mk-map-canvas"
          role="region"
          aria-label={fr ? 'Carte des restaurants à Marrakech' : 'Marrakech restaurant map'}
        >
          <svg
            className="mk-map-svg"
            viewBox="0 0 800 500"
            preserveAspectRatio="xMidYMid slice"
            aria-hidden="true"
          >
            {/* Warm contour arcs inspired by Marrakech ramparts, Palmeraie & Atlas foothill roads */}
            <defs>
              <radialGradient id="mkMedinaGlow" cx="50%" cy="50%" r="48%">
                <stop offset="0%" stopColor="rgba(255,56,92,0.18)" />
                <stop offset="100%" stopColor="rgba(255,56,92,0)" />
              </radialGradient>
            </defs>
            <rect width="800" height="500" fill="url(#mkMedinaGlow)" />
            {/* Major Marrakech avenues (stylized) */}
            <path
              d="M -20 310 Q 190 250, 390 265 T 820 190"
              fill="none"
              stroke="rgba(249,245,239,0.12)"
              strokeWidth="2.5"
            />
            <path
              d="M 110 -10 Q 250 180, 360 280 T 620 510"
              fill="none"
              stroke="rgba(249,245,239,0.10)"
              strokeWidth="2"
            />
            <path
              d="M 410 40 C 510 120, 620 180, 770 155"
              fill="none"
              stroke="rgba(201,138,46,0.18)"
              strokeWidth="2"
              strokeDasharray="6 7"
            />
            <path
              d="M 155 390 Q 320 340, 440 270"
              fill="none"
              stroke="rgba(255,56,92,0.22)"
              strokeWidth="2"
              strokeDasharray="5 6"
            />
            {/* Historic Medina Rampart Polygon */}
            <path
              d="M 335 165 L 445 140 L 535 200 L 520 310 L 420 340 L 325 275 Z"
              fill="rgba(255,56,92,0.06)"
              stroke="rgba(255,255,255,0.16)"
              strokeWidth="1.5"
              strokeDasharray="4 4"
            />
            {/* Topographic Atlas rings */}
            <ellipse
              cx="630"
              cy="440"
              rx="220"
              ry="95"
              fill="none"
              stroke="rgba(201,138,46,0.12)"
              strokeWidth="1.4"
            />
            <ellipse
              cx="630"
              cy="440"
              rx="155"
              ry="65"
              fill="none"
              stroke="rgba(201,138,46,0.16)"
              strokeWidth="1.2"
            />
          </svg>

          <div className="mk-map-badge">
            <Navigation size={13} color="#FF385C" />
            <span>
              {fr ? 'Carte des adresses · Marrakech' : 'Curated Pin Map · Marrakech'}
            </span>
          </div>

          <span className="mk-map-label" style={{ top: '20%', left: '22%' }}>
            Guéliz
          </span>
          <span className="mk-map-label" style={{ top: '34%', left: '49%' }}>
            Médina
          </span>
          <span className="mk-map-label" style={{ top: '16%', left: '72%' }}>
            Palmeraie
          </span>
          <span className="mk-map-label" style={{ top: '70%', left: '34%' }}>
            Hivernage
          </span>
          <span className="mk-map-label" style={{ top: '87%', left: '16%' }}>
            Route d’Agafay
          </span>

          {restaurants.map((rest) => {
            const active = rest.id === selected.id;
            const locked = rest.locationUnlocked === false;
            return (
              <button
                key={rest.id}
                type="button"
                className={`mk-map-pin ${active ? 'active' : ''} ${locked ? 'locked' : ''}`}
                style={{ left: `${rest.pinX}%`, top: `${rest.pinY}%` }}
                onClick={() => setSelectedId(rest.id)}
              >
                {locked ? <Lock size={11} /> : <span className="mk-pin-pulse" />}
                <span className="mk-pin-text">{rest.name}</span>
              </button>
            );
          })}
        </div>

        {/* Selected Restaurant Spotlight Card */}
        <article className="mk-spot-card">
          <div className="mk-spot-media">
            <img src={imgSrc} alt={selected.name} loading="lazy" />
            <div className="mk-exp-badges">
              <span className="mk-glass-chip">
                <UtensilsCrossed size={11} />
                <span>{selected.cuisine}</span>
              </span>
              <span className="mk-glass-chip light">
                {selected.priceTier} · {selected.neighborhood}
              </span>
            </div>
          </div>

          <div className="mk-spot-body">
            <div>
              <h3>{selected.name}</h3>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  flexWrap: 'wrap',
                  fontSize: 12.5,
                  opacity: 0.78,
                  marginTop: 5,
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <Clock size={13} />
                  {selected.hours}
                </span>
                {isUnlocked && selected.phone && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <Phone size={13} />
                    {selected.phone}
                  </span>
                )}
              </div>
            </div>

            <div className="mk-spot-tip">
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 11,
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  letterSpacing: '0.08em',
                  color: '#FF385C',
                  marginBottom: 4,
                }}
              >
                <Sparkles size={12} />
                <span>{fr ? 'Conseil MarrakechHost' : 'MarrakechHost Insider Tip'}</span>
              </div>
              {fr ? selected.tipFr : selected.tipEn}
            </div>

            {selected.signatureDishes.length > 0 && (
              <div className="mk-dish-row">
                {selected.signatureDishes.map((dish) => (
                  <span key={dish} className="mk-dish-chip">
                    {dish}
                  </span>
                ))}
              </div>
            )}

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 7,
                fontSize: 12.5,
                opacity: 0.85,
              }}
            >
              {isUnlocked ? (
                <>
                  <MapPin size={14} color="#FF385C" />
                  <span>{selected.address}</span>
                </>
              ) : (
                <>
                  <Lock size={14} color="#c98a2e" />
                  <span>
                    {fr
                      ? 'Pin GPS exact débloqué dès votre réservation dans l’app.'
                      : 'Exact GPS pin unlocked once you reserve inside the app.'}
                  </span>
                </>
              )}
            </div>

            <div className="mk-spot-actions">
              {isUnlocked && mapsUrl ? (
                <>
                  <a
                    href={mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-hero-primary"
                    style={{
                      padding: '10px 16px',
                      fontSize: 13,
                      borderRadius: 999,
                      textDecoration: 'none',
                    }}
                  >
                    <MapPin size={14} />
                    <span>{fr ? 'Ouvrir Google Maps' : 'Open Google Maps'}</span>
                    <ExternalLink size={13} />
                  </a>
                  <button
                    type="button"
                    className="btn-hero-secondary"
                    style={{
                      padding: '10px 14px',
                      fontSize: 13,
                      borderRadius: 999,
                      background: embedded ? undefined : 'rgba(255,255,255,0.08)',
                      color: embedded ? undefined : '#fff',
                      borderColor: embedded ? undefined : 'rgba(255,255,255,0.2)',
                    }}
                    onClick={() => void handleCopyLocation(selected)}
                  >
                    {copiedId === selected.id ? <Check size={14} /> : <Copy size={14} />}
                    <span>{copiedId === selected.id ? (fr ? 'Copié' : 'Copied') : fr ? 'Copier' : 'Copy'}</span>
                  </button>
                </>
              ) : onUnlockClick ? (
                <button
                  type="button"
                  className="btn-hero-primary"
                  style={{ padding: '10px 16px', fontSize: 13, borderRadius: 999 }}
                  onClick={onUnlockClick}
                >
                  <Lock size={14} />
                  <span>
                    {fr ? 'Réserver pour débloquer le pin' : 'Reserve to unlock GPS pin'}
                  </span>
                </button>
              ) : null}

              <button
                type="button"
                className="btn-hero-secondary"
                style={{
                  padding: '10px 14px',
                  fontSize: 13,
                  borderRadius: 999,
                  background: embedded ? undefined : 'rgba(37,211,102,0.16)',
                  color: embedded ? undefined : '#86efac',
                  borderColor: embedded ? undefined : 'rgba(37,211,102,0.3)',
                }}
                onClick={() =>
                  onShareClick ? onShareClick(selected) : handleWhatsAppTable(selected)
                }
              >
                <MessageCircle size={14} />
                <span>
                  {onShareClick
                    ? fr
                      ? 'Envoyer à un client'
                      : 'Send to Guest'
                    : fr
                      ? 'Réserver via WhatsApp'
                      : 'Book via WhatsApp'}
                </span>
              </button>
            </div>
          </div>
        </article>
      </div>

      {/* Compact selector strip underneath */}
      <div className="mk-rest-strip">
        {restaurants.map((rest) => {
          const thumb = resolvePropertyImage(rest.imageUrl) || rest.imageUrl;
          return (
            <button
              key={rest.id}
              type="button"
              className={`mk-rest-mini ${rest.id === selected.id ? 'active' : ''}`}
              onClick={() => setSelectedId(rest.id)}
            >
              <img src={thumb} alt={rest.name} loading="lazy" />
              <div style={{ minWidth: 0, flex: 1 }}>
                <strong style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {rest.name}
                </strong>
                <small>
                  {rest.neighborhood} · {rest.priceTier}
                </small>
              </div>
              {rest.locationUnlocked === false ? (
                <Lock size={13} color="#c98a2e" />
              ) : (
                <MapPin size={13} color="#FF385C" />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};
