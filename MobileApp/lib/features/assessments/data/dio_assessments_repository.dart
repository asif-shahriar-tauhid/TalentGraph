import 'package:dio/dio.dart';
import 'package:talentgraph/core/data/repositories.dart';
import 'package:talentgraph/core/network/dio_client.dart';
import 'package:talentgraph/features/assessments/domain/assessment_models.dart';

class DioAssessmentsRepository implements AssessmentsRepository {
  DioAssessmentsRepository(this._dioClient);

  final DioClient _dioClient;

  // ব্যাকএন্ডের assessment.route.ts অনুযায়ী এই ৪টি কনস্ট্যান্ট মিলিয়ে নেবেন
  static const String _snapshotRouteSuffix = 'snapshots';
  static const String _audioRouteSuffix = 'audio-snapshots';
  static const String _snapshotFieldName = 'snapshot';
  static const String _audioFieldName = 'audio';

  @override
  Future<List<CandidateAssessmentOverview>> listCandidateAssessments() async {
    final response = await _dioClient.authed.get<dynamic>(
      '/candidate/applications',
      queryParameters: const {'page': 1, 'limit': 100},
    );

    final raw = response.data;
    final List<dynamic> list;
    if (raw is Map<String, dynamic> && raw['applications'] is List) {
      list = raw['applications'] as List<dynamic>;
    } else if (raw is List) {
      list = raw;
    } else {
      return const [];
    }

    final result = <CandidateAssessmentOverview>[];
    for (final item in list) {
      if (item is Map) {
        final overview = CandidateAssessmentOverview.fromApplicationJson(
          Map<String, dynamic>.from(item),
        );
        if (overview.hasAssessment) {
          result.add(overview);
        }
      }
    }
    return result;
  }

  @override
  Future<StartedAssessmentSession> startAssessment(String applicationId) async {
    final response = await _dioClient.authed.post<dynamic>(
      '/candidate/assessments/applications/$applicationId/start',
    );
    final map = Map<String, dynamic>.from(response.data as Map);
    return StartedAssessmentSession.fromJson(map);
  }

  @override
  Future<void> submitAnswer({
    required String attemptId,
    required String questionId,
    required String selectedOptionId,
    required int timeTakenSecs,
  }) async {
    await _dioClient.authed.post<dynamic>(
      '/candidate/assessments/attempts/$attemptId/answers',
      data: {
        'questionId': questionId,
        'selectedOptionId': selectedOptionId,
        'timeTakenSecs': timeTakenSecs,
      },
    );
  }

  @override
  Future<String?> uploadCameraSnapshot({
    required String attemptId,
    required String filePath,
    required int elapsedSecs,
  }) async {
    final filename = _extractFilename(filePath, fallback: 'snapshot.jpg');
    final mediaType = _resolveImageMediaType(filename);

    final formData = FormData.fromMap({
      _snapshotFieldName: await MultipartFile.fromFile(
        filePath,
        filename: filename,
        contentType: mediaType,
      ),
      'elapsedSecs': elapsedSecs.clamp(0, 86400).toString(),
    });

    final response = await _dioClient.authed.post<dynamic>(
      '/candidate/assessments/attempts/$attemptId/$_snapshotRouteSuffix',
      data: formData,
      options: Options(
        sendTimeout: const Duration(seconds: 30),
        receiveTimeout: const Duration(seconds: 30),
      ),
    );

    if (response.data is Map) {
      final map = Map<String, dynamic>.from(response.data as Map);
      return map['id']?.toString();
    }
    return null;
  }

  @override
  Future<String?> uploadAudioSnapshot({
    required String attemptId,
    required String filePath,
    required int elapsedSecs,
    required int durationSecs,
  }) async {
    final filename = _extractFilename(filePath, fallback: 'clip.m4a');
    final mediaType = _resolveAudioMediaType(filename);

    final formData = FormData.fromMap({
      _audioFieldName: await MultipartFile.fromFile(
        filePath,
        filename: filename,
        contentType: mediaType,
      ),
      'elapsedSecs': elapsedSecs.clamp(0, 86400).toString(),
      'durationSecs': durationSecs.clamp(1, 120).toString(),
    });

    final response = await _dioClient.authed.post<dynamic>(
      '/candidate/assessments/attempts/$attemptId/$_audioRouteSuffix',
      data: formData,
      options: Options(
        sendTimeout: const Duration(seconds: 30),
        receiveTimeout: const Duration(seconds: 30),
      ),
    );

    if (response.data is Map) {
      final map = Map<String, dynamic>.from(response.data as Map);
      return map['id']?.toString();
    }
    return null;
  }

  @override
  Future<void> reportIntegrityFlag({
    required String attemptId,
    required String type,
    required String description,
    String? audioSnapshotId,
  }) async {
    await _dioClient.authed.post<dynamic>(
      '/candidate/assessments/attempts/$attemptId/flags',
      data: {
        'type': type,
        'description': description,
        if (audioSnapshotId != null) 'audioSnapshotId': audioSnapshotId,
        'timestamp': DateTime.now().toUtc().toIso8601String(),
      },
    );
  }

  @override
  Future<FinalizedAssessmentSummary> submitAssessment(String attemptId) async {
    final response = await _dioClient.authed.post<dynamic>(
      '/candidate/assessments/attempts/$attemptId/submit',
    );
    final map = Map<String, dynamic>.from(response.data as Map);
    return FinalizedAssessmentSummary.fromJson(map);
  }

  @override
  Future<FinalizedAssessmentSummary> exitAssessment(
      String attemptId, {
        String flagType = 'EARLY_TAB_OR_APP_EXIT',
        String reason = 'Candidate exited the assessment early.',
      }) async {
    final response = await _dioClient.authed.post<dynamic>(
      '/candidate/assessments/attempts/$attemptId/exit',
      data: {
        'flagType': flagType,
        'reason': reason,
      },
    );
    final map = Map<String, dynamic>.from(response.data as Map);
    return FinalizedAssessmentSummary.fromJson(map);
  }

  @override
  Future<CandidateAttemptDetailModel> getAttemptResult(String attemptId) async {
    final response = await _dioClient.authed.get<dynamic>(
      '/candidate/assessments/attempts/$attemptId',
    );
    final map = Map<String, dynamic>.from(response.data as Map);
    return CandidateAttemptDetailModel.fromJson(map);
  }

  String _extractFilename(String path, {required String fallback}) {
    final normalized = path.replaceAll('\\', '/');
    final parts = normalized.split('/');
    final candidate = parts.isNotEmpty ? parts.last.trim() : '';
    return candidate.isEmpty ? fallback : candidate;
  }

  DioMediaType _resolveImageMediaType(String filename) {
    final lower = filename.toLowerCase();
    if (lower.endsWith('.png')) return DioMediaType('image', 'png');
    if (lower.endsWith('.webp')) return DioMediaType('image', 'webp');
    return DioMediaType('image', 'jpeg');
  }

  DioMediaType _resolveAudioMediaType(String filename) {
    final lower = filename.toLowerCase();
    if (lower.endsWith('.aac')) return DioMediaType('audio', 'aac');
    if (lower.endsWith('.mp3')) return DioMediaType('audio', 'mpeg');
    if (lower.endsWith('.wav')) return DioMediaType('audio', 'wav');
    if (lower.endsWith('.ogg')) return DioMediaType('audio', 'ogg');
    if (lower.endsWith('.webm')) return DioMediaType('audio', 'webm');
    if (lower.endsWith('.3gp')) return DioMediaType('audio', '3gpp');
    // .m4a এবং .mp4 উভয়ের জন্য audio/mp4
    return DioMediaType('audio', 'mp4');
  }
}