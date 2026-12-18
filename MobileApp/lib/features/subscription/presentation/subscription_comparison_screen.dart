import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:talentgraph/app/theme/tg_colors.dart';
import 'package:talentgraph/features/auth/presentation/auth_strings.dart';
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

class SubscriptionComparisonScreen extends ConsumerWidget {
  const SubscriptionComparisonScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final tokens = Theme.of(context).extension<TgColors>()!;
    final isPremium = ref.watch(subscriptionControllerProvider).isPremium;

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
        body: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 100),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              _buildFreePlanCard(context, tokens, isPremium),
              const SizedBox(height: 24),
              _buildPremiumPlanCard(context, tokens, isPremium, ref),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildFreePlanCard(
    BuildContext context,
    TgColors tokens,
    bool isPremium,
  ) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final badgeBg = isPremium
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
                            isPremium ? 'Upgraded' : AuthStrings.currentPlan,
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
    bool isPremium,
    WidgetRef ref,
  ) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final accentColor = tokens.brand;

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
                            color: accentColor,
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
                        color: accentColor.withValues(alpha: isDark ? 0.2 : 0.12),
                        borderRadius: BorderRadius.circular(999),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(Icons.bolt, size: 14, color: accentColor),
                          const SizedBox(width: 4),
                          Text(
                            AuthStrings.premiumTierBadge,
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
                    color: accentColor,
                  ),
                ),
                const SizedBox(height: 14),
                for (var i = 0; i < _premiumFeatures.length; i++) ...[
                  _buildFeatureItem(
                    title: _premiumFeatures[i].$1,
                    description: _premiumFeatures[i].$2,
                    iconColor: accentColor,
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
                  onTap: () => _showBkashCheckout(context),
                ),
                if (!isPremium) ...[
                  const SizedBox(height: 8),
                  Text(
                    'Cancel anytime',
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      fontSize: 11.5,
                      color: tokens.textSecondary,
                    ),
                  ),
                ],
                if (isPremium) ...[
                  const SizedBox(height: 12),
                  TextButton(
                    onPressed: () => ref
                        .read(subscriptionControllerProvider.notifier)
                        .resetToFree(),
                    style: TextButton.styleFrom(
                      foregroundColor: tokens.warning,
                      padding: const EdgeInsets.symmetric(vertical: 12),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(10),
                        side: BorderSide(
                          color: tokens.warning.withValues(alpha: 0.5),
                        ),
                      ),
                    ),
                    child: const Text(
                      AuthStrings.resetToFree,
                      style: TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w600,
                      ),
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
          child: Icon(
            Icons.check_circle_outline,
            size: 18,
            color: iconColor,
          ),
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
      builder: (_) => BkashCheckoutSheet(
        onSuccess: () => Navigator.of(context).pop(),
      ),
    );
  }
}

class _BkashCtaButton extends StatelessWidget {
  const _BkashCtaButton({
    required this.isPremium,
    required this.onTap,
  });

  final bool isPremium;
  final VoidCallback onTap;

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
              color: const Color(0xFF22C55E).withValues(alpha: 0.4),
              blurRadius: 12,
              offset: const Offset(0, 4),
            ),
          ],
        ),
        child: const Row(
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
