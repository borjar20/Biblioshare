# Apertura de perfiles y posts · 14 de diciembre de 2026

Se comparó `d0ff25cd` con los cambios locales en Chromium de escritorio a 1366 × 850,
con compilación de producción local y Supabase dev remoto. Se usó la cuenta de pruebas.
Las dos tandas se hicieron en momentos distintos. La variación de red y la muestra pequeña
limitan la precisión de los porcentajes. No son mediciones de producción.

## Resultados

| Mediana desde el clic | Antes (ms) | Después (ms) | Reducción |
|---|---:|---:|---:|
| Conversación del post | 1145,5 | 461 | 60 % |
| Cabecera del perfil | 379,5 | 329,5 | 13 % |
| Primera publicación del perfil | 1470,5 | 1097 | 25 % |

| Destino | Cabecera antes → después (ms) | Actividad o conversación antes → después (ms) | Ambos laterales después (ms) |
|---|---:|---:|---:|
| Perfil A | 347 → 364 | 1682 → 1264 | — |
| Perfil B | 379 → 329 | 1295 → 946 | — |
| Perfil A | 412 → 329 | 1613 → 1247 | — |
| Perfil B | 462 → 329 | 1395 → 947 | — |
| Perfil A | 328 → 330 | 1546 → 1248 | — |
| Perfil B | 380 → 330 | 1295 → 946 | — |
| Post A | — | 1249 → 636 | 950 |
| Post B | — | 1169 → 478 | 797 |
| Post C | — | 1164 → 495 | 803 |
| Post A | — | 1111 → 414 | 729 |
| Post B | — | 1015 → 444 | 746 |
| Post C | — | 1127 → 443 | 747 |

## Repetición

1. Abrir Inicio con sesión, esperar a que cargue el feed y seguir los tres primeros enlaces
   distintos a posts en dos rondas. Volver atrás tras cada apertura. Repetir desde Comunidad →
   Personas buscando «test» y alternando los dos primeros perfiles ajenos en tres rondas.
2. Desplazar el enlace a la vista y esperar 450 ms antes del clic. Desde la captura del clic,
   comprobar en cada frame que la ruta ha cambiado y el elemento tiene dimensiones visibles.
   Para la cabecera se usa `[data-testid=profile-layout]` y para la actividad su primer enlace
   a `/post/`. Para conversación se usa el enlace de autor o el textarea en el área
   `conversacion`. En la segunda tanda se comprobaron también las áreas `obra` y `social`.
3. Medir cada hito desde el mismo clic. El primer cambio visual tardó 25–31 ms después
   frente a 26–30 ms antes. Se mide aparición de contenido, sin esperar hidratación completa.

En las trazas del perfil A la petición inicial de posts aún tardó 351–369 ms y coincidió con
varias lecturas de pases. Las trazas muestran una llamada de moderación por lote en vez de dos.
La rama de avisos de un seguimiento aceptado se comprobó con pruebas unitarias, sin atribuirle
un ahorro específico en estos recorridos.

## Segunda optimización del muro de actividad

Se mantuvieron el tamaño de página de 20 publicaciones, el orden, la cuenta de pruebas y el criterio de visibilidad. El perfil A tenía 20 enlaces visibles en el muro y el B tenía uno. Se alternaron seis veces los dos perfiles desde Personas. Se midió hasta que apareció el primer enlace visible a una publicación. Este hito no espera a que se descarguen las imágenes.

| Perfil | Mediana anterior (ms) | Mediana final (ms) | Seis aperturas finales en orden (ms) |
|---|---:|---:|---|
| A | 1248 | 647,5 | 664, 648, 631, 647, 630, 649 |
| B | 946 | 646 | 676, 646, 646, 646, 630, 664 |
| Ambos | 1097 | 646,5 | 12 de 12 por debajo de 700 ms |

La mediana de la primera publicación se redujo un 41 % respecto a la primera optimización y un 56 % desde la referencia inicial. La cabecera de identidad apareció en 330 ms de mediana. En el perfil A las cifras aparecieron entre 928 y 948 ms y el bloque anual entre 1228 y 1263 ms. En el B las cifras aparecieron junto al muro. El umbral de 700 ms se refiere únicamente a la actividad en estos dos perfiles. No cubre muros con muchas tarjetas de conversación ni redes de producción.

Como control intermedio, con la precarga y el recuento de reacciones pero sin priorizar el muro frente a las lecturas laterales, las medianas de actividad fueron 947 y 647 ms. En otra tanda exploratoria, al añadir la observación de bloques opcionales, un observador siguió activo al volver a un perfil sin bloque «Ahora». Se descartó esa tanda. En las doce mediciones finales cada observador dejó de registrar datos al cambiar de muestra.
