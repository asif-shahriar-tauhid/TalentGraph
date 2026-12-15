import 'dart:async';
import 'dart:io';

import 'package:camera/camera.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:record/record.dart';
import 'package:talentgraph/core/data/repositories.dart';
import 'package:talentgraph/features/assessments/data/proctoring_capture_service.dart';
import 'package:talentgraph/features/assessments/domain/assessment_models.dart';

class _FakeAssessmentsRepository implements AssessmentsRepository {
  _FakeAssessmentsRepository(this.events);

  final List<String> events;
  int cameraUploads = 0;
  int audioUploads = 0;

  @override
  Future<List<CandidateAssessmentOverview>> listCandidateAssessments() async =>
      const [];

  @override
  Future<StartedAssessmentSession> startAssessment(String applicationId) async {
    throw UnimplementedError();
  }

  @override
  Future<void> submitAnswer({
    required String attemptId,
    required String questionId,
    required String selectedOptionId,
    required int timeTakenSecs,
  }) async {}

  @override
  Future<String?> uploadCameraSnapshot({
    required String attemptId,
    required String filePath,
    required int elapsedSecs,
  }) async {
    cameraUploads++;
    events.add('uploadPhoto:$filePath');
    return 'photo-$cameraUploads';
  }

  @override
  Future<String?> uploadAudioSnapshot({
    required String attemptId,
    required String filePath,
    required int elapsedSecs,
    required int durationSecs,
  }) async {
    audioUploads++;
    events.add('uploadAudio:$filePath');
    return 'audio-$audioUploads';
  }

  @override
  Future<void> reportIntegrityFlag({
    required String attemptId,
    required String type,
    required String description,
    String? audioSnapshotId,
  }) async {
    events.add('flag:$type');
  }

  @override
  Future<FinalizedAssessmentSummary> submitAssessment(String attemptId) async {
    throw UnimplementedError();
  }

  @override
  Future<FinalizedAssessmentSummary> exitAssessment(
    String attemptId, {
    String flagType = 'EARLY_TAB_OR_APP_EXIT',
    String reason = 'Candidate exited the assessment early.',
  }) async {
    throw UnimplementedError();
  }

  @override
  Future<CandidateAttemptDetailModel> getAttemptResult(String attemptId) async {
    throw UnimplementedError();
  }
}

class _FakeCameraController extends CameraController {
  _FakeCameraController(CameraDescription description, this.events)
    : super(
        description,
        ResolutionPreset.medium,
        enableAudio: false,
        imageFormatGroup: ImageFormatGroup.jpeg,
      );

  final List<String> events;
  Completer<XFile>? _pendingTakePicture;
  int takePictureCalls = 0;
  int disposeCalls = 0;

  @override
  Future<void> initialize() async {
    value = value.copyWith(isInitialized: true);
  }

  @override
  Future<void> setFlashMode(FlashMode mode) async {}

  @override
  Future<XFile> takePicture() {
    takePictureCalls++;
    events.add('takePicture');
    _pendingTakePicture = Completer<XFile>();
    return _pendingTakePicture!.future;
  }

  void completeTakePicture(String path) {
    _pendingTakePicture!.complete(XFile(path));
  }

  @override
  Future<void> dispose() async {
    disposeCalls++;
    events.add('cameraDisposed');
    await super.dispose();
  }
}

class _FakeAudioRecorder implements ProctoringAudioRecorder {
  _FakeAudioRecorder(this.events);

  final List<String> events;
  Completer<bool>? _pendingPermission;
  Completer<void>? _pendingStart;
  bool deferPermission = false;
  bool deferStart = false;
  int hasPermissionCalls = 0;
  int startCalls = 0;
  int stopCalls = 0;
  int disposeCalls = 0;
  String? startedPath;

  @override
  Future<bool> hasPermission() {
    hasPermissionCalls++;
    events.add('hasPermission');
    if (deferPermission) {
      _pendingPermission = Completer<bool>();
      return _pendingPermission!.future;
    }
    return Future<bool>.value(true);
  }

  void completePermission([bool granted = true]) {
    _pendingPermission!.complete(granted);
  }

  @override
  Future<void> start(RecordConfig config, {required String path}) {
    startCalls++;
    startedPath = path;
    events.add('audioStart');
    if (deferStart) {
      _pendingStart = Completer<void>();
      return _pendingStart!.future;
    }
    return Future<void>.value();
  }

  void completeStart() {
    _pendingStart!.complete();
  }

  @override
  Future<String?> stop() async {
    stopCalls++;
    events.add('audioStop');
    return startedPath;
  }

  @override
  Future<void> dispose() async {
    disposeCalls++;
    events.add('audioRecorderDisposed');
  }
}

void main() {
  group('ProctoringCaptureService stopAndFlush lifecycle synchronization', () {
    late Directory tempDir;
    late List<String> events;
    late List<_FakeCameraController> cameras;
    late _FakeAssessmentsRepository repo;
    late _FakeAudioRecorder audio;
    late ProctoringCaptureService service;

    setUp(() async {
      events = <String>[];
      cameras = <_FakeCameraController>[];
      tempDir = await Directory.systemTemp.createTemp('proctoring_test_');
      repo = _FakeAssessmentsRepository(events);
      audio = _FakeAudioRecorder(events);
      service = ProctoringCaptureService(
        repo,
        audioRecorder: audio,
        cameraControllerFactory: (description) {
          final controller = _FakeCameraController(description, events);
          cameras.add(controller);
          return controller;
        },
        availableCamerasProvider:
            () async => const [
              CameraDescription(
                name: 'front',
                lensDirection: CameraLensDirection.front,
                sensorOrientation: 0,
              ),
            ],
        temporaryDirectoryProvider: () async => tempDir,
      );
    });

    tearDown(() async {
      await service.dispose();
      if (await tempDir.exists()) {
        await tempDir.delete(recursive: true);
      }
    });

    Future<_FakeCameraController> startTestSession() async {
      await service.startSession(
        attemptId: 'attempt-1',
        overallDurationSecs: 0,
      );
      return cameras.single;
    }

    test(
      'stopAndFlush awaits in-flight photo capture before disposing camera',
      () async {
        final camera = await startTestSession();

        final captureFuture = service.capturePhotoForTesting();
        expect(camera.takePictureCalls, 1);

        // A concurrent capture trigger is guarded and does not overlap.
        await service.capturePhotoForTesting();
        expect(camera.takePictureCalls, 1);

        var flushCompleted = false;
        final flushFuture = service.stopAndFlush().then(
          (_) => flushCompleted = true,
        );

        await Future<void>.delayed(const Duration(milliseconds: 20));
        expect(flushCompleted, isFalse);
        expect(camera.disposeCalls, 0);
        expect(events, isNot(contains('cameraDisposed')));

        final photoFile = File('${tempDir.path}/photo1.jpg');
        await photoFile.writeAsBytes(const <int>[1, 2, 3]);
        camera.completeTakePicture(photoFile.path);

        await captureFuture;
        await flushFuture;

        expect(flushCompleted, isTrue);
        expect(repo.cameraUploads, 1);
        expect(camera.disposeCalls, 1);
        expect(
          events.indexOf('uploadPhoto:${photoFile.path}'),
          lessThan(events.indexOf('cameraDisposed')),
        );
      },
    );

    test('stopAndFlush awaits in-flight audio startup without concurrent '
        'start collisions or premature recorder disposal', () async {
      final camera = await startTestSession();

      audio.deferPermission = true;
      final startFuture = service.startAudioClipForTesting();
      expect(audio.hasPermissionCalls, 1);
      expect(audio.startCalls, 0);

      // A concurrent clip timer cannot overlap the in-progress startup.
      await service.startAudioClipForTesting();
      expect(audio.hasPermissionCalls, 1);
      expect(audio.startCalls, 0);

      var flushCompleted = false;
      final flushFuture = service.stopAndFlush().then(
        (_) => flushCompleted = true,
      );

      await Future<void>.delayed(const Duration(milliseconds: 20));
      expect(flushCompleted, isFalse);
      expect(audio.startCalls, 0);
      expect(audio.disposeCalls, 0);
      expect(camera.disposeCalls, 0);

      audio.deferStart = true;
      audio.completePermission(true);
      await Future<void>.delayed(const Duration(milliseconds: 20));

      expect(audio.startCalls, 1);
      expect(flushCompleted, isFalse);
      expect(camera.disposeCalls, 0);
      expect(audio.disposeCalls, 0);

      audio.completeStart();
      await startFuture;
      await flushFuture;

      expect(flushCompleted, isTrue);
      expect(audio.startCalls, 1);
      expect(audio.stopCalls, 1);
      // The clip was finished by stopAndFlush but recorded for <2s, so
      // it is cleanly discarded instead of uploaded.
      expect(repo.audioUploads, 0);
      // stopAndFlush must never dispose the recorder prematurely; that
      // only happens in dispose().
      expect(audio.disposeCalls, 0);
      expect(camera.disposeCalls, 1);
      expect(
        events.indexOf('audioStart'),
        lessThan(events.indexOf('cameraDisposed')),
      );

      await service.dispose();
      expect(audio.disposeCalls, 1);
      expect(
        events.indexOf('audioRecorderDisposed'),
        greaterThan(events.indexOf('cameraDisposed')),
      );
    });
  });
}
