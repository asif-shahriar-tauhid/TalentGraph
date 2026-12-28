import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:talentgraph/core/data/repositories.dart';
import 'package:talentgraph/core/domain/tg_models.dart';
import 'package:talentgraph/features/auth/domain/auth_state.dart';
import 'package:talentgraph/features/auth/domain/user.dart';
import 'package:talentgraph/features/auth/presentation/auth_controller.dart';
import 'package:talentgraph/features/shell/job_brief_model.dart';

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

JobBriefModel _job(String id, [String? title]) => JobBriefModel(
  jobId: id,
  title: title ?? 'Role $id',
  company: 'Company $id',
  isVerified: true,
  isBookmarked: false,
  location: 'Remote',
  jobType: 'Full-time',
  level: 'Senior',
  postedAgo: '1d ago',
  summary: 'Summary $id',
  skillChips: const ['Dart'],
  evidenceTrailActive: false,
  evidenceTrailText: 'Review',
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
          // job-2 overlaps with page 1 to simulate a job published between fetches
          return JobsPageResult(
            jobs: [_job('job-2', 'Updated duplicate'), _job('job-3')],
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

      // Second call while in flight must be a no-op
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

        // At 14s elapsed -> skipped
        now = now.add(const Duration(seconds: 14));
        await container.read(jobsListProvider.notifier).refreshIfStale();
        expect(repo.calls, hasLength(1));

        // At 15s elapsed -> executes silently
        version = 2;
        now = now.add(const Duration(seconds: 1));
        await container.read(jobsListProvider.notifier).refreshIfStale();
        expect(repo.calls, hasLength(2));
        expect(
          container.read(jobsListProvider).value!.map((j) => j.jobId),
          ['job-new', 'job-1'],
        );
        expect(emittedLoadingStates, isNot(contains(true)));

        // At +15s elapsed with transient failure -> keeps existing AsyncData
        shouldFail = true;
        now = now.add(const Duration(seconds: 15));
        await container.read(jobsListProvider.notifier).refreshIfStale();
        expect(repo.calls, hasLength(3));
        expect(container.read(jobsListProvider).hasError, isFalse);
        expect(
          container.read(jobsListProvider).value!.map((j) => j.jobId),
          ['job-new', 'job-1'],
        );
      },
    );

    test('sign-out and account switch reset pagination state and lastFetchedAt', () async {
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
      expect(container.read(jobsPaginationProvider).hasMore, isTrue);

      final auth =
          container.read(authControllerProvider.notifier)
              as _SwitchableAuthController;

      // Sign out resets both list and pagination state
      auth.setAuthState(const AuthSignedOut());
      final signedOutJobs = await container.read(jobsListProvider.future);
      expect(signedOutJobs, isEmpty);
      expect(container.read(jobsPaginationProvider), JobsPaginationState.initial);

      // Switch to user B at the same clock instant -> fetches fresh immediately
      activeTag = 'B';
      auth.setAuthState(const AuthSignedIn(_userB));
      final jobsB = await container.read(jobsListProvider.future);
      expect(jobsB.map((j) => j.jobId), ['job-B-1']);
      expect(container.read(jobsPaginationProvider).total, 1);
      expect(container.read(jobsPaginationProvider).hasMore, isFalse);
      expect(repo.calls, hasLength(2));
    });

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
              jobs: [_job('job-new'), _job('job-1', 'Updated Role 1')],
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
        expect(container.read(jobsPaginationProvider).page, 2);
        expect(container.read(jobsPaginationProvider).hasMore, isTrue);

        version = 2;
        now = now.add(const Duration(seconds: 15));
        await container.read(jobsListProvider.notifier).refreshIfStale();

        final afterRefresh = container.read(jobsListProvider).value!;
        expect(
          afterRefresh.map((j) => j.jobId),
          ['job-new', 'job-1', 'job-2', 'job-3', 'job-4'],
        );
        expect(afterRefresh[1].title, 'Updated Role 1');

        final pAfterRefresh = container.read(jobsPaginationProvider);
        expect(pAfterRefresh.page, 2);
        expect(pAfterRefresh.total, 6);
        expect(pAfterRefresh.totalPages, 3);
        expect(pAfterRefresh.hasMore, isTrue);
        expect(pAfterRefresh.isLoadingMore, isFalse);

        await container.read(jobsListProvider.notifier).loadMore();
        expect(repo.calls.last, (3, 100));
        expect(
          container.read(jobsListProvider).value!.map((j) => j.jobId),
          ['job-new', 'job-1', 'job-2', 'job-3', 'job-4', 'job-5'],
        );
        final p3 = container.read(jobsPaginationProvider);
        expect(p3.page, 3);
        expect(p3.hasMore, isFalse);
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
      final pagination = container.read(jobsPaginationProvider);
      expect(pagination.page, 2);
      expect(pagination.isLoadingMore, isFalse);
    });

    test(
      'in-flight refreshIfStale superseded by loadMore or refresh cannot overwrite state or lock out future silent refreshes',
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

        // Start a slow silent refresh for page 1.
        now = now.add(const Duration(seconds: 20));
        final staleRefreshFuture =
            container.read(jobsListProvider.notifier).refreshIfStale();
        expect(page1Calls, 2);

        // User loads page 2 before the silent refresh returns.
        await container.read(jobsListProvider.notifier).loadMore();
        expect(
          container.read(jobsListProvider).value!.map((j) => j.jobId),
          ['job-1', 'job-2'],
        );
        expect(container.read(jobsPaginationProvider).page, 2);
        expect(container.read(jobsPaginationProvider).hasMore, isFalse);

        // The stale silent refresh now completes and must be ignored.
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
        expect(container.read(jobsPaginationProvider).page, 2);
        expect(container.read(jobsPaginationProvider).hasMore, isFalse);

        // Future silent refresh must not be locked out by _isRefreshingSilently.
        now = now.add(const Duration(seconds: 20));
        await container.read(jobsListProvider.notifier).refreshIfStale();
        expect(page1Calls, 3);
        expect(
          container.read(jobsListProvider).value!.map((j) => j.jobId),
          ['job-fresh', 'job-1', 'job-2'],
        );
      },
    );
  });
}
