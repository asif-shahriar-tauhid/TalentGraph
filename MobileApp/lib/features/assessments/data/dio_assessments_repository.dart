import 'package:talentgraph/core/data/repositories.dart';
import 'package:talentgraph/core/network/dio_client.dart';
import 'package:talentgraph/features/assessments/domain/assessment_models.dart';

class DioAssessmentsRepository implements AssessmentsRepository {
  DioAssessmentsRepository(this._dioClient);

  final DioClient _dioClient;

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
}