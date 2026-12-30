import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:talentgraph/app/theme/app_theme.dart';
import 'package:talentgraph/core/data/mock_repositories.dart';
import 'package:talentgraph/core/data/repositories.dart';
import 'package:talentgraph/core/domain/tg_enums.dart';
import 'package:talentgraph/core/domain/tg_models.dart';
import 'package:talentgraph/features/auth/domain/auth_state.dart';
import 'package:talentgraph/features/auth/domain/user.dart';
import 'package:talentgraph/features/auth/presentation/auth_controller.dart';
import 'package:talentgraph/features/shell/filter_jobs_bottom_sheet.dart';
import 'package:talentgraph/features/shell/job_brief_model.dart';
import 'package:talentgraph/features/shell/job_detail_screen.dart';
import 'package:talentgraph/features/shell/jobs_discovery_screen.dart';
import 'package:talentgraph/features/shell/shell.dart';

class _TestAuthNotifier extends AuthController {
  _TestAuthNotifier(this._state);
  final AuthState _state;
  @override
  AuthState build() => _state;
}

class _FailingThenRecoveringJobsRepo implements JobsRepository {
  final MockJobsRepository _delegate = MockJobsRepository();
  bool shouldFail = true;

  @override
  Future<List<JobBriefModel>> listJobs({
    String? searchTerm,
    String? category,
    String? skills,
    String? companyId,
    int page = 1,
    int limit = 100,
  }) async {
    return (await listJobsPage(
      searchTerm: searchTerm,
      category: category,
      skills: skills,
      companyId: companyId,
      page: page,
      limit: limit,
    )).jobs;
  }

  @override
  Future<JobsPageResult> listJobsPage({
    String? searchTerm,
    String? category,
    String? skills,
    String? companyId,
    int page = 1,
    int limit = 100,
  }) async {
    if (shouldFail) {
      throw Exception('Network unavailable');
    }
    return _delegate.listJobsPage(
      searchTerm: searchTerm,
      category: category,
      skills: skills,
      companyId: companyId,
      page: page,
      limit: limit,
    );
  }

  @override
  Future<JobDetailModel?> getJobDetail(String jobId) =>
      _delegate.getJobDetail(jobId);

  @override
  Future<void> toggleBookmark(String jobId) => _delegate.toggleBookmark(jobId);
}

class _CustomJobsRepo implements JobsRepository {
  _CustomJobsRepo(this._jobs, {this.detailById = const {}});

  final List<JobBriefModel> _jobs;
  final Map<String, JobDetailModel> detailById;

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
    final safePage = page < 1 ? 1 : page;
    final safeLimit = limit < 1 ? 1 : limit;
    final total = _jobs.length;
    final totalPages = total == 0 ? 0 : (total / safeLimit).ceil();
    final start = (safePage - 1) * safeLimit;
    final end = (start + safeLimit) > total ? total : (start + safeLimit);
    final slice =
        start >= total ? const <JobBriefModel>[] : List.of(_jobs.sublist(start, end));
    return JobsPageResult(
      jobs: slice,
      page: safePage,
      limit: safeLimit,
      total: total,
      totalPages: totalPages,
    );
  }

  @override
  Future<JobDetailModel?> getJobDetail(String jobId) async =>
      detailById[jobId];

  @override
  Future<void> toggleBookmark(String jobId) async {}
}

class _CustomApplicationsRepo implements ApplicationsRepository {
  _CustomApplicationsRepo(this._apps);

  final List<ApplicationModel> _apps;

  @override
  Future<List<ApplicationModel>> listApplications() async => List.of(_apps);

  @override
  Future<ApplicationModel?> getApplication(String id) async => null;

  @override
  Future<ApplicationModel> applyToJob({
    required String jobId,
    String? cvFilePath,
    String? cvFileName,
  }) {
    throw UnimplementedError();
  }

  @override
  Future<String?> getProfileCvUrl() async => null;
}

class _DelayedJobsRepo implements JobsRepository {
  _DelayedJobsRepo(this.completer);
  final Completer<List<JobBriefModel>> completer;

  @override
  Future<List<JobBriefModel>> listJobs({
    String? searchTerm,
    String? category,
    String? skills,
    String? companyId,
    int page = 1,
    int limit = 100,
  }) => completer.future;

  @override
  Future<JobsPageResult> listJobsPage({
    String? searchTerm,
    String? category,
    String? skills,
    String? companyId,
    int page = 1,
    int limit = 100,
  }) async {
    final jobs = await completer.future;
    return JobsPageResult(
      jobs: jobs,
      page: page,
      limit: limit,
      total: jobs.length,
      totalPages: jobs.isEmpty ? 0 : 1,
    );
  }

  @override
  Future<JobDetailModel?> getJobDetail(String jobId) async => null;

  @override
  Future<void> toggleBookmark(String jobId) async {}
}

class _DelayedApplicationsRepo implements ApplicationsRepository {
  _DelayedApplicationsRepo(this.completer);
  final Completer<List<ApplicationModel>> completer;

  @override
  Future<List<ApplicationModel>> listApplications() => completer.future;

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

class _PaginatedCallbackJobsRepo implements JobsRepository {
  _PaginatedCallbackJobsRepo(this._onListJobsPage);

  final Future<JobsPageResult> Function(int page, int limit) _onListJobsPage;
  final List<(int page, int limit)> calls = [];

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
  }) {
    calls.add((page, limit));
    return _onListJobsPage(page, limit);
  }

  @override
  Future<JobDetailModel?> getJobDetail(String jobId) async => null;

  @override
  Future<void> toggleBookmark(String jobId) async {}
}

ProviderContainer _createTestContainer({
  JobsRepository? customRepo,
  ApplicationsRepository? customAppsRepo,
}) {
  return ProviderContainer(
    overrides: [
      useMockApiProvider.overrideWithValue(true),
      if (customRepo != null)
        jobsRepositoryProvider.overrideWithValue(customRepo),
      if (customAppsRepo != null)
        applicationsRepositoryProvider.overrideWithValue(customAppsRepo),
      authControllerProvider.overrideWith(
        () => _TestAuthNotifier(
          const AuthSignedIn(
            TalentGraphUser(
              id: '1',
              name: 'Test User',
              email: 'test@example.com',
              role: 'CANDIDATE',
              status: 'ACTIVE',
            ),
          ),
        ),
      ),
    ],
  );
}

void main() {
  group('ShellScreen bottom nav', () {
    testWidgets('renders exactly one NavigationBar on Jobs tab', (
      WidgetTester tester,
    ) async {
      final container = _createTestContainer();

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

      expect(find.byType(JobsDiscoveryScreen), findsOneWidget);
      expect(find.byType(NavigationBar), findsOneWidget);
      expect(find.byType(BottomNavigationBar), findsNothing);
    });
  });

  group('JobsDiscoveryScreen layout', () {
    testWidgets('no overflow at 360x800 viewport', (WidgetTester tester) async {
      final container = _createTestContainer();

      await tester.binding.setSurfaceSize(const Size(360, 800));
      addTearDown(() async {
        await tester.binding.setSurfaceSize(const Size(800, 600));
      });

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

      await tester.pumpAndSettle();

      expect(find.byType(JobsDiscoveryScreen), findsOneWidget);
    });
  });

  group('JobsDiscoveryScreen search filtering', () {
    testWidgets('non-matching query filters out non-matching jobs', (
      WidgetTester tester,
    ) async {
      final container = _createTestContainer();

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

      await tester.pumpAndSettle();

      expect(find.text('Staff Distributed Systems Engineer'), findsOneWidget);
      expect(find.text('Senior Full Stack Security Engineer'), findsOneWidget);
      expect(find.text('Rust Systems Core Engineer'), findsOneWidget);

      await tester.enterText(find.byType(TextField), 'zzz_nonexistent');
      await tester.pumpAndSettle();

      expect(find.text('Staff Distributed Systems Engineer'), findsNothing);
      expect(find.text('Senior Full Stack Security Engineer'), findsNothing);
      expect(find.text('Rust Systems Core Engineer'), findsNothing);
      expect(find.text('No jobs found'), findsOneWidget);
    });

    testWidgets('matching query keeps matching jobs and clear button resets', (
      WidgetTester tester,
    ) async {
      final container = _createTestContainer();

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

      await tester.pumpAndSettle();

      await tester.enterText(find.byType(TextField), 'rust');
      await tester.pumpAndSettle();

      expect(find.text('Staff Distributed Systems Engineer'), findsNothing);
      expect(find.text('Senior Full Stack Security Engineer'), findsNothing);
      expect(find.text('Rust Systems Core Engineer'), findsOneWidget);

      await tester.tap(find.byIcon(Icons.cancel));
      await tester.pumpAndSettle();

      expect(find.text('Staff Distributed Systems Engineer'), findsOneWidget);
      expect(find.text('Senior Full Stack Security Engineer'), findsOneWidget);
      expect(find.text('Rust Systems Core Engineer'), findsOneWidget);
    });
  });

  group('JobsDiscoveryScreen backend-backed filters & bottom sheet', () {
    List<JobBriefModel> buildRichJobs(DateTime now) => [
      JobBriefModel(
        jobId: 'j_remote_staff',
        title: 'Staff Distributed Systems Engineer',
        company: 'Nexus Cloud',
        isVerified: true,
        isBookmarked: false,
        location: 'San Francisco, CA',
        workArrangement: JobFilterOptions.remote,
        jobType: JobFilterOptions.fullTime,
        level: JobFilterOptions.staffPrincipal,
        postedAgo: '12h ago',
        summary: 'Lead distributed storage.',
        skillChips: const ['Go'],
        skillCategories: const ['Backend', 'Infrastructure'],
        createdAt: now.subtract(const Duration(hours: 12)),
        evidenceTrailActive: true,
        evidenceTrailText: '45m timed assessment',
      ),
      JobBriefModel(
        jobId: 'j_hybrid_senior',
        title: 'Senior Security Engineer',
        company: 'Aegis Labs',
        isVerified: true,
        isBookmarked: false,
        location: 'London, UK',
        workArrangement: JobFilterOptions.hybrid,
        jobType: JobFilterOptions.contract,
        level: JobFilterOptions.senior,
        postedAgo: '3d ago',
        summary: 'Zero-trust verification.',
        skillChips: const ['TypeScript'],
        skillCategories: const ['Security'],
        createdAt: now.subtract(const Duration(days: 3)),
        evidenceTrailActive: false,
        evidenceTrailText: 'Skill evidence profile review',
      ),
      JobBriefModel(
        jobId: 'j_onsite_mid',
        title: 'Mid-level Product Engineer',
        company: 'Vektor Labs',
        isVerified: false,
        isBookmarked: false,
        location: 'Berlin, DE',
        workArrangement: JobFilterOptions.onsite,
        jobType: JobFilterOptions.partTime,
        level: JobFilterOptions.midLevel,
        postedAgo: '14d ago',
        summary: 'Build frontend workflows.',
        skillChips: const ['Flutter'],
        skillCategories: const ['Mobile'],
        createdAt: now.subtract(const Duration(days: 14)),
        evidenceTrailActive: true,
        evidenceTrailText: '30m timed assessment',
      ),
      JobBriefModel(
        jobId: 'j_remote_entry_intern',
        title: 'Software Engineering Intern',
        company: 'Nova Systems',
        isVerified: true,
        isBookmarked: false,
        location: 'Remote',
        workArrangement: JobFilterOptions.remote,
        jobType: JobFilterOptions.internship,
        level: JobFilterOptions.entry,
        postedAgo: '45d ago',
        summary: 'Learn backend fundamentals.',
        skillChips: const ['Python'],
        skillCategories: const ['Backend'],
        createdAt: now.subtract(const Duration(days: 45)),
        evidenceTrailActive: false,
        evidenceTrailText: 'Skill evidence profile review',
      ),
    ];

    testWidgets(
      'quick chips row renders Remote, Hybrid, Full-time, Timed Assessment, All Filters and filters live jobs',
      (WidgetTester tester) async {
        final jobs = buildRichJobs(DateTime.now());
        final container = _createTestContainer(
          customRepo: _CustomJobsRepo(jobs),
        );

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

        await tester.pumpAndSettle();

        expect(find.widgetWithText(ChoiceChip, 'Remote'), findsOneWidget);
        expect(find.widgetWithText(ChoiceChip, 'Hybrid'), findsOneWidget);
        expect(find.widgetWithText(ChoiceChip, 'Full-time'), findsOneWidget);
        expect(
          find.widgetWithText(ChoiceChip, 'Timed Assessment'),
          findsOneWidget,
        );
        expect(find.widgetWithText(ChoiceChip, 'All Filters'), findsOneWidget);

        // Toggle Remote quick chip -> 2 Remote roles remain
        await tester.tap(find.widgetWithText(ChoiceChip, 'Remote'));
        await tester.pumpAndSettle();

        expect(find.text('Staff Distributed Systems Engineer'), findsOneWidget);
        expect(find.text('Software Engineering Intern'), findsOneWidget);
        expect(find.text('Senior Security Engineer'), findsNothing);
        expect(find.text('Mid-level Product Engineer'), findsNothing);

        // Toggle Full-time quick chip -> cross-category AND (Remote + Full-time)
        await tester.tap(find.widgetWithText(ChoiceChip, 'Full-time'));
        await tester.pumpAndSettle();

        expect(find.text('Staff Distributed Systems Engineer'), findsOneWidget);
        expect(find.text('Software Engineering Intern'), findsNothing);

        // Untoggle both and verify Hybrid quick chip
        await tester.tap(find.widgetWithText(ChoiceChip, 'Remote'));
        await tester.tap(find.widgetWithText(ChoiceChip, 'Full-time'));
        await tester.pumpAndSettle();

        await tester.tap(find.widgetWithText(ChoiceChip, 'Hybrid'));
        await tester.pumpAndSettle();

        expect(find.text('Senior Security Engineer'), findsOneWidget);
        expect(find.text('Staff Distributed Systems Engineer'), findsNothing);

        // Untoggle Hybrid and verify Timed Assessment quick chip
        await tester.tap(find.widgetWithText(ChoiceChip, 'Hybrid'));
        await tester.pumpAndSettle();

        await tester.tap(find.widgetWithText(ChoiceChip, 'Timed Assessment'));
        await tester.pumpAndSettle();

        expect(find.text('Staff Distributed Systems Engineer'), findsOneWidget);
        expect(find.text('Mid-level Product Engineer'), findsOneWidget);
        expect(find.text('Senior Security Engineer'), findsNothing);
        expect(find.text('Software Engineering Intern'), findsNothing);
      },
    );

    testWidgets(
      'FilterJobsBottomSheet renders all 6 fixed categories and supports OR within & AND across categories, Date Posted single-select, and Reset all',
      (WidgetTester tester) async {
        final jobs = buildRichJobs(DateTime.now());
        final container = _createTestContainer(
          customRepo: _CustomJobsRepo(jobs),
        );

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

        await tester.pumpAndSettle();

        await tester.tap(find.byIcon(Icons.tune));
        await tester.pumpAndSettle();

        expect(find.text('Work Arrangement'), findsOneWidget);
        expect(find.text('Experience Level'), findsOneWidget);
        expect(find.text('Job Type'), findsOneWidget);
        expect(find.text('Assessment Format'), findsOneWidget);
        await tester.ensureVisible(find.text('Date Posted'));
        await tester.pumpAndSettle();
        expect(find.text('Date Posted'), findsOneWidget);
        await tester.ensureVisible(find.text('Skill Category'));
        await tester.pumpAndSettle();
        expect(find.text('Skill Category'), findsOneWidget);

        // Select On-site + Hybrid (OR within Work Arrangement)
        await tester.ensureVisible(
          find.widgetWithText(FilterChip, JobFilterOptions.onsite),
        );
        await tester.pumpAndSettle();
        await tester.tap(
          find.widgetWithText(FilterChip, JobFilterOptions.onsite),
        );
        await tester.tap(
          find.widgetWithText(FilterChip, JobFilterOptions.hybrid),
        );
        await tester.pumpAndSettle();

        await tester.tap(find.text('Show 4 Roles →'));
        await tester.pumpAndSettle();

        expect(find.text('Senior Security Engineer'), findsOneWidget);
        expect(find.text('Mid-level Product Engineer'), findsOneWidget);
        expect(find.text('Staff Distributed Systems Engineer'), findsNothing);
        expect(find.text('Software Engineering Intern'), findsNothing);
        // Active On-site extra chip appears in quick bar
        expect(
          find.widgetWithText(ChoiceChip, JobFilterOptions.onsite),
          findsOneWidget,
        );

        // Re-open sheet, reset, and test Experience Level + Job Type + Assessment Format + Date Posted + Skill Category
        await tester.tap(find.byIcon(Icons.tune));
        await tester.pumpAndSettle();
        await tester.tap(find.text('Reset all (2)'));
        await tester.pumpAndSettle();

        expect(find.text('Staff Distributed Systems Engineer'), findsOneWidget);
        expect(find.text('Senior Security Engineer'), findsOneWidget);
        expect(find.text('Mid-level Product Engineer'), findsOneWidget);
        expect(find.text('Software Engineering Intern'), findsOneWidget);

        // Open sheet and test Experience Level (Entry) + Job Type (Internship) + Assessment Format (Profile Review Only)
        await tester.tap(find.byIcon(Icons.tune));
        await tester.pumpAndSettle();

        await tester.ensureVisible(
          find.widgetWithText(FilterChip, JobFilterOptions.entry),
        );
        await tester.pumpAndSettle();
        await tester.tap(
          find.widgetWithText(FilterChip, JobFilterOptions.entry),
        );
        await tester.ensureVisible(
          find.widgetWithText(FilterChip, JobFilterOptions.internship),
        );
        await tester.pumpAndSettle();
        await tester.tap(
          find.widgetWithText(FilterChip, JobFilterOptions.internship),
        );
        await tester.ensureVisible(
          find.widgetWithText(FilterChip, JobFilterOptions.profileReviewOnly),
        );
        await tester.pumpAndSettle();
        await tester.tap(
          find.widgetWithText(FilterChip, JobFilterOptions.profileReviewOnly),
        );
        await tester.pumpAndSettle();

        await tester.tap(find.text('Show 4 Roles →'));
        await tester.pumpAndSettle();

        expect(find.text('Software Engineering Intern'), findsOneWidget);
        expect(find.text('Staff Distributed Systems Engineer'), findsNothing);
        expect(find.text('Senior Security Engineer'), findsNothing);
        expect(find.text('Mid-level Product Engineer'), findsNothing);

        // Reset, then test Date Posted single-select (Last 24 hours vs Last 7 days) + Skill Category
        await tester.tap(find.byIcon(Icons.tune));
        await tester.pumpAndSettle();
        await tester.tap(find.text('Reset all (3)'));
        await tester.pumpAndSettle();

        await tester.tap(find.byIcon(Icons.tune));
        await tester.pumpAndSettle();

        await tester.ensureVisible(
          find.widgetWithText(FilterChip, JobFilterOptions.last7Days),
        );
        await tester.pumpAndSettle();
        await tester.tap(
          find.widgetWithText(FilterChip, JobFilterOptions.last7Days),
        );
        await tester.pumpAndSettle();
        // Selecting Last 24 hours replaces Last 7 days (single-select -> 1 active)
        await tester.tap(
          find.widgetWithText(FilterChip, JobFilterOptions.last24Hours),
        );
        await tester.pumpAndSettle();
        expect(find.text('1 active'), findsOneWidget);

        await tester.ensureVisible(find.widgetWithText(FilterChip, 'Backend'));
        await tester.pumpAndSettle();
        await tester.tap(find.widgetWithText(FilterChip, 'Backend'));
        await tester.pumpAndSettle();
        expect(find.text('2 active'), findsOneWidget);

        await tester.tap(find.text('Show 4 Roles →'));
        await tester.pumpAndSettle();

        // Only job within 24h AND Backend
        expect(find.text('Staff Distributed Systems Engineer'), findsOneWidget);
        expect(find.text('Senior Security Engineer'), findsNothing);
        expect(find.text('Mid-level Product Engineer'), findsNothing);
        expect(find.text('Software Engineering Intern'), findsNothing);
      },
    );
  });

  group('JobDetailScreen structured metadata', () {
    testWidgets(
      'renders structured metadata, responsibilities, eligibilityNotes, and weighted requirements without overflow at 360x800',
      (WidgetTester tester) async {
        await tester.binding.setSurfaceSize(const Size(360, 800));
        addTearDown(() async {
          await tester.binding.setSurfaceSize(const Size(800, 600));
        });

        final detail = JobDetailModel(
          jobId: 'job-structured-1',
          title: 'Principal Distributed Systems Architect',
          company: 'Chronos Cloud Infrastructure',
          isVerified: true,
          isBookmarked: false,
          location: 'San Francisco, CA',
          workArrangement: 'Hybrid',
          jobType: 'Full-time',
          level: 'Staff & Principal',
          postedAgo: '2d ago',
          summary: 'Lead distributed storage architecture.',
          skillChips: const ['Rust', 'Raft'],
          evidenceTrailActive: true,
          evidenceTrailText: '45m timed assessment',
          missionAndScope:
              'Design multi-region consensus and replication pipelines.',
          responsibilities: const [
            'Own core Raft state machine reliability.',
            'Mentor staff and senior systems engineers.',
          ],
          eligibilityNotes:
              'Eligible for candidates with production systems experience.',
          postedAt: DateTime(2026, 12, 1),
          closesAt: DateTime(2026, 12, 31),
          skillRequirements: const [
            JobSkillRequirementModel(
              id: 'req-1',
              skillName: 'Rust',
              weight: 60,
              minThreshold: 80,
              isPreferred: false,
            ),
            JobSkillRequirementModel(
              id: 'req-2',
              skillName: 'Raft',
              weight: 40,
              minThreshold: 60,
              isPreferred: true,
            ),
          ],
        );

        final container = _createTestContainer(
          customRepo: _CustomJobsRepo(
            [detail],
            detailById: {'job-structured-1': detail},
          ),
        );

        await tester.pumpWidget(
          UncontrolledProviderScope(
            container: container,
            child: MaterialApp(
              theme: lightTheme,
              darkTheme: darkTheme,
              themeMode: ThemeMode.dark,
              home: const JobDetailScreen(jobId: 'job-structured-1'),
            ),
          ),
        );

        await tester.pumpAndSettle();

        expect(find.text('San Francisco, CA'), findsOneWidget);
        expect(find.text('Hybrid'), findsOneWidget);
        expect(find.text('Full-time'), findsOneWidget);
        expect(find.text('Staff & Principal'), findsOneWidget);
        expect(find.text('Closes Dec 31, 2026'), findsOneWidget);
        expect(
          find.text('Design multi-region consensus and replication pipelines.'),
          findsOneWidget,
        );
        expect(
          find.text('Own core Raft state machine reliability.'),
          findsOneWidget,
        );
        expect(
          find.text('Mentor staff and senior systems engineers.'),
          findsOneWidget,
        );
        expect(
          find.text(
            'Eligible for candidates with production systems experience.',
          ),
          findsOneWidget,
        );
        expect(find.text('Rust'), findsWidgets);
        expect(find.text('Raft'), findsWidgets);
        expect(find.text('60%'), findsOneWidget);
        expect(find.text('40%'), findsOneWidget);
        expect(find.text('100%'), findsOneWidget);
        expect(find.textContaining('Min '), findsNothing);
        expect(find.text('Min 80%'), findsNothing);
        expect(find.text('Min 60%'), findsNothing);
      },
    );
  });

  group('sortRecommendedJobs comparator', () {
    JobBriefModel makeJob(
      String id, {
      required bool isVerified,
      required bool evidenceTrailActive,
      DateTime? createdAt,
    }) => JobBriefModel(
      jobId: id,
      title: 'Role $id',
      company: 'Co $id',
      isVerified: isVerified,
      isBookmarked: false,
      location: 'Remote',
      jobType: 'Full-time',
      level: 'Senior',
      postedAgo: '1d ago',
      summary: 'Summary $id',
      skillChips: const ['Dart'],
      evidenceTrailActive: evidenceTrailActive,
      evidenceTrailText: evidenceTrailActive ? 'Timed' : 'SkillGraph',
      createdAt: createdAt,
    );

    test(
      'ranks verified then assessment-backed then newest createdAt desc with null last and preserves input order on ties',
      () {
        final t1 = DateTime(2026, 12, 10);
        final t2 = DateTime(2026, 12, 20);
        final input = [
          makeJob(
            'u_sg_null',
            isVerified: false,
            evidenceTrailActive: false,
            createdAt: null,
          ),
          makeJob(
            'u_sg_old',
            isVerified: false,
            evidenceTrailActive: false,
            createdAt: t1,
          ),
          makeJob(
            'u_sg_new',
            isVerified: false,
            evidenceTrailActive: false,
            createdAt: t2,
          ),
          makeJob(
            'u_t_null',
            isVerified: false,
            evidenceTrailActive: true,
            createdAt: null,
          ),
          makeJob(
            'u_t_new',
            isVerified: false,
            evidenceTrailActive: true,
            createdAt: t2,
          ),
          makeJob(
            'v_sg_tie1',
            isVerified: true,
            evidenceTrailActive: false,
            createdAt: t1,
          ),
          makeJob(
            'v_sg_tie2',
            isVerified: true,
            evidenceTrailActive: false,
            createdAt: t1,
          ),
          makeJob(
            'v_sg_null',
            isVerified: true,
            evidenceTrailActive: false,
            createdAt: null,
          ),
          makeJob(
            'v_t_old',
            isVerified: true,
            evidenceTrailActive: true,
            createdAt: t1,
          ),
          makeJob(
            'v_t_new',
            isVerified: true,
            evidenceTrailActive: true,
            createdAt: t2,
          ),
          makeJob(
            'v_t_null',
            isVerified: true,
            evidenceTrailActive: true,
            createdAt: null,
          ),
        ];

        final originalIds = input.map((j) => j.jobId).toList();
        final sorted = sortRecommendedJobs(input);

        // Input list is not mutated.
        expect(input.map((j) => j.jobId).toList(), originalIds);

        expect(sorted.map((j) => j.jobId).toList(), [
          'v_t_new',
          'v_t_old',
          'v_t_null',
          'v_sg_tie1',
          'v_sg_tie2',
          'v_sg_null',
          'u_t_new',
          'u_t_null',
          'u_sg_new',
          'u_sg_old',
          'u_sg_null',
        ]);
      },
    );

    test('handles empty and single-item lists cleanly', () {
      expect(sortRecommendedJobs(const []), isEmpty);
      final single = [
        makeJob(
          'only',
          isVerified: false,
          evidenceTrailActive: false,
          createdAt: null,
        ),
      ];
      expect(sortRecommendedJobs(single).map((j) => j.jobId).toList(), [
        'only',
      ]);
    });
  });

  group('JobsDiscoveryScreen feed tabs', () {
    testWidgets(
      "'Recommended' tab keeps SkillGraph-only jobs visible and ranks verified + assessment-backed first",
      (WidgetTester tester) async {
        final container = _createTestContainer();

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

        await tester.pumpAndSettle();

        await tester.tap(find.text('Recommended').first);
        await tester.pumpAndSettle();

        expect(find.text('Staff Distributed Systems Engineer'), findsOneWidget);
        expect(find.text('Senior Full Stack Security Engineer'), findsOneWidget);
        expect(find.text('Rust Systems Core Engineer'), findsOneWidget);

        final staffY =
            tester
                .getTopLeft(find.text('Staff Distributed Systems Engineer'))
                .dy;
        final securityY =
            tester
                .getTopLeft(find.text('Senior Full Stack Security Engineer'))
                .dy;
        final rustY =
            tester.getTopLeft(find.text('Rust Systems Core Engineer')).dy;

        // Verified + assessment-backed < verified + SkillGraph-only < unverified + assessment-backed
        expect(staffY, lessThan(securityY));
        expect(securityY, lessThan(rustY));

        // Explicit "Timed Assessment" filter chip still filters strictly to timed-assessment roles.
        await tester.tap(find.widgetWithText(ChoiceChip, 'Timed Assessment'));
        await tester.pumpAndSettle();

        expect(find.text('Staff Distributed Systems Engineer'), findsOneWidget);
        expect(find.text('Senior Full Stack Security Engineer'), findsNothing);
        expect(find.text('Rust Systems Core Engineer'), findsOneWidget);
      },
    );

    testWidgets(
      "'Recommended' tab renders all jobs when feed contains only SkillGraph-only roles",
      (WidgetTester tester) async {
        final skillGraphOnlyJobs = [
          const JobBriefModel(
            jobId: 'sg-1',
            title: 'SkillGraph Backend Engineer',
            company: 'Alpha Corp',
            isVerified: true,
            isBookmarked: false,
            location: 'Remote',
            jobType: 'Full-time',
            level: 'Senior',
            postedAgo: '1d ago',
            summary: 'Profile review role.',
            skillChips: ['Go'],
            evidenceTrailActive: false,
            evidenceTrailText: 'Skill evidence profile review',
          ),
          const JobBriefModel(
            jobId: 'sg-2',
            title: 'SkillGraph Mobile Engineer',
            company: 'Beta Corp',
            isVerified: false,
            isBookmarked: false,
            location: 'Hybrid',
            jobType: 'Full-time',
            level: 'Mid-level',
            postedAgo: '2d ago',
            summary: 'SkillGraph-only role.',
            skillChips: ['Flutter'],
            evidenceTrailActive: false,
            evidenceTrailText: 'Skill evidence profile review',
          ),
        ];
        final container = _createTestContainer(
          customRepo: _CustomJobsRepo(skillGraphOnlyJobs),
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

        await tester.pumpAndSettle();
        await tester.tap(find.text('Recommended').first);
        await tester.pumpAndSettle();

        expect(find.text('No jobs found'), findsNothing);
        expect(find.text('SkillGraph Backend Engineer'), findsOneWidget);
        expect(find.text('SkillGraph Mobile Engineer'), findsOneWidget);
      },
    );

    testWidgets("'Saved Jobs' tab reflects repository bookmark state", (
      WidgetTester tester,
    ) async {
      final container = _createTestContainer();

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

      await tester.pumpAndSettle();

      // Bookmark job_001 (job_002 starts bookmarked in MockJobsRepository)
      await tester.tap(find.byIcon(Icons.bookmark_border).first);
      await tester.pumpAndSettle();

      await tester.tap(find.text('Saved Jobs').first);
      await tester.pumpAndSettle();

      expect(find.text('Staff Distributed Systems Engineer'), findsOneWidget);
      expect(find.text('Senior Full Stack Security Engineer'), findsOneWidget);
      expect(find.text('Rust Systems Core Engineer'), findsNothing);

      // Unbookmark job_001 directly from Saved Jobs tab
      await tester.tap(find.byIcon(Icons.bookmark).first);
      await tester.pumpAndSettle();

      expect(find.text('Staff Distributed Systems Engineer'), findsNothing);
      expect(find.text('Senior Full Stack Security Engineer'), findsOneWidget);
    });
  });

  group('JobsDiscoveryScreen error handling', () {
    testWidgets('shows error state and recovers on Retry', (
      WidgetTester tester,
    ) async {
      final repo = _FailingThenRecoveringJobsRepo();
      final container = _createTestContainer(customRepo: repo);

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

      await tester.pumpAndSettle();

      expect(find.text('Could not load jobs'), findsOneWidget);
      expect(find.text('Retry'), findsOneWidget);

      repo.shouldFail = false;
      await tester.tap(find.text('Retry'));
      await tester.pumpAndSettle();

      expect(find.text('Staff Distributed Systems Engineer'), findsOneWidget);
    });
  });

  group('Applied job state indicators', () {
    JobDetailModel buildDetail(String jobId, String title) => JobDetailModel(
      jobId: jobId,
      title: title,
      company: 'Nexus Cloud',
      isVerified: true,
      isBookmarked: false,
      location: 'Remote',
      workArrangement: 'Remote',
      jobType: 'Full-time',
      level: 'Senior',
      postedAgo: '1d ago',
      summary: 'Build reliable distributed services.',
      skillChips: const ['Go'],
      evidenceTrailActive: true,
      evidenceTrailText: '45m timed assessment',
      missionAndScope: 'Own backend reliability.',
      responsibilities: const ['Design fault-tolerant APIs.'],
      eligibilityNotes: 'Open to remote engineers.',
      postedAt: DateTime(2026, 12, 1),
      skillRequirements: const [],
    );

    ApplicationModel buildAppForJob(String jobId) => ApplicationModel(
      id: 'app-$jobId',
      referenceCode: 'REF-101',
      jobId: jobId,
      jobTitle: 'Applied Role',
      companyName: 'Nexus Cloud',
      isVerifiedCompany: true,
      location: 'Remote',
      jobType: 'Full-time',
      status: ApplicationStatus.applied,
      appliedAt: DateTime(2026, 12, 5),
      cvFileName: 'resume.pdf',
      cvFileSizeLabel: 'PDF',
      matchScore: 88,
      hasEnoughCohortData: false,
      percentiles: const [],
    );

    testWidgets(
      'JobsDiscoveryScreen shows Applied badge only for jobs in applicationsListProvider',
      (WidgetTester tester) async {
        await tester.binding.setSurfaceSize(const Size(360, 800));
        addTearDown(() async {
          await tester.binding.setSurfaceSize(const Size(800, 600));
        });

        final jobApplied = buildDetail(
          'job-applied-1',
          'Staff Distributed Systems Engineer with Very Long Title To Test Ellipsis',
        );
        final jobUnapplied = buildDetail(
          'job-open-2',
          'Senior Security Architect',
        );

        final container = _createTestContainer(
          customRepo: _CustomJobsRepo([jobApplied, jobUnapplied]),
          customAppsRepo: _CustomApplicationsRepo([
            buildAppForJob('job-applied-1'),
          ]),
        );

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

        await tester.pumpAndSettle();

        expect(find.text('Applied (1)'), findsOneWidget);
        expect(find.text('Applied'), findsOneWidget);
      },
    );

    testWidgets(
      'JobDetailScreen shows Applied state for applied job and active Apply button for unapplied job',
      (WidgetTester tester) async {
        final appliedDetail = buildDetail('job-applied-1', 'Applied Role');
        final openDetail = buildDetail('job-open-2', 'Open Role');
        final jobsRepo = _CustomJobsRepo(
          [appliedDetail, openDetail],
          detailById: {
            'job-applied-1': appliedDetail,
            'job-open-2': openDetail,
          },
        );
        final appsRepo = _CustomApplicationsRepo([
          buildAppForJob('job-applied-1'),
        ]);

        final appliedContainer = _createTestContainer(
          customRepo: jobsRepo,
          customAppsRepo: appsRepo,
        );

        await tester.pumpWidget(
          UncontrolledProviderScope(
            container: appliedContainer,
            child: MaterialApp(
              theme: lightTheme,
              darkTheme: darkTheme,
              themeMode: ThemeMode.dark,
              home: const JobDetailScreen(jobId: 'job-applied-1'),
            ),
          ),
        );
        await tester.pumpAndSettle();

        expect(find.text('Applied'), findsNWidgets(2));
        expect(find.text('View in Applied Jobs'), findsOneWidget);
        expect(find.text('Apply with Saved CV & Profile'), findsNothing);
        final disabledButton = tester.widget<FilledButton>(
          find.widgetWithText(FilledButton, 'Applied'),
        );
        expect(disabledButton.onPressed, isNull);

        await tester.pumpWidget(
          UncontrolledProviderScope(
            container: appliedContainer,
            child: MaterialApp(
              theme: lightTheme,
              darkTheme: darkTheme,
              themeMode: ThemeMode.dark,
              home: const JobDetailScreen(jobId: 'job-open-2'),
            ),
          ),
        );
        await tester.pumpAndSettle();

        expect(find.text('Apply with Saved CV & Profile'), findsOneWidget);
        expect(find.text('Applied'), findsNothing);
        expect(find.text('View in Applied Jobs'), findsNothing);

        appliedContainer.dispose();
      },
    );

    testWidgets(
      'hides 0 counts on Applied and Saved Jobs while loading, then shows real counts once hydrated',
      (WidgetTester tester) async {
        JobBriefModel makeBrief(String id, {required bool bookmarked}) =>
            JobBriefModel(
              jobId: id,
              title: 'Role $id',
              company: 'Co $id',
              isVerified: true,
              isBookmarked: bookmarked,
              location: 'Remote',
              jobType: 'Full-time',
              level: 'Senior',
              postedAgo: '1d ago',
              summary: 'Summary',
              skillChips: const ['Dart'],
              evidenceTrailActive: false,
              evidenceTrailText: 'Review',
            );

        // First case: resolves to genuine 0 applied / 0 saved
        final jobsZero = Completer<List<JobBriefModel>>();
        final appsZero = Completer<List<ApplicationModel>>();
        final cZero = _createTestContainer(
          customRepo: _DelayedJobsRepo(jobsZero),
          customAppsRepo: _DelayedApplicationsRepo(appsZero),
        );
        addTearDown(cZero.dispose);

        await tester.pumpWidget(
          UncontrolledProviderScope(
            container: cZero,
            child: MaterialApp(
              theme: lightTheme,
              darkTheme: darkTheme,
              themeMode: ThemeMode.dark,
              home: const JobsDiscoveryScreen(),
            ),
          ),
        );
        await tester.pump();

        expect(find.text('Applied'), findsOneWidget);
        expect(find.text('Applied (0)'), findsNothing);
        expect(find.text('0'), findsNothing);

        jobsZero.complete([makeBrief('j1', bookmarked: false)]);
        appsZero.complete(const []);
        await tester.pumpAndSettle();

        expect(find.text('Applied (0)'), findsOneWidget);
        expect(find.text('0'), findsOneWidget);

        // Second case: resolves to 3 applied / 4 saved
        final jobsRich = Completer<List<JobBriefModel>>();
        final appsRich = Completer<List<ApplicationModel>>();
        final cRich = _createTestContainer(
          customRepo: _DelayedJobsRepo(jobsRich),
          customAppsRepo: _DelayedApplicationsRepo(appsRich),
        );
        addTearDown(cRich.dispose);

        await tester.pumpWidget(
          UncontrolledProviderScope(
            container: cRich,
            child: MaterialApp(
              theme: lightTheme,
              darkTheme: darkTheme,
              themeMode: ThemeMode.dark,
              home: const JobsDiscoveryScreen(),
            ),
          ),
        );
        await tester.pump();

        expect(find.text('Applied'), findsOneWidget);
        expect(find.text('Applied (0)'), findsNothing);

        jobsRich.complete([
          for (var i = 0; i < 4; i++) makeBrief('saved_$i', bookmarked: true),
        ]);
        appsRich.complete([
          for (var i = 0; i < 3; i++) buildAppForJob('saved_$i'),
        ]);
        await tester.pumpAndSettle();

        expect(find.text('Applied (3)'), findsOneWidget);
        expect(find.text('4'), findsOneWidget);
      },
    );
  });

  group('JobsDiscoveryScreen pagination UI', () {
    JobBriefModel makePagedJob(int number) => JobBriefModel(
      jobId: 'paged-$number',
      title: 'Paged Role $number',
      company: 'Scale Corp $number',
      isVerified: true,
      isBookmarked: false,
      location: 'Remote',
      jobType: 'Full-time',
      level: 'Senior',
      postedAgo: '1d ago',
      summary: 'Role description $number',
      skillChips: const ['Dart'],
      evidenceTrailActive: true,
      evidenceTrailText: '45m timed assessment',
    );

    testWidgets(
      'displays backend total, loads page 2 on tap without overflow at 360x800, and hides button when complete',
      (WidgetTester tester) async {
        await tester.binding.setSurfaceSize(const Size(360, 800));
        addTearDown(() async {
          await tester.binding.setSurfaceSize(const Size(800, 600));
        });

        final repo = _PaginatedCallbackJobsRepo((page, limit) async {
          if (page == 1) {
            return JobsPageResult(
              jobs: [makePagedJob(1), makePagedJob(2)],
              page: 1,
              limit: limit,
              total: 105,
              totalPages: 2,
            );
          }
          return JobsPageResult(
            jobs: [makePagedJob(3), makePagedJob(4)],
            page: 2,
            limit: limit,
            total: 105,
            totalPages: 2,
          );
        });

        final container = _createTestContainer(customRepo: repo);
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

        await tester.pumpAndSettle();

        expect(find.text('105 verified opportunities'), findsOneWidget);
        expect(find.text('Paged Role 1'), findsOneWidget);
        expect(find.text('Paged Role 2'), findsOneWidget);
        expect(
          find.widgetWithText(OutlinedButton, 'Load more jobs'),
          findsOneWidget,
        );

        await tester.ensureVisible(
          find.widgetWithText(OutlinedButton, 'Load more jobs'),
        );
        await tester.pumpAndSettle();
        await tester.tap(find.widgetWithText(OutlinedButton, 'Load more jobs'));
        await tester.pumpAndSettle();

        expect(repo.calls.map((c) => c.$1).toList(), [1, 2]);
        expect(find.text('Paged Role 1'), findsOneWidget);
        expect(find.text('Paged Role 2'), findsOneWidget);
        expect(find.text('Paged Role 3'), findsOneWidget);
        expect(find.text('Paged Role 4'), findsOneWidget);
        expect(
          find.widgetWithText(OutlinedButton, 'Load more jobs'),
          findsNothing,
        );
      },
    );

    testWidgets(
      'preserves page 1 jobs when page 2 fails and recovers on inline Retry tap',
      (WidgetTester tester) async {
        var failPage2 = true;
        final repo = _PaginatedCallbackJobsRepo((page, limit) async {
          if (page == 1) {
            return JobsPageResult(
              jobs: [makePagedJob(1)],
              page: 1,
              limit: limit,
              total: 105,
              totalPages: 2,
            );
          }
          if (failPage2) {
            throw Exception('page 2 failed');
          }
          return JobsPageResult(
            jobs: [makePagedJob(2)],
            page: 2,
            limit: limit,
            total: 105,
            totalPages: 2,
          );
        });

        final container = _createTestContainer(customRepo: repo);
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

        await tester.pumpAndSettle();

        await tester.ensureVisible(
          find.widgetWithText(OutlinedButton, 'Load more jobs'),
        );
        await tester.pumpAndSettle();
        await tester.tap(find.widgetWithText(OutlinedButton, 'Load more jobs'));
        await tester.pumpAndSettle();

        expect(find.text('Paged Role 1'), findsOneWidget);
        expect(find.text('Could not load jobs right now.'), findsOneWidget);
        expect(find.widgetWithText(OutlinedButton, 'Retry'), findsOneWidget);
        expect(
          find.widgetWithText(OutlinedButton, 'Load more jobs'),
          findsNothing,
        );

        failPage2 = false;
        await tester.ensureVisible(
          find.widgetWithText(OutlinedButton, 'Retry'),
        );
        await tester.pumpAndSettle();
        await tester.tap(find.widgetWithText(OutlinedButton, 'Retry'));
        await tester.pumpAndSettle();

        expect(find.text('Paged Role 1'), findsOneWidget);
        expect(find.text('Paged Role 2'), findsOneWidget);
        expect(find.widgetWithText(OutlinedButton, 'Retry'), findsNothing);
        expect(
          find.widgetWithText(OutlinedButton, 'Load more jobs'),
          findsNothing,
        );
      },
    );

    testWidgets('handles BVA totals 0, 1, and 100 without Load more button', (
      WidgetTester tester,
    ) async {
      for (final (total, expectedText) in [
        (0, '0 verified opportunities'),
        (1, '1 verified opportunity'),
        (100, '100 verified opportunities'),
      ]) {
        final repo = _PaginatedCallbackJobsRepo((page, limit) async {
          return JobsPageResult(
            jobs: total == 0 ? const [] : [makePagedJob(1)],
            page: 1,
            limit: limit,
            total: total,
            totalPages: total == 0 ? 0 : 1,
          );
        });
        final container = _createTestContainer(customRepo: repo);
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
        await tester.pumpAndSettle();

        expect(find.text(expectedText), findsOneWidget);
        expect(
          find.widgetWithText(OutlinedButton, 'Load more jobs'),
          findsNothing,
        );
      }
    });

    testWidgets(
      'BVA total 101 across 2 pages loads all 101 items and hides button',
      (WidgetTester tester) async {
        final all101 = List.generate(101, (i) => makePagedJob(i + 1));
        final container = _createTestContainer(
          customRepo: _CustomJobsRepo(all101),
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
        await tester.pumpAndSettle();

        expect(find.text('101 verified opportunities'), findsOneWidget);
        expect(container.read(jobsListProvider).value, hasLength(100));
        expect(
          find.widgetWithText(OutlinedButton, 'Load more jobs'),
          findsOneWidget,
        );

        await tester.ensureVisible(
          find.widgetWithText(OutlinedButton, 'Load more jobs'),
        );
        await tester.pumpAndSettle();
        await tester.tap(find.widgetWithText(OutlinedButton, 'Load more jobs'));
        await tester.pumpAndSettle();

        expect(container.read(jobsListProvider).value, hasLength(101));
        expect(find.text('Paged Role 101'), findsOneWidget);
        expect(
          find.widgetWithText(OutlinedButton, 'Load more jobs'),
          findsNothing,
        );
      },
    );

    testWidgets(
      'BVA total 99 has 1 page without Load more and total 250 paginates across 3 pages',
      (WidgetTester tester) async {
        final repo99 = _CustomJobsRepo(List.generate(99, (i) => makePagedJob(i + 1)));
        final c99 = _createTestContainer(customRepo: repo99);
        addTearDown(c99.dispose);

        await tester.pumpWidget(
          UncontrolledProviderScope(
            container: c99,
            child: MaterialApp(
              theme: lightTheme,
              darkTheme: darkTheme,
              themeMode: ThemeMode.dark,
              home: const JobsDiscoveryScreen(),
            ),
          ),
        );
        await tester.pumpAndSettle();
        expect(find.text('99 verified opportunities'), findsOneWidget);
        expect(c99.read(jobsPaginationProvider).totalPages, 1);
        expect(
          find.widgetWithText(OutlinedButton, 'Load more jobs'),
          findsNothing,
        );

        final repo250 = _CustomJobsRepo(List.generate(250, (i) => makePagedJob(i + 1)));
        final c250 = _createTestContainer(customRepo: repo250);
        addTearDown(c250.dispose);

        await tester.pumpWidget(
          UncontrolledProviderScope(
            container: c250,
            child: MaterialApp(
              theme: lightTheme,
              darkTheme: darkTheme,
              themeMode: ThemeMode.dark,
              home: const JobsDiscoveryScreen(),
            ),
          ),
        );
        await tester.pumpAndSettle();
        expect(find.text('250 verified opportunities'), findsOneWidget);
        expect(c250.read(jobsPaginationProvider).totalPages, 3);
        expect(c250.read(jobsListProvider).value, hasLength(100));

        await c250.read(jobsListProvider.notifier).loadMore();
        await tester.pumpAndSettle();
        expect(c250.read(jobsPaginationProvider).page, 2);
        expect(c250.read(jobsPaginationProvider).hasMore, isTrue);
        expect(c250.read(jobsListProvider).value, hasLength(200));

        await c250.read(jobsListProvider.notifier).loadMore();
        await tester.pumpAndSettle();
        expect(c250.read(jobsPaginationProvider).page, 3);
        expect(c250.read(jobsPaginationProvider).hasMore, isFalse);
        expect(c250.read(jobsListProvider).value, hasLength(250));
        expect(
          find.widgetWithText(OutlinedButton, 'Load more jobs'),
          findsNothing,
        );
      },
    );

    testWidgets(
      'BVA pagination footer hint wraps cleanly without overflow at 320px, 360px, and 390px with textScaleFactor 1.3',
      (WidgetTester tester) async {
        final largeLoaded = List.generate(1000, (i) => makePagedJob(i + 1));
        final repo = _PaginatedCallbackJobsRepo((page, limit) async {
          return JobsPageResult(
            jobs: largeLoaded,
            page: 10,
            limit: limit,
            total: 99999,
            totalPages: 1000,
          );
        });
        final container = _createTestContainer(customRepo: repo);
        addTearDown(container.dispose);

        for (final width in [320.0, 360.0, 390.0]) {
          await tester.binding.setSurfaceSize(Size(width, 800));
          await tester.pumpWidget(
            UncontrolledProviderScope(
              container: container,
              child: MaterialApp(
                theme: lightTheme,
                darkTheme: darkTheme,
                themeMode: ThemeMode.dark,
                builder:
                    (context, child) => MediaQuery(
                      data: MediaQuery.of(context).copyWith(
                        textScaler: const TextScaler.linear(1.3),
                      ),
                      child: child!,
                    ),
                home: JobsDiscoveryScreen(key: ValueKey(width)),
              ),
            ),
          );
          await tester.pumpAndSettle();

          // Hint hidden when no search/filter is active
          expect(
            find.textContaining('Showing loaded 1000 of 99999 roles'),
            findsNothing,
          );

          // Activate search query so hint appears above Load more jobs
          await tester.enterText(find.byType(TextField), 'zzz_no_local_match');
          await tester.pumpAndSettle();

          final hintFinder = find.text(
            'Showing loaded 1000 of 99999 roles — load more to search remaining pages',
          );
          final loadMoreFinder = find.widgetWithText(
            OutlinedButton,
            'Load more jobs',
          );
          expect(hintFinder, findsOneWidget, reason: 'width=$width');
          expect(loadMoreFinder, findsOneWidget, reason: 'width=$width');
          expect(
            tester.getTopLeft(hintFinder).dy,
            lessThan(tester.getTopLeft(loadMoreFinder).dy),
            reason: 'width=$width',
          );
          expect(tester.takeException(), isNull, reason: 'width=$width');
        }
        await tester.binding.setSurfaceSize(const Size(800, 600));
      },
    );
  });
}
