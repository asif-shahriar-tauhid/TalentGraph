import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:talentgraph/features/auth/domain/auth_state.dart';
import 'package:talentgraph/features/auth/domain/user.dart';
import 'package:talentgraph/features/auth/presentation/auth_controller.dart';
import 'package:talentgraph/features/subscription/app_icon_service.dart';
import 'package:talentgraph/features/subscription/data/payment_repository.dart';
import 'package:talentgraph/features/subscription/subscription_controller.dart';

class _FakeAppIconService implements AppIconService {
  final List<bool> calls = [];

  @override
  Future<void> syncForTier({required bool isPremium}) async {
    calls.add(isPremium);
  }
}

class _TestAuthController extends AuthController {
  _TestAuthController(this._initialUser);

  TalentGraphUser _initialUser;
  TalentGraphUser? nextRefreshedUser;
  int refreshCalls = 0;

  @override
  AuthState build() => AuthSignedIn(_initialUser);

  @override
  Future<TalentGraphUser?> refreshCurrentUser() async {
    refreshCalls++;
    final updated = nextRefreshedUser ?? _initialUser;
    _initialUser = updated;
    state = AuthSignedIn(updated);
    return updated;
  }
}

class _FakePaymentRepository implements PaymentRepository {
  BkashCheckoutSession nextSession = const BkashCheckoutSession(
    paymentId: 'PAY-001',
    bkashUrl: 'https://sandbox.bka.sh/checkout/001',
    transactionId: 'tx-001',
  );
  PaymentTransactionsResult nextTransactions =
      const PaymentTransactionsResult(transactions: []);
  String nextPdfPath = '/tmp/TalentGraph-Receipt-tx-001.pdf';
  int createCalls = 0;
  int listCalls = 0;
  final List<String> downloadedTxIds = [];

  @override
  Future<BkashCheckoutSession> createBkashCheckout() async {
    createCalls++;
    return nextSession;
  }

  @override
  Future<PaymentTransactionsResult> getMyTransactions({
    int page = 1,
    int limit = 50,
  }) async {
    listCalls++;
    return nextTransactions;
  }

  @override
  Future<String> downloadReceiptPdf(String transactionId) async {
    downloadedTxIds.add(transactionId);
    return nextPdfPath;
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

PaymentTransactionModel _makeSuccessTx() => PaymentTransactionModel(
  id: 'tx-001',
  amount: 299,
  currency: 'BDT',
  gateway: 'BKASH',
  gatewayTransactionId: 'BKH777TRX',
  status: 'COMPLETED',
  description: 'Candidate Premium — Monthly',
  createdAt: DateTime(2026, 12, 24, 12, 30),
  invoiceNumber: 'TG-INV-001',
  payerAccount: '016****7282',
);

void main() {
  test(
    'startBkashCheckout succeeds after server confirms /auth/me and transaction',
    () async {
      final repo = _FakePaymentRepository()
        ..nextTransactions = PaymentTransactionsResult(
          transactions: [_makeSuccessTx()],
          subscription: SubscriptionInfoModel(
            id: 'sub-1',
            tier: 'PREMIUM',
            status: 'ACTIVE',
            gateway: 'BKASH',
            currentPeriodEnd: DateTime.now().add(const Duration(days: 30)),
          ),
        );
      final authCtrl = _TestAuthController(_makeUser())
        ..nextRefreshedUser = _makeUser(plan: SubscriptionPlan.premium);

      String? launchedUrl;
      String? launchedScheme;

      final container = ProviderContainer(
        overrides: [
          paymentRepositoryProvider.overrideWithValue(repo),
          authControllerProvider.overrideWith(() => authCtrl),
          bkashWebAuthLauncherProvider.overrideWithValue((url, scheme) async {
            launchedUrl = url;
            launchedScheme = scheme;
            return 'talentgraph://payment/callback?paymentId=tx-001&status=COMPLETED&plan=CANDIDATE_PREMIUM';
          }),
        ],
      );
      addTearDown(container.dispose);

      final outcome =
          await container
              .read(subscriptionControllerProvider.notifier)
              .startBkashCheckout();

      expect(repo.createCalls, 1);
      expect(launchedUrl, 'https://sandbox.bka.sh/checkout/001');
      expect(launchedScheme, 'talentgraph');
      expect(authCtrl.refreshCalls, 1);
      expect(outcome.status, BkashCheckoutStatus.success);
      expect(outcome.transaction?.gatewayTransactionId, 'BKH777TRX');
      expect(container.read(subscriptionControllerProvider).isPremium, isTrue);
      expect(
        (container.read(authControllerProvider) as AuthSignedIn).user.isPremium,
        isTrue,
      );
    },
  );

  test(
    'startBkashCheckout cancellation keeps isPremium false on browser cancel',
    () async {
      final repo = _FakePaymentRepository();
      final authCtrl = _TestAuthController(_makeUser());

      final container = ProviderContainer(
        overrides: [
          paymentRepositoryProvider.overrideWithValue(repo),
          authControllerProvider.overrideWith(() => authCtrl),
          bkashWebAuthLauncherProvider.overrideWithValue(
            (_, _) async => throw Exception('CANCELED by user'),
          ),
        ],
      );
      addTearDown(container.dispose);

      final outcome =
          await container
              .read(subscriptionControllerProvider.notifier)
              .startBkashCheckout();

      expect(outcome.status, BkashCheckoutStatus.cancelled);
      expect(container.read(subscriptionControllerProvider).isPremium, isFalse);
      expect(container.read(subscriptionControllerProvider).isCheckingOut, isFalse);
    },
  );

  test(
    'startBkashCheckout rejects unverified success when server still returns FREE',
    () async {
      final repo = _FakePaymentRepository();
      final authCtrl = _TestAuthController(_makeUser())
        ..nextRefreshedUser = _makeUser(plan: SubscriptionPlan.free);

      final container = ProviderContainer(
        overrides: [
          paymentRepositoryProvider.overrideWithValue(repo),
          authControllerProvider.overrideWith(() => authCtrl),
          bkashWebAuthLauncherProvider.overrideWithValue(
            (_, _) async =>
                'talentgraph://payment/callback?paymentId=tx-001&status=COMPLETED&plan=CANDIDATE_PREMIUM',
          ),
        ],
      );
      addTearDown(container.dispose);

      final outcome =
          await container
              .read(subscriptionControllerProvider.notifier)
              .startBkashCheckout();

      expect(outcome.status, BkashCheckoutStatus.failed);
      expect(container.read(subscriptionControllerProvider).isPremium, isFalse);
    },
  );

  test('openReceiptPdf and shareReceiptPdf invoke downloader and handlers', () async {
    final repo = _FakePaymentRepository();
    final openedPaths = <String>[];
    final shared = <(String, String?)>[];

    final container = ProviderContainer(
      overrides: [
        paymentRepositoryProvider.overrideWithValue(repo),
        authControllerProvider.overrideWith(() => _TestAuthController(_makeUser())),
        receiptFileOpenerProvider.overrideWithValue((path) async {
          openedPaths.add(path);
        }),
        receiptFileSharerProvider.overrideWithValue((path, {subject}) async {
          shared.add((path, subject));
        }),
      ],
    );
    addTearDown(container.dispose);

    await container
        .read(subscriptionControllerProvider.notifier)
        .openReceiptPdf('tx-001');
    await container
        .read(subscriptionControllerProvider.notifier)
        .shareReceiptPdf('tx-001', invoiceNumber: 'TG-INV-001');

    expect(repo.downloadedTxIds, ['tx-001', 'tx-001']);
    expect(openedPaths, ['/tmp/TalentGraph-Receipt-tx-001.pdf']);
    expect(shared, [
      ('/tmp/TalentGraph-Receipt-tx-001.pdf', 'TalentGraph Receipt TG-INV-001'),
    ]);
  });

  test('syncs dynamic app icon for premium activation and resetToFree', () async {
    final repo = _FakePaymentRepository();
    final iconService = _FakeAppIconService();
    final container = ProviderContainer(
      overrides: [
        paymentRepositoryProvider.overrideWithValue(repo),
        authControllerProvider.overrideWith(() => _TestAuthController(_makeUser())),
        appIconServiceProvider.overrideWithValue(iconService),
      ],
    );
    addTearDown(container.dispose);

    container
        .read(subscriptionControllerProvider.notifier)
        .syncFromUser(_makeUser(plan: SubscriptionPlan.premium));
    await container.read(subscriptionControllerProvider.notifier).resetToFree();

    expect(iconService.calls, [true, false]);
  });

  test(
    'loadTransactions flips isPremium true -> false on FREE/expired entitlements while receipts stay downloadable',
    () async {
      final repo = _FakePaymentRepository()
        ..nextTransactions = PaymentTransactionsResult(
          tier: 'FREE',
          transactions: [_makeSuccessTx()],
          subscription: SubscriptionInfoModel(
            id: 'sub-expired',
            tier: 'PREMIUM',
            status: 'CANCELED',
            gateway: 'BKASH',
            currentPeriodEnd: DateTime.now().subtract(const Duration(days: 1)),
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

      expect(container.read(subscriptionControllerProvider).isPremium, isTrue);

      await container
          .read(subscriptionControllerProvider.notifier)
          .loadTransactions();

      final st = container.read(subscriptionControllerProvider);
      expect(st.isPremium, isFalse);
      expect(st.transactions, hasLength(1));
      expect(st.transactions.first.isSuccess, isTrue);

      await container
          .read(subscriptionControllerProvider.notifier)
          .openReceiptPdf('tx-001');
      expect(repo.downloadedTxIds, ['tx-001']);
      expect(openedPaths, ['/tmp/TalentGraph-Receipt-tx-001.pdf']);
    },
  );

  test(
    'loadTransactions keeps migrated PREMIUM true when tier is PREMIUM and subscription is null',
    () async {
      final repo = _FakePaymentRepository()
        ..nextTransactions = const PaymentTransactionsResult(
          tier: 'PREMIUM',
          transactions: [],
          subscription: null,
        );
      final container = ProviderContainer(
        overrides: [
          paymentRepositoryProvider.overrideWithValue(repo),
          authControllerProvider.overrideWith(
            () => _TestAuthController(_makeUser(plan: SubscriptionPlan.premium)),
          ),
        ],
      );
      addTearDown(container.dispose);

      await container
          .read(subscriptionControllerProvider.notifier)
          .loadTransactions();

      expect(container.read(subscriptionControllerProvider).isPremium, isTrue);
    },
  );
}
