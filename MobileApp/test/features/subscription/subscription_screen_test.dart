import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:talentgraph/app/theme/app_theme.dart';
import 'package:talentgraph/features/auth/domain/auth_state.dart';
import 'package:talentgraph/features/auth/domain/user.dart';
import 'package:talentgraph/features/auth/presentation/auth_controller.dart';
import 'package:talentgraph/features/auth/presentation/auth_strings.dart';
import 'package:talentgraph/features/subscription/data/payment_repository.dart';
import 'package:talentgraph/features/subscription/presentation/bkash_checkout_sheet.dart';
import 'package:talentgraph/features/subscription/presentation/subscription_comparison_screen.dart';

class _TestAuthController extends AuthController {
  _TestAuthController(this._user);

  TalentGraphUser _user;
  TalentGraphUser? nextRefreshedUser;

  @override
  AuthState build() => AuthSignedIn(_user);

  @override
  Future<TalentGraphUser?> refreshCurrentUser() async {
    _user = nextRefreshedUser ?? _user;
    state = AuthSignedIn(_user);
    return _user;
  }
}

class _FakePaymentRepository implements PaymentRepository {
  _FakePaymentRepository({
    this.transactions = const [],
    this.subscription,
    this.tier,
  });

  final List<PaymentTransactionModel> transactions;
  final SubscriptionInfoModel? subscription;
  final String? tier;
  final List<String> downloadedTxIds = [];

  @override
  Future<BkashCheckoutSession> createBkashCheckout() async {
    return const BkashCheckoutSession(
      paymentId: 'PAY-1',
      bkashUrl: 'https://sandbox.bka.sh/pay/1',
      transactionId: 'tx-paid-1',
    );
  }

  @override
  Future<PaymentTransactionsResult> getMyTransactions({
    int page = 1,
    int limit = 50,
  }) async {
    return PaymentTransactionsResult(
      transactions: transactions,
      subscription: subscription,
      tier: tier,
    );
  }

  @override
  Future<String> downloadReceiptPdf(String transactionId) async {
    downloadedTxIds.add(transactionId);
    return '/tmp/TalentGraph-Receipt-$transactionId.pdf';
  }
}

TalentGraphUser _makeUser({
  SubscriptionPlan plan = SubscriptionPlan.free,
}) => TalentGraphUser(
  id: 'u-1',
  name: 'Candidate One',
  email: 'cand@example.com',
  role: 'CANDIDATE',
  status: 'ACTIVE',
  subscriptionPlan: plan,
);

PaymentTransactionModel _tx({
  required String id,
  required String status,
  required String invoice,
  required String trxId,
}) => PaymentTransactionModel(
  id: id,
  amount: 299,
  currency: 'BDT',
  gateway: 'BKASH',
  gatewayTransactionId: trxId,
  status: status,
  description: 'Candidate Premium — Monthly | inv:$invoice',
  createdAt: DateTime(2026, 12, 24, 14, 0),
  invoiceNumber: invoice,
  payerAccount: '016****7282',
);

void main() {
  testWidgets(
    'SubscriptionComparisonScreen hides Reset to Free and shows PDF button only on SUCCESS rows',
    (WidgetTester tester) async {
      final paidTx = _tx(
        id: 'tx-paid-1',
        status: 'COMPLETED',
        invoice: 'TG-INV-101',
        trxId: 'BKH101',
      );
      final failedTx = _tx(
        id: 'tx-fail-2',
        status: 'FAILED',
        invoice: 'TG-INV-102',
        trxId: 'PAY102',
      );
      final repo = _FakePaymentRepository(
        transactions: [paidTx, failedTx],
        subscription: SubscriptionInfoModel(
          id: 'sub-1',
          tier: 'PREMIUM',
          status: 'ACTIVE',
          gateway: 'BKASH',
          currentPeriodEnd: DateTime(2027, 1, 24),
        ),
      );
      final openedPaths = <String>[];

      final container = ProviderContainer(
        overrides: [
          paymentRepositoryProvider.overrideWithValue(repo),
          authControllerProvider.overrideWith(
            () => _TestAuthController(_makeUser(plan: SubscriptionPlan.premium)),
          ),
          receiptFileOpenerProvider.overrideWithValue((path) async {
            openedPaths.add(path);
          }),
        ],
      );
      addTearDown(container.dispose);

      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: container,
          child: MaterialApp(
            theme: darkTheme,
            home: const SubscriptionComparisonScreen(),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Reset to Free (Demo)'), findsNothing);
      expect(find.text('Premium Active'), findsOneWidget);
      expect(find.text('Payment History'), findsOneWidget);
      expect(find.textContaining('TG-INV-101'), findsOneWidget);
      expect(find.textContaining('TG-INV-102'), findsOneWidget);
      expect(find.text('PDF'), findsOneWidget);

      await tester.scrollUntilVisible(
        find.text('PDF'),
        200,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.tap(find.text('PDF'));
      await tester.pumpAndSettle();

      expect(repo.downloadedTxIds, ['tx-paid-1']);
      expect(openedPaths, ['/tmp/TalentGraph-Receipt-tx-paid-1.pdf']);
    },
  );

  testWidgets(
    'BkashCheckoutSheet has no PIN/wallet inputs and shows real receipt with Open/Share PDF',
    (WidgetTester tester) async {
      final paidTx = _tx(
        id: 'tx-paid-1',
        status: 'COMPLETED',
        invoice: 'TG-INV-999',
        trxId: 'BKH999REAL',
      );
      final repo = _FakePaymentRepository(
        transactions: [paidTx],
        subscription: SubscriptionInfoModel(
          id: 'sub-1',
          tier: 'PREMIUM',
          status: 'ACTIVE',
          gateway: 'BKASH',
          currentPeriodEnd: DateTime(2027, 1, 24),
        ),
      );
      final authCtrl = _TestAuthController(_makeUser())
        ..nextRefreshedUser = _makeUser(plan: SubscriptionPlan.premium);
      final openedPaths = <String>[];
      final sharedPaths = <String>[];

      final container = ProviderContainer(
        overrides: [
          paymentRepositoryProvider.overrideWithValue(repo),
          authControllerProvider.overrideWith(() => authCtrl),
          bkashWebAuthLauncherProvider.overrideWithValue(
            (_, _) async =>
                'talentgraph://payment/callback?paymentId=tx-paid-1&status=COMPLETED&plan=CANDIDATE_PREMIUM',
          ),
          receiptFileOpenerProvider.overrideWithValue((path) async {
            openedPaths.add(path);
          }),
          receiptFileSharerProvider.overrideWithValue((path, {subject}) async {
            sharedPaths.add(path);
          }),
        ],
      );
      addTearDown(container.dispose);

      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: container,
          child: MaterialApp(
            theme: darkTheme,
            home: const Scaffold(body: BkashCheckoutSheet()),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.byType(TextFormField), findsNothing);
      expect(find.text(AuthStrings.continueToBkash), findsOneWidget);

      await tester.tap(find.text(AuthStrings.continueToBkash));
      await tester.pumpAndSettle();

      expect(find.text(AuthStrings.paymentSuccess), findsOneWidget);
      expect(find.text('BKH999REAL'), findsOneWidget);
      expect(find.text('TG-INV-999'), findsOneWidget);

      await tester.ensureVisible(find.text(AuthStrings.openReceiptPdf));
      await tester.tap(find.text(AuthStrings.openReceiptPdf));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text(AuthStrings.shareReceiptPdf));
      await tester.tap(find.text(AuthStrings.shareReceiptPdf));
      await tester.pumpAndSettle();

      expect(repo.downloadedTxIds, ['tx-paid-1', 'tx-paid-1']);
      expect(openedPaths, ['/tmp/TalentGraph-Receipt-tx-paid-1.pdf']);
      expect(sharedPaths, ['/tmp/TalentGraph-Receipt-tx-paid-1.pdf']);
    },
  );

  testWidgets(
    'SubscriptionComparisonScreen shows Expired / Not Renewed and keeps past COMPLETED receipts downloadable',
    (WidgetTester tester) async {
      final paidTx = _tx(
        id: 'tx-old-paid',
        status: 'COMPLETED',
        invoice: 'TG-INV-OLD',
        trxId: 'BKHOLD',
      );
      final repo = _FakePaymentRepository(
        tier: 'FREE',
        transactions: [paidTx],
        subscription: SubscriptionInfoModel(
          id: 'sub-exp',
          tier: 'PREMIUM',
          status: 'CANCELED',
          gateway: 'BKASH',
          currentPeriodEnd: DateTime(2026, 12, 20),
        ),
      );
      final openedPaths = <String>[];

      final container = ProviderContainer(
        overrides: [
          paymentRepositoryProvider.overrideWithValue(repo),
          authControllerProvider.overrideWith(
            () => _TestAuthController(_makeUser(plan: SubscriptionPlan.premium)),
          ),
          receiptFileOpenerProvider.overrideWithValue((path) async {
            openedPaths.add(path);
          }),
        ],
      );
      addTearDown(container.dispose);

      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: container,
          child: MaterialApp(
            theme: darkTheme,
            home: const SubscriptionComparisonScreen(),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Premium Expired (Not Renewed)'), findsOneWidget);
      expect(find.textContaining('20 Dec 2026'), findsOneWidget);
      expect(find.text('Premium Active'), findsNothing);
      expect(find.text(AuthStrings.payWithBkash), findsOneWidget);
      expect(find.textContaining('TG-INV-OLD'), findsOneWidget);

      await tester.scrollUntilVisible(
        find.text('PDF'),
        200,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.tap(find.text('PDF'));
      await tester.pumpAndSettle();

      expect(repo.downloadedTxIds, ['tx-old-paid']);
      expect(openedPaths, ['/tmp/TalentGraph-Receipt-tx-old-paid.pdf']);
    },
  );
}
