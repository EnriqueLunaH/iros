# IROS

IROS helps small shops in Mexico and Latin America track inventory, understand their sales, and offer digital checkout.

## The problem and how IROS helps

In a neighborhood shop, stock counts may live in a notebook or depend on whoever is behind the counter. That makes it harder to know what is in stock, what needs reordering, and how much money the shop is making. When a shop accepts only cash, customers need to carry local currency. Unreliable internet makes digital tools harder to use during the workday, and a language barrier can complicate checkout.

- **IROS Business** brings the catalog, checkout, and sales together. Sellers can talk to Roni, the IROS assistant, to look up products or prepare an order with Gemini Live. The analytics dashboard shows sales revenue and top-selling products. Roni explains those figures in everyday language.
- **Inventory with intermittent connectivity.** Roni uses Firebase AI Logic to process written requests with Gemini in the cloud. If the connection drops and Gemini Nano is already installed, sellers can continue proposing inventory edits in an open Chrome tab. The seller reviews and approves each change. IROS keeps pending edits in the tab and syncs them to Firestore when the connection returns.
- **IROS Personal** lets shoppers enter a **five-digit code**, review their items and total, and see their purchase history. The code makes an order easy to share, and checkout works without a dedicated card terminal. Demo payments use PayPal Sandbox and require an internet connection. Once IROS verifies a payment, it updates both histories and records the seller's stock adjustment.

## 1. Install the web app

You need Git, Python 3.11 or later, and the [Firebase CLI](https://firebase.google.com/docs/cli). To test Gemini Nano, use a desktop version of Chrome that supports [Firebase AI Logic on-device inference](https://firebase.google.com/docs/ai-logic/hybrid/web/get-started).

```bash
git clone https://github.com/EnriqueLunaH/iros.git
cd iros/iros_web
python -m venv .venv
source .venv/bin/activate
cp .env.example .env
python -m pip install "https://raw.githubusercontent.com/EnriqueLunaH/reto-fira/fc67b02a0a2911dfef317658960fddf1a8f9ebb9/platform/vendor/flask_osbi-0.1.0-py3-none-any.whl" -r requirements.txt
```

In Windows PowerShell, activate the environment with `.\.venv\Scripts\Activate.ps1` and copy the template with `Copy-Item .env.example .env`. If you already have a `.env` file, fill in the missing variables. If the download fails during installation, [download the Flask-OSBI package from GitHub](https://github.com/EnriqueLunaH/reto-fira/blob/fc67b02a0a2911dfef317658960fddf1a8f9ebb9/platform/vendor/flask_osbi-0.1.0-py3-none-any.whl), save it in `iros_web`, and run `python -m pip install ./flask_osbi-0.1.0-py3-none-any.whl -r requirements.txt`. The repository includes the compiled frontend assets.

## 2. Set up Firebase

1. Create a project for IROS in the [Firebase console](https://console.firebase.google.com/). Open **Project settings → Your apps**, register a **Web** app, and copy its configuration into `iros_web/.env`.

   | Firebase field | `.env` variable |
   | --- | --- |
   | `apiKey` | `FIREBASE_API_KEY` |
   | `authDomain` | `FIREBASE_AUTH_DOMAIN` |
   | `projectId` | `FIREBASE_PROJECT_ID` |
   | `appId` | `FIREBASE_APP_ID` |

2. In **Authentication → Sign-in method**, enable **Google** and select a support email. Under **Settings → Authorized domains**, add `localhost`.
3. In **Firestore Database**, create the **`(default)`** database using **Standard** edition and **Native** mode. From `iros_web`, deploy the included rules to your test project. Replace `YOUR_PROJECT_ID` with your Firebase project ID.

   ```bash
   firebase login
   firebase deploy --only firestore:rules --project YOUR_PROJECT_ID
   ```

4. In **Firebase AI Logic**, select **Gemini Developer API** and enable the services requested by the setup wizard. In **App Check → APIs**, verify that enforcement is enabled for Firebase AI Logic. Keep `FIREBASE_APP_CHECK_DEBUG=true` in `.env` for local testing. [Firebase AI Logic setup guide](https://firebase.google.com/docs/ai-logic/hybrid/web/get-started)

## 3. Set up PayPal Sandbox

You can test inventory and Roni before completing this section. To test checkout, use separate Sandbox accounts for the platform, seller, and buyer.

1. In [PayPal Developer](https://developer.paypal.com/dashboard/), open **Sandbox → Apps & Credentials** and create or select a **Platform** REST app. Copy its **Client ID** into `PAYPAL_CLIENT_ID` and its **Secret** into `PAYPAL_CLIENT_SECRET` in `.env`. [PayPal platform setup](https://developer.paypal.com/platforms/get-started)
2. Under **Testing Tools → Sandbox Accounts**, find the Business account associated with the app. Sign in to [PayPal Sandbox](https://www.sandbox.paypal.com/) with that account and open **Account Settings → Business information**. Copy its **PayPal Merchant ID** into `PAYPAL_PARTNER_MERCHANT_ID`. If PayPal assigned you a **Partner Attribution ID**, put it in `PAYPAL_PARTNER_BN_CODE`.
3. Under **Sandbox Accounts**, create or select a separate **Business** account for the seller and a **Personal** account for the buyer. Use their Sandbox credentials when PayPal prompts you during testing.
4. Keep `PAYMENT_PUBLIC_URL=http://localhost:5001` for testing on one computer. For other devices, set it to the HTTPS origin both devices will use. To receive asynchronous events, register `https://YOUR_DOMAIN/api/payments/webhook` in the same Sandbox app and put the resulting webhook ID in `PAYPAL_WEBHOOK_ID`. [IROS webhook configuration and events](iros_web/PAYMENTS.md#webhooks)

Keep `PAYPAL_CLIENT_SECRET` and debug tokens private. Git ignores `iros_web/.env`.

## 4. Start IROS and register your browser

From `iros_web`, with the virtual environment active, run `python app.py` and open [IROS on localhost](http://localhost:5001/). Select **English** from the language menu, then open **Sign in → Business**. On the sign-in screen, click **Copy token** in the Firebase App Check panel. In the Firebase console, open **App Check → your web app → Manage debug tokens** and register the token. Reload IROS and sign in with Google. Register a token for each browser profile or device you use in debug mode. [App Check for local development](https://firebase.google.com/docs/app-check/web/debug-provider)

## 5. Test both workflows

### Cloud and offline inventory

1. Set up the Chrome Prompt API using the [Firebase guide for Chrome](https://firebase.google.com/docs/ai-logic/hybrid/web/get-started). In **Business → Settings → Roni**, click **Download Nano** and wait for **Nano is ready to use offline**. Open **My store** to load the catalog.
2. While online, type `Create a product named Whole wheat bread, priced at 30 MXN, with 20 units in stock.` Verify that Roni shows **In the cloud**, then review and approve the proposal.
3. Keep the tab open and disconnect from the internet. Type `Set the stock of Whole wheat bread to 15 units.` Verify that Roni shows **On this device**, approve the change, and check that it appears as pending in **My store**.
4. Reconnect and wait for Firestore to confirm the update. Verify that the catalog shows 15 units.

To test Gemini Live, reconnect, open Roni from the sidebar, enable the microphone, and ask how many units of whole wheat bread are in stock.

### Five-digit checkout

1. In **Business → Settings → Payments**, click **Link PayPal Business**. Sign in with the Sandbox seller account and give IROS permission. If **Verify PayPal link** appears when you return, click it.
2. In **Business → Take payments**, add an item that is in stock. With a total of at least **10 MXN**, click **Generate payment code**.
3. Open **IROS Personal** in a second browser profile and sign in with a different Google account. Open **Pay for an order**, enter the five digits, review the total, and select **Pay with PayPal**. Approve the payment with the Sandbox Personal account. When you return, select **Confirm payment in IROS**.
4. Check **Sales** and **My purchases**. With the Business session active, verify that the catalog reflects the stock adjustment. [Test PayPal Sandbox on two devices](iros_web/PAYMENTS.md#test-paypal-sandbox-from-two-devices)

To test from another device on the same network, follow the [Docker and HTTPS guide](iros_web/README.md#test-payments-with-docker-and-https). That setup uses a local checkout of the Flask-OSBI source.
