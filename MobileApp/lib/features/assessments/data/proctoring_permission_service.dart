import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:permission_handler/permission_handler.dart';

enum ProctoringPermissionState {
  granted,
  denied,
  permanentlyDenied,
}

@immutable
class ProctoringPermissionsSnapshot {
  const ProctoringPermissionsSnapshot({
    required this.camera,
    required this.microphone,
  });

  static const ProctoringPermissionsSnapshot initial =
  ProctoringPermissionsSnapshot(
    camera: ProctoringPermissionState.denied,
    microphone: ProctoringPermissionState.denied,
  );

  final ProctoringPermissionState camera;
  final ProctoringPermissionState microphone;

  bool get isCameraGranted => camera == ProctoringPermissionState.granted;
  bool get isMicrophoneGranted =>
      microphone == ProctoringPermissionState.granted;

  bool get allGranted => isCameraGranted && isMicrophoneGranted;

  bool get hasPermanentlyDenied =>
      camera == ProctoringPermissionState.permanentlyDenied ||
          microphone == ProctoringPermissionState.permanentlyDenied;

  String get missingPermissionsLabel {
    if (!isCameraGranted && !isMicrophoneGranted) {
      return 'Camera and Microphone';
    }
    if (!isCameraGranted) return 'Camera';
    if (!isMicrophoneGranted) return 'Microphone';
    return '';
  }

  @override
  bool operator ==(Object other) {
    return other is ProctoringPermissionsSnapshot &&
        other.camera == camera &&
        other.microphone == microphone;
  }

  @override
  int get hashCode => Object.hash(camera, microphone);
}

class ProctoringPermissionService {
  const ProctoringPermissionService();

  ProctoringPermissionState _mapStatus(PermissionStatus status) {
    if (status.isGranted) {
      return ProctoringPermissionState.granted;
    }
    if (status.isPermanentlyDenied || status.isRestricted) {
      return ProctoringPermissionState.permanentlyDenied;
    }
    return ProctoringPermissionState.denied;
  }

  Future<ProctoringPermissionsSnapshot> checkStatus() async {
    try {
      final results = await Future.wait<PermissionStatus>([
        Permission.camera.status,
        Permission.microphone.status,
      ]);
      return ProctoringPermissionsSnapshot(
        camera: _mapStatus(results[0]),
        microphone: _mapStatus(results[1]),
      );
    } on MissingPluginException {
      return ProctoringPermissionsSnapshot.initial;
    }
  }

  Future<ProctoringPermissionsSnapshot> requestRequired() async {
    try {
      final currentCamera = await Permission.camera.status;
      final currentMic = await Permission.microphone.status;

      final toRequest = <Permission>[
        if (!currentCamera.isGranted) Permission.camera,
        if (!currentMic.isGranted) Permission.microphone,
      ];

      if (toRequest.isEmpty) {
        return const ProctoringPermissionsSnapshot(
          camera: ProctoringPermissionState.granted,
          microphone: ProctoringPermissionState.granted,
        );
      }

      final statuses = await toRequest.request();
      final finalCamera = statuses[Permission.camera] ?? currentCamera;
      final finalMic = statuses[Permission.microphone] ?? currentMic;

      return ProctoringPermissionsSnapshot(
        camera: _mapStatus(finalCamera),
        microphone: _mapStatus(finalMic),
      );
    } on MissingPluginException {
      return ProctoringPermissionsSnapshot.initial;
    }
  }

  Future<bool> openSettings() async {
    try {
      return await openAppSettings();
    } on MissingPluginException {
      return false;
    }
  }
}

final proctoringPermissionServiceProvider =
Provider<ProctoringPermissionService>(
      (ref) => const ProctoringPermissionService(),
);