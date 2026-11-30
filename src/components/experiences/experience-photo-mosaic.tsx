"use client";
import Image from "next/image";
import type { ReactNode } from "react";
import { usePhotoViewer } from "./experience-photo-viewer";

const SHOWN = 3;
/** Mosaico de fotos. Una foto ocupa todo el ancho; con dos o más, la primera va grande a la izquierda
 *  y hasta dos pequeñas a la derecha, con «+N» si hay más. Lo comparten los momentos del relato, la
 *  tarjeta del feed y la del álbum. Con `label` cada foto es un botón que abre el visor; sin él es una
 *  imagen decorativa dentro de un enlace, que se acerca un poco al pasar sobre su `.group`. `overlay`
 *  se pinta encima sin capturar toques (etiquetas de tipo, recuento de momentos). */
export function ExperiencePhotoMosaic({ photoIds, alt, label, single = "aspect-[4/3]", grid = "aspect-[3/2]", sizes, overlay }: {
  photoIds: string[];
  alt: string;
  label?: (photoId: string) => string;
  single?: string;
  grid?: string;
  sizes: { large: string; small: string };
  overlay?: ReactNode;
}) {
  const viewer = usePhotoViewer();
  if (!photoIds.length) return null;
  const zoom = label ? "" : "transition-transform duration-500 ease-out motion-safe:group-hover:scale-[1.04]";
  const tile = (id: string, className: string, size: string, extra?: ReactNode) => {
    const image = <Image src={`/api/experience-photos/${id}`} alt={label ? alt : ""} fill unoptimized className={`object-cover ${zoom}`} sizes={size} />;
    return label
      ? <button key={id} type="button" aria-label={label(id)} onClick={event => viewer?.open(id, event.currentTarget)} className={className}>{image}{extra}</button>
      : <div key={id} className={className}>{image}{extra}</div>;
  };
  const overlayLayer = overlay && <div className="pointer-events-none absolute inset-0">{overlay}</div>;
  if (photoIds.length === 1) {
    return <div className={`relative overflow-hidden rounded-cover bg-surface-muted ${single}`}>
      {tile(photoIds[0], "absolute inset-0 block h-full w-full overflow-hidden", sizes.large)}
      {overlayLayer}
    </div>;
  }
  const hidden = photoIds.length - SHOWN;
  return <div className={`relative grid grid-cols-3 grid-rows-2 gap-1 overflow-hidden rounded-cover ${grid}`}>
    {photoIds.slice(0, SHOWN).map((id, i) => tile(id,
      `relative overflow-hidden bg-surface-muted ${i === 0 ? "col-span-2 row-span-2" : ""} ${photoIds.length === 2 && i === 1 ? "row-span-2" : ""}`,
      i === 0 ? sizes.large : sizes.small,
      i === SHOWN - 1 && hidden > 0 && <span aria-hidden className="absolute inset-0 grid place-items-center bg-black/55 font-semibold text-white">+{hidden}</span>))}
    {overlayLayer}
  </div>;
}
