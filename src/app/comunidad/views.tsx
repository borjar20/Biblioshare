import Link from "next/link";
import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { HomeCover } from "@/components/home/home-cover";
import { UserAvatar } from "@/components/social/user-avatar";
import { FollowButton } from "@/components/social/follow-button";
import { PeopleResults } from "@/app/buscar/people-results";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { SkeletonLine } from "@/components/ui/skeleton";
import { CommentIcon } from "@/components/ui/icons";
import { listMyClubs } from "@/lib/clubs/clubs";
import { proposeHref } from "@/lib/clubs/activities/propose-url";
import { formatDayMonth, formatEventDate } from "@/lib/clubs/activities/format-date";
import { itemHref } from "@/lib/catalog/item-href";
import { workKey } from "@/lib/home/community";
import { homeFeed } from "@/lib/home/queries";
import { circle, agenda } from "@/lib/community-queries";
import { discussions, popular } from "@/lib/community-overview";
import { Plan } from "./plan";
import s from "./community.module.css";

type DirectoryProps = { viewer: string; filter: "affinity" | "discover" | "following"; page: number };
export async function People({ query, ...props }: DirectoryProps & { query: string }) {
  const t = await getTranslations("community");
  return (
    <>
      <div className={s.tools}>
        <form key={query} action="/comunidad" className="flex min-w-0 flex-1 items-center gap-2 sm:max-w-md">
          <input type="hidden" name="tab" value="personas" />
          <Input
            aria-label={t("findPeople")}
            type="search"
            name="q"
            defaultValue={query}
            placeholder={t("searchPeoplePlaceholder")}
            maxLength={160}
            className="min-h-11 w-full min-w-0"
          />
          <Button type="submit" className="min-h-11">
            {t("searchPeople")}
          </Button>
        </form>
        <nav aria-label={t("filters")}>
          {(["affinity", "following", "discover"] as const).map((x) => (
            <Link
              key={x}
              aria-current={!query && props.filter === x ? "page" : undefined}
              href={"/comunidad?tab=personas" + (x === "affinity" ? "" : "&filter=" + x)}
            >
              {t(x)}
            </Link>
          ))}
        </nav>
      </div>
      <Suspense key={query || props.filter + props.page} fallback={<SkeletonLine className="h-24" />}>
        {query ? <PeopleResults query={query} /> : <Directory {...props} />}
      </Suspense>
    </>
  );
}
async function Directory({ viewer, filter, page }: DirectoryProps) {
  const t = await getTranslations("community");
  const data = await circle(viewer, filter, page).catch(() => null);
  if (!data) return <p>{t("unavailable")}</p>;
  const readers = data.readers;
  const href = (n: number) => "/comunidad?tab=personas&filter=" + filter + "&page=" + n;
  if (!readers.length && page > 1)
    return (
      <Link className={s.action} href={href(1)}>
        {t("firstPage")}
      </Link>
    );
  if (filter === "affinity") readers.sort((a, b) => b.works.length - a.works.length);
  if (!readers.length)
    return (
      <p>
        {t("newPeople")}{" "}
        <Link href="/comunidad?tab=personas&filter=discover" className={s.action}>
          {t("discover")} →
        </Link>
      </p>
    );
  return (
    <>
      {readers.map((p) => {
        const name = p.displayName || p.username;
        const first = p.works[0];
        return (
          <article className={s.reader} key={p.userId}>
            <Link className={s.person} href={"/u/" + p.username}>
              <UserAvatar name={name} avatarUrl={p.avatarUrl} size={46} />
              <span>
                <b>{name}</b>
                <small>@{p.username}</small>
              </span>
            </Link>
            <div>
              {first ? (
                <>
                  <h3>
                    {t(first.bothPlanned ? "planned" : first.bothReading ? "together" : "shared", {
                      title: first.title,
                    })}
                  </h3>
                  <small>{t("common", { count: p.works.length })}</small>
                </>
              ) : (
                <small className="line-clamp-2">{p.bio || t("noMatch")}</small>
              )}
              {p.following && (
                <Link className={s.action} href={"/comunidad/entre-nosotros?con=" + p.userId}>
                  {t("compare")} →
                </Link>
              )}
            </div>
            <div className={s.books}>
              {p.works.slice(0, 3).map((w) => (
                <Link
                  key={workKey(w)}
                  href={itemHref(w.itemType, w.itemId)}
                  className={s.cover}
                  aria-label={w.title}
                >
                  <HomeCover title={w.title} url={w.coverUrl} sizes="70px" />
                </Link>
              ))}
            </div>
            <div className={s.controls}>
              <FollowButton
                targetUserId={p.userId}
                targetIsPublic={p.isPublic}
                state={p.following ? "accepted" : p.pending ? "pending" : "none"}
                viewerLoggedIn
              />
              <Link className={s.action} href={"/u/" + p.username}>
                {t("profile")} →
              </Link>
            </div>
          </article>
        );
      })}
      <small>{t("sample")}</small>
      <div className={s.line}>
        {page > 1 && (
          <Link className={s.action} href={href(page - 1)}>
            ← {t("prev")}
          </Link>
        )}
        {data.more && (
          <Link className={s.action} href={href(page + 1)}>
            {t("nextPage")} →
          </Link>
        )}
      </div>
    </>
  );
}

export async function Plaza({ viewer }: { viewer: string }) {
  const t = await getTranslations("community");
  const [feed, calendar, data] = await Promise.all([
    homeFeed(viewer).catch(() => null),
    listMyClubs()
      .then((all) => all.filter((c) => c.viewerStatus === "active"))
      .then(async (clubs) => ({ clubs, plans: await agenda(clubs).catch(() => null) }))
      .catch(() => null),
    circle(viewer, "plan").catch(() => null),
  ]);
  const { clubs, plans } = calendar ?? { clubs: [], plans: null };
  const posts = discussions(feed?.events ?? []);
  const chart = popular(feed?.events ?? [], viewer);
  const lead = plans?.[0],
    post = posts[0];
  const pair = data?.readers
    .flatMap((p) => p.works.filter((w) => w.bothPlanned).map((w) => ({ p, w })))
    .find(({ p }) => data.contacts.some((c) => c.userId === p.userId));
  const title = lead?.title ?? pair?.w.title ?? post?.title ?? t("meet");
  const action = lead?.href ?? (post ? "/post/" + post.post : "/comunidad?tab=clubes");
  const host = lead?.club.name ?? pair?.p.displayName ?? pair?.p.username ?? post?.name;
  const text = lead
    ? [
        lead.date ? [formatEventDate(lead.date), lead.year].filter(Boolean).join(" ") : t("ongoing"),
        lead.time,
      ]
        .filter(Boolean)
        .join(" · ")
    : pair
      ? t("pending", { name: host! })
      : (post?.excerpt ?? (post ? t("comments", { count: post.comments }) : t("meetHint")));
  const plan = (label?: string) =>
    data && (
      <Plan
        viewer={viewer}
        library={data.library}
        contacts={data.contacts}
        initialPerson={pair?.p.userId}
        initialWork={pair && workKey(pair.w)}
        label={label}
      />
    );
  const date = new Intl.DateTimeFormat("es-ES", {
    day: "numeric",
    month: "short",
    timeZone: "Europe/Madrid",
  });
  const featured = !lead && pair;
  return (
    <>
      <section className={s.hero}>
        <div className={s.screen} aria-hidden="true">
          <div />
        </div>
        <div className={s.copy}>
          {host && (
            <div className={s.person}>
              {!lead && (
                <UserAvatar
                  size={30}
                  name={host}
                  avatarUrl={pair ? pair.p.avatarUrl : (post?.avatar ?? null)}
                />
              )}
              {host}
            </div>
          )}
          <h2>{title}</h2>
          <p>{text}</p>
          {featured ? (
            plan(t("invitePerson", { name: host! }))
          ) : (
            <Link className={s.cta} href={action}>
              {t(lead ? "seePlan" : post ? "read" : "clubsLink")} →
            </Link>
          )}
        </div>
      </section>
      <div className={s.columns}>
        <section>
          <div className={s.line}>
            <h2>{t("conversations")}</h2>
            <Link href="/" className={s.action}>
              {t("more")} →
            </Link>
          </div>
          {!posts.length && (
            <p>
              {t(feed ? "waiting" : "unavailable")}{" "}
              <Link className={s.action} href="/comunidad?tab=personas&filter=discover">
                {t("findPeople")} →
              </Link>
            </p>
          )}
          {posts.slice(0, 4).map((p) => (
            <Link className={s.thread} key={p.post} href={"/post/" + p.post}>
              <div>
                <div className={s.person}>
                  <UserAvatar size={29} name={p.name} avatarUrl={p.avatar} />
                  <b>{p.name}</b>
                  <small>{date.format(new Date(p.date))}</small>
                </div>
                <h3>{p.title}</h3>
                {(p.excerpt || p.spoiler) && <p>{p.spoiler ? t("spoiler") : p.excerpt}</p>}
                <span className={s.note}>
                  <CommentIcon width={15} aria-hidden />
                  {t("comments", { count: p.comments })}
                </span>
              </div>
              <span className={s.cover}>
                <HomeCover title={p.title} url={p.cover} sizes="80px" />
              </span>
            </Link>
          ))}
          {chart.length > 0 && (
            <div className={s.chart}>
              <h2>{t("circle")}</h2>
              <div className={s.books}>
                {chart.map((w) => (
                  <Link key={workKey(w)} href={itemHref(w.itemType, w.itemId)} aria-label={w.title}>
                    <span className={s.cover}>
                      <HomeCover title={w.title} url={w.cover} sizes="90px" />
                    </span>
                    <small>{t("readers", { count: w.count })}</small>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </section>
        <section>
          <div className={s.line}>
            <h2>{t("plans")}</h2>
            {!featured && plan()}
          </div>
          {!plans?.length && <p>{t(plans ? "emptyPlans" : "unavailable")}</p>}
          {plans?.slice(0, 5).map((a) => {
            const day = a.date && formatDayMonth(a.date);
            return (
              <Link key={a.href} className={s.event} href={a.href}>
                <span>
                  {day ? (
                    <>
                      {day.month}
                      <strong>{day.day}</strong>
                      {a.year}
                    </>
                  ) : (
                    t("ongoing")
                  )}
                </span>
                <div>
                  <small>
                    {a.club.name}
                    {a.time && " · " + a.time}
                  </small>
                  <h3>{a.title}</h3>
                </div>
                →
              </Link>
            );
          })}
          {clubs?.length ? (
            <details className={s.propose}>
              <summary>{t("invite")}</summary>
              {clubs.map((c) => (
                <Link key={c.id} href={proposeHref(c.slug)} className={s.action}>
                  {t("clubPlan", { club: c.name })} →
                </Link>
              ))}
            </details>
          ) : (
            <Link href="/comunidad?tab=clubes" className={s.action}>
              {t("clubsLink")} →
            </Link>
          )}
          {pair && !featured && (
            <>
              <h2>{t("match")}</h2>
              <Link className={s.thread} href={"/comunidad/entre-nosotros?con=" + pair.p.userId}>
                <div>
                  <h3>{pair.w.title}</h3>
                  <p>{t("pending", { name: pair.p.displayName || pair.p.username })}</p>
                  <span className={s.action}>{t("compare")} →</span>
                </div>
                <span className={s.cover}>
                  <HomeCover title={pair.w.title} url={pair.w.coverUrl} sizes="68px" />
                </span>
              </Link>
            </>
          )}
        </section>
      </div>
    </>
  );
}
