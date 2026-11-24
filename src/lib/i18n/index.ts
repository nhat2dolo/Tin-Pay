import {
  DEFAULT_LOCALE,
  DICTIONARIES,
  SUPPORTED_LOCALES,
  type Dictionary,
  type Locale,
} from "@/lib/i18n/dictionaries";

export { DEFAULT_LOCALE, DICTIONARIES, SUPPORTED_LOCALES };
export type { Dictionary, Locale };

export function isValidLocale(value: unknown): value is Locale {
  return (
    typeof value === "string" &&
    (SUPPORTED_LOCALES as readonly string[]).includes(value)
  );
}

export function resolveLocale(value: unknown): Locale {
  return isValidLocale(value) ? value : DEFAULT_LOCALE;
}

export function getDictionary(locale: Locale): Dictionary {
  return DICTIONARIES[locale];
}
