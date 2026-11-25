import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:iros_app/main.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:shared_preferences_platform_interface/in_memory_shared_preferences_async.dart';
import 'package:shared_preferences_platform_interface/shared_preferences_async_platform_interface.dart';

void main() {
  testWidgets('Personal keeps the order scanner behind origin setup', (
    tester,
  ) async {
    final originalPlatform = SharedPreferencesAsyncPlatform.instance;
    SharedPreferencesAsyncPlatform.instance =
        InMemorySharedPreferencesAsync.empty();
    addTearDown(
      () => SharedPreferencesAsyncPlatform.instance = originalPlatform,
    );

    await tester.pumpWidget(IrosApp(preferences: SharedPreferencesAsync()));
    expect(find.text('IROS Personal'), findsOneWidget);

    await tester.tap(find.text('Pagar'));
    await tester.pumpAndSettle();

    expect(find.text('Pagar con QR'), findsOneWidget);
    expect(find.text('Configurar IROS Web'), findsOneWidget);
    final cameraButton = tester.widget<FilledButton>(
      find.widgetWithText(FilledButton, 'Abrir cámara'),
    );
    expect(cameraButton.onPressed, isNull);
  });
}
