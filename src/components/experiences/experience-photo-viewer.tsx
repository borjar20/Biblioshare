"use client";
import Image from "next/image";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { ChevronLeftIcon, ChevronRightIcon, XIcon } from "@/components/ui/icons";
import type { ExperienceMoment, ExperiencePhoto } from "@/lib/experiences/types";

type PhotoViewerContext = { open: (photoId: string, origin?: HTMLElement | null) => void; optionsTarget: string | null; clearOptions: () => void };
const Ctx = createContext<PhotoViewerContext | null>(null);
/** null fuera de `PhotoViewerProvider`: la galería suelta abre su hoja como antes. */
export function usePhotoViewer() { return useContext(Ctx); }

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export function PhotoViewerProvider({ photos, title, moments, children }: { photos: ExperiencePhoto[]; title: string; moments: ExperienceMoment[]; children: ReactNode }) {
  const [index, setIndex] = useState<number | null>(null), [optionsTarget, setOptionsTarget] = useState<string | null>(null);
  const origin = useRef<HTMLElement | null>(null);
  const open = useCallback((photoId: string, from?: HTMLElement | null) => {
    const i = photos.findIndex(p => p.id === photoId);
    if (i < 0) return;
    origin.current = from ?? null; setIndex(i);
  }, [photos]);
  const close = useCallback(() => { setIndex(null); const el = origin.current; origin.current = null; el?.focus(); }, []);
  const clearOptions = useCallback(() => setOptionsTarget(null), []);
  const value = useMemo(() => ({ open, optionsTarget, clearOptions }), [open, optionsTarget, clearOptions]);
  return <Ctx.Provider value={value}>
    {children}
    {index !== null && photos[index] && <PhotoViewer photos={photos} title={title} moments={moments} start={index} onClose={close} onOptions={id => { setIndex(null); origin.current = null; setOptionsTarget(id); }} />}
  </Ctx.Provider>;
}

function PhotoViewer({ photos, title, moments, start, onClose, onOptions }: { photos: ExperiencePhoto[]; title: string; moments: ExperienceMoment[]; start: number; onClose: () => void; onOptions: (id: string) => void }) {
  const t = useTranslations("experiences");
  const dialog = useRef<HTMLDialogElement>(null), track = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(start), [drag, setDrag] = useState(0);
  const gesture = useRef<{ x: number; y: number; axis: "x" | "y" | null } | null>(null);
  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal?.();
    const tr = track.current;
    if (tr && tr.clientWidth) tr.scrollLeft = start * tr.clientWidth;
  }, [start]);
  function go(i: number) {
    const next = Math.max(0, Math.min(photos.length - 1, i));
    setCurrent(next);
    const tr = track.current;
    if (tr && tr.clientWidth) tr.scrollTo?.({ left: next * tr.clientWidth, behavior: reducedMotion() ? "auto" : "smooth" });
  }
  const photo = photos[current];
  const momentTitle = photo?.momentId ? moments.find(m => m.id === photo.momentId)?.title : null;
  return <dialog ref={dialog} aria-label={t("viewer.title", { name: title })}
    className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none bg-transparent p-0 text-white backdrop:bg-transparent"
    onCancel={event => { event.preventDefault(); onClose(); }}
    onKeyDown={event => {
      if (event.key === "ArrowRight") { event.preventDefault(); go(current + 1); }
      else if (event.key === "ArrowLeft") { event.preventDefault(); go(current - 1); }
      else if (event.key === "Escape") { event.preventDefault(); onClose(); }
    }}>
    <div className="absolute inset-0 bg-black motion-safe:transition-opacity" style={{ opacity: Math.max(0.35, 0.94 - drag / 600) }} />
    <div className="relative flex h-full flex-col">
      <div className="flex items-center justify-between gap-3 p-3">
        <p aria-live="polite" className="rounded-full bg-black/50 px-3 py-1.5 text-sm tabular-nums">{t("viewer.counter", { index: current + 1, total: photos.length })}</p>
        <div className="flex items-center gap-2">
          {photo && (photo.canManage || photo.isAuthor) && <button type="button" className="min-h-11 rounded-full bg-black/50 px-4 text-sm" onClick={() => onOptions(photo.id)}>{t("viewer.options")}</button>}
          <button type="button" aria-label={t("viewer.close")} className="grid min-h-11 min-w-11 place-items-center rounded-full bg-black/50" onClick={onClose}><XIcon aria-hidden className="h-5 w-5" /></button>
        </div>
      </div>
      <div ref={track}
        className="flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto overscroll-contain [scrollbar-width:none] [touch-action:pan-x]"
        style={{ transform: drag ? `translateY(${drag}px)` : undefined, transition: drag || reducedMotion() ? "none" : "transform 200ms ease-out" }}
        onScroll={event => { const tr = event.currentTarget; if (tr.clientWidth) setCurrent(Math.round(tr.scrollLeft / tr.clientWidth)); }}
        onPointerDown={event => { gesture.current = { x: event.clientX, y: event.clientY, axis: null }; }}
        onPointerMove={event => {
          const g = gesture.current; if (!g) return;
          const dx = event.clientX - g.x, dy = event.clientY - g.y;
          // Solo es arrastre de cierre si el gesto empieza más vertical que horizontal.
          if (!g.axis && (Math.abs(dx) > 10 || Math.abs(dy) > 10)) g.axis = Math.abs(dy) > Math.abs(dx) && dy > 0 ? "y" : "x";
          if (g.axis === "y") setDrag(Math.max(0, dy));
        }}
        onPointerUp={() => { const g = gesture.current; gesture.current = null; if (g?.axis === "y" && drag > window.innerHeight / 3) onClose(); else setDrag(0); }}
        onPointerCancel={() => { gesture.current = null; setDrag(0); }}>
        {photos.map((p, i) => <div key={p.id} className="relative h-full w-full shrink-0 snap-center">
          {Math.abs(i - current) <= 1 && <Image src={`/api/experience-photos/${p.id}`} alt={t("photoAlt", { name: (p.momentId && moments.find(m => m.id === p.momentId)?.title) || title })} fill unoptimized className="object-contain" sizes="100vw" />}
        </div>)}
      </div>
      <div className="flex min-h-16 items-center justify-between gap-3 p-3 text-sm">
        <button type="button" aria-label={t("viewer.previous")} disabled={current === 0} onClick={() => go(current - 1)} className="hidden min-h-11 min-w-11 place-items-center rounded-full bg-black/50 disabled:opacity-30 sm:grid"><ChevronLeftIcon aria-hidden className="h-5 w-5" /></button>
        <p className="min-w-0 flex-1 text-center text-white/80">{[momentTitle, photo?.authorName && t("photoAuthor", { name: photo.authorName })].filter(Boolean).join(" · ")}</p>
        <button type="button" aria-label={t("viewer.next")} disabled={current === photos.length - 1} onClick={() => go(current + 1)} className="hidden min-h-11 min-w-11 place-items-center rounded-full bg-black/50 disabled:opacity-30 sm:grid"><ChevronRightIcon aria-hidden className="h-5 w-5" /></button>
      </div>
    </div>
  </dialog>;
}
