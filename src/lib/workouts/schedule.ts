/**
 * /workouts: the coming week of classes at Courtside and Club LG, today first. Each class must
 * fit entirely inside one of the day's windows. Cancelled classes are left out, and a streamed
 * copy folds into its in-person class as "Also virtual".
 */

import { toErrMsg } from "../apiHelpers";
import { MS_PER_MINUTE } from "../time";
import { createTtlCache } from "../ttlCache";
import { addDaysIso, isWeekday, monthDayLabel, pacificClock, shortDateLabel, weekdayName } from "./clock";
import { fetchClubLg, fetchCourtside } from "./sources";
import type { ClubKey, DayWindow, ScheduleDay, SourceStatus, WorkoutClass, WorkoutSchedule } from "./types";

/** Weekdays, 10 AM to 1 PM and 3 to 5:30 PM. */
export const WEEKDAY_WINDOWS: readonly DayWindow[] = [
  { startMin: 10 * 60, endMin: 13 * 60 },
  { startMin: 15 * 60, endMin: 17 * 60 + 30 },
];
/** Saturday and Sunday, 8:00 AM to noon. */
export const WEEKEND_WINDOWS: readonly DayWindow[] = [{ startMin: 8 * 60, endMin: 12 * 60 }];
/** Today and the six days after it; one more day waits in reserve. */
const DAYS_SHOWN = 7;
const AQUA_FIT = /^aqua[\s-]*fit\b/i;

function windowsFor(date: string): readonly DayWindow[] {
  return isWeekday(date) ? WEEKDAY_WINDOWS : WEEKEND_WINDOWS;
}

/** `count` consecutive dates starting with `todayIso`. */
export function upcomingDates(todayIso: string, count: number): string[] {
  return Array.from({ length: count }, (_, offset) => addDaysIso(todayIso, offset));
}

function extendsBeyondWindow(
  item: Pick<WorkoutClass, "startMin" | "endMin">,
  window: DayWindow,
): boolean {
  return item.startMin < window.startMin || item.endMin > window.endMin;
}

/** The class fits entirely inside one of its day's windows. */
export function inWindow(item: Pick<WorkoutClass, "date" | "startMin" | "endMin">): boolean {
  return (
    item.endMin > item.startMin &&
    windowsFor(item.date).some((window) => !extendsBeyondWindow(item, window))
  );
}

/**
 * Club LG streams some classes alongside the in-person session. A stream with an in-person twin
 * (same club, day, times and instructor) becomes an "Also virtual" tag; a stream-only class stays.
 */
export function mergeVirtualTwins(classes: WorkoutClass[]): WorkoutClass[] {
  const inPerson = classes.filter((item) => !item.virtual);
  const merged = [...inPerson];
  for (const stream of classes.filter((item) => item.virtual)) {
    const twin = inPerson.find(
      (item) =>
        item.club === stream.club &&
        item.date === stream.date &&
        item.startMin === stream.startMin &&
        item.endMin === stream.endMin &&
        (item.instructor ?? "") === (stream.instructor ?? ""),
    );
    if (!twin) {
      merged.push(stream);
    } else if (!twin.tags.some((tag) => tag.kind === "virtual")) {
      twin.tags.push({ kind: "virtual", label: "Also virtual" });
    }
  }
  return merged;
}

const CLUB_ORDER: Record<ClubKey, number> = { courtside: 0, clublg: 1 };

function compareScheduledClasses(a: WorkoutClass, b: WorkoutClass): number {
  return (
    a.startMin - b.startMin ||
    a.endMin - b.endMin ||
    CLUB_ORDER[a.club] - CLUB_ORDER[b.club] ||
    a.title.localeCompare(b.title)
  );
}

/**
 * Group classes into day sections, today first. The reserve day (`extra`, the same weekday next
 * week) shows once today's window has passed, so a full week stays on screen.
 */
export function buildDays(todayIso: string, classes: WorkoutClass[]): ScheduleDay[] {
  const dates = upcomingDates(todayIso, DAYS_SHOWN + 1);
  const tomorrowIso = dates[1];
  // Filter before merging so a stream whose in-person twin was cancelled still shows.
  const eligible = mergeVirtualTwins(
    classes.filter(
      (item) => !item.cancelled && !AQUA_FIT.test(item.title) && dates.includes(item.date) && inWindow(item),
    ),
  );
  return dates.map((date, index) => {
    let relativeHeading: string | undefined;
    if (date === todayIso) relativeHeading = "Today";
    else if (date === tomorrowIso) relativeHeading = "Tomorrow";
    return {
      date,
      isToday: index === 0,
      heading: relativeHeading ?? weekdayName(date),
      // A weekday heading already names the day; "Today"/"Tomorrow" need it spelled out.
      dateLabel: relativeHeading ? shortDateLabel(date) : monthDayLabel(date),
      windows: windowsFor(date),
      extra: index === DAYS_SHOWN,
      classes: eligible.filter((item) => item.date === date).sort(compareScheduledClasses),
    };
  });
}

export interface ClassSlot {
  startMin: number;
  classes: WorkoutClass[];
}

export interface WindowSlots {
  window: DayWindow;
  slots: ClassSlot[];
}

/** A day's classes by window, then by start time, for the timetable (classes arrive sorted). */
export function slotsByWindow(day: Pick<ScheduleDay, "windows" | "classes">): WindowSlots[] {
  return day.windows.map((window) => {
    const slots: ClassSlot[] = [];
    for (const item of day.classes) {
      if (extendsBeyondWindow(item, window)) continue;
      const lastSlot = slots.at(-1);
      if (lastSlot?.startMin === item.startMin) lastSlot.classes.push(item);
      else slots.push({ startMin: item.startMin, classes: [item] });
    }
    return { window, slots };
  });
}

function settledStatus(result: PromiseSettledResult<unknown>, club: ClubKey): SourceStatus {
  if (result.status === "fulfilled") return { ok: true };
  console.warn(`[workouts] ${club} schedule unavailable`, result.reason);
  return { ok: false, error: toErrMsg(result.reason) };
}

// CLEANUP-FLAG: concurrent requests on a cold instance can each fetch the whole
// week. Sharing in-flight refreshes would need to account for Pacific-date rollovers.
const scheduleCache = createTtlCache<WorkoutSchedule>(4 * MS_PER_MINUTE);

export async function getWorkoutSchedule(now = new Date()): Promise<WorkoutSchedule> {
  const todayIso = pacificClock(now).date;
  const cached = scheduleCache.get();
  if (cached && cached.todayIso === todayIso) return cached;

  const dates = upcomingDates(todayIso, DAYS_SHOWN + 1);
  const [courtside, clublg] = await Promise.allSettled([fetchCourtside(dates), fetchClubLg(now)]);

  const classes = [
    ...(courtside.status === "fulfilled" ? courtside.value : []),
    ...(clublg.status === "fulfilled" ? clublg.value : []),
  ];
  const schedule: WorkoutSchedule = {
    generatedAt: now.toISOString(),
    todayIso,
    days: buildDays(todayIso, classes),
    sources: {
      courtside: settledStatus(courtside, "courtside"),
      clublg: settledStatus(clublg, "clublg"),
    },
  };
  if (schedule.sources.courtside.ok && schedule.sources.clublg.ok) scheduleCache.set(schedule);
  return schedule;
}
