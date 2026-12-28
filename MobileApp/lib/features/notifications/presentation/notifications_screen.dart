import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:talentgraph/core/data/repositories.dart';
import 'package:talentgraph/core/domain/tg_models.dart';
import 'package:talentgraph/features/applications/presentation/talent_graph_palette.dart';
import 'package:talentgraph/features/notifications/data/push_notification_service.dart';
import 'package:talentgraph/features/notifications/presentation/unread_notifications_controller.dart';

class NotificationsScreen extends ConsumerStatefulWidget {
  const NotificationsScreen({super.key});

  @override
  ConsumerState<NotificationsScreen> createState() =>
      _NotificationsScreenState();
}

class _NotificationsScreenState extends ConsumerState<NotificationsScreen> {
  List<NotificationItemModel> _items = [];
  int _serverUnreadCount = 0;
  bool _loading = true;
  bool _markingAll = false;
  String? _error;

  String _timeAgo(DateTime d) {
    final diff = DateTime.now().difference(d);
    if (diff.isNegative || diff.inMinutes < 1) return 'Just now';
    if (diff.inMinutes < 60) return '${diff.inMinutes}m ago';
    if (diff.inHours < 24) return '${diff.inHours}h ago';
    return '${diff.inDays}d ago';
  }

  bool _isToday(DateTime d) {
    final now = DateTime.now();
    return d.year == now.year && d.month == now.month && d.day == now.day;
  }

  String _errorMessage(Object error) {
    if (error is DioException) {
      switch (error.type) {
        case DioExceptionType.connectionTimeout:
        case DioExceptionType.sendTimeout:
        case DioExceptionType.receiveTimeout:
        case DioExceptionType.connectionError:
          return 'Unable to connect. Check your internet and try again.';
        case DioExceptionType.badResponse:
          final code = error.response?.statusCode;
          if (code == 401) return 'Session expired. Please sign in again.';
          return 'Could not load notifications right now.';
        default:
          return 'Could not load notifications right now.';
      }
    }
    return 'Could not load notifications right now.';
  }

  IconData _iconForCategory(String category) {
    if (category.contains('ASSESSMENT')) return Icons.event_note_outlined;
    if (category.contains('INTERVIEW')) return Icons.mail_outline_rounded;
    if (category == 'APPLICATION_STATUS') return Icons.assignment_turned_in_outlined;
    if (category == 'APPLICATION') return Icons.work_outline_rounded;
    return Icons.notifications_none_rounded;
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final repo = ref.read(notificationsRepositoryProvider);
      final results = await Future.wait([
        repo.listNotifications(),
        repo.getUnreadCount(),
      ]);
      final models = results[0] as List<NotificationItemModel>;
      final rawUnread = results[1] as int;
      final serverUnread = rawUnread < 0 ? 0 : rawUnread;
      if (!mounted) return;
      setState(() {
        _items = models;
        _serverUnreadCount = serverUnread;
        _loading = false;
      });
      ref.read(unreadNotificationsProvider.notifier).setCount(serverUnread);
    } catch (e, st) {
      debugPrint('NOTIF ERROR: $e');
      if (e is DioException) {
        debugPrint('NOTIF URL: ${e.requestOptions.uri}');
        debugPrint('NOTIF STATUS: ${e.response?.statusCode}');
        debugPrint('NOTIF BODY: ${e.response?.data}');
      }
      debugPrint('$st');
      if (!mounted) return;
      setState(() {
        _error = _errorMessage(e);
        _loading = false;
      });
    }
  }

  @override
  void initState() {
    super.initState();
    _load();
  }

  int get _unreadCount => _serverUnreadCount;

  Future<void> _markAllRead() async {
    if (_markingAll || _unreadCount == 0) return;
    final previous = _items;
    final previousUnread = _serverUnreadCount;
    setState(() {
      _markingAll = true;
      _items = _items.map((i) => i.copyWith(isRead: true)).toList();
      _serverUnreadCount = 0;
    });
    ref.read(unreadNotificationsProvider.notifier).clear();
    try {
      final repo = ref.read(notificationsRepositoryProvider);
      await repo.markAllRead();
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _items = previous;
        _serverUnreadCount = previousUnread;
      });
      ref.read(unreadNotificationsProvider.notifier).restore(previousUnread);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(_errorMessage(e))),
      );
    } finally {
      if (mounted) {
        setState(() => _markingAll = false);
      }
    }
  }

  Future<void> _markRead(String id) async {
    final targetIndex = _items.indexWhere((i) => i.id == id);
    final wasUnread = targetIndex >= 0 && !_items[targetIndex].isRead;
    final previous = _items;
    final previousUnread = _serverUnreadCount;
    setState(() {
      _items =
          _items
              .map((i) => i.id == id ? i.copyWith(isRead: true) : i)
              .toList();
      if (wasUnread && _serverUnreadCount > 0) {
        _serverUnreadCount -= 1;
      }
    });
    if (wasUnread) {
      ref.read(unreadNotificationsProvider.notifier).decrement();
    }
    try {
      final repo = ref.read(notificationsRepositoryProvider);
      await repo.markRead(id);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _items = previous;
        _serverUnreadCount = previousUnread;
      });
      ref.read(unreadNotificationsProvider.notifier).restore(previousUnread);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(_errorMessage(e))),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    ref.listen<int>(notificationsRefreshTickProvider, (prev, next) {
      if (prev != null && next != prev && !_loading) {
        _load();
      }
    });
    ref.listen<int>(unreadNotificationsProvider, (prev, next) {
      // Compare against _serverUnreadCount so _load()'s own setCount() doesn't re-trigger.
      if (prev != null && next > _serverUnreadCount && !_loading) {
        _load();
      }
    });

    final palette = TalentGraphPalette.of(context);
    final todayItems = _items.where((i) => _isToday(i.createdAt)).toList();
    final earlierItems = _items.where((i) => !_isToday(i.createdAt)).toList();

    return Scaffold(
      backgroundColor: palette.background,
      body: SafeArea(
        child: RefreshIndicator(
          onRefresh: _load,
          child: SingleChildScrollView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.fromLTRB(16, 16, 16, 24),
            child: Align(
              alignment: Alignment.topCenter,
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 720),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Row(
                            children: [
                              Flexible(
                                child: Stack(
                                  clipBehavior: Clip.none,
                                  children: [
                                    Text(
                                      'Notifications',
                                      overflow: TextOverflow.ellipsis,
                                      style: TextStyle(
                                        color: palette.textPrimary,
                                        fontSize: 24,
                                        fontWeight: FontWeight.w700,
                                      ),
                                    ),
                                    if (_unreadCount > 0)
                                      Positioned(
                                        right: -10,
                                        top: 0,
                                        child: Container(
                                          key: const Key(
                                            'notifications_header_unread_dot',
                                          ),
                                          width: 9,
                                          height: 9,
                                          decoration: BoxDecoration(
                                            color: palette.accent,
                                            shape: BoxShape.circle,
                                          ),
                                        ),
                                      ),
                                  ],
                                ),
                              ),
                              if (_unreadCount > 0) ...[
                                const SizedBox(width: 16),
                                Container(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 8,
                                    vertical: 2,
                                  ),
                                  decoration: BoxDecoration(
                                    color: palette.accent,
                                    borderRadius: BorderRadius.circular(999),
                                  ),
                                  child: Text(
                                    '$_unreadCount new',
                                    style: const TextStyle(
                                      color: Color(0xFF111827),
                                      fontSize: 12,
                                      fontWeight: FontWeight.w700,
                                    ),
                                  ),
                                ),
                              ],
                            ],
                          ),
                        ),
                        const SizedBox(width: 8),
                        TextButton.icon(
                          onPressed:
                          (_unreadCount == 0 || _markingAll)
                              ? null
                              : _markAllRead,
                          icon: Icon(
                            Icons.done_all_rounded,
                            size: 16,
                            color:
                            (_unreadCount == 0 || _markingAll)
                                ? palette.textMuted
                                : palette.accentSoftText,
                          ),
                          label: Text(
                            'Mark all read',
                            style: TextStyle(
                              color:
                              (_unreadCount == 0 || _markingAll)
                                  ? palette.textMuted
                                  : palette.accentSoftText,
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 16),
                    if (_loading)
                      Padding(
                        padding: const EdgeInsets.symmetric(vertical: 48),
                        child: Center(
                          child: CircularProgressIndicator(
                            color: palette.accent,
                          ),
                        ),
                      )
                    else if (_error != null)
                      Padding(
                        padding: const EdgeInsets.symmetric(vertical: 48),
                        child: Center(
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Text(
                                _error!,
                                textAlign: TextAlign.center,
                                style: TextStyle(color: palette.textMuted),
                              ),
                              const SizedBox(height: 12),
                              OutlinedButton(
                                onPressed: _load,
                                child: const Text('Retry'),
                              ),
                            ],
                          ),
                        ),
                      )
                    else if (_items.isEmpty)
                        Padding(
                          padding: const EdgeInsets.symmetric(vertical: 48),
                          child: Center(
                            child: Text(
                              'All caught up',
                              style: TextStyle(color: palette.textMuted),
                            ),
                          ),
                        )
                      else ...[
                          ..._section(palette, 'TODAY', todayItems),
                          ..._section(palette, 'EARLIER', earlierItems),
                        ],
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  List<Widget> _section(
      TalentGraphPalette palette,
      String title,
      List<NotificationItemModel> items,
      ) {
    if (items.isEmpty) return const [];
    return [
      Padding(
        padding: const EdgeInsets.only(bottom: 8, top: 4),
        child: Text(
          title,
          style: TextStyle(
            color: palette.textMuted,
            fontSize: 11.5,
            fontWeight: FontWeight.w700,
            letterSpacing: 0.8,
          ),
        ),
      ),
      ...items.map((it) => _card(palette, it)),
    ];
  }

  Widget _card(TalentGraphPalette palette, NotificationItemModel it) {
    final unread = !it.isRead;
    return GestureDetector(
      onTap: () {
        if (unread) _markRead(it.id);
      },
      child: Container(
        margin: const EdgeInsets.only(bottom: 10),
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: palette.surface,
          border: Border.all(color: palette.subtleBorder),
          borderRadius: BorderRadius.circular(14),
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Container(
              width: 36,
              height: 36,
              decoration: BoxDecoration(
                color: palette.surfaceElevated,
                border: Border.all(color: palette.border),
                borderRadius: BorderRadius.circular(9),
              ),
              child: Icon(
                _iconForCategory(it.category),
                color: unread ? palette.accentSoftText : palette.textSecondary,
                size: 18,
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Flexible(
                        child: Text(
                          it.categoryLabel,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            color:
                            unread
                                ? palette.accentSoftText
                                : palette.textMuted,
                            fontSize: 12.5,
                            fontWeight: FontWeight.w500,
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Text(
                        _timeAgo(it.createdAt),
                        style: TextStyle(
                          color: palette.textMuted,
                          fontSize: 12,
                        ),
                      ),
                      if (unread) ...[
                        const SizedBox(width: 6),
                        Container(
                          width: 7,
                          height: 7,
                          decoration: BoxDecoration(
                            color: palette.accent,
                            shape: BoxShape.circle,
                          ),
                        ),
                      ],
                    ],
                  ),
                  const SizedBox(height: 4),
                  Text(
                    it.title,
                    style: TextStyle(
                      color: palette.textPrimary,
                      fontSize: 15.5,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  if (it.message.isNotEmpty) ...[
                    const SizedBox(height: 4),
                    Text(
                      it.message,
                      style: TextStyle(
                        color: palette.textMuted,
                        fontSize: 13,
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}