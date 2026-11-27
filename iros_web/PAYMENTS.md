# PayPal Sandbox for IROS

IROS uses a PayPal Sandbox Platform REST app. A Business seller grants permission
once in PayPal. A Personal buyer saves a PayPal Wallet once. For each purchase,
the buyer opens an IROS QR, reviews the order, and confirms the payment in IROS.
The server uses PayPal Orders v2 and confirms the transaction before recording it.

## Configure the sandbox

1. In [PayPal Developer](https://developer.paypal.com/dashboard/), open
   **Sandbox → Apps & Credentials**. Use a **Platform** REST app. In **Testing
   Tools → Sandbox Accounts**, obtain the credentials for the sandbox account
   associated with that app, typically named **Platform Partner App**.
2. Sign into [PayPal Sandbox](https://www.sandbox.paypal.com/) with that platform
   account. Open **Account Settings → Business information** and locate
   **PayPal Merchant ID**. Keep this ID separate from the platform Client ID.
3. Enter the following in the server's local .env file. Enable platform-level
   PayPal Wallet vaulting and reference transactions for your Sandbox app.
   PayPal may need to enable these capabilities. See the
   [platform setup guide](https://developer.paypal.com/platforms/create-account/)
   and the [platform Wallet guide](https://developer.paypal.com/platforms/checkout/save-payment-methods/purchase-later/payment-tokens-api/paypal/).

| Setting | Value |
| --- | --- |
| PAYPAL_CLIENT_ID | Platform REST app client ID |
| PAYPAL_CLIENT_SECRET | Platform REST app client secret |
| PAYPAL_PARTNER_MERCHANT_ID | Merchant ID of the Platform Partner App's Sandbox account |
| PAYPAL_PARTNER_BN_CODE | Partner Attribution ID assigned by PayPal |
| PAYMENT_PUBLIC_URL | HTTPS origin where the buyer and seller can open IROS. Docker supplies the selected origin. |
| PAYPAL_WEBHOOK_ID | Webhook ID from the same Sandbox Platform app, when configured |

If Sandbox returns **NOT_ENABLED_TO_VAULT_PAYMENT_SOURCE**, check that Vault is
enabled for PayPal Wallet in the Sandbox app. Ask your PayPal representative to
verify platform-level Wallet vaulting and reference transactions for that app if
the option is unavailable or the error persists. Include the PayPal debug reference
returned by IROS. [PayPal Wallet eligibility and setup](https://developer.paypal.com/api/payment-tokens/save-without-purchase/paypal)

## Test PayPal Sandbox from two devices

1. [Start Docker with HTTPS](README.md#test-qr-payments-with-docker-and-https).
   Open the printed origin on both devices and validate Firebase Authentication
   and App Check for both browsers.
2. In **Business → Settings → PayPal Sandbox**, click **Link PayPal Business**.
   Sign in with the separate Sandbox Business seller account and grant IROS
   permission. Return to IROS. The server checks the referral, the permissions
   and whether the merchant can receive payments before enabling QR creation.
3. In **Personal → Payment method**, click **Link PayPal Personal**. Sign in
   with the Sandbox Personal buyer account and approve saving the Wallet.
   The same button is available in a QR order when the buyer needs to link.
4. In Business, add an in-stock item to a test order of at least MXN $10 and
   generate the QR. In Personal, scan the QR, review the products and the total,
   and click **Pay with PayPal**. The page stays in IROS. Verify the payment
   confirmation, the buyer's purchase history and the seller's sales history.
5. Repeat with a QR from a second linked Business account. PayPal may decline an
   individual attempt or require additional verification. IROS shows the outcome
   on the order and only records a confirmed capture.

## Webhooks

For asynchronous status and revocations, register a public HTTPS listener at
**/api/payments/webhook** in the same Sandbox Platform app. Subscribe to
**CHECKOUT.ORDER.APPROVED**, **PAYMENT.CAPTURE.COMPLETED**,
**PAYMENT.CAPTURE.DENIED**, **MERCHANT.PARTNER-CONSENT.REVOKED**, and
**VAULT.PAYMENT-TOKEN.DELETED**. Set **PAYPAL_WEBHOOK_ID** to the assigned ID.
IROS verifies these events with PayPal before reconciling captures or removing
revoked links. [PayPal webhook verification](https://developer.paypal.com/api/rest/webhooks/rest/)

## Persistence and verification

- Verified account links, Wallet token references and orders are stored on the
  server in **instance/paypal-platform.sqlite3**. The browser receives the link
  status and approved destination URLs during setup.
- Each QR expires after 30 minutes if checkout has not produced a PayPal order.
  Inventory is checked when the QR is created. Adjust stock after payment.
- The payment tests substitute the PayPal and Firebase boundaries. Browser
  acceptance uses separate Sandbox Business sellers and a Sandbox Personal buyer.
