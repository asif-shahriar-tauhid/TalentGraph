import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:talentgraph/app/theme/tg_colors.dart';
import 'package:talentgraph/features/auth/presentation/auth_strings.dart';
import 'package:talentgraph/features/subscription/data/payment_repository.dart';
import 'package:talentgraph/features/subscription/subscription_controller.dart';

class BkashCheckoutSheet extends ConsumerStatefulWidget {
  const BkashCheckoutSheet({super.key, this.onSuccess});

  final VoidCallback? onSuccess;

  @override
  ConsumerState<BkashCheckoutSheet> createState() => _BkashCheckoutSheetState();
}

class _BkashCheckoutSheetState extends ConsumerState<BkashCheckoutSheet> {
  PaymentTransactionModel? _receiptTransaction;
  String? _receiptTxId;
  String? _statusMessage;
  bool _isCancelled = false;
  bool _isProcessingReceiptAction = false;
  String? _receiptError;

  Future<void> _handleContinueToBkash() async {
    setState(() {
      _statusMessage = null;
      _isCancelled = false;
      _receiptError = null;
    });

    final outcome =
        await ref
            .read(subscriptionControllerProvider.notifier)
            .startBkashCheckout();

    if (!mounted) return;

    switch (outcome.status) {
      case BkashCheckoutStatus.success:
        setState(() {
          _receiptTransaction = outcome.transaction;
          _receiptTxId = outcome.transactionId;
          _statusMessage = null;
          _isCancelled = false;
        });
        widget.onSuccess?.call();
      case BkashCheckoutStatus.cancelled:
        setState(() {
          _isCancelled = true;
          _statusMessage =
              outcome.message ??
              'bKash checkout was cancelled. No charge was made.';
        });
      case BkashCheckoutStatus.failed:
        setState(() {
          _isCancelled = false;
          _statusMessage =
              outcome.message ??
              'bKash payment failed. No charge was completed.';
        });
    }
  }

  Future<void> _handleOpenReceipt() async {
    final txId = _receiptTransaction?.id ?? _receiptTxId;
    if (txId == null || txId.isEmpty) return;

    setState(() {
      _isProcessingReceiptAction = true;
      _receiptError = null;
    });
    try {
      await ref
          .read(subscriptionControllerProvider.notifier)
          .openReceiptPdf(txId);
    } on PaymentException catch (e) {
      if (!mounted) return;
      setState(() => _receiptError = e.message);
    } catch (_) {
      if (!mounted) return;
      setState(
        () => _receiptError = 'Could not open receipt PDF. Please try again.',
      );
    } finally {
      if (mounted) {
        setState(() => _isProcessingReceiptAction = false);
      }
    }
  }

  Future<void> _handleShareReceipt() async {
    final txId = _receiptTransaction?.id ?? _receiptTxId;
    if (txId == null || txId.isEmpty) return;

    setState(() {
      _isProcessingReceiptAction = true;
      _receiptError = null;
    });
    try {
      await ref
          .read(subscriptionControllerProvider.notifier)
          .shareReceiptPdf(
            txId,
            invoiceNumber: _receiptTransaction?.invoiceNumber,
          );
    } on PaymentException catch (e) {
      if (!mounted) return;
      setState(() => _receiptError = e.message);
    } catch (_) {
      if (!mounted) return;
      setState(
        () => _receiptError = 'Could not share receipt PDF. Please try again.',
      );
    } finally {
      if (mounted) {
        setState(() => _isProcessingReceiptAction = false);
      }
    }
  }

  Future<void> _copyTransactionId(String value) async {
    if (value.isEmpty) return;
    await Clipboard.setData(ClipboardData(text: value));
    if (!mounted) return;
    final tokens = Theme.of(context).extension<TgColors>()!;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text('Copied: $value'),
        backgroundColor: tokens.success,
        behavior: SnackBarBehavior.floating,
      ),
    );
  }

  void _closeSheet() {
    Navigator.of(context).pop();
  }

  @override
  Widget build(BuildContext context) {
    final tokens = Theme.of(context).extension<TgColors>()!;
    final isCheckingOut = ref.watch(
      subscriptionControllerProvider.select((s) => s.isCheckingOut),
    );
    final bottomInset = MediaQuery.of(context).viewInsets.bottom;

    return SingleChildScrollView(
      padding: EdgeInsets.fromLTRB(20, 20, 20, 24 + bottomInset),
      child:
          _receiptTxId != null
              ? _buildReceipt(context, tokens)
              : _buildConfirmation(context, tokens, isCheckingOut),
    );
  }

  Widget _buildConfirmation(
    BuildContext context,
    TgColors tokens,
    bool isCheckingOut,
  ) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Center(
          child: Container(
            width: 36,
            height: 4,
            decoration: BoxDecoration(
              color: tokens.border,
              borderRadius: BorderRadius.circular(2),
            ),
          ),
        ),
        const SizedBox(height: 24),
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            gradient: const LinearGradient(
              colors: [Color(0xFFE2136E), Color(0xFFC0115E)],
            ),
            borderRadius: BorderRadius.circular(12),
          ),
          child: Row(
            children: [
              Container(
                width: 40,
                height: 40,
                decoration: const BoxDecoration(
                  color: Colors.white,
                  shape: BoxShape.circle,
                ),
                child: const Center(
                  child: Text(
                    'bK',
                    style: TextStyle(
                      fontSize: 14,
                      fontWeight: FontWeight.w800,
                      color: Color(0xFFE2136E),
                      letterSpacing: -0.5,
                    ),
                  ),
                ),
              ),
              const SizedBox(width: 12),
              const Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      AuthStrings.bkashMerchant,
                      style: TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w700,
                        color: Colors.white,
                      ),
                    ),
                    Text(
                      AuthStrings.bkashAmount,
                      style: TextStyle(
                        fontSize: 13,
                        color: Colors.white,
                        fontWeight: FontWeight.w500,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 20),
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: tokens.surfaceContainer,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: tokens.border),
          ),
          child: Column(
            children: [
              _buildReceiptRow(
                'Plan',
                AuthStrings.candidatePremiumPlan,
                tokens,
              ),
              _buildReceiptRow('Duration', '30 days', tokens),
              _buildReceiptRow('Amount', '৳299.00 BDT', tokens),
              _buildReceiptRow(
                'Payment Method',
                'bKash Hosted Checkout',
                tokens,
                bottomPadding: 0,
              ),
            ],
          ),
        ),
        const SizedBox(height: 16),
        Container(
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            color: tokens.surface,
            borderRadius: BorderRadius.circular(10),
            border: Border.all(color: tokens.border),
          ),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Icon(Icons.lock_outline, size: 18, color: tokens.success),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  AuthStrings.bkashCheckoutNotice,
                  style: TextStyle(
                    fontSize: 12,
                    color: tokens.textSecondary,
                    height: 1.45,
                  ),
                ),
              ),
            ],
          ),
        ),
        if (_statusMessage != null) ...[
          const SizedBox(height: 14),
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: (_isCancelled ? tokens.warning : tokens.destructive)
                  .withValues(alpha: 0.12),
              borderRadius: BorderRadius.circular(10),
              border: Border.all(
                color: (_isCancelled ? tokens.warning : tokens.destructive)
                    .withValues(alpha: 0.45),
              ),
            ),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Icon(
                  _isCancelled ? Icons.info_outline : Icons.error_outline,
                  size: 18,
                  color: _isCancelled ? tokens.warning : tokens.destructive,
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    _statusMessage!,
                    style: TextStyle(
                      fontSize: 12.5,
                      color: tokens.text,
                      height: 1.4,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ],
        const SizedBox(height: 22),
        SizedBox(
          width: double.infinity,
          height: 52,
          child: ElevatedButton(
            onPressed: isCheckingOut ? null : _handleContinueToBkash,
            style: ElevatedButton.styleFrom(
              backgroundColor: const Color(0xFFE2136E),
              foregroundColor: Colors.white,
              disabledBackgroundColor: const Color(
                0xFFE2136E,
              ).withValues(alpha: 0.5),
              elevation: 0,
              shadowColor: Colors.transparent,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(12),
              ),
            ),
            child:
                isCheckingOut
                    ? const Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        SizedBox(
                          width: 20,
                          height: 20,
                          child: CircularProgressIndicator(
                            strokeWidth: 2,
                            valueColor: AlwaysStoppedAnimation(Colors.white),
                          ),
                        ),
                        SizedBox(width: 12),
                        Text(
                          AuthStrings.paymentProcessing,
                          style: TextStyle(
                            fontSize: 15,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ],
                    )
                    : const Text(
                      AuthStrings.continueToBkash,
                      style: TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
          ),
        ),
        const SizedBox(height: 12),
        TextButton(
          onPressed: isCheckingOut ? null : _closeSheet,
          style: TextButton.styleFrom(
            foregroundColor: tokens.textSecondary,
            padding: const EdgeInsets.symmetric(vertical: 12),
          ),
          child: Text(
            'Cancel',
            style: TextStyle(
              fontSize: 14,
              fontWeight: FontWeight.w600,
              color: tokens.textSecondary,
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildReceipt(BuildContext context, TgColors tokens) {
    final tx = _receiptTransaction;
    final trxDisplay =
        tx != null && tx.gatewayTransactionId.isNotEmpty
            ? tx.gatewayTransactionId
            : (_receiptTxId ?? '—');
    final amountDisplay =
        tx != null
            ? '৳${tx.amount.toStringAsFixed(2)} ${tx.currency}'
            : AuthStrings.bkashAmount;
    final dateDisplay = _formatDateTime(tx?.createdAt ?? DateTime.now());

    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Center(
          child: Container(
            width: 36,
            height: 4,
            decoration: BoxDecoration(
              color: tokens.border,
              borderRadius: BorderRadius.circular(2),
            ),
          ),
        ),
        const SizedBox(height: 24),
        Container(
          width: 72,
          height: 72,
          margin: const EdgeInsets.only(bottom: 16),
          decoration: BoxDecoration(
            gradient: const LinearGradient(
              colors: [Color(0xFF22C55E), Color(0xFF16A34A)],
            ),
            shape: BoxShape.circle,
            boxShadow: [
              BoxShadow(
                color: const Color(0xFF22C55E).withValues(alpha: 0.35),
                blurRadius: 18,
                offset: const Offset(0, 6),
              ),
            ],
          ),
          child: const Icon(Icons.check, color: Colors.white, size: 36),
        ),
        Text(
          AuthStrings.paymentSuccess,
          textAlign: TextAlign.center,
          style: TextStyle(
            fontSize: 22,
            fontWeight: FontWeight.w700,
            color: tokens.text,
          ),
        ),
        const SizedBox(height: 6),
        Text(
          'Your Candidate Premium subscription is confirmed by the server.',
          textAlign: TextAlign.center,
          style: TextStyle(
            fontSize: 13.5,
            color: tokens.textSecondary,
            height: 1.45,
          ),
        ),
        const SizedBox(height: 20),
        Container(
          padding: const EdgeInsets.all(18),
          decoration: BoxDecoration(
            color: tokens.surfaceContainer,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: tokens.border),
          ),
          child: Column(
            children: [
              Text(
                AuthStrings.receiptTitle,
                style: TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w700,
                  color: tokens.text,
                ),
              ),
              const SizedBox(height: 14),
              if (tx != null && tx.invoiceNumber.isNotEmpty)
                _buildReceiptRow(
                  'Invoice',
                  tx.invoiceNumber,
                  tokens,
                  isMonospace: true,
                ),
              _buildReceiptRow('Plan', AuthStrings.candidatePremiumPlan, tokens),
              _buildReceiptRow('Amount', amountDisplay, tokens),
              _buildReceiptRow(
                'Merchant',
                AuthStrings.bkashMerchant,
                tokens,
              ),
              _buildReceiptRow(
                'bKash TrxID',
                trxDisplay,
                tokens,
                isMonospace: true,
              ),
              if (tx?.payerAccount != null)
                _buildReceiptRow('Wallet', tx!.payerAccount!, tokens),
              _buildReceiptRow('Date', dateDisplay, tokens),
              _buildReceiptRow(
                'Status',
                'Completed',
                tokens,
                valueColor: tokens.success,
                bottomPadding: 0,
              ),
            ],
          ),
        ),
        if (_receiptError != null) ...[
          const SizedBox(height: 12),
          Container(
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
              color: tokens.destructive.withValues(alpha: 0.12),
              borderRadius: BorderRadius.circular(8),
              border: Border.all(
                color: tokens.destructive.withValues(alpha: 0.4),
              ),
            ),
            child: Text(
              _receiptError!,
              style: TextStyle(fontSize: 12, color: tokens.text),
            ),
          ),
        ],
        const SizedBox(height: 20),
        SizedBox(
          width: double.infinity,
          height: 48,
          child: ElevatedButton.icon(
            onPressed: _isProcessingReceiptAction ? null : _handleOpenReceipt,
            icon:
                _isProcessingReceiptAction
                    ? const SizedBox(
                      width: 18,
                      height: 18,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                    : const Icon(Icons.picture_as_pdf_outlined, size: 18),
            label: const Text(
              AuthStrings.openReceiptPdf,
              style: TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700),
            ),
            style: ElevatedButton.styleFrom(
              backgroundColor: tokens.brand,
              foregroundColor: tokens.onPrimary,
              elevation: 0,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(12),
              ),
            ),
          ),
        ),
        const SizedBox(height: 10),
        SizedBox(
          width: double.infinity,
          height: 46,
          child: OutlinedButton.icon(
            onPressed: _isProcessingReceiptAction ? null : _handleShareReceipt,
            icon: const Icon(Icons.share_outlined, size: 18),
            label: const Text(
              AuthStrings.shareReceiptPdf,
              style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
            ),
            style: OutlinedButton.styleFrom(
              foregroundColor: tokens.text,
              side: BorderSide(color: tokens.border),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(12),
              ),
            ),
          ),
        ),
        const SizedBox(height: 8),
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            TextButton(
              onPressed: () => _copyTransactionId(trxDisplay),
              child: Text(
                'Copy Transaction ID',
                style: TextStyle(
                  fontSize: 13.5,
                  fontWeight: FontWeight.w600,
                  color: tokens.brand,
                ),
              ),
            ),
            TextButton(
              onPressed: _closeSheet,
              child: Text(
                'Done',
                style: TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.w700,
                  color: tokens.text,
                ),
              ),
            ),
          ],
        ),
      ],
    );
  }

  Widget _buildReceiptRow(
    String label,
    String value,
    TgColors tokens, {
    bool isMonospace = false,
    Color? valueColor,
    double bottomPadding = 10,
  }) {
    return Padding(
      padding: EdgeInsets.only(bottom: bottomPadding),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            label,
            style: TextStyle(fontSize: 12.5, color: tokens.textSecondary),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Text(
              value,
              textAlign: TextAlign.end,
              style: TextStyle(
                fontSize: 12.5,
                fontWeight: FontWeight.w600,
                color: valueColor ?? tokens.text,
                fontFamily: isMonospace ? 'monospace' : null,
              ),
            ),
          ),
        ],
      ),
    );
  }

  String _formatDateTime(DateTime dt) {
    const months = [
      'Jan',
      'Feb',
      'Mar',
      'Apr',
      'May',
      'Jun',
      'Jul',
      'Aug',
      'Sep',
      'Oct',
      'Nov',
      'Dec',
    ];
    return '${dt.day} ${months[dt.month - 1]} ${dt.year}, '
        '${dt.hour.toString().padLeft(2, '0')}:${dt.minute.toString().padLeft(2, '0')}';
  }
}
