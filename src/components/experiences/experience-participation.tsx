"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { SheetShell } from "@/components/saga/sheet-shell";
import { setShareIdentity } from "@/lib/experiences/participant-actions";
import type { ExperienceDetail, ExperienceError } from "@/lib/experiences/types";
import { MomentAttendance } from "./moment-attendance";
import { MomentFavorite } from "./moment-favorite";

type ParticipationContext = { open: (momentId?: string) => void };
const Ctx = createContext<ParticipationContext | null>(null);
export function useParticipation() { return useContext(Ctx); }

export function ownParticipant(e: ExperienceDetail) {
  return e.participants.find(p => p.userId !== null && p.userId === e.viewerId && p.invitationState === "accepted");
}

/** Consentimiento de identidad: aparecer con nombre fuera del grupo es una decisión personal, junto a la presencia. */
function IdentityChoice({ experience: e }: { experience: ExperienceDetail }) {
  const t = useTranslations("experiences"), router = useRouter(), own = ownParticipant(e);
  const [error, setError] = useState<ExperienceError | null>(null), [pending, start] = useTransition();
  if (!own) return null;
  function change(enabled: boolean) {
    setError(null);
    start(async () => { const result = await setShareIdentity(e.id, enabled); if (!result.ok) setError(result.error); else router.refresh(); });
  }
  return <section aria-labelledby="participation-identity-title" className="space-y-2">
    <h3 id="participation-identity-title" className="font-serif text-base font-semibold">{t("story.identity")}</h3>
    <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm leading-relaxed"><input type="checkbox" checked={own.shareIdentity} disabled={pending} onChange={event => change(event.target.checked)} className="mt-1 h-5 w-5 shrink-0 accent-accent" />{t("shareIdentity")}</label>
    <p className="text-xs leading-relaxed text-muted-foreground">{t("shareIdentityHint")}</p>
    {error && <p role="alert" className="text-sm text-status-dropped">{t(`errors.${error}`)}</p>}
  </section>;
}

/** La hoja vive en el provider y no en el botón: también la abren las marcas de cada momento. */
export function ParticipationProvider({ experience: e, children }: { experience: ExperienceDetail; children: ReactNode }) {
  const t = useTranslations("experiences");
  const [state, setState] = useState<{ focus?: string } | null>(null);
  const open = useCallback((momentId?: string) => setState({ focus: momentId }), []);
  const value = useMemo(() => ({ open }), [open]);
  useEffect(() => {
    if (!state?.focus) return;
    const el = document.getElementById(`participation-${state.focus}`);
    el?.scrollIntoView?.({ block: "center" });
    el?.focus();
  }, [state]);
  return <Ctx.Provider value={value}>
    {children}
    {state && <SheetShell title={t("story.participation")} onClose={() => setState(null)}>
      <div className="max-h-[70svh] space-y-5 overflow-y-auto">
        <IdentityChoice experience={e} />
        {e.moments.map(m => <section key={m.id} id={`participation-${m.id}`} tabIndex={-1} aria-labelledby={`participation-title-${m.id}`} className="space-y-3 rounded-card outline-none focus-visible:ring-2 focus-visible:ring-accent">
          <h3 id={`participation-title-${m.id}`} className="font-serif text-base font-semibold">{m.title}</h3>
          <MomentAttendance experience={e} moment={m} />
          <MomentFavorite experience={e} moment={m} />
        </section>)}
      </div>
    </SheetShell>}
  </Ctx.Provider>;
}

export function ParticipationButton({ experience: e }: { experience: ExperienceDetail }) {
  const t = useTranslations("experiences"), participation = useParticipation(), own = ownParticipant(e);
  if (!e.canContribute || !own || !participation) return null;
  const attended = e.moments.filter(m => e.attendance.some(a => a.momentId === m.id && a.participantId === own.id && a.state === "attended")).length;
  return <button type="button" onClick={() => participation.open()}
    className="flex min-h-12 w-full items-center justify-center rounded-full border border-border bg-surface px-4 text-sm font-medium hover:bg-surface-muted">
    {e.moments.length > 1 ? t("story.participationCount", { count: attended, total: e.moments.length }) : t("story.participation")}
  </button>;
}
