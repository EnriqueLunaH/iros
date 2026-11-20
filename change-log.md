# IROS landing — Change log

## 2026-11-20 — First mobile QR purchase in the Stripe sandbox

- Use one HTTPS origin for the seller's computer and the buyer's phone. The Docker launcher displays the LAN URL and the Stripe Connect callback, and Stripe CLI webhooks use a loopback-only port.
- Show actionable Google sign-in and Firebase App Check errors while keeping browser registration and order access tied to the configured development origin.
- Fix Checkout session creation by using the payment methods enabled in the Stripe Dashboard.
- Let buyers save a test card in Stripe from Personal and pay a reviewed QR order with one tap. IROS verifies direct charges on the seller's connected account before recording the purchase. Checkout remains available when Stripe requires additional verification.

Validation: The first end-to-end phone purchase succeeded in the Stripe sandbox. Automated checks covered QR scanning, card ownership, duplicate payment attempts, Checkout fallback, and confirmed histories. A separate sandbox check verified that a saved-card payment appeared once in each test history.

## 2026-11-19 — Local network testing and Personal checkout

- Start one Flask server on Windows for both the development computer and devices on the same network. The launcher prints the LAN URL first and keeps the interactive debugger disabled.
- Copy the Firebase App Check debug token from the landing page, Business, or Personal during LAN testing. All three pages share the token when opened in the same browser at the same origin.
- Authorize the development host in Firebase Authentication for Google sign-in over the local network. If the launcher's LAN address changes, add the new host under **Authentication → Settings → Authorized domains**.
- Add a Personal dashboard with confirmed purchase counts, spending totals, the latest purchase, QR scanning, and purchase history. Clear purchase data on account changes and ignore responses from previous sessions.
- Show separate checkout and purchase-history errors. Display a Stripe request reference when available and keep open orders available for retry after a rejected Checkout request.

Verified both launcher URLs and App Check token reuse across the three pages. Confirmed Google sign-in and access to the Personal dashboard on a phone over Wi-Fi. JavaScript and Python checks passed, with six Firebase emulator tests skipped.

## 2026-11-17 — Stripe Connect test QR payments

Replace the Business payment simulation with server-priced orders and per-seller
Connect OAuth for existing Stripe accounts. Generate a QR linking to an IROS order;
Personal provides Google sign-in, camera scanning, item quantities/unit prices/line
totals, the authoritative order total and a Stripe-hosted Checkout action. Direct
charges belong to the connected seller account; no platform fee is added.

Verify Firebase identity and App Check for authenticated operations. Bind and expire
single-use OAuth states, keep secrets server-side, redact callback queries, serialize
buyer claims and reuse Stripe idempotency keys. Signed webhooks retrieve the session
under the connected account and verify amount, currency, metadata and paid status
before atomically recording the order once. Sales and purchases query the same
durable SQLite record with owner-specific access; polling displays confirmed-payment
toasts. Browser redirects and duplicate events cannot manufacture a paid order.

Support cancellation before Checkout, expiration, buyer isolation and pending states.
Persist only in the ignored instance directory. Document durable single-server
storage, HTTPS/mobile domains, Connect/webhook setup and two-account test acceptance
in iros_web/PAYMENTS.md. This first version is test-only: live keys are rejected,
inventory is checked at order creation but not reserved or decremented, and real
Stripe/camera acceptance awaits the user's sandbox configuration. No credentials
were requested in chat, committed, or used to make payments.

Validation: seven payment backend tests cover prices, authentication, OAuth ownership,
buyer claims, cancellation, expiration, signatures, amount mismatches, unpaid events,
replays, histories and untrusted return URLs. Thirteen catalog/QR UI tests cover the
actual encoder/decoder round-trip and a seller's server-confirmed payment flow.
Thirty-seven voice regressions pass; the Python suite passes 31 tests with six
emulator-dependent tests skipped. Browser inspection verifies the new Personal view.

## 2026-11-17 — Product editing dialog

Open a native modal from each product's Edit action, populated with the selected name, category, price and stock. Keep the generated SKU read-only and preserve product identity in Firestore. Save through the existing authenticated catalog path with validation, revision checks, duplicate-submit protection and acknowledgement before closing. Preserve entered values after a rejected write and close the editor when the account changes.

Add five DOM regression tests for opening/canceling, saving, failures/retry, invalid or stale data and account isolation. All ten catalog DOM tests and seven catalog domain tests pass. Verify the modal in the signed-in browser with the existing product without saving changes. Restart the local server to clear its cached pre-dialog template; document template/code reloading with the interactive debugger disabled.

## 2026-11-17 — Hybrid inference and disconnected proposal review

Extract hybrid interpretation into a shared, testable browser-SDK adapter. Keep prefer-device automatic mode online and use strict local inference for automatic mode while the browser reports offline. Solo local never resubmits a failed instruction to the cloud; unavailable/downloadable offline models produce actionable errors. Derive the source label from the actual SDK response and reject a non-local source in strict-local mode. Add a connectivity indicator and discard late inference results when the account changes.

Retain validated proposals in tab memory when Firestore is disconnected or not ready. Disable confirmation until the same account has connectivity and a fresh catalog snapshot. Reconnection re-resolves targets and rebuilds before/after details from current revisions, without applying writes. Require another explicit click; discard, replacement and account changes clear drafts. Remove duplicate awaiting-confirmation voice reports. App-shell caching, offline reload and disk persistence remain outside this implementation; the page must be prepared online and kept open.

Validation uses the real Firebase browser SDK with stubbed Chrome LanguageModel/HTTP boundaries, not the Node artifact that omits device inference. Cover strict-local zero-generation-network behavior, local errors, auto local/cloud routing, unavailable offline models, source reporting, retained drafts, refreshed revisions and account isolation. A separate live Firebase AI Logic probe with temporary App Check and unavailable Nano returned `in_cloud` with a valid coffee proposal (45 MXN, 20 units); no product was written and temporary diagnostic credentials were not printed or saved. Actual Nano execution without network on the user's Chrome remains a separate manual acceptance check. Document the reproducible acceptance sequence in README.

Validation totals: 61 distinct JavaScript checks passed: 16 hybrid/schema/UI, 37 voice/animation/confirmation, five catalog DOM and three profile tests. Include a pre-generation strict-local guard when Chrome's LanguageModel API is absent; checking the returned source alone would be too late to prevent network inference. The user confirmed actual offline Chrome execution with “Respondió Nano · Local” and a visible proposal. The subsequent manual acceptance below confirms reconnection and an explicit real-account save. Rebuilt the browser bundle while preserving the pending profile/Lottie changes. No new cloud rules or product writes are needed for this step.

Manual acceptance completed: the user confirmed “Respondió Nano · Local” with Network Offline, recovered the proposal after restoring connectivity, and verified the product in Products after explicitly clicking Crear producto. The user clarified that saving did not happen automatically. This validates offline device inference, in-tab draft recovery, fresh review and confirmed persistence on the actual account. Cloud fallback was independently verified against Firebase AI Logic as described above.

## 2026-11-17 — Persistent owner-scoped store profile

Replace the temporary store-name preview with an explicitly saved Firestore profile at `stores/{uid}`. Subscribe to the authenticated owner's profile alongside the catalog, restore the confirmed name/header/avatar on reload and sign-in, and clear/unsubscribe on account changes. No profile is created automatically and existing product subcollections remain untouched. Names are trimmed, bounded to 80 characters and validated before saving. Writes use server timestamps and revision checks; pending writes do not become confirmed identity, navigation/logout guards include profile changes, and unsaved drafts survive unrelated catalog refreshes.

Add owner-only profile rules with a strict schema, immutable creation time, increasing revision and deletion denial. Preserve the existing product rules. Read the deployed rules before publishing and confirm they match the reviewed baseline. Test against the actual local Firebase Auth/Firestore emulators: save/read/rename, foreign and anonymous denial, stale versions, invalid names and extra fields. JavaScript tests cover missing profiles, reload restoration, account switches, draft retention and rejected writes. Existing voice/confirmation/animation and catalog DOM checks pass. Preserve the user's pending Lottie work when rebuilding the shared bundle. Document setup and acceptance steps in README.

Validation: 48 distinct checks passed (34 voice/animation/confirmation, three profile, five catalog DOM and six emulator integration tests). Published the reviewed Firestore rules to the existing development project after the baseline comparison. No store profile or user catalog record was created or modified during deployment; manual sign-in/save/reload acceptance with the user's account remains pending.

## 2026-11-16 — Lottie local sincronizado con las respuestas de Roni

Se mueve el `bar-loader.json` proporcionado por el usuario a `iros_web/static/animations/bar-loader.json`, sin modificar sus bytes. Reemplaza las ondas estáticas del sidebar con las cuatro barras del Lottie; se recortan únicamente sus márgenes transparentes mediante el viewBox del reproductor. Se conserva el flujo de audio ya aceptado: captura a 16 kHz en paquetes de 100 ms, micrófono silenciado hacia los altavoces y respuestas PCM a 24 kHz programadas en la misma cola.

La animación se controla desde los nodos de salida que reproducen las respuestas, sin vincularla a la conexión, al texto generado ni a la señal del micrófono. Arranca al iniciar la reproducción, continúa entre fragmentos encolados y vuelve al primer cuadro cuando termina el último nodo. El aviso `turnComplete` del servidor no la detiene antes de que termine el audio pendiente. Interrupción, desconexión, fallo del micrófono o cierre detienen los nodos y el indicador; la suspensión del AudioContext pausa la animación. Se conserva el cierre existente al ocultar la página, salir o cambiar de cuenta.

`prefers-reduced-motion: reduce` mantiene un cuadro estático, también si la preferencia cambia durante una respuesta; el texto «Roni está hablando» sigue indicando la reproducción. Se evita movimiento con el documento oculto y autoplay durante la carga. Una descarga tardía usa el estado más reciente; un error del JSON o del renderer conserva un respaldo estático y no interrumpe el audio. Las plantillas antiguas en caché sin los nuevos elementos conservan sus controles de voz. El Lottie es decorativo y queda fuera del árbol accesible; el texto de reproducción forma parte de la descripción del botón.

Procedencia y licencia verificadas el 16 de noviembre de 2026 en la [ficha gratuita de IconScout, recurso 6280588](https://iconscout.com/free-lottie-animation/free-bar-loader-animation_6280588): ofrece JSON gratuito y enlaza la [licencia Digital](https://iconscout.com/licenses#iconscout). La ficha publica el recurso como **Lemon Studio**; el JSON conserva **Sean Geoffrey Caare** como autor en sus metadatos. Se añade crédito visible con enlace al original, conforme a la [guía de atribución para recursos gratuitos](https://help.iconscout.com/how-can-i-give-attribution-to-the-assets-i-am-using). La licencia permite uso digital en sitios y aplicaciones, con restricciones de redistribución del recurso y de sus fuentes: el JSON queda local, excluido de Git, y no se relicencia como MIT. `static/animations/README.md` registra licencia, autores, hash y colocación en otros entornos. Sin el archivo, permanece el respaldo estático.

Se fija `lottie-web` 5.13.0 (MIT) en npm y se integra su versión ligera en el bundle servido localmente, con licencia conservada en `static/vendor/LOTTIE-WEB-LICENSE.txt`. No hay CDN, imágenes externas, evaluación de expresiones de After Effects, telemetría nueva ni grabaciones. El script `scripts/build-voice.mjs` reproduce el bundle y normaliza el espacio final de comentarios sin alterar los textos multilínea de las dependencias. No se envían credenciales a IconScout ni se suben archivos, y las pruebas de navegador usan PCM sintético local sin micrófono real, Firebase ni catálogo de usuario.

Verificación: **34 pruebas JavaScript** de voz y animación, **5 pruebas de UI del catálogo** y **24 pruebas Python** de voz/configuración/catálogo pasan. Cubren cola de reproducción, final natural, `turnComplete`, interrupción y eventos tardíos, desconexión, suspensión/reanudación, fallo de captura, fallo del renderer y movimiento reducido inicial/dinámico. Las pruebas Python que requieren sockets se ejecutan fuera de la restricción de red local del sandbox. En navegador se comprueban el render del JSON con cuatro barras, desaparición del respaldo, movimiento durante PCM real de prueba, fin natural, interrupción, desconexión y cuadro estático con movimiento reducido; al desactivarlo vuelve el movimiento. Sin errores ni advertencias de consola en esa vista de prueba. Se reconstruye el bundle; no se repite una conversación real con Firebase ni se usa el micrófono del usuario.

## 2026-11-16 — User-confirmed microphone and voice playback fix

The user confirmed that the audio changes work correctly on their device after retrying Roni. This completes manual acceptance of the capture/playback fix described below, alongside the 46 passing automated checks and the live audio-only probe. Publish the packet batching, explicit browser audio graph, local signal indicators, regression tests and documentation. Keep local diagnostics, generated test speech, environment configuration and credentials excluded from the repository.

## 2026-11-16 — Investigate silent voice sessions and microphone transport latency

Investigated the user's active-session indicator without audible responses or apparent microphone recognition. The indicator previously meant that permission/audio setup returned, not that samples were being captured or played. Inspected the installed SDK: its worklet emits a packet per 128-sample render quantum (about 375 packets/second at 48 kHz), while the relay waited for upstream output after forwarding each packet. A regression with 750 tiny packets detects the old one-packet loop's multi-second backlog and passes with bounded batch draining. Earlier live probes used text plus silent PCM, so they did not validate spoken input.

Replace the browser audio helper with an explicit audio graph: microphone, capture worklet, muted gain and destination. Request a 16 kHz AudioContext, aggregate into 100 ms/1600-sample PCM packets, preserve 24 kHz output scheduling and interruption handling, enable echo cancellation/noise suppression, and release tracks/context/object URLs on stop or failure. Avoid monitoring the microphone through speakers. This also removes reliance on the SDK's disconnected capture worklet output. The sidebar now reflects actual packet capture, signal detection and context state; missing/stalled capture fails visibly after six seconds. These diagnostics remain local, without recording audio or device identifiers.

Validation: 22 JavaScript voice tests and 24 Python voice/config/catalog tests pass, including the actual worklet aggregation, graph connections, output scheduling, cleanup and relay overload regression. A 24-second live audio-only probe using generated synthetic speech and no text instruction produced one matching creation proposal and 46 audio parts without a session error; no product was approved or written. Diagnostic account verification was isolated and test attestation was temporary; production authentication was unchanged. The user subsequently confirmed the correction works on their device. Rebuilt the bundle and refreshed the local server after checks.

## 2026-11-16 — Voice product proposals with explicit confirmation

Add `preparar_cambio_producto` to Live alongside read-only queries. It only forwards one proposal to the signed-in browser and tells the model that review is pending. The shared catalog UI validates/resolves the product and shows create, before/after edit or archive details. No model tool can commit a write; spoken agreement does not replace the explicit action button. Existing Firestore ownership rules, revision checks and the authenticated write path remain authoritative.

After a click, the UI reports a confirmed result to the originating voice session only when Firestore acknowledges the write. Rejections, stale targets, missing fields, discard and replacement produce non-success states. Offline pending writes remain pending. Account changes and disconnection clear unconfirmed voice previews; approved writes can complete with the result visible after voice ends. Duplicate proposals cannot create duplicate writes. Busy Nano inference rejects competing voice proposals. Results never transfer to another account or voice session.

Validation: browser confirmation tests exercise creation, editing, archive, click deduplication, delayed acknowledgement, discard, disconnection, account changes, malformed data, stale revisions and rejected writes. Relay integration verifies that the preparation tool forwards a preview without touching Firestore. Existing catalog and audio regressions pass. All 63 checks passed (23 Python voice/config/catalog checks and 40 JavaScript checks). A live Firebase probe generated one creation proposal with the requested price and stock and 40 audio parts, without approving or writing any product. Rebuilt the bundle and refreshed the local server. Manual microphone/real-account confirmation acceptance remains pending.

## 2026-11-16 — Read-only product queries through Roni voice

Add the server-owned `consultar_productos` Live function for the authenticated seller's actual Firestore catalog. Use the existing Firebase ID token and App Check attestation for REST reads, so Firestore ownership rules still enforce access without Admin privileges. Bind the collection path to the verified UID; reject account/path arguments from model calls. Filter archived records and return only product names, SKUs, categories, exact MXN prices and stock. Support accent/case-insensitive name terms, exact SKU, category and availability filters. Read fresh committed records for each call. Distinguish empty results, ambiguity, truncation and unavailable/denied reads.

Keep the voice transport responsive with a bounded worker for catalog queries and cancellation support. Only the read function is declared; the browser cannot submit tool results or model configuration. Update the Spanish system instruction, greeting and connection toast to explain catalog queries and retain confirmation-based written changes through Nano. Product text is treated as untrusted data. Results return at most 20 matches; non-SKU searches scan at most 200 active products and disclose incomplete coverage. Large-catalog search/pagination remains future work.

Validation: 42 checks passed: 22 Python voice/config/catalog tests, 15 browser/audio-helper tests and five Auth/Firestore emulator integration tests. These cover the actual local WebSocket tool-response loop, owner isolation and current values after edits. A real Firebase Live probe invoked the catalog tool once and returned 31 generated audio parts through the JavaScript adapter without a session error; only fictitious diagnostic catalog data was used and no production records were modified. Manual acceptance with the seller's own microphone/catalog remains to be completed. Rebuilt the browser bundle and refreshed the local server after checks.

## 2026-11-16 — User-confirmed Roni audio playback

The user confirmed that Roni can now be heard after the binary-frame decoding fix. This completes manual acceptance of voice output in the user's browser. Keep the automated regression coverage and the root-cause investigation below as evidence for the transport changes. Include the pending empty initial Business state changes in the same delivery; existing account records remain preserved. Reviewed the release for sensitive data before publishing it to GitHub.

## 2026-11-16 — Root cause of the Roni disconnect after connecting

Investigated the repeated generic disconnection after the previous shutdown fix. The server log contained no upstream or relay failure matching the user's attempts. A real Firebase transport capture identified the missing case: all 36 response messages in an eight-second sample arrived as binary WebSocket frames. The relay forwarded Python `bytes` unchanged, so Chrome delivered `MessageEvent.data` as a `Blob`. The JavaScript adapter called `JSON.parse(event.data)` directly, threw on the Blob and closed the session with `voice/connection-failed`. Replaying a browser Blob against that adapter reproduced the exact local closure. This failure occurred inside our adapter; the successful handshake and incoming model audio ruled out App Check rejection for this reproduced failure.

The earlier Python streaming checks silently accepted binary frames because `json.loads()` accepts bytes as well as strings. The mocked browser tests supplied strings only. The separate HTTP-tail defect fixed in the previous entry explained Chrome's `Invalid frame header` at shutdown, but did not fix this response-decoding failure.

Normalize upstream binary JSON to UTF-8 text before forwarding it to the browser. Also support text, Blob and ArrayBuffer responses in the JavaScript adapter. Serialize asynchronous Blob decoding to preserve audio/interruption order, and process queued responses before the close event so a specific server error is not lost. Return a distinct `invalid-response` category for undecodable content. Keep Firebase AI Logic, Authentication and App Check active.

Validation: seventeen Python tests and fifteen voice/browser tests pass. New regressions assert the downstream frame type, handle invalid UTF-8, feed browser Blob/ArrayBuffer data into the actual adapter, preserve ordered delayed decoding and exercise the Firebase audio helper with a Blob audio response. Rebuilt the bundle. A twelve-second live probe using the real JavaScript adapter through the corrected local relay received 42 text frames, zero binary frames and 18 generated audio parts, with no session error. Diagnostic credentials stayed in memory and temporary debug registrations were removed; local live probes isolate account verification with a fictitious diagnostic identity, without changing the running application's authentication. The user's physical microphone remains a manual acceptance check.

## 2026-11-16 — Clean WebSocket shutdown in the local voice relay

Fix Chrome's `Invalid frame header` after a Live relay session closes. A raw TCP reproduction confirmed that Werkzeug appended an HTTP 200 response after the WebSocket upgrade/close frames. Add a response adapter only for the already-upgraded voice route on Werkzeug: shut down the transport after the WebSocket close frame and signal a handled connection abort, preventing a second HTTP response and an idle keep-alive read. Ordinary HTTP responses and the Flask-Sock behavior on other servers remain unchanged. Keep Firebase AI Logic, Authentication and App Check enabled.

Add sanitized relay diagnostics with the connection phase, exception type, upstream category and numeric close code. Never log upstream reason strings, tokens, URLs, audio or conversation content. Classify upstream policy and oversized-message closures in the existing toast instead of losing those categories in a generic message.

Validation: the new raw TCP regression detects the previous implementation's invalid tail and passes with the fix. Fifteen Python tests cover cryptographic verification, local routing, raw shutdown, reconnects, upstream policy closes, diagnostics redaction and bidirectional audio frames larger than 64 KiB; twelve browser-session/audio-helper tests pass. Rebuilt the browser bundle. A 35-second test through the corrected relay sent 350 synthetic PCM chunks and received actual Firebase-generated audio. Refreshed the local server and verified Business returns HTTP 200. Full microphone acceptance in the user's signed-in Chrome session remains a manual check.

## 2026-11-16 — App Check protected Firebase voice relay

Fix Roni's Live connection after App Check enforcement without disabling enforcement or changing the AI provider. The Firebase Web SDK currently omits the attestation on Live WebSockets (upstream issue #10018). Add a same-origin Flask relay that verifies Firebase Auth and App Check with rotating public keys, then attaches the client's App Check token to the Firebase AI Logic WebSocket header. No service-account or Gemini API key is required. Credentials are sent only in the first client frame, never in URLs or model context. No audio or conversation storage is added.

Keep model configuration, Spanish instructions, Kore voice and the absence of tools on the server. Restrict client frames to bounded text and PCM audio. Reject foreign origins, invalid credentials, foreign app/project claims, duplicate sessions and client-provided setup/tools. Limit sessions to nine minutes or credential expiry and eight concurrent connections per worker. Preserve the Firebase audio helper through a small session adapter for capture, playback, interruptions and cleanup. Map relay errors to the existing single toast; keep the sidebar as the voice control and Nano/catalog on their existing routes.

Validation: a real Firebase transport probe verified App Check signatures/application claims, received setupComplete and actual generated audio with the final configuration. Temporary diagnostic debug registrations were removed immediately; no tokens were printed or saved. Automated tests cover cryptographic rejection, real local WebSocket routing, fail-closed access, upstream header forwarding and audio delivery, plus the real Firebase audio helper using simulated browser audio devices. Full interactive microphone acceptance still needs the signed-in Chrome session. Dependencies and browser bundle are updated.

## 2026-11-15 — Clean Business state for new accounts

Remove the hardcoded Café Futura identity, address, avatar initials, sample sales and activity. Return an empty Business dataset and use inert HTML templates for product rows/cards instead of rendering sample records before JavaScript runs. Inventory counters start at zero. Firestore only displays the current account's existing records and never seeds examples; no existing records are deleted.

A new authenticated account can use Roni but has no store identity until a name is explicitly entered. Reset the local store-name preview when accounts change, and keep blank name labels hidden. The existing name form remains a local preview; persisted store-profile creation is future work. DOM tests cover the initial empty HTML and the signed-in state without a configured name, alongside dynamic inventory, search and checkout rendering.

## 2026-11-15 — Authentication-aware sidebar

Replace the sidebar store identity and Roni card with the Google sign-in button while signed out. Both authenticated elements are hidden in the initial HTML to avoid flashing before Firebase restores the session. Reuse the existing login handler and keep a single sign-in button. Restore the two elements after sign-in, hide them on sign-out, and stop any voice session when the authenticated account changes. Block voice connection without a confirmed session.

Validation: focused DOM tests cover initial/signed-in/signed-out visibility and a unique sidebar sign-in button. Existing Business DOM integration checks and Flask rendering checks also pass. The server is kept active after refreshing the templates.

## 2026-11-15 — Confirmed catalog CRUD with Authentication and Firestore

Connect written Nano/hybrid proposals to the seller's authenticated Firestore catalog. Add Google sign-in, one owner/store per UID, exact target resolution, generated or explicit unique SKUs, prices stored in cents, rename support, validation and before/after confirmation. Read operations show real records. Delete requires confirmation and archives the document rather than hard deletion. The model does not execute writes or receive account credentials/catalog snapshots.

Add owner-only Firestore rules with an allowed-field schema, value bounds, immutable identity/creation timestamp and revision checks. Local confirmation rejects stale records; server rules reject conflicting revisions. UI snapshots show pending/confirmed/rejected state, prevent repeated writes to the same pending product, block sign-out with pending writes and warn before navigation. Use memory caching; cloud persistence survives navigation once confirmed, while offline browser reload/disk caching remains future work.

Update Inicio, Mi tienda and the simulated checkout from the same catalog snapshots. Remove illustrative products after frontend initialization; a new owner starts with an empty store. Quantity controls share the validated catalog write path. Checkout payments and stock deductions remain explicitly simulated and do not write to Firestore; actual catalog changes reset an in-progress simulation. The sidebar remains voice-only and cannot mutate products.

The user selected the United States. Enabled Firestore through the Firebase deployment workflow, created the default Standard/Native database in us-central1 (Iowa), deployed the reviewed rules, and verified the database location. Read-only admin checks confirmed that Google Authentication is enabled and localhost is authorized; 127.0.0.1 is not authorized for sign-in. Real user sign-in and catalog writes still require a manual acceptance test. No Stripe account or payment settings were changed.

Validation: seven domain tests cover create/read/update/archive, ambiguity, identity, invalid values and stale confirmation. Four integration tests passed against real local Firebase Auth and Firestore emulators with a demo project and fictitious users, including foreign-user/anonymous denial, malformed records, stale writes, archive immutability and hard-delete denial. Three DOM integration tests pass for real rendered Inicio/Mi tienda/Cobrar templates, including catalog refresh, search/action wiring, cart preservation on identical snapshots, and reset on actual changes. Existing eight Nano, six voice and four Flask checks also pass: 32 passing tests including the four emulator integration tests. npm audit reports zero vulnerabilities after pinning a patched transitive gRPC version. Credentials and local environment values were scanned out of the changes. Flask remains active in the background.

## 2026-11-15 — Gemini Nano product proposal integration

Add single-turn product interpretation through Firebase AI Logic hybrid inference. The command bar is dedicated to written product proposals through Nano/hybrid inference. The Roni sidebar card controls Gemini Live voice separately. Remove the temporary Products/Voice selector; previews do not require a Live session or execute CRUD. A shared Firebase/App Check initializer preserves the current voice app identity and debug token. The existing configuration endpoint adds an independent cloud text model, defaulting to gemini-3.5-flash-lite.

Provide prefer-local, local-only and cloud-only modes with JSON constraints for both inference routes, explicit Nano preparation/download progress, Spanish language capability checks, and source labels from response.inferenceSource. Local-only has no cloud fallback. Automatic mode can send the instruction to Google when Nano is unavailable. The panel explains Chrome setup, device constraints, and the difference between offline interpretation in an already loaded page and offline application reload. Live voice remains in the cloud.

Validate proposal operations, field names, numbers, stock, price precision and required information before display. Missing values are not defaulted. No product context, credentials, account identifiers or execution tools are provided to the model. Render model values as text and show the original instruction beside the preview. Product persistence, authorization, action execution and voice-to-CRUD remain future work.

Validation: eight proposal contract tests, six voice lifecycle tests and four Flask tests pass; browser bundle builds successfully. Template rendering and resource checks cover all seven Business views. The user installed Chrome, enabled Prompt API Multimodal Input, and provided screenshots of an actual local Nano response: the SDK source label reports local inference and the preview extracts coffee name, price 45 and stock 20. Cloud generation for this new proposal feature and offline inference remain to be verified. Do not treat mode selection or a successful mocked/test run as proof of local inference.

References: [Firebase hybrid Web setup](https://firebase.google.com/docs/ai-logic/hybrid/web/get-started), [structured output](https://firebase.google.com/docs/ai-logic/hybrid/web/generate-structured-output), and [inference source](https://firebase.google.com/docs/ai-logic/hybrid/web/configuration-options).

## 2026-11-15 — Sidebar voice control and transient notifications

Make the existing Roni sidebar card the single voice control, including keyboard activation, connect, start audio, cancel, and stop. Remove the redundant header controls and the feedback output below the sales chart. Opening the navigation menu on mobile exposes the same control; sending a message before connecting opens that menu and focuses Roni.

Use one viewport toast for voice notices and errors, replacing its text rather than duplicating notifications. It slides up from below the screen, leaves a 24 px gap plus the device safe area, and slides down after 12 seconds. Hover and keyboard focus pause dismissal; a close button and Escape dismiss it manually. Honor reduced motion and announce the message through one polite status region. The sidebar retains short connection and microphone states without repeating error details. A fixed viewport notification does not require Floating UI. Custom CSS is limited to toast viewport geometry, brand shadow, and transition, since the installed OSBI reference has no toast component.

Validation: voice bundle rebuilt; all six session tests and four Flask tests pass. Template checks confirm unique IDs, one toast status region, and one voice control inside the sidebar across all seven Business views. The Firebase App Check configuration requirement remains unchanged.

## 2026-11-15 — Initial Roni voice integration in Business

Integrate Gemini Live through Firebase AI Logic across Business views. Connect opens the session; Start voice requests microphone access and triggers a short Spanish greeting with the Kore voice. The second click preserves browser audio activation. Sellers can speak or send text from the existing command bar to receive spoken responses. End, Cancel, tab hiding, and navigation release audio and close the session. Handle late results after cancellation, disconnected sessions, denied permissions, and connection timeouts. Real connection states replace the visual listening placeholder. Catalog commands still do not execute operations.

Flask loads public Firebase Web App settings from `.env` through an explicit allowlist. App Check supports browser-generated debug tokens only on localhost and reCAPTCHA Enterprise on deployed domains. Add `.env.example` and instructions for manually registering a debug token in Firebase Console. No Gemini API keys, administrator credentials, or debug tokens are committed or embedded in the client. The default model is configurable and uses `gemini-3.1-flash-live-preview`. Product CRUD tools, authentication, persistence, and audio recording remain out of scope. Local hybrid inference required by the hackathon remains future work; Live runs in the cloud.

Pin the three official Firebase modules and ship a local ESM bundle of approximately 87 KB with license notices. Flask does not need Node to serve it. The SDK requires Node >=24.12.0 to rebuild; the local build also passed on Node 20.19.6 with an engine warning. Install only the public Firebase modules used by voice, avoiding unused services; npm reports zero vulnerabilities. Add python-dotenv 1.2.1. Reuse OSBI utilities without additional CSS.

Validation: six Node lifecycle tests cover greeting and text, cancelled connections, pending microphone permission cancellation, permission denial, send failure, and cleanup errors. Four unittest cases cover the public configuration allowlist, local versus deployed App Check, missing settings, and Business rendering. The bundle builds, and the Flask test client serves scripts with unique page IDs across all seven Business views. Browser access to the local server timed out, so layout and real Google audio were not verified. Register the browser App Check token and confirm AI Logic configuration before end-to-end audio validation. The development server was subsequently restored in the background; localhost landing, Business, and health checks returned successfully.

References: [Live API](https://firebase.google.com/docs/ai-logic/live-api), [App Check debug](https://firebase.google.com/docs/app-check/web/debug-provider), and [hackathon requirements](https://firebasehybridaihackathon.devpost.com/).

## 2026-11-15 — Simulación completa de Cobrar

`/business/charge` reproduce el recorrido de las seis imágenes: catálogo con búsqueda, tarjetas y cantidades; orden con controles de stock, Vaciar y total; elección entre QR IROS Pay y billetera digital; conexión simulada de 1.2 segundos; QR ilustrativo con referencia y botones para aprobar o rechazar. El indicador verde de espera pulsa con GSAP y se detiene al salir del QR o al activar movimiento reducido. Se mantienen los pasos Carrito, Pasarela y QR visibles.

Los importes se calculan en centavos. El carrito inicia vacío, no permite superar el stock ni continuar vacío y queda bloqueado durante el pago. Volver/cancelar conserva los artículos y cancela el temporizador pendiente. El rechazo abre un diálogo coral y conserva la orden para reintentar con otro método. Aprobar abre un diálogo lima con el importe capturado, descuenta el stock una sola vez y permite iniciar otra venta. Escape cierra el diálogo con la misma transición y se restaura el foco. Los diálogos nativos aíslan el foco; las novedades usan una región de estado y los métodos radios nativos.

La simulación solo vive en la página de Cobrar: recargar o navegar restablece los datos. No conecta pasarelas, IA, banco ni almacenamiento, no escribe en el historial y no procesa dinero. El QR reutiliza el SVG ilustrativo local y no inicia pagos reales. No se agregan dependencias. OSBI cubre composición y controles; el CSS adicional se limita a colores exactos, radios/sombras de referencia, tamaño del QR/diálogo, estados de selección y ocultación semántica frente a las utilidades de display.

Verificación: render e IDs únicos, sintaxis JavaScript y utilidades OSBI. En navegador: dos galletas suman $3.80, rechazo conserva la orden, cambio de método y aprobación dejan 16 unidades y un nuevo carrito vacío; límite de cuatro limonadas, Vaciar, búsqueda vacía y cancelación durante la conexión sin aparición tardía del QR. Escritorio a 1920 px y móvil a 390 px, incluidos los diálogos, sin desbordamiento horizontal de página. Se corrigió durante la revisión un selector de elementos; no se registraron errores nuevos tras recargar con la corrección.

## 2026-11-15 — Acciones CRUD en el catálogo

La tabla de Mi tienda sigue la nueva referencia: contador de productos, buscador, botón Nuevo producto, SKU bajo el nombre, categoría en etiqueta y columna Acciones con botones de editar y eliminar. Los iconos siguen el SVG existente y la composición utiliza utilidades OSBI, sin CSS adicional. Se mantiene el scroll horizontal en pantallas estrechas.

El buscador filtra por nombre, categoría o SKU, sin distinguir mayúsculas ni acentos; actualiza el contador y muestra un estado vacío cuando no hay coincidencias. Los botones CRUD preparan y enfocan una instrucción en la barra de Roni, identificando el producto por nombre y SKU. Por el alcance actual de UX/UI, no ejecutan operaciones, no eliminan datos ni conectan IA o persistencia. Se informa esta limitación al accionarlos. Los controles de stock mantienen su interacción local existente.

Verificación: render HTTP 200, sintaxis JavaScript y diff; búsqueda de «panaderia» con dos resultados y estado vacío; instrucciones de crear, editar y eliminar comprobadas en navegador. Vista de escritorio a 1920 px y móvil a 390 px, sin desbordamiento horizontal de página; la tabla conserva su desplazamiento propio. Sin errores de consola.

## 2026-11-15 — Scroll del sidebar con GSAP

El sidebar compartido de Business incorpora desplazamiento suave con rueda mediante el GSAP local existente (`gsap.to`, 0.3 segundos, `power2.out`). La barra nativa sigue la estética del dashboard: fondo crema, contorno negro y control lima, azul al pasar el cursor y rosa al arrastrar. Solo aparece cuando el contenido desborda; Roni permanece antes de Inicio y todas las opciones siguen accesibles en ventanas bajas.

Se conservan el arrastre nativo, teclado, gestos táctiles y zoom. Al interactuar con estos controles se cancela la animación; con movimiento reducido o sin GSAP se utiliza scroll nativo. El contenido principal conserva su desplazamiento independiente. No se añaden dependencias: se carga el archivo GSAP ya incluido. El CSS manual cubre la apariencia de la barra, ausente en OSBI. Referencia: [gsap.to](https://gsap.com/docs/v3/GSAP/gsap.to()).

Verificación: sintaxis JavaScript y diff sin errores; navegador a 1366 × 650, desplazamiento hasta Ajustes y regreso con teclado sin mover el contenido principal. Sin errores de consola.

## 2026-11-15 — Mi tienda y catálogo en tabla

La entrada Productos pasa a llamarse **Mi tienda** en sidebar, título y barra superior; conserva `/business/my-store`. La vista sigue las dos imágenes del usuario: distintivo Tu negocio, título grande, Crear con Roni, tarjeta para el nombre y tabla de cinco productos con categoría, precio, stock y estado Disponible/Reponer. El encabezado interno del catálogo conserva el nombre Productos.

Guardar se habilita al cambiar el nombre por un valor no vacío y actualiza sidebar, encabezado y monograma de la vista previa. Los controles de stock actualizan el estado de reposición —5 unidades o menos—. Crear con Roni enfoca la barra escrita con una instrucción inicial; no llama a IA. No hay persistencia: los cambios se reinician al recargar. Se usan utilidades OSBI; el CSS nuevo solo añade sombras duras, colores y colapso de bordes/ancho mínimo de tabla, para los que no hay utilidad equivalente en el catálogo instalado. En móvil la tabla permite scroll horizontal.

Verificación: render, cinco filas, IDs únicos, utilidades OSBI, sintaxis JavaScript y revisión en navegador.

## 2026-11-15 — Roni antes de Inicio en el sidebar

Se mueve el recuadro azul de Roni debajo de la identidad de Café Futura y antes de la navegación que comienza con Inicio. El cambio se aplica al sidebar compartido de todas las vistas Business, usando las utilidades OSBI existentes.

## 2026-11-15 — Sección de idioma en Ajustes

Se agrega en `/business/settings` la sección **Idioma de la plataforma y Roni**, siguiendo la imagen del usuario: lista de Español (`es-ES`), English (`en-US`) y Portugues (`pt-BR`), selección lima con check y formulario lateral para agregar nombre/código. La preferencia es una sola para ambos destinos.

La selección usa radios nativos y funciona con teclado. Agregar valida nombre no vacío, código de idioma mediante `Intl.getCanonicalLocales`, normaliza su formato y rechaza duplicados; los nombres se insertan como texto. El idioma agregado queda seleccionado. Se usan utilidades OSBI para composición, controles, separador adaptable y foco; el CSS nuevo solo añade sombra dura y color del separador.

Alcance vigente: es una preferencia del prototipo en la página actual, reiniciada al recargar. Se expone el mismo código en el workspace y el campo de Roni para la futura integración, pero no traduce todavía la plataforma ni conecta un modelo o almacenamiento. Al seleccionar se informa esa limitación. Español es la selección inicial.

Verificación: render correcto e IDs únicos, sintaxis JavaScript y `git diff --check`; selección de English, alta de Français con normalización `fr-fr` → `fr-FR`, rechazo del código duplicado `es-es` y vista móvil de 390 px sin desbordamiento horizontal. Sin errores de consola durante la revisión.

## 2026-11-15 — Inicio ajustado a la foto, sin bloques adicionales

Se sustituye la interpretación anterior por la composición concreta de la imagen del usuario: sidebar con **Inicio, Cobrar, Productos, Ventas, Racha, Privacidad y Ajustes**; identidad **Café Futura**; barra escrita de Roni; tres métricas **5 productos / 66 unidades / 1 con stock bajo**; inventario compacto y actividad lado a lado. Se retiran el panel derecho, el orbe, las propuestas y los bloques de introducción que no aparecen en la foto. Se conserva **Ventas de la jornada** debajo del inventario y actividad por petición expresa posterior del usuario.

El catálogo reproduce nombres, precios y existencias de la foto. Los botones +/− ajustan exclusivamente la página actual y actualizan las unidades y la alerta de stock —5 o menos—. Recargar restaura los datos de ejemplo. Los importes de actividad son datos estáticos de demostración; no representan pagos reales. “En escucha” y la onda del recuadro azul forman parte de la maquetación solicitada: no se activa el micrófono ni hay escucha de fondo. La conexión de IA y la persistencia siguen pendientes. La barra escrita admite foco con Ctrl/⌘K; al enviarla informa que Roni todavía no está conectado.

Inicio enlaza a Productos y Ventas. Las otras entradas muestran únicamente su nombre y el aviso de que se conectarán después; no se implementan cobros, permisos ni configuraciones adicionales. Las rutas `/business/my-store` y `/business/history` se conservan. Se eliminan las plantillas y el módulo de Roni de la propuesta anterior, ya sin uso.

Se reutilizan layout, Drawer, grids, espaciados, tamaños disponibles, bordes, foco, truncamiento y controles de OSBI. El CSS manual se limita a las fuentes/colores de referencia, patrón punteado, sombras sin blur y valores exactos ausentes del catálogo: sidebar de 264 px, contenido de 1424 px, comando de 700 px, contorno de 3 px —OSBI ofrece 0/1/2/4/8—, radios 20/24/28 px, algunos tamaños de 40/54 px y ajustes de 11/20 px. Las fuentes locales y sus licencias se conservan. Los iconos y el pequeño símbolo de marca se expresan como SVG.

Verificación: render de Inicio y destinos del sidebar, inventario inicial, presencia de la gráfica conservada, sintaxis JavaScript, inventario de utilidades y revisión visual frente a la foto. Los datos siguen siendo de ejemplo; esta entrega no conecta Firebase, IA, grabaciones, pagos ni almacenamiento.

## 2026-11-15 — Estilo de Figma Make aplicado a Business con OSBI

### Referencia y alcance

Se actualiza la identidad visual de **Overview, My Store e Historial**, sus dos paneles de navegación, el compositor y las propuestas de Roni, a partir de la [referencia de gestión de tiendas en Figma Make](https://www.figma.com/make/lnVhpV5GwXhoFZG9dizU2T/Dise%C3%B1o-para-gesti%C3%B3n-de-tiendas?code-node-id=0-6&fullscreen=1).

Se inspeccionan las vistas de inicio, productos y ventas de la vista previa compartida. El conector devuelve enlaces de recursos Make que no se pudieron leer con el lector disponible; las herramientas de sesión y captura del conector no admiten este tipo de archivo. La inspección visual y de estilos renderizados se realiza mediante la vista previa del navegador. Esta implementación adapta el **estilo** a las funciones existentes de IROS; no es una importación del código React ni una réplica de todas las opciones de navegación de la referencia.

### Dirección visual

- Fondo crema con patrón de puntos, contornos negros, sombras negras sin desenfoque y superficies de alto contraste.
- Acentos lima `#b9f45d`, rosa `#ff9fd0`, coral `#ff6544`, azul `#75d0f5` y amarillo `#ffdf50`. La sección activa usa lima; las métricas alternan colores; Roni tiene una tarjeta azul en el sidebar.
- Títulos expresivos con **Bricolage Grotesque** y etiquetas/encabezados auxiliares con **IBM Plex Mono**. Se descargan de Google Fonts, se sirven desde `static/vendor/fonts/` y se incluyen las licencias OFL de ambas familias. No se hacen solicitudes a Google Fonts al visitar la web.
- Catálogo con monogramas de color, precio y existencias; tabla con cabecera negra, separadores discontinuos y estado de simulación visible; gráfica con barras de la nueva paleta y contorno negro.
- El orbe conserva su estado de dictado, ahora con los colores y sombra dura del sistema. La barra superior abre la entrada escrita de Roni, también disponible mediante **Ctrl+K / ⌘K** según plataforma. La tarjeta azul del sidebar ofrece la misma entrada y muestra el estado real del prototipo; no anuncia escucha permanente.

### Uso de OSBI y límites del CSS manual

Se aplica la instrucción del usuario de utilizar OSBI siempre que exista la utilidad correspondiente. El layout sigue la composición Admin layout con Drawer; se usan `d-flex`, `d-grid`, variantes de breakpoint, dimensiones `w-*`/`h-*`, espaciados, `fs-*`, `fw-*`, tracking, `border-2`, estilos de borde, `rounded-*`, estados de foco y controles OSBI. Los radios usan los tokens existentes; no se añade una escala paralela para reproducir cada píxel del original.

El CSS manual queda acotado en `business.css`:

| Excepción | Motivo |
| --- | --- |
| Familias Bricolage/IBM Plex Mono | No existen en el catálogo `ff-*`; se registran y asignan las fuentes locales. Tamaños, pesos y espaciados de texto siguen en utilidades. |
| Colores de la referencia | Se configuran variables semánticas OSBI y los acentos exactos de marca que no están en sus primitivos. |
| Patrón de puntos y rellenos del orbe | Son dibujos/degradados que el catálogo no expresa. Las medidas, posición y bordes de su contenedor usan OSBI. |
| Sombras negras duras | Las sombras de OSBI tienen desenfoque; se necesitan offsets negros sin blur y estados de presión. |
| `border-collapse` de la tabla | No hay familia de utilidades para esta propiedad; une los separadores de las celdas. |
| Estados del orbe y respeto de movimiento reducido | La animación representa un estado de ejecución, con alternativa estática. Se conserva además el tratamiento de `hidden` para el prototipo. |

Se comprueba que las utilidades de presentación utilizadas existen en el CSS de OSBI instalado. Las clases `business-*` identifican componentes y las excepciones anteriores. No se añaden estilos inline ni otra biblioteca de interfaz.

### Interacciones y verificación

El render del catálogo tras buscar, filtrar o aplicar una vista previa clona la tarjeta OSBI de la plantilla, de modo que conserva tipografía, bordes, monograma y controles del nuevo diseño. Se conserva el flujo de propuesta, confirmar/cancelar y deshacer. El nombre de ejemplo actualiza también la identidad del sidebar y su monograma. IA, guardado y autenticación siguen pendientes según el alcance acordado.

Se comprueban las rutas y recursos locales, IDs únicos, sintaxis de JavaScript, inventario de utilidades y `git diff --check`. En navegador se revisan las tres secciones a 1440 px, el filtrado del historial, las propuestas y deshacer, el acceso escrito con Ctrl+K y los paneles móviles a 320 px, sin desbordamiento horizontal de la página. La tabla conserva su propio scroll. Se verifica la ausencia de errores de consola; no se activa un micrófono físico durante estas comprobaciones.

## 2026-11-15 — UX/UI conversacional de todo Business con Roni

### Alcance de esta etapa

Se rediseñan **Overview, My Store e Historial** para integrar el dashboard y el asistente de voz. Por indicación posterior del usuario, esta entrega se concentra en **UX/UI**. La interpretación con Firebase AI Logic y la persistencia quedan para después: no se inicializan SDK de IA, no se solicitan credenciales y no se añade autenticación.

Los ejemplos son interacciones de prototipo explícitas, sin modelo ni guardado. Una instrucción libre queda preparada para la integración futura; no se interpreta mediante reglas presentadas como IA ni se ejecuta. Los cambios de prueba existen solo en la página y se reinician al recargar o cambiar de sección.

### Artículos aplicados a las tres secciones

| Referencia | Aplicación en Business |
| --- | --- |
| [AI UX — Voice Interface Design Patterns](https://www.aiuxdesign.guide/guides/conversational-ui-guide/voice-interface-design-patterns) | Activación por pulsación; orbe con estado de escucha; transcripción editable, respuesta breve y detalle visual de nombres, precios y existencias antes de confirmar. Interrupción y detención del dictado. |
| [Eleana Gkogka — Designing for AI Assistants](https://medium.com/@eleana_gkogka/designing-for-ai-assistants-solving-key-challenges-through-ui-ux-e869358d048c) | Entrada consistente de Roni, sugerencias por contexto, propuestas visibles, cancelar y deshacer. El catálogo permanece junto al asistente en escritorio. |
| [Nielsen Norman Group — Visibility of System Status](https://www.nngroup.com/articles/visibility-system-status/) | Estado persistente en la cabecera de Roni, feedback de escucha, revisión, instrucción preparada y cambio de prueba. No se anuncia un guardado ni un procesamiento de IA inexistente. Estados comunicados con texto accesible. |
| [UX Pilot — Dashboard Design Principles](https://uxpilot.ai/blogs/dashboard-design-principles) | Jerarquía de resumen, visualización y detalle: métricas en Overview, identidad y catálogo en My Store, resumen y tabla en Historial. El asistente acompaña la tarea sin reemplazar los datos. |
| [UZER — Principios UX para tableros complejos](https://uzer.co/10-principios-esenciales-de-ux-para-disenar-tableros-de-datos-complejos/) | Consistencia, búsqueda, filtros, divulgación de detalles al solicitar un cambio, adaptación móvil y teclado. No se incorporan predicciones ni cifras de mejora sin evidencia. |

Se consultaron los cinco artículos. Estas son decisiones aplicadas al prototipo, no mejoras medidas con usuarios.

### Experiencia e implementación

- **Roni en todo Business:** panel lateral persistente desde `xl`, scroll propio y compositor fijo. En móvil, entrada desde el orbe del encabezado y Drawer OSBI con nombre accesible, foco contenido, Escape y devolución del foco. La navegación y Roni se coordinan para no abrirse simultáneamente.
- **Orbe:** esfera dibujada con gradientes CSS. El pulso depende de la escucha real del navegador; `prefers-reduced-motion` lo sustituye por un indicador estático. Un segundo micrófono junto a la transcripción permite interrumpir el dictado sin volver al inicio del panel.
- **Pide → Revisa → Confirma:** cada propuesta muestra producto, valores actuales/propuestos y alcance de vista previa. Se puede cancelar o deshacer el último ejemplo. Editar la transcripción invalida una propuesta anterior; las acciones mantienen un foco útil.
- **Overview:** métricas de ejemplo y gráfica coherentes; ejemplos de resumen de ventas, consulta de stock bajo y navegación a My Store. No se anuncian datos en tiempo real.
- **My Store:** identidad de la tienda y entrada para renombrarla con Roni; búsqueda de productos y filtro de stock bajo —6 unidades o menos—; “Agregar con Roni” y “Pedir un cambio”. Los ejemplos permiten explorar alta de té de matcha, cambio de precio, retirada y cambio de nombre a Café Aurora. No se añaden formularios manuales de CRUD. Aplicar afecta solo a la vista previa en memoria.
- **Historial:** resumen de jornada, búsqueda por identificador/hora/contenido de la tabla y estado vacío. Roni muestra el resumen y la última venta de ejemplo. La tabla mantiene scroll horizontal interno en móvil.
- Las plantillas `_roni.html` y `_business_store.html` se integran en `business.html`; `roni.js` controla el prototipo. Se reutilizan Drawer, tarjetas, controles y utilidades de OSBI. `business.css` se limita al dibujo del orbe, sus estados, movimiento reducido y resaltado del producto de prueba; no introduce otro sistema de layout.

### Dictado y límites

Se usa `SpeechRecognition`/`webkitSpeechRecognition` cuando está disponible en contexto seguro —localhost o HTTPS—. El micrófono solo se solicita al pulsar. El navegador puede procesar audio en línea y se advierte en el compositor; no se promete reconocimiento local ni offline. Hay detención manual, por final de frase y un límite de 20 segundos; se aborta al ocultar o abandonar la página. Véase [SpeechRecognition en MDN](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition).

Ante falta de soporte, permiso denegado, micrófono ausente o error de red, se comunica el estado y permanece la entrada escrita. No se almacenan audio, transcripciones ni cambios en archivos, localStorage o Firebase. No se han usado micrófonos físicos ni probado consentimiento real durante la revisión automatizada.

Se investigaron la [ruta híbrida de Firebase AI Logic para web](https://firebase.google.com/docs/ai-logic/hybrid/web/get-started) y su [salida estructurada](https://firebase.google.com/docs/ai-logic/hybrid/web/generate-structured-output) como siguiente etapa: intención → propuesta estructurada → validación → confirmación → operación. Esta entrega no hace inferencia ni configura App Check, modelos o persistencia. La configuración local anterior no se modifica.

### Verificación

Render de las tres vistas, sintaxis JavaScript, revisión de utilidades OSBI y `git diff --check`. En navegador: propuestas, confirmación, cancelación, deshacer, búsqueda, filtros, instrucciones libres sin ejecución, contexto de Roni por sección, sidebar de escritorio y panel móvil. Sin errores de consola en la revisión. Los ejemplos no acreditan una integración real de IA ni sustituyen pruebas de usabilidad con vendedores.

## 2026-11-15 — Dashboard del vendedor con OSBI y acceso directo

### Cambio de alcance

Se pospone la autenticación para enfocar el prototipo en la experiencia de IROS. Esta decisión sustituye la integración Google/Firebase preparada anteriormente: se retiran sus rutas de sesión, verificación de tokens, SDK del navegador, pruebas específicas y dependencias Python. Se reemplaza la guía anterior de credenciales por esta descripción del estado vigente.

El dropdown **Ingresar → Business** enlaza directamente a `/business`, sin pantalla intermedia ni cuenta de Google. `/business/access` se conserva como redirección para los enlaces anteriores. Personal muestra su estado de preparación sin ofrecer un botón de autenticación.

La decisión es de alcance del prototipo. La [página del hackathon #BuildHybridAI](https://firebasehybridaihackathon.devpost.com/) centra el proyecto en inferencia híbrida mediante Firebase AI Logic; indica que App Check es necesario y fomenta productos adicionales como Authentication. Posponer login no significa que el dashboard actual ya cumpla los requisitos de IA: la integración real de Firebase AI Logic sigue pendiente.

### Vistas del vendedor

- **Overview — `/business`:** grid adaptable con ventas totales, ventas realizadas, ticket promedio y artículos vendidos. Incluye gráfica SVG por operación, resumen del catálogo y tres ventas recientes con enlace al historial completo.
- **My Store — `/business/my-store`:** catálogo de ejemplo de cuatro productos, con categoría, precio y existencias. La edición todavía no está implementada; no hay controles que aparenten guardar cambios.
- **Historial — `/business/history`:** tabla con las cinco ventas simuladas, identificador, hora, artículos, estado e importe.
- Todas las vistas identifican el modo demo y los datos de ejemplo; no representan ventas ni cobros reales. Una misma fuente en `iros_web/business_demo.py` alimenta tarjetas, gráfica, catálogo e historial: $765.00 MXN, cinco ventas, ticket promedio de $153.00 y 12 artículos. El catálogo contiene 60 unidades disponibles.

### OSBI y navegación

Se usa la composición **Admin layout** documentada en `osbi/components-v1.md`: sidebar persistente desde `xl`, navegación Drawer por debajo de ese breakpoint, encabezado del workspace y contenido con scroll independiente. El sidebar contiene exactamente Overview, My Store e Historial, con la sección activa marcada mediante `aria-current="page"`, identificación de la tienda y enlace de vuelta al inicio.

El controlador Drawer procede del módulo OSBI local existente. `static/js/business.js` añade aislamiento del contenido, semántica de diálogo y ciclo de foco en móvil; el controlador gestiona apertura, cierre, Escape, backdrop y retorno del foco. Las páginas funcionan como enlaces Flask, sin depender de JavaScript para cambiar de sección. El layout, tarjetas, tabla y estados usan utilidades OSBI; no se añade CSS propio ni una dependencia de gráficas. La gráfica SVG tiene título y descripción accesibles con los importes de ejemplo.

### Entorno e infraestructura actuales

No se necesita completar `.env`, registrar dominios de OAuth, proporcionar un client ID ni instalar Firebase Admin para ejecutar este dashboard. `app.py` no carga credenciales ni inicializa autenticación. El archivo local `.env`, si contiene valores introducidos por el usuario, se conserva ignorado por Git y no es consumido por la aplicación. La plantilla `.env.example` específica de autenticación se retira. Las dependencias declaradas vuelven a Flask y Flask-OSBI.

Las rutas `/auth/session`, `/auth/logout` y `/api/auth/me` ya no existen. No hay usuarios, sesiones de vendedor, roles ni datos privados. No se cambia ninguna configuración que el usuario haya creado en Firebase/Google Console. Tampoco se modifican las apps nativas.

### Verificación

Se comprueban el render de las tres vistas y la landing, el destino directo del dropdown, la redirección de la URL anterior y la eliminación de endpoints y scripts de autenticación. Se comprueba la coherencia de métricas con los datos compartidos, la sintaxis de JavaScript y `git diff --check`. En navegador se revisan sidebar de escritorio a 1440 px, Drawer y navegación al catálogo/historial; a 320 px, el contenido no desborda horizontalmente y la tabla conserva su scroll interno. Sin errores ni advertencias de consola en la revisión. Se fija el scroll al workspace para evitar dos áreas verticales de desplazamiento. La autenticación y los permisos deberán diseñarse antes de incorporar información real de comercios o clientes.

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
