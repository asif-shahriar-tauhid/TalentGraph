import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:talentgraph/core/config/app_config.dart';
import 'package:talentgraph/core/error/app_failure.dart';
import 'package:talentgraph/core/network/dio_client.dart';
import 'package:talentgraph/core/storage/token_store.dart';
import 'package:talentgraph/features/auth/data/auth_api.dart';
import 'package:talentgraph/features/auth/data/auth_repository.dart';
import 'package:talentgraph/features/auth/domain/auth_error_mapper.dart';
import 'package:talentgraph/features/auth/domain/auth_state.dart';
import 'package:talentgraph/features/auth/domain/user.dart';
import 'package:talentgraph/features/auth/presentation/auth_strings.dart';
import 'package:talentgraph/features/auth/presentation/session_controller.dart';

final tokenStoreProvider = Provider<TokenStore>((ref) {
  return SecureTokenStore(storage: FlutterSecureStorage());
});

final authControllerProvider = NotifierProvider<AuthController, AuthState>(
  AuthController.new,
);

class AuthController extends Notifier<AuthState> implements AuthRefreshHandler {
  late AuthRepository _repository;
  bool _repoInitialized = false;
  DioClient? _dioClient;
  bool _bootstrapped = false;

  /// Shared authenticated DioClient for API repositories.
  DioClient get dioClient => _dioClient ??= DioClient(
    tokenStore: ref.read(tokenStoreProvider),
    refreshHandler: this,
  );

  /// Exposed for testing only.
  AuthRepository get repository => _repository;

  /// Exposed for testing only.
  void setRepositoryForTesting(AuthRepository repo) {
    _repository = repo;
    _repoInitialized = true;
  }

  /// Exposed for testing only.
  void setStateForTesting(AuthState newState) {
    state = newState;
  }

  /// Clears any stale notice and returns to unauthenticated state,
  /// e.g. when the user taps "Back to welcome" from an error screen.
  void resetToSignedOut() {
    state = const AuthSignedOut();
  }

  @override
  AuthState build() {
    _init();
    return const AuthBootstrapping();
  }

  Future<void> _init() async {
    final tokenStore = ref.read(tokenStoreProvider);
    _repository = _createRepository(tokenStore);
    _repoInitialized = true;
    await bootstrap();
  }

  /// Creates the repository — overridden in tests to inject a fake API.
  AuthRepository _createRepository(TokenStore tokenStore) {
    _dioClient ??= DioClient(tokenStore: tokenStore, refreshHandler: this);
    return AuthRepository(api: AuthApi(_dioClient!), tokenStore: tokenStore);
  }

  @override
  Future<String?> get accessToken async {
    if (!_repoInitialized) {
      return ref.read(tokenStoreProvider).readAccessToken();
    }
    final tokens = await _repository.readStoredTokens();
    return tokens?.accessToken;
  }

  Future<void> revokeSessionOnServer() async {
    if (_repoInitialized) {
      await _repository.revokeSessionOnServer();
      return;
    }
    final tokenStore = ref.read(tokenStoreProvider);
    final refreshToken = await tokenStore.readRefreshToken();
    final accessToken = await tokenStore.readAccessToken();
    await AuthApi(dioClient).logout(
      refreshToken: refreshToken,
      accessToken: accessToken,
    );
  }

  Future<void> clearLocalSessionTokens() async {
    if (_repoInitialized) {
      await _repository.clearTokens();
      return;
    }
    await ref.read(tokenStoreProvider).clearAll();
  }

  void markSignedOut({String? notice}) {
    _bootstrapped = false;
    state = AuthSignedOut(notice: notice);
  }

  /// Syncs server-confirmed user fields (e.g. name or avatar) into the
  /// active signed-in auth state without triggering a full bootstrap.
  void updateSignedInUser({
    String? name,
    String? imageUrl,
    bool clearImageUrl = false,
  }) {
    final current = state;
    if (current is! AuthSignedIn) return;
    state = AuthSignedIn(
      current.user.copyWith(
        name: name ?? current.user.name,
        imageUrl: clearImageUrl ? null : (imageUrl ?? current.user.imageUrl),
      ),
    );
  }

  /// Re-fetches `/auth/me` from the server to synchronize authoritative user
  /// fields (such as subscription tier after bKash checkout).
  Future<TalentGraphUser?> refreshCurrentUser() async {
    final epoch = ref.read(sessionControllerProvider);
    try {
      final api = _repoInitialized ? _repository.api : AuthApi(dioClient);
      final userMap = await api.getMe();
      if (!ref.mounted || ref.read(sessionControllerProvider) != epoch) {
        return null;
      }
      final user = TalentGraphUser.fromMap(userMap);
      if (state is AuthSignedIn) {
        state = AuthSignedIn(user);
      }
      return user;
    } catch (e) {
      debugPrint('AuthController.refreshCurrentUser error: ${e.runtimeType}');
      return null;
    }
  }

  @override
  Future<void> onUnauthorized() async {
    if (state is! AuthSignedIn && state is! AuthBootstrapping) return;
    await ref.read(sessionControllerProvider.notifier).signOut(
      notice: AuthStrings.unauthorized,
      revokeOnServer: false,
    );
  }

  /// Cold start: read stored tokens, validate via /auth/me, role check.
  Future<void> bootstrap() async {
    if (_bootstrapped) return;
    _bootstrapped = true;

    final epoch = ref.read(sessionControllerProvider);
    final tokens = await _repository.readStoredTokens();
    if (ref.read(sessionControllerProvider) != epoch) return;
    if (tokens == null) {
      state = const AuthSignedOut();
      return;
    }

    try {
      final userMap = await _repository.api.getMe();
      if (ref.read(sessionControllerProvider) != epoch) return;
      final user = TalentGraphUser.fromMap(userMap);
      if (!user.isCandidate) {
        await ref.read(sessionControllerProvider.notifier).signOut(
          notice: AuthStrings.accessDenied,
          revokeOnServer: false,
        );
        return;
      }
      if (user.status.isNotEmpty && !user.isActive) {
        await ref.read(sessionControllerProvider.notifier).signOut(
          notice: AuthStrings.accountUnavailable,
          revokeOnServer: false,
        );
        return;
      }
      ref.read(sessionControllerProvider.notifier).beginSession(user);
      state = AuthSignedIn(user);
    } on DioException catch (e) {
      if (ref.read(sessionControllerProvider) != epoch) return;
      final failure = mapDioException(e);
      if (_isExplicitAuthRejection(e)) {
        await ref.read(sessionControllerProvider.notifier).signOut(
          notice: noticeFor(failure),
          revokeOnServer: false,
        );
        return;
      }
      state = AuthSignedOut(notice: noticeFor(failure));
    } on Exception catch (e) {
      if (ref.read(sessionControllerProvider) != epoch) return;
      debugPrint('AuthController.bootstrap error: ${e.runtimeType}');
      state = const AuthSignedOut(notice: AuthStrings.failed);
    }
  }

  bool _isExplicitAuthRejection(Object error) {
    return error is DioException &&
        (error.response?.statusCode == 401 ||
            error.response?.statusCode == 403);
  }

  /// GitHub OAuth flow: authorize URL → system browser → verify state →
  /// exchange code → store tokens → role check → signed in.
  Future<void> signIn() async {
    final epoch = ref.read(sessionControllerProvider);
    state = const AuthSigningIn();

    final result = await _repository.signIn();
    if (ref.read(sessionControllerProvider) != epoch) return;

    switch (result) {
      case AuthSuccess(:final user, :final accessToken, :final refreshToken):
        await _repository.storeTokens(
          accessToken: accessToken,
          refreshToken: refreshToken,
        );
        if (ref.read(sessionControllerProvider) != epoch) return;
        final u = TalentGraphUser.fromMap(user);
        if (!u.isCandidate) {
          await ref.read(sessionControllerProvider.notifier).signOut(
            notice: AuthStrings.accessDenied,
            revokeOnServer: false,
          );
          return;
        }
        if (u.status.isNotEmpty && !u.isActive) {
          await ref.read(sessionControllerProvider.notifier).signOut(
            notice: AuthStrings.accountUnavailable,
            revokeOnServer: false,
          );
          return;
        }
        ref.read(sessionControllerProvider.notifier).beginSession(u);
        state = AuthSignedIn(u);
      case AuthFailure(:final failure):
        state = AuthSignedOut(notice: noticeFor(failure));
      case AuthCancelled():
        state = const AuthSignedOut(notice: AuthStrings.userCancelled);
    }
  }

  /// Debug-only sign-in: logs into localhost backend as the seeded candidate
  /// so real jobs and FCM device registration work, falling back to the mock
  /// user when offline or pointed at a remote host.
  Future<void> signInAsDebugCandidate() async {
    if (!kDebugMode) return;
    final baseUrl = AppConfig.apiBaseUrl;
    final isLocal =
        baseUrl.contains('127.0.0.1') || baseUrl.contains('localhost');

    if (isLocal) {
      try {
        final response = await dioClient.plain.post<Map<String, dynamic>>(
          '/auth/login',
          data: const {
            'email': 'candidate.cred@talentgraph.test',
            'password': 'TestPass@123',
          },
          options: Options(
            sendTimeout: const Duration(seconds: 5),
            receiveTimeout: const Duration(seconds: 5),
          ),
        );
        final data = response.data?['data'];
        if (data is Map) {
          final accessToken = data['accessToken']?.toString() ?? '';
          final refreshToken = data['refreshToken']?.toString() ?? '';
          final rawUser = data['user'];
          if (accessToken.isNotEmpty &&
              refreshToken.isNotEmpty &&
              rawUser is Map) {
            await _repository.storeTokens(
              accessToken: accessToken,
              refreshToken: refreshToken,
            );
            final user = TalentGraphUser.fromMap(
              Map<String, dynamic>.from(rawUser),
            );
            ref.read(sessionControllerProvider.notifier).beginSession(user);
            state = AuthSignedIn(user);
            return;
          }
        }
      } catch (e) {
        debugPrint('AuthController.signInAsDebugCandidate fallback: $e');
      }
    }

    setStateForTesting(
      const AuthSignedIn(
        TalentGraphUser(
          id: 'debug_1',
          name: 'Debug User',
          email: 'debug@example.com',
          role: 'CANDIDATE',
          status: 'ACTIVE',
          imageUrl: null,
          subscriptionPlan: SubscriptionPlan.free,
        ),
      ),
    );
  }

  /// Sign out: delegates to SessionController.
  Future<void> signOut() async {
    await ref.read(sessionControllerProvider.notifier).signOut();
  }

  /// Map a DioException to an AppFailure per contract §6.
  AppFailure mapDioException(DioException e) => mapAuthDioException(e);

  String noticeFor(AppFailure failure) {
    switch (failure) {
      case AppFailureCanceled():
        return AuthStrings.cancelled;
      case AppFailureDenied():
        return AuthStrings.denied;
      case AppFailureExpired():
        return AuthStrings.expired;
      case AppFailureFailed():
        return AuthStrings.failed;
      case AppFailureAccountUnavailable():
        return AuthStrings.accountUnavailable;
      case AppFailureAccessDenied():
        return AuthStrings.accessDenied;
      case AppFailureServer():
        return AuthStrings.server;
      case AppFailureNetwork():
        return AuthStrings.network;
      case AppFailureUnauthorized():
        return AuthStrings.unauthorized;
    }
  }
}