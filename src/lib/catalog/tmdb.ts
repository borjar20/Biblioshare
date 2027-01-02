import type { CreditRole } from "@/lib/people/types";
import { mapTmdbJob } from "@/lib/people/map-tmdb-job";
import { isSelfAppearance } from "@/lib/people/credit-noise";
import type { SearchResult } from "./types";
import { resolveGenresFromIds } from "./tmdb-genres";
import { CatalogProviderError, requireProviderResponse } from "./provider-error";
import { isHardToRead, needsEnglish, pickReadable, type EnglishFallback } from "./readable-title";

const TMDB_IMAGE_BASE = "https://image.tmdb.org/t/p/w342";
const TMDB_LOGO_BASE = "https://image.tmdb.org/t/p/w92";
const TMDB_PROFILE_BASE = "https://image.tmdb.org/t/p/w185";
const TMDB_STILL_BASE = "https://image.tmdb.org/t/p/w300";
// Backdrop apaisado para el hero de la ficha (spec 2026-09-23 ficha cinemática).
// w1280 y no `original`: el hero mide como mucho ~1920 de ancho a 420 de alto, y
// next/image ya pide el tamaño que toque al CDN.
const TMDB_BACKDROP_BASE = "https://image.tmdb.org/t/p/w1280";
const WATCH_PROVIDERS_REGION = "ES";

export function tmdbBackdropUrl(path: string | null | undefined): string | null {
  return path ? `${TMDB_BACKDROP_BASE}${path}` : null;
}

type TmdbSearchResponse = {
  results?: Array<{
    id: number;
    title?: string; // movie
    original_title?: string; // movie
    name?: string; // tv
    original_name?: string; // tv
    poster_path: string | null;
    release_date?: string; // movie
    first_air_date?: string; // tv
    overview?: string;
    genre_ids?: number[];
  }>;
};

async function tmdbSearch(kind: "movie" | "tv", query: string, language = "es-ES", strict = false) {
  const accessToken = process.env.TMDB_API_KEY;
  if (!accessToken) {
    if (strict) throw new CatalogProviderError("configuration");
    return [];
  }

  const url = new URL(`https://api.themoviedb.org/3/search/${kind}`);
  url.searchParams.set("query", query);
  url.searchParams.set("language", language);

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
    next: { revalidate: 3600 },
  });
  if (strict) requireProviderResponse(res);
  if (!res.ok) return [];

  const data: TmdbSearchResponse = await res.json();
  return data.results ?? [];
}

type TmdbMovieResult = NonNullable<TmdbSearchResponse["results"]>[number];

function mapMovieResult(r: TmdbMovieResult): SearchResult {
  return {
    itemType: "movie" as const,
    externalId: String(r.id),
    title: r.title!,
    // Título original (idioma de rodaje). El matcher del importador lo compara
    // junto al `title` traducido y al internacional en inglés.
    originalTitle: r.original_title ?? null,
    // No director available from a search-results response (needs a
    // separate credits call); the year is shown via `year`.
    subtitle: null,
    coverUrl: r.poster_path ? `${TMDB_IMAGE_BASE}${r.poster_path}` : null,
    year: r.release_date ? Number(r.release_date.slice(0, 4)) || null : null,
    synopsis: r.overview ?? null,
    genres: resolveGenresFromIds(r.genre_ids),
  };
}

export async function searchMovies(query: string): Promise<SearchResult[]> {
  const results = await tmdbSearch("movie", query);
  return withReadableTitles("movie", query, results.filter((r) => r.title).map(mapMovieResult));
}

// Búsqueda: solo si algún resultado sale con título ilegible (ver
// readable-title.ts) se repite la MISMA búsqueda en en-US y se cruza por id. Una
// búsqueda de cine español o anglosajón no paga la segunda llamada. Aquí solo se
// arregla el título: la sinopsis de un resultado de búsqueda no se persiste.
async function withReadableTitles(
  kind: "movie" | "tv",
  query: string,
  results: SearchResult[]
): Promise<SearchResult[]> {
  if (!results.some((r) => isHardToRead(r.title))) return results;
  const english = await tmdbSearch(kind, query, "en-US");
  const byId = new Map(english.map((e) => [String(e.id), e.title ?? e.name]));
  return results.map((r) => {
    const { title } = pickReadable(
      { title: r.title, synopsis: r.synopsis },
      { title: byId.get(r.externalId) }
    );
    return { ...r, title: title ?? r.title };
  });
}

/**
 * Los candidatos para casar una fila de Letterboxd, con los TRES títulos que
 * puede tener una película anotados.
 *
 * Letterboxd construye su catálogo desde TMDB **en-US**, así que su `diary.csv`
 * exporta el título en inglés: "Spirited Away", que no es ni el `title` es-ES
 * que cacheamos ("El viaje de Chihiro") ni el `original_title` (千と千尋の神隠し).
 * La PR #356 dio por hecho que exportaba el original y por eso todo el cine no
 * anglosajón seguía sin casar. Ver decisiones.md (2026-08-03).
 *
 * Se consulta en **en-US**, no en es-ES, y eso importa por dos motivos. Uno: el
 * título que hay que casar es el inglés. Dos: TMDB ordena por relevancia CONTRA
 * EL TÍTULO EN ESE IDIOMA, así que buscar "Parasite" en es-ES deja la película
 * de Bong Joon-ho (allí "Parásitos") fuera de la primera página — 95 resultados
 * en 5 páginas, y la buena no está en la primera.
 *
 * Por eso el `title` de estos candidatos viene EN INGLÉS y va anotado también
 * como `englishTitle`: son de usar y tirar, para comparar y para enseñárselos al
 * usuario cuando tiene que desempatar. La ficha en español se pide por id
 * (`getMovieAsSearchResult`) solo para la que acaba eligiéndose, que es la única
 * que se cachea — así el catálogo no se llena de títulos ingleses y se gasta una
 * llamada por película nueva en vez de dos por fila.
 */
export async function searchMoviesForImport(query: string, strict = false): Promise<SearchResult[]> {
  const results = await tmdbSearch("movie", query, "en-US", strict);
  return results
    .filter((r) => r.title)
    .map((r) => ({ ...mapMovieResult(r), englishTitle: r.title ?? null }));
}

/**
 * Ficha en español de una película por id, con la forma de un resultado de
 * búsqueda. Es lo que se cachea cuando el importador da de alta una película:
 * sus candidatos vienen en inglés (ver `searchMoviesForImport`) y guardarlos tal
 * cual dejaría "Parasite" en un catálogo que en todas partes dice "Parásitos".
 */
export async function getMovieAsSearchResult(
  tmdbId: number
): Promise<SearchResult | null> {
  const data = await tmdbGet<{
    title?: string;
    original_title?: string;
    poster_path: string | null;
    release_date?: string;
    overview?: string;
    genres?: Array<{ id: number }>;
  }>(`/movie/${tmdbId}?language=es-ES`);
  if (!data?.title) return null;

  return mapMovieResult({
    id: tmdbId,
    title: data.title,
    original_title: data.original_title,
    poster_path: data.poster_path,
    release_date: data.release_date,
    overview: data.overview,
    // El endpoint de ficha devuelve los géneros como objetos, no como ids.
    genre_ids: (data.genres ?? []).map((g) => g.id),
  });
}

export type WatchProvider = {
  id: number;
  name: string;
  logoUrl: string;
};

export type WatchProviders = {
  // TMDB's own watch page for this title/region — required attribution
  // link when displaying this data (see docs/REQUIREMENTS.md §7.25).
  tmdbLink: string;
  flatrate: WatchProvider[];
};

type TmdbWatchProvidersResponse = {
  results?: Record<
    string,
    {
      link?: string;
      flatrate?: Array<{ provider_id: number; provider_name: string; logo_path: string }>;
    }
  >;
};

// TMDB's /watch/providers endpoint surfaces the same regional streaming
// availability data as JustWatch (TMDB has a data-sharing agreement with
// them) — no separate JustWatch integration needed. See docs/REQUIREMENTS.md
// §7.25.
export async function getWatchProviders(
  kind: "movie" | "tv",
  tmdbId: number
): Promise<WatchProviders | null> {
  const accessToken = process.env.TMDB_API_KEY;
  if (!accessToken) return null;

  const res = await fetch(
    `https://api.themoviedb.org/3/${kind}/${tmdbId}/watch/providers`,
    { headers: { Authorization: `Bearer ${accessToken}` }, next: { revalidate: 86400 } }
  );
  if (!res.ok) return null;

  const data: TmdbWatchProvidersResponse = await res.json();
  const region = data.results?.[WATCH_PROVIDERS_REGION];
  if (!region) return null;

  const flatrate = (region.flatrate ?? []).map((p) => ({
    id: p.provider_id,
    name: p.provider_name,
    logoUrl: `${TMDB_LOGO_BASE}${p.logo_path}`,
  }));

  if (flatrate.length === 0 && !region.link) return null;

  return {
    tmdbLink: region.link ?? `https://www.themoviedb.org/${kind}/${tmdbId}/watch`,
    flatrate,
  };
}

// ── Detalles enriquecidos: reparto/equipo, personas y colecciones (sagas) ────
// Alimentan las fichas de persona (§7.34) y la pertenencia a saga. Se consumen
// de forma perezosa ("cache-as-you-go") al abrir una ficha; ver src/lib/people
// y src/lib/sagas.

const MAX_CAST = 10;

// Trabajos de equipo que nos interesan (top-billed + roles clave); el resto se
// descarta para no saturar la ficha. `created_by` (series) se mapea aparte.
const CREW_JOB_ROLES: Record<string, CreditRole> = {
  Director: "director",
  Writer: "writer",
  Screenplay: "writer",
  Story: "writer",
};

type TmdbCreditsPayload = {
  cast?: Array<{
    id: number;
    name: string;
    character?: string | null;
    profile_path: string | null;
    order?: number;
  }>;
  crew?: Array<{
    id: number;
    name: string;
    job?: string;
    profile_path: string | null;
  }>;
};

export type CreditPerson = {
  tmdbId: number;
  name: string;
  photoUrl: string | null;
  role: CreditRole;
  character: string | null;
  billingOrder: number | null;
};

export type ScreenCollection = {
  tmdbId: number;
  name: string;
  coverUrl: string | null;
};

export type ScreenDetails = {
  collection: ScreenCollection | null;
  credits: CreditPerson[];
  /** Backdrop apaisado (w1280) para el hero de la ficha; null si TMDB no tiene. */
  backdropUrl: string | null;
  // Size data for time-to-complete estimates (§7.22). Movie-only/series-only
  // fields are null on the other type.
  runtimeMinutes: number | null;
  numberOfEpisodes: number | null;
  numberOfSeasons: number | null;
  episodeRuntimeMinutes: number | null;
};

function profileUrl(path: string | null | undefined): string | null {
  return path ? `${TMDB_PROFILE_BASE}${path}` : null;
}

async function tmdbGet<T>(path: string, strict = false): Promise<T | null> {
  const accessToken = process.env.TMDB_API_KEY;
  if (!accessToken) {
    if (strict) throw new CatalogProviderError("configuration");
    return null;
  }

  const res = await fetch(`https://api.themoviedb.org/3${path}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    next: { revalidate: 86400 },
  });
  if (strict) requireProviderResponse(res);
  if (!res.ok) return null;
  return (await res.json()) as T;
}

function mapScreenCredits(
  credits: TmdbCreditsPayload | undefined,
  creators: Array<{ id: number; name: string; profile_path: string | null }> = []
): CreditPerson[] {
  const out: CreditPerson[] = [];
  const seen = new Set<string>(); // dedupe por (tmdbId, role)

  for (const c of creators) {
    const key = `${c.id}:creator`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      tmdbId: c.id,
      name: c.name,
      photoUrl: profileUrl(c.profile_path),
      role: "creator",
      character: null,
      billingOrder: null,
    });
  }

  const cast = (credits?.cast ?? [])
    .slice()
    .sort((a, b) => (a.order ?? 999) - (b.order ?? 999))
    .slice(0, MAX_CAST);
  for (const c of cast) {
    const key = `${c.id}:cast`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      tmdbId: c.id,
      name: c.name,
      photoUrl: profileUrl(c.profile_path),
      role: "cast",
      character: c.character ?? null,
      billingOrder: c.order ?? null,
    });
  }

  for (const c of credits?.crew ?? []) {
    const role = c.job ? CREW_JOB_ROLES[c.job] : undefined;
    if (!role) continue;
    const key = `${c.id}:${role}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      tmdbId: c.id,
      name: c.name,
      photoUrl: profileUrl(c.profile_path),
      role,
      character: null,
      billingOrder: null,
    });
  }

  return out;
}

export async function getMovieDetails(
  tmdbId: number
): Promise<ScreenDetails | null> {
  const data = await tmdbGet<{
    belongs_to_collection: {
      id: number;
      name: string;
      poster_path: string | null;
    } | null;
    credits?: TmdbCreditsPayload;
    runtime?: number | null;
    backdrop_path?: string | null;
  }>(`/movie/${tmdbId}?language=es-ES&append_to_response=credits`);
  if (!data) return null;

  const c = data.belongs_to_collection;
  return {
    collection: c
      ? {
          tmdbId: c.id,
          name: c.name,
          coverUrl: c.poster_path ? `${TMDB_IMAGE_BASE}${c.poster_path}` : null,
        }
      : null,
    credits: mapScreenCredits(data.credits),
    backdropUrl: tmdbBackdropUrl(data.backdrop_path),
    runtimeMinutes: typeof data.runtime === "number" && data.runtime > 0 ? data.runtime : null,
    numberOfEpisodes: null,
    numberOfSeasons: null,
    episodeRuntimeMinutes: null,
  };
}

// `episode_run_time` es un array (una entrada por duración habitual de la
// serie) y viene vacío en muchas series modernas de duración variable. En ese
// caso TMDB sí trae la duración del último episodio emitido en la misma
// respuesta, que es una aproximación razonable. Ver §7.22.
function pickEpisodeRuntime(
  runtimes: number[] | undefined,
  lastEpisodeRuntime: number | null | undefined
): number | null {
  const first = (runtimes ?? []).find((minutes) => minutes > 0);
  if (first) return first;
  return typeof lastEpisodeRuntime === "number" && lastEpisodeRuntime > 0
    ? lastEpisodeRuntime
    : null;
}

// Lo de ScreenDetails más lo que solo tiene sentido en una serie viva: si ha
// terminado y cuándo sale el siguiente episodio (catálogo vivo, #1193). Lo usa
// ensureSeriesEpisodes para decidir cuándo volver a preguntar.
export type SeriesDetails = ScreenDetails & {
  /** `status` de TMDB: 'Returning Series', 'Ended', 'Canceled'… */
  status: string | null;
  /** `next_episode_to_air.air_date` (YYYY-MM-DD) o null si no hay anunciado. */
  nextEpisodeAirDate: string | null;
};

export async function getSeriesDetails(
  tmdbId: number
): Promise<SeriesDetails | null> {
  const data = await tmdbGet<{
    created_by?: Array<{ id: number; name: string; profile_path: string | null }>;
    credits?: TmdbCreditsPayload;
    number_of_episodes?: number | null;
    number_of_seasons?: number | null;
    episode_run_time?: number[];
    last_episode_to_air?: { runtime?: number | null } | null;
    next_episode_to_air?: { air_date?: string | null } | null;
    status?: string | null;
    backdrop_path?: string | null;
  }>(`/tv/${tmdbId}?language=es-ES&append_to_response=credits`);
  if (!data) return null;

  return {
    collection: null, // las series de TMDB no usan belongs_to_collection
    credits: mapScreenCredits(data.credits, data.created_by ?? []),
    backdropUrl: tmdbBackdropUrl(data.backdrop_path),
    runtimeMinutes: null,
    numberOfEpisodes:
      typeof data.number_of_episodes === "number" && data.number_of_episodes > 0
        ? data.number_of_episodes
        : null,
    numberOfSeasons:
      typeof data.number_of_seasons === "number" && data.number_of_seasons > 0
        ? data.number_of_seasons
        : null,
    episodeRuntimeMinutes: pickEpisodeRuntime(
      data.episode_run_time,
      data.last_episode_to_air?.runtime
    ),
    status: data.status?.trim().slice(0, 40) || null,
    nextEpisodeAirDate: isoDateOrNull(data.next_episode_to_air?.air_date),
  };
}

// TMDB manda fechas `YYYY-MM-DD` o cadena vacía; cualquier otra cosa se
// descarta antes de llegar a una columna `date`.
function isoDateOrNull(value: string | null | undefined): string | null {
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
}

// ── Hidratación server-authoritative (#674) ─────────────────────────────────
// El catálogo escribe SIEMPRE lo que dice TMDB, nunca lo que manda el cliente
// (ver spec 2026-08-14). Estos fetchers traen TODO lo que las RPCs `hydrate_*`
// necesitan en una sola llamada (director/creator vienen de credits/created_by,
// que `getMovieAsSearchResult`/`getSeriesDetails` no exponen con estos nombres).

export type MovieHydration = {
  title: string | null; originalTitle: string | null; director: string | null;
  synopsis: string | null; genres: string[] | null; year: number | null;
  coverUrl: string | null; durationMinutes: number | null;
};

export type SeriesHydration = {
  title: string | null; originalTitle: string | null; creator: string | null;
  synopsis: string | null; genres: string[] | null; year: number | null;
  coverUrl: string | null; totalSeasons: number | null; totalEpisodes: number | null;
  episodeRuntimeMinutes: number | null;
};

// Título y sinopsis de la ficha con la caída a en-US de readable-title.ts. La
// segunda llamada solo se hace si hace falta, y si falla se queda lo de es-ES:
// peor un título ilegible que no hidratar la ficha.
async function readableScreenText(
  kind: "movie" | "tv",
  tmdbId: number,
  es: { title: string | null; synopsis: string | null }
): Promise<{ title: string | null; synopsis: string | null }> {
  if (!needsEnglish(es)) return es;
  const en = await tmdbGet<{ title?: string; name?: string; overview?: string }>(
    `/${kind}/${tmdbId}?language=en-US`
  );
  return pickReadable(es, en ? { title: en.title ?? en.name, overview: en.overview } : null);
}

function yearFrom(date: string | undefined | null): number | null {
  return date ? Number(date.slice(0, 4)) || null : null;
}

// #674: fetch server-side por id con TODO lo que la hidratación escribe en una
// sola llamada. director/creator salen de credits/created_by, que getMovieAs-
// SearchResult NO trae. Ver spec 2026-08-14.
export async function getMovieForHydration(tmdbId: number, strict = false): Promise<MovieHydration | null> {
  const data = await tmdbGet<{
    title?: string; original_title?: string; overview?: string;
    poster_path: string | null; release_date?: string; runtime?: number | null;
    genres?: Array<{ id: number }>;
    credits?: { crew?: Array<{ name: string; job?: string }> };
  }>(`/movie/${tmdbId}?language=es-ES&append_to_response=credits`, strict);
  if (!data) return null;

  const director =
    (data.credits?.crew ?? []).find((c) => c.job === "Director")?.name ?? null;
  const { title, synopsis } = await readableScreenText(
    "movie", tmdbId, { title: data.title ?? null, synopsis: data.overview ?? null }
  );

  return {
    title,
    originalTitle: data.original_title ?? null,
    director,
    synopsis,
    genres: resolveGenresFromIds((data.genres ?? []).map((g) => g.id)),
    year: yearFrom(data.release_date),
    coverUrl: data.poster_path ? `${TMDB_IMAGE_BASE}${data.poster_path}` : null,
    durationMinutes:
      typeof data.runtime === "number" && data.runtime > 0 ? data.runtime : null,
  };
}

export async function getSeriesForHydration(tmdbId: number): Promise<SeriesHydration | null> {
  const data = await tmdbGet<{
    name?: string; original_name?: string; overview?: string;
    poster_path: string | null; first_air_date?: string;
    number_of_seasons?: number | null; number_of_episodes?: number | null;
    episode_run_time?: number[]; last_episode_to_air?: { runtime?: number | null } | null;
    genres?: Array<{ id: number }>;
    created_by?: Array<{ name: string }>;
  }>(`/tv/${tmdbId}?language=es-ES&append_to_response=credits`);
  if (!data) return null;
  const { title, synopsis } = await readableScreenText(
    "tv", tmdbId, { title: data.name ?? null, synopsis: data.overview ?? null }
  );

  return {
    title,
    originalTitle: data.original_name ?? null,
    creator: (data.created_by ?? [])[0]?.name ?? null,
    synopsis,
    genres: resolveGenresFromIds((data.genres ?? []).map((g) => g.id)),
    year: yearFrom(data.first_air_date),
    coverUrl: data.poster_path ? `${TMDB_IMAGE_BASE}${data.poster_path}` : null,
    totalSeasons:
      typeof data.number_of_seasons === "number" && data.number_of_seasons > 0
        ? data.number_of_seasons : null,
    totalEpisodes:
      typeof data.number_of_episodes === "number" && data.number_of_episodes > 0
        ? data.number_of_episodes : null,
    episodeRuntimeMinutes: pickEpisodeRuntime(
      data.episode_run_time, data.last_episode_to_air?.runtime
    ),
  };
}

// Un episodio del catálogo, tal como se persiste en series_episodes (§7.x).
export type SeriesEpisode = {
  seasonNumber: number;
  episodeNumber: number;
  title: string | null;
  synopsis: string | null;
  stillUrl: string | null;
  airDate: string | null; // ISO date
  runtimeMinutes: number | null;
};

type TmdbSeasonResponse = {
  episodes?: Array<{
    season_number?: number;
    episode_number?: number;
    name?: string | null;
    overview?: string | null;
    still_path?: string | null;
    air_date?: string | null;
    runtime?: number | null;
  }>;
};

// Techo duro de temporadas que se recorren en una visita, y cuántas peticiones
// vuelan a la vez. #676: `totalSeasons` llegaba de una columna de catálogo que
// cualquier `authenticated` podía escribir (`total_seasons = 100000`) y se
// convertía 1:1 en peticiones lanzadas de golpe con `Promise.all` — memoria,
// sockets, cuota de TMDB y tiempo de función reventados por UNA visita. El
// usuario controlaba el multiplicador del fan-out.
//
// 80 deja holgura de sobra sobre la serie más larga que existe (las telenovelas
// diarias rondan las 60 en TMDB; el máximo real en prod al 2026-08-19 era 11) y
// convierte el peor caso en algo acotado. Las capas de BD (CHECK + revoke del
// grant de escritura, 20260865) y la de llamador (contar temporadas contra TMDB,
// no contra la fila) están en sus sitios; esta es la última red.
const MAX_SEASONS_PER_FETCH = 80;
const SEASON_FETCH_CONCURRENCY = 4;

// Trae todos los episodios de una serie recorriendo sus temporadas
// (`/tv/{id}/season/{n}`). TMDB numera las temporadas desde 1; la 0 son
// "especiales" y se omite. Alimenta el cache-as-you-go de series_episodes;
// nunca lanza (las temporadas que fallen se descartan). Ver §7.x.
export async function getSeriesEpisodes(
  tmdbId: number,
  totalSeasons: number
): Promise<SeriesEpisode[]> {
  const wanted = Math.max(0, Math.floor(totalSeasons) || 0);
  if (wanted > MAX_SEASONS_PER_FETCH) {
    console.warn("getSeriesEpisodes: total_seasons fuera de rango, recortado", {
      tmdbId,
      totalSeasons,
      cap: MAX_SEASONS_PER_FETCH,
    });
  }
  const seasons = Array.from(
    { length: Math.min(wanted, MAX_SEASONS_PER_FETCH) },
    (_, i) => i + 1
  );

  // Ventana deslizante de SEASON_FETCH_CONCURRENCY: cada worker va tomando la
  // siguiente temporada libre. Nunca hay más de N peticiones vivas, sea cual sea
  // el número de temporadas. `perSeason[i]` mantiene el orden del array original
  // (el worker escribe en su índice), que es lo que espera el bucle de abajo.
  const perSeason: Array<TmdbSeasonResponse | null> = new Array(seasons.length).fill(null);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(SEASON_FETCH_CONCURRENCY, seasons.length) }, async () => {
      for (let i = next++; i < seasons.length; i = next++) {
        perSeason[i] = await tmdbGet<TmdbSeasonResponse>(
          `/tv/${tmdbId}/season/${seasons[i]}?language=es-ES`
        );
      }
    })
  );

  const out: SeriesEpisode[] = [];
  for (const season of perSeason) {
    for (const ep of season?.episodes ?? []) {
      if (typeof ep.season_number !== "number" || typeof ep.episode_number !== "number") {
        continue;
      }
      out.push({
        seasonNumber: ep.season_number,
        episodeNumber: ep.episode_number,
        title: ep.name?.trim() || null,
        synopsis: ep.overview?.trim() || null,
        stillUrl: ep.still_path ? `${TMDB_STILL_BASE}${ep.still_path}` : null,
        airDate: isoDateOrNull(ep.air_date),
        runtimeMinutes:
          typeof ep.runtime === "number" && ep.runtime > 0 ? ep.runtime : null,
      });
    }
  }
  return out;
}

export type PersonDetails = {
  bio: string | null;
  photoUrl: string | null;
  birthDate: string | null;
  deathDate: string | null;
  placeOfBirth: string | null;
};

export async function getPersonDetails(
  tmdbId: number
): Promise<PersonDetails | null> {
  const data = await tmdbGet<{
    biography?: string;
    profile_path: string | null;
    birthday?: string | null;
    deathday?: string | null;
    place_of_birth?: string | null;
  }>(`/person/${tmdbId}?language=es-ES`);
  if (!data) return null;

  // La biografía en español suele venir vacía; caemos a inglés en ese caso.
  let bio = data.biography?.trim() || null;
  if (!bio) {
    const en = await tmdbGet<{ biography?: string }>(
      `/person/${tmdbId}?language=en-US`
    );
    // Fallo ≠ «no hay biografía»: quien llama guarda esa respuesta para siempre.
    if (!en) return null;
    bio = en.biography?.trim() || null;
  }

  return {
    bio,
    photoUrl: profileUrl(data.profile_path),
    birthDate: data.birthday || null,
    deathDate: data.deathday || null,
    placeOfBirth: data.place_of_birth || null,
  };
}

// La obra COMPLETA de una persona en UNA sola llamada. Es lo que arregla el bug
// de fondo de la ficha de persona: `credits` solo tenía lo que alguien hubiera
// abierto alguna vez, así que una persona con una sola película en BD afirmaba
// —sin matices— que esa era toda su obra.
//
// SIN TOPE (decisión 2026-08-12): se devuelve la filmografía entera. Los dos
// filtros que hay no son recorte de volumen sino necesidad de esquema:
//   1. `media_type` fuera de movie/tv no es obra de catálogo.
//   2. `job` que no mapee a CreditRole se descarta (ver mapTmdbJob).
// Las obras SIN póster y SIN fecha SÍ entran: descartarlas sería recortar la
// obra de la persona, que es justo el bug que arreglamos.
export type PersonCreditEntry = {
  itemType: "movie" | "series";
  tmdbId: number;
  title: string;
  originalTitle: string | null;
  coverUrl: string | null;
  year: number | null;
  synopsis: string | null;
  genres: string[] | null;
  role: CreditRole;
  character: string | null;
  voteAverage: number | null;
};

type TmdbCombinedCreditEntry = {
  id: number;
  media_type?: string;
  title?: string;
  original_title?: string;
  name?: string;
  original_name?: string;
  poster_path?: string | null;
  release_date?: string;
  first_air_date?: string;
  overview?: string;
  genre_ids?: number[];
  character?: string | null;
  job?: string | null;
  vote_average?: number | null;
};

function mapCombinedEntry(
  raw: TmdbCombinedCreditEntry,
  role: CreditRole
): PersonCreditEntry | null {
  const itemType =
    raw.media_type === "movie" ? "movie" : raw.media_type === "tv" ? "series" : null;
  if (!itemType) return null;

  const title = (itemType === "movie" ? raw.title : raw.name)?.trim();
  if (!title) return null;

  const date = itemType === "movie" ? raw.release_date : raw.first_air_date;

  return {
    itemType,
    tmdbId: raw.id,
    title,
    originalTitle:
      (itemType === "movie" ? raw.original_title : raw.original_name)?.trim() || null,
    coverUrl: raw.poster_path ? `${TMDB_IMAGE_BASE}${raw.poster_path}` : null,
    year: date ? Number(date.slice(0, 4)) || null : null,
    synopsis: raw.overview?.trim() || null,
    genres: resolveGenresFromIds(raw.genre_ids),
    role,
    character: role === "cast" ? raw.character?.trim() || null : null,
    voteAverage: typeof raw.vote_average === "number" ? raw.vote_average : null,
  };
}

export async function getPersonCombinedCredits(
  tmdbId: number
): Promise<PersonCreditEntry[]> {
  const data = await tmdbGet<{
    cast?: TmdbCombinedCreditEntry[];
    crew?: TmdbCombinedCreditEntry[];
  }>(`/person/${tmdbId}/combined_credits?language=es-ES`);
  if (!data) return [];

  const out: PersonCreditEntry[] = [];
  // Dedupe por (ítem, ROL), no por ítem: quien actúa y además dirige la misma
  // película tiene DOS créditos ahí, y el centro de la ficha los pinta como dos
  // chips en una sola fila. Lo que sí colapsa es "Writer" + "Story" en la misma
  // obra, que mapean los dos a `writer`.
  const seen = new Set<string>();

  const push = (raw: TmdbCombinedCreditEntry, role: CreditRole) => {
    // Las apariciones COMO SÍ MISMO no se traen: no son obra, y cada una
    // crearía además una fila de catálogo COMPARTIDA (un making-of, un
    // concurso) que luego sale en búsqueda, géneros y estadísticas. Decisión
    // del dueño, 2026-08-12. Ver `isSelfAppearance`.
    if (role === "cast" && isSelfAppearance(raw.character)) return;
    const entry = mapCombinedEntry(raw, role);
    if (!entry) return;
    const key = `${entry.itemType}:${entry.tmdbId}:${entry.role}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(entry);
  };

  for (const raw of data.cast ?? []) push(raw, "cast");
  for (const raw of data.crew ?? []) {
    const role = mapTmdbJob(raw.job);
    if (role) push(raw, role);
  }

  return withReadableCredits(tmdbId, out);
}

// La filmografía es el camino que MÁS títulos ilegibles metió en el catálogo
// (filmografías de actores coreanos, rusos…): se escriben tal cual vía
// `hydrate_screens_bulk`. Una sola llamada extra, la misma filmografía en en-US,
// cruzada por (tipo, id).
async function withReadableCredits(
  personTmdbId: number,
  entries: PersonCreditEntry[]
): Promise<PersonCreditEntry[]> {
  if (!entries.some((e) => needsEnglish({ title: e.title, synopsis: e.synopsis }))) {
    return entries;
  }
  const en = await tmdbGet<{
    cast?: TmdbCombinedCreditEntry[];
    crew?: TmdbCombinedCreditEntry[];
  }>(`/person/${personTmdbId}/combined_credits?language=en-US`);
  if (!en) return entries;

  const byKey = new Map<string, EnglishFallback>();
  for (const raw of [...(en.cast ?? []), ...(en.crew ?? [])]) {
    byKey.set(`${raw.media_type}:${raw.id}`, {
      title: raw.media_type === "movie" ? raw.title : raw.name,
      overview: raw.overview,
    });
  }
  return entries.map((e) => {
    const fallback = byKey.get(`${e.itemType === "movie" ? "movie" : "tv"}:${e.tmdbId}`);
    const { title, synopsis } = pickReadable({ title: e.title, synopsis: e.synopsis }, fallback);
    return { ...e, title: title ?? e.title, synopsis };
  });
}

export type CollectionDetails = {
  name: string;
  overview: string | null;
  coverUrl: string | null;
  parts: Array<{
    tmdbId: number;
    title: string;
    coverUrl: string | null;
    year: number | null;
    synopsis: string | null;
  }>;
};

export async function getCollection(
  collectionId: number
): Promise<CollectionDetails | null> {
  const data = await tmdbGet<{
    name: string;
    overview?: string;
    poster_path: string | null;
    parts?: Array<{
      id: number;
      title?: string;
      poster_path: string | null;
      release_date?: string;
      overview?: string;
    }>;
  }>(`/collection/${collectionId}?language=es-ES`);
  if (!data) return null;

  const parts = (data.parts ?? [])
    .filter((p) => p.title)
    .map((p) => ({
      tmdbId: p.id,
      title: p.title!,
      coverUrl: p.poster_path ? `${TMDB_IMAGE_BASE}${p.poster_path}` : null,
      year: p.release_date ? Number(p.release_date.slice(0, 4)) || null : null,
      synopsis: p.overview ?? null,
    }))
    .sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999));

  return {
    name: data.name,
    overview: data.overview?.trim() || null,
    coverUrl: data.poster_path ? `${TMDB_IMAGE_BASE}${data.poster_path}` : null,
    parts,
  };
}

export async function searchSeries(query: string): Promise<SearchResult[]> {
  const results = await tmdbSearch("tv", query);
  return withReadableTitles("tv", query, results
    .filter((r) => r.name)
    .map((r) => ({
      itemType: "series" as const,
      externalId: String(r.id),
      title: r.name!,
      // Nombre original (idioma de emisión) — el equivalente de `original_title`
      // para series. Mismo motivo que en `searchMovies`: `name` viene en es-ES.
      originalTitle: r.original_name ?? null,
      subtitle: null,
      coverUrl: r.poster_path ? `${TMDB_IMAGE_BASE}${r.poster_path}` : null,
      year: r.first_air_date
        ? Number(r.first_air_date.slice(0, 4)) || null
        : null,
      synopsis: r.overview ?? null,
      genres: resolveGenresFromIds(r.genre_ids),
      publisher: null,
      pageCount: null,
      isbn: null,
    })));
}

// ── Galería de portadas oficiales (editor de ficha) ──────────────────────────
// TMDB /images devuelve TODOS los posters de la obra (varios idiomas/ediciones).
// Se usan para ofrecer al colaborador portadas oficiales alternas a la actual.
export type TmdbImagesResponse = {
  posters?: Array<{ file_path?: string | null }>;
};

// Puro: mapea file_path -> URL absoluta con el mismo base (w342) que las
// portadas importadas, para que la elegida sea coherente con el resto.
export function mapPosterPaths(data: TmdbImagesResponse | null): string[] {
  return (data?.posters ?? [])
    .map((p) => p.file_path)
    .filter((p): p is string => typeof p === "string" && p.length > 0)
    .map((p) => `${TMDB_IMAGE_BASE}${p}`);
}

// `include_image_language=es,en,null` prioriza posters en español/inglés y los
// sin idioma (arte sin texto); TMDB los ordena por votos. Nunca lanza: tmdbGet
// ya devuelve null si no hay API key o la llamada falla.
export async function getPosterPaths(
  kind: "movie" | "tv",
  tmdbId: number
): Promise<string[]> {
  const data = await tmdbGet<TmdbImagesResponse>(
    `/${kind}/${tmdbId}/images?include_image_language=es,en,null`
  );
  return mapPosterPaths(data);
}
