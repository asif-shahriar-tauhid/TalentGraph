import 'dart:core';

import 'package:flutter/foundation.dart';

class AppConfig {
  AppConfig._();

  static const String defaultProductionApiBaseUrl =
      'https://talentgraph-backend-dl19.onrender.com/api/v1';

  static const String localOverrideHint =
      '[AppConfig] Hint: to target a local backend, run with '
      '--dart-define=API_BASE_URL=http://10.0.2.2:5000/api/v1 '
      '(Android emulator) or http://localhost:5000/api/v1.';

  static String get apiBaseUrl {
    const base = String.fromEnvironment(
      'API_BASE_URL',
      defaultValue: defaultProductionApiBaseUrl,
    );
    final trimmed = base.trim();
    return trimmed.isEmpty ? defaultProductionApiBaseUrl : trimmed;
  }

  static bool isDefaultProductionUrl(String url) =>
      url.trim().isNotEmpty &&
      _normalizeUrl(url) == _normalizeUrl(defaultProductionApiBaseUrl);

  static bool get isUsingDefaultProductionUrl =>
      isDefaultProductionUrl(apiBaseUrl);

  static bool get isLocalBackend => isLocalBackendUrl(apiBaseUrl);

  static bool isLocalBackendUrl(String url) {
    final uri = Uri.tryParse(url.trim());
    if (uri == null || uri.host.isEmpty) return false;
    final host = uri.host.toLowerCase();
    if (host == 'localhost' ||
        host == '127.0.0.1' ||
        host == '::1' ||
        host == '0.0.0.0' ||
        host == '10.0.2.2' ||
        host.endsWith('.local')) {
      return true;
    }
    return _isPrivateIpv4(host);
  }

  static String classifyApiBaseUrl(String url) {
    if (url.trim().isEmpty) {
      return 'unconfigured (empty)';
    }
    if (isDefaultProductionUrl(url)) {
      return 'default Render production';
    }
    if (isLocalBackendUrl(url)) {
      return 'local backend';
    }
    return 'custom remote backend';
  }

  static String debugSummary([String? url, bool isDebug = kDebugMode]) {
    final target = url ?? apiBaseUrl;
    final baseLine =
        '[AppConfig] API_BASE_URL=$target (${classifyApiBaseUrl(target)})';
    if (isDebug && isDefaultProductionUrl(target)) {
      return '$baseLine\n$localOverrideHint';
    }
    return baseLine;
  }

  static void logConfigInDebug({
    String? url,
    bool isDebug = kDebugMode,
    void Function(String)? logger,
  }) {
    if (!isDebug) return;
    final message = debugSummary(url, isDebug);
    if (logger != null) {
      logger(message);
    } else {
      debugPrint(message);
    }
  }

  static String _normalizeUrl(String url) {
    var trimmed = url.trim();
    while (trimmed.endsWith('/')) {
      trimmed = trimmed.substring(0, trimmed.length - 1);
    }
    final uri = Uri.tryParse(trimmed);
    if (uri != null && uri.hasScheme && uri.host.isNotEmpty) {
      return uri
          .replace(
            scheme: uri.scheme.toLowerCase(),
            host: uri.host.toLowerCase(),
          )
          .toString();
    }
    return trimmed;
  }

  static bool _isPrivateIpv4(String host) {
    final parts = host.split('.');
    if (parts.length != 4) return false;
    final octets = <int>[];
    for (final part in parts) {
      final value = int.tryParse(part);
      if (value == null || value < 0 || value > 255) return false;
      octets.add(value);
    }
    if (octets[0] == 10) return true;
    if (octets[0] == 192 && octets[1] == 168) return true;
    if (octets[0] == 172 && octets[1] >= 16 && octets[1] <= 31) return true;
    return false;
  }
}
