import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:talentgraph/features/applications/presentation/talent_graph_palette.dart';
import 'package:talentgraph/features/assessments/domain/assessment_models.dart';
import 'package:talentgraph/features/assessments/presentation/assessment_preflight_screen.dart';
import 'package:talentgraph/features/assessments/presentation/assessment_result_screen.dart';
import 'package:talentgraph/features/assessments/presentation/assessment_session_closed_screen.dart';
import 'package:talentgraph/features/assessments/presentation/assessments_providers.dart';

enum AssessmentStatus { scheduled, decisionPending, resultPublished }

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
    this.resultSummaryLabel,
    this.jobId = 'job-1',
    this.attemptId,
    this.overview,
  });

  final String id;
  final String applicationId;
  final String referenceCode;
  final String companyName;
  final String roleTitle;
  final AssessmentStatus status;
  final String? scheduledLabel;
  final String? resultSummaryLabel;
  final String jobId;
  final String? attemptId;
  final CandidateAssessmentOverview? overview;

  bool get isScheduled => status == AssessmentStatus.scheduled;
  bool get isResultPublished => status == AssessmentStatus.resultPublished;
  bool get isSessionClosed =>
      overview?.stage == CandidateAssessmentStage.sessionClosed;
  bool get isInteractive =>
      isScheduled || isResultPublished || isSessionClosed;

  factory AssessmentCenterItem.fromOverview(CandidateAssessmentOverview o) {
    final stage = o.stage;
    final uiStatus = switch (stage) {
      CandidateAssessmentStage.readyToStart => AssessmentStatus.scheduled,
      CandidateAssessmentStage.resultPublished =>
      AssessmentStatus.resultPublished,
      CandidateAssessmentStage.decisionPending ||
      CandidateAssessmentStage.sessionClosed =>
      AssessmentStatus.decisionPending,
    };

    final readyLabel =
    o.questionCount > 0 && o.durationMinutes > 0
        ? 'Ready to start · ${o.questionCount} Questions · ${o.durationMinutes} min'
        : 'Assessment ready · Tap to begin';

    return AssessmentCenterItem(
      id: o.assessmentId ?? o.applicationId,
      applicationId: o.applicationId,
      referenceCode: o.referenceCode,
      companyName: o.companyName,
      roleTitle: o.jobTitle,
      status: uiStatus,
      scheduledLabel:
      stage == CandidateAssessmentStage.readyToStart ? readyLabel : null,
      resultSummaryLabel: o.resultSummaryLabel,
      jobId: o.jobId,
      attemptId: o.attemptId,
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

class AssessmentCenterScreen extends ConsumerWidget {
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

  Future<void> _handleTap(
      BuildContext context,
      WidgetRef ref,
      AssessmentCenterItem item,
      ) async {
    if (onAssessmentTap != null) {
      onAssessmentTap!(item);
      return;
    }

    final overview = item.overview;

    if (item.isResultPublished) {
      await _openPublishedResult(context, ref, item);
      return;
    }

    if (item.isSessionClosed) {
      final closedData = TalentGraphSessionClosedSampleData.sample;
      await Navigator.of(context, rootNavigator: true).push(
        MaterialPageRoute<void>(
          builder: (_) => AssessmentSessionClosedScreen(
            data: AssessmentSessionClosedData(
              assessmentId: item.id,
              title: closedData.title,
              subtitle: closedData.subtitle,
              companyName: item.companyName,
              isCompanyVerified: overview?.isVerifiedCompany ?? true,
              roleTitle: item.roleTitle,
              sessionTimeLabel: 'Single-attempt session closed',
              scopeLabel:
              '${overview?.questionCount ?? 0} Prompts · ${overview?.durationMinutes ?? 0} min',
              supportNotice: closedData.supportNotice,
            ),
          ),
        ),
      );
      ref.invalidate(candidateAssessmentsProvider);
      return;
    }

    final basePreflight = TalentGraphPreflightSampleData.sample;
    final preflightData = AssessmentPreflightData(
      assessmentId: item.applicationId,
      sessionStatusLabel: 'Session Open',
      isSessionOpen: true,
      companyName: item.companyName,
      isVerifiedOrg: overview?.isVerifiedCompany ?? true,
      roleTitle: item.roleTitle,
      timezoneLabel: 'ON-DEMAND',
      scheduledDateLabel: overview?.assessmentTitle ?? 'Technical Assessment',
      scheduledTimeSubLabel:
      'Single Attempt · ${overview?.durationMinutes ?? basePreflight.durationMinutes} Minutes Limit',
      scheduleHelperText:
      overview?.assessmentDescription?.isNotEmpty == true
          ? overview!.assessmentDescription!
          : basePreflight.scheduleHelperText,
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
      timerNoticeText: basePreflight.timerNoticeText,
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
    );

    await Navigator.of(context, rootNavigator: true).push(
      MaterialPageRoute<void>(
        builder: (_) => AssessmentPreflightScreen(data: preflightData),
      ),
    );
    ref.invalidate(candidateAssessmentsProvider);
  }

  Future<void> _openPublishedResult(
      BuildContext context,
      WidgetRef ref,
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
  Widget build(BuildContext context, WidgetRef ref) {
    final palette = TalentGraphPalette.of(context);

    if (assessments != null) {
      return _buildBody(
        context,
        ref,
        palette,
        items: assessments!,
        onRefresh: () async {},
      );
    }

    final asyncItems = ref.watch(candidateAssessmentsProvider);

    return asyncItems.when(
      loading: () => Scaffold(
        backgroundColor: palette.background,
        appBar: appBar,
        body: const Center(child: CircularProgressIndicator()),
      ),
      error: (err, _) => Scaffold(
        backgroundColor: palette.background,
        appBar: appBar,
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
                  onPressed: () => ref.invalidate(candidateAssessmentsProvider),
                  child: const Text('Retry'),
                ),
              ],
            ),
          ),
        ),
      ),
      data: (overviews) {
        final mapped =
        overviews.map(AssessmentCenterItem.fromOverview).toList();
        return _buildBody(
          context,
          ref,
          palette,
          items: mapped,
          onRefresh: () => ref.refresh(candidateAssessmentsProvider.future),
        );
      },
    );
  }

  Widget _buildBody(
      BuildContext context,
      WidgetRef ref,
      TalentGraphPalette palette, {
        required List<AssessmentCenterItem> items,
        required Future<void> Function() onRefresh,
      }) {
    return Scaffold(
      backgroundColor: palette.background,
      appBar: appBar,
      body: SafeArea(
        top: appBar == null,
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
                    portalBadgeLabel: portalBadgeLabel,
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
                            ? () => _handleTap(context, ref, items[i])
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
    final isScheduled = item.isScheduled;
    final isResultPublished = item.isResultPublished;
    final isSessionClosed = item.isSessionClosed;
    final scheduledColor =
    Theme.of(context).brightness == Brightness.dark
        ? const Color(0xFFF59E0B)
        : const Color(0xFFB45309);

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
              else if (isScheduled)
                Row(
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
                          'Session closed',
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