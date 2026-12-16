import 'package:dio/dio.dart';
import 'package:talentgraph/core/error/app_failure.dart';

/// Shared DioException → AppFailure mapping for auth endpoints.
AppFailure mapAuthDioException(DioException e) {
  final statusCode = e.response?.statusCode;

  switch (e.type) {
    case DioExceptionType.cancel:
      return const AppFailureCanceled();
    case DioExceptionType.connectionTimeout:
    case DioExceptionType.connectionError:
    case DioExceptionType.sendTimeout:
    case DioExceptionType.receiveTimeout:
    case DioExceptionType.unknown:
      return const AppFailureNetwork();
    case DioExceptionType.badResponse:
      switch (statusCode) {
        case 401:
          return const AppFailureUnauthorized();
        case 403:
          return const AppFailureAccountUnavailable();
        case 429:
        case 500:
        case 502:
        case 503:
        case 504:
          return const AppFailureServer();
        case 400:
          return const AppFailureFailed();
        default:
          return const AppFailureServer();
      }
    default:
      return const AppFailureServer();
  }
}
