import 'package:flutter/material.dart';
import 'package:talentgraph/app/theme/tg_colors.dart';

class NotificationBellIcon extends StatelessWidget {
  const NotificationBellIcon({
    super.key,
    required this.icon,
    required this.hasUnread,
  });

  final IconData icon;
  final bool hasUnread;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = theme.extension<TgColors>();
    final dotColor = tokens?.brand ?? const Color(0xFFD4621A);
    final borderColor =
        NavigationBarTheme.of(context).backgroundColor ??
        tokens?.surface ??
        theme.colorScheme.surface;

    return Semantics(
      label: hasUnread ? 'Notifications, unread updates' : 'Notifications',
      child: Stack(
        clipBehavior: Clip.none,
        children: [
          Icon(icon),
          if (hasUnread)
            Positioned(
              right: -2,
              top: -2,
              child: Container(
                key: const Key('notification_bell_unread_dot'),
                width: 9,
                height: 9,
                decoration: BoxDecoration(
                  color: dotColor,
                  shape: BoxShape.circle,
                  border: Border.all(color: borderColor, width: 1.5),
                ),
              ),
            ),
        ],
      ),
    );
  }
}
