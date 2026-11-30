"use client";
import { useId,useState,useTransition } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { ActionMenu } from "@/components/ui/action-menu";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SheetShell } from "@/components/saga/sheet-shell";
import { HOME_TWO_COL } from "@/lib/ui/layout";
import { deleteExperience } from "@/lib/experiences/actions";
import type { ExperienceDetail as Detail,ExperienceError } from "@/lib/experiences/types";
import { ExperienceParticipants } from "./experience-participants";
import { ExperienceGallery } from "./experience-gallery";
import { ExperiencePublication } from "./experience-publication";
import { ExperienceReport } from "./experience-report";
import { ExperienceLivedAction } from "./experience-lived-action";
import { ExperiencePeople } from "./experience-artwork";
import { getExperienceCompanionNames } from "./experience-companion-names";
import { ExperienceHero } from "./experience-hero";
import { ExperienceAuthor,ExperienceFacts } from "./experience-facts";
import { ExperiencePhotoStrip } from "./experience-photo-strip";
import { ExperienceStory } from "./experience-story";
import { PhotoViewerProvider } from "./experience-photo-viewer";
import { ParticipationProvider } from "./experience-participation";
export function ExperienceDetail({experience:e}:{experience:Detail}) {
  const t=useTranslations("experiences"),router=useRouter(),fieldId=useId();
  const [deleting,setDeleting]=useState(false),[error,setError]=useState<ExperienceError|null>(null),[pending,startTransition]=useTransition();
  const people=getExperienceCompanionNames(e.participants,e.viewerId,t("companion"));
  return <PhotoViewerProvider photos={e.photos} title={e.title} moments={e.moments}><ParticipationProvider experience={e}>
    <div className={HOME_TWO_COL}>
      <div className="min-w-0 space-y-6">
        <ExperienceHero experience={e} actions={e.canEdit&&<ActionMenu label={t("experienceActions")} items={[{key:"edit",label:t("edit"),onSelect:()=>router.push(`/experiencia/${e.id}/editar`)},{key:"delete",label:t("delete"),danger:true,onSelect:()=>{setError(null);setDeleting(true);}}]}/>}/>
        <ExperienceFacts experience={e}/>
        <div className="md:hidden">{e.author
          ? <ExperienceAuthor author={e.author}/>
          : <div className="flex flex-wrap items-center gap-3"><ExperiencePeople people={e.participants}/><span className="text-sm text-muted-foreground">{people.length ? t("with",{names:people.slice(0,3).join(", ")}) : t("personal")}</span></div>}</div>
        <ExperienceLivedAction experience={e}/>
        <ExperiencePhotoStrip experience={e}/>
        <ExperienceStory experience={e}/>
        <ExperienceGallery experience={e}/>
      </div>
      <aside className="min-w-0 space-y-4 lg:sticky lg:top-[calc(var(--topbar-h)+3.5rem)] lg:self-start">
        <ExperienceParticipants experience={e}/>
        <ExperiencePublication experience={e}/>
        {e.viewerId&&e.viewerId!==e.creatorId&&e.interactionTargetId&&<ExperienceReport id={e.id}/>}
      </aside>
    </div>
    {deleting&&<SheetShell title={t("delete")} onClose={()=>{setDeleting(false);setError(null);}}><form className="space-y-4" onSubmit={event=>{event.preventDefault();const confirmation=String(new FormData(event.currentTarget).get("confirmation")??"");setError(null);startTransition(async()=>{const result=await deleteExperience(e.id,confirmation);if(!result.ok) setError(result.error);else router.push("/experiencias");});}}>
      <p className="text-sm">{t("deleteConfirm",{name:e.title})}</p><Field label={t("confirmation")} htmlFor={fieldId}><Input id={fieldId} name="confirmation" required maxLength={160} className="min-h-11 w-full" autoComplete="off"/></Field>{error&&<p role="alert" className="text-sm text-status-dropped">{t(`errors.${error}`)}</p>}<Button variant="danger" disabled={pending} className="min-h-11 w-full" type="submit">{t("delete")}</Button>
    </form></SheetShell>}
  </ParticipationProvider></PhotoViewerProvider>;
}
