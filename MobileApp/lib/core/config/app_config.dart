import 'dart:core';

import 'package:flutter/foundation.dart';

class AppConfig {
  AppConfig._();

  static const String defaultProductionApiBaseUrl =
      'https://talentgraph-backend-dl19.onrender.com/api/v1';

  static String get apiBaseUrl {
    const base = String.fromEnvironment(
      'API_BASE_URL',
      defaultValue: defaultProductionApiBaseUrl,
    );
    return base;
  }

  static bool get isUsingDefaultProductionUrl =>
      _normalizeUrl(apiBaseUrl) == _normalizeUrl(defaultProductionApiBaseUrl);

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
    if (_normalizeUrl(url) == _normalizeUrl(defaultProductionApiBaseUrl)) {
      return 'default Render production';
    }
    if (isLocalBackendUrl(url)) {
      return 'local backend';
    }
    return 'custom remote backend';
  }

  static String debugSummary([String? url]) {
    final target = url ?? apiBaseUrl;
    return '[AppConfig] API_BASE_URL=$target (${classifyApiBaseUrl(target)})';
  }

  static void logConfigInDebug() {
    if (!kDebugMode) return;
    debugPrint(debugSummary());
  }

  static String _normalizeUrl(String url) {
    final trimmed = url.trim();
    return trimmed.endsWith('/')
        ? trimmed.substring(0, trimmed.length - 1)
        : trimmed;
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
