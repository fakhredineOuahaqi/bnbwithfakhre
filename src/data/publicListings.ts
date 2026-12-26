import photo1 from '../assets/gallery/photo1.jpg';
import photo2 from '../assets/gallery/photo2.jpg';
import photo3 from '../assets/gallery/photo3.jpg';
import photo4 from '../assets/gallery/photo4.jpg';

export interface PublicListing {
  id: string;
  name: string;
  type: 'apartment' | 'private_room' | 'villa' | 'studio' | 'office' | 'commercial' | 'warehouse';
  city: string;
  neighborhood: string;
  surfaceSqm: number;
  rooms: number;
  baseRentMad: number;
  syndicMad: number;
  depositMad: number;
  nightlyRateMad?: number;
  maxGuests?: number;
  summaryFr?: string;
  summaryEn?: string;
  available: boolean;
  amenities: string[];
  imageUrl: string;
}

export const PUBLIC_HOST = {
  name: 'MarrakechHost Concierge',
  company: 'MarrakechHost · Marrakech Hospitality Platform',
  city: 'Marrakech',
  address: 'Quartier Hivernage & Guéliz, Marrakech, Maroc',
  phone: '+212 6 61 42 88 15',
  email: 'concierge@marrakechhost.com',
  ice: '',
  legalName: '',
  aeNumber: '',
  taxId: '',
  businessTax: '',
};

export const PUBLIC_LISTINGS: PublicListing[] = [
  {
    id: 'stay-hivernage-villa',
    name: 'Villa Les Palmiers · Piscine Chauffée',
    type: 'villa',
    city: 'Marrakech',
    neighborhood: 'Hivernage',
    surfaceSqm: 320,
    rooms: 5,
    baseRentMad: 26000,
    syndicMad: 1500,
    depositMad: 20000,
    nightlyRateMad: 3200,
    maxGuests: 10,
    summaryFr:
      'Villa privée de charme à 5 minutes de la Médina avec piscine chauffée, jardin arboré, salon cheminée et service conciergerie.',
    summaryEn:
      'Private Marrakech sanctuary 5 minutes from the Medina with heated pool, lush palm garden, fireplace lounge, and personal concierge.',
    available: true,
    amenities: ['Piscine chauffée', 'Jardin privé', 'Fibre 5G', 'Climatisation', 'Parking privé'],
    imageUrl: photo2,
  },
  {
    id: 'stay-palmeraie-villa',
    name: 'Villa Contemporaine Palmeraie',
    type: 'villa',
    city: 'Marrakech',
    neighborhood: 'Palmeraie',
    surfaceSqm: 410,
    rooms: 6,
    baseRentMad: 32000,
    syndicMad: 1800,
    depositMad: 25000,
    nightlyRateMad: 4100,
    maxGuests: 12,
    summaryFr:
      'Architecture moderne au cœur de la Palmeraie, grande terrasse ensoleillée, piscine miroir et vue dégagée sur l’Atlas.',
    summaryEn:
      'Contemporary estate nestled in the Palmeraie with mirror pool, wide sunlit terraces, and clear High Atlas views.',
    available: true,
    amenities: ['Piscine miroir', 'Terrasse Atlas', 'Cuisine équipée', 'Sécurité 24/7', 'Wifi haut débit'],
    imageUrl: photo1,
  },
  {
    id: 'stay-gueliz-suite',
    name: 'Appartement Guéliz Prestige',
    type: 'apartment',
    city: 'Marrakech',
    neighborhood: 'Guéliz',
    surfaceSqm: 124,
    rooms: 3,
    baseRentMad: 14500,
    syndicMad: 700,
    depositMad: 10000,
    nightlyRateMad: 1450,
    maxGuests: 4,
    summaryFr:
      'Appartement lumineux en plein centre de Guéliz, à deux pas des meilleurs cafés, galeries et restaurants modernes.',
    summaryEn:
      'Bright designer apartment in central Guéliz, steps from Marrakech’s best cafés, galleries, and modern bistros.',
    available: true,
    amenities: ['Balcon ensoleillé', 'Ascenseur', 'Parking souterrain', 'Climatisation', 'Fibre optique'],
    imageUrl: photo3,
  },
  {
    id: 'stay-medina-loft',
    name: 'Loft Moderne & Terrasse Ensoleillée',
    type: 'studio',
    city: 'Marrakech',
    neighborhood: 'Médina',
    surfaceSqm: 78,
    rooms: 2,
    baseRentMad: 9800,
    syndicMad: 450,
    depositMad: 7000,
    nightlyRateMad: 1050,
    maxGuests: 3,
    summaryFr:
      'Loft paisible à quelques pas des souks et de la Koutoubia, décoré en matériaux locaux avec toit-terrasse privé.',
    summaryEn:
      'Serene hideaway moments from the souks and Koutoubia, crafted with local zellige and a sunlit private rooftop terrace.',
    available: true,
    amenities: ['Terrasse privée', 'Meublé design', 'Climatisation', 'Wifi fibre', 'Check-in flexible'],
    imageUrl: photo4,
  },
];
