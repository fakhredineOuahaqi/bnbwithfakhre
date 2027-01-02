import type { HouseRuleCategory, HouseRuleItem, Language } from '../types';

export const HOUSE_RULES_CATALOG: HouseRuleItem[] = [
  {
    id: 'no_unauthorized_guests',
    category: 'access',
    titleFr: 'Aucun invité non autorisé',
    titleEn: 'No unauthorized guests',
    titleAr: 'يُمنع دخول الضيوف غير المصرَّح بهم',
    textFr: 'Seuls les voyageurs inscrits au contrat (CIN/Passeport vérifiée) sont admis.',
    textEn: 'Only guests listed on this contract (verified ID) may enter or stay.',
    textAr: 'لا يُسمح بالدخول أو الإقامة إلا للنزلاء المسجلين في هذا العقد بعد التحقق من هويتهم.',
    critical: true,
    defaultSelected: true,
  },
  {
    id: 'no_parties_events',
    category: 'access',
    titleFr: 'Fêtes interdites',
    titleEn: 'No parties or events',
    titleAr: 'يُمنع تنظيم الحفلات والمناسبات',
    textFr: 'Aucune fête ou soirée sans accord écrit préalable.',
    textEn: 'No parties or events without prior written approval.',
    textAr: 'يُمنع إقامة أي حفلة أو تجمع صاخب دون موافقة خطية مسبقة من المالك.',
    critical: true,
    defaultSelected: true,
  },
  {
    id: 'moroccan_law_couples',
    category: 'access',
    titleFr: 'Conformité légale (Maroc)',
    titleEn: 'Morocco legal compliance',
    titleAr: 'الالتزام بالقانون المغربي',
    textFr: 'Pièce d’identité obligatoire pour chaque adulte ; acte de mariage si requis par la résidence.',
    textEn: 'Valid ID required for all adults; marriage certificate if required by local rules.',
    textAr: 'بطاقة الهوية الوطنية أو جواز السفر إلزامي لكل بالغ؛ وعقد الزواج عند اقتضاء القانون أو نظام الإقامة.',
    critical: false,
    defaultSelected: false,
  },
  {
    id: 'quiet_hours',
    category: 'access',
    titleFr: 'Calme (22h30 – 08h00)',
    titleEn: 'Quiet hours (10:30 PM – 8 AM)',
    titleAr: 'أوقات الهدوء (22:30 – 08:00)',
    textFr: 'Respect du voisinage et silence sur les terrasses après 22h30.',
    textEn: 'Please keep noise down on terraces and shared areas after 10:30 PM.',
    textAr: 'يرجى احترام الجيران والحفاظ على الهدوء في الشرفات والمساحات المشتركة بعد الساعة 22:30.',
    critical: false,
    defaultSelected: true,
  },
  {
    id: 'lights_ac_off',
    category: 'energy',
    titleFr: 'Éteindre lumières & clim',
    titleEn: 'Turn off lights & A/C',
    titleAr: 'إطفاء الأضواء والتكييف',
    textFr: 'Éteignez clim, chauffage et lumières à chaque sortie et au départ.',
    textEn: 'Turn off A/C, heating, and lights every time you go out and at check-out.',
    textAr: 'يرجى إطفاء المكيف والتدفئة والأضواء في كل مرة تغادر فيها المسكن وعند تسجيل المغادرة.',
    critical: true,
    defaultSelected: true,
  },
  {
    id: 'lock_doors_windows',
    category: 'energy',
    titleFr: 'Fermer portes & fenêtres',
    titleEn: 'Lock doors & windows',
    titleAr: 'إغلاق الأبواب والنوافذ',
    textFr: 'Verrouillez portes, baies et fenêtres en quittant le logement.',
    textEn: 'Lock all doors, sliders, and windows whenever you leave.',
    textAr: 'يرجى إحكام إغلاق جميع الأبواب والنوافذ عند مغادرة العقار.',
    critical: false,
    defaultSelected: true,
  },
  {
    id: 'keys_access_cards',
    category: 'energy',
    titleFr: 'Clés & badges',
    titleEn: 'Keys & access fobs',
    titleAr: 'المفاتيح وبطاقات الدخول',
    textFr: 'Duplication interdite. Perte facturée dès 300 MAD.',
    textEn: 'No copies allowed. Lost keys/fobs charged from 300 MAD.',
    textAr: 'يُمنع نسخ المفاتيح. في حالة الضياع تُحتسب رسوم الاستبدال ابتداءً من 300 د.م.',
    critical: false,
    defaultSelected: true,
  },
  {
    id: 'no_smoking_indoor',
    category: 'interior',
    titleFr: 'Non-fumeur à l’intérieur',
    titleEn: 'No smoking indoors',
    titleAr: 'يُمنع التدخين داخل المسكن',
    textFr: 'Cigarette, chicha et vape uniquement en terrasse avec cendrier.',
    textEn: 'No cigarettes, shisha, or vaping inside — terraces only.',
    textAr: 'يُسمح بالتدخين أو الشيشة أو السجائر الإلكترونية في الشرفة الخارجية فقط.',
    critical: true,
    defaultSelected: true,
  },
  {
    id: 'no_pets',
    category: 'interior',
    titleFr: 'Animaux non admis',
    titleEn: 'No pets allowed',
    titleAr: 'لا يُسمح باصطحاب الحيوانات الأليفة',
    textFr: 'Les animaux de compagnie ne sont pas acceptés.',
    textEn: 'Pets are not permitted on the property.',
    textAr: 'لا يُسمح بوجود الحيوانات الأليفة داخل العقار.',
    critical: false,
    defaultSelected: false,
  },
  {
    id: 'furniture_linens',
    category: 'interior',
    titleFr: 'Mobilier & linge',
    titleEn: 'Furniture & linens',
    titleAr: 'الأثاث والمفروشات',
    textFr: 'Signalez tout dégât ; ne sortez pas les serviettes de bain à l’extérieur.',
    textEn: 'Report any damage promptly; keep indoor towels inside.',
    textAr: 'يرجى الإبلاغ فورًا عن أي ضرر، وعدم إخراج مناشف الحمام إلى خارج المسكن.',
    critical: false,
    defaultSelected: true,
  },
  {
    id: 'trash_checkout_tidy',
    category: 'interior',
    titleFr: 'Ordures & cuisine propre',
    titleEn: 'Trash & tidy check-out',
    titleAr: 'النظافة والنفايات عند المغادرة',
    textFr: 'Sortez les sacs poubelles et laissez la cuisine rangée avant le départ.',
    textEn: 'Dispose of trash and leave the kitchen tidy at check-out.',
    textAr: 'يرجى إخراج أكياس القمامة وترك المطبخ مرتبًا قبل المغادرة.',
    critical: false,
    defaultSelected: false,
  },
  {
    id: 'pool_safety',
    category: 'outdoor',
    titleFr: 'Sécurité piscine',
    titleEn: 'Pool safety',
    titleAr: 'السلامة حول المسبح',
    textFr: 'Douche avant baignade, pas de verre près du bassin, enfants surveillés.',
    textEn: 'Shower first, no glass by the pool, supervise children.',
    textAr: 'الاستحمام قبل السباحة، منع الأواني الزجاجية قرب المسبح، ومراقبة الأطفال باستمرار.',
    critical: false,
    defaultSelected: false,
  },
  {
    id: 'bbq_outdoor_lights',
    category: 'outdoor',
    titleFr: 'Barbecue & extérieurs',
    titleEn: 'BBQ & outdoor lights',
    titleAr: 'الشواء والإضاءة الخارجية',
    textFr: 'Éteignez barbecue, brasero et éclairages jardin après usage.',
    textEn: 'Turn off BBQ, fire pit, and garden lights after use.',
    textAr: 'يرجى إطفاء الشواية والموقد وإضاءة الحديقة بعد الانتهاء من الاستخدام.',
    critical: false,
    defaultSelected: false,
  },
  {
    id: 'parking_rules',
    category: 'outdoor',
    titleFr: 'Stationnement réservé',
    titleEn: 'Designated parking',
    titleAr: 'موقف السيارات المخصص',
    textFr: 'Utilisez uniquement la place prévue sans bloquer les voisins.',
    textEn: 'Use the assigned spot only without blocking neighbors.',
    textAr: 'استعمل المكان المخصص لركن السيارة فقط دون عرقلة حركة الجيران.',
    critical: false,
    defaultSelected: false,
  },
  {
    id: 'checkin_checkout_times',
    category: 'checkout',
    titleFr: 'Arrivée 15h · Départ 12h',
    titleEn: 'Check-in 3 PM · Out 12 PM',
    titleAr: 'الدخول 15:00 · المغادرة 12:00',
    textFr: 'Tout départ tardif non validé pourra être facturé.',
    textEn: 'Unauthorized late check-outs may incur a fee.',
    textAr: 'أي تأخير في المغادرة دون موافقة مسبقة قد تترتب عليه رسوم إضافية.',
    critical: false,
    defaultSelected: true,
  },
  {
    id: 'deposit_and_damages',
    category: 'checkout',
    titleFr: 'Caution & dégradations',
    titleEn: 'Deposit & damages',
    titleAr: 'الضمان المالي والأضرار',
    textFr: 'La caution couvre tout dégât, perte de clé ou violation grave des règles.',
    textEn: 'Deposit covers damages, lost keys, or serious rule violations.',
    textAr: 'يغطي الضمان المالي أي أضرار أو ضياع للمفاتيح أو مخالفة جسيمة لقواعد الإقامة.',
    critical: true,
    defaultSelected: true,
  },
];

export const HOUSE_RULES_BY_ID = new Map(HOUSE_RULES_CATALOG.map((r) => [r.id, r]));

export function getLocalizedHouseRule(
  rule: HouseRuleItem,
  lang: Language
): { title: string; text: string } {
  const catalogMatch = HOUSE_RULES_BY_ID.get(rule.id);
  if (lang === 'ar') {
    return {
      title: rule.titleAr || catalogMatch?.titleAr || rule.titleFr || rule.titleEn,
      text: rule.textAr || catalogMatch?.textAr || rule.textFr || rule.textEn,
    };
  }
  if (lang === 'fr') {
    return { title: rule.titleFr || catalogMatch?.titleFr || rule.titleEn, text: rule.textFr || catalogMatch?.textFr || rule.textEn };
  }
  return { title: rule.titleEn || catalogMatch?.titleEn || rule.titleFr, text: rule.textEn || catalogMatch?.textEn || rule.textFr };
}

export const HOUSE_RULE_CATEGORY_META: Record<
  HouseRuleCategory,
  { labelFr: string; labelEn: string; labelAr: string }
> = {
  access: { labelFr: 'Accès & Invités', labelEn: 'Access & Guests', labelAr: 'الدخول والضيوف' },
  energy: { labelFr: 'Énergie & Sécurité', labelEn: 'Energy & Safety', labelAr: 'الطاقة والسلامة' },
  interior: { labelFr: 'Intérieur & Hygiène', labelEn: 'Interior & Care', labelAr: 'الداخل والنظافة' },
  outdoor: { labelFr: 'Piscine & Extérieur', labelEn: 'Pool & Outdoors', labelAr: 'المسبح والخارج' },
  checkout: { labelFr: 'Horaires & Caution', labelEn: 'Schedule & Deposit', labelAr: 'المواعيد والضمان' },
};

export interface HouseRulePreset {
  id: string;
  labelFr: string;
  labelEn: string;
  labelAr: string;
  ruleIds: string[];
}

export const HOUSE_RULE_PRESETS: HouseRulePreset[] = [
  {
    id: 'villa_marrakech',
    labelFr: 'Villa Marrakech',
    labelEn: 'Marrakech Villa',
    labelAr: 'فيلا مراكش',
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
    labelAr: 'شقة / ستوديو',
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
    labelAr: 'إقامة عائلية / طويلة',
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
    labelAr: 'جميع القواعد (صارم)',
    ruleIds: HOUSE_RULES_CATALOG.map((r) => r.id),
  },
];

export const DEFAULT_HOUSE_RULE_IDS = HOUSE_RULES_CATALOG.filter(
  (r) => r.defaultSelected
).map((r) => r.id);

export const DATA_PROTECTION_NOTICE = {
  titleFr: 'Vos données d’identité (CIN / Passeport) sont protégées',
  titleEn: 'Your ID Data (CIN / Passport) Is Protected',
  titleAr: 'بيانات هويتك (البطاقة الوطنية / جواز السفر) محمية بالكامل',
  bodyFr:
    'Votre pièce d’identité (CIN ou Passeport) est traitée comme une donnée strictement confidentielle, conformément à la Loi marocaine n° 09-08. MarrakechHost ne stocke aucune photo ni aucun document brut de votre pièce d’identité dans sa base de données PostgreSQL : le scan et le traitement sécurisé des documents sont pris en charge directement par notre partenaire de vérification KYC (ID Analyzer) via connexion chiffrée (HTTPS/TLS). Seul le résultat de vérification (statut, numéro masqué et validation) est transmis à MarrakechHost pour vos obligations légales de séjour. Aucune donnée n’est vendue ni partagée avec des tiers commerciaux.',
  bodyEn:
    'Your national ID (CIN) or passport is treated as strictly confidential personal data, aligned with Moroccan Law n° 09-08. MarrakechHost does not store raw ID photos or document files in its PostgreSQL database: verification and document handling are processed directly by our certified KYC partner (ID Analyzer) over encrypted HTTPS/TLS. Only the verification result (status, masked number, and confirmation) is returned to MarrakechHost for legal stay compliance. Zero data is sold or shared with commercial third parties.',
  bodyAr:
    'تُعالَج وثيقة هويتك (البطاقة الوطنية للتعريف أو جواز السفر) باعتبارها معطيات شخصية سرية للغاية وفقًا لمقتضيات القانون المغربي رقم \u206609-08\u2069. لا تخزّن منصة مراكش هوست أي صور خام أو ملفات أصلية لوثيقة الهوية في قاعدة بياناتها PostgreSQL: بل تتم عملية الفحص والتحقق بشكل مشفر ومباشر عبر شريكنا المعتمد (ID Analyzer) عبر بروتوكول HTTPS/TLS. ولا يصل إلى المنصة سوى نتيجة التحقق (الحالة، الرقم المقنَّع، والتأكيد) لأغراض الامتثال القانوني للإقامة فقط. ولا يتم بيع أي بيانات أو مشاركتها مع أي أطراف تجارية.',
  consentFr:
    'J’ai pris connaissance que ma CIN / mon Passeport est traité par notre partenaire KYC sécurisé (non stocké dans la base PostgreSQL de MarrakechHost), uniquement pour la vérification légale de mon séjour.',
  consentEn:
    'I acknowledge that my CIN / Passport is processed by our secure KYC partner (not stored in MarrakechHost’s PostgreSQL database), strictly for legal verification of my stay.',
  consentAr:
    'أُقرّ بعلمي بأن بطاقتي الوطنية أو جواز سفري يُعالَج عبر شريك التحقق الأمني المعتمد (دون تخزين الصورة في قاعدة بيانات مراكش هوست)، وذلك حصرًا لأغراض التحقق القانوني من إقامتي.',
};
