import { describe, expect, it } from "vitest";
import { dailyPair, digest, edition, type Work } from "./community";
import type { FeedEntry } from "@/lib/social/feed";

const works: Work[] = Array.from({ length: 7 }, (_, i) => ({
  itemType: "movie",
  itemId: String(i),
  title: String(i),
  coverUrl: null,
}));
describe("edición de Inicio", () => {
  it("cambia a medianoche de Madrid, también con horario de verano", () => {
    expect(edition(new Date("2026-07-14T22:00Z")).day).toBe("2026-07-15");
    expect(edition(new Date("2026-12-14T22:59Z")).day).toBe("2026-12-14");
  });
  it("elige dos obras distintas de manera reproducible", () => {
    expect(dailyPair(works.slice(0, 1), 20)).toEqual([]);
    for (let i = 0; i < 100; i++) {
      const pair = dailyPair(works, i);
      expect(pair).toEqual(dailyPair([...works], i));
      expect(new Set(pair).size).toBe(2);
    }
  });
  it("solo resume actividad ajena de los últimos siete días y no serializa reseñas", () => {
    const now = Date.parse("2026-12-14T10:00Z");
    function post(actorId: string, days: number, commentCount: number): FeedEntry {
      return {
        source: "person",
        event: {
          actorId,
          itemType: "book",
          postId: actorId + days,
          itemTitle: "Obra",
          actorUsername: actorId,
          eventDate: new Date(now - days * 86400000).toISOString(),
          commentCount,
          reviewExcerpt: "spoiler",
        },
      } as FeedEntry;
    }
    const group = {
      source: "person-group",
      items: [post("ana", 1, 2), post("ana", 3, 5)].map((x) => x.source === "person" && x.event),
    } as FeedEntry;
    const r = digest([post("yo", 0, 10), group, post("paz", 8, 15), post("sol", 2, 3)], "yo", now);
    expect(r.people.map((p) => p.name)).toEqual(["ana", "sol"]);
    expect(r.stories.map((p) => p.comments)).toEqual([5, 3, 2]);
    expect(JSON.stringify(r)).not.toContain("spoiler");
  });
});
