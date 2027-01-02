import type { Currency, Language } from '../types';

// Reference exchange rates relative to 1 MAD
export const DEFAULT_MAD_TO_CURRENCY: Record<Currency, number> = {
  MAD: 1,
  EUR: 1 / 10.85,
  USD: 1 / 10.0,
  GBP: 1 / 12.75,
};

export const MAD_TO_CURRENCY: Record<Currency, number> = {
  ...DEFAULT_MAD_TO_CURRENCY,
};

export function applyExchangeRates(rates?: Partial<Record<Currency, number>>): void {
  MAD_TO_CURRENCY.MAD = 1;
  if (!rates) {
    MAD_TO_CURRENCY.EUR = DEFAULT_MAD_TO_CURRENCY.EUR;
    MAD_TO_CURRENCY.USD = DEFAULT_MAD_TO_CURRENCY.USD;
    MAD_TO_CURRENCY.GBP = DEFAULT_MAD_TO_CURRENCY.GBP;
    return;
  }
  MAD_TO_CURRENCY.EUR =
    rates.EUR && rates.EUR > 0 ? rates.EUR : DEFAULT_MAD_TO_CURRENCY.EUR;
  MAD_TO_CURRENCY.USD =
    rates.USD && rates.USD > 0 ? rates.USD : DEFAULT_MAD_TO_CURRENCY.USD;
  MAD_TO_CURRENCY.GBP =
    rates.GBP && rates.GBP > 0 ? rates.GBP : DEFAULT_MAD_TO_CURRENCY.GBP;
}

export const CURRENCY_META: Record<
  Currency,
  { symbol: string; code: Currency; label: string }
> = {
  MAD: { symbol: 'MAD', code: 'MAD', label: 'MAD (DH)' },
  EUR: { symbol: '€', code: 'EUR', label: 'EUR (€)' },
  USD: { symbol: '$', code: 'USD', label: 'USD ($)' },
  GBP: { symbol: '£', code: 'GBP', label: 'GBP (£)' },
};

export function convertFromMad(amountMad: number, currency: Currency): number {
  return amountMad * MAD_TO_CURRENCY[currency];
}

function getIntlLocale(language: Language): string {
  if (language === 'ar') return 'ar-MA-u-nu-latn';
  return language === 'fr' ? 'fr-FR' : 'en-US';
}

export function formatMoney(
  amountMad: number,
  currency: Currency,
  language: Language,
  options?: { decimals?: number }
): string {
  const converted = convertFromMad(amountMad, currency);
  const decimals = options?.decimals ?? 0;
  const locale = getIntlLocale(language);

  const formattedNumber = new Intl.NumberFormat(locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(converted);

  if (currency === 'MAD') {
    return language === 'ar' ? `${formattedNumber} د.م.` : `${formattedNumber} MAD`;
  }
  if (currency === 'EUR') {
    return language === 'fr' ? `${formattedNumber} €` : `€${formattedNumber}`;
  }
  if (currency === 'USD') {
    return `$${formattedNumber}`;
  }
  return `£${formattedNumber}`;
}

export function formatCompactMoney(
  amountMad: number,
  currency: Currency,
  language: Language
): string {
  const converted = convertFromMad(amountMad, currency);
  const abs = Math.abs(converted);
  const sign = converted < 0 ? '-' : '';
  let shortNum: string;
  if (abs >= 1_000_000) {
    shortNum = `${(abs / 1_000_000).toFixed(1)}M`;
  } else if (abs >= 1_000) {
    shortNum = `${(abs / 1_000).toFixed(abs >= 10_000 ? 0 : 1)}k`;
  } else {
    shortNum = `${Math.round(abs)}`;
  }

  if (currency === 'MAD') return language === 'ar' ? `${sign}${shortNum} د.م.` : `${sign}${shortNum} MAD`;
  if (currency === 'EUR') return language === 'fr' ? `${sign}${shortNum} €` : `${sign}€${shortNum}`;
  if (currency === 'USD') return `${sign}$${shortNum}`;
  return `${sign}£${shortNum}`;
}

export function formatMonthLabel(monthStr: string, language: Language): string {
  const [yearStr, monthNumStr] = monthStr.split('-');
  const year = Number(yearStr);
  const monthIndex = Number(monthNumStr) - 1;
  const date = new Date(year, monthIndex, 1);
  const label = new Intl.DateTimeFormat(getIntlLocale(language), {
    month: 'long',
    year: 'numeric',
  }).format(date);
  return language === 'ar' ? label : label.charAt(0).toUpperCase() + label.slice(1);
}

export function formatShortMonth(monthStr: string, language: Language): string {
  const [yearStr, monthNumStr] = monthStr.split('-');
  const date = new Date(Number(yearStr), Number(monthNumStr) - 1, 1);
  const label = new Intl.DateTimeFormat(getIntlLocale(language), {
    month: 'short',
  }).format(date);
  return language === 'ar' ? label : label.charAt(0).toUpperCase() + label.slice(1).replace('.', '');
}

export function formatDate(dateStr: string | undefined, language: Language): string {
  if (!dateStr) return '—';
  const parts = dateStr.split('T')[0].split('-');
  if (parts.length !== 3) return dateStr;
  const date = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  return new Intl.DateTimeFormat(getIntlLocale(language), {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}
