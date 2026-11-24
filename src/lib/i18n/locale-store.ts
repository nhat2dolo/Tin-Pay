"use client";

import { useSyncExternalStore } from "react";
import {
  DEFAULT_LOCALE,
  getDictionary,
  isValidLocale,
  resolveLocale,
  type Dictionary,
  type Locale,
} from "@/lib/i18n";

const LOCALE_STORAGE_KEY = "tinpay_locale";
const LOCALE_EVENT = "tinpay:locale-change";

function subscribeLocale(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }

  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === LOCALE_STORAGE_KEY) {
      onStoreChange();
    }
  };

  window.addEventListener("storage", handleStorage);
  window.addEventListener(LOCALE_EVENT, onStoreChange);

  return () => {
    window.removeEventListener("storage", handleStorage);
    window.removeEventListener(LOCALE_EVENT, onStoreChange);
  };
}

function getClientLocaleSnapshot(): Locale {
  if (typeof window === "undefined") {
    return DEFAULT_LOCALE;
  }

  try {
    return resolveLocale(window.localStorage.getItem(LOCALE_STORAGE_KEY));
  } catch {
    return DEFAULT_LOCALE;
  }
}

function getServerLocaleSnapshot(): Locale {
  return DEFAULT_LOCALE;
}

export function setLocale(nextLocale: Locale): void {
  if (!isValidLocale(nextLocale) || typeof window === "undefined") {
    return;
  }

  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, nextLocale);
  } catch {
    // Ignore storage errors in restricted/incognito environments.
  }

  if (typeof document !== "undefined") {
    document.documentElement.lang = nextLocale;
  }

  window.dispatchEvent(new Event(LOCALE_EVENT));
}

export function useLocale(): {
  locale: Locale;
  setLocale: (nextLocale: Locale) => void;
  t: Dictionary;
} {
  const locale = useSyncExternalStore(
    subscribeLocale,
    getClientLocaleSnapshot,
    getServerLocaleSnapshot
  );

  return {
    locale,
    setLocale,
    t: getDictionary(locale),
  };
}
