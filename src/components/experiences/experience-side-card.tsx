"use client";
import { useTranslations } from "next-intl";
import type { ExperienceDetail } from "@/lib/experiences/types";
import { ExperienceParticipants } from "./experience-participants";
import { ExperiencePublication } from "./experience-publication";
import { ExperienceLivedAction } from "./experience-lived-action";
import { ExperienceReport } from "./experience-report";
import { ExperienceRating } from "./experience-rating";
import { ParticipationButton } from "./experience-participation";

/** Lo lateral del detalle en una caja: nota (desde lg), acompañantes y acciones según quién mira.
 *  Desde lg queda fija bajo la franja «Volver al principio»; en móvil cierra la página. */
export function ExperienceSideCard({ experience: e }: { experience: ExperienceDetail }) {
  const t = useTranslations("experiences");
  const report = Boolean(e.viewerId && e.viewerId !== e.creatorId && e.interactionTargetId);
  return <aside aria-label={t("side.label")}
    className="mt-6 min-w-0 space-y-5 rounded-card border border-border bg-surface p-5 lg:sticky lg:top-[calc(var(--topbar-h)+3.5rem)] lg:mt-0 lg:max-h-[calc(100svh-var(--topbar-h)-4.5rem)] lg:self-start lg:space-y-0 lg:divide-y lg:divide-border lg:overflow-y-auto lg:[&>*]:py-5 lg:[&>*:first-child]:pt-0 lg:[&>*:last-child]:pb-0">
    {e.rating && e.rating.count > 0 && <section className="hidden lg:block space-y-1">
      <h2 className="text-xs text-muted-foreground">{t("side.rating")}</h2>
      <ExperienceRating rating={e.rating} size="md" />
    </section>}
    <ExperienceParticipants experience={e} embedded />
    <div className="space-y-3 empty:hidden">
      <ParticipationButton experience={e} />
      <ExperienceLivedAction experience={e} />
      <ExperiencePublication experience={e} />
      {report && <ExperienceReport id={e.id} />}
    </div>
  </aside>;
}
