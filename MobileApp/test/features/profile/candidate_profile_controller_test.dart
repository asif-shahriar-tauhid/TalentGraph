import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:talentgraph/core/data/repositories.dart';
import 'package:talentgraph/features/auth/domain/auth_state.dart';
import 'package:talentgraph/features/auth/domain/user.dart';
import 'package:talentgraph/features/auth/presentation/auth_controller.dart';
import 'package:talentgraph/features/auth/presentation/session_controller.dart';
import 'package:talentgraph/features/profile/domain/candidate_profile_models.dart';
import 'package:talentgraph/features/profile/presentation/candidate_profile_controller.dart';

class _TestAuthController extends AuthController {
  _TestAuthController(this._initial);
  final AuthState _initial;

  @override
  AuthState build() => _initial;
}

class _FakeProfileRepo implements CandidateProfileRepository {
  _FakeProfileRepo(this.profile);

  CandidateProfileModel profile;
  int getCalls = 0;
  int updateNameCalls = 0;
  int updateProfileCalls = 0;
  int uploadCalls = 0;
  int deleteCalls = 0;
  Map<String, String>? lastSentLinks;
  List<CandidateEducationItem>? lastSentEducation;
  CandidateProfileException? updateProfileError;
  Completer<String>? uploadCompleter;

  @override
  Future<CandidateProfileModel> getProfile() async {
    getCalls++;
    return profile;
  }

  @override
  Future<CandidateProfileModel> updateCandidateProfile({
    String? headline,
    List<CandidateEducationItem>? education,
    Map<String, String>? links,
  }) async {
    updateProfileCalls++;
    lastSentLinks = links;
    lastSentEducation = education;
    final err = updateProfileError;
    if (err != null) throw err;
    profile = profile.copyWith(
      headline: headline?.trim() ?? profile.headline,
      education: education ?? profile.education,
      links: links ?? profile.links,
    );
    return profile;
  }

  @override
  Future<String> updateUserName(String name) async {
    updateNameCalls++;
    final trimmed = name.trim();
    profile = profile.copyWith(name: trimmed);
    return trimmed;
  }

  @override
  Future<String> uploadProfileImage({
    required String filePath,
    String? fileName,
  }) async {
    uploadCalls++;
    final completer = uploadCompleter;
    if (completer != null) return completer.future;
    final url = 'https://cdn.example.com/$fileName';
    profile = profile.copyWith(imageUrl: url);
    return url;
  }

  @override
  Future<void> deleteProfileImage() async {
    deleteCalls++;
    profile = profile.copyWith(imageUrl: null);
  }
}

void main() {
  const initialUser = TalentGraphUser(
    id: 'u1',
    name: 'Alex Chen',
    email: 'alex@example.com',
    role: 'CANDIDATE',
    status: 'ACTIVE',
    imageUrl: 'https://cdn.example.com/old.jpg',
  );

  CandidateProfileModel makeProfile() => CandidateProfileModel(
    id: 'cand-1',
    userId: 'u1',
    name: 'Alex Chen',
    email: 'alex@example.com',
    imageUrl: 'https://cdn.example.com/old.jpg',
    headline: 'Distributed systems engineer',
    education: const [
      CandidateEducationItem(
        institution: 'DU',
        degree: 'BSc',
        startDate: '2018',
        current: false,
        description: 'Thesis',
      ),
    ],
    links: const {
      'github': 'https://github.com/alex',
      'scholar': 'https://scholar.google.com/alex',
    },
  );

  ProviderContainer makeContainer(
    _FakeProfileRepo repo, {
    AvatarImagePicker? picker,
  }) {
    final container = ProviderContainer(
      overrides: [
        candidateProfileRepositoryProvider.overrideWithValue(repo),
        authControllerProvider.overrideWith(
          () => _TestAuthController(const AuthSignedIn(initialUser)),
        ),
        if (picker != null) avatarImagePickerProvider.overrideWithValue(picker),
      ],
    );
    addTearDown(container.dispose);
    return container;
  }

  test('loads initial profile and refresh syncs auth user', () async {
    final repo = _FakeProfileRepo(makeProfile());
    final container = makeContainer(repo);

    final loaded = await container.read(candidateProfileProvider.future);
    expect(loaded.name, 'Alex Chen');
    expect(repo.getCalls, 1);

    repo.profile = repo.profile.copyWith(name: 'Alex Updated', imageUrl: null);
    await container.read(candidateProfileProvider.notifier).refresh();

    expect(container.read(candidateProfileProvider).value?.name, 'Alex Updated');
    final auth = container.read(authControllerProvider) as AuthSignedIn;
    expect(auth.user.name, 'Alex Updated');
    expect(auth.user.imageUrl, isNull);
  });

  test('saveProfile skips repo calls when nothing changed', () async {
    final repo = _FakeProfileRepo(makeProfile());
    final container = makeContainer(repo);
    final loaded = await container.read(candidateProfileProvider.future);

    await container
        .read(candidateProfileProvider.notifier)
        .saveProfile(
          name: '  ${loaded.name}  ',
          headline: '  ${loaded.headline}  ',
          education: loaded.education,
          editedLinks: const {'github': 'https://github.com/alex'},
        );

    expect(repo.updateNameCalls, 0);
    expect(repo.updateProfileCalls, 0);
  });

  test('saveProfile name-only updates user name and authControllerProvider', () async {
    final repo = _FakeProfileRepo(makeProfile());
    final container = makeContainer(repo);
    await container.read(candidateProfileProvider.future);

    await container
        .read(candidateProfileProvider.notifier)
        .saveProfile(name: '  New Name  ');

    expect(repo.updateNameCalls, 1);
    expect(repo.updateProfileCalls, 0);
    final auth = container.read(authControllerProvider) as AuthSignedIn;
    expect(auth.user.name, 'New Name');
    expect(container.read(candidateProfileProvider).value?.name, 'New Name');
  });

  test('saveProfile preserves unknown links and optional education fields', () async {
    final repo = _FakeProfileRepo(makeProfile());
    final container = makeContainer(repo);
    final initial = await container.read(candidateProfileProvider.future);

    await container
        .read(candidateProfileProvider.notifier)
        .saveProfile(
          headline: 'Staff Engineer',
          education: [
            ...initial.education,
            const CandidateEducationItem(institution: 'MIT'),
          ],
          editedLinks: const {
            'github': 'https://github.com/alex-staff',
            'linkedin': 'https://linkedin.com/in/alex',
            'portfolio': '',
          },
        );

    expect(repo.updateNameCalls, 0);
    expect(repo.updateProfileCalls, 1);
    expect(repo.lastSentLinks, {
      'github': 'https://github.com/alex-staff',
      'linkedin': 'https://linkedin.com/in/alex',
      'scholar': 'https://scholar.google.com/alex',
    });
    expect(repo.lastSentEducation?.first.startDate, '2018');
    expect(repo.lastSentEducation?.first.description, 'Thesis');
    expect(repo.lastSentEducation?.last.institution, 'MIT');
  });

  test('saveProfile handles partial save failure with nameAlreadySaved', () async {
    final repo = _FakeProfileRepo(makeProfile())
      ..updateProfileError = CandidateProfileException(
        'Server error',
        statusCode: 500,
      );
    final container = makeContainer(repo);
    await container.read(candidateProfileProvider.future);

    await expectLater(
      () => container
          .read(candidateProfileProvider.notifier)
          .saveProfile(name: 'Partial Name', headline: 'New Headline'),
      throwsA(
        isA<CandidateProfileException>()
            .having((e) => e.nameAlreadySaved, 'nameAlreadySaved', isTrue)
            .having((e) => e.message, 'message', 'Server error'),
      ),
    );

    expect(container.read(candidateProfileProvider).value?.name, 'Partial Name');
    final auth = container.read(authControllerProvider) as AuthSignedIn;
    expect(auth.user.name, 'Partial Name');
  });

  test('saveProfile validates inputs before calling repo', () async {
    final repo = _FakeProfileRepo(makeProfile());
    final container = makeContainer(repo);
    await container.read(candidateProfileProvider.future);

    await expectLater(
      () => container
          .read(candidateProfileProvider.notifier)
          .saveProfile(name: 'X'),
      throwsA(isA<CandidateProfileException>()),
    );
    await expectLater(
      () => container
          .read(candidateProfileProvider.notifier)
          .saveProfile(headline: 'H' * 251),
      throwsA(isA<CandidateProfileException>()),
    );
    await expectLater(
      () => container
          .read(candidateProfileProvider.notifier)
          .saveProfile(editedLinks: const {'github': 'ftp://bad.example.com'}),
      throwsA(isA<CandidateProfileException>()),
    );
    await expectLater(
      () => container
          .read(candidateProfileProvider.notifier)
          .saveProfile(
            education: List.generate(
              31,
              (i) => CandidateEducationItem(institution: 'U$i'),
            ),
          ),
      throwsA(isA<CandidateProfileException>()),
    );
    expect(repo.updateNameCalls, 0);
    expect(repo.updateProfileCalls, 0);
  });

  test('pickAndUploadAvatar handles cancel, validation, success, and deleteAvatar clears auth image', () async {
    final repo = _FakeProfileRepo(makeProfile());
    final container = makeContainer(repo, picker: () async => null);
    await container.read(candidateProfileProvider.future);

    final cancelled = await container
        .read(candidateProfileProvider.notifier)
        .pickAndUploadAvatar();
    expect(cancelled, isNull);
    expect(repo.uploadCalls, 0);

    await expectLater(
      () => container
          .read(candidateProfileProvider.notifier)
          .uploadAvatarFile(
            const PickedAvatarFile(
              path: '/tmp/bad.gif',
              name: 'bad.gif',
              sizeBytes: 100,
            ),
          ),
      throwsA(isA<CandidateProfileException>()),
    );
    expect(repo.uploadCalls, 0);

    final url = await container
        .read(candidateProfileProvider.notifier)
        .uploadAvatarFile(
          const PickedAvatarFile(
            path: '/tmp/new.png',
            name: 'new.png',
            sizeBytes: 1024,
          ),
        );
    expect(url, 'https://cdn.example.com/new.png');
    expect(
      (container.read(authControllerProvider) as AuthSignedIn).user.imageUrl,
      'https://cdn.example.com/new.png',
    );
    expect(
      container.read(candidateProfileProvider).value?.imageUrl,
      'https://cdn.example.com/new.png',
    );

    await container.read(candidateProfileProvider.notifier).deleteAvatar();
    expect(repo.deleteCalls, 1);
    expect(
      (container.read(authControllerProvider) as AuthSignedIn).user.imageUrl,
      isNull,
    );
    expect(container.read(candidateProfileProvider).value?.imageUrl, isNull);
  });

  test('stale session epoch discards in-flight avatar upload', () async {
    final completer = Completer<String>();
    final repo = _FakeProfileRepo(makeProfile())..uploadCompleter = completer;
    final container = makeContainer(repo);
    await container.read(candidateProfileProvider.future);

    final uploadFuture = container
        .read(candidateProfileProvider.notifier)
        .uploadAvatarFile(
          const PickedAvatarFile(
            path: '/tmp/new.jpg',
            name: 'new.jpg',
            sizeBytes: 100,
          ),
        );

    container.read(sessionControllerProvider.notifier).beginSession(initialUser);
    completer.complete('https://cdn.example.com/stale.jpg');
    await uploadFuture;

    expect(
      container.read(candidateProfileProvider).value?.imageUrl,
      'https://cdn.example.com/old.jpg',
    );
    expect(
      (container.read(authControllerProvider) as AuthSignedIn).user.imageUrl,
      'https://cdn.example.com/old.jpg',
    );
  });
}
