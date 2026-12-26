import 'dart:convert';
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
    this.alreadyCompleted = false,
  });

  factory BkashCheckoutSession.fromMap(Map<String, dynamic> map) {
    final transactionId =
        (map['paymentId'] ?? map['transactionId'] ?? map['id'] ?? '')
            .toString()
            .trim();
    final paymentId =
        (map['gatewayPaymentId'] ?? map['paymentID'] ?? transactionId)
            .toString()
            .trim();
    final bkashUrl =
        (map['checkoutUrl'] ?? map['bkashURL'] ?? '').toString().trim();
    final alreadyCompleted =
        (map['status'] ?? '').toString().trim().toUpperCase() == 'COMPLETED';

    if (transactionId.isEmpty || (!alreadyCompleted && bkashUrl.isEmpty)) {
      throw const PaymentException(
        'Server returned an incomplete bKash checkout session.',
      );
    }
    return BkashCheckoutSession(
      paymentId: paymentId,
      bkashUrl: bkashUrl,
      transactionId: transactionId,
      alreadyCompleted: alreadyCompleted,
    );
  }

  final String paymentId;
  final String bkashUrl;
  final String transactionId;
  final bool alreadyCompleted;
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
    this.invoiceUrl,
  });

  factory PaymentTransactionModel.fromMap(Map<String, dynamic> map) {
    final rawAmount = map['amount'];
    final amount =
        rawAmount is num
            ? rawAmount.toDouble()
            : double.tryParse(rawAmount?.toString() ?? '') ?? 0.0;
    final rawCreatedAt =
        (map['completedAt'] ?? map['createdAt'])?.toString();
    final createdAt =
        rawCreatedAt != null
            ? (DateTime.tryParse(rawCreatedAt) ?? DateTime.now())
            : DateTime.now();
    final rawPayer = map['payerAccount']?.toString().trim();
    final rawInvoiceUrl = map['invoiceUrl']?.toString().trim();
    final rawDescription = map['description']?.toString().trim() ?? '';
    final description =
        rawDescription.isNotEmpty
            ? rawDescription
            : _planNameFromCode(map['planCode']?.toString());

    return PaymentTransactionModel(
      id: (map['paymentId'] ?? map['id'] ?? '').toString(),
      amount: amount,
      currency: (map['currency'] ?? 'BDT').toString(),
      gateway: (map['gateway'] ?? 'BKASH').toString().toUpperCase(),
      gatewayTransactionId:
          (map['gatewayTransactionId'] ?? map['gatewayPaymentId'] ?? '')
              .toString(),
      status: (map['status'] ?? 'PENDING').toString().toUpperCase(),
      description: description,
      createdAt: createdAt,
      invoiceNumber:
          (map['merchantInvoiceNumber'] ?? map['invoiceNumber'] ?? '')
              .toString(),
      payerAccount: (rawPayer != null && rawPayer.isNotEmpty) ? rawPayer : null,
      invoiceUrl:
          (rawInvoiceUrl != null && rawInvoiceUrl.isNotEmpty)
              ? rawInvoiceUrl
              : null,
    );
  }

  static String _planNameFromCode(String? code) => switch (code?.toUpperCase()) {
    'CANDIDATE_PREMIUM' => 'Candidate Premium — Monthly',
    'RECRUITER_STARTER' => 'Recruiter Starter — Monthly',
    'RECRUITER_GROWTH' => 'Recruiter Growth — Monthly',
    'RECRUITER_PAY_PER_JOB' => 'Pay Per Job Campaign',
    _ => (code != null && code.isNotEmpty) ? code : 'Candidate Premium — Monthly',
  };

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
  final String? invoiceUrl;

  bool get isSuccess => status == 'COMPLETED' || status == 'SUCCESS';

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
    this.tier,
  });

  final List<PaymentTransactionModel> transactions;
  final SubscriptionInfoModel? subscription;
  final String? tier;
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
        '/payments/initiate',
        data: const {
          'planCode': 'CANDIDATE_PREMIUM',
          'clientType': 'MOBILE',
        },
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
        '/payments/my-payments',
        queryParameters: {'page': page, 'limit': limit},
      );

      final transactions = _unwrapTransactionList(response.data);

      SubscriptionInfoModel? subscription;
      String? tier;
      try {
        final entResponse = await _dioClient.authed.get<dynamic>(
          '/payments/entitlements',
        );
        final entMap = _unwrapDataMap(entResponse.data);
        final rawTier = entMap?['tier']?.toString().trim().toUpperCase();
        if (rawTier != null && rawTier.isNotEmpty) {
          tier = rawTier;
        }
        final rawSub =
            entMap?['activeSubscription'] ?? entMap?['lastSubscription'];
        if (rawSub is Map) {
          subscription = SubscriptionInfoModel.fromMap(
            Map<String, dynamic>.from(rawSub),
          );
        }
      } on DioException catch (e) {
        if (e.error is StaleSessionException) rethrow;
        // Best-effort: keep payment history even if entitlements lookup fails.
      }

      return PaymentTransactionsResult(
        transactions: transactions,
        subscription: subscription,
        tier: tier,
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

  static bool _isPdfBytes(List<int> bytes) {
    return bytes.length >= 5 &&
        bytes[0] == 0x25 &&
        bytes[1] == 0x50 &&
        bytes[2] == 0x44 &&
        bytes[3] == 0x46 &&
        bytes[4] == 0x2D;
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

    final List<int> primaryBytes;
    try {
      final response = await _dioClient.authed.get<List<int>>(
        '/payments/${Uri.encodeComponent(trimmedId)}/invoice',
        queryParameters: const {'download': '1'},
        options: Options(
          responseType: ResponseType.bytes,
          headers: const {'Accept': 'application/pdf'},
          receiveTimeout: const Duration(seconds: 30),
        ),
      );
      primaryBytes = response.data ?? const <int>[];
    } on PaymentException {
      rethrow;
    } on DioException catch (e) {
      throw _toPaymentException(
        e,
        fallbackMessage: 'Could not retrieve receipt PDF. Please try again.',
      );
    }

    List<int> pdfBytes;
    if (_isPdfBytes(primaryBytes)) {
      pdfBytes = primaryBytes;
    } else {
      // Legacy backend fallback: ?download=1 ignored, returned JSON with invoiceUrl.
      String invoiceUrl;
      try {
        final decoded = jsonDecode(utf8.decode(primaryBytes));
        final map = _unwrapDataMap(decoded);
        invoiceUrl = (map?['invoiceUrl'] ?? '').toString().trim();
      } catch (_) {
        invoiceUrl = '';
      }
      if (invoiceUrl.isEmpty) {
        throw const PaymentException(
          'Could not download receipt PDF. Please try again.',
        );
      }

      try {
        // Use plain client so backend Bearer tokens are never sent to external storage URLs.
        final externalRes = await _dioClient.plain.get<List<int>>(
          invoiceUrl,
          options: Options(
            responseType: ResponseType.bytes,
            headers: const {'Accept': 'application/pdf'},
            receiveTimeout: const Duration(seconds: 30),
          ),
        );
        pdfBytes = externalRes.data ?? const <int>[];
      } on DioException catch (e) {
        throw _toPaymentException(
          e,
          fallbackMessage: 'Could not download receipt PDF. Please try again.',
          isExternalDownload: true,
        );
      }

      if (!_isPdfBytes(pdfBytes)) {
        throw const PaymentException(
          'Could not download receipt PDF. Please try again.',
        );
      }
    }

    try {
      await file.writeAsBytes(pdfBytes, flush: true);
      return filePath;
    } catch (_) {
      await _deleteIfExists(file);
      throw const PaymentException(
        'Could not save receipt PDF on this device. Please try again.',
      );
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

  List<PaymentTransactionModel> _unwrapTransactionList(dynamic raw) {
    final List<dynamic>? items;
    if (raw is List) {
      items = raw;
    } else if (raw is Map && raw['data'] is List) {
      items = raw['data'] as List<dynamic>;
    } else if (raw is Map && raw['transactions'] is List) {
      items = raw['transactions'] as List<dynamic>;
    } else if (raw is Map &&
        raw['data'] is Map &&
        (raw['data'] as Map)['transactions'] is List) {
      items = (raw['data'] as Map)['transactions'] as List<dynamic>;
    } else {
      items = null;
    }

    if (items == null) return const [];
    return [
      for (final item in items)
        if (item is Map)
          PaymentTransactionModel.fromMap(Map<String, dynamic>.from(item)),
    ];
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
    bool isExternalDownload = false,
  }) {
    if (e.error is StaleSessionException) {
      throw e;
    }

    final statusCode = e.response?.statusCode;
    if (isExternalDownload && (statusCode == 401 || statusCode == 403)) {
      throw PaymentException(fallbackMessage, statusCode: statusCode);
    }

    String? serverMessage;
    dynamic rawBody = e.response?.data;
    if (rawBody is List<int>) {
      try {
        rawBody = jsonDecode(utf8.decode(rawBody));
      } catch (_) {
        rawBody = null;
      }
    }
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
        'Server error. Please try again shortly.',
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
      fallbackMessage,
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

/// Maps OpenFilex results to safe user-facing messages without leaking local paths.
String sanitizeOpenFileError(ResultType type, [String? rawMessage]) =>
    switch (type) {
      ResultType.noAppToOpen =>
        'No PDF viewer app is installed to open this receipt.',
      ResultType.permissionDenied =>
        'Permission denied while opening the receipt PDF.',
      ResultType.fileNotFound =>
        'Receipt PDF file could not be found. Please download it again.',
      ResultType.error => 'Could not open receipt PDF on this device.',
      ResultType.done => '',
    };

final receiptFileOpenerProvider = Provider<Future<void> Function(String path)>(
  (ref) => (String filePath) async {
    final result = await OpenFilex.open(filePath, type: 'application/pdf');
    if (result.type != ResultType.done) {
      throw PaymentException(
        sanitizeOpenFileError(result.type, result.message),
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
