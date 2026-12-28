import 'package:talentgraph/core/data/repositories.dart';
import 'package:talentgraph/core/domain/tg_models.dart';
import 'package:talentgraph/core/network/dio_client.dart';

class DioNotificationsRepository implements NotificationsRepository {
  DioNotificationsRepository(this._dioClient);

  final DioClient _dioClient;

  @override
  Future<List<NotificationItemModel>> listNotifications() async {
    final response = await _dioClient.authed.get<dynamic>(
      '/notifications',
      queryParameters: const {'page': 1, 'limit': 50},
    );

    final raw = response.data;
    final List<dynamic> list;
    if (raw is List) {
      list = raw;
    } else if (raw is Map<String, dynamic> && raw['data'] is List) {
      list = raw['data'] as List<dynamic>;
    } else {
      return const [];
    }

    final result = <NotificationItemModel>[];
    for (final item in list) {
      if (item is Map<String, dynamic>) {
        result.add(NotificationItemModel.fromJson(item));
      } else if (item is Map) {
        result.add(
          NotificationItemModel.fromJson(Map<String, dynamic>.from(item)),
        );
      }
    }
    return result;
  }

  @override
  Future<int> getUnreadCount() async {
    final response = await _dioClient.authed.get<dynamic>(
      '/notifications/unread-count',
    );
    final raw = response.data;
    dynamic value;
    if (raw is Map) {
      final data = raw['data'];
      if (data is Map && data['unreadCount'] != null) {
        value = data['unreadCount'];
      } else {
        value = raw['unreadCount'];
      }
    }
    if (value is int) return value < 0 ? 0 : value;
    if (value is num) {
      final parsed = value.toInt();
      return parsed < 0 ? 0 : parsed;
    }
    if (value is String) {
      final parsed = int.tryParse(value) ?? 0;
      return parsed < 0 ? 0 : parsed;
    }
    return 0;
  }

  @override
  Future<void> markRead(String id) async {
    await _dioClient.authed.patch<dynamic>('/notifications/$id/read');
  }

  @override
  Future<void> markAllRead() async {
    await _dioClient.authed.patch<dynamic>('/notifications/read-all');
  }

  @override
  Future<void> registerDeviceToken({
    required String token,
    required String platform,
  }) async {
    await _dioClient.authed.post<dynamic>(
      '/notifications/devices',
      data: {'token': token, 'platform': platform},
    );
  }

  @override
  Future<void> unregisterDeviceToken({required String token}) async {
    await _dioClient.authed.post<dynamic>(
      '/notifications/devices/unregister',
      data: {'token': token},
    );
  }
}