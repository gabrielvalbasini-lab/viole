# Prompt: rediseño de Viole con aspecto de iOS 27

Rediseña la interfaz de Viole (carpeta `app/`) para que parezca una app nativa de iOS 27, al estilo de Apple News
y de las apps de Apple, pero con nuestra paleta Petrol Luxury. No cambies el comportamiento: motor, tiempo,
detección de color, planes, copia de seguridad y textos siguen igual salvo donde se indica.

## 1. Letra

* Usa la fuente del sistema en toda la app y quita las fuentes propias:
  * Pila de fuentes: `-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", system-ui, "Helvetica Neue", Arial, sans-serif`.
  * En iPhone sale SF Pro.
  * No incluyas archivos de SF Pro: su licencia no lo permite.
  * Borra los `@font-face`, los woff2 de `app/fonts/` y el `preload`.
  * Quita esos archivos de `SHELL` en `app/sw.js` y sube su `VERSION`.
* Escala de texto de iOS, con estos tamaños en px, interlineado y peso:

  | Estilo | Tamaño | Interlineado | Peso |
  |---|---|---|---|
  | Large Title | 34 | 41 | 700 |
  | Title 1 | 28 | 34 | 700 |
  | Title 2 | 22 | 28 | 700 |
  | Title 3 | 20 | 25 | 600 |
  | Headline | 17 | 22 | 600 |
  | Body | 17 | 22 | 400 |
  | Callout | 16 | 21 | 400 |
  | Subheadline | 15 | 20 | 400 |
  | Footnote | 13 | 18 | 400 |
  | Caption | 12 | 16 | 400 |

  Usa `letter-spacing:-0.02em` en los títulos grandes.
* Respeta el tamaño de texto que la usuaria tenga elegido en iOS:
  * `html{font:-apple-system-body}`.
  * Tamaños en rem a partir de ahí.
  * Comprueba que nada se rompe con el texto un 30 % más grande.
* Números de temperatura en `ui-rounded` (SF Pro Rounded) con `font-variant-numeric:tabular-nums`.
* Nada de mayúsculas forzadas ni espaciado ancho en etiquetas, pestañas y fechas. Escribe en mayúscula solo la primera letra de la frase, como en iOS.

## 2. Cabecera

Como en News: título grande a la izquierda y la fecha debajo en gris.

* **Primera línea:**
  * Logo de la percha en Petrol Blue seguido de "iole" en la fuente del sistema, peso 800, 34 px.
  * Todo alineado a la izquierda.
  * A la derecha, el botón de tema claro u oscuro, redondo, de 36 px, con fondo tintado.
* **Segunda línea:** la fecha en Large Title gris (`--muted`), por ejemplo "Domingo, 6 de diciembre".
* Quita los filetes de periódico: la línea de arriba, la doble línea y la frase "Qué me pongo hoy".
* **Arregla el nombre difuminado arriba.** En el iPhone real, el logo se ve borroso bajo la barra de estado.
  * Revisa `viewport-fit=cover`, `env(safe-area-inset-top)`, `apple-mobile-web-app-status-bar-style` y `theme-color`.
  * La cabecera tiene que empezar por debajo de la barra de estado, con al menos 8 px de margen.
  * Al hacer scroll aparece una barra compacta fija arriba con "Viole" centrado en Headline. Lleva fondo de material translúcido (`backdrop-filter: blur(20px) saturate(180%)`) y una línea de 0,5 px. Es el título grande que se pliega, como en iOS.
  * Pruébalo en WebKit con el tamaño de iPhone 14 y explica la causa del difuminado.

## 3. Fondo, tarjetas y distribución

* **Fondo agrupado de iOS con la paleta:**
  * Fondo de página: Cool Mist Gray `#F0F3F6`.
  * Tarjetas: blancas `#FFFFFF`, sin borde, con radio de 22 px y relleno de 16 a 20 px.
  * Separación entre tarjetas: 16 a 20 px.
  * Sin líneas negras arriba de las tarjetas.
* **Títulos de sección** en Title 1 con color Petrol Blue `#0E5A73`, como "Top Stories" en rojo en News. Por ejemplo "Outfit de hoy", "Añadir prendas" y "Prendas".
* **Margen lateral** de 16 px en iPhone y anchura máxima de 600 px.
* **Outfit:**
  * Fotos con radio de 14 px, tres por fila y la última fila centrada, como ahora.
  * Nombre en Subheadline.
* **Armario:** igual, con el tipo encima en Footnote gris y semibold, sin mayúsculas.
* **Formularios** (prenda, planes y copia) como listas agrupadas de iOS:
  * Filas blancas con separadores de 0,5 px con sangría de 16 px.
  * Interruptores con forma de iOS, para "Hoy llueve" y "Estampado".
  * Control segmentado para Abrigo (Ligera, Media, Abrigada).

## 4. Controles

* **Chips de plan y de filtro:**
  * Cápsulas de radio total, fondo blanco sin borde y altura mínima de 44 px.
  * Texto en Body.
  * El elegido lleva fondo Petrol Blue y texto blanco.
  * La fila se desliza en horizontal, como en News.
* **Botones:**
  * El principal es una cápsula llena de Petrol Blue con texto blanco en Headline.
  * Los secundarios son de estilo tintado de iOS: fondo Petrol Blue al 12 % y texto Petrol Blue.
  * Los enlaces van sin subrayado y en Petrol Blue.
* **Me gusta, No me gusta y Otra propuesta:** iconos estilo SF Symbols en botones tintados redondeados. El corazón se rellena en coral al pulsarlo.
* **Tiempo:**
  * Una línea con la temperatura en `ui-rounded` de 28 px y el resto en Subheadline gris.
  * "Cambiar" como enlace azul.
  * El ajuste se abre en una tarjeta debajo, como ahora.
* **Respuesta al tocar:** escala de 0,97, con transiciones de unos 200 ms y curva suave. Todo se quita si está activado reducir movimiento.

## 5. Barra de pestañas flotante (Liquid Glass)

* Cápsula flotante:
  * Separada 16 px de los lados y 8 px por encima de `env(safe-area-inset-bottom)`.
  * Radio total y altura de unos 62 px.
* Material de cristal:
  * Fondo `rgba(255,255,255,.62)` con `backdrop-filter: blur(24px) saturate(180%)`.
  * Borde de 0,5 px `rgba(255,255,255,.7)` y sombra `0 8px 30px rgba(0,0,0,.12)`.
  * En oscuro, fondo `rgba(28,35,41,.62)` y borde `rgba(255,255,255,.12)`.
* Pestañas Hoy y Mi armario, cada una con su icono encima y la etiqueta debajo en 10 a 11 px, peso 500, sin mayúsculas.
* La pestaña activa:
  * Va en Petrol Blue con el icono relleno.
  * Lleva detrás una cápsula interior más clara, como en la captura de News.
* El contenido pasa por debajo de la barra y se ve difuminado a través. Deja margen al final de la página para que lo último se pueda leer.
* Los avisos (toast) salen por encima de la barra.

## 6. Modo oscuro

* Fondo `#111416` y tarjetas `#1C2329`.
* Texto `#F0F3F6` y gris `#9AA7B1`.
* Azul principal aclarado `#6FB3CC` con texto `#111416` encima.
* Material de la barra compacta y de la pestañas en versión oscura.
* `theme-color` igual al fondo de la página en cada modo.

## 7. Reglas que se mantienen

* **Textos:** en español, cortos, sin emojis, sin rayas largas y sin guiones dentro de palabras.
* **Coral `#FF5A5F`:** solo como detalle, nunca para texto sobre blanco. Todo el texto cumple al menos 4,5:1 de contraste.
* **Marca de Apple:** no uses el logotipo de Apple, iconos de Apple copiados ni nada que imite su marca. El parecido es de estilo, no de identidad.
* **Funcionamiento:** sin dependencias nuevas, sin paso de compilación, y la app sigue funcionando sin conexión.
* **Pruebas:**
  * Actualiza las pruebas e2e: los colores de fondo esperados cambian a `rgb(240, 243, 246)` en claro.
  * Pasa `npm test` y `npm run test:e2e`.
  * Haz capturas en WebKit con iPhone 14 de Hoy, Mi armario, el formulario de prenda y el modo oscuro. Revísalas antes de dar nada por terminado.
* **Al terminar:**
  * Actualiza la sección Diseño del README.
  * Haz un commit, publícalo en GitHub Pages y comprueba la web publicada.
  * Di qué no has podido comprobar en un iPhone real.
