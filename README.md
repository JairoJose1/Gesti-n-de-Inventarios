# Ricar Autoboutique · Almacén del segundo piso

Visor 3D de 4,55 × 9,00 × 2,35 m. Incluye 33 estantes, 144 niveles numerados y 89 referencias de productos. Las fotos documentan ubicaciones y no acreditan existencias actuales.

## Publicación

1. Descomprime el ZIP. Copia el contenido en la carpeta publicada por GitHub Pages. Deja `index.html` en la raíz de esa carpeta y conserva `img/`, `js/`, `visor.css`, `data.json` y `modelo.glb.gz` a su lado.
2. Mantén comprimido `modelo.glb.gz`. El visor lo descomprime en el navegador y reconoce también el contenido ya descomprimido por el servidor.
3. Abre la dirección del sitio. Busca **WD-40**. Deben aparecer el pasillo 3, el estante D3, el nivel N2 y, al ver la miniatura, la foto `img/61b.jpg`.

El visor usa rutas relativas y funciona en una subcarpeta. Para una prueba local, ejecuta `python -m http.server 8000` en esta carpeta y visita `http://localhost:8000/`. La apertura directa por doble clic no permite cargar los datos con normalidad. No se necesitan compilación ni dependencias externas.

Antes de publicar, revisa quién tendrá acceso. Las imágenes y el catálogo de un sitio público se pueden descargar aunque no estén visibles al inicio. El CSV y este documento se pueden conservar fuera del sitio.

## Operación

- Toca un estante o elige su número en el panel. Usa un dedo para girar, dos para acercar o alejar. En planta, arrastra para desplazar la vista.
- Busca por nombre, alias o ubicación. También se admiten códigos sin guiones. Usa las flechas para recorrer coincidencias. Verde indica el pasillo, azul el estante y naranja el nivel.
- En móvil, **Ocultar panel** amplía la vista. **Ver panel** recupera la búsqueda. **Centrar** restablece el encuadre.
- **Ver estante** aísla la posición. **Planta** muestra su relación con el ingreso. **Recorrido** permite avanzar por el pasillo.
- Si falla una imagen, aparece «Foto no disponible». Si no se puede iniciar WebGL 2 o leer el modelo, la búsqueda conserva un plano y un alzado de referencia.

## Cambios habituales

Edita `data.json` en UTF-8. Conserva las comillas dobles y evita comas después del último elemento de cada lista.

### Productos

Cada elemento de `products` apunta a un estante existente. Ejemplo del catálogo:

```json
{
  "id": "P3-D3",
  "ls": [2],
  "photo": "img/61b.jpg",
  "title": "Lubricante WD-40",
  "alias": "wd40 aceite multiuso"
}
```

Para reubicar un producto, cambia `id`, `ls` y `photo`. Si desconoces el nivel, usa `[]`. Para varios niveles, usa por ejemplo `[3, 2]`. Puedes añadir un campo opcional `sku` de texto. Las ubicaciones deben existir en `racks`. Si el título, alias o ubicación cambia, basta actualizar el JSON y cualquier imagen nueva.

### Estantes y fotografías

- En `racks`, los grupos de `refs` siguen el orden de `levels`. Por ejemplo, para `[2, 1]`, el primer grupo pertenece a N2 y el segundo a N1. Un grupo admite varias fotos. En los tres estantes sin numeración se usa un grupo general.
- `photos` contiene las rutas de los pasillos, la oficina, el ingreso, el croquis y la vista de respaldo. Para actualizar una foto manteniendo su ruta y formato, sustituye solo ese archivo. Para cambiar de nombre o extensión, actualiza las referencias correspondientes en el JSON. Respeta mayúsculas y minúsculas.
- `Inventario_imagenes.csv` relaciona cada archivo con su procedencia. Los nombres como `61b.jpg` corresponden a imágenes extraídas de la página 61 del PDF. Las versiones web conservan los bytes del visor anterior. El inventario es una copia de referencia y no interviene en la carga.
- Las posiciones físicas, medidas, identificadores de malla y límites de los niveles corresponden al modelo comprimido. Si cambia la estructura física, actualiza la geometría y sus datos de manera coordinada. P1-I6A y P1-I6B distinguen dos registros del estante 6 del PDF. P4-T representa el frente transversal.

## Código

`js/catalogo.js` gestiona las búsquedas, las fotos y el encuadre. `js/modelo.js` dibuja el modelo y detecta el estante seleccionado. `js/controles.js` inicia la aplicación, carga los datos y gestiona los gestos. Los tres se ejecutan en el orden indicado en el HTML. Los estilos viven en `visor.css`.
