import photo1 from '../assets/gallery/photo1.jpg';
import photo2 from '../assets/gallery/photo2.jpg';
import photo3 from '../assets/gallery/photo3.jpg';
import photo4 from '../assets/gallery/photo4.jpg';
import photo5 from '../assets/gallery/photo5.jpg';

export interface PublicListing {
  id: string;
  name: string;
  type: 'apartment' | 'villa' | 'studio' | 'office' | 'commercial' | 'warehouse';
  city: string;
  neighborhood: string;
  surfaceSqm: number;
  rooms: number;
  baseRentMad: number;
  syndicMad: number;
  depositMad: number;
  available: boolean;
  amenities: string[];
  imageUrl: string;
}

export const PUBLIC_HOST = {
  name: 'Fakhredine Ouahaqi',
  company: 'Menzil Patrimoine Immobilier',
  city: 'Casablanca',
  address: '42 Boulevard d’Anfa, Quartier Racine, Casablanca',
  phone: '+212 6 61 42 88 15',
  email: 'fakhredine@menzil-immo.ma',
};

export const PUBLIC_LISTINGS: PublicListing[] = [
  {
    id: 'prop-1',
    name: 'Appartement Anfa Supérieur',
    type: 'apartment',
    city: 'Casablanca',
    neighborhood: 'Anfa Supérieur',
    surfaceSqm: 148,
    rooms: 4,
    baseRentMad: 14500,
    syndicMad: 850,
    depositMad: 29000,
    available: false,
    amenities: ['Parking souterrain', 'Ascenseur', 'Climatisation', 'Fibre optique', 'Terrasse'],
    imageUrl: photo3,
  },
  {
    id: 'prop-3',
    name: 'Villa Les Palmiers',
    type: 'villa',
    city: 'Marrakech',
    neighborhood: 'Hivernage',
    surfaceSqm: 320,
    rooms: 6,
    baseRentMad: 26000,
    syndicMad: 1500,
    depositMad: 52000,
    available: false,
    amenities: ['Piscine chauffée', 'Jardin paysager', 'Garage', 'Climatisation', 'Sécurité 24/7'],
    imageUrl: photo2,
  },
  {
    id: 'prop-4',
    name: 'Studio CFC Skyline',
    type: 'studio',
    city: 'Casablanca',
    neighborhood: 'Casa Finance City',
    surfaceSqm: 54,
    rooms: 2,
    baseRentMad: 7800,
    syndicMad: 450,
    depositMad: 15600,
    available: true,
    amenities: ['Meublé', 'Parking titré', 'Ascenseur', 'Salle de sport', 'Fibre optique'],
    imageUrl: photo1,
  },
  {
    id: 'prop-5',
    name: 'Bureau Agdal Prestige',
    type: 'office',
    city: 'Rabat',
    neighborhood: 'Agdal',
    surfaceSqm: 112,
    rooms: 4,
    baseRentMad: 13500,
    syndicMad: 750,
    depositMad: 27000,
    available: false,
    amenities: ['Cloisons vitrées', 'Fibre dédiée', '2 places parking', 'Ascenseur'],
    imageUrl: photo5,
  },
  {
    id: 'prop-6',
    name: 'Appartement Malabata Vue Mer',
    type: 'apartment',
    city: 'Tanger',
    neighborhood: 'Malabata',
    surfaceSqm: 118,
    rooms: 3,
    baseRentMad: 9500,
    syndicMad: 500,
    depositMad: 19000,
    available: true,
    amenities: ['Vue mer panoramique', 'Terrasse', 'Parking', 'Climatisation'],
    imageUrl: photo4,
  },
];
