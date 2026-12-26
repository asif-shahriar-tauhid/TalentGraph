import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:talentgraph/core/data/repositories.dart';
import 'package:talentgraph/features/auth/domain/auth_state.dart';
import 'package:talentgraph/features/auth/presentation/auth_controller.dart';

class UnreadNotificationsController extends Notifier<int> {
  @override
  int build() {
    final userId = ref.watch(
      authControllerProvider.select((s) => s is AuthSignedIn ? s.user.id : null),
    );
    if (userId == null) {
      return 0;
    }
    Future.microtask(refresh);
    return 0;
  }

  Future<void> refresh() async {
    if (ref.read(authControllerProvider) is! AuthSignedIn) {
      return;
    }
    try {
      final count = await ref
          .read(notificationsRepositoryProvider)
          .getUnreadCount();
      if (!ref.mounted) return;
      state = count < 0 ? 0 : count;
    } catch (_) {
      // Preserve previous count on transient network or server errors.
    }
  }

  void setCount(int count) {
    state = count < 0 ? 0 : count;
  }

  void decrement() {
    state = state > 0 ? state - 1 : 0;
  }

  void clear() {
    state = 0;
  }

  void restore(int count) {
    state = count < 0 ? 0 : count;
  }
}

final unreadNotificationsProvider =
    NotifierProvider<UnreadNotificationsController, int>(
      UnreadNotificationsController.new,
    );
