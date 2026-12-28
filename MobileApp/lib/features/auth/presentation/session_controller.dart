import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:talentgraph/features/auth/domain/user.dart';
import 'package:talentgraph/features/auth/presentation/auth_controller.dart';

typedef SessionCleanupHook = FutureOr<void> Function(Ref ref);
typedef SessionSignedInHook = void Function(Ref ref, TalentGraphUser user);

/// Registry where feature modules register their own sign-out cleanup and
/// sign-in sync callbacks so auth never imports feature internals.
class SessionCleanupRegistry {
  final Map<String, SessionCleanupHook> _preSignOut = {};
  final Map<String, SessionCleanupHook> _cleanups = {};
  final Map<String, SessionSignedInHook> _onSignedIn = {};

  void registerPreSignOut(String id, SessionCleanupHook hook) {
    _preSignOut[id] = hook;
  }

  void unregisterPreSignOut(String id) {
    _preSignOut.remove(id);
  }

  void registerCleanup(String id, SessionCleanupHook hook) {
    _cleanups[id] = hook;
  }

  void unregisterCleanup(String id) {
    _cleanups.remove(id);
  }

  void registerOnSignedIn(String id, SessionSignedInHook hook) {
    _onSignedIn[id] = hook;
  }

  void unregisterOnSignedIn(String id) {
    _onSignedIn.remove(id);
  }

  Future<void> runPreSignOut(Ref ref) async {
    for (final hook in _preSignOut.values.toList()) {
      try {
        await hook(ref);
      } catch (e) {
        debugPrint('SessionCleanupRegistry pre-sign-out error: ${e.runtimeType}');
      }
    }
  }

  Future<void> runCleanups(Ref ref) async {
    for (final hook in _cleanups.values.toList()) {
      try {
        await hook(ref);
      } catch (e) {
        debugPrint('SessionCleanupRegistry cleanup error: ${e.runtimeType}');
      }
    }
  }

  void runOnSignedIn(Ref ref, TalentGraphUser user) {
    for (final hook in _onSignedIn.values.toList()) {
      try {
        hook(ref, user);
      } catch (e) {
        debugPrint('SessionCleanupRegistry sign-in hook error: ${e.runtimeType}');
      }
    }
  }
}

final sessionCleanupRegistryProvider = Provider<SessionCleanupRegistry>((ref) {
  return SessionCleanupRegistry();
});

final sessionControllerProvider = NotifierProvider<SessionController, int>(
  SessionController.new,
);

/// Single owner of session lifecycle transitions (session epoch & sign-out).
class SessionController extends Notifier<int> {
  Future<void>? _activeSignOut;

  @override
  int build() => 0;

  /// Advances the session epoch and notifies registered feature sign-in hooks.
  int beginSession(TalentGraphUser user) {
    state = state + 1;
    ref.read(authControllerProvider.notifier).dioClient.advanceSession();
    ref.read(sessionCleanupRegistryProvider).runOnSignedIn(ref, user);
    return state;
  }

  /// Signs out the current session:
  /// 1. Advances session epoch so any in-flight responses for the old session
  ///    are discarded.
  /// 2. Best-effort server logout sending refreshToken via plain client.
  /// 3. Clears local tokens even if offline.
  /// 4. Transitions auth state to signed out before cleanup invalidations run.
  /// 5. Runs all registered feature cleanup hooks (bookmarks, premium, caches).
  Future<void> signOut({String? notice, bool revokeOnServer = true}) {
    final existing = _activeSignOut;
    if (existing != null) {
      return existing;
    }

    final future = _performSignOut(
      notice: notice,
      revokeOnServer: revokeOnServer,
    );
    _activeSignOut = future;
    return future.whenComplete(() {
      if (identical(_activeSignOut, future)) {
        _activeSignOut = null;
      }
    });
  }

  Future<void> _performSignOut({
    String? notice,
    required bool revokeOnServer,
  }) async {
    // Run pre-sign-out hooks before advancing session or clearing JWTs so
    // authenticated unregister calls (e.g. FCM device token) still have a Bearer token.
    await ref.read(sessionCleanupRegistryProvider).runPreSignOut(ref);

    state = state + 1;
    final auth = ref.read(authControllerProvider.notifier);
    auth.dioClient.advanceSession();

    if (revokeOnServer) {
      await auth.revokeSessionOnServer();
    }

    await auth.clearLocalSessionTokens();
    auth.markSignedOut(notice: notice);
    await ref.read(sessionCleanupRegistryProvider).runCleanups(ref);
  }
}
