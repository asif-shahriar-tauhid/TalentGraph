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

class JobsListNotifier extends AsyncNotifier<List<JobBriefModel>> {
  @override
  Future<List<JobBriefModel>> build() async {
    final userId = ref.watch(
      authControllerProvider.select((s) => s is AuthSignedIn ? s.user.id : null),
    );
    if (userId == null) return const [];
    return ref.watch(jobsRepositoryProvider).listJobs();
  }

  Future<void> refresh() async {
    if (ref.read(authControllerProvider) is! AuthSignedIn) return;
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
  if (ref.watch(useMockApiProvider)) {
    return MockApplicationsRepository();
  }
  return DioApplicationsRepository(ref.watch(dioClientProvider));
});

class ApplicationsListNotifier extends AsyncNotifier<List<ApplicationModel>> {
  @override
  Future<List<ApplicationModel>> build() async {
    final userId = ref.watch(
      authControllerProvider.select((s) => s is AuthSignedIn ? s.user.id : null),
    );
    if (userId == null) return const [];
    return ref.watch(applicationsRepositoryProvider).listApplications();
  }

  Future<void> refresh() async {
    if (ref.read(authControllerProvider) is! AuthSignedIn) return;
    final next = await AsyncValue.guard(
      () => ref.read(applicationsRepositoryProvider).listApplications(),
    );
    if (!ref.mounted) return;
    state = next;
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