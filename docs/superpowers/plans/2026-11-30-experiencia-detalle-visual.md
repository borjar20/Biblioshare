# Detalle visual de experiencia — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** que `/experiencia/[id]` entre por las fotos (portada a sangre, tira y visor), se lea como una historia (relato limpio con «Tu participación» aparte) y responda al tacto (portada que se recoge, pulso al marcar).

**Architecture:** se parte `experience-detail.tsx` en piezas pequeñas que comparten dos contextos de cliente: `PhotoViewerProvider` (abre el visor desde cualquier foto y devuelve a la galería la foto cuyas opciones se piden) y `ParticipationProvider` (abre la hoja «Tu participación» enfocando un momento). Los controles existentes (`MomentAttendance`, `MomentFavorite`, `MomentReviews`, `ExperienceGallery`) se reutilizan; solo cambian de sitio. Sin cambios de esquema ni de consultas.

**Tech Stack:** Next.js 16 (App Router, client components), React 19, Tailwind v4, next-intl, Vitest + Testing Library (jsdom), Playwright.

**Spec:** [`docs/superpowers/specs/2026-11-30-experiencia-detalle-visual-design.md`](../specs/2026-11-30-experiencia-detalle-visual-design.md).

## Global Constraints

- Sin librerías nuevas: CSS, scroll nativo (`scroll-snap`) y Pointer Events.
- Todo movimiento decorativo bajo `motion-safe:` o `@media (prefers-reduced-motion: no-preference)`; ninguna animación supera 300 ms.
- La franja del título aparece también con movimiento reducido (es navegación).
- Contraste del texto sobre la portada ≥ 4,5:1 en ambos temas: el degradado llega a `--background` opaco bajo el texto.
- Áreas táctiles ≥ 44 px (`min-h-11`).
- Copy en español, en `messages/es.json`, namespace `experiences`.
- Entorno: Node 22. En PowerShell, antes de cualquier `npx`: `fnm env | Out-String | Invoke-Expression; fnm use 22 | Out-Null`.
- Los tests de componentes llevan `// @vitest-environment jsdom` en su primera línea; jsdom no trae `showModal`, `IntersectionObserver` ni `Element.scrollTo`: los componentes los usan con guarda y los tests los simulan.
- e2e solo contra build de producción (`npx next build --webpack` + `npx next start -p 3000`): en `next dev` la página no responde (#1634). Un único servidor en el 3000; se para al acabar.
- Nada de `use cache` (regla #437 no aplica: todo es cliente).

## Ajustes al spec decididos al planificar

- **El editor conserva sus controles en el relato:** «Añadir momento» (`MomentEditor variant="inline"`) junto al título de la sección y el menú de cada momento (`MomentActions`) junto a su título.
- **«Reseñar» sigue visible en el momento** cuando quien mira puede escribir la suya (vivida, «Fui» y sin reseña propia). Abre la hoja de reseña existente. Así «Reseñar ahora» (que ancla en `#moment-…`) y los e2e de reseñas siguen funcionando. La lista completa va en «Ver reseñas (N)» y solo se monta al desplegarla, para no duplicar texto en el DOM.
- **La nota media del momento usa `ExperienceRating`** (el «8.0 · 1 reseña» de hoy), no dots sueltos.
- **La reseña destacada enseña el nombre de su autor** («Tú» si es la propia).
- **La tira excluye la portada** y se muestra con al menos una foto más que la portada. Con más de 4, la cuarta miniatura lleva «+{total − 4}».
- **El contador de la portada dice «N fotos»**, no «1 / N»: en la portada la foto visible es siempre la primera, así que el «1» no informaba. El «3 / 9» vive en el visor.

## Mapa de ficheros

| Fichero | Acción | Responsabilidad |
|---|---|---|
| `src/components/experiences/featured-review.ts` | Crear | Elegir la reseña destacada de un momento (función pura) |
| `src/components/experiences/experience-photo-viewer.tsx` | Crear | `PhotoViewerProvider`, `usePhotoViewer` y el visor `<dialog>` |
| `src/components/experiences/experience-hero.tsx` | Crear | Portada a sangre, metadatos, contador y franja del título |
| `src/components/experiences/experience-photo-strip.tsx` | Crear | Tira de miniaturas |
| `src/components/experiences/experience-detail.module.css` | Crear | Animación de la portada ligada al scroll |
| `src/components/experiences/experience-participation.tsx` | Crear | `ParticipationProvider`, `useParticipation`, `ParticipationButton` y la hoja |
| `src/components/experiences/experience-story-moment.tsx` | Crear | Bloque de un momento en el relato |
| `src/components/experiences/experience-story.tsx` | Crear | Relato de un momento o línea de tiempo |
| `src/components/experiences/moment-reviews.tsx` | Modificar | Exportar `ReviewSheet`; prop `hideWriteAction` |
| `src/components/experiences/moment-attendance.tsx` | Modificar | Pulso al pasar a «Fui» |
| `src/components/experiences/moment-favorite.tsx` | Modificar | Escala de la cinta al marcar |
| `src/components/experiences/experience-gallery.tsx` | Modificar | Abrir el visor; recibir «Opciones» del visor |
| `src/components/experiences/experience-detail.tsx` | Modificar | Componer las piezas |
| `src/app/globals.css` | Modificar | Keyframes `xp-pulse`, `xp-ribbon`, `xp-fade` |
| `messages/es.json` | Modificar | Copy nuevo |
| `e2e/experiencias-detalle-visual.spec.ts` | Crear | Recorrido móvil y escritorio |
| `e2e/experiencias-participacion.spec.ts`, `e2e/experiencias-resenas.spec.ts`, `e2e/experiencias-imagenes.spec.ts` | Modificar | «Fui» y favorito viven en «Tu participación»; abrir foto pasa por el visor |

---

### Task 1: Reseña destacada

**Files:**
- Create: `src/components/experiences/featured-review.ts`
- Test: `src/components/experiences/featured-review.test.ts`

**Interfaces:**
- Produces: `featuredReview(reviews: ExperienceReview[], momentId: string): ExperienceReview | null`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import type { ExperienceReview } from "@/lib/experiences/types";
import { featuredReview } from "./featured-review";

const base: ExperienceReview = { id: "r", momentId: "m1", authorId: "a", authorName: "Ana", authorUsername: "ana", authorAvatarUrl: null, rating: 8, body: "Bien", shareWithProfile: false, isAuthor: false, publicationId: null, createdAt: "2026-10-01T10:00:00Z", updatedAt: "2026-10-01T10:00:00Z" };
const r = (over: Partial<ExperienceReview>): ExperienceReview => ({ ...base, ...over });

describe("featuredReview", () => {
  it("prefiere la propia con texto", () => {
    const own = r({ id: "own", isAuthor: true, updatedAt: "2026-09-01T00:00:00Z" });
    expect(featuredReview([r({ id: "new", updatedAt: "2026-11-01T00:00:00Z" }), own], "m1")?.id).toBe("own");
  });
  it("sin propia con texto, la más reciente con texto", () => {
    const list = [r({ id: "old", updatedAt: "2026-09-01T00:00:00Z" }), r({ id: "new", updatedAt: "2026-11-01T00:00:00Z" }), r({ id: "own", isAuthor: true, body: null })];
    expect(featuredReview(list, "m1")?.id).toBe("new");
  });
  it("ignora otras momentos y las que solo tienen nota", () => {
    expect(featuredReview([r({ momentId: "m2" }), r({ id: "x", body: "  " })], "m1")).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/components/experiences/featured-review.test.ts`
Expected: FAIL, «Failed to resolve import "./featured-review"».

- [ ] **Step 3: Write minimal implementation**

```ts
import type { ExperienceReview } from "@/lib/experiences/types";

/** Reseña que el relato enseña bajo un momento: la propia si tiene texto; si no, la más
 *  reciente con texto entre las que el lector puede leer (la RLS ya filtró `reviews`). */
export function featuredReview(reviews: ExperienceReview[], momentId: string): ExperienceReview | null {
  const withText = reviews.filter(r => r.momentId === momentId && Boolean(r.body?.trim()));
  return withText.find(r => r.isAuthor)
    ?? [...withText].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))[0]
    ?? null;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/components/experiences/featured-review.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add src/components/experiences/featured-review.ts src/components/experiences/featured-review.test.ts
git commit -m "Pick the featured review of an experience moment"
```

---

### Task 2: Visor de fotos

**Files:**
- Create: `src/components/experiences/experience-photo-viewer.tsx`
- Modify: `messages/es.json` (claves `viewer.*`)
- Test: `src/components/experiences/experience-photo-viewer.test.tsx`

**Interfaces:**
- Produces:
  - `PhotoViewerProvider({ photos, title, moments, children }: { photos: ExperiencePhoto[]; title: string; moments: ExperienceMoment[]; children: ReactNode })`
  - `usePhotoViewer(): { open(photoId: string, origin?: HTMLElement | null): void; optionsTarget: string | null; clearOptions(): void } | null` (null fuera del provider)

- [ ] **Step 1: Add copy** — en `messages/es.json`, dentro de `"experiences"`, tras `"openPhoto"`:

```json
    "viewer": {
      "title": "Fotos de {name}",
      "counter": "{index} / {total}",
      "previous": "Foto anterior",
      "next": "Foto siguiente",
      "close": "Cerrar",
      "options": "Opciones",
      "optionsTitle": "Opciones de la foto"
    },
```

- [ ] **Step 2: Write the failing test**

```tsx
// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ExperiencePhoto } from "@/lib/experiences/types";
import { PhotoViewerProvider, usePhotoViewer } from "./experience-photo-viewer";
import { withIntl } from "./test-helpers";

vi.mock("next/image", () => ({ default: ({ src, alt }: { src: string; alt: string }) => <span role="img" aria-label={alt} data-src={src} /> }));
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
});
afterEach(cleanup);

const photo = (id: string, over: Partial<ExperiencePhoto> = {}): ExperiencePhoto => ({ id, momentId: null, mimeType: "image/png", createdAt: "2026-10-03T10:00:00Z", shareWithProfile: true, authorId: null, authorName: null, canManage: false, isAuthor: false, ...over });
const photos = [photo("a"), photo("b", { canManage: true }), photo("c")];

function Opener({ id }: { id: string }) {
  const viewer = usePhotoViewer();
  return <button onClick={event => viewer?.open(id, event.currentTarget)}>abrir {id}</button>;
}
function Options() { const viewer = usePhotoViewer(); return <output>{viewer?.optionsTarget ?? "ninguna"}</output>; }
const view = () => render(withIntl(<PhotoViewerProvider photos={photos} title="Madrid" moments={[]}><Opener id="b" /><Options /></PhotoViewerProvider>));

describe("visor de fotos", () => {
  it("abre en la foto pedida y anuncia el contador", () => {
    view();
    fireEvent.click(screen.getByRole("button", { name: "abrir b" }));
    expect(screen.getByRole("dialog", { name: "Fotos de Madrid" })).toBeTruthy();
    expect(screen.getByText("2 / 3").getAttribute("aria-live")).toBe("polite");
  });
  it("pasa con las flechas y no se sale de los extremos", () => {
    view();
    fireEvent.click(screen.getByRole("button", { name: "abrir b" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.keyDown(dialog, { key: "ArrowRight" });
    expect(screen.getByText("3 / 3")).toBeTruthy();
    fireEvent.keyDown(dialog, { key: "ArrowRight" });
    expect(screen.getByText("3 / 3")).toBeTruthy();
    fireEvent.keyDown(dialog, { key: "ArrowLeft" });
    fireEvent.keyDown(dialog, { key: "ArrowLeft" });
    expect(screen.getByText("1 / 3")).toBeTruthy();
  });
  it("solo carga la foto visible y sus vecinas", () => {
    render(withIntl(<PhotoViewerProvider photos={[photo("a"), photo("b"), photo("c"), photo("d")]} title="Madrid" moments={[]}><Opener id="a" /></PhotoViewerProvider>));
    fireEvent.click(screen.getByRole("button", { name: "abrir a" }));
    const loaded = [...document.querySelectorAll("[data-src]")].map(n => n.getAttribute("data-src"));
    expect(loaded).toEqual(["/api/experience-photos/a", "/api/experience-photos/b"]);
  });
  it("Esc cierra y devuelve el foco al origen", () => {
    view();
    const origin = screen.getByRole("button", { name: "abrir b" });
    fireEvent.click(origin);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(origin);
  });
  it("«Opciones» solo con permiso, cierra el visor y avisa a la galería", () => {
    view();
    fireEvent.click(screen.getByRole("button", { name: "abrir b" }));
    fireEvent.click(screen.getByRole("button", { name: "Opciones" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("b")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "abrir b" }));
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "ArrowRight" });
    expect(screen.queryByRole("button", { name: "Opciones" })).toBeNull();
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npx vitest run src/components/experiences/experience-photo-viewer.test.tsx`
Expected: FAIL, «Failed to resolve import "./experience-photo-viewer"».

- [ ] **Step 4: Write the implementation**

```tsx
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
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run src/components/experiences/experience-photo-viewer.test.tsx`
Expected: PASS (5 tests).

- [ ] **Step 6: Commit**

```bash
git add src/components/experiences/experience-photo-viewer.tsx src/components/experiences/experience-photo-viewer.test.tsx messages/es.json
git commit -m "Add a fullscreen photo viewer for experiences"
```

---

### Task 3: Galería abre el visor

**Files:**
- Modify: `src/components/experiences/experience-gallery.tsx`
- Test: `src/components/experiences/experience-album-controls.test.tsx`

**Interfaces:**
- Consumes: `usePhotoViewer()` (Task 2).
- Produces: con visor, tocar una foto llama `viewer.open(photo.id, button)`; «Opciones» del visor abre la hoja actual de la foto, ahora titulada `viewer.optionsTitle`. Sin visor (galería suelta) se abre la hoja directamente, como hoy.

- [ ] **Step 1: Write the failing test** — añade al `describe("álbum y consentimiento fotográfico")` de `experience-album-controls.test.tsx` (importa `PhotoViewerProvider` de `./experience-photo-viewer`):

```tsx
  it("dentro del visor, tocar la foto abre el visor y «Opciones» abre la hoja de la foto", async () => {
    const managed = { ...detail, photos: [{ ...photo, shareWithProfile: true }] };
    render(<PhotoViewerProvider photos={managed.photos} title={managed.title} moments={managed.moments}><ExperienceGallery experience={managed} /></PhotoViewerProvider>);
    fireEvent.click(screen.getByRole("button", { name: "openPhoto" }));
    fireEvent.click(screen.getByRole("button", { name: "viewer.options" }));
    expect(screen.getByRole("dialog", { name: "viewer.optionsTitle" })).toBeTruthy();
    expect(within(screen.getByRole("dialog", { name: "viewer.optionsTitle" })).getByRole("checkbox", { name: "sharePhotoCreator" })).toBeTruthy();
  });
```

Este fichero mockea `useTranslations` para devolver la clave tal cual y `SheetShell` como `<div role="dialog" aria-label={title}>`. El visor usa un `<dialog>` real: añade al principio del fichero

```tsx
import { beforeAll } from "vitest";
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
});
```

(`beforeAll` se suma al import de vitest existente).

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/components/experiences/experience-album-controls.test.tsx`
Expected: FAIL, no encuentra el botón `viewer.options` (la foto abre la hoja directamente).

- [ ] **Step 3: Implement** — en `experience-gallery.tsx`:

1. Import: `import {usePhotoViewer} from "./experience-photo-viewer";` y añade `useEffect` al import de `react`.
2. Tras la línea `const viewing=…`, añade:

```tsx
  const viewer=usePhotoViewer();
  // «Opciones» en el visor: la gestión de la foto sigue siendo la hoja de siempre.
  useEffect(()=>{if(viewer?.optionsTarget){setError(null);setViewingId(viewer.optionsTarget);viewer.clearOptions();}},[viewer]);
```

3. En el `onClick` del botón de cada foto, sustituye `onClick={()=>{setError(null);setViewingId(p.id);}}` por:

```tsx
onClick={event=>{setError(null);if(viewer) viewer.open(p.id,event.currentTarget);else setViewingId(p.id);}}
```

4. En la hoja de la foto, cambia `title={t("openPhoto")}` por `title={t("viewer.optionsTitle")}`.

- [ ] **Step 4: Run tests**

Run: `npx vitest run src/components/experiences/experience-album-controls.test.tsx`
Expected: PASS (incluidos los tests anteriores de la galería, que la renderizan sin provider).

- [ ] **Step 5: Commit**

```bash
git add src/components/experiences/experience-gallery.tsx src/components/experiences/experience-album-controls.test.tsx
git commit -m "Open experience gallery photos in the viewer"
```

---

### Task 4: Portada a sangre, franja del título y tira

**Files:**
- Create: `src/components/experiences/experience-hero.tsx`, `src/components/experiences/experience-photo-strip.tsx`, `src/components/experiences/experience-detail.module.css`
- Modify: `src/app/globals.css` (keyframe `xp-fade`), `messages/es.json` (claves `hero.*`, `strip.*`)
- Test: `src/components/experiences/experience-hero.test.tsx`

**Interfaces:**
- Consumes: `usePhotoViewer()` (Task 2).
- Produces:
  - `ExperienceHero({ experience, actions }: { experience: ExperienceDetail; actions?: ReactNode })`
  - `ExperiencePhotoStrip({ experience }: { experience: ExperienceDetail })`

- [ ] **Step 1: Add copy** — en `"experiences"`:

```json
    "hero": {
      "openPhotos": "Ver fotos de {name}",
      "photoCount": "{count, plural, one {# foto} other {# fotos}}",
      "backToTop": "Volver al principio de {name}"
    },
    "strip": {
      "open": "Ver foto {index} de {total}"
    },
```

- [ ] **Step 2: Add CSS** — crea `experience-detail.module.css`:

```css
/* La portada se recoge al salir de pantalla. Sin soporte de animaciones ligadas al
   scroll se queda quieta: no hay sustituto en JS a propósito. */
@media (prefers-reduced-motion: no-preference) {
  @supports (animation-timeline: view()) {
    .heroImage { animation: hero-recede linear both; animation-timeline: view(); animation-range: exit 0% exit 100%; }
    .heroVeil { animation: hero-veil linear both; animation-timeline: view(); animation-range: exit 0% exit 100%; }
  }
}
@keyframes hero-recede { to { transform: scale(1.08); } }
@keyframes hero-veil { from { opacity: 0; } to { opacity: .55; } }
```

Y al final de `src/app/globals.css`:

```css
/* Detalle de experiencia: respuesta al marcar y franja del título (≤ 300 ms). */
@keyframes xp-pulse { 0% { transform: scale(1); } 50% { transform: scale(1.06); } 100% { transform: scale(1); } }
@keyframes xp-ribbon { 0% { transform: scale(.85); } 60% { transform: scale(1.12); } 100% { transform: scale(1); } }
@keyframes xp-fade { from { opacity: 0; } to { opacity: 1; } }
```

- [ ] **Step 3: Write the failing test** — `experience-hero.test.tsx`:

```tsx
// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ExperiencePhoto } from "@/lib/experiences/types";
import { ExperienceHero } from "./experience-hero";
import { ExperiencePhotoStrip } from "./experience-photo-strip";
import { PhotoViewerProvider } from "./experience-photo-viewer";
import { detailFixture, withIntl } from "./test-helpers";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => "/experiencia/x" }));
vi.mock("next/image", () => ({ default: ({ src, alt }: { src: string; alt: string }) => <span role="img" aria-label={alt} data-src={src} /> }));
let observe: (entries: { isIntersecting: boolean }[]) => void = () => {};
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
  vi.stubGlobal("IntersectionObserver", class { constructor(cb: typeof observe) { observe = cb; } observe() {} disconnect() {} });
});
afterEach(cleanup);
const photo = (id: string): ExperiencePhoto => ({ id, momentId: null, mimeType: "image/png", createdAt: "2026-10-03T10:00:00Z", shareWithProfile: true, authorId: null, authorName: null, canManage: false, isAuthor: false });
const withPhotos = (n: number) => ({ ...detailFixture({}), coverPhotoId: "p1", photos: Array.from({ length: n }, (_, i) => photo(`p${i + 1}`)) });
const mount = (e: ReturnType<typeof withPhotos>) => render(withIntl(<PhotoViewerProvider photos={e.photos} title={e.title} moments={e.moments}><ExperienceHero experience={e} /><ExperiencePhotoStrip experience={e} /></PhotoViewerProvider>));

describe("portada a sangre", () => {
  it("sin fotos no ofrece abrir el visor ni pinta tira", () => {
    mount({ ...detailFixture({}), coverPhotoId: null, photos: [] });
    expect(screen.getByRole("heading", { level: 1, name: "Madrid" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ver fotos de Madrid" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Ver foto / })).toBeNull();
  });
  it("la portada abre el visor en ella", () => {
    mount(withPhotos(3));
    fireEvent.click(screen.getAllByRole("button", { name: "Ver fotos de Madrid" })[0]);
    expect(screen.getByRole("dialog", { name: "Fotos de Madrid" })).toBeTruthy();
    expect(screen.getByText("1 / 3")).toBeTruthy();
  });
  it("la tira excluye la portada y resume con +N a partir de 6 fotos", () => {
    mount(withPhotos(7));
    const thumbs = screen.getAllByRole("button", { name: /^Ver foto \d+ de 7$/ });
    expect(thumbs).toHaveLength(4);
    expect(thumbs[0].getAttribute("aria-label")).toBe("Ver foto 2 de 7");
    expect(screen.getByText("+2")).toBeTruthy();
    fireEvent.click(thumbs[1]);
    expect(screen.getByText("3 / 7")).toBeTruthy();
  });
  it("muestra la franja del título cuando la portada sale de pantalla", () => {
    mount(withPhotos(1));
    expect(screen.queryByRole("button", { name: "Volver al principio de Madrid" })).toBeNull();
    act(() => observe([{ isIntersecting: false }]));
    expect(screen.getByRole("button", { name: "Volver al principio de Madrid" })).toBeTruthy();
    act(() => observe([{ isIntersecting: true }]));
    expect(screen.queryByRole("button", { name: "Volver al principio de Madrid" })).toBeNull();
  });
});
```

Con 7 fotos, la tira tiene 6 candidatas (sin portada); se ven 4 y la cuarta lleva «+{6 − 4}» = «+2».

- [ ] **Step 4: Run test to verify it fails**

Run: `npx vitest run src/components/experiences/experience-hero.test.tsx`
Expected: FAIL, «Failed to resolve import "./experience-hero"».

- [ ] **Step 5: Implement the hero** — `experience-hero.tsx`:

```tsx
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
import { usePhotoViewer } from "./experience-photo-viewer";
import styles from "./experience-detail.module.css";

export function ExperienceHero({ experience: e, actions }: { experience: ExperienceDetail; actions?: ReactNode }) {
  const t = useTranslations("experiences"), viewer = usePhotoViewer();
  const ref = useRef<HTMLElement>(null), [past, setPast] = useState(false);
  const kind = e.moments[0]?.kind ?? "other";
  const cover = e.coverPhotoId && e.photos.some(p => p.id === e.coverPhotoId) ? e.coverPhotoId : null;
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([entry]) => setPast(!entry.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const chip = "rounded-full bg-background/75 backdrop-blur-sm";
  return <>
    <header ref={ref} className="relative -mx-4 overflow-hidden sm:mx-0 sm:rounded-card">
      <div className="relative h-[min(60svh,125vw)] bg-surface-muted md:aspect-video md:h-auto">
        {cover
          ? <button type="button" aria-label={t("hero.openPhotos", { name: e.title })} className="absolute inset-0 block h-full w-full" onClick={event => viewer?.open(cover, event.currentTarget)}>
              <Image src={`/api/experience-photos/${cover}`} alt="" fill unoptimized priority className={`object-cover ${styles.heroImage}`} sizes="(min-width:1024px) 60vw, 100vw" />
            </button>
          : <ExperienceArtwork kind={kind} className="absolute inset-0 h-full w-full" />}
        <div aria-hidden className={`pointer-events-none absolute inset-0 bg-black opacity-0 ${styles.heroVeil}`} />
        {/* Degradado opaco bajo el texto: el contraste no depende del color de la foto. */}
        <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-3/4 bg-gradient-to-t from-background from-35% via-background/80 to-transparent" />
        <div className="absolute inset-x-3 top-3 flex items-center justify-between gap-2">
          <Link href="/experiencias" className={`inline-flex min-h-11 items-center gap-2 px-3 text-sm ${chip}`}><ArrowLeftIcon aria-hidden className="h-4 w-4" />{t("back")}</Link>
          <div className="flex items-center gap-2">
            {cover && <button type="button" aria-label={t("hero.openPhotos", { name: e.title })} className={`min-h-11 px-3 text-sm tabular-nums ${chip}`} onClick={event => viewer?.open(cover, event.currentTarget)}>{t("hero.photoCount", { count: e.photos.length })}</button>}
            {actions && <div className={chip}>{actions}</div>}
          </div>
        </div>
        <div className="absolute inset-x-0 bottom-0 space-y-2 p-4 sm:p-6">
          <div className="flex flex-wrap items-center gap-2 text-xs text-foreground-soft">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background/60 px-2.5 py-1.5"><ExperienceKindIcon kind={kind} className="h-3.5 w-3.5" />{e.shape === "trip" ? t("trip") : t(`kinds.${kind}`)}</span>
            <span className="inline-flex items-center gap-1.5"><span aria-hidden className={`h-1.5 w-1.5 rounded-full ${e.state === "lived" ? "bg-green" : e.state === "cancelled" ? "bg-status-dropped" : "bg-gold"}`} />{t(`states.${e.state}`)}</span>
            <span aria-hidden>·</span><ExperienceDate startsOn={e.startsOn} endsOn={e.endsOn} />
          </div>
          <h1 className="break-words font-serif text-3xl font-semibold leading-tight lg:text-4xl">{e.title}</h1>
          {e.shape === "single" && e.moments[0]?.placeLabel && <p className="text-sm text-foreground-soft">{e.moments[0].placeLabel}</p>}
          <ExperienceRating rating={e.rating} size="md" />
        </div>
      </div>
    </header>
    {past && <button type="button" aria-label={t("hero.backToTop", { name: e.title })}
      className="fixed inset-x-0 top-[var(--topbar-h)] z-30 flex min-h-11 items-center justify-center border-b border-border bg-background/90 px-4 font-serif text-sm font-semibold backdrop-blur motion-safe:animate-[xp-fade_160ms_ease-out]"
      onClick={() => window.scrollTo({ top: 0, behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })}>
      <span className="truncate">{e.title}</span>
    </button>}
  </>;
}
```

Nota: el `aria-label` de la franja es el nombre accesible; el texto visible es el título.

- [ ] **Step 6: Implement the strip** — `experience-photo-strip.tsx`:

```tsx
"use client";
import Image from "next/image";
import { useTranslations } from "next-intl";
import type { ExperienceDetail } from "@/lib/experiences/types";
import { usePhotoViewer } from "./experience-photo-viewer";

const VISIBLE = 4;
/** Miniaturas bajo la portada (sin repetirla). La cuarta resume el resto con «+N». */
export function ExperiencePhotoStrip({ experience: e }: { experience: ExperienceDetail }) {
  const t = useTranslations("experiences"), viewer = usePhotoViewer();
  const rest = e.photos.filter(p => p.id !== e.coverPhotoId);
  if (!rest.length) return null;
  const hidden = rest.length - VISIBLE;
  return <ul className="grid grid-cols-4 gap-1.5">
    {rest.slice(0, VISIBLE).map((p, i) => {
      const index = e.photos.findIndex(x => x.id === p.id) + 1;
      return <li key={p.id}><button type="button" aria-label={t("strip.open", { index, total: e.photos.length })}
        className="relative block aspect-square w-full overflow-hidden rounded-cover bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        onClick={event => viewer?.open(p.id, event.currentTarget)}>
        <Image src={`/api/experience-photos/${p.id}`} alt="" fill unoptimized className="object-cover" sizes="(min-width:1024px) 160px, 25vw" />
        {i === VISIBLE - 1 && hidden > 0 && <span aria-hidden className="absolute inset-0 grid place-items-center bg-black/55 text-base font-semibold text-white">+{hidden}</span>}
      </button></li>;
    })}
  </ul>;
}
```

- [ ] **Step 7: Run tests**

Run: `npx vitest run src/components/experiences/experience-hero.test.tsx`
Expected: PASS (4 tests). Si «la portada abre el visor» encuentra dos botones con el mismo nombre (portada y contador), el test ya usa `getAllByRole(...)[0]`.

- [ ] **Step 8: Commit**

```bash
git add src/components/experiences/experience-hero.tsx src/components/experiences/experience-photo-strip.tsx src/components/experiences/experience-detail.module.css src/components/experiences/experience-hero.test.tsx src/app/globals.css messages/es.json
git commit -m "Lead the experience detail with a full-bleed cover and a photo strip"
```

---

### Task 5: «Tu participación» y respuesta al marcar

**Files:**
- Create: `src/components/experiences/experience-participation.tsx`
- Modify: `src/components/experiences/moment-attendance.tsx`, `src/components/experiences/moment-favorite.tsx`, `messages/es.json` (claves `story.participation*`)
- Test: `src/components/experiences/experience-participation.test.tsx`

**Interfaces:**
- Produces:
  - `ParticipationProvider({ experience, children }: { experience: ExperienceDetail; children: ReactNode })`
  - `useParticipation(): { open(momentId?: string): void } | null`
  - `ParticipationButton({ experience }: { experience: ExperienceDetail })`
  - `ownParticipant(e: ExperienceDetail)` → el `ExperiencePerson` aceptado de quien mira o `undefined`.

- [ ] **Step 1: Add copy** — en `"experiences"`:

```json
    "story": {
      "participation": "Tu participación",
      "participationCount": "Tu participación · {count} de {total} momentos"
    },
```

(Task 6 añade más claves dentro de este mismo objeto `story`.)

- [ ] **Step 2: Write the failing test**

```tsx
// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ParticipationButton, ParticipationProvider, useParticipation } from "./experience-participation";
import { detailFixture, withIntl } from "./test-helpers";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => "/experiencia/x" }));
vi.mock("@/lib/experiences/participant-actions", () => ({ setMomentAttendance: vi.fn(), setGuestAttendance: vi.fn(), setFavorite: vi.fn() }));
vi.mock("@/components/saga/sheet-shell", () => ({ SheetShell: ({ title, children }: { title: string; children: React.ReactNode }) => <div role="dialog" aria-label={title}>{children}</div> }));
afterEach(cleanup);

function OpenAt({ id }: { id: string }) { const p = useParticipation(); return <button onClick={() => p?.open(id)}>marca {id}</button>; }

describe("Tu participación", () => {
  it("cuenta los momentos con «Fui» y abre una hoja con los controles de cada momento", () => {
    const e = detailFixture({ moments: 3, ownAttendance: "attended" });
    render(withIntl(<ParticipationProvider experience={e}><ParticipationButton experience={e} /></ParticipationProvider>));
    fireEvent.click(screen.getByRole("button", { name: "Tu participación · 1 de 3 momentos" }));
    const sheet = screen.getByRole("dialog", { name: "Tu participación" });
    expect(within(sheet).getAllByRole("radiogroup")).toHaveLength(3);
    expect(within(sheet).getByRole("button", { name: "Marcar Cena como mi momento" })).toBeTruthy();
  });
  it("en un recuerdo de un momento el botón no lleva recuento", () => {
    const e = detailFixture({});
    render(withIntl(<ParticipationProvider experience={e}><ParticipationButton experience={e} /></ParticipationProvider>));
    expect(screen.getByRole("button", { name: "Tu participación" })).toBeTruthy();
  });
  it("no aparece para quien no participa", () => {
    const e = { ...detailFixture({}), canContribute: false };
    render(withIntl(<ParticipationProvider experience={e}><ParticipationButton experience={e} /></ParticipationProvider>));
    expect(screen.queryByRole("button", { name: /Tu participación/ })).toBeNull();
  });
  it("abierta desde un momento, enfoca ese momento", () => {
    const e = detailFixture({ moments: 3 });
    render(withIntl(<ParticipationProvider experience={e}><OpenAt id="moment-2" /></ParticipationProvider>));
    fireEvent.click(screen.getByRole("button", { name: "marca moment-2" }));
    expect(document.activeElement?.id).toBe("participation-moment-2");
  });
});
```

`detailFixture({ moments: 3 })` solo crea asistencia propia para el primer momento; el resto cuenta como «Por confirmar». Si `MomentFavorite` necesita el texto «Marcar Cena como mi momento», ya lo da `selectFavorite` con el título.

- [ ] **Step 3: Run test to verify it fails**

Run: `npx vitest run src/components/experiences/experience-participation.test.tsx`
Expected: FAIL, «Failed to resolve import "./experience-participation"».

- [ ] **Step 4: Implement** — `experience-participation.tsx`:

```tsx
"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { SheetShell } from "@/components/saga/sheet-shell";
import type { ExperienceDetail } from "@/lib/experiences/types";
import { MomentAttendance } from "./moment-attendance";
import { MomentFavorite } from "./moment-favorite";

type ParticipationContext = { open: (momentId?: string) => void };
const Ctx = createContext<ParticipationContext | null>(null);
export function useParticipation() { return useContext(Ctx); }

export function ownParticipant(e: ExperienceDetail) {
  return e.participants.find(p => p.userId !== null && p.userId === e.viewerId && p.invitationState === "accepted");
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
```

- [ ] **Step 5: Add the pulse to attendance** — en `moment-attendance.tsx`, dentro de `AttendanceChoices`:

1. Cambia `const t=useTranslations("experiences"),name=useId();` por
   `const t=useTranslations("experiences"),name=useId(),[pulse,setPulse]=useState<AttendanceState|null>(null);`
2. En el `<input>`, `onChange={()=>onChange(state)}` pasa a `onChange={()=>{setPulse(state);onChange(state);}}`.
3. En el `<span>` de la opción, añade al final del `className`:
   `${value===state&&pulse===state&&state==="attended" ? " motion-safe:animate-[xp-pulse_220ms_ease-out]" : ""}`

- [ ] **Step 6: Add the ribbon bump** — en `moment-favorite.tsx`:

1. `const t=useTranslations("experiences"),router=useRouter(),[pending,start]=useTransition(),[error,setError]=useState<ExperienceError|null>(null);` pasa a añadir `,[bumped,setBumped]=useState(false)`.
2. En el `onClick`, antes de `setError(null)`: `setBumped(!selected);`
3. El `className` del `RibbonIcon` pasa a
   `` `h-5 w-5 ${selected ? "fill-gold/40" : ""} ${selected&&bumped ? "motion-safe:animate-[xp-ribbon_240ms_ease-out]" : ""}` ``

- [ ] **Step 7: Run tests**

Run: `npx vitest run src/components/experiences`
Expected: PASS, incluidos los tests existentes de `moment-attendance` y `moment-favorite`.

- [ ] **Step 8: Commit**

```bash
git add src/components/experiences/experience-participation.tsx src/components/experiences/experience-participation.test.tsx src/components/experiences/moment-attendance.tsx src/components/experiences/moment-favorite.tsx messages/es.json
git commit -m "Group attendance and favorite in a «Tu participación» sheet"
```

---

### Task 6: Relato y bloque de momento

**Files:**
- Create: `src/components/experiences/experience-story.tsx`, `src/components/experiences/experience-story-moment.tsx`
- Modify: `src/components/experiences/moment-reviews.tsx`, `messages/es.json` (más claves `story.*`)
- Test: `src/components/experiences/experience-story.test.tsx`

**Interfaces:**
- Consumes: `featuredReview` (Task 1), `usePhotoViewer` (Task 2), `useParticipation`, `ownParticipant`, `ParticipationButton` (Task 5).
- Produces:
  - `ExperienceStory({ experience }: { experience: ExperienceDetail })`
  - `ExperienceStoryMoment({ experience, moment, index, showKind }: { experience: ExperienceDetail; moment: ExperienceMoment; index: number; showKind: boolean })`
  - En `moment-reviews.tsx`: `export function ReviewSheet(...)` (sin cambios de firma) y `MomentReviews` acepta `hideWriteAction?: boolean`.

- [ ] **Step 1: Add copy** — dentro del objeto `story` de Task 5:

```json
      "attended": "Fui",
      "missed": "No fui",
      "unknown": "¿Fuiste?",
      "attendanceLabel": "Tu asistencia a {name}: {state}",
      "reviews": "Ver reseñas ({count})",
      "hideReviews": "Ocultar reseñas",
      "writeReview": "Reseñar",
      "you": "Tú",
      "favorite": "Tu momento"
```

- [ ] **Step 2: Expose the review sheet** — en `moment-reviews.tsx`:

1. `function ReviewSheet(` pasa a `export function ReviewSheet(`.
2. La firma de `MomentReviews` pasa a
   `export function MomentReviews({experience:e,moment:m,hideWriteAction=false}:{experience:ExperienceDetail;moment:ExperienceMoment;hideWriteAction?:boolean}) {`
3. En la rama final `: <Button variant="secondary" className="min-h-11" onClick={()=>setEditing(true)}>{t("reviews.write")}</Button>)}` sustituye por
   `: !hideWriteAction&&<Button variant="secondary" className="min-h-11" onClick={()=>setEditing(true)}>{t("reviews.write")}</Button>)}`

- [ ] **Step 3: Write the failing test** — `experience-story.test.tsx`:

```tsx
// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ExperienceDetail } from "@/lib/experiences/types";
import { ExperienceStory } from "./experience-story";
import { ParticipationProvider } from "./experience-participation";
import { PhotoViewerProvider } from "./experience-photo-viewer";
import { detailFixture, withIntl } from "./test-helpers";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => "/experiencia/x" }));
vi.mock("next/image", () => ({ default: ({ src, alt }: { src: string; alt: string }) => <span role="img" aria-label={alt} data-src={src} /> }));
vi.mock("@/lib/experiences/participant-actions", () => ({ setMomentAttendance: vi.fn(), setGuestAttendance: vi.fn(), setFavorite: vi.fn() }));
vi.mock("@/lib/experiences/review-actions", () => ({ saveMomentReview: vi.fn(), setReviewSharing: vi.fn(), deleteMomentReview: vi.fn(), publishReview: vi.fn(), unpublishReview: vi.fn() }));
vi.mock("@/components/saga/sheet-shell", () => ({ SheetShell: ({ title, children }: { title: string; children: React.ReactNode }) => <div role="dialog" aria-label={title}>{children}</div> }));
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
});
afterEach(cleanup);
const mount = (e: ExperienceDetail) => render(withIntl(<PhotoViewerProvider photos={e.photos} title={e.title} moments={e.moments}><ParticipationProvider experience={e}><ExperienceStory experience={e} /></ParticipationProvider></PhotoViewerProvider>));

describe("relato", () => {
  it("un recuerdo de un momento no pinta línea de tiempo", () => {
    const { container } = mount(detailFixture({}));
    expect(container.querySelector("ol")).toBeNull();
    expect(screen.getByRole("heading", { level: 3, name: "Museo" })).toBeTruthy();
  });
  it("un viaje pinta un nodo por momento, en orden", () => {
    mount({ ...detailFixture({ moments: 3 }), shape: "trip" });
    const items = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(items.map(li => within(li).getByRole("heading", { level: 3 }).textContent)).toEqual(["Museo", "Cena", "Concierto"]);
  });
  it("marca la asistencia de quien mira y abre su participación en ese momento", () => {
    mount({ ...detailFixture({ moments: 2, ownAttendance: "attended" }), shape: "trip" });
    expect(screen.getByRole("button", { name: "Tu asistencia a Museo: Fui" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Tu asistencia a Cena: ¿Fuiste?" }));
    expect(screen.getByRole("dialog", { name: "Tu participación" })).toBeTruthy();
  });
  it("sin participar no hay marca ni botón de participación", () => {
    mount({ ...detailFixture({}), canContribute: false, canEdit: false, participants: [] });
    expect(screen.queryByRole("button", { name: /^Tu asistencia/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Tu participación/ })).toBeNull();
  });
  it("enseña la reseña destacada con su autor y despliega la lista solo al pedirla", () => {
    mount(detailFixture({ reviews: [{ author: "Ana", rating: 8, body: "Repetiría" }, { author: "Luis", body: null, rating: 6 }] }));
    expect(screen.getByText("Repetiría")).toBeTruthy();
    expect(screen.getByText("Ana")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Reseñas" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Ver reseñas (2)" }));
    expect(screen.getByRole("region", { name: "Reseñas" })).toBeTruthy();
  });
  it("ofrece «Reseñar» a quien fue y aún no reseñó, y abre la hoja de reseña", () => {
    mount(detailFixture({ state: "lived", ownAttendance: "attended" }));
    fireEvent.click(screen.getByRole("button", { name: "Reseñar" }));
    expect(screen.getByRole("dialog", { name: "Tu reseña de Museo" })).toBeTruthy();
  });
});
```

- [ ] **Step 4: Run test to verify it fails**

Run: `npx vitest run src/components/experiences/experience-story.test.tsx`
Expected: FAIL, «Failed to resolve import "./experience-story"».

- [ ] **Step 5: Implement the moment** — `experience-story-moment.tsx`:

```tsx
"use client";
import Image from "next/image";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { CheckIcon, RibbonIcon } from "@/components/ui/icons";
import { RatingDots } from "@/components/ui/rating-dots";
import type { ExperienceDetail, ExperienceMoment } from "@/lib/experiences/types";
import { ExperienceKindIcon } from "./experience-artwork";
import { ExperienceDate } from "./experience-date";
import { ExperienceRating } from "./experience-rating";
import { featuredReview } from "./featured-review";
import { MomentActions } from "./moment-editor";
import { MomentReviews, ReviewSheet } from "./moment-reviews";
import { ownParticipant, useParticipation } from "./experience-participation";
import { usePhotoViewer } from "./experience-photo-viewer";

export function ExperienceStoryMoment({ experience: e, moment: m, index, showKind }: { experience: ExperienceDetail; moment: ExperienceMoment; index: number; showKind: boolean }) {
  const t = useTranslations("experiences"), viewer = usePhotoViewer(), participation = useParticipation();
  const [showReviews, setShowReviews] = useState(false), [writing, setWriting] = useState(false);
  const own = e.canContribute ? ownParticipant(e) : undefined;
  const state = own ? e.attendance.find(a => a.momentId === m.id && a.participantId === own.id)?.state ?? "planned" : null;
  const favorite = e.favorites.some(f => f.userId === e.viewerId && f.momentId === m.id);
  const photos = e.photos.filter(p => p.momentId === m.id);
  const reviews = e.reviews.filter(r => r.momentId === m.id), featured = featuredReview(e.reviews, m.id);
  const canWrite = Boolean(own) && e.state === "lived" && state === "attended" && !reviews.some(r => r.isAuthor);
  const stateKey = state === "attended" ? "attended" : state === "skipped" ? "missed" : "unknown";
  const open = (id: string, el: HTMLElement) => viewer?.open(id, el);
  return <article id={`moment-${m.id}`} className="min-w-0 scroll-mt-28 space-y-3">
    <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
      <p className="min-w-0 truncate"><ExperienceDate startsOn={m.startsOn} endsOn={m.endsOn} />{m.placeLabel && <> · {m.placeLabel}</>}</p>
      {state && participation && <button type="button" onClick={() => participation.open(m.id)}
        aria-label={t("story.attendanceLabel", { name: m.title, state: t(`story.${stateKey}`) })}
        className={`inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full px-3 ${state === "attended" ? "text-green" : "hover:bg-surface-muted"}`}>
        {state === "attended" && <CheckIcon aria-hidden className="h-3.5 w-3.5" />}{t(`story.${stateKey}`)}
      </button>}
    </div>
    <div className="flex items-start gap-2">
      <div className="min-w-0 flex-1">
        {showKind && <p className="mb-1 flex items-center gap-1.5 text-xs text-muted-foreground"><ExperienceKindIcon kind={m.kind} className="h-4 w-4" />{t(`kinds.${m.kind}`)}</p>}
        <h3 className="flex items-center gap-2 break-words font-serif text-xl font-semibold">{m.title}{favorite && <RibbonIcon role="img" aria-label={t("story.favorite")} className="h-4 w-4 shrink-0 fill-gold/40 text-gold-ink" />}</h3>
      </div>
      {e.canEdit && <MomentActions experience={e} moment={m} index={index} />}
    </div>
    {photos.length === 1 && <button type="button" aria-label={t("strip.open", { index: e.photos.findIndex(p => p.id === photos[0].id) + 1, total: e.photos.length })} onClick={event => open(photos[0].id, event.currentTarget)} className="relative block aspect-[4/3] w-full overflow-hidden rounded-cover bg-surface-muted">
      <Image src={`/api/experience-photos/${photos[0].id}`} alt={t("photoAlt", { name: m.title })} fill unoptimized className="object-cover" sizes="(min-width:1024px) 640px, 100vw" />
    </button>}
    {photos.length > 1 && <div className="grid aspect-[3/2] grid-cols-3 grid-rows-2 gap-1 overflow-hidden rounded-cover">
      {photos.slice(0, 3).map((p, i) => <button key={p.id} type="button" aria-label={t("strip.open", { index: e.photos.findIndex(x => x.id === p.id) + 1, total: e.photos.length })} onClick={event => open(p.id, event.currentTarget)}
        className={`relative overflow-hidden bg-surface-muted ${i === 0 ? "col-span-2 row-span-2" : ""} ${photos.length === 2 && i === 1 ? "row-span-2" : ""}`}>
        <Image src={`/api/experience-photos/${p.id}`} alt={t("photoAlt", { name: m.title })} fill unoptimized className="object-cover" sizes="(min-width:1024px) 420px, 66vw" />
        {i === 2 && photos.length > 3 && <span aria-hidden className="absolute inset-0 grid place-items-center bg-black/55 font-semibold text-white">+{photos.length - 3}</span>}
      </button>)}
    </div>}
    <ExperienceRating rating={e.momentRatings[m.id] ?? null} />
    {featured && <figure className="space-y-1.5 border-l-2 border-accent/60 pl-3">
      <figcaption className="flex items-center gap-2 text-xs text-muted-foreground"><span className="font-medium text-foreground">{featured.isAuthor ? t("story.you") : featured.authorName ?? featured.authorUsername ?? t("companion")}</span>{featured.rating !== null && <RatingDots value={featured.rating} size="sm" />}</figcaption>
      <blockquote className="line-clamp-3 whitespace-pre-wrap break-words text-sm">{featured.body}</blockquote>
    </figure>}
    {(canWrite || reviews.length > 0) && <div className="flex flex-wrap items-center gap-2">
      {canWrite && <Button variant="secondary" className="min-h-11" onClick={() => setWriting(true)}>{t("story.writeReview")}</Button>}
      {reviews.length > 0 && <button type="button" aria-expanded={showReviews} onClick={() => setShowReviews(v => !v)} className="min-h-11 px-1 text-sm underline underline-offset-4">{showReviews ? t("story.hideReviews") : t("story.reviews", { count: reviews.length })}</button>}
    </div>}
    {showReviews && <MomentReviews experience={e} moment={m} hideWriteAction />}
    {writing && <ReviewSheet moment={m} onClose={() => setWriting(false)} />}
  </article>;
}
```

- [ ] **Step 6: Implement the story** — `experience-story.tsx`:

```tsx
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
```

La posición del nodo: el `ol` tiene `border-l-2` (2 px) y `pl-6` (24 px); `-left-[33px]` centra un círculo de 16 px sobre la línea (24 + 1 + 8 = 33).

- [ ] **Step 7: Run tests**

Run: `npx vitest run src/components/experiences`
Expected: PASS. Si el test de «Reseñar» no encuentra la hoja, comprueba que `ReviewSheet` recibe `review` undefined y que su título es `reviews.sheetTitle` («Tu reseña de {name}»).

- [ ] **Step 8: Commit**

```bash
git add src/components/experiences/experience-story.tsx src/components/experiences/experience-story-moment.tsx src/components/experiences/experience-story.test.tsx src/components/experiences/moment-reviews.tsx messages/es.json
git commit -m "Tell the experience as a clean story of moments"
```

---

### Task 7: Componer el detalle

**Files:**
- Modify: `src/components/experiences/experience-detail.tsx`
- Test: `src/components/experiences/experience-companion-display.test.tsx` (debe seguir pasando sin cambios)

**Interfaces:**
- Consumes: todo lo anterior.

- [ ] **Step 1: Replace the body of `ExperienceDetail`** — conserva los imports de borrado (`deleteExperience`, `SheetShell`, `Field`, `Input`, `Button`, `ActionMenu`, `useId`, `useState`, `useTransition`, `useRouter`) y la hoja de borrado tal cual. Sustituye el resto de imports de piezas por:

```tsx
import { HOME_TWO_COL } from "@/lib/ui/layout";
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
```

y el `return` por:

```tsx
  return <PhotoViewerProvider photos={e.photos} title={e.title} moments={e.moments}><ParticipationProvider experience={e}>
    <div className={HOME_TWO_COL}>
      <div className="min-w-0 space-y-6">
        <ExperienceHero experience={e} actions={e.canEdit&&<ActionMenu label={t("experienceActions")} items={[{key:"edit",label:t("edit"),onSelect:()=>router.push(`/experiencia/${e.id}/editar`)},{key:"delete",label:t("delete"),danger:true,onSelect:()=>{setError(null);setDeleting(true);}}]}/>}/>
        <div className="flex flex-wrap items-center gap-3"><ExperiencePeople people={e.participants}/><span className="text-sm text-muted-foreground">{people.length ? t("with",{names:people.slice(0,3).join(", ")}) : t("personal")}</span></div>
        <ExperienceLivedAction experience={e}/>
        <ExperiencePhotoStrip experience={e}/>
        <ExperienceStory experience={e}/>
        <ExperienceGallery experience={e}/>
      </div>
      <aside className="min-w-0 space-y-4 lg:sticky lg:top-20 lg:self-start">
        <ExperienceParticipants experience={e}/>
        <ExperiencePublication experience={e}/>
        {e.viewerId&&e.viewerId!==e.creatorId&&e.interactionTargetId&&<ExperienceReport id={e.id}/>}
      </aside>
    </div>
    {deleting&&<SheetShell …/* bloque de borrado sin cambios */}
  </ParticipationProvider></PhotoViewerProvider>;
```

(El bloque `{deleting&&<SheetShell …>}` se copia literal del fichero actual.) Borra la variable `kind` si queda sin uso.

- [ ] **Step 2: Run the whole experiences suite and typecheck**

Run: `npx vitest run src/components/experiences src/components/social src/lib/experiences` y `npx tsc --noEmit -p .`
Expected: PASS y sin errores. `experience-companion-display.test.tsx` debe seguir dando «Con Alba, Carmen» (la fila de acompañantes conserva el texto).

- [ ] **Step 3: Lint**

Run: `npx eslint src/components/experiences`
Expected: sin errores.

- [ ] **Step 4: Commit**

```bash
git add src/components/experiences/experience-detail.tsx
git commit -m "Compose the experience detail from cover, strip, story and gallery"
```

---

### Task 8: e2e

**Files:**
- Create: `e2e/experiencias-detalle-visual.spec.ts`
- Modify: `e2e/experiencias-participacion.spec.ts:43-45`, `e2e/experiencias-resenas.spec.ts:74`, `e2e/experiencias-imagenes.spec.ts:34-35`

- [ ] **Step 1: Adapt existing specs**

`experiencias-participacion.spec.ts`, sustituye las líneas 43-45 por:

```ts
    await members[0].getByRole("button",{name:/^Tu participación/}).click();
    const participation=members[0].getByRole("dialog",{name:"Tu participación",exact:true});
    const attendance=participation.getByRole("radiogroup",{name:"Tu presencia en Museo de la escapada",exact:true});
    await chooseExperienceRadio(attendance.getByRole("radio",{name:"No fui",exact:true}));
    await participation.getByRole("button",{name:`Marcar ${EXPERIENCE_QA_PREFIX}Escapada compartida como mi momento`,exact:true}).click();
    await participation.press("Escape");
```

`experiencias-resenas.spec.ts`, antes de la línea 74 añade:

```ts
  await page.getByRole("button",{name:/^Tu participación/}).click();
```

y en la línea 74 cambia `page.getByRole("radiogroup"` por `page.getByRole("dialog",{name:"Tu participación",exact:true}).getByRole("radiogroup"`.

`experiencias-imagenes.spec.ts`, sustituye las líneas 34-35 por:

```ts
    await page.getByRole("button",{name:"Abrir foto completa",exact:true}).click();
    await page.getByRole("dialog",{name:`Fotos de ${EXPERIENCE_QA_PREFIX}Fotos con permiso`,exact:true}).getByRole("button",{name:"Opciones",exact:true}).click();
    const photoSheet=page.getByRole("dialog",{name:"Opciones de la foto",exact:true});
```

- [ ] **Step 2: Write the new spec** — `e2e/experiencias-detalle-visual.spec.ts`:

```ts
import {test,expect,type Page} from "@playwright/test";
import {clearExperienceFixtures,experienceActor,deleteExperienceActor,loginExperienceUser,EXPERIENCE_QA_PREFIX} from "./support/experience-fixtures";
test.use({actionTimeout:20_000});
const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/a9sAAAAASUVORK5CYII=","base64");
async function upload(page:Page) {
  const sheet=page.getByRole("dialog",{name:"Añadir foto",exact:true});
  await expect(async()=>{await page.getByRole("button",{name:"Añadir foto",exact:true}).click();await expect(sheet).toBeVisible({timeout:3_000});}).toPass({timeout:60_000});
  await sheet.getByLabel("Imagen",{exact:true}).setInputFiles({name:"recuerdo.png",mimeType:"image/png",buffer:png});
  await sheet.getByRole("button",{name:"Subir foto",exact:true}).click();
  await expect(sheet).not.toBeVisible();
}
async function addMoment(page:Page,name:string) {
  await page.getByRole("button",{name:"Añadir momento",exact:true}).click();
  const sheet=page.getByRole("dialog",{name:"Añadir momento",exact:true});
  await sheet.getByRole("textbox",{name:"Nombre del momento *",exact:true}).fill(name);
  await sheet.getByRole("button",{name:"Guardar momento",exact:true}).click();
  await expect(sheet).not.toBeVisible();
}
test("the detail leads with the cover, tells the trip as a story and opens photos in the viewer",async({page},testInfo)=>{
  test.setTimeout(240_000);
  const owner=await experienceActor("Viajera",true);
  const title=`${EXPERIENCE_QA_PREFIX}Escapada a Madrid`;
  try {
    await clearExperienceFixtures(owner.id);await loginExperienceUser(page,owner);
    await page.goto("/experiencias/nueva");await page.getByRole("textbox",{name:"Nombre *",exact:true}).fill(title);
    await page.getByRole("button",{name:"Guardar experiencia",exact:true}).click();await expect(page).toHaveURL(/\/experiencia\/[0-9a-f-]+$/);
    await addMoment(page,"Cena");await addMoment(page,"Museo");
    for(let i=0;i<3;i++) await upload(page);
    // Portada desde el visor → Opciones → Acciones de la foto.
    await page.getByRole("button",{name:"Abrir foto completa",exact:true}).first().click();
    const viewer=page.getByRole("dialog",{name:`Fotos de ${title}`,exact:true});
    await viewer.getByRole("button",{name:"Opciones",exact:true}).click();
    const options=page.getByRole("dialog",{name:"Opciones de la foto",exact:true});
    await options.getByRole("button",{name:"Acciones de la foto",exact:true}).click();
    await page.getByRole("menuitem",{name:"Usar como portada",exact:true}).click();
    await expect(options.getByText("Portada",{exact:true})).toBeVisible();
    await options.press("Escape");

    for(const viewport of [{width:390,height:844},{width:1280,height:900}]) {
      await page.setViewportSize(viewport);await page.reload();
      await expect(page.getByRole("heading",{level:1,name:title})).toBeVisible();
      // Tira → visor, teclado y Esc con vuelta del foco.
      const thumb=page.getByRole("button",{name:"Ver foto 2 de 3",exact:true}).first();
      await thumb.click();
      await expect(viewer.getByText("2 / 3",{exact:true})).toBeVisible();
      await page.keyboard.press("ArrowRight");await expect(viewer.getByText("3 / 3",{exact:true})).toBeVisible();
      await page.keyboard.press("Escape");await expect(viewer).not.toBeVisible();
      await expect(thumb).toBeFocused();
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
      const shot=testInfo.outputPath(`detalle-${viewport.width}.png`);await page.screenshot({path:shot,fullPage:true});await testInfo.attach(`Detalle ${viewport.width}px`,{path:shot,contentType:"image/png"});
    }
    // «Tu participación»: marcar «Fui» y verlo en el relato.
    await page.getByRole("button",{name:"Tu participación · 0 de 3 momentos",exact:true}).click();
    const participation=page.getByRole("dialog",{name:"Tu participación",exact:true});
    await participation.getByRole("radiogroup",{name:"Tu presencia en Cena",exact:true}).getByText("Fui",{exact:true}).click();
    await expect(page.getByRole("button",{name:"Tu participación · 1 de 3 momentos",exact:true})).toBeAttached();
    await participation.press("Escape");
    await expect(page.getByRole("button",{name:"Tu asistencia a Cena: Fui",exact:true})).toBeVisible();
    // Franja del título al bajar.
    await page.mouse.wheel(0,2000);
    await expect(page.getByRole("button",{name:`Volver al principio de ${title}`,exact:true})).toBeVisible();
  } finally {await clearExperienceFixtures(owner.id);await deleteExperienceActor(owner);}
});
```

- [ ] **Step 3: Build and serve production**

```powershell
fnm env | Out-String | Invoke-Expression; fnm use 22 | Out-Null; npx next build --webpack
```

Después, en segundo plano: `npx next start -p 3000`, y espera a que `curl -s -o /dev/null -w "%{http_code}" http://localhost:3000/login` devuelva 200.

- [ ] **Step 4: Run e2e**

Run: `npx playwright test e2e/experiencias-detalle-visual.spec.ts e2e/experiencias-imagenes.spec.ts e2e/experiencias-participacion.spec.ts e2e/experiencias-resenas.spec.ts e2e/experiencias-resenas-social.spec.ts e2e/experiencias-social.spec.ts e2e/experiencias-captura.spec.ts e2e/experiencias-feed-fotos.spec.ts --reporter=line --retries=0 --workers=1`
Expected: todos en verde. Mira las capturas `detalle-390.png` y `detalle-1280.png` en `test-results/`.

- [ ] **Step 5: Stop the server** (`Stop-Process` del PID que escucha en el 3000) y commit:

```bash
git add e2e/experiencias-detalle-visual.spec.ts e2e/experiencias-participacion.spec.ts e2e/experiencias-resenas.spec.ts e2e/experiencias-imagenes.spec.ts
git commit -m "Cover the photo-first experience detail end to end"
```

---

### Task 9: Docs y PR

**Files:**
- Modify: `docs/UI-GLOSARIO.md`, `docs/superpowers/specs/2026-11-30-experiencia-detalle-visual-design.md` (cabecera: «implementado»), `docs/requirements/decisiones.md` (entrada nueva al final)

- [ ] **Step 1: Glosario** — añade a la sección de Experiencias: **Tu participación** (hoja con «Fui» y «Mi momento» de cada momento; el relato solo marca «✓ Fui», «No fui» o «¿Fuiste?»), **Ver reseñas (N)** y **Opciones de la foto** (la gestión de una foto se abre desde el visor).
- [ ] **Step 2: decisiones.md** — entrada «2026-11-30 — Detalle de experiencia: fotos, relato y participación aparte»: por qué la participación sale del relato, por qué la lista de reseñas se monta al desplegar y por qué «Reseñar» sigue a la vista.
- [ ] **Step 3: Spec** — cambia la cabecera a `[Histórico · congelado 2026-11-30 · implementado en #1635]` y añade al final la sección «Ajustes al planificar» con las cinco viñetas de este plan.
- [ ] **Step 4: Commit y push**

```bash
git add docs
git commit -m "Document the photo-first experience detail"
git push
```

- [ ] **Step 5: Actualiza la descripción de la PR #1635** con un apartado «Detalle de experiencia» (qué cambia y la lista de e2e que pasan contra build).
