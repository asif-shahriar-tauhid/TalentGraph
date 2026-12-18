import 'dart:core';

class AppConfig {
  AppConfig._();

  static String get apiBaseUrl {
    const base = String.fromEnvironment(
      'API_BASE_URL',
      defaultValue: 'https://talentgraph-backend-dl19.onrender.com/api/v1',
    );
    return base;
  }
}
