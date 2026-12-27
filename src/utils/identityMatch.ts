import type { ClientContract } from '../types';

export type IdentityMatchStatus = 'match' | 'partial' | 'mismatch' | 'unknown';

export interface IdentityComparison {
  typedName: string;
  verifiedName: string;
  nameStatus: IdentityMatchStatus;
  typedDob: string;
  verifiedDob: string;
  dobStatus: IdentityMatchStatus;
  hasMismatch: boolean;
  hasPartial: boolean;
}

function stripDiacritics(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeName(input: string): string[] {
  const cleaned = stripDiacritics(input);
  if (!cleaned) return [];
  return cleaned.split(' ').filter((t) => t.length > 0);
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[n];
}

function tokenSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const maxLen = Math.max(a.length, b.length);
  return (maxLen - levenshtein(a, b)) / maxLen;
}

export function normalizeDateIso(raw?: string | null): string {
  const s = (raw || '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const slashYmd = /^(\d{4})[/.](\d{1,2})[/.](\d{1,2})$/.exec(s);
  if (slashYmd) {
    return `${slashYmd[1]}-${slashYmd[2].padStart(2, '0')}-${slashYmd[3].padStart(2, '0')}`;
  }
  const dmy = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(s);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  return '';
}

function compareNames(typedName: string, verifiedName: string): IdentityMatchStatus {
  const aTokens = tokenizeName(typedName);
  const bTokens = tokenizeName(verifiedName);
  if (aTokens.length === 0 || bTokens.length === 0) return 'unknown';

  const aSorted = [...aTokens].sort().join(' ');
  const bSorted = [...bTokens].sort().join(' ');
  if (aSorted === bSorted) return 'match';

  // Ignore common short Moroccan/French particles (e.g. "ait", "ben", "el", "al") when checking if every typed token has a close OCR match
  const PARTICLES = new Set(['ait', 'ben', 'bint', 'el', 'al', 'de', 'du', 'la', 'le']);
  const coreA = aTokens.filter((t) => !PARTICLES.has(t));
  const coreB = bTokens.filter((t) => !PARTICLES.has(t));
  const effectiveA = coreA.length > 0 ? coreA : aTokens;
  const effectiveB = coreB.length > 0 ? coreB : bTokens;

  if ([...effectiveA].sort().join(' ') === [...effectiveB].sort().join(' ')) {
    return 'partial';
  }

  // Every meaningful typed token must closely match at least one token on the ID (and check no completely foreign surname!)
  const bestScoresA = effectiveA.map((ta) => Math.max(...effectiveB.map((tb) => tokenSimilarity(ta, tb))));
  const minScoreA = Math.min(...bestScoresA);
  const avgScoreA = bestScoresA.reduce((acc, s) => acc + s, 0) / bestScoresA.length;

  // Also check concatenated equality (e.g., "AITOUAHAQI" vs "AIT OUAHAQI")
  if (effectiveA.join('') === effectiveB.join('') || [...effectiveA].sort().join('') === [...effectiveB].sort().join('')) {
    return 'partial';
  }

  if (minScoreA < 0.55 || avgScoreA < 0.72) {
    return 'mismatch';
  }
  return 'partial';
}

export function getTypedGuestName(c: Pick<ClientContract, 'guestFirstName' | 'guestLastName' | 'userName'>): string {
  const fromParts = [c.guestFirstName, c.guestLastName].map((s) => (s || '').trim()).filter(Boolean).join(' ');
  return fromParts || (c.userName || '').trim();
}

export function compareContractIdentity(
  c: Pick<ClientContract, 'guestFirstName' | 'guestLastName' | 'userName' | 'kycVerifiedName' | 'guestDob' | 'kycDob'>
): IdentityComparison {
  const typedName = getTypedGuestName(c);
  const verifiedName = (c.kycVerifiedName || '').trim();
  const nameStatus = compareNames(typedName, verifiedName);

  const typedDob = normalizeDateIso(c.guestDob);
  const verifiedDob = normalizeDateIso(c.kycDob);
  const dobStatus: IdentityMatchStatus =
    !typedDob || !verifiedDob ? 'unknown' : typedDob === verifiedDob ? 'match' : 'mismatch';

  return {
    typedName,
    verifiedName,
    nameStatus,
    typedDob,
    verifiedDob,
    dobStatus,
    hasMismatch: nameStatus === 'mismatch' || dobStatus === 'mismatch',
    hasPartial: nameStatus === 'partial',
  };
}
