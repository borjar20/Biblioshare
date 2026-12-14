// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { HomeData } from "@/lib/home/queries";
import { HomeCover } from "./home-cover";
import { CommunityDesk } from "./community-desk";

const actions = vi.hoisted(() => ({ save: vi.fn(), add: vi.fn() }));
vi.mock("@/lib/home/actions", () => ({ saveHomeAction: actions.save }));
vi.mock("@/lib/library/quick-add-actions", () => ({ quickAddToLibrary: actions.add }));
vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));

const work = { itemType: "movie", itemId: "a", title: "Luna", coverUrl: null } as const;
const data: HomeData = {
  available: true,
  day: "2026-12-14",
  index: 1,
  pet: null,
  guest: null,
  memory: null,
  contacts: [],
  found: [],
  people: [],
  answers: [],
  stories: [],
  library: [],
  mail: [],
  next: [{ saga: "Ciclo", sagaId: "1", work, current: null }],
  duel: [
    { work, count: 0, mine: false },
    { work: { ...work, itemId: "b", title: "Sol" }, count: 1, mine: false },
  ],
};

beforeEach(() => {
  render(<CommunityDesk viewer="viewer" data={data} />);
  const dialog = document.querySelector("dialog")!;
  dialog.showModal = () => {
    dialog.open = true;
  };
  dialog.scrollTo = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it("envía la edición y la película elegida al votar", async () => {
  actions.save.mockResolvedValueOnce(true);
  fireEvent.click(screen.getByText("duel"));
  fireEvent.click(screen.getByRole("button", { name: /Luna/ }));
  await screen.findByText("ok");
  expect(Object.fromEntries(actions.save.mock.calls[0][0])).toEqual({
    kind: "duel",
    viewer: "viewer",
    day: data.day,
    work: "movie:a",
  });
});

it("no da por guardada una continuación que requiere decidir si reanudar", async () => {
  actions.add.mockResolvedValueOnce({ kind: "askResume" });
  fireEvent.click(screen.getByText("saga"));
  fireEvent.click(screen.getByText("prepare"));
  await screen.findByText("resume");
  expect(screen.queryByText("saved")).toBeNull();
  expect(actions.add).toHaveBeenCalledWith("movie", "a");
});

it("retira la acción al guardar la siguiente obra", async () => {
  actions.add.mockResolvedValueOnce({ kind: "added" });
  fireEvent.click(screen.getByText("saga"));
  fireEvent.click(screen.getByText("prepare"));
  await screen.findAllByText("saved");
  expect(screen.queryByText("prepare")).toBeNull();
});


it("permite desplegar y volver a recoger los accesos móviles", () => {
  const toggle = screen.getByRole("button", { name: "tools" });
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  fireEvent.click(toggle);
  expect(toggle.getAttribute("aria-expanded")).toBe("true");
  fireEvent.click(toggle);
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
});


it("conserva el título mientras carga una portada y si falla la imagen", () => {
  const { container } = render(<HomeCover url="/ejemplo.jpg" title="El jardín" sizes="68px" />);
  expect(screen.getByText("El jardín")).toBeTruthy();
  fireEvent.error(container.querySelector("img")!);
  expect(container.querySelector("img")).toBeNull();
  expect(screen.getByText("El jardín")).toBeTruthy();
});
