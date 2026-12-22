import type { BookingLifecycle } from "../api/types";
import { createTranslator, getActiveLocale, type Locale } from "../i18n/catalogue";
import { useI18n } from "../i18n/I18nProvider";

export interface StateLabelProps {
  lifecycle: BookingLifecycle;
  /** Which side is looking at this booking -- a resolved dispute's outcome
   * reads differently depending on whose deposit it is (the spec's own
   * "Resolved" row: "Refunded to you" for the client, "Refunded to the
   * client" for the provider). */
  viewer: "client" | "provider";
  /** The shop declined this hold -- replaces the lifecycle wording. */
  declined?: boolean;
}

/** The spec's own "Resolved" wording, one direction per viewer per outcome
 * -- never inferred, so a new outcome value can never silently produce a
 * sentence nobody wrote. */
const RESOLVED_OUTCOME_KEYS: Record<"client" | "provider", Record<"refund-client" | "pay-provider", "state.resolvedRefundYou" | "state.resolvedPaidProvider" | "state.resolvedRefundClient" | "state.resolvedPaidYou">> = {
  client: { "refund-client": "state.resolvedRefundYou", "pay-provider": "state.resolvedPaidProvider" },
  provider: { "refund-client": "state.resolvedRefundClient", "pay-provider": "state.resolvedPaidYou" },
};

/**
 * The spec's own lifecycle label mapping, from the latest recorded action
 * (Boundaries & Constraints): no action yet (a hold with nothing recorded)
 * reads "Waiting for your lock"; `funded` / `completed` (Story 3.6) /
 * `approved` / `disputed` / `released` map one-to-one; `resolved` adds the
 * outcome in words. Exported separately from the component so a page can
 * also use the plain text (a `<title>`, a test) without rendering the pill.
 */
export function bookingStateLabel({ lifecycle, viewer, declined, locale }: StateLabelProps & { locale?: Locale }): string {
  const t = createTranslator(locale ?? getActiveLocale());
  if (declined) return t("state.declined");
  switch (lifecycle.action) {
    case "funded":
      return t("state.funded");
    case "completed":
      return t("state.completed");
    case "approved":
      return t("state.readyToRelease");
    case "disputed":
      return t("state.inResolution");
    case "released":
      return t("state.released");
    case "resolved": {
      const outcomeKey = lifecycle.outcome ? RESOLVED_OUTCOME_KEYS[viewer][lifecycle.outcome] : undefined;
      return outcomeKey ? `${t("state.resolved")} · ${t(outcomeKey)}` : t("state.resolved");
    }
    default:
      return t("state.waitingForLock");
  }
}

function stateTone(action: BookingLifecycle["action"]): "neutral" | "positive" | "alert" {
  if (action === "disputed") return "alert";
  if (action === "released" || action === "resolved") return "positive";
  return "neutral";
}

/**
 * DESIGN.md's Accessibility Floor: "state never colour-only" (AC3). The
 * colour (`state-label--*`) is always paired with the label text itself --
 * removing the class still leaves a complete sentence.
 */
export function StateLabel(props: StateLabelProps) {
  const { t, locale } = useI18n();
  if (props.declined) {
    return <span className="state-label state-label--neutral">{t("state.declined")}</span>;
  }
  const tone = stateTone(props.lifecycle.action);
  return (
    <span className={`state-label state-label--${tone}`} data-tone={tone}>
      {bookingStateLabel({ ...props, locale })}
    </span>
  );
}
