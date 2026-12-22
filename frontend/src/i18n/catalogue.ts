import { catalogues, en, type MessageKey } from "./messages";

export type { MessageKey } from "./messages";

export const LOCALES = ["en", "tr"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";
export const LOCALE_STORAGE_KEY = "pactly.locale";
export const LOCALE_LABELS: Record<Locale, string> = { en: "English", tr: "Türkçe" };

export type MessageParams = Record<string, string | number | undefined>;

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

/** Chooses the active language: a valid stored preference first, then the
 * browser's languages (Turkish if any preferred language starts with "tr"),
 * then English. */
export function detectLocale(stored: string | null | undefined, languages: readonly string[] = []): Locale {
  if (isLocale(stored)) return stored;
  for (const language of languages) {
    if (typeof language === "string" && language.toLowerCase().startsWith("tr")) return "tr";
  }
  return DEFAULT_LOCALE;
}

export function getStoredLocale(): Locale | undefined {
  try {
    if (typeof localStorage === "undefined") return undefined;
    const value = localStorage.getItem(LOCALE_STORAGE_KEY);
    return isLocale(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

export function storeLocale(locale: Locale): void {
  try {
    if (typeof localStorage !== "undefined") localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // Storage may be unavailable (private mode, tests).
  }
}

export function browserLanguages(): string[] {
  if (typeof navigator === "undefined") return [];
  if (Array.isArray(navigator.languages) && navigator.languages.length > 0) return [...navigator.languages];
  return navigator.language ? [navigator.language] : [];
}

export function initialLocale(): Locale {
  return detectLocale(getStoredLocale(), browserLanguages());
}

let activeLocale: Locale = initialLocale();

export function getActiveLocale(): Locale {
  return activeLocale;
}

export function setActiveLocale(locale: Locale): void {
  activeLocale = locale;
  if (typeof document !== "undefined" && document.documentElement) {
    document.documentElement.lang = locale;
  }
}

/** Replaces `{name}` placeholders. Missing values keep the placeholder. */
export function interpolate(template: string, params: MessageParams = {}): string {
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name];
    return value === undefined ? match : String(value);
  });
}

export function hasMessage(key: string): key is MessageKey {
  return Object.prototype.hasOwnProperty.call(en, key);
}

export function translate(locale: Locale, key: MessageKey, params?: MessageParams): string {
  const template = catalogues[locale][key] ?? en[key];
  return interpolate(template, params);
}

/** Picks `_one` / `_other` (or the exact CLDR category) by
 * `Intl.PluralRules` for the locale. */
export function translatePlural(
  locale: Locale,
  baseKey: string,
  count: number,
  params: MessageParams = {},
): string {
  const category = new Intl.PluralRules(locale).select(count);
  const exactKey = `${baseKey}_${category}`;
  const otherKey = `${baseKey}_other`;
  const key = hasMessage(exactKey) ? exactKey : hasMessage(otherKey) ? otherKey : undefined;
  if (!key) return baseKey;
  return translate(locale, key, { count, ...params });
}

export type Translator = ((key: MessageKey, params?: MessageParams) => string) & {
  locale: Locale;
  plural: (baseKey: string, count: number, params?: MessageParams) => string;
};

export function createTranslator(locale: Locale): Translator {
  const t = ((key: MessageKey, params?: MessageParams) => translate(locale, key, params)) as Translator;
  t.locale = locale;
  t.plural = (baseKey, count, params) => translatePlural(locale, baseKey, count, params);
  return t;
}

export function hasAnyTranslation(locale: Locale, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(catalogues[locale], key);
}
