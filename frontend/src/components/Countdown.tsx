import { useEffect, useRef, useState } from "react";

import { remainingFreeCancelSeconds } from "../lib/serverCancel";
import { useI18n } from "../i18n/I18nProvider";
import { useAnnouncer } from "./Announcer";

export interface CountdownProps {
  /** UTC epoch seconds -- `bookings.cancel_deadline`. Absent/null means
   * this booking has no free-cancellation deadline; no countdown is shown. */
  cancelDeadline: number | null | undefined;
  /** UTC epoch seconds from the booking payload. Required whenever a
   * deadline is present -- the countdown is computed from this and
   * `cancelDeadline`, not from the browser clock alone. */
  serverTime: number | undefined;
  /** Free-cancellation copy only applies once the deposit is actually in
   * escrow. A hold with no lock has nothing to refund yet. */
  depositLocked?: boolean;
}

/** Turns `alert` under six hours -- the spec's own "Always" rule. */
const ALERT_THRESHOLD_SECONDS = 6 * 60 * 60;

/** "No more than one announcement per minute" (the spec's own "Always"
 * rule) -- the countdown's own text only changes on this tick. */
const TICK_MS = 60_000;

/** Announcement thresholds (seconds left): six hours, one hour, fifteen
 * minutes and ended (issue #275). */
function thresholdBucket(secondsLeft: number): 0 | 1 | 2 | 3 | 4 {
  if (secondsLeft <= 0) return 0;
  if (secondsLeft < 15 * 60) return 1;
  if (secondsLeft < 60 * 60) return 2;
  if (secondsLeft < ALERT_THRESHOLD_SECONDS) return 3;
  return 4;
}

/**
 * The free-cancellation countdown: "Free cancellation · 2d 19h" while time
 * remains, an alert tone under six hours, and "Window closed" once the
 * deadline has passed. Remaining time is `cancelDeadline - (serverTime +
 * elapsedSinceSync)`. Threshold announcements go through the page's one
 * Announcer (issue #275), so this element owns no live region itself.
 */
export function Countdown({ cancelDeadline, serverTime, depositLocked = true }: CountdownProps) {
  const { t, format } = useI18n();
  const { announce } = useAnnouncer();
  const [syncedAtMs, setSyncedAtMs] = useState(() => Date.now());
  const [, setTick] = useState(0);
  const previousBucket = useRef<number | null>(null);

  // Resync the local elapsed baseline whenever the server clock (or
  // deadline) arrives or is refreshed from a refetch.
  useEffect(() => {
    setSyncedAtMs(Date.now());
  }, [serverTime, cancelDeadline]);

  useEffect(() => {
    const interval = setInterval(() => setTick((n) => n + 1), TICK_MS);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    previousBucket.current = null;
  }, [cancelDeadline, serverTime]);

  const secondsLeft =
    depositLocked && cancelDeadline != null && serverTime != null
      ? remainingFreeCancelSeconds({ cancelDeadline, serverTime, syncedAtMs })
      : null;
  const bucket = secondsLeft === null ? null : thresholdBucket(secondsLeft);

  useEffect(() => {
    if (bucket === null) return;
    const previous = previousBucket.current;
    if (previous === bucket) return;
    previousBucket.current = bucket;
    if (previous === null) return;
    if (bucket === 0) {
      announce(t("countdown.announceEnded"));
    } else if (bucket === 1) {
      announce(t("countdown.announceMinutes", { minutes: 15 }));
    } else if (bucket === 2) {
      announce(t("countdown.announceHours", { hours: 1 }));
    } else if (bucket === 3) {
      announce(t("countdown.announceHours", { hours: 6 }));
    }
  }, [bucket, announce, t]);

  if (!depositLocked) {
    return <p className="countdown">{t("countdown.heldNoDeposit")}</p>;
  }

  if (cancelDeadline == null || serverTime == null || secondsLeft === null) {
    return null;
  }

  if (secondsLeft <= 0) {
    return <p className="countdown countdown--alert">{t("countdown.windowClosed")}</p>;
  }

  const alert = secondsLeft < ALERT_THRESHOLD_SECONDS;
  return (
    <p className={`countdown tabular-nums${alert ? " countdown--alert" : ""}`}>
      {t("countdown.freeCancellation", { duration: format.duration(secondsLeft) })}
    </p>
  );
}
