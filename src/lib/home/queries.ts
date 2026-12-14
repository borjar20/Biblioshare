import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { getFeed, type FeedFilter } from "@/lib/social/feed";
import { getFollowers } from "@/lib/social/follows";

import { getCompanionState } from "@/lib/pet/get-companion-state";
import { listMarginForNotebook } from "@/lib/margin/queries";
import { getProfilePet } from "@/lib/pet/get-profile-pet";
import { getFollowedSagas } from "@/lib/sagas/get-followed-sagas";
import { fetchCatalogMeta } from "@/lib/pace/fetch-catalog-meta";
import { dailyPair, digest, edition, workKey, type Work } from "./community";

type Client = Awaited<ReturnType<typeof createClient>>;
// React.cache solo dura la petición. El feed y las cartas dependen del espectador.
export const homeFeed = cache(async (userId: string, filter?: FeedFilter) =>
  getFeed(await createClient(), userId, { filter, pageSize: 20 }),
);

export async function getDuel(db: Client, index: number) {
  const { data } = await db
    .from("movies")
    .select("id,title,cover_url")
    .order("created_at")
    .order("id")
    .limit(80);
  return dailyPair(
    (data ?? []).flatMap((r) =>
      r.title ? [{ itemType: "movie", itemId: r.id, title: r.title, coverUrl: r.cover_url }] : [],
    ),
    index,
  );
}

export async function loadCommunity(userId: string) {
  const db = await createClient();
  const now = new Date();
  const { day, index } = edition(now);
  const [letters, choices, followers, library, pair, pet, sagas, feed, margins, memory] = await Promise.all([
    db.from("home_letters").select("*").order("created_at", { ascending: false }).limit(80),
    db.from("home_choices").select("*").eq("day", day),
    getFollowers(db, userId).catch(() => []),
    db
      .from("passes")
      .select("item_type,item_id,status")
      .eq("user_id", userId)
      .eq("is_active", true)
      .order("updated_at", { ascending: false })
      .limit(150),
    getDuel(db, index),
    getCompanionState(db).catch(() => null),
    getFollowedSagas(db, userId).catch(() => []),
    homeFeed(userId, undefined).catch(() => null),
    listMarginForNotebook(db, userId, "found", 1).catch(() => null),
    db
      .from("passes")
      .select("item_type,item_id")
      .eq("user_id", userId)
      .eq("status", "completed")
      .eq(
        "finished_on",
        day.endsWith("-02-29")
          ? String(Number(day.slice(0, 4)) - 1) + "-02-28"
          : String(Number(day.slice(0, 4)) - 1) + day.slice(4),
      )
      .limit(1)
      .maybeSingle(),
  ]);
  const mail = letters.data ?? [];
  const daily = choices.data ?? [];
  const mine = daily.find((c) => c.kind === "answer" && c.user_id === userId);
  const answers = mine ? daily.filter((c) => c.kind === "answer") : [];
  const refs = [...mail, ...answers, ...(memory.data ? [memory.data] : []), ...(library.data ?? [])];
  const userIds = [
    ...new Set([
      ...mail.map((m) => (m.sender_id === userId ? m.recipient_id : m.sender_id)),
      ...answers.map((a) => a.user_id),
    ]),
  ];
  const ids = (type: Work["itemType"]) => [
    ...new Set(refs.filter((r) => r.item_type === type).map((r) => r.item_id)),
  ];
  const visitor = mail.find((m) => !m.opened && m.recipient_id === userId);
  const [profiles, meta, guest] = await Promise.all([
    userIds.length
      ? db.from("profile_identities").select("user_id,username,display_name").in("user_id", userIds)
      : { data: [] },
    fetchCatalogMeta(db, { book: ids("book"), movie: ids("movie"), series: ids("series") }),
    visitor ? getProfilePet(db, visitor.sender_id) : null,
  ]);
  const name = (id: string) => {
    const p = profiles.data?.find((p) => p.user_id === id);
    return p?.display_name || p?.username || null;
  };
  function resolve(r: (typeof refs)[number]): Work | null {
    const m = meta.get(r.item_type + ":" + r.item_id);
    return m ? { itemType: r.item_type, itemId: r.item_id, title: m.title, coverUrl: m.coverUrl } : null;
  }
  const next = sagas.flatMap((s) => {
    const item = s.upcoming ?? (s.next.kind === "next" ? s.next : null);
    if (!item) return [];
    return [
      {
        saga: s.name,
        sagaId: s.sagaId,
        current: s.next.kind === "reading" ? workKey(s.next) : null,
        work: { itemType: item.itemType, itemId: item.itemId, title: item.title, coverUrl: item.coverUrl },
      },
    ];
  });
  const found =
    margins?.notes.flatMap((note) =>
      note.encounter && !note.encounter.seenAt
        ? [{ id: note.encounter.id, name: note.author.displayName || note.author.username }]
        : [],
    ) ?? [];
  return {
    day,
    index,
    found,
    memory: memory.data ? resolve(memory.data) : null,
    available: !letters.error && !choices.error,
    pet: pet?.hidden ? null : pet,
    guest: guest && visitor ? { ...guest, id: visitor.id } : null,
    contacts: followers.map((p) => ({
      id: p.userId,
      name: p.displayName || p.username,
      avatar: p.avatarUrl,
    })),
    library: (library.data ?? []).flatMap((r) => {
      const work = resolve(r);
      return work ? [{ ...work, status: r.status }] : [];
    }),
    mail: mail.map((m) => ({
      id: m.id,
      sent: m.sender_id === userId,
      name: name(m.sender_id === userId ? m.recipient_id : m.sender_id),
      body: m.body,
      opened: m.opened,
      thanked: m.thanked,
      work: resolve(m),
    })),
    next: next.sort((a, b) => Number(!!b.current) - Number(!!a.current)),
    ...digest(feed?.events ?? [], userId, now.getTime()),
    answers: answers.map((a) => ({
      own: a.user_id === userId,
      name: name(a.user_id),
      work: resolve(a),
      body: a.body,
    })),
    duel: pair.map((work) => {
      const votes = daily.filter(
        (c) => c.kind === "duel" && c.item_type === work.itemType && c.item_id === work.itemId,
      );
      return { work, count: votes.length, mine: votes.some((c) => c.user_id === userId) };
    }),
  };
}
export type HomeData = Awaited<ReturnType<typeof loadCommunity>>;
