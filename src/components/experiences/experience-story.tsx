"use client";
import { useTranslations } from "next-intl";
import type { ExperienceDetail } from "@/lib/experiences/types";
import { MomentEditor } from "./moment-editor";
import { ExperienceStoryMoment } from "./experience-story-moment";
import { ParticipationButton } from "./experience-participation";

export function ExperienceStory({ experience: e }: { experience: ExperienceDetail }) {
  const t = useTranslations("experiences");
  const trip = e.shape === "trip", mixed = new Set(e.moments.map(m => m.kind)).size > 1;
  // Un recuerdo de un momento ya se cuenta en la portada: fuera del grupo, si el momento no tiene
  // fotos, nota ni reseñas, «El recuerdo» sería un encabezado sin nada debajo.
  const silent = !trip && !e.canEdit && !e.canContribute && e.moments.every(m =>
    !e.photos.some(p => p.momentId === m.id) && !e.reviews.some(r => r.momentId === m.id) && !e.momentRatings[m.id]);
  if (silent) return null;
  return <section aria-labelledby="experience-story-title" className="flex flex-col gap-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 id="experience-story-title" className="font-serif text-xl font-semibold">{t(trip ? "album.journey" : "album.memory")}</h2>
      {e.canEdit && <MomentEditor experience={e} variant="inline" />}
    </div>
    {trip
      ? <ol className="space-y-10 border-l-2 border-border pl-6">
          {e.moments.map((m, index) => <li key={m.id} className="relative">
            <span aria-hidden className="absolute -left-[33px] top-1 h-4 w-4 rounded-full bg-accent ring-4 ring-background" />
            <ExperienceStoryMoment experience={e} moment={m} index={index} showKind={mixed} />
          </li>)}
        </ol>
      : e.moments.map((m, index) => <ExperienceStoryMoment key={m.id} experience={e} moment={m} index={index} showKind={false} />)}
    {/* Bajo lg «Tu participación» cierra el relato; desde lg vive en la tarjeta lateral. */}
    <div className="lg:hidden empty:hidden"><ParticipationButton experience={e} /></div>
  </section>;
}
