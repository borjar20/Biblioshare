# Experiencias — detalle visual: portada, relato y movimiento

> **[Histórico · congelado 2026-11-30 · implementado en #1635]**
> El propietario aprobó el diseño por secciones en conversación, con maquetas en el
> companion visual. El presente lo describe el código; este documento fija el alcance.

Base: [diseño de Experiencias v1](2026-10-02-experiencias-design.md) y
[reseñas por momento](2026-10-04-experiencias-resenas-design.md). Va en la misma PR que
la publicación con fotos (#1635): ahora que las fotos del creador se ven, el detalle
debe enseñarlas.

## 1. Objetivo y alcance

Que el detalle de un recuerdo (`/experiencia/[id]`) entre por las fotos, se lea como una
historia y responda al tacto. Por orden de prioridad: **fotos → historia → movimiento**.

Dentro: el detalle de `/experiencia/[id]` en móvil y escritorio.
Fuera (después, reutilizando las piezas de aquí): la tarjeta del hub y del feed, el hub
`/experiencias` y la pestaña «Experiencias» del perfil. No se toca esquema, RLS ni
consultas: todo sale de `ExperienceDetail` tal como llega hoy.

## 2. Estructura de la página

De arriba abajo, en la columna principal. El lateral de escritorio (acompañantes,
«Compartir el recuerdo» y denunciar) no cambia.

### 2.1 Cabecera: portada a sangre

- Ocupa el ancho de la columna principal. En móvil, alto `min(60svh, 125vw)`; en
  escritorio, proporción 16:9.
- Con `coverPhotoId`, la foto; sin él, `ExperienceArtwork` del tipo del primer momento,
  como ahora.
- Sobre un degradado inferior, de arriba abajo: estado y fecha, el título (h1, serif),
  el lugar (solo recuerdos de un momento) y la nota media (`ExperienceRating`).
- Esquina superior: la etiqueta de tipo («Concierto», «Viaje»). Si hay fotos visibles,
  el contador «1 / N», que abre el visor en la portada. Tocar la portada también lo abre.
- «Volver» y el menú de acciones siguen sobre la portada, en botones con fondo
  translúcido y área táctil de 44 px.
- El texto sobre la foto debe cumplir 4,5:1: el degradado llega a `--background` opaco
  en la zona del texto, sin depender del color de la foto.

Debajo de la portada, fuera de ella: los acompañantes (`ExperiencePeople` + «con …» o
«Recuerdo personal») y `ExperienceLivedAction` cuando aplique.

### 2.2 Tira de miniaturas

- Solo si hay al menos 2 fotos visibles (`e.photos`, en su orden).
- Hasta 4 miniaturas cuadradas; si hay más, la cuarta lleva «+N» encima.
- Cada miniatura abre el visor en esa foto.

### 2.3 Relato

- **Recuerdo de un momento** (`shape="single"`): sin línea de tiempo. El bloque del
  momento va directamente debajo.
- **Viaje** (`shape="trip"`): una línea vertical con un nodo por momento, en su orden.
- Bloque de cada momento:
  - Cabecera: fecha y lugar del momento a la izquierda; a la derecha, la marca de
    asistencia de quien mira, si participa: «✓ Fui» (`attended`), «No fui» (`skipped`) o
    «¿Fuiste?» (`planned`). Al tocarla
    se abre «Tu participación» con ese momento enfocado. Quien no participa no ve marca.
  - Título del momento (h3, serif) y su tipo, si el viaje mezcla tipos.
  - Fotos del momento (`photo.momentId === m.id`): una sola foto a ancho completo; dos
    o más, en un mosaico de 2 columnas (la primera grande) con «+N» si pasan de 3. Cada
    foto abre el visor en ella.
  - La nota media del momento (`e.momentRatings[m.id]`) en dots.
  - **Reseña destacada:** la del que mira si tiene texto; si no, la más reciente con
    texto entre las que puede leer (`e.reviews`). Se muestra la nota en dots y un
    extracto de 3 líneas. Sin reseñas con texto, no se muestra nada.
  - «Ver reseñas (N)»: un desplegable con el `MomentReviews` actual (lista completa, y
    escribir o editar la propia). Si N=0 y quien mira puede reseñar, el enlace dice
    «Reseñar» y abre el mismo desplegable.
- El favorito («Mi momento») deja de estar en el bloque: se marca en «Tu participación».
  En el relato, un momento marcado como favorito por quien mira lleva la cinta junto al
  título, solo como indicador.

### 2.4 Tu participación

- Botón al final del relato, solo con `canContribute`:
  «Tu participación · {n} de {total} momentos», donde n cuenta los momentos con «Fui».
  En un recuerdo de un momento: «Tu participación».
- Abre una `SheetShell` con un bloque por momento: título, `MomentAttendance` y
  `MomentFavorite`, que son los componentes actuales y conservan sus reglas.
- Si se abre desde la marca de un momento, la hoja se desplaza hasta ese momento y le
  da el foco.

### 2.5 Galería completa

`ExperienceGallery` se queda al final, con la subida y el recuento. Cambia una cosa:
tocar una foto abre el visor en esa foto. La hoja de gestión de la foto (visibilidad,
portada, borrar, denunciar) se abre desde el botón «Opciones» del visor, solo para fotos
con `canManage` o `isAuthor`, que es la condición de hoy.

## 3. Movimiento

Sin librerías: CSS, scroll nativo y Pointer Events. Todo lo decorativo queda bajo
`motion-safe:` o `@media (prefers-reduced-motion: no-preference)`.

### 3.1 Visor de fotos

- `<dialog>` modal a pantalla completa (fondo `--scrim` casi opaco), con `aria-label`
  «Fotos de {título}».
- Pista horizontal con `scroll-snap-type: x mandatory`: una foto por pantalla, con
  `object-fit: contain`. Se abre en la foto pedida.
- Barra superior: contador «3 / 9» (`aria-live="polite"`), «Opciones» cuando aplique y
  cerrar. Pie: momento de la foto y, si se puede mostrar, autoría («Foto de …», mismo
  criterio que la galería).
- Navegación: deslizar; en escritorio, botones laterales y las flechas ←/→. Esc cierra.
- Arrastrar hacia abajo: la foto sigue al dedo, el fondo se aclara, y al soltar más
  allá de un tercio de la altura se cierra; si no, vuelve a su sitio con una transición.
- Carga perezosa: solo la foto actual y sus vecinas llevan `src`; el resto lo recibe al
  acercarse.
- Al cerrar, el foco vuelve al elemento que lo abrió (portada, miniatura o foto).
- Con movimiento reducido: sin transición al cerrar ni `scroll-behavior: smooth`.

### 3.2 Portada que se recoge

- Con `animation-timeline: view()` sobre la portada, al salir de pantalla la imagen
  escala a 1,08 y el velo oscurece. Si el navegador no soporta animaciones ligadas al
  scroll, la portada se queda quieta y no hay código de sustitución.
- Franja del título: un `IntersectionObserver` sobre la portada muestra, cuando sale,
  una franja fija bajo la barra superior (`top: var(--topbar-h)`) con el título del
  recuerdo. Al tocarla, sube al principio. No es adorno: aparece también con movimiento
  reducido (sin fundido).

### 3.3 Respuesta al marcar

- «Fui»: al pasar a `attended`, la opción marcada da un pulso (escala 1 → 1,06 → 1,
  220 ms).
- «Mi momento»: la cinta se rellena con una escala breve (≤ 250 ms).
- Solo con movimiento permitido. Ninguna animación supera 300 ms.

## 4. Componentes

En `src/components/experiences/`, partiendo `experience-detail.tsx`:

| Pieza | Qué hace | Depende de |
|---|---|---|
| `experience-hero.tsx` | Portada a sangre, metadatos, contador, franja del título | `ExperienceArtwork`, `ExperienceRating`, visor |
| `experience-photo-strip.tsx` | Tira de miniaturas con «+N» | visor |
| `experience-story.tsx` | Relato de un momento o línea de tiempo | `experience-story-moment` |
| `experience-story-moment.tsx` | Bloque de un momento: marca, fotos, reseña destacada, desplegable | `MomentReviews`, visor |
| `experience-participation.tsx` | Botón y hoja «Tu participación» | `MomentAttendance`, `MomentFavorite` |
| `experience-photo-viewer.tsx` | Visor a pantalla completa y su contexto de apertura | — |
| `featured-review.ts` | Función pura que elige la reseña destacada | tipos |

El visor se abre mediante un contexto (`PhotoViewerProvider` + `useOpenPhotoViewer(photoId,
returnFocus)`) para que la portada, la tira, los momentos y la galería lo compartan sin
pasarse props. `ExperienceDetail` queda como composición de estas piezas.

## 5. Accesibilidad

- La portada es un botón con nombre («Ver fotos de {título}») solo si hay fotos; si no,
  una imagen decorativa.
- La marca de asistencia es un botón con nombre completo («Tu asistencia a {momento}:
  Fui»).
- El visor atrapa el foco (`showModal`), anuncia el contador y cada foto lleva
  `alt` «Foto de {momento o título}».
- Contraste del texto sobre la portada ≥ 4,5:1 en ambos temas (degradado opaco).
- Nada depende solo del gesto: cada acción del visor tiene botón o tecla.

## 6. Copy nuevo (es)

- `story.participation`: «Tu participación»; `story.participationCount`: «Tu participación
  · {count} de {total} momentos».
- `story.attended` «Fui», `story.missed` «No fui», `story.unknown` «¿Fuiste?»,
  `story.attendanceLabel` «Tu asistencia a {name}: {state}».
- `story.reviews` «Ver reseñas ({count})», `story.writeReview` «Reseñar».
- `viewer.title` «Fotos de {name}», `viewer.counter` «{index} / {total}»,
  `viewer.previous` «Foto anterior», `viewer.next` «Foto siguiente», `viewer.close`
  «Cerrar», `viewer.options` «Opciones».
- `hero.openPhotos` «Ver fotos de {name}», `hero.backToTop` «Volver al principio de
  {name}».

## 7. Pruebas

- **Componentes (Vitest + Testing Library):**
  - `featured-review`: la propia con texto gana; si no, la más reciente con texto; solo
    nota no cuenta.
  - Relato: un momento no pinta línea; un viaje pinta un nodo por momento, en orden.
  - Marca de asistencia: «✓ Fui», «No fui», «¿Fuiste?» y ninguna para quien no participa;
    tocarla abre la hoja con ese momento.
  - Participación: el recuento «1 de 3», un bloque por momento con sus dos controles, y
    oculta sin `canContribute`.
  - Visor: abre en la foto tocada, ←/→ cambian y anuncian el contador, Esc cierra y el
    foco vuelve al origen, «Opciones» solo con `canManage`/`isAuthor`.
  - Se ajustan los tests actuales del detalle y de la galería (abrir foto → visor).
- **e2e contra build de producción** (`next build --webpack` + `next start`; en
  `next dev` la página no responde, #1634): viaje sintético de 3 momentos con fotos.
  Recorre en móvil (390×844) y escritorio (1280×900): abrir el visor desde la tira,
  pasar con el teclado y cerrar con Esc, marcar «Fui» desde «Tu participación» y ver
  la marca en el relato, y comprobar la franja del título al bajar. Sin scroll
  horizontal. Adjunta capturas.
- Se vuelven a pasar los e2e de experiencias existentes.

## 8. Riesgos

- **Animaciones ligadas al scroll:** sin soporte en algún navegador, la portada queda
  quieta; es aceptable.
- **Arrastre en el visor:** no debe pelear con el scroll horizontal. El arrastre vertical
  solo empieza si el gesto es más vertical que horizontal en los primeros 10 px.
- **Rendimiento:** con 40 fotos (el máximo), la carga perezosa evita pedirlas todas al
  abrir el visor.

## Ajustes durante la implementación

Decididos al planificar:

- El editor conserva sus controles en el relato: «Añadir momento» junto al título de la
  sección y el menú de cada momento junto a su título (se pliegan bajo el título en pantallas
  estrechas).
- «Reseñar» sigue visible en el momento cuando quien mira puede escribir la suya; la lista
  completa va en «Ver reseñas (N)» y solo se monta al desplegarla.
- La nota media del momento usa `ExperienceRating`, no dots sueltos.
- La reseña destacada enseña el nombre de su autor («Tú» si es la propia).
- La tira excluye la portada y se muestra con al menos una foto más; con más de 4, la cuarta
  miniatura lleva «+N».
- El contador de la portada dice «N fotos», no «1 / N»; el «3 / 9» vive en el visor.

Decididos al implementar:

- La identidad se fusionó en la hoja «Tu participación» («Tu identidad»): la casilla
  «Mostrar mi participación en el perfil» salió de la barra lateral, que tenía su propia
  sección «Tu participación» (dos cosas con el mismo nombre).
- Sin portada, el contador «N fotos» sigue abriendo el visor (en la primera foto) y la
  portada sigue siendo la ilustración.
- El título y los metadatos van sobre un bloque de fondo sólido, no sobre un degradado: así
  el contraste del texto es fijo en ambos temas.
- El bloque de metadatos va en el flujo normal bajo la imagen, subido con un margen negativo
  para solapar el fundido: la imagen conserva su altura y la cabecera crece con el título
  (hasta 160 caracteres) en vez de recortarlo.
- El velo de la portada es negro, no `--scrim`.
- La marca de presencia dice «Por confirmar» mientras la experiencia no está vivida y
  «¿Fuiste?» una vez vivida.
- El indicador «Mi momento» va junto al título del momento, no dentro del `h3`, para no
  ensuciar su nombre accesible.
