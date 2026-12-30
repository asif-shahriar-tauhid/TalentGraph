import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:talentgraph/core/data/mock_repositories.dart';
import 'package:talentgraph/core/network/dio_client.dart';
import 'package:talentgraph/core/storage/token_store.dart';
import 'package:talentgraph/features/shell/data/dio_jobs_repository.dart';

class _FakeTokenStore implements TokenStore {
  final Map<String, String> _store = {};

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
    _store.clear();
  }
}

class _FakeAuthRefreshHandler implements AuthRefreshHandler {
  @override
  Future<String?> get accessToken async => 'test-access-token';

  @override
  Future<void> onUnauthorized() async {}
}

class _StubHttpClientAdapter implements HttpClientAdapter {
  _StubHttpClientAdapter(this.handler);

  final ResponseBody Function(RequestOptions options) handler;
  final List<RequestOptions> recordedRequests = [];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    recordedRequests.add(options);
    return handler(options);
  }

  @override
  void close({bool force = false}) {}
}

ResponseBody _jsonResponse(Object body, {int statusCode = 200}) {
  return ResponseBody.fromString(
    jsonEncode(body),
    statusCode,
    headers: const {
      Headers.contentTypeHeader: ['application/json'],
    },
  );
}

void main() {
  late DioClient dioClient;
  late DioJobsRepository repository;

  setUp(() {
    TestWidgetsFlutterBinding.ensureInitialized();
    SharedPreferences.setMockInitialValues({});
    dioClient = DioClient(
      tokenStore: _FakeTokenStore(),
      refreshHandler: _FakeAuthRefreshHandler(),
    );
    repository = DioJobsRepository(dioClient);
  });

  group('DioJobsRepository.listJobs', () {
    test(
      'parses envelope-unwrapped GET /jobs with skills, categories, and assessment',
      () async {
        final now = DateTime.now().toUtc();
        final adapter = _StubHttpClientAdapter((options) {
          return _jsonResponse({
            'success': true,
            'statusCode': 200,
            'message': 'Job openings retrieved successfully.',
            'data': [
              {
                'id': 'job-1',
                'title': 'Senior Go Systems Engineer',
                'description':
                    'Build   distributed   storage services.\nHandle replication.',
                'status': 'ACTIVE',
                'assessmentId': 'assess-1',
                'createdAt':
                    now.subtract(const Duration(days: 2)).toIso8601String(),
                'company': {
                  'id': 'comp-1',
                  'name': 'Nexus Cloud',
                  'verificationStatus': 'VERIFIED',
                },
                'assessment': {
                  'id': 'assess-1',
                  'title': 'Systems Architecture Timed Assessment',
                  'overallDurationSecs': 2700,
                  '_count': {'questions': 12},
                },
                'requirements': [
                  {
                    'id': 'req-1',
                    'weight': 40,
                    'minThreshold': 75,
                    'isPreferred': false,
                    'skill': {
                      'id': 's1',
                      'name': 'Go',
                      'category': 'Backend',
                      'aliases': <String>[],
                    },
                  },
                  {
                    'id': 'req-2',
                    'weight': 30,
                    'minThreshold': 70,
                    'isPreferred': false,
                    'skill': {
                      'id': 's2',
                      'name': 'Kubernetes',
                      'category': 'Infrastructure',
                      'aliases': <String>[],
                    },
                  },
                  {
                    'id': 'req-3',
                    'weight': 20,
                    'minThreshold': 65,
                    'isPreferred': false,
                    'skill': {
                      'id': 's3',
                      'name': 'gRPC',
                      'category': 'Backend',
                      'aliases': <String>[],
                    },
                  },
                  {
                    'id': 'req-4',
                    'weight': 10,
                    'minThreshold': 50,
                    'isPreferred': true,
                    'skill': {
                      'id': 's4',
                      'name': 'Prometheus',
                      'category': ' Observability ',
                      'aliases': <String>[],
                    },
                  },
                ],
              },
              {
                'id': 'job-2',
                'title': 'Frontend Platform Engineer',
                'description': 'Own our web design system.',
                'status': 'ACTIVE',
                'assessmentId': null,
                'createdAt':
                    now.subtract(const Duration(hours: 4)).toIso8601String(),
                'company': {
                  'id': 'comp-2',
                  'name': 'Pending Corp',
                  'verificationStatus': 'PENDING',
                },
                'assessment': null,
                'requirements': [
                  {
                    'id': 'req-5',
                    'weight': 100,
                    'minThreshold': 60,
                    'isPreferred': false,
                    'skill': {
                      'id': 's5',
                      'name': 'TypeScript',
                      'category': 'Frontend',
                      'aliases': <String>[],
                    },
                  },
                ],
              },
            ],
          });
        });
        dioClient.authed.httpClientAdapter = adapter;

        final jobs = await repository.listJobs(
          searchTerm: ' Go ',
          category: 'Backend',
        );

        expect(adapter.recordedRequests, hasLength(1));
        final req = adapter.recordedRequests.first;
        expect(req.path, '/jobs');
        expect(req.queryParameters['limit'], 100);
        expect(req.queryParameters['page'], 1);
        expect(req.queryParameters['searchTerm'], 'Go');
        expect(req.queryParameters['category'], 'Backend');

        expect(jobs, hasLength(2));

        final first = jobs[0];
        expect(first.jobId, 'job-1');
        expect(first.title, 'Senior Go Systems Engineer');
        expect(first.company, 'Nexus Cloud');
        expect(first.isVerified, isTrue);
        expect(first.postedAgo, '2d ago');
        expect(
          first.summary,
          'Build distributed storage services. Handle replication.',
        );
        expect(first.skillChips, ['Go', 'Kubernetes', 'gRPC', '+1 more']);
        expect(first.allSkills, ['Go', 'Kubernetes', 'gRPC', 'Prometheus']);
        expect(first.skillCategories, [
          'Backend',
          'Infrastructure',
          'Observability',
        ]);
        expect(first.evidenceTrailActive, isTrue);
        expect(
          first.evidenceTrailText,
          '45m timed assessment (12 questions)',
        );
        expect(first.location, '');
        expect(first.workArrangement, '');
        expect(first.jobType, '');
        expect(first.level, '');

        final second = jobs[1];
        expect(second.jobId, 'job-2');
        expect(second.isVerified, isFalse);
        expect(second.postedAgo, '4h ago');
        expect(second.skillChips, ['TypeScript']);
        expect(second.skillCategories, ['Frontend']);
        expect(second.evidenceTrailActive, isFalse);
        expect(second.evidenceTrailText, 'Skill evidence profile review');
      },
    );

    test('defensively handles raw Map { jobs: [...] } shape', () async {
      dioClient.authed.httpClientAdapter = _StubHttpClientAdapter(
        (_) => _jsonResponse({
          'jobs': [
            {'id': 'job-raw', 'title': 'Raw Shape Role'},
          ],
        }),
      );

      final jobs = await repository.listJobs();
      expect(jobs, hasLength(1));
      expect(jobs.first.jobId, 'job-raw');
      expect(jobs.first.title, 'Raw Shape Role');
      expect(jobs.first.company, 'Unknown Company');
      expect(jobs.first.postedAgo, 'Recently');
    });

    test(
      'maps workArrangement, jobType, experienceLevel enums and location fallback',
      () async {
        dioClient.authed.httpClientAdapter = _StubHttpClientAdapter(
          (_) => _jsonResponse({
            'success': true,
            'data': [
              {
                'id': 'job-remote',
                'title': 'Staff Backend Role',
                'workArrangement': 'REMOTE',
                'location': 'San Francisco, CA',
                'jobType': 'FULL_TIME',
                'experienceLevel': 'STAFF',
              },
              {
                'id': 'job-hybrid',
                'title': 'Senior Contract Role',
                'workArrangement': 'HYBRID',
                'location': '   ',
                'jobType': 'CONTRACT',
                'experienceLevel': 'SENIOR',
              },
              {
                'id': 'job-onsite',
                'title': 'Mid Part-time Role',
                'workArrangement': 'ONSITE',
                'location': null,
                'jobType': 'PART_TIME',
                'experienceLevel': 'MID',
              },
              {
                'id': 'job-intern',
                'title': 'Entry Internship Role',
                'workArrangement': null,
                'location': null,
                'jobType': 'INTERNSHIP',
                'experienceLevel': null,
                'level': 'ENTRY',
              },
            ],
          }),
        );

        final jobs = await repository.listJobs();
        expect(jobs, hasLength(4));

        expect(jobs[0].workArrangement, 'Remote');
        expect(jobs[0].location, 'San Francisco, CA');
        expect(jobs[0].jobType, 'Full-time');
        expect(jobs[0].level, 'Staff & Principal');

        expect(jobs[1].workArrangement, 'Hybrid');
        expect(jobs[1].location, 'Hybrid');
        expect(jobs[1].jobType, 'Contract');
        expect(jobs[1].level, 'Senior');

        expect(jobs[2].workArrangement, 'On-site');
        expect(jobs[2].location, 'On-site');
        expect(jobs[2].jobType, 'Part-time');
        expect(jobs[2].level, 'Mid-level');

        expect(jobs[3].workArrangement, '');
        expect(jobs[3].location, '');
        expect(jobs[3].jobType, 'Internship');
        expect(jobs[3].level, 'Entry');
      },
    );
  });

  group('DioJobsRepository.getJobDetail', () {
    test(
      'maps JobSkillRequirementModel preserving weight, minThreshold, and isPreferred',
      () async {
        dioClient.authed.httpClientAdapter = _StubHttpClientAdapter(
          (_) => _jsonResponse({
            'success': true,
            'data': {
              'id': 'job-detail-1',
              'title': 'Distributed Storage Engineer',
              'description': 'Full mission description here.',
              'createdAt': '2026-12-01T10:00:00.000Z',
              'company': {
                'name': 'Chronos Labs',
                'verificationStatus': 'VERIFIED',
              },
              'assessment': {
                'title': 'Storage Engine Quiz',
                'overallDurationSecs': 1800,
                '_count': {'questions': 10},
              },
              'requirements': [
                {
                  'id': 'r1',
                  'weight': 65,
                  'minThreshold': 80,
                  'isPreferred': false,
                  'skill': {'name': 'Rust', 'category': 'Systems'},
                },
                {
                  'id': 'r2',
                  'weight': 35,
                  'minThreshold': 55,
                  'isPreferred': true,
                  'skill': {'name': 'Raft', 'category': 'Distributed'},
                },
              ],
            },
          }),
        );

        final detail = await repository.getJobDetail('job-detail-1');
        expect(detail, isNotNull);
        expect(detail!.jobId, 'job-detail-1');
        expect(detail.company, 'Chronos Labs');
        expect(detail.isVerified, isTrue);
        expect(detail.missionAndScope, 'Full mission description here.');
        expect(detail.responsibilities, isEmpty);
        expect(detail.closesAt, isNull);
        expect(
          detail.eligibilityNotes,
          'Includes Storage Engine Quiz · 30m duration · 10 questions.',
        );
        expect(detail.skillRequirements, hasLength(2));

        expect(detail.skillRequirements[0].id, 'r1');
        expect(detail.skillRequirements[0].skillName, 'Rust');
        expect(detail.skillRequirements[0].weight, 65);
        expect(detail.skillRequirements[0].minThreshold, 80);
        expect(detail.skillRequirements[0].isPreferred, isFalse);

        expect(detail.skillRequirements[1].id, 'r2');
        expect(detail.skillRequirements[1].skillName, 'Raft');
        expect(detail.skillRequirements[1].weight, 35);
        expect(detail.skillRequirements[1].minThreshold, 55);
        expect(detail.skillRequirements[1].isPreferred, isTrue);
      },
    );

    test('handles missing optional fields cleanly without fake values', () async {
      dioClient.authed.httpClientAdapter = _StubHttpClientAdapter(
        (_) => _jsonResponse({
          'id': 'job-minimal',
          'title': 'Minimal Role',
          'description': '',
          'assessment': null,
          'requirements': <dynamic>[],
        }),
      );

      final detail = await repository.getJobDetail('job-minimal');
      expect(detail, isNotNull);
      expect(detail!.company, 'Unknown Company');
      expect(detail.isVerified, isFalse);
      expect(detail.location, '');
      expect(detail.workArrangement, '');
      expect(detail.jobType, '');
      expect(detail.level, '');
      expect(detail.closesAt, isNull);
      expect(detail.responsibilities, isEmpty);
      expect(detail.missionAndScope, 'No description provided.');
      expect(detail.eligibilityNotes, '');
      expect(detail.skillRequirements, isEmpty);
      expect(detail.evidenceTrailActive, isFalse);
      expect(detail.evidenceTrailText, 'Skill evidence profile review');
    });

    test(
      'parses responsibilities, eligibilityNotes, closesAt, and enum labels on detail',
      () async {
        dioClient.authed.httpClientAdapter = _StubHttpClientAdapter(
          (_) => _jsonResponse({
            'success': true,
            'data': {
              'id': 'job-detail-structured',
              'title': 'Principal Systems Architect',
              'description': 'Design global replication topologies.',
              'workArrangement': 'HYBRID',
              'location': 'London, UK',
              'jobType': 'FULL_TIME',
              'experienceLevel': 'STAFF',
              'responsibilities': [
                '  Own consensus protocols  ',
                '',
                '   ',
                'Lead architecture reviews',
              ],
              'eligibilityNotes': 'Requires 8+ years in distributed systems.',
              'closesAt': '2026-12-31T23:59:00.000Z',
              'createdAt': '2026-12-01T10:00:00.000Z',
              'assessment': {
                'title': 'Fallback Assessment',
                'overallDurationSecs': 1800,
                '_count': {'questions': 10},
              },
              'requirements': <dynamic>[],
            },
          }),
        );

        final detail = await repository.getJobDetail('job-detail-structured');
        expect(detail, isNotNull);
        expect(detail!.workArrangement, 'Hybrid');
        expect(detail.location, 'London, UK');
        expect(detail.jobType, 'Full-time');
        expect(detail.level, 'Staff & Principal');
        expect(detail.responsibilities, [
          'Own consensus protocols',
          'Lead architecture reviews',
        ]);
        expect(
          detail.eligibilityNotes,
          'Requires 8+ years in distributed systems.',
        );
        expect(
          detail.closesAt,
          DateTime.parse('2026-12-31T23:59:00.000Z').toLocal(),
        );
      },
    );

    test('returns null on HTTP 404', () async {
      dioClient.authed.httpClientAdapter = _StubHttpClientAdapter(
        (_) => _jsonResponse(
          {'success': false, 'message': 'Job opening not found.'},
          statusCode: 404,
        ),
      );

      final detail = await repository.getJobDetail('missing-id');
      expect(detail, isNull);
    });

    test('singularizes 1 question vs 2 questions in evidenceTrailText and eligibilityNotes', () async {
      dioClient.authed.httpClientAdapter = _StubHttpClientAdapter((options) {
        final count = options.path.endsWith('single') ? 1 : 2;
        return _jsonResponse({
          'success': true,
          'data': {
            'id': 'job-$count',
            'title': 'Role $count',
            'assessment': {
              'title': 'Quiz',
              'overallDurationSecs': 600,
              '_count': {'questions': count},
            },
          },
        });
      });

      final single = await repository.getJobDetail('single');
      expect(single!.evidenceTrailText, '10m timed assessment (1 question)');
      expect(single.eligibilityNotes, 'Includes Quiz · 10m duration · 1 question.');

      final plural = await repository.getJobDetail('plural');
      expect(plural!.evidenceTrailText, '10m timed assessment (2 questions)');
      expect(plural.eligibilityNotes, 'Includes Quiz · 10m duration · 2 questions.');
    });
  });

  group('DioJobsRepository persistent bookmarks', () {
    test('toggleBookmark persists across repository instances', () async {
      dioClient.authed.httpClientAdapter = _StubHttpClientAdapter((options) {
        if (options.path == '/jobs/job-b') {
          return _jsonResponse({
            'success': true,
            'data': {'id': 'job-b', 'title': 'Role B', 'description': 'Desc'},
          });
        }
        return _jsonResponse({
          'success': true,
          'data': [
            {'id': 'job-a', 'title': 'Role A', 'description': 'Desc'},
            {'id': 'job-b', 'title': 'Role B', 'description': 'Desc'},
          ],
        });
      });

      await repository.toggleBookmark('job-b');

      // Simulate app restart with a fresh repository instance sharing prefs
      final restartedRepo = DioJobsRepository(dioClient);
      final jobs = await restartedRepo.listJobs();
      expect(jobs.firstWhere((j) => j.jobId == 'job-a').isBookmarked, isFalse);
      expect(jobs.firstWhere((j) => j.jobId == 'job-b').isBookmarked, isTrue);

      final detail = await restartedRepo.getJobDetail('job-b');
      expect(detail?.isBookmarked, isTrue);

      // Toggle off and verify persistence
      await restartedRepo.toggleBookmark('job-b');
      final jobsAfterRemove = await DioJobsRepository(dioClient).listJobs();
      expect(
        jobsAfterRemove.firstWhere((j) => j.jobId == 'job-b').isBookmarked,
        isFalse,
      );
    });
  });

  group('DioJobsRepository.listJobsPage', () {
    List<Map<String, dynamic>> buildJobJsonRange(int start, int count) {
      return List.generate(
        count,
        (idx) => {
          'id': 'job-${start + idx}',
          'title': 'Engineer ${start + idx}',
          'description': 'Desc ${start + idx}',
        },
      );
    }

    test('preserves meta in Response.extra and handles 105-job pagination', () async {
      final adapter = _StubHttpClientAdapter((options) {
        final page = options.queryParameters['page'] as int;
        final items =
            page == 1
                ? buildJobJsonRange(1, 100)
                : buildJobJsonRange(101, 5);
        return _jsonResponse({
          'success': true,
          'statusCode': 200,
          'message': 'Job openings retrieved successfully.',
          'data': items,
          'meta': {
            'page': page,
            'limit': 100,
            'total': 105,
            'totalPages': 2,
          },
        });
      });
      dioClient.authed.httpClientAdapter = adapter;

      // Verify DioClient._unwrapResponse directly preserves extra['meta']
      final rawResponse = await dioClient.authed.get<dynamic>(
        '/jobs',
        queryParameters: {'page': 1, 'limit': 100},
      );
      expect(rawResponse.data, isA<List<dynamic>>());
      expect(rawResponse.extra['meta'], {
        'page': 1,
        'limit': 100,
        'total': 105,
        'totalPages': 2,
      });

      final page1 = await repository.listJobsPage(page: 1, limit: 100);
      expect(page1.jobs, hasLength(100));
      expect(page1.page, 1);
      expect(page1.limit, 100);
      expect(page1.total, 105);
      expect(page1.totalPages, 2);
      expect(page1.hasMore, isTrue);

      final page2 = await repository.listJobsPage(page: 2, limit: 100);
      expect(page2.jobs, hasLength(5));
      expect(page2.page, 2);
      expect(page2.limit, 100);
      expect(page2.total, 105);
      expect(page2.totalPages, 2);
      expect(page2.hasMore, isFalse);

      // Existing listJobs() returns identical job list
      final listResult = await repository.listJobs(page: 2, limit: 100);
      expect(listResult.map((j) => j.jobId), page2.jobs.map((j) => j.jobId));

      // Verify exact query params sent
      expect(adapter.recordedRequests[1].queryParameters['page'], 1);
      expect(adapter.recordedRequests[1].queryParameters['limit'], 100);
      expect(adapter.recordedRequests[2].queryParameters['page'], 2);
      expect(adapter.recordedRequests[2].queryParameters['limit'], 100);
    });

    test('handles BVA meta boundaries', () async {
      Future<void> verifyCase({
        required int count,
        required int page,
        required int limit,
        required int total,
        required int totalPages,
        required bool expectedHasMore,
      }) async {
        dioClient.authed.httpClientAdapter = _StubHttpClientAdapter(
          (_) => _jsonResponse({
            'success': true,
            'data': buildJobJsonRange(1, count),
            'meta': {
              'page': page,
              'limit': limit,
              'total': total,
              'totalPages': totalPages,
            },
          }),
        );

        final res = await repository.listJobsPage(page: page, limit: limit);
        expect(res.jobs, hasLength(count));
        expect(res.total, total);
        expect(res.totalPages, totalPages);
        expect(res.hasMore, expectedHasMore);
      }

      // total = 0, totalPages = 0 -> hasMore = false
      await verifyCase(
        count: 0,
        page: 1,
        limit: 100,
        total: 0,
        totalPages: 0,
        expectedHasMore: false,
      );

      // total = 1, limit = 100, page = 1, totalPages = 1 -> hasMore = false
      await verifyCase(
        count: 1,
        page: 1,
        limit: 100,
        total: 1,
        totalPages: 1,
        expectedHasMore: false,
      );

      // total = 99, limit = 100, page = 1, totalPages = 1 -> hasMore = false
      await verifyCase(
        count: 99,
        page: 1,
        limit: 100,
        total: 99,
        totalPages: 1,
        expectedHasMore: false,
      );

      // total = 100, limit = 100, page = 1, totalPages = 1 -> hasMore = false
      await verifyCase(
        count: 100,
        page: 1,
        limit: 100,
        total: 100,
        totalPages: 1,
        expectedHasMore: false,
      );

      // total = 101, limit = 100, page = 1, totalPages = 2 -> hasMore = true
      await verifyCase(
        count: 100,
        page: 1,
        limit: 100,
        total: 101,
        totalPages: 2,
        expectedHasMore: true,
      );

      // page = 2, totalPages = 2 -> hasMore = false
      await verifyCase(
        count: 1,
        page: 2,
        limit: 100,
        total: 101,
        totalPages: 2,
        expectedHasMore: false,
      );

      // total = 250, limit = 100, page = 1, totalPages = 3 -> hasMore = true
      await verifyCase(
        count: 100,
        page: 1,
        limit: 100,
        total: 250,
        totalPages: 3,
        expectedHasMore: true,
      );

      // total = 250, limit = 100, page = 3, totalPages = 3, count = 50 -> hasMore = false
      await verifyCase(
        count: 50,
        page: 3,
        limit: 100,
        total: 250,
        totalPages: 3,
        expectedHasMore: false,
      );
    });

    test('falls back gracefully when meta is missing or malformed', () async {
      // Missing meta with fewer items than limit -> hasMore = false
      dioClient.authed.httpClientAdapter = _StubHttpClientAdapter(
        (_) => _jsonResponse({
          'success': true,
          'data': buildJobJsonRange(1, 3),
        }),
      );
      final missingShort = await repository.listJobsPage(page: 1, limit: 10);
      expect(missingShort.page, 1);
      expect(missingShort.total, 3);
      expect(missingShort.totalPages, 1);
      expect(missingShort.hasMore, isFalse);

      // Missing meta with full page -> assumes another page exists
      dioClient.authed.httpClientAdapter = _StubHttpClientAdapter(
        (_) => _jsonResponse({
          'success': true,
          'data': buildJobJsonRange(1, 2),
        }),
      );
      final missingFull = await repository.listJobsPage(page: 1, limit: 2);
      expect(missingFull.page, 1);
      expect(missingFull.total, 2);
      expect(missingFull.totalPages, 2);
      expect(missingFull.hasMore, isTrue);

      // Non-map meta
      dioClient.authed.httpClientAdapter = _StubHttpClientAdapter(
        (_) => _jsonResponse({
          'success': true,
          'data': buildJobJsonRange(1, 1),
          'meta': 'not-a-map',
        }),
      );
      final nonMapMeta = await repository.listJobsPage(page: 1, limit: 10);
      expect(nonMapMeta.page, 1);
      expect(nonMapMeta.total, 1);
      expect(nonMapMeta.totalPages, 1);
      expect(nonMapMeta.hasMore, isFalse);

      // Malformed meta field types
      dioClient.authed.httpClientAdapter = _StubHttpClientAdapter(
        (_) => _jsonResponse({
          'success': true,
          'data': buildJobJsonRange(1, 2),
          'meta': {
            'page': 'bad',
            'limit': -5,
            'total': 'oops',
            'totalPages': null,
          },
        }),
      );
      final badFields = await repository.listJobsPage(page: 1, limit: 10);
      expect(badFields.page, 1);
      expect(badFields.limit, 10);
      expect(badFields.total, 2);
      expect(badFields.totalPages, 1);
      expect(badFields.hasMore, isFalse);
    });
  });

  group('MockJobsRepository.listJobsPage', () {
    test('performs true slice pagination over mock jobs', () async {
      final mockRepo = MockJobsRepository();

      final page1 = await mockRepo.listJobsPage(page: 1, limit: 2);
      expect(page1.jobs, hasLength(2));
      expect(page1.page, 1);
      expect(page1.limit, 2);
      expect(page1.total, 3);
      expect(page1.totalPages, 2);
      expect(page1.hasMore, isTrue);

      final page2 = await mockRepo.listJobsPage(page: 2, limit: 2);
      expect(page2.jobs, hasLength(1));
      expect(page2.page, 2);
      expect(page2.total, 3);
      expect(page2.totalPages, 2);
      expect(page2.hasMore, isFalse);

      final page3 = await mockRepo.listJobsPage(page: 3, limit: 2);
      expect(page3.jobs, isEmpty);
      expect(page3.page, 3);
      expect(page3.total, 3);
      expect(page3.totalPages, 2);
      expect(page3.hasMore, isFalse);
    });
  });
}
