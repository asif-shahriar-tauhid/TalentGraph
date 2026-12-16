import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:talentgraph/features/auth/presentation/auth_strings.dart';

import 'fake_backend_adapter.dart';

/// Shared smoke integration scenarios executed both on-device (`integration_test/`)
/// and headlessly in CI (`test/integration/`).
void defineMobileSmokeIntegrationTests() {
  testWidgets(
    'unauthenticated user signs in via GitHub OAuth and reaches Jobs Discovery',
    (tester) async {
      final harness = MobileIntegrationHarness();

      await tester.pumpWidget(harness.buildApp());
      await tester.pumpAndSettle();

      expect(find.text(AuthStrings.continueWithGitHub), findsOneWidget);

      await tester.tap(find.text(AuthStrings.continueWithGitHub));
      await tester.pumpAndSettle();

      expect(find.text('Staff Distributed Systems Engineer'), findsOneWidget);
      expect(
        harness.adapter.requests.any((r) => r.path == '/auth/github/url'),
        isTrue,
      );
      expect(
        harness.adapter.requests.any((r) => r.path == '/auth/github'),
        isTrue,
      );
      expect(
        await harness.tokenStore.readAccessToken(),
        'fake-access-token-1',
      );
    },
  );

  testWidgets('cached session boots via /auth/me and opens Job Detail on tap', (
    tester,
  ) async {
    final harness = MobileIntegrationHarness(
      tokenStore: InMemoryTokenStore(
        accessToken: 'cached-access',
        refreshToken: 'cached-refresh',
      ),
    );

    await tester.pumpWidget(harness.buildApp());
    await tester.pumpAndSettle();

    expect(find.text('Staff Distributed Systems Engineer'), findsOneWidget);

    final viewDetails = find.text('View Job Details').first;
    await tester.ensureVisible(viewDetails);
    await tester.tap(viewDetails);
    await tester.pumpAndSettle();

    expect(
      harness.adapter.requests.any((r) => r.path == '/jobs/job-1'),
      isTrue,
    );
    expect(
      find.text(
        'Design fault-tolerant consensus engines and high-throughput APIs.',
      ),
      findsOneWidget,
    );
  });

  testWidgets(
    '401 on GET /jobs triggers single-flight refresh and retries with new token',
    (tester) async {
      final harness = MobileIntegrationHarness(
        tokenStore: InMemoryTokenStore(
          accessToken: 'expired-access',
          refreshToken: 'valid-refresh',
        ),
      );

      harness.adapter.enqueue(
        'GET',
        '/jobs',
        const FakeHttpReply(
          statusCode: 401,
          body: {
            'success': false,
            'statusCode': 401,
            'message': 'Invalid or expired access token.',
          },
        ),
      );

      await tester.pumpWidget(harness.buildApp());
      await tester.pumpAndSettle();

      expect(find.text('Staff Distributed Systems Engineer'), findsOneWidget);
      expect(
        harness.adapter.requests
            .where((r) => r.path == '/auth/refresh-token')
            .length,
        1,
      );
      expect(
        harness.adapter.requests.where((r) => r.path == '/jobs').length,
        2,
      );
      expect(
        await harness.tokenStore.readAccessToken(),
        'fake-access-token-refreshed',
      );
    },
  );

  testWidgets(
    'Notifications tab loads stream and marks notification as read on tap',
    (tester) async {
      final harness = MobileIntegrationHarness(
        tokenStore: InMemoryTokenStore(
          accessToken: 'cached-access',
          refreshToken: 'cached-refresh',
        ),
      );

      await tester.pumpWidget(harness.buildApp());
      await tester.pumpAndSettle();

      await tester.tap(find.byIcon(Icons.notifications_outlined));
      await tester.pumpAndSettle();

      expect(find.text('Application received'), findsOneWidget);

      await tester.tap(find.text('Application received'));
      await tester.pumpAndSettle();

      expect(
        harness.adapter.requests.any(
          (r) => r.method == 'PATCH' && r.path == '/notifications/notif-1/read',
        ),
        isTrue,
      );
    },
  );

  testWidgets('502 on GET /jobs renders retryable error state without crashing', (
    tester,
  ) async {
    final harness = MobileIntegrationHarness(
      tokenStore: InMemoryTokenStore(
        accessToken: 'cached-access',
        refreshToken: 'cached-refresh',
      ),
    );

    harness.adapter.on(
      'GET',
      '/jobs',
      (_) => const FakeHttpReply(
        statusCode: 502,
        body: {
          'success': false,
          'statusCode': 502,
          'message': 'Upstream gateway error',
        },
      ),
    );

    await tester.pumpWidget(harness.buildApp());
    await tester.pumpAndSettle();

    expect(tester.takeException(), isNull);
    expect(find.text('Staff Distributed Systems Engineer'), findsNothing);
    expect(find.text('Retry'), findsOneWidget);
  });
}
