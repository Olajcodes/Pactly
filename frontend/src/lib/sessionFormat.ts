import { getActiveLocale, translate, type Locale } from "../i18n/catalogue";

/** `sessionFormat`'s raw backend value ("video" | "in_person") becomes a
 * human label through the catalogue, so both screens share one wording in
 * every language. Unknown values pass through unchanged. */
export function formatSessionFormat(sessionFormat: string, locale: Locale = getActiveLocale()): string {
  if (sessionFormat === "video") return translate(locale, "session.video");
  if (sessionFormat === "in_person") return translate(locale, "session.inPerson");
  return sessionFormat;
}
