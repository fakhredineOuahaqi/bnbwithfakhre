export type HouseRuleCategory = 'access' | 'energy' | 'interior' | 'outdoor' | 'checkout';

export interface HouseRuleItem {
  id: string;
  category: HouseRuleCategory;
  titleFr: string;
  titleEn: string;
  textFr: string;
  textEn: string;
  critical: boolean;
  defaultSelected: boolean;
}

export const HOUSE_RULES_CATALOG: HouseRuleItem[] = [
  {
    id: 'no_unauthorized_guests',
    category: 'access',
    titleFr: 'Aucun invité non autorisé',
    titleEn: 'No unauthorized guests',
    textFr: 'Seuls les voyageurs inscrits au contrat (CIN/Passeport vérifiée) sont admis.',
    textEn: 'Only guests listed on this contract (verified ID) may enter or stay.',
    critical: true,
    defaultSelected: true,
  },
  {
    id: 'no_parties_events',
    category: 'access',
    titleFr: 'Fêtes interdites',
    titleEn: 'No parties or events',
    textFr: 'Aucune fête ou soirée sans accord écrit préalable.',
    textEn: 'No parties or events without prior written approval.',
    critical: true,
    defaultSelected: true,
  },
  {
    id: 'moroccan_law_couples',
    category: 'access',
    titleFr: 'Conformité légale (Maroc)',
    titleEn: 'Morocco legal compliance',
    textFr: 'Pièce d’identité obligatoire pour chaque adulte ; acte de mariage si requis par la résidence.',
    textEn: 'Valid ID required for all adults; marriage certificate if required by local rules.',
    critical: false,
    defaultSelected: false,
  },
  {
    id: 'quiet_hours',
    category: 'access',
    titleFr: 'Calme (22h30 – 08h00)',
    titleEn: 'Quiet hours (10:30 PM – 8 AM)',
    textFr: 'Respect du voisinage et silence sur les terrasses après 22h30.',
    textEn: 'Please keep noise down on terraces and shared areas after 10:30 PM.',
    critical: false,
    defaultSelected: true,
  },
  {
    id: 'lights_ac_off',
    category: 'energy',
    titleFr: 'Éteindre lumières & clim',
    titleEn: 'Turn off lights & A/C',
    textFr: 'Éteignez clim, chauffage et lumières à chaque sortie et au départ.',
    textEn: 'Turn off A/C, heating, and lights every time you go out and at check-out.',
    critical: true,
    defaultSelected: true,
  },
  {
    id: 'lock_doors_windows',
    category: 'energy',
    titleFr: 'Fermer portes & fenêtres',
    titleEn: 'Lock doors & windows',
    textFr: 'Verrouillez portes, baies et fenêtres en quittant le logement.',
    textEn: 'Lock all doors, sliders, and windows whenever you leave.',
    critical: false,
    defaultSelected: true,
  },
  {
    id: 'keys_access_cards',
    category: 'energy',
    titleFr: 'Clés & badges',
    titleEn: 'Keys & access fobs',
    textFr: 'Duplication interdite. Perte facturée dès 300 MAD.',
    textEn: 'No copies allowed. Lost keys/fobs charged from 300 MAD.',
    critical: false,
    defaultSelected: true,
  },
  {
    id: 'no_smoking_indoor',
    category: 'interior',
    titleFr: 'Non-fumeur à l’intérieur',
    titleEn: 'No smoking indoors',
    textFr: 'Cigarette, chicha et vape uniquement en terrasse avec cendrier.',
    textEn: 'No cigarettes, shisha, or vaping inside — terraces only.',
    critical: true,
    defaultSelected: true,
  },
  {
    id: 'no_pets',
    category: 'interior',
    titleFr: 'Animaux non admis',
    titleEn: 'No pets allowed',
    textFr: 'Les animaux de compagnie ne sont pas acceptés.',
    textEn: 'Pets are not permitted on the property.',
    critical: false,
    defaultSelected: false,
  },
  {
    id: 'furniture_linens',
    category: 'interior',
    titleFr: 'Mobilier & linge',
    titleEn: 'Furniture & linens',
    textFr: 'Signalez tout dégât ; ne sortez pas les serviettes de bain à l’extérieur.',
    textEn: 'Report any damage promptly; keep indoor towels inside.',
    critical: false,
    defaultSelected: true,
  },
  {
    id: 'trash_checkout_tidy',
    category: 'interior',
    titleFr: 'Ordures & cuisine propre',
    titleEn: 'Trash & tidy check-out',
    textFr: 'Sortez les sacs poubelles et laissez la cuisine rangée avant le départ.',
    textEn: 'Dispose of trash and leave the kitchen tidy at check-out.',
    critical: false,
    defaultSelected: false,
  },
  {
    id: 'pool_safety',
    category: 'outdoor',
    titleFr: 'Sécurité piscine',
    titleEn: 'Pool safety',
    textFr: 'Douche avant baignade, pas de verre près du bassin, enfants surveillés.',
    textEn: 'Shower first, no glass by the pool, supervise children.',
    critical: false,
    defaultSelected: false,
  },
  {
    id: 'bbq_outdoor_lights',
    category: 'outdoor',
    titleFr: 'Barbecue & extérieurs',
    titleEn: 'BBQ & outdoor lights',
    textFr: 'Éteignez barbecue, brasero et éclairages jardin après usage.',
    textEn: 'Turn off BBQ, fire pit, and garden lights after use.',
    critical: false,
    defaultSelected: false,
  },
  {
    id: 'parking_rules',
    category: 'outdoor',
    titleFr: 'Stationnement réservé',
    titleEn: 'Designated parking',
    textFr: 'Utilisez uniquement la place prévue sans bloquer les voisins.',
    textEn: 'Use the assigned spot only without blocking neighbors.',
    critical: false,
    defaultSelected: false,
  },
  {
    id: 'checkin_checkout_times',
    category: 'checkout',
    titleFr: 'Arrivée 15h · Départ 11h',
    titleEn: 'Check-in 3 PM · Out 11 AM',
    textFr: 'Tout départ tardif non validé pourra être facturé.',
    textEn: 'Unauthorized late check-outs may incur a fee.',
    critical: false,
    defaultSelected: true,
  },
  {
    id: 'deposit_and_damages',
    category: 'checkout',
    titleFr: 'Caution & dégradations',
    titleEn: 'Deposit & damages',
    textFr: 'La caution couvre tout dégât, perte de clé ou violation grave des règles.',
    textEn: 'Deposit covers damages, lost keys, or serious rule violations.',
    critical: true,
    defaultSelected: true,
  },
];

const HOUSE_RULE_MAP = new Map<string, HouseRuleItem>(
  HOUSE_RULES_CATALOG.map((rule) => [rule.id, rule])
);

export function resolveHouseRulesByIds(rawIds: unknown): HouseRuleItem[] {
  if (!Array.isArray(rawIds)) return [];
  const seen = new Set<string>();
  const resolved: HouseRuleItem[] = [];
  for (const raw of rawIds) {
    const id = typeof raw === 'string' ? raw.trim() : '';
    if (!id || seen.has(id)) continue;
    const found = HOUSE_RULE_MAP.get(id);
    if (found) {
      seen.add(id);
      resolved.push(found);
    }
  }
  return resolved;
}

export function normalizeStoredHouseRules(raw: unknown): HouseRuleItem[] {
  if (!Array.isArray(raw)) return [];
  const out: HouseRuleItem[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item === 'string') {
      const found = HOUSE_RULE_MAP.get(item.trim());
      if (found && !seen.has(found.id)) {
        seen.add(found.id);
        out.push(found);
      }
      continue;
    }
    if (item && typeof item === 'object') {
      const rec = item as Record<string, unknown>;
      const id = typeof rec.id === 'string' ? rec.id.trim() : '';
      if (!id || seen.has(id)) continue;
      const catalog = HOUSE_RULE_MAP.get(id);
      if (catalog) {
        seen.add(catalog.id);
        out.push(catalog);
      }
    }
  }
  return out;
}

export function maskIdNumber(raw: string | null | undefined): string {
  const clean = (raw || '').trim();
  if (!clean) return '';
  if (clean.length <= 3) return '•••';
  return `••••${clean.slice(-3)}`;
}
