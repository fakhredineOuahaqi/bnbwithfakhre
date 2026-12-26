import type { HouseRuleCategory, HouseRuleItem } from '../types';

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

export const HOUSE_RULE_CATEGORY_META: Record<
  HouseRuleCategory,
  { labelFr: string; labelEn: string }
> = {
  access: { labelFr: 'Accès & Invités', labelEn: 'Access & Guests' },
  energy: { labelFr: 'Énergie & Sécurité', labelEn: 'Energy & Safety' },
  interior: { labelFr: 'Intérieur & Hygiène', labelEn: 'Interior & Care' },
  outdoor: { labelFr: 'Piscine & Extérieur', labelEn: 'Pool & Outdoors' },
  checkout: { labelFr: 'Horaires & Caution', labelEn: 'Schedule & Deposit' },
};

export interface HouseRulePreset {
  id: string;
  labelFr: string;
  labelEn: string;
  ruleIds: string[];
}

export const HOUSE_RULE_PRESETS: HouseRulePreset[] = [
  {
    id: 'villa_marrakech',
    labelFr: 'Villa Marrakech',
    labelEn: 'Marrakech Villa',
    ruleIds: [
      'no_unauthorized_guests',
      'no_parties_events',
      'quiet_hours',
      'lights_ac_off',
      'lock_doors_windows',
      'keys_access_cards',
      'no_smoking_indoor',
      'furniture_linens',
      'pool_safety',
      'bbq_outdoor_lights',
      'checkin_checkout_times',
      'deposit_and_damages',
    ],
  },
  {
    id: 'city_apartment',
    labelFr: 'Appartement / Studio',
    labelEn: 'Apartment / Studio',
    ruleIds: [
      'no_unauthorized_guests',
      'no_parties_events',
      'quiet_hours',
      'lights_ac_off',
      'lock_doors_windows',
      'keys_access_cards',
      'no_smoking_indoor',
      'no_pets',
      'trash_checkout_tidy',
      'checkin_checkout_times',
      'deposit_and_damages',
    ],
  },
  {
    id: 'family_stay',
    labelFr: 'Famille / Long séjour',
    labelEn: 'Family / Long Stay',
    ruleIds: [
      'no_unauthorized_guests',
      'quiet_hours',
      'lights_ac_off',
      'lock_doors_windows',
      'keys_access_cards',
      'no_smoking_indoor',
      'furniture_linens',
      'parking_rules',
      'deposit_and_damages',
    ],
  },
  {
    id: 'strict_all',
    labelFr: 'Tout inclus (Strict)',
    labelEn: 'All Rules (Strict)',
    ruleIds: HOUSE_RULES_CATALOG.map((r) => r.id),
  },
];

export const DEFAULT_HOUSE_RULE_IDS = HOUSE_RULES_CATALOG.filter(
  (r) => r.defaultSelected
).map((r) => r.id);

export const DATA_PROTECTION_NOTICE = {
  titleFr: 'Vos données d’identité (CIN / Passeport) sont protégées',
  titleEn: 'Your ID Data (CIN / Passport) Is Protected',
  bodyFr:
    'Votre pièce d’identité est traitée comme une donnée personnelle strictement confidentielle, conformément aux principes de la Loi marocaine n° 09-08 relative à la protection des personnes physiques à l’égard du traitement des données à caractère personnel. Elle est transmise via connexion chiffrée (HTTPS/TLS), stockée dans la base PostgreSQL sécurisée de MarrakechHost, et jamais affichée publiquement sur ce lien. L’accès est réservé exclusivement à l’équipe autorisée MarrakechHost pour la vérification légale du séjour et les obligations d’hébergement. Aucune donnée n’est vendue ni partagée avec des tiers commerciaux. Vous pouvez demander sa suppression après votre séjour.',
  bodyEn:
    'Your national ID (CIN) or passport is treated as strictly confidential personal data, aligned with Moroccan Law n° 09-08 data protection principles. It is transmitted over encrypted HTTPS/TLS, stored in MarrakechHost’s access-controlled PostgreSQL database, and never exposed publicly on shared links. Access is restricted strictly to authorized MarrakechHost administrators for legal stay verification and statutory guest registration. Your data is never sold or shared with commercial third parties, and you may request deletion after check-out.',
  consentFr:
    'J’ai pris connaissance que ma CIN / mon Passeport est une donnée personnelle protégée, utilisée uniquement pour la vérification légale de mon séjour chez MarrakechHost.',
  consentEn:
    'I acknowledge that my CIN / Passport is protected personal data used strictly for legal verification of my stay with MarrakechHost.',
};
