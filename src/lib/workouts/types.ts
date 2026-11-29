/** Shared shapes for /workouts — weekday and weekend classes at two clubs. */

import type { Modality } from "./modality";

export type ClubKey = "courtside" | "clublg";

export type TagKind =
  | "fee"
  | "prereq"
  | "booking"
  | "heated"
  | "popup"
  | "free"
  | "virtual"
  | "spots"
  | "full";

export interface ClassTag {
  kind: TagKind;
  label: string;
}

export interface WorkoutClass {
  club: ClubKey;
  id: string;
  /** Pacific calendar date, YYYY-MM-DD. */
  date: string;
  /** Minutes after Pacific midnight. */
  startMin: number;
  endMin: number;
  title: string;
  modality: Modality;
  /** Full instructor name, or null when the club doesn't list one. */
  instructor: string | null;
  substitute: boolean;
  room: string | null;
  tags: ClassTag[];
  cancelled: boolean;
  /** Streamed-only session (an in-person twin absorbs its stream as "Also virtual"). */
  virtual: boolean;
  /** Where to sign up: the club's own listing. */
  url: string;
}

export interface SourceStatus {
  ok: boolean;
  error?: string;
}

/** A day's class window in minutes after Pacific midnight. A class may end at `endMin`, not start then. */
export interface DayWindow {
  startMin: number;
  endMin: number;
}

export interface ScheduleDay {
  date: string;
  isToday: boolean;
  /** "Today", "Tomorrow", or the weekday name. */
  heading: string;
  /** e.g. "Fri, Nov 13" */
  dateLabel: string;
  /** The day's eligible windows, in chronological order. */
  windows: readonly DayWindow[];
  /** Rendered once today's classes are done (keeps a full week on screen). */
  extra: boolean;
  /** Cancelled classes are already left out. */
  classes: WorkoutClass[];
}

export interface WorkoutSchedule {
  generatedAt: string;
  todayIso: string;
  days: ScheduleDay[];
  sources: Record<ClubKey, SourceStatus>;
}
