import 'dart:async';
import 'dart:io';

import 'package:camera/camera.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:path_provider/path_provider.dart';
import 'package:record/record.dart';
import 'package:talentgraph/core/data/repositories.dart';
import 'package:talentgraph/features/assessments/domain/proctoring_schedule.dart';

@immutable
class ProctoringCaptureStatus {
  const ProctoringCaptureStatus({
    required this.isRunning,
    required this.isCameraReady,
    required this.scheduledPhotos,
    required this.uploadedPhotos,
    required this.scheduledAudioClips,
    required this.uploadedAudioClips,
    required this.isRecordingAudioNow,
  });

  static const ProctoringCaptureStatus idle = ProctoringCaptureStatus(
    isRunning: false,
    isCameraReady: false,
    scheduledPhotos: 0,
    uploadedPhotos: 0,
    scheduledAudioClips: 0,
    uploadedAudioClips: 0,
    isRecordingAudioNow: false,
  );

  final bool isRunning;
  final bool isCameraReady;
  final int scheduledPhotos;
  final int uploadedPhotos;
  final int scheduledAudioClips;
  final int uploadedAudioClips;
  final bool isRecordingAudioNow;

  ProctoringCaptureStatus copyWith({
    bool? isRunning,
    bool? isCameraReady,
    int? scheduledPhotos,
    int? uploadedPhotos,
    int? scheduledAudioClips,
    int? uploadedAudioClips,
    bool? isRecordingAudioNow,
  }) {
    return ProctoringCaptureStatus(
      isRunning: isRunning ?? this.isRunning,
      isCameraReady: isCameraReady ?? this.isCameraReady,
      scheduledPhotos: scheduledPhotos ?? this.scheduledPhotos,
      uploadedPhotos: uploadedPhotos ?? this.uploadedPhotos,
      scheduledAudioClips: scheduledAudioClips ?? this.scheduledAudioClips,
      uploadedAudioClips: uploadedAudioClips ?? this.uploadedAudioClips,
      isRecordingAudioNow: isRecordingAudioNow ?? this.isRecordingAudioNow,
    );
  }
}

class ProctoringCaptureService {
  ProctoringCaptureService(this._repository);

  final AssessmentsRepository _repository;
  final AudioRecorder _audioRecorder = AudioRecorder();

  final ValueNotifier<ProctoringCaptureStatus> statusNotifier =
  ValueNotifier<ProctoringCaptureStatus>(ProctoringCaptureStatus.idle);

  CameraController? _cameraController;
  final List<Timer> _scheduledTimers = [];
  final Set<Future<void>> _inFlightUploads = {};

  Completer<void>? _sessionCancelCompleter;
  String? _trackedAttemptId;
  int _attemptUploadedPhotos = 0;
  int _attemptUploadedAudioClips = 0;
  String? _attemptId;
  DateTime? _examStartedAt;
  DateTime? _activeAudioStartedAt;
  int _activeAudioElapsedAtStart = 0;
  int _sessionToken = 0;
  bool _isTakingPhoto = false;
  bool _isRecordingAudio = false;
  bool _isReinitializingCamera = false;
  bool _isDisposed = false;

  /// অপশনাল: Exam UI-তে ছোট লাইভ ক্যামেরা ইন্ডিকেটর দেখাতে চাইলে ব্যবহার করা যাবে।
  CameraController? get cameraController => _cameraController;

  ProctoringCaptureStatus get status => statusNotifier.value;

  int get attemptUploadedPhotos => _attemptUploadedPhotos;

  int get attemptUploadedAudioClips => _attemptUploadedAudioClips;

  /// এক্সাম শুরু হলে কল করুন।
  /// এটি ব্যাকগ্রাউন্ডে ফ্রন্ট ক্যামেরা প্রস্তুত করে এবং র‍্যান্ডম ছবি ও অডিও শিডিউল চালু করে।
  Future<ProctoringSchedule> startSession({
    required String attemptId,
    required int overallDurationSecs,
    DateTime? startedAt,
    int targetPhotoCount = ProctoringScheduleGenerator.defaultPhotoCount,
    int targetAudioClipCount = ProctoringScheduleGenerator.defaultAudioClipCount,
  }) async {
    await stopAndFlush(uploadInProgressAudio: false);

    if (_isDisposed) {
      return ProctoringSchedule.empty;
    }

    if (_trackedAttemptId != attemptId) {
      _trackedAttemptId = attemptId;
      _attemptUploadedPhotos = 0;
      _attemptUploadedAudioClips = 0;
    }

    final token = ++_sessionToken;
    _sessionCancelCompleter = Completer<void>();
    _attemptId = attemptId;
    _examStartedAt = startedAt ?? DateTime.now();

    final schedule = ProctoringScheduleGenerator.generate(
      overallDurationSecs: overallDurationSecs,
      targetPhotoCount: targetPhotoCount,
      targetAudioClipCount: targetAudioClipCount,
    );

    final initWatch = Stopwatch()..start();
    final cameraReady = await _initFrontCamera(token);
    initWatch.stop();
    if (_isSessionStale(token)) {
      return ProctoringSchedule.empty;
    }
    final initDrift = initWatch.elapsed;

    if (!cameraReady) {
      _reportFlagSilently(
        attemptId: attemptId,
        type: 'CAMERA_UNAVAILABLE',
        description:
        'Front camera could not be initialized when starting the proctored session.',
      );
    }

    _updateStatus(
      ProctoringCaptureStatus(
        isRunning: true,
        isCameraReady: cameraReady,
        scheduledPhotos: schedule.photos.length,
        uploadedPhotos: 0,
        scheduledAudioClips: schedule.audioClips.length,
        uploadedAudioClips: 0,
        isRecordingAudioNow: false,
      ),
    );

    _schedulePhotoEvents(schedule.photos, token, initDrift);
    _scheduleAudioEvents(schedule.audioClips, token, initDrift);

    if (kDebugMode) {
      debugPrint(
        '[Proctoring] Started for attempt=$attemptId '
            '(duration=${overallDurationSecs}s, '
            'photos=${schedule.photos.map((e) => e.triggerAtSecs).toList()}, '
            'audio=${schedule.audioClips.map((e) => '${e.startAtSecs}-${e.endAtSecs}s').toList()})',
      );
    }

    return schedule;
  }

  /// এক্সাম submit বা exit করার ঠিক আগে কল করুন।
  /// সব পেন্ডিং টাইমার বাতিল করে, চলমান অডিও নিরাপদে থামিয়ে আপলোড করে (সর্বোচ্চ [flushTimeout] পর্যন্ত)
  /// এবং ক্যামেরা রিলিজ করে।
  Future<void> stopAndFlush({
    bool uploadInProgressAudio = true,
    Duration flushTimeout = const Duration(seconds: 4),
  }) async {
    final activeToken = _sessionToken;
    final activeAttemptId = _attemptId;

    // নতুন কোনো scheduled ইভেন্ট যেন আর ফায়ার না হয়
    _sessionToken++;
    _completeSessionCancel();
    _cancelAllTimers();

    if (_isRecordingAudio) {
      await _finishActiveAudioRecording(
        attemptId: activeAttemptId,
        uploadClip: uploadInProgressAudio,
        ignoreStaleCheck: true,
        token: activeToken,
      );
    }

    if (_inFlightUploads.isNotEmpty) {
      try {
        await Future.wait(_inFlightUploads.toList()).timeout(flushTimeout);
      } catch (_) {
        // আপলোড টাইমআউট হলেও এক্সাম submit/exit কখনো আটকাবে না
      }
    }

    await _disposeCamera();

    _attemptId = null;
    _examStartedAt = null;
    _isTakingPhoto = false;
    _isRecordingAudio = false;
    _isReinitializingCamera = false;

    if (!_isDisposed) {
      _updateStatus(ProctoringCaptureStatus.idle);
    }
  }

  Future<void> dispose() async {
    if (_isDisposed) return;
    _isDisposed = true;
    await stopAndFlush(uploadInProgressAudio: false);
    try {
      await _audioRecorder.dispose();
    } catch (_) {}
    statusNotifier.dispose();
  }

  /// অ্যাপ ব্যাকগ্রাউন্ড থেকে ফোরগ্রাউন্ডে ফিরলে ক্যামেরা ড্রপ হয়ে থাকলে নিরাপদে পুনরায় চালু করে।
  Future<void> handleAppResumed() async {
    if (_isDisposed ||
        !status.isRunning ||
        _attemptId == null ||
        _isReinitializingCamera ||
        _isTakingPhoto) {
      return;
    }

    final controller = _cameraController;
    final isHealthy =
        controller != null &&
        controller.value.isInitialized &&
        !controller.value.hasError;
    if (isHealthy) return;

    _isReinitializingCamera = true;
    final token = _sessionToken;
    try {
      await _disposeCamera();
      if (_isSessionStale(token)) return;

      final ready = await _initFrontCamera(token);
      if (_isSessionStale(token)) return;

      _updateStatus(status.copyWith(isCameraReady: ready));
    } finally {
      _isReinitializingCamera = false;
    }
  }

  // ─── Camera Initialization & Snapshot Capture ───────────────────────────────

  Future<bool> _initFrontCamera(int token) async {
    try {
      final cameras = await availableCameras();
      if (_isSessionStale(token) || cameras.isEmpty) {
        return false;
      }

      final selected = cameras.firstWhere(
            (c) => c.lensDirection == CameraLensDirection.front,
        orElse: () => cameras.first,
      );

      // enableAudio: false অত্যন্ত জরুরি, নাহলে AudioRecorder-এর সাথে মাইক্রোফোন conflict হবে
      final controller = CameraController(
        selected,
        ResolutionPreset.medium,
        enableAudio: false,
        imageFormatGroup: ImageFormatGroup.jpeg,
      );

      await controller.initialize();
      if (_isSessionStale(token)) {
        await controller.dispose();
        return false;
      }

      try {
        await controller.setFlashMode(FlashMode.off);
      } catch (_) {
        // অনেক ডিভাইসের ফ্রন্ট ক্যামেরায় flash API থাকে না
      }

      _cameraController = controller;
      return true;
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[Proctoring] Camera init error: $e');
      }
      return false;
    }
  }

  void _schedulePhotoEvents(
    List<ScheduledPhotoEvent> events,
    int token,
    Duration initDrift,
  ) {
    for (final event in events) {
      final timer = Timer(
        _adjustedDelay(event.triggerAtSecs, initDrift),
        () => unawaited(_captureAndUploadPhoto(event, token)),
      );
      _scheduledTimers.add(timer);
    }
  }

  Future<void> _captureAndUploadPhoto(
      ScheduledPhotoEvent event,
      int token,
      ) async {
    if (_isSessionStale(token) || _isTakingPhoto) return;

    final attemptId = _attemptId;
    final controller = _cameraController;
    if (attemptId == null ||
        controller == null ||
        !controller.value.isInitialized) {
      return;
    }

    _isTakingPhoto = true;
    String? capturedPath;

    try {
      final xFile = await controller.takePicture();
      final path = xFile.path;
      capturedPath = path;

      if (_isSessionStale(token)) {
        await _deleteFileSilently(path);
        return;
      }

      final elapsedSecs = _currentElapsedSecs();
      final uploadFuture = _uploadPhotoFile(
        attemptId: attemptId,
        filePath: path,
        elapsedSecs: elapsedSecs,
        token: token,
      );
      _trackUpload(uploadFuture);
      await uploadFuture;
    } on CameraException catch (e) {
      if (kDebugMode) {
        debugPrint(
          '[Proctoring] Photo #${event.index} CameraException (${e.code}): ${e.description}',
        );
      }
      await _deleteFileSilently(capturedPath);
      if (!_isSessionStale(token)) {
        await _disposeCamera();
        if (!_isSessionStale(token) && !_isDisposed) {
          _updateStatus(status.copyWith(isCameraReady: false));
        }
      }
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[Proctoring] Photo #${event.index} capture failed: $e');
      }
      await _deleteFileSilently(capturedPath);
    } finally {
      _isTakingPhoto = false;
    }
  }

  Future<void> _uploadPhotoFile({
    required String attemptId,
    required String filePath,
    required int elapsedSecs,
    required int token,
  }) async {
    try {
      var uploaded = false;
      for (var attempt = 0; attempt < 2; attempt++) {
        try {
          await _repository.uploadCameraSnapshot(
            attemptId: attemptId,
            filePath: filePath,
            elapsedSecs: elapsedSecs,
          );
          uploaded = true;
          break;
        } catch (e) {
          if (kDebugMode) {
            debugPrint(
              '[Proctoring] Photo upload attempt ${attempt + 1} failed: $e',
            );
          }
          if (attempt == 0) {
            final shouldRetry = await _waitForRetryDelay(token);
            if (!shouldRetry) break;
          }
        }
      }

      if (uploaded) {
        if (attemptId == _trackedAttemptId) {
          _attemptUploadedPhotos++;
        }
        if (!_isSessionStale(token) && !_isDisposed) {
          _updateStatus(
            status.copyWith(uploadedPhotos: status.uploadedPhotos + 1),
          );
        }
      }
    } finally {
      await _deleteFileSilently(filePath);
    }
  }

  // ─── Audio Scheduling, Recording & Upload ───────────────────────────────────

  void _scheduleAudioEvents(
    List<ScheduledAudioEvent> clips,
    int token,
    Duration initDrift,
  ) {
    for (final clip in clips) {
      final startTimer = Timer(
        _adjustedDelay(clip.startAtSecs, initDrift),
        () => unawaited(_startAudioClip(clip, token)),
      );
      _scheduledTimers.add(startTimer);
    }
  }

  Future<void> _startAudioClip(ScheduledAudioEvent clip, int token) async {
    if (_isSessionStale(token) || _isRecordingAudio) return;

    final attemptId = _attemptId;
    if (attemptId == null) return;

    try {
      final hasPermission = await _audioRecorder.hasPermission();
      if (_isSessionStale(token)) return;

      if (!hasPermission) {
        _reportFlagSilently(
          attemptId: attemptId,
          type: 'MICROPHONE_PERMISSION_REVOKED',
          description:
          'Microphone permission was unavailable during scheduled audio capture.',
        );
        return;
      }

      final tempDir = await getTemporaryDirectory();
      if (_isSessionStale(token)) return;

      final filePath =
          '${tempDir.path}${Platform.pathSeparator}tg_audio_${attemptId}_${clip.index}_${DateTime.now().millisecondsSinceEpoch}.m4a';

      await _audioRecorder.start(
        const RecordConfig(
          encoder: AudioEncoder.aacLc,
          bitRate: 128000,
          sampleRate: 44100,
          numChannels: 1,
          autoGain: true,
          echoCancel: true,
          noiseSuppress: true,
          androidConfig: AndroidRecordConfig(
            audioSource: AndroidAudioSource.voiceRecognition,
          ),
        ),
        path: filePath,
      );

      if (_isSessionStale(token)) {
        final abortedPath = await _audioRecorder.stop();
        await _deleteFileSilently(abortedPath ?? filePath);
        return;
      }

      _isRecordingAudio = true;
      _activeAudioStartedAt = DateTime.now();
      _activeAudioElapsedAtStart = _currentElapsedSecs();
      _updateStatus(status.copyWith(isRecordingAudioNow: true));

      final stopTimer = Timer(
        Duration(seconds: clip.durationSecs),
            () => unawaited(
          _finishActiveAudioRecording(
            attemptId: attemptId,
            uploadClip: true,
            ignoreStaleCheck: false,
            token: token,
          ),
        ),
      );
      _scheduledTimers.add(stopTimer);
    } catch (e) {
      _isRecordingAudio = false;
      _activeAudioStartedAt = null;
      if (!_isDisposed) {
        _updateStatus(status.copyWith(isRecordingAudioNow: false));
      }
      if (kDebugMode) {
        debugPrint('[Proctoring] Audio clip #${clip.index} start failed: $e');
      }
    }
  }

  Future<void> _finishActiveAudioRecording({
    required String? attemptId,
    required bool uploadClip,
    required bool ignoreStaleCheck,
    required int token,
  }) async {
    if (!_isRecordingAudio) return;
    if (!ignoreStaleCheck && _isSessionStale(token)) return;

    _isRecordingAudio = false;
    final startedAt = _activeAudioStartedAt;
    final elapsedAtStart = _activeAudioElapsedAtStart;
    _activeAudioStartedAt = null;

    if (!_isDisposed) {
      _updateStatus(status.copyWith(isRecordingAudioNow: false));
    }

    String? recordedPath;
    try {
      recordedPath = await _audioRecorder.stop();
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[Proctoring] Audio recorder stop failed: $e');
      }
      return;
    }

    if (recordedPath == null || recordedPath.isEmpty) return;

    final recordedSecs =
    startedAt != null ? DateTime.now().difference(startedAt).inSeconds : 0;

    // ২ সেকেন্ডের কম হলে বা uploadClip=false হলে ফাইল মুছে স্কিপ করি
    if (!uploadClip || attemptId == null || recordedSecs < 2) {
      await _deleteFileSilently(recordedPath);
      return;
    }

    final uploadFuture = _uploadAudioFile(
      attemptId: attemptId,
      filePath: recordedPath,
      elapsedSecs: elapsedAtStart,
      durationSecs: recordedSecs.clamp(1, 120),
      token: token,
    );
    _trackUpload(uploadFuture);
    if (!ignoreStaleCheck) {
      await uploadFuture;
    }
  }

  Future<void> _uploadAudioFile({
    required String attemptId,
    required String filePath,
    required int elapsedSecs,
    required int durationSecs,
    required int token,
  }) async {
    try {
      var uploaded = false;
      for (var attempt = 0; attempt < 2; attempt++) {
        try {
          await _repository.uploadAudioSnapshot(
            attemptId: attemptId,
            filePath: filePath,
            elapsedSecs: elapsedSecs,
            durationSecs: durationSecs,
          );
          uploaded = true;
          break;
        } catch (e) {
          if (kDebugMode) {
            debugPrint(
              '[Proctoring] Audio upload attempt ${attempt + 1} failed: $e',
            );
          }
          if (attempt == 0) {
            final shouldRetry = await _waitForRetryDelay(token);
            if (!shouldRetry) break;
          }
        }
      }

      if (uploaded) {
        if (attemptId == _trackedAttemptId) {
          _attemptUploadedAudioClips++;
        }
        if (!_isSessionStale(token) && !_isDisposed) {
          _updateStatus(
            status.copyWith(uploadedAudioClips: status.uploadedAudioClips + 1),
          );
        }
      }
    } finally {
      await _deleteFileSilently(filePath);
    }
  }

  // ─── Helpers ────────────────────────────────────────────────────────────────

  Duration _adjustedDelay(int scheduledSecs, Duration initDrift) {
    final raw = Duration(seconds: scheduledSecs) - initDrift;
    return raw.isNegative ? Duration.zero : raw;
  }

  void _completeSessionCancel() {
    final completer = _sessionCancelCompleter;
    if (completer != null && !completer.isCompleted) {
      completer.complete();
    }
  }

  Future<bool> _waitForRetryDelay(int token) async {
    if (_isSessionStale(token)) return false;
    final cancelCompleter = _sessionCancelCompleter;
    if (cancelCompleter != null && !cancelCompleter.isCompleted) {
      await Future.any<void>([
        Future<void>.delayed(const Duration(milliseconds: 1500)),
        cancelCompleter.future,
      ]);
    } else {
      await Future<void>.delayed(const Duration(milliseconds: 1500));
    }
    return !_isSessionStale(token);
  }

  bool _isSessionStale(int token) => _isDisposed || token != _sessionToken;

  int _currentElapsedSecs() {
    final startedAt = _examStartedAt;
    if (startedAt == null) return 0;
    return DateTime.now().difference(startedAt).inSeconds.clamp(0, 86400);
  }

  void _trackUpload(Future<void> future) {
    _inFlightUploads.add(future);
    future.whenComplete(() => _inFlightUploads.remove(future));
  }

  void _cancelAllTimers() {
    for (final timer in _scheduledTimers) {
      timer.cancel();
    }
    _scheduledTimers.clear();
  }

  Future<void> _disposeCamera() async {
    final controller = _cameraController;
    _cameraController = null;
    if (!_isDisposed && status.isCameraReady) {
      _updateStatus(status.copyWith(isCameraReady: false));
    }
    if (controller != null) {
      try {
        await controller.dispose();
      } catch (_) {}
    }
  }

  void _reportFlagSilently({
    required String attemptId,
    required String type,
    required String description,
  }) {
    unawaited(
      _repository
          .reportIntegrityFlag(
        attemptId: attemptId,
        type: type,
        description: description,
      )
          .catchError((_) {}),
    );
  }

  Future<void> _deleteFileSilently(String? path) async {
    if (path == null || path.isEmpty) return;
    try {
      final file = File(path);
      if (await file.exists()) {
        await file.delete();
      }
    } catch (_) {}
  }

  void _updateStatus(ProctoringCaptureStatus next) {
    if (!_isDisposed) {
      statusNotifier.value = next;
    }
  }
}

final proctoringCaptureServiceProvider =
Provider.autoDispose<ProctoringCaptureService>((ref) {
  final repository = ref.watch(assessmentsRepositoryProvider);
  final service = ProctoringCaptureService(repository);
  ref.onDispose(() {
    unawaited(service.dispose());
  });
  return service;
});