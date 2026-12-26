import type { NeonQueryFunction } from '@neondatabase/serverless';

export const SEED_EXPERIENCES = [
  {
    id: 'exp-agafay-sunset',
    title_fr: 'Coucher de soleil Agafay : Quad, Dromadaire & Dîner',
    title_en: 'Agafay Desert Sunset: Quad, Camel & Candlelit Dinner',
    category: 'desert',
    neighborhood: 'Désert d’Agafay',
    meeting_point: 'Prise en charge riad / hôtel à Marrakech',
    duration_label: '5h30',
    price_mad: 650,
    rating: 4.9,
    review_count: 342,
    max_guests: 16,
    summary_fr: 'Traversez le désert minéral d’Agafay au coucher du soleil, thé à la menthe sous tente berbère et dîner 3 plats aux chandelles avec spectacle de feu.',
    summary_en: 'Ride across the golden stone dunes of Agafay at dusk, sip mint tea in a Berber camp, and savor a 3-course lantern-lit dinner with live fire show.',
    highlights_fr: ['Transport A/R climatisé', 'Balade quad 1h + dromadaire', 'Dîner marocain 3 plats', 'Musique Gnawa live'],
    highlights_en: ['Round-trip AC transfer', '1h quad ride + camel trek', '3-course Moroccan dinner', 'Live Gnawa music'],
    available_times: ['15:30', '16:30', '17:00'],
    image_url: 'asset:marrakech-agafay-sunset',
    map_url: 'https://www.google.com/maps/search/?api=1&query=Agafay+Desert+Marrakech',
    is_featured: true,
  },
  {
    id: 'exp-balloon-atlas',
    title_fr: 'Vol en Montgolfière à l’Aube & Petit-Déjeuner Berbère',
    title_en: 'Sunrise Hot Air Balloon over Palmeraie & Atlas',
    category: 'air',
    neighborhood: 'Palmeraie',
    meeting_point: 'Navette 4x4 devant votre logement',
    duration_label: '4h',
    price_mad: 1950,
    rating: 5.0,
    review_count: 218,
    max_guests: 12,
    summary_fr: 'Survolez les palmeraies rouges et les contreforts de l’Atlas enneigé au lever du soleil, suivi d’un petit-déjeuner berbère fraîchement préparé.',
    summary_en: 'Drift above red-earth palm oases and snow-dusted High Atlas peaks at first light, followed by a warm Berber camp breakfast.',
    highlights_fr: ['Vol 50 min avec pilote certifié', 'Transfert 4x4 inclus', 'Petit-déjeuner berbère', 'Certificat de vol'],
    highlights_en: ['50-min certified flight', '4x4 sunrise pickup', 'Berber camp breakfast', 'Flight certificate'],
    available_times: ['05:15', '05:45'],
    image_url: 'asset:marrakech-balloon-atlas',
    map_url: 'https://www.google.com/maps/search/?api=1&query=Palmeraie+Marrakech+Morocco',
    is_featured: true,
  },
  {
    id: 'exp-medina-souks',
    title_fr: 'Visite Privée Médina, Souks & Palais de la Bahia',
    title_en: 'Private Medina Souks, Artisans & Bahia Palace Tour',
    category: 'medina',
    neighborhood: 'Médina',
    meeting_point: 'Place de la Koutoubia, Marrakech',
    duration_label: '3h30',
    price_mad: 420,
    rating: 4.9,
    review_count: 486,
    max_guests: 8,
    summary_fr: 'Explorez les ruelles secrètes, ateliers d’artisans en laiton et zellige, la médersa Ben Youssef et les jardins parfumés avec un guide local agréé.',
    summary_en: 'Wander hidden zellige courtyards, brass-lamp workshops, Ben Youssef Madrasa, and spice souks with a licensed Marrakech insider guide.',
    highlights_fr: ['Guide francophone / anglophone', 'Accès coupe-file palais', 'Dégustation thé & pâtisseries', 'Adresses secrètes'],
    highlights_en: ['Licensed FR/EN local guide', 'Palace skip-the-line route', 'Mint tea & pastry stop', 'Curated artisan stops'],
    available_times: ['09:30', '14:30'],
    image_url: 'asset:marrakech-medina-souks',
    map_url: 'https://www.google.com/maps/search/?api=1&query=Bahia+Palace+Marrakech',
    is_featured: true,
  },
  {
    id: 'exp-atlas-ourika',
    title_fr: 'Vallée de l’Ourika, Cascades & Déjeuner au Bord de l’Eau',
    title_en: 'Ourika Valley Waterfalls & Berber Village Escape',
    category: 'atlas',
    neighborhood: 'Haut Atlas',
    meeting_point: 'Départ privé depuis Hivernage / Médina',
    duration_label: '7h',
    price_mad: 550,
    rating: 4.8,
    review_count: 194,
    max_guests: 10,
    summary_fr: 'Échappez à la chaleur vers l’air pur du Haut Atlas : coopérative d’argan, villages berbères en pisé, randonnée douce et tajine les pieds dans l’eau.',
    summary_en: 'Escape into cool High Atlas valleys: visit an argan women’s cooperative, hike gently to Setti Fatma waterfalls, and dine beside the mountain stream.',
    highlights_fr: ['Chauffeur privé climatisé', 'Guide de montagne inclus', 'Arrêt coopérative argan', 'Déjeuner riverside optionnel'],
    highlights_en: ['Private AC driver', 'Local mountain guide', 'Argan cooperative visit', 'Riverside lunch option'],
    available_times: ['08:30', '09:00'],
    image_url: 'asset:marrakech-atlas-valley',
    map_url: 'https://www.google.com/maps/search/?api=1&query=Ourika+Valley+Morocco',
    is_featured: true,
  },
  {
    id: 'exp-hammam-ritual',
    title_fr: 'Rituel Hammam Royal & Massage à l’Huile d’Argan',
    title_en: 'Royal Tadelakt Hammam & Argan Oil Spa Ritual',
    category: 'wellness',
    neighborhood: 'Mouassine',
    meeting_point: 'Riad Spa, Quartier Mouassine',
    duration_label: '2h',
    price_mad: 780,
    rating: 4.9,
    review_count: 163,
    max_guests: 4,
    summary_fr: 'Parenthèse hors du temps dans un riad en tadelakt éclairé aux bougies : savon noir à l’eucalyptus, gommage kessa, ghassoul et massage relaxant.',
    summary_en: 'Unwind inside a candlelit tadelakt sanctuary with eucalyptus black soap steam, kessa exfoliation, rose ghassoul mask, and 60-min argan massage.',
    highlights_fr: ['Espace privatif possible', 'Huile d’argan bio', 'Infusion fleur d’oranger', 'Peignoir & serviettes lin'],
    highlights_en: ['Private suite available', 'Organic warm argan oil', 'Orange blossom tea', 'Linen robes & sandals'],
    available_times: ['10:00', '13:00', '16:00', '19:00'],
    image_url: 'asset:marrakech-hammam-spa',
    map_url: 'https://www.google.com/maps/search/?api=1&query=Mouassine+Marrakech+Morocco',
    is_featured: true,
  },
  {
    id: 'exp-hivernage-soiree',
    title_fr: 'Sunset Rooftop Soirée : DJ Afro-House & Mocktails',
    title_en: 'Marrakech Sunset Rooftop Session & Live DJ Event',
    category: 'event',
    neighborhood: 'Hivernage',
    meeting_point: 'Terrasse Panoramique Hivernage',
    duration_label: '4h',
    price_mad: 350,
    rating: 4.8,
    review_count: 129,
    max_guests: 40,
    summary_fr: 'Rendez-vous chaque vendredi et samedi sur les toits de l’Hivernage : set Afro-House face au coucher de soleil, bouchées fusion et ambiance chic.',
    summary_en: 'Join our curated weekend sunset sessions high over Hivernage with resident Afro-House DJs, signature mocktails, and terracotta skyline views.',
    highlights_fr: ['Accès VIP réservé aux invités', '2 mocktails ou cocktails signature', 'DJ Set face à la Koutoubia', 'Mezze marocains à partager'],
    highlights_en: ['Guestlist VIP terrace entry', '2 signature drinks included', 'Sunset DJ set & skyline view', 'Shared Moroccan mezze'],
    available_times: ['18:30', '19:30'],
    image_url: 'asset:marrakech-night-event',
    map_url: 'https://www.google.com/maps/search/?api=1&query=Hivernage+Marrakech+Morocco',
    is_featured: true,
  },
];

export const SEED_RESTAURANTS = [
  {
    id: 'rest-terrasse-koutoubia',
    name: 'Dar Zellige Rooftop',
    cuisine: 'Marocaine Moderne',
    price_tier: '$$$',
    neighborhood: 'Médina · Koutoubia',
    address: 'Derb Sidi Bouloukate, Médina, Marrakech',
    hours: '12:00 – 23:30',
    phone: '+212 5 24 38 19 20',
    google_maps_url: 'https://www.google.com/maps/search/?api=1&query=Koutoubia+Mosque+Marrakech+Morocco',
    pin_x: 47,
    pin_y: 52,
    tip_fr: 'Demandez la table d’angle face à la Koutoubia à 18h15 pour le coucher de soleil.',
    tip_en: 'Ask for the corner terrace table facing the Koutoubia minaret at 6:15 PM for sunset.',
    signature_dishes: ['Souris d’agneau confite', 'Pastilla pigeon & amandes', 'Thé à la menthe fumé'],
    image_url: 'asset:marrakech-rooftop-dining',
    vip_only: false,
    is_featured: true,
  },
  {
    id: 'rest-gueliz-atelier',
    name: 'Maison Olive Guéliz',
    cuisine: 'Méditerranéenne & Grill',
    price_tier: '$$',
    neighborhood: 'Guéliz',
    address: 'Rue de la Liberté, Guéliz, Marrakech',
    hours: '12:30 – 00:00',
    phone: '+212 5 24 43 72 10',
    google_maps_url: 'https://www.google.com/maps/search/?api=1&query=Gueliz+Marrakech+Morocco',
    pin_x: 30,
    pin_y: 34,
    tip_fr: 'Notre adresse préférée à 5 min des appartements de Guéliz — brunch le dimanche.',
    tip_en: 'Our favorite bistro just 5 minutes from our Guéliz apartments — book Sunday brunch.',
    signature_dishes: ['Burrata & figues de l’Atlas', 'Loup grillé au citron confit', 'Tartelette fleur d’oranger'],
    image_url: 'asset:marrakech-gueliz-bistro',
    vip_only: false,
    is_featured: true,
  },
  {
    id: 'rest-agafay-lanterns',
    name: 'Camp des Lumières',
    cuisine: 'Table Nomade & Feu de Bois',
    price_tier: '$$$',
    neighborhood: 'Désert d’Agafay',
    address: 'Route d’Amizmiz, Km 32, Agafay',
    hours: '17:00 – 23:00',
    phone: '+212 6 61 42 88 15',
    google_maps_url: 'https://www.google.com/maps/search/?api=1&query=Agafay+Desert+Camp+Marrakech',
    pin_x: 20,
    pin_y: 78,
    tip_fr: 'Prévoir une veste légère même en été — chauffeur privé disponible depuis votre logement.',
    tip_en: 'Bring a light jacket for desert breezes — private transfer can be booked with us.',
    signature_dishes: ['Tanjia marrakchia', 'Brochettes berbères', 'Salade d’oranges à la cannelle'],
    image_url: 'asset:marrakech-agafay-sunset',
    vip_only: true,
    is_featured: true,
  },
  {
    id: 'rest-mouassine-courtyard',
    name: 'Patio des Épices',
    cuisine: 'Traditionnelle Marocaine',
    price_tier: '$$',
    neighborhood: 'Mouassine',
    address: 'Rue Mouassine, Médina, Marrakech',
    hours: '11:30 – 22:30',
    phone: '+212 5 24 39 04 51',
    google_maps_url: 'https://www.google.com/maps/search/?api=1&query=Mouassine+Fountain+Marrakech',
    pin_x: 56,
    pin_y: 44,
    tip_fr: 'Cour intérieure très calme à deux pas des souks — idéal pour déjeuner à l’ombre.',
    tip_en: 'Peaceful shaded courtyard steps from the main souks — perfect midday break.',
    signature_dishes: ['Tajine poulet citron olives', 'Zaalouk fumé', 'Briouates fromage & miel'],
    image_url: 'asset:marrakech-medina-souks',
    vip_only: false,
    is_featured: true,
  },
  {
    id: 'rest-hivernage-sky',
    name: 'Azar Sky Lounge',
    cuisine: 'Tapas & Fusion Orientale',
    price_tier: '$$$',
    neighborhood: 'Hivernage',
    address: 'Avenue Mohammed VI, Hivernage, Marrakech',
    hours: '18:00 – 01:30',
    phone: '+212 5 24 42 50 88',
    google_maps_url: 'https://www.google.com/maps/search/?api=1&query=Hivernage+Avenue+Mohammed+VI+Marrakech',
    pin_x: 38,
    pin_y: 62,
    tip_fr: 'Accès privilégié pour les voyageurs MarrakechHost le week-end avec table réservée.',
    tip_en: 'Priority weekend terrace seating when requested through your MarrakechHost concierge.',
    signature_dishes: ['Mezze royale', 'Tacos kefta safran', 'Mocktail Hibiscus Rose'],
    image_url: 'asset:marrakech-night-event',
    vip_only: true,
    is_featured: true,
  },
  {
    id: 'rest-palmeraie-garden',
    name: 'Jardin des Palmiers',
    cuisine: 'Farm-to-Table & Santé',
    price_tier: '$$',
    neighborhood: 'Palmeraie',
    address: 'Circuit de la Palmeraie, Marrakech',
    hours: '09:00 – 19:00',
    phone: '+212 5 24 31 62 09',
    google_maps_url: 'https://www.google.com/maps/search/?api=1&query=La+Palmeraie+Marrakech',
    pin_x: 76,
    pin_y: 28,
    tip_fr: 'Parfait après un vol en montgolfière : piscine arborée et produits bio du potager.',
    tip_en: 'Ideal stop after a sunrise balloon ride — lush garden seating and farm-fresh dishes.',
    signature_dishes: ['Bowl avocat & grenades', 'Pain tafarnout tiède', 'Jus d’orange pressé'],
    image_url: 'asset:marrakech-atlas-valley',
    vip_only: false,
    is_featured: true,
  },
];

let marrakechSeedPromise: Promise<void> | null = null;

export async function ensureMarrakechCatalog(
  sql: NeonQueryFunction<false, false>
): Promise<void> {
  if (!marrakechSeedPromise) {
    marrakechSeedPromise = (async () => {
      const existing = await sql`
        SELECT
          (SELECT COUNT(*)::int FROM experiences) AS exp_count,
          (SELECT COUNT(*)::int FROM restaurants) AS rest_count
      `;
      const expCount = Number(existing[0]?.exp_count ?? 0);
      const restCount = Number(existing[0]?.rest_count ?? 0);

      if (expCount === 0) {
        for (const e of SEED_EXPERIENCES) {
          await sql`
            INSERT INTO experiences (
              id, title_fr, title_en, category, neighborhood, meeting_point,
              duration_label, price_mad, rating, review_count, max_guests,
              summary_fr, summary_en, highlights_fr, highlights_en,
              available_times, image_url, map_url, is_featured, is_active
            )
            VALUES (
              ${e.id}, ${e.title_fr}, ${e.title_en}, ${e.category}, ${e.neighborhood},
              ${e.meeting_point}, ${e.duration_label}, ${e.price_mad}, ${e.rating},
              ${e.review_count}, ${e.max_guests}, ${e.summary_fr}, ${e.summary_en},
              ${JSON.stringify(e.highlights_fr)}::jsonb, ${JSON.stringify(e.highlights_en)}::jsonb,
              ${JSON.stringify(e.available_times)}::jsonb, ${e.image_url}, ${e.map_url},
              ${e.is_featured}, TRUE
            )
            ON CONFLICT (id) DO NOTHING
          `;
        }
      }

      if (restCount === 0) {
        for (const r of SEED_RESTAURANTS) {
          await sql`
            INSERT INTO restaurants (
              id, name, cuisine, price_tier, neighborhood, address, hours, phone,
              google_maps_url, pin_x, pin_y, tip_fr, tip_en, signature_dishes,
              image_url, vip_only, is_featured, is_active
            )
            VALUES (
              ${r.id}, ${r.name}, ${r.cuisine}, ${r.price_tier}, ${r.neighborhood},
              ${r.address}, ${r.hours}, ${r.phone}, ${r.google_maps_url},
              ${r.pin_x}, ${r.pin_y}, ${r.tip_fr}, ${r.tip_en},
              ${JSON.stringify(r.signature_dishes)}::jsonb, ${r.image_url},
              ${r.vip_only}, ${r.is_featured}, TRUE
            )
            ON CONFLICT (id) DO NOTHING
          `;
        }
      }
    })().catch((err) => {
      marrakechSeedPromise = null;
      throw err;
    });
  }
  return marrakechSeedPromise;
}
