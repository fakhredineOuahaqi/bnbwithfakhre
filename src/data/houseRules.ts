import type { HouseRuleCategory, HouseRuleItem } from '../types';

export const HOUSE_RULES_CATALOG: HouseRuleItem[] = [
  {
    id: 'no_unauthorized_guests',
    category: 'access',
    titleFr: 'Aucun invité non autorisé',
    titleEn: 'No unauthorized guests',
    textFr:
      'Seuls les voyageurs déclarés au contrat et enregistrés (CIN / Passeport) sont autorisés à entrer ou séjourner dans le logement.',
    textEn:
      'Only guests declared on this contract and verified with a valid ID (CIN / Passport) may enter or stay at the property.',
    critical: true,
    defaultSelected: true,
  },
  {
    id: 'no_parties_events',
    category: 'access',
    titleFr: 'Fêtes & événements interdits',
    titleEn: 'No parties or events',
    textFr:
      'Les fêtes, soirées bruyantes et rassemblements sont strictement interdits sans accord écrit préalable de Menzil.',
    textEn:
      'Parties, loud gatherings, and events are strictly prohibited without prior written approval from Menzil.',
    critical: true,
    defaultSelected: true,
  },
  {
    id: 'moroccan_law_couples',
    category: 'access',
    titleFr: 'Conformité réglementaire locale (Maroc)',
    titleEn: 'Local regulatory compliance (Morocco)',
    textFr:
      'Conformément à la réglementation applicable au Maroc, chaque occupant majeur doit présenter une pièce d’identité valide ; un acte de mariage peut être exigé pour les couples résidents marocains selon le règlement de l’établissement.',
    textEn:
      'In accordance with Moroccan hospitality regulations, all adult occupants must present valid ID; a marriage certificate may be required for Moroccan resident couples where applicable.',
    critical: false,
    defaultSelected: false,
  },
  {
    id: 'quiet_hours',
    category: 'access',
    titleFr: 'Heures calmes (22h30 – 08h00)',
    titleEn: 'Quiet hours (10:30 PM – 8:00 AM)',
    textFr:
      'Merci de respecter la tranquillité du voisinage sur les terrasses, jardins et parties communes entre 22h30 et 08h00.',
    textEn:
      'Please respect neighbors and keep noise to a minimum on terraces, gardens, and shared spaces between 10:30 PM and 8:00 AM.',
    critical: false,
    defaultSelected: true,
  },
  {
    id: 'lights_ac_off',
    category: 'energy',
    titleFr: 'Éteindre lumières & climatisation en sortant',
    titleEn: 'Turn off lights & A/C when leaving',
    textFr:
      'Merci d’éteindre systématiquement la climatisation, le chauffage et toutes les lumières à chaque sortie du logement ainsi qu’au départ.',
    textEn:
      'Please switch off all air conditioning, heating, and lights every time you step outside the property and at check-out.',
    critical: true,
    defaultSelected: true,
  },
  {
    id: 'lock_doors_windows',
    category: 'energy',
    titleFr: 'Fermer portes, baies & fenêtres',
    titleEn: 'Lock doors & close windows',
    textFr:
      'Veuillez verrouiller toutes les portes, baies vitrées et fenêtres à chaque sortie pour la sécurité du logement.',
    textEn:
      'Please lock all doors, patio sliders, and windows every time you leave the property for security.',
    critical: false,
    defaultSelected: true,
  },
  {
    id: 'keys_access_cards',
    category: 'energy',
    titleFr: 'Clés, badges & télécommandes',
    titleEn: 'Keys, badges & gate remotes',
    textFr:
      'Les clés et badges d’accès ne doivent pas être dupliqués. Toute perte sera facturée au coût de remplacement (300 MAD minimum).',
    textEn:
      'Keys and access fobs may not be duplicated. Lost items are charged at replacement cost (minimum 300 MAD).',
    critical: false,
    defaultSelected: true,
  },
  {
    id: 'no_smoking_indoor',
    category: 'interior',
    titleFr: 'Non-fumeur à l’intérieur',
    titleEn: 'No smoking indoors',
    textFr:
      'Il est strictement interdit de fumer (cigarettes, chicha, vapotage) à l’intérieur. Utilisez uniquement les terrasses ou balcons avec cendrier.',
    textEn:
      'Smoking (cigarettes, shisha, vaping) is strictly prohibited indoors. Please use terraces or balconies with ashtrays.',
    critical: true,
    defaultSelected: true,
  },
  {
    id: 'no_pets',
    category: 'interior',
    titleFr: 'Animaux non admis',
    titleEn: 'No pets allowed',
    textFr:
      'Pour des raisons d’hygiène et d’allergies, les animaux de compagnie ne sont pas autorisés dans ce logement.',
    textEn:
      'For allergy and maintenance reasons, pets are not permitted in this property.',
    critical: false,
    defaultSelected: false,
  },
  {
    id: 'furniture_linens',
    category: 'interior',
    titleFr: 'Respect du mobilier & du linge',
    titleEn: 'Care for furniture & linens',
    textFr:
      'Merci de signaler immédiatement tout dégât accidentel et de ne pas emporter les serviettes de bain intérieures vers la piscine ou l’extérieur.',
    textEn:
      'Please report any accidental damage promptly and keep indoor bath towels inside rather than taking them to the pool or outdoors.',
    critical: false,
    defaultSelected: true,
  },
  {
    id: 'trash_checkout_tidy',
    category: 'interior',
    titleFr: 'Ordures & vaisselle avant départ',
    titleEn: 'Trash & tidy check-out',
    textFr:
      'Merci de déposer les sacs poubelles dans l’espace prévu et de laisser la cuisine dans un état correct avant le départ.',
    textEn:
      'Please dispose of trash bags in the designated area and leave the kitchen reasonably tidy before check-out.',
    critical: false,
    defaultSelected: false,
  },
  {
    id: 'pool_safety',
    category: 'outdoor',
    titleFr: 'Sécurité piscine & bassin',
    titleEn: 'Pool safety & rules',
    textFr:
      'Douche obligatoire avant la baignade, aucun verre en verre autour du bassin et surveillance constante des enfants.',
    textEn:
      'Please shower before swimming, no glassware around the pool deck, and children must be supervised at all times.',
    critical: false,
    defaultSelected: false,
  },
  {
    id: 'bbq_outdoor_lights',
    category: 'outdoor',
    titleFr: 'Barbecue & éclairage extérieur',
    titleEn: 'BBQ & outdoor lighting',
    textFr:
      'Merci d’éteindre le barbecue, le brasero et les éclairages jardin / piscine après utilisation ou avant de dormir.',
    textEn:
      'Please extinguish any BBQ or fire pit and turn off garden/pool lighting after use or before going to sleep.',
    critical: false,
    defaultSelected: false,
  },
  {
    id: 'parking_rules',
    category: 'outdoor',
    titleFr: 'Stationnement réservé',
    titleEn: 'Designated parking',
    textFr:
      'Utilisez uniquement la place de stationnement attribuée sans gêner les accès voisins ni les issues de secours.',
    textEn:
      'Park strictly in the assigned space without blocking neighbor driveways or emergency access.',
    critical: false,
    defaultSelected: false,
  },
  {
    id: 'checkin_checkout_times',
    category: 'checkout',
    titleFr: 'Horaires check-in / check-out',
    titleEn: 'Check-in & check-out times',
    textFr:
      'Arrivée à partir de 15h00 et départ avant 11h00. Tout départ tardif non validé pourra faire l’objet d’un supplément.',
    textEn:
      'Check-in from 3:00 PM and check-out by 11:00 AM. Unauthorized late check-outs may incur an additional fee.',
    critical: false,
    defaultSelected: true,
  },
  {
    id: 'deposit_and_damages',
    category: 'checkout',
    titleFr: 'Caution & dégradations',
    titleEn: 'Deposit & damage policy',
    textFr:
      'La caution couvre les dégradations éventuelles, pertes de clés ou violations graves du règlement intérieur constatées à la sortie.',
    textEn:
      'The security deposit covers accidental damages, lost keys, or serious violations of these house rules observed at check-out.',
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
    'Votre pièce d’identité est traitée comme une donnée personnelle strictement confidentielle, conformément aux principes de la Loi marocaine n° 09-08 relative à la protection des personnes physiques à l’égard du traitement des données à caractère personnel. Elle est transmise via connexion chiffrée (HTTPS/TLS), stockée dans la base PostgreSQL sécurisée de Menzil, et jamais affichée publiquement sur ce lien. L’accès est réservé exclusivement à l’équipe autorisée Menzil pour la vérification légale du séjour et les obligations d’hébergement. Aucune donnée n’est vendue ni partagée avec des tiers commerciaux. Vous pouvez demander sa suppression après votre séjour.',
  bodyEn:
    'Your national ID (CIN) or passport is treated as strictly confidential personal data, aligned with Moroccan Law n° 09-08 data protection principles. It is transmitted over encrypted HTTPS/TLS, stored in Menzil’s access-controlled PostgreSQL database, and never exposed publicly on shared links. Access is restricted strictly to authorized Menzil administrators for legal stay verification and statutory guest registration. Your data is never sold or shared with commercial third parties, and you may request deletion after check-out.',
  consentFr:
    'J’ai pris connaissance que ma CIN / mon Passeport est une donnée personnelle protégée, utilisée uniquement pour la vérification légale de mon séjour chez Menzil.',
  consentEn:
    'I acknowledge that my CIN / Passport is protected personal data used strictly for legal verification of my stay with Menzil.',
};
