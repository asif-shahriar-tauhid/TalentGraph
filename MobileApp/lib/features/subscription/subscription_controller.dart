import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:talentgraph/features/auth/domain/auth_state.dart';
import 'package:talentgraph/features/auth/domain/user.dart';
import 'package:talentgraph/features/auth/presentation/auth_controller.dart';
import 'package:talentgraph/features/auth/presentation/session_controller.dart';
import 'package:talentgraph/features/subscription/app_icon_service.dart';
import 'package:talentgraph/features/subscription/data/payment_repository.dart';

enum BkashCheckoutStatus { success, cancelled, failed }

class BkashCheckoutOutcome {
  const BkashCheckoutOutcome({
    required this.status,
    this.transactionId,
    this.transaction,
    this.message,
  });

  final BkashCheckoutStatus status;
  final String? transactionId;
  final PaymentTransactionModel? transaction;
  final String? message;
}

class SubscriptionState {
  const SubscriptionState({
    required this.isPremium,
    this.subscription,
    this.transactions = const [],
    this.isLoadingTransactions = false,
    this.isCheckingOut = false,
    this.downloadingReceiptTxId,
    this.transactionsError,
  });

  static const Object _unset = Object();

  final bool isPremium;
  final SubscriptionInfoModel? subscription;
  final List<PaymentTransactionModel> transactions;
  final bool isLoadingTransactions;
  final bool isCheckingOut;
  final String? downloadingReceiptTxId;
  final String? transactionsError;

  SubscriptionState copyWith({
    bool? isPremium,
    Object? subscription = _unset,
    List<PaymentTransactionModel>? transactions,
    bool? isLoadingTransactions,
    bool? isCheckingOut,
    Object? downloadingReceiptTxId = _unset,
    Object? transactionsError = _unset,
  }) {
    return SubscriptionState(
      isPremium: isPremium ?? this.isPremium,
      subscription:
          identical(subscription, _unset)
              ? this.subscription
              : subscription as SubscriptionInfoModel?,
      transactions: transactions ?? this.transactions,
      isLoadingTransactions:
          isLoadingTransactions ?? this.isLoadingTransactions,
      isCheckingOut: isCheckingOut ?? this.isCheckingOut,
      downloadingReceiptTxId:
          identical(downloadingReceiptTxId, _unset)
              ? this.downloadingReceiptTxId
              : downloadingReceiptTxId as String?,
      transactionsError:
          identical(transactionsError, _unset)
              ? this.transactionsError
              : transactionsError as String?,
    );
  }
}

class SubscriptionController extends Notifier<SubscriptionState> {
  static const String _callbackScheme = 'talentgraph';

  @override
  SubscriptionState build() {
    final authState = ref.watch(authControllerProvider);
    final initialPremium =
        authState is AuthSignedIn ? authState.user.isPremium : false;
    return SubscriptionState(isPremium: initialPremium);
  }

  void _syncAppIcon(bool isPremium) {
    unawaited(
      ref.read(appIconServiceProvider).syncForTier(isPremium: isPremium),
    );
  }

  /// Sync subscription state from backend user profile.
  void syncFromUser(TalentGraphUser user) {
    state = state.copyWith(isPremium: user.isPremium);
    _syncAppIcon(user.isPremium);
  }

  /// Reset local subscription state (used on sign-out cleanup).
  Future<void> resetToFree() async {
    state = const SubscriptionState(isPremium: false);
    _syncAppIcon(false);
  }

  /// Fetch real transactions and subscription details from the backend.
  Future<void> loadTransactions() async {
    final epoch = ref.read(sessionControllerProvider);
    state = state.copyWith(isLoadingTransactions: true, transactionsError: null);

    try {
      final result =
          await ref.read(paymentRepositoryProvider).getMyTransactions();
      if (!ref.mounted || ref.read(sessionControllerProvider) != epoch) return;

      final activeFromSub = result.subscription?.isActivePremium ?? false;
      final nextIsPremium = switch (result.tier) {
        'PREMIUM' => true,
        'FREE' => false,
        _ => result.subscription != null ? activeFromSub : state.isPremium,
      };
      state = state.copyWith(
        transactions: result.transactions,
        subscription: result.subscription,
        isPremium: nextIsPremium,
        isLoadingTransactions: false,
        transactionsError: null,
      );
      _syncAppIcon(nextIsPremium);
    } on PaymentException catch (e) {
      if (!ref.mounted || ref.read(sessionControllerProvider) != epoch) return;
      state = state.copyWith(
        isLoadingTransactions: false,
        transactionsError: e.message,
      );
    } catch (_) {
      if (!ref.mounted || ref.read(sessionControllerProvider) != epoch) return;
      state = state.copyWith(
        isLoadingTransactions: false,
        transactionsError: 'Could not load payment history. Please try again.',
      );
    }
  }

  /// Refresh both `/auth/me` and transaction history from the backend.
  Future<void> refreshAll() async {
    final epoch = ref.read(sessionControllerProvider);
    final refreshedUser =
        await ref.read(authControllerProvider.notifier).refreshCurrentUser();
    if (!ref.mounted || ref.read(sessionControllerProvider) != epoch) return;
    if (refreshedUser != null) {
      state = state.copyWith(isPremium: refreshedUser.isPremium);
      _syncAppIcon(refreshedUser.isPremium);
    }
    await loadTransactions();
  }

  bool _isUserCancellation(Object e) {
    final text = e.toString().toLowerCase();
    return text.contains('canceled') ||
        text.contains('cancelled') ||
        text.contains('user cancelled');
  }

  /// Launches the real backend-backed bKash checkout flow via FlutterWebAuth2.
  /// Always confirms final payment status against `/auth/me` and
  /// `/payments/transactions` rather than trusting callback query params alone.
  Future<BkashCheckoutOutcome> startBkashCheckout() async {
    if (state.isCheckingOut) {
      return const BkashCheckoutOutcome(
        status: BkashCheckoutStatus.failed,
        message: 'A checkout session is already in progress.',
      );
    }

    final epoch = ref.read(sessionControllerProvider);
    final repo = ref.read(paymentRepositoryProvider);
    final launchAuth = ref.read(bkashWebAuthLauncherProvider);

    state = state.copyWith(isCheckingOut: true);
    try {
      final session = await repo.createBkashCheckout();
      if (!ref.mounted || ref.read(sessionControllerProvider) != epoch) {
        return const BkashCheckoutOutcome(status: BkashCheckoutStatus.cancelled);
      }

      String rawStatus;
      String callbackTxId;
      if (session.alreadyCompleted) {
        rawStatus = 'completed';
        callbackTxId = session.transactionId;
      } else {
        String callbackUrl;
        try {
          callbackUrl = await launchAuth(session.bkashUrl, _callbackScheme);
        } catch (e) {
          if (!ref.mounted || ref.read(sessionControllerProvider) != epoch) {
            return const BkashCheckoutOutcome(
              status: BkashCheckoutStatus.cancelled,
            );
          }
          if (_isUserCancellation(e)) {
            await loadTransactions();
            return BkashCheckoutOutcome(
              status: BkashCheckoutStatus.cancelled,
              transactionId: session.transactionId,
              message: 'bKash checkout was cancelled. No charge was made.',
            );
          }
          await loadTransactions();
          return BkashCheckoutOutcome(
            status: BkashCheckoutStatus.failed,
            transactionId: session.transactionId,
            message: 'Could not complete bKash checkout. Please try again.',
          );
        }

        if (!ref.mounted || ref.read(sessionControllerProvider) != epoch) {
          return const BkashCheckoutOutcome(
            status: BkashCheckoutStatus.cancelled,
          );
        }

        final uri = Uri.tryParse(callbackUrl);
        rawStatus = (uri?.queryParameters['status'] ?? '').toLowerCase();
        callbackTxId =
            uri?.queryParameters['paymentId'] ??
            uri?.queryParameters['tx'] ??
            session.transactionId;
      }

      final refreshedUser =
          await ref.read(authControllerProvider.notifier).refreshCurrentUser();
      PaymentTransactionsResult? txResult;
      try {
        txResult = await repo.getMyTransactions();
      } catch (_) {
        txResult = null;
      }

      if (!ref.mounted || ref.read(sessionControllerProvider) != epoch) {
        return const BkashCheckoutOutcome(status: BkashCheckoutStatus.cancelled);
      }

      final transactions = txResult?.transactions ?? state.transactions;
      final subscription = txResult?.subscription ?? state.subscription;
      final serverIsPremium =
          refreshedUser?.isPremium ??
          (subscription?.isActivePremium ?? state.isPremium);

      state = state.copyWith(
        isPremium: serverIsPremium,
        subscription: subscription,
        transactions: transactions,
        transactionsError: null,
      );
      _syncAppIcon(serverIsPremium);

      PaymentTransactionModel? matchedTx;
      for (final tx in transactions) {
        if (tx.id == callbackTxId) {
          matchedTx = tx;
          break;
        }
      }
      if (matchedTx == null) {
        for (final tx in transactions) {
          if (tx.isSuccess) {
            matchedTx = tx;
            break;
          }
        }
      }

      final serverConfirmedSuccess =
          serverIsPremium || (matchedTx?.isSuccess ?? false);
      final isSuccessCallback =
          rawStatus == 'completed' || rawStatus == 'success';

      if (isSuccessCallback && serverConfirmedSuccess) {
        return BkashCheckoutOutcome(
          status: BkashCheckoutStatus.success,
          transactionId: matchedTx?.id ?? callbackTxId,
          transaction: matchedTx,
        );
      }

      if (rawStatus == 'cancelled' ||
          rawStatus == 'canceled' ||
          rawStatus == 'cancel') {
        return BkashCheckoutOutcome(
          status: BkashCheckoutStatus.cancelled,
          transactionId: callbackTxId,
          message: 'bKash checkout was cancelled. No charge was made.',
        );
      }

      return BkashCheckoutOutcome(
        status: BkashCheckoutStatus.failed,
        transactionId: callbackTxId,
        message:
            isSuccessCallback
                ? 'We could not verify this payment with the server yet. Please check your payment history.'
                : 'bKash payment failed. No charge was completed.',
      );
    } on PaymentException catch (e) {
      if (!ref.mounted || ref.read(sessionControllerProvider) != epoch) {
        return const BkashCheckoutOutcome(status: BkashCheckoutStatus.cancelled);
      }
      return BkashCheckoutOutcome(
        status: BkashCheckoutStatus.failed,
        message: e.message,
      );
    } catch (_) {
      if (!ref.mounted || ref.read(sessionControllerProvider) != epoch) {
        return const BkashCheckoutOutcome(status: BkashCheckoutStatus.cancelled);
      }
      return const BkashCheckoutOutcome(
        status: BkashCheckoutStatus.failed,
        message: 'Could not start bKash checkout. Please try again.',
      );
    } finally {
      if (ref.mounted && ref.read(sessionControllerProvider) == epoch) {
        state = state.copyWith(isCheckingOut: false);
      }
    }
  }

  /// Downloads the receipt PDF for [transactionId] and returns its local path.
  Future<String> downloadReceiptPdf(String transactionId) async {
    final epoch = ref.read(sessionControllerProvider);
    state = state.copyWith(downloadingReceiptTxId: transactionId);
    try {
      final path = await ref
          .read(paymentRepositoryProvider)
          .downloadReceiptPdf(transactionId);
      return path;
    } finally {
      if (ref.mounted &&
          ref.read(sessionControllerProvider) == epoch &&
          state.downloadingReceiptTxId == transactionId) {
        state = state.copyWith(downloadingReceiptTxId: null);
      }
    }
  }

  /// Downloads and opens the receipt PDF in the device's system viewer.
  Future<String> openReceiptPdf(String transactionId) async {
    final path = await downloadReceiptPdf(transactionId);
    await ref.read(receiptFileOpenerProvider)(path);
    return path;
  }

  /// Downloads and shares the receipt PDF via the platform share sheet.
  Future<String> shareReceiptPdf(
    String transactionId, {
    String? invoiceNumber,
  }) async {
    final path = await downloadReceiptPdf(transactionId);
    final subject =
        invoiceNumber != null && invoiceNumber.isNotEmpty
            ? 'TalentGraph Receipt $invoiceNumber'
            : 'TalentGraph Payment Receipt';
    await ref.read(receiptFileSharerProvider)(path, subject: subject);
    return path;
  }
}

final subscriptionControllerProvider =
    NotifierProvider<SubscriptionController, SubscriptionState>(
      SubscriptionController.new,
    );
