import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:talentgraph/core/network/dio_client.dart';
import 'package:talentgraph/core/storage/token_store.dart';

class FakeTokenStore implements TokenStore {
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

class FakeAuthRefreshHandler implements AuthRefreshHandler {
  FakeAuthRefreshHandler({
    this.accessTokenValue = 'stored-access',
    this.tokenStore,
  });

  String? accessTokenValue;
  final TokenStore? tokenStore;
  int unauthorizedCallCount = 0;

  @override
  Future<String?> get accessToken {
    final store = tokenStore;
    if (store != null) {
      return store.readAccessToken();
    }
    return Future.value(accessTokenValue);
  }

  @override
  Future<void> onUnauthorized() async {
    unauthorizedCallCount++;
  }
}

class StubAdapter implements HttpClientAdapter {
  StubAdapter(this._handler);

  final Future<ResponseBody> Function(RequestOptions options) _handler;

  int callCount = 0;
  final List<RequestOptions> requests = [];
  final List<Object?> capturedAuthorizationHeaders = [];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    callCount++;
    requests.add(options);
    capturedAuthorizationHeaders.add(options.headers['Authorization']);
    if (requestStream != null) {
      try {
        await requestStream.fold<int>(0, (sum, chunk) => sum + chunk.length);
      } catch (_) {
        // Body consumption is best-effort for stub purposes.
      }
    }
    return _handler(options);
  }

  @override
  void close({bool force = false}) {}
}

class _BodyCountingAdapter implements HttpClientAdapter {
  _BodyCountingAdapter(this._handler);

  final Future<ResponseBody> Function(RequestOptions options, int bodyBytes)
  _handler;
  int callCount = 0;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    callCount++;
    var total = 0;
    if (requestStream != null) {
      await for (final chunk in requestStream) {
        total += chunk.length;
      }
    }
    return _handler(options, total);
  }

  @override
  void close({bool force = false}) {}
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

Map<String, dynamic> _successEnvelope(Object data) => {
  'success': true,
  'statusCode': 200,
  'message': 'ok',
  'data': data,
};

Map<String, dynamic> _errorEnvelope(int statusCode) => {
  'success': false,
  'statusCode': statusCode,
  'message': 'error $statusCode',
};

Future<ResponseBody> _refreshSuccess(RequestOptions options) async {
  return _jsonBody(
    _successEnvelope({
      'accessToken': 'new-access',
      'refreshToken': 'new-refresh',
    }),
    200,
  );
}

Future<ResponseBody> _always401(RequestOptions options) async {
  return _jsonBody(_errorEnvelope(401), 401);
}

Response _mockSuccessResponse(RequestOptions options) => Response(
  data: {
    'success': true,
    'statusCode': 200,
    'message': 'ok',
    'data': {'accessToken': 'new-access', 'refreshToken': 'new-refresh'},
  },
  requestOptions: options,
  statusCode: 200,
);

Response _mock401Response(RequestOptions options) => Response(
  data: {
    'success': false,
    'statusCode': 401,
    'message': 'invalid refresh token',
  },
  requestOptions: options,
  statusCode: 401,
);

class _Harness {
  _Harness() : store = FakeTokenStore() {
    handler = FakeAuthRefreshHandler(tokenStore: store);
    client = DioClient(tokenStore: store, refreshHandler: handler);
  }

  final FakeTokenStore store;
  late final FakeAuthRefreshHandler handler;
  late final DioClient client;

  Future<void> seedOldTokens() async {
    await store.writeAccessToken('old-access');
    await store.writeRefreshToken('old-refresh');
  }
}

void main() {
  group('DioClient', () {
    late FakeTokenStore tokenStore;
    late FakeAuthRefreshHandler refreshHandler;
    late DioClient client;

    setUp(() {
      tokenStore = FakeTokenStore();
      refreshHandler = FakeAuthRefreshHandler();
      client = DioClient(
        tokenStore: tokenStore,
        refreshHandler: refreshHandler,
      );
    });

    test('Bearer header attached by authed interceptor', () async {
      String? capturedAuth;

      client.authed.interceptors.add(
        InterceptorsWrapper(
          onRequest: (options, handler) {
            capturedAuth = options.headers['Authorization'] as String?;
            return handler.next(options);
          },
        ),
      );

      try {
        await client.authed.get('/test');
      } on DioException {
        // Expected: no real server, but header was attached before dispatch
      }
      expect(capturedAuth, 'Bearer stored-access');
    });

    test('concurrent 401s trigger exactly one refresh', () async {
      await tokenStore.writeRefreshToken('refresh-token');

      int refreshCallCount = 0;
      client.plain.interceptors.add(
        InterceptorsWrapper(
          onRequest: (options, handler) {
            refreshCallCount++;
            return handler.resolve(_mockSuccessResponse(options));
          },
        ),
      );

      await Future.wait([
        client.performSingleFlightRefresh(),
        client.performSingleFlightRefresh(),
      ]);

      expect(refreshCallCount, 1);
      expect(await tokenStore.readAccessToken(), 'new-access');
      expect(await tokenStore.readRefreshToken(), 'new-refresh');
    });

    test('refresh failure clears tokens and calls onUnauthorized', () async {
      await tokenStore.writeRefreshToken('bad-refresh');

      client.plain.interceptors.add(
        InterceptorsWrapper(
          onRequest: (options, handler) {
            return handler.resolve(_mock401Response(options));
          },
        ),
      );

      await client.performSingleFlightRefresh();

      expect(await tokenStore.readAccessToken(), isNull);
      expect(await tokenStore.readRefreshToken(), isNull);
      expect(refreshHandler.unauthorizedCallCount, 1);
    });

    test('no refresh token triggers onUnauthorized', () async {
      // No refresh token stored
      await client.performSingleFlightRefresh();

      expect(refreshHandler.unauthorizedCallCount, 1);
    });

    test('single-flight waits for first refresh', () async {
      await tokenStore.writeRefreshToken('refresh-token');

      int refreshCallCount = 0;
      client.plain.interceptors.add(
        InterceptorsWrapper(
          onRequest: (options, handler) {
            refreshCallCount++;
            return handler.resolve(_mockSuccessResponse(options));
          },
        ),
      );

      await Future.wait([
        client.performSingleFlightRefresh(),
        client.performSingleFlightRefresh(),
        client.performSingleFlightRefresh(),
      ]);

      expect(refreshCallCount, 1);
      expect(await tokenStore.readAccessToken(), 'new-access');
    });
  });

  group('adapter-based retry hardening', () {
    test(
      '401 loop prevention: refresh at most once, second 401 signs out once and surfaces',
      () async {
        final harness = _Harness();
        await harness.seedOldTokens();
        final refreshAdapter = StubAdapter(_refreshSuccess);
        final endpointAdapter = StubAdapter(_always401);
        harness.client.plain.httpClientAdapter = refreshAdapter;
        harness.client.authed.httpClientAdapter = endpointAdapter;

        await expectLater(
          harness.client.authed.get('/protected'),
          throwsA(
            isA<DioException>().having(
              (e) => e.response?.statusCode,
              'statusCode',
              401,
            ),
          ),
        );

        expect(refreshAdapter.callCount, 1);
        expect(endpointAdapter.callCount, 2);
        expect(harness.handler.unauthorizedCallCount, 1);
        expect(harness.store.clearAllCount, 1);
        expect(await harness.store.readAccessToken(), isNull);
        expect(await harness.store.readRefreshToken(), isNull);
      },
    );

    test(
      'STRESS: 20 parallel 401s (including staggered old-token 401s) cause exactly one refresh and all succeed',
      () async {
        final harness = _Harness();
        await harness.seedOldTokens();
        final refreshAdapter = StubAdapter((options) async {
          await Future<void>.delayed(const Duration(milliseconds: 40));
          return _refreshSuccess(options);
        });
        final staggeredGate = Completer<void>();
        final staggeredDispatched = Completer<void>();
        final endpointAdapter = StubAdapter((options) async {
          if (options.uri.path.endsWith('/parallel/staggered') &&
              options.headers['Authorization'] == 'Bearer old-access') {
            if (!staggeredDispatched.isCompleted) {
              staggeredDispatched.complete();
            }
            await staggeredGate.future;
            return _jsonBody(_errorEnvelope(401), 401);
          }
          if (options.headers['Authorization'] == 'Bearer new-access') {
            return _jsonBody(
              _successEnvelope({'ok': true, 'path': options.uri.path}),
              200,
            );
          }
          return _jsonBody(_errorEnvelope(401), 401);
        });
        harness.client.plain.httpClientAdapter = refreshAdapter;
        harness.client.authed.httpClientAdapter = endpointAdapter;

        final staggeredFuture = harness.client.authed.get('/parallel/staggered');
        await staggeredDispatched.future;

        final results = await Future.wait(
          List.generate(
            20,
            (i) => harness.client.authed.get('/parallel/$i'),
          ),
        );

        expect(refreshAdapter.callCount, 1);
        expect(endpointAdapter.callCount, 41);
        for (var i = 0; i < 20; i++) {
          expect((results[i].data as Map)['ok'], isTrue);
          expect(
            ((results[i].data as Map)['path'] as String),
            endsWith('/parallel/$i'),
          );
        }
        expect(harness.handler.unauthorizedCallCount, 0);
        expect(harness.store.clearAllCount, 0);
        expect(await harness.store.readAccessToken(), 'new-access');

        // Release the staggered request that originally sent old-access: it
        // receives 401 after refresh finished and retries with new-access
        // without triggering a second refresh.
        staggeredGate.complete();
        final staggeredResponse = await staggeredFuture;
        expect((staggeredResponse.data as Map)['ok'], isTrue);
        expect(refreshAdapter.callCount, 1);
      },
    );

    test(
      'STRESS: 20 parallel persistent 401s trigger one refresh and sign out once on second 401',
      () async {
        final harness = _Harness();
        await harness.seedOldTokens();
        final refreshAdapter = StubAdapter((options) async {
          await Future<void>.delayed(const Duration(milliseconds: 30));
          return _refreshSuccess(options);
        });
        final endpointAdapter = StubAdapter(_always401);
        harness.client.plain.httpClientAdapter = refreshAdapter;
        harness.client.authed.httpClientAdapter = endpointAdapter;

        final results = await Future.wait(
          List.generate(
            20,
            (i) => harness.client.authed
                .get<dynamic>('/always401/$i')
                .then<Object?>((r) => r, onError: (Object e) => e),
          ),
        );

        expect(refreshAdapter.callCount, 1);
        expect(endpointAdapter.callCount, 40);
        for (final result in results) {
          expect(
            result,
            isA<DioException>().having(
              (e) => e.response?.statusCode,
              'statusCode',
              401,
            ),
          );
        }
        expect(harness.handler.unauthorizedCallCount, 1);
        expect(harness.store.clearAllCount, 1);
        expect(await harness.store.readAccessToken(), isNull);
        expect(await harness.store.readRefreshToken(), isNull);
      },
    );

    test(
      'FormData rebuild: 401 multipart (fromBytes & fromFile) refreshes once, rebuilds FormData, retries and succeeds',
      () async {
        final harness = _Harness();
        await harness.seedOldTokens();
        final refreshAdapter = StubAdapter(_refreshSuccess);
        final tempDir = Directory.systemTemp.createTempSync('dio_formdata_test');
        addTearDown(() => tempDir.deleteSync(recursive: true));
        final tempFile = File('${tempDir.path}/cv.pdf')
          ..writeAsBytesSync(utf8.encode('%PDF-1.4 test-cv'));

        final capturedBodies = <int>[];
        final endpointAdapter = _BodyCountingAdapter((options, bodyBytes) async {
          capturedBodies.add(bodyBytes);
          if (options.headers['Authorization'] == 'Bearer new-access') {
            return _jsonBody(
              _successEnvelope({'uploaded': true}),
              200,
            );
          }
          return _jsonBody(_errorEnvelope(401), 401);
        });
        harness.client.plain.httpClientAdapter = refreshAdapter;
        harness.client.authed.httpClientAdapter = endpointAdapter;

        final formData = FormData.fromMap({
          'jobId': 'job_123',
          'inline': MultipartFile.fromString('hello', filename: 'hello.txt'),
          'cv': await MultipartFile.fromFile(
            tempFile.path,
            filename: 'cv.pdf',
          ),
        });

        final response = await harness.client.authed.post(
          '/applications',
          data: formData,
        );

        expect((response.data as Map)['uploaded'], isTrue);
        expect(refreshAdapter.callCount, 1);
        expect(endpointAdapter.callCount, 2);
        expect(capturedBodies.length, 2);
        expect(capturedBodies[1], greaterThan(0));
        expect(capturedBodies[1], capturedBodies[0]);
        expect(harness.handler.unauthorizedCallCount, 0);
      },
    );

    test(
      'concurrent single-flight: 3 concurrent 401s refresh once, all retry',
      () async {
        final harness = _Harness();
        await harness.seedOldTokens();
        final refreshAdapter = StubAdapter((options) async {
          await Future<void>.delayed(const Duration(milliseconds: 80));
          return _refreshSuccess(options);
        });
        final endpointAdapter = StubAdapter((options) async {
          if (options.headers['Authorization'] == 'Bearer new-access') {
            return _jsonBody(
              _successEnvelope({'ok': true, 'path': options.uri.path}),
              200,
            );
          }
          return _jsonBody(_errorEnvelope(401), 401);
        });
        harness.client.plain.httpClientAdapter = refreshAdapter;
        harness.client.authed.httpClientAdapter = endpointAdapter;

        final results = await Future.wait([
          harness.client.authed.get('/a'),
          harness.client.authed.get('/b'),
          harness.client.authed.get('/c'),
        ]);

        expect(refreshAdapter.callCount, 1);
        expect(endpointAdapter.callCount, 6);
        for (final response in results) {
          expect((response.data as Map)['ok'], isTrue);
        }
        final retriedWithNewToken =
            endpointAdapter.capturedAuthorizationHeaders
                .where((a) => a == 'Bearer new-access')
                .length;
        expect(retriedWithNewToken, 3);
        expect(await harness.store.readAccessToken(), 'new-access');
        expect(await harness.store.readRefreshToken(), 'new-refresh');
        expect(harness.handler.unauthorizedCallCount, 0);
        expect(harness.store.clearAllCount, 0);
      },
    );

    test(
      'FormData safety: persistent 401 multipart retries once, signs out once, forwards DioException without StateError',
      () async {
        final harness = _Harness();
        await harness.seedOldTokens();
        final refreshAdapter = StubAdapter(_refreshSuccess);
        final endpointAdapter = StubAdapter(_always401);
        harness.client.plain.httpClientAdapter = refreshAdapter;
        harness.client.authed.httpClientAdapter = endpointAdapter;

        final formData = FormData.fromMap({
          'file': MultipartFile.fromString('hello', filename: 'hello.txt'),
        });

        Object? caught;
        try {
          await harness.client.authed.post('/upload', data: formData);
        } catch (e) {
          caught = e;
        }

        expect(caught, isA<DioException>());
        expect(caught, isNot(isA<StateError>()));
        expect(caught, isNot(isA<TypeError>()));
        expect((caught! as DioException).response?.statusCode, 401);
        expect(refreshAdapter.callCount, 1);
        expect(endpointAdapter.callCount, 2);
        expect(harness.handler.unauthorizedCallCount, 1);
        expect(harness.store.clearAllCount, 1);
      },
    );

    test(
      'retry non-Dio error is surfaced as DioException, not raw error',
      () async {
        final harness = _Harness();
        await harness.seedOldTokens();
        final refreshAdapter = StubAdapter(_refreshSuccess);
        var endpointCalls = 0;
        final endpointAdapter = StubAdapter((options) async {
          endpointCalls++;
          if (endpointCalls == 1) {
            return _jsonBody(_errorEnvelope(401), 401);
          }
          throw StateError('boom on retry');
        });
        harness.client.plain.httpClientAdapter = refreshAdapter;
        harness.client.authed.httpClientAdapter = endpointAdapter;

        Object? caught;
        try {
          await harness.client.authed.get('/protected');
        } catch (e) {
          caught = e;
        }

        expect(caught, isA<DioException>());
        expect(caught, isNot(isA<StateError>()));
        expect(caught, isNot(isA<TypeError>()));
        expect(refreshAdapter.callCount, 1);
        expect(endpointAdapter.callCount, 2);
      },
    );

    final transientCases =
        <(String, Future<ResponseBody> Function(RequestOptions))>[
          (
            'connectionTimeout',
            (options) async =>
                throw DioException(
                  requestOptions: options,
                  type: DioExceptionType.connectionTimeout,
                  error: 'connect timeout',
                ),
          ),
          (
            'connectionError',
            (options) async =>
                throw DioException(
                  requestOptions: options,
                  type: DioExceptionType.connectionError,
                  error: 'socket closed',
                ),
          ),
          ('HTTP 503', (options) async => _jsonBody(_errorEnvelope(503), 503)),
          ('HTTP 429', (options) async => _jsonBody(_errorEnvelope(429), 429)),
          (
            'malformed payload',
            (options) async => ResponseBody.fromString(
              'not-a-json-map',
              200,
              headers: {
                Headers.contentTypeHeader: ['application/json'],
              },
            ),
          ),
        ];

    for (final (name, refreshHandlerFn) in transientCases) {
      test('transient refresh failure preserves session: $name', () async {
        final harness = _Harness();
        await harness.seedOldTokens();
        final refreshAdapter = StubAdapter(refreshHandlerFn);
        final endpointAdapter = StubAdapter(_always401);
        harness.client.plain.httpClientAdapter = refreshAdapter;
        harness.client.authed.httpClientAdapter = endpointAdapter;

        await expectLater(
          harness.client.authed.get('/protected'),
          throwsA(isA<DioException>()),
        );

        expect(refreshAdapter.callCount, 1);
        expect(endpointAdapter.callCount, 1);
        expect(harness.store.clearAllCount, 0);
        expect(harness.handler.unauthorizedCallCount, 0);
        expect(await harness.store.readAccessToken(), 'old-access');
        expect(await harness.store.readRefreshToken(), 'old-refresh');
      });
    }

    for (final status in [401, 403]) {
      test(
        'explicit $status refresh rejection clears session and calls onUnauthorized',
        () async {
          final harness = _Harness();
          await harness.seedOldTokens();
          final refreshAdapter = StubAdapter(
            (options) async => _jsonBody(_errorEnvelope(status), status),
          );
          final endpointAdapter = StubAdapter(_always401);
          harness.client.plain.httpClientAdapter = refreshAdapter;
          harness.client.authed.httpClientAdapter = endpointAdapter;

          await expectLater(
            harness.client.authed.get('/protected'),
            throwsA(isA<DioException>()),
          );

          expect(refreshAdapter.callCount, 1);
          expect(endpointAdapter.callCount, 1);
          expect(harness.store.clearAllCount, 1);
          expect(harness.handler.unauthorizedCallCount, 1);
          expect(await harness.store.readAccessToken(), isNull);
          expect(await harness.store.readRefreshToken(), isNull);
        },
      );
    }

    test('empty refresh token clears and calls onUnauthorized once', () async {
      final harness = _Harness();
      await harness.store.writeAccessToken('old-access');
      await harness.store.writeRefreshToken('');

      await harness.client.performSingleFlightRefresh();

      expect(harness.store.clearAllCount, 1);
      expect(harness.handler.unauthorizedCallCount, 1);
      expect(await harness.store.readAccessToken(), isNull);
    });

    test(
      'missing refresh token clears and calls onUnauthorized once',
      () async {
        final harness = _Harness();
        await harness.store.writeAccessToken('old-access');

        await harness.client.performSingleFlightRefresh();

        expect(harness.store.clearAllCount, 1);
        expect(harness.handler.unauthorizedCallCount, 1);
      },
    );
  });
}
