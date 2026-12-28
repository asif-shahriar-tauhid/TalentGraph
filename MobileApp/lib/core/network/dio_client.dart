import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:talentgraph/core/config/app_config.dart';
import 'package:talentgraph/core/storage/token_store.dart';

// Status code → AppFailure mapping per docs/api/auth-contract.md §6.
// The backend error envelope carries no semantic code — only HTTP status — so
// this mapping is the single source of truth. Observed facts (observed-responses.md)
// win over any proposal; the controller relies on distinguishing these.
//
//  401   → unauthorized        (on /auth/me: triggers refresh; if refresh fails → clear tokens)
//  403   → accessDenied        (role ≠ CANDIDATE) / accountUnavailable (blocked/deleted)
//  429   → server              (rate-limited; no dedicated failure type exists)
//  5xx   → server
//  400   → failed              (mapped by caller based on endpoint context)
//  timeout/no connection → network
//  DioException.cancel → canceled
//
// DioClient itself only handles 401 (single-flight refresh). All other status
// codes are mapped to AppFailure by the auth controller in T04.

class StaleSessionException implements Exception {
  const StaleSessionException();

  @override
  String toString() => 'StaleSessionException: response belongs to a previous session';
}

abstract class AuthRefreshHandler {
  Future<String?> get accessToken;
  Future<void> onUnauthorized();
}

class DioClient {
  DioClient({required this.tokenStore, required this.refreshHandler}) {
    _setupPlain();
    _setupAuthed();
  }

  final TokenStore tokenStore;
  final AuthRefreshHandler refreshHandler;

  final Dio plain = Dio();
  final Dio authed = Dio();

  static const String _retryAttemptedKey = '_retried401';
  static const String _sessionEpochKey = '_sessionEpoch';

  int _sessionEpoch = 0;
  int _unauthorizedSignaledEpoch = -1;
  int get sessionEpoch => _sessionEpoch;

  int advanceSession() {
    _sessionEpoch++;
    return _sessionEpoch;
  }

  Future<void> _notifyUnauthorizedOnce(int requestEpoch) async {
    if (requestEpoch != _sessionEpoch) return;
    if (_unauthorizedSignaledEpoch == requestEpoch) return;
    _unauthorizedSignaledEpoch = requestEpoch;
    await tokenStore.clearAll();
    await refreshHandler.onUnauthorized();
  }

  bool _refreshing = false;
  Completer<bool>? _refreshCompleter;

  bool _isExplicitAuthRejection(Object error) {
    return error is DioException &&
        (error.response?.statusCode == 401 ||
            error.response?.statusCode == 403);
  }

  void _setupPlain() {
    plain.options
      ..baseUrl = AppConfig.apiBaseUrl
      ..connectTimeout = const Duration(seconds: 10)
      ..receiveTimeout = const Duration(seconds: 10)
      ..sendTimeout = const Duration(seconds: 10)
      ..headers = {'Accept': 'application/json'};

    plain.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) {
          _logRequest(options);
          return handler.next(options);
        },
      ),
    );
  }

  void _setupAuthed() {
    authed.options
      ..baseUrl = AppConfig.apiBaseUrl
      ..connectTimeout = const Duration(seconds: 10)
      ..receiveTimeout = const Duration(seconds: 10)
      ..sendTimeout = const Duration(seconds: 10)
      ..headers = {'Accept': 'application/json'};

    authed.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) async {
          _logRequest(options);
          final epoch =
              options.extra.putIfAbsent(_sessionEpochKey, () => _sessionEpoch)
                  as int;
          final token = await refreshHandler.accessToken;
          if (epoch != _sessionEpoch) {
            return handler.reject(_staleSessionError(options));
          }
          if (token != null && token.isNotEmpty) {
            options.headers['Authorization'] = 'Bearer $token';
            return handler.next(options);
          }
          final refreshToken = await tokenStore.readRefreshToken();
          if (epoch != _sessionEpoch ||
              refreshToken == null ||
              refreshToken.isEmpty) {
            return handler.reject(_staleSessionError(options));
          }
          return handler.next(options);
        },
        onResponse: (response, handler) {
          final reqEpoch = response.requestOptions.extra[_sessionEpochKey] as int?;
          if (reqEpoch != null && reqEpoch != _sessionEpoch) {
            return handler.reject(
              DioException(
                requestOptions: response.requestOptions,
                type: DioExceptionType.cancel,
                error: const StaleSessionException(),
              ),
            );
          }
          _unwrapResponse(response, handler);
        },
        onError: (error, handler) async {
          await _handleAuthedError(error, handler);
        },
      ),
    );
  }

  void _logRequest(RequestOptions options) {
    final headers = Map<String, dynamic>.from(options.headers);
    headers.remove('Authorization');
  }

  void _unwrapResponse(Response response, ResponseInterceptorHandler handler) {
    final data = response.data;
    if (data is Map<String, dynamic> &&
        data['success'] == true &&
        data.containsKey('data')) {
      final extra = Map<String, dynamic>.from(response.extra);
      if (data['meta'] != null) {
        extra['meta'] = data['meta'];
      }
      return handler.resolve(
        Response(
          data: data['data'],
          requestOptions: response.requestOptions,
          statusCode: response.statusCode,
          statusMessage: response.statusMessage,
          headers: response.headers,
          extra: extra,
        ),
      );
    }
    return handler.next(response);
  }

  DioException _staleSessionError(RequestOptions options) {
    return DioException(
      requestOptions: options,
      type: DioExceptionType.cancel,
      error: const StaleSessionException(),
    );
  }

  Future<void> _handleAuthedError(
    DioException error,
    ErrorInterceptorHandler handler,
  ) async {
    if (error.error is StaleSessionException ||
        error.type == DioExceptionType.cancel) {
      return handler.next(error);
    }

    final reqEpoch = error.requestOptions.extra[_sessionEpochKey] as int?;
    if (reqEpoch != null && reqEpoch != _sessionEpoch) {
      return handler.reject(_staleSessionError(error.requestOptions));
    }

    final response = error.response;
    if (response == null) {
      return handler.next(error);
    }

    final statusCode = response.statusCode ?? 0;

    if (statusCode == 401) {
      final opts = error.requestOptions;
      final epochAtStart = reqEpoch ?? _sessionEpoch;
      if (opts.extra[_retryAttemptedKey] == true) {
        await _notifyUnauthorizedOnce(epochAtStart);
        return handler.next(error);
      }

      final failedAuth = opts.headers['Authorization'] as String?;
      var newToken = await refreshHandler.accessToken;
      if (reqEpoch != null && reqEpoch != _sessionEpoch) {
        return handler.reject(_staleSessionError(opts));
      }

      final alreadyRefreshed =
          newToken != null &&
          newToken.isNotEmpty &&
          failedAuth != 'Bearer $newToken';

      if (!alreadyRefreshed) {
        final refreshed = await _refreshSingleFlight(
          epochAtStart: epochAtStart,
        );
        if (reqEpoch != null && reqEpoch != _sessionEpoch) {
          return handler.reject(_staleSessionError(opts));
        }
        if (!refreshed) {
          return handler.next(error);
        }
        newToken = await refreshHandler.accessToken;
        if (reqEpoch != null && reqEpoch != _sessionEpoch) {
          return handler.reject(_staleSessionError(opts));
        }
        if (newToken == null || newToken.isEmpty) {
          return handler.next(error);
        }
      }

      if (opts.data is FormData) {
        try {
          opts.data = (opts.data as FormData).clone();
        } catch (_) {
          return handler.next(error);
        }
      }

      opts.headers['Authorization'] = 'Bearer $newToken';
      opts.extra[_retryAttemptedKey] = true;
      try {
        final retry = await authed.fetch(opts);
        return handler.resolve(retry);
      } catch (e) {
        if (e is DioException) {
          return handler.next(e);
        }
        return handler.next(
          DioException(
            requestOptions: opts,
            error: e,
            type: DioExceptionType.unknown,
          ),
        );
      }
    }

    return handler.next(error);
  }

  Future<void> performSingleFlightRefresh() async {
    await _refreshSingleFlight(epochAtStart: _sessionEpoch);
  }

  Future<bool> _refreshSingleFlight({required int epochAtStart}) async {
    if (_refreshing) {
      final result = await _refreshCompleter?.future;
      return result ?? false;
    }

    _refreshing = true;
    _refreshCompleter = Completer<bool>();
    try {
      final result = await _attemptRefresh(epochAtStart);
      if (!_refreshCompleter!.isCompleted) {
        _refreshCompleter!.complete(result);
      }
      return result;
    } catch (_) {
      if (!_refreshCompleter!.isCompleted) {
        _refreshCompleter!.complete(false);
      }
      return false;
    } finally {
      _refreshing = false;
      _refreshCompleter = null;
    }
  }

  Future<bool> _attemptRefresh(int epochAtStart) async {
    if (_sessionEpoch != epochAtStart) {
      return false;
    }
    final refreshToken = await tokenStore.readRefreshToken();
    if (_sessionEpoch != epochAtStart) {
      return false;
    }
    if (refreshToken == null || refreshToken.isEmpty) {
      await _notifyUnauthorizedOnce(epochAtStart);
      return false;
    }

    try {
      final response = await plain.post(
        '/auth/refresh-token',
        data: {'refreshToken': refreshToken},
      );
      if (_sessionEpoch != epochAtStart) {
        return false;
      }
      final statusCode = response.statusCode;
      if (statusCode == 401 || statusCode == 403) {
        await _notifyUnauthorizedOnce(epochAtStart);
        return false;
      }
      if (statusCode != null && (statusCode < 200 || statusCode >= 300)) {
        return false;
      }
      final envelope = response.data as Map<String, dynamic>;
      final responseData = envelope['data'] as Map<String, dynamic>;
      final accessToken = responseData['accessToken'] as String?;
      final newRefreshToken = responseData['refreshToken'] as String?;

      if (accessToken == null || accessToken.isEmpty) {
        return false;
      }
      if (_sessionEpoch != epochAtStart) {
        return false;
      }
      await tokenStore.writeAccessToken(accessToken);
      if (newRefreshToken != null) {
        await tokenStore.writeRefreshToken(newRefreshToken);
      }
      return true;
    } catch (e) {
      if (_sessionEpoch != epochAtStart) {
        return false;
      }
      if (_isExplicitAuthRejection(e)) {
        await _notifyUnauthorizedOnce(epochAtStart);
      }
      return false;
    }
  }
}

final dioClientProvider = Provider<DioClient>((ref) {
  throw UnimplementedError(
    'dioClientProvider must be overridden with a real TokenStore and AuthRefreshHandler',
  );
});
