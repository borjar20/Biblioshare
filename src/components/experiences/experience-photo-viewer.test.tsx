// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ExperiencePhoto } from "@/lib/experiences/types";
import { PhotoViewerProvider, usePhotoViewer } from "./experience-photo-viewer";
import { withIntl } from "./test-helpers";

vi.mock("next/image", () => ({ default: ({ src, alt }: { src: string; alt: string }) => <span role="img" aria-label={alt} data-src={src} /> }));
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
  HTMLElement.prototype.setPointerCapture = () => {};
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
  it("Esc cierra y devuelve el foco al origen", async () => {
    view();
    const origin = screen.getByRole("button", { name: "abrir b" });
    fireEvent.click(origin);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(origin));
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

  const track = () => document.querySelector<HTMLElement>(".snap-x")!;
  const drag = (to: { x: number; y: number }, id = 1) => {
    const t = track();
    fireEvent.pointerDown(t, { pointerId: id, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(t, { pointerId: id, clientX: to.x, clientY: to.y });
    fireEvent.pointerUp(t, { pointerId: id, clientX: to.x, clientY: to.y });
  };
  const openB = () => { view(); fireEvent.click(screen.getByRole("button", { name: "abrir b" })); };

  it("arrastrar hacia abajo más de un tercio de la pantalla cierra", () => {
    openB();
    drag({ x: 100, y: 100 + window.innerHeight / 3 + 50 });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("un arrastre corto vuelve a su sitio sin cerrar", () => {
    openB();
    drag({ x: 100, y: 160 });
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(track().style.transform).toBe("");
  });
  it("un gesto que empieza horizontal nunca cierra", () => {
    openB();
    const t = track();
    fireEvent.pointerDown(t, { pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(t, { pointerId: 1, clientX: 200, clientY: 105 });
    fireEvent.pointerMove(t, { pointerId: 1, clientX: 200, clientY: 900 });
    fireEvent.pointerUp(t, { pointerId: 1, clientX: 200, clientY: 900 });
    expect(screen.getByRole("dialog")).toBeTruthy();
  });
  it("ignora otros punteros mientras hay un gesto en curso", () => {
    openB();
    const t = track();
    fireEvent.pointerDown(t, { pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(t, { pointerId: 2, clientX: 100, clientY: 900 });
    fireEvent.pointerUp(t, { pointerId: 2, clientX: 100, clientY: 900 });
    expect(screen.getByRole("dialog")).toBeTruthy();
  });
  it("perder la captura del puntero cancela el arrastre", () => {
    openB();
    const t = track();
    fireEvent.pointerDown(t, { pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(t, { pointerId: 1, clientX: 100, clientY: 200 });
    expect(t.style.transform).toContain("translateY");
    fireEvent.lostPointerCapture(t, { pointerId: 1 });
    expect(t.style.transform).toBe("");
  });
  it("el botón Cerrar cierra", () => {
    openB();
    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("anterior y siguiente se desactivan en los extremos y mueven el contador", () => {
    openB();
    const prev = screen.getByRole("button", { name: "Foto anterior" }) as HTMLButtonElement;
    const next = screen.getByRole("button", { name: "Foto siguiente" }) as HTMLButtonElement;
    expect(prev.disabled).toBe(false);
    fireEvent.click(prev);
    expect(screen.getByText("1 / 3")).toBeTruthy();
    expect(prev.disabled).toBe(true);
    fireEvent.click(next); fireEvent.click(next);
    expect(screen.getByText("3 / 3")).toBeTruthy();
    expect(next.disabled).toBe(true);
  });
  it("al llegar a un extremo con el botón enfocado, el foco sigue en el diálogo y las flechas funcionan", () => {
    openB();
    const next = screen.getByRole("button", { name: "Foto siguiente" }) as HTMLButtonElement;
    next.focus();
    fireEvent.click(next);
    expect(screen.getByText("3 / 3")).toBeTruthy();
    expect(next.disabled).toBe(true);
    const dialog = screen.getByRole("dialog");
    expect(dialog.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(document.activeElement as Element, { key: "ArrowLeft" });
    expect(screen.getByText("2 / 3")).toBeTruthy();
  });
  it("el evento cancel del diálogo cierra", () => {
    openB();
    fireEvent(screen.getByRole("dialog"), new Event("cancel", { cancelable: true }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("si las fotos se reducen con el visor abierto, el contador se ajusta", () => {
    const ui = (list: ExperiencePhoto[]) => withIntl(<PhotoViewerProvider photos={list} title="Madrid" moments={[]}><Opener id="c" /></PhotoViewerProvider>);
    const { rerender } = render(ui(photos));
    fireEvent.click(screen.getByRole("button", { name: "abrir c" }));
    expect(screen.getByText("3 / 3")).toBeTruthy();
    rerender(ui(photos.slice(0, 2)));
    expect(screen.getByText("2 / 2")).toBeTruthy();
    rerender(ui([]));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});