# Test QR payments with PayPal

IROS uses PayPal Orders v2 for QR payments. Business creates an order from current
Firestore prices. Personal opens it, shows the items and total, and sends the
buyer to PayPal Sandbox for approval. Flask verifies and captures the payment.
The confirmed order appears in both histories.

## Configure the sandbox

1. In the [PayPal Developer Dashboard](https://developer.paypal.com/dashboard/),
   use a **Sandbox Business** account as the seller. Create a **Sandbox REST
   app** for that account and obtain its client ID and secret. In the sandbox
   business account, find **PayPal Merchant ID** under **Account Settings →
   Business information**.
2. Sign in to IROS Business with the Google account that will generate QR
   orders. In Firebase Authentication, find that user's UID.
3. Fill these settings in the ignored local .env file for iros_web.

| Setting | Value |
| --- | --- |
| PAYPAL_CLIENT_ID | Sandbox REST app client ID |
| PAYPAL_CLIENT_SECRET | Sandbox REST app client secret |
| PAYPAL_MERCHANT_ID | Merchant ID for the Business account that owns the REST app |
| PAYPAL_SELLER_UID | Firebase UID allowed to create QR orders |
| PAYMENT_PUBLIC_URL | IROS origin for QR links and PayPal returns. Docker supplies the selected HTTPS origin. |
| PAYPAL_WEBHOOK_ID | Optional webhook ID from the same Sandbox REST app |

The server uses PayPal's Sandbox API. Keep credentials in the server environment.
Each deployment binds one seller UID to one PayPal merchant. Self-service
onboarding for multiple merchants uses [PayPal Multiparty](https://developer.paypal.com/platforms/seller-onboarding)
and requires an approved partner integration.

## Test PayPal Sandbox from two devices

1. [Start Docker with HTTPS](README.md#test-qr-payments-with-docker-and-https).
   Open the printed address on both devices. Authorize the host in Firebase
   Authentication and validate App Check for both browsers.
2. On the seller's device, sign in to Business with the assigned UID. Open
   **Charge**, add an in-stock product and generate a QR for an order of at
   least MXN $10. The app gets each price and stock level from Firestore.
3. On the buyer's device, sign in to **Personal** with a different Firebase
   account. Scan the QR, review the order, and choose **Continue to PayPal**.
4. Sign in to PayPal using a **Sandbox Personal** buyer account and approve
   the order. Return to IROS in the same browser. Verify the **payment
   confirmed** status, a purchase in Personal, and a sale in Business.
5. Repeat with cancellation and a reload. A canceled PayPal visit leaves the
   checkout available to the same buyer. A processing payment offers **Check
   payment with PayPal**. IROS records a confirmed capture once.

## Payment notifications

The buyer's return works with the local Docker instance. For asynchronous
capture notifications, register a public HTTPS endpoint at
**/api/payments/webhook** in the same PayPal Sandbox REST app. Subscribe to
**CHECKOUT.ORDER.APPROVED**, **PAYMENT.CAPTURE.COMPLETED** and
**PAYMENT.CAPTURE.DENIED**, and set **PAYPAL_WEBHOOK_ID** to the assigned ID.
IROS verifies the event against PayPal and reads the canonical order. An
approval event can complete checkout if the buyer closes the browser before
returning. Use a real Sandbox order to test the verification path. [PayPal webhook documentation](https://developer.paypal.com/api/rest/webhooks/rest/)

## Persistence and verification

- Order IDs, PayPal references and totals live in **instance/paypal-payments.sqlite3**.
  Docker retains the instance directory across restarts. Each authenticated
  seller or buyer sees their own history.
- An unstarted QR expires after 30 minutes. After the buyer starts checkout,
  only that buyer can resume it. Inventory is checked when the QR is created
  and adjusted manually after payment.
- Automated tests substitute PayPal and Firebase boundaries. Run the payment
  backend suite and **npm run test:payments**. A browser acceptance test needs
  configured seller and buyer Sandbox accounts.

[PayPal Sandbox accounts](https://developer.paypal.com/sandbox-testing/accounts) ·
[PayPal Orders v2](https://developer.paypal.com/api/orders/v2)
