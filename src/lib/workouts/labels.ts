/**
 * Wording shared by the /workouts page and its live script.
 */

import { pluralize } from "../text";
import type { ClubKey, DayWindow } from "./types";

const NOON = 12 * 60;

export const CLUB_NAMES: Record<ClubKey, string> = {
  courtside: "Courtside",
  clublg: "Club LG",
};

export function classCountUnit(count: number): string {
  return pluralize(count, "class", "classes");
}

/** 990 → "4:30 PM", 480 → "8:00 AM", 720 → "noon". */
export function clockLabel(minutes: number): string {
  if (minutes === NOON) return "noon";
  const hour = Math.floor(minutes / 60) % 12 || 12;
  const minute = String(minutes % 60).padStart(2, "0");
  const period = minutes < NOON ? "AM" : "PM";
  return `${hour}:${minute} ${period}`;
}

/** A time split for a timetable column: 990 → ["4:30", "PM"], 720 → ["Noon", ""]. */
export function clockParts(minutes: number): [digits: string, period: string] {
  if (minutes === NOON) return ["Noon", ""];
  const [digits, period] = clockLabel(minutes).split(" ");
  return [digits, period];
}

/** When a class ends, as read after its start: "10:50", "noon", or "12:20 PM" across noon. */
export function endLabel(startMin: number, endMin: number): string {
  const full = clockLabel(endMin);
  if (endMin === NOON) return full;
  return (startMin < NOON) === (endMin < NOON) ? full.split(" ")[0] : full;
}

/** "10 AM–1 PM", "8 AM–noon". */
export function windowLabel({ startMin, endMin }: DayWindow): string {
  const start = clockLabel(startMin).replace(":00 ", " ");
  const end = clockLabel(endMin).replace(":00 ", " ");
  return `${start}–${end}`;
}

/** What to call a class window: "Morning" before 10, "Midday" before 2 PM, else "Afternoon". */
export function windowName({ startMin }: DayWindow): string {
  if (startMin < 10 * 60) return "Morning";
  return startMin < 14 * 60 ? "Midday" : "Afternoon";
}

const SMALL = [
  "No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten",
  "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen",
];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty"];

/** Counts open sentences, so they're spelled out: 4 → "Four", 23 → "Twenty-three". */
export function countWord(n: number): string {
  if (n < SMALL.length) return SMALL[n];
  const tens = TENS[Math.floor(n / 10)];
  if (!tens) return String(n);
  return n % 10 ? `${tens}-${SMALL[n % 10].toLowerCase()}` : tens;
}

export interface SummaryClass {
  start: number;
  name: string;
}

/** Today's one-line summary: how many classes are left and when the next one starts. */
export function daySummary(upcoming: SummaryClass[], started: number): string {
  if (!upcoming.length) return started ? "Nothing else starts today." : "That’s it for today.";
  const first = upcoming[0];
  const at = clockLabel(first.start);
  if (started) {
    return upcoming.length === 1
      ? `One more: ${first.name} at ${at}.`
      : `${countWord(upcoming.length)} more, the next at ${at}.`;
  }
  if (upcoming.length === 1) return `One class: ${first.name} at ${at}.`;
  const sameTime = upcoming.every((item) => item.start === first.start);
  return `${countWord(upcoming.length)} classes, ${sameTime ? "all" : "the first"} at ${at}.`;
}
