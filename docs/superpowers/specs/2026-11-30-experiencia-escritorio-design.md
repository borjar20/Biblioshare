# Experiencias — detalle en escritorio: mosaico de cabecera, ficha y tarjeta lateral

> **[Histórico · congelado 2026-11-30 · en curso en #1635]**
> El propietario eligió la dirección en el companion visual (mezcla de «portada panorámica y
> ficha» y «galería de cabecera y tarjeta fija») y aprobó el diseño en conversación. El
> presente lo describe el código; este documento fija el alcance.

Base: [detalle visual](2026-11-30-experiencia-detalle-visual-design.md), que dejó la portada
a sangre, el relato y el visor. Aquel diseño pensaba en móvil; en escritorio la columna
principal queda estrecha, la lateral casi vacía (sobre todo para quien mira desde fuera) y
la página se lee plana.

## 1. Objetivo y alcance

Que en escritorio el detalle aproveche el ancho y entre por las fotos: un mosaico de
cabecera con el título encima, una ficha de datos y una tarjeta lateral que nunca queda vacía.

- **Dentro:** `/experiencia/[id]` desde `lg` (1024 px). La ficha aparece desde `md`.
- **Fuera:** reacciones y «más recuerdos de…» en el detalle (no existen hoy), el hub, el
  feed y el perfil. No se toca esquema, RLS ni consultas: todo sale de `ExperienceDetail`.
- **Móvil (< `md`):** la cabecera, la tira y el relato no cambian. Sí cambia el bloque que
  hoy cierra la página (acompañantes, «Compartir el recuerdo», denunciar): pasa a ser la
  tarjeta lateral de §2.3, en el mismo sitio, con su contenido reunido en una sola caja.

## 2. Estructura

### 2.1 Cabecera: mosaico con el título encima

La cabecera sale de la columna principal y ocupa el ancho de las dos columnas.

- **Una sola cabecera para todos los anchos** (`ExperienceHero`): debajo de `lg` se ve
  exactamente como hoy; desde `lg` la misma cabecera se convierte en mosaico. No se pinta
  una segunda cabecera oculta: un solo `<h1>`.
- **Alto en escritorio:** `h-[440px]`.
- **Reparto según las fotos visibles** (`rest` = las fotos sin la portada, en el orden de
  `e.photos`):
  | Fotos | Desde `lg` |
  |---|---|
  | 0 | Ilustración del tipo a todo el ancho (como hoy). |
  | Solo portada (`rest` vacío) | Portada a todo el ancho. |
  | `rest` = 1 | Portada (2/3) y una foto a la derecha a toda la altura. |
  | `rest` = 2 | Portada (2/3) y dos fotos apiladas. |
  | `rest` = 3 | Portada (2/3) y, a la derecha, una arriba a todo el ancho de la columna y dos abajo. |
  | `rest` ≥ 4 | Portada (2/3) y cuadrícula 2×2. La cuarta dice «Ver las {count} fotos» si quedan más. |
  Sin portada elegida, la primera foto no hace de portada: la ilustración ocupa el sitio
  de la portada y las miniaturas se calculan con todas las fotos (igual que la tira hoy).
- **Miniaturas:** botones que abren el visor en esa foto (`strip.open`); van `hidden lg:block`
  con `loading="lazy"` para que en móvil no se descarguen. Al pasar el ratón la foto se
  acerca un poco (`motion-safe:hover:scale-[1.04]`, 500 ms).
- **Título y etiquetas:** desde `lg` van dentro de la portada, abajo a la izquierda, sobre
  un degradado oscuro, en texto claro. Debajo de `lg` siguen en el bloque sólido bajo la
  imagen. La fecha y el lugar salen del bloque desde `md` (los dice la ficha); la nota sale
  desde `lg` (la dice la tarjeta).
- Se mantienen «Volver», el menú de editar/borrar, el contador «N fotos», la franja
  «Volver al principio» y el efecto de la portada al hacer scroll (solo sobre la portada).
- **La tira de miniaturas** (`ExperiencePhotoStrip`) se oculta desde `lg`: el mosaico hace su papel.

### 2.2 Ficha (`ExperienceFacts`, desde `md`)

Fila de casillas bajo la cabecera, en la columna principal. Cada casilla es una tarjeta con
una etiqueta pequeña y el valor en serif.

| Casilla | Valor | Se omite si |
|---|---|---|
| Cuándo | `ExperienceDate` | no hay fecha |
| Dónde | lugar del momento (recuerdo de uno) · «{count} momentos» (viaje) | recuerdo de uno sin lugar |
| Fotos | «{count} fotos»; la casilla es un botón que abre el visor en la primera | no hay fotos |
| Con / De / Recuerdo | grupo con acompañantes: «Con» y avatares con nombres; sin acompañantes: «Recuerdo» · «Personal»; fuera: «De» y «Recuerdo de {autora}» con enlace | nunca |

Las casillas presentes se reparten el ancho (`grid-cols-[repeat(auto-fit,minmax(10rem,1fr))]`;
con un mínimo de 0 el `auto-fit` no tiene tope de columnas y las metería todas en una fila,
aplastando el valor de cada casilla).
Debajo de `md` no se pinta: la línea «Con…» / «Recuerdo de…» actual sigue en móvil.

### 2.3 Tarjeta lateral (`ExperienceSideCard`)

Sustituye al `<aside>` actual. Una caja (`rounded-card border bg-surface p-5`), fija al hacer
scroll desde `lg` (`lg:sticky lg:top-[calc(var(--topbar-h)+3.5rem)]`, bajo la franja «Volver al principio»). Secciones separadas por
un filete, cada una solo si tiene contenido:

1. **Nota del recuerdo** (solo desde `lg`, y solo si `e.rating`): media grande en serif con
   sus puntos y «{count} reseñas».
2. **Acompañantes:** `ExperienceParticipants` incrustado (sin su caja propia). Conserva la
   lista, «+ Añadir acompañante» y el menú de cada persona. Se omite con las mismas reglas
   de hoy (nadie visible y sin permiso de añadir).
3. **Acciones según quién mira:** «Tu participación» (grupo), «Marcar como vivida» y
   «Compartir el recuerdo» (autora), «Reportar experiencia» (fuera). Son los componentes
   actuales (`ParticipationButton`, `ExperienceLivedAction`, `ExperiencePublication`,
   `ExperienceReport`), movidos.

«Tu participación» sale de debajo del relato y vive solo en la tarjeta; «Marcar como vivida»
sale de la columna principal. En móvil la tarjeta queda al final de la página, como hoy el
lateral.

### 2.4 Columna principal

Ficha → relato (sin cambios) → galería completa (sin cambios). La línea «Con…» /
«Recuerdo de…» va `md:hidden`.

## 3. Componentes

| Pieza | Cambio |
|---|---|
| `experience-hero.tsx` | Cabecera responsive: mosaico desde `lg` y título encima de la portada. |
| `experience-hero-tiles.tsx` (nuevo) | Reparto de miniaturas según `rest` (§2.1). Función pura `heroTiles(rest)` + render. |
| `experience-facts.tsx` (nuevo) | Ficha de §2.2. |
| `experience-side-card.tsx` (nuevo) | Tarjeta de §2.3. |
| `experience-participants.tsx` | Prop `embedded` que quita su caja y su borde. |
| `experience-detail.tsx` | Cabecera fuera de la rejilla; ficha; tarjeta en lugar del `<aside>`. |
| `experience-story.tsx` | Sin `ParticipationButton`. |
| `experience-photo-strip.tsx` | `lg:hidden`. |

## 4. Copy nuevo (es, namespace `experiences`)

- `facts.when` «Cuándo» · `facts.where` «Dónde» · `facts.photos` «Fotos» · `facts.with` «Con» ·
  `facts.by` «De» · `facts.memory` «Recuerdo» · `facts.personal` «Personal»
- `hero.allPhotos` «Ver las {count} fotos»
- `side.label` «Sobre este recuerdo» · `side.rating` «Nota del recuerdo» (el número de reseñas
  lo pinta `ExperienceRating`)

## 5. Accesibilidad

- Un solo `<h1>`. Las miniaturas tienen el mismo nombre accesible que la tira
  («Ver foto N de M»). El texto sobre la portada en escritorio mantiene contraste AA gracias
  al degradado (de `black/80` al pie a transparente).
- La tarjeta lateral es un `<aside>` con encabezados por sección.

## 6. Pruebas

- **Componente:** `heroTiles` para 0–6 fotos y sin portada; la cabecera pinta un solo `h1` y
  las miniaturas abren el visor en su foto; la ficha omite casillas sin dato y muestra
  «Recuerdo de» fuera del grupo; la tarjeta muestra la nota solo con nota, las acciones según
  quién mira y nada vacío.
- **e2e** (contra build de producción, #1634): el detalle de `experiencias-detalle-visual` a
  1440 px muestra el mosaico, la ficha y la tarjeta fija tras hacer scroll; captura. El de
  `experiencias-feed-fotos` (visitante, 1440 px) sigue en verde con la ficha.

## 7. Riesgos

- **Imágenes en móvil:** las miniaturas del mosaico existen en el DOM en móvil; `loading="lazy"`
  dentro de `display:none` evita la descarga en Chromium y Safari. El e2e a 390 px lo comprueba
  de forma estructural (miniaturas `lazy` dentro de un bloque `display:none`; solo se piden la
  portada y las fotos de la tira); ver «Ajustes durante la implementación».
- **Tarjeta fija más alta que la ventana:** con muchos acompañantes la tarjeta puede superar
  la altura; lleva `lg:max-h-[calc(100svh-var(--topbar-h)-4.5rem)] lg:overflow-y-auto`.

## Ajustes durante la implementación

- **Títulos largos:** por encima de 48 caracteres el `h1` baja a `lg:text-3xl` con
  `lg:line-clamp-4`, para que quepa en la portada de 440 px.
- **Tarjeta lateral:** usa `flex gap-5` y separa a los hermanos con `border-t` y `pt-5`
  (`[&>*+*]`), en lugar de `space-y`/`divide-y`, para que un bloque vacío no deje bordes
  sueltos. Devuelve `null` si no tiene nada que mostrar; con solo la nota existe solo desde `lg`.
- **Cuarta miniatura:** con más de cuatro fotos su nombre accesible es «Ver las N fotos»
  (`hero.allPhotos`), no «Ver foto 4 de N».
- **Tope de altura de la tarjeta:** `lg:max-h-[calc(100svh-var(--topbar-h)-4.5rem)]` y
  `lg:top-[calc(var(--topbar-h)+3.5rem)]`, que deja sitio a la franja «Volver al principio»
  (fija bajo la barra); verificado en e2e (la tarjeta queda 12 px por debajo de la franja).
- **Verificación a 390 px:** las miniaturas del mosaico y la tira muestran las mismas fotos, así
  que los ids pedidos no distinguen una descarga de más. El e2e comprueba que las miniaturas
  son `loading="lazy"` dentro de un bloque `display:none` y que no se pide ninguna foto fuera
  de la portada y la tira.
- **Menús dentro de la tarjeta:** el menú «Acciones de {nombre}» (absoluto) y la hoja «Añadir
  acompañante» (`<dialog>` modal) no se recortan con `lg:overflow-y-auto`; cubierto en el e2e.
- **Acciones del grupo y del creador bajo `lg`:** «Tu participación» y «Lo vivimos» viven en la
  tarjeta solo desde `lg` (`hidden lg:block`); bajo `lg` siguen en su sitio de siempre
  (`lg:hidden`): «Lo vivimos» tras la línea de autoría y «Tu participación» al final del relato.
  Son dos instancias con estado propio y nunca se ven a la vez. Si bajo `lg` solo quedarían
  acciones ocultas, el bloque de acciones es `hidden lg:flex` para no dejar un hueco vacío; el
  relato pasa a `flex flex-col gap-6` por el mismo motivo (un hijo oculto no deja margen).
- **Fila única en el recuerdo de un momento:** si el momento repite el título de la portada, la
  marca de asistencia y «Editar momento» comparten una sola fila (marca a la izquierda, acciones
  a la derecha con `ml-auto`); el `h3` sigue solo para lectores de pantalla.
- **Galería densa en escritorio:** desde `lg` la rejilla pasa a `lg:grid-cols-4` y la primera
  foto pierde su doble hueco (`lg:col-span-1 lg:row-span-1`) para leerse como índice y no como
  un segundo héroe. En móvil y tablet no cambia.
- **Un solo «N fotos» desde `md`:** el contador de la portada es `md:hidden`, porque la casilla
  «Fotos» de la ficha ya ofrece el mismo botón; esa casilla tiene un objetivo táctil de 44 px
  (`min-h-11`).
