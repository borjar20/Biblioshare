import { getTranslations } from "next-intl/server";
import { listMyClubs, discoverPublicClubs } from "@/lib/clubs/clubs";
import { getClubUnreadCounts } from "@/lib/clubs/unread";
import { ClubCard } from "@/components/clubs/club-card";
import { EmptyState } from "@/components/ui/empty-state";
import { SearchIcon, UsersIcon } from "@/components/ui/icons";
import { CARD_GRID_COLS } from "@/lib/ui/layout";
import { agenda, updates } from "@/lib/community-queries";
import { getActivitiesProgress } from "@/lib/clubs/activities/progress";
import { formatEventDate } from "@/lib/clubs/activities/format-date";
import { UserAvatar } from "@/components/social/user-avatar";
import Link from "next/link";

// Both entry points use the same request-scoped club lists and permissions.
export async function ClubLists({ query, community = false }: { query?: string; community?: boolean }) {
  const t = await getTranslations("club");
  const [myClubs, unread, discovered] = await Promise.all([
    listMyClubs(),
    getClubUnreadCounts(),
    discoverPublicClubs(query || undefined),
  ]);
  const mine = myClubs.filter((club) => club.viewerStatus === "active");
  const invited = myClubs.filter((club) => club.viewerStatus === "invited");
  const [events, posts] = community
    ? await Promise.all([agenda(mine).catch(() => []), updates(mine).catch(() => [])])
    : [[], []];
  const current = mine.flatMap((c) => events.filter((a) => a.club.id === c.id && !a.date).slice(0, 1));
  const progress = await getActivitiesProgress(current).catch(() => null);
  const tc = await getTranslations("community");

  return (
    <>
      {invited.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="label-section">{t("myInvites")}</h2>
          <div className={community ? "divide-y divide-border" : `grid gap-3.5 ${CARD_GRID_COLS}`}>
            {invited.map((club) =>
              community ? (
                <Link
                  key={club.id}
                  href={`/club/${club.slug}`}
                  className="flex items-center justify-between gap-3 py-3 hover:text-accent-ink"
                >
                  <div className="min-w-0 wrap-anywhere">
                    <b>{club.name}</b>
                    <small className="block text-muted-foreground">
                      {t("memberCount", { count: club.memberCount })} ·{" "}
                      {t(club.visibility === "private" ? "chipPrivate" : "chipPublic")}
                    </small>
                  </div>
                  <span className="shrink-0 text-sm text-accent-ink">{t("seeInvite")} →</span>
                </Link>
              ) : (
                <ClubCard key={club.id} club={club} />
              ),
            )}
          </div>
        </section>
      )}
      <section className="flex flex-col gap-3">
        <h2 className="label-section">{t("myClubs")}</h2>
        {mine.length === 0 ? (
          <EmptyState
            variant="panel"
            glyph={<UsersIcon className="h-5 w-5" />}
            title={t("empty")}
            message={t("emptyBody")}
          />
        ) : (
          <div className={community ? "grid gap-6 sm:grid-cols-2" : `grid gap-3.5 ${CARD_GRID_COLS}`}>
            {mine.map((club) => {
              const activity = current.find((a) => a.club.id === club.id);
              const next = events.find((a) => a.club.id === club.id && a.date);
              const post = posts.find((p) => p.clubId === club.id);
              const ratio = activity && progress?.get(activity.id)?.collective;
              return (
                <div key={club.id} className="min-w-0">
                  <ClubCard club={club} unread={unread.get(club.id) ?? 0} community={community} />
                  {post && (
                    <div className="flex items-start gap-3 py-3 text-sm">
                      <UserAvatar name={post.name ?? club.name} avatarUrl={post.avatar} size={32} />
                      <p className="line-clamp-2 wrap-anywhere">
                        <b>{post.name}</b> {post.body}
                      </p>
                    </div>
                  )}
                  {activity && (
                    <Link
                      className="flex flex-col gap-1 border-y border-border py-3 text-sm hover:text-accent-ink"
                      href={activity.href}
                    >
                      <span className="text-muted-foreground">{tc("ongoing")}</span>
                      <b className="wrap-anywhere">{activity.title} →</b>
                      {ratio && (
                        <progress
                          aria-label={tc("progress")}
                          className="w-full accent-accent"
                          max={ratio.total}
                          value={ratio.done}
                        />
                      )}
                    </Link>
                  )}
                  {next?.date && (
                    <Link
                      className="flex min-h-11 flex-wrap items-center justify-between gap-2 text-sm hover:text-accent-ink"
                      href={next.href}
                    >
                      <span>
                        {formatEventDate(next.date)} {next.year} {next.time}
                      </span>
                      <b className="wrap-anywhere">{next.title} →</b>
                    </Link>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="label-section">{t("discover")}</h2>
        {discovered.length === 0 ? (
          <EmptyState
            variant="panel"
            glyph={<SearchIcon className="h-5 w-5" />}
            title={t("emptyDiscover")}
            message={query ? t("emptyDiscoverBody") : t("emptyDiscoverNoQuery")}
          />
        ) : (
          <div className={`grid gap-3.5 ${CARD_GRID_COLS}`}>
            {discovered.map((club) => (
              <ClubCard key={club.id} club={club} community={community} />
            ))}
          </div>
        )}
      </section>
    </>
  );
}
