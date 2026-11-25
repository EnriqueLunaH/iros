class IrosWebLinks {
  const IrosWebLinks._(this.origin);

  static const configuredOrigin = String.fromEnvironment('IROS_WEB_ORIGIN');
  static final _orderPath = RegExp(r'^/pay/[A-Za-z0-9_-]{32}$');

  final Uri origin;

  static IrosWebLinks? parseOrigin(String value) {
    final uri = _httpsUri(value);
    if (uri == null ||
        uri.hasQuery ||
        uri.hasFragment ||
        (uri.path.isNotEmpty && uri.path != '/')) {
      return null;
    }
    return IrosWebLinks._(Uri.parse(uri.origin));
  }

  static Uri? _httpsUri(String value) {
    final input = value.trim();
    if (RegExp(r'[\s\\\x00-\x1f\x7f]').hasMatch(input)) return null;
    final uri = Uri.tryParse(input);
    if (uri == null ||
        uri.scheme != 'https' ||
        uri.host.isEmpty ||
        uri.authority.contains('@') ||
        uri.port < 1 ||
        uri.port > 65535) {
      return null;
    }
    return uri;
  }

  Uri get personal => origin.replace(path: '/personal');
  Uri get purchases => origin.replace(path: '/personal/purchases');
  Uri get paymentMethods => origin.replace(path: '/personal/payment-methods');

  Uri? order(String value) {
    final uri = _httpsUri(value);
    if (uri == null ||
        uri.origin != origin.origin ||
        !_orderPath.hasMatch(uri.path)) {
      return null;
    }
    return origin.replace(path: uri.path);
  }
}
