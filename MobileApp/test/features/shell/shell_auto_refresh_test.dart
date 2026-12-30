import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:talentgraph/app/router/app_router.dart';
import 'package:talentgraph/app/theme/app_theme.dart';
import 'package:talentgraph/core/data/repositories.dart';
import 'package:talentgraph/core/domain/tg_enums.dart';
import 'package:talentgraph/core/domain/tg_models.dart';
import 'package:talentgraph/features/auth/domain/auth_state.dart';
import 'package:talentgraph/features/auth/domain/user.dart';
import 'package:talentgraph/features/auth/presentation/auth_controller.dart';
import 'package:talentgraph/features/shell/job_brief_model.dart';
import 'package:talentgraph/features/shell/jobs_discovery_screen.dart';
import 'package:talentgraph/features/shell/shell.dart';

class _TestAuthNotifier extends AuthController {
  _TestAuthNotifier(this._state);
  final AuthState _state;

  @override
  AuthState build() => _state;
}

class _CountingMutableJobsRepo implements JobsRepository {
  _CountingMutableJobsRepo(this.jobs, {this.onListJobsPage});

  List<JobBriefModel> jobs;
  final Future<JobsPageResult> Function(int page, int limit)? onListJobsPage;
  int listJobsPageCallCount = 0;

  @override
  Future<List<JobBriefModel>> listJobs({
    String? searchTerm,
    String? category,
    String? skills,
    String? companyId,
    int page = 1,
    int limit = 100,
  }) async =>
      (await listJobsPage(
        searchTerm: searchTerm,
        category: category,
        skills: skills,
        companyId: companyId,
        page: page,
        limit: limit,
      )).jobs;

  @override
  Future<JobsPageResult> listJobsPage({
    String? searchTerm,
    String? category,
    String? skills,
    String? companyId,
    int page = 1,
    int limit = 100,
  }) async {
    listJobsPageCallCount++;
    if (onListJobsPage != null) {
      return onListJobsPage!(page, limit);
    }
    final current = List<JobBriefModel>.of(jobs);
    return JobsPageResult(
      jobs: current,
      page: page,
      limit: limit,
      total: current.length,
      totalPages: current.isEmpty ? 0 : 1,
    );
  }

  @override
  Future<JobDetailModel?> getJobDetail(String jobId) async => null;

  @override
  Future<void> toggleBookmark(String jobId) async {}
}

class _CountingMutableAppsRepo implements ApplicationsRepository {
  _CountingMutableAppsRepo(this.apps, {this.onListApplications});

  List<ApplicationModel> apps;
  final Future<List<ApplicationModel>> Function()? onListApplications;
  int listApplicationsCallCount = 0;

  @override
  Future<List<ApplicationModel>> listApplications() async {
    listApplicationsCallCount++;
    if (onListApplications != null) {
      return onListApplications!();
    }
    return List<ApplicationModel>.of(apps);
  }

  @override
  Future<ApplicationModel?> getApplication(String id) async => null;

  @override
  Future<ApplicationModel> applyToJob({
    required String jobId,
    String? cvFilePath,
    String? cvFileName,
  }) => throw UnimplementedError();

  @override
  Future<String?> getProfileCvUrl() async => null;
}

class _CountingNotificationsRepo implements NotificationsRepository {
  int getUnreadCountCallCount = 0;

  @override
  Future<List<NotificationItemModel>> listNotifications() async => const [];

  @override
  Future<int> getUnreadCount() async {
    getUnreadCountCallCount++;
    return 0;
  }

  @override
  Future<void> markRead(String id) async {}

  @override
  Future<void> markAllRead() async {}

  @override
  Future<void> registerDeviceToken({
    required String token,
    required String platform,
  }) async {}

  @override
  Future<void> unregisterDeviceToken({required String token}) async {}
}

JobBriefModel _makeJob(String id, String title) => JobBriefModel(
  jobId: id,
  title: title,
  company: 'Company $id',
  isVerified: true,
  isBookmarked: false,
  location: 'Remote',
  jobType: 'Full-time',
  level: 'Senior',
  postedAgo: 'Just now',
  summary: 'Summary for $title',
  skillChips: const ['Dart'],
  evidenceTrailActive: false,
  evidenceTrailText: 'Review',
);

ApplicationModel _makeApp(String id, String jobId) => ApplicationModel(
  id: id,
  referenceCode: 'REF-$id',
  jobId: jobId,
  jobTitle: 'Role $jobId',
  companyName: 'Company $jobId',
  isVerifiedCompany: true,
  location: 'Remote',
  jobType: 'Full-time',
  status: ApplicationStatus.applied,
  appliedAt: DateTime(2026, 12, 29, 9, 0, 0),
  cvFileName: 'resume.pdf',
  cvFileSizeLabel: 'PDF',
  matchScore: 85,
  hasEnoughCohortData: false,
  percentiles: const [],
);

const _signedInUser = TalentGraphUser(
  id: 'cand-1',
  name: 'Test Candidate',
  email: 'cand@example.com',
  role: 'CANDIDATE',
  status: 'ACTIVE',
);

ProviderContainer _makeContainer({
  required JobsRepository jobsRepo,
  required ApplicationsRepository appsRepo,
  NotificationsRepository? notificationsRepo,
  required DateTime Function() clock,
  AuthState authState = const AuthSignedIn(_signedInUser),
}) {
  return ProviderContainer(
    overrides: [
      useMockApiProvider.overrideWithValue(true),
      jobsRepositoryProvider.overrideWithValue(jobsRepo),
      applicationsRepositoryProvider.overrideWithValue(appsRepo),
      if (notificationsRepo != null)
        notificationsRepositoryProvider.overrideWithValue(notificationsRepo),
      jobsClockProvider.overrideWithValue(clock),
      authControllerProvider.overrideWith(() => _TestAuthNotifier(authState)),
    ],
  );
}

/// Valid Flutter AppLifecycleListener sequence:
/// resumed -> inactive -> hidden -> paused -> hidden -> inactive -> resumed
void _cyclePauseAndResume(WidgetTester tester) {
  tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
  tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.hidden);
  tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
  tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.hidden);
  tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
  tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
}

void _cycleHiddenAndResume(WidgetTester tester) {
  tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
  tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.hidden);
  tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
  tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
}

void main() {
  testWidgets(
    'ShellScreen refreshes jobs and applications silently on resume and respects exact ms throttle boundaries',
    (WidgetTester tester) async {
      var now = DateTime(2026, 12, 29, 10, 0, 0);
      final jobsRepo = _CountingMutableJobsRepo([
        _makeJob('job-1', 'Initial Platform Engineer'),
      ]);
      final appsRepo = _CountingMutableAppsRepo(const []);

      final container = _makeContainer(
        jobsRepo: jobsRepo,
        appsRepo: appsRepo,
        clock: () => now,
      );
      addTearDown(container.dispose);

      final router = GoRouter(
        initialLocation: '/jobs',
        routes: [
          ShellRoute(
            builder: (context, state, child) {
              final tabIndex = switch (state.matchedLocation) {
                '/assessments' => 1,
                '/notifications' => 2,
                _ => 0,
              };
              return ShellScreen(tabIndex: tabIndex);
            },
            routes: [
              GoRoute(
                path: '/jobs',
                pageBuilder:
                    (context, state) =>
                        const NoTransitionPage(child: SizedBox.shrink()),
              ),
              GoRoute(
                path: '/assessments',
                pageBuilder:
                    (context, state) =>
                        const NoTransitionPage(child: SizedBox.shrink()),
              ),
              GoRoute(
                path: '/notifications',
                pageBuilder:
                    (context, state) =>
                        const NoTransitionPage(child: SizedBox.shrink()),
              ),
            ],
          ),
        ],
      );
      addTearDown(router.dispose);

      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: container,
          child: MaterialApp.router(
            theme: lightTheme,
            darkTheme: darkTheme,
            themeMode: ThemeMode.dark,
            routerConfig: router,
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(jobsRepo.listJobsPageCallCount, 1);
      expect(appsRepo.listApplicationsCallCount, 1);
      expect(find.text('Initial Platform Engineer'), findsOneWidget);
      expect(find.text('Applied (0)'), findsOneWidget);

      // Inactive, hidden & paused do NOT trigger refresh even after throttle window.
      now = now.add(const Duration(seconds: 20));
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.hidden);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
      await tester.pumpAndSettle();
      expect(jobsRepo.listJobsPageCallCount, 1);
      expect(appsRepo.listApplicationsCallCount, 1);

      // Return to resumed at 0ms elapsed from initial fetch -> throttled.
      now = DateTime(2026, 12, 29, 10, 0, 0);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.hidden);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      await tester.pumpAndSettle();
      expect(jobsRepo.listJobsPageCallCount, 1);
      expect(appsRepo.listApplicationsCallCount, 1);

      // BVA 14999ms elapsed -> throttled
      now = DateTime(2026, 12, 29, 10, 0, 14, 999);
      _cycleHiddenAndResume(tester);
      await tester.pumpAndSettle();
      expect(jobsRepo.listJobsPageCallCount, 1);
      expect(appsRepo.listApplicationsCallCount, 1);

      // BVA 15000ms elapsed -> triggers silent refresh and updates both new job and Applied badge!
      jobsRepo.jobs = [
        _makeJob('job-2', 'Freshly Published Role'),
        _makeJob('job-1', 'Initial Platform Engineer'),
      ];
      appsRepo.apps = [_makeApp('app-1', 'job-1')];
      now = DateTime(2026, 12, 29, 10, 0, 15, 0);
      _cyclePauseAndResume(tester);
      await tester.pumpAndSettle();
      expect(jobsRepo.listJobsPageCallCount, 2);
      expect(appsRepo.listApplicationsCallCount, 2);
      expect(find.text('Freshly Published Role'), findsOneWidget);
      expect(find.text('Applied (1)'), findsOneWidget);
      expect(find.text('Applied'), findsOneWidget);

      // BVA 15001ms elapsed -> triggers silent refresh
      now = now.add(const Duration(milliseconds: 15001));
      _cyclePauseAndResume(tester);
      await tester.pumpAndSettle();
      expect(jobsRepo.listJobsPageCallCount, 3);
      expect(appsRepo.listApplicationsCallCount, 3);

      // After throttle window, tapping Assessments and Notifications does NOT refresh jobs.
      now = now.add(const Duration(seconds: 20));
      await tester.tap(find.text('Assessments').last);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Notifications').last);
      await tester.pumpAndSettle();
      expect(jobsRepo.listJobsPageCallCount, 3);

      // Tapping Jobs tab (index 0) after throttle window DOES refresh jobs.
      await tester.tap(find.text('Jobs').last);
      await tester.pumpAndSettle();
      expect(jobsRepo.listJobsPageCallCount, 4);

      // Immediately tapping Jobs again is throttled.
      await tester.tap(find.text('Jobs').last);
      await tester.pumpAndSettle();
      expect(jobsRepo.listJobsPageCallCount, 4);
    },
  );

  testWidgets(
    'Signed-out resume triggers 0 protected API requests on ShellScreen',
    (WidgetTester tester) async {
      final now = DateTime(2026, 12, 29, 10, 0, 0);
      final jobsRepo = _CountingMutableJobsRepo([_makeJob('j1', 'Role 1')]);
      final appsRepo = _CountingMutableAppsRepo([_makeApp('a1', 'j1')]);
      final notifRepo = _CountingNotificationsRepo();

      final container = _makeContainer(
        jobsRepo: jobsRepo,
        appsRepo: appsRepo,
        notificationsRepo: notifRepo,
        clock: () => now,
        authState: const AuthSignedOut(),
      );
      addTearDown(container.dispose);

      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: container,
          child: MaterialApp(
            theme: lightTheme,
            darkTheme: darkTheme,
            themeMode: ThemeMode.dark,
            home: const ShellScreen(tabIndex: 0),
          ),
        ),
      );
      await tester.pumpAndSettle();
      final notifBaselineBeforeResume = notifRepo.getUnreadCountCallCount;

      _cyclePauseAndResume(tester);
      await tester.pumpAndSettle();

      expect(jobsRepo.listJobsPageCallCount, 0);
      expect(appsRepo.listApplicationsCallCount, 0);
      expect(notifRepo.getUnreadCountCallCount, notifBaselineBeforeResume);
    },
  );

  testWidgets(
    'Simultaneous ShellScreen and _StatefulAppShell mount deduplicates resume refresh to 1 fetch each',
    (WidgetTester tester) async {
      var now = DateTime(2026, 12, 29, 10, 0, 0);
      final jobsRepo = _CountingMutableJobsRepo([_makeJob('j1', 'Role 1')]);
      final appsRepo = _CountingMutableAppsRepo([_makeApp('a1', 'j1')]);
      final notifRepo = _CountingNotificationsRepo();

      final container = _makeContainer(
        jobsRepo: jobsRepo,
        appsRepo: appsRepo,
        notificationsRepo: notifRepo,
        clock: () => now,
      );
      addTearDown(container.dispose);

      final router = container.read(goRouterProvider);

      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: container,
          child: Stack(
            textDirection: TextDirection.ltr,
            children: [
              MaterialApp.router(
                theme: lightTheme,
                darkTheme: darkTheme,
                themeMode: ThemeMode.dark,
                routerConfig: router,
              ),
              MaterialApp(
                theme: lightTheme,
                darkTheme: darkTheme,
                themeMode: ThemeMode.dark,
                home: const ShellScreen(tabIndex: 0),
              ),
            ],
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(jobsRepo.listJobsPageCallCount, 1);
      expect(appsRepo.listApplicationsCallCount, 1);

      now = now.add(const Duration(seconds: 20));
      _cyclePauseAndResume(tester);
      await tester.pumpAndSettle();

      expect(jobsRepo.listJobsPageCallCount, 2);
      expect(appsRepo.listApplicationsCallCount, 2);
    },
  );

  testWidgets(
    'JobsDiscoveryScreen cold mount while initial build is pending does not double-fetch and safe when disposed before post-frame callback',
    (WidgetTester tester) async {
      final now = DateTime(2026, 12, 29, 10, 0, 0);
      final initialCompleter = Completer<JobsPageResult>();
      final jobsRepo = _CountingMutableJobsRepo(
        const [],
        onListJobsPage: (page, limit) => initialCompleter.future,
      );
      final appsRepo = _CountingMutableAppsRepo(const []);

      final container = _makeContainer(
        jobsRepo: jobsRepo,
        appsRepo: appsRepo,
        clock: () => now,
      );
      addTearDown(container.dispose);

      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: container,
          child: MaterialApp(
            theme: lightTheme,
            darkTheme: darkTheme,
            themeMode: ThemeMode.dark,
            home: const JobsDiscoveryScreen(),
          ),
        ),
      );
      // Let post-frame callback fire while initial future is still pending
      await tester.pump();
      expect(jobsRepo.listJobsPageCallCount, 1);

      // Now dispose before initial future finishes -> no exception
      await tester.pumpWidget(const SizedBox.shrink());
      initialCompleter.complete(
        JobsPageResult(
          jobs: [_makeJob('j1', 'Role 1')],
          page: 1,
          limit: 100,
          total: 1,
          totalPages: 1,
        ),
      );
      await tester.pump();
      expect(tester.takeException(), isNull);
      expect(jobsRepo.listJobsPageCallCount, 1);

      // Mount and immediately unmount before post-frame callback runs
      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: container,
          child: MaterialApp(
            theme: lightTheme,
            darkTheme: darkTheme,
            themeMode: ThemeMode.dark,
            home: const JobsDiscoveryScreen(),
          ),
        ),
      );
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
      expect(tester.takeException(), isNull);
      expect(jobsRepo.listJobsPageCallCount, 1);
    },
  );

  testWidgets(
    'App-Resume Storm: 30 rapid paused->resumed transitions inside 2s trigger <= 1 jobs & <= 1 apps fetch',
    (WidgetTester tester) async {
      var now = DateTime(2026, 12, 29, 10, 0, 0);
      final jobsRepo = _CountingMutableJobsRepo([_makeJob('j1', 'Role 1')]);
      final appsRepo = _CountingMutableAppsRepo([_makeApp('a1', 'j1')]);

      final container = _makeContainer(
        jobsRepo: jobsRepo,
        appsRepo: appsRepo,
        clock: () => now,
      );
      addTearDown(container.dispose);

      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: container,
          child: MaterialApp(
            theme: lightTheme,
            darkTheme: darkTheme,
            themeMode: ThemeMode.dark,
            home: const ShellScreen(tabIndex: 0),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(jobsRepo.listJobsPageCallCount, 1);
      expect(appsRepo.listApplicationsCallCount, 1);

      // Advance past throttle window so the first resume refreshes
      now = now.add(const Duration(seconds: 20));
      for (var i = 0; i < 30; i++) {
        _cyclePauseAndResume(tester);
        now = now.add(const Duration(milliseconds: 50)); // 1.5s total
      }
      await tester.pumpAndSettle();

      // Strictly 1 additional fetch each across all 30 rapid transitions
      expect(jobsRepo.listJobsPageCallCount, 2);
      expect(appsRepo.listApplicationsCallCount, 2);
    },
  );

  testWidgets(
    'Tab-Switch Storm: mounting/unmounting JobsDiscoveryScreen 25 times inside 5s throws 0 exceptions and respects throttle',
    (WidgetTester tester) async {
      var now = DateTime(2026, 12, 29, 10, 0, 0);
      final jobsRepo = _CountingMutableJobsRepo([_makeJob('j1', 'Role 1')]);
      final appsRepo = _CountingMutableAppsRepo(const []);

      final container = _makeContainer(
        jobsRepo: jobsRepo,
        appsRepo: appsRepo,
        clock: () => now,
      );
      addTearDown(container.dispose);

      for (var i = 0; i < 25; i++) {
        await tester.pumpWidget(
          UncontrolledProviderScope(
            container: container,
            child: MaterialApp(
              theme: lightTheme,
              darkTheme: darkTheme,
              themeMode: ThemeMode.dark,
              home: const JobsDiscoveryScreen(),
            ),
          ),
        );
        await tester.pump(const Duration(milliseconds: 100));
        now = now.add(const Duration(milliseconds: 200)); // 5s total
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump();
        expect(tester.takeException(), isNull);
      }

      expect(jobsRepo.listJobsPageCallCount, 1);
    },
  );

  testWidgets(
    'Offline Flapping: TimeoutException -> DioException -> 200 OK preserves populated list and recovers cleanly',
    (WidgetTester tester) async {
      var now = DateTime(2026, 12, 29, 10, 0, 0);
      var callStep = 0;
      final jobsRepo = _CountingMutableJobsRepo(
        const [],
        onListJobsPage: (page, limit) async {
          callStep++;
          if (callStep == 1) {
            return JobsPageResult(
              jobs: [_makeJob('j1', 'Stable Valid Role')],
              page: 1,
              limit: limit,
              total: 1,
              totalPages: 1,
            );
          }
          if (callStep == 2) {
            throw TimeoutException('request timed out');
          }
          if (callStep == 3) {
            throw DioException(
              requestOptions: RequestOptions(path: '/jobs'),
              type: DioExceptionType.connectionError,
            );
          }
          return JobsPageResult(
            jobs: [
              _makeJob('j2', 'Recovered Role'),
              _makeJob('j1', 'Stable Valid Role'),
            ],
            page: 1,
            limit: limit,
            total: 2,
            totalPages: 1,
          );
        },
      );
      final appsRepo = _CountingMutableAppsRepo(const []);

      final container = _makeContainer(
        jobsRepo: jobsRepo,
        appsRepo: appsRepo,
        clock: () => now,
      );
      addTearDown(container.dispose);

      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: container,
          child: MaterialApp(
            theme: lightTheme,
            darkTheme: darkTheme,
            themeMode: ThemeMode.dark,
            home: const ShellScreen(tabIndex: 0),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Stable Valid Role'), findsOneWidget);

      // TimeoutException -> preserves data
      now = now.add(const Duration(seconds: 20));
      _cyclePauseAndResume(tester);
      await tester.pumpAndSettle();
      expect(callStep, 2);
      expect(find.text('Stable Valid Role'), findsOneWidget);
      expect(find.text('Could not load jobs'), findsNothing);

      // DioException -> still preserves data, _isRefreshingSilently not stuck
      now = now.add(const Duration(seconds: 20));
      _cyclePauseAndResume(tester);
      await tester.pumpAndSettle();
      expect(callStep, 3);
      expect(find.text('Stable Valid Role'), findsOneWidget);
      expect(find.text('Could not load jobs'), findsNothing);

      // 200 OK -> recovers cleanly and displays new job
      now = now.add(const Duration(seconds: 20));
      _cyclePauseAndResume(tester);
      await tester.pumpAndSettle();
      expect(callStep, 4);
      expect(find.text('Recovered Role'), findsOneWidget);
      expect(find.text('Stable Valid Role'), findsOneWidget);
    },
  );
}
