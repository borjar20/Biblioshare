"use client";
import Image from "next/image";
import { useTranslations } from "next-intl";
import type { ExperienceDetail } from "@/lib/experiences/types";
import { usePhotoViewer } from "./experience-photo-viewer";

/** Miniaturas visibles: cuatro en móvil y seis desde `md`, donde cuatro cuadrados a todo el ancho
 *  pesaban casi como otra portada. */
const MOBILE = 4, WIDE = 6;
/** Miniaturas bajo la portada (sin repetirla). La última visible resume el resto con «+N». */
export function ExperiencePhotoStrip({ experience: e }: { experience: ExperienceDetail }) {
  const t = useTranslations("experiences"), viewer = usePhotoViewer();
  const rest = e.photos.filter(p => p.id !== e.coverPhotoId);
  if (!rest.length) return null;
  const more = (shown: number) => rest.length - shown;
  const badge = "absolute inset-0 place-items-center bg-black/55 text-base font-semibold text-white";
  return <ul className="grid grid-cols-4 gap-1.5 md:grid-cols-6 lg:hidden">
    {rest.slice(0, WIDE).map((p, i) => {
      const index = e.photos.findIndex(x => x.id === p.id) + 1;
      return <li key={p.id} className={i >= MOBILE ? "hidden md:block" : undefined}><button type="button" aria-label={t("strip.open", { index, total: e.photos.length })}
        className="relative block aspect-square w-full overflow-hidden rounded-cover bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        onClick={event => viewer?.open(p.id, event.currentTarget)}>
        <Image src={`/api/experience-photos/${p.id}`} alt="" fill unoptimized className="object-cover" sizes="(min-width:768px) 120px, 25vw" />
        {i === MOBILE - 1 && more(MOBILE) > 0 && <span aria-hidden data-strip-more="mobile" className={`grid md:hidden ${badge}`}>+{more(MOBILE)}</span>}
        {i === WIDE - 1 && more(WIDE) > 0 && <span aria-hidden data-strip-more="wide" className={`hidden md:grid ${badge}`}>+{more(WIDE)}</span>}
      </button></li>;
    })}
  </ul>;
}
