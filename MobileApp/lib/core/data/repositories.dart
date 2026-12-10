import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:talentgraph/core/data/mock_repositories.dart';
import 'package:talentgraph/core/domain/tg_models.dart';
import 'package:talentgraph/core/network/dio_client.dart';
import 'package:talentgraph/features/assessments/data/dio_assessments_repository.dart';
import 'package:talentgraph/features/assessments/domain/assessment_models.dart';
import 'package:talentgraph/features/notifications/data/dio_notifications_repository.dart';
import 'package:talentgraph/features/shell/data/dio_jobs_repository.dart';
import 'package:talentgraph/features/shell/job_brief_model.dart';

abstract class JobsRepository {
  Future<List<JobBriefModel>> listJobs({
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
  Future<void> markRead(String id);
  Future<void> markAllRead();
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

class JobsListNotifier extends AsyncNotifier<List<JobBriefModel>> {
  @override
  Future<List<JobBriefModel>> build() {
    return ref.watch(jobsRepositoryProvider).listJobs();
  }

  Future<void> refresh() async {
    final next = await AsyncValue.guard(
      () => ref.read(jobsRepositoryProvider).listJobs(),
    );
    if (!ref.mounted) return;
    state = next;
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
  return MockApplicationsRepository();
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