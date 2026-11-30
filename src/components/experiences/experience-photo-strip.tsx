"use client";
import Image from "next/image";
import { useTranslations } from "next-intl";
import type { ExperienceDetail } from "@/lib/experiences/types";
import { usePhotoViewer } from "./experience-photo-viewer";

const VISIBLE = 4;
/** Miniaturas bajo la portada (sin repetirla). La cuarta resume el resto con «+N». */
export function ExperiencePhotoStrip({ experience: e }: { experience: ExperienceDetail }) {
  const t = useTranslations("experiences"), viewer = usePhotoViewer();
  const rest = e.photos.filter(p => p.id !== e.coverPhotoId);
  if (!rest.length) return null;
  const hidden = rest.length - VISIBLE;
  return <ul className="grid grid-cols-4 gap-1.5">
    {rest.slice(0, VISIBLE).map((p, i) => {
      const index = e.photos.findIndex(x => x.id === p.id) + 1;
      return <li key={p.id}><button type="button" aria-label={t("strip.open", { index, total: e.photos.length })}
        className="relative block aspect-square w-full overflow-hidden rounded-cover bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        onClick={event => viewer?.open(p.id, event.currentTarget)}>
        <Image src={`/api/experience-photos/${p.id}`} alt="" fill unoptimized className="object-cover" sizes="(min-width:1024px) 160px, 25vw" />
        {i === VISIBLE - 1 && hidden > 0 && <span aria-hidden className="absolute inset-0 grid place-items-center bg-black/55 text-base font-semibold text-white">+{hidden}</span>}
      </button></li>;
    })}
  </ul>;
}
