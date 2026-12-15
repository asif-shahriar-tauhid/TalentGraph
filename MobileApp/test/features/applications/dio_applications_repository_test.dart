import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:talentgraph/core/domain/tg_enums.dart';
import 'package:talentgraph/core/network/dio_client.dart';
import 'package:talentgraph/core/storage/token_store.dart';
import 'package:talentgraph/features/applications/data/dio_applications_repository.dart';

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

  final Future<ResponseBody> Function(
    RequestOptions options,
    String? bodyText,
  )
  handler;
  final List<RequestOptions> recordedRequests = [];
  final List<String> recordedBodies = [];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    recordedRequests.add(options);
    String? bodyText;
    if (requestStream != null) {
      final chunks = await requestStream.toList();
      final bytes = chunks.expand((e) => e).toList();
      bodyText = utf8.decode(bytes, allowMalformed: true);
      recordedBodies.add(bodyText);
    } else {
      recordedBodies.add('');
    }
    return handler(options, bodyText);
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
  late DioApplicationsRepository repository;
  late Directory tempDir;

  setUp(() {
    TestWidgetsFlutterBinding.ensureInitialized();
    dioClient = DioClient(
      tokenStore: _FakeTokenStore(),
      refreshHandler: _FakeAuthRefreshHandler(),
    );
    repository = DioApplicationsRepository(dioClient);
    tempDir = Directory.systemTemp.createTempSync('tg_app_repo_test_');
  });

  tearDown(() {
    if (tempDir.existsSync()) {
      tempDir.deleteSync(recursive: true);
    }
  });

  group('DioApplicationsRepository.listApplications', () {
    test(
      'parses envelope-unwrapped GET /candidate/applications with job metadata and CV filename',
      () async {
        final adapter = _StubHttpClientAdapter((options, _) async {
          return _jsonResponse({
            'success': true,
            'statusCode': 200,
            'message': 'Applications retrieved successfully.',
            'data': [
              {
                'id': 'a1b2c3d4-1111-2222-3333-444455556666',
                'jobId': 'job-1',
                'status': 'ASSESSMENT_PENDING',
                'cvSnapshotUrl':
                    'https://res.cloudinary.com/demo/raw/upload/v1/application_cvs/alex_chen%20cv.pdf',
                'matchScore': 87.6,
                'createdAt': '2026-10-12T10:15:30.000Z',
                'job': {
                  'id': 'job-1',
                  'title': 'Senior Go Systems Engineer',
                  'status': 'ACTIVE',
                  'location': 'San Francisco, CA',
                  'workArrangement': 'HYBRID',
                  'jobType': 'FULL_TIME',
                  'assessmentId': 'assess-1',
                  'company': {
                    'id': 'comp-1',
                    'name': 'Nexus Cloud',
                    'verificationStatus': 'VERIFIED',
                  },
                },
              },
            ],
          });
        });
        dioClient.authed.httpClientAdapter = adapter;

        final apps = await repository.listApplications();

        expect(apps, hasLength(1));
        final app = apps.first;
        expect(app.id, 'a1b2c3d4-1111-2222-3333-444455556666');
        expect(app.referenceCode, 'REF-A1B2C3');
        expect(app.jobId, 'job-1');
        expect(app.jobTitle, 'Senior Go Systems Engineer');
        expect(app.companyName, 'Nexus Cloud');
        expect(app.isVerifiedCompany, isTrue);
        expect(app.location, 'San Francisco, CA (Hybrid)');
        expect(app.jobType, 'Full-time');
        expect(app.status, ApplicationStatus.assessmentPending);
        expect(app.cvFileName, 'alex_chen cv.pdf');
        expect(app.cvFileSizeLabel, 'PDF');
        expect(app.matchScore, 88);

        final req = adapter.recordedRequests.single;
        expect(req.path, '/candidate/applications');
        expect(req.queryParameters, {'page': 1, 'limit': 100});
      },
    );

    test('handles { applications: [...] } wrapper shape', () async {
      final adapter = _StubHttpClientAdapter((options, _) async {
        return _jsonResponse({
          'applications': [
            {
              'id': 'app-99',
              'jobId': 'job-99',
              'status': 'SHORTLISTED',
              'cvSnapshotUrl': 'https://cdn.example.com/cv/resume.docx',
              'matchScore': 92,
              'createdAt': '2026-10-01T00:00:00.000Z',
              'job': {
                'id': 'job-99',
                'title': 'Staff Backend Engineer',
                'workArrangement': 'REMOTE',
                'jobType': 'CONTRACT',
                'company': {
                  'id': 'comp-2',
                  'name': 'Chronos Labs',
                  'verificationStatus': 'PENDING',
                },
              },
            },
          ],
        });
      });
      dioClient.authed.httpClientAdapter = adapter;

      final apps = await repository.listApplications();

      expect(apps, hasLength(1));
      expect(apps.first.location, 'Remote');
      expect(apps.first.jobType, 'Contract');
      expect(apps.first.status, ApplicationStatus.shortlisted);
      expect(apps.first.isVerifiedCompany, isFalse);
      expect(apps.first.cvFileName, 'resume.docx');
      expect(apps.first.cvFileSizeLabel, 'DOCX');
    });
  });

  group('DioApplicationsRepository.getApplication', () {
    test(
      'parses real percentiles and withheld small-cohort entries without inventing numbers',
      () async {
        final adapter = _StubHttpClientAdapter((options, _) async {
          return _jsonResponse({
            'success': true,
            'statusCode': 200,
            'data': {
              'id': 'app-1234',
              'jobId': 'job-1',
              'status': 'SHORTLISTED',
              'cvSnapshotUrl': 'https://cdn.example.com/resume.pdf',
              'matchScore': 90,
              'createdAt': '2026-10-12T08:00:00.000Z',
              'hasEnoughCohortData': true,
              'percentiles': [
                {
                  'skillId': 'sk-1',
                  'skillName': 'Go',
                  'percentile': 88,
                  'isAvailable': true,
                  'eligibleCohortSize': 24,
                  'minCohortRequired': 10,
                },
                {
                  'skillId': 'sk-2',
                  'skillName': 'Kubernetes',
                  'percentile': null,
                  'isAvailable': false,
                  'eligibleCohortSize': 4,
                  'minCohortRequired': 10,
                },
              ],
              'job': {
                'id': 'job-1',
                'title': 'Lead Reliability Engineer',
                'location': 'Remote',
                'workArrangement': 'REMOTE',
                'jobType': 'FULL_TIME',
                'company': {
                  'id': 'comp-1',
                  'name': 'Nexus Cloud',
                  'verificationStatus': 'VERIFIED',
                },
              },
            },
          });
        });
        dioClient.authed.httpClientAdapter = adapter;

        final app = await repository.getApplication('app-1234');

        expect(app, isNotNull);
        expect(app!.status, ApplicationStatus.shortlisted);
        expect(app.hasEnoughCohortData, isTrue);
        expect(app.percentiles, hasLength(2));
        expect(app.percentiles[0].skillName, 'Go');
        expect(app.percentiles[0].percentile, 88);
        expect(app.percentiles[0].isAvailable, isTrue);
        expect(app.percentiles[0].eligibleCohortSize, 24);
        expect(app.percentiles[1].skillName, 'Kubernetes');
        expect(app.percentiles[1].isAvailable, isFalse);
        expect(app.percentiles[1].eligibleCohortSize, 4);
        expect(app.percentiles[1].minCohortRequired, 10);
        expect(adapter.recordedRequests, hasLength(1));
      },
    );

    test(
      'falls back to GET /applications/:id/percentiles when detail omits percentiles',
      () async {
        final adapter = _StubHttpClientAdapter((options, _) async {
          if (options.path == '/candidate/applications/app-fallback') {
            return _jsonResponse({
              'success': true,
              'data': {
                'id': 'app-fallback',
                'jobId': 'job-1',
                'status': 'SHORTLISTED',
                'cvSnapshotUrl': 'https://cdn.example.com/cv.pdf',
                'matchScore': 75,
                'createdAt': '2026-10-12T08:00:00.000Z',
                'job': {
                  'id': 'job-1',
                  'title': 'Backend Engineer',
                  'company': {'name': 'Acme Corp', 'verificationStatus': 'VERIFIED'},
                },
              },
            });
          }
          if (options.path == '/applications/app-fallback/percentiles') {
            return _jsonResponse({
              'success': true,
              'data': {
                'applicationId': 'app-fallback',
                'jobId': 'job-1',
                'hasEnoughCohortData': true,
                'percentiles': [
                  {
                    'skillId': 'sk-1',
                    'skillName': 'TypeScript',
                    'percentile': 79,
                    'isAvailable': true,
                    'eligibleCohortSize': 18,
                    'minCohortRequired': 10,
                  },
                ],
              },
            });
          }
          return _jsonResponse({'message': 'Not found'}, statusCode: 404);
        });
        dioClient.authed.httpClientAdapter = adapter;

        final app = await repository.getApplication('app-fallback');

        expect(app, isNotNull);
        expect(app!.percentiles, hasLength(1));
        expect(app.percentiles.first.skillName, 'TypeScript');
        expect(app.percentiles.first.percentile, 79);
        expect(
          adapter.recordedRequests.map((r) => r.path),
          [
            '/candidate/applications/app-fallback',
            '/applications/app-fallback/percentiles',
          ],
        );
      },
    );

    test('returns null on 404', () async {
      final adapter = _StubHttpClientAdapter((options, _) async {
        return _jsonResponse({
          'success': false,
          'message': 'Application not found.',
        }, statusCode: 404);
      });
      dioClient.authed.httpClientAdapter = adapter;

      final app = await repository.getApplication('missing-id');
      expect(app, isNull);
    });
  });

  group('DioApplicationsRepository.applyToJob', () {
    test(
      'sends POST /applications multipart FormData with application/pdf contentType for PDF',
      () async {
        final pdfFile = File('${tempDir.path}/candidate_resume.pdf')
          ..writeAsBytesSync([0x25, 0x50, 0x44, 0x46, 0x2D]);

        final adapter = _StubHttpClientAdapter((options, bodyText) async {
          return _jsonResponse({
            'success': true,
            'statusCode': 201,
            'message': 'Application submitted successfully.',
            'data': {
              'id': 'app-created-1',
              'jobId': 'job-42',
              'status': 'ASSESSMENT_PENDING',
              'cvSnapshotUrl': 'https://cdn.example.com/candidate_resume.pdf',
              'matchScore': 84,
              'createdAt': '2026-10-15T12:00:00.000Z',
              'job': {
                'id': 'job-42',
                'title': 'Platform Engineer',
                'status': 'ACTIVE',
                'assessmentId': 'assess-42',
                'company': {
                  'id': 'comp-1',
                  'name': 'Nexus Cloud',
                  'verificationStatus': 'VERIFIED',
                },
              },
            },
          }, statusCode: 201);
        });
        dioClient.authed.httpClientAdapter = adapter;

        final created = await repository.applyToJob(
          jobId: 'job-42',
          cvFilePath: pdfFile.path,
          cvFileName: 'candidate_resume.pdf',
        );

        expect(created.id, 'app-created-1');
        expect(created.jobId, 'job-42');
        expect(created.status, ApplicationStatus.assessmentPending);

        final req = adapter.recordedRequests.single;
        expect(req.method, 'POST');
        expect(req.path, '/applications');
        expect(req.data, isA<FormData>());
        final formData = req.data as FormData;
        expect(
          formData.fields.any((f) => f.key == 'jobId' && f.value == 'job-42'),
          isTrue,
        );
        final cvEntry = formData.files.singleWhere((f) => f.key == 'cv');
        expect(cvEntry.value.filename, 'candidate_resume.pdf');
        expect(cvEntry.value.contentType?.mimeType, 'application/pdf');
      },
    );

    test(
      'sends POST /applications multipart FormData with DOCX MIME type for .docx',
      () async {
        final docxFile = File('${tempDir.path}/resume.docx')
          ..writeAsBytesSync([0x50, 0x4B, 0x03, 0x04]);

        final adapter = _StubHttpClientAdapter((options, _) async {
          return _jsonResponse({
            'success': true,
            'statusCode': 201,
            'data': {
              'id': 'app-created-2',
              'jobId': 'job-43',
              'status': 'APPLIED',
              'cvSnapshotUrl': 'https://cdn.example.com/resume.docx',
              'matchScore': 76,
              'createdAt': '2026-10-15T12:00:00.000Z',
              'job': {
                'id': 'job-43',
                'title': 'API Engineer',
                'company': {'name': 'Chronos', 'verificationStatus': 'VERIFIED'},
              },
            },
          }, statusCode: 201);
        });
        dioClient.authed.httpClientAdapter = adapter;

        final created = await repository.applyToJob(
          jobId: 'job-43',
          cvFilePath: docxFile.path,
          cvFileName: 'resume.docx',
        );

        expect(created.status, ApplicationStatus.applied);
        final formData = adapter.recordedRequests.single.data as FormData;
        final cvEntry = formData.files.singleWhere((f) => f.key == 'cv');
        expect(cvEntry.value.filename, 'resume.docx');
        expect(
          cvEntry.value.contentType?.mimeType,
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        );
      },
    );

    test('omits cv file when applying with profile CV', () async {
      final adapter = _StubHttpClientAdapter((options, _) async {
        return _jsonResponse({
          'success': true,
          'statusCode': 201,
          'data': {
            'id': 'app-created-3',
            'jobId': 'job-44',
            'status': 'APPLIED',
            'cvSnapshotUrl': 'https://cdn.example.com/profile_cv.pdf',
            'matchScore': 80,
            'createdAt': '2026-10-15T12:00:00.000Z',
            'job': {
              'id': 'job-44',
              'title': 'Distributed Engineer',
              'company': {'name': 'Nexus', 'verificationStatus': 'VERIFIED'},
            },
          },
        }, statusCode: 201);
      });
      dioClient.authed.httpClientAdapter = adapter;

      await repository.applyToJob(jobId: 'job-44');

      final formData = adapter.recordedRequests.single.data as FormData;
      expect(formData.files, isEmpty);
      expect(
        formData.fields.any((f) => f.key == 'jobId' && f.value == 'job-44'),
        isTrue,
      );
    });

    test(
      'rejects unsupported file extension locally before calling network',
      () async {
        final txtFile = File('${tempDir.path}/notes.txt')
          ..writeAsStringSync('plain text');
        final adapter = _StubHttpClientAdapter((options, _) async {
          return _jsonResponse({}, statusCode: 200);
        });
        dioClient.authed.httpClientAdapter = adapter;

        await expectLater(
          () => repository.applyToJob(
            jobId: 'job-45',
            cvFilePath: txtFile.path,
            cvFileName: 'notes.txt',
          ),
          throwsA(
            isA<ApplicationSubmissionException>()
                .having((e) => e.statusCode, 'statusCode', 400)
                .having((e) => e.message, 'message', contains('PDF')),
          ),
        );
        expect(adapter.recordedRequests, isEmpty);
      },
    );

    test('maps 409 conflict backend error message clearly', () async {
      final adapter = _StubHttpClientAdapter((options, _) async {
        return _jsonResponse({
          'success': false,
          'message': 'You have already applied to this job opening.',
        }, statusCode: 409);
      });
      dioClient.authed.httpClientAdapter = adapter;

      await expectLater(
        () => repository.applyToJob(jobId: 'job-42'),
        throwsA(
          isA<ApplicationSubmissionException>()
              .having((e) => e.statusCode, 'statusCode', 409)
              .having(
                (e) => e.message,
                'message',
                'You have already applied to this job opening.',
              ),
        ),
      );
    });

    test('maps 400 CV validation error message clearly', () async {
      final adapter = _StubHttpClientAdapter((options, _) async {
        return _jsonResponse({
          'success': false,
          'message':
              'Uploaded CV content does not match its declared PDF/DOCX type.',
        }, statusCode: 400);
      });
      dioClient.authed.httpClientAdapter = adapter;

      await expectLater(
        () => repository.applyToJob(jobId: 'job-42'),
        throwsA(
          isA<ApplicationSubmissionException>()
              .having((e) => e.statusCode, 'statusCode', 400)
              .having(
                (e) => e.message,
                'message',
                'Uploaded CV content does not match its declared PDF/DOCX type.',
              ),
        ),
      );
    });
  });

  group('DioApplicationsRepository.getProfileCvUrl', () {
    test('returns trimmed cvUrl when present and null when empty', () async {
      var callCount = 0;
      final adapter = _StubHttpClientAdapter((options, _) async {
        callCount++;
        return _jsonResponse({
          'success': true,
          'data': {
            'id': 'cand-1',
            'cvUrl':
                callCount == 1
                    ? 'https://res.cloudinary.com/demo/raw/upload/my_cv.pdf'
                    : '   ',
          },
        });
      });
      dioClient.authed.httpClientAdapter = adapter;

      expect(
        await repository.getProfileCvUrl(),
        'https://res.cloudinary.com/demo/raw/upload/my_cv.pdf',
      );
      expect(await repository.getProfileCvUrl(), isNull);
    });
  });
}
