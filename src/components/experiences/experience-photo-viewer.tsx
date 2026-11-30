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
  const close = useCallback(() => setIndex(null), []);
  // El foco vuelve al origen cuando el diálogo modal ya no está montado (mientras lo está, la página es inerte).
  useEffect(() => {
    if (index === null && origin.current) { origin.current.focus(); origin.current = null; }
  }, [index]);
  // Sin fotos no hay visor: se cierra al renderizar (ajuste de estado propio, no un efecto).
  if (index !== null && photos.length === 0) setIndex(null);
  const clearOptions = useCallback(() => setOptionsTarget(null), []);
  const value = useMemo(() => ({ open, optionsTarget, clearOptions }), [open, optionsTarget, clearOptions]);
  return <Ctx.Provider value={value}>
    {children}
    {index !== null && photos.length > 0 && <PhotoViewer photos={photos} title={title} moments={moments} start={index} onClose={close} onOptions={id => { setIndex(null); origin.current = null; setOptionsTarget(id); }} />}
  </Ctx.Provider>;
}

function PhotoViewer({ photos, title, moments, start, onClose, onOptions }: { photos: ExperiencePhoto[]; title: string; moments: ExperienceMoment[]; start: number; onClose: () => void; onOptions: (id: string) => void }) {
  const t = useTranslations("experiences");
  const dialog = useRef<HTMLDialogElement>(null), prevBtn = useRef<HTMLButtonElement>(null), nextBtn = useRef<HTMLButtonElement>(null), track = useRef<HTMLDivElement>(null);
  const [rawCurrent, setCurrent] = useState(start), [drag, setDrag] = useState(0);
  const current = Math.max(0, Math.min(photos.length - 1, rawCurrent));
  const gesture = useRef<{ id: number; x: number; y: number; axis: "x" | "y" | null } | null>(null);
  const dismiss = () => { dialog.current?.close?.(); onClose(); };
  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal?.();
    const tr = track.current;
    if (tr && tr.clientWidth) tr.scrollLeft = start * tr.clientWidth;
  }, [start]);
  function go(i: number) {
    const next = Math.max(0, Math.min(photos.length - 1, i));
    setCurrent(next);
    // Al llegar a un extremo el botón enfocado queda deshabilitado: el foco pasa al diálogo para que sigan las flechas.
    const active = document.activeElement;
    if ((next === 0 || next === photos.length - 1) && active instanceof HTMLButtonElement && dialog.current?.contains(active) && (active === prevBtn.current || active === nextBtn.current)) dialog.current.focus();
    const tr = track.current;
    if (tr && tr.clientWidth) tr.scrollTo?.({ left: next * tr.clientWidth, behavior: reducedMotion() ? "auto" : "smooth" });
  }
  const photo = photos[current];
  const momentTitle = photo?.momentId ? moments.find(m => m.id === photo.momentId)?.title : null;
  return <dialog ref={dialog} tabIndex={-1} aria-label={t("viewer.title", { name: title })}
    className="fixed inset-0 m-0 h-dvh outline-none max-h-none w-screen max-w-none bg-transparent p-0 text-white backdrop:bg-transparent"
    onCancel={event => { event.preventDefault(); dismiss(); }}
    onKeyDown={event => {
      if (event.key === "ArrowRight") { event.preventDefault(); go(current + 1); }
      else if (event.key === "ArrowLeft") { event.preventDefault(); go(current - 1); }
      else if (event.key === "Escape") { event.preventDefault(); dismiss(); }
    }}>
    <div className={`absolute inset-0 bg-black ${drag > 0 ? "" : "motion-safe:transition-opacity"}`} style={{ opacity: Math.max(0.35, 0.94 - drag / 600) }} />
    <div className="relative flex h-full flex-col">
      <div className="flex items-center justify-between gap-3 p-3">
        <p aria-live="polite" className="rounded-full bg-black/50 px-3 py-1.5 text-sm tabular-nums">{t("viewer.counter", { index: current + 1, total: photos.length })}</p>
        <div className="flex items-center gap-2">
          {photo && (photo.canManage || photo.isAuthor) && <button type="button" className="min-h-11 rounded-full bg-black/50 px-4 text-sm" onClick={() => { dialog.current?.close?.(); onOptions(photo.id); }}>{t("viewer.options")}</button>}
          <button type="button" aria-label={t("viewer.close")} className="grid min-h-11 min-w-11 place-items-center rounded-full bg-black/50" onClick={dismiss}><XIcon aria-hidden className="h-5 w-5" /></button>
        </div>
      </div>
      <div ref={track}
        className="flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto overscroll-contain [scrollbar-width:none] [touch-action:pan-x]"
        style={{ transform: drag ? `translateY(${drag}px)` : undefined, transition: drag || reducedMotion() ? "none" : "transform 200ms ease-out" }}
        onScroll={event => { const tr = event.currentTarget; if (tr.clientWidth) setCurrent(Math.round(tr.scrollLeft / tr.clientWidth)); }}
        onPointerDown={event => {
          if (gesture.current) return;
          gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY, axis: null };
          event.currentTarget.setPointerCapture?.(event.pointerId);
        }}
        onPointerMove={event => {
          const g = gesture.current; if (!g || g.id !== event.pointerId) return;
          const dx = event.clientX - g.x, dy = event.clientY - g.y;
          // Solo es arrastre de cierre si el gesto empieza más vertical que horizontal.
          if (!g.axis && (Math.abs(dx) > 10 || Math.abs(dy) > 10)) g.axis = Math.abs(dy) > Math.abs(dx) && dy > 0 ? "y" : "x";
          if (g.axis === "y") setDrag(Math.max(0, dy));
        }}
        onPointerUp={event => {
          const g = gesture.current; if (!g || g.id !== event.pointerId) return;
          gesture.current = null;
          if (g.axis === "y" && drag > window.innerHeight / 3) dismiss(); else setDrag(0);
        }}
        onPointerCancel={() => { gesture.current = null; setDrag(0); }}
        onLostPointerCapture={() => { gesture.current = null; setDrag(0); }}>
        {photos.map((p, i) => <div key={p.id} className="relative h-full w-full shrink-0 snap-center">
          {Math.abs(i - current) <= 1 && <Image src={`/api/experience-photos/${p.id}`} alt={t("photoAlt", { name: (p.momentId && moments.find(m => m.id === p.momentId)?.title) || title })} fill unoptimized className="object-contain" sizes="100vw" />}
        </div>)}
      </div>
      <div className="flex min-h-16 items-center justify-between gap-3 p-3 text-sm">
        <button ref={prevBtn} type="button" aria-label={t("viewer.previous")} disabled={current === 0} onClick={() => go(current - 1)} className="hidden min-h-11 min-w-11 place-items-center rounded-full bg-black/50 disabled:opacity-30 sm:grid"><ChevronLeftIcon aria-hidden className="h-5 w-5" /></button>
        <p className="min-w-0 flex-1 text-center text-white/80">{[momentTitle, photo?.authorName && t("photoAuthor", { name: photo.authorName })].filter(Boolean).join(" · ")}</p>
        <button ref={nextBtn} type="button" aria-label={t("viewer.next")} disabled={current === photos.length - 1} onClick={() => go(current + 1)} className="hidden min-h-11 min-w-11 place-items-center rounded-full bg-black/50 disabled:opacity-30 sm:grid"><ChevronRightIcon aria-hidden className="h-5 w-5" /></button>
      </div>
    </div>
  </dialog>;
}
