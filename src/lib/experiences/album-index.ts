import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { ExperiencePreview, MomentKind } from "./types";
import { parseJournal } from "./journal";
export type AlbumIndex = {
  looks: Record<string, { ink: number; crop: number; picture: boolean }>;
  stamps: Partial<
    Record<MomentKind, { id: string; title: string; date: string }>
  >;
  locations: Record<string, { lat: number; lng: number }>;
};
export async function albumIndex(
  items: ExperiencePreview[],
): Promise<AlbumIndex> {
  const client = await createClient();
  const places = [
    ...new Set(
      items.flatMap((e) =>
        e.moments.flatMap((m) => (m.placeId ? [m.placeId] : [])),
      ),
    ),
  ];
  const [index, locations] = await Promise.all([
    client.rpc("experience_album_index", { p_ids: items.map((e) => e.id) }),
    places.length
      ? client.from("places").select("id,lat,lng").in("id", places)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (index.error) throw index.error;
  if (locations.error) throw locations.error;
  const raw = index.data as unknown as AlbumIndex;
  const looks: AlbumIndex["looks"] = {};
  for (const [id, value] of Object.entries(raw.looks ?? {})) {
    const { ink, crop, picture } = parseJournal(value);
    looks[id] = { ink, crop, picture };
  }
  return {
    looks,
    stamps: raw.stamps ?? {},
    locations: Object.fromEntries(
      (locations.data ?? []).map(({ id, lat, lng }) => [id, { lat, lng }]),
    ),
  };
}
