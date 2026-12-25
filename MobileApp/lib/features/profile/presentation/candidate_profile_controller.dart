import 'dart:io';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:talentgraph/core/data/repositories.dart';
import 'package:talentgraph/features/auth/domain/auth_state.dart';
import 'package:talentgraph/features/auth/presentation/auth_controller.dart';
import 'package:talentgraph/features/auth/presentation/session_controller.dart';
import 'package:talentgraph/features/profile/domain/candidate_profile_models.dart';

@immutable
class PickedAvatarFile {
  const PickedAvatarFile({
    required this.path,
    required this.name,
    this.sizeBytes,
  });

  final String path;
  final String name;
  final int? sizeBytes;
}

typedef AvatarImagePicker = Future<PickedAvatarFile?> Function();

Future<PickedAvatarFile?> defaultAvatarImagePicker() async {
  final result = await FilePicker.pickFiles(
    type: FileType.custom,
    allowedExtensions: const ['jpg', 'jpeg', 'png', 'webp'],
  );
  if (result.isEmpty) return null;

  final file = result.first;
  final pickedPath = file.path?.trim() ?? '';
  if (pickedPath.isEmpty) {
    throw CandidateProfileException(
      'Could not access the selected image path. Please choose a local image file.',
      statusCode: 400,
    );
  }

  int? fileSize;
  try {
    fileSize = await File(pickedPath).length();
  } catch (_) {
    try {
      final fallbackSize = file.lengthSync() ?? await file.length();
      fileSize =
          (fallbackSize != null && fallbackSize > 0) ? fallbackSize : null;
    } catch (_) {
      fileSize = null;
    }
  }

  return PickedAvatarFile(
    path: pickedPath,
    name: file.name,
    sizeBytes: fileSize,
  );
}

final avatarImagePickerProvider = Provider<AvatarImagePicker>(
  (ref) => defaultAvatarImagePicker,
);

class CandidateProfileController extends AsyncNotifier<CandidateProfileModel> {
  @override
  Future<CandidateProfileModel> build() async {
    final userId = ref.watch(
      authControllerProvider.select((s) => s is AuthSignedIn ? s.user.id : null),
    );
    if (userId == null) {
      return CandidateProfileModel(id: '', userId: '', name: '', email: '');
    }
    return ref.watch(candidateProfileRepositoryProvider).getProfile();
  }

  Future<void> refresh() async {
    if (ref.read(authControllerProvider) is! AuthSignedIn) return;
    final sessionEpoch = ref.read(sessionControllerProvider);
    final next = await AsyncValue.guard(
      () => ref.read(candidateProfileRepositoryProvider).getProfile(),
    );
    if (!ref.mounted || ref.read(sessionControllerProvider) != sessionEpoch) {
      return;
    }
    state = next;
    if (next is AsyncData<CandidateProfileModel>) {
      _syncAuthFromProfile(next.value);
    }
  }

  Future<CandidateProfileModel> saveProfile({
    String? name,
    String? headline,
    List<CandidateEducationItem>? education,
    Map<String, String>? editedLinks,
  }) async {
    final current = state.value;
    if (current == null) {
      throw CandidateProfileException(
        'Profile is not loaded yet. Please refresh and try again.',
      );
    }

    final trimmedName = name?.trim();
    if (trimmedName != null) {
      final error = CandidateProfileValidator.validateName(trimmedName);
      if (error != null) {
        throw CandidateProfileException(
          error,
          statusCode: 400,
          fieldErrors: {'name': error},
        );
      }
    }

    final trimmedHeadline = headline?.trim();
    if (trimmedHeadline != null) {
      final error = CandidateProfileValidator.validateHeadline(trimmedHeadline);
      if (error != null) {
        throw CandidateProfileException(
          error,
          statusCode: 400,
          fieldErrors: {'headline': error},
        );
      }
    }

    final normalizedEducation = education?.map(_normalizeEducation).toList();
    if (normalizedEducation != null) {
      final error = CandidateProfileValidator.validateEducationList(
        normalizedEducation,
      );
      if (error != null) {
        throw CandidateProfileException(
          error,
          statusCode: 400,
          fieldErrors: {'education': error},
        );
      }
    }

    Map<String, String>? mergedLinks;
    if (editedLinks != null) {
      final linkError = CandidateProfileValidator.validateLinks(editedLinks);
      if (linkError != null) {
        throw CandidateProfileException(
          linkError,
          statusCode: 400,
          fieldErrors: {'links': linkError},
        );
      }
      mergedLinks = CandidateProfileValidator.mergeLinks(
        remoteLinks: current.links,
        editedKnownLinks: editedLinks,
      );
      final mergedError = CandidateProfileValidator.validateLinks(mergedLinks);
      if (mergedError != null) {
        throw CandidateProfileException(
          mergedError,
          statusCode: 400,
          fieldErrors: {'links': mergedError},
        );
      }
    }

    final nameChanged =
        trimmedName != null && trimmedName != current.name.trim();
    final headlineChanged =
        trimmedHeadline != null && trimmedHeadline != current.headline.trim();
    final educationChanged =
        normalizedEducation != null &&
        !listEquals(normalizedEducation, current.education);
    final linksChanged =
        mergedLinks != null && !mapEquals(mergedLinks, current.links);
    final profileFieldsChanged =
        headlineChanged || educationChanged || linksChanged;

    if (!nameChanged && !profileFieldsChanged) {
      return current;
    }

    final repo = ref.read(candidateProfileRepositoryProvider);
    final sessionEpoch = ref.read(sessionControllerProvider);
    var latest = current;
    var savedNameSucceeded = false;

    if (nameChanged) {
      final savedName = await repo.updateUserName(trimmedName);
      if (!ref.mounted || ref.read(sessionControllerProvider) != sessionEpoch) {
        return current.copyWith(name: savedName);
      }
      savedNameSucceeded = true;
      latest = latest.copyWith(name: savedName);
      state = AsyncData(latest);
      ref
          .read(authControllerProvider.notifier)
          .updateSignedInUser(name: savedName);
    }

    if (!profileFieldsChanged) {
      return latest;
    }

    try {
      final serverProfile = await repo.updateCandidateProfile(
        headline: headlineChanged ? trimmedHeadline : null,
        education: educationChanged ? normalizedEducation : null,
        links: linksChanged ? mergedLinks : null,
      );
      if (!ref.mounted || ref.read(sessionControllerProvider) != sessionEpoch) {
        return serverProfile;
      }
      state = AsyncData(serverProfile);
      _syncAuthFromProfile(serverProfile);
      return serverProfile;
    } on CandidateProfileException catch (e) {
      if (savedNameSucceeded) {
        throw e.copyWith(nameAlreadySaved: true);
      }
      rethrow;
    }
  }

  Future<String?> pickAndUploadAvatar() async {
    final picked = await ref.read(avatarImagePickerProvider)();
    if (picked == null) return null;
    return uploadAvatarFile(picked);
  }

  Future<String> uploadAvatarFile(PickedAvatarFile file) async {
    final validationError = CandidateProfileValidator.validateAvatarFile(
      fileName: file.name,
      filePath: file.path,
      fileSizeBytes: file.sizeBytes,
    );
    if (validationError != null) {
      throw CandidateProfileException(validationError, statusCode: 400);
    }

    final sessionEpoch = ref.read(sessionControllerProvider);
    final imageUrl = await ref
        .read(candidateProfileRepositoryProvider)
        .uploadProfileImage(filePath: file.path, fileName: file.name);
    if (!ref.mounted || ref.read(sessionControllerProvider) != sessionEpoch) {
      return imageUrl;
    }

    ref
        .read(authControllerProvider.notifier)
        .updateSignedInUser(imageUrl: imageUrl);
    final current = state.value;
    if (current != null) {
      state = AsyncData(current.copyWith(imageUrl: imageUrl));
    }
    return imageUrl;
  }

  Future<void> deleteAvatar() async {
    final sessionEpoch = ref.read(sessionControllerProvider);
    await ref.read(candidateProfileRepositoryProvider).deleteProfileImage();
    if (!ref.mounted || ref.read(sessionControllerProvider) != sessionEpoch) {
      return;
    }

    ref
        .read(authControllerProvider.notifier)
        .updateSignedInUser(clearImageUrl: true);
    final current = state.value;
    if (current != null) {
      state = AsyncData(current.copyWith(imageUrl: null));
    }
  }

  void _syncAuthFromProfile(CandidateProfileModel profile) {
    ref
        .read(authControllerProvider.notifier)
        .updateSignedInUser(
          name: profile.name.isNotEmpty ? profile.name : null,
          imageUrl: profile.imageUrl,
          clearImageUrl: profile.imageUrl == null,
        );
  }

  CandidateEducationItem _normalizeEducation(CandidateEducationItem item) {
    String? clean(String? value) {
      final trimmed = value?.trim() ?? '';
      return trimmed.isEmpty ? null : trimmed;
    }

    return CandidateEducationItem(
      institution: item.institution.trim(),
      degree: clean(item.degree),
      fieldOfStudy: clean(item.fieldOfStudy),
      startDate: clean(item.startDate),
      endDate: clean(item.endDate),
      current: item.current,
      description: clean(item.description),
    );
  }
}

final candidateProfileProvider =
    AsyncNotifierProvider<CandidateProfileController, CandidateProfileModel>(
      CandidateProfileController.new,
    );
