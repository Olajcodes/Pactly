/**
 * Slot/day label helpers. All formatting goes through `i18n/format.ts`
 * (issue #274) so dates, times and the "Today" label follow the active
 * language while still honouring the shop's timezone where known.
 */
import { getActiveLocale, translate, type Locale } from "../i18n/catalogue";
import { createFormatters } from "../i18n/format";

export function formatSlotTime(startsAt: number, timeZone?: string, locale: Locale = getActiveLocale()): string {
  return createFormatters(locale).time(startsAt, timeZone);
}

export function formatSlotDay(startsAt: number, timeZone?: string, locale: Locale = getActiveLocale()): string {
  return createFormatters(locale).date(startsAt, timeZone);
}

/** Issue #64: the shop's own weekday and time for one stored instant --
 * `Mon 15:00` -- regardless of what zone the viewer's browser is in. */
export function formatSlotWeekdayTime(startsAt: number, timeZone: string, locale: Locale = getActiveLocale()): string {
  return createFormatters(locale).time(startsAt, timeZone, { weekday: true });
}

/** Weekday, time and the shop's timezone name together -- every slot on the
 * profile and booking pages carries this while a shop's zone is known. */
export function formatSlotWithZone(startsAt: number, timeZone: string, locale: Locale = getActiveLocale()): string {
  return `${formatSlotWeekdayTime(startsAt, timeZone, locale)} (${timeZone})`;
}

/** Short day label for a slot chip with no day heading above it:
 * "Today 17:30", "Sat 11:00" -- localised through the catalogue. */
export function formatSlotDayShort(startsAt: number, locale: Locale = getActiveLocale()): string {
  const date = new Date(startsAt * 1000);
  const now = new Date();
  const isToday =
    date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate();
  return isToday ? translate(locale, "slot.today") : weekdayShort(startsAt, locale);
}

function formattersFor(locale: Locale) {
  return createFormatters(locale);
}

/** Weekday short name only, in the active language. */
function weekdayShort(startsAt: number, locale: Locale): string {
  return new Date(startsAt * 1000).toLocaleDateString(locale, { weekday: "short" });
}

export interface SlotDayGroup {
  dayLabel: string;
  dateISO: string;
  slots: number[];
}

/** Groups already-ascending slots by the viewer's local calendar day,
 * preserving ascending order within and across groups. */
export function groupSlotsByDay(slots: number[], timeZone?: string, locale: Locale = getActiveLocale()): SlotDayGroup[] {
  const groups: SlotDayGroup[] = [];
  for (const slot of slots) {
    const date = new Date(slot * 1000);
    const dayLabel = formattersFor(locale).date(slot, timeZone);
    const dateISO = date.toISOString().slice(0, 10);
    const currentGroup = groups[groups.length - 1];
    if (currentGroup && currentGroup.dayLabel === dayLabel) {
      currentGroup.slots.push(slot);
    } else {
      groups.push({ dayLabel, dateISO, slots: [slot] });
    }
  }
  return groups;
}

export { weekdayShort };
