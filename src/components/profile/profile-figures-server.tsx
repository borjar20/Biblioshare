import { createClient } from "@/lib/supabase/server";
import { getLibraryStats } from "@/lib/library/get-library-stats";
import { getProfileRating } from "@/lib/profile/figures";
import { FiguresView } from "./profile-figures";

export async function ProfileFigures({ userId }: { userId: string }) {
  const supabase = await createClient();
  const [stats, rating] = await Promise.all([
    getLibraryStats(supabase, userId).catch((error) => {
      console.error("getLibraryStats failed", error);
      return null;
    }),
    getProfileRating(supabase, userId).catch((error) => {
      console.error("getProfileRating failed", error);
      return { average: null, count: 0 };
    }),
  ]);
  return stats ? <FiguresView stats={stats} rating={rating} /> : null;
}
