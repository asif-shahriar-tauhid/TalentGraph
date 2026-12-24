import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_web_auth_2/flutter_web_auth_2.dart';
import 'package:open_filex/open_filex.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';
import 'package:talentgraph/core/data/repositories.dart';
import 'package:talentgraph/core/network/dio_client.dart';

class PaymentException implements Exception {
  const PaymentException(
    this.message, {
    this.statusCode,
    this.isConflict = false,
    this.isUnauthorized = false,
    this.isNetworkError = false,
  });

  final String message;
  final int? statusCode;
  final bool isConflict;
  final bool isUnauthorized;
  final bool isNetworkError;

  @override
  String toString() => message;
}

class BkashCheckoutSession {
  const BkashCheckoutSession({
    required this.paymentId,
    required this.bkashUrl,
    required this.transactionId,
  });

  factory BkashCheckoutSession.fromMap(Map<String, dynamic> map) {
    final paymentId = (map['paymentID'] ?? '').toString().trim();
    final bkashUrl = (map['bkashURL'] ?? '').toString().trim();
    final transactionId = (map['transactionId'] ?? '').toString().trim();
    if (paymentId.isEmpty || bkashUrl.isEmpty || transactionId.isEmpty) {
      throw const PaymentException(
        'Server returned an incomplete bKash checkout session.',
      );
    }
    return BkashCheckoutSession(
      paymentId: paymentId,
      bkashUrl: bkashUrl,
      transactionId: transactionId,
    );
  }

  final String paymentId;
  final String bkashUrl;
  final String transactionId;
}

class PaymentTransactionModel {
  const PaymentTransactionModel({
    required this.id,
    required this.amount,
    required this.currency,
    required this.gateway,
    required this.gatewayTransactionId,
    required this.status,
    required this.description,
    required this.createdAt,
    required this.invoiceNumber,
    this.payerAccount,
  });

  factory PaymentTransactionModel.fromMap(Map<String, dynamic> map) {
    final rawAmount = map['amount'];
    final amount =
        rawAmount is num
            ? rawAmount.toDouble()
            : double.tryParse(rawAmount?.toString() ?? '') ?? 0.0;
    final rawCreatedAt = map['createdAt']?.toString();
    final createdAt =
        rawCreatedAt != null
            ? (DateTime.tryParse(rawCreatedAt) ?? DateTime.now())
            : DateTime.now();
    final rawPayer = map['payerAccount']?.toString().trim();
    return PaymentTransactionModel(
      id: (map['id'] ?? '').toString(),
      amount: amount,
      currency: (map['currency'] ?? 'BDT').toString(),
      gateway: (map['gateway'] ?? 'BKASH').toString().toUpperCase(),
      gatewayTransactionId: (map['gatewayTransactionId'] ?? '').toString(),
      status: (map['status'] ?? 'PENDING').toString().toUpperCase(),
      description: (map['description'] ?? '').toString(),
      createdAt: createdAt,
      invoiceNumber: (map['invoiceNumber'] ?? '').toString(),
      payerAccount: (rawPayer != null && rawPayer.isNotEmpty) ? rawPayer : null,
    );
  }

  final String id;
  final double amount;
  final String currency;
  final String gateway;
  final String gatewayTransactionId;
  final String status;
  final String description;
  final DateTime createdAt;
  final String invoiceNumber;
  final String? payerAccount;

  bool get isSuccess => status == 'SUCCESS';

  String get planLabel {
    final first = description.split('|').first.trim();
    return first.isNotEmpty ? first : 'Candidate Premium — Monthly';
  }

  String get displayGateway => switch (gateway) {
    'BKASH' => 'bKash',
    'SSLCOMMERZ' => 'SSLCommerz',
    'STRIPE' => 'Stripe',
    _ => gateway,
  };
}

class SubscriptionInfoModel {
  const SubscriptionInfoModel({
    required this.id,
    required this.tier,
    required this.status,
    required this.gateway,
    this.currentPeriodStart,
    this.currentPeriodEnd,
    this.cancelAtPeriodEnd = false,
  });

  factory SubscriptionInfoModel.fromMap(Map<String, dynamic> map) {
    return SubscriptionInfoModel(
      id: (map['id'] ?? '').toString(),
      tier: (map['tier'] ?? 'FREE').toString().toUpperCase(),
      status: (map['status'] ?? '').toString().toUpperCase(),
      gateway: (map['gateway'] ?? 'BKASH').toString().toUpperCase(),
      currentPeriodStart: _tryParseDate(map['currentPeriodStart']),
      currentPeriodEnd: _tryParseDate(map['currentPeriodEnd']),
      cancelAtPeriodEnd: map['cancelAtPeriodEnd'] == true,
    );
  }

  static DateTime? _tryParseDate(Object? value) {
    if (value is! String || value.trim().isEmpty) return null;
    return DateTime.tryParse(value.trim());
  }

  final String id;
  final String tier;
  final String status;
  final String gateway;
  final DateTime? currentPeriodStart;
  final DateTime? currentPeriodEnd;
  final bool cancelAtPeriodEnd;

  bool get isActivePremium =>
      tier == 'PREMIUM' &&
      status == 'ACTIVE' &&
      (currentPeriodEnd == null || currentPeriodEnd!.isAfter(DateTime.now()));
}

class PaymentTransactionsResult {
  const PaymentTransactionsResult({
    required this.transactions,
    this.subscription,
  });

  final List<PaymentTransactionModel> transactions;
  final SubscriptionInfoModel? subscription;
}

abstract class PaymentRepository {
  Future<BkashCheckoutSession> createBkashCheckout();

  Future<PaymentTransactionsResult> getMyTransactions({
    int page = 1,
    int limit = 50,
  });

  Future<String> downloadReceiptPdf(String transactionId);
}

class DioPaymentRepository implements PaymentRepository {
  DioPaymentRepository(
    this._dioClient, {
    Future<Directory> Function()? directoryProvider,
  }) : _directoryProvider = directoryProvider ?? _defaultDirectoryProvider;

  final DioClient _dioClient;
  final Future<Directory> Function() _directoryProvider;

  static Future<Directory> _defaultDirectoryProvider() async {
    try {
      return await getApplicationDocumentsDirectory();
    } catch (_) {
      return getTemporaryDirectory();
    }
  }

  @override
  Future<BkashCheckoutSession> createBkashCheckout() async {
    try {
      final response = await _dioClient.authed.post<dynamic>(
        '/payments/bkash/create',
        data: const {'plan': 'CANDIDATE_PREMIUM', 'platform': 'mobile'},
      );
      final map = _unwrapDataMap(response.data);
      if (map == null) {
        throw const PaymentException(
          'Received an unexpected response when creating bKash checkout.',
        );
      }
      return BkashCheckoutSession.fromMap(map);
    } on PaymentException {
      rethrow;
    } on DioException catch (e) {
      throw _toPaymentException(
        e,
        fallbackMessage: 'Could not start bKash checkout. Please try again.',
      );
    }
  }

  @override
  Future<PaymentTransactionsResult> getMyTransactions({
    int page = 1,
    int limit = 50,
  }) async {
    try {
      final response = await _dioClient.authed.get<dynamic>(
        '/payments/transactions',
        queryParameters: {'page': page, 'limit': limit},
      );
      final map = _unwrapDataMap(response.data);
      if (map == null) {
        return const PaymentTransactionsResult(transactions: []);
      }

      final rawTxList = map['transactions'];
      final transactions = <PaymentTransactionModel>[];
      if (rawTxList is List) {
        for (final item in rawTxList) {
          if (item is Map) {
            transactions.add(
              PaymentTransactionModel.fromMap(Map<String, dynamic>.from(item)),
            );
          }
        }
      }

      final rawSub = map['subscription'];
      final subscription =
          rawSub is Map
              ? SubscriptionInfoModel.fromMap(Map<String, dynamic>.from(rawSub))
              : null;

      return PaymentTransactionsResult(
        transactions: transactions,
        subscription: subscription,
      );
    } on PaymentException {
      rethrow;
    } on DioException catch (e) {
      throw _toPaymentException(
        e,
        fallbackMessage: 'Could not load payment history. Please try again.',
      );
    }
  }

  @override
  Future<String> downloadReceiptPdf(String transactionId) async {
    final trimmedId = transactionId.trim();
    if (trimmedId.isEmpty) {
      throw const PaymentException('Invalid transaction ID.');
    }

    final safeId = trimmedId.replaceAll(RegExp(r'[^a-zA-Z0-9_-]'), '');
    final baseDir = await _directoryProvider();
    final receiptsDir = Directory('${baseDir.path}/receipts');
    if (!await receiptsDir.exists()) {
      await receiptsDir.create(recursive: true);
    }
    final filePath =
        '${receiptsDir.path}/TalentGraph-Receipt-${safeId.isNotEmpty ? safeId : 'payment'}.pdf';
    final file = File(filePath);

    try {
      await _dioClient.authed.download(
        '/payments/transactions/${Uri.encodeComponent(trimmedId)}/receipt.pdf',
        filePath,
        options: Options(
          headers: const {'Accept': 'application/pdf'},
          receiveTimeout: const Duration(seconds: 30),
        ),
      );
      if (!await file.exists() || await file.length() == 0) {
        await _deleteIfExists(file);
        throw const PaymentException(
          'Downloaded receipt PDF was empty. Please try again.',
        );
      }
      return filePath;
    } on PaymentException {
      rethrow;
    } on DioException catch (e) {
      await _deleteIfExists(file);
      throw _toPaymentException(
        e,
        fallbackMessage: 'Could not download receipt PDF. Please try again.',
      );
    } catch (e) {
      await _deleteIfExists(file);
      throw PaymentException('Could not save receipt PDF: $e');
    }
  }

  Future<void> _deleteIfExists(File file) async {
    try {
      if (await file.exists()) {
        await file.delete();
      }
    } catch (_) {
      // Ignore cleanup failure
    }
  }

  Map<String, dynamic>? _unwrapDataMap(dynamic raw) {
    if (raw is! Map) return null;
    final map = Map<String, dynamic>.from(raw);
    final nested = map['data'];
    if (nested is Map) {
      return Map<String, dynamic>.from(nested);
    }
    return map;
  }

  Never _toPaymentException(
    DioException e, {
    required String fallbackMessage,
  }) {
    if (e.error is StaleSessionException) {
      throw e;
    }

    final statusCode = e.response?.statusCode;
    String? serverMessage;
    final rawBody = e.response?.data;
    if (rawBody is Map) {
      final msg = rawBody['message'];
      if (msg is String && msg.trim().isNotEmpty) {
        serverMessage = msg.trim();
      }
    }

    switch (statusCode) {
      case 400:
        throw PaymentException(
          serverMessage ?? 'Receipt is only available for completed payments.',
          statusCode: 400,
        );
      case 401:
        throw const PaymentException(
          'Your session has expired. Please sign in again.',
          statusCode: 401,
          isUnauthorized: true,
        );
      case 403:
        throw PaymentException(
          serverMessage ?? 'You do not have permission to access this receipt.',
          statusCode: 403,
        );
      case 404:
        throw PaymentException(
          serverMessage ?? 'Transaction was not found.',
          statusCode: 404,
        );
      case 409:
        throw PaymentException(
          serverMessage ??
              'You already have an active Candidate Premium subscription.',
          statusCode: 409,
          isConflict: true,
        );
    }

    if (statusCode != null && statusCode >= 500) {
      throw PaymentException(
        serverMessage ?? 'Server error. Please try again shortly.',
        statusCode: statusCode,
      );
    }

    if (e.type == DioExceptionType.connectionTimeout ||
        e.type == DioExceptionType.sendTimeout ||
        e.type == DioExceptionType.receiveTimeout ||
        e.type == DioExceptionType.connectionError) {
      throw const PaymentException(
        'Network error. Please check your connection and try again.',
        isNetworkError: true,
      );
    }

    throw PaymentException(
      serverMessage ?? fallbackMessage,
      statusCode: statusCode,
    );
  }
}

class MockPaymentRepository implements PaymentRepository {
  @override
  Future<BkashCheckoutSession> createBkashCheckout() async {
    throw const PaymentException(
      'bKash checkout is unavailable in mock mode.',
    );
  }

  @override
  Future<PaymentTransactionsResult> getMyTransactions({
    int page = 1,
    int limit = 50,
  }) async {
    return const PaymentTransactionsResult(transactions: []);
  }

  @override
  Future<String> downloadReceiptPdf(String transactionId) async {
    throw const PaymentException(
      'Receipt PDF download is unavailable in mock mode.',
    );
  }
}

final paymentRepositoryProvider = Provider<PaymentRepository>((ref) {
  ref.keepAlive();
  if (ref.watch(useMockApiProvider)) {
    return MockPaymentRepository();
  }
  return DioPaymentRepository(ref.watch(dioClientProvider));
});

final bkashWebAuthLauncherProvider =
    Provider<Future<String> Function(String url, String callbackUrlScheme)>(
      (ref) =>
          (String url, String callbackUrlScheme) =>
              FlutterWebAuth2.authenticate(
                url: url,
                callbackUrlScheme: callbackUrlScheme,
              ),
    );

final receiptFileOpenerProvider = Provider<Future<void> Function(String path)>(
  (ref) => (String filePath) async {
    final result = await OpenFilex.open(filePath, type: 'application/pdf');
    if (result.type != ResultType.done) {
      throw PaymentException(
        result.message.isNotEmpty
            ? result.message
            : 'No PDF viewer available to open this receipt.',
      );
    }
  },
);

final receiptFileSharerProvider =
    Provider<Future<void> Function(String filePath, {String? subject})>(
      (ref) => (String filePath, {String? subject}) async {
        await SharePlus.instance.share(
          ShareParams(
            files: [XFile(filePath, mimeType: 'application/pdf')],
            subject: subject,
          ),
        );
      },
    );
