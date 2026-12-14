import type { LibraryItem } from "@/lib/library/types";

const themes = ["coast", "forest", "city", "dusk", "orbit"] as const;
type Theme = (typeof themes)[number];
export type Scene = { theme: Theme; backdrop: string | null; hue: number; position: number };

const rules: [RegExp, Theme][] = [
  [/sci.fi|science fiction|ciencia ficcion|distop|dystop|space|dune|galaxi|planet/, "orbit"],
  [/crime|crimen|true crime|polici|mister|myster|thriller|noir|detectiv|suspens|asesin|sangre/, "city"],
  [/fantas|magia|magic|medieval|dragon|reino|imperio|castillo/, "dusk"],
  [/terror|horror|goti|gothic|bosque|natur|forest|aventur|adventure/, "forest"],
  [/romanc|amor|viaje|travel|histor|marit|oceano|sea |costa/, "coast"],
];

export function sceneFor(item: Pick<LibraryItem, "itemId" | "genres" | "title" | "backdropUrl">): Scene {
  let seed = 0;
  for (const c of item.itemId) seed = (Math.imul(seed, 31) + c.charCodeAt(0)) >>> 0;
  const tags = [...(item.genres ?? []), item.title]
    .join(" ")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
  const theme = rules.find(([pattern]) => pattern.test(tags))?.[1] ?? themes[seed % themes.length];
  const backdrop = item.backdropUrl?.startsWith("https://image.tmdb.org/t/p/") ? item.backdropUrl : null;
  return { theme, backdrop, hue: (seed % 47) - 23, position: 72 + (seed % 19) };
}
