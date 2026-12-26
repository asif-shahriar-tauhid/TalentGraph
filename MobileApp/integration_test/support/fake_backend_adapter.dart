import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:talentgraph/core/network/dio_client.dart';
import 'package:talentgraph/core/storage/token_store.dart';
import 'package:talentgraph/features/auth/data/auth_api.dart';
import 'package:talentgraph/features/auth/data/auth_repository.dart';
import 'package:talentgraph/features/auth/domain/auth_state.dart';
import 'package:talentgraph/features/auth/presentation/auth_controller.dart';
import 'package:talentgraph/main.dart';

class RecordedHttpRequest {
  RecordedHttpRequest({
    required this.method,
    required this.path,
    required this.queryParameters,
    required this.headers,
    required this.data,
  });

  final String method;
  final String path;
  final Map<String, dynamic> queryParameters;
  final Map<String, dynamic> headers;
  final dynamic data;
}

class FakeHttpReply {
  const FakeHttpReply({
    required this.statusCode,
    this.body,
    this.headers = const {'content-type': ['application/json']},
    this.delay,
    this.throwTimeout = false,
    this.malformedRawBody,
  });

  final int statusCode;
  final Object? body;
  final Map<String, List<String>> headers;
  final Duration? delay;
  final bool throwTimeout;
  final String? malformedRawBody;
}

typedef FakeRouteHandler =
    FutureOr<FakeHttpReply> Function(RecordedHttpRequest request);

/// In-memory TokenStore for headless integration tests (no platform secure storage).
class InMemoryTokenStore implements TokenStore {
  InMemoryTokenStore({String? accessToken, String? refreshToken}) {
    if (accessToken != null) _store['access_token'] = accessToken;
    if (refreshToken != null) _store['refresh_token'] = refreshToken;
  }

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

/// Fake HTTP adapter implementing contract-accurate TalentGraph JSON envelopes
/// with fault injection (401/403/429/502/timeout/slow/malformed) and call logging.
class FakeBackendAdapter implements HttpClientAdapter {
  final List<RecordedHttpRequest> requests = [];
  final List<({String method, Pattern path, FakeHttpReply reply})> _queued = [];
  final List<({String method, Pattern path, FakeRouteHandler handler})> _routes =
      [];

  String currentAccessToken = 'fake-access-token-1';
  String currentRefreshToken = 'fake-refresh-token-1';

  Map<String, dynamic> candidateUser = {
    'id': 'user-cand-1',
    'name': 'Ada Lovelace',
    'email': 'ada@example.com',
    'role': 'CANDIDATE',
    'status': 'ACTIVE',
    'authProvider': 'GITHUB',
    'emailVerified': true,
    'needPasswordChange': false,
    'githubId': '4242',
    'imageUrl': '',
    'imagePublicId': '',
    'isAssessmentBanned': false,
    'isDeleted': false,
    'deletedAt': null,
    'createdAt': '2026-01-01T00:00:00.000Z',
    'updatedAt': '2026-01-01T00:00:00.000Z',
    'isGithubConnected': true,
    'candidateProfile': {
      'id': 'prof-cand-1',
      'userId': 'user-cand-1',
      'name': 'Ada Lovelace',
      'headline': 'Distributed Systems Engineer',
      'cvUrl': 'https://res.cloudinary.com/testcloud/raw/upload/v1/cv.pdf',
      'subscriptionTier': 'FREE',
    },
  };

  List<Map<String, dynamic>> jobs = [
    {
      'id': 'job-1',
      'companyId': 'comp-1',
      'recruiterId': 'rec-1',
      'title': 'Staff Distributed Systems Engineer',
      'description':
          'Design fault-tolerant consensus engines and high-throughput APIs.',
      'status': 'ACTIVE',
      'assessmentId': 'tmpl-1',
      'workArrangement': 'REMOTE',
      'location': 'Remote',
      'jobType': 'FULL_TIME',
      'experienceLevel': 'SENIOR',
      'responsibilities': ['Lead protocol architecture'],
      'eligibilityNotes': null,
      'closesAt': null,
      'createdAt': '2026-01-05T00:00:00.000Z',
      'updatedAt': '2026-01-05T00:00:00.000Z',
      'company': {
        'id': 'comp-1',
        'name': 'Aether Telemetry',
        'description': 'Observability platform',
        'website': 'https://aether.example.com',
        'logoUrl': '',
        'verificationStatus': 'VERIFIED',
      },
      'assessment': {
        'id': 'tmpl-1',
        'title': 'Consensus Quiz',
        'description': 'Timed assessment',
        'overallDurationSecs': 1800,
        'startsAt': null,
        'endsAt': null,
        '_count': {'questions': 5},
      },
      'requirements': [
        {
          'id': 'req-1',
          'jobId': 'job-1',
          'skillId': 'skill-1',
          'weight': 100.0,
          'minThreshold': 60.0,
          'isPreferred': false,
          'skill': {
            'id': 'skill-1',
            'name': 'Distributed Systems',
            'category': 'Architecture',
            'aliases': ['raft'],
          },
        },
      ],
      '_count': {'applications': 4, 'requirements': 1},
    },
  ];

  List<Map<String, dynamic>> notifications = [
    {
      'id': 'notif-1',
      'userId': 'user-cand-1',
      'category': 'APPLICATION',
      'title': 'Application received',
      'message': 'Aether Telemetry received your application.',
      'targetUrl': '/jobs/job-1',
      'isRead': false,
      'createdAt': '2026-01-10T10:00:00.000Z',
    },
  ];

  void on(String method, Pattern path, FakeRouteHandler handler) {
    _routes.add((method: method.toUpperCase(), path: path, handler: handler));
  }

  void enqueue(String method, Pattern path, FakeHttpReply reply) {
    _queued.add((method: method.toUpperCase(), path: path, reply: reply));
  }

  void reset() {
    requests.clear();
    _queued.clear();
    _routes.clear();
  }

  bool _matches(String method, Pattern pattern, String reqMethod, String path) {
    if (method != reqMethod) return false;
    if (pattern is String) return path == pattern;
    if (pattern is RegExp) return pattern.hasMatch(path);
    return pattern.allMatches(path).isNotEmpty;
  }

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    if (requestStream != null) {
      try {
        await requestStream.drain<void>();
      } catch (_) {}
    }

    final req = RecordedHttpRequest(
      method: options.method.toUpperCase(),
      path: options.path,
      queryParameters: Map<String, dynamic>.from(options.queryParameters),
      headers: Map<String, dynamic>.from(options.headers),
      data: options.data,
    );
    requests.add(req);

    FakeHttpReply? reply;
    final qIdx = _queued.indexWhere(
      (entry) => _matches(entry.method, entry.path, req.method, req.path),
    );
    if (qIdx != -1) {
      reply = _queued.removeAt(qIdx).reply;
    }

    if (reply == null) {
      for (var i = _routes.length - 1; i >= 0; i--) {
        final route = _routes[i];
        if (_matches(route.method, route.path, req.method, req.path)) {
          reply = await route.handler(req);
          break;
        }
      }
    }

    reply ??= _defaultReply(req);

    if (reply.delay != null) {
      await Future<void>.delayed(reply.delay!);
    }

    if (reply.throwTimeout) {
      throw DioException.connectionTimeout(
        timeout: const Duration(seconds: 10),
        requestOptions: options,
      );
    }

    final raw = reply.malformedRawBody ?? jsonEncode(reply.body);
    return ResponseBody.fromString(
      raw,
      reply.statusCode,
      headers: reply.headers,
    );
  }

  FakeHttpReply _defaultReply(RecordedHttpRequest req) {
    final path = req.path;

    if (req.method == 'GET' && path == '/auth/github/url') {
      final state = req.queryParameters['state'] ?? '';
      return FakeHttpReply(
        statusCode: 200,
        body: {
          'success': true,
          'statusCode': 200,
          'message': 'GitHub authorization URL generated.',
          'data': {
            'url':
                'https://github.com/login/oauth/authorize?client_id=test&state=$state',
          },
        },
      );
    }

    if (req.method == 'POST' && path == '/auth/github') {
      return FakeHttpReply(
        statusCode: 200,
        body: {
          'success': true,
          'statusCode': 200,
          'message': 'GitHub authentication successful.',
          'data': {
            'user': candidateUser,
            'accessToken': currentAccessToken,
            'refreshToken': currentRefreshToken,
          },
        },
      );
    }

    if (req.method == 'GET' && path == '/auth/me') {
      return FakeHttpReply(
        statusCode: 200,
        body: {
          'success': true,
          'statusCode': 200,
          'message': 'User profile fetched successfully.',
          'data': {...candidateUser, 'recruiterProfile': null},
        },
      );
    }

    if (req.method == 'POST' && path == '/auth/refresh-token') {
      currentAccessToken = 'fake-access-token-refreshed';
      currentRefreshToken = 'fake-refresh-token-refreshed';
      return FakeHttpReply(
        statusCode: 200,
        body: {
          'success': true,
          'statusCode': 200,
          'message': 'Access token refreshed successfully.',
          'data': {
            'accessToken': currentAccessToken,
            'refreshToken': currentRefreshToken,
          },
        },
      );
    }

    if (req.method == 'POST' && path == '/auth/logout') {
      return const FakeHttpReply(
        statusCode: 200,
        body: {
          'success': true,
          'statusCode': 200,
          'message': 'Logged out successfully.',
          'data': null,
        },
      );
    }

    if (req.method == 'GET' && path == '/jobs') {
      return FakeHttpReply(
        statusCode: 200,
        body: {
          'success': true,
          'statusCode': 200,
          'message': 'Job openings retrieved successfully.',
          'data': jobs,
          'meta': {
            'page': 1,
            'limit': 100,
            'total': jobs.length,
            'totalPages': 1,
          },
        },
      );
    }

    final jobMatch = RegExp(r'^/jobs/([^/]+)$').firstMatch(path);
    if (req.method == 'GET' && jobMatch != null) {
      final jobId = jobMatch.group(1)!;
      final found = jobs.where((j) => j['id'] == jobId).firstOrNull;
      if (found == null) {
        return const FakeHttpReply(
          statusCode: 404,
          body: {
            'success': false,
            'statusCode': 404,
            'message': 'Job opening not found.',
          },
        );
      }
      return FakeHttpReply(
        statusCode: 200,
        body: {
          'success': true,
          'statusCode': 200,
          'message': 'Job opening retrieved successfully.',
          'data': found,
        },
      );
    }

    if (req.method == 'GET' && path == '/candidate/applications') {
      return const FakeHttpReply(
        statusCode: 200,
        body: {
          'success': true,
          'statusCode': 200,
          'message': 'Applications retrieved successfully.',
          'data': <Map<String, dynamic>>[],
          'meta': {
            'page': 1,
            'limit': 100,
            'total': 0,
            'totalPages': 0,
            'serverNow': '2026-01-10T10:00:00.000Z',
          },
        },
      );
    }

    if (req.method == 'GET' && path == '/candidate/profile') {
      return FakeHttpReply(
        statusCode: 200,
        body: {
          'success': true,
          'statusCode': 200,
          'message': 'Candidate profile retrieved successfully.',
          'data': {
            ...(candidateUser['candidateProfile'] as Map<String, dynamic>),
            'email': candidateUser['email'],
            'imageUrl': '',
            'education': <dynamic>[],
            'links': <String, dynamic>{},
            'syncQuota': {
              'total': 3,
              'used': 0,
              'remaining': 3,
              'resetAt': null,
            },
            'verifiedSkills': <dynamic>[],
          },
        },
      );
    }

    if (req.method == 'GET' && path == '/notifications') {
      return FakeHttpReply(
        statusCode: 200,
        body: {
          'success': true,
          'statusCode': 200,
          'message': 'Notifications retrieved successfully.',
          'data': notifications,
          'meta': {
            'page': 1,
            'limit': 50,
            'total': notifications.length,
            'totalPages': 1,
          },
        },
      );
    }

    if (req.method == 'GET' && path == '/notifications/unread-count') {
      final unreadCount =
          notifications.where((n) => n['isRead'] != true).length;
      return FakeHttpReply(
        statusCode: 200,
        body: {
          'success': true,
          'statusCode': 200,
          'message': 'Unread notification count retrieved successfully.',
          'data': {'unreadCount': unreadCount},
        },
      );
    }

    final readMatch = RegExp(r'^/notifications/([^/]+)/read$').firstMatch(path);
    if (req.method == 'PATCH' && readMatch != null) {
      final id = readMatch.group(1)!;
      for (final n in notifications) {
        if (n['id'] == id) {
          n['isRead'] = true;
          return FakeHttpReply(
            statusCode: 200,
            body: {
              'success': true,
              'statusCode': 200,
              'message': 'Notification marked as read.',
              'data': n,
            },
          );
        }
      }
      return const FakeHttpReply(
        statusCode: 404,
        body: {
          'success': false,
          'statusCode': 404,
          'message': 'Notification not found.',
        },
      );
    }

    if (req.method == 'PATCH' && path == '/notifications/read-all') {
      var updated = 0;
      for (final n in notifications) {
        if (n['isRead'] != true) {
          n['isRead'] = true;
          updated++;
        }
      }
      return FakeHttpReply(
        statusCode: 200,
        body: {
          'success': true,
          'statusCode': 200,
          'message': 'All notifications marked as read.',
          'data': {'updatedCount': updated},
        },
      );
    }

    return FakeHttpReply(
      statusCode: 404,
      body: {
        'success': false,
        'statusCode': 404,
        'message': 'Route Not Found: ${req.method} $path',
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

class _HarnessAuthController extends AuthController {
  _HarnessAuthController({
    required this.adapter,
    required this.authenticate,
  });

  final FakeBackendAdapter adapter;
  final Future<String> Function(String url, String scheme) authenticate;

  @override
  AuthState build() {
    dioClient.plain.httpClientAdapter = adapter;
    dioClient.authed.httpClientAdapter = adapter;

    final tokenStore = ref.read(tokenStoreProvider);
    setRepositoryForTesting(
      AuthRepository(
        api: AuthApi(dioClient),
        tokenStore: tokenStore,
        authenticate: authenticate,
      ),
    );

    Future<void>.microtask(bootstrap);
    return const AuthBootstrapping();
  }
}

/// Wires the full MyApp widget tree with real Riverpod + GoRouter + DioClient
/// backed by [FakeBackendAdapter] and [InMemoryTokenStore].
class MobileIntegrationHarness {
  MobileIntegrationHarness({
    FakeBackendAdapter? adapter,
    InMemoryTokenStore? tokenStore,
    Future<String> Function(String url, String scheme)? authenticate,
  }) : adapter = adapter ?? FakeBackendAdapter(),
       tokenStore = tokenStore ?? InMemoryTokenStore(),
       authenticate = authenticate ?? _defaultFakeAuthenticate;

  final FakeBackendAdapter adapter;
  final InMemoryTokenStore tokenStore;
  final Future<String> Function(String url, String scheme) authenticate;

  static Future<String> _defaultFakeAuthenticate(
    String url,
    String scheme,
  ) async {
    final state = Uri.parse(url).queryParameters['state'] ?? '';
    return '$scheme://auth/callback?code=fake-gh-code&state=$state';
  }

  ProviderScope buildApp() {
    SharedPreferences.setMockInitialValues({});
    return ProviderScope(
      overrides: [
        tokenStoreProvider.overrideWithValue(tokenStore),
        authControllerProvider.overrideWith(
          () => _HarnessAuthController(
            adapter: adapter,
            authenticate: authenticate,
          ),
        ),
        dioClientProvider.overrideWith(
          (ref) => ref.watch(authControllerProvider.notifier).dioClient,
        ),
      ],
      child: const MyApp(),
    );
  }
}
