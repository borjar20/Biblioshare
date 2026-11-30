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
  const hasPeople = e.participants.length > 0 || e.canEdit;
  const hasActions = e.canEdit || e.canContribute || report;
  const hasRating = Boolean(e.rating && e.rating.count > 0);
  // Sin nada que enseñar no hay caja. Y la nota solo se ve desde lg: si es lo único, en móvil
  // la caja quedaría vacía, así que solo existe (flex) desde lg.
  if (!hasPeople && !hasActions && !hasRating) return null;
  const visibility = !hasPeople && !hasActions ? "hidden lg:flex" : "flex";
  // Separadores solo entre hermanos (`*+*`) y con `gap`, no con `space-y`/`divide-y`/`:last-child`:
  // un hijo oculto (acciones vacías) no cuenta para el gap y no deja bordes ni márgenes sueltos.
  return <aside aria-label={t("side.label")}
    className={`mt-6 min-w-0 ${visibility} flex-col gap-5 rounded-card border border-border bg-surface p-5 lg:sticky lg:top-[calc(var(--topbar-h)+3.5rem)] lg:mt-0 lg:max-h-[calc(100svh-var(--topbar-h)-4.5rem)] lg:self-start lg:overflow-y-auto lg:[&>*+*]:border-t lg:[&>*+*]:border-border lg:[&>*+*]:pt-5`}>
    {hasRating && e.rating && <section className="hidden lg:block space-y-1">
      <h2 className="text-xs text-muted-foreground">{t("side.rating")}</h2>
      <ExperienceRating rating={e.rating} size="md" />
    </section>}
    <ExperienceParticipants experience={e} embedded />
    {hasActions && <div className="space-y-3 empty:hidden">
      <ParticipationButton experience={e} />
      <ExperienceLivedAction experience={e} />
      <ExperiencePublication experience={e} />
      {report && <ExperienceReport id={e.id} />}
    </div>}
  </aside>;
}
