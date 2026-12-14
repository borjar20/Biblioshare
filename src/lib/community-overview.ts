import type { FeedEntry, FeedEvent } from "@/lib/social/feed";
import type { ItemType } from "@/lib/catalog/types";
import { workKey } from "@/lib/home/community";

type Pass = { user_id: string; item_type: ItemType; item_id: string; status: string };
export function overlaps(mine: Pass[], others: Pass[]) {
  const lookup = new Map(mine.map((p) => [p.item_type + ":" + p.item_id, p.status]));
  const rows = new Map<
    string,
    { itemType: ItemType; itemId: string; bothPlanned: boolean; bothReading: boolean }[]
  >();
  for (const p of others) {
    const item = { itemType: p.item_type, itemId: p.item_id };
    const own = lookup.get(workKey(item));
    if (!own) continue;
    const list = rows.get(p.user_id) ?? [];
    if (list.some((x) => workKey(x) === workKey(item))) continue;
    list.push({
      ...item,
      bothPlanned: own === "planned" && p.status === "planned",
      bothReading: own === "in_progress" && p.status === "in_progress",
    });
    rows.set(p.user_id, list);
  }
  for (const list of rows.values())
    list.sort(
      (a, b) =>
        Number(b.bothReading) - Number(a.bothReading) || Number(b.bothPlanned) - Number(a.bothPlanned),
    );
  return rows;
}

function personal(entries: FeedEntry[]) {
  return entries.flatMap((e): FeedEvent[] =>
    e.source === "person-group" ? e.items : e.source === "person" ? [e.event] : [],
  );
}

export function popular(entries: FeedEntry[], viewer: string) {
  const works = new Map<string, { event: FeedEvent; people: Set<string> }>();
  for (const event of personal(entries)) {
    if (event.actorId === viewer || event.verb === "thought" || !event.itemTitle) continue;
    const key = workKey(event);
    const row = works.get(key) ?? { event, people: new Set<string>() };
    row.people.add(event.actorId);
    works.set(key, row);
  }
  return [...works.values()]
    .sort((a, b) => b.people.size - a.people.size)
    .slice(0, 5)
    .map(({ event, people }) => ({
      title: event.itemTitle,
      cover: event.itemCoverUrl,
      itemId: event.itemId,
      itemType: event.itemType,
      count: people.size,
    }));
}

// No enviar notas, reseñas ni pensamientos marcados como spoiler a la vista previa.
export function discussions(entries: FeedEntry[]) {
  return personal(entries)
    .flatMap((e) => {
      if (!e.postId || (e.verb === "thought" && !e.thought)) return [];
      const anchor = e.thought?.anchor;
      const title = anchor?.title ?? e.itemTitle;
      if (!title) return [];
      const spoiler = e.thought?.isSpoiler || e.reviewIsSpoiler || e.progress?.note?.isSpoiler;
      const excerpt = spoiler ? null : (e.thought?.body ?? e.reviewExcerpt ?? e.progress?.note?.body);
      return [
        {
          post: e.postId,
          name: e.actorDisplayName || e.actorUsername,
          avatar: e.actorAvatarUrl,
          title,
          cover: anchor ? anchor.imageUrl : e.itemCoverUrl,
          date: e.eventDate,
          comments: e.commentCount,
          excerpt: excerpt?.slice(0, 200),
          spoiler,
        },
      ];
    })
    .sort(
      (a, b) =>
        Number(!!b.excerpt || !!b.comments) - Number(!!a.excerpt || !!a.comments) || b.comments - a.comments,
    );
}
