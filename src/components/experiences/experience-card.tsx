"use client";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ChevronRightIcon } from "@/components/ui/icons";
import type { ExperiencePhoto,ExperiencePreview } from "@/lib/experiences/types";
import { RatingDots } from "@/components/ui/rating-dots";
import { ExperienceDate } from "./experience-date";
import { ExperienceRating } from "./experience-rating";
import { ExperienceArtwork,ExperienceKindIcon,ExperiencePeople } from "./experience-artwork";
import { getExperienceCompanionNames } from "./experience-companion-names";
import { ExperiencePhotoMosaic } from "./experience-photo-mosaic";
import { PhotoViewerProvider } from "./experience-photo-viewer";

/** Momentos de un viaje que se nombran bajo el título; el resto se resume en «+N». */
const TRIP_MOMENTS_SHOWN=3;

type ExperienceCardProps = {experience:ExperiencePreview;excerpt?:{momentId:string;rating:number|null;body:string|null};
  /** Fotos compartidas en el perfil, portada primero. Sustituyen a coverPhotoId, que para un
   *  participante puede ser una foto solo del grupo; en el álbum se usa la portada si no hay ninguna. */
  photoIds?:string[]} & (
  | {variant?:"album";viewerId:string|null}
  | {variant:"feed";viewerId?:never}
);

export function ExperienceCard(props:ExperienceCardProps) {
  const {experience:e,variant="album",viewerId,excerpt}=props;
  const t=useTranslations("experiences");
  // The feed already presents the organizer as its actor; the album describes the viewer's companions.
  const people=getExperienceCompanionNames(e.participants,variant==="feed" ? e.creatorId : viewerId??null,t("companion"));
  const kind=e.moments[0]?.kind??"other";
  const shared=props.photoIds??[];
  const photoIds=variant==="feed"||shared.length ? shared : e.coverPhotoId ? [e.coverPhotoId] : [];
  const moreMoments=e.moments.length-TRIP_MOMENTS_SHOWN;
  const chips=<>
    <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-1.5 text-xs text-foreground"><ExperienceKindIcon kind={kind} className="h-3.5 w-3.5"/>{e.shape==="trip" ? t("trip") : t(`kinds.${kind}`)}</span>
    {e.shape==="trip"&&<span className="absolute bottom-3 right-3 rounded-full border border-border bg-surface px-2.5 py-1.5 text-xs text-foreground">{t("momentCount",{count:e.moments.length})}</span>}
  </>;
  const artwork=<div className="relative aspect-[16/10] overflow-hidden rounded-cover bg-surface-muted"><ExperienceArtwork kind={kind} className="absolute inset-0 h-full w-full"/>{chips}</div>;
  const body=<div className="flex flex-1 flex-col gap-3 px-3 pb-3 pt-4">
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground"><span className="inline-flex items-center gap-1.5"><span aria-hidden className={`h-1.5 w-1.5 rounded-full ${e.state==="lived" ? "bg-green" : e.state==="cancelled" ? "bg-status-dropped" : "bg-gold"}`}/>{t(`states.${e.state}`)}</span><ExperienceRating rating={e.rating}/><ExperienceDate startsOn={e.startsOn} endsOn={e.endsOn}/></div>
    <h2 className="break-words font-serif text-xl font-semibold leading-snug group-hover:text-accent">{e.title}</h2>
    {e.shape==="trip"&&e.moments.length>0&&<p className="line-clamp-2 text-sm text-muted-foreground">{e.moments.slice(0,TRIP_MOMENTS_SHOWN).map(m=>m.title).join(" · ")}{moreMoments>0&&` · +${moreMoments}`}</p>}
    {e.shape==="single"&&e.moments[0]?.placeLabel&&<p className="text-sm text-muted-foreground">{e.moments[0].placeLabel}</p>}
    {excerpt&&(excerpt.body||excerpt.rating!==null)&&<div className="space-y-1.5 border-l-2 border-border pl-3">{excerpt.rating!==null&&<RatingDots value={excerpt.rating} size="sm"/>}<p className="line-clamp-3 text-sm text-muted-foreground">{excerpt.body??t("ratedOnly")}</p></div>}
    <div className="mt-auto flex items-center gap-3 border-t border-border pt-3"><ExperiencePeople people={e.participants} size="sm"/><p className="min-w-0 flex-1 text-xs text-muted-foreground">{people.length ? t("with",{names:people.slice(0,3).join(", ")}) : t("personal")}</p><ChevronRightIcon aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground"/></div>
  </div>;
  const href=`/experiencia/${e.id}`;
  if(variant==="feed") {
    // En el feed las fotos abren el visor sin salir de la página; el texto sigue llevando al recuerdo.
    // Un <a> no puede contener botones: por eso la tarjeta se parte en mosaico + enlace.
    const photos=photoIds.map(viewerPhoto);
    return <PhotoViewerProvider photos={photos} title={e.title} moments={e.moments}><div className="flex h-full min-w-0 flex-col rounded-cover bg-surface">
      {photoIds.length
        ? <ExperiencePhotoMosaic photoIds={photoIds} alt={t("photoAlt",{name:e.title})} label={id=>t("strip.open",{index:photoIds.indexOf(id)+1,total:photoIds.length})}
            single="aspect-[16/10]" grid="aspect-[16/10]" sizes={{large:"(min-width: 1024px) 420px, 66vw",small:"(min-width: 1024px) 210px, 33vw"}} overlay={chips}/>
        : <Link href={href} tabIndex={-1} aria-hidden className="block">{artwork}</Link>}
      <Link href={href} className="group flex flex-1 flex-col">{body}</Link>
    </div></PhotoViewerProvider>;
  }
  // En el álbum se recorren recuerdos: toda la tarjeta lleva al recuerdo y el visor vive en el detalle.
  return <Link href={href} className="group flex h-full min-w-0 flex-col rounded-card border border-border bg-surface p-2 shadow-card transition-colors hover:border-foreground-soft">
    {photoIds.length
      ? <ExperiencePhotoMosaic photoIds={photoIds} alt="" single="aspect-[16/10]" grid="aspect-[16/10]" sizes={{large:"(min-width: 1024px) 240px, (min-width: 640px) 33vw, 66vw",small:"(min-width: 1024px) 120px, (min-width: 640px) 17vw, 33vw"}} overlay={chips}/>
      : artwork}
    {body}
  </Link>;
}

/** El feed solo conoce los ids de las fotos compartidas: el visor no ofrece «Opciones» ni autoría. */
function viewerPhoto(id:string):ExperiencePhoto {
  return {id,momentId:null,mimeType:"",createdAt:"",shareWithProfile:true,authorId:null,authorName:null,canManage:false,isAuthor:false};
}
