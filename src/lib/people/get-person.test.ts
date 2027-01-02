import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ details: vi.fn(), update: vi.fn() }));
vi.mock("@/lib/catalog/tmdb", () => ({ getPersonDetails: mocks.details }));
vi.mock("@/lib/supabase/service-role", () => ({
  createServiceRoleClient: () => ({
    from: () => ({
      update: (patch: Record<string, unknown>) => {
        mocks.update(patch);
        return {
          eq: () => ({
            select: () => ({ maybeSingle: async () => ({ data: { ...row, ...patch }, error: null }) }),
          }),
        };
      },
    }),
  }),
}));

import { enrichTmdbBio, toPerson, type PersonRow } from "./get-person";

const row: PersonRow = {
  id: "person-1",
  name: "Persona",
  tmdb_id: 42,
  openlibrary_key: null,
  photo_url: null,
  bio: null,
  birth_date: null,
  death_date: null,
  place_of_birth: null,
  credits_hydrated_at: null,
};
const details = { bio: null, photoUrl: null, birthDate: null, deathDate: null, placeOfBirth: null };

describe("enrichTmdbBio", () => {
  beforeEach(() => vi.clearAllMocks());

  it("si TMDB no tiene biografía lo recuerda y no vuelve a preguntar", async () => {
    mocks.details.mockResolvedValue(details);

    const first = await enrichTmdbBio(row);
    await enrichTmdbBio(first);

    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ bio: "" }));
    expect(mocks.details).toHaveBeenCalledTimes(1);
  });

  it("un fallo de TMDB no se recuerda como «sin biografía»", async () => {
    mocks.details.mockResolvedValue(null);

    await enrichTmdbBio(row);
    await enrichTmdbBio(row);

    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.details).toHaveBeenCalledTimes(2);
  });

  it("guarda la biografía cuando existe", async () => {
    mocks.details.mockResolvedValue({ ...details, bio: "Nació en…" });

    expect((await enrichTmdbBio(row)).bio).toBe("Nació en…");
  });

  it("la marca de «sin biografía» no sale hacia la interfaz", () => {
    expect(toPerson({ ...row, bio: "" }).bio).toBeNull();
  });
});
