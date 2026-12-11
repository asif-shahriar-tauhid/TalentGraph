import 'package:flutter/foundation.dart';

enum CandidateAssessmentStage {
  readyToStart,
  decisionPending,
  resultPublished,
  sessionClosed,
}

@immutable
class CandidateAssessmentOverview {
  const CandidateAssessmentOverview({
    required this.applicationId,
    required this.applicationStatus,
    required this.jobId,
    required this.jobTitle,
    required this.jobStatus,
    required this.companyName,
    required this.isVerifiedCompany,
    required this.appliedAt,
    this.assessmentId,
    this.assessmentTitle,
    this.assessmentDescription,
    this.overallDurationSecs = 0,
    this.questionCount = 0,
    this.maxPossibleScore,
    this.attemptId,
    this.attemptStatus,
    this.totalScore,
    this.isScorePublished = false,
    this.scorePublishedAt,
    this.startedAt,
    this.completedAt,
  });

  final String applicationId;
  final String applicationStatus;
  final String jobId;
  final String jobTitle;
  final String jobStatus;
  final String companyName;
  final bool isVerifiedCompany;
  final DateTime appliedAt;

  final String? assessmentId;
  final String? assessmentTitle;
  final String? assessmentDescription;
  final int overallDurationSecs;
  final int questionCount;
  final double? maxPossibleScore;

  final String? attemptId;
  final String? attemptStatus;
  final double? totalScore;
  final bool isScorePublished;
  final DateTime? scorePublishedAt;
  final DateTime? startedAt;
  final DateTime? completedAt;

  bool get hasAssessment =>
      (assessmentId != null && assessmentId!.isNotEmpty) || attemptId != null;

  String get referenceCode {
    final clean = applicationId.replaceAll('-', '').toUpperCase();
    final suffix = clean.length >= 4 ? clean.substring(0, 4) : clean;
    return 'ID: #TG-$suffix';
  }

  int get durationMinutes =>
      overallDurationSecs > 0 ? (overallDurationSecs / 60).ceil() : 0;

  CandidateAssessmentStage get stage {
    if (attemptId != null) {
      if (isScorePublished) {
        return CandidateAssessmentStage.resultPublished;
      }
      if (attemptStatus == 'STARTED') {
        // Backend enforces strict 1-attempt rule; an unsubmitted STARTED session cannot be re-entered.
        return CandidateAssessmentStage.sessionClosed;
      }
      return CandidateAssessmentStage.decisionPending;
    }

    if (jobStatus == 'ACTIVE' &&
        (applicationStatus == 'ASSESSMENT_PENDING' ||
            applicationStatus == 'APPLIED') &&
        assessmentId != null) {
      return CandidateAssessmentStage.readyToStart;
    }

    return CandidateAssessmentStage.sessionClosed;
  }

  String? get resultSummaryLabel {
    if (!isScorePublished || totalScore == null) return null;
    final earned = _fmtNum(totalScore!);
    if (maxPossibleScore != null && maxPossibleScore! > 0) {
      final maxStr = _fmtNum(maxPossibleScore!);
      final pct = ((totalScore! / maxPossibleScore!) * 100).toStringAsFixed(1);
      return 'Score: $earned/$maxStr ($pct%)';
    }
    return 'Score: $earned pts';
  }

  static String _fmtNum(double v) =>
      v == v.roundToDouble() ? v.toInt().toString() : v.toStringAsFixed(1);

  factory CandidateAssessmentOverview.fromApplicationJson(
      Map<String, dynamic> json,
      ) {
    final job = (json['job'] as Map?)?.cast<String, dynamic>() ?? const {};
    final company =
        (job['company'] as Map?)?.cast<String, dynamic>() ?? const {};
    final assessment = (job['assessment'] as Map?)?.cast<String, dynamic>();
    final attemptsRaw = json['assessmentAttempts'];

    Map<String, dynamic>? latestAttempt;
    if (attemptsRaw is List && attemptsRaw.isNotEmpty) {
      final first = attemptsRaw.first;
      if (first is Map) {
        latestAttempt = Map<String, dynamic>.from(first);
      }
    }

    DateTime? parseDate(dynamic raw) =>
        raw is String ? DateTime.tryParse(raw)?.toLocal() : null;

    return CandidateAssessmentOverview(
      applicationId: json['id'] as String? ?? '',
      applicationStatus:
      (json['status'] as String? ?? 'APPLIED').toUpperCase(),
      jobId: job['id'] as String? ?? (json['jobId'] as String? ?? ''),
      jobTitle: job['title'] as String? ?? 'Untitled Role',
      jobStatus: (job['status'] as String? ?? 'ACTIVE').toUpperCase(),
      companyName: company['name'] as String? ?? 'Unknown Company',
      isVerifiedCompany:
      (company['verificationStatus'] as String? ?? '').toUpperCase() ==
          'VERIFIED',
      appliedAt: parseDate(json['createdAt']) ?? DateTime.now(),
      assessmentId:
      assessment?['id'] as String? ?? job['assessmentId'] as String?,
      assessmentTitle: assessment?['title'] as String?,
      assessmentDescription: assessment?['description'] as String?,
      overallDurationSecs:
      (assessment?['overallDurationSecs'] as num?)?.toInt() ?? 0,
      questionCount: (assessment?['questionCount'] as num?)?.toInt() ?? 0,
      maxPossibleScore:
      (assessment?['maxPossibleScore'] as num?)?.toDouble(),
      attemptId: latestAttempt?['id'] as String?,
      attemptStatus:
      (latestAttempt?['status'] as String?)?.toUpperCase(),
      totalScore: (latestAttempt?['totalScore'] as num?)?.toDouble(),
      isScorePublished: latestAttempt?['isScorePublished'] as bool? ?? false,
      scorePublishedAt: parseDate(latestAttempt?['scorePublishedAt']),
      startedAt: parseDate(latestAttempt?['startedAt']),
      completedAt: parseDate(latestAttempt?['completedAt']),
    );
  }
}

@immutable
class ExamOptionModel {
  const ExamOptionModel({
    required this.id,
    required this.text,
    this.marks,
  });

  final String id;
  final String text;
  final double? marks;

  factory ExamOptionModel.fromJson(Map<String, dynamic> json) {
    return ExamOptionModel(
      id: json['id'] as String? ?? '',
      text: json['text'] as String? ?? '',
      marks: (json['marks'] as num?)?.toDouble(),
    );
  }
}

@immutable
class ExamQuestionModel {
  const ExamQuestionModel({
    required this.id,
    required this.text,
    required this.timeLimitSecs,
    required this.options,
    this.maxMarks,
  });

  final String id;
  final String text;
  final int timeLimitSecs;
  final List<ExamOptionModel> options;
  final double? maxMarks;

  factory ExamQuestionModel.fromJson(Map<String, dynamic> json) {
    final rawOpts = json['options'] as List<dynamic>? ?? const [];
    final rawMaxMarks = json['maxMarks'] ?? json['points'];
    final double? maxMarks = rawMaxMarks is num
        ? rawMaxMarks.toDouble()
        : (rawMaxMarks is String ? double.tryParse(rawMaxMarks.trim()) : null);
    return ExamQuestionModel(
      id: json['id'] as String? ?? '',
      text: json['text'] as String? ?? '',
      timeLimitSecs: (json['timeLimitSecs'] as num?)?.toInt() ?? 60,
      maxMarks: maxMarks,
      options: rawOpts
          .whereType()
          .map((e) => ExamOptionModel.fromJson(Map<String, dynamic>.from(e)))
          .toList(),
    );
  }
}

@immutable
class StartedAssessmentSession {
  const StartedAssessmentSession({
    required this.attemptId,
    required this.applicationId,
    required this.status,
    required this.startedAt,
    required this.title,
    required this.description,
    required this.overallDurationSecs,
    required this.totalQuestions,
    required this.questions,
  });

  final String attemptId;
  final String applicationId;
  final String status;
  final DateTime startedAt;
  final String title;
  final String description;
  final int overallDurationSecs;
  final int totalQuestions;
  final List<ExamQuestionModel> questions;

  factory StartedAssessmentSession.fromJson(Map<String, dynamic> json) {
    final rawQs = json['questions'] as List<dynamic>? ?? const [];
    return StartedAssessmentSession(
      attemptId: json['attemptId'] as String? ?? '',
      applicationId: json['applicationId'] as String? ?? '',
      status: (json['status'] as String? ?? 'STARTED').toUpperCase(),
      startedAt:
      DateTime.tryParse(json['startedAt'] as String? ?? '')?.toLocal() ??
          DateTime.now(),
      title: json['title'] as String? ?? 'Technical Assessment',
      description: json['description'] as String? ?? '',
      overallDurationSecs:
      (json['overallDurationSecs'] as num?)?.toInt() ?? 300,
      totalQuestions:
      (json['totalQuestions'] as num?)?.toInt() ?? rawQs.length,
      questions: rawQs
          .whereType()
          .map((e) => ExamQuestionModel.fromJson(Map<String, dynamic>.from(e)))
          .toList(),
    );
  }
}

@immutable
class FinalizedAssessmentSummary {
  const FinalizedAssessmentSummary({
    required this.attemptId,
    required this.applicationId,
    required this.status,
    required this.applicationStatus,
    required this.completedAt,
    required this.answeredCount,
    required this.totalQuestions,
    required this.isScorePublished,
    this.exitedEarly = false,
  });

  final String attemptId;
  final String applicationId;
  final String status;
  final String applicationStatus;
  final DateTime completedAt;
  final int answeredCount;
  final int totalQuestions;
  final bool isScorePublished;
  final bool exitedEarly;

  factory FinalizedAssessmentSummary.fromJson(Map<String, dynamic> json) {
    return FinalizedAssessmentSummary(
      attemptId: json['attemptId'] as String? ?? '',
      applicationId: json['applicationId'] as String? ?? '',
      status: (json['status'] as String? ?? 'COMPLETED').toUpperCase(),
      applicationStatus:
      (json['applicationStatus'] as String? ?? 'UNDER_REVIEW')
          .toUpperCase(),
      completedAt:
      DateTime.tryParse(json['completedAt'] as String? ?? '')?.toLocal() ??
          DateTime.now(),
      answeredCount: (json['answeredCount'] as num?)?.toInt() ?? 0,
      totalQuestions: (json['totalQuestions'] as num?)?.toInt() ?? 0,
      isScorePublished: json['isScorePublished'] as bool? ?? false,
      exitedEarly: json['exitedEarly'] as bool? ?? false,
    );
  }
}

@immutable
class AttemptAnswerResultModel {
  const AttemptAnswerResultModel({
    required this.questionId,
    required this.questionText,
    required this.selectedOptionId,
    required this.selectedOptionText,
    required this.timeTakenSecs,
    this.score,
    this.maxMarks,
    required this.options,
  });

  final String questionId;
  final String questionText;
  final String selectedOptionId;
  final String selectedOptionText;
  final int timeTakenSecs;
  final double? score;
  final double? maxMarks;
  final List<ExamOptionModel> options;

  factory AttemptAnswerResultModel.fromJson(Map<String, dynamic> json) {
    final rawOpts = json['options'] as List<dynamic>? ?? const [];
    return AttemptAnswerResultModel(
      questionId: json['questionId'] as String? ?? '',
      questionText: json['questionText'] as String? ?? '',
      selectedOptionId: json['selectedOptionId'] as String? ?? '',
      selectedOptionText: json['selectedOptionText'] as String? ?? '',
      timeTakenSecs: (json['timeTakenSecs'] as num?)?.toInt() ?? 0,
      score: (json['score'] as num?)?.toDouble(),
      maxMarks: (json['maxMarks'] as num?)?.toDouble(),
      options: rawOpts
          .whereType()
          .map((e) => ExamOptionModel.fromJson(Map<String, dynamic>.from(e)))
          .toList(),
    );
  }
}

@immutable
class CandidateAttemptDetailModel {
  const CandidateAttemptDetailModel({
    required this.attemptId,
    required this.applicationId,
    required this.jobId,
    required this.jobTitle,
    required this.applicationStatus,
    required this.status,
    required this.startedAt,
    this.completedAt,
    required this.isScorePublished,
    this.scorePublishedAt,
    this.totalScore,
    this.maxPossibleScore,
    required this.totalQuestions,
    required this.answeredCount,
    required this.answers,
  });

  final String attemptId;
  final String applicationId;
  final String jobId;
  final String jobTitle;
  final String applicationStatus;
  final String status;
  final DateTime startedAt;
  final DateTime? completedAt;
  final bool isScorePublished;
  final DateTime? scorePublishedAt;
  final double? totalScore;
  final double? maxPossibleScore;
  final int totalQuestions;
  final int answeredCount;
  final List<AttemptAnswerResultModel> answers;

  factory CandidateAttemptDetailModel.fromJson(Map<String, dynamic> json) {
    final job = (json['job'] as Map?)?.cast<String, dynamic>() ?? const {};
    final rawAnswers = json['answers'] as List<dynamic>? ?? const [];

    DateTime? parseDate(dynamic raw) =>
        raw is String ? DateTime.tryParse(raw)?.toLocal() : null;

    return CandidateAttemptDetailModel(
      attemptId: json['attemptId'] as String? ?? '',
      applicationId: json['applicationId'] as String? ?? '',
      jobId: job['id'] as String? ?? '',
      jobTitle: job['title'] as String? ?? '',
      applicationStatus:
      (json['applicationStatus'] as String? ?? '').toUpperCase(),
      status: (json['status'] as String? ?? '').toUpperCase(),
      startedAt: parseDate(json['startedAt']) ?? DateTime.now(),
      completedAt: parseDate(json['completedAt']),
      isScorePublished: json['isScorePublished'] as bool? ?? false,
      scorePublishedAt: parseDate(json['scorePublishedAt']),
      totalScore: (json['totalScore'] as num?)?.toDouble(),
      maxPossibleScore: (json['maxPossibleScore'] as num?)?.toDouble(),
      totalQuestions: (json['totalQuestions'] as num?)?.toInt() ?? 0,
      answeredCount: (json['answeredCount'] as num?)?.toInt() ?? 0,
      answers: rawAnswers
          .whereType()
          .map(
            (e) =>
            AttemptAnswerResultModel.fromJson(Map<String, dynamic>.from(e)),
      )
          .toList(),
    );
  }
}