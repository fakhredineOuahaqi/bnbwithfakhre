import casablancaApartmentImg from '../assets/casablanca-apartment.jpg';
import marrakechVillaImg from '../assets/marrakech-villa.jpg';
import rabatOfficeImg from '../assets/rabat-office.jpg';

const ASSET_MAP: Record<string, string> = {
  'asset:casablanca-apartment': casablancaApartmentImg,
  'asset:marrakech-villa': marrakechVillaImg,
  'asset:rabat-office': rabatOfficeImg,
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
