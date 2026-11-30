// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ParticipationButton, ParticipationProvider, useParticipation } from "./experience-participation";
import { detailFixture, withIntl } from "./test-helpers";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: h.refresh, push: vi.fn() }), usePathname: () => "/experiencia/x" }));
const h = vi.hoisted(() => ({ identity: vi.fn(), refresh: vi.fn() }));
vi.mock("@/lib/experiences/participant-actions", () => ({ setMomentAttendance: vi.fn(), setGuestAttendance: vi.fn(), setFavorite: vi.fn(), setShareIdentity: h.identity }));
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
  it("la hoja agrupa la identidad y la guarda con setShareIdentity", async () => {
    h.identity.mockResolvedValue({ ok: true, data: {} });
    const e = detailFixture({ moments: 2 });
    render(withIntl(<ParticipationProvider experience={e}><ParticipationButton experience={e} /></ParticipationProvider>));
    fireEvent.click(screen.getByRole("button", { name: /Tu participación/ }));
    const sheet = screen.getByRole("dialog", { name: "Tu participación" });
    expect(within(sheet).getByRole("heading", { name: "Tu identidad" })).toBeTruthy();
    const box = within(sheet).getByRole("checkbox", { name: "Mostrar mi participación en el perfil" }) as HTMLInputElement;
    expect(box.checked).toBe(true);
    fireEvent.click(box);
    await waitFor(() => expect(h.identity).toHaveBeenCalledWith(e.id, false));
    await waitFor(() => expect(h.refresh).toHaveBeenCalled());
  });
});
