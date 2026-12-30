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

    test(
      'BVA URL classification across default Render variants, empty, local, and staging URLs',
      () {
        const defaultVariants = [
          'https://talentgraph-backend-dl19.onrender.com/api/v1',
          'https://talentgraph-backend-dl19.onrender.com/api/v1/',
          'https://talentgraph-backend-dl19.onrender.com/api/v1///',
          'https://TALENTGRAPH-BACKEND-DL19.ONRENDER.COM/api/v1',
          'HTTPS://TALENTGRAPH-BACKEND-DL19.ONRENDER.COM/api/v1/',
        ];
        for (final url in defaultVariants) {
          expect(AppConfig.isDefaultProductionUrl(url), isTrue, reason: url);
          expect(AppConfig.isLocalBackendUrl(url), isFalse, reason: url);
          expect(
            AppConfig.classifyApiBaseUrl(url),
            'default Render production',
            reason: url,
          );
          final debugSummary = AppConfig.debugSummary(url, true);
          expect(
            debugSummary,
            contains('--dart-define=API_BASE_URL=http://10.0.2.2:5000/api/v1'),
            reason: url,
          );
          expect(
            debugSummary,
            contains('http://localhost:5000/api/v1'),
            reason: url,
          );
          // Non-debug summary omits local override hint even for default Render
          final releaseSummary = AppConfig.debugSummary(url, false);
          expect(releaseSummary, isNot(contains('--dart-define')));
        }

        // Empty override BVA
        expect(AppConfig.isDefaultProductionUrl(''), isFalse);
        expect(AppConfig.isDefaultProductionUrl('   '), isFalse);
        expect(AppConfig.classifyApiBaseUrl(''), 'unconfigured (empty)');
        expect(AppConfig.isLocalBackendUrl(''), isFalse);
        expect(AppConfig.debugSummary('', true), isNot(contains('--dart-define')));

        // Local URL variants
        for (final localUrl in [
          'http://localhost:5000/api/v1',
          'http://10.0.2.2:5000/api/v1',
          'http://127.0.0.1:5000/api/v1',
          'http://192.168.1.25:5000/api/v1',
          'http://192.168.1.42:5000/api/v1',
          'http://10.0.0.5:5000/api/v1',
          'http://172.16.0.10:5000/api/v1',
        ]) {
          expect(
            AppConfig.isDefaultProductionUrl(localUrl),
            isFalse,
            reason: localUrl,
          );
          expect(
            AppConfig.isLocalBackendUrl(localUrl),
            isTrue,
            reason: localUrl,
          );
          expect(
            AppConfig.classifyApiBaseUrl(localUrl),
            'local backend',
            reason: localUrl,
          );
          expect(
            AppConfig.debugSummary(localUrl, true),
            isNot(contains('--dart-define')),
            reason: localUrl,
          );
        }

        // Custom staging HTTPS
        const stagingUrl = 'https://staging.talentgraph.dev/api/v1';
        expect(AppConfig.isDefaultProductionUrl(stagingUrl), isFalse);
        expect(AppConfig.isLocalBackendUrl(stagingUrl), isFalse);
        expect(
          AppConfig.classifyApiBaseUrl(stagingUrl),
          'custom remote backend',
        );
        expect(
          AppConfig.debugSummary(stagingUrl, true),
          isNot(contains('--dart-define')),
        );
      },
    );

    test('debugSummary formats clear diagnostic line and logConfigInDebug is silent when isDebug is false', () {
      expect(
        AppConfig.debugSummary(
          'https://talentgraph-backend-dl19.onrender.com/api/v1',
          true,
        ),
        '[AppConfig] API_BASE_URL=https://talentgraph-backend-dl19.onrender.com/api/v1 (default Render production)\n${AppConfig.localOverrideHint}',
      );
      expect(
        AppConfig.debugSummary('http://10.0.2.2:5000/api/v1', true),
        '[AppConfig] API_BASE_URL=http://10.0.2.2:5000/api/v1 (local backend)',
      );

      final releaseLogs = <String>[];
      AppConfig.logConfigInDebug(
        url: 'https://talentgraph-backend-dl19.onrender.com/api/v1',
        isDebug: false,
        logger: releaseLogs.add,
      );
      expect(releaseLogs, isEmpty);

      final debugLogs = <String>[];
      AppConfig.logConfigInDebug(
        url: 'https://talentgraph-backend-dl19.onrender.com/api/v1',
        isDebug: true,
        logger: debugLogs.add,
      );
      expect(debugLogs, hasLength(1));
      expect(debugLogs.single, contains('default Render production'));
      expect(
        debugLogs.single,
        contains('--dart-define=API_BASE_URL=http://10.0.2.2:5000/api/v1'),
      );
    });
  });
}
