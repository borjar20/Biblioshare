"use client";
import { useTranslations } from "next-intl";
import type { ExperienceDetail } from "@/lib/experiences/types";
import { MomentEditor } from "./moment-editor";
import { ExperienceStoryMoment } from "./experience-story-moment";
import { ParticipationButton } from "./experience-participation";

export function ExperienceStory({ experience: e }: { experience: ExperienceDetail }) {
  const t = useTranslations("experiences");
  const trip = e.shape === "trip", mixed = new Set(e.moments.map(m => m.kind)).size > 1;
  return <section aria-labelledby="experience-story-title" className="space-y-6">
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
    <ParticipationButton experience={e} />
  </section>;
}
