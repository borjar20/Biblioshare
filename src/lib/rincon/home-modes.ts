import type { SorteoPool } from "./get-sorteo-pool";
import type { createClient } from "@/lib/supabase/server";
import { getFollowedSagas } from "@/lib/sagas/get-followed-sagas";
import { workKey } from "@/lib/home/community";
import { getTranslations } from "next-intl/server";

// Los modos son filtros de la misma balda. No cambian el muestreo, las
// probabilidades, la tirada clásica ni las colecciones del usuario.
export async function withHomeModes(
  db: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  pool: SorteoPool,
) {
  if (!pool.items.length) return pool;
  const [t, sagas, following, letters, history] = await Promise.all([
    getTranslations("homeLive"),
    getFollowedSagas(db, userId),
    db.from("follows").select("followee_id").eq("follower_id", userId).eq("status", "accepted").limit(100),
    db.from("home_letters").select("item_type,item_id").eq("recipient_id", userId),
    db
      .from("passes")
      .select("item_type,item_id,status")
      .eq("user_id", userId)
      .in("status", ["dropped", "completed"])
      .order("updated_at", { ascending: false })
      .limit(150),
  ]);
  const ids = following.data?.map((x) => x.followee_id) ?? [];
  const shared = ids.length
    ? await db
        .from("passes")
        .select("item_type,item_id")
        .eq("status", "planned")
        .eq("is_active", true)
        .eq("is_public", true)
        .in("user_id", ids)
    : { data: [] };
  const key = (r: { item_type: string; item_id: string }) => r.item_type + ":" + r.item_id;
  const next = new Set(
    sagas.flatMap((s) =>
      s.upcoming ? [workKey(s.upcoming)] : s.next.kind === "next" ? [workKey(s.next)] : [],
    ),
  );
  const other = new Set((shared.data ?? []).map(key));
  const recommended = new Set((letters.data ?? []).map(key));
  const retry = new Set(history.data?.filter((h) => h.status === "dropped").map(key));
  const last = history.data?.find((h) => h.status === "completed")?.item_type;
  const modes = [
    { id: "friends", name: t("friends"), keys: other },
    { id: "letters", name: t("letters"), keys: recommended },
    { id: "retry", name: t("retry"), keys: retry },
    { id: "saga", name: t("saga"), keys: next },
    {
      id: "pet",
      name: t("petPick"),
      keys: new Set(pool.items.filter((i) => i.fresh && i.itemType === last).map(workKey)),
    },
  ].filter((m) => pool.items.some((i) => m.keys.has(workKey(i))));
  return {
    items: pool.items.map((i) => ({
      ...i,
      collectionIds: [...i.collectionIds, ...modes.filter((m) => m.keys.has(workKey(i))).map((m) => m.id)],
    })),
    collections: [...pool.collections, ...modes.map(({ id, name }) => ({ id, name }))],
  };
}
