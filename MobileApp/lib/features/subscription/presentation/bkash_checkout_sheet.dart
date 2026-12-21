import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:talentgraph/app/theme/tg_colors.dart';
import 'package:talentgraph/features/auth/presentation/auth_strings.dart';
import 'package:talentgraph/features/subscription/subscription_controller.dart';

class BkashCheckoutSheet extends ConsumerStatefulWidget {
  const BkashCheckoutSheet({
    super.key,
    this.onSuccess,
  });

  final VoidCallback? onSuccess;

  @override
  ConsumerState<BkashCheckoutSheet> createState() => _BkashCheckoutSheetState();
}

class _BkashCheckoutSheetState extends ConsumerState<BkashCheckoutSheet> {
  final _walletController = TextEditingController();
  final _pinController = TextEditingController();
  final _formKey = GlobalKey<FormState>();

  bool _isProcessing = false;
  bool _showReceipt = false;
  String _transactionId = '';

  @override
  void dispose() {
    _walletController.dispose();
    _pinController.dispose();
    super.dispose();
  }

  Future<void> _handlePayment() async {
    if (!_formKey.currentState!.validate()) return;

    setState(() => _isProcessing = true);

    // Simulate payment processing
    await Future.delayed(const Duration(seconds: 2));

    if (!mounted) return;

    // Mock success - always succeed in demo mode
    _transactionId = 'BKH${DateTime.now().millisecondsSinceEpoch}';

    setState(() {
      _isProcessing = false;
      _showReceipt = true;
    });

    // Upgrade to premium
    await ref.read(subscriptionControllerProvider.notifier).upgradeToPremium();

    widget.onSuccess?.call();
  }

  void _closeSheet() {
    Navigator.of(context).pop();
  }

  @override
  Widget build(BuildContext context) {
    final tokens = Theme.of(context).extension<TgColors>()!;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final bottomInset = MediaQuery.of(context).viewInsets.bottom;

    return AnimatedContainer(
      duration: const Duration(milliseconds: 300),
      curve: Curves.easeInOut,
      padding: EdgeInsets.fromLTRB(20, 20, 20, 20 + bottomInset),
      child: _showReceipt ? _buildReceipt(context, tokens, isDark) : _buildPaymentForm(context, tokens, isDark),
    );
  }

  Widget _buildPaymentForm(BuildContext context, TgColors tokens, bool isDark) {
    return Form(
      key: _formKey,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // Handle bar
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

          // bKash Header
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
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        AuthStrings.bkashMerchant,
                        style: const TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.w700,
                          color: Colors.white,
                        ),
                      ),
                      Text(
                        AuthStrings.bkashAmount,
                        style: const TextStyle(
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

          const SizedBox(height: 24),

          // Wallet Number Input
          Text(
            AuthStrings.bkashWalletLabel,
            style: TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w600,
              color: tokens.textSecondary,
            ),
          ),
          const SizedBox(height: 8),
          TextFormField(
            controller: _walletController,
            keyboardType: TextInputType.phone,
            maxLength: 11,
            decoration: InputDecoration(
              hintText: '01XXXXXXXXX',
              counterText: '',
              filled: true,
              fillColor: tokens.surface,
              border: OutlineInputBorder(
                borderRadius: BorderRadius.circular(10),
                borderSide: BorderSide(color: tokens.border, width: 1),
              ),
              enabledBorder: OutlineInputBorder(
                borderRadius: BorderRadius.circular(10),
                borderSide: BorderSide(color: tokens.border, width: 1),
              ),
              focusedBorder: OutlineInputBorder(
                borderRadius: BorderRadius.circular(10),
                borderSide: BorderSide(color: const Color(0xFFE2136E), width: 2),
              ),
              contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
            ),
            style: TextStyle(fontSize: 16, color: tokens.text),
            validator: (value) {
              if (value == null || value.isEmpty) {
                return 'Please enter your bKash wallet number';
              }
              if (!RegExp(r'^01\d{9}$').hasMatch(value)) {
                return 'Enter a valid 11-digit Bangladeshi number starting with 01';
              }
              return null;
            },
          ),

          const SizedBox(height: 16),

          // PIN Input
          Text(
            AuthStrings.bkashPinLabel,
            style: TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w600,
              color: tokens.textSecondary,
            ),
          ),
          const SizedBox(height: 8),
          TextFormField(
            controller: _pinController,
            keyboardType: TextInputType.number,
            maxLength: 5,
            obscureText: true,
            decoration: InputDecoration(
              hintText: '*****',
              counterText: '',
              filled: true,
              fillColor: tokens.surface,
              border: OutlineInputBorder(
                borderRadius: BorderRadius.circular(10),
                borderSide: BorderSide(color: tokens.border, width: 1),
              ),
              enabledBorder: OutlineInputBorder(
                borderRadius: BorderRadius.circular(10),
                borderSide: BorderSide(color: tokens.border, width: 1),
              ),
              focusedBorder: OutlineInputBorder(
                borderRadius: BorderRadius.circular(10),
                borderSide: BorderSide(color: const Color(0xFFE2136E), width: 2),
              ),
              contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
            ),
            style: TextStyle(fontSize: 16, color: tokens.text, letterSpacing: 4),
            validator: (value) {
              if (value == null || value.isEmpty) {
                return 'Please enter your 5-digit PIN';
              }
              if (!RegExp(r'^\d{5}$').hasMatch(value)) {
                return 'PIN must be 5 digits';
              }
              return null;
            },
          ),

          const SizedBox(height: 24),

          // Confirm Button
          SizedBox(
            width: double.infinity,
            height: 52,
            child: ElevatedButton(
              onPressed: _isProcessing ? null : _handlePayment,
              style: ElevatedButton.styleFrom(
                backgroundColor: const Color(0xFFE2136E),
                foregroundColor: Colors.white,
                disabledBackgroundColor: const Color(0xFFE2136E).withValues(alpha: 0.5),
                elevation: 0,
                shadowColor: Colors.transparent,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(12),
                ),
              ),
              child: _isProcessing
                  ? Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        SizedBox(
                          width: 20,
                          height: 20,
                          child: CircularProgressIndicator(
                            strokeWidth: 2,
                            valueColor: const AlwaysStoppedAnimation(Colors.white),
                          ),
                        ),
                        const SizedBox(width: 12),
                        Text(
                          AuthStrings.paymentProcessing,
                          style: const TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ],
                    )
                  : Text(
                      AuthStrings.confirmBkashPayment,
                      style: const TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
            ),
          ),

          const SizedBox(height: 16),

          // Cancel Button
          TextButton(
            onPressed: _isProcessing ? null : _closeSheet,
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

          const SizedBox(height: 8),

          // Security note
          Text(
            'Your PIN is never stored. Payment processed via bKash secure gateway.',
            textAlign: TextAlign.center,
            style: TextStyle(
              fontSize: 11,
              color: tokens.textSecondary.withValues(alpha: 0.7),
              height: 1.4,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildReceipt(BuildContext context, TgColors tokens, bool isDark) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        // Handle bar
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

        // Success animation/icon
        Container(
          width: 80,
          height: 80,
          margin: const EdgeInsets.only(bottom: 16),
          decoration: BoxDecoration(
            gradient: const LinearGradient(
              colors: [Color(0xFF22C55E), Color(0xFF16A34A)],
            ),
            shape: BoxShape.circle,
            boxShadow: [
              BoxShadow(
                color: const Color(0xFF22C55E).withValues(alpha: 0.4),
                blurRadius: 20,
                offset: const Offset(0, 8),
              ),
            ],
          ),
          child: const Icon(Icons.check, color: Colors.white, size: 40),
        ),

        // Success Title
        Text(
          AuthStrings.paymentSuccess,
          textAlign: TextAlign.center,
          style: TextStyle(
            fontSize: 24,
            fontWeight: FontWeight.w700,
            color: tokens.text,
          ),
        ),

        const SizedBox(height: 8),

        Text(
          'Welcome to Premium! Your subscription is now active.',
          textAlign: TextAlign.center,
          style: TextStyle(
            fontSize: 14,
            color: tokens.textSecondary,
            height: 1.5,
          ),
        ),

        const SizedBox(height: 24),

        // Receipt Card
        Container(
          padding: const EdgeInsets.all(20),
          decoration: BoxDecoration(
            color: tokens.surfaceContainer,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: tokens.border, width: 1),
          ),
          child: Column(
            children: [
              Text(
                AuthStrings.receiptTitle,
                style: TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.w600,
                  color: tokens.text,
                ),
              ),
              const SizedBox(height: 16),
              _buildReceiptRow(
                'Plan',
                AuthStrings.premiumPlan,
                tokens,
              ),
              _buildReceiptRow(
                'Amount',
                AuthStrings.bkashAmount,
                tokens,
              ),
              _buildReceiptRow(
                'Merchant',
                AuthStrings.bkashMerchant,
                tokens,
              ),
              _buildReceiptRow(
                'Transaction ID',
                _transactionId,
                tokens,
                isMonospace: true,
              ),
              _buildReceiptRow(
                'Date',
                _formatDateTime(DateTime.now()),
                tokens,
              ),
              _buildReceiptRow(
                'Status',
                'Completed',
                tokens,
                valueColor: const Color(0xFF22C55E),
              ),
            ],
          ),
        ),

        const SizedBox(height: 24),

        // Done Button
        SizedBox(
          width: double.infinity,
          height: 52,
          child: ElevatedButton(
            onPressed: _closeSheet,
            style: ElevatedButton.styleFrom(
              backgroundColor: tokens.brand,
              foregroundColor: tokens.onPrimary,
              elevation: 0,
              shadowColor: Colors.transparent,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(12),
              ),
            ),
            child: const Text(
              'Done',
              style: TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.w700,
              ),
            ),
          ),
        ),

        const SizedBox(height: 12),

        // View Receipt Details (optional)
        TextButton(
          onPressed: () {
            // Could show full receipt or copy transaction ID
            _copyTransactionId();
          },
          child: Text(
            'Copy Transaction ID',
            style: TextStyle(
              fontSize: 14,
              fontWeight: FontWeight.w600,
              color: tokens.brand,
            ),
          ),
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
  }) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(
            label,
            style: TextStyle(
              fontSize: 13,
              color: tokens.textSecondary,
            ),
          ),
          Text(
            value,
            style: TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w600,
              color: valueColor ?? tokens.text,
              fontFamily: isMonospace ? 'monospace' : null,
            ),
          ),
        ],
      ),
    );
  }

  String _formatDateTime(DateTime dt) {
    final months = [
      'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
      'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
    ];
    return '${dt.day} ${months[dt.month - 1]} ${dt.year}, '
        '${dt.hour.toString().padLeft(2, '0')}:${dt.minute.toString().padLeft(2, '0')}';
  }

  void _copyTransactionId() {
    // In a real app, use clipboard
    final tokens = Theme.of(context).extension<TgColors>()!;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text('Copied: $_transactionId'),
        backgroundColor: tokens.success,
        behavior: SnackBarBehavior.floating,
      ),
    );
  }
}