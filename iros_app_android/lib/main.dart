import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:url_launcher/url_launcher.dart';

import 'iros_web_links.dart';
import 'qr_scanner_page.dart';

const _ink = Color(0xFF151515);
const _cream = Color(0xFFFFFAEF);
const _lime = Color(0xFFB9F45D);
const _blue = Color(0xFFB7D7FF);
const _pink = Color(0xFFFF9FD0);
const _yellow = Color(0xFFFFDF50);
const _originKey = 'iros.webOrigin';
const _themeKey = 'iros.themeMode';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final preferences = SharedPreferencesAsync();
  var theme = ThemeMode.system;
  IrosWebLinks? links;
  try {
    final savedTheme = await preferences.getString(_themeKey);
    theme =
        ThemeMode.values.where((mode) => mode.name == savedTheme).firstOrNull ??
        ThemeMode.system;
    links = IrosWebLinks.parseOrigin(
      await preferences.getString(_originKey) ?? '',
    );
  } on PlatformException {
    // The app can still launch when its local preferences are unavailable.
  }
  final fixedLinks = IrosWebLinks.parseOrigin(IrosWebLinks.configuredOrigin);
  runApp(
    IrosApp(
      preferences: preferences,
      initialTheme: theme,
      initialLinks: fixedLinks ?? links,
      fixedOrigin: fixedLinks != null,
    ),
  );
}

class IrosApp extends StatefulWidget {
  const IrosApp({
    super.key,
    required this.preferences,
    this.initialTheme = ThemeMode.system,
    this.initialLinks,
    this.fixedOrigin = false,
  });

  final SharedPreferencesAsync preferences;
  final ThemeMode initialTheme;
  final IrosWebLinks? initialLinks;
  final bool fixedOrigin;

  @override
  State<IrosApp> createState() => _IrosAppState();
}

class _IrosAppState extends State<IrosApp> {
  late ThemeMode _theme = widget.initialTheme;
  late IrosWebLinks? _links = widget.initialLinks;

  Future<void> _saveSettings(IrosWebLinks? links, ThemeMode theme) async {
    await widget.preferences.setString(_themeKey, theme.name);
    if (!widget.fixedOrigin) {
      if (links == null) {
        await widget.preferences.remove(_originKey);
      } else {
        await widget.preferences.setString(_originKey, links.origin.toString());
      }
    }
    if (!mounted) return;
    setState(() {
      _theme = theme;
      _links = links;
    });
  }

  ThemeData _buildTheme(Brightness brightness) {
    final dark = brightness == Brightness.dark;
    final background = dark ? const Color(0xFF211F1B) : _cream;
    final colors = ColorScheme.fromSeed(
      seedColor: _lime,
      brightness: brightness,
      surface: background,
      primary: dark ? _lime : _ink,
      onPrimary: dark ? _ink : _cream,
    );
    return ThemeData(
      fontFamily: 'Bricolage',
      colorScheme: colors,
      scaffoldBackgroundColor: background,
      appBarTheme: AppBarTheme(backgroundColor: background),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: background,
        indicatorColor: _lime,
      ),
      navigationRailTheme: NavigationRailThemeData(
        backgroundColor: background,
        indicatorColor: _lime,
      ),
      inputDecorationTheme: const InputDecorationTheme(
        border: OutlineInputBorder(),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: _lime,
          foregroundColor: _ink,
          minimumSize: const Size(48, 48),
          textStyle: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) => MaterialApp(
    title: 'IROS Personal',
    debugShowCheckedModeBanner: false,
    theme: _buildTheme(Brightness.light),
    darkTheme: _buildTheme(Brightness.dark),
    themeMode: _theme,
    home: _PersonalHome(
      links: _links,
      theme: _theme,
      fixedOrigin: widget.fixedOrigin,
      onSave: _saveSettings,
    ),
  );
}

enum _Section {
  home('Inicio', 'Inicio', Icons.home_outlined),
  scan('Pagar', 'Pagar con QR', Icons.qr_code_scanner),
  purchases('Compras', 'Mis compras', Icons.receipt_long_outlined),
  methods('Tarjeta', 'Método de pago', Icons.credit_card_outlined);

  const _Section(this.label, this.title, this.icon);
  final String label;
  final String title;
  final IconData icon;
}

class _PersonalHome extends StatefulWidget {
  const _PersonalHome({
    required this.links,
    required this.theme,
    required this.fixedOrigin,
    required this.onSave,
  });

  final IrosWebLinks? links;
  final ThemeMode theme;
  final bool fixedOrigin;
  final Future<void> Function(IrosWebLinks?, ThemeMode) onSave;

  @override
  State<_PersonalHome> createState() => _PersonalHomeState();
}

class _PersonalHomeState extends State<_PersonalHome> {
  _Section _section = _Section.home;
  final _paymentLink = TextEditingController();
  String? _linkError;
  bool _openingBrowser = false;

  @override
  void dispose() {
    _paymentLink.dispose();
    super.dispose();
  }

  void _select(int index) {
    FocusScope.of(context).unfocus();
    setState(() => _section = _Section.values[index]);
  }

  Future<void> _settings() => Navigator.of(context).push<void>(
    MaterialPageRoute(
      builder: (_) => _SettingsPage(
        links: widget.links,
        theme: widget.theme,
        fixedOrigin: widget.fixedOrigin,
        onSave: widget.onSave,
      ),
    ),
  );

  Future<void> _open(Uri uri) async {
    if (_openingBrowser) return;
    _openingBrowser = true;
    var opened = false;
    try {
      opened = await launchUrl(uri, mode: LaunchMode.externalApplication);
    } on PlatformException {
      // Surface the same recovery message as a missing browser.
    } finally {
      _openingBrowser = false;
    }
    if (!mounted || opened) return;
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(
        content: Text('No se pudo abrir el navegador. Inténtalo de nuevo.'),
      ),
    );
  }

  Future<void> _scan() async {
    final links = widget.links;
    if (links == null) return;
    FocusScope.of(context).unfocus();
    final order = await Navigator.of(
      context,
    ).push<Uri>(MaterialPageRoute(builder: (_) => QrScannerPage(links: links)));
    if (!mounted || order == null) return;
    if (_linkError != null) setState(() => _linkError = null);
    await _confirm(order);
  }

  Future<void> _reviewLink() async {
    final links = widget.links;
    if (links == null) return;
    final order = links.order(_paymentLink.text);
    setState(
      () => _linkError = order == null
          ? 'Pega un enlace de orden HTTPS de ${links.origin.authority}.'
          : null,
    );
    if (order != null) await _confirm(order);
  }

  Future<void> _confirm(Uri order) async {
    FocusScope.of(context).unfocus();
    final approved = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Revisar orden'),
        content: Text(
          'Se abrirá ${order.authority} en tu navegador. Allí podrás revisar el importe y confirmar el pago.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('Cancelar'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Abrir orden'),
          ),
        ],
      ),
    );
    if (mounted && approved == true) await _open(order);
  }

  @override
  Widget build(BuildContext context) {
    final wide = MediaQuery.sizeOf(context).width >= 720;
    return Scaffold(
      appBar: AppBar(
        title: const _Brand(),
        actions: [
          IconButton(
            tooltip: 'Ajustes',
            onPressed: _settings,
            icon: const Icon(Icons.settings_outlined),
          ),
        ],
      ),
      body: SafeArea(
        top: false,
        bottom: wide,
        child: Row(
          children: [
            if (wide) ...[
              NavigationRail(
                extended: true,
                scrollable: true,
                selectedIndex: _section.index,
                onDestinationSelected: _select,
                selectedIconTheme: const IconThemeData(color: _ink),
                destinations: [
                  for (final section in _Section.values)
                    NavigationRailDestination(
                      icon: Icon(section.icon),
                      label: Text(section.label),
                    ),
                ],
              ),
              const VerticalDivider(width: 1),
            ],
            Expanded(
              child: Align(
                alignment: Alignment.topCenter,
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 680),
                  child: ListView(
                    key: ValueKey(_section),
                    padding: const EdgeInsets.fromLTRB(20, 20, 20, 24),
                    children: [
                      Semantics(
                        header: true,
                        child: Text(
                          _section.title,
                          style: Theme.of(context).textTheme.headlineMedium
                              ?.copyWith(fontWeight: FontWeight.w800),
                        ),
                      ),
                      const SizedBox(height: 20),
                      if (widget.links == null) ...[
                        _Panel(
                          icon: Icons.settings_outlined,
                          tint: _yellow,
                          title: 'Conecta con IROS Web',
                          description: 'Configura el enlace HTTPS de tu instancia para usar tu cuenta y escanear órdenes.',
                          child: OutlinedButton(
                            onPressed: _settings,
                            child: const Text('Configurar IROS Web'),
                          ),
                        ),
                        const SizedBox(height: 16),
                      ],
                      ..._sections(),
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
              selectedIndex: _section.index,
              onDestinationSelected: _select,
              destinations: [
                for (final section in _Section.values)
                  NavigationDestination(
                    icon: Icon(section.icon),
                    selectedIcon: Icon(section.icon, color: _ink),
                    label: section.label,
                  ),
              ],
            ),
    );
  }

  List<Widget> _sections() {
    final links = widget.links;
    return switch (_section) {
      _Section.home => [
        _Panel(
          icon: Icons.qr_code_scanner,
          tint: _lime,
          title: 'Tu espacio personal',
          description: 'Escanea el QR de tu tienda para revisar una orden.',
          child: FilledButton(
            onPressed: () => _select(_Section.scan.index),
            child: const Text('Pagar con QR'),
          ),
        ),
        const SizedBox(height: 16),
        _Panel(
          icon: Icons.person_outline,
          tint: _blue,
          title: 'Tu cuenta de IROS',
          description:
              'Abre IROS Web para iniciar sesión o administrar tu cuenta.',
          child: OutlinedButton(
            onPressed: links == null ? null : () => _open(links.personal),
            child: const Text('Abrir cuenta'),
          ),
        ),
      ],
      _Section.scan => [
        _Panel(
          icon: Icons.qr_code_scanner,
          tint: _blue,
          title: 'Escanear con la cámara',
          description:
              'Usa el código que te mostró la tienda para abrir la orden.',
          child: FilledButton(
            onPressed: links == null ? null : _scan,
            child: const Text('Abrir cámara'),
          ),
        ),
        const SizedBox(height: 16),
        _Panel(
          icon: Icons.link,
          tint: _yellow,
          title: 'Abrir con un enlace',
          description: 'Pega el enlace de la orden que te compartió la tienda.',
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              TextField(
                controller: _paymentLink,
                enabled: links != null,
                autocorrect: false,
                enableSuggestions: false,
                keyboardType: TextInputType.url,
                textInputAction: TextInputAction.go,
                onChanged: (_) {
                  if (_linkError != null) setState(() => _linkError = null);
                },
                onSubmitted: (_) => _reviewLink(),
                decoration: InputDecoration(
                  labelText: 'Enlace de la orden',
                  errorText: _linkError,
                  errorMaxLines: 3,
                ),
              ),
              const SizedBox(height: 12),
              OutlinedButton(
                onPressed: links == null ? null : _reviewLink,
                child: const Text('Revisar enlace'),
              ),
            ],
          ),
        ),
      ],
      _Section.purchases => [
        _Panel(
          icon: Icons.receipt_long_outlined,
          tint: _blue,
          title: 'Historial de pagos',
          description:
              'Consulta tus compras confirmadas con tu cuenta de IROS Web.',
          child: FilledButton(
            onPressed: links == null ? null : () => _open(links.purchases),
            child: const Text('Ver mis compras'),
          ),
        ),
      ],
      _Section.methods => [
        _Panel(
          icon: Icons.credit_card_outlined,
          tint: _pink,
          title: 'Tarjeta de prueba',
          description: 'Vincula o quita tu tarjeta de prueba desde tu cuenta de IROS Web.',
          child: FilledButton(
            onPressed: links == null ? null : () => _open(links.paymentMethods),
            child: const Text('Administrar tarjeta'),
          ),
        ),
      ],
    };
  }
}

class _SettingsPage extends StatefulWidget {
  const _SettingsPage({
    required this.links,
    required this.theme,
    required this.fixedOrigin,
    required this.onSave,
  });

  final IrosWebLinks? links;
  final ThemeMode theme;
  final bool fixedOrigin;
  final Future<void> Function(IrosWebLinks?, ThemeMode) onSave;

  @override
  State<_SettingsPage> createState() => _SettingsPageState();
}

class _SettingsPageState extends State<_SettingsPage> {
  late final _origin = TextEditingController(
    text: widget.links?.origin.toString(),
  );
  late ThemeMode _theme = widget.theme;
  String? _originError;
  bool _saving = false;

  @override
  void dispose() {
    _origin.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final value = _origin.text.trim();
    final links = widget.fixedOrigin
        ? widget.links
        : IrosWebLinks.parseOrigin(value);
    if (value.isNotEmpty && links == null) {
      setState(
        () => _originError = 'Escribe solo el dominio HTTPS, sin una ruta.',
      );
      return;
    }
    setState(() => _saving = true);
    try {
      await widget.onSave(links, _theme);
      if (mounted) Navigator.pop(context);
    } on PlatformException {
      if (!mounted) return;
      setState(() => _saving = false);
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text(
            'No se pudieron guardar los ajustes. Inténtalo de nuevo.',
          ),
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Ajustes')),
    body: SafeArea(
      child: Align(
        alignment: Alignment.topCenter,
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 680),
          child: ListView(
            padding: const EdgeInsets.all(20),
            children: [
              TextField(
                controller: _origin,
                readOnly: widget.fixedOrigin || _saving,
                autocorrect: false,
                enableSuggestions: false,
                keyboardType: TextInputType.url,
                onChanged: (_) {
                  if (_originError != null) setState(() => _originError = null);
                },
                decoration: InputDecoration(
                  labelText: 'Dirección de IROS Web',
                  hintText: 'https://iros.ejemplo.com',
                  helperText: widget.fixedOrigin
                      ? 'Configurada en esta versión de la app.'
                      : null,
                  errorText: _originError,
                  errorMaxLines: 3,
                ),
              ),
              const SizedBox(height: 24),
              DropdownButtonFormField<ThemeMode>(
                initialValue: _theme,
                isExpanded: true,
                decoration: const InputDecoration(labelText: 'Apariencia'),
                items: const [
                  DropdownMenuItem(
                    value: ThemeMode.system,
                    child: Text('Usar ajustes del sistema'),
                  ),
                  DropdownMenuItem(
                    value: ThemeMode.light,
                    child: Text('Claro'),
                  ),
                  DropdownMenuItem(
                    value: ThemeMode.dark,
                    child: Text('Oscuro'),
                  ),
                ],
                onChanged: _saving
                    ? null
                    : (value) {
                        if (value != null) setState(() => _theme = value);
                      },
              ),
              const SizedBox(height: 24),
              FilledButton(
                onPressed: _saving ? null : _save,
                child: Text(_saving ? 'Guardando…' : 'Guardar ajustes'),
              ),
            ],
          ),
        ),
      ),
    ),
  );
}

class _Brand extends StatelessWidget {
  const _Brand();

  @override
  Widget build(BuildContext context) => Row(
    mainAxisSize: MainAxisSize.min,
    children: [
      Image.asset(
        'assets/iros-icon.png',
        width: 44,
        height: 44,
        excludeFromSemantics: true,
      ),
      const SizedBox(width: 8),
      const Flexible(
        child: Text(
          'IROS Personal',
          overflow: TextOverflow.ellipsis,
          style: TextStyle(fontWeight: FontWeight.w800),
        ),
      ),
    ],
  );
}

class _Panel extends StatelessWidget {
  const _Panel({
    required this.icon,
    required this.tint,
    required this.title,
    required this.description,
    required this.child,
  });

  final IconData icon;
  final Color tint;
  final String title;
  final String description;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return DecoratedBox(
      decoration: BoxDecoration(
        color: colors.surfaceContainerLow,
        border: Border.all(color: colors.outline, width: 1.5),
        borderRadius: BorderRadius.circular(20),
      ),
      child: Padding(
        padding: const EdgeInsets.all(18),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                DecoratedBox(
                  decoration: BoxDecoration(
                    color: tint,
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Padding(
                    padding: const EdgeInsets.all(10),
                    child: Icon(icon, color: _ink),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Text(
                    title,
                    style: const TextStyle(
                      fontSize: 20,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            Text(
              description,
              style: const TextStyle(fontSize: 16, height: 1.4),
            ),
            const SizedBox(height: 16),
            child,
          ],
        ),
      ),
    );
  }
}
