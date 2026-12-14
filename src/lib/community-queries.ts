import "server-only";
import { createClient } from "@/lib/supabase/server";
import { readAllRows } from "@/lib/supabase/read-all-rows";
import { getFollowing, getFollowers } from "@/lib/social/follows";
import { filterUnblockedUserIds } from "@/lib/social/block-state";
import { fetchCatalogMeta } from "@/lib/pace/fetch-catalog-meta";
import { edition, workKey } from "@/lib/home/community";
import { overlaps } from "./community-overview";
import { deriveEventState } from "@/lib/clubs/activities/event-state";
import type { Club } from "@/lib/clubs/clubs";

type Client = Awaited<ReturnType<typeof createClient>>;
async function recent(db: Client, viewer: string) {
  const { data, error } = await db
    .from("passes")
    .select("user_id,item_type,item_id,status")
    .eq("user_id", viewer)
    .eq("is_active", true)
    .order("updated_at", { ascending: false })
    .limit(100);
  if (error) throw error;
  return data;
}
export async function circle(viewer: string, mode: "discover" | "following" | "affinity" | "plan", page = 1) {
  const forPlan = mode === "plan",
    discover = mode === "discover";
  const db = await createClient();
  const [following, mine, contacts] = await Promise.all([
    getFollowing(db, viewer),
    recent(db, viewer),
    forPlan ? getFollowers(db, viewer) : [],
  ]);
  const followed = new Set(following.map((x) => x.userId));
  let people = following;
  if (discover) {
    const { data, error } = await db
      .from("profiles")
      .select("user_id,username,display_name,avatar_url")
      .eq("is_public", true)
      .neq("user_id", viewer)
      .order("username")
      .limit(100);
    if (error) throw error;
    people = data
      .filter((x) => !followed.has(x.user_id))
      .map((x) => ({
        userId: x.user_id,
        username: x.username,
        displayName: x.display_name,
        avatarUrl: x.avatar_url,
      }));
  }
  const allowed = new Set(
    await filterUnblockedUserIds(
      db,
      people.map((x) => x.userId),
    ),
  );
  const visible = people.filter((x) => allowed.has(x.userId));
  const pageSize = forPlan ? 16 : 24;
  const offset = (page - 1) * pageSize;
  people = visible.slice(offset, offset + pageSize);
  const ids = people.map((p) => p.userId);
  const keys = [...new Set(mine.map((p) => p.item_id))];
  const [other, states, profiles] = await Promise.all([
    keys.length && ids.length
      ? readAllRows<(typeof mine)[number]>((from, to) =>
          db
            .from("passes")
            .select("user_id,item_type,item_id,status")
            .eq("is_active", true)
            .in("user_id", ids)
            .in("item_id", keys)
            .order("id")
            .range(from, to),
        )
      : [],
    discover && ids.length
      ? db.from("follows").select("followee_id,status").eq("follower_id", viewer).in("followee_id", ids)
      : { data: [], error: null },
    ids.length
      ? db.from("profiles").select("user_id,is_public,bio").in("user_id", ids)
      : { data: [], error: null },
  ]);
  if (states.error || profiles.error) throw states.error ?? profiles.error;
  const matches = overlaps(mine, other);
  const meta = await fetchCatalogMeta(db, {
    book: mine.filter((x) => x.item_type === "book").map((x) => x.item_id),
    movie: mine.filter((x) => x.item_type === "movie").map((x) => x.item_id),
    series: mine.filter((x) => x.item_type === "series").map((x) => x.item_id),
  });
  const readers = people.map((p) => {
    const works = (matches.get(p.userId) ?? []).flatMap((w) => {
      const info = meta.get(workKey(w));
      return info ? [{ ...w, title: info.title, coverUrl: info.coverUrl }] : [];
    });
    const profile = profiles.data?.find((x) => x.user_id === p.userId);
    return {
      ...p,
      works,
      bio: profile?.bio,
      isPublic: profile?.is_public ?? discover,
      following: followed.has(p.userId),
      pending: states.data.some((x) => x.followee_id === p.userId && x.status === "pending"),
    };
  });
  const library = mine.flatMap((x) => {
    const key = x.item_type + ":" + x.item_id;
    const info = meta.get(key);
    return info ? [{ key, type: x.item_type, title: info.title, cover: info.coverUrl }] : [];
  });
  return { readers, library, contacts, more: offset + pageSize < visible.length };
}

export async function agenda(clubs: Club[]) {
  if (!clubs.length) return [];
  const db = await createClient(),
    now = new Date(),
    today = edition(now).day;
  const { data, error } = await db
    .from("club_activities")
    .select("id,club_id,title,kind,starts_on,ends_on,starts_at,ends_at,event_state")
    .eq("status", "active")
    .in(
      "club_id",
      clubs.map((c) => c.id),
    )
    .order("created_at", { ascending: false })
    .limit(250);
  if (error) throw error;
  return data
    .flatMap((a) => {
      const club = clubs.find((c) => c.id === a.club_id);
      if (!club) return [];
      const event = a.kind === "evento";
      if (
        event &&
        (a.event_state !== "programado" ||
          deriveEventState({ eventState: a.event_state, startsAt: a.starts_at, endsAt: a.ends_at }, now) ===
            "finalizado")
      )
        return [];
      const date = event && a.starts_at ? edition(new Date(a.starts_at)).day : a.starts_on;
      if (event && !a.starts_at && date && date < today) return [];
      if (!event && a.ends_on && a.ends_on < today) return [];
      const time =
        event && a.starts_at
          ? new Intl.DateTimeFormat("es-ES", {
              timeZone: "Europe/Madrid",
              hour: "2-digit",
              minute: "2-digit",
            }).format(new Date(a.starts_at))
          : null;
      return [
        {
          id: a.id,
          kind: a.kind,
          club,
          title: a.title,
          href: "/club/" + club.slug + "/" + (event ? "evento" : "actividad") + "/" + a.id,
          date: date && (event ? date >= today : date > today) ? date : null,
          year: date && date.slice(0, 4) !== today.slice(0, 4) ? date.slice(0, 4) : null,
          time,
        },
      ];
    })
    .sort((a, b) => ((a.date ?? "z") + (a.time ?? "")).localeCompare((b.date ?? "z") + (b.time ?? "")));
}

export async function updates(clubs: Club[]) {
  if (!clubs.length) return [];
  const db = await createClient();
  const { data } = await db
    .from("club_posts")
    .select("club_id,body,author_id")
    .in(
      "club_id",
      clubs.map((x) => x.id),
    )
    .eq("kind", "text")
    .order("created_at", { ascending: false })
    .limit(100);
  if (!data?.length) return [];
  const authors = await db
    .from("profile_identities")
    .select("user_id,username,display_name,avatar_url")
    .in("user_id", [...new Set(data.map((x) => x.author_id))]);
  return data.flatMap((post) => {
    const p = authors.data?.find((x) => x.user_id === post.author_id);
    return p && post.body
      ? [
          {
            clubId: post.club_id,
            name: p.display_name || p.username,
            avatar: p.avatar_url,
            body: post.body.slice(0, 180),
          },
        ]
      : [];
  });
}
