# Iros: viabilidad y propuesta para sandbox

Investigación: 14 de noviembre de 2026. Las decisiones técnicas de este documento son propuestas; no representan integraciones ya implementadas.

## Experiencia definida por el usuario

- **Iros Business:** el vendedor administra productos con Roni, prepara la venta y genera el QR de pago.
- **Iros:** el cliente abre el lector dentro de la app, escanea el QR del vendedor, revisa la orden y paga. Eliot consulta las compras registradas en Iros y ayuda a preparar acciones.
- **Web y escritorio:** dashboards según permisos de administrador, comercio y cliente.
- Los productos se guardan primero localmente mediante la persistencia del SDK de Cloud Firestore y se sincronizan con Firebase al recuperar conexión. Todo pago del prototipo opera en sandbox.

## Resultado de la investigación

Es viable construir el flujo solicitado con **un QR de Iros que identifica una orden y Google Pay como método de pago de esa orden**. Esta es una propuesta de integración que combina el lector de Iros con el checkout documentado por Google; Google Pay no genera la orden ni el QR de Iros.

En Android, Google Pay muestra una hoja de pago sobre la app, devuelve un token y el backend lo procesa mediante un proveedor de pagos. No es necesario abrir Google Wallet como aplicación separada durante el checkout habitual. La hoja de Google y las verificaciones que correspondan siguen formando parte del flujo. [Flujo oficial de Google Pay para Android](https://developers.google.com/pay/api/android/overview).

Google Pay facilita el intercambio de información de pago y no recibe ni liquida el dinero del comercio. Iros necesita un procesador. Aunque el comprador esté en la tienda, esta propuesta usa checkout dentro de la app; no convierte el teléfono del vendedor en un lector NFC. [FAQ de Google Pay](https://developers.google.com/pay/api/web/support/faq).

Los flujos QR/UPI de Google Pay para India constituyen otra integración y no son la base de esta propuesta. [Google Pay India: pagos en aplicaciones](https://developers.google.com/pay/india/api/android/in-app-payments).

## Flujo propuesto de una venta

1. Roni ayuda al vendedor a seleccionar productos y cantidades en Iros Business.
2. El vendedor pulsa **Cobrar**. Una Cloud Function verifica el comercio y el catálogo confirmado en Cloud Firestore, calcula el total y crea una orden con sus precios congelados y vencimiento. Los cambios locales pendientes deben sincronizarse antes de incluirlos en una orden cobrable.
3. Iros Business muestra un QR con una referencia opaca a esa orden. Ejemplo conceptual: `https://<dominio-iros>/pay/<token-opaco>`.
4. El cliente lo escanea **dentro de Iros**. El lector reconoce el formato permitido y consulta la orden al backend, sin abrir un navegador.
5. Iros presenta comercio, artículos, moneda y total. El cliente pulsa el botón oficial de Google Pay y autoriza en su hoja de pago.
6. La integración con el procesador confirma el intento en sandbox. El backend recibe y verifica el resultado del proveedor, usando webhooks y consultas de conciliación cuando sea necesario.
7. El backend registra la venta una sola vez y actualiza orden, inventario e historial mediante una transacción en Cloud Firestore. Ambos dispositivos reciben el estado mediante sus listeners autorizados.

El QR no contiene tarjetas, claves, credenciales de Google ni una autorización para cobrar. El backend controla vencimiento, estado, importe e idempotencia. Un QR ya pagado no inicia otro cobro; un intento fallido admite reintento controlado. Escanear dos veces o recibir dos webhooks no debe duplicar ventas ni movimientos de inventario. Las llamadas al procesador se realizan fuera del callback de la transacción, porque Firestore puede reintentarlo; la idempotencia del proveedor y el registro de eventos procesados evitan repetir el cobro o sus efectos. [Transacciones de Firestore](https://firebase.google.com/docs/firestore/manage-data/transactions).

## Cuenta de Google y pagos automáticos

Iniciar sesión en Iros con Google, autorizar acceso a Workspace y pagar con Google Pay son capacidades distintas. Iniciar sesión no equivale a autorizar cobros futuros.

Para el MVP, Eliot puede interpretar «paga esta compra», recuperar la orden y preparar el checkout. El usuario conserva el paso de autorización de Google Pay. No se promete un pago invisible por el solo hecho de haber vinculado Google.

Google documenta cobros recurrentes gestionados mediante el procesador y sujetos a condiciones aceptadas por el usuario y reglas de las redes. Ese mecanismo requiere un diseño adicional; no debe confundirse con una autorización general para pagar órdenes arbitrarias en cualquier tienda. [Pagos recurrentes: FAQ oficial](https://developers.google.com/pay/api/faq#recurring-billing-and-subscriptions).

El historial del MVP se construye con las ventas de Iros y sus resultados del procesador. No se incluye una importación automática del historial personal completo de Google Wallet.

## Diferencias entre plataformas

| Plataforma | Pago dentro de la experiencia | IA local mediante Firebase AI Logic |
| --- | --- | --- |
| Android | Google Pay API para Android, con hoja de pago | Gemini Nano en dispositivos compatibles; nube cuando corresponda |
| iOS | Google Pay Web dentro de WKWebView tiene una receta oficial; requiere una prueba específica del flujo y sus ventanas | Apple Foundation Models en equipos con Apple Intelligence habilitado; respaldo en nube |
| Web | Google Pay Web en navegadores compatibles | Gemini Nano mediante Chrome de escritorio compatible |
| Escritorio Python/Tkinter | Dashboard y generación de QR; no asumir soporte de Google Pay o Nano dentro de Tkinter | No aparece una ruta de SDK híbrido para Python/Tkinter en las guías verificadas |

Referencias: [Google Pay con WKWebView](https://developers.google.com/pay/api/web/guides/recipes/using-ios-wkwebview), [IA híbrida Android](https://firebase.google.com/docs/ai-logic/hybrid/android/get-started), [IA híbrida Apple](https://firebase.google.com/docs/ai-logic/hybrid/ios/get-started), [IA híbrida Web](https://firebase.google.com/docs/ai-logic/hybrid/web/get-started).

La integración de WKWebView no equivale a un SDK nativo de Google Pay para iOS ni garantiza que toda autenticación se resuelva sin interacción adicional. Para login y autorización de Google deben emplearse mecanismos admitidos; Google restringe OAuth dentro de agentes embebidos. [OAuth para aplicaciones instaladas](https://developers.google.com/identity/protocols/oauth2/native-app).

## Arquitectura propuesta

```mermaid
flowchart TB
    B[Iros Business] --> L[Persistencia local del SDK de Firestore]
    L <-->|Sincronización| D[Cloud Firestore]
    B -->|Crear orden| A[Cloud Functions para Firebase / Python]
    A <--> D
    B --> Q[QR de una orden]
    Q --> C[Lector dentro de Iros]
    C --> A
    C -->|Historial y estado autorizado| D
    C -->|Solicita autorización| G[Hoja de Google Pay]
    G -->|Token de pago| C
    A -->|Procesa el pago| P[Procesador sandbox]
    P -->|Resultado verificado| A
    B --> F[Firebase AI Logic + App Check]
    C --> F
    W[Dashboard web / escritorio] --> A
    W -->|Datos autorizados| D
    W --> F
    A --> X[Sheets / Docs / Calendar]
```

El diagrama agrupa la integración con el procesador; el intercambio concreto de tokens y confirmaciones depende de su SDK. En el caso de usar directamente Google Pay API, la app envía el token a su backend para procesarlo con el proveedor.

- **Cliente móvil:** mantener Flutter como base candidata: el directorio `iros_app` contiene actualmente el proyecto inicial. Para IA híbrida, comprobar primero la cobertura real de la versión de FlutterFire elegida. Si falta una capacidad, evaluar un puente a Kotlin o Swift; no asumir que disponer de inferencia en nube implica disponer de Nano. [Interop de Flutter](https://docs.flutter.dev/platform-integration/platform-channels).
- **Web y escritorio:** priorizar dashboard web y evaluar una PWA en Chrome de escritorio. Así se reutiliza la ruta de Nano documentada para Chrome. Tkinter puede seguir siendo una opción para el dashboard, pero necesita resolver por separado su acceso a IA.
- **Datos locales:** usar la caché persistente y las escrituras pendientes del SDK de Cloud Firestore en Android, Apple y web. Android y Apple la habilitan por defecto; en web se configura explícitamente para dispositivos de confianza. La caché conserva los datos utilizados por la app, por lo que hay que preparar el catálogo necesario antes de trabajar sin conexión. No se requiere una segunda base SQLite para el MVP. [Persistencia sin conexión](https://firebase.google.com/docs/firestore/manage-data/enable-offline).
- **Datos compartidos:** Cloud Firestore como base documental para comercios, productos, membresías, órdenes, pagos e historial. Los listeners mantienen las vistas actualizadas. Las escrituras locales del catálogo muestran estado pendiente, confirmado o rechazado. Firestore resuelve cambios sobre un mismo documento con la última escritura; el inventario se gestiona mediante movimientos y transacciones del backend para evitar que una edición local sobrescriba existencias confirmadas.
- **Backend:** Cloud Functions para Firebase en Python valida permisos, totales, disponibilidad y eventos del proveedor, crea órdenes de cobro y ejecuta integraciones con Workspace. Los endpoints de la app verifican Firebase Authentication y App Check; los webhooks verifican la firma del procesador. El servidor y el procesador determinan cuándo una orden está pagada. [Cloud Functions para Firebase](https://firebase.google.com/docs/functions).
- **Identidad:** Firebase Authentication para clientes, vendedores y administradores. El UID vincula la cuenta con su perfil y sus membresías en Firestore; iniciar sesión con Google no autoriza pagos ni acceso a Workspace.
- **Permisos:** Firebase Security Rules limita el acceso directo a Firestore según UID, comercio y rol. Los clientes ven sus compras y los vendedores sus tiendas. El cliente no puede asignarse roles ni marcar órdenes como pagadas. El backend con Admin SDK aplica sus propias comprobaciones e IAM, porque sus accesos no pasan por Security Rules. Las credenciales privadas permanecen en servidor. [Condiciones de Security Rules](https://firebase.google.com/docs/firestore/security/rules-conditions).

Modelo documental inicial propuesto:

- `users/{uid}`: perfil del usuario.
- `stores/{storeId}` y `stores/{storeId}/members/{uid}`: comercio y permisos de sus integrantes.
- `stores/{storeId}/products/{productId}`: catálogo editable por los vendedores autorizados.
- `stores/{storeId}/inventoryMovements/{movementId}`: movimientos de existencias administrados por el backend.
- `orders/{orderId}` y `payments/{paymentId}`: orden, comprador, comercio, total congelado y referencia del procesador; campos financieros controlados por el backend.
- `paymentEvents/{eventId}` e `integrationJobs/{jobId}`: deduplicación de eventos y trabajos de exportación; acceso exclusivo del backend.

Las compras se consultan por comprador y las ventas por comercio, con índices y reglas que correspondan a cada consulta. Los datos necesarios para el recibo se guardan como una instantánea de la venta, para que cambios posteriores del catálogo no alteren el historial.

Para el dashboard en Python/Tkinter, la biblioteca de servidor de Firestore no ofrece la persistencia offline del SDK móvil/web. Si se mantiene ese cliente, necesitará caché propia y acceso mediante el backend; no se distribuirán credenciales de Admin SDK en la aplicación. La PWA en Chrome sigue siendo la ruta inicial propuesta para escritorio.

El catálogo y la IA local pueden seguir disponibles sin conexión una vez preparados los recursos del dispositivo. Esta propuesta exige conexión para publicar la orden de cobro, recuperar su estado y confirmar el pago. Una venta pendiente nunca se muestra como pagada porque exista un QR.

## Cómo ejecutar acciones con Roni y Eliot

Roni convierte una instrucción en una propuesta estructurada: crear, consultar, actualizar o eliminar un producto. El código de Iros valida esa propuesta, verifica el rol y ejecuta la operación mediante funciones permitidas. Eliot utiliza el mismo patrón para consultar compras y preparar pagos.

En Android, la documentación verificada admite salida JSON local, pero no ofrece function calling local equivalente al de los modelos en nube. La solución propuesta es interpretar y validar comandos estructurados en la aplicación. También documenta uso en primer plano, límites de contexto/cuotas y validación de idiomas limitada a inglés y coreano: **el español necesita evaluación propia y respaldo en nube cuando sea necesario**. [Capacidades y límites Android](https://firebase.google.com/docs/ai-logic/hybrid/android/get-started).

«Disponible mientras la app esté en uso» es un objetivo compatible con ese modelo. No conviene prometer disponibilidad ilimitada o permanente en segundo plano. Mostrar si la respuesta usa procesamiento local o nube permite demostrar el valor híbrido y comunicar qué ocurre con los datos.

## Sandbox de pagos

Propuesta inicial: Google Pay en `TEST` más un procesador en sandbox; Stripe es un candidato documentado, no una dependencia ya instalada. Firebase gestiona identidad, datos y lógica de negocio; el procesador sigue siendo necesario para los pagos.

- La configuración `TEST` no genera cargos reales. [Entorno de prueba de Google Pay](https://developers.google.com/pay/api/android/support/troubleshooting).
- La suite de tarjetas distingue tarjetas de prueba del gateway de tarjetas mock. Las mock permiten probar la hoja, pero no garantizan un cobro completo en el procesador. Stripe figura entre los gateways admitidos. [Test card suite](https://developers.google.com/pay/api/android/guides/resources/test-card-suite).
- Para la prueba con Stripe se necesita seguir su configuración de Google Pay y validar en un Android físico en una región admitida. [Google Pay con Stripe](https://docs.stripe.com/google-pay?platform=android).
- Para varios comercios con destinos de fondos separados, evaluar cuentas conectadas y el tipo de cargo. Una cuenta de Google del vendedor no define por sí sola el destino bancario. [Stripe Connect: cargos y distribución](https://docs.stripe.com/connect/charges).

Pruebas de aceptación propuestas: pago exitoso, rechazo, cancelación, QR vencido, orden modificada, doble escaneo, webhook duplicado y pérdida de conexión antes/después de la confirmación. Probar además que un cliente o vendedor de otra tienda no acceda a datos ajenos.

Para autenticación, Firestore, reglas y funciones se propone Firebase Local Emulator Suite. Las pruebas completas con Google Pay y el procesador usan sus entornos de prueba y un proyecto Firebase de desarrollo cuando requieran servicios desplegados. Desplegar Cloud Functions requiere el plan Blaze, aunque los cobros sigan siendo de prueba. [Emulator Suite](https://firebase.google.com/docs/emulator-suite), [despliegue de funciones](https://firebase.google.com/docs/functions/get-started?gen=2nd#deploy_functions).

## Google Workspace

Cloud Functions puede ejecutar integraciones después de guardar el evento de negocio en Firestore, con trabajos persistentes en `integrationJobs`, reintentos y deduplicación:

| Servicio | Uso inicial propuesto | API |
| --- | --- | --- |
| Google Sheets | Exportar inventario, ventas y cierres diarios | [Leer y escribir valores](https://developers.google.com/workspace/sheets/api/guides/values) |
| Google Docs | Generar reportes o comprobantes desde una plantilla | [Combinar datos en documentos](https://developers.google.com/workspace/docs/api/how-tos/merge) |
| Google Calendar | Programar reposiciones, entregas o recordatorios | [Crear eventos](https://developers.google.com/workspace/calendar/api/guides/create-events) |

Cada integración requiere autorización con los permisos correspondientes. Se propone comenzar con exportación hacia Workspace; permitir cambios de inventario desde Sheets exige definir después su conciliación. Una exportación fallida no revierte un pago confirmado.

## Encaje con el hackathon

Las reglas verificadas exigen Firebase AI Logic en ejecución y App Check; aceptan tokens de depuración para la entrega. Las plataformas son Web/Chrome y Android con Gemini Nano 4, o iOS con Apple Foundation Models. La arquitectura utiliza Firebase Authentication, Cloud Firestore y Cloud Functions junto con Firebase AI Logic y App Check; la demostración debe mostrar la inferencia híbrida en ejecución. [Reglas oficiales](https://firebasehybridaihackathon.devpost.com/rules).

La entrega requiere repositorio público con licencia abierta, instrucciones y video de hasta tres minutos en inglés o con subtítulos en inglés. La fecha publicada es **30 de noviembre de 2026, 14:00 PST**, equivalente a **16:00 en Ciudad de México**. [Convocatoria](https://firebasehybridaihackathon.devpost.com/).

## Alcance recomendado para la primera demostración

1. Un comercio sandbox con Firebase Authentication, catálogo local y sincronización con Cloud Firestore.
2. Roni crea y actualiza un producto mediante una propuesta validada.
3. El vendedor arma una venta y genera su QR.
4. Otro dispositivo abre Iros, escanea desde su lector y paga mediante Google Pay en sandbox.
5. Ambos dispositivos reciben el resultado; el cliente consulta su historial con Eliot.
6. La demostración muestra una acción local sin conexión y el respaldo en nube para una solicitud que lo necesite.
7. Un dashboard web permite revisar catálogo y ventas; una exportación a Sheets demuestra la integración de negocio.

La integración iOS, Docs, Calendar y una aplicación de escritorio separada pueden añadirse después de validar este recorrido completo. No se ha implementado ni probado todavía el checkout, Nano, la sincronización o las credenciales de servicios.
