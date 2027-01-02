# Decisiones vigentes — Biblioshare

> **[Canónico · consolidado el 2026-08-19 · append-only a partir de aquí]**
> El log histórico completo — cada entrada fechada con su porqué extenso, las cadenas de reemplazo y las
> decisiones derogadas — está congelado en `docs/superpowers/decisiones-historicas-2026-08.md`. Este doc
> contiene solo las decisiones VIGENTES que condicionan el desarrollo; las nuevas se siguen añadiendo
> **al final, con fecha**, sin reescribir las anteriores.

## Modelo de datos y catálogo

- **Catálogo compartido, progreso privado** (2026-07-07). Los metadatos son de todos; el estado y el
  progreso, de cada usuario. Evita duplicar catálogo.
- **Metadata por tipo + columna vertebral polimórfica** (2026-07-07). `books`/`movies`/`series` separadas;
  progreso unificado con `position` jsonb: añadir un tipo no obliga a replicar tabla + RLS + query + UI.
- **Tres capas Obra → Ejemplar (edición) → Pase** (8-C; §7.37, 2026-07-14). El pase (`passes`) es el único
  dueño de nota y reseña y fija su edición (`book_editions`/`movie_versions`); `library_entries` queda
  CONGELADA (`rating`/`.notes` huérfanas); la comunidad agrega desde el último pase cerrado no abandonado.
- **Relecturas = pases** (2026-07-07). Un re-visionado crea otro pase; `finished_on` nullable = pase abierto.
- **`paused` será estado explícito del enum, no inferido** (8-A, pendiente): nada de heurísticas de
  inactividad; el sistema sugiere, el usuario decide.
- **Relaciones entre tipos distintos → tabla genérica futura** (8-B): `item_a`/`item_b`/`relation_type`
  (enum abierto), curación manual con cola. La *misma saga* NO va ahí: vive en `sagas`/`saga_items`.
- **`people`/`credits` polimórficos + tabla `sagas` dedicada** (2026-07-09), con enriquecimiento perezoso
  cache-as-you-go.
- **Normalización de géneros: enfoque A** (2026-07-30). Vocabulario canónico en código (`genre-vocab.ts`);
  se guarda la label, no el slug; TMDB mapea por id. Navegación `/genero/[slug]` con índice GIN.
- **La identidad de un autor es su clave de Open Library, no su nombre** (2026-08-13). La clave sale de la
  obra; grafías no latinas a `aliases`; sin obra resoluble no se escribe crédito.
- **Prohibido borrar obra con pases y reapuntar comentarios** (triggers, 2026-08-04): `passes` es
  polimórfico sin FK y cascadear destruiría datos de usuario; el target de un comentario solo se copia al
  INSERT y no hay sync en UPDATE.
- **`posts` = capa social canónica, tabla FINA 1:1 con su `interaction_target`** (2026-08-09), e
  **`interaction_targets` como registro canónico de toda interacción** (2026-08-02): FK reales con cascade,
  `href`/audiencia/capacidades resueltos una vez. `diary_entry` y `pass` siguen siendo targets DISTINTOS.

## Roles, RLS y seguridad

- **RBAC en capa de app + `role` blindado en BD** (8-H). RLS permisiva en catálogo compartido; gateo de
  colaborador en server actions + UI; `profiles.role` con trigger anti-escalada y RLS de admin.
- **Perfiles públicos por defecto y legibles por anónimos** (2026-07-07); el privado es un stub de
  identidad con «Solicitar seguir», no un 404 (2026-07-11).
- **`can_view_profile` (SECURITY DEFINER) es el eje único de visibilidad** (2026-07-11): «público, propio o
  seguidor aceptado», encapsulado una vez; `can_view_target` delega en él.
- **Transiciones de rol de club SOLO por RPC SECURITY DEFINER** (2026-07-12), nunca `UPDATE`s de cliente.
- **El gate de rol/permiso va PRIMERO en toda RPC SECURITY DEFINER** (2026-08-06, #129/#278): comprobar
  existencia antes del permiso es un oráculo sobre lo que la RLS de SELECT protege → `forbidden` genérico.
- **Bloqueos bidireccionales; writer de notificaciones con `service_role`; reportes con snapshot**
  (2026-07-30). Bloquear borra follows/avisos y desbloquear no restaura; el cliente no inserta
  notificaciones; `content_reports` deriva snapshot en servidor y sobrevive al borrado del target.
- **Portadas oficiales por allowlist de hosts** (2026-08-02): `https:` + host ∈ {image.tmdb.org,
  covers.openlibrary.org} ANTES de tocar BD — la URL llega del cliente y es manipulable.
- **Errores de dominio como resultado `{ok:false, reason}`, nunca throw** (2026-08-03): Next redacta los
  mensajes de `Error` de server actions en producción.
- **Fijar comentarios = solo el dueño del target, vía RPC `pin_comment`** (2026-08-07); moderar (borrar)
  sigue siendo de admin/moderador.
- **Menciones `@usuario`: texto crudo sin tabla sidecar, gate de entregabilidad en capa de app**
  (2026-07-30). Editar no re-notifica — salvo menciones NUEVAS, por diff (2026-08-14, #317).

## Caché y reactividad

- **Regla #437: solo se cachea lo idéntico para TODO el mundo** (2026-08-05). Un `use cache` sobre RLS es
  fuga entre cuentas, invisible en dev. Cliente SIN sesión (`createPublicClient`) + args escalares.
  Aplicación canónica: `getRatingSummary` — media de perfiles públicos, sin el voto del que mira.
- **Cache Components activado** (2026-08-05) — condiciona todo build: valores inestables rompen el
  prerender, `instant=false` en rutas, y `cookies()`/`headers()` bajo `use cache` pasa `next build` y
  revienta en `next start` → e2e contra build de producción.
- **Toda server action nombra explícitamente en `revalidatePath` la ruta que el usuario tiene delante**
  (2026-07-29): lo global solo cubre el refresco diferido al re-navegar.
- **La sesión y el perfil propio se leen UNA vez por petición** (patrón DAL, 2026-07-29/2026-08-05):
  `getCurrentUser`/`getOwnProfile` con `cache()` por `userId` — memoizar por el cliente no deduplica.
- **Todo fallback de `<Suspense>` por encima de contenido reserva su alto** (2026-07-29): `fallback={null}`
  prohibido ahí (CLS 0,47 medido); el skeleton copia la ESTRUCTURA real.
- **Fichas de catálogo: 404 blando (200 + `not-found`) a cambio de shell estático** (2026-08-05). Trampa
  #514: toda ruta gateada por sesión/BD da 200 bajo PPR — verificar por CONTENIDO, no por status.

## Sagas

- **El progreso es PERTENENCIA, no orden; `placement` y `optional` son ejes ortogonales** (2026-07-25, la
  más citada). Denominador = obras no `optional` del subárbol (`progress.ts`); `main-order.ts` solo ordena.
- **El mapa es una VISTA derivada de la curación, nunca tabla editable** (2026-07-27): una segunda fuente
  de verdad es deriva futura por construcción.
- **Ventanas: máximo UNA por entrada y DOS anclas (`after`/`before`); la ventana pertenece a la OBRA** y
  vive bajo la saga dueña de la membresía, con baja explícita por sujetos (2026-07-27/28).
- **«Antes de» manda** al colocar un sujeto libre (regla única, `place-by-window.ts`, 2026-07-28); **un
  ancla rota se olvida**, no se conserva marcada (2026-07-27, decisión de producto).
- **La curación manual gana sobre el sync de TMDB** (2026-07-26): `sync_tmdb_saga_items` hace `DO NOTHING`
  sobre filas existentes.
- **La hidratación TMDB de `saga_items` va por RPC SECURITY DEFINER acotada** (#169, 2026-07-22); el
  INSERT directo queda cerrado a collaborator+, sin usar `service_role` para lo que dispara un lector.
- **Los itinerarios `lectura`/`publicacion` se SINTETIZAN en código; slugs reservados por CHECK**
  (2026-07-22). `renameRoute` nunca toca el slug (URLs y adopciones viven por slug).
- **Los metadatos de un tándem viven por HUECO** (`saga_tandems`, PK `(saga_id, position)`, 2026-07-28);
  la pertenencia es el empate de `position`, única fuente de verdad.
- **El rol narrativo vive en `saga_items.role`** (2026-07-23): puramente semántico, no toca el denominador;
  vocabulario en UNA lista (`roles.ts`) atada por test al enum.
- **`assignItemToSaga` no escribe `position`** (#188, 2026-07-26): el hueco es competencia exclusiva del
  editor de secuencia — se eliminó el segundo escritor.
- **Tercer valor `anclado` en `saga_placement`** (2026-08-15): colocación relativa OBLIGATORIA (exige
  ventana), distinta de `libre`; comparten `esColocable`. Migración en dev; **prod pendiente**.
- **Una columna nueva de una tabla que ya viaja en un payload `jsonb` nunca justifica un argumento nuevo
  del RPC** (2026-07-28, `motivo` en `p_windows`): evita el baile de sobrecargas.

## Clubes y actividades

- **Motor genérico de actividades (SD-8)** (2026-07-13): un tipo nuevo = valor de `activity_kind` +
  `config` jsonb; transiciones por RPC SECURITY DEFINER sin policy UPDATE; opiniones solo-participantes
  a nivel de RLS.
- **`club_rounds` es tabla propia — excepción REGISTRADA a SD-8** (2026-08-03): una ronda no se propone,
  no tiene ciclo de vida ni opt-in y es recurrente (52/año) — como `kind` inundaría lista y calendario.
- **Semana y turno se calculan en SQL, en `Europe/Madrid`; el cliente nunca envía el periodo** (2026-08-03).
- **Eventos: discriminador `event_type` + `config` jsonb opaco por subtipo** (2026-08-09) — ni columnas por
  campo (#375: un grant olvidado rompe la escritura entera) ni tablas satélite. «Todo el día» vive en
  `config.allDay`, no se deriva de medianoche.
- **«En curso»/«finalizado» se DERIVAN del reloj, no se guardan** (2026-08-04): solo se persiste lo
  declarado (`programado|cancelado|pospuesto`); `deriveEventState` se calcula una vez en servidor.
- **Recordatorios: campo en la fila de seguimiento recalculado por triggers; el barrido reclama atómico**
  (`update … returning skip locked`) con compensación (2026-08-04). Se apagan cuando el evento EMPIEZA.
- **Encuentro conserva hora OPCIONAL con default 19:00 `Europe/Madrid`** (2026-08-09, decisión del dueño).
  OJO: el delta de cabecera de `data-model.md` decía lo contrario y estaba MAL — manda esta entrada.
- **El creador que no modera pierde el control de la cabecera al activarse la actividad** (2026-08-12);
  mientras es `proposed` sigue siendo suya: lo activo es un compromiso del club y lo arbitra la moderación.
- **`activity_share` guarda referencia VIVA (`{sourceTable, rowId}`), no snapshot** (2026-07-13), con
  degradación elegante. Compartir a un club anula la privacidad de perfil para los compañeros de ESE club.
- **Los hitos de lectura conjunta son AUTODECLARADOS** (2026-08-05): sin comparación de páginas (cada
  edición pagina distinto); la página es pista opcional. Desmarcar el N arrastra N..último: el progreso es
  siempre un tramo continuo (2026-08-13).

## Social y notificaciones

- **El feed de Inicio lee `posts`, ordena por fecha de PUBLICACIÓN (`posts.created_at`) y el cursor es un
  keyset trivial `(created_at, id)`** (2026-08-09). Deroga TODA la maquinaria de orden multi-fuente
  anterior. Cada post es una tarjeta; añadir a biblioteca no publica (el import no inunda); la visibilidad
  de un post es la del perfil.
- **Los avisos de seguidores nacen de `createPost`** (§5.3, 2026-08-13): el aviso nace CON el post, lleva
  su `interaction_target` sin fallback a la ficha; se acepta no avisar de lo no publicado.
- **`notifications` es la fuente de verdad in-app** (2026-07-11); el push es transporte secundario
  best-effort sobre esa tabla (dispatcher unificado, `push_devices`, opt-out, 2026-08-05). `actor_id` es
  nullable: un aviso del sistema no tiene actor (2026-08-04).
- **`notifyMany` es idempotente con `dedupe_key`** (`${clave}:${userId}`, upsert `ignoreDuplicates`,
  2026-08-06): un fan-out repetido no reinserta ni re-empuja.
- **Los hitos se publican en la server action de la FICHA, nunca dentro de `applyTransition`** (2026-08-09):
  la transición corre también en import/quick-add. Idempotencia por índice único
  `posts(source_kind, source_id, kind)`; preferencias opt-out en `post_preferences`.
- **La nota privada nunca sale** (2026-07-21/30): `progress_sessions.note` no se sirve; solo viaja la fila
  de `notes` con `is_public = true`. El test mira el HTML con payload RSC, no lo pintado.
- **Reacciones multi-emoji app-wide** (2026-08-07): `ReactionBar` en todo target reaccionable, agregación
  por `kind` — nunca dos sistemas de reacción en el mismo hilo.

## Nativo (Capacitor/Android)

- **Capacitor como wrapper** (8-F, 2026-07-08): shell delgado con `server.url`; se abandonó PWA-only
  porque Web Push no cubre iOS+UE (DMA).
- **Arquitectura híbrida** (2026-08-06): lo que corre con la app cerrada habla con Supabase DIRECTAMENTE
  desde nativo; la lógica compartida vive en Postgres (RPC + RLS), nunca duplicada en Kotlin. Sesión
  nativa independiente por magic-link (compartir el refresh token del WebView revoca la familia entera).
- **Widgets por PULL: RPC `get_widget_snapshot` + WorkManager periódico** (2026-08-06) — deroga el empuje
  desde el WebView, cuyo andamiaje se borró. El «hoy» del widget es `Europe/Madrid`.
- **El repintado del widget en background va por `compose()` + `updateAppWidget` directo** (2026-08-06):
  `update()/updateAll()` de Glance encolan workers que One UI difiere con la app cerrada.
- **La sesión de lectura nativa usa un foreground service `specialUse`** (2026-08-08); «Terminar» reusa el
  handoff `/sesion/:passId` → `addSession`, nunca una escritura nativa que duplique medio backend.
- **El gesto «atrás» es un callback nativo mínimo en `MainActivity`** (`webView.canGoBack()`, 2026-08-09),
  sin `@capacitor/app`: el historial del WebView ya incluye las entradas de `pushState`.
- **La keystore de release vive FUERA del repo** (2026-07-29); sin `keystore.properties` el build DEGRADA
  a APK sin firmar en vez de romper.

## UI estructural

- **`layout.ts`: cuatro anchos + UN raíl (340 px); el ancho y la escalera de columnas se deciden SIEMPRE
  juntos** (2026-08-03) — las breakpoints miran el viewport, no el contenedor. Las tres subpestañas de Mi
  Biblioteca comparten `SHELL_GRID` (2026-08-14).
- **Un solo DOM responsive** (2026-07-21): nunca duplicar controles por breakpoint (rompe locators e2e);
  `ActivityLayout` de tres ranuras — orden del DOM = orden móvil, un grid recoloca en `lg`.
- **Todo `<dialog>` condiciona su `display` de autor a `[open]`** (2026-07-22). `<dialog>` nativo +
  `showModal()` es el patrón de capas del repo (Escape, foco e `inert` gratis).
- **El modal de registrar sesión va por ruta interceptada `@modal`** (2026-07-20) con salida
  `replace(exitHref)` gobernada por pathname, sin depender del historial (2026-08-05). Patrón a reutilizar
  en cualquier hoja con varios puntos de entrada.
- **Consistencia visual por capas CSS** (2026-08-04): titulares serif en `@layer base`, foco global
  `:focus-visible` sin capa (gana a los `outline-none`), radios de Tailwind reapuntados a la escala Paper
  en `@theme` en vez de tocar 270 llamadas.
- **La paleta de tipos NO se repinta pese a fallar daltonismo** (2026-08-04): son identidad; lo que se
  garantiza es que el color nunca sea el único canal (glifos de forma, desglose en tabla).
- **RatingDots se tiñe con el color del TIPO de obra** (2026-08-09, deroga el «oro fijo»); `formatDots` es
  el único módulo que convierte 1–10 → 5 estrellas (medios puntos).
- **Los tokens de evento llevan test de contraste** (2026-08-11): dos umbrales (3:1 gráfico, 4.5:1 texto
  sobre tinte) sobre los TRES bloques de tema; exclusiones con nombre e issue, nunca en silencio.
- **`null` = sin datos ≠ `0` = cero medido en todos los paneles** (2026-08-04): un mes futuro es `null`,
  no entra en totales ni medias; «vacío» se DERIVA, nunca se declara.
- **La HOME se compone en TRES áreas responsive** (personal · feed · stats) con `grid-template-areas`
  (2026-08-10); `/post/[id]` sigue el patrón (OBRA · CONVERSACIÓN · SOCIAL).
- **i18n desde el inicio** (2026-07-07); **los mensajes de cliente viajan POR RUTA con `<RouteMessages>`**
  (#444, 2026-08-05): los providers anidados REEMPLAZAN, no mergean — cada ruta declara BASE + los suyos,
  y el subconjunto se MIDE con script.
- **Reglas de tiempo** (2026-08-06): el «hoy» pintado es el del SERVIDOR (viaja como prop); fechas
  relativas con `<TimeAgo>` autorefrescante anclando date-only a medianoche LOCAL; `session_date` rechaza
  el futuro.
- **Imágenes: loader custom `cdn-loader.ts`** (2026-07-22) — pide el tamaño al CDN de origen y SOLO baja,
  nunca sube; sin optimizador de Vercel (cuota Hobby agotada).

## Datos y despliegue

- **Dev primero, prod después; verificar contra los objetos reales (`pg_proc`/`pg_class`), nunca contra
  `list_migrations`** (desde 2026-07-21). Los cuerpos se comparan NORMALIZADOS (sin comentarios, espacios
  colapsados).
- **Migración antes del merge, `drop` el último, despliegue en medio — SALVO backfills que PROMUEVEN datos
  que el código viejo lee: ahí el código va ANTES** (2026-08-09). «Migración primero» solo vale para
  adiciones inertes.
- **Un e2e que escribe siembra y limpia su precondición por REST, antes y después** (2026-07-29); de un
  dato externo se comprueba la FORMA, nunca el valor.
- **Los seeds SQL son idempotentes por CLAVE NATURAL, no por id** (2026-08-06): las filas ya sembradas en
  otro entorno tienen otro id.
- **Backfills: AÑADIR es seguro, QUITAR exige certeza** (2026-08-13): borrar solo con conjunto no vacío +
  resolución completa (un timeout no es un descarte) + dato verificado; el dry-run previsualiza las altas.
- **`pg_temp` en el `search_path` de todo SECURITY DEFINER, por BARRIDO auto-verificado sobre `pg_proc`**
  (#130, 2026-07-29), nunca lista a mano. OJO: el barrido quedó desatendido — la auditoría 2026-08
  encontró 15 funciones nuevas sin él.
- **El planificador es `pg_cron` + `pg_net` → ruta de la app con secreto** (2026-08-04): minutos de
  granularidad en plan gratuito, reutiliza las notificaciones; Vercel Cron (Hobby: 1/día) descartado.
- **`planned_on`/`started_on` son hitos forward-only; NO hay tabla `pass_events`** (2026-08-03, YAGNI —
  tampoco reconstruiría el pasado). El historial importado nace con esos hitos a NULL.
- **Importar queda en dos fuentes CSV (Goodreads, Letterboxd)** (2026-07-20). El matcher compara los tres
  títulos (es/original/inglés) y **los empates los rompe el usuario** (`ambiguous` con candidatos), nunca
  el primer candidato a ciegas (2026-08-03).

## Producto

- **Onboarding en 3 pasos** (intereses → títulos/importar → gente) con gate `onboarded_at` (2026-07-20):
  «tiene perfil» ≠ «está onboardeado»; los intereses se persisten Y se consumen.
- **Offline = caché de solo lectura**, no offline-first (2026-07-07).
- **Películas: Pendiente/Vista manuales (2026-07-30) + `dropped`** (2026-08-14, sin reabrir «En curso»).
  **`in_progress` es estado de SISTEMA («Para ver») que escribe el sorteo** (2026-08-12); «Marcar Vista»
  encadena la hoja de puntuar en la ficha.
- **El motivo de abandono es siempre privado** (2026-08-14): enmascarado DENTRO de la vista
  (`case when user_id = auth.uid()`), sin grant — la RLS de `passes` es visibilidad de perfil, no de dueño.
- **Spoiler-safe será una utilidad compartida, no cuatro implementaciones** (8-E, pendiente): la primera
  feature que lo necesite lo construye genérico; primer consumidor previsto, el chat por checkpoint.
- **Las vistas de identidad son legibles por anónimos = modelo Instagram** (2026-07-11): perfil privado
  como stub con «Solicitar seguir». Decisión de producto **a reconfirmar** (auditoría 2026-08, S2-18).

---

## 2026-08-19 — Consolidación documental (auditoría 2026-08)

Se decide mantener la estructura documental existente en español (README como índice
de gobernanza) en lugar de la propuesta genérica PROJECT/ARCHITECTURE/…: renombrar
rompía decenas de referencias cruzadas sin ganar nada. Nuevos canónicos: docs/PROYECTO.md
(qué existe), docs/SEGURIDAD.md (modelo de permisos y excepciones), docs/UI-GUIA.md
(patrones de UI derivados de las fases 3-4 de la auditoría). decisiones.md se consolida
a decisiones vigentes (este fichero); el log completo queda congelado en
docs/superpowers/decisiones-historicas-2026-08.md. backlog.md pasa a contener solo
trabajo pendiente: el backlog operativo son las issues (regla de AGENTS.md).

---

## 2026-08-19 — Cierre de los P0 de seguridad: dos correcciones al diagnóstico de la auditoría

Al cerrar los P0 #689/#690 (auditoría 2026-08) se descubrió que **los dos fixes que
proponían los issues eran erróneos para este esquema**. Se registran aquí porque el
diagnóstico equivocado sobrevive en el repo y manda al siguiente en dirección contraria.

**1. `pass_reviews` NO lleva `security_invoker`, y no es un descuido.** El issue #690 pedía
`alter view ... set (security_invoker = true)`. Rompe la app: `passes` no concede `SELECT`
sobre `review`/`dropped_reason`/`dropped_reason_note` a NADIE, y la vista existe justo para
ser la única lectura enmascarada de esas columnas. Con `security_invoker` la vista lee con
los privilegios del que consulta y da «permission denied for table passes» (comprobado en
dev). Hacerla funcionar exigiría conceder `SELECT` sobre `review`, o sea exponer por REST lo
que la vista oculta. **La barrera correcta es que la vista sea de SOLO LECTURA**: lo que
abría el P0 no era la semántica de definer sino los grants de escritura que Supabase concede
por defecto a toda relación nueva (#691). Queda como excepción con nombre en `SEGURIDAD.md`
y como superficie 7 de `DRIFT-CHECK.md`, porque cada `drop view`+`create view` los restaura.

**2. En `profiles` el segundo cinturón es un TRIGGER, no un grant por columna.** El issue
#689 pedía `revoke insert (role) on public.profiles from authenticated`. Sobre esta tabla es
un no-op silencioso: `profiles` tiene grants de TABLA, y en PostgreSQL revocar un privilegio
de columna no revoca el de tabla que lo cubre. Convertirla a grants finos es justo la maniobra
que ya tumbó producción dos veces (regla #375). Se añade en su lugar
`enforce_role_insert_user_only` (BEFORE INSERT), hermano del `enforce_role_change_admin_only`
que ya existía para UPDATE: cubre todo camino de escritura, no depende de la policy y no
puede romper la escritura de otras columnas.

**Regla operativa que deja esto:** una migración aplicada a las bases sin fichero en el repo
es deuda que se cobra sola. Las dos que cerraban estos P0 (`20260861`, `20260862`) llevaban
cinco días vivas en dev y prod sin fichero; sin la auditoría, la primera recreación de la
vista habría reabierto el P0 sin que nada chillara.

---

## 2026-08-18/19 — Catálogo server-authoritative (#674): shell por RPC, hidratación fill-only y flag `app.hydrating`

Cierra el envenenamiento del catálogo global: `authenticated` podía insertar `movies`/`series`/
`books` directo con cualquier `title`/`synopsis`/`director` — dato COMPARTIDO, visible por
cualquier usuario y por anónimos en obras públicas. El modelo pasa a dos pasos: **alta**
(`register_catalog_item`/`register_catalog_items_bulk`, `SECURITY DEFINER`, shell con SOLO el
id externo) e **hidratación** (`hydrate_movie`/`hydrate_series`/`hydrate_screens_bulk`,
hermanas de `hydrate_book`, disparadas en `after()` al abrir la ficha, re-obteniendo los
canónicos del proveedor por id), con el INSERT directo revocado al final. Detalle de esquema
en `data-model.md` §2.1.

Siete desviaciones/hallazgos frente al spec original, verificadas contra la base real y no
contra el spec en abstracto:

1. **`title` pasa a NULLABLE** en las tres tablas. El spec decía "canónicos NULL" pero `title`
   era `NOT NULL`: una shell vacía lo habría violado.
2. **Sin `created_by`.** El spec lo pedía en la shell; esa columna no existe en
   `movies`/`series`/`books` y no aporta a cerrar #674 — la garantía es que la shell tiene el
   id externo correcto, no quién la creó. Si hiciera falta auditoría, es otra feature.
3. **Revocar el INSERT es `drop policy` + `revoke insert` de tabla**, no un ajuste de grants
   por columna: el INSERT no colgaba de grants finos (a diferencia del UPDATE, superficie 6 de
   DRIFT-CHECK), solo de las tres policies `with check(true)` y del privilegio de tabla.
4. **Fetchers de hidratación dedicados** (`getMovieForHydration`/`getSeriesForHydration`) en
   vez de reutilizar `getMovieAsSearchResult`, que no trae `director`/`duration_minutes` y no
   tenía equivalente para series. Una sola llamada con `append_to_response=credits`.
5. **La más importante: hidratación FILL-ONLY pura, NO "autoritativa-si-no-hidratada"** (§3c
   del spec). Con alta = shell vacía por RPC + INSERT revocado, **nunca existe un valor
   envenenado que la primera hidratación tenga que pisar**, y el trigger de curación impediría
   de todos modos que una hidratación de rol `user` pisara un valor ya curado. La rama
   "autoritativa" habría sido código muerto que además abría una ventana rara.
6. **Bug preexistente destapado y arreglado ([#699](https://github.com/borjar20/Biblioshare/issues/699)):**
   `enforce_catalog_edit_collaborator_only` dispara también en `null → valor` y evalúa el rol
   de quien invoca — que en `hydrate_book` es el visitante. Consecuencia: **toda hidratación
   automática de libros llevaba bloqueada en producción para el rol `user`** (la mayoría) desde
   que existe `hydrate_book`, y no se detectó porque en dev se prueba con cuentas admin.
   Arreglo: flag transaction-scoped `app.hydrating` que solo activan las RPC definer.
7. **Efecto colateral de regenerar tipos desde dev, ajeno a #674**: los argumentos RPC de
   club-events perdieron `| null` en su firma generada (codegen over-strict sobre parámetros
   opcionales), parcheados con casts type-only sin tocar el runtime. Registrado como
   [#701](https://github.com/borjar20/Biblioshare/issues/701) para no perder por qué existen.

**Decisión de despliegue (2026-08-19), que es la parte que no se puede improvisar:** las
migraciones NO van todas juntas con el merge. `a`…`e` son aditivas y el código viejo funciona
con ellas, así que se aplican a prod ANTES; `f` —la revocación del INSERT— se aplica DESPUÉS
de que el deploy del código nuevo esté en verde. Al revés deja una ventana en la que
producción no puede dar de alta ninguna obra: el código desplegado inserta directo y el
privilegio ya no está. Es el mismo razonamiento que en `20260856`/`20260857` (avisos de
seguimiento, 2026-08-13) y en `20260858` (motivo de abandono): la migración va delante o
detrás del deploy según qué dirección se autocure, nunca "a la vez" por comodidad.

**Nota de integración:** la rama salió antes de que `main` absorbiera la auditoría 2026-08. Al
fusionar se aceptó el borrado de `recent-reviews.ts` y de `resolveWorks`/`getPerson` (código
muerto verificado por la auditoría, sin llamadores) que la rama solo tocaba para tolerar
`title` NULL.

## 2026-08-19 — Barrida de los P1 abiertos: cuatro decisiones que no son obvias

Cerrados en una pasada #691, #678, #676, #675, #654, #643, #609, #584, #582 y #514. La mayoría
son mecánicos; estas cuatro no, y por eso se registran.

1. **Cuando el hecho a validar vive FUERA de la base, la validación no puede vivir dentro
   (#675).** La tentación era añadir a `link_tmdb_saga_item` una comprobación de que la película
   pertenece a la colección. No se puede: esa pertenencia solo la conoce TMDB, y cualquier
   columna que la guardara la rellenaría el mismo camino fill-only llamable por el cliente que
   se quiere validar — el atacante se adelanta, escribe la pertenencia falsa y la comprobación
   le da la razón. La única salida es que la llamada la haga quien SÍ habló con TMDB: el
   servidor, con `service_role`. Se acepta a sabiendas que esto ensancha el uso de
   `service_role` más allá de lo que decía el comentario de `service-role.ts` («nada que un
   usuario autenticado pueda pedir directamente»): el criterio real no es *quién dispara* la
   operación, es *de dónde salen sus argumentos*.
2. **Contra un fan-out controlable por el usuario, la capa que importa es la del llamador
   (#676).** Se pusieron cuatro (revoke del grant, CHECK de rango, concurrencia acotada, techo
   de temporadas), pero la que de verdad cierra el agujero es la quinta: **dejar de creerse la
   columna compartida y preguntarle a TMDB cuántas temporadas hay**. Las otras acotan el daño;
   esta le quita al usuario el mando. El coste —una llamada más, cacheada 24 h, solo en la
   primera visita— es ruido frente a eso.
3. **`credits` se cascadea; `passes` se bloquea (#609).** Mismo problema (referencia polimórfica
   sin FK), decisión opuesta a propósito. El discriminante no es la tabla: es **si la fila
   contiene algo del usuario que no se pueda reconstruir**. Un pase guarda nota, reseña y
   fechas; un crédito es un hecho del proveedor que se rehidrata solo. Queda escrito porque las
   otras once tablas polimórficas (#708) hay que decidirlas una a una con este mismo criterio,
   y la tentación será copiar la última que se hizo.
4. **El 200 de PPR en `notFound()` NO se arregla: se documenta (#514).** Se midió contra un
   build de producción y el cuerpo servido es el del 404 (sin título del evento, sin heading,
   `<title>` genérico, con `noindex`): no hay fuga, la hipótesis P0 queda descartada. Y el
   status es **comportamiento documentado de Cache Components** — «the response has already
   begun streaming as a 200, and the status can't change once streaming has started […] run
   that check in `proxy` instead» (doc de `not-found` en `node_modules/next/dist/docs`).
   Llevarlo a `proxy` costaría un viaje a la base en CADA petición de la ruta para ganar un
   código de estado que ya está mitigado por el `noindex`. **No se hace.** De paso, dos
   diagnósticos de la issue quedan corregidos: `instant = false` nunca fue un opt-out de PPR
   (es validación de navegación), y `dynamic = 'force-dynamic'` tampoco lo sería («Not needed.
   All pages are dynamic by default»).

**Y una que se decidió NO hacer:** el `database.types.ts` de `main` ya está sincronizado con dev
(#654). Se comprobó regenerando desde dev y comparando byte a byte: idéntico, y `next build`
sale en verde. El drift que describía la issue lo cerró #674 al arreglar `core.ts` y
`event-follow-actions.ts`; el diagnóstico «hay que auditar el drift acumulado» ya no aplica.

---

## 2026-08-20 — Barrida de las acciones 3-5 del roadmap: seis decisiones que no son obvias

Ejecución de las acciones 3 (importador), 4 (serie) y 5 (triviales de móvil) del roadmap P1 de
`docs/audit/AUDIT-2026-08.md`, más el barrido de `pg_temp` de la acción 2.

1. **Un `completed` importado sin fecha se cierra con la fecha de IMPORTACIÓN, no se degrada a
   `planned` (#714).** Un CSV de Goodreads con *Exclusive Shelf = read* y *Date Read* vacía traía
   un pase cerrado sin `finished_on`, que la app entera —que define «pase abierto» como
   `finished_on IS NULL`— leía como lectura en curso. Había que elegir qué dato sacrificar: el
   estado que el usuario afirmó («lo leí») o el día exacto, que no consta en ninguna parte.
   **Manda el estado.** La fecha inventada NO entra en el diario como relectura: `diaryDates`
   sigue conteniendo solo fechas reales del CSV, y el relleno solo cierra el pase activo.

2. **El panel de comunidad de una serie mezcla las dos fuentes de reseña, y el discriminante deja
   de ser la presencia del prop (#713).** Antes elegía rama con `episodeReviews !== undefined`, y
   como la ficha pasaba siempre el array —aunque viniera vacío— la rama de reseñas de pase era
   código muerto: lo que el usuario escribía al cerrar el pase de una serie se guardaba y no
   aparecía nunca. Se normalizan ambas listas a la misma forma y se ordenan por fecha; el chip
   («S3E2 · título» vs. etiqueta de edición) es lo que las distingue a la vista. La lección que
   se queda: **usar `undefined` como discriminante de rama convierte cualquier `?? []` de más en
   una desaparición silenciosa de datos.**

3. **El progreso de serie en tarjetas cuenta `episode_watches`, no `position.episode` (#715).**
   La posición va numerada POR TEMPORADA y `totalEpisodes` es de la serie entera, así que T3E2 de
   una serie de 60 salía como «2/60». Se añade `watchedEpisodes` a `LibraryItem`, batched en una
   consulta por lote. **No se cambia `position` a numeración absoluta**, que era la solución
   aparentemente obvia: esa posición la escriben y leen el auto-cierre, el reanudar y las
   sesiones, y la numeración por temporada es la que enseña la pestaña de episodios.

4. **El auto-cierre exige delta positivo Y pase abierto (#716).** `reachedEnd` solo dice «el
   episodio más avanzado de este pase es el último del catálogo», y eso **sigue siendo cierto
   después de cerrar**: por eso desmarcar un episodio intermedio, o puntuar el final ya visto,
   volvía a disparar `completed` — incluso sobre un pase `dropped`, que resucitaba con
   `finished_on` = hoy. Dos guardas: `markEpisodeWatched` devuelve si creó fila (delta real), y
   el nuevo helper `isAutoCloseable` prohíbe cerrar lo que ya está `dropped` o `completed`. La
   segunda guarda se aplica también al auto-cierre de `addSession`, donde podía pisar un
   `dropped` elegido por el usuario en la misma hoja.

5. **Los controles del mapa de universo suben a la esquina superior derecha, no «por encima de la
   leyenda» (#722).** El informe proponía anclarlos sobre la leyenda; se descarta porque la
   altura de la leyenda depende del contenido del grafo y cualquier offset fijo vuelve a romperse
   con otro grafo. La esquina superior derecha está libre siempre y solo hay que bajar del
   header. De paso los botones pasan de 26px (default de React Flow) a 40px.

6. **El auto-zoom de iOS se arregla con una regla global de 16px, no componente a componente
   (#724).** El disparador es el valor calculado de `font-size`, no la clase: mientras el arreglo
   viva en `ui/input.tsx`, cualquier campo nuevo que nazca con `text-sm` vuelve a traer el bug. Se
   excluyen checkbox/radio/range (ahí la `font-size` no dispara zoom y sí altera el dibujo).
   `user-scalable=no` queda descartado: mata el zoom de accesibilidad para todos.

**Y tres que se decidieron NO hacer (todavía):**

- **El CHECK `finished_on >= started_on` no entra** con el de estado⟺fechas. Prod tiene **167 de
  407 pases (41 %)** con la fecha de inicio posterior a la de fin —`started_on` = el día de una
  importación, `finished_on` = la fecha real de lectura—, así que ponerlo exige reescribir datos
  reales del usuario. Medido y abierto como issue #729 con las dos salidas posibles.
- **El índice único «un pase por obra y día» (#720) se queda pendiente** de decidir si se borran
  los 12 pases duplicados de dev (ruido de una sesión de pruebas del 2026-07-15, cada uno con
  sesión y post colgando). El CHECK de #719 sí entra, porque sale en verde en las dos bases.
- **S2-05 (revoke de INSERT en `credits`/`people`/`series_episodes`) no es un revoke, es un
  rewire** (#725). Esas tres tablas las escribe hoy el **cliente de la petición**
  (`ensureSeriesEpisodes`, `enrich-item`, `find-or-create-person`), así que revocar sin mover
  antes las escrituras a RPC `SECURITY DEFINER` deja al usuario normal sin hidratar episodios ni
  reparto — el modo de fallo exacto de #699, invisible si se prueba con una cuenta admin.

**Corrección de diagnóstico (S2-19, #726):** las funciones `SECURITY DEFINER` que desvían de la
plantilla eran **11, no 15**. Las otras 4 llevan `search_path = ""`, que es MÁS estricto que
`public, pg_temp` (cualifican cada nombre a mano); pasarlas a la plantilla las empeoraría.

---

## 2026-08-20 (tarde) — Dos correcciones al cerrar la barrida

1. **Una variante arbitraria de Tailwind NO sirve para apuntar a una clase con guiones
   bajos.** `[&_.react-flow__controls-button]:h-10` compila a
   `.react-flow controls-button`: dentro de un valor arbitrario, Tailwind traduce cada `_`
   a un ESPACIO (es su forma de escribir combinadores). La regla se emite y no pinta nada,
   así que el arreglo de tamaño de #722 estuvo un rato dado por hecho **estando roto** —
   la parte de posición sí funcionaba porque va en un `style` inline. Se lleva a
   `globals.css` como CSS plano en vez de escapar los guiones (`\_\_`): la trampa está en
   la sintaxis de Tailwind, no en el CSS. **No se ve leyendo el código, solo el CSS
   servido**; salió comprobando el bundle de producción tras el deploy.

2. **Verificar un despliegue mirando el estado de GitHub no basta.** El check de Vercel
   dio «success» un minuto después del merge y el alias seguía sirviendo un bundle sin una
   de las reglas nuevas (y con `x-vercel-cache: HIT` de por medio). La comprobación que sí
   vale es buscar en el CSS/HTML servido un marcador que **solo exista en el cambio nuevo**
   — aquí, el selector de los controles del mapa y la regla de 16px de #724.

---

## 2026-08-20 (noche) — Alta de libros: el P0 y lo que había debajo (#730, #682, #735)

1. **El índice único de `openlibrary_work_key` va SIN predicado.** El que había era parcial
   (`where openlibrary_work_key is not null`) y encima no era único. Con un único *parcial*,
   cada `on conflict (openlibrary_work_key)` tendría que repetir el `where` para que Postgres
   infiera el árbitro, y ese detalle se olvida la próxima vez. En un índice único los NULL no
   chocan entre sí, así que los libros de alta manual (sin work key) siguen pudiendo ser
   muchos: el parcial no compraba nada que el único no dé.

2. **La fusión de duplicados va DENTRO de la migración, y es cobarde a propósito.** Repunta y
   borra solo lo que puede hacer sin destruir datos de nadie; si mover las filas del perdedor
   al ganador chocara con un único de una tabla de usuario (dos pases activos, la misma obra
   dos veces en una colección), **aborta con el detalle** en vez de decidir qué fila de un
   usuario sobrevive. Gana la fila con más rastro de usuario, no la más completa: en prod la
   ganadora era además la más rica, pero el criterio se escribió al revés a propósito y se
   probó en dev con un duplicado sembrado en el que la fila con el pase era la más pobre y la
   más vieja. Un dato de catálogo se vuelve a bajar de OpenLibrary; un pase, no.

3. **El arreglo de «Sin título» va en la MISMA PR que el P0, y no en una aparte.** La regla del
   repo dice no encadenar a la PR en curso un fallo descubierto de refilón, y aquí se hace la
   excepción **explícita**: no son dos diagnósticos, son las dos mitades de «dar de alta un
   libro nuevo desde /buscar». Arreglar solo el 42P10 habría entregado la función visiblemente
   rota — libros que se crean y se quedan en «Sin título» para siempre, porque `hydrated_at` ya
   está puesto y nadie reintenta. Se abre igualmente su issue (#735) para que quede el registro.

4. **El segundo defecto no era visible mientras existiera el primero.** Un fallo que aborta
   antes tapa a los que vienen después: mientras el alta reventaba con 42P10, no había libro
   nuevo que mirar. Por eso el e2e nuevo cubre el camino entero (alta **y** ficha con datos
   reales), no solo que el `insert` no lance.

5. **Un e2e que abre una ficha ya existente no prueba el alta.** El test nuevo **borra la fila
   y vuelve a abrirla**: que salga un id DISTINTO es la única evidencia de que el `insert` se
   ejecutó. Sin ese borrado pasaría en verde desde la segunda corrida sin tocar la rama rota —
   que es justo por qué el spec de #674, que sí existía, no pilló nada: probaba películas, y el
   defecto vivía en el único tipo sin cobertura.

6. **`create or replace` con una firma distinta NO reemplaza: crea una sobrecarga.** Al ampliar
   `hydrate_book` hay un `drop function` explícito antes. Con las dos versiones vivas, PostgREST
   no sabría a cuál llamar.

---

## 2026-08-20 (noche) — Grants residuales y fechas invertidas (#727, #729)

1. **Se revoca TRUNCATE/TRIGGER/REFERENCES en bloque; DELETE no.** TRUNCATE es la única de las
   cuatro que **no pasa por la RLS**: por cualquier camino que ejecute SQL con `anon` o
   `authenticated`, vacía la tabla entera sin que ninguna policy diga nada. TRIGGER y REFERENCES
   se van con ella porque el cliente no hace DDL. **DELETE se queda**: en muchas tablas borrar
   por RLS es el camino legítimo (contenido propio del usuario) y un `revoke` de golpe rompería
   justo eso — ahí el cinturón es la policy, no el grant.

2. **Se mide y NO se arregla que `anon` conserve INSERT en 45 tablas y UPDATE en 43.** Es el
   mismo residuo de default privileges, pero lo contiene la RLS (anon no tiene policies de
   escritura) y tocarlo en bloque es de otro tamaño. Queda anotado en `data-model.md` §8 y vive
   en #710. Escribirlo importa: sin la medida, el `revoke` de arriba se lee como «los grants de
   anon ya están limpios», y no lo están.

3. **Las 167 fechas invertidas de prod se resuelven poniendo `started_on` a NULL, y eso no
   destruye nada — está medido, no supuesto.** Los 167 pases tenían `started_on` **exactamente
   igual** a `created_at::date` (167 de 167). O sea que la fecha no decía «cuándo empezó a
   leer», decía «cuándo se dio de alta la obra», y eso sigue estando en `created_at`. Se
   descartó la alternativa (`started_on = finished_on`, «lectura de un día») porque inventa una
   duración que nadie ha afirmado.

4. **La app NO rechaza cerrar con una fecha anterior al inicio: pone `started_on` a NULL.**
   Cerrar hoy una obra leída hace años es el camino normal, no un error del usuario — y
   `started_on` no lo escribe nadie a mano, lo pone la máquina. Devolverle un error al usuario
   por un dato que él no ha tocado sería culparle de lo nuestro.

5. **Antes de escribir una columna, mirar su grant.** `passes` tiene grants POR COLUMNA; se
   comprobó que `started_on` está en la lista de `authenticated` antes de añadir la escritura.
   Es la trampa del issue #375, y ya ha costado dos veces: compila, pasa el typecheck, pasa los
   unitarios y revienta en producción.

6. **NO se pone el índice único «un pase por obra y día» que pedía F1-011/#720.** Se escribió
   la migración, con una guarda que aborta si un grupo duplicado tiene nota o reseña en vez de
   decidir por el usuario — y **la guarda saltó en dev**. Mirando por qué, el diagnóstico se
   cae: las 14 filas duplicadas de dev no son una carrera entre importaciones, son cierres
   sucesivos **con minutos de diferencia** (17:56, 18:05, 18:11…) de una tarde probando el hub
   de pases. O sea, el caso legítimo que el índice prohibiría: **releer algo y volver a
   cerrarlo el mismo día**, que es justo lo que hace el e2e `pase-hub` en una sola corrida.

   Y fallaría **en silencio**: `apply-transition.ts:49` se traga el 23505 y devuelve
   `closed: true` sin haber escrito nada, así que la UI encadenaría su hoja de cierre con el
   pase todavía en curso. Tragarse ese error es correcto para «doble clic o dos pestañas»
   —donde el estado final es el que el usuario quería— y no lo es aquí.

   El problema original sigue en pie (`commit-row.ts` es un read-then-write sin nada detrás),
   pero el arreglo tiene que ser un **candado por importación**, no un invariante global. Un
   índice único solo sería viable si se pudiera distinguir «pase histórico importado» de «pase
   cerrado a mano», y hoy no hay columna que lo diga.

   La lección, que es la que vale para la próxima: **la guarda defensiva de una migración no
   es burocracia — es lo que convierte un borrado silencioso en un diagnóstico.** Si la
   migración hubiera borrado «los duplicados» sin preguntar, se habría llevado por delante la
   evidencia y habría dejado el índice puesto rompiendo un camino real.

---

## 2026-08-20 (noche) — Cerrar el catálogo de personas, créditos y episodios (#725)

1. **Service_role, no una RPC nueva.** El patrón del repo para esto es «RPC `SECURITY DEFINER`
   + cliente service_role + sin EXECUTE para `authenticated`» (sagas TMDB, #675). Aquí se usa
   solo la mitad del patrón —cliente service_role escribiendo directo— porque **una RPC no
   compraría nada**: no lleva lógica que proteger (son inserts planos) y, si tuviera EXECUTE
   para `authenticated`, movería el agujero en vez de cerrarlo (cualquiera podría llamarla con
   filas inventadas). Lo que cierra el agujero es que la clave no sale del servidor.

2. **El criterio para decidir si algo puede escribir con service_role: ¿de dónde sale el
   dato?** Aquí, de TMDB y Open Library, por un id que el servidor ya tenía. Ni un campo viene
   del cliente. Ese es el mismo argumento que justificó el service_role de las sagas, y es la
   línea que hay que exigir la próxima vez — no «es cómodo».

3. **Se revoca también el UPDATE de `people`, que la issue no pedía.** Sus grants por columna
   (`bio`, `photo_url`, fechas…) existían para el enriquecimiento desde TMDB; movida esa
   escritura a service_role, dejarlos puestos habría sido dejar el trabajo a medias: cualquier
   autenticado podía seguir rellenando la biografía vacía de cualquier persona. El trigger
   fill-only se queda como red, aunque ya no haya policy que lo alcance.

4. **El anónimo pasa a hidratar, y es deliberado.** Antes su escritura moría con 42501 y la
   ficha se quedaba a medias hasta que pasara alguien con sesión. Que la hidratación dependiera
   de quién mira era el bug, no la protección: el catálogo es compartido. Sigue acotado por los
   guards que ya existían, así que es una vez por ficha, no por visita.

   **Corrección medida en producción, para no dejar la afirmación más ancha de lo que es:** la
   filmografía de una ficha de persona (`hydratePersonCredits`) sigue sin hidratarse para el
   anónimo. No por estos grants — porque antes de tocar `credits` pasa por
   `register_catalog_items_bulk` para dar de alta las obras, y esa RPC exige `auth.uid()`. Lo
   que sí se comprobó escribiendo desde una visita anónima real a `/persona/<id>` en prod fue
   la bio y la foto. Conviene distinguirlo: si alguien lee «el anónimo ya hidrata» y ve la
   filmografía vacía, va a buscar el fallo en el sitio equivocado.

5. **El orden de despliegue es parte del arreglo, no un detalle de operaciones.** Aplicar la
   migración antes del deploy no rompe ninguna página —las cinco escrituras son best-effort—
   pero rompe **en silencio**: episodios que no se escriben nunca, reparto que no aparece. Es
   el modo de fallo de #699 y no se ve probando con una cuenta admin. Por eso el orden está
   escrito en la cabecera de la migración y no solo en la PR, que es lo que nadie relee.

---

## 2026-08-20 (noche) — El historial de git NO se purga (#728)

**Decisión tomada: los dos backups con PII de #677 se quedan en la historia de git.** Es un
límite asumido a sabiendas, no un olvido — y por eso está escrito aquí, que era la condición
para poder cerrar #728.

Los ficheros son `backups/prod-2026-07-14-antes-de-reiniciar.json` y
`backups/prod-2026-07-26-saga-nodes-edges.json`. Ya están **destrackeados** y `.gitignore` cubre
`backups/`, así que no se puede añadir otro por descuido. Lo que queda es que siguen siendo
recuperables de cualquier clon.

**Lo que acota el riesgo:** el repositorio es **privado**. El daño exige que alguien con acceso
vaya a buscarlo a la historia.

**Lo que costaba purgarlo:** `git filter-repo`/BFG reescribe todos los SHA, lo que obliga a
coordinar todos los clones y worktrees vivos, a hacer **force-push a `main`** —que las reglas
del repo prohíben por defecto— y a invalidar las referencias a commits viejos que haya en issues
y PRs cerradas. Se decidió que ese coste no compensa mientras el repo siga siendo privado.

⚠️ **Lo que reabre esta decisión:** si el repositorio pasara a ser **público** alguna vez, la
purga vuelve a la mesa y hay que hacerla **antes** de abrirlo, no después. Ese es el disparador
concreto; sin él, esto se queda como está.

---

## 2026-08-20 (noche) — Sesión y cambio de estado son la MISMA lectura (#717)

**La pregunta era de producto y la respuesta la da el usuario:** al registrar una sesión y
cambiar el estado en el mismo gesto, ¿la sesión es de la lectura vieja o de la nueva? **De la
misma lectura que el cambio de estado.** Si alguien dice «he leído hasta la página 42 y lo estoy
releyendo», lo leído es de la relectura.

De ahí sale todo lo demás, que es mecánico:

1. **La transición se adelanta.** Corría al final, después de escribir la sesión, el cursor y
   los episodios; ahora corre antes de tocar nada y su `passId` manda sobre todas esas
   escrituras. `applyTransition` ya devolvía el pase vigente — `addSession` lo estaba tirando.

2. **Las notas se buscan por el pase VIEJO y se repuntan al nuevo.** Se escribieron mientras la
   hoja estaba abierta, así que llevan el `pass_id` de entonces; filtrar por el nuevo no
   encontraría ninguna. Sin repuntarlas, la nota se queda en el pase archivado mientras su
   sesión cuelga del vivo — la misma partición que este arreglo viene a cerrar.

3. **Si el pase es nuevo, el cursor parte de `{}`, no de la posición del viejo.** Una relectura
   empieza a cero (Regla 5); arrastrarle la página anterior la haría nacer por la mitad. Se
   pierde el `format` de la copia, que era de aquella lectura y no de esta.

4. **Se acepta a sabiendas el orden menos malo ante un fallo:** si la inserción de la sesión
   fallara justo después de la transición, el estado ya habría cambiado. Al revés —escribir
   primero y repuntar después— un fallo parte la sesión y el pase en dos, que es exactamente el
   bug de origen. Entre «el estado cambió y la sesión no se guardó» (visible, y el usuario
   reintenta) y «quedan colgando de pases distintos» (invisible), se elige lo visible.

**Lo que NO arregla esto:** `dropped` + «Leyendo» sigue devolviendo `askResume` y no hace nada
sin avisar. Es #737 y va aparte, porque es un no-op mudo y no un problema de a qué pase van las
escrituras.

## 2026-08-20 (noche) — Acción 6 del roadmap: puntuar a dedo y la regla de 44px (F4-010/013/015)

1. **La hit-area de sistema es un pseudo-elemento, no padding + margen negativo.** La propuesta
   de la auditoría era `p-3 -m-3`; se descarta porque sí mueve el flujo cuando el control vive
   en un `flex` con `gap` (el `gap` se mide desde la caja de margen, así que el vecino se
   acerca). `tap-44` centra un `::after` transparente de 44px sobre el control: la caja de
   layout no cambia y ninguna maqueta se mueve. El precio es que no sirve con `overflow-hidden`
   ni sobre un control ya `absolute`/`fixed` — está escrito en el propio CSS.

2. **Solo bajo `(pointer: coarse)`.** Con ratón la precisión ya alcanza y un área de 44px
   alrededor de un icono de 24 le robaría clics al vecino de al lado. Es la regla 4 de
   UI-GUIA («capacidad, no ancho») aplicada a sí misma.

3. **La regla se pone DENTRO de `ActionMenu`, no en sus cinco consumidores.** Los cinco dibujan
   su disparador entre 24 y 34px con `triggerClassName` propio; si la clase la tuviera que
   pedir cada sitio, el sexto nacería otra vez pequeño.

4. **Puntuar en táctil pasa a ser un ARRASTRE, no una diana.** Las dos salidas que ofrecía la
   auditoría no son equivalentes: ensanchar la hit-area a 22px por mitad obliga a 220px de fila
   para cinco dots de 10px (34px de `gap`), que es otro dibujo y otra maqueta. El arrastre
   mantiene el dibujo y resuelve el problema real, que no era el tamaño sino la ausencia de
   feedback: con la nota grande visible mientras el dedo no se levanta, un target de 3,5px se
   corrige antes de soltar. Se aplica lo que enseña el globo, no lo que caiga debajo del dedo.

5. **El arrastre es solo para dedo y lápiz; el ratón no se toca.** `pointerType === "mouse"`
   sale por arriba del handler, así que el hover y el clic sobre las mitades siguen intactos —
   y con ellos los e2e que pulsan «10/10» y el camino de teclado, que sigue siendo el de los
   diez `<button>` reales.

6. **`touch-action: pan-y`, nunca `none`.** El eje vertical se lo queda el scroll de la página:
   empezar a bajar con el dedo sobre la fila de dots no puede secuestrar el gesto. Es el mismo
   error que F4-012 documentó en la tierlist, y no se repite aquí.

7. **El reparto de la nota es lineal sobre TODO el ancho de la fila**, en diez tramos iguales,
   ignorando los `gap` entre dots. Es monótono y continuo (lo que pide un arrastre) y el
   desfase máximo contra el dot dibujado son 2-3px. Vive en `lib/rating/dots`
   (`ratingFromFraction`) para poder probarlo sin navegador.

**Cobertura:** la aritmética, en unitarios; el ÁREA y el gesto, en
`e2e/movil-areas-tactiles.spec.ts` con emulación de dispositivo (`isMobile` es lo que pone el
navegador en `pointer: coarse`) y eventos de dedo por CDP — `page.touchscreen` solo da toques, y
un `dispatchEvent` sintético no vale porque `setPointerCapture` necesita un puntero activo de
verdad. El spec no guarda nada: se queda en el formulario de edición del diario, así que no toca
la BD compartida.

**Referencia obsoleta de la auditoría:** F4-015 cita `catalog-editor.tsx:723` (✕ de 20×20). Ese
fichero ya no existe — se lo llevó la limpieza de código muerto de la fase 5.

## 2026-08-20 (tarde) — Acción 7 del roadmap: el sistema mínimo de UI (F3-006/011/012/014/015)

Los cinco hallazgos van juntos porque son el mismo problema visto desde cinco sitios: **no había
sistema**. Cada pantalla decidía por su cuenta de qué color es un botón, dónde vive un borrado,
qué se enseña cuando una lista está vacía y cómo se llama cada cosa.

1. **El CTA principal es naranja SIEMPRE, aunque la obra sea una serie.** Lo pintaba
   `MEDIA_ACCENT[itemType].bg`, así que «Marcar episodio» era el único botón morado de la app
   mientras el MISMO gesto, desde la pestaña Episodios, salía naranja. La regla que queda: el
   color de tipo es del **contenido** (barras de progreso, chips, marcas del calendario); el
   color de un botón es de su **rol**. Lo que sí cambia por tipo es el verbo, y esos verbos están
   ahora escritos en el glosario, no repartidos por cuatro componentes.

2. **Cinco variantes de `Button` y ninguna más**, con `danger` como cuarta de la jerarquía
   (`primary` / `secondary` / `ghost` / `danger`) más `green`, que se queda porque en Paper el
   verde es *lo social* (unirse, aprobar, aceptar) y no un quinto nivel de énfasis.
   `danger` es rojo SÓLIDO y solo sale cuando el borrado es el asunto de la pantalla — el botón
   que remata una hoja de confirmación. Un `variant="danger"` por fila sería exactamente el
   patrón que la decisión 3 viene a quitar.

3. **Lo destructivo se va detrás del «···», y pregunta solo cuando arrastra otros datos.**
   Movidos a `ActionMenu` con `danger: true`: borrar un pase, borrar una sesión, borrar una nota,
   borrar una edición, borrar un post de club, borrar un reto. Preguntan (con `confirm()`, que es
   lo que el repo ya usaba en cinco sitios: no se trae un `<dialog>` nuevo para esto) los que se
   llevan algo por delante — pase, edición, nota, quitar de la biblioteca, subir de rol.
   **NO pregunta borrar una sesión suelta**: se vuelve a registrar en diez segundos, y confirmar
   todo enseña a decir que sí sin leer. Lo reversible (archivar un reto, que tiene «Reactivar»)
   se queda a la vista.

4. **Dos excepciones registradas a propósito.** (a) «Quitar de mi biblioteca» sigue siendo un
   enlace rojo visible al final del panel de Registro: no está sembrado por fila, es la acción
   única de un panel de gestión al que se entra a propósito, y esconderla la haría inencontrable
   sin reducir el misclick. Lo que le faltaba era la pregunta —borra TODOS los pases de la obra—
   y ya la tiene, en sus dos puertas (panel de Registro y menú del hero). (b) «Editar» se queda
   en línea junto al «···» en el diario y en los retos: es neutro, es lo que se hace a diario, y
   esconderlo penalizaría el caso frecuente para proteger el raro.

5. **El rol de admin pregunta solo al SUBIR.** `/admin` cambiaba el rol al soltar el select y
   avisaba en la descripción de que «los cambios son inmediatos», que es un aviso *después* del
   hecho. Ahora `user → collaborator → admin` compara rango y pregunta; bajar no pregunta,
   porque es reversible y no reparte permisos sobre el catálogo común.

6. **`EmptyState` gana una talla `panel`, y esa es la razón de que nadie lo usara.** El
   componente existía desde la fase de Estados, pero con `py-16` y un titular serif de 20px no
   cabe dentro de una sección — así que las listas embebidas (clubes de «Descubrir», agenda del
   mes, búsqueda sin consulta) seguían resolviendo su vacío con un `<p>` gris suelto. La
   anatomía no cambia entre tallas: glifo, qué pasa, y una salida; si no hay salida honesta que
   ofrecer se omite, pero se ha pensado. La agenda del mes es justo ese caso: quien mira puede
   no ser miembro de ningún club ese mes, y «crea un evento» sería una salida falsa.

7. **Una colección vacía dibuja su abanico con tres huecos punteados**, no 168px de blanco. El
   `covers.map` no tenía sobre qué iterar y la tarjeta parecía *a medio cargar*, no vacía — que
   es peor que fea: hace desconfiar de que la app haya terminado de responder. Los huecos son
   decorativos (`aria-hidden`): lo que un lector de pantalla necesita ya lo dice el «0 títulos».

8. **La tarjeta de club entera es el enlace y el botón «Abrir» desaparece.** Repetía en un
   control lo que ya hacía el bloque que lo contenía. Técnica: `after:inset-0` sobre el `<Link>`
   del cuerpo, y `relative z-10` en lo que SÍ es otra acción (unirse, solicitar, ver invitación)
   para que no se lo coma la capa estirada.

9. **«Biblioteca» y «Cuaderno» son los términos canónicos** (decisión del dueño del repo).
   «Colección» queda SOLO para las agrupaciones que crea el usuario, que era el choque de verdad:
   la nav decía «Colección» para toda la biblioteca y dentro había una pestaña «Colecciones» con
   otro significado, a un clic de distancia. **La URL `/coleccion` NO cambia**: rompería enlaces
   compartidos y las rutas guardadas de la PWA. Deuda consciente, anotada en el glosario.
   El vocabulario entero vive ahora en `docs/UI-GLOSARIO.md`, y se consulta *antes* de escribir
   copy — si un concepto no está, se añade allí primero.

**Cobertura:** los cambios son de forma, no de lógica, así que lo que los protege son los e2e que
ya recorrían esos flujos, adaptados al gesto nuevo (abrir el «···» y aceptar el diálogo):
`pase-hub` (borrar pase), `happy-path` (borrar reto), `borrado-rapido-ediciones` (borrar edición).
`ActionMenu` gana `triggerTestId` y `testId` por item para que un spec pueda seguir agarrándose al
control que sustituye al que había — `delete-edition` sigue existiendo, ahora sobre el `menuitem`.

**Lo que NO entra:** F3-013 (unificar `WorkCard`) y F3-009 (cuatro patrones de navegación
secundaria) son refactores de componente con su propio alcance, no parte de este sistema mínimo.
Y «Sin sinopsis disponible.» se queda como está: es la ausencia de un CAMPO dentro de un panel
lleno, no una lista vacía; meterle un `EmptyState` con glifo sería ruido.

## 2026-08-21 — Acción 8 del roadmap: IA de navegación y página de Ajustes (F3-010/F4-007/F1-025)

El diagnóstico de la auditoría era que **26 de 41 rutas colgaban solo de enlaces contextuales**:
la nav tenía cuatro entradas y la app ocho áreas, así que lo que no cabía no estaba en ninguna
parte. `/cuenta/contrasena` tenía **cero enlaces en `src/`** —solo se llegaba por el correo de
recuperación, de modo que un usuario con sesión no podía cambiar su contraseña desde dentro de la
app—, `/importar` vivía dentro de la hoja modal de «Editar perfil», y `/notas`, `/estadisticas` y
`/sagas` colgaban de enlaces de segundo nivel.

1. **La regla de reparto de la IA: si es TUYO cuelga de «Tú»; si es del catálogo, de Buscar.**
   Es lo que decide dónde va cada cosa sin discutirlo pantalla a pantalla. Cuaderno, Estadísticas
   y Ajustes son tuyos; **Sagas no**, aunque estuviera igual de enterrada — una saga es del
   catálogo común, así que su sitio es Buscar, que es donde se descubre. La lista de «Tú» vive en
   `nav-items.ts` junto a la principal (`youItems`), no dentro de un componente: se sirve en dos
   sitios y tenía que haber uno solo que tocar.

2. **La barra principal NO se toca.** La propuesta de la auditoría era rehacer las cinco entradas
   (Inicio · Biblioteca · Descubrir · Clubes · Tú). Se descarta: «Descubrir» sería un término
   nuevo estrenado tres días después de cerrar el glosario, y renombrar «Perfil» a «Tú» cambia la
   etiqueta más aprendida de la app para arreglar un problema que es de SEGUNDO nivel. El agujero
   no era que las cinco entradas estuvieran mal elegidas: era que no había nada colgando de ellas.

3. **Los ajustes son una PÁGINA (`/ajustes`), no una hoja modal.** Una pantalla de configuración
   se marca, se comparte y se vuelve a ella con el botón atrás; un `<dialog>` no hace ninguna de
   las tres. Además había DOS hojas que se repartían lo que es configurar —«Editar perfil», que
   escondía Importar/Exportar, y el engranaje, con visibilidad, avisos, admin y salir— y ninguna
   de las dos tenía sitio para la contraseña. El engranaje del perfil pasa a ser un `<Link>`.

4. **Criterio de reparto entre el perfil y los ajustes: el perfil es lo que otros ven de ti; los
   ajustes son lo que tú decides sobre tu cuenta.** Por eso «Editar perfil» sigue existiendo en el
   perfil (editar tu nombre en su contexto), pero **Importar/Exportar se van**: mover tu
   biblioteca entera en CSV no es un rasgo de tu perfil público, y esconderlo tras «Editar perfil»
   era exactamente por lo que nadie encontraba el importador.

5. **El correo se enseña y no se edita.** Cambiarlo es un flujo de verificación por partida doble
   que hoy no existe; enseñarlo cuesta cero y responde la pregunta «¿con qué cuenta entré?», que
   es una de las dos que traen a esta página.

6. **Un camino por viewport, no dos.** En `sm+` la lista de «Tú» es el menú del avatar de la
   topbar; en móvil no hay avatar ahí, así que la misma lista se despliega como fila de accesos en
   tu propio perfil (`YouRow`, `sm:hidden`). No se enseñan las dos a la vez a propósito: repetir
   los mismos cuatro destinos dos dedos más abajo no es descubribilidad, es ruido. Lo que faltaba
   era que en cada viewport hubiera UNO, no que hubiera dos.

7. **El menú del avatar no reutiliza `ActionMenu`.** Sus items son `<button onSelect>` y estos son
   **navegación**: un destino tiene que abrirse en pestaña nueva con ctrl+clic o con el botón
   central, y un botón que llama a `router.push()` no hace ninguna de las dos. Se copia su
   mecánica accesible (`aria-haspopup`, Escape, puntero fuera) sobre `<Link role="menuitem">`. Y
   se cierra al cambiar de `pathname`: con Cache Components la navegación soft no desmonta el
   componente y el menú se quedaría abierto sobre la página nueva (#448).

8. **El enlace a Sagas pasa a tener forma de destino.** Era mono de 11px, gris y en versalitas:
   se leía como un rótulo de sección, no como un sitio al que ir — y era lo único que separaba una
   feature entera del olvido.

9. **`/cuenta/contrasena` deja de ser un formulario suelto.** Título con `PageHeader` (el `<h1>`
   en sans de 20px que traía el formulario iba contra la regla de titulares en serif) y vuelta a
   Ajustes. Quien llega desde el correo de recuperación también tiene sesión, así que el enlace le
   sirve igual.

10. **F1-024 estaba caducada y no se implementa: se registra.** La auditoría decía que «desde un
    libro no se puede llegar a la ficha de su autor» y que «el autor es texto plano
    (`libro:433`)». Es falso hoy y ya lo era cuando se escribió: el autor enlaza a
    `/persona/[id]` desde el **2026-08-13** (commit `2ed0dc8f`, vía `links` de
    `metadata-sidebar.tsx`), seis días antes de la auditoría, y hay un e2e dedicado
    (`e2e/libro-autor-enlace.spec.ts`). Lo único cierto del hallazgo es que la ficha de libro no
    monta `CreditsSection` — y **no debe montarlo**: para libros el único rol de crew que se
    escribe es `author` (`enrich-item.ts:216`; Open Library marca autor e ilustrador con el mismo
    `/type/author_role` y no se pueden distinguir), así que la sección sería una fila de avatares
    con las mismas personas que ya enlaza el panel de metadatos. Acta, no trabajo pendiente
    (issue #748).

**Cobertura:** `e2e/ia-navegacion.spec.ts`, cinco casos. Los asertos **navegan con clics desde el
perfil**, nunca con `page.goto()` al destino, porque el fallo que se arregla es el más silencioso
que hay: `/cuenta/contrasena` respondía 200 sin tener un solo enlace que llevara a ella, así que
ningún test de «la ruta funciona» lo habría pillado. Se comprueba además que los items del menú
son `<a href>` y no botones, y que los accesos móviles miden ≥44px de alto.

**Lo que NO entra:** el contenedor estándar de página utilitaria (F3-002, P3) — `/importar`,
`/admin` y la ficha de saga siguen cada una con su propio ancho y su propia cabecera; `/ajustes`
estrena un patrón de tarjeta-por-sección que puede servirles de base cuando se aborde. Y la URL
`/coleccion` sigue sin cambiar, por lo mismo que se anotó el 2026-08-20.

## 2026-08-21 (tarde) — Acción 9 del roadmap: pasada de revalidación (F1-014/023/027/030)

Los cuatro hallazgos eran del mismo tipo: **la reactividad revalidaba lo que no era.** De más en la
campana, de menos en el alta rápida, y de nada en dos etiquetas que se declaraban y no invalidaba
nadie. Ninguno se nota HOY, y ese es justo el problema: lo tapa el refresco-al-navegar temporal de
Next, que sus propios docs dan por transitorio.

1. **La campana no revalida NADA, y no se sustituye por un tag.** `markAllNotificationsRead` hacía
   `revalidatePath("/", "layout")` —la revalidación más cara que existe: purga la Client Cache
   entera— en cada apertura del desplegable, que es la acción más frecuente de la app, para
   refrescar un número de dos dígitos. La auditoría proponía «un tag propio del contador»; se
   descarta y se quita a secas. Motivo: **el contador no está cacheado en ninguna parte**.
   `getUnreadCount` es una consulta viva dentro del `<Suspense>` dinámico de `SessionChrome`, así
   que cualquier render posterior ya lee la BD; y entre medias el badge tampoco se queda rancio
   porque la campana lo baja a 0 en el cliente y el Header vive en el layout raíz, que no se
   desmonta al navegar. Un tag habría sido peor que inútil: un contador de no leídas depende de
   `auth.uid()`, y cachearlo bajo etiqueta compartida es servirle a un usuario el contador de otro
   (regla #437). **Para un dato por-usuario, lo correcto es no cachearlo.**

2. **`revalidateSagaMembership` recibe TODOS los miembros, no el ítem tocado.** Es el punto entero
   de F1-023(b): la ficha de cada obra canta «nº X de Y» y la Y es el total de la saga, así que dar
   de alta una obra cambia el rótulo de todas las demás. Se paga una consulta extra por mutación
   (`listSagaMemberRefs`) y es barato: son acciones de colaborador, no de usuario.

3. **Y se invalida también al RENOMBRAR y al BORRAR la saga, que la auditoría no listaba.** El
   nombre viaja dentro de `getItemSagas` (la chip «Parte de X»), así que renombrar dejaba el nombre
   viejo en todas las fichas; borrarla dejaba la chip de una saga que ya no existe. Mismo agujero,
   distinta puerta. Igual con `saveSequence`: escribe `position`, que es la X del «nº X de Y».

4. **Dos primitivas de etiqueta, distinguidas por quién llama: `revalidate*` vs `expire*`.**
   `updateTag` **solo es legal dentro de una server action**; el enriquecimiento perezoso corre
   durante el RENDER de la ficha, no en una acción. Así que la curación de sagas usa `updateTag`
   (espera al dato fresco: el que acaba de curar recarga y tiene que ver su cambio) y el
   enriquecimiento usa `revalidateTag` desde `after()` (basta con marcar caducado: quien enriquece
   no es el dueño del dato, es un visitante que ha rellenado catálogo compartido). Confundirlas no
   da error de compilación: **revienta en runtime y solo en el camino que las ejecuta.**
   `revalidateTag` en Next 16 exige un segundo argumento con el perfil de caducidad; sin
   `{ expire: 0 }` la entrada seguiría viva su `cacheLife` completo, o sea no caducaría nada.

5. **El enriquecimiento DEVUELVE lo que hay que invalidar en vez de invalidarlo.**
   `ensureItemEnriched` pasa a devolver `EnrichmentEffects` (`wroteCredits`, `sagaMembers`) y es la
   ficha quien agenda el `after()`. No es rodeo: las APIs de revalidación no son legales durante un
   render, y meter el `after()` dentro de la función habría obligado a mockear `next/server` en sus
   ocho tests unitarios. Además el agujero real que arregla no es el enriquecido que funciona —ese
   escribe ANTES de que la misma petición lea, así que cachea bien— sino **el que falla**: si Open
   Library no contesta, la visita cachea créditos VACÍOS durante días y la siguiente, que sí
   consigue escribirlos, los sigue leyendo vacíos.

6. **`getCurrentUserRole` pierde el parámetro `supabase` en vez de ignorarlo.** Lo pasaban 35
   llamadas y con él hacía `auth.getUser()`, que es un viaje de red de ~240 ms, no una lectura
   local — la ficha de película lo llamaba dos veces por render y pagaba los dos. Se podría haber
   dejado el parámetro muerto en la firma; no se hace porque mientras esté ahí seguirá leyéndose
   como «el rol depende del cliente que le pases», y no depende: depende de la cookie de la
   petición.

7. **`getClub` se memoiza con `cache()` detrás de un envoltorio async.** Se ejecutaba DOS veces
   enteras por petición en `/club/[slug]` —lo llaman `generateMetadata` y el cuerpo, cada uno por
   su lado—, hasta cuatro viajes cada una. `clubs.ts` es `"use server"` y ahí solo se pueden
   exportar funciones async, así que la parte memoizada es una constante privada y lo exportado es
   una función de verdad. Mismo patrón que `getCurrentUserRole` y `getOwnProfile`.

8. **`interactions.ts` se parte en dos, y no era opcional.** Contenía el vocabulario (tipos,
   `REACTION_KINDS`, `emptyReactions`) que importan tres componentes de CLIENTE **y** el lector que
   toca BD. Solo compilaba porque su única referencia al servidor era un `import type`, que
   desaparece al transpilar; en cuanto necesitó un import de VALOR, el build cayó con «This module
   cannot be imported from a Client Component» por cinco caminos. El lector se muda a
   `get-interaction-summary.ts` con `server-only`. **Un fichero que mezcla vocabulario compartido y
   acceso a BD es una bomba con la mecha en el próximo import.**

9. **La regla del módulo central pasa de comentario a test.** `revalidate.ts` decía desde el primer
   día que «toda server action revalida a través de estos helpers»; la auditoría encontró nueve
   llamadas sueltas en seis ficheros. Ahora `revalidate-guard.test.ts` recorre `src/` y falla con
   el nombre del fichero infractor. Se bloquea `revalidatePath` y **no** `updateTag`/`revalidateTag`
   a propósito: las etiquetas se declaran en el mismo fichero que las lee (`cacheTag` junto a su
   `use cache`), así que quien las invalida tiene el contrato delante; una ruta se revalida a
   ciegas desde cualquier sitio y nadie ve la lista completa de las que hacían falta.

10. **`revalidateAppChrome()` existe para que la bomba tenga nombre.** Queda un solo uso legítimo
    de `revalidatePath("/", "layout")` —terminar el onboarding, que estrena las barras de
    navegación y pasa una vez en la vida de una cuenta— y vive en el módulo con nombre propio, para
    que usarla sea una decisión y no un descuido.

**Cobertura:** ocho casos nuevos en `revalidate.test.ts` más el guard. Los asertos miran
EXACTAMENTE qué rutas y qué etiquetas, no «se llamó a algo», porque los cuatro bugs eran de alcance.
Uno comprueba que `expireSagaMembership` usa `revalidateTag` y **nunca** `updateTag`: es la
distinción del punto 4 y es la que cuesta un error de runtime.

**Verificado contra `next start`, no contra `next dev`** — y menos mal, porque es lo único que
destapó el bug de la issue #751 (la hidratación perezosa de las fichas lleva sin correr en
producción: usa el cliente de la petición dentro de un `after()`). Que ese error apareciera UNA vez
en toda la suite, con el `after()` nuevo de esta acción corriendo en cada render sin fallar, es lo
que separó un fallo del vecino de un fallo propio.

**Lo que NO entra:** el resto de F1-028 (la convención única de dónde viven las server actions).
`interactions.ts` se parte porque el build lo exigía, no como primer paso de ese refactor; `lib/clubs`
sigue marcando módulos de dominio enteros como `"use server"`. Y quedan ~129 `auth.getUser()` en
server actions: ahí es un viaje por mutación y no por render, que es otro coste y otra decisión.

---

## 2026-08-21 (noche) — #751: la hidratación perezosa de las fichas vuelve a correr

Las tres fichas (`/libro`, `/pelicula`, `/serie`) curan la fila del catálogo en `after()` cuando
llega sin hidratar. **Llevaban semanas sin curar ni una sola fila en producción.** Escala del
problema medida antes de tocar nada:

| | dev | prod |
|---|---|---|
| `books` sin `hydrated_at` | 380 / 423 | 10 / 193 |
| `movies` | 568 / 571 | **862 / 1086** |
| `series` | 75 / 82 | 105 / 170 |

1. **El cliente de la petición no cruza a un `after()`, y eso no es evidente leyendo el código.**
   `createClient()` resuelve `await cookies()` al construirse, pero le pasa al cliente un adaptador
   cuyo `getAll()` corre en CADA consulta. Pasarlo por closure a un callback de `after()` es, en
   diferido, llamar a `cookies()` dentro del callback — prohibido en Server Components. Nadie
   escribió `cookies()` ahí: se coló dentro de una variable.

2. **`createServiceRoleClient()` era la salida obvia y NO vale.** Se probó primero y se descartó
   con evidencia, no por criterio: la RPC contesta `P0001 authentication required`. `hydrate_book`,
   `hydrate_movie` y `hydrate_series` empiezan con `if auth.uid() is null then raise`, que es parte
   del blindaje del catálogo (#674). `service_role` tiene los grants —EXECUTE en las tres y UPDATE
   en `books`, verificado contra `pg_proc`/`pg_class`— pero no tiene `auth.uid()`. **Pasa el guard
   de permisos y choca con el de sesión**, que es peor que fallar antes: parece que funciona.

3. **La vía es `createTokenClient(token)`, con el token leído durante el render.** Es literalmente
   lo que manda la doc de `after` («read request data before `after` […] and pass the values in»).
   RLS sigue aplicando con la identidad del usuario y `auth.uid()` devuelve su id: **el arreglo no
   cuesta ni un grant, ni relaja ni un guard.** Ese era el requisito, no un detalle — un arreglo de
   reactividad que abriera el catálogo a escritura sin sesión habría deshecho #674.

4. **`getAccessToken()` se memoiza por petición, aunque no haga red.** `getSession()` decodifica la
   cookie y no llama al servidor de auth (a diferencia de `getUser()`), así que no se memoiza por
   coste de red sino para no construir un cliente extra: la ficha ya pide la sesión en el mismo
   `Promise.all`. Devuelve SOLO el token, nunca el `user` de la sesión — ese no lo ha verificado el
   servidor de auth, y para eso está `getCurrentUser()`.

5. **El guard del `after()` se limita a Server Components a propósito.** La doc de Next prohíbe las
   request APIs dentro de `after` en páginas, layouts y `generateMetadata`, y en Route Handlers
   enseña el caso contrario como ejemplo VÁLIDO. De las Server Actions no dice nada. Un guard que
   prohibiera ahí se estaría inventando una regla, así que `src/app/buscar/actions.ts` —que tiene
   la misma forma, en una server action— queda fuera y se abre como sospecha (#753), no como bug.

6. **El e2e deja de conformarse con «la ficha sigue viva».** Ese aserto es exactamente el motivo de
   que el bug durase semanas: no distingue «se hidrató» de «se tragó el error». Ahora el test
   devuelve la fila a `hydrated_at = null` por REST, reabre la ficha y comprueba **la columna**. Se
   mira la columna y no la sinopsis porque si la work key no resuelve, `markHydrated` marca igual la
   fila y no habría sinopsis que ver — pero la hidratación sí corrió.

**Verificación:** contra `next start`, que es la única pasada que ve el fallo. Antes del arreglo el
test nuevo falla («la hidratación en after() no llegó a escribir hydrated_at») y el log trae
`hydrate_book rpc failed`; después, 7/7 en verde y **cero** fallos de RPC en el log.

**Corrección al diagnóstico de #751:** la issue atribuía la línea `⨯ … used cookies() inside
after()` del log a `ensureBookHydrated`. **No era suya** — los errores de esa función los captura su
propio `try/catch` y salen como `ensureBookHydrated failed`. La traza apunta a `NotesSection`, que
también llama a `createClient()`. La conclusión de fondo (la hidratación no corría) era correcta y
está arreglada; el ⨯ residual persiste tras el arreglo y se rastrea aparte (#754).

**Lo que NO entra:** el ⨯ de `NotesSection`, la sospecha de `buscar/actions.ts` y el desborde de 17px
de la barra de filtros del cuaderno a 390 px, que también salió al verificar. Tres diagnósticos
distintos, tres issues: #754, #753 y #755.

---

## 2026-08-21 (noche) — #750: los dos specs de club que llevaban un mes rojos

`club-reactivity.spec.ts` y `social-optimista.spec.ts` fallaban por timeout en dev y en producción
desde que la UI cambió debajo. Ninguno de los dos protegía ya nada: agotaban los 60 s buscando
controles que dejaron de existir.

1. **Los dos arreglos son de selector, y la propiedad que protegen sigue intacta.** El feed de club
   resiembra su primera página desde las props del servidor, así que un post nuevo sale sin
   `page.reload()`; ese aserto llegaba en verde y el timeout ocurría después. Lo que caducó fue
   dónde se pulsa: «Borrar» se fue tras el «···» (F3-012, `3061b6f0`) y «Me gusta» se agrupó dentro
   del desplegable de «Reaccionar» (`7f9c3f69`).

2. **La limpieza pasa a ser por PREFIJO, no por el cuerpo exacto de la pasada.** Es lo que convirtió
   dos tests rojos en basura acumulada: cada corrida borraba lo suyo, se caía antes de llegar, y el
   post quedaba. Se encontraron doce posts huérfanos en el club de pruebas. Con `body=like.<prefijo>%`
   una corrida se lleva también lo que dejaron las anteriores — mismo criterio que el `globalSetup`
   de sagas, que reimpone la línea base en vez de fiarse de la pasada previa. Tras el arreglo, cero
   huérfanos en dev.

3. **El desplegable de reacciones se cierra pulsando su propia capa, no un punto al azar.** Mientras
   está abierto hay un `<button aria-hidden>` a pantalla completa (así se cierra sin `useEffect`),
   y **intercepta cualquier otro clic**: pulsar «Reaccionar» otra vez, o en una esquina, no cierra
   nada y el siguiente paso se queda esperando. El helper `cerrarPicker()` pulsa esa capa y espera a
   que el trigger vuelva a `aria-expanded="false"`.

4. **La tarjeta se ancla por `div.shadow-card`, no por `div`.** El locator viejo filtraba `div` por
   texto, lo que casa también con los contenedores del feed: resolvía a doce menús a la vez. Ver
   `TRAMPAS.md` §25 — el patrón viejo solo funcionaba porque «Borrar» salía en una sola tarjeta.

**Lo que NO entra:** el desborde de 17 px del cuaderno a 390 px (#755), que salió en la misma
verificación pero es un fallo de la pantalla, no del test: ahí el aserto mide bien y lo que está mal
es la UI.

---

## 2026-08-21 · El muro de estadísticas deja de ser tipografía (fase A del rediseño gráfico)

**El problema no era la variedad de gráficos: era que 18 de ~33 paneles no dibujaban nada.**
Once `kpi` y siete `ranking` —tres de ellos seguidos en la misma sección— hacían que más de
la mitad de la pantalla fuera texto. Cambiar el tipo de gráfico habría cambiado el interior
de las tarjetas sin tocar eso.

**El anillo era el único gráfico que peleaba con nuestra propia regla.** El principio 3 de
`docs/design/paneles-estadisticos.md` prohíbe que un dato exija medir una altura, un área o
un ángulo — y un sector de donut es exactamente eso. Había tres. Se sustituyen por `waffle`,
cuyas celdas se **cuentan**. No escribe dentro (cien cifras no caben): su dato exacto vive en
la leyenda, que ya viajaba a la cara, y eso es lo que le permite estar en `SELF_DESCRIBING`.
`donut` se queda en `PanelViz` sin consumidor, como referencia del arco.

**El selector de faceta que se propuso NO se hizo.** La spec quería colapsar los tres rankings
de nota (géneros, autores, directores) en un panel con selector. Choca con el principio 9 del
propio doc —«Los filtros van en una fila, arriba, para todo el muro. Nunca un filtro dentro de
una tarjeta»— y con `src/lib/stats/filter.ts`. Se arregla por forma (pasan a `lollipop`) y por
orden (dejan de ir seguidos), con un test que lo fija. Queda issue de deuda: si algún día se
hace, `faceta` tendría que ser un filtro GLOBAL, y eso es una excepción deliberada que se
decide antes de escribirla, no después.

**El `bullet` cambió de consumidor respecto a la spec.** Iba a «Récords», que no encaja: dos
de sus cuatro entradas son texto, la mejor racha YA es la marca, y su única comparación
posible —el récord del periodo contra el de siempre— no existe con «Todo» puesto, que es el
periodo por defecto. En la vista por defecto no habría dibujado ni una marca. Se lleva a
«Rachas», donde «racha actual contra tu mejor racha» sí es valor-contra-referencia y vale en
todo periodo.

**Consecuencia de forma que hay que recordar:** el bullet compara cada fila con SU marca, no
con las otras filas, así que **una sola fila ya es un bullet completo**. La regla heredada de
dataviz «una sola barra ⇒ `kpi`» no le aplica, y cuando se implemente la degradación
automática de `viz` (fase B) su mínimo tiene que ser 1, no 2.

**El ancho se reserva para lo que no cabe.** `PanelSpec.hero` marca el panel que preside su
sección y ocupa las tres columnas con `column-span: all` — que es lo que permite una tarjeta
ancha sin volver a `grid`, descartada en su día por igualar el alto de cada fila. Solo lo
lleva el calendario anual: 53 semanas en un tercio de tarjeta son celdas de 6 px. «Evolución
de la pila» se barajó y se descartó, porque doce puntos de línea sí caben y ser héroe obliga a
ir primero, lo que rompería el orden que promete la descripción de su sección.

**Y un tope que solo se vio mirando la pantalla:** el waffle es una rejilla cuadrada, así que
crecía con la columna y una tarjeta de 340 px de ancho se llevaba 340 de alto — dos veces y
media lo que medía el anillo. Con tope de 220 px las celdas quedan en ~19 y la página baja de
4834 a 4607 px de alto. Ningún test lo habría visto.

## 2026-08-24 — El muro de estadísticas, fase B: la forma la elige el dato, y el vacío tiene tres niveles

**`spec.viz` deja de ser lo que se pinta.** Es lo que el panel PIDE; lo que se dibuja es
`derived.viz`, que `derive()` decide según cuántos puntos MEDIDOS haya. Con menos de cuatro no
hay curva, con menos de tres no hay reparto, con menos de dos no hay comparación: el panel
degrada a `kpi` y conserva su cifra en vez de dibujar una recta entre dos números con ejes,
rejilla y leyenda ocupando lo que un año entero.

Los umbrales están solo en 2, 3 y 4, y **nunca por estética**. Si la forma cambiara por gusto,
el panel se vería distinto cada visita y se perdería la comparación entre visitas, que es para
lo que existe un muro de estadísticas. `bullet` y `gauge` no degradan nunca —comparan contra
una referencia propia, no contra otros puntos—, ni `kpi`, `ranking` y `table`, que ya son su
forma mínima.

**El invariante que hunde la fase si se rompe: `StatPanel` no lee `spec.viz` ni una sola vez.**
Cinco sitios decidían texto, tabla, `aria-hidden` y lista de enlaces; uno que se quedara atrás
da un panel que dice tener tabla y no la tiene, **y el typecheck no lo caza** porque ambos
campos son `PanelViz`. Se afirma con un test que **lee el fichero** y busca la cadena. Por eso
el motivo de la degradación viaja en `derived.degradedFrom` en vez de calcularse comparando en
el componente: comparar exigiría leer `spec.viz` y dejaría la guardia sin poder ser absoluta.

**Dos correcciones al plan, encontradas al ejecutarlo:**

- **Un panel degradado CONSERVA la tabla**, contra la regla «`kpi` no lleva tabla». Sin dibujo
  y con un indicador fabricado que solo trae el total, la tabla era lo único que dejaba los
  puntos en el DOM: el plan los habría hecho desaparecer.
- **La leyenda del waffle no traía sus cifras.** La fase A lo dio por hecho —`SELF_DESCRIBING`
  obliga a que el dato exacto esté en alguna parte, y para el waffle ese sitio es la leyenda—
  pero el flag que las pinta seguía siendo `viz === "donut"`. Los tres waffles llevaban desde
  la fase A sin su dato exacto en ningún sitio. Corregido aquí.

**El vacío deja de ser un estado y pasa a ser tres**, distinguidos por quién puede arreglarlo:
estructural (no puede tener datos con ningún periodo, se pliega a una línea), por filtro (no
hay datos AQUÍ, y el aquí lo elegiste tú: tarjeta atenuada con la cifra de fuera y su salida)
y degradado (hay datos, pero pocos para esa forma: la cifra, con la frase de por qué).

**El criterio del nivel 1 es lo delicado.** «No puede tener datos NUNCA» no se decide con una
cifra que el selector de periodo acaba de recortar; se decide con `byYear`, la única señal del
muro que ignora a la vez el periodo y el filtro de tipo. Y como `byYear` cuenta obras
TERMINADAS, solo vale para paneles que también midan lo terminado: **`series-formato` queda
fuera a propósito**, porque mide episodios vistos y quien lleva media temporada de tres series
tiene datos y cero series terminadas. Plegarlo por ahí habría escondido un panel lleno.

**Y el nivel 2 no ofrece salida si la salida no lleva a ningún dato.** `elsewhere` trae la
cifra de fuera **y** el enlace, juntos y nunca por separado; devuelve nada con «Todo» puesto
(no hay ningún fuera al que ir) y sin histórico (el destino está igual de vacío). La salida
conserva el filtro de tipo: mandar a «todo» a quien acaba de elegir «libros» le deshace dos
filtros cuando solo le sobraba uno. Y la cifra de fuera **no se inventa pidiendo otra
consulta** — solo la declaran los dos paneles que ya la tienen a mano, porque convertir el
vacío en el caso más caro de la página es lo contrario de lo que busca este nivel.

**Sin `use cache` en toda la fase**, como en la A: no se ha tocado ningún getter ni añadido
ninguna consulta. Regla #437.

## 2026-08-24 — El muro de estadísticas, fase C: cinco preguntas que el esquema ya sabía contestar

Ninguna de las cinco necesita una columna nueva. Todas salen de datos que llevan meses en
producción y que ningún getter miraba.

**«Cómo cambia tu nota al releer» es la que llevaba más tiempo esperando.** El esquema está
diseñado para eso desde el principio —el pase es dueño de la nota, así que cada relectura tiene la
suya— y lo único que se sacaba de ahí era un contador (`records.rereads`). Compara el PRIMER pase
con el ÚLTIMO, nunca con el del medio: la pregunta es qué te parece ahora frente a la primera vez,
no el recorrido. Y **ignora el selector de periodo a propósito**, porque una relectura son dos
pases separados por años y recortarlos a la ventana elegida dejaría fuera justo el primero, que es
la mitad de la comparación.

**Los dos paneles de abandono solo pueden vivir en el muro privado, y no es una decisión de
producto sino del esquema.** `passes.dropped_reason` es siempre privado, con independencia de
`is_public`: la tabla **no concede `SELECT`** sobre esa columna a nadie, porque su RLS de SELECT es
de visibilidad de PERFIL (`can_view_profile`), no de dueño — un grant ahí filtraría el motivo a
cualquiera que pueda ver el perfil. La única vía de lectura es la vista `pass_reviews`,
`SECURITY DEFINER` y enmascarada por `d.user_id = auth.uid()`. Un `select("dropped_reason")` sobre
`passes` falla con «permission denied», y **es correcto que falle**. Hay un test que lee
`stats-tab.tsx` y afirma que ninguno de los dos paneles se ha colado en la pestaña pública, porque
esto no lo caza ningún tipo.

**El punto de no retorno no se afirma con menos de cinco abandonos medibles.** Es un MÁXIMO, y un
máximo sobre dos o tres muestras se mueve entero con el siguiente dato: «nunca has abandonado por
encima del 26 %» con dos abandonos es ruido presentado como hallazgo. Cuando falta, la barra se
queda sin marca en vez de inventarse un límite.

**El bullet estrena `PanelSpec.targetName`.** «Tu marca» describe un récord que se persigue, y eso
es exactamente lo que la racha es y lo que el punto de no retorno **no** es. Sin el campo, el
nombre accesible de «Dónde abandonas» habría dicho «tu marca 44 %» sobre algo que nadie persigue.

**Las anotaciones se normalizan por cada cien páginas y no por obra**, que es toda la diferencia:
sin normalizar, «las obras que más te hacen escribir» sería un ranking de libros largos. Doce notas
en un tocho de mil páginas es menos escritura que cuatro en uno de cien. Cita y nota se cuentan
aparte porque son dos gestos distintos —copiar lo que dice el libro y decir lo tuyo— y mezclarlos
hace que un lector de citas y otro de comentarios se vean iguales.

**«Velocidad real» divide por tiempo, no por días**, y esa es la corrección: `computePagesPerDay`
divide por días distintos, así que mezcla una sesión de tres horas con una de diez minutos.
Contesta a «cuánto avanzas al día», que es constancia; la nueva contesta a «a qué velocidad lees»,
que es ritmo. Las dos se quedan, porque son dos preguntas.

**Y la decisión de forma que hay que recordar de esa tarea: la PRIMERA sesión de un pase solo fija
el cursor, nunca cuenta como avance.** Es lo que separa una medida de velocidad de una inflada:
quien empieza a registrar por la página 300 no ha leído 300 páginas en esa sesión. El plan de la
fase pedía lo contrario (contar desde cero) y se corrigió al implementarlo — una métrica de
velocidad que infla es peor que no tenerla. El «avance positivo por pase» pasó a un helper
compartido con `computePagesPerDay` en vez de copiarse, para que las dos no puedan divergir.

**Todas las cifras que dejan algo fuera dicen cuánto.** Relecturas sin nota en los dos extremos,
abandonos sin motivo (el campo nació el 2026-08-14 sin backfill), abandonos sin páginas en ficha,
anotaciones de obras sin talla, sesiones sin duración. Son cinco denominadores, y sin ellos los
cinco paneles parecerían hablar de todo.

**Sin `use cache` en ninguno de los cuatro getters nuevos**, y no es olvido: los cuatro dependen de
`auth.uid()` vía RLS, y los de abandono además leen una vista enmascarada por dueño. Cachear
cualquiera de ellos es una fuga de datos entre cuentas invisible en desarrollo. Regla #437.

**Rendimiento medido, no supuesto.** El muro pasa de 17 a 21 consultas en un solo `Promise.all`,
así que su reloj es el de la consulta más lenta. Medido sobre siete cargas del muro completo:
`getFormatStats` es la más lenta en las siete (695–865 ms) y el total va siempre 3–5 ms por encima
de ella. Los cuatro getters nuevos entran en 458–742 ms, todos por debajo. El techo no se mueve.

## 2026-08-24 — El desplegable de @menciones elige lado, y por eso el arreglo no es «abrirlo hacia arriba»

**El desplegable se coloca midiendo el hueco, no por una regla fija.** Se abre hacia abajo salvo
que abajo no quepa y arriba haya más sitio; el `max-height` se recorta al hueco elegido, así que la
caja no puede salirse por ningún borde. La alternativa barata —voltearlo siempre hacia arriba, que
es lo que arreglaba el caso que se reportó— cambia un bug por otro: los composers que están a media
página (la reseña del sheet de cierre, el cuaderno de la ficha, el composer de club) tienen encima
la etiqueta y el contenido del formulario, y en pantallas cortas la lista se habría salido por
arriba. Por eso el e2e comprueba los **dos** bordes, no solo el de abajo.

**La causa raíz no era el ancho, y eso importa para el siguiente que lo lea.** El `<ul>` iba
`absolute` **sin ancla vertical** (ni `top` ni `bottom`), así que se quedaba en su posición
estática: justo debajo del campo. En escritorio eso se ve; en móvil el composer del hilo es `fixed
inset-x-0 bottom-0`, de modo que la lista nacía pegada al borde inferior de la pantalla. Medido a
360x740 en `/post/[id]`: caja en `y=734` con 202px de alto, o sea 196 de sus 202px fuera. El
`docScrollWidth` era 360 — por los lados no desbordaba nada. Aun así la lista lleva ahora
`max-w-full` junto al `w-56`, porque un ancho fijo sin tope en un contenedor estrecho es el
siguiente bug esperando (el patrón bueno ya estaba en `notification-bell.tsx`).

**Se mide justo antes de montar la lista, no en un efecto posterior.** La colocación se calcula en
el mismo callback que trae los candidatos, así que el primer pintado ya sale en su sitio y no hay
salto visible. El ancla es el propio campo, tomado del evento `onInput`: ningún caller tiene que
pasar una ref, y el arreglo entra una sola vez en el hook compartido para los seis composers que lo
usan (hilo de post, reseña de ficha, chat de club, post de club, sheet de cierre, cuaderno).

**Límite asumido:** la colocación se decide al abrir y no se recalcula si el viewport cambia con la
lista ya abierta (teclado del móvil, rotación, scroll). Se corrige sola en cuanto se sigue
escribiendo, porque cada búsqueda vuelve a medir. Queda en la issue #765.

**Y esto no se cubre con un unitario:** lo que distingue «se ve» de «está pintada fuera» es la caja,
y sin motor de layout no hay caja que medir. El test vive en
`e2e/menciones-desplegable-movil.spec.ts`.

## 2026-08-24 — El editor de un comentario ocupa su fila entera, y los botones bajan debajo

**En `compact`, el campo va solo en su fila y "Cancelar"/"Guardar" en una fila propia debajo.**
Antes los tres compartían una fila flex, que es el patrón razonable en escritorio y el que hunde el
móvil: los botones y el contador tienen ancho fijo, así que se lo comen del campo, y lo que sobra
depende de cuánto haya sangrado el hilo. Medido a 360x740 en `/post/[id]`, editando un comentario a
profundidad 1: el campo salía a **152px contra los 262px del comentario que estaba editando** —el
58%—, con **35px de alto**, una sola línea (`rows={1}`). Con el campo en su fila: 262px de ancho
(el 100%) y 92px de alto.

**El contador reserva alto, no ancho.** El `pr-12` que le dejaba sitio a `0/2000` costaba ~48px de
línea de texto; ahora se le da `pb-5` y el texto usa el ancho entero. En el modo no-`compact` se
queda el `pr-12`, porque ahí el composer ya es de ancho completo (`fixed inset-x-0 bottom-0` en
móvil) y quitarlo no compraría nada.

**El arreglo entra en `CommentComposer`, no en el hilo.** El síntoma se reportó editando en un
hilo, pero `compact` lo comparten tres sitios —editar un comentario del hilo, responder inline y
editar un mensaje del chat de club—, así que arreglarlo en `post-thread.tsx` habría dejado los
otros dos rotos igual. En el chat de club se quitó además el `max-w-[85%]` de la burbuja **solo
mientras se edita**: recortaba el campo por debajo del ancho del mensaje que estabas corrigiendo.

**La aserción del e2e compara contra el propio comentario, no contra un número de píxeles.** El
ancho útil depende de la profundidad del hilo, del avatar y del móvil de referencia; fijar «≥200px»
habría envejecido mal y no diría gran cosa. La regla estable es que **el campo tiene que ser tan
ancho como el texto que edita** (>0,9). Vive en `e2e/composer-compact-movil.spec.ts`, y se comprobó
que falla contra el código anterior (0,58) antes de darlo por bueno.

**Límite conocido:** el textarea sigue en `text-xs` (12px) y Safari iOS hace zoom al enfocar
cualquier campo de menos de 16px. No se toca aquí porque cambiaría el tamaño de fuente de los
campos de todo el proyecto; queda en la issue #768.

## 2026-08-24 — Ocultar abandonados: el filtro es opt-in por sitio de llamada

`getLibraryItems` la llaman diez sitios y solo cuatro son «vistas propias». El export CSV, el
selector de obras de clubes, los buscadores de añadir a colección y los bloques de «hoy» comparten
esa función; hacer que ocultara por defecto habría vaciado filas del respaldo del usuario sin que
nada lo delate. Por eso `hideDropped` es un filtro que hay que pedir, y las vistas propias usan un
envoltorio aparte (`getLibraryView`) que además devuelve cuántas ocultó.

Corolario que conviene no deshacer en un refactor: **el Resumen de la biblioteca
(`CollectionSummary`) no filtra.** Su barra apilada por estado es el único sitio de la app donde se
ve que existen obras abandonadas; ocultar ahí dejaría al usuario sin saber que las tiene.

Spec: `docs/superpowers/specs/2026-08-24-ocultar-abandonados-biblioteca-design.md`.

## 2026-08-24 — Acta: el auto-añadir a la biblioteca al unirse a una actividad de club se ELIMINA (#782, F1-003)

**Decisión: se borran los dos triggers y no se reimplementa.** No es «arreglarlo más tarde»: es que
la feature no se quiere. Si alguien lee un mockup viejo de EPIC-05 y ve prometido «al unirte a una
actividad, sus obras aparecen en tu biblioteca», que sepa que se decidió a propósito que no.

Lo que había: `autoadd_library_on_activity_join` (AFTER INSERT en `club_activity_participants`) y
`autoadd_library_on_activity_item` (AFTER INSERT en `club_activity_items`), ambos de
`20260713_list_challenge.sql`, insertando filas `planned` en `library_entries`.

**Llevaban desde el hub de pases sin hacer nada visible.** `library_entries` está congelada y la app
no la lee en ningún sitio — las 31 menciones que quedan en `src/` son comentarios explicando
justamente eso. Así que el único efecto real era acumular filas huérfanas: 153 en producción, de 3
usuarios, con la última escritura el 2026-08-18.

**Por qué eliminar y no reimplementar contra `passes`.** La alternativa era que el trigger creara un
pase `planned` por la vía canónica. Suena a una línea y no lo es: `passes` tiene máquina de estados
e invariantes propias (estado ⟺ fechas, un solo pase abierto por obra), así que hay que decidir qué
pasa cuando el usuario ya tiene un pase de esa obra, abierto o cerrado — y decidirlo para un trigger
cross-user que se dispara sin que el dueño del pase esté mirando. Ese diseño cuesta más que lo que
vale una feature que nadie ha echado de menos en 153 filas. Si algún día se quiere, se construye de
cero desde la acción de unirse, no desde un trigger.

**Y hay una razón que pesa más que el coste: el escritor vivo era el cebo.** Van cuatro episodios
del mismo bug —PR #96, #470, #674 y este— y en todos algo seguía apuntando a la tabla muerta.
Mientras exista un `insert into library_entries` en la base, el quinto episodio es cuestión de
tiempo. Verificado tras la migración `20260876`: **cero funciones escriben en la tabla**, en dev y
en prod, comprobado contra `pg_proc` y no contra el ledger de migraciones.

**Las 153 filas de prod se dan por perdidas.** No se migran a `passes`. Son estados `planned` que
ningún usuario llegó a ver nunca, así que «recuperarlas» no sería restaurar nada: sería inventarle a
tres personas una biblioteca que no eligieron. Se quedan donde están como registro histórico.

**Extra que salió al verificar: `anon` tenía `INSERT/UPDATE/DELETE` sobre la tabla congelada** y
`authenticated` solo `SELECT` — al revés de lo que uno esperaría. **No era una fuga**: la RLS está
activa y no existe ni una policy de escritura para `anon`, así que el grant no llegaba a nada. Pero
un grant sin policy es una mina cargada: basta que alguien añada una permisiva algún día para
convertirlo en escritura anónima. Se revoca en la misma migración, ahora que quitar el último
escritor lo deja obviamente inútil. `SELECT` se queda, que ese sí tiene policy
(`library entries select visible`).

**Lo que NO se toca: `validate_club_post_ref`.** Acepta `'library_entries'` como `sourceTable`, pero
no escribe. Es otro diagnóstico y meterlo aquí habría mezclado dos.

**Dónde vive la guarda.** En `e2e/club-actividad-pc.spec.ts`, que ya sembraba un participante y un
ítem con rol admin —o sea, los dos caminos exactos que disparaban los triggers—. Antes tenía una
limpieza en el `finally` para borrar la fila que el trigger le metía a la cuenta compartida
`devtest`; esa limpieza se convierte en su contraria: se cuenta antes y se afirma que el número no
cambia. Se compara el **delta** y no el valor absoluto porque `devtest` es compartida y puede
arrastrar filas históricas de esa obra; lo que no puede es ganar filas nuevas por unirse.

## 2026-08-24 — Reacciones con cualquier emoji

- **El emoji va en `reactions.kind`, no en una tabla de catálogo.** Una tabla de emojis
  permitidos con FK sería más "correcta" en el papel y añade un JOIN a cada lectura de
  reacciones a cambio de nada: el catálogo no se edita en runtime, se regenera con un
  script. La integridad la dan el CHECK de forma y la lista blanca en la acción.
- **Varias reacciones por persona, con tope de 6.** Teams permite una sola; aquí ya se
  podían varias y quitarlo obligaba a migrar datos eligiendo cuál sobrevive. Se conserva el
  comportamiento y se pone tope en trigger, porque emoji libre sin tope deja que una
  persona cuelgue decenas de píldoras de un mensaje.
- **La validación es lista blanca contra el catálogo, no `\p{RGI_Emoji}`.** El regex acepta
  secuencias ZWJ que no sabemos nombrar; entonces la reacción no tendría `aria-label` y en
  algunos móviles se pinta como varios monigotes. Con lista blanca, todo lo guardado se
  puede pintar y nombrar.
- **No se añadió `jsdom` para testear el `ReactionBar`.** La rama
  `fase-c-estadisticas-nuevas` ya introduce el runner de `.test.tsx`; duplicarlo aquí
  costaba un conflicto de `package.json` y lockfile. La lógica se extrajo a
  `reaction-display.ts` (puro, testeado) y el DOM lo cubre Playwright.

## 2026-08-25 — Notificaciones con contexto

- **La notificación guarda una foto de lo ocurrido, en vez de resolverlo al leer.** Resolver al
  leer daría siempre el dato fresco, pero los objetos son polimórficos (reseña, post, comentario,
  actividad, ronda…) y la campana se pinta en cada carga: serían varias consultas por tanda. Se
  guarda al escribir, como ya se hacía con el `href`. El precio, aceptado: si luego editan el
  comentario, la notificación conserva lo de entonces — que para un aviso histórico es lo
  correcto.
- **Una columna `jsonb` y no tres columnas sueltas.** Los campos son opcionales y distintos según
  el tipo, y así solo hay **un `grant` que revisar** en una tabla con permisos por columna. La
  forma la valida TypeScript en el único sitio que la escribe.
- **El extracto de un spoiler no se guarda siquiera.** Taparlo en la interfaz habría dejado el
  texto en la base de datos, y de ahí al push —donde no hay «pulsa para revelar»— y a cualquier
  lector futuro. Lo que no se guarda no se filtra.
- **Reacciones y comentarios no nombran la obra.** `interaction_targets` no guarda ningún título,
  así que hacerlo exigiría una consulta polimórfica por notificación. Se prefiere la copia algo
  menos rica a pagar eso en cada aviso. Queda como issue #797.
- **Regenerar `database.types.ts` no estaba en el plan y hacía falta igualmente.** Añadir
  `notifications.context` sin regenerar los tipos deja los `select`/`insert` que la referencian
  sin tipar en el sitio donde `tsc` los comprueba: compila igual (el cliente de Supabase cae a
  `any` para columnas que no reconoce) pero pierde la única red que detectaría un nombre de
  columna mal escrito antes de producción. El guion de cualquier tarea que añada una columna
  debe incluir este paso; queda también como issue de proceso, #798.

## 2026-08-25 — Los dos e2e sociales en rojo (#787, #788)

- **Los dos specs afirmaban un producto que ya no existe; se corrigen los TESTS, no la app.**
  Ninguno de los dos fallos era una regresión: `thoughts.spec.ts` esperaba el hilo interactivo
  desplegable dentro de la tarjeta del feed, y `social-interaction-targets.spec.ts` esperaba que
  un pase sin post apareciera en el feed. Lo primero lo cambió posts Spec 2b a propósito (la
  tarjeta se ojea, `/post/[id]` conversa) y lo segundo lo decidió #558 (el feed lee `posts`; los
  targets `pass`/`progress_session` sin post promovido quedan invisibles, aceptado para v1).
  Un test que codifica el producto viejo no protege nada: solo hace ruido rojo que enseña a
  ignorar la suite.
- **#558 se queda como está: no se migran los targets huérfanos para arreglar un test.** La
  alternativa era promover a post los `pass`/`progress_session` con interacción huérfana, que es
  una decisión de producto sobre datos de producción — no algo que se cuela para poner un e2e en
  verde. Su opción por defecto («dejarlas») sigue vigente.
- **Precio asumido: se pierde la única cobertura del target `pass` y del aviso
  `activity_commented`.** Hoy ninguna superficie de la app monta un target `pass` (comprobado:
  `resolveInteractionTargets` solo lo tiene en la unión de tipos), así que el e2e cubría una
  ruta que el usuario no puede recorrer. La cadena que sí importa —quien sigue a alguien ve su
  hito en el feed, entra al hilo, comenta y el autor recibe el aviso— se conserva, ahora sobre
  el target `post`.
- **Las aserciones de la campana pasan a afirmar el EXTRACTO, no la copia genérica.** Desde
  «notificaciones con contexto» (#799) un aviso de comentario con un solo actor pinta la
  variante enriquecida («{name} en tu publicación: «…»»), así que `/comentó tu actividad/` y
  `/comentó tu punto de control/` habrían quedado obsoletas en cuanto el test volviera a
  llegar hasta ahí. Afirmar el extracto ata además el aviso a ESE comentario y no a cualquier
  otro del mismo tipo.
- **Las otras seis rojas que salieron al verificar NO se encadenan a este arreglo.** Son la
  misma familia (specs que codifican un producto ya cambiado) pero tres causas distintas, y
  mezclarlas en una PR la hace irrevisable: quedan como **#802** (copia de la campana de #799,
  `posts.spec.ts` ×3), **#801** («Me gusta» renombrado a «corazón rojo», `social-optimista` y
  `social-safety:159`) y **#803** (reportar/borrar detrás del «···» por F3-012,
  `social-safety:92`). Las tres verificadas por ejecución contra un `next dev` limpio, no por
  lectura de código.
- **Trampa que costó una hora y conviene no repetir:** un `next dev` cuyo proceso padre se mata
  sigue escuchando en el 3000 y sirviendo 200, pero sus Server Actions revientan (`write EPIPE`,
  `Jest worker … exceeding retry limit`). Con ese servidor, los tests de aviso fallan ANTES —en
  el `expect.poll` de la fila de `notifications`— con «el aviso post_commented debe persistir»,
  que parece un bug de producto grave y no lo es. **Un e2e rojo contra un dev tocado no es
  evidencia de nada**: hay que relevantar el servidor y repetir.

## 2026-08-25 — Los seis e2e sociales caducados (#801, #802, #803)

- **Segundo pase sobre la misma familia, y otra vez el arreglo es del test.** Los seis tests que
  salieron rojos al verificar #787/#788 tenían tres causas distintas y ninguna era un bug: la
  copia de la campana cambió con #799, «Me gusta» dejó de existir como nombre accesible al entrar
  el catálogo de emoji libre, y reportar/borrar se fueron detrás del «···» con F3-012. Verificado
  por ejecución contra un `next dev` limpio: **11 de 11 en verde** en `posts.spec.ts`,
  `social-optimista.spec.ts` y `social-safety.spec.ts` (2,3 min).
- **El nombre accesible de un emoji se IMPORTA, no se copia.** Es la decisión que importa de este
  pase, porque va contra la causa: `social-optimista.spec.ts` ya se arregló una vez por esto
  mismo (#750, `7f9c3f69`) y volvió a caducar al cambio siguiente. Los specs ahora importan
  `QUICK_REACTION_NAMES` de `src/lib/social/reaction-constants.ts`; renombrar un emoji rompe el
  typecheck en el mismo commit, no la suite tres semanas después. El precio —un `import` de `src/`
  dentro de `e2e/`— ya lo pagaba `club-calendario.spec.ts`, así que no estrena nada.
- **La campana se afirma por el EXTRACTO, no por la copia genérica.** Misma decisión que en
  #787/#788, extendida a `posts.spec.ts`: con un solo actor y contexto guardado gana la variante
  enriquecida (`postCommentedExcerpt`), y el extracto ata además el aviso a ESE comentario. La
  excepción es el aviso de sesión compartida: su `subject` es el título del pase fixture, que el
  test no conoce, así que se afirma el tramo común a las dos variantes (`compartió una sesión de`).
- **Al abrir un desplegable antes de cortar el tráfico, el corte solo alcanza a lo que se quiere
  probar.** En «un fallo de Server Action se anuncia y revierte», abrir el `ReactionBar` es puro
  cliente; la ruta se aborta DESPUÉS de abrirlo, así que lo único que falla es el toggle de la
  reacción y el test sigue probando lo suyo (que el error se anuncia y el estado revierte).
- **`Reaccionar` deja de ser único dentro de una tarjeta en cuanto el hilo se expande.** Cada
  comentario trae su propia barra, así que los localizadores de tarjeta llevan `.first()` (el del
  POST va primero en el DOM, `ReviewInteractions` lo pinta antes del hilo). Sin eso el modo
  estricto de Playwright revienta al recargar con comentarios ya visibles.
- **El `page.once("dialog")` se arma antes del ÍTEM, no antes de abrir el menú.** El `confirm()`
  nativo de borrar sigue existiendo tras F3-012; lo dispara `confirmDelete`, que corre al pulsar
  la opción del desplegable. Armarlo antes de abrir el «···» deja el handler consumido a destiempo.
- **La copia muerta `social.like` («Me gusta») se BORRA de `messages/es.json`.** No la leía nadie
  (`grep` de `t("like")` en `src/` no devuelve nada) y era justo el rastro que hacía creer que el
  botón seguía existiendo. Una cadena de interfaz que nombra un control retirado no es inocua:
  es la pista falsa que el siguiente que lea el spec va a seguir.

## 2026-08-25 — El barrido del rastro desechable de los e2e (#800)

- **El diagnóstico de la #800 era incompleto y conviene decirlo.** La issue culpaba al `finally`
  que no corre cuando un test muere por timeout. Esa causa existe, pero **no es la que más filas
  deja**: los `deleteUser` de los specs hacen `fetch(...)` sin mirar `res.ok`, y cinco tablas
  (`club_posts.author_id`, `clubs.owner_id`, `club_activities.created_by`,
  `club_activity_checkpoints.created_by`, `club_activity_items.added_by`) referencian `auth.users`
  con **ON DELETE NO ACTION**. El borrado rebota, el test pasa en verde y el usuario se queda.
  Medido: de los 62 usuarios `@example.com` de `dev`, los 15 `reporta*` de `social-safety.spec.ts`
  —todos con un `club_post`— llevaban desde el 2026-07-30 pese a que ese spec termina bien.
- **Se barre ANTES de la suite, no se le pide a cada spec que limpie mejor.** Mismo patrón que
  `restoreQaSeed` (#215): reimponer el punto de partida en vez de confiar en que la pasada anterior
  se portara bien. Tocar los ~19 helpers `deleteUser` habría sido más código y seguiría sin cubrir
  el caso del timeout. Queda como issue #806 hacerlo BIEN también dentro de la pasada.
- **La marca de «desechable» para usuarios es el dominio `@example.com`, no el prefijo del nombre.**
  Los 19 `createUser` de la suite firman `<username>@example.com` y ninguna cuenta real usa ese
  dominio (la de `devtest` es de Gmail). El regex de prefijos que proponía la #800
  (`^(it|postauth|postcom)`) encontraba **6** usuarios; el dominio encuentra los **62** que había.
  La cuenta de `TEST_USER_EMAIL` se excluye explícitamente, pase lo que pase.
- **El barrido NO lanza; la semilla SÍ.** Son cosas distintas: correr sobre una semilla desviada
  hace que los tests mientan (#215), así que eso tumba la suite. Que una fila desechable se resista
  es suciedad: se avisa por consola y se sigue. Tumbar la suite entera por eso sería cambiar un
  problema de limpieza por uno peor.
- **Se borran también las referencias polimórficas al catálogo (`posts.anchor_id`,
  `passes.item_id`, `pass_reviews.item_id`, `collection_items.item_id`).** No tienen FK, así que
  nada las arrastra: borrar solo el libro dejaría el post huérfano en el feed de `devtest` — que es
  justo lo que compite con las aserciones que usan `.first()`/`.last()` sobre el feed.
- **Guarda de seguridad reutilizada, no inventada:** el barrido llama a `assertQaUniverse()` antes
  de tocar nada. Escribe con la SERVICE KEY y borra usuarios; si `.env.local` apunta a otro
  proyecto, aborta. Es la misma línea que el repo ya aceptaba para la semilla QA.
- **Trampa de PostgREST que devuelve 200 y cero filas:** entrecomillar el patrón de `like` (el
  reflejo, porque `[E2E]*` empieza por corchete) hace que busque las comillas DENTRO del texto.
  No da error: da éxito vacío, que parece «no había nada que barrer». Sin comillas salen 22/21/5/5,
  los mismos números que el `SELECT` de la issue. Cualquier filtro de barrido se comprueba contra
  un `SELECT` conocido antes de dejarle borrar.
- **Límite asumido:** solo se reconoce el catálogo con prefijo `E2E`/`[E2E]`. Varios specs titulan
  sin prefijo («Estreno dos …», «en curso …») y eso no se puede distinguir de un dato real por el
  título. Ampliar el patrón a ciegas es la clase de limpieza que un día se lleva algo que no debía.
  Queda como issue #807: que los specs nuevos usen el prefijo, no que el barrido adivine.

## 2026-08-25 (tarde) — Los sueltos de seguridad del bloque P2 de la auditoría (S2-08, S2-14, #681, #683)

- **La CSP nace PARCIAL a propósito, y esa es la decisión.** No declara `default-src`,
  `script-src` ni `style-src`: una CSP estricta de scripts exige un `nonce` por petición, y el
  nonce obliga a render dinámico —lo dice el propio doc de Next— que es exactamente lo que
  `cacheComponents` no puede dar (el shell estático se prerenderiza en build, cuando ese nonce
  todavía no existe). Poner `default-src 'self'` sin `script-src` sería peor que no poner nada:
  `script-src` heredaría de él y bloquearía los inline de Next, tirando la app entera. Lo que se
  cierra sin nonce se cierra ya (`frame-ancestors 'none'`, `base-uri`, `object-src`,
  `form-action`); el `script-src` con nonce queda como issue atada a la fase de Cache Components.
- **`upgrade-insecure-requests` se omite**: en `next dev` sobre `http://localhost:3000` haría que
  el navegador intentara subir a HTTPS los recursos propios. HSTS ya cubre el transporte donde
  importa, que es producción.
- **`Permissions-Policy` NO lista `camera`.** El escáner de códigos de barras es el plugin nativo
  de Capacitor y no se ha podido verificar en dispositivo que la política del documento no le
  afecte. No se restringe lo que no se puede probar; un `camera=()` a ciegas es la clase de
  cabecera que rompe una feature de móvil que nadie prueba en el navegador.
- **El arreglo de S2-14 gatea la TRANSICIÓN, no la columna.** El informe proponía «añadir esas
  columnas al trigger o revocarles el UPDATE», y las dos cosas rompen la app: `hydrated_at`,
  `editions_synced_at` y `openlibrary_work_key` las escribe la hidratación perezosa con el cliente
  de la petición de un usuario cualquiera, así que cerrarlas a colaborador reproduce **#699** —la
  hidratación muere con 42501 en silencio y las fichas se quedan sin sinopsis en prod, invisible en
  dev porque allí se prueba con cuentas admin. Lo que se prohíbe es reescribir o borrar un valor ya
  puesto; `null → valor` sigue abierto porque es lo único que hacen los cuatro escritores legítimos.
  Verificado en dev por los dos lados: el `PATCH` que repunta la work key y los dos que ponen las
  fechas a null salen bloqueados, y la secuencia completa de hidratación de un libro y una película
  recién creados pasa igual que antes.
- **Carrera conocida y aceptada:** dos pestañas abriendo a la vez una ficha recién creada — la
  segunda encuentra la columna ya escrita y su UPDATE muere con la excepción del trigger. Los
  cuatro escritores ignoran ese error a propósito desde antes (son best-effort), así que lo único
  que se pierde es un atajo que la primera pestaña ya había ganado.
- **La neutralización de fórmulas del CSV no toca los números.** `String(n)` no puede producir una
  fórmula —un `-5` es un número negativo para la hoja de cálculo, no una expresión— y prefijar un
  apóstrofo a la columna de notas o de relecturas la volvería texto para quien luego quiera
  sumarla. El prefijo defensivo se aplica solo a las celdas de TEXTO que empiezan por
  `= + - @`, tabulador o retorno de carro, que son las que Excel/Sheets/LibreOffice evalúan.
- **El tope de #683 se pone aunque por la vía normal sea inalcanzable.** Las filas sin match salen
  de un parseo ya capado a 3.000, así que ningún usuario puede llegar al guard; pero
  `saveUnmatchedBatch` es un **Server Action**, invocable a mano con el lote que se quiera. El
  criterio del repo ya era ese en `commitImportBatch` (mismo tope, misma razón).
- **Las cabeceras se defienden con un e2e, no con una revisión de `next.config.ts`.** Una
  regresión aquí no se ve en pantalla y el bloque convive con imágenes y Cache Components en el
  mismo fichero. `e2e/cabeceras-seguridad.spec.ts` afirma la propiedad sobre la respuesta real y no
  pide login, así que sigue verde sin cuenta de pruebas.

## 2026-08-25 (noche) — Los tres rojos crónicos de `main` (#731, #744, #805): los tres diagnósticos estaban mal

Los tres llevaban semanas en la suite y **ninguno era lo que decía su issue**. Lo que se lleva de
aquí, antes que cualquier detalle: **un rojo que sobrevive a varias sesiones deja de leerse como un
fallo y pasa a leerse como ruido**, y entonces tapa al siguiente. Los tres se cierran corrigiendo el
diagnóstico, que es lo que pide AGENTS.md.

- **#731 — dos diagnósticos falsos encadenados, y la causa era que la tarjeta no existe.** El
  primero («el feed filtra los `episode_watches` sin `pass_id`») ya se sabía falso: el feed lee
  `posts`. El segundo, el del `fixme` («los posts con `created_at` atrasado no llegan al feed»), es
  un **síntoma con causa sana**: Inicio pide los `pageSize + 1` = 21 posts más recientes de
  devtest ∪ seguidos y recorta antes de agrupar, así que sembrar con fechas atrasadas 1-3 días
  compite con la actividad real de `dev` —36 posts más nuevos que 2 días el día de la medición— y
  pierde. **Al arreglar la siembra (minutos en vez de días) aparecen cuatro tarjetas, no una
  agrupada: `group-feed-entries.ts` no lo llama nadie desde la migración a `posts`.** El spec
  afirmaba un producto retirado. Se borra; el agrupado vuelve con #555 y el módulo muerto queda en
  #814.
- **Regla para los e2e del feed, que es lo reutilizable:** en la cuenta compartida **no se siembra
  con fechas atrasadas**. La primera página del feed es un ranking contra la actividad real de
  `devtest`, o sea contra algo que cambia cada semana; un test que depende de eso no falla por lo
  que dice que prueba. Fechas de ahora, separadas por minutos.
- **#744 — el comando de repro ERA el bug.** `pase-hub.spec.ts` entero sale 8/8. «Regla 2» vive en
  un `describe.serial` y hereda `bookId` de «Regla 1»; correrla con `-g` deja fuera a su
  predecesora, el test navega a `/libro/?tab=log` y el fallo sale 20 s después como «no encuentro el
  botón Leyendo» — un síntoma que no nombra la causa, y que costó cuatro corridas y una acusación al
  producto. **El arreglo es la guarda `requiereLaRegla1()`**, no un cambio de producto: falla en
  124 ms diciendo exactamente qué pasa. Una dependencia entre tests que solo vive en un comentario
  del `describe` es una trampa; si es real, que la imponga un assert.
- **#805 — se borra el spec del splash.** El overlay se retiró en #446 y `src/components/splash` no
  existe. El test que MÁS razón tenía para irse era el que estaba en verde: afirmaba `toBeHidden()`
  sobre un elemento inexistente, o sea que pasaba sin probar nada.
- **F1-017 («migraciones fantasma») se declara CADUCADO, no pendiente.** Comprobadas una a una las
  88 funciones de `pg_proc` de dev contra `supabase/`: ninguna sin definición en el repo. Los cinco
  RPC que la fase 5 daba por perdidos se rescataron con el juego de #674; las tres que no están en
  `migrations/` viven en `schema-baseline.sql`. La comprobación cubre **funciones**, no policies ni
  grants — se dice el límite para que nadie lea de aquí más de lo que se midió.

## 2026-08-25 (noche, 2) — El landmark `<main>` vive en el armazón, no en cada página (#816)

- **Un `<main>` en `AppShell`, y ninguno en las páginas.** El hallazgo F4-023 era «faltan 15 de 17
  `<main>`», y la lectura fácil es «pon el que falta en cada página». Se hace al revés: el landmark
  sube al armazón —que ya envuelve `{children}` en un `<div>`— y los **cuatro** `<main>` de página
  (estadísticas ×2, género, notas) bajan a `<div>`. Las razones son dos y la segunda es la que
  manda: (1) arregla las 17 rutas de una vez, y (2) **la siguiente ruta que se cree lo tiene sin que
  nadie se acuerde.** Un requisito de a11y que hay que repetir en cada página nuevo es un requisito
  que se pierde — la prueba es que se perdió 15 veces.
- **O uno o el otro, nunca los dos.** Dos `<main>` anidados son otra violación de axe
  (`landmark-one-main`), así que el cambio no se puede partir en dos PR: subir el landmark y quitar
  los cuatro de página es un solo movimiento.
- **El skip-link no lleva dependencia nueva, y el test tampoco.** El anillo de foco ya lo pone la
  regla global `:focus-visible` de `globals.css`, así que el enlace solo declara `sr-only
  focus:not-sr-only`. Y la verificación **no añade axe al repo**: las dos reglas que importan se
  escriben como aserciones normales —«exactamente un `<main>` con `id="contenido"`» cubre a la vez
  el caso de cero landmarks y el de dos anidados, y el orden de tabulación se comprueba con un `Tab`
  desde la carga—. Meter una dependencia de auditoría para tres asserts habría sido pagar mucho por
  poco.
- **`getTranslations` en el armazón NO saca las rutas del prerender.** Era el riesgo real del
  cambio: `AppShell` está escrito a propósito para no esperar a nada (#435), y el skip-link necesita
  su cadena traducida. Medido contra el build de producción antes y después —`prerender-manifest`,
  **50 rutas prerenderizadas las dos veces, ninguna perdida**—; la configuración de next-intl de
  este repo no toca `cookies()` ni `headers()`, y por eso sale gratis. Si algún día el locale pasa a
  depender de la petición, esto deja de ser cierto y el skip-link tendría que ser cliente.
- **Lo que queda fuera, dicho a propósito:** `_global-error` se sirve sin `<main>` porque no pasa
  por el layout raíz (es el default de Next, el repo no tiene `global-error.tsx`). No es ninguna de
  las 17 rutas de la auditoría y no se toca.

## 2026-08-25 (noche, 3) — Contraste: uno de los dos tokens no se arregla con un valor (#815)

- **El hallazgo F4-022 eran dos tokens con DOS arreglos distintos, no uno repetido.** La auditoría
  proponía «oscurecer `--muted-foreground` y reclasificar los usos de `--foreground-faint`» como si
  fueran dos versiones del mismo retoque. Medidos, no lo son.
- **`--muted-foreground`: cambia el valor, y solo en claro.** De `#877e70` (3,41:1 sobre
  `--background`) a **`#6b6255`** — 5,11:1 sobre `--background`, 5,90 sobre `--surface`, 4,71 sobre
  `--surface-muted`, 4,21 sobre `--surface-3`. Con 836 usos, esa línea sola es la mayor parte del
  hallazgo. **En oscuro NO se toca**: medido, `#a99e8c` ya daba de 4,61 a 6,53 y pasa AA en los tres
  fondos. La issue daba el modo oscuro por «sin medir»; queda medido.
- **`--foreground-faint`: NO se puede arreglar subiendo el valor, y esto es lo nuevo.** Sobre papel
  (`#f3ece1`), cualquier color que alcance 4,5:1 cae en **L\* 42**, que es exactamente donde queda
  `--muted-foreground` (L\* 42,0 contra 42,6). O sea: el color «arreglado» es indistinguible de
  muted, y el peldaño que justifica que el token exista desaparece. **Un sistema de cuatro pesos de
  texto sobre papel no cabe entero por encima de AA.** Así que el arreglo no es retocarlo: es
  **sacarlo del texto**.
- **Regla mecánica en vez de juicio caso a caso.** Los 59 `text-foreground-faint` pasan a
  `text-muted-foreground`; los 3 `bg-foreground-faint` se quedan. Se eligió la regla por la forma,
  no por «esto informa y esto decora», porque esa clasificación es opinión y no sobrevive al
  siguiente que edite el fichero. Los tres supervivientes son dots `aria-hidden` con el estado
  escrito al lado, así que WCAG 1.4.11 no les aplica y no hace falta subirles nada.
- **Lo que esto le cuesta al diseño, dicho claro:** la app pierde un peldaño de gris. Los rótulos
  mono de 9-11 px (fechas, captions, ejes de gráfica, subtítulos) pasan de L\* 65 a L\* 42 y se ven
  bastante más oscuros. Es un cambio visible en toda la app y es el precio de AA — si algún día se
  quiere recuperar la jerarquía perdida, hay que hacerlo **sin color** (tamaño, peso, mayúsculas),
  no reinventando un gris claro.
- **Los números viven en un test, no en un comentario.** `src/app/contraste-tokens.test.ts` lee
  `globals.css` y comprueba los ratios en los **tres** bloques de tema (`:root`, `.dark` y el
  `@media prefers-color-scheme`, que es el defecto de quien no toca el interruptor), y falla si
  reaparece un `text-foreground-faint`. Duplicar los valores a mano en la doc es justo lo que dejó
  pasar el fallo original de `mark-accent`.

## 2026-08-25 (noche, 4) — Los párrafos son del autor: dónde se preserva un salto y dónde se recorta

- **Tres fallos distintos con el mismo síntoma.** «Escribo dos párrafos y sale un ladrillo» tenía
  tres causas independientes, y por eso se arreglan en tres sitios: (a) `RichTextView` pintaba una
  línea por `<span class="block">`, y una línea VACÍA no genera caja de línea — altura 0, párrafos
  pegados; (b) las reseñas (`MentionText`) no llevaban `whitespace-pre-line`, así que el HTML
  colapsaba TODOS sus saltos a un espacio; (c) `/post/[id]` reusaba el extracto de 200 caracteres
  del feed. Ninguno se ve arreglando otro.
- **`whitespace-pre-line`, no `pre-wrap`, para prosa de textarea.** Preserva los saltos (todos,
  también los seguidos) y sigue colapsando espacios y tabuladores. Es lo que se quiere con texto
  pegado desde otro sitio: se respeta la intención del autor sin heredar su sangría.
- **La clase vive en el componente de texto, no en cada llamador.** `RichTextView` se lleva
  `whitespace-pre-line break-words` dentro. La versión anterior dependía de que cada tarjeta se
  acordara, y tres se habían olvidado del `break-words` (una URL larga desbordaba). `MentionText`
  sigue siendo un primitivo inline y lo pone el llamador: se usa dentro de `<p>` con estilos
  propios y meterle una caja de bloque cambiaría el layout de quien lo use en línea.
- **El extracto es una decisión del FEED, no del dato.** `resolvePostDrafts` gana un `fullBody`:
  el feed y los mini-cards de contexto siguen recortando a 200 caracteres; `getPostEvent`
  (`/post/[id]`) sirve el texto entero. Antes la ruta propia del post —el sitio al que lleva
  «leer más» de facto— cortaba igual que el feed, y como **ninguna tarjeta tiene un «ver más»**,
  una reseña larga no se podía leer entera en ningún sitio de la app.
- **El «ver más» en la tarjeta del feed queda fuera a propósito** (issue aparte): es diseño, no
  arreglo, y el corte deja de ser un callejón sin salida en cuanto la ruta del post sirve el texto
  completo.
- **La cobertura tiene que medir GEOMETRÍA.** `e2e/texto-multilinea.spec.ts` mide con un `Range`
  dónde cae el segundo párrafo respecto al primero: con la línea en blanco pintada cae dos líneas
  más abajo, sin ella una. El texto es idéntico en los dos casos, así que sin motor de layout no
  hay nada que aseverar — un unitario no puede distinguirlos.

## 2026-08-25 (noche, 5) — El hito social lo publica la máquina, no cada llamador (#824)

- **Anula la regla anterior**, escrita en `autopost.ts` y en `manage-actions.ts`: «Autopost de hito:
  SOLO aquí (gesto deliberado del usuario en la ficha). NUNCA dentro de `applyTransition`, que corre
  también en import/quick-add/bulk». Se sustituye por: **la máquina publica por defecto y quien no
  deba publicar pide `silent`**.
- **El motivo de la regla vieja no existía.** Verificado: la importación **no pasa por la máquina** —
  `src/lib/import/commit-row.ts` inserta en `passes` con `status:'completed'` directamente, y
  `applyTransition` no aparece en `src/lib/import/`. Y quick-add, alta y «seguir» solo piden
  `planned`, para el que `milestoneFor` devuelve `null`: son inertes por construcción, no por la
  regla. O sea, protegía de una inundación que no podía ocurrir.
- **Lo que sí causaba: tres caminos mudos.** Un pase llega a `completed` por cuatro sitios, y solo
  uno publicaba. Se olvidaban el auto-cierre por última página (`sessions/actions.ts`), el Select de
  estado de la propia hoja de sesión, y el último episodio de una serie (`series/episode-actions.ts`).
  Sin post no hay tarjeta: **la reseña escrita a continuación no llegaba al feed de nadie**. Como una
  película solo se cierra desde la ficha, el fallo se leía como «las reseñas de libros no salen».
- **Por qué la máquina y no parchear los tres.** «Todo cambio de estado pasa por la máquina» ya era
  invariante del proyecto, así que `applyTransition` es el único punto por el que pasan todos los
  caminos — incluido el que se añada mañana. Parchear llamadores conserva la forma del fallo:
  se pasó de 1 camino a 4 y se olvidaron 3.
- **El defecto de la bandera es la mitad de la decisión, y va al revés de lo cómodo.** Publica salvo
  que se pida `silent`. Si fuera opt-in, un llamador olvidado **callaría en silencio** — que es
  exactamente cómo se perdieron tres caminos durante meses. Al revés, un llamador olvidado publica de
  más: se ve, se nota y se corrige. Hoy el radio de eso es cero (los administrativos solo piden
  `planned`), y aun así se marcan `silent` explícitos en alta, quick-add unitario y quick-add en
  bloque para que la intención esté escrita en la llamada.
- **No cambia cuándo publica el camino que ya funcionaba**: la condición sigue siendo
  `outcome.kind === "done"`, la misma que aplicaba `updateStatus`. Este cambio añade caminos, no
  reglas. Y `askResume` (que no escribe nada) sigue sin publicar: un hito de algo que no ha pasado
  sería mentira.
- **La cobertura es una tabla, no un caso.** `apply-transition.test.ts` fija el contrato del ejecutor
  (publica por defecto, calla con `silent`, no publica en `askResume`) y los tests de cada llamador
  fijan que no silencian lo que es un gesto del usuario. Es lo único que impide que el quinto camino
  vuelva a caerse por el mismo agujero.

## 2026-08-26 — Los avances no son material de descubrimiento

- **El raíl social de `/post/[id]` deja de proponer AVANCES** (`posts.kind = 'progressed'`), en sus
  dos bloques: «Más de {usuario}» y «Más sobre la obra».
- **Por qué.** Un avance es un latido de lectura, no una pieza de conversación: quien lee a ratos
  genera decenas sobre la MISMA obra. Y el ranking de `related_posts_by_author` premia justamente
  «misma obra» (+2), así que los avances del propio autor sobre el ítem que ya estás mirando
  copaban el bloque — un módulo de descubrimiento que solo descubría más de lo mismo.
- **Dónde vive el filtro, y por qué en dos sitios.** «Más de {usuario}» sale de una RPC, así que va
  en SQL (`20260879_related_posts_by_author_sin_avances.sql`, `create or replace` con
  `and p.kind <> 'progressed'`): si se filtrara en TS, el `limit` de la función contaría candidatos
  que luego se tiran. «Más sobre la obra» es una consulta directa a `posts` y lleva su `.neq`.
  Además `getPostContext` filtra los drafts en TS como segundo cinturón, porque el ledger de
  migraciones NO prueba qué función corre el entorno al que apunta la app.
- **Lo que NO se tocó.** Los avances siguen apareciendo en el feed y en el perfil; esto solo cambia
  el raíl de recomendación. Tampoco se tocaron los `watched` (episodios), que sí son una unidad de
  conversación aunque también se repitan sobre un mismo ítem — si algún día molestan, será otra
  decisión, no un descuido de esta.
- **Cobertura.** `e2e/post-layout.spec.ts` siembra los dos avances en la posición MÁS favorable
  (misma obra que el post visto, los más recientes) y exige que no salgan, con un pensamiento de un
  tercero como control positivo para que el test no pase por tener el raíl vacío.
## 2026-08-26 — El alta manual de catálogo vuelve por RPC (cabo suelto de #674)

- **El arreglo NO fue devolver el `grant insert` sobre `books`/`movies`/`series`.** Era el
  cambio de una línea y deshacía la pieza central de #674: el INSERT directo es justo lo que
  permitía a cualquier `authenticated` escribir `title`/`synopsis`/`director` inventados en un
  catálogo que ven todos. Se paga una migración más y una RPC nueva
  (`register_manual_catalog_item`) para que la única forma de que nazca una obra siga siendo una
  función `SECURITY DEFINER` que valida.
- **Y tampoco fue reutilizar `register_catalog_item`.** Esa RPC nace shells a partir de un id
  externo, y el alta manual no tiene ninguno: forzarla habría significado inventar un
  `openlibrary_work_key` falso o admitir canónicos en la puerta de alta automática, que es
  exactamente lo que #674 cerró. Son dos altas con contratos distintos y se quedan como dos
  funciones distintas.
- **El rol se comprueba en la base de datos, no solo en la server action.** Hasta hoy
  «colaborador+» vivía en dos sitios de JS (el guard de `page.tsx` y el `hasMinRole()` de la
  acción) y en ninguno de la base. Con el insert directo eso era discutible; con una RPC
  `SECURITY DEFINER` —que escribe como owner y por tanto **se salta RLS**— deja de serlo: si la
  única barrera fuera JS, cualquiera con sesión podría llamar a la RPC por REST y crear obras.
  El check de JS se conserva, pero para dar un error legible, no para proteger.
- **El error de la base deja de tragarse en silencio.** `if (error) return { error: "generic" }`
  sin un `console.error` es lo que hizo que esta regresión sobreviviera meses: producción
  llevaba el 42501 en cada intento y no había ni una línea de log. La regla que sale de aquí:
  un error de base que se traduce a un mensaje genérico se registra ANTES de traducirlo.
- **`revoke ... from public` no cierra a `anon`, y el escape se arregla solo en la función
  nueva.** Supabase concede `execute` a `anon`/`authenticated` por `ALTER DEFAULT PRIVILEGES` al
  crear la función: es un grant explícito por rol, así que revocar a `PUBLIC` lo deja intacto.
  `register_catalog_item`/`_bulk` arrastran ese cabo suelto y `anon` conserva `execute` sobre
  ellas en los dos entornos. Aquí se corrige solo la función nueva y lo demás se va a la issue
  #831: es inofensivo hoy (las tres cortan por `auth.uid() is null`) y meterlo en este cambio
  mezclaría dos diagnósticos en un diff que ya toca esquema en producción.
- **La cobertura era el agujero de verdad, no el permiso.** #674 se desplegó con verificación
  manual de sus propios caminos y con un e2e (`catalogo-server-authoritative.spec.ts`) que cubre
  el alta por búsqueda; `/buscar/manual` no tenía ningún test, así que nada se puso rojo. El
  arreglo incluye `e2e/alta-manual.spec.ts`, y se comprobó que **falla** con la RPC revocada
  antes de darlo por bueno.

## 2026-08-26 (2) — La etiqueta del tier manda sobre el layout de la fila

Reportado mirando la app en móvil: en una tierlist con niveles con nombre («Perezón histórico»,
«Ni fu ni fa (como dirían los entendidos)») se leía media palabra. Y, aparte, a 34×51 px no se
distinguía una portada de otra.

- **La columna de color de 44 px era una suposición sobre el contenido, no un dibujo.** El mockup
  Paper enseña una tierlist S/A/B/C/D, y de ahí salió un ancho fijo con `font-serif text-xl`. Pero
  la etiqueta es un campo LIBRE del asistente (`TierlistFields`), así que el ancho fijo solo era
  correcto para el ejemplo del mockup. Medido a 360 px, «Perezón histórico» pedía 67 px y «Ni fu ni
  fa…» 81 px en una caja de 44: el `overflow-hidden` de la fila hacía el resto.
- **La decisión es del TABLERO, no de la fila** (`layoutForTiers`, en `tierlist-types.ts`). Si
  alguna etiqueta pasa de tres caracteres, TODAS las filas pasan a banda de color superior y las
  portadas debajo; si ninguna lo pasa, todas conservan la columna del mockup. Mezclar los dos
  dibujos en el mismo tablero se lee como un fallo de maquetación, no como una decisión — por eso
  no se decide etiqueta a etiqueta.
- **Vive en el módulo plano y no en el componente** para poder probarla sin montar dnd-kit en el
  entorno `node` de vitest (`tierlist-layout.test.ts`).
- **Las portadas suben a 44×66 y la seleccionada CRECE (×1,6 ≈ 70×106).** Agrandar la miniatura a
  secas obliga a elegir entre ver la portada y ver el tablero; el zoom sobre la que ya hay que
  tocar para colocarla no cuesta ni un control nuevo ni ancho de pantalla. En tableros ajenos
  (solo lectura, sin selección) el mismo zoom va en `hover`/`focus-visible`.
- **Crece con la propiedad nativa `scale`, no con `transform`.** dnd-kit escribe `transform` en el
  `style` en línea durante el arrastre y machacaría cualquier escala puesta ahí. Consecuencia que
  hay que respetar: la portada se dibuja FUERA de su caja, así que ninguna fila del tablero puede
  llevar `overflow-hidden` — el redondeado de la columna/banda de color se declara en el propio
  hijo (`rounded-l-[9px]` / `rounded-t-[9px]`).
- **La cobertura mide rectángulos, no texto** (`e2e/club-tierlist-movil.spec.ts`, 360 px). Se
  comprobó que **falla** contra el código anterior («se sale de su fila» para las dos etiquetas
  largas) antes de darlo por bueno. Cubre también el camino contrario: con S/A/B la columna de
  44 px tiene que seguir ahí.

## 2026-08-26 (3) — La retícula de la tierlist es un índice; la hoja es donde se ve la obra

Continuación de la entrada anterior, con el tablero ya arreglado a 360 px. Dos peticiones que
resultaron ser la misma decisión.

- **Agrandar la miniatura no era la respuesta.** «A 44×66 aún cuesta reconocer la portada» y
  «quiero poder ampliarla» empujan en la misma dirección, pero subir el tamaño de la retícula
  obliga a elegir entre ver la obra y ver el tablero: a 360 px cada 10 px de portada son una
  columna menos. La retícula pasa a 56×84 y se queda ahí — es un ÍNDICE, no un escaparate — y
  tocar una portada abre una hoja donde la obra se ve grande (46vh), con su tipo y su título
  escritos. Reconocer una obra deja de depender de la resolución de una miniatura.
- **Los botones de tier se mudan a la hoja.** Vivían en una fila al pie del tablero: obligaba a
  mirar arriba (qué seleccioné) y tocar abajo (dónde va), y con la portada diminuta ni siquiera se
  sabía lo primero. Ahora el nivel se elige junto a la portada que se está colocando, y elegirlo
  cierra la hoja. La fila del pie desaparece; queda solo el rótulo «Toca una portada para
  colocarla», que es lo único que aportaba cuando no había nada seleccionado.
- **El nivel actual se marca con `aria-pressed`, no deshabilitándolo.** Deshabilitar el nivel donde
  ya está el ítem le quita al lector la única pista de dónde estaba si se equivoca de destino.
- **Cerrar la hoja deselecciona, y volver a tocar la portada también.** «Seleccionado» ya no es un
  estado que sobreviva a la interacción: o colocas, o cierras. Antes una portada se quedaba marcada
  indefinidamente sin decir para qué.
- **En tableros ajenos es la misma hoja sin botones.** El gesto significa lo mismo en los dos
  tableros y no te saca de la actividad sin querer; el salto a la ficha sigue ahí como enlace
  explícito dentro de la hoja.
- **El guardia de navegación de la hoja compara la RUTA, no un booleano.** El patrón copiado de
  `sheet-shell.tsx` (`if (!navGuard.current) { navGuard.current = true; return; }`) hacía que la
  hoja no llegara a verse nunca en `next dev`: el efecto se invoca dos veces con las mismas
  dependencias (StrictMode) y la segunda pasada encontraba el guardia puesto y cerraba la hoja
  recién abierta. Y `showModal()` se llama solo si el `<dialog>` no está ya abierto, que es el
  idioma del resto del repo. Lo mismo puede afectar al editor de sagas: issue #839.

## 2026-08-26 (4) — La columna del tier vuelve, con dos anchos; la retícula pasa a grid fluido

Rectifica la entrada (2) de hoy. La banda superior resolvía el recorte pero cambiaba el dibujo del
mockup por otro, y no convencía. Dos cambios, uno por cada mitad del problema.

- **La columna de color vuelve, con DOS anchos** (`tierColumnWidth`): 44px con el serif del mockup
  para S/A/B/C/D, y 84px con rótulo mono pequeño y envuelto en cuanto un nivel tiene nombre. El
  error original no era la columna: era que su ancho fuera **uno solo** para un campo de texto
  libre. La banda queda descartada.
- **El ancho lo decide el TABLERO, no la fila.** Con el ancho por fila, las portadas de cada tier
  arrancarían en una vertical distinta y la retícula dejaría de leerse como una tabla. Es la misma
  razón por la que la decisión anterior también era por tablero, aunque el resultado sea otro.
- **Las portadas pasan de `flex-wrap` con ancho fijo a un grid de columnas fluidas**
  (`repeat(auto-fill, minmax(48px, 1fr))` + `aspect-[2/3]`). Con el flex, el sobrante de cada línea
  se quedaba a la derecha como hueco muerto — que es lo que se veía y lo que se pidió arreglar.
  Ahora las que caben se reparten el ancho exacto.
- **Coste aceptado y medido:** con la columna ancha, en la fila de un tier caben 4 portadas de
  52×78 a 360px; en la bandeja «sin clasificar», que no tiene columna, caben 5 de 57×86. La misma
  portada se dibuja un 10% más pequeña dentro de un tier que en la bandeja. Es el precio de
  recuperar la columna: esos 84px salen del ancho de las portadas, y no hay forma de tener las dos
  cosas a 360px.
- **El rótulo de cuatro líneas puede dejar huérfano el último trozo** (el ")" de "…los
  entendidos)"). `text-wrap: balance` NO lo arregla aquí — probado: la caja es un flex container y
  el reparto no llega al texto del `<span>`. Se deja así: se lee, que era el requisito.

## 2026-08-26 (5) — Los tiers van pegados: son una tabla, no tres tarjetas

Cambio de forma sobre la entrada (4). Cada fila era una tarjeta con su borde, su redondeo y 8px de
aire hasta la siguiente; las tres columnas de color quedaban como tres bloques sueltos en vez de
como la escala continua que es una tierlist.

- **El borde y el redondeo suben al contenedor del tablero**, y cada fila solo pone su línea de
  separación (`border-b`, que la última no gasta). Así entre tier y tier hay UNA línea, no dos
  bordes pegados, y las columnas de color forman una sola franja continua.
- **El `overflow-hidden` vuelve, pero al contenedor**, que es lo que recorta las esquinas
  redondeadas de las columnas de color de la primera y la última fila. Es seguro justamente porque
  la etiqueta ya no depende de él: con la columna de 84px el rótulo cabe envuelto, y el e2e mide
  que no se sale ni de su caja ni de su fila.
- **El realce de «soltando aquí» pasa de borde a `outline`.** El borde ahora lo comparten dos
  filas, así que cambiarle el color a una se lo cambiaba a su vecina; un `outline` no ocupa sitio
  ni desplaza nada.

## 2026-08-26 — Notas de voz como comentarios

- **Nota de voz = comentario (3 columnas), no tabla nueva.** `audio_path`/`audio_duration_ms`/
  `audio_peaks` en `comments`, con CHECK texto-XOR-audio. Todo el aparato social se hereda
  gratis: hilos, spoiler, fijado, reacciones, notificaciones, RLS de bloqueos, `report_comment`.
  Construir una tabla `voice_notes` aparte habría duplicado ese aparato entero solo para
  distinguir un tipo de cuerpo.
- **Bucket privado + URL firmada de 1 h, primer uso de `createSignedUrls` en el repo.** Sin
  policies sobre `storage.objects` — ni SELECT ni INSERT para `anon`/`authenticated`, solo
  service-role. La reproducción respeta bloqueos y privacidad exactamente igual que el
  comentario que la contiene, porque solo se llega al audio firmando su URL al renderizar el
  hilo, nunca por acceso directo al objeto.
- **Los frenos (3 por hilo, no consecutivo, 20/día) viven en la server action, no en un
  trigger** — a diferencia del tope de reacciones, que sí vive en trigger. La diferencia es que
  `addVoiceComment` es la ÚNICA vía de escritura de una nota de voz (no hay upsert directo desde
  cliente contra `comments` con audio), y los frenos consultan agregados por usuario
  (`count`/`gte created_at`) que un trigger de fila no puede mirar sin una consulta extra por
  INSERT; hacerlo en la action evita esa vuelta y mantiene la lógica junto a la validación de
  tamaño/duración/mime que de todos modos vive ahí.
- **Audio inmutable: sin `grant update` en las 3 columnas de audio.** Una nota de voz publicada
  no se edita (el MVP no edita audio, spec §9); igual que `passes.dropped_reason*`, un hueco de
  UPDATE es intencionado y queda documentado en DRIFT-CHECK superficie 6, no un olvido.
- **Path de Storage `<user_id>/<uuid>.<ext>`, desviación deliberada de la spec** (que pedía
  `<comment_id>.<ext>`): el `id` del comentario no existe hasta el INSERT y la secuencia manda
  subir el objeto ANTES (validar → subir → insertar; si el insert falla, se borra el objeto).
  Un `uuid` fresco da la misma garantía de no-colisión sin depender de un id que aún no existe.

## 2026-08-26 (6) — El SW solo guarda documentos que el servidor no marque como personales (#680)

**Contexto.** El service worker (v3) guardaba en Cache Storage el HTML de TODA navegación con
éxito como salvavidas offline, también las autenticadas, y nada lo purgaba al cerrar sesión. En
un dispositivo compartido y sin red, otra persona podía recibir el HTML privado de la cuenta
anterior (issue #680).

**Decisión, en dos cinturones:**

1. **La cabecera del servidor decide qué documento es cacheable, no una lista de rutas.**
   `swCacheableDocument(ok, cacheControl)`: solo se guarda un documento con éxito cuyo
   `Cache-Control` no lleve `no-store` ni `private`. Next sirve toda página dinámica (las que
   leen sesión) con `no-store`, así que esa cabecera ES la línea entre «HTML igual para todos»
   y «HTML de una cuenta». Consecuencia medida contra el build de producción: **hoy ningún
   documento entra en caché** (el layout raíz lee sesión y hasta `/login` sale `no-store`), y
   la navegación offline degrada a la página `/offline` genérica (pre-sembrada en `install`,
   que no mira cabeceras). Es el comportamiento que pedía la issue, y si mañana una ruta pasa a
   ser de verdad estática-cacheable, se cachea sola sin tocar el SW.
2. **El logout purga el caché entero y re-siembra `/offline`.** `logout-button` manda
   `postMessage({type:"purge-caches"})` fire-and-forget (el SW sobrevive a la navegación del
   logout); el SW borra `CACHE_NAME` y vuelve a añadir `/offline`. No se distingue documentos
   de estáticos: los estáticos con hash se re-cachean solos al siguiente uso.

**Además:** bump a `biblioshare-v4` para que `activate` tire las copias privadas que ya están
en disco de usuarios reales (mismo mecanismo que el v2→v3 de 2026-07-16), y evict de la copia
vieja de una URL cuando su respuesta fresca llega marcada personal. Cubierto por
`sw-strategy.test.ts` (5 casos nuevos sobre el fichero real en vm) y el e2e opt-in
`e2e/sw-privado.spec.ts` (build de producción: nada autenticado en caché + purga tras logout).

## 2026-08-26 (7) — El barrido de `instant = false` termina en 18 opt-outs deliberados (#476)

**Contexto.** El codemod de la Fase 4 (#448) puso `export const instant = false` en los 57
segmentos para dejar el build en verde al activar `cacheComponents`. El barrido de #476 (lotes
1–4, PRs #858/#859/#860/#861) lo retiró de las 42 rutas con tráfico, priorizadas por el
baseline: cada una quedó con boundary (`loading.tsx` o página síncrona + `<Suspense>`) y
esqueleto que reserva alturas. `/notas`, `/sagas` y `/login` pasaron de `ƒ Dynamic` a
`◐ Partial Prerender`.

**Decisiones que fija esto:**

1. **La validación de shell estático queda activa para toda la app** desde que el layout raíz
   perdió su `false` (lote 1): un `false` en la raíz la apagaba ENTERA (doc `instant.md`,
   «Disabling static shell validation»). Toda ruta nueva sin opt-out propio debe producir shell
   no vacío o su build falla — es la red que el codemod había desconectado.
2. **Las 17 pantallas de gestión/editores conservan el opt-out a propósito** (acta #862):
   admin, ajustes, cuenta, importar, onboarding, sagas/nueva, buscar/manual, editores de saga y
   la ruta interceptada del modal de sesión. No es deuda: es lo que planificó la Fase 5.
3. **`instant = false` no es un opt-out de PPR** (medido en #514): retirarlo de rutas con
   `notFound()` no cambia la semántica del 404 en producción (ya era blando). La única
   excepción operativa es `/genero/[slug]`, cuyo e2e asevera 404 duro: queda con opt-out hasta
   que #468 decida (anotado en #857).
4. **Regla nueva para e2e**: con la metadata streameada, Next pinta el `<title>` dentro del
   `<body>` — los `getByText` laxos que casen el título de la página rompen por strict mode
   (arreglado `navegacion-anonima:27` con `exact: true`).

## 2026-08-27 (1) — El CTA del pase vive en las DOS caras de la ficha, y un primario por vista deja de ser aspiración

**Contexto.** La crítica de diseño de Inicio, Colección y la ficha (snapshots en
`.impeccable/critique/`) midió lo mismo en las tres: a 390 px, la app no tiene acción primaria
donde `PRODUCT.md` dice que se juega el producto. En la ficha, con pase abierto, había **cero
elementos con fondo de acento y caja visible** en las tres pestañas — el raíl que llevaba el CTA
es `hidden lg:block`. La asimetría era la mala: la obra que NO tienes sí pintaba su terracota
(«Seguir»); la que estás leyendo, no. En Colección, la pantalla que se llama «Mi Biblioteca» no
ofrecía ninguna forma de añadir nada en cuanto tenías una obra. Y en el arranque en frío de
Inicio se pintaban TRES primarios naranjas a la vez, ante quien no tiene ni idea de por dónde
empezar.

**Decisiones que fija esto:**

1. **El CTA del pase es de las dos caras, no del raíl.** `HeroStatusOrFollow` acepta
   `ctaHref`/`ctaLabel` y, con pase activo, pinta la píldora de estado **y** el CTA. Los valores
   son los mismos que ya recibía `ItemRailActions` en las tres rutas, así que no hay dos fuentes
   de verdad: si cambia el destino, cambia en la página y las dos caras lo heredan. La forma sí
   difiere a propósito — píldora en el hero (comparte hueco con «Seguir» y con la píldora de
   estado, y lo que se pulsa es píldora), caja de 10 px en el raíl, que es su lenguaje.
2. **Un primario por vista se aplica al ARRANQUE EN FRÍO, no solo al estado cálido.** El único
   naranja del Inicio vacío es el de la columna personal: fijar una meta o seguir gente no valen
   de nada sin obras que contar. `stats-welcome` y el vacío de `feed-list` bajan a `secondary`.
   Mismo criterio en Colección: la alta va en primario en la cabecera y el botón del estado vacío
   de la rejilla baja a `secondary`, porque es la misma acción 200 px más arriba.
3. **La acción de alta de la biblioteca vive en la cabecera de página**, no solo dentro del
   estado vacío: en las tres pestañas y sin depender del scroll (la rejilla mide 23.062 px en
   móvil). Término del glosario: «Añadir obra», no «ítem».
4. **Los glifos Unicode no hacen de iconos.** El `+` del CTA del raíl pasa a `PlusIcon` del set
   propio. Un carácter de texto ni hereda el trazo de 1.8 ni renderiza igual entre plataformas.

**Lo que NO decide esto.** Inicio sigue sin primario en estado **cálido** (la tarjeta destacada
ofrece «Sesión» y «Registrar», ninguno en acento). Cuál de los dos merece el naranja —o si la
respuesta correcta a «¿Qué has disfrutado hoy?» es un tercer botón— es una decisión de producto
que no se cuela en un arreglo de consistencia. Queda como issue.

## 2026-08-27 (2) — El 100 % se reserva para el final alcanzado, y un pase que llega al final tiene salida

**Contexto.** Segunda incidencia P1 de la crítica de Inicio. La tarjeta destacada decía
«Pág. 668 / 669», «100 %» y «En curso» a la vez, y sus dos únicas acciones eran «Sesión» y
«Registrar». `Math.round((668/669)*100)` da **100**: un pase al que le quedaba una página se
anunciaba como completo. La interfaz preguntaba «¿Qué has disfrutado hoy?» y **no tenía botón
para la respuesta más probable** —«lo he terminado»—; mientras tanto, el feed de al lado mostraba
el mismo título como FINALIZADO. La pantalla se contradecía a sí misma en el mismo golpe de
vista, en el instante de mayor atención, y quien lo veía no podía saber si su registro se guardó.

**Decisiones que fija esto:**

1. **Un porcentaje de progreso nunca redondea hacia arriba hasta 100.** El 100 se RESERVA para
   `current >= total`; por debajo se trunca a 99 como mucho, y no baja de 1 habiendo empezado.
   La regla no es nueva —ya la aplicaban `libraryPercent` (`derive-person-works.ts`) y
   `deriveWorkProgress` (`people/work-progress.ts`)—; lo que faltaba era un sitio único donde
   vivir. Ahora es `passPercent`, en `src/lib/library/progress.ts`, al lado de `getProgress`.
   Lo usan el destacado de Inicio y su mini, el raíl de libro y serie, la barra del pase de la
   ficha y los dos generadores de eventos de feed. **Trunca en vez de redondear en todo el
   tramo**: el cursor no debe adelantar al lector en ningún punto, no solo al final.
2. **Un pase que llega a su final y sigue abierto tiene salida desde donde se está mirando.**
   `TodayActions` pinta «Marcar terminada» cuando el progreso está completo, con la misma máquina
   que la ficha (`updateStatus` → hoja de puntuar/reseñar en la ficha vía `?cerrar=<passId>`,
   igual que ya hacían `MarkSeen` y `work-status-control`). No se encadena la hoja *dentro* de la
   tarjeta porque al completar la obra deja de ser `in_progress` y la revalidación la saca del
   foco: el modal se desmontaría en el acto.
3. **La salida se come el hueco de la acción por tipo, no se suma a ella.** Con «Marcar
   terminada» en pantalla desaparecen el cronómetro (un libro en su última página no necesita
   reloj) y «marcar episodio» (no queda ninguno): dos botones de 174 px a 390, no tres
   apretados. Con el cronómetro **en marcha** no aparece — primero se registra la sesión en
   vuelo, que es la que cerrará el pase sola por el auto-cierre.

**Por qué queda ese estado si existe el auto-cierre.** `saveSession` cierra el pase cuando la
sesión alcanza `maxPosition`, que es el total de TU edición. Un pase puede quedarse en su última
página sin que salte: si la posición se puso a mano desde Progreso, o si el total de la obra no
es el de la edición del pase. La salida manual es la red para esos casos, no un duplicado del
auto-cierre.

**Media crítica era falsa, y conviene dejarlo escrito.** El informe leía el feed diciendo
«terminó The Final Empire · FINALIZADO» junto a un destacado «En curso» y lo daba por una
contradicción de datos. No lo es: hay **dos pases** de esa obra (uno `completed` del 15/7 y otro
abierto desde esa misma tarde), el post del feed es del primero y la tarjeta lo dice —«2.ª
LECTURA»— en su primera línea. Verificado en `passes` de dev. Lo único roto era el número. Se
anota para que nadie salga a cazar un bug de estado que no existe.

**Lo que NO decide esto.** Sigue sin tocarse el resto de porcentajes de la app —metas, encuestas
de club, avance de sagas y de retos—, que cuentan ítems terminados y no la posición dentro de una
obra: ahí el 100 sí es cierto cuando el contador lo dice.

## 2026-08-27 (3) — Los tres números de Colección dejan de contradecirse

**Contexto.** Tercera tanda de P1 de la crítica de diseño, todas en `/coleccion` y todas de la
misma familia: cifras que no cuadran con lo que la pantalla enseña. Medido en la cuenta de dev
(138 pases activos: 127 películas, 9 libros, 2 series; 22 colecciones con 2 títulos dentro).

**Decisiones que fija esto:**

1. **Un filtro que el usuario no ha puesto se dice en voz alta y con su salida.**
   `resolveEffectiveType` aplica el interés único declarado en el onboarding (issue #313), así que
   una cuenta con `interests = {book}` entraba viendo **9 obras de 138** —el 93 % escondido— y la
   única señal era el «1» de la píldora de Filtros. Ahora la barra pinta un chip **fuera** del
   desplegable —«● Solo Libros ×», enlace a `?type=todos`— con `aria-label` propio. Dentro del
   desplegable no vale: ahí sigue siendo invisible hasta abrirlo, que es justo el problema.
   La regla general: **el `?type=` que puso el usuario se ve en el desplegable; el que puso la app
   se ve en la barra.**
2. **«Limpiar» tiene que limpiar también lo que no se ve.** `clearHref` emitía la AUSENCIA de
   `type`, y la ausencia es «arranque por defecto», que vuelve a aplicar el preferido: pulsar
   Limpiar dejaba el filtro puesto. Con tipo bloqueado emite el centinela `type=todos`.
3. **Cero resultados solo significa «vacía» si no hay nada filtrando.** Buscar algo inexistente
   devolvía «Tu biblioteca está vacía», «Aún no has añadido nada» y «Buscar algo» —tres líneas
   falsas a la vez sobre 138 obras—, y el botón mandaba al catálogo común cuando lo que había que
   hacer era quitar el filtro. `LibraryGrid` recibe `clearHref: string | null`: con filtros
   puestos dice «Nada que enseñar aquí» y ofrece «Ver toda la biblioteca».
4. **La cabecera de Colecciones cuenta lo que hay DENTRO, no la biblioteca entera.** Decía «22
   colecciones · 138 títulos» sobre una rejilla que sumaba 2, con «136 títulos sin organizar» al
   pie de la misma pestaña: tres cifras incompatibles. Ahora es «22 colecciones · 2 títulos
   dentro», y **2 + 136 = 138** cierra a ojo. Se cuentan títulos DISTINTOS (`countDistinctItems`),
   no filas: el mismo libro en tres colecciones es un título dentro, y contar filas volvería a
   romper la resta.

**Lo que NO decide esto.** Sigue abierto **cuándo debe dejar de aplicarse el lock del onboarding**.
Hoy se aplica siempre que haya exactamente un interés declarado, sin mirar qué hay en la
biblioteca; con 129 obras de otros tipos dentro, el interés declarado hace meses ya no describe a
este usuario. El chip lo hace visible y quitable, pero **no se recuerda**: volver a `/coleccion`
lo reaplica. Poner una preferencia persistente —o un umbral por el que el lock caduque— es una
decisión de producto con esquema detrás, y va como issue. Tampoco se toca la longitud de la
página (23.062 px a 390 sin paginar ni `sticky` en los filtros): es el cuarto P1 de esa crítica y
es otro frente.

## 2026-08-27 (4) — El suelo AA declarado se aplica: roles, foco y la tinta que se componía por debajo

**Contexto.** Cuarto frente de la crítica de las tres vistas. `PRODUCT.md` declara **WCAG 2.1 AA
como suelo**, y las tres vistas lo incumplían en sitios concretos y medibles. Se midió con un
escáner propio que resuelve el color en un canvas: el primer intento parseaba `getComputedStyle`
a mano y daba ratios inventados, porque **Tailwind v4 emite `oklab(...)` para `/70` y para
`color-mix`** y esos números no son RGB. Media docena de «fallos» de la primera pasada eran del
escáner, no de la app.

**Decisiones que fija esto:**

1. **Las pestañas de la ficha son un `tablist` de verdad, flechas incluidas.** Eran cuatro
   `<button>` pelados —sin `role`, sin `aria-selected`, con el subrayado de la activa marcado
   `aria-hidden`—: para un lector de pantalla no había pestañas ni una activa. Y el patrón no se
   puede dejar a medias: `role="tab"` **anuncia** navegación por flechas, así que sin ←/→/Inicio/
   Fin y sin `tabIndex` móvil se prometería un teclado que no existe.
2. **Una interacción que reordena la pantalla mueve el foco y lo dice.** Destacar una obra en
   Inicio desmontaba el botón pulsado y remontaba el destacado: el foco caía a `<body>` y la
   página no tenía **ni un** `aria-live`. Ahora el foco va al destacado (`tabIndex={-1}`) y un
   `role="status"` anuncia «{título}, ahora en el destacado». El foco solo se mueve tras un clic
   del usuario —un `ref` guarda esa distinción— para no robarlo en el primer render.
3. **Lo que navega lleva `aria-current="page"`; lo que despliega, `aria-expanded`.** Subpestañas
   de Colección, chips del feed y los cinco grupos del desplegable de filtros marcaban la opción
   activa **solo por color**. Y el panel de filtros decía `role="menu"` con hijos que no son
   `menuitem`: eso mete al lector en modo aplicación esperando flechas entre opciones, cuando lo
   único que funciona ahí es el Tab. Es un **desplegable**, y ahora lo declara. De paso, el foco
   entra en el panel al abrirlo, Escape lo devuelve al disparador, y **salir el foco del conjunto
   lo cierra** — que es lo que arregla el Shift+Tab que se iba detrás de la hoja opaca en móvil.
4. **La Tinta Fantasma se aplica también a la composición, no solo al token.** El repo ya
   legislaba el contraste y tiene test, pero **el test mira el token y la pantalla pinta el
   resultado**. Tres formas de romperlo, las tres retiradas: `opacity-60` en los recuentos de
   género (2,55:1), `text-muted-foreground/70` en la hoja de ediciones (3,08:1) y `opacity-80`
   sobre la tarjeta de un pase viejo (3,23:1). La regla operativa: **se atenúa el papel, nunca la
   tinta** — el pase viejo pasa de `opacity-80` a `bg-surface-muted/50`, misma jerarquía y el
   contraste SUBE.
5. **La triada de medio tiene par de tinta.** `--type-book/movie/series` son colores de GRÁFICO
   (3:1: barras, puntos, filos, lomos del logo) y como texto se quedaban en 3,64:1 sobre su
   propio tinte. No se oscurecen enteros —los comparte media app—, así que va un par oscuro solo
   para texto: `--type-*-ink`, al que apunta `MEDIA_ACCENT.text`. **Mismo patrón que
   `--accent-ink` y `--gold-ink`, que ya estaban ahí por la misma razón.** Calibrados contra los
   quince fondos sobre los que llegan a pintarse, con margen: un tinte sobre otro tinte ya había
   tirado de 4,5 a 4,47 en el historial de pases.
6. **El chip activo del feed no se rellena.** Ni `--accent` (3,8:1) ni `--accent-ink` (4,27:1)
   llegan sobre el tinte del propio acento. Se quita el relleno y la tinta cae sobre superficie
   limpia (4,88:1) — que además es lo que decía la maqueta desde el principio: «se tiñe de accent
   en texto y borde **en vez de rellenarse**».
7. **Encabezados sin saltos.** `pass-diary` y `episode-list` pasan de `h3` a `h2`: el único nivel
   por encima es el `h1` del título de la obra, y el índice de encabezados es cómo se mueve por
   la página quien no la ve (1.3.1).

**Lo que NO decide esto, y los números para quien lo recoja.**

- **El cuarteto de estado no tiene par de tinta y lo necesita.** Medido sobre sus fondos reales:
  `--status-planned` **1,75:1**, `--status-in-progress` **2,14:1**, `--status-completed`
  **3,77:1**, `--status-dropped` **3,78:1** — y `text-status-dropped` es el rojo de **todos** los
  errores de formulario. No se arregla oscureciendo los tokens: harían falta k≈0,42 y k≈0,36, que
  cambian la identidad del estado (el oro «en curso» dejaría de ser oro). Pide pares `-ink` y una
  revisión de los 128 `text-status-*` del repo, uno por uno. Va como issue.
- **El tamaño de diana no es del suelo declarado.** Los 32 px de la tarjeta de biblioteca no
  incumplen WCAG 2.1 AA (el 44 es 2.5.5, que es **AAA**; el mínimo AA de WCAG 2.2 son 24 px). Se
  les pone `tap-44` igualmente porque es convención del repo, y el `gap` sube de 6 a 12 px: con 6
  las dos áreas de 44 se solapaban y la de arriba le robaba pulsaciones a su vecina, que es justo
  contra lo que avisa el comentario de `tap-44` en `globals.css`.
- **El wordmark se queda a 4,31:1.** «Biblio**share**» es nombre de marca, y 1.4.3 exime
  explícitamente logotipos y nombres de marca. No es deuda: es la excepción.

## 2026-08-27 (5) — La rejilla de Colección se pagina; el cuarteto de estado, corregido

**Contexto.** Cuarto P1 de la crítica de diseño: `/coleccion?tab=todo` pintaba la biblioteca
**entera** en una sola página. Medido a 390px con 138 obras: **23.066 px de alto — 27,3
pantallas — y 4.492 nodos de DOM**. La barra de filtros vive arriba y no era `sticky`, así que
quien llegaba al final la tenía a 22.000 px de scroll.

1. **Se pagina por URL (`?n=`), no con scroll infinito.** Mismo mecanismo que el índice de sagas,
   que ya lo resolvió así: el enlace es real, la posición es compartible y «Atrás» vuelve a la
   misma cantidad de obras. El scroll infinito no da ninguna de las tres y además deja sin final
   a la página. `LibraryGrid` ya declaraba un prop `limit` — **nunca se le pasaba nada**; ahora
   sí.
2. **La página es de 24, no de 12 como en sagas.** La celda es una PORTADA, mucho más baja que
   una tarjeta de saga: 24 son 12 filas en móvil y 3 en la escalera más ancha
   (`2xl:grid-cols-8`), y divide exacto en 2, 3, 4, 6 y 8 columnas — todas las paradas de
   `COVER_GRID_COLS` menos `lg`.
3. **`getLibraryView` devuelve `total`.** Con tope, `items.length` no puede contestar ni «¿queda
   algo?» ni el «N de M» del pie. Se cuenta **después** de ocultar abandonados y **antes** de
   recortar: contarlo antes haría que el pie prometiera obras que la rejilla no va a pintar
   nunca — esas ya las cuenta `hiddenDropped`, aparte.
4. **La mecánica de «Cargar más» sube a `components/ui/load-more.tsx`.** Entre el pie de sagas y
   el de Colección lo único que cambiaba era el dibujo de las filas fantasma; el resto —`scroll:
   false` para no perder el sitio, `useTransition` para poder pintar el pendiente fuera del
   `<Link>`, y el paso limpio del clic con modificador— es la parte razonada, y duplicarla habría
   duplicado justo eso. `SagaLoadMore` queda como envoltorio con su esqueleto.
5. **La barra de filtros se pega a partir de `sm`, NO en móvil, y es una decisión con número.**
   Apilada mide **81 px**, que sobre los 59 de la topbar serían 140 px —el **17 %** de una
   pantalla de 844— de cromo permanente. En una sola fila mide 63 px y el coste es asumible. En
   móvil el alcance lo arregla la paginación, que dejó la página en **5,7 pantallas**: el
   problema de alcance era una CONSECUENCIA de las 27, no una causa aparte.
6. **El «N de M» se queda cuando ya no falta nada.** Es la señal de que la rejilla se acabó; sin
   él, el último lote parecía cortado a mitad.

**Corrección a la entrada (4).** Las cifras del cuarteto de estado que dejó apuntadas aquella
entrada estaban medidas sobre fondos de chip, no sobre los fondos donde cada token pinta de
verdad, y **el recuento inducía a error**. Medido correctamente (issue #892): de los 129
`text-status-*` del repo, **122 son `text-status-dropped`** — el rojo de error de formulario,
sobre `--surface`— y dan **5,38:1 en claro y 5,10:1 en oscuro**: están bien y no hay que
tocarlos. Quedan **7 usos de texto**. El grueso del problema no es texto: es el **punto** de la
rejilla, que con `dotOnly` es el único portador visual del estado y se queda en **2,00:1**
(`planned`) y **2,50:1** (`in-progress`) contra su anillo en tema claro — por debajo del 3:1 de
**WCAG 1.4.11**, que es AA. El trabajo es más pequeño de lo que decía la entrada (4) y un trozo
es un incumplimiento más serio.

- **La fusión de obras aborta ANTES de escribir, no a mitad.** Todo conflicto de dato de usuario
  —incluido «un pase usa la edición del perdedor que habría que borrar por ISBN duplicado»— se
  decide en una guarda previa que solo lee. Antes ese caso concreto salía como un `P0001
  edition_in_use` crudo lanzado por un trigger desde dentro del `delete`, con un mensaje que no
  nombraba ni la tabla ni la fusión, y **después** de haber apagado ya las primarias del
  perdedor. Que un `raise` deshaga la transacción no lo hace equivalente: el llamador es un
  barrido que fusiona en lote y necesita saber qué par saltarse *y por qué*, con la tabla
  nombrada, no un código de error de tres palabras.
- **Las referencias polimórficas a libro se enumeran contra el esquema, nunca copiando una lista
  previa.** `20260887` copió la de `20260870` (que es lo que el plan mandaba) y se dejó 4 de 17:
  `posts.anchor_id`, los dos extremos `after_`/`before_` de `saga_placement_windows` y
  `club_activities.spawned_from_item_id`. Como esas referencias **no tienen FK**, nada lo
  detecta: el post desaparece del feed en silencio. El método bueno —barrer `pg_attribute` ×
  `pg_type` buscando columnas de enums que contengan la etiqueta `'book'`, más las `*_type` de
  texto y las jsonb— queda escrito en la cabecera de `20260888` con las candidatas descartadas
  una a una, para que la próxima persona no tenga que decidir en qué lista fiarse.
- **La referencia por JSONB (`club_activities.config->'item'`) se deja fuera de la fusión a
  propósito.** Repuntar una columna tipada falla en voz alta si el nombre cambia; un `jsonb_set`
  colgado de un `->>'itemType'` de texto libre se queda mudo, que es justo el fallo silencioso
  que motivó todo esto. Hoy es latente (cero eventos de club sobre libros en producción). El
  arreglo preferido no es tocar el JSONB sino mover el ítem a columnas tipadas — issue #875.

- **`books.google.com` entra en la allowlist de portadas oficiales** (2026-08-27, task 7 del plan
  de edición de obra). La entrada de 2026-08-02 más arriba enumera el conjunto de entonces
  (`image.tmdb.org`, `covers.openlibrary.org`); a partir de hoy son tres. El motivo es que Google
  Books es el enriquecedor de portada cuando Open Library no la da, y sus `imageLinks` se sirven
  desde ese host — verificado con una llamada real, no supuesto.
  **El matiz que hay que aceptar por escrito:** la allowlist es por HOST, no por ruta. Así que
  desde hoy un colaborador puede fijar en `cover_url` del catálogo COMPARTIDO cualquier URL bajo
  `https://books.google.com/…`, no solo las de `/books/content`. Se acepta con el mismo criterio
  que los dos hosts que ya estaban —dominio de Google, sin contenido subido por usuarios— pero se
  registra aquí porque amplía la superficie de confianza y no debe colarse en la lectura de la
  entrada vieja, que ya no enumera la lista completa. Cubierto en `official-covers.test.ts`
  (host exacto, http rechazado, `.evil.com`/`@evil.com`, y el caso de ruta libre).

- **La hidratación de una obra llama a `hydrate_book` con `service_role`, y solo a ella** (2026-08-27,
  task 9 del plan de edición de obra, cierra #871). La RPC pasó de fill-only a fill-or-upgrade y con
  el bypass `app.hydrating` cualquier usuario autenticado podría haber reescrito el catálogo
  COMPARTIDO, así que perdió el `execute` de `authenticated` (precedente #725). `ensureBookHydrated`
  construye por su cuenta el cliente de service_role **solo para esa llamada**: las lecturas y los
  `update` de columnas técnicas (`openlibrary_work_key`, `google_books_volume_id`) siguen yendo con
  el cliente del llamante, que es quien tiene la identidad del usuario y a quien le aplica RLS. Es
  deliberado que el privilegio se acote a una línea y no se derrame por la función entera.
  **El modo de fallo que esto cierra vale más que la regla:** el `42501` que devolvía el cliente de
  la petición se lo tragaba el `console.error` de la propia función —que nunca lanza, por contrato—,
  así que la hidratación no corría y ninguna ficha daba error. Medido en dev antes del arreglo:
  `permission denied for function hydrate_book`. Es la tercera vez que un fallo de escritura se
  esconde detrás de ese contrato (#699, #751, #871): cuando `ensureBookHydrated` deje de hidratar,
  mirar primero el rol del cliente.
- **La comparación de nombres de autoría es `isSameTitle`, partiendo por comas** (2026-08-27, misma
  task). No se escribe un helper propio con contención bidireccional sobre el normalizado: esa forma
  exacta se propuso dos veces en este plan y falla en los dos extremos — sin cota, «Ana» casa con
  «Susana Fortes»; con cadena vacía, un autor «—» casa con cualquiera y desactiva la verificación
  entera. `isSameTitle` ya trae la cota del 65% y el rechazo del normalizado vacío. El corte por
  comas es lo único que se añade encima, para que «Brandon Sanderson, Rafael Marín» (autor +
  traductor) siga casando con «Brandon Sanderson». Verificado contra Inventaire real: de las 20
  entidades que devuelve la búsqueda «The Name of the Wind», solo Q1195989 pasa la verificación.

- **Google Books se pide en cuanto la sinopsis no está en español, y su resultado se etiqueta con el
  idioma REAL del volumen** (2026-08-27, revisión de la task 9 del plan de edición de obra; cierra
  #886 y el hallazgo I3). Son dos decisiones que van juntas y en este orden, porque la segunda hace
  segura a la primera.

  **1. El umbral.** El gate de Google Books era `langRank(current.lang) <= 1` y el de
  `needsRepresentationReview` es `> 0`: en medio caía justo la sinopsis inglesa, que es el caso
  COMÚN (`synopsisLang` etiqueta `en` toda sinopsis de Open Library, y OL sí suele traer
  descripción). De las dos salidas que planteaba #886 se elige la primera —bajar el gate de GB a
  «solo se salta si YA es español»— y no la segunda —dar por buena la sinopsis inglesa—, porque la
  spec §4 contrata a Google Books precisamente para ese campo («OL casi nunca tiene sinopsis en
  español; GB con `langRestrict=es` es el proveedor realista»). Con el umbral viejo, la
  reevaluación de cada 30 días era un **no-op demostrable**: se marcaba la obra mejorable, se
  gastaban ~10 peticiones externas por libro y mes, y por construcción no podía cambiar nada.
  El coste asumido es una llamada a Google Books por obra con sinopsis inglesa, dentro del tope de
  `MAX_GOOGLE_BOOKS_CALLS`. **El umbral sigue apareciendo en dos sitios** (aquí y en
  `needsRepresentationReview`) y por eso ambos comentarios se citan mutuamente: si uno se mueve, el
  otro también.

  **2. La etiqueta.** `langRestrict=es` es una **pista, no una garantía** — Google Books cuela
  volúmenes en otro idioma. Se etiqueta con `volume.language`, que `mapVolume` ya extraía y aquí se
  ignoraba, y solo se cae al idioma pedido cuando el volumen no declara ninguno. Se elige
  ETIQUETAR y no DESCARTAR el volumen: uno inglés sigue sirviendo para rellenar un hueco vacío, y
  con su idioma declarado honestamente la RPC sabe que se puede mejorar más adelante.
  **Por qué esto no es cosmético:** el rango 0 (español) es un estado TERMINAL, porque la RPC solo
  acepta mejora ESTRICTA. Medido en dev sobre una fila con una sinopsis inglesa marcada `es`: ni
  una sinopsis española posterior ni una inglesa honesta la reemplazan — el valor queda congelado
  para siempre y `needsRepresentationReview` deja además de marcarlo mejorable. Es el modo de
  congelación de #730 por una puerta nueva, y aflojar el gate del punto 1 sin esto lo habría
  activado. Encima se añade una guarda de mejora estricta también en TypeScript: un volumen inglés
  no sustituye una sinopsis inglesa de OL, porque la RPC lo rechazaría igual y de paso se perdería
  la procedencia mejor.

- **El QID cuenta como hueco en `needsRepresentationReview`** (2026-08-27, misma revisión, hallazgo
  I4). `books.wikidata_id` es el ancla de identidad inter-idioma y **no vive en `repr_meta`**, así
  que el barrido de campos del predicado no lo veía. Hasta ahora una obra sin QID se reintentaba
  **de casualidad**: la sinopsis, etiquetada `en`, siempre quedaba mejorable. En cuanto Google
  Books empieza a llenar sinopsis españolas (decisión de arriba), esa casualidad desaparece y un
  libro todo-ES sin QID no se reconsideraría jamás. Y «sin QID» no es un caso raro: Inventaire
  expiró en 2 de las 4 ejecuciones reales medidas. El cooldown de 30 días sigue aplicando, así que
  el coste es acotado; la palanca para reducir esas expiraciones es el timeout por llamada de la
  issue #889, no este predicado.

- **Los campos del `SearchResult` que llegan a la hidratación de un ítem recién creado van a `null`**
  (2026-08-27, misma revisión, hallazgo C1, refuerza #674). `openCatalogItem` y `addToLibrary` son
  **server actions**: su `SearchResult` lo deserializa el servidor de lo que manda el NAVEGADOR, así
  que ninguno de sus campos es un dato del proveedor — son entrada de usuario con forma de resultado
  de búsqueda. Es exactamente por eso que `findOrCreateCatalogItem` se queda solo con
  `p_external_id`, y el dispatcher de hidratación se había saltado esa regla pasando `title` y
  `author`. Los dos llegaban a escritura sobre el catálogo COMPARTIDO: `author` acaba en `p_author`,
  que es fill-only y por tanto acepta SIEMPRE en una fila recién nacida; `title` es la consulta que
  va a Inventaire, de donde sale el QID, y un QID equivocado FUSIONA dos obras. Con `hydrated_at`
  ya marcado, el curador no reintenta: la basura sería permanente hasta curación manual. No se
  pierde nada, porque ahí se conoce el `openlibrary_work_key` y `fetchWork` da título y autor de
  verdad. **La regla general, para no rediscutirla:** un valor solo entra en el catálogo compartido
  si su origen es un proveedor al que llamó el servidor; si pasó por el cliente, se descarta aunque
  «venga de la búsqueda».

- **Sin `volume.language` declarado, Google Books se etiqueta `other`, nunca el idioma pedido**
  (2026-08-27, tercera revisión de la Task 9, hallazgo I-1). El fallback `wanted` (siempre `"es"` en
  el único punto de llamada) reabría exactamente la congelación que el punto anterior («la etiqueta
  es el idioma real, no el pedido») vino a cerrar: un volumen sin idioma declarado —que `mapVolume`
  deja con relativa frecuencia— quedaba sellado `es` = rango 0 = TERMINAL, y una sinopsis
  potencialmente inglesa no se corregía nunca. `toReprLang(null)` ya caía a `"other"` (rango 2, el
  que NO pisa nada) — bastaba con no bypasear esa función a mano en el call site. Regla general: en
  un estado terminal, ante la duda se falla hacia el lado recuperable.

- **El shell de libro para un ítem recién creado se construye en `hydrate-book.ts`, no en
  `buscar/actions.ts`** (2026-08-27, misma revisión, hallazgo I-2). El invariante de C1 (título y
  autor a `null`, nunca el dato del navegador) no tenía test porque `actions.ts` es `"use server"`,
  donde cualquier export nuevo se convierte en un endpoint público — premisa correcta, pero la
  conclusión de dejarlo sin guarda no se seguía: bastaba con extraer el constructor
  (`bookShellFromSearchResult(itemId, result): HydratableBook`) a un fichero que SÍ admite exports
  normales. `actions.ts` pasó a llamar `ensureBookHydrated(supabase,
  bookShellFromSearchResult(itemId, result))`. Se descartó la alternativa (guarda por texto de
  fuente, al estilo `after-guard.test.ts` de la #751) porque aquí SÍ hay una refactorización barata
  disponible; esa alternativa se reserva para invariantes que de verdad no admiten extracción.


- **La regla de escritura de la representación se extrae a `repr_should_write`, implementación
  ÚNICA** (2026-08-27, Task 9bis, migración `20260890`). Vivía inline dentro de `hydrate_book`
  (`20260884`) y funcionaba; lo que la hizo insostenible fue la SEGUNDA escritora. Con
  `hydrate_books_bulk` habría dos copias de la misma regla, y esa regla tiene bordes que ya
  costaron un hallazgo cada uno —la entrada de `repr_meta` malformada se trata como PROTEGIDA y
  no como desconocida, el empate de rango NO pisa, y el orden entre esas dos comprobaciones
  importa—, así que las dos copias se desincronizarían en el primer arreglo y el que quedase
  atrás sería el que escribe 87 filas de golpe. Se extrajo **sin cambiar ni un caso**: la regla
  se verificó contra 270 combinaciones sin una sola divergencia con la v4 inline. Se descartó
  dejarla como texto duplicado con un comentario «mantener en sync»: eso es exactamente lo que
  no se cumple. Corolario para quien toque la política de idioma: **se toca en `repr_should_write`
  y en ningún otro sitio.**

- **`hydrate_books_bulk` deja `hydrated_at` en NULL a propósito** (2026-08-27, Task 9bis). El
  lote de bibliografía de autor solo sabe título, autor, año y portada: no trae sinopsis,
  géneros, páginas ni QID. La opción «natural» —marcar la obra como hidratada, igual que hace
  `hydrate_book`— es justo la que reproduce el modo de fallo de #730: el curador no reintenta lo
  que ya está marcado hidratado, así que la obra se quedaría a medias PARA SIEMPRE, y con el
  cooldown de `needsRepresentationReview` (`REVIEW_COOLDOWN_DAYS = 30`) ni siquiera se
  reconsideraría antes de un mes. Dejándolo NULL, la ficha hace su trabajo completo en la primera
  visita, y como todo es fill-or-upgrade **mejora** lo que el lote escribió en vez de chocar con
  ello. Esto solo es seguro porque existe `repr_meta`: con la `hydrate_book` anterior, hidratar
  en lote habría congelado un título posiblemente inglés sin forma de corregirlo. Consecuencia
  asumida: `hydrated_at is null` sigue siendo el marcador de «sin procesar», y una fila tocada
  por el lote se cuenta como no procesada — que es lo correcto, porque le falta más de la mitad.

- **El backfill de shells de libro pasa de token de usuario a `service_role`** (2026-08-27, Task
  9bis, `scripts/backfill-book-shells.ts`). El brief original decía «token de usuario, como la
  ficha (#751)». Ya no es posible ni deseable: `hydrate_books_bulk` **no acepta `auth.uid()`** —
  no tiene el guard de sesión, tiene el del GUC `role`, y con `authenticated` lanza. Y no es un
  detalle de permisos que se pudiera revertir: la RPC es de `service_role` porque el trigger
  `trg_stamp_books_repr_manual` distingue curación de automatismo por la presencia de sesión, así
  que un escritor MASIVO corriendo con el cliente de la petición marcaría `source:'manual'` el
  catálogo ENTERO, en silencio y sin vuelta atrás para todo automatismo posterior. **Regla
  general que sale de aquí: todo escritor masivo de `books` va con `service_role`; es requisito,
  no preferencia.** El script exige por tanto `SUPABASE_SERVICE_ROLE_KEY`, y su guard de entorno
  se comprueba ANTES de construir el cliente (si no, `createClient` lanza `supabaseUrl is
  required` en el import y el mensaje en castellano no llega a verse nunca).

- **Muere el sync masivo de ediciones al abrir la ficha** (2026-08-27, Task 10,
  `src/lib/editions/sync-editions.ts` BORRADO). `ensureBookEditions` traía hasta 20 ediciones de
  OpenLibrary y las registraba en `book_editions` en la primera visita sin sesión de nadie
  detrás — era justo el origen del ruido de ediciones que motivó el spec de representación
  (§1, `docs/superpowers/specs/2026-08-26-obra-edicion-representacion-design.md`): tiradas que
  nadie había identificado, coladas en la tabla compartida solo porque alguien miró la ficha. Con
  las candidatas de representación resolviéndose EN VIVO (`fetchRepresentationCandidates`, ya
  implementado antes de esta tarea) el automatismo ya no tenía trabajo que hacer: lo único que
  puede dar de alta una edición real es quien la identificó de verdad (picker, ISBN escaneado, alta
  de colaborador). `loadBookEditions` queda como lectura pura, sin `supabase` ni `canSync` en la
  firma — se simplificó la firma en vez de dejar un parámetro fantasma, tal y como pedía el propio
  brief de la tarea. La acción de colaborador `resyncEditions` se renombra a
  `reevaluateRepresentation`: ya no reintenta el sync, pone `hydrated_at = null` y relanza
  `ensureBookHydrated`, que es quien de verdad decide qué mejorar. La columna
  `books.editions_synced_at` se queda en el esquema (se dropea en la fase destructiva, Task 16);
  el código de aplicación deja de leerla y escribirla, y solo sobrevive en el tipo generado de
  Supabase hasta que esa columna desaparezca de verdad.

- **La precedencia de páginas del progreso baja a DOS peldaños; la «edición primaria» muere como
  criterio** (2026-08-27, Task 12 del plan de edición de obra). Hasta hoy había tres niveles
  —edición del pase → `book_editions.is_primary` → `books.total_pages`— y la primaria **nunca fue
  una decisión de nadie**: la marcaba un trigger sobre la PRIMERA fila que entrara, que con el
  sync masivo vivo (muerto en la Task 10) era literalmente la primera de hasta 500 filas bajadas
  de OpenLibrary. Ahora que una edición solo existe si alguien identificó su tirada, la
  precedencia correcta es la que el usuario dijo: **su edición manda; sin ella, las páginas
  orientativas de la obra**. Regla única en `pagesForPass` (`src/lib/editions/edition-label.ts`),
  aplicada por los SIETE consumidores que la tenían copiada y por el snapshot SQL del widget
  (`20260892_widget_snapshot_two_level.sql`).
  **Dos cambios de comportamiento que se deciden a propósito, no se cuelan:**
  1. **`pickEditionPages` pierde su cuarto peldaño** («cualquier edición con páginas»), que era
     deliberado: el sorteo solo alimenta los tramos ‹2 h / 2–5 h / +5 h, donde una tirada
     aproximada era mejor que «sin estimar». Se cambia igualmente porque convertía a esa función
     en el ÚNICO consumidor con precedencia propia: el mismo libro salía con 736 páginas en el
     sorteo y 684 en la barra de progreso, y **un consumidor rezagado no falla, da otro número**.
     Se prefiere un número coherente en toda la app a uno más optimista solo en un sitio.
  2. **Un libro sin edición identificada y sin `books.total_pages` vuelve a «sin estimar»**
     aunque tenga ediciones hermanas con páginas. Es el precio del punto 1 y es el
     comportamiento correcto bajo la regla nueva.
  **El tipo `Edition` pierde `isPrimary`** y `getEditions` deja de ordenar por `is_primary`: las
  tiras y el picker ya no destacan ninguna como «principal», que es lo que se quería. **La
  columna `book_editions.is_primary`, sus triggers y su índice NO se tocan aquí**: eso es la fase
  destructiva (Task 16) y borrar la columna sin borrar antes los triggers rompe CUALQUIER
  inserción de edición (issue #877).
  **El helper se llama `pagesForPass` pero su campo es `totalUnits`, no `totalPages`**: `Edition`
  es el tipo compartido con las versiones de película (allí son minutos) y con las series (allí
  son episodios), y duplicar la regla por medio era peor que el nombre imperfecto.
  **De regalo se borra `src/lib/passes/edition-choice.ts`**: código muerto verificado — nadie
  escribía esa clave de localStorage, así que el efecto de `log-panel.tsx` que la leía no aplicó
  jamás una edición a ningún pase.

- **Corrección de alcance de «La precedencia de páginas del progreso baja a DOS peldaños; la
  «edición primaria» muere como criterio»** (2026-08-27, revisión de la Task 12). La entrada
  anterior decía que un libro sin edición identificada y sin `books.total_pages` vuelve a «sin
  estimar» **«en el sorteo»**. El alcance real es mayor: `pickEditionPages` tiene DOS
  llamadores, no uno — el segundo es `get-library-items.ts:252`, que alimenta el porcentaje de
  progreso de **portada y de Colección**. Esos ítems no pasan a «sin estimar» (ese estado es
  propio del sorteo): **pierden directamente la barra de progreso**, y eso no estaba escrito
  en ninguna parte.

  Medido contra prod (`vmutcradmodhiltuohys`, solo lectura, 2026-08-27): pases de libro con
  `edition_id` null, `books.total_pages` null y al menos una edición hermana CON páginas — la
  población que el peldaño eliminado rescataba:

  | estado | pierden el número | total pases del estado |
  |---|---|---|
  | `planned` | 29 | 41 (71% cae fuera de los tramos ‹2h / 2–5h / +5h del sorteo) |
  | `in_progress` | 1 | 4 |
  | `completed` | 38 | 60 |
  | **total** | **68** | **105** |

  La decisión de fondo sigue en pie —un número coherente en toda la app vale más que uno
  optimista solo en un sitio—, pero 68 de 105 no se despachaba con una frase sin cifra.
  **Mitigación que ya existe y que la entrada original no citaba:** `hydrate_book`
  (`src/lib/catalog/hydrate-book.ts:288`) estampa `books.total_pages` desde la mediana de
  páginas (`pagesMedian`) cuando la fila lo tiene a null, así que esto se autocura libro a
  libro conforme se visitan las fichas — no es una regresión permanente, es una que se cierra
  sola con tráfico. Consultas, alcance completo y propuesta de backfill puntual al desplegar:
  issue #902 (relacionada con #900 y #901).

- **El picker de edición consulta candidatas de OpenLibrary EN VIVO y solo persiste la elegida**
  (2026-08-27, Task 13, rama `feat/obra-edicion-representacion`). Es la cara visible del modelo
  que estrenó la Task 10: `book_editions` ya no se llena sola al abrir la ficha, así que el
  usuario necesitaba una vía para decir cuál es SU tirada sin que el catálogo volviera a
  engordar. El selector queda en tres bloques y **el orden es la decisión**: (1) las ediciones ya
  persistidas del libro, con las de pases anteriores destacadas arriba —comportamiento que ya
  existía y se conserva—; (2) el CTA «Escanea o teclea el ISBN», que va ANTES que las candidatas
  porque es el único camino EXACTO (el código de barras identifica el ejemplar que se tiene en la
  mano; todo lo demás es aproximar entre tiradas parecidas); (3) «Más ediciones (OpenLibrary)».

  Cuatro cosas que se decidieron a propósito y conviene no deshacer sin leer esto:

  - **El bloque 3 carga al DESPLEGARLO, no al abrir el selector** (`<details onToggle>`, una sola
    vez por montaje). Cargarlo siempre convertiría cada apertura del panel de progreso en una
    llamada a OpenLibrary, y la mayoría de las veces el usuario elige en el bloque 1 sin bajar.
  - **`fetchEditionCandidates` no escribe NADA**; la escritura la dispara `chooseEditionCandidate`
    con un clic explícito. Y excluye de las candidatas los ISBN ya persistidos del libro
    (normalizados con `normalizeIsbn` en los dos lados, porque `createEdition` guarda lo que
    teclea el colaborador, guiones incluidos): sin eso la misma edición saldría dos veces, en dos
    bloques distintos. El escaneo pide `30 + persistidas` para que el tope de 30 se aplique
    DESPUÉS de excluir, y no acabe enseñando menos justo en los libros con más ediciones
    identificadas.
  - **El presupuesto de páginas es el interactivo, no el del sync**: `fetchLiveWorkEditions`
    (nuevo, en `src/lib/catalog/openlibrary/editions.ts`) escanea con `MAX_REPRESENTATION_PAGES`
    (2 páginas, 200 ediciones) como `fetchRepresentationCandidates`, no con las 5 de
    `fetchWorkEditions`. Filtro, dedup y orden ES→EN→resto son los de `pickEditions`, sin una
    segunda lista negra que mantener.
  - **El `NULL` de `register_book_edition` NO es un fallo.** La RPC es idempotente (`on conflict
    do nothing`) y devuelve `NULL` cuando otro usuario ya identificó esa misma tirada. Tratarlo
    como error dejaría al usuario sin poder elegir precisamente la edición más común del libro:
    se resuelve re-seleccionando por el índice único `(book_id, isbn)` y se sigue. Un `error` de
    la RPC, en cambio, sí corta — y NO cae en ese rescate, o un rechazo del servidor se
    convertiría en un éxito silencioso.

  **Desviación del plan escrito, deliberada:** las claves i18n nuevas van al namespace `editions`
  (`editions.scanCta`, `editions.moreFromOpenLibrary`, `editions.candidateHint`…), no a un
  `editionPicker.*` propio: `EditionPicker` ya hace `useTranslations("editions")` y abrir un
  segundo namespace para el mismo componente solo repartía sus cadenas en dos sitios.

- **El umbral que decidía si se pregunta «¿qué edición estás leyendo?» baja de «más de una» a
  «siempre, en libros»** (2026-08-27, Task 13). Encontrado revisando el copy de la propia Task 13,
  y sin arreglarlo la tarea entera no se veía en pantalla. `log-panel.tsx` montaba el
  `EditionPicker` con `editions.length > 1`. Ese umbral era correcto cuando abrir la ficha
  sincronizaba cientos de ediciones desde OpenLibrary: con una sola no había nada que elegir. Con
  el sync muerto (Task 10) `book_editions` solo tiene lo que alguien identificó, así que **0 o 1
  ediciones es el caso NORMAL de un libro recién añadido** — y es justo donde hacen falta el
  escaneo del ISBN y las candidatas en vivo. El bloque nuevo de la Task 13 vive dentro de ese
  `if`, así que con el umbral viejo no se pintaba jamás en los libros que más lo necesitan.

  La regla se extrae a `src/components/detail/edition-question.ts` (`shouldAskForEdition`), pura y
  con test, mismo patrón que `tab-visibility.ts`: era una condición de cuatro términos escondida
  en medio de un componente cliente de 900 líneas, que es exactamente por lo que se pudrió sin que
  nadie lo notara. **Las películas se quedan en `> 1`**: `movie_versions` no tiene ISBN que
  escanear ni obra en OpenLibrary de la que sacar candidatas, así que con menos de dos versiones
  la pregunta sigue sin tener respuesta posible. Las series, nunca (su unidad son los episodios).

  Consecuencia asumida: ahora se pregunta la edición en **todo** pase de libro sin ella, no solo
  en los libros con catálogo gordo. Es el precio de que la pregunta exista; «No lo sé» se sigue
  recordando por `passId`, así que quien no quiera contestar lo dice una vez por pase.

- **`editions.allEditions` deja de ser «Todas las ediciones» y pasa a «Ediciones de la ficha»**
  (2026-08-27, Task 13). Otra promesa vieja del sync masivo: cuando la ficha bajaba el catálogo
  entero de OpenLibrary, «todas» era cierto. Hoy es una lista de lo identificado — y con el bloque
  «Más ediciones (OpenLibrary)» justo debajo, la pantalla se contradecía a sí misma. El número que
  va al lado del título es `editions.length`, el total de la ficha, que es exactamente lo que el
  título nuevo nombra.

- **Del navegador a la RPC del catálogo comunitario solo viaja el ISBN: el servidor RE-DERIVA la
  candidata** (2026-08-27, revisión de la Task 13). `chooseEditionCandidate` recibía el objeto
  `EditionCandidate` entero desde el cliente y solo revalidaba el `isbn`; `publisher`, `coverUrl`,
  `label`, `year` y `pages` iban tal cual a `register_book_edition`, que es `SECURITY DEFINER` y
  solo exige `auth.uid() is not null`. Es decir: **cualquier usuario autenticado podía crear una
  fila en `book_editions` de cualquier libro con editorial y portada arbitrarias**, y el
  `publisher` se le pinta hoy a toda la comunidad (`formatEditionDetails`). Antes de este selector,
  meter metadatos a mano exigía `collaborator+` (`createEdition`) — era un ensanchamiento de
  privilegio, no un detalle de validación.

  Se arregla por la vía buena y no por la barata: **la firma acepta solo el ISBN** y el servidor
  vuelve a pedirle a OpenLibrary las ediciones de la obra (`fetchLiveWorkEditions`) y casa por ISBN
  normalizado. Si no aparece, `{ok:false, reason:"unknownCandidate"}` y no se escribe nada. La
  alternativa barata —dejar viajar los metadatos y solo exigir que `coverUrl` empiece por
  `https://covers.openlibrary.org/` y capar `publisher`— se descartó: sigue dejando al cliente
  elegir *qué* editorial se le enseña a la comunidad, y una lista blanca de prefijos envejece peor
  que una re-derivación.

  **Coste asumido, medido a ojo y a propósito:** una llamada extra a OpenLibrary por elección.
  Es una acción iniciada por el usuario y poco frecuente (solo al elegir una candidata, no al
  listarlas), contra cerrar un agujero de escritura en el catálogo compartido. El tope de escaneo
  de la re-derivación es 200 (`MAX_DERIVATION_SCAN`), a propósito mucho mayor que las 30
  candidatas que se enseñan: tiene que ser un **superconjunto** de lo que el picker pudo pintar,
  porque aquel escanea con holgura (30 + las ya persistidas) y la re-derivación no excluye nada.

  Es el patrón que más veces ha mordido en este plan (#674 y dos recaídas en la misma rama): datos
  del cliente llegando al catálogo compartido. **Y no se puede confiar en que lo sanee la RPC**:
  verificado contra `pg_proc` en dev, `sane_int` se aplica solo a `p_year` y `p_pages`;
  `p_publisher` y `p_cover_url` entran crudos. El comentario del código que afirmaba lo contrario
  se corrigió en el mismo cambio — era justo el tipo de falsedad que hace que el siguiente lector
  no mire.

- **El fallo de CARGAR candidatas no se cuenta con el mensaje de GUARDAR** (2026-08-27, revisión de
  la Task 13). El `catch` de `loadCandidates` reutilizaba `candidateErrors.generic` («No se pudo
  guardar la edición.») cuando nunca se había intentado guardar nada, y como esa misma rama deja
  `candidates` en `[]`, la pantalla afirmaba a la vez «No hay más ediciones que ofrecerte para esta
  obra» — una afirmación que tampoco consta, porque la lista no llegó. Dos frases, una falsa y otra
  contradiciéndola. Ahora hay una clave propia (`editions.candidatesFailed`) y una bandera
  `candidatesFailed` que **suprime el estado vacío**: el vacío solo se afirma cuando la lista llegó
  de verdad. Regla general: un estado vacío es una afirmación sobre el mundo, y tras un error no
  sabemos nada del mundo.

- **El ISBN de una fila importada identifica la tirada de TODOS los pases que nacen de esa fila, no
  solo del activo** (2026-08-27, Task 14). `findOrCreateCatalogItem` recibía `userId` en el resto del
  catálogo pero no desde `match-row.ts`, así que `ensureBookEdition` salía por la puerta de atrás
  (`register_book_edition` exige `auth.uid()`) y ningún ISBN de un CSV llegaba nunca a
  `book_editions` — se perdía entero, aunque el usuario hubiera catalogado deliberadamente ESE
  ejemplar. Se arregla propagando `userId` desde `commitImportRow` (viene de `auth.getUser()` en
  `src/app/importar/actions.ts`, nunca del cliente) hasta `matchBook`, y anotando en `ImportMatch`
  el `matchedIsbn` cuando la fila casó por ISBN (local o vía `lookupIsbn`) para que
  `commit-row.ts` resuelva `book_editions.id` por `(book_id, isbn)` — la RPC es idempotente y no
  devuelve el id en el camino "ya existía", mismo patrón que `chooseEditionCandidate`.

  **Decisión no dictada literalmente por el plan**: el `edition_id` resuelto se escribe tanto en el
  pase activo como en cada pase histórico (relectura) que nace de la MISMA fila del CSV, no solo en
  el activo. Un CSV con varias fechas de relectura describe la MISMA tirada en la mano del usuario
  para todas ellas — no hay ninguna señal en el CSV de que cambiara de edición entre lecturas — así
  que negarle el dato a los históricos habría sido una pérdida de información arbitraria, no una
  cautela.

  **Degradación explícita, verificada por test**: un ISBN con dígito de control inválido en el CSV
  no rompe la fila. `register_book_edition` lanza `invalid isbn13`/`invalid isbn10` dentro de la
  RPC, pero `ensureBookEdition` (find-or-create.ts) ya se tragaba ese error de antes de esta tarea;
  lo nuevo es que `resolveEditionId` simplemente no encuentra fila que resolver y cae a `null` — el
  pase se crea igual, sin edición, que es el mismo estado legítimo que una fila sin ISBN.

- **La reconciliación de identidad Wikidata exige título Y autor, y el ganador de la fusión es el de
  más rastro de usuario** (2026-08-27, Task 15). `scripts/reconcile-wikidata.ts` asigna a cada obra
  su QID vía Inventaire y fusiona las que colisionan con `merge_book_into`. Dos decisiones que no
  venían dictadas así:

  **1. La corroboración de título es OBLIGATORIA, no un desempate.** El pseudocódigo del plan se
  quedaba con «la primera entidad cuyo autor case», y la primera implementación lo suavizó (el
  título solo desempataba si había varias candidatas del mismo autor). El barrido en seco contra dev
  lo desmintió: de 13 fusiones propuestas, **dos eran obras distintas del mismo autor** — «Shadows
  Beneath» (`/works/OL31714961W`, la antología de *Writing Excuses*) se iba a fundir con «Shadows of
  Self» (`/works/OL17349393W`), y «Das Rad der Zeit 34. Der Traum des Wolfs» (*La Rueda del Tiempo*)
  con «Words of Radiance». Un 15% de fusiones erróneas no lo compensa ningún match ganado: manda la
  regla del spec §6 («ante la duda, no fusionar; un duplicado que sobrevive es recuperable, una
  fusión errónea destruye»). **Coste asumido**: un duplicado cuyo título no case con ningún label de
  la entidad —el caso «La Biblioteca de Medianoche» / «La biblioteca de la medianoche», que
  `isSameTitle` no casa ni por igualdad ni por contención— sobrevive al barrido. Es el lado bueno
  por el que fallar.

  **2. Gana la fila con más rastro de usuario, con un desempate más que el que pedía el plan.** El
  plan decía «más pases, y a igualdad la más antigua». Se intercala un segundo criterio —el resto
  del rastro: `posts`, `notes`, `collection_items`, `library_entries`, `saga_items`— porque con dos
  filas a cero pases la antigüedad es una moneda al aire y la fila que lleva la **reseña** del
  usuario puede ser perfectamente la nueva. Sin rastro de ningún tipo por ninguna parte, queda
  exactamente el criterio del plan. Es el razonamiento de la migración `20260870`: un dato de
  catálogo se vuelve a bajar de OpenLibrary; un pase, no. Y el ganador se elige **cerrando el grupo
  primero**, no según quién reclame el QID antes: en el pseudocódigo del plan el orden de escaneo
  decidía qué pases había que repuntar.

  **Nota operativa que no es un detalle**: Inventaire corta con `429` y `retry-after: 1800` sobre las
  ~200 peticiones (~65 libros a 3 peticiones cada uno) y no lo documenta. `searchInventaireEntities`
  es dependencia blanda y degrada a `[]`, así que un `429` es **indistinguible de «no está en
  Wikidata»** desde dentro del cliente. El script lo compensa por fuera: sondeo previo con `fetch`
  pelado, cortafuegos por racha de vacíos, `--apply` bloqueado si el barrido se cortó, y `--max=N`
  para barrer en tandas (los 397 libros de dev necesitan ~6 ventanas de media hora).

## 2026-08-28 — El barrido QID compara títulos por CONJUNTO DE PALABRAS, con un comparador local

Revisión del barrido de reconciliación (Task 15). La corroboración de título se apoyaba en
`isSameTitle` (`src/lib/catalog/title-match.ts`), que acepta la **contención** cuando el más corto
mide ≥65 % del más largo. Contra las filas reales de dev eso no era un límite: era un **falso
positivo que borraba filas**. Un marcador de volumen o de parte pegado al título base cae dentro de
la cota, así que el trozo casaba con la obra completa y `planReconciliation` proponía
`merge_book_into` — las seis filas `Words of Radiance%` producían **cinco fusiones**, y como
comparten `created_at` y tienen cero pases, el desempate por `id` dejaba viva «Part Two» y mataba la
fila de la **obra completa**.

Lo decisivo del diagnóstico no es el fallo, es que **saltara o no era cuestión de suerte de
longitudes, no de datos**: `Oathbringer Part Two` / `Oathbringer` da 0.55 y se salvaba por poco,
mientras que `The Stormlight Archive 1` / `The Stormlight Archive` da 0.92 y borraba la fila. Un
criterio que decide qué se borra no puede depender de cuánto mida el título base.

**Decisión: comparación por conjunto de palabras normalizadas** (igualdad exacta de conjuntos), en
un `titleMatchesLabel` **local a `src/lib/catalog/wikidata-reconcile.ts`**. Medido sobre los 16
casos conocidos: tokenSet 16/16; `isSameTitle` fallaba 8 (7 falsos positivos + 1 falso negativo).

**Por qué local y no en `title-match.ts`**, que era la tentación obvia: ese `isSameTitle` lo
comparten `wikidata-collapse.ts` y el matching de TMDB, y **allí la tolerancia al subtítulo es lo
que se quiere** — equivocarse esconde una tarjeta, que es recuperable, no borra una fila. La
asimetría de consecuencias justifica dos comparadores distintos con el mismo nombre conceptual. Se
reutiliza solo `normalizeTitle` (la normalización), no la comparación.

**De propina recupera el falso negativo** que motivaba el spec: «La Biblioteca de Medianoche» contra
el label «La biblioteca de la medianoche». Y con el diagnóstico correcto, que antes se daba por otro:
el `la` extra va **en medio**, así que la contención falla y **el umbral del 65 % ni se llega a
consultar** (el ratio, 0.90, es irrelevante).

**Coste asumido y declarado**: se pierden los subtítulos legítimos («Elantris: edición aniversario»
ya no resuelve el QID de «Elantris»). Falla del lado seguro — produce un `sin-match`, que no escribe
nada y deja vivo un duplicado recuperable. Queda en #913.

**Corolario que NO se arregla aquí**: `hydrate-book.ts`, que es quien **escribe** `books.wikidata_id`,
sigue eligiendo la entidad **solo por autor**, sin corroborar el título — la misma regla que ya
produjo dos fusiones erróneas. Vive como #914 (P1), porque siembra el dato con el que un barrido
posterior borra la obra equivocada.

**El rastro de usuario cuenta 16 de las 17 referencias que repunta `merge_book_into`**, no 6. No era
pérdida de datos (se repuntan igual), pero una obra que solo llevara la opinión de un club puntuaba
cero y **perdía contra una vacía**. La decimoséptima, `credits`, se deja fuera **a propósito**: es
metadato de catálogo que escribe la hidratación, no rastro de persona, y contarlo invertiría el
criterio justo en el caso que importa —una fila hidratada dos veces le ganaría a la fila donde
alguien escribió una nota a mano—.

## 2026-08-28 (2) — Quien ESCRIBE el QID usa la misma caja que el barrido: `resolveQid` (#914)

**Contexto.** La entrada anterior dejó el corolario abierto: el barrido de reconciliación ya exigía
autor + título + QID no ambiguo, pero `hydrate-book.ts` —que es quien **escribe**
`books.wikidata_id`— seguía con la regla vieja, «la primera entidad cuyo autor case», sin corroborar
el título. Era la más laxa de las dos, y la que persiste el dato.

**Por qué era P1 y no cosmético.** El QID es identidad, y no se queda quieto: `wikidata-collapse.ts`
lo respeta **por encima** del match de título de hoy, y `scripts/reconcile-wikidata.ts` agrupa por él
y termina en `merge_book_into`, que **borra filas de `books`**. La hidratación estaba sembrando el
dato con el que un barrido posterior destruiría la obra correcta. El error viajaba de un sitio donde
solo ensucia a otro donde borra. La RPC no protege de esto: `wikidata_id` es `null → valor` y se
traga la colisión, o sea que ampara del QID *duplicado*, nunca del *equivocado*.

**Decisión: reusar `resolveQid`, no escribir una tercera variante.** Es la tentación evidente
—«aquí solo hace falta añadir una comparación de título»— y este plan ya ha caído dos veces en ella
con la comparación de nombres: hay **dos** `authorMatches` exportados en `src/lib/catalog/` con la
misma intención y firmas distintas (`representation.ts` toma dos cadenas; `wikidata-reconcile.ts`
toma `(author, entity)` y parte la lista por comas), y esa ambigüedad es justo lo que hizo que la
línea mala se leyera como correcta durante toda una revisión. La regla que decide identidad vive en
un sitio, con sus 16 casos medidos, y los dos lados —el que escribe y el que borra— la comparten.

**Orden, que no es indiferente:** primero el QID y de ahí la entidad, no al revés. `entity` se sigue
usando para `labels.es` / `labels.en` en `pickField`, y esos labels solo valen si vienen de la
entidad que de verdad identifica a la obra; quedarse con la primera entidad y mirar luego su QID
dejaría el título de otra obra en la fila.

**Coste asumido y declarado**: la regla nueva es más estricta, así que hay obras que dejan de
recibir QID donde antes recibían uno (equivocado). Es el lado correcto por el que fallar —«ante la
duda, no fusionar»— y **no es terminal**: `needsRepresentationReview` ya trata la ausencia de QID
como hueco reevaluable (`!wikidataId` entra en `improvable`), así que se reintenta pasado el
cooldown de 30 días. En dev el coste medido es **cero**: 0 de 397 filas tienen `wikidata_id`
asignado hoy (44 hidratadas, todas sin QID), coherente con el 429 de Inventaire de #911.

## 2026-08-28 (3) — Cierre del plan obra/edición/representación: las dos políticas que lo gobiernan

Las entradas de arriba (2026-08-27 y 2026-08-28) recogen tarea a tarea lo que se decidió mientras
se construía. Esta cierra la pieza dejando escritas las **dos reglas de nivel de política** de las
que cuelga todo lo demás, porque están repartidas entre quince entradas de detalle y ninguna las
enuncia entera.

**1. La representación de una obra se elige por RANGO DE IDIOMA, y solo mejora hacia arriba.**
`es (0) < en (1) < other (2) < unknown (3)`. Un campo se escribe si el candidato tiene rango
**estrictamente mejor** que lo que hay, y la procedencia de cada campo viaja en `books.repr_meta`
(`{lang, source}` por `title`/`cover`/`synopsis`/`pages`). Es lo que convierte la hidratación de
*fill-only* en *fill-or-upgrade*: un título español PISA a uno inglés, y nada más pisa nada.

La alternativa que se descartó era la obvia —«el primero que llegue gana, como hasta ahora»— y se
descartó porque el catálogo lo llena OpenLibrary, donde el work superviviente de un par traducido
es casi siempre el INGLÉS (gana el de más ediciones). Con la regla vieja, un lector español acababa
con «Words of Radiance» en su biblioteca para siempre: no había ningún camino por el que el título
español pudiera entrar después.

El precio, y hay que decirlo: **la regla solo es segura porque `source:'manual'` es intocable**, y
esa marca la pone un trigger, no las actions. Los dos Critical de la revisión de la Task 2 salieron
exactamente de ahí — se autorizó el *upgrade* con el argumento «es fill-only, no pisa nada», que
era la premisa que el propio cambio rompía. De ahí las dos consecuencias que no son negociables: la
curación se estampa sola (`trg_stamp_books_repr_manual`) y **las RPC de hidratación de libros son
solo de `service_role`**, porque el trigger distingue curación de automatismo por `auth.uid()` y un
escritor masivo con el cliente de la petición marcaría `manual` el catálogo entero, en silencio y
sin vuelta atrás.

**2. Toda fusión de obras es COBARDE: ante la duda, no se fusiona.**
Vale para `merge_book_into`, para el colapso por QID en búsqueda y para el barrido de
reconciliación. La condición no es «se parecen»: es **QID coincidente Y autoría verificada**, y
cualquier fallo de la verificación —incluido no poder verificar— cuenta como «no fusionar».
`hydrate_book`, ante un QID ya ocupado por otra fila, lo deja **sin asignar** en vez de fusionar por
su cuenta.

El asimétrico está elegido a propósito: **un duplicado que sobrevive es un fastidio visible que
alguien reporta; una fusión equivocada mezcla los pases de dos obras distintas y no hay quien la
deshaga.** El coste asumido es que quedan duplicados vivos (los que no casan por título con ningún
label — #913) y que un QID puede quedarse sin asignar; ambos son reevaluables pasado el cooldown de
30 días, ninguno es terminal.

**Lo que este cierre NO decide, y conviene no leer de más:** nada de esto está en producción. La
fase destructiva (Task 16) no se ejecutó y ninguna migración de la rama está aplicada en prod, así
que ahí siguen vivas `book_editions.is_primary`, `books.isbn` y la hidratación vieja. El despliegue
es #900, y su orden —dev primero, verificar contra objetos reales, luego prod— no cambia.

- **`google_books_volume_id` lo escribe `service_role`, no el cliente de la petición** (2026-08-28,
  condición de merge C1 de la rama obra/edición/representación). **Corrige por escrito la entrada
  del 2026-08-27 de más arriba** («la hidratación llama a `hydrate_book` con `service_role`»), que
  cerraba diciendo que los `update` de columnas técnicas —y nombraba `openlibrary_work_key` **y
  `google_books_volume_id`**— «siguen yendo con el cliente del llamante». De las dos, solo
  `openlibrary_work_key` tiene grant de `authenticated`. `google_books_volume_id` **nunca lo tuvo**:
  nace sin él en `20260882`, a propósito.
  **Lo que de verdad pasaba:** ese update devolvía `42501 permission denied for table books` en
  TODAS las llamadas, y el `await` no destructuraba `error`, así que no dejaba ni una línea de log.
  Sondeado en dev dentro de `begin; … rollback;`: como `authenticated`, `42501`; como `service_role`,
  `OK` y la columna con valor. Y el efecto acumulado era medible sin sondear nada: **397 filas en
  `books`, 397 con la columna a null.**
  **Por qué no se arregla concediendo el grant, que era la otra salida:** esa columna es el único
  ancla entre una obra nacida en OpenLibrary y su volumen de Google Books. Vacía, un ISBN que OL no
  conoce y que no esté en `book_editions` no encuentra la obra existente y
  `register_catalog_item_by_volume` **acuña una obra duplicada** — justo lo que esta rama existe
  para eliminar. Concederlo abriría además a cualquier autenticado un identificador del catálogo
  COMPARTIDO con índice único. El privilegio se acota, como en #871, a las escrituras del catálogo
  compartido: la RPC `hydrate_book` y este sello. `openlibrary_work_key` sigue con el cliente del
  llamante, que es quien lleva la identidad y a quien le aplica RLS.
  **La regla general que deja, y que vale más que el arreglo:** «la transición es null→valor» es un
  argumento sobre el **trigger**, no sobre los **grants**. Son dos puertas distintas y una columna
  puede fallar la primera. Cuando `docs/DRIFT-CHECK.md` justifica un hueco de grants nombrando a
  quién escribe la columna, esa frase es una afirmación sobre el CÓDIGO: la superficie 6 compara
  números, no escritores, y por eso no cazó esto.

- **Un `SearchResult` sin work key no propaga su `matchedIsbn` al shell de hidratación** (2026-08-28,
  condición de merge C2 de la misma rama). El predicado del camino GB-only vive ahora UNA sola vez,
  en `isVolumeOnlyResult` (`src/lib/catalog/types.ts`), y lo leen los dos sitios que dependían de él
  por separado: `findOrCreateCatalogItem`, para elegir la RPC de alta, y `bookShellFromSearchResult`,
  para NO propagar el ISBN.
  **El fallo que cierra es una contradicción interna de la rama, no un bug heredado:** una tarea
  documentó que `isbn: result.matchedIsbn` era seguro porque la rama que lo lee es «inalcanzable
  mientras `externalId` no venga vacío», y OTRA tarea de la MISMA rama introdujo el alta GB-only,
  que devuelve `externalId: ""` **por construcción**. Con la precondición falsa, el navegador
  controlaba a la vez `googleVolumeId` (que elige la FILA) y `matchedIsbn` (que elige la OBRA), sin
  que el servidor cruzase los dos: work key ajena estampada ⇒ título, autor, portada, sinopsis,
  géneros y **QID** re-derivados de otra obra ⇒ el barrido agrupa por QID y llama a
  `merge_book_into`, que BORRA filas. Clase #674.
  **Dos mitades, a propósito.** La del shell depende de que el llamante nos pase un shell honesto;
  la otra no: el `update` de la work key lleva `.is("openlibrary_work_key", null)`, así que la
  condición la evalúa la BASE sobre la fila real. Hace falta porque
  `enforce_catalog_edit_collaborator_only` solo protege esa columna cuando
  `old.openlibrary_work_key is not null` — verificado contra la definición real de la función en
  dev, no supuesto.
  **Y lo que se corrige además del código es el COMENTARIO.** #674 se ha reabierto dos veces, y las
  dos porque un comentario declaraba el problema imposible; un comentario que afirma una
  precondición que el código vecino ya viola es peor que no tener comentario, porque el siguiente
  revisor deja de mirar. Cubierto por mutación: neutralizar el predicado, quitar el filtro `.is` o
  volver a propagar el `matchedIsbn` tumban tests distintos.


## 2026-08-28 (4) — La purga de ediciones históricas se descarta: se hará a mano (#928)

**No habrá migración de purga.** El plan de obra/edición proponía borrar en la fase destructiva las
ediciones que el sync masivo dejó, conservando las referenciadas por un pase y las de `created_by`
con rol colaborador/admin. **Ese criterio no medía lo que creía medir**, y medirlo contra producción
lo desmontó: de 372 ediciones, habría borrado 58 y **conservado las ~300 del sync**, porque
`register_book_edition` firma `created_by` con el `auth.uid()` de quien estuviera navegando y la
cuenta del dueño es admin — cada edición que el automatismo creó mientras él miraba fichas quedó
indistinguible de una curada por él.

**No existe señal en la tabla que separe lo curado de lo importado.** Ni `created_by` (los dos
caminos dejan un id de usuario) ni `label`, cuyos valores son nombres de editorial reales
(`Bolsillo`, `DEBOLS!LLO`, `Minotauro`, `Gigamesh Omnium`): metadatos correctos que resulta que
llegaron en masa. Es la misma carencia que obligó a inventar `repr_meta.source = 'manual'` para la
curación de campos, y aquí no se resolvió: se asumió.

**Se descarta también la alternativa agresiva** (borrar todo lo no referenciado por un pase, que
dejaba 14 filas de 372): tira metadatos correctos de ediciones que alguien podría querer, y con el
sync masivo ya muerto **el ruido deja de crecer solo**. La urgencia era detener la hemorragia, no
vaciar la tabla. La limpieza se hará a mano, caso por caso, sin prisa.

**Consecuencia operativa**: el esquema `backup_obra_edicion_20260826` (#866) no se borra mientras
quede limpieza manual pendiente — es la red de esa limpieza, no solo la del despliegue.

## 2026-08-28 (5) — La búsqueda deja de enseñar el contador de ediciones; la ficha recién nacida se refresca sola

**Fuera el badge «N ediciones» de las tarjetas de búsqueda.** El número era el `edition_count` de
OpenLibrary — todas las tiradas que OL conoce de la obra —, no las ediciones identificadas del
catálogo propio, y con el modelo de ediciones vivo esa cifra miente al usuario. Se quitó del tipo
`SearchResult` entero (tarjeta, enriquecimiento en `mergeByExternalId`, desempate de
`collapseByWikidata` — ahora gana el local y, sin local, el primero visto por relevancia). **El
campo `edition_count` SÍ se sigue pidiendo a OL** (`work-search.ts`): la regla 6 del normalizador lo
usa para elegir el doc superviviente al desduplicar. Quitarlo de ahí sería un cambio de
comportamiento del normalizador, no limpieza.

**La ficha sin hidratar se refresca sola (isla `HydrationWatch`).** Diagnóstico: una obra recién
creada navegaba a su ficha con la fila vacía (el presupuesto de 1200 ms de `openCatalogItem` casi
nunca alcanza a la cadena de fuentes) y NADA la refrescaba al terminar el `after()` — la ficha vacía
quedaba hasta recarga manual. La isla sonda `books.hydrated_at` (RLS `USING (true)`, delays
crecientes, ~46 s de ventana) y hace UN `router.refresh()` cuando la marca aparece; se rinde en
silencio si la hidratación falló (la cura la visita siguiente, como siempre). Solo se monta con
sesión y con `hydrated_at` null. Verificado e2e contra APIs reales (`hidratacion-auto-refresh.spec.ts`):
sondeo visible en red, refresh RSC sin recarga, fila hidratada detrás.

**Y la cadena de hidratación pierde dos rondas seriales.** `fetchRepresentationCandidates` solo
necesita la work key: corre en paralelo con `fetchWork`. El autor y la sinopsis de respaldo
(`fetchFirstEditionDescription`) entran en el `Promise.all` de Inventaire. De hasta 6 rondas de red
a 4; Google Books queda serial porque su gate depende de los campos ya resueltos. Seguro porque
ningún fetcher rechaza (degradan a null): la promesa adelantada no deja rechazos huérfanos si el
work falla y se retorna temprano.

## 2026-08-29 — El dominio `play` es una excepción explícita a `inv-passes-hub` (#931)

**`play` no deriva su estado de `passes`.** La regla «cualquier estado del usuario se deriva de
`passes`» (invariante `inv-passes-hub`) no aplica al nuevo dominio `play` (Partidas / BiblioPlay):
en las Fases 0–3 es local-first sin backend, y cuando tenga backend (Fase 5) su fuente de verdad
serán sus propias tablas, no `passes`. Decidido a propósito en la spec
`docs/superpowers/specs/2026-08-29-play-fases-0-2-design.md`, para que un futuro agente que
encuentre `play` sin pases lo lea como la excepción registrada aquí, no como un bug.

## 2026-08-29 (2) — Play tiene identidad visual de subapp (#931)

**Matiza el «no crear estética gaming independiente» de la issue #931.** BiblioPlay parte del
fundamento Paper (tokens, modo claro/oscuro) pero con acento cromático propio, más movimiento y una
escala de instrumento: debe expresar «estás jugando» por sí misma, no leer como una ficha más del
catálogo. Detalle en `docs/superpowers/specs/2026-08-29-play-fases-0-2-design.md`.

## 2026-08-29 (3) — `/partidas*` es accesible sin sesión desde Fase 1 (#931)

**No hace falta cuenta para jugar.** La partida se identifica por identidad (`uid` de sesión o
`anon`) y dispositivo, con clave de localStorage aislada por identidad para no filtrar la partida
entre cuentas del mismo dispositivo — misma clase de fuga que el arreglo #680 del service worker.
Decidido en `docs/superpowers/specs/2026-08-29-play-fases-0-2-design.md`.

## 2026-08-29 (4) — Los selectores de Commander viven en `commander/selectors.ts`, no en `core/` (#931)

**Desviación del árbol de la spec.** `docs/superpowers/specs/2026-08-29-play-fases-0-2-design.md`
§2 dibujaba `core/selectors.ts`, pero `describeEvent`, `finalRanking` y `lossConditions` dependen de
`CommanderState` (vidas, veneno, daño de comandante) y el `core/` tiene que quedarse neutro, sin
conceptos de Magic — es la misma regla que ya separa `commander/types.ts` de `core/types.ts`. Viven
en `src/lib/play/commander/selectors.ts`; `core/` no gana un fichero con ese nombre.

## 2026-08-29 (5) — El store re-deriva por replay completo en cada cambio, no memoiza incrementalmente (#931)

**Revierte a propósito una frase explícita de la spec** («El store memoiza incrementalmente»,
§2). `src/lib/play/core/store.ts` llama a `replay(committed, pending)` entero tras cada tap,
sellado o undo, en vez de aplicar solo el evento entrante sobre el estado ya derivado. Razón:
YAGNI — una partida son unos pocos cientos de eventos, el replay completo es imperceptible en un
`life_changed` o un `commander_damage`, y la ruta incremental es una optimización que se añade el
día que un profiler la pida, no antes. No se pierde la garantía que la spec perseguía: el gate de
Fase 2 (`docs/superpowers/specs/2026-08-29-play-fases-0-2-design.md` §8, «Reconstrucción») sigue
fijando que aplicación incremental ≡ re-reduce completo desde `game_started`.

## 2026-08-29 (6) — La consola de la partida: banda en vertical, flotante en horizontal (#931)

**Fase 1a, canvas de diseño.** La franja de deshacer / turno / crono / menú tiene DOS tratamientos
según la orientación, y no es un capricho estético sino aritmética de píxeles:

- **Vertical**: banda a todo el ancho entre las dos filas. Se probaron una cápsula centrada y una
  versión sin banda: recuperaban 10 y 14 px repartidos entre dos filas. No compensa.
- **Horizontal**: la banda son **68 px, el 17 % del alto**, y salen enteros del número de vidas
  (58 px en vez de 70). Ahí la consola sale del hueco horizontal y va flotando en el centro sobre
  paneles a pantalla completa, con 5 px de junta de fieltro.

Dos invariantes que hay que respetar al implementarla, las dos aprendidas descartando alternativas:

1. **El hueco de la consola flotante se RESERVA, no se supone.** Las cuatro cabeceras llevan padding
   lateral fijo. La variante que confiaba en que bajo la consola no hubiera nada se cae en cuanto
   hay un nombre largo o una insignia de monarca.
2. **Deshacer nunca pierde la etiqueta de QUÉ deshace.** Puede perder la palabra «Deshacer» (la
   flecha ya lo dice) pero no el «Ana −1»: sin eso hay que pulsar y mirar, que son dos acciones
   donde había una. El texto completo va en el `aria-label`.

El crono se deriva de `startedAt` — ni evento ni campo nuevos — y **vive aislado en su propio
componente**: un reloj dentro del componente que escucha el store repinta el tablero entero cada
segundo durante horas y con wake lock puesto.

Lo descartado y su medida, en la issue `tipo:acta` correspondiente y en el apéndice del canvas.

## 2026-08-29 (7) — La herramienta es Magic; Commander es un modo (#931)

**Deroga en este punto a `docs/superpowers/specs/2026-08-29-play-fases-0-2-design.md`**
(§2, §3, §5, §6), que quedó congelada antes de la fase 1a de diseño. Donde la spec
diga `commander`, manda esto.

`ToolId` pasa de `"commander"` a **`"mtg"`** y `src/lib/play/commander/` a
`src/lib/play/mtg/`. El `ToolId` identifica el JUEGO; lo que varía entre modos vive
en `mtg/modes.ts`:

| | vidas | daño cmd | umbral cmd | veneno | jugadores | comandantes |
|---|---|---|---|---|---|---|
| `commander` | 40 | sí | 21 | 10 | 2–6 | 1–2 |
| `duel` | 20 | **no** | — | 10 | 2 | 1 |

`setup.mode` viaja en `game_started`. `rules.ts` lee de la tabla en vez de tener 21 y
10 a pelo; el reducer saca de ahí los límites y **rechaza `commander_damage` en un
modo que no lo lleva** — configuración, no `if` sueltos.

**Añadir un modo es una fila mientras las reglas quepan en esa forma.** El día que un
modo necesite algo que no expresa —**Dos cabezas comparte vidas por EQUIPO**— deja de
ser configuración y pasa a ser motor. La señal es tener que inventar un campo que
ningún otro modo usa: no se fuerza en la tabla.

## 2026-08-29 (8) — El daño de comandante se cuenta por comandante, no por jugador (#931)

**Corrección de reglas, no preferencia.** Con partner, indexar `commanderDamage` por
jugador suma los dos comandantes contra el mismo umbral de 21 y **mata a alguien que
en la mesa seguiría vivo**. En Magic son 21 de CADA comandante por separado.

- `commander_damage.source` es un **id de comandante**, no un participantId.
- El participante lleva `commanders: MtgCommander[]` (1..`maxCommanders`), cada uno
  con **id propio**: el nombre es texto libre, se puede editar y dos jugadores pueden
  llevar el mismo comandante, así que no sirve de clave.
- Se materializa **siempre al menos uno**, aunque nadie escriba nada. Si no existiera,
  el daño no tendría a qué atribuirse y el reducer necesitaría un caso especial para
  los asientos sin rellenar. Dos entradas cubren partner, background y companion sin
  inventar tres conceptos.
- Los ids de comandante son únicos en toda la mesa: dos iguales mezclarían dos
  contadores y el umbral dejaría de significar nada. Validado en `initialMtgState`.
- Un comandante no puede hacerse daño a su propio dueño.

`commanderDamageBreakdown(state, playerId)` da el desglose que pinta el panel: una
fila por comandante con daño > 0, en orden de asiento. **Ni la suma ni solo el
máximo** — sumar es falso, y enseñar solo el peor esconde a los que se acercan.

`cardBackground` entra en el participante como **referencia** (id de tinte, y en el
futuro una URL), nunca bytes: un data-URI acabaría en el log de eventos y en el
snapshot de `localStorage` (issue #942).

## 2026-08-30 — El tablero se come el marco, y eso obliga a declarar el prerender (#931)

**Mecanismo, no estilo.** `/partida/activa` es la unica pantalla de Biblioshare sin topbar ni barra
de cinco: la mesa ocupa el dispositivo entero, y ese corte es lo que separa «configurar» de «jugar».
Lo decide `isFullscreenRoute(pathname)` (`src/components/nav/fullscreen-routes.ts`) y lo aplica un
componente cliente, `ChromeGate`, que envuelve las dos piezas de sesion del armazon —`Header` es de
servidor y no puede mirar la ruta por su cuenta—. La comprobacion vive **tambien** dentro de
`BottomNav`: el gate quita el arbol desde el armazon, y la copia deja el componente correcto aunque
alguien lo monte por su lado. Ojo con el prefijo: `/partidas` (los hubs) comparte las ocho primeras
letras con `/partida` y un `startsWith` a secas dejaria los hubs sin navegacion (hay test).

**Consecuencia que no se veia venir:** `/partidas` es la primera ruta del repo cuyo armazon llega a
prerenderarse de verdad, y ahi el chequeo de expiracion del token de Supabase —un `Date.now()` dentro
de `getCurrentUser`— aborta la ruta con «unstable value `Date.now()` while prerendering». Por eso
`app-shell.tsx` llama a `await connection()` antes de leer la sesion: declara ese subarbol como de
peticion. **No saca a nadie del shell estatico** —topbar y barra inferior ya viven bajo su
`<Suspense>` justo para eso (#435)— y no se ve en `/clubes` ni en `/buscar` porque esas paginas
son dinamicas enteras.

Regla que se deriva, y que costara tiempo a quien la ignore: **con Cache Components, leer la sesion o
`searchParams` en el cuerpo de una pagina saca la ruta entera del prerender.** El `?modo=` del hub
de Magic lo lee la ISLA con `useSearchParams`, no la pagina, por lo mismo.

## 2026-08-30 (2) — Dos cosas del canvas de la fase 1a que la implementacion movio de sitio (#931)

**Ambas por el mismo motivo: el contrato de eventos no las expresa.**

1. **El fondo de la tarjeta se elige en la CONFIGURACION, no en la hoja del jugador.** El canvas lo
   ponia en la hoja, pero `cardBackground` viaja dentro de `game_started` y no hay evento que
   cambie los datos de un participante con la partida empezada (issue #943). En la hoja solo podia
   salir apagado, y un control apagado que nadie sabe por que lo esta es peor que no tenerlo. Sigue
   siendo una REFERENCIA (`seat-1`..`seat-6`), nunca bytes: un data-URI acabaria en el log de
   eventos y en el snapshot de `localStorage` (#942). El panel lo pinta debajo de todo, para que la
   barra del asiento —que es del sistema, no del jugador— no desaparezca nunca.
2. **El resumen final NO celebra todavia.** `CelebrationEvent` es una union cerrada de cuatro
   eventos y sus tres alcances (`day`, `milestone`, `ever`) **deduplican**: respaldan una
   restriccion UNIQUE por usuario y clave. Ganar una partida se celebra TODAS las veces, asi que no
   cabe sin un alcance nuevo o una via solo-cliente. Es una decision del sistema de celebraciones, no
   un detalle de esa pantalla.

**Y una regla de UI que salio de un bug real:** las mitades tactiles de ±1 estan posicionadas, y en CSS
un elemento posicionado pinta por ENCIMA de los que estan en flujo aunque vayan antes en el DOM. Por eso
la botonera de veneno y comandante lleva `relative`: sin ella, tocar «veneno» sumaba vida.

## 2026-08-30 (3) — Revisión UX de la fase 1: jugar es lo primario, configurar es lo opcional (#931)

Una revisión de producto sobre la fase 1 recién construida dejó tres decisiones de forma:

1. **«Jugar ya» es el camino primario y la configuración es opcional DE VERDAD.** El hub de Magic
   arranca la partida él mismo (modo + cuántos sois, dos toques hasta el tablero); la pantalla de
   configuración pasa a ser el camino secundario y se reordena: «Empezar» arriba siempre activo, y
   nombres/mazos/comandantes plegados en un `<details>` cuyo resumen enseña la mesa. Antes el botón
   quedaba bajo cuatro tarjetas de campos y la pantalla entera se leía como un formulario
   obligatorio que había que dejar en blanco. En revancha la mesa abre desplegada: a esa pantalla
   se viene justo a repasar quién sigue sentado.

2. **El acceso a Partidas va por shortcuts, no por la navegación pública.** Decisión explícita del
   usuario: shortcut en el manifest de la PWA (mantener pulsado el icono → «Nueva partida») y su
   equivalente nativo para la APK de Capacitor (issue aparte, plugin de app shortcuts). La entrada
   del menú «Tú» se queda como está y la barra de cinco no se toca. Consecuencia asumida: el
   anónimo que navega la web sigue sin ver Partidas en ninguna navegación — llega por URL o por
   shortcut.

3. **El vacío de los hubs en escritorio se llena con contenido real, no con promesas.** «Tu mesa
   habitual» (la última mesa de `table-memory`, jugable en un toque con el turno rotado — la
   convención de revancha) y «Cómo funciona» en tres pasos. La plantilla del hub gana una columna
   `aside` en `lg` donde el historial (fase 7) encajará sin recolocar nada. Sigue vigente la regla
   de no pintar secciones que no existen: sin mesa recordada, la tarjeta no sale.

**Y un agujero que la revisión encontró:** el tablero se come el chrome entero y no tenía salida que
CONSERVARA la partida — en PWA/APK instalada (sin botón atrás en iOS) solo se podía descartar. La
hoja de la partida gana «Salir de la mesa · se queda guardada».

## 2026-08-30 (4) — Lo que enseñó la primera partida real en un móvil (#931)

Tres arreglos que salieron de jugar de verdad, no de los e2e (que corren en viewport de móvil
pero no son un pulgar ni una mesa):

1. **El color del asiento tiñe el panel POR DEFECTO.** El setup enseñaba el swatch del asiento
   como elegido (`?? seat-N`), pero el borrador solo lo guardaba si lo TOCABAS: con «Jugar ya» o
   sin tocar nada, `cardBackground` llegaba `undefined` y la mesa salía monocroma. El fallback
   vive en el PANEL (no en `toSetup`): así repara también las partidas ya guardadas.

2. **El reparto de la mesa se elige por presets VISIBLES, no alternando dos atributos.** «Girar»
   y «repartir» por separado obligaban a ciclar a ciegas. Ahora la hoja de la partida enseña
   miniaturas del tablero real —salen de `resolveLayout`, el mismo módulo que pinta la mesa, así
   que no pueden mentir— agrupadas en «móvil de pie» / «móvil tumbado», con los asientos en su
   color. Elegir una fija orientación y familia a la vez; «Automático» sigue siendo el primero.

3. **Los textos no pueden quedar en «Juga…».** En un móvil estrecho, la consola cedía el nombre
   del turno al hueco del deshacer aunque no hubiera nada que deshacer (ahora, sin nada que
   deshacer, queda solo la flecha) y las filas del overlay de daño truncaban el nombre a favor de
   los botones (ahora son dos líneas: el nombre manda en la suya, y los botones suben a 44 px,
   que además les tocaba por `tap-44`).

## 2026-08-30 (5) — El selector manda sobre la orientación; el sensor del móvil, no (#931)

Pregunta directa del usuario: ¿se puede bloquear el giro de pantalla y que sea el selector de
presets quien gire la mesa? Respuesta: sí, y sin pedir permisos — **contra-rotación por CSS del
escenario entero**, no `screen.orientation.lock()` (que solo existe en fullscreen y en iOS no
existe en absoluto). Si el preset pide una orientación y el viewport tiene la otra, el tablero se
gira 90°; si el SO ya rotó la pantalla, no se gira dos veces. Funciona igual en pestaña, PWA y APK.

La regla fina: **«Automático» sigue al viewport y no gira nunca** — sin esa excepción, un
escritorio apaisado saldría de canto por el default `portrait` de las preferencias. De regalo,
auto en pantalla ancha ahora reparte tumbado (consola flotante) en vez de suponer un móvil de pie.

Las hojas (`<dialog>` en el top layer) quedan fuera del transform del ancestro por cómo funciona el
top layer: salen derechas para quien coge el móvil. El overlay de daño sí gira con su panel — mira
a quien está sentado ahí.

## 2026-08-30 (6) — Segunda ronda sobre partida real: geometría sin medidas y contadores de esquina (#931)

1. **A 0° y 180° el panel NO se mide: va en flujo con `h-full w-full`.** `rotate(180deg)` deja la
   caja idéntica, así que solo los laterales (±90) necesitan la caja medida e intercambiada. La
   versión que centraba TODAS las rotaciones con la medida del ResizeObserver se descuadraba en
   móvil real (barra de color y botonera desplazadas o cortadas) cuando la barra del navegador
   aparecía o se escondía y la medida llegaba un frame tarde. Regla: la medida solo puede decidir
   cosas que toleren un frame de retraso (el tamaño del número, sí; la geometría, no).

2. **Los contadores son chips de esquina, no medias filas.** Veneno y daño de comandante ocupaban
   el ancho entero del panel siendo situacionales. Ahora: ancho al contenido, 44 px de alto (son
   el objetivo del pulgar; `tap-44` no sirve dentro del overflow del panel), y a cero solo el
   icono atenuado. El racimo es el sitio donde entrarán los contadores genéricos (energía,
   experiencia, tesoros…) cuando el motor los tenga — diseño acordado sobre la app de referencia
   del usuario: chip solo cuando el contador existe, picker en la hoja del jugador (issue #953).

## 2026-08-30 (7) — En el daño de comandante, el número ES el control (#931)

Tercera ronda sobre partida real. Las filas del overlay (nombre + contador + botones +1/+5) eran
tan altas que con la mesa llena había que desplazarse. Ahora es una rejilla de celdas compactas —
TODOS los rivales a la vez— y la celda entera es el control: **tocar suma 1** (la ráfaga sigue
fundiendo toques en un evento) y **mantener pulsado revela las mitades de −/+**, la misma anatomía
que las vidas del panel.

La pulsación larga rompe a sabiendas la regla de «un toque, no una pulsación larga» (comentario en
player-panel sobre abrir la hoja): aquí es aceptable porque NO es la única vía — el camino sin
puntero es tocar (+1, botón accesible) y deshacer desde la consola, y una vez reveladas las mitades
son botones de verdad, enfocables. El umbral letal sale de `modeConfig`, no de un 21 escrito.

## 2026-08-30 (8) — El daño del PROPIO comandante vale, y la rejilla nunca se desplaza (#931)

Dos arreglos más de la misma partida real:

1. **El reducer prohibía el daño de un comandante a su propio dueño, y era una regla inventada**
   (había hasta un test defendiéndola). Los 21 cuentan el daño de combate de UN comandante dé
   igual quién lo controle: te lo roban, una pelea, una redirección. Se quita la validación, el
   desglose (`commanderDamageBreakdown`) incluye al propio, y en la rejilla del overlay el
   comandante propio va AL FINAL marcado «tuyo» — posible, pero fuera de donde caen los pulgares.
   Lección: una validación de reglas de juego se contrasta con las reglas, no con la intuición.

2. **La rejilla del daño usa `auto-rows-fr`**: las filas se reparten el alto disponible, quepan 2
   o 5, y el desplazamiento desaparece por construcción — la altura fija por celda (64 px) seguía
   desbordando los paneles cortos del reparto tumbado.

## 2026-08-30 (9) — La consola flotante se retira: banda con fila propia en TODAS las orientaciones

La decisión 2026-08-29 (6) puso la consola FLOTANDO en el centro cuando la mesa va
tumbada, para no gastar 68 px de alto. En la partida real del 2026-08-30 se vio el
fallo estructural: tumbada, TODAS las cabeceras pegan sus nombres a la franja
central — exactamente donde flota la consola (z-20) — y los nombres quedaban
intocables: sus hojas eran inaccesibles. Ninguna reserva de padding lo arregla
(la consola mide ~300 px; el px-9 reservaba 36).

Resolución: la consola es SIEMPRE banda con fila `auto` en la rejilla, en las tres
familias y las dos orientaciones — con fila propia no puede tapar nada, por
construcción. Se compacta (py-1, menú 32 px) para que el coste tumbada sea mínimo:
el número de vidas baja de 78 a ~76 px, medido con `lifeFontSize`. El px-9 de las
cabeceras que reservaba el hueco se recupera (px-2.5). `ConsoleMode` desaparece
del módulo de layout.

En la misma pasada, afordancia de las hojas (feedback de la misma partida: «los
botones no parecen accionables, están todos mezclados»): las filas de acción van
en grupos `SheetGroup` — caja con borde, separadores `divide-y` entre filas y
chevron `›` en cada una. Las acciones que acaban la partida (finalizar, descartar;
gana/eliminado en la hoja de jugador) van en su propia caja, separadas de los
ajustes.

## 2026-08-30 (10) — El store de Play hidrata asíncrono: loading no es «no hay partida»

Fase 3 de #931 mueve la partida activa de `localStorage` (síncrono) a IndexedDB
(asíncrono, `src/lib/play/core/db.ts`). Eso cambia el contrato que la UI recibe del
store: `getSnapshot()` ya no puede devolver directamente `game: ActiveGame | null`
porque en el primer render no se sabe todavía si hay partida — IndexedDB no se lee
antes de pintar. `PlayStoreSnapshot` (`src/lib/play/core/store.ts`) queda como:

```ts
type PlayStoreSnapshot =
  | { status: "loading"; game: null }
  | { status: "ready"; game: ActiveGame | null };
```

`status: "loading"` y `status: "ready", game: null` NO son el mismo estado y la UI
no puede tratarlos igual. `GameScreen` (`src/components/play/game-screen.tsx`)
pinta fieltro vacío sin mensaje mientras hidrata, y solo enseña el vacío de «no hay
ninguna partida en curso» (`play.empty.noActiveGame`) una vez `status === "ready"`
confirma que no hay nada que recuperar. Tratar `loading` como «no hay partida»
sería el parpadeo que la spec de fase 3 prohíbe: un frame de vacío-con-salida (o
peor, una redirección) antes de que la lectura a IndexedDB complete, en CADA
recarga de `/partida/activa` — el camino más común de esta pantalla.

**El CAS por `rev` (`writeActive` en `db.ts`) es la única defensa contra pestañas
concurrentes.** Sin backend ni locks reales, dos pestañas de la misma partida
(la sesión sobrevive a cerrar una pestaña, no solo a recargar) pueden escribir
casi a la vez; `rev` es un contador monótono por registro y la escritura ocurre
DENTRO de la transacción de IndexedDB — si el registro en BD ya tiene un `rev`
igual o mayor, la escritura entrante pierde y no pisa el estado más nuevo. No hay
merge: gana la escritura cuyo `rev` de partida es más alto, tal cual ya lo
observa el mirror por `BroadcastChannel` entre pestañas.

`parseSnapshot` (antes separaba parseo de forma y replay de semántica en dos
pasadas) ahora se apoya en `parseLog`, que valida forma, sella la ráfaga
`pending` y hace UN solo `replay`, devolviendo `{ log, state }` juntos en una
pasada (cierra #936). Evita el caso en que una forma válida pero una semántica
inconsistente (evento que el reducer rechaza) se detectara tarde, en un segundo
paso separado del parseo.

## 2026-08-30 (11) — La cola de escrituras de Play solo ejecuta lo que sigue vigente

Una tarea encolada en `writeChain` (src/lib/play/core/store.ts, `persistCurrent`) se
serializa al encolarse pero se ejecuta más tarde; entre medias puede haber pasado un
commit local posterior o una adopción por CAS/espejo. Decisión: **la tarea comprueba al
ejecutarse que el estado que serializó sigue siendo el vigente** (`snapshot !== current`
→ se salta). Consecuencias deliberadas:

- Una escritura intermedia superada por un commit local posterior NO se ejecuta: la
  siguiente lleva el log completo (superset), así que la BD alcanza el estado actual
  antes y la ventana de crash se estrecha.
- Tras perder un CAS y adoptar el registro ganador, las escrituras rancias que quedaban
  en cola NO resucitan en la BD un estado que la memoria ya no muestra. Invariante que
  se gana: **la BD nunca contradice la memoria local**.
- Coste asumido: una escritura intermedia saltada ya no detecta su conflicto entre
  pestañas; lo detecta la final. Sigue dentro del sobre «winner takes all» documentado
  en los tests del espejo.

Verificado en la re-review final de fase 3: toda mutación de `rev`/`snapshot` o bien
encola su propia persistencia de reemplazo detrás de la tarea saltada (misma FIFO), o
es una adopción tras la cual la BD ya coincide — no existe camino que invalide una
tarea sin dejar reemplazo. Origen: review final de la rama de fase 3 (PR #957/#958).

## 2026-08-30 (12) — Puntuación por rondas: target informativo y presets que solo prefijan

Fase 4 de #931 añade la segunda herramienta de Play. Tres decisiones de forma, más el
resultado del gate «¿cuánto tocó del core?» que la fase llevaba como condición de éxito.

**El límite (`ScoreTarget`, `src/lib/play/score/types.ts`) es informativo, no un fin de
partida.** `scoreReducer` (`src/lib/play/score/reducer.ts`) no conoce el target: nunca
fuerza `status: "finished"` al alcanzarlo. Quien decide que se ha llegado es el selector
`limitReached` (`src/lib/play/score/selectors.ts`), y la única consecuencia es que
`ScoreBoard` (`src/components/play/score/score-board.tsx`) muestra una banda con un botón
«Finalizar» — no bloqueante: se puede seguir apuntando rondas con la banda visible, tal
como cubre el tercer test de `e2e/partidas-puntuacion.spec.ts`. La semántica funciona en
ambas direcciones porque `target.kind === "points"` compara con `>=` sobre los totales
sin mirar `direction`: con `"highest"` llegar te da la victoria (UNO a 500); con
`"lowest"` llegar te condena y gana quien menos tiene (golf, dominó). Es la misma lectura
que ya dejó el comentario de `ScoreTarget` en `types.ts`, confirmada aquí por el test.

**Los presets (`ScorePresetId` en `score-preset-chooser.tsx`) son prefill puro, nunca
modos.** A diferencia de mtg (donde el modo decide vidas iniciales y si aplican los 21 de
comandante, algo que el motor sí valida), «Libre», «A N rondas» y «A X puntos» solo
deciden qué número trae precargado el formulario de configuración
(`SCORE_PRESET_PREFILL`) y el target de «Jugar ya». `ScoreSetupForm` deja cambiar ese
número o desactivar el límite sin que el motor rechace nada: hay una sola herramienta de
puntuación, no tres. El tercer test del spec lo ejercita end-to-end: preset «A X puntos»
(prefill 100) se reconfigura a 20 en el formulario y el motor arranca con exactamente ese
valor.

**Una ronda entera es un evento, no una celda.** `round_scored` da de alta una ronda con
una puntuación por asiento; `round_edited` la sustituye entera (`reducer.ts`, caso
`round_edited`). En la UI, tocar CUALQUIER celda de la columna de una ronda abre la misma
hoja con los valores de esa ronda completa (`ScoreBoard`, `setSheetRound(index)` no
depende de qué asiento se tocó) — no hay edición por celda suelta. La consecuencia
gratuita es que deshacer una edición es deshacer LA RONDA: como el store reconstruye el
estado por replay del log (`undoLast` en `core/log.ts`) y no por reversión manual de
campos, quitar el evento `round_edited` basta para que la ronda vuelva a sus valores
anteriores sin lógica de deshacer específica de puntuación. Verificado en el primer test
del spec (editar la ronda 2, deshacer, comprobar que el total vuelve al de antes).

**Resultado del gate del core.** La condición de éxito de la fase era que añadir una
segunda herramienta NO obligara a tocar el motor genérico (`src/lib/play/core/`), solo
los registros. Verificado con `git diff main...HEAD --stat -- src/lib/play/core`: el
único cambio de las nueve fases-tarea es

```
src/lib/play/core/types.ts | 2 +-
1 file changed, 1 insertion(+), 1 deletion(-)
```

— la línea `export type ToolId = "mtg" | "score";`. Nada de `store.ts`, `log.ts`,
`db.ts` ni `game-screen.tsx` cambió: la pantalla instrumento compartida y la persistencia
resolvieron la herramienta nueva enteramente a través de los dos registros
(`src/lib/play/tools.ts` de dominio y `src/components/play/tool-views.tsx` de UI), tal
como preveía la spec de fase 4. Es la confirmación práctica de que la frontera
core/herramienta trazada en fases 0-3 aguanta una segunda herramienta con reglas propias
(target informativo, sin turno, sin asientos rotables) sin ensancharse.

## 2026-08-30 — Los shells de Play se cachean en el SW aunque Next los marque personales

**El problema.** Play es local-first a propósito (la partida vive en IndexedDB, funciona en
modo avión), pero sus pantallas no: `/partidas*` y `/partida/activa` llevan un boundary de
sesión (`connection()` + `getCurrentUser` para la clave de identidad del store), Next las
sirve con `Cache-Control: private, no-store`, y `swCacheableDocument` (#680) rechazaba
guardarlas — sin red, el SW servía `/offline` y el dominio sobrevivía al avión pero sus
pantallas no. Aplica igual a la PWA y al APK (mismo SW en el WebView remoto).

**La decisión.** Excepción quirúrgica en `public/sw.js` (v5): un documento cuya ruta pasa
`swOfflineShellRoute` (`/^\/partida(s)?(\/|$)/`) se guarda como salvavidas aunque venga
marcado `no-store`, y no se borra del caché por un error transitorio del servidor. NO
reabre #680 porque (a) lo único por-usuario en ese HTML es el id de identidad serializado
hacia las islas — el estado de juego se hidrata de IndexedDB en el cliente —, y (b) el
purge de logout ya tira `CACHE_NAME` entero, así que la copia muere con la sesión, igual
que el resto de documentos. Los payloads RSC siguen sin tocarse: verificado que offline
Next degrada la navegación cliente a navegación completa y esa sí la sirve el caché.
Verificación con Playwright contra build de producción (tablero con su partida tras
recarga offline, hub, setups; `/coleccion` sigue cayendo a `/offline`; el purge deja solo
`/offline`). No se añade e2e permanente: exigiría build de producción como `sw-rsc.spec.ts`
(opt-in `SW_E2E=1`) y el guardado en Cache Storage es asíncrono respecto a la navegación —
demasiado flaky para el harness normal.

## 2026-08-31 — Play fase 5: espejo local como fuente del historial
- La UI de «Guardadas» lee SOLO IndexedDB; un sincronizador de fondo (push/pull)
  la iguala a `play_games`. El servidor manda sobre lo synced; un pending local
  jamás es pisado por el pull.
- Una tabla JSONB (log íntegro en `events`) en vez de eventos por filas: las
  filas por evento solo pagan cuando llegue el multiplayer (fase 9).
- Adopción de partidas anon: banner explícito al entrar, nunca automática.

## 2026-08-31 — Play fase 6: jugadores habituales
- Habituales solo con sesión: anon monta mesa con invitados, sin espejo anon ni adopción.
- El log y el summary embeben COPIA del nombre: renombrar/borrar un habitual no reescribe
  partidas guardadas. Las stats futuras agregan por playerId.
- planSync y el ejecutor de espejo son genéricos y los comparten guardadas y jugadores:
  un fix de reconciliación se hace UNA vez.
- Editar el nombre de un asiento asignado degrada a invitado; el habitual se renombra solo
  desde gestión (regla visible, sin renombrados por accidente).

## 2026-08-31 — Play: etiqueta de juego en puntuación
- La etiqueta viaja en el LOG (gameName en setup + evento game_labeled, aceptado también
  en finished): nunca edición a mano del summary guardado — el summary siempre se deriva.
- Chips de juegos anteriores derivados del historial local; sin entidad «juego» ni sync.
- Agrupación case-insensitive de stats: decisión diferida a la fase de estadísticas.

## 2026-08-31 — Randomizer como acompañante fuera del slot de partida

- El «Aleatorio» usa el estilo de motor de Play (eventos + reducer puro; el azar
  se resuelve al despachar y el resultado viaja en el payload) pero NO entra en
  ToolId/playTools: el slot `active` es único por identidad y el randomizer se
  usa durante otra partida — entrar al registro la pisaría.
- Persistencia en store IDB propio `companion` (DB v4) con el mismo CAS que
  `active`; sin Supabase ni historial (una tirada no es una partida).
- El log se compacta al pasar 200 eventos re-basando el estado y conservando los
  últimos 20 (el feed enseña 20; deshacer más allá no tiene caso de uso).

## Aleatorio visual: la animación es teatro hacia un resultado ya emitido (2026-08-31)

Los escenarios animados del Aleatorio (cubo 3D, moneda, ruleta, bolsa) se montan
como capa de presentación pura: el azar se resuelve y se emite ANTES de animar,
y la animación coreografía hacia ese resultado (crash-safe; el feed va por
delante del teatro ~1 s, asumido). Se descartó emitir al terminar la animación
(estado «pending» nuevo en el motor, tiradas perdibles al cerrar) y las librerías
de animación (+30 kB para lo que CSS 3D ya hace). El azar visual de relleno vive
en los componentes, jamás en el reducer. Spec:
docs/superpowers/specs/2026-08-31-play-randomizer-visual-design.md

## Aleatorio: coins_flipped conserva a coin_flipped, y el feed lee feedRow (2026-08-31)

Las monedas múltiples entraron como evento NUEVO `coins_flipped` {count, results[]}
(una tirada = una entrada de feed y un deshacer) en vez de ensanchar el payload
de `coin_flipped`: los logs persistidos en IDB deben re-jugar, así que el evento
viejo se conserva válido en el reducer para siempre aunque la UI ya no lo emita.
Misma iteración: `describeRandomEvent` y el namespace i18n `play.random.log`
murieron a favor del selector `feedRow` (etiqueta/valor/desglose estructurados)
— una sola fuente para el feed visual; el switch se dejó exhaustivo sin default
para que un evento nuevo rompa la compilación y no pinte una fila en blanco.
Specs: 2026-08-31-play-random-multi-design.md y
2026-08-31-play-random-hierarchy-design.md.

## Reloj de partida: el tiempo se deriva de timestamps, nunca de un contador vivo (2026-09-01)

El segundo acompañante (reloj de ajedrez + cuenta atrás) guarda en el log los TOQUES
(turn_passed, pausa…) con su timestamp, y el reducer «liquida» el tiempo transcurrido
entre eventos; el tick de pantalla es solo UI (`remainingAt(state, now)`). Cerrar la app
a mitad de turno no pierde tiempo. Se descartó el contador con setInterval + persist
periódico (pierde el intervalo final y rompe el patrón de companions). Consecuencias
asumidas: un reloj del sistema hacia atrás se CLAVA al `lastEventAt` vigente al emitir
(el replay de logs guardados sí lanza ante `at` no monotónico — registro corrupto se
descarta), y la monotonía es parte del contrato del log. De paso, el hook del Aleatorio
se generalizó a `useCompanionStore` (core) con la clave vieja intacta; el reloj usa
`{identity}:clock` en el mismo almacén `companion`. Spec:
docs/superpowers/specs/2026-09-01-play-clock-design.md.

## Recursos: reconciliación por nombre y clamp en vez de rechazo (2026-09-01)

El gestor de recursos guarda el invariante de `values` (una entrada por def compartida y
una por def×jugador) RECONCILIANDO en cada evento que cambia jugadores o defs: quien
permanece conserva su valor, lo nuevo nace al inicial, lo que desaparece se borra. Renombrar
= quitar y crear (pierde el valor, asumido y en spec). Y `adjusted` CLAMPA el resultado a
−9999..9999 en vez de lanzar: un ajuste de mesa nunca muere en silencio por pasarse — la
excepción deliberada a la regla «payload inválido lanza» de los companions (combinación
inexistente o delta 0 sí lanzan). El gesto de mantener acumula en LOCAL y emite un único
evento al soltar: un gesto = un deshacer, y el log no se llena de ±1. Spec:
docs/superpowers/specs/2026-09-01-play-resources-design.md.

## Turnos: la ronda sube al envolver POSICIONES, no al contar vueltas (2026-09-01)

El tracker de turnos decide el cambio de ronda con una regla puramente posicional: con
dirección 1 la ronda sube cuando el índice nuevo (entre vivos) es ≤ que el viejo; con
dirección −1, simétrico. Ventajas: determinista bajo eliminados y cambios de dirección,
gratis en el replay, y sin estado extra («quién abrió la ronda» se descartó porque el
starter puede caer eliminado). Consecuencias asumidas: retroceder hacia el asiento 0 no
completa vuelta, y dos envolturas consecutivas son IMPOSIBLES (cada envoltura aterriza en
el mínimo vivo y el siguiente avance siempre sube) — un salto suma como mucho una ronda.
Eliminar al activo avanza ANTES de marcarlo (con su ronda si envuelve). La spec §4 se
enmendó al descubrirlo en review: prometía testear «skip que envuelve dos veces», caso
inalcanzable. Spec: docs/superpowers/specs/2026-09-01-play-turns-design.md.

## El selector de jugadores es UNO solo, y la mesa de puntuación son fichas (2026-09-01)

Elegir jugadores se hacía de cinco maneras distintas: fichas de asiento copiadas y pegadas
en Reloj, Recursos y Turnos; input + botón «Añadir» + lista de chips en Aleatorio; y un
contador 2-8 con tarjetas de campos plegadas tras «En la mesa» en Puntuación. El selector
vive ahora en `SeatToken` (átomo: círculo de 44px con su rótulo) y `SeatPicker` (fichas de
color que quitan, habituales atenuados que sientan, ficha «+» que despliega el único
input), y los cuatro acompañantes lo comparten. Triplicado tenía un coste real: el rótulo
del «+» («Añadir jugador», dos palabras en una columna de 56px sin `text-center`) se partía
en dos líneas pegadas a la izquierda, descolgado del círculo, y había que arreglarlo tres
veces; el cuarto acompañante ni siquiera tenía fichas.

Puntuación NO puede usar `SeatPicker` —sus asientos llevan identidad (`playerId`/`userId`)
y admiten nombre vacío—, así que compone `SeatToken` con su propia lógica: el número de
fichas ES el número de jugadores (adiós al contador 2-8), un asiento sin nombre enseña su
número y sigue valiendo «Jugador N» (empezar sin escribir nada, decisión de 2026-08-30, se
conserva), tocar una ficha abre el panel de ESE asiento (nombre + `RegularPicker` +
«Quitar asiento») y tocar un habitual lo sienta en el primer asiento libre en vez de añadir
uno —añadir dejaría a los cuatro anónimos del prefill colgando junto al recién llegado—.
Con add/remove por el medio el id de asiento ya no puede derivarse del índice (`p3`
duplicado): `nextSeatId` toma el primer libre. MTG se queda como estaba: sus asientos
llevan mazo, uno o dos comandantes y fondo de tarjeta, y eso no cabe en una ficha.

## Las fichas de habitual no se cortan en silencio (2026-09-01)

El selector enseñaba los seis primeros habituales y callaba el resto — con más de seis, la
fila no coincidía con la lista de «Tus jugadores», que es lo que reportó el usuario. Y el
orden venía de `getAll` sobre la clave primaria (un UUID), o sea arbitrario: cuáles eran
«los seis» cambiaba sin criterio. Tres cambios: `usePlayers` ordena alfabéticamente en la
ÚNICA fuente, así que la hoja del hub, los chips del setup y las fichas enseñan a la misma
gente en el mismo orden; lo que no cabe en la primera tanda se ofrece en una ficha «+N» que
despliega el resto (`visibleRegulars`, pura y testeada); y escribiendo en el «+» de los
acompañantes se filtra por prefijo SIN tope, que con veinte habituales es más rápido que
recorrer la fila y de paso evita crear un invitado duplicado de alguien que ya es habitual.

Consecuencia en la mesa de puntuación: con las fichas arriba, los chips de `RegularPicker`
bajo el campo repetían a la misma gente. Ahí los chips pasan a salir solo AL ESCRIBIR
(`suggestOnEmpty={false}`); en mtg siguen saliendo con el campo vacío, porque allí no hay
fichas y los chips son lo único que hace descubribles a los habituales (spec fase 6 §6).

## La ficha de asiento se toca para abrir, nunca para quitar (2026-09-01)

En los acompañantes tocar una ficha quitaba al jugador y en puntuación la abría: la misma forma con dos
acciones opuestas, y la primera sin deshacer. Se unifica en `SeatRow`: tocar selecciona y abre el panel;
quitar vive dentro. Los acompañantes no renombran (identifican por nombre; renombrar sería quitar+añadir).

## Los recursos llevan glifo propio y se ajustan con `resource_updated` (2026-09-01)

Los iconos eran emoji del sistema: `🪙`/`🪨` son Emoji 13 y salían en blanco en Windows 10 y Android < 11,
además de contravenir DESIGN.md. Diez glifos SVG en `resource-icons.tsx`; el id viaja en el campo `emoji`
(≤ 8 chars, reducer intacto) y los eventos viejos siguen pintando su texto. Los presets crean de un toque
(inicial 0, jugadores) y el panel de la ficha emite `resource_updated`, que solo toca la definición: los
valores ya ajustados se conservan; los que seguían en el inicial viejo pasan al nuevo, para que configurar
después de crear deje a todos en el inicial.

## Sin `type=number`, `select` ni `checkbox` en BiblioPlay (2026-09-01)

Tras la critique visual (25/40): la hoja de ronda va con chips ±5/±10/±20 y −/+ con mantener, el límite
de puntuación es Libre/Rondas/Puntos con `TargetStepper` (paso 1 rondas, 5 puntos) en hub y config, la
config de MTG son fichas con panel + chips de vidas + fichas de quién empieza, el equipo de Aleatorio se
elige con chips 2..N-1 y la bolsa se rellena tras un «+». Única excepción: las caras del `d?` del
Aleatorio, ya tras su chip.

## El número del stepper no lleva aria-live en setups ni hubs (2026-09-01)

El e2e del tablero (`/partida/activa`) cuenta exactamente una live region. Con Cache Components el DOM de
la ruta anterior queda congelado y oculto (`display:none`) tras `router.push`, así que un `aria-live` en
una pantalla de setup o de hub se suma a esa cuenta aunque esté invisible (issue #1003). Los steppers
llevan `aria-label` en sus botones y en el número visible, sin `aria-live`.

## 2026-09-02 — Mascota RPG: todo lo derivable se deriva

Cierre de la fase 1 (spec `docs/superpowers/specs/2026-09-02-mascota-rpg-design.md`). Los tres porqués
que fijan el contrato:

- **Derivado vs libro mayor.** XP, atributos, nivel y etapa se calculan cada vez a partir de las tablas
  que ya existen (`progress_sessions`, `passes`, `notes`, posts de club…); no hay una tabla de XP que
  sumar. Consecuencia directa: los usuarios con historial no empiezan de cero, rebalancear pesos es
  cambiar `balance.ts` y no hay ganchos nuevos que mantener en cada escritura del dominio — la lección
  de #459 con las celebraciones, donde los ganchos se olvidan.
- **Rig por partes vs frames.** Se compararon tres formas de animar el companion: cuerpo rígido (barato
  pero muerto), frames por capa (sprite sheet clásico, coste = clases × capas × animaciones × frames, y
  la IA falla manteniendo coherencia entre frames) y rig por partes. Gana el rig porque una animación se
  define una vez (`transform` + `transform-origin` sobre cada pieza) y vale para las seis clases.
- **Humor sin castigo.** La mascota es un espejo, no una máquina de culpa: nunca pierde nivel ni
  atributos por inactividad. Lo único que baja sin uso es el humor (capa cara + animación idle), y
  vuelve al entrar. No hay bocadillos espontáneos ni avisos de «te echo de menos» — el humor se ve, no
  se anuncia.

**Calibración contra prod (solo lectura, 9 perfiles reales, Task 10).** Con la fórmula aproximada de la
spec (minutos/10 + terminados×10 + notas×3 + posts×3 + días activos×2, activos ≈ nº de sesiones) el
usuario más activo de prod rondaba 1 600 XP estimados. El divisor de referencia de la spec (50, nivel 10
= 4 050 XP) lo dejaba en nivel 6; ni siquiera el ejemplo de la propia spec (25, nivel 10 = 2 025 XP)
llegaba (nivel 9). Se baja `BALANCE.level.divisor` a **15** (nivel 10 = 1 215 XP): el usuario más activo
queda en nivel 11 (adulta) con margen, y como el resto de fuentes de XP de la spec (valoraciones, votos,
rachas, sagas completadas…) no entran en esta estimación aproximada, el XP real solo puede ser mayor —
el margen es conservador, no ajustado al límite. Detalle de la tabla y el cálculo en el informe de
Task 10 (`.superpowers/sdd/task-10-report.md`).

## 2026-09-02 — Mascota: «Qué la sube» enseña totales, no los últimos siete días (acta)

La spec (`docs/superpowers/specs/2026-09-02-mascota-rpg-design.md` §7) pedía que la sección «Qué la
sube» mostrara, por atributo, lo aportado en los últimos siete días. La fase 1 enseña totales de
siempre: `PetCounts` (`src/lib/pet/counts.ts`) no lleva ventana temporal, y `getPetCounts` ya hace
~12 `select` por página; una franja de siete días exige una segunda pasada filtrada por fecha sobre
las mismas tablas, coste que no compensaba para el cierre de fase 1. El objetivo de la sección — que
la mascota no parezca arbitraria — lo cubren los totales junto con el fichero de balance
(`balance.ts`, calibrado contra prod): el usuario ve de dónde sale cada punto, aunque no acotado a la
semana. Se registra como issue #1022 para que nadie lea la spec y dé la ventana de siete días por
implementada.

## 2026-09-02 — Mascota: el historial volcado es una dote con tope, no actividad

**Problema.** `deriveAttributes` contaba todo pase `completed` como obra terminada (INT ×10), y
lo mismo con las valoraciones de pase (SAB), las obras y autores nuevos (DES) y los géneros (INT).
Quien llega de Goodreads/Letterboxd o vuelca a mano lo que leyó hace años entra con cientos de pases
de golpe. En prod (2026-09-02) dos de los cuatro usuarios con pases tenían ~148 terminados y el 95 %
eran retroactivos o nacidos en un día de ráfaga: INT ~1 500 frente a decenas en el resto, `suggestClass`
proponía wizard a todo el mundo y la calibración del divisor (entrada anterior) se había hecho sobre
ese XP inflado. La mascota debe crecer con lo que haces EN la app, no con lo que ya habías leído.

**Decisión.** `splitPassHistory` (`src/lib/pet/counts.ts`, pura, con tests) separa cada pase en
*vivido* u *historial* sin columna nueva —`passes` no marca el origen y añadir una columna no
arreglaría las filas ya existentes—. Es historial si cumple cualquiera de:

- `finished_on` anterior al día LOCAL de `created_at` (se registró hoy una lectura pasada);
- `created_at` a medianoche UTC exacta (solo el importador inserta sin hora, al fechar relecturas
  pasadas con `historicalCreatedAt`; en prod hoy no hay ninguna, pero el camino existe);
- su día de alta tiene `BALANCE.history.burstMin` (10) pases o más: un volcado. Tapa el hueco del
  importador, que cierra con la fecha del import los CSV sin *Date Read* y por eso no parecen
  retroactivos. Diez es holgado frente a las ráfagas reales (138-143) y no pilla a quien apila cinco
  libros una tarde.

Lo vivido pesa como antes. El historial solo entra como **dote con tope**: `INT.perHistoricalPass`
2 × hasta 50 terminados (máx. 100 INT) y `DES.perHistoricalWork` 1 × hasta 50 obras distintas (máx.
50 DES). Reconoce que leíste sin decidir la clase. Valoraciones, autores y géneros del historial no
suman. Excepción: para dar por completada una saga vale cualquier pase terminado, también histórico,
porque seguir la saga ya es un acto en la app y el número de sagas está acotado.

**Efectos colaterales.** Desaparece `DES.perImportedRow`/`importedRowCap`: contaba
`pending_import_rows` resueltas, que en prod eran cero para todo el mundo (el importador normal no
pasa por ahí); la dote de obras del historial lo sustituye con los mismos números. Como el nivel se
deriva y este cambio lo BAJA, `getPetSnapshot` ahora también guarda `last_level`/`last_stage` cuando
descienden —sin celebración—, para que la siguiente subida real se celebre y no quede tapada por un
nivel guardado más alto.

**Recalibración.** Con la fórmula aproximada nueva el usuario más activo de prod ronda 1 300 XP con
bonus de clase (nivel 10 con divisor 15: adulta, justo); los otros dos con historial volcado quedan
en ~7 y ~4. El divisor se queda en 15: la entrada anterior lo justificaba con 1 600 XP inflados, esta
lo sostiene con actividad real. Si la spec (§3, congelada) o `balance.ts` discrepan, manda esta
entrada y el código.

**Ampliación (rama `feat/mascota-rpg`, fase 2).** La primera versión de esto dejaba un agujero: CON
seguía saliendo de `getStreaks()`, que cuenta como día activo CUALQUIER `finished_on`, también el de
un pase histórico. Quien volcaba 148 lecturas con sus fechas entraba con ~148 días activos, la mejor
racha de otra app y, con ella, los logros `streak_30`/`streak_100` desbloqueados sin haber abierto
la app dos días seguidos. Desde este commit, los **días activos, la mejor racha y los hitos de racha
de la mascota** salen de `petActiveDays(sessionRows, livedPasses)` (`src/lib/pet/counts.ts`, pura,
con test): días de `progress_sessions.session_date` ∪ `finished_on` de los pases **vividos**. Es la
misma regla que el resto de la entrada —el historial es dote, no actividad— aplicada al último sitio
donde no lo era. `getStreaks()` **no se toca**: sigue siendo la racha global del panel de perfil, que
sí quiere reconocer todo lo que terminaste. Que las dos cifras puedan diferir es deliberado: miden
cosas distintas y solo la de la mascota decide XP.

## 2026-09-03 — Mascota fase 2: misiones con asignación guardada, progreso derivado; logros sin tabla

Spec `docs/superpowers/specs/2026-09-02-mascota-misiones-logros-design.md`. Se guarda SOLO qué tres
misiones tocaron hoy (`pet_daily_missions`): derivarlas haría que mutaran a mediodía al cambiar de
clase o subir un atributo. Progreso (`missions/progress.ts`), XP (`missionXp` en `PetCounts`) y
logros (`achievements.ts`) se derivan; el rastro de un logro es la celebración
`pet_achievement:<id>`, cuya `first_triggered_at` es la fecha de la galería. Celebraciones ganan un
scope `key` (clave libre) porque ni `day` ni `milestone` distinguen «misión 2 del 3 de septiembre».

**XP de misión = la orgánica de la acción, duplicada** (`missionXp()` en `templates.ts` lee los pesos
de `BALANCE`; no hay tabla de premios aparte): bonus, no motor. **Las duras solo se asignan si son
alcanzables hoy** (libro ≥ 70 %, serie con ≤ 2 episodios, terminado en 7 días sin reseña) y cuentan
sobre la obra asignada. Máximo una dura al día, siempre en el hueco de azar.

**Desviación de la spec**: la tabla lleva `item_title` congelado al asignar, para pintar «Termina
*Dune*» sin consultar el catálogo en cada visita ni perder el título si la obra se fusiona.

**Límite conocido, registrado como issue:** la XP de una misión que se completa en la misma lectura de
`/mascota` no entra en la barra hasta la siguiente visita (los contadores se leen antes de sellar
`completed_at`). Se corrige en la revisión final de la rama re-derivando tras el sync.

**Límite asumido**: todo se detecta al abrir `/mascota` (#1020). Las misiones de ayer sin completar
se evalúan también; a los dos días caducan.

**Migración en dev y, desde el mismo día, en prod.** La intención era dejarla solo en dev hasta mergear,
pero la preview de Vercel de la PR corre contra Supabase prod y `/mascota` reventaba con la tabla
ausente. Como es aditiva pura (tabla nueva, sin tocar nada que use `main`), el usuario autorizó
aplicarla en prod antes del merge; verificada `12 | 9 | 1 | 0 | 3 | true`, igual que dev.


## 2026-09-02 — Mascota: logros por familias con escalera abierta e insignias

Spec `docs/superpowers/specs/2026-09-02-mascota-logros-niveles-design.md`. Los logros planos de la
fase 2 pasan a **familias** (`ACHIEVEMENT_FAMILIES`) con una **escalera** en `BALANCE.achievements`:
primeros niveles a mano y después `+then` por nivel, sin tope (`stage` es la única cerrada). Nivel =
función pura del valor; el rastro sigue siendo `pet_achievement:<familia>:<tier>`, una fila por nivel.
La vitrina enseña, por familia, la última insignia conseguida y la siguiente por conseguir.

**Insignias**: una PNG 32×32 por familia (`public/pet/badges/`, `scripts/pet-badges.mjs`, manifiesto
con test), el nivel se pinta con número y marco que cicla bronce/plata/oro/leyenda. Se descartó a
propósito arte por nivel: N familias de arte IA, no N × niveles. El codificador PNG pasa a
`scripts/lib/png.mjs`, compartido con los sprites.

**Subir varios niveles de golpe** gana todos los intermedios sellados (con fecha) y anima solo el más
alto de la familia. **Migración de datos** `20260904_pet_achievement_tiers.sql` renombra las claves
planas; los primeros pasos de cada escalera se eligieron para que casen con los umbrales viejos y no
se pierda ninguna fecha. Aplicada en dev el 2026-09-02; prod: aplicada y verificada el mismo día (2
filas renombradas, selladas), en versión idempotente (borra la clave vieja si la nueva ya existe)
porque la preview de Vercel corre contra prod.


## 2026-09-02 — Mascota: tanda de deuda tras el merge de la fase 2 (#1023, #1036, #1037, #1041, #1042)

Rama `fix/mascota-deuda`, tras mergear #1027. Cinco decisiones pequeñas, todas en la línea «espejo,
no máquina de culpa» y «todo lo derivable se deriva»:

- **El historial volcado tampoco es "última actividad"** (#1041). `lastActivityISO` (humor y salida
  de la bellota) se calcula sobre los pases VIVIDOS, la misma regla que los días activos y la racha.
  Un import con *Date Read* vacío ya no pone la ardilla contenta el día del import.
- **La compañera se lee con un RPC** (`get_companion_state()`, `20260905`): una consulta por página en
  vez de cinco (#1023). Replica en SQL las reglas de `splitPassHistory` y el `burstMin`; el precio es
  mantener dos copias de la regla, y se acepta porque la alternativa era leer todos los pases del
  usuario en cada página. **El día se agrupa en la zona que pasa la app** (`p_tz` = la del proceso de
  Node, la misma que `toISODate()`), NO en Europe/Madrid fijo como `get_widget_snapshot`: la revisión
  midió 7 pases de prod que caían en días distintos según la zona (cerrados a las 23:5x UTC) y la
  compañera habría salido triste o en bellota con `/mascota` contenta. Aplicada en dev y en prod el
  mismo día (aditiva: función nueva que `main` aún no llama), verificada contra `pg_proc`.
- **`finish_pass` compara en la escala de cada tipo** (#1036): `finishRemaining` devuelve «cuánto
  queda» normalizado (libro: páginas que faltan sobre el tramo elegible; serie: episodios sobre el
  tope) y gana la de MENOS resto. Antes un `ratio` compartido descartaba la serie con 0 de 2 vistos y
  hacía ganar a un libro al 95 % sobre una serie a un episodio del final.
- **La elegibilidad de misiones es perezosa** (#1037): solo la paga el primer render del día. Los
  libros se leen una sola vez por visita (unión de vividos y abiertos) y ediciones, series y el título
  de la candidata a reseña salen en un único `Promise.all`.
- **`last_level` nace con el nivel real** (#1042): `hatchPet` deriva el nivel al eclosionar, así la
  primera visita de alguien con historial no celebra una subida de golpe; si contar falla, no eclosiona
  (antes que guardar un 1 que celebraría la subida igual). `last_stage` sigue naciendo en `acorn`: la
  salida de la bellota (primera actividad tras eclosionar) se celebra UNA vez, aterrice en `young` o
  directamente en `adult` si el nivel ya lo es. Es la única celebración de primera visita que queda.


## 2026-09-03 — Mascota fase 3: avisos push por racha y humor (#1014)

Rama `feat/mascota-push`, spec `docs/superpowers/specs/2026-09-02-mascota-avisos-push-design.md`.
El criterio de siempre: **espejo, no máquina de culpa**. Un aviso de la mascota es una nota corta
que muere con la pantalla — no se acumula, no se repite, no escala.

- **Alcance: racha en peligro + humor, nada más.** Fuera «tienes misiones sin hacer» (se solapa con
  la racha y es ruido) y «has subido de nivel» (#1020: exigiría derivar el XP de TODOS los usuarios
  cada noche). Cada descarte queda como issue.
- **Hora fija, 20:00 Europe/Madrid.** Configurable por usuario es fase futura, no fase 3.
- **El humor solo avisa en la TRANSICIÓN**: a los 2 días (`mood_sleepy`) y a los 4 (`mood_sad`), y
  nunca más. A los 3, a los 5 y a los 10 no hay regla. Repetir el aviso cada N días se descartó a
  propósito: eso es exactamente la máquina de culpa.
- **La racha avisa desde 3 días** (`BALANCE.nudges.streakMin`). Por debajo no hay nada que perder.
- **Categoría propia «Mascota»** (`notification_preferences.category_pet`, quinto interruptor de
  ajustes) en vez de colarlo en `progress`: quien quiere los avisos de la mascota puede no querer
  los de progreso, y al revés. **Y compañera oculta = silencio**: esconderla ya es la respuesta a
  «no me hables de esto», así que no hace falta apagar además la categoría. Bajo el interruptor lo
  dice la propia UI (`push.categoryPetHint`).
- **Solo push, sin fila en la campana.** Un aviso caducado no debe seguir ahí mañana. Por eso los
  tres `PetNudgeType` **no** entran en el enum `notification_type` de la BD ni en
  `NOTIFICATION_CATEGORY`: nunca se inserta en `notifications`. El `type` viaja en el `data` del
  push solo como etiqueta; lo que se usa es la ruta (`/mascota`).
- **Claim en SQL, envío en Node**, calcado de los recordatorios de club: `claim_pet_nudges(p_day)`
  decide e inserta en `pet_nudges` con `on conflict (user_id, day) do nothing` devolviendo solo lo
  nuevo, y `/api/cron/pet-nudges` envía. El `unique (user_id, day)` es lo que garantiza «un push al
  día», sin lógica en Node. **La ruta no calcula ningún día**: corre en Vercel en UTC y `todayISO()`
  usa la zona de Node, así que el día lo pone el `default` de la función.
- **`pet_nudges` NO es un registro de entregas.** Una fila = «el claim decidió avisar hoy». Si el
  envío falla después del claim, **no se reintenta ese día**: un aviso de racha a las 23:00 por un
  reintento es peor que ninguno.
- **El cron corre cada hora y la función mira el reloj.** pg_cron programa en UTC; un `0 19 * * *`
  se desplazaría solo con el cambio de hora. `dispatch_pet_nudges()` sale sin hacer nada salvo que
  sean las 20 en Europe/Madrid. Reutiliza los secretos de Vault que ya existen (`app_base_url`,
  `cron_secret`): **no hay secretos nuevos**. En dev no están, así que allí la función avisa con
  `raise warning` y no despacha — es lo esperado, no un fallo.
- **`claim_pet_nudges` vive en `public`, no en `private`**, aunque solo la ejecute `service_role`:
  PostgREST solo expone `public` y `admin.rpc()` no llega a otro esquema. Mismo motivo por el que
  `claim_due_event_reminders` está donde está. `private.pet_lived_activity_days(uuid)` sí queda en
  `private`, porque recibe un `user_id` arbitrario.

**Divergencia de zona horaria, aceptada a sabiendas (hallazgo de la revisión).** El claim agrupa los
días en **Europe/Madrid fijo** — el barrido es un evento del reloj de Madrid, como
`get_widget_snapshot` — mientras que `get_companion_state(p_tz)` agrupa en la zona del servidor de
la app (UTC en prod), por la decisión del 2026-09-02. Una acción entre las 22:00 y las 24:00 UTC
puede caer en días distintos en los dos sitios: la pantalla de la mascota puede mostrarla contenta
mientras sale un `mood_sleepy`, o al revés. **Se acepta para esta fase**: el arreglo de verdad no es
elegir una zona en el claim, sino tomar una decisión de zona horaria para toda la app (issue **#1051**,
zona horaria de la app: Node en UTC frente a SQL en Europe/Madrid). Queda anotado en el comentario de
`private.pet_lived_activity_days` y en §8bis.4 del modelo de datos.

**Detalle de la revisión ya corregido:** el «último día vivido» se calcula con
`max(day) filter (where day <= p_day)`. Sin ese filtro, un `finished_on` futuro (un dedazo en la
fecha) dejaba `last_day` por delante de hoy para siempre y **silenciaba todos los avisos de ese
usuario** sin que nada lo delatara.

**Segunda copia de la regla de historial en SQL.** `private.pet_lived_activity_days` repite lo que
ya está en `splitPassHistory` (TS) y en `get_companion_state()` (SQL): tres copias de «qué cuenta
como actividad vivida». Se asume en esta fase — la alternativa era refactorizar `get_companion_state`
(que tiene `p_tz` y corre con la sesión) en mitad de la fase — y queda como issue de unificación
(**#1049**).

**Estado de despliegue.** `20260906_pet_nudges.sql` **aplicada y verificada en dev el 2026-09-03**
(`1 | true | 1 | 0 | false | true | 1`: columna, RLS, 1 política, 0 INSERT para `authenticated`,
`authenticated` sin execute, `service_role` con execute, job `pet-nudges` presente; más 11 casos
sembrados del claim). **Prod: pendiente**, se aplica tras mergear la rama. A diferencia de las fases
1 y 2, aquí no corre prisa por la preview de Vercel: la migración es aditiva y el único llamador es
un cron que en prod todavía no existe.

**Prod (2026-09-03, tras la revisión final):** migración `20260906_pet_nudges.sql` aplicada en prod
antes del merge de #1054 y verificada con la misma consulta que dev (`1 | true | 1 | 0 | false | true
| 1`, `secrets = 2`, `pet_nudges` vacía). El job `pet-nudges` queda activo desde ese momento; la
ruta existe en prod con el deploy del merge.

## 2026-09-03 — Mascota: PixelLab es la herramienta por defecto para los sprites (#1021)

**Decisión.** Todo el arte pixel de la mascota (y de BiblioPlay) se genera con **PixelLab** vía
MCP, con suscripción Tier 2 (5 000 generaciones/mes). Lo usa el agente `pet-artist`
(`.claude/agents/pet-artist.md`); el pipeline y el brief por pieza están en
`docs/superpowers/specs/2026-09-03-mascota-arte-pixellab-design.md`; los scripts de apoyo
(aplanar, trocear, extraer capa, recomponer, hoja de contacto) en `scripts/pet-pixellab/`.

**Por qué.** Prueba del 2026-09-03 con el trial (28 generaciones): img2img sobre la ardilla
procedural aplanada, a fuerza 150, da sprites muy por encima del procedural y respeta composición y
pivotes; trocear ese plano con las máscaras del procedural devuelve piezas del rig que encajan; y
un híbrido (ardilla IA + prenda procedural, fuerza 200) pule las capas de clase sin mover la
ardilla. Lo que no funciona quedó anotado en la spec para no repetirlo (piezas aisladas,
instrucciones a fuerza ≥ 250, diferencia píxel a píxel).

**Consecuencia.** El procedural (`scripts/pet-sprites.mjs`) no muere: es el esqueleto que fija
posición y máscaras y el `init_image` de cada generación. El arte IA sustituye PNG **con los mismos
nombres**; `manifest.test.ts` sigue siendo la red. Cada tanda anota generaciones gastadas.

## 2026-09-03 — Mascota: el rig por partes muere; sprites de personaje PixelLab

**Decisión.** `<PetSprite>` pinta sprite sheets de un personaje PixelLab (3 personajes base por
etapa, 18 estados de clase, 8 rotaciones y 4 animaciones sur cada uno) en vez de componer piezas
con `transform`. El humor es la animación que se reproduce, no una capa de cara. Spec:
`2026-09-03-mascota-sprites-personaje-design.md`.

**Por qué.** La fase 1 eligió rig porque la IA no daba coherencia entre frames y las capas hacían
barata cada animación. Con la suscripción a PixelLab, `create_character` v3 da 8 rotaciones
coherentes por 1-2 generaciones y `create_character_state` la clase en las 8 direcciones sin
capas. Y el producto quiere que la mascota pasee (issue #1057) y pelee (#1015): un rig frontal
no rota.

**Consecuencia.** Se borran piezas, caras, capas de clase y sus scripts. La celda del sheet es la
unidad de dibujo (52 px para un personaje de 40): la compañera crece de 40 a 52 px a 1×. Añadir
una dirección o animación no exige regenerar la base: ids en `scripts/pet-pixellab/characters.json`.

## 2026-09-03 — Mascota: la celda del sheet es 52 o 56 px según el estado

**Hecho.** PixelLab no exporta una celda uniforme de 52×52 como asumía la spec de sprites de
personaje: según el estado exporta 52 **o** 56 px. Datos reales (`src/lib/pet/sheets.gen.ts`,
orden de `PET_CLASSES` — barbarian, fighter, wizard, cleric, bard, ranger): `young`
52/56/56/52/52/52; `adult` 52/56/56/52/56/52; `veteran` las 6 a 56×56. El componente ya lee
`entry.cell` (nunca un literal), así que cada sprite se pinta bien por sí solo.

**Consecuencia.** `class-picker` (y cualquier sitio que muestre dos sprites a la vez, o un cambio
de clase/evolución) mezcla celdas de 52 y 56 px: a 2× eso es 104 px frente a 112 px, ~8 % de
diferencia de tamaño perceptible entre un sprite y otro aunque `scale` sea el mismo.

**Aceptado por ahora, con seguimiento.** No se corrige en esta pasada — issue #1059, con dos
arreglos sugeridos: caja fija `MAX_CELL × scale` con el sprite centrado, o normalizar la celda al
exportar en `fetch-character.mjs`.

## 2026-09-03 — Mascota: la bellota es un sheet con idle y ready; visor de animaciones en /admin/mascota

**Decisión.** La bellota deja de ser un PNG estático: PixelLab (`animate_image`) genera `idle` y
`ready`, `pack-strip.mjs` las empaqueta con el layout de PixelLab y `PetSprite` la pinta como a
las demás etapas (prop `hatchReady`, solo en la eclosión con nombre y clase). `/admin/mascota`
enseña las 18 combinaciones y la bellota con el componente real, con pausa y paso frame a frame por
Web Animations API. Spec: `2026-09-03-mascota-bellota-visor-admin-design.md`.

**Por qué.** La bellota es lo primero que ve todo el mundo y era lo único quieto; `ready` como
feedback del formulario no exige estado nuevo (la etapa `acorn` es derivada y no existe «bellota
con actividad»). El visor usa el componente de producción a propósito: un bug del keyframe como el
de #1063 se habría visto aquí antes de la PR.

**Consecuencia.** `public/pet/acorn.png` desaparece (`CACHE_NAME` v7). Un re-roll de la bellota
es `animate_image` + `pack-strip` + `--gen`, no `animate_character`.

## 2026-09-03 — Mascota: de 40 px chibi a 64 px «héroe»; bípeda y cuadrúpeda son dos estados

**Decisión.** El arte de la mascota pasa a 64 px con identidad nueva: proporción héroe (cabeza
~40 %), etapas distinguibles por edad (cría a 3/4 cabezona, adulta con mechón, veterana con barba
blanca), clases con atuendo completo + objeto grande. Bellota también a 64. Spec:
`2026-09-03-mascota-64px-heroe-design.md`; comparativa 40/64/80/128 en #1068.

**Por qué.** A 40 px ojos, báculo y cristal no se leen. 64 es el mayor salto por píxel que sigue
cabiendo en la esquina a escala entera. Subir de resolución obliga a rediseñar: `create_character`
con referencia ignora `size`, y from scratch sale otra ardilla — se aprovechó para quitarle lo
genérico.

**Consecuencia.** Celda 92-104 px: compañera en esquina ≈ 90 px (antes 55); ficha y eclosión a 2×,
picker a 1×. `CACHE_NAME` v8. `ref/<stage>.png` desaparece (reproducibilidad = `characters.json`).
Al rehacer se cambiaron además dos cosas de la propia generación: las animaciones se piden en
`south-west` (`PET_FACING`, la rotación que la app enseña y anima; la bellota se queda en `south`)
y las cuatro son v3 custom, `idle` incluida, porque la plantilla `breathing-idle` pierde el objeto
en mano y los cuernos del bárbaro (#1056). Para el paseo (#1057) la mascota corre a cuatro patas:
no se consigue animando al personaje humanoide, sí con un `create_character_state` «all four paws»
sobre el estado de clase — cada etapa × clase tendrá dos estados PixelLab (`biped`, `quad`).

## 2026-09-04 — Mascota: el sheet lleva su hash en la URL; paleta sin pérdida; la zona táctil es el personaje

**Decisión.** Tres cambios de la deuda de salida del arte de 64 px (#1058, #1072, #1074), todos
en `scripts/pet-pixellab/sheet-postprocess.mjs` + `fetch-character.mjs` y derivados a
`src/lib/pet/sheets.gen.ts`:

1. **`?v=<hash>` en `sheetSrc()`/`acornSrc()`** (sha1 corto del PNG, calculado por
   `fetch-character.mjs --gen` y guardado en `sheets.gen.ts`). Regenerar un sheet **ya no exige
   subir `CACHE_NAME`** en `public/sw.js`: la caché del SW se indexa por URL completa y la URL
   nueva es una entrada nueva. `manifest.test.ts` recalcula el hash desde el disco: un PNG
   cambiado sin `--gen` falla los tests, que es justo el olvido que #1058 describía. El bump a v9
   de esta rama es el último por re-roll; los siguientes solo si cambia una *ruta*.
2. **PNG de paleta cuando cabe en 256 colores**, truecolor recomprimido cuando no. Siempre sin
   pérdida: el script decodifica el resultado y lo compara píxel a píxel antes de escribir. 12 de
   19 sheets pasan a ~1/3; 7 (262-356 colores) se quedan truecolor. `public/pet/sheets` pasa de
   3,07 MB a 1,83 MB (−40 %, no el −66 % que #1072 extrapolaba de un solo sheet).
3. **La compañera se toca por su caja, no por su celda.** `box` (unión de los píxeles opacos de
   todos los frames, en px de celda) viaja en `sheets.gen.ts`; el `<Link>` mide `box` y el sprite
   entero va dentro con `pointer-events: none`. El relleno derecho e inferior de la celda se suma
   al desplazamiento para que el personaje quede **exactamente** donde la QA de 64 px lo vio: solo
   cambia dónde responde al tap (la caja es el 43-57 % de la celda).

**Por qué así y no de otra forma.** Hash en la query y no en el nombre del fichero: el nombre
estable es lo que permite que `fetch-character.mjs` sobrescriba y que los JSON de layout sigan
apuntando al mismo PNG; `swStrategy` decide por `pathname`, así que la query no cambia la
estrategia (test en `sw-strategy.test.ts`). Caja calculada en el pipeline y no `clip-path` en el
componente: `clip-path` recorta el pintado del hijo pero no encoge el área del enlace, que era el
problema. Truecolor y no cuantizar los 7 que sobran: los colores de más ocupan 7-376 píxeles y
seguramente no se verían, pero es una decisión de arte con pérdida y va en issue aparte.

**Consecuencia.** La regla «regenerar un sheet exige subir `CACHE_NAME`» desaparece de la canónica
§3 paso 5, de §3bis y de `.claude/agents/pet-artist.md`. Copiar un PNG a mano a
`public/pet/sheets/` sin `--gen` deja de compilar en verde: falla `manifest.test.ts`.

## 2026-09-04 — Enlace estable al perfil: `/go/<uuid>` en la app y redirector en GitHub Pages, sin dominio aún

**Contexto.** Se quiere grabar el perfil de una persona en una tarjeta NFC de regalo. La URL de
perfil (`biblioshare-nine.vercel.app/u/<username>`) tiene tres piezas que pueden cambiar —dominio
automático de Vercel, esquema de rutas y username— y una tarjeta grabada con la URL literal queda
muda con cualquiera de ellas. No se quiere comprar dominio todavía. Spec:
`docs/superpowers/specs/2026-09-04-enlace-estable-perfil-nfc-design.md`.

**Decisión.** Tres capas, cada una cubre lo que la anterior no:

1. **Redirector en GitHub Pages (`borjar20/go`)**, un `index.html` por tarjeta con `meta refresh`
   + `location.replace`. Es lo que va grabado en el tag. Absorbe cambio de dominio y de rutas;
   editar el destino es editar un fichero desde el móvil.
2. **Route handler `GET /go/[id]`**: uuid → `307` a `/u/<username>` leyendo `profile_identities`
   con el cliente sin sesión. Absorbe cambio de username sin que nadie toque nada.
3. **El tag no se bloquea**: último recurso reescribible con NFC Tools.

**Por qué así y no de otra forma.** Sin dominio propio, el único punto fijo es una cuenta que no se
va a cerrar; GitHub sobrevive a cualquier cambio de hosting o framework, no tiene plan gratuito que
caduque y no requiere infra. Un proxy propio (Worker o proyecto Vercel aparte) es una cosa más que
mantener y en `*.workers.dev` / `*.vercel.app` vuelve a heredar el problema del dominio. Un
acortador de terceros puede cerrar o paywallear el edit. Route handler y no página: un tap debe
recibir redirección HTTP, no un shell que redirige después; 307 y no 308 porque el destino puede
cambiar; cliente sin sesión porque el par id → username es igual para todo el mundo (regla #437) y
`profile_identities` ya expone la identidad de perfiles privados para el stub de seguir.

**Consecuencia.** Cuando haya dominio propio, se cambia el destino en el repo `go` (un commit) y las
tarjetas repartidas no se tocan. La ruta `/go/<uuid>` es un contrato: no se renombra ni se
cambia a 308 sin pasar por aquí.

## 2026-09-04 — Mascota fase 4: combate tipo El Bruto, jefes derivados del reto (spec aparcada)

**Decisión.** El combate de la mascota sigue la fórmula de **El Bruto**: autobattle observado,
motor determinista en servidor (PRNG con seed, `BattleEvent[]`, checksum, `rulesetVersion`), el
cliente solo reproduce. Referencia: GDD «Arena Zero» del dueño del proyecto, copiado a
`docs/reference/2026-09-02-arena-zero-gdd.md`. Fase 4 = motor + jefes de reto **sin destino**
(ni armas ni habilidades por nivel); el motor nace simétrico para el PvP (#1016). Un intento de
combate por obra terminada que cuente para el reto (el jefe conserva el daño); lo lanza el usuario
eligiendo actitud; una criatura por tipo de reto; celebración + logros, sin XP. Vista de combate en
perfil: mascota a la izquierda mirando `east`, rival a la derecha mirando `west`; el rival PvP se
espeja por CSS. Jefe **derivado** (vida máxima desde el reto, restante = máxima − daño guardado en
`pet_battles`; intentos = obras del reto − combates): sin tabla de jefes. Spec:
`2026-09-04-mascota-jefes-combate-design.md`.

**Por qué.** «Jugabilidad», no solo una visualización del progreso; y el motor autoritativo y
reproducible es la única forma de que el PvP no sea trucable. Jefe derivado y no tabla: dos fuentes
de verdad (vida y batallas) se desincronizan al rebalancear; con «todo lo derivable se deriva» un
cambio de `BALANCE` recalcula a todos, como con los atributos. Intentos por obra terminada y no
cupo diario: la mascota no pide atención; el combate es la celebración de terminar.

**Consecuencia.** La spec queda **aparcada** sin presentar el diseño sección a sección: su §11
lista lo que decidió el agente sin validar (mapa atributo → stat, fórmulas, técnicas de clase,
criaturas, calibración) y hay que repasarlo antes del plan. Las animaciones de combate se generan
en `east` (~190 gens con las 4 criaturas), no en `south-west` como las de humor.

## 2026-09-06 — Mascota RPG: visión congelada, hoja de ruta viva por hitos y combate con intervenciones de un toque

**Decisión.** El usuario adopta
[`2026-09-06-mascota-rpg-evolucion-por-fases.md`](../design/2026-09-06-mascota-rpg-evolucion-por-fases.md)
como punto de partida para continuar la PR #1079, en su redacción revisada del mismo día (la
inicial, commit `e47ca3d2`, se revisó antes de mergear y queda en el historial de la PR). El
documento se parte en dos: **Parte I, visión congelada** (no cambia sin entrada aquí) y **Parte
II, hoja de ruta viva** por hitos **R1–R10**, de los que solo **R1–R4 llevan criterios de salida y
son contrato**; de R5 en adelante es dirección. Los hitos R no renumeran las fases 1–3 ya en
producción.

El combate es **automático con intervenciones**: básica automática; intervención de clase de **un
solo toque que nunca pausa** (tres primitivas: pulsar ahora, alternar, elegir una de N; lo que
cambia por clase es el efecto en la simulación, no la entrada); y **ulti de varios pasos, lo único
que pausa**, con **dos familias de minijuego** sobre un solo widget de «tocar ficha, tocar hueco»
sin arrastre ni cronómetro: A secuencia/patrón (Maga, Bardo, Bárbaro; puntúa el orden) y B
colocación/priorización (Guerrera, Clérigo, Ranger; puntúa la cobertura). Ninguna mide velocidad
ni memoria; saltar el minijuego da el efecto base; la instancia se genera desde seed y tick.

**Orden.** R1 contratos (la spec de R2, no un hito propio) → R2 combate mínimo universal (kit
genérico para las seis clases, un enemigo con dos anuncios contrarios, simulación en cliente y
re-simulación en servidor, entrenamiento sin recompensa, sin arte nuevo) → R3 ulti y segundo
enemigo, con las animaciones de combate → R4 aventuras derivadas y primer botín de equipo → R5
bellotas con la tienda como primer sumidero → R6 identidad de clase por tandas (Maga + Guerrera
primero) → R7 primera campaña por género con los jefes de reto (#1015) → R8 especializaciones →
R9 Aspectos y Códice → R10 cosméticos y gacha (#1017). **Fuera del roadmap activo**: cooperativo
de club, crafting profundo y PvP (#1016, posterior a R10). **Aplazado**: el nivel independiente de
clase.

**Por qué.**

- *Primero una decisión divertida, después sistemas.* La redacción inicial empezaba por rehacer el
  nivel (contabilidad sin jugabilidad) y su «prototipo» juntaba dos clases con recursos propios,
  telegraphs, ulti, minijuego, pausa y motor por tramos. Un prototipo que responda «¿guardar la
  habilidad puede ser mejor que pulsarla?» necesita un kit, una habilidad, un enemigo y replay.
- *Nivel aplazado.* Hoy `xpFor` multiplica el primario por 1,5 y `changeClass` existe, así que el
  nivel sí depende de la clase; pero quitar el bonus baja la XP de todos, y el usuario más activo
  de prod está en nivel 10 justo, el umbral de adulta: volvería a joven. La necesidad real (R6 de
  #1081: el rival escala con un nivel que depende de la clase) se resuelve con un «poder de
  combate» interno sin bonus. Se reabre solo si R2 lo pide, con la regla «nadie baja de nivel ni
  de etapa».
- *Log de inputs, no tramos.* En Vercel cada tramo de 2–5 s sería una server action que carga,
  simula y persiste: entre 10 y 30 idas y vueltas por pelea desde un móvil, y cada corte de red la
  detiene. Con el cliente simulando el mismo motor determinista y el servidor re-simulando seed +
  log de inputs hay una ida y vuelta, pausa y reanudación gratis y ningún botín local. El riesgo
  residual (un cliente que precalcula el momento óptimo) solo importa en PvP y rankings.
- *Kit genérico para las seis.* Cuatro de las seis clases que ya tienen los usuarios de prod
  quedaban fuera de «Maga y Guerrera»; las dos clases contrastadas son la prueba de validación de
  R6, no la puerta de entrada.
- *Un enemigo con un solo anuncio no crea decisión:* la respuesta óptima es siempre la misma.
  Hacen falta dos anuncios que pidan respuestas contrarias.
- *Moneda sin sumidero.* Bellotas en R4 sin nada que comprar hasta R5 o R10 descontrolan el saldo
  antes de abrir la tienda; nacen con la adquisición directa de equipo.
- *Equipo antes que campaña.* El «volver a jugar» del bucle depende de «cambiar build»; contenido
  sin un sistema que varíe es repetir la misma pelea. Los primeros objetos son agnósticos de clase
  porque la identidad de clase llega en R6.
- *Aventuras derivadas.* «Un intento por obra terminada» era derivado por completo; las aventuras
  se conceden por (usuario, día, disparador) como el progreso de las misiones, y solo el gasto se
  guarda, para que editar, dividir o repetir registros no dé más.
- *Arte después de la diversión.* Los telegraphs multiplican animaciones (una por acción anunciada,
  además de idle, ataque, golpe y KO); ninguna generación antes de que el hito anterior pase sus
  criterios.
- *Social fuera.* Prod tiene tres cuentas reales: un PvP entre seguidos no tiene población.

**Qué sustituye.** La entrada de combate del 2026-09-04 y su spec quedan como antecedente.
Conservamos motor puro, determinismo, autoridad del servidor, replay por eventos, snapshots
inmutables y «solo se guarda lo que es una decisión». Se sustituyen el resultado completo al
iniciar, la actitud como única intervención, acabar una obra como única puerta al combate, la
resolución por tramos de la redacción inicial y el nivel independiente de clase como primera
fase. Moneda, equipo, Aspectos, Códice y elecciones necesitan persistencia propia; el personaje
completo PixelLab se conserva y no se recupera el rig por piezas descartado.

**Consecuencia.** Esta PR sigue siendo documental: no cambian fórmulas ni datos de producción.
R1 es la spec técnica de R2 y cierra R1, R4, R5 y R6 de #1081; R2, R3 y R7 de #1081 (vida del
raid, edición del reto, ventana) se contratan en R7 con #1015. Todos los números del documento
son ejemplos para calibrar. #1082 coordina; #1016 y #1017 conservan sus features; #1057 (paseo)
es independiente de este roadmap. Al cerrar cada hito se actualiza la Parte II, no la Parte I.

## 2026-09-06 — Mascota: apartado social = compañía, no comparación (madriguera compartida, #1083)

**Decisión.** El apartado social de la mascota empieza por la **madriguera compartida**: una
sección en `/mascota` con tu mascota y las de tus seguidos aceptados, todas en idle, con nombre,
clase, etapa y el dueño enlazado a su perfil. **Sin ranking, sin nivel ajeno, sin humor ajeno, sin
interacción sobre la mascota de otro.** Visibilidad = la del perfil (`can_view_profile`, nunca
entre bloqueados), sin reglas propias. Los datos ajenos se leen con un RPC (`get_burrow_pets()`,
helper en `private` con privilegios de definidor) que devuelve exactamente esas columnas;
`pet_state` sigue siendo solo del dueño. Orden por hash diario de espectador y dueño; doce
visibles y «Ver las N». Va como **vía S** de la hoja de ruta, en paralelo a los hitos R y sin
depender del combate: S1 madriguera (contrato), S2 mascota en el perfil y OG, S3 madriguera del
club (dirección). Principios en la Parte I §20 del documento de diseño; spec
`docs/superpowers/specs/2026-09-06-mascota-madriguera-compartida-design.md`.

**Por qué.** De las cuatro sensaciones posibles (identidad, compañía, comparación, interacción) el
dueño eligió compañía. Un ranking por nivel es un ranking de lectura, contra «espejo, no máquina
de culpa», y en la app las clasificaciones solo existen dentro de clubes, con variante
cooperativa. El humor ajeno diría «lleva días sin usar la app»: además de exponer, no se puede
servir sin abrir datos privados (se deriva de tablas que un tercero no lee). Un RPC de columnas
exactas en vez de una política en `pet_state` evita filtrar `last_level` y `companion_hidden`.

**Límites asumidos.** La etapa ajena es `last_stage`, lo que guardó la última visita del dueño
(#1020). Ocultar la compañera no te saca de la madriguera de los demás: intenciones distintas; un
interruptor propio se añade si alguien lo pide. Fecha del hash en UTC: solo ordena.

## 2026-09-06 — Bootstrap local desde las fuentes SQL (#1089, #849)

**Decisión.** Sustituir la copia manual de `schema-baseline.sql` por una entrada generada
para psql: esquema inicial recuperado + manifiesto exhaustivo de migraciones. Supabase CLI
materializa esas mismas fuentes con versiones ordinales solo locales; no altera el ledger
remoto ni los ficheros históricos. El generador detecta omisiones, duplicados y cambios de
fuentes sobre una instancia ya preparada. CI reconstruye una base vacía con Node 22 y CLI
2.116.0 y verifica estructura y privilegios.

**Motivo.** Los nombres históricos tienen versiones duplicadas y fechas que contradicen las
dependencias. La copia manual omitía cambios (#849); aplicar el directorio sin esquema inicial
fallaba desde cero (#1089). La prueba SQL determina el orden, no el nombre del archivo.

**Límite.** La migración de datos `20260728_migrar_grafos_a_itinerarios.sql` se adapta al
bootstrap vacío con una aserción de ausencia de sagas; no se fabrican UUID de producción.
Esta receta verifica el esquema local, no equivalencia con datos/configuración remotos. Las
pruebas E2E específicas siguen siendo necesarias. Receta: `docs/testing/supabase-local.md`.
## 2026-09-06 — Mascota R1: contratos del combate cerrados en código

**Decisión.** Los contratos de R1 (Parte II) se cierran como código con tests, no como
prosa: motor puro en `src/lib/pet/battle/`, ejemplo normativo congelado
(`__fixtures__/normative.json`), CLI `npm run pet:battle` y test de autoridad e2e. La
spec `2026-09-06-mascota-r1-contratos-combate-design.md` cita esos artefactos.

**Lo que fija y por qué.**
- PRNG xoshiro128** con orden de tiradas documentado; seed de 128 bits del servidor.
- Reloj de 100 ms, 600 ticks; orden de resolución por tick normativo (transiciones →
  inputs → básica mascota → básica enemigo → límite). Un KO corta el tick.
- Log de inputs `(seq, tick, action, payload)` validado en servidor; un input tras el fin
  invalida el log. Los eventos no se guardan: se re-simulan.
- Digest = sha256 del JSON canónico de registro + eventos, sin el digest dentro (#1081 R5).
- Poder de combate = suma de atributos sin bonus de clase; el nivel visible no se toca
  (#1081 R6). En R2 la clase no altera stats: identidad de clase = R6.
- Enemigo medido contra la mascota (vida en múltiplos de atk, golpes en % de vida): la
  decisión gana en todos los tramos y la calibración lo comprueba con seis perfiles.
- `pet_battles` sin grants de escritura para el cliente; escribe service_role (#1081 R1);
  `intent_id` único por usuario (#1081 R4).

**Qué sustituye.** Los §3–§6 de la spec aparcada del 2026-09-04 (stats por atributo,
actitudes, técnicas por clase, HMAC del seed, INSERT propio).

**Consecuencia.** R2 no diseña: implementa. Cambiar un número de `content.ts` exige subir
`RULESET.version` y regenerar el ejemplo normativo; el test lo recuerda.

## 2026-09-06 — R5: conservar motor y contenido para replays históricos

**Decisión.** Se conserva cada versión publicada en `src/lib/pet/battle/versions/`,
incluyendo sus dependencias de ejecución y su ejemplo normativo. `replayBattle`
selecciona por versión y hash exactos; una identidad desconocida se rechaza.
La API actual reexporta `r2.2`, sin duplicar una segunda implementación activa.

**Por qué.** Un hash identifica contenido pero no lo conserva. El requisito R5
de #1081 exige re-simular después de cambiar reglas o balance; conservar solo
eventos tampoco prueba que el motor reproduzca el resultado.

**Consecuencia.** Nuevos cambios de comportamiento añaden otra versión y otra
entrada al registro. Las anteriores no se regeneran. No cambia el digest ni el
esquema de `pet_battles`: la fila ya guarda ambos identificadores y el snapshot.
Los tests fijan los bytes de la versión, su cierre de dependencias y el replay
del combate histórico junto a una versión posterior con otro balance.

## 2026-09-06 — Mascota: payload vacío y snapshot histórico sin recalcular (#1085)

**Estado.** Diseño acordado con el usuario; implementación y pruebas pendientes en #1085.

**Decisión.** En R2, la acción `skill` acepta únicamente `payload: {}`. Cualquier campo
adicional se rechaza con un código específico de validación, aunque su tamaño sea pequeño.
No se eliminan campos silenciosamente. Las acciones futuras de R3 definirán su propio
contrato de payload cuando se implementen, sin reservar ahora campos genéricos.

Antes de re-simular se valida la forma del snapshot guardado. Un snapshot malformado se
rechaza con `INVALID_SNAPSHOT`, antes de ejecutar el motor. No se recalculan sus estadísticas
con las reglas actuales ni se sustituyen valores inválidos: el snapshot conserva los datos
con los que comenzó ese combate, también cuando procede de un registro antiguo o un backup.

**Por qué.** `skill` no necesita datos adicionales y aceptarlos añade almacenamiento y trabajo
de verificación sin utilidad. Recalcular un snapshot histórico podría cambiar el resultado
y el digest de un combate al cambiar las reglas; rechazar un registro roto conserva una
explicación explícita del fallo.

**Criterios de aceptación.** Los payloads vacíos válidos se aceptan y los no vacíos se
rechazan con su código. La validación del snapshot comprueba los campos del contrato de la
versión correspondiente (nombre, clase, etapa, seis atributos y estadísticas numéricas)
antes de simular; los casos malformados devuelven `INVALID_SNAPSHOT`. El combate normativo
válido conserva eventos, resultado y digest, y el replay histórico mantiene la selección
de su versión. Los rechazos no reparan ni reescriben el registro.

**Alcance.** Este acuerdo no cierra #1085 ni acredita pruebas ejecutadas. La implementación
debe respetar las versiones retenidas del motor y comprobar el rechazo antes de persistir
la resolución en R2. No implica cambios de esquema, datos productivos ni reglas de balance.

**Verificación local de la implementación (2026-09-06, rama `fix/issue-1085`, base
`598fc5f`).** Validaciones implementadas en la API actual y en el adaptador de replay de
r2.2, sin modificar el código retenido. Vitest completo: 305 archivos y 3.083 pruebas
PASS; typecheck sin errores; lint de los siete archivos TypeScript modificados PASS;
ejemplo normativo y pureza PASS. Revisiones independientes de requisitos y estándares:
sin hallazgos de código; aclarada la naturaleza histórica del añadido a la spec. No se
ha ejecutado persistencia remota: `resolveBattle` pertenece a R2 y aún no existe en esta
base. La integración y el cierre de #1085 siguen pendientes.

## 2026-09-06 — Inventaire: una consulta fallida no completa la hidratación (#911)

La búsqueda conserva su contrato blando: si Inventaire falla, muestra resultados sin
colapsar. El cliente ofrece además una variante nullable para los consumidores que
persisten: `null` significa consulta incompleta y `[]` una búsqueda completada sin entidades.
Los errores HTTP se registran con estado y ruta, sin títulos ni autores en los logs.
No se añaden reintentos automáticos ante 429.

`ensureBookHydrated` detiene esa evaluación antes de `hydrate_book` cuando la consulta
queda incompleta. Se conserva la representación anterior y no se estampa `hydrated_at`,
porque esa RPC marca como revisada la obra en cada llamada. También se posponen las
mejoras de otros proveedores de esa evaluación; la siguiente visita puede reintentarlas.
No cambia la firma de las RPC ni los permisos de catálogo.

## 2026-09-06 — Mascota R2: ingreso estricto y replay histórico congelado

**Decisión.** La capa actual `src/lib/pet/training/` valida el snapshot y exige que los
inputs lleven payload vacío antes de aceptar un entrenamiento. Rechaza datos inválidos
con `INVALID_SNAPSHOT` (incluidos desbordamientos de enteros) y `NONEMPTY_PAYLOAD`.
El motor histórico `src/lib/pet/battle/versions/r2.2/` permanece congelado.

**Por qué.** Endurecer la entrada de combates nuevos no debe cambiar los bytes ni las
reglas con los que se reproduce un combate histórico. El replay usa la versión guardada
y los eventos verificados por el servidor, comprobando el digest. El arreglo de #1085
queda implementado, pendiente de integrar la PR; no requiere cambio de esquema.

## 2026-09-06 — Mascota R2: una intención, un resultado y autoridad del dueño

**Decisión.** El servidor autentica al usuario y crea seed y snapshot. La intención se
reutiliza en reintentos; la resolución escribe con compare-and-set sobre `status = open`.
Si otro intento resolvió primero, se recupera ese primer resultado. Las operaciones
privilegiadas de `service_role` acotan siempre el combate por su dueño autenticado.

**Por qué.** La simulación local permite jugar sin esperar cada tick, pero no concede
autoridad al cliente. Ni peticiones concurrentes ni otra cuenta pueden sobrescribir el
resultado. Playwright contra build de producción lo verifica con dos cuentas desechables,
inicio y resolución concurrentes, reintentos, acceso ajeno y replay.

## 2026-09-06 — Mascota R2: implementación técnica y aceptación humana separadas

**Decisión.** R2 está implementado y verificado técnicamente; la aceptación tras veinte
combates sigue abierta en #1082. R2 continúa activo. R3 y la generación de su arte esperan
esa aceptación. El entrenamiento no concede recompensas ni consume recursos.

**Por qué.** Los tests de autoridad, determinismo y UI no prueban que la decisión de
guardar o gastar la habilidad siga siendo interesante después de veinte combates. Esa
condición de producto exige observar a personas y no se da por satisfecha con el build.

## 2026-09-06 — Integración de #1095 con el entrenamiento de #1099

Se conserva la API de entrada de R2 ya integrada: `NONEMPTY_PAYLOAD`, el export
`isBattleSnapshot` usado por entrenamiento y los límites de aritmética exacta. La
aportación restante de #1095 es el guard de snapshot de r2.2, independiente del
catálogo actual de clases y ejecutado dentro de su adaptador de replay. Cada versión
futura valida su propio snapshot después de seleccionarse por versión y hash.
No cambian los bytes del motor retenido ni el digest normativo. Las anotaciones
anteriores de esta rama describen su base previa a #1099, no el estado integrado.

## 2026-09-06 — Inventaire: comprobar cobertura de las entidades solicitadas (#911)

Una respuesta HTTP correcta que omite una obra o un autor solicitado sigue siendo
incompleta para hidratación. Se exige una entidad objeto por cada URI solicitada,
incluidos lotes parcialmente devueltos. La búsqueda conserva su comportamiento
anterior con resultados parciales; solo el consumidor que persiste exige completitud.
Una búsqueda sin coincidencias sigue siendo un resultado completo vacío.

## 2026-09-06 — Paso de R2 a R3 tras aceptación del usuario (#1106)

Tras probar el entrenamiento y sus ajustes de legibilidad (#1100), el usuario acepta avanzar a R3. Se registra su aprobación, sin inventar veinte partidas ni una muestra de personas. R3 introduce una acción atómica de ulti: el cliente pausa antes de elegir, envía solo la asignación y el servidor regenera y puntúa desde seed/tick. Dos recetas visibles permiten potencia o protección; saltar conserva daño base. Segundo enemigo con guardia y vulnerabilidad. El contenido se publica como r3.1, preservando resolución y replay de r2.2. El arte de combate se exporta separado para no alterar cajas de la compañera.

## 2026-09-06 — Refinamiento del HUD y la ulti dentro de R3 (#1107)

El pulido visual del entrenamiento pertenece a R3, antes de aventuras/equipo (R4). Habilidad y ulti comparten una zona de acciones con recargas integradas y recordatorios visibles; la explicación extensa queda desplegable. Las recetas usan símbolos de libro, bellota, estrella y corazón junto a sus números, conservando nombres accesibles, selección ficha-hueco y foco por teclado. El oro del tema destaca la ulti disponible. No cambia el motor, el coste ni el contrato del puzzle.

## 2026-09-06 — Alta manual de importación por RPC autenticada (#926)

Los dos accesos (fila sin coincidencia y cola de revisión) comparten el registro
por `register_manual_catalog_item`, con el cliente de la petición. Conservan la
validación de colaborador y registran los fallos; no restauran INSERT directo
sobre books/movies/series ni elevan el cliente a service_role.

El alta envía título, autor, año y páginas de libro. No envía ISBN ni editorial
a las columnas congeladas de books. La identificación de edición y su enlace al
pase siguen pendientes en #910; esta corrección no cierra esa issue. La cola
conserva `resolve_pending_import` para escribir en la biblioteca del dueño,
no en la del colaborador. No se cambia el esquema ni el contrato de las RPC.

## 2026-09-06 — Comparación de personas separada de títulos (#922)

Sustituye la decisión de comparación de autoría del 2026-08-27: `isSameTitle`
conserva su contrato para títulos, pero reconciliación, colapso y Google Books
usan un comparador de personas. Rechaza nombres vacíos y conserva sufijos de
identidad (hijo/junior, padre/senior, II/III/IV). Tolera acentos, orden
apellido/nombre, partículas interiores e iniciales adicionales compatibles.
Exige un nombre de pila completo compartido o la misma secuencia de iniciales;
no convierte un apellido aislado de una lista en una identidad completa.

Los créditos con varios nombres completos separados por comas siguen admitidos;
las comas de un nombre invertido o un sufijo no se interpretan como dos autores.
No se cambia la tolerancia de títulos ni se ejecutan reconciliaciones o fusiones.

Comprobación real de Inventaire el 2026-09-06: «The Name of the Wind» devolvió
20 entidades; tanto el comparador anterior como el nuevo aceptaron solo
`wd:Q1195989` para Patrick Rothfuss. Es una medición de esa consulta, no una
prueba universal de identidad. #923 queda preparado para adoptar este criterio.

## 2026-09-06 — Estado visible y tintas de estado (#892)

La rejilla de /coleccion ya pasaba `inCollection` y mostraba la etiqueta: esa
parte del diagnóstico de #892 estaba desactualizada. La tarjeta compartida
mostraba solo un punto en la pestaña Colección del perfil. Ahora conserva la
etiqueta en todos sus consumidores, con el badge overlay existente, y se retira
el parámetro de presentación que permitía ocultarla.

Los cuatro estados tienen ahora un par `status-*-ink` para texto. Las tintas se
verifican sobre background, surface, surface-muted y surface-3 en los tres bloques
de tema. Los colores de gráficos y puntos permanecen separados de esas tintas.
Se migran los textos de éxito, estadísticas, cambios de nota y autoría; los
mensajes de error sobre surface mantienen su color existente, ya contrastado.

## 2026-09-06 — Contraste de tintas sobre fondos semitransparentes (#1105)

La comprobación en navegador detectó ratios entre 4,31 y 4,49 en combinaciones
con fondos de estado al 10 % sobre surface-3. Se oscurecen las tintas oro y roja
en claro y se aclara la roja en oscuro, incluido el tema del sistema.
El E2E mide las clases CSS compiladas sobre las cuatro superficies, además de
las etiquetas reales de colección propia y perfil público: cuatro estados,
tres temas y dos anchos. Todas las combinaciones comprobadas alcanzan 4,5:1.

## 2026-09-06 — Madriguera: límite explícito y acceso antes de eclosionar (#1083)

**Estado.** Diseño confirmado por el usuario; implementación y pruebas pendientes en #1083.

**Decisión.** S1 mantiene un máximo de 60 vecinas cargadas, sin paginación. El botón se
llama «Mostrar más» y expande las vecinas ya cargadas. Si el total supera 60, la escena
expandida explica el límite con «Mostrando 60 de N mascotas de tus seguidos»; ese recuento
excluye la propia. Sustituye «Ver las N», que prometía mostrar un total que no se cargaba.

Las doce mascotas visibles inicialmente incluyen la propia: una propia y hasta once
vecinas. Sin mascota propia se muestran hasta doce vecinas. Al expandir, la propia
permanece primera y se muestran hasta 60 vecinas adicionales.

La madriguera también aparece debajo del formulario para eclosionar cuando el espectador
todavía no tiene mascota. No se inventa una bellota propia ni se crea una mascota por
visitar la sección. Una bellota es una etapa de una mascota existente; no representa a
una persona que todavía no ha eclosionado. Los estados vacíos siguen distinguiendo entre
no seguir a nadie y no disponer de mascotas vecinas visibles.

**Por qué.** El límite mantiene acotada la primera entrega y el texto describe lo que se
puede mostrar. Contar la propia dentro de doce fija el tamaño inicial de la escena.
Permitir ver vecinas antes de eclosionar deja descubrir la parte social sin obligar a
crear una mascota.

**Verificación prevista.** Cubrir escenas con y sin mascota propia, el paso de once a
doce vecinas con mascota propia, el paso de doce a trece sin ella, expansión con total
superior a 60 y el recuento que excluye la propia. El acceso antes de eclosionar conserva
el formulario y no crea `pet_state`. Se mantienen la matriz de visibilidad y las demás
pruebas de S1. Este acuerdo no cierra la issue ni acredita verificaciones de ejecución.

## 2026-09-06 — Integración de Madriguera con entrenamiento (#1097)

Se conserva la sección privada bajo su Suspense dentro de PetDetail y se mantiene
TrainingPanel después de la ficha. La matriz SQL se valida en una base local desechable
porque el conector de dev no permite SET ROLE; dev se valida con sesiones REST reales.
La coincidencia de definiciones y ambas matrices complementan la evidencia. Producción
sigue siendo un paso separado: sus dos funciones aún no existen y #1083 queda abierta.

## 2026-09-06 — Despliegue autorizado de Madriguera (#1097)

Tras el permiso específico se aplica el SQL en producción y se verifican definiciones,
ACL y RLS. La matriz local y los E2E de dev acreditan la implementación; la aceptación
con dos cuentas reales de producción permanece en #1083 y no impide integrar el código.

## 2026-09-06 — Coincidencia de libros y propagación de enlaces (#923, #921, #879, #929)

El fallback del importador de libros verifica la autoría cuando el CSV la trae con el
comparador de personas de #922. Evalúa catálogo local y Open Library antes de preferir
títulos exactos, incluidos alternativos. Varias obras válidas quedan sin match automático
y pasan por la resolución manual existente. El ISBN sigue identificando la edición.

El barrido de reconciliación conserva orden y repeticiones del título normalizado y exige
también la igualdad Unicode usada por el colapso visual. No se ensancha la búsqueda ni se
cambia su comparador compartido. El caso «La Biblioteca de Medianoche» sin la segunda «la»
queda para revisión: perder esa coincidencia automática es preferible a fusionar obras
diferentes por un conjunto de palabras. #912 conserva el gate previo a ejecutar fusiones.

Los href sociales siguen materializados. El trigger de pases repara sesiones y comentarios
al cambiar la obra, incluidas respuestas (comparten target y se enlazan por parent_id).
Se conservan audiencias, propietarios, query y anclas. Una función privada sin permisos
API reutiliza la misma reparación para los enlaces anteriores. Los targets que ya son
posts conservan su ruta propia. No se añaden columnas ni políticas.

El proxy verifica identidad mediante getClaims, según el contrato actual de Supabase,
y conserva cookies renovadas y cabeceras anticaché en las redirecciones. El cliente sigue
refrescando tokens caducados; la firma simétrica aún requiere red. La autorización de
acciones, las lecturas que exigen usuario canónico y RLS permanecen en sus capas actuales.
Es una mitigación de #929, no una demostración de la causa del incidente de Auth.

## 2026-09-06 — Mascota R4 desdoblado en R4a (aventuras) y R4b (botín)

El contrato R4 de la hoja de ruta juntaba dos subsistemas del tamaño de R3 cada uno: aventuras
derivadas (concesión, antifarm, gasto idempotente, reanudación) y primer botín (inventario,
ranuras, objetos con efecto, versión de motor, iconos y VFX). Se parte en dos specs secuenciales,
aventuras primero, para que los criterios antifarm se prueben con cuentas reales antes de que haya
poder en juego. Decisiones de producto de R4a, tomadas en brainstorming y recogidas en
`docs/superpowers/specs/2026-09-06-mascota-r4a-aventuras-design.md` §2:

- La aventura es una cadena de dos o tres tramos con la vida arrastrada y habilidad, ulti y
  barrera reiniciadas por tramo; la longitud la fija la calibración, no un número a priori.
- La derrota reintenta desde el principio de la cadena, gratis y sin límite, con seed nuevo.
- Un solo disparador: el día con actividad cultural real según `private.pet_lived_activity_days`,
  con ventana móvil de siete días en Europe/Madrid. «No caducan» (Parte I §9) se lee como «no hay
  energía con temporizador»: un día vivido que sale de la ventana sin jugarse deja de contar; una
  aventura ya empezada nunca se pierde. Es lo que impide que un import histórico regale aventuras
  durante meses.
- El botín se sortea y se guarda al ganar, marcado «pendiente de activar», con ids estables; el
  inventario se deriva de las aventuras ganadas y no tiene tabla.
- Arquitectura: la cadena entera es un solo combate para el motor (versión r4.1) y una sola fila
  de `pet_battles`, reutilizando la idempotencia, la re-simulación y el digest existentes. El
  entrenamiento pasa a r4.1 con un tramo y los números de r3.1. El log parcial para reanudar vive
  en el dispositivo, no en el servidor: PvE sin ranking y botín sin poder no justifican más.

R4a no genera arte ni se mergea a producción hasta que R3 pase su aceptación jugable (#1106).

## 2026-09-07 — Mascota R4a: calibración de la cadena con la ulti y techo de «no pulsar» al 3 %

La calibración de la cadena de aventura (Task 5, issue #1117) fallaba para las dos longitudes
posibles (2 y 3 tramos) con las tres políticas heredadas de R1/R2 (`never`, `spam`, `interrupt`):
`interrupt` ganaba muy por debajo del 50 % objetivo (28–37 % con 2 tramos, 8–14 % con 3) y `never`
superaba el 1 % en casi todos los perfiles. El patrón era monótono — cuantos más tramos, peor —
así que ninguna longitud entera cruzaba la banda.

**Diagnóstico:** el problema no eran los números de contenido (`BROTE`, `CAPARAZON`, `ulti`,
`pet`; ninguno cambia con esta decisión). `interrupt` es anterior a la ulti de R3 y nunca la usa,
así que infravaloraba lo que hace un jugador competente frente a una cadena de varios tramos —
esa política de referencia dejó de representar la decisión óptima en cuanto existió la ulti.

**Decisiones:**
- La política de referencia para calibrar cadenas pasa a ser `interrupt_ulti` (interrumpe cargas
  y lanza la ulti en cuanto está lista con la receta Potencia perfecta); `interrupt` se sigue
  reportando como información pero ya no entra en la banda de calibración de cadenas.
- Longitud elegida: **3 tramos** (`adventure.chainLength` se mantiene en `3`, ya era el valor de
  `content.ts`; el content hash de r4.1 no cambia:
  `13cc440381ca001e230d35b4f6cd628bc5195bce9a14f2fa6b17af50eb63f765`).
- El techo de `never` para cadenas sube del 1 % al **3 %** (el combate de un solo tramo conserva
  el 5 % heredado de R2). A 200 seeds — el número real de `CALIBRATION.seeds` — un pet totalmente
  pasivo gana el 2 % de las cadenas de 3 tramos en cinco de seis perfiles por azar de la secuencia
  de telegrafiado, no por un fallo de contenido; el 1 % original no dejaba margen para ese ruido
  de muestreo.

**Tabla (200 seeds, seis perfiles, `npm run pet:battle -- calibrate --seeds 200 [--chain N]`):**

| Tramos | `interrupt` (informativo) | `interrupt_ulti` | `never` | ¿En banda? |
|---|---|---|---|---|
| 1 (entrenamiento) | 94 % | 94–95 % | 0 % | Sí |
| 2 | 28–37 % | 84–88 % | 3–9 % | No |
| 3 | 8–14 % | 56–60 % | 0–2 % | Sí — elegida |

Detalle completo, comandos y las tres tablas verbatim en la spec
`docs/superpowers/specs/2026-09-06-mascota-r4a-aventuras-design.md` §10 y en
`.superpowers/sdd/task-5-report.md`. Issue #1117 cerrada con este resultado.

## 2026-09-07 — Mascota R4a: funciones de escritura en `public`, primer bloqueo consultivo

Cierre de la implementación de R4a (spec `docs/superpowers/specs/2026-09-06-mascota-r4a-aventuras-design.md`,
migración `supabase/migrations/20260908_pet_adventures.sql`, verificada en dev el 2026-09-07; prod
pendiente de la aceptación de R3 en #1106). La longitud de cadena y la política de referencia ya se
decidieron y documentaron el 2026-09-07 en la entrada anterior («Mascota R4a: calibración de la
cadena con la ulti y techo de «no pulsar» al 3 %», issue #1117); los números de la calibración (2 y 3 tramos, políticas `interrupt`, `interrupt_ulti` y `never`) están en esa entrada anterior y no se repiten aquí.

**`start_pet_adventure` y `resolve_pet_adventure` viven en `public`, no en `private`.** PostgREST
solo expone el esquema `public`; una función `service_role`-only en `private` no sería invocable
desde el servidor de Next vía RPC sin duplicar la superficie. Se opta por el mismo patrón que
`claim_pet_nudges`: función en `public`, con `revoke` explícito a `public, anon, authenticated` y
`grant execute` solo a `service_role`. Es privada por grants, no por esquema — quien lea el listado
de funciones de `public` no debe asumir que todo lo que hay ahí es alcanzable por un cliente.

**Primer bloqueo consultivo del repo.** Ambas funciones abren con
`pg_advisory_xact_lock(20260908, hashtext(p_user::text))` antes de decidir qué intento crear o
resolver. Sin él, dos llamadas concurrentes de `start_pet_adventure` para el mismo usuario (dos
pestañas, un reintento de red) podrían leer el mismo «día pendiente más antiguo» antes de que
ninguna hubiera insertado su fila e insertar dos intentos abiertos para el mismo día, violando en
la práctica el índice único `pet_battles_adventure_open_idx` solo en el caso feliz y arriesgando una
carrera fea en el caso raro. El bloqueo evita la carrera en vez de manejarla con reintentos tras un
choque de índice. La clave `20260908` (fecha de la migración) queda reservada para aventuras; no
reutilizarla para otro bloqueo del repo. Concurrencia real probada con dos conexiones en
`e2e/mascota-batallas-autoridad.spec.ts`.
## 2026-09-06 — Los lectores críticos de pases distinguen fallo de ausencia (#657)

getPasses e isAutoCloseable lanzan un Error con causa ante un error de consulta.
getActivePass lo propaga y applyTransition se detiene antes de decidir escrituras.
Se mantiene la ausencia legítima como []/null/false; el render usa el error boundary
existente. No se añade caché ni se cambia el acceso a los datos.

## 2026-09-06 — La lectura de partida distingue ausencia e indisponibilidad (#955)

readActive devuelve un resultado discriminado: ok con registro o null, o unavailable.
El espejo entre pestañas conserva snapshot y revisión cuando falla la lectura, para
permitir reintentar el mismo aviso. Solo una lectura exitosa sin registro significa
borrado remoto. La hidratación inicial conserva la degradación a legado/memoria.

## 2026-09-06 — CI de regresiones sin secretos remotos (#836)

Cada PR y push a main ejecutan unitarios completos, tipos y lint de los archivos
modificados, más dos recorridos críticos contra build de producción y Supabase local
desechable. La deuda global de lint (#856) y el resto de e2e sin atribuir (#919)
permanecen explícitos. No se cambia la protección de rama. Operación: docs/testing/ci.md.

## 2026-09-06 — Cuotas compartidas por identidad (#811)

El despliegue serverless comparte contadores en `private.request_quotas`, con
una fila por usuario y operación y un UPSERT atómico. No se añade un proveedor,
dependencia ni contador en memoria. Las ventanas y capacidades se fijan en SQL;
la identidad procede de `auth.uid()`, nunca de un identificador del cliente.

Las actions cobran antes de trabajo externo. Los triggers cubren escrituras
directas y las tres RPC caras incorporan el guard conservando sus consultas y
permisos. Los dos lectores pasan de STABLE a VOLATILE; se mantienen llamadas
POST. Los trabajos sin JWT conservan su autorización previa. DELETE queda libre
para permitir retirar contenido; volver a seguir o registrar sí consume cuota.

CSV tiene presupuesto por filas (6000/hora), separado del parseo (6/hora) y de
la cola de pendientes; preserva el máximo de 3000 filas por archivo. Las
transacciones fallidas revierten su contador SQL; la carga previa al proveedor
desde una action permanece consumida aunque el proveedor falle. No es una
defensa global contra múltiples cuentas ni sustituye #684. Capacidades y
evidencia en `docs/testing/2026-09-06-811-shared-rate-limits.md`.

## 2026-09-07 — Registro de ediciones corroborado por servidor (#920)

El registro automático usa una RPC exclusiva de service_role con actor obtenido
de la sesión validada. El servidor relee la obra guardada y obtiene los metadatos
de Open Library; no confía en etiquetas, portadas ni identificadores de obra del
resultado enviado por el navegador. La RPC manual exige collaborator/admin.
Sin corroboración del ISBN en las primeras 200 ediciones, se conserva el libro
sin crear una edición. No se añaden columnas ni se cambian dependencias.

Permisos comprobados en dev y comportamiento en una instancia Supabase local
con datos sintéticos y rollback. No se aplicó el cambio a producción.

## 2026-09-07 — Proteger las referencias curadas al borrar catálogo (#708)

Las once tablas sin guarda conservan información humana: selección, opinión,
orden, colocación, opcionalidad o contenido histórico. Todas bloquean el borrado,
igual que passes; solo credits mantiene la cascada porque procede del proveedor.
El inventario único también incluye ambas anclas de saga_placement_windows.

Las altas/cambios de referencia bloquean su destino con KEY SHARE y rechazan
obras inexistentes. DELETE de catálogo exige READ COMMITTED para consultar
referencias comprometidas después de esperar al escritor; se rechazan snapshots
transaccionales antiguos, sin simular garantías de una FK nativa. No se alteran
columnas ni datos históricos. Pruebas y límites en
`docs/testing/2026-09-07-708-catalog-references.md`.

## 2026-09-07 — Despliegue autorizado de #920 y #708

Aplicadas ambas migraciones en producción tras autorización explícita. Verificados
los permisos de las cinco funciones, los 15 triggers de referencia y los tres de
protección del catálogo. La prueba funcional con escrituras sigue acotada a
fixtures locales; la verificación en producción fue estructural y de permisos.

## 2026-09-07 — Identidad corroborada en bibliografías (#638)

Los títulos de edición dejan de ser evidencia de identidad o descarte de obras.
Las fusiones entre títulos distintos requieren redirecciones de Open Library;
los estuches ambiguos requieren clasificación de obra o corroboración de una
página completa de varias ediciones. Las traducciones siguen siendo presentación.
Las comprobaciones se concentran en conflictos, con cuatro peticiones simultáneas
y cinco segundos adicionales como máximo, y solo cachean datos públicos.

El replay de las capturas mantiene 14/68 resultados y corrige el renombre real.
Sin evidencia suficiente se conserva la obra, con posibles duplicados; no se
repara la hidratación histórica. Evidencia y límites pendientes en #638 y
`docs/testing/2026-09-07-638-work-identity.md`.

## 2026-09-07 — Sesión nativa cifrada y excluida de copias (#679)

La sesión nativa completa se guarda con AES-256-GCM y una clave no exportable de
Android Keystore, en un archivo atómico dentro de noBackupFilesDir. No se añade
Jetpack Security ni otra dependencia. La primera lectura migra las preferencias
antiguas: persiste el archivo cifrado antes de retirar el origen en texto claro.
Si falta la clave o el archivo no autentica, se requiere un nuevo handoff nativo;
no se vuelve al refresh token antiguo. Se excluye native_supabase.xml de backup y
transferencia entre dispositivos, además de desactivar allowBackup. No se borran
copias históricas externas ni se modifica la sesión de cookies del WebView.

La verificación JVM cubre cifrado, IV distinto, integridad y clave incorrecta.
Los tests Android de almacenamiento/migración requieren dispositivo o emulador;
la PR debe distinguir esa evidencia de compilar el APK.

Las operaciones públicas de NativeSupabase se serializan también durante la llamada
HTTP: un refresh anterior no puede escribir después de que logout haya terminado.
Cerrar sesión persiste un archivo vacío sin secretos (tombstone), antes de limpiar el legado.
Si la limpieza de preferencias falla, el archivo nuevo sigue siendo autoritativo y
se reintenta en lecturas posteriores; nunca se elimina para volver al origen antiguo.

El tombstone no necesita Keystore: logout funciona aunque la clave esté inaccesible.
Una clave inválida o irrecuperable se regenera al persistir un nuevo handoff; otros
fallos del proveedor se propagan sin degradar a almacenamiento de tokens en claro.

## 2026-09-07 — Verificación Android y destino nativo (#679)

Las pruebas instrumentadas se ejecutan bajo el UID del APK destino, en un
emulador desechable Android 16/API 36 con sesiones sintéticas. El contexto del
APK de tests no permite escribir su directorio desde ese UID: se corrigió el
harness y la aserción antigua de identificador del test de ejemplo.

El puente solo admite el origen HTTPS del proyecto Supabase de producción,
incluso para peticiones de sesiones migradas, y no sigue redirecciones. La clave
pública llega del WebView para permitir su rotación sin publicar otra APK; no
puede cambiar el destino. Para otro entorno se requiere un cambio explícito del
origen nativo junto con el wrapper.

La prueba de fallo de lectura reprodujo que signOut no alcanzaba clear. Ahora
el borrado local se ejecuta también si no puede recuperarse la sesión para la
revocación remota. Los fallos de escritura siguen propagándose. Evidencia en
`docs/testing/2026-09-07-679-native-session.md`; la distribución sigue en #679.

## 2026-09-07 — Despacho explícito de acciones de combate (#1086)

El motor de trabajo src/lib/pet/battle/engine.ts, separado de la copia publicada r3.1, despacha skill y ulti mediante ramas explícitas y rechaza una acción sin rama con INPUT_ACTION. Se conserva la validación previa de stepBattle (INVALID_INPUTS para entradas inválidas), los eventos y el ruleset; no se modifican los motores históricos ni los fixtures normativos. La ulti de R3 ya era una entrada atómica: este cambio no añade ulti_assign.

## 2026-09-07 — Aceptación de S1, nivel en madriguera y arranque de S2

José Ángel comunica que S1 gusta a quienes la usan y acepta esta pieza; no se atribuye una nueva prueba con un número concreto de cuentas. Pide mostrar el nivel en la madriguera y comenzar S2. Esta decisión modifica expresamente §20 de la visión: mostrar el nivel guardado junto a la etapa, sin ordenar por nivel ni crear rankings. El humor permanece privado.

S2 usa la visibilidad del perfil y expone solo nombre, clase y etapa. Su imagen OG se genera con contexto anónimo, incluso si quien la solicita está autenticado: un perfil privado nunca aporta su mascota a una imagen compartible. El nivel se limita a la madriguera. Se conserva la semántica de companion_hidden (compañera flotante, no privacidad social). Contrato en `docs/superpowers/specs/2026-09-07-mascota-social-s2-design.md`. Migraciones y pruebas autorizadas en dev; producción no autorizada en esta petición.

## 2026-09-07 — Contrato S3: presencia del club sin ampliar privacidad

S3 incluye automáticamente las mascotas de miembros activos, pero compartir club no concede acceso a perfiles privados ni evita bloqueos. Dos miembros pueden ver escenas distintas y los totales solo cuentan mascotas visibles. Los roles de moderación no amplían acceso. Se conserva la semántica de ocultar la compañera flotante; no se añade selección de clubes por mascota.

La escena vive como bloque secundario del feed, bajo el resumen de actividades, sin pestaña nueva. Reutiliza S1 con nivel y sin humor: doce inicialmente, hasta sesenta vecinas y la propia, orden diario sin ranking. Cada consulta aplica permisos actuales; se acepta que pantallas ya abiertas conserven lo cargado hasta refrescar, sin tiempo real. Fallo y vacío son estados distintos.

José Ángel confirma las tres rondas y el contrato el 2026-09-07. Spec `docs/superpowers/specs/2026-09-07-mascota-social-s3-design.md`. Diseño cerrado, implementación pendiente; pruebas técnicas, aceptación visual en desarrollo y publicación/verificación en producción siguen siendo estados separados.

## 2026-09-07 — Implementación S3: lectura social del club con sesión

La madriguera del club reutiliza la escena de S1 y una proyección común de apariencia. Su RPC incluye la propia y sesenta vecinas con un total que excluye la propia; resuelve membresía activa y visibilidad en la misma lectura. El endpoint público es invocador y delega en un helper privado con privilegios de definidor y contexto de sesión obligatorio, sin ampliar las políticas de tablas.

Se encapsulan los mensajes de mascota en el bloque de S3, porque el provider del club no incluye ese namespace. La carga tiene Suspense propio; reintentar refresca la ruta, y las acciones de seguimiento, bloqueo y privacidad invalidan ambas madrigueras. Los límites sociales aprobados se mantienen. Migración aplicada y verificada en desarrollo; producción y aceptación visual del usuario pendientes.

## 2026-09-08 — Sincronización de R3/R4a y arranque del diseño de R4b (#1123)

El usuario pide «sincroniza la documentación y vamos con R4b». Se toma como base main
en `cbf9d65e`: la hoja de ruta ya registra la aceptación jugable del 2026-09-07 y la
migración de aventuras en producción antes del merge de #1127. README, backlog y la
sección R3 conservaban estados anteriores; se sincronizan sin reescribir las entradas
históricas de este documento ni atribuir pruebas nuevas o una muestra no comunicada.

R4b pasa a diseño en #1123. La propuesta `docs/superpowers/specs/2026-09-08-mascota-r4b-botin-design.md`
concreta equipo, duplicados, efectos, compatibilidad y verificación. Sus números son
candidatos de calibración y el diseño aún requiere revisión; no se consideran aprobados
por esta entrada. Se conserva r4.1 y el inventario derivado del histórico de aventuras.

## 2026-09-08 — Calidad del botín independiente de tinta; utilidad de tinta aplazada

En el refinamiento de R4b (#1123), el usuario pide copias con el mismo efecto y distinto
multiplicador de potencia, fijo al obtenerlas: encontrar otra copia mejor es un eje
separado del desencantado. La tinta no sirve para subir ese multiplicador. La propuesta
de mejoras garantizadas se separó de la calidad del objeto y no llegó a concretarse.

El usuario decide dejar pendiente la utilidad de la tinta (#1134), porque quiere que
las mejoras y el avance de la ardilla estén ligados al uso de Biblioshare, no a jugar.
No se adoptan las propuestas de mejorar ranuras o comprar mejoras generales con tinta.
Tampoco se considera autorizado crear una moneda sin uso definido. Las copias se
conservan; rango de calidad, identidad de instancia y compatibilidad con botín antiguo
siguen como decisiones de diseño de R4b en #1123. No se implementa nada en esta revisión.

## 2026-09-08 — Una recompensa por aventura y plan de R4b

El usuario confirma que cada aventura vinculada a actividad cultural da una única
copia de potencia fija; repetir combates no permite obtener más botín ni volver a
sortearla. Pide crear el plan, guardado en
`docs/superpowers/plans/2026-09-08-mascota-r4b-botin.md`. Tinta y desencantado permanecen
fuera de esta entrega (#1134). El plan propone UUID de victoria como identidad de
copia, lectura neutral para las antiguas y cinco potencias candidatas para calibrar;
estas concreciones técnicas no son mediciones ni valores numéricos aprobados por el
usuario. La petición autoriza planificación, no acredita ejecución ni despliegue.

## 2026-09-08 — R4b: calidad fija por oportunidad y selección capturada en SQL

La ejecución secuencial autorizada concreta la copia como UUID de la aventura ganada.
No se crea inventario paralelo: las victorias se leen con paginación por id (500 filas)
y el botín anterior se proyecta a 10000 bp sin modificar recompensas ni digests.
Las nuevas copias tienen 8000/9000/10000/11000/12000 bp y `qualityVersion: 1`.
`private.pet_quality_v1` depende de usuario y día de aventura, nunca del intento.

`pet_loadout` guarda solo las dos referencias seleccionadas. Equipar y crear aventuras
o entrenamientos comparten el bloqueo consultivo por usuario. SQL valida posesión,
victoria y ranura; para un combate nuevo sobrescribe cualquier equipo entrante con su
selección autoritativa. Recuperar una intención devuelve la foto guardada. authenticated
solo lee su selección mediante RLS; las escrituras/RPC están limitadas a service_role.
No se añade caché compartida a estos datos privados.

El motor r4.2 queda separado de r2.2/r3.1/r4.1, conservados sin cambios. Cada efecto usa
enteros, topes y eventos con cantidad efectiva. Iconos y cinco VFX se generan con PixelLab
(16 generaciones), con procedencia y hashes. Las copias se agrupan por objeto, se ordenan
por potencia y se comparan individualmente; una victoria sugiere la copia sin equiparla.

La calibración usa una matriz completa de tipos neutrales y muestreo pareado estratificado
para las 256 combinaciones de potencia, con comprobación en semillas nuevas: 1.254.400
simulaciones. Es una reducción explícita del producto exhaustivo inicialmente propuesto;
sus límites y cifras están en `docs/testing/2026-09-08-r4b-balance.md`. El colgante favorece
mucho las cargas de Brote y no ayuda contra Coraza; ninguna build neutral domina a todas
en victorias y vida final en toda la muestra. Esto no acredita aceptación humana.

R4b está verificado en dev y base local; la aceptación jugable y publicación permanecen
en #1123. Tinta/desencantado siguen en #1134. El rollback no debe volver al frontend R4a
si ya existen batallas r4.2 abiertas: conservar el motor/reanudación r4.2 y, si hace falta,
desactivar solo nuevos inicios. Mantener la migración aditiva y las copias ya concedidas.

## 2026-09-08 — Letterboxd: reutilizar película por identidad TMDB (#388)

El diagnóstico de #388 asumía que encontrar el título inglés en local evitaría
la búsqueda en TMDB. El matcher actual consulta ambas fuentes deliberadamente:
un catálogo local incompleto no puede descartar otras películas homónimas.
Se conserva esa búsqueda para mantener la resolución de ambigüedades.

Una vez elegido el candidato, si no trae catalogId, se consulta movies por
su tmdb_id con el cliente de sesión antes de pedir la ficha española. Esto
reutiliza películas existentes aunque el título inglés no coincida con title
ni original_title. Un error de consulta conserva la resolución previa.
No se añade english_title ni backfill: no eliminarían la búsqueda necesaria.
Para una coincidencia local por id se evita una petición de ficha española;
no se afirma un ahorro de búsquedas ni una medición de tráfico en producción.

## 2026-09-08 — Importación completa de Letterboxd: pases sin fecha y procedencia (#1136)

Diseño confirmado por José Ángel; implementación pendiente. Contrato congelado en `docs/superpowers/specs/2026-09-08-letterboxd-zip-design.md` e issue #1136.

Una vista sin diario será un pase completado con fecha desconocida: cuenta como vista sin asignarse a un periodo. Esto requiere revisar la invariante actual de fecha obligatoria, no inventar la fecha de importación ni declarar el esquema actual compatible. Dos visionados distintos del mismo día se conservan; la procedencia deberá distinguirlos de reimportaciones.

La nota de ratings prevalece en el último pase del origen sin alterar notas anteriores ni sobrescribir ediciones locales sin resolver conflicto. No se crea una valoración independiente del pase. Un visionado fechado nuevo de otro ZIP crea OTRO pase y conserva el anterior sin fecha, sin preguntar ni fusionar; se elige preservar ambos visionados aunque no se pueda ordenar cronológicamente el de fecha desconocida.

El trabajo confirmado continúa con la página cerrada y permite deshacer protegiendo datos previos y modificaciones posteriores. Su procedencia persistente deberá sostener recuperación, idempotencia y reversión. ZIP posterior incorpora novedades, no borra ausencias. Estas decisiones son de diseño; no autorizan aquí migraciones ni publicación de la aplicación.

## 2026-09-08 — Ejecución del ZIP de Letterboxd (#1137–#1145)

La implementación autorizada usa trabajos persistentes y RPC atómicas con procedencia por
origen. Los snapshots protegen ediciones locales al actualizar y al deshacer. Las dependencias
del pase activo se revierten juntas por película; un conflicto conserva el grupo afectado.
La aceptación solo enlaza pases locales cuando la correspondencia es individual e inequívoca;
también se puede conservar el historial local y añadir pases distintos explícitamente.

Fecha de visionado y fecha administrativa quedan separadas. `completed` admite fecha desconocida;
la biblioteca, diario, notas y estadísticas usan el estado explícito. En un empate de día se usa
el orden de registro, con UUID como último desempate. Una URI de reseña diferente no se fusiona
por compartir fecha: representa otro registro. Sin identidad segura, el texto se conserva para
que el dueño lo asocie. Las reseñas se muestran con nodos React de formato básico y enlaces HTTP(S).

Se conserva el flujo CSV. El ZIP se analiza en memoria con límites, sin nuevas dependencias.
`after()` y un despachador pg_cron comparten el procesador con presupuesto temporal y lotes
pequeños; la recuperación usa Vault ya existente. Las revalidaciones del worker usan
`revalidateTag` con caducidad inmediata, porque `updateTag` solo es válido en Server Actions.
No se cachea información privada de importaciones. El único post posible es un anuncio opt-in
de la importación; no se fabrican eventos de visionados antiguos como actividad de hoy.

Verificación y migraciones realizadas únicamente sobre instancia local desechable con fixtures
sintéticos. Aplicación remota, publicación y aceptación con una cuenta real siguen pendientes en
los tickets originales; no se cierra ninguno como consecuencia de esta implementación local.

## 2026-09-08 — Asociar y reparar importaciones sin fusionar por coincidencia aparente

Diseño confirmado en docs/design/letterboxd-recovery.md (Q1–Q6). Compartir película,
fecha y nota propone una asociación con un único pase anterior, pero no la confirma:
el usuario puede revisar y aceptar varias propuestas juntas. Se acepta el coste de
esa confirmación para no colapsar visionados distintos. Una vez asociado, completar
huecos conserva los valores locales presentes; sustituir discrepancias exige decisión.

La recuperación conserva el trabajo y sus resultados correctos. Aplicar a una cuenta
una reparación requiere aprobar primero sus efectos concretos. Fin del procesamiento
no significa importación resuelta: se muestra parcial mientras queden incidencias.
Estas decisiones complementan el contrato original; no autorizan reparación automática
de datos productivos durante el diseño.

## 2026-09-08 — Confirmaciones versionadas y procedencia reversible en recuperación Letterboxd

La revisión y el plan son consultas sin escrituras. Al confirmar se revalida la versión de
cada fila, sus pases, catálogo y procedencia bajo bloqueo; una decisión repetida devuelve su
recibo. Los lotes de hasta 50 filas conservan resultados individuales y permiten continuar.
La selección no se amplía al cambiar de filtro ni se sustituyen valores locales implícitamente.

Una asociación conserva su política de completar huecos; aceptar discrepancias la cambia
explícitamente. El diario privado de procedencia registra ambos estados para que deshacer
restaure también esa política, protegiendo modificaciones posteriores. La equivalencia de
reseñas solo normaliza espacios y envoltorios neutros; mantiene énfasis y enlaces.

El worker registra catálogo únicamente para filas confirmadas, con identidad TMDB validada,
y completa campos ausentes. Reparar una ficha importada no vuelve a escribir sus pases.
Los errores conservan causas estables y un máximo de tres intentos; los resultados pendientes
se muestran como parciales, incluso en trabajos antiguos marcados como finalizados.

Alcance autorizado: migración y pruebas locales desechables. No implica aplicar la migración
remota, publicar ni reparar una cuenta real; esos pasos siguen en #1150–#1159.

## 2026-09-08 — Lecturas acotadas en bibliotecas grandes (#1161)

La hidratación de biblioteca y colecciones divide las claves en lotes de 50,
con un máximo de cuatro lotes simultáneos y conservando el orden de entrada.
Las consultas de pases y facetas se paginan con desempate estable por id antes
de aplicar búsqueda, ordenación y límite visible. Un error de catálogo o pases
se propaga; no significa que la biblioteca esté vacía. Se mantiene el cliente
de la sesión y su RLS, sin caché compartida ni permisos nuevos.

El fallo de transporte se reprodujo con 500 UUID: `UND_ERR_HEADERS_OVERFLOW`;
50 UUID funcionan. La prueba local con 940 películas verifica también la rejilla
tras importar. Publicación y comprobación en la cuenta real se rastrean en #1161.
## 2026-09-09 — La mascota tiene interfaz de RPG y regreso a Biblioshare (#1165)

El usuario aprueba un RPG de bosque con marcos ligeros, cinco destinos (Campamento,
Personaje, Mochila, Diario y Madriguera) y combate enfocado. El tema verde se mantiene
en claro y oscuro; los tokens se limitan al contenedor del juego. La app conserva
Paper fuera de `/mascota`. El vínculo «← Biblioshare» permanece visible y vuelve a
la última ruta interna válida del usuario, o a Inicio si no existe.

La navegación interna conserva las instancias de combate y usa historial nativo
para reflejar la sección. Salir pausa y guarda; una recuperación usa la misma
intención y el resultado autorizado del servidor, también si terminó de confirmarse
mientras el usuario estaba fuera. Por eso «Ver aventura» permanece disponible sin
días nuevos: permite recuperar un resultado, no iniciar un intento gratis.

El inventario se separa de la arena. Equipar sigue siendo explícito y se actualiza
también el resumen de Personaje. Se reutilizan sprites y reglas existentes; PixelLab
genera únicamente fondos independientes. Las imágenes de diseño no definen nuevos
objetos, clases, recompensas ni estadísticas. Spec y referencias:
`docs/superpowers/specs/2026-09-09-mascota-rpg-ui-design.md`.

## 2026-09-09 — El RPG ocupa el ancho disponible en escritorio (#1166)

Tras la revisión del usuario, se eliminan los máximos de ancho del marco y sus
pantallas desde 900 px. El contenido conserva 26 px de margen lateral, las
misiones tienen una columna acotada y los escenarios crecen con la altura de la
ventana. El retorno queda alineado al borde interior del juego. La composición
móvil mantiene sus reglas actuales.

## 2026-09-09 — Un solo sistema visual para el RPG, y escala de píxel entera (#1166)

Revisión estética de la interfaz propuesta por Codex. Tres decisiones de forma.

**Los tokens del juego viven en un único sitio.** `pet-game.module.css` los declara, y
`training.module.css` y `equipment-panel.module.css` solo los consumen. Antes cada
módulo tenía su paleta: 115 colores literales, 13 dorados para un mismo papel y 15
radios. Consecuencia visible: el botón primario salía melocotón en Entrenamiento y
crema en Aventura. Quedan dos radios (4 y 8 px), una escala de texto
(12/13/14/16/18/22/26) y ningún tamaño por debajo de 12 px.

**Los fondos se sirven a escala entera, nunca con `cover`.** Un factor fraccionario
con `image-rendering: pixelated` reparte píxeles de uno y de dos px: el arte deja de
leerse como pixel art y el sprite, que va a 2× fijo, flota sobre él. Se sirven a 2×
(3× desde 1400 px) con `background-size` en píxeles. Eso obliga a tener lámina en
vertical para móvil (`camp-portrait.webp`), porque la apaisada recortaba el 36 % y
dejaba fuera la madriguera entera. La Madriguera estrena escena propia
(`gathering.webp`): con el fondo del campamento las dos pantallas se confundían.

**El color pertenece al dato.** Los seis atributos tienen glifo y color propios, y el
mismo par aparece en la misión que los alimenta. Las barras de atributo pasan a raíz
cuadrada del máximo: con Fuerza 861 y Constitución 28, la escala lineal dejaba cinco
de seis visualmente a cero. El número exacto sigue al lado, siempre.

Además, dos correcciones de accesibilidad que no eran estéticas: la pista de las
barras de misión y logro daba 1,05:1 sobre su tarjeta (WCAG 1.4.11) y no se veía en
ninguna captura, y el texto blanco de la barra de XP sobre el gradiente azul daba
1,9:1 — ahora la cifra va fuera de la barra. Evidencia:
`docs/testing/2026-09-09-mascota-rpg-ui.md`.

## 2026-09-09 — El campamento cabe en la ventana (#1166)

La pantalla de inicio del juego se dimensiona con la ventana, no con su contenido:
`100svh` en el contenedor y la escena como fila elástica (`1fr`, suelo de 240 px) que
absorbe lo que sobra. Antes scrolleaba 371 px en móvil y 20 px a 1440×900, porque el
alto de la escena era la constante `clamp(300px, 100svh - 440px, 560px)` y ese 440 se
quedaba corto en cuanto crecía cualquier bloque vecino. Con filas elásticas no hay
constante que mantener.

Las filas van a `1fr` y no a `minmax(0, 1fr)` a propósito. El mínimo automático de
`1fr` impide que una fila se encoja por debajo de su contenido: en una ventana
demasiado baja (390×667, 1024×600) el bloque de misiones no se solapa con la escena
— desborda y scrollea su contenedor, con la cabecera y la barra de destinos quietas.
Desplazar es peor que caber, pero recortar es peor que desplazar.

**En móvil el tablero de misiones sale del campamento.** Mide 375 px: dejarlo ahí
pone la escena en 130 px, y el tablero ya vive completo en Diario, a un toque del
enlace que está justo al lado. En el campamento quedan el rótulo, el recuento y una
barra por misión. En escritorio sí cabe —la columna tiene 700 px libres— y se queda
como estaba. Las demás vistas (Personaje, Mochila, Diario, Madriguera) siguen
scrolleando con normalidad; esta decisión es solo del campamento.

Evidencia: `docs/testing/2026-09-09-mascota-rpg-ui.md`.

## 2026-09-09 — Cuatro destinos en el RPG: el equipo entra en la ficha (#1166)

Con la interfaz ya construida, la mitad de cada pantalla era repetición o hueco.
Medido a 1440×900, alto sin usar entre el final del contenido y la barra de
destinos: Mochila 341 px (44 % del alto útil), Diario 297 px (39 %). Y la misma
información aparecía en varios sitios: la identidad (nombre · clase · nivel · XP)
en Campamento, en Personaje y en la chapa de la Madriguera; la escena del
campamento otra vez entera dentro de Personaje; el tablero de misiones en la
columna del Campamento y en la pestaña de Diario; y el equipo como resumen en
Personaje y como panel en Mochila, enlazados el uno al otro.

**La Mochila deja de ser destino y su panel pasa a Personaje.** Era una pantalla
con dos ranuras y el resumen gemelo del que ya había en la ficha. Personaje queda
como ficha de verdad: identidad en una tira, atributos a la izquierda, equipo a la
derecha. Pierde la escena y la placa de madera duplicadas —el escenario se mira en
el campamento— y se queda con un retrato de 61 px, que es lo que una ficha necesita
para decir de quién es. `?view=bag` no se rompe: `petSection` lo redirige a
`character`, con test unitario y e2e que lo fijan.

**Diario enseña las dos colecciones a la vez en escritorio.** Las pestañas dejaban
el 39 % del alto en blanco y hacían leer «Misiones de hoy» dos veces, en la pestaña
y en la cabecera del panel. En móvil siguen las pestañas —no caben dos columnas— y
ahí el rótulo del panel pasa a `sr-only`: lo dice la pestaña activa, pero la región
no se queda sin encabezado para quien navega con lector.

Resultado medido, mismo viewport: Diario 297 → 25 px sin usar. Campamento y
Madriguera, sin cambios.

**El hueco de Personaje lo llena lo que faltaba, no relleno.** Con el inventario
vacío, «Aún no has ganado ningún objeto» dejaba 177 px en blanco y no decía qué se
puede ganar ni para qué sirve. En su sitio va el catálogo: los seis objetos con su
ranura y su efecto a potencia base ×1,0 —el texto del efecto ya existía, pero solo
se veía al comparar copias que ya tienes—. Es estado vacío: desaparece en cuanto hay
botín, que es justo cuando esa columna crece sola.

La identidad dejó de cruzar la ficha. Acotada a 560 px dejaba 828 px de fila vacía a
su derecha y empujaba el equipo una fila abajo. Ahora identidad y atributos van
anidados en la columna izquierda —anidados en el marcado y no con `grid-row: span
2`: al cruzar el equipo las dos filas, la rejilla repartía su alto entre ambas y
abría 130 px entre la tira y Atributos—. La columna izquierda sigue acabando antes
que la derecha mientras el catálogo esté a la vista; con botín se invierte.

Evidencia: `docs/testing/2026-09-09-mascota-rpg-ui.md`.

## 2026-09-09 — La migración R4b entra en producción antes que su código (#1146, #1166)

Producción tiene mascota viva —5 mascotas, 47 combates, aventuras jugadas ese mismo
día— y corre el motor **r4.1**. La migración `20260908074921_pet_r4b_equipment.sql`
reemplaza `start_pet_adventure` y `resolve_pet_adventure` con la misma firma, así que
sustituye en el sitio dos funciones que la app viva está llamando. Aun así se aplicó
antes de desplegar el código, y a propósito.

**Por qué se puede.** Los tres comportamientos nuevos —inyectar `equipment` en el
snapshot, exigir un `p_reward_order` de seis objetos y sellar `qualityBp`— van dentro
de `if ... ruleset_version='r4.2'`. Para r4.1 el camino es idéntico línea a línea al
que ya había; se comprobó diffeando `pg_get_functiondef` de prod contra el texto de la
migración antes de aplicarla, y comparando el md5 con dev después. El resto de la
migración (tabla `pet_loadout`, `set_pet_equipment`, `start_pet_training` y los tres
`private.*`) es aditivo: el código desplegado no llama a nada de eso.

**Por qué importa que la guarda siga ahí.** El validador de r4.1 exige exactamente
siete claves en el snapshot (`Reflect.ownKeys(value).length === fields.length`, en
`src/lib/pet/battle/versions/r4.1/snapshot.ts`). Un `equipment` de más y cada aventura
nueva de producción falla con `INVALID_SNAPSHOT` hasta que se despliegue R4b. Quien
toque esas funciones sin mantener la guarda invalida este orden de despliegue.

**Regla que queda.** «La migración va antes del despliegue» vale para cambios
aditivos. Para un `create or replace` que cambia el contrato que el código vivo
espera, el orden correcto es el contrario, salvo que el cambio esté guardado por
versión —que es lo que hace este—.

Verificado tras aplicar: `pet_loadout` con RLS y su política, las cinco funciones
nuevas presentes, `start_pet_adventure` y `resolve_pet_adventure` con el mismo md5 que
dev, cero aventuras r4.1 con `equipment`, y ningún objeto nuevo en el informe de
seguridad de Supabase (los `revoke all` de la migración hacen su trabajo).

## 2026-09-10 — El catálogo del botín deja de ser una pantalla de bienvenida (#1170)

Con la mochila vacía se pintaban los seis objetos («Lo que puedes conseguir») y con la
primera copia **desaparecían los seis**. Justo al revés de lo que hace falta: saber qué
objetos existen y qué hacen empieza a servir cuando ya tienes alguno y decides a qué
aventura ir.

**Qué se decide.** Una sola vista. Por ranura se pintan siempre los tres objetos: los
conseguidos como hasta ahora (rejilla de copias, potencia real en dorado) y los que
faltan como tarjeta atenuada **no pulsable**, en el sitio que ocuparán al ganarlos, con
su efecto escrito. `CatalogPreview` desaparece; el estado vacío pasa a ser esa misma
rejilla con las seis atenuadas más «Aún no has ganado ningún objeto».

**Lo que cambia de aspecto.** El estado vacío ya no es un bloque propio: tiene los
encabezados de Arma y Amuleto desde el principio. Es el precio de tener un solo camino
de render en vez de dos que había que mantener a la par.

**La trampa que se respeta.** El efecto de una tarjeta atenuada va a potencia base ×1,0
y lo dice en la propia tarjeta; las copias reales caen entre ×0,8 y ×1,2. Por eso ese
número **no** lleva el dorado de `.potency`, que es el color de la potencia de una copia
concreta: mezclar los dos valores en el mismo color sería decir que tienes algo que no
tienes.

**Por qué no es pulsable.** Los botones de una ranura son las copias, y de eso dependen
los e2e de `mascota-equipo`, que cuentan botones dentro de `loot-<ranura>`. Una tarjeta
de lo que falta no es un control: no hay nada que comparar ni que equipar.

## 2026-09-15 — Moderación administrativa reversible y borrado definitivo (#1183)

El propietario aprueba retirar, restaurar y eliminar definitivamente clubes,
publicaciones y comentarios en esta versión. Retirar oculta a todos, incluidos
autor, miembros y admin en las superficies normales; la evidencia solo se consulta
en el panel administrativo. Restaurar un padre no restaura sus hijos retirados
individualmente. El borrado de una publicación no elimina su pase personal.

Estado e historial viven en tablas privadas separadas de los objetos, para conservar
la evidencia tras sus cascadas y evitar ampliar grants de columnas públicas. Cada
operación administrativa exige motivo y el borrado confirmación explícita. La
resolución de un reporte no sustituye a la retirada del contenido.

El audio se sirve con autorización por petición y sin caché; la evidencia de audio
se conserva en almacenamiento privado incluso tras borrado. Las URLs de Storage ya
emitidas por la versión anterior no pueden revocarse mediante RLS: al desplegar,
pueden seguir vigentes hasta su caducidad original de una hora. Las nuevas rutas no
emiten URLs firmadas. Verificación y migración en dev; producción pendiente.

## 2026-09-22 — El revisionado de película es UNA transición, no dos

«Nuevo pase» sobre una película ya vista encadenaba dos llamadas a la máquina:
`in_progress + restart` (archiva y abre un pase «viendo») y luego `completed`. La UI lo
disimulaba pintando «Vista» de forma optimista, pero desde #824 cada transición publica su
hito, así que la primera dejaba en el feed «X ha empezado *peli*» de algo que ya estaba
visto —para quien tuviera `autopost_started` activo—. En películas «en curso» ni siquiera
es un estado que exista (StatusSegments no lo ofrece).

**Qué se decide.** `planTransition` aprende un caso: activo **cerrado** + `to = completed` +
`resume = "restart"` ⇒ `archiveAndCreate` con el pase nuevo ya cerrado (`started_on` =
`finished_on` = hoy). Va **antes** del no-op de «mismo estado», porque `completed → completed`
con `restart` sí es un gesto («la he vuelto a ver»); sin `restart` sigue siendo no-op, y
`dropped → completed` sin `restart` sigue siendo la corrección del mismo pase. El panel hace
esa única llamada. Resultado: una escritura, un solo hito (`finished`), nunca un pase
`in_progress` intermedio.

**Por qué en la máquina y no con `silent` en la primera llamada.** Callar el hito arreglaba el
post pero dejaba el pase «viendo» vivo entre dos round-trips y dos escrituras no atómicas;
la máquina ya es el único sitio que decide transiciones, y el revisionado es una más.

Cubierto por `transitions.test.ts`, `apply-transition.test.ts` y el e2e «revisionar una peli
vista no publica «ha empezado» ni pasa por Viendo» (`e2e/pase-hub.spec.ts`), que falla con el
código anterior (crea 1 post `started`).

## 2026-09-22 — Un post de hito muere con su fuente

**Qué se decide.** Borrar un pase, una sesión o un visionado de episodio borra los posts que
salieron de él (`started`, `finished`, `dropped`, `progressed`, `watched`), con su hilo, aunque
tenga comentarios de otras personas. Lo hace un trigger en BD, no las server actions.

**Qué revisa.** La spec de posts (2026-08-09, §5) decidió lo contrario: «borrar la fuente no
cascadea al post». El argumento era que el post es la representación social y tiene hilo propio.
En la práctica, marcar «Terminado» por error y borrar el pase dejaba en el feed una afirmación
falsa que no había forma de retirar (la tarjeta de hito no tenía «Eliminar»). Un hito no es
contenido del usuario como una reseña: es un reflejo de un hecho, y si el hecho no existe, el
reflejo tampoco.

**Por qué en BD.** Cubre todos los caminos que borran pases (ficha, quitar de biblioteca, deshacer
importación y los que vengan). Es la lección de #824: si cada llamador tiene que acordarse, alguno
se olvida.

**Lo que no cubre.** Deshacer un estado sin borrar el pase (Terminado→Leyendo) deja el post: el
pase sigue existiendo (issue aparte). Y los audios de comentarios quedan en Storage (#845). Para
todo lo demás, cualquier post propio se puede borrar a mano desde su tarjeta.

**Con la moderación de #1183.** Un post que un admin ha retirado no se borra en esta cascada:
el guard de moderación (`guard_moderated_write`) salta el DELETE anidado y el post se queda como
evidencia oculta, sin impedir que el usuario borre su pase. Es coherente con «el borrado de una
publicación no elimina su pase personal»: la evidencia de moderación no la decide el usuario.

## 2026-09-23 — Un hito tampoco sobrevive a que su pase lo desmienta; y solo se cuelga de fuentes propias (#1187, #1188)

**Qué se decide.** La regla del 2026-09-22 («un hito es una afirmación sobre su fuente») se
extiende al **cambio** de estado. Si el pase pasa a un estado que desmiente un hito suyo, ese post
se borra: un trigger `after update of status` en `passes`, con la misma forma que el de borrado.
Y un post solo puede colgar de una fuente (pase, sesión o episodio) **del propio autor**, lo que
se comprueba en el `with check` de `posts insert own`.

**Qué se corrige del diagnóstico.** #1187 daba Terminado→Leyendo como el caso roto. No lo es: la
máquina archiva el pase terminado intacto y crea otro, así que el `finished` sigue diciendo la
verdad sobre un pase que existe. Si fue un error, sobra el pase, y borrarlo ya se lleva el post.
Lo que sí mentía eran las correcciones sobre el **mismo** pase (Terminado↔Abandonado,
Abandonado→Leyendo, Leyendo→Pendiente).

**Por qué `started` sobrevive.** Terminar, abandonar o retomar no desmiente que se empezó. Solo
volver a pendiente lo hace.

**Por qué subconsultas y no una función `security definer` para #1188.** Quien inserta es el
dueño, y el dueño ve sus fuentes por RLS. Una función privilegiada contestaría «¿el pase X es de
Y?» a cualquiera, también sobre perfiles privados. Medido en prod el 2026-09-23: 0 posts sobre
fuentes ajenas y 0 hitos que contradigan su pase, así que no hace falta limpieza retroactiva.

## 2026-09-23 — Series: catálogo de episodios vivo, «emitido» como unidad, y una serie en emisión no se cierra sola (#1193)

**Qué se decide.** Fase 1 del rediseño de series
(`docs/superpowers/specs/2026-09-23-series-flujo-rediseno-design.md`, decisiones D1–D4 aceptadas
tal como las recomendaba la spec). `series_episodes` se refresca contra TMDB mientras la serie
siga en emisión (7 días, o antes si ya salió el episodio anunciado), y todo lo que mide progreso
cuenta solo episodios **emitidos**.

**Por qué derivado y no un estado nuevo.** «He visto todo y espero la temporada» (D1) se calcula
de catálogo + `tmdb_status`; no se añade valor a `media_status`. En esta fase la única
consecuencia visible es que el panel dice «Al día» en vez de «Serie completa» y que el pase no se
completa solo; la fase 2 lo lleva a la píldora, la biblioteca y la hoja de cierre.

**Por qué el refresco va en `after()`.** Una visita no debe esperar a N temporadas de TMDB para
enseñar algo que ya tiene. Solo el catálogo vacío se trae en el render, como antes. El callback
usa service_role y nunca el cliente de la petición (#751).

**Por qué `total_episodes` pasa a contar emitidos.** Es el denominador de las tarjetas, la mascota
y las estadísticas: con los anunciados dentro, una serie al día salía como «8/16». Medido en prod
el 2026-09-23: 5 series con episodios de fecha futura (una con pase activo: 8 de 16 anunciados) y
0 `episode_watches` sobre episodios no emitidos, así que el cambio no esconde nada ya marcado.

**Límite asumido.** La regla del cliente para «sin fecha» es posicional; el guard del servidor
(`episodeExists`) solo rechaza fechas futuras explícitas, porque la regla fina necesitaría leer
el catálogo entero en cada marca.

## 2026-09-23 — Series: «Al día» derivado en toda la app, y «Seguir con la temporada nueva» reabre el mismo pase

**Qué se decide.** Fase 2 del rediseño de series
(`docs/superpowers/specs/2026-09-23-series-flujo-rediseno-design.md` §4.1). «Al día» =
pase `in_progress` + todo lo emitido visto + `tmdb_status` conocido y no terminado
(`isUpToDate`, `src/lib/series/follow-state.ts`). No se guarda: se calcula en la ficha (píldora y
rail dicen «Al día» en vez de «Viendo»), en `getLibraryItems` (`LibraryItem.upToDate`: etiqueta
de la tarjeta, y la tarjeta de Inicio deja de ofrecer «Marcar terminada») y en la pestaña
Episodios, que en ese estado enseña la tarjeta «Estás al día» con la fecha del siguiente
episodio y la **nota de la serie hasta ahora** (sugiere la media de tus episodios). Esa nota es
la del pase (`ratePass`), la misma que después pide la hoja de cierre.

**«Seguir» sobre un pase ya visto.** Si el pase está `completed` y hay episodios emitidos
**después** del más avanzado que viste en él, la pestaña ofrece «Seguir con la T*n*»:
`updateStatus(…, "in_progress", "continue")`, y `planTransition` con `continue` ahora reabre el
MISMO pase también desde `completed` (antes solo desde `dropped`). Sin `continue`, completado →
en curso sigue siendo revisionado (pase nuevo). Se mira por posición, no por recuento: una serie
marcada «Vista» de un toque (sin episodios en el pase) no ofrece «seguir».

**Consecuencia asumida.** Reabrir el pase dispara `passes_cleanup_contradicted_posts` (#1187):
`in_progress` borra el hito `finished` de ese pase, con su hilo. Es coherente con la regla —la
serie no estaba terminada— pero se pierden los comentarios que tuviera ese post.

## 2026-09-23 — Series: la pestaña Episodios pasa a ser la pantalla de seguimiento (fase 3)

**Qué se decide.** Fase 3 del rediseño de series
(`docs/superpowers/specs/2026-09-23-series-flujo-rediseno-design.md` §4.3):

- **Cabecera de seguimiento en móvil y PC, en lista y en rejilla** (antes solo PC y solo lista):
  estado, `vistos / emitidos`, barra y el botón «Visto: T2E6 · título». Tras pulsarlo aparece en
  la misma cabecera «¿Qué tal T2E6?» con los dots: opcional, sin modal, desaparece al puntuar,
  con «Ahora no» o al marcar el siguiente. No hay temporizador a propósito (un `setTimeout`
  escondería la fila a mitad de gesto).
- **Marcado masivo** con una acción nueva, `markEpisodesWatched`: «Marcar los N que faltan» en la
  cabecera de cada temporada y «Marcar vistos hasta aquí (N)» en el detalle de un episodio. El
  servidor vuelve a filtrar (existe, emitido según `loadAiredCatalog`, no visto en este pase) y
  escribe en un solo insert; el auto-cierre se evalúa una vez al final.
- **La reseña de un episodio se guarda al salir del cuadro**; desaparece el botón «Guardar».
- **Desmarcar un episodio con nota o reseña pide confirmación** (#1194), con `window.confirm`,
  como ya hacen «dejar de seguir» y «borrar pase» en la ficha.
- **La rejilla es la vista de análisis:** tocar una celda cambia a la lista con ese episodio
  abierto.

**Fuera, a la fase 4.** Que la hoja `/sesion` deje cambiar de temporada sin perder lo marcado va
con la decisión D3 (las series dejan de tener sesiones), que reescribe esa hoja para series.

## 2026-09-23 — Series: sin sesiones; la actividad es el episodio visto, y el feed recibe un post por serie y día (fase 4)

**Qué se decide.** Fase 4 del rediseño de series
(`docs/superpowers/specs/2026-09-23-series-flujo-rediseno-design.md`, decisión D3, más dos
decisiones de producto tomadas hoy: publicar por día y conservar las sesiones antiguas).

- **Las series no crean `progress_sessions`.** La hoja `/sesion` de una serie pasa a «Marcar
  episodios»: marca en varias temporadas a la vez (antes cambiar de temporada borraba lo
  marcado), con la fecha de la hoja como `watched_on`, por la misma escritura que la pestaña
  Episodios (`insertEpisodeWatches`). Sin «Compartir»: lo sustituye el post diario.
- **`watched_on` es la fecha local del cliente.** El `default current_date` es UTC y un episodio
  de madrugada en España caía el día anterior: ahora importa porque las rachas cuentan por él.
- **Racha, calendarios, semana y «Cuándo lees» cuentan episodios vistos**, agrupados en «días de
  serie» (`getSeriesDays`). Antes marcar desde la ficha o desde Inicio no contaba como actividad
  y desde `/sesion` sí (H10). Las 11 sesiones de serie que había en prod se conservan como
  historia (Registro, sus 7 posts) pero las estadísticas las excluyen para no contar dos veces.
  Los minutos no cambian: un episodio no trae duración, igual que no la traían esas sesiones.
- **Un post `watched` por serie y día** (`maybeAutopostWatchedDay`), colgado del primer episodio
  del día; el feed cuenta cuántos más hubo («+N episodios»). No uno por episodio: «Marcar los 12
  que faltan» serían 12 posts y 12 avisos por seguidor. Se desactiva con `autopost_watched`
  (Ajustes), activado por defecto como `autopost_finished`. Cierra #626, que pedía un «Compartir»
  en Episodios: se eligió el automático diario con interruptor en su lugar.
- **Marcar episodios gana celebraciones** (primera actividad del día, hito de racha): antes solo
  las ganaba la hoja de sesión.

**Límites asumidos.** Si se desmarca justo el episodio del que cuelga el post del día, la
limpieza por fuente se lleva el post y no se re-ancla (re-anclar emitiría un segundo aviso); el
siguiente episodio que se marque ese día lo recrea. La mascota sigue contando sus días activos
sin episodios (su regla vive también en SQL, `get_companion_state`, y es balance del juego):
#1199.


## 2026-09-23 — Catálogo: si TMDB no tiene título español y el original no es latino, se usa el inglés (#1202)

**Qué se decide.** TMDB con `language=es-ES` no pasa al inglés cuando falta la traducción:
devuelve `original_title` y la sinopsis vacía. Así entraron 190 obras con título en coreano,
japonés o cirílico. Regla (`src/lib/catalog/readable-title.ts`): **si el título tiene letras
fuera del alfabeto latino, se usa el de en-US**, siempre que ese sí se lea. Un título latino sin
traducir (una película francesa, una italiana) **se queda en su idioma original**: se lee sin
problema y el dueño lo prefiere así. La sinopsis de en-US solo rellena una española vacía. Se
aplica en la hidratación de la ficha, en la filmografía de una persona (una llamada más, con la
filmografía entera en en-US) y en la búsqueda (solo si hay algún resultado ilegible).

**Por qué no se tocaron las RPC `hydrate_*`.** Tratar un «título igual al original» como hueco
dejaría que TMDB corrigiera sola una traducción que llega más tarde. Pero `hydrate_movie` está
concedida a `authenticated` con los valores que mande el cliente: ampliar lo que puede pisar
abriría otra vez el envenenamiento del catálogo (#674). Las filas que ya había se corrigieron con
un backfill de datos en dev y en prod, sin migración.

**Límites asumidos.** 15 obras siguen ilegibles porque TMDB tampoco tiene título inglés (casi
todas rusas). Un título ya guardado no se revisa si TMDB lo traduce después. Ambos en #1202.

## 2026-09-23 — Catálogo: el lote de filmografía rellena huecos pero no da la obra por hidratada (#1201)

**Qué se decide.** `hydrate_screens_bulk` deja de delegar en `hydrate_movie`/`hydrate_series`
y hace su propio UPDATE fill-only **sin marcar `hydrated_at`**. El lote solo trae lo que da la
filmografía de TMDB (título, sinopsis, géneros, año, portada); director/creador y tamaños los
completa la primera apertura de ficha, que se saltaba la obra porque ya estaba marcada. Es el
criterio que ya seguía `hydrate_books_bulk` con los libros. En prod había 3057 de 4477 películas
y 900 de 996 series así; la migración las devuelve a pendientes.

**Coste asumido.** Una obra que de verdad no tenga director en TMDB paga una llamada más a TMDB
en su siguiente visita y vuelve a quedar marcada por `hydrate_movie`.

## 2026-09-24 — Ficha cinemática PR 1: backdrop_url

**Qué se decide.** `movies.backdrop_url`/`series.backdrop_url` se rellenan sin centinela: una obra
sin backdrop en TMDB se queda a `null` y se vuelve a preguntar en cada apertura de ficha; el fetch
de detalles ya se cachea 24h, así que eso cuesta como mucho una llamada por obra y día, y se ahorra
gestionar un valor centinela. Tampoco hace falta caducar la columna: se lee con el cliente de la
petición en cada visita, no queda detrás de ningún `use cache`.

**El backdrop solo se escribe para filas ya hidratadas y visitantes con sesión.** `writeBackdrop`
corre durante el render (MovieTabs/SeriesTabs), y `hydrate_movie`/`hydrate_series` ponen SIEMPRE
`hydrated_at = now()`, sin importar qué columnas rellenen. La hidratación completa la agenda la
ficha con `after()` y hace early-return en cuanto ve `hydrated_at` puesto. Escribir el backdrop de
una fila todavía pendiente la habría marcado como hidratada aquí mismo, y si el `after()` luego
fallaba se quedaba marcada para siempre sin su metadata — mismo bug que #1201. `ensureItemEnriched`
ahora exige `item.hydratedAt != null && item.viewerLoggedIn === true` para pedirlo; una fila
pendiente recibe su backdrop en la primera visita posterior a que `after()` la hidrate del todo.

**La migración recreó `hydrate_movie`/`hydrate_series`** (nuevo parámetro `p_backdrop_url`), así
que los `comment on function` que les puso la 20260818 se perdieron. Se acepta: no documentan
comportamiento que no esté ya en el código y en este mismo documento. `anon` conserva el EXECUTE
que ya tenía sobre ambas RPC (igual que antes de este cambio) porque son SECURITY DEFINER y exigen
`auth.uid()` dentro — el grant no es lo que las protege. Queda como deuda seguir la convención de
revocar el EXECUTE a `anon` que fijó #831 para las RPC de escritura del catálogo; abierta como
issue de seguimiento.

## 2026-09-24 — Ficha de obra: se abandona el raíl lateral por un hero cinemático

**Contexto.** El shell de PC del plan 06 (raíl sticky de 300px con la portada + contenedor de
1200px) dejaba el cuerpo de cualquier pestaña en ~771px a cualquier viewport; el plan 06 §6e ya
lo registró como «choque de shells». Además la ficha eran dos árboles (móvil y PC) escondidos por
breakpoint.

**Decisión.** Un solo hero responsive con backdrop de TMDB (portada difuminada en libros), una
tarjeta «tu pase» (`PassCard`) en una sola instancia —flotante a la derecha en xl, bajo el título
en lg y móvil— y un contenedor común de 1320px (`DETAIL_CONTAINER`) para hero y pestañas. El CTA
reaparece en la barra de pestañas cuando se pega.

**Descartado.** Cabecera editorial sin foto + 3 columnas; raíl ensanchado; reestilizar los dos
árboles; ficha v2 tras flag. Spec: `docs/superpowers/specs/2026-09-23-ficha-cinematica-design.md`.

## 2026-09-24 — Ficha cinemática PR 3: Info a dos columnas

**Qué se decide.** La tira de portadas de la saga principal (`SagaStrip`) se pinta ahora en PC
además de en móvil, y `SagaList.stripShown` es quien decide que la principal no se repita en la
lista, a ningún ancho — antes la fila principal solo se escondía en móvil (`hidden lg:flex`), así
que una serie con una saga de un solo miembro se quedaba sin tira Y sin fila en móvil (ni la una
ni la otra). El reparto se enseña completo (`MAX_CAST = 10`, en filas de 8/6) sin el «+N» que
recogía la spec: se decide así a propósito, no es un olvido. En la serie, el espaciado móvil entre
sinopsis y reparto pasa de 16px a los 40px que ya usan las demás secciones, por consistencia. El
envoltorio vacío de ediciones cuando alguien sin contribuciones ve una obra sin ediciones deja un
hueco al final de la columna; se acepta como cosmético.


## 2026-09-24 — Ficha cinemática PR 4: Episodios PC·1 en tres columnas

**Qué se decide.** La pestaña Episodios en PC pasa de dos columnas (temporadas | episodios, con el
detalle desplegado bajo la fila como en móvil) a tres: raíl de temporadas | lista de episodios |
detalle del episodio elegido, anclado a la derecha. Esto **revierte** la parte de plan 06 §6e que
fijó dos columnas: aquella decisión respondía a que el cuerpo de las pestañas medía 771px a
cualquier viewport (raíl sticky de 300px + contenedor de 1200px); con el contenedor de la ficha
cinemática (`DETAIL_CONTAINER`, ~1320px) el cuerpo ronda los 1240px y la tercera columna vuelve a
caber sin apretar la lista.

**Dónde vive el detalle.** En móvil sigue desplegado bajo su fila (`EpisodeList` con
`inlineDetail`); en PC vive en `EpisodeDetailColumn`, la tercera columna. `useIsDesktop()` decide
dónde se **MONTA** el detalle (no un `hidden` por CSS): el cuadro de reseña autoguarda al perder
el foco y debe existir una sola vez en el árbol — montarlo dos veces (uno oculto) habría creado dos
cuadros con el mismo borrador y un guardado ambiguo.

**Accesibilidad.** La fila del episodio expresa su estado de forma distinta según el breakpoint:
en móvil (`inlineDetail`) sigue siendo `aria-expanded`, porque el propio botón despliega su propio
contenido; en PC pasa a `aria-pressed` + `aria-controls="episode-detail-column"`, porque el botón
ya no expande nada bajo sí mismo, sino que controla una región aparte. Esa región lleva
`role="region"` y `aria-label` (clave `episode.detailRegion`, "Detalle del episodio") para que sea
localizable por lectores de pantalla sin depender del testid. Al elegir un episodio en PC el foco
salta al `<h3>` del título de la columna (`tabIndex={-1}` + un `focusKey` que solo cambia en la
selección del usuario, nunca al montar ni al cambiar de temporada) para que el teclado no tenga
que atravesar el resto de filas de la lista. El rótulo pegajoso de temporada de la columna central
(antes un `<div>` puramente visual) pasa a `<h2>`: en PC el único `<h2>` de la pestaña vivía tras un
`lg:hidden`, así que el esquema de encabezados saltaba de `h1` a `h3`.

**Deuda registrada.** Si se cambia de ancho con el cuadro de reseña de la columna enfocado, el
componente se desmonta sin disparar `blur` y el borrador no se guarda solo (sobrevive en el estado
del panel y reaparece al volver a mostrarlo, pero no llega al servidor); ver issue #1216.

Spec: `docs/superpowers/specs/2026-09-23-ficha-cinematica-design.md`.

## 2026-09-25 — Reseñas con spoiler: casilla sobre la reseña entera, no marcas en el texto

Las reseñas (`passes.review`, `episode_watches.review`) eran el único texto social sin marca de
spoiler. Se añade `review_is_spoiler` y una casilla «Contiene spoiler» en los tres sitios donde se
escribe (hoja de cierre, edición en el diario, detalle del episodio).

- **Casilla sobre la reseña ENTERA**, no marcas en línea tipo `||spoiler||`. Es el mismo modelo que
  ya usan comentarios, notas y posts, reutiliza `SpoilerGate` tal cual y no toca el render de texto
  enriquecido (`ReviewContent`/`MentionText`). Las marcas en línea serían más finas, pero pedían un
  segundo formato de spoiler que convivir con el primero.
- **Solo UI, como el resto:** el texto sigue viajando a quien puede leerlo; la bandera solo decide
  si se pinta tapado. Se tapa en la comunidad de la ficha, en las tarjetas del feed (reseña y
  valoraciones de episodios), en `/post/[id]` y en la actividad compartida a un club. El dueño ve
  su propia reseña destapada en su diario.
- **Sin texto no hay marca:** la acción la apaga si la reseña queda vacía (no hay nada que tapar).
- **El aviso de @mención** en una reseña spoiler no guarda extracto (`notifyMentions` con
  `isSpoiler`), mismo criterio que los comentarios (2026-08-25).
- **Episodios:** la reseña se autoguarda al soltar el cuadro; la casilla guarda al instante al
  tocarla, igual que la nota.

## 2026-09-25 — Hilos de comentarios en móvil: cuerpo a todo el ancho, textos largos plegables

Revisión del feed de clubes en móvil (390px).

- **Posts a ancho completo en móvil**, como el feed de Inicio: bajo `sm` las tarjetas pasan a filas
  de borde a borde con un separador (mismas variantes descendientes que `FeedList`, con `-mx-4`
  por el gutter de `ClubShell`). El feed del club seguía como tarjetas con margen lateral.

- **Comentario = cabecera + cuerpo debajo**, no avatar como columna fija. Con la columna, una
  respuesta se quedaba en ~240px de texto. En móvil el cuerpo va a todo el ancho del hilo; desde
  `sm` vuelve a alinearse bajo el nombre. Afecta a todas las superficies de `ReviewInteractions`
  (es un componente compartido): mismo hilo en todas partes.
- **Cuerpo del comentario en `text-foreground` a 13px**, no gris a 12px: era la parte menos legible.
- **Textos largos plegables por ALTURA medida** (`ClampedText`, «Ver más/Ver menos»), no con
  `line-clamp`: el cuerpo trae varios bloques y Safari solo recorta bien un bloque inline. Post de
  club a ~10 líneas, comentario a ~8.
- **Textareas que crecen al escribir** (`useAutosizeTextarea`, tope 45% del alto de ventana). El
  compositor de comentario raíz se apila en móvil (botón debajo), igual que ya hacía `compact`.
  El compositor de post de club gana contador y `maxLength` 5000 (espejo del CHECK de BD).
- **Tarjeta de post de club con avatar + hora**, como las tarjetas del feed de Inicio.

## 2026-09-26 — Visionados conjuntos: un post propio del visionado, no agrupar los «terminado» (#1220)

Un usuario marca que vio (o leyó) una obra con otros; el feed enseña UNA tarjeta con la nota y la
reseña de cada uno. Decisiones de producto del dueño: solo **seguidos mutuos**, **todos los tipos
de obra**, el `finished` suelto **se oculta** y quien no puede ver a un miembro ve **«y N más»**.

- **Cada miembro conserva SU pase.** El visionado (`joint_viewings` + `joint_viewing_members`) solo
  enlaza pases: la nota y la reseña siguen siendo del pase (data-model §3). Un pase, como mucho un
  visionado (índice único).
- **Un post `joint` por visionado, no agrupación de presentación.** Agrupar los `finished` sueltos
  chocaba con el orden por publicación: cada miembro reseña en un momento distinto y el grupo
  quedaría partido entre páginas —lo mismo que dejó muerto `group-feed-entries.ts` (#731/#814)—.
  Un post es una tarjeta y el cursor keyset sigue siendo trivial. Lo publica la base
  (`respond_joint_viewing`) al primer «aceptar», porque su autor (quien creó el visionado) no es
  quien acepta y la policy de insert de `posts` exige autor = `auth.uid()`.
- **Consentimiento:** etiquetar no mete a nadie en nada. El invitado acepta (y elige cuál de sus
  pases es, o crea uno por la máquina de estados) o dice «No fui yo»; la fila `declined` se queda
  para que no se le pueda volver a invitar al mismo visionado.
- **Seguidos mutuos en la base**, no solo en el selector: `create_joint_viewing` comprueba los dos
  `follows` aceptados y el bloqueo, todo o nada.
- **Ocultar el `finished` solo si quien mira VE el post conjunto.** Si el perfil de quien creó el
  visionado es privado para él, el post conjunto no le llega y ocultar el `finished` le escondería
  una reseña que sí puede leer. Solo en Inicio: en el perfil (feed de actor) y en el filtro
  «Reseñas» el `finished` se queda. Se filtra tras leer la página, como ya hace «Reseñas» con los
  terminados sin texto: una página puede salir algo más corta, el cursor sigue siendo exacto.
- **Los posts `joint` se piden aparte** (visionados con algún aceptado entre los autores del feed,
  los 200 más recientes) y se funden con los de los autores: la unión de los N primeros de cada
  consulta contiene los N primeros del total.
- **«y N más» sin identidades:** `joint_viewing_accepted_counts` (definer) devuelve solo números, y
  solo de visionados que quien llama puede ver.
- **Menos de dos aceptados = no hay «juntos»:** un trigger retira el post conjunto, y el visionado
  entero si no queda nadie. Borrar el pase saca a su dueño (cascade).
- **Nada se cachea** (regla #437): todo depende de quién mira.
- **Sin aviso a seguidores** del post conjunto: no pasa por `createPost`. Los avisos son la
  invitación (`joint_viewing_invite`) y la confirmación a quien invitó (`joint_viewing_accepted`).

## 2026-09-26 — Las series «Al día» no salen en «¿Qué has disfrutado hoy?»

- Una serie **al día** (viendo, todo lo emitido visto, sigue en emisión — estado derivado de
  `src/lib/series/follow-state.ts`) se filtra en `getTodayFocus`: no tiene episodio siguiente, así
  que ni puede ser el destacado ni «continuar donde lo dejaste». Vuelve sola al bloque cuando TMDB
  publica un episodio nuevo (el estado es derivado, no se escribe nada).
- **`total` («N · Ver todos») sigue contando todos los en curso**, series al día incluidas, porque
  el enlace lleva a la colección filtrada por `in_progress`, que sí las lista.
- Si todo lo que tienes en curso son series al día, el bloque baja al siguiente peldaño de la
  escalera (próxima lectura / sugerencias / descubrimiento), igual que sin nada en curso.

## 2026-09-26 — Invitaciones pendientes a visionados conjuntos: de la tabla, no de la campana (#1224)

- **Se leen de `joint_viewing_members` (`status='invited'`), no de `notifications`.** La campana
  solo muestra los 20 avisos más recientes y el aviso es best-effort (se envía después del RPC):
  una invitación no puede depender de que el aviso llegue ni de que siga en la lista.
- **En Inicio van dentro del MISMO `<Suspense>` que el feed**, en paralelo con `getFeed`, no en un
  boundary propio: uno propio empujaría el feed al llegar, el CLS de #284. Solo en la vista «Todo».
- **En la ficha se lanza la lectura al tener la obra y se espera antes de pintar el hero**, en
  paralelo con el resto del hero; va encima de la tarjeta del pase. En los dos sitios un fallo de
  la lectura se traga (sin bloque) y no tumba la página.
- **Contestar sin salir de ahí solo cuando no hay nada que elegir**: el pase terminado libre del
  mismo día, o «uno nuevo» si no hay ninguno libre. Si hay pases terminados libres de otros días,
  «Confirmar» lleva a `/juntos/[id]`, para no enlazar a ciegas un visionado de hace años.

## 2026-09-26 — Feed: hitos en una línea con contexto, pie sin ceros, reseñas y visionados más densos

Revisión estética del feed de Inicio: los hitos (`started`/`dropped`) ocupaban una tarjeta grande
con una caja interior casi vacía, y cada post cargaba tres filas de adorno (pie, «Ver hilo», hora)
aunque no tuviera actividad. Se decidió sobre una maqueta de antes/después (propuestas 1, 2 y 4).

- **El hito es una fila** (`milestone-card.tsx`): avatar, frase, datos de la obra (tipo · autor ·
  año · temporadas, de `itemYear`/`itemSeasons`), miniatura de 34 px, sin sombra. Sigue siendo su
  propio post y su propia tarjeta: no se agrupa nada, el cursor no cambia (#731/#814).
- **Contexto de quien mira en el hito** (`viewerContext`, `resolveMilestoneContext` en `feed.ts`):
  su pase de la obra («La estás viendo», «La viste ●●●●»), los seguidos que también la llevan (en
  curso o terminada, sin el autor; hasta 3 con avatar y «y N más») y «Añadir» si no la tiene y el
  hito no es suyo. Consultas en lote por página (follows + pases propios + pases de seguidos +
  identidades), nunca por tarjeta. Con el cliente de la petición: la RLS de `passes`
  (`can_view_profile`) decide de quién se ve la obra, así que **no se cachea** (regla #437). Solo
  en `getFeed` (Inicio y perfil); en `/post/[id]` el hito se pinta sin contexto.
- **Pie ligero** (`post-summary.tsx`): sin filete ni «Ver hilo →». Sin comentarios dice
  «Comentar», no «0 comentarios»; el corazón solo sale con reacciones. Todo sigue enlazando a
  `/post/[id]`.
- **La hora sube a la cabecera** en reseña, pensamiento, visionado conjunto e hito. Sin cabecera
  (`hideActor`, perfil) va sola a la derecha junto al menú. El timeline de avances conserva su
  hora por paso.
- **Reseña: una etiqueta y el texto dentro de la caja** (`review-card.tsx`). Fuera el chip «Reseña»
  y el estado «Finalizado»/«Visto»: el verbo ya lo dice (en series, «S1E5» sitúa el post). En el
  feed la reseña va dentro de la caja de la obra, bajo la nota, con `line-clamp-4` y «Seguir
  leyendo» si se recorta (medido con `ResizeObserver`) o si el servidor ya cortó en «…». En
  `/post/[id]` el texto entero sigue fuera de la caja y sin recortar.
- **El extracto del feed junta los párrafos en blanco** (`excerpt()` en `feed.ts`): una línea
  vacía en una tarjeta cuesta tanto como una con texto. El texto con su formato sigue en el hilo.
- **Visionado conjunto** (`joint-card.tsx`): «juntos» solo en la frase de la cabecera (fuera
  chip y estado); la caja lleva tipo · año y la **media del grupo** (`groupRating` en
  `src/lib/rating/dots.ts`: media de las notas de los miembros que quien mira ve, redondeada a
  media nota, y solo con dos notas o más); la cabecera pierde los avatares, que se quedan en la
  fila de cada miembro, y las filas pierden las divisorias.
- Fuera de este cambio: unir «empezó» + «valoró» de la misma obra cuando llegan seguidos
  (propuesta 3) y la tira horizontal de hitos de varias personas (propuesta 5): issue #1226.

## 2026-09-30 — #1204: permisos explícitos de hidratación de pantalla

Se revoca EXECUTE de PUBLIC y anon en las dos firmas actuales con backdrop_url,
con grants explícitos para authenticated y service_role. Se conservan firmas y
cuerpos; el rechazo anónimo ocurre antes del guard auth.uid(). Es compatible
con el código publicado, que programa hidratación solo con sesión. Dev primero
con prueba transaccional por roles, prod después con comprobación de ACL efectiva.
La regresión SQL queda en el gate DB normal y en el replay local de 265 pasos.

## 2026-09-30 — #1205: tamaños sin anticipar la hidratación completa

El enriquecimiento durante el render solo escribe duración/episodios si la fila
ya tiene `hydrated_at` y el visitante tiene sesión, igual que el backdrop. Las
RPC de hidratación marcan siempre ese timestamp: usarlas para un tamaño de una
shell pendiente podía impedir que una visita posterior recuperase metadatos tras
un fallo de `after()`. Los créditos y la colección conservan su recorrido; la
hidratación completa sigue siendo quien marca por primera vez la fila pendiente.
No se añade un parámetro ni otra migración para separar escrituras parciales.

## 2026-09-30 — #1230: reiniciar los espejos locales del hub por identidad

Historial y Habituales se componen en `IdentityScopedHub`, con una clave distinta
por componente e identidad. Así una lectura pendiente de B no deja visibles las
filas que la instancia ya había cargado de A. La identidad sigue resolviéndose
en el servidor; la composición no añade un boundary cliente. La prueba usa los
dos clientes reales y comprueba que retirar cualquiera de las claves reproduce
su fallo correspondiente. No se cambia el contrato de IndexedDB ni de Supabase.

## 2026-09-30 — #924: límite conservador del identificador de Google Books

La RPC de alta de shell acepta solo un identificador recortado de 1 a 256
caracteres ASCII URL-safe. Google lo documenta como cadena única y no publica
una gramática en la referencia consultada; no se exige una longitud exacta de
12. Todos los IDs existentes comprobados en dev (4) y prod (34) tenían 12
caracteres y estaban dentro del conjunto. Se conservan autenticación e
idempotencia. Validar la forma no prueba existencia ni evita muchas altas con
cadenas admisibles: esa admisión se rastrea por separado en #1237.

## 2026-09-30 — Play: nombres, región de anuncios y aterrizaje

Los fondos nombran su color y el input de caras usa un nombre distinto del chip
(#951, #992). Los tres resultados de Jugadores comparten una región viva estable
en la ruleta, insertando solo el contenido (#988). La animación de dados/monedas
se reinicia al cambiar de ID, incluso al restaurar una tirada, y movimiento
reducido conserva su resolución inmediata (#991). Los tests de regiones vivas
cuentan solo las visibles cuando Next conserva rutas ocultas (#1003).

## 2026-09-30 — #906: identidad de ISBN y admisión sin borrar el historial

Las comparaciones usan ISBN-13 canónico con checksum válido, incluyendo la
conversión de ISBN-10 a 978 y conservando 979. SQL y TypeScript comparten el
conjunto de espacios exteriores de ECMAScript; un ISBN inválido no identifica
una tirada. El ejemplo con X del ticket tenía checksum incorrecto: la pareja
válida de regresión es `8433920421`/`9788433920423`.

El preflight encontró 15 grupos históricos duplicados en dev y 3 en prod.
No se impone un UNIQUE sobre esas filas ni se eliminan como parte de una
migración de integridad. Un ledger privado con PK y contador conserva el
historial y atomiza las nuevas altas/traslados; el trigger es AFTER para no
reservar identidades cuando ON CONFLICT DO NOTHING descarta una inserción.
La PK protege también REPEATABLE READ; el advisory lock por sí solo no cubría
un snapshot antiguo. Las RPC devuelven la identidad existente de forma
determinista, en vez del NULL histórico. Los consumidores admiten ese UUID.

La fusión de libros usa la misma identidad, conserva el tratamiento literal
de ISBN inválidos y la guarda que impide eliminar una edición referenciada.
Las parejas de ediciones anteriores se reconcilian aparte en #1242, conservando
sus referencias. Las migraciones se verifican primero en el replay vacío y dev;
en prod se aplican las funciones/protección y se verifican objetos/permisos,
sin ejecutar una fusión de libros ni borrar ediciones existentes.

## 2026-09-30 — #870: un autor vaciado por curación es intencional, no desconocido

Un colaborador o admin puede dejar `books.author` en `NULL` o vacío para corregir
una atribución. Ese resultado conserva `repr_meta.author.source='manual'`: los
hidratadores fill-only no lo sustituyen. La ausencia de `repr_meta.author` sigue
significando «autor desconocido» y permite rellenarlo desde proveedor; no se hace
backfill retrospectivo porque los vaciados históricos no se pueden distinguir de
los autores nunca conocidos.

## 2026-09-30 — #737: reanudar una sesión exige elección de la persona

Al registrar progreso sobre un pase sustituido no se infiere «continuar» o
«reiniciar» por fecha, página, minutos ni estado. La acción devuelve `askResume`
antes de escribir sesiones, cursor, episodios, notas o publicaciones; la hoja
conserva el borrador y pregunta. Continuar escribe en el pase original. Reiniciar
archiva ese pase, crea uno nuevo y dirige todas esas escrituras al nuevo. Cancelar
la pregunta tampoco reenvía la acción. Las notas del Cuaderno se guardan por su
propio flujo durante la edición; esta garantía se limita a que `addSession` no
escribe antes de la elección.

## 2026-09-30 — #696: una ventana parte la lectura visual, no el bloque curado

Cuando una ventana se intercala dentro de un bloque o subsaga, las obras que
siguen conservan grupo, acento, números y orden derivado; solo pasan a una
segunda sección con la marca «(cont.)». La sección de continuación se crea si
tras la ventana hay una entrada o tándem, por lo que ventanas consecutivas sin
obra entre ellas permanecen en el mismo tramo. Las ramas sueltas se anclan al
último segmento del grupo con `findLast`, ya que el mismo grupo puede reaparecer
después de la división.

## 2026-09-30 — #895: el cliente SSR se construye tras el límite de petición

`createClient()` espera `connection()` antes de leer cookies y de construir el
cliente SSR. El disparador observado no fue la consulta de token ni una llamada
de datos: el callback asíncrono de sesión ya se encola al construir ese cliente,
antes de la primera llamada a auth o a una consulta. Por eso una guarda previa
solo en helpers fue insuficiente: un acierto de caché de auth no protege todos
los constructores. `skipAutoInitialize` no convierte el constructor en inocuo;
el evento asíncrono sigue ocurriendo.

El cliente público y el token conservan su contrato. `cache()` de React sigue
deduplicando solo dentro de cada petición y no se sustituye por `use cache` para
datos sujetos a RLS. La frontera de petición no pretende cuantificar una mejora
de rendimiento ni afirma que todas las rutas hubieran perdido antes su shell
estático.

## 2026-09-30 — Lote de dependencias: Node soportado por contrato, no por runtime global

El manifiesto admite `^22.22.2 || ^24.15.0 || >=26.0.0`, el rango exigido por
la versión vigente de jsdom. `.nvmrc` (22.23.1) y CI (línea 22) quedan dentro;
Node 23 queda deliberadamente fuera. La comprobación con Node 24.19.0 acredita
el candidato en esta máquina, sin cambiar el runtime global ni las dependencias
nativas de Capacitor.

## 2026-10-01 — #754: la promesa de notas nace antes de `after()`

Cada uno de los tres padres de la ficha inicia la consulta de notas después de
`notFound()` y antes de `after()`, con su propio cliente de servidor y el
`user.id` de la petición. La misma promesa se propaga por `Tabs` hasta
`NotesSection`, que no crea otro cliente ni introduce caché. El `catch`
temprano observa un rechazo sin sustituir la promesa, para que el renderer
conserve el error original.

La decisión evita que una lectura dependiente de petición se inicie cuando la
respuesta ya se ha cerrado. No atribuye una mejora al lector estable ni una fuga
de ALS: esas hipótesis no se probaron.

## 2026-10-01 — #1250: el POST del dueño inicia la importación; cron recupera

El POST autenticado comprueba que quien inicia una importación es su propietario
y que el origen permitido corresponde a la aplicación; inicia entonces el
trabajo antes de devolver la respuesta. La invalidación ya no depende de un
`after()` de render. El worker comunica el resultado de cada lote, de modo que
la petición y la interfaz conservan el estado del trabajo sin esperar a que
termine toda la importación.

`private.dispatch_archive_imports` y su cron siguen siendo la recuperación para
trabajos que queden pendientes. Esa ruta usa la configuración existente de
Vault y el secreto de cron; no se añade migración, columna ni grant para este
cambio. La recuperación no sustituye la autorización del POST ni la comprobación
de origen.

## 2026-10-01 — #1216: el panel consume una sola vez el foco de la reseña

`EpisodePanel` mantiene el foco de la reseña seleccionada y coordina el blur
normal y el cambio de `(min-width: 1024px)`. Ambos consumen esa referencia antes
de comparar y guardar el borrador; si llegan antes del mismo commit de React,
el segundo ya no puede provocar otra escritura. Los cuadros inline y de
escritorio solo informan de foco y blur al panel. La marca de spoiler conserva
su guardado explícito.

El listener registrado una vez usa `useEffectEvent` para leer selección y
borrador actuales. Se retira al desmontar sin guardar desde su cleanup. El
contrato sigue guardando al salir del cuadro; no guarda en cada pulsación ni
introduce un guardado genérico al desmontar cualquier panel.

## 2026-09-10 — Las bellotas se gastan en apariencia, no en poder

**Qué se decide.** Las bellotas, la moneda que se gana usando Biblioshare, no tocan el
poder de combate. R5 las lanza con un único sumidero: cuatro fondos alternativos para la
escena del campamento, de compra directa y desbloqueo permanente. No hay equipo comprable
con bellotas.

**Contra qué contrato va.** La Parte I de
`docs/design/2026-09-06-mascota-rpg-evolucion-por-fases.md` decía en §12: «Las bellotas
nacen en R5 junto con la tienda (adquisición directa de equipo); los cosméticos se suman
como segundo sumidero en R10». Se le presentó al usuario que esto contradice la hoja de
ruta, que R10 era el sitio pactado para la cosmética y que obliga a generar arte antes de
tener moneda que gastar. Lo eligió con eso escrito delante. §12 y §15 de la Parte I quedan
corregidas con una nota que remite a esta entrada; la Parte II reescribe R5 con lo
entregado.

**Consecuencias que se asumen, no se esconden:**

- **R5 necesita arte para existir.** El sumidero original (equipo) no lo necesitaba: el
  equipo ya estaba dibujado por R4b. Sin las cuatro escenas de campamento, la moneda no
  tiene dónde gastarse y R5 incumple su propia regla de que ninguna moneda existe sin
  sumidero.
- **R10 se queda sin su primer sumidero** y pasa a ser gacha y catálogo grande sobre una
  cosmética que R5 ya habrá estrenado, no sobre equipo.
- **La adquisición directa de equipo queda sin hito asignado.** No se pierde: o vuelve en
  R9/R10, o se descarta explícitamente. Mientras no se decida, es una pregunta abierta, no
  un olvido.

**Dos reglas del repaso, para que no se pierdan:**

- **Época:** solo cuentan hechos (días vividos, misiones, logros) con fecha igual o
  posterior a `ACORN_EPOCH` (2026-09-11, constante en código). Sin esta regla, la primera
  recogida de una cuenta veterana barrería el historial entero y compraría el catálogo de
  una tacada, incumpliendo el criterio de salida de R5 en el minuto uno.
- **Bienvenida fija:** 50 bellotas, una sola vez (`source_key = 'welcome'`), la mitad del
  primer fondo, para que quien ya usaba la app no entre a la tienda con el bolsillo a
  cero sin regalar el catálogo entero.

Spec: `docs/superpowers/specs/2026-09-10-mascota-r5-bellotas-design.md` (§3.1, §9).
Evidencia de lo implementado: `docs/testing/2026-09-10-r5-verificacion.md`. La migración
`supabase/migrations/20260911_pet_acorns.sql` está verificada solo en dev; no se ha
aplicado en producción.

## 2026-10-01 — R5: corte sin pagos anteriores y versión de migración conciliada

El primer día premiado se fija en 2026-10-02 (Europe/Madrid), el día completo
posterior al lanzamiento previsto el 1 de octubre. Un corte el mismo día pagaría
hechos de sus horas anteriores; conservar el 11 de septiembre pagaría veinte días
de historial. La bienvenida única de 50 queda disponible desde el lanzamiento.
Antes de publicar por primera vez se comprueba que el corte siga siendo futuro;
en las siguientes versiones se conserva para no perder pendientes legítimos.

La migración pasa de su nombre de candidato `20260911_pet_acorns.sql` a la versión
real aplicada en dev `20260910101116_pet_acorns.sql`, sin cambiar su SQL. Se comparan
objetos y permisos antes de decidir; no se reaplica DDL por diferencias del ledger.
El bootstrap incorpora el fichero una sola vez y su prueba SQL entra en el gate DB.
Los tipos R5 se extraen del esquema combinado local, conservando contratos manuales
de nulabilidad y tipos ajenos; la RPC de fondo acepta/devuelve null para el gratuito.

## 2026-10-01 — R5: promoción aditiva antes del código

Con los ocho checks del candidato #1266 en SUCCESS, incluidos 270 pasos de
bootstrap vacío y el gate SQL, se aplica R5 a producción antes de integrar la
aplicación. El ledger registra `20261001084337 / pet_acorns`; dev conserva su
versión `20260910101116`. Los cinco cuerpos/configuraciones, RLS, ACL y grants
coinciden: esa equivalencia de objetos manda sobre la diferencia de timestamps.
No se siembran pruebas ni se reescribe actividad existente en producción.
La fecha de Madrid verificada antes de aplicar fue 2026-10-01; el corte fijo
2026-10-02 sigue siendo futuro y se conserva tras este primer lanzamiento.

## 2026-10-01 — referencias de libro en eventos de club (#875)

La fusión cubre los dos contratos actuales del JSON de evento: item de
lanzamiento y relaciones item/book de fecha destacada. `spawned_from_item_*`
sigue siendo el origen de tierlist y no sustituye una lista de relaciones.
Config conserva su contrato opaco/tolerante: se actualizan solo rutas conocidas
y se preservan campos ajenos, orden, otros medios y estructuras malformadas.
No se añade un CHECK global que invalidaría formas históricas admitidas por el
parser. La integridad ante borrado ordinario sigue en #546; Storage, en #880.

Cada referencia válida de evento cuenta como rastro de persona en el reconciliador,
incluidas las repetidas, igual que cada referencia tipada existente. Se reutiliza
`parseEventConfig` y la paginación por id total; una página fallida aborta el
recuento para no elegir ganador con evidencia parcial. La migración conserva
íntegros los abortos previos y la deduplicación canónica de ISBN de #906.

Dev `20261001102008` y prod `20261001102919 / merge_book_club_event_refs` conservan
timestamps distintos del fichero `20261001102000`; el cuerpo y ACL equivalentes
mandan sobre el ledger. La promoción redefine una función compatible y no ejecuta
fusiones. El plan/backup revisable para las fusiones concretas sigue en #912.

## 2026-10-01 — arranque automático actual e incidente aislado (#1073)

Se conserva `npm run dev` y el límite de 120 s del `webServer` de Playwright.
Tres arranques con caché previa y tres sin `.next`, puerto libre y sin
reutilización, escuchan y sirven el login completo en menos de nueve segundos.
No hay evidencia actual que justifique elevar el timeout ni hacer obligatorio
arrancar el servidor a mano para specs cortos. Esto no establece la causa del
incidente único del 4 de septiembre ni garantiza otros entornos.

La ejecución de los cinco tests originales conserva sus cuatro FAIL: no se
cuentan como verdes porque el arranque haya pasado. Las discrepancias de
redirección, escala, eclosión y prerender de ajustes se rastrean en #1271–#1274.
La verificación acotada y sus hashes están en
`docs/testing/2026-10-01-playwright-startup-1073.md`.

## 2026-10-01 — control del origen y las precondiciones de #1073

Se repite la serie final con `localhost`, el valor del proyecto, porque el
primer control con `127.0.0.1` registró bloqueo de HMR por `allowedDevOrigins`.
La disponibilidad sigue en PASS: seis arranques con escucha en 1,71–1,94 s
y login en 3,16–8,55 s. No se amplía la allowlist de producto por una
elección del diagnóstico ni se afirma que HMR explique todos los síntomas.

El control de los cinco specs con localhost y onboarding completo pasa
cuatro y falla solo la redirección de #1271. #1272/#1273 se rectifican como
observaciones no reproducidas bajo precondiciones válidas. La ausencia de
compañera en el control intermedio se acota a `onboarded_at` faltante en la
cuenta temporal; el reinicio del worker borraba después la mascota antes del
test de ajustes. El flujo de Ajustes pasa, pero mantiene el error de
prerender #1274. Se conserva el FAIL original y no se modifica producto
para compensar una preparación incorrecta.

## 2026-10-01 — frontera de carga propia de Ajustes (#1274)

Las lecturas de sesión, perfil, importaciones y mascota siguen en la página,
con el cliente de petición y su RLS. `ajustes/loading.tsx` las deja detrás de
la frontera Suspense que Next coloca bajo el layout de esa ruta. El fallback
usa únicamente los skeletons y dimensiones compartidos; no consulta ni
serializa datos de cuenta. No se añade caché compartida.

Se retiran los dos `instant = false` de página y layout: conservar el del
layout eximiría a la ruta de la validación de shell estático. Los avisos de
navegación instantánea de Next 16.3.8 se comprueban en dev; un build correcto
no demuestra por sí solo su ausencia. Seis recorridos en dev no registran el
error de Ajustes y los mismos seis pasan contra el build de producción local.
Identidad, login anónimo, traducciones y toggle de compañera se conservan.
Los mensajes de stream cerrado de #1263 y la redirección de #1271 siguen
acotados aparte. Evidencia: `docs/testing/2026-10-01-ajustes-suspense-1274.md`.

## 2026-10-01 — retorno administrativo después de login (#1271)

El guard del layout añadió protección compartida, pero su redirect a
`loginHref('/admin')` ocultó el destino específico que seguía declarando la
página de mascota. Se conserva ese guard y se adelanta únicamente el redirect
del anónimo al proxy, que conoce `pathname + search`. El límite es `/admin`
o `/admin/…`; no cubre prefijos parecidos. Se reutiliza el helper que propaga
cookies y cabeceras del SDK, y el login sigue validando el destino con
`safeNext`. La autorización de rol y las RPC no se trasladan al proxy.

Los filtros se comparan por sus valores: Next puede normalizar `%20` a `+`
sin perder el texto. El E2E del visor comprueba ahora el regreso efectivo tras
login y no abre la galería mediante una segunda navegación manual. Los
unitarios y controles de navegador cubren límites del prefijo, identidad,
cookies y rechazo del usuario sin rol admin. Evidencia:
`docs/testing/2026-10-01-admin-login-return-1271.md`.

## 2026-10-01 — tamaños y prioridad explícita del hero (#1208)

El loader reconoce únicamente el origen TMDB w1280 de los backdrops y elige
w300/w780/w1280, conservando el techo del origen. Pósters w342 mantienen su
familia, y logos/perfiles/fotogramas no se reinterpretan.

Se sustituye `priority` por carga eager y una sola `fetchPriority="high"`:
backdrop cuando existe, portada frontal en el fallback. Es la elección de
candidato probable del hero, no una medición de LCP para cada obra/pantalla.
El fondo difuminado comparte `sizes` con la portada, incluidos los breakpoints
640/1024; prioriza reutilizar su recurso sobre descargar una versión mayor
de un fondo deliberadamente borroso. La descarga del original en el diálogo
cerrado de `ImageZoom` se conserva como deuda independiente #1278.

## 2026-10-01 — original de ImageZoom bajo demanda (#1278)

Un `<dialog>` cerrado oculta su contenido, pero no reserva la descarga de un
`img` que ya tiene `src`. El visor monta el original al pulsar su disparador,
manteniendo el diálogo nativo y sus reglas de foco, Escape y cierre por clic.
Se conserva la imagen después de cerrar para reutilizar el recurso al reabrir.
El estado recuerda la URL abierta: si cambia `src`, la nueva URL no se monta
de antemano. No se cambia la carga de las miniaturas ni se usa lazy como sustituto
de este contrato. La portada de club ya usa su URL completa visible, por lo que
allí no se promete ahorro adicional de bytes. Evidencia de los cuatro
consumidores: `docs/testing/2026-10-01-image-zoom-loading-1278.md`.

## 2026-10-01 — errores y reautenticación del entrenamiento (#1171)

El panel traduce las familias de error y ofrece su recuperación concreta:
reintento con la misma intención para conexión/otros fallos, login para sesión
caducada y nuevo entrenamiento sólo por elección explícita cuando el inicio
no es compatible. `UNSUPPORTED_BATTLE` comparte la familia de incompatibilidad.
Resolver/repetir, aventuras y LOCAL_RECOVERY conservan sus estados e inputs;
no se reemplaza automáticamente una partida ni se borra su historial.

La frontera de transporte normaliza únicamente el rechazo de la llamada remota
a NETWORK, sin reinterpretar códigos devueltos ni errores del motor local.
El enlace de reautenticación usa navegación de documento. Activity conserva
useState durante una navegación cliente e impedía salir del error incluso
después de un login correcto; se reprodujo en ambos tamaños de pantalla. La
nueva instancia restaura el checkpoint y evita limpiar el aviso antes de
autenticarse. No se introduce reset general durante render ni al cambiar de vista.

Un checkpoint abierto se recupera en pausa y se continúa antes de resolver.
La representación del último tick del combate puede necesitar ese paso aunque
la animación ya terminase antes de salir; es deuda independiente #1281, con
motores congelados intactos. Evidencia: 70 unitarios y doce recorridos de
Chromium contra build/start local, incluidos resolución, intent e inputs tras
login: `docs/testing/2026-10-01-training-error-actions-1171.md`.

## 2026-10-01 — lecturas previas obligatorias al guardar pases (#1110)

Un error al leer fechas o la reseña anterior no significa que esos datos
estén ausentes. `savePassFields` y `updatePass` devuelven el error existente
`generic` antes de escribir, notificar menciones o revalidar. Los formularios
ya interpretan ese estado manteniendo la edición abierta. La reseña se sigue
leyendo antes de guardar: moverla después invalidaría el diff de menciones.

Una consulta correcta sin fila conserva su comportamiento anterior. El
diagnóstico inicialmente registrado como sospecha se confirma con dos casos
controlados que fallaban antes de los guards; no se atribuyen daños observados
en producción. Evidencia: `docs/testing/2026-10-01-pass-prerequisite-reads-1110.md`.

## 2026-10-01 — estado final explícito del checkpoint local (#1281)

Los cuatro motores conservados dejan el tick T al terminar, antes de su
incremento normal. Guardar sólo ese tick no distingue un final ya jugado
de la vista abierta anterior a procesar T. El adaptador local escribe
`ended` junto al tick y los inputs. Reproduce inclusivamente la frontera
únicamente si la marca es true y exige alcanzar un final real; una marca
mal tipada o incoherente activa LOCAL_RECOVERY.

Los checkpoints abiertos e interludios conservan la pausa. El formato
anterior, sin marca, sigue aceptado y pausado: no se adivina su final ni se
reanuda automáticamente una partida abierta. Su tratamiento explícito
queda registrado en #1284, con una regresión que demuestra que todavía
puede completarse con los mismos inputs. No hay migración de Supabase ni
cambios en motores/manifiestos. La resolución del checkpoint nuevo conserva
intent, seed y decisiones, y el navegador comprueba digest/resultado contra
la repetición determinista real. Evidencia:
`docs/testing/2026-10-01-terminal-checkpoint-1281.md`.

## 2026-10-01 — recursos seleccionados y caché en el E2E del hero (#1287)

La intercepción de Playwright desactiva la caché HTTP. Contar exactamente una
petición de una URL sintética mezclaba el contrato de selección de imágenes
con un comportamiento de transporte que la prueba había alterado. Se compara
el conjunto exacto de URLs solicitadas con los recursos visibles, manteniendo
la lista completa de solicitudes en el adjunto para el diagnóstico.

En película/serie, portada y backdrop deben corresponder a sus fixtures
independientes y ser distintos; sólo se normaliza el bucket TMDB para comparar
su identidad. En libros, ambas imágenes comparten URL y `sizes`. Las reglas
de prioridad, bucket, carga efectiva y dimensiones se conservan. No se añade
un retry ni se cambia el producto. Este E2E no demuestra caché, ahorro de bytes
o LCP del CDN real. Evidencia:
`docs/testing/2026-10-01-hero-resource-contract-1287.md`.

## 2026-10-01 — contrato común verdadero para resultados históricos (#1116)

R2.2 y R3.1 firmaron resultados sin `fight`; R4.1 incorporó ese campo al
introducir cadenas. El enrutador exporta `ReplayBattleResult` con `fight`
opcional y un `ReplayResult` explícito, compartidos por `TrainingBattle` y
el input de resolución de aventuras. Cada adaptador devuelve directamente
el resultado de su motor, sin forzar el retorno al tipo actual.

No se añade un valor por defecto ni se proyecta o limpia el registro: eso
cambiaría los datos firmados y la semántica de los payloads históricos.
Los casts que especializan inputs/snapshots al entrar en un motor retenido
permanecen en esa frontera; no prometen campos ausentes en la salida.
Los tipos actuales y todos los ficheros/manifiestos congelados se conservan.
No hay cambio de esquema, caché ni flujo de interfaz. Los fixtures r2.2,
r3.1 y r4.2 conservan resultados/eventos/digests exactos; 46 unitarios y el
typecheck verifican las fronteras de entrenamiento y aventuras. Evidencia:
`docs/testing/2026-10-01-historical-replay-result-types-1116.md`.

## 2026-10-01 — recuperación explícita del checkpoint anterior (#1284)

La ausencia de `ended` en un log válido no indica corrupción ni permite
distinguir automáticamente la vista abierta del tick T de un final ya jugado.
Se conserva la pausa y se explica la recuperación con un aviso; la acción
existente «Continuar» retoma o completa el mismo combate. No se añade otro
botón ni se crea una intención nueva para suplir la información ausente.

Mientras no se continúa, guardar/salir/volver conserva el formato anterior
y el aviso. Continuar normaliza de inmediato el checkpoint; el interludio
conserva su acción propia. Una reproducción antigua que ya demuestra un
final mantiene la resolución existente, y los formatos modernos y corruptos
conservan sus caminos. No hay migración de base de datos ni cambio en los
motores o manifiestos históricos. Evidencia y alcance de la verificación:
`docs/testing/2026-10-01-legacy-checkpoint-recovery-1284.md`.

## 2026-10-02 — Dirección de producto: Experiencias reúne En vivo y Escapadas (#1293)

El propietario elige desarrollar el diseño de una nueva sección que reúna conciertos,
espectáculos, visitas culturales y escapadas. Su foco es compartir **qué se vivió y
con quién**, mediante imágenes, carteles, lugares y personas. Los textos son un
complemento, no un requisito para expresar la experiencia.

Una salida concreta puede funcionar por sí sola o formar parte de una escapada con
varios momentos; los acompañantes pueden variar entre momentos. Se explora una
historia compartida con aportaciones y favoritos individuales.

«Experiencias» es el nombre de trabajo. La elección acepta la dirección de producto,
no un alcance técnico cerrado: captura, permisos, persistencia, búsqueda externa y
desglose en hitos siguen en diseño. No se modifica el estado actual de la app ni se
crea una excepción a la regla de `passes`.

Propuesta revisable en `docs/superpowers/specs/2026-10-02-experiencias-producto.md`;
seguimiento operativo en #1293 (`area:social`, `tipo:feature`, `P3`).

## 2026-10-02 — Dominio de Experiencias y 404 antes del streaming (#1293)

Diseño y plan aprobados: `experiences` es una excepción limitada al hub general
de estado usuario↔obra. Tiene organizador, miembros, momentos y permisos propios;
`passes` sigue gobernando libros, películas y series. Ampliar una salida conserva
el ID de raíz y primer momento. No se representa como una obra ficticia del catálogo.

Los lectores de sesión no se cachean. Hub y captura mantienen shell/Suspense;
detalle y edición permiten bloquear mediante `instant=false` de Next 16.3.8.
Una prueba de producción demostró que ni esa opción ni un rewrite con status 404
evitan el 200 cuando ya empezó el streaming. El proxy de sesión hace un preflight
RLS solo para esos GET/HEAD y responde HTML fijo 404/no-store si no hay acceso.
Se conservan cookies renovadas y autorización independiente en página/RPC.
El coste es una lectura indexada adicional al abrir detalle y un error con UI
Paper mínima. No se altera el streaming de las otras rutas.

## 2026-10-02 — Publicación y evidencia de Experiencias (#1293)

La audiencia profile es una elección explícita del creador para su recuerdo y
su atribución en su perfil/feed. Los acompañantes consienten identidad por separado;
aceptar y asistir no publican identidad ni fotos. Vividas exige presencia propia,
aunque el organizador haya marcado la raíz vivida.

Una raíz tiene como máximo un post activo; publicar dos veces devuelve el mismo ID.
Quitar la publicación conserva el recuerdo. Privatizar o retirar la raíz oculta
post, comentarios, reacciones y avisos con el gate actual de acceso. Una restauración
no revierte retiradas independientes; un post borrado por moderación no se recrea.

Denuncias e historial retienen solo fotos ready y se leen por vías administrativas,
incluidos snapshots ocultos a quien denuncia. Borrar sin denuncia/moderación no
genera evidencia permanente. Se captura antes de las cascadas y los borrados de
Storage quedan en cola duradera, con comprobación de filas vivas/evidencia.
El marcador privado de operación confiable se reutiliza dentro de RPC de publicación
y borrado tras validar creador/bloquear raíz: impide INSERT directo y permite
eliminar descendientes retirados independientemente. El cliente no puede leerlo
ni escribirlo; una operación ordinaria no captura historial administrativo de hijos.

Código y SQL probados en local/dev; producir el release es una operación separada
con las siete migraciones ordenadas y verificación de objetos reales. Estado en #1293.

## 2026-10-02 — Retirada propia después de perder acceso (#1293, revisión final)

Retirar identidad o salir no son aportaciones al grupo: usan autenticación propia
y lock de raíz, independientemente de privacidad/bloqueo/moderación. Conceder
consentimiento mantiene el gate de contribución. El hub ofrece una proyección mínima
de título/fecha de participaciones propias aceptadas sin acceso; no muestra personas,
momentos ni galería. Un bloqueo creador↔acompañante suspende también atribución pública
en ambos sentidos, incluidos perfil, asistencia y favoritos.

La gestión ID/fecha de fotos no permitía reconocer aportaciones subidas el mismo día.
Se sustituye por una vista previa exclusiva del autor, en lista y confirmación, con
RPC y endpoint separados del acceso al grupo. Solo ready propias de raíces no retiradas
por moderación; sesión, no-store y 404 uniforme. La URL ordinaria sigue revocada al salir.
El autor recupera sus propias imágenes para retirarlas, nunca contenido de otras personas.

El filtro de acompañantes obtiene su lista completa con RLS del invocador, independiente
de los resultados/filtros activos. Denunciar dentro de SECURITY DEFINER exige comprobar
visibilidad actual antes de INSERT, para impedir denuncias y retención de evidencia sin acceso.
La revisión añade una octava migración canónica; el orden final de release vive en
`docs/testing/2026-10-02-experiencias.md` y #1293, con producción todavía pendiente.

## 2026-10-02 — identificadores limitados al endpoint de OpenLibrary (#1292)

Un hostname fijo no impide que una ruta, query o fragmento cambie el endpoint.
`normalizeWorkKey` admite únicamente `OL[0-9]+W`, normalizando la clave sin prefijo,
`works/`, `/works/` y la histórica `/OL…W`. Las funciones de obra y ediciones
rechazan el resto antes de `fetch` y conservan sus salidas vacías. El segmento
normalizado se codifica con `encodeURIComponent` al construir la URL.

`resolveWorkKey` y `lookupIsbn` normalizan y comprueban el checksum del ISBN-10/13
antes de pedirlo. También validan la work key devuelta por el proveedor antes
de devolverla o solicitar el detalle de obra. Se conservan el fallback de
edición, cachés, timeouts y límites de paginación existentes. Se mantiene la
política por defecto de redirecciones de `fetch`: OpenLibrary usa el recorrido
ISBN→edición legítimamente; bloquearlo rompería ese lookup.

La verificación local acota los identificadores que construyen el endpoint;
no demuestra protección frente a redirects de un proveedor comprometido.
No cambia esquema, interfaz ni política de caché. CI/CodeQL y entrega remota
quedan pendientes; #1292 sigue abierta hasta esos gates. Evidencia:
`docs/testing/2026-10-02-openlibrary-endpoint-boundaries-1292.md`.

Verificación posterior del mismo día: el head `2195e70` de PR #1294 pasa
3950 unitarios, 67 casos de navegador y CodeQL sin resultados. El informe
anterior conserva los detalles y distingue el ref reparado de main antes
del merge; el cierre operativo exige los checks de entrega y la integración.

## 2026-10-02 — saltos de línea en los filtros de tipo (#1295)

`TypePills` comparte el control de Buscar y alta manual. Su fila permite
`flex-wrap` cuando los tres enlaces no caben, manteniendo textos, dimensiones
y destinos. Reducir letra o recortar el control cambiaría su presentación
para resolver un problema de distribución; el salto de línea conserva cada
enlace y admite una segunda fila en móvil.

La comprobación espera a las fuentes y mide los enlaces dentro de su
contenedor, además del documento/body frente al viewport. El baseline
confirmó 9,17 px de exceso del contenedor en Buscar a 320 px; el documento
seguía en 320 px, así que no explica por sí solo los 325 px del FAIL de #1237.
Un intento redirigido desde alta manual tampoco acredita ese formulario:
la QA final usa un collaborator y exige su ruta y campos reales.

Ocho casos de QA y cuatro regresiones durables pasan contra build/start
local a 320/1280 px. El spec comprueba geometría, selección y teclado,
sin depender de nombres de clases CSS, y entra en la configuración CI
existente. Los checks obligatorios de la PR siguen siendo el gate antes
del merge. Evidencia y fallos de preparación conservados:
`docs/testing/2026-10-02-search-type-pills-1295.md`.

## 2026-10-02 — sólo las altas nuevas de Google Books consumen su cuota (#1237)

El fallback de Google Books procede de un ISBN escrito o escaneado que Open
Library no conoce; CSV y bulk no llegan a esa RPC. Se fija una operación
independiente de 60 altas por cuenta y ventana de una hora, conservando la
cuota genérica de 6000/h para las importaciones y los otros tipos de catálogo.
El límite responde a esa ruta manual, no al número de la reproducción de abuso.

Se cobra después de la inserción ganadora del índice único, mediante un AFTER
INSERT limitado a shells con volumen Google y sin work key. Un BEFORE en ese
camino cobraría también intentos idempotentes. Reutilizar un libro existente,
incluso desde otra cuenta o con ambas claves, no consume cuota de creación.
El BEFORE genérico de los demás libros conserva su comportamiento anterior;
no se amplía esta reparación a sus intentos idempotentes.

La admisión está en SQL para cubrir llamadas directas y carreras. PT429 revierte
la shell y sus efectos; la acción lo convierte en un estado esperado que se
comunica sin falso éxito. La cuota de peticiones de 60/min sigue siendo otra
frontera. No se presenta la cuota ni el filtro ASCII de #924 como verificación
de existencia o gramática oficial de Google Books. Evidencia y límites:
`docs/testing/2026-10-02-google-books-creation-quota-1237.md`.

## 2026-10-02 — hidratación de Google Books por identidad persistida (#1290)

Una ficha nacida del fallback ISBN de Google Books no tiene work key ni
metadatos fiables del navegador. Las acciones y la ficha vuelven a leer su
fila por UUID y el hidratador consulta el volumen persistido por ID desde el
servidor. Se mantiene la precedencia de OpenLibrary y la protección de
curación de la RPC existente; la nueva rama no propone ISBN, QID, work key,
año ni géneros. Un proveedor fallido o sin título útil no estampa un éxito.

El rescate del fallo histórico sólo omite el cooldown para una shell
completamente vacía, sin identidad OL/QID ni representación previa, con
`repr_meta` nulo u objeto vacío. Una fila poblada o curada conserva el gate.
El watcher compara con el sello inicial y refresca una sola vez al observar
otro: un sello histórico no demuestra que haya terminado el reintento.

Siete regresiones de hidratación pasan contra build/start local con Actions,
Auth, RPC y DB reales y proveedor de prueba controlado. El spec espera las
dos transacciones reales antes de fijar el estado estable y verificar que la
recarga no repite GET/RPC. No acredita disponibilidad real de Google ni una
reparación masiva de filas de producción. El fallo auxiliar de red de #1301
se conserva separado de los veinte casos permanentes PASS de la tanda.
Evidencia: `docs/testing/2026-10-02-google-volume-hydration-1290.md`.

## 2026-10-02 — rescate del enum de menciones en el bootstrap (#1299)

El código de notificaciones ya consume `mentioned` y los objetos reales de
dev/prod ya lo contienen. El fallo está en la reconstrucción local: se añade
una migración idempotente al manifiesto después de crear su vecino
`club_event_created`, en una transacción que termina antes de los consumidores
del valor. Se regenera el baseline desde esas fuentes; no se aplica DDL remoto.

El generador contrasta todos los valores de `NotificationType` con el DDL del
plan, y el verificador prueba inserción/lectura con rollback, no una reparación
durante el test. Replay vacío, 18 contratos SQL, cuatro familias concurrentes,
idempotencia y tipos locales pasan. La ruta local nueva conserva el backup de
la campaña anterior. Evidencia:
`docs/testing/2026-10-02-notification-type-bootstrap-1299.md`.

## 2026-10-02 — reemplazar una partida valida primero el candidato (#964)

El reemplazo pertenece a `PlayStore.start(event, { replaceActive: true })`,
no a una secuencia de descarte y arranque en cada consumidor. El replay se
ejecuta antes de mutar el snapshot, la revisión, el timer o la persistencia.
Un rechazo devuelve `false` y conserva también el plazo de la ráfaga pendiente;
una excepción de programación sigue propagándose. Al aceptar hay un solo
cambio de revisión y una notificación, sin un estado vacío intermedio.

Los cinco puntos de entrada recuerdan la mesa, cuando corresponde, y navegan
después de la aceptación. La llamada sin opción conserva su contrato estricto
y el CAS de IndexedDB conserva su arbitraje entre pestañas. La aceptación
sincrónica no garantiza que la escritura asíncrona ya haya terminado.
Evidencia: `docs/testing/2026-10-02-atomic-game-start-964.md`.

## 2026-10-02 — configurar el reloj conserva milisegundos y explica el rechazo (#995)

`chess-setup.tsx` presenta segundos de 10 a 7200, con hasta tres decimales,
porque convertir una precarga a minutos redondeados cambia el tiempo con el
que se juega. La conversión produce milisegundos enteros; los presets y los
pasos de ±60 segundos conservan la fracción. Una entrada incompleta, fuera
de rango o más precisa que un milisegundo explica el problema y bloquea Empezar.
El motor y la persistencia mantienen su contrato.

El feedback de duplicado o mesa llena vive en el `SeatPicker` que comparten
los acompañantes: aviso de estado accesible, vínculo con el input y botón
Añadir visible. El duplicado conserva lo escrito; retirar un asiento permite
volver a añadir. Evidencia: `docs/testing/2026-10-02-clock-setup-995.md`.

## 2026-10-02 — el contraste del asiento incluye su texto pequeño (#999)

`SeatToken` ya es la ficha común. Sus iniciales de 12/14 px necesitan 4,5:1
contra su fondo, además del suelo existente de 3:1 contra el fieltro. Se mide
la tinta real de `text-surface` en claro, oscuro explícito y oscuro del sistema.

Sólo cambia `--play-seat-5` claro, de `#9d6f1c` a `#996d19`: pasa de 4,372747:1
a 4,534193:1. El asiento 1 ya cumple con 4,508397:1; no se modifica por redondear
su resultado. Los bloques oscuros y los criterios de separación de la paleta
se conservan. La evidencia de DOM, el fallo global inicial y la recuperación
acotada del helper constan en `docs/testing/2026-10-02-seat-text-contrast-999.md`.

## 2026-10-02 — los créditos de autor convergen sólo al completar todos sus órdenes (#633)

Para libros, `ensureItemEnriched` exige al menos un crédito de autor y
`billing_order` no nulo en todos los autores presentes antes de omitir al
proveedor. Un único orden completo ocultaría una escritura parcial fallida.
La siembra desde personas sigue dejando `NULL`; cine y series conservan el
guard anterior de `hasBilledCast`.

El upsert ignora duplicados y devuelve los IDs insertados. Después se completa
sólo el orden de cada autor confirmado, con identidad de obra/persona/rol y
`billing_order IS NULL` en el propio UPDATE. Así se conserva la curación,
incluida la que llegue después de leer el guard. `wroteCredits` depende de IDs
devueltos por escrituras reales, para invalidar también al completar órdenes.

Un autor que el proveedor no confirma conserva `NULL` y el libro sigue siendo
reintentable; no se inventa un orden para silenciar la siguiente apertura.
No hay migración ni reparación masiva. La verificación nativa usa lector
anónimo y escritor de sistema; su alcance y el fallo previo conservado están
en `docs/testing/2026-10-02-book-credit-convergence-633.md`.

## 2026-10-02 — Speed Insights se excluye por origen loopback (#1306)

El layout conserva el SDK original en dominios de Vercel, personalizados y
otros hosts no locales. Un wrapper cliente omite su montaje en `localhost`,
subdominios `.localhost`, IPv4 `127/8` y `::1`. `useSyncExternalStore` conserva
un snapshot inicial `false` para servidor/hidratación y decide después según
el hostname del documento, sin introducir lectura de cookies o headers.

No se depende de `VERCEL=1`, cuya exposición de variables de sistema no está
confirmada en este proyecto. No se cambian props, configuración dinámica,
seguimiento de rutas ni filtrado de eventos del SDK. Las direcciones LAN
mantienen el comportamiento anterior. El SDK real pasa 19 pruebas y un
setup hidratado bajo `next start` no solicita el recurso local inexistente.
El audit global de navegación conserva su FAIL separado (#1301); esta
verificación no acredita recepción de métricas de un despliegue. Evidencia:
`docs/testing/2026-10-02-local-speed-insights-1306.md`.

## 2026-10-02 — la vibración de Play vive en la utilidad común de UI (#996)

`buzz` pasa a `lib/play/ui/buzz.ts` porque Reloj y Turnos no deben
depender de los helpers internos del escenario Aleatorio. La función conserva
exactamente su cuerpo: comprueba `navigator.vibrate` y solicita 30 ms.
`stage-helpers.ts` reexporta la misma función para mantener los consumidores
de Aleatorio; los otros tres consumidores sólo cambian sus imports.

No se introduce un plugin de Capacitor ni un contrato nuevo de vibración.
La equivalencia literal, los imports, tipos y nueve unitarios existentes
verifican la extracción; no acreditan vibración física. Evidencia:
`docs/testing/2026-10-02-shared-play-buzz-996.md`.

## 2026-10-03 — Experiencias se compone como un álbum social

La dirección aprobada tras revisar el recorrido de Experiencias es un álbum
centrado en lo vivido y sus personas. La captura elige actividad, nombre y estado
en una vista breve; lugar y fechas se despliegan cuando hacen falta. Una portada
sin fotografía utiliza arte vectorial propio de su categoría, sin simular fotos
ni datos de una experiencia. Se conservan los tokens Paper y los términos del
glosario. Entrar desde una actividad abre una captura nueva con esa categoría;
atrás y adelante del navegador conservan el borrador de la visita correspondiente.

El detalle reúne portada, acompañantes, fotos y recorrido. Añadir, editar y
reordenar momentos sucede desde el propio recuerdo mediante hojas contextuales;
la ruta de edición queda como alternativa para la configuración general. Las
invitaciones tienen prioridad sobre los filtros del archivo. Los controles de
retirada y fotos sin acceso continúan disponibles en su sección de gestión.

La composición no cambia los contratos de datos: aceptar una invitación,
confirmar presencia, mostrar identidad y compartir una foto siguen siendo cuatro
decisiones explícitas e independientes. La audiencia de perfil no publica por sí
sola en el feed. Las acciones contextuales conservan la revisión vigente y todos
los valores de configuración al cambiar un campo. Las fotos usan los mismos
endpoints autorizados; no se añade caché de datos dependientes de la sesión.

## 2026-10-03 — las áreas de la app tienen entrada propia; el perfil muestra a la persona

La barra principal para quien tiene sesión pasa a **Inicio · Biblioteca ·
Experiencias · Comunidad · Buscar**, con los mismos destinos en móvil y
escritorio. El avatar enlaza directamente al perfil en ambos tamaños. Su dueño
ve Actividad y Experiencias; al visitar otro perfil se añade Biblioteca. El
perfil concentra identidad y contenido compartido, y deja de ser la puerta de
entrada a las herramientas de la app. Este reparto sustituye los puntos 1, 2,
6 y 7 de la decisión de navegación del 2026-08-21: se retira la fila «Lo tuyo»
y el avatar deja de desplegar destinos.

**Más** es un menú global separado del avatar: reúne Partidas, Mascota y
Ajustes. Partidas conserva un acceso secundario para no ocupar una entrada
principal y aparece también sin sesión, porque su juego local ya admite ese
uso. Esto sustituye la consecuencia de acceso anónimo oculto del punto 2 de la
revisión de Play del 2026-08-30 (3); los shortcuts siguen siendo válidos. La
cabecera con enlaces principales empieza en `md` (768 px) y la barra inferior
queda por debajo: cinco destinos y las acciones no caben con claridad a 640 px.
Los enlaces del menú siguen siendo enlaces reales; su cierre contempla también
los cambios de query y las visitas del historial, no solo el `pathname`.

Biblioteca muestra accesos a **Cuaderno**, **Retos y objetivos** y
**Estadísticas**. `/coleccion/rincon` reutiliza los objetivos, retos, memorizar y
sorteo del Rincón anterior, sin cambiar sus datos. Las pestañas privadas antiguas
del perfil propio redirigen a sus nuevas rutas; Estadísticas conserva los
parámetros de periodo, tipo y medida, y el Rincón conserva la vista de archivados.
El mismo alias en un perfil ajeno no abre herramientas privadas. Los retornos
de estas pantallas llevan a Biblioteca.

Comunidad reúne **Clubes** y **Personas** en `/comunidad`. La lista de clubes
se comparte mediante `ClubLists`; la ruta histórica `/clubes` sigue disponible.
Personas reutiliza `PeopleResults` y la búsqueda de perfiles existente, con
formulario GET. Son lecturas de la petición bajo los permisos/RLS vigentes;
la agrupación no añade caché compartida de datos de sesión ni modifica el esquema.

Las invalidaciones acompañan los nuevos destinos: `revalidateProfilePages`
incluye `revalidateLibraryCorner`, una edición correcta de objetivos invalida
feed y Rincón, y `revalidateClubPages` incluye Comunidad. Los layouts cargan los
mensajes de sus islas cliente explícitamente: el provider del Rincón reemplaza
al de Biblioteca y conserva `collection`, `library` y `search`, además de
`challenges`, `notes`, `rincon` y `stats`; Comunidad envía `club`, mientras
Personas compone sus textos en servidor.

Los recorridos principales se han verificado en navegador real contra
build/start local con datos de desarrollo. El estado de producción de
Experiencias sigue pendiente en #1293. La evidencia y el alcance final de los
controles están en `docs/testing/2026-10-03-navegacion-app.md`.

## 2026-10-03 — Reloj publica después de confirmar la persistencia local (#1313)

`useClock` activa `publishAfterPersist` en `useCompanionStore` para corregir
la partida visible que desaparecía al recargar antes de completar su
escritura. El opt-in pertenece sólo a Reloj; Aleatorio, Recursos y Turnos
conservan la publicación optimista. `emit` sigue devolviendo aceptación y
validación síncronas: `true` no acredita que IndexedDB haya guardado nada.

Reloj conserva el snapshot visible anterior mientras guarda y publica el
nuevo después del ACK real de `writeCompanion`, cuyo éxito procede de
`tx.oncomplete`, no de `put` ni de la aceptación. La pantalla expone
`pending`, `saved` o `memory` y bloquea sus controles durante `pending`.
El timestamp se captura al aceptar el evento y se acota al `lastEventAt`
vigente si el reloj del sistema retrocede; el ACK no reinicia ese tiempo.

La cabeza lógica reserva la revisión sincrónicamente, separada del snapshot
publicado. Cada sesión de efectos conserva su cola: eventos y deshacer del
mismo tick componen sobre esa cabeza y un ACK intermedio no la rebobina.
Un conflicto CAS con registro reproducible adopta la rama vigente e
invalida los commits derivados de la perdedora antes de comprobar si sigue
habiendo UI, también tras desmontar o cambiar de identidad. Salir por sí
solo mantiene las escrituras ya aceptadas en su clave original.

Antes de hidratar, las sesiones e instancias nuevas del opt-in esperan las
promesas aceptadas para su `storageKey` en el documento actual. Cada promesa
entra en el registro compartido sincrónicamente antes de devolver aceptación;
la barrera vuelve a comprobar si se aceptaron más durante la espera. Al
resolverse o rechazarse se retira la promesa y, si queda vacía, la clave.
La barrera ordena hidratación frente a escrituras aceptadas; no serializa
escritores independientes ni sustituye su CAS. Otras claves no esperan por
ese registro, aunque IndexedDB conserva su propio orden de transacciones.

La marca de carga pertenece a cada sesión de efectos. Ocultar y recuperar
Activity exige una nueva hidratación aunque conserve identidad y estado de
React: hasta terminarla, `loaded=false`, `persistence=idle` y la pantalla no
ofrece controles. Los callbacks antiguos permanecen rechazados y las
respuestas anteriores no publican en la sesión visible nueva.

Si la escritura no está disponible, o el registro de un conflicto no se
puede reproducir, se publica el candidato en memoria. El aviso delimita los
últimos cambios no guardados y permite seguir jugando aquí; esos cambios se
pierden al salir de la pantalla, recargar o cerrar. Puede existir un estado
durable anterior. Una acción posterior puede persistir el log completo.

El registro de promesas no sobrevive a una recarga ni comunica ventanas.
No se añade nube ni una garantía de conservar cambios si se recarga o cierra
antes del ACK. Se conserva el formato de `companion`, el adaptador de IDB y
el tratamiento de errores de lectura; no hay cambio de esquema ni migración.

El candidato r3 acredita 163 unitarios PASS, incluidos 25 casos durables
del cambio; la revisión independiente acredita 6 diagnósticos originales y
5 comprobaciones de frontera PASS. En el build nuevo de producción, los 12
casos existentes y 6 nuevos de ACK pasaron; el séptimo caso nuevo, fallback,
pasó en recuperación focal tras corregir sólo Pausar -> Pausa en el locator.
Son 19 casos Clock PASS repartidos entre ambas tandas, sin retries. La tanda
conjunta original conserva 19 PASS / 2 FAIL (locator y Recursos #1328), y su
auditoría global conserva FAIL por un POST sin clasificar (#1301). La
recuperación focal Clock tiene auditoría global PASS. CI se exige en la PR.
Los FAIL interpretables de r1/r2 y de QA se conservan.
Evidencia base: `docs/testing/2026-10-02-clock-durable-start-1313.md`.

## 2026-10-03 — Push: reportar aceptación del proveedor con unidades explícitas (#1052)

`sendPushToUser(s)` devuelve un reporte agregado sin ids ni contenido: usuarios únicos por llamada y resultados por dispositivo. `accepted` significa que al menos un proveedor aceptó el mensaje; no acredita recepción, visualización ni lectura en el teléfono. Los errores de otros dispositivos de un usuario parcialmente aceptado permanecen en el recuento de dispositivos. Sin dispositivos, descartes por preferencias/transporte, resultados inválidos/temporales y fallos de consulta quedan distinguidos.

El barrido de mascota sustituye `sent` (intentos) por `{ claimed, unknownKind, pushRequests, deviceResults }`. `claimed`/`unknownKind` son filas; `pushRequests` suma una solicitud por fila válida y no promete unicidad global del usuario; `deviceResults` cuenta cada dispositivo y solicitud. Los claims y la regla de no reintentar permanecen como estaban. La ruta devuelve y loguea únicamente estos recuentos.

La salud sigue aplicándose desde los mismos outcomes (ACK en lote, inválido desactivado, temporal activo con contador incrementado). Un rechazo inesperado de transporte se contiene como temporal; los errores del cliente o de persistencia no deshacen los ACK de otros dispositivos ni la acción original. El límite de errores PostgREST resueltos ignorados por `recordHealth` se registra separado en #1329.

Verificación local: RED real del contador (2 FAIL esperados); 32 pruebas focales y 116 pertinentes PASS, tipos y lint PASS, sin base/proveedores reales. Informe: docs/testing/2026-10-03-push-report-1052.md.

La revisión independiente del commit 4419656 dio PASS sin hallazgos: 1.144
escenarios de particiones, límites y comparación causal; no ejecutó servicios
reales. La primera CI pasó 4.201 unitarios y 123 recorridos de navegador.
Los canónicos sincronizados y la base actual se verifican en la PR #1330.

## 2026-10-03 — Push: observar cada fallo de salud sin invalidar aceptación (#1329)

`recordHealth` observa todas sus operaciones con `Promise.allSettled`: inspecciona cada respuesta resuelta con `error` y cada rechazo. Mantiene ACK en lote, desactivación de inválidos y temporales activos con contador incrementado; no repite escrituras ni envíos. Aceptación del proveedor y persistencia de salud siguen siendo hechos distintos.

El diagnóstico expone sólo `{ kind, code }`, con código SQLSTATE/PostgREST validado o `UNKNOWN`; omite el error completo, mensajes, detalles, hints, stacks, ids, endpoints, credenciales y contenido. La lectura de un `code` opaco y la llamada al logger quedan contenidas por separado: si fallan, el ACK y la observación de las otras operaciones se conservan. Un logger averiado no puede garantizar un diagnóstico visible; tampoco se reintenta.

Verificación: repro original y RED conservados; 51 pruebas focales PASS (19 de salud), tipos/lint PASS, dos casos con builder real y fetch local. La revisión independiente r1 encontró dos bordes mediante excepciones inyectadas; r2 pasa los tres diagnósticos originales sin hallazgos nuevos. No se acredita ocurrencia de esas excepciones en un servicio real. Se conserva toda la evidencia; informe `docs/testing/2026-10-03-push-health-errors-1329.md`. Los commits separados de #1052 y #1329 se integran en ese orden y pasan el gate de CI del lote antes del merge.

## 2026-10-03 — Alias del perfil propio: conservar tipo de Biblioteca (#1325)

El alias antiguo `/u/<dueño>?tab=coleccion` conserva un tipo explícito válido (`book`, `movie`, `series`, `todos`) al redirigir a la Biblioteca personal. Sin tipo o con uno inválido continúa en `/coleccion`, donde se aplica el default de Biblioteca, incluido el interés único del onboarding. `todos` conserva la elección explícita de todos los tipos y se distingue de omitir `type` (#313). La validación reutiliza el resolver de Biblioteca. Sólo el dueño alcanza este alias; el visitante conserva la colección del perfil que visita. No se amplía el passthrough de otros filtros antiguos.

El RED nativo confirmó que el acceso directo movie conservaba Películas, mientras el alias perdía type y arrancaba en Libros. El arreglo pasa 23 unitarios, tipos/lint y ocho casos nativos sin retries en un build nuevo de producción: cuatro tipos explícitos, ausente/inválido y visitantes anónimo/autenticado. El gate funcional pasa; la auditoría global conserva FAIL por cinco POST cancelados de pullPendingCelebrations (#1301), cuya identidad no demuestra inocuidad. La tanda conjunta conserva el FAIL separado de Recursos #1328. Fuentes y evidencias anteriores permanecen intactas; fixtures y servicios propios limpios. Informe: `docs/testing/2026-10-03-profile-collection-alias-1325.md`. Sin cambio de esquema, caché ni arquitectura de rutas. La CI del lote es gate previo al merge.

## 2026-10-03 — Comentarios: comprobar el padre antes de recursar, independiente del planner (#1335)

La autorización de un comentario conserva su función SQL/STABLE y su contrato
de permisos. La llamada recursiva a `public.can_view_target` se protege con un
`CASE` que exige a la vez `c.id = p_target_id` y
`t.id = c.interaction_target_id`. Un predicado WHERE o la condición del join
no garantiza qué expresión evalúa primero PostgreSQL. El guard del ID solicitado
por sí solo tampoco descarta el target propio del comentario.

El ciclo no estaba en los datos: cada comentario apunta al target de su padre y
posee además otro target. Si el planner recorre este último antes del join,
la función vuelve a consultar el mismo comentario. El caso se hizo visible en
la CI de PR #1323 al consultar el comentario de una experiencia privatizada;
el SQL no cambió al integrar main. Un probe aislado con plan adverso produjo
54001, el mismo probe con ambos guards devolvió público=true/privado=false, y
la regresión sobre la función real reprodujo 54001 en dev con rollback.

Se añade `20261003153110_guard_comment_target_recursion.sql` como novena
migración y `supabase/tests/experiences_target_planner.sql` al runner del
bootstrap. Las ocho migraciones ya aplicadas conservan su SQL y versiones.
No cambian tablas, enums, cuotas, RLS, grants, firma, lenguaje, volatilidad,
SECURITY DEFINER ni search_path; tampoco se aumenta max_stack_depth ni se
oculta el fallo con reintentos. La aplicación y verificación remotas de la
corrección siguen pendientes al registrar esta decisión. El corte de producción
de las ocho originales a las 10:04 UTC queda separado de esa corrección.

Seguimiento: [#1335](https://github.com/borjar20/Biblioshare/issues/1335).
Evidencia: `docs/testing/2026-10-03-experiencias-release.md`, que conserva
el fallo y distingue probes, verificación de esquema y publicación del código.

Verificación posterior de la corrección, 2026-10-03: aplicada primero en dev,
donde la regresión real de planes pasa en 3,639 s y el fixture social original
en 7,804 s, ambos con rollback. Aplicada después en producción; a las
15:36:19 UTC, cuerpo idéntico a dev y firma, SQL/STABLE, SECURITY DEFINER,
search_path vacío, dueño postgres y ACL conservados. Ledger canónico
`20261003153110 / guard_comment_target_recursion`. No se ejecutan fixtures
con actores sintéticos en producción; la publicación del código sigue teniendo
su propio gate de CI y merge.

## 2026-10-03 — Crear Experiencias: acción compacta en la cabecera móvil

En `/experiencias`, la acción de crear muestra solo el icono por debajo de 640 px, con área táctil de 44 × 44 px y nombre accesible «Nueva experiencia» reutilizado de la traducción existente. Desde 640 px mantiene la etiqueta completa y el padding anterior. Se evita partir el texto o competir con el título sin cambiar PageHeader ni el estilo global de botones. El ajuste local pasa ocho combinaciones de viewport/tema, foco de teclado y navegación al formulario; evidencia y alcance en `docs/testing/2026-10-03-experiencias-mobile-button.md`.

## 2026-10-03 — Recursos: publicar tras guardar y acotar el bloqueo (#1328/#1007)

Recursos activa publishAfterPersist del core existente. El valor ordinario del tablero cambia tras tx.oncomplete; aceptar no confirma el guardado. Deltas y deshacer se calculan desde la cabeza lógica y pueden entrar en la cola. Sólo el fieldset de configuración se deshabilita mientras guarda, porque calcula valores absolutos desde el snapshot publicado. Mantener pulsado conserva su vista previa provisional.

Si IDB falla, se puede seguir en memoria con aviso de que los últimos cambios se perderán al salir, recargar o cerrar. No se promete conservar eventos aceptados al cerrar antes del ACK. Aleatorio y Turnos siguen optimistas; no hay nube, esquema o formato nuevos. El editor se remonta al cambiar opened.name para cancelar el gesto anterior (#1007); los nombres siguen únicos y los presets siguen siendo atajos.

La causa inicial de #1007 (ocultar Oro ocupado) no era un bug. El defecto real trasladaba la vista previa de Madera a Oro. RED y fallos de recarga #1328 se conservan. Base4a: 57 unitarios PASS, ocho casos de Recursos y un contexto visual independiente PASS en build w0f. Informes: docs/testing/2026-10-03-resource-editor-1007.md y docs/testing/2026-10-03-resources-durable-updates-1328.md. Nueva QA en base Experiencias y CI exigidas antes del merge.

## 2026-10-03 — Celebraciones: reservar, presentar y confirmar por separado (#1334)

Una fila pendiente se reserva con un token y lease de 30 segundos antes de
devolverla. La reclamación no sella `displayed_at`: una entrega cancelada se
recupera tras release o expiración. La cabeza compatible mantiene FIFO entre
pestañas y no se salta si está reservada. ACK y release comprueban dueño y
token; el ACK es idempotente, y un token sustituido no puede confirmar la nueva
reserva. El earning, sus claves y los sellos históricos conservan su semántica.

El consumidor global conserva una sola operación en vuelo y valida el DTO en
runtime. Actor, generación, preferencia, visibilidad y deadline seguro cercan
las respuestas. Solo un portal conectado y habilitado después de dos frames
nativos produce un recibo de presentación y permite ACK. Un ACK pendiente se
reintenta con el mismo token sin volver a mostrar en ese consumidor. Una
presentación cuyo ACK no llegó puede repetirse en otro consumidor: no se
promete exactamente una visualización. Los eventos locales siguen separados
de reservas remotas y no reciben ACK remoto.

AppShell entrega identidad y una observación nueva después de `connection()`,
bajo Suspense y fuera de ChromeGate, incluido `/mascota`. Cambiar la observación
vuelve a bindear la misma identidad sin cleanup previo; el desmontaje usa el
último binding. Así A→B→A puede recuperarse aunque el servidor vuelva a entregar
el mismo actor. Las acciones autentican cada operación; la clase real del SDK
para sesión ausente se clasifica como `no_session`. No hay caché compartida de
sesión, outbox ni token persistido en el navegador.

La activación del esquema exige tres fases: expansión con RPC cerradas, cierre
del drain antiguo con COMMIT y quiescencia antes de activar el no-op compatible
y los grants nuevos. REVOKE o sustituir la función no retira un UPDATE ya
admitido. El checker observa cohortes completas y terminales, prepared=0 y cero
otras transacciones; el guard SQL vuelve a comprobarlo con estadísticas frescas.
Cualquier backend `disabled` bloquea aunque su `xact_start` aparezca NULL.
DDL/grants finales y ledger se aplican en una sola transacción. La pausa de
despachos owner/superuser es una disciplina operativa explícita, no una barrera
contra administradores activos. Procedimiento en
`scripts/db/celebrations-cutover.md`; el replay vacío usa el mismo guard.

Estado de verificación al registrar esta decisión: 75/75 unitarios del
consumidor, 20/20 contratos Node, fixture real de `disabled` 20/20 y pipeline
PostgreSQL cold-r2 completo PASS, ledger285 y grants 11/11/11. Los FAIL causales
anteriores se conservan. La revisión independiente aprueba las tres correcciones;
G4 nativo, activación dev/prod y CI de publicación siguen pendientes. Este
defecto condicional no atribuye los POST cancelados originales de #1301.

## 2026-10-04 — Celebraciones: separar aceptación funcional, cohorte incidental y entrega remota (#1334)

El G4 local de HEAD `3c6edaa` usa una única build de producción y acredita el
caso central: perder la respuesta después de reservar no sella la fila; se
recupera tras vencer el lease, se presenta y se confirma. También distingue
ACK comprometido con respuesta perdida, reintento idempotente y FIFO real.
Se acepta esa evidencia funcional manteniendo la auditoría global **FAIL** de
390 incidentales y sus 45 correlaciones en #1301. Un Action ID o HTTP 200 no
acredita por sí solo inocuidad ni pérdida. Las fronteras de visibilidad nativa
oculta, navegación con acción retenida y nuevo observationId siguen en #1356;
la frontera híbrida no se renombra como nativa.

Las tres fases ya aplicadas en dev se revalidan contra objetos reales el
2026-10-04: cuatro funciones invoker, ejecución sólo authenticated y grants
11/11/11, con las 26 filas históricas intactas. El probe directo PostgreSQL con
identidad sintética y rollback no acredita Auth/REST remoto. Los registros
canónicos se insertaron con su SQL en la misma transacción y se conservan los
tres registros extra que añade el transporte MCP; su reconciliación operativa
se sigue en #1355, sin borrar, normalizar ni inventar migraciones de relleno.
Producción conserva el legacy y la publicación/CI siguen pendientes al
registrar esta decisión. Los resultados y límites de los cortes anteriores
permanecen como evidencia histórica.

## 2026-10-04 — Cabecera móvil compacta y panel de notificaciones dentro de la ventana (#1349)

Por debajo de 768 px, la cabecera del usuario con perfil muestra marca,
campana, Más y avatar. «Cambiar tema» pasa a Más para liberar espacio; desde
768 px conserva su icono directo. El avatar sigue enlazando al perfil y Más
conserva Partidas, Mascota y Ajustes. Esta composición aprobada aprovecha
el menú existente y mantiene el acceso directo al perfil.

El panel de notificaciones continúa como desplegable: en móvil se ancla a
la cabecera sticky, con margen al viewport, en lugar de seguir la posición
horizontal de la campana. Su ancho y altura quedan dentro de la ventana,
reservando espacio para la barra inferior y la safe-area; título, avisos y
control de push comparten un único scroll. Este ajuste resuelve el panel
sin introducir un drawer. En escritorio conserva el anclaje a la campana.
El botón tiene 44 × 44 px y controla una región con nombre accesible;
Escape cierra y devuelve el foco; el puntero y el foco fuera cierran el panel.

Las copias montadas de ThemeToggle siguen el tema del documento para que el
icono de escritorio refleje un cambio hecho en Más al cruzar el breakpoint.
El teclado de Más omite las opciones ocultas en ese viewport. Verificación
local del 2026-10-04: build Next 16.3.8, 17 unitarios focales y suite general
de 4.565 pruebas en 459 archivos PASS. Siete E2E contra build/start pasan en
19,7 s, sin reintentos, skip ni flaky: cinco nuevos y dos de navegación/avatar.
Cubren 320/360/390/412/768 px en claro/oscuro, tema, perfil, teclado y cierre
por Escape y puntero fuera, además de 320 × 360 px. El cierre por foco fuera
se verifica en el unitario de NotificationBell con foco real. Con 20 avisos
sintéticos solo en la respuesta de lectura, el scroll alcanza el último aviso
y el footer dentro de la región. El informe conserva la oclusión parcial del
footer por la mascota flotante y las peticiones ERR_ABORTED; los cinco casos
nuevos tienen cero errores de consola. Este corte acredita un candidato local,
pendiente de publicación.
Evidencia: [cabecera y notificaciones #1349](../testing/2026-10-04-header-notifications.md).

## 2026-10-04 — Acciones contiguas en la cabecera

Los iconos de acción y el avatar mantienen cajas de 44 × 44 px y quedan
contiguos: Header retira `gap-1` y UserMenu retira `ml-1`. El grupo pasa de
144 a 132 px en móvil y de 192 a 176 px en escritorio, conservando targets y
acceso directo al perfil. Es un refinamiento de [#1349](https://github.com/borjar20/Biblioshare/issues/1349)
y [PR #1351](https://github.com/borjar20/Biblioshare/pull/1351).
Ocho estados de QA en Next dev y 17 unitarios existentes PASS; alcance,
mediciones y límites en [separación de iconos](../testing/2026-10-04-header-icons-spacing.md).

## 2026-10-04 — Acompañantes relativos al contexto de Experiencias (#1353)

En detalle y álbum, «Con» describe a las personas aceptadas salvo quien mira.
Un invitado aceptado ve al organizador y a los otros acompañantes; una visita
anónima no excluye a ninguna cuenta ni confunde su identidad nula con la de
un invitado sin cuenta. El perfil usa la identidad del visitante, separada de
la del propietario. Se conserva el máximo visual de tres nombres.

El feed presenta al organizador como actor y conserva sus acompañantes como
sujeto narrativo, aunque uno de ellos esté mirando. ExperienceCard exige un
contexto explícito: viewerId en álbum y creatorId como sujeto en feed. Un
helper compartido selecciona aceptados y resuelve sus nombres con el fallback
traducido existente. Las consultas y RLS mantienen sus fronteras; la ruta
transporta la identidad que ya tenía sin añadir Auth por tarjeta.

Verificación local: 111/111 tests en 17 archivos, seis mutantes causales,
tipos/lint y revisión independiente sin hallazgos. La build/start nueva pasa
27/27 checks de Chromium con Supabase local, incluyendo privacidad y feed.
El backend externo elimina la identidad privada: ese recorrido no se usa
para afirmar el fallback de un DTO nulo. Los abortos de red y FAIL de driver
se conservan, y la CI del HEAD final es el gate de integración.
Evidencia: [implementación](../testing/2026-10-04-experience-participants-1353.md)
y [QA nativa](../testing/2026-10-04-experience-participants-native-1353.md).

## 2026-10-04 — Aborto atómico de la migración IndexedDB de Play (#977)

Se mantiene el aborto completo cuando update/delete falla durante la migración
de guardados v1. IndexedDB revierte registros, esquema y versión conjuntamente;
la apertura existente maneja el error y libera la promesa para el siguiente
intento. Cancelar el error de una petición para continuar permitiría confirmar
una mezcla de formatos v1/v2. La ausencia de un handler por petición no exige
ese cambio de comportamiento.

Se aclara [#977](https://github.com/borjar20/Biblioshare/issues/977) mediante
cobertura durable de rollback y reintento sin reset, sin modificar `db.ts`.
Los errores se inyectan en el backend asíncrono real de fake-indexeddb; no son
una reproducción de cuota física de navegador. Evidencia y límites en
[informe focal](../testing/2026-10-04-play-upgrade-errors-977.md).

## 2026-10-04 — Experiencias: reseña por momento, solo con asistencia confirmada y experiencia vivida (#1293)

Cada persona reseña cada momento con nota 1–10 y/o texto (al menos uno). Solo puede hacerlo
quien confirmó `attendance_state='attended'` en ese momento, con cuenta y en una
experiencia `lived`; reseñar no confirma asistencia. Lo exige la RPC y lo respalda el
trigger `guard_experience_review`, de modo que ningún camino escribe una reseña sin
presencia. Pasar la asistencia a «no fui» o «por confirmar» con reseña existente se rechaza
con `PT409` salvo confirmación explícita (`p_drop_reviews`), que borra la reseña y su
publicación. Pasar la experiencia a `planned` o `cancelled` **conserva** las reseñas y las
oculta (la RLS exige `lived`); volver a `lived` las recupera. No hay nota propia de la
experiencia: solo la media derivada de sus reseñas. Contrato:
[spec](../superpowers/specs/2026-10-04-experiencias-resenas-design.md).

## 2026-10-04 — Experiencias: la media se calcula sobre las reseñas visibles para quien mira (precedente #436)

`get_experience_rating_summaries` es `SECURITY INVOKER`: promedia las filas que la RLS deja
leer a quien llama. Dentro del grupo cuentan todas las reseñas; fuera, solo las que su autor
comparte (`share_with_profile`, con identidad visible y perfil visible), así que la media que
ve un tercero puede **diferir** de la que ve el grupo. Es un cambio de comportamiento decidido
a propósito, igual que `getRatingSummary` (#436), no un efecto colateral. Consecuencia para
la regla #437: la función no lleva `use cache`, porque el resultado depende de la sesión.

## 2026-10-04 — Experiencias: tabla propia para las reseñas en lugar de columnas en la asistencia

Se descartó añadir `rating`/`body`/consentimiento a `experience_moment_participants`: esa
tabla ya la filtran las reglas de `share_identity` y admite asistencia propuesta por el
creador; mezclar texto libre y un segundo consentimiento ampliaba la superficie de fuga y
obligaba a grants por columna (#375). Una reseña como post directo también se descartó
porque debe poder existir en privado dentro del grupo. `experience_moment_reviews` guarda la
reseña con FK compuestas a la asistencia, a la experiencia y al participante, y la
visibilidad la decide un único helper, `private.can_view_experience_review`.

## 2026-10-04 — Experiencias: los avisos de reseña van solo al grupo, no a seguidores

`experience_reviewed` se envía a los miembros aceptados con cuenta y acceso actual, salvo el
autor y los bloqueos, y se deduplica por reseña y destinatario (`experience_reviewed:{reseña}:{usuario}`,
porque el índice único de `dedupe_key` es global): editar una reseña no reenvía. Los posts de
reseña publicados en Actividad **no** avisan a seguidores como los posts de experiencia; la
reseña es un comentario sobre un recuerdo compartido y el grupo es quien lo vivió. El texto
no viaja en el push.

## 2026-10-04 — Experiencias: retirar consentimiento, borrar y despublicar funcionan aunque haya bloqueo o moderación

Activar «Compartir fuera del grupo» exige acceso completo (`experience_lock` +
`can_contribute_experience`); **desactivarlo**, borrar la reseña y despublicar la publicación
usan `private.experience_withdrawal_lock`, el mismo patrón que `experience_set_share_identity`.
Un autor bloqueado por el creador, o cuya experiencia está moderada, debe poder retirar su
propio texto. Quitar el post bajo moderación usa `private.delete_experience_review_post`, que
toma el marcador de operación solo si hace falta y solo lo retira si lo añadió, sin escribir
historial de moderación falso.

## 2026-10-04 — Experiencias: un post de reseña moderado por un administrador no se puede recrear

`private.guard_experience_post` rechaza con `publication unavailable` crear un post de reseña
cuando `private.moderation_history` registra para esa reseña un `delete`, o un `remove` cuya
retirada sigue activa en `private.moderation_state`. Sin esa regla el autor podía deshacer la
moderación despublicando el post retirado y volviendo a publicar (`moderation_state` no tiene
FK a posts, así que la retirada sobrevive al borrado). Restaurar la retirada lo permite de nuevo.

## 2026-10-04 — Experiencias: el extracto del perfil muestra solo reseñas compartidas, también al dueño

`getProfileReviewExcerpts` filtra `share_with_profile=true`. La RLS deja leer también al autor y
a los compañeros las reseñas no compartidas; sin el filtro, el extracto del perfil las habría
enseñado al dueño y a los miembros del grupo que lo visitan, contradiciendo el consentimiento
por reseña. Consecuencia aceptada: el dueño no ve extracto de una reseña que mantuvo dentro
del grupo; la ve en el detalle de la experiencia.

## 2026-10-04 — Experiencias: las reseñas no entran en el filtro «Reseñas» del feed (pendiente de decisión del propietario)

El filtro «Reseñas» del feed es solo de catálogo (`kind='finished'`) y las reseñas de
experiencia aparecen en el feed general con la tarjeta de experiencia. Por ahora **no** se
incluyen en ese filtro. **Pendiente de decisión del propietario:** si «Reseñas» debe mezclar
las de obras con las de experiencias. Hasta entonces la conducta actual es la de la entrega;
no se ha decidido ni implementado lo contrario. Rastreado en
[#1358](https://github.com/borjar20/Biblioshare/issues/1358).

## 2026-10-05 — Notas en el margen: tabla propia en lugar de ampliar `notes`

`margin_notes` es una tabla nueva, no una columna o un `kind` de `notes`. `notes` lleva la
política aditiva `"public notes select"` (`is_public` + `can_view_profile`), pensada para que el
feed de tarjetas muestre notas públicas; una nota de margen es lo contrario: no debe verla nadie
que no haya llegado a ese punto de la obra, ni siquiera un perfil público. Mezclarlas habría
obligado a que cada política y cada consulta distinguiera los dos significados de «nota», y un
descuido habría destripado la obra. Con tabla propia el invariante es uno solo y vive en
`private.can_read_margin_note`: el autor, o un lector con encuentro que siga al autor sin
bloqueo. Coste aceptado: el Cuaderno (`/notas`) combina dos orígenes (filtros
`margen=encontradas|mias`). Esquema: `data-model.md` §8quater. Rastreado en
[#1380](https://github.com/borjar20/Biblioshare/issues/1380).

## 2026-10-05 — Notas en el margen: apertura por proporción con margen hacia atrás

Una nota de libro se abre cuando la página del lector cumple
`page >= ceil((ratio + greatest(0.03, 5/pages)) * pages - 1e-9)`: la proporción del autor más un
margen de al menos el 3 % o 5 páginas. Elegimos que la nota llegue tarde antes que destripe,
porque el lector puede estar en otra edición con distinta paginación; es el mismo criterio que el
precedente de hitos autodeclarados (#471, `data-model.md` §6). Quien no registra progreso la
recibe al terminar la obra; en series se abre al ver el episodio exacto y en películas solo al
terminar. El umbral existe dos veces —`private.margin_reached` en SQL (triggers) y
`src/lib/margin/threshold.ts` (pantallas)— y **deben cambiar juntos con sus pruebas**. Se evalúa
con la edición del pase del lector, no con la del autor. Disparadores sobre `passes`, no sobre
`progress_sessions`: cualquier sesión, cierre o importación mueve `position` o `status`, así que
un solo punto cubre todos los caminos.

## 2026-10-05 — Notas en el margen: los avisos de dedicadas se reclaman desde TypeScript

Los encuentros nacen en triggers de Postgres, pero el push solo se envía desde TypeScript
(`notify()`). La RPC `margin_claim_notices()` marca `notified_at` y devuelve los avisos pendientes
en los que quien llama es autor o lector; la llaman las acciones de sesión, episodio, transición
de estado, escritura de nota, follow y «marcar vista». Límites asumidos, no bugs: si `notify`
falla después de reclamar, ese aviso se pierde (reclamar-y-enviar no es atómico); las
importaciones que abren notas no llaman a la entrega, y el aviso espera a la siguiente reclamación
de cualquiera de las dos personas; cambiar la edición de un pase, sus páginas totales o fusionar
libros no reevalúa notas (llegan con la siguiente posición o cambio de estado). Las generales no
avisan: se revelan al registrar progreso. Los avisos usan la categoría push `social`; una
categoría propia queda como deuda en [#1387](https://github.com/borjar20/Biblioshare/issues/1387).

## 2026-10-05 — Notas en el margen: el autor solo modera el hilo mientras dure la relación

`private.social_target_owner_id` devuelve al autor de la nota como dueño de un
`margin_encounter` únicamente si el lector sigue sosteniendo el follow aceptado y no hay bloqueo
en ningún sentido. Si el lector deja de seguir o hay bloqueo, devuelve nulo: el autor pierde la
moderación y la lectura de las respuestas del lector, y el hilo desaparece para los dos a la vez
(`can_read_margin_encounter`). Si volviera a seguir, recuperaría el acceso. La alternativa —
dejar al autor como dueño permanente— le habría dado poder sobre las palabras de alguien que ya
rompió la relación.

## 2026-10-05 — Notas en el margen: `margin_notes_select` incluye «autor = quien mira» como primera rama

La política de select es `author_id = auth.uid() OR private.can_read_margin_note(id)`. Con solo
el helper, `INSERT … RETURNING` falla para el propio autor: el helper es STABLE y consulta
`margin_notes` con el snapshot de inicio de la sentencia, por lo que no ve la fila que se está
insertando y el insert se rechaza con 42501. Lo detectó el E2E con la hoja real y lo corrige
`20261004120500_margin_notes_select_own.sql`. Regla general: una política de select que delegue
en una función STABLE y deba funcionar con `RETURNING` necesita una rama directa por columna.

## 2026-10-05 — Notas en el margen: los helpers de políticas y CHECK llevan `execute` para quien escribe

`private.margin_anchor_valid` (CHECK de ancla), `can_read_margin_note` y
`can_read_margin_encounter` (políticas) se evalúan con el rol de quien llama, no con el dueño de
la función, así que necesitan `grant execute … to authenticated` (USAGE sobre `private` ya
existe). `margin_anchor_valid` además a `service_role`, porque la CHECK también corre en
fixtures y tareas de servidor; los otros dos no, porque `service_role` salta RLS y solo viven en
políticas. Las funciones de trigger y las internas (`margin_reached`, `open_margin_notes`,
`margin_on_*`) siguen sin grants. Sin esto la tabla compila y pasa el typecheck, y revienta con
42501 al primer insert.

## 2026-10-05 — Notas en el margen: ¿pueden los administradores leer comentarios de hilos privados? (PENDIENTE de decisión del propietario)

La ruta global de moderación permite a quien cumple `has_min_role('admin')` leer comentarios
por su `interaction_target`; como el hilo de una nota es un `margin_encounter`, un
administrador podría leer comentarios de hilos que solo deberían ver el autor y ese lector. Hoy
**no está decidido** si eso es aceptable (la moderación lo necesita para atender denuncias) o si
hay que restringirlo, por ejemplo a hilos con una denuncia abierta. Hasta que el propietario
decida, la conducta es la de la entrega y no debe presentarse como decisión tomada. La
moderación administrativa sobre la nota denunciada tampoco está hecha: [#1384](https://github.com/borjar20/Biblioshare/issues/1384).
La decisión se sigue en [#1389](https://github.com/borjar20/Biblioshare/issues/1389).

## 2026-10-05 — Experiencias: lugares de OSM vía Photon con sugerencias firmadas

Contexto: el lugar de un momento era texto libre; se quiere autocompletar y guardar el dato
para fichas/contadores futuros. Decisión: Photon (OSM, gratis, autocompletado permitido) a
través de un proxy autenticado; lista blanca de sitios/ciudades/regiones/países (nunca
direcciones); sugerencias firmadas con HMAC; alta en `places` solo con el cliente de servicio
(`place_upsert` de `service_role`) porque una RPC `authenticated` se saltaría la firma. El
nombre oficial se copia en `place_label`, así ninguna lectura cambia. Descartados: Google
Places (coste y ToS de almacenamiento), Nominatim público (prohíbe autocompletar), cliente
directo a Photon (expone IP/tecleo y deja la tabla abierta a datos inventados).
Spec: `docs/superpowers/specs/2026-10-05-experiencias-lugares-design.md`.

## 2026-10-05 — Lugares: timeout de Photon 8 s con indicador «Buscando…»

Contexto: en el smoke-check bajo `next start` el Photon público respondió en 4,9–6 s (3 muestras
con curl) y, con el timeout de 3 s, la ruta devolvía `items: []` (200) sin que se viera por
qué. Con 20 s (solo en prueba) la primera llamada tardó 5,1 s y la segunda, servida desde la
caché `use cache`, 127 ms. Decisión: timeout a 8 s y una línea tenue «Buscando…»
(`role="status"`) mientras la petición está en vuelo, para que la espera no parezca un fallo.
Trade-off: una petición lenta mantiene abierta la conexión saliente hasta 8 s aunque el cliente
la aborte (relevante para #1401). El texto libre nunca se bloquea: se puede escribir y guardar
sin esperar ni elegir sugerencia. La latencia del Photon público sigue siendo un riesgo
externo (#1398). Seguimiento: #1405.

## 2026-10-04 — Diagnósticos ligados a la generación del consumidor (#1369)

Un resultado o rechazo del claim sólo se registra como fallo vigente si el
consumidor continúa activo con el mismo actor y generación. Cambiar de cuenta,
cerrar o reiniciar invalida también su diagnóstico; un error de la generación
actual conserva su notificación. Los casos A→B→A no reutilizan la validez de A.

La decisión se verifica con diez casos y el control del código anterior.
El recorrido nativo #754 pasa, pero no observa la generación en el catch ni
demuestra por sí solo el origen del fallo CI previo. Evidencia y límites:
[cobertura](../testing/2026-10-04-celebrations-stale-diagnostics-1369.md) y
[navegador](../testing/2026-10-04-celebrations-stale-diagnostics-native-1369.md).

## 2026-10-04 — Cierre de sesión conserva fuentes sin ACK y retira generaciones (#975)

El logout de Partidas purga sólo `synced && deletedAt === null`: una partida
pending puede ser la única copia y un tombstone synced aún espera el ACK del
borrado. No se borran automáticamente esas fuentes. Activa, otras identidades,
anónimas, jugadores y acompañantes quedan fuera del perímetro de esta purga.

La barrera vive en IndexedDB v5 (`saved_sessions`) y se comprueba en la misma
transacción de cada escritura, porque un canal o cancelación en memoria no
protege otra pestaña. El uid se valida en Auth; session_id y generación sólo
identifican trabajo retirado. Un login nuevo puede reabrir y un refresh no;
los ids retirados impiden ABA. Guardar desde una URL directa puede registrar
el contexto nuevo sin haber montado el historial.

Auth/IDB no disponibles dejan continuar el logout sin afirmar purga. La
retención residual y una opción de borrado total confirmado requieren issue
[#1375](https://github.com/borjar20/Biblioshare/issues/1375) y una política explícita; no se promete privacidad por RLS sobre disco
local. Contrato y límites en el informe de #975; QA y CI finales pendientes.

## 2026-10-05 — Separar la hidratación de ruta de la espera de sesión en el shell (#1385)

Header, BottomNav y la compañera usan ChromeBoundary: un Suspense exterior
permite resolver usePathname con Cache Components, ChromeGate decide si la
ruta tiene su propio marco y un Suspense interior espera el payload de sesión.
El gate puede hidratarse y retirar las barras al navegar aunque esa sesión
siga pendiente. Cada frontera conserva su fallback y reserva de altura.

La identidad continúa resolviéndose por petición; no se añade caché compartida
ni se mueve CelebrationActorBridge dentro del gate. El landmark main y el
enlace para saltar al contenido mantienen su ubicación. La decisión responde
a dos discrepancias HTML localizadas en el shell al entrar en partida activa.
Su regresión discrimina ambas topologías; el gate de Next/build/navegador
del candidato sigue pendiente. [Evidencia y límites](../testing/2026-10-05-chrome-hydration-1385.md).

## 2026-10-05 — Verificación posterior del límite de chrome (#1385)

La decisión anterior queda contrastada con revisión independiente y una build
local nueva del pin e5fdb395. Pasan el recorrido original MTG a 390/1280px y los
dos controles de regreso por historial, con cero errores de hidratación. Se
conservan separados el global FAIL por 16 GET RSC cancelados sin clasificación
y el FAIL del gate que comparaba toda .next: el servicio añadió 56 route-cache,
sin modificar los 2445 archivos compilados previos. No se reescribe esa
evidencia ni se relajan las guardas. La parada física independiente pasa y la
CI del HEAD integrado conserva su gate. [Corte y límites](../testing/2026-10-05-chrome-hydration-1385.md).

## 2026-10-05 — Feed: patrón C y nota por episodio en el post diario de series

Las tarjetas «valoró» / «marcó un episodio» desperdiciaban alto (tarjeta + caja interior con
portada de 58 px + fila de pie) y no distinguían valorar la serie de valorar un episodio: el post
diario `watched` llevaba solo la nota del PRIMER episodio junto a «+3 episodios», y parecía la de
los cuatro. Se decidió sobre maquetas (spec `2026-10-05-feed-patron-c-design.md`):

- **Patrón C** para todo el feed: cabecera fina de una línea (el icono de comentarios sustituye al
  pie), lo que se valoró/hizo como título, el valor a la derecha, contenido debajo solo si existe.
  Piezas en `src/components/social/feed-card/`. Se migra por PRs: valoración/reseña primero; hito,
  visionado conjunto y pensamiento después; avances, colección y club al final. Experiencias, fuera.
- **Una nota por episodio**: `getFeed` añade `episodes` (temporada, episodio, título, nota) al post
  `watched`, de la misma consulta `dayWatches` que ya contaba los del día (sin consultas nuevas ni
  esquema; cliente de la petición, no se cachea — regla #437). Un episodio marcado dos veces el
  mismo día cuenta una vez y gana la marca con nota. `episodeCount` desaparece.
- **El verbo dice qué se valoró**: «valoró la serie» frente a «valoró/vio N episodios».
- **Episodios: el verbo es «valoró» o «vio», nunca «reseñó».** Un episodio reseñado sin nota dice
  «vio un episodio» y lleva el extracto debajo; `verbForReviewable` sigue decidiendo el verbo
  guardado del post, pero la tarjeta de episodios no lo lee. Con varios episodios, el extracto es el
  del episodio del que cuelga el post y no se atribuye todavía (anotado en la issue de pulido).

## 2026-10-05 — Feed: episodios del día en fichas o curva, sin notas ocultas

La mini-lista de la tarjeta de varios episodios (#1415) recortaba a 3 filas con «+N más» y escondía
notas. Se decidió sobre maquetas (spec `2026-10-05-feed-episodios-curva-design.md`); se descartaron
barras, mapa de calor y carrusel:

- **Regla por número, igual en feed y post:** 1 episodio, el episodio es el título; **2-3, fichas**
  (con tan pocos puntos una curva no tiene forma); **4 o más, curva**. En el feed la curva lleva nota
  y código por punto hasta 8 y queda compacta desde 9. En `/post/[id]`, curva siempre etiquetada y
  debajo **la lista completa (4-12)** o **lo mejor y lo peor, 3 y 3, con el resto plegado (13+)**.
- **Escala sobre 5 con medios** en todo lo que se lee (`formatDots`), como el resto de la app.
- **Curva:** eje 1-5 fijo en todos los tamaños y **sin línea de media**; sin nota = círculo hueco
  en la base con el tramo que lo salta en discontinuo; cambio de temporada marcado con «T2». SVG
  propio con la geometría en una función pura (`curve-geometry.ts`), sin librería de gráficos.
- **Empates:** la ★ va a todos los empatados en la nota más alta; si empatan todos, ninguno. «Lo
  mejor» y «lo peor» nunca repiten episodio.
- **Reseña:** sigue siendo solo la del episodio del que cuelga el post (ver issue de reseñas por
  episodio).

## 2026-10-06 — Novedades: distinguir obra, lanzamiento y elección de avisos (diseño)

La entrevista de producto acepta una obra única con varios lanzamientos por modalidad y mercado. Una película puede tener fechas distintas de cine y digital; un libro puede tener una salida editorial en castellano posterior a su publicación original. Una fecha única asociada a la obra resulta ambigua para ese uso, por lo que el diseño trata el lanzamiento como concepto propio y conserva la precisión de la fecha anunciada.

«Añadir a Pendiente» expresa interés por la obra; «Avisarme» es una elección independiente sobre un lanzamiento. El cambio o paso de su fecha conserva el estado personal de lectura o visionado. Publicar una novedad desde administración conserva la biblioteca personal del administrador. «Explorar» muestra información pública; «Lo que esperas» y las elecciones de avisos pertenecen a la persona autenticada.

Estado: decisión de diseño aceptada en las tres primeras rondas; implementación pendiente. No establece un esquema aplicado ni modifica datos. Los detalles de entrada editorial y frecuencia de revisión siguen abiertos en `docs/design/2026-10-06-novedades.md`. El vocabulario está en `CONTEXT.md`.

Confirmación posterior, 2026-10-06: la cuarta ronda acepta la introducción y revisión manual de la selección inicial de libros desde administración, actualización diaria automática de películas y series desde TMDB y revisión editorial semanal de libros, mostrando la última revisión. Con las trece recomendaciones aceptadas queda cerrado el diseño de producto. La importación automática de anuncios editoriales requiere una fuente comprobada y queda fuera de la primera versión. La implementación sigue pendiente; el acuerdo de diseño no constituye autorización de cambios productivos ni publicación. Referencia: `docs/design/2026-10-06-novedades.md`.

## 2026-10-06 — Novedades: identidad, concurrencia y garantías de avisos (local/dev)

El mercado `ES/INT` forma parte de la identidad inmutable de `cultural_releases`.
Ambos anuncios pueden coexistir bajo el mismo `work_key`, con claves de fuente y
consentimientos separados: confirmar un estreno español no transforma una fecha
internacional ni transfiere automáticamente su elección de avisos.

El guardado editorial exige el `updated_at` exacto del formulario, conservando los
microsegundos en la UI. `revision` sigue representando cambios efectivos de fecha,
precisión o estado; corregir título, portada o fuente no debe emitir avisos. La RPC
`release_upsert_tmdb(p_rows,p_expected_attempt)` bloquea el estado de fuente y valida
el intento vigente durante todo el lote; su finalización también compara ese token.
Así, un formulario o una respuesta antiguos fallan sin sobrescribir el resultado nuevo.

El alta desde Novedades usa `requireAbsent` en el escritor canónico de pases.
La decisión «Añadir a Pendiente» crea solo si falta; conserva cualquier pase que ya
exista, incluido el creado por otra petición tras la lectura inicial. Cambiar una fecha
de lanzamiento o elegir un aviso no modifica el estado de lectura o visionado.

`accepted_at` en `release_deliveries` acredita la notificación persistida en la
campana, mediante una transacción que vuelve a comprobar lanzamiento y consentimiento
vigentes. No es un recibo de Web Push/Android. Los reintentos no vuelven a enviar una
entrega ya aceptada; una caída entre aceptación y transporte puede perder el push,
conforme al transporte existente. Se conserva esta garantía sin prometer recepción
exactamente una vez en un dispositivo.

El job `cultural-releases` se instala inactivo. Su activación requiere comprobar el
endpoint desplegado y el destino configurado: que el esquema sea dev no demuestra que
`app_base_url` apunte a desarrollo. Las cuatro migraciones y sus contratos se han
verificado en base local y biblioshare-dev; producción y publicación del código
permanecen pendientes. Contrato y evidencia en `docs/design/2026-10-06-novedades-implementation.md`
y `docs/testing/2026-10-06-novedades.md`.

## 2026-10-06 — Novedades: separar el lanzamiento traducido de la primera publicación

La fecha de `book_translation` describe cuándo aparece esa traducción; no acredita el
año de primera publicación de la obra. Al crear catálogo desde una traducción sin obra
enlazada, se guarda `books.published_year = NULL`. Con obra enlazada se conserva su año
conocido, y el anuncio de modalidad `book` mantiene su comportamiento. La migración
`20261006134245_cultural_release_translation_publication_year.sql` implementa esta
corrección y su contrato SQL pasa en `biblioshare-dev`. La decisión evita atribuir a la
obra un año que solo corresponde a una traducción. Producción permanece pendiente.

### 2026-10-06 — Crónicas por periodo: póster pixel, datos y publicación

Spec: `docs/superpowers/specs/2026-10-06-wrap-ups-design.md`. Semana, mes y año entran juntos. Las reglas se calculan en Node, reutilizando stats y ventanas explícitas, para evitar otra implementación SQL de qué cuenta. Sólo se conserva el último periodo de cada tipo; la sustitución elimina su post. El anual sale26-dic y corta25-dic; el rótulo declara el corte.

El payload propio admite sólo textos elegibles públicos y sin spoiler. Publicar es voluntario y congela un resumen en `wrap_up_shares`, separado del payload y de `posts`: refina la propuesta inicial de JSON en posts y evita cambiar sus grants por columna. La lectura del dueño y de imagen publicada usa sesión/RLS, sin caché compartida; imagen privada no-cache para revalidar revocaciones.

El total suma lectura registrada, películas por duración y episodios por runtime; los episodios desconocidos se declaran como tales. Meses/récords del anual usan tiempo registrado en sesiones (excluyen sesiones genéricas de serie) y llevan rótulo propio: no prometen sumar el total estimado. Narradora social exige dos días distintos de club/visionado, unidos sin duplicados.

Tipografía final Tiny5 en cifras/rótulos, no Pixelify Sans: peso400 sin síntesis para conservar píxel legible. Texto normal queda en la fuente de la app. Tinta/papel constantes protegen contraste17,48:1 en ambos temas; color del tipo es decorativo. Meses3×4 con horas y obras visibles. Compartir web precarga entorno y PNG antes del clic; la llamada Web Share conserva activación transitoria. Native usa Cache/FileProvider y plugins nuevos, con prueba de dispositivo pendiente #1431.

Actualización compare-and-set por periodo y versión/timestamps: no pisa cron ni elude diez minutos, y no anuncia éxito sin fila afectada. Cron sustituye sólo periodos anteriores con escritura atómica; un solo ganador reclama push; reintentos preservan actualización/publicación actual. El informe cuenta filas realmente escritas/borradas. Las fixtures usan dueño/seguidor desechables y nunca borran publicaciones de QA persistente.

Sin historial #1426 (acta), BiblioPlay #1427, comparación con amigos #1428 ni vídeo #1429. Límites del CHECK #1430, Android #1431 y bordes UTC de notas/club #1432 quedan rastreados. Implementación local/dev verificada; activación remota #1433.


### 2026-10-07 — Activación de crónicas

Con autorización explícita del usuario tras CI verde, se aplicaron las dos migraciones en producción y se integró PR #1436. Auditoría independiente de ocho superficies idénticas a dev, alias Vercel READY del commit 5d6b447c y barrido semanal pg_net HTTP 200 (cuatro crónicas, cero fallos). El corte inicial del 6 oct que dejaba producción pendiente queda superado por el recibo #1433. El destino y secreto del cron dev permanecen separados y pendientes en #1439; no se apunta dev al alias productivo. No se generaron fixtures ni publicaciones de prueba en producción.

### 2026-10-07 — Entrada permanente de crónicas en Inicio (#1441)

La entrada mantiene tarjeta, narradora, periodo visible y «Ver crónica» incluso después de verla o si el periodo es tranquilo. Sólo se retira «Nueva». Sustituye la decisión inicial de degradar la crónica vista a un enlace discreto: el acceso ocupaba 18,75 px de alto y resultaba difícil de descubrir. La tarjeta usa la tipografía editorial y los tokens de Inicio; reserva 104 px tanto en el enlace como en el fallback de Suspense. Es un único enlace, sin botón interactivo anidado. No cambian la selección del periodo ni su lectura con sesión/RLS. Evidencia en [verificación de la entrada](../testing/2026-10-07-wrap-home-entry.md).


### 2026-10-07 — Tiempo legible y avances semanales en series

El tiempo se desglosa con nombres explícitos (Libros, Películas, Series), una fila por categoría y horas/minutos exactos; sustituye los glifos sin leyenda. La semanal incorpora una story de avances por serie basada en episode_watches del usuario y la ventana, independiente del estado actual de sus pases. Muestra hasta cuatro series, ordenadas por episodios y título, y declara cuántas quedan fuera. Cuenta episodios sin runtime; no transforma avances en obras terminadas ni altera el resumen público. La alternativa de avances fue solicitada para el caso en que los hitos fueran complejos: temporada completada y ponerse al día requieren transiciones históricas fiables y quedan en #1444. El catálogo actual mutable no prueba el estado emitido/temporada definitiva al cierre de aquella semana.

Payload v1 compatible: las crónicas anteriores conservan sus stories y ganan el nuevo texto del tiempo al renderizar. Los avances aparecen al generar o actualizar una semanal; no se reescriben automáticamente crónicas ni shares publicados. Sin cambio de esquema, cron o permisos. Evidencia local en [verificación de claridad](../testing/2026-10-07-wrap-clarity.md).


### 2026-10-07 — Los avances en series forman parte del resumen final (#1446)

La story de avances debe llegar también al cierre, la imagen y las nuevas publicaciones. El resumen público admite contadores de series y episodios; las portadas se completan con series avanzadas, deduplicadas y limitadas a cuatro. No se mezclan episodios vistos con obras terminadas ni se publica metadata privada. Las semanales que ya contienen la story se adaptan al renderizar; antes de publicar una previa, su share se completa con CAS por dueño/periodo/versión, sin recalcular actividad ni cambiar el cooldown. No se reescriben shares existentes. Si una story previa recortó las series, se conoce el número de series pero no todos sus episodios: null y texto sólo de series. El parser del feed acepta el campo opcional validado y conserva compatibilidad con shares anteriores. [Verificación](../testing/2026-10-07-wrap-closing-series.md).


## 2026-10-07 — Novedades: calidad de metadatos independiente de fecha y publicación

Se acepta completar primero los campos ausentes con metadatos oficiales de TMDB:
consulta española inicial, sinopsis inglesa cuando falta y búsqueda de portadas oficiales.
La sinopsis inglesa queda etiquetada y su idioma se guarda separado del idioma del
lanzamiento. Se conserva el título legible español y la fecha/mercado/temporada originales.
Los fallos opcionales no suprimen fechas acreditadas ni borran portada/sinopsis conocidas.

La selección principal de Explorar y «Sale esta semana» exige portada HTTPS segura y
sinopsis no vacía, sin umbrales de popularidad o votos. Las obras limitadas se conservan
en una lista secundaria plegable con fecha, fuente y acciones; los libros sin ISBN siguen
siendo admisibles. Completarlas las devuelve automáticamente a la selección principal.
La clasificación se hace por obra después de agrupar modalidades y antes del límite
semanal. Fecha parcial y calidad limitada son dimensiones independientes.

Lo que esperas y los enlaces al anuncio conservan las elecciones personales. Abrir título
o portada dirige al catálogo existente o al detalle público del anuncio, sin escribir
catálogo ni pases. No se añade estado de publicación ni una segunda cola de avisos.
Estado: código/local/dev del 2026-10-07; producción pendiente en #1451 y #1449.
El rediseño visual Paper acordado se sigue en #1450. Evidencia en
`docs/testing/2026-10-07-novedades-quality.md`.


## 2026-10-07 — Inicio: la tarjeta crece en móvil; escritorio conserva su detalle (#1453/#1454)

Decisión del usuario: preservar portadas, narradora y piel Paper. Bajo 1100 px se
resumen Hoy, crónica, anuncios semanales y actividad en tarjetas visuales; al
pulsar, la tarjeta crece hacia su vista completa. Hoy mantiene acceso directo a
sesión. En PC se mantiene el contenido completo y solo se reduce Sale esta semana,
con acceso general a `/novedades`. Los laterales desplazan su propio contenido,
con altura calculada a partir de su posición real, incluyendo el saludo.

El detalle se entrega como slots del servidor y permanece montado en un diálogo
nativo: abrir no reinicia selección, reloj ni feed. Los estados sin obra en curso
siguen ofreciendo cola, colección o descubrimiento. Esqueletos equivalentes, foco
de vuelta, Escape, bloqueo de fondo y limpieza al navegar o cambiar de breakpoint.
La crónica carga StoryPlayer al pulsar y solo entonces se marca vista. Se fija su
identidad; las respuestas nuevas del servidor actualizan sus modelos y acciones
para que publicar/actualizar no deje controles antiguos. Las animaciones usan
origen superior izquierdo y cancelan solo sus propias transiciones al interrumpirse.

Se reutilizan consultas y acciones: sin migraciones, caché compartida ni datos
ficticios en producto. Los filtros sociales existentes pasan a una fila horizontal
bajo 640 px para que el primer post aparezca antes; no se añade navegación entre
paneles. El alcance no incluye el rediseño público de #1450. Verificación local y
límites en `docs/testing/2026-10-07-inicio-expandible.md`; publicación seguida en
#1453/#1454. La prueba intermitente previa de retirada de aviso se sigue en #1456.


## 2026-10-07 — Ocultar las barras de los laterales de Inicio en PC (#1457)

Ajuste visual solicitado por el usuario: las barras en medio de la pantalla
resultaban molestas. Los laterales conservan overflow-y:auto y la altura acotada,
con scrollbar-width:none y el equivalente WebKit, sin reserva de gutter. Se
mantiene el desplazamiento por rueda/touchpad/teclado para alcanzar todos los
anuncios desde el principio del feed. El cambio se limita a >=1100 px.

Prueba focal Chromium con el CSS real y contenido representativo: ambos laterales
sin barra ni gutter, rueda y PageDown desplazan el contenido; la página permanece
en scrollY=0. Bajo 1100 px la regla vuelve a overflow visible/max-height none.
Evidencia en docs/testing/2026-10-07-inicio-expandible.md.


## 2026-10-07 — Inicio móvil despliega sus detalles dentro de la página (#1457)

El usuario descarta el uso general de modales para ampliar y elige explícitamente
«Desplegar dentro de Inicio». Hoy, Novedades y Actividad pasan a regiones inline,
con un bloque abierto a la vez; se conserva el reproductor de crónica. Hoy y
Actividad transforman el resumen en cabecera para evitar portada/gráfico duplicados.
Las novedades mantienen su tarjeta junto a la crónica y despliegan el detalle a
ancho completo debajo. El contenido funcional sigue montado y la página conserva
su desplazamiento normal. Recoger devuelve foco a la tarjeta; el control al final
acerca el resumen al viewport si quedaba fuera. El cambio de ruta o de breakpoint
recoge los bloques, y la limpieza de useLayoutEffect también cubre Activity oculto.
El estado de obra, reloj y borrador del feed se mantiene.

La exclusión se coordina por contexto cliente en el layout de Inicio; los slots,
consultas y autorización siguen en servidor. Animación CSS grid0fr/1fr, visibilidad
plegada antes de hidratar, inert y movimiento reducido. La reserva semanal móvil
incluye el gap del detalle recogido (106px) para mantener el alto total al resolver
el streaming. PC conserva la presentación y los laterales de la decisión anterior.
Este acuerdo sustituye el uso de diálogos para los tres paneles; las decisiones y
specs previas se conservan como historia. Evidencia en docs/testing/2026-10-07-inicio-inline.md.


## 2026-10-07 — Transformación continua entre resumen y detalle de Inicio (#1457)

El usuario pide que cada apertura se perciba como transformación de un estado a
otro. El resumen y la cabecera permanecen en el mismo botón y se funden mediante
opacidad/posición; no se sustituyen con display:none. El contorno y la altura se
interpolan durante 460 ms, mientras el detalle entra 100 ms después. Recoger invierte
el recorrido. Las portadas semanales reducen su inclinación y separan sus lomos.

Se elimina la altura mínima que forzaba un salto de 64 a 106 px al recoger. La
preferencia de movimiento reducido prevalece también sobre las reglas del estado
expandido. Se conserva el comportamiento inline, el estado funcional y la
presentación de PC. Verificación focal de fotogramas y alcance en
`docs/testing/2026-10-07-inicio-motion.md`.


## 2026-10-07 — El resumen de Hoy es el mismo foco contraído (#1457)

Las dos capturas del usuario fijan el origen y el destino: conservar el título
«¿Qué has disfrutado hoy?» sobre el resumen y transformar su contenido en la
misma tarjeta de foco. TodayPicker entrega un único slot de TodayCard a
HomeExpandable; su portada, nombre y barra permanecen visibles y montados,
interpolando tamaño/posición. Meta, racha y acciones entran por filas animadas;
las estanterías se despliegan debajo. Se elimina el resumen duplicado por obra.

La sesión directa sigue disponible en el resumen, separada del botón que amplía.
Los enlaces/controles del foco contraído permanecen inert; abrir lleva el foco del
teclado a la tarjeta y recoger lo devuelve al botón, después de quitar inert.
El título de la obra mantiene dos líneas como máximo y el resumen conserva 106 px
incluso con nombres largos; al ampliar se expone el título completo. El título de
sección y la fecha añaden su altura al Inicio compacto; el esqueleto móvil y
el presupuesto del primer post reflejan esa cabecera solicitada. PC conserva la
composición completa; no cambian consultas, sesiones ni la crónica. Evidencia y
alcance en `docs/testing/2026-10-07-inicio-foco.md`.


## 2026-10-07 — Novedades y Tu semana transforman sus elementos originales (#1457)

El usuario extiende el acuerdo del foco de Hoy a Sale esta semana y Tu semana.
Se reutiliza el mismo contrato focus de HomeExpandable: títulos persistentes,
contenido montado y transformación de 460 ms. Sale esta semana pinta una sola
portada por obra en ReleaseWorkCard; el abanico contraído se convierte en las
mismas tarjetas, con datos y fechas progresivos. La tarjeta pasa de media fila a
ancho completo debajo de la crónica; sin crónica no reserva ese espacio vertical.
La caja transparente que ocupa la fila deja pasar el puntero, y el stage/controles
reciben sus clics, para conservar el reproductor accesible en ambos estados.

Tu semana reutiliza las siete barras de WeeklyStrip y las etiquetas de día; el
resto de actividad se despliega debajo. Se conserva el guard sin datos: no aparece
una semana de ceros en el detalle ni en PC. Los resúmenes siguen midiendo 96/54 px;
el esqueleto semanal deja de reservar el gap de la fila vacía del diseño previo.
PC y landing mantienen su composición anterior. Consultas, caché, traducciones y
acciones de dominio conservadas. Evidencia en `docs/testing/2026-10-07-inicio-shared.md`.


## 2026-10-07 — El cierre de novedades tiene espacio propio (#1457)

En Sale esta semana ampliado, la cabecera móvil reserva 44 px para Recoger
y 12 px de separación. El botón se alinea con el borde interior derecho;
el título y «Ver todas las novedades» respetan esa reserva, interpolada
durante el morph. Se corrige el solapamiento en tablet conservando las
portadas persistentes y la presentación de PC. Evidencia RED/GREEN en
`docs/testing/2026-10-07-inicio-shared.md`.


## 2026-10-07 — Tu semana alinea su cierre con el título (#1457)

El botón de Recoger conserva 44×44 px y centra su flecha en el eje vertical
de «Tu semana», tanto con gráfico como sin actividad. Su altura deja de
determinar la posición del icono respecto a la cabecera de 18 px. Ajuste
local en móvil, conservando morph y PC; evidencia RED/GREEN en
`docs/testing/2026-10-07-inicio-shared.md`.

## 2026-10-07 — Paper: portada y fecha por delante de controles repetidos

Inicio público conserva el diseño aprobado: mensaje de producto, abanico de hasta tres
portadas reales y cuatro obras semanales en tarjetas horizontales de dos columnas
(una en móvil). La columna del Inicio personal mantiene tres obras. No se inventan
portadas ni obras para rellenar un estado vacío.

Novedades usa tarjetas sin altura mínima, portada 72 px/56 px y título serif de 19 px.
Cada obra aparece una sola vez en el grupo de su próximo día publicado; si sólo quedan
avisos históricos o cancelados, se conserva su día real. El historial y las modalidades
permanecen dentro de la obra. Fechas parciales y calidad limitada siguen siendo ejes
independientes. Pendiente va en la fila del lanzamiento que ejecuta; los avisos siguen
siendo elecciones individuales por modalidad.

La procedencia/revisión por lanzamiento queda en un desplegable nativo con objetivo
táctil de 44 px, y la revisión global al pie. En móvil las fechas y acciones usan todo
el ancho de la tarjeta; esto evita apilar innecesariamente controles junto a la portada.
El color de la portada aporta una atmósfera discreta; se conservan los tokens Paper.
La lectura pública semanal se deduplica sólo dentro del render con React.cache y
cliente sin sesión, sin caché persistente ni estado privado compartido.

Estado: candidato local #1450; 44 unitarios y 19 casos build/start PASS, incluyendo
320/390/768/1280/1920 px y claro/oscuro. Integración/publicación pendientes. La mejora de
datos/enlaces anterior sí se publicó en PR #1452 (merge 9e3d45b5, 09:24:48 UTC; smoke
público 09:27:24 UTC del 2026-10-07). #1451 conserva la observación del enriquecimiento
diario. Evidencia visual en `docs/testing/2026-10-07-novedades-paper.md`.

## 2026-10-07 — Novedades: calendario lateral conservando el diseño Paper aprobado

El usuario acepta calendario lateral y pide conservar las tarjetas Paper e Inicio
aprobados. Se reutiliza ReleaseWorkCard y su CSS sin cambios; el calendario tiene
estilos propios. En escritorio es lateral sticky y en móvil precede a la agenda.

La lista muestra un mes o un día. Cada modalidad con día exacto marca su fecha real:
la misma obra puede aparecer en meses distintos, pero una sola vez en la lista del
período. Dentro de la tarjeta conserva todos sus lanzamientos y avisos. Un anuncio con
mes va a ese mes sin asignarle día; año/unknown permanece en una vista global.
Información limitada es una vista accesible arriba, también en días mixtos, sin
atravesar los otros meses. La calidad y la precisión siguen siendo ejes independientes.

mes/dia/vista viven en la URL mediante el History API integrado con useSearchParams.
Cambiar período usa los datos de la petición ya recibidos; filtros/acciones mantienen
su contexto, historial nativo y retorno al login. No hay caché de elecciones personales,
consulta nueva para cambiar mes ni migración. La ficha enfocada se cuenta en el mapa,
se muestra una sola vez arriba y conserva el mes implícito al cerrarse con un filtro.

Estado: candidato local en PR #1455; integración/publicación pendientes en #1450.
Evidencia y límites: docs/testing/2026-10-07-novedades-calendar.md.

## 2026-10-07 — Volver arriba en Novedades móvil

Se añade a petición del usuario un control flotante Paper, sólo bajo 768 px, visible
después de bajar 480 px. Se coloca a la izquierda con separación de la barra inferior
y safe-area, dejando libre la zona derecha de la mascota. Su objetivo mide 44 px.

La suscripción pasiva usa useSyncExternalStore con snapshot SSR falso y limpieza del
listener. Al activar, enfoca el h1 de su propia página y vuelve a scroll 0, suave o
instantáneo según prefers-reduced-motion. No cambia URL, filtros ni período. Se monta
también en estados de error/vacío, fuera del Suspense de los datos.

Estado: candidato local de PR #1455; publicación pendiente en #1450. Tres regresiones
RED→GREEN, 26 focales de página/calendario, 24 E2E y 548 archivos/5441 unitarios PASS.
Los dos timeouts iniciales de escaneo y su control aislado se conservan en #1459.

## 2026-10-07 — Volver arriba: lado derecho por preferencia del usuario

El usuario solicita mover el control móvil de izquierda a derecha. Conserva su
separación de la barra inferior y el safe-area. Si está la compañera flotante, el
control se eleva para mantener pulsables ambos elementos. No cambia la navegación.

## 2026-10-07 — Novedades: un panel Paper para tipos, mercado y vistas

El usuario pide agrupar y mejorar la estética de los filtros. Se reúnen en una
superficie Paper: Tipo de obra segmentado 2×2 en móvil y cuatro columnas desde 640 px,
Mercado y Aplicar alineados, y las vistas mensuales con sus contadores al pie. Se
mantienen los tokens, objetivos de 44 px y estados accesibles de selección/foco.

ReleaseCalendarViews se extrae de la agenda para componerlo dentro de ReleaseFilterControls.
Continúa usando el mismo estado de URL y los datos recibidos; tipo/mercado conservan
mes/día/vista, y cambiar de vista no pide anuncios nuevos. El botón compacto conserva
el nombre accesible Aplicar filtros. Las tarjetas, el calendario y el Inicio aprobados
no cambian. Sin migración, consultas nuevas ni caché adicional.

Estado: candidato verificado de PR #1455; integración/publicación pendientes en #1450.
Evidencia funcional y visual en docs/testing/2026-10-07-novedades-calendar.md.

## 2026-10-07 — Novedades: plegar el panel aprobado sin perder cambios

El usuario aprueba los filtros agrupados y pide poder ocultarlos. El panel empieza
abierto para conservar la presentación aprobada, y la cabecera permite Ocultar filtros
/ Mostrar filtros. Cerrado resume el tipo y mercado aplicados. El botón mantiene el
foco y declara el estado y el cuerpo controlado; los controles ocultos quedan fuera
de la navegación accesible.

El cuerpo se oculta sin desmontarse: un cambio de mercado aún no aplicado permanece
al abrirlo de nuevo. Plegar no aplica filtros, no cambia URL, vista ni período y no
introduce persistencia o consultas. Estado: candidato en PR #1455; publicación
pendiente en #1450. Evidencia en docs/testing/2026-10-07-novedades-calendar.md.

## 2026-10-09 — Comparar bibliotecas: Obras y Gustos como perspectivas separadas

En el brainstorming de §7.25, el usuario elige partir del grupo completo y explorar
parejas o tríos dentro de una selección personal guardada. El grupo no es un club
ni un espacio compartido con invitaciones. La entrada reúne libros, películas y
series, con filtros posteriores por formato.

Se separan **Obras** (coincidencias de títulos concretos, Venn y notas por obra) y
**Gustos** (conexiones por autores, directores y géneros). En Gustos se distinguen
explícitamente consumo y preferencia según valoraciones: consumir algo no significa
que guste. La afinidad se expresa mediante hallazgos respaldados por obras, sin
porcentaje global en esta propuesta.

El recorrido de libros y películas es lo terminado; el usuario acepta una excepción
para las series en curso. Pendientes y «Lo que esperamos juntos» quedan como posible
experiencia separada. Los criterios precisos de series, notas repetidas, muestras y
presentación permanecen en el diseño pendiente, no son contratos de implementación.

Estado: acuerdos de producto documentados, propuesta escrita pendiente de revisión;
sin cambios de aplicación ni esquema. Seguimiento en #1462 y detalle en
docs/superpowers/specs/2026-10-09-comparar-bibliotecas-design.md.

## 2026-10-10 — Comparación de bibliotecas con identidad visual propia

El usuario pide una sección especialmente visual e impactante y autoriza apartarse
del diseño actual para conseguirlo. Se presenta una maqueta interactiva llamada
«Entre nosotros», con mapa del grupo, cruces Venn y perspectivas de consumo y notas.
La libertad visual es una decisión del usuario; la composición concreta sigue siendo
una propuesta para revisar. No se implementa la feature ni se cambian reglas de datos.

Detalle y comprobación en
docs/superpowers/specs/2026-10-10-entre-nosotros-mockup.md. Seguimiento en #1462.

## 2026-10-10 — Probar pilas de portadas dentro del Venn

El usuario pide probar en la maqueta las portadas dentro de las intersecciones y
actualizar el mismo sitio. Cada zona muestra una muestra de hasta tres portadas y
el recuento total; la pila seleccionada se abre en abanico. En móvil se reduce a
una portada por zona. Las obras se abren desde una selección inmediatamente debajo
del diagrama, conservando notas y contexto. El Venn ocupa el ancho disponible.

Es una prueba visual solicitada, no la aprobación del diseño final ni una nueva
regla de afinidad. Se mantienen áreas esquemáticas, filtros y cruces exactos.
Seguimiento y revisión dentro de #1462.

## 2026-10-10 — Libertad de composición, paleta de Biblioshare

El usuario precisa que apartarse del estilo actual buscaba quitar sobriedad, pero
la sección debe conservar los colores de la app. La libertad anterior se refiere
a composición y expresividad, no a sustituir su identidad cromática.

La maqueta Entre nosotros adopta los valores de `src/app/globals.css`: papel cálido,
superficie crema y terracota en claro; espresso y terracota luminosa en oscuro.
Los colores para distinguir personas usan los acentos secundarios de la app.
Se mantienen la composición, tipografía expresiva, pilas e interacciones. #1462.

## 2026-10-10 — Evaluar el Venn con portadas reales y transiciones

El usuario pide portadas reales para valorar mejor la composición del Venn y
animaciones entre estados. La maqueta incorpora las 26 portadas, manteniendo
los colores de Biblioshare en la interfaz. El movimiento ayuda a seguir las
selecciones y cambios de contenido; se desactiva con movimiento reducido.

Es una iteración de la maqueta: conserva datos ficticios, reglas ilustrativas,
iframe aislado y CSP, sin implementar la feature ni conectar datos de usuarios.
La procedencia de las imágenes se conserva en el proyecto del sitio. #1462.

## 2026-10-10 — Continuidad de las portadas al explorar un cruce

El usuario quiere reconocer cómo las historias del mapa se distribuyen al abrir
el Venn y pide suavizar los cambios. La maqueta conserva la identidad de cada
portada durante el recorrido, desde una muestra central de los cruces seleccionados
hasta su región exacta. La transición dura aproximadamente un segundo, con salida
y llegada graduales, y respeta movimiento reducido. Se mantiene la posición de
la página al explorar para no interrumpir visualmente el recorrido.

Es una decisión de interacción para evaluar en la maqueta, sin modificar las reglas
de consumo o afinidad ni implementar todavía la feature. Seguimiento en #1462.

## 2026-10-10 — Recorrido reversible y velocidad intermedia en la maqueta

El usuario pide que las portadas regresen a la pila al volver al mapa y un ritmo
intermedio entre las primeras transiciones y la versión de 1,1 segundos. La maqueta
usa recorridos de 850 ms en ambos sentidos, con un escalonado breve y la misma
curva suave. Se conserva la identidad de las obras y se limpia el movimiento al
interrumpirlo. Las propuestas para aprovechar el espacio libre siguen abiertas;
no se da por aprobado un rediseño de la composición. Seguimiento en #1462.

## 2026-10-10 — Probar detalle lateral y zoom guiado en Entre nosotros

El usuario pide materializar las propuestas de composición y plantea acercarse
a las zonas para revelar el resto de portadas. La maqueta amplía su ancho en
escritorio, sitúa el detalle junto al Venn y añade hallazgos con evidencia visual.
Se prueba una navegación por niveles (pilas, seis portadas, todas) con vuelta
explícita al Venn completo. Así cada acercamiento conserva un cruce identificado
y portadas legibles, sin introducir todavía zoom o desplazamiento libre.

Los hallazgos de consumo se mantienen en Obras; los acuerdos y diferencias de
valoración, con sus notas y muestra, aparecen en Gustos. La propuesta está
materializada para evaluación, no constituye la implementación ni la aprobación
definitiva de la feature. Seguimiento en #1462.

## 2026-10-10 — Mantener la exploración de Entre nosotros dentro del lienzo

Por indicación del usuario, el prototipo abandona el detalle lateral de la
iteración anterior. Grupo, Venn, despliegue de portadas y detalle de obra son
estados de un mismo lienzo. Los hallazgos se integran en su superficie y las
obras se abren con una transición de portada; el regreso conserva el cruce y el
zoom. No se abren modales de obras ni del editor de selección. El detalle desde
Gustos sigue la misma interacción, con vuelta a su conexión anterior.

Se mantiene el zoom guiado por niveles, la separación entre consumo y valoración
y las reglas de visibilidad. Es la dirección de exploración de la maqueta;
la implementación en la app sigue pendiente en #1462.

## 2026-10-10 — Probar cámara libre y foco visual en el Venn

El usuario amplía la exploración: rueda para acercarse, arrastre para desplazar
el lienzo y desenfoque del contexto al elegir un cruce. La maqueta sustituye el
zoom exclusivamente guiado por una cámara continua, manteniendo botones de zoom
y encuadre. Las portadas aparecen por tramos de proximidad y conservan el vínculo
espacial con su región. Se mantiene nítida la selección y se difuminan los demás
cruces. El arrastre dentro de una colección no cambia su foco ni abre obras.

La posición se conserva al volver de una obra y al restaurar la maqueta. Siguen
vigentes la paleta, la navegación dentro del lienzo, la separación entre consumo
y gustos y las reglas de visibilidad. Es una prueba de interacción en Sites;
la evaluación e integración de la feature continúan en #1462.

## 2026-10-10 — Tres niveles de exploración con rueda en Entre nosotros

Tras probar el zoom continuo, el usuario prefiere tres destinos estables: Venn
general, cruce con todas sus obras y detalle de una obra. Esta dirección sustituye
el revelado progresivo por escala de la iteración anterior. La rueda entra en el
cruce bajo el cursor y, desde él, abre la portada señalada. En sentido contrario
se retrocede un nivel. Un gesto continuo no puede encadenar varios saltos.

El arrastre mueve la colección sin cambiar de cruce. Las portadas se distribuyen
para caber juntas en escritorio; en pantallas estrechas se conserva un tamaño
legible y se arrastra para recorrer la colección completa. Siguen vigentes las
transiciones suaves, el desenfoque del contexto y la navegación dentro del lienzo.
La implementación y evaluación de la feature continúan en #1462; esta decisión
solo cambia la maqueta publicada en Sites.

## 2026-10-10 — Acercar la cámara a la portada y retirar el arrastre libre

El usuario mantiene los tres niveles y pide que el detalle se alcance acercando
la cámara a la portada dentro de su colección. Las demás portadas permanecen
en sus posiciones, desenfocadas detrás; regresar recorre el mismo trayecto en
sentido inverso. El detalle ya no sustituye la colección por una escena sin ella.

Se retira el desplazamiento libre del lienzo, tanto por arrastre como por flechas:
el encuadre se calcula a partir del cruce o de la obra. Las colecciones estrechas
amplían la altura del lienzo para mantener todas las portadas accesibles mediante
el desplazamiento normal de la página. Se conservan rueda por niveles, clic,
movimiento reducido y paleta. Sigue siendo una prueba en Sites; #1462 mantiene
pendiente la implementación en Biblioshare.

## 2026-10-10 — Un único recorrido entre la pila del Venn y el cruce completo

La revisión de la maqueta identifica saltos al sustituir las pilas y recalcular
el diagrama antes de animar la cámara. Se conserva la geometría del mundo entre
niveles y se coordinan durante 720 ms el zoom, la altura visible y el despliegue
de cada portada desde la pila. El regreso recorre esa transformación al revés;
si se interrumpe, continúa desde las posiciones visibles. Las colecciones móviles
siguen creciendo en altura y el zoom a una obra conserva su destino. Es una
corrección de continuidad en el mockup de Sites; la feature sigue en #1462.

## 2026-10-10 — Diseño visual de Entre nosotros validado

Tras revisar la transición entre Venn general y cruce, el usuario confirma:
«Ok veo bien el diseño». Queda validada como referencia visual la versión 14 del
[mockup publicado](https://biblioshare-entre-nosotros.borjar20.chatgpt.site): paleta
de Biblioshare, pilas de portadas reales, exploración dentro del lienzo por niveles
general/cruce/obra, transiciones reversibles y fondo difuminado, sin arrastre libre.
La aprobación corresponde al diseño y la interacción del prototipo. La integración
con datos reales y las reglas de producto pendientes continúan en #1462.

## 2026-10-10 — Elegibilidad del recorrido en Entre nosotros

El usuario acepta la propuesta de contar libros y películas terminados al menos
una vez y series desde el primer episodio visto, incluidas las abandonadas.
Las series muestran el progreso y su estado: compartir título no implica haber
visto los mismos episodios. Cada obra cuenta una sola vez por persona, aunque
tenga varias lecturas o visionados. Los pendientes no entran en estos conjuntos.

Se mantienen las restricciones de visibilidad de quien consulta. La compatibilidad
con registros históricos/importados sin episodios detallados y la elección de
valoraciones siguen dentro del diseño pendiente de #1462. Esta regla de producto
no acredita implementación ni modifica los datos existentes.

## 2026-10-10 — Nota representativa de libros y películas en Entre nosotros

El usuario acepta usar la nota de la última lectura o visionado terminado para
comparar libros y películas. Una valoración posterior sustituye a la anterior;
no se promedian las distintas lecturas de una persona. Si ese último recorrido
terminado no tiene nota, se muestra «Sin valorar», sin recuperar una nota antigua.
Mientras una relectura o nuevo visionado sigue en curso, se conserva la nota del
último recorrido terminado. La elección se aplica a registros visibles para quien
consulta. Las valoraciones de series se concretan por separado en #1462.

## 2026-10-10 — Separar nota general y comparación de episodios en Entre nosotros

El usuario aprueba mostrar la nota general explícita de una serie, cuando exista,
junto al progreso de cada persona. Las notas de episodios forman una comparación
separada: solo se comparan episodios vistos y puntuados por ambas personas, con
el número de episodios que sustenta el hallazgo. «Coincidencias en 6 episodios»
no equivale a una valoración de la serie completa; no se transforma la media de
episodios en una nota general ni se interpreta la ausencia de nota como cero.
Esta regla concreta el diseño de #1462; su implementación sigue pendiente.

## 2026-10-10 — Muestra mínima para tendencias de gustos en Entre nosotros

El usuario aprueba exigir al menos tres obras valoradas por persona dentro del
género, autor o director analizado para presentar una tendencia de gustos. Las
personas pueden haber valorado títulos distintos dentro de ese ámbito. Este
mínimo habilita el análisis; por sí solo no demuestra afinidad ni entusiasmo.

Una sola obra compartida puede sustentar un hallazgo concreto con sus notas.
Con una o dos obras se muestran los datos y coincidencias sin generalizar sobre
preferencias. Los recuentos de consumo siguen disponibles con cualquier tamaño
de muestra y aunque no existan valoraciones. La feature continúa en #1462.

## 2026-10-10 — Umbrales de hallazgos sobre una obra en Entre nosotros

El usuario aprueba estos criterios en escala de 1 a 10 para las personas
mencionadas en un hallazgo sobre una misma obra:

- «Os encantó»: todas le dieron al menos un 8.
- «Notas parecidas»: diferencia máxima de un punto entre la nota mayor y la menor.
- «Diferencia de opinión»: diferencia de al menos tres puntos entre esas notas.

Cada hallazgo muestra sus personas y notas. «Notas parecidas» puede expresar
también una valoración baja compartida; no equivale a entusiasmo. Se necesitan
notas existentes de todas las personas incluidas en la afirmación. Son criterios
para obras concretas, no un porcentaje global de compatibilidad ni una fórmula
de tendencias por género o creador. La implementación permanece en #1462.

## 2026-10-10 — Selecciones de Entre nosotros limitadas a personas seguidas

El usuario limita la elección de otras personas a aquellas a las que sigue.
El selector usa seguimientos aceptados; no permite añadir cualquier perfil
público por el mero hecho de ser visible ni solicitudes todavía pendientes.
No se exige seguimiento mutuo. Se conserva la posibilidad de incluir al dueño
de la selección o comparar solo a otros amigos, y de guardar distintas
selecciones personales. Los datos consultados respetan los permisos vigentes
del observador. La implementación de esta regla continúa en #1462.

## 2026-10-10 — Entre nosotros pensado para grupos de cinco a diez personas

El usuario prevé grupos habituales de entre cinco y diez personas. El mapa debe
permitir entender ese grupo completo y profundizar en dos o tres participantes
mediante el Venn. Este tamaño orienta el diseño; no equivale a aprobar todavía
un límite máximo obligatorio.

La especificación `docs/superpowers/specs/2026-10-10-entre-nosotros-design.md` reúne
los acuerdos y distingue las propuestas nuevas para revisión. La feature sigue
sin implementar, con seguimiento en #1462.

## 2026-10-10 — Plan de implementación de Entre nosotros

Tras recibir la especificación consolidada, el usuario pide preparar el plan.
La especificación del 2026-10-10 pasa a ser su base: selecciones privadas de dos a
diez participantes seguidos, Venn de dos o tres, reglas de consumo/valoración y
el lienzo visual aprobado. El plan en `docs/superpowers/plans/2026-10-10-entre-nosotros.md`
separa dominio, persistencia, lecturas autorizadas, interfaz, movimiento y pruebas.
Sus detalles de implementación quedan para revisión; no registra código ejecutado,
migraciones aplicadas ni publicación. #1462 conserva el trabajo pendiente.


## 2026-10-10 — Entre nosotros: selecciones privadas y lectura bajo permisos vigentes (#1462)

La implementación concreta el diseño en grupos guardados de 2 a 10 participantes,
contando al dueño si está incluido; el tamaño habitual previsto sigue siendo 5–10.
El dueño puede comparar únicamente a otras personas. Añadir otra persona exige
seguimiento aceptado del dueño hacia ella, sin reciprocidad ni admisión por perfil
público solamente. Guardar una persona no concede acceso a su biblioteca.

Se usan dos tablas privadas con RLS del dueño y RPC invoker. Lock del padre,
revisión opaca, grants por columna y constraints diferibles mantienen las garantías
también con DML directo. El UUID de miembro no tiene FK de Auth: eliminar una cuenta
conserva un puesto no disponible; el lector entrega solo su slotId sin identidad,
nombre ni avatar. Retirar/reordenar no exige recuperar el follow; el reemplazo
atómico sí revalida todas sus altas, incluso las que permanecen en la lista.

La lectura pagina `passes` y `episode_watches` bajo sesión/RLS y revalida al terminar.
Cambio de revisión durante la carga devuelve conflicto: no presenta miembros nuevos
no leídos como cero obras. Los revocados pierden evidencia/catálogo exclusivo y
contribución a cobertura. Acceso recuperado durante la carga espera a una lectura
nueva. Metadatos ausentes conservan pertenencia con `metadataMissing` y copy de
respaldo, sin hidratar catálogo. Cada action autentica; no hay service role,
cliente sin sesión, `use cache`, localStorage ni persistencia compartida de evidencia.

## 2026-10-10 — Entre nosotros: historial, regiones y muestras explícitas (#1462)

Libros/películas se incluyen al terminarse al menos una vez; series al registrar
al menos un episodio, incluidas abandonadas. Una obra cuenta una vez por persona.
Último terminado decide la nota de libro/película; una nota ausente no recupera
la anterior. Si falta una fecha se declara orden incierto; el desempate usa fecha
de finalización conocida, creación e id. Series conservan nota general del pase
activo en curso o último cerrado, y notas de episodios por separado; el último
visionado de cada episodio conserva también una nota nula. Episodios sin pase
cuentan; progreso actual cuenta episodios distintos del pase activo no pendiente.

Las regiones Venn son exactas respecto a la pareja o trío activo, aunque otra
persona del grupo haya consumido la obra. Notas ausentes no alteran pertenencia
ni se interpretan como cero. «Os encantó» exige cada nota ≥8, «Notas parecidas»
máximo−mínimo ≤1 y «Diferencia de opinión» máximo−mínimo ≥3. Episodios comunes
requieren notas de cada persona seleccionada y al menos dos personas; una región
individual no produce una comparación de episodios.

Tendencias exigen tres obras únicas valoradas por cada persona mencionada dentro
de la categoría. Sin muestra suficiente se muestran hechos sin generalizar.
Consumo y valoración se ordenan por su propia evidencia; `eligibleTotal` cuenta
todas las obras elegibles de la persona, incluso fuera de la categoría o sin
metadatos. No hay porcentaje global de compatibilidad ni se aplican umbrales de
hallazgos por obra a medias de categorías.

## 2026-10-10 — Entre nosotros: continuidad del lienzo y frontera de sesión (#1462)

La portada original acompaña general → cruce completo → obra: 720 ms entre niveles,
850 ms mapa/Venn, retorno simétrico y movimiento reducido. Sin arrastre libre,
desplazamiento por flechas, modales ni paneles laterales para explorar evidencia.
En móvil crece la altura del lienzo y se usa el scroll normal de la página;
crema, espresso, terracota y portadas reales mantienen la paleta de Biblioshare.

La frontera de sesión oculta evidencia al comprobar identidad. Un focus/visibility
nuevo invalida el resultado auth en vuelo y pide una comprobación fresca tras
terminar; máximo una petición auth activa. Actor distinto o ausente desmonta
el contexto; el mismo actor lo conserva. Respuestas antiguas de auth/acciones no
restauran evidencia de otra identidad. Unmount no crea trabajo en cola.

Estado: código, esquema y grants verificados en local/dev el 2026-10-10;
producción intacta e integración/publicación pendientes. Estas decisiones
concretan las entradas de diseño anteriores; evidencia y rondas en
`docs/testing/2026-10-10-entre-nosotros.md`. Los pendientes y «Lo que esperamos
juntos» no entran en esta entrega y siguen registrados en #1462.


## 2026-10-10 — Entre nosotros: espacio real de etiquetas y retorno al origen (#1462)

El mapa reserva el tamaño CSS de las etiquetas de dos líneas y la huella de
las portadas rotadas. La anchura medida del lienzo determina tanto el tamaño
compacto de nombre como sus coordenadas; el radio horizontal respeta sus bordes
y el radio vertical crece hasta que la disposición ordinaria dispone del espacio
necesario. La altura se recorre mediante scroll normal. Nombres, conexiones y
pilas continúan usando una única fuente de coordenadas. El pequeño desplazamiento
de las tres portadas de una pila del mapa cabe también en esa reserva.

El retorno por teclado recuerda la pareja no inicial, región o categoría que
abrió la evidencia. Gustos restaura su categoría en el padre que sobrevive al
desmontaje del lienzo; si una recarga elimina el origen, el foco alcanza un
control superviviente. El borrado inline enfoca Cancelar al abrir y restaura
Eliminar al cancelar. Los relojes y contratos de movimiento anteriores se
conservan. Evidencia de esta corrección y límites de ejecución en
`docs/testing/2026-10-10-entre-nosotros.md`, ronda final de correcciones.

**Aclaración de implementación tras la re-revisión (2026-10-10):** el retorno
exacto a una región poblada todavía enfoca su primera portada; el resto menor
está confirmado y seguido en [#1472](https://github.com/borjar20/Biblioshare/issues/1472).
Se conserva el comportamiento de producto decidido —restaurar su control de
origen—, pero no consta completamente implementado. Los retornos a pareja,
categoría, portada y región vacía sí tienen la evidencia descrita en el informe.

## 2026-10-07 — Crónica a ancho completo y novedades Paper en Inicio (#1457)

Al abrir Sale esta semana bajo 1100 px, Tu crónica ensancha de media fila a
la fila completa durante el mismo morph; al recoger vuelve al resumen. El período
se reparte en varias líneas y conserva altura flexible, sin elipsis. HomeWrapUp
mide su alto real para dejar 10 px antes de las novedades sin bloquear el botón.

Las obras ampliadas usan ReleaseWorkCard y el mismo módulo Paper de `/novedades`
incorporado en main por #1455: portada, tipografía, fondo y fechas sin el separador
antiguo. Inicio mantiene su abanico con una portada persistente por obra y el
escritorio compacto; las acciones y consultas conservan su alcance. El fondo
ambiental de Inicio usa la misma imagen como fondo CSS, sin duplicar la portada
principal durante el morph. Evidencia en `docs/testing/2026-10-07-inicio-shared.md`.

## 2026-10-07 — Ver todas las novedades cierra el bloque semanal de Inicio (#1457)

El acceso al calendario se sitúa después de las tarjetas, centrado y con 44 px de
altura táctil y 12 px de separación. La cabecera personal de Sale esta semana
queda para el título y su cierre centrado; en móvil el enlace aparece con el mismo
despliegue de la tarjeta. El estado sin anuncios/error mantiene ese acceso al pie.
La landing pública conserva su cabecera. Sin cambios de consultas ni de copy.
Evidencia en `docs/testing/2026-10-07-inicio-shared.md`.

## 2026-10-07 — Abanico semanal centrado bajo el título (#1457)

En el resumen móvil de Sale esta semana se centra el conjunto visual de portadas,
con su ancho derivado de las una, dos o tres obras que puede traer el bloque.
La misma tarjeta interpola su padding lateral hacia el estado ampliado, conservando
las portadas y su morph; el lateral de PC mantiene su geometría compacta.
Evidencia RED/GREEN en `docs/testing/2026-10-07-inicio-shared.md`.

## 2026-10-07 — Resúmenes de crónica y semana con el mismo margen (#1457)

Las dos tarjetas móviles comparten 11 px de relleno interior. Con el borde, los
títulos empiezan a 12 px de los lados superior e izquierdo. Se iguala su altura
de línea a 18,4 px; el título semanal conserva el extremo de 28 px al ampliarse.
La cabecera absoluta semanal y su título nativo invisible reservan el mismo ancho.
El abanico sigue centrado y las dimensiones ampliadas y de PC conservan su alcance.
Evidencia en `docs/testing/2026-10-07-inicio-shared.md`.

## 2026-10-09 — Docs para agentes: guía corta, sin banners de delta en la cabecera

`AGENTS.md`, `CLAUDE.md`, `docs/agents/` y las definiciones de `.claude/agents/` se reescriben
para modelos actuales: mismas reglas, explicando el porqué una vez y sin repeticiones ni
énfasis en mayúsculas, que estos modelos sobreinterpretan. Los subagentes apuntan a los docs
canónicos en vez de copiar reglas que se quedan viejas (`supabase-schema` seguía mandando abrir
INSERT del catálogo a `authenticated`, cerrado desde #674/#725; `qa-verifier` limpiaba
`diary_entries`). `.codex/agents/*.toml` pasan a ser espejo literal de `.claude/agents/`.

Los docs canónicos dejan de acumular banners «Delta …» al principio: los 40 de `data-model.md`
(≈300 líneas antes de §0) pasan a «Deltas pendientes de integrar (vigentes)», al final del cuerpo,
sin cambiar su texto. Siguen siendo vigentes porque algunos describen objetos sin sección propia.
Un cambio nuevo se documenta en la sección del objeto; la evidencia, en `docs/testing/`.

## 2026-10-10 — Integración de Entre nosotros y gate dedicado

La entrega de Entre nosotros se integra con el main vigente mediante PR #1474.
El esquema privado aditivo ya está aplicado en producción: catálogo, hashes de
funciones, ocho políticas, cuatro triggers y grants idénticos a desarrollo; advisors
sin hallazgos nuevos. No se siembran datos productivos. Una retirada de la UI conserva
las tablas y selecciones guardadas para evitar pérdida de datos.

CI ejecuta build → smoke → comparaciones con Supabase local, autenticación/acciones/RLS
reales y 1.205 pases; cada gate posee su servidor de producción, un worker y cero
reintentos. Los specs usan el origen configurado, sin fijar localhost. Se corrige
el foco al volver de un cruce poblado (#1472) y se retiran dos claves sobrantes (#1473).
La ilustración promocional se guarda en docs/marketing como imagen de concepto.

## 2026-10-10 — Llevar la composición de Sites al producto de Entre nosotros

La primera implementación conservaba el dominio y el zoom, pero su jerarquía visual
se alejaba del prototipo aprobado. Se adopta su composición con los tokens de la app:
hero sans, controles compactos, mapa con avatares seleccionables y curvas de grosor
según coincidencias, pilas y tarjetas con portadas reales. Los colores dependen del
puesto guardado, por lo que permanecen al explorar parejas y tríos. El abanico central
usa tres posiciones acotadas incluso cuando se conservan obras visitadas en otras vistas.

El contador central representa obras únicas compartidas por alguna pareja; el estante
representa las compartidas por todas las personas disponibles. Gustos presenta juntos
dos gráficos diferenciados: área proporcional a obras únicas consumidas y medias de
valoraciones sobre diez, con muestra y rango. La escala de cinco y los datos ficticios
del prototipo no se trasladan al producto. Se mantienen los niveles guiados, el blur,
el retorno simétrico y el foco en el control exacto que abrió el recorrido.

La composición vive en CSS Modules locales, sin cambiar estilos globales, fuentes,
dependencias, lectores ni permisos. El contraste visual se verifica con la app en
build/start y capturas a 1280, 430 y 320 px en claro y oscuro. Evidencia y límites en
`docs/testing/2026-10-10-entre-nosotros-visual.md`.

## 2026-10-10 — Carga visual de Entre nosotros

La comparación y el detalle de obra usan una misma ilustración de carga: tres
círculos translúcidos y portadas simbólicas que se reúnen suavemente en el cruce.
Se dibuja con SVG y CSS Modules, sin imágenes remotas, dependencias, temporizadores
ni porcentajes inventados. El componente no recibe participantes ni obras: la
invalidación de evidencia al cambiar grupo, formato o permisos sigue intacta.
El detalle usa la variante compacta. Se conservan las etiquetas traducidas en una
región de estado y la preferencia de movimiento reducido deja un dibujo estático.

## 2026-10-10 — Marco estable y relevo de carga en Entre nosotros

La rueda deja de controlar los niveles de zoom para permitir desplazamiento nativo.
Mapa, Venn, cruce y obra mantienen un marco de altura responsive constante; la altura
del contenido sigue creciendo para alcanzar todas las portadas y episodios mediante
scroll interior. La barra de retorno permanece accesible y la navegación conserva
el desplazamiento y foco del origen. Las obras se abren al comienzo de su contenido.
Se retira el clasificador de gestos de rueda al no tener consumidores.

El loader y el resultado comparten el marco. Un fundido CSS de 420 ms retira solo
la ilustración decorativa y presenta los datos nuevos, sin retrasar la petición ni
retener evidencia invalidada. La salida se acota a la secuencia de carga y el
movimiento reducido muestra el resultado directamente. Los gráficos de Gustos
conservan su altura natural; sus exploraciones usan el mismo marco de lienzo.

## 2026-10-10 — Entrada a obra en pantallas de poca altura

El marco fijo no debe dejar la portada o el título debajo de los controles de
participantes. Al entrar en una obra se mide la posición natural de su barra de
retorno y se desplaza únicamente el contenido del lienzo hasta ella, tanto al
comenzar como al acabar la transición. La banda de selección sigue accesible por
encima. El scroll de la página no cambia y volver recupera la posición del cruce.

## 2026-10-10 — Retorno visible bajo la cabecera de la app

El scroll nativo puede dejar el lienzo parcialmente bajo la cabecera sticky de la
app. Al abrir una obra, se conserva la entrada por scroll interior y solo se
ajusta la página si su botón de retorno está realmente oculto por una cabecera
sticky/fixed. El ajuste mínimo deja 12 px de separación y no cambia la altura
del marco ni el origen guardado; volver recupera ambos scrolls. Las entradas
visibles no desplazan la página. Esta precisión sustituye la garantía absoluta
de no desplazar la página del registro anterior, que dejaba el retorno oculto
en el recorrido móvil hasta la última portada.

## 2026-10-11 — Entre nosotros: verificación de sesión silenciosa y dueño incluido por defecto (#1479, #1483)

**Frontera de sesión.** Al volver el foco, el explorador ya no se oculta siempre
mientras `getUser()` contesta: esa ocultación hacía parpadear la pantalla y perder
el scroll en cada alt-tab. La garantía que la motivaba se conserva con una señal
síncrona: las cookies de sesión de Supabase (`sb-*-auth-token`). Si son las mismas
que se confirmaron para quien mira, otra cuenta no puede estar detrás; la evidencia
sigue visible y `getUser()` se comprueba en segundo plano. Si cambiaron (logout,
login de otra cuenta en otra pestaña, refresco de token ajeno), se oculta en el
propio evento de foco, antes de la red, también cuando ya hay una comprobación en
vuelo. Un fallo o una identidad distinta ocultan o desmontan igual que antes. El
refresco de token propio (`TOKEN_REFRESHED` de la misma cuenta) actualiza la
referencia. Se elige frente a `getSession()` porque supabase-js serializa
`getUser()`/`getSession()` con un lock y la comprobación local esperaría a la red.
Precisa la entrada «continuidad del lienzo y frontera de sesión» y el acta #1470:
se sigue verificando en cada foco; solo deja de ocultarse cuando nada ha cambiado.

**Dueño por defecto.** Crear un grupo empieza con el dueño incluido, en el primer
puesto (que fija su color), mediante el interruptor «Incluirme en la comparación».
El dueño ya no aparece como un candidato más en la búsqueda. Desmarcarlo mantiene
la opción acordada de comparar solo a otras personas; volver a marcarlo lo coloca
de nuevo primero. Sin cambios de esquema ni del límite de 2–10 participantes.
## 2026-10-11 — Entre nosotros: editor de grupos como hoja y estado vacío con salida (#1486)

- **Hoja.** El editor deja de estar incrustado sobre el lienzo y se abre en un
  `<dialog>` nativo con `showModal`, como las demás hojas del repo: Escape, trampa de
  foco y fondo inerte; pegado abajo en móvil y centrado en `lg`, con cabecera, cuerpo
  desplazable y pie fijo con Cancelar/Guardar. No reutiliza `SheetShell` porque su
  botón de cierre se traduce con el namespace `sagaEditor` (unos 12 KB) y esta ruta
  solo carga `comparisons`; copia su chasis y su cierre al cambiar de ruta (#448).
- **Quién está.** Arriba, fichas con avatar en el orden del grupo: «Tú» primero (lo
  controla «Incluirme», #1483) y cada persona con «Quitar a {nombre}». Debajo, búsqueda
  y la lista de seguidos con avatar; el avatar es `aria-hidden` para que el nombre
  accesible de cada casilla siga siendo solo el nombre.
- **Sin «Deshacer».** La issue suponía que un aviso con deshacer encajaba con la app,
  pero ningún borrado de Biblioshare lo usa: todos confirman. Se conserva la
  confirmación en línea, dentro de la hoja.
- **Sin reordenar.** El orden fija el color de cada puesto. Con el dueño primero por
  defecto (#1483) el caso principal queda cubierto; un reordenamiento libre no se hace.
- **Estado vacío.** Sin grupos, `EmptyState` con «Crear tu primer grupo»; si la persona
  no sigue a nadie, explica que hace falta seguir y enlaza a Comunidad › Personas.

Evidencia en `docs/testing/2026-10-11-entre-nosotros-editor.md`.

## 2026-10-11 — Entre nosotros: una carga por grupo y entrada sin consultas repetidas (#1481)

**Formatos derivados.** El explorador pide siempre `all` y deriva Libros, Películas y
Series filtrando por prefijo de clave (`forFormat`). Es exacto: la normalización agrupa
por persona y obra, así que libros y películas salen solo de sus pases y las series de
sus pases y episodios; solo el recuento de series excluidas depende del formato (0 en
libros y películas). Un test compara `forFormat(all)` con la carga del servidor de cada
formato. Consecuencia asumida: cambiar de formato ya no relee ni revalida permisos;
la evidencia se refresca al cargar, cambiar de grupo, guardar o pulsar actualizar, como
ya ocurría al quedarse en un formato (acta #1470). Una carga en vuelo sirve a cualquier
formato y no se descarta al cambiarlo; tras un error, cambiar de formato reintenta.

**Entrada.** `listEntry` sustituye a `listGroups` + `listCandidates` en la página:
seguidos y perfiles se leen una vez, `can_view_profile` se comprueba una vez por persona
(8 concurrentes; un fallo detiene el resto y falla la entrada) y los puestos de todos los
grupos se leen juntos. Todo sigue con el cliente de sesión, sin caché (#437).

Medido en `next dev` contra biblioshare-dev, fixture integrado (10 personas, 3 grupos):

| | Antes | Después |
|---|---|---|
| Selector de grupos visible | 3,05 s | 1,0–1,6 s |
| Entrada completa con datos | 10,4 s | 6,0 s |
| Cambio de formato | 3,8–4,4 s, 1 server action | 1,1–1,25 s, 0 (animación de cámara y fundido) |
| Lecturas/RPC de entrada, 3 grupos de 3 (test) | 15 lecturas, 12 RPC en serie | 4 lecturas, 3 RPC |

## 2026-10-11 — Entre nosotros: pulido visual alineado con la maqueta (#1487)

- **«Tú».** Quien mira aparece como «Tú» en todo el lienzo (mapa, parejas, Venn,
  cruces, Gustos, detalle y casillas), como en la [maqueta aprobada](https://biblioshare-entre-nosotros.borjar20.chatgpt.site/)
  («Tú y Ana», «Tú + Ana»). Se aplica en el cliente (`presentViewer`) sin tocar el
  grupo guardado; el editor conserva los nombres reales. «Obras de {name}» pasa a
  «Obras · {name}» para no producir «Obras de Tú».
- **Pronombres.** La maqueta habla al grupo de «vosotros» aunque incluya a «Tú». Se
  alinean los dos títulos de Gustos que usaban «nosotros»: «Vuestros mundos» y
  «Lo que os gusta». El punto de «Entre nosotros.» es de la maqueta y se conserva.
- **Mapa.** Con diez personas había 45 curvas. Se dibuja un esqueleto: las tres
  parejas más fuertes más la más fuerte de cada persona (13 como máximo con diez),
  nunca parejas sin obras. Todas siguen listadas bajo el mapa. Las personas sin
  obras visibles se atenúan salvo que estén seleccionadas.
- **Notas.** La barra de media pierde el tirador circular, que invitaba a
  arrastrarla. Gustos usa el avatar de cada persona cuando existe.
- **Controles.** «Actualizar acceso» pasa a «Actualizar», con un `title` que explica
  qué vuelve a comprobar; editar grupo usa un lápiz en lugar de deslizadores.
- **Móvil (≤650 px).** Título de 34 px y la intro en un solo párrafo.

Evidencia en `docs/testing/2026-10-11-entre-nosotros-pulido.md`.

## 2026-10-11 — Entre nosotros: comparar desde un perfil sin guardar grupo (#1484)

Cada perfil que sigues (seguimiento aceptado) ofrece «Comparar», que abre
`/comunidad/entre-nosotros?con=<userId>`. Es una pareja sin guardar, «Tú y {nombre}»:
el identificador `with:<userId>` no se persiste y `resolveGroup` lo resuelve en cada
carga y detalle con la sesión, con las mismas comprobaciones que un grupo guardado
(seguimiento aceptado y `can_view_profile`); ver el perfil de alguien no basta.
Guardar y borrar siguen aceptando solo grupos guardados. El selector la muestra como
«… · sin guardar» y «Guardar como grupo» abre el editor con ambas personas.

Solo parejas: es lo que se compara desde un perfil y evita inventar una selección
temporal de varias personas. Al crear un grupo, el nombre se propone a partir de
quien está en él («Tú, Ana y Carlos»; pasados 60 caracteres, «Tú, Ana y 3 más»)
hasta que se edita; editar un grupo conserva su nombre.

## 2026-10-11 — Entre nosotros: el mapa del grupo se transforma en el Venn (#1497)

Al abrir una pareja o un trío, el Venn ya no sustituye al mapa en un fotograma. Cada
avatar crece hasta convertirse en su círculo, el resto del grupo se dispersa y se
desvanece, la curva de la pareja se contrae hacia la intersección, los nombres llegan
a su sitio y los contadores de región entran escalonados contando desde cero. Volver
recorre lo mismo al revés.

La secuencia comparte el reloj de la cámara: `Scene` lleva un valor `morph` (0 en el
mapa, 1 en cualquier escena enfocada) que `sampleMotion` interpola con portadas y
encuadre. Así una vuelta o una interrupción continúan desde lo que se ve, como ya
pasaba con las portadas. Cada capa lee su tramo de ese valor (`morph.ts`). El tono
lo eligió el usuario en la revisión visual («espectacular»), con los 850 ms ya
aprobados para el salto entre mapa y Venn. Con movimiento reducido no hay recorrido:
la capa nueva aparece con un fundido de 200 ms. Evidencia en
`docs/testing/2026-10-11-entre-nosotros-mapa-venn.md`.

## 2026-10-11 — Entre nosotros: controles compactos para que el Venn quepa (#1500)

Las personas del grupo, encima del lienzo, pasan a una sola fila desplazable con un
fundido en el borde, en lugar de envolver en varias filas. Siguen siendo casillas
visibles: elegir pareja o trío no queda detrás de un desplegable. Los filtros de
notas también ocupan una fila desplazable. En móvil, «Volver» y la ruta de niveles
comparten fila y los nombres de la pareja quedan solo para lectores de pantalla,
porque los chips ya los muestran; por debajo de 380 px la ruta muestra solo el nivel
actual. Con diez personas el Venn queda entero dentro del marco a 1280, 390 y 320 px.
Evidencia en `docs/testing/2026-10-11-entre-nosotros-venn-visible.md`.

## 2026-10-11 — Entre nosotros: mapa del grupo con entrada y conexiones que se resaltan (#1498)

El mapa ya no aparece como una imagen fija. Cuando el lienzo se abre en él, las
personas se asientan una tras otra, las curvas se dibujan de la más fuerte a la más
débil, el contador «historias os conectan» sube hasta su valor y las tarjetas de
pareja llegan escalonadas. La entrada se reproduce solo al abrir el lienzo en el
mapa: al volver desde el Venn manda la transformación de #1497.

Pasar el ratón o el foco por una persona enciende todas sus conexiones con obras
(también las que el esqueleto del mapa no dibuja) y atenúa al resto. Sobre una
tarjeta o fila de pareja se enciende su curva y se atenúa a quien no participa.
Nombres y recuentos llevan un halo del color del papel para que las curvas no los
corten. Con movimiento reducido no hay entrada; el resaltado se mantiene porque
comunica estado. Evidencia en `docs/testing/2026-10-11-entre-nosotros-mapa-vivo.md`.

## 2026-10-11 — Entre nosotros: Gustos animado (#1499)

Gustos deja de pintarse de golpe. Las burbujas de categoría entran escalando una tras
otra y la elegida respira al seleccionarse. Las barras de media crecen desde cero,
escalonadas por persona, y al cambiar de categoría se transforman de un valor al
otro. Las medias y los recuentos cuentan hasta su valor, y los círculos de presencia
crecen hasta su área. Las barras se dibujan como `scaleX` de su media en lugar de con
un ancho, para animar solo con transformaciones. Con una o dos categorías, la nube se
centra en vez de dejarlas arriba a la izquierda. Con movimiento reducido todo aparece
con su valor final. Evidencia en `docs/testing/2026-10-11-entre-nosotros-gustos-animados.md`.

## 2026-10-11 — Entre nosotros: detalle de obra sobre una tarjeta de papel (#1501)

En el nivel Obra, el título, las notas y «Ver ficha» van sobre una tarjeta de papel
casi opaca, con la sombra de tarjeta, que sube cuando la cámara aterriza en la portada.
La colección sigue desenfocada detrás, como fijó la maqueta, pero ya no compite con el
texto. Cada nota se dibuja además en una misma escala 0–10, con el color de su persona,
que crece y termina en un punto. Una pasada sin nota es una pista discontinua vacía,
siguiendo el patrón «Vacío». La escala es decorativa (`aria-hidden`); la cifra sigue
siendo el dato. El SVG del fondo deja de recortar sus círculos desenfocados, que
dibujaban un rectángulo, y en este nivel no se muestra. Evidencia en
`docs/testing/2026-10-11-entre-nosotros-detalle-obra.md`.

## 2026-10-12 — Crónicas: despacho del cron corregido y periodos recuperados a mano (#1511)

`private.dispatch_wrap_ups()` fallaba con «malformed array literal» en cuanto tocaba
despachar (`text[] || 'week'`), así que ningún barrido automático llegó a correr; el
cálculo pasa a `private.wrap_up_kinds_due(timestamp)`, pura y probada. Con autorización
explícita del usuario se relanzaron a mano en producción los dos periodos perdidos: la
semanal del 5–11 oct (HTTP 200, `{candidates:4, written:3, deleted:1, pushed:1,
failed:0}`) y la mensual de septiembre, que no existía porque el cron se activó el 6-oct,
después del día 1 (HTTP 200, `{candidates:6, written:6, deleted:0, pushed:4,
failed:0}`). Se acepta que la mensual llegue con 12 días de retraso y el mismo día que la
semanal: el diseño prometía «Tu septiembre está listo» y la de octubre la sustituye el
1-nov. Primer despacho automático: lunes 2026-10-19, 09:00 Madrid.

## 2026-10-13 — Crónica mensual: payload v2 y En marcha = abierto al cierre

La revisión visual de las cuatro stories del mes (Terminado, En marcha, Ritmo y En
compañía) amplía el payload de las crónicas a `v: 2`, compatible con v1 (los guardados
siguen pintándose). El CHECK de `wrap_ups` pasa a admitir `'1'` y `'2'`, y esa migración
va a producción **antes** que el código que escribe v2; si no, el cron falla al guardar.
«En marcha» deja de ser «tocado en la ventana» y pasa a ser «abierto al cierre»: el caso
real fue un usuario con tres obras a medias al que la crónica enseñaba una. Los
compañeros de «En compañía» se guardan como ids y se resuelven al pintar, con el filtro
de bloqueos de quien mira; el resultado depende de la sesión y por eso no lleva
`use cache` (regla #437). La franja de hábitos pasa a hora de Madrid también en
`/estadisticas` (#1512), para que ambas pantallas cuenten el mismo día. Detalle en la
[spec](../superpowers/specs/2026-10-13-wrap-up-mensual-revision-visual-design.md).

## 2026-10-13 — Crónica mensual: el Ritmo cuenta lo mismo que su calendario

Los mapas de calor de la story Ritmo dejan de reutilizar `computeHabits` de `/estadisticas`, que cuenta
sesiones: un usuario que registra películas marcándolas como vistas veía 14 días en el calendario y 4
en los mapas. Ahora el mapa semanal cuenta días activos (suma = cifra de la story) y el horario cuenta
pares (día, franja) de sesiones, episodios y terminados, estos con la hora en que se apuntaron
(`created_at`/`updated_at` del pase solo si cae el día del fin; no hay instante de fin guardado).
`/estadisticas` no cambia: allí «cuándo lees» sigue midiendo sesiones. En el mismo arreglo, «En
marcha» toma `created_at` como inicio de los pases sin `started_on`. Detalle en la
[spec](../superpowers/specs/2026-10-13-wrap-up-mensual-revision-visual-design.md).

## 2026-10-14 — Entre nosotros: el atlas sustituye a Obras y Gustos

`/comunidad/entre-nosotros` pasa a ser un atlas en `<canvas>` a sangre y siempre oscuro,
sea cual sea el tema de la app. Entra en `isFullscreenRoute` (sin topbar ni barra inferior)
y usa tokens propios: es una vista inmersiva, y la paleta fija de diez colores de persona
está pensada para leerse sobre ese fondo. Sustituye a Obras (Venn general ›
cruce › obra) y a Gustos. Tiene cuatro lentes sobre las mismas obras: Quién, Opinión,
Tiempo e Islas. Islas, en sus modos Tipo, Género y Autor/Director, cubre las agrupaciones
que daba Gustos, así que Gustos desaparece en vez de convivir. «En común» significa
siempre que la obra la tienen **todas** las caras activas, no una pareja cualquiera.

El estado se reparte por privacidad. La lente y el modo de Islas van en la URL
(`?lente=…&islas=…`, con `router.replace` y conservando `group`/`con`), porque se pueden
compartir y no dicen nada de nadie. Las caras activas y la cámara van a `sessionStorage`
con clave por cuenta y grupo: así los ids de persona nunca llegan a la URL ni al historial.
Ese almacenamiento se borra al cambiar de sesión y, si falla, el atlas encaja la vista.

Se retira la server action del detalle de obra (`loadComparisonWork`) junto con el
detalle de Gustos y el lienzo DOM antiguo: el atlas trabaja solo con el snapshot de
`loadComparison`, de modo que hay una respuesta menos que proteger (#1519 se cierra por
eso). La vía de teclado y de lector de pantalla es «Ver como lista»: enlaces a la ficha
con el mismo filtro de caras, formato y lente, ordenados según la lente. Se decidió no
mezclar el atlas en `main` hasta que esa lista existiera, porque un canvas sin
alternativa dejaba fuera a quien no usa puntero; con la F4 la condición se cumple.
Diseño en la [spec del atlas](../superpowers/specs/2026-10-13-entre-nosotros-atlas-design.md)
y evidencia en [F1](../testing/2026-10-13-entre-nosotros-atlas-f1.md),
[F2](../testing/2026-10-13-entre-nosotros-atlas-f2.md),
[F3](../testing/2026-10-14-entre-nosotros-atlas-f3.md) y
[F4](../testing/2026-10-14-entre-nosotros-atlas-f4.md); lo que quedó pendiente está en
#1520–#1527.

## 2026-10-14 — Entre nosotros: qué memoria del atlas se guarda y cuándo se borra

Nota a la entrada anterior. De la cámara solo se recuerda la que el usuario movió (rueda,
pellizco, arrastre, zoom, teclado o un vuelo a un grupo); un encaje automático no se
guarda y borra la que hubiera, para que la escena siguiente (otro formato, otro modo de
Islas, otro tamaño de pantalla) encaje la suya. El borrado al cambiar de sesión cubre ahora
cualquier salida: el botón de Ajustes vacía la memoria del atlas antes del logout, el
explorador poda al montar la de otras cuentas que quede en la pestaña y, tras invalidar la
sesión, ninguna escritura tardía la recupera.

## 2026-10-14 — Entre nosotros: ajustes del atlas tras probarlo con datos reales

Al probar el atlas con datos reales (4 personas, hasta 830 obras por persona) salieron
cinco problemas que la fixture de QA no enseñaba, porque en ella casi todo es compartido:

- **Quién solapaba grupos.** Con 4 personas en cuadrado, las parejas opuestas y las cuatro
  tienen el mismo centroide. Los grupos de una sola persona se centraban en su polo y, con
  cientos de obras, tapaban su nombre. Ahora lo de una sola persona va hacia fuera, más
  allá de su polo, y los compartidos pasan por una separación determinista que los aparta
  entre sí y de los polos. Se mantienen la pertenencia y el orden de cada grupo (siguen
  siendo las regiones exactas del Venn); solo cambia dónde se dibujan.
- **La mini-ficha no enseñaba portadas y listaba caras apagadas.** Ahora usa la portada
  real (loader del CDN, sin el optimizador de Next) y solo las caras activas: quien está
  fuera del cruce tampoco aparece en la ficha.
- **Las notas de la escala de Opinión no se leían** (puntos apilados con iniciales). Bajo
  la pista va la nota de cada cara activa en cifras; la etiqueta accesible no cambia.
- **«Ellos» confundía** cuando era una persona o una media. Los textos de los ejes y las
  esquinas se construyen con el conjunto real de caras con las que se compara.
- **Tiempo e Islas pintaban todo lo de cada persona**, aunque su sentido es comparar. Con
  dos o más caras activas solo entra lo que comparten al menos dos de ellas; con una cara,
  todo lo suyo. Resúmenes, lista y escena leen el mismo layout, así que siguen de acuerdo.

Evidencia en [F4, «Ajustes tras prueba con datos reales»](../testing/2026-10-14-entre-nosotros-atlas-f4.md).

## 2026-10-14 — Entre nosotros: Quién se reagrupa con la selección e Islas explica sus medias

En Quién, la pertenencia visual de cada obra se proyecta sobre las caras activas:
si A y B siguen activas y C se apaga, lo de A+B y lo de A+B+C ocupa un único grupo
A+B. Así el mapa describe el mismo cruce que la lista. Los polos conservan su sitio
y las obras sin ninguna cara activa mantienen su posición tenue, para preservar la
orientación al cambiar la selección. Las portadas, los recuentos, los halos y los
hilos acompañan el desplazamiento con el motor de transición existente; el atlas
se mueve al responder a la selección, sin animación continua.

Islas conserva el cálculo de las medias por persona y el mínimo de tres notas para
mostrarlas. Cambia su lectura: cifras decimales, iniciales, escala explícita 1–10 y
tamaño de muestra; «Ver como lista» expone todas las cifras y muestras de forma
accesible. La identidad de la obra se mantiene entre islas: señalar o tocar una
copia resalta todas sus copias y sus hilos, y atenúa el resto, también cuando la obra
solo aparece una vez. Las conexiones curvan respecto de la dirección del par y la
red de fondo queda tenue para que se pueda seguir el vínculo elegido.

Las cabeceras de Islas reservan píxeles por fila y columna dentro de la banda libre,
en vez de confiar en márgenes de mundo que encogen al encajar. En mapas densos el
detalle aparece al acercar; al alejar los títulos también se acotan y desaparecen
si no caben. La lista conserva todos los nombres, cifras y muestras. Una cámara
propia de Quién sigue el grupo sin perder zoom cuando los nuevos destinos quedan
fuera del encuadre, incluido el retorno desde la lista con otra selección.

Mejora implementada localmente sobre [PR #1529](https://github.com/borjar20/Biblioshare/pull/1529),
sin cambios de esquema ni de autenticación. La [evidencia local](../testing/2026-10-14-entre-nosotros-atlas-vivo.md)
recoge 368 unitarios, TypeScript, lint focal, build de producción y ocho recorridos
de navegador verificados. Integración y despliegue en producción pendientes.

## 2026-10-14 — Entre nosotros: selección completa y motivos de Otros

Opinión, Tiempo e Islas comparan la intersección de **todas** las caras activas.
Con A, B y C seleccionadas solo entran obras de A+B+C; para comparar A+B se
desmarca C. Esta decisión sustituye el criterio de «al menos dos» de la entrada
«Ajustes del atlas tras probarlo con datos reales» de este mismo día, que se
conserva como antecedente. Escena, resúmenes y lista aplican la misma selección.
Sin caras activas no hay obras comparables; con una, Tiempo e Islas muestran
sus obras y Opinión sigue necesitando al menos dos.

Opinión exige una nota explícita de cada cara seleccionada: tener una obra sin
valoración no permite presentar una comparación de pareja como una de tres.
Tiempo conserva las fechas disponibles de las obras comunes, cuenta las
ausentes y excluye esas obras del cálculo de primeras llegadas; no inventa
fechas ni reduce silenciosamente la selección. Quién sigue mostrando las
pertenencias del mapa y todos sus cruces compartidos, incluso de una o dos
obras, llevan cifra e hilos hacia sus dueños. Al apagar un cruce ambos quedan
tenues; las obras de una sola persona siguen junto a su polo.

«Otros» explica por qué una obra no tiene isla propia. En Autor/Director
distingue tres motivos: sus créditos identificados quedan fuera de las diez
categorías principales, falta una identidad canónica de autor o director,
o es una serie, que este modo no agrupa por creador. En Género distingue el
límite de categorías y la ausencia de género. Cada obra aporta un único
motivo, aunque tenga varios créditos; si al menos uno pertenece a una
categoría elegida, la obra no entra en Otros. La explicación y los recuentos
coinciden en mapa y lista. Se mantienen el top diez, las consultas y los
créditos canónicos con id y nombre; el texto libre de autor o director no
se convierte en identidad de persona.

Implementación y verificación local en [PR #1529](https://github.com/borjar20/Biblioshare/pull/1529),
sin cambios de esquema, RLS ni caché. [Evidencia de selección completa](../testing/2026-10-14-entre-nosotros-atlas-seleccion-completa.md);
integración y despliegue en producción pendientes.

## 2026-10-14 — Entre nosotros: leyenda plegable en móvil

Hasta 640 px, la leyenda inferior del atlas empieza cerrada para dejar más
espacio al mapa. El botón «Leyenda», con área táctil de 44 px y estado
accesible de expansión, permite consultarla. En escritorio el texto permanece
visible; «Ver como lista» no muestra esta leyenda. Al abrirla o cerrarla se
actualiza la banda disponible y vuelve a encajar el mapa cuando está en
encaje automático. El estado abierto se conserva entre lentes de la misma
vista, sin guardarlo como preferencia persistente.

[Verificación local](../testing/2026-10-14-entre-nosotros-atlas-leyenda.md):
55 pruebas de AtlasView, TypeScript, lint, build y dos E2E de escritorio/móvil
PASS; sin desbordamiento horizontal a 360 y 390 px. Integración y despliegue
en producción pendientes.

## 2026-10-14 — Entre nosotros: puntos y portadas más legibles

Los puntos y las portadas crecen un 40 % para reconocer las obras al comparar.
Opinión y Tiempo muestran portadas con zoom mayor que 0,6, con ancho mínimo de 12 px;
Quién e Islas conservan el umbral 1,1 y los títulos requieren zoom mayor que 3,2.
La geometría compartida de dibujo, detección y recorte usa el rectángulo
completo de la portada con mínimo de 10 px para interacción; los puntos
mantienen detección circular. La caché conserva sus 300 portadas y 24
peticiones por frame.

La ampliación conserva posiciones, distribución de puntos, notas, fechas,
esquema y semántica de caché. Las obras con notas iguales pueden seguir
superpuestas en Opinión; «Ver como lista» conserva todas las obras, incluidas
las 30 de la muestra verificada. Los límites de la caché con más de 300 obras
y de las fixtures con portadas repetidas siguen en #1524 y #1527.

El atlas de PR #1529 se integró el 2026-10-14. Esta mejora está implementada
y verificada localmente en `codex/entre-nosotros-items-grandes`:
[evidencia de legibilidad](../testing/2026-10-14-entre-nosotros-atlas-items-grandes.md),
409 pruebas en 37 archivos, TypeScript, lint, build y cuatro E2E únicos de
escritorio/móvil PASS. Integración de la mejora pendiente;
despliegue productivo del atlas todavía sin verificar.

## 2026-10-14 — Entre nosotros: notas personales en las mini-fichas

Quién, Tiempo e Islas muestran `{nota}/10` junto a cada persona activa que
tiene la obra; un valor nulo aparece como «sin nota». Tiempo conserva el
año o «sin fecha» y Opinión mantiene su escala. Desmarcar una cara retira
su fila; las notas proceden del snapshot existente.

`WorkCard` comparte la ficha entre hover de escritorio y hoja táctil.
Las columnas reservan el punto, un nombre flexible y la nota al ancho de
su contenido (`auto minmax(0, 1fr) auto`). El nombre puede partir palabras
y ocupar varias líneas; la nota permanece en una línea, asociada a su dueño.

Verificado localmente en [PR #1530](https://github.com/borjar20/Biblioshare/pull/1530):
[evidencia de notas](../testing/2026-10-14-entre-nosotros-atlas-notas-hover.md),
62 pruebas de fichas y dos E2E PASS a 1280/360 px. Integración y verificación
del despliegue en producción pendientes.

## 2026-10-14 — Hidratación tardía del chrome: conservar la visibilidad SSR (#1534)

Header, BottomNav y la compañera pueden seguir sin hidratar cuando el contenido
principal ya permite navegar. En ese orden, calcular su visibilidad inicial con
la ruta vigente puede contradecir el HTML que entregó el servidor y provocar
recuperación de hidratación al entrar o salir de una pantalla completa.

`ChromeGate` serializa su visibilidad SSR en un `template` con `useId`.
`useSyncExternalStore` usa ese valor como snapshot de hidratación y aplica la
ruta vigente después. Se conserva la topología de #1385: Suspense externo para
la ruta e interno para el payload de sesión, sin retrasar la navegación ni
suprimir errores de hidratación. La marca sólo expresa visibilidad; no guarda
la ruta, la identidad ni datos de sesión.

El contrato cubre ambos sentidos de navegación con ruta retenida, con sesión
resuelta o pendiente, además de los controles originales. Las pruebas de React
DOM controlan el orden de entrega; el streaming y la navegación reales de Next
mantienen su gate separado. [Evidencia y límites de verificación](../testing/2026-10-14-entre-nosotros-ci-1533-1534.md).

## 2026-10-27 — Ficha de saga para el lector, fase 1: balda de pilas, sin pestañas

Primera fase del rework de sagas (subproyecto 1, [spec](../superpowers/specs/2026-10-27-sagas-ficha-lector-design.md)).
Cinco decisiones de forma y tres de comportamiento, para que nadie las deshaga sin saber el porqué.

1. **La ficha es una balda de pilas por subsaga, no un timeline.** El orden de lectura se ve de
   un vistazo y se despliega por grupos; el detalle del timeline queda en «Cómo leerla».
2. **Las pestañas Info y Mapa desaparecen de la ficha.** Su contenido detallado (timeline, grafo
   embebido, adoptar un itinerario, saltar opcionales, lente `?rol=`) se muda sin cambios a
   `/saga/[id]/como-leerla`, página interina hasta el atlas (subproyecto 2). `?tab=mapa`
   redirige allí conservando `ruta`, `orden` y `rol`. Cambio respecto a la spec aprobada, que
   redirigía a `/saga/[id]/mapa`: esa ruta no tiene el timeline, adoptar ni saltar, que solo
   vivían en la pestaña.
3. **La balda usa el grafo derivado aunque `show_map` esté apagado** (`SagaDetail.shelfGraph`):
   el interruptor esconde el mapa, no el orden.
4. **Cambia la semántica del contador.** El hero ya no muestra el progreso del universo entero
   (invariante #91 retirado a propósito) y el «N de M» de la balda es el del **itinerario
   activo**: dos rutas de una misma saga pueden dar denominadores distintos. El e2e de
   itinerarios compara ahora ese contador entre rutas en lugar de exigir que no cambie.
5. **«Te toca» (`deriveShelf`):** nunca ofrece un sujeto de ventana mientras quede otra obra
   pendiente; si solo quedan ventanas, la ventana es lo siguiente. Un salto huérfano (fila de
   `saga_optional_skips` que apunta a una obra que cuenta) no la saca de «Te toca». En modo
   `next` siempre hay `nextUp`.
6. **La balda expande los pasos-bloque de un itinerario curado** en las obras de la subsaga,
   en su orden curado (`getShelfSections` → `curatedRouteSections` / `expandRouteKeys` en
   `src/lib/sagas/shelf-sections.ts`), sin tocar `deriveSagaMap` ni «Cómo leerla». Sin ello, un
   itinerario cuyo único paso es un bloque dejaba la balda vacía. «Cómo leerla» conserva el
   fallo (#1541): expandir allí cambiaría también el mapa 2D.
7. **La balda vacía conserva su cabecera** (título, chips de ruta, «Cómo leerla →») y pinta
   «Este itinerario todavía no tiene obras en la balda.»; si no, el lector no podía cambiar de
   ruta desde una ruta vacía.
8. **Sin `use cache`** en nada de la ficha (regla #437): todo depende de la sesión. Estado del
   lector desde `passes`, nunca `library_entries`. Sin cambios de esquema.

Hallazgo de proceso: con `cacheComponents` el `<dialog>` modal de `SagaCuratorMenu` quedaba
abierto e invisible bajo `<Activity>` y dejaba inerte `/editar` (arreglo `7aa80d36`, TRAMPAS
§26). Otros ~10 diálogos pueden tener lo mismo: #1542.

Fases siguientes, sin hacer: fase 2 en #1539 y fase 3 («Entre amigos») en #1540. Evidencia y
límites de verificación en
[el informe de la fase 1](../testing/2026-10-27-sagas-ficha-lector-f1.md). Fallos e2e
preexistentes hallados de paso: #1543, #1544, #1545, #1546; sagas «[QA Curación]» huérfanas
en dev: #1547.

## 2026-10-27 — La balda ofrece «Orden de lectura» con el mapa apagado

Complementa el punto 3 de la entrada anterior. Usar `shelfGraph` no bastaba: con `show_map=false`
`buildRouteList` no incluye la ruta sintética «lectura», así que la balda nunca la elegía y caía en
un itinerario curado o en «Publicación». La ficha antepone ahora «lectura» a sus rutas
(`shelfRoutesFor`) cuando hay orden curado y no existe ya una «lectura» ni un itinerario designado.
`detail.routes` no cambia: «Cómo leerla» y el resto siguen respetando el interruptor, y allí
`?ruta=lectura` degrada a la primera ruta.

## 2026-10-28 — Ficha de saga para el lector, fase 2: Tu paso, Subsagas y acceso al mapa

Se añade a `/saga/[id]` lo que la spec describía en una línea cada bloque. Concreciones:

1. **«Tu paso por la saga» solo con sesión y con al menos un pase** en las obras de la saga. Muestra
   desde cuándo (pase más antiguo), obras terminadas y en curso, páginas y minutos (solo tallas
   conocidas del catálogo, diciendo sobre cuántas; las series no suman tiempo), tu favorita (nota más
   alta; el empate lo gana la terminada más reciente), tu nota media, la curva de notas y «Te saltaste
   X de Y opcionales».
2. **La curva sigue el orden de la balda activa**: un punto por obra terminada con nota; las obras sin
   nota no se dibujan pero tampoco colapsan el eje (X = posición en la balda).
3. **«Subsagas» no depende del itinerario**: una puerta por hija directa con miembros, en el orden de
   `detail.groups`; progreso = no opcionales terminadas sobre el total, igual que la pila de la balda.
   Sin hijas no se pinta. Sin sesión enseña el recuento de obras, no «0 de N».
4. **Acceso al mapa** solo si `detail.graph !== null` (mapa encendido y curado); enlaza a
   `/saga/[id]/mapa` con vista previa SVG de los nodos. Sin grafo no se pinta.
5. **«La terminaste»** añade «Tu nota media» cuando hay alguna nota en las obras que cuentan.
6. **#761 se cierra con esta fase**: el progreso de cada saga es el contador de la balda; la
   proporción de opcionales saltadas va en «Tu paso»; el listado de sagas seguidas con su porcentaje ya
   existía en `saga-library-card.tsx`.
7. **Decisión del controlador:** un pase terminado con `finishedOn` nulo (importaciones de historial)
   cuenta como anterior a cualquier pase con fecha, tanto para la favorita como para la nota «última».

Sin migraciones, sin `use cache` (regla #437: todo depende de la sesión; las lecturas van detrás de
`<Suspense>`). Evidencia y límites en
[el informe de la fase 2](../testing/2026-10-28-sagas-ficha-lector-f2.md).

## 2026-10-28 — Ficha de saga, fase 2: «opcionales saltadas» de toda la saga y «La terminaste» sobre obras que cuentan

Dos correcciones de la revisión final de la fase 2 (matizan las decisiones 1 y 5 de la entrada anterior):

1. **«Te saltaste X de Y opcionales» es una cifra de la saga entera**, calculada desde los miembros de
   `detail.groups` (dedupe por `tipo:id`; saltada si algún miembro lo está), no desde la balda. La balda
   oculta las opcionales con `profiles.show_optional_readings = false` y cambia con el itinerario; una
   cifra derivada de ella desaparecería justo en quien las esconde, y #761 pide ese contraste («las
   esconde y además las salta»). Es independiente de la preferencia y del itinerario.
2. **«Tu nota media» de «La terminaste» usa solo obras que cuentan** (no opcionales), como el resto del
   estado «terminada» (`Passage.countedAverage`). «Tu media» dentro de «Tu paso» sigue siendo sobre todas
   las obras con nota (`Passage.average`).

Además, `getSagaPassage` propaga los errores de cada consulta (la página ya degrada a «sin Tu paso») y
las notas se pintan con su escala («4,5/5»).

## 2026-10-28 — Ficha de saga para el lector, fase 3: «Entre amigos»

1. **«Amigos» son las personas que sigues con el follow aceptado** (`follows.follower_id = yo`,
   `status = 'accepted'`). No se incluye a quien te sigue a ti.
2. **Solo cuentan los que tienen pases visibles en las obras de la saga.** La spec también hablaba de «quien
   sigue la saga», pero `saga_follows` tiene RLS de solo dueño: no se puede leer si otra persona sigue una saga
   sin una migración, y esta fase no toca el esquema. **Límite asumido**: quien sigue la saga pero aún no tiene
   pases en ella no aparece. Si se quiere, hará falta una vista o función `security definer` que exponga ese
   dato solo a quien lo sigue aceptado.
3. **La visibilidad la decide RLS sobre `passes`** (`can_view_profile`). La lectura no filtra a mano por perfil
   público o privado: lo que la base no devuelve no aparece. Las notas ya eran legibles para la media comunitaria.
4. **Qué se enseña por amigo:** avatar y nombre con enlace a `/u/<username>`; «Va por X» (obra en curso) o, si no
   hay, «Terminó X» (la terminada más avanzada en el orden de la balda); «La terminó» si cerró todas las obras
   que cuentan; barra de terminadas sobre las que cuentan; nota media sobre sus últimos pases terminados con nota,
   en puntos. Orden por actividad reciente; se ven 4 y el resto es «y N más».
5. **El orden es el de la balda** (la misma lista `order` de «Tu paso»), así «por dónde va» se mide igual que
   «Te toca».
6. **Sin sesión, o sin amigos con pases, el bloque no se pinta** y no hay estado vacío. La lectura va sin
   `await` en la página, con `.catch` que devuelve lista vacía, detrás de `<Suspense>`; sin `use cache`
   (regla #437).
7. **Se reutiliza el `UserAvatar` compartido** (`src/components/social/user-avatar.tsx`, con degradado y
   iniciales) en lugar de un avatar propio de la ficha.

Sin migraciones. Evidencia en [el informe de la fase 3](../testing/2026-10-28-sagas-ficha-lector-f3.md).

## 2026-10-28 — Atlas de la saga (rework de sagas, subproyecto 2)

1. **El atlas sustituye a `/saga/[id]/mapa` (React Flow) y a `/como-leerla`.** `/mapa` es ahora el atlas y
   `/como-leerla` es una redirección (con los parámetros). Se retiran el grafo, el timeline, los selectores de
   itinerario y `@xyflow/react` (fuera de `package.json` y del lock; `node_modules` lo conserva hasta el próximo
   `npm ci`).
2. **`show_map` solo decide si la ficha enseña la tarjeta del atlas.** El atlas se pinta con el grafo derivado
   aunque el interruptor esté apagado, igual que la balda: el interruptor esconde el acceso, no el orden.
3. **Plano DOM + SVG, no canvas**, con la cámara pura compartida con Entre nosotros (`src/lib/atlas/camera.ts`).
   Las obras son enlaces y botones reales (foco, lector de pantalla, selección de texto), el SVG dibuja los hilos y
   no hay que reimplementar hit-test ni accesibilidad. A cambio, el coste crece con el número de obras (~50 con
   portada es asumible; ver la issue de rendimiento en Android).
4. **Publicación pasa de ruta a lente.** `?ruta=publicacion` y `?orden=publicacion` redirigen a
   `?lente=publicacion`. Los itinerarios (`ruta`) son solo los curados.
5. **El hilo del itinerario numera obras y expande bloques** (#1541): un paso-bloque (`s:<uuid>`) se expande a sus
   obras y cada una lleva su número. `step` cuenta obras, no pasos.
6. **Lente y rol van en la URL con `history.replaceState`** (sin viaje al servidor); la ruta, con `router.replace`.
   Se siembran al montar: atrás/adelante entre estados del atlas no los resincroniza (issue abierta). La cámara se
   guarda en `sessionStorage` por saga + lente + orientación.
7. **`deriveTimeline` ya no descarta obras sin hueco ni conexión**: pasan a filas puente al final. Así la balda de la
   ficha también las enseña y una saga cuyas obras no tienen `position` deja de caer en el estado vacío. Efectos en
   la ficha: «Te toca» puede apuntar ahora a esa obra, el modo «terminada» exige haberla leído, cambia el contador
   «N de M», cambia el orden de «Tu paso» y de «Entre amigos», y las sagas sin posiciones ya no enseñan el estado
   vacío.
8. **El interruptor de opcionales se muda al atlas** (pastilla en la línea de la leyenda del dock).
9. **`/mapa` es un shell fino con `<Suspense>` + `AtlasSkeleton`** (Next 16, Cache Components) y sin `use cache`
   (regla #437: depende de la sesión). Las redirecciones legadas llegan como redirect de cliente en streaming
   (HTTP 200, no 307).

Sin migraciones. Evidencia en [el informe del atlas](../testing/2026-10-28-sagas-atlas.md).

## 2026-10-29 — Después de sagas: rework visual, no más atlas; el perfil va primero

1. **Lo que se hereda del rework de sagas es el objetivo visual, no el atlas.** Una app más visual y llamativa,
   menos plana: la portada como material, el color sacado de las obras, cifras grandes en Fraunces y baldas
   en vez de rejillas. El lienzo con zoom queda para lo que de verdad es un mapa (Entre nosotros, sagas). Una
   primera propuesta que llevaba el atlas a Persona, Biblioteca y Estadísticas se descartó por eso.
2. **Orden de candidatas:** Perfil, Inicio, Biblioteca, Persona, Retos y objetivos. Estadísticas (se solapa
   con Crónicas y Wrap) y la lectura conjunta del club (privacidad de la posición de otros) quedan fuera de
   la tanda.
3. **El siguiente es el perfil** (`/u/[username]`): banner con destacados, cifras grandes, «leyendo ahora»,
   su año y la actividad como muro de portadas. No cambia qué se ve, solo cómo.

Sin migraciones. Ranking, fichas y prototipo en
[la spec de candidatas](../superpowers/specs/2026-10-29-candidatos-rework-design.md).

## 2026-11-01 — Perfil visual (#1580)

1. **Cabecera en capas:** mosaico de portadas de lo terminado al fondo y, encima, un abanico con los
   «Destacados». Es la candidata 1 del rework visual (spec del 2026-10-29).
2. **Dos fuentes, un solo cliente.** El muro sale de publicaciones (`getFeed`); la cabecera, las cifras,
   «Leyendo ahora» y «Su año» salen de `passes`, siempre con el cliente de la petición (RLS decide qué ve
   cada quien).
3. **«Su año» se acota a un resumen** pese a la regla de herramientas (que lo habría llevado a una
   herramienta con su propia pantalla). Lo eligió el usuario; no se amplía sin otra decisión.
4. **Las cifras usan la semántica de `getLibraryStats`.** Las discrepancias que ya tiene esa función (#772)
   se tratan aparte; el perfil no las corrige ni las duplica.
5. **Las lecturas se recortan en SQL antes de hidratar:** `latestPassKeys` devuelve las claves de los
   últimos pases activos por estado o por destacado, y solo esas obras se hidratan. No se reutiliza
   `getLibraryView`, que hidrata la biblioteca entera.
6. **Mascota compacta a escala entera 1** dentro de una ventana de 72 px: `PetSprite` solo admite
   `1 | 2 | 3`, y una escala fraccionaria rompería el pixel art.
7. **El oro del perfil usa tokens `-ink` y `-graphic`** (texto y gráfico por separado) para cumplir el
   contraste (#577) en claro y oscuro.
8. **El esqueleto de la página sigue el layout nuevo:** `PROFILE_LAYOUT_CLASS` se comparte entre la página
   y sus esqueletos, y cada `<Suspense>` lleva un esqueleto del alto del bloque (CLS, #284).
9. **Sin `use cache` y sin migraciones** (regla #437): todo depende de quién mira, así que ninguna lectura
   se comparte entre cuentas.
10. **Se retiran** `profile-header.tsx` (sustituido por `profile-identity.tsx` y `profile-hero.tsx`),
    `profile-activity-feed.tsx` y `profile-feed-buckets.ts` (la lista por días cede al muro por meses).

Evidencia en [el informe del perfil visual](../testing/2026-11-01-perfil-visual.md); ajustes respecto a
la spec en [su sección final](../superpowers/specs/2026-10-29-perfil-visual-design.md).

## 2026-11-01 — Accesos al Sorteo y a Entre nosotros: enlaces, no hojas montadas

El Sorteo se abre fuera del Rincón con `/coleccion/rincon?sorteo=1`, no montando
la hoja en Biblioteca e Inicio. Así hay una sola implementación del sorteo y no
se añade `getSorteoPool` a cada render de Inicio. Se descartó cargar el pool al
pulsar (server action nueva) por coste frente a beneficio; se puede migrar sin
tirar nada si el salto de página molesta.

Entre nosotros acepta `?personas=` para abrir el editor de grupo con gente
preseleccionada (botón de Miembros del club). No concede nada: se filtra contra
los candidatos (follows aceptados) y el guardado vuelve a validar en servidor.
Spec: `docs/superpowers/specs/2026-11-01-accesos-sorteo-entre-nosotros-design.md`.

## 2026-11-02 — «Sacar un lomo» como tarjeta propia del Inicio en móvil

Bajo 1100 px «Para más tarde» vive dentro del panel plegado de lo que disfrutas,
así que su enlace al Sorteo quedaba a dos gestos. Se añade una tarjeta
`HomeDrawTile` en la rejilla de Inicio, en la media fila libre junto a «Sale esta
semana» (baja a la fila siguiente si está la crónica). Solo con pendientes y solo
bajo 1100: en escritorio la estantería ya está abierta y lleva el enlace. La cola
se lee con `getPlannedItems`, memoizada por petición con `cache()` de React
(no `use cache`, regla #437), así que no suma consulta al bloque de hoy.

## 2026-11-06 — «Sacar un lomo» se abre en el sitio y pasa a ser una partida

- **Revierte** la decisión del 2026-11-01 (enlace directo `/coleccion/rincon?sorteo=1` desde el
  Inicio): la partida se abre encima de la página de origen con `SorteoTrigger`, y al terminar
  el usuario sigue donde estaba. El coste de no consultar en cada visita al Inicio se mantiene: el
  pool lo trae la server action `loadSorteo()` solo al abrir, tapada por el telón.
- **Todas las entradas cargan igual.** El Rincón también usa `loadSorteo()`: `SpineDraw` carga
  `SorteoStage` en diferido (`next/dynamic`, `ssr: false`) y el escenario pide sus datos a la action
  en cualquier entrada, de modo que la mascota llega igual desde el Inicio, «Para más tarde» y el
  Rincón. Se descartó reutilizar el pool que ya tiene el Rincón porque dejaba la partida sin mascota.
- `loadSorteo` no lleva `use cache` (regla #437): el pool depende de `auth.uid()`.
- **Entrada por ancho.** Bajo 1100 px (tablet y móvil) la entrada es `HomeDrawTile`, que ahora abre
  la partida en el sitio; el lomo-botón «¿Cuál toca?» de «Para más tarde» solo se ve desde 1100 px
  (`.later-draw { display: none }` bajo ese ancho). La spec decía «escritorio y tablet → lomo-botón»;
  en tablet «Para más tarde» vive en el panel plegado de lo que disfrutas, así que la tarjeta sigue
  siendo el acceso a un gesto (mismo motivo que la decisión del 2026-11-02).
- Las cadenas viven en el namespace `sorteo`, no en `rincon`: el Inicio lo manda al cliente con
  `RouteMessages` y `rincon` es mucho más grande. Los layouts del Rincón
  (`src/app/coleccion/rincon/layout.tsx`) y del perfil público (`src/app/u/[username]/layout.tsx`)
  también mandan `sorteo`.
- **Cierre.** No depende del evento nativo `close` del `<dialog>`: `closeStage()` ejecuta la limpieza
  de forma síncrona e idempotente. Escape con «Afinar» abierto cierra solo el panel. Tras un CTA
  correcto, cerrar (de cualquier forma) dispara exactamente un `router.refresh()`.
- `DRAW_HREF` se queda para Biblioteca y los enlaces externos.
- Spec: `docs/superpowers/specs/2026-11-06-sacar-lomo-partida-design.md`.
- **Desvío de la spec en «Afinar».** Los cubos de tiempo se ven siempre dentro del panel; la spec
  pedía un «Ajustar tiempo» plegado. El panel ya es opcional y llega plegado tras la píldora, así
  que un segundo pliegue dentro solo añadía un gesto: se descartó.
- **Mascota en la partida.** Sale siempre que el usuario tenga mascota: también si es bellota
  (PetSprite la pinta) y aunque haya ocultado la compañera flotante (`companion_hidden` es una
  preferencia del shell, no de la partida). El narrador queda solo para quien no tiene mascota.
  Antes las dos cosas caían al narrador y parecía que la mascota había desaparecido.

## 2026-11-07 — Registrar sesión y cerrar una lectura como ritual

- La sesión y el cierre adoptan la esencia de «Sacar un lomo»: materiales del mueble, mascota con
  frases de datos y controles opcionales. Las server actions y el esquema no cambian; las hojas
  conservan su orquestación (#117, askResume, sin red, cronómetro, cuaderno en vivo).
- **Libros:** el avance se marca con un marcapáginas sobre el libro de canto (`BookmarkField`,
  `role="slider"`). **Desvío de la spec:** la cifra de la página sigue siendo el `<input
  name="page">` visible, como lectura del marcapáginas (decisión D1 previa; varios e2e lo rellenan).
  Detrás del «+» («Más precisión») quedan los minutos exactos y la hora.
- **Cierre:** recuento del pase con `loadClosingContext` (server action, sin caché, regla #437); un
  objeto por tipo (última página, entrada de cine, caja del disco); la reseña como dedicatoria; la
  nota como lacre (piel sobre `RatingDots`); despedida con el lomo volando a la balda. Abandonar: sin
  lacre y con el marcapáginas dentro.
- **Microrritual:** tras guardar una sesión, la hoja espera ~1,2 s (≤ 120 ms con reduced motion) con
  la frase de la mascota antes de cerrarse; el envío queda deshabilitado durante la espera y la frase
  se calcula con una foto tomada al enviar. Las celebraciones salen después, como antes.
- **Despedida del cierre:** ~1,6 s (≤ 120 ms con reduced motion) antes de `dialog.close()`.
- **Fichas de latón compartidas:** spoiler, compañeros y Pública/Privada reutilizan sus componentes
  con una prop opcional `chipClassName`; fuera del cierre no cambian.
- **Base compartida** en `src/components/stage/` (paleta y materiales, `StageMascot`, `MiniShelf`); la
  partida la usa. Los tokens de la app se redefinen dentro de `ritualScope` para que los Input y
  Select de dentro adopten el espresso.
- Spec: `docs/superpowers/specs/2026-11-07-sesion-y-cierre-ritual-design.md`.
- **Compañera flotante oculta en `/sesion/*`:** la hoja de sesión lleva su propia mascota; la
  flotante se oculta en esas rutas (directa y modal interceptado) para no duplicarla ni tapar
  «Cronómetro» en móvil. Sus celebraciones siguen suscritas y salen al volver a la ficha.
- **Recuento de series:** las series no crean `progress_sessions`, así que el cierre cuenta con
  `episode_watches.watched_on`: episodios = filas, «sesiones» = días distintos, y días y racha sobre
  esas fechas. Sin episodios, frase genérica.
- **Estado preservado entre visitas (cacheComponents):** la hoja guarda el microrritual en un
  flag local `leaving` que solo se activa con una respuesta nueva y se limpia al cambiar de ruta o
  al ocultarse; así la segunda sesión seguida del mismo pase no hereda el `ok` de la anterior
  (variante añadida a `docs/TRAMPAS.md` #26).

## 2026-11-09 — La ficha como cartel propio de cada obra

- Cada ficha es un cartel con la imagen y el color de su obra; sin juego ni pasos nuevos.
- **Forma por origen de la imagen:** TMDB a sangre (780 px); el resto, portada nítida sobre su
  atmósfera (las portadas de libros rondan 180–340 px y no aguantan a toda pantalla); sin imagen o si
  falla, cartel tipográfico.
- **Tema teñido:** `WorkScope` redefine los tokens de la app en la ficha con OKLCH (solo varía el
  tono); un test defiende AA en los 360 tonos y los dos temas. Con el tema «sistema» el tinte tiene un
  bloque propio para `prefers-color-scheme: dark`, porque la app distingue ese caso de `.dark`.
- **Color en servidor con caché:** `getWorkHue` lleva `use cache` porque el dato depende solo de la
  imagen, igual para cualquiera que mire (regla #437). Solo descarga de los orígenes permitidos y un
  fallo no se cachea. Las portadas de OpenLibrary redirigen a archive.org: la descarga valida cada
  salto y archive.org solo se admite como destino de una redirección. Portada sin color o sin portada:
  hash del título.
- **Escritorio:** columna de cartel desde 1280 px (`xl`); `backdrop_url` deja de usarse en la ficha.
  Información y Comunidad pasan a dos columnas solo desde ese ancho y Episodios estrecha las suyas a
  180 | 1fr | 260. `DETAIL_CONTAINER` no cambia porque también lo usan las sagas. La tarjeta del pase va
  debajo del título, no a su lado.
- **Una letra de cartel (Anton)**, cargada solo en la ficha. Rige los títulos de sección de las
  pestañas (h2 o `data-section-title`); los títulos de los diálogos dentro de las pestañas no.
- Spec: `docs/superpowers/specs/2026-11-09-ficha-cartel-design.md`.

## 2026-11-09 — El tono de la obra: caché persistente, presupuesto y freno de fallos

Corrige la entrada anterior y sustituye en la spec del cartel «la siguiente visita reintenta» y
«solo la primera visita lo nota».

- **`use cache: remote` en `getWorkHue`.** Las fichas leen sesión, así que el tono se pide en tiempo
  de petición, donde `use cache` en memoria no se comparte entre instancias serverless y cada visita
  repetía la descarga. Sigue cumpliendo #437: un argumento escalar, sin Supabase, cookies ni headers.
  Coste asumido: la caché remota no sobrevive a un deploy (la clave incluye el build), así que cada
  portada vuelve a estar en frío una vez por deploy.
- **Presupuesto de 800 ms por petición.** `resolveWorkHue` compite la extracción contra 800 ms. Si
  pierde, esa respuesta usa el hash del título y un `after()` mantiene viva la función hasta que el
  valor llega a la caché, con un margen de 500 ms: Next no mete en `waitUntil` las escrituras de
  caché generadas dentro de un `<Suspense>`. La consecuencia visible es que una portada lenta
  (OpenLibrary) enseña el color del hash en la primera visita tras un deploy y el real en las
  siguientes.
- **La descarga puede tardar hasta 5 s.** El presupuesto ya protege la ficha, y OpenLibrary tarda
  unos 2,1 s con sus redirecciones: con el límite anterior de 2 s fallaba siempre.
- **Fallos en caché 5 minutos.** Un fallo de descarga o decodificación ya no lanza: devuelve
  `"failed"` con `cacheLife({ revalidate: 300, expire: 300 })`, para no insistir contra un origen
  caído, y se registra una vez por extracción real. `revalidate` igual a `expire` hace que al vencer
  sea un fallo de caché limpio, que pasa por el `after()`, y no un stale-while-revalidate que Vercel
  podría congelar. Solo el éxito o `null` (portada sin color) usan `cacheLife("max")`. Un origen
  fuera de la lista permitida cae al hash sin entrar en la caché.

## 2026-11-09 — La columna de cartel empieza en 1024 px

La columna de cartel empieza en 1024 px, no en 1280, porque el póster a toda la anchura se veía
borroso y cortaba la cara en ese rango. Por debajo de 1024 el cartel sigue a toda la anchura.

- Con el cartel, la columna de contenido a 1024 px mide unos 680 px (unos 600 útiles), así que lo
  demás no se mueve con él: Información y Comunidad siguen a dos columnas desde 1280.
- Mi registro (columna de 340 px) y Episodios (tres columnas) pasan a una sola columna hasta 1280.
  Episodios usa de 1024 a 1279 el mismo recorrido que el móvil: temporadas, lista y detalle bajo la
  fila.
- El título conserva sus tamaños grandes desde 1280: el de 88 px no cabe en 600 px.

## 2026-11-11 — El menú ⋯ de la ficha también en escritorio

El menú ⋯ de la ficha también está en escritorio: es el único sitio para quitar una obra de la biblioteca desde que Mi registro perdió ese enlace.

## 2026-11-10 — Botones y acciones de la ficha

- **Tres intenciones sustituyen a «Seguir»** en la ficha de obra («Quiero leerlo», «Lo estoy
  leyendo», «Ya lo leí», y sus equivalentes; la película no tiene la segunda). «Seguir» añadía como
  pendiente sin decirlo y se confundía con seguir a personas.
- **La tarjeta del pase es el mando:** estado, acción principal y nota se cambian en ella. Mi registro
  queda para el historial y pierde el selector de estado.
- **Un solo proveedor de acciones** (`PassActionsProvider`) monta las hojas de cierre, nuevo pase y
  retomar. Antes vivían en `LogPanel`, que solo existe con su pestaña activa; por eso el cierre tras
  una sesión dependía de `&tab=log`.
- La marca «Al día» de las series se conserva en la tarjeta, junto al progreso.
- Los controles de la tarjeta se deshabilitan también mientras otra isla está guardando
  (`isSaving` de `ItemStatusContext`), no solo con la escritura propia en vuelo.
- Al añadir una obra ya no se salta a Mi registro: la pestaña aparece, pero no se abre sola.
- Quitar la obra queda solo en el menú ⋯, también en escritorio (entrada anterior, mismo trabajo).
- Sin cambios en server actions ni esquema. Resuelve los hallazgos 1 y 2 de #1164, y el 5 solo en
  la tarjeta: sus errores llevan `role="alert"`, pero las hojas de sesión y cierre que cita el
  hallazgo siguen sin anuncio.
- Se publica en la misma PR que la ficha cartel (#1617), no en una aparte como decía la spec.
- Spec: `docs/superpowers/specs/2026-11-10-ficha-acciones-design.md`.

## 2026-11-12 — Ficha con gesto

- **Dentro de la ficha de obra, el color de tipo es el de la obra.** `WorkScope` redefine
  `--type-*` como el acento de la obra (y `--type-*-ink` como su acento de texto), así que la nota,
  el histograma y el chip de tipo dejan de chocar con el tinte (naranja sobre rojo, turquesa sobre
  verde). Matiza la decisión que tiñó la nota con el tipo: fuera de la ficha (feed, biblioteca,
  perfil, `/post/[id]`) sigue con el color del tipo.
- Las hojas de cierre, nuevo pase y retomar las monta `PassActionsProvider` fuera de `WorkScope` y
  conservan el color de tipo global. Los `<dialog>` de dentro (menú ⋯, añadir a colección, nota en
  el margen) siguen el tinte como el resto de la ficha. No hay regla que restaure colores en
  `dialog`: un primer intento la añadió y se retiró.
- **La tarjeta del pase responde:** la pastilla de estado se desliza y el punto late, la barra de
  progreso se llena, los puntos de nota crecen bajo el cursor y saltan al fijarla, y el botón
  principal se hunde. El histograma de Comunidad crece al pintarse.
- Sin librerías de animación: los gestos los pinta CSS, dentro de `prefers-reduced-motion:
  no-preference`. Sin textos nuevos, sin esquema, sin caché. No se añade celebración al terminar:
  ya la da el ritual de cierre.
- Los gestos de `RatingDots` (`lively`) y de `RatingHistogram` (`animate`) van tras una prop que
  solo enciende la ficha. El salto de la nota no depende de `disabled` (la tarjeta se deshabilita
  mientras guarda) y no se dispara si la escritura se rechaza: `onChange` puede devolver `false`.
- Spec: `docs/superpowers/specs/2026-11-11-ficha-con-gesto-design.md`.

## 2026-11-20 — «Mi registro» como tira de lectura

- En libros, las sesiones se pintan como una **tira del libro**: un tramo por sesión, del ancho de
  lo leído, con las notas como marcas. Su altura no depende de cuántas sesiones haya. Debajo, las
  tres últimas; el resto, en un historial por meses plegado.
- **Una nota está en un solo sitio visible:** el detalle del tramo seleccionado (por defecto, la
  última sesión) o un grupo suelto («Más adelante», «Después de la última sesión», «Otras notas»).
- **Fechas absolutas** en todas las listas de sesiones («9 nov»; con año si no es el actual).
- **Fuera el panel «Progreso»** en los tres tipos: su nota y su página ya estaban en la tarjeta
  del pase. La edición pasa a un chip en la cabecera de «Mi registro».
- La ficha de libro carga hasta 500 sesiones por pase (antes 20) para dibujar la lectura entera.
- Spec: `docs/superpowers/specs/2026-11-11-ficha-linea-de-lectura-design.md`.

## 2026-11-23 — Línea de lectura: reglas tras los e2e

- La nota va a la sesión más reciente cuyo tramo contiene su página: con relecturas o
  correcciones, la nota de hoy caía en un tramo antiguo y no se veía.
- Por defecto se abre el tramo más reciente que contiene la página actual (si no hay, el último
  que avanzó).
- Cada tramo se dibuja en sus páginas (left y ancho por página, el más reciente encima), ya no en
  fila por orden de tiempo: no hay hueco entre meses, que se distinguen por la opacidad.
- El compositor de notas solo está en el tramo de la página actual y se ancla en ella.
- Las sesiones se borran desde las filas, no desde el detalle.


### 2026-11-23 · Ficha de obra unificada (#1627)

La ficha integra información, comunidad y episodios. En escritorio el historial extenso tiene un segundo destino y en móvil se abre desde el resumen personal. Una película con un único pase muestra su diario en la ficha. Los enlaces previos a episodios, comunidad y registro conservan su destino. El registro del libro mantiene la tira, las tres sesiones recientes y el archivo mensual plegado.

La distribución de notas de Comunidad se muestra en la ficha desde la primera valoración, con el recuento de cada intervalo accesible por toque y teclado.

Las valoraciones siguen en el resumen lateral. Las reseñas y sus conversaciones ocupan el ancho del cuerpo de la ficha, con tres reseñas y cinco conversaciones iniciales por reseña.

La tarjeta del pase mantiene los estados a la vista y reserva el color de acento para la acción principal. La nota comparte fila con esa acción cuando cabe y pasa debajo en las tarjetas estrechas.

El registro personal agrupa cada pase en una entrada con fecha, nota y reseña. Las acciones de anotación y colección siguen disponibles con el cuaderno vacío. En libros la captura de una cita conserva la página del tramo actual.

La ficha reúne el estado, la nota y la acción principal en el pase personal. En móvil va antes de la información y los episodios. En escritorio encabeza la columna derecha. El estado se cambia desde un selector nativo y la acción de repetir un pase completado aparece una sola vez en el bloque.

La rejilla móvil de episodios agrupa cada temporada en un bloque y recorre sus episodios de izquierda a derecha. La media usa las notas disponibles de la fuente elegida. En escritorio se mantiene la tabla comparativa.

La ficha de serie muestra las valoraciones comunitarias por episodio directamente. Desde cuatro temporadas ofrece un índice; el detalle público conserva la rejilla y la posición. «Mi registro» reúne los episodios del pase, su puntuación y reseña, con un filtro de vistos sin puntuar que recorre todas las temporadas. Marcar el siguiente episodio mantiene la puntuación inmediata.

En «Valoraciones por episodio», el control «Información por episodio» alterna la rejilla con una guía de capítulos agrupados por temporada. Cada fila muestra el título, la valoración comunitaria y la sinopsis disponible. La guía está disponible también en series de una temporada.

La guía pública de episodios requiere elegir temporada y capítulo antes de mostrar su ficha. Las temporadas de más de 50 capítulos se consultan por tramos de 50 y permiten buscar por número o título en la temporada completa.

La guía usa tarjetas de temporada y botones de episodio. La rejilla muestra una temporada a la vez en series con más de 10 temporadas, más de 100 capítulos o numeración de episodio superior a 50. Comparte con la guía la búsqueda y los tramos de 50.


## 2026-12-14 — Inicio con portada interactiva y actividad del círculo

La portada reutiliza los controles de registro de Hoy. Se puede plegar y cambiar de obra. En escritorio, el acceso a las estanterías, el Buzón, los clubes y las partidas comparte fila con el saludo. Las columnas laterales incluyen portadas y enmarcan el feed central. En móvil, el Buzón y La Gaceta quedan visibles junto al botón «Más», que despliega el resto de accesos. Las estanterías se consultan en dos filas independientes. «Sacar un lomo» conserva la tirada clásica y añade filtros dinámicos cuando existen candidatos.

Los planes de cine y las recomendaciones llegan como cartas privadas a seguidores. La visita de una mascota se deriva de la última carta sin abrir y respeta la visibilidad del perfil. Las cartas se agrupan en un buzón de 80 entradas recientes. El selector usa las últimas 150 entradas activas.

La pregunta rota semanalmente y el duelo elige dos películas entre las 80 primeras del catálogo por fecha de alta e identificador. La edición cambia a medianoche de Madrid. El recuento incluye el voto propio y los visibles del círculo. Mostrar las respuestas tras participar es una regla de interfaz. La visibilidad en base de datos depende de la relación de seguimiento.

La Gaceta destaca hasta cuatro conversaciones de los siete últimos días entre las primeras 20 entradas del feed sin filtros. Se omiten los textos de las reseñas en las vistas previas. Las lecturas dependen de la sesión y se cargan bajo Suspense. La reutilización del feed con React.cache se limita a la petición.


## 2026-12-14 — Escenarios y actividades del Inicio

La portada reserva la misma altura para títulos de una o varias líneas. Las películas y series usan el fondo de TMDB del catálogo cuando está disponible. Si falta o falla, se utiliza una de cinco escenas locales. El género y el título orientan la elección y el identificador de obra mantiene estable la variación de color y composición. Esta decisión no requiere consultas externas de metadatos ni cambios de esquema.

Los diálogos del Inicio reutilizan la paleta y los materiales de «Sacar un lomo». La pregunta y las cartas ofrecen una balda de cuatro portadas por página con búsqueda y barajado local. El duelo muestra el reparto de votos del círculo y las sagas se recorren de una en una. Los atajos de cine rellenan el horario y requieren confirmar el envío.

## 2026-12-14 — Carga de perfiles y publicaciones

Tras verificar la visibilidad de la publicación, la conversación se presenta mientras se completan el resumen de obra y las recomendaciones en dos bloques independientes de Suspense. En el perfil, las cifras se resuelven dentro de su propio bloque. Si falla el recuento se omite el bloque para evitar mostrar ceros incorrectos.

El feed y el detalle comparten el resultado de moderación entre cada lote de posts y sus comentarios solo durante la petición. Fijar comentarios sigue dependiendo de la propiedad del hilo. Las lecturas conservan la sesión y la RLS. [Mediciones](../testing/2026-12-14-perfiles-posts.md).

## 2026-12-14 — Prioridad del muro de actividad

En la pestaña Actividad, una vez comprobada la visibilidad del perfil, la consulta del muro empieza junto con la de la cabecera. React reutiliza el resultado dentro de la misma petición para el par perfil y visitante. La portada gráfica sigue en paralelo. Las cifras, el bloque de actividad actual y el resumen anual esperan a que termine la consulta del muro para reducir la competencia por la base de datos. En el resto de pestañas no se precarga el muro.

Las portadas del muro solo necesitan el total de reacciones visibles, que se calcula en la consulta de los destinos de interacción bajo RLS. Las tarjetas de conversación conservan el detalle y los permisos. Se aplica el mismo criterio al cargar más publicaciones. [Mediciones](../testing/2026-12-14-perfiles-posts.md#segunda-optimización-del-muro-de-actividad).

## 2026-12-14 — Comunidad y La plaza

La entrada de Comunidad abre La plaza. Las búsquedas guardadas con `?q=` siguen abriendo Clubes. Al borrar la consulta el buscador conserva `?tab=clubes`. Personas mantiene la búsqueda pública y el acceso a la comparación completa en Entre nosotros.

La plaza destaca una actividad del club, una obra pendiente en común o una conversación visible. Si faltan las tres, ofrece explorar clubes. Los planes de grupo usan las actividades y eventos existentes. Las propuestas a una persona llegan a su buzón privado como cartas, sin un estado de asistencia adicional. La agenda presenta horarios de Madrid.

Afinidad ordena cada página de 24 personas por las coincidencias visibles con los 100 pases activos más recientes del visitante. Descubrir sugiere perfiles públicos entre los primeros 100 por nombre de usuario. Para la propuesta destacada se buscan coincidencias entre los 16 seguidos más recientes. Se comparan tipo e identificador de obra. Las consultas usan el cliente de la sesión sin caché compartida.

## 2026-12-14 — Biblioteca y escaparate

Biblioteca mantiene Todo, Colecciones y Sagas. Las tres vistas comparten los filtros de cada sección. Las portadas permiten elegir la densidad en móvil. Colecciones conserva las dos columnas en móvil y ofrece ampliar las tarjetas. El detalle de una colección también admite las tres vistas. La ficha rápida abre el registro de sesiones del pase activo en curso para libros y series, el compositor de notas y la ficha completa.

Los seis destacados siguen ligados a los pases activos y a la visibilidad vigente. En móvil se agrupan de tres en tres. La madera, el fondo, la iluminación, los adornos, el orden del escaparate y la vista de Biblioteca son preferencias locales separadas por cuenta. El perfil público mantiene su presentación. La mascota de la balda abre Sacar un lomo. La selección múltiple comprueba en servidor la propiedad de la colección y de los pases antes de añadir las obras sin duplicar miembros.

## 2026-12-15 · Diario personal y creación de experiencias

La visibilidad de una experiencia se aplica a la ficha y sus momentos. El diario personal del creador se lee por separado. Su texto, emoción, valoración general, obras, reserva y detalles de cada momento se mantienen privados incluso al publicar la ficha. Las puntuaciones por momento sí usan las reseñas existentes. El pasaporte se calcula con asistencias confirmadas y permisos vigentes. La presentación del pasaporte se guarda por cuenta en el dispositivo.

La escritura de la ficha y el diario es atómica. Las fotos y las invitaciones usan las acciones actuales tras guardar. Si alguna falla se conserva la cola pendiente en la pantalla para reintentar sin duplicar la experiencia. El borrador de alta vive en sessionStorage por cuenta y categoría de origen. Se excluyen archivos e invitaciones y se descarta al cancelar o guardar. El recordatorio es una anotación personal sin envío automático.

El mapa muestra posiciones relativas de los lugares con coordenadas de la página filtrada. Solo se abre OpenStreetMap si el usuario sigue el enlace del lugar.

## 2026-12-14 · Revisión de privacidad y edad mínima de 16 años

El titular elige España y UE y revisión previa de las cuentas existentes. La franja
autodeclarada evita conservar fechas o documentos. No acredita la edad. Al desplegar
se restablecen perfiles privados y se apagan los cuatro tipos de autopublicación,
incluso si antes estaban activos. Se conservan seguidores y contenido previo.
Separamos la aceptación de condiciones de la elección de publicar y recibir avisos.
La edad queda fuera de profiles y no se autoriza desde metadata modificable.

Las bajas requieren revisión humana por las referencias de clubes y los objetos de Storage.
La solicitud es idempotente y queda en Administración. La descarga JSON se complementa por
canal de derechos para archivos y datos fuera de la selección. Se retira Speed Insights
del layout hasta validar la medición. El manual de operación es un documento interno,
fuera del repositorio.

## 2026-12-15 · Archivos propios y revisiones de conservación

La copia JSON se complementa con descargas individuales. La lista se filtra por autor con
la sesión del titular y cada descarga vuelve a evaluar su permiso. Se evita incrustar
archivos o enlaces firmados en la copia. La retirada de acceso a la obra o conversación
puede dejar una nota de voz fuera de la descarga y se atiende por el canal de derechos.

El titular aprueba revisar altas sin confirmar y registros técnicos a los 30 días,
expedientes a los seis meses del cierre y cuentas inactivas a los 24 meses.
Cada revisión requiere una decisión documentada. No se programan borrados automáticos.

## 2026-12-15 · Beta privada para personas adultas

La decisión de admitir solo adultos invitados sustituye el diseño de franjas del día 14
antes de desplegarlo. No se piden datos ni confirmaciones nuevas a las cuentas anteriores.
El correo y el código se comparan por huella y la invitación dura siete días. Una nueva
invitación al mismo correo invalida la anterior. Administración comparte el código por
un canal privado y conoce personalmente al destinatario. No se usa verificación documental.
Los enlaces de perfil por UUID requieren sesión y se resuelven sin caché compartida.
La media de catálogo conserva el criterio de una última nota por perfil público mediante
una RPC agregada porque la beta ya no permite leer pases anónimamente.

## 2026-12-15 · Minimización tras el alta de Auth

La prueba con Auth detectó que el proveedor vuelve a guardar datos de alta tras el INSERT.
Se eliminan también en actualizaciones del usuario y escrituras de identidad de correo.
Solo se conserva la evidencia de aceptación en private.account_privacy. Las altas de QA
canjean invitaciones en local o desarrollo sin excepciones en el control de acceso.

## 2026-12-15 · Visibilidad dentro de la beta

El acceso a perfiles públicos requiere sesión también en can_view_profile. Las funciones
que consultan fotos y experiencias con privilegios propios pasan por esa comprobación.
La vista de identidades oculta la ficha al destinatario de un bloqueo. En sentido inverso
conserva la ficha para deshacer un bloqueo unilateral. Desbloquear mantiene las reglas
del club y no recupera el seguimiento. Los ensayos locales usan una tabla temporal
para emitir invitaciones de prueba sin modificar los controles de Auth.

## 2027-01-02 — Las visitas anónimas no pagan trabajo de proveedores externos (#1654, #1655, #1656)

Entre el 23 y el 25 de diciembre de 2026 un rastreo de `/persona/*` agotó la CPU del plan gratuito de Vercel y la app quedó pausada. No creció el número de usuarios. Cada visita sin sesión pedía biografía y filmografía completas, y la filmografía se descartaba porque el anónimo no puede dar de alta catálogo.

- La ficha de persona solo consulta a TMDB y Open Library con sesión, el mismo criterio que ya seguían las fichas de película, serie y libro. Cambio de comportamiento asumido: el anónimo deja de completar la biografía, cosa que sí hacía desde #725, y ve lo que haya guardado.
- «TMDB no tiene biografía» se guarda como `people.bio = ''`. Se prefirió a una columna nueva porque no necesita migración ni grants, y la interfaz ya trataba el texto vacío como ausencia.
- La app pasa a estar cerrada a quien no tiene cuenta (entrada siguiente), así que `robots.txt` cierra todo el sitio a todos los rastreadores y se elimina el sitemap, que anunciaba 32.478 personas. `robots.txt` no pasa por el proxy. No sustituye a un firewall: quien lo ignore recibe la redirección a `/login`.
- Las novedades públicas filtran por mercado, tipo y fecha en SQL. La portada leía la tabla entera (3.717 filas, 3,5 MB) para enseñar tres o cuatro obras. No se usa `use cache`: con el filtro la lectura es de unas pocas filas.

## 2027-01-02 — La beta privada también cierra el coste de las visitas (#1658)

La beta con invitación, decidida el 15 de diciembre por privacidad, se publica ahora también para proteger el consumo: sin sesión solo responden el acceso, la información legal, la privacidad de la cuenta, las rutas de API y los recursos estáticos. Lo demás redirige a `/login` en el proxy, sin renderizar.

- Se asume perder los enlaces públicos de perfil y de obra, sus vistas previas y la indexación en buscadores.
- BiblioPlay también pide cuenta. Sustituye a la decisión 2026-08-29 (3), que dejaba jugar sin registrarse. Las partidas anónimas que queden en un dispositivo se ofrecen para adoptar al entrar, como hasta ahora. Los enlaces NFC de perfil (`/go/<id>`) pasan por `/login` y conservan el destino.
- Los e2e que navegaban sin sesión usan `e2e/support/member-test.ts`: cada prueba entra con una cuenta invitada propia que se borra al terminar.
- El orden de despliegue es obligatorio: primero las migraciones y después el código. El proxy trata un error de `my_privacy_status` como cuenta no activa y mandaría a todo el mundo a `/cuenta/privacidad`.
- Los arreglos de la ficha de persona y de novedades se mantienen aunque el anónimo ya no llegue: son la segunda barrera si la app vuelve a abrirse.
- `export_my_data` incluye el diario personal de Experiencias, que llegó a `main` después de escribir la descarga y se quedaba fuera.
- Las acciones del servidor sin sesión no se redirigen en el proxy: cada acción comprueba la sesión y responde «Tu sesión ha caducado». Redirigirlas hacía que la interfaz anunciara falta de conexión.
- La portada pública sigue en el código (`src/app/(home)/page.tsx`) pero ya no se alcanza, y sus e2e se retiraron. Volver a abrir la app exige reponerlos.
