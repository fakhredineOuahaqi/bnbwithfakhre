import casablancaApartmentImg from '../assets/casablanca-apartment.jpg';
import marrakechVillaImg from '../assets/marrakech-villa.jpg';
import rabatOfficeImg from '../assets/rabat-office.jpg';
import agafaySunsetImg from '../assets/marrakech/agafay-sunset.jpg';
import balloonAtlasImg from '../assets/marrakech/balloon-atlas.jpg';
import rooftopDiningImg from '../assets/marrakech/rooftop-dining.jpg';
import medinaSouksImg from '../assets/marrakech/medina-souks.jpg';
import hammamSpaImg from '../assets/marrakech/hammam-spa.jpg';
import atlasValleyImg from '../assets/marrakech/atlas-valley.jpg';
import guelizBistroImg from '../assets/marrakech/gueliz-bistro.jpg';
import nightEventImg from '../assets/marrakech/night-event.jpg';

const ASSET_MAP: Record<string, string> = {
  'asset:casablanca-apartment': casablancaApartmentImg,
  'asset:marrakech-villa': marrakechVillaImg,
  'asset:rabat-office': rabatOfficeImg,
  'asset:marrakech-agafay-sunset': agafaySunsetImg,
  'asset:marrakech-balloon-atlas': balloonAtlasImg,
  'asset:marrakech-rooftop-dining': rooftopDiningImg,
  'asset:marrakech-medina-souks': medinaSouksImg,
  'asset:marrakech-hammam-spa': hammamSpaImg,
  'asset:marrakech-atlas-valley': atlasValleyImg,
  'asset:marrakech-gueliz-bistro': guelizBistroImg,
  'asset:marrakech-night-event': nightEventImg,
};

export function resolvePropertyImage(imageUrl?: string | null): string | undefined {
  if (!imageUrl) return undefined;
  const trimmed = imageUrl.trim();
  if (!trimmed) return undefined;
  if (ASSET_MAP[trimmed]) return ASSET_MAP[trimmed];
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://') || trimmed.startsWith('/')) {
    return trimmed;
  }
  return undefined;
}
