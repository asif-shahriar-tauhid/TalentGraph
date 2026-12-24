import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:talentgraph/core/network/dio_client.dart';
import 'package:talentgraph/core/storage/token_store.dart';
import 'package:talentgraph/features/subscription/data/payment_repository.dart';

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

void main() {
  late DioClient dioClient;
  late Directory tempDir;
  late DioPaymentRepository repository;

  setUp(() {
    dioClient = DioClient(
      tokenStore: _FakeTokenStore(),
      refreshHandler: _FakeAuthRefreshHandler(),
    );
    tempDir = Directory.systemTemp.createTempSync('tg_payment_repo_test_');
    repository = DioPaymentRepository(
      dioClient,
      directoryProvider: () async => tempDir,
    );
  });

  tearDown(() {
    if (tempDir.existsSync()) {
      tempDir.deleteSync(recursive: true);
    }
  });

  test('createBkashCheckout posts mobile payload and parses session', () async {
    final adapter = _StubHttpClientAdapter((options) async {
      expect(options.method, 'POST');
      expect(options.path, '/payments/bkash/create');
      expect(options.headers['Authorization'], 'Bearer test-access-token');
      expect(options.data, {
        'plan': 'CANDIDATE_PREMIUM',
        'platform': 'mobile',
      });
      return _jsonResponse({
        'success': true,
        'data': {
          'paymentID': 'PAY-123',
          'bkashURL': 'https://sandbox.bka.sh/pay/123',
          'transactionId': 'tx-abc-123',
        },
      }, statusCode: 201);
    });
    dioClient.authed.httpClientAdapter = adapter;

    final session = await repository.createBkashCheckout();

    expect(session.paymentId, 'PAY-123');
    expect(session.bkashUrl, 'https://sandbox.bka.sh/pay/123');
    expect(session.transactionId, 'tx-abc-123');
  });

  test('createBkashCheckout maps 409 Conflict to PaymentException', () async {
    dioClient.authed.httpClientAdapter = _StubHttpClientAdapter((_) async {
      return _jsonResponse({
        'success': false,
        'message': 'You already have an active Candidate Premium subscription.',
      }, statusCode: 409);
    });

    await expectLater(
      () => repository.createBkashCheckout(),
      throwsA(
        isA<PaymentException>()
            .having((e) => e.isConflict, 'isConflict', isTrue)
            .having((e) => e.statusCode, 'statusCode', 409),
      ),
    );
  });

  test('getMyTransactions parses transactions and subscription', () async {
    final adapter = _StubHttpClientAdapter((options) async {
      expect(options.method, 'GET');
      expect(options.path, '/payments/transactions');
      return _jsonResponse({
        'success': true,
        'data': {
          'transactions': [
            {
              'id': 'tx-1',
              'amount': 299,
              'currency': 'BDT',
              'gateway': 'BKASH',
              'gatewayTransactionId': 'TRX999',
              'status': 'SUCCESS',
              'description':
                  'Candidate Premium — Monthly | inv:TG-100 | wallet:016****7282',
              'createdAt': '2026-12-20T10:00:00.000Z',
              'invoiceNumber': 'TG-100',
              'payerAccount': '016****7282',
            },
          ],
          'subscription': {
            'id': 'sub-1',
            'tier': 'PREMIUM',
            'status': 'ACTIVE',
            'gateway': 'BKASH',
            'currentPeriodStart': '2026-12-20T10:00:00.000Z',
            'currentPeriodEnd': '2027-01-19T10:00:00.000Z',
            'cancelAtPeriodEnd': false,
          },
        },
      });
    });
    dioClient.authed.httpClientAdapter = adapter;

    final result = await repository.getMyTransactions();

    expect(result.transactions, hasLength(1));
    final tx = result.transactions.first;
    expect(tx.id, 'tx-1');
    expect(tx.amount, 299.0);
    expect(tx.isSuccess, isTrue);
    expect(tx.invoiceNumber, 'TG-100');
    expect(tx.gatewayTransactionId, 'TRX999');
    expect(tx.planLabel, 'Candidate Premium — Monthly');
    expect(tx.payerAccount, '016****7282');

    expect(result.subscription, isNotNull);
    expect(result.subscription!.tier, 'PREMIUM');
    expect(result.subscription!.status, 'ACTIVE');
  });

  test('downloadReceiptPdf saves PDF bytes and returns local file path', () async {
    final pdfBytes = utf8.encode('%PDF-1.4\n%TalentGraph Receipt\n%%EOF');
    final adapter = _StubHttpClientAdapter((options) async {
      expect(options.method, 'GET');
      expect(options.path, '/payments/transactions/tx-success-1/receipt.pdf');
      expect(options.headers['Authorization'], 'Bearer test-access-token');
      return ResponseBody.fromBytes(
        pdfBytes,
        200,
        headers: const {
          Headers.contentTypeHeader: ['application/pdf'],
        },
      );
    });
    dioClient.authed.httpClientAdapter = adapter;

    final savedPath = await repository.downloadReceiptPdf('tx-success-1');

    final file = File(savedPath);
    expect(file.existsSync(), isTrue);
    expect(file.readAsBytesSync(), pdfBytes);
    expect(savedPath, endsWith('TalentGraph-Receipt-tx-success-1.pdf'));
  });

  test(
    'downloadReceiptPdf maps 403/400/404 to PaymentException and cleans up file',
    () async {
      for (final status in [400, 403, 404]) {
        dioClient.authed.httpClientAdapter = _StubHttpClientAdapter((_) async {
          return _jsonResponse(
            {'success': false, 'message': 'Receipt unavailable'},
            statusCode: status,
          );
        });

        await expectLater(
          () => repository.downloadReceiptPdf('tx-denied-$status'),
          throwsA(
            isA<PaymentException>().having(
              (e) => e.statusCode,
              'statusCode',
              status,
            ),
          ),
        );

        final leftover = File(
          '${tempDir.path}/receipts/TalentGraph-Receipt-tx-denied-$status.pdf',
        );
        expect(leftover.existsSync(), isFalse);
      }
    },
  );
}
