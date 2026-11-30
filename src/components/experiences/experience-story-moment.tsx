"use client";
import Image from "next/image";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { CheckIcon, RibbonIcon } from "@/components/ui/icons";
import { RatingDots } from "@/components/ui/rating-dots";
import type { ExperienceDetail, ExperienceMoment } from "@/lib/experiences/types";
import { ExperienceKindIcon } from "./experience-artwork";
import { ExperienceDate } from "./experience-date";
import { ExperienceRating } from "./experience-rating";
import { featuredReview } from "./featured-review";
import { MomentActions } from "./moment-editor";
import { MomentReviews, ReviewSheet } from "./moment-reviews";
import { ownParticipant, useParticipation } from "./experience-participation";
import { usePhotoViewer } from "./experience-photo-viewer";

export function ExperienceStoryMoment({ experience: e, moment: m, index, showKind }: { experience: ExperienceDetail; moment: ExperienceMoment; index: number; showKind: boolean }) {
  const t = useTranslations("experiences"), viewer = usePhotoViewer(), participation = useParticipation();
  const [showReviews, setShowReviews] = useState(false), [writing, setWriting] = useState(false);
  const own = e.canContribute ? ownParticipant(e) : undefined;
  const state = own ? e.attendance.find(a => a.momentId === m.id && a.participantId === own.id)?.state ?? "planned" : null;
  const favorite = e.favorites.some(f => f.userId === e.viewerId && f.momentId === m.id);
  const photos = e.photos.filter(p => p.momentId === m.id);
  const reviews = e.reviews.filter(r => r.momentId === m.id), featured = featuredReview(e.reviews, m.id);
  const canWrite = Boolean(own) && e.state === "lived" && state === "attended" && !reviews.some(r => r.isAuthor);
  // Mientras la experiencia no está vivida, «sin marcar» es un plan por confirmar, no una pregunta sobre el pasado.
  const stateLabel = state === "attended" ? t("story.attended") : state === "skipped" ? t("story.missed") : e.state === "lived" ? t("story.unknown") : t("attendance.planned");
  const open = (id: string, el: HTMLElement) => viewer?.open(id, el);
  return <article id={`moment-${m.id}`} className="min-w-0 scroll-mt-32 space-y-3">
    <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
      <p className="min-w-0 truncate"><ExperienceDate startsOn={m.startsOn} endsOn={m.endsOn} />{m.placeLabel && <> · {m.placeLabel}</>}</p>
      {state && participation && <button type="button" onClick={() => participation.open(m.id)}
        aria-label={t("story.attendanceLabel", { name: m.title, state: stateLabel })}
        className={`inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full px-3 ${state === "attended" ? "text-green" : "hover:bg-surface-muted"}`}>
        {state === "attended" && <CheckIcon aria-hidden className="h-3.5 w-3.5" />}{stateLabel}
      </button>}
    </div>
    <div className="flex flex-wrap items-start gap-x-2 gap-y-1">
      <div className="min-w-[min(100%,14rem)] flex-1">
        {showKind && <p className="mb-1 flex items-center gap-1.5 text-xs text-muted-foreground"><ExperienceKindIcon kind={m.kind} className="h-4 w-4" />{t(`kinds.${m.kind}`)}</p>}
        <div className="flex items-center gap-2">
          <h3 className="break-words font-serif text-xl font-semibold">{m.title}</h3>
          {favorite && <RibbonIcon role="img" aria-label={t("favorite")} className="h-4 w-4 shrink-0 fill-gold/40 text-gold-ink" />}
        </div>
      </div>
      {e.canEdit && <div className="ml-auto"><MomentActions experience={e} moment={m} index={index} /></div>}
    </div>
    {photos.length === 1 && <button type="button" aria-label={t("strip.open", { index: e.photos.findIndex(p => p.id === photos[0].id) + 1, total: e.photos.length })} onClick={event => open(photos[0].id, event.currentTarget)} className="relative block aspect-[4/3] w-full overflow-hidden rounded-cover bg-surface-muted">
      <Image src={`/api/experience-photos/${photos[0].id}`} alt={t("photoAlt", { name: m.title })} fill unoptimized className="object-cover" sizes="(min-width:1024px) 640px, 100vw" />
    </button>}
    {photos.length > 1 && <div className="grid aspect-[3/2] grid-cols-3 grid-rows-2 gap-1 overflow-hidden rounded-cover">
      {photos.slice(0, 3).map((p, i) => <button key={p.id} type="button" aria-label={t("strip.open", { index: e.photos.findIndex(x => x.id === p.id) + 1, total: e.photos.length })} onClick={event => open(p.id, event.currentTarget)}
        className={`relative overflow-hidden bg-surface-muted ${i === 0 ? "col-span-2 row-span-2" : ""} ${photos.length === 2 && i === 1 ? "row-span-2" : ""}`}>
        <Image src={`/api/experience-photos/${p.id}`} alt={t("photoAlt", { name: m.title })} fill unoptimized className="object-cover" sizes="(min-width:1024px) 420px, 66vw" />
        {i === 2 && photos.length > 3 && <span aria-hidden className="absolute inset-0 grid place-items-center bg-black/55 font-semibold text-white">+{photos.length - 3}</span>}
      </button>)}
    </div>}
    <ExperienceRating rating={e.momentRatings[m.id] ?? null} />
    {featured && <figure className="space-y-1.5 border-l-2 border-accent/60 pl-3">
      <figcaption className="flex items-center gap-2 text-xs text-muted-foreground"><span className="font-medium text-foreground">{featured.isAuthor ? t("story.you") : featured.authorName ?? featured.authorUsername ?? t("companion")}</span>{featured.rating !== null && <RatingDots value={featured.rating} size="sm" />}</figcaption>
      <blockquote className="line-clamp-3 whitespace-pre-wrap break-words text-sm">{featured.body}</blockquote>
    </figure>}
    {(canWrite || reviews.length > 0) && <div className="flex flex-wrap items-center gap-2">
      {canWrite && <Button variant="secondary" className="min-h-11" onClick={() => setWriting(true)}>{t("story.writeReview")}</Button>}
      {reviews.length > 0 && <button type="button" aria-expanded={showReviews} onClick={() => setShowReviews(v => !v)} className="min-h-11 px-1 text-sm underline underline-offset-4">{showReviews ? t("story.hideReviews") : t("story.reviews", { count: reviews.length })}</button>}
    </div>}
    {showReviews && <MomentReviews experience={e} moment={m} hideWriteAction />}
    {writing && <ReviewSheet moment={m} onClose={() => setWriting(false)} />}
  </article>;
}
