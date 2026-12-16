import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:talentgraph/app/theme/app_theme.dart';
import 'package:talentgraph/core/data/repositories.dart';
import 'package:talentgraph/core/domain/tg_enums.dart';
import 'package:talentgraph/core/domain/tg_models.dart';
import 'package:talentgraph/features/applications/presentation/skill_percentiles_screen.dart';
import 'package:talentgraph/features/auth/domain/auth_state.dart';
import 'package:talentgraph/features/auth/domain/user.dart';
import 'package:talentgraph/features/auth/presentation/auth_controller.dart';

class _SignedInAuthNotifier extends AuthController {
  @override
  AuthState build() => const AuthSignedIn(
    TalentGraphUser(
      id: 'u1',
      name: 'Candidate',
      email: 'c@example.com',
      role: 'CANDIDATE',
      status: 'ACTIVE',
    ),
  );
}

ApplicationModel _makeApplication({
  required ApplicationStatus status,
  required List<SkillPercentileModel> percentiles,
  bool hasEnoughCohortData = true,
}) {
  return ApplicationModel(
    id: 'app_1',
    referenceCode: 'REF-APP1',
    jobId: 'job_1',
    jobTitle: 'Backend Engineer',
    companyName: 'Acme Corp',
    isVerifiedCompany: true,
    location: 'Remote',
    jobType: 'Full-time',
    status: status,
    appliedAt: DateTime(2026, 3, 10),
    cvFileName: 'cv.pdf',
    cvFileSizeLabel: 'PDF',
    matchScore: 84,
    hasEnoughCohortData: hasEnoughCohortData,
    percentiles: percentiles,
  );
}

Future<void> _pumpPercentilesScreen(
  WidgetTester tester,
  ApplicationModel model,
) async {
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        authControllerProvider.overrideWith(_SignedInAuthNotifier.new),
        applicationDetailProvider('app_1').overrideWith((ref) async => model),
      ],
      child: MaterialApp(
        theme: darkTheme,
        darkTheme: darkTheme,
        themeMode: ThemeMode.dark,
        home: const SkillPercentilesScreen(applicationId: 'app_1'),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  const samplePercentiles = [
    SkillPercentileModel(
      skillName: 'Distributed Systems',
      percentile: 84,
      eligibleCohortSize: 25,
      minCohortRequired: 10,
    ),
  ];

  group('SkillPercentilesScreen visibility', () {
    for (final status in [
      ApplicationStatus.applied,
      ApplicationStatus.assessmentPending,
      ApplicationStatus.underReview,
    ]) {
      testWidgets(
        'shows percentiles whenever data exists even when status is $status',
        (WidgetTester tester) async {
          await _pumpPercentilesScreen(
            tester,
            _makeApplication(status: status, percentiles: samplePercentiles),
          );

          expect(find.text('Skill Breakdown'), findsOneWidget);
          expect(find.text('Distributed Systems'), findsOneWidget);
          expect(find.text('84th percentile'), findsOneWidget);
          expect(find.text('Evaluation In Progress'), findsNothing);
          expect(find.text('Evaluated'), findsOneWidget);
        },
      );
    }

    testWidgets(
      'shows Evaluation In Progress when status is underReview and percentiles are empty',
      (WidgetTester tester) async {
        await _pumpPercentilesScreen(
          tester,
          _makeApplication(
            status: ApplicationStatus.underReview,
            percentiles: const [],
            hasEnoughCohortData: false,
          ),
        );

        expect(find.text('Evaluation In Progress'), findsOneWidget);
        expect(find.text('In Progress'), findsOneWidget);
        expect(find.text('Skill Breakdown'), findsNothing);
      },
    );

    testWidgets(
      'shows Skill Breakdown when status is shortlisted and percentiles exist',
      (WidgetTester tester) async {
        await _pumpPercentilesScreen(
          tester,
          _makeApplication(
            status: ApplicationStatus.shortlisted,
            percentiles: samplePercentiles,
          ),
        );

        expect(find.text('Skill Breakdown'), findsOneWidget);
        expect(find.text('84th percentile'), findsOneWidget);
      },
    );

    testWidgets(
      'shows No skill data yet when status is shortlisted and percentiles are empty',
      (WidgetTester tester) async {
        await _pumpPercentilesScreen(
          tester,
          _makeApplication(
            status: ApplicationStatus.shortlisted,
            percentiles: const [],
            hasEnoughCohortData: false,
          ),
        );

        expect(find.text('Skill Breakdown'), findsOneWidget);
        expect(find.text('No skill data yet'), findsOneWidget);
        expect(find.text('Evaluation In Progress'), findsNothing);
      },
    );
  });
}
