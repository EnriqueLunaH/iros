import 'package:flutter/material.dart';

const ink = Color(0xFF151515);
const cream = Color(0xFFFFFAEF);
const surface = Color(0xFFFFF0C7);
const lime = Color(0xFFB9F45D);
const blue = Color(0xFFB7D7FF);
const pink = Color(0xFFFF9FD0);
const yellow = Color(0xFFFFDF50);

void main() => runApp(const IrosApp());

class IrosApp extends StatefulWidget {
  const IrosApp({super.key});

  @override
  State<IrosApp> createState() => _IrosAppState();
}

class _IrosAppState extends State<IrosApp> {
  ThemeMode _themeMode = ThemeMode.light;

  @override
  Widget build(BuildContext context) {
    final light = ThemeData(
      useMaterial3: true,
      fontFamily: 'Bricolage',
      scaffoldBackgroundColor: cream,
      colorScheme: ColorScheme.fromSeed(
        seedColor: lime,
        brightness: Brightness.light,
        surface: cream,
        primary: ink,
      ),
      appBarTheme: const AppBarTheme(backgroundColor: cream, foregroundColor: ink),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: cream,
        indicatorColor: lime,
        labelTextStyle: WidgetStateProperty.resolveWith((states) => TextStyle(
              fontWeight: states.contains(WidgetState.selected) ? FontWeight.w800 : FontWeight.w600,
              fontSize: 12,
              color: ink,
            )),
      ),
    );
    final dark = ThemeData(
      useMaterial3: true,
      fontFamily: 'Bricolage',
      brightness: Brightness.dark,
      scaffoldBackgroundColor: const Color(0xFF211F1B),
      colorScheme: ColorScheme.fromSeed(
        seedColor: lime,
        brightness: Brightness.dark,
        surface: const Color(0xFF211F1B),
        primary: lime,
      ),
    );
    return MaterialApp(
      title: 'IROS Personal',
      debugShowCheckedModeBanner: false,
      theme: light,
      darkTheme: dark,
      themeMode: _themeMode,
      home: PersonalHome(
        darkMode: _themeMode == ThemeMode.dark,
        onThemeChanged: (enabled) => setState(() => _themeMode = enabled ? ThemeMode.dark : ThemeMode.light),
      ),
    );
  }
}

class PersonalHome extends StatefulWidget {
  const PersonalHome({super.key, required this.darkMode, required this.onThemeChanged});

  final bool darkMode;
  final ValueChanged<bool> onThemeChanged;

  @override
  State<PersonalHome> createState() => _PersonalHomeState();
}

class _PersonalHomeState extends State<PersonalHome> {
  int _selected = 0;

  static const _titles = ['Inicio', 'Pagar con QR', 'Mis compras', 'Método de pago'];
  static const _icons = [Icons.home_outlined, Icons.qr_code_scanner, Icons.receipt_long_outlined, Icons.credit_card_outlined];

  @override
  Widget build(BuildContext context) {
    final wide = MediaQuery.sizeOf(context).width >= 720;
    final content = _page(context);
    return Scaffold(
      body: SafeArea(
        child: Row(
          children: [
            if (wide) _sidebar(context),
            Expanded(
              child: Center(
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 760),
                  child: Column(
                    children: [
                      _header(context),
                      Expanded(child: SingleChildScrollView(padding: const EdgeInsets.fromLTRB(20, 12, 20, 24), child: content)),
                    ],
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
      bottomNavigationBar: wide
          ? null
          : NavigationBar(
              selectedIndex: _selected,
              onDestinationSelected: (value) => setState(() => _selected = value),
              destinations: const [
                NavigationDestination(icon: Icon(Icons.home_outlined), selectedIcon: Icon(Icons.home), label: 'Inicio'),
                NavigationDestination(icon: Icon(Icons.qr_code_scanner), label: 'Pagar'),
                NavigationDestination(icon: Icon(Icons.receipt_long_outlined), label: 'Compras'),
                NavigationDestination(icon: Icon(Icons.credit_card_outlined), label: 'Tarjeta'),
              ],
            ),
    );
  }

  Widget _header(BuildContext context) => Padding(
        padding: const EdgeInsets.fromLTRB(20, 16, 20, 8),
        child: Row(
          children: [
            const _Brand(),
            const Spacer(),
            IconButton(
              tooltip: widget.darkMode ? 'Activar modo claro' : 'Activar modo oscuro',
              onPressed: () => widget.onThemeChanged(!widget.darkMode),
              icon: Icon(widget.darkMode ? Icons.light_mode_outlined : Icons.dark_mode_outlined),
            ),
            if (!wideScreen(context))
              PopupMenuButton<int>(
                tooltip: 'Más opciones',
                onSelected: (value) => setState(() => _selected = value),
                itemBuilder: (context) => const [
                  PopupMenuItem(value: 0, child: Text('Inicio')),
                  PopupMenuItem(value: 1, child: Text('Pagar con QR')),
                  PopupMenuItem(value: 2, child: Text('Mis compras')),
                  PopupMenuItem(value: 3, child: Text('Método de pago')),
                ],
              ),
          ],
        ),
      );

  Widget _sidebar(BuildContext context) => Container(
        width: 248,
        decoration: const BoxDecoration(border: Border(right: BorderSide(color: Color(0x22151515), width: 2))),
        padding: const EdgeInsets.all(22),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const _Brand(),
            const SizedBox(height: 40),
            for (var i = 0; i < _titles.length; i++)
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: ListTile(
                  selected: _selected == i,
                  selectedTileColor: lime,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                  leading: Icon(_icons[i]),
                  title: Text(_titles[i], style: const TextStyle(fontWeight: FontWeight.w700)),
                  onTap: () => setState(() => _selected = i),
                ),
              ),
            const Spacer(),
            const Text('PERSONAL', style: TextStyle(fontSize: 12, letterSpacing: 1.2, fontWeight: FontWeight.w700)),
          ],
        ),
      );

  Widget _page(BuildContext context) {
    final page = switch (_selected) {
      1 => _scanPage(),
      2 => _purchasesPage(),
      3 => _paymentPage(),
      _ => _overviewPage(),
    };
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text(_titles[_selected], style: Theme.of(context).textTheme.headlineMedium?.copyWith(fontWeight: FontWeight.w800, letterSpacing: -1.2)),
      const SizedBox(height: 20),
      page,
    ]);
  }

  Widget _overviewPage() => Column(children: [
        _CardPanel(
          color: surface,
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            const Text('Tu espacio personal', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800)),
            const SizedBox(height: 8),
            const Text('Paga con el QR de tu tienda y consulta tus compras en IROS.', style: TextStyle(fontSize: 16, height: 1.4)),
            const SizedBox(height: 18),
            _ActionButton(label: 'Pagar con QR', icon: Icons.qr_code_scanner, onTap: () => setState(() => _selected = 1)),
          ]),
        ),
        const SizedBox(height: 16),
        _CardPanel(child: Column(children: [
          _ActionRow(icon: Icons.receipt_long_outlined, label: 'Ver mis compras', onTap: () => setState(() => _selected = 2)),
          const Divider(height: 20),
          _ActionRow(icon: Icons.credit_card_outlined, label: 'Método de pago', onTap: () => setState(() => _selected = 3)),
        ])),
        const SizedBox(height: 16),
        const _Note(text: 'La vista previa usa datos de demostración.'),
      ]);

  Widget _scanPage() => Column(children: [
        _CardPanel(color: blue, child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const _SectionTitle(icon: Icons.qr_code_scanner, title: 'Escanear con la cámara'),
          const SizedBox(height: 8),
          const Text('Apunta al QR de la tienda y toca el código cuando quede resaltado.', style: TextStyle(fontSize: 16, height: 1.4)),
          const SizedBox(height: 18),
          _ActionButton(label: 'Abrir cámara', icon: Icons.camera_alt_outlined, onTap: () => _showMessage('El escáner estará disponible en la siguiente versión.')),
        ])),
        const SizedBox(height: 16),
        _CardPanel(color: yellow, child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: const [
          _SectionTitle(icon: Icons.link, title: 'Abrir con un enlace'),
          SizedBox(height: 8),
          Text('Para revisar una orden, abre un enlace de pago de IROS en tu navegador.', style: TextStyle(fontSize: 16, height: 1.4)),
        ])),
      ]);

  Widget _purchasesPage() => _CardPanel(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: const [
        _SectionTitle(icon: Icons.receipt_long_outlined, title: 'Historial de pagos'),
        SizedBox(height: 10),
        Text('Consulta tus pagos confirmados con tu cuenta de IROS.', style: TextStyle(fontSize: 16, height: 1.4)),
        SizedBox(height: 18),
        _EmptyState(icon: Icons.inbox_outlined, title: 'Todavía no hay compras', subtitle: 'Tus pagos aparecerán aquí cuando completes una compra.'),
      ]));

  Widget _paymentPage() => _CardPanel(color: pink, child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: const [
        _SectionTitle(icon: Icons.credit_card_outlined, title: 'Tarjeta de prueba'),
        SizedBox(height: 10),
        Text('Administra tu tarjeta de prueba desde tu cuenta de IROS.', style: TextStyle(fontSize: 16, height: 1.4)),
        SizedBox(height: 18),
        _EmptyState(icon: Icons.lock_outline, title: 'Método protegido', subtitle: 'Los datos de pago se gestionan de forma segura en IROS Web.'),
      ]));

  void _showMessage(String message) => ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message)));
}

bool wideScreen(BuildContext context) => MediaQuery.sizeOf(context).width >= 720;

class _Brand extends StatelessWidget {
  const _Brand();

  @override
  Widget build(BuildContext context) => Row(mainAxisSize: MainAxisSize.min, children: [
        SizedBox(width: 42, height: 42, child: Stack(children: [
          Positioned(left: 2, top: 4, child: Transform.rotate(angle: -.15, child: Container(width: 15, height: 15, decoration: BoxDecoration(color: yellow, border: Border.all(color: ink, width: 2), borderRadius: BorderRadius.circular(3))))),
          Positioned(right: 3, top: 3, child: Container(width: 13, height: 13, decoration: BoxDecoration(color: pink, shape: BoxShape.circle, border: Border.all(color: ink, width: 2)))),
          Positioned(left: 5, bottom: 5, child: Transform.rotate(angle: -.13, child: Container(width: 34, height: 13, decoration: BoxDecoration(color: lime, border: Border.all(color: ink, width: 2), borderRadius: BorderRadius.circular(3))))),
        ])),
        const SizedBox(width: 8),
        const Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('IROS', style: TextStyle(fontSize: 24, height: 1, fontWeight: FontWeight.w800, letterSpacing: -1.5)),
          SizedBox(height: 3),
          Text('PERSONAL', style: TextStyle(fontSize: 10, letterSpacing: 1.3, fontWeight: FontWeight.w700)),
        ]),
      ]);
}

class _CardPanel extends StatelessWidget {
  const _CardPanel({required this.child, this.color});
  final Widget child;
  final Color? color;

  @override
  Widget build(BuildContext context) => Container(
        width: double.infinity,
        padding: const EdgeInsets.all(20),
        decoration: BoxDecoration(color: color ?? Theme.of(context).colorScheme.surface, border: Border.all(color: ink, width: 2), borderRadius: BorderRadius.circular(20), boxShadow: const [BoxShadow(color: Color(0x22151515), offset: Offset(0, 4), blurRadius: 0)]),
        child: child,
      );
}

class _SectionTitle extends StatelessWidget {
  const _SectionTitle({required this.icon, required this.title});
  final IconData icon;
  final String title;
  @override
  Widget build(BuildContext context) => Row(children: [Icon(icon, size: 22), const SizedBox(width: 10), Expanded(child: Text(title, style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w800)))]);
}

class _ActionButton extends StatelessWidget {
  const _ActionButton({required this.label, required this.icon, required this.onTap});
  final String label;
  final IconData icon;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => SizedBox(width: double.infinity, child: FilledButton.icon(onPressed: onTap, icon: Icon(icon), label: Text(label), style: FilledButton.styleFrom(backgroundColor: ink, foregroundColor: Colors.white, minimumSize: const Size(48, 52), textStyle: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)))));
}

class _ActionRow extends StatelessWidget {
  const _ActionRow({required this.icon, required this.label, required this.onTap});
  final IconData icon;
  final String label;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => InkWell(onTap: onTap, borderRadius: BorderRadius.circular(12), child: Padding(padding: const EdgeInsets.symmetric(vertical: 8), child: Row(children: [Icon(icon), const SizedBox(width: 12), Expanded(child: Text(label, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700))), const Icon(Icons.chevron_right)])));
}

class _Note extends StatelessWidget {
  const _Note({required this.text});
  final String text;
  @override
  Widget build(BuildContext context) => Row(children: [const Icon(Icons.info_outline, size: 18), const SizedBox(width: 8), Expanded(child: Text(text, style: const TextStyle(fontSize: 14)))]);
}

class _EmptyState extends StatelessWidget {
  const _EmptyState({required this.icon, required this.title, required this.subtitle});
  final IconData icon;
  final String title;
  final String subtitle;
  @override
  Widget build(BuildContext context) => Container(width: double.infinity, padding: const EdgeInsets.all(18), decoration: BoxDecoration(color: Theme.of(context).brightness == Brightness.dark ? const Color(0xFF292722) : cream, borderRadius: BorderRadius.circular(16), border: Border.all(color: ink.withValues(alpha: .16))), child: Column(children: [Icon(icon, size: 30), const SizedBox(height: 8), Text(title, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 17)), const SizedBox(height: 4), Text(subtitle, textAlign: TextAlign.center, style: const TextStyle(fontSize: 14, height: 1.4))]));
}
