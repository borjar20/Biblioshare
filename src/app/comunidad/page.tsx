import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getCurrentUser } from "@/lib/supabase/server";
import { loginHref } from "@/lib/auth/safe-next";
import { ClubCreateToggle } from "@/components/clubs/club-create-toggle";
import { ClubSearch } from "@/components/clubs/club-search";
import { ClubLists } from "@/components/clubs/club-lists";
import { SkeletonLine } from "@/components/ui/skeleton";
import { CompassIcon, LibraryIcon, UsersIcon } from "@/components/ui/icons";
import { SHELL_APP } from "@/lib/ui/layout";
import { People, Plaza } from "./views";
import s from "./community.module.css";

export const metadata: Metadata = { title: "Comunidad — Biblioshare" };
type Props = { searchParams: Promise<{ tab?: string; q?: string; filter?: string; page?: string }> };
export default function CommunityPage(props: Props) {
  return (
    <Suspense
      fallback={
        <div className="p-6">
          <SkeletonLine className="h-14 w-full" />
        </div>
      }
    >
      <CommunityContent {...props} />
    </Suspense>
  );
}
async function CommunityContent({ searchParams }: Props) {
  const params = await searchParams;
  const query = typeof params.q === "string" ? params.q.trim() : "";
  // Los marcadores /comunidad?q=… ya buscaban clubes antes de La plaza.
  const tab = params.tab === "personas" ? "people" : params.tab === "clubes" || query ? "clubs" : "plaza";
  const filter = params.filter === "following" || params.filter === "discover" ? params.filter : "affinity";
  const page =
    typeof params.page === "string" && /^[1-9]\d{0,3}$/.test(params.page) ? Number(params.page) : 1;
  const user = await getCurrentUser();
  if (!user) {
    const next = new URLSearchParams();
    if (tab === "people") next.set("tab", "personas");
    if (params.tab === "clubes") next.set("tab", "clubes");
    if (query) next.set("q", query);
    if (tab === "people" && filter !== "affinity") next.set("filter", filter);
    if (tab === "people" && page > 1) next.set("page", String(page));
    redirect(loginHref("/comunidad" + (next.size ? "?" + next : "")));
  }
  const t = await getTranslations("community"),
    tc = await getTranslations("club");
  return (
    <div className={`mx-auto w-full ${SHELL_APP} px-4 pb-10 sm:px-6 lg:px-8 ${s.root}`}>
      <div className={s.head}>
        <h1>{t("title")}</h1>
        <nav aria-label={t("navigationLabel")}>
          {(
            [
              ["plaza", "/comunidad", CompassIcon],
              ["people", "/comunidad?tab=personas", UsersIcon],
              ["clubs", "/comunidad?tab=clubes", LibraryIcon],
            ] as const
          ).map(([id, href, Icon]) => (
            <Link key={id} href={href} aria-current={tab === id ? "page" : undefined}>
              <Icon width={17} aria-hidden />
              {t(id)}
            </Link>
          ))}
        </nav>
        <Link className={s.action} href="/comunidad/entre-nosotros" title={t("comparisonsHint")}>
          <UsersIcon width={17} aria-hidden />
          {t("comparisons")}
        </Link>
      </div>
      {tab === "clubs" ? (
        <>
          <ClubCreateToggle
            userId={user.id}
            title={t("title")}
            createLabel={tc("create")}
            tools={
              <ClubSearch
                placeholder={tc("searchPlaceholder")}
                initialQuery={query}
                basePath="/comunidad?tab=clubes"
              />
            }
          />
          <div className={s.clubs}>
            <Suspense key={query} fallback={<SkeletonLine className="h-32" />}>
              <ClubLists query={query} community />
            </Suspense>
          </div>
        </>
      ) : (
        <Suspense key={tab} fallback={<SkeletonLine className="h-56" />}>
          {tab === "people" ? (
            <People viewer={user.id} filter={filter} query={query} page={page} />
          ) : (
            <Plaza viewer={user.id} />
          )}
        </Suspense>
      )}
    </div>
  );
}
