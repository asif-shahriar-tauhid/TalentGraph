import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:talentgraph/app/theme/tg_colors.dart';
import 'package:talentgraph/features/auth/domain/auth_state.dart';
import 'package:talentgraph/features/auth/domain/user.dart';
import 'package:talentgraph/features/auth/presentation/auth_controller.dart';
import 'package:talentgraph/features/auth/presentation/auth_strings.dart';
import 'package:talentgraph/shared/widgets/theme_toggle.dart';

class TgAppBar extends StatelessWidget implements PreferredSizeWidget {
  const TgAppBar({super.key, this.title = 'TalentGraph', this.leading});

  final String title;
  final Widget? leading;

  @override
  Size get preferredSize => const Size.fromHeight(kToolbarHeight);

  @override
  Widget build(BuildContext context) {
    final tokens = Theme.of(context).extension<TgColors>()!;
    return AppBar(
      leading: leading,
      title: Text(title),
      backgroundColor: tokens.canvas,
      actions: [
        const AppearanceToggle(),
        const SizedBox(width: 4),
        Consumer(
          builder: (context, ref, _) {
            final authState = ref.watch(authControllerProvider);
            final user = authState is AuthSignedIn ? authState.user : null;
            return ProfileAvatarButton(user: user);
          },
        ),
        const SizedBox(width: 12),
      ],
    );
  }
}

class ProfileAvatarButton extends StatelessWidget {
  const ProfileAvatarButton({super.key, required this.user});

  final TalentGraphUser? user;

  @override
  Widget build(BuildContext context) {
    final tokens = Theme.of(context).extension<TgColors>()!;
    final name = (user?.name ?? '').trim();
    final imageUrl = (user?.imageUrl ?? '').trim();
    final initial = name.isNotEmpty ? name[0].toUpperCase() : '';

    return Tooltip(
      message: 'Account',
      child: InkWell(
        borderRadius: BorderRadius.circular(20),
        onTap: () => _showAccountSheet(context, user),
        child: Container(
          width: 34,
          height: 34,
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            color: tokens.surfaceContainer,
            border: Border.all(color: tokens.border, width: 1),
          ),
          child: ClipOval(
            child:
                imageUrl.isNotEmpty
                    ? Image.network(
                      imageUrl,
                      fit: BoxFit.cover,
                      errorBuilder:
                          (_, __, ___) => _buildFallback(tokens, initial),
                    )
                    : _buildFallback(tokens, initial),
          ),
        ),
      ),
    );
  }

  Widget _buildFallback(TgColors tokens, String initial) {
    if (initial.isNotEmpty) {
      return Center(
        child: Text(
          initial,
          style: TextStyle(
            fontSize: 14,
            fontWeight: FontWeight.w600,
            color: tokens.brand,
          ),
        ),
      );
    }
    return Icon(Icons.person_outline, size: 18, color: tokens.text);
  }

  void _showAccountSheet(BuildContext context, TalentGraphUser? user) {
    showModalBottomSheet<void>(
      context: context,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(16)),
      ),
      builder: (_) => _AccountSheet(user: user),
    );
  }
}

class _AccountSheet extends ConsumerStatefulWidget {
  const _AccountSheet({required this.user});

  final TalentGraphUser? user;

  @override
  ConsumerState<_AccountSheet> createState() => _AccountSheetState();
}

class _AccountSheetState extends ConsumerState<_AccountSheet> {
  bool _signingOut = false;
  String? _failedImageUrl;

  Future<void> _handleSignOut() async {
    if (_signingOut) return;
    setState(() => _signingOut = true);
    Navigator.of(context).pop();
    await ref.read(authControllerProvider.notifier).signOut();
  }

  @override
  Widget build(BuildContext context) {
    final tokens = Theme.of(context).extension<TgColors>()!;
    final authState = ref.watch(authControllerProvider);
    final user = authState is AuthSignedIn ? authState.user : widget.user;
    final name = (user?.name ?? '').trim();
    final email = (user?.email ?? '').trim();
    final imageUrl = (user?.imageUrl ?? '').trim();
    final showImage = imageUrl.isNotEmpty && _failedImageUrl != imageUrl;
    final initial = name.isNotEmpty ? name[0].toUpperCase() : 'C';

    return SafeArea(
      top: false,
      child: SingleChildScrollView(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 16, 20, 20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
            Container(
              width: 36,
              height: 4,
              decoration: BoxDecoration(
                color: tokens.border,
                borderRadius: BorderRadius.circular(2),
              ),
            ),
            const SizedBox(height: 20),
            Row(
              children: [
                CircleAvatar(
                  radius: 24,
                  backgroundColor: tokens.surfaceContainer,
                  backgroundImage: showImage ? NetworkImage(imageUrl) : null,
                  onBackgroundImageError:
                      showImage
                          ? (_, __) {
                            if (mounted && _failedImageUrl != imageUrl) {
                              setState(() => _failedImageUrl = imageUrl);
                            }
                          }
                          : null,
                  child:
                      !showImage
                          ? Text(
                            initial,
                            style: TextStyle(
                              fontSize: 18,
                              fontWeight: FontWeight.w600,
                              color: tokens.brand,
                            ),
                          )
                          : null,
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        name.isNotEmpty ? name : 'Candidate',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.w600,
                          color: tokens.text,
                        ),
                      ),
                      if (email.isNotEmpty) ...[
                        const SizedBox(height: 2),
                        Text(
                          email,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 13,
                            color: tokens.textSecondary,
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 8,
                    vertical: 4,
                  ),
                  decoration: BoxDecoration(
                    color: tokens.surfaceContainer,
                    borderRadius: BorderRadius.circular(6),
                    border: Border.all(color: tokens.border),
                  ),
                  child: Text(
                    'CANDIDATE',
                    style: TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w600,
                      color: tokens.brand,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 20),

            // Get Premium banner/card
            _buildSubscriptionBanner(context, tokens, user),

            const SizedBox(height: 20),
            const Divider(height: 1),
            const SizedBox(height: 12),
            ListTile(
              leading: const Icon(Icons.person_outline),
              title: const Text('Edit Profile'),
              trailing: const Icon(Icons.chevron_right),
              onTap: () {
                Navigator.of(context).pop();
                context.push('/profile/edit');
              },
            ),
            ListTile(
              leading: const Icon(Icons.work_outline),
              title: const Text('Applied Jobs'),
              trailing: const Icon(Icons.chevron_right),
              onTap: () {
                Navigator.of(context).pop();
                context.push('/applied-jobs');
              },
            ),
            const SizedBox(height: 8),
            Text(
              'Manage CV library & GitHub sync on the TalentGraph web workspace.',
              style: TextStyle(fontSize: 12, color: tokens.textSecondary),
            ),
            const SizedBox(height: 12),
            SizedBox(
              width: double.infinity,
              child: OutlinedButton.icon(
                onPressed: _signingOut ? null : _handleSignOut,
                style: OutlinedButton.styleFrom(
                  foregroundColor: Theme.of(context).colorScheme.error,
                  side: BorderSide(
                    color: Theme.of(
                      context,
                    ).colorScheme.error.withValues(alpha: 0.5),
                  ),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(10),
                  ),
                ),
                icon: const Icon(Icons.logout, size: 18),
                label: const Text(
                  'Log out',
                  style: TextStyle(fontWeight: FontWeight.w600),
                ),
              ),
            ),
          ],
        ),
      ),
    ),
  );
  }

  Widget _buildSubscriptionBanner(
    BuildContext context,
    TgColors tokens,
    TalentGraphUser? user,
  ) {
    final isPremium = user?.isPremium ?? false;

    return InkWell(
      borderRadius: BorderRadius.circular(12),
      onTap: () {
        Navigator.of(context).pop();
        context.push('/subscription');
      },
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 200),
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(12),
          border: Border.all(
            color: isPremium ? tokens.warning : tokens.warning.withValues(alpha: 0.5),
            width: isPremium ? 2 : 1.5,
          ),
          gradient: isPremium
              ? LinearGradient(
                  colors: [
                    tokens.warning.withValues(alpha: 0.18),
                    tokens.warning.withValues(alpha: 0.08),
                  ],
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                )
              : LinearGradient(
                  colors: [
                    tokens.warning.withValues(alpha: 0.1),
                    tokens.warning.withValues(alpha: 0.04),
                  ],
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                ),
          boxShadow: [
            BoxShadow(
              color: isPremium
                  ? tokens.warning.withValues(alpha: 0.25)
                  : tokens.warning.withValues(alpha: 0.1),
              blurRadius: isPremium ? 14 : 8,
              offset: const Offset(0, 3),
            ),
          ],
        ),
        child: Row(
          children: [
            Container(
              width: 44,
              height: 44,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                gradient: LinearGradient(
                  colors: isPremium
                      ? [tokens.warning, tokens.warning.withValues(alpha: 0.8)]
                      : [
                          tokens.warning.withValues(alpha: 0.9),
                          tokens.warning.withValues(alpha: 0.6),
                        ],
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                ),
                boxShadow: [
                  BoxShadow(
                    color: tokens.warning.withValues(alpha: 0.3),
                    blurRadius: 8,
                    offset: const Offset(0, 2),
                  ),
                ],
              ),
              child: Icon(
                isPremium ? Icons.verified : Icons.auto_awesome,
                color: Colors.white,
                size: 22,
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Text(
                        isPremium ? AuthStrings.premiumPlan : AuthStrings.getPremium,
                        style: TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.w700,
                          color: isPremium ? tokens.warning : tokens.text,
                          letterSpacing: -0.2,
                        ),
                      ),
                      const SizedBox(width: 8),
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 8,
                          vertical: 2,
                        ),
                        decoration: BoxDecoration(
                          color: isPremium
                              ? tokens.warning.withValues(alpha: 0.15)
                              : tokens.surfaceContainer,
                          borderRadius: BorderRadius.circular(4),
                          border: Border.all(
                            color: isPremium
                                ? tokens.warning.withValues(alpha: 0.3)
                                : tokens.border,
                          ),
                        ),
                        child: Text(
                          isPremium
                              ? AuthStrings.activePlan
                              : AuthStrings.freePlan,
                          style: TextStyle(
                            fontSize: 10,
                            fontWeight: FontWeight.w600,
                            color: isPremium
                                ? tokens.warning
                                : tokens.textSecondary,
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 3),
                  Text(
                    isPremium
                        ? AuthStrings.premiumPlanBilled
                        : AuthStrings.getPremiumSubtitle,
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w500,
                      color: isPremium
                          ? tokens.warning.withValues(alpha: 0.9)
                          : tokens.textSecondary.withValues(alpha: 0.85),
                      height: 1.3,
                    ),
                  ),
                ],
              ),
            ),
            Icon(
              Icons.chevron_right,
              color: isPremium ? tokens.warning : tokens.warning.withValues(alpha: 0.7),
              size: 22,
            ),
          ],
        ),
      ),
    );
  }
}
