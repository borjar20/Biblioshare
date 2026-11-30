# Detalle de experiencia en escritorio — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que `/experiencia/[id]` en escritorio entre por un mosaico de fotos con el título encima, muestre una ficha de datos y reúna lo lateral en una tarjeta fija que nunca queda vacía.

**Architecture:** Una sola cabecera responsive (`ExperienceHero`) que desde `lg` se parte en portada + miniaturas (`ExperienceHeroTiles`, con la función pura `heroTiles`). Debajo, `ExperienceFacts` (desde `md`) en la columna principal y `ExperienceSideCard` en lugar del `<aside>` actual. Sin cambios de datos.

**Tech Stack:** Next.js 16 + React 19 (client components), Tailwind v4, next-intl, Vitest + Testing Library (jsdom), Playwright contra build de producción.

**Spec:** `docs/superpowers/specs/2026-11-30-experiencia-escritorio-design.md`

## Global Constraints

- Breakpoints: mosaico y tarjeta fija desde `lg` (1024 px); ficha desde `md` (768 px). Debajo de `md`, cabecera, tira y relato se ven como hoy.
- Alto de la cabecera desde `lg`: `lg:h-[440px]`. Portada `2fr`, miniaturas `1fr`, separación `gap-1.5`.
- Un solo `<h1>` en la página. Las miniaturas usan el nombre accesible `strip.open` («Ver foto N de M»).
- Miniaturas del mosaico: `hidden lg:block`/`lg:grid` y `loading="lazy"`; hover `motion-safe:group-hover:scale-[1.04]`, `duration-500 ease-out`.
- Tarjeta lateral desde `lg`: `lg:sticky lg:top-[calc(var(--topbar-h)+3.5rem)] lg:self-start lg:max-h-[calc(100svh-var(--topbar-h)-4.5rem)] lg:overflow-y-auto` (3.5rem deja sitio a la franja «Volver al principio», que es `fixed` bajo la barra).
- Copy en español, namespace `experiences`. Claves nuevas exactas: `facts.when` «Cuándo», `facts.where` «Dónde», `facts.photos` «Fotos», `facts.with` «Con», `facts.by` «De», `facts.memory` «Recuerdo», `facts.personal` «Personal», `hero.allPhotos` «Ver las {count} fotos», `side.label` «Sobre este recuerdo», `side.rating` «Nota del recuerdo».
- Node 22: en bash `export PATH="/c/Users/borja/AppData/Roaming/fnm/node-versions/v22.23.2/installation:$PATH"`. Tests: `npx vitest run src/components/experiences`. Tipos: `npx tsc --noEmit -p .`. Lint: `npx eslint src/components/experiences`.
- e2e solo contra build de producción (`npx next build --webpack`, luego `npx next start -p 3000`); `next dev` no sirve en este detalle (#1634). Un solo servidor en 3000; páralo al terminar.
- Commits en inglés, terminando en `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

---

### Task 1: Reparto de miniaturas del mosaico

**Files:**
- Create: `src/components/experiences/experience-hero-tiles.tsx`
- Create: `src/components/experiences/experience-hero-tiles.test.tsx`
- Modify: `messages/es.json` (`experiences.hero.allPhotos`)

**Interfaces:**
- Produces: `heroTiles(rest: string[]): { layout: "none" | "one" | "two" | "three" | "four"; ids: string[]; more: number }` y `ExperienceHeroTiles({ experience, rest }: { experience: ExperienceDetail; rest: string[] })`.

- [ ] **Step 1: Tests que fallan**

```tsx
// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ExperienceDetail, ExperiencePhoto } from "@/lib/experiences/types";
import { ExperienceHeroTiles, heroTiles } from "./experience-hero-tiles";
import { PhotoViewerProvider } from "./experience-photo-viewer";
import { detailFixture, withIntl } from "./test-helpers";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => "/experiencia/x" }));
vi.mock("next/image", () => ({ default: ({ src, alt, loading }: { src: string; alt: string; loading?: string }) => <span role="img" aria-label={alt} data-src={src} data-loading={loading} /> }));
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
});
afterEach(cleanup);
const photo = (id: string): ExperiencePhoto => ({ id, momentId: null, mimeType: "image/png", createdAt: "2026-10-04T10:00:00Z", shareWithProfile: true, authorId: null, authorName: null, canManage: false, isAuthor: false });
const withPhotos = (n: number): ExperienceDetail => ({ ...detailFixture({}), coverPhotoId: "p1", photos: Array.from({ length: n }, (_, i) => photo(`p${i + 1}`)) });
const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 2}`);

describe("heroTiles", () => {
  it("reparte hasta cuatro miniaturas y cuenta el resto", () => {
    expect(heroTiles([])).toEqual({ layout: "none", ids: [], more: 0 });
    expect(heroTiles(ids(1))).toEqual({ layout: "one", ids: ["p2"], more: 0 });
    expect(heroTiles(ids(2)).layout).toBe("two");
    expect(heroTiles(ids(3)).layout).toBe("three");
    expect(heroTiles(ids(4))).toEqual({ layout: "four", ids: ["p2", "p3", "p4", "p5"], more: 0 });
    expect(heroTiles(ids(6))).toEqual({ layout: "four", ids: ["p2", "p3", "p4", "p5"], more: 2 });
  });
});

describe("miniaturas de la cabecera", () => {
  const mount = (e: ExperienceDetail, rest: string[]) => render(withIntl(<PhotoViewerProvider photos={e.photos} title={e.title} moments={e.moments}><ExperienceHeroTiles experience={e} rest={rest} /></PhotoViewerProvider>));
  it("sin miniaturas no pinta nada", () => {
    const { container } = mount(withPhotos(1), []);
    expect(container.innerHTML).toBe("");
  });
  it("cada miniatura abre el visor en su foto y carga en diferido", () => {
    const { container } = mount(withPhotos(3), ids(2));
    const thumbs = screen.getAllByRole("button", { name: /^Ver foto \d de 3$/ });
    expect(thumbs.map(b => b.getAttribute("aria-label"))).toEqual(["Ver foto 2 de 3", "Ver foto 3 de 3"]);
    expect([...container.querySelectorAll("[data-loading]")].every(n => n.getAttribute("data-loading") === "lazy")).toBe(true);
    fireEvent.click(thumbs[1]);
    expect(screen.getByText("3 / 3")).toBeTruthy();
  });
  it("con más de cinco fotos la cuarta miniatura invita a verlas todas", () => {
    mount(withPhotos(7), ids(6));
    expect(screen.getByText("Ver las 7 fotos")).toBeTruthy();
  });
  it("con tres miniaturas la primera ocupa el ancho de la columna", () => {
    mount(withPhotos(4), ids(3));
    expect(screen.getByRole("button", { name: "Ver foto 2 de 4" }).className).toContain("col-span-2");
  });
});
```

- [ ] **Step 2: Comprueba que fallan** — `npx vitest run src/components/experiences/experience-hero-tiles.test.tsx` → FAIL (módulo inexistente).

- [ ] **Step 3: Implementa**

En `messages/es.json`, dentro de `experiences.hero`, añade `"allPhotos": "Ver las {count} fotos"`.

```tsx
"use client";
import Image from "next/image";
import { useTranslations } from "next-intl";
import type { ExperienceDetail } from "@/lib/experiences/types";
import { usePhotoViewer } from "./experience-photo-viewer";

const LAYOUTS = ["none", "one", "two", "three", "four"] as const;
export type HeroTileLayout = (typeof LAYOUTS)[number];
const MAX = 4;
/** Miniaturas que acompañan a la portada en escritorio: hasta cuatro y el número de las que no caben. */
export function heroTiles(rest: string[]): { layout: HeroTileLayout; ids: string[]; more: number } {
  const ids = rest.slice(0, MAX);
  return { layout: LAYOUTS[ids.length], ids, more: rest.length - ids.length };
}
const GRID: Record<Exclude<HeroTileLayout, "none">, string> = {
  one: "grid-rows-1", two: "grid-rows-2", three: "grid-cols-2 grid-rows-2", four: "grid-cols-2 grid-rows-2",
};
/** Columna derecha del mosaico de cabecera, solo desde `lg`. `rest` son las fotos sin la portada. */
export function ExperienceHeroTiles({ experience: e, rest }: { experience: ExperienceDetail; rest: string[] }) {
  const t = useTranslations("experiences"), viewer = usePhotoViewer();
  const { layout, ids, more } = heroTiles(rest);
  if (layout === "none") return null;
  return <div className={`hidden min-h-0 gap-1.5 lg:grid ${GRID[layout]}`}>
    {ids.map((id, i) => {
      const index = e.photos.findIndex(p => p.id === id) + 1;
      return <button key={id} type="button" aria-label={t("strip.open", { index, total: e.photos.length })}
        onClick={event => viewer?.open(id, event.currentTarget)}
        className={`group relative min-h-0 overflow-hidden bg-surface-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent ${layout === "three" && i === 0 ? "col-span-2" : ""}`}>
        <Image src={`/api/experience-photos/${id}`} alt="" fill unoptimized loading="lazy" sizes="(min-width:1024px) 320px, 1px"
          className="object-cover transition-transform duration-500 ease-out motion-safe:group-hover:scale-[1.04]" />
        {i === MAX - 1 && more > 0 && <span aria-hidden className="absolute inset-0 grid place-items-center bg-black/55 px-2 text-center text-sm font-semibold text-white">{t("hero.allPhotos", { count: e.photos.length })}</span>}
      </button>;
    })}
  </div>;
}
```

- [ ] **Step 4: Comprueba que pasan** — mismo comando → PASS.
- [ ] **Step 5: Commit** — `git add src/components/experiences/experience-hero-tiles.tsx src/components/experiences/experience-hero-tiles.test.tsx messages/es.json && git commit -m "Add the desktop hero tiles for the experience detail"`

---

### Task 2: Cabecera responsive con mosaico y título encima

**Files:**
- Modify: `src/components/experiences/experience-hero.tsx`
- Modify: `src/components/experiences/experience-photo-strip.tsx` (raíz `lg:hidden`)
- Modify: `src/components/experiences/experience-hero.test.tsx`

**Interfaces:**
- Consumes: `ExperienceHeroTiles` de Task 1.
- Produces: `ExperienceHero` con la misma firma (`{ experience, actions? }`).

Estructura nueva del `return` de `ExperienceHero` (conserva `ref`, `past`, la franja «Volver al principio», los chips de arriba, el veil y la lógica de `cover`/`first`):

```tsx
const rest = cover ? e.photos.filter(p => p.id !== cover).map(p => p.id) : e.photos.map(p => p.id);
const tiles = rest.length > 0;
return <>
  <header ref={ref} className={`relative -mx-4 overflow-hidden sm:mx-0 sm:rounded-card lg:grid lg:h-[440px] lg:gap-1.5 ${tiles ? "lg:grid-cols-[2fr_1fr]" : ""}`}>
    <div className="relative lg:min-h-0 lg:overflow-hidden">
      <div className="relative h-[min(60svh,125vw)] bg-surface-muted md:aspect-video md:h-auto lg:absolute lg:inset-0 lg:aspect-auto lg:h-full">
        {/* imagen o ilustración, veil y chips superiores: sin cambios */}
        <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-background to-transparent lg:h-2/3 lg:from-black/80" />
      </div>
      <div className="relative -mt-16 space-y-2 bg-background px-4 pb-4 sm:px-6 sm:pb-6 lg:pointer-events-none lg:absolute lg:inset-x-0 lg:bottom-0 lg:mt-0 lg:bg-transparent lg:px-8 lg:pb-7 lg:text-white">
        <div className="flex flex-wrap items-center gap-2 text-xs text-foreground-soft lg:text-white/85">
          {/* chip de tipo y estado: sin cambios */}
          <span aria-hidden className="md:hidden">·</span><span className="md:hidden"><ExperienceDate startsOn={e.startsOn} endsOn={e.endsOn} /></span>
        </div>
        <h1 className="break-words font-serif text-3xl font-semibold leading-tight lg:text-5xl lg:drop-shadow-[0_2px_12px_rgba(0,0,0,.45)]">{e.title}</h1>
        {e.shape === "single" && e.moments[0]?.placeLabel && <p className="text-sm text-foreground-soft md:hidden">{e.moments[0].placeLabel}</p>}
        <div className="lg:hidden"><ExperienceRating rating={e.rating} size="md" /></div>
      </div>
    </div>
    {tiles && <ExperienceHeroTiles experience={e} rest={rest} />}
  </header>
  {/* franja «Volver al principio»: sin cambios */}
</>;
```

El chip de tipo lleva hoy `bg-background/60`; añade `lg:border-white/30 lg:bg-black/35` para que se lea sobre la foto.

En `experience-photo-strip.tsx`, el `<ul>` raíz pasa a `className="grid grid-cols-4 gap-1.5 md:grid-cols-6 lg:hidden"`.

- [ ] **Step 1: Tests que fallan** — añade a `experience-hero.test.tsx`:

```tsx
it("desde lg la cabecera se parte en portada y miniaturas sin repetir el título", () => {
  const { container } = mount(withPhotos(4));
  expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  const header = container.querySelector("header")!;
  expect(header.className).toContain("lg:grid-cols-[2fr_1fr]");
  expect(header.querySelectorAll("button[aria-label^='Ver foto']")).toHaveLength(3);
});
it("solo con portada la cabecera no reserva columna de miniaturas", () => {
  const { container } = mount(withPhotos(1));
  expect(container.querySelector("header")!.className).not.toContain("lg:grid-cols-[2fr_1fr]");
});
it("la fecha y el lugar de la cabecera se esconden desde md, donde los dice la ficha", () => {
  const base = withPhotos(1);
  mount({ ...base, moments: [{ ...base.moments[0], placeLabel: "Vistalegre" }] });
  expect(screen.getByText("Vistalegre").className).toContain("md:hidden");
});
it("la tira se oculta desde lg", () => {
  const { container } = mount(withPhotos(3));
  expect(container.querySelector("ul")!.className).toContain("lg:hidden");
});
```

- [ ] **Step 2: Comprueba que fallan** — `npx vitest run src/components/experiences/experience-hero.test.tsx` → FAIL en los cuatro nuevos.
- [ ] **Step 3: Implementa** lo descrito arriba.
- [ ] **Step 4: Comprueba que pasan** todos los de `experience-hero.test.tsx`, y `npx tsc --noEmit -p .` y `npx eslint src/components/experiences` limpios.
- [ ] **Step 5: Commit** — `git commit -am "Turn the experience hero into a photo mosaic on desktop"`

---

### Task 3: Ficha de datos y autoría compartida

**Files:**
- Create: `src/components/experiences/experience-facts.tsx`
- Create: `src/components/experiences/experience-facts.test.tsx`
- Modify: `src/components/experiences/experience-detail.tsx` (usa `ExperienceAuthor`; la línea «Con…/Recuerdo de…» pasa a `md:hidden`; monta `<ExperienceFacts>` como primer hijo de la columna principal)
- Modify: `messages/es.json` (`experiences.facts.*`)

**Interfaces:**
- Produces: `ExperienceFacts({ experience })` y `ExperienceAuthor({ author }: { author: NonNullable<ExperienceDetail["author"]> })`, el enlace «Recuerdo de {nombre}» que hoy está en línea en `experience-detail.tsx` (muévelo tal cual).

```tsx
"use client";
import Image from "next/image";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { ExperienceDetail } from "@/lib/experiences/types";
import { ExperiencePeople } from "./experience-artwork";
import { getExperienceCompanionNames } from "./experience-companion-names";
import { ExperienceDate } from "./experience-date";
import { usePhotoViewer } from "./experience-photo-viewer";

type Author = NonNullable<ExperienceDetail["author"]>;
/** «Recuerdo de {nombre}» con avatar y enlace al perfil: lo ve quien no es del grupo. */
export function ExperienceAuthor({ author }: { author: Author }) {
  /* el <Link> que hoy está en experience-detail.tsx, sin cambios */
}

const cell = "flex min-w-0 flex-col gap-1 rounded-card border border-border bg-surface px-4 py-3";
const label = "text-xs text-muted-foreground";
const value = "min-w-0 truncate font-serif text-lg font-semibold";
/** Ficha bajo la cabecera desde `md`: cuándo, dónde, fotos y con quién. Omite lo que no hay. */
export function ExperienceFacts({ experience: e }: { experience: ExperienceDetail }) {
  const t = useTranslations("experiences"), viewer = usePhotoViewer();
  const single = e.shape === "single", place = single ? e.moments[0]?.placeLabel ?? null : null;
  const cover = e.coverPhotoId && e.photos.some(p => p.id === e.coverPhotoId) ? e.coverPhotoId : null;
  const first = cover ?? e.photos[0]?.id ?? null;
  const people = getExperienceCompanionNames(e.participants, e.viewerId, t("companion"));
  return <dl className="hidden gap-3 md:grid md:grid-cols-[repeat(auto-fit,minmax(10rem,1fr))]">
    {(e.startsOn || e.endsOn) && <div className={cell}><dt className={label}>{t("facts.when")}</dt><dd className={value}><ExperienceDate startsOn={e.startsOn} endsOn={e.endsOn} /></dd></div>}
    {(!single || place) && <div className={cell}><dt className={label}>{t("facts.where")}</dt><dd className={value}>{single ? place : t("momentCount", { count: e.moments.length })}</dd></div>}
    {first && <div className={cell}><dt className={label}>{t("facts.photos")}</dt><dd className={value}><button type="button" className="underline decoration-border underline-offset-4 hover:decoration-current" onClick={event => viewer?.open(first, event.currentTarget)}>{t("hero.photoCount", { count: e.photos.length })}</button></dd></div>}
    <div className={cell}>
      <dt className={label}>{t(e.author ? "facts.by" : people.length ? "facts.with" : "facts.memory")}</dt>
      <dd className="min-w-0 text-sm">{e.author ? <ExperienceAuthor author={e.author} />
        : people.length ? <span className="flex items-center gap-2"><ExperiencePeople people={e.participants} /><span className="truncate font-serif text-lg font-semibold">{people.slice(0, 3).join(", ")}</span></span>
        : <span className={value}>{t("facts.personal")}</span>}</dd>
    </div>
  </dl>;
}
```

En `messages/es.json`, dentro de `experiences`: `"facts": { "when": "Cuándo", "where": "Dónde", "photos": "Fotos", "with": "Con", "by": "De", "memory": "Recuerdo", "personal": "Personal" }`.

- [ ] **Step 1: Tests que fallan** (`experience-facts.test.tsx`, con los mismos mocks de `next/navigation`, `next/image` y `showModal` que Task 1):

```tsx
const mount = (e: ExperienceDetail) => render(withIntl(<PhotoViewerProvider photos={e.photos} title={e.title} moments={e.moments}><ExperienceFacts experience={e} /></PhotoViewerProvider>));
it("omite cuándo, dónde y fotos si no hay dato y dice «Personal» sin acompañantes", () => {
  mount(detailFixture({}));
  expect(screen.queryByText("Cuándo")).toBeNull();
  expect(screen.queryByText("Dónde")).toBeNull();
  expect(screen.queryByText("Fotos")).toBeNull();
  expect(screen.getByText("Recuerdo")).toBeTruthy();
  expect(screen.getByText("Personal")).toBeTruthy();
});
it("un viaje dice cuántos momentos tiene y la casilla de fotos abre el visor", () => {
  const e = { ...detailFixture({ moments: 3 }), shape: "trip" as const, startsOn: "2026-11-25", photos: [photo("a"), photo("b")] };
  mount(e);
  expect(screen.getByText("3 momentos")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "2 fotos" }));
  expect(screen.getByText("1 / 2")).toBeTruthy();
});
it("fuera del grupo nombra a la autora con enlace a su perfil", () => {
  mount({ ...detailFixture({}), canContribute: false, author: { username: "alba", displayName: "Alba", avatarUrl: null } });
  expect(screen.getByText("De")).toBeTruthy();
  expect(screen.getByRole("link", { name: /Recuerdo de Alba/ }).getAttribute("href")).toBe("/u/alba");
});
it("solo se ve desde md", () => {
  const { container } = mount(detailFixture({}));
  expect(container.querySelector("dl")!.className).toContain("hidden");
  expect(container.querySelector("dl")!.className).toContain("md:grid");
});
```

- [ ] **Step 2: Comprueba que fallan.**
- [ ] **Step 3: Implementa** el componente, las claves y el cambio en `experience-detail.tsx` (la línea móvil queda envuelta en `<div className="md:hidden">…</div>` y usa `ExperienceAuthor`).
- [ ] **Step 4:** `npx vitest run src/components/experiences` en verde (incluye `experience-companion-display.test.tsx`, que busca el enlace «Recuerdo de Alba»: ahora hay dos en el DOM, móvil y ficha; ajusta ese test a `getAllByRole(...)[0]` si falla), más tsc y eslint.
- [ ] **Step 5: Commit** — `git commit -am "Add the facts row under the experience header"`

---

### Task 4: Tarjeta lateral y nueva composición del detalle

**Files:**
- Create: `src/components/experiences/experience-side-card.tsx`
- Create: `src/components/experiences/experience-side-card.test.tsx`
- Modify: `src/components/experiences/experience-participants.tsx` (prop `embedded?: boolean`)
- Modify: `src/components/experiences/experience-story.tsx` (quita `ParticipationButton` y su import)
- Modify: `src/components/experiences/experience-detail.tsx`
- Modify: `src/components/experiences/experience-story.test.tsx` (los casos que pulsan «Tu participación» pasan a `experience-side-card.test.tsx`)
- Modify: `messages/es.json` (`experiences.side.label`, `experiences.side.rating`)

**Interfaces:**
- Consumes: `ExperienceParticipants`, `ExperiencePublication`, `ExperienceLivedAction`, `ExperienceReport`, `ParticipationButton`, `ExperienceRating`.
- Produces: `ExperienceSideCard({ experience })`.

`ExperienceParticipants`: con `embedded` la `<section>` raíz usa `space-y-4` (sin `rounded-2xl border border-border bg-surface p-5`) y el `<h2>` usa `font-serif text-base font-semibold`. La regla de no pintar nada (`!e.participants.length && !e.canEdit`) no cambia.

```tsx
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
    {e.rating && e.rating.count > 0 && <section className="hidden space-y-1 lg:block">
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
```

`ExperienceDetail` (`experience-detail.tsx`) queda:

```tsx
<PhotoViewerProvider …><ParticipationProvider experience={e}>
  <div className="space-y-6">
    <ExperienceHero experience={e} actions={…sin cambios…} />
    <div className={HOME_TWO_COL}>
      <div className="min-w-0 space-y-6">
        <ExperienceFacts experience={e} />
        <div className="md:hidden">{/* ExperienceAuthor o la línea «Con…/Recuerdo personal», como en Task 3 */}</div>
        <ExperiencePhotoStrip experience={e} />
        <ExperienceStory experience={e} />
        <ExperienceGallery experience={e} />
      </div>
      <ExperienceSideCard experience={e} />
    </div>
  </div>
  {/* hoja de borrar: sin cambios */}
</ParticipationProvider></PhotoViewerProvider>
```

Quita de `experience-detail.tsx` los imports que dejan de usarse (`ExperienceParticipants`, `ExperiencePublication`, `ExperienceReport`, `ExperienceLivedAction`).

- [ ] **Step 1: Tests que fallan** (`experience-side-card.test.tsx`; mocks de `next/navigation`, `next/image`, `@/lib/experiences/participant-actions`, `@/lib/experiences/actions`, `@/lib/experiences/report-actions`, `@/lib/experiences/publish-actions` y `@/components/saga/sheet-shell` como en `experience-story.test.tsx`; monta dentro de `ParticipationProvider` y `PhotoViewerProvider`):

```tsx
it("al grupo le ofrece «Tu participación» y abre la hoja", () => {
  mount(detailFixture({}));
  fireEvent.click(screen.getByRole("button", { name: /^Tu participación/ }));
  expect(screen.getByRole("dialog", { name: "Tu participación" })).toBeTruthy();
});
it("enseña la nota solo si la hay, y solo desde lg", () => {
  const { rerender } = mount({ ...detailFixture({}), rating: null });
  expect(screen.queryByText("Nota del recuerdo")).toBeNull();
  rerender(wrap({ ...detailFixture({}), rating: { avg: 8.5, count: 2 } }));
  expect(screen.getByText("Nota del recuerdo").closest("section")!.className).toContain("hidden lg:block");
});
it("desde fuera, sin acompañantes visibles, deja solo «Reportar experiencia»", () => {
  mount({ ...detailFixture({}), viewerId: "visitante", canEdit: false, canContribute: false, participants: [], interactionTargetId: "target" });
  expect(screen.queryByRole("heading", { name: "Acompañantes" })).toBeNull();
  expect(screen.queryByRole("button", { name: /^Tu participación/ })).toBeNull();
  expect(screen.getByRole("button", { name: "Reportar experiencia" })).toBeTruthy();
});
it("es una sola caja con nombre y fija desde lg", () => {
  mount(detailFixture({}));
  const aside = screen.getByRole("complementary", { name: "Sobre este recuerdo" });
  expect(aside.className).toContain("lg:sticky");
});
```

(`mount`/`wrap`: `wrap = (e) => withIntl(<PhotoViewerProvider …><ParticipationProvider experience={e}><ExperienceSideCard experience={e} /></ParticipationProvider></PhotoViewerProvider>)`, `mount = (e) => render(wrap(e))`.)

- [ ] **Step 2: Comprueba que fallan.**
- [ ] **Step 3: Implementa** la tarjeta, `embedded`, el cambio de `experience-story.tsx`, la composición del detalle y las claves `side.*`. Mueve a este fichero los casos de `experience-story.test.tsx` que pulsan el botón «Tu participación» (el de la marca de asistencia de cada momento se queda: sigue en el relato).
- [ ] **Step 4:** `npx vitest run src/components/experiences src/components/social`, tsc y eslint en verde.
- [ ] **Step 5: Commit** — `git commit -am "Gather the experience sidebar into one sticky side card"`

---

### Task 5: e2e de escritorio, documentación y cierre

**Files:**
- Modify: `e2e/experiencias-detalle-visual.spec.ts`
- Modify: `e2e/experiencias-feed-fotos.spec.ts` (solo si algún selector deja de valer)
- Modify: `docs/UI-GLOSARIO.md` (párrafo «Detalle de la experiencia (2026-11-30)»)
- Modify: `docs/superpowers/specs/2026-11-30-experiencia-escritorio-design.md` (sección «Ajustes durante la implementación» si algo cambió)

- [ ] **Step 1:** En `experiencias-detalle-visual.spec.ts`, en la pasada a 1440 px (el bucle de `viewport`), comprueba:
  - un solo `h1` y que el `h1` queda dentro de la portada: `expect(await page.getByRole("heading",{level:1}).evaluate(h=>h.closest("header")!.getBoundingClientRect().bottom - h.getBoundingClientRect().bottom)).toBeLessThan(60)`;
  - la miniatura «Ver foto 2 de 3» es visible (`.first()` ya apunta al mosaico, que va antes que la tira en el DOM) y la tira está oculta: `await expect(page.locator("ul").filter({has:page.getByRole("button",{name:/^Ver foto/})})).toBeHidden()`;
  - la ficha muestra «Dónde» y «3 momentos»;
  - tras `page.mouse.wheel(0,1500)`, la tarjeta `getByRole("complementary",{name:"Sobre este recuerdo"})` sigue en el viewport (`toBeInViewport()`);
  - captura a 1440 px.
  - A 390 px: ninguna petición a `/api/experience-photos/` aparte de la portada y las de la tira. Registra con `page.on("request")` antes del `reload` y compara contra los ids esperados.
- [ ] **Step 2:** Build de producción y ejecuta `npx playwright test e2e/experiencias-detalle-visual.spec.ts e2e/experiencias-feed-fotos.spec.ts --reporter=line` → 2 passed. Para el servidor de 3000 al terminar.
- [ ] **Step 3:** Glosario: describe la cabecera en mosaico desde escritorio, la ficha (Cuándo, Dónde, Fotos, Con/De/Recuerdo) y la tarjeta «Sobre este recuerdo».
- [ ] **Step 4: Commit** — `git commit -am "Cover the desktop experience detail in e2e and docs"`
