# Iros · landing

Spanish-language landing page and Business workspace built with Flask, the local Flask-OSBI extension, Inter, and Three.js. Frontend bundles are included in `static/vendor`, so running Flask does not require Node. OSBI serves its fonts, CSS, and runtime through Flask.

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
- Layout y componentes con utilidades OSBI v1; navegación Drawer, botones, tarjetas, Tabs y Accordion. Las únicas extensiones CSS corresponden a la marca, la escena y sus anclas.
- Pausa del movimiento y respeto por `prefers-reduced-motion`, que muestra la confirmación como escena estática. El renderer se detiene fuera de pantalla y con la pestaña oculta; hay una alternativa CSS de la tienda y los dos celulares si no existe WebGL.
- Demo local con cantidades, total, QR ilustrativo, vista de cliente, confirmación simulada y reinicio.
- Selector Roni/Eliot con Tabs de OSBI, navegación por teclado y Drawer móvil con aislamiento de foco. El runtime Flask inicializa el acordeón OSBI.
- Layout adaptable a móvil, tablet y escritorio.
- Roni in Business: Gemini Live through Firebase AI Logic, Spanish greetings and spoken responses, microphone input, and text input. The conversation has no tools or catalog access.

## Connect Roni voice

1. In Firebase Console, open **AI Logic**, complete **Gemini Developer API** setup, and enable the APIs requested by the setup wizard. This integration does not need a Gemini API key in the browser or a service account.
2. Copy `.env.example` to `.env` only if it does not exist. Preserve existing variables and set `FIREBASE_API_KEY`, `FIREBASE_PROJECT_ID`, and `FIREBASE_APP_ID` from your Firebase Web App configuration. Flask also loads this file when running `python app.py`.
3. For development, open `http://localhost:5001/business` or `http://127.0.0.1:5001/business`. App Check debug mode is enabled only on these hosts, unless `FIREBASE_APP_CHECK_DEBUG=false`.
4. Click **Conectar a Roni** (Connect Roni). The browser console prints an **App Check debug token**. Register it in **Firebase Console → App Check → your Web App → Manage debug tokens**. Treat this token as a credential and never commit it. Reload Business and reconnect. App Check must be enabled for Firebase AI Logic.
5. Click **Iniciar voz** (Start voice) and allow microphone access. Roni immediately introduces herself in Spanish. Speak or press Enter in the command bar to send a message; responses use the `Kore` voice. **Terminar voz** (End voice) stops the microphone and closes the session.

Starting takes two clicks to preserve the browser user gesture required for audio playback. Cancellation also works while connecting or waiting for microphone permission. Hiding the tab, navigating, or reloading closes the session. A connected session that has not started audio expires after one minute. Audio is sent to Google while voice is active. The application does not record audio or save conversations.

For deployment, use HTTPS, register the app with **reCAPTCHA Enterprise** in App Check, and set `FIREBASE_APP_CHECK_SITE_KEY`. Debug mode is never enabled on remote domains. Set `FIREBASE_LIVE_MODEL` to select a compatible model; the default is `gemini-3.1-flash-live-preview`. Roni cannot execute product CRUD in this release.

Documentation: [Gemini Live with Firebase AI Logic](https://firebase.google.com/docs/ai-logic/live-api), [App Check development setup](https://firebase.google.com/docs/app-check/web/debug-provider), and [reCAPTCHA Enterprise](https://firebase.google.com/docs/app-check/web/recaptcha-enterprise-provider).

Live voice uses cloud inference. The local hybrid inference feature required by [#BuildHybridAI](https://firebasehybridaihackathon.devpost.com/) remains future work; voice alone does not complete that requirement.

Rebuilding the voice bundle requires Node **24.12 or later**, as specified by the current Firebase modules:

```powershell
npm ci
npm run build:voice
npm run test:voice
.\.venv\Scripts\python.exe -m unittest discover -s tests -p 'test_*.py'
```

Only the official `@firebase/app`, `@firebase/app-check`, and `@firebase/ai` modules are installed, with pinned versions. The local bundle includes license notices. Firebase is not loaded from a CDN. `/business/voice-config` exposes only public Web App settings, never cookies, session secrets, or administrator credentials.

## Límites del prototipo

Business opens the inventory dashboard with sample products, activity, and a sales chart. My Store, Sales, and Settings contain example views. Checkout simulates a cart, payment provider, illustrative QR, and approval or rejection with local stock; Streak and Privacy remain pending. Roni provides Firebase voice conversation after AI Logic and App Check are configured. Authentication, persistence, and AI product CRUD are not implemented. Catalog changes affect only the current page. See [change-log.md](../change-log.md) for scope. Personal is still in preparation. No real payments are processed.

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
- Los archivos GSAP y ScrollTrigger heredados conservan sus licencias, pero el landing ya no los carga.
- Las versiones de los scripts están fijadas y se descargaron de los paquetes de npm mediante jsDelivr. No se realizan solicitudes a ese CDN al visitar la landing.

La carga completa de utilidades OSBI se conserva de acuerdo con la extensión. Flask-OSBI negocia gzip para reducir la transferencia; su tamaño de CSS debe revisarse antes de una publicación comercial.

## Cambios y verificación

Las decisiones de UX/UI, las referencias citadas, las excepciones de CSS y la verificación actual están documentadas en [change-log.md](../change-log.md).
