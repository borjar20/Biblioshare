import { describe, expect, it, test, vi } from "vitest";

// `get-interaction-summary.ts` (el lector que se separó de `interactions.ts`
// en F1-027) lleva `server-only`, que en entorno node lanza al importarse.
vi.mock("server-only", () => ({}));

// La sesión del espectador ya no sale del cliente inyectado (F1-027): los
// lectores RSC la piden a `getCurrentUser()`, que la memoiza por petición en
// vez de hacer un viaje de red a /auth/v1/user por cada sitio que la consulte.
// El `auth.getUser` del cliente falso se queda para las demás funciones.
vi.mock("@/lib/supabase/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/supabase/server")>()),
  getCurrentUser: async () => ({ id: "viewer" }),
}));

import {
  anyViewerReacted,
  emptyReactions,
  tallyOf,
  totalReactions,
  type ReactionsByEmoji,
} from "./interactions";
import { getInteractionSummary } from "./get-interaction-summary";

test("emptyReactions arranca vacío: el mapa es disperso, no un registro de claves fijas", () => {
  expect(emptyReactions()).toEqual({});
});

test("tallyOf inventa un cero para el emoji ausente en vez de devolver undefined", () => {
  const reactions: ReactionsByEmoji = { "🔥": { count: 2, viewerReacted: true } };
  expect(tallyOf(reactions, "🔥")).toEqual({ count: 2, viewerReacted: true });
  expect(tallyOf(reactions, "❤️")).toEqual({ count: 0, viewerReacted: false });
  expect(tallyOf(emptyReactions(), "❤️")).toEqual({ count: 0, viewerReacted: false });
});

test("totalReactions y anyViewerReacted se derivan del mapa entero", () => {
  const reactions: ReactionsByEmoji = {
    "🔥": { count: 2, viewerReacted: false },
    "❤️": { count: 3, viewerReacted: true },
  };
  expect(totalReactions(reactions)).toBe(5);
  expect(anyViewerReacted(reactions)).toBe(true);
  expect(totalReactions(emptyReactions())).toBe(0);
  expect(anyViewerReacted(emptyReactions())).toBe(false);
});

type Row = Record<string, unknown>;

type Query = {
  table: string;
  equals: Array<[string, unknown]>;
  includes: Array<[string, unknown[]]>;
};

function makeFakeSupabase(tables: Record<string, Row[]>) {
  const queries: Query[] = [];

  const client = {
    auth: { getUser: vi.fn(async () => ({ data: { user: { id: "viewer" } } })) },
    from(table: string) {
      const query: Query = { table, equals: [], includes: [] };
      queries.push(query);

      const builder = {
        select() {
          return builder;
        },
        eq(column: string, value: unknown) {
          query.equals.push([column, value]);
          return builder;
        },
        in(column: string, values: unknown[]) {
          query.includes.push([column, values]);
          return builder;
        },
        order() {
          return builder;
        },
        then(resolve: (value: unknown) => void) {
          let data = tables[table] ?? [];
          for (const [column, value] of query.equals) {
            data = data.filter((row) => row[column] === value);
          }
          for (const [column, values] of query.includes) {
            data = data.filter((row) => values.includes(row[column]));
          }
          resolve({
            data,
            error: null,
            count: null,
            status: 200,
            statusText: "OK",
          });
        },
      };
      return builder;
    },
    rpc: vi.fn(async (name: string) => {
      expect(name).toBe("moderatable_target_ids");
      return {
        data: ["entry-owned"],
        error: null,
        count: null,
        status: 200,
        statusText: "OK",
      };
    }),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;

  return { client, queries };
}

describe("getInteractionSummary", () => {
  it("sin comentarios evita las lecturas de moderación y propiedad del hilo", async () => {
    const { client, queries } = makeFakeSupabase({
      interaction_targets: [{ id: "target", kind: "post", source_id: "post" }],
    });
    const result = await getInteractionSummary(client, "post", ["post"]);
    expect(result.get("post")?.comments).toEqual([]);
    expect(client.rpc).not.toHaveBeenCalled();
    expect(queries.filter((q) => q.table === "interaction_targets")).toHaveLength(1);
  });

  it("expone el target canónico del source y el target propio de cada comentario", async () => {
    const { client, queries } = makeFakeSupabase({
      interaction_targets: [
        { id: "target-parent-other", kind: "diary_entry", source_id: "entry-other" },
        { id: "target-comment-owned", kind: "comment", source_id: "comment-owned" },
        { id: "target-parent-owned", kind: "diary_entry", source_id: "entry-owned" },
        { id: "target-comment-other", kind: "comment", source_id: "comment-other" },
      ],
      // Fila con `kind` (obligatorio en el modelo emoji: una reacción sin
      // emoji no cuenta, ver test "descarta el comentario..." más abajo).
      reactions: [
        { interaction_target_id: "target-parent-owned", user_id: "viewer", kind: "❤️" },
        { interaction_target_id: "target-comment-owned", user_id: "viewer", kind: "❤️" },
      ],
      comments: [
        {
          id: "comment-owned",
          interaction_target_id: "target-parent-owned",
          author_id: "author-1",
          body: "moderable",
          created_at: "2026-07-30T00:00:00Z",
        },
        {
          id: "comment-other",
          interaction_target_id: "target-parent-other",
          author_id: "author-2",
          body: "ajeno",
          created_at: "2026-07-30T00:01:00Z",
        },
      ],
      profile_identities: [
        {
          user_id: "author-1",
          username: "ana",
          display_name: "Ana",
          avatar_url: "https://example.com/ana.jpg",
        },
        {
          user_id: "author-2",
          username: "bea",
          display_name: null,
          avatar_url: null,
        },
      ],
    });

    const summaries = await getInteractionSummary(client, "diary_entry", [
      "entry-owned",
      "entry-other",
    ]);

    expect(summaries.get("entry-owned")).toMatchObject({
      interactionTargetId: "target-parent-owned",
      reactionCount: 1,
      viewerReacted: true,
      commentCount: 1,
    });
    expect(summaries.get("entry-owned")?.comments[0]).toMatchObject({
      id: "comment-owned",
      interactionTargetId: "target-comment-owned",
      author: "Ana",
      authorUsername: "ana",
      authorAvatarUrl: "https://example.com/ana.jpg",
      isOwn: false,
      canDelete: true,
      reactionCount: 1,
      viewerReacted: true,
    });
    expect(summaries.get("entry-other")?.comments[0]).toMatchObject({
      id: "comment-other",
      interactionTargetId: "target-comment-other",
      author: "bea",
      authorUsername: "bea",
      authorAvatarUrl: null,
      canDelete: false,
    });
    expect(client.rpc).toHaveBeenCalledTimes(1);
    expect(
      queries.filter((query) => query.table === "reactions").map((query) => query.includes),
    ).toEqual([
      [["interaction_target_id", ["target-parent-owned", "target-parent-other"]]],
      [["interaction_target_id", ["target-comment-owned", "target-comment-other"]]],
    ]);
  });

  it("lanza un error de integridad si falta el target de un source visible", async () => {
    const { client } = makeFakeSupabase({
      interaction_targets: [
        { id: "target-present", kind: "diary_entry", source_id: "entry-present" },
      ],
    });

    await expect(
      getInteractionSummary(client, "diary_entry", ["entry-present", "missing"]),
    ).rejects.toThrow(/interaction target.*diary_entry:missing/i);
  });

  it("agrupa reacciones por emoji y deriva el total, sin claves para los emojis ausentes", async () => {
    const { client } = makeFakeSupabase({
      interaction_targets: [
        { id: "target-t", kind: "diary_entry", source_id: "entry-t" },
      ],
      reactions: [
        { interaction_target_id: "target-t", user_id: "viewer", kind: "❤️" },
        { interaction_target_id: "target-t", user_id: "other", kind: "❤️" },
        { interaction_target_id: "target-t", user_id: "other", kind: "🔥" },
      ],
      comments: [],
      profile_identities: [],
    });

    const s = (await getInteractionSummary(client, "diary_entry", ["entry-t"])).get("entry-t")!;
    expect(tallyOf(s.reactions, "❤️")).toEqual({ count: 2, viewerReacted: true });
    expect(tallyOf(s.reactions, "🔥")).toEqual({ count: 1, viewerReacted: false });
    // Disperso: nadie reaccionó con "😱", no hay clave para ese emoji.
    expect(s.reactions["😱"]).toBeUndefined();
    expect(s.reactionCount).toBe(3);
    expect(s.viewerReacted).toBe(true);
  });

  // Regresión posts (capa social): el resolutor es genérico por (kind,
  // source_id), así que "post" agrega reacciones por emoji y resuelve el target
  // canónico de sus comentarios igual que cualquier otro target. Sin cambios de
  // lógica: solo el tipo `TargetType` (Task 2) habilita la llamada.
  it("agrega reacciones por emoji y resuelve comentarios para un target 'post'", async () => {
    const { client } = makeFakeSupabase({
      interaction_targets: [
        { id: "target-post", kind: "post", source_id: "post-1" },
        { id: "target-comment-post", kind: "comment", source_id: "comment-1" },
      ],
      reactions: [
        { interaction_target_id: "target-post", user_id: "viewer", kind: "❤️" },
        { interaction_target_id: "target-post", user_id: "other", kind: "🔥" },
        { interaction_target_id: "target-post", user_id: "other2", kind: "🔥" },
      ],
      comments: [
        {
          id: "comment-1",
          interaction_target_id: "target-post",
          author_id: "author-1",
          body: "un comentario en un post",
          created_at: "2026-08-09T00:00:00Z",
        },
      ],
      profile_identities: [
        { user_id: "author-1", username: "ana", display_name: "Ana", avatar_url: null },
      ],
    });

    const permissions = Promise.resolve(new Set(["post-1"]));
    const s = (await getInteractionSummary(client, "post", ["post-1"], permissions)).get("post-1")!;
    expect(client.rpc).not.toHaveBeenCalled();
    expect(s.comments[0]).toMatchObject({ canDelete: true, canPin: false });

    expect(s.interactionTargetId).toBe("target-post");
    expect(tallyOf(s.reactions, "❤️")).toEqual({ count: 1, viewerReacted: true });
    expect(tallyOf(s.reactions, "🔥")).toEqual({ count: 2, viewerReacted: false });
    expect(s.reactionCount).toBe(3);
    expect(s.viewerReacted).toBe(true);
    expect(s.commentCount).toBe(1);
    expect(s.comments[0]).toMatchObject({
      id: "comment-1",
      interactionTargetId: "target-comment-post",
      author: "Ana",
    });
  });

  // #340: un comentario cuyo target canónico no resuelve es un hecho de
  // visibilidad, no corrupción. Antes tumbaba el lote entero (una página de
  // club en 500 permanente por un solo comentario).
  it("descarta el comentario sin target canónico sin tumbar el lote", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { client } = makeFakeSupabase({
      interaction_targets: [
        { id: "target-parent", kind: "diary_entry", source_id: "entry" },
        { id: "target-comment-ok", kind: "comment", source_id: "comment-ok" },
        // comment-invisible no tiene fila: el espectador no la ve.
      ],
      reactions: [
        { interaction_target_id: "target-comment-ok", user_id: "viewer", kind: "❤️" },
      ],
      comments: [
        {
          id: "comment-ok",
          interaction_target_id: "target-parent",
          author_id: "author-1",
          body: "visible",
          created_at: "2026-07-30T00:00:00Z",
        },
        {
          id: "comment-invisible",
          interaction_target_id: "target-parent",
          author_id: "author-2",
          body: "no resoluble",
          created_at: "2026-07-30T00:01:00Z",
        },
      ],
      profile_identities: [
        { user_id: "author-1", username: "ana", display_name: "Ana", avatar_url: null },
        { user_id: "author-2", username: "bea", display_name: null, avatar_url: null },
      ],
    });

    const summaries = await getInteractionSummary(client, "diary_entry", ["entry"]);

    const summary = summaries.get("entry");
    expect(summary).toMatchObject({ interactionTargetId: "target-parent", commentCount: 1 });
    expect(summary?.comments.map((c) => c.id)).toEqual(["comment-ok"]);
    // La degradación deja rastro, no es silenciosa.
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining("comment-invisible"));
    // El comentario superviviente conserva sus reacciones.
    expect(summary?.comments[0]).toMatchObject({ reactionCount: 1, viewerReacted: true });
    errorSpy.mockRestore();
  });
});
