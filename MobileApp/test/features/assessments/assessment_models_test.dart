import 'package:camera/camera.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:talentgraph/features/assessments/data/proctoring_capture_service.dart';
import 'package:talentgraph/features/assessments/domain/assessment_models.dart';
import 'package:talentgraph/features/assessments/domain/proctoring_schedule.dart';
import 'package:talentgraph/features/assessments/presentation/active_assessment_screen.dart';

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
  }) async {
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
  Future<void> dispose() async {
    statusNotifier.dispose();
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
}
