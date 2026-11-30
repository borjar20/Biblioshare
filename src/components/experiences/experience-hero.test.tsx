// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ExperienceDetail, ExperiencePhoto } from "@/lib/experiences/types";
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
const mount = (e: ExperienceDetail) => render(withIntl(<PhotoViewerProvider photos={e.photos} title={e.title} moments={e.moments}><ExperienceHero experience={e} /><ExperiencePhotoStrip experience={e} /></PhotoViewerProvider>));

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
  it("la tira excluye la portada: en móvil enseña cuatro y resume con +N, desde md seis", () => {
    const { container } = mount(withPhotos(7));
    const thumbs = within(container.querySelector("ul")!).getAllByRole("button", { name: /^Ver foto \d+ de 7$/ });
    expect(thumbs).toHaveLength(6);
    expect(thumbs[0].getAttribute("aria-label")).toBe("Ver foto 2 de 7");
    expect(thumbs.slice(4).every(b => b.closest("li")?.className.includes("hidden md:block"))).toBe(true);
    expect(container.querySelector("[data-strip-more='mobile']")?.textContent).toBe("+2");
    expect(container.querySelector("[data-strip-more='wide']")).toBeNull();
    fireEvent.click(thumbs[1]);
    expect(screen.getByText("3 / 7")).toBeTruthy();
  });
  it("con más de siete fotos la sexta miniatura resume el resto desde md", () => {
    const { container } = mount(withPhotos(10));
    expect(container.querySelector("[data-strip-more='mobile']")?.textContent).toBe("+5");
    expect(container.querySelector("[data-strip-more='wide']")?.textContent).toBe("+3");
  });
  it("con fotos pero sin portada deja la ilustración y el contador abre el visor", () => {
    const e = { ...withPhotos(2), coverPhotoId: null };
    mount(e);
    expect(screen.queryByRole("button", { name: "Ver fotos de Madrid" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "2 fotos" }));
    expect(screen.getByText("1 / 2")).toBeTruthy();
  });
  it("muestra la franja del título cuando la portada sale de pantalla", () => {
    mount(withPhotos(1));
    expect(screen.queryByRole("button", { name: "Volver al principio de Madrid" })).toBeNull();
    act(() => observe([{ isIntersecting: false }]));
    expect(screen.getByRole("button", { name: "Volver al principio de Madrid" })).toBeTruthy();
    act(() => observe([{ isIntersecting: true }]));
    expect(screen.queryByRole("button", { name: "Volver al principio de Madrid" })).toBeNull();
  });
  it("un título de 160 caracteres se pinta entero y fuera de la capa de imagen de altura fija", () => {
    const title = "T".repeat(160);
    const e = { ...withPhotos(1), title };
    mount(e);
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1.textContent).toBe(title);
    const imageLayer = document.querySelector("header > div > div");
    expect(imageLayer?.className).toContain("aspect-video");
    expect(imageLayer?.contains(h1)).toBe(false);
    expect(h1.closest("header")).toBeTruthy();
  });
  it("un título largo baja de tamaño en el mosaico de escritorio y se recorta a cuatro líneas", () => {
    mount({ ...withPhotos(1), title: "T".repeat(160) });
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1.className).toContain("lg:text-3xl");
    expect(h1.className).toContain("lg:line-clamp-4");
  });
  it("un título corto conserva el tamaño grande en el mosaico de escritorio", () => {
    mount(withPhotos(1));
    expect(screen.getByRole("heading", { level: 1, name: "Madrid" }).className).toContain("lg:text-5xl");
  });
  it("desde lg la cabecera se parte en portada y miniaturas sin repetir el título", () => {
    const { container } = mount(withPhotos(4));
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    const header = container.querySelector("header")!;
    expect(header.className).toContain("lg:grid-cols-[2fr_1fr]");
    expect(header.querySelectorAll("button[aria-label^='Ver foto ']")).toHaveLength(3);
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
});
