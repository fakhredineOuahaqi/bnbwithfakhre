import type { PropertyType } from '../src/types/index.js';
import { isValidSafeHttpsUrl, sanitizeText } from './_security.js';

export interface ImportedAirbnbListing {
  sourceUrl: string;
  roomId?: string;
  name: string;
  type: PropertyType;
  city: string;
  neighborhood: string;
  address: string;
  rooms: number | null;
  beds: number | null;
  bathrooms: number | null;
  maxGuests: number | null;
  surfaceSqm: number | null;
  nightlyRateMad: number | null;
  rating: number | null;
  reviewCount: number | null;
  amenities: string[];
  summary: string;
  notes: string;
  imageUrl: string;
  photos: string[];
}

export type AirbnbImportResult =
  | { ok: true; listing: ImportedAirbnbListing }
  | { ok: false; blocked: boolean; error: string; message: string };

const AIRBNB_HOST_REGEX =
  /^(?:[a-z0-9-]+\.)?airbnb\.(?:com|fr|co\.uk|es|ma|de|it|nl|pt|be|ch|ca|com\.au|ie|ae|sa|se|pl|jp|dk|no|fi|at|gr|mx|com\.br|com\.tr|com\.sg|co\.za|co\.in|co\.kr|co\.nz)$/i;
const ABNB_SHORT_HOST_REGEX = /^(?:www\.)?abnb\.me$/i;
const MUSCACHE_HOST_REGEX = /^a\d+\.muscache\.com$/i;

const MAX_HTML_BYTES = 2.5 * 1024 * 1024;
const MAX_REDIRECTS = 6;
const FETCH_TIMEOUT_MS = 7500;

export function normalizeAndValidateAirbnbUrl(raw: string): URL | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2000) return null;
  // Support mobile share text containing an Airbnb link (e.g. "Check this stay https://abnb.me/...")
  const embeddedMatch = trimmed.match(/https?:\/\/[^\s<>"']+/i);
  const candidate = embeddedMatch
    ? embeddedMatch[0].replace(/[),.;!?]+$/, '')
    : /^https?:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
  if (candidate.length > 1000) return null;
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  parsed.protocol = 'https:';
  if (parsed.username || parsed.password) return null;
  if (parsed.port && parsed.port !== '443') return null;

  const host = parsed.hostname.toLowerCase();
  // Explicitly reject IP literals and non-Airbnb hosts (SSRF protection)
  if (!AIRBNB_HOST_REGEX.test(host) && !ABNB_SHORT_HOST_REGEX.test(host)) {
    return null;
  }
  return parsed;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;|&#39;|&#x27;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&middot;/gi, '·')
    .replace(/&#(\d+);/g, (_, num) => {
      const code = Number(num);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff
        ? String.fromCodePoint(code)
        : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff
        ? String.fromCodePoint(code)
        : '';
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function readMetaContent(html: string, key: string): string {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re1 = new RegExp(
    `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["']`,
    'i'
  );
  const re2 = new RegExp(
    `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["']`,
    'i'
  );
  const m = html.match(re1) || html.match(re2);
  return m?.[1] ? decodeHtmlEntities(m[1]) : '';
}

function detectPropertyType(text: string): PropertyType {
  const low = text.toLowerCase();
  if (
    /(chambre\s+priv[eé]e|private\s+room|room\s+in\s+(?:a\s+)?(?:shared|apartment|flat|home|house)|chambre\s+(?:dans\s+un\s+)?appartement\s+partag[eé]|shared\s+apartment|colocation|logement\s+partag[eé])/i.test(
      low
    )
  ) {
    return 'private_room';
  }
  if (/\b(villa|riad|dar|maison|house|chalet)\b/.test(low)) return 'villa';
  if (/\b(studio|loft)\b/.test(low)) return 'studio';
  if (/\b(office|bureau)\b/.test(low)) return 'office';
  return 'apartment';
}

const KNOWN_NEIGHBORHOODS = [
  'Guéliz',
  'Gueliz',
  'Hivernage',
  'Palmeraie',
  'Médina',
  'Medina',
  'Agdal',
  'Targa',
  'Semlalia',
  'Amelkis',
  'Route de l’Ourika',
  'Ourika',
  'Marrakech',
  'Casablanca',
  'Anfa',
  'Maârif',
  'Maarif',
  'Racine',
  'Gauthier',
  'Rabat',
  'Tangier',
  'Tanger',
  'Essaouira',
  'Agadir',
  'Fès',
  'Fes',
];

const AMENITY_KEYWORDS: [RegExp, string][] = [
  [/\b(pool|piscine)\b/i, 'Piscine'],
  [/\b(wi-?fi|internet|fibre|fiber)\b/i, 'Wi-Fi / Fibre'],
  [/\b(a\/?c|air condition|climatisation|clim)\b/i, 'Climatisation'],
  [/\b(parking|garage)\b/i, 'Parking'],
  [/\b(terrace|terrasse|rooftop)\b/i, 'Terrasse'],
  [/\b(balcon|balcony)\b/i, 'Balcon'],
  [/\b(garden|jardin)\b/i, 'Jardin'],
  [/\b(kitchen|cuisine)\b/i, 'Cuisine équipée'],
  [/\b(washer|washing machine|lave-linge|machine à laver)\b/i, 'Lave-linge'],
  [/\b(tv|television|télévision|netflix|smart tv)\b/i, 'Smart TV'],
  [/\b(elevator|ascenseur|lift)\b/i, 'Ascenseur'],
  [/\b(fireplace|cheminée)\b/i, 'Cheminée'],
  [/\b(jacuzzi|hot tub|spa)\b/i, 'Jacuzzi / Spa'],
  [/\b(hammam)\b/i, 'Hammam'],
  [/\b(security|sécurité|concierge|24\/7|guard)\b/i, 'Sécurité / Conciergerie'],
  [/\b(bbq|barbecue|grill)\b/i, 'Barbecue'],
  [/\b(gym|fitness|salle de sport)\b/i, 'Salle de sport'],
  [/\b(heating|chauffage)\b/i, 'Chauffage'],
  [/\b(breakfast|petit[- ]déjeuner)\b/i, 'Petit-déjeuner'],
];

function extractAmenities(text: string): string[] {
  const found: string[] = [];
  for (const [re, label] of AMENITY_KEYWORDS) {
    if (re.test(text) && !found.includes(label)) {
      found.push(label);
    }
  }
  return found.slice(0, 16);
}

function cleanListingTitle(raw: string): string {
  return raw
    .replace(/\s*[-|–]\s*Airbnb.*$/i, '')
    .replace(/\s*[-|–]\s*(Apartments?|Villas?|Houses?|Homes?|Logements?|Appartements?|Chambres?)\s+(for Rent|à louer).*$/i, '')
    .replace(/^[^·]+·\s*★[\d.,]+\s*·\s*/i, '')
    .trim()
    .slice(0, 160);
}

function extractCounts(text: string): {
  maxGuests: number | null;
  rooms: number | null;
  beds: number | null;
  bathrooms: number | null;
  surfaceSqm: number | null;
} {
  const guestsMatch = text.match(/(\d{1,2})\s*(?:guests?|voyageurs?|pers\.?|people)/i);
  const roomsMatch = text.match(/(\d{1,2})\s*(?:bedrooms?|chambres?)/i);
  const bedsMatch = text.match(/(\d{1,2})\s*(?:beds?|lits?)/i);
  const bathMatch = text.match(/(\d{1,2}(?:[.,]\d)?)\s*(?:baths?|bathrooms?|salles? de bain|sdb)/i);
  const sqmMatch = text.match(/(\d{2,4})\s*(?:m²|m2|sqm|sq\.?\s*m)/i);

  return {
    maxGuests: guestsMatch ? Math.min(50, Math.max(1, Number(guestsMatch[1]))) : null,
    rooms: roomsMatch ? Math.min(40, Math.max(1, Number(roomsMatch[1]))) : null,
    beds: bedsMatch ? Math.min(50, Math.max(1, Number(bedsMatch[1]))) : null,
    bathrooms: bathMatch ? Math.min(30, Math.max(1, Math.round(Number(bathMatch[1].replace(',', '.'))))) : null,
    surfaceSqm: sqmMatch ? Math.min(5000, Math.max(15, Number(sqmMatch[1]))) : null,
  };
}

function extractCityAndNeighborhood(text: string): { city: string; neighborhood: string } {
  let city = 'Marrakech';
  let neighborhood = '';

  const inMatch = text.match(/\b(?:in|à|au)\s+([A-ZÀ-ÿ][A-Za-zÀ-ÿ'’ -]{2,32}?)(?:\s*[-·,|]|$)/);
  if (inMatch?.[1]) {
    const candidate = inMatch[1].trim();
    if (/marrakech|casablanca|rabat|tanger|tangier|agadir|essaouira|f[eè]s/i.test(candidate)) {
      city = candidate;
    } else if (!neighborhood) {
      neighborhood = candidate;
    }
  }

  for (const spot of KNOWN_NEIGHBORHOODS) {
    if (new RegExp(`\\b${spot}\\b`, 'i').test(text)) {
      if (/^(marrakech|casablanca|rabat|tangier|tanger|essaouira|agadir|fès|fes)$/i.test(spot)) {
        city = spot === 'Tangier' ? 'Tanger' : spot === 'Fes' ? 'Fès' : spot;
      } else if (!neighborhood) {
        neighborhood = spot === 'Gueliz' ? 'Guéliz' : spot === 'Medina' ? 'Médina' : spot;
      }
    }
  }
  return { city, neighborhood };
}

function sanitizePhotoUrl(raw: string): string | null {
  const clean = decodeHtmlEntities(raw)
    .replace(/\\u002F/gi, '/')
    .replace(/\\u0026/gi, '&')
    .replace(/\\\//g, '/')
    .trim();
  if (!clean || clean.length > 750 || !isValidSafeHttpsUrl(clean)) return null;
  let u: URL;
  try {
    u = new URL(clean);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:') return null;
  if (!MUSCACHE_HOST_REGEX.test(u.hostname) && !AIRBNB_HOST_REGEX.test(u.hostname)) return null;
  // Exclude avatars, icons, flags, tiny thumbnails
  if (/\/(user|users|profile|avatars|airbnb-platform-assets|static\/)/i.test(u.pathname)) return null;
  if (/\b(im_w=(?:32|48|64|96|120|240)(?!\d)|aki_policy=(?:x_small|small|profile))/i.test(u.search)) return null;
  // Canonicalize muscache listing photos to original full-res path (eliminates ?im_w=720/960/1200/1440 duplicates)
  if (MUSCACHE_HOST_REGEX.test(u.hostname) && /\/im\/pictures\//i.test(u.pathname)) {
    return `${u.origin}${u.pathname}`;
  }
  return u.toString();
}

function isBotBlockedResponse(status: number, html: string, finalUrl: string): boolean {
  if (status === 401 || status === 403 || status === 429 || status === 503) return true;
  if (/\/login|\/challenge|\/verify|captcha/i.test(finalUrl)) return true;
  const low = html.slice(0, 60000).toLowerCase();
  if (
    low.includes('px-captcha') ||
    low.includes('captcha-delivery') ||
    low.includes('verify you are human') ||
    low.includes('cf-chl-bypass') ||
    low.includes('datadome') ||
    (low.includes('access denied') && low.length < 25000)
  ) {
    return true;
  }
  return false;
}

async function readLimitedText(res: Response, maxBytes: number): Promise<string> {
  if (!res.body) return '';
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        break;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks).toString('utf8');
}

function extractDomainSwitchTarget(html: string, current: URL): URL | null {
  if (!html.includes('domain_switch/handoff')) return null;
  const actionMatch = html.match(/action=["'](https:\/\/[^"']+\/v2\/domain_switch\/handoff)["']/i);
  if (!actionMatch?.[1]) return null;
  const safeAction = normalizeAndValidateAirbnbUrl(actionMatch[1]);
  if (!safeAction) return null;

  let nextPath = current.pathname || '/';
  let nextSearch = current.search || '';

  // Also honor redirect_path from the handoff payload when present (no cookies replayed!)
  const payloadMatch = html.match(/name=["']payload["']\s+value=["']([^"']+)["']/i);
  if (payloadMatch?.[1]) {
    try {
      const jsonPart = payloadMatch[1].split('.')[0];
      const decoded = JSON.parse(Buffer.from(jsonPart, 'base64').toString('utf8')) as {
        redirect_path?: unknown;
        redirect_query_raw?: unknown;
      };
      if (typeof decoded.redirect_path === 'string' && decoded.redirect_path.startsWith('/')) {
        nextPath = decoded.redirect_path;
      }
      if (typeof decoded.redirect_query_raw === 'string' && decoded.redirect_query_raw) {
        nextSearch = decoded.redirect_query_raw.startsWith('?')
          ? decoded.redirect_query_raw
          : `?${decoded.redirect_query_raw}`;
      }
    } catch {
      // Keep original path/search if payload decoding fails
    }
  }

  return normalizeAndValidateAirbnbUrl(`${safeAction.origin}${nextPath}${nextSearch}`);
}

function isDomainSwitchOrRedirectStub(html: string, title: string): boolean {
  if (html.length < 25000 && html.includes('domain_switch/handoff')) return true;
  if (/^(?:redirection\s+vers|redirecting\s+to|redirecci[oó]n\s+a|weiterleitung\s+zu|reindirizzamento\s+a)\b/i.test(title.trim())) {
    return true;
  }
  return false;
}

async function fetchPublicAirbnbHtml(
  initialUrl: URL,
  acceptLanguage = 'fr-FR,fr;q=0.9,en-US;q=0.8,en;q=0.7'
): Promise<{ html: string; finalUrl: string; status: number } | { blocked: true; status: number }> {
  let current = initialUrl;
  let currentLang = acceptLanguage;
  const visitedTargets = new Set<string>();

  // airbnb.ma frequently times out on TCP 443; route directly to fr.airbnb.com keeping path & query
  if (/(?:^|\.)airbnb\.ma$/i.test(current.hostname)) {
    const rewritten = normalizeAndValidateAirbnbUrl(`https://fr.airbnb.com${current.pathname}${current.search}`);
    if (rewritten) current = rewritten;
  }

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const visitKey = `${current.hostname.toLowerCase()}|${currentLang}`;
    visitedTargets.add(visitKey);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const res = await fetch(current.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (compatible; MarrakechHostListingPreview/1.0; +https://marrakechhost.com)',
          Accept: 'text/html,application/xhtml+xml',
          'Accept-Language': currentLang,
        },
      });

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location');
        if (!location) {
          return { blocked: true, status: res.status };
        }
        const resolved = new URL(location, current);
        const safeNext = normalizeAndValidateAirbnbUrl(resolved.toString());
        if (!safeNext) {
          return { blocked: true, status: res.status };
        }
        current = safeNext;
        continue;
      }

      if (res.status === 401 || res.status === 403 || res.status === 429 || res.status === 503) {
        return { blocked: true, status: res.status };
      }

      const html = await readLimitedText(res, MAX_HTML_BYTES);

      // Follow Airbnb's client-side regional domain_switch/handoff HTML form via clean GET (no cookies replayed!)
      const switchTarget = extractDomainSwitchTarget(html, current);
      if (switchTarget) {
        const nextKey = `${switchTarget.hostname.toLowerCase()}|${currentLang}`;
        if (!visitedTargets.has(nextKey)) {
          current = switchTarget;
          continue;
        }
        // Avoid domain-switch loop by retrying with en-US Accept-Language
        if (!currentLang.startsWith('en-US')) {
          currentLang = 'en-US,en;q=0.9';
          continue;
        }
        return { blocked: true, status: 310 };
      }

      return { html, finalUrl: current.toString(), status: res.status };
    } finally {
      clearTimeout(timer);
    }
  }

  return { blocked: true, status: 310 };
}

function parseJsonLd(html: string): Record<string, unknown>[] {
  const results: Record<string, unknown>[] = [];
  const regex = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(m[1].trim());
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item && typeof item === 'object') results.push(item as Record<string, unknown>);
        }
      } else if (parsed && typeof parsed === 'object') {
        results.push(parsed as Record<string, unknown>);
      }
    } catch {
      // Ignore malformed JSON-LD block
    }
  }
  return results;
}

export function extractAirbnbListingFromHtml(html: string, sourceUrl: string): ImportedAirbnbListing | null {
  const pageTitle = decodeHtmlEntities(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '');
  if (isDomainSwitchOrRedirectStub(html, pageTitle)) {
    return null;
  }

  const jsonLdBlocks = parseJsonLd(html);
  const ldMain =
    jsonLdBlocks.find((b) =>
      /VacationRental|Product|LodgingBusiness|Hotel|Apartment|House|Accommodation/i.test(String(b['@type'] ?? ''))
    ) || jsonLdBlocks[0];

  const ogTitle = readMetaContent(html, 'og:title') || readMetaContent(html, 'twitter:title');
  const ogDesc = readMetaContent(html, 'og:description') || readMetaContent(html, 'twitter:description') || readMetaContent(html, 'description');
  const ogImage = readMetaContent(html, 'og:image') || readMetaContent(html, 'twitter:image');

  const rawTitle = String(ldMain?.name || ogTitle || pageTitle || '').trim();
  const rawDesc = String(ldMain?.description || ogDesc || '').trim();

  if (isDomainSwitchOrRedirectStub(html, rawTitle)) {
    return null;
  }

  if (!rawTitle && !rawDesc && !ogImage) {
    return null;
  }

  const roomIdMatch = sourceUrl.match(/\/rooms\/(\d{4,25})/);
  const roomId = roomIdMatch?.[1];

  const normalizedHtml = html
    .replace(/\\u002F/gi, '/')
    .replace(/\\u0026/gi, '&')
    .replace(/\\\//g, '/');

  // Collect ALL unique high-res muscache/Airbnb listing images (deduplicated by canonical path, capped at 60)
  const MAX_PHOTOS = 60;
  const photoSet = new Set<string>();
  const addPhoto = (val: unknown, restrictToRoom = false) => {
    if (typeof val !== 'string' || photoSet.size >= MAX_PHOTOS) return;
    if (restrictToRoom && roomId && !val.includes(`Hosting-${roomId}`) && !val.includes(roomId)) return;
    const ok = sanitizePhotoUrl(val);
    if (ok && photoSet.size < MAX_PHOTOS) photoSet.add(ok);
  };

  addPhoto(ogImage);
  if (ldMain?.image) {
    if (Array.isArray(ldMain.image)) ldMain.image.forEach((img) => addPhoto(img));
    else addPhoto(ldMain.image);
  }
  const picMatches =
    normalizedHtml.match(/https?:\/\/a\d+\.muscache\.com\/im\/pictures\/[^"'\s\\<>]+/gi) || [];

  // Prefer photos strictly belonging to Hosting-<roomId> so related/promo thumbnails never mix in
  if (roomId) {
    for (const hit of picMatches) {
      if (photoSet.size >= MAX_PHOTOS) break;
      addPhoto(hit, true);
    }
  }
  if (!roomId || photoSet.size < 2) {
    for (const hit of picMatches) {
      if (photoSet.size >= MAX_PHOTOS) break;
      addPhoto(hit, false);
    }
  }
  const photos = Array.from(photoSet);

  // Extract structured fields from JSON-LD if available
  const addrObj = (ldMain?.address && typeof ldMain.address === 'object'
    ? (ldMain.address as Record<string, unknown>)
    : null);
  const ldCity = addrObj?.addressLocality ? sanitizeText(String(addrObj.addressLocality), 80) : '';
  const ldStreet = addrObj?.streetAddress ? sanitizeText(String(addrObj.streetAddress), 200) : '';

  const combinedText = `${rawTitle}\n${ogTitle}\n${rawDesc}\n${ogDesc}\n${ldCity}`;
  const detectedGeo = extractCityAndNeighborhood(combinedText);
  const counts = extractCounts(combinedText);

  const occObj = ldMain?.occupancy as Record<string, unknown> | undefined;
  const containsPlace = ldMain?.containsPlace as Record<string, unknown> | undefined;
  const containsOcc = containsPlace?.occupancy as Record<string, unknown> | undefined;
  const embeddedCapMatch = normalizedHtml.match(/"personCapacity"\s*:\s*(\d{1,2})/);
  const ldGuests = Number(
    containsOcc?.value ?? occObj?.value ?? ldMain?.maxOccupancy ?? embeddedCapMatch?.[1] ?? 0
  );
  const maxGuests = counts.maxGuests || (ldGuests > 0 ? Math.min(50, Math.round(ldGuests)) : null);

  const ldRooms = Number(ldMain?.numberOfBedrooms ?? ldMain?.numberOfRooms ?? 0);
  const rooms = counts.rooms || (ldRooms > 0 ? Math.min(40, Math.round(ldRooms)) : null);

  const ratingObj = ldMain?.aggregateRating as Record<string, unknown> | undefined;
  const rawRating = Number(ratingObj?.ratingValue ?? 0);
  const rating = rawRating > 0 && rawRating <= 5 ? Math.round(rawRating * 100) / 100 : null;
  const rawReviewCount = Number(ratingObj?.ratingCount ?? ratingObj?.reviewCount ?? 0);
  const reviewCount = rawReviewCount > 0 ? Math.round(rawReviewCount) : null;

  const offers = ldMain?.offers as Record<string, unknown> | undefined;
  const rawPrice = Number(offers?.price ?? 0);
  const priceCur = String(offers?.priceCurrency ?? '').toUpperCase();
  let nightlyRateMad: number | null = null;
  if (rawPrice > 0 && Number.isFinite(rawPrice)) {
    if (priceCur === 'MAD') nightlyRateMad = Math.round(rawPrice);
    else if (priceCur === 'EUR') nightlyRateMad = Math.round(rawPrice * 10.85);
    else if (priceCur === 'USD') nightlyRateMad = Math.round(rawPrice * 10);
    else if (priceCur === 'GBP') nightlyRateMad = Math.round(rawPrice * 12.75);
  }

  const ldAmenities: string[] = [];
  if (Array.isArray(ldMain?.amenityFeature)) {
    for (const f of ldMain.amenityFeature) {
      if (f && typeof f === 'object' && typeof (f as Record<string, unknown>).name === 'string') {
        ldAmenities.push(sanitizeText(String((f as Record<string, unknown>).name), 60));
      }
    }
  }
  const embeddedAmenMatches =
    normalizedHtml.match(
      /"title"\s*:\s*"((?:Wi-?Fi|Wifi|Climatisation|Air conditioning|Cuisine|Kitchen|Parking|Piscine|Pool|Ascenseur|Elevator|Lave-linge|Washer|Sèche-linge|Dryer|Chauffage|Heating|Terrasse|Terrace|Balcon|Balcony|Jardin|Garden|Télévision|TV|Smart TV|Espace de travail|Workspace|Sèche-cheveux|Hair dryer|Fer à repasser|Iron|Hammam|Jacuzzi)[^"]{0,45})"/gi
    ) || [];
  const embeddedAmenities = embeddedAmenMatches
    .map((m) => m.replace(/^"title"\s*:\s*"/i, '').replace(/"$/, '').replace(/\u00a0/g, ' ').trim())
    .filter(
      (s) =>
        s.length > 1 &&
        s.length <= 50 &&
        !/^(pas de|indisponible|no )/i.test(s) &&
        !/\b(et installations|et salle à manger)$/i.test(s) &&
        !/^chauffage et climatisation$/i.test(s)
    );

  const normalizedSet = new Set<string>();
  const amenities: string[] = [];
  for (const item of [...ldAmenities, ...extractAmenities(combinedText), ...embeddedAmenities]) {
    const key = item.toLowerCase();
    // Skip bare duplicate "Cuisine" if "Cuisine équipée" is already included
    if (key === 'cuisine' && normalizedSet.has('cuisine équipée')) continue;
    if (!normalizedSet.has(key)) {
      normalizedSet.add(key);
      amenities.push(item);
    }
  }
  const finalAmenities = amenities.slice(0, 24);

  const name = cleanListingTitle(rawTitle) || 'Airbnb Listing';
  const summary = sanitizeText(rawDesc, 1100);
  const city = ldCity || detectedGeo.city || 'Marrakech';
  const neighborhood = detectedGeo.neighborhood || city;

  return {
    sourceUrl,
    roomId,
    name,
    type: detectPropertyType(combinedText),
    city,
    neighborhood,
    address: ldStreet || `${neighborhood}, ${city}`,
    rooms,
    beds: counts.beds,
    bathrooms: counts.bathrooms,
    maxGuests,
    surfaceSqm: counts.surfaceSqm,
    nightlyRateMad,
    rating,
    reviewCount,
    amenities: finalAmenities,
    summary,
    notes: `${summary ? `${summary}\n\n` : ''}Airbnb: ${sourceUrl}`.slice(0, 1800),
    imageUrl: photos[0] || '',
    photos,
  };
}

export async function importAirbnbListing(rawUrl: string): Promise<AirbnbImportResult> {
  const safeUrl = normalizeAndValidateAirbnbUrl(rawUrl);
  if (!safeUrl) {
    return {
      ok: false,
      blocked: false,
      error: 'invalid_url',
      message: 'Please paste a valid Airbnb listing link (airbnb.com, airbnb.fr, or abnb.me).',
    };
  }

  const roomIdMatch = safeUrl.pathname.match(/\/rooms\/(\d{4,25})/);
  const attempts: { url: URL; lang: string }[] = [
    { url: safeUrl, lang: 'fr-FR,fr;q=0.9,en-US;q=0.8,en;q=0.7' },
  ];
  if (roomIdMatch?.[1]) {
    const frFallback = normalizeAndValidateAirbnbUrl(`https://fr.airbnb.com/rooms/${roomIdMatch[1]}`);
    if (frFallback && frFallback.hostname.toLowerCase() !== safeUrl.hostname.toLowerCase()) {
      attempts.push({ url: frFallback, lang: 'fr-FR,fr;q=0.9,en-US;q=0.8,en;q=0.7' });
    }
    const enFallback = normalizeAndValidateAirbnbUrl(`https://www.airbnb.com/rooms/${roomIdMatch[1]}`);
    if (enFallback) {
      attempts.push({ url: enFallback, lang: 'en-US,en;q=0.9' });
    }
  }

  let lastResult: AirbnbImportResult = {
    ok: false,
    blocked: true,
    error: 'fetch_failed',
    message: 'Could not reach Airbnb directly from the server. Paste the listing text below to auto-fill instantly.',
  };

  for (const attempt of attempts) {
    try {
      const fetched = await fetchPublicAirbnbHtml(attempt.url, attempt.lang);
      if ('blocked' in fetched) {
        lastResult = {
          ok: false,
          blocked: true,
          error: `airbnb_blocked_${fetched.status}`,
          message:
            'Airbnb blocked automated fetching on this listing (no public API). Paste the listing text copied from your browser below to auto-fill instantly.',
        };
        continue;
      }

      if (isBotBlockedResponse(fetched.status, fetched.html, fetched.finalUrl)) {
        lastResult = {
          ok: false,
          blocked: true,
          error: `airbnb_challenge_${fetched.status}`,
          message:
            'Airbnb returned a verification / access block (no public API). Paste the listing text copied from your browser below to auto-fill instantly.',
        };
        continue;
      }

      if (fetched.status >= 400) {
        return {
          ok: false,
          blocked: false,
          error: 'not_found',
          message: `Airbnb returned HTTP ${fetched.status} for this link.`,
        };
      }

      const listing = extractAirbnbListingFromHtml(fetched.html, fetched.finalUrl);
      if (!listing || !listing.name || listing.name.toLowerCase() === 'airbnb') {
        lastResult = {
          ok: false,
          blocked: true,
          error: 'no_metadata',
          message:
            'Airbnb served a dynamic page without readable listing metadata. Paste the listing text copied from your browser below to auto-fill instantly.',
        };
        continue;
      }

      return { ok: true, listing };
    } catch (err) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      lastResult = {
        ok: false,
        blocked: true,
        error: isAbort ? 'timeout' : 'fetch_failed',
        message: isAbort
          ? 'Airbnb took too long to respond. Paste the listing text below to auto-fill instantly.'
          : 'Could not reach Airbnb directly from the server. Paste the listing text below to auto-fill instantly.',
      };
    }
  }

  return lastResult;
}

// =========================================================================
// Live Airbnb Nightly Price Sync via Apify (istmobot/airbnb-rooms-cheap)
// Native MAD currency directly from Airbnb (~3s for 2 listings, ~$0.005 +
// $0.00165/room on Apify's free $5/month plan, no credit card required).
// Set APIFY_API_TOKEN (and optional APIFY_AIRBNB_ACTOR) on Vercel to enable.
// =========================================================================

export interface AirbnbPriceQuote {
  roomId: string;
  url: string;
  nightlyRateMad: number;
  originalCurrency: string;
  originalNightlyRate: number;
  checkIn: string;
  checkOut: string;
  available: boolean;
  sourceLabel: string;
}

export type AirbnbPriceSyncResult =
  | {
      ok: true;
      quotesByRoomId: Record<string, AirbnbPriceQuote>;
      missingRoomIds: string[];
      windowLabel: string;
    }
  | {
      ok: false;
      code: 'not_configured' | 'invalid_urls' | 'provider_error' | 'timeout' | 'no_prices';
      message: string;
    };

export function extractAirbnbRoomId(rawUrl: string): string | null {
  const safe = normalizeAndValidateAirbnbUrl(rawUrl);
  if (!safe) return null;
  const match = safe.pathname.match(/\/rooms\/(\d{4,25})/);
  return match?.[1] ?? null;
}

export function isAirbnbPriceSyncConfigured(): boolean {
  return Boolean((process.env.APIFY_API_TOKEN || '').trim());
}

function addDaysUtcIso(base: Date, days: number): string {
  const d = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate() + days));
  return d.toISOString().slice(0, 10);
}

function daysBetweenIso(checkIn: string, checkOut: string): number {
  const a = Date.parse(`${checkIn}T00:00:00Z`);
  const b = Date.parse(`${checkOut}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) return 2;
  return Math.max(1, Math.min(30, Math.round((b - a) / 86_400_000)));
}

function detectCurrencyFromText(text: string): string | null {
  if (/\b(?:DH|MAD)\b|د\.م/i.test(text)) return 'MAD';
  if (/€|\bEUR\b/i.test(text)) return 'EUR';
  if (/£|\bGBP\b/i.test(text)) return 'GBP';
  if (/\$|\bUSD\b/i.test(text)) return 'USD';
  return null;
}

async function fetchLiveToMadRates(): Promise<Record<string, number>> {
  const fallback: Record<string, number> = { MAD: 1, EUR: 11.01, USD: 10.0, GBP: 12.75 };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const res = await fetch('https://open.er-api.com/v6/latest/EUR', {
      method: 'GET',
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return fallback;
    const json = (await res.json()) as { rates?: Record<string, unknown> };
    const eurToMad = Number(json.rates?.MAD ?? 0);
    const eurToUsd = Number(json.rates?.USD ?? 0);
    const eurToGbp = Number(json.rates?.GBP ?? 0);
    if (!Number.isFinite(eurToMad) || eurToMad <= 0) return fallback;
    return {
      MAD: 1,
      EUR: eurToMad,
      USD: eurToUsd > 0 ? eurToMad / eurToUsd : fallback.USD,
      GBP: eurToGbp > 0 ? eurToMad / eurToGbp : fallback.GBP,
    };
  } catch {
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}

function convertAmountToMad(amount: number, currency: string, liveRates?: Record<string, number>): number {
  const cur = currency.toUpperCase().trim();
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  if (cur === 'MAD') return Math.round(amount);
  const rate = liveRates?.[cur] ?? (cur === 'EUR' ? 11.01 : cur === 'USD' ? 10.0 : cur === 'GBP' ? 12.75 : 1);
  return Math.round(amount * rate);
}

function parseNumericPrice(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) return val;
  if (typeof val !== 'string') return null;
  const compact = val.replace(/[\u00a0\u202f\s]/g, '');
  const m = compact.match(/(\d[\d.,]*)/);
  if (!m) return null;
  let numStr = m[1];
  const lastComma = numStr.lastIndexOf(',');
  const lastDot = numStr.lastIndexOf('.');
  if (lastComma >= 0 && lastDot >= 0) {
    if (lastComma > lastDot) {
      // European format: 1.134,50
      numStr = numStr.replace(/\./g, '').replace(',', '.');
    } else {
      // US format: 1,134.50
      numStr = numStr.replace(/,/g, '');
    }
  } else if (lastComma >= 0) {
    // French decimal comma (279,00) vs US thousands separator (1,134)
    if (/,\d{1,2}$/.test(numStr)) numStr = numStr.replace(',', '.');
    else numStr = numStr.replace(/,/g, '');
  }
  const n = Number(numStr);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function findFirstAvailablePair(rawCalendar: unknown): { checkIn: string; checkOut: string } | null {
  if (!Array.isArray(rawCalendar)) return null;
  const days = rawCalendar
    .filter((d): d is Record<string, unknown> => Boolean(d && typeof d === 'object'))
    .map((d) => ({
      date: typeof d.date === 'string' ? d.date.slice(0, 10) : '',
      available: d.available === true,
      canCheckIn: d.available_for_checkin !== false,
      minNights: Math.max(1, Math.min(7, Number(d.min_nights ?? 1) || 1)),
    }))
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.date))
    .sort((a, b) => a.date.localeCompare(b.date));

  for (let i = 0; i < days.length; i++) {
    if (!days[i].available || !days[i].canCheckIn) continue;
    const span = Math.max(1, Math.min(3, days[i].minNights));
    if (i + span >= days.length) break;
    let allOpen = true;
    for (let k = 0; k < span; k++) {
      if (!days[i + k].available) {
        allOpen = false;
        break;
      }
    }
    if (allOpen) {
      return { checkIn: days[i].date, checkOut: days[i + span].date };
    }
  }
  return null;
}

function getConfiguredActorSlug(): string {
  const actorRaw = (process.env.APIFY_AIRBNB_ACTOR || 'istmobot~airbnb-rooms-cheap').trim();
  return actorRaw.includes('/') ? actorRaw.replace('/', '~') : actorRaw;
}

async function runApifyAirbnbActor(
  urls: string[],
  checkIn: string,
  checkOut: string,
  timeoutMs: number
): Promise<Array<Record<string, unknown>>> {
  const token = (process.env.APIFY_API_TOKEN || '').trim();
  const actorSlug = getConfiguredActorSlug();
  const isCodepoetry = /codepoetry/i.test(actorSlug);
  const endpoint = `https://api.apify.com/v2/acts/${encodeURIComponent(actorSlug)}/run-sync-get-dataset-items?token=${encodeURIComponent(token)}`;

  const payload = isCodepoetry
    ? {
        start_urls: urls,
        check_in: checkIn,
        check_out: checkOut,
        adults: 2,
        currency: 'EUR',
        locale: 'fr-FR',
        calendar_months: 2,
        include_reviews: false,
        max_listings: Math.max(1, urls.length),
      }
    : {
        startUrls: urls.map((url) => ({ url })),
        checkIn,
        checkOut,
        adults: 2,
        currency: 'MAD',
        locale: 'fr-FR',
      };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Apify HTTP ${res.status}: ${errText.slice(0, 200)}`);
    }
    const json = (await res.json()) as unknown;
    if (Array.isArray(json)) {
      return json.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'));
    }
    if (json && typeof json === 'object' && Array.isArray((json as Record<string, unknown>).records)) {
      return ((json as Record<string, unknown>).records as unknown[]).filter(
        (item): item is Record<string, unknown> => Boolean(item && typeof item === 'object')
      );
    }
    return [];
  } finally {
    clearTimeout(timer);
  }
}

interface RawParsedQuote {
  roomId: string;
  url: string;
  rawNightly: number;
  originalNightlyBeforePromo: number | null;
  currency: string;
  checkIn: string;
  checkOut: string;
  available: boolean;
}

function extractRawQuoteFromApifyItem(
  item: Record<string, unknown>,
  fallbackCheckIn: string,
  fallbackCheckOut: string
): RawParsedQuote | null {
  const rawUrl = typeof item.url === 'string' ? item.url : '';
  const rawId = item.id !== undefined && item.id !== null ? String(item.id).replace(/\D/g, '') : '';
  const roomId = rawId || extractAirbnbRoomId(rawUrl) || '';
  if (!roomId) return null;

  if (item.isAvailable === false || item.available === false) return null;

  const priceObj = item.price && typeof item.price === 'object' ? (item.price as Record<string, unknown>) : null;
  const breakDown =
    priceObj?.breakDown && typeof priceObj.breakDown === 'object'
      ? (priceObj.breakDown as Record<string, unknown>)
      : null;
  const basePrice =
    breakDown?.basePrice && typeof breakDown.basePrice === 'object'
      ? (breakDown.basePrice as Record<string, unknown>)
      : null;

  const checkIn = typeof item.check_in === 'string' && item.check_in ? item.check_in.slice(0, 10) : fallbackCheckIn;
  const checkOut = typeof item.check_out === 'string' && item.check_out ? item.check_out.slice(0, 10) : fallbackCheckOut;
  const fallbackNights = daysBetweenIso(checkIn, checkOut);

  let rawNightly: number | null = null;
  let nights = Number(item.nights ?? 0);
  let detectedCurrency = '';
  let originalNightlyBeforePromo: number | null = null;

  // 1) istmobot~airbnb-rooms-cheap format (native MAD from Airbnb, e.g. "2 nuits x 279,00 DH")
  if (basePrice && typeof basePrice.description === 'string') {
    const multMatch = basePrice.description.match(/(\d+)\s*(?:nuits?|nights?)\s*[x×]\s*(.+)$/i);
    if (multMatch) {
      const parsedNights = Number(multMatch[1]);
      if (Number.isFinite(parsedNights) && parsedNights > 0) nights = parsedNights;
      rawNightly = parseNumericPrice(multMatch[2]);
      detectedCurrency = detectCurrencyFromText(multMatch[2]) || '';
    }
  }
  if (!rawNightly && priceObj) {
    const qualStr = typeof priceObj.qualifier === 'string' ? priceObj.qualifier : '';
    const qualMatch = qualStr.match(/(\d+)\s*(?:nuits?|nights?)/i);
    if (qualMatch) {
      const qn = Number(qualMatch[1]);
      if (Number.isFinite(qn) && qn > 0) nights = qn;
    }
    const effNights = Number.isFinite(nights) && nights > 0 ? nights : fallbackNights;
    const totalStr =
      (typeof basePrice?.price === 'string' ? basePrice.price : '') ||
      (typeof priceObj.amount === 'string' ? priceObj.amount : '');
    const totalParsed = parseNumericPrice(totalStr);
    if (totalParsed) {
      rawNightly = totalParsed / effNights;
      detectedCurrency = detectCurrencyFromText(totalStr) || '';
    }
  }
  if (priceObj && typeof priceObj.originalPrice === 'string') {
    const origTotal = parseNumericPrice(priceObj.originalPrice);
    const effNights = Number.isFinite(nights) && nights > 0 ? nights : fallbackNights;
    if (origTotal && effNights > 0) {
      originalNightlyBeforePromo = origTotal / effNights;
    }
  }

  // 2) codepoetry~airbnb-scraper format fallback
  if (!rawNightly) {
    const effNights = Number.isFinite(nights) && nights > 0 ? nights : fallbackNights;
    rawNightly =
      parseNumericPrice(item.price_per_night) ??
      parseNumericPrice(item.pricePerNight) ??
      parseNumericPrice(priceObj?.nightly_rate) ??
      (() => {
        const total = parseNumericPrice(item.total_price) ?? parseNumericPrice(item.totalPrice);
        if (total && effNights > 0) return total / effNights;
        return null;
      })() ??
      parseNumericPrice(priceObj?.amount);
  }

  if (!rawNightly || rawNightly <= 0) return null;

  const currency =
    detectedCurrency ||
    (typeof item.currency === 'string' && item.currency.trim() ? item.currency.trim().toUpperCase() : '') ||
    (typeof priceObj?.currency === 'string' && priceObj.currency.trim() ? priceObj.currency.trim().toUpperCase() : '') ||
    (typeof priceObj?.label === 'string' ? detectCurrencyFromText(priceObj.label) || '' : '') ||
    'EUR';

  return {
    roomId,
    url: rawUrl || `https://fr.airbnb.com/rooms/${roomId}`,
    rawNightly,
    originalNightlyBeforePromo,
    currency,
    checkIn,
    checkOut,
    available: true,
  };
}

function finalizeQuote(raw: RawParsedQuote, liveRates?: Record<string, number>): AirbnbPriceQuote | null {
  const nightlyRateMad = convertAmountToMad(raw.rawNightly, raw.currency, liveRates);
  if (nightlyRateMad <= 0) return null;
  const roundedOrig = Math.round(raw.rawNightly * 100) / 100;
  const curLabel = raw.currency === 'MAD' ? 'DH' : raw.currency;
  const promoBeforeMad = raw.originalNightlyBeforePromo
    ? convertAmountToMad(raw.originalNightlyBeforePromo, raw.currency, liveRates)
    : 0;
  const promoSuffix =
    promoBeforeMad > nightlyRateMad ? ` (promo, avant ${promoBeforeMad} DH)` : '';
  const rateSuffix =
    raw.currency === 'MAD'
      ? `${nightlyRateMad} DH/nuit${promoSuffix}`
      : `${roundedOrig} ${curLabel}/nuit${promoSuffix}`;

  return {
    roomId: raw.roomId,
    url: raw.url,
    nightlyRateMad,
    originalCurrency: raw.currency,
    originalNightlyRate: roundedOrig,
    checkIn: raw.checkIn,
    checkOut: raw.checkOut,
    available: raw.available,
    sourceLabel: `${raw.checkIn} → ${raw.checkOut} · ${rateSuffix}`,
  };
}

export async function fetchAirbnbPricesViaApify(
  rawUrls: string[],
  options?: { checkIn?: string; checkOut?: string; timeoutMs?: number; disableFallback?: boolean }
): Promise<AirbnbPriceSyncResult> {
  if (!isAirbnbPriceSyncConfigured()) {
    return {
      ok: false,
      code: 'not_configured',
      message:
        'Airbnb auto-price sync needs APIFY_API_TOKEN on Vercel (free $5/month Apify plan, no credit card required).',
    };
  }

  const roomToUrl = new Map<string, string>();
  for (const raw of rawUrls) {
    const id = extractAirbnbRoomId(raw);
    if (id && !roomToUrl.has(id)) {
      roomToUrl.set(id, `https://fr.airbnb.com/rooms/${id}`);
    }
  }
  if (roomToUrl.size === 0) {
    return {
      ok: false,
      code: 'invalid_urls',
      message: 'No valid Airbnb /rooms/<id> URLs found on these properties.',
    };
  }

  const now = new Date();
  const primaryCheckIn = options?.checkIn || addDaysUtcIso(now, 30);
  const primaryCheckOut = options?.checkOut || addDaysUtcIso(now, 32);
  const totalBudgetMs = options?.timeoutMs ?? 50_000;
  const startedAt = Date.now();
  const remainingMs = () => totalBudgetMs - (Date.now() - startedAt);
  const isCodepoetry = /codepoetry/i.test(getConfiguredActorSlug());

  try {
    const rawQuotesByRoomId: Record<string, RawParsedQuote> = {};
    const calendarRetryPairs = new Map<string, { checkIn: string; checkOut: string; url: string }>();

    const primaryUrls = Array.from(roomToUrl.values());
    const primaryItems = await runApifyAirbnbActor(
      primaryUrls,
      primaryCheckIn,
      primaryCheckOut,
      Math.max(8_000, Math.min(totalBudgetMs, 35_000))
    );

    for (const item of primaryItems) {
      const rq = extractRawQuoteFromApifyItem(item, primaryCheckIn, primaryCheckOut);
      if (rq) {
        rawQuotesByRoomId[rq.roomId] = rq;
      } else if (!options?.disableFallback) {
        const rid =
          (item.id !== undefined && item.id !== null ? String(item.id).replace(/\D/g, '') : '') ||
          extractAirbnbRoomId(typeof item.url === 'string' ? item.url : '') ||
          '';
        if (rid && roomToUrl.has(rid)) {
          const openPair = findFirstAvailablePair(item.availability);
          if (openPair) {
            calendarRetryPairs.set(rid, { ...openPair, url: roomToUrl.get(rid)! });
          }
        }
      }
    }

    // Retry booked listings: use calendar open pairs when available (codepoetry),
    // otherwise batch-retry missing rooms on fallback windows (istmobot ~3s/batch)
    if (options?.disableFallback) {
      // Exact-date quote requested: never substitute another date window
    } else if (isCodepoetry) {
      for (const [rid, info] of Array.from(calendarRetryPairs.entries()).slice(0, 3)) {
        if (remainingMs() < 8_000) break;
        try {
          const retryItems = await runApifyAirbnbActor(
            [info.url],
            info.checkIn,
            info.checkOut,
            Math.min(16_000, remainingMs())
          );
          for (const it of retryItems) {
            const rq = extractRawQuoteFromApifyItem(it, info.checkIn, info.checkOut);
            if (rq && rq.roomId === rid) {
              rawQuotesByRoomId[rid] = rq;
              break;
            }
          }
        } catch {
          // Non-fatal fallback retry
        }
      }
    } else {
      const fallbackOffsets = [14, 45, 60];
      for (const offsetDays of fallbackOffsets) {
        const missingIds = Array.from(roomToUrl.keys()).filter((rid) => !rawQuotesByRoomId[rid]);
        if (missingIds.length === 0 || remainingMs() < 6_000) break;
        const ci = addDaysUtcIso(now, offsetDays);
        const co = addDaysUtcIso(now, offsetDays + 2);
        try {
          const retryItems = await runApifyAirbnbActor(
            missingIds.map((rid) => roomToUrl.get(rid)!),
            ci,
            co,
            Math.min(12_000, remainingMs())
          );
          for (const it of retryItems) {
            const rq = extractRawQuoteFromApifyItem(it, ci, co);
            if (rq && !rawQuotesByRoomId[rq.roomId]) {
              rawQuotesByRoomId[rq.roomId] = rq;
            }
          }
        } catch {
          // Non-fatal fallback retry
        }
      }
    }

    const needsFxConversion = Object.values(rawQuotesByRoomId).some((q) => q.currency !== 'MAD');
    const liveRates = needsFxConversion ? await fetchLiveToMadRates() : undefined;

    const quotesByRoomId: Record<string, AirbnbPriceQuote> = {};
    for (const [rid, rq] of Object.entries(rawQuotesByRoomId)) {
      const finalized = finalizeQuote(rq, liveRates);
      if (finalized) quotesByRoomId[rid] = finalized;
    }

    const missingRoomIds = Array.from(roomToUrl.keys()).filter((rid) => !quotesByRoomId[rid]);
    if (Object.keys(quotesByRoomId).length === 0) {
      return {
        ok: false,
        code: 'no_prices',
        message: 'Apify ran but Airbnb returned no open-date price for this listing right now.',
      };
    }

    return {
      ok: true,
      quotesByRoomId,
      missingRoomIds,
      windowLabel: `${primaryCheckIn} → ${primaryCheckOut}`,
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    console.warn('fetchAirbnbPricesViaApify failed:', err instanceof Error ? err.message : String(err));
    return {
      ok: false,
      code: isAbort ? 'timeout' : 'provider_error',
      message: isAbort
        ? 'Airbnb price sync timed out. Please retry.'
        : 'Could not fetch live Airbnb prices from Apify right now.',
    };
  }
}
