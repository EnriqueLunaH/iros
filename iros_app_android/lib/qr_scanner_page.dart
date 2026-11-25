import 'package:flutter/material.dart';
import 'package:mobile_scanner/mobile_scanner.dart';

import 'iros_web_links.dart';

class QrScannerPage extends StatefulWidget {
  const QrScannerPage({required this.links, super.key});

  final IrosWebLinks links;

  @override
  State<QrScannerPage> createState() => _QrScannerPageState();
}

class _QrScannerPageState extends State<QrScannerPage> {
  bool _finished = false;
  bool _rejectedCode = false;

  void _detect(BarcodeCapture capture) {
    if (_finished || !mounted || ModalRoute.of(context)?.isCurrent != true) {
      return;
    }
    for (final barcode in capture.barcodes) {
      if (barcode.format != BarcodeFormat.qrCode) continue;
      final value = barcode.rawValue;
      final order = value == null ? null : widget.links.order(value);
      if (order != null) {
        _finished = true;
        Navigator.pop(context, order);
        return;
      }
    }
    if (!_rejectedCode) setState(() => _rejectedCode = true);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Escanear QR')),
    body: SafeArea(
      top: false,
      child: Column(
        children: [
          Expanded(
            child: MobileScanner(
              onDetect: _detect,
              errorBuilder: (context, error) => Center(
                child: Padding(
                  padding: const EdgeInsets.all(24),
                  child: Text(
                    error.errorCode == MobileScannerErrorCode.permissionDenied
                        ? 'Activa el permiso de cámara en los ajustes de Android o pega el enlace de la orden.'
                        : 'La cámara no está disponible. Puedes pegar el enlace de la orden.',
                    textAlign: TextAlign.center,
                  ),
                ),
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 16, 20, 4),
            child: Semantics(
              liveRegion: true,
              child: Text(
                _rejectedCode
                    ? 'Este código no es una orden de ${widget.links.origin.authority}.'
                    : 'Apunta la cámara al QR de tu orden.',
                textAlign: TextAlign.center,
              ),
            ),
          ),
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('Volver para pegar el enlace'),
          ),
        ],
      ),
    ),
  );
}
