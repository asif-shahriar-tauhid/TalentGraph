import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:talentgraph/app/router/app_router.dart';
import 'package:talentgraph/app/theme/app_theme.dart';
import 'package:talentgraph/core/data/repositories.dart';
import 'package:talentgraph/features/auth/domain/auth_state.dart';
import 'package:talentgraph/features/auth/domain/user.dart';
import 'package:talentgraph/features/auth/presentation/auth_controller.dart';
import 'package:talentgraph/features/profile/domain/candidate_profile_models.dart';
import 'package:talentgraph/features/profile/presentation/candidate_profile_controller.dart';
import 'package:talentgraph/features/profile/presentation/edit_candidate_profile_screen.dart';
import 'package:talentgraph/shared/widgets/state_banner.dart';
import 'package:talentgraph/shared/widgets/tg_app_bar.dart';

class _TestAuthController extends AuthController {
  _TestAuthController(this._initial);
  final AuthState _initial;

  @override
  AuthState build() => _initial;
}

class _FakeProfileRepo implements CandidateProfileRepository {
  _FakeProfileRepo(this.profile);

  CandidateProfileModel profile;
  Object? getError;
  CandidateProfileException? updateProfileError;
  Completer<String>? nameCompleter;
  Completer<String>? uploadCompleter;
  int getCalls = 0;
  int updateNameCalls = 0;
  int updateProfileCalls = 0;
  int uploadCalls = 0;
  int deleteCalls = 0;
  Map<String, String>? lastLinks;
  List<CandidateEducationItem>? lastEducation;

  @override
  Future<CandidateProfileModel> getProfile() async {
    getCalls++;
    final err = getError;
    if (err != null) throw err;
    return profile;
  }

  @override
  Future<CandidateProfileModel> updateCandidateProfile({
    String? headline,
    List<CandidateEducationItem>? education,
    Map<String, String>? links,
  }) async {
    updateProfileCalls++;
    lastLinks = links;
    lastEducation = education;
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
    final completer = nameCompleter;
    if (completer != null) return completer.future;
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
  const testUser = TalentGraphUser(
    id: 'u1',
    name: 'Alex Chen',
    email: 'alex@example.com',
    role: 'CANDIDATE',
    status: 'ACTIVE',
  );

  CandidateProfileModel baseProfile({
    String? imageUrl,
    List<CandidateEducationItem>? education,
  }) => CandidateProfileModel(
    id: 'cand-1',
    userId: 'u1',
    name: 'Alex Chen',
    email: 'alex@example.com',
    imageUrl: imageUrl,
    headline: 'Distributed systems engineer',
    education:
        education ??
        const [
          CandidateEducationItem(
            institution: 'University of Example',
            degree: 'BSc',
            fieldOfStudy: 'CS',
            startDate: '2018',
            endDate: '2022',
            current: false,
            description: 'Systems focus',
          ),
        ],
    links: const {
      'github': 'https://github.com/alex',
      'scholar': 'https://scholar.google.com/alex',
    },
  );

  Future<ProviderContainer> pumpScreen(
    WidgetTester tester,
    _FakeProfileRepo repo, {
    ThemeData? theme,
    AvatarImagePicker? picker,
    Size surfaceSize = const Size(412, 915),
    double textScale = 1.0,
  }) async {
    tester.view.physicalSize = surfaceSize;
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    final container = ProviderContainer(
      overrides: [
        candidateProfileRepositoryProvider.overrideWithValue(repo),
        authControllerProvider.overrideWith(
          () => _TestAuthController(const AuthSignedIn(testUser)),
        ),
        if (picker != null) avatarImagePickerProvider.overrideWithValue(picker),
      ],
    );
    addTearDown(container.dispose);

    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: MaterialApp(
          theme: theme ?? darkTheme,
          home: MediaQuery(
            data: MediaQueryData(textScaler: TextScaler.linear(textScale)),
            child: const EditCandidateProfileScreen(),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    return container;
  }

  Finder fieldByLabel(String label) =>
      find.widgetWithText(TextFormField, label);

  testWidgets('shows StateBanner error on initial load failure and retries cleanly', (
    tester,
  ) async {
    final repo = _FakeProfileRepo(baseProfile())
      ..getError = CandidateProfileException('Failed to fetch profile.');

    await pumpScreen(tester, repo);

    expect(find.byType(StateBanner), findsOneWidget);
    expect(find.text('Failed to fetch profile.'), findsOneWidget);
    expect(find.text('Retry'), findsOneWidget);

    final callsBeforeRetry = repo.getCalls;
    repo.getError = null;
    await tester.tap(find.text('Retry'));
    await tester.pumpAndSettle();

    expect(find.text('Basic Info'), findsOneWidget);
    expect(find.text('Alex Chen'), findsOneWidget);
    expect(repo.getCalls, callsBeforeRetry + 1);
  });

  testWidgets('hides Remove when no image, shows read-only email, no nested avatar in AppBar', (
    tester,
  ) async {
    final repo = _FakeProfileRepo(baseProfile(imageUrl: null));
    await pumpScreen(tester, repo);

    expect(find.byType(ProfileAvatarButton), findsNothing);
    expect(find.text('Change Photo'), findsOneWidget);
    expect(find.text('Remove'), findsNothing);

    final emailField = tester.widget<TextField>(
      find.descendant(
        of: fieldByLabel('Account Email'),
        matching: find.byType(TextField),
      ),
    );
    expect(emailField.readOnly, isTrue);
  });

  testWidgets('validates name bounds, headline length, and URL schemes', (
    tester,
  ) async {
    final repo = _FakeProfileRepo(baseProfile());
    await pumpScreen(tester, repo);

    await tester.enterText(fieldByLabel('Full Name'), 'A');
    await tester.enterText(fieldByLabel('Professional Headline'), 'H' * 251);
    await tester.enterText(fieldByLabel('GitHub URL'), 'javascript:alert(1)');

    final saveBtn = find.text('Save Changes');
    await tester.ensureVisible(saveBtn);
    await tester.tap(saveBtn);
    await tester.pumpAndSettle();

    expect(find.text('Name must be at least 2 characters.'), findsOneWidget);
    expect(
      find.text('Headline cannot exceed 250 characters.'),
      findsOneWidget,
    );
    expect(
      find.text('Link must be a valid http:// or https:// URL.'),
      findsOneWidget,
    );
    expect(repo.updateNameCalls, 0);
    expect(repo.updateProfileCalls, 0);

    await tester.enterText(fieldByLabel('Full Name'), 'N' * 61);
    await tester.ensureVisible(saveBtn);
    await tester.tap(saveBtn);
    await tester.pumpAndSettle();
    expect(find.text('Name cannot exceed 60 characters.'), findsOneWidget);
  });

  testWidgets('adds/removes education, preserves optional fields & unknown links on save', (
    tester,
  ) async {
    final repo = _FakeProfileRepo(baseProfile());
    await pumpScreen(tester, repo);

    expect(find.byTooltip('Remove University of Example'), findsOneWidget);

    await tester.ensureVisible(fieldByLabel('Institution'));
    await tester.enterText(fieldByLabel('Institution'), 'BUET');
    await tester.enterText(fieldByLabel('Degree (optional)'), 'MSc');
    await tester.ensureVisible(find.text('Add Education').last);
    await tester.tap(find.widgetWithText(OutlinedButton, 'Add Education'));
    await tester.pumpAndSettle();

    expect(find.text('2/30'), findsOneWidget);
    expect(find.byTooltip('Remove BUET'), findsOneWidget);

    await tester.ensureVisible(fieldByLabel('GitHub URL'));
    await tester.enterText(
      fieldByLabel('GitHub URL'),
      'https://github.com/alex-updated',
    );

    final saveBtn = find.text('Save Changes');
    await tester.ensureVisible(saveBtn);
    await tester.tap(saveBtn);
    await tester.pumpAndSettle();

    expect(repo.lastLinks, {
      'github': 'https://github.com/alex-updated',
      'scholar': 'https://scholar.google.com/alex',
    });
    expect(repo.lastEducation, hasLength(2));
    expect(repo.lastEducation?.first.startDate, '2018');
    expect(repo.lastEducation?.first.description, 'Systems focus');
    expect(repo.lastEducation?.last.institution, 'BUET');
    expect(find.text('Profile updated successfully.'), findsOneWidget);
  });

  testWidgets('disables Add Education at 30-entry cap with clear message', (
    tester,
  ) async {
    final thirty = List.generate(
      30,
      (i) => CandidateEducationItem(institution: 'Uni $i'),
    );
    final repo = _FakeProfileRepo(baseProfile(education: thirty));
    await pumpScreen(tester, repo);

    expect(find.text('30/30'), findsOneWidget);
    expect(
      find.text(
        'Maximum of 30 education entries reached. Remove an entry to add another.',
      ),
      findsOneWidget,
    );
    final addButton = tester.widget<OutlinedButton>(
      find.widgetWithText(OutlinedButton, 'Add Education'),
    );
    expect(addButton.onPressed, isNull);
  });

  testWidgets('in-flight save disables buttons and prevents double-submit', (
    tester,
  ) async {
    final completer = Completer<String>();
    final repo = _FakeProfileRepo(baseProfile())..nameCompleter = completer;
    await pumpScreen(tester, repo);

    await tester.enterText(fieldByLabel('Full Name'), 'Alex New');
    final saveBtn = find.text('Save Changes');
    await tester.ensureVisible(saveBtn);
    await tester.tap(saveBtn);
    await tester.pump();

    expect(find.text('Saving...'), findsOneWidget);
    expect(repo.updateNameCalls, 1);

    await tester.tap(find.text('Saving...'), warnIfMissed: false);
    await tester.pump();
    expect(repo.updateNameCalls, 1);

    completer.complete('Alex New');
    await tester.pumpAndSettle();
    expect(find.text('Profile updated successfully.'), findsOneWidget);
  });

  testWidgets('partial save failure keeps unsaved edits and shows warning banner', (
    tester,
  ) async {
    final repo = _FakeProfileRepo(baseProfile())
      ..updateProfileError = CandidateProfileException(
        'Validation failed on server',
        statusCode: 500,
      );
    await pumpScreen(tester, repo);

    await tester.enterText(fieldByLabel('Full Name'), 'Alex Saved');
    await tester.enterText(
      fieldByLabel('Professional Headline'),
      'Keep This Headline',
    );
    final saveBtn = find.text('Save Changes');
    await tester.ensureVisible(saveBtn);
    await tester.tap(saveBtn);
    await tester.pumpAndSettle();

    expect(
      find.textContaining('Your name was saved, but other profile details'),
      findsOneWidget,
    );
    expect(find.text('Keep This Headline'), findsOneWidget);
  });

  testWidgets('avatar upload and remove update buttons cleanly', (tester) async {
    final repo = _FakeProfileRepo(baseProfile(imageUrl: null));
    await pumpScreen(
      tester,
      repo,
      picker:
          () async => const PickedAvatarFile(
            path: '/tmp/avatar.png',
            name: 'avatar.png',
            sizeBytes: 1024,
          ),
    );

    await tester.tap(find.text('Change Photo'));
    await tester.pumpAndSettle();

    expect(repo.uploadCalls, 1);
    expect(find.text('Remove'), findsOneWidget);
    expect(find.text('Profile photo updated.'), findsOneWidget);

    await tester.tap(find.text('Remove'));
    await tester.pumpAndSettle();

    expect(repo.deleteCalls, 1);
    expect(find.text('Remove'), findsNothing);
    expect(find.text('Profile photo removed.'), findsOneWidget);
  });

  testWidgets('blocks save when education draft has unadded text and keeps draft intact', (
    tester,
  ) async {
    final repo = _FakeProfileRepo(baseProfile());
    await pumpScreen(tester, repo);

    await tester.ensureVisible(fieldByLabel('Institution'));
    await tester.enterText(fieldByLabel('Institution'), 'Unadded University');
    await tester.pump();

    final saveBtn = find.text('Save Changes');
    await tester.ensureVisible(saveBtn);
    await tester.tap(saveBtn);
    await tester.pumpAndSettle();

    expect(repo.updateProfileCalls, 0);
    expect(repo.updateNameCalls, 0);
    expect(
      find.text(
        'You have an unadded education entry. Tap "Add Education" or clear its fields before saving.',
      ),
      findsOneWidget,
    );
    expect(
      find.text(
        'Tap "Add Education" to include this entry, or clear the fields before saving.',
      ),
      findsOneWidget,
    );
    expect(find.text('Unadded University'), findsOneWidget);
  });

  testWidgets('dirty guard prompts on unsaved field edit and unadded education draft', (
    tester,
  ) async {
    final repo = _FakeProfileRepo(baseProfile());
    await pumpScreen(tester, repo);

    await tester.ensureVisible(fieldByLabel('Institution'));
    await tester.enterText(fieldByLabel('Institution'), 'Unsaved Uni');
    await tester.pump();

    await tester.tap(find.byTooltip('Back'));
    await tester.pumpAndSettle();

    expect(find.text('Discard unsaved changes?'), findsOneWidget);
    expect(find.text('Keep editing'), findsOneWidget);
    expect(find.text('Discard'), findsOneWidget);

    await tester.tap(find.text('Keep editing'));
    await tester.pumpAndSettle();
    expect(find.text('Unsaved Uni'), findsOneWidget);
  });

  testWidgets('renders without overflow at 360px width and 1.4x text scale in light and dark themes', (
    tester,
  ) async {
    for (final theme in [lightTheme, darkTheme]) {
      final repo = _FakeProfileRepo(
        baseProfile(imageUrl: 'https://cdn.example.com/a.jpg'),
      );
      await pumpScreen(
        tester,
        repo,
        theme: theme,
        surfaceSize: const Size(360, 720),
        textScale: 1.4,
      );
      expect(tester.takeException(), isNull);
    }
  });

  testWidgets('AccountSheet shows Edit Profile above Applied Jobs and reflects saved updates immediately', (
    tester,
  ) async {
    final repo = _FakeProfileRepo(baseProfile());
    final container = ProviderContainer(
      overrides: [
        useMockApiProvider.overrideWithValue(true),
        candidateProfileRepositoryProvider.overrideWithValue(repo),
        authControllerProvider.overrideWith(
          () => _TestAuthController(const AuthSignedIn(testUser)),
        ),
      ],
    );
    addTearDown(container.dispose);

    final router = container.read(goRouterProvider);
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: MaterialApp.router(
          routerConfig: router,
          theme: lightTheme,
          darkTheme: darkTheme,
          themeMode: ThemeMode.dark,
        ),
      ),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.byTooltip('Account'));
    await tester.pumpAndSettle();

    final editPos = tester.getTopLeft(find.text('Edit Profile'));
    final appliedPos = tester.getTopLeft(find.text('Applied Jobs'));
    expect(editPos.dy, lessThan(appliedPos.dy));

    await tester.tap(find.text('Edit Profile'));
    await tester.pumpAndSettle();

    expect(find.byType(EditCandidateProfileScreen), findsOneWidget);
    await tester.enterText(fieldByLabel('Full Name'), 'Zara Khan');
    final saveBtn = find.text('Save Changes');
    await tester.ensureVisible(saveBtn);
    await tester.tap(saveBtn);
    await tester.pumpAndSettle();

    await tester.tap(find.byTooltip('Back'));
    await tester.pumpAndSettle();

    // TgAppBar avatar initial updates immediately to 'Z'.
    expect(
      find.descendant(
        of: find.byType(ProfileAvatarButton),
        matching: find.text('Z'),
      ),
      findsOneWidget,
    );

    await tester.tap(find.byTooltip('Account'));
    await tester.pumpAndSettle();
    expect(find.text('Zara Khan'), findsOneWidget);
  });
}
