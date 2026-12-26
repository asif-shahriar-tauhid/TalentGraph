import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:talentgraph/app/theme/tg_colors.dart';
import 'package:talentgraph/features/auth/presentation/auth_strings.dart';
import 'package:talentgraph/features/subscription/data/payment_repository.dart';
import 'package:talentgraph/features/subscription/presentation/bkash_checkout_sheet.dart';
import 'package:talentgraph/features/subscription/subscription_controller.dart';

const List<(String title, String description)> _freeEntitlements = [
  (
    'Standard AST Code Parsing',
    'Up to 3 GitHub repository synchronizations per calendar month.',
  ),
  (
    'Reusable Proofline Profile & Dossier',
    'SHA-256 anchored candidate profile linkable across any employer.',
  ),
  (
    'Unlimited Job Discovery & Applications',
    'Zero monthly quota drain for job discovery, match scans, or submissions.',
  ),
  (
    'Proctored Assessments (Always Free)',
    'Official employer-required exams are 100% employer-sponsored.',
  ),
  (
    'Basic SkillGraph Radar',
    'Top 5 demonstrated competencies extracted from AST ground truth.',
  ),
  (
    'Standard Cohort Percentiles',
    'View unweighted percentile rank against applicant pools.',
  ),
];

const List<(String title, String description)> _premiumFeatures = [
  (
    'Unlimited On-Demand Practice Sandboxes',
    'Timed engineering katas (eBPF telemetry, Raft consensus, Kafka partition lags).',
  ),
  (
    'Deep AST Syntax Tree Breakdown',
    'Interactive syntax node offsets, cyclomatic complexity heatmaps & memory allocations.',
  ),
  (
    'Personalized Refactor Roadmap',
    'Concrete, line-by-line commit suggestions to systematically boost architecture quality.',
  ),
  (
    'Enhanced Career & Hub Analytics',
    'Multi-requisition percentile benchmarking across regional and global remote hubs.',
  ),
  (
    'Historical Code Lineage Replay',
    'Full visual provenance of AST node evolution across historical commit histories.',
  ),
];

class SubscriptionComparisonScreen extends ConsumerStatefulWidget {
  const SubscriptionComparisonScreen({super.key});

  @override
  ConsumerState<SubscriptionComparisonScreen> createState() =>
      _SubscriptionComparisonScreenState();
}

class _SubscriptionComparisonScreenState
    extends ConsumerState<SubscriptionComparisonScreen> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      ref.read(subscriptionControllerProvider.notifier).loadTransactions();
    });
  }

  Future<void> _handleOpenReceipt(PaymentTransactionModel tx) async {
    try {
      await ref
          .read(subscriptionControllerProvider.notifier)
          .openReceiptPdf(tx.id);
    } on PaymentException catch (e) {
      if (!mounted) return;
      _showErrorSnackBar(e.message);
    } catch (_) {
      if (!mounted) return;
      _showErrorSnackBar('Could not open receipt PDF. Please try again.');
    }
  }

  Future<void> _handleShareReceipt(PaymentTransactionModel tx) async {
    try {
      await ref
          .read(subscriptionControllerProvider.notifier)
          .shareReceiptPdf(tx.id, invoiceNumber: tx.invoiceNumber);
    } on PaymentException catch (e) {
      if (!mounted) return;
      _showErrorSnackBar(e.message);
    } catch (_) {
      if (!mounted) return;
      _showErrorSnackBar('Could not share receipt PDF. Please try again.');
    }
  }

  void _showErrorSnackBar(String message) {
    final tokens = Theme.of(context).extension<TgColors>()!;
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(
          content: Text(message),
          backgroundColor: tokens.destructive,
          behavior: SnackBarBehavior.floating,
        ),
      );
  }

  String _formatDate(DateTime dt) {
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
    return '${dt.day.toString().padLeft(2, '0')} ${months[dt.month - 1]} ${dt.year}';
  }

  @override
  Widget build(BuildContext context) {
    final tokens = Theme.of(context).extension<TgColors>()!;
    final subState = ref.watch(subscriptionControllerProvider);
    final isPremium = subState.isPremium;
    final hasExpiredPremium =
        !isPremium &&
        ((subState.subscription != null &&
                !subState.subscription!.isActivePremium &&
                subState.subscription!.tier == 'PREMIUM') ||
            subState.transactions.any((tx) => tx.isSuccess));
    final expiredPeriodEnd =
        hasExpiredPremium ? subState.subscription?.currentPeriodEnd : null;

    return PopScope(
      canPop: true,
      onPopInvokedWithResult: (didPop, _) {
        if (didPop) return;
        context.pop();
      },
      child: Scaffold(
        appBar: AppBar(
          title: const Text(AuthStrings.upgradePlan),
          backgroundColor: tokens.canvas,
          leading: IconButton(
            icon: const Icon(Icons.arrow_back),
            onPressed: () => context.pop(),
          ),
        ),
        body: RefreshIndicator(
          onRefresh:
              () =>
                  ref
                      .read(subscriptionControllerProvider.notifier)
                      .refreshAll(),
          child: SingleChildScrollView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.fromLTRB(16, 16, 16, 100),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                _buildFreePlanCard(
                  context,
                  tokens,
                  isPremium,
                  hasExpiredPremium: hasExpiredPremium,
                  expiredPeriodEnd: expiredPeriodEnd,
                ),
                const SizedBox(height: 24),
                _buildPremiumPlanCard(context, tokens, subState),
                const SizedBox(height: 28),
                _buildPaymentHistorySection(context, tokens, subState),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildFreePlanCard(
    BuildContext context,
    TgColors tokens,
    bool isPremium, {
    bool hasExpiredPremium = false,
    DateTime? expiredPeriodEnd,
  }) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final badgeBg =
        isPremium
            ? tokens.neutralAccent.withValues(alpha: 0.14)
            : tokens.success.withValues(alpha: isDark ? 0.16 : 0.12);
    final badgeFg = isPremium ? tokens.textSecondary : tokens.success;

    return Container(
      decoration: BoxDecoration(
        color: tokens.surface,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: tokens.border),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: isDark ? 0.25 : 0.04),
            blurRadius: 8,
            offset: const Offset(0, 2),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.all(20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Wrap(
                  spacing: 10,
                  runSpacing: 8,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          AuthStrings.freeTierEyebrow,
                          style: TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w700,
                            letterSpacing: 0.7,
                            color: tokens.textSecondary,
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          AuthStrings.candidateFreePlan,
                          style: TextStyle(
                            fontSize: 21,
                            fontWeight: FontWeight.w700,
                            color: tokens.text,
                            letterSpacing: -0.3,
                          ),
                        ),
                      ],
                    ),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 10,
                        vertical: 5,
                      ),
                      decoration: BoxDecoration(
                        color: badgeBg,
                        borderRadius: BorderRadius.circular(999),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          if (!isPremium) ...[
                            Container(
                              width: 6,
                              height: 6,
                              decoration: BoxDecoration(
                                color: tokens.success,
                                shape: BoxShape.circle,
                              ),
                            ),
                            const SizedBox(width: 6),
                          ],
                          Text(
                            isPremium ? 'Included' : AuthStrings.currentPlan,
                            style: TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w600,
                              color: badgeFg,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 14),
                Wrap(
                  crossAxisAlignment: WrapCrossAlignment.center,
                  spacing: 8,
                  runSpacing: 4,
                  children: [
                    Text(
                      AuthStrings.freePlanPrice,
                      style: TextStyle(
                        fontSize: 32,
                        fontWeight: FontWeight.w800,
                        color: tokens.text,
                        letterSpacing: -0.6,
                      ),
                    ),
                    Text(
                      AuthStrings.freePlanPriceSuffix,
                      style: TextStyle(
                        fontSize: 13,
                        color: tokens.textSecondary,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                Text(
                  AuthStrings.freePlanSubtitle,
                  style: TextStyle(
                    fontSize: 13.5,
                    color: tokens.textSecondary,
                    height: 1.45,
                  ),
                ),
                if (hasExpiredPremium) ...[
                  const SizedBox(height: 14),
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: tokens.surfaceContainer,
                      borderRadius: BorderRadius.circular(10),
                      border: Border.all(
                        color: tokens.warning.withValues(alpha: 0.45),
                      ),
                    ),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Icon(
                          Icons.info_outline,
                          size: 18,
                          color: tokens.warning,
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                'Premium Expired (Not Renewed)',
                                style: TextStyle(
                                  fontSize: 12.5,
                                  fontWeight: FontWeight.w700,
                                  color: tokens.text,
                                ),
                              ),
                              const SizedBox(height: 2),
                              Text(
                                expiredPeriodEnd != null
                                    ? 'Previous period ended on ${_formatDate(expiredPeriodEnd)}. Your account is on Candidate Free; past receipts remain downloadable below.'
                                    : 'Your previous Premium plan was not renewed. Your account is on Candidate Free; past receipts remain downloadable below.',
                                style: TextStyle(
                                  fontSize: 11.5,
                                  color: tokens.textSecondary,
                                  height: 1.4,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
                const SizedBox(height: 16),
                Divider(height: 1, color: tokens.border),
                const SizedBox(height: 16),
                Text(
                  AuthStrings.freeEntitlementsHeading,
                  style: TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w700,
                    letterSpacing: 0.7,
                    color: tokens.textSecondary,
                  ),
                ),
                const SizedBox(height: 14),
                for (var i = 0; i < _freeEntitlements.length; i++) ...[
                  _buildFeatureItem(
                    title: _freeEntitlements[i].$1,
                    description: _freeEntitlements[i].$2,
                    iconColor: tokens.success,
                    tokens: tokens,
                  ),
                  if (i < _freeEntitlements.length - 1)
                    const SizedBox(height: 12),
                ],
              ],
            ),
          ),
          Container(
            padding: const EdgeInsets.fromLTRB(20, 16, 20, 20),
            decoration: BoxDecoration(
              border: Border(top: BorderSide(color: tokens.border)),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (!isPremium) ...[
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 16,
                      vertical: 12,
                    ),
                    decoration: BoxDecoration(
                      color: tokens.surfaceContainer,
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Icon(
                          Icons.verified_outlined,
                          size: 16,
                          color: tokens.textSecondary,
                        ),
                        const SizedBox(width: 8),
                        Text(
                          AuthStrings.currentActivePlanLabel,
                          style: TextStyle(
                            fontSize: 13.5,
                            fontWeight: FontWeight.w600,
                            color: tokens.textSecondary,
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 8),
                ],
                Text(
                  AuthStrings.freePlanFooter,
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: 11.5,
                    color: tokens.textSecondary,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildPremiumPlanCard(
    BuildContext context,
    TgColors tokens,
    SubscriptionState subState,
  ) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final isPremium = subState.isPremium;
    final accentColor = isPremium ? tokens.success : tokens.brand;
    final periodEnd = subState.subscription?.currentPeriodEnd;

    return Container(
      decoration: BoxDecoration(
        color: tokens.surface,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(
          color: accentColor.withValues(alpha: isDark ? 0.65 : 0.75),
          width: 1.5,
        ),
        boxShadow: [
          BoxShadow(
            color: accentColor.withValues(alpha: isDark ? 0.16 : 0.1),
            blurRadius: 18,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Container(
            height: 4,
            decoration: BoxDecoration(
              color: accentColor,
              borderRadius: const BorderRadius.vertical(
                top: Radius.circular(14),
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.all(20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Wrap(
                  spacing: 10,
                  runSpacing: 8,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          AuthStrings.premiumTierEyebrow,
                          style: TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w700,
                            letterSpacing: 0.7,
                            color: tokens.brand,
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          AuthStrings.candidatePremiumPlan,
                          style: TextStyle(
                            fontSize: 21,
                            fontWeight: FontWeight.w700,
                            color: tokens.text,
                            letterSpacing: -0.3,
                          ),
                        ),
                      ],
                    ),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 10,
                        vertical: 5,
                      ),
                      decoration: BoxDecoration(
                        color: accentColor.withValues(
                          alpha: isDark ? 0.2 : 0.12,
                        ),
                        borderRadius: BorderRadius.circular(999),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(
                            isPremium ? Icons.check_circle : Icons.bolt,
                            size: 14,
                            color: accentColor,
                          ),
                          const SizedBox(width: 4),
                          Text(
                            isPremium
                                ? AuthStrings.currentPlan
                                : AuthStrings.premiumTierBadge,
                            style: TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w700,
                              color: accentColor,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 14),
                Wrap(
                  crossAxisAlignment: WrapCrossAlignment.center,
                  spacing: 8,
                  runSpacing: 4,
                  children: [
                    Text(
                      AuthStrings.premiumPlanPrice,
                      style: TextStyle(
                        fontSize: 32,
                        fontWeight: FontWeight.w800,
                        color: tokens.text,
                        letterSpacing: -0.6,
                      ),
                    ),
                    Text(
                      AuthStrings.premiumPlanPriceSuffix,
                      style: TextStyle(
                        fontSize: 13,
                        color: tokens.textSecondary,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                Text(
                  AuthStrings.premiumPlanSubtitle,
                  style: TextStyle(
                    fontSize: 13.5,
                    color: tokens.textSecondary,
                    height: 1.45,
                  ),
                ),
                const SizedBox(height: 16),
                Divider(height: 1, color: tokens.border),
                const SizedBox(height: 16),
                Text(
                  AuthStrings.premiumFeaturesHeading,
                  style: TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w700,
                    letterSpacing: 0.7,
                    color: tokens.brand,
                  ),
                ),
                const SizedBox(height: 14),
                for (var i = 0; i < _premiumFeatures.length; i++) ...[
                  _buildFeatureItem(
                    title: _premiumFeatures[i].$1,
                    description: _premiumFeatures[i].$2,
                    iconColor: tokens.brand,
                    tokens: tokens,
                  ),
                  if (i < _premiumFeatures.length - 1)
                    const SizedBox(height: 12),
                ],
                const SizedBox(height: 18),
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: tokens.surfaceContainer,
                    borderRadius: BorderRadius.circular(8),
                    border: Border.all(
                      color: tokens.warning.withValues(alpha: 0.35),
                    ),
                  ),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Icon(
                        Icons.shield_outlined,
                        size: 16,
                        color: tokens.warning,
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          AuthStrings.fairnessNote,
                          style: TextStyle(
                            fontSize: 11.5,
                            color: tokens.textSecondary,
                            height: 1.4,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 18),
                _BkashCtaButton(
                  isPremium: isPremium,
                  periodEndLabel:
                      periodEnd != null ? _formatDate(periodEnd) : null,
                  onTap: () => _showBkashCheckout(context),
                ),
                if (!isPremium) ...[
                  const SizedBox(height: 8),
                  Text(
                    'Official bKash hosted checkout · 30-day access',
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      fontSize: 11.5,
                      color: tokens.textSecondary,
                    ),
                  ),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildPaymentHistorySection(
    BuildContext context,
    TgColors tokens,
    SubscriptionState subState,
  ) {
    final transactions = subState.transactions;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Expanded(
              child: Text(
                AuthStrings.paymentHistory,
                style: TextStyle(
                  fontSize: 18,
                  fontWeight: FontWeight.w700,
                  color: tokens.text,
                ),
              ),
            ),
            IconButton(
              tooltip: 'Refresh payment history',
              onPressed:
                  subState.isLoadingTransactions
                      ? null
                      : () =>
                          ref
                              .read(subscriptionControllerProvider.notifier)
                              .loadTransactions(),
              icon: Icon(
                Icons.refresh,
                size: 20,
                color: tokens.textSecondary,
              ),
            ),
          ],
        ),
        const SizedBox(height: 8),
        if (subState.isLoadingTransactions && transactions.isEmpty)
          Container(
            padding: const EdgeInsets.all(24),
            decoration: BoxDecoration(
              color: tokens.surface,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: tokens.border),
            ),
            child: Center(
              child: CircularProgressIndicator(
                strokeWidth: 2,
                color: tokens.brand,
              ),
            ),
          )
        else if (subState.transactionsError != null && transactions.isEmpty)
          Container(
            padding: const EdgeInsets.all(20),
            decoration: BoxDecoration(
              color: tokens.surface,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: tokens.border),
            ),
            child: Column(
              children: [
                Text(
                  subState.transactionsError!,
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 13, color: tokens.textSecondary),
                ),
                const SizedBox(height: 12),
                OutlinedButton(
                  onPressed:
                      () =>
                          ref
                              .read(subscriptionControllerProvider.notifier)
                              .loadTransactions(),
                  child: const Text('Retry'),
                ),
              ],
            ),
          )
        else if (transactions.isEmpty)
          Container(
            padding: const EdgeInsets.all(24),
            decoration: BoxDecoration(
              color: tokens.surface,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: tokens.border),
            ),
            child: Text(
              AuthStrings.noPaymentsYet,
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 13.5, color: tokens.textSecondary),
            ),
          )
        else
          Column(
            children: [
              for (var i = 0; i < transactions.length; i++) ...[
                _buildTransactionCard(tokens, transactions[i], subState),
                if (i < transactions.length - 1) const SizedBox(height: 10),
              ],
            ],
          ),
      ],
    );
  }

  Widget _buildTransactionCard(
    TgColors tokens,
    PaymentTransactionModel tx,
    SubscriptionState subState,
  ) {
    final isDownloading = subState.downloadingReceiptTxId == tx.id;
    final statusColor = switch (tx.status) {
      'COMPLETED' || 'SUCCESS' => tokens.success,
      'PENDING' || 'UNPAID' => tokens.warning,
      'FAILED' || 'CANCELLED' => tokens.destructive,
      _ => tokens.textSecondary,
    };

    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: tokens.surface,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: tokens.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      tx.planLabel,
                      style: TextStyle(
                        fontSize: 13.5,
                        fontWeight: FontWeight.w600,
                        color: tokens.text,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      '${tx.invoiceNumber} · ${_formatDate(tx.createdAt)}',
                      style: TextStyle(
                        fontSize: 11.5,
                        color: tokens.textSecondary,
                        fontFamily: 'monospace',
                      ),
                    ),
                    if (tx.gatewayTransactionId.isNotEmpty) ...[
                      const SizedBox(height: 2),
                      Text(
                        '${tx.displayGateway} TrxID: ${tx.gatewayTransactionId}',
                        style: TextStyle(
                          fontSize: 11,
                          color: tokens.textSecondary,
                          fontFamily: 'monospace',
                        ),
                      ),
                    ],
                  ],
                ),
              ),
              const SizedBox(width: 8),
              Column(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  Text(
                    '৳${tx.amount.toStringAsFixed(2)}',
                    style: TextStyle(
                      fontSize: 14,
                      fontWeight: FontWeight.w700,
                      color: tokens.text,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 8,
                      vertical: 3,
                    ),
                    decoration: BoxDecoration(
                      color: statusColor.withValues(alpha: 0.14),
                      borderRadius: BorderRadius.circular(999),
                    ),
                    child: Text(
                      tx.status,
                      style: TextStyle(
                        fontSize: 10.5,
                        fontWeight: FontWeight.w700,
                        color: statusColor,
                      ),
                    ),
                  ),
                ],
              ),
            ],
          ),
          if (tx.isSuccess) ...[
            const SizedBox(height: 10),
            Divider(height: 1, color: tokens.border),
            const SizedBox(height: 8),
            Row(
              mainAxisAlignment: MainAxisAlignment.end,
              children: [
                IconButton(
                  tooltip: AuthStrings.shareReceiptPdf,
                  onPressed:
                      isDownloading ? null : () => _handleShareReceipt(tx),
                  icon: Icon(
                    Icons.share_outlined,
                    size: 18,
                    color: tokens.textSecondary,
                  ),
                  visualDensity: VisualDensity.compact,
                ),
                const SizedBox(width: 4),
                OutlinedButton.icon(
                  onPressed:
                      isDownloading ? null : () => _handleOpenReceipt(tx),
                  icon:
                      isDownloading
                          ? SizedBox(
                            width: 16,
                            height: 16,
                            child: Center(
                              child: SizedBox(
                                width: 14,
                                height: 14,
                                child: CircularProgressIndicator(
                                  strokeWidth: 1.8,
                                  color: tokens.brand,
                                ),
                              ),
                            ),
                          )
                          : const Icon(Icons.picture_as_pdf_outlined, size: 16),
                  label: Text(
                    isDownloading ? 'Downloading…' : 'PDF',
                    style: const TextStyle(
                      fontSize: 12.5,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  style: OutlinedButton.styleFrom(
                    foregroundColor: tokens.text,
                    side: BorderSide(color: tokens.border),
                    minimumSize: const Size(0, 36),
                    tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                    padding: const EdgeInsets.symmetric(
                      horizontal: 14,
                      vertical: 8,
                    ),
                  ),
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildFeatureItem({
    required String title,
    required String description,
    required Color iconColor,
    required TgColors tokens,
  }) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.only(top: 2),
          child: Icon(Icons.check_circle_outline, size: 18, color: iconColor),
        ),
        const SizedBox(width: 10),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                title,
                style: TextStyle(
                  fontSize: 13.5,
                  fontWeight: FontWeight.w600,
                  color: tokens.text,
                  height: 1.3,
                ),
              ),
              const SizedBox(height: 2),
              Text(
                description,
                style: TextStyle(
                  fontSize: 12,
                  color: tokens.textSecondary,
                  height: 1.4,
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }

  void _showBkashCheckout(BuildContext context) {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (_) => const BkashCheckoutSheet(),
    );
  }
}

class _BkashCtaButton extends StatelessWidget {
  const _BkashCtaButton({
    required this.isPremium,
    required this.onTap,
    this.periodEndLabel,
  });

  final bool isPremium;
  final VoidCallback onTap;
  final String? periodEndLabel;

  @override
  Widget build(BuildContext context) {
    if (isPremium) {
      return Container(
        width: double.infinity,
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          gradient: const LinearGradient(
            colors: [Color(0xFF22C55E), Color(0xFF16A34A)],
          ),
          borderRadius: BorderRadius.circular(12),
          boxShadow: [
            BoxShadow(
              color: const Color(0xFF22C55E).withValues(alpha: 0.35),
              blurRadius: 12,
              offset: const Offset(0, 4),
            ),
          ],
        ),
        child: Column(
          children: [
            const Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(Icons.check_circle, color: Colors.white, size: 20),
                SizedBox(width: 8),
                Text(
                  'Premium Active',
                  style: TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w700,
                    color: Colors.white,
                  ),
                ),
              ],
            ),
            if (periodEndLabel != null) ...[
              const SizedBox(height: 4),
              Text(
                'Active until $periodEndLabel',
                style: const TextStyle(
                  fontSize: 12,
                  color: Colors.white,
                  fontWeight: FontWeight.w500,
                ),
              ),
            ],
          ],
        ),
      );
    }

    return Material(
      color: Colors.transparent,
      child: InkWell(
        borderRadius: BorderRadius.circular(12),
        onTap: onTap,
        child: Container(
          width: double.infinity,
          padding: const EdgeInsets.symmetric(vertical: 16),
          decoration: BoxDecoration(
            gradient: const LinearGradient(
              colors: [Color(0xFFE2136E), Color(0xFFC0115E)],
            ),
            borderRadius: BorderRadius.circular(12),
            boxShadow: [
              BoxShadow(
                color: const Color(0xFFE2136E).withValues(alpha: 0.35),
                blurRadius: 14,
                offset: const Offset(0, 5),
              ),
            ],
          ),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Container(
                width: 24,
                height: 24,
                decoration: const BoxDecoration(
                  color: Colors.white,
                  shape: BoxShape.circle,
                ),
                child: const Center(
                  child: Text(
                    'bK',
                    style: TextStyle(
                      fontSize: 10,
                      fontWeight: FontWeight.w800,
                      color: Color(0xFFE2136E),
                      letterSpacing: -0.5,
                    ),
                  ),
                ),
              ),
              const SizedBox(width: 10),
              const Text(
                AuthStrings.payWithBkash,
                style: TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.w700,
                  color: Colors.white,
                  letterSpacing: 0.2,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
