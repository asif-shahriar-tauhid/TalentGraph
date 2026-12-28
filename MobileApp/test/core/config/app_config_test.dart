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

    test('default flags match production Render URL', () {
      expect(
        AppConfig.defaultProductionApiBaseUrl,
        'https://talentgraph-backend-dl19.onrender.com/api/v1',
      );
      expect(AppConfig.isUsingDefaultProductionUrl, isTrue);
      expect(AppConfig.isLocalBackend, isFalse);
    });

    test('classifyApiBaseUrl and isLocalBackendUrl classify environments accurately', () {
      expect(
        AppConfig.classifyApiBaseUrl(
          'https://talentgraph-backend-dl19.onrender.com/api/v1',
        ),
        'default Render production',
      );
      expect(
        AppConfig.classifyApiBaseUrl(
          'https://talentgraph-backend-dl19.onrender.com/api/v1/',
        ),
        'default Render production',
      );
      expect(
        AppConfig.isLocalBackendUrl(
          'https://talentgraph-backend-dl19.onrender.com/api/v1',
        ),
        isFalse,
      );

      for (final localUrl in [
        'http://localhost:5000/api/v1',
        'http://127.0.0.1:5000/api/v1',
        'http://10.0.2.2:5000/api/v1',
        'http://192.168.1.42:5000/api/v1',
        'http://10.0.0.5:5000/api/v1',
        'http://172.16.0.10:5000/api/v1',
      ]) {
        expect(AppConfig.isLocalBackendUrl(localUrl), isTrue, reason: localUrl);
        expect(
          AppConfig.classifyApiBaseUrl(localUrl),
          'local backend',
          reason: localUrl,
        );
      }

      expect(
        AppConfig.isLocalBackendUrl('https://staging.talentgraph.dev/api/v1'),
        isFalse,
      );
      expect(
        AppConfig.classifyApiBaseUrl('https://staging.talentgraph.dev/api/v1'),
        'custom remote backend',
      );
    });

    test('debugSummary formats clear diagnostic line', () {
      expect(
        AppConfig.debugSummary(
          'https://talentgraph-backend-dl19.onrender.com/api/v1',
        ),
        '[AppConfig] API_BASE_URL=https://talentgraph-backend-dl19.onrender.com/api/v1 (default Render production)',
      );
      expect(
        AppConfig.debugSummary('http://10.0.2.2:5000/api/v1'),
        '[AppConfig] API_BASE_URL=http://10.0.2.2:5000/api/v1 (local backend)',
      );
    });
  });
}
