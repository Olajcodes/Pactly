import { translate, type Locale } from "./catalogue";

/**
 * The one place dates, times, durations, relative times and numbers become
 * text for the interface (issue #274). Built on `Intl`, with the active
 * language and an optional shop timezone.
 */
export interface Formatters {
  locale: Locale;
  number(value: number, options?: Intl.NumberFormatOptions): string;
  date(epochSeconds: number, timeZone?: string): string;
  time(epochSeconds: number, timeZone?: string, options?: { weekday?: boolean }): string;
  dateTime(epochSeconds: number, timeZone?: string): string;
  duration(totalSeconds: number): string;
  relative(epochSeconds: number, nowMs?: number): string;
}

const DAY_FORMAT: Intl.DateTimeFormatOptions = { weekday: "short", month: "short", day: "numeric" };
const TIME_FORMAT: Intl.DateTimeFormatOptions = { hour: "numeric", minute: "2-digit" };
const WEEKDAY_FORMAT: Intl.DateTimeFormatOptions = { weekday: "short" };

export function createFormatters(locale: Locale): Formatters {
  const number = (value: number, options?: Intl.NumberFormatOptions): string =>
    new Intl.NumberFormat(locale, options).format(value);

  const date = (epochSeconds: number, timeZone?: string): string =>
    new Date(epochSeconds * 1000).toLocaleDateString(
      locale,
      timeZone ? { ...DAY_FORMAT, timeZone } : DAY_FORMAT,
    );

  const time = (
    epochSeconds: number,
    timeZone?: string,
    options: { weekday?: boolean } = {},
  ): string => {
    const formatOptions: Intl.DateTimeFormatOptions = options.weekday
      ? { ...WEEKDAY_FORMAT, ...TIME_FORMAT }
      : TIME_FORMAT;
    return new Date(epochSeconds * 1000).toLocaleTimeString(
      locale,
      timeZone ? { ...formatOptions, timeZone } : formatOptions,
    );
  };

  const dateTime = (epochSeconds: number, timeZone?: string): string =>
    `${date(epochSeconds, timeZone)} · ${time(epochSeconds, timeZone)}`;

  const duration = (totalSeconds: number): string => {
    const safe = Math.max(0, Math.floor(totalSeconds));
    const days = Math.floor(safe / 86400);
    const hours = Math.floor((safe % 86400) / 3600);
    const minutes = Math.floor((safe % 3600) / 60);
    const unit = (key: "countdown.unitDays" | "countdown.unitHours" | "countdown.unitMinutes", value: number) =>
      `${number(value)}${translate(locale, key)}`;
    if (days > 0) return `${unit("countdown.unitDays", days)} ${unit("countdown.unitHours", hours)}`;
    if (hours > 0) return `${unit("countdown.unitHours", hours)} ${unit("countdown.unitMinutes", minutes)}`;
    return unit("countdown.unitMinutes", Math.max(minutes, 0));
  };

  const relative = (epochSeconds: number, nowMs: number = Date.now()): string => {
    const diffSeconds = Math.round((epochSeconds * 1000 - nowMs) / 1000);
    const formatter = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
    const absolute = Math.abs(diffSeconds);
    if (absolute < 60) return formatter.format(diffSeconds, "second");
    if (absolute < 3600) return formatter.format(Math.round(diffSeconds / 60), "minute");
    if (absolute < 86400) return formatter.format(Math.round(diffSeconds / 3600), "hour");
    return formatter.format(Math.round(diffSeconds / 86400), "day");
  };

  return { locale, number, date, time, dateTime, duration, relative };
}
