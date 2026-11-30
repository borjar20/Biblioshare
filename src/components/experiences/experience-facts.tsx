"use client";
import Image from "next/image";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { ExperienceDetail } from "@/lib/experiences/types";
import { ExperiencePeople } from "./experience-artwork";
import { getExperienceCompanionNames } from "./experience-companion-names";
import { ExperienceDate } from "./experience-date";
import { usePhotoViewer } from "./experience-photo-viewer";

type Author = NonNullable<ExperienceDetail["author"]>;
/** «Recuerdo de {nombre}» con avatar y enlace al perfil: lo ve quien no es del grupo. */
export function ExperienceAuthor({ author }: { author: Author }) {
  const t = useTranslations("experiences");
  return <Link href={`/u/${author.username}`} className="inline-flex min-h-11 max-w-full items-center gap-3 text-sm text-muted-foreground hover:text-foreground">
    <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-full border border-border bg-surface-muted font-serif">{author.avatarUrl ? <Image src={author.avatarUrl} alt="" width={36} height={36} className="h-full w-full object-cover"/> : (author.displayName??author.username).slice(0,1).toLocaleUpperCase("es")}</span>
    <span className="min-w-0 truncate">{t.rich("memoryBy",{name:author.displayName??author.username,strong:chunks=><span className="font-medium text-foreground underline decoration-border underline-offset-4">{chunks}</span>})}</span>
  </Link>;
}

const cell = "flex min-w-0 flex-col gap-1 rounded-card border border-border bg-surface px-4 py-3";
const label = "text-xs text-muted-foreground";
const value = "min-w-0 truncate font-serif text-lg font-semibold";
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
      <dd className="min-w-0 text-sm">{e.author ? <ExperienceAuthor author={e.author} />
        : people.length ? <span className="flex items-center gap-2"><ExperiencePeople people={e.participants} /><span className="truncate font-serif text-lg font-semibold">{people.slice(0, 3).join(", ")}</span></span>
        : <span className={value}>{t("facts.personal")}</span>}</dd>
    </div>
  </dl>;
}
