import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:talentgraph/features/auth/domain/user.dart';

class SubscriptionState {
  const SubscriptionState({
    required this.isPremium,
  });

  final bool isPremium;

  SubscriptionState copyWith({bool? isPremium}) {
    return SubscriptionState(
      isPremium: isPremium ?? this.isPremium,
    );
  }
}

class SubscriptionController extends Notifier<SubscriptionState> {
  @override
  SubscriptionState build() {
    // In mock mode, start with FREE plan
    // In production, this would be synced from backend
    return const SubscriptionState(isPremium: false);
  }

  /// Upgrade to Premium (mock bKash payment success)
  Future<void> upgradeToPremium() async {
    state = state.copyWith(isPremium: true);
  }

  /// Reset to Free (demo/testing only)
  Future<void> resetToFree() async {
    state = state.copyWith(isPremium: false);
  }

  /// Sync subscription state from backend user profile
  void syncFromUser(TalentGraphUser user) {
    state = state.copyWith(isPremium: user.isPremium);
  }
}

final subscriptionControllerProvider =
    NotifierProvider<SubscriptionController, SubscriptionState>(
  SubscriptionController.new,
);