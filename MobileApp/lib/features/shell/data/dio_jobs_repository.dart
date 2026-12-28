import 'package:dio/dio.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:talentgraph/core/data/repositories.dart';
import 'package:talentgraph/core/domain/tg_models.dart';
import 'package:talentgraph/core/network/dio_client.dart';
import 'package:talentgraph/features/shell/job_brief_model.dart';

class DioJobsRepository implements JobsRepository {
  DioJobsRepository(
    this._dioClient, {
    Future<SharedPreferences> Function()? prefsLoader,
  }) : _prefsLoader = prefsLoader ?? SharedPreferences.getInstance;

  static const String bookmarksStorageKey = 'tg_bookmarked_job_ids';

  final DioClient _dioClient;
  final Future<SharedPreferences> Function() _prefsLoader;

  @override
  Future<List<JobBriefModel>> listJobs({
    String? searchTerm,
    String? category,
    String? skills,
    String? companyId,
    int page = 1,
    int limit = 100,
  }) async {
    return (await listJobsPage(
      searchTerm: searchTerm,
      category: category,
      skills: skills,
      companyId: companyId,
      page: page,
      limit: limit,
    )).jobs;
  }

  @override
  Future<JobsPageResult> listJobsPage({
    String? searchTerm,
    String? category,
    String? skills,
    String? companyId,
    int page = 1,
    int limit = 100,
  }) async {
    final queryParameters = <String, dynamic>{
      'page': page,
      'limit': limit,
    };

    void addIfNotBlank(String key, String? value) {
      final trimmed = value?.trim();
      if (trimmed != null && trimmed.isNotEmpty) {
        queryParameters[key] = trimmed;
      }
    }

    addIfNotBlank('searchTerm', searchTerm);
    addIfNotBlank('category', category);
    addIfNotBlank('skills', skills);
    addIfNotBlank('companyId', companyId);

    final response = await _dioClient.authed.get<dynamic>(
      '/jobs',
      queryParameters: queryParameters,
    );

    final rawList = _extractJobsList(response.data);
    final jobs = <JobBriefModel>[];
    if (rawList.isNotEmpty) {
      final bookmarkedIds = await _loadBookmarkedIds();
      for (final item in rawList) {
        final map = _asStringKeyedMap(item);
        if (map == null) continue;
        jobs.add(_mapBrief(map, bookmarkedIds));
      }
    }

    final meta =
        _asStringKeyedMap(response.extra['meta']) ??
        _asStringKeyedMap(_asStringKeyedMap(response.data)?['meta']);

    final resolvedPage = _parsePositiveInt(meta?['page']) ?? page;
    final resolvedLimit = _parsePositiveInt(meta?['limit']) ?? limit;
    final parsedTotal = _parseNonNegativeInt(meta?['total']);
    final parsedTotalPages = _parseNonNegativeInt(meta?['totalPages']);

    final int resolvedTotal;
    final int resolvedTotalPages;
    if (parsedTotal != null) {
      resolvedTotal = parsedTotal;
      resolvedTotalPages =
          parsedTotalPages ??
          (parsedTotal == 0 ? 0 : (parsedTotal / resolvedLimit).ceil());
    } else {
      resolvedTotal = jobs.length;
      resolvedTotalPages =
          parsedTotalPages ??
          (jobs.isEmpty
              ? (resolvedPage > 1 ? resolvedPage - 1 : 0)
              : (jobs.length < resolvedLimit
                  ? resolvedPage
                  : resolvedPage + 1));
    }

    return JobsPageResult(
      jobs: jobs,
      page: resolvedPage,
      limit: resolvedLimit,
      total: resolvedTotal,
      totalPages: resolvedTotalPages,
    );
  }

  int? _parsePositiveInt(dynamic value) {
    final parsed = _parseNonNegativeInt(value);
    return parsed != null && parsed >= 1 ? parsed : null;
  }

  int? _parseNonNegativeInt(dynamic value) {
    if (value is int) {
      return value >= 0 ? value : null;
    }
    if (value is num) {
      if (!value.isFinite) return null;
      final asInt = value.toInt();
      if (value != asInt) return null;
      return asInt >= 0 ? asInt : null;
    }
    if (value is String) {
      final parsed = int.tryParse(value.trim());
      return parsed != null && parsed >= 0 ? parsed : null;
    }
    return null;
  }

  @override
  Future<JobDetailModel?> getJobDetail(String jobId) async {
    try {
      final response = await _dioClient.authed.get<dynamic>('/jobs/$jobId');
      final map = _extractJobMap(response.data);
      if (map == null) return null;
      final id = (map['id'] as String? ?? '').trim();
      if (id.isEmpty) return null;

      final bookmarkedIds = await _loadBookmarkedIds();
      return _mapDetail(map, bookmarkedIds);
    } on DioException catch (e) {
      if (e.response?.statusCode == 404) {
        return null;
      }
      rethrow;
    }
  }

  @override
  Future<void> toggleBookmark(String jobId) async {
    final prefs = await _prefsLoader();
    final current = (prefs.getStringList(bookmarksStorageKey) ?? const <String>[])
        .toSet();
    if (!current.add(jobId)) {
      current.remove(jobId);
    }
    await prefs.setStringList(bookmarksStorageKey, current.toList());
  }

  Future<Set<String>> _loadBookmarkedIds() async {
    final prefs = await _prefsLoader();
    final list = prefs.getStringList(bookmarksStorageKey) ?? const <String>[];
    return list.toSet();
  }

  List<dynamic> _extractJobsList(dynamic raw) {
    if (raw is List) {
      return raw;
    }
    final map = _asStringKeyedMap(raw);
    if (map == null) return const [];

    if (map['jobs'] is List) {
      return map['jobs'] as List<dynamic>;
    }
    final data = map['data'];
    if (data is List) {
      return data;
    }
    final nestedData = _asStringKeyedMap(data);
    if (nestedData != null && nestedData['jobs'] is List) {
      return nestedData['jobs'] as List<dynamic>;
    }
    return const [];
  }

  Map<String, dynamic>? _extractJobMap(dynamic raw) {
    final map = _asStringKeyedMap(raw);
    if (map == null) return null;

    final dataMap = _asStringKeyedMap(map['data']);
    if (dataMap != null) {
      return _asStringKeyedMap(dataMap['job']) ?? dataMap;
    }
    return _asStringKeyedMap(map['job']) ?? map;
  }

  Map<String, dynamic>? _asStringKeyedMap(dynamic value) {
    if (value is Map<String, dynamic>) {
      return value;
    }
    if (value is Map) {
      return Map<String, dynamic>.from(value);
    }
    return null;
  }

  JobBriefModel _mapBrief(
    Map<String, dynamic> json,
    Set<String> bookmarkedIds,
  ) {
    final parsed = _parseCommonFields(json, bookmarkedIds);
    return JobBriefModel(
      jobId: parsed.jobId,
      title: parsed.title,
      company: parsed.company,
      isVerified: parsed.isVerified,
      isBookmarked: parsed.isBookmarked,
      location: parsed.location,
      jobType: parsed.jobType,
      level: parsed.level,
      postedAgo: parsed.postedAgo,
      summary: parsed.summary,
      skillChips: parsed.skillChips,
      allSkills: parsed.allSkills,
      skillCategories: parsed.skillCategories,
      createdAt: parsed.createdAt,
      workArrangement: parsed.workArrangement,
      evidenceTrailActive: parsed.evidenceTrailActive,
      evidenceTrailText: parsed.evidenceTrailText,
    );
  }

  JobDetailModel _mapDetail(
    Map<String, dynamic> json,
    Set<String> bookmarkedIds,
  ) {
    final parsed = _parseCommonFields(json, bookmarkedIds);
    final rawClosesAt = json['closesAt'] as String?;
    final closesAt =
        rawClosesAt != null ? DateTime.tryParse(rawClosesAt)?.toLocal() : null;

    return JobDetailModel(
      jobId: parsed.jobId,
      title: parsed.title,
      company: parsed.company,
      isVerified: parsed.isVerified,
      isBookmarked: parsed.isBookmarked,
      location: parsed.location,
      jobType: parsed.jobType,
      level: parsed.level,
      postedAgo: parsed.postedAgo,
      summary: parsed.summary,
      skillChips: parsed.skillChips,
      allSkills: parsed.allSkills,
      skillCategories: parsed.skillCategories,
      createdAt: parsed.createdAt,
      workArrangement: parsed.workArrangement,
      evidenceTrailActive: parsed.evidenceTrailActive,
      evidenceTrailText: parsed.evidenceTrailText,
      missionAndScope: parsed.missionAndScope,
      responsibilities: parsed.responsibilities,
      eligibilityNotes: parsed.eligibilityNotes,
      closesAt: closesAt,
      postedAt: parsed.createdAt ?? DateTime.now(),
      skillRequirements: parsed.skillRequirements,
    );
  }

  _ParsedJobFields _parseCommonFields(
    Map<String, dynamic> json,
    Set<String> bookmarkedIds,
  ) {
    final jobId = (json['id'] as String? ?? '').trim();
    final rawTitle = (json['title'] as String? ?? '').trim();
    final title = rawTitle.isNotEmpty ? rawTitle : 'Untitled Role';

    final companyMap = _asStringKeyedMap(json['company']) ?? const {};
    final rawCompanyName = (companyMap['name'] as String? ?? '').trim();
    final company =
        rawCompanyName.isNotEmpty ? rawCompanyName : 'Unknown Company';
    final verificationStatus =
        (companyMap['verificationStatus'] as String? ?? '').trim().toUpperCase();
    final isVerified = verificationStatus == 'VERIFIED';

    final rawCreatedAt = json['createdAt'] as String?;
    final createdAt =
        rawCreatedAt != null ? DateTime.tryParse(rawCreatedAt)?.toLocal() : null;
    final postedAgo = formatPostedAgo(createdAt);

    final rawDescription = (json['description'] as String? ?? '').trim();
    final missionAndScope =
        rawDescription.isNotEmpty ? rawDescription : 'No description provided.';
    final summary = _summarizeDescription(rawDescription);

    final requirementsList =
        json['requirements'] is List
            ? json['requirements'] as List<dynamic>
            : const <dynamic>[];

    final skillRequirements = <JobSkillRequirementModel>[];
    final allSkills = <String>[];
    final seenSkills = <String>{};
    final skillCategories = <String>[];
    final seenCategories = <String>{};

    for (var i = 0; i < requirementsList.length; i++) {
      final reqMap = _asStringKeyedMap(requirementsList[i]);
      if (reqMap == null) continue;

      final skillMap = _asStringKeyedMap(reqMap['skill']);
      final rawSkillName =
          (skillMap?['name'] as String? ?? reqMap['skillName'] as String? ?? '')
              .trim();
      if (rawSkillName.isEmpty) continue;

      final rawCategory = (skillMap?['category'] as String? ?? '').trim();
      if (rawCategory.isNotEmpty && seenCategories.add(rawCategory)) {
        skillCategories.add(rawCategory);
      }

      if (seenSkills.add(rawSkillName)) {
        allSkills.add(rawSkillName);
      }

      final rawReqId = (reqMap['id'] as String? ?? '').trim();
      final reqId = rawReqId.isNotEmpty ? rawReqId : '${jobId}_req_$i';
      final weight = (reqMap['weight'] as num?)?.round() ?? 0;
      final minThreshold = (reqMap['minThreshold'] as num?)?.round() ?? 0;
      final isPreferred = reqMap['isPreferred'] as bool? ?? false;

      skillRequirements.add(
        JobSkillRequirementModel(
          id: reqId,
          skillName: rawSkillName,
          weight: weight,
          minThreshold: minThreshold,
          isPreferred: isPreferred,
        ),
      );
    }

    final skillChips =
        allSkills.length <= 3
            ? List<String>.from(allSkills)
            : <String>[
              ...allSkills.take(3),
              '+${allSkills.length - 3} more',
            ];

    final assessmentMap = _asStringKeyedMap(json['assessment']);
    final assessmentId = (json['assessmentId'] as String? ?? '').trim();
    final hasAssessment = assessmentMap != null || assessmentId.isNotEmpty;

    final assessmentTitle = (assessmentMap?['title'] as String? ?? '').trim();
    final durationSecs =
        (assessmentMap?['overallDurationSecs'] as num?)?.toInt() ?? 0;
    final assessmentCountMap = _asStringKeyedMap(assessmentMap?['_count']);
    final questionCount =
        (assessmentCountMap?['questions'] as num?)?.toInt() ?? 0;
    final questionWord = questionCount == 1 ? 'question' : 'questions';

    final String evidenceTrailText;
    if (hasAssessment) {
      if (durationSecs > 0) {
        final mins = (durationSecs / 60).ceil();
        evidenceTrailText =
            questionCount > 0
                ? '${mins}m timed assessment ($questionCount $questionWord)'
                : '${mins}m timed assessment';
      } else if (assessmentTitle.isNotEmpty) {
        evidenceTrailText = 'Assessment: $assessmentTitle';
      } else {
        evidenceTrailText = 'Timed technical assessment attached';
      }
    } else {
      evidenceTrailText = 'Skill evidence profile review';
    }

    final rawEligibilityNotes = (json['eligibilityNotes'] as String? ?? '').trim();
    final String eligibilityNotes;
    if (rawEligibilityNotes.isNotEmpty) {
      eligibilityNotes = rawEligibilityNotes;
    } else if (assessmentMap != null) {
      final parts = <String>[];
      if (assessmentTitle.isNotEmpty) {
        parts.add(assessmentTitle);
      } else {
        parts.add('Timed technical assessment');
      }
      if (durationSecs > 0) {
        final mins = (durationSecs / 60).ceil();
        parts.add('${mins}m duration');
      }
      if (questionCount > 0) {
        parts.add('$questionCount $questionWord');
      }
      eligibilityNotes = 'Includes ${parts.join(' · ')}.';
    } else {
      eligibilityNotes = '';
    }

    final responsibilities = <String>[
      if (json['responsibilities'] is List)
        for (final item in json['responsibilities'] as List<dynamic>)
          if (item is String && item.trim().isNotEmpty) item.trim(),
    ];

    final workArrangement = _formatWorkArrangement(json['workArrangement']);
    final rawLocation = (json['location'] as String? ?? '').trim();
    final location = rawLocation.isNotEmpty ? rawLocation : workArrangement;
    final jobType = _formatJobType(json['jobType']);
    final rawExperienceLevel =
        (json['experienceLevel'] as String? ?? '').trim();
    final levelSource =
        rawExperienceLevel.isNotEmpty ? rawExperienceLevel : json['level'];
    final level = _formatExperienceLevel(levelSource);

    return _ParsedJobFields(
      jobId: jobId,
      title: title,
      company: company,
      isVerified: isVerified,
      isBookmarked: bookmarkedIds.contains(jobId),
      location: location,
      workArrangement: workArrangement,
      jobType: jobType,
      level: level,
      postedAgo: postedAgo,
      summary: summary,
      missionAndScope: missionAndScope,
      responsibilities: responsibilities,
      skillChips: skillChips,
      allSkills: allSkills,
      skillCategories: skillCategories,
      createdAt: createdAt,
      evidenceTrailActive: hasAssessment,
      evidenceTrailText: evidenceTrailText,
      eligibilityNotes: eligibilityNotes,
      skillRequirements: skillRequirements,
    );
  }

  String _formatWorkArrangement(dynamic raw) {
    if (raw is! String) return '';
    final value = raw.trim();
    if (value.isEmpty) return '';
    return switch (value.toUpperCase()) {
      'REMOTE' => 'Remote',
      'HYBRID' => 'Hybrid',
      'ONSITE' || 'ON_SITE' || 'ON-SITE' => 'On-site',
      _ => value,
    };
  }

  String _formatJobType(dynamic raw) {
    if (raw is! String) return '';
    final value = raw.trim();
    if (value.isEmpty) return '';
    return switch (value.toUpperCase()) {
      'FULL_TIME' || 'FULL-TIME' || 'FULLTIME' => 'Full-time',
      'CONTRACT' => 'Contract',
      'PART_TIME' || 'PART-TIME' || 'PARTTIME' => 'Part-time',
      'INTERNSHIP' => 'Internship',
      _ => value,
    };
  }

  String _formatExperienceLevel(dynamic raw) {
    if (raw is! String) return '';
    final value = raw.trim();
    if (value.isEmpty) return '';
    return switch (value.toUpperCase()) {
      'ENTRY' => 'Entry',
      'MID' || 'MID_LEVEL' || 'MID-LEVEL' => 'Mid-level',
      'SENIOR' => 'Senior',
      'STAFF' || 'STAFF_PRINCIPAL' || 'PRINCIPAL' => 'Staff & Principal',
      _ => value,
    };
  }

  String _summarizeDescription(String rawDescription) {
    final normalized = rawDescription.replaceAll(RegExp(r'\s+'), ' ').trim();
    if (normalized.isEmpty) {
      return 'No description provided.';
    }
    if (normalized.length <= 180) {
      return normalized;
    }
    return '${normalized.substring(0, 179).trimRight()}…';
  }
}

String formatPostedAgo(DateTime? createdAt, {DateTime? now}) {
  if (createdAt == null) return 'Recently';
  final reference = now ?? DateTime.now();
  final diff = reference.difference(createdAt);
  if (diff.isNegative || diff.inMinutes < 1) return 'Just now';
  if (diff.inMinutes < 60) return '${diff.inMinutes}m ago';
  if (diff.inHours < 24) return '${diff.inHours}h ago';
  if (diff.inDays < 7) return '${diff.inDays}d ago';
  if (diff.inDays < 30) return '${(diff.inDays / 7).floor()}w ago';
  return '${(diff.inDays / 30).floor()}mo ago';
}

class _ParsedJobFields {
  const _ParsedJobFields({
    required this.jobId,
    required this.title,
    required this.company,
    required this.isVerified,
    required this.isBookmarked,
    required this.location,
    required this.workArrangement,
    required this.jobType,
    required this.level,
    required this.postedAgo,
    required this.summary,
    required this.missionAndScope,
    required this.responsibilities,
    required this.skillChips,
    required this.allSkills,
    required this.skillCategories,
    required this.createdAt,
    required this.evidenceTrailActive,
    required this.evidenceTrailText,
    required this.eligibilityNotes,
    required this.skillRequirements,
  });

  final String jobId;
  final String title;
  final String company;
  final bool isVerified;
  final bool isBookmarked;
  final String location;
  final String workArrangement;
  final String jobType;
  final String level;
  final String postedAgo;
  final String summary;
  final String missionAndScope;
  final List<String> responsibilities;
  final List<String> skillChips;
  final List<String> allSkills;
  final List<String> skillCategories;
  final DateTime? createdAt;
  final bool evidenceTrailActive;
  final String evidenceTrailText;
  final String eligibilityNotes;
  final List<JobSkillRequirementModel> skillRequirements;
}
