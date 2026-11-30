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
