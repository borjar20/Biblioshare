"use client";
import { useId,useState,useTransition } from "react";
import Image from "next/image";
import Link from "next/link";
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
        {e.author
          ? <Link href={`/u/${e.author.username}`} className="inline-flex min-h-11 max-w-full items-center gap-3 text-sm text-muted-foreground hover:text-foreground">
              <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-full border border-border bg-surface-muted font-serif">{e.author.avatarUrl ? <Image src={e.author.avatarUrl} alt="" width={36} height={36} className="h-full w-full object-cover"/> : (e.author.displayName??e.author.username).slice(0,1).toLocaleUpperCase("es")}</span>
              <span className="min-w-0 truncate">{t.rich("memoryBy",{name:e.author.displayName??e.author.username,strong:chunks=><span className="font-medium text-foreground underline decoration-border underline-offset-4">{chunks}</span>})}</span>
            </Link>
          : <div className="flex flex-wrap items-center gap-3"><ExperiencePeople people={e.participants}/><span className="text-sm text-muted-foreground">{people.length ? t("with",{names:people.slice(0,3).join(", ")}) : t("personal")}</span></div>}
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
