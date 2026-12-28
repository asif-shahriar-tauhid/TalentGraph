import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:flutter/material.dart';
import 'package:talentgraph/app/theme/app_theme.dart';
import 'package:talentgraph/core/data/repositories.dart';
import 'package:talentgraph/core/domain/tg_models.dart';
import 'package:talentgraph/features/auth/domain/auth_state.dart';
import 'package:talentgraph/features/auth/domain/user.dart';
import 'package:talentgraph/features/auth/presentation/auth_controller.dart';
import 'package:talentgraph/features/shell/job_brief_model.dart';
import 'package:talentgraph/features/shell/shell.dart';

class _TestAuthNotifier extends AuthController {
  _TestAuthNotifier(this._state);
  final AuthState _state;

  @override
  AuthState build() => _state;
}

class _CountingMutableJobsRepo implements JobsRepository {
  _CountingMutableJobsRepo(this.jobs);

  List<JobBriefModel> jobs;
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

void main() {
  testWidgets(
    'ShellScreen refreshes jobs silently only on resume and Jobs tab selection while respecting throttle',
    (WidgetTester tester) async {
      var now = DateTime(2026, 12, 29, 10, 0, 0);
      final jobsRepo = _CountingMutableJobsRepo([
        _makeJob('job-1', 'Initial Platform Engineer'),
      ]);

      final container = ProviderContainer(
        overrides: [
          useMockApiProvider.overrideWithValue(true),
          jobsRepositoryProvider.overrideWithValue(jobsRepo),
          jobsClockProvider.overrideWithValue(() => now),
          authControllerProvider.overrideWith(
            () => _TestAuthNotifier(
              const AuthSignedIn(
                TalentGraphUser(
                  id: 'cand-1',
                  name: 'Test Candidate',
                  email: 'cand@example.com',
                  role: 'CANDIDATE',
                  status: 'ACTIVE',
                ),
              ),
            ),
          ),
        ],
      );
      addTearDown(container.dispose);

      final router = GoRouter(
        initialLocation: '/jobs',
        routes: [
          GoRoute(
            path: '/jobs',
            builder: (context, state) => const ShellScreen(tabIndex: 0),
          ),
          GoRoute(
            path: '/assessments',
            builder: (context, state) => const ShellScreen(tabIndex: 1),
          ),
          GoRoute(
            path: '/notifications',
            builder: (context, state) => const ShellScreen(tabIndex: 2),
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
      expect(find.text('Initial Platform Engineer'), findsOneWidget);

      // Inactive, hidden & paused do NOT trigger refresh even after throttle window.
      now = now.add(const Duration(seconds: 20));
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.hidden);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
      await tester.pumpAndSettle();
      expect(jobsRepo.listJobsPageCallCount, 1);

      // Reset clock relative to initial fetch (14s elapsed) -> throttled on resume.
      now = DateTime(2026, 12, 29, 10, 0, 14);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.hidden);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      await tester.pumpAndSettle();
      expect(jobsRepo.listJobsPageCallCount, 1);

      // At 15s elapsed -> resume triggers silent refresh and shows new job.
      jobsRepo.jobs = [
        _makeJob('job-2', 'Freshly Published Role'),
        _makeJob('job-1', 'Initial Platform Engineer'),
      ];
      now = DateTime(2026, 12, 29, 10, 0, 15);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.hidden);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.hidden);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      await tester.pumpAndSettle();
      expect(jobsRepo.listJobsPageCallCount, 2);
      expect(find.text('Freshly Published Role'), findsOneWidget);

      // After throttle window, tapping Assessments and Notifications does NOT refresh jobs.
      now = now.add(const Duration(seconds: 20));
      await tester.tap(find.text('Assessments').last);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Notifications').last);
      await tester.pumpAndSettle();
      expect(jobsRepo.listJobsPageCallCount, 2);

      // Tapping Jobs tab (index 0) after throttle window DOES refresh jobs.
      await tester.tap(find.text('Jobs').last);
      await tester.pumpAndSettle();
      expect(jobsRepo.listJobsPageCallCount, 3);

      // Immediately tapping Jobs again is throttled.
      await tester.tap(find.text('Jobs').last);
      await tester.pumpAndSettle();
      expect(jobsRepo.listJobsPageCallCount, 3);
    },
  );
}
