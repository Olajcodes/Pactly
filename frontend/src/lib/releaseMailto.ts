import { createTranslator, getActiveLocale, type Locale } from "../i18n/catalogue";
import { createFormatters } from "../i18n/format";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface ReleaseMailtoInput {
  /** Escrow state from the booking payload. Mailto only when `"released"`. */
  escrowState: "locked" | "released" | "refunded" | null;
  /** Optional client email on the booking. Absent/empty → no mailto. */
  clientEmail: string | null | undefined;
  /** Issue #150: Optional one-off recipient typed by the shop on release. */
  oneOffRecipient?: string | null | undefined;
  /** Shop / provider display name included in the draft. */
  shopName: string;
  /** UTC epoch seconds for the appointment, or null when unknown. */
  slotStartsAt: number | null;
  /** Absolute proof page URL for this booking. */
  proofUrl: string;
  /** Issue #274: the draft uses the booking's language (defaults to the
   * active interface language). */
  locale?: Locale;
}

/**
 * Build a `mailto:` draft the shop can open after the deposit is released.
 * Pactly never sends mail — this only prepares a client-side mail draft.
 * Returns `undefined` when the booking is not released or has no valid recipient email.
 */
export function buildReleaseMailto(input: ReleaseMailtoInput): string | undefined {
  if (input.escrowState !== "released") return undefined;

  let email: string | undefined;
  if (input.oneOffRecipient !== undefined && input.oneOffRecipient !== null && input.oneOffRecipient.trim() !== "") {
    const trimmed = input.oneOffRecipient.trim();
    if (!EMAIL_REGEX.test(trimmed)) {
      return undefined;
    }
    email = trimmed;
  } else {
    email = input.clientEmail?.trim();
  }

  if (!email || !EMAIL_REGEX.test(email)) return undefined;

  const locale = input.locale ?? getActiveLocale();
  const t = createTranslator(locale);
  const format = createFormatters(locale);

  const shop = input.shopName.trim() || t("mailto.shopFallback");
  const when =
    input.slotStartsAt !== null
      ? format.dateTime(input.slotStartsAt)
      : t("mailto.appointmentTime");

  const subject = t("mailto.subject", { shop });
  const body = [
    t("mailto.greeting"),
    "",
    t("mailto.body", { shop, when }),
    "",
    t("mailto.proofLabel", { url: input.proofUrl }),
  ].join("\n");

  return `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/** Public proof page URL for a booking (shareable escrow proof). */
export function bookingProofUrl(bookingId: string, origin: string = typeof window !== "undefined" ? window.location.origin : ""): string {
  const base = origin.replace(/\/$/, "");
  return `${base}/proof/${bookingId}`;
}
