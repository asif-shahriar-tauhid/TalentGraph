import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:talentgraph/features/applications/presentation/talent_graph_palette.dart';
import 'package:talentgraph/features/assessments/domain/assessment_models.dart';
import 'package:talentgraph/features/assessments/presentation/assessment_preflight_screen.dart';
import 'package:talentgraph/features/assessments/presentation/assessment_result_screen.dart';
import 'package:talentgraph/features/assessments/presentation/assessment_session_closed_screen.dart';
import 'package:talentgraph/features/assessments/presentation/assessments_providers.dart';

enum AssessmentStatus {
  upcoming,
  scheduled,
  windowExpired,
  sessionClosed,
  decisionPending,
  resultPublished,
}

@immutable
class AssessmentCenterItem {
  const AssessmentCenterItem({
    required this.id,
    required this.applicationId,
    required this.referenceCode,
    required this.companyName,
    required this.roleTitle,
    required this.status,
    this.scheduledLabel,
    this.windowSubtitle,
    this.closedReasonLabel,
    this.resultSummaryLabel,
    this.jobId = 'job-1',
    this.attemptId,
    this.startsAt,
    this.endsAt,
    this.serverClockOffset = Duration.zero,
    this.overview,
  });

  final String id;
  final String applicationId;
  final String referenceCode;
  final String companyName;
  final String roleTitle;
  final AssessmentStatus status;
  final String? scheduledLabel;
  final String? windowSubtitle;
  final String? closedReasonLabel;
  final String? resultSummaryLabel;
  final String jobId;
  final String? attemptId;
  final DateTime? startsAt;
  final DateTime? endsAt;
  final Duration serverClockOffset;
  final CandidateAssessmentOverview? overview;

  bool get isUpcoming => status == AssessmentStatus.upcoming;
  bool get isScheduled => status == AssessmentStatus.scheduled;
  bool get isWindowExpired => status == AssessmentStatus.windowExpired;
  bool get isResultPublished => status == AssessmentStatus.resultPublished;
  bool get isSessionClosed =>
      status == AssessmentStatus.sessionClosed ||
      overview?.stage == CandidateAssessmentStage.sessionClosed;
  bool get isInteractive =>
      isUpcoming ||
      isScheduled ||
      isWindowExpired ||
      isResultPublished ||
      isSessionClosed;
  bool get needsLiveCountdown =>
      startsAt != null && endsAt != null && (isUpcoming || isScheduled);

  factory AssessmentCenterItem.fromOverview(
    CandidateAssessmentOverview o, {
    DateTime? now,
  }) {
    final effectiveNow = now ?? o.effectiveNow;
    final stage = o.stageAt(effectiveNow);
    final uiStatus = switch (stage) {
      CandidateAssessmentStage.upcoming => AssessmentStatus.upcoming,
      CandidateAssessmentStage.readyToStart => AssessmentStatus.scheduled,
      CandidateAssessmentStage.windowExpired => AssessmentStatus.windowExpired,
      CandidateAssessmentStage.sessionClosed => AssessmentStatus.sessionClosed,
      CandidateAssessmentStage.resultPublished =>
        AssessmentStatus.resultPublished,
      CandidateAssessmentStage.decisionPending =>
        AssessmentStatus.decisionPending,
    };

    String? scheduledLabel;
    String? windowSubtitle;
    String? closedReasonLabel;

    if (o.startsAt != null && o.endsAt != null) {
      final windowText =
          '${formatLocalWindowRange(o.startsAt!, o.endsAt!)} ${formatLocalTimezoneLabel(o.startsAt!)}';
      if (stage == CandidateAssessmentStage.upcoming) {
        final untilStart = o.startsAt!.difference(effectiveNow);
        scheduledLabel =
            'Opens in ${formatAssessmentCountdownShort(untilStart)}';
        windowSubtitle = windowText;
      } else if (stage == CandidateAssessmentStage.readyToStart) {
        final remaining = o.endsAt!.difference(effectiveNow);
        scheduledLabel =
            'Window Open · Ends ${formatLocalTimeHm(o.endsAt!)} · ${formatAssessmentCountdownShort(remaining)} left';
        windowSubtitle = windowText;
      } else if (stage == CandidateAssessmentStage.windowExpired) {
        scheduledLabel =
            'Window Closed · Ended ${formatLocalDateShort(o.endsAt!)} at ${formatLocalTimeHm(o.endsAt!)}';
        windowSubtitle = windowText;
      }
    } else if (stage == CandidateAssessmentStage.readyToStart) {
      final questionWord = o.questionCount == 1 ? 'Question' : 'Questions';
      scheduledLabel =
          o.questionCount > 0 && o.durationMinutes > 0
              ? 'Ready to start · ${o.questionCount} $questionWord · ${o.durationMinutes} min'
              : 'Assessment ready · Tap to begin';
    }

    if (stage == CandidateAssessmentStage.sessionClosed) {
      if (o.attemptId != null && o.attemptStatus == 'STARTED') {
        closedReasonLabel = 'Session closed · Attempt already started';
      } else if (!o.hasScheduleWindow && o.attemptId == null) {
        closedReasonLabel = 'Not scheduled · Assessment window unavailable';
      } else {
        closedReasonLabel = 'Session closed';
      }
    }

    return AssessmentCenterItem(
      id: o.assessmentId ?? o.applicationId,
      applicationId: o.applicationId,
      referenceCode: o.referenceCode,
      companyName: o.companyName,
      roleTitle: o.jobTitle,
      status: uiStatus,
      scheduledLabel: scheduledLabel,
      windowSubtitle: windowSubtitle,
      closedReasonLabel: closedReasonLabel,
      resultSummaryLabel: o.resultSummaryLabel,
      jobId: o.jobId,
      attemptId: o.attemptId,
      startsAt: o.startsAt,
      endsAt: o.endsAt,
      serverClockOffset: o.serverClockOffset,
      overview: o,
    );
  }
}

abstract final class TalentGraphAssessmentsSampleData {
  static const List<AssessmentCenterItem> items = [
    AssessmentCenterItem(
      id: 'assess-0',
      applicationId: 'app-0',
      referenceCode: 'ID: #TG-8492',
      companyName: 'Aether Telemetry Systems',
      roleTitle:
      'Staff Distributed Systems Engineer - High Throughput Telemetry',
      status: AssessmentStatus.resultPublished,
      resultSummaryLabel: 'Score: 118/140 (84.3%)',
      jobId: 'job-1',
    ),
    AssessmentCenterItem(
      id: 'assess-1',
      applicationId: 'app-1',
      referenceCode: 'ID: #TG-8105',
      companyName: 'Hyperion Stream Systems',
      roleTitle: 'Principal Event Streaming & Consensus Engineer',
      status: AssessmentStatus.scheduled,
      scheduledLabel: 'Assessment: Thursday, Oct 29, 2026 at 14:00 UTC',
      jobId: 'job-2',
    ),
    AssessmentCenterItem(
      id: 'assess-2',
      applicationId: 'app-2',
      referenceCode: 'ID: #TG-7210',
      companyName: 'Prisma Cloud Systems',
      roleTitle: 'Senior Rust Backend Engineer',
      status: AssessmentStatus.decisionPending,
    ),
  ];
}

class AssessmentCenterScreen extends ConsumerStatefulWidget {
  const AssessmentCenterScreen({
    super.key,
    this.assessments,
    this.onAssessmentTap,
    this.appBar,
    this.portalBadgeLabel = 'Candidate Portal',
  });

  final List<AssessmentCenterItem>? assessments;
  final ValueChanged<AssessmentCenterItem>? onAssessmentTap;
  final PreferredSizeWidget? appBar;
  final String portalBadgeLabel;

  @override
  ConsumerState<AssessmentCenterScreen> createState() =>
      _AssessmentCenterScreenState();
}

class _AssessmentCenterScreenState
    extends ConsumerState<AssessmentCenterScreen> {
  Timer? _ticker;

  @override
  void dispose() {
    _ticker?.cancel();
    _ticker = null;
    super.dispose();
  }

  void _syncTicker(bool shouldRun) {
    if (shouldRun) {
      if (_ticker != null) return;
      _ticker = Timer.periodic(const Duration(seconds: 1), (_) {
        if (!mounted) {
          _ticker?.cancel();
          _ticker = null;
          return;
        }
        setState(() {});
      });
    } else {
      _ticker?.cancel();
      _ticker = null;
    }
  }

  Future<void> _handleTap(
    BuildContext context,
    AssessmentCenterItem item,
  ) async {
    if (widget.onAssessmentTap != null) {
      widget.onAssessmentTap!(item);
      return;
    }

    final overview = item.overview;

    if (item.isResultPublished) {
      await _openPublishedResult(context, item);
      return;
    }

    if (item.isWindowExpired) {
      final closedData = TalentGraphSessionClosedSampleData.sample;
      final sessionTimeLabel =
          (item.startsAt != null && item.endsAt != null)
              ? '${formatLocalWindowRange(item.startsAt!, item.endsAt!)} ${formatLocalTimezoneLabel(item.startsAt!)}'
              : 'Scheduled window ended';
      await Navigator.of(context, rootNavigator: true).push(
        MaterialPageRoute<void>(
          builder: (_) => AssessmentSessionClosedScreen(
            data: AssessmentSessionClosedData(
              assessmentId: item.id,
              title: 'Assessment Window Closed',
              subtitle:
                  'The scheduled exam window has ended. New attempts can no longer be started.',
              companyName: item.companyName,
              isCompanyVerified: overview?.isVerifiedCompany ?? true,
              roleTitle: item.roleTitle,
              sessionTimeLabel: sessionTimeLabel,
              scopeLabel:
                  '${overview?.questionCount ?? 0} Prompts · ${overview?.durationMinutes ?? 0} min',
              supportNotice: closedData.supportNotice,
            ),
          ),
        ),
      );
      if (mounted) {
        ref.invalidate(candidateAssessmentsProvider);
      }
      return;
    }

    if (item.isSessionClosed) {
      final closedData = TalentGraphSessionClosedSampleData.sample;
      final bool isStartedAttempt =
          overview?.attemptId != null && overview?.attemptStatus == 'STARTED';
      final bool isUnscheduled =
          overview != null &&
          !overview.hasScheduleWindow &&
          overview.attemptId == null;

      final title =
          isStartedAttempt
              ? 'Assessment Session Closed'
              : isUnscheduled
                  ? 'Assessment Not Scheduled'
                  : closedData.title;
      final subtitle =
          isStartedAttempt
              ? 'A single-attempt session was already started and cannot be re-entered.'
              : isUnscheduled
                  ? 'This assessment does not have a scheduled time window configured and cannot be started.'
                  : closedData.subtitle;
      final sessionTimeLabel =
          isStartedAttempt
              ? 'Single-attempt session already started'
              : isUnscheduled
                  ? 'No scheduled window'
                  : (overview?.hasScheduleWindow == true
                      ? '${formatLocalWindowRange(overview!.startsAt!, overview.endsAt!)} ${formatLocalTimezoneLabel(overview.startsAt!)}'
                      : 'Session unavailable');

      await Navigator.of(context, rootNavigator: true).push(
        MaterialPageRoute<void>(
          builder: (_) => AssessmentSessionClosedScreen(
            data: AssessmentSessionClosedData(
              assessmentId: item.id,
              title: title,
              subtitle: subtitle,
              companyName: item.companyName,
              isCompanyVerified: overview?.isVerifiedCompany ?? true,
              roleTitle: item.roleTitle,
              sessionTimeLabel: sessionTimeLabel,
              scopeLabel:
                  '${overview?.questionCount ?? 0} Prompts · ${overview?.durationMinutes ?? 0} min',
              supportNotice: closedData.supportNotice,
            ),
          ),
        ),
      );
      if (mounted) {
        ref.invalidate(candidateAssessmentsProvider);
      }
      return;
    }

    final basePreflight = TalentGraphPreflightSampleData.sample;
    final startsAt = item.startsAt ?? overview?.startsAt;
    final endsAt = item.endsAt ?? overview?.endsAt;
    final clockOffset =
        item.serverClockOffset != Duration.zero
            ? item.serverClockOffset
            : (overview?.serverClockOffset ?? Duration.zero);

    final String timezoneLabel;
    final String scheduledDateLabel;
    final String scheduledTimeSubLabel;
    final String sessionStatusLabel;
    final bool isSessionOpen;
    final String scheduleHelperText;
    final String timerNoticeText;

    if (startsAt != null && endsAt != null) {
      final effectiveNow = DateTime.now().add(clockOffset);
      final isBeforeStart = effectiveNow.isBefore(startsAt);
      final isOpen = !isBeforeStart && effectiveNow.isBefore(endsAt);
      timezoneLabel = formatLocalTimezoneLabel(startsAt);
      scheduledDateLabel = formatLocalDateLong(startsAt);
      scheduledTimeSubLabel = formatLocalTimeRangeWithTz(startsAt, endsAt);
      sessionStatusLabel =
          isBeforeStart
              ? 'Opens in ${formatAssessmentCountdownClock(startsAt.difference(effectiveNow))}'
              : isOpen
                  ? 'Window Open'
                  : 'Window Closed';
      isSessionOpen = isOpen;
      final endLabel =
          '${formatLocalTimeHm(endsAt)} ($timezoneLabel)';
      final windowNotice =
          'This assessment is only accessible within its scheduled window and will hard-close and auto-submit automatically at $endLabel.';
      final desc = overview?.assessmentDescription?.trim() ?? '';
      scheduleHelperText = desc.isNotEmpty ? '$desc\n\n$windowNotice' : windowNotice;
      timerNoticeText =
          'Your assessment is strictly bound to the scheduled window and hard-closes/auto-submits at $endLabel.';
    } else {
      final now = DateTime.now();
      timezoneLabel = formatLocalTimezoneLabel(now);
      scheduledDateLabel = overview?.assessmentTitle ?? 'Technical Assessment';
      scheduledTimeSubLabel =
          'Single Attempt · ${overview?.durationMinutes ?? basePreflight.durationMinutes} Minutes Limit';
      sessionStatusLabel = 'Window Open';
      isSessionOpen = true;
      scheduleHelperText =
          overview?.assessmentDescription?.isNotEmpty == true
              ? overview!.assessmentDescription!
              : basePreflight.scheduleHelperText;
      timerNoticeText = basePreflight.timerNoticeText;
    }

    final preflightData = AssessmentPreflightData(
      assessmentId: item.applicationId,
      sessionStatusLabel: sessionStatusLabel,
      isSessionOpen: isSessionOpen,
      companyName: item.companyName,
      isVerifiedOrg: overview?.isVerifiedCompany ?? true,
      roleTitle: item.roleTitle,
      timezoneLabel: timezoneLabel,
      scheduledDateLabel: scheduledDateLabel,
      scheduledTimeSubLabel: scheduledTimeSubLabel,
      scheduleHelperText: scheduleHelperText,
      questionCount:
          (overview?.questionCount ?? 0) > 0
              ? overview!.questionCount
              : basePreflight.questionCount,
      questionCategoryLabel: basePreflight.questionCategoryLabel,
      durationMinutes:
          (overview?.durationMinutes ?? 0) > 0
              ? overview!.durationMinutes
              : basePreflight.durationMinutes,
      durationLimitLabel: 'Total Assessment Limit',
      timerNoticeText: timerNoticeText,
      cameraStatusLabel: basePreflight.cameraStatusLabel,
      isCameraReady: basePreflight.isCameraReady,
      cameraPrimaryNotice: basePreflight.cameraPrimaryNotice,
      cameraSecondaryNotice: basePreflight.cameraSecondaryNotice,
      microphoneStatusLabel: basePreflight.microphoneStatusLabel,
      isMicrophoneReady: basePreflight.isMicrophoneReady,
      microphonePrimaryNotice: basePreflight.microphonePrimaryNotice,
      microphoneSecondaryNotice: basePreflight.microphoneSecondaryNotice,
      consentStatement: basePreflight.consentStatement,
      footerIsolationNotice: basePreflight.footerIsolationNotice,
      startsAt: startsAt,
      endsAt: endsAt,
      serverClockOffset: clockOffset,
    );

    await Navigator.of(context, rootNavigator: true).push(
      MaterialPageRoute<void>(
        builder: (_) => AssessmentPreflightScreen(data: preflightData),
      ),
    );
    if (mounted) {
      ref.invalidate(candidateAssessmentsProvider);
    }
  }

  Future<void> _openPublishedResult(
    BuildContext context,
    AssessmentCenterItem item,
  ) async {
    final attemptId = item.attemptId;
    if (attemptId == null || attemptId.isEmpty) {
      final resultData = TalentGraphAssessmentResultSampleData.sample.copyWith(
        assessmentId: item.id,
        jobId: item.jobId,
        referenceCode: item.referenceCode.replaceFirst('ID: ', ''),
        companyName: item.companyName.toUpperCase(),
        roleTitle: item.roleTitle,
      );
      await Navigator.of(context, rootNavigator: true).push(
        MaterialPageRoute<void>(
          builder: (_) => AssessmentResultScreen(data: resultData),
        ),
      );
      return;
    }

    showDialog<void>(
      context: context,
      barrierDismissible: false,
      builder: (_) => const Center(child: CircularProgressIndicator()),
    );

    try {
      final detail = await ref.read(
        candidateAttemptResultProvider(attemptId).future,
      );
      if (!context.mounted) return;
      Navigator.of(context, rootNavigator: true).pop();

      final resultData = AssessmentResultData.fromApiDetail(
        detail: detail,
        referenceCode: item.referenceCode.replaceFirst('ID: ', ''),
        companyName: item.companyName,
        isCompanyVerified: item.overview?.isVerifiedCompany ?? true,
      );

      await Navigator.of(context, rootNavigator: true).push(
        MaterialPageRoute<void>(
          builder: (_) => AssessmentResultScreen(data: resultData),
        ),
      );
    } catch (e) {
      if (!context.mounted) return;
      Navigator.of(context, rootNavigator: true).pop();
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Failed to load assessment result: $e')),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final palette = TalentGraphPalette.of(context);

    if (widget.assessments != null) {
      final resolvedItems =
          widget.assessments!
              .map(
                (item) =>
                    item.overview != null
                        ? AssessmentCenterItem.fromOverview(item.overview!)
                        : item,
              )
              .toList();
      _syncTicker(resolvedItems.any((e) => e.needsLiveCountdown));
      return _buildBody(
        context,
        palette,
        items: resolvedItems,
        onRefresh: () async {},
      );
    }

    final asyncItems = ref.watch(candidateAssessmentsProvider);

    return asyncItems.when(
      loading: () {
        _syncTicker(false);
        return Scaffold(
          backgroundColor: palette.background,
          appBar: widget.appBar,
          body: const Center(child: CircularProgressIndicator()),
        );
      },
      error: (err, _) {
        _syncTicker(false);
        return Scaffold(
          backgroundColor: palette.background,
          appBar: widget.appBar,
          body: Center(
            child: Padding(
              padding: const EdgeInsets.all(24),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(Icons.error_outline, size: 32, color: palette.textMuted),
                  const SizedBox(height: 10),
                  Text(
                    'Could not load assessments',
                    style: TextStyle(
                      color: palette.textPrimary,
                      fontSize: 15,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    '$err',
                    textAlign: TextAlign.center,
                    style: TextStyle(color: palette.textMuted, fontSize: 12),
                  ),
                  const SizedBox(height: 14),
                  FilledButton(
                    onPressed:
                        () => ref.invalidate(candidateAssessmentsProvider),
                    child: const Text('Retry'),
                  ),
                ],
              ),
            ),
          ),
        );
      },
      data: (overviews) {
        final mapped = overviews.map(AssessmentCenterItem.fromOverview).toList();
        _syncTicker(mapped.any((e) => e.needsLiveCountdown));
        return _buildBody(
          context,
          palette,
          items: mapped,
          onRefresh: () => ref.refresh(candidateAssessmentsProvider.future),
        );
      },
    );
  }

  Widget _buildBody(
    BuildContext context,
    TalentGraphPalette palette, {
    required List<AssessmentCenterItem> items,
    required Future<void> Function() onRefresh,
  }) {
    return Scaffold(
      backgroundColor: palette.background,
      appBar: widget.appBar,
      body: SafeArea(
        top: widget.appBar == null,
        child: Align(
          alignment: Alignment.topCenter,
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 720),
            child: RefreshIndicator(
              onRefresh: onRefresh,
              child: ListView(
                physics: const AlwaysScrollableScrollPhysics(
                  parent: BouncingScrollPhysics(),
                ),
                padding: const EdgeInsets.fromLTRB(16, 14, 16, 24),
                children: [
                  _AssessmentCenterHeader(
                    portalBadgeLabel: widget.portalBadgeLabel,
                    palette: palette,
                  ),
                  const SizedBox(height: 6),
                  Text(
                    'Track assessment status for your applied roles.',
                    style: TextStyle(
                      color: palette.textMuted,
                      fontSize: 13.5,
                      fontWeight: FontWeight.w400,
                    ),
                  ),
                  const SizedBox(height: 18),
                  if (items.isEmpty)
                    _EmptyAssessmentsState(palette: palette)
                  else
                    for (var i = 0; i < items.length; i++) ...[
                      if (i > 0) const SizedBox(height: 12),
                      AssessmentCard(
                        item: items[i],
                        onTap:
                            items[i].isInteractive
                                ? () => _handleTap(context, items[i])
                                : null,
                      ),
                    ],
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _AssessmentCenterHeader extends StatelessWidget {
  const _AssessmentCenterHeader({
    required this.portalBadgeLabel,
    required this.palette,
  });

  final String portalBadgeLabel;
  final TalentGraphPalette palette;

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.center,
      children: [
        Expanded(
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              Container(
                width: 8,
                height: 8,
                decoration: BoxDecoration(
                  color: palette.accent,
                  shape: BoxShape.circle,
                ),
              ),
              const SizedBox(width: 10),
              Flexible(
                child: Text(
                  'Assessment Center',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    color: palette.textPrimary,
                    fontSize: 22,
                    fontWeight: FontWeight.w700,
                    letterSpacing: -0.4,
                  ),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(width: 10),
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4.5),
          decoration: BoxDecoration(
            color: palette.surfaceElevated,
            borderRadius: BorderRadius.circular(999),
            border: Border.all(color: palette.border, width: 1),
          ),
          child: Text(
            portalBadgeLabel,
            style: TextStyle(
              color: palette.textMuted,
              fontSize: 11.5,
              fontWeight: FontWeight.w500,
            ),
          ),
        ),
      ],
    );
  }
}

class AssessmentCard extends StatelessWidget {
  const AssessmentCard({super.key, required this.item, this.onTap});

  final AssessmentCenterItem item;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final palette = TalentGraphPalette.of(context);
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final isUpcoming = item.isUpcoming;
    final isScheduled = item.isScheduled;
    final isWindowExpired = item.isWindowExpired;
    final isResultPublished = item.isResultPublished;
    final isSessionClosed = item.isSessionClosed;
    final scheduledColor = palette.warning;
    final dangerColor =
        isDark ? const Color(0xFFF87171) : const Color(0xFFDC2626);
    final dangerTint =
        isDark ? const Color(0xFF2F1418) : const Color(0xFFFEF2F2);
    final dangerBorder =
        isDark ? const Color(0xFF6B1F28) : const Color(0xFFFECACA);

    return Material(
      color: palette.surface,
      borderRadius: BorderRadius.circular(14),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(14),
        child: Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(14),
            border: Border.all(
              color:
                  isResultPublished
                      ? palette.successBorder
                      : palette.subtleBorder,
              width: 1,
            ),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.center,
                children: [
                  Expanded(
                    child: Text(
                      item.companyName,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        color: palette.textSecondary,
                        fontSize: 12.5,
                        fontWeight: FontWeight.w500,
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Text(
                    item.referenceCode,
                    style: TextStyle(
                      color: palette.textMuted,
                      fontSize: 11.5,
                      fontWeight: FontWeight.w400,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              Text(
                item.roleTitle,
                style: TextStyle(
                  color: palette.textPrimary,
                  fontSize: 16,
                  fontWeight: FontWeight.w700,
                  letterSpacing: -0.2,
                  height: 1.3,
                ),
              ),
              const SizedBox(height: 14),
              if (isResultPublished)
                Row(
                  crossAxisAlignment: CrossAxisAlignment.center,
                  children: [
                    Icon(
                      Icons.check_circle_outline,
                      size: 16,
                      color: palette.success,
                    ),
                    const SizedBox(width: 7),
                    Expanded(
                      child: Text(
                        item.resultSummaryLabel ?? 'Result Published',
                        style: TextStyle(
                          color: palette.success,
                          fontSize: 12.5,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 12,
                        vertical: 7,
                      ),
                      decoration: BoxDecoration(
                        color: palette.accent,
                        borderRadius: BorderRadius.circular(8),
                      ),
                      child: const Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text(
                            'View Result',
                            style: TextStyle(
                              color: Color(0xFF0E0E10),
                              fontSize: 12,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                          SizedBox(width: 5),
                          Icon(
                            Icons.arrow_forward_rounded,
                            size: 14,
                            color: Color(0xFF0E0E10),
                          ),
                        ],
                      ),
                    ),
                  ],
                )
              else if (isUpcoming)
                _WindowStatusRow(
                  badgeLabel: 'Upcoming',
                  badgeForeground: scheduledColor,
                  badgeBackground: palette.warningTint,
                  badgeBorder: palette.warningBorder,
                  primaryText: item.scheduledLabel ?? 'Upcoming window',
                  primaryColor: scheduledColor,
                  secondaryText: item.windowSubtitle,
                  palette: palette,
                )
              else if (isScheduled)
                item.startsAt != null && item.endsAt != null
                    ? _WindowStatusRow(
                      badgeLabel: 'Window Open',
                      badgeForeground: palette.success,
                      badgeBackground: palette.successTint,
                      badgeBorder: palette.successBorder,
                      primaryText: item.scheduledLabel ?? 'Window Open',
                      primaryColor: palette.success,
                      secondaryText: item.windowSubtitle,
                      palette: palette,
                    )
                    : Row(
                      crossAxisAlignment: CrossAxisAlignment.center,
                      children: [
                        Icon(
                          Icons.event_available_outlined,
                          size: 16,
                          color: scheduledColor,
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            item.scheduledLabel ?? 'Assessment scheduled',
                            style: TextStyle(
                              color: scheduledColor,
                              fontSize: 12.5,
                              fontWeight: FontWeight.w500,
                              height: 1.35,
                            ),
                          ),
                        ),
                        const SizedBox(width: 12),
                        Icon(
                          Icons.arrow_forward_rounded,
                          size: 16,
                          color: palette.textMuted,
                        ),
                      ],
                    )
              else if (isWindowExpired)
                _WindowStatusRow(
                  badgeLabel: 'Window Closed',
                  badgeForeground: dangerColor,
                  badgeBackground: dangerTint,
                  badgeBorder: dangerBorder,
                  primaryText:
                      item.scheduledLabel ?? 'Scheduled exam window has ended',
                  primaryColor: palette.textSecondary,
                  secondaryText: item.windowSubtitle,
                  palette: palette,
                )
              else if (isSessionClosed)
                Row(
                  crossAxisAlignment: CrossAxisAlignment.center,
                  children: [
                    Icon(
                      Icons.lock_clock_outlined,
                      size: 15,
                      color: palette.textMuted,
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        item.closedReasonLabel ?? 'Session closed',
                        style: TextStyle(
                          color: palette.textMuted,
                          fontSize: 12.5,
                          fontWeight: FontWeight.w500,
                        ),
                      ),
                    ),
                    const SizedBox(width: 12),
                    Icon(
                      Icons.arrow_forward_rounded,
                      size: 16,
                      color: palette.textMuted,
                    ),
                  ],
                )
              else
                Row(
                  crossAxisAlignment: CrossAxisAlignment.center,
                  children: [
                    Icon(
                      Icons.access_time_rounded,
                      size: 15,
                      color: palette.textMuted,
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        'Assessment decision pending',
                        style: TextStyle(
                          color: palette.textMuted,
                          fontSize: 12.5,
                          fontWeight: FontWeight.w400,
                        ),
                      ),
                    ),
                  ],
                ),
            ],
          ),
        ),
      ),
    );
  }
}

class _WindowStatusRow extends StatelessWidget {
  const _WindowStatusRow({
    required this.badgeLabel,
    required this.badgeForeground,
    required this.badgeBackground,
    required this.badgeBorder,
    required this.primaryText,
    required this.primaryColor,
    required this.secondaryText,
    required this.palette,
  });

  final String badgeLabel;
  final Color badgeForeground;
  final Color badgeBackground;
  final Color badgeBorder;
  final String primaryText;
  final Color primaryColor;
  final String? secondaryText;
  final TalentGraphPalette palette;

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.center,
      children: [
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Wrap(
                spacing: 8,
                runSpacing: 6,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 8,
                      vertical: 3,
                    ),
                    decoration: BoxDecoration(
                      color: badgeBackground,
                      borderRadius: BorderRadius.circular(999),
                      border: Border.all(color: badgeBorder, width: 1),
                    ),
                    child: Text(
                      badgeLabel,
                      style: TextStyle(
                        color: badgeForeground,
                        fontSize: 11,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                  Text(
                    primaryText,
                    style: TextStyle(
                      color: primaryColor,
                      fontSize: 12.5,
                      fontWeight: FontWeight.w600,
                      height: 1.3,
                      fontFeatures: const [FontFeature.tabularFigures()],
                    ),
                  ),
                ],
              ),
              if (secondaryText != null && secondaryText!.isNotEmpty) ...[
                const SizedBox(height: 6),
                Text(
                  secondaryText!,
                  style: TextStyle(
                    color: palette.textMuted,
                    fontSize: 11.5,
                    fontWeight: FontWeight.w400,
                  ),
                ),
              ],
            ],
          ),
        ),
        const SizedBox(width: 12),
        Icon(
          Icons.arrow_forward_rounded,
          size: 16,
          color: palette.textMuted,
        ),
      ],
    );
  }
}

class _EmptyAssessmentsState extends StatelessWidget {
  const _EmptyAssessmentsState({required this.palette});

  final TalentGraphPalette palette;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 36),
      decoration: BoxDecoration(
        color: palette.surface,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: palette.subtleBorder, width: 1),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(
            Icons.assignment_turned_in_outlined,
            size: 32,
            color: palette.textMuted,
          ),
          const SizedBox(height: 10),
          Text(
            'No assessments yet',
            style: TextStyle(
              color: palette.textPrimary,
              fontSize: 15,
              fontWeight: FontWeight.w600,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            'Scheduled technical assessments and evaluation statuses for your applied roles will appear here.',
            textAlign: TextAlign.center,
            style: TextStyle(
              color: palette.textMuted,
              fontSize: 12.5,
              height: 1.4,
            ),
          ),
        ],
      ),
    );
  }
}