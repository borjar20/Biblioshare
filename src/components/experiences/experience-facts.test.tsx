// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ExperienceDetail, ExperiencePhoto } from "@/lib/experiences/types";
import { ExperienceFacts } from "./experience-facts";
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

const mount = (e: ExperienceDetail) => render(withIntl(<PhotoViewerProvider photos={e.photos} title={e.title} moments={e.moments}><ExperienceFacts experience={e} /></PhotoViewerProvider>));
describe("ficha de datos", () => {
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
    // La etiqueta «De» ya dice la relación: en la casilla solo va el nombre.
    expect(screen.getByRole("link", { name: "Alba" }).getAttribute("href")).toBe("/u/alba");
    expect(screen.queryByText(/Recuerdo de/)).toBeNull();
  });
  it("los valores parten línea en vez de cortarse con puntos suspensivos", () => {
    const base = detailFixture({});
    const { container } = mount({ ...base, moments: [{ ...base.moments[0], placeLabel: "Palacio de Vistalegre, Madrid" }], canContribute: false,
      author: { username: "flufli", displayName: "Flufli de los Recuerdos", avatarUrl: null } });
    expect(screen.getByText("Palacio de Vistalegre, Madrid")).toBeTruthy();
    expect(container.querySelectorAll("dd .truncate, dd.truncate")).toHaveLength(0);
  });
  it("solo se ve desde md", () => {
    const { container } = mount(detailFixture({}));
    expect(container.querySelector("dl")!.className).toContain("hidden");
    expect(container.querySelector("dl")!.className).toContain("md:grid");
  });
});
