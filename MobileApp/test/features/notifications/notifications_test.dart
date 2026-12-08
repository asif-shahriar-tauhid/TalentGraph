import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:talentgraph/core/data/repositories.dart';
import 'package:talentgraph/core/domain/tg_models.dart';
import 'package:talentgraph/features/notifications/presentation/notifications_screen.dart';

class _FakeNotificationsRepository implements NotificationsRepository {
  _FakeNotificationsRepository({this.shouldThrow = false, List<NotificationItemModel>? items})
      : _items = items ?? [];

  bool shouldThrow;
  List<NotificationItemModel> _items;
  final List<String> markedReadIds = [];
  int markAllCount = 0;

  @override
  Future<List<NotificationItemModel>> listNotifications() async {
    if (shouldThrow) throw Exception('boom');
    return List.of(_items);
  }

  @override
  Future<void> markRead(String id) async {
    markedReadIds.add(id);
    _items = _items.map((n) => n.id == id ? n.copyWith(isRead: true) : n).toList();
  }

  @override
  Future<void> markAllRead() async {
    markAllCount++;
    _items = _items.map((n) => n.copyWith(isRead: true)).toList();
  }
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
}