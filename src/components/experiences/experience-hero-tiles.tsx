"use client";
import Image from "next/image";
import { useTranslations } from "next-intl";
import type { ExperienceDetail } from "@/lib/experiences/types";
import { usePhotoViewer } from "./experience-photo-viewer";

const LAYOUTS = ["none", "one", "two", "three", "four"] as const;
export type HeroTileLayout = (typeof LAYOUTS)[number];
const MAX = 4;
/** Miniaturas que acompañan a la portada en escritorio: hasta cuatro y el número de las que no caben. */
export function heroTiles(rest: string[]): { layout: HeroTileLayout; ids: string[]; more: number } {
  const ids = rest.slice(0, MAX);
  return { layout: LAYOUTS[ids.length], ids, more: rest.length - ids.length };
}
const GRID: Record<Exclude<HeroTileLayout, "none">, string> = {
  one: "grid-rows-1", two: "grid-rows-2", three: "grid-cols-2 grid-rows-2", four: "grid-cols-2 grid-rows-2",
};
/** Columna derecha del mosaico de cabecera, solo desde `lg`. `rest` son las fotos sin la portada. */
export function ExperienceHeroTiles({ experience: e, rest }: { experience: ExperienceDetail; rest: string[] }) {
  const t = useTranslations("experiences"), viewer = usePhotoViewer();
  const { layout, ids, more } = heroTiles(rest);
  if (layout === "none") return null;
  return <div className={`hidden min-h-0 gap-1.5 lg:grid ${GRID[layout]}`}>
    {ids.map((id, i) => {
      const index = e.photos.findIndex(p => p.id === id) + 1;
      return <button key={id} type="button" aria-label={i === MAX - 1 && more > 0 ? t("hero.allPhotos", { count: e.photos.length }) : t("strip.open", { index, total: e.photos.length })}
        onClick={event => viewer?.open(id, event.currentTarget)}
        className={`group relative min-h-0 overflow-hidden bg-surface-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent ${layout === "three" && i === 0 ? "col-span-2" : ""}`}>
        <Image src={`/api/experience-photos/${id}`} alt="" fill unoptimized loading="lazy" sizes="(min-width:1024px) 320px, 1px"
          className="object-cover transition-transform duration-500 ease-out motion-safe:group-hover:scale-[1.04]" />
        {i === MAX - 1 && more > 0 && <span aria-hidden className="absolute inset-0 grid place-items-center bg-black/55 px-2 text-center text-sm font-semibold text-white">{t("hero.allPhotos", { count: e.photos.length })}</span>}
      </button>;
    })}
  </div>;
}
