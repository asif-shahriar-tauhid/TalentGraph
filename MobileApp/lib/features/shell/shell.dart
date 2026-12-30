import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:talentgraph/core/data/repositories.dart';
import 'package:talentgraph/features/assessments/presentation/assessment_center_screen.dart';
import 'package:talentgraph/features/auth/domain/auth_state.dart';
import 'package:talentgraph/features/auth/presentation/auth_controller.dart';
import 'package:talentgraph/features/notifications/presentation/notifications_screen.dart';
import 'package:talentgraph/features/notifications/presentation/unread_notifications_controller.dart';
import 'package:talentgraph/features/shell/jobs_discovery_screen.dart';
import 'package:talentgraph/shared/widgets/notification_bell_icon.dart';
import 'package:talentgraph/shared/widgets/tg_app_bar.dart';

class ShellScreen extends ConsumerStatefulWidget {
  const ShellScreen({super.key, required this.tabIndex});

  final int tabIndex;

  @override
  ConsumerState<ShellScreen> createState() => _ShellScreenState();
}

class _ShellScreenState extends ConsumerState<ShellScreen>
    with WidgetsBindingObserver {
  static const MethodChannel _lifecycleChannel = MethodChannel(
    'com.groupf.talentgraph/app_lifecycle',
  );

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      if (ref.read(authControllerProvider) is! AuthSignedIn) return;
      ref.read(unreadNotificationsProvider.notifier).refresh();
      ref.read(jobsListProvider.notifier).refreshIfStale();
      ref.read(applicationsListProvider.notifier).refreshIfStale();
    }
  }

  @override
  Widget build(BuildContext context) {
    final tabIndex = widget.tabIndex;
    final hasUnread = ref.watch(unreadNotificationsProvider) > 0;

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) async {
        if (didPop) return;
        if (tabIndex != 0) {
          context.go('/jobs');
          return;
        }
        try {
          await _lifecycleChannel.invokeMethod('moveTaskToBack');
        } on MissingPluginException {
          // Channel unavailable (e.g. widget tests) — ignore.
        }
      },
      child: Scaffold(
        appBar: const TgAppBar(),
        body: IndexedStack(
          index: tabIndex,
          children: const [
            RepaintBoundary(child: JobsDiscoveryScreen()),
            RepaintBoundary(child: AssessmentCenterScreen()),
            RepaintBoundary(child: NotificationsScreen()),
          ],
        ),
        bottomNavigationBar: NavigationBar(
          selectedIndex: tabIndex,
          onDestinationSelected: (index) {
            ref.read(unreadNotificationsProvider.notifier).refresh();
            if (index == 0) {
              ref.read(jobsListProvider.notifier).refreshIfStale();
            }
            final routes = ['/jobs', '/assessments', '/notifications'];
            context.go(routes[index]);
          },
          destinations: [
            const NavigationDestination(
              icon: Icon(Icons.work_outline),
              selectedIcon: Icon(Icons.work),
              label: 'Jobs',
            ),
            const NavigationDestination(
              icon: Icon(Icons.assignment_outlined),
              selectedIcon: Icon(Icons.assignment),
              label: 'Assessments',
            ),
            NavigationDestination(
              icon: NotificationBellIcon(
                icon: Icons.notifications_outlined,
                hasUnread: hasUnread,
              ),
              selectedIcon: NotificationBellIcon(
                icon: Icons.notifications,
                hasUnread: hasUnread,
              ),
              label: 'Notifications',
            ),
          ],
        ),
      ),
    );
  }
}
