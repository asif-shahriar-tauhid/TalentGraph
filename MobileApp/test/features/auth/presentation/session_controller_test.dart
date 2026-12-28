import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:talentgraph/app/router/app_router.dart';
import 'package:talentgraph/core/data/repositories.dart';
import 'package:talentgraph/core/domain/tg_enums.dart';
import 'package:talentgraph/core/domain/tg_models.dart';
import 'package:talentgraph/core/network/dio_client.dart';
import 'package:talentgraph/core/storage/token_store.dart';
import 'package:talentgraph/features/assessments/domain/assessment_models.dart';
import 'package:talentgraph/features/assessments/presentation/assessments_providers.dart';
import 'package:talentgraph/features/auth/data/auth_api.dart';
import 'package:talentgraph/features/auth/data/auth_repository.dart';
import 'package:talentgraph/features/auth/domain/auth_state.dart';
import 'package:talentgraph/features/auth/domain/user.dart';
import 'package:talentgraph/features/auth/presentation/auth_controller.dart';
import 'package:talentgraph/features/auth/presentation/auth_strings.dart';
import 'package:talentgraph/features/auth/presentation/session_controller.dart';
import 'package:talentgraph/features/profile/domain/candidate_profile_models.dart';
import 'package:talentgraph/features/profile/presentation/candidate_profile_controller.dart';
import 'package:talentgraph/features/shell/data/dio_jobs_repository.dart';
import 'package:talentgraph/features/shell/job_brief_model.dart';
import 'package:talentgraph/features/shell/jobs_discovery_screen.dart';
import 'package:talentgraph/features/subscription/subscription_controller.dart';
import 'package:talentgraph/main.dart';

class _MemoryTokenStore implements TokenStore {
  final Map<String, String> _store = {};
  int clearAllCount = 0;

  @override
  Future<String?> readAccessToken() async => _store['access_token'];

  @override
  Future<void> writeAccessToken(String token) async {
    _store['access_token'] = token;
  }

  @override
  Future<void> deleteAccessToken() async {
    _store.remove('access_token');
  }

  @override
  Future<String?> readRefreshToken() async => _store['refresh_token'];

  @override
  Future<void> writeRefreshToken(String token) async {
    _store['refresh_token'] = token;
  }

  @override
  Future<void> deleteRefreshToken() async {
    _store.remove('refresh_token');
  }

  @override
  Future<void> clearAll() async {
    clearAllCount++;
    _store.clear();
  }
}

class _StubHttpAdapter implements HttpClientAdapter {
  _StubHttpAdapter(this._handler);

  final Future<ResponseBody> Function(RequestOptions options) _handler;
  final List<RequestOptions> requests = [];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    return _handler(options);
  }

  @override
  void close({bool force = false}) {}
}

class _NoopRefreshHandler implements AuthRefreshHandler {
  @override
  Future<String?> get accessToken async => 'access-token';

  int unauthorizedCalls = 0;

  @override
  Future<void> onUnauthorized() async {
    unauthorizedCalls++;
  }
}

class _SlowAuthApi extends AuthApi {
  _SlowAuthApi(super.client, this._getMeCompleter);

  final Completer<Map<String, dynamic>> _getMeCompleter;

  @override
  Future<Map<String, dynamic>> getMe() => _getMeCompleter.future;
}

class _AccountScopedJobsRepo implements JobsRepository {
  _AccountScopedJobsRepo(this._tokenStore, this._jobsByToken);

  final TokenStore _tokenStore;
  final Map<String, List<JobBriefModel>> _jobsByToken;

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
    final token = await _tokenStore.readAccessToken() ?? '';
    final jobs = _jobsByToken[token] ?? const [];
    return JobsPageResult(
      jobs: jobs,
      page: page,
      limit: limit,
      total: jobs.length,
      totalPages: jobs.isEmpty ? 0 : 1,
    );
  }

  @override
  Future<JobDetailModel?> getJobDetail(String jobId) async => null;

  @override
  Future<void> toggleBookmark(String jobId) async {}
}

class _AccountScopedApplicationsRepo implements ApplicationsRepository {
  _AccountScopedApplicationsRepo(this._tokenStore, this._appsByToken);

  final TokenStore _tokenStore;
  final Map<String, List<ApplicationModel>> _appsByToken;

  @override
  Future<List<ApplicationModel>> listApplications() async {
    final token = await _tokenStore.readAccessToken() ?? '';
    return _appsByToken[token] ?? const [];
  }

  @override
  Future<ApplicationModel?> getApplication(String id) async => null;

  @override
  Future<ApplicationModel> applyToJob({
    required String jobId,
    String? cvFilePath,
    String? cvFileName,
  }) => throw UnimplementedError();

  @override
  Future<String?> getProfileCvUrl() async => null;
}

class _AccountScopedAssessmentsRepo implements AssessmentsRepository {
  _AccountScopedAssessmentsRepo(this._tokenStore);

  final TokenStore _tokenStore;

  @override
  Future<List<CandidateAssessmentOverview>> listCandidateAssessments() async {
    final token = await _tokenStore.readAccessToken() ?? '';
    if (token.isEmpty) return const [];
    return [
      CandidateAssessmentOverview(
        applicationId: 'app-$token',
        applicationStatus: 'ASSESSMENT_PENDING',
        jobId: 'job-$token',
        jobTitle: 'Role for $token',
        jobStatus: 'ACTIVE',
        companyName: 'Company $token',
        isVerifiedCompany: true,
        appliedAt: DateTime(2026, 1, 1),
        assessmentId: 'asm-$token',
        assessmentTitle: 'Assessment $token',
        overallDurationSecs: 900,
        questionCount: 5,
        attemptId: null,
        attemptStatus: null,
        totalScore: null,
        isScorePublished: false,
      ),
    ];
  }

  @override
  Future<StartedAssessmentSession> startAssessment(String applicationId) =>
      throw UnimplementedError();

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
  }) async => null;

  @override
  Future<String?> uploadAudioSnapshot({
    required String attemptId,
    required String filePath,
    required int elapsedSecs,
    required int durationSecs,
  }) async => null;

  @override
  Future<void> reportIntegrityFlag({
    required String attemptId,
    required String type,
    required String description,
    String? audioSnapshotId,
  }) async {}

  @override
  Future<FinalizedAssessmentSummary> submitAssessment(String attemptId) =>
      throw UnimplementedError();

  @override
  Future<FinalizedAssessmentSummary> exitAssessment(
    String attemptId, {
    String flagType = 'EARLY_TAB_OR_APP_EXIT',
    String reason = 'Exited',
  }) => throw UnimplementedError();

  @override
  Future<CandidateAttemptDetailModel> getAttemptResult(String attemptId) =>
      throw UnimplementedError();
}

class _AccountScopedCandidateProfileRepo implements CandidateProfileRepository {
  _AccountScopedCandidateProfileRepo(this._tokenStore, this._profilesByToken);

  final TokenStore _tokenStore;
  final Map<String, CandidateProfileModel> _profilesByToken;

  @override
  Future<CandidateProfileModel> getProfile() async {
    final token = await _tokenStore.readAccessToken() ?? '';
    return _profilesByToken[token] ??
        CandidateProfileModel(
          id: 'empty',
          userId: 'empty',
          name: '',
          email: '',
        );
  }

  @override
  Future<CandidateProfileModel> updateCandidateProfile({
    String? headline,
    List<CandidateEducationItem>? education,
    Map<String, String>? links,
  }) => throw UnimplementedError();

  @override
  Future<String> updateUserName(String name) => throw UnimplementedError();

  @override
  Future<String> uploadProfileImage({
    required String filePath,
    String? fileName,
  }) => throw UnimplementedError();

  @override
  Future<void> deleteProfileImage() => throw UnimplementedError();
}

class _TestAuthController extends AuthController {
  @override
  AuthState build() => const AuthSignedOut();
}

ResponseBody _jsonBody(Object data, int statusCode) {
  return ResponseBody.fromString(
    jsonEncode(data),
    statusCode,
    headers: {
      Headers.contentTypeHeader: ['application/json'],
    },
  );
}

JobBriefModel _makeJob(String id, String title) => JobBriefModel(
  jobId: id,
  title: title,
  company: 'Company $id',
  isVerified: true,
  isBookmarked: false,
  location: 'Remote',
  jobType: 'Full-time',
  level: 'Senior',
  postedAgo: '1d ago',
  summary: 'Summary $id',
  skillChips: const ['Dart'],
  evidenceTrailActive: true,
  evidenceTrailText: 'Timed assessment',
);

ApplicationModel _makeApp(String id, String jobId, String title) =>
    ApplicationModel(
      id: id,
      referenceCode: 'REF-$id',
      jobId: jobId,
      jobTitle: title,
      companyName: 'Company $jobId',
      isVerifiedCompany: true,
      location: 'Remote',
      jobType: 'Full-time',
      status: ApplicationStatus.applied,
      appliedAt: DateTime(2026, 1, 1),
      cvFileName: 'cv.pdf',
      cvFileSizeLabel: 'PDF',
      matchScore: 80,
      hasEnoughCohortData: false,
      percentiles: const [],
    );

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  group('Finding 7: SessionController & feature isolation', () {
    test('auth feature does not import feature internals or repositories', () {
      final authDir = Directory('lib/features/auth');
      expect(authDir.existsSync(), isTrue);

      final forbiddenImports = [
        'features/shell',
        'features/subscription',
        'features/applications',
        'features/assessments',
        'features/notifications',
        'features/profile',
        'core/data/repositories.dart',
      ];

      final files = authDir
          .listSync(recursive: true)
          .whereType<File>()
          .where((f) => f.path.endsWith('.dart'));

      for (final file in files) {
        final content = file.readAsStringSync();
        for (final forbidden in forbiddenImports) {
          expect(
            content.contains(forbidden),
            isFalse,
            reason: '${file.path} must not import $forbidden',
          );
        }
      }
    });

    test(
      'signOut sends refreshToken on plain client, clears tokens/bookmarks/premium and resets providers even offline',
      () async {
        SharedPreferences.setMockInitialValues({
          DioJobsRepository.bookmarksStorageKey: ['job_a', 'job_b'],
        });
        final tokenStore = _MemoryTokenStore();
        await tokenStore.writeAccessToken('at_user_a');
        await tokenStore.writeRefreshToken('rt_user_a');

        final jobsRepo = _AccountScopedJobsRepo(tokenStore, {
          'at_user_a': [_makeJob('job_a', 'Job A')],
        });
        final appsRepo = _AccountScopedApplicationsRepo(tokenStore, {
          'at_user_a': [_makeApp('app_a', 'job_a', 'Job A')],
        });
        final assessmentsRepo = _AccountScopedAssessmentsRepo(tokenStore);
        final profileRepo = _AccountScopedCandidateProfileRepo(tokenStore, {
          'at_user_a': CandidateProfileModel(
            id: 'cand_a',
            userId: 'user_a',
            name: 'User A',
            email: 'a@example.com',
            headline: 'Secret Headline A',
          ),
        });

        final container = ProviderContainer(
          overrides: [
            ...buildAppProviderOverrides(),
            tokenStoreProvider.overrideWithValue(tokenStore),
            authControllerProvider.overrideWith(_TestAuthController.new),
            jobsRepositoryProvider.overrideWithValue(jobsRepo),
            applicationsRepositoryProvider.overrideWithValue(appsRepo),
            assessmentsRepositoryProvider.overrideWithValue(assessmentsRepo),
            candidateProfileRepositoryProvider.overrideWithValue(profileRepo),
          ],
        );
        addTearDown(container.dispose);

        final authController =
            container.read(authControllerProvider.notifier);
        final plainRequests = <RequestOptions>[];
        var authedLogoutCalled = false;

        authController.dioClient.plain.httpClientAdapter = _StubHttpAdapter((
          options,
        ) async {
          plainRequests.add(options);
          throw DioException(
            requestOptions: options,
            type: DioExceptionType.connectionError,
            error: 'offline',
          );
        });
        authController.dioClient.authed.httpClientAdapter = _StubHttpAdapter((
          options,
        ) async {
          if (options.path == '/auth/logout') {
            authedLogoutCalled = true;
          }
          return _jsonBody({'success': true, 'data': null}, 200);
        });

        authController.setRepositoryForTesting(
          AuthRepository(api: AuthApi(authController.dioClient), tokenStore: tokenStore),
        );

        const userA = TalentGraphUser(
          id: 'user_a',
          name: 'User A',
          email: 'a@example.com',
          role: 'CANDIDATE',
          status: 'ACTIVE',
          subscriptionPlan: SubscriptionPlan.premium,
        );
        container.read(sessionControllerProvider.notifier).beginSession(userA);
        authController.setStateForTesting(const AuthSignedIn(userA));

        expect(container.read(subscriptionControllerProvider).isPremium, isTrue);
        expect((await container.read(jobsListProvider.future)).length, 1);
        expect((await container.read(applicationsListProvider.future)).length, 1);
        expect(container.read(appliedJobIdsProvider), {'job_a'});
        expect(
          (await container.read(candidateAssessmentsProvider.future)).length,
          1,
        );
        expect(
          (await container.read(candidateProfileProvider.future)).name,
          'User A',
        );

        await container.read(sessionControllerProvider.notifier).signOut();

        expect(authedLogoutCalled, isFalse);
        expect(plainRequests.length, 1);
        expect(plainRequests.first.path, '/auth/logout');
        expect(plainRequests.first.data, {'refreshToken': 'rt_user_a'});

        expect(await tokenStore.readAccessToken(), isNull);
        expect(await tokenStore.readRefreshToken(), isNull);
        final prefs = await SharedPreferences.getInstance();
        expect(prefs.getStringList(DioJobsRepository.bookmarksStorageKey), isNull);
        expect(container.read(subscriptionControllerProvider).isPremium, isFalse);
        expect(container.read(authControllerProvider), isA<AuthSignedOut>());

        expect(await container.read(jobsListProvider.future), isEmpty);
        expect(await container.read(applicationsListProvider.future), isEmpty);
        expect(container.read(appliedJobIdsProvider), isEmpty);
        expect((await container.read(candidateProfileProvider.future)).name, '');
      },
    );

    test(
      'DioClient discards in-flight responses and errors from previous session epoch',
      () async {
        final store = _MemoryTokenStore();
        await store.writeAccessToken('old-access');
        await store.writeRefreshToken('old-refresh');
        final refreshHandler = _NoopRefreshHandler();
        final client = DioClient(
          tokenStore: store,
          refreshHandler: refreshHandler,
        );

        final requestStarted = Completer<void>();
        final responseGate = Completer<void>();
        client.authed.httpClientAdapter = _StubHttpAdapter((options) async {
          if (!requestStarted.isCompleted) {
            requestStarted.complete();
          }
          await responseGate.future;
          return _jsonBody({'success': true, 'data': {'secret': 'A'}}, 200);
        });

        final inFlight = client.authed.get('/candidate/applications');
        await requestStarted.future;

        client.advanceSession();
        responseGate.complete();

        await expectLater(
          inFlight,
          throwsA(
            isA<DioException>()
                .having((e) => e.type, 'type', DioExceptionType.cancel)
                .having((e) => e.error, 'error', isA<StaleSessionException>()),
          ),
        );

        // Also verify an in-flight error response from a previous epoch is discarded.
        final errRequestStarted = Completer<void>();
        final errGate = Completer<void>();
        client.authed.httpClientAdapter = _StubHttpAdapter((options) async {
          if (!errRequestStarted.isCompleted) {
            errRequestStarted.complete();
          }
          await errGate.future;
          return _jsonBody({'success': false, 'statusCode': 401}, 401);
        });

        final inFlightErr = client.authed.get('/candidate/applications');
        await errRequestStarted.future;

        client.advanceSession();
        errGate.complete();

        await expectLater(
          inFlightErr,
          throwsA(
            isA<DioException>()
                .having((e) => e.type, 'type', DioExceptionType.cancel)
                .having((e) => e.error, 'error', isA<StaleSessionException>()),
          ),
        );
        expect(refreshHandler.unauthorizedCalls, 0);
      },
    );

    test(
      'DioClient aborts mid-flight token refresh if session advances before refresh completes',
      () async {
        final store = _MemoryTokenStore();
        await store.writeAccessToken('old-access');
        await store.writeRefreshToken('old-refresh');
        final refreshHandler = _NoopRefreshHandler();
        final client = DioClient(
          tokenStore: store,
          refreshHandler: refreshHandler,
        );

        final refreshGate = Completer<void>();
        client.authed.httpClientAdapter = _StubHttpAdapter((options) async {
          return _jsonBody({'success': false, 'statusCode': 401}, 401);
        });
        client.plain.httpClientAdapter = _StubHttpAdapter((options) async {
          await refreshGate.future;
          return _jsonBody({
            'success': true,
            'data': {
              'accessToken': 'stale-new-access',
              'refreshToken': 'stale-new-refresh',
            },
          }, 200);
        });

        final inFlight = client.authed.get('/protected');
        await Future<void>.delayed(const Duration(milliseconds: 20));

        client.advanceSession();
        await store.clearAll();
        refreshGate.complete();

        await expectLater(
          inFlight,
          throwsA(
            isA<DioException>().having(
              (e) => e.error,
              'error',
              isA<StaleSessionException>(),
            ),
          ),
        );
        expect(await store.readAccessToken(), isNull);
        expect(await store.readRefreshToken(), isNull);
        expect(refreshHandler.unauthorizedCalls, 0);
      },
    );

    test(
      'AuthController.bootstrap discards stale getMe response after signOut',
      () async {
        final tokenStore = _MemoryTokenStore();
        await tokenStore.writeAccessToken('at_slow');
        await tokenStore.writeRefreshToken('rt_slow');

        final getMeCompleter = Completer<Map<String, dynamic>>();
        final container = ProviderContainer(
          overrides: [
            ...buildAppProviderOverrides(),
            tokenStoreProvider.overrideWithValue(tokenStore),
            authControllerProvider.overrideWith(_TestAuthController.new),
          ],
        );
        addTearDown(container.dispose);

        final authController =
            container.read(authControllerProvider.notifier);
        authController.dioClient.plain.httpClientAdapter = _StubHttpAdapter(
          (options) async => _jsonBody({'success': true}, 200),
        );
        authController.setRepositoryForTesting(
          AuthRepository(
            api: _SlowAuthApi(authController.dioClient, getMeCompleter),
            tokenStore: tokenStore,
          ),
        );

        final bootstrapFuture = authController.bootstrap();
        await Future<void>.delayed(Duration.zero);

        await container.read(sessionControllerProvider.notifier).signOut();

        getMeCompleter.complete({
          'id': 'user_slow',
          'name': 'Slow User',
          'email': 'slow@example.com',
          'role': 'CANDIDATE',
          'status': 'ACTIVE',
        });
        await bootstrapFuture;

        expect(authController.state, isA<AuthSignedOut>());
        expect(await tokenStore.readAccessToken(), isNull);
      },
    );

    test(
      'STRESS: switching Account A to Account B shows nothing from A',
      () async {
        SharedPreferences.setMockInitialValues({
          DioJobsRepository.bookmarksStorageKey: ['job_a1'],
        });
        final tokenStore = _MemoryTokenStore();
        final jobsRepo = _AccountScopedJobsRepo(tokenStore, {
          'at_a': [_makeJob('job_a1', 'Secret Role A')],
          'at_b': [_makeJob('job_b1', 'Role B')],
        });
        final appsRepo = _AccountScopedApplicationsRepo(tokenStore, {
          'at_a': [_makeApp('app_a1', 'job_a1', 'Secret Role A')],
          'at_b': [_makeApp('app_b1', 'job_b1', 'Role B')],
        });
        final assessmentsRepo = _AccountScopedAssessmentsRepo(tokenStore);
        final profileRepo = _AccountScopedCandidateProfileRepo(tokenStore, {
          'at_a': CandidateProfileModel(
            id: 'cand_a',
            userId: 'user_a',
            name: 'Account A',
            email: 'a@example.com',
            headline: 'Secret Headline A',
          ),
          'at_b': CandidateProfileModel(
            id: 'cand_b',
            userId: 'user_b',
            name: 'Account B',
            email: 'b@example.com',
            headline: 'Headline B',
          ),
        });

        final container = ProviderContainer(
          overrides: [
            ...buildAppProviderOverrides(),
            tokenStoreProvider.overrideWithValue(tokenStore),
            authControllerProvider.overrideWith(_TestAuthController.new),
            jobsRepositoryProvider.overrideWithValue(jobsRepo),
            applicationsRepositoryProvider.overrideWithValue(appsRepo),
            assessmentsRepositoryProvider.overrideWithValue(assessmentsRepo),
            candidateProfileRepositoryProvider.overrideWithValue(profileRepo),
          ],
        );
        addTearDown(container.dispose);

        final authController =
            container.read(authControllerProvider.notifier);
        authController.dioClient.plain.httpClientAdapter = _StubHttpAdapter(
          (options) async => _jsonBody({'success': true}, 200),
        );
        authController.setRepositoryForTesting(
          AuthRepository(api: AuthApi(authController.dioClient), tokenStore: tokenStore),
        );

        // Sign in as Account A (Premium, bookmarked job_a1, application app_a1).
        await tokenStore.writeAccessToken('at_a');
        await tokenStore.writeRefreshToken('rt_a');
        const userA = TalentGraphUser(
          id: 'user_a',
          name: 'Account A',
          email: 'a@example.com',
          role: 'CANDIDATE',
          status: 'ACTIVE',
          subscriptionPlan: SubscriptionPlan.premium,
        );
        container.read(sessionControllerProvider.notifier).beginSession(userA);
        authController.setStateForTesting(const AuthSignedIn(userA));

        expect(container.read(subscriptionControllerProvider).isPremium, isTrue);
        final jobsA = await container.read(jobsListProvider.future);
        expect(jobsA.map((j) => j.jobId), ['job_a1']);
        final appsA = await container.read(applicationsListProvider.future);
        expect(appsA.map((a) => a.id), ['app_a1']);
        expect(container.read(appliedJobIdsProvider), {'job_a1'});
        expect(
          (await container.read(candidateProfileProvider.future)).name,
          'Account A',
        );

        // Sign out Account A.
        await container.read(sessionControllerProvider.notifier).signOut();

        // Sign in as Account B (Free, job_b1, app_b1).
        await tokenStore.writeAccessToken('at_b');
        await tokenStore.writeRefreshToken('rt_b');
        const userB = TalentGraphUser(
          id: 'user_b',
          name: 'Account B',
          email: 'b@example.com',
          role: 'CANDIDATE',
          status: 'ACTIVE',
          subscriptionPlan: SubscriptionPlan.free,
        );
        container.read(sessionControllerProvider.notifier).beginSession(userB);
        authController.setStateForTesting(const AuthSignedIn(userB));

        expect(container.read(subscriptionControllerProvider).isPremium, isFalse);
        final prefs = await SharedPreferences.getInstance();
        expect(prefs.getStringList(DioJobsRepository.bookmarksStorageKey), isNull);

        final jobsB = await container.read(jobsListProvider.future);
        expect(jobsB.map((j) => j.jobId), ['job_b1']);
        expect(jobsB.any((j) => j.jobId == 'job_a1'), isFalse);

        final appsB = await container.read(applicationsListProvider.future);
        expect(appsB.map((a) => a.id), ['app_b1']);
        expect(appsB.any((a) => a.id == 'app_a1'), isFalse);
        expect(container.read(appliedJobIdsProvider), {'job_b1'});

        final assessmentsB = await container.read(
          candidateAssessmentsProvider.future,
        );
        expect(assessmentsB.map((a) => a.applicationId), ['app-at_b']);

        final profileB = await container.read(candidateProfileProvider.future);
        expect(profileB.id, 'cand_b');
        expect(profileB.name, 'Account B');
      },
    );

    test(
      'AuthController.onUnauthorized is a no-op when already signed out',
      () async {
        final tokenStore = _MemoryTokenStore();
        final container = ProviderContainer(
          overrides: [
            ...buildAppProviderOverrides(),
            tokenStoreProvider.overrideWithValue(tokenStore),
            authControllerProvider.overrideWith(_TestAuthController.new),
          ],
        );
        addTearDown(container.dispose);

        final authController = container.read(authControllerProvider.notifier);
        authController.setStateForTesting(const AuthSignedOut());

        await authController.onUnauthorized();

        final state = container.read(authControllerProvider);
        expect(state, isA<AuthSignedOut>());
        expect((state as AuthSignedOut).notice, isNull);
      },
    );

    testWidgets(
      'manual Log out from TgAppBar with delayed 401 never sends zombie request and lands on /welcome',
      (tester) async {
        final tokenStore = _MemoryTokenStore();
        await tokenStore.writeAccessToken('valid-at');
        await tokenStore.writeRefreshToken('valid-rt');

        final appsStarted = Completer<void>();
        final apps401Gate = Completer<void>();
        final unauthedRequests = <String>[];

        final container = ProviderContainer(
          overrides: [
            ...buildAppProviderOverrides(),
            tokenStoreProvider.overrideWithValue(tokenStore),
            authControllerProvider.overrideWith(_TestAuthController.new),
          ],
        );
        addTearDown(container.dispose);

        final authController = container.read(authControllerProvider.notifier);
        authController.dioClient.plain.httpClientAdapter = _StubHttpAdapter(
          (options) async => _jsonBody({'success': true, 'data': null}, 200),
        );
        authController.dioClient.authed.httpClientAdapter = _StubHttpAdapter((
          options,
        ) async {
          if (options.headers['Authorization'] == null) {
            unauthedRequests.add(options.path);
          }
          if (options.path.contains('/applications')) {
            if (!appsStarted.isCompleted) appsStarted.complete();
            await apps401Gate.future;
            return _jsonBody({'success': false, 'message': 'Unauthorized'}, 401);
          }
          return _jsonBody({'success': true, 'data': []}, 200);
        });
        authController.setRepositoryForTesting(
          AuthRepository(
            api: AuthApi(authController.dioClient),
            tokenStore: tokenStore,
          ),
        );

        const user = TalentGraphUser(
          id: 'u-logout',
          name: 'Logout Candidate',
          email: 'logout@example.com',
          role: 'CANDIDATE',
          status: 'ACTIVE',
        );
        container.read(sessionControllerProvider.notifier).beginSession(user);
        authController.setStateForTesting(const AuthSignedIn(user));

        await tester.pumpWidget(
          UncontrolledProviderScope(container: container, child: const MyApp()),
        );
        await tester.pumpAndSettle();

        expect(find.byType(JobsDiscoveryScreen), findsOneWidget);
        expect(appsStarted.isCompleted, isTrue);

        // User opens Account sheet and taps Log out while /applications is in flight.
        await tester.tap(find.byTooltip('Account'));
        await tester.pumpAndSettle();
        await tester.ensureVisible(find.text('Log out'));
        await tester.pumpAndSettle();
        await tester.tap(find.text('Log out'));
        await tester.pump();
        await tester.pumpAndSettle();

        // Now release the delayed 401 from the old session.
        apps401Gate.complete();
        await tester.pumpAndSettle();

        expect(unauthedRequests, isEmpty);
        expect(find.byType(WelcomeScreen), findsOneWidget);
        expect(find.byType(OAuthStatusScreen), findsNothing);
        final finalState = container.read(authControllerProvider);
        expect(finalState, isA<AuthSignedOut>());
        expect((finalState as AuthSignedOut).notice, isNull);
      },
    );

    testWidgets(
      'genuine 401 session expiry routes directly to /oauth-status without flashing /welcome',
      (tester) async {
        final tokenStore = _MemoryTokenStore();
        await tokenStore.writeAccessToken('expired-at');
        await tokenStore.writeRefreshToken('expired-rt');

        final container = ProviderContainer(
          overrides: [
            ...buildAppProviderOverrides(),
            tokenStoreProvider.overrideWithValue(tokenStore),
            authControllerProvider.overrideWith(_TestAuthController.new),
          ],
        );
        addTearDown(container.dispose);

        final authController = container.read(authControllerProvider.notifier);
        authController.dioClient.plain.httpClientAdapter = _StubHttpAdapter(
          (options) async =>
              _jsonBody({'success': false, 'message': 'Refresh expired'}, 401),
        );
        authController.dioClient.authed.httpClientAdapter = _StubHttpAdapter(
          (options) async =>
              _jsonBody({'success': false, 'message': 'Unauthorized'}, 401),
        );
        authController.setRepositoryForTesting(
          AuthRepository(
            api: AuthApi(authController.dioClient),
            tokenStore: tokenStore,
          ),
        );

        const user = TalentGraphUser(
          id: 'u-expired',
          name: 'Expired Candidate',
          email: 'expired@example.com',
          role: 'CANDIDATE',
          status: 'ACTIVE',
        );
        container.read(sessionControllerProvider.notifier).beginSession(user);
        authController.setStateForTesting(const AuthSignedIn(user));

        final visitedLocations = <String>[];
        final router = container.read(goRouterProvider);
        router.routerDelegate.addListener(() {
          visitedLocations.add(
            router.routerDelegate.currentConfiguration.uri.toString(),
          );
        });

        await tester.pumpWidget(
          UncontrolledProviderScope(container: container, child: const MyApp()),
        );
        await tester.pumpAndSettle();

        expect(find.byType(OAuthStatusScreen), findsOneWidget);
        expect(find.byType(WelcomeScreen), findsNothing);
        expect(find.text(AuthStrings.unauthorized), findsOneWidget);
        expect(visitedLocations, isNot(contains('/welcome')));
      },
    );
  });
}
