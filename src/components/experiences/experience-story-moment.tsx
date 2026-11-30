"use client";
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
import { ExperiencePhotoMosaic } from "./experience-photo-mosaic";

export function ExperienceStoryMoment({ experience: e, moment: m, index, showKind }: { experience: ExperienceDetail; moment: ExperienceMoment; index: number; showKind: boolean }) {
  const t = useTranslations("experiences"), participation = useParticipation();
  const [showReviews, setShowReviews] = useState(false), [writing, setWriting] = useState(false);
  const own = e.canContribute ? ownParticipant(e) : undefined;
  const state = own ? e.attendance.find(a => a.momentId === m.id && a.participantId === own.id)?.state ?? "planned" : null;
  const favorite = e.favorites.some(f => f.userId === e.viewerId && f.momentId === m.id);
  const photos = e.photos.filter(p => p.momentId === m.id);
  const reviews = e.reviews.filter(r => r.momentId === m.id), featured = featuredReview(e.reviews, m.id);
  const canWrite = Boolean(own) && e.state === "lived" && state === "attended" && !reviews.some(r => r.isAuthor);
  // Mientras la experiencia no está vivida, «sin marcar» es un plan por confirmar, no una pregunta sobre el pasado.
  const stateLabel = state === "attended" ? t("story.attended") : state === "skipped" ? t("story.missed") : e.state === "lived" ? t("story.unknown") : t("attendance.planned");
  // En un recuerdo de un solo momento la portada ya dice fecha, lugar y título: no se repiten aquí.
  const single = e.shape === "single", repeatsTitle = single && m.title === e.title;
  const chip = (extra: string) => state && participation ? <button type="button" onClick={() => participation.open(m.id)}
    aria-label={t("story.attendanceLabel", { name: m.title, state: stateLabel })}
    className={`${extra} inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full px-3 text-xs ${state === "attended" ? "text-green" : "text-muted-foreground hover:bg-surface-muted"}`}>
    {state === "attended" && <CheckIcon aria-hidden className="h-3.5 w-3.5" />}{stateLabel}
  </button> : null;
  const ribbon = favorite && <RibbonIcon role="img" aria-label={t("favorite")} className="h-4 w-4 shrink-0 fill-gold/40 text-gold-ink" />;
  return <article id={`moment-${m.id}`} className="min-w-0 scroll-mt-32 space-y-3">
    {repeatsTitle
      // Un solo momento con el título de la portada: el `h3` queda solo para lectores de pantalla y
      // la asistencia y las acciones del momento comparten una única fila (chip a la izquierda).
      ? (state && participation) || favorite || e.canEdit
        ? <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="sr-only">{m.title}</h3>{ribbon}{chip("")}
            {e.canEdit && <div className="ml-auto"><MomentActions experience={e} moment={m} index={index} /></div>}
          </div>
        : <h3 className="sr-only">{m.title}</h3>
      : <>
          {(!single || (state && participation)) && <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
            {!single && <p className="min-w-0 truncate"><ExperienceDate startsOn={m.startsOn} endsOn={m.endsOn} />{m.placeLabel && <> · {m.placeLabel}</>}</p>}
            {chip("ml-auto")}
          </div>}
          <div className="flex flex-wrap items-start gap-x-2 gap-y-1">
            <div className="min-w-[min(100%,14rem)] flex-1">
              {showKind && <p className="mb-1 flex items-center gap-1.5 text-xs text-muted-foreground"><ExperienceKindIcon kind={m.kind} className="h-4 w-4" />{t(`kinds.${m.kind}`)}</p>}
              <div className="flex items-center gap-2">
                <h3 className="break-words font-serif text-xl font-semibold">{m.title}</h3>
                {ribbon}
              </div>
            </div>
            {e.canEdit && <div className="ml-auto"><MomentActions experience={e} moment={m} index={index} /></div>}
          </div>
        </>}
    <ExperiencePhotoMosaic photoIds={photos.map(p => p.id)} alt={t("photoAlt", { name: m.title })}
      label={id => t("strip.open", { index: e.photos.findIndex(p => p.id === id) + 1, total: e.photos.length })}
      sizes={{ large: "(min-width:1024px) 420px, 66vw", small: "(min-width:1024px) 210px, 33vw" }} />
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
