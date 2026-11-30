"use client";
import Image from "next/image";
import type { ReactNode } from "react";
import { usePhotoViewer } from "./experience-photo-viewer";

const SHOWN = 3;
/** Mosaico de fotos que abre el visor en la foto tocada. Una foto ocupa todo el ancho; con dos o
 *  más, la primera va grande a la izquierda y hasta dos pequeñas a la derecha, con «+N» si hay más.
 *  Lo comparten los momentos del relato y la tarjeta del feed. `overlay` se pinta encima sin
 *  capturar toques (etiquetas de tipo, recuento de momentos). */
export function ExperiencePhotoMosaic({ photoIds, alt, label, single = "aspect-[4/3]", grid = "aspect-[3/2]", sizes, overlay }: {
  photoIds: string[];
  alt: string;
  label: (photoId: string) => string;
  single?: string;
  grid?: string;
  sizes: { large: string; small: string };
  overlay?: ReactNode;
}) {
  const viewer = usePhotoViewer();
  if (!photoIds.length) return null;
  const open = (id: string, el: HTMLElement) => viewer?.open(id, el);
  const overlayLayer = overlay && <div className="pointer-events-none absolute inset-0">{overlay}</div>;
  if (photoIds.length === 1) {
    const id = photoIds[0];
    return <div className={`relative overflow-hidden rounded-cover bg-surface-muted ${single}`}>
      <button type="button" aria-label={label(id)} onClick={event => open(id, event.currentTarget)} className="absolute inset-0 block h-full w-full">
        <Image src={`/api/experience-photos/${id}`} alt={alt} fill unoptimized className="object-cover" sizes={sizes.large} />
      </button>
      {overlayLayer}
    </div>;
  }
  const hidden = photoIds.length - SHOWN;
  return <div className={`relative grid grid-cols-3 grid-rows-2 gap-1 overflow-hidden rounded-cover ${grid}`}>
    {photoIds.slice(0, SHOWN).map((id, i) => <button key={id} type="button" aria-label={label(id)} onClick={event => open(id, event.currentTarget)}
      className={`relative overflow-hidden bg-surface-muted ${i === 0 ? "col-span-2 row-span-2" : ""} ${photoIds.length === 2 && i === 1 ? "row-span-2" : ""}`}>
      <Image src={`/api/experience-photos/${id}`} alt={alt} fill unoptimized className="object-cover" sizes={i === 0 ? sizes.large : sizes.small} />
      {i === SHOWN - 1 && hidden > 0 && <span aria-hidden className="absolute inset-0 grid place-items-center bg-black/55 font-semibold text-white">+{hidden}</span>}
    </button>)}
    {overlayLayer}
  </div>;
}
