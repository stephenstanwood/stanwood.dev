import type { StoredProfile, DietaryConstraints, QuizAnswer, TasteProfile } from "./types";
import {
  safeSet,
  safeGetVersioned,
  safeRemove,
  safeGetString,
  safeSetString,
} from "../localStorage";

const LS_KEY = "green-light:v1";
const MAX_RECENT = 5;

export const defaultConstraints: DietaryConstraints = {
  dietary: [],
  disliked: [],
  mealSize: "filling",
};

export function loadProfile(): StoredProfile | null {
  return safeGetVersioned<StoredProfile>(LS_KEY, 1);
}

export function saveProfile(
  profile: TasteProfile,
  constraints: DietaryConstraints,
  quizAnswers: QuizAnswer[],
): void {
  const existing = loadProfile();
  const now = new Date().toISOString();
  const data: StoredProfile = {
    version: 1,
    profile,
    constraints,
    quizAnswers,
    recentRestaurants: existing?.recentRestaurants ?? [],
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  safeSet(LS_KEY, data);
}

/** Put a restaurant at the front of the recent list, dropping any earlier mention of it. */
export function withRecentRestaurant(recent: string[], name: string): string[] {
  const otherRestaurants = recent.filter(
    (restaurant) => restaurant.toLowerCase() !== name.toLowerCase(),
  );
  return [name, ...otherRestaurants].slice(0, MAX_RECENT);
}

export function addRecentRestaurant(name: string): void {
  const stored = loadProfile();
  if (!stored) return;
  const normalized = name.trim();
  if (!normalized) return;
  stored.recentRestaurants = withRecentRestaurant(stored.recentRestaurants, normalized);
  stored.updatedAt = new Date().toISOString();
  safeSet(LS_KEY, stored);
}

export function updateTasteProfile(profile: TasteProfile): void {
  const stored = loadProfile();
  if (!stored) return;
  stored.profile = profile;
  stored.updatedAt = new Date().toISOString();
  safeSet(LS_KEY, stored);
}

export function clearProfile(): void {
  safeRemove(LS_KEY);
}

const CITY_KEY = "green-light:city";

export function loadCity(): string {
  return safeGetString(CITY_KEY);
}

export function saveCity(city: string): void {
  safeSetString(CITY_KEY, city);
}
