enum SubscriptionPlan { free, premium }

class TalentGraphUser {
  const TalentGraphUser({
    required this.id,
    required this.name,
    required this.email,
    required this.role,
    required this.status,
    this.imageUrl,
    this.subscriptionPlan = SubscriptionPlan.free,
  });

  factory TalentGraphUser.fromMap(Map<String, dynamic> map) {
    final planStr = (map['subscriptionTier'] as String? ?? 'FREE').toUpperCase();
    final plan = planStr == 'PREMIUM' ? SubscriptionPlan.premium : SubscriptionPlan.free;

    return TalentGraphUser(
      id: map['id'] as String,
      name: map['name'] as String? ?? '',
      email: map['email'] as String? ?? '',
      role: map['role'] as String? ?? '',
      status: map['status'] as String? ?? '',
      imageUrl: map['imageUrl'] as String?,
      subscriptionPlan: plan,
    );
  }

  final String id;
  final String name;
  final String email;
  final String role;
  final String status;
  final String? imageUrl;
  final SubscriptionPlan subscriptionPlan;

  bool get isCandidate => role == 'CANDIDATE';
  bool get isActive => status == 'ACTIVE';
  bool get isPremium => subscriptionPlan == SubscriptionPlan.premium;

  String get planLabel => isPremium ? 'PREMIUM' : 'FREE';
}
