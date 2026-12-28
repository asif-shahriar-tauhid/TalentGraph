import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_riverpod/misc.dart' show Override;
import 'package:shared_preferences/shared_preferences.dart';
import 'package:talentgraph/app/router/app_router.dart';
import 'package:talentgraph/app/theme/app_theme.dart';
import 'package:talentgraph/app/theme/theme_controller.dart';
import 'package:talentgraph/core/config/app_config.dart';
import 'package:talentgraph/core/data/repositories.dart';
import 'package:talentgraph/core/network/dio_client.dart';
import 'package:talentgraph/features/assessments/presentation/assessments_providers.dart';
import 'package:talentgraph/features/auth/presentation/auth_controller.dart';
import 'package:talentgraph/features/auth/presentation/session_controller.dart';
import 'package:talentgraph/features/notifications/data/push_notification_service.dart';
import 'package:talentgraph/features/profile/presentation/candidate_profile_controller.dart';
import 'package:talentgraph/features/shell/data/dio_jobs_repository.dart';
import 'package:talentgraph/features/subscription/subscription_controller.dart';

/// Registers feature-owned cleanup and sign-in sync hooks without coupling auth
/// to feature internals.
SessionCleanupRegistry createAppSessionCleanupRegistry({
  Future<SharedPreferences> Function()? prefsLoader,
}) {
  final loadPrefs = prefsLoader ?? SharedPreferences.getInstance;
  final registry = SessionCleanupRegistry();

  registry.registerCleanup('bookmarks', (ref) async {
    final prefs = await loadPrefs();
    await prefs.remove(DioJobsRepository.bookmarksStorageKey);
    ref.invalidate(jobsListProvider);
    ref.invalidate(jobsPaginationProvider);
  });

  registry.registerCleanup('subscription', (ref) async {
    await ref.read(subscriptionControllerProvider.notifier).resetToFree();
    ref.invalidate(subscriptionControllerProvider);
  });

  registry.registerOnSignedIn('subscription', (ref, user) {
    ref.read(subscriptionControllerProvider.notifier).syncFromUser(user);
  });

  registry.registerCleanup('applications', (ref) {
    ref.invalidate(applicationsListProvider);
    ref.invalidate(appliedJobIdsProvider);
    ref.invalidate(applicationDetailProvider);
    ref.invalidate(candidateProfileCvUrlProvider);
  });

  registry.registerCleanup('assessments', (ref) {
    ref.invalidate(candidateAssessmentsProvider);
    ref.invalidate(candidateAttemptResultProvider);
  });

  registry.registerCleanup('profile', (ref) {
    ref.invalidate(candidateProfileProvider);
  });

  registry.registerOnSignedIn('push_notifications', (ref, user) {
    unawaited(
      ref.read(pushNotificationServiceProvider).syncTokenForSignedInUser(),
    );
  });

  registry.registerPreSignOut('push_notifications', (ref) async {
    await ref.read(pushNotificationServiceProvider).unregisterCurrentToken();
  });

  return registry;
}

List<Override> buildAppProviderOverrides({
  Future<SharedPreferences> Function()? prefsLoader,
}) {
  return [
    dioClientProvider.overrideWith(
      (ref) => ref.watch(authControllerProvider.notifier).dioClient,
    ),
    sessionCleanupRegistryProvider.overrideWithValue(
      createAppSessionCleanupRegistry(prefsLoader: prefsLoader),
    ),
  ];
}

Future<ProviderContainer> bootstrapAppContainer({
  List<Override> extraOverrides = const [],
  Future<SharedPreferences> Function()? prefsLoader,
}) async {
  final container = ProviderContainer(
    overrides: [
      ...buildAppProviderOverrides(prefsLoader: prefsLoader),
      ...extraOverrides,
    ],
  );
  // Start token lookup in parallel with theme initialization to reduce welcome flash.
  container.read(authControllerProvider);
  await container.read(themeControllerProvider.notifier).init();
  return container;
}

void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  AppConfig.logConfigInDebug();
  final container = await bootstrapAppContainer();

  try {
    await container.read(pushNotificationServiceProvider).init();
  } catch (e) {
    debugPrint('[Push] Initialization failed: $e');
  }

  runApp(
    UncontrolledProviderScope(
      container: container,
      child: const MyApp(),
    ),
  );
}

class MyApp extends ConsumerWidget {
  const MyApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final goRouter = ref.watch(goRouterProvider);
    final scaffoldMessengerKey = ref.watch(scaffoldMessengerKeyProvider);
    final themeMode = ref.watch(themeControllerProvider);

    return MaterialApp.router(
      scaffoldMessengerKey: scaffoldMessengerKey,
      routerConfig: goRouter,
      title: 'TalentGraph',
      theme: lightTheme,
      darkTheme: darkTheme,
      themeMode: themeMode,
      themeAnimationDuration: Duration.zero,
    );
  }
}