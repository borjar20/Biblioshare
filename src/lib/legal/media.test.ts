import { expect, it, vi } from "vitest";
import { listOwnMedia } from "./media";

function fixture(fail = false) {
  const rows = Array.from({ length: 21 }, (_, id) => ({ id: String(id), created_at: "2026-12-15" }));
  const query = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    not: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    range: vi.fn().mockResolvedValue({ data: rows, error: fail ? {} : null }),
  };
  const client = { from: vi.fn().mockReturnValue(query) };
  return { query, client: client as unknown as Parameters<typeof listOwnMedia>[0] };
}

it("limita ambas listas al titular y conserva las rutas con autorización", async () => {
  const { query, client } = fixture();
  const result = await listOwnMedia(client, "autor", "2");
  expect(query.eq.mock.calls.filter(([key]) => key === "author_id")).toEqual([
    ["author_id", "autor"], ["author_id", "autor"],
  ]);
  expect(query.eq).toHaveBeenCalledWith("status", "ready");
  expect(query.not).toHaveBeenCalledWith("audio_path", "is", null);
  expect(query.range).toHaveBeenCalledWith(20, 40);
  expect(result?.more).toBe(true);
  expect(result?.items).toHaveLength(40);
  expect(result?.items[0].href).toBe("/api/experience-photos/0/own");
  expect(result?.items[20].href).toBe("/api/voice-notes/0");
});

it.each(["-1", "3.2", "999999999", "0"])("ignora la página inválida %s", async value => {
  const { client } = fixture();
  expect((await listOwnMedia(client, "autor", value))?.page).toBe(1);
});

it("no confunde un fallo de lectura con una colección vacía", async () => {
  expect(await listOwnMedia(fixture(true).client, "autor")).toBeNull();
});
