import "server-only";
import { getCurrentUser, type createClient } from "@/lib/supabase/server";
import { signVoiceNoteUrls } from "@/lib/storage/voice-notes";
import { getInteractionTargetRefs } from "./interaction-targets";
import {
  anyViewerReacted,
  emptyReactions,
  totalReactions,
  type InteractionComment,
  type InteractionSummary,
  type TargetType,
} from "./interactions";

// Lectura en lote de reacciones y comentarios de un conjunto de targets del
// MISMO tipo — cada call site trabaja con uno solo (get-community.ts con
// diary_entry, get-episode-reviews.ts con episode_watch), así que no hace falta
// mezclarlos en una llamada.
//
// Separado de `interactions.ts` en F1-027: allí viven los tipos y las
// constantes, que importan componentes de cliente, y aquí lo que toca BD y
// sesión. Ver la cabecera de aquel fichero para el modo de fallo concreto.

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

// Hilo esperado corto (Reddit-lite, Q del diseño); sin paginación en este MVP.
const COMMENT_PREFETCH_LIMIT = 20;

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
}

async function resolveAuthorNames(
  supabase: SupabaseServerClient,
  userIds: string[],
): Promise<
  Map<string, { name: string; username: string | null; avatarUrl: string | null }>
> {
  if (userIds.length === 0) return new Map();
  const { data, error } = await supabase
    .from("profile_identities")
    .select("user_id, username, display_name, avatar_url")
    .in("user_id", userIds);
  if (error) throw error;
  return new Map(
    (data ?? [])
      .filter(
        (p): p is typeof p & { user_id: string } => p.user_id != null,
      )
      .map((p) => [
        p.user_id,
        {
          name: p.display_name || p.username || "—",
          username: p.username ?? null,
          avatarUrl: p.avatar_url ?? null,
        },
      ]),
  );
}

export async function getModeratableIds(
  supabase: SupabaseServerClient,
  targetType: TargetType,
  targetIds: string[],
): Promise<Set<string>> {
  const { data, error } = await supabase.rpc("moderatable_target_ids", {
    candidate_target_type: targetType,
    candidate_target_ids: targetIds,
  });
  if (error) throw error;
  return new Set<string>(data ?? []);
}

export async function getInteractionSummary(
  supabase: SupabaseServerClient,
  targetType: TargetType,
  targetIds: string[],
  moderation?: Promise<ReadonlySet<string>>,
): Promise<Map<string, InteractionSummary>> {
  const summaries = new Map<string, InteractionSummary>();
  if (targetIds.length === 0) return summaries;

  const targetRefs = await getInteractionTargetRefs(
    supabase,
    targetIds.map((sourceId) => ({ kind: targetType, sourceId })),
  );
  const sourceIdByTargetId = new Map<string, string>();
  const interactionTargetIds: string[] = [];
  for (const sourceId of targetIds) {
    const targetRef = targetRefs.get(`${targetType}:${sourceId}`);
    if (!targetRef) {
      throw new Error(`Interaction target missing for ${targetType}:${sourceId}`);
    }
    summaries.set(sourceId, {
      interactionTargetId: targetRef.id,
      reactionCount: 0,
      viewerReacted: false,
      commentCount: 0,
      comments: [],
      reactions: emptyReactions(),
    });
    sourceIdByTargetId.set(targetRef.id, sourceId);
    interactionTargetIds.push(targetRef.id);
  }

  const user = await getCurrentUser();

  const [reactionsResult, commentsResult] = await Promise.all([
    supabase
      .from("reactions")
      .select("interaction_target_id, user_id, kind")
      .in("interaction_target_id", interactionTargetIds)
      .order("created_at", { ascending: true }),
    supabase
      .from("comments")
      .select(
        "id, interaction_target_id, author_id, body, created_at, parent_id, is_spoiler, pinned, edited_at, audio_path, audio_duration_ms, audio_peaks",
      )
      .in("interaction_target_id", interactionTargetIds)
      .order("created_at", { ascending: true }),
  ]);

  if (reactionsResult.error) throw reactionsResult.error;
  if (commentsResult.error) throw commentsResult.error;

  for (const r of reactionsResult.data ?? []) {
    const sourceId = sourceIdByTargetId.get(r.interaction_target_id);
    const s = sourceId ? summaries.get(sourceId) : undefined;
    if (!s) continue;
    const emoji = r.kind;
    if (!emoji) continue; // fila sin kind: ignora, no rompas
    const tally = (s.reactions[emoji] ??= { count: 0, viewerReacted: false });
    tally.count += 1;
    if (user && r.user_id === user.id) tally.viewerReacted = true;
  }
  for (const s of summaries.values()) {
    s.reactionCount = totalReactions(s.reactions);
    s.viewerReacted = anyViewerReacted(s.reactions);
  }

  const commentRows = commentsResult.data ?? [];
  if (!commentRows.length) return summaries;
  const authorIds = [...new Set(commentRows.map((c) => c.author_id))];
  const [nameByAuthor, commentTargetRefs, audioUrls, moderatableTargetIds, owners] = await Promise.all([
    resolveAuthorNames(supabase, authorIds),
    getInteractionTargetRefs(
      supabase,
      commentRows.map((comment) => ({ kind: "comment", sourceId: comment.id })),
    ),
    signVoiceNoteUrls([
      ...new Set(
        commentRows
          .map((c) => c.audio_path)
          .filter((p): p is string => p != null),
      ),
    ]),
    user ? moderation ?? getModeratableIds(supabase, targetType, targetIds) : new Set<string>(),
    supabase.from("interaction_targets").select("id, owner_id").in("id", interactionTargetIds),
  ]);
  if (owners.error) throw owners.error;
  const viewerOwnsTarget = new Set(
    (owners.data ?? [])
      .filter((r) => user && r.owner_id === user.id)
      .map((r) => sourceIdByTargetId.get(r.id)!)
      .filter(Boolean),
  );

  const seenPerTarget = new Map<string, number>();
  for (const c of commentRows) {
    const sourceId = sourceIdByTargetId.get(c.interaction_target_id);
    if (!sourceId) continue;
    const s = summaries.get(sourceId);
    if (!s) continue;
    const commentTargetRef = commentTargetRefs.get(`comment:${c.id}`);
    if (!commentTargetRef) {
      // Un comentario cuyo target canónico no resuelve es un hecho de
      // VISIBILIDAD (el espectador no lo ve por RLS), no corrupción: se
      // descarta ese comentario, no el lote entero (#340). El throw estricto
      // se mantiene solo a nivel de fuente, arriba.
      console.error(
        `[social] interaction target unresolved, skipping comment:${c.id}`,
      );
      continue;
    }
    s.commentCount += 1;
    const seen = (seenPerTarget.get(c.interaction_target_id) ?? 0) + 1;
    seenPerTarget.set(c.interaction_target_id, seen);
    if (seen > COMMENT_PREFETCH_LIMIT) continue;
    const identity = nameByAuthor.get(c.author_id) ?? {
      name: "—",
      username: null,
      avatarUrl: null,
    };
    s.comments.push({
      id: c.id,
      interactionTargetId: commentTargetRef.id,
      authorId: c.author_id,
      author: identity.name,
      authorUsername: identity.username,
      authorAvatarUrl: identity.avatarUrl,
      initials: initials(identity.name) || "?",
      body: c.body,
      createdAt: c.created_at,
      isOwn: user?.id === c.author_id,
      canDelete: user?.id === c.author_id || moderatableTargetIds.has(sourceId),
      canEdit: user?.id === c.author_id && c.audio_path == null,
      // Fijar es SOLO del dueño del target (no moderador/admin) — ver
      // 20260839_pin_comment_owner_only.sql. `moderatableTargetIds` se sigue
      // usando para `canDelete` (moderar = borrar sí es de admin/moderador).
      canPin: viewerOwnsTarget.has(sourceId),
      parentId: c.parent_id,
      isSpoiler: c.is_spoiler,
      pinned: c.pinned,
      edited: c.edited_at != null,
      // Si la firma falló (objeto perdido, storage caído) el comentario se
      // pinta como texto vacío en vez de un chip roto: audio null y a seguir.
      audio:
        c.audio_path && audioUrls.get(c.audio_path)
          ? {
              url: audioUrls.get(c.audio_path)!,
              durationMs: c.audio_duration_ms ?? 0,
              peaks: (c.audio_peaks ?? []).map(Number),
            }
          : null,
      reactionCount: 0,
      viewerReacted: false,
      reactions: emptyReactions(),
    });
  }

  // Reacciones sobre los propios comentarios (like en comentario, EPIC-05
  // Bloque F) -- segunda query batch, los ids de comentario no se conocen
  // hasta después de la query de arriba. commentById indexa por id sobre
  // TODOS los comentarios devueltos (no solo los de la página de
  // COMMENT_PREFETCH_LIMIT que ya están en s.comments) para no complicar el
  // filtrado -- reacciones de comentarios fuera de la página prefetch
  // simplemente no encuentran destino en el bucle de abajo y se ignoran.
  // Mismo criterio que arriba: los comentarios sin target resoluble se caen
  // del lote en vez de tumbarlo (#340).
  const commentInteractionTargetIds = commentRows
    .map((c) => commentTargetRefs.get(`comment:${c.id}`)?.id)
    .filter((id): id is string => id !== undefined);
  if (commentInteractionTargetIds.length > 0) {
    const { data: commentReactions, error: commentReactionsError } = await supabase
      .from("reactions")
      .select("interaction_target_id, user_id, kind")
      .in("interaction_target_id", commentInteractionTargetIds)
      .order("created_at", { ascending: true });
    if (commentReactionsError) throw commentReactionsError;

    const commentById = new Map<string, InteractionComment>();
    for (const s of summaries.values()) {
      for (const c of s.comments) commentById.set(c.interactionTargetId, c);
    }
    for (const r of commentReactions ?? []) {
      const c = commentById.get(r.interaction_target_id);
      if (!c) continue;
      const emoji = r.kind;
      if (!emoji) continue;
      const tally = (c.reactions[emoji] ??= { count: 0, viewerReacted: false });
      tally.count += 1;
      if (user && r.user_id === user.id) tally.viewerReacted = true;
    }
    for (const c of commentById.values()) {
      c.reactionCount = totalReactions(c.reactions);
      c.viewerReacted = anyViewerReacted(c.reactions);
    }
  }

  return summaries;
}
