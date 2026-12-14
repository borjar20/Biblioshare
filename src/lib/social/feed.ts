import type { createClient } from "@/lib/supabase/server";
import { isWallCoverVerb } from "@/lib/profile/wall";
import type { ItemType } from "@/lib/catalog/types";
import type { AnchorRef, AnchorType } from "@/lib/catalog/anchor";
import { UNTITLED_FALLBACK } from "@/lib/catalog/untitled";
import type { MediaStatus } from "@/lib/library/types";
import { passPercent } from "@/lib/library/progress";
import type { PostKind } from "./post-actions";
import type {ExperiencePreview} from "@/lib/experiences/types";
import {getExperiencePreviews} from "@/lib/experiences/queries";
import type {ShareSummary} from "@/lib/wrap-ups/types";
import {isWrapUpRow,loadWrapUpShares} from "./feed-wrap-ups";
import {
  emptyReactions,
  type InteractionComment,
  type ReactionsByEmoji,
} from "./interactions";
import { getInteractionSummary, getModeratableIds } from "./get-interaction-summary";
import { resolveKnownMentions } from "./resolve-mentions";
import { getClubActivityEvents, type ClubFeedEvent } from "./club-feed";
import type { PersonGroupEntry } from "./group-feed-entries";
import {
  compareEntries,
  cursorSourceFilter,
  FEED_SOURCE_COLUMNS,
  isAfterCursor,
  makeCursor,
  parseCursor,
  type OrderableEntry,
} from "./feed-order";

// Feed de actividad social (posts como capa canónica). Antes esto era un
// fan-out on-read sobre seis tablas fuente; ahora lee UNA tabla, `posts`
// (kind = thought|finished|progressed|started|dropped|watched), y mezcla la
// actividad de club como segunda fuente. El feed ordena por fecha de
// PUBLICACIÓN (`posts.created_at`), no por la fecha semántica backdateada: un
// terminado marcado «la semana pasada» aparece al publicarlo. Cada post es su
// propia tarjeta — sin agrupación de presentación, así que el cursor keyset es
// trivial `(created_at, id)` y el corte de página es un `slice(pageSize)`.

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

export type FeedVerb =
  // "added" ya no lo emite ningún post (añadir a la biblioteca no publica);
  // se conserva en la unión porque `shared-activity.ts` (compartir a un club,
  // Bloque F) sigue derivando previews desde las tablas fuente legadas.
  | "added"
  | "progressed"
  | "finished"
  | "rated"
  | "reviewed"
  | "watchedEpisode"
  | "started"
  | "dropped"
  | "thought"
  // Visionado conjunto (#1220): un post `joint`, tarjeta propia.
  | "joint";

export type FeedEpisode = { season: number; episode: number; title: string | null; rating: number | null };

export type FeedEvent = {
  id: string; // `posts:${postId}` en el feed; etiqueta de fuente en previews legadas
  // El id estable del post → ruta propia `/post/[id]` (deep-link de
  // notificaciones y superficie de lectura). Opcional: solo lo llevan los
  // eventos que salen de una fila `posts` (el feed). Las previews legadas
  // (`shared-activity`, que derivan de pases/sesiones/reseñas sin post) lo
  // omiten.
  postId?: string;
  // El `kind` crudo del post. El despacho de tarjeta (feed-item.tsx) enruta por
  // aquí; `verb` es una vista derivada de `kind`+reseña que conservan las
  // tarjetas existentes. Opcional por el mismo motivo que `postId`.
  kind?: PostKind;
  actorId: string;
  actorUsername: string;
  actorDisplayName: string | null;
  actorAvatarUrl: string | null;
  verb: FeedVerb;
  // itemType/itemId/itemTitle/itemCoverUrl/itemSubtitle: comunes a las tarjetas
  // de catálogo. Para "thought" el ancla real (polimórfica, puede ser
  // saga/persona) vive en `thought.anchor` — ItemType no puede representar
  // saga/persona, así que en esos casos itemType lleva un valor INERTE Y
  // POTENCIALMENTE FALSO (itemType:"book" con itemId = uuid de la saga). El
  // despacho del feed enruta verb:"thought" a su propia tarjeta ANTES de que
  // nada lea este par.
  itemType: ItemType;
  itemId: string;
  itemTitle: string;
  itemCoverUrl: string | null;
  itemSubtitle: string | null;
  // Año de la obra y, en series, cuántas temporadas tiene. Los pinta la línea de
  // datos del hito (`MilestoneCard`); null en sagas/personas o si el catálogo no
  // lo sabe.
  itemYear?: number | null;
  itemSeasons?: number | null;
  // Solo hitos (`started`/`dropped`) del feed y con sesión: qué tiene QUIEN MIRA
  // con esa obra y qué seguidos suyos también la llevan. Depende de la sesión
  // (regla #437): nunca se cachea. Ausente en el resto.
  viewerContext?: MilestoneViewerContext | null;
  // Estado del pase; lo informaba el verbo "added" (legado, sin uso en posts).
  entryStatus: MediaStatus | null;
  // Solo "added" (legado): pertenencia del visitante, resuelta por página.
  viewerHasActivePass?: boolean;
  // Autor o admin/moderador global: puede borrar el post. Resuelto por página en
  // un batch (`moderatable_target_ids('post', …)`), nunca un RPC por tarjeta.
  viewerCanDelete?: boolean;
  // Fecha de publicación (`posts.created_at`). Sirve al «hace x» de la tarjeta y
  // a las cabeceras de día del perfil. Con posts, orderDate === sortDate ===
  // eventDate: una sola columna timestamptz, sin la antigua sustitución de
  // `sessionRelativeBasis` (el feed ordena por publicación). Se conservan las
  // tres para no reescribir `shared-activity.ts` ni la unión `FeedEntry`.
  eventDate: string;
  orderDate: string;
  sortDate: string;
  rating: number | null;
  reviewExcerpt: string | null;
  // La reseña (pase o episodio) está marcada «Contiene spoiler»: la tarjeta la
  // tapa con SpoilerGate. Solo UI — el extracto viaja igual (quien mira puede
  // leerlo), mismo criterio que `progress.note.isSpoiler`.
  reviewIsSpoiler: boolean;
  episode: { season: number; episode: number; title: string | null } | null;
  // Solo posts `watched`: los episodios de esa serie que el autor marcó ese
  // mismo día (el post es el día, colgado del primero), cada uno con SU nota,
  // ordenados y sin duplicados. Ausente en el resto.
  episodes?: FeedEpisode[] | null;
  // Meta de la tarjeta de reseña: solo `finished`. El resto va a null.
  reviewMeta: { readingDays: number | null; totalPages: number | null } | null;
  progress: {
    durationMinutes: number | null;
    page: number | null;
    percent: number | null;
    note: { body: string; isSpoiler: boolean } | null;
  } | null;
  // Solo `thought`: cuerpo + ancla polimórfica. El ancla NO vive en itemType/
  // itemId (ver comentario de arriba).
  thought: { body: string; isSpoiler: boolean; anchor: AnchorRef } | null;
  // Solo `joint`: los miembros ACEPTADOS que quien mira puede ver, cada uno con
  // la nota y la reseña de SU pase, y cuántos más hay que no puede ver («y N
  // más»: se cuentan, nunca se identifican). Ausente en el resto.
  joint?: JointCard | null;
  // El feed emite SIEMPRE `post` (el target canónico del post). Las previews
  // legadas siguen sirviendo `diary_entry`/`episode_watch` sobre las mismas
  // tarjetas, así que la unión los conserva.
  interactionTarget: {
    targetType: "post" | "diary_entry" | "episode_watch" | "pass" | "progress_session" | "thought";
    targetId: string;
    interactionTargetId: string;
  } | null;
  reactionCount: number;
  viewerReacted: boolean;
  commentCount: number;
  comments: InteractionComment[];
  reactions: ReactionsByEmoji;
};

// Contexto de un hito para quien mira (propuesta 4 del rediseño del feed).
// `viewerPass` es SU pase de la obra (el activo, o si no el más reciente) y va a
// null si no la tiene o si el hito es suyo. `friends` son seguidos suyos —ni él
// ni el autor del hito— con la obra en curso o terminada, hasta
// MILESTONE_FRIENDS_SHOWN; `friendsTotal` los cuenta todos.
export type MilestoneFriend = {
  userId: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
};
export type MilestoneViewerContext = {
  viewerPass: { status: MediaStatus; rating: number | null } | null;
  friends: MilestoneFriend[];
  friendsTotal: number;
  // En qué punto están TODOS ellos (no solo los mostrados): decide la frase
  // («lo están leyendo» / «ya lo han leído» / «lo han empezado»).
  friendsStatus: "in_progress" | "completed" | "mixed";
  // El hito es de quien mira: no se le ofrece «Añadir» ni se le cuenta su pase.
  ownPost: boolean;
};
export const MILESTONE_FRIENDS_SHOWN = 3;

export type JointCardMember = {
  userId: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  rating: number | null;
  reviewExcerpt: string | null;
  reviewIsSpoiler: boolean;
};

export type JointCard = {
  viewingId: string;
  watchedOn: string | null;
  members: JointCardMember[];
  hiddenCount: number;
};

// Forma interna mientras se resuelve el target canónico en batch. Nunca cruza el
// límite del loader. Todo evento del feed sale de una fila `posts`, así que aquí
// `postId` es OBLIGATORIO (en la forma pública es opcional por las previews
// legadas) y el target es siempre `post`, aún sin resolver.
type FeedEventDraft = Omit<FeedEvent, "interactionTarget" | "postId"> & {
  postId: string;
  interactionTarget: {
    targetType: "post";
    targetId: string;
    interactionTargetId: string | null;
  } | null;
};

export type ExperienceFeedEvent = Pick<FeedEvent,"id"|"postId"|"actorId"|"actorUsername"|"actorDisplayName"|"actorAvatarUrl"|"eventDate"|"orderDate"|"sortDate"|"interactionTarget"|"reactionCount"|"viewerReacted"|"commentCount"|"comments"|"reactions"|"viewerCanDelete"> & {kind:"experience";experience:ExperiencePreview;body:string|null;review:ExperienceFeedReview|null};
/** Reseña de momento de un post `experience_review` (kind del evento sigue siendo "experience"; `review` lo distingue). */
export interface ExperienceFeedReview {id:string;momentId:string;momentTitle:string;rating:number|null;body:string|null}
type ExperienceFeedDraft=Omit<ExperienceFeedEvent,"interactionTarget"|"postId"> & Pick<FeedEventDraft,"interactionTarget"|"postId">;
/** Crónica publicada (post `wrap_up`): solo el resumen público congelado del share (feed-wrap-ups.ts). */
export type WrapUpFeedEvent = Pick<FeedEvent,"id"|"postId"|"actorId"|"actorUsername"|"actorDisplayName"|"actorAvatarUrl"|"eventDate"|"orderDate"|"sortDate"|"interactionTarget"|"reactionCount"|"viewerReacted"|"commentCount"|"comments"|"reactions"|"viewerCanDelete"> & {kind:"wrap_up";shareId:string;summary:ShareSummary};
type WrapUpFeedDraft=Omit<WrapUpFeedEvent,"interactionTarget"|"postId"> & Pick<FeedEventDraft,"interactionTarget"|"postId">;
type SocialPostDraft=FeedEventDraft|ExperienceFeedDraft|WrapUpFeedDraft;
/** Evento ya finalizado de un post (lo que devuelve `getPostEvent`). */
export type PostFeedEvent=FeedEvent|ExperienceFeedEvent|WrapUpFeedEvent;
export function isExperienceEvent(event:PostFeedEvent):event is ExperienceFeedEvent;
export function isExperienceEvent(event:SocialPostDraft):event is ExperienceFeedDraft;
export function isExperienceEvent(event:PostFeedEvent|SocialPostDraft):boolean {return "experience" in event;}
export function isWrapUpEvent(event:PostFeedEvent):event is WrapUpFeedEvent;
export function isWrapUpEvent(event:SocialPostDraft):event is WrapUpFeedDraft;
export function isWrapUpEvent(event:unknown):event is WrapUpFeedEvent;
export function isWrapUpEvent(event:unknown):boolean {return typeof event==="object"&&event!==null&&"summary" in event&&(event as {kind?:unknown}).kind==="wrap_up";}
/** Textos con @menciones de un post (las crónicas solo tienen comentarios). */
function postMentionTexts(e:PostFeedEvent|SocialPostDraft):string[] {
  if("summary" in e)return e.comments.map(c=>c.body).filter((s):s is string=>!!s);
  return "experience" in e?[e.body,...e.comments.map(c=>c.body)].filter((s):s is string=>!!s):mentionTextsOf(e);
}

// El feed mezcla eventos de persona (un post) y de club (una actividad, que
// puede no tener ítem). En vez de forzar un ítem falso, la lista transporta la
// unión y cada tarjeta lee lo suyo. `person-group` ya no se produce en runtime
// (`groupPersonEntries` solo se usa en tests); getFeed emite entradas
// singleton `person` y `club`.
export type FeedEntry =
  | {source:"experience";id:string;eventDate:string;orderDate:string;sortDate:string;event:ExperienceFeedEvent}
  | {source:"wrap_up";id:string;eventDate:string;orderDate:string;sortDate:string;event:WrapUpFeedEvent}
  | { source: "person"; id: string; eventDate: string; orderDate: string; sortDate: string; event: FeedEvent }
  | PersonGroupEntry
  | { source: "club"; id: string; eventDate: string; orderDate: string; sortDate: string; event: ClubFeedEvent };

export type FeedPage = {
  events: FeedEntry[];
  nextCursor: string | null;
  knownUsernames: string[];
};

// El set del frame A. Selección única.
//   · book   → libros
//   · screen → "Pantalla": películas Y series
//   · reviews→ solo terminados con reseña
//   · clubs  → solo la actividad de tus clubes
export type FeedFilter = "reviews" | "book" | "screen" | "clubs";

export const FEED_FILTERS: readonly FeedFilter[] = ["reviews", "book", "screen", "clubs"];

export function parseFeedFilter(value: string | undefined): FeedFilter | undefined {
  return FEED_FILTERS.includes(value as FeedFilter) ? (value as FeedFilter) : undefined;
}

export type FeedOptions = {
  /** Cursor keyset opaco del último evento servido (formato en feed-order.ts). */
  cursor?: string;
  pageSize?: number;
  /** Sin filtro = todo. */
  filter?: FeedFilter;
  /**
   * Feed de un actor concreto (la pestaña Actividad del perfil): sirve los
   * posts de ESE usuario en vez de los de tus seguidos. Los clubes quedan fuera.
   */
  actorId?: string;
  /** Solo para ProfileWall. Sus portadas muestran el total de reacciones sin hilo ni menú. */
  profileWall?: boolean;
};

const DEFAULT_PAGE_SIZE = 20;
const REVIEW_EXCERPT_LENGTH = 200;
const POST_COLUMNS =
  "id, author_id, kind, anchor_type, anchor_id, source_kind, source_id, body, is_spoiler, created_at";

// Extracto de la reseña para el feed. Los párrafos en blanco se juntan (R3 del
// rediseño del feed): en una tarjeta, una línea vacía cuesta tanto alto como una
// con texto. El texto entero, con su formato, sigue en /post/[id] (`fullBody`).
export function excerpt(text: string | null): string | null {
  if (!text) return null;
  const trimmed = text.trim().replace(/\r?\n[ \t]*(?:\r?\n[ \t]*)+/g, "\n");
  if (trimmed.length <= REVIEW_EXCERPT_LENGTH) return trimmed;
  return trimmed.slice(0, REVIEW_EXCERPT_LENGTH).trimEnd() + "…";
}

function verbForReviewable(rating: number | null, review: string | null, floor: FeedVerb): FeedVerb {
  if (review) return "reviewed";
  if (rating != null) return "rated";
  return floor;
}

// Ancla saga/persona no cabe en ItemType: cae a un placeholder inerte que el
// despacho de "thought" nunca lee (ver comentario de itemType en FeedEvent).
function itemTypeForAnchor(anchor: AnchorType): ItemType {
  if(anchor==="experience")throw new Error("Experience is not a catalog item");
  return anchor === "saga" || anchor === "person" ? "book" : anchor;
}

// Menciones @usuario a resolver de un evento ya resuelto (cuerpo del pensamiento,
// excerpt de reseña, nota de progreso y comentarios prefetch).
function mentionTextsOf(event: { reviewExcerpt: string | null; thought: FeedEvent["thought"]; progress: FeedEvent["progress"]; comments: InteractionComment[] }): string[] {
  return [
    ...(event.reviewExcerpt ? [event.reviewExcerpt] : []),
    ...(event.thought?.body ? [event.thought.body] : []),
    ...(event.progress?.note?.body ? [event.progress.note.body] : []),
    ...event.comments.map((c) => c.body),
  ];
}

// --- Visionados conjuntos (#1220) ------------------------------------------------

// Tarjetas de los posts `joint` de una página, en batch. Todo INVOKER: la RLS de
// `joint_viewing_members` solo devuelve los aceptados cuyo perfil puede ver quien
// mira (o todos, si es miembro), y la de `passes`/`pass_reviews` decide qué nota y
// reseña se sirven. El recuento total sale de `joint_viewing_accepted_counts`,
// que devuelve números, nunca identidades: la diferencia es el «y N más».
async function resolveJointCards(
  supabase: SupabaseServerClient,
  viewingIds: string[],
  reviewOrExcerpt: (text: string | null) => string | null,
): Promise<Map<string, JointCard>> {
  const cards = new Map<string, JointCard>();
  if (viewingIds.length === 0) return cards;

  const [viewings, members, counts] = await Promise.all([
    supabase.from("joint_viewings").select("id, watched_on").in("id", viewingIds),
    supabase
      .from("joint_viewing_members")
      .select("viewing_id, user_id, pass_id, responded_at")
      .in("viewing_id", viewingIds)
      .eq("status", "accepted")
      .order("responded_at", { ascending: true }),
    supabase.rpc("joint_viewing_accepted_counts", { p_viewing_ids: viewingIds }),
  ]);
  if (viewings.error) throw viewings.error;
  if (members.error) throw members.error;
  if (counts.error) throw counts.error;

  const memberRows = members.data ?? [];
  const passIds = memberRows.map((m) => m.pass_id).filter((id): id is string => id != null);
  const userIds = [...new Set(memberRows.map((m) => m.user_id))];
  const [passes, reviews, identities] = await Promise.all([
    passIds.length
      ? supabase.from("passes").select("id, rating").in("id", passIds)
      : Promise.resolve({ data: [] as { id: string; rating: number | null }[], error: null }),
    passIds.length
      ? supabase.from("pass_reviews").select("id, review, review_is_spoiler").in("id", passIds)
      : Promise.resolve({
          data: [] as { id: string | null; review: string | null; review_is_spoiler: boolean | null }[],
          error: null,
        }),
    userIds.length
      ? supabase.from("profile_identities").select("user_id, username, display_name, avatar_url").in("user_id", userIds)
      : Promise.resolve({ data: [] as ActorRow[], error: null }),
  ]);
  if (passes.error) throw passes.error;
  if (reviews.error) throw reviews.error;
  if (identities.error) throw identities.error;

  const ratingByPass = new Map((passes.data ?? []).map((p) => [p.id, p.rating]));
  const reviewByPass = new Map((reviews.data ?? []).map((r) => [r.id, r]));
  const identityById = new Map(
    (identities.data ?? [])
      .filter((a): a is ActorRow & { user_id: string; username: string } => a.user_id != null && a.username != null)
      .map((a) => [a.user_id, a]),
  );
  const totalByViewing = new Map((counts.data ?? []).map((c) => [c.viewing_id, c.accepted_count]));

  for (const v of viewings.data ?? []) {
    const visible: JointCardMember[] = [];
    for (const m of memberRows) {
      if (m.viewing_id !== v.id) continue;
      const who = identityById.get(m.user_id);
      if (!who) continue;
      const review = m.pass_id ? reviewByPass.get(m.pass_id) : undefined;
      visible.push({
        userId: m.user_id,
        username: who.username,
        displayName: who.display_name,
        avatarUrl: who.avatar_url,
        rating: m.pass_id ? (ratingByPass.get(m.pass_id) ?? null) : null,
        reviewExcerpt: reviewOrExcerpt(review?.review ?? null),
        reviewIsSpoiler: review?.review_is_spoiler ?? false,
      });
    }
    const total = totalByViewing.get(v.id) ?? visible.length;
    cards.set(v.id, {
      viewingId: v.id,
      watchedOn: v.watched_on,
      members: visible,
      hiddenCount: Math.max(0, total - visible.length),
    });
  }
  return cards;
}

// Visionados con algún miembro aceptado entre `authorIds`: sus posts `joint`
// entran en el feed de inicio aunque su autor (quien creó el visionado) no sea
// alguien a quien sigues. La RLS de miembros ya limita a lo visible. Tope: los
// más recientes; uno más viejo solo se pierde si además no sigues a su autor.
const JOINT_VIEWINGS_LOOKUP_LIMIT = 200;

async function jointViewingIdsFor(
  supabase: SupabaseServerClient,
  authorIds: string[],
): Promise<string[]> {
  if (authorIds.length === 0) return [];
  const { data, error } = await supabase
    .from("joint_viewing_members")
    .select("viewing_id")
    .in("user_id", authorIds)
    .eq("status", "accepted")
    .order("responded_at", { ascending: false })
    .limit(JOINT_VIEWINGS_LOOKUP_LIMIT);
  if (error) throw error;
  return [...new Set((data ?? []).map((r) => r.viewing_id))];
}

// Decisión de #1220: en el feed de inicio, el `finished` suelto de un pase que
// pertenece a un visionado conjunto se oculta cuando quien mira VE el post
// conjunto (su nota y su reseña salen dentro de esa tarjeta). Si no lo ve (p.
// ej. el perfil de quien lo creó es privado para él), el `finished` se queda:
// ocultarlo le escondería una reseña que sí puede leer.
async function withoutJointFinished(
  supabase: SupabaseServerClient,
  postRows: PostRow[],
): Promise<PostRow[]> {
  const finishedPassIds = postRows
    .filter((r) => r.kind === "finished" && r.source_kind === "pass" && r.source_id)
    .map((r) => r.source_id!);
  if (finishedPassIds.length === 0) return postRows;

  const { data: links, error } = await supabase
    .from("joint_viewing_members")
    .select("viewing_id, pass_id")
    .in("pass_id", finishedPassIds)
    .eq("status", "accepted");
  if (error) throw error;
  if (!links || links.length === 0) return postRows;

  const { data: jointPosts, error: jointError } = await supabase
    .from("posts")
    .select("source_id")
    .eq("kind", "joint")
    .eq("source_kind", "joint_viewing")
    .in("source_id", [...new Set(links.map((l) => l.viewing_id))]);
  if (jointError) throw jointError;
  const visibleViewings = new Set((jointPosts ?? []).map((p) => p.source_id));
  const hiddenPasses = new Set(
    links.filter((l) => l.pass_id && visibleViewings.has(l.viewing_id)).map((l) => l.pass_id),
  );
  if (hiddenPasses.size === 0) return postRows;
  return postRows.filter(
    (r) => !(r.kind === "finished" && r.source_kind === "pass" && r.source_id && hiddenPasses.has(r.source_id)),
  );
}

// Resuelve en batch el catálogo del ancla + las filas fuente para display
// (pass/pass_reviews en finished, progress_sessions en progressed,
// episode_watches en watched) + las identidades de actor, y construye un draft
// por post. Compartido por el feed (`getFeed`) y la ruta `/post/[id]`
// (`getPostEvent`) para no duplicar el mapeo por kind. Descarta un post cuyo
// autor o ancla no resuelvan, y —si `reviewsOnly`— un `finished` sin reseña.
// `fullBody`: la ruta propia del post (`/post/[id]`) sirve la reseña ENTERA; el
// feed y los mini-cards de contexto sirven el extracto de 200 caracteres. Sin
// esta distinción una reseña larga quedaba cortada con "…" TAMBIÉN en su propia
// página, y como no hay "ver más" en ninguna tarjeta no había forma de leerla.
async function resolveCatalogPostDrafts(
  supabase: SupabaseServerClient,
  rows: PostRow[],
  reviewsOnly: boolean,
  fullBody = false,
): Promise<FeedEventDraft[]> {
  const postRows=rows.filter((r):r is CatalogPostRow=>r.kind!=="experience"&&r.anchor_type!=="experience"&&r.kind!=="wrap_up"&&r.anchor_type!=="wrap_up");
  if (postRows.length === 0) return [];
  const reviewOrExcerpt = (text: string | null) => (fullBody ? text?.trim() || null : excerpt(text));

  const anchorIdsByType: Record<Exclude<AnchorType,"experience">, Set<string>> = {
    book: new Set(),
    movie: new Set(),
    series: new Set(),
    saga: new Set(),
    person: new Set(),
  };
  for (const r of postRows) if(r.anchor_type!=="experience")anchorIdsByType[r.anchor_type].add(r.anchor_id);

  const finishedSourceIds = postRows
    .filter((r) => r.kind === "finished" && r.source_kind === "pass" && r.source_id)
    .map((r) => r.source_id!);
  const progressedSourceIds = postRows
    .filter((r) => r.kind === "progressed" && r.source_kind === "progress_session" && r.source_id)
    .map((r) => r.source_id!);
  const watchedSourceIds = postRows
    .filter((r) => r.kind === "watched" && r.source_kind === "episode_watch" && r.source_id)
    .map((r) => r.source_id!);
  const jointSourceIds = postRows
    .filter((r) => r.kind === "joint" && r.source_kind === "joint_viewing" && r.source_id)
    .map((r) => r.source_id!);

  const actorIds = [...new Set(postRows.map((r) => r.author_id))];
  const [books, movies, series, sagas, people, passRows, reviewRows, sessionRows, episodeRows, { data: actors, error: actorsError }] =
    await Promise.all([
      anchorIdsByType.book.size
        ? supabase.from("books").select("id, title, author, cover_url, total_pages, published_year").in("id", [...anchorIdsByType.book])
        : Promise.resolve({ data: [] as BookRow[], error: null }),
      anchorIdsByType.movie.size
        ? supabase.from("movies").select("id, title, cover_url, release_year").in("id", [...anchorIdsByType.movie])
        : Promise.resolve({ data: [] as ScreenRow[], error: null }),
      anchorIdsByType.series.size
        ? supabase
            .from("series")
            .select("id, title, cover_url, release_year, total_seasons")
            .in("id", [...anchorIdsByType.series])
        : Promise.resolve({ data: [] as SeriesRow[], error: null }),
      anchorIdsByType.saga.size
        ? supabase.from("sagas").select("id, name, cover_url").in("id", [...anchorIdsByType.saga])
        : Promise.resolve({ data: [] as NamedRow[], error: null }),
      anchorIdsByType.person.size
        ? supabase.from("people").select("id, name, photo_url").in("id", [...anchorIdsByType.person])
        : Promise.resolve({ data: [] as PersonRow[], error: null }),
      finishedSourceIds.length
        ? supabase.from("passes").select("id, started_on, finished_on, rating").in("id", finishedSourceIds)
        : Promise.resolve({ data: [] as PassRow[], error: null }),
      finishedSourceIds.length
        ? supabase.from("pass_reviews").select("id, review, review_is_spoiler").in("id", finishedSourceIds)
        : Promise.resolve({
            data: [] as { id: string | null; review: string | null; review_is_spoiler: boolean | null }[],
            error: null,
          }),
      progressedSourceIds.length
        ? supabase.from("progress_sessions").select("id, duration_minutes, position").in("id", progressedSourceIds)
        : Promise.resolve({ data: [] as SessionRow[], error: null }),
      watchedSourceIds.length
        ? supabase
            .from("episode_watches")
            .select("id, user_id, series_id, season_number, episode_number, rating, review, review_is_spoiler, watched_on")
            .in("id", watchedSourceIds)
        : Promise.resolve({ data: [] as EpisodeRow[], error: null }),
      supabase
        .from("profile_identities")
        .select("user_id, username, display_name, avatar_url")
        .in("user_id", actorIds),
    ]);
  for (const r of [books, movies, series, sagas, people, passRows, reviewRows, sessionRows, episodeRows]) {
    if (r.error) throw r.error;
  }

  const catalogByKey = new Map<
    string,
    {
      title: string;
      coverUrl: string | null;
      subtitle: string | null;
      totalPages: number | null;
      year?: number | null;
      seasons?: number | null;
    }
  >();
  for (const r of books.data ?? [])
    catalogByKey.set(`book:${r.id}`, {
      title: r.title ?? UNTITLED_FALLBACK,
      coverUrl: r.cover_url,
      subtitle: r.author,
      totalPages: r.total_pages,
      year: r.published_year,
    });
  for (const r of movies.data ?? [])
    catalogByKey.set(`movie:${r.id}`, {
      title: r.title ?? UNTITLED_FALLBACK,
      coverUrl: r.cover_url,
      subtitle: null,
      totalPages: null,
      year: r.release_year,
    });
  for (const r of series.data ?? [])
    catalogByKey.set(`series:${r.id}`, {
      title: r.title ?? UNTITLED_FALLBACK,
      coverUrl: r.cover_url,
      subtitle: null,
      totalPages: null,
      year: r.release_year,
      seasons: r.total_seasons,
    });
  for (const r of sagas.data ?? [])
    catalogByKey.set(`saga:${r.id}`, { title: r.name, coverUrl: r.cover_url, subtitle: null, totalPages: null });
  for (const r of people.data ?? [])
    catalogByKey.set(`person:${r.id}`, { title: r.name, coverUrl: r.photo_url, subtitle: null, totalPages: null });

  function anchorFor(type: AnchorType, id: string): AnchorRef | null {
    const meta = catalogByKey.get(`${type}:${id}`);
    if (!meta) return null;
    return { type, id, title: meta.title, imageUrl: meta.coverUrl, subtitle: meta.subtitle };
  }

  const passById = new Map((passRows.data ?? []).map((r) => [r.id, r]));
  const reviewById = new Map((reviewRows.data ?? []).map((r) => [r.id, r.review]));
  const reviewSpoilerById = new Map((reviewRows.data ?? []).map((r) => [r.id, r.review_is_spoiler ?? false]));
  const sessionById = new Map((sessionRows.data ?? []).map((r) => [r.id, r]));
  const episodeById = new Map((episodeRows.data ?? []).map((r) => [r.id, r]));

  const episodeSeriesIds = [...new Set((episodeRows.data ?? []).map((r) => r.series_id))];
  // Un post `watched` es el DÍA de una serie (fase 4, autopost-watched.ts): cuelga
  // del primer episodio marcado y la tarjeta dice cuántos hubo ese día. Se leen
  // los episodios de esos autores/series/días en el mismo viaje que los títulos
  // (RLS ya limita a lo que el que mira puede ver del autor).
  const episodeDayUsers = [...new Set((episodeRows.data ?? []).map((r) => r.user_id))];
  const episodeDays = [...new Set((episodeRows.data ?? []).map((r) => r.watched_on))];
  const [
    { data: episodeTitles, error: episodeTitlesError },
    { data: dayWatches, error: dayWatchesError },
  ] = await Promise.all([
    episodeSeriesIds.length
      ? supabase
          .from("series_episodes")
          .select("series_id, season_number, episode_number, title")
          .in("series_id", episodeSeriesIds)
      : Promise.resolve({ data: [] as EpisodeTitleRow[], error: null }),
    episodeSeriesIds.length
      ? supabase
          .from("episode_watches")
          .select("user_id, series_id, watched_on, season_number, episode_number, rating")
          .in("series_id", episodeSeriesIds)
          .in("user_id", episodeDayUsers)
          .in("watched_on", episodeDays)
      : Promise.resolve({
          data: [] as {
            user_id: string; series_id: string; watched_on: string;
            season_number: number; episode_number: number; rating: number | null;
          }[],
          error: null,
        }),
  ]);
  if (episodeTitlesError) throw episodeTitlesError;
  if (dayWatchesError) throw dayWatchesError;
  const titleByEpisode = new Map(
    (episodeTitles ?? []).map((e) => [`${e.series_id}:${e.season_number}:${e.episode_number}`, e.title]),
  );
  // Episodios de cada (autor, serie, día), uno por (temporada, episodio): si se
  // marcó dos veces, gana la marca con nota.
  const episodesByDay = new Map<string, Map<string, FeedEpisode>>();
  for (const w of dayWatches ?? []) {
    const dayKey = `${w.user_id}:${w.series_id}:${w.watched_on}`;
    const epKey = `${w.season_number}:${w.episode_number}`;
    const day = episodesByDay.get(dayKey) ?? new Map<string, FeedEpisode>();
    const prev = day.get(epKey);
    if (!prev || (prev.rating == null && w.rating != null)) {
      day.set(epKey, {
        season: w.season_number,
        episode: w.episode_number,
        title: titleByEpisode.get(`${w.series_id}:${w.season_number}:${w.episode_number}`) ?? null,
        rating: w.rating,
      });
    }
    episodesByDay.set(dayKey, day);
  }
  const episodesForDay = (key: string): FeedEpisode[] =>
    [...(episodesByDay.get(key)?.values() ?? [])].sort((a, b) => a.season - b.season || a.episode - b.episode);

  const jointByViewing = await resolveJointCards(supabase, jointSourceIds, reviewOrExcerpt);

  if (actorsError) throw actorsError;
  const actorById = new Map(
    (actors ?? [])
      .filter((a): a is ActorRow & { user_id: string; username: string } => a.user_id != null && a.username != null)
      .map((a) => [a.user_id, a]),
  );

  const drafts: FeedEventDraft[] = [];
  for (const r of postRows) {
    const actor = actorById.get(r.author_id);
    if (!actor) continue;
    const anchor = anchorFor(r.anchor_type, r.anchor_id);
    // Ancla borrada (obra eliminada) ⇒ se descarta el evento.
    if (!anchor) continue;

    // "Reseñas": el kind ya es 'finished' (filtro SQL); aquí se descarta el
    // terminado SIN texto visible. Se hace tras resolver el pase.
    const pass = r.source_id ? passById.get(r.source_id) : undefined;
    const reviewText = r.kind === "finished" && r.source_id ? reviewById.get(r.source_id) ?? null : null;
    if (reviewsOnly && (reviewText ?? "").trim() === "") continue;

    const base = {
      id: `posts:${r.id}`,
      postId: r.id,
      kind: r.kind,
      actorId: r.author_id,
      actorUsername: actor.username,
      actorDisplayName: actor.display_name,
      actorAvatarUrl: actor.avatar_url,
      itemType: itemTypeForAnchor(r.anchor_type),
      itemId: r.anchor_id,
      itemTitle: anchor.title,
      itemCoverUrl: anchor.imageUrl,
      itemSubtitle: anchor.subtitle,
      itemYear: catalogByKey.get(`${r.anchor_type}:${r.anchor_id}`)?.year ?? null,
      itemSeasons: catalogByKey.get(`${r.anchor_type}:${r.anchor_id}`)?.seasons ?? null,
      entryStatus: null,
      eventDate: r.created_at,
      orderDate: r.created_at,
      sortDate: r.created_at,
      rating: null as number | null,
      reviewExcerpt: null as string | null,
      reviewIsSpoiler: false,
      episode: null as FeedEvent["episode"],
      reviewMeta: null as FeedEvent["reviewMeta"],
      progress: null as FeedEvent["progress"],
      thought: null as FeedEvent["thought"],
      interactionTarget: { targetType: "post" as const, targetId: r.id, interactionTargetId: null },
      reactionCount: 0,
      viewerReacted: false,
      commentCount: 0,
      comments: [],
      reactions: emptyReactions(),
    };

    if (r.kind === "thought") {
      drafts.push({ ...base, verb: "thought", thought: { body: r.body ?? "", isSpoiler: r.is_spoiler, anchor } });
      continue;
    }
    if (r.kind === "finished") {
      const totalPages = catalogByKey.get(`${r.anchor_type}:${r.anchor_id}`)?.totalPages ?? null;
      drafts.push({
        ...base,
        verb: verbForReviewable(pass?.rating ?? null, reviewText, "finished"),
        rating: pass?.rating ?? null,
        reviewExcerpt: reviewOrExcerpt(reviewText),
        reviewIsSpoiler: r.source_id ? (reviewSpoilerById.get(r.source_id) ?? false) : false,
        reviewMeta: {
          readingDays:
            r.anchor_type === "book" && pass?.started_on && pass?.finished_on
              ? Math.max(1, Math.round((Date.parse(pass.finished_on) - Date.parse(pass.started_on)) / 86_400_000) + 1)
              : null,
          totalPages,
        },
      });
      continue;
    }
    if (r.kind === "progressed") {
      const session = r.source_id ? sessionById.get(r.source_id) : undefined;
      const pos = (session?.position ?? {}) as { page?: number; season?: number; episode?: number };
      const page = typeof pos.page === "number" ? pos.page : null;
      const totalPages = catalogByKey.get(`${r.anchor_type}:${r.anchor_id}`)?.totalPages ?? null;
      const percent = page != null && totalPages ? passPercent(page, totalPages) : null;
      // Series: el avance es por episodio, no por página ni minutos. La sesión
      // guarda position={season, episode} (episodio más alto marcado) y la
      // tarjeta lo pinta "S#E#", igual que un 'watched'. Sin este mapeo el post
      // caía a `minutesLogged(0)` = "0 minutos registrados" (bug Futurama).
      const seriesEpisode =
        r.anchor_type === "series" && typeof pos.season === "number" && typeof pos.episode === "number"
          ? { season: pos.season, episode: pos.episode, title: null }
          : null;
      drafts.push({
        ...base,
        verb: "progressed",
        episode: seriesEpisode,
        progress: {
          durationMinutes: session?.duration_minutes ?? null,
          page,
          percent,
          // El cuerpo del post ES la nota pública (backfill) o el comentario al
          // compartir; la copia privada de la sesión nunca se sirve.
          note: r.body ? { body: r.body, isSpoiler: r.is_spoiler } : null,
        },
      });
      continue;
    }
    if (r.kind === "watched") {
      const ep = r.source_id ? episodeById.get(r.source_id) : undefined;
      drafts.push({
        ...base,
        verb: verbForReviewable(ep?.rating ?? null, ep?.review ?? null, "watchedEpisode"),
        episodes: ep ? episodesForDay(`${ep.user_id}:${ep.series_id}:${ep.watched_on}`) : null,
        rating: ep?.rating ?? null,
        reviewExcerpt: reviewOrExcerpt(ep?.review ?? null),
        reviewIsSpoiler: ep?.review_is_spoiler ?? false,
        episode: ep
          ? {
              season: ep.season_number,
              episode: ep.episode_number,
              title: titleByEpisode.get(`${ep.series_id}:${ep.season_number}:${ep.episode_number}`) ?? null,
            }
          : null,
      });
      continue;
    }
    if (r.kind === "joint") {
      const joint = r.source_id ? jointByViewing.get(r.source_id) : undefined;
      // Sin al menos dos personas que contar no hay «juntos» que pintar (la base
      // retira el post en ese caso; esto cubre la ventana de carrera).
      if (!joint || joint.members.length + joint.hiddenCount < 2 || joint.members.length === 0) continue;
      drafts.push({ ...base, verb: "joint", joint });
      continue;
    }
    // started / dropped: hito sin display extra.
    drafts.push({ ...base, verb: r.kind === "started" ? "started" : "dropped" });
  }

  return drafts;
}

/** Both feed and post detail use the same bounded batch for the new domain. */
async function resolvePostDrafts(supabase:SupabaseServerClient,rows:PostRow[],reviewsOnly:boolean,fullBody=false):Promise<SocialPostDraft[]> {
  const xp=reviewsOnly?[]:rows.filter(r=>(r.kind==="experience"||r.kind==="experience_review")&&r.anchor_type==="experience");
  // Posts de reseña: el texto vive en la reseña (body del post es null). La RLS
  // de experience_moment_reviews oculta las que el lector no puede ver; si la
  // fila no vuelve, el post se descarta.
  const reviewIds=[...new Set(xp.filter(r=>r.kind==="experience_review"&&r.source_id).map(r=>r.source_id as string))];
  // Crónicas publicadas: su resumen vive en wrap_up_shares (RLS can_view_profile);
  // si el share no vuelve o no es legible, el post se descarta.
  const wraps=reviewsOnly?[]:rows.filter(isWrapUpRow),own=[...xp,...wraps];
  const [catalog,roots,actors,reviews,shares]=await Promise.all([
    resolveCatalogPostDrafts(supabase,rows,reviewsOnly,fullBody),
    xp.length?supabase.from("experiences").select("*").in("id",[...new Set(xp.map(r=>r.anchor_id))]):Promise.resolve({data:[],error:null}),
    own.length?supabase.from("profile_identities").select("user_id,username,display_name,avatar_url").in("user_id",[...new Set(own.map(r=>r.author_id))]):Promise.resolve({data:[],error:null}),
    reviewIds.length?supabase.from("experience_moment_reviews").select("id,moment_id,rating,body").in("id",reviewIds):Promise.resolve({data:[],error:null}),
    loadWrapUpShares(supabase,wraps),
  ]);
  if(roots.error)throw roots.error;if(actors.error)throw actors.error;if(reviews.error)throw reviews.error;
  const previews=await getExperiencePreviews(supabase,roots.data??[]);
  const byId=new Map(previews.map(e=>[e.id,e])),byActor=new Map((actors.data??[]).map(a=>[a.user_id,a]));
  const reviewById=new Map(((reviews.data??[]) as ReviewRow[]).map(r=>[r.id,r]));
  const experiences:ExperienceFeedDraft[]=xp.flatMap(row=>{
    const experience=byId.get(row.anchor_id),actor=byActor.get(row.author_id);if(!experience||!actor?.username)return [];
    let review:ExperienceFeedReview|null=null;
    if(row.kind==="experience_review") {
      const r=row.source_id?reviewById.get(row.source_id):undefined;if(!r)return [];
      const moment=experience.moments.find(m=>m.id===r.moment_id);if(!moment)return [];
      review={id:r.id,momentId:r.moment_id,momentTitle:moment.title,rating:r.rating,body:r.body};
    }
    return [{id:`posts:${row.id}`,postId:row.id,kind:"experience",experience,body:row.body,review,actorId:row.author_id,actorUsername:actor.username,actorDisplayName:actor.display_name,actorAvatarUrl:actor.avatar_url,eventDate:row.created_at,orderDate:row.created_at,sortDate:row.created_at,interactionTarget:{targetType:"post",targetId:row.id,interactionTargetId:null},reactionCount:0,viewerReacted:false,commentCount:0,comments:[],reactions:emptyReactions()}];
  });
  const wrapUps:WrapUpFeedDraft[]=wraps.flatMap(row=>{
    const summary=shares.get(row.anchor_id),actor=byActor.get(row.author_id);if(!summary||!actor?.username)return [];
    return [{id:`posts:${row.id}`,postId:row.id,kind:"wrap_up",shareId:row.anchor_id,summary,actorId:row.author_id,actorUsername:actor.username,actorDisplayName:actor.display_name,actorAvatarUrl:actor.avatar_url,eventDate:row.created_at,orderDate:row.created_at,sortDate:row.created_at,interactionTarget:{targetType:"post",targetId:row.id,interactionTargetId:null},reactionCount:0,viewerReacted:false,commentCount:0,comments:[],reactions:emptyReactions()}];
  });
  return [...catalog,...experiences,...wrapUps];
}

// Resuelve borrado (dueño o admin/moderador global, un batch) e interacciones
// (Bloque B) sobre un conjunto de drafts, MUTÁNDOLOS in-place. Sin viewer,
// `viewerCanDelete` queda undefined (falsy).
async function resolvePostInteractions(
  supabase: SupabaseServerClient,
  viewerId: string | null,
  drafts: SocialPostDraft[],
): Promise<void> {
  if (drafts.length === 0) return;

  // El post y sus comentarios usan el mismo permiso en esta petición.
  const ids = drafts.map((e) => e.postId);
  const permissions = viewerId
    ? getModeratableIds(supabase, "post", ids)
    : Promise.resolve(new Set<string>());
  const [moderatable, summaries] = await Promise.all([
    permissions,
    getInteractionSummary(supabase, "post", ids, permissions),
  ]);
  if (viewerId) {
    for (const e of drafts) {
      e.viewerCanDelete = e.actorId === viewerId || moderatable.has(e.postId);
    }
  }

  for (const e of drafts) {
    if (!e.interactionTarget) continue;
    const s = summaries.get(e.interactionTarget.targetId);
    if (!s) throw new Error(`Interaction summary missing for post:${e.interactionTarget.targetId}`);
    e.interactionTarget.interactionTargetId = s.interactionTargetId;
    e.reactionCount = s.reactionCount;
    e.viewerReacted = s.viewerReacted;
    e.commentCount = s.commentCount;
    e.comments = s.comments;
    e.reactions = s.reactions;
  }
}

// Contexto de quien mira para los hitos de UNA página (propuesta 4): su pase de
// cada obra y los seguidos que también la llevan. Tres consultas en lote por
// página —follows, pases propios, pases de seguidos— más las identidades, nunca
// una por tarjeta. Lee con el cliente de la petición: la RLS de `passes`
// (`can_view_profile`) decide de qué seguidos se ve la obra, así que el
// resultado es de ESTE viewer y no se puede cachear (regla #437). Muta in-place.
async function resolveMilestoneContext(
  supabase: SupabaseServerClient,
  viewerId: string | null,
  drafts: FeedEventDraft[],
): Promise<void> {
  const milestones = drafts.filter((d) => d.kind === "started" || d.kind === "dropped");
  if (!viewerId || milestones.length === 0) return;

  const itemIds = [...new Set(milestones.map((d) => d.itemId))];
  const [ownResult, followResult] = await Promise.all([
    supabase
      .from("passes")
      .select("item_type, item_id, status, rating, is_active, created_at")
      .eq("user_id", viewerId)
      .in("item_id", itemIds),
    supabase.from("follows").select("followee_id").eq("follower_id", viewerId).eq("status", "accepted"),
  ]);
  if (ownResult.error) throw ownResult.error;
  if (followResult.error) throw followResult.error;

  const followeeIds = (followResult.data ?? []).map((f) => f.followee_id).filter((id) => id !== viewerId);
  const friendResult = followeeIds.length
    ? await supabase
        .from("passes")
        .select("user_id, item_type, item_id, status")
        .in("user_id", followeeIds)
        .in("item_id", itemIds)
        .in("status", ["in_progress", "completed"])
    : { data: [] as { user_id: string; item_type: string; item_id: string; status: MediaStatus }[], error: null };
  if (friendResult.error) throw friendResult.error;

  const context = buildMilestoneContext({
    viewerId,
    milestones: milestones.map((d) => ({ actorId: d.actorId, itemType: d.itemType, itemId: d.itemId })),
    ownPasses: (ownResult.data ?? []).map((p) => ({
      itemType: p.item_type,
      itemId: p.item_id,
      status: p.status,
      rating: p.rating,
      isActive: p.is_active,
      createdAt: p.created_at,
    })),
    friendPasses: (friendResult.data ?? []).map((p) => ({
      userId: p.user_id,
      itemType: p.item_type,
      itemId: p.item_id,
      status: p.status,
    })),
  });

  const shownIds = [...new Set(context.flatMap((c) => c.friendIds))];
  const { data: identities, error: identitiesError } = shownIds.length
    ? await supabase
        .from("profile_identities")
        .select("user_id, username, display_name, avatar_url")
        .in("user_id", shownIds)
    : { data: [] as ActorRow[], error: null };
  if (identitiesError) throw identitiesError;
  const identityById = new Map(
    (identities ?? [])
      .filter((a): a is ActorRow & { user_id: string; username: string } => a.user_id != null && a.username != null)
      .map((a) => [a.user_id, a]),
  );

  milestones.forEach((d, i) => {
    const c = context[i];
    const friends: MilestoneFriend[] = [];
    for (const id of c.friendIds) {
      const who = identityById.get(id);
      if (!who) continue;
      friends.push({
        userId: id,
        username: who.username,
        displayName: who.display_name,
        avatarUrl: who.avatar_url,
      });
    }
    d.viewerContext = {
      viewerPass: c.viewerPass,
      friends,
      friendsTotal: c.friendsTotal,
      friendsStatus: c.friendsStatus,
      ownPost: d.actorId === viewerId,
    };
  });
}

type ContextPass = { itemType: string; itemId: string; status: MediaStatus; rating: number | null; isActive: boolean; createdAt: string };
type ContextFriendPass = { userId: string; itemType: string; itemId: string; status: MediaStatus };

// Parte pura de `resolveMilestoneContext` (testeable sin Supabase). Por cada
// hito, en el mismo orden: el pase de quien mira (el activo; si no hay, el más
// reciente; null si el hito es suyo) y los seguidos con la obra en curso o
// terminada, sin el autor ni quien mira, en curso primero.
export function buildMilestoneContext(input: {
  viewerId: string;
  milestones: { actorId: string; itemType: string; itemId: string }[];
  ownPasses: ContextPass[];
  friendPasses: ContextFriendPass[];
}): {
  viewerPass: MilestoneViewerContext["viewerPass"];
  friendIds: string[];
  friendsTotal: number;
  friendsStatus: MilestoneViewerContext["friendsStatus"];
}[] {
  return input.milestones.map((m) => {
    const own = input.ownPasses
      .filter((p) => p.itemType === m.itemType && p.itemId === m.itemId)
      .sort((a, b) => Number(b.isActive) - Number(a.isActive) || Date.parse(b.createdAt) - Date.parse(a.createdAt))[0];
    const viewerPass = m.actorId === input.viewerId || !own ? null : { status: own.status, rating: own.rating };

    const friendStatus = new Map<string, "in_progress" | "completed">();
    for (const p of input.friendPasses) {
      if (p.itemType !== m.itemType || p.itemId !== m.itemId) continue;
      if (p.userId === m.actorId || p.userId === input.viewerId) continue;
      if (p.status !== "in_progress" && p.status !== "completed") continue;
      // Releer: si un pase está en curso, eso manda sobre uno terminado.
      if (friendStatus.get(p.userId) !== "in_progress") friendStatus.set(p.userId, p.status);
    }
    const ordered = [...friendStatus.entries()]
      .sort((a, b) => (a[1] === b[1] ? 0 : a[1] === "in_progress" ? -1 : 1))
      .map(([id]) => id);
    const statuses = new Set(friendStatus.values());
    return {
      viewerPass,
      friendIds: ordered.slice(0, MILESTONE_FRIENDS_SHOWN),
      friendsTotal: ordered.length,
      friendsStatus: statuses.size === 1 ? [...statuses][0] : "mixed",
    };
  });
}

function finalizePostDraft(draft: FeedEventDraft): FeedEvent;
function finalizePostDraft(draft: ExperienceFeedDraft): ExperienceFeedEvent;
function finalizePostDraft(draft: WrapUpFeedDraft): WrapUpFeedEvent;
function finalizePostDraft(draft:SocialPostDraft):PostFeedEvent;
function finalizePostDraft(draft: SocialPostDraft): PostFeedEvent {
  const target = draft.interactionTarget;
  if (target && target.interactionTargetId === null) {
    throw new Error(`Interaction target unresolved for post:${target.targetId}`);
  }
  return {
    ...draft,
    interactionTarget: target ? { ...target, interactionTargetId: target.interactionTargetId! } : null,
  };
}

// La RLS filtra tanto los targets como las reacciones. El agregado evita leer
// identidades, comentarios, audios y permisos que las portadas nunca muestran.
async function getWallReactions(supabase: SupabaseServerClient, rows: PostRow[]) {
  const ids = rows
    .filter((r) => ["started", "progressed", "finished", "dropped", "watched"].includes(r.kind))
    .map((r) => r.id);
  if (!ids.length) return new Map<string, { id: string; count: number }>();
  const { data, error } = await supabase
    .from("interaction_targets")
    .select("id, source_id, reactions(count)")
    .eq("kind", "post")
    .in("source_id", ids);
  if (error) throw error;
  return new Map(data.map((row) => [row.source_id, { id: row.id, count: row.reactions[0].count }]));
}

export async function getFeed(
  supabase: SupabaseServerClient,
  viewerId: string | null,
  options: FeedOptions = {},
): Promise<FeedPage> {
  const pageSize = options.pageSize ?? DEFAULT_PAGE_SIZE;
  // Sin agrupación, `pageSize + 1` basta: la fila extra por fuente solo sirve
  // para detectar «hay más» (ver `allExhausted` abajo).
  const fetchLimit = pageSize + 1;
  const cursor = options.cursor ? parseCursor(options.cursor) : null;

  const actorId = options.actorId;
  const isActorFeed = actorId != null;

  const filter = options.filter;
  const reviewsOnly = filter === "reviews";
  // "Pantalla" no es un anchor_type: son dos. saga/persona (pensamientos) no
  // sobreviven a book/screen — solo aparecen en la vista "todo".
  const anchorTypes: AnchorType[] | undefined =
    filter === "book" ? ["book"] : filter === "screen" ? ["movie", "series"] : undefined;
  const includePosts = filter !== "clubs";
  // Los clubes son del visitante, no de la persona del perfil: fuera del feed de
  // actor. Y no son un anchor_type, así que no sobreviven a "Libros"/"Pantalla".
  const includeClubs =
    viewerId !== null && !isActorFeed && (filter === undefined || filter === "clubs");

  const [followResult, clubResult] = await Promise.all([
    includePosts && !isActorFeed && viewerId !== null
      ? supabase
          .from("follows")
          .select("followee_id")
          .eq("follower_id", viewerId)
          .eq("status", "accepted")
      : Promise.resolve({ data: [] as { followee_id: string }[], error: null }),
    includeClubs && viewerId !== null
      ? getClubActivityEvents(supabase, viewerId, {
          cursorFilter: cursor ? cursorSourceFilter(FEED_SOURCE_COLUMNS.clubs, cursor) : undefined,
          pageSize: fetchLimit,
        })
      : Promise.resolve({ events: [] as ClubFeedEvent[], rowCount: 0, lastRow: null }),
  ]);
  if (followResult.error) throw followResult.error;

  // Feed de actor: solo sus posts. Feed personal: los tuyos ∪ los de tus
  // seguidos; `follows` nunca te devuelve a ti mismo, así que te añades a mano.
  // No hay exclusión de "added": añadir no publica, así que un import en masa no
  // crea posts y no puede inundar la primera página (garantía del writer, Task 9).
  const authorIds = isActorFeed
    ? [actorId]
    : [...(viewerId ? [viewerId] : []), ...(followResult.data ?? []).map((f) => f.followee_id)];
  const includePersons = includePosts && authorIds.length > 0;
  if (!includePersons && clubResult.events.length === 0) {
    return { events: [], nextCursor: null, knownUsernames: [] };
  }

  // Misma consulta para los posts de los autores y para los posts `joint` de
  // visionados en los que están: solo cambia el filtro de «de quién».
  const postsQuery = (scope: (q: ReturnType<typeof basePostsQuery>) => ReturnType<typeof basePostsQuery>) => {
    let q = scope(basePostsQuery());
    if (anchorTypes) q = q.in("anchor_type", anchorTypes);
    // "Reseñas" = terminados con texto. El kind se filtra en SQL; el texto
    // (que vive en el pase, con su privacidad) se filtra tras resolverlo.
    if (reviewsOnly) q = q.eq("kind", "finished");
    if (cursor) q = q.or(cursorSourceFilter(FEED_SOURCE_COLUMNS.posts, cursor));
    return q;
  };
  function basePostsQuery() {
    return supabase
      .from("posts")
      .select(POST_COLUMNS)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(fetchLimit);
  }

  // Visionados conjuntos (#1220), solo en el feed de inicio: el post `joint` lo
  // firma quien creó el visionado, que puede no ser alguien a quien sigues. Se
  // piden aparte (mismo orden, cursor y límite) y se funden: la unión de los
  // `fetchLimit` primeros de cada consulta contiene los `fetchLimit` primeros
  // del total, así que el keyset sigue siendo exacto.
  const jointViewingIds =
    includePersons && !isActorFeed && !reviewsOnly ? await jointViewingIdsFor(supabase, authorIds) : [];

  const [authorPosts, jointPosts] = includePersons
    ? await Promise.all([
        postsQuery((q) => q.in("author_id", authorIds)),
        jointViewingIds.length
          ? postsQuery((q) => q.eq("kind", "joint").eq("source_kind", "joint_viewing").in("source_id", jointViewingIds))
          : Promise.resolve({ data: [] as PostRow[], error: null }),
      ])
    : [
        { data: [] as PostRow[], error: null },
        { data: [] as PostRow[], error: null },
      ];
  if (authorPosts.error) throw authorPosts.error;
  if (jointPosts.error) throw jointPosts.error;
  const postRowsById = new Map<string, PostRow>();
  for (const r of [...((authorPosts.data ?? []) as PostRow[]), ...((jointPosts.data ?? []) as PostRow[])]) {
    postRowsById.set(r.id, r);
  }
  const postRows = [...postRowsById.values()]
    // Por instante, no por cadena: Postgres omite la fracción cuando es cero y
    // la comparación de texto ordenaría mal (ver cursorSourceFilter).
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0))
    .slice(0, fetchLimit);

  // El `finished` suelto de un visionado conjunto visible se oculta en inicio;
  // en el perfil (feed de actor) se queda, que es la actividad de esa persona.
  // En «Reseñas» también: ese filtro no trae posts `joint`, y ocultar el
  // `finished` dejaría la reseña fuera de todas partes.
  const visibleRows =
    isActorFeed || reviewsOnly ? postRows : await withoutJointFinished(supabase, postRows);
  const [drafts, wallReactions] = await Promise.all([
    resolvePostDrafts(supabase, visibleRows, reviewsOnly),
    isActorFeed && options.profileWall ? getWallReactions(supabase, visibleRows) : null,
  ]);

  // --- Mezcla, orden y corte de página ----------------------------------------

  const entries: Array<
    | { source: "person"|"experience"|"wrap_up"; id: string; eventDate: string; orderDate: string; sortDate: string; event: SocialPostDraft }
    | { source: "club"; id: string; eventDate: string; orderDate: string; sortDate: string; event: ClubFeedEvent }
  > = [
    ...drafts.map(
      (event) => ({ source: isWrapUpEvent(event)?"wrap_up":isExperienceEvent(event)?"experience":"person", id: event.id, eventDate: event.eventDate, orderDate: event.orderDate, sortDate: event.sortDate, event }) as const,
    ),
    ...clubResult.events.map(
      (event) => ({ source: "club", id: event.id, eventDate: event.eventDate, orderDate: event.eventDate, sortDate: event.eventDate, event }) as const,
    ),
  ];

  // Orden total (día desc, instante desc, id desc) — espejo de `isAfterCursor`.
  // Cada post es una tarjeta y ninguna se solapa, así que el corte es un slice.
  entries.sort(compareEntries);
  const fresh = cursor ? entries.filter((e) => isAfterCursor(e, cursor)) : entries;

  // Horizonte: una fuente que topó su `limit` no dice nada de lo que hay tras
  // su última fila BRUTA, así que nada más antiguo que esa fila —de ninguna
  // fuente— puede servirse aún. Sin esta cota, los posts descartados al
  // resolver (el `finished` tapado por su visionado conjunto, una obra
  // borrada) dejaban huecos que rellenaba una actividad de club semanas más
  // vieja; el cursor salía de ella y la página siguiente se saltaba todos los
  // posts intermedios, que nunca se llegaron a pedir («hace 8 días» → «hace
  // 75 días» en producción). Se toma la frontera más reciente de las dos.
  const boundaries: OrderableEntry[] = [];
  const lastPost = postRows.length >= fetchLimit ? postRows[postRows.length - 1] : undefined;
  if (lastPost) boundaries.push({ orderDate: lastPost.created_at, sortDate: lastPost.created_at, id: `posts:${lastPost.id}` });
  if (clubResult.rowCount >= fetchLimit && clubResult.lastRow) {
    const { id, created_at } = clubResult.lastRow;
    boundaries.push({ orderDate: created_at, sortDate: created_at, id: `club_activities:${id}` });
  }
  const horizon = boundaries.sort(compareEntries)[0] ?? null;
  const withinHorizon = horizon ? fresh.filter((e) => compareEntries(e, horizon) <= 0) : fresh;
  const page = withinHorizon.slice(0, pageSize);

  // Interacciones y borrado solo para los posts de ESTA página (referencias a
  // los mismos drafts, así que finalizarlos abajo ya los ve resueltos).
  const personDrafts: SocialPostDraft[] = [];
  for (const entry of page) {
    if (entry.source === "club") continue;
    const draft = entry.event;
    if (wallReactions && "verb" in draft && isWallCoverVerb(draft.verb)) {
      const target = wallReactions.get(draft.postId);
      if (!target || !draft.interactionTarget) throw new Error(`Interaction target missing for post:${draft.postId}`);
      draft.interactionTarget.interactionTargetId = target.id;
      draft.reactionCount = target.count;
    } else {
      personDrafts.push(draft);
    }
  }
  await Promise.all([
    resolvePostInteractions(supabase, viewerId, personDrafts),
    resolveMilestoneContext(supabase, viewerId, personDrafts.filter((e):e is FeedEventDraft=>!isExperienceEvent(e)&&!isWrapUpEvent(e))),
  ]);

  const finalizedPage: FeedEntry[] = page.map((entry) =>
    entry.source === "club"
      ? entry
      : isWrapUpEvent(entry.event)?{source:"wrap_up",id:entry.id,eventDate:entry.eventDate,orderDate:entry.orderDate,sortDate:entry.sortDate,event:finalizePostDraft(entry.event)}
      : isExperienceEvent(entry.event)?{source:"experience",id:entry.id,eventDate:entry.eventDate,orderDate:entry.orderDate,sortDate:entry.sortDate,event:finalizePostDraft(entry.event)}:{
          source: "person",
          id: entry.id,
          eventDate: entry.eventDate,
          orderDate: entry.orderDate,
          sortDate: entry.sortDate,
          event: finalizePostDraft(entry.event),
        },
  );

  // El feed se agota solo cuando ninguna fuente topó su límite (no hay
  // horizonte) Y se sirvió todo lo fresco. Página llena: el cursor es la última
  // servida. Página corta con horizonte: todo lo anterior a él ya se sirvió o
  // se descartó, así que el cursor salta al horizonte — también si la página
  // sale vacía porque se descartaron todas sus filas, que antes cortaba el feed.
  const last = page[page.length - 1];
  const hasMore = horizon !== null || page.length < fresh.length;
  const nextCursor = !hasMore
    ? null
    : page.length === pageSize || !horizon
      ? makeCursor(last)
      : makeCursor(horizon);

  const knownUsernames = await resolveKnownMentions(
    supabase,
    personDrafts.flatMap(postMentionTexts),
  );

  return { events: finalizedPage, nextCursor, knownUsernames };
}

// Carga UN post por id para la ruta `/post/[id]`. La RLS de `posts` gatea la
// visibilidad (audiencia = perfil), así que "no visible" y "no existe" vuelven
// igual: `null` → la page hace `notFound()`. Reutiliza la MISMA resolución que
// el feed (`resolvePostDrafts`/`resolvePostInteractions`), de modo que la
// tarjeta y su hilo se pintan idénticos a como salen en el feed.
export async function getPostEvent(
  supabase: SupabaseServerClient,
  viewerId: string | null,
  postId: string,
): Promise<{ event: PostFeedEvent; knownUsernames: string[] } | null> {
  const { data, error } = await supabase.from("posts").select(POST_COLUMNS).eq("id", postId).maybeSingle();
  if (error) throw error;
  if (!data) return null;

  const drafts = await resolvePostDrafts(supabase, [data as PostRow], false, true); // fullBody: la ruta propia sirve la reseña entera, no el extracto
  // Ancla o autor no resolubles ⇒ nada que pintar (mismo criterio que el feed).
  if (drafts.length === 0) return null;

  await resolvePostInteractions(supabase, viewerId, drafts);
  const event = finalizePostDraft(drafts[0]);
  const knownUsernames = await resolveKnownMentions(supabase, postMentionTexts(event));
  return { event, knownUsernames };
}

// --- Contexto de descubrimiento de `/post/[id]` (posts Spec 2b, Propuesta B) ---
// Enriquece la página del post para que no quede vacía: otros posts DEL AUTOR y
// otros posts SOBRE LA MISMA OBRA (de otra gente). No lleva interacciones (los
// mini-cards no las pintan), así que evita el batch de reacciones/comentarios.
// La RLS de `posts` filtra por audiencia: un tercero solo ve lo que puede ver.
//
// Los AVANCES (`kind = 'progressed'`) quedan FUERA de los dos raíles: son un
// latido de lectura, no una pieza de conversación, y como una misma persona
// genera decenas sobre la MISMA obra, saturaban el bloque con posts del mismo
// ítem y el descubrimiento dejaba de descubrir. En «Más de {usuario}» el filtro
// vive en la RPC (20260879) para que el `limit` cuente candidatos válidos; en
// «Más sobre la obra», en el `.neq` de la consulta de abajo.
export type RelatedPost = {
  postId: string;
  kind: PostKind;
  itemTitle: string;
  itemCoverUrl: string | null;
  authorUsername: string;
  authorDisplayName: string | null;
  authorAvatarUrl: string | null;
};

export type PostContext = {
  moreByAuthor: RelatedPost[];
  moreAboutWork: RelatedPost[];
};

const RELATED_LIMIT = 4;

function toRelatedPost(d: FeedEventDraft|ExperienceFeedDraft): RelatedPost {
  return {
    postId: d.postId,
    kind: d.kind!, // resolvePostDrafts siempre lo informa (base.kind = r.kind)
    itemTitle: isExperienceEvent(d)?d.experience.title:d.itemTitle,
    itemCoverUrl: isExperienceEvent(d)?(d.experience.coverPhotoId?`/api/experience-photos/${d.experience.coverPhotoId}`:null):d.itemCoverUrl,
    authorUsername: d.actorUsername,
    authorDisplayName: d.actorDisplayName,
    authorAvatarUrl: d.actorAvatarUrl,
  };
}

export async function getPostContext(
  supabase: SupabaseServerClient,
  event: PostFeedEvent,
): Promise<PostContext> {
  const empty: PostContext = { moreByAuthor: [], moreAboutWork: [] };
  if (!event.postId) return empty;
  // Experiencias y crónicas no tienen obra: solo «Más de {usuario}», y sin
  // crónicas en el raíl (sus mini-cards pintan una obra que estas no tienen).
  if(isExperienceEvent(event)||isWrapUpEvent(event)) {
    const {data,error}=await supabase.from("posts").select(POST_COLUMNS).eq("author_id",event.actorId).neq("id",event.postId).neq("kind","progressed").neq("kind","wrap_up").order("created_at",{ascending:false}).order("id",{ascending:false}).limit(RELATED_LIMIT);
    if(error)throw error;
    return {moreByAuthor:(await resolvePostDrafts(supabase,((data??[]) as PostRow[]).filter(r=>!isWrapUpRow(r)),false)).filter((d):d is FeedEventDraft|ExperienceFeedDraft=>!isWrapUpEvent(d)).sort((a,b)=>Date.parse(b.sortDate)-Date.parse(a.sortDate)).map(toRelatedPost),moreAboutWork:[]};
  }
  // Ancla REAL de la obra: para un pensamiento vive en `thought.anchor`
  // (itemType/itemId son un placeholder inerte, ver FeedEvent); para el resto,
  // el par itemType/itemId ES el ancla de catálogo.
  const anchorType: AnchorType = event.thought?.anchor.type ?? event.itemType;
  const anchorId = event.thought?.anchor.id ?? event.itemId;

  // Se pide un pequeño excedente sobre RELATED_LIMIT: `resolvePostDrafts`
  // descarta posts con ancla/autor no resolubles, y así el corte no se queda
  // corto por uno descartado.
  const fetchLimit = RELATED_LIMIT + 2;
  const [byAuthor, aboutWork] = await Promise.all([
    // "Más de {usuario}" por CONTINUIDAD TEMÁTICA: no los más recientes a secas,
    // sino los del autor sobre obras EMPARENTADAS con la del post actual
    // (misma saga > misma obra > géneros compartidos), rellenando con recientes
    // si no hay bastante. El ranking vive en SQL (`related_posts_by_author`,
    // 20260851) — un round-trip, usa el índice GIN de géneros, y devuelve
    // `setof posts` para reusar `resolvePostDrafts`, que conserva el orden. RLS
    // de `posts` sigue filtrando audiencia (la función es SECURITY INVOKER).
    supabase.rpc("related_posts_by_author", {
      p_author_id: event.actorId,
      p_anchor_type: anchorType,
      p_anchor_id: anchorId,
      p_exclude_post_id: event.postId,
      p_limit: fetchLimit,
    }),
    supabase
      .from("posts")
      .select(POST_COLUMNS)
      .eq("anchor_type", anchorType)
      .eq("anchor_id", anchorId)
      .neq("author_id", event.actorId)
      .neq("id", event.postId)
      .neq("kind", "progressed")
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(fetchLimit),
  ]);
  if (byAuthor.error) throw byAuthor.error;
  if (aboutWork.error) throw aboutWork.error;

  const [byAuthorDrafts, aboutWorkDrafts] = await Promise.all([
    resolveCatalogPostDrafts(supabase, (byAuthor.data ?? []) as PostRow[], false),
    resolveCatalogPostDrafts(supabase, (aboutWork.data ?? []) as PostRow[], false),
  ]);

  // Segundo cinturón para los avances: si la base a la que apunta este entorno
  // aún corre la versión previa de `related_posts_by_author` (el ledger de
  // migraciones NO prueba qué hay desplegado), el raíl seguiría colándolos.
  const sinAvances = (drafts: FeedEventDraft[]) => drafts.filter((d) => d.kind !== "progressed");

  return {
    moreByAuthor: sinAvances(byAuthorDrafts).slice(0, RELATED_LIMIT).map(toRelatedPost),
    moreAboutWork: sinAvances(aboutWorkDrafts).slice(0, RELATED_LIMIT).map(toRelatedPost),
  };
}

// --- Tipos de fila de las queries (Supabase no los infiere del builder) --------
type PostRow = {
  id: string;
  author_id: string;
  // `wrap_up` (crónica publicada) no es un PostKind/AnchorType de catálogo: no
  // lo crea createPost ni se notifica por kind; solo se LEE aquí.
  kind: PostKind | "wrap_up";
  anchor_type: AnchorType | "wrap_up";
  anchor_id: string;
  source_kind: "pass" | "progress_session" | "episode_watch" | "joint_viewing" | "experience_review" | "wrap_up_share" | null;
  source_id: string | null;
  body: string | null;
  is_spoiler: boolean;
  created_at: string;
};
/** Fila de un post de catálogo (sin crónicas: esas se resuelven en resolvePostDrafts). */
type CatalogPostRow = PostRow & { kind: PostKind; anchor_type: AnchorType };
type BookRow = { id: string; title: string | null; author: string | null; cover_url: string | null; total_pages: number | null; published_year: number | null };
type ScreenRow = { id: string; title: string | null; cover_url: string | null; release_year: number | null };
type SeriesRow = ScreenRow & { total_seasons: number | null };
type NamedRow = { id: string; name: string; cover_url: string | null };
type PersonRow = { id: string; name: string; photo_url: string | null };
type PassRow = { id: string; started_on: string | null; finished_on: string | null; rating: number | null };
type SessionRow = { id: string; duration_minutes: number | null; position: unknown };
type EpisodeRow = { id: string; user_id: string; series_id: string; season_number: number; episode_number: number; rating: number | null; review: string | null; review_is_spoiler: boolean; watched_on: string };
type EpisodeTitleRow = { series_id: string; season_number: number; episode_number: number; title: string | null };
type ReviewRow = { id: string; moment_id: string; rating: number | null; body: string | null };
type ActorRow = { user_id: string | null; username: string | null; display_name: string | null; avatar_url: string | null };
