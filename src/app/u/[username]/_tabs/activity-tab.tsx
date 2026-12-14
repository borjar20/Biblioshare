import { cache } from "react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { getFeed } from "@/lib/social/feed";
import { ProfileWall } from "@/components/profile/profile-wall";
import { EmptyState } from "@/components/ui/empty-state";
import { UsersIcon } from "@/components/ui/icons";
import { buttonVariants } from "@/components/ui/button";

// React reutiliza la precarga únicamente dentro de la petición del visitante.
export const profileActivity = cache(async (userId: string, viewerId: string | null) =>
  getFeed(await createClient(), viewerId, { actorId: userId, profileWall: true }),
);

// Actividad — la cara pública del perfil (frames A/D). Es el mismo feed que ve
// un visitante, sin ramas por rol (plan 05, P5): un no-seguidor de un perfil
// público ve también las sesiones. La privacidad la decide el interruptor de
// perfil privado, que corta antes de llegar aquí.
export async function ActivityTab({
  userId,
  viewerId,
  isOwner,
}: {
  userId: string;
  viewerId: string | null;
  isOwner: boolean;
}) {
  const [page, t] = await Promise.all([profileActivity(userId, viewerId), getTranslations("profile")]);

  if (page.events.length === 0) {
    return (
      <EmptyState
        glyph={<UsersIcon className="h-7 w-7" />}
        title={t("activityEmptyTitle")}
        message={isOwner ? t("activityEmptyOwn") : t("activityEmpty")}
        action={
          isOwner ? (
            <Link href="/buscar" className={buttonVariants("primary")}>
              {t("activityEmptyCta")}
            </Link>
          ) : undefined
        }
      />
    );
  }

  return (
    <ProfileWall
      actorId={userId}
      initialEvents={page.events}
      initialCursor={page.nextCursor}
      initialKnownUsernames={page.knownUsernames}
      viewerLoggedIn={!!viewerId}
    />
  );
}
