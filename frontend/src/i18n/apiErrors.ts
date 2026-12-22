import { ApiError } from "../api/client";
import { hasMessage, type Translator } from "./catalogue";

/**
 * Renders API failures from their `code` through the message catalogue.
 * The server's own message is shown only when the code is unknown
 * (issue #274), and failure classes never claim money stayed put when the
 * outcome is unknown (issue #276).
 */
export function describeApiError(error: unknown, t: Translator): string {
  if (!(error instanceof ApiError)) {
    return t("error.unexpected");
  }
  if (error.aborted) {
    return "";
  }

  if (error.failureKind === "unknown-outcome") {
    return hasMessage(`error.${error.code}`) ? t(`error.${error.code}` as never) : t("error.OUTCOME_UNKNOWN");
  }
  if (error.failureKind === "not-sent") {
    if (hasMessage(`error.${error.code}`)) return t(`error.${error.code}` as never);
    return t("error.notSent");
  }
  if (error.failureKind === "unavailable") {
    if (hasMessage(`error.${error.code}`)) return t(`error.${error.code}` as never);
    return t("error.unavailable");
  }

  // Refused by the server: prefer the catalogue entry for its code, and fall
  // back to the server sentence only when the code is unknown.
  if (hasMessage(`error.${error.code}`)) {
    return t(`error.${error.code}` as never);
  }
  return error.message || t("error.refused");
}

export function describeRetryNotice(code: "RATE_LIMITED" | "OFFLINE", retryAfterMs: number, t: Translator): string {
  if (code === "OFFLINE") return t("error.OFFLINE");
  return t("error.rateLimited", { seconds: Math.max(1, Math.ceil(retryAfterMs / 1000)) });
}
