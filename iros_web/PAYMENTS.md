# PayPal Sandbox for IROS

IROS uses a PayPal Sandbox Platform REST app. A Business seller grants permission
once in PayPal. A signed-in buyer enters the five-digit code to open and review
the order. PayPal Sandbox handles authorization, and IROS verifies the Orders v2
capture before showing the confirmation on both devices.

## Configure the sandbox

1. In [PayPal Developer](https://developer.paypal.com/dashboard/), open
   **Sandbox → Apps & Credentials**. Use a **Platform** REST app. In **Testing
   Tools → Sandbox Accounts**, obtain the credentials for the sandbox account
   associated with that app, typically named **Platform Partner App**.
2. Sign into [PayPal Sandbox](https://www.sandbox.paypal.com/) with that platform
   account. Open **Account Settings → Business information** and locate
   **PayPal Merchant ID**. Keep this ID separate from the platform Client ID.
3. Enter the following in the server's local `.env` file. Use the tracked
   `.env.example` as a template and keep all sandbox credentials on the server.

| Setting | Value |
| --- | --- |
| PAYPAL_CLIENT_ID | Platform REST app client ID |
| PAYPAL_CLIENT_SECRET | Platform REST app client secret |
| PAYPAL_PARTNER_MERCHANT_ID | Merchant ID of the Platform Partner App's Sandbox account |
| PAYPAL_PARTNER_BN_CODE | Partner Attribution ID assigned by PayPal |
| PAYMENT_PUBLIC_URL | HTTPS origin where the buyer and seller can open IROS. Docker supplies the selected origin. |
| PAYPAL_WEBHOOK_ID | Webhook ID from the same Sandbox Platform app, when configured |

## Test PayPal Sandbox from two devices

1. [Start Docker with HTTPS](README.md#test-payments-with-docker-and-https).
   Open the printed origin on both devices and validate Firebase Authentication
   and App Check for both browsers.
2. In **Business → Settings → PayPal Sandbox**, click **Link PayPal Business**.
   Sign in with the Sandbox Business seller account and grant IROS permission.
3. In **Business → Charge**, add an in-stock item to an order of at least
   MXN $10 and select **Generate code**.
4. On a separate device, sign in to IROS and open **Personal → Pay for an order**.
   Enter the five digits, review the total and products, and select **Pay with
   PayPal**. Use the distinct Sandbox Personal buyer account to approve the order.
   Return to IROS and select **Confirm payment in IROS**. Verify the result
   on both screens and in both histories.
5. Repeat with a code from a second linked Business account. If PayPal requires
   additional verification or declines the payment, IROS displays the outcome.

## Webhooks

For asynchronous status and revocations, register a public HTTPS listener at
**/api/payments/webhook** in the same Sandbox Platform app. Subscribe to
**CHECKOUT.ORDER.APPROVED**, **PAYMENT.CAPTURE.COMPLETED**,
**PAYMENT.CAPTURE.DENIED**, and **MERCHANT.PARTNER-CONSENT.REVOKED**. Set **PAYPAL_WEBHOOK_ID** to the assigned ID.
IROS verifies these events with PayPal before reconciling captures or removing
revoked links. [PayPal webhook verification](https://developer.paypal.com/api/rest/webhooks/rest/)

## Persistence and verification

- Seller links, orders, and codes are stored in `instance/paypal-platform.sqlite3`.
- The five-digit code expires after 5 minutes. It associates the order with the
  first signed-in buyer. Each account can submit five attempts in a five-minute
  window. Only that buyer can resume checkout. Unpaid orders expire after 30
  minutes if checkout has not created a PayPal order.
- A verified capture records a stock adjustment for each SKU in the sale. The
  seller's Business session automatically applies queued adjustments to
  Firestore, including sales confirmed while the seller was away. Firestore
  updates the products and creates an immutable receipt for the order in one
  commit. Publish the current `firestore.rules` when deploying this feature.
  Stock stops at zero and the receipt tracks any shortage. Earlier sales are
  left as recorded.
- The automated tests substitute the PayPal and Firebase boundaries. To test
  against PayPal Sandbox, use distinct seller and buyer accounts.
