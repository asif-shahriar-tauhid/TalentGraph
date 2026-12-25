import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:talentgraph/core/data/repositories.dart';
import 'package:talentgraph/features/assessments/domain/assessment_models.dart';
import 'package:talentgraph/features/auth/domain/auth_state.dart';
import 'package:talentgraph/features/auth/presentation/auth_controller.dart';

final candidateAssessmentsProvider =
FutureProvider.autoDispose<List<CandidateAssessmentOverview>>((ref) async {
  final userId = ref.watch(
    authControllerProvider.select((s) => s is AuthSignedIn ? s.user.id : null),
  );
  if (userId == null) return const [];
  final repo = ref.watch(assessmentsRepositoryProvider);
  return repo.listCandidateAssessments();
});

final candidateAttemptResultProvider = FutureProvider.autoDispose
    .family<CandidateAttemptDetailModel, String>((ref, attemptId) async {
  final repo = ref.watch(assessmentsRepositoryProvider);
  return repo.getAttemptResult(attemptId);
});