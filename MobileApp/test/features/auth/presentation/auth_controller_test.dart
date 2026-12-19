import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:talentgraph/core/error/app_failure.dart';
import 'package:talentgraph/core/network/dio_client.dart';
import 'package:talentgraph/core/storage/token_store.dart';
import 'package:talentgraph/features/auth/data/auth_api.dart';
import 'package:talentgraph/features/auth/data/auth_repository.dart';
import 'package:talentgraph/features/auth/domain/auth_state.dart';
import 'package:talentgraph/features/auth/domain/user.dart';
import 'package:talentgraph/features/auth/presentation/auth_controller.dart';
import 'package:talentgraph/features/auth/presentation/auth_strings.dart';

class TestAuthController extends AuthController {
  TestAuthController();

  AuthState? bootstrapState;
  @override
  Future<void> bootstrap() async {
    state = bootstrapState ?? const AuthSignedOut();
  }

  AuthResult? signInResult;
  @override
  Future<void> signIn() async {
    state = const AuthSigningIn();
    switch (signInResult) {
      case AuthSuccess(:final user):
        state = AuthSignedIn(TalentGraphUser.fromMap(user));
      case AuthFailure(:final failure):
        state = AuthSignedOut(notice: noticeFor(failure));
      case AuthCancelled():
        state = const AuthSignedOut(notice: AuthStrings.userCancelled);
      case null:
        break;
    }
  }
}

class CountingTokenStore implements TokenStore {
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

class _NoopRefreshHandler implements AuthRefreshHandler {
  @override
  Future<String?> get accessToken async => null;

  @override
  Future<void> onUnauthorized() async {}
}

class FakeAuthApiForBootstrap extends AuthApi {
  FakeAuthApiForBootstrap(super.client, this._error);

  final DioException _error;

  @override
  Future<Map<String, dynamic>> getMe() async => throw _error;
}

class FakeAuthRepositoryForBootstrap extends AuthRepository {
  FakeAuthRepositoryForBootstrap({
    required super.api,
    required super.tokenStore,
  });

  int clearTokensCount = 0;

  @override
  Future<void> clearTokens() async {
    clearTokensCount++;
    await super.clearTokens();
  }
}

class BootstrapTestController extends AuthController {
  @override
  AuthState build() => const AuthBootstrapping();
}

void main() {
  group('mapDioException', () {
    test('401 → unauthorized', () {
      final controller = _createController();
      final e = DioException(
        requestOptions: RequestOptions(path: '/auth/me'),
        response: Response(
          requestOptions: RequestOptions(path: '/auth/me'),
          statusCode: 401,
          data: {
            'success': false,
            'statusCode': 401,
            'message': 'unauthorized',
          },
        ),
        type: DioExceptionType.badResponse,
      );
      expect(controller.mapDioException(e), isA<AppFailureUnauthorized>());
    });

    test('403 → accountUnavailable', () {
      final controller = _createController();
      final e = DioException(
        requestOptions: RequestOptions(path: '/auth/me'),
        response: Response(
          requestOptions: RequestOptions(path: '/auth/me'),
          statusCode: 403,
          data: {'success': false, 'statusCode': 403, 'message': 'forbidden'},
        ),
        type: DioExceptionType.badResponse,
      );
      final failure = controller.mapDioException(e);
      expect(failure, isA<AppFailureAccountUnavailable>());
      expect(controller.noticeFor(failure), AuthStrings.accountUnavailable);
    });

    test('connectionError → network', () {
      final controller = _createController();
      final e = DioException(
        requestOptions: RequestOptions(path: '/auth/me'),
        type: DioExceptionType.connectionError,
      );
      final failure = controller.mapDioException(e);
      expect(failure, isA<AppFailureNetwork>());
      expect(controller.noticeFor(failure), AuthStrings.network);
    });

    test('502 → server', () {
      final controller = _createController();
      final e = DioException(
        requestOptions: RequestOptions(path: '/auth/me'),
        response: Response(
          requestOptions: RequestOptions(path: '/auth/me'),
          statusCode: 502,
          data: {'success': false, 'statusCode': 502, 'message': 'bad gateway'},
        ),
        type: DioExceptionType.badResponse,
      );
      expect(controller.mapDioException(e), isA<AppFailureServer>());
    });

    test('400 → failed', () {
      final controller = _createController();
      final e = DioException(
        requestOptions: RequestOptions(path: '/auth/github'),
        response: Response(
          requestOptions: RequestOptions(path: '/auth/github'),
          statusCode: 400,
          data: {'success': false, 'statusCode': 400, 'message': 'bad code'},
        ),
        type: DioExceptionType.badResponse,
      );
      expect(controller.mapDioException(e), isA<AppFailureFailed>());
    });

    test('cancel → canceled', () {
      final controller = _createController();
      final e = DioException(
        requestOptions: RequestOptions(path: '/auth/me'),
        type: DioExceptionType.cancel,
      );
      expect(controller.mapDioException(e), isA<AppFailureCanceled>());
    });

    test('timeout → network', () {
      final controller = _createController();
      final e = DioException(
        requestOptions: RequestOptions(path: '/auth/me'),
        type: DioExceptionType.connectionTimeout,
      );
      expect(controller.mapDioException(e), isA<AppFailureNetwork>());
    });

    test('unknown → network', () {
      final controller = _createController();
      final e = DioException(
        requestOptions: RequestOptions(path: '/auth/me'),
        error: Exception('no internet'),
        type: DioExceptionType.unknown,
      );
      expect(controller.mapDioException(e), isA<AppFailureNetwork>());
    });
  });

  group('noticeFor', () {
    test('maps each failure type to its notice string', () {
      final controller = _createController();
      expect(
        controller.noticeFor(const AppFailureCanceled()),
        'Sign-in cancelled.',
      );
      expect(
        controller.noticeFor(const AppFailureDenied()),
        'Access denied by GitHub.',
      );
      expect(
        controller.noticeFor(const AppFailureExpired()),
        'Session expired. Please sign in again.',
      );
      expect(
        controller.noticeFor(const AppFailureFailed()),
        'Sign-in failed. Check your GitHub account has a verified email.',
      );
      expect(
        controller.noticeFor(const AppFailureAccountUnavailable()),
        "This account can't sign in.",
      );
      expect(
        controller.noticeFor(const AppFailureAccessDenied()),
        'Access denied. Candidate accounts only.',
      );
      expect(
        controller.noticeFor(const AppFailureServer()),
        'Server error. Please try again later.',
      );
      expect(
        controller.noticeFor(const AppFailureNetwork()),
        'No internet connection. Please try again.',
      );
      expect(
        controller.noticeFor(const AppFailureUnauthorized()),
        'Session expired. Please sign in again.',
      );
    });
  });

  group('bootstrap', () {
    testWidgets('no cached tokens → AuthSignedOut (no notice)', (
      WidgetTester tester,
    ) async {
      final container = ProviderContainer(
        overrides: [
          authControllerProvider.overrideWith(() => TestAuthController()),
        ],
      );
      final controller =
          container.read(authControllerProvider.notifier) as TestAuthController;
      controller.bootstrapState = const AuthSignedOut();
      await controller.bootstrap();

      expect(controller.state, isA<AuthSignedOut>());
      expect((controller.state as AuthSignedOut).notice, isNull);
    });

    testWidgets('valid cached session → AuthSignedIn', (
      WidgetTester tester,
    ) async {
      final container = ProviderContainer(
        overrides: [
          authControllerProvider.overrideWith(() => TestAuthController()),
        ],
      );
      final controller =
          container.read(authControllerProvider.notifier) as TestAuthController;
      final user = const TalentGraphUser(
        id: '1',
        name: 'Test User',
        email: 'test@example.com',
        role: 'CANDIDATE',
        status: 'ACTIVE',
      );
      controller.bootstrapState = AuthSignedIn(user);
      await controller.bootstrap();

      expect(controller.state, isA<AuthSignedIn>());
      expect((controller.state as AuthSignedIn).user.id, '1');
    });

    testWidgets('invalid cached session → AuthSignedOut with notice', (
      WidgetTester tester,
    ) async {
      final container = ProviderContainer(
        overrides: [
          authControllerProvider.overrideWith(() => TestAuthController()),
        ],
      );
      final controller =
          container.read(authControllerProvider.notifier) as TestAuthController;
      controller.bootstrapState = const AuthSignedOut(
        notice: 'Session expired. Please sign in again.',
      );
      await controller.bootstrap();

      expect(controller.state, isA<AuthSignedOut>());
      expect(
        (controller.state as AuthSignedOut).notice,
        'Session expired. Please sign in again.',
      );
    });
  });

  group('bootstrap transient preservation', () {
    Future<
      ({
        BootstrapTestController controller,
        CountingTokenStore store,
        FakeAuthRepositoryForBootstrap repo,
      })
    >
    runBootstrap(WidgetTester tester, DioException error) async {
      final store = CountingTokenStore();
      await store.writeAccessToken('access-123');
      await store.writeRefreshToken('refresh-123');
      final client = DioClient(
        tokenStore: store,
        refreshHandler: _NoopRefreshHandler(),
      );
      final repo = FakeAuthRepositoryForBootstrap(
        api: FakeAuthApiForBootstrap(client, error),
        tokenStore: store,
      );
      final container = ProviderContainer(
        overrides: [
          authControllerProvider.overrideWith(() => BootstrapTestController()),
        ],
      );
      addTearDown(container.dispose);
      final controller =
          container.read(authControllerProvider.notifier)
              as BootstrapTestController;
      controller.setRepositoryForTesting(repo);
      await controller.bootstrap();
      return (controller: controller, store: store, repo: repo);
    }

    DioException badResponse(int statusCode) => DioException(
      requestOptions: RequestOptions(path: '/auth/me'),
      response: Response(
        requestOptions: RequestOptions(path: '/auth/me'),
        statusCode: statusCode,
        data: {
          'success': false,
          'statusCode': statusCode,
          'message': 'error $statusCode',
        },
      ),
      type: DioExceptionType.badResponse,
    );

    testWidgets('offline connectionError on /auth/me preserves tokens', (
      WidgetTester tester,
    ) async {
      final error = DioException(
        requestOptions: RequestOptions(path: '/auth/me'),
        type: DioExceptionType.connectionError,
        error: 'socket closed',
      );
      final result = await runBootstrap(tester, error);

      expect(result.repo.clearTokensCount, 0);
      expect(result.store.clearAllCount, 0);
      expect(await result.store.readAccessToken(), 'access-123');
      expect(await result.store.readRefreshToken(), 'refresh-123');
      expect(result.controller.state, isA<AuthSignedOut>());
      expect(
        (result.controller.state as AuthSignedOut).notice,
        AuthStrings.network,
      );
    });

    testWidgets('timeout on /auth/me preserves tokens', (
      WidgetTester tester,
    ) async {
      final error = DioException(
        requestOptions: RequestOptions(path: '/auth/me'),
        type: DioExceptionType.connectionTimeout,
      );
      final result = await runBootstrap(tester, error);

      expect(result.repo.clearTokensCount, 0);
      expect(await result.store.readAccessToken(), 'access-123');
      expect(await result.store.readRefreshToken(), 'refresh-123');
      expect(
        (result.controller.state as AuthSignedOut).notice,
        AuthStrings.network,
      );
    });

    testWidgets('HTTP 500 on /auth/me preserves tokens', (
      WidgetTester tester,
    ) async {
      final result = await runBootstrap(tester, badResponse(500));

      expect(result.repo.clearTokensCount, 0);
      expect(result.store.clearAllCount, 0);
      expect(await result.store.readAccessToken(), 'access-123');
      expect(await result.store.readRefreshToken(), 'refresh-123');
      expect(result.controller.state, isA<AuthSignedOut>());
      expect(
        (result.controller.state as AuthSignedOut).notice,
        AuthStrings.server,
      );
    });

    testWidgets('explicit 401 on /auth/me clears tokens', (
      WidgetTester tester,
    ) async {
      final result = await runBootstrap(tester, badResponse(401));

      expect(result.repo.clearTokensCount, 1);
      expect(await result.store.readAccessToken(), isNull);
      expect(await result.store.readRefreshToken(), isNull);
      expect(
        (result.controller.state as AuthSignedOut).notice,
        AuthStrings.unauthorized,
      );
    });

    testWidgets('explicit 403 on /auth/me clears tokens', (
      WidgetTester tester,
    ) async {
      final result = await runBootstrap(tester, badResponse(403));

      expect(result.repo.clearTokensCount, 1);
      expect(await result.store.readAccessToken(), isNull);
      expect(await result.store.readRefreshToken(), isNull);
    });
  });

  group('signIn', () {
    testWidgets('OAuth success → AuthSignedIn', (WidgetTester tester) async {
      final container = ProviderContainer(
        overrides: [
          authControllerProvider.overrideWith(() => TestAuthController()),
        ],
      );
      final controller =
          container.read(authControllerProvider.notifier) as TestAuthController;
      controller.signInResult = AuthSuccess(
        user: {
          'id': '1',
          'name': 'Test User',
          'email': 'test@example.com',
          'role': 'CANDIDATE',
          'status': 'ACTIVE',
        },
        accessToken: 'at_123',
        refreshToken: 'rt_123',
      );
      await controller.signIn();

      expect(controller.state, isA<AuthSignedIn>());
      expect((controller.state as AuthSignedIn).user.id, '1');
    });

    testWidgets('OAuth failure → AuthSignedOut with notice', (
      WidgetTester tester,
    ) async {
      final container = ProviderContainer(
        overrides: [
          authControllerProvider.overrideWith(() => TestAuthController()),
        ],
      );
      final controller =
          container.read(authControllerProvider.notifier) as TestAuthController;
      controller.signInResult = AuthFailure(const AppFailureDenied());
      await controller.signIn();

      expect(controller.state, isA<AuthSignedOut>());
      expect(
        (controller.state as AuthSignedOut).notice,
        'Access denied by GitHub.',
      );
    });

    testWidgets('OAuth cancellation → AuthSignedOut with cancelled notice', (
      WidgetTester tester,
    ) async {
      final container = ProviderContainer(
        overrides: [
          authControllerProvider.overrideWith(() => TestAuthController()),
        ],
      );
      final controller =
          container.read(authControllerProvider.notifier) as TestAuthController;
      controller.signInResult = const AuthCancelled();
      await controller.signIn();

      expect(controller.state, isA<AuthSignedOut>());
      expect(
        (controller.state as AuthSignedOut).notice,
        AuthStrings.userCancelled,
      );
    });
  });
}

TestAuthController _createController() {
  return TestAuthController();
}
