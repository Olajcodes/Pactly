import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import {
  createTranslator,
  getActiveLocale,
  initialLocale,
  setActiveLocale,
  storeLocale,
  type Locale,
  type Translator,
} from "./catalogue";
import { createFormatters, type Formatters } from "./format";

export interface I18nValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: Translator;
  format: Formatters;
}

function makeValue(locale: Locale, setLocale: (locale: Locale) => void): I18nValue {
  return {
    locale,
    setLocale,
    t: createTranslator(locale),
    format: createFormatters(locale),
  };
}

const defaultLocale: Locale = getActiveLocale();
const I18nContext = createContext<I18nValue>(
  makeValue(defaultLocale, (locale) => {
    setActiveLocale(locale);
  }),
);

export function I18nProvider({
  children,
  locale: forcedLocale,
}: {
  children: ReactNode;
  /** Test seam: pin the language without touching storage. */
  locale?: Locale;
}) {
  const [locale, setLocaleState] = useState<Locale>(() => forcedLocale ?? initialLocale());

  const setLocale = useCallback(
    (next: Locale) => {
      setActiveLocale(next);
      if (!forcedLocale) storeLocale(next);
      setLocaleState(next);
    },
    [forcedLocale],
  );

  useEffect(() => {
    if (forcedLocale) {
      setActiveLocale(forcedLocale);
      if (typeof document !== "undefined" && document.documentElement) {
        document.documentElement.lang = forcedLocale;
      }
    }
  }, [forcedLocale]);

  useEffect(() => {
    setActiveLocale(locale);
    if (typeof document !== "undefined" && document.documentElement) {
      document.documentElement.lang = locale;
    }
  }, [locale]);

  const value = useMemo(() => makeValue(locale, setLocale), [locale, setLocale]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  return useContext(I18nContext);
}
