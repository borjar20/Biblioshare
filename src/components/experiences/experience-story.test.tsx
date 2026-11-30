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
vi.mock("@/lib/experiences/report-actions", () => ({ reportReview: vi.fn(), reportExperience: vi.fn() }));
vi.mock("@/lib/experiences/actions", () => ({ saveMoment: vi.fn(), removeMoment: vi.fn(), reorderMoments: vi.fn(), createExperience: vi.fn(), updateExperience: vi.fn() }));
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
  it("un recuerdo de un momento no repite el título, la fecha ni el lugar de la portada", () => {
    const base = detailFixture({});
    const e = { ...base, moments: [{ ...base.moments[0], title: base.title, placeLabel: "Palacio de Vistalegre" }] };
    mount(e);
    expect(screen.getByRole("heading", { level: 3, name: "Madrid" }).className).toContain("sr-only");
    expect(screen.queryByText(/Palacio de Vistalegre/)).toBeNull();
  });
  it("un recuerdo de un momento con el título de la portada junta la asistencia y «Editar momento» en una fila", () => {
    const base = detailFixture({ ownAttendance: "attended" });
    mount({ ...base, moments: [{ ...base.moments[0], title: base.title }] });
    const chip = screen.getByRole("button", { name: "Tu asistencia a Madrid: Fui" });
    const edit = screen.getByRole("button", { name: "Editar momento" });
    const row = chip.parentElement!;
    expect(row.contains(edit)).toBe(true);
    expect(row.contains(screen.getByRole("heading", { level: 3, name: "Madrid" }))).toBe(true);
    expect(chip.className).not.toContain("ml-auto");
    expect(edit.closest(".ml-auto")?.parentElement).toBe(row);
    expect(chip.compareDocumentPosition(edit) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
  it("«Tu participación» cierra el relato bajo lg y se oculta desde lg (vive en la tarjeta)", () => {
    mount(detailFixture({}));
    const wrapper = screen.getByRole("button", { name: /^Tu participación/ }).parentElement!;
    expect(wrapper.className).toContain("lg:hidden");
  });
  it("fuera del grupo, un recuerdo de un momento sin fotos, nota ni reseñas no pinta «El recuerdo»", () => {
    mount({ ...detailFixture({}), canContribute: false, canEdit: false, participants: [] });
    expect(screen.queryByRole("heading", { level: 2, name: "El recuerdo" })).toBeNull();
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
  it("en una experiencia aún no vivida la marca sin confirmar dice «Por confirmar»", () => {
    mount({ ...detailFixture({ state: "planned" }) });
    expect(screen.getByRole("button", { name: "Tu asistencia a Museo: Por confirmar" })).toBeTruthy();
    expect(screen.queryByText("¿Fuiste?")).toBeNull();
  });
  it("el indicador de «Mi momento» queda fuera del título del momento", () => {
    const e = detailFixture({});
    mount({ ...e, favorites: [{ userId: e.viewerId, momentId: e.moments[0].id }] as typeof e.favorites });
    expect(screen.getByRole("heading", { level: 3, name: "Museo" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "Mi momento" })).toBeTruthy();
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
