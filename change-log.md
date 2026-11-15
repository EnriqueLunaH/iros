# IROS landing — Change log

## 2026-11-14 — Dropdown «Ingresar»

- Se añade «Ingresar» al navbar de desktop y móvil, con enlaces Business → `/business/access` y Personal → `/personal/access`, rutas indicadas por el usuario.
- Se utiliza el componente Dropdown documentado de OSBI, con posicionamiento mediante [Floating UI](https://floating-ui.com/): `computePosition`, `autoUpdate`, `offset`, `flip` y `shift`. Se abre al hacer clic, se cierra al pulsar Escape o fuera del panel y se coordina con el Drawer móvil. La presentación usa exclusivamente utilidades OSBI; no se añade CSS propio.
- Se instala `@floating-ui/dom` 1.7.4 en `iros_web`, con lockfile. Se empaqueta el controlador OSBI y Floating UI como módulo local en `static/vendor/osbi-dropdown.js`; el navegador no consulta un CDN. La licencia MIT se conserva en `static/vendor/FLOATING-UI-LICENSE.txt`.
- El código del controlador y sus dependencias OSBI se copia sin cambios funcionales, normalizando espacios finales. Para reproducir el bundle: `cd iros_web`, `npm ci` y `npm run build:dropdown`. El bundle queda incluido, por lo que ejecutar Flask no requiere Node.
- Se preparan páginas diferenciadas para ambos accesos, con enlaces entre ellas y vuelta al landing/demo. El inicio de sesión está expresamente identificado como no disponible; el botón de Google permanece deshabilitado y no se capturan credenciales. No se implementa ni simula una autenticación real.
- Verificación: ambas rutas y el bundle responden 200; enlaces comprobados en navegador, apertura/cierre y Escape, coordinación con Drawer y vista de 320 px sin desbordamiento. Sin errores ni advertencias de consola durante la revisión. La carpeta `osbi/` permanece excluida de Git.

## 2026-11-14 — Actualización UX/UI con OSBI v1

### Objetivo y alcance

Actualizar `iros_web` para explicar la propuesta de IROS y permitir probar una compra de ejemplo sin registro, tarjeta ni cargos. Se conserva el navbar flotante con el nombre **IROS**, el hero compacto y su escena silenciosa en primera persona. El navbar y el contenido del hero usan exactamente `w-p90 max-w-6xl mx-auto`; solo la escena y su fondo ocupan todo el viewport.

La fuente de alcance del producto es [IROS_VIABILIDAD.md](docs/IROS_VIABILIDAD.md). La landing distingue el prototipo interactivo de las capacidades propuestas: autorización del cliente mediante Google Pay, sincronización del catálogo, IA híbrida y futuras conexiones con Workspace. No se añaden integraciones, cobros ni testimonios ficticios.

### Recomendaciones aplicadas y artículos citados

- **Claridad y confianza junto a la acción:** botones con nombres concretos, instrucciones visibles para cantidades, mensaje explícito al vaciar el carrito y una sola acción principal por vista. La demo no pide datos personales innecesarios ni introduce un formulario de registro. Se aplica el criterio de instrucciones, controles claros y ayuda contextual de [Designlab — Form UI Design: A UX/UI Guide to Designing User-Friendly Forms](https://designlab.com/blog/form-ui-design-best-practices). No se añadieron campos solo para demostrar patrones de formulario.
- **Un objetivo de conversión y una narrativa coherente:** CTA principal «Probar una compra», propuesta de valor en el hero, recorrido, demo, beneficios para el negocio, asistentes, FAQ y cierre con la misma acción. Se sustituyen mensajes abstractos por beneficios y pasos concretos, siguiendo [Oliver Puente — Domina el Arte de la Landing Page: Guía Definitiva](https://oliverpuente.com/ui-ux/domina-el-arte-de-la-landing-page-guia-definitiva/). Se consultaron los extractos indexados del artículo; la lectura directa devolvió timeout. No hay métricas inventadas, urgencia artificial ni prueba social sin evidencia.
- **Revisión antes de confirmar:** controles +/−, total actualizado, resumen de comercio, cantidades e importes en las vistas de QR, cliente y resultado; acceso a editar sin perder cantidades y progreso explícito de cuatro etapas. La demo permite continuar sin cuenta. Estas decisiones adaptan al comercio presencial las recomendaciones de [Baymard Institute — Checkout UX 2026: 10 Pitfalls and Best Practices](https://baymard.com/research-articles/current-state-of-checkout-ux). No se trasladan campos de envío ni opciones de entrega que no corresponden al producto.

Estas son decisiones de diseño basadas en las referencias; no representan una mejora de conversión medida con usuarios.

### Cambios en la experiencia

1. Hero: «Tu tienda. Un QR. Y listo.», explicación del rol del negocio y del cliente, y aviso «Sin registro. Sin cargos reales» junto al CTA.
2. Navegación: tres destinos de contenido y CTA principal. Drawer móvil OSBI con cierre mediante Escape, retorno del foco y bloqueo de scroll.
3. Demo: preparar → compartir QR → revisar → confirmar. Se muestran moneda MXN, precios unitarios, cantidades, importes por producto y total. El carrito vacío bloquea la creación del QR y explica cómo continuar. Las cantidades admiten 0–9; los extremos deshabilitan el control correspondiente.
4. Resultado: se identifica como simulación; no se presenta el estado visual como prueba de un pago real. El botón de volver permite editar sin perder la compra.
5. Asistentes: paneles independientes para Roni y Eliot, con ejemplos y límites. La IA prepara propuestas; el cliente conserva la autorización del pago. Eliot consulta compras en IROS, no todo el historial de Google Wallet.
6. Alcance: el catálogo preparado puede estar disponible sin conexión; crear la orden cobrable y confirmar pagos requieren conexión. Sheets se presenta como primera integración prevista; Docs, Calendar e iOS requieren validación adicional.
7. Legibilidad: escala tipográfica, contraste de texto, foco visible y controles de cantidad de 3rem. Se elimina la animación decorativa de textos y la banda móvil continua; se conserva la escena 3D con pausa y preferencia de movimiento reducido.

### Utilidades y componentes OSBI

Se utilizaron las referencias locales `osbi/osbi-v1.md` y `osbi/components-v1.md`. La carpeta `/osbi/` está excluida de Git; no se incluye en el commit ni en GitHub.

| Patrón documentado | Aplicación |
| --- | --- |
| Navbar y Drawer | Superficie fija flotante, panel móvil, contratos `data-drawer-*` y breakpoint `lg` / `BREAKPOINTS.lg` de 64rem. No hay submenu porque el landing no lo necesita. |
| Hero | Título, explicación, CTA y medio visual; la escena 3D sustituye el medio estático. |
| Button | Botones Jinja de Flask-OSBI; enlaces semánticos para navegación, estados deshabilitados y foco visible. |
| Card grid / Product card | Recorrido, beneficios y artículos del carrito; variante horizontal adaptable mediante utilidades. |
| Tabs | Controlador OSBI para Roni/Eliot, paneles con `d-block` / `d-none`, estado seleccionado y adaptador documentado para flechas, Home, End y tabulación itinerante. |
| Accordion | Macro y runtime de Flask-OSBI para preguntas frecuentes. |

El paquete Flask instalado expone Accordion, pero no Drawer ni Tabs. Los dos controladores faltantes y sus constantes se copiaron sin cambios funcionales desde el código local (solo se normalizaron espacios al final de línea) de OSBI a `iros_web/static/vendor/osbi-components/`. No son una reimplementación de esos componentes. Se sirven como módulos locales, sin CDN, instalación de frontend ni compilación obligatoria. El adaptador de la página añade `inert` y un ciclo de foco al Drawer móvil porque su contrato documenta que el controlador no los proporciona.

Los layouts, dimensiones ordinarias, tamaños de texto, pesos, márgenes, paddings, grids, flex, bordes, radios, sombras, colores de controles y estados se expresan con utilidades OSBI. Las clases específicas del landing son hooks de comportamiento o composición, no una segunda biblioteca de utilidades. No hay atributos `style` escritos en las plantillas. Los módulos de OSBI y Three.js pueden medir y escribir estados en ejecución.

### Excepciones de CSS y sus límites

`iros_web/static/css/landing.css` reemplaza la antigua hoja de aproximadamente 2800 líneas por estas extensiones acotadas:

| Excepción | Limitación comprobada en la referencia OSBI | Solución |
| --- | --- | --- |
| Identidad de marca | Los colores RGB exactos de IROS no pertenecen a los primitivos. | Configurar las variables semánticas documentadas de OSBI: superficies, texto, bordes, primario y éxito. Se conserva el tema claro que corresponde a la escena. |
| Fondo legible del hero | No hay una familia de degradados con múltiples paradas. | Degradado que protege el texto y deja visible la acción; no define tipografía, padding ni layout de los componentes. |
| Región de cámara en móvil/tablet | Los tokens de inset no representan la posición vertical requerida por esta escena en primera persona. | Dos offsets de composición bajo 64rem para ubicar la escena debajo del texto. El layout de copy y caption sigue en utilidades. |
| Disponibilidad del renderer | Las variantes OSBI no incluyen el estado de ejecución `.is-ready`. | Mostrar canvas o alternativa estática según WebGL. |
| Anclas bajo navbar | `scroll-pb-header` llega a 5rem; el navbar, su separación superior y el foco requieren 6rem. | `scroll-padding-block-start: 6rem` en el documento. |

El QR de ejemplo es un SVG ilustrativo local; no necesita CSS de dibujo ni puede iniciar un cobro. Three.js conserva la animación procedural; no es un componente de formulario o layout que OSBI pueda reemplazar.

### Verificación

- Flask/Jinja: página y recursos locales correctos, incluidos los módulos OSBI y el QR ilustrativo. IDs únicos, referencias ARIA resueltas, tipos de botón explícitos e imágenes con alternativa de texto. Plantillas sin atributos `style`.
- Inventario de utilidades: todas las clases de presentación empleadas existen en el CSS instalado de OSBI. Las únicas clases fuera de su inventario son hooks del landing. Los cuatro archivos de los controladores OSBI coinciden con su fuente local tras normalizar espacios al final de línea.
- Sintaxis de `landing.js` y `hero.js` verificada con Node; `git diff --check` sin errores.
- Navegador: viewports de 320, 390, 780 y 1440 px, sin desbordamiento horizontal. En desktop, navbar y contenido del hero miden ambos 1152 px; el canvas ocupa los aproximadamente 1425 px disponibles del viewport, descontando la barra de scroll.
- Carrito: estado inicial $125.00; vacío $0.00 con mensaje y CTA bloqueado; dos cafés y un croissant $190.00; nueve cafés y un croissant $645.00 con incremento deshabilitado. El resumen conserva las cantidades al avanzar y volver a editar. Recorrido hasta confirmación comprobado, con el paso actual identificado mediante `aria-current`.
- Controles de cantidad y disparador móvil de 48 px de alto. Drawer: aislamiento del fondo, ciclo de foco con Shift+Tab, cierre por Escape y devolución del foco comprobados. Tabs: selección, flecha izquierda y tabulación itinerante comprobadas. Accordion: apertura de respuestas comprobada.
- Escena Three.js: confirmación en ambos celulares, pausa y reanudación verificadas. Sin advertencias ni errores de consola en la revisión final. Se conserva el tratamiento de movimiento reducido y el estado alternativo cuando WebGL no está disponible.
- Contraste calculado de los pares de texto configurados: principal 14.43:1, secundario 6.63:1, primario sobre fondo 5.25:1, texto blanco de botón 5.73:1 y error 6.32:1. Esto comprueba esos pares concretos; no es una auditoría completa de accesibilidad.
- Git: carpeta `osbi/` ignorada y sin archivos versionados. Se revisa nuevamente el contenido preparado antes del commit y del push.

Las comprobaciones no sustituyen pruebas con usuarios, dispositivos físicos ni una auditoría integral de accesibilidad o rendimiento. No se midieron conversiones ni se probaron integraciones reales de pago, IA o Firebase en este landing.
