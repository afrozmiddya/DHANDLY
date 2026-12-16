import type { SupportedLanguage } from "./translations";

const LOCALE_MAP: Record<SupportedLanguage, string> = {
  en: "en-IN",
  bn: "bn-IN",
  hi: "hi-IN",
};

export function getIntlLocale(lang: SupportedLanguage): string {
  return LOCALE_MAP[lang] || "en-IN";
}

export function formatCurrency(amount: number, lang: SupportedLanguage = "en"): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat(getIntlLocale(lang), {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(safe);
}

export function formatNumber(value: number, lang: SupportedLanguage = "en"): string {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat(getIntlLocale(lang), {
    maximumFractionDigits: 2,
  }).format(safe);
}

export function formatDate(dateInput: string | Date, lang: SupportedLanguage = "en"): string {
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) return String(dateInput);
  return new Intl.DateTimeFormat(getIntlLocale(lang), {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(date);
}
