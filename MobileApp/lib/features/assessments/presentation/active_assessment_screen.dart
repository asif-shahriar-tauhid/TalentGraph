import 'dart:async';

import 'package:camera/camera.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:talentgraph/core/data/repositories.dart';
import 'package:talentgraph/features/applications/presentation/talent_graph_palette.dart';
import 'package:talentgraph/features/assessments/data/proctoring_capture_service.dart';
import 'package:talentgraph/features/assessments/domain/assessment_models.dart';
import 'package:talentgraph/features/assessments/domain/proctoring_schedule.dart';
import 'package:talentgraph/features/assessments/presentation/assessment_preflight_screen.dart';
import 'package:talentgraph/features/assessments/presentation/assessment_submitted_screen.dart';
import 'package:talentgraph/features/assessments/presentation/assessments_providers.dart';

@immutable
class AssessmentOption {
  const AssessmentOption({
    required this.id,
    required this.labelLetter,
    required this.text,
  });

  final String id;
  final String labelLetter;
  final String text;
}

@immutable
class ActiveAssessmentQuestionData {
  const ActiveAssessmentQuestionData({
    required this.assessmentCode,
    required this.questionRemaining,
    required this.assessmentRemaining,
    required this.isCameraEnabled,
    required this.isVoiceRecordingActive,
    required this.currentQuestionNumber,
    required this.totalQuestions,
    this.maxMarks,
    required this.topicLabel,
    required this.questionTitle,
    required this.scenarioPrompt,
    required this.options,
  });

  final String assessmentCode;
  final Duration questionRemaining;
  final Duration assessmentRemaining;
  final bool isCameraEnabled;
  final bool isVoiceRecordingActive;
  final int currentQuestionNumber;
  final int totalQuestions;
  final double? maxMarks;
  final String topicLabel;
  final String questionTitle;
  final String scenarioPrompt;
  final List<AssessmentOption> options;
}

abstract final class TalentGraphActiveAssessmentSampleData {
  static const ActiveAssessmentQuestionData
  question3 = ActiveAssessmentQuestionData(
    assessmentCode: 'ID: 8820-RAFT',
    questionRemaining: Duration(minutes: 4, seconds: 16),
    assessmentRemaining: Duration(minutes: 32, seconds: 45),
    isCameraEnabled: true,
    isVoiceRecordingActive: true,
    currentQuestionNumber: 3,
    totalQuestions: 7,
    maxMarks: 20,
    topicLabel: 'Distributed Consensus & Raft Log Replication',
    questionTitle: 'State Resolution Post-Partition in Raft Majority Quorum',
    scenarioPrompt:
        'In a Raft consensus cluster consisting of 5 nodes, Node A (Leader) successfully writes entry #104 to its local log and receives network acknowledgments from Node B and Node C before experiencing an unrecoverable network partition that isolates Node A and Node B into a minority partition.',
    options: [
      AssessmentOption(
        id: 'opt-a',
        labelLetter: 'A',
        text:
            'Entry #104 is committed and preserved because Node C already acknowledged receipt to the prior leader before the partition occurred.',
      ),
      AssessmentOption(
        id: 'opt-b',
        labelLetter: 'B',
        text:
            'Entry #104 is committed in the cluster state machine because 3 out of 5 nodes (A, B, C) persisted the entry to disk, meeting the strict quorum threshold (N/2 + 1).',
      ),
      AssessmentOption(
        id: 'opt-c',
        labelLetter: 'C',
        text:
            'Entry #104 is overwritten and discarded by the new majority leader because entry #104 was never committed in the term of the new leader.',
      ),
      AssessmentOption(
        id: 'opt-d',
        labelLetter: 'D',
        text:
            'The majority partition halts log execution and enters an unrecoverable deadlock state until Node A reconnects and syncs term indices.',
      ),
    ],
  );
}

class ActiveAssessmentScreen extends ConsumerStatefulWidget {
  const ActiveAssessmentScreen({
    super.key,
    this.data,
    this.session,
    this.question = TalentGraphActiveAssessmentSampleData.question3,
    this.nextButtonLabel = 'Save & Next Question',
  });

  final AssessmentPreflightData? data;
  final StartedAssessmentSession? session;
  final ActiveAssessmentQuestionData question;
  final String nextButtonLabel;

  @override
  ConsumerState<ActiveAssessmentScreen> createState() =>
      _ActiveAssessmentScreenState();
}

int computeInitialRemainingWindowSecs(
  StartedAssessmentSession sess, {
  DateTime? now,
}) {
  final referenceNow = now ?? DateTime.now();
  final maxDur =
      sess.overallDurationSecs > 0 ? sess.overallDurationSecs : 359999;

  if (sess.remainingWindowSecs != null && sess.remainingWindowSecs! > 0) {
    final rem = sess.remainingWindowSecs!;
    return (rem > maxDur ? maxDur : rem).clamp(0, 359999);
  }

  if (sess.endsAt != null) {
    final serverClockNow = sess.serverNow ?? referenceNow;
    final diffSecs = sess.endsAt!.difference(serverClockNow).inSeconds;
    if (diffSecs <= 0) return 0;
    return (diffSecs > maxDur ? maxDur : diffSecs).clamp(0, 359999);
  }

  if (sess.remainingWindowSecs != null && sess.remainingWindowSecs! <= 0) {
    return 0;
  }

  final elapsedSinceServerStart =
      referenceNow.difference(sess.startedAt).inSeconds;
  final fallback =
      (elapsedSinceServerStart >= 0 &&
              elapsedSinceServerStart < sess.overallDurationSecs)
          ? sess.overallDurationSecs - elapsedSinceServerStart
          : sess.overallDurationSecs;
  return fallback.clamp(0, 359999);
}

class _ActiveAssessmentScreenState extends ConsumerState<ActiveAssessmentScreen>
    with WidgetsBindingObserver {
  static const MethodChannel _lifecycleChannel = MethodChannel(
    'com.groupf.talentgraph/app_lifecycle',
  );

  late DateTime _questionEndsAt;
  late DateTime _assessmentEndsAt;
  late DateTime _questionStartedAt;
  late int _questionSecondsLeft;
  late int _assessmentSecondsLeft;

  Timer? _timer;
  ProviderSubscription<ProctoringCaptureService>? _proctoringSub;
  ProctoringCaptureService? _proctoringService;
  int _currentIndex = 0;
  String? _selectedOptionId;
  final Map<String, String> _savedAnswersByQuestionId = {};
  DateTime? _lastBackgroundFlagAt;

  bool _isDialogOpen = false;
  bool _isSubmittingAction = false;
  String? _submissionErrorMessage;
  bool _pendingSubmissionWasEarlyExit = false;
  bool _pendingSubmissionWasAutoSubmitted = false;
  bool _hasSubmitted = false;
  bool _isWindowLocked = false;
  bool _isAwaitingLockTaskPrompt = false;
  bool _lockTaskDialogSeen = false;
  DateTime? _lockTaskPromptGuardUntil;

  bool get _isLiveSession =>
      widget.session != null && widget.session!.questions.isNotEmpty;

  bool get _isQuestionExpired => _questionSecondsLeft <= 0;

  bool get _isLastQuestion {
    if (!_isLiveSession) return true;
    return _currentIndex >= widget.session!.questions.length - 1;
  }

  ExamQuestionModel? get _currentApiQuestion {
    if (!_isLiveSession) return null;
    if (_currentIndex < 0 ||
        _currentIndex >= widget.session!.questions.length) {
      return null;
    }
    return widget.session!.questions[_currentIndex];
  }

  String _shortCode(String raw, int maxLen) {
    final clean = raw.replaceAll('-', '').toUpperCase();
    return clean.length >= maxLen ? clean.substring(0, maxLen) : clean;
  }

  ActiveAssessmentQuestionData get _currentQuestionData {
    final apiQ = _currentApiQuestion;
    final sess = widget.session;
    if (apiQ == null || sess == null) {
      return widget.question;
    }

    final maxOptMarks = apiQ.options.fold<double>(
      0,
      (prev, o) => (o.marks ?? 0) > prev ? o.marks! : prev,
    );
    final double? resolvedMaxMarks =
        (apiQ.maxMarks != null && apiQ.maxMarks!.isFinite && apiQ.maxMarks! > 0)
            ? apiQ.maxMarks
            : (maxOptMarks > 0 ? maxOptMarks : null);

    return ActiveAssessmentQuestionData(
      assessmentCode: 'ID: #${_shortCode(sess.attemptId, 6)}',
      questionRemaining: Duration(seconds: apiQ.timeLimitSecs),
      assessmentRemaining: Duration(seconds: sess.overallDurationSecs),
      isCameraEnabled: widget.data?.isCameraReady ?? true,
      isVoiceRecordingActive: widget.data?.isMicrophoneReady ?? true,
      currentQuestionNumber: _currentIndex + 1,
      totalQuestions: sess.questions.length,
      maxMarks: resolvedMaxMarks,
      topicLabel: sess.title,
      questionTitle: 'Prompt ${_currentIndex + 1} of ${sess.questions.length}',
      scenarioPrompt: apiQ.text,
      options: List<AssessmentOption>.generate(apiQ.options.length, (i) {
        final opt = apiQ.options[i];
        return AssessmentOption(
          id: opt.id,
          labelLetter: String.fromCharCode(65 + i),
          text: opt.text,
        );
      }),
    );
  }

  String get _effectiveNextButtonLabel {
    if (!_isLiveSession) return widget.nextButtonLabel;
    return _isLastQuestion
        ? 'Save & Submit Assessment'
        : 'Save & Next Question';
  }

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    final now = DateTime.now();
    _questionStartedAt = now;

    final currentQ = _currentQuestionData;

    if (_isLiveSession) {
      final sess = widget.session!;
      final remainingSecs = computeInitialRemainingWindowSecs(sess, now: now);
      _assessmentEndsAt = now.add(Duration(seconds: remainingSecs));
      _assessmentSecondsLeft = remainingSecs.clamp(0, 359999);

      final rawQuestionEndsAt = now.add(currentQ.questionRemaining);
      _questionEndsAt =
          rawQuestionEndsAt.isAfter(_assessmentEndsAt)
              ? _assessmentEndsAt
              : rawQuestionEndsAt;
      _questionSecondsLeft = _remainingSecondsUntil(_questionEndsAt, now);

      if (_assessmentSecondsLeft <= 0) {
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (mounted && !_hasSubmitted) {
            unawaited(
              _finalizeAndNavigate(wasEarlyExit: false, wasAutoSubmitted: true),
            );
          }
        });
        return;
      }

      _proctoringSub = ref.listenManual<ProctoringCaptureService>(
        proctoringCaptureServiceProvider,
        (_, __) {},
        fireImmediately: true,
      );
      final proctoring = _proctoringSub!.read();
      _proctoringService = proctoring;
      unawaited(
        proctoring.startSession(
          attemptId: sess.attemptId,
          overallDurationSecs: remainingSecs,
          startedAt: sess.startedAt,
        ),
      );
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted && _isLiveSession && !_hasSubmitted) {
          unawaited(_enterAssessmentLock());
        }
      });
    } else {
      _assessmentEndsAt = now.add(currentQ.assessmentRemaining);
      _assessmentSecondsLeft = currentQ.assessmentRemaining.inSeconds.clamp(
        0,
        359999,
      );
      final rawQuestionEndsAt = now.add(currentQ.questionRemaining);
      _questionEndsAt =
          rawQuestionEndsAt.isAfter(_assessmentEndsAt)
              ? _assessmentEndsAt
              : rawQuestionEndsAt;
      _questionSecondsLeft = _remainingSecondsUntil(_questionEndsAt, now);
    }

    _startTimers();
  }

  Future<void> _enterAssessmentLock() async {
    if (!mounted || _hasSubmitted || _isWindowLocked) return;
    _isWindowLocked = true;
    _isAwaitingLockTaskPrompt = true;
    _lockTaskDialogSeen = false;
    _lockTaskPromptGuardUntil = DateTime.now().add(const Duration(seconds: 8));

    try {
      await SystemChrome.setEnabledSystemUIMode(SystemUiMode.immersiveSticky);
    } on MissingPluginException {
      // Safe no-op in widget tests or unsupported platforms.
    } catch (_) {}

    try {
      await _lifecycleChannel.invokeMethod<bool>('startLockTask');
    } on MissingPluginException {
      // Safe no-op in widget tests or non-Android platforms.
    } catch (_) {}
  }

  Future<void> _exitAssessmentLock() async {
    final wasLocked = _isWindowLocked;
    _isWindowLocked = false;
    _isAwaitingLockTaskPrompt = false;
    _lockTaskDialogSeen = false;
    _lockTaskPromptGuardUntil = null;
    if (!wasLocked) return;

    try {
      await _lifecycleChannel.invokeMethod<bool>('stopLockTask');
    } on MissingPluginException {
      // Safe no-op in widget tests or non-Android platforms.
    } catch (_) {}

    try {
      await SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge);
    } on MissingPluginException {
      // Safe no-op in widget tests or unsupported platforms.
    } catch (_) {}
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      _isAwaitingLockTaskPrompt = false;
      _lockTaskDialogSeen = false;
      _lockTaskPromptGuardUntil = null;
      _syncTimers();
      if (_isLiveSession && !_hasSubmitted && _proctoringService != null) {
        unawaited(_proctoringService!.handleAppResumed());
      }
      return;
    }

    if ((state == AppLifecycleState.paused ||
            state == AppLifecycleState.inactive) &&
        _isLiveSession &&
        !_hasSubmitted &&
        !_isDialogOpen) {
      final now = DateTime.now();
      if (state == AppLifecycleState.inactive && _isAwaitingLockTaskPrompt) {
        final withinGrace =
            _lockTaskPromptGuardUntil != null &&
            now.isBefore(_lockTaskPromptGuardUntil!);
        if (_lockTaskDialogSeen || withinGrace) {
          _lockTaskDialogSeen = true;
          return;
        }
        _isAwaitingLockTaskPrompt = false;
        _lockTaskPromptGuardUntil = null;
      }

      if (_lastBackgroundFlagAt == null ||
          now.difference(_lastBackgroundFlagAt!).inSeconds >= 10) {
        _lastBackgroundFlagAt = now;
        unawaited(
          ref
              .read(assessmentsRepositoryProvider)
              .reportIntegrityFlag(
                attemptId: widget.session!.attemptId,
                type: 'TAB_OR_APP_SWITCH',
                description:
                    'Candidate backgrounded or switched away from the active mobile assessment.',
              )
              .catchError((_) {}),
        );
      }
    }
  }

  void _startTimers() {
    _timer?.cancel();
    _timer = Timer.periodic(const Duration(milliseconds: 500), (_) {
      _syncTimers();
    });
  }

  int _remainingSecondsUntil(DateTime target, DateTime now) {
    final diffMs = target.difference(now).inMilliseconds;
    if (diffMs <= 0) return 0;
    return (diffMs / 1000).ceil().clamp(0, 359999);
  }

  void _syncTimers() {
    if (!mounted || _hasSubmitted) {
      _timer?.cancel();
      return;
    }

    final now = DateTime.now();
    final nextAssessment = _remainingSecondsUntil(_assessmentEndsAt, now);
    final rawNextQuestion = _remainingSecondsUntil(_questionEndsAt, now);
    final nextQuestion =
        rawNextQuestion > nextAssessment ? nextAssessment : rawNextQuestion;

    if (nextAssessment <= 0) {
      _timer?.cancel();
      if (_questionSecondsLeft != 0 || _assessmentSecondsLeft != 0) {
        setState(() {
          _questionSecondsLeft = 0;
          _assessmentSecondsLeft = 0;
        });
      }
      unawaited(
        _finalizeAndNavigate(wasEarlyExit: false, wasAutoSubmitted: true),
      );
      return;
    }

    if (nextQuestion != _questionSecondsLeft ||
        nextAssessment != _assessmentSecondsLeft) {
      setState(() {
        _questionSecondsLeft = nextQuestion;
        _assessmentSecondsLeft = nextAssessment;
      });
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _timer?.cancel();
    unawaited(_exitAssessmentLock());
    _proctoringSub?.close();
    _proctoringSub = null;
    _proctoringService = null;
    super.dispose();
  }

  String _formatMmSs(int totalSeconds) {
    final safe = totalSeconds.clamp(0, 359999);
    final minutes = (safe ~/ 60).toString().padLeft(2, '0');
    final seconds = (safe % 60).toString().padLeft(2, '0');
    return '$minutes:$seconds';
  }

  AssessmentOption? get _selectedOption {
    if (_selectedOptionId == null) return null;
    for (final option in _currentQuestionData.options) {
      if (option.id == _selectedOptionId) return option;
    }
    return null;
  }

  String _extractErrorMessage(Object error) {
    if (error is DioException) {
      final data = error.response?.data;
      if (data is Map && data['message'] is String) {
        return data['message'] as String;
      }
      if (error.message != null && error.message!.isNotEmpty) {
        return error.message!;
      }
    }
    return error.toString();
  }

  Future<void> _persistCurrentSelectionIfNeeded() async {
    final apiQ = _currentApiQuestion;
    final sess = widget.session;
    final selectedId = _selectedOptionId;
    if (apiQ == null || sess == null || selectedId == null) return;
    if (_savedAnswersByQuestionId[apiQ.id] == selectedId) return;

    final maxAllowed = apiQ.timeLimitSecs > 0 ? apiQ.timeLimitSecs : 3600;
    final timeTaken = DateTime.now()
        .difference(_questionStartedAt)
        .inSeconds
        .clamp(1, maxAllowed);

    await ref
        .read(assessmentsRepositoryProvider)
        .submitAnswer(
          attemptId: sess.attemptId,
          questionId: apiQ.id,
          selectedOptionId: selectedId,
          timeTakenSecs: timeTaken,
        );
    _savedAnswersByQuestionId[apiQ.id] = selectedId;
  }

  AssessmentSubmittedData _buildSubmittedData({
    FinalizedAssessmentSummary? summary,
    required bool wasEarlyExit,
    bool wasAutoSubmitted = false,
  }) {
    if (summary == null) {
      return TalentGraphSubmittedSampleData.sample;
    }

    final utc = summary.completedAt.toUtc();
    final formattedUtc =
        '${utc.year}-${utc.month.toString().padLeft(2, '0')}-${utc.day.toString().padLeft(2, '0')} · '
        '${utc.hour.toString().padLeft(2, '0')}:${utc.minute.toString().padLeft(2, '0')} UTC';

    return AssessmentSubmittedData(
      assessmentId: summary.attemptId,
      bannerTitle:
          wasEarlyExit
              ? 'Assessment Ended Early'
              : wasAutoSubmitted
              ? 'Assessment Auto-Submitted'
              : 'Assessment Submitted',
      bannerSubtitle:
          wasEarlyExit
              ? 'Your early exit was recorded and your answered prompts were sealed.'
              : wasAutoSubmitted
              ? 'The scheduled assessment window closed and your saved responses were submitted automatically.'
              : 'Your assessment submission has been successfully received.',
      companyName: widget.data?.companyName ?? 'TalentGraph Organization',
      isCompanyVerified: widget.data?.isVerifiedOrg ?? true,
      roleTitle:
          widget.data?.roleTitle ??
          widget.session?.title ??
          'Technical Assessment',
      submittedAtLabel: formattedUtc,
      stages: [
        const SubmissionStageItem(
          stepNumber: 1,
          title: 'Submission Received',
          statusLabel: 'Completed',
          state: SubmissionStageState.completed,
        ),
        const SubmissionStageItem(
          stepNumber: 2,
          title: 'Integrity Review',
          statusLabel: 'Queued',
          state: SubmissionStageState.queued,
        ),
        SubmissionStageItem(
          stepNumber: 3,
          title: 'Result Release',
          statusLabel: summary.isScorePublished ? 'Published' : 'Pending',
          state:
              summary.isScorePublished
                  ? SubmissionStageState.completed
                  : SubmissionStageState.pending,
        ),
      ],
      processingNotice:
          'Your submission is being processed. You will be notified when the recruiting team publishes your score.',
      receiptTitle: 'Submission Receipt & Technical Details',
      receiptDetails: [
        SubmissionReceiptDetail(
          label: 'Receipt Reference',
          value: 'ATT-${_shortCode(summary.attemptId, 8)}',
        ),
        SubmissionReceiptDetail(
          label: 'Prompts Answered',
          value:
              '${summary.answeredCount} of ${summary.totalQuestions} Submitted',
        ),
        SubmissionReceiptDetail(
          label: 'Application Status',
          value: summary.applicationStatus,
        ),
        SubmissionReceiptDetail(
          label: 'Submission Mode',
          value:
              wasEarlyExit
                  ? 'Early Exit (Sealed)'
                  : wasAutoSubmitted
                  ? 'Auto-Submitted (Window Closed)'
                  : 'Standard Completion',
        ),
      ],
    );
  }

  Future<void> _finalizeAndNavigate({
    required bool wasEarlyExit,
    required bool wasAutoSubmitted,
  }) async {
    if (_hasSubmitted || !mounted) return;
    _hasSubmitted = true;
    _timer?.cancel();
    if (_submissionErrorMessage != null) {
      setState(() => _submissionErrorMessage = null);
    }

    if (_isDialogOpen) {
      _isDialogOpen = false;
      Navigator.of(context, rootNavigator: true).pop();
    }

    FinalizedAssessmentSummary? summary;

    if (_isLiveSession) {
      final sess = widget.session!;
      final repo = ref.read(assessmentsRepositoryProvider);

      if (_proctoringService != null) {
        await _proctoringService!.stopAndFlush(
          uploadInProgressAudio: true,
          flushTimeout: const Duration(seconds: 8),
        );
      }

      try {
        await _persistCurrentSelectionIfNeeded();
      } catch (_) {
        // Best-effort save before finalization.
      }

      try {
        summary =
            wasEarlyExit
                ? await repo.exitAssessment(sess.attemptId)
                : await repo.submitAssessment(sess.attemptId);
      } catch (e) {
        final isForbiddenWindowClosed =
            e is DioException && e.response?.statusCode == 403;
        if (!isForbiddenWindowClosed) {
          // Honest failure handling: the server has NOT confirmed this
          // submission, so never fake a receipt or navigate away (this
          // includes auto-submit expiry). Reset the guard, surface a
          // persistent retry banner, and resume timers/proctoring only
          // when assessment time genuinely remains.
          if (!mounted) {
            _hasSubmitted = false;
            return;
          }
          final remainingSecs = _remainingSecondsUntil(
            _assessmentEndsAt,
            DateTime.now(),
          );
          setState(() {
            _hasSubmitted = false;
            _pendingSubmissionWasEarlyExit = wasEarlyExit;
            _pendingSubmissionWasAutoSubmitted = wasAutoSubmitted;
            _submissionErrorMessage =
                'Your submission could not be sent (${_extractErrorMessage(e)}). '
                'Your attempt is still pending upload — check your connection and try again.';
          });
          if (remainingSecs > 0) {
            _startTimers();
            if (_proctoringService != null) {
              final remainingPhotos = (ProctoringScheduleGenerator
                          .defaultPhotoCount -
                      _proctoringService!.attemptUploadedPhotos)
                  .clamp(0, ProctoringScheduleGenerator.defaultPhotoCount);
              final remainingAudio = (ProctoringScheduleGenerator
                          .defaultAudioClipCount -
                      _proctoringService!.attemptUploadedAudioClips)
                  .clamp(0, ProctoringScheduleGenerator.defaultAudioClipCount);
              unawaited(
                _proctoringService!.startSession(
                  attemptId: sess.attemptId,
                  overallDurationSecs: remainingSecs,
                  startedAt: sess.startedAt,
                  targetPhotoCount: remainingPhotos,
                  targetAudioClipCount: remainingAudio,
                ),
              );
            }
          }
          ScaffoldMessenger.of(context)
            ..hideCurrentSnackBar()
            ..showSnackBar(
              SnackBar(
                content: Text('Submission failed: ${_extractErrorMessage(e)}'),
              ),
            );
          return;
        }
        // Only a 403 ("window closed") may synthesize the finalized
        // summary locally — the server has definitively closed the
        // attempt window, so transitioning is not a fake receipt.
        summary = FinalizedAssessmentSummary(
          attemptId: sess.attemptId,
          applicationId: sess.applicationId,
          status: 'COMPLETED',
          applicationStatus: 'UNDER_REVIEW',
          completedAt: DateTime.now(),
          answeredCount: _savedAnswersByQuestionId.length,
          totalQuestions: sess.questions.length,
          isScorePublished: false,
          exitedEarly: wasEarlyExit,
        );
      }

      ref.invalidate(candidateAssessmentsProvider);
    }

    await _exitAssessmentLock();

    if (!mounted) return;
    final submittedData = _buildSubmittedData(
      summary: summary,
      wasEarlyExit: wasEarlyExit,
      wasAutoSubmitted: wasAutoSubmitted,
    );

    await Navigator.of(context).pushReplacement(
      MaterialPageRoute<void>(
        builder: (_) => AssessmentSubmittedScreen(data: submittedData),
      ),
    );
  }

  Future<void> _retrySubmission() async {
    if (_isSubmittingAction ||
        _hasSubmitted ||
        _submissionErrorMessage == null) {
      return;
    }
    setState(() => _isSubmittingAction = true);
    await _finalizeAndNavigate(
      wasEarlyExit: _pendingSubmissionWasEarlyExit,
      wasAutoSubmitted: _pendingSubmissionWasAutoSubmitted,
    );
    if (mounted && !_hasSubmitted) {
      setState(() => _isSubmittingAction = false);
    }
  }

  Future<void> _showEarlySubmitDialog() async {
    if (_isDialogOpen || _hasSubmitted || _isSubmittingAction) return;

    final palette = TalentGraphPalette.of(context);
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final dangerColor =
        isDark ? const Color(0xFFF87171) : const Color(0xFFDC2626);

    _isDialogOpen = true;
    bool? shouldExit;
    try {
      shouldExit = await showDialog<bool>(
        context: context,
        barrierDismissible: false,
        builder: (dialogContext) {
          return AlertDialog(
            backgroundColor: palette.surface,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(14),
              side: BorderSide(color: palette.subtleBorder, width: 1),
            ),
            titlePadding: const EdgeInsets.fromLTRB(20, 20, 20, 8),
            contentPadding: const EdgeInsets.fromLTRB(20, 4, 20, 16),
            actionsPadding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
            title: Row(
              children: [
                Icon(Icons.warning_amber_rounded, size: 20, color: dangerColor),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'Early Submit & Exit?',
                    style: TextStyle(
                      color: palette.textPrimary,
                      fontSize: 16.5,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
              ],
            ),
            content: Text(
              'You still have ${_formatMmSs(_assessmentSecondsLeft)} remaining on this assessment. Once you exit early, your current responses will be finalized and you cannot resume.',
              style: TextStyle(
                color: palette.textSecondary,
                fontSize: 13,
                height: 1.45,
              ),
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.of(dialogContext).pop(false),
                child: Text(
                  'Continue',
                  style: TextStyle(
                    color: palette.textSecondary,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
              FilledButton(
                style: FilledButton.styleFrom(
                  backgroundColor: dangerColor,
                  foregroundColor: Colors.white,
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(8),
                  ),
                ),
                onPressed: () => Navigator.of(dialogContext).pop(true),
                child: const Text(
                  'Confirm Early Submit',
                  style: TextStyle(fontWeight: FontWeight.w600),
                ),
              ),
            ],
          );
        },
      );
    } finally {
      _isDialogOpen = false;
    }

    if (shouldExit == true && mounted) {
      setState(() => _isSubmittingAction = true);
      await _finalizeAndNavigate(wasEarlyExit: true, wasAutoSubmitted: false);
      if (mounted && !_hasSubmitted) {
        setState(() => _isSubmittingAction = false);
      }
    }
  }

  void _advanceToNextQuestion() {
    final now = DateTime.now();
    setState(() {
      _isSubmittingAction = false;
      _currentIndex++;
      _selectedOptionId = null;
      _questionStartedAt = now;
      final nextQ = _currentQuestionData;
      final rawNextEnd = now.add(nextQ.questionRemaining);
      _questionEndsAt =
          rawNextEnd.isAfter(_assessmentEndsAt)
              ? _assessmentEndsAt
              : rawNextEnd;
      _questionSecondsLeft = _remainingSecondsUntil(_questionEndsAt, now);
    });
  }

  Future<void> _handleSaveAndNext() async {
    if (_isDialogOpen || _hasSubmitted || _isSubmittingAction) return;

    final palette = TalentGraphPalette.of(context);
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final selected = _selectedOption;

    if (selected == null && !_isQuestionExpired) {
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(
          SnackBar(
            content: Text(
              'Please select an option before continuing.',
              style: TextStyle(
                color: palette.textPrimary,
                fontSize: 13,
                fontWeight: FontWeight.w500,
              ),
            ),
            behavior: SnackBarBehavior.floating,
            backgroundColor: palette.surfaceElevated,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(10),
              side: BorderSide(color: palette.border, width: 1),
            ),
            duration: const Duration(seconds: 2),
          ),
        );
      return;
    }

    // Intermediate question in live session: save answer and advance immediately.
    if (_isLiveSession && !_isLastQuestion) {
      setState(() => _isSubmittingAction = true);
      try {
        await _persistCurrentSelectionIfNeeded();
        if (!mounted) return;

        _advanceToNextQuestion();
      } on DioException catch (e) {
        if (!mounted) return;
        if (e.response?.statusCode == 409) {
          // Idempotent "already answered": the server already recorded
          // this selection, so confirm it locally and advance instead
          // of trapping the candidate on the current question.
          final apiQuestion = _currentApiQuestion;
          final selectedOptionId = _selectedOptionId;
          if (apiQuestion != null && selectedOptionId != null) {
            _savedAnswersByQuestionId[apiQuestion.id] = selectedOptionId;
          }
          _advanceToNextQuestion();
          return;
        }
        if (e.response?.statusCode == 403) {
          setState(() => _isSubmittingAction = false);
          await _finalizeAndNavigate(
            wasEarlyExit: false,
            wasAutoSubmitted: true,
          );
          return;
        }
        setState(() => _isSubmittingAction = false);
        ScaffoldMessenger.of(context)
          ..hideCurrentSnackBar()
          ..showSnackBar(
            SnackBar(
              content: Text(
                'Failed to save answer: ${_extractErrorMessage(e)}',
              ),
            ),
          );
      } catch (e) {
        if (!mounted) return;
        setState(() => _isSubmittingAction = false);
        ScaffoldMessenger.of(context)
          ..hideCurrentSnackBar()
          ..showSnackBar(
            SnackBar(
              content: Text(
                'Failed to save answer: ${_extractErrorMessage(e)}',
              ),
            ),
          );
      }
      return;
    }

    // Final question (or sample mode): confirm and finalize assessment.
    final dialogTitle =
        _isLiveSession ? 'Submit Final Assessment?' : 'Submit Demo Answer?';
    final dialogMessage =
        selected != null
            ? (_isLiveSession
                ? 'You selected Option ${selected.labelLetter}. Submit your assessment now? You cannot change answers after submission.'
                : 'You selected Option ${selected.labelLetter}. Submit this demo assessment now?')
            : 'Time for this question expired with no option selected. Submit your assessment now?';

    _isDialogOpen = true;
    bool? confirmed;
    try {
      confirmed = await showDialog<bool>(
        context: context,
        builder: (dialogContext) {
          return AlertDialog(
            backgroundColor: palette.surface,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(14),
              side: BorderSide(color: palette.subtleBorder, width: 1),
            ),
            titlePadding: const EdgeInsets.fromLTRB(20, 20, 20, 8),
            contentPadding: const EdgeInsets.fromLTRB(20, 4, 20, 16),
            actionsPadding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
            title: Text(
              dialogTitle,
              style: TextStyle(
                color: palette.textPrimary,
                fontSize: 16.5,
                fontWeight: FontWeight.w700,
              ),
            ),
            content: Text(
              dialogMessage,
              style: TextStyle(
                color: palette.textSecondary,
                fontSize: 13,
                height: 1.45,
              ),
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.of(dialogContext).pop(false),
                child: Text(
                  'Review',
                  style: TextStyle(
                    color: palette.textSecondary,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
              FilledButton(
                style: FilledButton.styleFrom(
                  backgroundColor: palette.accent,
                  foregroundColor:
                      isDark ? const Color(0xFF14110F) : Colors.white,
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(8),
                  ),
                ),
                onPressed: () => Navigator.of(dialogContext).pop(true),
                child: const Text(
                  'Submit Assessment',
                  style: TextStyle(fontWeight: FontWeight.w700),
                ),
              ),
            ],
          );
        },
      );
    } finally {
      _isDialogOpen = false;
    }

    if (confirmed == true && mounted) {
      setState(() => _isSubmittingAction = true);
      await _finalizeAndNavigate(wasEarlyExit: false, wasAutoSubmitted: false);
      if (mounted && !_hasSubmitted) {
        setState(() => _isSubmittingAction = false);
      }
    }
  }

  Widget _buildProctoringBar(
    ActiveAssessmentQuestionData q,
    TalentGraphPalette palette,
  ) {
    final proctoring = _proctoringService;
    if (!_isLiveSession || proctoring == null) {
      return _ProctoringStatusBar(
        isCameraEnabled: q.isCameraEnabled,
        isVoiceRecordingActive: q.isVoiceRecordingActive,
        palette: palette,
      );
    }

    return ValueListenableBuilder<ProctoringCaptureStatus>(
      valueListenable: proctoring.statusNotifier,
      builder: (context, status, _) {
        final controller = proctoring.cameraController;
        final showCameraPreview =
            status.isRunning &&
            status.isCameraReady &&
            controller != null &&
            controller.value.isInitialized &&
            !controller.value.hasError;
        return _ProctoringStatusBar(
          isCameraEnabled:
              status.isRunning ? status.isCameraReady : q.isCameraEnabled,
          isVoiceRecordingActive:
              status.isRunning ? status.isRecordingAudioNow : false,
          isCameraReady: showCameraPreview,
          cameraController: showCameraPreview ? controller : null,
          palette: palette,
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final palette = TalentGraphPalette.of(context);
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final q = _currentQuestionData;
    final warningRed =
        isDark ? const Color(0xFFF87171) : const Color(0xFFDC2626);
    final optionsLocked = _isQuestionExpired || _isSubmittingAction;

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (didPop) return;
        _showEarlySubmitDialog();
      },
      child: Scaffold(
        backgroundColor: palette.background,
        body: SafeArea(
          bottom: false,
          child: Column(
            children: [
              _AssessmentTopHeader(
                assessmentCode: q.assessmentCode,
                palette: palette,
              ),
              Expanded(
                child: Align(
                  alignment: Alignment.topCenter,
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 720),
                    child: ListView(
                      physics: const AlwaysScrollableScrollPhysics(
                        parent: BouncingScrollPhysics(),
                      ),
                      padding: const EdgeInsets.fromLTRB(16, 14, 16, 24),
                      children: [
                        _AssessmentTimersRow(
                          questionTimeText: _formatMmSs(_questionSecondsLeft),
                          assessmentTimeText: _formatMmSs(
                            _assessmentSecondsLeft,
                          ),
                          isQuestionLow: _questionSecondsLeft <= 60,
                          isAssessmentLow: _assessmentSecondsLeft <= 300,
                          palette: palette,
                          isDark: isDark,
                        ),
                        const SizedBox(height: 12),
                        if (_submissionErrorMessage != null) ...[
                          _SubmissionRetryBanner(
                            message: _submissionErrorMessage!,
                            onRetry: _retrySubmission,
                            isRetrying: _isSubmittingAction,
                            palette: palette,
                            isDark: isDark,
                          ),
                          const SizedBox(height: 12),
                        ],
                        _buildProctoringBar(q, palette),
                        const SizedBox(height: 12),
                        Divider(
                          height: 1,
                          thickness: 1,
                          color: palette.subtleBorder,
                        ),
                        const SizedBox(height: 14),
                        _QuestionProgressHeader(
                          currentNumber: q.currentQuestionNumber,
                          totalQuestions: q.totalQuestions,
                          maxMarks: q.maxMarks,
                          palette: palette,
                        ),
                        const SizedBox(height: 10),
                        _SegmentedQuestionProgressBar(
                          currentStep: q.currentQuestionNumber,
                          totalSteps: q.totalQuestions,
                          palette: palette,
                        ),
                        const SizedBox(height: 12),
                        Align(
                          alignment: Alignment.centerLeft,
                          child: Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 10,
                              vertical: 5,
                            ),
                            decoration: BoxDecoration(
                              color: palette.surfaceElevated,
                              borderRadius: BorderRadius.circular(6),
                              border: Border.all(
                                color: palette.border,
                                width: 1,
                              ),
                            ),
                            child: Text(
                              q.topicLabel,
                              style: TextStyle(
                                color: palette.textMuted,
                                fontSize: 11.5,
                                fontWeight: FontWeight.w500,
                              ),
                            ),
                          ),
                        ),
                        const SizedBox(height: 14),
                        _QuestionPromptCard(
                          title: q.questionTitle,
                          scenarioPrompt: q.scenarioPrompt,
                          palette: palette,
                        ),
                        if (_isQuestionExpired) ...[
                          const SizedBox(height: 12),
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 12,
                              vertical: 10,
                            ),
                            decoration: BoxDecoration(
                              color: warningRed.withAlpha(isDark ? 28 : 18),
                              borderRadius: BorderRadius.circular(10),
                              border: Border.all(
                                color: warningRed.withAlpha(isDark ? 110 : 90),
                                width: 1,
                              ),
                            ),
                            child: Row(
                              children: [
                                Icon(
                                  Icons.lock_clock_outlined,
                                  size: 16,
                                  color: warningRed,
                                ),
                                const SizedBox(width: 8),
                                Expanded(
                                  child: Text(
                                    'Question time expired. Options are locked — proceed to continue.',
                                    style: TextStyle(
                                      color: warningRed,
                                      fontSize: 12,
                                      fontWeight: FontWeight.w600,
                                      height: 1.35,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                        const SizedBox(height: 14),
                        for (var i = 0; i < q.options.length; i++) ...[
                          if (i > 0) const SizedBox(height: 10),
                          _AssessmentOptionCard(
                            option: q.options[i],
                            isSelected: _selectedOptionId == q.options[i].id,
                            isLocked: optionsLocked,
                            onTap: () {
                              if (optionsLocked) return;
                              setState(() {
                                _selectedOptionId = q.options[i].id;
                              });
                            },
                            palette: palette,
                            isDark: isDark,
                          ),
                        ],
                      ],
                    ),
                  ),
                ),
              ),
              _AssessmentBottomActionBar(
                nextButtonLabel: _effectiveNextButtonLabel,
                isSubmitting: _isSubmittingAction,
                onEarlySubmit: _showEarlySubmitDialog,
                onSaveAndNext: _handleSaveAndNext,
                palette: palette,
                isDark: isDark,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _AssessmentTopHeader extends StatelessWidget {
  const _AssessmentTopHeader({
    required this.assessmentCode,
    required this.palette,
  });

  final String assessmentCode;
  final TalentGraphPalette palette;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
      decoration: BoxDecoration(
        color: palette.background,
        border: Border(
          bottom: BorderSide(color: palette.subtleBorder, width: 1),
        ),
      ),
      child: Row(
        children: [
          Expanded(
            child: Text(
              'TECHNICAL ASSESSMENT',
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                color: palette.textMuted,
                fontSize: 11.5,
                fontWeight: FontWeight.w700,
                letterSpacing: 0.7,
              ),
            ),
          ),
          const SizedBox(width: 8),
          Text(
            assessmentCode,
            style: TextStyle(
              color: palette.textMuted,
              fontSize: 11.5,
              fontWeight: FontWeight.w500,
              letterSpacing: 0.4,
            ),
          ),
        ],
      ),
    );
  }
}

class _SubmissionRetryBanner extends StatelessWidget {
  const _SubmissionRetryBanner({
    required this.message,
    required this.onRetry,
    required this.isRetrying,
    required this.palette,
    required this.isDark,
  });

  final String message;
  final VoidCallback onRetry;
  final bool isRetrying;
  final TalentGraphPalette palette;
  final bool isDark;

  @override
  Widget build(BuildContext context) {
    final errorColor =
        isDark ? const Color(0xFFF87171) : const Color(0xFFDC2626);

    return Container(
      key: const ValueKey<String>('submission-retry-banner'),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: errorColor.withAlpha(isDark ? 28 : 18),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: errorColor.withAlpha(isDark ? 110 : 90)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(Icons.cloud_off_outlined, size: 18, color: errorColor),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  'Submission pending upload',
                  style: TextStyle(
                    color: palette.textPrimary,
                    fontSize: 13.5,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          Text(
            message,
            style: TextStyle(
              color: palette.textSecondary,
              fontSize: 12.5,
              height: 1.4,
            ),
          ),
          const SizedBox(height: 10),
          Align(
            alignment: Alignment.centerRight,
            child: FilledButton(
              onPressed: isRetrying ? null : onRetry,
              style: FilledButton.styleFrom(backgroundColor: palette.accent),
              child: const Text('Retry Submission'),
            ),
          ),
        ],
      ),
    );
  }
}

class _AssessmentTimersRow extends StatelessWidget {
  const _AssessmentTimersRow({
    required this.questionTimeText,
    required this.assessmentTimeText,
    required this.isQuestionLow,
    required this.isAssessmentLow,
    required this.palette,
    required this.isDark,
  });

  final String questionTimeText;
  final String assessmentTimeText;
  final bool isQuestionLow;
  final bool isAssessmentLow;
  final TalentGraphPalette palette;
  final bool isDark;

  @override
  Widget build(BuildContext context) {
    final warningRed =
        isDark ? const Color(0xFFF87171) : const Color(0xFFDC2626);

    return Row(
      children: [
        Expanded(
          child: _TimerBox(
            icon: Icons.timer_outlined,
            iconColor: isQuestionLow ? warningRed : palette.accent,
            timeColor: isQuestionLow ? warningRed : palette.textPrimary,
            label: 'QUESTION TIME',
            timeText: questionTimeText,
            palette: palette,
          ),
        ),
        const SizedBox(width: 10),
        Expanded(
          child: _TimerBox(
            icon: Icons.hourglass_bottom_rounded,
            iconColor: isAssessmentLow ? warningRed : palette.textSecondary,
            timeColor: isAssessmentLow ? warningRed : palette.textPrimary,
            label: 'ASSESSMENT TIME',
            timeText: assessmentTimeText,
            palette: palette,
          ),
        ),
      ],
    );
  }
}

class _TimerBox extends StatelessWidget {
  const _TimerBox({
    required this.icon,
    required this.iconColor,
    required this.timeColor,
    required this.label,
    required this.timeText,
    required this.palette,
  });

  final IconData icon;
  final Color iconColor;
  final Color timeColor;
  final String label;
  final String timeText;
  final TalentGraphPalette palette;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      decoration: BoxDecoration(
        color: palette.surface,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: palette.subtleBorder, width: 1),
      ),
      child: Row(
        children: [
          Icon(icon, size: 17, color: iconColor),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    color: palette.textMuted,
                    fontSize: 9.5,
                    fontWeight: FontWeight.w700,
                    letterSpacing: 0.5,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  timeText,
                  style: TextStyle(
                    color: timeColor,
                    fontSize: 16,
                    fontWeight: FontWeight.w700,
                    fontFeatures: const [FontFeature.tabularFigures()],
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _ProctoringStatusBar extends StatelessWidget {
  const _ProctoringStatusBar({
    required this.isCameraEnabled,
    required this.isVoiceRecordingActive,
    required this.palette,
    this.isCameraReady = false,
    this.cameraController,
  });

  final bool isCameraEnabled;
  final bool isVoiceRecordingActive;
  final TalentGraphPalette palette;
  final bool isCameraReady;
  final CameraController? cameraController;

  Widget _buildMiniCameraPreview(CameraController controller) {
    try {
      if (!controller.value.isInitialized || controller.value.hasError) {
        return const SizedBox.shrink();
      }
      final rawAspect = controller.value.aspectRatio;
      final aspectRatio =
          (rawAspect.isFinite && rawAspect > 0) ? rawAspect : (4 / 3);
      return Container(
        width: 32,
        height: 42,
        decoration: BoxDecoration(
          color: palette.surfaceElevated,
          borderRadius: BorderRadius.circular(6),
          border: Border.all(color: palette.border, width: 1),
        ),
        child: ClipRRect(
          borderRadius: BorderRadius.circular(5),
          child: FittedBox(
            fit: BoxFit.cover,
            child: SizedBox(
              width: 32,
              height: 32 * aspectRatio,
              child: CameraPreview(controller),
            ),
          ),
        ),
      );
    } catch (_) {
      return const SizedBox.shrink();
    }
  }

  @override
  Widget build(BuildContext context) {
    const liveRecordingRed = Color(0xFFEF4444);
    final controller = cameraController;
    final canShowPreview =
        isCameraReady &&
        controller != null &&
        controller.value.isInitialized &&
        !controller.value.hasError;

    return Wrap(
      spacing: 12,
      runSpacing: 6,
      alignment: WrapAlignment.spaceBetween,
      crossAxisAlignment: WrapCrossAlignment.center,
      children: [
        Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            if (canShowPreview) ...[
              _buildMiniCameraPreview(controller),
              const SizedBox(width: 8),
            ],
            Icon(
              Icons.photo_camera_front_outlined,
              size: 14,
              color: palette.textMuted,
            ),
            const SizedBox(width: 6),
            Text(
              isCameraEnabled
                  ? 'Camera snapshots enabled'
                  : 'Camera snapshots paused',
              style: TextStyle(color: palette.textMuted, fontSize: 11.5),
            ),
          ],
        ),
        Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 6.5,
              height: 6.5,
              decoration: BoxDecoration(
                color:
                    isVoiceRecordingActive
                        ? liveRecordingRed
                        : palette.textMuted,
                shape: BoxShape.circle,
              ),
            ),
            const SizedBox(width: 5),
            Icon(
              Icons.mic_none_rounded,
              size: 14,
              color: palette.textSecondary,
            ),
            const SizedBox(width: 4),
            Text(
              isVoiceRecordingActive
                  ? 'Voice recording active'
                  : 'Voice recording idle',
              style: TextStyle(color: palette.textSecondary, fontSize: 11.5),
            ),
          ],
        ),
      ],
    );
  }
}

class _QuestionProgressHeader extends StatelessWidget {
  const _QuestionProgressHeader({
    required this.currentNumber,
    required this.totalQuestions,
    required this.maxMarks,
    required this.palette,
  });

  final int currentNumber;
  final int totalQuestions;
  final double? maxMarks;
  final TalentGraphPalette palette;

  String _formatPointsLabel(double value) {
    final formatted =
        value == value.roundToDouble()
            ? value.toInt().toString()
            : value
                .toStringAsFixed(2)
                .replaceFirst(RegExp(r'0+$'), '')
                .replaceFirst(RegExp(r'\.$'), '');
    return formatted == '1' ? '1 Point' : '$formatted Points';
  }

  @override
  Widget build(BuildContext context) {
    final pointsValue = maxMarks;
    final showBadge =
        pointsValue != null && pointsValue.isFinite && pointsValue > 0;

    return Row(
      children: [
        Expanded(
          child: Text(
            'Question $currentNumber of $totalQuestions',
            style: TextStyle(
              color: palette.accent,
              fontSize: 16.5,
              fontWeight: FontWeight.w700,
              letterSpacing: -0.2,
            ),
          ),
        ),
        if (showBadge) ...[
          const SizedBox(width: 8),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4.5),
            decoration: BoxDecoration(
              color: palette.surfaceElevated,
              borderRadius: BorderRadius.circular(999),
              border: Border.all(color: palette.border, width: 1),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(
                  Icons.stars_outlined,
                  size: 13.5,
                  color: palette.textSecondary,
                ),
                const SizedBox(width: 5),
                Text(
                  _formatPointsLabel(pointsValue),
                  style: TextStyle(
                    color: palette.textSecondary,
                    fontSize: 11.5,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ],
            ),
          ),
        ],
      ],
    );
  }
}

class _SegmentedQuestionProgressBar extends StatelessWidget {
  const _SegmentedQuestionProgressBar({
    required this.currentStep,
    required this.totalSteps,
    required this.palette,
  });

  final int currentStep;
  final int totalSteps;
  final TalentGraphPalette palette;

  @override
  Widget build(BuildContext context) {
    final safeTotal = totalSteps <= 0 ? 1 : totalSteps;

    return Row(
      children: [
        for (var i = 0; i < safeTotal; i++) ...[
          if (i > 0) const SizedBox(width: 5),
          Expanded(
            child: Container(
              height: 4,
              decoration: BoxDecoration(
                color: i < currentStep ? palette.accent : palette.border,
                borderRadius: BorderRadius.circular(999),
              ),
            ),
          ),
        ],
      ],
    );
  }
}

class _QuestionPromptCard extends StatelessWidget {
  const _QuestionPromptCard({
    required this.title,
    required this.scenarioPrompt,
    required this.palette,
  });

  final String title;
  final String scenarioPrompt;
  final TalentGraphPalette palette;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: palette.surface,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: palette.subtleBorder, width: 1),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            title,
            style: TextStyle(
              color: palette.textPrimary,
              fontSize: 16.5,
              fontWeight: FontWeight.w700,
              letterSpacing: -0.2,
              height: 1.35,
            ),
          ),
          const SizedBox(height: 12),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: palette.background,
              borderRadius: BorderRadius.circular(10),
              border: Border.all(color: palette.subtleBorder, width: 1),
            ),
            child: Text(
              scenarioPrompt,
              style: TextStyle(
                color: palette.textSecondary,
                fontSize: 13,
                height: 1.5,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _AssessmentOptionCard extends StatefulWidget {
  const _AssessmentOptionCard({
    required this.option,
    required this.isSelected,
    required this.isLocked,
    required this.onTap,
    required this.palette,
    required this.isDark,
  });

  final AssessmentOption option;
  final bool isSelected;
  final bool isLocked;
  final VoidCallback onTap;
  final TalentGraphPalette palette;
  final bool isDark;

  @override
  State<_AssessmentOptionCard> createState() => _AssessmentOptionCardState();
}

class _AssessmentOptionCardState extends State<_AssessmentOptionCard> {
  bool _isHovered = false;
  bool _isPressed = false;

  @override
  void didUpdateWidget(covariant _AssessmentOptionCard oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.isLocked && !oldWidget.isLocked) {
      _isHovered = false;
      _isPressed = false;
    }
  }

  @override
  Widget build(BuildContext context) {
    final palette = widget.palette;
    final isDark = widget.isDark;
    final isSelected = widget.isSelected;
    final isLocked = widget.isLocked;
    final isHovered = !isLocked && _isHovered;
    final isPressed = !isLocked && _isPressed;
    final isElevated = isSelected || isHovered;

    final selectedFill = Color.alphaBlend(
      palette.accent.withAlpha(isDark ? 34 : 22),
      palette.surface,
    );
    final hoverFill = Color.alphaBlend(
      palette.accent.withAlpha(isDark ? 18 : 12),
      palette.surface,
    );

    final bgColor =
        isSelected ? selectedFill : (isHovered ? hoverFill : palette.surface);

    final borderColor =
        isSelected
            ? palette.accent
            : (isHovered
                ? palette.accent.withAlpha(isDark ? 140 : 120)
                : palette.subtleBorder);

    final double translateY =
        isPressed || isLocked
            ? 0.0
            : (isSelected ? -2.0 : (isHovered ? -1.5 : 0.0));

    return Opacity(
      opacity: isLocked && !isSelected ? 0.6 : 1.0,
      child: MouseRegion(
        cursor: isLocked ? SystemMouseCursors.basic : SystemMouseCursors.click,
        onEnter: (_) {
          if (!isLocked) setState(() => _isHovered = true);
        },
        onExit: (_) {
          if (_isHovered) setState(() => _isHovered = false);
        },
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 180),
          curve: Curves.easeOutCubic,
          transform: Matrix4.translationValues(0, translateY, 0),
          decoration: BoxDecoration(
            color: bgColor,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: borderColor, width: isSelected ? 1.5 : 1),
            boxShadow:
                isElevated && !isLocked
                    ? [
                      BoxShadow(
                        color: palette.accent.withAlpha(
                          isSelected ? (isDark ? 48 : 34) : (isDark ? 24 : 18),
                        ),
                        blurRadius: isSelected ? 14 : 8,
                        offset: Offset(0, isSelected ? 4 : 2),
                      ),
                    ]
                    : const [],
          ),
          child: Material(
            color: Colors.transparent,
            borderRadius: BorderRadius.circular(12),
            child: InkWell(
              onTap: isLocked ? null : widget.onTap,
              onHighlightChanged:
                  isLocked
                      ? null
                      : (pressed) {
                        setState(() => _isPressed = pressed);
                      },
              splashColor: palette.accent.withAlpha(32),
              highlightColor: palette.accent.withAlpha(18),
              borderRadius: BorderRadius.circular(12),
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    AnimatedContainer(
                      duration: const Duration(milliseconds: 180),
                      curve: Curves.easeOutCubic,
                      width: 28,
                      height: 28,
                      alignment: Alignment.center,
                      decoration: BoxDecoration(
                        color:
                            isSelected
                                ? palette.accent
                                : (isHovered
                                    ? palette.accent.withAlpha(isDark ? 45 : 30)
                                    : palette.surfaceElevated),
                        shape: BoxShape.circle,
                        border: Border.all(
                          color:
                              isSelected || isHovered
                                  ? palette.accent
                                  : palette.border,
                          width: 1,
                        ),
                      ),
                      child: Text(
                        widget.option.labelLetter,
                        style: TextStyle(
                          color:
                              isSelected
                                  ? (isDark
                                      ? const Color(0xFF111827)
                                      : Colors.white)
                                  : (isHovered
                                      ? palette.accent
                                      : palette.textSecondary),
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Padding(
                        padding: const EdgeInsets.only(top: 3),
                        child: Text(
                          widget.option.text,
                          style: TextStyle(
                            color:
                                isSelected || isHovered
                                    ? palette.textPrimary
                                    : palette.textSecondary,
                            fontSize: 13,
                            fontWeight:
                                isSelected ? FontWeight.w500 : FontWeight.w400,
                            height: 1.45,
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _AssessmentBottomActionBar extends StatelessWidget {
  const _AssessmentBottomActionBar({
    required this.nextButtonLabel,
    required this.isSubmitting,
    required this.onEarlySubmit,
    required this.onSaveAndNext,
    required this.palette,
    required this.isDark,
  });

  final String nextButtonLabel;
  final bool isSubmitting;
  final VoidCallback onEarlySubmit;
  final VoidCallback onSaveAndNext;
  final TalentGraphPalette palette;
  final bool isDark;

  @override
  Widget build(BuildContext context) {
    final bottomInset = MediaQuery.paddingOf(context).bottom;
    final primaryTextColor = isDark ? const Color(0xFF14110F) : Colors.white;

    return Container(
      padding: EdgeInsets.fromLTRB(16, 12, 16, 12 + bottomInset),
      decoration: BoxDecoration(
        color: palette.background,
        border: Border(top: BorderSide(color: palette.subtleBorder, width: 1)),
      ),
      child: Align(
        alignment: Alignment.center,
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 720),
          child: Row(
            children: [
              ConstrainedBox(
                constraints: const BoxConstraints(minHeight: 46),
                child: Material(
                  color: palette.surfaceElevated,
                  borderRadius: BorderRadius.circular(10),
                  child: InkWell(
                    onTap: isSubmitting ? null : onEarlySubmit,
                    borderRadius: BorderRadius.circular(10),
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 14,
                        vertical: 11,
                      ),
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(color: palette.border, width: 1),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(
                            Icons.exit_to_app_rounded,
                            size: 16,
                            color: palette.textSecondary,
                          ),
                          const SizedBox(width: 7),
                          Text(
                            'Early Submit',
                            style: TextStyle(
                              color: palette.textSecondary,
                              fontSize: 13,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: ConstrainedBox(
                  constraints: const BoxConstraints(minHeight: 46),
                  child: Material(
                    color: palette.accent,
                    borderRadius: BorderRadius.circular(10),
                    child: InkWell(
                      onTap: isSubmitting ? null : onSaveAndNext,
                      borderRadius: BorderRadius.circular(10),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 12,
                          vertical: 11,
                        ),
                        child:
                            isSubmitting
                                ? Center(
                                  child: SizedBox(
                                    width: 18,
                                    height: 18,
                                    child: CircularProgressIndicator(
                                      strokeWidth: 2.2,
                                      valueColor: AlwaysStoppedAnimation<Color>(
                                        primaryTextColor,
                                      ),
                                    ),
                                  ),
                                )
                                : Row(
                                  mainAxisAlignment: MainAxisAlignment.center,
                                  children: [
                                    Flexible(
                                      child: Text(
                                        nextButtonLabel,
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: TextStyle(
                                          color: primaryTextColor,
                                          fontSize: 13.5,
                                          fontWeight: FontWeight.w700,
                                          letterSpacing: -0.1,
                                        ),
                                      ),
                                    ),
                                    const SizedBox(width: 6),
                                    Icon(
                                      Icons.arrow_forward_rounded,
                                      size: 16,
                                      color: primaryTextColor,
                                    ),
                                  ],
                                ),
                      ),
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
