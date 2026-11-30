import type { ExperienceReview } from "@/lib/experiences/types";

/** Reseña que el relato enseña bajo un momento: la propia si tiene texto; si no, la más
 *  reciente con texto entre las que el lector puede leer (la RLS ya filtró `reviews`). */
export function featuredReview(reviews: ExperienceReview[], momentId: string): ExperienceReview | null {
  const withText = reviews.filter(r => r.momentId === momentId && Boolean(r.body?.trim()));
  return withText.find(r => r.isAuthor)
    ?? [...withText].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))[0]
    ?? null;
}
