import { getSql } from './_db.js';
import { generateOpaqueToken } from './_security.js';

const MONTHS = ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'];

const seededOwners = new Set<string>();

export async function seedOwnerPortfolio(
  ownerId: string,
  ownerName: string,
  ownerEmail: string,
  forceReset = false
): Promise<void> {
  if (!forceReset && seededOwners.has(ownerId)) return;
  const sql = getSql();

  if (forceReset) {
    seededOwners.delete(ownerId);
    await sql`DELETE FROM onboarding_invites WHERE owner_id = ${ownerId}`;
    await sql`DELETE FROM expenses WHERE owner_id = ${ownerId}`;
    await sql`DELETE FROM maintenance_tickets WHERE owner_id = ${ownerId}`;
    await sql`DELETE FROM rent_payments WHERE owner_id = ${ownerId}`;
    await sql`DELETE FROM leases WHERE owner_id = ${ownerId}`;
    await sql`DELETE FROM tenants WHERE owner_id = ${ownerId}`;
    await sql`DELETE FROM properties WHERE owner_id = ${ownerId}`;
    await sql`DELETE FROM landlord_settings WHERE owner_id = ${ownerId}`;
  } else {
    const existing = await sql`
      SELECT owner_id FROM landlord_settings WHERE owner_id = ${ownerId} LIMIT 1
    `;
    if (existing.length > 0) {
      seededOwners.add(ownerId);
      return;
    }
  }

  await sql`
    INSERT INTO landlord_settings (
      owner_id, name, company, city, address, phone, email, ice, rib,
      language, currency, theme, selected_month
    )
    VALUES (
      ${ownerId},
      ${ownerName || 'MarrakechHost Concierge'},
      'MarrakechHost · Marrakech Hospitality',
      'Marrakech',
      'Quartier Hivernage & Guéliz, Marrakech',
      '+212 6 61 42 88 15',
      ${ownerEmail || 'concierge@marrakechhost.com'},
      '002489174000083',
      '007 780 0004829100001842 54 (Attijariwafa Bank)',
      'fr',
      'MAD',
      'light',
      '2026-12'
    )
    ON CONFLICT (owner_id) DO NOTHING
  `;

  // Namespace IDs per owner for clean multi-tenant isolation
  const pfx = ownerId.slice(0, 8);
  const pid = (short: string) => `${pfx}-${short}`;

  const properties = [
    {
      id: 'prop-1',
      name: 'Appartement Anfa Supérieur',
      type: 'apartment',
      status: 'occupied',
      city: 'Casablanca',
      neighborhood: 'Anfa Supérieur',
      address: 'Résidence Les Cèdres, Rue Abou Kacem Kotbi, Apt 14, Casablanca',
      surface: 148,
      rooms: 4,
      floor: '4e étage',
      base: 14500,
      syndic: 850,
      deposit: 29000,
      amenities: ['Parking souterrain', 'Ascenseur', 'Climatisation centralisée', 'Fibre optique', 'Terrasse', 'Sécurité 24/7'],
      notes: 'Appartement lumineux orienté sud-ouest. Chaudière révisée en septembre 2026. Syndic très réactif.',
      image: 'asset:casablanca-apartment',
      value: 3100000,
    },
    {
      id: 'prop-2',
      name: 'Local Commercial Maarif',
      type: 'commercial',
      status: 'occupied',
      city: 'Casablanca',
      neighborhood: 'Maarif',
      address: '118 Rue Jura, Rez-de-chaussée, Maarif, Casablanca',
      surface: 86,
      rooms: 2,
      floor: 'RDC + Mezzanine',
      base: 18000,
      syndic: 600,
      deposit: 54000,
      amenities: ['Vitrine 6m', 'Rideau électrique', 'Climatisation', 'Mezzanine 25m²', 'Fibre optique'],
      notes: 'Bail commercial 3-6-9. Révision triennale prévue en mars 2028 (+10%). Bon emplacement piéton.',
      image: '',
      value: 3400000,
    },
    {
      id: 'prop-3',
      name: 'Villa Les Palmiers',
      type: 'villa',
      status: 'occupied',
      city: 'Marrakech',
      neighborhood: 'Hivernage',
      address: 'Lotissement Hivernage, Villa N°12, 40000 Marrakech',
      surface: 320,
      rooms: 6,
      floor: 'R+1',
      base: 26000,
      syndic: 1500,
      deposit: 52000,
      amenities: ['Piscine chauffée', 'Jardin paysager', 'Garage 2 voitures', 'Climatisation réversible', 'Panneaux solaires', 'Sécurité 24/7'],
      notes: 'Contrat entretien piscine et jardin inclus dans les charges propriétaires (1 400 MAD/mois).',
      image: 'asset:marrakech-villa',
      value: 5800000,
    },
    {
      id: 'prop-4',
      name: 'Studio CFC Skyline',
      type: 'studio',
      status: 'vacant',
      city: 'Casablanca',
      neighborhood: 'Casa Finance City',
      address: 'Tour Anfa Sky, 9e étage, Studio 94, Casa Finance City, Casablanca',
      surface: 54,
      rooms: 2,
      floor: '9e étage',
      base: 7800,
      syndic: 450,
      deposit: 15600,
      amenities: ['Meublé haut standing', 'Parking titré', 'Ascenseur', 'Climatisation', 'Salle de sport', 'Fibre optique'],
      notes: 'Remis à neuf le 15 novembre 2026. Lien d’intégration WhatsApp prêt pour le candidat locataire.',
      image: 'asset:casablanca-apartment',
      value: 1450000,
    },
    {
      id: 'prop-5',
      name: 'Bureau Agdal Prestige',
      type: 'office',
      status: 'occupied',
      city: 'Rabat',
      neighborhood: 'Agdal',
      address: 'Immeuble Al Amal, Avenue Fal Ould Oumeir, 3e étage, Bureau 11, Rabat',
      surface: 112,
      rooms: 4,
      floor: '3e étage',
      base: 13500,
      syndic: 750,
      deposit: 27000,
      amenities: ['Cloisons vitrées', 'Fibre dédiée', '2 places parking', 'Ascenseur', 'Contrôle d’accès', 'Cuisine équipée'],
      notes: 'Loué à un cabinet de conseil digital. Paiement habituel par virement entre le 3 et le 10 du mois.',
      image: 'asset:rabat-office',
      value: 2350000,
    },
    {
      id: 'prop-6',
      name: 'Appartement Malabata Vue Mer',
      type: 'apartment',
      status: 'occupied',
      city: 'Tanger',
      neighborhood: 'Malabata',
      address: 'Résidence Corniche Bay, Bloc B, Apt 22, Malabata, Tanger',
      surface: 118,
      rooms: 3,
      floor: '6e étage',
      base: 9500,
      syndic: 500,
      deposit: 19000,
      amenities: ['Vue mer panoramique', 'Terrasse', 'Parking', 'Ascenseur', 'Climatisation', 'Gardiennage'],
      notes: 'Locataire souvent en déplacement professionnel — préfère une relance WhatsApp courtoise avant virement.',
      image: '',
      value: 1950000,
    },
    {
      id: 'prop-7',
      name: 'Entrepôt Logistique Sidi Bernoussi',
      type: 'warehouse',
      status: 'occupied',
      city: 'Casablanca',
      neighborhood: 'Sidi Bernoussi',
      address: 'Zone Industrielle Sidi Bernoussi, Lot 47, Casablanca',
      surface: 450,
      rooms: 2,
      floor: 'RDC (Hauteur 7,5m)',
      base: 22000,
      syndic: 900,
      deposit: 66000,
      amenities: ['Accès poids lourds', 'Quai de chargement', 'Triphasé 380V', 'Caméras CCTV', 'Bureau intégré 40m²'],
      notes: 'Bail commercial longue durée avec société logistique solide. Zéro retard depuis 2024.',
      image: '',
      value: 4100000,
    },
    {
      id: 'prop-8',
      name: 'Appartement Guéliz Majorelle',
      type: 'apartment',
      status: 'maintenance',
      city: 'Marrakech',
      neighborhood: 'Guéliz',
      address: 'Résidence Les Oliviers, Rue Mohammed El Beqal, Apt 8, Marrakech',
      surface: 96,
      rooms: 3,
      floor: '2e étage',
      base: 8800,
      syndic: 400,
      deposit: 17600,
      amenities: ['Balcon', 'Ascenseur', 'Climatisation', 'Parking', 'Proche commerces'],
      notes: 'Rafraîchissement peinture & révision climatisation en cours avant remise en location janvier 2027.',
      image: '',
      value: 1650000,
    },
  ];

  for (const p of properties) {
    await sql`
      INSERT INTO properties (
        id, owner_id, name, type, status, city, neighborhood, address,
        surface_sqm, rooms, floor, base_rent_mad, syndic_mad, deposit_mad,
        amenities, notes, image_url, estimated_value_mad
      )
      VALUES (
        ${pid(p.id)}, ${ownerId}, ${p.name}, ${p.type}, ${p.status}, ${p.city},
        ${p.neighborhood}, ${p.address}, ${p.surface}, ${p.rooms}, ${p.floor},
        ${p.base}, ${p.syndic}, ${p.deposit}, ${JSON.stringify(p.amenities)}::jsonb,
        ${p.notes}, ${p.image}, ${p.value}
      )
      ON CONFLICT (id) DO NOTHING
    `;
  }

  const tenants = [
    { id: 'ten-1', name: 'Youssef Benali', type: 'individual', email: 'youssef.benali@gmail.com', phone: '+212 6 61 24 78 90', idType: 'cin', idNum: 'BK482910', prof: 'Directeur Financier', via: true, created: '2025-02-12' },
    { id: 'ten-2', name: 'Maison Kenza Concept SARL (Salma El Idrissi)', type: 'company', email: 'salma@maisonkenza.ma', phone: '+212 6 63 51 90 14', idType: 'rc', idNum: 'RC-489210-CASA', prof: 'Boutique décoration & artisanat', via: false, created: '2024-03-01' },
    { id: 'ten-3', name: 'Karim Tazi', type: 'individual', email: 'k.tazi@outlook.com', phone: '+212 6 60 88 34 21', idType: 'cin', idNum: 'EE619402', prof: 'Architecte associé', via: true, created: '2025-06-01' },
    { id: 'ten-4', name: 'Atlas Digital Advisory SARL (Nadia Bennani)', type: 'company', email: 'nadia@atlasdigital.ma', phone: '+212 6 64 19 52 07', idType: 'rc', idNum: 'RC-142088-RABAT', prof: 'Cabinet conseil transformation digitale', via: true, created: '2025-09-01' },
    { id: 'ten-5', name: 'Mehdi Chraibi', type: 'individual', email: 'mehdi.chraibi@gmail.com', phone: '+212 6 62 73 11 45', idType: 'cin', idNum: 'K518394', prof: 'Responsable export maritime', via: false, created: '2025-01-15' },
    { id: 'ten-6', name: 'LogiMaghreb Distribution SARL (Omar Alaoui)', type: 'company', email: 'finance@logimaghreb.ma', phone: '+212 6 61 95 40 33', idType: 'rc', idNum: 'RC-390455-CASA', prof: 'Logistique & distribution', via: false, created: '2024-01-10' },
  ];

  for (const t of tenants) {
    await sql`
      INSERT INTO tenants (
        id, owner_id, full_name, type, email, phone, id_type, id_number,
        profession, onboarded_via_link, created_at
      )
      VALUES (
        ${pid(t.id)}, ${ownerId}, ${t.name}, ${t.type}, ${t.email}, ${t.phone},
        ${t.idType}, ${t.idNum}, ${t.prof}, ${t.via}, ${t.created}
      )
      ON CONFLICT (id) DO NOTHING
    `;
  }

  const leases = [
    { id: 'lease-1', prop: 'prop-1', ten: 'ten-1', lType: 'residential', start: '2025-03-01', end: '2027-02-28', base: 14500, syndic: 850, dep: 29000, signed: '2025-02-14', method: 'bank_transfer', day: '03' },
    { id: 'lease-2', prop: 'prop-2', ten: 'ten-2', lType: 'commercial', start: '2024-03-01', end: '2027-02-28', base: 18000, syndic: 600, dep: 54000, signed: '2024-02-20', method: 'check', day: '05' },
    { id: 'lease-3', prop: 'prop-3', ten: 'ten-3', lType: 'residential', start: '2025-06-01', end: '2027-05-31', base: 26000, syndic: 1500, dep: 52000, signed: '2025-05-24', method: 'bank_transfer', day: '02' },
    { id: 'lease-4', prop: 'prop-5', ten: 'ten-4', lType: 'commercial', start: '2025-09-01', end: '2028-08-31', base: 13500, syndic: 750, dep: 27000, signed: '2025-08-26', method: 'bank_transfer', day: '04' },
    { id: 'lease-5', prop: 'prop-6', ten: 'ten-5', lType: 'residential', start: '2025-02-01', end: '2027-01-31', base: 9500, syndic: 500, dep: 19000, signed: '2025-01-20', method: 'cash', day: '06' },
    { id: 'lease-6', prop: 'prop-7', ten: 'ten-6', lType: 'commercial', start: '2024-01-15', end: '2029-01-14', base: 22000, syndic: 900, dep: 66000, signed: '2024-01-10', method: 'bank_transfer', day: '03' },
  ];

  for (const l of leases) {
    await sql`
      INSERT INTO leases (
        id, owner_id, property_id, tenant_id, lease_type, start_date, end_date,
        base_rent_mad, syndic_mad, deposit_mad, deposit_paid, due_day, status, signed_at
      )
      VALUES (
        ${pid(l.id)}, ${ownerId}, ${pid(l.prop)}, ${pid(l.ten)}, ${l.lType},
        ${l.start}, ${l.end}, ${l.base}, ${l.syndic}, ${l.dep}, TRUE, 5, 'active', ${l.signed}
      )
      ON CONFLICT (id) DO NOTHING
    `;
  }

  let seq = 1040;
  for (const month of MONTHS) {
    for (const l of leases) {
      seq += 1;
      const total = l.base + l.syndic;
      const payId = pid(`pay-${month}-${l.id}`);
      if (month === '2026-12' && l.id === 'lease-2') {
        await sql`
          INSERT INTO rent_payments (id, owner_id, lease_id, property_id, tenant_id, month, expected_base_mad, expected_syndic_mad, paid_amount_mad, status, payment_method, paid_date, reference)
          VALUES (${payId}, ${ownerId}, ${pid(l.id)}, ${pid(l.prop)}, ${pid(l.ten)}, ${month}, ${l.base}, ${l.syndic}, 10000, 'partial', 'check', '2026-12-08', 'CHQ-CIH-88412')
          ON CONFLICT (id) DO NOTHING
        `;
      } else if (month === '2026-12' && l.id === 'lease-5') {
        await sql`
          INSERT INTO rent_payments (id, owner_id, lease_id, property_id, tenant_id, month, expected_base_mad, expected_syndic_mad, paid_amount_mad, status)
          VALUES (${payId}, ${ownerId}, ${pid(l.id)}, ${pid(l.prop)}, ${pid(l.ten)}, ${month}, ${l.base}, ${l.syndic}, 0, 'overdue')
          ON CONFLICT (id) DO NOTHING
        `;
      } else if (month === '2026-12' && l.id === 'lease-4') {
        await sql`
          INSERT INTO rent_payments (id, owner_id, lease_id, property_id, tenant_id, month, expected_base_mad, expected_syndic_mad, paid_amount_mad, status)
          VALUES (${payId}, ${ownerId}, ${pid(l.id)}, ${pid(l.prop)}, ${pid(l.ten)}, ${month}, ${l.base}, ${l.syndic}, 0, 'pending')
          ON CONFLICT (id) DO NOTHING
        `;
      } else if (month === '2026-11' && l.id === 'lease-5') {
        await sql`
          INSERT INTO rent_payments (id, owner_id, lease_id, property_id, tenant_id, month, expected_base_mad, expected_syndic_mad, paid_amount_mad, status, payment_method, paid_date, reference)
          VALUES (${payId}, ${ownerId}, ${pid(l.id)}, ${pid(l.prop)}, ${pid(l.ten)}, ${month}, ${l.base}, ${l.syndic}, 7500, 'partial', 'cash', '2026-11-18', 'ESP-1126')
          ON CONFLICT (id) DO NOTHING
        `;
      } else {
        const ref = l.method === 'bank_transfer' ? `VIR-ATW-${seq}` : l.method === 'check' ? `CHQ-BMCE-${seq}` : `ESP-${seq}`;
        const receipt = `QL-${month.replace('-', '')}-${seq}`;
        await sql`
          INSERT INTO rent_payments (id, owner_id, lease_id, property_id, tenant_id, month, expected_base_mad, expected_syndic_mad, paid_amount_mad, status, payment_method, paid_date, reference, receipt_number)
          VALUES (${payId}, ${ownerId}, ${pid(l.id)}, ${pid(l.prop)}, ${pid(l.ten)}, ${month}, ${l.base}, ${l.syndic}, ${total}, 'paid', ${l.method}, ${`${month}-${l.day}`}, ${ref}, ${receipt})
          ON CONFLICT (id) DO NOTHING
        `;
      }
    }
  }

  const maintenance = [
    { id: 'mt-1', prop: 'prop-1', title: 'Fuite mitigeur cuisine & joint siphon', desc: 'Légère fuite signalée par le locataire sous l’évier de la cuisine. Remplacement de la cartouche du mitigeur et du siphon prévu.', cat: 'plumbing', prio: 'urgent', status: 'in_progress', rep: '2026-12-14', sch: '2026-12-23', res: null, tech: 'Rachid — Plomberie Express Casa', phone: '+212 6 67 12 44 09', cost: 950 },
    { id: 'mt-2', prop: 'prop-8', title: 'Peinture complète & révision climatisation', desc: 'Rafraîchissement complet murs blancs satinés + nettoyage filtres et recharge climatiseurs avant relocation.', cat: 'painting', prio: 'medium', status: 'in_progress', rep: '2026-12-11', sch: '2026-12-26', res: null, tech: 'Hassan — BatiDeco Guéliz', phone: '+212 6 65 88 21 30', cost: 4200 },
    { id: 'mt-3', prop: 'prop-2', title: 'Réparation moteur rideau électrique vitrine', desc: 'Blocage du rideau métallique à l’ouverture matinale. Condensateur remplacé et fins de course réglées.', cat: 'security', prio: 'high', status: 'resolved', rep: '2026-12-05', sch: '2026-12-06', res: '2026-12-06', tech: 'MetalPro Maarif', phone: '+212 6 61 09 73 55', cost: 1850 },
    { id: 'mt-4', prop: 'prop-6', title: 'Vérification étanchéité baie vitrée terrasse', desc: 'Infiltration légère signalée lors des pluies de décembre côté terrasse. Devis joint silicone haute résistance demandé.', cat: 'carpentry', prio: 'high', status: 'open', rep: '2026-12-19', sch: '2026-12-27', res: null, tech: 'AluTanger Services', phone: '+212 6 68 41 20 82', cost: 0 },
  ];

  for (const m of maintenance) {
    await sql`
      INSERT INTO maintenance_tickets (
        id, owner_id, property_id, title, description, category, priority, status,
        reported_date, scheduled_date, resolved_date, technician_name, technician_phone, cost_mad
      )
      VALUES (
        ${pid(m.id)}, ${ownerId}, ${pid(m.prop)}, ${m.title}, ${m.desc}, ${m.cat},
        ${m.prio}, ${m.status}, ${m.rep}, ${m.sch}, ${m.res}, ${m.tech}, ${m.phone}, ${m.cost}
      )
      ON CONFLICT (id) DO NOTHING
    `;
  }

  const expenses = [
    { id: 'exp-12-1', prop: 'prop-1', cat: 'syndic', title: 'Appel de fonds syndic — Résidence Les Cèdres', amt: 850, date: '2026-12-02', vendor: 'Syndic Les Cèdres Anfa', mt: null },
    { id: 'exp-12-2', prop: 'prop-3', cat: 'utilities', title: 'Entretien piscine & jardinage mensuel', amt: 1400, date: '2026-12-05', vendor: 'Atlas Jardin & Piscine Marrakech', mt: null },
    { id: 'exp-12-3', prop: 'prop-4', cat: 'syndic', title: 'Charges de syndic (bien vacant)', amt: 450, date: '2026-12-03', vendor: 'CFC Facility Management', mt: null },
    { id: 'exp-12-4', prop: 'prop-5', cat: 'insurance', title: 'Assurance Multirisque PNO (quote-part)', amt: 620, date: '2026-12-04', vendor: 'Wafa Assurance', mt: null },
    { id: 'exp-12-5', prop: 'prop-7', cat: 'tax', title: 'Provision Taxe de Services Communaux (TSC)', amt: 1650, date: '2026-12-10', vendor: 'Trésorerie Générale du Royaume', mt: null },
    { id: 'exp-maint-mt-1', prop: 'prop-1', cat: 'maintenance', title: 'Fuite mitigeur cuisine & joint siphon', amt: 950, date: '2026-12-14', vendor: 'Plomberie Express Casa (Rachid)', mt: pid('mt-1') },
    { id: 'exp-maint-mt-2', prop: 'prop-8', cat: 'maintenance', title: 'Peinture complète & révision climatisation', amt: 4200, date: '2026-12-11', vendor: 'BatiDeco Guéliz (Hassan)', mt: pid('mt-2') },
    { id: 'exp-maint-mt-3', prop: 'prop-2', cat: 'maintenance', title: 'Réparation moteur rideau électrique vitrine', amt: 1850, date: '2026-12-06', vendor: 'MetalPro Maarif', mt: pid('mt-3') },
    { id: 'exp-11-1', prop: 'prop-1', cat: 'syndic', title: 'Syndic portefeuille novembre', amt: 4100, date: '2026-11-04', vendor: 'Syndics copropriété', mt: null },
    { id: 'exp-11-2', prop: 'prop-4', cat: 'maintenance', title: 'Remise en état Studio CFC avant relocation', amt: 3800, date: '2026-11-14', vendor: 'Casa Rénov Services', mt: null },
    { id: 'exp-11-3', prop: 'prop-3', cat: 'utilities', title: 'Entretien piscine & jardin Villa', amt: 1400, date: '2026-11-06', vendor: 'Atlas Jardin & Piscine', mt: null },
    { id: 'exp-10-1', prop: 'prop-1', cat: 'syndic', title: 'Syndic & assurances octobre', amt: 4650, date: '2026-10-03', vendor: 'Syndics & Wafa Assurance', mt: null },
    { id: 'exp-10-2', prop: 'prop-7', cat: 'maintenance', title: 'Révision porte sectionnelle entrepôt', amt: 2900, date: '2026-10-18', vendor: 'IndusDoor Maroc', mt: null },
    { id: 'exp-09-1', prop: 'prop-1', cat: 'syndic', title: 'Syndic & entretien septembre', amt: 4300, date: '2026-09-05', vendor: 'Syndics copropriété', mt: null },
    { id: 'exp-09-2', prop: 'prop-1', cat: 'maintenance', title: 'Révision annuelle chaudière Anfa', amt: 1650, date: '2026-09-12', vendor: 'ThermoGaz Casa', mt: null },
    { id: 'exp-08-1', prop: 'prop-3', cat: 'syndic', title: 'Charges fixes & entretien août', amt: 5200, date: '2026-08-04', vendor: 'Divers prestataires', mt: null },
    { id: 'exp-08-2', prop: 'prop-6', cat: 'maintenance', title: 'Recharge gaz clim Malabata', amt: 1200, date: '2026-08-19', vendor: 'Froid Nord Tanger', mt: null },
    { id: 'exp-07-1', prop: 'prop-1', cat: 'syndic', title: 'Charges de syndic & TSC juillet', amt: 5800, date: '2026-07-05', vendor: 'Syndics & TGR', mt: null },
  ];

  for (const e of expenses) {
    await sql`
      INSERT INTO expenses (
        id, owner_id, property_id, category, title, amount_mad, date, month, vendor, maintenance_ticket_id
      )
      VALUES (
        ${pid(e.id)}, ${ownerId}, ${pid(e.prop)}, ${e.cat}, ${e.title}, ${e.amt},
        ${e.date}, ${e.date.slice(0, 7)}, ${e.vendor}, ${e.mt}
      )
      ON CONFLICT (id) DO NOTHING
    `;
  }

  // Cryptographically strong 192-bit invite token instead of predictable slug
  const token = generateOpaqueToken(24);
  await sql`
    INSERT INTO onboarding_invites (
      token, owner_id, property_id, tenant_name, tenant_phone, tenant_email,
      lease_type, base_rent_mad, syndic_mad, deposit_mad, start_date,
      duration_months, status, created_at
    )
    VALUES (
      ${token}, ${ownerId}, ${pid('prop-4')}, 'Amine Berrada', '+212 6 61 77 32 18',
      'amine.berrada@finances.ma', 'residential', 7800, 450, 15600,
      '2027-01-01', 12, 'pending', '2026-12-20'
    )
    ON CONFLICT (token) DO NOTHING
  `;
}
