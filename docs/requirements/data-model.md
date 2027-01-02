# Modelo de datos

> **[Canónico · cada sección lleva su propia fecha de verificación]** Documento canónico del esquema.
> Empieza por §0 (dos renombres que invalidan la doc antigua). Las cabeceras de delta por cambio
> (2026-08-19 → 2026-10-07) están en «Deltas pendientes de integrar», al final del cuerpo: son
> vigentes y algunos describen objetos sin sección propia. Si dudas de que el doc coincida con
> prod, corre [`DRIFT-CHECK.md`](../DRIFT-CHECK.md). Un cambio nuevo se documenta en su sección,
> no como banner aquí arriba.

## 0. Dos renombres que invalidan la doc antigua

**`diary_entries` se llama `passes` desde julio de 2026** (migración `pass_hub_c_rename`).
Cualquier doc, plan o spec anterior que hable de `diary_entries` se refiere a esta tabla.

**`library_entries` está CONGELADA.** Fue la tabla de progreso original, y buena parte
de la doc vieja aún la presenta así. Ya no lo es: **el estado vivo del usuario vive en
`passes`**. `library_entries` sigue existiendo porque conserva `pinned_order`
(sus columnas de cola se borraron con la retirada de colas, ver más abajo), pero **su
`status` y su `position` no se actualizan** — leerlos
da datos de hace meses. Esto ya ha causado **cuatro** bugs reales en producción (avance de
sagas al 0%, PR #96; confirmación de hitos de lectura conjunta rechazada, issue #470;
hidratación bloqueada, #674; y el auto-añadir de clubes que no añadía nada, issue #782).
Regla: **cualquier feature que necesite el estado del usuario lo deriva de `passes`, nunca de
`library_entries`.**

**Desde la migración `20260876` no queda NINGÚN escritor de la tabla** (verificado contra
`pg_proc` en dev y prod el 2026-08-24: cero funciones con `insert/update/delete` sobre ella).
Se fueron ahí los dos triggers `autoadd_library_on_activity_*`, que eran el cuarto episodio —
ver el acta en `decisiones.md` (2026-08-24). En la misma migración se revocaron a `anon` los
grants de `INSERT/UPDATE/DELETE` que arrastraba sobre esta tabla: no eran una fuga (la RLS
está activa y no hay policy de escritura para `anon`), pero un grant sin policy es una mina
para el día que alguien añada una permisiva. `anon` conserva `SELECT`, que sí tiene policy
(`library entries select visible`). Las filas que quedan (**153 en prod, de 3 usuarios,
última escritura 2026-08-18**) son historia, no estado: no se migran a `passes`.

**`validate_club_post_ref` sigue mencionando `'library_entries'`** como `sourceTable`
aceptada. NO escribe en la tabla y no es parte de lo anterior — no lo confundas con un
escritor vivo.

## 1. La forma general

Arquitectura: **"columna vertebral compartida"**. Los metadatos, que varían mucho por tipo,
viven en tablas separadas y tipadas (`books`/`movies`/`series`); todo lo que es del usuario
es polimórfico vía `(item_type, item_id)`. Añadir un hobby nuevo = **1 tabla de metadata +
su integración de API**, reutilizando RLS, queries y UI de progreso.

`item_type` es el enum `book | movie | series`. La referencia polimórfica no tiene FK real
a catálogo (no se puede apuntar a tres tablas), así que **la integridad de `item_id` es
responsabilidad de la app**.

```mermaid
graph TB
    subgraph CAT["CATÁLOGO · compartido, SELECT abierto"]
        books[books]; movies[movies]; series[series]
        eds[book_editions]; vers[movie_versions]; eps[series_episodes]
        people[people]; credits[credits]
        books --> eds; movies --> vers; series --> eps
        people --> credits
    end

    subgraph USER["DEL USUARIO · RLS por dueño + visibilidad de perfil"]
        passes[("passes<br/>ESTADO VIVO")]
        sessions[progress_sessions]; notes[notes]; watches[episode_watches]
        libe["library_entries<br/>(congelada: solo pines)"]
        colls[collections]; ci[collection_items]
        passes --> sessions; passes --> notes; passes --> watches
        colls --> ci
    end

    subgraph SOCIAL["SOCIAL"]
        profiles[profiles]; follows[follows]
        targets[interaction_targets]
        reactions[reactions]; comments[comments]; notifs[notifications]
        blocks[user_blocks]; reports[content_reports]
        comments --> targets; reactions --> targets; notifs --> targets
    end

    subgraph CLUBS["CLUBES"]
        clubs[clubs]; cm[club_members]; cp[club_posts]
        ca[club_activities]; cai[club_activity_items]
        cap[club_activity_participants]; cach[club_activity_checkpoints]
        clubs --> cm; clubs --> cp; clubs --> ca
        ca --> cai; ca --> cap; ca --> cach
    end

    subgraph SAGAS["SAGAS"]
        sagas[sagas]; si[saga_items]
        sagas --> si
        sagas -. jerarquía .-> sagas
    end

    CAT -. "item_type + item_id" .-> USER
    CAT -.-> SAGAS
    USER --> SOCIAL
```

## 2. Catálogo (compartido entre usuarios)

`books`, `movies`, `series` — metadatos por tipo (autoría, portada, sinopsis, año, géneros).
`movies` y `series` llevan además `backdrop_url` (imagen de fondo apaisada de TMDB para hero
de la ficha). Se rellenan **cache-as-you-go** desde APIs externas (OpenLibrary/Google Books, TMDB).
`SELECT` abierto a cualquiera, incluso anónimo — hace falta para renderizar perfiles
públicos y son metadatos no sensibles. `INSERT`/`UPDATE` autenticado.

Los `genres` de las tres tablas usan un **vocabulario canónico único** definido en código
(`src/lib/catalog/genre-vocab.ts`). Libros mapean subjects de OpenLibrary (`genres.ts`);
pelis/series mapean **ids** de TMDB (`tmdb-genres.ts`), nunca el nombre localizado. Índices
GIN `{books,movies,series}_genres_gin` sirven `genres @> ARRAY[label]` (`/genero/[slug]` y
el filtro de biblioteca). Migración `20260815_genres_gin_indexes.sql`. Verificado en dev
y en prod el 2026-07-30.

`movies.original_title` / `series.original_title` (`text`, nullable; migración
`20260802_screen_original_title.sql`, aplicada y verificada en DEV y en PROD el 2026-08-02 —
movies 354/354 y series 26/26 con valor en prod, 0 null). El `title` se cachea traducido a
**es-ES** desde TMDB (`language=es-ES`); `original_title` guarda el del idioma de rodaje. Lo
escribe `find-or-create.ts` en cada alta; las filas previas se rellenaron por un backfill
puntual que consulta TMDB por `tmdb_id` (idioma-independiente).

⚠️ **El motivo que daba esta sección era falso** (corregido el 2026-08-03): Letterboxd NO
exporta el título original, exporta el **internacional en inglés** — su catálogo es TMDB
en-US. Ese tercer título **no está en BD**: el matcher de importación
(`src/lib/import/match-row.ts`) lo pide a TMDB en cada fila (`searchMoviesForImport`), así que
la búsqueda en el catálogo LOCAL sigue sin poder casar «Spirited Away» con la fila cacheada
como «El viaje de Chihiro» — resuelve igualmente, pero gastando la llamada a TMDB. Ver
`decisiones.md` (2026-08-03).

**Columnas de TAMAÑO** (`movies.duration_minutes`, `series.total_episodes` / `total_seasons` /
`episode_runtime_minutes`): alimentan la estimación de tiempo y los tramos de duración del
sorteo. No las trae la búsqueda (TMDB solo da `runtime` en la respuesta de **detalles**), así
que las hidrata `ensureItemEnriched` al abrir la ficha, de la misma llamada que ya pedía para
los créditos. Van fuera del trigger `enforce_catalog_edit_collaborator_only` a propósito: son
de sincronización, no curadas, y las rellena cualquier `authenticated` que visite la ficha.

> **Delta del 2026-08-03 (issue #365): `grant update (episode_runtime_minutes) on series to
> authenticated`, aplicado y verificado en DEV y en PROD** (`information_schema.column_privileges`
> → las 9 columnas, ya con `episode_runtime_minutes`). Migración
> `20260818_grant_series_episode_runtime.sql`. La columna nació en `20260710` **después** del
> grant de tamaños original y se quedó fuera; como la hidratación escribe las tres en un único
> patch, el UPDATE fallaba entero en cuanto faltaba la duración de episodio. Sin cambio de
> esquema: solo el grant. En la misma issue, el punto de captura de los tamaños pasó del sorteo
> a la ficha (eran dato compartido rellenado por un backfill que solo alcanzaba pendientes del
> dueño: 1 de 354 películas y 0 de 26 series en prod). Ver `decisiones.md` (2026-08-03).

Tres tablas de "tirada concreta" cuelgan del catálogo:

| Tabla | De | Para qué |
|---|---|---|
| `book_editions` | `books` | ISBN, editorial, páginas, idioma, portada de **esa** edición. `is_primary` sigue en la tabla pero **YA NO LA LEE NADIE** (ver abajo) |
| `movie_versions` | `movies` | Montajes/versiones |
| `series_episodes` | `series` | Catálogo por episodio desde TMDB, **vivo** (ver abajo) |

**Catálogo vivo de episodios (2026-09-23, #1193).** `series_episodes` ya no es «se trae una vez
y nunca más». `ensureSeriesEpisodes` decide con `episodeSyncNeed` (`src/lib/series/aired.ts`):
sin episodios → los trae en el render; serie en emisión con más de 7 días de sincronización, o
con `next_episode_air_date` ya pasado (máx. uno al día), o fila anterior al cambio
(`episodes_synced_at` null) → refresco en `after()`; `tmdb_status` `Ended`/`Canceled` ya
sincronizada → nunca más. El refresco es un **upsert** por `(series_id, season_number,
episode_number)` con service_role (los episodios que TMDB quite no se borran). Las tres columnas
de estado **no tienen grant de UPDATE** para `authenticated`: son de servidor, las escribe solo
service_role (la lectura la cubre el SELECT de tabla).

- **Emitido ≠ en el catálogo.** TMDB lista también episodios anunciados (fecha futura o sin
  fecha). Emitido = `air_date` ≤ hoy; sin fecha cuenta como emitido solo si va antes del último
  emitido; serie terminada o sin ninguna fecha → todo emitido (`airedFlags`). Progreso, cursor,
  «Marcar próximo», tarjeta de Inicio, hoja de sesión y auto-cierre usan solo lo emitido; los
  server actions rechazan marcar un episodio con fecha futura (`episodeExists`).
- **`series.total_episodes` pasa a significar «episodios EMITIDOS»** cuando lo escribe la
  sincronización (antes: el `number_of_episodes` de TMDB, anunciados incluidos, y congelado).
- **Auto-cierre:** una serie con `tmdb_status` conocido y NO terminada no se completa sola al ver
  el último emitido (antes la daba por «Vista»). Sin estado (manual / sin sincronizar) se mantiene
  el criterio anterior, sobre lo emitido.

**`is_primary` está muerta como criterio desde 2026-08-27 (Task 12).** La columna, sus triggers
(`ensure_primary_book_edition`, `promote_primary_edition_after_delete`) y su índice único parcial
siguen existiendo y siguen manteniéndose solos, pero **ningún consumidor —código ni SQL— la lee
ya**. Nunca fue una decisión: la ponía un trigger sobre la PRIMERA fila que entrara, que con el
sync masivo vivo era la primera de hasta 500 filas bajadas de OpenLibrary. Su muerte física
(columna + triggers, issue [#877](https://github.com/borjar20/Biblioshare/issues/877)) es la fase
destructiva, Task 16, posterior al despliegue.

**Precedencia de páginas del progreso: DOS peldaños, y solo dos** (spec 2026-08-26 §5). La
edición que el usuario **identificó en su pase** (`passes.edition_id` → `book_editions.total_pages`)
manda; sin ella —o si esa edición no trae páginas— valen las páginas **orientativas de la obra**
(`books.total_pages`). Regla única en `pagesForPass` (`src/lib/editions/edition-label.ts`), con
`pickEditionPages` (`src/lib/pace/fetch-catalog-meta.ts`) como envoltorio para filas crudas en
lote y una réplica en SQL dentro de `get_widget_snapshot()`. Antes había un tercer peldaño (la
«edición primaria») y, solo en `pickEditionPages`, un cuarto («cualquier edición con páginas»):
el mismo libro podía enseñar 736 páginas en el sorteo y 684 en la barra de progreso, sin que nada
avisara. **Si tocas uno de los consumidores, tócalos todos:** un consumidor rezagado no falla, da
un número distinto.

**La escalera de hidratación** (spec de 2026-07-14) manda aquí: la búsqueda **no escribe en
BD**. Son tres peldaños — tarjeta de resultado (memoria) → ficha de obra (se crea al abrirla)
→ edición (al registrarla). Por eso la tarjeta de búsqueda no lleva editorial ni páginas:
son de una tirada, no de la obra.

Las escrituras de esos peldaños pasan por RPCs `SECURITY DEFINER`, no por UPDATE directo:
**`hydrate_book`** (`20260715_book_hydration.sql`; `revoke` a `anon` en
`20260715_book_hydration_revoke_anon.sql`; firma ampliada en
`20260871_hydrate_book_title_author.sql`; **reescrita a fondo por la rama de representación —
ver §2.1ter**) escribe **título/autor/año**/sinopsis/géneros/portada, y **`register_book_edition`**
(`20260714_editions_c_register.sql`) registra la tirada concreta en `book_editions`. En dev
existen además **`hydrate_movie` / `hydrate_series` / `hydrate_screens_bulk`** y
**`register_catalog_item` / `register_catalog_items_bulk`** con el mismo patrón, pero **sin
fichero de migración en el repo** (verificadas contra `pg_proc` el 2026-08-19 — solo la de
libros tiene fichero; las de pantalla y registro se rescataron después en
`20260818_catalog_c_hydrate_screen.sql` y `20260818_catalog_e_register.sql`). Las seis
`hydrate_*`/`register_catalog_*` ya llevan `pg_temp` desde el barrido de #726 (§9).

⚠️ **`hydrate_book` ya NO es la de ese párrafo, y lo que decía aquí era exactamente lo
CONTRARIO de lo que hace.** No «rellena solo donde la fila estaba vacía»: es
**fill-or-upgrade** por rango de idioma (`20260883`) — una candidata española PISA un título
inglés. Y no la ejecuta «cualquier `authenticated`»: es **solo `service_role`** desde
`20260884`; con `authenticated` cualquiera reescribía el catálogo COMPARTIDO. Lo mismo vale
para el bloque «FILL-ONLY pura» de §2.1, que quedó superado para libros. **Antes de tocar
nada de hidratación de libros, §2.1ter.**

`people` + `credits` guardan autoría/dirección/reparto, también polimórfico por
`(item_type, item_id)`. `credits` tiene índice **único** sobre
`(item_type, item_id, person_id, role)` (`credits_item_type_item_id_person_id_role_key`): una
persona puede tener VARIOS roles en la misma obra (actúa y dirige) pero no el mismo dos veces.
Ojo al escribir en lote: un `insert` con una sola fila ya presente falla **entero** con 23505 y
no inserta ninguna de las nuevas — por eso `hydratePersonCredits` va por `upsert` con
`ignoreDuplicates`.

🔒 **`people`, `credits` y `series_episodes` son de SOLO LECTURA para `anon` y
`authenticated` desde el 2026-08-20** (`20260875_catalog_people_credits_episodes_readonly.sql`,
#725). Hasta entonces sus tres policies de INSERT eran `with check (true)`: con una sesión
normal y un POST a PostgREST se podía colgar de cualquier persona una filmografía inventada,
crear personas que no existen o inventar episodios — y lo veía todo el mundo, porque el catálogo
es compartido. **#674 cerró esto mismo para `movies`/`series`/`books` y estas tres se quedaron
fuera.**

El arreglo tiene dos mitades y **el orden importa**:

1. **Código primero.** Las cinco funciones que escribían aquí con el cliente de la petición
   pasan a escribir con **`createServiceRoleClient()`**: `ensure-series-episodes.ts`,
   `find-or-create-person.ts` (×2), `get-person.ts`, `hydrate-person-credits.ts` (×2) y
   `enrich-item.ts` (×2). El argumento es el mismo que ya se aplicó a las sagas de TMDB
   (#675): **estas filas las deriva el servidor del proveedor** y ni un campo viene del
   cliente, así que el hecho lo respalda el servidor.
2. **Base después.** Se caen las policies `* insertable` y `people bio enrichable`, y se
   revocan `insert/update/delete` —incluidos los grants POR COLUMNA de `people`— a
   `anon`/`authenticated`. El SELECT no se toca.

**Aplicarlo al revés rompe en SILENCIO**: las cinco escrituras son best-effort, así que ninguna
ficha da 500 — la rejilla de episodios se queda vacía para siempre y el reparto no se escribe
nunca. Es el modo de fallo exacto de #699, invisible con una cuenta admin.

**Cambio de comportamiento buscado:** un visitante **anónimo** pasa a hidratar donde antes su
escritura moría con 42501 — la bio de una persona, el reparto de una ficha, los episodios de una
serie. Verificado en producción el 2026-08-20: abriendo `/persona/<id>` sin sesión, la fila queda
con bio y foto escritas.

⚠️ **La ficha de persona ya no sigue esa regla (verificado en código el 2027-01-02):** sin sesión
no se consulta a TMDB ni a Open Library, ni para la biografía ni para la filmografía
(`getPersonProfile`). La filmografía nunca llegó a guardarse para el anónimo, porque
`register_catalog_items_bulk` exige `auth.uid()`, y cada visita repetía el trabajo y lo
descartaba. Un rastreo de `/persona/*` agotó así la CPU del hosting en diciembre de 2026. El
anónimo ve lo que haya en BD y lo completa el primer visitante con sesión. Con la beta privada
el anónimo ni siquiera llega a la ficha: el proxy lo manda a `/login`.

**`people.bio` distingue dos vacíos:** `null` significa que aún no se ha preguntado a TMDB y `''`
que TMDB contestó que no hay biografía, ni en español ni en inglés. Con `''` no se vuelve a
preguntar. Hacia la interfaz ambos salen como `null` (`toPerson`). Un fallo de TMDB no escribe
`''`. No hay columna nueva ni migración.

El trigger `enforce_people_enrich_only` (fill-only en UPDATE) **se queda**, aunque ya no haya
ninguna policy de UPDATE que lo alcance: es la red por si alguien vuelve a abrir una.

⚠️ **La referencia de `credits` a la obra es POLIMÓRFICA y por tanto NO hay FK** — el mismo
agujero que tenía `passes` (issue #272), pero `credits` **se quedó fuera** del trigger
`private.forbid_delete_with_passes`. Resultado: hay filas de `credits` apuntando a obras que
ya no existen. **En dev, medido el 2026-08-12: Damien Chazelle tenía 226 créditos y CERO
resolvían contra `movies`.** El síntoma no se parece a la causa: la ficha de persona descarta
el crédito huérfano (con razón) y enseña «Aún no hay obras de esta persona en el catálogo»,
o sea que no revienta, **miente**. Cuantificar con:

```sql
select count(*) from credits c
where c.item_type='movie' and not exists (select 1 from movies m where m.id=c.item_id);
```

Este es el diagnóstico histórico del 2026-08-12; la cascada se incorporó en #609.
En #708 la implementa el guard unificado descrito a continuación.

**Integridad polimórfica (#708).**
`20260907093534_catalog_reference_guards.sql` centraliza la política en
`private.catalog_reference_rules()` (16 pares, 14 tablas; `margin_notes` desde 2026-10-05, #1380, con política `restrict`). Créditos derivados
se borran en cascada; pases, notas, colecciones, biblioteca congelada, rondas,
selecciones/opiniones/clasificaciones de actividades y las estructuras curadas
de saga bloquean el borrado. Las ventanas incluyen sujeto y anclas before/after.
`private.protect_catalog_references()` sustituye los dos helpers antiguos y sus
seis triggers por un trigger BEFORE DELETE en cada tabla de catálogo.

`private.lock_catalog_reference()` comprueba destinos nuevos/cambiados y toma
KEY SHARE para coordinarse con el borrado. Son 16 triggers de referencia (con `trg_catalog_reference_item_type` de `margin_notes`). No se
añaden columnas ni se limpian filas históricas. Todos los helpers fijan
`search_path=''` y revocan EXECUTE a PUBLIC/anon/authenticated. El mantenimiento
DELETE requiere READ COMMITTED; otras instantáneas transaccionales se rechazan
con 25000. Las referencias vivas bloquean con 23503. No es una FK general para
referencias JSON, URL ni parejas fuera del inventario. Política y pruebas por
tabla en [#708](../testing/2026-09-07-708-catalog-references.md).

**`people.credits_hydrated_at`** (`timestamptz`, nullable; migración
`20260823_people_credits_hydrated_at.sql`, aplicada y **verificada en DEV y en PROD el
2026-08-12** contra `information_schema.column_privileges`). Marca que ya se trajo la obra
COMPLETA de la persona desde su API externa —`/person/{id}/combined_credits` de TMDB, o dos
pasadas de `search.json` de Open Library por `author_key` (`lang=es` y `lang=en`, normalizadas
por `normalizeAuthorWorks`)—. Con valor, la ficha de persona no vuelve a
llamar a la API: sirve `credits` y punto.

Lleva **`grant update (credits_hydrated_at) on people to authenticated`** en la misma
migración: el `UPDATE` de `authenticated` sobre `people` está acotado **por columnas**
(`bio, birth_date, death_date, photo_url, place_of_birth` antes de esto), y una columna sin su
grant rompe la escritura ENTERA de la tabla — `enrichTmdbBio` dejaría de guardar biografías,
no solo el campo nuevo. Ver issue #375 y la superficie 6 de `docs/DRIFT-CHECK.md`.

Antes de esto, «Su obra» de una ficha de persona era solo lo que `ensureItemEnriched` hubiera
escrito al abrir la ficha de **una obra concreta**: una persona con una sola película abierta
afirmaba, sin matices, que esa era toda su obra. No era un hueco, era una afirmación falsa.

> **Delta del 2026-08-13 (`people.aliases`, autores de libro por Open Library key): columna +
> grants de SELECT, INSERT y REFERENCES aplicados y verificados en DEV** contra
> `information_schema.column_privileges` (migración `20260859_people_aliases.sql`; **ya en
> PROD también — aplicada el 2026-08-14, verificada contra `information_schema.columns` el
> 2026-08-19; esta nota decía «prod pendiente» y se quedó vieja**). Spec:
> `docs/superpowers/specs/2026-08-13-autores-libro-datos-design.md`.
>
> Dos correcciones del 2026-08-14, al comprobar el estado real de prod antes de mezclar: el
> fichero se renombró de `20260853_` a `20260859_` (compartía prefijo con
> `20260853_activities_progress.sql`, que llegó por `main`), y se le añadió el **grant de
> SELECT**, que faltaba. Sin él, prod habría quedado distinto de dev —donde `aliases` sí lo
> tiene— y un futuro `select *` sobre `people`, o simplemente añadir `aliases` a
> `PERSON_COLUMNS`, habría fallado solo en producción.

| Columna | Tipo | Para qué |
|---|---|---|
| `aliases` | `text[] not null default '{}'` | Otras grafías del nombre (otros idiomas y alfabetos). El visible es `name`. Solo lo escribe el alta de autor y el backfill. |

Open Library da un nombre canónico que puede venir en otro alfabeto (`Фёдор Достоевский`) y una
lista de variantes; se enseña la forma latina y el resto se guarda aquí, que es lo que permite
reconocer "Dostoievski" y "Fyodor Dostoyevsky" como la MISMA fila en vez de crear una por idioma.
Igual que `credits_hydrated_at`, **sin grant de `UPDATE` a propósito**: la app no reescribe
personas, y el backfill que corrige nombres y alias va con `service_role`.

### 2.1 Catálogo server-authoritative (#674, cierre del envenenamiento)

**El cliente ya no puede escribir campos canónicos de `movies`/`series`/`books`.** Antes de
esta pieza, un `authenticated` cualquiera podía insertar directo con el `title`/`synopsis`/
`director`… que quisiera (policies `catalog * insertable with check(true)`): el catálogo
compartido — visible por cualquier usuario y, en las obras públicas, por anónimos — era
escribible por el primero que lo diera de alta. Alta y hidratación se separan en dos pasos:

1. **Alta = shell.** `register_catalog_item(p_item_type, p_external_id) returns uuid` /
   `register_catalog_items_bulk(p_item_type, p_external_ids[]) returns table(external_id, id)`
   — `SECURITY DEFINER`, insertan una fila con **solo el id externo** (`tmdb_id` /
   `openlibrary_work_key`); todo lo demás nace `NULL`, incluido `title`. El cliente nunca
   manda un campo canónico en el alta; `findOrCreateCatalogItem(Bulk)`
   (`src/lib/catalog/find-or-create.ts`) descarta los que trae el `SearchResult` y llama solo
   con el id.
2. **Hidratación = fill-only, server-side, por id.** `ensureMovieHydrated`/
   `ensureSeriesHydrated` (`src/lib/catalog/hydrate-screen.ts`), hermanas de la
   `ensureBookHydrated` ya existente, se lanzan en `after()` al abrir la ficha
   (`src/app/pelicula/[id]/page.tsx`, `src/app/serie/[id]/page.tsx`): re-obtienen los
   canónicos del proveedor por el id externo (`getMovieForHydration`/`getSeriesForHydration`,
   `src/lib/catalog/tmdb.ts`, una llamada con `append_to_response=credits` para
   director/creator) y llaman a `hydrate_movie`/`hydrate_series`/`hydrate_screens_bulk`
   (`SECURITY DEFINER`). **NUNCA lanzan** (try/catch): un fallo de API externa no tumba el
   render de la ficha, solo deja la shell sin hidratar para el siguiente visitante.

**Columnas.** `title` pasa a **nullable** en `movies`/`series`/`books` (el spec original decía
"canónicos NULL" pero `title` era `NOT NULL`, lo que impedía la shell vacía). La UI muestra
`UNTITLED_FALLBACK` ("Sin título", `src/lib/catalog/untitled.ts`) mientras no hay título.
`movies.hydrated_at`/`series.hydrated_at timestamptz` (nullable), hermanas de
`books.hydrated_at` (`20260715_book_hydration`): marca que la ficha ya se hidrató una vez, para
no volver a preguntar al proveedor. **Grant `update (hydrated_at) on movies/series to
authenticated`** en la misma migración — sin él la RPC fill-only fallaría en silencio para
cualquier `user` que abriera la ficha (issue #375, DRIFT-CHECK superficie 6).

**Los dos defectos que la rama de LIBRO arrastró desde #674 (arreglados el 2026-08-20, #730).**
La pieza se probó con películas y a los libros les faltaban las dos mitades:

1. **El alta no funcionaba en absoluto.** `register_catalog_item` hace
   `on conflict (openlibrary_work_key)`, pero esa columna **no tenía ningún índice único**
   detrás — solo `books_openlibrary_work_key_idx`, normal y parcial. `ON CONFLICT (col)` exige
   un índice único para inferir árbitro, así que Postgres devolvía **42P10 siempre**: dar de
   alta un libro nuevo desde `/buscar` era un **500 determinista** en producción, no una
   carrera. Las ramas de película y serie no se veían afectadas porque `movies_tmdb_id_key` y
   `series_tmdb_id_key` **sí** son `UNIQUE`. Arreglo:
   `20260870_books_openlibrary_work_key_unique.sql` crea
   `books_openlibrary_work_key_key` **sin predicado** (con un único parcial habría que repetir
   el `where` en cada `on conflict`; los NULL no chocan entre sí en un índice único, así que
   los libros de alta manual siguen pudiendo ser muchos) y retira el parcial. La misma
   migración fusiona los duplicados que el defecto ya había dejado — prod tenía uno,
   `/works/OL453658W`. Esto cierra también **#682**, que pedía justo esta unicidad.
2. **Y lo que se daba de alta salía sin título.** `hydrate_book` recibía sinopsis, géneros y
   portada, pero **no `p_title`** — al revés que `hydrate_movie`/`hydrate_series`, que sí lo
   reciben. Como la shell nace vacía desde #674 y la RPC **sí marcaba `hydrated_at`**, la ficha
   se quedaba en «Sin título» **de forma permanente**: el curador no reintenta lo que ya está
   marcado hidratado. Medido en dev: `title=NULL author=NULL synopsis=<puesta>
   hydrated_at=<puesto>`. Arreglo: `20260871_hydrate_book_title_author.sql` añade
   `p_title`/`p_author`/`p_published_year` con el mismo criterio fill-only, y `fetchWork`
   (`src/lib/catalog/openlibrary/work-detail.ts`) pasa a leer `title`, las claves de autor y
   `first_publish_date` del JSON del work — campos que ya venían en la respuesta y que nadie
   miraba. **El segundo defecto solo se ve una vez arreglado el primero**: mientras el alta
   reventaba, no había libro nuevo que mirar.

⚠️ **Al ampliar una RPC, `drop function` ANTES del `create or replace`.** Con una firma
distinta, `create or replace` **no reemplaza: crea una sobrecarga**, y PostgREST se queda con
dos `hydrate_book` sin saber cuál llamar.

**Semántica de la hidratación: FILL-ONLY pura, no "autoritativa-si-no-hidratada".**
⚠️ **Este bloque vale para `hydrate_movie`/`hydrate_series`, NO para `hydrate_book`, que
dejó de ser fill-only el 2026-08-26 (§2.1ter).** Se conserva porque explica de dónde venía la
regla. El spec
original (§3c) pedía que una shell sin hidratar (`hydrated_at IS NULL`) aceptara una escritura
AUTORITATIVA (pisando cualquier valor) y que, ya hidratada, pasara a fill-only. Verificado
contra el modelo implementado, esa distinción es innecesaria e incompatible: con alta =
`register_catalog_item` + INSERT revocado, una shell **nace siempre vacía** — no hay ningún
valor "envenenado" que pisar en la primera hidratación — y el trigger de curación
(`enforce_catalog_edit_collaborator_only`) ya impide que una hidratación automática sobrescriba
un valor→valor curado por un colaborador. `hydrate_movie`/`hydrate_series` son,
pues, **fill-only puro** en sus dos tablas: solo rellenan columnas `NULL`/vacías, nunca pisan
un valor existente.

> **Y `hydrate_book` dejó de serlo.** Este párrafo llegó a decir que la RPC de libros era
> «fill-only puro» y que «no cambia de comportamiento observable (ya era fill-only)». Cierto
> cuando se escribió; **falso desde `20260883`**: la v3+ PISA un valor existente cuando la
> candidata trae mejor rango de idioma, y lo que protege la curación ya no es «no pisar
> nunca» sino la marca `source:'manual'` de `repr_meta` (§2.1ter). Esa premisa caducada no es
> teórica: se usó como justificación en dos sitios y rompió los dos — el bypass
> `app.hydrating` de `20260818` (arreglado en `20260884`, C1) y el alta manual, que nacía sin
> protección y perdía título y portada en la primera hidratación (arreglado en `20260885`).

**El bug preexistente que #674 destapó y arregla ([#699](https://github.com/borjar20/Biblioshare/issues/699)).**
El trigger `enforce_catalog_edit_collaborator_only` (preexistente, gate de curación manual)
dispara también en `null → valor`, no solo `valor → valor`. Como `hydrate_book` corre con
`auth.uid()` del visitante (el trigger evalúa el rol de quien invocó la transacción, no el del
owner de la función) y la inmensa mayoría de usuarios tiene rol `user`, **toda hidratación
automática de libros llevaba bloqueada en producción desde que existe `hydrate_book`** — no se
veía en dev porque ahí se prueba con cuentas admin. Arreglo: flag de sesión `app.hydrating`
(`set_config('app.hydrating', 'on', true)`, transaction-scoped) que las RPC de hidratación
activan alrededor del `UPDATE` y el trigger respeta (`current_setting('app.hydrating', true) =
'on'` deja pasar). La curación manual desde `/libro|pelicula|serie/[id]/editar` sigue exigiendo
`collaborator+` exactamente igual — el flag solo lo activan las RPC `SECURITY DEFINER`, nunca
el cliente.

**El trigger cubre además las columnas TÉCNICAS, y las gatea por TRANSICIÓN**
(`20260878_catalog_technical_columns_gate.sql`, hallazgo S2-14 de la auditoría 2026-08). El grant
por columna a `authenticated` incluye tres columnas de fontanería que el gate original no miraba:
`books.openlibrary_work_key`, `books.editions_synced_at` y `hydrated_at` en las tres tablas. Con
una sesión normal y un `PATCH` a PostgREST se podía repuntar un libro a otra obra de Open Library
(la siguiente sincronización trae ediciones y portada equivocadas, y el catálogo es GLOBAL) o poner
`hydrated_at`/`editions_synced_at` a `null` en bucle para forzar llamadas externas sin cota. **No
se gatean a colaborador ni se revoca el UPDATE** —que es lo que proponía el informe—: las escribe
la hidratación perezosa con el cliente de la petición de un usuario cualquiera, así que cerrarlas a
secas repetiría el modo de fallo de #699. Lo que se prohíbe a un no-colaborador es **reescribir o
borrar un valor ya puesto**; `null → valor` sigue abierto, que es lo único que hacen
`hydrate-book.ts` y `hydrate-screen.ts`. Reescribir sigue siendo de `collaborator+` y de las RPC,
que entran por `app.hydrating`.
>
> ⚠️ **Actualización del 2026-08-27 (§2.1quater).** Dos de los nombres que este párrafo citaba ya
> no existen. **`sync-editions.ts` está borrado**: el sync masivo de ediciones murió, así que
> `editions_synced_at` ya no la escribe nadie — la columna sigue en la tabla solo hasta la fase
> destructiva. Y **`resyncEditions` se llama ahora `reevaluateRepresentation`**: en vez de poner
> `editions_synced_at` a null pone **`hydrated_at`** a null y relanza la hidratación. Lo que el
> párrafo dice del gate sigue siendo cierto; lo que cambia es quién escribe qué. **Aplicada en dev
y verificada allí** (ataque bloqueado en las tres columnas; hidratación `null → valor` intacta);
**prod PENDIENTE de aplicar** — no hay orden de despliegue que respetar, la restricción cae sobre
caminos que el código no usa.

**INSERT directo revocado.** `20260818_catalog_f_revoke_insert.sql`: `drop policy` de las tres
`"catalog books/movies/series insertable"` (`with check(true)`) + `revoke insert on
books/movies/series from authenticated, anon`. No había grants de INSERT por columna (a
diferencia de UPDATE, ver superficie 6 de `docs/DRIFT-CHECK.md`), así que revocar es
`drop policy` + `revoke` de tabla, no un ajuste por columna. `register_catalog_item` sigue
funcionando porque es `SECURITY DEFINER` (escribe como owner, no consume el grant del rol que
invoca). **Regresión de seguridad esperada tras esta migración**: un INSERT directo del cliente
sobre `books`/`movies`/`series` da `42501`.

**Camino de créditos de persona (bulk).** `findOrCreateCatalogItemsBulk` (origen: hidratación
de la filmografía completa de una persona, `hydratePersonCredits`) usa
`register_catalog_items_bulk` + `hydrate_screens_bulk` para no convertir ~6 consultas en
300+ llamadas RPC; sus `SearchResult` vienen de TMDB (origen servidor, no del cliente), así
que hidratarlos directamente no reabre el envenenamiento — la RPC fill-only tampoco podría
pisar una curación existente aunque quisiera. **Desde #1201 (migración
`20260923150000_hydrate_screens_bulk_no_hydrated_at.sql`) `hydrate_screens_bulk` NO marca
`hydrated_at`**: hace su propio UPDATE fill-only en vez de delegar en `hydrate_movie`/
`hydrate_series` (que sí lo marcan), porque el lote no trae director/creador ni tamaños y la
marca impedía que la ficha los completara. Es el mismo criterio que `hydrate_books_bulk`.

> **Estado del despliegue: COMPLETO el 2026-08-19.** Las seis migraciones están **aplicadas y
> verificadas en DEV y en PROD** contra objetos reales (`information_schema.columns`,
> `pg_proc`, `pg_policies`, `information_schema.column_privileges`), nunca `list_migrations`;
> las siete funciones del catálogo tienen `md5(prosrc)` normalizado **idéntico** en los dos
> entornos. El orden fue deliberado y no es intercambiable: `a`…`e` (aditivas, el código viejo
> funciona con ellas) ANTES del deploy; `f` (la revocación del INSERT) DESPUÉS de que el deploy
> estuviera en verde — al revés, producción se queda sin poder dar de alta ninguna obra.
> Regresiones comprobadas en PROD tras `f`, con prueba transaccional revertida: un `INSERT`
> directo de `authenticated` sobre `movies` da **`42501 permission denied for table movies`**,
> y `register_catalog_item('movie', …)` sigue devolviendo una shell (`title` NULL,
> `hydrated_at` NULL). También en prod: `hydrate_book` ya funciona para el rol `user` (#699).
> Ver `decisiones.md` (2026-08-19),
> issue [#674](https://github.com/borjar20/Biblioshare/issues/674) y el efecto colateral de
> regenerar tipos desde dev sobre los RPC de club-events, issue
> [#701](https://github.com/borjar20/Biblioshare/issues/701).

### 2.1bis Alta MANUAL de catálogo — `register_manual_catalog_item` (2026-08-26)

**Cabo suelto de #674.** La parte `f` dejó `register_catalog_item` como única puerta de alta,
pero esa RPC solo sabe nacer una shell **a partir de un id externo** (`openlibrary_work_key` /
`tmdb_id`). El alta manual (`/buscar/manual`) no tiene ninguno: su call site
(`src/app/buscar/manual/actions.ts`) se quedó con el `insert` directo y desde `f` moría con
**`42501 permission denied for table books`** en cada intento — error que la server action
traducía a `"generic"` sin registrar nada, así que el fallo era invisible en logs y la pantalla
solo decía «algo ha ido mal». **No había ningún test de este camino**, de ahí que la regresión
sobreviviera al despliegue de #674. Ver issue [#830](https://github.com/borjar20/Biblioshare/issues/830).

`register_manual_catalog_item(p_item_type, p_title, p_creator, p_year, p_cover_url,
p_publisher, p_total_pages, p_isbn) returns uuid` — `SECURITY DEFINER`, `search_path` fijado a
`public, pg_temp`, `revoke all from public` + `grant execute to authenticated`. Migración
`20260880_manual_catalog_item.sql`.

A diferencia de `register_catalog_item`, esta **sí** acepta canónicos: son los que teclea un
colaborador, no los que manda un proveedor. Eso obliga a que valide en servidor, y valida:

1. `auth.uid()` no nulo → si no, `authentication required`.
2. `coalesce(current_user_role(), 'user') not in ('collaborator','admin')` → `forbidden`. El
   `coalesce` no es decorativo: sin él, un perfil con `role` NULL daría comparación NULL y
   **pasaría**. El `hasMinRole()` de la server action y el guard de `page.tsx` siguen ahí, pero
   como defensa en profundidad — la barrera es esta.
3. `title` vacío tras `btrim` → `title required`; `p_total_pages < 0` → `invalid page count`.

`hydrated_at` nace **NULL** a propósito: la fila manual entra en el curador de la ficha como
cualquier otra — `ensureBookHydrated` ya contempla el caso «alta manual» (resuelve
`openlibrary_work_key` por ISBN, y si no hay, la marca hidratada para no reintentarlo cada
visita).

> ⚠️ **La razón que este párrafo daba —«y `hydrate_book` es fill-only, así que nunca pisa lo
> que el colaborador escribió»— dejó de ser cierta con `20260883`,** y la consecuencia se
> midió en dev con la RPC real y una cuenta colaboradora real: el alta manual nacía **sin
> `repr_meta`** (rango 3) y la primera hidratación con una candidata española DESTRUÍA el
> título y la portada tecleados. Desde `20260885` la RPC escribe `repr_meta` con
> `source:'manual'` para `title` y —si viene— `cover` **en el mismo INSERT**, y es esa marca,
> no el «fill-only», lo que protege lo curado. `hydrated_at` sigue naciendo NULL por la
> primera mitad de la razón, que sí se sostiene: la ficha tiene que completar la obra.
> Ver §2.1ter.

> **Estado: aplicada y verificada en DEV y en PROD el 2026-08-26**, contra objetos reales
> (`pg_proc`, `has_function_privilege`) y nunca contra `list_migrations`. `md5(prosrc)`
> **idéntico** en los dos entornos (`40625dcf47cd8902cd662a005fd4bf78`), `prosecdef` true,
> `anon` sin execute y `authenticated` con él en ambos. Prueba de las dos ramas ejecutada en
> los dos entornos y limpiada en el mismo paso (la fila de prueba se borra dentro de la propia
> función de sondeo, cero filas basura en el catálogo de producción): con un perfil
> `collaborator` devuelve el uuid y la fila nace con todos los canónicos; con un perfil `user`
> da `P0001: forbidden`. La migración es aditiva pura (función nueva + grant) y fue **delante**
> del despliegue del código, que es el orden correcto: al revés, el código nuevo llamaría a una
> RPC que no existe.
>
> **Ojo con el `revoke`.** `revoke all ... from public` NO quita el `execute` de `anon`:
> Supabase lo concede a `anon` y `authenticated` por `ALTER DEFAULT PRIVILEGES` al crear la
> función, y ese grant es explícito por rol, no vía `PUBLIC`. Hay que **nombrar a `anon`**. Esta
> función lo hace; `register_catalog_item`/`_bulk` se dejaron el cabo suelto y `anon` conserva
> `execute` sobre ellas en dev y en prod — inofensivo hoy (el `auth.uid() is null` las corta)
> pero es defensa en profundidad que falta sobre dos funciones que se saltan RLS. Issue
> [#831](https://github.com/borjar20/Biblioshare/issues/831).

### 2.1ter Representación de obra: `repr_meta` y la regla de escritura (delta #870 verificado en dev y prod el 2026-09-30; resto 2026-08-27)

**Esta subsección MANDA sobre lo que §2 y §2.1 dicen de `hydrate_book`.** Diez migraciones
(`20260882`…`20260891`) cambiaron a fondo cómo se escribe el catálogo de libros, y lo que
quedaba escrito antes no estaba incompleto: decía lo CONTRARIO.

**El problema que resuelve.** OpenLibrary y Google Books devuelven la misma obra en varios
idiomas y no marcan cuál es la buena. Con la regla vieja, la primera hidratación que llegase
congelaba lo que trajera —normalmente inglés— y no había forma de mejorarlo después, porque
«no pisar nunca un valor» también prohíbe mejorarlo. La regla nueva no es «no pisar» sino
**pisar SOLO hacia mejor idioma, y jamás lo curado a mano**. Para eso hay que guardar, junto a
cada valor representable, de dónde salió y en qué idioma está.

#### Las columnas (`20260882_repr_a_columns.sql`)

| Columna | Qué es |
|---|---|
| `books.repr_meta` | `jsonb`. Procedencia por campo: `{"title":{"lang":"es","source":"openlibrary"},"cover":…,"synopsis":…,"author":{"source":"manual"},"pages":{"source":…}}`. `lang`: `es` \| `en` \| `other` \| `unknown` (solo título, portada y sinopsis). `source`: `openlibrary` \| `google_books` \| `wikidata` \| `manual` |
| `books.google_books_volume_id` | `text`, índice **único sin predicado** (`books_google_books_volume_id_key`) |
| `books.wikidata_id` | `text`, índice **único sin predicado** (`books_wikidata_id_key`). Ancla de identidad ENTRE idiomas |

Los únicos van **sin predicado**, mismo criterio que `books_openlibrary_work_key_key`: los NULL
no chocan entre sí y `ON CONFLICT` los necesita únicos.

Ninguna de las tres lleva grant de cliente: **`authenticated` no puede hacer UPDATE de
`repr_meta`.** No es un olvido — es lo que obliga a que la marca `manual` la ponga un trigger y
no una server action.

`20260882` hizo además un **backfill**: toda fila con valor quedó en
`{"lang":"unknown","source":"openlibrary"}`, o sea **rango 3, mejorable (= pisable) por
cualquier candidata `es`/`en`/`other`**. Limitación asumida en el spec §7: la curación manual
anterior a esa migración es indistinguible de un valor de proveedor.

⚠️ **`repr_meta is null` NO significa «fila sin procesar».** El marcador de sin procesar sigue
siendo **`hydrated_at is null`**, y eso no ha cambiado. `repr_meta` NULL significa solo que
ningún campo representable tiene procedencia registrada: una shell recién nacida de
`register_catalog_item`/`_bulk` (que no escriben esa columna), o una fila anterior al backfill
que tenía **todos** los campos representables vacíos. Y desde `20260885` un alta manual **nunca**
nace con NULL aquí. En dev, el 2026-08-27, 0 de 397 filas de `books` tienen `repr_meta` NULL.

#### La regla vive en UN sitio: `repr_should_write` (`20260890`)

`repr_should_write(p_current text, p_meta jsonb, p_field text, p_lang text) returns boolean` —
`immutable`, `search_path = public, pg_temp`, **solo `service_role`**. Es la **ÚNICA**
implementación de la regla de escritura, y la llaman las dos RPC: `hydrate_book` y
`hydrate_books_bulk`. Hasta `20260890` vivía copiada dentro de `hydrate_book`; con una segunda
escritora serían dos copias, y dos copias se desincronizan en el primer arreglo.

Se apoya en `repr_lang_rank(p_lang)` (`20260883`, endurecida en `20260884`):
**`es`=0 < `en`=1 < `other`=2 < cualquier otra cosa=3.** NULL, `'fr'`, `'es-ES'` y `'spa'` caen
todos en 3 a propósito: rellenan un hueco vacío, nunca pisan un valor de idioma conocido.
También `immutable`, `public, pg_temp` y **solo `service_role`**.

La tabla de verdad completa, para no tener que reconstruirla leyendo el `case`:

| entrada de `repr_meta` para ese campo | valor actual vacío | valor actual con contenido |
|---|---|---|
| ausente | escribe | escribe si `rank(nuevo) < 3` |
| **malformada** (no es un objeto) | escribe | **NO escribe** |
| objeto con `source = 'manual'` | **NO escribe** | **NO escribe** |
| objeto, cualquier otro `source` | escribe | escribe si `rank(nuevo) < rank(guardado)` |

Dos bordes que costaron un hallazgo cada uno y que **no** son arbitrarios:

- **El empate de rango NO pisa.** Es `<`, no `<=`: dos candidatas españolas no se pelean por la
  fila, gana la primera que llegó.
- **Entrada malformada = PROTEGIDA, no desconocida.** Con `repr_meta = '{"title":"manual"}'` (un
  escalar donde debía haber un objeto), `-> 'source'` daba NULL y el guard fallaba **ABIERTO**.
  Se trata como rango −1, imposible de mejorar: no sabemos de dónde salió ese valor y ante la
  duda no se pisa. El hueco vacío sí se rellena —eso no destruye nada— y de paso reescribe la
  entrada bien formada, así que se auto-cura. **El orden importa: esta comprobación va ANTES
  que la de `manual`.**

#### `hydrate_book` — una obra, desde su ficha

`hydrate_book(p_book_id uuid, p_fields jsonb, p_genres text[], p_published_year integer,
p_total_pages integer, p_pages_source text, p_wikidata_id text, p_author text) returns void`.
`SECURITY DEFINER`, `search_path = ''` desde `20260930190000`. Migraciones `20260883` (v3) →
`20260884` (v4) → `20260890` (v5, que saca la regla a `repr_should_write`); #870 añade el
guard del autor manual y fija el search path vacío.

🔒 **SOLO `service_role`** (`20260884`, hallazgo C1). Este es el punto que la doc vieja tenía
del revés: no es que «cualquier `authenticated` complete una obra hueca al abrir su ficha» —
es que con `authenticated` **cualquier cuenta reescribía el catálogo COMPARTIDO**, porque
`app.hydrating='on'` hace que `enforce_catalog_edit_collaborator_only` devuelva `new` **antes**
de mirar el rol, y ese bypass (`20260818`) se autorizó con el argumento textual «la RPC es
fill-only y no pisa nada», premisa que v3 rompió. Agravante: con el backfill dejando todo en
rango 3, bastaba declarar `"lang":"es"` para pisar cualquier fila. Reproducido en dev con
`set local role authenticated` y un perfil `role='user'`.

Y por eso **desapareció el `auth.uid() is null → raise`**: con `service_role` no hay
`auth.uid()`, así que ese guard fallaría SIEMPRE para el único invocador legítimo. Lo sustituye
la comprobación del GUC **`role`** —el que fija PostgREST con `set local role`—, porque dentro
de una `SECURITY DEFINER` `current_user`/`session_user` valen el **dueño** (`postgres`), no
quien llama. `role = 'none'`/vacío (conexión directa de mantenimiento, sin `set role`) se
acepta solo si ese `session_user` es miembro de `service_role`, para no dejar la función
inejecutable. El grant es la primera barrera; esto es defensa en profundidad que además deja
el motivo escrito en el error.

Qué escribe, y cómo:

- **`title` / `cover` / `synopsis`** — fill-or-upgrade vía `repr_should_write`. Un `source`
  fuera de `openlibrary|google_books|wikidata` **rechaza** la escritura (la procedencia es un
  hecho verificable); un `lang` ausente o fuera del vocabulario **no** rechaza, se normaliza a
  `unknown` (el idioma es una heurística). Truncados a 300 / 2000 / 5000.
- **`author` / `published_year` / `genres` / `total_pages`** — **fill-only**: no tienen
  dimensión de idioma. `author` solo se rellena si está `NULL`/vacío **y**
  `repr_should_write(author, repr_meta, 'author', 'unknown')` lo permite: una
  entrada manual preserva una curación, mientras su ausencia sigue significando
  «desconocido» e hidratable. `total_pages` solo entre 1 y 20000, y estampa
  `repr_meta.pages.source`. `author` volvió en `20260884` (I6): v3 lo había perdido, y como la
  RPC marca `hydrated_at` igualmente, un libro hidratado desde la ficha se quedaba con
  `author = NULL` **para siempre** — recaída exacta de #730.
- **`hydrated_at = now()` incondicional**, aunque no haya cambiado nada. Minor conocido y
  asumido: con la RPC restringida a `service_role`, su vector de abuso desapareció.
- **`wikidata_id` solo `null → valor`.** Si el QID ya lo tiene OTRA obra, la `unique_violation`
  se traga y la fila se queda sin QID; lo resuelve la fusión cobarde (§2.2). **La hidratación
  nunca destruye por su cuenta.**

#### `hydrate_books_bulk` — la bibliografía de un autor, en lote

`hydrate_books_bulk(p_rows jsonb) returns void`. `SECURITY DEFINER`, `search_path = ''`, **solo
`service_role`** con el mismo guard del GUC `role`. Migración `20260890`, endurecida por
`20260891` y `20260930190000` (autor manual y search path vacío).

Nace de un dato medido **en prod** el 2026-08-26: abrir la ficha de Brandon Sanderson creó 87
créditos de libro y dejó **61 filas de `books` completamente vacías** —el 23% del catálogo
entero de producción (268 libros), todas de esa única visita—, que la ficha pintaba como «Sin
título». La causa no era falta de datos: `fetchAuthorWorks` los traía y
`findOrCreateCatalogItemsBulk` los tiraba.

Cada elemento de `p_rows` es
`{book_id, title, title_lang, author, cover_url, cover_lang, published_year}`. Escribe **solo
título / autor / año / portada**; título y portada usan fill-or-upgrade, y autor es fill-only
con el guard `repr_should_write(..., 'author', 'unknown')`. Así una entrada manual, incluido un
vaciado, no se repone; sin entrada el autor desconocido sí se completa. No hay **UPDATE si no
cambió nada** (una segunda pasada no debe generar 87 versiones nuevas de fila).

⚠️ **NO toca `hydrated_at`, y es deliberado.** El lote no trae sinopsis, géneros, páginas ni
QID. Si marcara la obra como hidratada, la ficha no completaría nunca el resto — y con el
cooldown de `needsRepresentationReview` (`REVIEW_COOLDOWN_DAYS = 30`) tardaría 30 días en
reconsiderarlo. Dejándolo NULL, la ficha hace su trabajo completo en la primera visita y, como
todo es fill-or-upgrade, **MEJORA** lo que el lote escribió en vez de chocar con ello.

**Ninguna fila mala tumba el lote:**

| campo malo | qué pasa |
|---|---|
| `book_id` ausente, vacío o **que no sea un uuid** | se salta **esa fila** (`20260891`) |
| `book_id` que no existe en `books` | se salta esa fila |
| `published_year` que no es número JSON, o fuera de `[-4000, 2200]` | se ignora **ese campo** |
| `title_lang` / `cover_lang` fuera de `es｜en｜other` | se ignora **ese campo** |

`book_id` era el único sin guarda hasta `20260891`: `(r ->> 'book_id')::uuid` reventaba con
`22P02 invalid input syntax for type uuid` y, sin bloque de excepción, abortaba la función
entera — 87 libros perdidos por uno malo, justo lo que la cabecera de `20260890` declaraba que
no podía pasar. No era alcanzable con los llamadores de hoy (ambos mandan ids leídos de
`books.id`), pero el argumento con el que se blindaron los otros campos es el mismo y no
depende del llamador de hoy: **PostgREST no valida NADA de lo que va dentro de un `jsonb`**, a
diferencia de un parámetro `uuid` declarado, que rechazaría la llamada antes de entrar.

⚠️ **Ojo a una asimetría a propósito: en el lote, un `*_lang` fuera del vocabulario RECHAZA el
campo; en `hydrate_book` se normaliza a `unknown`.** No es una incoherencia: en el camino del
lote el valor lo pone código nuestro (`normalizeAuthorWorks`), así que un `lang` inesperado
significa que algo está roto, no que el idioma se desconozca.

#### Quién estampa `source:'manual'`: el trigger `trg_stamp_books_repr_manual`

`BEFORE UPDATE` en `books`, función `stamp_repr_manual_on_curation()` (`20260884`, endurecida
en `20260885`; `20260930190000` para `author`). Si una persona **autenticada** cambia
`title`/`cover_url`/`synopsis` **fuera de `app.hydrating`**, estampa
`{"source":"manual"}` en la entrada de ese campo; si uno de esos campos se **vacía**, BORRA la
entrada — la procedencia describe el valor que hay. Para `author` la semántica es distinta: al
cambiarlo siempre estampa `{"source":"manual"}` y conserva la entrada aun si queda `NULL` o
vacío. Ese vaciado es curación explícita, no un dato desconocido para que el proveedor lo rellene.

Por qué un trigger y no las actions de curación: `authenticated` no tiene grant de UPDATE sobre
`repr_meta`, así que **las actions no pueden escribirla** (y de hecho no la tocan nunca);
un `BEFORE` trigger, en cambio, modifica `NEW` sin que Postgres compruebe privilegios de
columna. De regalo, es imposible de olvidar el día que alguien añada un campo curable.

**Falla CERRADO: sin `auth.uid()` no estampa nada** (`20260885`). Las DOS comprobaciones
(`app.hydrating` **y** `auth.uid()`) están a propósito. La señal fiable no es el flag —que se
puede olvidar— sino la sesión: la curación SIEMPRE la hace una persona; un automatismo con
`service_role` no tiene `auth.uid()`. Sin ese cierre, al primer escritor masivo que olvidara el
`set_config` el trigger marcaría `manual` el **catálogo ENTERO**, en silencio y de forma
irreversible para todo automatismo posterior. **Corolario que no es una preferencia de estilo:
todo escritor masivo de `books` va con `service_role`** — el guard es `auth.uid()`, no «es un
automatismo», así que un bulk que corriera con el cliente de la petición SÍ marcaría `manual`.

**No hereda el `lang` viejo** (`20260885`, hallazgo M): sobre un título curado en castellano
quedaba `{"lang":"en","source":"manual"}` — inerte (el guard corta antes de mirar el rango)
pero MENTIRA, y el comentario de la columna dice que ese campo ES el idioma del valor.
`repr_lang_rank(NULL) = 3` deja el comportamiento idéntico.

**Orden de los `BEFORE` triggers, que se ejecutan por orden ALFABÉTICO de nombre:**
`trg_enforce_books_edit_collaborator_only` (`e`) corre PRIMERO,
`trg_stamp_books_repr_manual` (`s`) DESPUÉS. Es el orden que se quiere: si el gate de
colaborador va a rechazar la edición, no se estampa nada. Y el estampado no puede reactivar ese
gate, porque `repr_meta` no está entre las columnas que vigila (`20260878`).

#### El alta manual nace ya protegida (`20260885`)

`register_manual_catalog_item`, **en la rama de libro y en el MISMO INSERT**, escribe
`repr_meta` con `source:'manual'` para `title` y —solo si viene— `cover`. Sin `lang`: nadie ha
declarado en qué idioma tecleó el colaborador, y `repr_lang_rank(NULL)=3` da igual porque
`source='manual'` corta antes de mirar el rango. **No** se hace con un UPDATE posterior dentro
de la función: ese UPDATE sí dispararía el trigger, pero abre una ventana entre INSERT y UPDATE
y hace depender el alta de un trigger en vez del dato. Solo la rama de libro: `repr_meta` existe
únicamente en `books`, y `movies`/`series` quedan exactamente igual.

> El `md5(prosrc)` `40625dcf47cd8902cd662a005fd4bf78` que §2.1bis registra como idéntico en dev
> y prod **ya no vale para dev**: `20260885` redefinió la función entera (dev, 2026-08-27:
> `95ea60c5d6bebc0f72a6d45e1509396e`). Prod no se ha reverificado en esta rama.

#### Estado

> **Aplicadas y verificadas en dev y prod el 2026-09-30.** La validación actual cubre los tres
> objetos redefinidos por #870 —`hydrate_book`, `hydrate_books_bulk` y
> `stamp_repr_manual_on_curation`—: definiciones idénticas entre entornos por hash
> (`c81f64d6fb516824583f8e1b63af5658`, `ad02c6523e072e800a0532a5c4db50e6` y
> `c22ebc0249abf22228d7406cea522ace`), `SECURITY DEFINER`, `search_path=''` y EXECUTE efectivo
> `anon=false`, `authenticated=false`, `service_role=true`. La prueba SQL transaccional cubre
> `NULL`, vacío, autor desconocido, valor manual y ambos hidratadores; pasó en dev con rollback.
>
> En prod se comprobaron solo definición, ACL y comentarios de esos objetos, sin fixtures ni
> curación de datos. Los libros permanecieron sin cambios durante la comprobación (dev 397,
> 11 autores vacíos; prod 437, 6 vacíos; `repr_meta.author.source='manual'` 0 en ambos). No es
> una reverificación completa de toda la cadena de representación ni atribuye a #870 la guarda
> UUID del lote, que ya existía en los dos entornos.

#### Muerte del sync masivo de ediciones (Task 10, código, dev, 2026-08-27)

**La «escalera de hidratación de tres peldaños» de §2 (tarjeta → ficha → edición) pierde su
peldaño automático.** Hasta esta tarea, abrir la ficha de un libro sin `editions_synced_at`
disparaba `ensureBookEditions` (`src/lib/editions/sync-editions.ts`, ya BORRADO): traía hasta
20 ediciones de OpenLibrary (`fetchWorkEditions`) y las registraba una a una vía
`register_book_edition`. Era el origen del ruido de ediciones que motivó el spec de
representación (`docs/superpowers/specs/2026-08-26-obra-edicion-representacion-design.md` §1):
tiradas nunca vistas por nadie, coladas en `book_editions` solo porque alguien abrió la ficha.

**Modelo nuevo: una `book_editions` solo existe si alguien la IDENTIFICÓ de verdad** — la
eligió en el picker, escaneó/tecleó su ISBN, o la creó un colaborador (`register_book_edition`,
`ensureBookEdition` en `find-or-create.ts`, `createEdition` en `src/lib/editions/actions.ts`).
Las candidatas de OpenLibrary para elegir representación (título/portada/sinopsis, §2.1ter) se
siguen consultando EN VIVO —`fetchRepresentationCandidates`, dentro de `ensureBookHydrated`— pero
ya NUNCA se persisten en `book_editions`. `loadBookEditions` (`src/lib/editions/load-editions.ts`)
queda reducido a una lectura pura de `getEditions("book", bookId, true)`, sin escribir nada ni
tomar `supabase`/`canSync` como parámetro.

La acción de colaborador que antes se llamaba `resyncEditions` (ficha → «Volver a buscar
ediciones») se renombra a **`reevaluateRepresentation`** (`src/lib/catalog/edit-actions.ts`):
ya no toca `editions_synced_at` ni vuelve a preguntarle a OpenLibrary por ediciones — pone
`hydrated_at = null` con el cliente de la petición (reescritura valor→null que el trigger
`enforce_catalog_edit_collaborator_only`, §9, permite a partir de `collaborator+` — verificado
en dev el 2026-08-27 contra `pg_proc`, el gate de rol corta ANTES de la comprobación de columna)
y relanza `ensureBookHydrated` con la fila releída, que es quien de verdad decide qué
título/portada/sinopsis mejorar (§2.1ter).

**«La eligió en el picker» ya tiene código detrás (Task 13, 2026-08-27).** Hasta aquí el picker
solo dejaba elegir entre las filas que YA estaban en `book_editions`; ahora tiene un tercer
bloque, «Más ediciones (OpenLibrary)», que consulta las candidatas EN VIVO
(`fetchEditionCandidates`, `src/lib/editions/fetch-candidates.ts` → `fetchLiveWorkEditions`,
2 páginas / 200 ediciones, mismos filtros y mismo orden ES→EN→resto que `pickEditions`) y **no
escribe nada al enseñarlas**: se cargan al DESPLEGAR el bloque, no al abrir el selector. La
escritura la dispara `chooseEditionCandidate` cuando el usuario elige una — cuarto y último
camino de alta verificada, junto a `ensureBookEdition` (`find-or-create.ts`). Desde #920 ambos
usan `register_verified_book_edition`, solo ejecutable por `service_role`. El alta
manual (`src/app/buscar/manual/actions.ts`) conserva `register_book_edition`, que exige
`collaborator` o `admin`. Las candidatas excluyen los ISBN ya persistidos del
libro (identidad `canonicalIsbn13` en los dos lados, desde #906) para que la misma tirada no salga en
dos bloques. Verificado en dev el 2026-08-27: abrir la ficha de un libro y desplegar las 30
candidatas deja `book_editions` en 481 filas, las mismas que antes.

**Del navegador solo viaja el ISBN (revisión de la Task 13, 2026-08-27; cierre del acceso directo en #920, 2026-09-07).**
`chooseEditionCandidate` recibía la candidata ENTERA desde el cliente y solo revalidaba el
`isbn`: históricamente `register_book_edition` era `SECURITY DEFINER` y su único requisito era
`auth.uid() is not null`, cualquier usuario autenticado podía escribir `publisher`, `cover_url`
y `label` arbitrarios en el catálogo COMUNITARIO de cualquier libro — un ensanchamiento de
privilegio frente a `createEdition`, que exige `collaborator+`. Ahora la firma acepta **solo el
ISBN** y el servidor **re-deriva** la candidata: vuelve a pedirle a OpenLibrary las ediciones de
la obra (`fetchLiveWorkEditions`, tope de escaneo 200 — superconjunto de lo que el picker pudo
enseñar) y casa por ISBN normalizado; si no aparece, devuelve `unknownCandidate` y no escribe
nada. Ni un metadato del cliente llega a la RPC. `fetchEditionCandidates` exige además sesión: al
exportarse de un módulo `"use server"` es un endpoint POST abierto y cada llamada gasta hasta 2
peticiones de la cuota de OpenLibrary de nuestra IP (no es fuga de datos — `books` y
`book_editions` son `SELECT USING (true)` y por eso las lee un cliente sin sesión, regla #437).

**Lo que `register_book_edition` NO sanea** (verificado en dev el 2026-08-27 contra `pg_proc`):
`public.sane_int` se aplica **solo** a `p_year` (1400-2200) y `p_pages` (1-20000). `p_publisher`
y `p_cover_url` se insertan **crudos**; `p_label` solo pasa por un `trim` con valor por defecto
`'Edición'`. El dígito de control del ISBN sí lo comprueba la función, en las dos formas (10 y
13). Es la razón por la que esos tres campos no pueden volver a venir del navegador.

**Registro verificado (#920, dev 2026-09-07).** La migración
`20260907074033_verified_book_editions.sql` añade
`register_verified_book_edition(uuid,uuid,text,text,text,integer,integer,text)`:
libro, actor autenticado, ISBN y metadatos del proveedor. Es SECURITY DEFINER,
`search_path=''`, sin EXECUTE para PUBLIC/anon/authenticated y con EXECUTE para
service_role. La función anterior conserva su firma pero comprueba el rol de
curador antes de delegar con `auth.uid()` como actor. No cambia ninguna columna.

**Identidad canónica (#906, verificada en dev y prod el 2026-09-30).** Las dos
RPC conservan metadatos, límites y atribución del primer registro; un alta
repetida devuelve ahora el UUID ya guardado, en lugar del `NULL` histórico.
Un INSERT directo equivalente se rechaza con `23505`. El ledger privado
mantiene un contador por libro e ISBN canónico; su PK impide dos nuevas filas
incluso con snapshots antiguos de REPEATABLE READ. Una carrera puede exigir
reintento (`23505`/`40001`), nunca crear un clon. Con READ COMMITTED, las llamadas
RPC concurrentes devuelven el mismo UUID. Cambios de libro/ISBN y borrados
liberan la clave; la cascada del libro también elimina sus claves privadas.
Los ISBN inválidos no reciben identidad canónica y no se fusionan por parecido.

`ensureBookEdition` relee la clave de obra guardada en `books` y consulta hasta
200 ediciones de Open Library; ignora los metadatos del resultado recibido del
cliente. Si falta la clave, no aparece el ISBN o falla el proveedor, el libro
se conserva sin inventar una edición. `chooseEditionCandidate` mantiene su
rederivación y atribuye el alta al usuario validado en el servidor. La consulta
de permisos en dev dio authenticated=false y service_role=true; el test SQL
local verificó rechazo del usuario ordinario, alta, autoría e idempotencia.

**La columna `books.editions_synced_at` NO se ha dropeado**: sigue en el esquema (fase
destructiva, Task 16, después del despliegue) pero el código de aplicación ya no la lee ni la
escribe en ningún sitio — solo sobrevive en el tipo generado de Supabase
(`src/lib/supabase/database.types.ts`), que refleja el esquema real y se regenerará solo cuando
la columna se borre de verdad.

### 2.2 Fusión de dos obras duplicadas — `merge_book_into` (dev/prod, verificado 2026-10-01)

OpenLibrary cataloga cada traducción como una obra distinta, así que `books` acumula filas que
son la misma obra. `merge_book_into(p_loser uuid, p_winner uuid) returns void` repunta al
ganador todo lo que colgaba del perdedor y borra el perdedor. `SECURITY DEFINER`, `search_path`
fijado a `public, pg_temp`, **solo `service_role`** (`revoke all ... from public, anon,
authenticated`, nombrando los roles — ver #831). Quién gana lo decide el llamador, no la
función. Definición vigente: `20261001102000_merge_book_club_event_refs.sql`, sobre
la comparación canónica de ISBN de `20260930171000_merge_book_canonical_isbn.sql`.
Los antecedentes `20260889`/`20260888`/`20260887` documentan cómo se completó la lista.

**Se repuntan 19 superficies tipadas/href y dos formatos JSON, sin FK** (la 19ª, `margin_notes`, entró el 2026-10-05 con `20261004120100`, #1380; el resto del texto cuenta 18 por historia). Este es el punto que hay que
entender antes de tocar nada: la integridad de la fusión no la sostiene ningún constraint. La
única FK real a `books` en todo el esquema es `book_editions.book_id`. Todo lo demás es
`(_type, _id)` sin FK, así que **una tabla que falte en la función deja filas de usuario
apuntando a una obra inexistente y no lo detecta nadie** — la app las esconde en silencio.

| Grupo | Columnas |
|---|---|
| 14 con `item_type`/`item_id` | `credits`, `passes`, `collection_items`, `library_entries`, `notes`, `margin_notes`, `saga_items`, `saga_optional_skips`, `saga_placement_windows`, `saga_route_entries`, `club_activity_items`, `club_activity_opinions`, `club_activity_placements`, `club_rounds` |
| 4 con OTRO nombre | `posts.anchor_type`/`anchor_id` (enum `post_anchor_type`), `saga_placement_windows.after_item_*`, `saga_placement_windows.before_item_*`, `club_activities.spawned_from_item_*` |
| 1 con el **id incrustado en texto** | `interaction_targets.href` — `text` con la URL `/libro/<uuid>` dentro, escrita por `private.item_interaction_href()` (`20260730212803`). 232 filas en prod en el baseline de 2026-08-27. |
| 2 formatos JSON de evento (#875) | Solo `kind='evento'`: `event_type='lanzamiento'`, `config.item` con `itemType='book'`; `event_type='fecha_destacada'`, elementos `config.relations[]` de `kind='item'`/`itemType='book'`. |

Esas 4 son las que faltaban en `20260887`, que copió su lista de `20260870` sin verificarla:
esa lista **no es autoritativa**, solo cubre las columnas llamadas literalmente
`item_type`/`item_id`. Issue [#876](https://github.com/borjar20/Biblioshare/issues/876).

#### El barrido que hay que correr, porque el de tipos se queda corto

La 18ª (`interaction_targets.href`) faltaba **en las dos revisiones anteriores**, y no por
descuido: las dos barrieron **por TIPO de columna** (enums con la etiqueta `'book'`, columnas
`*_type` de texto, columnas jsonb, `pg_constraint` para las FK reales). Ese método tiene un punto
ciego estructural — **un id incrustado dentro de una cadena no tiene tipo que lo delate**. La
revisión de `20260888` llegó a mirar `interaction_targets`, descartó `kind`/`source_id` con razón
(el enum `target_kind` no tiene etiqueta `'book'`) y no volvió a mirar la tabla: la referencia
estaba dos columnas más allá.

El barrido que sí la encuentra está **guiado por DATOS**: no pregunta «¿qué columna *parece* una
referencia a libro?» sino «¿qué columna *contiene* hoy un id de libro?». Serializa la fila entera
con `to_jsonb(t)`, saca por regex todos los uuid de cualquier valor y los cruza con `books.id`, así
que atrapa uuid en texto libre, dentro de URLs y dentro de jsonb. **Córrelo antes de dar por
cerrada cualquier lista de referencias a libro — es la tercera vez que esta lista se queda corta:**

```sql
select c.relname as tabla,
       (xpath('/row/c/text()', y))[1]::text as columna,
       (xpath('/row/f/text()', y))[1]::text::bigint as filas
from pg_class c
join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
cross join lateral unnest(xpath('/table/row', query_to_xml(format($q$
      select kv.key as c, count(distinct t.ctid) as f
        from public.%I t
        cross join lateral jsonb_each_text(to_jsonb(t)) kv
        cross join lateral regexp_matches(kv.value,
             '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', 'g') m
        join public.books b on b.id::text = m[1]
       group by 1$q$, c.relname), false, false, ''))) as t(y)
where c.relkind = 'r'
order by 1, 2;
```

Contra **producción** (2026-08-27) devuelve 18 filas: `interaction_targets.href` (232),
`books.cover_url` (158, el id del propio libro) y `books.id` (268, la PK), `book_editions.book_id`
(372, la única FK real), y las 14 columnas `_id` polimórficas que hoy tienen datos.

> **Su límite, dicho en voz alta: está guiado por DATOS, así que solo ve lo que tiene filas hoy.**
> Una tabla vacía no aparece (en el barrido de prod no salen `club_rounds`,
> `saga_optional_skips` ni `club_activities.spawned_from_item_id`, que sí son referencias reales).
> **No sustituye al barrido por tipos: lo COMPLETA. Se corren los dos.**

Y hay que fijarse en `books.cover_url`: sale del barrido porque cada libro guarda su propia
portada como `book/<su_id>.webp`. No es una referencia cruzada (`cover_url` nunca apunta al id de
otro libro: 0 filas en prod), pero sí es la pista de la fuga de Storage de la fusión — issue
[#880](https://github.com/borjar20/Biblioshare/issues/880).

#### Por qué solo 74 de las 232 filas de `href` se rompían

`trg_passes_sync_interaction_targets` dispara con `UPDATE OF user_id, item_type, item_id`, así que
al repuntar `passes` los targets que nacen del pase **se regeneran solos** con el href del ganador.
Los otros dos no tienen quien los regenere (medido en prod, 2026-08-27):

| `kind` | Filas | ¿Se cura sola? | Por qué |
|---|---|---|---|
| `pass` | 106 | **Sí** | el trigger de `passes` la reescribe |
| `diary_entry` | 52 | **Sí** | ídem (su href lleva además `?tab=community`) |
| `progress_session` | 67 | **No** | `trg_progress_sessions_sync_interaction_target` es `AFTER INSERT OR UPDATE OF user_id, pass_id`: toma el href del pase al insertar y no reacciona a que cambie el ítem |
| `comment` | 7 | **No** | `trg_comments_sync_interaction_target` es `AFTER INSERT` a secas; hereda el href del padre y nunca lo revisa |

Esas 74 filas quedaban apuntando a `/libro/<id-borrado>`, y `src/app/libro/[id]/page.tsx:140` hace
`notFound()`: la notificación «X comentó tu sesión» llevaba a un 404 permanente. La función lo
parchea con un `replace` sobre `href` **sin guarda** (verificado: los únicos índices únicos de
`interaction_targets` son `(id)` y `(kind, source_id)`; `href` no entra en ninguno), colocado
**después** del repunte de `passes` para que las 158 filas ya auto-curadas no casen el `like`.

> **Nota histórica, resuelta por #879 el 2026-09-06 en dev y producción.** El parche original arreglaba el href *desde la fusión*; cualquier otra
> cosa que cambiase el ítem de un pase volvía a dejar los `progress_session` y `comment` apuntando al
> ítem viejo. Issue [#879](https://github.com/borjar20/Biblioshare/issues/879).

**Descartadas tras verificarlas una a una** (para que nadie las re-investigue):
`challenges.item_type` y `pending_import_rows.item_type` NO tienen `item_id` (son un filtro y
una fila cruda de CSV, no referencias); `notifications.target_type` es texto y nunca vale
`'book'`; `content_reports.target_type` e `interaction_targets.kind` son el enum `target_kind`,
que no tiene etiqueta `'book'`; el enum `thought_anchor_type` **sí** contiene `'book'` pero
ninguna columna del esquema lo usa (tipo muerto, resto de §6.2b); `profiles.interests`
(`item_type[]`) **sí** contiene la etiqueta `'book'`, pero es un filtro de intereses del perfil
(«me interesan los libros») sin `item_id` ni columna que lo acompañe — no es una referencia y no
hay nada que repuntar (2 perfiles la usan en prod); `pass_reviews` es una vista de
solo lectura. Las dos referencias de evento en JSON se cubren desde
[#875](https://github.com/borjar20/Biblioshare/issues/875), no mediante
`spawned_from_item_*` (origen de tierlist). El array se reconstruye en su orden
original y solo cambian los itemId book que coinciden con el perdedor. Los
elementos opacos, medios distintos, vínculos a actividad, claves ajenas y otras
clases/tipos de evento permanecen idénticos. Configuración no-array no se expande.
El scan de ambos formatos en dev/prod del 2026-10-01 encontró cero referencias
book y cero huérfanos; eso no sustituye las regresiones con fixtures.

**Dos clases de fila, y la fusión es cobarde con una.** Si repuntar un DATO DE USUARIO chocara
con un índice único, la función **aborta nombrando la tabla y sin haber escrito nada**: nadie
decide por el usuario cuál de sus dos pases sobrevive. En cambio el DATO DERIVADO del proveedor
(`credits`, `book_editions`) duplicado se borra — sin ese borrado la fusión normal sería
imposible, porque dos shells de la misma obra llevan ambas su `credits (person_id,
role='author')`. La guarda cubre también «un pase usa una edición del perdedor que habría que
borrar por ISBN duplicado», que antes salía como un `P0001 edition_in_use` crudo desde dentro
del `delete` y ya con escrituras hechas.

Desde #906, la comparación de ediciones duplicadas usa el ISBN canónico válido,
tanto contra el ganador como entre las filas históricas del perdedor. Para
valores inválidos se conserva la igualdad literal anterior. La edición que
habría que eliminar se comprueba contra `passes.edition_id` antes de cualquier
escritura; si está referenciada, se aborta y se conservan ambas obras. Este
cambio redefine la función en dev/prod; no ejecuta fusiones de datos productivos.

**Invariante que la función mantiene:** un libro con ediciones tiene exactamente una primaria.
Si el ganador no tenía ediciones y el perdedor sí, al moverlas quedaría `ediciones=N
primarias=0` (`ensure_primary_book_edition` es BEFORE INSERT y no lo arregla en un UPDATE), así
que la función promociona una con el mismo criterio que
`promote_primary_edition_after_delete`: `published_year desc nulls last, created_at desc`.

> **Aviso para la fase C (Task 16), que elimina `book_editions.is_primary`.** Las ramas que
> tocan `is_primary` van condicionadas y por `execute` dinámico, pero eso **solo protege a esta
> función**. Borrar únicamente la columna rompe la base: `ensure_primary_book_edition` (BEFORE
> INSERT) revienta en **cualquier `INSERT` de edición**, y `promote_primary_edition_after_delete`
> (AFTER DELETE) revienta con `record "old" has no field "is_primary"`. Hay que borrar también
> esos triggers. Issue [#877](https://github.com/borjar20/Biblioshare/issues/877).


## 3. El pase: el hub del estado

**`passes` es la tabla central del usuario.** Una fila por *pase* — una lectura o visionado
concreto de un ítem. Releer un libro es un pase nuevo, no una edición del anterior.

Columnas que importan: `user_id`, `item_type`/`item_id`, `status` (`media_status`:
`planned|in_progress|completed|dropped`), `is_active`, `position` (jsonb), `rating`,
`review`, `review_is_spoiler`, `is_public`, `planned_on`/`started_on`/`finished_on`, `edition_id`,
`dropped_reason`/`dropped_reason_note`, y `pinned_order` (las de cola se borraron, ver
«`queues` ya no existe»).

- **Fechas hito**: `planned_on` (entró en la pila), `started_on` (se empezó a leer/ver) y
  `finished_on` (se terminó). Las fija `planTransition` (`src/lib/passes/transitions.ts`) en
  cada cambio de estado. ⚠️ `planned_on` es **forward-only** (issue #361): el historial
  importado nace como pases cerrados que nunca pasaron por `planned`, así que ahí es `NULL`.
  Por eso «la pila» ordena por `created_at` (proxy con datos para todos) y no por `planned_on`.

- **Pase abierto = estado `planned` o `in_progress`**, no ausencia de fecha.
  El delta local `20260908103210_letterboxd_unknown_dates.sql` cambia
  `passes_status_dates` para admitir un visionado completado cuya fecha se desconoce:

  ```sql
  CHECK (
    (status in ('planned','in_progress') and finished_on is null)
    or status = 'completed'
    or (status = 'dropped' and finished_on is not null)
  )
  ```

  Los completados sin fecha cuentan en totales y conservan nota y reseña, pero no entran
  en días, meses o años. Se ordenan después de los visionados fechados; dos visionados
  del mismo día se desempatan por registro administrativo y, finalmente, por id.
  `created_at` del ZIP es la fecha administrativa, nunca una fecha de visionado inventada.
  El CSV anterior mantiene su comportamiento de compatibilidad. **Estado remoto anterior:**
  dev/prod tenían la equivalencia fecha no nula ↔ cerrado verificada el 2026-08-20;
  este cambio requiere aplicar primero las nuevas migraciones en dev.

- ⚠️ **Y si están las dos fechas, van en orden**: constraint `passes_started_before_finished`
  (`20260873_passes_started_before_finished.sql`, #729).

  ```sql
  CHECK (started_on is null or finished_on is null or finished_on >= started_on)
  ```

  Este NO entró con el anterior a propósito: **167 de los 407 pases de prod (41 %) lo
  violaban** — empezados después de terminarse. La medida que desbloqueó la decisión fue esta:
  **los 167, sin excepción, tenían `started_on` EXACTAMENTE igual a `created_at::date`**. Esa
  fecha no era «cuándo se empezó a leer» sino el día del alta (casi siempre una importación),
  así que ponerla a NULL no pierde nada: sigue en `created_at`. La migración los limpia así y
  luego pone el CHECK.

  La puerta que los producía era `savePassFields` (`src/lib/passes/actions.ts`): cerrar hoy una
  obra leída hace años. Ahora esa acción pone `started_on` a NULL **en vez de rechazar** —
  cerrar con una fecha anterior al alta es un camino legítimo, no un error del usuario, y
  `started_on` no lo escribe nadie a mano: lo pone la máquina (`apply-transition`) o el
  importador.

  Lo que cambia de lo que se ve, tras limpiar: `get-records.ts:73` («libro más rápido») ya
  hacía `started_on ?? created_at.slice(0,10)`, así que calcula lo mismo; y el feed deja de
  anunciar lecturas de «1 día» que en realidad eran de años (con las fechas invertidas, su
  `Math.max(1, negativo)` daba 1).

  **Lo que el CHECK NO cubre:** el orden de las fechas. Prod tiene 167 de 407 pases (41 %) con
  `started_on` POSTERIOR a `finished_on` —importaciones: inicio = día del import, fin = fecha
  real de lectura—, así que `finished_on >= started_on` exige limpiar datos primero (issue
  #729). `savePassFields` sigue pudiendo escribir `finished_on` sin mirar el estado; hoy lo
  frena el CHECK, con un error genérico (#719).

- **`is_active`** distingue el pase en curso de los cerrados. Solo uno activo por ítem.
- **`dropped_reason`/`dropped_reason_note`** (migración `20260858_pass_dropped_reason.sql`,
  **aplicada y verificada en DEV y en PROD el 2026-08-14** contra
  `information_schema.columns`/`column_privileges` de los dos entornos (en
  prod: `authenticated` solo `UPDATE` en ambas columnas, sin `SELECT`, sin
  `anon` — idéntico a dev): motivo de abandono,
  enum cerrado (`no_enganchado|aburrido|no_es_momento|no_esperado|otro`) +
  nota libre solo con `otro`. **Siempre privado**, con independencia de
  `is_public` — sin `grant select` en `passes` (la RLS de SELECT de la tabla
  es de visibilidad de PERFIL, `can_view_profile`, no de dueño; un grant ahí
  se filtraría a cualquiera que vea el perfil). Se lee solo por
  `pass_reviews`, enmascarado por `d.user_id = auth.uid()` dentro de la
  vista. Solo `grant update`, necesario para `closePass`/`updatePass`. Sin
  backfill: pases `dropped` previos quedan con motivo `NULL`.
- ⚠️ **La vista `public.pass_reviews` es de SOLO LECTURA y su semántica de definer es
  INTENCIONADA** (verificado en DEV y en PROD el 2026-08-19; P0 #690). Es la única vía de
  lectura de `review`/`dropped_reason`/`dropped_reason_note`, columnas que `passes` no
  concede a nadie por `SELECT`; por eso **no puede llevar `security_invoker`** — con él la
  vista leería `passes` con los privilegios del que consulta y revienta con «permission
  denied for table passes» (comprobado), y hacerla funcionar exigiría exponer `review` por
  REST, justo lo que enmascara. Su barrera es no tener permisos de escritura: mientras los
  tuvo (los que Supabase concede POR DEFECTO a toda relación nueva, #691) cualquiera podía
  reescribir la reseña de otro con un `UPDATE` sobre la vista, saltándose la RLS de `passes`.
  Revocados el 2026-08-14 (`20260862`, rescatada al repo el 2026-08-19: aplicada en las dos
  bases **sin fichero**). **Toda migración que recree esta vista debe volver a revocar**
  `insert/update/delete` a `anon` y `authenticated` — un `drop view`+`create view` restaura
  los grants por defecto, y ya se ha recreado seis veces. Superficie 7 de `DRIFT-CHECK.md`.
- **El pase es dueño de la nota y la reseña**, no la entrada de biblioteca: cada relectura
  puede tener su propia valoración.
- **`position` es jsonb** porque es lo único que varía por tipo: `{"page": 42}` en libros,
  `{"season": 2, "episode": 5}` en series. **No se valida en BD** — es el trade-off aceptado
  a cambio de no replicar la vertical entera por cada tipo nuevo.
- ⚠️ **`rereadCount` NO es el ordinal del pase**: cuenta los pases CERRADOS. El actual es
  +1. La primera lectura siempre sale bien, así que el fallo pasa desapercibido hasta que
  alguien relee.
- ⚠️ **La referencia al ítem es POLIMÓRFICA (`item_type` + `item_id`) y por eso NO hay FK.**
  Borrar una obra del catálogo dejaba pases colgando en silencio (issue #272: 4 filas en dev;
  prod estaba limpio). Como el síntoma no se parece a la causa —`getSorteoPool` descarta los
  pases sin obra en catálogo, así que el pool salía vacío y el e2e moría con un timeout que
  no mencionaba ni el sorteo ni los pendientes—, desde el **2026-08-04** lo cierra en la BD
  el trigger `private.forbid_delete_with_passes` (`20260821_catalog_delete_guard_passes.sql`,
  aplicado en **dev y prod**), `BEFORE DELETE` sobre `books`, `movies` y `series`: **rechaza
  el borrado** (`catalog_item_has_passes`, `23503`) si quedan pases apuntando a la obra.
  No cascadea a propósito — un pase guarda nota y reseña del usuario, ver `decisiones.md`.
  Desde el delta #708 esa misma política vive en `private.protect_catalog_references`
  y devuelve `catalog_item_has_references`, conservando SQLSTATE 23503.
  La trampa al depurar: `count(*) from passes where is_active and status='planned'` cuenta
  los huérfanos, así que parece que el usuario SÍ tiene pendientes; la cuenta que importa es
  la de pendientes **con obra en catálogo**.

Cuelgan del pase:

- **`progress_sessions`** — sesiones de lectura/visionado. `position` es el punto
  ALCANZADO. `started_at` (añadido en plan 05) permite saber la franja horaria real;
  `created_at` es cuándo se registró, que no es lo mismo. `note` (texto, legacy, tope
  2000 caracteres) ya no se escribe desde 2026-07-29 — las notas de sesión viven en
  `notes` (varias por sesión, enlazadas por `session_id`, ver abajo); la columna se
  queda con las filas históricas, sin migrar.
- **`episode_watches`** — un episodio visto. **La existencia de la fila = visto**;
  `rating`/`review` son opcionales (y `review_is_spoiler`, delta 2026-09-25). **Desde la fase 4 de series (2026-09-23) es la ÚNICA unidad
  de actividad de una serie**: las series ya no crean `progress_sessions` (la hoja `/sesion` de
  serie marca episodios, de varias temporadas, con su fecha). `watched_on` es la fecha **local**
  del visionado que manda el cliente (`parseWatchedOn`); el `default current_date` (UTC) solo
  queda para llamadas sin fecha. Racha, calendarios anual/mensual, semana y «Cuándo lees»
  suman «días de serie» (episodios de una serie con el mismo `watched_on`, `getSeriesDays`) y
  excluyen las 11 sesiones de serie antiguas (se conservan como historia) para no contar dos
  veces. Un «día de serie» es también la unidad del post `watched` del feed: uno por serie y
  día, `source_kind = 'episode_watch'` del primer episodio, con `autopost_watched`.
- **`notes`** — notas y citas de «Memorizar». **Varias por sesión** (no hay tope):
  `SessionNotebook` (hoja de sesión) las guarda una a una según se escriben —
  `session_id` queda `null` hasta que se guarda la sesión, momento en que `addSession`
  las enlaza por id. Desde #717, ese mismo enlace **repunta también su `pass_id`** al pase
  que queda vivo: si el estado elegido en la hoja archivó el pase y creó otro, la nota se
  quedaría colgando del archivado mientras su sesión cuelga del nuevo. Además de `pass_id`/`session_id` (ambas opcionales), `item_type`/
  `item_id`, `kind` (`note|quote`, con `CHECK`) y `body`: desde
  `20260721_notes_social_columns.sql` suma `meta jsonb not null default '{}'::jsonb`
  (metadata libre por tipo de nota), `is_spoiler boolean not null default false`,
  `is_public boolean not null default false` y `parent_note_id uuid null references
  notes(id) on delete set null` (cita → nota hija; borrar la cita padre no arrastra la
  hija). Índices: `idx_notes_user` (`user_id, created_at desc`, preexistente),
  `idx_notes_item` (`user_id, item_type, item_id`, para la lista de la ficha) e
  `idx_notes_parent` (parcial, `where parent_note_id is not null`). **RLS: dueño (4
  políticas) + lectura pública desde el 2026-07-30** — política aditiva `"public
  notes select"` (`is_public = true and public.can_view_profile(user_id)`, migración
  `20260814_notes_public_select.sql`; el merge de `feat/feed-tarjetas-por-tipo` fue el
  2026-07-30 — desplegado; **prod por reverificar (2026-08-19)**): un visitante que puede ver el perfil del autor lee
  sus notas PÚBLICAS; la nota privada sigue oculta a todos menos su dueño. El feed de
  tarjetas por tipo (`getFeed`, tarjeta de avance/`progressed`) se apoya en esta
  política para servir `notes.body` (spoiler-aware) junto a `progress_sessions.position`
  (la página) y un `percent` derivado (`position / books.total_pages`) — el `note` legacy
  de `progress_sessions` (ver arriba) **nunca** se sirve, solo `notes.body` pública. Ver
  `decisiones.md`.

**Las series no tienen `progress_sessions`**: se miden en episodios. Cualquier orden por
"última sesión" las manda al final si no se contempla.

### RPC `get_widget_snapshot()` — lectura para widgets nativos (dev + prod, 2026-08-06)

Arquitectura híbrida Fase 2 (`20260806_get_widget_snapshot.sql`, epic #497): el widget
Android la llama DIRECTAMENTE por PostgREST con su sesión nativa (Fase 1) y recibe el mismo
JSON v2 que antes construía el TS y empujaba el WebView (`build-widget-snapshot.ts`) — cambia
el transporte, no el contrato. `SECURITY INVOKER` (RLS del que llama; no puede ver a otro),
`STABLE`, sin argumentos (usa `auth.uid()`), `EXECUTE` a `authenticated`. Es un **port fiel**
de `getTodayFocus` + `hydrateItems` + `getProgress` + `getWeeklyActivity` + `getStreaks`; no
cambia el esquema (solo lee). Dos trampas que el port respeta: (1) tres definiciones distintas
de "actividad" —racha/semana por pase = sesiones ∪ episodios; racha global = sesiones ∪
finales de pase; minutos de hoy = solo `duration_minutes` de libros—; (2) "hoy" en
**`Europe/Madrid`** (convención de `club_rounds`), no UTC. **En prod desde 2026-08-06**
(verificada bajo rol `authenticated` con RLS: JSON v2 correcto para un usuario real de 2 pases
en curso). **Fix 2026-08-06 (`20260806_widget_snapshot_edition_pages.sql`, dev+prod):** el total de
páginas del libro sale de la EDICIÓN del pase (`book_editions`) y no de `books.total_pages`, que
casi siempre es null (la búsqueda ya no lo escribe); antes salía «Sin progreso».
**Precedencia a dos peldaños 2026-08-27 (`20260892_widget_snapshot_two_level.sql`, Task 12 — DEV + PROD, reverificado el 2026-09-06):** el `LATERAL` de `cat` ya solo mira `passes.edition_id`
(`be.id = ip.edition_id`, la PK: como mucho una fila, sin desempate) y cae a `books.total_pages`;
mueren el peldaño de la «edición primaria» y el de «cualquier edición con total». Es la misma
regla que `pagesForPass` en el código web (§2). Verificado en dev sobre un usuario sintético en
`begin/rollback`: con edición en el pase da lo mismo que antes (736), sin edición pasa de 684 (la
primaria) a 1200 (la obra). Riesgo vivo: como la web sigue usando el TS, widget
y dashboard podrían divergir cerca de medianoche (el server TS calcula "hoy" en UTC) — ver
`decisiones.md` e issue de reconciliación.

### Importación ZIP de Letterboxd: trabajos y procedencia

Base #1137–#1145 y delta #1151–#1159 aplicados en local, dev y producción (2026-09-08).

- `archive_imports`: dueño, huella SHA-256 del archivo, análisis normalizado, estado
  (`draft`, `running`, `partial`, `done`, `undone`), visibilidad, anuncio opcional y conflictos al deshacer.
  Solo una importación no deshecha por dueño/huella. Un archivo deshecho se puede volver a subir.
- `archive_import_items`: una película del archivo por ordinal; payload, candidato elegido,
  candidatos de búsqueda, causa de error estable, intentos acotados a tres y estado recuperable. Puede contener varios pases.
- `archive_import_sources`: identidad de origen → pase y snapshot importado. Permite reconocer
  reintentos, cambios del archivo y modificaciones locales. Borrar un pase deja su procedencia
  sin referencia; una reimportación no lo recrea silenciosamente. `fill_only` conserva valores
  locales al completar huecos; `association_job` identifica la asociación explícita.
- `archive_import_effects`: primer estado anterior y último estado escrito por trabajo/pase.
  Deshacer compara snapshots y revierte por película las dependencias del pase activo.
  Conserva grupos editados posteriormente, indica conflictos y nunca borra catálogo compartido.
- `archive_import_decisions`: recibos por trabajo, fila, versión comparada y decisión;
  repetir una confirmación devuelve el resultado registrado.
- `private.archive_source_effects`: diario anterior/posterior de asociaciones y políticas
  de procedencia; deshacer las restaura solo cuando no han cambiado después.

Las cinco tablas públicas permiten SELECT solo al dueño mediante RLS; no permiten escrituras directas
a `authenticated` o acceso a `anon`. Las RPC públicas son wrappers invoker de funciones privadas
definer con `search_path=''` y comprobación de dueño. Solo el procesador del servidor puede usar
`service_role` para aplicar/finalizar trabajos confirmados. `archive_create`, `archive_confirm`,
`archive_resolve` y `archive_undo` exigen sesión de dueño. Las columnas añadidas a jobs heredan
sus grants de tabla; no se añaden grants de lectura directa a `passes.review`.

`archive_review_job` y `archive_review_row` consultan sin modificar catálogo, pases ni asociaciones.
Su versión incluye los datos locales y la procedencia comparada. `archive_decide` exige dueño,
revalida bajo bloqueo y registra el recibo. Asociar, completar huecos, sustituir y crear pases
separados son decisiones distintas; la interfaz anticipa sus efectos antes de confirmar.
`archive_register_movie`, exclusiva del worker, exige una fila confirmada y una identidad TMDB
coherente antes de rellenar metadatos ausentes. La reparación de catálogo no modifica el historial.
`archive_summary` cuenta pases efectivamente representados y fichas incompletas; estas
últimas y las incidencias pendientes impiden presentar como resuelto un trabajo histórico.

La confirmación consume cuota de filas antes de arrancar el worker. El ZIP admite hasta 4 MiB
comprimidos, 20 MiB expandidos, 1.000 entradas, 3.000 películas y 6.000 pases/pendientes.
Se conservan seis trabajos nuevos por hora como máximo por cuenta. El archivo se descomprime
en memoria; no se guarda el ZIP ni se interpreta contenido como instrucciones.

El POST autenticado inicia la ejecución tras comprobar propietario y origen; no delega ese
arranque a `after()`. `private.dispatch_archive_imports` conserva la recuperación por pg_cron
cada minuto, usando los valores ya existentes de Vault `app_base_url` y `cron_secret` y la ruta
`POST /api/cron/archive-imports`. Sin esa configuración ambiental no hay recuperación automática
tras terminar el proceso web; la interfaz conserva el botón para continuar. El worker informa del
avance por lotes; cada lote es acotado y sus efectos son atómicos e idempotentes. Los errores
quedan disponibles para reintento sin bloquear trabajos posteriores. El anuncio opt-in crea un
único post `thought`, no eventos de visionado. Deshacer también lo elimina si no fue editado.

### Importación: `pending_import_rows` + `resolve_pending_import`

Las filas de un CSV importado que el matcher no resuelve solo **no se tiran**: quedan en
`pending_import_rows` (`user_id`, `item_type`, `payload` jsonb — la `ImportRow` serializada,
**con los candidatos persistidos dentro del propio `payload`**, issue #390 —, `status`
(enum `pending_import_status`: `pending|resolved|dismissed`), `resolved_at`/`resolved_by`;
migración `20260710_pending_import_rows.sql`), y el usuario las desempata en
`/importar/pendientes`. RLS: el dueño ve, crea y borra las suyas; un `collaborator`
(`has_min_role`) puede verlas y marcarlas resueltas/descartadas (cola de revisión).
La RPC **`resolve_pending_import(p_pending_id, p_catalog_item_id)`** es `SECURITY DEFINER`
a propósito: al resolver, crea la entrada y los pases **para el DUEÑO de la fila**, no para
el revisor — un INSERT con `user_id` ajeno que la RLS de dueño no permitiría.

✅ **El hueco de fechas que compartía con el importador está cerrado** (#714, migración
`20260868_passes_state_dates_invariant.sql`, **aplicada y verificada en DEV y en PROD el
2026-08-20** contra `pg_proc.proconfig` y `pg_constraint`): cuando el CSV no trae fecha y el estado es `completed`/`dropped`, cierra con
`current_date` en vez de dejar `finished_on` a NULL — mismo criterio que `commit-row.ts`. De
paso pasó a `search_path = public, pg_temp`.

## 4. Organización del usuario

| Tabla | Qué |
|---|---|
| `collections` | Colecciones (v2): nombre, descripción, `visibility`, orden, `is_sorteable` |
| `collection_items` | Ítems de una colección, polimórfico + `position` |
| `challenges` | Retos con ventana y criterio. **Absorbió las metas anuales** (las 3 columnas `annual_goal_*` de `profiles` se migraron aquí y se eliminaron) |

`profiles.daily_goal_minutes` **no** se fusionó: no es un reto, es el objetivo diario.

### `queues` ya no existe (dev 2026-07-20 · prod 2026-07-21)

La tabla `queues`, las columnas `queue_id`/`queue_order` (de **`passes` y `library_entries`**)
y el RPC `reorder_queue` **se borraron** en `20260720_drop_queues.sql`. Al integrar
Colección v2, la pestaña «Colas» dejó de pintarse y quedó inalcanzable: ningún enlace
llevaba a `?tab=colas`. Lo único que seguía aportando —acotar el sorteo a un subconjunto
propio— lo hacen ahora las **colecciones marcadas `is_sorteable`**.

**Aplicada en los dos entornos.** Dev el 2026-07-20; **prod el 2026-07-21** (issue #122),
una vez confirmado que el despliegue de producción (`b491279`) ya no contenía ninguna
referencia a colas y que las 3 colas que quedaban estaban **vacías** (0 pases y 0 entradas
con `queue_id`). Con esto dev y prod vuelven a tener el mismo esquema.

⚠️ **Orden de despliegue, no negociable — la razón por la que estuvo un día a medias:** el
`DROP` va **después** de desplegar el código que deja de leer `queues`. Mientras las tres
fichas llamaban a `getQueues()` en cada carga, borrar la tabla en producción habría roto
`/libro`, `/pelicula` y `/serie` enteras. Por eso se aplicó primero solo en dev y se esperó
al despliegue. **El patrón se generaliza a cualquier `DROP`: código primero, esquema
después** — y anotar el pendiente como issue para que no se quede a medias (`AGENTS.md`).

**`collections.is_sorteable`** (`boolean not null default false`, migración
`20260720_collections_sorteable.sql`) marca qué colecciones se ofrecen en el filtro del
sorteo (§7.28). Es opt-in porque el usuario tiene ~19 colecciones y ofrecerlas todas hacía
el filtro inservible. El pool del sorteo es entonces **colección ∩ pases `planned` activos**.

**`profiles.hide_dropped`** (`boolean not null default false`, migración
`20260876_profiles_hide_dropped.sql`, **aplicada y verificada en DEV y en PROD el
2026-08-24** contra `information_schema.columns`) oculta de las rejillas propias —y del
perfil público del dueño— las obras cuyo pase activo está en `dropped`. Mismo patrón que
`profiles.show_optional_readings` (§7.10): preferencia global del usuario, NOT NULL con
default explícito que conserva el comportamiento de hoy. **No** afecta a `/estadisticas`
ni al export CSV: es un filtro opt-in por sitio de llamada, no un cambio en
`getLibraryItems` (que usan también el export, el selector de obras de clubes y los
buscadores de añadir a colección), sino en un envoltorio aparte, `getLibraryView`, que
usan solo las vistas propias (ver `decisiones.md`, 2026-08-24). Sin `grant` propio a
propósito: `profiles` tiene grant de TABLA, no por columna (§DRIFT-CHECK.md, superficie 6).

## 5. Social

**Beta privada · 2026-12-15.** Migraciones 20261214183000_account_privacy.sql,
20261215100000_strip_beta_metadata.sql, 20261215120000_blocked_identity.sql,
20261215121000_beta_profile_session.sql y 20270102190000_export_experience_journals.sql
aplicadas en dev, pendientes en producción. private.account_privacy
tiene PK user_id con cascada de Auth, terms_version, accepted_at y erasure_requested_at.
Las cuentas anteriores conservan acceso sin invitación ni aceptación ficticia. La tabla
private.beta_invitations guarda email_hash, code_hash y expires_at. Las dos tablas tienen RLS
sin acceso directo de los clientes. manage_beta_invitation permite a administración y
service_role generar o revocar. check_beta_signup comprueba el código antes de consultar
el alias. El trigger require_beta_invitation valida mayoría de edad declarada y versión,
consume la invitación antes del INSERT de Auth y elimina el código y la declaración de
los metadatos. strip_beta_metadata vuelve a retirar invitation, adult y terms_version
cuando Auth actualiza el usuario o inserta o actualiza su identidad de correo.
capture_declaration conserva solo versión y fecha. No hay franjas de edad.

my_privacy_status distingue active y erasure. request_my_erasure registra la
petición, pone el perfil en privado y corta autopublicación y suscripciones push. pending_erasures
devuelve UUID y fecha solo a administración. export_my_data recoge datos propios mediante
lista de campos (private.export_account_data) y añade el diario personal de Experiencias
(private.experience_journals). Estas RPC de cliente no reciben un identificador de cuenta como parámetro.
La RPC administrativa erasure_preflight(uuid), exclusiva de service_role, consulta la fecha
y los impedimentos por privilegios, clubes y archivos sin exponer direcciones ni contenido.

Tras activar la migración, profiles.is_public empieza en false y se reinician visibilidad
y autopublicación existentes. Las cuentas activas pueden volver a habilitarlas.
profile_identities requiere sesión. private.visible_identity impide consultar la ficha de
quien te bloqueó. Quien inició el bloqueo unilateral puede localizar la ficha para retirarlo.
can_view_profile exige sesión incluso para perfiles públicos y para las funciones que lo
consultan al autorizar fotos y experiencias. Se limita la lectura anónima de tablas sociales.
community_rating_counts devuelve los recuentos de la última valoración completada por
persona y obra para perfiles públicos, sin enviar los pases a la caché anónima. Las políticas restrictivas cubren nuevas
altas de seguimiento, posts, comentarios, notas al margen, reacciones, publicaciones de club y
suscripciones push. No sustituyen la comprobación de audiencia al leer.

`profiles` (username único, `is_public`, `role`, más las dos del onboarding: **`interests`**
`item_type[]` —los tipos que declaró en el paso 1; null = sin responder, y entonces el flujo
asume los tres— y **`onboarded_at`**, que **ES el gate** de `/onboarding`: con valor, el
asistente no se vuelve a mostrar. Ojo, «tener perfil» y «estar onboardeado» son cosas distintas
desde julio de 2026, y confundirlas ya rompió el asistente una vez), `follows` (con `follow_status`
`pending|accepted` — a perfil público es aceptado directo), `reactions` y `comments`
(polimórficos vía `target_kind` **hasta la fase 1 social; desde el 2026-08-02, en dev y en prod,
apuntan ya solo a `interaction_targets` — ver más abajo**), `notifications`, `push_subscriptions`.

> **Delta del 2026-08-19 (`profiles.role` blindado en las DOS operaciones, P0 #689).**
> `role` lo guardan ahora **dos triggers hermanos**, uno por operación, ambos SECURITY
> DEFINER con `search_path` con `pg_temp` y con la misma semántica (`auth.uid() is null` =
> service-role/seed/migración, se permite; con sesión, solo un admin):
> `enforce_role_change_admin_only` (BEFORE **UPDATE**, ya existía) y
> **`enforce_role_insert_user_only`** (BEFORE **INSERT**, migración
> `20260863_profiles_role_insert_trigger.sql`). **Aplicada y verificada en DEV y en PROD el
> 2026-08-19** (`pg_trigger`, más prueba transaccional revertida en los dos entornos: el alta
> con `role='admin'` da `P0001`, el alta normal sigue dando `rol=user`).
> Faltaba el de INSERT y eso era una escalada `user→admin` real: entre el signup y el
> onboarding la cuenta no tiene perfil y podía crearse el suyo con `role='admin'` de un
> `INSERT`. La policy `profiles insert own` ya exige `role='user'` desde el 2026-08-14
> (`20260861`, rescatada al repo el 2026-08-19: estaba aplicada en las dos bases **sin
> fichero**), pero eso dejaba el P0 colgando de una frase de una policy.
> **No se usan grants por columna en `profiles`**: tiene grants de TABLA, y en PostgreSQL
> revocar una columna no revoca el privilegio de tabla que la cubre — `revoke insert (role)`
> aquí es un no-op silencioso (contrasta con el patrón fino de `passes`, §6 de DRIFT-CHECK).

`target_kind` conserva el valor histórico **`diary_entry`** aunque la tabla se llame
`passes`: renombrar un valor de enum en uso habría requerido migrar datos por una etiqueta.

> **Delta del 2026-08-04 (avisos por persona): `follows.notify_events` añadida y verificada
> en DEV Y EN PROD** el 2026-08-04 (`information_schema.columns`: `text[]`, `not null`, default `'{}'::text[]`).
> Migración `20260804000000_follow_notify_events.sql`. Categorías de
> aviso (`finished|session|episode|added`) que el **follower** activó sobre el followee — campana
> apagada = array vacío. **La escribe service-role, no el follower**: la RLS de `follows` solo
> concede UPDATE al followee (evita el auto-accept en perfiles privados si se le abriera al
> follower), así que el interruptor pasa por una server action con service-role
> (`setFollowNotify`) en vez de un UPDATE directo del cliente. Sin tabla nueva. Ver
> `decisiones.md` (2026-08-04).
> **SUPERSEDIDO por el delta del 2026-08-13 (§5.3)**: el dominio pasa de
> `finished|session|episode|added` a `milestone|progress|thought`, y el aviso ya no lo dispara el
> hecho (sesión/pase/episodio) sino `createPost`. El `comment on column` de abajo es el vigente.

> **Delta del 2026-08-05 (notificaciones push unificadas Web+Android): aplicado en DEV;
> el merge fue el 2026-08-05 — desplegado; prod por reverificar (2026-08-19).**
> Migraciones `20260828_push_devices.sql`,
> `20260829_notification_preferences.sql`, `20260830_notifications_dedupe_key.sql`.
> - **`push_devices`** (NUEVA): dispositivos push unificados. Enum `push_platform`
>   (`web_push|fcm_android|apns_ios`). `web_push` usa `endpoint`+`p256dh`+`auth` (VAPID);
>   nativo usa `token`. CHECK `push_devices_credentials_shape` impide mezclar los dos mundos.
>   Salud por dispositivo (`enabled`, `last_success_at`, `last_error`, `last_error_at`,
>   `failure_count`) para apagar tokens muertos sin borrarlos. RLS self-only; el dispatcher
>   lee/escribe salud con service_role. **Sustituye a `push_subscriptions`** (que sigue en
>   pie, con sus filas COPIADAS a `push_devices`; su retirada es un issue aparte tras
>   verificar en prod).
> - **`notification_preferences`** (NUEVA): una fila por usuario, opt-out (sin fila = todo
>   activo). Canales `web_push_enabled`/`android_push_enabled` × categorías
>   `category_social|clubs|progress|system`. El dispatcher las cruza. RLS self-only.
> - **`notifications.dedupe_key`** (COLUMNA NUEVA, nullable): idempotencia opcional; índice
>   único parcial `where dedupe_key is not null`. Hoy la usan las reacciones. **Grants por
>   columna añadidos** (DRIFT-CHECK superficie 6, #375): `dedupe_key` concedida con el mismo
>   patrón que las demás columnas de `notifications`. Ver `decisiones.md` (2026-08-05) y
>   `docs/push-notifications-android.md`.

> **Delta del 2026-08-25 (notificaciones con contexto): aplicado y verificado SOLO EN DEV —
> prod espera autorización humana explícita.** Migración `20260877_notifications_context.sql`.
> - **`notifications.context`** (COLUMNA NUEVA, `jsonb`, nullable) — **foto de lo ocurrido** al
>   notificar, para que la copia diga qué pasó y no solo de qué tipo es:
>   `{ emoji, subject, excerpt, spoiler }`, todos opcionales. Lo escribe `notify()` desde lo que
>   cada punto de llamada ya tiene a mano; nadie añade una consulta para rellenarlo
>   (`src/lib/social/notification-context.ts`).
>   - **El extracto de un comentario spoiler NO se guarda**: se marca `spoiler: true` y el
>     texto no llega a la base de datos, así que no puede escaparse luego por el push ni por un
>     lector nuevo.
>   - **Sin backfill**: las filas anteriores a 2026-08-25 lo tienen a `null` y caen a la copia
>     genérica.
>   - **No se actualiza** si editan el comentario o corrigen el título: es un aviso histórico.
>   - ⚠️ Esta tabla tiene **grants por columna**. Al añadir cualquier columna hay que conceder
>     `select`/`update` a `anon` y `authenticated`, e `insert`/`select`/`update`/`references` a
>     `postgres` y `service_role`. Sin eso se rompe la escritura ENTERA de la tabla — ninguna
>     notificación se emite (issue #375). **Verificado con la superficie 6 de DRIFT-CHECK contra
>     dev el 2026-08-25**: `notifications` sale con `11 | 0 | 11` (antes `9 | 0 | 9`) — las 2
>     columnas nuevas de este delta y del anterior (`dedupe_key`) suben `cols` y `con_update` a
>     la par, sin abrir hueco.
> - **`interaction_targets` no guarda ningún título**: por eso las notificaciones de reacción y
>   comentario dicen «tu reseña» y no «tu reseña de *Dune*» — `subject` solo lo rellena
>   `createPost` (avisos `followed_*`), que sí tiene el título a mano. Queda como issue #797.
> - **Al añadir la columna hubo que regenerar `src/lib/supabase/database.types.ts`**: sin ese
>   paso, `tsc` no compila los `select`/`insert` que referencian `context`. No estaba en el plan
>   original — issue de proceso #798, para que el guion de toda tarea que añade una columna lo
>   incluya.

**Ampliado con `pass` y `progress_session`** (migraciones `20260812_feed_targets_enum.sql` y
`20260813_feed_targets_can_view.sql`, aplicadas y verificadas en dev y en prod el 2026-07-29):
el feed de Inicio agrupa los eventos `added`/`progressed` solo para PINTARLOS (por actor y por
actor+obra respectivamente, con la ventana temporal exacta en `decisiones.md` — ha cambiado ya
más de una vez, no la repitas aquí), pero cada reacción/comentario sigue
apuntando a la fila real — `passes` o `progress_sessions` — nunca a un id sintético del grupo;
de ahí que hicieran falta valores de enum nuevos en vez de reutilizar el `diary_entry` legado.
`can_view_target()` gana dos ramas con el mismo patrón que las demás: `pass` resuelve vía
`exists(select 1 from passes p where p.id = target_id and can_view_profile(p.user_id))`, y
`progress_session` vía `progress_sessions s`/`s.user_id`. Con esto, los eventos `added` (pase
nuevo) y `progressed` (sesión de progreso) del feed pasan a ser reaccionables/comentables —
antes no tenían ningún target.

**Social fase 0 (dev y prod, 2026-07-30).** `user_blocks` guarda pares dirigidos
`(blocker_id, blocked_id)`: ambos extremos pueden leer la fila, solo quien bloqueó puede
crearla o retirarla. Crear un bloqueo borra follows y notificaciones entre ambos y el gate
bidireccional se aplica a perfiles, contenido compartido a clubes, follows, comentarios,
reacciones y feed de club. Las RPC públicas `users_are_blocked(other_user_id)` y
`filter_unblocked_user_ids(candidate_ids)` son `SECURITY INVOKER`; la segunda filtra un lote
sin perder el orden de la primera aparición. Retirar el bloqueo no reconstruye follows ni
notificaciones borrados.

> **Grants a `anon` (dev y prod, 2026-08-02, migración `grant_anon_read_block_helpers`).** Con la
> navegación anónima, un visitante sin sesión llega a perfiles públicos y su feed, cuyas políticas
> SELECT `{anon,authenticated}` (passes, progress_sessions, follows) llaman a estos dos helpers.
> Como son `SECURITY INVOKER` y SQL inlinable, `anon` necesita **EXECUTE** sobre ambas funciones y
> **SELECT** sobre `user_blocks` (el privilegio de tabla se comprueba en planificación aunque el
> guard `auth.uid() is null → false/'{}'` impida tocarla en runtime). Sin ello, la lectura anónima
> lanzaba `permission denied` y devolvía 500. `user_blocks` no tiene política RLS para `anon`, así
> que el grant solo satisface el chequeo de privilegio: un anónimo nunca ve una fila.

Las notificaciones sociales se escriben desde servidor con `service_role`; el cliente ya no
puede hacer INSERT directo (`anon` y `authenticated` sin privilegio, y 0 políticas INSERT).
La migración de compatibilidad mantiene el orden de despliegue seguro hasta que
`20260730194407_social_phase0_close_notification_inserts.sql` cierra definitivamente la puerta.

`content_reports` conserva evidencia de moderación: reporter, usuario responsable derivado,
target polimórfico, razón, detalle, snapshot, estado y revisión. El cliente no decide ni
`reported_user_id` ni `snapshot`: un trigger los deriva del target real antes del INSERT.
Solo el reporter ve su reporte; admins globales y moderadores/owners del club del target
pueden verlo y resolverlo. Ser autor del target, por sí solo, no revela el reporte.
`report_comment(comment_id, reason, details)` es el punto de escritura para comentarios y
`moderatable_target_ids(target_kind, ids[])` permite resolver capacidades por lote. Al borrar
un target, los comentarios/reacciones/notificaciones asociados se eliminan, pero los reportes
se preservan como auditoría y pasan a `actioned` con `target_deleted_at`.

### Registro canónico `interaction_targets` (Social fase 1, contrato cerrado, dev y prod, 2026-08-02)

> **Estado: expand/migrate/contract COMPLETO en dev y en PRODUCCIÓN.** Las ocho migraciones están
> aplicadas en los dos entornos —dev (`tyvzpuhxfwxrnkcpzxyg`) el 2026-08-01, prod
> (`vmutcradmodhiltuohys`) el 2026-08-02— y todo lo que sigue está verificado contra objetos
> reales (`pg_class`, `pg_proc`, `pg_constraint`, `information_schema.columns`), nunca contra
> `list_migrations`. El despliegue a prod fue en el orden expansiva → backfill → bundle → contrato,
> con el merge del bundle canónico en medio; el anexo correspondiente ya está en
> `schema-baseline.sql` («ANEXO 2026-08-02»).

`interaction_targets` desacopla las interacciones de siete tablas fuente y materializa ocho tipos.
Su contrato vivo es:

| Columna | Contrato |
|---|---|
| `id` | `uuid primary key default gen_random_uuid()` |
| `kind`, `source_id` | `target_kind` + `uuid`, ambos `not null`, con `unique(kind, source_id)` |
| `owner_id` | `uuid not null references auth.users(id) on delete cascade`; índice `interaction_targets_owner_id_idx` |
| `audience_kind`, `audience_id` | `interaction_audience_kind` + `uuid`, ambos `not null`; `audience_id` es polimórfico y no tiene FK |
| `href` | `text not null`, siempre ruta interna (`href like '/%'`) |
| capacidades | `commentable`/`reactable` `not null`; cada booleano equivale exactamente a que su tipo de aviso no sea `null` |
| avisos | `comment_notification_type` y `reaction_notification_type`, ambos `notification_type` nullable |

La matriz materializada por triggers es `diary_entry`, `episode_watch`, `club_post`, `comment`,
`pass`, `progress_session`, `club_activity` y `activity_checkpoint`; `passes` emite dos targets
distintos (`diary_entry` y `pass`). Un comentario hereda audiencia y `href` del padre. En un
`activity_checkpoint`, el owner es **quien creó el checkpoint**
(`club_activity_checkpoints.created_by`), no quien creó la actividad; la migración correctiva del
2026-08-01 también repara con ese valor los targets existentes.

RLS está activa. `anon` y `authenticated` tienen exclusivamente `SELECT`; no hay concesión de
escritura de cliente. La policy de lectura delega en `can_view_interaction_target(id)`, que resuelve
dinámicamente `profile`, `club_member`, `activity_participant` o `checkpoint_reached` y aplica el
bloqueo bidireccional contra `owner_id`. Las policies de `comments` y `reactions` delegan en ese
mismo helper y exigen además `commentable`/`reactable`.

> **Corrección `20260802013421_social_interaction_targets_checkpoint_audience_fix.sql` (dev y prod, 2026-08-02).**
> La rama `checkpoint_reached` resolvía sobre `source_id` en vez de sobre `audience_id`, el único
> `case` que no leía la audiencia. Los dos valores solo coinciden en el target **propio** del
> checkpoint: un comentario hereda `audience_id` del padre pero su `source_id` es el del propio
> comentario, así que la comprobación recaía sobre un UUID de comentario y devolvía siempre falso.
> Efecto: el comentario se veía pero su target no, que es justo el estado que los loaders tratan
> como corrupción — un solo comentario en el chat de un checkpoint dejaba la página de la actividad
> en error 500 de forma permanente para todos los participantes. La rama además comprobaba solo la
> fila de lectura, sin exigir participación: salir de la actividad o ser expulsado del club no borra
> `club_activity_checkpoint_reads`, así que un ex-miembro conservaba acceso de lectura al chat.
> Ahora la rama **delega** en `public.can_view_target('activity_checkpoint', t.audience_id)`, que ya
> exigía las dos condiciones (`is_activity_participant` **y** `has_reached_checkpoint`); delegar
> evita que las dos definiciones de «puedo ver este checkpoint» vuelvan a divergir, que es lo que
> produjo el fallo. La matriz SQL cubre ahora la visibilidad del target **heredado** de un comentario
> en las cuatro audiencias, no solo la del target propio del padre.

#### Contrato tras `20260801224621_social_interaction_targets_contract.sql`

Las tres tablas de interacción tienen `interaction_target_id` con FK a `interaction_targets(id) on
delete cascade`, pero **no en las mismas condiciones**:

| Tabla | `interaction_target_id` | Par heredado `(target_type, target_id)` |
|---|---|---|
| `comments` | `not null` | **no existe**: columnas borradas |
| `reactions` | `not null` | **no existe**: columnas borradas |
| `notifications` | nullable | **se conserva**, nullable |

`notifications` mantiene el par a propósito: los avisos de club, invitación y evento nombran fuentes
que **no tienen fila en el registro canónico**, así que no hay id que poner. Conserva también su
trigger resolutor `trg_notifications_resolve_interaction_target` con el reparto de autoridad de
siempre (un INSERT del writer confiable puede traer solo el id canónico; con par legacy manda el
par; en UPDATE el par conserva la autoridad y el id se re-deriva o se limpia, de modo que el cliente
no puede inyectar metadatos canónicos divergentes).

En comentarios y reacciones, en cambio, **el id canónico es la única identidad**:

- **Unicidad de reacción**: `reactions_interaction_target_id_user_id_kind_key
  unique (interaction_target_id, user_id, kind)`, en sustitución de la que iba por el par heredado.
  El índice suelto `reactions_interaction_target_idx` se retira porque el nuevo único ya lo cubre por
  prefijo (un índice duplicado habría levantado el advisor).
  > **Este único es lo que hace correcto el tope de 6 del trigger `reactions_cap_before_insert`**
  > (ver más abajo): el trigger cuenta `count(*)` de filas `(target, user)`, no
  > `count(distinct kind)`. Hoy las dos cuentas coinciden **porque** este único impide que la
  > misma persona repita `kind` sobre el mismo target — si algún día se debilitara este índice
  > (por ejemplo, para permitir reaccionar dos veces con el mismo emoji), el tope se rompería en
  > silencio: seguiría contando filas, no emojis distintos, y dejaría de significar «6 emojis
  > distintos» para significar «6 reacciones». Cualquier cambio a este único tiene que revisar el
  > trigger a la vez.
- **`kind` (`text`, NOT NULL) — el emoji literal** de la reacción (`❤️`, `🔥`, `🐙`). Hasta
  2026-08-24 era una paleta cerrada de cuatro slugs (`like`/`read`/`shock`/`fire`), migrados a
  `❤️`/`📖`/`😱`/`🔥` por `20260876_reactions_emoji_libre.sql` (**aplicada y verificada en dev y
  en prod el 2026-08-25**, contra `pg_constraint`/`pg_trigger` y no contra el ledger). En prod
  las 51 filas existentes se conservaron íntegras y quedaron 21 `❤️`, 13 `🔥`, 13 `😱` y 4 `📖`;
  el dedup no llegó a borrar nada porque no había ninguna fila que ya fuese emoji.
  - CHECK `reactions_kind_emoji`: de **forma**, no lista blanca — 1..16 caracteres, al menos uno
    no ASCII, sin espacios. La lista blanca real es el catálogo
    (`src/lib/social/emoji-catalog.data.ts`), validado en `toggleReaction`.
  - Trigger `reactions_cap_before_insert` → `public.enforce_reaction_cap()`: **máximo 6 emojis
    distintos por persona y target**. `BEFORE INSERT`, así que es grandfathering puro: una fila
    `(target, user)` que ya tuviera más de 6 antes del trigger se queda tal cual, el tope solo
    impide crecer. Rechaza con el mensaje `reaction_cap_reached`.
  - El único `(interaction_target_id, user_id, kind)` de arriba sigue permitiendo varias
    reacciones distintas de la misma persona sobre el mismo target — no se tocó.
- **Fuera la compatibilidad expand/migrate**: se retiran los triggers
  `trg_comments_resolve_interaction_target` y `trg_reactions_resolve_interaction_target` y las
  funciones `private.resolve_comment_interaction_target`,
  `private.resolve_reaction_interaction_target` y `private.resolve_interaction_target`. Ya nadie
  deriva el id canónico de un par que no existe. **`notifications` no pierde el suyo.**
- **Sin respuestas anidadas: de CHECK a TRIGGER.** `comments_no_nesting` desapareció con las
  columnas en las que se apoyaba. El invariante lo sostiene ahora
  `private.enforce_comment_target_commentable()` vía `trg_comments_enforce_commentable`
  (`BEFORE INSERT OR UPDATE OF interaction_target_id ON public.comments`, `FOR EACH ROW`), que
  rechaza todo comentario apuntado a un target con `commentable = false`
  (`target_not_commentable`, `23514` — el mismo `check_violation` que emitía el CHECK) y a un target
  inexistente (`invalid_interaction_target`, `23503`). Es un trigger y **no** una política RLS a
  propósito: así también ata a `service_role`, `postgres`, fixtures e2e y cualquier escritor
  `SECURITY DEFINER`, que una policy de inserción no sujeta. Y generaliza más que el CHECK: cubre
  cualquier target no comentable, no solo los de `kind = 'comment'`. Cubre el UPDATE porque
  reapuntar un comentario ya escrito al target de otro comentario anida exactamente igual que
  insertarlo así. Un `interaction_target_id` nulo lo deja pasar sin tocar, para que el `not null` de
  la columna siga hablando con su propio `23502`. El trigger es `ENABLE ALWAYS` (`tgenabled = 'A'`),
  no el `'O'` por defecto: si no, dejaría de dispararse con `session_replication_role = 'replica'`
  —`pg_restore --disable-triggers`, restauraciones y ramas de Supabase, aplicación de replicación
  lógica—, justo los caminos en los que el CHECK que sustituye **sí** se aplicaba; el invariante
  habría quedado más débil que antes sin que nada lo delatara.
  ⚠️ **Y desde el 2026-08-04 ese mismo trigger PROHÍBE reapuntar un comentario a otro padre**
  (`comment_retarget_forbidden`, `23514` — migración `20260820_comments_forbid_retarget.sql`,
  aplicada en **dev y prod**). Cubrir el UPDATE para impedir el anidamiento dejaba abierto un
  agujero peor: `private.sync_comment_interaction_target` es `AFTER INSERT` y no tiene
  equivalente en UPDATE, así que el reapuntado pasaba el control y dejaba el target del
  comentario con la **audiencia y el `href` del padre anterior** — visibilidad resuelta contra
  un público que ya no le corresponde y deep link a la página equivocada (issue #339). Se
  prohíbe en vez de sincronizar: `addComment` inserta y nunca reapunta, así que el derivado
  no puede quedar obsoleto por construcción. Verificado que ni dev ni prod tenían filas ya
  derivadas. Los UPDATE que no tocan `interaction_target_id` siguen funcionando igual.
- **El flag del que ahora depende el invariante está blindado.** Como el trigger lee
  `interaction_targets.commentable`, un `update … set commentable = true where kind = 'comment'`
  habría reabierto el anidamiento por la puerta de atrás. Lo impide el check
  `interaction_targets_comment_not_commentable` (`kind <> 'comment' or not commentable`), que compone
  con `interaction_targets_commentable_shape` para forzar además
  `comment_notification_type is null` en los targets de comentario — exactamente lo que escribe
  `private.sync_comment_interaction_target`.
- **Cinco funciones `SECURITY DEFINER` reescritas** para resolver el padre de un comentario por el
  registro canónico en vez de por las columnas borradas —plpgsql/SQL no declaran dependencia de
  columna, así que el `drop column` no habría avisado y habrían petado en runtime—:
  `private.cleanup_social_target` (deja de borrar comentarios/reacciones por el par: eso ya lo hace
  la cascada del FK; conserva el snapshot de `content_reports`, el borrado del target canónico y el
  de los avisos legacy), `private.can_moderate_comment` (**está en el camino RLS de `comments`**),
  `private.social_target_club_id`, `private.prepare_content_report` (el snapshot de un reporte de
  comentario sigue guardando `target_type`/`target_id` del padre, leídos ya del registro) y
  `public.can_view_target`. Todas mantienen firma, `security definer`, `search_path` y ACL: no se
  introdujo superficie nueva.

`trg_comments_cleanup_social_target` **se conserva**: no es redundante. `interaction_targets` no
tiene FK a las tablas fuente (`source_id` es polimórfico), así que al borrar un comentario alguien
tiene que borrar su propia fila `kind = 'comment'` — y de ahí, en cascada, sus reacciones.

Los triggers de limpieza de fuente eliminan el target canónico y sus FKs se llevan comentarios,
reacciones y avisos. `content_reports` **no** tiene FK al registro: conserva snapshot y queda
`actioned` con `target_deleted_at`, incluso cuando desaparece el target.

> **Delta del 2026-08-07 (hilos de comentarios, spoiler, fijado y edición — motor tras el «chat»
> de actividad): aplicado y verificado en DEV y en PROD**, migración
> `supabase/migrations/20260838_comments_threads_spoiler_pin_edit.sql`. `comments` gana cuatro
> columnas: `parent_id uuid null references comments(id) on delete cascade` (una respuesta; **cuelga
> del mismo `interaction_target_id` que su raíz** — el post —, nunca del target propio del padre),
> `is_spoiler boolean not null default false`, `pinned boolean not null default false` y
> `edited_at timestamptz null`. Índice `comments_parent_idx (parent_id)` y único parcial
> `comments_one_pinned_per_thread on (interaction_target_id) where pinned` (invariante
> un-fijado-por-hilo).
>
> - **Profundidad libre en datos, aplanada en UI.** El trigger `trg_comments_enforce_parent` →
>   `private.enforce_comment_parent_same_target()` exige que el `parent_id`, si lo hay, exista y
>   comparta `interaction_target_id` con el hijo (si no, `23514`) — pero no limita la profundidad:
>   una respuesta a una respuesta es válida en la base. La pantalla es la que aplana a dos niveles
>   visuales (comentario principal + respuestas), resolviendo la raíz como el ancestro con
>   `parent_id is null`. Decisión de forma en `decisiones.md` (2026-08-07).
> - **RLS**: política nueva `comments update own canonical` (solo el autor, cubre
>   body/spoiler/edición). La política de INSERT `comments insert own canonical` exige ahora además
>   `pinned = false` — nadie puede insertarse ya fijado.
> - **Grants por columna (DRIFT-CHECK superficie 6, #375).** Se revoca primero el UPDATE de tabla
>   completa a `anon`+`authenticated` (los grants por columna no estrechan uno de tabla si no se
>   quita antes) y se concede `grant update (body, is_spoiler, edited_at) to authenticated`. El
>   autor solo puede tocar esas tres columnas por UPDATE directo: `pinned`, `parent_id` y
>   `author_id` **no** son escribibles por `authenticated`.
> - **`pin_comment(p_comment_id uuid, p_pinned boolean)`** (`SECURITY DEFINER`): único camino para
>   fijar/desfijar. Gateada **SOLO al dueño del target** (`interaction_targets.owner_id`), NO a
>   moderador/admin (refinado en `20260839_pin_comment_owner_only.sql`: fijar = curación del dueño;
>   moderar/borrar sí es de admin vía `private.can_moderate_comment`, que aquí ya no se usa). Respeta
>   el un-fijado-por-hilo. `EXECUTE` solo a `authenticated`. `canPin` (capa de datos) = solo
>   `viewerOwnsTarget`.

### 5.1 `posts` — la capa social canónica (dev y **PROD**, 2026-08-09; SUPERSEDE §6.2b `thoughts`)

> Diseño en `docs/superpowers/specs/2026-08-09-posts-capa-social-design.md`. Aplicado y
> **verificado en dev Y EN PRODUCCIÓN el 2026-08-09** contra objetos reales (`to_regclass`,
> `enum_range`, grants por columna DRIFT-CHECK superficie 6 —`posts` 11/8/2, `post_preferences`
> 5/4/3—, `get_advisors(security)` sin hallazgos nuevos). Migraciones `20260843`–`20260847`.
>
> **Orden de despliegue que recibió prod (CORRIGE el orden ingenuo del plan):** el backfill muta
> los targets que el código VIEJO lee, así que **el código va ANTES del backfill**, no después
> (si no, el feed y la ficha de prod se caen en la ventana). Secuencia real: (1) enums `20260843`
> → (2) tabla+trigger+prefs `20260844`/`45` → (3) **merge + deploy del código** (feed lee `posts`)
> → (4) backfill `20260846` (in-place; comentarios/reacciones invariantes 41/33; `posts_sin_target=0`;
> 319 posts) → (5) drop de `thoughts` `20260847` (recrea `social_target_owner_id` sin la rama
> `thought` y hace `drop table`). El código vive en la rama `feat/posts-capa-social` (PR #557 + fixes
> #559/#560). Interacciones huérfanas del backfill (10, sobre `pass`/`progress_session` sin nota) →
> issue #558.
>
> **Delta del 2026-08-10 (posts Spec 2b — superficies de lectura + deep-link, SOLO EN DEV; prod
> pendiente):** dos cambios de esquema, verificados en dev contra objetos reales:
> `20260848_comment_target_anchor.sql` reescribe `private.sync_comment_interaction_target` para que
> el target `kind='comment'` lleve **`#c-<id>` en su href** (heredando la ruta del padre) + backfill
> de los existentes — así una notificación que apunte al target del comentario (una RESPUESTA a tu
> comentario, o un like) deep-linka al subhilo `/post/[id]#c-<cid>` (`listNotifications`/push leen el
> href tal cual). `20260849_notifications_dedupe_unique_index.sql` sustituye el índice único PARCIAL
> `idx_notifications_dedupe_key` (`WHERE dedupe_key IS NOT NULL`) por uno **no parcial**: PostgREST no
> puede usar un índice parcial como árbitro de `ON CONFLICT (dedupe_key)`, así que el upsert de
> `notify()`/`notifyMany()` con `dedupeKey` reventaba y la notificación dedupeada (la de respuesta,
> entre otras) NUNCA se creaba — bug preexistente destapado por el deep-link (misma semántica de
> unicidad; los NULL siguen distintos). El código de lectura (`PostThread`, feed → `PostSummary`) va
> en la rama `feat/posts-spec2-compartir`. Diferidos: 500 anon de `/post/[id]` (#561, preexistente),
> copy del aviso de respuesta (#562). Ver `decisiones.md` (2026-08-10).
>
> **Delta del 2026-08-26 (notas de voz como comentarios — spec
> `docs/superpowers/specs/2026-08-26-respuestas-nota-de-voz-design.md`): aplicado y verificado
> en DEV y PROD el 2026-08-26** (objetos reales + superficie 6 en ambos), migración
> `20260881_comments_voice_notes.sql` (renumerada desde 20260878 al fusionar: main ocupó
> 20260878-80 con el alta manual y afines). `comments` gana tres columnas —`audio_path text null`,
> `audio_duration_ms integer null`, `audio_peaks smallint[] null`— porque **una nota de voz es
> un comentario, no una tabla nueva**: hereda hilos, spoiler, fijado, reacciones,
> notificaciones, RLS de bloqueos y `report_comment` gratis.
>
> - **CHECK texto-XOR-audio.** `comments_body_canonical` se reescribe: o `body` canónico
>   (`btrim`, 1..2000) sin audio, o `audio_path is not null` con `body = ''` — nunca ambos,
>   nunca ninguno. Nuevo constraint `comments_audio_canonical`: con audio, `audio_path` no nulo
>   y `= btrim(audio_path)` (el CHECK no prohíbe el vacío tras el trim — solo exige que sea su
>   propia versión recortada; es la action la que solo escribe paths reales, nunca el CHECK
>   quien lo garantiza), `audio_duration_ms` entre 2000 y 60000 (2 s-60 s) y `audio_peaks` con
>   entre 0 y 64 elementos.
> - **Bucket privado `voice-notes`** (`public=false`, `file_size_limit=2097152` = 2 MB,
>   `allowed_mime_types` `audio/webm`+`audio/mp4`). **Sin policies sobre `storage.objects`** —
>   ni SELECT ni INSERT para `anon`/`authenticated`; solo service-role. La subida
>   (`uploadVoiceNote`) y la lectura en lote (`signVoiceNoteUrls`, TTL 3600 s — primer uso de
>   `createSignedUrls` en el repo) van con el cliente de service-role desde la server action,
>   nunca con el cliente de la petición.
> - **Grants por columna (DRIFT-CHECK superficie 6, #375): las 3 columnas de audio quedan SIN
>   `grant update`, a propósito.** Una nota de voz publicada es inmutable — el MVP no edita
>   audio (spec §9, fuera de alcance). `comments` no tiene grants finos de INSERT (es de tabla
>   completa), así que las 3 columnas nuevas son insertables sin tocar nada.
> - **Snapshot de reporte.** `private.prepare_content_report` se recrea (misma firma, mismo
>   `search_path`) para que la rama `when 'comment'` incluya `audio_path` y
>   `audio_duration_ms` en el `jsonb`: sin esto, reportar una nota de voz llegaría con snapshot
>   vacío y el moderador no podría escuchar el audio si el autor borra el comentario después.
> - **Path de Storage `<user_id>/<uuid>.<ext>`, desviación deliberada de la spec** (que pedía
>   `<comment_id>.<ext>`): el `id` del comentario no existe hasta el INSERT y la secuencia
>   manda subir el objeto ANTES (validar → subir objeto → insertar fila; si el insert falla, se
>   borra el objeto — cero huérfanos). Un `uuid` fresco da la misma garantía de no-colisión sin
>   depender de un id que todavía no existe.
>
> Verificado en dev contra objetos reales: `comments` → 12 columnas, INSERT completo (12),
> UPDATE en 3 (`body`, `is_spoiler`, `edited_at` — las mismas de antes del delta; las columnas
> de audio no suman UPDATE). Detalle de la decisión en `decisiones.md` (2026-08-26).

Cada publicación social es una fila `posts` con `post_id` estable y **ruta propia `/post/[id]`**.
La **acción real** (`passes`/`progress_sessions`/`episode_watches`) sigue siendo la fuente de
verdad; `posts` la **referencia** y representa lo que se muestra socialmente. **Un post con fuente
muere con ella** (2026-09-22): `private.cleanup_source_posts(source_kind)` (`security definer`,
sin `execute` para `anon`/`authenticated`), disparada `after delete` por
`passes_cleanup_source_posts`, `progress_sessions_cleanup_source_posts` y
`episode_watches_cleanup_source_posts`, borra los posts de esa fuente **del mismo autor**
(`author_id = old.user_id`: un post colgado de una fuente ajena sobrevive). Salta también en
cascada (pase → sesiones → sus `progressed`). Se lleva el hilo aunque tenga comentarios ajenos.
Los `thought` no tienen fuente y no les afecta. Límite: los audios de comentarios de un post
borrado así quedan en Storage (#845). Migración `20260922120000_posts_cleanup_on_source_delete.sql`.
Borrar un pase de serie individual NO borra sus `episode_watches` (FK `pass_id` con `on delete set
null`, `20260717_pass_hub_b3_fk_set_null.sql`): sus posts `watched` sobreviven; solo
`removeFromLibrary` (que sí borra los `episode_watches`) se los lleva. Y borrar una sesión
compartida (con post `progressed` propio) pide confirmación en la UI antes de borrarla —
session-list.tsx, campo `hasPost` de `getSessions`. **Con moderación (#1183):** un post
**retirado** por un admin no lo borra esta cascada. `private.guard_moderated_write` devuelve
`null` en un DELETE anidado (`pg_trigger_depth() > 1`) sobre un post no disponible, así que el
pase se borra igual y el post retirado se queda como evidencia oculta. **Y con el pase que CAMBIA a un estado que lo
desmiente** (2026-09-23, #1187): `private.cleanup_contradicted_posts()` (`security definer`,
sin `execute` público), disparada por `passes_cleanup_contradicted_posts` (`after update of
status`, solo si el estado cambia de verdad), borra los posts del pase del mismo autor que ya no
encajan: a `planned` no le encaja ningún hito; a `in_progress`, ni `finished` ni `dropped`; a
`completed`, `dropped`; a `dropped`, `finished`. `started` se conserva en lo demás. Solo se nota al
reescribir el MISMO pase (Terminado↔Abandonado, Abandonado→Leyendo, Leyendo→Pendiente):
Terminado→Leyendo archiva el pase terminado intacto y su `finished` sigue siendo cierto. Migración
`20260923120000_posts_cleanup_contradicted_milestones.sql`.

`posts`: `id` (pk → ruta `/post/[id]`), `author_id` (FK `auth.users`, `on delete cascade`),
`kind` (`post_kind`: `started|finished|dropped|progressed|watched|thought`), `anchor_type`
(`post_anchor_type`: `book|movie|series|saga|person`, SIEMPRE — «no posts libres», sin FK, ancla
polimórfica como `thoughts`/`saga_items`), `anchor_id`, `source_kind` (`post_source_kind`:
`pass|progress_session|episode_watch`, null en `thought`), `source_id`, `body` (text ≤2000,
null salvo `thought` y el comentario opcional de `progressed`), `is_spoiler`, `created_at`,
`updated_at`. Índices: `unique(source_kind, source_id, kind) where source_id is not null`
(**idempotencia**: un pase puede tener `started` y `finished`, pero no dos `finished`),
`posts_author_created_idx (author_id, created_at desc, id desc)` (clave de orden del feed),
`posts_anchor_idx (anchor_type, anchor_id)`. RLS: select `can_view_profile(author_id)`, insert/
update/delete propios (delete también admin/moderador vía `can_moderate_target('post', id)`).
El insert exige además que la **fuente sea del autor** (2026-09-23, #1188): con `source_id`, el
`passes`/`progress_sessions`/`episode_watches` correspondiente tiene que tener `user_id =
author_id`. Son subconsultas invoker, sin función definer (así no sirve de oráculo de propiedad).
Un `source_id` sin `source_kind` se rechaza. Migración `20260923120100_posts_insert_own_source.sql`.
**Grants por columna** (#375) en la misma migración. `rated`/`reviewed` NO son `kind`: son
atributos del pase que el post `finished` MUESTRA leyendo `pass.rating`/`pass.review` en vivo.

**Enlace con `interaction_targets`**: trigger `private.sync_post_interaction_target()` (`after
insert on posts`, espejo del de `thoughts`) materializa UN target `kind='post'`,
`source_id=post.id`, audiencia `profile`/`author_id`, **`href='/post/'||id`** (la diferencia
clave con `thoughts`, que apuntaba a la ficha del ancla), `commentable=reactable=true`,
avisos `post_commented`/`post_liked`. `posts_cleanup_social_target` en delete. Rama `'post'`
añadida a `private.social_target_owner_id`. Valores de enum nuevos: `'post'` en `target_kind`,
`post_commented`/`post_liked` en `notification_type`.

`post_preferences` (una fila por usuario, sin fila = todo desactivado en la app desde 2026-12-14): `user_id` (pk →
`auth.users`), `autopost_started` (default **false**), `autopost_finished` (default **false** tras 20261214183000, antes true),
`autopost_dropped` (default **false**), `autopost_watched` (default **false** tras 20261214183000, antes true, fase 4 de series:
post diario `watched` por serie y día, lo lee `maybeAutopostWatchedDay`), `updated_at`. RLS
self-only, grants por columna. La lee `maybeAutopostMilestone`; su UI de ajustes es Spec 2.

**Backfill / absorción** (`20260846`, in-place, preserva comentarios/reacciones): por cada pase
terminado un post `finished` que **promueve** su target `diary_entry` → `post` (misma fila
`interaction_targets.id`, cambia `kind`/`source_id`/`href`); cada `thought` → post `thought`
(reusa su id, promueve el target); sesiones con **nota pública** → post `progressed`. Los targets
`pass`/`progress_session`(sin nota)/`episode_watch` **NO** se promueven ni se retiran en Spec 1
(ver `decisiones.md` 2026-08-09): `get-episode-reviews` sigue leyendo `episode_watch`, así que su
trigger se conserva; los de `passes`/`progress_sessions` crean residuo inerte, diferido a limpieza.

**Consecuencia verificada (fix incluido)**: como el backfill promovió los `diary_entry` a `post`,
la ficha (`get-community.getReviews`, community tab) resuelve ahora el hilo por el target del post
`finished` (el MISMO que ve el feed y `/post/[id]` — la conversación converge); un pase terminado
sin post se muestra sin hilo (`interactionTargetId` null), no se rompe.

**§6.2b `thoughts` queda SUPERSEDIDA**: la tabla se absorbe en `posts` y se elimina en `20260847`
(POST-merge); los valores de enum muertos (`thought` en `target_kind`, `thought_*` en
`notification_type`) se dejan inertes (recrear el tipo es caro).

### 5.2 `related_posts_by_author()` — ranking del raíl social de `/post/[id]` (dev y **PROD**, 2026-08-10)

RPC de LECTURA que alimenta el bloque «Más de {usuario}» de la columna SOCIAL de `/post/[id]`
(layout de 3 áreas OBRA · CONVERSACIÓN · SOCIAL): en vez de los posts más recientes del autor a
secas, prioriza los suyos sobre obras EMPARENTADAS con la del post actual. Firma
`related_posts_by_author(p_author_id uuid, p_anchor_type post_anchor_type, p_anchor_id uuid,
p_exclude_post_id uuid, p_limit int default 4)`, devuelve `setof posts` (para reusar
`resolvePostDrafts`, que conserva el orden). Migración `20260851_related_posts_by_author.sql`.

- **Puntuación** (deliberadamente simple, NO un recomendador): `3·misma_saga + 2·misma_obra +
  1·géneros_solapan`; orden `score DESC, created_at DESC, id DESC`. Los de score 0 quedan al final
  → el bloque muestra primero lo relacionado y RELLENA con recientes. Relaciones reusadas: `saga_items`
  (+ jerarquía `parent_saga_id` si el ancla ES una saga) y los arrays `genres` de `books/movies/series`
  (solape booleano `&&`, apoyado en los índices GIN de §2). Deuda asumida (creador/subgénero/tema y
  solape ponderado por conteo): issue abierta.
- **`SECURITY INVOKER`** a propósito: corre como quien llama, así que la RLS de `posts`
  (`can_view_profile(author_id)`) sigue filtrando la audiencia. `set search_path = ''`, todo
  cualificado con `public.`; comparaciones ancla↔`saga_items` en TEXTO (`::text`) porque
  `posts.anchor_type` es `post_anchor_type` {…,saga,person} y `saga_items.item_type` es `item_type`
  {book,movie,series}. `grant execute … to authenticated, anon` (la ruta la ve también un anónimo).
- Verificado en dev contra datos reales (gradiente 5/1/0, orden por recencia dentro del score, post
  actual excluido) + e2e `post-layout.spec.ts`. **Aplicada y verificada en PROD el 2026-08-10**
  (`pg_proc`: `prosecdef=false` → INVOKER, grants execute a `authenticated`+`anon`; smoke sobre un
  post real: 4 filas, no incluye el propio). Solo falta mergear el código (PR #570) que la consume —
  regla de despliegue de §5.1: migración primero (hecho), código después.
- **Revisión 2026-08-25 — los AVANCES quedan fuera** (`20260879_related_posts_by_author_sin_avances.sql`,
  `create or replace`, mismo cuerpo salvo `and p.kind <> 'progressed'` en el `where`). Un avance es un
  latido de lectura, no conversación: una misma persona genera decenas sobre la MISMA obra y, como el
  ranking premia «misma obra» (+2), el raíl se llenaba de avances del mismo ítem. La regla gemela para
  «Más sobre la obra» (consulta directa a `posts`, no RPC) vive en `getPostContext`
  (`.neq("kind","progressed")`), que además filtra los drafts en TS por si la base del entorno todavía
  corre la versión previa de la función. **Aplicada y verificada en DEV y en PROD el 2026-08-26**
  (`pg_get_functiondef` contiene el filtro; `prosecdef=false` → sigue INVOKER; grants execute a
  `authenticated`+`anon` intactos). Smoke en prod sobre un autor real con 4 avances entre sus 73
  posts: la función devuelve 6 filas y **0** de `kind='progressed'`.

### 5.3 Los avisos de seguimiento nacen del post, no del hecho (dev y **PROD**, 2026-08-13)

Spec: `docs/superpowers/specs/2026-08-13-avisos-de-seguidores-desde-el-post-design.md`. Dos
migraciones, en este orden: `20260856_notification_type_followed_post_kinds.sql` y
`20260857_follows_notify_events_post_categories.sql`. Verificadas en DEV contra objetos reales
(`enum_range(null::public.notification_type)` trae los tres valores nuevos; `follows.notify_events`
en dev solo tenía filas con array vacío, así que la transformación de la tabla de abajo no tuvo
filas que mover en este entorno, pero corrió sin error contra el `where` de solapamiento).

**Estado de prod: las dos migraciones aplicadas y verificadas el 2026-08-13.**

- **`20260856` (el enum)**, aplicada por delante por ser aditiva pura. Verificada contra `pg_enum`:
  la consulta por `enumlabel like 'followed_%'` devuelve los siete (`followed_added`,
  `followed_dropped`, `followed_episode`, `followed_finished`, `followed_session`,
  `followed_started`, `followed_thought`).
- **`20260857` (la de datos)**, aplicada **después de que el código nuevo estuviera desplegado**
  (merge del PR #629 → deploy de producción de Vercel en verde → migración). Verificada leyendo la
  tabla entera: las **8** filas no vacías quedaron en `{milestone,progress,thought}` y las **4**
  vacías siguen vacías. Cero filas matchean ya el `where` de la migración (reejecutarla es no-op) y
  cero filas contienen un valor fuera de `{milestone,progress,thought}`.

> **Por qué ese orden, y no el contrario** (el análisis que decidió la secuencia; se conserva porque
> el mismo patrón reaparece en cualquier migración que cambie el DOMINIO de una columna que la UI
> escribe). Ambos órdenes dejan una ventana muda de unos minutos, pero solo uno se autocura:
>
> - **Código primero, datos después** (lo que se hizo): `notifyFollowersOfPost` filtra por
>   `.contains("notify_events", ["milestone"])` y no matchea nada hasta que corre `20260857`, así
>   que los avisos quedan mudos durante la ventana. El código nuevo lee un array viejo como `[]`,
>   pero la migración posterior lo arregla: **la ventana se cierra sola**.
> - **Datos primero, código después** (descartado): el `parseNotifyCategories` viejo lee un array ya
>   migrado (`["milestone",…]`) como `[]` porque no reconoce ese vocabulario — la campana se pinta
>   con las tres casillas SIN marcar. Si esa persona toca cualquier casilla en ese momento, el
>   formulario viejo escribe de vuelta vocabulario VIEJO sobre una fila ya migrada, y el `where` de
>   la migración solo matchea vocabulario viejo: reejecutarla **no vuelve a arreglar esa fila**. En
>   cuanto aterriza el código nuevo, esa campana queda vacía de forma permanente. Con 8 suscriptores,
>   un solo toque era un octavo de todos ellos.
>
> Queda un riesgo residual, aceptado: en la dirección elegida la campana también se pinta vacía
> durante la ventana (el `parseNotifyCategories` NUEVO tampoco reconoce el vocabulario viejo), así que
> un toggle hecho ahí dentro escribe vocabulario nuevo sobre una fila vieja y la migración posterior
> ya no la toca. Esa persona pierde las categorías que no volvió a marcar. Es **menos** grave que la
> dirección descartada, no inocuo: la fila queda en vocabulario válido y refleja lo último que esa
> persona pulsó, en vez de quedarse permanentemente vacía y sin arreglo posible. Esa asimetría es la
> que decide el orden.
>
> Comprobado después: las 8 filas salieron en `{milestone,progress,thought}`, es decir, **nadie tocó
> la campana dentro de la ventana** — ninguna quedó con un subconjunto.
>
> Foto de reversión de las 8 filas tomada antes de escribir; ya no hace falta, pero si algo se
> tuerce, el estado previo era `{finished,session,episode}` (+ `added` en 6 de las 8).

(El Paso 1 de la Task 7 del plan instruía aplicar las dos a la vez, antes del merge; el plan es
historia congelada y no se toca, pero su instrucción quedó superada por esta secuencia.)

- **`public.notification_type` gana tres valores**: `followed_started`, `followed_dropped`,
  `followed_thought` (`ALTER TYPE … ADD VALUE`, sin borrar nada). Con los tres que ya existían
  (`followed_finished`, `followed_session`, `followed_episode`) cubren uno por `post.kind`. El
  cuarto histórico, `followed_added`, **se conserva pero deja de emitirse**: hay filas vivas en
  `notifications` con ese tipo y borrar un valor de enum en uso no compensa aquí.
- **`follows.notify_events` cambia de dominio**: de `{finished, session, episode, added}` (una
  entrada por HECHO) a `{milestone, progress, thought}` (una entrada por NATURALEZA del post — ver
  §3 de la spec). La migración transforma cada fila que aún hablara el vocabulario viejo:
  `finished`→`milestone`; `session` o `episode`→`progress`; cualquier array no vacío también
  enciende `thought` (decisión deliberada del dueño, ver `decisiones.md`); `added` se pierde sin
  sustituto. Un array vacío se queda vacío. Es idempotente: una fila ya migrada no vuelve a
  matchear el `where` (que exige solapamiento con el vocabulario viejo), así que reejecutarla es
  un no-op seguro. Sin columna nueva — la superficie 6 de `docs/DRIFT-CHECK.md` (grants por
  columna) no aplica aquí; `notify_events` ya trae su grant desde
  `20260804000000_follow_notify_events.sql`.
  **Precisión sobre lo que "añade" la migración** (corregido tras la revisión final de rama del
  2026-08-13, que encontró esto infrarreportado en cuatro sitios — ver `decisiones.md`):
  `thought` es la única CATEGORÍA que se enciende de la nada, sin análogo en el vocabulario viejo.
  `milestone` y `progress` no son traducciones 1-a-1 de una categoría vieja: ENSANCHAN a `post.kind`
  que el vocabulario de cuatro categorías no podía expresar, porque `CATEGORY_FOR_POST_KIND`
  (`src/lib/social/notify-categories.ts`) agrupa varios `kind` bajo la misma categoría. Una fila que
  solo tenía `finished` sale suscrita también a `started` y `dropped` (los tres caen en
  `milestone`); una fila con `session` pero sin `episode` (o al revés) sale suscrita también al
  otro, porque los dos caen en `progress`. Medido al aplicar en prod: las 8 filas no vacías tenían
  las tres viejas (`finished`+`session`+`episode`, y 6 de ellas además `added`), así que las 8
  salieron suscritas a tres tipos de aviso nuevos (`followed_started`, `followed_dropped`,
  `followed_thought`), no a uno solo. (El comentario de cabecera de la migración decía que esas
  filas «solo tienen `finished`» — premisa falsa, corregida el 2026-08-13 al leer la tabla real; la
  conclusión de los tres tipos nuevos sí se sostiene.)
- **El disparo se mueve del hecho al post.** `notifyFollowersOfEvent`, `notifyAdded` y
  `resolvePostInteractionTargetId` (la heurística que adivinaba el post de una sesión/pase/episodio
  ya publicado) desaparecen enteros de `src/lib/social/notify-followers.ts`. El único punto de
  disparo pasa a ser `notifyFollowersOfPost`, llamado desde `createPost`
  (`src/lib/social/post-actions.ts`) — el único sitio del código que inserta en `posts`. El aviso
  siempre lleva `interaction_target_id` del post recién creado; no hay `target_type`/`target_id` ni
  fallback a la ficha del ítem porque ya no hay nada que adivinar.
- **Dos ejes separados**: `notification_type` decide el TEXTO de la campana (uno por `post.kind`);
  `NotifyCategory` (`milestone|progress|thought`, `src/lib/social/notify-categories.ts`) es solo la
  agrupación de suscripción de `follows.notify_events`. `milestone` la disparan `started`/
  `finished`/`dropped`; `progress` la disparan `progressed`/`watched`; `thought` la dispara
  `thought`.
- **Pérdidas aceptadas por el dueño** (ver `decisiones.md`, 2026-08-13): cerrar un pase sin
  publicar no avisa a nadie (autopost apagado); marcar un episodio no avisa a nadie —
  `watched` es un `post.kind` declarado que hoy no crea ningún flujo, issue
  [#626](https://github.com/borjar20/Biblioshare/issues/626); y «añadió a su biblioteca»
  desaparece del todo, sin sustituto.
- **Gap NO documentado en la spec, encontrado en la revisión final de rama**: `maybeAutopostMilestone`
  (lo único que hoy produce un `followed_*` de hito) solo se llama desde `updateStatus`
  (`src/lib/library/manage-actions.ts:18-47`, el gesto deliberado de la ficha). Pero **tres** rutas de
  `src/lib/sessions/actions.ts` escriben `passes.status` llamando a `applyTransition` DIRECTAMENTE,
  sin pasar por `updateStatus`, y por tanto nunca publican ni avisan aunque `autopost_finished` esté
  ON (el default): la primera sesión de un pase `planned` → `in_progress` (`:104`), el `<Select>` de
  estado de la hoja de sesión (`:246-247`) y el auto-cierre al alcanzar la última página/episodio
  (`:289-291`, la única de las tres que sí nombraba la spec §8.1 y esta entrada). Marcar «completado»
  desde la ficha del ítem sigue publicando y avisando bien — el gap es específico de estas tres rutas.
  Issue [#628](https://github.com/borjar20/Biblioshare/issues/628).

### 5.4 Visionados conjuntos — `joint_viewings` / `joint_viewing_members` (#1220, 2026-09-26)

> Migraciones `20260926120000_joint_viewings_enums.sql` y `20260926120100_joint_viewings.sql`,
> **aplicadas y verificadas en dev el 2026-09-26** (objetos reales: 2 tablas, 6 funciones, 2
> triggers; recorrido completo suplantando usuarios en una transacción revertida; `get_advisors`
> sin hallazgos nuevos salvo los `security definer` invocables, que son el patrón de todas las
> RPC). **Aplicadas y verificadas en PROD el 2026-09-26** (enums primero y tablas después, en
> dos migraciones; mismos objetos, grants y policies que en dev; lectura como `anon` sin error;
> `get_advisors` igual que en dev). Aditivas: el código anterior las ignora, así que podían ir
> antes del merge. Spec
> `docs/superpowers/specs/2026-09-26-visionados-conjuntos-design.md`; decisión en `decisiones.md`
> 2026-09-26.

«Vi / leí esta obra con estas personas», fuera de los clubes. **Cada miembro conserva SU pase**
con su nota y su reseña; el visionado solo los enlaza.

- `joint_viewings`: `id`, `item_type`, `item_id`, `watched_on` (el `finished_on` del pase de quien
  lo crea; puede ser null), `created_by` (→ `auth.users`, cascade), `created_at`.
- `joint_viewing_members`: pk `(viewing_id, user_id)`, `status` text
  `invited|accepted|declined`, `pass_id` (→ `passes`, **on delete cascade**: borrar el pase saca a
  su dueño), `invited_at`, `responded_at`. CHECK `(status = 'accepted') = (pass_id is not null)`.
  Índice único parcial sobre `pass_id`: **un pase, como mucho un visionado**. `declined` se
  conserva: la pk impide volver a invitar a la misma persona al mismo visionado.
- **RLS (solo SELECT, a `anon` y `authenticated`; sin grants de escritura):** un visionado lo ve
  quien es miembro (`private.joint_viewing_member_of`, definer para no recursar) o quien ve su post
  `joint` (subconsulta invoker a `posts`). Miembros: los propios, todos los de un visionado en el
  que estás, y de uno ajeno visible solo los `accepted` con `can_view_profile(user_id)`.
- **Escritura, solo por funciones `security definer`** (execute a `authenticated`):
  - `create_joint_viewing(p_pass_id, p_invitee_ids) → jsonb {viewing_id, invited}`: pase propio y
    `completed`; 1–20 invitados; cada uno **seguido mutuo** (dos `follows` `accepted`) y sin
    bloqueo, todo o nada (`not_mutual`). Si el pase ya es de un visionado que creó quien llama,
    añade invitados a ese; si es de otro, `pass_already_joint`.
  - `respond_joint_viewing(p_viewing_id, p_accept, p_pass_id) → jsonb`: solo con fila `invited`.
    Aceptar exige pase propio `completed` de la misma obra y sin visionado; inserta el post `joint`
    (`author_id = created_by`, `source_kind = 'joint_viewing'`, `source_id = viewing`,
    `on conflict do nothing` contra `posts_source_kind_uidx`).
  - `leave_joint_viewing(p_viewing_id)`: borra la fila propia; el pase no se toca.
- `joint_viewing_accepted_counts(uuid[])` (definer, también `anon`): aceptados por visionado,
  solo de los que quien llama puede ver. Números, nunca identidades: es el «y N más».
- **Reconciliación:** trigger `joint_viewing_members_reconcile` (after delete / update de
  `status`, `pass_id`) → con menos de dos aceptados borra el post `joint`; sin filas, borra el
  visionado. `joint_viewings_cleanup_posts` (after delete) se lleva el post `joint`.
- **Feed** (`src/lib/social/feed.ts`): los posts `joint` se piden aparte por visionado; el
  `finished` de un pase enlazado se oculta en Inicio cuando quien mira ve el post `joint` (no en el
  perfil ni en «Reseñas»).
- **Grants por columna (superficie 6):** no aplica, las dos tablas tienen solo `select` de tabla.

## 6. Clubes

`clubs` → `club_members` (rol `member|moderator|owner`, estado `invited|active|requested`),
`club_posts` (+ `club_poll_options`/`club_poll_votes`), `club_reads` (contador de novedades).

Actividades: `club_activities` (enum `activity_kind`: `buddy_read | tierlist |
list_challenge | criteria_challenge | evento`; ciclo `proposed → active → finished |
archived`) con sus satélites `club_activity_items`, `_participants`, `_opinions`,
`_placements`, `_checkpoints`, `_checkpoint_reads`.

**`config` (jsonb) es opaco a la BD**: lo interpreta la app según el `kind`. Ahí viven el
criterio del reto, los tiers de la tierlist y el `completionMode` del reto por lista.

### Hitos de `buddy_read` autodeclarados (dev y prod, 2026-08-05 — issues #470/#471)

Confirmar un hito (`confirm_checkpoint`, SECURITY DEFINER, único camino de escritura a
`club_activity_checkpoint_reads`) **ya no revalida la posición del lector**: exige ser
participante y cascada idempotente sobre los hitos anteriores, nada más. Dos migraciones
encadenadas (`20260826_confirm_checkpoint_lee_passes.sql` y
`20260827_hitos_autodeclarados.sql`):

- **#470** — la RPC original (20260713) leía `library_entries.position`, tabla CONGELADA
  desde el pase-hub: comparaba contra una posición muerta y rechazaba confirmaciones que la
  UI (que lee `passes`) daba por alcanzables. La 20260826 la pasó al pase activo…
- **#471** — …y la 20260827 eliminó el gate entero: la página objetivo la fijaba el
  moderador según SU edición y cada participante mide en páginas de la SUYA
  (`book_editions.total_pages` varía), así que el mismo número cae en puntos distintos de
  la historia (bloqueo con ediciones compactas, spoilers con ediciones más paginadas).

`club_activity_checkpoints.position` sigue existiendo (jsonb not null) pero como **pista
visual opcional**: `{}` = hito sin pista, y la app ya no compara posiciones
(`hasReachedPosition` eliminada de `src/lib/library/position.ts`). El spoiler guard del
chat no cambia: `can_view_target('activity_checkpoint', …)` sigue exigiendo
`is_activity_participant` **y** `has_reached_checkpoint`.

### Desmarcar un hito, y el gate de `confirm_checkpoint` reordenado (DEV Y PROD, 2026-08-13)

`unconfirm_checkpoint(uuid)`, nueva RPC, SECURITY DEFINER, único camino de borrado de
`club_activity_checkpoint_reads` (la tabla no tiene política de escritura de cliente, a
propósito — `20260713_activity_checkpoints.sql`). Simétrica a `confirm_checkpoint`: donde
confirmar el hito N auto-confirma 1..N, desmarcar el hito N desmarca N..último —
`delete ... where c."order" >= v_order and r.user_id = auth.uid()`. El invariante que
sostiene la simetría: el progreso de cada participante es siempre un tramo CONTINUO desde
el principio; permitir huecos daría estados sin sentido («llegué al 5 pero no al 2») que
además no cambiarían ningún número, porque el tablero de grupo mide por el hito más alto
alcanzado. Solo borra filas del llamante (`r.user_id = auth.uid()`), nunca las de otro
participante. Idempotente: desmarcar dos veces seguidas no falla, la segunda borra cero
filas.

Gate: ser participante (`is_activity_participant`), comprobado PRIMERO — igual que las
cuatro RPC que corrigió `20260831_club_activity_role_gate_first.sql` (issue #129). **No
mira el estado de la actividad**, igual que su gemela `confirm_checkpoint`: la asimetría
sería peor que la permisividad — si puedes marcar un hito en una actividad ya finalizada,
tienes que poder desmarcarlo. Dos códigos: `forbidden` (no participante, o hito
inexistente — con `p_checkpoint_id` que no existe, `v_activity_id` es null y el gate ya da
`false`) y `not_found` (guarda defensiva, inalcanzable con el gate delante; se conserva por
coherencia con las otras cuatro).

`confirm_checkpoint` cambia de orden, no de efecto: comprobaba `not found` ANTES que el
permiso, así que un uuid de hito ajeno revelaba su existencia a quien no participa en esa
actividad — la misma fuga de INFO que #129 cerró en cuatro RPC de `club_activities`. El
gate de participante pasa a ir primero; la cascada 1..N (el cuerpo) **no cambia**. El
código de error se normaliza: `'not found'` → `'not_found'`, para que las dos gemelas
hablen igual.

Migración `20260855_unconfirm_checkpoint.sql`, **aplicada y verificada en DEV y en
PRODUCCIÓN** (2026-08-13). La misma batería en los dos entornos, sembrando dentro de un
bloque que siempre aborta para no dejar basura —comprobado después con un SELECT que no
quedaba ninguna fila—: confirmar el 5º hito crea 5 filas; desmarcar el 3º deja 2;
desmarcar dos veces no falla; los CUATRO casos de alguien ajeno al club dan `forbidden` —
incluido `confirm_checkpoint` sobre un uuid inexistente, que antes daba `not found`; y con
dos participantes, desmarcar uno deja al otro intacto (0 y 3 filas).

**Antes de reemplazar `confirm_checkpoint` se leyó su cuerpo vivo en cada entorno** y se
confirmó que era el de `20260827` en los dos: prod no iba por detrás del repo, así que el
`create or replace` solo reordenó las comprobaciones y añadió `pg_temp`, sin cambiar qué
escribe. Es la comprobación que evita dejar atrasada una función que ya había avanzado por
otra vía.

### `evento` — actividad no participativa (dev y prod, 2026-07-22)

Quinto `kind` de `club_activities`, distinto de los otros cuatro en que **nace `active`
directamente** (nunca pasa por `proposed`) y no tiene pool de ítems ni participantes: sus
filas dejan sin usar `config`, `ends_on`, `spawned_from_*` y los tres satélites
`club_activity_participants`/`_items`/`_opinions` (kind nuevo en vez de tabla nueva,
aplicando SD-8 — ver `decisiones.md`).
"Pasado" se **deriva** de `starts_on < hoy` al leer (`isPastEvent`,
`src/lib/clubs/activities/group-activities.ts`); no hay ninguna transición ni columna que
lo persista.

> **Ampliado el 2026-08-04 por el seguimiento de eventos (§6.1).** Desde entonces un evento
> usa además `starts_at`/`ends_at`/`event_timezone`/`location`/`modality`/`online_url`/
> `event_state`/`updated_at`, y **sí tiene ficha propia**, en `/club/[slug]/evento/[id]`.
> `hasDetailView` sigue siendo `false` porque describe la ruta *genérica* de actividad, que
> continúa devolviendo 404 para eventos. Lo de arriba («solo usa title, description y
> starts_on») queda como historia de la versión de 2026-07-22.

Dos RPCs `SECURITY DEFINER`, moderador+ (`has_min_club_role(club_id, 'moderator')`),
migración `supabase/migrations/20260722_club_event_rpcs.sql`:

- **`create_club_event(p_club_id, p_title, p_description default null, p_starts_on default null) returns uuid`** —
  necesaria porque la política de INSERT de `club_activities` fuerza `status = 'proposed'`,
  y un evento nace `active`.
- **`update_club_event(p_activity_id, p_title, p_description default null, p_starts_on default null)`** — el UPDATE
  que la tabla no tiene (SD-8 la dejó sin política UPDATE, transiciones solo por RPC).
  **Restringida a `kind = 'evento'` y a `status = 'active'`**: sin el filtro de `kind`, esta
  RPC (gateada solo por rol) reabriría la edición arbitraria de cualquier
  `buddy_read`/`tierlist`/`list_challenge`/`criteria_challenge` que SD-8 evitó al no crear
  la política UPDATE; el filtro de `status = 'active'` (añadido durante la implementación,
  no estaba en el diseño original) impide reescribir un evento ya archivado. Archivar
  reutiliza `archive_club_activity` sin tocarla.

**Endurecimiento del 2026-07-29 (issue #133, dev y prod, `20260810_club_event_validacion.sql`
y `20260811_spawn_linked_activity_defaults.sql`).** Cuatro huecos de la misma capa:

- **Las dos RPCs validan ahora la LONGITUD** de título (≤ 120) y descripción (≤ 2000) y
  devuelven `title_too_long`/`description_too_long`. Los números NO son nuevos: son los del
  CHECK que la tabla ya tenía desde `20260715_text_length_limits.sql`
  (`club_activities_title_len` 1..120, `club_activities_description_len` ≤ 2000). El hueco
  era que la RPC no lo comprobaba y dejaba salir un `23514` crudo que el cliente no traduce.
  **La issue daba por hipótesis que el CHECK podía no existir; existe, y en los dos entornos.**
- **`p_description` (y `p_from_item_type`/`p_from_item_id` de `spawn_linked_activity`) tienen
  `default null`.** Sin default, el generador de tipos los marcaba no-nulables aunque la
  función aceptara NULL a propósito, y cada call site necesitaba un `as string` mintiendo
  sobre el tipo. Efecto lateral asumido: Postgres exige default en todo parámetro posterior
  a uno con default, así que `p_starts_on` también lo lleva — el guard `starts_on_required`
  de la propia RPC, y la validación de cliente, cubren lo que el tipo dejó de cubrir.
- **Los errores de dominio de estas dos RPCs pasaron a snake_case** (`not_found`,
  `not_an_event`, `event_not_active`, `title_required`, `starts_on_required`), que es la
  convención que ya usaban el cliente y `spawn_linked_activity`. Ningún consumidor los
  mapeaba (la UI los captura en bloque), así que el cambio no rompió nada.
- **`finish_club_activity` rechaza `kind = 'evento'`** (`events cannot be finished`). El
  comentario de `update_club_event` afirmaba como invariante que un evento nunca pasa a
  `finished`, pero **nada lo forzaba**: la RPC solo miraba estado y rol. No era alcanzable
  desde la UI (`finishActivity` solo se llama desde la ficha de actividad, y un evento no
  tiene ficha: `hasDetailView: false`), pero sí por la puerta de atrás. Ahora el invariante
  es del esquema, no del comentario.

**Endurecimiento del 2026-08-06 (issue #129, dev y prod, `20260831_club_activity_role_gate_first.sql`).**
El gate de rol (`has_min_club_role`) se evaluaba DESPUÉS de los checks de existencia/kind/estado
en `update_club_event`, `set_club_event_state`, `finish_club_activity` y `archive_club_activity`.
Como son `SECURITY DEFINER`, cualquier `authenticated` (sin ser miembro) distinguía por el mensaje
de error si un uuid existía, si era un evento y si estaba activo — un oráculo sobre lo que la RLS de
SELECT (`club_activities select member`) protege. Ahora el rol va PRIMERO: con la fila inexistente
`has_min_club_role(null, …)` es `false` y el no-autorizado recibe `forbidden` genérico. Solo tras
pasar el gate (= eres moderador del club dueño, que ya puede ver la fila) se revela kind/estado.
`finish_club_activity` usa `coalesce(v_created_by = auth.uid(), false)` para su rama creador-O-mod
(un `null = uuid` daría NULL y dejaría pasar el gate). `create_club_event` ya comprobaba rol primero
desde `20260823`, no se tocó.

El enum se añade en `supabase/migrations/20260722_activity_kind_evento.sql`, sola en su
fichero porque Postgres prohíbe usar un valor de enum en la misma transacción que lo añade.

**Aplicadas en dev (`supabase-dev`) el 2026-07-22.** *Corregido aquí el 2026-08-04*: esta línea
decía «prod queda pendiente» y ya no era cierto — al preparar §6.1 se leyó `pg_proc` de PROD y
las dos RPC estaban allí con su firma de julio (4 argumentos). Desde el 2026-08-04 tienen en los
dos entornos la firma ampliada de 10 (ver §6.1).

### 6.1 Seguimiento de eventos: `club_event_followers` (dev y **prod**, 2026-08-04)

Un miembro **sigue** un evento para declarar interés, ver quién más lo sigue y recibir un
recordatorio antes de que empiece. Spec:
`docs/superpowers/specs/2026-08-04-club-event-following-design.md`.

**El evento gana los datos que su ficha necesita** (columnas nuevas en `club_activities`,
todas con sentido solo cuando `kind='evento'`, SD-8 intacto):

| Columna | Tipo | Nota |
|---|---|---|
| `starts_at` | `timestamptz` | El instante real. Única fuente para programar recordatorios |
| `ends_at` | `timestamptz` | Fin opcional; decide «en curso» vs «finalizado» |
| `event_timezone` | `text` NOT NULL DEFAULT `'Europe/Madrid'` | Nombre IANA, validado contra `pg_timezone_names` en la RPC |
| `location` | `text` | ≤ 200 (`club_activities_location_len`) |
| `modality` | `event_modality` | `presencial` · `online` · `hibrida` |
| `online_url` | `text` | ≤ 500 (`club_activities_online_url_len`), debe ser `http(s)://` |
| `event_state` | `club_event_state` NOT NULL DEFAULT `'programado'` | `programado` · `cancelado` · `pospuesto` |
| `updated_at` | `timestamptz` | Lo pone un trigger, nunca el cliente |

Más el CHECK `club_activities_event_window` (`ends_at >= starts_at`).

**«En curso» y «finalizado» NO se guardan**: se derivan del reloj en `deriveEventState`
(`src/lib/clubs/activities/event-state.ts`). Solo se persisten los tres estados que una
*persona declara*. Un estado guardado es un estado que hay que mantener sincronizado.

**`starts_on` se queda y lo deriva un trigger** (`private.sync_club_event_date`), no una
columna generada: `timezone(text, timestamptz)` es `STABLE`, no `IMMUTABLE`, y Postgres
rechaza una `GENERATED` que la invoque. Así **ninguna** consulta del calendario cambió.
*Backfill:* los eventos anteriores reciben `starts_at = starts_on` a las **19:00
`Europe/Madrid`** — hora inventada y asumida a la vista.

**La tabla:**

```sql
club_event_followers (
  activity_id  uuid → club_activities(id) on delete cascade,
  user_id      uuid → auth.users(id)      on delete cascade,
  followed_at            timestamptz not null default now(),
  remind_minutes_before  integer,      -- null = sin recordatorio (una elección)
  reminder_due_at        timestamptz,  -- DERIVADO por trigger
  reminded_at            timestamptz,  -- sello de entrega = la idempotencia
  primary key (activity_id, user_id)
)
```

La **PK compuesta es** la restricción única de «un usuario sigue una vez» *y* el índice de
«seguidores de este evento». Más `club_event_followers_user_idx (user_id, activity_id)` y el
índice parcial `club_event_followers_due_idx (reminder_due_at) where reminded_at is null`
para el barrido.

`reminder_due_at` es la **única desnormalización**, y está justificada: el barrido corre cada
5 min sobre todos los clubes y con el instante precalculado es una búsqueda por índice.
No puede derivar porque nadie lo escribe a mano — lo recalculan
`private.sync_event_follower_reminder` (en la fila de seguimiento) y
`private.reschedule_event_reminders` (cuando el evento cambia de fecha, zona o estado).
Un cambio de `starts_at` pone `reminded_at = null`: re-arma el aviso, incluso uno ya
entregado, porque quien recibió «mañana a las 18:00» necesita saberlo si pasa al jueves.

**Coherencia (no hay cola ni proceso de reconciliación):** el recordatorio es un *campo* de
la fila de seguimiento, mantenido en la misma transacción. No hay dos escrituras que puedan
quedar desparejadas, así que no puede existir un seguidor sin recordatorio ni al revés.

**Abandonar el club / ser expulsado: se INVALIDA, no se borra.** El barrido y las lecturas
hacen `join club_members` exigiendo `status='active'`, así que un seguimiento sin membresía
activa es inerte — en un solo sitio, sin triggers sobre la membresía. Si vuelve, su interés
sigue ahí.

**RLS y grants.** `select` para miembros activos del club del evento (mismo gate que el
calendario; **la lista de seguidores es de los miembros aunque el club sea público** —
privacidad primero, §12 del encargo). **Sin política de escritura**, a propósito: todo por
RPC. Las 8 columnas nuevas de `club_activities` llevan su `grant` por columna (issue #375;
verificado con la superficie 6 de `DRIFT-CHECK.md`, que sigue dando las mismas 10 tablas).

**RPCs** (`20260823_club_event_following_rpcs.sql`):

- `follow_club_event(p_activity_id, p_remind_minutes_before default 10080)` — `on conflict
  do update`: **idempotente y a prueba de carrera**. El default pasó de 1440 a 10080 (una
  semana) en `20260852_event_reminder_default_1w.sql`, junto con el auto-seguimiento del
  organizador dentro de `create_club_event` — son los DOS sitios que lo codifican en SQL, y
  el segundo no pasa por esta RPC. En la práctica manda `DEFAULT_REMINDER_MINUTES` (TS): la
  capa de acciones siempre envía el valor explícito.
- `unfollow_club_event(p_activity_id)` — idempotente; permitido **siempre**, incluso en un
  evento cancelado o pasado.
- `set_club_event_reminder(p_activity_id, p_remind_minutes_before)` — exige seguirlo ya
  (`not_following`).
- `set_club_event_state(p_activity_id, p_state)` — moderador+.
- `claim_due_event_reminders(p_limit, p_activity_id)` y `release_event_reminders(...)` —
  **solo `service_role`**. La primera reclama y devuelve en la MISMA sentencia (`skip
  locked`): dos barridos solapados no entregan el mismo aviso dos veces. La segunda es la
  compensación si la entrega falla.
- `create_club_event` / `update_club_event` **cambian de firma** (10 argumentos): se hizo con
  `DROP` + `CREATE`, no con overload — una llamada de 4 argumentos con las dos firmas vivas
  quedaría ambigua (42725). Con `DROP` + `CREATE` el bundle anterior sigue resolviendo por
  defaults, que es lo que hace segura la regla «migración primero, merge después».

`private.valid_event_reminder` acota el offset a `{null, 0, 15, 60, 1440, 10080}` — los
mismos seis que ofrece `REMINDER_OPTIONS` en TS, con una prueba que lo fija.

**`notifications.actor_id` pasa a NULLABLE** (`20260825_notifications_system_actor.sql`) y el
CHECK se relaja a `actor_id is null or user_id <> actor_id`. Un recordatorio lo emite el
*sistema*, no una persona. Se intentó evitarlo poniendo al organizador como actor y falló por
dos sitios: el CHECK dejaba **sin aviso justo al organizador** que sigue su propio evento
(23514), y la campana decía «Marta te avisa» cuando Marta no había hecho nada. Tres valores
nuevos de `notification_type`: `club_event_reminder`, `club_event_updated`,
`club_event_cancelled`.

**El planificador** (`20260824_club_event_reminder_scheduler.sql`) — primer trabajo programado
del repo, ver §6.2.

**Aplicado y verificado en dev** el 2026-08-04 (12 checks de impersonación: idempotencia,
extraño rechazado, privacidad de la lista, cancelar/reprogramar/evento pasado, expulsión,
reclamo atómico y compensación) **y en PRODUCCIÓN** el mismo día, comprobando allí las firmas
de las 9 RPC (una sola por nombre, sin ambigüedad), la tabla con su política e índices, el
`actor_id` nullable con su CHECK relajado, el job activo, el backfill de los 2 eventos reales
a las 19:00 `Europe/Madrid`, y la superficie 6 de `DRIFT-CHECK.md` (mismas 10 tablas de
referencia: `club_activities` NO aparece, o sea que sus 8 columnas nuevas tienen su grant).

### 6.2 El planificador: `pg_cron` + `pg_net` (dev y **prod**, 2026-08-04)

El repo **no tenía ningún trabajo programado** y la issue #394 lo dejó escrito como decisión
de plataforma pendiente, prohibiendo expresamente resolverlo «escribiendo al renderizar».

```
pg_cron (cada 5 min) → private.dispatch_event_reminders()   [SQL, lee Vault]
                     → pg_net.http_post con cabecera secreta
                     → POST /api/cron/event-reminders        [Node, en Vercel]
                     → notifyMany() + sendPushToUsers()      [lo que YA existe]
```

**Por qué no Vercel Cron:** la cuenta es Hobby, donde un cron corre una vez al día y a hora
no garantizada — incompatible con «15 minutos antes». **Por qué salta a HTTP:** firmar VAPID
es `web-push`, o sea Node; un job que solo insertara filas llenaría la campana sin enviar
ningún push. Reutiliza `notifyMany`, no duplica el sistema de notificaciones.

**Error de puntualidad, explícito:** un recordatorio se entrega entre 0 y 5 minutos DESPUÉS
de su momento teórico, nunca antes.

**Los dos secretos van en Vault, una vez por entorno** (no están en git, y sin ellos la
función avisa por `raise warning` y no despacha nada):

```sql
select vault.create_secret('https://<host-de-prod>', 'app_base_url');
select vault.create_secret('<mismo valor que CRON_SECRET en Vercel>', 'cron_secret');
```

Y `CRON_SECRET` como variable de entorno en Vercel. La ruta compara en tiempo constante y
responde **503 si la variable falta** (cerrada, no abierta) y 401 sin cabecera válida.

**Dos trampas confirmadas al ponerlo en producción, y las dos cuestan una hora si no se saben:**

1. **La URL tiene que ser el ALIAS DE PRODUCCIÓN, no el de la rama.** La protección de
   despliegue del proyecto está en `all_except_custom_domains` y no hay dominio propio, así
   que `biblioshare-git-main-*.vercel.app` devuelve **302** al muro de SSO de Vercel y la
   petición nunca llega a la ruta. `biblioshare-nine.vercel.app` sí llega. Queda anotado en la
   descripción del propio secreto `app_base_url`.
2. **Cambiar `CRON_SECRET` en Vercel exige REDEPLOY.** Mientras no se redespliega, la ruta
   sigue respondiendo 503 aunque la variable ya esté guardada.

**Verificado funcionando en producción el 2026-08-04** (issue #434, cerrada): `cron.job_run_details`
da `succeeded` cada 5 minutos en punto y `net._http_response` da **200** con
`{"claimed":…}` — incluida una respuesta cuyo `created` coincide al milisegundo con el
`end_time` de una ejecución del cron, o sea disparada por el job y no a mano. Los `claimed: 0`
de las primeras son correctos: todavía no hay eventos seguidos con recordatorio vencido.

Esto **no cierra #394** (el aviso de turno de ronda sigue por construir) pero le retira el
bloqueo: el mecanismo queda montado y §7.17 puede colgarse del mismo job.

### La ronda — latido semanal de club (dev y **prod**, 2026-08-04)

Tabla propia, **no** un `kind` de `club_activities` — a propósito y contra SD-8, con el
argumento completo en `decisiones.md` (2026-08-03) y en la spec
`docs/superpowers/specs/2026-08-03-club-rondas-design.md` §1. Migración
`supabase/migrations/20260803_club_rounds.sql`.

`club_rounds`: `id`, `club_id` (FK a `clubs`, `on delete cascade`), `period_key` (semana ISO
`IYYY-"W"IW` de `timezone('Europe/Madrid', now())`, calculada en SQL — el cliente nunca la
manda), `author_id` (FK a `auth.users`, `on delete set null`; NULL = consigna de la casa),
`prompt` (`char_length` 1..500), `item_type`/`item_id` (par polimórfico sin FK, igual que
`club_activity_items`; `num_nonnulls` fuerza los dos NULL o los dos con valor),
`created_at`. **`unique (club_id, period_key)`**: quien escribe primero define la ronda del
periodo — sin lock, lo resuelve el índice.

Cuatro valores de enum nuevos: `target_kind.club_round`,
`notification_type.club_round_proposed|club_round_commented|club_round_liked`.

RLS activa, **dos políticas, sin INSERT ni UPDATE** — la única puerta de escritura es
`ensure_club_round()` (`SECURITY DEFINER`), y una ronda es inmutable (sus respuestas
contestan a ESA pregunta):
- `club rounds select members` (`select`, `authenticated`) — solo miembros del club, con
  independencia de `clubs.visibility` (SD-4).
- `club rounds delete moderators` (`delete`, `authenticated`) — moderador+
  (`has_min_club_role`), para retirar una consigna abusiva antes de que se quede una semana
  entera arriba.

Dos triggers:
- `club_rounds_sync_interaction_target` (`after insert`) → registra el target canónico
  (`kind = 'club_round'`), owner `coalesce(author_id, clubs.owner_id)` (la casa no es un
  usuario y `owner_id` es `not null`), audiencia `club_member`, href
  `/club/{slug}?ronda={period_key}`, comentable y reaccionable.
- `club_rounds_cleanup_social_target` (`after delete`) → `private.cleanup_social_target`
  genérico: reportes, target, comentarios, reacciones y avisos.

Cuatro funciones, todas con `search_path = ''` y `revoke`/`grant` explícitos (mismo patrón
que el resto de RPC del repo):
- `private.club_now()` — la hora del servidor en `Europe/Madrid`, no UTC (con UTC la semana
  cambiaría a las 02:00 del lunes en verano). Sin costura de inyección para forzar el día en
  test — ver Pendiente más abajo.
- `private.house_prompt(club_id, period_key)` — 10 consignas fijas en SQL, índice
  determinista `hashtext(club_id || period_key)` (casteado a `bigint` antes de `abs()` para
  no desbordar en el valor más negativo de `int4`). `execute` revocado incluso a
  `authenticated`: el cliente nunca la llama directo.
- `public.get_club_round_state(club_id) returns table(period_key, day_index, holder_id,
  round_id, round_author, round_prompt, round_item_type, round_item_id, house_prompt)`
  (`SECURITY DEFINER`) — periodo y día ISO actuales, titular por rotación aritmética sobre
  miembros activos (`(semanas desde clubs.created_at) % nº miembros`), la ronda existente si
  la hay, y `house_prompt` (la consigna de la casa PENDIENTE de materializar, solo si
  `day_index >= 3` y aún no hay ronda). Puerta de membresía a mano (`is_club_member`) porque
  es `SECURITY DEFINER`.
- `public.ensure_club_round(club_id, prompt default null, item_type default null, item_id
  default null) returns uuid` (`SECURITY DEFINER`) — único camino de escritura. Con
  `prompt`: exige ser el titular si el periodo sigue libre; si ya hay ronda devuelve la
  misma solo cuando el autor coincide con quien llama, si no `round_already_open`. Sin
  `prompt`: materializa la consigna de la casa, solo desde el día 3, idempotente sin
  condición — la carrera entre dos respuestas simultáneas la resuelve el `unique`
  (`insert … on conflict do nothing` + relectura de la fila ganadora si perdimos).

**Verificado en dev (`tyvzpuhxfwxrnkcpzxyg`) el 2026-08-04** contra objetos reales
(`information_schema.columns`, `pg_policy`, `pg_trigger`, `pg_proc`, `pg_enum`), nunca
contra `list_migrations`: las 8 columnas, las 2 políticas, los 2 triggers, las 4 funciones
(`get_club_round_state` ya con las 9 columnas de salida, `house_prompt` incluida) y los 4
valores de enum, todos presentes y con la forma exacta del fichero de migración.

**Producción: APLICADA Y VERIFICADA el 2026-08-04** (`vmutcradmodhiltuohys`), en **una sola**
llamada con el fichero consolidado y **antes** de mergear el código — al revés la página de
todos los clubes habría reventado, porque `RoundBlock` llama a `get_club_round_state` en
cada render. Verificado contra objetos reales (`pg_class`, `pg_policy`, `pg_trigger`,
`pg_constraint`, `pg_enum`, `pg_proc`, `pg_proc.proacl`), **nunca contra
`list_migrations`**: tabla con RLS activa, las dos políticas (`select` de miembros y
`delete` de moderador+) y **ninguna** de `insert`/`update`, los dos triggers, las seis
restricciones, los cuatro valores de enum y las cinco funciones con `search_path` fijado —
las dos RPC públicas `security definer`, las dos de `private` no. Privilegios correctos:
`get_club_round_state` y `ensure_club_round` quedan en `{postgres, authenticated,
service_role}`, **sin `anon` ni `PUBLIC`**, y `club_now`/`house_prompt` solo en `postgres`.
Advisors de seguridad **66 → 68**: los dos nuevos son
`authenticated_security_definer_function_executable` para esas dos RPC, la misma categoría
ya aceptada para las otras 41 del proyecto; **ninguno** en la categoría `anon`, lo que
confirma que los `revoke` surtieron efecto.

El `drop function if exists` que precede a `get_club_round_state` fue un no-op en este
apply (prod no tenía la función); está ahí para el próximo cambio de columnas de salida.

Dato histórico de dev: la migración llegó allí en
**cuatro** entradas sucesivas, no tres — corregido aquí tras verificar
`supabase_migrations.schema_migrations` (el dato de partida de esta sesión decía tres):
`club_rounds` (tabla + RLS + triggers + los 4 valores de enum), `club_rounds_functions` (las
cuatro funciones, `get_club_round_state` todavía sin `house_prompt`),
`club_rounds_functions_fixes` (mismo día: corrige `ensure_club_round`, que devolvía la ronda
existente sin comprobar autoría cuando alguien proponía tarde — `round_already_open` no se
lanzaba nunca) y `club_rounds_house_prompt_column` (`drop function` + `create function` de
`get_club_round_state` para añadir la columna, obligado porque `create or replace` no puede
cambiar la lista de columnas de salida de una función `returns table`). El fichero que vive
en `supabase/migrations/20260803_club_rounds.sql` ya está consolidado en una sola pasada con
la forma FINAL: aplicarlo a prod tal cual, como fichero único, es correcto y no necesita
reproducir el `drop`+`create` — prod nunca pasó por la forma intermedia de
`get_club_round_state` que lo obligó en dev. Decisión de despliegue en `decisiones.md`
(2026-08-03).

**Pendiente, con issue:** el camino de la consigna de la casa no tiene cobertura
automática de test (depende del día real de la semana); `resolveTargetHrefs` toma
`targetType` como `string` en vez de una unión de tipos; faltan los avatares del titular y
de quién ya ha respondido. Detalle de cada una en las issues abiertas (ver `backlog.md`).

### 6.1.1 Huecos «Sin ronda» en el histórico — `list_club_round_weeks` (dev y prod, 2026-08-14)

Issue #403. `listRoundHistory` (`src/lib/clubs/rounds/history.ts`) listaba las últimas N
**rondas que existen**, no las últimas N **semanas de calendario**: una semana muerta
(nadie propuso, nadie respondió a la consigna de la casa — §2.4, sin fila hasta que alguien
la responde) desaparecía de la lista en vez de mostrar un hueco «Sin ronda» en su sitio
cronológico.

`public.list_club_round_weeks(p_club_id uuid, p_weeks int default 4) returns
table(period_key, round_id, author_id, prompt)` (`SECURITY DEFINER`, migración
`supabase/migrations/20260814_club_round_history_weeks.sql`) genera la serie de semanas ISO
**en SQL** (`generate_series` sobre `date_trunc('week', private.club_now())`, `left join`
a `club_rounds`) — nunca en TypeScript: es la misma razón por la que el periodo actual
tampoco se calcula ahí (decisión del 2026-08-03). `round_id` (y `author_id`/`prompt`) `NULL`
= esa semana no tiene ronda. Recortada a partir de la semana de nacimiento del club
(`date_trunc('week', timezone('Europe/Madrid', clubs.created_at))`, mismo cálculo que la CTE
`turno` de `get_club_round_state`) para que un club joven no enseñe huecos de semanas
anteriores a su propia creación. `SECURITY DEFINER` porque necesita llamar a
`private.club_now()` (revocada a `authenticated`); el gate de socio se pone a mano con
`is_club_member()`, igual que `get_club_round_state` — sin fila si quien llama no es socio
(silencio, no excepción; la puerta de verdad la pone la página).

`listRoundHistory` llama a esta RPC y traduce cada fila a `RoundHistoryEntry` (`prompt:
null` en los huecos); `getInteractionSummary` solo recibe los `round_id` no nulos, nunca uno
inventado para una semana sin fila real en `club_rounds`. `RoundHistory` pinta
`t("historyEmptyWeek")` («Sin ronda») en vez del prompt cuando es `null`, y omite el
recuento de respuestas en esa fila.

**Verificado en dev y prod contra objetos reales (`pg_proc`, nunca `list_migrations`)**:
función presente en `public`, `SECURITY DEFINER`, `language sql`, `search_path` fijado a
`''`; privilegios `EXECUTE` en `{postgres, authenticated, service_role}`, sin `anon` ni
`PUBLIC`. Comportamiento probado con clubes desechables (creados y borrados en la misma
sesión, sin dejar rastro): club antiguo con hueco a propósito en la semana -3 devuelve
exactamente ese patrón (`round_id` presente en -1/-2/-4, `NULL` en -3); club recién creado
(`created_at` = esta semana) devuelve **cero filas**, no huecos fantasma antes de existir;
llamar como no-socio (o sin sesión) también devuelve cero filas.

### 6.2b «Pensamiento»: tabla `thoughts` — SUPERSEDIDA y RETIRADA (dev y **prod**, 2026-08-09)

> (Antes numerada «6.2», chocando con «6.2 El planificador» de más arriba; renumerada a 6.2b el
> 2026-08-19 sin mover el resto de la numeración.)

> **⚠️ HISTÓRICO.** La tabla `thoughts` se **absorbió en `posts`** (§5.1) y se **eliminó de dev y
> prod el 2026-08-09** (migración `20260847`, `to_regclass('public.thoughts')` = null en ambos).
> Reverificado contra objetos reales de dev y prod el **2026-09-30** al revisar #552:
> `thoughts` sigue ausente y `posts` conserva SELECT de moderación. La regresión
> vigente `posts_rls.sql` comprueba el borrado de un post privado sin depender de
> la visibilidad RLS del administrador; PASS local con rollback.
> Un pensamiento es hoy un `posts` con `kind='thought'`. Los valores de enum muertos (`'thought'`
> en `target_kind`, `thought_commented`/`thought_liked` en `notification_type`) se dejan inertes
> (recrear el tipo es caro). Lo de abajo describe el modelo ORIGINAL, ya no vigente; se conserva
> por el *porqué*.

> Diseño completo en `docs/superpowers/specs/2026-08-06-pensamientos-post-design.md`. Esta
> sección documenta la Fase 2 (esquema); Fases 3-5 (feed como 6ª fuente, compositor
> dedicado, tarjeta/hilo con markdown-lite) y la Fase 6 (e2e + cierre documental) están
> **completas en este branch** — la feature funciona de extremo a extremo en dev. Migraciones
> `20260834_thoughts_enum_values.sql` (los tres valores de enum, en transacción propia —
> `ALTER TYPE … ADD VALUE` no puede usarse en la misma transacción que consume el valor) y
> `20260835_thoughts.sql` (tabla, trigger, RLS, grants). **Aplicada en PROD el 2026-08-07**
> y reverificada contra objetos reales: `to_regclass('public.thoughts')` no nulo,
> `enum_range(null::thought_anchor_type)` con los 5 valores, `'thought'` en `target_kind`,
> `thought_commented`/`thought_liked` en `notification_type`, 3 triggers, 4 policies con RLS
> activo, grants por columna idénticos a dev (5 con `INSERT`, 2 con `UPDATE`, 8 con `SELECT`)
> y `get_advisors(security)` sin ningún hallazgo nuevo sobre `thoughts`. El código que la usa
> se despliega al mergear el PR (migración-primero-luego-merge respetado).

Un **Pensamiento** es el primer contenido **autoral** del feed personal: hasta ahora
`getFeed` es fan-out on-read puro (toda tarjeta se deriva de una acción previa — alta de
pase, sesión, actividad de club…), y un Pensamiento existe solo porque alguien lo escribió.
Copia la forma de `club_activities`/`club_rounds`: tabla autoral que se engancha al feed y
al sistema de interacciones por la vía estándar.

`thoughts`: `id`, `user_id` (FK a `auth.users`, `on delete cascade`), `anchor_type`
(`thought_anchor_type`: `book|movie|series|saga|person`), `anchor_id` (uuid, **sin FK SQL**
— polimórfico sobre cinco tablas distintas, misma renuncia pragmática que `saga_items`; la
integridad la garantiza `createThought` resolviendo el ancla antes del insert, Fase 4),
`body` (`char_length` 1..2000), `is_spoiler` (default `false`), `created_at`, `updated_at`
(trigger `thoughts_set_updated_at` → `set_updated_at()`). Dos índices:
`thoughts_user_id_created_at_idx` (feed por autor) y `thoughts_anchor_idx (anchor_type,
anchor_id)` (para «pensamientos sobre esta entidad», superficie de lectura fuera de v1).

**`interaction_targets` gana la clase `thought`** (`target_kind`, 9→10 valores) vía el
trigger resolutor `private.sync_thought_interaction_target()` (`after insert on thoughts`,
mismo patrón que `sync_club_round_interaction_target`): `owner_id = user_id`, audiencia
`profile`/`user_id` (igual que `pass`/`progress_session` — visible a quien pueda ver el
perfil del autor, sin alcance de club), `commentable`/`reactable` = `true`, y los dos
valores nuevos de `notification_type` (`thought_commented`, `thought_liked` — nombrados
como el resto de pares `<entidad>_commented`/`<entidad>_liked`, no como el borrador inicial
de la spec). El `href` apunta a la ficha del ancla (un pensamiento no tiene página propia,
igual que `progress_session` usa la página del ítem): `/libro/`, `/pelicula/`, `/serie/`,
`/saga/` o `/persona/` + `anchor_id`. `thoughts_cleanup_social_target` (`after delete`) usa
el `private.cleanup_social_target('thought')` genérico: cascada de target, comentarios,
reacciones y avisos; `content_reports` conserva snapshot con `target_deleted_at`.

RLS: `select` con `can_view_profile(user_id)` (mismo criterio que las demás fuentes del
feed); `insert`/`update` solo el dueño (`user_id = auth.uid()`); **`delete` el dueño O un
admin global** (política `thoughts delete own or moderate` → `private.can_moderate_target(
'thought', id)`, que para un pensamiento —audiencia `profile`, sin club— resuelve a
autor+admin; se añadió la rama `'thought'` a `private.social_target_owner_id`, cerrando
#525 — migración `20260836_thoughts_delete_moderate.sql`, **aplicada en dev el 2026-08-07 y
en PROD el 2026-08-07**, verificada contra `pg_policy`/`pg_get_functiondef`). Sin política
de club porque un pensamiento no tiene una. Matriz mínima en
`supabase/tests/thoughts_rls.sql` (patrón de `social_phase1_interaction_targets.sql`):
dueña inserta/ve el suyo, un tercero sin relación de follow no lo ve (ni el target
canónico), un seguidor aceptado lo ve y puede comentarlo por la vía canónica, un no-dueño
no puede escribirlo (RLS filtra la fila, no lanza excepción) y borrarlo se lleva en cascada
el target y sus comentarios. Las cinco aserciones pasaron en dev el 2026-08-06.

**Grants por columna (#375, DRIFT-CHECK superficie 6):** `id`/`created_at`/`updated_at`
generadas (sin grant de escritura); `user_id`/`anchor_type`/`anchor_id` inmutables tras el
insert (grant de `INSERT`, no de `UPDATE`); `body`/`is_spoiler` editables. La superficie 6
corrida en dev el 2026-08-06 confirma `thoughts` con 8 columnas / 5 con `INSERT` / 2 con
`UPDATE` — el mismo patrón intencionado que `passes`/`progress_sessions`, no un hueco.

**Verificado en dev el 2026-08-06** contra objetos reales, nunca contra `list_migrations`:
`to_regclass('public.thoughts')` no nulo, `enum_range(null::thought_anchor_type)` con los
cinco valores, `'thought'` presente en `enum_range(null::target_kind)`, y `get_advisors`
(seguridad) sin ningún hallazgo nuevo sobre `thoughts`.

**Tipos TS:** `database.types.ts` regenerado y acotado a las adiciones de esta fase (el
regen completo arrastraba reformateos y drift preexistente ajeno — comentarios a mano en
RPCs de eventos de club, orden de funciones — que se descartó a propósito). Como
`NotificationType`/`TargetType` en `src/lib/social/` son uniones literales manuales, no
inferidas del esquema, ampliar el enum de la BD sin ampliarlas rompía `tsc` de inmediato
(`interaction-actions.ts`, `interaction-targets.ts`): se añadió `"thought"` a `TargetType` y
`"thought_commented"`/`"thought_liked"` a `NotificationType` (+ sus entradas obligatorias en
`NOTIFICATION_TYPE_KEY` y en `NOTIFICATION_CATEGORY` de `src/lib/push/types.ts`, categoría
`social` — mismo criterio por contenido que `review_commented`/`activity_liked`). Las
claves de copy (`thoughtCommented`/`thoughtLiked`) ya tienen cadena en `messages/es.json`
desde que la Fase 5 (tarjeta e hilo) las dispara de verdad — huérfanas solo mientras no
existía compositor ni hilo de comentarios de Pensamientos.

**Fuera de alcance v1** (documentado en la spec; issues abiertas en Fase 6 — ver
`backlog.md`): «pensamientos sobre esta entidad» en la ficha del ítem/saga/persona (el
índice `thoughts_anchor_idx` ya está listo para esa lectura); edición/borrado desde la
tarjeta más allá de lo que ya permite la RLS; una sola ancla por pensamiento en v1.

**Fase 6 (2026-08-07, SOLO EN DEV):** e2e `e2e/thoughts.spec.ts` — publicar anclado a un
libro de biblioteca con spoiler y `**negrita**`, comentar, reaccionar con 🔥 en post y
comentario, recargar y comprobar que persiste; repite el anclaje (solo el chip) con saga y
persona. Spec escrita y committeada; **no se pudo ejecutar en este entorno** (worktree sin
`.env.local`: faltan `NEXT_PUBLIC_SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY`/`TEST_USER_*`,
y `.claude/launch.json` apunta a un `dev.cmd` en `D:\` que no existe en esta máquina — el
`next dev` de Playwright arranca pero cada ruta revienta al crear el cliente de Supabase).
Queda como entregable ejecutable por quien tenga esas credenciales, no como verificación ya
hecha.

### 6.3 Tipos de evento: `club_event_type` + `config` por tipo (dev y **prod**, 2026-08-09)

> Diseño en `docs/superpowers/specs/2026-08-09-tipos-de-evento-design.md`. Migraciones
> `20260840_club_event_type_enum.sql`, `20260841_club_event_type_column.sql` y
> `20260842_club_event_typed_rpcs.sql`, **aplicadas y verificadas en dev** el 2026-08-09 y
> **en prod**: al aplicar `20260852` el 2026-08-12 se comprobó contra `pg_proc` que el
> `create_club_event` vivo de producción ya era la versión de `20260842`, con
> `p_event_type`/`p_config` (ver el delta 2026-08-12 en el historial).

Un evento (§6, `kind='evento'`) deja de ser un único formato: gana un discriminador
`event_type` y usa el `config` jsonb —ya opaco a la BD para toda actividad, §6— para los
campos propios de cada tipo, sin columnas por subtipo ni actividad nueva. Decisión de forma
en `decisiones.md` (2026-08-09).

**Enum y columna:**

| Qué | Detalle |
|---|---|
| `club_event_type` (enum) | `encuentro \| lanzamiento \| fecha_destacada`, en su propia transacción (`20260840`) — mismo motivo que `activity_kind` en 2026-07-22: Postgres prohíbe usar un valor de enum recién creado en la misma transacción que lo crea. |
| `club_activities.event_type` | `club_event_type NOT NULL DEFAULT 'encuentro'` (`20260841`). El DEFAULT hace el backfill gratis para los eventos existentes (todos eran Encuentro, lo único creable hasta hoy), **pero se aplica a la tabla entera**: un `buddy_read`/`tierlist`/`list_challenge`/`criteria_challenge` también recibe `event_type = 'encuentro'` sin que signifique nada — la app trata `eventType` como significativo SOLO cuando `kind='evento'`; el mapper de `ClubActivity` (`src/lib/clubs/activities/core.ts`) lo devuelve `null` para los demás kinds. |
| Grant | Por columna, idéntico a `modality`: `SELECT`/`INSERT`/`UPDATE`/`REFERENCES` para `anon`, `authenticated` y `service_role` (issue #375, DRIFT-CHECK superficie 6). |

**Forma de `config` por tipo** (opaca a la BD; tipada y validada en TS por
`parseEventConfig`, `src/lib/clubs/activities/event-types.ts` — tolerante a formas viejas o
corruptas para que un jsonb raro no reviente una ficha):

```jsonc
// encuentro → sin config; usa las columnas ya existentes (location/modality/online_url/…)
{}

// lanzamiento
{
  "item":        { "itemType": "book" | "movie" | "series", "itemId": "<uuid catálogo>" },
  "releaseType": "estreno_temporada",   // vocabulario por medio, event-release-types.ts
  "platform":    "netflix",             // opcional, solo movie/series
  "region":      "España",              // opcional, texto libre
  "allDay":      true
}

// fecha_destacada
{
  "relations": [
    { "kind": "item",     "itemType": "book", "itemId": "<uuid>" },
    { "kind": "activity", "activityId": "<uuid de club_activities del MISMO club>" }
  ],
  "allDay": true
}
```

`config.item` y `config.relations[].itemId` son referencias polimórficas **sin FK** al
catálogo (mismo trato que `passes`, §3): `forbid_delete_with_passes` NO las cubre, así que
borrar la obra puede dejar la referencia colgando — el display degrada con gracia (omite la
relación irresoluble), pero el ref queda muerto (issue
[#546](https://github.com/borjar20/Biblioshare/issues/546), `tipo:deuda`).
La fusión `merge_book_into` sí repunta ambos formatos desde #875; el borrado
ordinario y la falta de FK siguen siendo el alcance pendiente de #546.

**«Todo el día» (hora opcional) y el cambio de comportamiento de Encuentro:**
`create_club_event`/`update_club_event` (`20260842`, `DROP`+`CREATE` como ya usaba la firma
de 10 argumentos — no overload, para que el bundle anterior siga resolviendo por defaults)
ganan `p_event_type` (solo en `create`; `update` lee el tipo de la fila y no lo cambia) y
`p_config jsonb`. `p_starts_time` es **opcional en todos los tipos**, pero el default sin hora
DIFIERE por tipo: en **Lanzamiento/Fecha destacada** una hora ausente hace el evento de «todo
el día» — `starts_at` se ancla a `00:00` en `p_timezone` del día `starts_on` y `config.allDay =
true` registra el hecho para el display (no se puede derivar de forma fiable de `starts_at`,
porque medianoche es una hora legítima). Los renderizadores reciben el booleano `allDay` ya
calculado por los loaders, nunca leen `config` crudo.

**Encuentro conserva el comportamiento heredado: la hora es opcional y sin ella se asume las
19:00** (`coalesce(p_starts_time, '19:00')` en `create`; en `update`, la hora vieja de la fila o
19:00). Es el mismo default que usó el backfill de §6.1 al añadir `starts_at`, y **no hay guarda
`starts_time_required`**: un Encuentro sin hora sigue siendo válido, como antes de los tipos de
evento. Encuentro nunca es «todo el día» (siempre tiene una hora, real o asumida).

**Aplicado y verificado en dev** el 2026-08-09 contra objetos reales: `pg_proc` devuelve una
sola firma por nombre de `create_club_event`/`update_club_event` (12 y 11 argumentos), la
firma de 10 argumentos anterior ya no existe, `to_regtype('public.club_event_type')` no es
nulo, y `information_schema.column_privileges` para `event_type` es idéntico al de
`modality`. **En producción desde antes del 2026-08-12**: su `create_club_event` vivo es la
versión con `p_event_type`/`p_config` (verificado contra `pg_proc` al aplicar `20260852`).

### 6.4 Progreso en lote de la pestaña Actividades: `get_activities_progress()` (DEV Y PROD, 2026-08-12)

> Spec: `docs/superpowers/specs/2026-08-12-actividades-club-rediseno-design.md` (D3). Migración
> `20260853_activities_progress.sql`. Decisión de forma en `decisiones.md` (2026-08-12).

RPC `stable security definer` que calcula el progreso de N actividades **en una sola
consulta** — antes la pestaña Actividades no podía enseñar progreso en la lista de tarjetas
porque hubiera hecho falta una llamada por tarjeta. Firma:

```sql
get_activities_progress(p_activity_ids uuid[])
returns table (
  activity_id uuid, kind text,
  collective_done int, collective_total int,
  viewer_done int, viewer_total int,
  participants int
)
```

**Gate: `is_club_member(club_id)`** — deliberadamente MÁS ANCHO que el de
`get_list_challenge_progress` (`is_activity_participant`): la tarjeta de progreso la ve
**todo el club**, no solo quien participa, porque el número colectivo («6 de 9 han
terminado») es justo la señal que ayuda a decidir si unirse. Es el mismo criterio que ya
regía los checkpoints de `buddy_read` (visibles a todo el club, no solo a participantes). Lo
que NO se ensancha es el detalle: la función devuelve exclusivamente **contadores
agregados**, nunca quién ha completado qué, y `viewer_done`/`viewer_total` son siempre del
propio `auth.uid()` del llamante, jamás de un tercero.

Cálculo por `kind` (CTEs `buddy`/`list`/`tier` de la migración):

- **`buddy_read`**: `collective_done` replica el «hito seguro del grupo» que ya calcula
  `getActivityCheckpoints` (`checkpoints.ts:112`) — el MÍNIMO, entre participantes, del
  MÁXIMO `order` alcanzado por cada uno (+1 porque `order` es 0-based; -1/nadie llegado da
  0). Se replica esa definición exacta, no una parecida, para que no aparezcan dos números
  distintos con el mismo nombre en dos pantallas. `viewer_done` cuenta los
  `club_activity_checkpoint_reads` propios.
- **`list_challenge`**: mismo criterio de «completado» que `get_list_challenge_progress` —
  modo `window` exige `finished_on` dentro de `activity_window()`; modo `any` exige el pase
  activo y `completed`, sin mirar fechas.
- **`tierlist`**: «ha votado» = al menos una fila propia en `club_activity_placements`;
  colocar un solo ítem cuenta como haber empezado, no como haber terminado la tierlist.

**`evento` y `criteria_challenge` quedan fuera de la CTE `visibles`, a propósito**
(`kind not in ('evento', 'criteria_challenge')`): `evento` no es participativo y no tiene
progreso (§6); `criteria_challenge` sí lo tiene, pero su conteo depende del criterio
(género/saga) evaluado sobre el catálogo y **no es una consulta** — vive en
`countForChallenge` (`src/lib/challenges/match.ts`). Reescribirlo en SQL sería un segundo
motor de conteo que puede divergir del que ya usa la ficha de la actividad; la capa de app
(`getActivitiesProgress`, `src/lib/clubs/activities/progress.ts`) resuelve esas actividades
con el motor que ya existe, una llamada por actividad, acotado al grupo «En curso». Esa
misma función de app documenta en cabecera que **nada de esta cadena lleva `use cache`**:
`viewer` depende de `auth.uid()`, así que una entrada compartida serviría el progreso de un
miembro a otro (regla #437 de `AGENTS.md`).

**Aplicada y verificada en DEV y en PRODUCCIÓN el 2026-08-12** contra objetos reales
(`pg_proc`: `prosecdef=true`, `provolatile='s'`, `proconfig=search_path=public`; ACL
`authenticated/postgres/service_role`, **sin `anon`**), nunca contra `list_migrations`.

En dev, la aritmética se verificó con datos sintéticos sembrados en una transacción con
`rollback` —incluido el caso que distingue el «mínimo de los máximos» de un `max` mal puesto:
con A en el último hito y B sin leer nada, `collective_done` debe dar **0**, no el total—.

En producción se comprobó con datos reales: sin sesión devuelve **cero filas** (el gate no deja
pasar nada al rol de servicio), y con sesión simulada de un miembro real devuelve solo la
actividad de SU club, con números coherentes contra los conteos crudos (`buddy_read` de 4
hitos: colectivo 2/4, del viewer 4/4, 2 participantes). Las actividades de otro club dan
`is_club_member = false` y no devuelven fila.

El advisor de seguridad la marca con un WARN `authenticated_security_definer_function_executable`.
Es **intencionado**: la función existe justo para dar a un miembro autenticado un agregado que
la RLS no le dejaría calcular, y el WARN lo comparten las demás RPC `security definer` del
proyecto. Lo que sí importaba —no aparecer bajo `anon_security_definer_function_executable`— se
verificó y no aparece.

### 6.5 Editar título, descripción y fechas de una actividad ya creada: `update_activity_details` (DEV Y PROD, 2026-08-12)

> Spec: `docs/superpowers/specs/2026-08-12-editar-actividades-design.md`. Migración
> `supabase/migrations/20260854_update_activity_details.sql`. Issue #596. Decisiones de forma
> en `decisiones.md` (2026-08-12).

RPC `security definer`, firma:

```sql
update_activity_details(
  p_activity_id uuid, p_title text, p_description text,
  p_starts_on date, p_ends_on date
) returns void
```

Edita **`title`, `description`, `starts_on` y `ends_on`** de la cabecera de una actividad de
club. Es la primera escritura de cliente sobre esa cabecera (`club_activities` no tiene
política UPDATE, a propósito, desde `20260713_club_activities.sql:196`).

**Quién:**

- **Moderador+ del club, siempre.**
- **El creador que no modera, SOLO mientras la actividad está en `proposed`.** Mientras nadie
  la ha aprobado, la actividad es de quien la propuso; en cuanto el club la activa hay gente
  apuntada y progreso contándose, así que pasa a ser un compromiso del club y la gobierna la
  moderación — el creador que no modera deja de poder corregir hasta una errata de su propio
  título. Justificación completa en `decisiones.md` (2026-08-12).

**Hasta cuándo:** `proposed` y `active`. **`finished` y `archived` quedan CONGELADAS**
(`dates_frozen`): la ventana `starts_on..ends_on` alimenta `activity_window()`, que decide qué
lecturas cuentan en los retos, y mover esa ventana en algo ya terminado reescribiría el
historial de quién completó qué.

**Los eventos (`kind = 'evento'`) quedan fuera** (`use_update_club_event`): ya tienen
`update_club_event` (§6), que además maneja hora, zona, modalidad y enlace. Dos RPC
escribiendo los mismos campos divergirían en silencio en cuanto una de las dos se olvidara de
actualizar.

Códigos de error, en el orden en que la función los evalúa (el orden es diseño, no casualidad
— ver el fallo de seguridad más abajo):

1. `forbidden` — **el gate de rol, y va PRIMERO** (#129, ver abajo). No eres el creador ni
   moderador+ del club dueño. Con la fila inexistente, `v_club_id` y `v_created_by` son nulos,
   así que también cae aquí: quien no está autorizado recibe `forbidden` y **no aprende nada**,
   ni si el uuid existe ni de qué tipo es.
2. `not_found` — la fila no existe. **Inalcanzable hoy**, precisamente porque el gate va antes:
   se conserva como guarda defensiva, igual que en las cuatro funciones hermanas de
   `20260831`. Si algún día el gate deja de cubrir el caso nulo, esto lo recoge.
3. `forbidden` (segunda vez) — eres el creador pero NO moderador, y la actividad ya no está en
   `proposed`. Va antes que `dates_frozen` a propósito: si no, quien intente editar una
   finalizada sin permiso creería que el problema es el momento, cuando además le falta el
   permiso.
4. `use_update_club_event` — es un evento. Solo se revela **después** de autorizar.
5. `dates_frozen` — estado `finished`/`archived`.
6. `title_required` — título vacío tras `btrim`.
7. `invalid_range` — `p_ends_on < p_starts_on` (solo se rechaza la ventana INVERTIDA; una
   fecha de fin en el pasado es válida — cerrar hoy una lectura con la fecha en que de verdad
   terminó es un uso normal).

**Consecuencia para la interfaz:** quien no puede ver la fila por RLS recibe `forbidden`, NO
`not_found`. Un formulario que traduzca `not_found` como «esta actividad ya no existe» está
escribiendo un mensaje que nadie verá.

**Fallo de seguridad corregido antes de aplicar en ningún sitio real (commit `eec82b0e`):**
la primera versión del código comprobaba el permiso (código 3) DESPUÉS de revelar si la fila
existía (código 1) y de qué `kind` era (código 2). Como es `security definer`, cualquier
`authenticated` que no fuera miembro del club podía distinguir por el código de excepción
devuelto si un uuid existía y si era un evento — fuga de información, no de escritura. **Era
una REGRESIÓN de algo ya arreglado en este repo**: `20260831_club_activity_role_gate_first.sql`
(issue #129) corrigió exactamente este patrón en `update_club_event`, `set_club_event_state`,
`finish_club_activity` y `archive_club_activity`. El plan de esta RPC lo reintrodujo sin
querer. Se corrigió copiando ese mismo patrón: el gate de rol (`v_created_by <> auth.uid() and
not v_is_mod`) va PRIMERO, con `coalesce(...)` para que un creador NULL (fila inexistente) no
cuele por un `null = auth.uid()` que da NULL en vez de `false`. **Regla que queda para
cualquier RPC nueva sobre `club_activities`: el gate de rol va PRIMERO, siempre** — leer
`20260831_club_activity_role_gate_first.sql` antes de escribir la siguiente.

**Aplicada y verificada en DEV y en PRODUCCIÓN el 2026-08-12**, con la versión corregida
(gate de rol primero, commit `eec82b0e`). En prod: `prosecdef=true`,
`proconfig=search_path=public`, ACL `authenticated/postgres/service_role` **sin `anon`**,
verificado contra `pg_proc` y nunca contra `list_migrations`.

Los tres casos que motivaron el arreglo se corrieron **contra producción**, y fue la primera
ejecución real del cuerpo corregido en cualquier entorno. Los tres dan `forbidden`, y los tres
desde el **primer** gate (línea 27 de la función), que es lo que se estaba comprobando:

- extraño al club + actividad normal existente → `forbidden`
- extraño al club + actividad `evento` existente → `forbidden` (aquí estaba la fuga: antes
  daba `use_update_club_event` y le revelaba el `kind` a quien no podía ni ver la fila)
- extraño al club + uuid inexistente → `forbidden`

Si alguno diera un código distinto, la fuga seguiría. En dev se comprobó el tercero, que es el
que distingue la versión corregida de la vieja (antes daba `not_found`).

**Trampa al montar esta prueba, para quien la repita:** el primer intento usó un usuario que
resultó ser **owner** del club dueño del evento, así que recibió `use_update_club_event` — y
eso es correcto, no una fuga. Hay que asegurarse de que el usuario simulado NO tiene membresía
en el club de la actividad; en prod no había ninguno, así que se simuló la sesión con un uuid
que no pertenece a nadie (al gate le da igual quién seas: comprueba la membresía).

## 7. Sagas

`sagas` es **jerárquica** (`parent_saga_id`): las subsagas son sagas reales anidadas.
`saga_items` da la pertenencia (multi-membresía, con `is_primary`). El «Mapa de lectura» que ve el
lector se DERIVA de la curación (§7.7): las tablas `saga_nodes`/`saga_edges` y la función
`save_saga_graph` que antes lo guardaban a mano **ya no existen** — retiradas por completo en la
fase 3 (§7.7, `20260729_drop_saga_graph.sql`, aplicada a dev y a producción el 2026-07-27).

**⚠️ El progreso de una saga ya NO depende del orden — regla vigente desde el 2026-07-25/26
(fase 1 del orden unificado, §7.4).** Hasta entonces el denominador *era* el orden principal:
`createMainOrder` (`src/lib/sagas/main-order.ts`) producía una lista y `computeProgress` contaba
sobre ella. Ahora el denominador sale de la **pertenencia**: `countedKeys`
(`src/lib/sagas/progress.ts`) cuenta, deduplicadas por `item_type:item_id`, las obras del
subárbol que **no** estén marcadas `optional` (ver §7.4 para el modelo completo). `main-order.ts`
se queda solo con la **ordenación para pintar** (timeline, expansión de bloques dentro de un
itinerario) — ninguna suma cuelga ya de él.

Acoplar el denominador a la curación produjo cuatro fallos con una sola causa, que este cambio
cierra por construcción en vez de parchear uno a uno: **#91** (la regla estaba duplicada; el
hero decía 2/7 donde la card decía 2/5), **#170** (nodos huérfanos: contaban en el denominador
pero no se pintaban, así que el avance no podía llegar nunca al 100%), **#185** (`main-order.ts`
tenía dos ramas que se contradicen — con grafo, lo no numerado no cuenta; sin grafo, cuenta
todo — y la rama que esta misma sección documentaba aplicaba a 1 saga de 70) y el **0/0 de
Mundodisco** (26 nodos sin `order_no` → orden principal vacío → hero sin progreso y timeline
vacío, con miembros reales de sobra).

La exclusión de nodos huérfanos que introdujo #170 **sigue viva**, pero desde la fase 1 solo
afecta a la **presentación** (qué se pinta en el timeline/grafo), nunca al número: la asimetría
de #185 en la ORDENACIÓN (no en el cómputo) sigue sin resolver y queda abierta como issue — ya no
puede descuadrar el progreso porque el progreso no la mira.

**Columnas de `saga_items`** (verificado contra `information_schema.columns` de prod el
2026-08-06; el doc solo las tenía en prosa dispersa —`role` en §7.3, `placement` en §7.4,
`optional` en §7.10— y reconstruirlas obligaba a perseguir tres `ALTER`):

| columna | tipo | null | default | notas |
|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | |
| `saga_id` | `uuid` | NO | — | |
| `item_type` | `item_type` (enum) | NO | — | |
| `item_id` | `uuid` | NO | — | |
| `position` | `integer` | SÍ | — | hueco en la secuencia curada |
| `created_at` | `timestamptz` | NO | `now()` | |
| `is_primary` | `boolean` | NO | `false` | membresía principal (multi-membresía) |
| `role` | `saga_item_role` (enum) | SÍ | — | §7.3, issue #167 |
| `placement` | `saga_placement` (enum) | SÍ | — | `fijo`/`libre`, §7.4 |
| `optional` | `boolean` | NO | `false` | §7.10, opcionales saltables |

Unique vigente: `(saga_id, item_type, item_id)` (`saga_items_saga_item_key`) — el antiguo
`saga_items_item_key` sobre `(item_type, item_id)` se retiró al abrir la multi-membresía.

### Seguir sagas: `saga_follows` (dev y prod desde julio de 2026)

Seguir una saga es un **follow explícito**, no derivado de tener pases de sus obras:
`saga_follows` (`user_id`, `saga_id`, `created_at`; PK compuesta `(user_id, saga_id)`, FKs
con `on delete cascade`, índice por `saga_id`; migración `20260719_saga_follows.sql`).
RLS solo-dueño: una única política `for all` con `auth.uid() = user_id`, patrón
`collections`. Alimenta el botón «Seguir esta saga» del hero, la pestaña **Sagas de
Colección** y el índice `/sagas`.

### 7.1 Escritura de `saga_items` (issue #169)

`saga_items` tuvo el INSERT abierto a cualquier `authenticated` **a propósito**, porque el
enriquecimiento automático de colecciones TMDB escribe con el cliente del usuario al abrir
una ficha. Desde `20260722_saga_items_rls_hardening.sql` ese camino pasa por dos funciones
`SECURITY DEFINER` **acotadas a sagas TMDB** (`source = 'tmdb'` y `tmdb_collection_id` no
nulo) y las tres operaciones de escritura exigen ya `collaborator`:

| función | qué hace |
|---|---|
| `link_tmdb_saga_item(p_saga_id, p_item_id)` | alta de una película en su colección; resuelve `is_primary` y el reintento ante carrera |
| `sync_tmdb_saga_items(p_saga_id, p_items)` | rellenado perezoso: **solo inserta lo que falte**; una fila que ya existe no se toca (ni `position` ni `placement`) — ver §7.4b |

**Aplicada en dev y en prod el 2026-07-22**, en ese orden y con el código ya desplegado
(deployment `dpl_3eLcrm…`, commit `76e1bbf`): cerrar el INSERT con el código viejo en pie
habría roto la hidratación TMDB para los usuarios sin rol. Verificado contra `pg_policies` y
`pg_proc` en ambos entornos, no contra `list_migrations` — mismo `md5` del cuerpo normalizado
en dev y prod, `prosecdef`, `search_path` y ACL correctos (sin `anon`).

**El cuerpo de `sync_tmdb_saga_items` se reemplazó — `create or replace` — en
`20260726_saga_items_placement_writers_fix.sql` (§7.4), en dos revisiones sobre el mismo fichero:
la primera (23514) hizo que el `INSERT`/`ON CONFLICT` fijara `placement='fijo'` siempre que
`position` no fuera nulo, tanto en el alta como en la actualización — pero eso todavía dejaba el
`ON CONFLICT ... DO UPDATE` pisando `position`/`placement` de cualquier fila existente sin
condición. `link_tmdb_saga_item` no tenía el mismo problema (nunca escribe `position`) y se dejó
sin tocar. **Este `create or replace` está aplicado en dev y en prod (2026-07-26)** — mismo estado pendiente que el resto de
§7.4, no un despliegue independiente: el `md5` del cuerpo normalizado YA NO coincide entre dev y
prod hasta que el orquestador aplique esta migración.

#### 7.1b La curación manual gana sobre el sync de TMDB (2026-07-26)

**Bug**: `populateTmdbCollection` (`src/lib/sagas/get-saga.ts`) se dispara al abrir la ficha de
CUALQUIER saga TMDB, para cualquier lector (no hace falta ser curador). Si una fila ya existía en
`saga_items`, tanto `planCollectionSync` (`src/lib/sagas/collection-sync.ts`, comparaba solo
`position`) como el `ON CONFLICT ... DO UPDATE` de `sync_tmdb_saga_items` la trataban como
corregible, así que una curación manual (p. ej. marcar una película como `placement='libre'` →
`position=NULL`) se revertía sin avisar en cuanto alguien visitaba la ficha. Reproducido en dev
con «Matrix - Colección»: curar Matrix 1 a `position=null, placement=libre` y abrir la ficha lo
devolvía a `position=1, placement=fijo`.

**Decisión del dueño del producto**: la curación manual gana. **Regla**: el sync SOLO rellena
huecos (altas nuevas); una fila que ya existe en `saga_items` no se toca, ni en `position` ni en
`placement`, la traiga o no `p_items`.

**Dónde se implementó (los dos escritores, por separado y con razón)**:
- **RPC `sync_tmdb_saga_items`** (`20260726_saga_items_placement_writers_fix.sql`, revisión
  2026-07-26): `ON CONFLICT ... DO NOTHING` en vez de `DO UPDATE`. Es la barrera real — función de
  BD, `SECURITY DEFINER`, y la única que protege también a un cliente desplegado con la lógica
  vieja (el arreglo surte efecto sin esperar deploy de código).
- **`planCollectionSync`** (`src/lib/sagas/collection-sync.ts`): ya no calcula `toUpdate` en
  absoluto — el tipo `CollectionSyncPlan` solo tiene `toInsert`. No tiene sentido que el cliente
  pida una corrección que la RPC va a ignorar.

**Consecuencia asumida y deliberada**: si TMDB reordena una colección más adelante, ese reorden ya
NO se propaga a las filas existentes de `saga_items` — ni siquiera a las que nunca tocó un
humano, porque no hay forma fiable de distinguir "nunca curada" de "curada a propósito". Ver
también `docs/requirements/decisiones.md`.

### 7.2 Itinerarios de lectura: `saga_routes` / `saga_route_entries` / `saga_route_choices`

Un **itinerario** es una secuencia curada (opcionalmente parcial) de obras y bloques-subsaga
dentro de una saga. Tres tablas:

- `saga_routes` — metadatos de la ruta curada (`slug`, `name`, `summary`, `position`). Los
  slugs `lectura` y `publicacion` están RESERVADOS (`saga_routes_slug_not_reserved`): esas dos
  son **sintéticas**, se calculan sobre el grafo/orden principal y no tienen fila aquí — una
  fila para ellas sería una segunda fuente de verdad que resincronizar en cada edición del
  grafo (la familia de fallo del issue #91).
  - **`is_reading_order`** (boolean, `not null default false`; fase 4, 2026-07-28) — el curador
    DESIGNA cuál de sus itinerarios ocupa el puesto y la etiqueta de «Orden de lectura» en la
    ficha; con uno designado, la ruta sintética `lectura` deja de ofrecerse. **Uno como mucho por
    saga**, y lo impone el unique parcial `saga_routes_reading_order_key` (`saga_id`
    where `is_reading_order`). La fila **NO se renombra** en BD: la etiqueta la pone
    `buildRouteList` — `saga_routes.name` no tiene unique, así que renombrarla dejaría dos chips
    con el mismo texto en cuanto alguien la desdesignara. Sin backfill a propósito: designar
    cambia la vista POR DEFECTO de esa saga y no se hace en nombre del curador.
- `saga_route_entries` — los pasos: `route_id`, `position` (único por ruta), **XOR**
  `(item_type, item_id)` / `child_saga_id` (una obra o un bloque-subsaga, nunca los dos), y
  `note` (`text` nullable, `CHECK (note is null or char_length(note) <= 200)`, la nota del paso;
  una cadena vacía `''` cuenta como sin nota, ver `count-route-entries.ts`). Columnas reales en
  prod: `id`, `route_id`, `position`, `item_type`, `item_id`, `child_saga_id`, `note`, `created_at`.
  Guardado por **full-replace atómico** vía RPC `save_saga_route(p_route_id, p_entries)`
  (`SECURITY DEFINER`, gate `collaborator+` interno) — nunca se escribe fila a fila desde el
  cliente. **Desde el 2026-07-29 (issue #176, `20260809_save_saga_route_valida_subarbol.sql`,
  dev y prod) la RPC valida también la PERTENENCIA**: calcula el subárbol de la saga en
  servidor (recursiva sobre `sagas.parent_saga_id`, partiendo de `saga_routes.saga_id` — la
  saga real de la ruta, no la que diga el cliente) y rechaza con `foreign block` un
  `child_saga_id` que no esté en él (o que sea la propia saga) y con `foreign item` una obra
  que no pertenezca a ninguna saga del subárbol. Antes esa comprobación vivía SOLO en
  `validateRouteDraft`, contra un `descendantIds` que llegaba del cliente: se validaba
  contra un dato que el atacante controla. `validateRouteDraft` sigue existiendo y sigue
  siendo optimista (da mensajes concretos en el editor sin roundtrip), pero ya no es la
  única. Verificado sobre los datos reales antes de endurecer: **cero** entradas fuera del
  subárbol en dev y en prod, así que no rompe ningún itinerario existente.
- `saga_route_choices` — preferencia del LECTOR (qué ruta ha adoptado para esa saga), por
  `slug` no por `route_id` (así una ruta borrada degrada sola al orden por defecto). RLS
  solo-dueño, **sin** gate de rol: es preferencia personal, no curación.

**`saga_route_entries_item_key` / `saga_route_entries_child_key`** (Task 9, 2026-07-22):
uniques **parciales** — `(route_id, item_type, item_id) WHERE item_id IS NOT NULL` y
`(route_id, child_saga_id) WHERE child_saga_id IS NOT NULL` — que impiden repetir la misma obra
o la misma subsaga dentro de un itinerario. Mismo patrón que protegía `saga_nodes` cuando esa tabla
aún existía (`saga_nodes_item_key` / `saga_nodes_child_key`; la tabla se retiró por completo en la
fase 3, §7.7). Sin ellos, dos pasos idénticos colisionaban en
la key de React del editor y el estado de plegado se asociaba al bloque equivocado; la Task 1
omitió este par al crear la tabla. `validateRouteDraft` (`src/lib/sagas/validate-route-draft.ts`)
ya rechaza duplicados en el borrador, así que esta garantía es la del esquema, no la única.

**Aplicadas en dev y en prod el 2026-07-22.** Las dos migraciones de itinerarios
—`20260723_saga_routes.sql` (crea `saga_routes` / `saga_route_entries` / `saga_route_choices` y la
función `save_saga_route`) y `20260723_saga_route_entries_uniques.sql` (los dos uniques parciales
de arriba)— se aplicaron a prod **antes** de mergear la rama. Verificadas contra los objetos
reales en ambos entornos (`pg_tables`, `pg_policies`, `pg_indexes`, `pg_proc`), no contra
`list_migrations`: 3 tablas, 5 políticas, 2 índices únicos parciales, y el mismo `md5` del cuerpo
normalizado de `save_saga_route` en dev y prod, con `prosecdef` correcto.

Ambas son **puramente aditivas**: crean tablas, índices y una función nuevos, sin
`ALTER`/`DROP`/`REVOKE` sobre ningún objeto existente. A diferencia del caso de #169 (§7.1), no
tenían dependencia de orden con el despliegue del código — de hecho, si el código hubiera llegado
antes, `getSagaRoutes`/`getRouteChoice` desestructuran `{ data }` e ignoran `error`, así que las
tablas ausentes habrían degradado a `[]`/`null` y la feature simplemente no habría aparecido.

### 7.3 Rol narrativo: `saga_items.role` (issue #167)

Columna nueva, **ortogonal a `position`**: `position` dice si el ítem tiene hueco fijo en el orden
principal (`NULL` = sin hueco fijo); `role` dice **qué es** dentro de esta saga concreta. Un miembro
puede tener las dos, una sola, o ninguna — son dos ejes independientes, no dos formas de decir lo
mismo.

```sql
-- Enum original (2026-07-23). AMPLIADO Y RECORTADO en la fase 5 del timeline
-- con estados, ver el bloque «Fase 5» al final de esta seccion.
create type public.saga_item_role as enum ('precuela', 'spin_off', 'relato', 'paralela');
alter table public.saga_items add column role public.saga_item_role;
```

- **Nullable, sin default, sin backfill.** `NULL` = "sin clasificar" — no "opcional" ni ningún otro
  valor implícito. Backfillear los `position IS NULL` existentes habría escrito en la BD una decisión
  editorial (qué obra es precuela/spin-off/etc.) que nadie tomó; buena parte de esos nulls son
  descuido de curación, que es literalmente la queja del issue.
- **Por saga, no por ítem**: el unique de `saga_items` sigue siendo `(saga_id, item_type, item_id)`,
  así que un libro puede ser precuela en una saga y obra principal en otra.
- **No toca el denominador del progreso** (hoy `countedKeys` en `src/lib/sagas/progress.ts`, ver
  §7.4 — en el momento de aplicar esta migración era `main-order.ts`, pero el criterio "el rol es
  puramente semántico y no debe entrar en el cómputo" no cambió al mudarse el denominador). Ver
  `decisiones.md` (issue #167) — es la familia de fallo del #91 si algún día se acoplaran.
- Hereda la RLS de `saga_items` sin trabajo adicional (SELECT público, escritura `collaborator+`,
  §7.1); las funciones `SECURITY DEFINER` de TMDB siguen insertando sin mencionar la columna y
  obtienen `NULL`.

**Aplicada en dev y en prod el 2026-07-23** (migración `20260723_saga_item_role.sql`), y anexada a
`supabase/schema-baseline.sql` en la misma pasada que la aplicación a producción — «aplicar» y
«anexar» como dos pasos separados ya desincronizó el baseline dos veces (notas de 2026-07-14 y
2026-07-17).

Verificada **contra los objetos reales, no contra `list_migrations`**: en ambos entornos la columna
sale en `pg_attribute` con tipo `saga_item_role`, `attnotnull = false` y `atthasdef = false`, y el
enum sale en `pg_enum` con los cuatro valores en el orden `precuela, spin_off, relato, paralela`. En
prod: **327 filas en `saga_items`, 0 con `role`** — el «sin backfill» comprobado en el dato, no solo
en la intención del DDL.

#### Fase 5 del timeline con estados (2026-07-28): el vocabulario se amplía y pierde `paralela`

```sql
-- 20260806_saga_item_role_ampliado.sql — aplicada en dev Y EN PROD el 2026-07-28
alter type public.saga_item_role add value if not exists 'novela_corta';
alter type public.saga_item_role add value if not exists 'companero';
alter type public.saga_item_role add value if not exists 'crossover';

-- 20260807_saga_item_role_sin_paralela.sql — aplicada SOLO EN DEV el 2026-07-28
-- (guarda `raise exception` si hubiera filas `paralela`, rename + create + alter
-- column + drop del tipo viejo)
```

**Las dos migraciones están aplicadas en dev y en PROD** (2026-07-28). La segunda entró **después**
del despliegue del bundle de la fase 5, no antes, y ese orden era el punto: retirar un valor es la
dirección peligrosa —el bundle viejo seguía ofreciendo «Paralela» en el `<select>` del editor, y
guardarlo habría reventado el cast de `save_saga_sequence` con un `22P02`—. Mismo baile que la
sobrecarga del RPC en las fases 2b y 4 (#217, #224). Issue #237, cerrada.

Verificado en prod tras aplicar, contra los objetos reales: `pg_enum` da los **seis** valores,
`saga_item_role_viejo` no existe, `saga_items.role` tiene el tipo nuevo, y las **8 filas con rol
siguen ahí** con el mismo reparto (4 `relato`, 3 `precuela`, 1 `spin_off`). Y comprobado también por
el camino real: una ficha de prod con rol curado pinta su barra de filtro y su cinta, o sea que la
lectura de la columna a través de PostgREST sobrevivió a la recreación del tipo.

- **Vocabulario del repo y de dev (6):** `precuela, novela_corta, relato, spin_off, companero,
  crossover`. El orden del enum recreado es el de LECTURA, el mismo que `src/lib/sagas/roles.ts`;
  nada ordena datos por él.
- **`principal` no existe**, y no por olvido: es exactamente lo que hoy es `role = null`, y darle un
  valor propio serían dos formas de decir lo mismo — la familia del #91 en pequeño. Por eso el filtro
  de la ficha ofrece siempre «Todos» en vez de un chip «Principal» como dibuja el mockup.
- **El `nexo` del mockup se llama aquí `crossover`**: «nexo» ya nombra el grupo de miembros directos
  del universo (`groupSagaId is null`, el punto beige de la leyenda), y usarlo como rol dejaría dos
  «nexos» distintos en la misma pantalla.
- **`companero` NO cambia el cómputo.** El mockup dice de él «sin progreso de lectura; se abre, no se
  termina», y se descarta a sabiendas: `progress.ts` sale de la fase como entró. Es una etiqueta, no
  un eje nuevo del denominador.
- **[MEDIDO 2026-07-28, antes de tocar nada]** prod: **367 filas** en `saga_items`, **8 con rol** (4
  `relato`, 3 `precuela`, 1 `spin_off`) y **0 `paralela`** — por eso la retirada no pierde dato
  curado. **`saga_items.role` es la única columna del tipo** en todo el esquema (`pg_attribute`) y
  **`save_saga_sequence/7` su único consumidor** (`pg_proc`).
- **Recrear el tipo no rompe el RPC**: es `plpgsql` con `prosqlbody is null`, o sea cuerpo **sin
  parsear**, así que el cast `(e->>'role')::public.saga_item_role` se resuelve **por nombre en
  ejecución** y no por OID. No hay que recrear la función. Verificado además ejecutando el cast con
  los valores nuevos tras la recreación.

### 7.4 Colocación y opcionalidad: `placement` / `optional` (fase 1 del orden unificado)

Fase 1 de 3 de un spec mayor —
`docs/superpowers/specs/2026-07-25-sagas-orden-unificado-design.md`— que reemplaza los tres
sistemas de orden que hoy coexisten (lista numerada, grafo, itinerarios) por uno solo. Esta fase
**no** toca esa unificación todavía: solo introduce el modelo de dos ejes nuevos y desacopla el
progreso del orden. El arreglo de `assignItemToSaga`/#188 que originalmente se planeó para la fase
2 se adelantó al review final de esta misma rama (commit `e3832ff`, ver más abajo) — lo único que
falta de esa fase es aplicar las migraciones a prod, que ya no depende de ningún arreglo de código.
Fase 2a (el editor único de secuencia, §7.5), fase 2b (`saga_placement_windows`,
la ventana de una entrada `libre`, §7.6) y fase 3 (el mapa se deriva de la curación, y
`saga_nodes`/`saga_edges`/`save_saga_graph` se retiraron por completo, §7.7) **ya están construidas
y desplegadas — la unificación del orden queda cerrada** (ver §7.7 y `backlog.md`).

**Dos ejes ORTOGONALES, y ésa es la distinción que toda la fase existe para establecer:**

| | cuenta en el progreso | no cuenta (`optional`) |
|---|---|---|
| **`fijo`** (hueco numerado) | el caso normal | un spin-off con hueco propio que no se quiere exigir |
| **`libre`** (se lee cuando quieras) | *p. ej. una novela puente que sí se cuenta* | *p. ej. un relato suelto que no se cuenta* |

`placement` dice **dónde** se lee: `fijo` (hueco numerado) · **`anclado`** (posición relativa
por ventana, OBLIGATORIA, `position` null) · `libre` (en cualquier momento) · `null` (sin
clasificar). `optional` dice **si cuenta** en el progreso. Una obra puede ser libre y
contar, o fija y no contar — la doc no debe volver a presentarlos como un solo eje, que es
justo la confusión que #167 dejó sin resolver del todo (`role`, §7.3, es un **tercer** eje,
ortogonal a los otros dos: qué *es* la obra).

```sql
create type public.saga_placement as enum ('fijo', 'libre');

alter table public.saga_items
  add column placement public.saga_placement,   -- nullable: null = sin clasificar
  add column optional boolean not null default false,
  add constraint saga_items_placement_position check (
    case when placement = 'fijo' then position is not null else position is null end
  );
```

**Tercer valor `anclado` (2026-08-15, `20260815_saga_placement_anclado.sql`; en dev — la rama
se mergeó en `main` con #698, prod: aplicar con el despliegue del merge, verificar; ver el
delta 2026-08-15 en el historial del final del documento).** `alter type public.saga_placement add value if not exists
'anclado'` añade el valor al enum sin tocar ninguno de los dos CHECK: `saga_items_placement_position`
y `sagas_placement_position` siguen siendo el mismo `CASE` de arriba, sin cambios, porque solo
`fijo` exige número — `anclado` cae al `ELSE` exactamente igual que `libre` y exige `position`
(o `position_in_parent`) `null`. En el orden, `anclado` se trata como colocable a través del
mismo predicado que `libre` (`esColocable`, `src/lib/sagas/placement.ts`); la diferencia entre
ambos es semántica y de autoría, no de esquema: `anclado` es obligatorio (no "cuando quieras")
y solo se asigna desde la zona "Anclado" del editor de secuencia, que exige una ventana
(`saga_placement_windows`, §7.6) — `libre` no la exige. Motivo y alternativas descartadas en
`decisiones.md` (2026-08-15).

**El CHECK es un `CASE`, no un `OR` de tres ramas — corregido en el review final de la rama
(2026-07-26).** La primera versión escrita era el `OR` de arriba con las tres ramas comentadas, y con
`placement IS NULL` las dos primeras ramas dan `NULL` (no `FALSE`) y la tercera `FALSE`, así que el
`OR` entero da `NULL` — un CHECK solo rechaza `FALSE`, así que colaba `(placement=NULL,
position=7)`, justo lo que "sin clasificar nunca lleva número" prohíbe. Dev llegó a tener una fila
así. El `CASE` no tiene ese agujero: un `WHEN` que no da `TRUE` (`NULL` incluido) cae al `ELSE` en
vez de propagar el `NULL`. Con esta forma sí vale `placement='fijo' ⇔ position is not null`.

Mismos tres atributos, aplicados al **bloque-subsaga entero** dentro de su padre (tapa el hueco
que deja retirar el editor de grafo en fase 3: hasta la fase 3, la colocación de una subsaga vivía
en `saga_nodes.child_saga_id`+`order_no` si el padre tenía grafo —tabla retirada por completo en
esa misma fase, §7.7—, o se deducía del menor `position` de sus miembros si no):

```sql
alter table public.sagas
  add column position_in_parent integer,
  add column placement_in_parent public.saga_placement,
  add column optional_in_parent boolean not null default false,
  add constraint sagas_placement_position check (
    case when placement_in_parent = 'fijo' then position_in_parent is not null else position_in_parent is null end
  ),
  -- Una saga raíz no está colocada en ningún sitio: sin esto, "sacar del
  -- universo" dejaría restos en las tres columnas.
  add constraint sagas_placement_needs_parent check (
    parent_saga_id is not null or
    (position_in_parent is null and placement_in_parent is null and optional_in_parent = false)
  );
```

**El progreso deja de mirar el orden** (ver también §7, arriba): el denominador sale de
`countedKeys` (`src/lib/sagas/progress.ts`) — las obras del subárbol que **no** estén marcadas
`optional`, deduplicadas por `item_type:item_id`, sin mirar `position` ni itinerarios — ni, mientras
existió, `saga_nodes` (tabla retirada por completo en la fase 3, §7.7). Un bloque
`optional_in_parent` saca a los suyos del denominador de **su padre**, pero
no del suyo propio (abrir la ficha de un spin-off `optional` y ver su propio progreso, no 0/0, es
lo que un lector espera). `libre` no afecta al progreso, solo dice dónde se lee. Lo "sin
clasificar" **cuenta** — la deuda de curación se ve, no se descuenta a escondidas.

**Backfill, medido contra el dato real de cada entorno — dev y prod NO tienen el mismo tamaño de
catálogo, y las dos filas siguientes no son comparables entre sí, cada una describe su propio
entorno:**

- **Dev** (`supabase-dev`, tras aplicar las dos migraciones, 2026-07-26): `saga_items` tiene 22
  filas — 19 pasan a `placement='fijo'` (tenían `position`), 3 quedan `null` (sin clasificar,
  0 marcadas `optional` tras el default). `sagas` tiene 14 filas, 5 con `parent_saga_id`; el
  backfill coloca 2 como `placement_in_parent='fijo'` y deja 3 en `null` — **a propósito**: son
  hijas de un padre que tenía grafo (`saga_nodes`, tabla retirada por completo en la fase 3, §7.7), y
  ahí la app no deducía el orden de `position` sino de `order_no`, así que inventar una colocación
  habría sido una curación que nadie hizo (se migró a mano en la fase 3, §7.7).
  `saga_placement_windows` (tabla de la fase 2b, para la ventana de un
  `libre`, §7.6) **no existía todavía cuando se midió esta cifra** (2026-07-26); existe en dev y en
  prod desde el 2026-07-27 (§7.6).
- **Prod, medido el 2026-07-25 antes de que existieran estas columnas** (spec, sección "Modelo de
  datos"): 342 filas de `saga_items` con `position` (→ habrían pasado a `fijo`), 9 sin `position`
  (→ `null`). **Esta cifra es informativa, no aplicada**: prod no tiene ni el enum ni las columnas
  — ver más abajo.

**Migraciones `20260725_saga_placement.sql`, `20260725_saga_placement_blocks.sql` y
`20260726_saga_items_placement_writers_fix.sql` — SOLO EN DEV, deliberadamente, hasta que el
orquestador aplique esta rama.** El motivo original era que el CHECK
`saga_items_placement_position` **rompía `assignItemToSaga`** (el formulario «Saga» de la ficha,
`manage-saga-actions.ts`), que hacía `upsert` de la membresía escribiendo `position` y lo ponía a
`null` si el campo llegaba vacío — sobre una fila `fijo` eso viola la restricción nueva. Antes esa
pérdida era silenciosa (issue #188); con el CHECK en prod pasaría a ser un `upsert` que falla duro.
**Ese arreglo ya no es trabajo de la fase 2: es el commit `e3832ff` de esta misma rama.**
`assignItemToSaga` deja de escribir `position` — el hueco pasa a ser competencia exclusiva del
editor de secuencia (`updateSagaMember`/`member-actions.ts`) — y cierra #188 eliminando el segundo
escritor en vez de parcheando el síntoma (ver `decisiones.md`, entrada 2026-07-26). El mismo commit
destapó que #188 no era el único escritor roto: la RPC `sync_tmdb_saga_items` insertaba `position`
sin `placement` (arreglada en `20260726_saga_items_placement_writers_fix.sql`, que sustituye el
cuerpo de la función sin tocar el fichero ya aplicado a prod en `20260722_saga_items_rls_hardening.sql`
— ese mismo fichero recibió una segunda revisión, el mismo día, para que dejara de pisar filas
existentes: ver §7.1b)
y `applyMembershipOps` no arrastraba `placement` al mover un ítem entre subsagas (arreglado en
`apply-membership-ops.ts`, sin migración — es solo código de aplicación). Mismo formato que ya usa
§7.1 para el caso de #169, donde el orden de despliegue también importaba: **las tres migraciones se
aplicaron a dev el 2026-07-25/26 y a prod el 2026-07-26**, en una sola pasada y en el orden
`20260725_saga_placement` → `20260725_saga_placement_blocks` →
`20260726_saga_items_placement_writers_fix`.

Verificado contra los objetos reales de prod, no contra `list_migrations`: enum `fijo|libre`; los
tres CHECK en forma `CASE`; backfill **342 `fijo` / 9 sin clasificar / 0 `libre` / 0 `optional`**;
**cero** filas violando cualquiera de los dos invariantes; y `sync_tmdb_saga_items` con
`on conflict do nothing` y su `security definer` intacto.

⚠️ **Las 12 sagas con padre de producción quedaron SIN colocar (`position_in_parent` nulo), y era
correcto**: las 12 colgaban de un padre con grafo (Cosmere, Mundodisco, Maasverse), y hasta la fase 3
la colocación ahí no se deducía de `min(position)` sino de `saga_nodes.order_no` (tabla retirada por
completo en la fase 3, §7.7). Inventarles un hueco
habría sido escribir una curación que nadie deriva. Quien mire prod y vea 12 bloques «sin
clasificar» no está viendo un backfill fallido: está viendo deuda de curación real, que es justo lo
que la feature vino a hacer visible.

**El intento de rescate (fase 2a, `20260726_rescate_colocacion_hijas.sql`, ver §7.5) no rescató
nada.** La premisa de este párrafo — que al menos algunas de las 12 tendrían `order_no` curado en
su nodo-bloque dentro del grafo de su padre — resultó falsa: de los 55 nodos que tenía entonces
`saga_nodes` en prod (tabla retirada por completo en la fase 3, §7.7), **solo uno** tenía
`child_saga_id` no nulo (el de "Trono de Cristal"), y ese tampoco tenía
`order_no`. Las otras 11 hijas no tenían ningún nodo que las representara en el grafo de su padre. El
`UPDATE` de rescate se aplicó a prod el 2026-07-26 y afectó **0 filas** — medido antes y después,
tabla idéntica. Detalle y reproducción en la issue #196. La colocación de estas 12 ya **no** espera
a la fase 3: el editor de secuencia de la fase 2a (§7.5) tiene una zona dedicada a bloques sin
clasificar, así que se curan a mano ahí, por una persona, cuando alguien decida hacerlo — no hay
fecha ni fase que las bloquee.

**El orden importa para desplegar**: el código de esta rama **lee** `placement`/`optional`, y
PostgREST no devuelve datos parciales — sin las columnas, la consulta entera falla y la capa de
datos se traga el error, así que las sagas se verían **vacías** en vez de dar error. Por eso las
migraciones van **antes** que el despliegue del código, nunca al revés.

**UI**: `/saga/[id]/editar` (`saga-members-editor.tsx` + `member-actions.ts`, acción
`updateSagaMember`) cura `placement` y `optional` por miembro, junto al `position`/`role` que ya
curaba desde #167 — un doble gate (RLS `collaborator+` de `saga_items` + comprobación en la server
action) igual que el resto de escrituras de saga. La ficha (`saga-info.tsx`) pinta una sección
**"Cuando quieras"** con las entradas `libre`, un chip **"opcional"** sobre la portada de las
entradas `optional`, y — para `collaborator+` — un aviso de deuda de curación ("N obras sin
clasificar… Clasificarlas") que enlaza a `/editar`. La sección **"Fuera del orden principal"** que
trajo la PR #189 (§7.3) **se fundió en la grid del grupo y ya no existe**: un miembro sin
clasificar (`placement === null`) se distingue ahora solo por un contorno punteado en su portada
(con equivalente accesible) y por el aviso de deuda — la sección dedicada era la tercera señal
para el mismo hecho. El chip de rol narrativo (§7.3) sobrevive, movido dentro de la celda
compartida. La colocación de un **bloque-subsaga** (`position_in_parent`/`placement_in_parent`/
`optional_in_parent`) **ya tiene UI y escritor** desde la fase 2a (§7.5): el mismo editor de
secuencia cura obras propias y bloques-subsaga a la vez, vía `save_saga_sequence`.

### 7.5 Editor único de secuencia y retirada del editor de grafo (fase 2a del orden unificado)

Fase 2a de 3 (spec `docs/superpowers/specs/2026-07-26-sagas-fase-2a-editor-secuencia-design.md`):
sustituye el formulario por fila de `/saga/[id]/editar` y el editor de grafo (`/saga/[id]/mapa/editar`,
React Flow) por **un solo editor** con tres zonas — obras propias, bloques-subsaga (hijas directas)
y "sin clasificar" — y guardado atómico. Dos cáscaras sobre **una capa de estado única**
(`useSequenceDraft`): A en escritorio (grid de zonas), B en móvil (pestañas + hoja por fila). El
gesto de "tándem" (issue #168) deja elegir un hueco compartido entre una obra y un bloque en dos
pasos, sin teclear número — el número se deriva del hueco, nunca se escribe a mano.

**RPC `save_saga_sequence(p_saga_id uuid, p_entries jsonb, p_blocks jsonb, p_removed jsonb)`**
(`SECURITY DEFINER`, gate `collaborator+` interno vía `has_min_role`, `search_path = public`,
`revoke` a `public`/`anon`) — guardado atómico de las tres piezas en una sola transacción:

- `p_entries` — upsert de las filas de `saga_items` de ESTA saga (`position`, `placement`,
  `optional`, `role`); `is_primary` se calcula con el mismo criterio que el resto de escritores
  (`link_tmdb_saga_item`, `sync_tmdb_saga_items`), nunca `false` incondicional — ver
  `decisiones.md`.
- `p_blocks` — `UPDATE` de `position_in_parent`/`placement_in_parent`/`optional_in_parent` de las
  hijas DIRECTAS (`parent_saga_id = p_saga_id`); nunca inserta ni borra, porque anidar/desanidar
  sigue siendo competencia de `editor-actions.ts`.
- `p_removed` — baja **explícita** de membresías de `saga_items`, y solo estas: a diferencia de
  `save_saga_route`/`save_saga_graph` (full-replace por `delete` + reinsert), aquí NO hay borrado
  por omisión, porque `saga_items` tiene un segundo escritor activo (`assignItemToSaga`, el
  formulario «Saga» de la ficha) y un borrador rancio del editor se habría comido, en silencio,
  cualquier alta hecha por otra persona mientras el editor estaba abierto. Ver `decisiones.md`.

**`save_saga_graph` quedó huérfana**: al retirarse el editor de grafo, dejó de tener llamador
en la app (verificado por grep sobre `src/` y `e2e/`). Siguió viva en prod como función `SECURITY
DEFINER` hasta que la fase 3 la borró junto con `saga_nodes`/`saga_edges` y `main-order.ts` (§7.7,
`20260729_drop_saga_graph.sql`, aplicada a dev y a producción el 2026-07-27) — no era trabajo de
esta fase. `apply-membership-ops.ts` queda en la
misma situación (sin llamador real, solo su propio test) — ver issue #197.

**Migraciones `20260726_save_saga_sequence.sql` y `20260726_rescate_colocacion_hijas.sql`,
aplicadas a prod el 2026-07-26, en ese orden.** Ambas son aditivas y de bajo riesgo: la primera crea
una función nueva sin tocar ningún objeto existente; la segunda es un `UPDATE` acotado que resultó
ser un no-op medido (0 filas) — ver el párrafo de arriba (§7.4) y la issue #196 para el porqué.
Verificado contra los objetos reales de prod, no contra `list_migrations`: `save_saga_sequence`
existe con `prosecdef = true`, `search_path=public` y sus cuatro argumentos (`p_saga_id, p_entries,
p_blocks, p_removed`); **cero** filas violando el invariante `placement/position` en `sagas` ni en
`saga_items`; y la tabla de las 12 sagas hijas idéntica antes y después del rescate.

**UI**: `/saga/[id]/editar` es ahora el editor de secuencia único (`SequenceEditor`,
`src/components/saga/sequence/sequence-editor.tsx`, + `src/lib/sagas/sequence-actions.ts`, acción
`saveSequence`, que llama a la RPC `save_saga_sequence`); `/saga/[id]/mapa/editar` redirige a
`/editar` (no 404: hay enlaces vivos y gente con la URL guardada). El gate sigue siendo el mismo
doble (RLS `collaborator+` de `saga_items`/`sagas` + comprobación en la server action) que el resto
de escrituras de saga.

### 7.6 Ventanas de colocación de una entrada `libre` (fase 2b del orden unificado)

Fase 2b de 3 (spec `docs/superpowers/specs/2026-07-26-sagas-fase-2b-ventanas-design.md`): «cuándo se
puede leer» una entrada `libre` (§7.4) — el caso que la motiva, en palabras del curador: «Nacidos Era
2 es opcional, A PARTIR DE Era 1, y recomendable ANTES DE Viento y Verdad». El sujeto de una ventana
puede ser una obra o un **bloque-subsaga entero** (el caso real medido en el Cosmere el 2026-07-26:
las dos únicas entradas `libre` de producción eran bloques, no obras — ver la entrada `backlog.md`
de la fase anterior).

```sql
create table public.saga_placement_windows (
  id uuid primary key default gen_random_uuid(),
  saga_id uuid not null references public.sagas(id) on delete cascade,

  -- SUJETO: la entrada cuya ventana es esta. Obra XOR bloque.
  item_type public.item_type,
  item_id uuid,
  child_saga_id uuid references public.sagas(id) on delete cascade,

  -- ANCLA «a partir de». Obra XOR bloque, opcional.
  after_item_type public.item_type,
  after_item_id uuid,
  after_child_saga_id uuid references public.sagas(id) on delete cascade,

  -- ANCLA «recomendable antes de». Misma forma, opcional.
  before_item_type public.item_type,
  before_item_id uuid,
  before_child_saga_id uuid references public.sagas(id) on delete cascade,

  created_at timestamptz not null default now()
);
```

**Una fila por entrada, dos anclas como máximo.** Cuatro CHECK, los cuatro escritos sobre
`IS [NOT] NULL`, nunca sobre un `OR` de comparaciones — la misma trampa que ya obligó a reescribir
`saga_items_placement_position` como `CASE` (§7.4, arriba): con `x IS NULL`, comparar contra `NULL` da
`NULL`, no `FALSE`, así que un `OR` de ramas así puede dar `NULL` entero y un CHECK solo rechaza
`FALSE` — la fila imposible cuela. `saga_placement_windows_subject` exige sujeto obra XOR bloque
(y una obra necesita siempre su `item_type`: `item_id` es polimórfico, sin tipo no se sabe a qué tabla
apunta); `saga_placement_windows_after`/`_before` exigen cada ancla vacía, obra, o bloque —nunca una
mezcla—; y `saga_placement_windows_needs_anchor` exige al menos una de las dos anclas (una ventana sin
ninguna es un `libre` sin ventana, y entonces no hay fila que crear).

Dos **uniques parciales por saga** —`saga_placement_windows_item_key` (`saga_id, item_type, item_id`
where `item_id is not null`) y `saga_placement_windows_child_key` (`saga_id, child_saga_id`)—, mismo
patrón que ya protege `saga_route_entries` y que protegía `saga_nodes` mientras existió (§7.2;
tabla retirada en la fase 3, §7.7). Son **por saga**, no globales:
nada impide que dos sagas hermanas del mismo subárbol tengan cada una su propia fila de ventana sobre
la MISMA obra compartida (multi-membresía) — `hydrateWindows`/`resolveWindows` (código, más abajo)
desempatan por `created_at` ascendente cuando eso ocurre, mismo criterio en el editor y en la ficha.

RLS: lectura pública (`anon`+`authenticated`), escritura `collaborator+` — forma calcada de
`saga_routes`/`saga_route_entries` (§7.2).

**`save_saga_sequence` crece a CINCO argumentos** (`p_saga_id, p_entries, p_blocks, p_removed,
p_windows`); la de cuatro (§7.5) pasa a ser un **envoltorio** de la de cinco con `p_windows='[]'`, y se
queda viva hasta que el bundle desplegado (que aún llama con cuatro) deje de usarse — ver
`decisiones.md` para el porqué de las tres migraciones y el riesgo conocido de la ventana entre ellas.
`p_windows` es **reemplazo total** de las ventanas de la saga (`delete ... where saga_id = p_saga_id`
seguido de reinsert de lo que traiga el payload), a diferencia de `p_removed` (baja explícita de
`saga_items`, §7.5) — ver `decisiones.md` para el porqué de esa asimetría deliberada.

> **Desde la fase 4 (2026-07-28) esto ya no es así.** `save_saga_sequence` crece a **SEIS**
> argumentos (`…, p_windows, p_window_subjects`) y la baja de ventanas pasa a ser **explícita, por
> lista de sujetos**: se borran exactamente los sujetos que la pantalla declara y se reinserta
> `p_windows`. El reemplazo por saga se justificaba con que «no hay un segundo escritor»; desde que
> el editor del padre puede curar la ventana de una obra de su hija hay dos pantallas escribiendo la
> misma fila, y borrar por saga se llevaría por delante lo que la otra acaba de guardar — la misma
> razón que en la fase 2a obligó a que la baja de `saga_items` fuera explícita.
>
> Y el **`saga_id` viaja EN CADA FILA** de `p_windows`, ya no lo pone el RPC: la ventana pertenece a
> la OBRA, no al contexto desde el que se cura, así que su fila vive bajo la saga **dueña de la
> membresía** (la decide `windowOwnerFor`, `src/lib/sagas/window-owners.ts`: manda `is_primary`;
> sin ninguna principal, la saga que se está curando si está entre las membresías; si tampoco, la de
> id menor). El RPC acota el alcance: solo acepta `saga_id` de `p_saga_id` o de sus **hijas
> directas**, que es lo único que su editor enseña.
>
> Migraciones: `20260730_save_saga_sequence_subjects.sql` (crea la sobrecarga de seis; la de cinco
> se quedó viva hasta que el bundle nuevo estuvo desplegado, porque añadir un parámetro no reemplaza
> la función, la sobrecarga) y `20260731_drop_save_saga_sequence_v5.sql`, que la retiró **después**
> del despliegue. **Las dos están aplicadas en dev y en prod (2026-07-28)** y hoy `pg_proc` devuelve
> UNA sola firma, la de seis argumentos: ya no queda ningún camino que borre ventanas por saga.

**Quién garantiza que solo una entrada `libre` tiene ventana** — ningún CHECK puede imponerlo, porque
cruza dos tablas (`saga_placement_windows` no sabe qué vale `saga_items.placement`/
`sagas.placement_in_parent` para su sujeto). Lo sostienen **dos piezas de código, ninguna la BD**:

1. **El RPC**, por reemplazo total: `validateSequenceDraft` (`src/lib/sagas/validate-sequence-draft.ts`,
   código `windowNotFree`) ya rechaza en el cliente un payload que intente guardar una ventana para
   una entrada que no sea `libre` en ese mismo borrador, así que `p_windows` nunca lleva, de origen,
   la ventana de una entrada `fijo`/sin clasificar. Y como el `DELETE` borra TODAS las filas de la
   saga antes de reinsertar, una entrada que **deja de ser** `libre` en este mismo guardado (se mueve
   a un hueco fijo) simplemente no aparece en `p_windows` — su fila desaparece en la MISMA transacción
   en que cambia de zona, sin ningún paso adicional.
2. **El render**, de forma defensiva y por si acaso quedara una fila huérfana (p. ej. un cambio de
   `placement` que no pasara por este RPC): `hydrateSequenceDraft`/el editor
   (`src/lib/sagas/get-saga-sequence.ts`) y `freeItemWindow`/`freeBlockWindow`
   (`src/lib/sagas/get-saga-detail.ts`) comprueban `placement`/`placement_in_parent` ELLOS MISMOS antes
   de mirar el mapa de ventanas — nunca confían en que la tabla no tenga fila para algo que ya no es
   `libre`.

**Un ancla rota no se limpia — salvo que sea una saga-ancla borrada, que se lleva la fila entera.**
Dos casos, distintos de verdad:

- **Ancla-obra, o ancla-bloque que se desanida o sale de alcance sin borrarse.** La fila de
  `saga_placement_windows` **no se toca**: al hidratar, esa ancla concreta resuelve a `null`
  (`hydrateWindows`/`resolveWindows`, título ausente en `anchorTitles` = ancla rota) y desaparece de lo
  que ve el curador/lector. Se pierde del todo en el siguiente guardado de la saga —**cualquiera**,
  aunque no toque esa fila— por el mismo reemplazo total del punto 1: el borrador que se sirve no
  incluye una ancla que no resolvió, así que `p_windows` la reemplaza por una versión sin ella (o sin
  ventana entera, si esa era su única ancla). Decisión deliberada del responsable de producto, no un
  descuido — ver `decisiones.md`.
- **Ancla-bloque que se BORRA.** `after_child_saga_id`/`before_child_saga_id` llevan `on delete
  cascade` (arriba): borrar la saga-ancla se lleva **la fila entera de `saga_placement_windows` en el
  acto**, no en el siguiente guardado — y con ella la OTRA ancla de esa misma ventana, aunque siguiera
  siendo válida y curada. Verificado en dev: fila con `after_child_saga_id` = saga A y `before_item_id`
  = una obra; al borrar A la fila pasa de 1 a 0. `after_item_id`/`before_item_id` no tienen este
  problema porque no llevan FK (son polimórficos, apuntan a `books`/`movies`/`series` según
  `item_type`): una obra-ancla borrada sigue el camino de arriba. No se ha corregido pasando esas dos
  columnas a `set null`: chocaría con el CHECK `saga_placement_windows_needs_anchor` cuando esa fuera
  la única ancla de la fila. Es un efecto del esquema, no una decisión de producto — no confundir con
  el punto anterior.

Verificado **en dev y en prod** (dev el 2026-07-27; prod reverificado el 2026-07-27 al escribir esta
subtarea, tras el ANEXO 2026-07-27 de `schema-baseline.sql`), contra los objetos reales
(`pg_constraint`, `pg_policies`, `pg_proc`, `to_regclass`), no contra `list_migrations`: los cuatro
CHECK en la forma `IS [NOT] NULL`; los dos uniques parciales; RLS con las dos policies (`select`
pública, `all` collaborator+); y en prod `save_saga_sequence` con **una sola** firma (la de cinco
argumentos, `prosecdef=true`/`search_path=public`) — el envoltorio de cuatro ya se retiró
(`20260728_drop_save_saga_sequence_v4.sql`, ver `schema-baseline.sql`). Cubierto por `e2e/sagas-ventanas.spec.ts` (dos anclas de
una `libre` se guardan y persisten tras recargar; el tope de dos anclas; y —el test que más protege,
porque es justo lo que ningún CHECK puede dar— mover una entrada con ventana a la secuencia borra su
ventana, comprobado contra la BD).

**UI**: `WindowEditor`/`AnchorPicker` (`src/components/saga/sequence/`), bajo cada fila de la zona
«Cuando quieras» del editor de secuencia; nunca se monta fuera de ahí. Las opciones de ancla salen de
`getAnchorOptions` (`src/lib/sagas/get-anchor-options.ts`), a propósito un cargador **aparte** de
`getSagaSequence` y más ancho: recorre el subárbol entero (hasta profundidad 4, mismo cinturón que
`fetchDescendants`), porque un ancla puede apuntar a una obra de un nieto. La ficha
(`saga-info.tsx`) pinta la ventana resuelta bajo la portada de cada entrada `libre` en «Cuando
quieras», con el título de cada ancla en negrita. Deuda menor conocida (rendimiento de
`getAnchorOptions` llamada dos veces por render, congelación de la lista de anclas dentro de la misma
sesión, falta de test unitario de estos dos componentes, locator e2e por XPath, estilo de la línea de
ventana sin mockup): issue #206.

### 7.7 El mapa se deriva; `saga_nodes`/`saga_edges`/`save_saga_graph` retiradas (fase 3 del orden unificado, CERRADA)

Fase 3 de 3 (spec `docs/superpowers/specs/2026-07-27-sagas-fase-3-retirada-del-grafo-design.md`):
cierra la unificación empezada en la fase 1. El «Mapa de lectura» de una saga (la vista 2D de
`@xyflow/react`, el timeline móvil y el mini-preview del CTA) deja de leerse de las tablas
`saga_nodes`/`saga_edges` — dibujadas a mano en un editor propio, ya retirado en la fase 2a — y pasa
a **derivarse** de lo que ya está curado en el resto del producto: la secuencia (`saga_items.position`,
`sagas.position_in_parent`), los bloques-subsaga y las ventanas de una entrada `libre` (§7.6).
`deriveSagaMap` (`src/lib/sagas/derive-map.ts`) produce el **mismo** tipo `SagaGraph` que antes
producía `buildSagaGraph` sobre las tablas viejas, así que la vista no cambió ni una línea de render
— solo cambió de dónde sale el dato.

**Regla de construcción del mapa derivado:**

- **Un nodo es siempre una obra individual**, nunca un bloque-subsaga: un bloque se EXPANDE en las
  obras de su subárbol (hasta profundidad 4, mismo cinturón que `fetchDescendants`). Un bloque nunca
  es un nodo del mapa.
- **La cadena (aristas `principal`) son los huecos consecutivos** de la secuencia curada: cada
  `position` distinto dentro de un bloque es un hueco, y huecos consecutivos del mismo bloque quedan
  unidos por una arista.
- **Un tándem son dos obras en el mismo hueco** (mismo `position`): comparten columna en vez de una
  seguir a la otra.
- **Las ventanas de la fase 2b (§7.6) son las aristas que CRUZAN**: un ancla `after` se traduce en
  una arista entrante de tipo `requisito`; un ancla `before`, en una arista saliente de tipo
  `opcional`. Un ancla que apunte a un bloque se resuelve a la primera/última obra de ese bloque (un
  bloque nunca es nodo, así que no puede ser origen/destino literal de una arista). Una ventana con
  un ancla rota (resuelve a `null`) simplemente no produce esa arista — misma regla que ya aplicaba la
  ficha para una ventana con ancla rota.
- **Una obra sin hueco** (`placement` `libre`, o sin clasificar — `position === null`) **es un nodo
  del mapa, pero no entra en la cadena**: no tiene `orderNo`, ninguna arista `principal` la toca, y
  eso es justo lo que activa el mecanismo de ramas/puentes que `deriveTimeline` ya tenía para un nodo
  huérfano (issue #170). Sí puede llevar una arista de ventana. Es la corrección más importante que
  dejó la revisión de la Task 1 de esta fase: el plan original no distinguía este caso, y sin él una
  obra suelta entraba en la cadena con aristas `principal` como si tuviera hueco — la ficha del
  Cosmere real enseña «Sin hueco asignado en esta lista» en **siete** obras, así que no es un caso
  raro.
- Un itinerario curado (§7.2), si lo hay, se pinta **encima** del mapa: numera los nodos que ya
  dibuja el mapa (`step`), pero nunca añade un nodo ni una arista que el mapa no tuviera — el
  itinerario no gana poder sobre el mapa, solo el mapa sobre lo que el itinerario calla.
- Las coordenadas que devuelve `deriveSagaMap` son **píxeles** (`NODE_STEP_X = 180`, `NODE_STEP_Y =
  220`, medidos contra el tamaño real de la tarjeta de portada), no índices de columna/fila: la vista
  2D pasa `x`/`y` crudos a React Flow, sin normalizar. `orderNo` en cambio se queda como índice
  lógico (0, 1, 2…), sin escalar — es lo que consume `deriveTimeline`, no una coordenada de lienzo.
  Solo `scaleNodes` (`derive-timeline.ts`) normaliza a escala relativa, y únicamente para el
  mini-preview del CTA (`map-cta.tsx`); la vista 2D no pasa por ahí.

**El curador decide si su saga enseña mapa: columna `sagas.show_map`** (`boolean not null default
false`, migración `20260728_sagas_show_map.sql`). Hasta esta fase, tener mapa significaba que alguien
lo había DIBUJADO a mano en el editor de grafo, así que su sola existencia (una fila en `saga_nodes`)
ya era la señal de que merecía enseñarse. Al derivarse de la curación, **toda** saga con miembros
tiene mapa — la señal desaparece, y el de una saga de dos títulos no aporta nada. El aviso que decía
«Orden de lectura disponible · Un moderador configuró el recorrido» **se retiró**: con el mapa
derivándose solo, ese aviso dejó de señalar ninguna intención humana. `resolveSagaGraph(showMap,
derivedGraph)` (`src/lib/sagas/get-saga-detail.ts`) aplica el interruptor **en el origen**: con
`show_map = false`, `SagaDetail.graph` es `null` y por construcción **ningún** consumidor lo enseña
— ni la pestaña Mapa, ni la ruta `/saga/[id]/mapa`, ni el CTA — sin que cada uno tenga que comprobar
el interruptor por su cuenta. El backfill de la migración enciende `show_map = true` para toda saga
que **hoy** tenga alguna fila en `saga_nodes`: las sagas que ya enseñaban mapa lo siguen enseñando;
retirarlo en silencio habría sido una pérdida, no una migración. Medido en dev tras aplicar: de 14
sagas, 1 tenía grafo dibujado a mano y esa 1 quedó con `show_map = true`. En prod, aplicada el
2026-07-27: 4 de las 85 sagas quedaron con `show_map = true`.

**Migración `20260728_migrar_grafos_a_itinerarios.sql`**: antes de poder borrar `saga_nodes`/
`saga_edges`, se rescata a `saga_routes`/`saga_route_entries` (§7.2, slug `orden-recomendado`) lo
**único** que esas tablas sabían y el modelo nuevo no — un orden fino entre obras que la curación de
hoy no expresa. Medido contra producción el 2026-07-27 (detalle completo en
`.superpowers/sdd/task-5-report.md`):

- **Cosmere** (19 pasos): sus 19 nodos ya tenían `order_no` 1..19 — se copian tal cual. El nodo sin
  `order_no` (*Arcanum Ilimitado*, un recopilatorio de relatos) queda fuera: nunca tuvo hueco en el
  orden principal, y darle uno habría sido inventar una curación que nadie hizo.
- **Mundodisco** (26 pasos): ninguno de sus 26 nodos tenía `order_no` — el orden salía solo de sus 28
  `saga_edges`. Se linealiza con `linearizeGraph` (`src/lib/sagas/linearize-graph.ts`, Kahn con
  desempate determinista: hilo que se está leyendo → nombre de hilo → posición dentro del hilo → clave
  como desempate final de un orden total).
- **Trono de Cristal y Maasverse NO se migran.** Trono de Cristal: sus 8 nodos ya tienen `order_no`, y
  coincide 1:1 con `saga_items.position` de su sub-saga curada (empate del hueco 6 incluido) —
  materializar una ruta ahí sería una segunda fuente de verdad idéntica a la que ya existe. Maasverse:
  un único nodo, sin `order_no` — no hay orden que rescatar.

**Estado de despliegue, verificado el 2026-07-27 contra los objetos/filas reales, no contra
`list_migrations`** — ver también el ANEXO 2026-07-27 de `schema-baseline.sql`:

- `20260728_sagas_show_map.sql`: aplicada a **dev y a producción**. `sagas.show_map` existe en los
  dos entornos; en prod, 4 de las 85 sagas quedaron con `show_map = true` tras el backfill.
- `20260728_migrar_grafos_a_itinerarios.sql`: aplicada a **dev y a producción** el 2026-07-27. En
  prod, `saga_routes` tiene las dos rutas `orden-recomendado` migradas (Cosmere, 19 pasos; Mundodisco,
  26 pasos), además de la `rincewind` de Mundodisco (8 pasos, curada a mano, preexistente). En dev la
  migración también está en el historial, pero sin filas resultantes: esa base de fixtures de QA no
  tiene las sagas Cosmere/Mundodisco, así que la Task 5 la verificó sembrando esos dos ids
  TEMPORALMENTE y revirtiendo la siembra al terminar (sus dos rutas/45 pasos se fueron con la
  siembra, cascada de `on delete cascade`).
- La **tercera** migración de la fase — el `DROP` de `save_saga_graph`/`saga_edges`/`saga_nodes`
  (`supabase/migrations/20260729_drop_saga_graph.sql`) — está **aplicada a dev y a producción el
  2026-07-27**, después de comprobar en producción que el mapa derivado funcionaba: borrar esas
  tablas con el bundle desplegado todavía leyéndolas habría roto la ficha entera, así que el `DROP`
  fue posterior al despliegue y a esa comprobación, nunca antes. `saga_nodes`, `saga_edges` y
  `save_saga_graph` **ya no existen** en ningún entorno — verificado con `to_regclass` (`null` para
  las dos tablas, en dev y en prod) y contra `pg_proc` (sin ninguna fila `save_saga_graph`). Los dos
  tipos enum que usaban esas tablas (`saga_edge_type`, `saga_node_level`, §10) **sí siguen
  existiendo**: el `DROP` no incluyó `DROP TYPE` y ninguna columna los usa ya (verificado contra
  `pg_attribute`) — quedan huérfanos, no borrados. La ficha del Cosmere en producción sigue
  funcionando tras el borrado: 7 bloques, sus líneas de ventana y su pestaña de mapa.

**Con esto la fase 3, y con ella la unificación del orden de sagas, queda cerrada del todo.** Ver
`docs/requirements/backlog.md` y `docs/requirements/decisiones.md` (entrada 2026-07-27, fase 3).

**UI**: `SagaMetaEditor` (`/saga/[id]/editar`) gana el checkbox del interruptor, mismo doble gate
`collaborator+` (RLS de `sagas` + comprobación en la server action `updateSagaMeta`,
`curation-actions.ts`) que el resto de escrituras de saga. Un botón «Generar desde la curación» en el
editor de secuencia crea un itinerario a partir de `createCuratedOrder` (§7.7 más abajo lo describe
como consumidor del mismo orden que el mapa) en vez de empezarlo en blanco.

**El orden principal deja de tener dos ramas.** `src/lib/sagas/main-order.ts` —que hasta esta fase
mezclaba dos criterios: si la saga tenía nodos de grafo mandaba el grafo, si no mandaba `position`, la
asimetría de la issue #185— **se borra**. Lo sustituye `src/lib/sagas/curated-order.ts`
(`createCuratedOrder`), con un único criterio para todas las sagas: la curación
(`saga_items`/`sagas.position_in_parent`/`placement_in_parent`). El comparador de bloques que antes
vivía repetido en tres sitios (ficha, orden principal, card de Mi Biblioteca) queda unificado en
`compareBlocksByPlacement` (`src/lib/sagas/group-members.ts`), consumido por los tres. Esto cierra
por construcción las issues **#204** (el fichero que arrastraba la heurística vieja desaparece) y
**#203** (la card y la ficha ya ordenan con el mismo comparador). La asimetría de **#185** en la
secuencia también desaparece con `main-order.ts`; su denominador del progreso ya lo había arreglado la
fase 1 (§7, arriba) — issue cerrada con ese matiz, no confundir las dos partes de su título.

### 7.8 Metadatos del hueco compartido: `saga_tandems` (fase 2 del timeline con estados)

Aplicada **en dev y en prod** el 2026-07-28, verificada contra los objetos reales (`to_regclass`, `pg_enum`,
`pg_policies`, `pg_constraint`, `pg_proc`), nunca `list_migrations`. Sin backfill: la tabla nació vacía en prod.

```sql
create type public.saga_tandem_mode as enum ('simultaneo', 'indistinto');

create table public.saga_tandems (
  saga_id uuid not null references public.sagas(id) on delete cascade,
  position integer not null,
  modo public.saga_tandem_mode,
  nota text,
  created_at timestamptz not null default now(),
  primary key (saga_id, position),
  constraint saga_tandems_says_something check (modo is not null or nota is not null),
  constraint saga_tandems_nota_len check (nota is null or char_length(nota) <= 200)
);
```

**Lo que esta tabla NO hace: decir quién está en el tándem.** La pertenencia sigue siendo lo que era
desde la fase 2a — el **empate de `position`** entre dos o más filas de `saga_items`— y esa es su
única fuente de verdad. Aquí solo se guarda qué CLASE de tándem es ese hueco (`modo`) y por qué
(`nota`). Descartado a sabiendas un `tandem_id` en `saga_items`: daría identidad estable a cambio de
dos fuentes sobre la pertenencia que pueden contradecirse, y ningún CHECK puede atarlas porque cruzan
filas — la familia del #91, el #185 y el #203.

**No hay FK contra `saga_items`**, y no puede haberla: la clave apunta a un hueco, que es un empate
entre N filas, no una fila. Lo que impide que la fila quede huérfana tras renumerar es que
`save_saga_sequence` es, desde la fase 2a, el **único** escritor de `position`, y reescribe la
secuencia entera y estos metadatos en la MISMA transacción.

`saga_tandems_says_something` existe porque una fila que no dice nada es ruido que sobrevive a
renumeraciones; el RPC filtra esos huecos ANTES del insert, porque el CHECK abortaría la transacción
entera y un control que el curador dejó vacío no puede tumbar el guardado de toda la secuencia.

RLS calcada de `saga_placement_windows`: lectura pública (`anon`+`authenticated`), escritura
`collaborator+`.

**`save_saga_sequence` pasa a SIETE argumentos** (`p_tandems`), con reemplazo por saga
(`delete ... where saga_id = p_saga_id` + reinsert). El reemplazo es correcto aquí y no lo era para
las ventanas: desde la fase 4 las ventanas tienen DOS pantallas escritoras (el editor del padre cura
la ventana de una obra de su hija), y por eso necesitan sujetos explícitos; un hueco pertenece a la
secuencia de UNA saga y solo el editor de esa saga lo escribe. La firma de SEIS queda viva como
envoltorio que delega con `p_tandems = '[]'`, y se retira **después** del despliegue
(`20260802_drop_save_saga_sequence_v6.sql`) — mismo baile que las fases 2b y 4.

El envoltorio **ya se retiró** (`20260802_drop_save_saga_sequence_v6.sql`, dev y prod el 2026-07-28), después de
confirmar que producción servía el bundle de siete argumentos. Mientras vivió, el riesgo era real y está medido en
dev: una llamada del bundle viejo manda `p_tandems = '[]'` y **borra** los metadatos recién guardados.

> ⚠️ **Lo que de verdad pasó en el despliegue, y conviene no repetir.** El orden correcto es migrar ANTES de
> desplegar. Aquí fue al revés: el merge desplegó el bundle de siete argumentos a las 08:29:17Z y las migraciones
> llegaron después, así que hubo una ventana en la que un guardado de secuencia en producción habría fallado con
> «function does not exist» — el error opuesto al que documenta el párrafo de arriba. No hubo pérdida de datos
> posible (el RPC es transaccional: o entra entero o no entra), pero el guardado habría rebotado.

Primer dato real: el tándem de **Trono de Cristal** (hueco 5, *Imperio de Tormentas* + *Torre del Alba*) se curó
desde la app desplegada nada más aplicar las migraciones, con `modo = 'simultaneo'` y sin nota — prueba en vivo de
que producción escribe por la firma de siete.

### 7.9 Motivo de la ventana recomendada: `saga_placement_windows.motivo` (fase 3 del timeline con estados)

Aplicada **en dev y en prod** el 2026-07-28, verificada contra los objetos reales (`pg_enum`,
`information_schema.columns`, `pg_proc`), nunca `list_migrations`. **Sin backfill**: las 4 ventanas que
ya existían en prod siguen con `motivo IS NULL`.

```sql
create type public.saga_window_reason as enum ('spoiler', 'contexto');

alter table public.saga_placement_windows
  add column motivo public.saga_window_reason;   -- NULLABLE
```

**Por qué nullable y sin backfill.** Las 4 ventanas de producción se curaron antes de que la columna
existiera, y nadie decidió su motivo. Rellenarlas «por defecto» sería poner en boca del curador una
afirmación que no hizo — el mismo criterio con que la fase 2 dejó `saga_tandems.modo` nullable, y
justo lo que la interfaz hacía mal antes de ella al afirmar «se leen a la vez» de todos los tándems.

**Sin CHECK nuevo**: `saga_placement_windows_needs_anchor` (§7.6) ya impide una fila sin ninguna
ancla, así que un motivo no puede existir sin su tramo. **Sin tocar RLS**: las policies de esta tabla
son de tabla, no de columna.

> **`save_saga_sequence` NO crece de argumentos: sigue en SIETE.** Es la diferencia con las fases 2b,
> 4 y 2, que sí pagaron el baile de la sobrecarga. `motivo` viaja como una clave más dentro de
> `p_windows`, que ya era `jsonb`, así que `create or replace` con la MISMA lista de parámetros
> reemplaza de verdad —verificado: `pg_proc` sigue devolviendo una sola firma en los dos entornos— y
> no hay envoltorio que retirar después. **Regla que queda:** una columna nueva de una tabla que ya
> viaja en un payload `jsonb` nunca justifica un argumento nuevo en el RPC.

El cast va precedido de `nullif(btrim(...), '')`: un `''::public.saga_window_reason` lanza 22P02 y
abortaría la transacción ENTERA. La interfaz manda `null`, pero el RPC no puede confiar en su único
llamante de hoy — mismo criterio que el filtrado de huecos vacíos en `p_tandems` (§7.8).

**Derivación (código, no esquema).** El motivo llega a la ficha por el mismo camino que las anclas y
no por uno nuevo: `resolveWindows` lo pone en `ResolvedWindow.reason`, `deriveSagaMap` lo cuelga del
nodo SUJETO (`SagaGraphNode.windowReason`) y `deriveTimeline` lo lee de ahí. Dos resoluciones del
mismo dato acabarían discrepando (#91/#185/#203). Solo un sujeto **obra** lo recibe: un sujeto bloque
se resuelve a la primera obra del bloque, que es una fila normal de la columna (issue #221).

`windowTrack` (`src/lib/sagas/window-track.ts`) es puro y **no toca el progreso**: LEE lo completado
con el predicado único de `completion.ts` (que gana `isStatusCompleted` sobre el estado desnudo, con
`isMemberCompleted` delegando en él), no cuenta, no divide y no aparece en ningún denominador.

### 7.10 Opcionales saltables: `saga_optional_skips` y `profiles.show_optional_readings` (fase 4 del timeline con estados)

Aplicada **en dev y en prod** el 2026-07-28, verificada contra los objetos reales (`to_regclass`,
`pg_class.relrowsecurity`, `pg_policies`, `information_schema.columns`), nunca `list_migrations`.
Sin backfill que valga: la tabla nace vacía y la columna la rellena su `default`.

```sql
create table public.saga_optional_skips (
  user_id uuid not null references auth.users (id) on delete cascade,
  saga_id uuid not null references public.sagas (id) on delete cascade,
  item_type public.item_type not null,
  item_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (user_id, saga_id, item_type, item_id)
);

alter table public.saga_optional_skips enable row level security;

create policy "saga optional skips own" on public.saga_optional_skips
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

alter table public.profiles
  add column show_optional_readings boolean not null default true;
```

**Lo que esto NO hace: mover el progreso.** Saltar es solo visual — tacha y atenúa la fila. El
denominador lo sigue gobernando `countedKeys` (`src/lib/sagas/progress.ts`) desde
`saga_items.optional`, y ni la tabla ni la columna entran ahí; `progress.ts` sale de la fase
exactamente como entró. El mockup pide lo contrario en dos sitios («desaparece del cómputo», «36 %
contando solo los principales · 31 % si incluyes opcionales») y **se descarta a sabiendas**: reabrir
el denominador es la familia de fallo del #91 y el #185. Hay un e2e dedicado a ello
(`e2e/sagas-opcionales-saltables.spec.ts`, test 4) que lee el porcentaje del hero antes y después de
saltar y exige que sea idéntico.

**`saga_id` es la saga DUEÑA de la fila de `saga_items`** (`DetailMember.ownerSagaId`), no la ficha
desde la que se pulsa ni la de agrupación visual (`groupSagaId`). Los dos divergen a partir de
profundidad 2, y con cualquiera de los otros el mismo salto se vería desde una ficha y no desde otra.
Lo sostiene una sola función pura y probada, `markSkipped` (`get-saga-detail.ts`) — ningún tipo lo
impone, porque los tres candidatos son `string`.

**No hay FK contra `saga_items`**, y es deliberado: su PK es `(saga_id, item_type, item_id)` y una FK
compuesta ataría el salto al ciclo de vida de la curación, de modo que retirar un miembro y volver a
añadirlo borraría en silencio la preferencia del lector. Un salto huérfano es **inerte**:
`deriveSagaMap` solo marca nodos que existen, así que no se pinta en ninguna parte. A cambio, nadie
los limpia — abierto como issue.

**RLS solo-dueño y SIN gate de rol**, calcada de `saga_route_choices` (§7.2): es preferencia
personal, no curación. Un lector cualquiera puede saltarse una opcional en una saga que él no cura.

**`profiles.show_optional_readings` es NOT NULL con `default true`**, mismo patrón que
`daily_goal_minutes`: el estado por defecto es VER las opcionales, y con NOT NULL ningún perfil
existente queda en un `null` que cada lectura tendría que interpretar. Es preferencia **global**, no
por saga (spec §6). Sin sesión se lee `true`: esconderle obras a quien no ha elegido nada sería
decidir por él, y en silencio.

**Ningún RPC cambia.** Las tres acciones (`skipOptional`, `unskipOptional`,
`setShowOptionalReadings`, en `src/lib/sagas/optional-actions.ts`) son escrituras de una fila con RLS,
como `adoptRoute`: no hay atomicidad que defender, así que no hay función nueva ni baile de
sobrecarga.

Consumo: `getSagaDetail` carga los saltos de TODO el subárbol (`.in("saga_id", sagaIds)`, como las
ventanas y los tándems) dentro del `Promise.all` que ya existía, y la preferencia viaja en el mismo
`select` de `profiles` que ya pedía el rol del viewer — cero viajes nuevos. El filtrado lo hace
`deriveTimeline` con su opción `showOptional`, no los componentes: `items` alimenta la columna, las
ramas, los puentes y la colocación de las ventanas, y esconder en el render dejaría secciones vacías
con su cabecera y ventanas ancladas a filas invisibles. **El tramo de la ventana no se mueve** al
esconder (`windowTrack` sigue recibiendo el grafo entero): describe el orden de la SAGA, no lo que
este lector ha elegido ver. Y **los números no se recalculan**: si el hueco 1 desaparece, el 3 sigue
siendo el 3 — la misma regla que ya rige los pasos de un itinerario.

**[MEDIDO en prod, 2026-07-28]** 6 filas con `optional = true` en 5 sagas. Cuatro son `libre` (ramas)
y **dos tienen hueco fijo** (*Saga de los Huesos Verdes*, huecos 1 y 2 de 5): una opcional puede vivir
en la COLUMNA, así que tratar «opcional» como sinónimo de «rama punteada» —que es como la dibuja el
mockup— dejaría esas dos siempre visibles.

## 7bis. Celebraciones — `user_celebrations` (base 2026-08-05; delta #1334 activo y verificado en dev/producción 2026-10-04)

> (Antes numerada «7.9», chocando con «7.9 Motivo de la ventana recomendada» dentro de Sagas;
> renumerada a 7bis el 2026-08-19 — es sección propia, no una subsección de §7 Sagas.)

Memoria de las microanimaciones ganadas por usuario, con deduplicación del hito y
entrega recuperable tras una respuesta perdida. Si una presentación no recibe ACK,
otro consumidor puede repetirla; no se garantiza una única visualización.
**No es estado de progreso** —
el estado vivo sigue en `passes`; esta tabla es memoria de UI persistida.

**La tabla** `user_celebrations`: `id`, `user_id` (FK `auth.users`, `on delete cascade`),
`event_type text` (no enum: añadir un evento no debe exigir migración de tipo; el registro de
la app en `src/lib/celebrations/registry.ts` es la fuente de verdad), `event_key text`,
`payload jsonb`, `first_triggered_at`, `last_triggered_at`, `displayed_at` (NULL = pendiente),
`created_at`. El delta #1334 añade `claim_token uuid` y `claim_expires_at timestamptz`,
ambas nullable y sin default, con CHECK `user_celebrations_claim_pair` que exige las dos
nulas o las dos presentes. **`unique (user_id, event_type, event_key)` ES la
deduplicación**: ganar dos veces el mismo hito no crea segunda fila. Índice parcial
`idx_user_celebrations_pending on (user_id) where displayed_at is null` para el drenado.

**RLS**: `select`/`insert`/`update` solo de las propias (`auth.uid() = user_id`) — cada quien
gana SUS celebraciones con su sesión, sin service-role. `grant select, insert, update` a
`authenticated`.

**Contrato anterior (corte de producción a las 15:54 UTC del 2026-10-04; retirado en la activación final)**:
`pull_pending_celebrations()` sella con `UPDATE … RETURNING` antes de que el cliente
presente el overlay. Ese orden origina #1334: una navegación puede interrumpir la
presentación después de que el SQL haya consumido la fila. No se modifica ningún
`displayed_at` histórico ni se supone que un sello pruebe una animación.

Modelo **ganar → reservar → presentar → ACK** del delta #1334: el dominio gana
(idempotente vía upsert `ignoreDuplicates`) desde
`addSession` (eventos «primera actividad», «objetivo diario», «hito de racha») y desde las
acciones de club (join/accept/post/poll/vote → «primera participación»). Esos productores
y la deduplicación no cambian. Tres RPC `VOLATILE`, `SECURITY INVOKER` y
`search_path=public, pg_temp` operan bajo las políticas propias existentes:

- `claim_next_celebration(p_supported_types text[]) RETURNS jsonb`: toma una fila
  pendiente compatible, FIFO por `(first_triggered_at,id)`. Devuelve `empty`, `busy`
  con `retry_after_ms`, o `claimed` con `actor_id`, ID/evento/payload, token y deadline.
  Token nuevo y lease de 30 s desde `clock_timestamp()` después de esperar el lock.
  No sella; no hay `SKIP LOCKED` ni adelantamiento del head con lease vigente.
- `ack_celebration(p_id uuid,p_claim_token uuid) RETURNS text`: `acked`,
  `already_acked` o `stale`. Sólo el token actual puede sellar `displayed_at`;
  retenerlo tras ACK permite reintentos idempotentes. Expirar permite reclamar;
  un token expirado todavía confirma si no ha sido reemplazado.
- `release_celebration(p_id uuid,p_claim_token uuid) RETURNS text`: `released`,
  `already_acked` o `stale`. Libera sólo una reserva propia no mostrada; nunca
  borra un sello. Capabilities vacías conservan tipos desconocidos pendientes.

**Entrega y permisos por fases** (no ejecutar el bloque entero sobre un target vivo):

1. `20261003184419_recoverable_celebrations_expand.sql`: columnas/CHECK y tres RPC,
   con EXECUTE retirado de PUBLIC, anon, authenticated, service_role y cualquier
   otro grantee explícito salvo owner. El cliente nuevo sigue deshabilitado.
2. `20261003184423_retire_eager_celebration_admission.sql`: retira esas concesiones
   también del legacy y comprueba las rutas efectivas ordinarias/heredadas.
   COMMIT obligatorio antes del snapshot; los productores siguen disponibles.
3. `20261003184427_activate_recoverable_celebrations.sql`: requiere el checker
   operativo y su contexto de sesión validado. Después de quiescencia, reemplaza
   el legacy por `SECURITY INVOKER`, firma idéntica y cero filas/cero escrituras,
   y sólo entonces concede EXECUTE de los cuatro RPC a authenticated. No se
   devuelve el eager drain como rollback.

El checker observa **todas** las transacciones previas sin filtrar SQL, rol ni
backend_type, acredita cada `(pid,backend_start,xact_start)` terminal y refresca
con `pg_stat_clear_snapshot()`. Requiere superuser o `pg_read_all_stats` USAGE,
`track_activities=on` y datos de actividad completos. Comprueba de
forma explícita que ningún backend observado tenga `state=disabled`: el tracking
activo del observador no garantiza el de otra sesión y un xact_start ocultado
no demuestra que terminó. La fase final valida de
nuevo objetos/ACL/cohorte, prepared transactions ausentes y **cero cualquier otra
transacción actual**; registra SQL y ledger en la misma transacción. Un archivo,
bandera, espera fija, table lock, HTTP 200 o REVOKE aislado no sustituye ese gate.
Owner/superuser y quienes heredan capacidad del owner requieren pausa operativa
explícita de despachos privilegiados/DDL relevante: REVOKE no les revoca la
capacidad implícita. No se matan backends ajenos para acreditar el resultado.

El bootstrap psql vacío usa el renderer del mismo checker antes del BEGIN final,
con attestation explícita y comprobación real de Auth/celebraciones totalmente
visibles y vacías, ACL/visibilidad frescas y cero transacciones ajenas; ejecuta la
misma fase 3 protegida. La documentación operativa está en
[`scripts/db/celebrations-cutover.md`](../../scripts/db/celebrations-cutover.md).

**Aplicada a prod el 2026-08-05** (misma pasada que dev): verificado contra objetos reales —
`user_celebrations` con RLS activa y 3 políticas, 3 índices, y `pull_pending_celebrations`
`security definer` con `search_path=public`, ejecutable por `authenticated` y **no** por `anon`.

**Delta #1334 en dev, aplicado el 2026-10-03 y revalidado el 2026-10-04:**
las tres versiones canónicas `20261003184419`, `20261003184423` y `20261003184427`
coexisten con tres registros adicionales del transporte MCP, conservados sin
reescribir historia. Objetos reales: 11 columnas, CHECK de pareja, RLS activa,
las cuatro RPC `SECURITY INVOKER`/`VOLATILE`, `search_path=public, pg_temp` y
EXECUTE únicamente de authenticated; anon, PUBLIC y service_role no lo tienen.
Superficie 6: authenticated tiene SELECT/INSERT/UPDATE sobre las 11 columnas.
Las 26 filas anteriores conservan su hash `da101aa7aee93ad33076e3c4bacbcd81`.
El probe directo PostgreSQL del 2026-10-04 ejecuta una transacción con rol
authenticated e identidad sintética sin filas: cola vacía, ACK/release stale,
legacy vacío y rechazo 42501 al retirar la identidad; ROLLBACK y estado anterior
comprobados. No acredita Auth/REST remoto; la cadena real Auth/RPC/PostgreSQL
pertenece al G4 local. Los siete avisos SECURITY DEFINER autenticados adicionales
de dev proceden del delta de reseñas de Experiencias de otra entrega, no de estas
RPC. Los registros de transporte se siguen en [#1355](https://github.com/borjar20/Biblioshare/issues/1355).

**Corte histórico de expansión #1334 en producción, aplicado el 2026-10-04 a las 16:42:17 UTC:**
11 columnas con SELECT/INSERT/UPDATE de authenticated, CHECK de pareja validado
y RLS activa. Las tres RPC invoker coinciden con dev y todavía no permiten
EXECUTE a ningún rol ordinario; `pull_pending_celebrations` conserva exactamente
su cuerpo, definición y acceso anterior de authenticated/service_role. No se
ha cerrado la admisión ni activado el nuevo protocolo en este corte.
Las 220 filas históricas conservan su hash `9d3aa09e3634ab4edf328021a71db0fe`;
las 301 filas previas del ledger mantienen versión, nombre y MD5 de statements.
Se añadieron la canónica `20261003184419` y el carrier real `20261004164217`,
sin reescribir historia. Advisors sin hallazgos nuevos; sólo cambia el instante
de observación. Evidencia: [expansión compatible de producción](../testing/2026-10-04-celebrations-prod-expansion-1334.md).
La deuda de correspondencia histórica global se sigue aparte en
[#1366](https://github.com/borjar20/Biblioshare/issues/1366).

**Activación final #1334 en producción, aplicada el 2026-10-04 a las 20:15:35 UTC
y verificada a las 20:16:22 UTC:** cierre de admisión confirmado en una transacción
anterior; dos snapshots completos acreditan cohorte vacía, cero prepared
transactions y cero otras transacciones. El guard independiente volvió a
comprobar el target real en la misma transacción que el DDL y el INSERT del
ledger. Dos intentos previos de activación fallaron con SQLSTATE `55000`,
«Other current transactions block celebration activation», y se revirtieron.
No se capturó la identidad de esas transacciones ni se atribuye una causa al
éxito posterior. El tercer intento conserva SQL canónico y guard exactos y
añade sólo un diagnóstico previo con metadatos, sin textos de consultas ni secretos.

Objetos finales de producción (`database_oid=5`, `table_oid=20578`): 11 columnas,
33 grants SELECT/INSERT/UPDATE, RLS activa y cuatro RPC `SECURITY INVOKER`,
`search_path=public, pg_temp`, con definiciones MD5 iguales a dev y EXECUTE sólo
de authenticated. El legacy es un no-op compatible de cero filas, sin sellado.
Las 221 filas observadas antes del cierre mantienen MD5
`f958c90882c2708b12392d4a0f385dbe`; los 303 registros previos del ledger conservan
MD5 `49108bb7aa70f5526918f1071f872f59`. El ledger final tiene 307: se añaden las
canónicas `20261003184423`/`20261003184427` y los carriers reales
`20261004200916`/`20261004201535`, sin normalizar el mapping de #1355.
La comparación de seguridad excluye sólo `observed_at`: sin grupos ni hallazgos
nuevos; el grupo de SECURITY DEFINER autenticadas baja de 95 a 94 por retirar
exactamente `public.pull_pending_celebrations()`. Los avisos preexistentes no
se consideran corregidos. Evidencia en el mismo informe de producción.
Este recibo corresponde al corte de esquema de las 20:16:22 UTC, anterior a
la entrega del consumidor. Integración, despliegue y CI se siguen en PR #1364;
el recibo de esquema no acredita el consumidor remoto ni el cierre de #1334.

**Pendiente (issues abiertas):** #459 marcar episodios desde la pestaña Episodios
(`episode-actions.ts`) y publicar/votar en club aún no disparan `checkCelebrations()` en cliente
(la celebración se gana igual y se drena en el siguiente pull/visibilidad, solo se retrasa);
#460 la preferencia vive en localStorage (no cross-device); #461 faltan los eventos
`annual_challenge_completed` y `club_activity_completed`.

## 8. Play

> (Sección nueva, insertada el 2026-08-31 entre «7bis. Celebraciones» y la antigua «8. Seguridad»:
> Seguridad pasa a ser §9, Enums a §10 y Migraciones a §11. Se revisó el resto del doc en busca de
> referencias `§8`/`§9`/`§10` que apuntaran mal por el desplazamiento y se corrigieron.)

### 8.1. `play_games` (dev y **prod**, 2026-08-31)

Partidas guardadas de las herramientas de juego (fase 5 de BiblioPlay, #931). Una fila por partida,
log íntegro en JSONB (sin tabla de eventos por filas hasta el multiplayer de fase 9).
**Privada total: RLS por ownership, sin acceso anon ni lectura de terceros.**

**La tabla** `play_games`: `id` (uuid, PK; gameId del cliente = `committed[0].id`), `owner_id`
(uuid, FK `auth.users` con `on delete cascade`), `tool_id` (text; `"mtg" | "score"`, sin enum para
permitir crecimiento de herramientas), `started_at` (timestamptz), `finished_at` (timestamptz),
`saved_at` (timestamptz), `summary` (jsonb), `events` (jsonb; historial íntegro de eventos),
`created_at` (timestamptz, default `now()`), `updated_at` (timestamptz, default `now()`).
Índice `play_games_owner_saved on (owner_id, saved_at desc)` para la lista ordenada por usuario.

**RLS**: cuatro políticas de solo lectura/escritura/actualización/borrado de las propias
(`auth.uid() = owner_id`). Sin acceso para `anon`. **Grant de tabla entera a `authenticated`;
privada total.**

**Migración** `supabase/migrations/20260893_play_games.sql` — **aplicada y verificada en dev y
prod el 2026-08-31** (tabla, las cuatro políticas y el índice comprobados contra
`pg_class`/`pg_policies` en ambos, tras pasar los e2e). Anexada a `schema-baseline.sql` en la
misma pasada (ANEXO 2026-08-31), como manda §11.

### 8.2. `play_players` (dev y **prod**, 2026-08-31)

Jugadores habituales del entorno del usuario (fase 6 de BiblioPlay, #931). Personas persistentes
sin cuenta Biblioshare. **Privada total: RLS por ownership, sin acceso anon ni lectura de terceros.**

**La tabla** `play_players`: `id` (uuid, PK; generado en cliente con `crypto.randomUUID()`),
`owner_id` (uuid, FK `auth.users` con `on delete cascade`), `name` (text), `linked_user_id`
(uuid, FK `auth.users` con `on delete set null` — reservado para vinculación futura, NINGUNA
lógica lo lee actualmente), `created_at` (timestamptz, default `now()`), `updated_at`
(timestamptz, default `now()`). Índice `play_players_owner on (owner_id)`.

**RLS**: cuatro políticas de solo lectura/escritura/actualización/borrado de los propios
(`auth.uid() = owner_id`). Sin acceso para `anon`. **Grant de tabla entera a `authenticated`;
privada total.**

**Migración** `supabase/migrations/20260894_play_players.sql` — **aplicada y verificada en dev y
prod el 2026-08-31** (tabla, las cuatro políticas y el índice comprobados contra
`pg_class`/`pg_policies` en ambos, tras pasar los e2e). Anexada a `schema-baseline.sql` en la
misma pasada (ANEXO 2026-08-31), como manda §11.

### 8.3. Espejo local y cierre de sesión (#975)

**[Canónico · contrato y Native focal verificados el 2026-10-05;
purga selectiva y ACK 10/10 PASS, GLOBAL FAIL conservado]**

`biblioshare-play` es una base IndexedDB del dispositivo, independiente de las
tablas anteriores. La versión 5 añade `saved_sessions` (keyPath `identity`) a
`active`, `saved`, `players` y `companion`. El cambio v4→v5 es aditivo; no mueve
ni elimina sus registros. La migración histórica v1→v2 de guardadas conserva
su rollback completo frente a errores de petición y su reintento sin reset.

`saved` contiene `gameId`, `identity`, `v=2`, log `committed`, `savedAt`,
`summary`, `syncStatus` (`pending|synced`) y `deletedAt`. Un tombstone, aunque
tenga `syncStatus=synced`, conserva una intención de borrado pendiente de ACK.
Cerrar sesión elimina únicamente `synced && deletedAt === null` de la identidad
validada en Auth y confirma esa purga junto al cierre de su generación.

`saved_sessions` guarda identidad, generación monótona, `sessionId`, `closed`
e ids `retired`. Son metadatos de cancelación; no guardan tokens, contraseñas
ni cookies ni conceden acceso remoto. El uid se valida mediante `getUser` con
el token capturado en RAM; `session_id` distingue un login nuevo de un refresh.
Una sesión retirada no reabre la generación. Cada escritura/borrado de sync
comprueba su contexto en la misma transacción que toca `saved`, incluso entre
documentos sin recibir BroadcastChannel.

Se conservan pendientes, tombstones, otras identidades, anónimas y activa.
`players`/`companion` quedan fuera de la purga. Sin Auth verificable o IDB
confirmado, el logout sigue siendo posible y no se acredita limpieza. La purga
total confirmada y la retención de metadatos se siguen en [#1375](https://github.com/borjar20/Biblioshare/issues/1375);
no se atribuye mezcla de cuentas en la lista ni cambios de RLS/grants remotos.
Evidencia: [contrato y límites](../testing/2026-10-04-play-logout-saved-purge-975.md).

## 8bis. Mascota

> (Sección insertada el 2026-09-02 entre «8. Play» y «9. Seguridad», sin renumerar el resto.)

### 8bis.1. `pet_state` (dev y **prod**, 2026-09-02)

Mascota RPG (spec `docs/superpowers/specs/2026-09-02-mascota-rpg-design.md`). Una fila por usuario
con SOLO decisiones: `user_id` (PK, FK `auth.users` cascade), `name` (text, 1-24, CHECK),
`class` (text; valores en `src/lib/pet/classes.ts`, sin enum a propósito), `hatched_at`,
`companion_hidden` (bool), `last_level` (int, default 1), `last_stage` (text, default `acorn`),
`created_at`, `updated_at`.

**XP, atributos, nivel y etapa NO están en la tabla**: se derivan en `src/lib/pet/derive.ts` de
`progress_sessions`, `passes`, `episode_watches`, `notes`, `club_posts`, `club_poll_votes`,
`club_activity_participants`, `follows`, `pending_import_rows` y `books.genres`. Rebalancear es
cambiar `src/lib/pet/balance.ts`. `last_level`/`last_stage` existen solo para detectar subida y
evolución al calcular (`get-pet-snapshot.ts`) y ganar `pet_level_up` / `pet_evolved` en
`user_celebrations`.

**RLS**: select/insert/update propias; sin delete (cascade con la cuenta). **Grant por columna**
(superficie 6 de DRIFT-CHECK): insert sin `created_at`/`updated_at`; update sin `user_id`,
`hatched_at`, `created_at`. Migración `supabase/migrations/20260902_pet_state.sql`. **Aplicada y verificada en prod el 2026-09-02** contra `pg_class`/`pg_policies`/`has_column_privilege`: RLS activa, 3 políticas, 9 columnas, 7 con INSERT, 6 con UPDATE, 0 legibles por `anon` (mismo `9 | 7 | 6` que dev, superficie 6 de DRIFT-CHECK).

### 8bis.2. `pet_daily_missions` (dev y **prod**, 2026-09-02)

Mascota fase 2 (spec `docs/superpowers/specs/2026-09-02-mascota-misiones-logros-design.md`). Tres
filas por usuario y día: `id`, `user_id` (FK cascade), `day` (date, **día local** del usuario),
`slot` (0-2, CHECK), `template` (text; ids en `src/lib/pet/missions/templates.ts`, sin enum),
`target`, `xp` (congelados al asignar), `item_type`/`item_id`/`item_title` (solo las duras con obra;
sin FK a propósito), `completed_at` (lo sella `getPetSnapshot`), `created_at`.
`unique (user_id, day, slot)`; índice `(user_id, completed_at)`.

**Solo la asignación es decisión.** Progreso (`src/lib/pet/missions/progress.ts`) y XP
(`missionXp` en `PetCounts`) se derivan; los logros no tienen tabla: su rastro es la celebración
`pet_achievement:<id>` en `user_celebrations`. Las misiones se evalúan para hoy y ayer; más atrás
caducan sin más.

**RLS**: select/insert/update propias; sin delete. **Grant por columna** (superficie 6): insert
sin `id`/`completed_at`/`created_at`; update solo `completed_at`. Migración
`supabase/migrations/20260903_pet_daily_missions.sql`. Verificado en dev: 12 columnas, 9 con
INSERT, 1 con UPDATE, 0 para `anon`, 3 políticas, RLS activa. **Aplicada y verificada en prod el
2026-09-02** (mismo `12 | 9 | 1 | 0 | 3 | true` contra `information_schema.column_privileges`,
`pg_policies` y `pg_class`), antes de mergear la rama: la preview de Vercel de la PR apunta a prod y
`/mascota` fallaba con la tabla ausente. Aditiva pura (tabla nueva, solo FK a `auth.users`): el código
de `main` no la toca.

**Logros por familias (2026-09-02).** El rastro de un logro es `user_celebrations` con
`event_type = 'pet_achievement'` y `event_key = 'pet_achievement:<familia>:<tier>'` (una fila por
nivel). La migración de datos `20260904_pet_achievement_tiers.sql` renombró las claves planas de la
fase 2 (`finished_10` → `finished:1`, …); verificación: cero filas `pet_achievement` sin dos `:`.
Aplicada en dev el 2026-09-02; prod: ver `decisiones.md`.

### 8bis.3. RPC `get_companion_state()` (dev y **prod**, 2026-09-02)

Lectura LIGERA de la compañera para el shell (`src/lib/pet/get-companion-state.ts`), en **una**
consulta en vez de cinco (issue #1023). `language sql`, `stable`, **security invoker** (RLS del que
llama, `auth.uid()`), argumento `p_tz text default 'UTC'` (zona IANA en la que agrupar los días: la
app pasa la del proceso de Node, la misma de `toISODate()`; **no** Europe/Madrid fijo como
`get_widget_snapshot`, porque en prod Node corre en UTC y divergían); devuelve `jsonb` con `name`, `class`, `hatched_at`,
`companion_hidden`, `last_level` y `last_activity` (`YYYY-MM-DD` en Europe/Madrid o null), o `null`
sin mascota. «Última actividad» = día de sesión ∪ cierre de un pase **vivido** ∪ post ∪ voto: replica
en SQL las tres reglas de `splitPassHistory` (`src/lib/pet/counts.ts`) y el `burstMin` (10) de
`balance.ts` — **si cambian en TS, cambia el SQL**. Grant `execute` solo a `authenticated`.
Migración `supabase/migrations/20260905_get_companion_state.sql`. **Aplicada y verificada en prod el
2026-09-02** contra `pg_proc`: `security invoker`, `stable`, `execute` para `authenticated` y no para
`anon`. Aditiva pura (función nueva): el código de `main` no la llama hasta mergear.

### 8bis.4. `pet_nudges`, `category_pet` y el cron de avisos (dev y **prod**, 2026-09-03)

Mascota fase 3 (spec `docs/superpowers/specs/2026-09-02-mascota-avisos-push-design.md`, issue
#1014). Migración `supabase/migrations/20260906_pet_nudges.sql`, **una sola migración** con la
columna, la tabla, dos funciones y el job. La mascota escribe al usuario **como mucho una vez al
día**, a las 20:00 de Europe/Madrid, cuando su racha está en peligro o cuando lleva días sin verle.

**`public.pet_nudges`** — el rastro y la idempotencia. `id` (uuid PK), `user_id` (FK `auth.users`
cascade), `day` (date, **día local Europe/Madrid** del barrido que lo decidió), `kind` (text con
CHECK: `streak_at_risk` | `mood_sleepy` | `mood_sad`), `streak` (int, null salvo en la racha),
`created_at`. `unique (user_id, day)` — de ahí sale «un push al día» sin lógica en Node.

**No es un registro de entregas.** Una fila significa «el claim decidió avisar ese día», **no** que
el push se entregara: si la ruta falla después del claim, la fila queda y **no se reintenta ese
día** (un recordatorio de racha a las 23:00 por un reintento es peor que ninguno; misma regla que
los recordatorios de club). El `comment on table` lo dice también en la BD.

**RLS** activa, **una** política: `select` propio para `authenticated` (ajustes y e2e). **Sin**
insert/update/delete para `authenticated` — solo escribe `claim_pet_nudges()`, que es
`security definer`. `revoke all … from anon, authenticated; grant select … to authenticated`.
Por eso **no aparece en la superficie 6 de `DRIFT-CHECK.md`** (esa consulta solo mira tablas donde
`authenticated` tiene algún grant de INSERT/UPDATE) y **no se ha añadido a su tabla de referencia**:
está anotada aparte, con el control que sí le toca.

**`notification_preferences.category_pet`** (boolean not null default true): quinta categoría de
push, «Mascota». La tabla tiene **grant de tabla entera** (20260829), no por columna: la columna
nueva no exige `grant` adicional (la trampa de la superficie 6 de `DRIFT-CHECK.md` no aplica aquí,
pero se pasó igualmente). Sin fila en la tabla = categoría activa, como el resto de categorías.
Cliente: `DEFAULT_PREFERENCES`, `CATEGORY_COLUMN.pet`, `ALLOWED_KEYS` de `preference-actions.ts` y
el `select` de `send-push.ts`.

**`private.pet_lived_activity_days(p_user uuid) returns table (day date)`** — los días con actividad
**vivida** de un usuario: día de sesión ∪ cierre de pase vivido ∪ post ∪ voto, con la regla de
historial de §8bis.3 (retroactivo, medianoche UTC exacta, día de alta con ≥ 10 pases =
`BALANCE.history.burstMin`) **copiada por segunda vez en SQL**. `security definer`,
`set search_path = ''`, en el esquema **`private`** y sin `execute` para `anon`/`authenticated`:
recibe un `user_id` arbitrario, así que no puede ser pública. Agrupa los días en **Europe/Madrid
fijo**, a diferencia de `get_companion_state(p_tz)` — divergencia aceptada y anotada en
`decisiones.md`.

**`public.claim_pet_nudges(p_day date default (timezone('Europe/Madrid', now()))::date)
returns table (user_id uuid, name text, kind text, streak integer)`** — el claim. En **una sola
sentencia**: candidatos (`pet_state` con `companion_hidden = false` ∧ algún `push_devices.enabled`
∧ `category_pet` no apagada), su último día vivido **≤ `p_day`** y la racha que termina en
`p_day − 1`, decide el `kind` e inserta con `on conflict (user_id, day) do nothing` devolviendo
**solo las filas nuevas**. Un segundo claim el mismo día devuelve cero filas.

| `kind` | Condición (día local D) | Umbral, y de dónde sale |
|---|---|---|
| `streak_at_risk` | último día vivido = D−1 y racha ≥ 3 | `BALANCE.nudges.streakMin` |
| `mood_sleepy` | último día vivido = D−2 | `BALANCE.mood.sleepyFrom` |
| `mood_sad` | último día vivido = D−4 | `BALANCE.mood.sadFrom` |

Los tres umbrales van **copiados** en el SQL (como el `burstMin`): si cambian en
`src/lib/pet/balance.ts`, cambia la función. Vive en **`public` y no en `private`** porque PostgREST
solo expone `public` y `admin.rpc()` no llega a otro esquema — mismo motivo que
`claim_due_event_reminders`. `security definer`, `set search_path = ''`, `execute` **solo para
`service_role`** (revocada de `public`, `anon`, `authenticated`).

**Programación**, calcada de `20260824_club_event_reminder_scheduler.sql`:
`private.dispatch_pet_nudges()` lee `app_base_url` y `cron_secret` de **Vault** (secretos ya
existentes: no hay ninguno nuevo) y hace `net.http_post` a `/api/cron/pet-nudges`. El job
`pet-nudges` corre **cada hora** (`0 * * * *`) y la función **solo despacha si
`extract(hour from timezone('Europe/Madrid', now())) = 20`**: pg_cron programa en UTC y una hora
fija se movería con el cambio de hora; mirar la hora local dentro de la función lo evita sin tocar
el job. Sin los secretos, la función **avisa (`raise warning`) y no hace nada** — que es
exactamente lo que pasa en dev, donde no están en Vault.

**Verificación en dev (2026-09-03)**, contra objetos reales (`information_schema.columns`,
`pg_class`, `pg_policies`, `has_function_privilege`, `cron.job`), nunca contra `list_migrations`:
`1 | true | 1 | 0 | false | true | 1` = existe `category_pet`, RLS activa en `pet_nudges`, 1
política, **0 privilegios de INSERT** para `authenticated` en `pet_nudges`, `authenticated` **no**
puede ejecutar `claim_pet_nudges`, `service_role` **sí**, y hay 1 job `pet-nudges`. Además, 11
casos sembrados del claim se comportaron como dice la spec: racha de 3 → `streak_at_risk`
(`streak = 3`); racha de 2 → nada; actividad hoy → nada; última actividad hace 2 días →
`mood_sleepy`; hace 3 → nada; hace 4 → `mood_sad`; segundo claim el mismo día → 0 filas;
compañera oculta → nada; sin dispositivo activo → nada; `category_pet = false` → nada; y un pase
cerrado hace 2 días pero **retroactivo** (`finished_on` < día de alta) no cuenta como actividad.

**Aplicada y verificada en prod el 2026-09-03**, justo antes de mergear la PR #1054: misma consulta
que en dev → `1 | true | 1 | 0 | false | true | 1`, más `secrets = 2` (los dos de Vault ya existían por el
cron de clubes) y `pet_nudges` vacía. El job `pet-nudges` está activo; el primer barrido real es a las
20:00 de Madrid del mismo día y se comprueba en `pet_nudges` y en `net._http_response` (un 200 de
`/api/cron/pet-nudges`; «sin filas» solo es éxito si hay 200).

### 8bis.5. `pet_battles` (dev y **prod**, 2026-09-06)

Mascota R1 (spec `docs/superpowers/specs/2026-09-06-mascota-r1-contratos-combate-design.md`,
issue #1081). Migración `supabase/migrations/20260907_pet_battles.sql`. Un combate es un
**hecho**: `seed` (32 hex), `snapshot` (jsonb inmutable de la mascota), `ruleset_version`,
`content_hash`, `inputs` (jsonb, el log `(seq, tick, action, payload)`), `result` (jsonb) y
`digest` (sha256 del registro más los eventos re-simulados). **Los eventos no se guardan**:
se derivan re-simulando. `intent_id` + `unique (user_id, intent_id)` = idempotencia por
intención (#1081 R4). `status` `open` → `resolved` con CHECK de coherencia. `kind` texto
sin CHECK (`training` hoy).

**RLS** activa, **una** política: `select` propio para `authenticated`. **Sin**
insert/update/delete para `authenticated` ni `anon`: escribe solo el servidor con
`service_role` tras re-simular (contrato C1). Como `pet_nudges`, **no aparece en la
superficie 6 de `DRIFT-CHECK.md`** (solo mira tablas donde `authenticated` tiene algún
grant de escritura); se anota aquí con su control. Verificación en dev y en **prod** (las dos
el 2026-09-06; prod justo después de mergear la PR #1088) contra objetos reales, con la misma
fila en ambos: `true | 1 | true | false | false | false | false | true | 1` (RLS, políticas,
select/insert/update/delete de `authenticated`, select de `anon`, insert de `service_role`,
índice) y 15 columnas. Aditiva pura: nada en `main` escribe en la tabla hasta R2. El e2e
`e2e/mascota-batallas-autoridad.spec.ts` lo comprueba desde PostgREST contra dev.

**R4a (2026-09-07, migración `20260908_pet_adventures.sql`, dev ✓ · prod ⏳):** tres columnas nuevas,
`adventure_day date`, `attempt smallint`, `reward jsonb` ({itemId, slot}; fuera del digest), con CHECK
de forma (`kind = 'adventure'` ⇔ día e intento presentes) y `reward is null or status = 'resolved'`.
Tres índices únicos parciales: `(user_id, adventure_day, attempt)` en aventuras, `(user_id)` en
aventuras abiertas (un solo intento abierto por usuario) y `(user_id, adventure_day)` en aventuras
ganadas (`result->>'outcome' = 'win'`). `kind` toma ahora `'training'` y `'adventure'`; `enemy_id`
guarda en aventuras la lista de enemigos por tramo separada por comas. Grants sin cambio; el `select`
de las columnas nuevas llega a `authenticated` por el grant de tabla. Verificación en dev:
`cols 3 | idx 3 | auth_days true | auth_start false | svc_start true | svc_resolve true | auth_reads_reward true`.

### 8bis.6. Madriguera compartida — `get_burrow_pets` (#1083)

**[Canónico · funciones y ACL verificadas contra dev y prod el 2026-09-06]**

Migración `20260906170958_get_burrow_pets.sql`, aplicada en biblioshare-dev y producción. La función
`public.get_burrow_pets(p_limit integer default 60)` es `SECURITY INVOKER` y delega en
`private.burrow_pets(p_viewer uuid, p_limit integer)`, `SECURITY DEFINER`. Ambas fijan
`search_path = ''`; el helper cualifica las referencias, exige `p_viewer = auth.uid()`
y acota el límite a `[1,60]` (null → 60). El wrapper obtiene el espectador de la sesión.

Solo incluye seguidos aceptados con mascota, visibles por `can_view_profile` y sin
bloqueo en ningún sentido. Excluye la propia, incluye la etapa bellota y usa `last_stage`
guardada, sin recalcular la mascota ajena. Orden por hash de espectador, día UTC y dueño,
con UUID como desempate. Retorna exclusivamente `user_id`, `username`, `display_name`,
`avatar_url`, `pet_name`, `pet_class`, `pet_stage` y `total` (`count(*) over ()`, antes del
límite y sin contar la propia). No cambia políticas ni grants de `pet_state`.

**ACL verificadas en `pg_proc`/`has_function_privilege`:** helper definidor, wrapper
invocador; `search_path` vacío en ambos; `anon` sin EXECUTE y `authenticated` con EXECUTE
en ambos. `authenticated` tiene USAGE de `private`, según el precedente social. El
advisor de seguridad pasó de 87 avisos previos a 87, sin avisos nuevos por esta migración.

**Pruebas:** RPC con sesiones reales en dev: público/privado aceptado visibles, pendiente,
no seguido, propia y bloqueos en ambos sentidos excluidos; bellota incluida; campos
mínimos y lectura directa ajena de `pet_state` vacía. El caso de 65 vecinas entrega 60,
con total 65 y orden estable; los tres E2E pasan contra `next start` usando dev.
Informe: `docs/superpowers/specs/2026-09-06-madriguera-1083-verification.md`.
Matriz SQL transaccional `supabase/tests/get_burrow_pets.sql`: PASS el 2026-09-06
en Supabase local desechable, CLI 2.116.0, tras aplicar 235 pasos desde cero.
Incluye `SET ROLE authenticated`, intento de cambiar el espectador y ausencia de sesión;
termina en ROLLBACK, con cero usuarios de prueba restantes. Las definiciones de ambas
funciones coinciden por hash entre local y dev. El conector de dev sigue sin permitir
SET ROLE; allí la comprobación funcional usa REST autenticado.

La lectura de aplicación usa cliente de sesión, sin `use cache`, bajo un Suspense propio.
Descarta filas de apariencia inválida; el total sigue siendo el recuento del RPC y el
texto de expansión indica el número realmente mostrado. Tras autorización específica,
se aplicó la migración en producción y se verificaron objetos, permisos, search_path y
las tres políticas de pet_state intactas. Las definiciones coinciden con dev al normalizar
CRLF/LF. Advisor: 87 avisos antes y después, sin diferencias salvo fecha de observación.
La comprobación con dos cuentas reales de producción sigue pendiente en #1083.
El manifiesto y el baseline permiten reconstruir una base vacía. Véase
`docs/testing/supabase-local.md`.

### 8bis.7. Aventuras: `get_pet_adventure_days`, `start_pet_adventure`, `resolve_pet_adventure`

**[Canónico · verificado contra dev y prod el 2026-09-07 · aceptación jugable de R3 confirmada por el usuario (#1106)]**

Verificación de producción previa al merge de #1127: tres columnas con tipos y grants iguales a dev (SELECT para authenticated; INSERT/UPDATE solo service_role), tres índices únicos válidos, dos CHECKs válidos y RLS activo. Las definiciones de las cinco funciones coinciden con dev tras normalizar CRLF; start/resolve solo permiten EXECUTE a service_role entre los roles de API. No se ejecutaron combates ni fixtures mutantes en producción.

Spec `docs/superpowers/specs/2026-09-06-mascota-r4a-aventuras-design.md` §5–§6. **La concesión no se
guarda**: `private.pet_pending_adventure_days(p_user)` (definer, sin comprobación de identidad, solo
para las funciones de escritura) devuelve los días de `private.pet_lived_activity_days` en
`[hoy − 6, hoy]` Europe/Madrid sin fila `kind = 'adventure'`. `private.pet_adventure_days(p_viewer)`
exige `p_viewer = auth.uid()` y `public.get_pet_adventure_days()` (invoker) toma la sesión: patrón de
`get_burrow_pets`. `authenticated` ejecuta las dos últimas; `anon` ninguna.

**Escritura, solo `service_role`:** `public.start_pet_adventure(...)` y `public.resolve_pet_adventure(...)`
viven en `public` porque PostgREST solo expone ese esquema; el `revoke` a `public, anon, authenticated`
las hace privadas (como `claim_pet_nudges`). Ambas empiezan con **`pg_advisory_xact_lock(20260908,
hashtext(p_user::text))`** — el primer bloqueo consultivo del repo; la clave `20260908` queda reservada
para aventuras. `start` decide bajo el bloqueo: intento abierto → lo devuelve; día con intentos sin
victoria → intento `max + 1`; si no, día pendiente más antiguo → intento 1; sin nada → cero filas.
`resolve` relee el intento bajo el bloqueo, devuelve lo guardado si ya estaba resuelto, y al ganar elige
el botín como primer `{itemId, slot}` de `p_reward_order` que el usuario no posee (o el primero si los
posee todos) en la misma transacción que el compare-and-set `status = 'open'`. Matriz:
`supabase/tests/pet_adventures.sql`; concurrencia real con dos conexiones en
`e2e/mascota-batallas-autoridad.spec.ts`.

**Orden de despliegue: la migración va a prod ANTES del código que la usa.** Es aditiva (columnas
nullable, restricciones e índices que solo miran esas columnas, funciones nuevas), así que no rompe
nada del código desplegado; al revés sí habría ventana de error. La red de seguridad existe
(`src/components/pet/adventure/adventure-section.tsx` captura el fallo y degrada solo la sección
Aventuras, dejando en pie detalle, madriguera y entrenamiento), pero es el último recurso.

### 8bis.8. Equipo y calidad de botín R4b

**[Canónico · verificado en dev el 2026-09-08 · aplicada en producción el 2026-09-09 y
verificada contra `pg_class`/`pg_proc`; código R4b desplegado el 2026-09-09 (PR #1146),
con la aceptación jugable aún pendiente]**

**La migración es segura de aplicar antes que el código, y esa es la razón por la que se
aplicó a prod con la app viva.** Reemplaza `start_pet_adventure` y `resolve_pet_adventure`
con la misma firma, pero los tres comportamientos nuevos —inyectar `equipment` en el
snapshot, exigir `p_reward_order` de seis objetos y sellar `qualityBp`— están dentro de
`if ... ruleset_version='r4.2'`. Prod corre r4.1, así que su camino queda **idéntico línea
a línea** al que ya tenía; se comprobó diffeando `pg_get_functiondef` antes y después.
Sin esa guarda no valdría: el validador de r4.1 exige exactamente siete claves en el
snapshot (`Reflect.ownKeys(value).length === fields.length`, `versions/r4.1/snapshot.ts`),
y un `equipment` de más tumbaría cada aventura nueva hasta el despliegue. Si alguien
quita la guarda, este orden deja de ser válido.

Migración `20260908074921_pet_r4b_equipment.sql`. `pet_loadout` guarda `user_id` (PK y FK
a `auth.users`), `weapon_battle_id` y `amulet_battle_id` (FK nullable a `pet_battles`,
`ON DELETE SET NULL`) y `updated_at`. La copia es la victoria original; no hay tabla de
inventario ni reescritura de recompensas antiguas. RLS permite SELECT del dueño. Las cuatro
columnas tienen SELECT para authenticated, cero INSERT/UPDATE para ese rol y escritura para
service_role, comprobado contra privilegios reales en dev (superficie 6 de DRIFT-CHECK).

`set_pet_equipment(p_user,p_slot,p_copy)` valida victoria, dueño, catálogo y ranura antes de
guardar. Null vacía la ranura. Devuelve la fila persistida. Solo service_role ejecuta la RPC;
los helpers `private.pet_owned_copy` y `private.pet_equipment_snapshot` no admiten roles de API.
La clave de bloqueo consultivo `(20260908, hashtext(user_id::text))` se amplía desde aventuras
a selección e inicio de entrenamientos. Ambos inicios capturan el equipo dentro de la misma
transacción, sobrescribiendo el equipment entrante solo para r4.2. Una intención ya creada
se devuelve antes de capturar nada y conserva su snapshot.

`start_pet_training` devuelve `setof pet_battles` y recibe usuario, intención, seed, enemigo,
versión, hash y snapshot. Solo service_role puede ejecutarla. `start_pet_adventure` y
`resolve_pet_adventure` conservan sus firmas y el comportamiento de versiones antiguas.
Al resolver una victoria r4.2 se exige una permutación completa de los seis objetos; el
servidor añade `qualityBp` y `qualityVersion: 1` sin confiar en la calidad entrante.
`private.pet_quality_v1` deriva uno de 8000/9000/10000/11000/12000 a partir de usuario y día
de aventura (MD5, primeros 32 bits, módulo 5), con DateStyle fijado. Cambiar el intento no
cambia esa calidad. Repetir la resolución devuelve lo guardado. Recompensas anteriores se
proyectan a 10000 sin modificar su JSON. Tinta y desencantado quedan pendientes en #1134.

Pruebas ejecutadas: matriz transaccional `supabase/tests/pet_r4b_equipment.sql` en dev y local,
siete tests de composición, bootstrap vacío de 243 etapas con contratos SQL y grants,
concurrencia real por PostgREST (equipar/iniciar y doble resolución), aislamiento de cuentas
y flujo de equipo/entrenamiento/replay contra build de producción local. Ver evidencia en
`docs/testing/2026-09-08-r4b-verificacion.md`. Producción permanece con R4a.

### 8bis.9. Bellotas y fondos del campamento — R5

**[Canónico · reverificado en local/dev/prod el 2026-10-01]**

Spec `docs/superpowers/specs/2026-09-10-mascota-r5-bellotas-design.md`. Migración
`supabase/migrations/20260910101116_pet_acorns.sql`. Reserva la clave de bloqueo consultivo
`20260910` (`20260908` es de aventuras y equipo, no se reutiliza).

`public.pet_acorn_ledger`: una fila por movimiento, ingreso o gasto. `id` uuid PK, `user_id`
(FK `auth.users` cascade), `source_key` text, `amount` integer (positivo o negativo),
`created_at`. **`unique (user_id, source_key)` es donde vive la idempotencia**: recoger dos
veces o comprar dos veces choca contra la restricción, no contra una comprobación en código
que se pueda olvidar. El saldo es `sum(amount)`; no hay columna de saldo que pueda
descuadrarse respecto a sus movimientos. RLS activa; `revoke all` a `public, anon,
authenticated`; política de SELECT solo para el dueño (`auth.uid() = user_id`); `service_role`
con acceso completo.

`public.pet_cosmetics`: `user_id`, `cosmetic_id`, `acquired_at`, PK compuesta `(user_id,
cosmetic_id)` — la misma restricción hace la compra idempotente sin lógica adicional. RLS
activa, mismo patrón de grants y política que el ledger.

`pet_state` gana la columna `camp_scene` (text, nullable; `null` = la escena de siempre). El
fondo activo es una decisión, así que vive en `pet_state` y no en `pet_cosmetics`. Grant
`select (camp_scene)` para `authenticated`; **sin** grant de UPDATE — la escena se lee desde
el cliente y solo la escribe `set_pet_camp_scene` (`service_role`).

**Cinco funciones**, todas `security definer`, `search_path = ''`:

- `private.pet_acorn_pending(p_user, p_epoch)` — sin comprobación de identidad, solo la llaman
  las dos siguientes. Devuelve, de las tres fuentes más la bienvenida, lo que aún no tiene fila
  en el ledger y cuya fecha es `>= p_epoch`.
- `public.pet_acorn_state(p_user, p_epoch)` — devuelve saldo, pendiente, cosméticos poseídos y
  escena activa en un jsonb. `revoke all` a `public, anon, authenticated`; `execute` solo para
  `service_role`.
- `public.claim_pet_acorns(p_user, p_epoch, p_rates)` — bajo `pg_advisory_xact_lock(20260910,
  hashtext(p_user::text))`. Inserta lo pendiente con `on conflict (user_id, source_key) do
  nothing` y devuelve lo insertado, que es el desglose. Las tarifas llegan resueltas desde el
  código (`p_rates` jsonb, `ACORN_RATES` en `src/lib/pet/shop/catalog.ts`); no hay una segunda
  copia en SQL. `revoke all`; `execute` solo `service_role`.
- `public.buy_pet_cosmetic(p_user, p_cosmetic, p_price)` — mismo bloqueo. Si el cosmético ya
  estaba comprado devuelve `{bought:false, owned:true}` sin cobrar; si no, relee el saldo,
  comprueba `p_price` (llega resuelto desde el código, como `p_reward_order` en
  `resolve_pet_adventure`) y en la misma transacción inserta el desbloqueo y la fila negativa
  del ledger. `revoke all`; `execute` solo `service_role`.
- `public.set_pet_camp_scene(p_user, p_scene)` — exige que `p_scene` esté en `pet_cosmetics`
  del usuario, o `null` para la escena de siempre, y actualiza `pet_state.camp_scene`.
  `revoke all`; `execute` solo `service_role`.

**Superficie 6 de DRIFT-CHECK, reverificada en local/dev/prod el 2026-10-01.**
`pet_state`: 10 columnas, SELECT 10, INSERT 7 y UPDATE 6 para `authenticated`.
`camp_scene` no tiene escritura de cliente. La matriz comprueba además las cuatro RPC
por roles (anon/authenticated denegados; service_role autorizado), lectura aislada entre
dos cuentas y rechazo efectivo de saldo/escena fabricados desde el rol autenticado.

**Versionado.** Dev ya aplicó `20260910101116 / pet_acorns` el 2026-09-10.
El fichero se alinea con esa versión; es el SQL de la antigua PR #1178, sin duplicar DDL
ni reaplicar objetos existentes. El manifiesto y el baseline incluyen 270 pasos de
bootstrap: CI exige una instalación vacía antes de integrar el código.

**Pruebas.** `supabase/tests/pet_acorns.sql`, incluida ahora en el gate DB normal:
recogida repetida, compra sin saldo/con saldo/repetida, borrado posterior del hecho,
corte de día/misión/logro y frontera de medianoche de Madrid, RLS y permisos reales.
Ejecutada con rollback en local/dev; cero usuarios y películas fixture restantes.
43 unitarios/componentes, build de producción y tres E2E locales: compra simultánea
con saldo para una sola, doble bienvenida simultánea y recoger/comprar/elegir/recargar.
Evidencia actual: `docs/testing/2026-10-01-r5-entrega.md`.

**Producción.** Migración aditiva aplicada el 2026-10-01, ledger
`20261001084337 / pet_acorns`, antes de publicar el código de la PR #1266.
Se comprobaron objetos, cinco cuerpos/configuraciones de función, ACL, RLS y
grants de columna contra dev: coincidencia completa; sin fixtures en prod.
El asesor de seguridad no detectó hallazgos nuevos en los objetos R5. `ACORN_EPOCH` es
2026-10-02, primer día completo de Madrid posterior al lanzamiento previsto el 1 de
octubre; revalidar el corte antes del primer despliegue y mantenerlo en los posteriores.
La bienvenida de 50 no depende de la época. El ritmo real y el catálogo futuro siguen
en #1017; estos checks no acreditan aceptación de una semana de uso.

## 8ter. Experiencias (#1293, esquema verificado en producción 2026-10-03)

### Diario del creador y sellos (verificado en desarrollo y producción el 2026-12-15)

`private.experience_journals` tiene una fila por experiencia. La clave primaria experience_id referencia experiences.id con borrado en cascada. body contiene un objeto JSONB de hasta 65536 bytes con notas, valoración personal, emoción, campos por categoría, vínculos a obras, encuadre, apariencia de la entrada y detalles privados por momento. RLS está activa, sin permisos directos para anon, authenticated ni PUBLIC. Las tres funciones siguientes se ejecutan con permisos del propietario, search_path vacío y EXECUTE solo para authenticated entre los roles de aplicación.

- experience_read_journal(p_id) devuelve el objeto al creador o NULL.
- experience_write_journal(p_input,p_body,p_id,p_revision) emplea las RPC de alta o edición de la ficha y su control de revisión. Al crear, reutiliza el primer momento, registra los demás y enlaza sus UUID en momentIds. Los acompañantes sin cuenta, favorito y valoraciones de momentos usan las tablas de Experiencias. Las estrellas de cada momento vivido se multiplican por dos para la escala de reseñas. Fotos e invitaciones se procesan después.
- experience_album_index(p_ids) calcula el sello más reciente de cada tipo con asistencia propia confirmada y acceso vigente. Para hasta 20 experiencias propias devuelve además tinta, encuadre y uso de foto. No devuelve el texto del diario.

Migraciones 20261215160000 y 20261215160100 aplicadas en desarrollo y producción. Se verificaron la tabla privada, las firmas de las tres funciones, los permisos y la lectura del índice con el rol authenticated.


**[Canónico · esquema y permisos verificados en local y dev el 2026-10-02;
ocho migraciones aplicadas y verificadas contra producción el 2026-10-03 a las 10:04 UTC]**

Migraciones `20261002092735_experiences_enums.sql` y
`20261002092737_experiences_core.sql`. Dominio colaborativo independiente;
`passes` conserva el estado usuario↔obra. No añaden columnas a tablas existentes.

| Tabla | Contrato |
|---|---|
| `experiences` | Creador inmutable, nombre, single/trip, planned/lived/cancelled, private/participants/profile, fechas opcionales, portada del mismo recuerdo, revisión. |
| `experience_moments` | Nombre, tipo/lugar/fechas y orden único diferible. Máximo 50; crear guarda raíz y primer momento atómicamente. |
| `experience_participants` | Cuenta XOR etiqueta privada, invitación y consentimiento de identidad; máximo 30 incluido creador. |
| `experience_moment_participants` | planned/attended/skipped por persona/momento; FKs compuestas impiden asociaciones entre recuerdos. |
| `experience_favorites` | Un momento favorito por cuenta/recuerdo; FK al miembro y al momento del mismo recuerdo. |
| `experience_photos` | Reserva pending/ready, autor/ruta/MIME y consentimiento de perfil; FK a raíz y momento. |

Las seis tablas tienen RLS y solo SELECT para clientes; mutaciones por RPC
autenticadas. Helpers privados sin recursión, `search_path=''`, EXECUTE de PUBLIC
revocado. Private revoca a aceptados; profile aplica visibilidad/bloqueo del creador.
Invitados privados y cuentas sin consentimiento no se deducen por joins de
asistencia/favoritos. Metadatos brutos de fotos solo dentro del grupo o al autor.
Bucket `experience-photos` privado, JPEG/PNG/WebP, máximo 2 MiB.

RPC iniciales: `experience_create`, `experience_update`, `experience_save_moment`,
`experience_remove_moment`, `experience_reorder_moments`. Ediciones estructurales
exigen revisión y lock de raíz. Cuota `experience_write` (60/minuto) en el contador
atómico existente. Borrar un momento quita favoritos, conserva fotos en galería
raíz y nunca elimina el último momento. Ampliar conserva raíz y primer momento.

`experience_delete(uuid,text)` (local/dev 2026-10-02) exige creador y confirmación
por título; elimina raíz/descendientes y referencias sociales en una transacción.
Devuelve las rutas de fotos únicamente al servidor para la limpieza de Storage,
conservando evidencia privada únicamente si hay denuncia/moderación (§8ter, abajo).

Participación (local/dev 2026-10-02): `experience_invite`, `experience_add_guest`,
`experience_respond_invitation`, `experience_set_attendance`,
`experience_set_guest_attendance`, `experience_set_favorite`,
`experience_set_share_identity`, `experience_remove_participant`. Lock de raíz y
máximo 30 miembros. Invitar cambia Solo yo a Acompañantes aceptados; aceptar
propone presencia, nunca confirma asistencia. Cada cuenta escribe únicamente
su presencia/favorito/consentimiento; el creador solo registra presencia de etiquetas
sin cuenta. Quitar un miembro elimina asistencia/favoritos y conserva fotos.
El creador no puede salir ni ser expulsado. Una cuenta puede retirar consentimiento
aunque la raíz haya vuelto a privada o haya un bloqueo en cualquiera de los sentidos.
La retirada propia usa lock separado del gate de contribución, sin autorizar nuevas
aportaciones. `get_experience_own_memberships` entrega título/fecha y consentimiento
solo de participaciones propias aceptadas sin acceso, para revocar o salir desde el hub.
Un bloqueo creador↔acompañante suspende además su atribución pública, incluso en perfil.

`get_experience_invitations()` deriva destinatario de auth.uid y entrega solo
ID/título/fechas/organizador; sin sesión no devuelve filas. Un pendiente conserva
ese resumen y no abre detalle, incluso si la raíz está en audiencia profile.
Avisos de invitación/aceptación usan el canal social y dedupe por invitación,
sin contexto de título privado. Invitación enlaza al hub para responder.
Pruebas con rollback, perfiles privados, consentimiento/joins REST, límite exacto
y tres cuentas sobre build de producción; incluida en el replay integral de 281 pasos.
`get_experience_companions` usa RLS del invocador y proyecta personas aceptadas del
historial propio accesible completo. Su paginación es independiente de los veinte
resultados y de los filtros activos; no pierde opciones al filtrar o no tener resultados.

Fotos (local/dev 2026-10-02, `20261002112531_experiences_photo_mutations.sql`):
reserva autenticada de ruta generada en servidor; máximo 40 incluyendo pending.
Confirmar exige objeto en el bucket privado, MIME coincidente y tamaño 1..2 MiB.
La aplicación verifica además la firma antes de reservar. Fallos de subida o pérdida
de membresía cancelan la reserva y compensan los bytes. Solo el autor puede publicar
su imagen; portada exige creador, autoría propia, ready y mismo recuerdo.

`get_experience_visible_photos` devuelve metadatos autorizados sin rutas ni identidad
sin consentimiento; `get_experience_cover_photos` resuelve portadas en lote con el
mismo gate. El endpoint de bytes consulta `experience_can_read_photo` con la sesión
en cada petición antes de usar servicio. Respuesta 404 uniforme al revocar permisos,
MIME explícito, nosniff, private/no-store; sin URL firmada ni optimizador compartido.

El autor saliente puede retirar consentimiento y eliminar su aportación sin volver
al grupo. `get_experience_orphan_photos` devuelve solo sus IDs/fechas para gestión
desde el hub. Para reconocer cuál retirar, `experience_can_preview_own_photo` y
`/api/experience-photos/[id]/own` autorizan exclusivamente ready del autor actual,
sin abrir grupo, servir fotos ajenas/pending ni raíces moderadas. El borrado encola rutas
en `private.experience_photo_cleanup`, tabla con RLS y acceso solo servicio. La
limpieza comprueba ausencia de metadatos vivos y evidencia de moderación antes de
borrar Storage; un fallo conserva la cola. Evidencia conserva bytes y cierra la cola.
RPC de limpieza/evidencia solo servicio, sin EXECUTE de PUBLIC/anon/authenticated.
El script `scripts/experiences/cleanup-pending-photos.mjs` exige proyecto dev/local
coincidente con el entorno, empieza en dry-run, limita lotes a 100 y antigüedad a
una hora mínima. `--kind=deleted` recupera borrados pendientes de Storage; el modo
predeterminado solo retira reservas pending antiguas. Nunca elimina fotos ready.
Sin columnas añadidas a tablas previas; incluida en el replay integral de 281 pasos.

Publicación y moderación (local/dev 2026-10-02,
`20261002120712_experiences_social_visibility.sql`): `experience_publish` exige
creador y audiencia profile, bloquea la raíz y devuelve el mismo post en llamadas
simultáneas. Índice parcial único por raíz, kind/ancla experience y fuente nula;
el guard rechaza INSERT directo. `experience_unpublish` conserva el recuerdo.
Los posts, targets de comentarios/reacciones y notificaciones consultan el acceso
actual a la raíz: privacidad, bloqueo o retirada revocan también descendientes.

`get_profile_experiences` excluye invitaciones pendientes; Vividas requiere
asistencia propia confirmada. Un tercero solo ve raíces profile, con consentimiento
individual para acompañantes y perfil visible. El creador aparece en su propio
perfil público por su elección explícita de audiencia. Lecturas con sesión, sin
caché compartida; feed/detalle usan proyecciones en lote, sin simular ItemType.

`experience_report` exige visibilidad actual dentro de la RPC SECURITY DEFINER;
un tercero, pendiente o exmiembro sin acceso no puede generar denuncia/evidencia.
Devuelve confirmación sin snapshot. Los snapshots de raíces
y posts de experiencias quedan ocultos al reporter y contienen fotos ready como
evidencia privada. La moderación admite experience; restaurar la raíz conserva
las retiradas independientes de posts. Borrar un post conserva el recuerdo y un
post borrado administrativamente no se recrea al publicar. Borrar la raíz captura
evidencia antes de cascadas solo si hay denuncia/moderación; pending no se retiene.
`admin_moderation_photo` exige administrador y entrega ruta/MIME únicamente al
endpoint administrativo, con bytes private/no-store. Bootstrap final: 281 pasos,
reconstruido desde cero y verificado con todas las regresiones SQL.
`20261002125917_experiences_advisor_hardening.sql` añade índice para FK compuesta
de asistencia, initplan de auth.uid en fotos y policy false en la cola privada.
`20261002132635_experiences_review_fixes.sql` corrige retirada tras bloqueo, denuncia
sin acceso, filtro del historial completo y vista previa exclusiva de fotos propias.
Se comprobaron objetos/ACL reales: seis tablas RLS, cero escritura directa de cliente
y cero EXECUTE de PUBLIC en los contratos nuevos. Sin columnas nuevas en tablas
existentes, no hay grants finos que ampliar. Advisors de SECURITY DEFINER de lecturas
públicas son deliberados y probados con identidades diferentes. Las ocho migraciones
se aplicaron y verificaron en producción el 2026-10-03 a las 10:04 UTC: seis tablas
públicas y la cola privada con RLS, sin escritura directa de anon/authenticated;
bucket privado de 2 MiB y MIME JPEG/PNG/WebP. Los 68 contratos y helpers comprobados
coinciden con dev en firma, cuerpo normalizado, SECURITY/configuración y ACL.
Los nuevos contratos tienen cero EXECUTE de PUBLIC. La comprobación de producción
no repite la matriz multiusuario local/dev ni escribe fixtures.
La [evidencia de release](../testing/2026-10-03-experiencias-release.md) distingue
el esquema de la integración y despliegue del código, seguidos en PR #1323 y #1293.

La novena migración `20261003153110_guard_comment_target_recursion.sql` corrige
la recursión de comentarios dependiente del planner (#1335). La rama `comment`
de `public.can_view_target` comprueba mediante CASE `c.id = p_target_id` y
`t.id = c.interaction_target_id` antes de autorizar recursivamente al padre.
`experiences_target_planner.sql` y el fixture social original pasan en dev con
rollback. Aplicada después en producción y verificada el 2026-10-03 a las
15:36:19 UTC: cuerpo idéntico a dev y firma, SQL/STABLE, SECURITY DEFINER,
search_path vacío, dueño postgres y ACL conservados. El ledger incluye la
versión canónica `20261003153110`; no se siembran actores de prueba en producción.
Enums aditivos: ancla/kind/target `experience`; notificaciones `experience_invited`,
`experience_accepted`, `followed_experience`. Se conservan `joint`/`joint_viewing`.
Tipos nuevos generados desde el esquema local y añadidos sin sustituir contratos
previos de main. Pruebas SQL con siete actores y rollback; carrera local produce
un éxito y un conflicto, sin perder momentos.

### 8ter.1 Reseñas por momento (2026-10-04; verificado en dev y en producción)

Migraciones `20261004100000_experience_reviews_enums.sql` (sola, en su transacción),
`20261004100100_experience_moment_kinds.sql`, `20261004100200_experience_reviews_core.sql`,
`20261004100300_experience_reviews_social.sql`,
`20261004100400_experience_reviews_moderation.sql` y
`20261004100500_experience_reviews_notify_access.sql` (destinatarios del aviso con acceso
actual; aplicada en dev el 2026-10-04 con el mismo ACL). Contrato:
[spec](../superpowers/specs/2026-10-04-experiencias-resenas-design.md) (histórica).

**Enums aditivos:** `post_kind`, `post_source_kind` y `target_kind` ganan
`experience_review`; `notification_type` gana `experience_reviewed`.

**Tipos de momento.** `experience_moments.kind` sigue siendo `text` con CHECK, ahora de
10 valores: `concert, show, exhibition, museum, walk, food, festival, sport, nature, other`.
La lista vive en `private.is_experience_kind(text)` (SQL, IMMUTABLE, `search_path=''`;
`coalesce(...,false)`, así que un kind nulo es inválido; EXECUTE a `anon`/`authenticated`,
no a PUBLIC). La usan `experience_create`, `experience_save_moment`,
`get_profile_experiences` y `get_own_experiences_ranked`.

**Tabla `public.experience_moment_reviews`.** Una reseña por persona y momento.

| Columna | Regla |
|---|---|
| `id` | `uuid` PK, `gen_random_uuid()` |
| `experience_id` | `uuid not null` → `experiences(id)` `on delete cascade` |
| `moment_id`, `participant_id` | `uuid not null`; FK compuestas `on delete cascade`: `(moment_id,participant_id)` → `experience_moment_participants`, `(moment_id,experience_id)` → `experience_moments(id,experience_id)` y `(participant_id,experience_id)` → `experience_participants(id,experience_id)` |
| `author_id` | `uuid not null` → `auth.users(id)` `on delete cascade` |
| `rating` | `smallint null`, `check (rating between 1 and 10)` |
| `body` | `text null`, `check (body=btrim(body) and char_length(body) between 1 and 4000)` |
| `share_with_profile` | `boolean not null default false` (consentimiento por reseña) |
| `created_at`, `updated_at` | `timestamptz not null default now()` |

- `check (rating is not null or body is not null)` y `unique (moment_id,participant_id)`.
- Índices: `experience_moment_reviews_root(experience_id)`, `_author(author_id)`,
  `_moment_root(moment_id,experience_id)` y `_person_root(participant_id,experience_id)`
  (cubren las FK compuestas).
- RLS activa. `revoke all` de `public`, `anon`, `authenticated`; **`grant select`** a
  `anon`/`authenticated` (SELECT en las 10 columnas, sin otro privilegio de columna);
  todo a `service_role`. Cero escritura directa: se escribe solo por RPC. Al no haber
  grants finos por columna no hay que ampliarlos (superficie 6 de `DRIFT-CHECK.md`); en
  dev se comprobó que los privilegios de columna son solo SELECT.
- Policy `experience_moment_reviews_read` (SELECT): `private.can_view_experience_review(id)`.

**Helper `private.can_view_experience_review(p_id uuid)`** (SQL, STABLE, SECURITY DEFINER,
`search_path=''`; EXECUTE a `anon`/`authenticated`, no a PUBLIC). Exige experiencia
`lived`, `private.moderation_available('experience_review', id)`,
`private.can_view_experience(experiencia)` y que no haya bloqueo entre el que mira y el
autor (`public.users_are_blocked`). Después, dos ramas:

- **Grupo** (`private.can_contribute_experience`): ve todas las reseñas.
- **Fuera del grupo:** `audience='profile'`, `share_with_profile`, `share_identity` del
  participante con invitación `accepted`, `public.can_view_profile(autor)` y **sin bloqueo
  entre el creador y el autor** en ninguna dirección (misma regla que
  `can_view_experience_participant`).

**Triggers.**

| Trigger → función | Tabla y momento | Efecto |
|---|---|---|
| `experience_moment_reviews_guard` → `private.guard_experience_review` | reviews, BEFORE INSERT/UPDATE de rating, body, moment_id, participant_id, author_id | Exige asistencia `attended`, participante con cuenta (`user_id=author_id`) aceptado y experiencia `lived`; si no, `42501`. Fija `updated_at`. |
| `experience_attendance_review_guard` → `private.guard_reviewed_attendance` | `experience_moment_participants`, BEFORE UPDATE de `attendance_state` | Rechaza con **`PT409`** salir de `attended` mientras exista reseña. Ningún camino la deja huérfana. |
| `experience_review_cleanup_post` → `private.cleanup_experience_review_post` | reviews, AFTER DELETE o UPDATE de `share_with_profile` | Si se borra la reseña o se retira el consentimiento, borra su post con `private.delete_experience_review_post`. |
| `experience_review_cleanup_target` → `private.cleanup_social_target('experience_review')` | reviews, AFTER DELETE | Cierra denuncias del target (`actioned`, `target_deleted_at`) y limpia `interaction_targets`/`notifications` de ese kind. |
| `moderation_capture_delete` → `private.capture_moderation_deletion` | reviews, BEFORE DELETE | Captura evidencia solo bajo marcador de moderación de un administrador. |

`private.delete_experience_review_post(uuid)` toma el marcador `private.moderation_operations`
solo si el post no está disponible (moderado) y solo lo retira si lo añadió él: la retirada
del autor borra el post aunque haya moderación, sin escribir historial falso.

**RPC (SECURITY DEFINER, `search_path=''`, identidad de `auth.uid()`; EXECUTE solo a
`authenticated`, revocado a `public`/`anon`):**

| RPC | Lock | Comportamiento |
|---|---|---|
| `experience_save_moment_review(p_moment_id uuid, p_rating smallint, p_body text)` | `experience_lock` | Upsert de la reseña propia; exige miembro con asistencia `attended` en experiencia `lived`. Rating 1–10 o nulo; `body` recortado ≤ 4000. Ambos nulos borra. Rechaza (`42501`) editar o vaciar una reseña retirada por moderación. Devuelve `id`, `experienceId`, `created` y `notifyUserIds`: miembros aceptados con cuenta y **acceso actual** (audiencia no `private` salvo el creador, sin bloqueo con el creador en ningún sentido, experiencia no retirada por moderación), salvo el autor y quien esté bloqueado con él; vacío si la reseña ya existía (`20261004100500`). |
| `experience_set_review_sharing(p_review_id uuid, p_enabled boolean)` | activar: `experience_lock` + `can_contribute_experience`; **desactivar: `experience_withdrawal_lock`** | Solo autor; relee la fila `for update`. Desactivar borra el post vía trigger. |
| `experience_delete_moment_review(p_review_id uuid)` | **`experience_withdrawal_lock`** | Solo autor; borra la reseña (y el post por trigger). |
| `experience_publish_review(p_review_id uuid)` | `experience_lock` | Solo autor; exige `share_with_profile` y experiencia `profile` + `lived`. Idempotente (devuelve el post existente); un post moderado → `publication unavailable`. |
| `experience_unpublish_review(p_review_id uuid)` | **`experience_withdrawal_lock`** | Solo autor; borra el post y conserva la reseña. |
| `experience_report_review(p_review_id uuid, p_reason text, p_details text default null)` | `experience_lock` | Exige visibilidad actual comprobada dentro de la RPC y que no sea propia (`42501`); motivo en `spam, harassment, spoiler, hate, other`; detalles ≤ 2000. |
| `get_experience_review_publications(p_ids uuid[])` | — | SQL, STABLE, SECURITY DEFINER; `(review_id, post_id)` de las reseñas **propias** (máx. 200 ids). |

Retirar el consentimiento, borrar y despublicar usan `private.experience_withdrawal_lock`:
funcionan aunque haya bloqueo o moderación, como `experience_set_share_identity`.

**`experience_set_attendance`** cambia de firma: `drop function (uuid,text)` y nueva
`(p_moment_id uuid, p_state text, p_drop_reviews boolean default false)`. El trigger rechaza
orfandad con `PT409`; con `p_drop_reviews=true` y estado distinto de `attended`, la RPC borra
antes la reseña (y su post por trigger). Solo existe la sobrecarga de tres argumentos
(verificado en dev).

**Media derivada.** `get_experience_rating_summaries(p_ids uuid[])` →
`(experience_id, moment_id, avg_rating numeric, rating_count integer)`; **SECURITY INVOKER**,
STABLE, `grouping sets` por experiencia y por momento, solo filas con `rating`, máx. 100 ids,
EXECUTE a `anon`/`authenticated`. Promedia **solo las reseñas que la RLS deja ver a quien
llama**: fuera del grupo cuenta solo las compartidas y puede diferir de la media del grupo.
Sin `use cache` (regla #437).

**Hub por nota.** `get_own_experiences_ranked(p_state, p_kind, p_companion, p_offset)` →
`setof experiences`, SECURITY INVOKER, solo `authenticated`; orden por media visible
descendente (sin nota al final), `created_at desc`, `id desc`; paginación por offset
(≤ 10 000), 21 filas.

**Posts de reseña.** `posts.kind='experience_review'`, `anchor_type='experience'`,
`anchor_id=experience_id`, `source_kind='experience_review'`, `source_id=review_id`, cuerpo
nulo (nota y texto se leen en vivo de la reseña). Índice parcial único
`posts_one_experience_review(source_id) where kind='experience_review'`.
`private.guard_experience_post` valida: INSERT solo con marcador de operación (RPC), `body`
nulo, reseña propia con `share_with_profile`, experiencia `profile` + `lived` y disponible
para moderación. **No se recrea** un post que un administrador retiró o eliminó
(`private.moderation_history` con `remove`/`delete`, con la retirada aún activa en el primer
caso) → `publication unavailable`. La policy restrictiva `posts_experience_visible`
(recreada) añade, para ese kind, `private.can_view_experience_review(source_id)`, y
`public.can_view_target` aplica el mismo gate en su rama `post` y gana la rama
`experience_review` (→ `can_view_experience_review`).

**Moderación.** `private.moderation_state_kind_check` admite `experience_review`;
`moderation_available('experience_review', id)` sigue a la disponibilidad de la experiencia;
`admin_moderation_list`, `moderation_row_available`, `admin_moderate_content`,
`capture_moderation_deletion`, `prepare_content_report` y `social_target_owner_id` ganan su
rama. La policy restrictiva `content_reports_experience_evidence_private` pasa a
`target_type not in ('experience','experience_review')`: quien denuncia no lee la evidencia.
Borrar una reseña desde moderación registra una fila `delete` de kind `experience_review`.

**Verificación en dev (2026-10-04).** Contra objetos reales: 13 funciones (las 12 del plan más
`delete_experience_review_post`), `relrowsecurity=true`, políticas
`experience_moment_reviews_read`, `posts_experience_visible` y
`content_reports_experience_evidence_private`, grants de tabla solo SELECT para
`anon`/`authenticated`, cuatro triggers propios sobre la tabla y cero EXECUTE de PUBLIC
(de las RPC públicas, solo `get_experience_rating_summaries` es ejecutable por `anon`; los
helpers `private.can_view_experience_review` y `private.is_experience_kind` también tienen
EXECUTE para `anon`, pero viven en el esquema `private`, fuera de la API).
`supabase/tests/experiences_reviews.sql` PASS con rollback y sin datos persistidos.
Bootstrap local: 288 pasos (con `20261004100500`). **Producción:** seis migraciones aplicadas el 2026-10-04 en el orden del manifiesto (enums sola primero), tras comprobar que los digests de las funciones reescritas coincidían con dev; mismos objetos, ACL, políticas y triggers que en dev, y digest de las 77 funciones de Experiencias y moderación idéntico al de dev. Código desplegado con la PR #1376 (merge `bcd3c869`). Fuente y límites: [informe de producción](../testing/2026-10-04-experiencias-resenas.md#verificación-de-producción-y-alcance-2026-10-04), recogido en PR #1378; sin fixtures ni recorrido autenticado de reseñas acreditados en producción.

### 8ter.2 Lugares (2026-10-05; verificado en dev y en producción)

Migración `20261005100000_experience_places.sql`. Contrato:
[spec](../superpowers/specs/2026-10-05-experiencias-lugares-design.md).

**`public.places`** (catálogo global): `id uuid` PK, `provider text` (CHECK `in ('osm')`),
`provider_ref text` (CHECK `^[NWR][0-9]+$`), `name` (1–240), `category` (3–120), `layer`
(CHECK `poi|city|region|country`), `lat`/`lng` (rangos válidos), `city`/`region`/`country`
(≤240, nulables), `country_code` (`^[A-Z]{2}$`), `wikidata_qid` (`^Q[0-9]+$`), `created_at`,
`updated_at`; `unique (provider, provider_ref)`. RLS activa; política `places_read` (select a
`anon` y `authenticated`, `using (true)`); `revoke all` + `grant select` a `anon, authenticated`.
Ningún cliente escribe: ni insert, ni update, ni delete.

**`experience_moments.place_id`** `uuid references places(id) on delete set null`, con índice
parcial `experience_moments_place` (`where place_id is not null`). No hay grants por columna en
`experience_moments` (se escribe solo por RPC SECURITY DEFINER), así que la superficie 6 de
`DRIFT-CHECK.md` no cambia.

**`public.place_upsert(p_input jsonb) returns uuid`**: SECURITY DEFINER, `search_path=''`,
`execute` **solo `service_role`** (revocado a `public`, `anon`, `authenticated`). Upsert por
`(provider, provider_ref)`; conserva `wikidata_qid` previo si el nuevo es nulo. Solo se llama
desde el servidor tras verificar la firma HMAC de la sugerencia: una RPC `authenticated` se
saltaría la firma.

**`private.experience_input_place(p jsonb)`**: resuelve `placeId` (id válido y existente, si no
`22023`) o, sin `placeId`, el texto libre `placeLabel`. Sin grants a clientes.

**RPC `experience_create` / `experience_save_moment`** (mismas firmas, `create or replace`):
- Claves nuevas `placeId` (uuid de `places`) y, solo en guardado, `keepPlace` (boolean).
- `place_label` es una **instantánea** del nombre oficial al enlazar; un `place_upsert` posterior
  que refresque el nombre **no** la reescribe. Por eso ninguna lectura cambia.
- `placeId: null` es inválido (`22023`): hay que **omitir la clave** si no hay lugar.
- `keepPlace` conserva `place_id` y `place_label` intactos; solo vale para un momento existente
  y **nunca junto a `placeId`** (`22023`).

**Estado por entorno.** Dev (`biblioshare-dev`) aplicada el 2026-10-05; `supabase/tests/experiences_places.sql`
PASS con rollback; 0 filas residuales; `experience_create`/`experience_save_moment` ejecutables
por `authenticated` y no por `anon`; `private.experience_input_place` no ejecutable por
`authenticated`; una sola sobrecarga de `experience_create`. **Producción** (`biblioshare`)
aplicada el 2026-10-05 ([#1399](https://github.com/borjar20/Biblioshare/issues/1399)). Antes de aplicar
se comprobó que las dos RPC vivas eran las de `20261004100100` (1380/2118 caracteres, sin `placeId`).
Después: md5 de `experience_create`, `experience_save_moment`, `place_upsert` y
`private.experience_input_place` idénticos a dev; SECURITY DEFINER y `search_path=''` donde
corresponde; `places` con RLS, SELECT para `anon`, sin INSERT para `authenticated`; `place_upsert`
solo para `service_role`; una sola sobrecarga de cada RPC. El test SQL no se repitió en producción
(siembra actores en `auth.users`; el proyecto no siembra fixtures en prod). e2e `e2e/experiencias-lugares.spec.ts`: 1 passed contra
`next build`/`next start` el 2026-10-05. Requiere `PLACES_SIGNING_SECRET` en el entorno.

## 8quater. Notas en el margen (#1380; verificado en dev y en producción el 2026-10-05)

**[Canónico · esquema y permisos verificados en `biblioshare-dev` el 2026-10-05 contra
pg_proc/pg_class/pg_policies/pg_trigger y `supabase/tests/margin_notes.sql` (PASS con rollback);
entorno: dev y prod. Las seis migraciones se aplicaron en producción el 2026-10-05, hacia las
07:47 UTC y antes del código. Se verificaron en prod contra pg_proc, pg_class, pg_policies,
pg_trigger y los grants por columna; el md5 de `pg_get_functiondef` coincide con dev en las
siete funciones redefinidas o nuevas. La matriz SQL no se ejecuta en prod.]**

Seis migraciones: `20261004120000_margin_notes_enums.sql` (sola, en su transacción),
`…120100_margin_notes_core.sql`, `…120200_margin_notes_opening.sql`,
`…120300_margin_notes_social.sql`, `…120400_margin_notes_reports.sql` y
`…120500_margin_notes_select_own.sql`. Contrato de producto:
[spec](../superpowers/specs/2026-10-04-notas-en-el-margen-design.md) (histórica; su §8 recoge
las correcciones de implementación). Una nota es un texto que un autor ancla a un punto de una
obra y que solo llega a quien le sigue cuando ese lector alcanza el punto. Dominio independiente
de `notes` (citas/notas privadas con política pública, ver
[decisiones](./decisiones.md)); `passes` sigue siendo el estado usuario↔obra y de él se deriva
el progreso del lector.

**Enums aditivos:** `target_kind` gana `margin_encounter`; `notification_type` gana
`margin_note_dedicated`, `margin_commented` y `margin_liked`. Tipos nuevos:
`margin_audience` (`followers | person`) y `margin_found_via` (`progress | finish | retro`).

| Tabla | Contrato |
|---|---|
| `margin_notes` | `id`, `author_id` (default `auth.uid()`, FK `auth.users` cascade), `item_type`/`item_id` (polimórfico, sin FK; entra en el guard de catálogo), `anchor jsonb`, `chapter_label`, `body`, `is_spoiler`, `audience`, `recipient_id` (FK cascade), `created_at`, `edited_at`. CHECK de ancla (`private.margin_anchor_valid`), de cuerpo (recortado, 1–2000), de capítulo (obligatorio y 1–80 en libros, nulo en el resto) y de destinatario (`audience='person'` ⇔ `recipient_id`, y nunca el propio autor). Índices por obra, por autor y por destinatario. |
| `margin_note_encounters` | Una nota abierta a un lector: `note_id` (cascade), `reader_id` (cascade), `found_at`, `found_via`, `seen_at`, `notified_at`; único `(note_id, reader_id)`. **Nadie escribe aquí desde el cliente**: solo los triggers de apertura (SECURITY DEFINER). |

**Formas de ancla** (`margin_anchor_valid`, IMMUTABLE): `{"kind":"finish"}` exacto (cualquier
obra); `ratio` solo en libros, con exactamente `ratio` (0,1], `page` y `pages` enteros y
`1 ≤ page ≤ pages`; `episode` solo en series, con exactamente `season` y `episode ≥ 1`.

**Grants por columna (superficie 6 de `DRIFT-CHECK.md`).** `margin_notes` para `authenticated`:
`select`, `delete`, `insert` en exactamente nueve columnas (`author_id, item_type, item_id,
anchor, chapter_label, body, is_spoiler, audience, recipient_id`) y `update` solo en `body`,
`chapter_label`, `is_spoiler`. **Ancla, obra y audiencia son inmutables por falta de grant, no
por trigger**, para que `merge_book_into` (SECURITY DEFINER) pueda reasignar `item_id`.
`margin_note_encounters`: `select` y `update (seen_at)` únicamente. `service_role`: todo.
Cualquier columna nueva exige revisar estos grants (#375).

**Invariante de privacidad.** Una nota la ve **su autor, o un lector con encuentro que siga al
autor (`follows.status='accepted'`) y sin bloqueo entre ambos**. Lo decide
`private.can_read_margin_note(id)`; el encuentro (y su hilo) lo decide
`private.can_read_margin_encounter(id)`: lo ve el autor o el lector mientras el lector siga al
autor y no haya bloqueo, así que **el hilo desaparece para los dos a la vez**. Bloquear borra
los follows entre ambos (trigger de `20260730191652`), y con ello el acceso.

**Políticas (6).** `margin_notes_select` = `author_id = auth.uid() OR
private.can_read_margin_note(id)`; `margin_notes_insert` (`author_id = auth.uid()`),
`margin_notes_update` y `margin_notes_delete` (`author_id = auth.uid()`);
`margin_encounters_select` (`private.can_read_margin_encounter(id)`) y `margin_encounters_seen`
(update, `reader_id = auth.uid()`). ⚠️ **La primera rama de `margin_notes_select` es
imprescindible:** `INSERT … RETURNING` (la acción usa `.select('id')`) evalúa la política de
select sobre la fila recién insertada, pero `can_read_margin_note` es STABLE y consulta
`margin_notes` con el snapshot de INICIO de la sentencia, así que no ve esa fila y el insert se
rechazaba con 42501. Lo encontró el E2E y lo corrige `…120500`.

**Helpers y grants.** `private.margin_anchor_valid`, `can_read_margin_note` y
`can_read_margin_encounter` tienen `execute` para `authenticated` (las políticas y la CHECK se
evalúan como quien llama; USAGE en `private` ya existe); `margin_anchor_valid` también para
`service_role` (la CHECK corre en fixtures y tareas de servidor). El resto (`margin_reached`,
`open_margin_notes`, los `margin_on_*`, `guard_margin_note`, `sync_margin_encounter_target`)
son internos o de trigger y no tienen grants. `search_path=''` en todos.

**Guard de escritura (`margin_notes_guard`, BEFORE INSERT/UPDATE).** En insert: una nota
`person` solo a quien sigue al autor y sin bloqueo (`42501 recipient must follow author`); una
nota de episodio solo si está emitido (`22023 episode not aired`); `created_at` y `edited_at`
los pone el servidor. En update, `edited_at` solo cambia si cambian cuerpo, capítulo o
spoiler (una fusión que solo cambia `item_id` no es edición). «Autor = quien llama» lo impone
la política de insert: dentro de la función SECURITY DEFINER `current_user` es el dueño.

**Apertura (triggers que crean encuentros).** `private.open_margin_notes(lector, tipo, obra,
via, nota?, autor?)` inserta encuentros (`on conflict do nothing`) para las notas que el lector
puede recibir —`followers`, o `person` dirigidas a él—, de autores que sigue y sin bloqueo, y
para las que `private.margin_reached` es cierto:

- Alcanzado = pase `completed` de esa obra, **o** episodio visto (`episode_watches`) exacto del
  ancla, **o** posición del pase en un libro `page >= ceil((ratio + greatest(0.03, 5/pages)) *
  pages - 1e-9)` con `pages = coalesce(edición del pase, libro).total_pages`. **El umbral SQL
  espeja `src/lib/margin/threshold.ts`: si cambias uno, cambia el otro y sus pruebas.** El
  margen hacia atrás (precedente #471) hace que quien lee por la ratio no vea la nota hasta
  estar un poco más allá del punto, y nunca antes.
- `margin_open_on_pass` (AFTER INSERT/UPDATE de `position`, `status` en `passes`; cubre
  sesiones, cierres e importaciones; `via` = `finish` si el pase está `completed`, si no
  `progress`), `margin_open_on_episode` (AFTER INSERT en `episode_watches`),
  `margin_open_on_note` (nota nueva: encuentro **retroactivo y en silencio** para quien ya
  tiene pase de la obra) y `margin_open_on_follow` (follow que pasa a `accepted`: el nuevo
  seguidor recibe lo que ya superó, `via='retro'`).

**Target `margin_encounter` (hilo privado).** `margin_encounters_sync_target` (AFTER INSERT/DELETE)
registra cada encuentro en `interaction_targets` como `kind='margin_encounter'`, `source_id` =
encuentro, `owner_id` = autor de la nota, `audience_kind='profile'` y `audience_id` = lector
(no hay audiencia nueva `encounter_pair`: `can_view_interaction_target` resuelve por `kind`
antes que por audiencia, como `experience`), `href='/margen/<id>'`, comentable y reaccionable,
con `margin_commented`/`margin_liked`. Al borrar el encuentro se borra su target y, por
cascada, comentarios, reacciones y avisos. Se rellenaron los encuentros previos al trigger.
Ramas añadidas: `private.can_view_interaction_target` y `public.can_view_target` →
`private.can_read_margin_encounter`.

**Moderación del hilo condicionada a la relación.** `private.social_target_owner_id` devuelve
al autor de la nota como «dueño» de un `margin_encounter` **solo mientras el lector siga
sosteniendo el follow y no haya bloqueo en ningún sentido**; si no, devuelve nulo y el autor
pierde moderación y lectura de las respuestas del lector.

**RPC `public.margin_claim_notices()`** (VOLATILE, SECURITY DEFINER, `search_path=''`;
`execute` solo `authenticated`, sin `anon`; exige `auth.uid()`). Marca `notified_at` y devuelve
`(encounter_id, reader_id, author_id, target_id, item_type, item_id, chapter_label)` de los
encuentros de notas **dedicadas** (`audience='person'`) sin avisar en los que quien llama es
autor o lector, con follow vigente y sin bloqueo. Quien reclama primero se lleva el aviso. El
push se envía luego desde TypeScript (`src/lib/margin/deliver.ts` → `notify`), con categoría
push `social` (deuda: #1387). **Límites asumidos:** el aviso se reclama y después se envía, así
que si `notify` falla tras reclamar, ese aviso se pierde; las importaciones que abren notas no
llaman a la entrega, y el aviso espera a la siguiente reclamación de cualquiera de las dos
personas; cambiar la edición de un pase, el total de páginas o fusionar libros no reevalúa
notas (llegan con la siguiente posición o cambio de estado).

**Denuncia.** `content_reports.target_type='margin_encounter'`: la rama de
`private.prepare_content_report` fija como denunciado a `margin_notes.author_id` y guarda en el
snapshot cuerpo, capítulo, obra, ancla, id del encuentro y fecha (sobrevive al borrado de la
nota). Las acciones de moderación administrativa sobre la nota **no están hechas** (#1384).
Pendiente de decisión, ver [decisiones](./decisiones.md): si los administradores pueden leer
comentarios de hilos privados por la ruta global de moderación (`has_min_role('admin')`).

**Integridad de catálogo.** `margin_notes` entra en `private.catalog_reference_rules()`
(`restrict`, par 16) con su `trg_catalog_reference_item_type`, y `merge_book_into` la repunta
(`update public.margin_notes set item_id = p_winner`), reemitida desde `20261001102000`. Ver §2
y §2.2.

## 8quinquies. Novedades culturales (2026-10-06; aplicado y verificado en local, biblioshare-dev y producción)

Los anuncios públicos no son el estado de una biblioteca ni una segunda watchlist.
`cultural_releases` conserva una instantánea que puede explorarse sin crear una fila de catálogo:
identidad `id`, `work_key` para agrupar obra y `source/source_key` únicos para el lanzamiento;
`item_type` (`book/movie/series`), modalidad (`cinema/digital/series/season/book/book_translation`),
temporada positiva solo para `season`, mercado `ES/INT`, idioma, título/subtítulo/portada/sinopsis,
autor/editorial/ISBN opcionales, atribución y URL de la fuente. La plataforma digital solo se
guarda con evidencia y únicamente en modalidad digital. Los vínculos opcionales apuntan a
`books`, `movies`, `series` y `book_editions`; una edición vinculada debe pertenecer al libro.
El mercado forma parte de la identidad inmutable del lanzamiento: los anuncios ES e INT
coexisten bajo la misma obra, con claves de fuente y consentimientos separados. Una fecha
internacional no se transforma en un estreno español ni hereda automáticamente sus avisos.

**Calidad de información (delta 2026-10-07, esquema aplicado y verificado en local/dev/producción).**
`synopsis_language` es texto nullable con código de idioma validado; registra el idioma del
texto y es independiente de `language` (edición/doblaje) y de `market`. NULL significa
procedencia no registrada, por compatibilidad con anuncios y notificaciones anteriores.
El sincronizador consulta primero es-ES y completa sólo lo necesario con en-US y las
imágenes oficiales de TMDB. El título legible español, las fechas y las temporadas
proceden de la respuesta original; no se convierten fechas internacionales en españolas.
La nueva columna es legible por anon/authenticated; sólo service_role recibe escritura.
La RPC conserva su firma de dos argumentos, SECURITY INVOKER y el bloqueo/token del intento.
Una portada/sinopsis nula o compuesta sólo por espacios conserva la información conocida;
una sinopsis nueva actualiza también su idioma. Metadatos por sí solos no aumentan revision
ni disparan avisos. No hay umbral de popularidad, votos o ISBN para admitir un anuncio. En producción,
la verificación de las 08:57:59 UTC confirma 32 columnas, permisos de lectura públicos
y escritura sólo de servicio, función idéntica a dev/local tras normalizar CRLF,
políticas RLS y los 311 anuncios previos intactos. No se insertaron fixtures productivos.

La presentación agrupa las modalidades antes de exigir portada HTTPS segura y sinopsis no
vacía. La vista publicada de Explorar separa obras limitadas en una lista plegable;
el candidato Paper con calendario lateral (PR #1455) las hace accesibles arriba en
«Información limitada» para el mes/día elegido, conservando motivos y acciones. La
agenda mensual deriva de los mismos anuncios, sin nuevas tablas: sólo marcas para
fechas exactas, meses parciales en su mes y año/unknown en «Sin mes confirmado».
La obra abierta conserva todas sus modalidades. El bloque de
Inicio filtra completas **antes** del límite: cuatro obras en el candidato de Inicio público
Paper #1450 y tres en el Inicio personal. El abanico y el bloque público comparten lectura
sin sesión mediante React.cache sólo durante el render actual; no hay caché persistente
ni de elecciones personales. Lo que esperas y los enlaces
al anuncio mantienen todos los lanzamientos y sus acciones. La consulta de datos no crea
catálogo ni pases. Pruebas: `supabase/tests/release_information_quality.sql` y
`docs/testing/2026-10-07-novedades-quality.md`.

`date_value` preserva exactamente `YYYY-MM-DD`, `YYYY-MM` o `YYYY`, junto con `date_precision`
(`day/month/year/unknown`); desconocida exige `NULL`. Un CHECK comprueba el calendario real,
incluidos bisiestos. No se añade un día para ordenar o avisar. `book_translation` representa
primera traducción al castellano y solo admite `es` o `es-ES`. `checked_at` registra una revisión
efectiva; modificar portada/título o volver a consultar una fuente no aumenta `revision`.
Un trigger controla el número de revisión; el cliente no puede escribirlo directamente.

Solo `published/cancelled` son legibles por `anon/authenticated`. La cancelación conserva la
identidad pública del anuncio para sus avisos. `draft` solo lo ve administración, consultando
el rol autoritativo de `profiles`. Los clientes no reciben INSERT/UPDATE/DELETE de tabla.
`release_editorial_save` verifica administrador y revisión esperada; al publicar un libro aún
sin catálogo llama a `register_manual_catalog_item`, que registra catálogo sin crear pases.
No llama al alta manual de la UI que también añade Pendiente. El sincronizador solo ejecuta
`release_upsert_tmdb` como `service_role`; una lista vacía o un anuncio que desaparece de la
respuesta no cancela filas existentes.

La quinta migración, aplicada y verificada en `biblioshare-dev` y producción el 2026-10-06, corrige la
creación de catálogo para `book_translation` sin `book_id`: `date_value` sigue describiendo
el lanzamiento de la traducción, con su precisión completa, y `books.published_year`
permanece NULL si no se conoce la primera publicación de la obra. Con `book_id` se conserva
el año original del catálogo; un anuncio ordinario `book` mantiene su año. El probe RED
de dev observó 2027 donde debía haber NULL, sin crear pases, y confirmó las cuatro
superficies de fixture a cero después de ROLLBACK. La prueba SQL cubre traducciones con
día, mes o año, paso de borrador a publicación, obra enlazada y publicación ordinaria.

Cada guardado editorial existente exige también `p_expected_updated_at`, el timestamp exacto
del snapshot del formulario. El trigger lo adelanta con tiempo de escritura real y al menos
un microsegundo frente al anterior, incluso dentro de una transacción. Este token detecta
ediciones antiguas de título, URL, catálogo y revisión/publicación sin convertir `revision`
en un contador de edición ni emitir avisos por correcciones de metadatos. Crear un anuncio
no exige snapshot anterior; guardar, revisar, publicar o cancelar uno existente sí.
La UI conserva el texto completo del timestamp, sin recortarlo a milisegundos de JavaScript.

`release_subscriptions` tiene PK `(user_id,release_id)`, `active`, `consent_generation` UUID,
`baseline_revision` y fechas de creación/actualización. Solo el dueño lee sus elecciones,
incluso con perfil público. Las muta `release_set_subscription`, que toma `auth.uid()`;
al activar se registra la revisión actual y no se envían cambios históricos. Repetir la misma
elección no cambia generación. Desactivar/reactivar crea otra generación e invalida trabajo
anterior. Añadir a Pendiente y retirar un aviso no se implican mutuamente.

`release_deliveries` es exclusivamente del servidor. Deduplica por persona, lanzamiento,
generación, revisión y motivo (`reminder/confirmed/changed/cancelled`). Conserva estados
`pending/claimed/accepted/suppressed`, disponibilidad, token/lease, intentos, error y relación
con la notificación aceptada. La aceptación sobrevive a la limpieza normal de notificaciones.
Un cambio de revisión o consentimiento suprime los trabajos anteriores aún no aceptados.
`claim_release_deliveries` reserva con `FOR UPDATE SKIP LOCKED`; una lease vencida permite
reintentar con token nuevo. Los recordatorios solo se generan para día exacto que sea mañana
según la fecha civil de `Europe/Madrid`, sin restar veinticuatro horas a través del cambio horario.

`accept_release_delivery` bloquea lanzamiento, consentimiento y entrega en el mismo orden que
las escrituras anteriores, valida token/generación/revisión vigentes, inserta la notificación
deduplicada y marca `accepted_at` en una transacción. Devuelve únicamente las filas nuevas para
el transporte de `notifyMany`; un reintento aceptado no vuelve a mandar push. `accepted_at`
acredita persistencia en campana; no acredita recepción de Web Push/Android. Una caída entre
aceptación y transporte puede perder ese push, conforme al transporte existente. Las RPC
`release_delivery_is_current` y `retry_release_delivery` completan la reserva recuperable.

`release_sync_state` guarda `source,last_attempt_at,last_success_at,last_error`; solo accede el
servidor. La consulta pública devuelve el estado de revisión con errores sanitizados. Un fallo
de TMDB conserva anuncios anteriores y no se sustituye por una fuente sin resultados.

La RPC única `release_upsert_tmdb(p_rows,p_expected_attempt)` bloquea la fila TMDB de
`release_sync_state` y exige que su `last_attempt_at` siga siendo el intento que obtuvo el
sincronizador. El bloqueo se conserva hasta el commit del lote. Un intento sustituido o
sin token falla antes de escribir snapshots, revisiones o cola; la finalización también
actualiza el éxito mediante CAS contra ese intento. No se mantiene el overload antiguo de
un argumento, que abriría otra ruta de escritura y haría ambiguo el RPC de PostgREST.

Los wrappers personales/editoriales son SECURITY INVOKER; sus helpers privados son DEFINER
con comprobación de sesión y rol. Los demás RPC son INVOKER y solo ejecutables por service_role.
Todas las funciones/trigger nuevos fijan `search_path=''`, los grants son explícitos y las
cuatro tablas tienen RLS. Se añaden `release_reminder/release_updated/release_cancelled` en una
transacción separada y un CHECK exige actor nulo para esos tipos, conservando los avisos previos.

`private.dispatch_cultural_releases` reutiliza Vault `app_base_url/cron_secret` y POST
`/api/cron/releases` con `x-cron-secret`. El job horario `cultural-releases` nace `active=false`;
el endpoint limita TMDB a una revisión satisfactoria diaria. La activación requiere verificar
el destino desplegado y su autorización, sin asumir que el Vault de dev apunta a dev.

Fuentes reproducibles: las cinco migraciones están en `supabase/bootstrap/manifest.json` y
`schema-baseline.sql` regenerado. `supabase/tests/cultural_releases.sql` comprueba roles reales,
dos perfiles públicos, restricciones de fecha, generación/retirada, revisiones/cancelaciones,
dedupe y publicación sin pases con rollback. `scripts/db/verify-release-concurrency.mjs`
comprueba reservas y aceptaciones concurrentes, recuperación de lease y limpieza de aviso.
También reproduce dos formularios editoriales simultáneos y observa en `pg_blocking_pids`
que una nueva adquisición de fuente espera al lote anterior, además de rechazar sus respuestas
atrasadas sin rebobinar fechas ni marcar una revisión satisfactoria.
Ambos forman parte de `scripts/db/verify.mjs`. El replay local vacío de las 302 migraciones
y las pruebas SQL/concurrencia R4 son PASS; las cinco migraciones se aplicaron en
`biblioshare-dev` (`tyvzpuhxfwxrnkcpzxyg`) el 2026-10-06. El contrato SQL completo pasó en dev
con cuentas sintéticas y ROLLBACK. La lectura posterior verificó los grants por columna,
RLS de cuatro tablas, siete políticas, catorce firmas/ACL/search_path y ausencia de overloads
antiguos; el cron permanece inactivo. No quedaron anuncios, suscripciones o entregas de prueba.

Corte previo al despliegue y a la activación, 2026-10-06: después de aplicar las cinco
migraciones revisadas, el comprobador de solo lectura confirmó RLS y grants por columna en
las cuatro tablas, siete políticas, catorce firmas y el trabajo `cultural-releases` único,
horario e inactivo. No había anuncios, suscripciones ni entregas; `release_sync_state`
conservaba sus dos filas técnicas de control. Las 138 identidades de los asesores de
seguridad coincidían con la línea base previa (cero añadidas y cero retiradas). No se
insertaron datos de prueba ni se consultó el valor de ningún secreto.

Estado posterior al despliegue, verificado el 2026-10-06: PR #1424 se fusionó en
`bd32b161d0bd8f6e7808950a9391b5318b20602b` y Vercel marcó la producción como correcta.
`/novedades` responde 200; `/admin/novedades` sin sesión redirige al login (307), y el
endpoint del cron sin credencial responde 401. Tras esos gates se activó el único job
`cultural-releases`, propietario `postgres`, con horario `0 * * * *` (UTC). La primera
ejecución programada real, `run_id=59355` a las 17:00 UTC, terminó `succeeded`; en la misma
marca horaria constan dos respuestas HTTP 200 de `pg_net`, sin inspeccionar cuerpos ni
cabeceras ni atribuirlas individualmente a la ejecución. Produjo 124 anuncios TMDB con
estado `published`; siguen siendo cero las filas editoriales, suscripciones y entregas,
y `release_sync_state` mantiene dos filas técnicas. La línea base de seguridad conserva
138 identidades (cero añadidas o retiradas). No se insertaron fixtures ni se leyeron
valores de secretos. La entrega de notificaciones a usuarios no se ha probado porque no
hay suscripciones activas.

Recibos: `.scratch/novedades/fresh-replay-r1.log`, `sql-contract-r4.log`,
`sql-concurrency-r4.log`, `dev-apply-r1.json`, `dev-contract-r1.json` y `dev-metadata-r1.json`.
La comparación de tipos generados en dev/local con las formas mantenidas a mano pasó 69
comprobaciones (`types-comparison-dev-r1.json`); solo conserva las unions de dominio de los
CHECK y la proyección garantizada de la instantánea JSON del claim. El diff de advisors por
entidad es **0 añadidos y 0 retirados** respecto del estado previo real
(`security-advisor-delta-r1.json`); las advertencias existentes no se atribuyen a este cambio.
La consolidación de las pruebas de implementación corresponde al acta
`docs/testing/2026-10-06-novedades.md`; el seguimiento del despliegue y del primer horario
real está en `docs/testing/2026-10-06-novedades-release.md`.

## 8sexies. Crónicas semanales, mensuales y anuales

**[Canónico · verificado contra biblioshare-dev y producción el 2026-10-12]**

Payload v2 (2026-10-13, CHECK `in ('1','2')` verificado en `pg_constraint` de biblioshare-dev y de producción el 2026-10-13, antes de desplegar el código que escribe v2): ampliación compatible de v1 con campos opcionales — `in_progress.openTotal/touchedTotal` e `items[].touched` (abiertas al cierre de la ventana), `rhythm.byWeekday[7]/byBand[12]` (franjas en hora de Madrid) y `together.viewings[{item, watchedOn, companionIds}]/clubs[{clubId, name, days}]`. Los ids de compañeros se resuelven al pintar, filtrando bloqueos; nunca entran en `share`. Spec: `docs/superpowers/specs/2026-10-13-wrap-up-mensual-revision-visual-design.md`.

Contrato JSON de aplicación ampliado el 2026-10-07 (verificación local): `ShareSummary.seriesProgress? = {count, episodes}` para avances semanales; `episodes = null` cuando una story previa truncada no permite reconstruir el total. Las portadas combinan terminadas y series avanzadas, sin duplicados y con tope cuatro. Cierre, PNG y feed usan el mismo resumen. Al publicar una semanal anterior, la adaptación de `payload.share` se persiste sólo para el dueño y la versión leída (CAS), sin cambiar timestamps de cálculo ni snapshots ya publicados. No cambia el esquema, RPC, RLS o grants. [Evidencia de aplicación](../testing/2026-10-07-wrap-closing-series.md).

Migraciones `20261006120000_wrap_ups_enums.sql`, `20261006120100_wrap_ups_core.sql` y `20261013100000_wrap_ups_payload_v2.sql`, en ese orden. Todas incluidas en el manifiesto exhaustivo y baseline. El contrato `supabase/tests/wrap_ups.sql` entra en `scripts/db/verify.mjs`.

- `wrap_up_kind`: `week/month/year`. Nuevos valores `post_kind.wrap_up`, `post_anchor_type.wrap_up` y `post_source_kind.wrap_up_share`.
- `wrap_ups`: PK `(user_id,kind)`, FK de usuario con cascada; fechas locales inclusivas `period_start/period_end`, `intensity` full/quiet, payload JSONB con `CHECK (payload->>'v' in ('1','2'))` y sellos `generated_at/refreshed_at/seen_at`. `published_post_id` referencia posts con SET NULL. Máximo tres filas por usuario.
- `wrap_up_shares`: UUID id, usuario, tipo y periodo, JSONB `summary`, `created_at` y UNIQUE usuario/tipo. Congela exclusivamente cifras, portadas y apariencia del cierre; no copia stories, frases ni datos privados del payload.
- RLS de `wrap_ups`: SELECT/DELETE sólo dueño; authenticated sin INSERT/UPDATE. Payload y tiempo de actualización se escriben con service_role tras autenticar al dueño. RLS de shares: SELECT anon/authenticated condicionado por `can_view_profile(user_id)` (perfil público o seguidor aceptado, sin bloqueo); sesión sin escritura directa.
- RPC `mark_wrap_up_seen`, `publish_wrap_up`, `unpublish_wrap_up`: SECURITY DEFINER, search_path vacío, sin EXECUTE PUBLIC/anon, sólo authenticated. Usan auth.uid(); publicar bloquea fila FOR UPDATE, extrae su share guardado, crea share/post y enlaza post. Publicar dos veces devuelve el mismo post.
- Triggers: `wrap_up_shares_cleanup_post`, `posts_wrap_up_cleanup_share`, `wrap_ups_cleanup_share` y `posts_guard_wrap_up`. Borrar share/post elimina su pareja; sustituir o borrar crónica elimina share/post. El guard impide INSERT directo y cambiar kind/anchor/source por UPDATE.
- `private.dispatch_wrap_ups()`: SECURITY DEFINER, search_path vacío, sin EXECUTE PUBLIC/anon/authenticated. Job `wrap-ups`, `0 * * * *`; guard Europe/Madrid: lunes 09:00, día 1 a 09:00 y 26-dic a 10:00, calculado por `private.wrap_up_kinds_due(timestamp) → text[]` (pura, inmutable, sin EXECUTE de clientes; probada en `supabase/tests/wrap_ups.sql`). Hasta `20261012181500_wrap_ups_dispatch_kinds_fix` el guard hacía `text[] || 'week'` y fallaba con «malformed array literal» la primera hora que tocaba despachar (lunes 2026-10-12 07:00 UTC): ningún barrido automático llegó a correr. Corregido en dev y producción el 2026-10-12; ese día se relanzó a mano el barrido semanal (5–11 oct): HTTP 200, `{candidates:4, written:3, deleted:1, pushed:1, failed:0}`. Usa app_base_url/cron_secret de Vault y pg_net. En dev no existen esos dos secretos: el job está registrado pero no despacha. Producción activa: alias y secreto verificados; el destino de dev se sigue en #1439.

Superficie6 comprobada: no cambian los grants finos de posts (11  columnas/8  INSERT/2  UPDATE), ni las 15 filas del inventario entre dev/prod. Las dos tablas nuevas usan grants de tabla: no dan INSERT/UPDATE de sesión, por lo que no aparecen en ese inventario de columnas escribibles. Las8 funciones reales coinciden con la fuente, normalizando CRLF. Contrato SQL PASS con rollback; usuarios/posts/shares/crónicas sintéticos0 al terminar. Advisors sólo añade las 3 RPC definer autenticadas previstas; sin avisos nuevos de search_path o RLS.

El CHECK `payload->>'v' in ('1','2')` admite versión ausente por NULL; el constructor actual produce v2 y la sesión no escribe. Endurecimiento pendiente #1430. Activación productiva y despacho remoto verificados en #1433 (cerrada); destino de dev #1439 y Android #1431. Evidencia en [verificación de crónicas](../testing/2026-10-06-wrap-ups.md).

Recibo productivo del 2026-10-07: auditoría independiente a las 00:07:18 Madrid, checks de funciones/tablas/columnas/políticas/triggers/enums/cron/superficie 6 todos verdaderos e idénticos a dev. Advisors añade sólo las tres RPC definer autenticadas previstas. Despliegue Vercel READY del commit 5d6b447c y alias biblioshare-nine.vercel.app. Petición pg_net 18196, HTTP 200 sin timeout/error: candidates 4, written 4, deleted 0, pushed 3, failed 0. Persistidas cuatro semanas 2026-09-28…2026-10-04: tres full y una quiet. No se sembraron fixtures en producción. [Evidencia](../testing/2026-10-06-wrap-ups.md#activación-productiva--2026-10-07).

## 9. Seguridad

Las **60 tablas públicas** de dev tienen **RLS activa** (recontadas contra `pg_tables` el
2026-09-03; prod por reverificar). Patrones:

- **Catálogo**: SELECT abierto (incl. anónimo), escritura autenticada.
- **Contenido de perfil**: el dueño siempre; los demás según `can_view_profile()`.
- **Clubes**: `clubs.visibility` gobierna **descubrimiento**, nunca quién ve el contenido —
  eso lo decide `is_club_member()`.
- **`SECURITY DEFINER` deliberado** donde la función *es* la política: tableros de
  actividad (un participante de perfil privado debe ser visible a sus compañeros),
  `save_saga_sequence` (§7.5/§7.6), `save_saga_route` (§7.2), `link_tmdb_saga_item`,
  `sync_tmdb_saga_items` (§7.1 — **desde el 2026-08-19 solo `service_role`**, ver §9.1),
  `create_club_poll`, `confirm_checkpoint`,
  `unconfirm_checkpoint`. Los advisors los marcan
  como WARN y **está aceptado**: llevan gate interno de rol. `save_saga_graph` estuvo en esta lista
  hasta la fase 3: dejó de tener llamador en la app cuando la fase 2a retiró su editor (§7.5), y una
  vez la fase 3 derivó el mapa de la curación (§7.7) tampoco quedaba ya ningún lector del grafo que la
  necesitara — se retiró con `DROP` el 2026-07-27, junto con `saga_nodes`/`saga_edges`.
- **`search_path = public, pg_temp` en TODA función `SECURITY DEFINER`** (issue #130,
  `20260808_secdef_search_path_pg_temp.sql`, dev y prod el 2026-07-29). Postgres busca el
  esquema temporal **antes** que los esquemas listados salvo que `pg_temp` aparezca
  explícitamente en la lista; con `set search_path = public` a secas, quien pueda crear una
  tabla o un tipo temporal con el nombre de algo que la función referencie sin cualificar la
  secuestra. Listarlo AL FINAL lo manda al último lugar de la búsqueda.

  **Estado medido en dev el 2026-08-20, tras el barrido de #726
  (`20260869_secdef_search_path_pg_temp.sql`, **aplicado y verificado en DEV y en PROD**
  ese mismo día — en prod la consulta de deriva de abajo devuelve 0):**

  | `search_path` | funciones | ¿correcto? |
  |---|---|---|
  | `public, pg_temp` | 69 | sí, es la plantilla |
  | `""` | 4 | sí, **más** estricto (cualifican todo a mano) |
  | `"", pg_temp` | 3 | sí |
  | `public` a secas | **0** | — |

  Las 4 con `search_path` vacío (`ensure_club_round`, `get_club_round_state`,
  `list_club_round_weeks`, `pin_comment`) **se dejan como están a propósito**: vaciarlo es más
  estricto que la plantilla, y pasarlas a `public, pg_temp` las empeoraría. Por eso el conteo
  anterior de «faltan 15» sobreestimaba: **desviaciones reales eran 11**, y `resolve_pending_import`
  (la 15ª) se arregló de paso en `20260868`.

  Es un **barrido idempotente sobre nombres explícitos**; la plantilla para funciones nuevas
  sigue siendo `set search_path = public, pg_temp`. La comprobación de deriva es una consulta,
  no un ledger:

  ```sql
  select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prosecdef
    and coalesce(array_to_string(p.proconfig, ','), '') = 'search_path=public';
  -- debe salir vacío
  ```
- **Helpers privados de Social fases 0/1**: las funciones `SECURITY DEFINER` nuevas viven en el
  esquema no expuesto `private`, cualifican todas las referencias y fijan `search_path = ''`.
  Las cuatro RPC públicas de bloqueos/moderación son `SECURITY INVOKER` y usan también
  `search_path = ''`; `public.can_view_interaction_target` también es `SECURITY INVOKER` y
  delega en el helper privado de RLS. Ninguna añadió avisos al advisor de seguridad
  (66 avisos totales en prod y en dev, sin hallazgos atribuibles a esta fase).
- **Storage no valida JWT ES256**: las subidas de imagen van por service-role en server
  actions, no desde el cliente.

### 9.1 Endurecimiento de la barrida P1 (DEV Y **PROD**, 2026-08-19)

Cuatro cambios de esquema, todos verificados contra objetos reales (`pg_proc`,
`information_schema.column_privileges`, `pg_constraint`, `pg_default_acl`, `pg_class.relacl`),
nunca contra `list_migrations`.

**Aplicados a producción el 2026-08-19, DESPUÉS del deploy del código** (merge de #711,
commit `f7d46b90`, deploy de Vercel en verde antes de tocar la base). Ese orden no es
comodidad: las cuatro son restrictivas sobre caminos que el código viejo SÍ usaba —
`writeSizes` hacía UPDATE directo y el enlace de colecciones llamaba las RPC con el cliente
del usuario—, así que aplicarlas antes deja una ventana con `42501`. Medido en prod al
aplicarlas: `series` con_update 10→7, `movies` 8→7, cero filas fuera de rango, cero créditos
huérfanos (el `delete` de limpieza fue un no-op: 3272 filas antes y después), y el default
privilege de `postgres` en `anon=rxm`/`authenticated=rxm`. Advisors de seguridad tras el
cambio: los 4 `ERROR security_definer_view` de siempre (las vistas de enmascarado, excepción
con nombre en `SEGURIDAD.md`) y **ninguno nuevo**; las dos RPC de sagas desaparecen de
`authenticated_security_definer_function_executable`, que es la señal de que (a) funcionó.

**a) Las RPC de colecciones TMDB pasan a `service_role` (#675, `20260864`).**
`link_tmdb_saga_item(uuid,uuid)` y `sync_tmdb_saga_items(uuid,jsonb)` tenían `EXECUTE` para
`authenticated` y solo comprobaban que la saga *pareciera* TMDB — nunca que la película
perteneciera de verdad a la colección. Cualquier autenticado podía inyectar películas
arbitrarias en una colección que la app enseña como oficial, saltándose la RLS de `saga_items`.
No se arregla validando dentro: el hecho «esta peli pertenece a esta colección» solo existe en
TMDB, y cualquier columna que lo guardara la rellenaría el mismo camino que se quiere validar
(hidratación fill-only llamable por el cliente, §2.1) — sería circular. Ahora las llama el
servidor, con la lista de partes ya obtenida de TMDB.

```sql
-- esperado: {service_role} en las dos
select p.proname, array(select r.rolname from pg_roles r
         where has_function_privilege(r.rolname, p.oid, 'EXECUTE')
           and r.rolname in ('anon','authenticated','service_role'))
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname='public' and p.proname in ('link_tmdb_saga_item','sync_tmdb_saga_items');
```

**b) Las columnas de TAMAÑO del catálogo dejan de ser escribibles por `authenticated` (#676,
`20260865`).** El grant por columna incluía `series.total_seasons`/`total_episodes`/
`episode_runtime_minutes` y `movies.duration_minutes`, con política `using(true)` (el trigger
de curación las excluye a propósito). `total_seasons` decide cuántas peticiones TMDB salen al
abrir la ficha, así que un `UPDATE ... = 100000` convertía una visita en un fan-out. Quien las
escribe ahora es `hydrate_movie`/`hydrate_series` (§2.1, fill-only). Se revocan **solo** las de
tamaño: las de ficha conservan su grant porque la edición de colaborador va por UPDATE directo
y la guarda el trigger — revocar de más rompe la escritura ENTERA de la tabla (#375).
Grant esperado de `authenticated` tras el cambio:

- `series`: `cover_url, creator, genres, hydrated_at, release_year, synopsis, title`
- `movies`: `cover_url, director, genres, hydrated_at, release_year, synopsis, title`

Y CHECK de rango en las cuatro columnas (`series_total_seasons_range` ≤ 200,
`series_total_episodes_range` ≤ 100000, `series_episode_runtime_range` ≤ 1440,
`movies_duration_minutes_range` ≤ 2000). Son pararrayos, no reglas de negocio: se eligieron
tras medir los máximos reales (dev 8 temporadas, prod 11; cero filas fuera de rango en ambas),
así que validan al vuelo sin `not valid`.

**c) Las relaciones NUEVAS de `public` ya no nacen escribibles (#691, `20260866`).** Los default
privileges concedían `arwdDxtm` a `anon` y `authenticated` en cada relación nueva. En una tabla
la RLS lo contiene; en una **vista auto-updatable owner-privileged no hay RLS que valga**:
hereda el grant y propaga la escritura a la tabla base con privilegios del owner. Fue la causa
real de #690, y el `revoke` por objeto de aquel arreglo **se revierte solo** en cuanto alguien
hace `drop view … create view`. Ahora el default de `postgres` es `rxm` (SELECT sí; escritura y
`trigger` no).

> **Consecuencia para toda migración futura:** una tabla nueva que necesite que `authenticated`
> escriba **tiene que conceder el grant a mano** — `grant select, insert, update, delete on
> public.<tabla> to authenticated;`. Si aparece un `permission denied for table` en una feature
> nueva, es esto, y es deliberado.

Las cuatro vistas de `public` (`pass_reviews`, `club_identities`, `club_stats`,
`profile_identities`) quedan además con **SELECT y nada más** para `anon`/`authenticated`:
`pass_reviews` conservaba `rDxtm` (el revoke de #690 solo quitó a/w/d) en dev **y en prod**.
TRUNCATE sobre una vista es inerte, pero `trigger` permite colgarle un `instead of`.
**Límite conocido**: hay dos juegos de default privileges, uno por grantor, y solo se puede
tocar el de `postgres` — `current_user` no es superusuario ni miembro de `supabase_admin`
(issue #710).

**c-bis) El residuo del pasado: TRUNCATE en 49 tablas (#727, `20260872`).** #691 arregló el
**futuro** (las relaciones nuevas ya no nacen con ALL), no lo ya concedido: **49 tablas de
`public` seguían dando `TRUNCATE` a `anon`/`authenticated`**, más `TRIGGER` y `REFERENCES`.
Los dos cinturones de siempre no cubren este caso —PostgREST no expone TRUNCATE, y DELETE lo
filtra la RLS—, pero **TRUNCATE no lo mira la RLS**: cualquier camino que acabe ejecutando SQL
con esos roles vacía la tabla entera sin que ninguna policy diga nada.

```sql
revoke truncate, trigger, references on all tables in schema public from anon, authenticated;
alter default privileges in schema public revoke truncate, trigger, references on tables from anon, authenticated;
```

Medido antes (dev, 2026-08-20): TRUNCATE 49/47, TRIGGER 49/47, REFERENCES 49/47. Después: **0**
en las tres, con `DELETE` (49/50) y `SELECT` (56/56) intactos.

⚠️ **`DELETE` NO se toca, y es deliberado.** Hay tablas donde borrar por RLS es el camino
legítimo (contenido propio del usuario); ahí el grant es correcto y el cinturón es la policy.
Un `revoke delete on all tables` de golpe rompería justo eso.

📌 **Medido de paso y NO arreglado:** `anon` conserva `INSERT` en 45 tablas y `UPDATE` en 43
(dev). Lo contiene la RLS —anon no tiene policies de escritura—, pero es el mismo residuo y
está sin censar. Sigue en #710.

**d) Los `credits` se van con su obra (#609, `20260867`).** `credits` referencia el ítem de
forma polimórfica (`item_type` + `item_id`), así que no admite FK, y el guard de #272 solo
cubría `passes`. Nuevo `private.cascade_delete_credits()` en `books`/`movies`/`series`. Aquí se
CASCADEA, al contrario que con `passes`: un crédito no contiene nada del usuario, es un hecho
derivado del proveedor y se rehidrata solo. Medición previa: **prod 0 huérfanos**, dev 3525 de
4436 filas (79 %), limpiados en la misma migración. Quedan **once tablas más** con referencia
polimórfica sin guard (issue #708).

## 10. Enums

**29 enums en `public`** (recontados contra `pg_type` de dev el 2026-08-19):

| Enum | Valores |
|---|---|
| `item_type` | `book \| movie \| series` |
| `media_status` | `planned \| in_progress \| completed \| dropped` |
| `user_role` | `user \| collaborator \| admin` |
| `activity_kind` | `buddy_read \| tierlist \| list_challenge \| criteria_challenge \| evento` (`evento`: 2026-07-22; sin cambios en 2026-08-04 — el seguimiento de eventos amplió las COLUMNAS de `club_activities`, no este enum) |
| `activity_status` | `proposed \| active \| finished \| archived` |
| `club_role` / `club_visibility` | `member \| moderator \| owner` / `public \| private` |
| `club_member_status` | `invited \| active \| requested` |
| `club_event_state` | `programado \| cancelado \| pospuesto` (§6.1, 2026-08-04, dev y **prod**). Solo los tres estados que una PERSONA declara: «en curso» y «finalizado» se derivan del reloj y NO se guardan |
| `event_modality` | `presencial \| online \| hibrida` (§6.1, 2026-08-04, dev y **prod**) |
| `content_report_reason` | `spam \| harassment \| spoiler \| hate \| other` (Social fase 0, dev y prod, 2026-07-30) |
| `notification_type` | `follow_request \| new_follower \| follow_accepted \| review_liked \| review_commented \| club_invite \| club_invite_accepted \| club_post \| club_post_liked \| club_post_commented \| comment_liked \| club_activity_proposed \| club_activity_activated \| club_join_request \| club_join_approved \| club_activity_spawned \| club_event_created \| mentioned \| activity_liked \| activity_commented \| checkpoint_commented \| followed_finished \| followed_session \| followed_episode \| followed_added` (`club_event_created`: 2026-07-22; `mentioned`: 2026-07-30, E5.K3, dev+prod; los tres siguientes: Social fase 1, dev y **prod** 2026-08-02; los cuatro `followed_*`: avisos por persona, 2026-08-04, migración `20260804000001_notification_type_followed.sql` — **corregido aquí el 2026-08-04**: esta tabla decía «SOLO EN DEV, prod aún no tiene estos valores» y ya no es cierto; verificado contra `pg_enum` de PROD, los cuatro están) · **`club_event_reminder \| club_event_updated \| club_event_cancelled`** (§6.1, seguimiento de eventos, 2026-08-04, `20260823_club_event_following_rpcs.sql`, dev y **prod**). `club_event_reminder` es el primer tipo que **no tiene actor**: lo emite el trabajo programado, y por eso `notifications.actor_id` pasó a nullable · `club_round_proposed \| club_round_commented \| club_round_liked` (§6, la ronda, dev y **prod** 2026-08-04) · **`thought_commented \| thought_liked`** (§6.2b, Fase 2 de «Pensamiento», dev y **prod** desde el 2026-08-07; **inertes** desde la retirada de `thoughts` el 2026-08-09 — hoy esos avisos salen como `post_commented`/`post_liked`) · **`post_commented \| post_liked`** (§5.1 `posts`, dev y **prod**, 2026-08-09) · **`followed_started \| followed_dropped \| followed_thought`** (§5.3, avisos de seguimiento desde el post, 2026-08-13, migración `20260856_notification_type_followed_post_kinds.sql`, **dev y PROD** — verificado contra `pg_enum` de prod el 2026-08-13: `enumlabel like 'followed_%'` devuelve los siete. La migración de datos `20260857` también está en prod desde ese día, aplicada después del despliegue del código — ver §5.3). Junto con los tres `followed_*` que ya existían cubren uno por `post.kind`; `followed_added` queda huérfano desde el mismo delta — el enum lo conserva pero `createPost` ya no lo emite |
| `interaction_audience_kind` | `profile \| club_member \| activity_participant \| checkpoint_reached` (Social fase 1, dev y **prod** 2026-08-02) |
| `follow_status` | `pending \| accepted` |
| `saga_item_role` | `precuela \| novela_corta \| relato \| spin_off \| companero \| crossover` (§7.3, issue #167; nullable, sin default — dev y **prod** 2026-07-28, fase 5: `paralela` retirada) |
| `saga_placement` | `fijo \| libre \| anclado` (§7.4, fase 1 del orden unificado; nullable en `saga_items.placement`/`sagas.placement_in_parent` — `fijo`/`libre` en dev y prod desde el 2026-07-26; **`anclado`** en dev desde el 2026-08-15, `20260815_saga_placement_anclado.sql`, mergeado en `main` con #698 — **prod: aplicar con el despliegue del merge #698, verificar**) |
| `target_kind` | `diary_entry \| episode_watch \| club_post \| comment \| activity_checkpoint \| club_activity \| pass \| progress_session \| club_round \| thought \| post` — 11 valores (los nueve primeros: §6, la ronda, dev y **prod** 2026-08-04 — **corregido aquí, 2026-08-06**: esta fila no los listaba y ya estaban en los dos entornos) · **`thought`** (§6.2b, Fase 2 de «Pensamiento», dev y **prod** desde el 2026-08-07; **inerte** desde la retirada de `thoughts` el 2026-08-09) · **`post`** (§5.1 `posts`, dev y **prod**, 2026-08-09) |
| `thought_anchor_type` | `book \| movie \| series \| saga \| person` (§6.2b, Fase 2 de «Pensamiento», dev y **prod** desde el 2026-08-07; **inerte** desde la retirada de `thoughts` el 2026-08-09 — lo reemplaza `post_anchor_type`, mismos valores; se conserva porque recrear el tipo es caro) |
| `club_post_kind` | `text \| activity_share \| poll` (`20260712_club_posts.sql`, §6 — el `kind` de `club_posts`) |
| `pending_import_status` | `pending \| resolved \| dismissed` (`20260710_pending_import_rows.sql`, §3 — estado de una fila de import sin resolver) |
| `push_channel` | `web` (`20260712_push_subscriptions.sql` — legacy de `push_subscriptions`; el mundo unificado usa `push_platform`) |
| `push_platform` | `web_push \| fcm_android \| apns_ios` (`20260828_push_devices.sql`, §5 — plataforma de `push_devices`) |
| `pass_dropped_reason` | `no_enganchado \| aburrido \| no_es_momento \| no_esperado \| otro` (`20260858_pass_dropped_reason.sql`, §3 — motivo de abandono, dev y **prod** 2026-08-14) |
| `club_event_type` | `encuentro \| lanzamiento \| fecha_destacada` (`20260840_club_event_type_enum.sql`, §6.3 — dev y **prod**, ver §6.3) |
| `post_kind` | `started \| finished \| dropped \| progressed \| watched \| thought` (`20260844_posts.sql`, §5.1 — dev y **prod** 2026-08-09) |
| `post_anchor_type` | `book \| movie \| series \| saga \| person` (`20260844_posts.sql`, §5.1) |
| `post_source_kind` | `pass \| progress_session \| episode_watch` (`20260844_posts.sql`, §5.1 — el hecho del que nace el post) |
| `saga_tandem_mode` | `simultaneo \| indistinto` (`20260801_saga_tandems.sql`, §7.8 — modo del hueco compartido) |
| `saga_window_reason` | `spoiler \| contexto` (`20260803_saga_window_reason.sql`, §7.9 — `saga_placement_windows.motivo`) |

Los tipos `saga_edge_type`/`saga_node_level` **ya no existen**: `20260729_drop_saga_graph.sql`
incluye su `drop type if exists` y `pg_type` de dev no los devuelve (verificado el 2026-08-19).
Una versión anterior de esta tabla los daba por «huérfanos vivos» y era falso.

## 11. Migraciones

227 ficheros en `supabase/migrations/` (recontado con `ls supabase/migrations/*.sql | wc -l` el
2026-08-31).
Este número **envejece en silencio** cada vez que se añade una migración y no hay chequeo que lo
pille (`DRIFT-CHECK.md` compara objetos, no cardinalidades en prosa): recontar, no restar.
`supabase/schema-baseline.sql` es el replay ordenado para levantar un entorno limpio.

⚠️ **Aplicar a prod y actualizar `schema-baseline.sql` es UN SOLO paso, no dos.** Ese fichero
es un replay de PRODUCCIÓN, no de dev, y registra que ya se desincronizó dos veces (notas
2026-07-14 y 2026-07-17) por olvidar exactamente eso. Las dos migraciones de eventos
(`20260722_activity_kind_evento.sql`, `20260722_club_event_rpcs.sql`) se aplicaron a prod el
2026-07-22 y se anexaron al baseline en la misma pasada («ANEXO 2026-07-22»).
Por esa misma regla, las siete migraciones de Social fase 0 están aplicadas en dev y prod y
anexadas al final del baseline como «ANEXO 2026-07-30». En producción, integridad y el puente de
compatibilidad entraron atómicamente antes del bundle `8589601`; la revocación final de INSERT y
el índice de reviewer entraron después de verificar el bundle. [#332](https://github.com/borjar20/Biblioshare/issues/332)
conserva la evidencia operativa.
Las ocho de Social fase 1 están aplicadas en dev y prod y anexadas como «ANEXO 2026-08-02», en la
misma pasada en que se cerró el ciclo en producción. **El anexo va en el orden de PROD, que no es
el de dev**: allí el fix de la audiencia de checkpoint (`20260802013421`) viajó con la cadena
expansiva y la de contrato (`20260801224621`) entró la ÚLTIMA, después del bundle canónico; en dev
el contrato se había aplicado antes que el fix.

⚠️ **El orden del baseline es el de aplicación REAL en producción**
(`supabase_migrations.schema_migrations`), **no el alfabético de ficheros** — varias del
pase-hub se redataron y prod las registra en otro orden.

⚠️ **"No aparece en `list_migrations`" ≠ "no está en prod".** `20260716_list_challenge_completion_mode.sql`
está aplicada pero sin registrar en el ledger. Para comprobar si algo existe de verdad,
mirar los **objetos** (`pg_proc`, `pg_class`), no el ledger.

## Grupos privados de comparación — Entre nosotros

> [Canónico · esquema y grants verificados local/dev/producción el 2026-10-10.]

`comparison_groups`: `id uuid`, `owner_id uuid NOT NULL DEFAULT auth.uid()` (FK a
`auth.users`, CASCADE), `name text` recortado (1–60 caracteres), `revision integer`
positiva, `created_at` y `updated_at`. `comparison_group_members`: `id uuid`,
`group_id` (FK CASCADE), `user_id uuid NOT NULL`, `position integer` (0–9).
Hay unicidad grupo/usuario y grupo/posición; esta última es diferible para reordenar.
El usuario miembro no tiene FK: borrar su cuenta conserva un puesto no disponible,
sin nombre ni avatar almacenados. El lector debe entregar `userId=null` y nombre/avatar
nulos si ya no hay identidad disponible. El dueño puede quedar fuera de la selección.

Ambas tablas son privadas incluso si el perfil del dueño es público: SELECT, INSERT,
UPDATE y DELETE exigen dueño autenticado. Guardar un puesto no concede visibilidad
de biblioteca. Cada alta exige perfil vigente visible para la sesión, `can_view_profile`
y self o seguimiento aceptado del dueño hacia esa persona, sin reciprocidad.
Borrar/reordenar no vuelve a exigir el follow: permite retirar puestos inaccesibles.
Las tablas no consultan `passes`, `episode_watches` ni bibliotecas.

Los triggers invoker con `search_path=''` serializan cada cambio de miembro mediante
`UPDATE name=name` del padre antes de escribir. El trigger del padre incrementa la
revisión y actualiza la fecha. Constraints diferibles comprueban 2–10 puestos al
terminar la transacción; omiten padres borrados. La revisión es un token opaco y puede
crecer más de uno por guardado. No se concede escritura directa de revisión/identidad.

`save_comparison_group(p_id uuid, p_name text, p_user_ids uuid[], p_expected_revision integer)`
devuelve `comparison_groups`; id y revisión nulos crean. Editar bloquea el padre
`FOR UPDATE`, comprueba la revisión y reemplaza la lista atómicamente en su orden.
`delete_comparison_group(p_id uuid, p_expected_revision integer)` devuelve boolean.
Ambas son invoker, sesión obligatoria y EXECUTE solo para authenticated (sin PUBLIC/anon).
Errores: `PT409` conflicto, `PT404` inexistente/ajeno indistinguibles, `22023` entrada
inválida, `42501` sesión/permisos. La conversión de texto no UUID falla con `22P02`
antes de entrar a la función. Reemplazar una lista revalida todas sus altas; se deben
retirar personas que ya no se pueden añadir.

Superficie 6 de DRIFT-CHECK verificada contra objetos locales/dev el 2026-10-10:

| Tabla | Columnas | INSERT authenticated | UPDATE authenticated |
|---|---:|---|---|
| comparison_groups | 6 | name (1) | name (1) |
| comparison_group_members | 4 | group_id, user_id, position (3) | position (1) |

SELECT/DELETE son grants de tabla para authenticated. Anon no tiene permisos;
id, dueño, revisión y timestamps quedan gestionados por la base. Tipos generados desde
local y dev fusionados solo para estas tablas/RPC; se conserva la extensión manual de
argumentos nulos de creación. El resto del modelo mantiene sus verificaciones anteriores.

### Políticas, funciones y alcance verificado (2026-10-10)

Las cuatro policies de grupos son `comparison_groups_owner_select`,
`comparison_groups_owner_insert`, `comparison_groups_owner_update` y
`comparison_groups_owner_delete`; las cuatro de miembros siguen el mismo sufijo
con prefijo `comparison_group_members_owner_`. Todas se limitan a authenticated:
grupos compara `owner_id=auth.uid()`; miembros exige padre propio visible por RLS.
Los triggers `comparison_group_touch`, `comparison_member_guard`,
`comparison_groups_size` y `comparison_members_size` ejecutan las tres funciones
`comparison_group_touch`, `comparison_member_guard` y `comparison_group_size_check`.
Las cinco funciones, incluidas ambas RPC, son invoker con ruta de búsqueda vacía.
Los triggers no tienen EXECUTE directo concedido a authenticated/anon.

Verificación contra `pg_class`, columnas, constraints, `pg_proc`, `pg_policies` y ACL
en local/dev y, tras aplicar la migración, en producción: objetos y hashes de definiciones idénticos, ocho policies, dos tablas
con RLS y grants finos 6/1/1 y 4/3/1. El contrato SQL real prueba también DML directo,
identidad/bloqueo, columnas inmutables, unicidad y cardinalidad diferibles; dos
conexiones locales prueban bloqueo, ganador único y rechazo de un miembro undécimo.
Bootstrap completo de 307 pasos y verificador local PASS con recibo de coordinación
auténtico. Las comprobaciones no se deducen del ledger. En producción se aplicó
la misma migración aditiva y se contrastaron objetos, funciones, políticas, constraints,
triggers y grants contra desarrollo: coincidencia exacta, sin hallazgos de seguridad
añadidos. No se ejecutaron fixtures productivos. Recibo:
[catálogo y permisos de producción](../testing/assets/2026-10-10-entre-nosotros/integration/schema-production.json).

### Lectura de evidencia y contrato de respuesta

El consumo se deriva de `passes` y `episode_watches`, nunca `library_entries`.
Historial completo paginado; libros/películas elegibles al menos una vez terminados,
nota del último terminado sin recuperar una anterior ausente; series con al menos
un episodio, incluso abandonadas, deduplicadas por temporada/episodio entre pases.
Progreso del pase actual y nota general de serie se mantienen separados de las
notas de episodios. Una obra cuenta una vez por persona.

Después de consultar fuentes/catálogo se revalidan grupo y disponibilidad; cambio
de revisión devuelve `conflict` para recargar, no interpreta miembros nuevos sin
lectura como cero obras. Una revocación retira hechos, catálogo exclusivo y cobertura;
un puesto que recupera acceso durante la carga espera a la siguiente lectura.
Metadatos perdidos conservan obra/pertenencia con `metadataMissing`, título vacío,
portada nula y facetas ausentes, sin hidratación. El detalle admite 1–10 personas
disponibles distintas y exige algún consumidor elegible; los episodios comunes
requieren ≥2 personas y nota de todas. El DTO no contiene filas crudas, reseñas,
spoilers ni motivos de abandono. Sesión/RLS actual en cada action, sin service role
ni caché compartida. Evidencia: [verificación integrada](../testing/2026-10-10-entre-nosotros.md).

## Deltas pendientes de integrar (vigentes)

> **Vigentes, no históricos.** Cabeceras de verificación por cambio (2026-08-19 → 2026-10-07)
> que antes ocupaban el principio del documento. Algunas describen objetos que todavía no
> tienen su sección (p. ej. `private.request_quotas`, `admin_review_report`). Al integrar uno
> en su sección, bórralo de aquí. Más reciente primero.

> **Delta 2026-10-07 (calidad de Novedades; código verificado; esquema aplicado y verificado en local/dev/producción; entrega de código en PR #1452):**
> `20261007075832_cultural_release_information_quality.sql` añade `synopsis_language`,
> con grants explícitos, y conserva portada/sinopsis conocidas cuando el proveedor omite metadatos.
> No cambia la publicación, el mercado, el consentimiento ni la revisión efectiva del lanzamiento. Ver §8quinquies.

> **Delta 2026-10-07 (crónicas activas en dev y producción):** dos migraciones aplicadas, ocho superficies de esquema/ACL verificadas idénticas y cron productivo probado con HTTP 200. Ver §8sexies y el recibo de #1433.

> **Corrección aplicada y verificada en biblioshare-dev y producción 2026-10-06 (Novedades):**
> la quinta migración `20261006134245_cultural_release_translation_publication_year.sql`
> sustituye solo `private.release_editorial_save`. Al publicar una primera traducción
> sin obra enlazada, deja `books.published_year=NULL`: la fecha de la traducción no
> acredita la primera publicación de la obra. La ruta `book` y el año de una obra
> ya enlazada se conservan. Sin tablas, columnas, firmas ni grants nuevos.

> **Delta 2026-10-06 (Novedades; aplicado y verificado en local, biblioshare-dev y producción):**
> cinco migraciones `20261006103313` … `20261006134245` añaden anuncios públicos,
> consentimiento privado por lanzamiento, cola de aceptación de avisos y estado de revisión
> de las fuentes. El trabajo programado nace **inactivo** hasta verificar la aplicación de
> destino y el despliegue de la aplicación. No se infieren cambios de `passes`, ni se crean secretos. Ver §8quinquies.

> **Delta 2026-10-05 (lugares de Experiencias; verificado en dev y en producción 2026-10-05):**
> migración `20261005100000_experience_places.sql`: tabla `places`,
> `experience_moments.place_id`, `place_upsert` (solo `service_role`) y claves `placeId`/`keepPlace`
> en las RPC de momentos. Aplicada en `biblioshare-dev`; `supabase/tests/experiences_places.sql`
> PASS con rollback. Aplicada en producción el mismo día con cuerpos idénticos a dev (md5). Ver §8ter.2.

> **Delta 2026-10-05 (#1380, notas en el margen; esquema verificado en dev 2026-10-05; producción
> pendiente):** seis migraciones nuevas (`20261004120000` … `20261004120500`) añaden
> `margin_notes` y `margin_note_encounters`, los enums `margin_audience` y `margin_found_via`,
> el target `margin_encounter` (hilo privado por lector), tres tipos de aviso, la rama de
> denuncia y la RPC `margin_claim_notices`. `merge_book_into` repunta `margin_notes`. Aplicadas en
> `biblioshare-dev` el 2026-10-05 y `supabase/tests/margin_notes.sql` PASS con rollback.
> **No aplicadas en producción.** Ver §8quater.

> **Delta 2026-10-04 (#1334, esquema activo en dev y producción; consumidor en PR #1364):**
> Celebraciones añade `claim_token`/`claim_expires_at` y tres RPC invoker para
> reservar, confirmar y liberar. La entrega tiene tres fases: expansión con claims
> cerradas, REVOKE del legacy y activación sólo con quiescencia acreditada sobre el
> target real. La fase final instala un no-op compatible para clientes antiguos.
> `scripts/db/celebrations-cutover.mjs` comprueba actividad fresca, ACL efectivas y
> cada transacción previa terminal; el SQL vuelve a comprobarlo y exige cero otras
> transacciones actuales. Las tres fases se aplicaron en dev el 2026-10-03 y los
> objetos, ACL y grants por columna se revalidaron el 2026-10-04 a las 15:54 UTC:
> cuatro RPC invoker, ejecución sólo authenticated y grants 11/11/11; 26 filas
> históricas intactas. Producción recibió la expansión a las 16:42:17 UTC y
> la activación final a las 20:15:35 UTC, tras cierre de admisión confirmado y
> quiescencia real. El corte de las 20:16:22 UTC verifica cuatro RPC invoker
> iguales a dev, EXECUTE sólo de authenticated, legacy compatible de cero filas,
> RLS y grants 11/11/11; las 221 filas del preflight y los 303 registros previos
> del ledger siguen intactos. Este corte de esquema precede a la entrega del
> consumidor, seguida en PR #1364; acredita permisos, no presentación remota.
> No hay recuperación de sellos históricos. Un control PostgreSQL causal con tracking desactivado
> mostró un falso gate; las tres barreras corregidas rechazan `state=disabled`.
> Contrato, fases y límites en §7bis.

> **Delta 2026-10-04 (#1293, reseñas por momento; verificado en dev 2026-10-04 contra
> pg_proc/pg_class/pg_policies; aplicado y verificado en producción el 2026-10-04):** seis migraciones nuevas
> (`20261004100000` … `20261004100500`) añaden `experience_moment_reviews`, los tipos
> de momento `food`/`festival`/`sport`/`nature`, la publicación de reseñas en Actividad,
> el kind de moderación `experience_review` y la firma de tres argumentos de
> `experience_set_attendance`. Aplicadas en `biblioshare-dev` el 2026-10-04: trece
> funciones, RLS activa, tres políticas, solo SELECT para `anon`/`authenticated` y
> `supabase/tests/experiences_reviews.sql` PASS con rollback en dev. **Producción:** las
> seis migraciones se aplicaron y sus objetos se verificaron el 2026-10-04; sin fixtures
> en producción. Ver §8ter.1 y el [informe de producción](../testing/2026-10-04-experiencias-resenas.md#verificación-de-producción-y-alcance-2026-10-04),
> recogido en [PR #1378](https://github.com/borjar20/Biblioshare/pull/1378).

> **Delta 2026-10-03 (#1335, corrección aplicada y verificada en dev/producción):**
> `20261003153110_guard_comment_target_recursion.sql` protege la rama de comentario
> de `public.can_view_target` frente a la reordenación del planner. Antes de recursar,
> un `CASE` exige el ID solicitado y el target padre del comentario. El test real
> de planes por índice/secuenciales y el fixture social original pasan en dev con
> rollback. Producción verificada a las 15:36:19 UTC: cuerpo idéntico a dev, firma,
> SQL/STABLE, SECURITY DEFINER, search_path, dueño y ACL conservados. Sin fixtures
> en producción; el corte de las ocho originales, abajo, se conserva.

> **Delta 2026-10-03 (#1293, esquema aplicado y verificado en producción):** Experiencias
> añade seis tablas colaborativas con RLS, escritura solo mediante RPC y cuotas
> existentes. Creación atómica, IDs estables al ampliar y revisiones para evitar
> ediciones perdidas. Bootstrap vacío final de 281 pasos y pruebas de acceso,
> participación, fotos/publicación/moderación locales y en dev; carreras de edición
> y publicación comprobadas localmente. Ocho migraciones aplicadas y objetos,
> definiciones y permisos verificados en producción el 2026-10-03 a las 10:04 UTC.
> Ver §8ter y [evidencia de release](../testing/2026-10-03-experiencias-release.md).

> **Delta 2026-10-02 (#1299):** la migración
> `20261002102913_notification_type_mentioned.sql` rescata al historial local
> el valor `mentioned` de `public.notification_type`, usando `IF NOT EXISTS`
> tras crear `club_event_created` y antes de sus consumidores. Replay vacío
> canónico de 273 pasos, inserción/lectura como service_role con rollback,
> idempotencia y generación de tipos locales verificados. Dev (43 labels) y
> prod (40) ya contienen el valor en la posición 18: comprobados contra
> `pg_enum` y mediante cast real; no se aplica DDL remoto ni se cambian grants.
> Evidencia: [bootstrap de menciones](../testing/2026-10-02-notification-type-bootstrap-1299.md).

> **Delta 2026-10-02 (#1237):** `catalog_google_volume_create` admite 60 altas nuevas
> por cuenta y ventana fija de una hora. En `books`, el trigger AFTER INSERT
> aplica sólo a una fila con volumen Google y sin work key de Open Library;
> el BEFORE genérico sigue cubriendo los demás libros. Reutilizar una fila mediante
> `ON CONFLICT DO NOTHING`, incluso desde otra cuenta, no consume cuota de creación.
> `PT429` revierte la inserción, su edición automática y el incremento de cuota.
> Local y dev: 41 comprobaciones con reversión; dos carreras locales reales.
> Aplicada una vez y verificada en producción el 2026-10-02: definición y helper
> idénticos a dev, ambos triggers activos (`enabled=O`), SECURITY DEFINER y ACL
> conservadas (`anon=false`, `authenticated=true`); RLS privado activo y sin SELECT
> para anon/authenticated. Firma, validación de ID y capacidades anteriores se
> conservan; no hay columnas, backfill ni datos de prueba nuevos en producción.
> Entrega de UI: PR #1291, con sus checks obligatorios antes del merge.
> Evidencia: [cuota de Google Books](../testing/2026-10-02-google-books-creation-quota-1237.md).

> **Delta 2026-10-01 (#875):** `merge_book_into` repunta las referencias book de
> eventos `lanzamiento.config.item` y `fecha_destacada.config.relations`, preservando
> orden, claves ajenas y configuraciones opacas. Local/dev: regresiones con rollback;
> prod: cuerpo `c8b66534da7190781a3578225040817b`, `SECURITY DEFINER`, search_path
> `public, pg_temp` y ejecución solo service_role verificados, sin fusiones de datos.
> El reconciliador cuenta ambos formatos como rastro de usuario para elegir ganador.

> **Delta 2026-09-30 (#870):** un colaborador o admin que vacía `books.author`
> deja `repr_meta.author={"source":"manual"}` tanto para `NULL` como para `''`;
> el centinela impide que `hydrate_book` y `hydrate_books_bulk` lo rellenen. Si
> falta esa entrada, el autor sigue siendo desconocido y ambos hidratadores pueden
> rellenarlo. La migración `20260930190000_book_author_manual_clear.sql` conserva
> firmas y fill-only, deja las tres funciones solo para `service_role` y fija
> `search_path=''`. Aplicada y verificada en **dev** (regresión con rollback) y
> en **prod** (definiciones, ACL y comentarios, sin fixtures ni curación de datos).

> **Delta 2026-09-30 (#906):** ISBN-10 válidos y su equivalente ISBN-13 con
> prefijo 978 comparten identidad; 979 conserva la suya. `canonical_isbn13(text)`
> coincide con TypeScript en checksum, separadores y espacios exteriores de
> ECMAScript. La tabla privada `book_edition_isbn_keys(book_id, isbn13, row_count)`
> admite nuevas identidades de forma atómica y conserva los duplicados anteriores.
> Trigger AFTER para INSERT/UPDATE/DELETE y cascadas; sin acceso de columna para
> anon/authenticated. Las RPC devuelven el UUID existente al repetir, conservando
> sus firmas y roles. `merge_book_into` deduplica por esa identidad y sigue
> abortando antes de borrar una edición referenciada. Ambas migraciones aplicadas
> en **dev y prod**: cero diferencias entre ledger y ediciones; filas existentes
> conservadas (481/396). Dev: regresión SQL con rollback; local: replay vacío de
> 268 pasos, 37 checks de admisión, fusión y cinco carreras con cleanup PASS.
> Las parejas históricas (15 grupos dev, 3 prod) se siguen en #1242.

> **Delta 2026-09-30 (#924):** `register_catalog_item_by_volume(text)` exige, tras
> `btrim`, de 1 a 256 caracteres ASCII URL-safe (`A-Z`, `a-z`, `0-9`, `_`, `-`).
> Es un límite conservador del proyecto, no una gramática oficial de Google ni
> una prueba de existencia del volumen. La migración
> `20260930160000_register_catalog_item_by_volume_validation.sql` conserva firma,
> sesión obligatoria, idempotencia, SECURITY DEFINER, search path y ACL efectiva
> `anon=false`, `authenticated=true`, `service_role=true`. Verificada en **dev**
> (19 pruebas con rollback) y **prod** (función real y ACL, sin datos de prueba).
> Replay local limpio: 266 pasos y gate completo. Sin columnas ni cambios de datos
> existentes. La admisión por número de altas se incorpora en el delta #1237 de
> 2026-10-02, aplicado y verificado en dev y prod como se detalla arriba; la gramática
> y la ACL de esta RPC permanecen idénticas.

> **Delta 2026-09-30 (#1204):** `hydrate_movie` y `hydrate_series` conservan sus
> firmas con `backdrop_url` y su cuerpo fill-only. La migración
> `20260930151804_hydrate_screen_revoke_anon.sql` revoca EXECUTE de `PUBLIC`/`anon`
> y mantiene grants explícitos de `authenticated`/`service_role`. Aplicada y
> verificada en **dev** y **prod** mediante `pg_proc` y `has_function_privilege`:
> `anon=false`, `authenticated=true`, `service_role=true` en ambas funciones.
> Replay local limpio: 265 pasos y gate DB completo; llamadas por rol con rollback
> en local y dev. Sin cambios de columnas, firmas ni datos.

> **Delta 2026-09-26 (visionados conjuntos, #1220):** tablas `joint_viewings` y
> `joint_viewing_members`, `post_kind` `joint`, `post_source_kind` `joint_viewing`, dos
> `notification_type` (`joint_viewing_invite`, `joint_viewing_accepted`). Detalle en §5.4.
> **Estado:** las dos aplicadas y verificadas en **dev** y en **prod** (2026-09-26).

> **Delta 2026-09-25 (reseñas con spoiler):** `passes.review_is_spoiler` y
> `episode_watches.review_is_spoiler` (`boolean not null default false`; migración
> `20260925120000_review_is_spoiler.sql`). Marca la reseña ENTERA como spoiler, igual que
> `comments`/`notes`/`posts.is_spoiler`; la UI la tapa con `SpoilerGate` (solo UI: el texto viaja
> igual a quien puede leerlo). `pass_reviews` la sirve como última columna (recreada con
> `create or replace` + el bloque `grant select`/`revoke` de la superficie 7). Grants por columna en
> `passes` (superficie 6): `select` a `anon`/`authenticated` (la bandera no es sensible, como
> `rating`), `insert`/`update` a `authenticated`. `episode_watches` tiene grants de tabla: la cubren
> solos. La acción la apaga si la reseña queda vacía. Verificado en **dev** y **prod** (2026-09-25,
> `column_privileges` + `role_table_grants` de la vista + `UPDATE` como `authenticated` con rollback).

> **Delta 2026-09-24 (ficha cinemática, PR 1):** `movies.backdrop_url` y `series.backdrop_url`
> (`text`, nullable; migración `20260924120000_movies_series_backdrop_url.sql`). Backdrop apaisado
> de TMDB a `w1280` para el hero de la ficha. Check `*_backdrop_url_tmdb`: solo
> `https://image.tmdb.org/t/p/%`. Lo escriben **solo** `hydrate_movie`/`hydrate_series` (nuevo
> parámetro `p_backdrop_url`, fill-only) desde `ensureItemEnriched`; sin grant de UPDATE para
> `authenticated`. `hydrate_screens_bulk` acepta la clave `backdrop_url`. NULL = sin consultar
> o TMDB no tiene (sin centinela; reintenta al abrir la ficha). Verificado en **dev** y **prod**
> (2026-09-24, `pg_proc` + grants de columna + checks).

> **Delta 2026-09-23 (#1201):** `hydrate_screens_bulk` reescrita para no marcar `hydrated_at`
> (migración `20260923150000_hydrate_screens_bulk_no_hydrated_at.sql`, con backfill que devuelve
> a pendientes las pelis/series marcadas sin director/creador o tamaños). Verificada en **dev**
> (`pg_proc` + prueba con rollback: fill-only, `hydrated_at` intacto, `genres` null no rompe el
> lote) y en **prod** (`pg_proc`: sin delegar en `hydrate_movie`, grants intactos; 0 películas
> marcadas sin director/duración tras el backfill, 3601 películas y 981 series pendientes).

> **Delta 2026-09-23 (fase 4 de series, #626):** columna `post_preferences.autopost_watched`
> (migración `20260923140000_post_preferences_autopost_watched.sql`) con grants por columna
> select/insert/update a `authenticated`, verificada en **dev** y en **prod**
> (`information_schema.columns` + `has_column_privilege`: default `true`, not null, mismos grants
> que sus hermanas). Las series dejan de crear
> `progress_sessions` y su actividad se lee de `episode_watches.watched_on` (ver
> «`episode_watches`» más abajo).

> **Delta 2026-09-23 (#1193, catálogo vivo de series):** columnas `series.tmdb_status`,
> `next_episode_air_date` y `episodes_synced_at` (migración
> `20260923130000_series_live_episode_catalog.sql`), verificadas en **dev** y en **prod**
> (`information_schema.columns` + `has_column_privilege`: SELECT para anon/authenticated, sin
> UPDATE para authenticated, UPDATE para service_role; CHECK `series_tmdb_status_length`). Ver
> «Catálogo vivo de episodios» más abajo.

> **Delta 2026-09-23 (#1187, #1188):** trigger `passes_cleanup_contradicted_posts` y `with check` nuevo de `posts insert own`, verificados en dev (pg_trigger/pg_proc/pg_policy + `supabase/tests/posts_hitos_coherentes.sql` con rollback) y en prod (pg_trigger/pg_proc/pg_policy; 0 casos previos que limpiar).

> **Delta 2026-09-22:** triggers `*_cleanup_source_posts` verificados en dev (pg_trigger/pg_proc + prueba SQL con rollback) y en prod (pg_trigger/pg_proc; limpieza de 11 posts huérfanos `pass`, 0 con hilo ajeno, 0 huérfanos tras aplicar).

> **Delta #1183, 2026-09-15:** moderación administrativa verificada con identidades
> reales y fixtures transaccionales en **dev**; esquema, permisos y consultas administrativas
> comprobados también en **producción el 2026-09-15**. Migración
> `20260915145340_admin_content_moderation.sql` y seguimiento
> `20260915150429_moderation_event_notification_visibility.sql`;
> **ambas aplicadas en dev y producción**. El seguimiento cubre los avisos legacy `club_event`.
> Estado y evidencia viven en `private.moderation_state` y
> `private.moderation_history`, sin FK destructiva al objeto ni acceso directo
> para `anon`/`authenticated`. `private.moderation_operations` solo marca la
> operación administrativa durante la transacción. No se añaden columnas a
> tablas públicas existentes ni se amplían sus grants por columna.
>
> `admin_moderation_list`, `admin_moderate_content`, `admin_review_report` y
> `admin_moderation_audio` son envoltorios invoker de funciones privadas con
> comprobación de admin global. Retirar oculta clubes/posts/club_posts/comments
> y descendientes incluso al admin fuera de estas RPC. Políticas restrictivas,
> helpers de visibilidad y guardas de escritura cubren consultas y funciones
> privilegiadas. Restaurar el padre conserva las retiradas individuales.
> Borrar exige motivo y confirmación (nombre exacto para club, `ELIMINAR` para
> el resto), conserva evidencia y no elimina pases personales. Los posts
> derivados borrados por moderación no se regeneran desde la misma fuente.
>
> Tras retirar o borrar contenido, sus reportes solo se consultan mediante la
> RPC administrativa; esta regla restringe la lectura ordinaria descrita abajo.
> El audio usado como evidencia se conserva en el bucket privado y solo se
> entrega mediante `/api/admin/voice-notes/[id]`; la RPC
> `moderation_audio_is_evidence` es exclusiva de `service_role` para impedir que
> la limpieza de archivos destruya evidencia.

> **Delta recuperación Letterboxd #1151–#1159, 2026-09-08:** migración local
> `20260908151906_letterboxd_recovery.sql`; validación con datos sintéticos.
> Aplicada en dev y producción, con RPC, RLS y grants comprobados. Reparación de cuenta pendiente.

> **Delta Letterboxd #1137–#1145, 2026-09-08:** implementación y migraciones verificadas
> en Supabase local, dev remoto y producción. Siete migraciones aplicadas; RLS y permisos comprobados. Cron de producción validado con importación sintética privada y limpieza. Añade importaciones ZIP persistentes y permite `completed` sin fecha.

> **Delta #920, 2026-09-07:** permisos y definición de registro de ediciones
> verificados en dev; comportamiento SQL con fixtures y rollback verificado en
> Supabase local. Definición y permisos verificados también en producción el 2026-09-07.

> **Delta #708, 2026-09-07:** esquema y comportamiento verificados en Supabase
> local con fixtures y rollback; definición y permisos comprobados en dev
> (`biblioshare-dev`, `tyvzpuhxfwxrnkcpzxyg`) y en producción el 2026-09-07,
> con 15 triggers de referencia y 3 de protección de borrado activos. Ver el inventario de
> referencias y el alcance en [pruebas de integridad](../testing/2026-09-07-708-catalog-references.md).

> **[Canónico · verificado contra dev el 2026-09-03; `pet_battles` (§8bis.5) y `get_widget_snapshot` contra dev y prod el 2026-09-06 · prod verificado parcialmente — puntos pendientes marcados «prod por reverificar»; notas de voz (`comments`, migración 20260881) verificadas en dev Y prod el 2026-08-26; aventuras de R4a (§8bis.7, migración `20260908_pet_adventures.sql`) verificadas en dev y prod el 2026-09-07, tras aceptación jugable de R3 (#1106); equipo y calidad R4b (§8bis.8, migración `20260908074921_pet_r4b_equipment.sql`) aplicada y verificada en dev y prod el 2026-09-09, con el código R4b desplegado ese mismo día; bellotas y fondos del campamento R5 (§8bis.9, migración `20260910101116_pet_acorns.sql`) reverificadas en local/dev/prod el 2026-10-01]**
>
> **Repaso de cierre del plan obra/edición/representación (2026-08-28).** Cada tarea del plan fue
> sincronizando esta doc sobre la marcha, así que este paso fue de VERIFICACIÓN, no de volcado.
> Comprobado contra objetos reales de dev (`pg_proc`, `has_function_privilege`,
> `col_description`, `has_column_privilege`), nunca contra `list_migrations`:
> `hydrate_book`, `hydrate_books_bulk` y `merge_book_into` son `SECURITY DEFINER` y **solo
> `service_role`** (`anon` y `authenticated` sin execute); `register_book_edition` y
> `register_manual_catalog_item` siguen con execute para `authenticated`; el comentario vivo de
> `books.repr_meta` ya nombra al trigger y niega que lo escriban las actions; y la superficie 6
> de `DRIFT-CHECK.md` da `books | 17 | 0 | 9` en dev. **Estado histórico del 2026-08-28, no una comprobación actual:** nada de esto estaba en prod todavía
> (fase destructiva sin ejecutar en aquella revisión): se describió prod con `books` en 14 columnas,
> sin `repr_meta`/`wikidata_id` y con `get_widget_snapshot` nombrando `is_primary`.
> Las dos afirmaciones falsas que quedaban vivas estaban FUERA de esta doc y se corrigieron en
> el mismo commit: la cabecera de `createTokenClient` (`src/lib/supabase/server.ts`), que
> seguía citando `hydrate_book` como RPC con guard `authentication required`, y la de
> `20260880_manual_catalog_item.sql`, que justificaba el `hydrated_at` NULL con el «fill-only».
> Parte de [Requisitos y alcance](../REQUIREMENTS.md). Sección §3. **Este es el documento canónico del esquema.**
> El historial de verificaciones anteriores (la antigua cabecera-changelog de deltas por fecha) se movió,
> íntegro y congelado, a la sección «Historial de verificaciones (deltas antiguos, congelados)» al final del documento.

> **Bootstrap local, 2026-09-06:** el esquema inicial y las 236 migraciones versionadas se aplican desde una base vacía con el manifiesto canónico. Ver [receta y límites](../testing/supabase-local.md). Esta comprobación local no actualiza las afirmaciones anteriores sobre dev o producción.

> **#811, aplicado y verificado en dev y producción el 2026-09-07:** `private.request_quotas` guarda `(user_id, operation)` como clave primaria, `window_started_at timestamptz` y `used integer`. FK a `auth.users` con borrado en cascada, RLS activo y ningún permiso de tabla/columna para `anon` o `authenticated`. `consume_request_quota(text, integer default 1)` es SECURITY DEFINER, VOLATILE, `search_path=''`, ejecutable solo por `authenticated` entre los roles cliente. La identidad procede de `auth.uid()`, las capacidades de una lista fija y el incremento de un único UPSERT atómico. No hay cuotas en memoria ni campos modificables por clientes.
>
> Los triggers `request_quota` cubren INSERT en catálogo, posts, comentarios, reacciones, follows y pendientes de importación; push devices cubre INSERT/UPDATE. DELETE sigue disponible. `get_activities_progress`, `get_club_round_state` y `save_saga_sequence` conservan firma, permisos y cuerpo de consulta con un guard de cuota; los dos lectores pasan de SQL/STABLE a PL/pgSQL/VOLATILE y se invocan por POST. El guard SQL emite `PT429` al agotar cuota. Los trabajos sin JWT conservan sus permisos previos y no consumen cuota de usuario. Ver [capacidades, pruebas y límites](../testing/2026-09-06-811-shared-rate-limits.md).

> **Verificación #900, 2026-09-06:** `get_widget_snapshot()` ya coincide en dev y producción:
> `md5(prosrc) = 358c7aa6950f1b71a5790541fe39a89b`, 10083 caracteres, sin `is_primary`.
> Es exactamente la función prevista por `20260892`; no se reaplica. Esta lectura de `pg_proc`
> sustituye el pendiente de #900 y no verifica el resto de la fase destructiva.
>
> **#879, aplicada en dev y producción 2026-09-06:** `20260906201847_pass_interaction_hrefs.sql`
> conserva el trigger de `passes` y propaga cambios reales de `item_type/item_id` a los href
> de sesiones, comentarios y respuestas; conserva query de comunidad y anclas. Repara también
> enlaces antiguos mediante `private.refresh_pass_interaction_hrefs(uuid)`, sin EXECUTE para
> roles API. No cambia propietarios, audiencias ni políticas. Verificación local mediante
> `supabase/tests/pass_interaction_hrefs.sql`; funciones y permisos verificados en ambos entornos.

> **#812, producción verificada el 2026-09-06:** aplicada la migración existente
> `20260878_catalog_technical_columns_gate.sql`. Los tres triggers BEFORE UPDATE
> de books/movies/series siguen activos. Los campos técnicos ya poblados solo pueden
> reescribirse por las vías privilegiadas existentes; null → valor sigue permitido.
> La regresión funcional con filas sintéticas se ejecutó únicamente en local.
> Evidencia: [verificación #812](../testing/2026-09-06-812-catalog-gate.md).

## Historial de verificaciones (deltas antiguos, congelados)


> **[Histórico · congelado el 2026-08-19]** Este bloque es la antigua cabecera-changelog del doc
> (deltas de verificación acumulados hasta el 2026-08-15), movida aquí tal cual al sustituirla por
> la cabecera corta del 2026-08-19. Explica el *porqué* de cada verificación, no el *hoy*: donde
> contradiga al cuerpo del documento, manda el cuerpo.

> **[Canónico · verificado contra prod el 2026-07-21; delta de eventos de club verificado el 2026-07-22; itinerarios de sagas (§7.2) verificados en dev y prod el 2026-07-22; rol narrativo de sagas (§7.3) verificado en dev y prod el 2026-07-23; colocación/opcionalidad de sagas (§7.4) verificada en dev y **en prod** el 2026-07-26; editor único de secuencia, fase 2a (§7.5) verificado en prod el 2026-07-26; ventanas de colocación, fase 2b (§7.6) — **corregido aquí, 2026-07-27**: esta cabecera llevaba "solo en dev, prod pendiente", y ya no es cierto — reverificado hoy contra `pg_proc`/`to_regclass` de PROD: `saga_placement_windows` existe y `save_saga_sequence` tiene una única firma (la de cinco argumentos), coherente con el ANEXO 2026-07-27 de `schema-baseline.sql` —; metadatos del tándem, fase 2 del timeline (§7.8), aplicados en dev **y en prod** el 2026-07-28 — incluida la retirada del envoltorio de seis argumentos: `pg_proc` devuelve UNA sola firma en los dos entornos—; motivo de la ventana, fase 3 del timeline (§7.9), aplicado en dev **y en prod** el 2026-07-28; **opcionales saltables, fase 4 del timeline (§7.10), aplicadas en dev **y en prod** el 2026-07-28 — verificadas contra `to_regclass`, `pg_policies` y `information_schema.columns`; ningún RPC cambió y `progress.ts` no se tocó**; **roles, fase 5 del timeline (§7.3), aplicados en dev **y en prod** el 2026-07-28 — las dos migraciones, la segunda DESPUÉS del despliegue a propósito (#237, cerrada); verificado contra `pg_enum`/`pg_attribute`: seis valores, sin `paralela`, sin tipo huérfano y con las 8 filas con rol intactas; ningún RPC cambió y `progress.ts` tampoco** —sin backfill: las 4 ventanas de prod siguen con `motivo IS NULL`, y `save_saga_sequence` NO cambió de firma—; fase 3 del orden unificado —mapa derivado, migración de grafos a itinerarios y retirada de
`saga_nodes`/`saga_edges`/`save_saga_graph` (§7.7)— **corregido aquí, 2026-07-27**: esta cabecera
llevaba "solo en dev, prod pendiente" para las dos primeras migraciones y daba el `DROP` por no
escrito; ya no es cierto — las tres migraciones de la fase están aplicadas y verificadas en dev y en
prod el 2026-07-27, fase cerrada, contra los objetos reales (`pg_type`, `pg_constraint`,
`pg_policies`, `pg_proc`, `to_regclass`), nunca contra `list_migrations`; **fase 4 del orden
unificado —`saga_routes.is_reading_order` (§7.2) y el borrado explícito de ventanas por lista de
sujetos (§7.6)— verificada en dev y **en prod** el 2026-07-28 contra `information_schema.columns`,
`pg_indexes` y `pg_proc`: en los dos entornos existen la columna (`boolean NO false`) y su unique
parcial `saga_routes_reading_order_key` (`(saga_id) WHERE is_reading_order`). El «sin backfill» se
comprobó en el DATO, no solo en el DDL: al migrar, prod tenía 3 itinerarios y **0 con
`is_reading_order`**, y sus 2 ventanas seguían diciendo exactamente lo mismo que antes.
**Fase 4 CERRADA el 2026-07-28**: retirada también la sobrecarga de cinco argumentos
(`20260731_drop_save_saga_sequence_v5.sql`), aplicada DESPUÉS de confirmar que el bundle nuevo
servía en producción; `pg_proc` devuelve **una sola** firma de `save_saga_sequence`, la de seis
argumentos, en dev y en prod; **tanda de seguridad del 2026-07-29 (issues #130, #176, #133)
aplicada y verificada en dev Y EN PROD** — cuatro migraciones (`20260808`…`20260811`), ninguna
toca datos: 55/55 funciones `SECURITY DEFINER` con `pg_temp` en el `search_path` en esa tanda (§9; **desactualizado, ver el detalle en §9: a 2026-08-13 son 69 funciones, 62 con `pg_temp`**),
`save_saga_route` validando el subárbol en servidor (§7.2) y las RPCs de evento con longitudes,
defaults y errores snake_case (§6). Medido contra `pg_proc` en los dos entornos, no contra
`list_migrations`: mismo digest normalizado de las cinco funciones tocadas y cero ACL con
`anon`; `target_kind` ampliado con `pass`/`progress_session` para el feed agrupado de Inicio
(§5), aplicado y verificado en dev y en prod el 2026-07-29 (migraciones
`20260812_feed_targets_enum.sql` y `20260813_feed_targets_can_view.sql`); **lectura pública
de `notes` para el feed de tarjetas por tipo (§3) — corregido aquí, 2026-07-30**: la política
aditiva `"public notes select"` (`is_public = true and public.can_view_profile(user_id)`,
migración `20260814_notes_public_select.sql`) está aplicada y verificada **SOLO EN DEV**;
prod queda pendiente del merge de `feat/feed-tarjetas-por-tipo`; **normalización de géneros
del catálogo (§2), 2026-07-30**: índices GIN `{books,movies,series}_genres_gin`
(`20260815_genres_gin_indexes.sql`) y backfill de `movies`/`series` a labels canónicas
aplicados y verificados **en DEV y en PROD** el 2026-07-30 (GIN 3/3 contra `pg_indexes`;
backfill prod: movies `Suspense`→`Thriller`, series `Action & Adventure`/`Sci-Fi & Fantasy`
divididos con dedupe+cap5; filas solo-ruido `Kids`/`Reality`/`Talk` conservadas — issue #311);
`books` no necesita backfill (las labels ya coincidían); **Social fase 1 — corregido aquí,
2026-08-02**: esta cabecera llevaba «fix del writer canónico y migración de CONTRATO SOLO EN
DEV» y «PRODUCCIÓN NO TIENE `interaction_targets` EN ABSOLUTO», y ya no es cierto — **la fase 1
ENTERA está aplicada y verificada en DEV y en PROD** (`vmutcradmodhiltuohys`) el 2026-08-02: las
siete migraciones de la cadena expansiva (`20260730212803` → `20260730213248` → `20260730214405`
→ `20260730214621` → `20260801115944` → `20260801135656` → `20260802013421`) y, DESPUÉS de que
el bundle canónico estuviera vivo, la de contrato
(`20260801224621_social_interaction_targets_contract.sql`). Verificado contra los objetos reales
—`pg_class`, `pg_proc`, `pg_constraint`, `information_schema.columns`—, nunca contra
`list_migrations`: `interaction_target_id` es `NOT NULL` en `comments` y `reactions`, el par
heredado `target_type`/`target_id` ya NO es columna de ninguna de las dos, `notifications`
conserva sus tres columnas nullable, la unicidad de reacción es `(interaction_target_id,
user_id, kind)` y `comments_no_nesting` ha desaparecido. Cero pérdida de datos en todo el
recorrido: 8 comentarios, 13 reacciones, 6 avisos y 647 targets, iguales paso a paso.
`schema-baseline.sql` **ya no está sin anexar**: lleva el «ANEXO 2026-08-02» con las ocho
migraciones en el orden en que las recibió producción; **grants de lectura anónima a los helpers de
bloqueo (EXECUTE en `users_are_blocked`/`filter_unblocked_user_ids` + SELECT en `user_blocks` para
`anon`) aplicados y verificados en dev y prod el 2026-08-02** (migración `grant_anon_read_block_helpers`;
ver «Social fase 0»); **sincronización documental de sagas (#183) el 2026-08-06**: corregidas dos contradicciones del backlog (itinerarios «solo en dev» y `queues` «sigue en pie», ambas en prod desde julio-2026), recontadas migraciones (155 ficheros) y tablas públicas (53, todas con RLS, verificado contra `pg_tables` de prod), y documentadas `saga_route_entries.note` y la tabla de columnas de `saga_items` (10); sin cambio de esquema; **Fase 2 de «Pensamiento» (§6.2), 2026-08-06 — SOLO EN DEV**: tabla `thoughts` (ancla polimórfica `book|movie|series|saga|person` sin FK, contenido autoral personal) + clase `thought` de `interaction_targets` con su trigger resolutor y dos valores nuevos de `notification_type` (`thought_commented`/`thought_liked`); verificado en dev contra objetos reales (`to_regclass`, `enum_range`, DRIFT-CHECK superficie 6 de grants por columna, advisors de seguridad sin hallazgos nuevos) — migraciones `20260834_thoughts_enum_values.sql` y `20260835_thoughts.sql`, 158 ficheros en el repo tras las dos; prod pendiente de una fase de despliegue posterior; **Fases 3-6 de «Pensamiento» (§6.2), 2026-08-07 — feed 6ª fuente, compositor, tarjeta/hilo con markdown-lite y e2e (`e2e/thoughts.spec.ts`, escrito y committeado, no ejecutable en este worktree por falta de `.env.local`/credenciales) — feature completa de extremo a extremo en dev; **migración aplicada y verificada en PROD el 2026-08-07** (`to_regclass`, `enum_range` con los 5 valores de ancla, `'thought'` en `target_kind`, `thought_commented`/`thought_liked` en `notification_type`, 3 triggers, 4 policies con RLS, grants por columna 5-INSERT/2-UPDATE idénticos a dev, `get_advisors` sin hallazgos nuevos sobre `thoughts`); el código se despliega al mergear el PR**; **los avisos de seguimiento nacen del post, no del hecho (§5.3), 2026-08-13**: `notification_type` gana `followed_started`/`followed_dropped`/`followed_thought` y `follows.notify_events` cambia de dominio a `milestone|progress|thought`; verificado en dev contra `enum_range` y `follows` reales el 2026-08-13; **las dos migraciones aplicadas y verificadas en PROD el 2026-08-13**: `20260856` (el enum, aditiva pura, verificada contra `pg_enum`) por delante, y `20260857` (la de datos) **después de desplegar el código** (merge de #629 y deploy de producción en verde) — 8 filas a `{milestone,progress,thought}`, 4 vacías intactas, cero filas con vocabulario viejo; el orden importa y está razonado en §5.3; **motivo de abandono (§3), 2026-08-14 — corregido aquí el mismo día: aplicado y verificado en DEV y en PROD**, no solo dev — `passes.dropped_reason`/`dropped_reason_note`, enmascarados por dueño en `pass_reviews`, sin `grant select` en la tabla, verificado contra `information_schema.column_privileges` de prod antes de mergear el código (la migración va delante del despliegue, no detrás, para no vaciar el diario de nadie)]**

> Parte de [Requisitos y alcance](../REQUIREMENTS.md). Sección §3.
> **Este es el documento canónico del esquema.** Verificado contra producción el
> **2026-07-30** para el delta de Social fase 0 (el resto conserva sus fechas de
> verificación específicas): 47 tablas públicas, todas con RLS activa.
> **Delta del 2026-07-30 (feed de tarjetas por tipo, §3): la política `"public notes
> select"` de `notes` está verificada solo en DEV**, contra `pg_policies` — prod queda
> pendiente del merge de `feat/feed-tarjetas-por-tipo`.
> **Delta del 2026-07-30 (normalización de géneros, §2): vocabulario canónico, índices
> GIN y backfill aplicados y verificados en DEV **y en PROD** el 2026-07-30 (PR #312).
> **Delta del 2026-07-30 (menciones `@usuario`, E5.K3, §10): valor `mentioned` del enum
> `notification_type` aplicado y verificado en DEV **y en PROD** contra `pg_enum` (sin
> tabla nueva — el texto crudo con `@usuario` es la fuente de verdad, ver
> `decisiones.md`). Al entrar esta mejora, las políticas RLS de `notifications` aún incluían
> `insert as actor` y no referenciaban `type`, por lo que `mentioned` quedó cubierto sin
> cambio específico. **Social fase 0 supersede esa puerta en dev y prod**: ya no existe ninguna
> política INSERT y `anon`/`authenticated` no tienen privilegio de inserción; el writer de
> servidor usa `service_role`. Spec:
> `docs/superpowers/specs/2026-07-30-menciones-usuario-design.md`.
> **Delta del 2026-08-14 (menciones `@usuario`, issue #320): `create_club_poll()` pasa de
> `returns void` a `returns uuid`** (el id del post creado), para que `createPoll` pueda
> notificar `@menciones` en la pregunta de la encuesta igual que `createTextPost`/
> `createShareActivityPost`. Migración `20260860_create_club_poll_returns_id.sql`
> (DROP + CREATE, `CREATE OR REPLACE` no permite cambiar el tipo de retorno), aplicada y
> verificada en DEV **y en PROD** contra `pg_proc.prorettype` (no solo el ledger) — grants y
> `search_path = public, pg_temp` intactos en ambos entornos.
> **Delta del 2026-07-30 (Social fase 0, §5/§9/§10): aplicado y verificado en DEV y PROD.**
> `user_blocks` y `content_reports` dejan ambos entornos con 47 tablas públicas, todas con RLS.
> Son siete migraciones:
> `20260730190602_social_phase0_integrity.sql`,
> `20260730190801_social_phase0_notification_compat.sql`,
> `20260730191652_social_phase0_user_blocks.sql`,
> `20260730191702_social_phase0_moderation_reports.sql`,
> `20260730191708_social_phase0_polymorphic_cleanup.sql`,
> `20260730194407_social_phase0_close_notification_inserts.sql` y
> `20260730200000_social_phase0_report_reviewer_index.sql`. Pasaron la matriz transaccional
> `supabase/tests/social_phase0_rls.sql` en prod dentro de una transacción con rollback; el
> barrido dejó 0 comentarios, 0 reacciones y 0 notificaciones huérfanos. En ambos entornos,
> INSERT sobre `notifications` queda permitido solo a
> `service_role` (`anon=false`, `authenticated=false`, 0 políticas INSERT); las cuatro RPC
> públicas nuevas son `SECURITY INVOKER`. En prod hay 66 avisos de seguridad, sin hallazgos
> atribuibles a las tablas o RPC de esta fase. El rollout aplicó integridad+compatibilidad de
> forma atómica, desplegó el bundle `8589601` y solo entonces cerró el INSERT heredado y añadió
> el índice de reviewer; [#332](https://github.com/borjar20/Biblioshare/issues/332) conserva la
> evidencia operativa.
> **Delta del 2026-08-01 (Social fase 1, §5/§9/§10): aplicado y verificado en DEV, y desde el
> 2026-08-02 también en PROD (ver el corte de producción más abajo).**
> `interaction_targets` eleva dev a 48 tablas públicas, todas con RLS; la corrección
> `20260801115944_social_interaction_targets_checkpoint_owner_fix.sql` deriva el owner de
> `activity_checkpoint` desde `club_activity_checkpoints.created_by`, repara el registro ya
> materializado y añade el índice `interaction_targets_owner_id_idx`. La matriz transaccional
> `supabase/tests/social_phase1_interaction_targets.sql` pasó completa y los advisors de seguridad
> siguen en 66, sin findings nuevos.
> **Fix del 2026-08-01 (writer canónico de notificaciones): aplicado y verificado en DEV, y en
> PROD el 2026-08-02 dentro de la cadena expansiva.**
> `20260801135656_social_interaction_targets_notification_writer_fix.sql` conserva en INSERT el
> `interaction_target_id` enviado sin par legacy por el writer confiable (`service_role`); si el
> INSERT incluye `(target_type, target_id)`, ese par sigue siendo la autoridad. En UPDATE el trigger
> nunca acepta metadatos canónicos aislados del cliente: vuelve a derivar desde el par completo o
> limpia el ID si falta alguna parte. La matriz SQL pasó completa; advisors de seguridad 66→66 y de
> rendimiento 53→53, sin delta.
> **Delta del 2026-08-01 (Social fase 1, migración de CONTRATO, §5): aplicado y verificado en DEV
> el 2026-08-01 y en PROD el 2026-08-02, la última de las ocho.**
> `20260801224621_social_interaction_targets_contract.sql` cierra el ciclo
> expand/migrate/contract: `interaction_target_id` pasa a `NOT NULL` en `comments` y
> `reactions`, la unicidad de reacción se apoya en él, desaparecen de esas dos tablas el par
> heredado `(target_type, target_id)`, sus triggers de resolución, sus índices y el CHECK
> `comments_no_nesting`, y cinco funciones `SECURITY DEFINER` pasan a resolver el padre de un
> comentario por el registro canónico. `notifications` conserva intacto su par heredado
> nullable y su trigger resolutor. La matriz `supabase/tests/social_phase1_interaction_targets.sql`
> pasó completa (`ALL ASSERTIONS PASSED`) y los advisors siguen en 66 de seguridad, sin
> hallazgos nuevos.
> **Corte de producción del 2026-08-02: la fase 1 ENTERA está aplicada y verificada en PROD.**
> Ocho migraciones contra `vmutcradmodhiltuohys`, verificadas contra objetos reales —`pg_class`,
> `pg_proc`, `pg_constraint`, `information_schema.columns`—, nunca contra `list_migrations`: el
> ledger de prod ya venía sin la fila de `social_phase0_notification_compat` pese a tener su
> efecto (`comments_body_canonical`), que es justo la trampa que advierte `AGENTS.md`. Primero la
> cadena EXPANSIVA de siete (`20260730212803` … `20260802013421`, esta última el fix de la
> audiencia de checkpoint): el backfill no borró NADA — las 21 filas de comentarios/reacciones
> tenían fuente viva y los conteos salieron idénticos (8 comentarios, 13 reacciones, 6 avisos),
> con 647 targets y cero `interaction_target_id` nulos. Después el merge del bundle canónico
> (`a4dcc0b` en `main`, despliegue de producción de Vercel correcto, el sitio responde 200) y
> **solo entonces** la migración de CONTRATO
> (`20260801224621_social_interaction_targets_contract.sql`), que borra columnas que el bundle
> anterior todavía leía. Los conteos siguieron idénticos tras ella. Prod y dev quedan en 48 tablas
> públicas, todas con RLS, y sin advisors nuevos en ninguno de los dos entornos.
> **Ojo al orden, que difiere entre entornos**: en dev el contrato se aplicó ANTES que el fix de
> la audiencia de checkpoint; en prod el fix viajó con la cadena expansiva y el contrato entró
> después. Se verificó tras aplicarlo que el contrato NO revierte el fix —
> `private.can_view_interaction_target` sigue delegando en
> `can_view_target('activity_checkpoint', …)`. El baseline replica el orden de PROD, que es el que
> reproduce producción desde cero.
> El orden de despliegue fue expansiva → backfill → bundle → contrato. `schema-baseline.sql`
> **ya está anexado** («ANEXO 2026-08-02»), en la misma pasada en que se cerró el ciclo en prod.
> Donde otro doc lo contradiga, manda este — y varios docs antiguos aún dicen
> `diary_entries`, que **ya no existe** (ver §0).
>
> **Delta del 2026-08-03 (issue #361): `passes.planned_on date` añadida y verificada en DEV y
> en PROD** (`information_schema.columns` → `date`, nullable). Migración
> `20260817_passes_planned_on.sql`. Es forward-only (la fija `planTransition` al entrar en
> `planned`); el historial importado se queda en `NULL`. Ningún RPC cambió; sin backfill. Ver §3.
>
> **Delta del 2026-08-03 (bis): la columna anterior salió SIN su grant y rompió «Seguir» en
> producción.** `passes` tiene grants **por columna**, y Postgres exige privilegio sobre toda
> columna nombrada en el INSERT/UPDATE aunque su valor sea `NULL`: al desplegar #366, el insert de
> `applyTransition` (que siempre nombra `planned_on`) empezó a dar `42501 permission denied for
> table passes` y toda alta de pase caía en el error boundary. Migración
> `20260819_grant_passes_planned_on.sql`, **aplicada y verificada en DEV y en PROD el 2026-08-03**
> (`information_schema.column_privileges` → `anon: SELECT`; `authenticated: INSERT, SELECT,
> UPDATE`, idéntico a `started_on`). Se le dieron los tres privilegios de sus hermanas, no solo
> los dos rotos, para que el SELECT no vuelva a faltar cuando `/estadisticas` lea la columna.
> **Es el MISMO fallo que `episode_runtime_minutes` un día antes** (`20260818`): columna nueva sin
> grant compila, pasa los tests y solo revienta contra la BD real (issue #375).
>
> Auditada de paso **toda** la tabla en prod: no queda ninguna otra columna con hueco. Sin
> INSERT/UPDATE para `authenticated` solo están `id`, `created_at` y `updated_at` (default y
> trigger, correcto), y `review` sigue **sin SELECT** a propósito — se lee por la vista
> `pass_reviews`, que es la que aplica la privacidad.
>
> **Delta del 2026-08-04 (avisos por persona, §5): `follows.notify_events` y los cuatro valores
> `followed_*` de `notification_type` añadidos y verificados en DEV Y EN PROD** el 2026-08-04
> (`information_schema.columns` y `pg_enum`: prod devuelve `has_column=1`, `followed_enum_values=4`). Migraciones
> `20260804000000_follow_notify_events.sql` y `20260804000001_notification_type_followed.sql`. Sin
> tabla nueva: el interruptor de aviso por persona vive en `follows.notify_events`
> (`finished|session|episode|added`), escrito por **service-role** porque la RLS de `follows` solo
> concede UPDATE al followee. Ver §5 y `decisiones.md` (2026-08-04).
> **SUPERSEDIDO por el delta del 2026-08-13 (§5.3): el dominio de `notify_events` cambió a
> `milestone|progress|thought` y el disparo se movió del hecho al post — ver más abajo.**
>
> **Delta del 2026-08-04 (barrido de P0), aplicado y verificado en DEV Y EN PROD** — ninguna
> columna ni tabla nueva, solo dos guardas: `private.enforce_comment_target_commentable` pasa a
> rechazar el reapuntado de un comentario (§5, issue #339) y nace
> `private.forbid_delete_with_passes` con sus tres triggers `BEFORE DELETE` sobre
> `books`/`movies`/`series` (§3, issue #272). Migraciones `20260820_comments_forbid_retarget.sql`
> y `20260821_catalog_delete_guard_passes.sql`. Verificado además que **no había datos ya
> derivados**: cero comentarios con audiencia/href distintos de los de su padre en los dos
> entornos, y cero pases huérfanos en prod (en dev había 4, borrados). El control preventivo de
> los grants por columna vive ahora en `docs/DRIFT-CHECK.md` §6 (issue #375), con la referencia
> de las 10 tablas con hueco intencionado — idéntica en dev y prod.

> **Delta del 2026-08-04 — seguimiento de eventos de club (§6.1) y el primer trabajo
> programado del repo (§6.2): aplicado y verificado en dev Y EN PRODUCCIÓN** el mismo día.
> Verificado contra los objetos reales de los dos entornos (`information_schema.columns`,
> `pg_constraint`, `pg_policies`, `pg_proc`, `cron.job`, `cron.job_run_details`,
> `net._http_response`), nunca contra `list_migrations`, y con 12 checks de impersonación en
> dev. Incluye un cambio en una tabla del núcleo: `notifications.actor_id` pasa a
> **nullable**. El trabajo programado está **entregando de verdad** en producción (200 desde
> el propio cron, ver §6.2).

> **Delta del 2026-08-05 — hitos de `buddy_read` autodeclarados (§6, issues #470/#471):
> aplicado y verificado en DEV y EN PROD** contra `pg_proc` (nunca contra `list_migrations`).
> `confirm_checkpoint` deja de revalidar la posición del lector: la comparaba contra
> `library_entries` (CONGELADA — tercer bug real de esa tabla) y, aunque leyera `passes`, la
> página objetivo depende de la edición de cada participante. Dos migraciones,
> `20260826_confirm_checkpoint_lee_passes.sql` y `20260827_hitos_autodeclarados.sql`; sin
> columnas nuevas ni cambios de grants (ACL de la función preservada por `create or replace`
> y verificada: `authenticated=X`, sin `anon`).
>
> **Delta del 2026-08-06 — la vista `public.pass_reviews` proyecta ahora `d.updated_at` (Bloque 3
> del triage #496, issue #345), aplicado y verificado en DEV y EN PROD** (`pg_get_viewdef`).
> `updated_at` se añadió AL FINAL (`create or replace view` solo admite columnas nuevas al final;
> el WHERE de RLS no cambió, grants a `anon, authenticated` preservados). Motivo: es la hora REAL
> del terminado —un pase se CREA al añadir la obra y el «terminado» llega después como UPDATE, así
> que `created_at` puede ir semanas por delante—. `recent-reviews.ts` y `shared-activity.ts` ya
> leían de esta vista y seguían con `created_at` porque la vista no lo exponía; ahora usan
> `updated_at` como `sortDate`, igual que `getFeed`. Trade-off asumido (mismo que el feed):
> `updated_at` lo mueve cualquier update del pase. Migración `20260833_pass_reviews_updated_at.sql`.
>
> **Delta del 2026-08-09 — tipos de evento de club (§6.3), SOLO EN DEV.** Nuevo enum
> `club_event_type` (`encuentro | lanzamiento | fecha_destacada`, migración `20260840`) y
> columna `club_activities.event_type NOT NULL DEFAULT 'encuentro'` con grant por columna
> idéntico a `modality` (migración `20260841`, verificado contra
> `information_schema.column_privileges`). `create_club_event`/`update_club_event` ganan
> `p_event_type` (solo en create) y `p_config jsonb` (migración `20260842`), y la hora de
> inicio pasa a OPCIONAL para Lanzamiento/Fecha destacada (ancla `starts_at` a 00:00 en
> `event_timezone`); **Encuentro conserva la hora OPCIONAL con default 19:00** — comportamiento
> heredado, sin guarda `starts_time_required` (§6.3, `decisiones.md` 2026-08-09).
> **[CORREGIDO 2026-08-19, issue #582: este delta decía «Encuentro pasa a EXIGIR hora», que es
> falso. Se sopesó y se descartó a decisión del dueño; el commit `c22e307` revirtió la
> exigencia. Manda §6.3 y el código.]**
> Verificado contra `pg_proc`/`information_schema.column_privileges`/`to_regtype`, nunca
> contra `list_migrations`. **[CORREGIDO 2026-08-19: este delta seguía diciendo «Producción
> pendiente del merge» y llevaba tiempo sin ser cierto — §6.3 está en dev Y PROD desde
> 2026-08-09, y el delta del 2026-08-12 de más abajo da por sentado que `create_club_event`
> vivo en prod ya era la versión de `20260842`.]**
>
> **Delta del 2026-08-12 (recordatorio predeterminado a una semana): aplicado y verificado
> en DEV y en PROD.** Migración `20260852_event_reminder_default_1w.sql`. Reemplaza DOS funciones
> para mover el predeterminado de 1440 a 10080: el default del parámetro de
> `follow_club_event` y el literal del auto-seguimiento del organizador dentro de
> `create_club_event` (el segundo no pasa por la primera, y es el que se olvida). **Ninguna
> tabla, columna, política ni grant cambia**, y **ninguna fila existente se toca**: quien ya
> sigue un evento conserva el offset que eligió. El conjunto de valores válidos no se amplía
> — `private.valid_event_reminder` ya aceptaba 10080. Verificado contra `pg_proc`
> (`pg_get_function_arguments` devuelve `DEFAULT 10080`, y `pg_get_functiondef` de las dos
> funciones ya no contiene ningún 1440), nunca contra `list_migrations`. **Aplicada a PROD el
> 2026-08-12** tras comprobar antes que su `create_club_event` vivo era la versión de
> `20260842` (con `p_event_type`/`p_config`) y que su cuerpo solo difería en esa constante:
> reemplazar la función sobre una prod más atrasada habría roto la creación de eventos.
> `schema-baseline.sql` —que replica PROD— pasa a 10080 en sus dos sitios. Comprobado
> además que **no se movió ninguna fila**: en prod quedan 23 seguimientos con 1440 (los que
> ya existían) y 3 con 10080. Ver `event-state.ts:DEFAULT_REMINDER_MINUTES`, que es quien
> manda en la práctica.
>
> **Delta del 2026-08-12 (progreso en lote de la pestaña Actividades, §6.4): aplicado y
> verificado en DEV y en PRODUCCIÓN.** Migración `20260853_activities_progress.sql`, nueva RPC
> `get_activities_progress(uuid[])` (`stable security definer`, gate `is_club_member`, más
> ancho que `is_activity_participant` a propósito — ver §6.4 y `decisiones.md`). Sin columnas
> ni tablas nuevas ni cambios de grants en tablas existentes. Verificado contra `pg_proc`
> (`prosecdef=true`, `provolatile='s'`, `proconfig=search_path=public`, ACL
> `authenticated/postgres/service_role` **sin `anon`**), nunca contra `list_migrations`.
>
> En producción se comprobó además con datos reales, no solo la existencia del objeto: sin
> sesión devuelve **cero filas** (el gate no deja pasar nada al rol de servicio), y con sesión
> simulada de un miembro real devuelve la actividad de SU club con números coherentes
> (`buddy_read` de 4 hitos: colectivo 2/4, del viewer 4/4, 2 participantes) mientras las de
> otro club quedan fuera — `is_club_member` da `false` para ellas y no sale su fila.
>
> El advisor de seguridad la marca con un WARN
> (`authenticated_security_definer_function_executable`), que es **intencionado y compartido
> con el resto de RPC del proyecto**: la función existe precisamente para dar a un miembro
> autenticado un agregado que la RLS no le dejaría calcular. Lo que importaba era no aparecer
> bajo `anon_security_definer_function_executable`, y no aparece.
>
> **Delta del 2026-08-12 (editar título/descripción/fechas de una actividad, §6.5): estado
> MIXTO, léase con cuidado.** Migración `supabase/migrations/20260854_update_activity_details.sql`,
> nueva RPC `update_activity_details(uuid, text, text, date, date)`, **aplicada y verificada en
> DEV y en PRODUCCIÓN** con la versión corregida (gate de rol primero, commit `eec82b0e`).
>
> Hubo un tramo en que dev tuvo la primera versión, con un fallo de seguridad: el gate de rol
> se comprobaba DESPUÉS de revelar si la fila existía y de qué `kind` era, así que alguien
> ajeno al club podía sondear uuids por el código de excepción. Era una **regresión** de lo que
> `20260831_club_activity_role_gate_first.sql` (issue #129) ya había corregido en otras cuatro
> RPC de esta misma tabla. Corregido y verificado en los dos entornos: los tres casos del
> sondeo dan `forbidden` desde el primer gate. Detalle en §6.5.

> **Delta del 2026-08-13 (desmarcar un hito, y el gate de `confirm_checkpoint`
> reordenado, §6): aplicado y verificado en DEV y en PRODUCCIÓN**, contra `pg_proc`, nunca
> contra `list_migrations`. Migración `20260855_unconfirm_checkpoint.sql`: nueva RPC
> `unconfirm_checkpoint(uuid)`, simétrica a `confirm_checkpoint` (desmarca el hito N y los
> posteriores, donde confirmar auto-confirma 1..N), gate de participante comprobado
> PRIMERO, no mira el estado de la actividad a propósito. Y `confirm_checkpoint` cambia de
> ORDEN, no de efecto: su gate de participante pasa también a ir primero (issue #129, misma
> fuga de INFO que corrigió `20260831_club_activity_role_gate_first.sql` en otras cuatro
> RPC) y su código `'not found'` se normaliza a `'not_found'`; la cascada 1..N no varía. Sin
> columnas, tablas ni cambios de grants. Las dos con `search_path = public, pg_temp`, como
> manda la plantilla. Detalle en §6.
>
> **Delta del 2026-08-15 (tercer valor `anclado` del eje `placement`, §7.4): SOLO EN DEV.**
> Migración `20260815_saga_placement_anclado.sql` — `alter type public.saga_placement add
> value if not exists 'anclado'` (aditiva pura, sin tocar los CHECK). Aplicada y verificada
> en dev contra el objeto real (`pg_enum`/`pg_type`, no `list_migrations`):
> `enumlabel` devuelve `fijo`, `libre`, `anclado`, en ese orden. **Producción queda
> pendiente a propósito**: la aplicación está reservada al controlador de la rama en el
> momento del merge, no a esta tarea de cierre. Ver §7.4 para la semántica del valor nuevo y
> `decisiones.md` (2026-08-15).

### 8bis.7. Nivel social y mascota en perfil — S2 (2026-09-07)

**[Canónico · funciones y ACL verificadas contra dev y producción el 2026-09-07]**

Migración `20260907130854_pet_social_profile_and_level.sql`. No modifica tablas, columnas, RLS ni grants de tablas.

- `get_burrow_pets_with_level(p_limit integer default 60)` es wrapper invocador sobre `private.burrow_pets_with_level(uuid,integer)`, definidor: añade `pet_level` desde `pet_state.last_level` a la selección de S1. Hereda visibilidad, límite, total y orden diario; vuelve a ordenar tras el join. Solo authenticated. La función original permanece para clientes anteriores. Nivel y etapa son la última derivación guardada, no un recálculo ajeno.
- `get_profile_pet(p_user_id uuid)` es wrapper invocador sobre `private.profile_pet(uuid)`, definidor: devuelve cero o una fila con `pet_name`, `pet_class`, `pet_stage`. Usa `can_view_profile` y excluye bloqueos, sin recibir un espectador independiente. anon y authenticated tienen EXECUTE; anon recibe USAGE del esquema private para llamar al helper, sin grants adicionales de otras funciones o tablas.
- Las cuatro funciones fijan search_path vacío y revocan EXECUTE de PUBLIC. Perfil y madriguera leen con sesión sin caché compartida; OG usa anónimo con respuesta no-store.

S1 aceptado por el usuario el 2026-09-07. La nueva exposición de nivel es una decisión de producto explícita; no permite humor, XP, atributos ni actividad.

Verificación de producción S2 (autorización explícita 2026-09-07): las seis funciones sociales, incluidas las dos originales de S1, coinciden con dev por hash de pg_get_functiondef normalizado sin CR. Se comprobaron SECURITY DEFINER/INVOKER, search_path vacío y EXECUTE anon/authenticated. El conector de lectura no tiene EXECUTE sobre la nueva RPC de madriguera; la consulta funcional por ese conector fue rechazada, conforme a sus permisos. pet_state conserva RLS y sus tres políticas. No se sembraron cuentas ni se modificaron datos de usuarios en producción.

### 8bis.8. Madriguera del club — `get_club_burrow_pets` (#1129, #1130–#1132)

**[Canónico · definición, ACL y comportamiento REST verificados en biblioshare-dev el 2026-09-07; no aplicado en producción]**

Migración `20260907150832_club_burrow.sql`. Wrapper público `get_club_burrow_pets(p_club_id uuid)` invocador sobre `private.club_burrow_pets(uuid)`, definidor. Ambos fijan `search_path = ''`; anónimo sin EXECUTE y authenticated con EXECUTE. El helper toma `auth.uid()` y exige membresía activa del observador; ausencia de sesión, club inexistente o falta de membresía producen el mismo error `42501 / club_burrow_unavailable`.

Devuelve solo miembros activos con mascota visibles por `can_view_profile`, sin bloqueo bidireccional. No exige seguimiento de miembros públicos; los privados conservan el seguimiento aceptado. Los roles de club no amplían acceso. Incluye propia, siempre primero, y hasta sesenta vecinas. `total` cuenta todas las vecinas visibles antes del límite, excluyendo propia y ocultas; sin mascotas devuelve conjunto vacío. Mezcla diaria por hash de observador, club, día UTC y dueño, con UUID como desempate.

Columnas exactas: `user_id`, `username`, `display_name`, `avatar_url`, `pet_name`, `pet_class`, `pet_stage`, `pet_level`, `total`. Etapa y nivel son la última derivación guardada, sin recalcular estados ajenos. Sin nuevas tablas, columnas ni cambios en políticas/grants de `pet_state` o `club_members`. No se requiere el chequeo de grants por columna nueva porque no se añade ninguna.

Lectura de aplicación con sesión, sin caché compartida, bajo Suspense propio. Reintentar refresca la ruta; acciones de membresía ya revalidan clubes y las de seguimiento, bloqueo y privacidad revalidan ambas madrigueras. Una pantalla abierta puede conservar lo cargado hasta actualizarse: sin tiempo real.

Pruebas: `e2e/club-madriguera.spec.ts` con cuentas sintéticas y limpieza, y decodificación de apariencia compartida con S1. Evidencia en `docs/testing/2026-09-07-s3-madriguera.md`. La verificación en desarrollo no es aceptación visual del usuario ni publicación.


## Inicio comunitario · verificado en desarrollo y producción el 14/12/2026

Migración `20261214120000_home_community.sql`. Ambas tablas tienen RLS, sin permisos para anónimos. Los identificadores de perfil apuntan a `profiles.user_id` con borrado en cascada. El par `item_type, item_id` se valida contra el catálogo al escribir.

- `home_letters` guarda una carta por remitente, destinatario y obra. Incluye `id` UUID, `created_at`, `body` de 1 a 500 caracteres tras recortar y los indicadores `opened` y `thanked`. El remitente es `auth.uid()`. El rol autenticado puede insertar únicamente `recipient_id, item_type, item_id, body` y el destinatario debe seguir al remitente con relación aceptada. Solo los dos participantes pueden leer la carta y solo el destinatario puede actualizar los indicadores. Los bloqueos impiden enviar, leer y actualizar. Ambos pueden borrar la fila para los dos.
- `home_choices` tiene clave primaria `(user_id, day, kind)`. La fecha civil es la de Madrid. Se permite insertar y actualizar `day, kind, item_type, item_id, body`. El dueño se deriva de la sesión y solo puede modificar o borrar su elección del día. Una respuesta (`answer`) admite hasta 240 caracteres y un voto (`duel`) requiere texto vacío. Pueden leer el autor y sus seguidores aceptados sin bloqueo. La restricción a las dos películas del día se comprueba en la acción de servidor.

En desarrollo se verificaron los permisos por columna y las políticas con operaciones en transacción revertida. En producción se aplicó la misma migración y se verificaron RLS, las seis políticas, los permisos por columna y la ausencia de acceso anónimo.
