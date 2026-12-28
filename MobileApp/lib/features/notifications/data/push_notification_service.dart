import 'dart:async';
import 'dart:io';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:talentgraph/app/router/app_router.dart';
import 'package:talentgraph/core/data/repositories.dart';
import 'package:talentgraph/features/auth/domain/auth_state.dart';
import 'package:talentgraph/features/auth/presentation/auth_controller.dart';
import 'package:talentgraph/features/notifications/presentation/unread_notifications_controller.dart';

const String kNotificationsChannelId = 'talentgraph_notifications';
const String kNotificationsChannelName = 'TalentGraph Notifications';
const String kNotificationsChannelDescription =
    'Application updates, assessment invites, and alerts';

const AndroidNotificationChannel _talentGraphChannel =
    AndroidNotificationChannel(
      kNotificationsChannelId,
      kNotificationsChannelName,
      description: kNotificationsChannelDescription,
      importance: Importance.high,
      playSound: true,
      enableVibration: true,
    );

@pragma('vm:entry-point')
Future<void> firebaseMessagingBackgroundHandler(RemoteMessage message) async {
  await Firebase.initializeApp();
}

class NotificationsRefreshTickNotifier extends Notifier<int> {
  @override
  int build() => 0;

  void bump() => state = state + 1;
}

final notificationsRefreshTickProvider =
    NotifierProvider<NotificationsRefreshTickNotifier, int>(
      NotificationsRefreshTickNotifier.new,
    );

final pushNotificationServiceProvider = Provider<PushNotificationService>((
  ref,
) {
  final service = PushNotificationService(ref);
  ref.onDispose(service.dispose);
  return service;
});

class PushNotificationService {
  PushNotificationService(this._ref);

  final Ref _ref;
  final FlutterLocalNotificationsPlugin _localNotifications =
      FlutterLocalNotificationsPlugin();

  bool _initialized = false;
  bool _pendingOpenNotifications = false;
  String? _lastToken;
  StreamSubscription<RemoteMessage>? _onMessageSub;
  StreamSubscription<RemoteMessage>? _onMessageOpenedAppSub;
  StreamSubscription<String>? _onTokenRefreshSub;

  Future<void> init() async {
    if (_initialized || kIsWeb || (!Platform.isAndroid && !Platform.isIOS)) {
      return;
    }

    await Firebase.initializeApp();
    FirebaseMessaging.onBackgroundMessage(firebaseMessagingBackgroundHandler);

    const androidSettings = AndroidInitializationSettings(
      '@mipmap/ic_launcher',
    );
    await _localNotifications.initialize(
      settings: const InitializationSettings(android: androidSettings),
      onDidReceiveNotificationResponse: (_) => _handleNotificationOpen(),
    );

    await _localNotifications
        .resolvePlatformSpecificImplementation<
          AndroidFlutterLocalNotificationsPlugin
        >()
        ?.createNotificationChannel(_talentGraphChannel);

    _onMessageSub = FirebaseMessaging.onMessage.listen(_handleForegroundMessage);
    _onMessageOpenedAppSub = FirebaseMessaging.onMessageOpenedApp.listen(
      (_) => _handleNotificationOpen(),
    );
    // Retain FCM registration tokens until AndroidManifest enables FID and Backend
    // upgrades firebase-admin to support FID targeting (register() / onRegistered).
    // ignore: deprecated_member_use
    _onTokenRefreshSub = FirebaseMessaging.instance.onTokenRefresh.listen((
      token,
    ) {
      _lastToken = token;
      if (_ref.read(authControllerProvider) is AuthSignedIn) {
        unawaited(_registerToken(token));
      }
    });

    final initialMessage = await FirebaseMessaging.instance.getInitialMessage();
    _initialized = true;

    if (initialMessage != null) {
      _handleNotificationOpen();
    }

    if (_ref.read(authControllerProvider) is AuthSignedIn) {
      unawaited(syncTokenForSignedInUser());
    }
  }

  Future<void> _handleForegroundMessage(RemoteMessage message) async {
    final title =
        message.notification?.title ??
        message.data['title']?.toString() ??
        'TalentGraph';
    final body =
        message.notification?.body ?? message.data['body']?.toString() ?? '';

    final notificationId =
        (message.messageId ?? DateTime.now().millisecondsSinceEpoch.toString())
            .hashCode &
        0x7fffffff;

    try {
      await _localNotifications.show(
        id: notificationId,
        title: title,
        body: body,
        notificationDetails: const NotificationDetails(
          android: AndroidNotificationDetails(
            kNotificationsChannelId,
            kNotificationsChannelName,
            channelDescription: kNotificationsChannelDescription,
            importance: Importance.high,
            priority: Priority.high,
            playSound: true,
            enableVibration: true,
            icon: '@mipmap/ic_launcher',
          ),
        ),
        payload: message.data['targetUrl']?.toString(),
      );
    } catch (e) {
      debugPrint('[Push] Failed to show local notification: $e');
    }

    if (_ref.read(authControllerProvider) is AuthSignedIn) {
      unawaited(_ref.read(unreadNotificationsProvider.notifier).refresh());
      _ref.read(notificationsRefreshTickProvider.notifier).bump();
    }
  }

  void _handleNotificationOpen() {
    if (_ref.read(authControllerProvider) is AuthSignedIn) {
      _pendingOpenNotifications = false;
      unawaited(_ref.read(unreadNotificationsProvider.notifier).refresh());
      _ref.read(notificationsRefreshTickProvider.notifier).bump();
      _ref.read(goRouterProvider).go('/notifications');
    } else {
      _pendingOpenNotifications = true;
    }
  }

  Future<void> syncTokenForSignedInUser() async {
    if (!_initialized) return;

    try {
      await FirebaseMessaging.instance.requestPermission(
        alert: true,
        badge: true,
        sound: true,
      );
      if (Platform.isAndroid) {
        await _localNotifications
            .resolvePlatformSpecificImplementation<
              AndroidFlutterLocalNotificationsPlugin
            >()
            ?.requestNotificationsPermission();
      }

      // Retain FCM registration tokens until AndroidManifest + Backend migrate to FID.
      // ignore: deprecated_member_use
      final token = await FirebaseMessaging.instance.getToken();
      if (token == null || token.isEmpty) return;
      _lastToken = token;
      if (kDebugMode) {
        debugPrint('[Push] FCM token: $token');
      }

      await _registerToken(token);

      if (_pendingOpenNotifications &&
          _ref.read(authControllerProvider) is AuthSignedIn) {
        _pendingOpenNotifications = false;
        _ref.read(goRouterProvider).go('/notifications');
      }
    } catch (e) {
      debugPrint('[Push] syncTokenForSignedInUser failed: $e');
    }
  }

  Future<void> _registerToken(String token) async {
    try {
      await _ref
          .read(notificationsRepositoryProvider)
          .registerDeviceToken(
            token: token,
            platform: Platform.isIOS ? 'IOS' : 'ANDROID',
          );
      if (kDebugMode) {
        debugPrint('[Push] Registered FCM token with backend.');
      }
    } catch (e) {
      debugPrint('[Push] Failed to register FCM token: $e');
    }
  }

  Future<void> unregisterCurrentToken() async {
    if (!_initialized) return;

    try {
      // Retain FCM registration tokens until AndroidManifest + Backend migrate to FID.
      // ignore: deprecated_member_use
      final token = _lastToken ?? await FirebaseMessaging.instance.getToken();
      if (token != null && token.isNotEmpty) {
        await _ref
            .read(notificationsRepositoryProvider)
            .unregisterDeviceToken(token: token)
            .timeout(const Duration(seconds: 3));
      }
    } catch (e) {
      debugPrint('[Push] Failed to unregister FCM token: $e');
    } finally {
      _lastToken = null;
    }
  }

  void dispose() {
    unawaited(_onMessageSub?.cancel());
    unawaited(_onMessageOpenedAppSub?.cancel());
    unawaited(_onTokenRefreshSub?.cancel());
  }
}
