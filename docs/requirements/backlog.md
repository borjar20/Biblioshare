# Backlog — trabajo pendiente

## Privacidad y comunidad · 2026-12-15

- [x] Beta privada para mayores de 18 años con invitación por correo, condiciones en el registro y acceso de cuentas existentes.
- [x] Privacidad inicial y autopublicación voluntaria en desarrollo.
- [x] Validar en Chromium contra dev el alta, la revocación, el acceso previo, la exportación y la baja con bloqueo por archivos.
- [x] Verificar en dev biblioteca, bloqueo y desbloqueo, club privado, comentarios de voz, fotos y reseñas con roles reales.
- [x] Copia JSON, solicitud de baja con revisión administrativa y canal público de denuncias por correo.
- [x] Descarga individual de fotos propias y notas de voz accesibles desde Cuenta y privacidad.
- [x] Registro de tratamientos, incidentes, moderación y evaluación inicial (documento interno, fuera del repositorio).
- [x] Revisar proveedores, transferencias y licencias de la beta y distinguir evidencias de asuntos abiertos (documento interno, fuera del repositorio).
- [ ] Acreditar el encargo para el alojamiento y el correo, ensayar SMTP, revisar persistencia de Google Books, completar atribuciones y actualizar la información pública.
- [ ] Aplicar en producción las cinco migraciones de la beta (`20261214183000` a `20261215121000` y `20270102190000`) ANTES de desplegar el código, y generar las primeras invitaciones.
- [ ] Antes de producción, resolver pendientes de [validación](../testing/2026-12-14-privacidad-implementacion.md) y ensayar los casos restantes de acceso y baja.

## Rework de sagas y rework visual

- [x] **Biblioteca y escaparate personal** (14/12/2026). Todo, Colecciones y Sagas ofrecen portadas, estantería y lista. El escaparate admite dos baldas en móvil, personalización y reordenación. Ficha rápida y selección múltiple en Todo y en el detalle de colección. Cobertura en `e2e/biblioteca-escaparate.spec.ts`.

- [x] **Rework de sagas · subproyecto 1, fase 1 (ficha de saga para el lector).** Hero
  cinemático, balda de pilas por subsaga, «Te toca», «Sobre la saga» y «Todas las obras»;
  `/saga/[id]/como-leerla` interina y `?tab=mapa` redirige allí. Rama
  `claude/sagas-rework-11497e` (fusionada en main, #1553); [spec](superpowers/specs/2026-10-27-sagas-ficha-lector-design.md),
  [evidencia](testing/2026-10-27-sagas-ficha-lector-f1.md), decisiones del 2026-10-27.
- [x] **Fase 2:** «Tu paso», «Subsagas», acceso al mapa, nota media en «La terminaste» y cierre
  de #761 (#1539). Rama `claude/sagas-ficha-fase-2` (fusionada en main, #1555);
  [evidencia](testing/2026-10-28-sagas-ficha-lector-f2.md), decisiones del 2026-10-28.
- [x] **Fase 3:** «Entre amigos» (#1540): seguidos aceptados con pases en la saga, «Va por X», barra y nota
  media. Rama `claude/sagas-ficha-fase-3` (fusionada en main, #1559);
  [evidencia](testing/2026-10-28-sagas-ficha-lector-f3.md), decisiones del 2026-10-28.
- [x] **Rework de sagas · subproyecto 2 (atlas de la saga).** `/saga/[id]/mapa` pasa a ser un atlas
  (lentes Orden · Rol · Publicación, capas Itinerario y Progreso, mini-ficha y lista accesible) que sustituye al
  grafo y a «Cómo leerla». Rama `claude/sagas-atlas-a6e350` (PR pendiente);
  [spec](superpowers/specs/2026-10-28-sagas-atlas-design.md),
  [evidencia](testing/2026-10-28-sagas-atlas.md), decisiones del 2026-10-28 («Atlas de la saga»).
- [x] El itinerario curado expande sus pasos-bloque en el atlas (#1541); se cierra con la PR del atlas.
- [x] **Rework visual · Perfil visual (#1580).** `/u/[username]` con cabecera en capas (mosaico y abanico de
  Destacados), cifras grandes, «Leyendo ahora» con mascota compacta, «Su año» y la actividad como muro mixto por
  mes. Rama `claude/perfil-visual` (PR pendiente); [spec](superpowers/specs/2026-10-29-perfil-visual-design.md),
  [evidencia](testing/2026-11-01-perfil-visual.md), decisiones del 2026-11-01. Sin migraciones ni `use cache`.
- [x] Apertura de perfiles y posts. La conversación y la cabecera se muestran sin esperar a los
  paneles secundarios. [Mediciones antes y después](../testing/2026-12-14-perfiles-posts.md).
- [x] Partida «Sacar un lomo»: candidatos, mascota, duelo y apertura en el sitio (spec 2026-11-06).
  Entrada bajo 1100 px por `HomeDrawTile` y desde 1100 px por el lomo-botón «¿Cuál toca?»; sin migraciones
  ni `use cache`. [Spec](superpowers/specs/2026-11-06-sacar-lomo-partida-design.md), decisiones del 2026-11-06.
- [x] Ritual de registrar sesión y cerrar lectura (spec 2026-11-07): marcapáginas sobre el libro de canto,
  mascota con frases de datos, microrritual al guardar y cierre con objeto por tipo, lacre y dedicatoria.
  Sin migraciones ni `use cache`. [Spec](superpowers/specs/2026-11-07-sesion-y-cierre-ritual-design.md),
  decisiones del 2026-11-07.
- [x] Ficha como cartel propio de cada obra (spec 2026-11-09): cartel a sangre, sobre atmósfera o
  tipográfico según el origen de la imagen, tema teñido con el tono de la obra y columna de cartel
  desde 1280 px. Sin migraciones; `getWorkHue` con `use cache` (regla #437).
  [Spec](superpowers/specs/2026-11-09-ficha-cartel-design.md), decisiones del 2026-11-09.
- [x] Botones y acciones de la ficha (spec 2026-11-10): tres intenciones sustituyen a «Seguir», la
  tarjeta del pase es el mando (estado, acción principal y nota) y Mi registro queda para el
  historial. Sin migraciones ni `use cache`; misma PR que la ficha cartel (#1617).
  [Spec](superpowers/specs/2026-11-10-ficha-acciones-design.md), decisiones del 2026-11-10 y 2026-11-11.
- [x] Ficha con gesto (spec 2026-11-11): dentro de la ficha la nota y el color de tipo toman el tono
  de la obra, y la tarjeta del pase responde con gestos (pastilla de estado deslizante, barra que se
  llena, puntos de nota que crecen y saltan, botón que se hunde); el histograma de Comunidad crece al
  pintarse. Sin librerías de animación; respeta el movimiento reducido.
  [Spec](superpowers/specs/2026-11-11-ficha-con-gesto-design.md), decisiones del 2026-11-12.
- [x] Ficha unificada para libros, películas y series con acceso contextual al historial y episodios integrados.
- [x] «Mi registro» como línea de lectura en libros, con limpieza de duplicados en los tres tipos.
  [Spec](superpowers/specs/2026-11-11-ficha-linea-de-lectura-design.md), decisiones del 2026-11-20.

## Moderación administrativa — #1183

- [ ] Retirada/restauración/borrado definitivo de clubes, publicaciones y comentarios,
  reportes e historial: implementación en `codex/moderation-admin`; esquema y
  permisos, build y recorridos de navegador verificados en dev el 2026-09-15. Pendiente despliegue
  de aplicación en producción; ambas migraciones ya aplicadas y permisos comprobados
  allí el 2026-09-15. Contrato en la spec del 2026-09-15.

## Novedades — esquema de calidad productivo; publicación, enriquecimiento y curación seguidos en issues

- [x] Primera versión en `codex/novedades`: calendario público, selección personal,
  edición de libros y avisos independientes. Código y esquema local/dev verificados
  el 2026-10-06; seis recorridos y revisión final de navegador R3 PASS. Evidencia:
  `docs/testing/2026-10-06-novedades.md`.
- [x] Integrar y desplegar en producción mediante [PR #1424](https://github.com/borjar20/Biblioshare/pull/1424),
  con CI verde. Las cinco migraciones, las rutas pública/protegida y el endpoint sin
  credencial se verificaron; el job horario se activó después de esos gates.
- [x] Observar una ejecución programada real: `run_id=59355` terminó correctamente el
  2026-10-06 a las 17:00 UTC y publicó 124 anuncios de TMDB. No se insertaron fixtures.
- [x] Implementar recuperación opcional de metadatos y separar anuncios con información limitada
  en código (PR #1452) y esquema local/dev/producción (2026-10-07, #1451); acceso público
  desde título/portada (#1449).
- [x] Publicar código de PR #1452: merge 9e3d45b5 y smoke público de rutas/enlaces del 2026-10-07; #1449 cerrada.
- [ ] Observar el siguiente enriquecimiento diario (#1451); evidencia en
  `docs/testing/2026-10-07-novedades-quality.md`.
- [x] Estabilizar la cabecera entre obras, incorporar escenarios según el catálogo y rediseñar los diálogos de Inicio con los materiales de «Sacar un lomo».
- [x] Implementar el Inicio con portada interactiva, actividad del círculo, Buzón, La Gaceta, pregunta y duelo diarios, continuidad de sagas y filtros de «Sacar un lomo». Verificado en local con Supabase de desarrollo el 14/12/2026.
- [x] Implementar y verificar localmente el rediseño Paper de Inicio y Novedades (#1450).
- [x] Añadir calendario lateral por mes/día, acceso directo a información limitada y
  anuncios sin mes y Volver arriba móvil, conservando las tarjetas Paper (#1450,
  candidato en PR #1455).
- [x] Agrupar tipos, mercado y vistas en un panel Paper plegable, con controles táctiles y
  navegación/contexto conservados; verificado localmente en PR #1455 (#1450).
- [ ] Integrar/publicar el candidato visual y verificar las rutas productivas (#1450).
  Evidencia: `docs/testing/2026-10-07-novedades-paper.md` y
  `docs/testing/2026-10-07-novedades-calendar.md`.
- [x] Implementar resúmenes visuales expandibles del Inicio con sesión en móvil y
  compactar solo Sale esta semana en PC, con scroll independiente de laterales
  (#1453/#1454, 2026-10-07; candidato local). Refinado a despliegues dentro de
  Inicio, manteniendo la crónica como reproductor (PR #1457). Publicación pendiente.
- [ ] Curar la selección editorial inicial de libros y revisar semanalmente las fuentes.
  Aún no hay filas editoriales, suscripciones ni entregas, así que no se ha probado una
  notificación a usuarios. Seguimiento: [#1423](https://github.com/borjar20/Biblioshare/issues/1423),
  que permanece abierta para este trabajo de contenido.

> **[Estado vivo · reconstruido contra código + issues el 2026-08-19 · §P0/§P1
> reverificadas contra issues y BD el 2026-08-24 · recuento de issues al
> 2026-08-28 · estado de Mascota RPG UI actualizado el 2026-09-09 · Mascota RPG R5
> y errores/checkpoints finales y anteriores de entrenamiento, lecturas previas de pases y contrato histórico de replay reverificados el 2026-10-01;
> frontera de endpoints de OpenLibrary verificada localmente y en CI/CodeQL el 2026-10-02 (#1292);
> filtros de tipo reverificados contra código y navegador local el 2026-10-02 (#1295);
> cuota de altas Google Books verificada en local/dev/prod y CI el 2026-10-02 (#1237);
> arranque, configuración del reloj y contraste de asientos verificados contra código y build/start local el 2026-10-02 (#964, #995, #999);
> navegación principal, herramientas de Biblioteca y Comunidad verificadas contra código y navegador con build/start local el 2026-10-03;
> cabecera y panel de notificaciones #1349 verificados con build/start local y siete E2E focales PASS el 2026-10-04; verificación sobre candidato local; integración/publicación rastreadas en [PR #1351](https://github.com/borjar20/Biblioshare/pull/1351);
> Recursos #1328/#1007 verificados en la base Experiencias con cinco casos de persistencia y dos de editor PASS el 2026-10-03; CI de publicación exigida en la PR;
> fichas Recursos y edición de asientos MTG #1006/#1008 verificadas con ocho E2E de build/start, a 390/1280 px, el 2026-10-04; CI del HEAD integrado exigida;
> esquema de Experiencias aplicado y verificado en producción el 2026-10-03; integración/despliegue en PR #1323 y #1293;
> notas en el margen #1380 implementadas y verificadas en dev el 2026-10-05; esquema aplicado en producción el mismo día; código en la PR;
> Novedades implementadas y verificadas en local/dev el 2026-10-06, incluidos seis recorridos y revisión de navegador R3 PASS; despliegue de código y esquema verificados en producción, scheduler activo y primera ejecución horaria correcta el 2026-10-06; queda pendiente la curación editorial inicial en #1423]**
>
> **Las issues SON el backlog operativo** (regla de AGENTS.md): **330 abiertas a
> 2026-08-28** —**0 P0**, 6 P1, 227 P2, 97 P3—, todas con área/tipo/prioridad;
> la suma cuadra con el total, así que no hay ninguna sin etiquetar. Las 66 que
> entran respecto al 2026-08-24 son casi todas del plan obra/edición/
> representación (bloque de abajo): una rama que abre 37 issues no es una rama
> que fuera mal, es el precio de trocear una pieza grande sin encadenar
> hallazgos a la PR en curso. Siguen sin haber P0. Este doc es
> el mapa de medio plazo: qué features NO existen aún y por dónde empezar. **Lo hecho ya no vive aquí**: el mapa de lo que existe es
> `docs/PROYECTO.md`. La narrativa de cómo se hizo cada cosa, en
> `docs/superpowers/specs/`.
>
> Reconstrucción 2026-08-19: se retiraron de «pendiente» tres items que ya
> estaban construidos (§7.4 colecciones, §7.15 listas curadas, §7.20 clubs con
> hitos anti-spoiler) y dos con redacción obsoleta (regenerar types por sagas;
> «compilar Android» bloqueado por un bloqueo que ya no existe).

## P0 — antes de seguir desarrollando

Cuatro problemas reales (dos pares de issues duplicadas a fusionar). **Todos
cerrados el 2026-08-19** — se conservan aquí como registro de qué eran y de cómo
se cerraron, no como trabajo pendiente.

1. ~~**#689/#687** — escalada user→admin en el alta de perfil pre-onboarding.~~
   **CERRADO 2026-08-19**: policy `20260861` (rescatada al repo) + trigger
   `enforce_role_insert_user_only` (`20260863`), verificado en dev y prod.
2. ~~**#690/#688** — escritura/borrado de reseñas ajenas vía la vista
   `pass_reviews`.~~ **CERRADO 2026-08-19**: la vista ya no tiene grants de
   escritura (`20260862`, rescatada al repo), verificado en dev y prod.
   `security_invoker` **descartado a propósito** — rompe la lectura, ver
   `decisiones.md` (2026-08-19).
3. ~~**#677** — backup real de producción (PII) trackeado en git.~~ **CERRADO
   2026-08-19**: destrackeado y `/backups/` ignorado. El dueño del repo decide
   **no purgar el historial** (repo privado, cuentas de prueba). A revisar si el
   repo pasa a ser público — los ficheros siguen en los commits anteriores.
4. ~~**#674** — envenenamiento del catálogo global.~~ **CERRADO 2026-08-19**: las
   seis migraciones en dev y prod, con `f` aplicada tras el deploy en verde.
   Comprobado en prod: `INSERT` directo → `42501`, alta por RPC → shell vacía.
   Arregla de paso #699 (hidratación de libros bloqueada para el rol `user`).
   Ver `data-model.md` §2.1.

**Los cuatro P0 de la auditoría 2026-08 quedan cerrados el 2026-08-19.**

## P1 — siguiente bloque (issues abiertas)

- [x] #956 — Los E2E de Play ya leen la partida activa desde IndexedDB. Reverificado
  el 2026-09-30: 13 pruebas de MTG y 6 de navegación pasan sin reintentos ni semillas
  remotas; locator de accesibilidad #1003 ajustado y reverificado el 2026-09-30.

- [x] #1161 — Biblioteca vacía con cientos de películas: corrección y pruebas
  locales completadas el 2026-09-08. Entrega y comprobación publicada en #1161 / PR #1162.

**Barrida del 2026-08-19: los diez P1 de escritorio quedan CERRADOS** (#691, #678,
#676, #675, #654, #643, #609, #584, #582, #514). Mergeada en #711 y **aplicada a
producción el mismo día**, con las migraciones DESPUÉS del deploy del código (son
restrictivas sobre caminos que el código viejo sí usaba). Detalle del esquema en
`data-model.md` §8.1 y de las decisiones no obvias en `decisiones.md` (2026-08-19).
Dos se cierran corrigiendo su diagnóstico: **#654 ya no reproduce** (los tipos de
`main` son idénticos a una regeneración desde dev y `next build` sale limpio; lo
arregló #674) y **#514 no es una fuga** (el 200 sirve el contenido del 404, con
`noindex`, y es comportamiento documentado de Cache Components — no se arregla).
Salieron cinco issues nuevas: #706, #707, #708, #709, #710.

**Puesta al día del 2026-08-24.** El párrafo que había aquí llevaba tres días
mintiendo: listaba como «issues por abrir» hallazgos que las acciones 3-8 ya
habían cerrado. Estado real:

- **#699 cerrado** (lo arregló #674, ver P0 arriba). **#679/#680 no son P1**: se
  reetiquetaron a P2 y viven con el resto de sueltos del bloque de abajo.
- **Cerrados en las acciones 3-5** (2026-08-20, `decisiones.md` de ese día):
  F1-001 → #713 (reseñas de serie invisibles), F1-002 → #714 (import sin fechas),
  F1-004 → #715, F1-005/006 → #716, y los triviales de móvil F4-001/002/012 más
  F4-011 → #722 (controles del mapa) y F4-018 → #724 (auto-zoom iOS).
- **Cerrados en las acciones 6-8** (2026-08-20/21): F4-010/013/015,
  F3-006/011/012/014/015 y F3-010/F4-007/F1-025. Detalle en el bloque P2.
- **F1-003 → #782, CERRADO el 2026-08-24 eliminando la feature.** Los dos
  triggers (`autoadd_library_on_activity_join/item`) escribían en
  `library_entries` —congelada, y que la app no lee— en vez de crear un pase, así
  que el «auto-añadir a biblioteca» de las actividades de club no hacía nada
  visible. Se eligió **borrarlos y levantar acta** en vez de reimplementarlos
  contra `passes`: esa tabla tiene máquina de estados propia y obligaba a
  resolver el choque con un pase preexistente desde un trigger *cross-user*.
  Migración `20260876`, aplicada a dev y prod; verificado contra `pg_proc` que ya
  **no queda ningún escritor** de la tabla. Las 153 filas de prod se dan por
  perdidas. Acta permanente en **#784** (`tipo:acta`) y razonamiento en
  `decisiones.md` (2026-08-24).

**#751 cerrado el 2026-08-24** (la hidratación perezosa de las fichas no corría
en producción: el cliente de la petición acababa dentro de `after()`). Mergeado
en la PR **#756**, detrás de la **#752** (acción 9), con las dos ramas puestas
al día contra `main` ese mismo día. Verificación: typecheck limpio, 1.912
unitarios, `next build` verde y los e2e **contra `next start`** —la única vía
que ve ese fallo—, con `busqueda-hidratacion` comprobando la columna
`hydrated_at` y no «la ficha sigue viva». De paso entra `after-guard.test.ts`,
que recorre los Server Components y falla si un callback de `after()` vuelve a
tocar el cliente de la petición.

**Con #782 cerrado no queda ningún P1 abierto en el repo** (0 de 264, comprobado
por etiqueta el 2026-08-24 — no con `gh issue list`, que trunca en silencio a
partir del `--limit`). El siguiente trabajo sale del bloque P2 de abajo.

Salió una issue nueva al verificar: **#785** (`tipo:sospecha`) —
`e2e/pase-hub.spec.ts` sale rojo cuando corre junto a otros specs y verde en
solitario, contra build de producción. No es una regresión de este cambio (la
rama es byte-idéntica a `main` en `src/`); se sospecha contención sobre la cuenta
compartida `devtest`, la misma familia que #750. Sin confirmar.

**Corrección del 2026-08-25: el «cero P1» duró un día.** Ese mismo 2026-08-24, al
cerrar la rama de reacciones con emoji libre, se abrieron **#787 y #788** — dos
e2e sociales en rojo, ambos `P1`. **Cerrados el 2026-08-25** reparando los specs,
no la app: ninguno era una regresión, los dos afirmaban un producto que se había
cambiado a propósito. `thoughts.spec.ts` esperaba el hilo desplegable dentro de
la tarjeta del feed (posts Spec 2b lo movió a `/post/[id]`) y
`social-interaction-targets.spec.ts` esperaba un pase sin post visible en el feed
(#558 lo dio por invisible para v1) y un botón «Me gusta» que el `ReactionBar` de
emoji libre había sustituido. Razonamiento en `decisiones.md` (2026-08-25). La
lección, que es la que vale para la próxima: **un cambio de superficie deja tests
mintiendo en specs que no toca, y no se ve hasta que la suite entera corre.**

Al verificar salieron **seis tests más en rojo, todos preexistentes en `main`** y
todos de la misma familia, con tres causas distintas que NO se mezclan:
**#802** (P1, `posts.spec.ts` ×3: la copia de la campana de #799),
**#801** (P1, `social-optimista` + `social-safety:159`: «Me gusta» renombrado a
«corazón rojo» por el catálogo de emoji) y **#803** (P2, `social-safety:92`:
reportar/borrar detrás del «···» por F3-012). Ninguno es un bug de producto: el
aviso se crea, reaccionar funciona y reportar funciona — lo que miente es la
aserción. Salió además **#800** (P2): los e2e dejan catálogo desechable en `dev`
cuando mueren por timeout (22 libros, 5 sagas, 5 personas, 6 perfiles huérfanos,
el más viejo del 2026-07-10).

**#802, #801 y #803: cerradas también el 2026-08-25**, en un segundo pase sobre
los mismos seis tests. Los tres arreglos son de localizador y de copia; el
producto no se toca. Queda **#800** abierta (limpieza de `dev`, no bloquea nada).
Lo que se lleva de aquí, y va contra la causa y no contra el síntoma: **el nombre
accesible de un emoji es un contrato entre `reaction-constants.ts` y los specs**,
y copiarlo a mano rompió `social-optimista.spec.ts` dos veces seguidas (#750 y
#801). Ahora los specs importan `QUICK_REACTION_NAMES`, así que renombrar un
emoji falla en el typecheck y no tres semanas después en la suite.

**#800 también cerrada el 2026-08-25**, con el diagnóstico corregido: la issue
culpaba al `finally` que no corre tras un timeout, y esa causa existe, pero la
que más filas dejaba era otra — los `deleteUser` de los specs no miran `res.ok` y
el borrado rebota contra cinco FK **ON DELETE NO ACTION**, así que el usuario se
queda aunque el test pase en verde. `e2e/global-setup.ts` barre ahora el rastro
desechable antes de la suite (`e2e/support/sweep-disposable.ts`): la primera
pasada se llevó 62 usuarios, 43 libros, 5 sagas, 5 personas, 18 `club_posts` y 10
posts huérfanos; `dev` quedó a cero en las cinco medidas. Quedan abiertas **#806**
(que el borrado del usuario falle ruidosamente también DENTRO de la pasada),
**#807** (catálogo sin prefijo, fuera del barrido) y **#805** (`splash.spec.ts`
prueba un overlay retirado en #446: un test rojo y otro verde que no prueba nada).

## P2 — mantenimiento (acciones 6-9 del roadmap)

- [x] **#1295 — filtros de tipo dentro de su contenedor.** `TypePills` permite
  saltos de línea conservando textos, tamaños y destinos en Buscar y alta manual.
  Corrección verificada en la propuesta: ocho casos de QA y cuatro E2E durables
  contra build/start local a 320/1280 px, más lint y typecheck PASS.
  Evidencia: `docs/testing/2026-10-02-search-type-pills-1295.md`.

- [x] **#1292 — impedir que un identificador cambie el endpoint de OpenLibrary.**
  Validación de work keys/ISBN y segmentos codificados implementados; 80 pruebas
  focales, 256 de módulos afectados, lint y typecheck PASS local el 2026-10-02.
  CI: 3950 unitarios y 67 casos de navegador PASS; CodeQL sin resultados. Evidencia:
  `docs/testing/2026-10-02-openlibrary-endpoint-boundaries-1292.md`.

- [x] **#1116 — contrato verdadero de resultados históricos.** `fight` opcional
  en replay, entrenamiento y resolución de aventuras; resultados y releases
  congelados conservados. 46 unitarios y typecheck PASS. Evidencia:
  `docs/testing/2026-10-01-historical-replay-result-types-1116.md`.

- [x] **#1110 — abortar el guardado si falla una lectura previa del pase.**
  Fechas y reseña previa comprobadas antes de escribir; 27 unitarios PASS.
  Evidencia: `docs/testing/2026-10-01-pass-prerequisite-reads-1110.md`.

- [x] **#1171 — distinguir errores y acciones del entrenamiento.** Conexión,
  sesión caducada y combate incompatible; reautenticación y recuperación de
  decisiones verificadas con 70 unitarios y 12 recorridos contra build/start.
  Evidencia: `docs/testing/2026-10-01-training-error-actions-1171.md`.

- [x] **#1281 — checkpoint del tick final.** Los nuevos checkpoints terminados
  recuperan y resuelven el mismo resultado sin otro paso de juego; 79 unitarios
  y dos recorridos de navegador PASS. Evidencia:
  `docs/testing/2026-10-01-terminal-checkpoint-1281.md`.

- [x] **#1284 — checkpoints antiguos sin marca de final.** Aviso de recuperación
  y continuación explícita con el mismo intento e inputs; 81 unitarios, diez
  casos de QA y dos regresiones E2E durables PASS. Evidencia:
  `docs/testing/2026-10-01-legacy-checkpoint-recovery-1284.md`.

- [x] **#1208 — recursos y prioridades del hero.** Backdrops TMDB adaptados
  a su familia de tamaños, una prioridad explícita alta y recurso compartido
  entre portada/fondo de libro. 18 unitarios y 30 recorridos contra build/start
  local; evidencia en `docs/testing/2026-10-01-hero-images-1208.md`.
  El visor compartido se resuelve en #1278, debajo.

- [x] **#1287 — contrato de recursos del E2E del hero.** Compara las URLs
  seleccionadas, su identidad y prioridad; conserva peticiones duplicadas
  sin confundir el routing sintético con la caché HTTP. Evidencia en
  `docs/testing/2026-10-01-hero-resource-contract-1287.md`.

- [x] **#1278 — cargar el original solo al ampliar una imagen.** El visor
  nativo conserva Escape, cierre por clic, foco y reapertura; solo monta la
  URL que se ha pedido abrir. 16 recorridos contra build/start cubren fichas,
  perfil y club en móvil/escritorio. Evidencia y límites:
  `docs/testing/2026-10-01-image-zoom-loading-1278.md`.

- [x] **#1271 — conservar el destino administrativo al pedir login.** El proxy
  recuerda subruta y filtros del anónimo; layout y RPC conservan el gate de
  rol. 22 unitarios y ocho recorridos en dev y build/start local verificados;
  evidencia en `docs/testing/2026-10-01-admin-login-return-1271.md`.

- [x] **#1274 — lecturas de sesión de Ajustes detrás de su frontera de carga.**
  `loading.tsx` aporta el shell estático; se retiran los opt-outs de página y
  layout. Seis recorridos pasan tanto en dev como contra build/start local,
  sin el error de prerender de Ajustes; evidencia en
  `docs/testing/2026-10-01-ajustes-suspense-1274.md`.

- [x] **#875 — referencias de eventos en fusiones de libros.** SQL cubre
  lanzamiento y relaciones de fecha destacada; el reconciliador cuenta ambos
  como rastro de usuario. Regresiones con rollback en local/dev y definición/
  permisos verificados en producción; evidencia en `docs/testing/2026-10-01-merge-eventos-875.md`.

- [x] **#1234 / #1233 / #1232 / #1181 / #1180 / #1179 — lote de parches de
  dependencias.** Lock coherente con Next/eslint 16.3.8, Sharp 0.35.4 y cierres
  de seguridad; instalación, unitarios, build y smoke verificados. Auditoría
  residual resuelta por #1249. Errores de servidor observados: #1250 y #1251.

- [x] **#1249 — remediación de auditoría de dependencias.** Vitest 4.1.11 y
  cierres de Browserslist/Baseline/Nanoid verificados con `npm ci`, auditoría
  npm a cero, unitarios, build y smoke funcional local. La PR #1258 se mergeó
  en `72ae013`; la issue está cerrada y la auditoría de GitHub abierta quedó a
  cero.

- [x] **#754 — notas de ficha fuera de `after()` durante el streaming.** La
  consulta se inicia antes de `after()` y su promesa llega a `NotesSection`;
  el build de producción local, tres unitarios y el smoke de seis rutas
  verificaron el recorrido, incluida la privacidad de notas y una salida
  temprana.

- [x] **#1073 — comprobar el arranque automático de Playwright.** Incidente
  aislado no reproducido el 2026-10-01: seis arranques con caché previa/limpia,
  HTTP 200 y formulario visible; sin elevar el límite de 120 s.
  Evidencia: `docs/testing/2026-10-01-playwright-startup-1073.md`.

- [x] **#1174 — esperar al destino efectivo tras iniciar sesión.** Tres
  aserciones comparan pathname y query del destino; comprobadas en navegador
  con el POST de login retenido y luego liberado, además del smoke de Cuaderno.

- [x] **#1216 — persistir la reseña al cruzar el breakpoint con foco.** El
  panel coordina el blur y el cambio de tamaño para guardar una sola vez;
  22 unitarios, build de producción local y navegador con persistencia en BD,
  selección de otro episodio y recarga verificados en ambos sentidos.

- [x] **#1250 — invalidar las valoraciones de importaciones sin `after()`.**
  El POST autenticado del propietario inicia el trabajo y el worker informa por
  lotes; `private.dispatch_archive_imports` conserva la recuperación por cron.
  Unitarios, tipos, lint focal, build local y smoke 7/7 han pasado. El fallo de
  aislamiento de fixture descubierto durante el smoke se rastrea en #1260.

- [x] **#1260 — aislamiento de la fixture de proveedor entre ejecuciones.** El
  token sintético de TMDB recibe un namespace por ejecución, compartido con la
  fixture de notas, para que la caché de Next no reutilice una respuesta de una
  pasada anterior. La evidencia 7/7 pertenece a la integración local de #1250;
  el candidato aislado pasó los controles de PR #1261.

- [x] **#745 / #755 — ancho del Cuaderno en móvil.** Comprobación de la
  corrección existente de #833: sin overflow a 390 px antes y después de buscar
  y filtrar; controles y nota propia verificados el 2026-09-30.

- [x] **#895 — cliente SSR de Supabase en tiempo de petición.** El límite central
  espera `connection()` antes de cookies y de construir el cliente; comprobado en
  dev sobre seis rutas autenticadas y dos públicas el 2026-09-30; build final
  verificado con prerender parcial conservado en esas páginas.

- [x] **#696 — continuidad de bloque de saga tras una ventana.** El timeline
  separa el tramo posterior con la misma etiqueta y acento, marcado «(cont.)»;
  504 pruebas de saga y navegador focalizado en móvil/escritorio verificados el
  2026-09-30 con fixture local.

- [x] **#737 — decidir cómo reanudar una sesión.** La hoja conserva el borrador,
  permite continuar el pase o reiniciarlo y dirige al nuevo pase tras reiniciar;
  unitarios y recorridos de navegador focalizados verificados el 2026-09-30.

- [x] **#870 — vaciado manual de autor en libros.** `repr_meta.author.source='manual'`
  preserva la curación frente a los dos hidratadores; migración y regresión SQL verificadas
  en dev y definiciones/ACL comprobadas en producción el 2026-09-30.

**Acción 6 — hit-areas + RatingDots táctiles: HECHA el 2026-08-20.** F4-010
(puntuar a dedo pasa a ser un arrastre con la nota visible), F4-013 (check de
episodio visto) y F4-015 (regla de sistema `tap-44`, aplicada al trigger de
`ActionMenu`, el cierre de sheets, las flechas de reordenar y la píldora
«Saltar»). Decisiones en `decisiones.md` (2026-08-20 noche) y la regla en
`UI-GUIA.md` §«Reglas móviles y táctiles» 1 y 9.

**Acción 7 — sistema mínimo de UI: HECHA el 2026-08-20.** F3-006 (el CTA
principal deja de cambiar de color por tipo de medio), F3-014 (`Button` cierra
en cinco variantes, con `danger`; la tarjeta de club entera es el enlace),
F3-012 (lo destructivo se va detrás del «···» y pregunta cuando arrastra otros
datos), F3-015 (`EmptyState` gana talla `panel` y llega a búsqueda, clubes,
agenda y colecciones vacías) y F3-011 (glosario canónico en
`docs/UI-GLOSARIO.md`: «Biblioteca» y «Cuaderno»). Decisiones en
`decisiones.md` (2026-08-20 tarde) y las reglas 3, 4, 7 y 8 de `UI-GUIA.md`.
Quedan fuera a propósito F3-013 (unificar `WorkCard`) y F3-009 (los cuatro
patrones de navegación secundaria): son refactores con su propio alcance.

**Acción 8 — IA de navegación + página de Ajustes: HECHA el 2026-08-21.**
F3-010/F4-007/F1-025 (la app tenía ~8 áreas y 4 entradas de nav: se estrena
`/ajustes` como página real —perfil, visibilidad, contraseña, importar/exportar,
avisos, admin y salir— y un segundo nivel «Tú» que sale del menú del avatar en
`sm+` y de una fila de accesos en el perfil en móvil; Sagas pasa a ser un destino
visible en Buscar). La barra principal NO se toca a propósito. **F1-024 se cierra
como acta, no como trabajo:** su diagnóstico estaba caducado —el autor de un
libro enlaza a `/persona/[id]` desde el 2026-08-13 (`2ed0dc8f`), con e2e propio—
y montar `CreditsSection` en libro duplicaría el panel de metadatos. Decisiones
en `decisiones.md` (2026-08-21); cobertura en `e2e/ia-navegacion.spec.ts`.

**Acción 9 — pasada de revalidación: HECHA el 2026-08-21.** F1-014 (la campana
dejó de purgar el layout raíz en cada apertura: el contador no está cacheado en
ninguna parte, así que no había nada que invalidar), F1-023 (las etiquetas
`credits:*` y `saga-membership:*` se declaraban y no las invalidaba nadie; ya lo
hacen el enriquecimiento —vía `after()`— y los seis escritores de curación de
sagas), F1-030 (cero `revalidatePath` sueltos fuera del módulo central, con un
test que lo impone) y F1-027 (`getCurrentUser()` memoizado en los seis lectores
RSC, y `getClub` envuelto en `cache()` — se ejecutaba dos veces enteras por
petición en `/club/[slug]`). Decisiones en `decisiones.md` (2026-08-21 tarde).
Salieron de aquí dos issues que NO se encadenan: #751 (P1: la hidratación
perezosa de las fichas nunca corre en producción) y #750 (spec de e2e caducado).

**Los sueltos de SEGURIDAD del bloque: HECHOS el 2026-08-25 (tarde).** S2-08 →
**#808** (la app se servía sin ninguna cabecera: ahora CSP de enmarcado,
`nosniff`, HSTS, `Referrer-Policy` y `Permissions-Policy`, con e2e propio),
S2-14 → **#809** (el trigger de curación dejaba fuera `openlibrary_work_key`,
`hydrated_at` y `editions_synced_at`: se gatea la TRANSICIÓN, no la columna, para
no repetir #699), **#681** (formula injection en el CSV de exportación) y
**#683** (`saveUnmatchedBatch` sin el tope `MAX_ROWS`). Decisiones en
`decisiones.md` (2026-08-25 tarde) y el esquema en `data-model.md`.

Salieron tres issues que NO se encadenan: **#810** (la CSP no puede llevar
`script-src`: el nonce exige render dinámico y choca con Cache Components),
**#811** (el resto del rate limiting de S2-11 — alta de catálogo, escritura
social, RPC caras; implementado el 2026-09-06 con cuotas compartidas por usuario,
triggers y guards antes de consultas externas; migración aplicada y verificada en dev y producción el 2026-09-07;
la #684 solo cubría la búsqueda) y **#812** (la migración
`20260878` aplicada también en producción el 2026-09-06; función y tres triggers
verificados, regresión funcional local PASS; evidencia en
`docs/testing/2026-09-06-812-catalog-gate.md`).

Quedan de este bloque los sueltos que NO son de seguridad: **#815** (contraste:
`--muted-foreground` a 3,4:1 y `--foreground-faint` a 2,6:1 sacan axe *serious*
en las 17 rutas) y **#816** (`<main>` + skip-link, ausentes en 15 de 17), que son
F4-022/023 y hasta hoy no tenían issue; y regenerar `graph.json` y
`database.types.ts` (#695, #701, #625).

- [x] **#815 — contraste de los dos tokens (F4-022).** Cerrado el 2026-08-25.
  `--muted-foreground` pasa a `#6b6255` en claro (5,11:1 sobre `--background`); en oscuro no se
  toca, medido y ya pasaba. `--foreground-faint` **no se retoca: se saca del texto** — subirlo a
  AA lo funde con muted (L\* 42,0 contra 42,6), así que los 59 `text-foreground-faint` pasan a
  `text-muted-foreground` y solo quedan 3 dots `aria-hidden`. Bloqueado por
  `contraste-tokens.test.ts` en los tres bloques de tema. Ver `decisiones.md` (2026-08-25, noche).
- [x] **#816 — landmark `<main>` y skip-link (F4-023).** Cerrado el 2026-08-25.
  El landmark subió a `AppShell`, así que lo tienen las 17 rutas de una vez y no
  hay forma de olvidarlo al crear la siguiente; los cuatro `<main>` de página
  (estadísticas ×2, género, notas) pasaron a `<div>` para no dejar dos anidados.
  El skip-link es el primer enfocable de cualquier ruta. Verificado sobre el
  build de producción —las 50 rutas prerenderizadas siguen siéndolo— y cubierto
  por `e2e/a11y-landmark-main.spec.ts`. Ver `decisiones.md` (2026-08-25, noche).

**Las «migraciones fantasma» de F1-017 ya NO son trabajo pendiente: el hallazgo
está caducado.** Comprobado el 2026-08-25 función a función —las 88 de
`pg_proc` en el esquema `public` de dev contra `supabase/`— y **ninguna se ha
quedado sin definición en el repo**. Los cinco RPC que la fase 5 daba por
perdidos (`hydrate_movie`/`series`/`screens_bulk`,
`register_catalog_item(s_bulk)`) viven en `20260818_catalog_c_hydrate_screen.sql`
y `20260818_catalog_e_register.sql` —se rescataron con el resto del juego de
#674 el 2026-08-19— y las tres que no salen en `migrations/`
(`has_min_role`, `current_user_role`, `enforce_role_change_admin_only`) están en
`schema-baseline.sql`, que es su sitio. Límite de la comprobación, y conviene
decirlo: **cubre FUNCIONES, no policies, triggers, grants ni columnas**; para eso
sigue estando `docs/DRIFT-CHECK.md`.

### Obra / edición / representación — HECHO en código el 2026-08-28, SIN desplegar

Plan `docs/superpowers/plans/2026-08-26-obra-edicion-representacion.md` (spec del mismo nombre
en `superpowers/specs/`). Catálogo work-first: la búsqueda sigue sin escribir, la obra se
representa ES→EN→otro con procedencia por campo, y las ediciones dejan de sincronizarse en masa.
Lo cerrado, con la migración o el fichero que lo sostiene:

- [x] **Representación ES→EN→otro con procedencia.** `books.repr_meta` (`20260882`) guarda por
  campo (`title`/`cover`/`synopsis`/`pages`) su idioma y su fuente. `hydrate_book` pasó de
  fill-only a **fill-or-upgrade por rango de idioma** (`20260883`) — un título español pisa a uno
  inglés, y solo eso.
- [x] **La curación se marca sola.** Trigger `trg_stamp_books_repr_manual` (`20260884`): estampa
  `source:'manual'` cuando cambia una columna de representación con sesión de usuario y fuera de
  `app.hydrating`. Ningún camino de curación puede olvidarse de marcar la procedencia, tampoco
  los que se añadan después. Y el alta manual **nace ya marcada** (`20260885`).
- [x] **Las RPC de hidratación de libros son solo de `service_role`** (`20260884`, precedente
  #725). Con fill-or-upgrade, el bypass de `app.hydrating` habría dejado a cualquier
  `authenticated` reescribir el catálogo COMPARTIDO declarando `"lang":"es"`. Verificado contra
  `has_function_privilege`, no contra el ledger.
- [x] **Muere el sync masivo de ediciones y con él la edición primaria como criterio.**
  `book_editions.is_primary` sigue en la tabla pero **ya no la lee nadie**; la precedencia de
  páginas queda en 2 niveles (edición del pase → `books.total_pages` orientativas). El selector
  consulta OpenLibrary **en vivo** y persiste **solo la tirada elegida**.
- [x] Identidad canónica ISBN-10/13 en candidatas y admisión de ediciones (#906).
  Reconciliación de las parejas históricas pendiente en #1242.
- [x] **Identidad inter-idioma (Wikidata/Inventaire) y fusión de obras.** Tercera pasada de
  búsqueda con colapso por QID, y `merge_book_into` (fusión cobarde, repunta las 18 referencias
  a libro) más el barrido de reconciliación.
- [x] **Google Books como enriquecedor**, no como fuente primaria: sinopsis en español y, en
  último recurso, alta por ISBN cuando OpenLibrary no lo conoce.
- [x] Hidratación por el volumen Google persistido de las fichas sin work key (#1290):
  siete regresiones contra build de producción local verifican curación, cooldown,
  rescate de shells vacías y refresco sin recarga. Entrega a main pendiente de los
  checks obligatorios de la PR; evidencia y límites en el informe de pruebas.
- [x] Acotar las altas nuevas de Google Books por cuenta sin penalizar reutilizaciones
  (#1237): local/dev/CI verificados y SQL aplicado en prod; entrega mediante
  PR #1291 con los checks obligatorios del commit de entrega antes del merge.
- [x] **Cobertura e2e de los tres flujos nuevos** (`e2e/obra-edicion-representacion.spec.ts`,
  2026-08-28): alta desde `/buscar` dejando procedencia en `repr_meta`, identificar la edición
  eligiendo una candidata en vivo, e importar un CSV con ISBN poblando `passes.edition_id`. Los
  tres validados por MUTACIÓN.

**Seguimiento de despliegue y limpieza:** #900 ya está satisfecha: el 2026-09-06 se verificó
contra `pg_proc` que `get_widget_snapshot` tiene la precedencia a dos peldaños tanto en dev
como en producción. Los pendientes de barrido y fase destructiva se revisan en **#912**
(barrido QID), **#877** (triggers de primaria) y **#866** (esquema de respaldo); esta
verificación no afirma su ejecución. El resto sigue rastreable por `area:catalogo`.

**Experiencias — esquema en producción (2026-10-03); entrega del código en PR #1323 (#1293)**
- [x] Captura manual de salidas y escapadas con momentos, acompañantes, presencia
  propia, favoritos, fotos consentidas y publicación única en feed/perfil.
- [x] Privacidad/RLS, entrega autorizada y moderación con evidencia privada.
- [x] Álbum social con portadas por actividad y acompañantes, captura breve,
  acciones contextuales por momento, galería y permisos independientes.
- [x] Comunidad con La plaza, Personas y Clubes. Agenda de actividades, propuestas privadas, coincidencias recientes y acceso a Entre nosotros.
- [x] Navegación de la app con Experiencias y Comunidad como destinos principales,
  herramientas en Biblioteca (`/coleccion/rincon`, `/notas`, `/estadisticas`),
  perfil desde el avatar y Partidas en el menú secundario Más.
- [x] [#1349](https://github.com/borjar20/Biblioshare/issues/1349) — Cabecera móvil compacta, tema en Más y panel de notificaciones acotado al viewport.
  Evidencia y alcance local: [build/start y QA focal (2026-10-04)](../testing/2026-10-04-header-notifications.md).
- [x] Acción «Nueva experiencia» compacta en móvil: 44 × 44 px, nombre accesible y etiqueta completa desde 640 px; ocho combinaciones de viewport/tema y apertura del formulario verificadas en Next dev (2026-10-03). Evidencia: `docs/testing/2026-10-03-experiencias-mobile-button.md`.
- [x] [#1353](https://github.com/borjar20/Biblioshare/issues/1353) — Acompañantes de detalle, hub y perfil relativos a quien mira; contexto narrativo del feed explícito. 111 unitarios, revisión independiente y 27 checks de build/start local PASS el 2026-10-04; CI del HEAD final exigida para entrega. Evidencia: [QA nativa](../testing/2026-10-04-experience-participants-native-1353.md).
- [x] Ocho migraciones aplicadas en producción el 2026-10-03; objetos, definiciones y permisos reales verificados a las 10:04 UTC (#1293).
  Integración y despliegue de Experiencias, álbum y navegación: PR #1323 y #1293.
- [x] Reseñas por momento (nota 1–10 y/o texto, solo con asistencia confirmada y experiencia
  vivida; media visible; publicación opcional en Actividad; «Lo vivimos», favorito con cinta,
  cuatro tipos de momento nuevos y orden «Mejor valoradas»): **aplicado en dev y en producción el 2026-10-04;
  desplegado con la PR #1376.** Contrato:
  [spec](../superpowers/specs/2026-10-04-experiencias-resenas-design.md).
  Evidencia: [reseñas por momento (2026-10-04)](../testing/2026-10-04-experiencias-resenas.md).
- [x] Lugares autocompletados (OSM/Photon) en momentos, con proxy autenticado y sugerencias
  firmadas: aplicado en dev el 2026-10-05; producción pendiente. Contrato:
  [spec](../superpowers/specs/2026-10-05-experiencias-lugares-design.md).
- [ ] Ampliaciones: catálogos externos, fusionar recuerdos y filtro entre hobbies (#1293).
  Contrato: `docs/superpowers/specs/2026-10-02-experiencias-design.md`.
  Evidencia: [funcional (2026-10-02)](../testing/2026-10-02-experiencias.md)
  y [UX de álbum (2026-10-03)](../testing/2026-10-03-experiencias-album.md);
  [navegación de la app (2026-10-03)](../testing/2026-10-03-navegacion-app.md)
  y [release (2026-10-03)](../testing/2026-10-03-experiencias-release.md).

**Notas en el margen — verificadas en dev; esquema en producción el 2026-10-05; código en la PR (#1380)**
- [x] [#1380](https://github.com/borjar20/Biblioshare/issues/1380) — Notas ancladas a un punto de la obra
  que se abren a quien te sigue al llegar a él (libros por proporción con margen hacia atrás, series
  por episodio, películas al terminar), con audiencia seguidores o dedicada, notas retroactivas,
  hilo privado por lector, aviso solo en dedicadas, denuncia desde el hilo y revisión en la ficha
  («Mi registro») y en el Cuaderno. Esquema aplicado y verificado en dev el 2026-10-05 (objetos reales y
  `supabase/tests/margin_notes.sql` PASS con rollback). **Seis migraciones sin aplicar en producción** y
  PR sin abrir: hace falta el OK del propietario. Contrato:
  [spec](../superpowers/specs/2026-10-04-notas-en-el-margen-design.md); esquema: `data-model.md` §8quater.
- [ ] Seguimientos abiertos, fuera de alcance de #1380:
  [#1381](https://github.com/borjar20/Biblioshare/issues/1381) (minuto en películas),
  [#1382](https://github.com/borjar20/Biblioshare/issues/1382) (aviso agrupado de retroactivas),
  [#1383](https://github.com/borjar20/Biblioshare/issues/1383) (notas en un club),
  [#1384](https://github.com/borjar20/Biblioshare/issues/1384) (panel de moderación: acciones de admin sobre
  la nota denunciada) y [#1387](https://github.com/borjar20/Biblioshare/issues/1387) (categoría push propia;
  hoy `social`).

## Features que no existen (P2-P3, por dominio)

**Biblioteca y ejemplar**
- Etiquetas privadas del usuario (§7.5).
- Modo «en pausa» como estado explícito (§7.16 = issue #426; decisión 8-A).
- Método de adquisición / detalles del ejemplar (`copy_details`, §7.29).
- Modo sin spoilers GLOBAL (§7.30) — la infraestructura parcial existe
  (spoiler-flag en notas/posts/comentarios y, desde 2026-09-25, en reseñas de pase y de
  episodio; gate por progreso en clubes); falta el modo.
- OCR de citas (§7.27).

**Estadísticas y retos**
- Diario emocional / contexto del pase (§7.18; solapa con #427/#428).
- Retos personalizables (§7.23; #310 aporta el vocabulario de género).
- [x] «Tu año en Biblioshare» (§7.24), ampliado a semana y mes: integrado en [PR #1436](https://github.com/borjar20/Biblioshare/pull/1436), activo en producción el 2026-10-07; [spec](../superpowers/specs/2026-10-06-wrap-ups-design.md) y [recibo](../testing/2026-10-06-wrap-ups.md#activación-productiva--2026-10-07). Despacho dev pendiente [#1439](https://github.com/borjar20/Biblioshare/issues/1439).
- [x] Crónicas mensuales: revisión visual de Terminado, En marcha, Ritmo y En compañía (payload v2, rejilla con scroll, calendario y mapas de calor, compañeros resueltos al pintar): [spec](../superpowers/specs/2026-10-13-wrap-up-mensual-revision-visual-design.md). Pendiente de aplicar la migración v2 en producción antes de desplegar.
- [x] Crónicas: reparto de tiempo con etiquetas y avances semanales en series, también en el resumen final. Hitos históricos de temporada y ponerse al día pendientes [#1444](https://github.com/borjar20/Biblioshare/issues/1444).
- [x] Comparar bibliotecas (§7.25), «Entre nosotros»: grupos privados de 2–10 participantes
  en `/comunidad/entre-nosotros`, `src/lib/comparisons/`, `src/components/comparisons/`
  y tablas `comparison_groups`/`comparison_group_members`; primera entrega integrada
  en [PR #1474](https://github.com/borjar20/Biblioshare/pull/1474) y activa en producción
  desde el 2026-10-10. Atlas integrado en
  [PR #1529](https://github.com/borjar20/Biblioshare/pull/1529) el 2026-10-14: lienzo oscuro con Quién,
  Opinión, Tiempo, Islas y alternativa accesible «Ver como lista». Quién reagrupa según
  las caras activas y muestra cifra e hilos también en cruces de una o dos obras;
  las otras tres lentes comparan obras de todas las caras seleccionadas. Opinión
  exige todas sus notas y Tiempo informa de las fechas ausentes. Islas muestra
  medias con escala y tamaño de muestra, resalta copias y conexiones, y explica
  «Otros» por límite de diez categorías, identidad de autor/director ausente o series.
  La leyenda inferior es plegable en móvil y permanece visible en escritorio;
  [evidencia de leyenda](../testing/2026-10-14-entre-nosotros-atlas-leyenda.md).
  Dominio y pintura en `src/lib/comparisons/atlas/` y `src/components/comparisons/atlas/`.
  [Especificación del atlas](../superpowers/specs/2026-10-13-entre-nosotros-atlas-design.md),
  [evidencia de movimiento y medias](../testing/2026-10-14-entre-nosotros-atlas-vivo.md)
  y [evidencia de selección completa](../testing/2026-10-14-entre-nosotros-atlas-seleccion-completa.md):
  387 unitarios, TypeScript, lint, build y siete casos de navegador PASS.
  Verificación del despliegue del atlas en producción pendiente; seguimiento en #1520–#1527.
  Mejora local en `codex/entre-nosotros-items-grandes`: puntos y portadas un 40 %
  mayores y portadas visibles antes en Opinión/Tiempo, en `src/components/comparisons/atlas/`.
  [Evidencia de legibilidad](../testing/2026-10-14-entre-nosotros-atlas-items-grandes.md):
  409 unitarios, TypeScript, lint, build, cuatro E2E de escritorio/móvil y repetición a 360 px PASS;
  integración y verificación del despliegue de esta mejora pendientes.
- [x] Entre nosotros — notas personales en las mini-fichas de Quién, Tiempo e Islas:
  `WorkCard` en `src/components/comparisons/atlas/atlas-view.tsx` y columnas en
  `atlas.module.css` muestran `{nota}/10` o «sin nota» junto a cada dueño activo,
  con nombres largos ajustados y año/«sin fecha» conservados en Tiempo.
  Hover de escritorio y hoja táctil comparten la ficha; Opinión conserva su escala.
  Implementado y verificado localmente en [PR #1530](https://github.com/borjar20/Biblioshare/pull/1530):
  [evidencia de notas](../testing/2026-10-14-entre-nosotros-atlas-notas-hover.md), 62 unitarios
  de fichas, TypeScript, lint, build y dos E2E de escritorio/móvil a 1280/360 px PASS.
  Integración y verificación del despliegue en producción pendientes.
- [x] [#1531](https://github.com/borjar20/Biblioshare/issues/1531) — Entre nosotros: helpers de `e2e/entre-nosotros-atlas.spec.ts`
  sincronizados con el grupo, los datos y el final de la animación del mapa.
  [Evidencia local](../testing/2026-10-14-entre-nosotros-atlas-espera-1531.md): retorno, cámara y selección, 3/3 PASS.
  Resultado remoto e integración: [PR #1530](https://github.com/borjar20/Biblioshare/pull/1530).
- [x] [#1533](https://github.com/borjar20/Biblioshare/issues/1533) — fixture de portadas tempranas
  en `e2e/entre-nosotros-atlas.spec.ts` con obra aislada y encuadrada de forma determinista.
  [Evidencia local](../testing/2026-10-14-entre-nosotros-ci-1533-1534.md): móvil 3/3 y escritorio 1/1 PASS;
  resultado remoto e integración en [PR #1530](https://github.com/borjar20/Biblioshare/pull/1530).
- [x] [#1534](https://github.com/borjar20/Biblioshare/issues/1534) — `ChromeGate` y `ChromeBoundary`
  en `src/components/nav/` conservan el HTML del chrome al hidratar tras cambiar de ruta.
  [Evidencia local](../testing/2026-10-14-entre-nosotros-ci-1533-1534.md): 39 pruebas focales
  (10 de SSR/hidratación), TypeScript, lint y tres recorridos perfil → Comparar con historial
  contra build/start nuevo PASS; resultado remoto e integración en [PR #1530](https://github.com/borjar20/Biblioshare/pull/1530).
- [ ] Pendientes y «Lo que esperamos juntos»: alcance futuro separado de Entre nosotros, registrado en [#1462](https://github.com/borjar20/Biblioshare/issues/1462).

**Social y clubes**
- Listas colaborativas (§7.26; hoy solo existe `list_challenge` de club).
- [x] Visionados conjuntos fuera de los clubes: etiquetar a seguidos mutuos al terminar o desde
  el diario, y una tarjeta de feed que agrupa la nota y la reseña de cada uno
  ([#1220](https://github.com/borjar20/Biblioshare/issues/1220)). En `main` (PR #1221, 2026-09-26),
  migraciones en dev y prod. Spec `docs/superpowers/specs/2026-09-26-visionados-conjuntos-design.md`.
  Sin probar aún en navegador ni con e2e: [#1223](https://github.com/borjar20/Biblioshare/issues/1223).

**Descubrimiento**
- Seguir editoriales (§7.6), tabla de adaptaciones/relaciones entre obras
  (§7.21; decisión 8-B), recomendador (§7.19).

**Notificaciones**
- Recordatorios personales (pausas largas, estrenos) (§7.17). La dependencia
  que citaba («falta push + pg_cron») YA existe y entrega en prod — es solo
  construir el dominio personal encima.

**Nativo**
- Capacitor iOS (no existe `ios/`; épica #497).
- Android: verificaciones en dispositivo real y release pendientes (#485, #541).

**Infra futura**
- Offline-first con escritura; IGDB/videojuegos como cuarto tipo.

**Partidas (play)**
- [x] BiblioPlay fase 1 (dominio `play`): motor de eventos, store local-first y UI de Magic — partida de 2 a 6 jugadores jugable sin cuenta y sin red. EPIC #931, spec `docs/superpowers/specs/2026-08-29-play-fases-0-2-design.md` (fases 0–2) y plan `docs/superpowers/plans/2026-08-30-play-ui-fase-1.md` (UI). Lo vigente del contrato está en `decisiones.md` 2026-08-29 (6)–(8) y 2026-08-30.
- [x] BiblioPlay fase 3 (persistencia IndexedDB): store asíncrono con CAS, espejo entre pestañas por BroadcastChannel, migración desde el puente `localStorage` y «Guardar partida». EPIC #931, spec `docs/superpowers/specs/2026-08-30-play-fase-3-persistencia-design.md`.
- [x] BiblioPlay — reemplazo de partida sin descarte previo (#964): `PlayStore.start(event, { replaceActive: true })` valida antes de sustituir; los cinco consumidores navegan sólo tras aceptar y Magic recuerda la mesa después. Verificación local: `docs/testing/2026-10-02-atomic-game-start-964.md`.
- [x] BiblioPlay fase 4 (puntuación por rondas): segunda herramienta de Play — dominio (`src/lib/play/score/`), registro de dominio y de UI, hub con presets (Libre / A N rondas / A X puntos, prefill puro), configuración y tablero-tabla con límite informativo no bloqueante. EPIC #931, spec `docs/superpowers/specs/2026-08-30-play-fase-4-puntuacion-design.md`, plan `docs/superpowers/plans/2026-08-30-play-fase-4-puntuacion.md`. Gate del core verificado en `decisiones.md` 2026-08-30 (12): el único cambio fuera de `score/` y sus registros fue la unión `ToolId`.
- [x] BiblioPlay fase 5 (guardar en Supabase + historial local-first): tabla `play_games` (owner_id, summary/events jsonb, RLS), sincronizador de fondo push/pull (cola offline, «pendiente de subir»), historial «Guardadas» en `/partidas` como espejo local completo (lee solo IndexedDB) y adopción explícita de partidas anónimas al iniciar sesión. EPIC #931, spec `docs/superpowers/specs/2026-08-30-play-fase-5-sync-design.md`, plan `docs/superpowers/plans/2026-08-30-play-fase-5-sync.md`. Decisión de arquitectura en `decisiones.md` 2026-08-31.
- [x] BiblioPlay fase 6 (jugadores habituales): tabla `play_players` (owner_id, RLS) + espejo IndexedDB local-first sobre el mismo `planSync`/ejecutor genérico de fase 5; crear un habitual desde el setup («Recordar como habitual»), elegirlo por chips bajo el asiento, gestionar (renombrar/borrar) desde la tarjeta «Tus jugadores» del hub. Solo con sesión — anon monta mesa con invitados, sin espejo anon ni adopción. Vinculación habitual→usuario Biblioshare (`linked_user_id`) queda fuera a propósito: columna creada, sin lectura ni UI. EPIC #931, spec `docs/superpowers/specs/2026-08-31-play-fase-6-habituales-design.md`, plan `docs/superpowers/plans/2026-08-31-play-fase-6-habituales.md`. Decisión de cierre en `decisiones.md` 2026-08-31 (Play fase 6).
- [x] BiblioPlay — etiqueta de juego en puntuación: `ScoreSetup.gameName?` opcional que viaja en el LOG (setup + evento `game_labeled`, aceptado también con la partida terminada) hasta summary, tablero, resumen (editable inline) e historial «Guardadas» (fila y detalle); chips de juegos anteriores en el setup derivados del historial local (`gameNameSuggestions`), sin entidad «juego» ni sync nuevos. Cero migraciones. EPIC #931, spec `docs/superpowers/specs/2026-08-31-play-score-etiqueta-juego-design.md`, plan `docs/superpowers/plans/2026-08-31-play-score-etiqueta-juego.md`. Decisión de cierre en `decisiones.md` 2026-08-31 (Play: etiqueta de juego en puntuación).
- [x] BiblioPlay — Aleatorio (randomizer/bolsa virtual): dados d4–d20 y NdX libre, moneda, primer jugador, orden aleatorio, equipos y bolsa con extracción sin reemplazo. Acompañante FUERA del registro de herramientas (no ocupa el slot `active`, convive con cualquier partida): eventos con el resultado en el payload, store IDB propio `companion` (DB v4, CAS) con compactación, sin Supabase ni historial. EPIC #931, spec `docs/superpowers/specs/2026-08-31-play-randomizer-design.md`, plan `docs/superpowers/plans/2026-08-31-play-randomizer.md`. Decisión de cierre en `decisiones.md` 2026-08-31 (Randomizer como acompañante).
- [x] BiblioPlay — Reloj de partida: segundo acompañante (fuera del registro, convive con cualquier partida) en `/partidas/reloj` — reloj de ajedrez 2–6 jugadores con incremento Fischer y cuenta atrás compartida. Event-sourcing con timestamps: el reducer LIQUIDA el tiempo entre eventos y el tick es solo UI (crash-safe: recargar no pierde tiempo). El hook del Aleatorio se generalizó a `useCompanionStore` en core (clave del reloj `{identity}:clock`, la del Aleatorio intacta). Sin sonido; bandera + vibración al caer y sigue en negativo. Wake Lock fuera (issue #994). EPIC #931, spec `docs/superpowers/specs/2026-09-01-play-clock-design.md`, plan `docs/superpowers/plans/2026-09-01-play-clock.md`. Decisión en `decisiones.md` 2026-09-01. Esfera, fichas y presets conservados; `chess-setup.tsx` admite segundos exactos de 10 a 7200 con hasta tres decimales y pasos de ±60 s que conservan la fracción (#995). Verificación local: `docs/testing/2026-10-02-clock-setup-995.md`.
- [x] BiblioPlay — Gestor de recursos: tercer acompañante (fuera del registro) en `/partidas/recursos` — contadores definidos por el usuario (nombre + emoji + inicial), por jugador (0–6) y/o compartidos (banco), sobre `useCompanionStore` (clave `{identity}:resources`). Reconciliación de values al cambiar jugadores/defs (quien permanece conserva), `adjusted` con CLAMP −9999..9999 (nunca rechazo mudo por rango), gesto mantener-pulsado que acumula local y emite UN evento (un gesto = un deshacer, `HoldRepeatButton` con el hardening táctil de damage-overlay). Sin historial visible. EPIC #931, spec `docs/superpowers/specs/2026-09-01-play-resources-design.md`, plan `docs/superpowers/plans/2026-09-01-play-resources.md`. Decisión en `decisiones.md` 2026-09-01. Pasada visual (ficha viva con emoji picker, fichas de asiento, stepper; muere el formulario): spec `docs/superpowers/specs/2026-09-01-play-resources-visual-design.md`, plan `docs/superpowers/plans/2026-09-01-play-resources-visual.md`. Publica tras el ACK local; deltas y deshacer conservan la cola, configuración bloqueada mientras guarda y aviso si continúa en memoria (#1328). El panel reinicia el gesto al cambiar de nombre (#1007).
- [x] BiblioPlay — Tracker de turnos: cuarto acompañante (fuera del registro) en `/partidas/turnos` — orden de turno 2–8 jugadores, rondas que suben al ENVOLVER (regla posicional, simétrica en ambas direcciones), fases opcionales 0–6, dirección invertible, saltar, eliminar/restaurar conservando asiento. Diseñado visual-first DESDE la spec (regla en memoria tras tres correcciones): anillo de fichas con el centro como botón de avance, fases como píldoras preset que se encienden en orden de toque, cero inputs a la vista. Sobre `useCompanionStore` (clave `{identity}:turns`), deshacer expuesto. EPIC #931, spec `docs/superpowers/specs/2026-09-01-play-turns-design.md`, plan `docs/superpowers/plans/2026-09-01-play-turns.md`. Decisión en `decisiones.md` 2026-09-01.
- [x] BiblioPlay — pasada visual-first tras la critique (25/40): hoja de ronda con chips y steppers, config de MTG con fichas y panel, presets de Recursos con glifos SVG propios y `resource_updated`, límite Libre/Rondas/Puntos con `TargetStepper` y juego tras «+», bolsa sin inputs, ficha unificada «tocar abre panel» (`SeatRow`). EPIC #931, spec `docs/superpowers/specs/2026-09-01-play-visual-first-design.md`, plan `docs/superpowers/plans/2026-09-01-play-visual-first.md`. Actas en `decisiones.md` 2026-09-01.
- [x] BiblioPlay — selector y ficha comunes (#995, #999): `SeatPicker` explica duplicados y mesa llena con estado accesible y botón Añadir visible; `SeatRow`/`SeatToken` ya compartidos. El texto pequeño de los seis asientos supera 4,5:1 en claro y oscuro, ajustando sólo el asiento 5 claro. Evidencia: `docs/testing/2026-10-02-clock-setup-995.md` y `docs/testing/2026-10-02-seat-text-contrast-999.md`.
- [x] BiblioPlay — cobertura de fichas y asientos (#1006, #1008): panel y retirada persistida en Recursos; alta/baja, mínimo, Duelo e inicio con ids únicos en MTG. Ocho E2E de build/start a 390/1280 px. Evidencia: `docs/testing/2026-10-04-play-seat-interactions-1006-1008.md`.
- [ ] BiblioPlay fases 7+: estadísticas derivadas del log por `playerId`, vinculación habitual→usuario Biblioshare, sync en tiempo real multi-dispositivo de la partida activa.

**Mascota**
- [x] Mascota RPG fase 1 (núcleo): tabla `pet_state` (dev y prod), eclosión (nombre + clase), ficha derivada de la actividad real —nunca un libro mayor de XP—, compañera flotante en el shell (ausente en `/partida/activa`) y ocultable desde ajustes. Spec `docs/superpowers/specs/2026-09-02-mascota-rpg-design.md`, e2e `e2e/mascota.spec.ts`. Calibración y decisión de cierre en `decisiones.md` 2026-09-02. En `main` (PR #1027).
- [x] Mascota fase 2: misiones diarias generadas + logros permanentes (#1013, cerrada 2026-09-04) — en `main` (PR #1027 + tanda de deuda #1046); logros por familias con escalera abierta e insignias (spec 2026-09-02-mascota-logros-niveles).
- [x] Mascota fase 3: avisos push por humor y racha (#1014, cerrada 2026-09-04) — spec `docs/superpowers/specs/2026-09-02-mascota-avisos-push-design.md`, en `main` (PR #1054). Un push al día como mucho a las 20:00 de Madrid (racha en peligro ≥ 3 días, o humor en la transición a los 2 y a los 4 días); categoría propia «Mascota» en preferencias, compañera oculta = silencio, sin fila en la campana. Claim en SQL (`claim_pet_nudges`), envío en Node (`/api/cron/pet-nudges`). Migración `20260906_pet_nudges.sql` aplicada en dev y prod (2026-09-03); primer barrido real en prod el 2026-09-03 a las 20:00 (una fila `mood_sleepy`). Lo que sigue abierto es medir entregas y no intentos (#1052).
- [x] Mascota: arte a 64 px «héroe» (PR #1075, spec `2026-09-03-mascota-64px-heroe-design.md`) y su deuda de salida (rama `fix/mascota-deuda-64px`, 2026-09-04): sheets a paleta sin pérdida (#1072), `?v=<hash>` en la URL del sheet en vez de bump manual de `CACHE_NAME` (#1058), zona táctil de la compañera = caja del personaje (#1074), maga adulta regenerada a 80×80 sin recorte (#1070).
- [x] Mascota RPG R1 — gate local reproducible (#1092, 2026-10-02): bootstrap canónico desde vacío y cuatro casos de integración de combate PASS. Evidencia y límites en `docs/testing/pet-battle.md`; no exige una adaptación manual ni datos productivos.
- [x] Mascota RPG R2 — implementación técnica del combate mínimo universal (2026-09-06): entrenamiento en `/mascota`, kit genérico para las seis clases, simulación local y validación en servidor, pausa, velocidad y replay (`src/lib/pet/training/`, `src/components/pet/training/`). Verificado con unitarios, TypeScript, build de producción y Playwright con dos cuentas. Sin recompensa ni consumo. Contratos R1 en `src/lib/pet/battle/` y `pet_battles`; sin migración nueva.
- [x] Mascota RPG R2 — legibilidad de la habilidad tras la prueba del usuario (#1082, 2026-09-06): activación manual, efecto y recarga explícitos, avisos de carga/guardia con duración y resultado de la última habilidad fuera del log. Los avisos, el contador y las etiquetas reservan espacio para mantener fijo el botón al cambiar de estado. Integrado en #1100.
- [x] Mascota RPG R2 — aceptado por el usuario para avanzar el 2026-09-06 tras probar los ajustes de #1100 (#1082). No se afirma un número de partidas no comunicado. Los hitos R no renumeran las fases 1–3 ya implementadas.
- [x] Mascota RPG R3: ulti con minijuego A, segundo enemigo y 84 animaciones de combate (PR #1107); aceptación jugable registrada el 2026-09-07 (#1106, hoja de ruta Parte II). Sin atribuir una nueva muestra de partidas.
- [x] Mascota RPG R4a: aventuras derivadas del día con actividad (ventana de siete días), cadena de tres tramos con la vida arrastrada, reintento y reanudación, botín guardado «pendiente de activar», motor r4.1 (cierra #1086, #1087 y #1093). Implementada 2026-09-07 (rama `claude/mascota-features-r4-ef8885`, PR #1127); calibración: cadena de 3 tramos (política de referencia `interrupt_ulti`, banda 50–75 % / techo `never` 3 %, #1117). Verificada en dev (migración, matriz SQL, unitarios, e2e); Aceptación jugable de R3 confirmada por el usuario el 2026-09-07 (#1106); migración `20260908_pet_adventures.sql` aplicada y verificada en prod antes del merge de #1127. Spec `docs/superpowers/specs/2026-09-06-mascota-r4a-aventuras-design.md`.
- [ ] Mascota RPG UI (#1165): diseño de bosque aprobado e implementación local verificada el 2026-09-09; **publicada el 2026-09-09** (PR #1146 a `main`, despliegue de Vercel correcto), pendiente de aceptación de uso real. Campamento, Personaje, Diario, Madriguera y Combate —la Mochila entró en Personaje el 2026-09-09 (#1166) y `?view=bag` redirige—; regreso a Biblioshare y recuperación pausada. Evidencia: `docs/testing/2026-09-09-mascota-rpg-ui.md`.
- [ ] Mascota RPG R4b: seis efectos en r4.2, copias de potencia fija, dos ranuras, comparación, iconos y VFX (#1123). Implementado en rama; balance, migración dev/local, concurrencia y flujo de equipo verificados. Verificación técnica completada. **Publicado el 2026-09-09** (PR #1146 a `main`): migración aplicada en producción antes que el código —válido porque los comportamientos nuevos van guardados por `ruleset_version='r4.2'`, ver `decisiones.md`—. **La aceptación jugable sigue pendiente**: se publicó sin ella, a decisión del dueño; el recorrido para darla está escrito en `docs/testing/2026-09-10-r4b-aceptacion-jugable.md`. Lint global resuelto el 2026-09-30 (#856, #1172). Plan `docs/superpowers/plans/2026-09-08-mascota-r4b-botin.md`; evidencia `docs/testing/2026-09-08-r4b-balance.md`. Una recompensa por aventura vinculada a actividad, sin resorteos. Tinta/desencantado aplazados en #1134.
- [ ] Mascota RPG R5: bellotas y cuatro fondos del Campamento (parte de #1017).
      Integración actual verificada el 2026-10-01: 43 unitarios/componentes, SQL con rollback
      local/dev y 3 recorridos de tienda/concurrencia sobre build de producción local.
      Época 2026-10-02, primer día completo de Madrid posterior al lanzamiento previsto.
      Migración aplicada y objetos/permisos verificados en producción; entrega de código en PR #1266.
      Ritmo real de una semana, R4b (#1123) y catálogo/gacha futuro siguen abiertos.
      Evidencia: `docs/testing/2026-10-01-r5-entrega.md`.
- [x] Miniaturas completas del Campamento (#1176): proporción nativa sin recorte;
      regresión reproducida (5,99 px) y tres E2E de tienda/concurrencia PASS sobre build de producción local.
      Evidencia: `docs/testing/2026-10-01-miniaturas-campamento-1176.md`.
- [x] Contraste del texto del Campamento (#1177): diagnóstico inicial refutado;
      borde decorativo sin interacción y texto con contraste mínimo conservador de 8,01:1.
      Dos estados a 390/1440 px verificados en `docs/testing/2026-10-01-contraste-campamento-1177.md`.
- [ ] Mascota RPG R6–R10: identidad de clase por tandas, Maga + Guerrera primero (R6); primera campaña por género con los jefes de reto de #1015 (R7); especializaciones fuego/hielo (R8); Aspectos y Códice (R9); cosméticos y gacha (R10, cierra #1017).
- [x] Mascota S1: madriguera compartida (#1083) — implementación, matriz SQL local y E2E en dev verificados (2026-09-06); migración aplicada y objetos/permisos comprobados en dev y prod. Aceptada por José Ángel el 2026-09-07 tras la respuesta favorable de quienes la usan. Sección en `/mascota`, también antes de eclosionar: doce visibles contando la propia, hasta 60 vecinas y «Mostrar más» con límite explícito. Seguidos aceptados visibles por `can_view_profile`, siempre en idle, nombre, clase, etapa y dueño; sin humor ajeno ni ranking. Ampliación autorizada el 2026-09-07: nivel en lista y tarjeta (dev; migración aplicada también en producción el 2026-09-07, publicación web en PR #1128). RPC de columnas exactas sin tocar la política de `pet_state`. Vía S, independiente del combate. Contrato vigente: Parte II S1 de `docs/design/2026-09-06-mascota-rpg-evolucion-por-fases.md`; antecedente en la spec histórica de madriguera. S2 perfil/OG iniciado el 2026-09-07; S3 club implementado en desarrollo el 2026-09-07; aceptada visualmente por José Ángel el 2026-09-07; publicación pendiente (#1129).
- [x] Mascota S2: sprite, nombre, clase y etapa en cabecera de perfil; sprite, nombre y clase en OG anónimo. Implementación y 5 E2E verificados en dev el 2026-09-07; migración y ACL verificadas también en producción. Publicación web mediante PR #1128. Contrato: `docs/superpowers/specs/2026-09-07-mascota-social-s2-design.md`.
- [ ] Mascota S3: madriguera del club (#1129; tickets #1130–#1132) — implementación técnica y pruebas en desarrollo el 2026-09-07; aceptación visual de José Ángel el 2026-09-07; publicación pendiente. Spec `docs/superpowers/specs/2026-09-07-mascota-social-s3-design.md`. Miembros activos, privacidad de perfil, bloque compacto en feed, doce iniciales y hasta sesenta vecinas; sin ranking ni tiempo real.
- [ ] Mascota: fuera del roadmap activo — cooperativo de club, crafting profundo y PvP asíncrono (#1016 queda P3, posterior a R10: necesita población real y una defensa asíncrona definida frente a las intervenciones del atacante). Aplazado: nivel independiente de clase (Parte I §2.3 del documento).

## Deuda transversal priorizada por la auditoría 2026-08

El informe (`docs/audit/AUDIT-2026-08.md`, resumen ejecutivo final) ordena el
trabajo por impacto/riesgo/coste. Los ejes: hidratador polimórfico único
(F1-020+F1-016), fichas triplicadas (F1-021+F3-005), invariantes de `passes` sin
respaldo en BD (F1-011+F1-009), pasada de revalidación (F1-007/014/023/030),
sistema mínimo de UI (F3-006/012/014/015), targets táctiles (F4-015) y
contraste (F4-022).

## Cómo se usa este doc

- ¿Está hecho X? → `docs/PROYECTO.md`.
- ¿En qué estado está el bug/deuda Y? → issues (`gh issue list`).
- Al terminar una feature de esta lista: quitarla de aquí, añadirla a
  PROYECTO.md, y la narrativa a una spec. Lo que quede pendiente → issue.

## Importación completa de Letterboxd

- [x] ZIP con historial, reseñas, notas y watchlist: tickets #1137–#1145 publicados el 2026-09-08 en PR #1147; siete migraciones aplicadas en dev/prod y cron de producción verificado con importación privada sintética y limpieza ([#1136](https://github.com/borjar20/Biblioshare/issues/1136)). Contrato: `docs/superpowers/specs/2026-09-08-letterboxd-zip-design.md`. Evidencia: `docs/testing/2026-09-08-letterboxd-zip.md`.
- [ ] Recuperar importaciones parciales de Letterboxd y resolver incidencias con comparación y acciones conjuntas: [#1150](https://github.com/borjar20/Biblioshare/issues/1150), implementación #1151–#1159 en PR #1160, validación sintética local y migración dev/prod realizadas; merge, publicación y reparación de cuenta pendientes.

## Experiencias · editor y álbum

- [x] Editor con vista previa, fotos múltiples, acompañantes, diario privado, momentos por categoría y entradas personalizables. Álbum con cronología, entradas, ubicaciones relativas, sellos y visor de fotos. Implementado en desarrollo el 2026-12-15.
