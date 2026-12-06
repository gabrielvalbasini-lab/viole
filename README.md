# Viole

Publicada en **https://gabrielvalbasini-lab.github.io/viole/**

Qué me pongo hoy. Web app instalable (PWA) para elegir cada día qué ponerse con la ropa del propio armario.
Sin backend, sin cuentas, sin claves y sin IA: todo funciona en el móvil con código propio y
la API gratuita de Open Meteo.

## Estructura

```
app/                 la web que se publica (HTML, CSS, JS, iconos, service worker)
  js/catalog.js      tipos, planes, abrigo, paleta de colores y prendas de ejemplo
  js/color.js        Lab, CIEDE2000, nombre de color, k medias y detección (puro, probado en Node)
  js/detect.js       enlace entre el lienzo del navegador y color.js; tocar para tomar color
  js/engine.js       motor de sugerencias portado del prototipo (puro, probado en Node)
  js/plans.js        planes editables: añadir, renombrar y quitar (puro, probado en Node)
  js/trip.js         viajes: un outfit por día y la maleta (puro, probado en Node)
  js/closets.js      armarios en varios sitios (Madrid, Murcia...): añadir, renombrar, quitar (puro, probado en Node)
  js/favs.js         outfits favoritos: validación, nombres y limpieza (puro, probado en Node)
  js/weather.js      Open Meteo: previsión, resumen de 8:00 a 22:00, búsqueda de ciudad
  js/backup.js       exportar e importar el armario en JSON con las fotos
  js/db.js           IndexedDB (prendas y fotos, estado, última previsión)
  js/image.js        redimensionado a 800 px y miniatura de 240 px
  js/app.js          interfaz
  js/splash.js       animación de entrada de la percha
  icons/mark.js      dibujo del logo (percha del revés en forma de V); npm run icons regenera los PNG
tests/               pruebas unitarias (node --test)
e2e/                 pruebas de interfaz con Playwright en Pixel 7 (Chromium) e iPhone 14 (WebKit)
test-photos/         fotos reales para medir la detección de color (ver LEEME.md)
reference/           prototipo original
```

## Diseño

Aspecto de app de iOS con la paleta Violeta, por el nombre: fondo agrupado lila casi blanco #F4F2F7 con
tarjetas blancas de esquinas redondeadas, texto en tinta violeta muy oscura #1A1622, títulos de sección, botones
principales, logo e icono en violeta ciruela #5B3A8C, botones secundarios tintados de ese violeta y detalles en
melocotón #F2A07B. El melocotón solo se usa como adorno (filete de la explicación, corazón de Me gusta, punto del
color elegido) porque sobre blanco no llega al contraste mínimo para texto. Modo oscuro con #141118, #201B27 y un
lila claro #C2A8EC para lo que antes era violeta. Todo el texto cumple al menos 4,5:1.

Letra del sistema (SF Pro en iPhone, la fuente por defecto en otros móviles), con la escala de texto de iOS en rem
para que crezca si se elige un tamaño de texto mayor en Ajustes. No se incluye ningún archivo de fuente. Cabecera
como un título grande de iOS: el logo con "iole", a la derecha un icono del tiempo de hoy (sol, nubes, lluvia,
tormenta, nieve, niebla o viento, según los códigos del tiempo y el viento de Open Meteo de 8:00 a 22:00; al
tocarlo se abre el tiempo) y debajo la fecha en gris, en una sola línea (se reduce si no cabe); al bajar aparece una barra compacta
translúcida con el nombre. Barra de pestañas flotante de cristal, chips y botones en cápsula, interruptores y
control segmentado con forma de iOS. No se usa ningún logotipo ni recurso de Apple.

El logo es una percha de alambre grueso del revés: los hombros forman la V y el gancho cuelga del vértice. El grosor iguala el de las letras de "iole". Se dibuja en
`app/icons/mark.js` (las otras propuestas están en `reference/propuestas-logo.html`).

Animación de entrada (`app/js/splash.js`): la percha aparece colgada de una barra y se balancea, se da la vuelta
hasta quedar como la V mientras la barra desaparece y, tras una pausa, salen las letras "iole". Luego el nombre
viaja del centro a su sitio en la cabecera mientras aparecen por partes la fecha, el contenido y la barra de
pestañas. Dura unos 5 segundos, se salta tocando la pantalla, solo se ve una vez cada vez que se abre la app y no aparece si el móvil
tiene activado reducir movimiento.

Cuatro pestañas en la barra de abajo: Hoy, Mi armario (añadir y editar prendas), Favoritos y Ajustes (aspecto
automático, claro u oscuro, planes y copia de seguridad).

Pantalla Hoy: los planes en una fila que se desliza, el outfit en fichas del mismo tamaño, tres por fila; el tiempo
en una línea con un enlace Cambiar que abre el ajuste; Me gusta, No me gusta y Otra propuesta como botones con
icono, y Me lo pongo hoy como único botón principal. Las prendas aparecen con una pequeña animación al cambiar de
propuesta (se quita si el móvil tiene activado reducir movimiento).

## Comandos

```bash
npm install
npx playwright install chromium webkit
npm test                 # pruebas unitarias
npm run test:e2e         # pruebas de interfaz en viewport de móvil
npm run eval:colors      # tasa de acierto de color con las fotos de test-photos/
npm run serve            # http://localhost:5173 para probar en el ordenador
```

## Publicarla gratis

### Opción A: GitHub Pages (se actualiza sola con cada cambio)

1. Crea una cuenta gratuita en https://github.com y un repositorio nuevo llamado `que-me-pongo`
   (público: GitHub Pages gratis lo exige). No marques ninguna opción de README ni licencia.
2. En esta carpeta:

   ```bash
   git remote add origin https://github.com/TU_USUARIO/que-me-pongo.git
   git branch -M main
   git push -u origin main
   ```

3. En GitHub, entra en el repositorio, **Settings > Pages** y en **Source** elige **GitHub Actions**.
4. Ve a la pestaña **Actions**: el flujo "Publicar en GitHub Pages" pasa las pruebas y publica la
   carpeta `app/`. Si se lanzó antes del paso 3 y falló, pulsa **Re-run all jobs**.
5. La app queda en `https://TU_USUARIO.github.io/que-me-pongo/` (con HTTPS, que la ubicación necesita).

Las fotos de `test-photos/` no se suben al repositorio (están en `.gitignore`), porque son capturas de anuncios.

### Opción B: Netlify Drop (sin Git, arrastrando una carpeta)

1. Abre https://app.netlify.com/drop e inicia sesión con una cuenta gratuita.
2. Arrastra la carpeta `app` (solo esa) a la página.
3. Netlify te da una dirección `https://algo.netlify.app`. Puedes cambiar el nombre en
   **Site configuration > Change site name**.
4. Para publicar cambios, arrastra de nuevo la carpeta `app` en **Deploys**.

## Instalarla en el móvil de tu hermana

Lo más fácil es mandar el enlace de la guía (dice que en iPhone hay que usar Safari y en Android Chrome, con un
selector iPhone o Android arriba y un botón Abrir en Chrome para salir de WhatsApp), **https://gabrielvalbasini-lab.github.io/viole/instalar/**
(`app/instalar/index.html`). Detecta si es iPhone o Android y solo enseña los pasos de ese móvil; en Android
con Chrome sale además un botón Instalar. El service worker no la guarda: siempre se carga de la red.


**iPhone (Safari, obligatorio en iPhone para instalar):**
1. Abre la dirección en Safari.
2. Toca el botón **Compartir** (cuadrado con flecha hacia arriba).
3. Elige **Añadir a pantalla de inicio** y luego **Añadir**.
4. Ábrela siempre desde el icono nuevo. La primera vez pedirá la ubicación: toca **Permitir**.

**Android (Chrome):**
1. Abre la dirección en Chrome.
2. Toca el menú de tres puntos y elige **Instalar aplicación** (o **Añadir a pantalla de inicio**).
3. Ábrela desde el icono y permite la ubicación.

Importante en iPhone: instalarla en la pantalla de inicio no es opcional en la práctica. Safari puede
borrar los datos de una web que no se ha abierto en 7 días; las apps añadidas a la pantalla de inicio
quedan fuera de esa limpieza. Aun así, conviene guardar una copia de vez en cuando
(**Ajustes > Copia de seguridad > Guardar copia**). En iPhone el archivo va a la app Archivos,
carpeta Descargas; en Android, a Descargas. Para recuperarla, **Recuperar copia** y elegir el archivo.

## Actualizar la app ya instalada

Tras publicar cambios, el móvil descarga los archivos nuevos en segundo plano y los usa la siguiente vez
que se abre la app. Si cambias la lista de archivos de `app/sw.js`, sube también su `VERSION`.

## Cómo decide

* **Tiempo:** sensación térmica por horas de 8:00 a 22:00 de hoy. La media decide el nivel de abrigo; la
  mínima decide la chaqueta. Lluvia si la probabilidad máxima del tramo llega al 50 %. Coordenadas
  redondeadas a 2 decimales. Sin conexión usa la previsión guardada del mismo día y dice a qué hora se obtuvo.
* **Planes:** Casual, Trabajo, Elegante y Deporte de serie. En **Ajustes > Planes** (o con Editar en la fila de planes de Hoy) se pueden renombrar
  (por ejemplo Trabajo por Uni), añadir hasta 8 o quitar. Al quitar uno, las prendas que solo servían para él
  pasan al primer plan de la lista. Los planes viajan en la copia de seguridad.
* **Outfit:** 500 combinaciones al azar puntuadas con las reglas del prototipo (abrigo necesario
  1 + (25 − t) / 8, plan, colores, doble vaquero, prendas usadas en los últimos 4 días, Me gusta y No me gusta
  por prenda y por pareja) y se muestra la mejor no vista.
* **Capas:** parte de arriba o vestido; encima, un jersey o sudadera; encima, una chaqueta o abrigo. Según la
  mínima del día: por debajo de 14 grados, jersey y chaqueta (por debajo de 8, un abrigo de nivel Abrigada);
  de 14 a 19, una sola capa; desde 20, ninguna (salvo chaqueta si llueve).
* **Favoritos:** se guardan desde Hoy con el botón Guardar o se crean a mano en la pestaña **Favoritos**
  (una prenda de cada tipo: parte de arriba y de abajo o vestido, calzado y, si quieres, jersey y abrigo). Hasta
  60. Entran en las combinaciones con 3 puntos de más; si el día pide más abrigo, se prueba el favorito con una
  capa más (2 puntos de más). Siguen contando el tiempo, el plan y lo usado en los últimos días, así que no salen
  siempre. Guardar uno cuenta también como Me gusta. Al borrar una prenda se quitan los favoritos que la llevan.
  Viajan en la copia de seguridad.
* **Editar una prenda:** además de tipo, color, abrigo y planes, se puede hacer otra foto, elegir otra de la
  galería o quitarla. Los colores elegidos se quedan; los de la foto nueva salen como propuesta.
* **Armarios:** en **Ajustes > Armarios** se crean hasta 4 (por ejemplo Madrid y Murcia). Cada prenda dice dónde
  está; la ropa antigua está en el primero. Hoy tiene arriba Estoy en, y solo propone ropa de ese armario. Mi
  armario enseña un armario cada vez. Al quitar un armario, su ropa pasa al primero. Con un solo armario no se
  ve nada de esto. Los nombres son libres. Cada armario puede tener una ciudad (opcional, con el buscador de Open
  Meteo): al abrir la app, con la ubicación del móvil o la ciudad elegida para el tiempo, Hoy pasa solo al
  armario con ciudad más cercano si está a menos de 40 km, salvo que se haya elegido a mano en las últimas 12
  horas. En un viaje, si el destino está a menos de 40 km de otro armario, sale marcado que allí hay ropa.
* **Viajes:** en Hoy, **Preparar un viaje**: destino (buscador de Open Meteo), ida, vuelta (hasta 14 días) y plan.
  Para cada día se mira el tiempo de allí: previsión real si falta menos de 16 días y, si no, una estimación con
  la misma fecha de los 3 años anteriores (archivo de Open Meteo; media de sensación térmica y lluvia si llovió
  1 mm o más en al menos la mitad de los años), marcada como aproximada. Cada día lleva el mismo icono del tiempo que
  la cabecera; en los estimados es el cielo que más se repitió en los años sin lluvia. El outfit de cada día sale del mismo
  motor que Hoy, con ventaja para volver a usar lo que ya va en la maleta (parte de abajo 2, calzado 3, jersey 2,
  abrigo 2,5). La parte de arriba o el vestido que ya sale otro día resta 6 puntos por cada día, y 8, 4 o 2 más
  si es el día de al lado o está a 2 o 3 días, y nunca se repite un outfit entero, para que no salga lo mismo
  aunque haya un favorito que gusta mucho. La maleta es la
  lista de prendas sin repetir, con casillas para ir marcando. Cada día tiene su botón Otra. Al abrir el viaje se
  vuelve a mirar el tiempo si había estimaciones que ya tienen previsión o si la previsión tiene más de 3 horas;
  los días cuyo tiempo cambia 3 grados o pasa a llover (o deja) reciben un outfit nuevo. Durante el viaje, Hoy
  propone primero lo preparado para ese día. Un viaje puede tener varios planes: en el formulario se reparten los
  días con + y − (la suma siempre es la duración; los planes con pocos días se colocan repartidos, no en la ida
  ni en la vuelta) y luego se puede cambiar el plan de cada día, que recibe un outfit nuevo. Con varios armarios,
  se puede decir que allí ya hay ropa: se usa también (con 1,5 puntos de ventaja) y sale aparte en la maleta,
  como Ya está en Murcia, sin casilla. El viaje se borra solo un día después de la vuelta y viaja en la
  copia de seguridad.
* **Color:** recorte central reducido a 64 px, k medias (k = 4) en Lab con más peso en el centro, descarte
  de grupos parecidos al borde de la foto y que lo ocupan, nombre por cercanía CIEDE2000 a varias referencias
  por color. Los grupos con tono de piel pesan algo menos, para no confundir piel con prenda. Se proponen hasta 3
  colores; queda marcado el principal y los que ocupan al menos un 30 %. Tocar la foto toma el color de ese punto.

## Lo que no hace (lista honesta)

* **No reconoce el tipo de prenda.** Tipo, abrigo y plan se eligen a mano siempre.
* **La detección de color acierta a menudo, pero no siempre.** Medida con 109 fotos reales de anuncios de
  Vinted (ropa de mujer, talla M), etiquetadas a ojo por Claude antes de ejecutar la detección:

  | | Antes del ajuste | Ahora |
  |---|---|---|
  | Color principal igual a la etiqueta principal | 55 % | 61 % |
  | Color principal aceptable (caqui, camel, granate admiten dos nombres) | 72 % | 81 % |
  | Algún color correcto entre las 3 muestras | 83 % | 92 % |
  | Algún color correcto ya marcado | 81 % | 89 % |

  El ajuste (reducir la foto sin suavizado y realzar un 30 % la saturación de los colores no grises) se eligió mirando solo las fotos
  impares y se comprobó con las pares, que no se usaron para ajustar: allí el color aceptable pasó del 76 % al
  85 % y las 3 muestras del 85 % al 93 %. Los grises casi puros no reciben el realce. Aun así son las mismas 109 fotos y la misma persona etiquetando, así
  que con otras fotos la cifra puede bajar. Uno de cada cinco colores principales sale mal: sobre todo blancos
  que salen gris o beige con poca luz, beiges que salen marrón, rosas apagados que salen marrón y granates
  entre rojo, marrón y morado. Tocar la foto sigue siendo el método fiable.
  Las fotos no se suben al repositorio; `test-photos/etiquetas.json` sí, por si quieres corregir alguna etiqueta.
* **No sincroniza entre dispositivos ni tiene cuentas.** Todo vive en un solo móvil. Si se borran los datos
  del navegador o se cambia de móvil sin copia, el armario se pierde.
* **La copia de seguridad es manual.** La app recuerda la fecha de la última, pero no la hace sola.
* **Recuperar una copia sustituye el armario,** no lo mezcla.
* **El tiempo solo se actualiza con conexión** y solo para hoy. No mira el viento ni la previsión de mañana.
  En iPhone, iOS puede volver a pedir permiso de ubicación de vez en cuando.
* **Las reglas de combinación son sencillas:** solo miran matices, neutros y doble vaquero. No saben de
  cortes, tejidos, estilos ni de qué estampados chocan entre sí (los estampados cuentan como neutros).
* **El aprendizaje es local y simple:** sube o baja una puntuación por prenda y por pareja; no aprende
  reglas generales como "no le gusta el amarillo".
* **Pruebas en iPhone con matices:** las pruebas de WebKit no cubren el service worker ni la descarga de la
  copia (Playwright no lo permite); esas dos partes se probaron en Chromium. Conviene una prueba manual en
  un iPhone real después de publicar.
