"use server";
import { createClient } from "@/lib/supabase/server";
import { getLibraryItems } from "@/lib/library/get-library-items";
export async function searchJournalWorks(query: string) {
  if (typeof query !== "string" || query.length > 100) return [];
  const client = await createClient();
  const {
    data: { user },
  } = await client.auth.getUser();
  if (!user) return [];
  return (await getLibraryItems(client, user.id, { search: query.trim() }))
    .slice(0, 12)
    .map(({ title, itemId, itemType, coverUrl }) => ({
      id: itemId,
      type: itemType,
      title,
      coverUrl,
    }));
}
