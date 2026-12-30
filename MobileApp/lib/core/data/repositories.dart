import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:talentgraph/core/data/mock_repositories.dart';
import 'package:talentgraph/core/domain/tg_models.dart';
import 'package:talentgraph/core/network/dio_client.dart';
import 'package:talentgraph/features/applications/data/dio_applications_repository.dart';
import 'package:talentgraph/features/assessments/data/dio_assessments_repository.dart';
import 'package:talentgraph/features/assessments/domain/assessment_models.dart';
import 'package:talentgraph/features/auth/domain/auth_state.dart';
import 'package:talentgraph/features/auth/presentation/auth_controller.dart';
import 'package:talentgraph/features/notifications/data/dio_notifications_repository.dart';
import 'package:talentgraph/features/profile/data/dio_candidate_profile_repository.dart';
import 'package:talentgraph/features/profile/domain/candidate_profile_models.dart';
import 'package:talentgraph/features/shell/data/dio_jobs_repository.dart';
import 'package:talentgraph/features/shell/job_brief_model.dart';

class JobsPageResult {
  const JobsPageResult({
    required this.jobs,
    required this.page,
    required this.limit,
    required this.total,
    required this.totalPages,
  });

  final List<JobBriefModel> jobs;
  final int page;
  final int limit;
  final int total;
  final int totalPages;

  bool get hasMore => totalPages > 0 && page < totalPages;
}

abstract class JobsRepository {
  Future<List<JobBriefModel>> listJobs({
    String? searchTerm,
    String? category,
    String? skills,
    String? companyId,
    int page = 1,
    int limit = 100,
  });

  Future<JobsPageResult> listJobsPage({
    String? searchTerm,
    String? category,
    String? skills,
    String? companyId,
    int page = 1,
    int limit = 100,
  });

  Future<JobDetailModel?> getJobDetail(String jobId);
  Future<void> toggleBookmark(String jobId);
}

abstract class ApplicationsRepository {
  Future<List<ApplicationModel>> listApplications();
  Future<ApplicationModel?> getApplication(String id);
  Future<ApplicationModel> applyToJob({
    required String jobId,
    String? cvFilePath,
    String? cvFileName,
  });
  Future<String?> getProfileCvUrl();
}

abstract class AssessmentsRepository {
  Future<List<CandidateAssessmentOverview>> listCandidateAssessments();

  Future<StartedAssessmentSession> startAssessment(String applicationId);

  Future<void> submitAnswer({
    required String attemptId,
    required String questionId,
    required String selectedOptionId,
    required int timeTakenSecs,
  });

  Future<String?> uploadCameraSnapshot({
    required String attemptId,
    required String filePath,
    required int elapsedSecs,
  });

  Future<String?> uploadAudioSnapshot({
    required String attemptId,
    required String filePath,
    required int elapsedSecs,
    required int durationSecs,
  });

  Future<void> reportIntegrityFlag({
    required String attemptId,
    required String type,
    required String description,
    String? audioSnapshotId,
  });

  Future<FinalizedAssessmentSummary> submitAssessment(String attemptId);

  Future<FinalizedAssessmentSummary> exitAssessment(
      String attemptId, {
        String flagType = 'EARLY_TAB_OR_APP_EXIT',
        String reason = 'Candidate exited the assessment early.',
      });

  Future<CandidateAttemptDetailModel> getAttemptResult(String attemptId);
}

abstract class NotificationsRepository {
  Future<List<NotificationItemModel>> listNotifications();
  Future<int> getUnreadCount();
  Future<void> markRead(String id);
  Future<void> markAllRead();
  Future<void> registerDeviceToken({
    required String token,
    required String platform,
  });
  Future<void> unregisterDeviceToken({required String token});
}

abstract class CandidateProfileRepository {
  Future<CandidateProfileModel> getProfile();
  Future<CandidateProfileModel> updateCandidateProfile({
    String? headline,
    List<CandidateEducationItem>? education,
    Map<String, String>? links,
  });
  Future<String> updateUserName(String name);
  Future<String> uploadProfileImage({
    required String filePath,
    String? fileName,
  });
  Future<void> deleteProfileImage();
}

final useMockApiProvider = Provider<bool>(
      (ref) => const bool.fromEnvironment('USE_MOCK_API', defaultValue: false),
  name: 'useMockApiProvider',
);

final jobsRepositoryProvider = Provider<JobsRepository>((ref) {
  ref.keepAlive();
  if (ref.watch(useMockApiProvider)) {
    return MockJobsRepository();
  }
  return DioJobsRepository(ref.watch(dioClientProvider));
});

typedef JobsClock = DateTime Function();

final jobsClockProvider = Provider<JobsClock>((ref) => DateTime.now);

const Object _unsetPaginationError = Object();

class JobsPaginationState {
  const JobsPaginationState({
    this.page = 0,
    this.total = 0,
    this.totalPages = 0,
    this.hasMore = false,
    this.isLoadingMore = false,
    this.loadMoreError,
  });

  static const JobsPaginationState initial = JobsPaginationState();

  final int page;
  final int total;
  final int totalPages;
  final bool hasMore;
  final bool isLoadingMore;
  final Object? loadMoreError;

  JobsPaginationState copyWith({
    int? page,
    int? total,
    int? totalPages,
    bool? hasMore,
    bool? isLoadingMore,
    Object? loadMoreError = _unsetPaginationError,
  }) {
    return JobsPaginationState(
      page: page ?? this.page,
      total: total ?? this.total,
      totalPages: totalPages ?? this.totalPages,
      hasMore: hasMore ?? this.hasMore,
      isLoadingMore: isLoadingMore ?? this.isLoadingMore,
      loadMoreError:
          identical(loadMoreError, _unsetPaginationError)
              ? this.loadMoreError
              : loadMoreError,
    );
  }

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is JobsPaginationState &&
          page == other.page &&
          total == other.total &&
          totalPages == other.totalPages &&
          hasMore == other.hasMore &&
          isLoadingMore == other.isLoadingMore &&
          loadMoreError == other.loadMoreError;

  @override
  int get hashCode =>
      Object.hash(page, total, totalPages, hasMore, isLoadingMore, loadMoreError);
}

class JobsPaginationNotifier extends Notifier<JobsPaginationState> {
  @override
  JobsPaginationState build() {
    // Automatically resets on sign-out or account switch without mutating
    // another provider synchronously during JobsListNotifier.build().
    ref.watch(
      authControllerProvider.select((s) => s is AuthSignedIn ? s.user.id : null),
    );
    return JobsPaginationState.initial;
  }

  void update(JobsPaginationState next) {
    state = next;
  }

  void reset() {
    state = JobsPaginationState.initial;
  }
}

final jobsPaginationProvider =
    NotifierProvider<JobsPaginationNotifier, JobsPaginationState>(
      JobsPaginationNotifier.new,
    );

class JobsListNotifier extends AsyncNotifier<List<JobBriefModel>> {
  static const int defaultPageLimit = 100;

  DateTime? _lastFetchedAt;
  bool _isRefreshingSilently = false;
  bool _isLoadingMore = false;
  int _generation = 0;
  Set<String> _lastPage1Ids = const {};

  @visibleForTesting
  Set<String> get debugLastPage1Ids => Set.unmodifiable(_lastPage1Ids);

  DateTime _now() => ref.read(jobsClockProvider)();

  @override
  Future<List<JobBriefModel>> build() async {
    final gen = ++_generation;
    _lastFetchedAt = null;
    _isRefreshingSilently = false;
    _isLoadingMore = false;
    _lastPage1Ids = const {};

    final userId = ref.watch(
      authControllerProvider.select((s) => s is AuthSignedIn ? s.user.id : null),
    );
    if (userId == null) return const [];

    final pageResult = await ref
        .watch(jobsRepositoryProvider)
        .listJobsPage(page: 1, limit: defaultPageLimit);
    if (!ref.mounted || gen != _generation) return pageResult.jobs;

    _lastFetchedAt = _now();
    _lastPage1Ids = {for (final job in pageResult.jobs) job.jobId};
    ref.read(jobsPaginationProvider.notifier).update(
      JobsPaginationState(
        page: pageResult.page,
        total: pageResult.total,
        totalPages: pageResult.totalPages,
        hasMore: pageResult.hasMore,
      ),
    );
    return pageResult.jobs;
  }

  Future<void> refresh() async {
    if (ref.read(authControllerProvider) is! AuthSignedIn) return;
    final gen = ++_generation;
    _isRefreshingSilently = false;
    _isLoadingMore = false;
    try {
      final pageResult = await ref
          .read(jobsRepositoryProvider)
          .listJobsPage(page: 1, limit: defaultPageLimit);
      if (!ref.mounted || gen != _generation) return;
      _lastFetchedAt = _now();
      _lastPage1Ids = {for (final job in pageResult.jobs) job.jobId};
      ref.read(jobsPaginationProvider.notifier).update(
        JobsPaginationState(
          page: pageResult.page,
          total: pageResult.total,
          totalPages: pageResult.totalPages,
          hasMore: pageResult.hasMore,
        ),
      );
      state = AsyncData(pageResult.jobs);
    } catch (error, stackTrace) {
      if (!ref.mounted || gen != _generation) return;
      state = AsyncError(error, stackTrace);
    }
  }

  Future<void> refreshIfStale({
    Duration minInterval = const Duration(seconds: 15),
  }) async {
    if (ref.read(authControllerProvider) is! AuthSignedIn) return;
    if (_isRefreshingSilently ||
        _isLoadingMore ||
        (state.isLoading && !state.hasValue)) {
      return;
    }

    final lastFetched = _lastFetchedAt;
    if (lastFetched != null && _now().difference(lastFetched) < minInterval) {
      return;
    }

    _isRefreshingSilently = true;
    final gen = ++_generation;
    try {
      final pageResult = await ref
          .read(jobsRepositoryProvider)
          .listJobsPage(page: 1, limit: defaultPageLimit);
      if (!ref.mounted || gen != _generation) return;

      _lastFetchedAt = _now();
      final freshPage1Ids = {for (final job in pageResult.jobs) job.jobId};
      final pagination = ref.read(jobsPaginationProvider);
      if (pagination.page > 1 && state.hasValue) {
        final previousTotal = pagination.total;
        final freshTotal = pageResult.total;
        final pageLimit =
            pageResult.limit > 0 ? pageResult.limit : defaultPageLimit;

        if (freshTotal == 0) {
          _lastPage1Ids = const {};
          ref.read(jobsPaginationProvider.notifier).update(
            const JobsPaginationState(
              page: 0,
              total: 0,
              totalPages: 0,
              hasMore: false,
            ),
          );
          state = const AsyncData(<JobBriefModel>[]);
          return;
        }

        // Page-1 shift reconciliation during multi-page silent refresh:
        // 1. freshTotal > previousTotal: new job(s) likely pushed old tail of
        //    page 1 onto page 2 — do NOT prune missing _lastPage1Ids.
        // 2. freshTotal < previousTotal OR (pageResult.jobs.length < pageLimit
        //    && pageResult.totalPages <= 1): genuine shrinkage or all active
        //    jobs now fit on page 1 — prune missing _lastPage1Ids while
        //    preserving pages 2..N.
        // 3. Ambiguous net-zero (freshTotal == previousTotal with simultaneous
        //    +k added / -k removed across pages): conservative non-dropping
        //    invariant — preserve missing _lastPage1Ids rather than risk
        //    silently dropping a valid shifted job. Explicit pull-to-refresh
        //    reconciles cleanly.
        final shouldPruneMissingPage1 =
            freshTotal < previousTotal ||
            (freshTotal == previousTotal &&
                pageResult.jobs.length < pageLimit &&
                pageResult.totalPages <= 1);
        final prunedIds =
            shouldPruneMissingPage1
                ? _lastPage1Ids.difference(freshPage1Ids)
                : const <String>{};

        final existingJobs = state.value ?? const <JobBriefModel>[];
        final seenIds = <String>{};
        final merged = <JobBriefModel>[
          for (final job in pageResult.jobs)
            if (seenIds.add(job.jobId)) job,
          for (final job in existingJobs)
            if (!prunedIds.contains(job.jobId) && seenIds.add(job.jobId)) job,
        ];
        _lastPage1Ids = freshPage1Ids;

        final effectiveTotalPages = pageResult.totalPages;
        final effectivePage =
            effectiveTotalPages <= 0
                ? 0
                : (pagination.page > effectiveTotalPages
                    ? effectiveTotalPages
                    : pagination.page);
        final effectiveHasMore =
            effectiveTotalPages > 0 && effectivePage < effectiveTotalPages;
        ref.read(jobsPaginationProvider.notifier).update(
          pagination.copyWith(
            page: effectivePage,
            total: freshTotal,
            totalPages: effectiveTotalPages,
            hasMore: effectiveHasMore,
            isLoadingMore: false,
          ),
        );
        state = AsyncData(merged);
      } else {
        _lastPage1Ids = freshPage1Ids;
        ref.read(jobsPaginationProvider.notifier).update(
          JobsPaginationState(
            page: pageResult.page,
            total: pageResult.total,
            totalPages: pageResult.totalPages,
            hasMore: pageResult.hasMore,
          ),
        );
        state = AsyncData(pageResult.jobs);
      }
    } catch (error, stackTrace) {
      if (!ref.mounted || gen != _generation) return;
      if (!state.hasValue) {
        state = AsyncError(error, stackTrace);
      }
    } finally {
      if (gen == _generation) {
        _isRefreshingSilently = false;
      }
    }
  }

  Future<void> loadMore() async {
    if (ref.read(authControllerProvider) is! AuthSignedIn) return;

    final pagination = ref.read(jobsPaginationProvider);
    if (!pagination.hasMore ||
        _isLoadingMore ||
        pagination.isLoadingMore ||
        !state.hasValue) {
      return;
    }

    _isLoadingMore = true;
    final startGen = _isRefreshingSilently ? ++_generation : _generation;
    _isRefreshingSilently = false;
    final nextPage = pagination.page + 1;
    ref.read(jobsPaginationProvider.notifier).update(
      pagination.copyWith(isLoadingMore: true, loadMoreError: null),
    );

    try {
      final pageResult = await ref
          .read(jobsRepositoryProvider)
          .listJobsPage(page: nextPage, limit: defaultPageLimit);
      if (!ref.mounted || startGen != _generation) return;

      final currentJobs = state.value ?? const <JobBriefModel>[];
      final seenIds = {for (final job in currentJobs) job.jobId};
      final merged = <JobBriefModel>[
        ...currentJobs,
        for (final job in pageResult.jobs)
          if (seenIds.add(job.jobId)) job,
      ];

      state = AsyncData(merged);
      ref.read(jobsPaginationProvider.notifier).update(
        JobsPaginationState(
          page: pageResult.page,
          total: pageResult.total,
          totalPages: pageResult.totalPages,
          hasMore: pageResult.hasMore,
          isLoadingMore: false,
          loadMoreError: null,
        ),
      );
    } catch (error) {
      if (!ref.mounted || startGen != _generation) return;
      ref.read(jobsPaginationProvider.notifier).update(
        ref.read(jobsPaginationProvider).copyWith(
          isLoadingMore: false,
          loadMoreError: error,
        ),
      );
    } finally {
      if (startGen == _generation) {
        _isLoadingMore = false;
      }
    }
  }

  Future<void> toggleBookmark(String jobId) async {
    await ref.read(jobsRepositoryProvider).toggleBookmark(jobId);
    if (!ref.mounted) return;

    final current = state.value;
    if (current != null) {
      state = AsyncData([
        for (final job in current)
          if (job.jobId == jobId)
            job.copyWith(isBookmarked: !job.isBookmarked)
          else
            job,
      ]);
    } else {
      ref.invalidateSelf();
    }
  }
}

final jobsListProvider =
    AsyncNotifierProvider<JobsListNotifier, List<JobBriefModel>>(
      JobsListNotifier.new,
    );

final applicationsRepositoryProvider = Provider<ApplicationsRepository>((ref) {
  ref.keepAlive();
  if (ref.watch(useMockApiProvider)) {
    return MockApplicationsRepository();
  }
  return DioApplicationsRepository(ref.watch(dioClientProvider));
});

class ApplicationsListNotifier extends AsyncNotifier<List<ApplicationModel>> {
  DateTime? _lastFetchedAt;
  bool _isRefreshingSilently = false;
  int _generation = 0;

  DateTime _now() => ref.read(jobsClockProvider)();

  @override
  Future<List<ApplicationModel>> build() async {
    final gen = ++_generation;
    _lastFetchedAt = null;
    _isRefreshingSilently = false;

    final userId = ref.watch(
      authControllerProvider.select((s) => s is AuthSignedIn ? s.user.id : null),
    );
    if (userId == null) return const [];

    final apps = await ref
        .watch(applicationsRepositoryProvider)
        .listApplications();
    if (!ref.mounted || gen != _generation) return apps;
    _lastFetchedAt = _now();
    return apps;
  }

  Future<void> refresh() async {
    if (ref.read(authControllerProvider) is! AuthSignedIn) return;
    final gen = ++_generation;
    _isRefreshingSilently = false;
    final next = await AsyncValue.guard(
      () => ref.read(applicationsRepositoryProvider).listApplications(),
    );
    if (!ref.mounted || gen != _generation) return;
    if (next.hasValue) {
      _lastFetchedAt = _now();
    }
    state = next;
  }

  Future<void> refreshIfStale({
    Duration minInterval = const Duration(seconds: 15),
  }) async {
    if (ref.read(authControllerProvider) is! AuthSignedIn) return;
    if (_isRefreshingSilently || (state.isLoading && !state.hasValue)) {
      return;
    }

    final lastFetched = _lastFetchedAt;
    if (lastFetched != null && _now().difference(lastFetched) < minInterval) {
      return;
    }

    _isRefreshingSilently = true;
    final gen = ++_generation;
    try {
      final apps = await ref
          .read(applicationsRepositoryProvider)
          .listApplications();
      if (!ref.mounted || gen != _generation) return;
      _lastFetchedAt = _now();
      state = AsyncData(apps);
    } catch (error, stackTrace) {
      if (!ref.mounted || gen != _generation) return;
      if (!state.hasValue) {
        state = AsyncError(error, stackTrace);
      }
    } finally {
      if (gen == _generation) {
        _isRefreshingSilently = false;
      }
    }
  }
}

final applicationsListProvider =
    AsyncNotifierProvider<ApplicationsListNotifier, List<ApplicationModel>>(
      ApplicationsListNotifier.new,
    );

final appliedJobIdsProvider = Provider<Set<String>>((ref) {
  final appsAsync = ref.watch(applicationsListProvider);
  return appsAsync.maybeWhen(
    data: (apps) => {for (final app in apps) app.jobId},
    orElse: () => const <String>{},
  );
});

final applicationDetailProvider =
    FutureProvider.autoDispose.family<ApplicationModel?, String>((ref, id) {
      return ref.watch(applicationsRepositoryProvider).getApplication(id);
    });

final candidateProfileCvUrlProvider = FutureProvider.autoDispose<String?>((
  ref,
) {
  return ref.watch(applicationsRepositoryProvider).getProfileCvUrl();
});

final assessmentsRepositoryProvider = Provider<AssessmentsRepository>((ref) {
  ref.keepAlive();
  if (ref.watch(useMockApiProvider)) {
    return MockAssessmentsRepository();
  }
  return DioAssessmentsRepository(ref.watch(dioClientProvider));
});

final notificationsRepositoryProvider = Provider<NotificationsRepository>((
    ref,
    ) {
  ref.keepAlive();
  if (ref.watch(useMockApiProvider)) {
    return MockNotificationsRepository();
  }
  return DioNotificationsRepository(ref.watch(dioClientProvider));
});

final candidateProfileRepositoryProvider = Provider<CandidateProfileRepository>(
  (ref) {
    ref.keepAlive();
    if (ref.watch(useMockApiProvider)) {
      return MockCandidateProfileRepository();
    }
    return DioCandidateProfileRepository(ref.watch(dioClientProvider));
  },
);