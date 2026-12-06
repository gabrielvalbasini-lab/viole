# Fotos de prueba para la detección de color

Añade aquí capturas de ropa (jpg, png o webp). El script compara el color que detecta la app
con el color correcto, que se indica de una de estas dos formas:

Si una foto admite varios nombres razonables, pon primero el que dirías tú; el resto también se aceptan.

1. En el nombre del archivo: `rojo_1.jpg`, `azul marino 2.png`, `beige-3.webp`.
   Si la prenda tiene dos colores claros: `negro+blanco_1.jpg` (vale cualquiera de los dos).
2. En `etiquetas.json`, si prefieres no renombrar:
   `{ "IMG_2041.jpg": "vaquero", "IMG_2042.jpg": ["negro", "blanco"] }`

Colores válidos: negro, blanco, gris, beige, azul marino, vaquero, marrón, rojo, naranja,
amarillo, verde, azul, morado, rosa.

Para medir: `npm run eval:colors` (añade `-- --detalle` para ver cada foto).
