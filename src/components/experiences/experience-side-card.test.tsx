// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ExperienceDetail } from "@/lib/experiences/types";
import { ExperienceSideCard } from "./experience-side-card";
import { ParticipationProvider } from "./experience-participation";
import { PhotoViewerProvider } from "./experience-photo-viewer";
import { detailFixture, withIntl } from "./test-helpers";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => "/experiencia/x" }));
vi.mock("next/image", () => ({ default: ({ src, alt }: { src: string; alt: string }) => <span role="img" aria-label={alt} data-src={src} /> }));
vi.mock("@/lib/experiences/participant-actions", () => ({ setMomentAttendance: vi.fn(), setGuestAttendance: vi.fn(), setFavorite: vi.fn(), addGuest: vi.fn(), findExperienceAccount: vi.fn(), inviteParticipant: vi.fn(), removeParticipant: vi.fn() }));
vi.mock("@/lib/experiences/report-actions", () => ({ reportReview: vi.fn(), reportExperience: vi.fn() }));
vi.mock("@/lib/experiences/publish-actions", () => ({ publishExperience: vi.fn(), unpublishExperience: vi.fn() }));
vi.mock("@/lib/experiences/photo-actions", () => ({ setPhotoSharing: vi.fn() }));
vi.mock("@/lib/experiences/actions", () => ({ saveMoment: vi.fn(), removeMoment: vi.fn(), reorderMoments: vi.fn(), createExperience: vi.fn(), updateExperience: vi.fn() }));
vi.mock("@/components/saga/sheet-shell", () => ({ SheetShell: ({ title, children }: { title: string; children: React.ReactNode }) => <div role="dialog" aria-label={title}>{children}</div> }));
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
});
afterEach(cleanup);
const wrap = (e: ExperienceDetail) => withIntl(<PhotoViewerProvider photos={e.photos} title={e.title} moments={e.moments}><ParticipationProvider experience={e}><ExperienceSideCard experience={e} /></ParticipationProvider></PhotoViewerProvider>);
const mount = (e: ExperienceDetail) => render(wrap(e));

describe("tarjeta lateral", () => {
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
  it("a un anónimo con acompañantes no le deja un contenedor de acciones con contenido", () => {
    const { container } = mount({ ...detailFixture({}), viewerId: null, canEdit: false, canContribute: false, interactionTargetId: null });
    const aside = screen.getByRole("complementary", { name: "Sobre este recuerdo" });
    expect(screen.getByRole("heading", { name: "Acompañantes" })).toBeTruthy();
    for (const name of [/^Tu participación/, "Lo vivimos", "Compartir el recuerdo", "Reportar experiencia"]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
    expect(within(aside).queryAllByRole("button")).toHaveLength(0);
    expect(container.querySelector("aside")).toBe(aside);
  });
  it("«Tu participación» y «Lo vivimos» van solo desde lg: bajo lg viven en la columna principal", () => {
    mount(detailFixture({ state: "planned" }));
    for (const name of [/^Tu participación/, "Lo vivimos"]) {
      const wrapper = screen.getByRole("button", { name }).parentElement!;
      expect(wrapper.className).toContain("hidden lg:block");
    }
  });
  it("si bajo lg solo quedarían acciones ocultas, el bloque de acciones existe solo desde lg", () => {
    // Participa sin ser el creador y sin reporte: «Tu participación» es lo único del bloque y solo se ve desde lg.
    mount({ ...detailFixture({ canEdit: false }), interactionTargetId: null });
    expect(screen.queryByRole("button", { name: "Compartir el recuerdo" })).toBeNull();
    const actions = screen.getByRole("button", { name: /^Tu participación/, hidden: true }).parentElement!.parentElement!;
    expect(actions.className).toContain("hidden lg:flex");
  });
  it("con acciones visibles bajo lg, el bloque de acciones se pinta siempre", () => {
    mount(detailFixture({}));
    const actions = screen.getByRole("button", { name: /^Tu participación/ }).parentElement!.parentElement!;
    expect(actions.className).not.toContain("hidden");
  });
  it("sin nada que enseñar no pinta caja", () => {
    const { container } = mount({ ...detailFixture({}), viewerId: null, canEdit: false, canContribute: false, participants: [], interactionTargetId: null, rating: null });
    expect(container.innerHTML).toBe("");
  });
  it("con solo la nota, la caja existe únicamente desde lg", () => {
    mount({ ...detailFixture({}), viewerId: null, canEdit: false, canContribute: false, participants: [], interactionTargetId: null, rating: { avg: 8.5, count: 2 } });
    const aside = screen.getByRole("complementary", { name: "Sobre este recuerdo", hidden: true });
    expect(aside.className).toContain("hidden");
    expect(aside.className).toContain("lg:flex");
  });
  it("es una sola caja con nombre y fija desde lg", () => {
    mount(detailFixture({}));
    const aside = screen.getByRole("complementary", { name: "Sobre este recuerdo" });
    expect(aside.className).toContain("lg:sticky");
  });
});
