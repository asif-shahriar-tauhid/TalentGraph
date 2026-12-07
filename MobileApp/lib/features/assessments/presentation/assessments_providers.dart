import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:talentgraph/core/data/repositories.dart';
import 'package:talentgraph/features/assessments/domain/assessment_models.dart';

final candidateAssessmentsProvider =
FutureProvider.autoDispose<List<CandidateAssessmentOverview>>((ref) async {
  final repo = ref.watch(assessmentsRepositoryProvider);
  return repo.listCandidateAssessments();
});

final candidateAttemptResultProvider = FutureProvider.autoDispose
    .family<CandidateAttemptDetailModel, String>((ref, attemptId) async {
  final repo = ref.watch(assessmentsRepositoryProvider);
  return repo.getAttemptResult(attemptId);
});