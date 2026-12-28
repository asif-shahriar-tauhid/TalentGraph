import 'dart:math' as math;

import 'package:talentgraph/core/data/repositories.dart';
import 'package:talentgraph/core/domain/tg_enums.dart';
import 'package:talentgraph/core/domain/tg_models.dart';
import 'package:talentgraph/features/assessments/domain/assessment_models.dart';
import 'package:talentgraph/features/profile/domain/candidate_profile_models.dart';
import 'package:talentgraph/features/shell/job_brief_model.dart';

class MockJobsRepository implements JobsRepository {
  MockJobsRepository() : _jobs = _buildInitialJobs();

  static List<JobBriefModel> _buildInitialJobs() {
    final now = DateTime.now();
    return [
      kDummyJobs[0].copyWith(createdAt: now.subtract(const Duration(days: 2))),
      kDummyJobs[1].copyWith(createdAt: now.subtract(const Duration(days: 3))),
      kDummyJobs[2].copyWith(createdAt: now.subtract(const Duration(days: 5))),
    ];
  }

  final List<JobBriefModel> _jobs;

  @override
  Future<List<JobBriefModel>> listJobs({
    String? searchTerm,
    String? category,
    String? skills,
    String? companyId,
    int page = 1,
    int limit = 100,
  }) async =>
      (await listJobsPage(
        searchTerm: searchTerm,
        category: category,
        skills: skills,
        companyId: companyId,
        page: page,
        limit: limit,
      )).jobs;

  @override
  Future<JobsPageResult> listJobsPage({
    String? searchTerm,
    String? category,
    String? skills,
    String? companyId,
    int page = 1,
    int limit = 100,
  }) async {
    final safePage = page < 1 ? 1 : page;
    final safeLimit = limit < 1 ? 1 : limit;
    final total = _jobs.length;
    final totalPages = total == 0 ? 0 : (total / safeLimit).ceil();
    final start = (safePage - 1) * safeLimit;
    final slice =
        start >= total
            ? const <JobBriefModel>[]
            : List<JobBriefModel>.of(
              _jobs.sublist(start, math.min(start + safeLimit, total)),
            );
    return JobsPageResult(
      jobs: slice,
      page: safePage,
      limit: safeLimit,
      total: total,
      totalPages: totalPages,
    );
  }

  @override
  Future<void> toggleBookmark(String jobId) async {
    final i = _jobs.indexWhere((j) => j.jobId == jobId);
    if (i < 0) return;
    final j = _jobs[i];
    _jobs[i] = j.copyWith(isBookmarked: !j.isBookmarked);
  }

  @override
  Future<JobDetailModel?> getJobDetail(String jobId) async {
    final i = _jobs.indexWhere((j) => j.jobId == jobId);
    if (i < 0) return null;
    final j = _jobs[i];

    final skills =
        j.searchableSkills.isNotEmpty
            ? j.searchableSkills
            : const [
              'System Design',
              'Backend Architecture',
              'Distributed Systems',
            ];

    final requirements = List<JobSkillRequirementModel>.generate(
      skills.length,
      (idx) {
        final isPreferred = idx >= 3;
        final weight = switch (idx) {
          0 => 40,
          1 => 30,
          2 => 20,
          _ => 10,
        };
        return JobSkillRequirementModel(
          id: '${j.jobId}_skill_$idx',
          skillName: skills[idx],
          weight: weight,
          minThreshold: isPreferred ? 60 : 75,
          isPreferred: isPreferred,
        );
      },
    );

    final now = DateTime.now();
    return JobDetailModel(
      jobId: j.jobId,
      title: j.title,
      company: j.company,
      isVerified: j.isVerified,
      isBookmarked: j.isBookmarked,
      location: j.location,
      jobType: j.jobType,
      level: j.level,
      postedAgo: j.postedAgo,
      summary: j.summary,
      skillChips: j.skillChips,
      allSkills: j.allSkills,
      skillCategories: j.skillCategories,
      createdAt: j.createdAt,
      workArrangement: j.workArrangement,
      evidenceTrailActive: j.evidenceTrailActive,
      evidenceTrailText: j.evidenceTrailText,
      missionAndScope:
          '${j.company} is hiring a ${j.title} to own mission-critical technical architecture and production reliability. ${j.summary}',
      responsibilities: [
        'Design, build, and operate fault-tolerant services with clear latency and reliability SLOs.',
        'Collaborate directly with engineering leads on system architecture, code reviews, and technical roadmaps.',
        'Drive automated testing, observability, and performance profiling across core ${skills.first} workloads.',
        'Mentor peers through structured engineering reviews and transparent technical documentation.',
      ],
      eligibilityNotes:
          'Open to candidates who can collaborate across ${j.location} hours. Evaluation is based on objective technical evidence and weighted skill thresholds rather than keyword screening.',
      postedAt: j.createdAt ?? now.subtract(const Duration(days: 3)),
      closesAt: now.add(const Duration(days: 21)),
      skillRequirements: requirements,
    );
  }
}

class MockApplicationsRepository implements ApplicationsRepository {
  final List<ApplicationModel> _apps = [
    ApplicationModel(
      id: 'app_001',
      referenceCode: 'REF-1001',
      jobId: 'job_001',
      jobTitle: 'Staff Distributed Systems Engineer',
      companyName: 'Nexus Cloud Infrastructure',
      isVerifiedCompany: true,
      location: 'Remote (US / EU)',
      jobType: 'Full-time',
      status: ApplicationStatus.underReview,
      appliedAt: DateTime(2026, 1, 10),
      cvFileName: 'resume.pdf',
      cvFileSizeLabel: '240 KB',
      matchScore: 88,
      hasEnoughCohortData: true,
      percentiles: const [
        SkillPercentileModel(
          skillName: 'Go',
          percentile: 92,
          eligibleCohortSize: 50,
          minCohortRequired: 10,
        ),
      ],
    ),
    ApplicationModel(
      id: 'app_002',
      referenceCode: 'REF-1002',
      jobId: 'job_002',
      jobTitle: 'Lead Platform Reliability Architect',
      companyName: 'Chronos Distributed Labs',
      isVerifiedCompany: true,
      location: 'San Francisco, CA (Hybrid)',
      jobType: 'Full-time',
      status: ApplicationStatus.shortlisted,
      appliedAt: DateTime(2026, 1, 5),
      cvFileName: 'resume.pdf',
      cvFileSizeLabel: '240 KB',
      matchScore: 91,
      hasEnoughCohortData: true,
      percentiles: const [
        SkillPercentileModel(
          skillName: 'Go',
          percentile: 88,
          eligibleCohortSize: 50,
          minCohortRequired: 10,
        ),
        SkillPercentileModel(
          skillName: 'Distributed Systems',
          percentile: 82,
          eligibleCohortSize: 50,
          minCohortRequired: 10,
        ),
        SkillPercentileModel(
          skillName: 'Concurrency',
          percentile: 74,
          eligibleCohortSize: 50,
          minCohortRequired: 10,
        ),
        SkillPercentileModel(
          skillName: 'Kubernetes',
          percentile: 61,
          eligibleCohortSize: 50,
          minCohortRequired: 10,
        ),
      ],
    ),
  ];
  @override
  Future<List<ApplicationModel>> listApplications() async => List.of(_apps);
  @override
  Future<ApplicationModel?> getApplication(String id) async {
    try {
      return _apps.firstWhere((a) => a.id == id);
    } catch (_) {
      return null;
    }
  }

  @override
  Future<ApplicationModel> applyToJob({
    required String jobId,
    String? cvFilePath,
    String? cvFileName,
  }) async {
    final created = ApplicationModel(
      id: 'app_${DateTime.now().millisecondsSinceEpoch}',
      referenceCode: 'REF-${_apps.length + 1001}',
      jobId: jobId,
      jobTitle: 'Technical Role',
      companyName: 'TalentGraph Partner',
      isVerifiedCompany: true,
      location: 'Remote',
      jobType: 'Full-time',
      status: ApplicationStatus.applied,
      appliedAt: DateTime.now(),
      cvFileName:
          (cvFileName != null && cvFileName.trim().isNotEmpty)
              ? cvFileName.trim()
              : 'resume.pdf',
      cvFileSizeLabel: 'PDF',
      matchScore: 85,
      hasEnoughCohortData: false,
      percentiles: const [],
    );
    _apps.insert(0, created);
    return created;
  }

  @override
  Future<String?> getProfileCvUrl() async =>
      'https://mock.talentgraph.dev/cvs/resume.pdf';
}

class MockAssessmentsRepository implements AssessmentsRepository {
  @override
  Future<List<CandidateAssessmentOverview>> listCandidateAssessments() async =>
      const [];

  @override
  Future<StartedAssessmentSession> startAssessment(String applicationId) async {
    throw UnimplementedError('Mock startAssessment not configured');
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
  }) async =>
      'mock_snapshot_${DateTime.now().millisecondsSinceEpoch}';

  @override
  Future<String?> uploadAudioSnapshot({
    required String attemptId,
    required String filePath,
    required int elapsedSecs,
    required int durationSecs,
  }) async =>
      'mock_audio_${DateTime.now().millisecondsSinceEpoch}';

  @override
  Future<void> reportIntegrityFlag({
    required String attemptId,
    required String type,
    required String description,
    String? audioSnapshotId,
  }) async {}

  @override
  Future<FinalizedAssessmentSummary> submitAssessment(String attemptId) async {
    throw UnimplementedError('Mock submitAssessment not configured');
  }

  @override
  Future<FinalizedAssessmentSummary> exitAssessment(
      String attemptId, {
        String flagType = 'EARLY_TAB_OR_APP_EXIT',
        String reason = 'Candidate exited the assessment early.',
      }) async {
    throw UnimplementedError('Mock exitAssessment not configured');
  }

  @override
  Future<CandidateAttemptDetailModel> getAttemptResult(String attemptId) async {
    throw UnimplementedError('Mock getAttemptResult not configured');
  }
}

class MockNotificationsRepository implements NotificationsRepository {
  final List<NotificationItemModel> _items = [
    NotificationItemModel(
      id: 'notif-1',
      category: 'ASSESSMENT_INVITE',
      title: 'Assessment Required: Staff Distributed Systems Engineer',
      message:
      'Your application to Aether Telemetry Systems for Staff Distributed Systems Engineer was received. Complete the required assessment on mobile.',
      targetUrl: '/candidate/applications',
      isRead: false,
      createdAt: DateTime.now().subtract(const Duration(minutes: 15)),
    ),
    NotificationItemModel(
      id: 'notif-2',
      category: 'APPLICATION_STATUS',
      title: 'Application Update: Senior Rust Backend Engineer',
      message:
      'Your application to Prisma Cloud Systems for Senior Rust Backend Engineer is now SHORTLISTED.',
      targetUrl: '/candidate/applications',
      isRead: false,
      createdAt: DateTime.now().subtract(const Duration(hours: 2)),
    ),
    NotificationItemModel(
      id: 'notif-3',
      category: 'APPLICATION',
      title: 'Application Submitted: Lead Site Reliability Engineer',
      message:
      'Your application to Nexus Global Infrastructure for Lead Site Reliability Engineer has been submitted.',
      targetUrl: '/candidate/applications',
      isRead: true,
      createdAt: DateTime.now().subtract(const Duration(days: 2)),
    ),
  ];

  @override
  Future<List<NotificationItemModel>> listNotifications() async =>
      List.of(_items);

  @override
  Future<int> getUnreadCount() async =>
      _items.where((n) => !n.isRead).length;

  @override
  Future<void> markRead(String id) async {
    final i = _items.indexWhere((n) => n.id == id);
    if (i < 0) return;
    _items[i] = _items[i].copyWith(isRead: true);
  }

  @override
  Future<void> markAllRead() async {
    for (var i = 0; i < _items.length; i++) {
      _items[i] = _items[i].copyWith(isRead: true);
    }
  }

  @override
  Future<void> registerDeviceToken({
    required String token,
    required String platform,
  }) async {}

  @override
  Future<void> unregisterDeviceToken({required String token}) async {}
}

class MockCandidateProfileRepository implements CandidateProfileRepository {
  CandidateProfileModel _profile = CandidateProfileModel(
    id: 'cand_mock_001',
    userId: 'user_mock_001',
    name: 'Alex Chen',
    email: 'alex.chen.dev@example.com',
    headline: 'Distributed systems engineer',
    education: const [
      CandidateEducationItem(
        institution: 'University of Example',
        degree: 'BSc',
        fieldOfStudy: 'Computer Science',
        endDate: '2022',
      ),
    ],
    links: const {'github': 'https://github.com/alexchen-dev'},
    cvUrl: 'https://mock.talentgraph.dev/cvs/resume.pdf',
  );

  @override
  Future<CandidateProfileModel> getProfile() async => _profile;

  @override
  Future<CandidateProfileModel> updateCandidateProfile({
    String? headline,
    List<CandidateEducationItem>? education,
    Map<String, String>? links,
  }) async {
    _profile = _profile.copyWith(
      headline: headline?.trim() ?? _profile.headline,
      education: education ?? _profile.education,
      links: links ?? _profile.links,
    );
    return _profile;
  }

  @override
  Future<String> updateUserName(String name) async {
    final error = CandidateProfileValidator.validateName(name);
    if (error != null) {
      throw CandidateProfileException(
        error,
        statusCode: 400,
        fieldErrors: {'name': error},
      );
    }
    final trimmed = name.trim();
    _profile = _profile.copyWith(name: trimmed);
    return trimmed;
  }

  @override
  Future<String> uploadProfileImage({
    required String filePath,
    String? fileName,
  }) async {
    final resolvedName =
        (fileName?.trim().isNotEmpty ?? false) ? fileName!.trim() : filePath;
    final error = CandidateProfileValidator.validateAvatarFile(
      fileName: resolvedName,
      filePath: filePath,
    );
    if (error != null) {
      throw CandidateProfileException(error, statusCode: 400);
    }
    final url =
        'https://mock.talentgraph.dev/avatars/${DateTime.now().millisecondsSinceEpoch}.jpg';
    _profile = _profile.copyWith(imageUrl: url);
    return url;
  }

  @override
  Future<void> deleteProfileImage() async {
    _profile = _profile.copyWith(imageUrl: null);
  }
}