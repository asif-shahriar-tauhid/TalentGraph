import 'package:camera/camera.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:talentgraph/app/theme/app_theme.dart';
import 'package:talentgraph/core/data/mock_repositories.dart';
import 'package:talentgraph/core/data/repositories.dart';
import 'package:talentgraph/features/assessments/data/proctoring_capture_service.dart';
import 'package:talentgraph/features/assessments/data/proctoring_permission_service.dart';
import 'package:talentgraph/features/assessments/domain/assessment_models.dart';
import 'package:talentgraph/features/assessments/domain/proctoring_schedule.dart';
import 'package:talentgraph/features/assessments/presentation/active_assessment_screen.dart';
import 'package:talentgraph/features/assessments/presentation/assessment_preflight_screen.dart';
import 'package:talentgraph/features/assessments/presentation/assessment_submitted_screen.dart';

class _FakeProctoringCaptureService implements ProctoringCaptureService {
  int? lastOverallDurationSecs;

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
  }) async {
    lastOverallDurationSecs = overallDurationSecs;
    return ProctoringSchedule.empty;
  }

  @override
  Future<void> stopAndFlush({
    bool uploadInProgressAudio = true,
    Duration flushTimeout = const Duration(seconds: 4),
  }) async {}

  @override
  Future<void> handleAppResumed() async {}

  @override
  Future<void> capturePhotoForTesting({int index = 0}) =>
      throw UnimplementedError('capturePhotoForTesting not used in this fake');

  @override
  Future<void> startAudioClipForTesting({
    int index = 0,
    int durationSecs = 30,
  }) => throw UnimplementedError('startAudioClipForTesting not used in this fake');

  @override
  Future<void> dispose() async {
    statusNotifier.dispose();
  }
}

class _GrantedProctoringPermissionService extends ProctoringPermissionService {
  const _GrantedProctoringPermissionService();

  @override
  Future<ProctoringPermissionsSnapshot> checkStatus() async =>
      const ProctoringPermissionsSnapshot(
        camera: ProctoringPermissionState.granted,
        microphone: ProctoringPermissionState.granted,
      );

  @override
  Future<ProctoringPermissionsSnapshot> requestRequired() => checkStatus();

  @override
  Future<bool> openSettings() async => true;
}

class _ForbiddenSubmitAnswerRepository extends MockAssessmentsRepository {
  bool submitAssessmentCalled = false;

  @override
  Future<void> submitAnswer({
    required String attemptId,
    required String questionId,
    required String selectedOptionId,
    required int timeTakenSecs,
  }) async {
    throw DioException(
      requestOptions: RequestOptions(
        path: '/candidate/assessments/attempts/$attemptId/answers',
      ),
      response: Response<dynamic>(
        requestOptions: RequestOptions(
          path: '/candidate/assessments/attempts/$attemptId/answers',
        ),
        statusCode: 403,
        data: {'message': 'Assessment window has closed.'},
      ),
      type: DioExceptionType.badResponse,
    );
  }

  @override
  Future<FinalizedAssessmentSummary> submitAssessment(String attemptId) async {
    submitAssessmentCalled = true;
    return FinalizedAssessmentSummary(
      attemptId: attemptId,
      applicationId: 'app-123456',
      status: 'COMPLETED',
      applicationStatus: 'UNDER_REVIEW',
      completedAt: DateTime.now(),
      answeredCount: 0,
      totalQuestions: 2,
      isScorePublished: false,
    );
  }
}

Widget _wrapLiveScreen({
  required StartedAssessmentSession session,
  required _FakeProctoringCaptureService proctoring,
}) {
  return ProviderScope(
    overrides: [
      proctoringCaptureServiceProvider.overrideWithValue(proctoring),
    ],
    child: MaterialApp(
      home: ActiveAssessmentScreen(session: session),
    ),
  );
}

StartedAssessmentSession _buildSession({double? maxMarks}) {
  return StartedAssessmentSession(
    attemptId: 'attempt-123456',
    applicationId: 'app-123456',
    status: 'STARTED',
    startedAt: DateTime.now(),
    title: 'Backend Engineering Exam',
    description: 'Core architecture',
    overallDurationSecs: 600,
    totalQuestions: 1,
    questions: [
      ExamQuestionModel(
        id: 'q1',
        text: 'Which mechanism ensures linearizable reads in Raft?',
        timeLimitSecs: 120,
        maxMarks: maxMarks,
        options: const [
          ExamOptionModel(id: 'opt-a', text: 'ReadIndex with leader lease'),
          ExamOptionModel(id: 'opt-b', text: 'Follower local cache'),
        ],
      ),
    ],
  );
}

void main() {
  group('ExamQuestionModel.fromJson', () {
    test('parses integer and fractional maxMarks while options omit marks', () {
      final intQuestion = ExamQuestionModel.fromJson({
        'id': 'q-1',
        'text': 'Explain quorum consensus.',
        'timeLimitSecs': 90,
        'maxMarks': 5,
        'options': [
          {'id': 'o1', 'text': 'Option A'},
          {'id': 'o2', 'text': 'Option B'},
        ],
      });

      expect(intQuestion.maxMarks, 5.0);
      expect(intQuestion.options, hasLength(2));
      expect(intQuestion.options[0].marks, isNull);
      expect(intQuestion.options[1].marks, isNull);

      final decimalQuestion = ExamQuestionModel.fromJson({
        'id': 'q-2',
        'text': 'Calculate throughput.',
        'timeLimitSecs': 120,
        'maxMarks': 2.5,
        'options': [
          {'id': 'o1', 'text': '100 req/s'},
        ],
      });

      expect(decimalQuestion.maxMarks, 2.5);
    });

    test('falls back to points when maxMarks is missing and prefers maxMarks when both exist', () {
      final fromPoints = ExamQuestionModel.fromJson({
        'id': 'q-points',
        'text': 'Fallback question',
        'timeLimitSecs': 60,
        'points': 8,
        'options': const [],
      });
      expect(fromPoints.maxMarks, 8.0);

      final prefersMaxMarks = ExamQuestionModel.fromJson({
        'id': 'q-both',
        'text': 'Both fields present',
        'timeLimitSecs': 60,
        'maxMarks': 12,
        'points': 8,
        'options': const [],
      });
      expect(prefersMaxMarks.maxMarks, 12.0);
    });

    test('handles missing, null, and non-numeric maxMarks safely', () {
      final missing = ExamQuestionModel.fromJson({
        'id': 'q-missing',
        'text': 'No marks field',
        'timeLimitSecs': 60,
        'options': const [],
      });
      expect(missing.maxMarks, isNull);

      final nullMarks = ExamQuestionModel.fromJson({
        'id': 'q-null',
        'text': 'Null marks field',
        'timeLimitSecs': 60,
        'maxMarks': null,
        'points': null,
        'options': const [],
      });
      expect(nullMarks.maxMarks, isNull);

      final invalidMarks = ExamQuestionModel.fromJson({
        'id': 'q-invalid',
        'text': 'Invalid marks field',
        'timeLimitSecs': 60,
        'maxMarks': 'not-a-number',
        'options': const [],
      });
      expect(invalidMarks.maxMarks, isNull);
    });
  });

  group('StartedAssessmentSession.fromJson', () {
    test('preserves question maxMarks without leaking option marks', () {
      final session = StartedAssessmentSession.fromJson({
        'attemptId': 'att-1',
        'applicationId': 'app-1',
        'status': 'STARTED',
        'startedAt': '2026-12-10T12:00:00.000Z',
        'title': 'System Design',
        'description': 'Round 1',
        'overallDurationSecs': 300,
        'totalQuestions': 2,
        'questions': [
          {
            'id': 'q1',
            'text': 'Question 1',
            'timeLimitSecs': 150,
            'maxMarks': 5,
            'options': [
              {'id': 'a', 'text': 'A'},
              {'id': 'b', 'text': 'B'},
            ],
          },
          {
            'id': 'q2',
            'text': 'Question 2',
            'timeLimitSecs': 150,
            'maxMarks': 2.5,
            'options': [
              {'id': 'c', 'text': 'C'},
            ],
          },
        ],
      });

      expect(session.questions, hasLength(2));
      expect(session.questions[0].maxMarks, 5.0);
      expect(session.questions[0].options[0].marks, isNull);
      expect(session.questions[1].maxMarks, 2.5);
    });
  });

  group('ActiveAssessmentScreen maxMarks badge & window lock safety', () {
    testWidgets('displays integer maxMarks cleanly without hardcoded 10 fallback', (
      tester,
    ) async {
      final proctoring = _FakeProctoringCaptureService();
      await tester.pumpWidget(
        _wrapLiveScreen(
          session: _buildSession(maxMarks: 5),
          proctoring: proctoring,
        ),
      );
      await tester.pump();

      expect(find.text('5 Points'), findsOneWidget);
      expect(find.text('10 Points'), findsNothing);
      expect(find.byIcon(Icons.stars_outlined), findsOneWidget);

      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
    });

    testWidgets('displays fractional maxMarks cleanly', (tester) async {
      final proctoring = _FakeProctoringCaptureService();
      await tester.pumpWidget(
        _wrapLiveScreen(
          session: _buildSession(maxMarks: 2.5),
          proctoring: proctoring,
        ),
      );
      await tester.pump();

      expect(find.text('2.5 Points'), findsOneWidget);
      expect(find.text('10 Points'), findsNothing);

      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
    });

    testWidgets('hides points badge when maxMarks is null or <= 0', (
      tester,
    ) async {
      final proctoringNull = _FakeProctoringCaptureService();
      await tester.pumpWidget(
        _wrapLiveScreen(
          session: _buildSession(maxMarks: null),
          proctoring: proctoringNull,
        ),
      );
      await tester.pump();

      expect(find.text('10 Points'), findsNothing);
      expect(find.textContaining('Points'), findsNothing);
      expect(find.byIcon(Icons.stars_outlined), findsNothing);

      final proctoringZero = _FakeProctoringCaptureService();
      await tester.pumpWidget(
        _wrapLiveScreen(
          session: _buildSession(maxMarks: 0),
          proctoring: proctoringZero,
        ),
      );
      await tester.pump();

      expect(find.text('0 Points'), findsNothing);
      expect(find.text('10 Points'), findsNothing);
      expect(find.byIcon(Icons.stars_outlined), findsNothing);

      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
    });
  });

  group('CandidateAssessmentOverview schedule window & clock skew', () {
    test('parses startsAt, endsAt, serverNow and records fetchedAt', () {
      final before = DateTime.now();
      final overview = CandidateAssessmentOverview.fromApplicationJson({
        'id': 'app-100',
        'status': 'ASSESSMENT_PENDING',
        'createdAt': '2026-12-10T10:00:00.000Z',
        'job': {
          'id': 'job-1',
          'title': 'Senior Platform Engineer',
          'status': 'ACTIVE',
          'company': {'name': 'Aether Systems', 'verificationStatus': 'VERIFIED'},
          'assessment': {
            'id': 'assess-1',
            'title': 'System Architecture',
            'overallDurationSecs': 2700,
            'questionCount': 5,
            'maxPossibleScore': 100,
            'startsAt': '2026-12-14T14:00:00.000Z',
            'endsAt': '2026-12-14T14:45:00.000Z',
            'serverNow': '2026-12-14T13:55:00.000Z',
          },
        },
      });
      final after = DateTime.now();

      expect(overview.hasScheduleWindow, isTrue);
      expect(
        overview.startsAt,
        DateTime.parse('2026-12-14T14:00:00.000Z').toLocal(),
      );
      expect(
        overview.endsAt,
        DateTime.parse('2026-12-14T14:45:00.000Z').toLocal(),
      );
      expect(
        overview.serverNow,
        DateTime.parse('2026-12-14T13:55:00.000Z').toLocal(),
      );
      expect(overview.fetchedAt, isNotNull);
      expect(overview.fetchedAt!.isBefore(before), isFalse);
      expect(overview.fetchedAt!.isAfter(after), isFalse);
    });

    test('computes positive and negative serverClockOffset and handles nulls', () {
      final fetched = DateTime(2026, 12, 14, 10, 0, 0);
      final ahead = CandidateAssessmentOverview(
        applicationId: 'app-1',
        applicationStatus: 'ASSESSMENT_PENDING',
        jobId: 'job-1',
        jobTitle: 'Role',
        jobStatus: 'ACTIVE',
        companyName: 'Co',
        isVerifiedCompany: true,
        appliedAt: fetched,
        assessmentId: 'a-1',
        serverNow: fetched.add(const Duration(seconds: 42)),
        fetchedAt: fetched,
      );
      expect(ahead.serverClockOffset, const Duration(seconds: 42));

      final behind = CandidateAssessmentOverview(
        applicationId: 'app-2',
        applicationStatus: 'ASSESSMENT_PENDING',
        jobId: 'job-1',
        jobTitle: 'Role',
        jobStatus: 'ACTIVE',
        companyName: 'Co',
        isVerifiedCompany: true,
        appliedAt: fetched,
        assessmentId: 'a-1',
        serverNow: fetched.subtract(const Duration(seconds: 15)),
        fetchedAt: fetched,
      );
      expect(behind.serverClockOffset, const Duration(seconds: -15));

      final noWindow = CandidateAssessmentOverview.fromApplicationJson({
        'id': 'app-3',
        'status': 'APPLIED',
        'job': {
          'id': 'job-1',
          'title': 'Legacy Role',
          'status': 'ACTIVE',
          'company': {'name': 'Legacy Co'},
          'assessment': {
            'id': 'assess-legacy',
            'overallDurationSecs': 1800,
            'questionCount': 3,
          },
        },
      });
      expect(noWindow.hasScheduleWindow, isFalse);
      expect(noWindow.startsAt, isNull);
      expect(noWindow.endsAt, isNull);
      expect(noWindow.serverNow, isNull);
      expect(noWindow.serverClockOffset, Duration.zero);
    });

    test('stageAt transitions across upcoming, readyToStart, windowExpired, and sessionClosed', () {
      final startsAt = DateTime(2026, 12, 14, 14, 0, 0);
      final endsAt = DateTime(2026, 12, 14, 14, 45, 0);

      CandidateAssessmentOverview makeOverview({
        DateTime? start,
        DateTime? end,
        String? attemptId,
        String? attemptStatus,
        bool isScorePublished = false,
      }) {
        return CandidateAssessmentOverview(
          applicationId: 'app-1',
          applicationStatus: 'ASSESSMENT_PENDING',
          jobId: 'job-1',
          jobTitle: 'Distributed Systems Engineer',
          jobStatus: 'ACTIVE',
          companyName: 'Aether',
          isVerifiedCompany: true,
          appliedAt: DateTime(2026, 12, 10),
          assessmentId: 'assess-1',
          startsAt: start,
          endsAt: end,
          attemptId: attemptId,
          attemptStatus: attemptStatus,
          isScorePublished: isScorePublished,
        );
      }

      final scheduled = makeOverview(start: startsAt, end: endsAt);
      expect(
        scheduled.stageAt(startsAt.subtract(const Duration(seconds: 1))),
        CandidateAssessmentStage.upcoming,
      );
      expect(
        scheduled.stageAt(startsAt),
        CandidateAssessmentStage.readyToStart,
      );
      expect(
        scheduled.stageAt(startsAt.add(const Duration(minutes: 20))),
        CandidateAssessmentStage.readyToStart,
      );
      expect(
        scheduled.stageAt(endsAt),
        CandidateAssessmentStage.windowExpired,
      );
      expect(
        scheduled.stageAt(endsAt.add(const Duration(minutes: 5))),
        CandidateAssessmentStage.windowExpired,
      );

      final unscheduled = makeOverview(start: null, end: null);
      expect(
        unscheduled.stageAt(startsAt.add(const Duration(minutes: 5))),
        CandidateAssessmentStage.sessionClosed,
      );

      final startedAttempt = makeOverview(
        start: startsAt,
        end: endsAt,
        attemptId: 'att-1',
        attemptStatus: 'STARTED',
      );
      expect(
        startedAttempt.stageAt(startsAt.add(const Duration(minutes: 5))),
        CandidateAssessmentStage.sessionClosed,
      );

      final completedPending = makeOverview(
        start: startsAt,
        end: endsAt,
        attemptId: 'att-2',
        attemptStatus: 'COMPLETED',
        isScorePublished: false,
      );
      expect(
        completedPending.stageAt(endsAt.add(const Duration(hours: 1))),
        CandidateAssessmentStage.decisionPending,
      );

      final published = makeOverview(
        start: startsAt,
        end: endsAt,
        attemptId: 'att-3',
        attemptStatus: 'COMPLETED',
        isScorePublished: true,
      );
      expect(
        published.stageAt(endsAt.add(const Duration(hours: 1))),
        CandidateAssessmentStage.resultPublished,
      );
    });
  });

  group('StartedAssessmentSession.fromJson window fields & hard close calculation', () {
    test('parses startsAt, endsAt, serverNow, and remainingWindowSecs', () {
      final session = StartedAssessmentSession.fromJson({
        'attemptId': 'att-10',
        'applicationId': 'app-10',
        'status': 'STARTED',
        'startedAt': '2026-12-14T14:10:00.000Z',
        'startsAt': '2026-12-14T14:00:00.000Z',
        'endsAt': '2026-12-14T14:45:00.000Z',
        'serverNow': '2026-12-14T14:10:00.000Z',
        'remainingWindowSecs': 2100,
        'title': 'Timed Exam',
        'description': 'Strict window',
        'overallDurationSecs': 2700,
        'totalQuestions': 1,
        'questions': const [],
      });

      expect(
        session.startsAt,
        DateTime.parse('2026-12-14T14:00:00.000Z').toLocal(),
      );
      expect(
        session.endsAt,
        DateTime.parse('2026-12-14T14:45:00.000Z').toLocal(),
      );
      expect(
        session.serverNow,
        DateTime.parse('2026-12-14T14:10:00.000Z').toLocal(),
      );
      expect(session.remainingWindowSecs, 2100);

      final legacy = StartedAssessmentSession.fromJson({
        'attemptId': 'att-11',
        'applicationId': 'app-11',
        'status': 'STARTED',
        'startedAt': '2026-12-14T14:10:00.000Z',
        'overallDurationSecs': 600,
        'questions': const [],
      });
      expect(legacy.startsAt, isNull);
      expect(legacy.endsAt, isNull);
      expect(legacy.serverNow, isNull);
      expect(legacy.remainingWindowSecs, isNull);
    });

    test('computeInitialRemainingWindowSecs prioritizes remainingWindowSecs and endsAt', () {
      final baseTime = DateTime(2026, 12, 14, 14, 0, 0);

      final withRemaining = StartedAssessmentSession(
        attemptId: 'att-1',
        applicationId: 'app-1',
        status: 'STARTED',
        startedAt: baseTime,
        title: 'Exam',
        description: '',
        overallDurationSecs: 600,
        totalQuestions: 1,
        questions: const [],
        remainingWindowSecs: 45,
      );
      expect(computeInitialRemainingWindowSecs(withRemaining, now: baseTime), 45);

      final clampedRemaining = StartedAssessmentSession(
        attemptId: 'att-2',
        applicationId: 'app-2',
        status: 'STARTED',
        startedAt: baseTime,
        title: 'Exam',
        description: '',
        overallDurationSecs: 600,
        totalQuestions: 1,
        questions: const [],
        remainingWindowSecs: 1200,
      );
      expect(
        computeInitialRemainingWindowSecs(clampedRemaining, now: baseTime),
        600,
      );

      final withEndsAtAndServerNow = StartedAssessmentSession(
        attemptId: 'att-3',
        applicationId: 'app-3',
        status: 'STARTED',
        startedAt: baseTime,
        title: 'Exam',
        description: '',
        overallDurationSecs: 600,
        totalQuestions: 1,
        questions: const [],
        endsAt: baseTime.add(const Duration(seconds: 90)),
        serverNow: baseTime.add(const Duration(seconds: 30)),
      );
      expect(
        computeInitialRemainingWindowSecs(withEndsAtAndServerNow, now: baseTime),
        60,
      );

      final withEndsAtOnly = StartedAssessmentSession(
        attemptId: 'att-4',
        applicationId: 'app-4',
        status: 'STARTED',
        startedAt: baseTime,
        title: 'Exam',
        description: '',
        overallDurationSecs: 600,
        totalQuestions: 1,
        questions: const [],
        endsAt: baseTime.add(const Duration(seconds: 75)),
      );
      expect(
        computeInitialRemainingWindowSecs(withEndsAtOnly, now: baseTime),
        75,
      );

      final legacyOnly = StartedAssessmentSession(
        attemptId: 'att-5',
        applicationId: 'app-5',
        status: 'STARTED',
        startedAt: baseTime,
        title: 'Exam',
        description: '',
        overallDurationSecs: 600,
        totalQuestions: 1,
        questions: const [],
      );
      expect(
        computeInitialRemainingWindowSecs(
          legacyOnly,
          now: baseTime.add(const Duration(seconds: 100)),
        ),
        500,
      );
    });
  });

  group('ActiveAssessmentScreen hard close & 403 auto-submit', () {
    testWidgets('caps question timer and proctoring duration to remainingWindowSecs', (
      tester,
    ) async {
      final proctoring = _FakeProctoringCaptureService();
      final session = StartedAssessmentSession(
        attemptId: 'attempt-123456',
        applicationId: 'app-123456',
        status: 'STARTED',
        startedAt: DateTime.now(),
        title: 'Strict Window Exam',
        description: '',
        overallDurationSecs: 600,
        remainingWindowSecs: 45,
        totalQuestions: 1,
        questions: const [
          ExamQuestionModel(
            id: 'q1',
            text: 'Question capped by window end',
            timeLimitSecs: 120,
            options: [
              ExamOptionModel(id: 'opt-a', text: 'Option A'),
            ],
          ),
        ],
      );

      await tester.pumpWidget(
        _wrapLiveScreen(session: session, proctoring: proctoring),
      );
      await tester.pump();

      expect(proctoring.lastOverallDurationSecs, 45);
      expect(find.text('00:45'), findsNWidgets(2));

      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
    });

    testWidgets('auto-submits cleanly when submitAnswer returns 403', (
      tester,
    ) async {
      final messenger =
          TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
      const lifecycleChannel = MethodChannel('com.groupf.talentgraph/app_lifecycle');
      messenger.setMockMethodCallHandler(lifecycleChannel, (_) async => true);
      messenger.setMockMethodCallHandler(SystemChannels.platform, (_) async => null);
      addTearDown(() {
        messenger.setMockMethodCallHandler(lifecycleChannel, null);
        messenger.setMockMethodCallHandler(SystemChannels.platform, null);
      });

      final proctoring = _FakeProctoringCaptureService();
      final repo = _ForbiddenSubmitAnswerRepository();
      final session = StartedAssessmentSession(
        attemptId: 'attempt-403',
        applicationId: 'app-403',
        status: 'STARTED',
        startedAt: DateTime.now(),
        title: 'Strict Window Exam',
        description: '',
        overallDurationSecs: 600,
        remainingWindowSecs: 300,
        totalQuestions: 2,
        questions: const [
          ExamQuestionModel(
            id: 'q1',
            text: 'First question',
            timeLimitSecs: 120,
            options: [
              ExamOptionModel(id: 'opt-a', text: 'Option A'),
              ExamOptionModel(id: 'opt-b', text: 'Option B'),
            ],
          ),
          ExamQuestionModel(
            id: 'q2',
            text: 'Second question',
            timeLimitSecs: 120,
            options: [
              ExamOptionModel(id: 'opt-c', text: 'Option C'),
            ],
          ),
        ],
      );

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            proctoringCaptureServiceProvider.overrideWithValue(proctoring),
            assessmentsRepositoryProvider.overrideWithValue(repo),
          ],
          child: MaterialApp(
            home: ActiveAssessmentScreen(session: session),
          ),
        ),
      );
      await tester.pump();

      await tester.ensureVisible(find.text('Option A'));
      await tester.tap(find.text('Option A'));
      await tester.pump();

      await tester.tap(find.text('Save & Next Question'));
      await tester.pump();
      await tester.pumpAndSettle();

      expect(repo.submitAssessmentCalled, isTrue);
      expect(find.byType(AssessmentSubmittedScreen), findsOneWidget);
      expect(find.text('Assessment Auto-Submitted'), findsOneWidget);

      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
    });
  });

  group('AssessmentPreflightScreen countdown lock & auto-unlock', () {
    testWidgets('locks before startsAt and auto-unlocks when window opens', (
      tester,
    ) async {
      var fakeNow = DateTime(2026, 12, 14, 13, 59, 57);
      final startsAt = fakeNow.add(const Duration(seconds: 3));
      final endsAt = fakeNow.add(const Duration(minutes: 45));

      final data = TalentGraphPreflightSampleData.sample.copyWith(
        startsAt: startsAt,
        endsAt: endsAt,
      );

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            proctoringPermissionServiceProvider.overrideWithValue(
              const _GrantedProctoringPermissionService(),
            ),
          ],
          child: MaterialApp(
            theme: darkTheme,
            home: AssessmentPreflightScreen(
              data: data,
              nowProvider: () => fakeNow,
            ),
          ),
        ),
      );
      await tester.pump();

      expect(find.text('Assessment Locked · Opens in 00:03'), findsOneWidget);
      expect(find.text('Start Assessment'), findsNothing);

      fakeNow = fakeNow.add(const Duration(seconds: 4));
      await tester.pump(const Duration(seconds: 1));

      expect(find.text('Window Open'), findsOneWidget);
      await tester.scrollUntilVisible(
        find.text('Start Assessment'),
        200,
        scrollable: find.byType(Scrollable),
      );
      await tester.pump();
      expect(find.text('Start Assessment'), findsOneWidget);

      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
    });

    testWidgets('shows Window Closed after endsAt', (tester) async {
      final fakeNow = DateTime(2026, 12, 14, 15, 0, 0);
      final data = TalentGraphPreflightSampleData.sample.copyWith(
        startsAt: fakeNow.subtract(const Duration(minutes: 50)),
        endsAt: fakeNow.subtract(const Duration(minutes: 5)),
      );

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            proctoringPermissionServiceProvider.overrideWithValue(
              const _GrantedProctoringPermissionService(),
            ),
          ],
          child: MaterialApp(
            theme: darkTheme,
            home: AssessmentPreflightScreen(
              data: data,
              nowProvider: () => fakeNow,
            ),
          ),
        ),
      );
      await tester.pump();

      expect(find.text('Window Closed'), findsNWidgets(2));
      await tester.drag(find.byType(ListView), const Offset(0, -1000));
      await tester.pump();
      expect(find.text('Window Closed'), findsAtLeastNWidgets(1));
      expect(find.text('Start Assessment'), findsNothing);

      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
    });
  });
}
