# Iros · landing

PayPal Sandbox payments, five-digit order codes, and confirmed sales and purchase histories are documented in [PAYMENTS.md](PAYMENTS.md).

Spanish-language landing page and Business workspace built with Flask, the local Flask-OSBI extension, Inter, and Three.js. Frontend bundles are included in `static/vendor`, so running Flask does not require Node. OSBI serves its fonts, CSS, and runtime through Flask.

## Test payments with Docker and HTTPS

On Windows, start Docker Desktop with Linux containers, install `mkcert`, and
connect your computer and phone to the same network. Create `iros_web/.env` from
`.env.example` if needed. Run this command from the repository root:

```powershell
.\iros_web\scripts\start-docker.ps1 -TrustCertificate
```

The terminal prints the URL for both devices.
Docker publishes HTTPS on the selected IPv4 address. IROS uses that origin for PayPal returns and browser access. If your computer has
several interfaces, use `-LanAddress` with the Wi-Fi or Ethernet address shown by
`ipconfig`. If the launcher cannot find a LAN interface, it prints a warning and
serves the app at `https://localhost:8443/` for testing on that computer.

Confirm the Windows certificate prompt the first time you use
`-TrustCertificate`. You can omit the flag on later runs. Transfer the public CA
certificate at `iros_web/.build/https/iros-local-ca.crt` to your phone. On Android,
install it as a CA certificate. On iPhone, install the profile and enable full
trust under **Settings → General → About → Certificate Trust Settings**. Open
the HTTPS URL on the phone. Keep
the private keys on the development computer.
[mkcert](https://github.com/FiloSottile/mkcert#mobile-devices) ·
[Apple](https://support.apple.com/en-us/102390)

See [PAYMENTS.md](PAYMENTS.md#test-paypal-sandbox-from-two-devices) to configure PayPal and enable Firebase in both browsers.

Rerun the launcher if the IP address changes. It issues a new certificate under
the same CA. A DHCP reservation can
keep the URL stable for repeated tests. If the computer can open the URL but the
phone cannot, check that your network allows devices to communicate and that
Windows Firewall allows TCP on the HTTPS port for your private network. Use
`-Port` to change the default port `8443`. If `iros_web/.build/osbi` is missing,
use `-OsbiPath` to point to the Flask-OSBI package containing `pyproject.toml`.

Test data is stored in `iros_web/instance`. To stop the containers, run this
command from `iros_web`:

```powershell
docker compose --env-file .build/https/compose.env down
```

## Run Flask directly on Windows

Run this command from the repository root:

```powershell
.\iros_web\scripts\start.ps1
```

The launcher prints the LAN URL first for phones and other devices on the same network, followed by `http://localhost:5001/` for this computer. Flask reloads code and templates during development with the interactive debugger disabled. Use `-Port 5002` to select another port.

To set up the virtual environment, run these commands from `iros_web`. Replace the example path with your local Flask-OSBI checkout.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade "setuptools>=77" wheel
.\.venv\Scripts\python.exe -m pip install "C:\path\to\osbi-v1"
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

## Qué incluye

- Navbar flotante y compacto, con el nombre IROS en mayúsculas.
- Hero compacto con una tienda de Three.js a todo el ancho, detrás del contenido. La acción se concentra a la derecha en escritorio para mantener el texto legible.
- Escena silenciosa en primera persona de 25 segundos: entrada, selección de productos, pedido por voz a Roni, presentación e ingreso del código, y confirmación simultánea en ambos celulares. Geometría e interfaces procedurales, sin modelos, videos ni recursos externos.
- Layout y componentes con utilidades OSBI v1; navegación Drawer, botones, tarjetas, Tabs y Accordion. Las únicas extensiones CSS corresponden a la marca, la escena y sus anclas.
- Pausa del movimiento y respeto por `prefers-reduced-motion`, que muestra la confirmación como escena estática. El renderer se detiene fuera de pantalla y con la pestaña oculta; hay una alternativa CSS de la tienda y los dos celulares si no existe WebGL.
- Demo local con cantidades, total, código de ejemplo, vista de cliente, confirmación simulada y reinicio.
- Selector Roni/Eliot con Tabs de OSBI, navegación por teclado y Drawer móvil con aislamiento de foco. El runtime Flask inicializa el acordeón OSBI.
- Layout adaptable a móvil, tablet y escritorio.
- Roni in Business: Gemini Live through Firebase AI Logic, Spanish greetings and spoken responses, microphone input, and text input. Roni can query the signed-in seller's Firestore catalog through a read-only server tool.

## Authenticated product catalog

Product proposals can now be confirmed and saved to Cloud Firestore. The first MVP has **one owner per store**: a signed-in user's Firebase UID is their store ID, and product documents live at `stores/{uid}/products/{SKU}`. This is not a multi-employee membership system yet. The model receives only the written instruction, never account credentials or the full catalog. Application code resolves the target from the owner's actual snapshot and validates the operation; Firestore rules independently enforce ownership, field types, allowed fields, integer prices in cents, stock bounds and revision increments.

The current development project now has its default Standard/Native Firestore database in **us-central1 (Iowa)** and the included owner-only rules deployed. Google sign-in is enabled and `localhost` is authorized. Use `http://localhost:5001/business` for the real-account test; `127.0.0.1` is not currently an authorized Authentication domain. For another project, complete this setup:

1. In **Firebase Console → Authentication → Sign-in method**, enable **Google** and select the support email requested by Firebase. In **Settings → Authorized domains**, add the localhost host you use if it is not already allowed. `FIREBASE_AUTH_DOMAIN` in `.env` must be the Web App's Firebase authentication domain.
2. Create the project's **Cloud Firestore default database**, using Standard edition / Native mode. Keep access restricted; do not use open test rules.
3. Review `firestore.rules` and deploy it to the intended Firebase project. From `iros_web`, run `firebase deploy --only firestore:rules --project YOUR_PROJECT_ID`. If the project already has other Firestore collections, merge the product rules into its existing policy first: this file grants only the catalog path and denies everything else. No cloud rules are deployed automatically by the app.
4. From the landing page, open **Ingresar → Business** and choose **Iniciar sesión con Google**. Flask verifies the Firebase ID token before serving any Business dashboard page. A direct link opens the requested section after sign-in. An active Google session in Personal also works for Business. **Cerrar sesión** returns to the Business sign-in page. A new account starts with an empty catalog and needs a store name entered by the owner.
5. Enter an instruction in **Escribe a Roni** in the right sidebar, review the result and click **Crear producto**, **Guardar cambios**, or **Confirmar eliminación**. **Descartar** never writes to Firestore. The same panel contains the voice controls and product proposals. On smaller screens, open it with **Roni** in the header.

Examples:

- `Crea un café americano a 45 pesos con 20 unidades` → review the generated SKU and default category, then create.
- `Consulta todos mis productos` → display actual catalog records without a write.
- `Cambia el precio del producto con SKU CAFE a 50 pesos` → review before/after, then save.
- `Cambia el nombre del producto con SKU CAFE a Café grande` → preserve the SKU while renaming.
- `Elimina el producto con SKU CAFE` → confirm archival. The record remains with `deleted: true` and disappears from catalog and checkout. Restore/archive management is future work.

Target resolution uses exact SKU or accent-insensitive full name, never an automatic fuzzy match. Ambiguous names require a SKU. Updates carry the observed revision; confirmation rejects stale local snapshots, and server rules reject a concurrent stale write. New SKUs cannot overwrite existing or archived products. Clicks on the quantity controls use the same validated write path.

The UI distinguishes pending writes from cloud confirmation. Firestore's in-memory cache can queue writes while the page remains open, and browser disk persistence is disabled. Do not close a tab with pending writes: the app warns before leaving and prevents sign-out until they settle. Server rejection rolls back the optimistic snapshot. Authentication uses Firebase's browser session persistence. Initial cloud setup, first sign-in and loading the catalog require connectivity.

For deployments with multiple Flask workers or replicas, set the same random `IROS_SESSION_SECRET` on each instance. A local process generates a temporary signing key when this variable is empty.

Inicio, Mi tienda and Cobrar receive the same authenticated catalog snapshots. Signing out clears the displayed products. Checkout now creates server-priced orders and five-digit codes for PayPal Sandbox. Verified captures populate seller and customer histories. A material catalog change clears an unsubmitted cart. Inventory reservation and Firestore stock deduction remain future backend work; this version requires manual inventory adjustments. See PAYMENTS.md for configuration and acceptance.

Tests:

```powershell
npm run test:catalog
npm run test:catalog-ui
npm run test:nano
npm run test:voice
.\.venv\Scripts\python.exe -m unittest discover -s tests -p 'test_*.py'
firebase --project demo-iros-catalog emulators:exec --only auth,firestore ".venv\Scripts\python.exe -m unittest discover -s tests -p test_catalog_rules.py"
```

The rule tests run exclusively against local Auth/Firestore emulators with a `demo-` project and fictitious accounts. They exercise ownership, rejected foreign/anonymous access, invalid values, stale revisions, archival, and rejected hard deletion. Use a Java version supported by your Firebase CLI. Node >=24.12 remains the supported build target for the AI SDK. A pinned gRPC override resolves a known transitive audit finding in Firestore's unused Node transport; the browser bundle does not use gRPC.

## Product proposals with Gemini Nano and cloud fallback

Enter an instruction in the Roni sidebar and select **Send**. The chat shows the reply, its source and a waiting indicator while the request is running. In automatic mode, an active Gemini Live voice session accepts written instructions and displays their replies as text. Otherwise, hybrid inference uses the preferences under **Settings → Roni** and labels each reply using the source reported by Firebase. The signed-in user reviews and confirms product proposals before Firestore applies them.

**Text processing** offers three modes. The selection is saved in the current browser.

- **Automatic** uses Firebase `PREFER_ON_DEVICE`. The SDK uses Nano when ready and eligible and falls back to the configured cloud model when unavailable.
- **On-device only** uses Firebase `ONLY_ON_DEVICE`. Select **Set up Nano** while online if Chrome needs to download the model.
- **Cloud only** uses Firebase `ONLY_IN_CLOUD`. `FIREBASE_TEXT_MODEL` defaults to `gemini-3.5-flash-lite` and is independent of the Live voice model.

Follow the [Firebase Chrome setup instructions](https://firebase.google.com/docs/ai-logic/hybrid/web/get-started) for on-device inference. Availability depends on the device and the selected UI language.

Keep Business open after setting up Nano while connected. Chrome can interpret a single complete product instruction offline. Reconnect before confirming the proposal so Firestore can refresh the catalog and save the approved change. The connection indicator appears under IROS Business in the desktop navigation and in the top bar on smaller screens. While the page is visible, it checks for uncached HTTPS responses from the Firebase CDN, with an independent fallback. Browser connection events trigger a new check. When the browser reports it is online, **Automatic** can still try Firebase if the probes fail.

Both routes use a constrained JSON response with the same schema. Application validation rejects unknown operations and fields, invalid numbers, negative or fractional stock, and prices with more than two decimal places. Missing fields remain missing. Treat the preview as model-generated data to review; schema validation does not establish that a product exists or that the model interpreted every instruction correctly. Written Nano proposals receive no inventory as model context and register no model execution tools; writes run only after the user confirms a validated proposal.

Run `npm run test:nano` for proposal validation tests and `npm run build:voice` to rebuild the shared browser bundle. Firebase initialization and App Check are shared with Live to preserve the existing browser debug token. Local inference is not gated by an explicit App Check token request; cloud requests remain protected by the Firebase SDK.

## Query the catalog by voice

After signing in, connect Roni from the sidebar and start the microphone. Ask `¿Qué productos tengo?`, `¿Cuánto cuesta el café americano y cuántas unidades hay?`, `¿Qué productos están agotados?`, or identify a product by SKU. The model uses `consultar_productos`; the server reads Firestore using the caller's Firebase ID token and App Check header. The owner UID comes only from the verified session, never model arguments. Firestore rules apply normally; no Admin credential or elevated catalog access is used.

Queries read current server data on demand. Only name, SKU, category, integer price in cents, currency and stock reach the model. Archived products are excluded. Name matching ignores accents/case and matches words; SKU lookup is exact. Lists return up to 20 matches (10 by default), with explicit truncation metadata. Non-SKU searches inspect at most 200 active products; larger catalogs require a more scalable search/pagination design, and Roni must disclose incomplete results. Empty results and read failures are distinct. Ambiguous results require clarification. Product text is untrusted data. Model phrasing still requires manual acceptance; the tool cannot create, edit, archive or delete products.

Tool reads run on a bounded worker so audio keeps flowing; cancelled calls are discarded. Pending writes in a browser are not spoken as committed inventory until Firestore acknowledges them. Signing out or changing accounts closes the voice session. Tests cover owner isolation using the real Firebase Auth/Firestore emulators, current values after edits, result limits and the full relay tool-response loop. A live Firebase probe validates function invocation and generated audio with fictitious product data.

## Navigation and installation

Business and Personal keep their interface and state in the same document as you navigate between sections. You can open or share section URLs directly and use the browser's Back and Forward buttons. Flask handles Business access, language changes, order URLs, and PayPal returns.

The IROS manifest lets you install the web app from a supported browser over HTTPS or on localhost. The installed app opens the IROS home page in a standalone window. The initial load requires a connection.

## Connect Roni voice

1. In Firebase Console, open **AI Logic**, complete **Gemini Developer API** setup, and enable the APIs requested by the setup wizard. This integration does not need a Gemini API key or a service-account key. Install `requirements.txt` to include the Flask WebSocket relay and public-key token verification dependencies.
2. Copy `.env.example` to `.env` only if it does not exist. Preserve existing variables and set `FIREBASE_API_KEY`, `FIREBASE_PROJECT_ID`, and `FIREBASE_APP_ID` from your Firebase Web App configuration. Flask also loads this file when running `python app.py`.
3. For development, open `http://localhost:5001/business`. App Check debug mode is enabled on localhost by default. To test from a phone, run `scripts/start.ps1` and open the LAN URL it displays. The script supplies the detected address to `FIREBASE_APP_CHECK_DEBUG_LAN_HOST`. On the landing page, expand **Firebase App Check · registrar este navegador** and copy the browser's token. Business and Personal use that same token when opened at the same address in that browser. Register it under **App Check → your web app → Manage debug tokens** in Firebase Console, then reload. Set `FIREBASE_APP_CHECK_DEBUG=false` to disable debug mode.
4. Sign in with Google, then click the **Roni card in the sidebar** to connect (open the navigation menu on mobile). The browser console prints an **App Check debug token**. Register it in **Firebase Console → App Check → your Web App → Manage debug tokens**. Treat this token as a credential and never commit it. Reload Business and reconnect. App Check must be enabled for Firebase AI Logic. Local debug tokens work independently of production attestation registration; an app may still show **Not registered** until its production provider is configured.
5. Once the card says **Toca para iniciar voz**, click it again and allow microphone access. Roni immediately introduces herself in Spanish. Speak to Roni; responses use the `Kore` voice. Click the Roni card while voice is active to stop the microphone and close the session.

Starting takes two clicks to preserve the browser user gesture required for audio playback. Clicking the card also cancels while connecting or waiting for microphone permission. Notices appear once in a bottom toast, separated from the viewport edge by 24 px plus the safe area. The toast slides in and out, closes after 12 seconds, pauses its timer on hover or focus, and supports manual dismissal. Reduced motion disables the transition. The voice session stays active across Business sections, including when using Back and Forward. Hiding the tab, leaving Business, reloading, or signing out closes the session. A connected session that has not started audio expires after one minute. Sessions end after nine minutes or when either verified token expires, whichever occurs first. Audio passes through Flask to Google while voice is active. The application does not record audio or save conversations.

**Web Live App Check compatibility:** the current Firebase Web SDK omits App Check on Live WebSockets ([upstream issue #10018](https://github.com/firebase/firebase-js-sdk/issues/10018)). Roni therefore opens `/business/voice/live` on the same origin. Its first frame carries a Firebase Auth ID token and a freshly requested App Check token. The backend checks signatures, expiry, Auth audience/issuer/UID, and App Check audience/issuer/application before opening a fixed Firebase AI Logic WebSocket with `X-Firebase-AppCheck`. Public rotating verification keys are sufficient; no administrator credential is loaded. No tokens enter URLs, logs, browser storage added by the relay, or model prompts. The server owns model, voice, system instruction and tool restrictions; only bounded text and PCM frames are accepted. Origin checks, one session per UID and eight sessions per worker limit access. These in-process limits apply per worker, not across a cluster. Authentication revocation is recognized at reconnect/token expiry, not checked continuously during an open session. The browser audio adapter handles capture at 16 kHz, 100 ms PCM packets, playback at 24 kHz and interruptions. Its capture worklet connects through a muted gain to the destination to keep the graph rendering without microphone monitoring. Nano/hybrid inference and catalog access keep their existing SDK paths.

The local Werkzeug server uses a voice-route response adapter to prevent an HTTP response from being appended after the WebSocket closes, which Chrome reports as `Invalid frame header`. The regression test inspects the raw TCP tail; a normal WebSocket client can ignore the extra HTTP bytes after reading a close frame. Relay diagnostics contain only a phase, exception class, error category and numeric close code. If voice still disconnects, check the `Roni upstream close` or `Roni relay failure` entries in the server log; never share tokens or credentials. The app does not log upstream reason strings or conversation content.

Firebase Live may return its JSON envelopes as binary WebSocket messages. The relay decodes them as UTF-8 and forwards text frames. The browser adapter also accepts Blob and ArrayBuffer data, decoding asynchronous Blob messages in wire order so audio and interruptions stay synchronized. Parsing a Blob directly as JSON previously closed the session locally with a generic connection error, despite a successful Firebase handshake. Tests assert the actual downstream frame type and exercise browser binary data; Python-only JSON parsing would conceal this mismatch because it accepts both bytes and strings.

For deployment, use HTTPS, register the app with **Fraud Defense (formerly reCAPTCHA Enterprise)** in App Check, set `FIREBASE_APP_CHECK_SITE_KEY`, and set `FIREBASE_APP_CHECK_DEBUG=false`. The hosting server/reverse proxy must support WebSocket upgrades to Flask and preserve the public request scheme/host for origin validation; configure forwarded headers only for a trusted proxy. Set `FIREBASE_LIVE_MODEL` to select a compatible model; the default is `gemini-3.1-flash-live-preview`. Roni can read products, prices and stock; voice changes produce a preview and require an explicit confirmation button; Firestore acknowledgement is reported back to the same voice session.

Documentation: [Gemini Live with Firebase AI Logic](https://firebase.google.com/docs/ai-logic/live-api), [App Check development setup](https://firebase.google.com/docs/app-check/web/debug-provider), and [reCAPTCHA Enterprise](https://firebase.google.com/docs/app-check/web/recaptcha-enterprise-provider).

Live voice uses cloud inference. Product proposals now implement the separate hybrid inference path required by [#BuildHybridAI](https://firebasehybridaihackathon.devpost.com/); the user has verified a local response in Chrome, with the SDK source label and the extracted coffee product fields visible in screenshots. Voice alone does not complete that requirement.

### Continue with local dictation after a Live disconnect

In desktop Chrome, open **Business → Settings → Roni** while online. Prepare Nano if needed and click **Prepare local dictation** to install an available speech language pack. Start Live and leave the Business tab open. If the voice connection drops, Roni shows the local conversation in its sidebar and opens the panel automatically on smaller screens. When Nano and local recognition are ready, it can transcribe new utterances and respond in text. The panel also accepts typed messages. The browser performs speech recognition locally, and Firebase AI Logic uses `ONLY_ON_DEVICE` for the reply.

Roni retains a bounded history of complete turns and the pending proposal for the current account in this tab. **Return to Gemini Live** carries that context into the next Live session. If a sentence was interrupted mid-turn, repeat that sentence. Reloading or changing accounts does not carry the conversation over.

To test, start creating a product by voice, give its name, and let Roni ask for its price and initial stock. Disconnect after that turn and give those details in local mode. Review the proposal without saving. Restore connectivity, wait for the catalog to synchronize and verify that an explicit confirmation is required before submitting to Firestore. An already submitted write is never replayed by the voice handover.

### Ask Roni about sales and appearance

Try “How much did I sell today?”, “Show my latest sale”, or “Switch to dark mode”. These requests work in Live, the writing controls, and the local conversation. Sales figures include only PayPal Sandbox orders confirmed for the signed-in seller. Date boundaries use Mexico City time. Roni can report totals and counts for today, yesterday, the current week or month, or the last 7 or 30 days, and can summarize the latest confirmed order. Sales queries need a connection to IROS. Day, Night, and System use the same saved preference as the appearance selector and can be changed without an internet connection.

Rebuilding the voice bundle requires Node **24.12 or later**, as specified by the current Firebase modules:

```powershell
npm ci
npm run build:voice
npm run test:voice
.\.venv\Scripts\python.exe -m unittest discover -s tests -p 'test_*.py'
```

The official `@firebase/app`, `@firebase/app-check`, `@firebase/ai`, `@firebase/auth`, and `@firebase/firestore` modules are installed with pinned versions; linkedom is used only for DOM tests. The local bundle includes license notices. Firebase is not loaded from a CDN. `/business/voice-config` exposes only public Web App settings, never cookies, session secrets, or administrator credentials.

## Límites del prototipo

Business starts with an empty inventory, blank store name and empty activity/sales states. Inert HTML templates supply product row designs without seeding data or briefly showing sample records. Existing Firestore records are preserved and shown after sign-in. The store-name form saves an owner-only Firestore profile at stores/{uid}; new accounts remain unnamed until an explicit save. My Store uses the authenticated catalog, Sales lists confirmed test orders, and Personal provides order code entry, order review, and purchase history. Checkout uses the seller's linked PayPal Sandbox account. Buyers confirm each order in IROS. The buyer authorizes payment in PayPal Sandbox. Streak and Privacy remain pending. Roni provides Firebase voice conversation and confirmed product operations from hybrid inference after AI Logic and App Check are configured. Google Authentication and the Firestore catalog are implemented; the current development database and rules have been deployed in Iowa; new deployments require the service setup described above. Written AI proposals can be confirmed for CRUD. Employee memberships and persistent browser offline storage remain future work. See [change-log.md](../change-log.md) for scope. The payment integration uses the PayPal Sandbox API.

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

## Confirm product changes proposed by voice

Ask Roni to create, update or delete one product. The Live model calls `preparar_cambio_producto`, which only forwards a proposal to the browser. The existing catalog validator resolves the target, validates fields and displays before/after details in the product proposal panel. Missing values and ambiguous targets must be clarified. Review the preview and click the action button to authorize the change. Saying yes to Roni does not replace that click. Delete archives the product.

The existing authenticated Firestore write path performs the operation with ownership rules and revision checks. The application sends `RESULTADO_CATALOGO` to the originating voice session only after the write promise resolves, or a rejected/discarded status when appropriate. Pending offline writes are never announced as saved. Account changes, voice disconnection and replacement proposals discard unconfirmed voice previews; an already approved write may finish after voice disconnects and its result remains visible. Stale previews cannot overwrite newer revisions. Busy written inference rejects competing voice proposals. If the voice session ends before acknowledgement, the UI retains the actual result and does not speak into another session. No Admin writes or direct model write tool is added.

Run `npm run test:voice` for confirmation lifecycle, transport and audio tests. Manual acceptance: ask for a product, verify no document exists before confirmation, confirm and hear the acknowledgement; repeat with edit/archive and discard.

Voice audio diagnostics stay in the browser as packet counters, a signal/no-signal boolean and AudioContext state. The sidebar reflects actual capture rather than permission alone. No raw audio, device identity or transcripts are logged. Missing capture for six seconds ends the session with an actionable notice. The relay drains up to 32 input frames per iteration to prevent legacy worklet packet rates from accumulating a growing queue.

## Store profile

Sign in, open **Mi tienda**, enter a name (1–80 characters) and click **Guardar**. The profile is created only by that explicit save, at `stores/{uid}`. Subsequent sign-ins and page loads restore the confirmed name to the sidebar/header. Profile changes use server timestamps and monotonically increasing revisions; rules reject foreign/anonymous access, unknown fields, malformed names, stale updates, changed creation timestamps and deletion. Product subcollections keep their existing rules and records.

The form and store identity distinguish confirmed data from pending writes. While offline, writes stay pending in this tab and navigation/logout guards apply; browser disk persistence is still not enabled. Profile loading waits for a server snapshot, so a cached absence is never treated as permission to overwrite an existing profile. Account switches clear the prior identity and unsubscribe; late callbacks cannot restore another account's name. Unsaved drafts survive product snapshot refreshes.

Use `npm run test:profile` for name validation/UI lifecycle tests, and the Firebase emulator test suite for persisted reads, revisions and account isolation. Publish the reviewed `firestore.rules` on new deployments to grant owner access to the profile document.

## Hybrid acceptance and disconnected proposals

The writing controls use the browser Firebase AI Logic SDK for hybrid inference. Online **Automático** uses `PREFER_ON_DEVICE`; **Solo local** uses `ONLY_ON_DEVICE` and **Solo nube** uses `ONLY_IN_CLOUD`. With the browser reporting offline, automatic inference uses strict local mode to avoid attempting a cloud fallback. Nano must already be downloaded. Result labels come from the actual SDK `inferenceSource`; a local mode result without an on-device source is rejected. Runtime local failures are shown rather than silently resubmitting the instruction to the cloud.

Open Business and prepare sign-in and Nano online before disconnecting. After a connected visit on HTTPS or localhost, opening IROS or Business offline shows a reconnect screen. The service worker serves a public offline notice, while account data, the dashboard and drafts stay out of its cache. Keep the original tab open to continue working with Nano and preserve pending proposals. Valid proposals are retained only in tab memory and bound to the current account. Confirmation is disabled until connectivity and a fresh Firestore snapshot return. Reconnection revalidates the proposal with current records/revisions and displays a fresh review; it never commits automatically. Click explicitly after reviewing. Account changes, discard, replacement or closing the page remove the held draft. Already submitted Firestore writes remain governed by their existing pending-write/acknowledgement flow.

Use English and a fresh demo account. Send the same command in both cases.

```text
Create a product named Americano, priced at 45 MXN, with 20 units in stock.
```

1. In a compatible desktop Chrome, set up Nano while online. Select **On-device only**, disconnect the network with the signed-in Business tab open, and send the command. Show **On this device**, the product fields and the unapplied proposal. Reconnect, wait for the catalog to sync and click **Create product**. Show **CHANGE CONFIRMED**.
2. In an online browser or profile where Roni reports Nano is unavailable, choose **Automatic** and send the same command. Use an empty demo catalog for this take. Show **In the cloud**, review the fields and click **Create product**. Show Firestore’s confirmation.
3. Keep the public YouTube video under three minutes and use English narration or subtitles. Introduce Roni as a catalog assistant, then show the offline and cloud takes. If you show checkout, label it **PayPal Sandbox** and mention that inventory adjustments are manual. See the [Devpost rules](https://firebasehybridaihackathon.devpost.com/rules) and [PayPal Sandbox setup](PAYMENTS.md#test-paypal-sandbox-from-two-devices).

Run `npm run test:hybrid`. The tests bundle the real browser SDK because the Node artifact does not provide Chrome inference, and substitute only LanguageModel/HTTP boundaries. They prove routing, strict-local network isolation, offline cases and the reported inference source; they do not prove an actual Nano model ran. DOM tests cover offline result rendering and stale account results, and catalog confirmation tests cover reconnection/fresh revisions. A separate live probe verifies automatic fallback with Firebase AI Logic/App Check using an unavailable Nano API; physical Chrome/Nano offline acceptance is recorded separately.
