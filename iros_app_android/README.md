# IROS Personal for Android

The Flutter app offers Home, Pay, Purchases and Payment Method. Settings lets you choose the appearance and configure your IROS Web instance. The navigation switches from a bottom bar on phones to a side rail on wider screens.

## Build and install

From `iros_app_android`, with Flutter and the Android SDK installed:

```sh
flutter pub get
flutter build apk --debug
```

Install `build/app/outputs/flutter-apk/app-debug.apk` on Android 7.0 (API 24) or later. This build uses a debug signature for device testing.

## Connect to IROS Web

1. Open **Ajustes → Dirección de IROS Web**, enter the HTTPS origin of your running IROS Web instance, and save. An origin contains the scheme, hostname and optional port, with no page path. It must be reachable from the phone and its certificate must be trusted by the browser.
2. In **Pagar**, scan an order QR or paste the order URL. IROS accepts order links from the configured origin only and asks before opening the order in the browser.
3. Sign in through IROS Web to review an order, see purchases or manage a test card. Checkout and confirmation use the existing IROS Web Stripe sandbox. See [the payment setup](../iros_web/PAYMENTS.md).

To distribute a build with the origin fixed, pass it at compile time:

```sh
flutter build apk --debug --dart-define=IROS_WEB_ORIGIN=https://iros.example.com
```

The QR scanner uses the Android camera. You can paste the order link if your device has no camera or you decline permission.
