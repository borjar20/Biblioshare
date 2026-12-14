import type { ItemType } from "@/lib/catalog/types";
import type { FeedEntry, FeedEvent } from "@/lib/social/feed";

export type Work = { itemType: ItemType; itemId: string; title: string; coverUrl: string | null };
export function workKey(w: Pick<Work, "itemType" | "itemId">) {
  return w.itemType + ":" + w.itemId;
}

export function edition(now: Date) {
  const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" }).format(now);
  return { day, index: Math.floor(Date.parse(day) / 86400000) };
}

export function dailyPair(items: Work[], index: number) {
  if (items.length < 2) return [];
  const left = index % items.length;
  const offset = 1 + (Math.floor(index / items.length) % (items.length - 1));
  return [items[left], items[(left + offset) % items.length]];
}

// Ni el texto de las reseñas ni las notas cruzan a las vistas previas.
export function digest(entries: FeedEntry[], viewer: string, now: number) {
  const recent = entries
    .flatMap((e): FeedEvent[] =>
      e.source === "person-group" ? e.items : e.source === "person" ? [e.event] : [],
    )
    .filter(
      (e) =>
        e.verb !== "thought" &&
        e.actorId !== viewer &&
        e.postId &&
        e.itemTitle &&
        ["book", "movie", "series"].includes(e.itemType) &&
        Date.parse(e.eventDate) >= now - 7 * 86400000 &&
        Date.parse(e.eventDate) <= now,
    );
  const seen = new Set<string>();
  const people = recent.filter((e) => !seen.has(e.actorId) && seen.add(e.actorId)).slice(0, 6);
  const pick = (e: FeedEvent) => ({
    name: e.actorDisplayName || e.actorUsername,
    avatar: e.actorAvatarUrl,
    post: e.postId!,
    title: e.itemTitle,
    coverUrl: e.itemCoverUrl ?? null,
    itemType: e.itemType,
    itemId: e.itemId,
    comments: e.commentCount,
    percent: e.progress?.percent ?? null,
  });
  const conversations = [...recent].sort((a, b) => b.commentCount - a.commentCount).slice(0, 4);
  return { people: people.map(pick), stories: conversations.map(pick) };
}
