import 'package:flutter_test/flutter_test.dart';
import 'package:talentgraph/features/auth/domain/user.dart';

void main() {
  group('TalentGraphUser.fromMap subscriptionTier & BVA', () {
    Map<String, dynamic> baseUser({Object? candidateProfile, Object? topTier}) => {
      'id': 'u1',
      'name': 'Candidate',
      'email': 'c@example.com',
      'role': 'CANDIDATE',
      'status': 'ACTIVE',
      if (candidateProfile != _absent) 'candidateProfile': candidateProfile,
      if (topTier != _absent) 'subscriptionTier': topTier,
    };

    test('parses candidateProfile.subscriptionTier PREMIUM (case/whitespace insensitive)', () {
      for (final raw in ['PREMIUM', 'premium', ' Premium ']) {
        final user = TalentGraphUser.fromMap(
          baseUser(candidateProfile: {'subscriptionTier': raw}),
        );
        expect(user.subscriptionPlan, SubscriptionPlan.premium);
        expect(user.isPremium, isTrue);
        expect(user.planLabel, 'PREMIUM');
      }
    });

    test('candidateProfile.subscriptionTier takes precedence over top-level subscriptionTier', () {
      final user = TalentGraphUser.fromMap(
        baseUser(
          candidateProfile: {'subscriptionTier': 'FREE'},
          topTier: 'PREMIUM',
        ),
      );
      expect(user.subscriptionPlan, SubscriptionPlan.free);
      expect(user.isPremium, isFalse);

      final user2 = TalentGraphUser.fromMap(
        baseUser(
          candidateProfile: {'subscriptionTier': 'PREMIUM'},
          topTier: 'FREE',
        ),
      );
      expect(user2.subscriptionPlan, SubscriptionPlan.premium);
      expect(user2.isPremium, isTrue);
    });

    test('missing, unknown, null, empty, or wrong-type subscriptionTier defaults to Free', () {
      final invalidTiers = <Object?>[
        null,
        '',
        '   ',
        'FREE',
        'free',
        'PRO',
        'ENTERPRISE',
        123,
        1.5,
        true,
        <String>[],
        <String, dynamic>{},
      ];

      for (final tier in invalidTiers) {
        final user = TalentGraphUser.fromMap(
          baseUser(candidateProfile: {'subscriptionTier': tier}),
        );
        expect(
          user.subscriptionPlan,
          SubscriptionPlan.free,
          reason: 'tier=$tier should map to Free',
        );
      }

      // Missing key inside candidateProfile
      expect(
        TalentGraphUser.fromMap(baseUser(candidateProfile: <String, dynamic>{}))
            .subscriptionPlan,
        SubscriptionPlan.free,
      );
    });

    test('null, missing, or wrong-type candidateProfile defaults to Free without throwing', () {
      for (final profile in <Object?>[null, 123, 3.14, true, 'PREMIUM', <dynamic>[]]) {
        final user = TalentGraphUser.fromMap(baseUser(candidateProfile: profile));
        expect(user.subscriptionPlan, SubscriptionPlan.free);
      }

      // Missing candidateProfile falls back to top-level subscriptionTier if valid
      expect(
        TalentGraphUser.fromMap(baseUser(topTier: 'PREMIUM')).subscriptionPlan,
        SubscriptionPlan.premium,
      );
      expect(
        TalentGraphUser.fromMap(baseUser()).subscriptionPlan,
        SubscriptionPlan.free,
      );
    });

    test('BVA: null, missing, empty, wrong-type, unicode, and huge user fields never throw', () {
      final huge = 'A' * 10000;
      final unicode = 'রহিত 🚀 — José';

      // Empty map (all fields missing)
      final emptyUser = TalentGraphUser.fromMap(const {});
      expect(emptyUser.id, '');
      expect(emptyUser.name, '');
      expect(emptyUser.email, '');
      expect(emptyUser.role, '');
      expect(emptyUser.status, '');
      expect(emptyUser.imageUrl, isNull);
      expect(emptyUser.subscriptionPlan, SubscriptionPlan.free);

      // All fields null
      final nullUser = TalentGraphUser.fromMap({
        'id': null,
        'name': null,
        'email': null,
        'role': null,
        'status': null,
        'imageUrl': null,
        'candidateProfile': null,
      });
      expect(nullUser.id, '');
      expect(nullUser.name, '');
      expect(nullUser.email, '');
      expect(nullUser.role, '');
      expect(nullUser.status, '');
      expect(nullUser.imageUrl, isNull);

      // Wrong types for every field
      final wrongTypesUser = TalentGraphUser.fromMap({
        'id': 42,
        'name': true,
        'email': 3.14,
        'role': ['CANDIDATE'],
        'status': {'value': 'ACTIVE'},
        'imageUrl': 999,
      });
      expect(wrongTypesUser.id, '');
      expect(wrongTypesUser.name, '');
      expect(wrongTypesUser.email, '');
      expect(wrongTypesUser.role, '');
      expect(wrongTypesUser.status, '');
      expect(wrongTypesUser.imageUrl, isNull);

      // Unicode and huge strings
      final unicodeUser = TalentGraphUser.fromMap({
        'id': unicode,
        'name': huge,
        'email': 'u@example.com',
        'role': 'CANDIDATE',
        'status': 'ACTIVE',
        'imageUrl': 'https://example.com/avatar.png',
      });
      expect(unicodeUser.id, unicode);
      expect(unicodeUser.name.length, 10000);
      expect(unicodeUser.isCandidate, isTrue);
      expect(unicodeUser.isActive, isTrue);
    });
  });
}

const Object _absent = Object();
