import { describe, expect, it } from "vitest";
import { overlaps, discussions, popular } from "./community-overview";
import type { FeedEvent, FeedEntry } from "@/lib/social/feed";

function post(actorId: string, fields: Partial<FeedEvent> = {}): FeedEvent {
  return {
    actorId,
    postId: actorId,
    verb: "reviewed",
    itemTitle: "Dune",
    itemType: "book",
    itemId: "1",
    commentCount: 0,
    ...fields,
  } as FeedEvent;
}
function group(...items: FeedEvent[]): FeedEntry {
  return { source: "person-group", items } as FeedEntry;
}
describe("La plaza", () => {
  it("respeta el ancla real de los pensamientos y no los trata como libros", () => {
    const feed = [
      group(
        post("a", {
          verb: "thought",
          thought: {
            body: "Texto",
            isSpoiler: false,
            anchor: { id: "2", title: "Cosmere", type: "saga", imageUrl: null, subtitle: null },
          },
        }),
      ),
    ];
    expect(discussions(feed)[0]).toMatchObject({ title: "Cosmere", excerpt: "Texto" });
    expect(popular(feed, "yo")).toEqual([]);
  });
  it("no incluye texto de spoilers ni contenido sin publicación", () => {
    const feed = [
      group(
        post("a", { reviewExcerpt: "final", reviewIsSpoiler: true }),
        post("b", {
          progress: {
            note: { body: "secreto", isSpoiler: true },
            page: 1,
            percent: null,
            durationMinutes: null,
          },
        }),
        post("c", { postId: undefined }),
      ),
    ];
    const result = discussions(feed);
    expect(result).toHaveLength(2);
    expect(result.every((p) => p.spoiler && !p.excerpt)).toBe(true);
  });
  it("cuenta personas distintas por obra y excluye la actividad propia", () => {
    const feed = [group(post("a"), post("a"), post("yo"), post("b"), post("a", { itemType: "movie" }))];
    expect(popular(feed, "yo").map((x) => x.count)).toEqual([2, 1]);
  });
  it("distingue formatos y prioriza obras en curso sin contar relecturas dos veces", () => {
    const a = { user_id: "yo", item_id: "1", item_type: "book" as const, status: "planned" };
    const b = { ...a, item_id: "2", status: "in_progress" };
    const other = { ...a, user_id: "amiga" };
    const shared = overlaps(
      [a, b],
      [other, other, { ...other, item_type: "movie" }, { ...b, user_id: "amiga" }],
    );
    expect(shared.get("amiga")).toMatchObject([
      { itemId: "2", bothReading: true },
      { itemId: "1", bothPlanned: true },
    ]);
  });
});
