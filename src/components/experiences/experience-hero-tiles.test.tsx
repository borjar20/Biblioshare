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
    expect(screen.getByRole("button", { name: "Ver las 7 fotos" })).toBeTruthy();
  });
  it("con tres miniaturas la primera ocupa el ancho de la columna", () => {
    mount(withPhotos(4), ids(3));
    expect(screen.getByRole("button", { name: "Ver foto 2 de 4" }).className).toContain("col-span-2");
  });
});
