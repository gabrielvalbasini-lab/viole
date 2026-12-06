# Prompt para Claude Code: app "Qué me pongo"

Copia todo este texto en una sesión nueva de Claude Code, dentro de una carpeta vacía. Junto a este texto hay un archivo `prototipo.html`: guárdalo en `reference/prototipo.html` antes de empezar. Es un prototipo de una sola página con el diseño y la lógica base que quiero conservar.

---

## Qué quiero

Una web app instalable (PWA) en español para que mi hermana elija cada día qué ponerse con la ropa de su armario. Ella sube fotos de sus prendas, la app calcula el tiempo con la ubicación del móvil y propone un outfit que combina bien y se ajusta a sus gustos.

## Reglas que no se negocian

1. **Sin IA en ejecución, sin APIs de pago, sin cuentas ni claves.** Todo lo que haga la app tiene que funcionar con código propio y servicios gratuitos que no pidan clave.
2. **Sin backend.** Los datos viven en el móvil de ella. Las fotos se guardan en IndexedDB, no en localStorage.
3. **Solo prometer lo que funciona.** Si algo no puede funcionar en una web app (por ejemplo, reconocer el tipo de prenda sin IA), no lo simules: se elige a mano en la interfaz.
4. **Hosting gratuito y estático** (GitHub Pages, Netlify o Vercel). Necesita HTTPS, porque la geolocalización lo exige.
5. **Textos de la interfaz en español**, cortos y directos, sin emojis y sin guiones largos ni guiones en palabras.

## Funciones

### 1. Tiempo automático
* Pedir permiso de ubicación al abrir la app y leer la posición con `navigator.geolocation`.
* Consultar la previsión de Open Meteo (`https://api.open-meteo.com/v1/forecast`, gratuita y sin clave). Redondear las coordenadas a 2 decimales antes de enviarlas.
* Usar temperatura aparente por horas entre las 8:00 y las 22:00 de hoy. Quedarse con la media y la mínima, y marcar lluvia si la probabilidad máxima de precipitación en ese tramo es del 50% o más.
* Guardar la última previsión en el dispositivo y usarla si no hay conexión, indicando a qué hora se obtuvo.
* Si ella rechaza el permiso o falla la consulta, mostrar el deslizador manual de temperatura y el interruptor de lluvia del prototipo. Opcional: buscar ciudad con la API de geocodificación de Open Meteo.

### 2. Armario con fotos
* Alta de prendas desde la cámara o la galería. Permitir seleccionar varias fotos a la vez y pasar por ellas una a una con un formulario muy rápido.
* Redimensionar cada foto a un máximo de 800 px y guardar también una miniatura.
* Campos que se eligen a mano: tipo (parte de arriba, parte de abajo, vestido o mono, abrigo o chaqueta, calzado), nivel de abrigo (ligera, media, abrigada), plan al que sirve (casual, trabajo, elegante, deporte) y nombre opcional. Recordar los últimos valores usados para ir más rápido.
* **Color con código propio.** Las fotos reales son desordenadas: prendas en percha, en maniquí, tendidas en el suelo o puestas, con fondos variados y a veces con el móvil tapando la cara. Hay que plantearlo así:
  1. Recortar la zona central de la imagen, reducirla a unas 64 px y agrupar los píxeles con k medias (k entre 3 y 4) en espacio Lab, dando más peso a los píxeles cercanos al centro.
  2. Estimar el color del fondo con los píxeles del borde de la foto y descartar los grupos que se parezcan a él y ocupen el borde.
  3. Convertir los grupos que queden al color con nombre más cercano de la paleta (negro, blanco, gris, beige, azul marino, vaquero, marrón, rojo, naranja, amarillo, verde, azul, morado, rosa) y ofrecer los 3 mejores como muestras ya preseleccionadas.
  4. Permitir **tocar la foto para tomar el color** de ese punto. Es el método de respaldo y el más fiable cuando la detección automática falla.
  5. Casilla "Estampado o varios colores": estas prendas se tratan como neutras al combinar.
* Edición y borrado de prendas, filtro por tipo y un botón para quitar las prendas de ejemplo.
* **Copia de seguridad**: exportar el armario completo a un archivo JSON (con las fotos incluidas) e importarlo. Como los datos solo viven en el móvil, esto es imprescindible.

### 3. Sugerencia diaria
Portar la lógica del prototipo (`reference/prototipo.html`, funciones `scoreOutfit` y `candidates`) a código con pruebas. Resumen:
* Un outfit es parte de arriba + parte de abajo (o un vestido), calzado y, según el tiempo, un abrigo.
* Abrigo necesario = 1 + (25 − temperatura) / 8. El abrigo del outfit es la media de las prendas base más 0,8 veces el abrigo de la chaqueta. Penalizar la diferencia. Chaqueta obligatoria por debajo de 14 grados, opcional hasta 19 y con lluvia, y penalizada por encima de 22 sin lluvia.
* Plan elegido: sumar por cada prenda que sirve para el plan y restar por cada una que no.
* Colores: los neutros combinan siempre. Máximo dos colores no neutros por outfit. Dos colores combinan si están a menos de 45 grados de matiz o son casi opuestos (150 grados o más). Penalizar doble vaquero.
* Evitar repetir prendas usadas en los últimos 4 días ("Me lo pongo hoy" las marca).
* Aprendizaje: "Me gusta" y "No me gusta" ajustan una puntuación por prenda y otra por pareja de prendas, con límites.
* Generar unas 500 combinaciones al azar, puntuarlas con algo de ruido y mostrar la mejor que no se haya visto. Explicar en una línea por qué se eligió.
* Si falta algo (por ejemplo, no hay calzado), decir qué falta en lugar de fallar.

### 4. PWA
* Manifest, iconos y service worker para instalarla en la pantalla de inicio y abrirla sin conexión (el tiempo solo se actualiza con conexión).

## Diseño
Mobile first. Fondo azulado frío, tinta casi negra y acento ultramar. Tipografías Bricolage Grotesque (títulos) y DM Sans (texto). Modo claro y oscuro. Parte del estilo del prototipo, pero puedes mejorarlo.

## Pruebas
* Pruebas unitarias del motor de sugerencias y de la conversión de color a nombre.
* Una carpeta `test-photos/` con imágenes de ropa que iré añadiendo (capturas de anuncios de ropa de segunda mano). Comprueba cuántos colores acierta la detección automática y dime la tasa real, sin adornarla.
* Comprobar la interfaz en un viewport de móvil con Playwright.

## Cómo quiero que trabajes
1. Empieza con un plan corto y pregúntame solo lo que de verdad bloquee. No me preguntes cosas que puedas decidir tú.
2. Avanza en este orden: esqueleto de la PWA y armario, detección de color, motor de sugerencias, tiempo, copia de seguridad, despliegue.
3. Haz un commit por cada paso.
4. Al terminar, dame las instrucciones exactas para publicarla gratis y para que mi hermana la instale en el móvil, y una lista honesta de lo que no hace.

## Fuera de alcance
Reconocimiento automático del tipo de prenda, cuentas de usuario, sincronización entre dispositivos y cualquier servicio de pago.
