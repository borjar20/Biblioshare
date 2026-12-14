import "./live.css";
import "./desk.css";
import { Suspense } from "react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { buttonVariants } from "@/components/ui/button";
import { homeFeed } from "@/lib/home/queries";
import { HomeCommunity } from "@/components/home/home-community";
import { parseFeedFilter, type FeedFilter } from "@/lib/social/feed";
import { getFollowCounts } from "@/lib/social/follows";
import { getOwnProfile } from "@/lib/profile/get-profile-by-username";
import { StatsRail } from "@/components/stats/stats-rail";
import { TodayBlock } from "@/components/stats/today-block";
import { FeedFilters } from "@/components/social/feed-filters";
import { ThoughtComposerInline } from "@/components/social/thought-composer-inline";
import { FeedList } from "@/components/social/feed-list";
import { PendingJointInvites } from "@/components/social/pending-joint-invites";
import { getPendingJointInvites } from "@/lib/social/joint-viewings";
import { FeedListSkeleton } from "@/components/social/feed-skeleton";
import { TodayBlockSkeleton } from "@/components/stats/today-skeleton";
import { HomeWrapUpCover, WrapUpCoverSkeleton } from "@/components/wrap-ups/wrap-up-entry";
// Sin adornos: la marca dice que el carácter lo ponen la serif y el color, no
// los brillitos — fuera el SparklesIcon que decoraba la landing.
import { Skeleton } from "@/components/ui/skeleton";
import releaseStyles from "@/components/releases/releases.module.css";
import { SHELL_HOME } from "@/lib/ui/layout";
import { HomeRail } from "@/components/home/home-rail";
import { HomeSmallSkeleton } from "@/components/home/home-skeleton";
import { HomeDrawTile } from "@/components/home/home-draw-tile";
import { ThisWeekReleases, PublicReleaseFan } from "@/components/releases/this-week-releases";

// Sin `instant = false` (#476): el boundary de la ruta es `loading.tsx`, que
// espeja esta estructura — el shell estático es ese esqueleto y todo lo de aquí
// (que cuelga entero de la sesión) llega por streaming debajo de él.
// Inicio = el feed (§IA del rediseño Paper). El panel de estadísticas que vivía
// aquí en una pestaña se mudó a Perfil › Panel, que es donde tiene sentido:
// es privado y es tuyo.
export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ filtro?: string }>;
}) {
  const { filtro } = await searchParams;
  const t = await getTranslations();
  // `getCurrentUser()` está memoizada por petición: AppShell ya la ha llamado
  // al pintar el chrome, así que aquí no hay un segundo viaje de red al
  // servidor de auth (issue #283).
  const user = await getCurrentUser();

  if (!user) {
    return (
      <div className="mx-auto w-full max-w-[1200px] flex-1 px-5 py-7 sm:px-8 lg:px-10">
        <div className={releaseStyles.hero}>
          <div>
            <h1 className={releaseStyles.heroTitle}>{t("home.tagline")}</h1>
            <p className={releaseStyles.heroCopy}>{t("home.publicIntro")}</p>
            <div className="mt-6 flex flex-wrap items-center gap-4">
              <Link href="/signup" className={buttonVariants("primary", "px-6")}>{t("home.cta")}</Link>
              <Link href="/novedades" className="inline-flex min-h-11 items-center text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground">{t("home.exploreReleases")}</Link>
            </div>
          </div>
          <Suspense fallback={<Skeleton className={`${releaseStyles.fanSkeleton} rounded-card`} />}><PublicReleaseFan /></Suspense>
        </div>
        <Suspense fallback={<div className="grid gap-3 sm:grid-cols-2"><Skeleton className="h-36 rounded-card" /><Skeleton className="h-36 rounded-card" /><Skeleton className="h-36 rounded-card" /><Skeleton className="h-36 rounded-card" /></div>}><ThisWeekReleases wide /></Suspense>
        <p className="mt-6 border-t border-border pt-5 text-sm text-muted-foreground">{t("home.publicFootnote")}</p>
      </div>
    );
  }

  const filter = parseFeedFilter(filtro);
  const supabase = await createClient();

  // Shell inmediato (título + contador + filtros); el feed —la consulta lenta—
  // llega por streaming detrás de su <Suspense> (Fase B). El contador de
  // seguidos y el nombre del saludo son lecturas ligeras, se esperan aquí; el
  // rail hace las suyas por su cuenta, detrás de su propio boundary.
  const [counts, profile] = await Promise.all([
    getFollowCounts(supabase, user.id),
    getOwnProfile(user.id),
  ]);

  const hour = Number(new Intl.DateTimeFormat("es", { timeZone: "Europe/Madrid", hour: "2-digit", hourCycle: "h23" }).format(new Date()));
  const period = hour < 6 || hour >= 20 ? "night" : hour < 14 ? "morning" : "afternoon";

  // Inicio de tres áreas: PERSONAL · FEED · STATS (consumir → socializar →
  // medir). El reflow por breakpoint lo hace `.home-grid` con grid-template-
  // areas (globals.css); aquí solo va el marcado, con `data-area` por columna.
  // El orden del DOM (personal → feed → stats) NO fija el orden visual: en móvil
  // las stats se cuelan entre lo personal y el feed, y en tablet el feed baja a
  // ancho completo. Un solo <h1> visible (el saludo), a todos los tamaños:
  // sustituye al par saludo-escritorio / "Novedades"-móvil de antes.
  return (
    <div className={`mx-auto flex w-full ${SHELL_HOME} flex-1 flex-col px-5 pt-[18px] pb-[22px] lg:px-7 lg:pt-[26px]`}>
      <div className="live-header">
        <div className="home-greeting pb-3.5 md:pb-4">
          <h1 className="font-serif text-2xl font-semibold tracking-tight md:text-[30px] md:leading-none">
            {t(`homeLive.${period}`, { name: profile?.displayName || profile?.username || "" })}
          </h1>
          {profile?.username && (
            <p className="home-greeting-meta mt-1 font-mono text-[12px] text-muted-foreground md:mt-[5px] md:text-[12.5px]">
              {`@${profile.username} · ${t("feed.followingPeople", { count: counts.following })}`}
            </p>
          )}
        </div>

        <div className="live-home" data-period={period}>
          <Suspense fallback={<div className="live-loading"><TodayBlockSkeleton /></div>}>
            <TodayBlock userId={user.id} />
          </Suspense>
          <Suspense fallback={null}><HomeCommunity key={user.id} userId={user.id} /></Suspense>
        </div>
      </div>
      <div className="home-grid live-grid">
        {/* Estanterías personales. El registro vive sobre la rejilla. */}
        <HomeRail area="personal" className="home-personal">
          {/* Portada del wrap-up: alto reservado en el fallback (CLS, #284). */}
          <Suspense fallback={<WrapUpCoverSkeleton />}>
            <HomeWrapUpCover />
          </Suspense>
          <div id="home-side-personal" />
          <div className="home-week-boundary"><Suspense fallback={<HomeSmallSkeleton />}><ThisWeekReleases expandable /></Suspense></div>
          {/* Sin fallback: ocupa el hueco libre de la fila de «Sale esta
              semana», cuyo alto ya está reservado, así que no empuja nada. */}
          <Suspense fallback={null}><HomeDrawTile userId={user.id} /></Suspense>
        </HomeRail>

        {/* FEED: compartir un pensamiento + filtros + actividad de tu gente. */}
        <div data-area="feed">
          {/* Compositor de «Pensamiento» (Fase 4), desplegado a ancho completo
              de la columna: escribir es la acción de cabecera del feed, así que
              va abierto, no tras un botón + modal. */}
          <div className="home-feed-composer pb-3.5">
            <ThoughtComposerInline />
          </div>

          {/* Rótulo de sección ("Actividad de tu gente") + chips de filtro en
              una línea. El rótulo es la cabecera del feed en todos los tamaños,
              ya no solo en escritorio: el feed es ahora su propia columna/área. */}
          <div className="home-feed-tools mb-4 flex items-baseline justify-between gap-4 lg:mb-3.5">
            <span className="label-section">{t("feed.sectionTitle")}</span>
            <FeedFilters filter={filter} />
          </div>

          <Suspense key={filter ?? "all"} fallback={<FeedListSkeleton count={4} />}>
            <FeedSection filter={filter} userId={user.id} />
          </Suspense>
        </div>

        {/* Estadísticas y edición semanal. */}
        <HomeRail area="stats">
          <div id="home-side-stats" />
          <Suspense fallback={<HomeSmallSkeleton stats />}>
            <StatsRail userId={user.id} />
          </Suspense>
          {/* La misma tarjeta del Sorteo, para cuando la crónica llena la fila
              de «Sale esta semana»: entonces va a media fila junto a «Tu
              semana». El CSS pinta una u otra; la cola sale de la misma
              lectura memoizada. */}
          <Suspense fallback={null}><HomeDrawTile userId={user.id} /></Suspense>
        </HomeRail>
      </div>
    </div>
  );
}

// El feed: la consulta pesada, aislada en su propio boundary para que el shell
// pinte sin esperarla. Las invitaciones a visionados conjuntos sin contestar
// (#1224) viajan en el MISMO boundary, en paralelo: si tuvieran uno propio
// empujarían el feed al llegar (el CLS de #284). Solo en la vista «Todo».
async function FeedSection({
  filter,
  userId,
}: {
  filter?: FeedFilter;
  userId: string;
}) {
  const supabase = await createClient();
  const [feedPage, invites] = await Promise.all([
    homeFeed(userId,filter),
    filter
      ? Promise.resolve([])
      : getPendingJointInvites(supabase, userId).catch((error) => {
          // Un fallo aquí no debe tumbar el feed: sin bloque, y el aviso de la
          // campana sigue llevando a la invitación.
          console.error("getPendingJointInvites failed", error);
          return [];
        }),
  ]);

  return (
    <>
      {invites.length > 0 && <PendingJointInvites invites={invites} variant="home" />}
      <FeedList
        initialEvents={feedPage.events}
        initialCursor={feedPage.nextCursor}
        initialKnownUsernames={feedPage.knownUsernames}
        filter={filter}
        viewerLoggedIn={true}
      />
    </>
  );
}
