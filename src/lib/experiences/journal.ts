import type { MomentKind } from "./types";
import { isExperienceId } from "./validation";

export const categories: Record<MomentKind, string[]> = {
  nature: ["distance", "climb", "duration", "difficulty"],
  concert: ["artist", "duration", "time"],
  food: ["price", "time"],
  show: ["company", "cast", "seat"],
  festival: ["stage", "days"],
  walk: ["distance", "duration"],
  sport: ["sport", "distance", "duration", "record"],
  exhibition: ["artist", "room"],
  museum: ["collection", "room"],
  other: ["duration"],
};
export const inks = ["#af492d", "#285f54", "#7d3048", "#3c5583", "#694a32"];
export const moods = ["joy", "peace", "surprise", "nostalgia", "energy"];
export type Work = {
  id: string;
  type: "book" | "movie" | "series";
  title: string;
};
export type Entry = {
  title: string;
  detail: string;
  stars: number;
  favorite: boolean;
};
export type Journal = {
  text: string;
  facts: Record<string, string>;
  mood: string;
  rating: number;
  crop: number;
  ink: number;
  picture: boolean;
  works: Work[];
  rows: Entry[];
  momentIds: string[];
  guests: string[];
};
export function emptyJournal(): Journal {
  return {
    text: "",
    facts: {},
    mood: "",
    rating: 0,
    crop: 50,
    ink: 0,
    picture: false,
    works: [],
    rows: [],
    momentIds: [],
    guests: [],
  };
}
const str = (v: unknown, n = 160) =>
  typeof v === "string" ? v.slice(0, n) : "";
const num = (v: unknown, max: number, def = 0) =>
  typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= max ? v : def;
const list = (v: unknown) => (Array.isArray(v) ? v : []);
// RPCs are callable independently. Treat even stored JSON as untrusted.
export function parseJournal(raw: unknown): Journal {
  const v = (raw ?? {}) as Partial<Journal>;
  const facts: Record<string, string> = {};
  for (const k of [
    ...Object.values(categories).flat(),
    "booking",
    "reminder",
    "city",
  ])
    if (str(v.facts?.[k])) facts[k] = str(v.facts?.[k]);
  return {
    text: str(v.text, 4000),
    mood: moods.includes(v.mood ?? "") ? v.mood! : "",
    facts,
    rating: num(v.rating, 5),
    crop: num(v.crop, 100, 50),
    ink: num(v.ink, inks.length - 1),
    picture: v.picture === true,
    works: list(v.works)
      .filter(
        (w) =>
          isExperienceId(w?.id) && ["book", "movie", "series"].includes(w.type),
      )
      .slice(0, 20)
      .map((w) => ({ id: w.id, type: w.type, title: str(w.title, 300) })),
    rows: list(v.rows)
      .slice(0, 50)
      .map((r) => ({
        title: str(r?.title).trim(),
        detail: str(r?.detail),
        stars: num(r?.stars, 5),
        favorite: r?.favorite === true,
      })),
    momentIds: list(v.momentIds).filter(isExperienceId).slice(0, 50),
    guests: list(v.guests)
      .map((g) => str(g, 80).trim())
      .filter(Boolean)
      .slice(0, 29),
  };
}
