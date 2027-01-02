import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getPersonDetails } from "./tmdb";

const empty = { biography: "", profile_path: null };
const answer = (en: { ok: boolean; biography?: string }) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) =>
      url.includes("language=en-US")
        ? { ok: en.ok, json: async () => ({ biography: en.biography }) }
        : { ok: true, json: async () => empty }
    )
  );

describe("getPersonDetails", () => {
  beforeEach(() => vi.stubEnv("TMDB_API_KEY", "test-token"));
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("cae a la biografía inglesa si no la hay en español", async () => {
    answer({ ok: true, biography: "Born in…" });
    expect((await getPersonDetails(42))?.bio).toBe("Born in…");
  });

  it("sin biografía en ningún idioma responde bio null", async () => {
    answer({ ok: true, biography: "" });
    expect(await getPersonDetails(42)).toMatchObject({ bio: null });
  });

  it("si falla la petición inglesa no afirma que no haya biografía", async () => {
    answer({ ok: false });
    expect(await getPersonDetails(42)).toBeNull();
  });
});
