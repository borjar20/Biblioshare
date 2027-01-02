import { beforeEach, describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({ notNull: [] as Array<[string, string]> }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ host: "example.test" }) }));
vi.mock("@/lib/supabase/server", () => {
  const from = (table: string) => {
    const query = {
      select: () => query,
      order: () => query,
      not: (column: string) => {
        calls.notNull.push([table, column]);
        return query;
      },
      range: async () => ({ data: [{ id: `${table}-1`, created_at: "2026-10-06T00:00:00Z" }], error: null }),
    };
    return query;
  };
  return { createClient: async () => ({ from }) };
});

import robots from "./robots";
import sitemap from "./sitemap";

beforeEach(() => {
  calls.notNull = [];
});

describe("sitemap", () => {
  it("solo anuncia personas con la ficha completa; el resto del catálogo va entero", async () => {
    const urls = (await sitemap()).map((entry) => entry.url);

    expect(calls.notNull).toEqual([["people", "credits_hydrated_at"]]);
    expect(urls).toContain("https://example.test/persona/people-1");
    expect(urls).toContain("https://example.test/pelicula/movies-1");
  });
});

describe("robots", () => {
  it("deja pasar a los buscadores y cierra a los rastreadores masivos", async () => {
    const { rules } = await robots();
    const list = Array.isArray(rules) ? rules : [rules];
    const general = list.find((rule) => rule.userAgent === "*");
    const blocked = list.filter((rule) => rule.disallow === "/").flatMap((rule) => rule.userAgent ?? []);

    expect(general).toMatchObject({ allow: "/" });
    expect(general?.disallow).toContain("/admin/");
    expect(blocked).toEqual(expect.arrayContaining(["GPTBot", "ClaudeBot", "CCBot", "Bytespider", "AhrefsBot"]));
    expect(blocked).not.toContain("Googlebot");
    expect(blocked).not.toContain("Bingbot");
  });
});
