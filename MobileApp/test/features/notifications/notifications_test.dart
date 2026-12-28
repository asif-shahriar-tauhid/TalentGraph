import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:talentgraph/app/theme/app_theme.dart';
import 'package:talentgraph/core/data/repositories.dart';
import 'package:talentgraph/core/domain/tg_models.dart';
import 'package:talentgraph/features/auth/domain/auth_state.dart';
import 'package:talentgraph/features/auth/domain/user.dart';
import 'package:talentgraph/features/auth/presentation/auth_controller.dart';
import 'package:talentgraph/features/notifications/presentation/notifications_screen.dart';
import 'package:talentgraph/features/notifications/presentation/unread_notifications_controller.dart';
import 'package:talentgraph/shared/widgets/notification_bell_icon.dart';

class _TestAuthController extends AuthController {
  _TestAuthController(this._initial);
  final AuthState _initial;

  @override
  AuthState build() => _initial;
}

class _FakeNotificationsRepository implements NotificationsRepository {
  _FakeNotificationsRepository({
    this.shouldThrow = false,
    this.failMarkRead = false,
    this.failMarkAll = false,
    this.unreadCountOverride,
    List<NotificationItemModel>? items,
  }) : _items = items ?? [];

  bool shouldThrow;
  bool unreadShouldThrow = false;
  bool failMarkRead;
  bool failMarkAll;
  int? unreadCountOverride;
  List<NotificationItemModel> _items;
  final List<String> markedReadIds = [];
  int markAllCount = 0;

  @override
  Future<List<NotificationItemModel>> listNotifications() async {
    if (shouldThrow) throw Exception('boom');
    return List.of(_items);
  }

  @override
  Future<int> getUnreadCount() async {
    if (shouldThrow || unreadShouldThrow) throw Exception('boom');
    return unreadCountOverride ?? _items.where((n) => !n.isRead).length;
  }

  @override
  Future<void> markRead(String id) async {
    markedReadIds.add(id);
    if (failMarkRead) throw Exception('mark read failed');
    _items = _items.map((n) => n.id == id ? n.copyWith(isRead: true) : n).toList();
    if (unreadCountOverride != null && unreadCountOverride! > 0) {
      unreadCountOverride = unreadCountOverride! - 1;
    }
  }

  @override
  Future<void> markAllRead() async {
    markAllCount++;
    if (failMarkAll) throw Exception('mark all failed');
    _items = _items.map((n) => n.copyWith(isRead: true)).toList();
    if (unreadCountOverride != null) {
      unreadCountOverride = 0;
    }
  }

  @override
  Future<void> registerDeviceToken({
    required String token,
    required String platform,
  }) async {}

  @override
  Future<void> unregisterDeviceToken({required String token}) async {}
}

void main() {
  test('NotificationItemModel.fromJson parses backend payload cleanly', () {
    final model = NotificationItemModel.fromJson({
      'id': 'notif-101',
      'userId': 'user-1',
      'category': 'APPLICATION_STATUS',
      'title': 'Application Update: Staff Engineer',
      'message':
      'Your application to Acme Corp for Staff Engineer is now SHORTLISTED.',
      'targetUrl': '/candidate/applications',
      'isRead': false,
      'createdAt': '2026-12-06T10:00:00.000Z',
    });

    expect(model.id, 'notif-101');
    expect(model.category, 'APPLICATION_STATUS');
    expect(model.categoryLabel, 'Application Update');
    expect(model.title, 'Application Update: Staff Engineer');
    expect(model.message, contains('Acme Corp'));
    expect(model.targetUrl, '/candidate/applications');
    expect(model.isRead, isFalse);
  });

  testWidgets('NotificationsScreen renders backend items and marks read', (
      tester,
      ) async {
    final repo = _FakeNotificationsRepository(
      items: [
        NotificationItemModel(
          id: 'n1',
          category: 'ASSESSMENT_INVITE',
          title: 'Assessment Required: Backend Engineer',
          message: 'Your application to Aether Corp was received.',
          isRead: false,
          createdAt: DateTime.now().subtract(const Duration(minutes: 10)),
        ),
      ],
    );

    await tester.pumpWidget(
      ProviderScope(
        overrides: [notificationsRepositoryProvider.overrideWithValue(repo)],
        child: const MaterialApp(home: NotificationsScreen()),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('1 new'), findsOneWidget);
    expect(find.text('Assessment Invite'), findsOneWidget);
    expect(find.text('Assessment Required: Backend Engineer'), findsOneWidget);
    expect(find.text('Your application to Aether Corp was received.'), findsOneWidget);

    await tester.tap(find.text('Assessment Required: Backend Engineer'));
    await tester.pumpAndSettle();

    expect(repo.markedReadIds, ['n1']);
    expect(find.text('1 new'), findsNothing);
  });

  testWidgets('NotificationsScreen shows error and recovers on Retry', (
      tester,
      ) async {
    final repo = _FakeNotificationsRepository(shouldThrow: true);

    await tester.pumpWidget(
      ProviderScope(
        overrides: [notificationsRepositoryProvider.overrideWithValue(repo)],
        child: const MaterialApp(home: NotificationsScreen()),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Retry'), findsOneWidget);

    repo.shouldThrow = false;
    await tester.tap(find.text('Retry'));
    await tester.pumpAndSettle();

    expect(find.text('All caught up'), findsOneWidget);
  });

  test('UnreadNotificationsController loads, resets, mutates, and preserves on error', () async {
    const user = TalentGraphUser(
      id: 'cand-1',
      name: 'Candidate One',
      email: 'cand1@example.com',
      role: 'CANDIDATE',
      status: 'ACTIVE',
    );
    final repo = _FakeNotificationsRepository(unreadCountOverride: 7);
    final container = ProviderContainer(
      overrides: [
        notificationsRepositoryProvider.overrideWithValue(repo),
        authControllerProvider.overrideWith(
          () => _TestAuthController(const AuthSignedIn(user)),
        ),
      ],
    );
    addTearDown(container.dispose);

    // Initial read triggers microtask refresh.
    expect(container.read(unreadNotificationsProvider), 0);
    await Future<void>.delayed(Duration.zero);
    await Future<void>.delayed(Duration.zero);
    expect(container.read(unreadNotificationsProvider), 7);

    // Transient error preserves previous count.
    repo.unreadShouldThrow = true;
    await container.read(unreadNotificationsProvider.notifier).refresh();
    expect(container.read(unreadNotificationsProvider), 7);

    // Decrement / clear / restore.
    container.read(unreadNotificationsProvider.notifier).decrement();
    expect(container.read(unreadNotificationsProvider), 6);
    container.read(unreadNotificationsProvider.notifier).clear();
    expect(container.read(unreadNotificationsProvider), 0);
    container.read(unreadNotificationsProvider.notifier).restore(5);
    expect(container.read(unreadNotificationsProvider), 5);

    // Sign out resets to 0.
    container
        .read(authControllerProvider.notifier)
        .setStateForTesting(const AuthSignedOut());
    await Future<void>.delayed(Duration.zero);
    expect(container.read(unreadNotificationsProvider), 0);
  });

  testWidgets('NotificationBellIcon renders orange dot iff hasUnread is true', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: darkTheme,
        home: const Scaffold(
          body: NotificationBellIcon(
            icon: Icons.notifications_outlined,
            hasUnread: false,
          ),
        ),
      ),
    );
    expect(find.byKey(const Key('notification_bell_unread_dot')), findsNothing);
    expect(find.bySemanticsLabel('Notifications'), findsOneWidget);

    await tester.pumpWidget(
      MaterialApp(
        theme: darkTheme,
        home: const Scaffold(
          body: NotificationBellIcon(
            icon: Icons.notifications_outlined,
            hasUnread: true,
          ),
        ),
      ),
    );
    expect(
      find.byKey(const Key('notification_bell_unread_dot')),
      findsOneWidget,
    );
    expect(
      find.bySemanticsLabel('Notifications, unread updates'),
      findsOneWidget,
    );
  });

  testWidgets(
    'NotificationsScreen shows header dot, tracks server unread count, and rolls back on error',
    (tester) async {
      final repo = _FakeNotificationsRepository(
        unreadCountOverride: 65,
        failMarkRead: true,
        failMarkAll: true,
        items: [
          NotificationItemModel(
            id: 'n1',
            category: 'APPLICATION_STATUS',
            title: 'Shortlisted for Staff Engineer',
            message: 'You moved forward.',
            isRead: false,
            createdAt: DateTime.now().subtract(const Duration(minutes: 5)),
          ),
        ],
      );

      final container = ProviderContainer(
        overrides: [notificationsRepositoryProvider.overrideWithValue(repo)],
      );
      addTearDown(container.dispose);

      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: container,
          child: MaterialApp(
            theme: darkTheme,
            home: const NotificationsScreen(),
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Uses server count (65) instead of local list length (1).
      expect(find.text('65 new'), findsOneWidget);
      expect(
        find.byKey(const Key('notifications_header_unread_dot')),
        findsOneWidget,
      );
      expect(container.read(unreadNotificationsProvider), 65);

      // Failed mark-read rolls back both header count and provider.
      await tester.tap(find.text('Shortlisted for Staff Engineer'));
      await tester.pumpAndSettle();
      expect(find.text('65 new'), findsOneWidget);
      expect(container.read(unreadNotificationsProvider), 65);

      // Failed mark-all-read rolls back both header count and provider.
      await tester.tap(find.text('Mark all read'));
      await tester.pumpAndSettle();
      expect(find.text('65 new'), findsOneWidget);
      expect(container.read(unreadNotificationsProvider), 65);

      // Succeeding mark-all-read clears count and hides orange dot.
      repo.failMarkAll = false;
      await tester.tap(find.text('Mark all read'));
      await tester.pumpAndSettle();
      expect(find.text('65 new'), findsNothing);
      expect(
        find.byKey(const Key('notifications_header_unread_dot')),
        findsNothing,
      );
      expect(container.read(unreadNotificationsProvider), 0);
    },
  );
}