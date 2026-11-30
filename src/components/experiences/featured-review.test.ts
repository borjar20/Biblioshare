import { describe, expect, it } from "vitest";
import type { ExperienceReview } from "@/lib/experiences/types";
import { featuredReview } from "./featured-review";

const base: ExperienceReview = { id: "r", momentId: "m1", authorId: "a", authorName: "Ana", authorUsername: "ana", authorAvatarUrl: null, rating: 8, body: "Bien", shareWithProfile: false, isAuthor: false, publicationId: null, createdAt: "2026-10-01T10:00:00Z", updatedAt: "2026-10-01T10:00:00Z" };
const r = (over: Partial<ExperienceReview>): ExperienceReview => ({ ...base, ...over });

describe("featuredReview", () => {
  it("prefiere la propia con texto", () => {
    const own = r({ id: "own", isAuthor: true, updatedAt: "2026-09-01T00:00:00Z" });
    expect(featuredReview([r({ id: "new", updatedAt: "2026-11-01T00:00:00Z" }), own], "m1")?.id).toBe("own");
  });
  it("sin propia con texto, la más reciente con texto", () => {
    const list = [r({ id: "old", updatedAt: "2026-09-01T00:00:00Z" }), r({ id: "new", updatedAt: "2026-11-01T00:00:00Z" }), r({ id: "own", isAuthor: true, body: null })];
    expect(featuredReview(list, "m1")?.id).toBe("new");
  });
  it("ignora otros momentos y las que solo tienen nota", () => {
    expect(featuredReview([r({ momentId: "m2" }), r({ id: "x", body: "  " })], "m1")).toBeNull();
  });
});
