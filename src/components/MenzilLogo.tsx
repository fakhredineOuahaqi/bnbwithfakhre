import React from 'react';

interface MenzilLogoProps {
  variant?: 'default' | 'white';
  size?: 'sm' | 'md' | 'lg';
  showText?: boolean;
}

export const MenzilLogo: React.FC<MenzilLogoProps> = ({
  variant = 'default',
  size = 'md',
  showText = true,
}) => {
  const dim = size === 'sm' ? 28 : size === 'lg' ? 40 : 34;
  const fontSize = size === 'sm' ? 16 : size === 'lg' ? 22 : 19;
  const isWhite = variant === 'white';
  const gradId = `menzil-grad-${variant}-${size}`;

  return (
    <span
      className="menzil-logo"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: size === 'sm' ? 8 : 10,
        userSelect: 'none',
      }}
    >
      <svg
        width={dim}
        height={dim}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        style={{ flexShrink: 0, display: 'block' }}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={isWhite ? '#FFFFFF' : '#FF385C'} />
            <stop offset="100%" stopColor={isWhite ? '#FFE4E8' : '#D70466'} />
          </linearGradient>
        </defs>
        <rect
          width="64"
          height="64"
          rx="18"
          fill={isWhite ? 'rgba(255,255,255,0.18)' : `url(#${gradId})`}
          stroke={isWhite ? 'rgba(255,255,255,0.35)' : 'none'}
          strokeWidth={isWhite ? 2 : 0}
        />
        {/* Iconic Moroccan horseshoe/arch silhouette forming a clean M emblem */}
        <path
          d="M17 44V29.5C17 21.8 23.7 15.5 32 15.5C40.3 15.5 47 21.8 47 29.5V44"
          stroke="#FFFFFF"
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M25.5 44V32.5C25.5 29.1 28.4 26.5 32 26.5C35.6 26.5 38.5 29.1 38.5 32.5V44"
          stroke="#FFFFFF"
          strokeWidth="3.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="32" cy="36.5" r="2.8" fill="#FFFFFF" />
      </svg>

      {showText && (
        <span
          style={{
            fontSize,
            fontWeight: 800,
            letterSpacing: '-0.035em',
            lineHeight: 1,
            color: isWhite ? '#FFFFFF' : '#FF385C',
          }}
        >
          MarrakechHost
        </span>
      )}
    </span>
  );
};
