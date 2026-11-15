# Iros · landing

Landing en español construida con Flask, la extensión local Flask-OSBI, Inter, GSAP y Three.js. No requiere Node ni una compilación del frontend. Los scripts de animación están incluidos en `static/vendor`; OSBI sirve sus fuentes, CSS y runtime desde Flask.

## Ejecutar en Windows

Desde `iros_web`:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade "setuptools>=77" wheel
.\.venv\Scripts\python.exe -m pip install "C:\dev\osbi-v1"
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m flask --app app run --host 127.0.0.1 --port 5001
```

Abre <http://127.0.0.1:5001>. Si OSBI se encuentra en otra carpeta, usa su ruta en el comando de instalación. Es una dependencia local; `flask-osbi==0.1.0` debe quedar instalado antes de resolver `requirements.txt`.

El entorno `.venv` preparado durante la implementación ya incluye OSBI. Para arrancar con ese entorno basta con el último comando. La instalación se realizó desde una copia de compilación en `.build/osbi` para no modificar el repositorio original de OSBI.

## Qué incluye

- Navbar flotante y compacto, con el nombre IROS en mayúsculas.
- Hero compacto con una tienda de Three.js a todo el ancho, detrás del contenido. La acción se concentra a la derecha en escritorio para mantener el texto legible.
- Escena silenciosa en primera persona de 25 segundos: entrada, selección de productos, pedido por voz a Roni, presentación y escaneo del QR, y confirmación simultánea en ambos celulares. Geometría e interfaces procedurales, sin modelos, videos ni recursos externos.
- GSAP y ScrollTrigger para entradas y transiciones, sin sustituir el desplazamiento nativo.
- Pausa del movimiento y respeto por `prefers-reduced-motion`, que muestra la confirmación como escena estática. El renderer se detiene fuera de pantalla y con la pestaña oculta; hay una alternativa CSS de la tienda y los dos celulares si no existe WebGL.
- Demo local con cantidades, total, QR ilustrativo, vista de cliente, confirmación simulada y reinicio.
- Selector accesible de Roni/Eliot, menú móvil y acordeón con el runtime de OSBI.
- Layout adaptable a móvil, tablet y escritorio.

## Límites del prototipo

La landing no implementa autenticación, inferencia de IA, Firebase ni Google Pay. La demo no envía datos ni procesa dinero; el QR está identificado como ilustrativo y no sirve para pagar. Las conversaciones, productos y comercios son ejemplos. Las funciones proyectadas se describen en `../docs/IROS_VIABILIDAD.md`.

## Dirección visual y referencias

Una identidad propia: marfil, coral, verde suave y tipografía Inter, con composiciones editoriales y una tienda simplificada que explica cómo Iros conecta a clientes y negocios.

- [Resend](https://resend.com/home): presencia de un objeto 3D en el hero y jerarquía del mensaje.
- [Lusion](https://lusion.co/): materiales, luz e interacción como parte de la identidad.
- [Linear](https://linear.app/): narrativa de producto y claridad de las demostraciones.
- [Ramp](https://ramp.com/): lenguaje centrado en el trabajo cotidiano.

Las referencias no aportan imágenes, modelos, código ni afirmaciones comerciales a Iros. La escena y los gráficos de interfaz se construyeron para este proyecto.

## Dependencias de terceros

- OSBI 0.1.0 desde la carpeta local indicada por el usuario; Inter y su licencia se sirven con OSBI.
- Three.js 0.180.0: licencia MIT incluida en `static/vendor/THREE-LICENSE.txt`.
- GSAP y ScrollTrigger 3.13.0: mantienen sus cabeceras de licencia; [licencia oficial de GSAP](https://gsap.com/standard-license/).
- Las versiones de los scripts están fijadas y se descargaron de los paquetes de npm mediante jsDelivr. No se realizan solicitudes a ese CDN al visitar la landing.

La carga completa de utilidades OSBI se conserva de acuerdo con la extensión. Flask-OSBI negocia gzip para reducir la transferencia; su tamaño de CSS debe revisarse antes de una publicación comercial.

## Verificación realizada

- Flask/Jinja: página principal y `/health` correctos; recursos locales, fuente Inter y compresión gzip de OSBI verificados.
- Sintaxis de ambos scripts comprobada con Node.
- Escena Three.js revisada en navegador: entrada, productos, pedido a Roni, QR y confirmación en ambos celulares; sin errores ni advertencias en la revisión final.
- Layouts revisados con viewports de 320, 390, 780 y 1440 píxeles; sin desbordamiento horizontal en la revisión final.
- Carrito vacío bloqueado, total de dos cafés y un croissant de $190.00, recorrido completo y reinicio comprobados.
- Selector Roni/Eliot, navegación de pestañas con flechas, acordeón OSBI, pausa de movimiento y menú móvil con cierre mediante Escape comprobados.

La revisión a distintos tamaños se realizó con el navegador local; no sustituye una prueba en dispositivos físicos ni una auditoría completa de accesibilidad o rendimiento.
