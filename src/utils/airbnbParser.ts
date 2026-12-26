import type { PropertyType } from '../types';

export interface ParsedListingDraft {
  name?: string;
  type?: PropertyType;
  city?: string;
  neighborhood?: string;
  rooms?: number;
  maxGuests?: number;
  surfaceSqm?: number;
  nightlyRateMad?: number;
  amenities: string[];
  notes?: string;
  imageUrl?: string;
}

const KNOWN_CITIES = [
  'Marrakech',
  'Casablanca',
  'Rabat',
  'Tanger',
  'Tangier',
  'Agadir',
  'Essaouira',
  'Fès',
  'Fes',
];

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
  'Anfa',
  'Maârif',
  'Racine',
  'Gauthier',
];

const AMENITY_RULES: [RegExp, string][] = [
  [/\b(pool|piscine)\b/i, 'Piscine'],
  [/\b(wi-?fi|internet|fibre|fiber)\b/i, 'Wi-Fi / Fibre'],
  [/\b(a\/?c|air condition|climatisation|clim)\b/i, 'Climatisation'],
  [/\b(parking|garage)\b/i, 'Parking'],
  [/\b(terrace|terrasse|rooftop)\b/i, 'Terrasse'],
  [/\b(balcon|balcony)\b/i, 'Balcon'],
  [/\b(garden|jardin)\b/i, 'Jardin'],
  [/\b(kitchen|cuisine)\b/i, 'Cuisine équipée'],
  [/\b(washer|washing machine|lave-linge|machine à laver)\b/i, 'Lave-linge'],
  [/\b(tv|television|netflix|smart tv)\b/i, 'Smart TV'],
  [/\b(elevator|ascenseur|lift)\b/i, 'Ascenseur'],
  [/\b(fireplace|cheminée)\b/i, 'Cheminée'],
  [/\b(jacuzzi|hot tub|spa)\b/i, 'Jacuzzi / Spa'],
  [/\b(hammam)\b/i, 'Hammam'],
  [/\b(security|sécurité|concierge|24\/7)\b/i, 'Sécurité / Conciergerie'],
  [/\b(bbq|barbecue|grill)\b/i, 'Barbecue'],
];

/**
 * Instant client-side parser for text copied directly from an Airbnb listing page
 * (works even when Airbnb blocks automated server requests).
 */
export function parsePastedAirbnbText(raw: string, sourceUrl = ''): ParsedListingDraft {
  const clean = raw.replace(/\r\n/g, '\n').trim();
  const lines = clean
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !/^(share|save|partager|enregistrer|skip to content|airbnb)$/i.test(l));

  const firstTitle = lines[0]?.replace(/\s*[-|–]\s*Airbnb.*$/i, '').slice(0, 140);

  let type: PropertyType = 'apartment';
  if (
    /(chambre\s+priv[eé]e|private\s+room|room\s+in\s+(?:a\s+)?(?:shared|apartment|flat|home|house)|chambre\s+(?:dans\s+un\s+)?appartement\s+partag[eé]|shared\s+apartment|colocation|logement\s+partag[eé])/i.test(
      clean
    )
  ) {
    type = 'private_room';
  } else if (/\b(villa|riad|dar|maison|house|chalet)\b/i.test(clean)) type = 'villa';
  else if (/\b(studio|loft)\b/i.test(clean)) type = 'studio';

  let city: string | undefined;
  for (const c of KNOWN_CITIES) {
    if (new RegExp(`\\b${c}\\b`, 'i').test(clean)) {
      city = c === 'Tangier' ? 'Tanger' : c === 'Fes' ? 'Fès' : c;
      break;
    }
  }

  let neighborhood: string | undefined;
  for (const n of KNOWN_NEIGHBORHOODS) {
    if (new RegExp(`\\b${n}\\b`, 'i').test(clean)) {
      neighborhood = n === 'Gueliz' ? 'Guéliz' : n === 'Medina' ? 'Médina' : n;
      break;
    }
  }

  const guestsM = clean.match(/(\d{1,2})\s*(?:guests?|voyageurs?|pers\.?|people)/i);
  const roomsM = clean.match(/(\d{1,2})\s*(?:bedrooms?|chambres?)/i);
  const sqmM = clean.match(/(\d{2,4})\s*(?:m²|m2|sqm)/i);

  // Price parsing (MAD / € / $)
  let nightlyRateMad: number | undefined;
  const madM = clean.match(/(\d[\d\s,.]{1,7})\s*(?:MAD|DH)\b/i);
  const eurM = clean.match(/(?:€|EUR)\s*(\d[\d\s,.]{1,6})|(\d[\d\s,.]{1,6})\s*(?:€|EUR)/i);
  const usdM = clean.match(/(?:\$|USD)\s*(\d[\d\s,.]{1,6})|(\d[\d\s,.]{1,6})\s*USD/i);

  const parseNum = (s: string) => Number(s.replace(/[\s,]/g, ''));
  if (madM?.[1]) {
    const val = parseNum(madM[1]);
    if (val >= 100 && val <= 100000) nightlyRateMad = Math.round(val);
  } else if (eurM?.[1] || eurM?.[2]) {
    const val = parseNum(eurM[1] || eurM[2]);
    if (val >= 20 && val <= 10000) nightlyRateMad = Math.round(val * 10.85);
  } else if (usdM?.[1] || usdM?.[2]) {
    const val = parseNum(usdM[1] || usdM[2]);
    if (val >= 20 && val <= 10000) nightlyRateMad = Math.round(val * 10);
  }

  const amenities: string[] = [];
  for (const [re, label] of AMENITY_RULES) {
    if (re.test(clean) && !amenities.includes(label)) amenities.push(label);
  }

  const imgM = clean.match(/https:\/\/a\d+\.muscache\.com\/im\/pictures\/[^\s"'<>]+/i);

  const notes = [clean.slice(0, 1200), sourceUrl.trim() ? `Airbnb: ${sourceUrl.trim()}` : '']
    .filter(Boolean)
    .join('\n\n')
    .slice(0, 1800);

  return {
    name: firstTitle || undefined,
    type,
    city,
    neighborhood,
    rooms: roomsM ? Math.min(40, Math.max(1, Number(roomsM[1]))) : undefined,
    maxGuests: guestsM ? Math.min(50, Math.max(1, Number(guestsM[1]))) : undefined,
    surfaceSqm: sqmM ? Math.min(5000, Math.max(15, Number(sqmM[1]))) : undefined,
    nightlyRateMad,
    amenities,
    notes,
    imageUrl: imgM?.[0],
  };
}
