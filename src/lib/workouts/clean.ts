/**
 * Turns each club's raw class labels into clean names plus tags.
 * Fee, prerequisite and booking marks come only from the club's own text.
 */

import type { ClassTag } from "./types";

const EMOJI = /\p{Extended_Pictographic}️?/gu;
const EDGE_PUNCTUATION = /^[\s:|\-–—]+|[\s:|\-–—]+$/g;

export function normalizeClassWhitespace(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function sentenceCase(text: string): string {
  const lower = normalizeClassWhitespace(text).toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

function addTag(tags: ClassTag[], tag: ClassTag): void {
  if (!tags.some((t) => t.kind === tag.kind)) tags.push(tag);
}

/** "SARAH MCGRATH" → "Sarah McGrath". Mixed-case names are already right and stay as given. */
export function displayName(raw: string | null | undefined): string | null {
  const name = normalizeClassWhitespace(raw ?? "");
  if (!name) return null;
  if (name !== name.toUpperCase()) return name;
  return name
    .toLowerCase()
    .replace(/(^|[\s\-'’])(\p{L})/gu, (_, lead: string, letter: string) => lead + letter.toUpperCase())
    .replace(/\bMc(\p{L})/gu, (_, letter: string) => `Mc${letter.toUpperCase()}`);
}

/**
 * Bay Club titles carry "$" for an extra charge and "BOOKING REQUIRED" for reserve-ahead
 * classes, e.g. "Pilates Reformer | Mixed Level $" or "Cycle: BOOKING REQUIRED ".
 */
export function cleanCourtsideTitle(raw: string): { title: string; tags: ClassTag[] } {
  const tags: ClassTag[] = [];
  let title = normalizeClassWhitespace(raw);
  if (title.includes("$")) {
    addTag(tags, { kind: "fee", label: "Extra fee" });
    title = title.replace(/\$/g, " ");
  }
  if (/booking required/i.test(title)) {
    addTag(tags, { kind: "booking", label: "Booking required" });
    title = title.replace(/booking required/gi, " ");
  }
  title = title
    .replace(/[™®©]/g, "")
    .replace(/\s*\|\s*/g, ": ")
    .replace(/\s+-\s+/g, ": ")
    // A level range typed with a stray space: "Intermediate- Advanced" → "Intermediate-Advanced".
    .replace(/(\p{L})-\s+(?=\p{L})/gu, "$1-");
  title = normalizeClassWhitespace(title).replace(EDGE_PUNCTUATION, "");
  return { title, tags };
}

/** Prerequisites Stephen already meets (he has done Elements, Club LG's Barbell WOD intro), so no tag. */
const MET_PREREQUISITES = /\belements\b/i;

/**
 * Mindbody names at Club LG mix decoration into the name, e.g. "Hot Barre Fusion (heated) 🔥🔥",
 * "Barbell WOD *Elements Required*", "… Pop Up- A COMPLIMENTARY Trial!".
 */
export function cleanClubLgName(raw: string, room: string | null): { title: string; tags: ClassTag[] } {
  const tags: ClassTag[] = [];
  const unheated = /\bnon-?heated\b/i.test(raw);
  const heated = !unheated && (/🔥|\bheated\b/i.test(raw) || /heated/i.test(room ?? ""));
  let title = normalizeClassWhitespace(raw.replace(EMOJI, " "));

  title = title.replace(/\*([^*]+)\*/g, (_, aside: string) => {
    if (!MET_PREREQUISITES.test(aside)) addTag(tags, { kind: "prereq", label: sentenceCase(aside) });
    return " ";
  });
  // "(heated)", "(heated 75 min)", "(non-heated)": the tag and the times already say it.
  title = title.replace(/\s*\([^)]*\bheated\b[^)]*\)\s*/gi, " ");
  if (heated) addTag(tags, { kind: "heated", label: "Heated" });
  // "Body Shop- Total Body Burner" → "Body Shop: Total Body Burner"
  title = normalizeClassWhitespace(title.replace(/(\S)-\s+/g, "$1: "));

  if (/pop[\s-]?up/i.test(title)) addTag(tags, { kind: "popup", label: "Pop-up" });
  if (/complimentary|\bfree\b/i.test(title)) {
    addTag(tags, { kind: "free", label: "Free" });
    // The tag says it; drop a trailing "…: A COMPLIMENTARY Trial!" clause.
    title = title.replace(/:\s*[^:]*\bcomplimentary\b[^:]*$/i, "");
  }
  title = normalizeClassWhitespace(title).replace(EDGE_PUNCTUATION, "");
  return { title, tags };
}

/** Kids' programs, team practices, private sessions, open play and parties aren't classes for this chart. */
const NOT_A_CLASS =
  /\b(kids?|youth|junior|jr\.?|teens?|tots?|toddlers?|child(ren)?|camps?|swim team|panthers|private|personal training|appointment|open (gym|play|swim)|part(y|ies))\b/i;

/** Club LG marks a called-off session in its name, e.g. "POSTPONED: Annual Harvest Party". */
export function isCalledOff(raw: string): boolean {
  return /^\W*(postponed|cancell?ed)\b/i.test(raw);
}

export function isAdultGroupClass(title: string, category = ""): boolean {
  if (/^safety$/i.test(category.trim())) return false;
  return !NOT_A_CLASS.test(title) && !NOT_A_CLASS.test(category);
}
