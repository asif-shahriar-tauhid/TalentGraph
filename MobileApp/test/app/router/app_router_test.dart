import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:talentgraph/app/router/app_router.dart';
import 'package:talentgraph/app/theme/app_theme.dart';
import 'package:talentgraph/core/data/mock_repositories.dart';
import 'package:talentgraph/core/data/repositories.dart';
import 'package:talentgraph/core/domain/tg_models.dart';
import 'package:talentgraph/features/applications/presentation/applied_jobs_screen.dart';
import 'package:talentgraph/features/applications/presentation/review_application_screen.dart';
import 'package:talentgraph/features/applications/presentation/skill_percentiles_screen.dart';
import 'package:talentgraph/features/assessments/domain/assessment_models.dart';
import 'package:talentgraph/features/assessments/presentation/assessment_center_screen.dart';
import 'package:talentgraph/features/auth/domain/auth_state.dart';
import 'package:talentgraph/features/auth/domain/user.dart';
import 'package:talentgraph/features/auth/presentation/auth_controller.dart';
import 'package:talentgraph/features/auth/presentation/auth_strings.dart';
import 'package:talentgraph/features/notifications/presentation/notifications_screen.dart';
import 'package:talentgraph/features/profile/presentation/edit_candidate_profile_screen.dart';
import 'package:talentgraph/features/shell/job_brief_model.dart';
import 'package:talentgraph/features/shell/job_detail_screen.dart';
import 'package:talentgraph/features/shell/jobs_discovery_screen.dart';
import 'package:talentgraph/features/subscription/data/payment_repository.dart';
import 'package:talentgraph/features/subscription/presentation/subscription_comparison_screen.dart';

class _FixedAuthNotifier extends AuthController {
  _FixedAuthNotifier(this._state);
  final AuthState _state;
  @override
  AuthState build() => _state;
}

class _CountingJobsRepo extends MockJobsRepository {
  int listJobsCallCount = 0;

  @override
  Future<List<JobBriefModel>> listJobs({
    String? searchTerm,
    String? category,
    String? skills,
    String? companyId,
    int page = 1,
    int limit = 100,
  }) {
    listJobsCallCount++;
    return super.listJobs(
      searchTerm: searchTerm,
      category: category,
      skills: skills,
      companyId: companyId,
      page: page,
      limit: limit,
    );
  }
}

class _CountingAssessmentsRepo extends MockAssessmentsRepository {
  int listCallCount = 0;

  @override
  Future<List<CandidateAssessmentOverview>> listCandidateAssessments() {
    listCallCount++;
    return super.listCandidateAssessments();
  }
}

class _CountingNotificationsRepo extends MockNotificationsRepository {
  int listCallCount = 0;

  @override
  Future<List<NotificationItemModel>> listNotifications() {
    listCallCount++;
    return super.listNotifications();
  }
}

class _FailingReceiptPaymentRepo implements PaymentRepository {
  @override
  Future<BkashCheckoutSession> createBkashCheckout() =>
      throw UnimplementedError();

  @override
  Future<PaymentTransactionsResult> getMyTransactions({
    int page = 1,
    int limit = 50,
  }) async => PaymentTransactionsResult(
    transactions: [
      PaymentTransactionModel(
        id: 'tx-fail-pdf',
        amount: 299,
        currency: 'BDT',
        gateway: 'BKASH',
        gatewayTransactionId: 'TRX-1',
        status: 'COMPLETED',
        description: 'Candidate Premium — Monthly',
        createdAt: DateTime(2026, 12, 24),
        invoiceNumber: 'TG-FAIL-1',
      ),
    ],
  );

  @override
  Future<String> downloadReceiptPdf(String transactionId) async {
    throw const PaymentException(
      'Could not download receipt PDF. Please try again.',
    );
  }
}

/// Pumps a [MaterialApp.router] wired to [container]'s router and returns
/// that router. Does not settle: callers pump/settle as their auth state
/// allows (e.g. the bootstrapping spinner never settles).
Future<GoRouter> _pumpRouterApp(
  WidgetTester tester,
  ProviderContainer container,
) async {
  final router = container.read(goRouterProvider);
  await tester.pumpWidget(
    UncontrolledProviderScope(
      container: container,
      child: MaterialApp.router(
        scaffoldMessengerKey: container.read(scaffoldMessengerKeyProvider),
        routerConfig: router,
        theme: darkTheme,
        darkTheme: darkTheme,
        themeMode: ThemeMode.dark,
      ),
    ),
  );
  return router;
}

String _currentLocation(GoRouter router) =>
    router.routerDelegate.currentConfiguration.uri.toString();

void main() {
  group('redirectFor', () {
    group('booting state', () {
      test('redirects to /welcome when not already there', () {
        expect(redirectFor('/jobs', const AuthBootstrapping()), '/welcome');
        expect(
          redirectFor('/assessments', const AuthBootstrapping()),
          '/welcome',
        );
        expect(
          redirectFor('/notifications', const AuthBootstrapping()),
          '/welcome',
        );
        expect(
          redirectFor('/profile/edit', const AuthBootstrapping()),
          '/welcome',
        );
      });

      test('does not redirect when already on /welcome', () {
        expect(redirectFor('/welcome', const AuthBootstrapping()), isNull);
        expect(redirectFor('/oauth', const AuthBootstrapping()), isNull);
        expect(redirectFor('/oauth-status', const AuthBootstrapping()), isNull);
      });
    });

    group('signed out (no notice)', () {
      test('redirects to /welcome when not already there', () {
        expect(redirectFor('/jobs', const AuthSignedOut()), '/welcome');
        expect(redirectFor('/assessments', const AuthSignedOut()), '/welcome');
        expect(
          redirectFor('/notifications', const AuthSignedOut()),
          '/welcome',
        );
        expect(redirectFor('/profile/edit', const AuthSignedOut()), '/welcome');
      });

      test('does not redirect when already on /welcome', () {
        expect(redirectFor('/welcome', const AuthSignedOut()), isNull);
        expect(redirectFor('/oauth', const AuthSignedOut()), isNull);
        expect(redirectFor('/oauth-status', const AuthSignedOut()), isNull);
      });
    });

    group('signed out with notice (error states)', () {
      test('redirects to /oauth-status for cancelled', () {
        const state = AuthSignedOut(notice: 'Sign-in cancelled.');
        expect(redirectFor('/jobs', state), '/oauth-status');
        expect(redirectFor('/assessments', state), '/oauth-status');
      });

      test('redirects to /oauth-status for denied', () {
        const state = AuthSignedOut(notice: 'Access denied by GitHub.');
        expect(redirectFor('/jobs', state), '/oauth-status');
      });

      test('redirects to /oauth-status for expired', () {
        const state = AuthSignedOut(
          notice: 'Session expired. Please sign in again.',
        );
        expect(redirectFor('/jobs', state), '/oauth-status');
      });

      test('redirects to /oauth-status for failed', () {
        const state = AuthSignedOut(
          notice:
              'Sign-in failed. Check your GitHub account has a verified email.',
        );
        expect(redirectFor('/jobs', state), '/oauth-status');
      });

      test('redirects to /oauth-status for accountUnavailable', () {
        const state = AuthSignedOut(notice: "This account can't sign in.");
        expect(redirectFor('/jobs', state), '/oauth-status');
      });

      test('redirects to /oauth-status for accessDenied', () {
        const state = AuthSignedOut(
          notice: 'Access denied. Candidate accounts only.',
        );
        expect(redirectFor('/jobs', state), '/oauth-status');
      });

      test('redirects to /oauth-status for server', () {
        const state = AuthSignedOut(
          notice: 'Server error. Please try again later.',
        );
        expect(redirectFor('/jobs', state), '/oauth-status');
      });

      test('redirects to /oauth-status for network', () {
        const state = AuthSignedOut(
          notice: 'No internet connection. Please try again.',
        );
        expect(redirectFor('/jobs', state), '/oauth-status');
      });

      test('redirects to /oauth-status for unauthorized', () {
        const state = AuthSignedOut(
          notice: 'Session expired. Please sign in again.',
        );
        expect(redirectFor('/jobs', state), '/oauth-status');
      });

      test('redirects to /oauth-status when on welcome/oauth with notice', () {
        const state = AuthSignedOut(notice: 'Sign-in cancelled.');
        expect(redirectFor('/welcome', state), '/oauth-status');
        expect(redirectFor('/oauth', state), '/oauth-status');
      });

      test('does not redirect when already on /oauth-status with notice', () {
        const state = AuthSignedOut(notice: 'Sign-in cancelled.');
        expect(redirectFor('/oauth-status', state), isNull);
      });
    });

    group('signing in state', () {
      test('never redirects (stays in place)', () {
        expect(redirectFor('/welcome', const AuthSigningIn()), isNull);
        expect(redirectFor('/jobs', const AuthSigningIn()), isNull);
        expect(redirectFor('/oauth-status', const AuthSigningIn()), isNull);
      });
    });

    group('signed in state', () {
      test('redirects to /jobs from login pages', () {
        final user = const TalentGraphUser(
          id: '1',
          name: 'Test',
          email: 't@e.com',
          role: 'CANDIDATE',
          status: 'ACTIVE',
        );
        expect(redirectFor('/welcome', AuthSignedIn(user)), '/jobs');
        expect(redirectFor('/oauth', AuthSignedIn(user)), '/jobs');
        expect(redirectFor('/oauth-status', AuthSignedIn(user)), '/jobs');
      });

      test('does not redirect when already on shell routes', () {
        final user = const TalentGraphUser(
          id: '1',
          name: 'Test',
          email: 't@e.com',
          role: 'CANDIDATE',
          status: 'ACTIVE',
        );
        expect(redirectFor('/jobs', AuthSignedIn(user)), isNull);
        expect(redirectFor('/assessments', AuthSignedIn(user)), isNull);
        expect(redirectFor('/notifications', AuthSignedIn(user)), isNull);
        expect(redirectFor('/profile/edit', AuthSignedIn(user)), isNull);
      });

      test('BLOCKED/DELETED status redirects to /oauth-status', () {
        // AuthState doesn't have a separate blocked state — it collapses to
        // AuthSignedOut(notice: ...) via the controller's /auth/me handling.
        // This test documents the expected behavior: any signed-in user that
        // fails the candidate/active check ends up as AuthSignedOut with a
        // notice, which redirects to /oauth-status.
        final blockedState = const AuthSignedOut(
          notice: 'This account can\'t sign in.',
        );
        expect(redirectFor('/jobs', blockedState), '/oauth-status');

        final deniedState = const AuthSignedOut(
          notice: 'Access denied. Candidate accounts only.',
        );
        expect(redirectFor('/jobs', deniedState), '/oauth-status');
      });
    });
  });

  group('router integration', () {
    final testUser = TalentGraphUser(
      id: '1',
      name: 'Test User',
      email: 'test@example.com',
      role: 'CANDIDATE',
      status: 'ACTIVE',
      subscriptionPlan: SubscriptionPlan.free,
    );

    testWidgets('Path A: cached GitHub session → JobsDiscoveryScreen', (
      WidgetTester tester,
    ) async {
      final container = ProviderContainer(
        overrides: [
          useMockApiProvider.overrideWithValue(true),
          authControllerProvider.overrideWith(
            () => _FixedAuthNotifier(AuthSignedIn(testUser)),
          ),
        ],
      );

      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: container,
          child: MaterialApp.router(
            routerConfig: container.read(goRouterProvider),
            theme: darkTheme,
            darkTheme: darkTheme,
            themeMode: ThemeMode.dark,
          ),
        ),
      );

      await tester.pumpAndSettle();

      expect(find.byType(JobsDiscoveryScreen), findsOneWidget);
      expect(find.text('Staff Distributed Systems Engineer'), findsOneWidget);
      expect(find.text('Nexus Cloud Infrastructure'), findsOneWidget);
    });

    testWidgets('Path B: no cached session → Auth screen (WelcomeScreen)', (
      WidgetTester tester,
    ) async {
      final container = ProviderContainer(
        overrides: [
          authControllerProvider.overrideWith(
            () => _FixedAuthNotifier(const AuthSignedOut()),
          ),
        ],
      );

      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: container,
          child: MaterialApp.router(
            routerConfig: container.read(goRouterProvider),
            theme: darkTheme,
            darkTheme: darkTheme,
            themeMode: ThemeMode.dark,
          ),
        ),
      );

      await tester.pumpAndSettle();

      expect(find.byType(WelcomeScreen), findsOneWidget);
      expect(find.text('Continue with GitHub'), findsOneWidget);
    });

    testWidgets('Fresh GitHub OAuth success → JobsDiscoveryScreen', (
      WidgetTester tester,
    ) async {
      final container = ProviderContainer(
        overrides: [
          useMockApiProvider.overrideWithValue(true),
          authControllerProvider.overrideWith(
            () => _FixedAuthNotifier(AuthSignedIn(testUser)),
          ),
        ],
      );

      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: container,
          child: MaterialApp.router(
            routerConfig: container.read(goRouterProvider),
            theme: darkTheme,
            darkTheme: darkTheme,
            themeMode: ThemeMode.dark,
          ),
        ),
      );

      await tester.pumpAndSettle();

      expect(find.byType(JobsDiscoveryScreen), findsOneWidget);
      expect(find.text('Staff Distributed Systems Engineer'), findsOneWidget);
    });

    testWidgets('Explicit GitHub OAuth cancellation → Auth Cancelled screen', (
      WidgetTester tester,
    ) async {
      final container = ProviderContainer(
        overrides: [
          authControllerProvider.overrideWith(
            () => _FixedAuthNotifier(
              const AuthSignedOut(notice: AuthStrings.userCancelled),
            ),
          ),
        ],
      );

      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: container,
          child: MaterialApp.router(
            routerConfig: container.read(goRouterProvider),
            theme: darkTheme,
            darkTheme: darkTheme,
            themeMode: ThemeMode.dark,
          ),
        ),
      );

      await tester.pumpAndSettle();

      expect(find.byType(OAuthStatusScreen), findsOneWidget);
      expect(find.text('Authorization Cancelled'), findsOneWidget);
      expect(find.text('Continue with GitHub'), findsNothing);
    });

    testWidgets('Help link on cancelled OAuth screen opens support dialog', (
      WidgetTester tester,
    ) async {
      final container = ProviderContainer(
        overrides: [
          authControllerProvider.overrideWith(
            () => _FixedAuthNotifier(
              const AuthSignedOut(notice: AuthStrings.userCancelled),
            ),
          ),
        ],
      );

      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: container,
          child: MaterialApp.router(
            routerConfig: container.read(goRouterProvider),
            theme: darkTheme,
            darkTheme: darkTheme,
            themeMode: ThemeMode.dark,
          ),
        ),
      );

      await tester.pumpAndSettle();

      expect(find.byType(OAuthStatusScreen), findsOneWidget);

      // Tap the footer help link.
      final helpLink = find.byWidgetPredicate(
        (widget) =>
            widget is RichText &&
            widget.text.toPlainText().contains(AuthStrings.footerHelpLink),
      );
      expect(helpLink, findsOneWidget);

      await tester.ensureVisible(helpLink);
      await tester.pumpAndSettle();

      await tester.tap(helpLink, warnIfMissed: false);
      await tester.pumpAndSettle();

      // Dialog shows the support message and a Close button.
      expect(find.text(AuthStrings.helpSupportDialogMessage), findsOneWidget);
      expect(find.widgetWithText(TextButton, 'Close'), findsOneWidget);
      expect(find.widgetWithText(TextButton, 'Copy Email'), findsOneWidget);

      // Close the dialog.
      await tester.tap(find.widgetWithText(TextButton, 'Close'));
      await tester.pumpAndSettle();

      expect(find.text(AuthStrings.helpSupportDialogMessage), findsNothing);
    });

    testWidgets('auth transitions preserve GoRouter instance identity '
        'instead of reconstructing the router', (WidgetTester tester) async {
      final container = ProviderContainer(
        overrides: [
          useMockApiProvider.overrideWithValue(true),
          authControllerProvider.overrideWith(
            () => _FixedAuthNotifier(const AuthBootstrapping()),
          ),
        ],
      );

      final routerBefore = await _pumpRouterApp(tester, container);
      await tester.pump();
      expect(find.byType(WelcomeScreen), findsOneWidget);

      final notifier = container.read(authControllerProvider.notifier);

      notifier.setStateForTesting(AuthSignedIn(testUser));
      await tester.pumpAndSettle();
      var routerAfter = container.read(goRouterProvider);
      expect(identical(routerBefore, routerAfter), isTrue);
      expect(find.byType(JobsDiscoveryScreen), findsOneWidget);

      notifier.setStateForTesting(const AuthSigningIn());
      await tester.pumpAndSettle();
      routerAfter = container.read(goRouterProvider);
      expect(identical(routerBefore, routerAfter), isTrue);

      notifier.setStateForTesting(AuthSignedIn(testUser));
      await tester.pumpAndSettle();
      routerAfter = container.read(goRouterProvider);
      expect(identical(routerBefore, routerAfter), isTrue);
      expect(find.byType(JobsDiscoveryScreen), findsOneWidget);
    });

    testWidgets('re-emitting AuthSignedIn preserves active nested route '
        'instead of resetting navigation', (WidgetTester tester) async {
      final container = ProviderContainer(
        overrides: [
          useMockApiProvider.overrideWithValue(true),
          authControllerProvider.overrideWith(
            () => _FixedAuthNotifier(AuthSignedIn(testUser)),
          ),
        ],
      );

      final routerBefore = await _pumpRouterApp(tester, container);
      await tester.pumpAndSettle();
      expect(find.byType(JobsDiscoveryScreen), findsOneWidget);

      routerBefore.go('/jobs/job_001');
      await tester.pump();
      await tester.pumpAndSettle();
      expect(find.byType(JobDetailScreen), findsOneWidget);
      expect(_currentLocation(routerBefore), '/jobs/job_001');

      container
          .read(authControllerProvider.notifier)
          .setStateForTesting(AuthSignedIn(testUser));
      await tester.pumpAndSettle();

      final routerAfter = container.read(goRouterProvider);
      expect(identical(routerBefore, routerAfter), isTrue);
      expect(_currentLocation(routerAfter), '/jobs/job_001');
      expect(find.byType(JobDetailScreen), findsOneWidget);
      expect(find.byType(JobsDiscoveryScreen), findsNothing);
      expect(find.byType(WelcomeScreen), findsNothing);
    });

    testWidgets('signing out redirects protected route to /welcome', (
      WidgetTester tester,
    ) async {
      final container = ProviderContainer(
        overrides: [
          useMockApiProvider.overrideWithValue(true),
          authControllerProvider.overrideWith(
            () => _FixedAuthNotifier(AuthSignedIn(testUser)),
          ),
        ],
      );

      final routerBefore = await _pumpRouterApp(tester, container);
      await tester.pumpAndSettle();
      expect(find.byType(JobsDiscoveryScreen), findsOneWidget);

      routerBefore.go('/jobs/job_001');
      await tester.pump();
      await tester.pumpAndSettle();
      expect(find.byType(JobDetailScreen), findsOneWidget);
      expect(_currentLocation(routerBefore), '/jobs/job_001');

      container
          .read(authControllerProvider.notifier)
          .setStateForTesting(const AuthSignedOut());
      await tester.pumpAndSettle();

      final routerAfter = container.read(goRouterProvider);
      expect(identical(routerBefore, routerAfter), isTrue);
      expect(_currentLocation(routerAfter), '/welcome');
      expect(find.byType(WelcomeScreen), findsOneWidget);
      expect(find.byType(JobDetailScreen), findsNothing);
      expect(find.byType(JobsDiscoveryScreen), findsNothing);
    });
    testWidgets(
      'AppliedJobsScreen opened directly via go(/applied-jobs) returns to /jobs on Back',
      (WidgetTester tester) async {
        final container = ProviderContainer(
          overrides: [
            useMockApiProvider.overrideWithValue(true),
            authControllerProvider.overrideWith(
              () => _FixedAuthNotifier(AuthSignedIn(testUser)),
            ),
          ],
        );

        final router = container.read(goRouterProvider);

        await tester.pumpWidget(
          UncontrolledProviderScope(
            container: container,
            child: MaterialApp.router(
              routerConfig: router,
              theme: darkTheme,
              darkTheme: darkTheme,
              themeMode: ThemeMode.dark,
            ),
          ),
        );

        await tester.pumpAndSettle();

        router.go('/applied-jobs');
        await tester.pumpAndSettle();

        expect(find.byType(AppliedJobsScreen), findsOneWidget);
        final backButton = find.byIcon(Icons.arrow_back_ios_new_rounded);
        expect(backButton, findsOneWidget);

        await tester.tap(backButton);
        await tester.pumpAndSettle();

        expect(find.byType(AppliedJobsScreen), findsNothing);
        expect(find.byType(JobsDiscoveryScreen), findsOneWidget);
      },
    );

    testWidgets(
      'EditCandidateProfileScreen opened directly via go(/profile/edit) returns to /jobs on Back',
      (WidgetTester tester) async {
        final container = ProviderContainer(
          overrides: [
            useMockApiProvider.overrideWithValue(true),
            authControllerProvider.overrideWith(
              () => _FixedAuthNotifier(AuthSignedIn(testUser)),
            ),
          ],
        );
        addTearDown(container.dispose);

        final router = await _pumpRouterApp(tester, container);
        await tester.pumpAndSettle();

        router.go('/profile/edit');
        await tester.pumpAndSettle();

        expect(find.byType(EditCandidateProfileScreen), findsOneWidget);
        final backButton = find.byIcon(Icons.arrow_back_ios_new_rounded);
        expect(backButton, findsOneWidget);

        await tester.tap(backButton);
        await tester.pumpAndSettle();

        expect(find.byType(EditCandidateProfileScreen), findsNothing);
        expect(find.byType(JobsDiscoveryScreen), findsOneWidget);
      },
    );

    testWidgets(
      'STRESS: 100 tab switches preserve tab state and cause no extra fetches or leaks',
      (WidgetTester tester) async {
        final jobsRepo = _CountingJobsRepo();
        final assessmentsRepo = _CountingAssessmentsRepo();
        final notificationsRepo = _CountingNotificationsRepo();

        final container = ProviderContainer(
          overrides: [
            useMockApiProvider.overrideWithValue(true),
            jobsRepositoryProvider.overrideWithValue(jobsRepo),
            assessmentsRepositoryProvider.overrideWithValue(assessmentsRepo),
            notificationsRepositoryProvider.overrideWithValue(
              notificationsRepo,
            ),
            authControllerProvider.overrideWith(
              () => _FixedAuthNotifier(AuthSignedIn(testUser)),
            ),
          ],
        );
        addTearDown(container.dispose);

        await _pumpRouterApp(tester, container);
        await tester.pumpAndSettle();

        expect(find.byType(StatefulNavigationShell), findsOneWidget);
        expect(find.byType(JobsDiscoveryScreen), findsOneWidget);
        expect(jobsRepo.listJobsCallCount, 1);
        expect(assessmentsRepo.listCallCount, 0);
        expect(notificationsRepo.listCallCount, 0);

        // Enter a search query on the Jobs tab and verify it survives tab switches.
        await tester.enterText(find.byType(TextField).first, 'Distributed');
        await tester.pump();
        expect(find.text('Distributed'), findsOneWidget);

        final destinations = [
          find.text('Assessments').last,
          find.text('Notifications').last,
          find.text('Jobs').last,
        ];

        for (var i = 0; i < 100; i++) {
          await tester.tap(destinations[i % destinations.length]);
          await tester.pump();
        }
        await tester.pumpAndSettle();

        // End back on Jobs tab so its preserved state is visible.
        await tester.tap(find.text('Jobs').last);
        await tester.pumpAndSettle();

        expect(jobsRepo.listJobsCallCount, 1);
        expect(assessmentsRepo.listCallCount, 1);
        expect(notificationsRepo.listCallCount, 1);
        expect(find.text('Distributed'), findsOneWidget);
      },
    );

    testWidgets('all existing paths and deep links resolve cleanly', (
      WidgetTester tester,
    ) async {
      final container = ProviderContainer(
        overrides: [
          useMockApiProvider.overrideWithValue(true),
          authControllerProvider.overrideWith(
            () => _FixedAuthNotifier(AuthSignedIn(testUser)),
          ),
        ],
      );
      addTearDown(container.dispose);

      final router = await _pumpRouterApp(tester, container);
      await tester.pumpAndSettle();

      expect(_currentLocation(router), '/jobs');
      expect(find.byType(JobsDiscoveryScreen), findsOneWidget);

      router.go('/assessments');
      await tester.pumpAndSettle();
      expect(_currentLocation(router), '/assessments');
      expect(find.byType(AssessmentCenterScreen), findsOneWidget);

      router.go('/notifications');
      await tester.pumpAndSettle();
      expect(_currentLocation(router), '/notifications');
      expect(find.byType(NotificationsScreen), findsOneWidget);

      router.go('/jobs/job_001');
      await tester.pumpAndSettle();
      expect(_currentLocation(router), '/jobs/job_001');
      expect(find.byType(JobDetailScreen), findsOneWidget);

      router.go('/jobs/job_001/apply');
      await tester.pumpAndSettle();
      expect(_currentLocation(router), '/jobs/job_001/apply');
      expect(find.byType(ReviewApplicationScreen), findsOneWidget);

      router.go('/applied-jobs');
      await tester.pumpAndSettle();
      expect(_currentLocation(router), '/applied-jobs');
      expect(find.byType(AppliedJobsScreen), findsOneWidget);

      router.go('/applied-jobs/app_001/percentiles');
      await tester.pumpAndSettle();
      expect(_currentLocation(router), '/applied-jobs/app_001/percentiles');
      expect(find.byType(SkillPercentilesScreen), findsOneWidget);

      router.go('/subscription');
      await tester.pumpAndSettle();
      expect(_currentLocation(router), '/subscription');
      expect(find.byType(SubscriptionComparisonScreen), findsOneWidget);

      router.go('/profile/edit');
      await tester.pumpAndSettle();
      expect(_currentLocation(router), '/profile/edit');
      expect(find.byType(EditCandidateProfileScreen), findsOneWidget);
    });

    testWidgets(
      'SnackBar from SubscriptionComparisonScreen clears cleanly when popping back to /jobs',
      (WidgetTester tester) async {
        final container = ProviderContainer(
          overrides: [
            useMockApiProvider.overrideWithValue(true),
            paymentRepositoryProvider.overrideWithValue(
              _FailingReceiptPaymentRepo(),
            ),
            authControllerProvider.overrideWith(
              () => _FixedAuthNotifier(AuthSignedIn(testUser)),
            ),
          ],
        );
        addTearDown(container.dispose);

        final router = await _pumpRouterApp(tester, container);
        await tester.pumpAndSettle();
        expect(find.byType(JobsDiscoveryScreen), findsOneWidget);

        router.push('/subscription');
        await tester.pumpAndSettle();
        expect(find.byType(SubscriptionComparisonScreen), findsOneWidget);

        await tester.scrollUntilVisible(
          find.text('PDF'),
          200,
          scrollable: find.byType(Scrollable).first,
        );
        await tester.tap(find.text('PDF'));
        await tester.pumpAndSettle();

        expect(
          find.text('Could not download receipt PDF. Please try again.'),
          findsOneWidget,
        );

        await tester.tap(find.byIcon(Icons.arrow_back));
        await tester.pumpAndSettle();

        expect(tester.takeException(), isNull);
        expect(find.byType(JobsDiscoveryScreen), findsOneWidget);
        expect(
          find.text('Could not download receipt PDF. Please try again.'),
          findsNothing,
        );
      },
    );
  });
}
