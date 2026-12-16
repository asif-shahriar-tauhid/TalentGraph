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
    final profile = map['candidateProfile'];
    final Object? rawTier =
        profile is Map
            ? profile['subscriptionTier']
            : map['subscriptionTier'];
    final planStr = rawTier is String ? rawTier.trim().toUpperCase() : '';
    final plan =
        planStr == 'PREMIUM' ? SubscriptionPlan.premium : SubscriptionPlan.free;

    return TalentGraphUser(
      id: _safeString(map['id']),
      name: _safeString(map['name']),
      email: _safeString(map['email']),
      role: _safeString(map['role']),
      status: _safeString(map['status']),
      imageUrl: _safeNullableString(map['imageUrl']),
      subscriptionPlan: plan,
    );
  }

  static String _safeString(Object? value) => value is String ? value : '';

  static String? _safeNullableString(Object? value) =>
      value is String ? value : null;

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
