# Stripe Connect test payments

This first integration links each seller's existing Stripe account through Connect
OAuth and creates a direct Checkout charge on that account. It does not collect
money into IROS's account or charge an application fee. Only `sk_test_` keys and
test webhook events are accepted. No live payments are enabled.

## Configure locally

1. Create a Stripe sandbox/test platform and enable Connect. Enable OAuth for
   connecting existing accounts; obtain the **test** Connect client ID (`ca_…`).
   This implementation uses the supported OAuth existing-account integration,
   not a new Express/Custom account provisioning flow or Accounts v2 onboarding.
2. In Connect OAuth settings, allow the exact redirect URI
   `https://YOUR-IROS-HOST/payments/connect/return`. For desktop-only testing,
   use `http://localhost:5001/payments/connect/return`.
3. Add the following **only to the ignored local `.env`**, using your own test
   values. Never paste secrets into browser code, commits, screenshots or chats:

   ```dotenv
   STRIPE_SECRET_KEY=
   STRIPE_CONNECT_CLIENT_ID=
   STRIPE_WEBHOOK_SECRET=
   PAYMENT_PUBLIC_URL=https://YOUR-IROS-HOST
   ```

4. Configure an event destination for **connected accounts**, pointing to
   `https://YOUR-IROS-HOST/api/payments/webhook`. Subscribe to snapshot events
   `checkout.session.completed`, `checkout.session.async_payment_succeeded`
   and `checkout.session.expired`. Put its signing secret in the local
   `STRIPE_WEBHOOK_SECRET`. This is different from an API secret key.
5. Alternatively, for local testing, use the official Stripe CLI:

   ```powershell
   stripe listen --forward-connect-to http://localhost:5001/api/payments/webhook --events "checkout.session.completed,checkout.session.async_payment_succeeded,checkout.session.expired"
   ```

   Use the signing secret printed by this listener while it is running.
   A generic `stripe trigger` event has no matching IROS order; complete an
   actual **test** Checkout Session created by IROS to test both histories.
6. Add the IROS HTTPS hostname to Firebase Authentication's authorized domains
   and configure/register App Check for it. Keep the existing Firebase settings.
   Run `npm ci`, then `npm run build:voice`. Start Flask with the command in README.

For a phone scanning a computer's QR, `localhost` points to the phone itself.
Use an HTTPS development deployment or an authorized development tunnel to this
server. Set `PAYMENT_PUBLIC_URL` to that exact origin and register that same
callback/domain in Stripe and Firebase. HTTPS is also needed for the phone camera.

The [Docker launcher](README.md#run-with-docker-and-https-on-windows) sets
`PAYMENT_PUBLIC_URL` to the advertised HTTPS origin. Use the LAN URL on both
devices for the same-origin QR scanner. If connecting a new seller, register the
exact `/payments/connect/return` URL in Stripe Connect. When using the Stripe CLI,
keep forwarding to `http://localhost:5001/api/payments/webhook`. Docker publishes
this webhook route on loopback for the Stripe CLI.

## First QR acceptance

1. In Business, sign in as the seller, open **Ajustes → Cuenta de Stripe**,
   and choose **Vincular mi cuenta Stripe**. Complete Stripe's own
   authorization with the test connected account. Complete any outstanding
   Stripe activation requirements until `charges_enabled` is true.
   Settings shows the linked `acct_…` ID separately from charge readiness; a
   linked account can still need activation. The ID is visible only to its owner.
   Use **Completar activación en Stripe** for an authenticated, server-generated
   onboarding link to the already linked account. Expired links regenerate after
   returning to Settings. Returning from onboarding does not imply charge readiness;
   the account status is fetched again from Stripe.
2. Open **Cobrar**, add catalog products, continue and generate the QR. If the
   account is not linked, use the shortcut to Ajustes. The server rereads each SKU through the seller's Firebase
   credentials and snapshots names/prices/quantities. Browser prices are ignored.
   Orders accept 1–20 distinct SKUs, quantities 1–999 and totals from MXN 10 to
   MXN 1,000,000. The item amounts are final displayed prices; no extra taxes,
   discounts or service fees are computed by this first version.
3. In another browser/device, use a **different Firebase account** as the buyer.
   Open `/personal`, sign in and select **Abrir cámara**. Scan the QR inside IROS.
   Pasting the QR link is an alternative. Only same-origin IROS order links open.
4. Review unit prices, quantities, line totals and total. Click **Realizar el
   pago** and complete Stripe Checkout with Stripe's documented test card
   `4242 4242 4242 4242`, a future expiration and any test CVC. Never use a real card.
5. Return to IROS. It may display a short pending period while the webhook arrives.
   Both open pages show a toast only after the server verifies the signed webhook,
   retrieves the session under the connected account, and matches the amount,
   currency and order metadata. Returning to the success URL alone proves nothing.
6. Verify **Business → Ventas** and **Personal → Mis compras**. Each uses the same
   persisted paid order and shows the item snapshot. Replay the Stripe event:
   there must still be exactly one entry in each history.
7. Test a declined card, cancelled Checkout, expired QR, lost connectivity,
   forged signature, a different buyer and duplicate clicks. None should create
   a successful history entry. The buyer who first starts Checkout owns that
   attempt; cancelling Checkout preserves their ability to resume the session.

If Stripe rejects a request, use the reference shown in IROS to find the request
in the sandbox logs. IROS records the Stripe status, error code and request ID
when available. A failed Checkout request leaves the order available for retry
until it expires.

## Persistence and boundaries

- Orders, connected-account IDs and OAuth state hashes live in
  `instance/payments.sqlite3`, excluded from Git. Firebase ID/App Check tokens,
  Stripe OAuth access/refresh tokens and card data are never persisted here.
  Cards are collected by Stripe-hosted Checkout.
- Use one application deployment with a durable, backed-up database volume for
  this prototype. Multiple independent servers or ephemeral storage need a shared
  transactional database before deployment. OAuth states expire after ten minutes;
  unstarted orders after thirty minutes; Checkout expires one hour after order
  creation. Each paid order is recorded once with an atomic conditional update.
- Histories are authenticated and limited to the latest 100 confirmed orders.
  Polling updates buyer pages every three seconds and seller pages every five
  seconds. A closed page cannot display a toast; persisted history remains available.
- The order checks current stock when the QR is generated, but **this test-only
  version does not reserve or decrement Firestore stock**. Adjust it manually.
  Atomic inventory reservation/fulfillment, refunds, disputes, tax policy and
  production operational controls must be designed before accepting real money.
- There is no payment confirmation based on browser input and no simulated
  approval button. Seller cancellation is allowed only before Checkout begins.
- The development logger redacts OAuth callback query strings. Configure the
  reverse proxy/access logger likewise; do not record callback codes or QR URLs.
- Neither a payment URL nor an OAuth link should be posted publicly. A payment
  QR grants access to its item summary to a signed-in user until a buyer claims it.

## Verification

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -p test_payments.py -v
node --test tests/catalog-dom.test.mjs tests/payment-qr.test.mjs
npm run build:voice
```

Tests substitute Stripe/Firebase HTTP boundaries; they never send a real payment.
Real Stripe sandbox acceptance requires the configuration above.

References: [Connect OAuth](https://docs.stripe.com/connect/oauth-reference),
[direct charges with hosted Checkout](https://docs.stripe.com/connect/direct-charges?platform=web&ui=stripe-hosted),
[fulfillment and required webhooks](https://docs.stripe.com/checkout/fulfillment?ui=full-page),
[Stripe testing](https://docs.stripe.com/testing).
