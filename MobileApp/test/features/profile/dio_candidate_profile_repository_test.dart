import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:talentgraph/core/network/dio_client.dart';
import 'package:talentgraph/core/storage/token_store.dart';
import 'package:talentgraph/features/profile/data/dio_candidate_profile_repository.dart';
import 'package:talentgraph/features/profile/domain/candidate_profile_models.dart';

class _FakeTokenStore implements TokenStore {
  final Map<String, String> _store = {};

  @override
  Future<String?> readAccessToken() async => _store['access_token'];

  @override
  Future<void> writeAccessToken(String token) async {
    _store['access_token'] = token;
  }

  @override
  Future<void> deleteAccessToken() async => _store.remove('access_token');

  @override
  Future<String?> readRefreshToken() async => _store['refresh_token'];

  @override
  Future<void> writeRefreshToken(String token) async {
    _store['refresh_token'] = token;
  }

  @override
  Future<void> deleteRefreshToken() async => _store.remove('refresh_token');

  @override
  Future<void> clearAll() async => _store.clear();
}

class _FakeAuthRefreshHandler implements AuthRefreshHandler {
  @override
  Future<String?> get accessToken async => 'test-access-token';

  @override
  Future<void> onUnauthorized() async {}
}

class _StubHttpClientAdapter implements HttpClientAdapter {
  _StubHttpClientAdapter(this.handler);

  final Future<ResponseBody> Function(RequestOptions options) handler;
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

Map<String, dynamic> _sampleProfileMap() => {
  'id': 'cand-1',
  'userId': 'user-1',
  'name': 'Alex Chen',
  'email': 'alex@example.com',
  'imageUrl': 'https://cdn.example.com/alex.jpg',
  'headline': 'Distributed Systems Engineer',
  'education': [
    {
      'institution': 'University of Example',
      'degree': 'BSc',
      'fieldOfStudy': 'Computer Science',
      'startDate': '2018',
      'endDate': '2022',
      'current': false,
      'description': 'Systems focus',
    },
  ],
  'links': {
    'github': 'https://github.com/alex',
    'scholar': 'https://scholar.google.com/alex',
  },
  'cvUrl': 'https://cdn.example.com/cv.pdf',
  'subscriptionTier': 'FREE',
};

void main() {
  late DioClient dioClient;
  late DioCandidateProfileRepository repository;
  late Directory tempDir;

  setUp(() {
    dioClient = DioClient(
      tokenStore: _FakeTokenStore(),
      refreshHandler: _FakeAuthRefreshHandler(),
    );
    repository = DioCandidateProfileRepository(dioClient);
    tempDir = Directory.systemTemp.createTempSync('tg_profile_repo_test_');
  });

  tearDown(() {
    if (tempDir.existsSync()) {
      tempDir.deleteSync(recursive: true);
    }
  });

  group('getProfile', () {
    test('sends GET /candidate/profile and unwraps data envelope', () async {
      final adapter = _StubHttpClientAdapter((options) async {
        return _jsonResponse({'success': true, 'data': _sampleProfileMap()});
      });
      dioClient.authed.httpClientAdapter = adapter;

      final profile = await repository.getProfile();

      expect(adapter.recordedRequests.single.method, 'GET');
      expect(adapter.recordedRequests.single.path, '/candidate/profile');
      expect(profile.id, 'cand-1');
      expect(profile.name, 'Alex Chen');
      expect(profile.links['scholar'], 'https://scholar.google.com/alex');
      expect(profile.education.single.startDate, '2018');
    });

    test('throws CandidateProfileException when response body is malformed', () async {
      dioClient.authed.httpClientAdapter = _StubHttpClientAdapter(
        (options) async => _jsonResponse('not-a-map'),
      );

      await expectLater(
        repository.getProfile,
        throwsA(isA<CandidateProfileException>()),
      );
    });
  });

  group('updateCandidateProfile', () {
    test('sends PATCH /candidate/profile with partial payload and preserves unknown links/optional edu', () async {
      final adapter = _StubHttpClientAdapter((options) async {
        return _jsonResponse({'success': true, 'data': _sampleProfileMap()});
      });
      dioClient.authed.httpClientAdapter = adapter;

      await repository.updateCandidateProfile(
        education: const [
          CandidateEducationItem(
            institution: 'BUET',
            startDate: '2019',
            current: true,
            description: 'Honors',
          ),
        ],
        links: const {
          'github': 'https://github.com/alex-new',
          'scholar': 'https://scholar.google.com/alex',
        },
      );

      final req = adapter.recordedRequests.single;
      expect(req.method, 'PATCH');
      expect(req.path, '/candidate/profile');
      expect(req.data, {
        'education': [
          {
            'institution': 'BUET',
            'startDate': '2019',
            'current': true,
            'description': 'Honors',
          },
        ],
        'links': {
          'github': 'https://github.com/alex-new',
          'scholar': 'https://scholar.google.com/alex',
        },
      });
    });

    test('rejects empty payload locally without calling network', () async {
      final adapter = _StubHttpClientAdapter(
        (options) async => _jsonResponse({}),
      );
      dioClient.authed.httpClientAdapter = adapter;

      await expectLater(
        () => repository.updateCandidateProfile(),
        throwsA(
          isA<CandidateProfileException>().having(
            (e) => e.statusCode,
            'statusCode',
            400,
          ),
        ),
      );
      expect(adapter.recordedRequests, isEmpty);
    });
  });

  group('updateUserName', () {
    test('sends PATCH /users/profile and returns saved name', () async {
      final adapter = _StubHttpClientAdapter((options) async {
        return _jsonResponse({
          'success': true,
          'data': {'name': 'Updated Name'},
        });
      });
      dioClient.authed.httpClientAdapter = adapter;

      final saved = await repository.updateUserName('  Updated Name  ');

      expect(saved, 'Updated Name');
      final req = adapter.recordedRequests.single;
      expect(req.method, 'PATCH');
      expect(req.path, '/users/profile');
      expect(req.data, {'name': 'Updated Name'});
    });

    test('rejects invalid name locally without calling network', () async {
      final adapter = _StubHttpClientAdapter(
        (options) async => _jsonResponse({}),
      );
      dioClient.authed.httpClientAdapter = adapter;

      await expectLater(
        () => repository.updateUserName('A'),
        throwsA(
          isA<CandidateProfileException>()
              .having((e) => e.statusCode, 'statusCode', 400)
              .having((e) => e.fieldErrors['name'], 'name error', isNotNull),
        ),
      );
      expect(adapter.recordedRequests, isEmpty);
    });
  });

  group('uploadProfileImage', () {
    test('sends multipart FormData with correct MIME types for jpg/png/webp', () async {
      final cases = {
        'avatar.jpg': 'image/jpeg',
        'avatar.png': 'image/png',
        'avatar.webp': 'image/webp',
      };

      for (final entry in cases.entries) {
        final file = File('${tempDir.path}/${entry.key}')
          ..writeAsBytesSync([1, 2, 3, 4]);
        final adapter = _StubHttpClientAdapter((options) async {
          return _jsonResponse({
            'success': true,
            'data': {'imageUrl': 'https://cdn.example.com/${entry.key}'},
          });
        });
        dioClient.authed.httpClientAdapter = adapter;

        final url = await repository.uploadProfileImage(
          filePath: file.path,
          fileName: entry.key,
        );

        expect(url, 'https://cdn.example.com/${entry.key}');
        final req = adapter.recordedRequests.single;
        expect(req.method, 'PATCH');
        expect(req.path, '/users/profile-image');
        final formData = req.data as FormData;
        final part = formData.files.singleWhere((f) => f.key == 'profileImage');
        expect(part.value.filename, entry.key);
        expect(part.value.contentType?.mimeType, entry.value);
      }
    });

    test('rejects unsupported extension and >5 MB file locally', () async {
      final adapter = _StubHttpClientAdapter(
        (options) async => _jsonResponse({}),
      );
      dioClient.authed.httpClientAdapter = adapter;

      final gifFile = File('${tempDir.path}/anim.gif')
        ..writeAsBytesSync([1, 2, 3]);
      await expectLater(
        () => repository.uploadProfileImage(
          filePath: gifFile.path,
          fileName: 'anim.gif',
        ),
        throwsA(
          isA<CandidateProfileException>().having(
            (e) => e.statusCode,
            'statusCode',
            400,
          ),
        ),
      );

      final bigFile = File('${tempDir.path}/huge.png');
      final raf = bigFile.openSync(mode: FileMode.write);
      raf.truncateSync(CandidateProfileLimits.maxAvatarBytes + 1);
      raf.closeSync();

      await expectLater(
        () => repository.uploadProfileImage(
          filePath: bigFile.path,
          fileName: 'huge.png',
        ),
        throwsA(
          isA<CandidateProfileException>().having(
            (e) => e.statusCode,
            'statusCode',
            413,
          ),
        ),
      );
      expect(adapter.recordedRequests, isEmpty);
    });

    test('throws CandidateProfileException when file cannot be read', () async {
      final adapter = _StubHttpClientAdapter(
        (options) async => _jsonResponse({}),
      );
      dioClient.authed.httpClientAdapter = adapter;

      await expectLater(
        () => repository.uploadProfileImage(
          filePath: '${tempDir.path}/does_not_exist.png',
          fileName: 'does_not_exist.png',
        ),
        throwsA(
          isA<CandidateProfileException>().having(
            (e) => e.statusCode,
            'statusCode',
            400,
          ),
        ),
      );
      expect(adapter.recordedRequests, isEmpty);
    });
  });

  group('deleteProfileImage', () {
    test('sends DELETE /users/profile-image', () async {
      final adapter = _StubHttpClientAdapter((options) async {
        return _jsonResponse({'success': true, 'data': null});
      });
      dioClient.authed.httpClientAdapter = adapter;

      await repository.deleteProfileImage();

      expect(adapter.recordedRequests.single.method, 'DELETE');
      expect(adapter.recordedRequests.single.path, '/users/profile-image');
    });
  });

  group('error mapping', () {
    test('maps 400 errorSources cleanly', () async {
      dioClient.authed.httpClientAdapter = _StubHttpClientAdapter(
        (options) async => _jsonResponse({
          'message': 'Validation Error',
          'errorSources': [
            {'path': 'links.github', 'message': 'Invalid URL'},
          ],
        }, statusCode: 400),
      );

      await expectLater(
        () => repository.updateCandidateProfile(headline: 'x'),
        throwsA(
          isA<CandidateProfileException>()
              .having((e) => e.statusCode, 'statusCode', 400)
              .having((e) => e.message, 'message', 'Invalid URL')
              .having((e) => e.fieldErrors['links.github'], 'fieldError', 'Invalid URL'),
        ),
      );
    });

    test('maps 413, 401, 500, and timeout errors', () async {
      dioClient.authed.httpClientAdapter = _StubHttpClientAdapter(
        (options) async => _jsonResponse({}, statusCode: 413),
      );
      await expectLater(
        repository.getProfile,
        throwsA(
          isA<CandidateProfileException>().having(
            (e) => e.statusCode,
            'statusCode',
            413,
          ),
        ),
      );

      dioClient.authed.httpClientAdapter = _StubHttpClientAdapter(
        (options) async => _jsonResponse({}, statusCode: 401),
      );
      await expectLater(
        repository.getProfile,
        throwsA(
          isA<CandidateProfileException>()
              .having((e) => e.statusCode, 'statusCode', 401)
              .having((e) => e.isUnauthorized, 'isUnauthorized', isTrue),
        ),
      );

      dioClient.authed.httpClientAdapter = _StubHttpClientAdapter(
        (options) async => _jsonResponse({}, statusCode: 500),
      );
      await expectLater(
        repository.getProfile,
        throwsA(
          isA<CandidateProfileException>().having(
            (e) => e.statusCode,
            'statusCode',
            500,
          ),
        ),
      );

      dioClient.authed.httpClientAdapter = _StubHttpClientAdapter(
        (options) async => throw DioException(
          requestOptions: options,
          type: DioExceptionType.receiveTimeout,
        ),
      );
      await expectLater(
        repository.getProfile,
        throwsA(
          isA<CandidateProfileException>().having(
            (e) => e.isNetworkError,
            'isNetworkError',
            isTrue,
          ),
        ),
      );
    });

    test('rethrows StaleSessionException unchanged', () async {
      dioClient.authed.httpClientAdapter = _StubHttpClientAdapter(
        (options) async => throw DioException(
          requestOptions: options,
          type: DioExceptionType.cancel,
          error: const StaleSessionException(),
        ),
      );

      await expectLater(
        repository.getProfile,
        throwsA(
          isA<DioException>().having(
            (e) => e.error,
            'error',
            isA<StaleSessionException>(),
          ),
        ),
      );
    });
  });
}
