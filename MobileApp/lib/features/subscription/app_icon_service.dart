import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

abstract class AppIconService {
  Future<void> syncForTier({required bool isPremium});
}

class MethodChannelAppIconService implements AppIconService {
  MethodChannelAppIconService({MethodChannel? channel})
    : _channel = channel ?? const MethodChannel('com.groupf.talentgraph/app_icon');

  final MethodChannel _channel;
  bool? _lastSyncedPremium;

  @override
  Future<void> syncForTier({required bool isPremium}) async {
    if (kIsWeb || defaultTargetPlatform != TargetPlatform.android) return;
    if (_lastSyncedPremium == isPremium) return;

    try {
      await _channel.invokeMethod<bool>('setPremiumIcon', {
        'isPremium': isPremium,
      });
      _lastSyncedPremium = isPremium;
    } on MissingPluginException {
      // Safe no-op in widget tests or platforms without the native handler.
    } on PlatformException {
      // Keep app flow unblocked if launcher refuses icon switching.
    } catch (_) {
      // Safe no-op in pure Dart unit tests where ServicesBinding is not initialized.
    }
  }
}

final appIconServiceProvider = Provider<AppIconService>(
  (_) => MethodChannelAppIconService(),
);
