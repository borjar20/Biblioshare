import { ViewSwitch, QuickSort } from "./library-views";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { ItemType } from "@/lib/catalog/types";
import type { LibrarySort, MediaStatus } from "@/lib/library/types";
import { MEDIA_ACCENT } from "@/lib/catalog/media-accent";
import { SearchIcon, XIcon } from "@/components/ui/icons";
import { FiltersDropdown } from "@/components/library/filters-dropdown";
import { ALL_TYPES_PARAM } from "@/lib/library/effective-type";
import { pillClass, segClass } from "@/lib/ui/control-classes";
import { SHOW_DROPPED_PARAM } from "@/lib/library/hide-dropped";

const TYPES: ItemType[] = ["book", "movie", "series"];
const STATUSES: MediaStatus[] = ["planned", "in_progress", "completed", "dropped"];
// Las películas tienen tres estados (pendiente/vista/abandonada, ver StatusSegments):
// al filtrar por tipo "movie" no ofrecemos "en curso".
const MOVIE_STATUSES: MediaStatus[] = ["planned", "completed", "dropped"];
const SORTS: LibrarySort[] = ["recent", "rating", "title"];

export async function LibraryFilters({
  itemType,
  lockedType,
  status,
  search,
  sort = "recent",
  genre,
  genres,
  basePath,
  showTypeFilter = true,
  hideDroppedPref = false,
  showDropped = false,
  extraParams,
}: {
  itemType?: ItemType;
  /**
   * El tipo que la vista aplica SIN que el usuario lo haya pedido (interés
   * único del onboarding). Se pintaba solo como el «1» de la píldora de
   * Filtros; aquí sale como chip quitable, porque el usuario no puede quitar
   * —ni sospechar— un filtro que no ve. Un `?type=` puesto a mano NO viene por
   * aquí: ese ya se ve marcado dentro del desplegable.
   */
  lockedType?: ItemType;
  status?: MediaStatus;
  search?: string;
  sort?: LibrarySort;
  /** Slug del género activo (@/lib/catalog/genre-vocab). */
  genre?: string;
  /** Géneros presentes en la biblioteca del usuario, ya cargados por la page (getUserGenres). */
  genres?: { slug: string; label: string; count: number }[];
  basePath: string;
  showTypeFilter?: boolean;
  /** Preferencia `profiles.hide_dropped`. El chip la anula solo cuando no hay
   *  un filtro de estado explícito, que ya tiene prioridad sobre ella. */
  hideDroppedPref?: boolean;
  /** ¿Esta vista lleva ya `?abandonados=1`? */
  showDropped?: boolean;
  extraParams?: Record<string, string>;
}) {
  const t = await getTranslations();

  function buildHref(next: {
    // `ALL_TYPES_PARAM` ("todos") es el centinela explícito de «todos los tipos»
    // (issue #313): distinto de omitir `type`, que la página interpreta como
    // arranque por defecto (posible tipo preferido del onboarding).
    type?: ItemType | typeof ALL_TYPES_PARAM;
    status?: MediaStatus;
    sort?: LibrarySort;
    genre?: string;
    showDropped?: boolean;
  }) {
    const params = new URLSearchParams(extraParams);
    const nextType = "type" in next ? next.type : itemType;
    const nextStatus = "status" in next ? next.status : status;
    const nextSort = "sort" in next ? next.sort : sort;
    const nextGenre = "genre" in next ? next.genre : genre;
    const nextShowDropped = "showDropped" in next ? next.showDropped : showDropped;
    if (nextType) params.set("type", nextType);
    if (nextStatus) params.set("status", nextStatus);
    if (nextSort && nextSort !== "recent") params.set("sort", nextSort);
    if (nextGenre) params.set("genero", nextGenre);
    if (search) params.set("q", search);
    if (nextShowDropped) params.set(SHOW_DROPPED_PARAM, "1");
    const qs = params.toString();
    return `${basePath}${qs ? `?${qs}` : ""}`;
  }

  // «Limpiar»: conserva la búsqueda (y extraParams como la pestaña), quita
  // tipo/estado/orden/género.
  function clearHref() {
    const params = new URLSearchParams(extraParams);
    // Con el tipo bloqueado por onboarding hay que emitir el centinela: quitar
    // `type` es "arranque por defecto", y el arranque por defecto vuelve a
    // aplicar el preferido — «Limpiar» dejaba el filtro puesto (issue #313).
    if (lockedType) params.set("type", ALL_TYPES_PARAM);
    if (search) params.set("q", search);
    // La anulación NO es un filtro: sobrevive a «Limpiar» por el mismo motivo
    // que la búsqueda — el usuario acaba de pedirla a mano (spec D8).
    if (showDropped) params.set(SHOW_DROPPED_PARAM, "1");
    const qs = params.toString();
    return `${basePath}${qs ? `?${qs}` : ""}`;
  }

  // Ojo: `showDropped` NO suma aquí a propósito (spec D8).
  const activeCount =
    (showTypeFilter && itemType ? 1 : 0) + (status ? 1 : 0) + (sort !== "recent" ? 1 : 0) + (genre ? 1 : 0);

  return (
    // Barra de una sola fila en sm+: buscador a la izquierda (topado, que a
    // 1600px de shell ancho un `w-full` daba una píldora de metro y medio) y
    // «Filtros» pegado al borde derecho de la rejilla. En móvil siguen apilados.
    //
    // Se pega bajo la topbar A PARTIR DE `sm`, no en móvil, y es una decisión
    // con número: apilada mide 81px, que sobre los 59px de la topbar serían
    // 140px —el 17% de una pantalla de 844— de cromo permanente. En una sola
    // fila mide ~40px y el coste es asumible. En móvil el alcance lo arregla la
    // paginación (`?n=`), que dejó la página en 5,7 pantallas en vez de 27.
    // `-mx`/`px` replican el padding del contenedor de la página (`px-4 sm:px-6
    // lg:px-8`) para que el fondo llegue a los bordes y las portadas no se vean
    // pasar por el hueco.
    <>
      <div className="flex flex-col gap-2.5 sm:sticky sm:top-[var(--topbar-h)] sm:z-10 sm:-mx-6 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:border-b sm:border-border sm:bg-background/90 sm:px-6 sm:py-3 sm:backdrop-blur lg:-mx-8 lg:px-8">
        {/* Búsqueda: píldora con la lupa dentro y SIN botón aparte (Enter envía) —
          ocupa una fila menos. */}
        <form action={basePath} className="relative w-full sm:max-w-xl sm:flex-1">
          {/* Buscar conserva el ámbito de tipo actual: el tipo concreto, o el
            centinela `todos` cuando la vista es «todos los tipos» — si no,
            buscar desde «Todo» revertiría al tipo preferido (issue #313). */}
          <input type="hidden" name="type" value={itemType ?? ALL_TYPES_PARAM} />
          {status && <input type="hidden" name="status" value={status} />}
          {sort !== "recent" && <input type="hidden" name="sort" value={sort} />}
          {genre && <input type="hidden" name="genero" value={genre} />}
          {showDropped && <input type="hidden" name={SHOW_DROPPED_PARAM} value="1" />}
          {extraParams &&
            Object.entries(extraParams).map(([key, value]) => (
              <input key={key} type="hidden" name={key} value={value} />
            ))}
          <SearchIcon
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          />
          <input
            type="search"
            name="q"
            defaultValue={search}
            placeholder={t("library.search.placeholder")}
            aria-label={t("library.search.submit")}
            className="w-full rounded-full border border-border bg-surface py-2 pr-3 pl-10 text-sm text-foreground placeholder:text-muted-foreground focus:border-accent focus:ring-1 focus:ring-accent focus:outline-none"
          />
        </form>

        {/* Tipo · estado · orden plegados en un desplegable «Filtros» (igual que el
          detalle de colección). Los controles son enlaces: el filtrado de Todo
          es server-side por la URL (getLibraryItems). */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* El filtro que nadie puso, dicho en voz alta y con su salida. Va
            FUERA del desplegable a propósito: dentro seguiría siendo invisible
            hasta abrirlo, que es exactamente el problema. */}
          {lockedType && (
            <Link
              href={buildHref({ type: ALL_TYPES_PARAM })}
              aria-label={t("library.filters.clearOnlyType", {
                type: t(`search.types.${lockedType}`),
              })}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-surface-muted px-3 py-1 text-xs font-medium whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground"
            >
              <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${MEDIA_ACCENT[lockedType].bg}`} />
              {t("library.filters.onlyType", {
                type: t(`search.types.${lockedType}`),
              })}
              <XIcon aria-hidden className="h-3.5 w-3.5" />
            </Link>
          )}
          <FiltersDropdown label={t("collection.filters")} activeCount={activeCount}>
            {showTypeFilter && (
              <div className="flex flex-col gap-1.5">
                <span className="label-section">{t("collection.filterType")}</span>
                <div className="flex flex-wrap gap-1.5">
                  {/* «Todos los tipos» emite el centinela `type=todos`, no la
                  ausencia de `type`: solo así escapa del tipo preferido del
                  onboarding en la pestaña Todo (issue #313). */}
                  <Link
                    href={buildHref({ type: ALL_TYPES_PARAM })}
                    aria-current={!itemType ? "page" : undefined}
                    className={pillClass(!itemType)}
                  >
                    {t("library.filters.allTypes")}
                  </Link>
                  {TYPES.map((type) => (
                    <Link
                      key={type}
                      href={buildHref({ type })}
                      aria-current={itemType === type ? "page" : undefined}
                      className={pillClass(itemType === type)}
                    >
                      <span
                        aria-hidden
                        className={`h-1.5 w-1.5 rounded-full ${itemType === type ? "bg-accent-foreground" : MEDIA_ACCENT[type].bg}`}
                      />
                      {t(`search.types.${type}`)}
                    </Link>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <span className="label-section">{t("collection.filterStatus")}</span>
              <div className="flex flex-wrap items-center gap-0.5">
                <Link
                  href={buildHref({ status: undefined })}
                  aria-current={!status ? "page" : undefined}
                  className={segClass(!status)}
                >
                  {t("library.filters.allStatuses")}
                </Link>
                {(itemType === "movie" ? MOVIE_STATUSES : STATUSES).map((s) => (
                  <Link
                    key={s}
                    href={buildHref({ status: s })}
                    aria-current={status === s ? "page" : undefined}
                    className={segClass(status === s)}
                  >
                    {/* El verbo "completado" cambia por medio: en película es
                    "Vista", igual que el control de Registro (StatusSegments) y
                    el badge del hero. El filtro genérico usa library.status.*
                    para el resto; solo "completed" de película se traduce con
                    la clave por-medio para no decir "Completado" donde toda la
                    UI de pelis dice "Vista". */}
                    {itemType === "movie" && s === "completed"
                      ? t("detail.statusSegments.completed.movie")
                      : t(`library.status.${s}`)}
                  </Link>
                ))}
                {/* Anulación de la preferencia «ocultar abandonados». Vive entre los
                estados porque es de lo que habla, pero no es un filtro más: es
                un interruptor de dos posiciones sobre esta vista. */}
                {hideDroppedPref && status === undefined && (
                  <Link href={buildHref({ showDropped: !showDropped })} className={segClass(showDropped)}>
                    {t("library.filters.showDropped")}
                  </Link>
                )}
              </div>
            </div>

            {genres && genres.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <span className="label-section">{t("collection.filterGenre")}</span>
                <div className="flex flex-wrap items-center gap-0.5">
                  <Link
                    href={buildHref({ genre: undefined })}
                    aria-current={!genre ? "page" : undefined}
                    className={segClass(!genre)}
                  >
                    {t("library.filters.allGenres")}
                  </Link>
                  {genres.map((g) => (
                    <Link
                      key={g.slug}
                      href={buildHref({ genre: g.slug })}
                      aria-current={genre === g.slug ? "page" : undefined}
                      className={segClass(genre === g.slug)}
                    >
                      {/* El recuento iba en `opacity-60`, que sobre un token que SÍ
                      cumple daba 2,55:1 en claro y 3,03:1 en oscuro: la Regla
                      de la Tinta Fantasma dice atenuar el PAPEL, nunca la
                      tinta, y el test de contraste del repo mira el token, no
                      el resultado tras componer la opacidad. El número informa
                      la decisión («Drama 56» vs «Clásicos 1»), no es adorno:
                      se separa por PESO, que no cuesta contraste. */}
                      {g.label} <span className="font-normal">{g.count}</span>
                    </Link>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <span className="label-section">{t("collection.filterSort")}</span>
              <div className="flex flex-wrap items-center gap-0.5">
                {SORTS.map((s) => (
                  <Link
                    key={s}
                    href={buildHref({ sort: s })}
                    aria-current={sort === s ? "page" : undefined}
                    className={segClass(sort === s)}
                  >
                    {t(`library.sort.${s}`)}
                  </Link>
                ))}
              </div>
            </div>

            {activeCount > 0 && (
              <Link
                href={clearHref()}
                className="self-start text-[11px] font-medium text-accent hover:underline"
              >
                {t("collection.clearFilters")}
              </Link>
            )}
          </FiltersDropdown>
          <QuickSort
            active={sort}
            hrefs={Object.fromEntries(SORTS.map((s) => [s, buildHref({ sort: s })]))}
          />
          <ViewSwitch />
        </div>
      </div>
      {showTypeFilter && (
        <div className="quick-types">
          {[ALL_TYPES_PARAM, ...TYPES].map((value) => {
            const type = value as ItemType | typeof ALL_TYPES_PARAM;
            const label =
              type === ALL_TYPES_PARAM ? t("library.filters.allTypes") : t("search.types." + type);
            return (
              <Link
                key={type}
                href={buildHref({ type })}
                aria-label={t("library.display.byType", { type: label })}
                aria-current={(itemType ?? ALL_TYPES_PARAM) === type ? "page" : undefined}
              >
                {label}
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}
