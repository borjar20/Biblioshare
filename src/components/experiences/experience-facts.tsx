"use client";
import Image from "next/image";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { ExperienceDetail } from "@/lib/experiences/types";
import { ExperiencePeople } from "./experience-artwork";
import { getExperienceCompanionNames } from "./experience-companion-names";
import { ExperienceDate } from "./experience-date";
import { usePhotoViewer } from "./experience-photo-viewer";

const cell = "flex min-w-0 flex-col gap-1 rounded-card border border-border bg-surface px-4 py-3";
const label = "text-xs text-muted-foreground";
// Las casillas son estrechas (cuatro en la columna principal): el valor parte línea en vez de cortarse.
const value = "min-w-0 font-serif text-lg font-semibold leading-snug [overflow-wrap:anywhere]";

type Author = NonNullable<ExperienceDetail["author"]>;
/** «Recuerdo de {nombre}» con avatar y enlace al perfil: lo ve quien no es del grupo. En la ficha
 *  (`compact`) la etiqueta «De» ya lo dice, así que solo va el nombre. */
export function ExperienceAuthor({ author, compact = false }: { author: Author; compact?: boolean }) {
  const t = useTranslations("experiences"), name = author.displayName ?? author.username;
  return <Link href={`/u/${author.username}`} className={`inline-flex min-h-11 max-w-full items-center gap-3 ${compact ? "" : "text-sm text-muted-foreground hover:text-foreground"}`}>
    <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-full border border-border bg-surface-muted font-serif">{author.avatarUrl ? <Image src={author.avatarUrl} alt="" width={36} height={36} className="h-full w-full object-cover"/> : name.slice(0,1).toLocaleUpperCase("es")}</span>
    {compact
      ? <span className={`${value} underline decoration-border underline-offset-4 hover:decoration-current`}>{name}</span>
      : <span className="min-w-0 truncate">{t.rich("memoryBy",{name,strong:chunks=><span className="font-medium text-foreground underline decoration-border underline-offset-4">{chunks}</span>})}</span>}
  </Link>;
}

/** Ficha bajo la cabecera desde `md`: cuándo, dónde, fotos y con quién. Omite lo que no hay. */
export function ExperienceFacts({ experience: e }: { experience: ExperienceDetail }) {
  const t = useTranslations("experiences"), viewer = usePhotoViewer();
  const single = e.shape === "single", place = single ? e.moments[0]?.placeLabel ?? null : null;
  const cover = e.coverPhotoId && e.photos.some(p => p.id === e.coverPhotoId) ? e.coverPhotoId : null;
  const first = cover ?? e.photos[0]?.id ?? null;
  const people = getExperienceCompanionNames(e.participants, e.viewerId, t("companion"));
  return <dl className="hidden gap-3 md:grid md:grid-cols-[repeat(auto-fit,minmax(10rem,1fr))]">
    {(e.startsOn || e.endsOn) && <div className={cell}><dt className={label}>{t("facts.when")}</dt><dd className={value}><ExperienceDate startsOn={e.startsOn} endsOn={e.endsOn} /></dd></div>}
    {(!single || place) && <div className={cell}><dt className={label}>{t("facts.where")}</dt><dd className={value}>{single ? place : t("momentCount", { count: e.moments.length })}</dd></div>}
    {first && <div className={cell}><dt className={label}>{t("facts.photos")}</dt><dd className={value}><button type="button" className="inline-flex min-h-11 items-center underline decoration-border underline-offset-4 hover:decoration-current" onClick={event => viewer?.open(first, event.currentTarget)}>{t("hero.photoCount", { count: e.photos.length })}</button></dd></div>}
    <div className={cell}>
      <dt className={label}>{t(e.author ? "facts.by" : people.length ? "facts.with" : "facts.memory")}</dt>
      <dd className="min-w-0 text-sm">{e.author ? <ExperienceAuthor author={e.author} compact />
        : people.length ? <span className="flex items-center gap-2"><ExperiencePeople className="shrink-0" people={e.participants} /><span className={value}>{people.slice(0, 3).join(", ")}</span></span>
        : <span className={value}>{t("facts.personal")}</span>}</dd>
    </div>
  </dl>;
}
