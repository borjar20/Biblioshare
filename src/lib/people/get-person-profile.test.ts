import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  details: vi.fn(),
  credits: vi.fn(),
  authorWorks: vi.fn(),
  bulk: vi.fn(),
}));
vi.mock("@/lib/catalog/tmdb", () => ({
  getPersonDetails: mocks.details,
  getPersonCombinedCredits: mocks.credits,
}));
vi.mock("@/lib/catalog/openlibrary/author-books", () => ({ fetchAuthorWorks: mocks.authorWorks }));
vi.mock("@/lib/catalog/find-or-create", () => ({ findOrCreateCatalogItemsBulk: mocks.bulk }));
vi.mock("@/lib/supabase/service-role", () => ({ createServiceRoleClient: () => client([]) }));

import { getPersonProfile } from "./get-person-profile";

// Cliente mínimo: toda consulta encadena y resuelve a `rows`; maybeSingle, a la
// primera fila.
function client(rows: unknown[]) {
  const query: unknown = new Proxy(() => query, {
    get: (_target, key) => {
      if (key === "then") {
        return (resolve: (value: unknown) => unknown) => resolve({ data: rows, error: null });
      }
      if (key === "maybeSingle") return async () => ({ data: rows[0] ?? null, error: null });
      return () => query;
    },
  });
  return { from: (table: string): unknown => (table === "people" ? query : client([]).from("people")) };
}

const person = (overrides: Record<string, unknown> = {}) => ({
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
  ...overrides,
});

const load = (viewerId: string | null, row: unknown) => {
  const supabase = client([row]) as unknown as Parameters<typeof getPersonProfile>[0];
  return getPersonProfile(supabase, viewerId, "person-1");
};

describe("getPersonProfile · proveedores externos", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.details.mockResolvedValue(null);
    mocks.credits.mockResolvedValue([]);
    mocks.authorWorks.mockResolvedValue([]);
  });

  it("una visita anónima sirve lo guardado sin llamar a TMDB", async () => {
    const profile = await load(null, person());

    expect(profile?.person.name).toBe("Persona");
    expect(mocks.details).not.toHaveBeenCalled();
    expect(mocks.credits).not.toHaveBeenCalled();
  });

  it("una visita anónima tampoco llama a Open Library", async () => {
    await load(null, person({ tmdb_id: null, openlibrary_key: "OL1A" }));

    expect(mocks.authorWorks).not.toHaveBeenCalled();
  });

  it("con sesión sí completa biografía y filmografía", async () => {
    await load("user-1", person());

    expect(mocks.details).toHaveBeenCalledWith(42);
    expect(mocks.credits).toHaveBeenCalledWith(42);
  });
});
