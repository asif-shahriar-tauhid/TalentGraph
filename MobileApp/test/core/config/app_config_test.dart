import 'package:flutter_test/flutter_test.dart';
import 'package:talentgraph/core/config/app_config.dart';

void main() {
  group('AppConfig', () {
    test('default API_BASE_URL is production Render backend URL', () {
      expect(
        AppConfig.apiBaseUrl,
        'https://talentgraph-backend-dl19.onrender.com/api/v1',
      );
    });

    test('API_BASE_URL is a non-empty string', () {
      expect(AppConfig.apiBaseUrl, isNotEmpty);
      expect(AppConfig.apiBaseUrl, startsWith('http'));
    });
  });
}
