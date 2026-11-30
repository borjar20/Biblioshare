"use client";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { ArrowLeftIcon } from "@/components/ui/icons";
import type { ExperienceDetail } from "@/lib/experiences/types";
import { ExperienceArtwork, ExperienceKindIcon } from "./experience-artwork";
import { ExperienceDate } from "./experience-date";
import { ExperienceRating } from "./experience-rating";
import { ExperienceHeroTiles } from "./experience-hero-tiles";
import { usePhotoViewer } from "./experience-photo-viewer";
import styles from "./experience-detail.module.css";

const LONG_TITLE = 48; // A partir de aquí el título baja de tamaño en el mosaico para caber en 440 px.

export function ExperienceHero({ experience: e, actions }: { experience: ExperienceDetail; actions?: ReactNode }) {
  const t = useTranslations("experiences"), viewer = usePhotoViewer();
  const ref = useRef<HTMLElement>(null), [past, setPast] = useState(false);
  const kind = e.moments[0]?.kind ?? "other";
  const cover = e.coverPhotoId && e.photos.some(p => p.id === e.coverPhotoId) ? e.coverPhotoId : null;
  const rest = cover ? e.photos.filter(p => p.id !== cover).map(p => p.id) : e.photos.map(p => p.id);
  const tiles = rest.length > 0;
  const first = cover ?? e.photos[0]?.id ?? null;
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([entry]) => setPast(!entry.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const chip = "rounded-full bg-background/75 backdrop-blur-sm";
  return <>
    <header ref={ref} className={`relative -mx-4 overflow-hidden sm:mx-0 sm:rounded-card lg:grid lg:h-[440px] lg:gap-1.5 ${tiles ? "lg:grid-cols-[2fr_1fr]" : ""}`}>
      <div className="relative lg:min-h-0 lg:overflow-hidden">
        <div className="relative h-[min(60svh,125vw)] bg-surface-muted md:aspect-video md:h-auto lg:absolute lg:inset-0 lg:aspect-auto lg:h-full">
          {cover
            ? <button type="button" aria-label={t("hero.openPhotos", { name: e.title })} className="absolute inset-0 block h-full w-full" onClick={event => viewer?.open(cover, event.currentTarget)}>
                <Image src={`/api/experience-photos/${cover}`} alt="" fill unoptimized preload className={`object-cover ${styles.heroImage}`} sizes="(min-width:1024px) 60vw, 100vw" />
              </button>
            : <ExperienceArtwork kind={kind} className="absolute inset-0 h-full w-full" />}
          <div aria-hidden className={`pointer-events-none absolute inset-0 bg-black opacity-0 ${styles.heroVeil}`} />
          <div className="pointer-events-none absolute inset-x-3 top-3 flex items-center justify-between gap-2">
            <Link href="/experiencias" className={`pointer-events-auto inline-flex min-h-11 items-center gap-2 px-3 text-sm ${chip}`}><ArrowLeftIcon aria-hidden className="h-4 w-4" />{t("back")}</Link>
            <div className="flex items-center gap-2">
              {first && <button type="button" className={`pointer-events-auto min-h-11 px-3 text-sm tabular-nums md:hidden ${chip}`} onClick={event => viewer?.open(first, event.currentTarget)}>{t("hero.photoCount", { count: e.photos.length })}</button>}
              {actions && <div className={`pointer-events-auto ${chip}`}>{actions}</div>}
            </div>
          </div>
          {/* Fundido decorativo al pie de la imagen: el bloque sólido de texto lo solapa desde el flujo normal. */}
          <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-background to-transparent lg:h-2/3 lg:from-black/80" />
        </div>
        {/* Metadatos en el flujo normal bajo la imagen: un título largo hace crecer la cabecera en vez de recortarse. */}
        <div className="relative -mt-16 space-y-2 bg-background px-4 pb-4 sm:px-6 sm:pb-6 lg:pointer-events-none lg:absolute lg:inset-x-0 lg:bottom-0 lg:mt-0 lg:bg-transparent lg:px-8 lg:pb-7 lg:text-white">
          <div className="flex flex-wrap items-center gap-2 text-xs text-foreground-soft lg:text-white/85">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background/60 px-2.5 py-1.5 lg:border-white/30 lg:bg-black/35"><ExperienceKindIcon kind={kind} className="h-3.5 w-3.5" />{e.shape === "trip" ? t("trip") : t(`kinds.${kind}`)}</span>
            <span className="inline-flex items-center gap-1.5"><span aria-hidden className={`h-1.5 w-1.5 rounded-full ${e.state === "lived" ? "bg-green" : e.state === "cancelled" ? "bg-status-dropped" : "bg-gold"}`} />{t(`states.${e.state}`)}</span>
            <span aria-hidden className="md:hidden">·</span><span className="md:hidden"><ExperienceDate startsOn={e.startsOn} endsOn={e.endsOn} /></span>
          </div>
          <h1 className={`break-words font-serif text-3xl font-semibold leading-tight lg:line-clamp-4 ${e.title.length > LONG_TITLE ? "lg:text-3xl" : "lg:text-5xl"} lg:drop-shadow-[0_2px_12px_rgba(0,0,0,.45)]`}>{e.title}</h1>
          {e.shape === "single" && e.moments[0]?.placeLabel && <p className="text-sm text-foreground-soft md:hidden">{e.moments[0].placeLabel}</p>}
          <div className="lg:hidden"><ExperienceRating rating={e.rating} size="md" /></div>
        </div>
      </div>
      {tiles && <ExperienceHeroTiles experience={e} rest={rest} />}
    </header>
    {past && <button type="button" aria-label={t("hero.backToTop", { name: e.title })}
      className="fixed inset-x-0 top-[var(--topbar-h)] z-30 flex min-h-11 items-center justify-center border-b border-border bg-background/90 px-4 font-serif text-sm font-semibold backdrop-blur motion-safe:animate-[xp-fade_160ms_ease-out]"
      onClick={() => window.scrollTo({ top: 0, behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })}>
      <span className="truncate">{e.title}</span>
    </button>}
  </>;
}
