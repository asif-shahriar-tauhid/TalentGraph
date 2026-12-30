import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:talentgraph/core/data/repositories.dart';
import 'package:talentgraph/core/domain/tg_models.dart';
import 'package:talentgraph/features/auth/domain/auth_state.dart';
import 'package:talentgraph/features/auth/domain/user.dart';
import 'package:talentgraph/features/auth/presentation/auth_controller.dart';
import 'package:talentgraph/features/shell/job_brief_model.dart';
import 'package:talentgraph/features/shell/jobs_discovery_screen.dart';

class _SwitchableAuthController extends AuthController {
  _SwitchableAuthController(this._initial);

  final AuthState _initial;

  @override
  AuthState build() => _initial;

  void setAuthState(AuthState next) {
    state = next;
  }
}

class _FakePaginatedJobsRepo implements JobsRepository {
  _FakePaginatedJobsRepo(this._handler);

  final Future<JobsPageResult> Function(int page, int limit) _handler;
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
    return _handler(page, limit);
  }

  @override
  Future<JobDetailModel?> getJobDetail(String jobId) async => null;

  @override
  Future<void> toggleBookmark(String jobId) async {}
}

JobBriefModel _job(
  String id, {
  String? title,
  bool isVerified = true,
  bool evidenceTrailActive = false,
  String workArrangement = 'Remote',
  String level = 'Senior',
  String jobType = 'Full-time',
  DateTime? createdAt,
}) => JobBriefModel(
  jobId: id,
  title: title ?? 'Role $id',
  company: 'Company $id',
  isVerified: isVerified,
  isBookmarked: false,
  location: 'Remote',
  workArrangement: workArrangement,
  jobType: jobType,
  level: level,
  postedAgo: '1d ago',
  summary: 'Summary $id',
  skillChips: const ['Dart'],
  evidenceTrailActive: evidenceTrailActive,
  evidenceTrailText: evidenceTrailActive ? 'Timed' : 'SkillGraph',
  createdAt: createdAt,
);

const _userA = TalentGraphUser(
  id: 'user-a',
  name: 'Alice',
  email: 'alice@example.com',
  role: 'CANDIDATE',
  status: 'ACTIVE',
);

const _userB = TalentGraphUser(
  id: 'user-b',
  name: 'Bob',
  email: 'bob@example.com',
  role: 'CANDIDATE',
  status: 'ACTIVE',
);

void main() {
  group('JobsListNotifier pagination & silent refresh', () {
    test(
      'initial load populates jobsPaginationProvider and loadMore appends deduplicated page 2',
      () async {
        final repo = _FakePaginatedJobsRepo((page, limit) async {
          if (page == 1) {
            return JobsPageResult(
              jobs: [_job('job-1'), _job('job-2')],
              page: 1,
              limit: limit,
              total: 3,
              totalPages: 2,
            );
          }
          return JobsPageResult(
            jobs: [_job('job-2', title: 'Updated duplicate'), _job('job-3')],
            page: 2,
            limit: limit,
            total: 3,
            totalPages: 2,
          );
        });

        final container = ProviderContainer(
          overrides: [
            authControllerProvider.overrideWith(
              () => _SwitchableAuthController(const AuthSignedIn(_userA)),
            ),
            jobsRepositoryProvider.overrideWithValue(repo),
          ],
        );
        addTearDown(container.dispose);

        final initialJobs = await container.read(jobsListProvider.future);
        expect(initialJobs.map((j) => j.jobId), ['job-1', 'job-2']);

        final p1 = container.read(jobsPaginationProvider);
        expect(p1.page, 1);
        expect(p1.total, 3);
        expect(p1.totalPages, 2);
        expect(p1.hasMore, isTrue);
        expect(p1.isLoadingMore, isFalse);
        expect(p1.loadMoreError, isNull);

        await container.read(jobsListProvider.notifier).loadMore();

        final mergedJobs = container.read(jobsListProvider).value!;
        expect(mergedJobs.map((j) => j.jobId), ['job-1', 'job-2', 'job-3']);
        expect(mergedJobs[1].title, 'Role job-2');

        final p2 = container.read(jobsPaginationProvider);
        expect(p2.page, 2);
        expect(p2.total, 3);
        expect(p2.totalPages, 2);
        expect(p2.hasMore, isFalse);
        expect(p2.isLoadingMore, isFalse);
        expect(p2.loadMoreError, isNull);
        expect(repo.calls, [(1, 100), (2, 100)]);
      },
    );

    test('loadMore is a no-op when hasMore is false', () async {
      final repo = _FakePaginatedJobsRepo((page, limit) async {
        return JobsPageResult(
          jobs: [_job('job-1')],
          page: 1,
          limit: limit,
          total: 1,
          totalPages: 1,
        );
      });

      final container = ProviderContainer(
        overrides: [
          authControllerProvider.overrideWith(
            () => _SwitchableAuthController(const AuthSignedIn(_userA)),
          ),
          jobsRepositoryProvider.overrideWithValue(repo),
        ],
      );
      addTearDown(container.dispose);

      await container.read(jobsListProvider.future);
      expect(repo.calls, hasLength(1));
      expect(container.read(jobsPaginationProvider).hasMore, isFalse);

      await container.read(jobsListProvider.notifier).loadMore();
      expect(repo.calls, hasLength(1));
    });

    test('loadMore ignores concurrent calls while isLoadingMore is true', () async {
      final page2Completer = Completer<JobsPageResult>();
      final repo = _FakePaginatedJobsRepo((page, limit) {
        if (page == 1) {
          return Future.value(
            JobsPageResult(
              jobs: [_job('job-1')],
              page: 1,
              limit: limit,
              total: 2,
              totalPages: 2,
            ),
          );
        }
        return page2Completer.future;
      });

      final container = ProviderContainer(
        overrides: [
          authControllerProvider.overrideWith(
            () => _SwitchableAuthController(const AuthSignedIn(_userA)),
          ),
          jobsRepositoryProvider.overrideWithValue(repo),
        ],
      );
      addTearDown(container.dispose);

      await container.read(jobsListProvider.future);
      final firstLoad = container.read(jobsListProvider.notifier).loadMore();
      expect(container.read(jobsPaginationProvider).isLoadingMore, isTrue);

      await container.read(jobsListProvider.notifier).loadMore();
      expect(repo.calls, [(1, 100), (2, 100)]);

      page2Completer.complete(
        JobsPageResult(
          jobs: [_job('job-2')],
          page: 2,
          limit: 100,
          total: 2,
          totalPages: 2,
        ),
      );
      await firstLoad;

      expect(container.read(jobsPaginationProvider).isLoadingMore, isFalse);
      expect(
        container.read(jobsListProvider).value!.map((j) => j.jobId),
        ['job-1', 'job-2'],
      );
    });

    test('loadMore error preserves existing jobs and records loadMoreError', () async {
      final repo = _FakePaginatedJobsRepo((page, limit) async {
        if (page == 1) {
          return JobsPageResult(
            jobs: [_job('job-1')],
            page: 1,
            limit: limit,
            total: 2,
            totalPages: 2,
          );
        }
        throw Exception('page 2 boom');
      });

      final container = ProviderContainer(
        overrides: [
          authControllerProvider.overrideWith(
            () => _SwitchableAuthController(const AuthSignedIn(_userA)),
          ),
          jobsRepositoryProvider.overrideWithValue(repo),
        ],
      );
      addTearDown(container.dispose);

      await container.read(jobsListProvider.future);
      await container.read(jobsListProvider.notifier).loadMore();

      expect(
        container.read(jobsListProvider).value!.map((j) => j.jobId),
        ['job-1'],
      );
      final pagination = container.read(jobsPaginationProvider);
      expect(pagination.isLoadingMore, isFalse);
      expect(pagination.hasMore, isTrue);
      expect(pagination.loadMoreError, isA<Exception>());
    });

    test(
      'refreshIfStale respects 15s throttle boundary, surfaces new job without loading flash, and keeps data on failure',
      () async {
        var now = DateTime(2026, 12, 29, 10, 0, 0);
        var version = 1;
        var shouldFail = false;

        final repo = _FakePaginatedJobsRepo((page, limit) async {
          if (shouldFail) {
            throw Exception('transient failure');
          }
          if (version == 1) {
            return JobsPageResult(
              jobs: [_job('job-1')],
              page: 1,
              limit: limit,
              total: 1,
              totalPages: 1,
            );
          }
          return JobsPageResult(
            jobs: [_job('job-new'), _job('job-1')],
            page: 1,
            limit: limit,
            total: 2,
            totalPages: 1,
          );
        });

        final container = ProviderContainer(
          overrides: [
            authControllerProvider.overrideWith(
              () => _SwitchableAuthController(const AuthSignedIn(_userA)),
            ),
            jobsRepositoryProvider.overrideWithValue(repo),
            jobsClockProvider.overrideWithValue(() => now),
          ],
        );
        addTearDown(container.dispose);

        await container.read(jobsListProvider.future);
        expect(repo.calls, hasLength(1));

        final emittedLoadingStates = <bool>[];
        final sub = container.listen<AsyncValue<List<JobBriefModel>>>(
          jobsListProvider,
          (_, next) => emittedLoadingStates.add(next.isLoading),
        );
        addTearDown(sub.close);

        now = now.add(const Duration(milliseconds: 14999));
        await container.read(jobsListProvider.notifier).refreshIfStale();
        expect(repo.calls, hasLength(1));

        version = 2;
        now = now.add(const Duration(milliseconds: 1));
        await container.read(jobsListProvider.notifier).refreshIfStale();
        expect(repo.calls, hasLength(2));
        expect(
          container.read(jobsListProvider).value!.map((j) => j.jobId),
          ['job-new', 'job-1'],
        );
        expect(emittedLoadingStates, isNot(contains(true)));

        shouldFail = true;
        now = now.add(const Duration(milliseconds: 15001));
        await container.read(jobsListProvider.notifier).refreshIfStale();
        expect(repo.calls, hasLength(3));
        expect(container.read(jobsListProvider).hasError, isFalse);
        expect(
          container.read(jobsListProvider).value!.map((j) => j.jobId),
          ['job-new', 'job-1'],
        );
      },
    );

    test('sign-out and account switch reset pagination state, lastFetchedAt, and _lastPage1Ids', () async {
      final now = DateTime(2026, 12, 29, 10, 0, 0);
      var activeTag = 'A';

      final repo = _FakePaginatedJobsRepo((page, limit) async {
        return JobsPageResult(
          jobs: [_job('job-$activeTag-1')],
          page: 1,
          limit: limit,
          total: activeTag == 'A' ? 250 : 1,
          totalPages: activeTag == 'A' ? 3 : 1,
        );
      });

      final container = ProviderContainer(
        overrides: [
          authControllerProvider.overrideWith(
            () => _SwitchableAuthController(const AuthSignedIn(_userA)),
          ),
          jobsRepositoryProvider.overrideWithValue(repo),
          jobsClockProvider.overrideWithValue(() => now),
        ],
      );
      addTearDown(container.dispose);

      await container.read(jobsListProvider.future);
      expect(container.read(jobsPaginationProvider).total, 250);
      expect(
        container.read(jobsListProvider.notifier).debugLastPage1Ids,
        {'job-A-1'},
      );

      final auth =
          container.read(authControllerProvider.notifier)
              as _SwitchableAuthController;

      auth.setAuthState(const AuthSignedOut());
      final signedOutJobs = await container.read(jobsListProvider.future);
      expect(signedOutJobs, isEmpty);
      expect(container.read(jobsPaginationProvider), JobsPaginationState.initial);
      expect(container.read(jobsListProvider.notifier).debugLastPage1Ids, isEmpty);

      activeTag = 'B';
      auth.setAuthState(const AuthSignedIn(_userB));
      final jobsB = await container.read(jobsListProvider.future);
      expect(jobsB.map((j) => j.jobId), ['job-B-1']);
      expect(
        container.read(jobsListProvider.notifier).debugLastPage1Ids,
        {'job-B-1'},
      );
      expect(container.read(jobsPaginationProvider).total, 1);
      expect(container.read(jobsPaginationProvider).hasMore, isFalse);
      expect(repo.calls, hasLength(2));
    });

    test(
      'WS-09: archiving page-1 job prunes missing _lastPage1Ids while preserving page-2 job',
      () async {
        var now = DateTime(2026, 12, 29, 10, 0, 0);
        final all101 = List.generate(101, (i) => _job('j-${i + 1}'));
        var archived = false;

        final repo = _FakePaginatedJobsRepo((page, limit) async {
          final dataset =
              archived
                  ? all101.where((j) => j.jobId != 'j-1').toList()
                  : all101;
          final total = dataset.length;
          final totalPages = (total / limit).ceil();
          final start = (page - 1) * limit;
          final end = (start + limit) > total ? total : (start + limit);
          return JobsPageResult(
            jobs: dataset.sublist(start, end),
            page: page,
            limit: limit,
            total: total,
            totalPages: totalPages,
          );
        });

        final container = ProviderContainer(
          overrides: [
            authControllerProvider.overrideWith(
              () => _SwitchableAuthController(const AuthSignedIn(_userA)),
            ),
            jobsRepositoryProvider.overrideWithValue(repo),
            jobsClockProvider.overrideWithValue(() => now),
          ],
        );
        addTearDown(container.dispose);

        await container.read(jobsListProvider.future);
        expect(
          container.read(jobsListProvider.notifier).debugLastPage1Ids,
          hasLength(100),
        );

        await container.read(jobsListProvider.notifier).loadMore();
        expect(container.read(jobsListProvider).value, hasLength(101));
        // loadMore must NOT overwrite _lastPage1Ids
        expect(
          container.read(jobsListProvider.notifier).debugLastPage1Ids.contains('j-101'),
          isFalse,
        );

        // Archive j-1 -> freshTotal=100 < previousTotal=101
        archived = true;
        now = now.add(const Duration(seconds: 20));
        await container.read(jobsListProvider.notifier).refreshIfStale();

        final afterArchive = container.read(jobsListProvider).value!;
        expect(afterArchive, hasLength(100));
        expect(afterArchive.any((j) => j.jobId == 'j-1'), isFalse);
        expect(afterArchive.any((j) => j.jobId == 'j-101'), isTrue);
        expect(
          container.read(jobsListProvider.notifier).debugLastPage1Ids.contains('j-1'),
          isFalse,
        );
        expect(
          container.read(jobsListProvider.notifier).debugLastPage1Ids.contains('j-101'),
          isTrue,
        );
        final p = container.read(jobsPaginationProvider);
        expect(p.total, 100);
        expect(p.totalPages, 1);
        expect(p.page, 1);
        expect(p.hasMore, isFalse);
      },
    );

    test(
      'WS-09: inserting new job at top of page 1 prepends it without dropping shifted old #100',
      () async {
        var now = DateTime(2026, 12, 29, 10, 0, 0);
        final base101 = List.generate(101, (i) => _job('j-${i + 1}'));
        var inserted = false;

        final repo = _FakePaginatedJobsRepo((page, limit) async {
          final dataset =
              inserted ? [_job('j-new', title: 'Brand New Top Role'), ...base101] : base101;
          final total = dataset.length;
          final totalPages = (total / limit).ceil();
          final start = (page - 1) * limit;
          final end = (start + limit) > total ? total : (start + limit);
          return JobsPageResult(
            jobs: dataset.sublist(start, end),
            page: page,
            limit: limit,
            total: total,
            totalPages: totalPages,
          );
        });

        final container = ProviderContainer(
          overrides: [
            authControllerProvider.overrideWith(
              () => _SwitchableAuthController(const AuthSignedIn(_userA)),
            ),
            jobsRepositoryProvider.overrideWithValue(repo),
            jobsClockProvider.overrideWithValue(() => now),
          ],
        );
        addTearDown(container.dispose);

        await container.read(jobsListProvider.future);
        await container.read(jobsListProvider.notifier).loadMore();
        expect(container.read(jobsListProvider).value, hasLength(101));

        // Insert new job -> freshTotal=102 > previousTotal=101; j-100 shifts to page 2
        inserted = true;
        now = now.add(const Duration(seconds: 20));
        await container.read(jobsListProvider.notifier).refreshIfStale();

        final afterInsert = container.read(jobsListProvider).value!;
        expect(afterInsert, hasLength(102));
        expect(afterInsert.first.jobId, 'j-new');
        expect(afterInsert.any((j) => j.jobId == 'j-100'), isTrue);
        expect(afterInsert.any((j) => j.jobId == 'j-101'), isTrue);
        expect(
          afterInsert.map((j) => j.jobId).toSet(),
          hasLength(102),
        );
      },
    );

    test(
      'WS-09: net-zero simultaneous +1 added / -1 removed locks in documented conservative non-dropping invariant',
      () async {
        var now = DateTime(2026, 12, 29, 10, 0, 0);
        final base101 = List.generate(101, (i) => _job('j-${i + 1}'));
        var swapped = false;

        final repo = _FakePaginatedJobsRepo((page, limit) async {
          final dataset =
              swapped
                  ? [
                    _job('j-new', title: 'Added Simultaneously'),
                    ...base101.where((j) => j.jobId != 'j-1'),
                  ]
                  : base101;
          final total = dataset.length; // Always 101 (net-zero)
          final totalPages = (total / limit).ceil();
          final start = (page - 1) * limit;
          final end = (start + limit) > total ? total : (start + limit);
          return JobsPageResult(
            jobs: dataset.sublist(start, end),
            page: page,
            limit: limit,
            total: total,
            totalPages: totalPages,
          );
        });

        final container = ProviderContainer(
          overrides: [
            authControllerProvider.overrideWith(
              () => _SwitchableAuthController(const AuthSignedIn(_userA)),
            ),
            jobsRepositoryProvider.overrideWithValue(repo),
            jobsClockProvider.overrideWithValue(() => now),
          ],
        );
        addTearDown(container.dispose);

        await container.read(jobsListProvider.future);
        await container.read(jobsListProvider.notifier).loadMore();
        expect(container.read(jobsListProvider).value, hasLength(101));

        swapped = true;
        now = now.add(const Duration(seconds: 20));
        await container.read(jobsListProvider.notifier).refreshIfStale();

        // Conservative non-dropping invariant: j-new is prepended and j-1 is NOT
        // pruned during ambiguous net-zero silent refresh (could be shifted).
        final afterSilent = container.read(jobsListProvider).value!;
        expect(afterSilent.first.jobId, 'j-new');
        expect(afterSilent.any((j) => j.jobId == 'j-1'), isTrue);
        expect(afterSilent.any((j) => j.jobId == 'j-101'), isTrue);
        expect(afterSilent, hasLength(102));

        // Explicit pull-to-refresh reconciles to exact fresh page 1
        await container.read(jobsListProvider.notifier).refresh();
        final afterExplicit = container.read(jobsListProvider).value!;
        expect(afterExplicit, hasLength(100));
        expect(afterExplicit.first.jobId, 'j-new');
        expect(afterExplicit.any((j) => j.jobId == 'j-1'), isFalse);
      },
    );

    test(
      'refreshIfStale merges fresh page 1 onto loaded pages 2..N without truncating or resetting pagination',
      () async {
        var now = DateTime(2026, 12, 29, 10, 0, 0);
        var version = 1;

        final repo = _FakePaginatedJobsRepo((page, limit) async {
          if (page == 1) {
            if (version == 1) {
              return JobsPageResult(
                jobs: [_job('job-1'), _job('job-2')],
                page: 1,
                limit: limit,
                total: 5,
                totalPages: 3,
              );
            }
            return JobsPageResult(
              jobs: [_job('job-new'), _job('job-1', title: 'Updated Role 1')],
              page: 1,
              limit: limit,
              total: 6,
              totalPages: 3,
            );
          }
          if (page == 2) {
            return JobsPageResult(
              jobs: [_job('job-3'), _job('job-4')],
              page: 2,
              limit: limit,
              total: 5,
              totalPages: 3,
            );
          }
          return JobsPageResult(
            jobs: [_job('job-5')],
            page: 3,
            limit: limit,
            total: 6,
            totalPages: 3,
          );
        });

        final container = ProviderContainer(
          overrides: [
            authControllerProvider.overrideWith(
              () => _SwitchableAuthController(const AuthSignedIn(_userA)),
            ),
            jobsRepositoryProvider.overrideWithValue(repo),
            jobsClockProvider.overrideWithValue(() => now),
          ],
        );
        addTearDown(container.dispose);

        await container.read(jobsListProvider.future);
        await container.read(jobsListProvider.notifier).loadMore();
        expect(
          container.read(jobsListProvider).value!.map((j) => j.jobId),
          ['job-1', 'job-2', 'job-3', 'job-4'],
        );

        version = 2;
        now = now.add(const Duration(seconds: 15));
        await container.read(jobsListProvider.notifier).refreshIfStale();

        final afterRefresh = container.read(jobsListProvider).value!;
        expect(
          afterRefresh.map((j) => j.jobId),
          ['job-new', 'job-1', 'job-2', 'job-3', 'job-4'],
        );
        expect(afterRefresh[1].title, 'Updated Role 1');

        await container.read(jobsListProvider.notifier).loadMore();
        expect(repo.calls.last, (3, 100));
        expect(
          container.read(jobsListProvider).value!.map((j) => j.jobId),
          ['job-new', 'job-1', 'job-2', 'job-3', 'job-4', 'job-5'],
        );
      },
    );

    test('refreshIfStale returns early while loadMore is in flight', () async {
      var now = DateTime(2026, 12, 29, 10, 0, 0);
      final page2Completer = Completer<JobsPageResult>();
      final repo = _FakePaginatedJobsRepo((page, limit) {
        if (page == 1) {
          return Future.value(
            JobsPageResult(
              jobs: [_job('job-1')],
              page: 1,
              limit: limit,
              total: 2,
              totalPages: 2,
            ),
          );
        }
        return page2Completer.future;
      });

      final container = ProviderContainer(
        overrides: [
          authControllerProvider.overrideWith(
            () => _SwitchableAuthController(const AuthSignedIn(_userA)),
          ),
          jobsRepositoryProvider.overrideWithValue(repo),
          jobsClockProvider.overrideWithValue(() => now),
        ],
      );
      addTearDown(container.dispose);

      await container.read(jobsListProvider.future);
      final loadMoreFuture = container.read(jobsListProvider.notifier).loadMore();

      now = now.add(const Duration(seconds: 20));
      await container.read(jobsListProvider.notifier).refreshIfStale();
      expect(repo.calls, [(1, 100), (2, 100)]);

      page2Completer.complete(
        JobsPageResult(
          jobs: [_job('job-2')],
          page: 2,
          limit: 100,
          total: 2,
          totalPages: 2,
        ),
      );
      await loadMoreFuture;

      expect(
        container.read(jobsListProvider).value!.map((j) => j.jobId),
        ['job-1', 'job-2'],
      );
      expect(container.read(jobsPaginationProvider).page, 2);
      expect(container.read(jobsPaginationProvider).isLoadingMore, isFalse);
    });

    test(
      'in-flight refreshIfStale superseded by loadMore cannot overwrite state or corrupt _lastPage1Ids',
      () async {
        var now = DateTime(2026, 12, 29, 10, 0, 0);
        final staleRefreshCompleter = Completer<JobsPageResult>();
        var page1Calls = 0;
        final repo = _FakePaginatedJobsRepo((page, limit) {
          if (page == 1) {
            page1Calls++;
            if (page1Calls == 1) {
              return Future.value(
                JobsPageResult(
                  jobs: [_job('job-1')],
                  page: 1,
                  limit: limit,
                  total: 2,
                  totalPages: 2,
                ),
              );
            }
            if (page1Calls == 2) {
              return staleRefreshCompleter.future;
            }
            return Future.value(
              JobsPageResult(
                jobs: [_job('job-fresh'), _job('job-1')],
                page: 1,
                limit: limit,
                total: 3,
                totalPages: 2,
              ),
            );
          }
          return Future.value(
            JobsPageResult(
              jobs: [_job('job-2')],
              page: 2,
              limit: limit,
              total: 2,
              totalPages: 2,
            ),
          );
        });

        final container = ProviderContainer(
          overrides: [
            authControllerProvider.overrideWith(
              () => _SwitchableAuthController(const AuthSignedIn(_userA)),
            ),
            jobsRepositoryProvider.overrideWithValue(repo),
            jobsClockProvider.overrideWithValue(() => now),
          ],
        );
        addTearDown(container.dispose);

        await container.read(jobsListProvider.future);

        now = now.add(const Duration(seconds: 20));
        final staleRefreshFuture =
            container.read(jobsListProvider.notifier).refreshIfStale();
        expect(page1Calls, 2);

        await container.read(jobsListProvider.notifier).loadMore();
        expect(
          container.read(jobsListProvider).value!.map((j) => j.jobId),
          ['job-1', 'job-2'],
        );

        staleRefreshCompleter.complete(
          JobsPageResult(
            jobs: [_job('job-stale')],
            page: 1,
            limit: 100,
            total: 1,
            totalPages: 1,
          ),
        );
        await staleRefreshFuture;

        expect(
          container.read(jobsListProvider).value!.map((j) => j.jobId),
          ['job-1', 'job-2'],
        );
        expect(
          container.read(jobsListProvider.notifier).debugLastPage1Ids,
          {'job-1'},
        );

        now = now.add(const Duration(seconds: 20));
        await container.read(jobsListProvider.notifier).refreshIfStale();
        expect(page1Calls, 3);
        expect(
          container.read(jobsListProvider).value!.map((j) => j.jobId),
          ['job-fresh', 'job-1', 'job-2'],
        );
        expect(
          container.read(jobsListProvider.notifier).debugLastPage1Ids,
          {'job-fresh', 'job-1'},
        );
      },
    );

    test(
      'Stress: 1,000 jobs across 10 pages coalesces concurrent loadMore calls, preserves all SkillGraph-only jobs, and sorts+filters < 500ms',
      () async {
        final baseTime = DateTime(2026, 12, 1);
        final all1000 = List.generate(
          1000,
          (i) => _job(
            'stress-$i',
            title: i.isEven ? 'Platform Engineer $i' : 'Backend Specialist $i',
            isVerified: i % 3 == 0,
            evidenceTrailActive: i % 5 == 0,
            workArrangement:
                i % 3 == 0
                    ? 'Remote'
                    : i % 3 == 1
                        ? 'Hybrid'
                        : 'On-site',
            level:
                i % 4 == 0
                    ? 'Senior'
                    : i % 4 == 1
                        ? 'Mid-level'
                        : i % 4 == 2
                            ? 'Entry'
                            : 'Staff & Principal',
            jobType: i.isEven ? 'Full-time' : 'Contract',
            createdAt: baseTime.add(Duration(minutes: i)),
          ),
        );
        final expectedSkillGraphCount =
            all1000.where((j) => !j.evidenceTrailActive).length;

        final repo = _FakePaginatedJobsRepo((page, limit) async {
          await Future<void>.delayed(Duration.zero);
          final start = (page - 1) * limit;
          final end = (start + limit) > all1000.length ? all1000.length : (start + limit);
          return JobsPageResult(
            jobs: all1000.sublist(start, end),
            page: page,
            limit: limit,
            total: all1000.length,
            totalPages: 10,
          );
        });

        final container = ProviderContainer(
          overrides: [
            authControllerProvider.overrideWith(
              () => _SwitchableAuthController(const AuthSignedIn(_userA)),
            ),
            jobsRepositoryProvider.overrideWithValue(repo),
          ],
        );
        addTearDown(container.dispose);

        await container.read(jobsListProvider.future);
        for (var p = 2; p <= 10; p++) {
          await Future.wait([
            container.read(jobsListProvider.notifier).loadMore(),
            container.read(jobsListProvider.notifier).loadMore(),
            container.read(jobsListProvider.notifier).loadMore(),
          ]);
        }

        // Strictly 1 request per page (10 total)
        expect(repo.calls.map((c) => c.$1).toList(), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);

        final loaded = container.read(jobsListProvider).value!;
        expect(loaded, hasLength(1000));
        expect(loaded.map((j) => j.jobId).toSet(), hasLength(1000));
        expect(
          loaded.where((j) => !j.evidenceTrailActive),
          hasLength(expectedSkillGraphCount),
        );

        final sw = Stopwatch()..start();
        final sorted = sortRecommendedJobs(loaded);
        final filtered =
            sorted
                .where(
                  (j) =>
                      j.title.toLowerCase().contains('engineer') &&
                      j.workArrangement == 'Remote' &&
                      j.level == 'Senior' &&
                      j.jobType == 'Full-time',
                )
                .toList();
        sw.stop();

        expect(sorted, hasLength(1000));
        expect(
          sorted.where((j) => !j.evidenceTrailActive),
          hasLength(expectedSkillGraphCount),
        );
        expect(filtered, isNotEmpty);
        expect(sw.elapsedMilliseconds, lessThan(500));
      },
    );
  });
}
