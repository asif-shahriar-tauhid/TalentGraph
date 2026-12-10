import 'package:dio/dio.dart';
import 'package:talentgraph/core/data/repositories.dart';
import 'package:talentgraph/core/domain/tg_enums.dart';
import 'package:talentgraph/core/domain/tg_models.dart';
import 'package:talentgraph/core/network/dio_client.dart';

class ApplicationSubmissionException implements Exception {
  const ApplicationSubmissionException(this.message, {this.statusCode});

  final String message;
  final int? statusCode;

  @override
  String toString() => message;
}

class DioApplicationsRepository implements ApplicationsRepository {
  DioApplicationsRepository(this._dioClient);

  final DioClient _dioClient;

  static String extractCvFileName(
    String? url, {
    String fallback = 'Uploaded CV',
  }) {
    final trimmed = url?.trim() ?? '';
    if (trimmed.isEmpty) return fallback;

    final uri = Uri.tryParse(trimmed);
    if (uri != null && uri.pathSegments.isNotEmpty) {
      for (var i = uri.pathSegments.length - 1; i >= 0; i--) {
        final seg = uri.pathSegments[i].trim();
        if (seg.isNotEmpty) {
          return _safeDecodeComponent(seg);
        }
      }
    }

    final normalized = trimmed.replaceAll('\\', '/');
    final parts = normalized.split('/');
    for (var i = parts.length - 1; i >= 0; i--) {
      final part = parts[i].trim();
      if (part.isNotEmpty) {
        return _safeDecodeComponent(part);
      }
    }
    return fallback;
  }

  static String _safeDecodeComponent(String value) {
    try {
      return Uri.decodeComponent(value);
    } catch (_) {
      return value;
    }
  }

  @override
  Future<List<ApplicationModel>> listApplications() async {
    final response = await _dioClient.authed.get<dynamic>(
      '/candidate/applications',
      queryParameters: const {'page': 1, 'limit': 100},
    );

    final rawList = _extractApplicationsList(response.data);
    if (rawList.isEmpty) {
      return const [];
    }

    final result = <ApplicationModel>[];
    for (final item in rawList) {
      final map = _asStringKeyedMap(item);
      if (map == null) continue;
      result.add(_mapApplication(map));
    }
    return result;
  }

  @override
  Future<ApplicationModel?> getApplication(String id) async {
    final Map<String, dynamic>? detailMap;
    try {
      final response = await _dioClient.authed.get<dynamic>(
        '/candidate/applications/$id',
      );
      detailMap = _extractApplicationMap(response.data);
    } on DioException catch (e) {
      if (e.response?.statusCode == 404) {
        return null;
      }
      rethrow;
    }

    if (detailMap == null) return null;
    final resolvedId = (detailMap['id'] as String? ?? '').trim();
    if (resolvedId.isEmpty) return null;

    var merged = detailMap;
    if (!detailMap.containsKey('percentiles')) {
      try {
        final percentilesResponse = await _dioClient.authed.get<dynamic>(
          '/applications/$id/percentiles',
        );
        final percentileMap = _asStringKeyedMap(percentilesResponse.data);
        final unwrappedPercentileMap =
            _asStringKeyedMap(percentileMap?['data']) ?? percentileMap;
        if (unwrappedPercentileMap != null) {
          merged = {
            ...detailMap,
            if (unwrappedPercentileMap.containsKey('percentiles'))
              'percentiles': unwrappedPercentileMap['percentiles'],
            if (unwrappedPercentileMap.containsKey('hasEnoughCohortData'))
              'hasEnoughCohortData':
                  unwrappedPercentileMap['hasEnoughCohortData'],
          };
        }
      } catch (_) {
        // Ignore defensive fallback failure and return available detail data.
      }
    }

    return _mapApplication(merged);
  }

  @override
  Future<ApplicationModel> applyToJob({
    required String jobId,
    String? cvFilePath,
    String? cvFileName,
  }) async {
    final fields = <String, dynamic>{'jobId': jobId};

    final trimmedPath = cvFilePath?.trim() ?? '';
    if (trimmedPath.isNotEmpty) {
      final resolvedName = _resolveUploadFilename(
        trimmedPath,
        preferredName: cvFileName,
      );
      final mediaType = _resolveCvMediaType(resolvedName, trimmedPath);
      fields['cv'] = await MultipartFile.fromFile(
        trimmedPath,
        filename: resolvedName,
        contentType: mediaType,
      );
    }

    final formData = FormData.fromMap(fields);

    try {
      final response = await _dioClient.authed.post<dynamic>(
        '/applications',
        data: formData,
        options: Options(
          sendTimeout: const Duration(seconds: 60),
          receiveTimeout: const Duration(seconds: 60),
        ),
      );

      final map = _extractApplicationMap(response.data) ?? const {};
      return _mapApplication(map, fallbackJobId: jobId);
    } on DioException catch (e) {
      throw _toSubmissionException(e);
    }
  }

  @override
  Future<String?> getProfileCvUrl() async {
    try {
      final response = await _dioClient.authed.get<dynamic>(
        '/candidate/profile',
      );
      final root = _asStringKeyedMap(response.data);
      final map = _asStringKeyedMap(root?['data']) ?? root;
      final url = (map?['cvUrl'] as String? ?? '').trim();
      return url.isNotEmpty ? url : null;
    } catch (_) {
      return null;
    }
  }

  String _resolveUploadFilename(String path, {String? preferredName}) {
    final preferred = preferredName?.trim() ?? '';
    if (preferred.isNotEmpty) return preferred;
    return extractCvFileName(path, fallback: 'cv.pdf');
  }

  DioMediaType _resolveCvMediaType(String filename, String filePath) {
    final lowerName = filename.toLowerCase();
    final lowerPath = filePath.toLowerCase();
    if (lowerName.endsWith('.pdf') ||
        (!lowerName.contains('.') && lowerPath.endsWith('.pdf'))) {
      return DioMediaType('application', 'pdf');
    }
    if (lowerName.endsWith('.docx') ||
        (!lowerName.contains('.') && lowerPath.endsWith('.docx'))) {
      return DioMediaType(
        'application',
        'vnd.openxmlformats-officedocument.wordprocessingml.document',
      );
    }
    throw const ApplicationSubmissionException(
      'Invalid file format. Only PDF (.pdf) and DOCX (.docx) documents are allowed.',
      statusCode: 400,
    );
  }

  ApplicationSubmissionException _toSubmissionException(DioException e) {
    final statusCode = e.response?.statusCode;
    final extracted = _extractErrorMessage(e.response?.data);
    if (extracted != null && extracted.isNotEmpty) {
      return ApplicationSubmissionException(extracted, statusCode: statusCode);
    }

    switch (statusCode) {
      case 409:
        return const ApplicationSubmissionException(
          'You have already applied to this job opening.',
          statusCode: 409,
        );
      case 400:
        return const ApplicationSubmissionException(
          'Please check your CV file (PDF or DOCX, max 10 MB) and try again.',
          statusCode: 400,
        );
      case 413:
        return const ApplicationSubmissionException(
          'Uploaded CV exceeds the 10 MB size limit.',
          statusCode: 413,
        );
      case 401:
      case 403:
        return ApplicationSubmissionException(
          'Your session has expired or is not authorized. Please sign in again.',
          statusCode: statusCode,
        );
      case 404:
        return const ApplicationSubmissionException(
          'This job opening is no longer available.',
          statusCode: 404,
        );
    }

    if (statusCode != null && statusCode >= 500) {
      return ApplicationSubmissionException(
        'Server error while submitting your application. Please try again.',
        statusCode: statusCode,
      );
    }

    if (e.type == DioExceptionType.connectionTimeout ||
        e.type == DioExceptionType.sendTimeout ||
        e.type == DioExceptionType.receiveTimeout ||
        e.type == DioExceptionType.connectionError) {
      return const ApplicationSubmissionException(
        'Network error. Please check your connection and try again.',
      );
    }

    return ApplicationSubmissionException(
      'Could not submit your application. Please try again.',
      statusCode: statusCode,
    );
  }

  String? _extractErrorMessage(dynamic data) {
    if (data is String) {
      final trimmed = data.trim();
      return trimmed.isNotEmpty ? trimmed : null;
    }

    final map = _asStringKeyedMap(data);
    if (map == null) return null;

    final message = (map['message'] as String? ?? '').trim();
    if (message == 'Validation Error' && map['errorSources'] is List) {
      final sources = map['errorSources'] as List<dynamic>;
      if (sources.isNotEmpty) {
        final first = _asStringKeyedMap(sources.first);
        final detail = (first?['message'] as String? ?? '').trim();
        if (detail.isNotEmpty) {
          return detail;
        }
      }
    }

    if (message.isNotEmpty) {
      return message;
    }
    return null;
  }

  List<dynamic> _extractApplicationsList(dynamic raw) {
    if (raw is List) {
      return raw;
    }
    final map = _asStringKeyedMap(raw);
    if (map == null) return const [];

    if (map['applications'] is List) {
      return map['applications'] as List<dynamic>;
    }
    final data = map['data'];
    if (data is List) {
      return data;
    }
    final nestedData = _asStringKeyedMap(data);
    if (nestedData != null && nestedData['applications'] is List) {
      return nestedData['applications'] as List<dynamic>;
    }
    return const [];
  }

  Map<String, dynamic>? _extractApplicationMap(dynamic raw) {
    final map = _asStringKeyedMap(raw);
    if (map == null) return null;

    final dataMap = _asStringKeyedMap(map['data']);
    if (dataMap != null) {
      return _asStringKeyedMap(dataMap['application']) ?? dataMap;
    }
    return _asStringKeyedMap(map['application']) ?? map;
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

  ApplicationModel _mapApplication(
    Map<String, dynamic> json, {
    String fallbackJobId = '',
  }) {
    final id = (json['id'] as String? ?? '').trim();
    final jobMap = _asStringKeyedMap(json['job']) ?? const {};
    final companyMap = _asStringKeyedMap(jobMap['company']) ?? const {};

    final jobId =
        (json['jobId'] as String? ?? jobMap['id'] as String? ?? fallbackJobId)
            .trim();
    final rawJobTitle = (jobMap['title'] as String? ?? '').trim();
    final jobTitle = rawJobTitle.isNotEmpty ? rawJobTitle : 'Untitled Role';

    final rawCompanyName = (companyMap['name'] as String? ?? '').trim();
    final companyName =
        rawCompanyName.isNotEmpty ? rawCompanyName : 'Unknown Company';
    final verificationStatus =
        (companyMap['verificationStatus'] as String? ?? '')
            .trim()
            .toUpperCase();
    final isVerifiedCompany = verificationStatus == 'VERIFIED';

    final location = _formatLocation(
      jobMap['location'],
      jobMap['workArrangement'],
    );
    final jobType = _formatJobType(jobMap['jobType']);
    final status = _mapStatus(json['status']);

    final rawCreatedAt = json['createdAt'] as String?;
    final appliedAt =
        (rawCreatedAt != null ? DateTime.tryParse(rawCreatedAt) : null)
            ?.toLocal() ??
        DateTime.now();

    final cvSnapshotUrl = (json['cvSnapshotUrl'] as String? ?? '').trim();
    final cvFileName = extractCvFileName(cvSnapshotUrl);
    final cvFileSizeLabel = _deriveFileTypeLabel(cvFileName);

    final matchScore = (json['matchScore'] as num?)?.round() ?? 0;

    final percentiles = _parsePercentiles(json['percentiles']);
    final rawHasEnough = json['hasEnoughCohortData'];
    final hasEnoughCohortData =
        rawHasEnough is bool
            ? rawHasEnough
            : percentiles.any((p) => p.isAvailable);

    return ApplicationModel(
      id: id,
      referenceCode: _deriveReferenceCode(id),
      jobId: jobId,
      jobTitle: jobTitle,
      companyName: companyName,
      isVerifiedCompany: isVerifiedCompany,
      location: location,
      jobType: jobType,
      status: status,
      appliedAt: appliedAt,
      cvFileName: cvFileName,
      cvFileSizeLabel: cvFileSizeLabel,
      matchScore: matchScore,
      hasEnoughCohortData: hasEnoughCohortData,
      percentiles: percentiles,
    );
  }

  List<SkillPercentileModel> _parsePercentiles(dynamic rawList) {
    if (rawList is! List) return const [];
    final items = <SkillPercentileModel>[];
    for (final entry in rawList) {
      final map = _asStringKeyedMap(entry);
      if (map == null) continue;
      final skillName = (map['skillName'] as String? ?? '').trim();
      if (skillName.isEmpty) continue;

      final eligibleCohortSize =
          (map['eligibleCohortSize'] as num?)?.toInt() ?? 0;
      final minCohortRequired =
          (map['minCohortRequired'] as num?)?.toInt() ?? 10;
      final percentile = (map['percentile'] as num?)?.round() ?? 0;

      items.add(
        SkillPercentileModel(
          skillName: skillName,
          percentile: percentile,
          eligibleCohortSize: eligibleCohortSize,
          minCohortRequired: minCohortRequired,
        ),
      );
    }
    return items;
  }

  ApplicationStatus _mapStatus(dynamic raw) {
    final normalized = (raw as String? ?? '').trim().toUpperCase();
    return switch (normalized) {
      'APPLIED' => ApplicationStatus.applied,
      'ASSESSMENT_PENDING' => ApplicationStatus.assessmentPending,
      'UNDER_REVIEW' => ApplicationStatus.underReview,
      'SHORTLISTED' => ApplicationStatus.shortlisted,
      'INTERVIEW' => ApplicationStatus.interview,
      'REJECTED' => ApplicationStatus.rejected,
      'WITHDRAWN' => ApplicationStatus.withdrawn,
      _ => ApplicationStatus.applied,
    };
  }

  String _formatLocation(dynamic rawLocation, dynamic rawWorkArrangement) {
    final location = (rawLocation is String ? rawLocation : '').trim();
    final arrangement = _formatWorkArrangement(rawWorkArrangement);
    if (location.isNotEmpty && arrangement.isNotEmpty) {
      if (location.toLowerCase().contains(arrangement.toLowerCase())) {
        return location;
      }
      return '$location ($arrangement)';
    }
    if (location.isNotEmpty) return location;
    if (arrangement.isNotEmpty) return arrangement;
    return 'Not specified';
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
      'PART_TIME' || 'PART-TIME' || 'PARTTIME' => 'Part-time',
      'CONTRACT' => 'Contract',
      'INTERNSHIP' => 'Internship',
      _ => value,
    };
  }

  String _deriveFileTypeLabel(String filename) {
    final lower = filename.toLowerCase();
    if (lower.endsWith('.pdf')) return 'PDF';
    if (lower.endsWith('.docx')) return 'DOCX';
    return '';
  }

  String _deriveReferenceCode(String id) {
    final clean = id.replaceAll('-', '').trim().toUpperCase();
    if (clean.isEmpty) return 'REF-APP';
    final prefix = clean.length >= 6 ? clean.substring(0, 6) : clean;
    return 'REF-$prefix';
  }
}
