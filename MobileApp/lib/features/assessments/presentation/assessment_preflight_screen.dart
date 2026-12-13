import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:talentgraph/core/data/repositories.dart';
import 'package:talentgraph/features/applications/presentation/talent_graph_palette.dart';
import 'package:talentgraph/features/assessments/data/proctoring_permission_service.dart';
import 'package:talentgraph/features/assessments/domain/assessment_models.dart';
import 'package:talentgraph/features/assessments/presentation/active_assessment_screen.dart';
import 'package:talentgraph/features/assessments/presentation/assessment_session_closed_screen.dart';
import 'package:talentgraph/features/assessments/presentation/assessments_providers.dart';
import 'package:talentgraph/shared/widgets/tg_app_bar.dart';

@immutable
class AssessmentPreflightData {
  const AssessmentPreflightData({
    required this.assessmentId,
    required this.sessionStatusLabel,
    required this.isSessionOpen,
    required this.companyName,
    required this.isVerifiedOrg,
    required this.roleTitle,
    required this.timezoneLabel,
    required this.scheduledDateLabel,
    required this.scheduledTimeSubLabel,
    required this.scheduleHelperText,
    required this.questionCount,
    required this.questionCategoryLabel,
    required this.durationMinutes,
    required this.durationLimitLabel,
    required this.timerNoticeText,
    required this.cameraStatusLabel,
    required this.isCameraReady,
    required this.cameraPrimaryNotice,
    required this.cameraSecondaryNotice,
    required this.microphoneStatusLabel,
    required this.isMicrophoneReady,
    required this.microphonePrimaryNotice,
    required this.microphoneSecondaryNotice,
    required this.consentStatement,
    required this.footerIsolationNotice,
    this.startsAt,
    this.endsAt,
    this.serverClockOffset = Duration.zero,
  });

  final String assessmentId;
  final String sessionStatusLabel;
  final bool isSessionOpen;
  final String companyName;
  final bool isVerifiedOrg;
  final String roleTitle;
  final String timezoneLabel;
  final String scheduledDateLabel;
  final String scheduledTimeSubLabel;
  final String scheduleHelperText;
  final int questionCount;
  final String questionCategoryLabel;
  final int durationMinutes;
  final String durationLimitLabel;
  final String timerNoticeText;
  final String cameraStatusLabel;
  final bool isCameraReady;
  final String cameraPrimaryNotice;
  final String cameraSecondaryNotice;
  final String microphoneStatusLabel;
  final bool isMicrophoneReady;
  final String microphonePrimaryNotice;
  final String microphoneSecondaryNotice;
  final String consentStatement;
  final String footerIsolationNotice;
  final DateTime? startsAt;
  final DateTime? endsAt;
  final Duration serverClockOffset;

  AssessmentPreflightData copyWith({
    String? assessmentId,
    String? companyName,
    String? roleTitle,
    DateTime? startsAt,
    DateTime? endsAt,
    Duration? serverClockOffset,
  }) {
    return AssessmentPreflightData(
      assessmentId: assessmentId ?? this.assessmentId,
      sessionStatusLabel: sessionStatusLabel,
      isSessionOpen: isSessionOpen,
      companyName: companyName ?? this.companyName,
      isVerifiedOrg: isVerifiedOrg,
      roleTitle: roleTitle ?? this.roleTitle,
      timezoneLabel: timezoneLabel,
      scheduledDateLabel: scheduledDateLabel,
      scheduledTimeSubLabel: scheduledTimeSubLabel,
      scheduleHelperText: scheduleHelperText,
      questionCount: questionCount,
      questionCategoryLabel: questionCategoryLabel,
      durationMinutes: durationMinutes,
      durationLimitLabel: durationLimitLabel,
      timerNoticeText: timerNoticeText,
      cameraStatusLabel: cameraStatusLabel,
      isCameraReady: isCameraReady,
      cameraPrimaryNotice: cameraPrimaryNotice,
      cameraSecondaryNotice: cameraSecondaryNotice,
      microphoneStatusLabel: microphoneStatusLabel,
      isMicrophoneReady: isMicrophoneReady,
      microphonePrimaryNotice: microphonePrimaryNotice,
      microphoneSecondaryNotice: microphoneSecondaryNotice,
      consentStatement: consentStatement,
      footerIsolationNotice: footerIsolationNotice,
      startsAt: startsAt ?? this.startsAt,
      endsAt: endsAt ?? this.endsAt,
      serverClockOffset: serverClockOffset ?? this.serverClockOffset,
    );
  }
}

abstract final class TalentGraphPreflightSampleData {
  static const AssessmentPreflightData sample = AssessmentPreflightData(
    assessmentId: 'assess-1',
    sessionStatusLabel: 'Session Open',
    isSessionOpen: true,
    companyName: 'Aether Telemetry Systems',
    isVerifiedOrg: true,
    roleTitle: 'Staff Distributed Systems Engineer - High Throughput Telemetry',
    timezoneLabel: 'UTC+00',
    scheduledDateLabel: 'Thursday, Oct 29, 2026',
    scheduledTimeSubLabel: '14:00 – 14:45 UTC+00',
    scheduleHelperText:
    'This assessment is only accessible within its scheduled window and will hard-close and auto-submit at the scheduled end time.',
    questionCount: 7,
    questionCategoryLabel: 'Technical & Architecture',
    durationMinutes: 45,
    durationLimitLabel: 'Total Cohort Limit',
    timerNoticeText:
    'Your assessment is strictly bound to the scheduled window. When the window end time or duration limit expires, your assessment hard-closes and auto-submits immediately.',
    cameraStatusLabel: 'Camera Ready',
    isCameraReady: true,
    cameraPrimaryNotice:
    'Exactly five randomly timed front-camera snapshot opportunities may occur during your assessment. These snapshots are collected for later human review.',
    cameraSecondaryNotice:
    'Snapshots are not automatic proof of misconduct. Camera or network issues must not automatically disqualify a candidate.',
    microphoneStatusLabel: 'Microphone Ready',
    isMicrophoneReady: true,
    microphonePrimaryNotice:
    "Voice recording will also be collected during your technical assessment for the assessment's stated review purpose.",
    microphoneSecondaryNotice:
    'Microphone permission is required before entry. Audio recording only initiates inside the active assessment; no audio is recorded on this preflight screen.',
    consentStatement:
    'I have reviewed the assessment instructions and understand and consent to the collection of front-camera snapshots and voice recordings during my assessment for the stated review purpose.',
    footerIsolationNotice:
    'Starting enters isolated assessment mode. Timers initiate upon entry.',
  );
}

class AssessmentPreflightScreen extends ConsumerStatefulWidget {
  const AssessmentPreflightScreen({
    super.key,
    this.data = TalentGraphPreflightSampleData.sample,
    this.onStartAssessment,
    this.appBar = const TgAppBar(),
    this.onBackToAssessments,
    this.nowProvider,
  });

  final AssessmentPreflightData data;
  final VoidCallback? onStartAssessment;
  final PreferredSizeWidget? appBar;
  final VoidCallback? onBackToAssessments;
  final DateTime Function()? nowProvider;

  @override
  ConsumerState<AssessmentPreflightScreen> createState() =>
      _AssessmentPreflightScreenState();
}

enum _PreflightWindowState { upcoming, open, closed }

class _AssessmentPreflightScreenState
    extends ConsumerState<AssessmentPreflightScreen>
    with WidgetsBindingObserver {
  bool _isConsentChecked = false;
  bool _isStarting = false;
  bool _isRequestingPermissions = false;
  ProctoringPermissionsSnapshot _permissions =
      ProctoringPermissionsSnapshot.initial;
  Timer? _windowTimer;

  bool get _hasScheduleWindow =>
      widget.data.startsAt != null && widget.data.endsAt != null;

  DateTime get _effectiveNow =>
      (widget.nowProvider?.call() ?? DateTime.now())
          .add(widget.data.serverClockOffset);

  _PreflightWindowState _currentWindowState(DateTime now) {
    if (!_hasScheduleWindow) {
      return widget.data.isSessionOpen
          ? _PreflightWindowState.open
          : _PreflightWindowState.closed;
    }
    if (now.isBefore(widget.data.startsAt!)) {
      return _PreflightWindowState.upcoming;
    }
    if (!now.isBefore(widget.data.endsAt!)) {
      return _PreflightWindowState.closed;
    }
    return _PreflightWindowState.open;
  }

  void _syncWindowTimer() {
    if (!_hasScheduleWindow ||
        _currentWindowState(_effectiveNow) == _PreflightWindowState.closed) {
      _windowTimer?.cancel();
      _windowTimer = null;
      return;
    }
    if (_windowTimer != null) return;
    _windowTimer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (!mounted) {
        _windowTimer?.cancel();
        _windowTimer = null;
        return;
      }
      if (_currentWindowState(_effectiveNow) == _PreflightWindowState.closed) {
        _windowTimer?.cancel();
        _windowTimer = null;
      }
      setState(() {});
    });
  }

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _syncWindowTimer();
    _refreshPermissions();
  }

  @override
  void didUpdateWidget(covariant AssessmentPreflightScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.data.startsAt != widget.data.startsAt ||
        oldWidget.data.endsAt != widget.data.endsAt ||
        oldWidget.data.serverClockOffset != widget.data.serverClockOffset) {
      _syncWindowTimer();
    }
  }

  @override
  void dispose() {
    _windowTimer?.cancel();
    _windowTimer = null;
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      _syncWindowTimer();
      setState(() {});
      _refreshPermissions();
    }
  }

  Future<void> _refreshPermissions() async {
    final service = ref.read(proctoringPermissionServiceProvider);
    final snapshot = await service.checkStatus();
    if (!mounted) return;
    setState(() {
      _permissions = snapshot;
      if (!snapshot.allGranted && _isConsentChecked) {
        _isConsentChecked = false;
      }
    });
  }

  Future<void> _handleConsentToggle(bool targetValue) async {
    if (_isStarting || _isRequestingPermissions) return;

    if (!targetValue) {
      setState(() => _isConsentChecked = false);
      return;
    }

    setState(() => _isRequestingPermissions = true);

    final service = ref.read(proctoringPermissionServiceProvider);
    final snapshot = await service.requestRequired();
    if (!mounted) return;

    if (snapshot.allGranted) {
      setState(() {
        _permissions = snapshot;
        _isConsentChecked = true;
        _isRequestingPermissions = false;
      });
      return;
    }

    setState(() {
      _permissions = snapshot;
      _isConsentChecked = false;
      _isRequestingPermissions = false;
    });

    if (snapshot.hasPermanentlyDenied) {
      await _showPermissionSettingsDialog(snapshot);
    } else {
      final missing = snapshot.missingPermissionsLabel;
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(
          SnackBar(
            content: Text(
              '$missing permission is required before you can consent and start this assessment.',
            ),
          ),
        );
    }
  }

  Future<void> _showPermissionSettingsDialog(
      ProctoringPermissionsSnapshot snapshot,
      ) async {
    final palette = TalentGraphPalette.of(context);
    final missing = snapshot.missingPermissionsLabel;
    final shouldOpen = await showDialog<bool>(
      context: context,
      builder: (dialogContext) {
        return AlertDialog(
          backgroundColor: palette.surface,
          title: Text(
            'Permissions Required',
            style: TextStyle(
              color: palette.textPrimary,
              fontSize: 16,
              fontWeight: FontWeight.w700,
            ),
          ),
          content: Text(
            '$missing access has been disabled in Android settings. Please enable both Camera and Microphone permissions in App Settings to enter the assessment.',
            style: TextStyle(
              color: palette.textSecondary,
              fontSize: 13.5,
              height: 1.45,
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(dialogContext).pop(false),
              child: Text(
                'Cancel',
                style: TextStyle(color: palette.textMuted),
              ),
            ),
            FilledButton(
              onPressed: () => Navigator.of(dialogContext).pop(true),
              style: FilledButton.styleFrom(backgroundColor: palette.accent),
              child: const Text('Open Settings'),
            ),
          ],
        );
      },
    );

    if (shouldOpen == true) {
      await ref.read(proctoringPermissionServiceProvider).openSettings();
    }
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

  Future<void> _navigateToClosedScreen({
    required String title,
    required String subtitle,
    required String sessionTimeLabel,
  }) async {
    final closedDefaults = TalentGraphSessionClosedSampleData.sample;
    await Navigator.of(context).pushReplacement(
      MaterialPageRoute<void>(
        builder: (_) => AssessmentSessionClosedScreen(
          data: AssessmentSessionClosedData(
            assessmentId: widget.data.assessmentId,
            title: title,
            subtitle: subtitle,
            companyName: widget.data.companyName,
            isCompanyVerified: widget.data.isVerifiedOrg,
            roleTitle: widget.data.roleTitle,
            sessionTimeLabel: sessionTimeLabel,
            scopeLabel:
                '${widget.data.questionCount} Prompts · ${widget.data.durationMinutes} min',
            supportNotice: closedDefaults.supportNotice,
          ),
        ),
      ),
    );
  }

  Future<void> _handleStart() async {
    if (widget.onStartAssessment != null) {
      widget.onStartAssessment!();
      return;
    }
    if (_isStarting || _isRequestingPermissions) return;

    final now = _effectiveNow;
    final windowState = _currentWindowState(now);
    if (windowState == _PreflightWindowState.upcoming) {
      final untilStart = widget.data.startsAt!.difference(now);
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(
          SnackBar(
            content: Text(
              'Assessment has not started yet. Opens in ${formatAssessmentCountdownClock(untilStart)}.',
            ),
          ),
        );
      return;
    }

    if (windowState == _PreflightWindowState.closed) {
      ref.invalidate(candidateAssessmentsProvider);
      final sessionTimeLabel =
          _hasScheduleWindow
              ? '${formatLocalWindowRange(widget.data.startsAt!, widget.data.endsAt!)} ${formatLocalTimezoneLabel(widget.data.startsAt!)}'
              : 'Scheduled window ended';
      await _navigateToClosedScreen(
        title: 'Assessment Window Closed',
        subtitle:
            'The scheduled assessment window has ended. New attempts cannot be started.',
        sessionTimeLabel: sessionTimeLabel,
      );
      return;
    }

    // Final safety check before starting the backend session.
    final latestPermissions =
        await ref.read(proctoringPermissionServiceProvider).checkStatus();
    if (!mounted) return;
    if (!latestPermissions.allGranted) {
      setState(() {
        _permissions = latestPermissions;
        _isConsentChecked = false;
      });
      if (latestPermissions.hasPermanentlyDenied) {
        await _showPermissionSettingsDialog(latestPermissions);
      } else {
        ScaffoldMessenger.of(context)
          ..hideCurrentSnackBar()
          ..showSnackBar(
            const SnackBar(
              content: Text(
                'Camera and Microphone permissions are required to enter the assessment.',
              ),
            ),
          );
      }
      return;
    }

    setState(() => _isStarting = true);

    try {
      final repo = ref.read(assessmentsRepositoryProvider);
      final session = await repo.startAssessment(widget.data.assessmentId);

      if (!mounted) return;
      ref.invalidate(candidateAssessmentsProvider);

      await Navigator.of(context).pushReplacement(
        MaterialPageRoute<void>(
          builder: (_) => ActiveAssessmentScreen(
            data: widget.data,
            session: session,
          ),
        ),
      );
    } on DioException catch (e) {
      if (!mounted) return;
      final statusCode = e.response?.statusCode;
      final message = _extractErrorMessage(e);

      if (statusCode == 409) {
        ref.invalidate(candidateAssessmentsProvider);
        final closedDefaults = TalentGraphSessionClosedSampleData.sample;
        await _navigateToClosedScreen(
          title: closedDefaults.title,
          subtitle: message,
          sessionTimeLabel: 'Single-attempt session already used',
        );
        return;
      }

      if (statusCode == 403) {
        ref.invalidate(candidateAssessmentsProvider);
        final lower = message.toLowerCase();
        final looksExpired =
            (_hasScheduleWindow &&
                !_effectiveNow.isBefore(widget.data.endsAt!)) ||
            ((lower.contains('ended') ||
                    lower.contains('closed') ||
                    lower.contains('expired')) &&
                !lower.contains('not yet') &&
                !lower.contains('before'));
        if (looksExpired) {
          final sessionTimeLabel =
              _hasScheduleWindow
                  ? '${formatLocalWindowRange(widget.data.startsAt!, widget.data.endsAt!)} ${formatLocalTimezoneLabel(widget.data.startsAt!)}'
                  : 'Scheduled window ended';
          await _navigateToClosedScreen(
            title: 'Assessment Window Closed',
            subtitle: message,
            sessionTimeLabel: sessionTimeLabel,
          );
          return;
        }
        setState(() => _isStarting = false);
        ScaffoldMessenger.of(context)
          ..hideCurrentSnackBar()
          ..showSnackBar(SnackBar(content: Text(message)));
        return;
      }

      if (statusCode == 400) {
        ref.invalidate(candidateAssessmentsProvider);
      }

      setState(() => _isStarting = false);
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(
          SnackBar(content: Text('Could not start assessment: $message')),
        );
    } catch (e) {
      if (!mounted) return;
      setState(() => _isStarting = false);
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(
          SnackBar(content: Text('Could not start assessment: $e')),
        );
    }
  }

  _HardwareBadgeStyle _cameraBadgeStyle(bool isDark) {
    switch (_permissions.camera) {
      case ProctoringPermissionState.granted:
        return _HardwareBadgeStyle(
          label: 'Camera Ready',
          foreground: _PreflightAccents.cyan(isDark),
          background: _PreflightAccents.cyanTint(isDark),
          border: _PreflightAccents.cyanBorder(isDark),
        );
      case ProctoringPermissionState.denied:
        return _HardwareBadgeStyle(
          label: 'Permission Required',
          foreground: _PreflightAccents.warning(isDark),
          background: _PreflightAccents.warningTint(isDark),
          border: _PreflightAccents.warningBorder(isDark),
        );
      case ProctoringPermissionState.permanentlyDenied:
        return _HardwareBadgeStyle(
          label: 'Blocked in Settings',
          foreground: _PreflightAccents.danger(isDark),
          background: _PreflightAccents.dangerTint(isDark),
          border: _PreflightAccents.dangerBorder(isDark),
        );
    }
  }

  _HardwareBadgeStyle _microphoneBadgeStyle(bool isDark) {
    switch (_permissions.microphone) {
      case ProctoringPermissionState.granted:
        return _HardwareBadgeStyle(
          label: 'Microphone Ready',
          foreground: _PreflightAccents.purple(isDark),
          background: _PreflightAccents.purpleTint(isDark),
          border: _PreflightAccents.purpleBorder(isDark),
        );
      case ProctoringPermissionState.denied:
        return _HardwareBadgeStyle(
          label: 'Permission Required',
          foreground: _PreflightAccents.warning(isDark),
          background: _PreflightAccents.warningTint(isDark),
          border: _PreflightAccents.warningBorder(isDark),
        );
      case ProctoringPermissionState.permanentlyDenied:
        return _HardwareBadgeStyle(
          label: 'Blocked in Settings',
          foreground: _PreflightAccents.danger(isDark),
          background: _PreflightAccents.dangerTint(isDark),
          border: _PreflightAccents.dangerBorder(isDark),
        );
    }
  }

  @override
  Widget build(BuildContext context) {
    final palette = TalentGraphPalette.of(context);
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final data = widget.data;
    final cameraBadge = _cameraBadgeStyle(isDark);
    final micBadge = _microphoneBadgeStyle(isDark);
    final now = _effectiveNow;
    final windowState = _currentWindowState(now);

    final String statusBadgeLabel;
    final String buttonLabel;
    final IconData buttonIcon;
    String? windowBannerTitle;
    String? windowBannerSubtitle;

    if (windowState == _PreflightWindowState.upcoming && _hasScheduleWindow) {
      final untilStart = data.startsAt!.difference(now);
      final countdown = formatAssessmentCountdownClock(untilStart);
      statusBadgeLabel = 'Opens in $countdown';
      buttonLabel = 'Opens in $countdown';
      buttonIcon = Icons.lock_clock_outlined;
      windowBannerTitle = 'Assessment Locked · Opens in $countdown';
      windowBannerSubtitle =
          'You can review the instructions and grant camera & microphone permissions now. Start Assessment unlocks automatically at ${formatLocalTimeHm(data.startsAt!)} (${formatLocalTimezoneLabel(data.startsAt!)}).';
    } else if (windowState == _PreflightWindowState.closed) {
      statusBadgeLabel = 'Window Closed';
      buttonLabel = 'Window Closed';
      buttonIcon = Icons.event_busy_outlined;
      if (_hasScheduleWindow) {
        windowBannerTitle = 'Window Closed';
        windowBannerSubtitle =
            'The scheduled exam window ended at ${formatLocalTimeHm(data.endsAt!)} (${formatLocalTimezoneLabel(data.endsAt!)}). New attempts cannot be started.';
      }
    } else {
      statusBadgeLabel = _hasScheduleWindow ? 'Window Open' : data.sessionStatusLabel;
      buttonLabel = 'Start Assessment';
      buttonIcon = Icons.arrow_forward_rounded;
      if (_hasScheduleWindow) {
        final untilEnd = data.endsAt!.difference(now);
        final remainingClock = formatAssessmentCountdownClock(untilEnd);
        windowBannerTitle = 'Session Open · $remainingClock remaining in window';
        windowBannerSubtitle =
            'This assessment hard-closes and auto-submits at ${formatLocalTimeHm(data.endsAt!)} (${formatLocalTimezoneLabel(data.endsAt!)}).';
      }
    }

    final canStart =
        windowState == _PreflightWindowState.open &&
        _isConsentChecked &&
        _permissions.allGranted &&
        !_isStarting &&
        !_isRequestingPermissions;

    return Scaffold(
      backgroundColor: palette.background,
      appBar: widget.appBar,
      body: SafeArea(
        top: widget.appBar == null,
        child: Align(
          alignment: Alignment.topCenter,
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 720),
            child: ListView(
              physics: const AlwaysScrollableScrollPhysics(
                parent: BouncingScrollPhysics(),
              ),
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 28),
              children: [
                _PreflightTopNavigationRow(
                  sessionLabel: statusBadgeLabel,
                  windowState: windowState,
                  onBack:
                      widget.onBackToAssessments ??
                      () => Navigator.of(context).maybePop(),
                  palette: palette,
                  isDark: isDark,
                ),
                const SizedBox(height: 16),
                Wrap(
                  spacing: 8,
                  runSpacing: 6,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    Text(
                      data.companyName,
                      style: TextStyle(
                        color: palette.textMuted,
                        fontSize: 12.5,
                        fontWeight: FontWeight.w500,
                      ),
                    ),
                    if (data.isVerifiedOrg) _VerifiedOrgBadge(isDark: isDark),
                  ],
                ),
                const SizedBox(height: 8),
                Text(
                  data.roleTitle,
                  style: TextStyle(
                    color: palette.textPrimary,
                    fontSize: 19,
                    fontWeight: FontWeight.w700,
                    letterSpacing: -0.3,
                    height: 1.3,
                  ),
                ),
                const SizedBox(height: 20),
                _SectionHeadingRow(
                  title: 'Assessment Schedule',
                  indicatorColor: palette.accent,
                  trailing: Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 8,
                      vertical: 3,
                    ),
                    decoration: BoxDecoration(
                      color: palette.surfaceElevated,
                      borderRadius: BorderRadius.circular(6),
                      border: Border.all(color: palette.border, width: 1),
                    ),
                    child: Text(
                      data.timezoneLabel,
                      style: TextStyle(
                        color: palette.textMuted,
                        fontSize: 10.5,
                        fontWeight: FontWeight.w600,
                        letterSpacing: 0.4,
                      ),
                    ),
                  ),
                  palette: palette,
                ),
                const SizedBox(height: 10),
                _ScheduleSummaryCard(
                  dateLabel: data.scheduledDateLabel,
                  timeSubLabel: data.scheduledTimeSubLabel,
                  palette: palette,
                  isDark: isDark,
                ),
                if (windowBannerTitle != null && windowBannerSubtitle != null) ...[
                  const SizedBox(height: 10),
                  _WindowCountdownBanner(
                    windowState: windowState,
                    title: windowBannerTitle,
                    subtitle: windowBannerSubtitle,
                    palette: palette,
                    isDark: isDark,
                  ),
                ],
                const SizedBox(height: 10),
                Text(
                  data.scheduleHelperText,
                  style: TextStyle(
                    color: palette.textMuted,
                    fontSize: 12,
                    height: 1.4,
                  ),
                ),
                const SizedBox(height: 16),
                IntrinsicHeight(
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Expanded(
                        child: _PreflightMetricCard(
                          valueText: '${data.questionCount}',
                          unitText: 'Questions',
                          subtitle: data.questionCategoryLabel,
                          palette: palette,
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: _PreflightMetricCard(
                          valueText: '${data.durationMinutes}',
                          unitText: 'Minutes',
                          subtitle: data.durationLimitLabel,
                          palette: palette,
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 14),
                _TimerWarningBanner(
                  message: data.timerNoticeText,
                  palette: palette,
                  isDark: isDark,
                ),
                const SizedBox(height: 22),
                _SectionHeadingRow(
                  title: 'Camera & Voice Recording',
                  indicatorColor: _PreflightAccents.cyan(isDark),
                  palette: palette,
                ),
                const SizedBox(height: 12),
                _HardwareCheckCard(
                  icon: Icons.photo_camera_front_outlined,
                  title: 'Front-camera snapshots',
                  statusLabel: cameraBadge.label,
                  statusForeground: cameraBadge.foreground,
                  statusBackground: cameraBadge.background,
                  statusBorder: cameraBadge.border,
                  primaryBody: data.cameraPrimaryNotice,
                  secondaryBody: data.cameraSecondaryNotice,
                  palette: palette,
                ),
                const SizedBox(height: 12),
                _HardwareCheckCard(
                  icon: Icons.mic_none_rounded,
                  title: 'Voice recording',
                  statusLabel: micBadge.label,
                  statusForeground: micBadge.foreground,
                  statusBackground: micBadge.background,
                  statusBorder: micBadge.border,
                  primaryBody: data.microphonePrimaryNotice,
                  secondaryBody: data.microphoneSecondaryNotice,
                  palette: palette,
                ),
                const SizedBox(height: 16),
                _ConsentCheckboxCard(
                  isChecked: _isConsentChecked,
                  isBusy: _isRequestingPermissions,
                  statement: data.consentStatement,
                  onChanged: _handleConsentToggle,
                  palette: palette,
                  isDark: isDark,
                ),
                const SizedBox(height: 16),
                _StartAssessmentButton(
                  enabled: canStart,
                  isLoading: _isStarting,
                  label: buttonLabel,
                  icon: buttonIcon,
                  onPressed: _handleStart,
                  palette: palette,
                  isDark: isDark,
                ),
                const SizedBox(height: 12),
                Text(
                  data.footerIsolationNotice,
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    color: palette.textMuted,
                    fontSize: 11.5,
                    height: 1.4,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

@immutable
class _HardwareBadgeStyle {
  const _HardwareBadgeStyle({
    required this.label,
    required this.foreground,
    required this.background,
    required this.border,
  });

  final String label;
  final Color foreground;
  final Color background;
  final Color border;
}

class _PreflightTopNavigationRow extends StatelessWidget {
  const _PreflightTopNavigationRow({
    required this.sessionLabel,
    required this.windowState,
    required this.onBack,
    required this.palette,
    required this.isDark,
  });

  final String sessionLabel;
  final _PreflightWindowState windowState;
  final VoidCallback onBack;
  final TalentGraphPalette palette;
  final bool isDark;

  @override
  Widget build(BuildContext context) {
    final badgeFg = switch (windowState) {
      _PreflightWindowState.open => _PreflightAccents.success(isDark),
      _PreflightWindowState.upcoming => _PreflightAccents.warning(isDark),
      _PreflightWindowState.closed => _PreflightAccents.danger(isDark),
    };
    final badgeBg = switch (windowState) {
      _PreflightWindowState.open => _PreflightAccents.successTint(isDark),
      _PreflightWindowState.upcoming => _PreflightAccents.warningTint(isDark),
      _PreflightWindowState.closed => _PreflightAccents.dangerTint(isDark),
    };
    final badgeBorder = switch (windowState) {
      _PreflightWindowState.open => _PreflightAccents.successBorder(isDark),
      _PreflightWindowState.upcoming => _PreflightAccents.warningBorder(isDark),
      _PreflightWindowState.closed => _PreflightAccents.dangerBorder(isDark),
    };

    return Row(
      crossAxisAlignment: CrossAxisAlignment.center,
      children: [
        Expanded(
          child: Align(
            alignment: Alignment.centerLeft,
            child: InkWell(
              onTap: onBack,
              borderRadius: BorderRadius.circular(6),
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 4),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(
                      Icons.arrow_back_rounded,
                      size: 15,
                      color: palette.textMuted,
                    ),
                    const SizedBox(width: 6),
                    Flexible(
                      child: Text(
                        'Back to Assessments',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          color: palette.textMuted,
                          fontSize: 12.5,
                          fontWeight: FontWeight.w500,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
        const SizedBox(width: 8),
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4.5),
          decoration: BoxDecoration(
            color: badgeBg,
            borderRadius: BorderRadius.circular(999),
            border: Border.all(color: badgeBorder, width: 1),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Container(
                width: 6,
                height: 6,
                decoration: BoxDecoration(
                  color: badgeFg,
                  shape: BoxShape.circle,
                ),
              ),
              const SizedBox(width: 6),
              Text(
                sessionLabel,
                style: TextStyle(
                  color: badgeFg,
                  fontSize: 11.5,
                  fontWeight: FontWeight.w600,
                  fontFeatures: const [FontFeature.tabularFigures()],
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class _VerifiedOrgBadge extends StatelessWidget {
  const _VerifiedOrgBadge({required this.isDark});

  final bool isDark;

  @override
  Widget build(BuildContext context) {
    final fg = _PreflightAccents.success(isDark);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2.5),
      decoration: BoxDecoration(
        color: _PreflightAccents.successTint(isDark),
        borderRadius: BorderRadius.circular(999),
        border: Border.all(
          color: _PreflightAccents.successBorder(isDark),
          width: 1,
        ),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(Icons.verified_rounded, size: 12, color: fg),
          const SizedBox(width: 4),
          Text(
            'Verified Org',
            style: TextStyle(
              color: fg,
              fontSize: 11,
              fontWeight: FontWeight.w600,
            ),
          ),
        ],
      ),
    );
  }
}

class _SectionHeadingRow extends StatelessWidget {
  const _SectionHeadingRow({
    required this.title,
    required this.indicatorColor,
    required this.palette,
    this.trailing,
  });

  final String title;
  final Color indicatorColor;
  final TalentGraphPalette palette;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.center,
      children: [
        Container(
          width: 3,
          height: 14,
          decoration: BoxDecoration(
            color: indicatorColor,
            borderRadius: BorderRadius.circular(2),
          ),
        ),
        const SizedBox(width: 8),
        Expanded(
          child: Text(
            title,
            style: TextStyle(
              color: palette.textPrimary,
              fontSize: 14,
              fontWeight: FontWeight.w700,
              letterSpacing: -0.1,
            ),
          ),
        ),
        if (trailing != null) ...[const SizedBox(width: 8), trailing!],
      ],
    );
  }
}

class _ScheduleSummaryCard extends StatelessWidget {
  const _ScheduleSummaryCard({
    required this.dateLabel,
    required this.timeSubLabel,
    required this.palette,
    required this.isDark,
  });

  final String dateLabel;
  final String timeSubLabel;
  final TalentGraphPalette palette;
  final bool isDark;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: palette.surface,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: palette.subtleBorder, width: 1),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.center,
        children: [
          Container(
            width: 38,
            height: 38,
            decoration: BoxDecoration(
              color: _PreflightAccents.accentTint(isDark),
              borderRadius: BorderRadius.circular(10),
              border: Border.all(
                color: _PreflightAccents.accentBorder(isDark),
                width: 1,
              ),
            ),
            child: Icon(
              Icons.calendar_today_outlined,
              size: 17,
              color: palette.accentSoftText,
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  dateLabel,
                  style: TextStyle(
                    color: palette.textPrimary,
                    fontSize: 14,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 3),
                Text(
                  timeSubLabel,
                  style: TextStyle(color: palette.textMuted, fontSize: 12),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _PreflightMetricCard extends StatelessWidget {
  const _PreflightMetricCard({
    required this.valueText,
    required this.unitText,
    required this.subtitle,
    required this.palette,
  });

  final String valueText;
  final String unitText;
  final String subtitle;
  final TalentGraphPalette palette;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: palette.surface,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: palette.subtleBorder, width: 1),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Wrap(
            spacing: 5,
            runSpacing: 2,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Text(
                valueText,
                style: TextStyle(
                  color: palette.textPrimary,
                  fontSize: 18,
                  fontWeight: FontWeight.w700,
                ),
              ),
              Text(
                unitText,
                style: TextStyle(
                  color: palette.accentSoftText,
                  fontSize: 13.5,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ],
          ),
          const SizedBox(height: 6),
          Text(
            subtitle,
            style: TextStyle(color: palette.textMuted, fontSize: 11.5),
          ),
        ],
      ),
    );
  }
}

class _TimerWarningBanner extends StatelessWidget {
  const _TimerWarningBanner({
    required this.message,
    required this.palette,
    required this.isDark,
  });

  final String message;
  final TalentGraphPalette palette;
  final bool isDark;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: _PreflightAccents.accentTint(isDark),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(
          color: _PreflightAccents.accentBorder(isDark),
          width: 1,
        ),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.only(top: 1),
            child: Icon(
              Icons.timer_outlined,
              size: 16,
              color: palette.accentSoftText,
            ),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              message,
              style: TextStyle(
                color: palette.textSecondary,
                fontSize: 12.5,
                height: 1.45,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _HardwareCheckCard extends StatelessWidget {
  const _HardwareCheckCard({
    required this.icon,
    required this.title,
    required this.statusLabel,
    required this.statusForeground,
    required this.statusBackground,
    required this.statusBorder,
    required this.primaryBody,
    required this.secondaryBody,
    required this.palette,
  });

  final IconData icon;
  final String title;
  final String statusLabel;
  final Color statusForeground;
  final Color statusBackground;
  final Color statusBorder;
  final String primaryBody;
  final String secondaryBody;
  final TalentGraphPalette palette;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: palette.surface,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: palette.subtleBorder, width: 1),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              Icon(icon, size: 16, color: palette.textSecondary),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  title,
                  style: TextStyle(
                    color: palette.textPrimary,
                    fontSize: 13.5,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3),
                decoration: BoxDecoration(
                  color: statusBackground,
                  borderRadius: BorderRadius.circular(999),
                  border: Border.all(color: statusBorder, width: 1),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Container(
                      width: 5.5,
                      height: 5.5,
                      decoration: BoxDecoration(
                        color: statusForeground,
                        shape: BoxShape.circle,
                      ),
                    ),
                    const SizedBox(width: 5),
                    Text(
                      statusLabel,
                      style: TextStyle(
                        color: statusForeground,
                        fontSize: 10.5,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Text(
            primaryBody,
            style: TextStyle(
              color: palette.textSecondary,
              fontSize: 12.5,
              height: 1.45,
            ),
          ),
          const SizedBox(height: 8),
          Text(
            secondaryBody,
            style: TextStyle(
              color: palette.textMuted,
              fontSize: 12,
              height: 1.4,
            ),
          ),
        ],
      ),
    );
  }
}

class _ConsentCheckboxCard extends StatelessWidget {
  const _ConsentCheckboxCard({
    required this.isChecked,
    required this.isBusy,
    required this.statement,
    required this.onChanged,
    required this.palette,
    required this.isDark,
  });

  final bool isChecked;
  final bool isBusy;
  final String statement;
  final ValueChanged<bool> onChanged;
  final TalentGraphPalette palette;
  final bool isDark;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: palette.surface,
      borderRadius: BorderRadius.circular(12),
      child: InkWell(
        onTap: isBusy ? null : () => onChanged(!isChecked),
        borderRadius: BorderRadius.circular(12),
        child: Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(12),
            border: Border.all(
              color:
              isChecked
                  ? _PreflightAccents.accentBorder(isDark)
                  : palette.subtleBorder,
              width: 1,
            ),
          ),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Padding(
                padding: const EdgeInsets.only(top: 2),
                child: AnimatedContainer(
                  duration: const Duration(milliseconds: 160),
                  width: 20,
                  height: 20,
                  decoration: BoxDecoration(
                    color: isChecked ? palette.accent : palette.surfaceElevated,
                    borderRadius: BorderRadius.circular(5),
                    border: Border.all(
                      color: isChecked ? palette.accent : palette.border,
                      width: 1.2,
                    ),
                  ),
                  child:
                  isBusy
                      ? Padding(
                    padding: const EdgeInsets.all(3),
                    child: CircularProgressIndicator(
                      strokeWidth: 1.8,
                      valueColor: AlwaysStoppedAnimation<Color>(
                        palette.accent,
                      ),
                    ),
                  )
                      : isChecked
                      ? Icon(
                    Icons.check_rounded,
                    size: 14,
                    color:
                    isDark
                        ? const Color(0xFF111827)
                        : Colors.white,
                  )
                      : null,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Text(
                  statement,
                  style: TextStyle(
                    color: palette.textSecondary,
                    fontSize: 12.5,
                    height: 1.45,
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

class _WindowCountdownBanner extends StatelessWidget {
  const _WindowCountdownBanner({
    required this.windowState,
    required this.title,
    required this.subtitle,
    required this.palette,
    required this.isDark,
  });

  final _PreflightWindowState windowState;
  final String title;
  final String subtitle;
  final TalentGraphPalette palette;
  final bool isDark;

  @override
  Widget build(BuildContext context) {
    final fg = switch (windowState) {
      _PreflightWindowState.open => _PreflightAccents.success(isDark),
      _PreflightWindowState.upcoming => _PreflightAccents.warning(isDark),
      _PreflightWindowState.closed => _PreflightAccents.danger(isDark),
    };
    final bg = switch (windowState) {
      _PreflightWindowState.open => _PreflightAccents.successTint(isDark),
      _PreflightWindowState.upcoming => _PreflightAccents.warningTint(isDark),
      _PreflightWindowState.closed => _PreflightAccents.dangerTint(isDark),
    };
    final border = switch (windowState) {
      _PreflightWindowState.open => _PreflightAccents.successBorder(isDark),
      _PreflightWindowState.upcoming => _PreflightAccents.warningBorder(isDark),
      _PreflightWindowState.closed => _PreflightAccents.dangerBorder(isDark),
    };
    final icon = switch (windowState) {
      _PreflightWindowState.open => Icons.lock_open_rounded,
      _PreflightWindowState.upcoming => Icons.lock_clock_outlined,
      _PreflightWindowState.closed => Icons.event_busy_outlined,
    };

    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: border, width: 1),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.only(top: 1),
            child: Icon(icon, size: 17, color: fg),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: TextStyle(
                    color: fg,
                    fontSize: 13,
                    fontWeight: FontWeight.w700,
                    fontFeatures: const [FontFeature.tabularFigures()],
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  subtitle,
                  style: TextStyle(
                    color: palette.textSecondary,
                    fontSize: 12,
                    height: 1.4,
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

class _StartAssessmentButton extends StatelessWidget {
  const _StartAssessmentButton({
    required this.enabled,
    required this.isLoading,
    required this.onPressed,
    required this.palette,
    required this.isDark,
    this.label = 'Start Assessment',
    this.icon = Icons.arrow_forward_rounded,
  });

  final bool enabled;
  final bool isLoading;
  final VoidCallback onPressed;
  final TalentGraphPalette palette;
  final bool isDark;
  final String label;
  final IconData icon;

  @override
  Widget build(BuildContext context) {
    final backgroundColor =
        enabled || isLoading
            ? palette.accent
            : (isDark ? const Color(0xFF7C3F17) : const Color(0xFFFED7AA));
    final foregroundColor =
        enabled || isLoading
            ? (isDark ? const Color(0xFF14110F) : Colors.white)
            : (isDark ? const Color(0xFF1F1610) : const Color(0xFF9A3412));

    return SizedBox(
      width: double.infinity,
      height: 48,
      child: Material(
        color: backgroundColor,
        borderRadius: BorderRadius.circular(10),
        child: InkWell(
          onTap: enabled ? onPressed : null,
          borderRadius: BorderRadius.circular(10),
          child: Center(
            child:
                isLoading
                    ? SizedBox(
                      width: 20,
                      height: 20,
                      child: CircularProgressIndicator(
                        strokeWidth: 2.2,
                        valueColor: AlwaysStoppedAnimation<Color>(
                          foregroundColor,
                        ),
                      ),
                    )
                    : Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          label,
                          style: TextStyle(
                            color: foregroundColor,
                            fontSize: 14.5,
                            fontWeight: FontWeight.w700,
                            letterSpacing: -0.1,
                            fontFeatures: const [FontFeature.tabularFigures()],
                          ),
                        ),
                        const SizedBox(width: 8),
                        Icon(
                          icon,
                          size: 17,
                          color: foregroundColor,
                        ),
                      ],
                    ),
          ),
        ),
      ),
    );
  }
}

abstract final class _PreflightAccents {
  static Color success(bool isDark) =>
      isDark ? const Color(0xFF34D399) : const Color(0xFF059669);
  static Color successTint(bool isDark) =>
      isDark ? const Color(0xFF0D2920) : const Color(0xFFECFDF5);
  static Color successBorder(bool isDark) =>
      isDark ? const Color(0xFF1A4D3B) : const Color(0xFFA7F3D0);

  static Color warning(bool isDark) =>
      isDark ? const Color(0xFFF59E0B) : const Color(0xFFB45309);
  static Color warningTint(bool isDark) =>
      isDark ? const Color(0xFF2B1F0B) : const Color(0xFFFFFBEB);
  static Color warningBorder(bool isDark) =>
      isDark ? const Color(0xFF573C14) : const Color(0xFFFDE68A);

  static Color danger(bool isDark) =>
      isDark ? const Color(0xFFF87171) : const Color(0xFFDC2626);
  static Color dangerTint(bool isDark) =>
      isDark ? const Color(0xFF2F1418) : const Color(0xFFFEF2F2);
  static Color dangerBorder(bool isDark) =>
      isDark ? const Color(0xFF6B1F28) : const Color(0xFFFECACA);

  static Color accentTint(bool isDark) =>
      isDark ? const Color(0xFF2B1A0E) : const Color(0xFFFFF7ED);
  static Color accentBorder(bool isDark) =>
      isDark ? const Color(0xFF5C3418) : const Color(0xFFFED7AA);

  static Color cyan(bool isDark) =>
      isDark ? const Color(0xFF38BDF8) : const Color(0xFF0284C7);
  static Color cyanTint(bool isDark) =>
      isDark ? const Color(0xFF0E2533) : const Color(0xFFF0F9FF);
  static Color cyanBorder(bool isDark) =>
      isDark ? const Color(0xFF1B455E) : const Color(0xFFBAE6FD);

  static Color purple(bool isDark) =>
      isDark ? const Color(0xFFA78BFA) : const Color(0xFF7C3AED);
  static Color purpleTint(bool isDark) =>
      isDark ? const Color(0xFF1E1933) : const Color(0xFFF5F3FF);
  static Color purpleBorder(bool isDark) =>
      isDark ? const Color(0xFF392E63) : const Color(0xFFDDD6FE);
}