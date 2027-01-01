/**
 * Normalizes decimal input strings across iOS/Android locales where the
 * decimal keyboard key is `,` (French/European) or `٫` (Arabic) instead of `.`.
 */
export function sanitizeDecimalInput(raw: string, maxDecimals = 4): string {
  const normalized = raw
    .replace(/[\u066B\u066C,]/g, '.')
    .replace(/[\s\u00A0\u202F]/g, '')
    .replace(/[^\d.]/g, '');

  if (!normalized) return '';

  const firstDot = normalized.indexOf('.');
  if (firstDot === -1) return normalized;

  const intPart = normalized.slice(0, firstDot) || '0';
  const fracPart = normalized
    .slice(firstDot + 1)
    .replace(/\./g, '')
    .slice(0, Math.max(0, maxDecimals));

  return maxDecimals <= 0 ? intPart : `${intPart}.${fracPart}`;
}

export function parseDecimalInput(raw: string): number {
  const clean = sanitizeDecimalInput(raw, 6);
  if (!clean || clean === '.') return NaN;
  const n = Number(clean);
  return Number.isFinite(n) ? n : NaN;
}
