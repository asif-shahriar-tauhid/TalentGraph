import 'package:flutter_test/flutter_test.dart';
import 'package:talentgraph/features/auth/domain/user.dart';
import 'package:talentgraph/features/profile/domain/candidate_profile_models.dart';

void main() {
  group('CandidateEducationItem', () {
    test('fromMap trims values and handles optional fields', () {
      final item = CandidateEducationItem.fromMap({
        'institution': '  BUET  ',
        'degree': '  BSc  ',
        'fieldOfStudy': '  CSE  ',
        'startDate': ' 2019 ',
        'endDate': '   ',
        'current': true,
        'description': ' Systems track ',
      });

      expect(item.institution, 'BUET');
      expect(item.degree, 'BSc');
      expect(item.fieldOfStudy, 'CSE');
      expect(item.startDate, '2019');
      expect(item.endDate, isNull);
      expect(item.current, isTrue);
      expect(item.description, 'Systems track');
    });

    test('toJson omits blank optional fields and preserves populated ones', () {
      const minimal = CandidateEducationItem(
        institution: '  MIT  ',
        degree: '   ',
        description: '',
      );
      expect(minimal.toJson(), {'institution': 'MIT'});

      const full = CandidateEducationItem(
        institution: 'University of Example',
        degree: 'MSc',
        fieldOfStudy: 'CS',
        startDate: '2020',
        endDate: '2022',
        current: false,
        description: 'Distributed systems research',
      );
      expect(full.toJson(), {
        'institution': 'University of Example',
        'degree': 'MSc',
        'fieldOfStudy': 'CS',
        'startDate': '2020',
        'endDate': '2022',
        'current': false,
        'description': 'Distributed systems research',
      });
    });

    test('copyWith allows clearing nullable fields', () {
      const item = CandidateEducationItem(
        institution: 'BUET',
        degree: 'BSc',
        current: true,
      );
      final cleared = item.copyWith(degree: null, current: null);
      expect(cleared.degree, isNull);
      expect(cleared.current, isNull);
      expect(cleared.institution, 'BUET');
    });
  });

  group('CandidateProfileModel', () {
    test('fromMap parses fields, trims blanks, skips malformed entries, preserves unknown links', () {
      final model = CandidateProfileModel.fromMap({
        'id': ' cand-1 ',
        'userId': ' user-1 ',
        'name': '  Alice Dev  ',
        'email': ' alice@example.com ',
        'imageUrl': '   ',
        'headline': '  Backend Engineer  ',
        'cvUrl': ' https://cdn.example.com/cv.pdf ',
        'subscriptionTier': ' premium ',
        'education': [
          {
            'institution': 'DU',
            'degree': 'BSc',
            'startDate': '2018',
            'current': false,
          },
          'malformed-entry',
          42,
        ],
        'links': {
          'github': ' https://github.com/alice ',
          'scholar': ' https://scholar.google.com/alice ',
          'empty': '   ',
          'badType': 123,
          '': 'https://ignored.example.com',
        },
      });

      expect(model.id, 'cand-1');
      expect(model.userId, 'user-1');
      expect(model.name, 'Alice Dev');
      expect(model.email, 'alice@example.com');
      expect(model.imageUrl, isNull);
      expect(model.hasImage, isFalse);
      expect(model.headline, 'Backend Engineer');
      expect(model.cvUrl, 'https://cdn.example.com/cv.pdf');
      expect(model.subscriptionPlan, SubscriptionPlan.premium);
      expect(model.education, hasLength(1));
      expect(model.education.first.institution, 'DU');
      expect(model.education.first.startDate, '2018');
      expect(model.education.first.current, isFalse);
      expect(model.links, {
        'github': 'https://github.com/alice',
        'scholar': 'https://scholar.google.com/alice',
      });
      expect(model.githubUrl, 'https://github.com/alice');
      expect(model.linkedinUrl, isNull);
      expect(model.portfolioUrl, isNull);
    });

    test('equality, hashCode, and copyWith clearing imageUrl/cvUrl work', () {
      final a = CandidateProfileModel(
        id: '1',
        userId: 'u1',
        name: 'Alice',
        email: 'a@example.com',
        imageUrl: 'https://cdn.example.com/a.jpg',
        cvUrl: 'https://cdn.example.com/cv.pdf',
        links: const {'github': 'https://github.com/a'},
        education: const [CandidateEducationItem(institution: 'DU')],
      );
      final b = CandidateProfileModel(
        id: '1',
        userId: 'u1',
        name: 'Alice',
        email: 'a@example.com',
        imageUrl: 'https://cdn.example.com/a.jpg',
        cvUrl: 'https://cdn.example.com/cv.pdf',
        links: const {'github': 'https://github.com/a'},
        education: const [CandidateEducationItem(institution: 'DU')],
      );

      expect(a, equals(b));
      expect(a.hashCode, equals(b.hashCode));

      final cleared = a.copyWith(imageUrl: null, cvUrl: null);
      expect(cleared.imageUrl, isNull);
      expect(cleared.hasImage, isFalse);
      expect(cleared.cvUrl, isNull);
      expect(cleared, isNot(equals(a)));
    });
  });

  group('CandidateProfileValidator', () {
    test('validateName enforces 2..60 character boundaries after trim', () {
      expect(CandidateProfileValidator.validateName(''), isNotNull);
      expect(CandidateProfileValidator.validateName(' '), isNotNull);
      expect(CandidateProfileValidator.validateName('A'), isNotNull);
      expect(CandidateProfileValidator.validateName('  A  '), isNotNull);
      expect(CandidateProfileValidator.validateName('Al'), isNull);
      expect(CandidateProfileValidator.validateName('A' * 60), isNull);
      expect(CandidateProfileValidator.validateName('A' * 61), isNotNull);
      expect(
        CandidateProfileValidator.validateName('  ${'A' * 60}  '),
        isNull,
      );
    });

    test('validateHeadline enforces <= 250 characters', () {
      expect(CandidateProfileValidator.validateHeadline(''), isNull);
      expect(CandidateProfileValidator.validateHeadline('A' * 250), isNull);
      expect(CandidateProfileValidator.validateHeadline('A' * 251), isNotNull);
    });

    test('validateEducationItem and validateEducationList enforce limits', () {
      expect(
        CandidateProfileValidator.validateEducationItem(
          const CandidateEducationItem(institution: '   '),
        ),
        isNotNull,
      );
      expect(
        CandidateProfileValidator.validateEducationItem(
          CandidateEducationItem(institution: 'A' * 201),
        ),
        isNotNull,
      );
      expect(
        CandidateProfileValidator.validateEducationItem(
          CandidateEducationItem(institution: 'DU', degree: 'B' * 151),
        ),
        isNotNull,
      );
      expect(
        CandidateProfileValidator.validateEducationItem(
          CandidateEducationItem(institution: 'DU', fieldOfStudy: 'C' * 151),
        ),
        isNotNull,
      );
      expect(
        CandidateProfileValidator.validateEducationItem(
          CandidateEducationItem(institution: 'DU', startDate: '2' * 51),
        ),
        isNotNull,
      );
      expect(
        CandidateProfileValidator.validateEducationItem(
          CandidateEducationItem(institution: 'DU', endDate: '2' * 51),
        ),
        isNotNull,
      );
      expect(
        CandidateProfileValidator.validateEducationItem(
          CandidateEducationItem(institution: 'DU', description: 'D' * 1001),
        ),
        isNotNull,
      );

      final thirty = List.generate(
        30,
        (i) => CandidateEducationItem(institution: 'Uni $i'),
      );
      expect(CandidateProfileValidator.validateEducationList(thirty), isNull);

      final thirtyOne = [
        ...thirty,
        const CandidateEducationItem(institution: 'Uni 30'),
      ];
      expect(
        CandidateProfileValidator.validateEducationList(thirtyOne),
        isNotNull,
      );
    });

    test('validateLinkUrl and validateLinks enforce schemes, host, length, and count', () {
      expect(CandidateProfileValidator.validateLinkUrl(''), isNull);
      expect(CandidateProfileValidator.validateLinkUrl('   '), isNull);
      expect(
        CandidateProfileValidator.validateLinkUrl('http://example.com'),
        isNull,
      );
      expect(
        CandidateProfileValidator.validateLinkUrl('https://github.com/dev'),
        isNull,
      );
      expect(
        CandidateProfileValidator.validateLinkUrl('javascript:alert(1)'),
        isNotNull,
      );
      expect(
        CandidateProfileValidator.validateLinkUrl('ftp://example.com/file'),
        isNotNull,
      );
      expect(
        CandidateProfileValidator.validateLinkUrl('github.com/dev'),
        isNotNull,
      );
      expect(CandidateProfileValidator.validateLinkUrl('https://'), isNotNull);
      expect(
        CandidateProfileValidator.validateLinkUrl(
          'https://example.com/${'a' * 500}',
        ),
        isNotNull,
      );

      final tooManyLinks = {
        for (var i = 0; i < 21; i++) 'k$i': 'https://example.com/$i',
      };
      expect(CandidateProfileValidator.validateLinks(tooManyLinks), isNotNull);
    });

    test('mergeLinks updates known keys, removes cleared keys, preserves unknown server keys', () {
      final merged = CandidateProfileValidator.mergeLinks(
        remoteLinks: const {
          'github': 'https://github.com/old',
          'linkedin': 'https://linkedin.com/in/old',
          'scholar': 'https://scholar.google.com/u1',
        },
        editedKnownLinks: const {
          'github': '  https://github.com/new  ',
          'linkedin': '   ',
          'portfolio': 'https://alice.dev',
        },
      );

      expect(merged, {
        'github': 'https://github.com/new',
        'scholar': 'https://scholar.google.com/u1',
        'portfolio': 'https://alice.dev',
      });
    });

    test('validateAvatarFile enforces extension, path fallback, and 5 MB max size', () {
      for (final name in ['a.jpg', 'b.JPEG', 'c.Png', 'd.webp']) {
        expect(
          CandidateProfileValidator.validateAvatarFile(
            fileName: name,
            fileSizeBytes: CandidateProfileLimits.maxAvatarBytes,
          ),
          isNull,
          reason: '$name should be accepted',
        );
      }

      for (final name in ['a.gif', 'b.svg', 'c.pdf', 'noext']) {
        expect(
          CandidateProfileValidator.validateAvatarFile(fileName: name),
          isNotNull,
          reason: '$name should be rejected',
        );
      }

      expect(
        CandidateProfileValidator.validateAvatarFile(
          fileName: 'picked_photo',
          filePath: '/tmp/picked_photo.webp',
        ),
        isNull,
      );

      expect(
        CandidateProfileValidator.validateAvatarFile(
          fileName: 'big.png',
          fileSizeBytes: CandidateProfileLimits.maxAvatarBytes + 1,
        ),
        isNotNull,
      );
    });
  });

  group('CandidateProfileException.fromErrorBody', () {
    test('extracts fieldErrors and promotes first errorSource when message is Validation Error', () {
      final ex = CandidateProfileException.fromErrorBody(
        {
          'message': 'Validation Error',
          'errorSources': [
            {'path': 'links.github', 'message': 'Invalid GitHub URL'},
            {'path': 'headline', 'message': 'Too long'},
          ],
        },
        statusCode: 400,
        fallbackMessage: 'Fallback',
      );

      expect(ex.statusCode, 400);
      expect(ex.message, 'Invalid GitHub URL');
      expect(ex.fieldErrors, {
        'links.github': 'Invalid GitHub URL',
        'headline': 'Too long',
      });
    });

    test('handles string and null error bodies', () {
      final fromString = CandidateProfileException.fromErrorBody(
        '  Bad request  ',
        statusCode: 400,
        fallbackMessage: 'Fallback',
      );
      expect(fromString.message, 'Bad request');

      final fromNull = CandidateProfileException.fromErrorBody(
        null,
        statusCode: 500,
        fallbackMessage: 'Fallback',
      );
      expect(fromNull.message, 'Fallback');
    });
  });
}
