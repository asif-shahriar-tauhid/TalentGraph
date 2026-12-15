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
  Future<void> markRead(String id) async {
    await _dioClient.authed.patch<dynamic>('/notifications/$id/read');
  }

  @override
  Future<void> markAllRead() async {
    await _dioClient.authed.patch<dynamic>('/notifications/read-all');
  }
}