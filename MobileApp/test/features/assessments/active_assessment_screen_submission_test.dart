import 'package:camera/camera.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:talentgraph/core/data/mock_repositories.dart';
import 'package:talentgraph/core/data/repositories.dart';
import 'package:talentgraph/features/assessments/data/proctoring_capture_service.dart';
import 'package:talentgraph/features/assessments/domain/assessment_models.dart';
import 'package:talentgraph/features/assessments/domain/proctoring_schedule.dart';
import 'package:talentgraph/features/assessments/presentation/active_assessment_screen.dart';
import 'package:talentgraph/features/assessments/presentation/assessment_submitted_screen.dart';

class _FakeProctoringCaptureService implements ProctoringCaptureService {
  @override
  final ValueNotifier<ProctoringCaptureStatus> statusNotifier =
      ValueNotifier<ProctoringCaptureStatus>(ProctoringCaptureStatus.idle);

  @override
  CameraController? get cameraController => null;

  @override
  ProctoringCaptureStatus get status => statusNotifier.value;

  @override
  int get attemptUploadedPhotos => 0;

  @override
  int get attemptUploadedAudioClips => 0;

  @override
  Future<ProctoringSchedule> startSession({
    required String attemptId,
    required int overallDurationSecs,
    DateTime? startedAt,
    int targetPhotoCount = ProctoringScheduleGenerator.defaultPhotoCount,
    int targetAudioClipCount =
        ProctoringScheduleGenerator.defaultAudioClipCount,
  }) async => ProctoringSchedule.empty;

  @override
  Future<void> stopAndFlush({
    bool uploadInProgressAudio = true,
    Duration flushTimeout = const Duration(seconds: 4),
  }) async {}

  @override
  Future<void> handleAppResumed() async {}

  @override
  Future<void> capturePhotoForTesting({int index = 0}) =>
      throw UnimplementedError();

  @override
  Future<void> startAudioClipForTesting({
    int index = 0,
    int durationSecs = 30,
  }) => throw UnimplementedError();

  @override
  Future<void> dispose() async {
    statusNotifier.dispose();
  }
}

DioException _connectionError(String attemptId) {
  return DioException(
    requestOptions: RequestOptions(
      path: '/candidate/assessments/attempts/$attemptId/submit',
    ),
    type: DioExceptionType.connectionError,
    error: 'Connection failed',
  );
}

DioException _statusError(String attemptId, int statusCode, String path) {
  return DioException(
    requestOptions: RequestOptions(path: path),
    response: Response<dynamic>(
      requestOptions: RequestOptions(path: path),
      statusCode: statusCode,
      data: {'message': 'HTTP $statusCode'},
    ),
    type: DioExceptionType.badResponse,
  );
}

class _ControllableSubmitRepository extends MockAssessmentsRepository {
  bool shouldFailSubmit = true;
  int submitCalls = 0;
  int exitCalls = 0;

  @override
  Future<FinalizedAssessmentSummary> submitAssessment(String attemptId) async {
    submitCalls++;
    if (shouldFailSubmit) {
      throw _connectionError(attemptId);
    }
    return FinalizedAssessmentSummary(
      attemptId: attemptId,
      applicationId: 'app-123456',
      status: 'COMPLETED',
      applicationStatus: 'UNDER_REVIEW',
      completedAt: DateTime.now(),
      answeredCount: 0,
      totalQuestions: 1,
      isScorePublished: false,
    );
  }

  @override
  Future<FinalizedAssessmentSummary> exitAssessment(
    String attemptId, {
    String flagType = 'EARLY_TAB_OR_APP_EXIT',
    String reason = 'Candidate exited the assessment early.',
  }) async {
    exitCalls++;
    if (shouldFailSubmit) {
      throw _connectionError(attemptId);
    }
    return FinalizedAssessmentSummary(
      attemptId: attemptId,
      applicationId: 'app-123456',
      status: 'COMPLETED',
      applicationStatus: 'UNDER_REVIEW',
      completedAt: DateTime.now(),
      answeredCount: 0,
      totalQuestions: 1,
      isScorePublished: false,
      exitedEarly: true,
    );
  }
}

class _ForbiddenSubmitRepository extends MockAssessmentsRepository {
  @override
  Future<FinalizedAssessmentSummary> submitAssessment(String attemptId) async {
    throw _statusError(
      attemptId,
      403,
      '/candidate/assessments/attempts/$attemptId/submit',
    );
  }
}

class _ConflictAnswerRepository extends MockAssessmentsRepository {
  @override
  Future<void> submitAnswer({
    required String attemptId,
    required String questionId,
    required String selectedOptionId,
    required int timeTakenSecs,
  }) async {
    throw _statusError(
      attemptId,
      409,
      '/candidate/assessments/attempts/$attemptId/answers',
    );
  }
}

StartedAssessmentSession _session({
  required int remainingWindowSecs,
  required List<ExamQuestionModel> questions,
}) {
  return StartedAssessmentSession(
    attemptId: 'attempt-123456',
    applicationId: 'app-123456',
    status: 'STARTED',
    startedAt: DateTime.now(),
    title: 'Backend Engineering Exam',
    description: 'Core architecture',
    overallDurationSecs: 600,
    remainingWindowSecs: remainingWindowSecs,
    totalQuestions: questions.length,
    questions: questions,
  );
}

const _singleQuestion = <ExamQuestionModel>[
  ExamQuestionModel(
    id: 'q1',
    text: 'Which mechanism ensures linearizable reads in Raft?',
    timeLimitSecs: 120,
    options: [
      ExamOptionModel(id: 'opt-a', text: 'ReadIndex with leader lease'),
      ExamOptionModel(id: 'opt-b', text: 'Follower local cache'),
    ],
  ),
];

void _mockLifecycleChannels() {
  final messenger =
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
  const lifecycleChannel = MethodChannel(
    'com.groupf.talentgraph/app_lifecycle',
  );
  messenger.setMockMethodCallHandler(lifecycleChannel, (_) async => true);
  messenger.setMockMethodCallHandler(
    SystemChannels.platform,
    (_) async => null,
  );
  addTearDown(() {
    messenger.setMockMethodCallHandler(lifecycleChannel, null);
    messenger.setMockMethodCallHandler(SystemChannels.platform, null);
  });
}

Widget _wrap({
  required StartedAssessmentSession session,
  required AssessmentsRepository repository,
}) {
  return ProviderScope(
    overrides: [
      proctoringCaptureServiceProvider.overrideWithValue(
        _FakeProctoringCaptureService(),
      ),
      assessmentsRepositoryProvider.overrideWithValue(repository),
    ],
    child: MaterialApp(home: ActiveAssessmentScreen(session: session)),
  );
}

void main() {
  group('ActiveAssessmentScreen submission failure handling', () {
    testWidgets(
      'auto-submit offline failure does not fake receipt and shows retry',
      (tester) async {
        _mockLifecycleChannels();
        final repo = _ControllableSubmitRepository()..shouldFailSubmit = true;

        // remainingWindowSecs: 0 makes initState auto-submit immediately
        // (wasAutoSubmitted: true), which is exactly the timer-expiry path.
        await tester.pumpWidget(
          _wrap(
            session: _session(
              remainingWindowSecs: 0,
              questions: _singleQuestion,
            ),
            repository: repo,
          ),
        );
        await tester.pumpAndSettle();

        expect(repo.submitCalls, 1);
        expect(find.byType(ActiveAssessmentScreen), findsOneWidget);
        expect(find.byType(AssessmentSubmittedScreen), findsNothing);
        expect(
          find.byKey(const ValueKey<String>('submission-retry-banner')),
          findsOneWidget,
        );
        expect(find.text('Retry Submission'), findsOneWidget);
        expect(find.textContaining('still pending upload'), findsOneWidget);
        expect(find.text('Assessment Auto-Submitted'), findsNothing);

        // Connectivity returns: the retry action submits for real.
        repo.shouldFailSubmit = false;
        await tester.ensureVisible(find.text('Retry Submission'));
        await tester.tap(find.text('Retry Submission'));
        await tester.pumpAndSettle();

        expect(repo.submitCalls, 2);
        expect(find.byType(AssessmentSubmittedScreen), findsOneWidget);
        expect(find.text('Assessment Auto-Submitted'), findsOneWidget);

        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump();
      },
    );

    testWidgets('403 on submit still finalizes to the submitted flow', (
      tester,
    ) async {
      _mockLifecycleChannels();
      final repo = _ForbiddenSubmitRepository();

      await tester.pumpWidget(
        _wrap(
          session: _session(remainingWindowSecs: 0, questions: _singleQuestion),
          repository: repo,
        ),
      );
      await tester.pumpAndSettle();

      expect(find.byType(AssessmentSubmittedScreen), findsOneWidget);
      expect(find.text('Assessment Auto-Submitted'), findsOneWidget);
      expect(find.text('Retry Submission'), findsNothing);

      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
    });

    testWidgets('409 on intermediate answer advances to the next question', (
      tester,
    ) async {
      _mockLifecycleChannels();
      final repo = _ConflictAnswerRepository();
      final session = _session(
        remainingWindowSecs: 300,
        questions: const [
          ExamQuestionModel(
            id: 'q1',
            text: 'First question about consensus',
            timeLimitSecs: 120,
            options: [
              ExamOptionModel(id: 'opt-a', text: 'Option A'),
              ExamOptionModel(id: 'opt-b', text: 'Option B'),
            ],
          ),
          ExamQuestionModel(
            id: 'q2',
            text: 'Second question about replication',
            timeLimitSecs: 120,
            options: [
              ExamOptionModel(id: 'opt-c', text: 'Option C'),
              ExamOptionModel(id: 'opt-d', text: 'Option D'),
            ],
          ),
        ],
      );

      await tester.pumpWidget(_wrap(session: session, repository: repo));
      await tester.pump();

      expect(find.text('Question 1 of 2'), findsOneWidget);
      expect(find.text('First question about consensus'), findsOneWidget);

      await tester.ensureVisible(find.text('Option A'));
      await tester.tap(find.text('Option A'));
      await tester.pump();

      await tester.tap(find.text('Save & Next Question'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 300));
      await tester.pump();

      expect(find.text('Question 2 of 2'), findsOneWidget);
      expect(find.text('Second question about replication'), findsOneWidget);
      expect(find.text('First question about consensus'), findsNothing);

      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
    });
  });
}
