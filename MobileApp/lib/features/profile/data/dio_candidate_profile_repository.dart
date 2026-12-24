import 'dart:io';

import 'package:dio/dio.dart';
import 'package:talentgraph/core/data/repositories.dart';
import 'package:talentgraph/core/network/dio_client.dart';
import 'package:talentgraph/features/profile/domain/candidate_profile_models.dart';

class DioCandidateProfileRepository implements CandidateProfileRepository {
  DioCandidateProfileRepository(this._dioClient);

  final DioClient _dioClient;

  @override
  Future<CandidateProfileModel> getProfile() async {
    try {
      final response = await _dioClient.authed.get<dynamic>(
        '/candidate/profile',
      );
      final map = _unwrapDataMap(response.data);
      if (map == null) {
        throw CandidateProfileException(
          'Received an unexpected profile response from the server.',
          statusCode: response.statusCode,
        );
      }
      return CandidateProfileModel.fromMap(map);
    } on DioException catch (e) {
      throw _toProfileException(
        e,
        fallbackMessage: 'Could not load your profile. Please try again.',
      );
    }
  }

  @override
  Future<CandidateProfileModel> updateCandidateProfile({
    String? headline,
    List<CandidateEducationItem>? education,
    Map<String, String>? links,
  }) async {
    final payload = <String, dynamic>{
      if (headline != null) 'headline': headline.trim(),
      if (education != null)
        'education': education.map((item) => item.toJson()).toList(),
      if (links != null) 'links': links,
    };

    if (payload.isEmpty) {
      throw CandidateProfileException(
        'No profile changes to save.',
        statusCode: 400,
      );
    }

    try {
      final response = await _dioClient.authed.patch<dynamic>(
        '/candidate/profile',
        data: payload,
      );
      final map = _unwrapDataMap(response.data);
      if (map == null) {
        throw CandidateProfileException(
          'Received an unexpected profile response from the server.',
          statusCode: response.statusCode,
        );
      }
      return CandidateProfileModel.fromMap(map);
    } on DioException catch (e) {
      throw _toProfileException(
        e,
        fallbackMessage: 'Could not save your profile. Please try again.',
      );
    }
  }

  @override
  Future<String> updateUserName(String name) async {
    final validationError = CandidateProfileValidator.validateName(name);
    if (validationError != null) {
      throw CandidateProfileException(
        validationError,
        statusCode: 400,
        fieldErrors: {'name': validationError},
      );
    }

    final trimmedName = name.trim();
    try {
      final response = await _dioClient.authed.patch<dynamic>(
        '/users/profile',
        data: {'name': trimmedName},
      );
      final map = _unwrapDataMap(response.data);
      final savedName =
          map != null && map['name'] is String
              ? (map['name'] as String).trim()
              : '';
      return savedName.isNotEmpty ? savedName : trimmedName;
    } on DioException catch (e) {
      throw _toProfileException(
        e,
        fallbackMessage: 'Could not update your name. Please try again.',
      );
    }
  }

  @override
  Future<String> uploadProfileImage({
    required String filePath,
    String? fileName,
  }) async {
    final trimmedPath = filePath.trim();
    if (trimmedPath.isEmpty) {
      throw CandidateProfileException(
        'Please select a valid image file to upload.',
        statusCode: 400,
      );
    }

    final resolvedName = _resolveFileName(trimmedPath, preferredName: fileName);
    final ext = CandidateProfileValidator.resolveAvatarExtension(
      resolvedName,
      trimmedPath,
    );
    if (ext == null) {
      throw CandidateProfileException(
        'Only JPG, JPEG, PNG, or WebP images are allowed.',
        statusCode: 400,
      );
    }

    try {
      final sizeBytes = await File(trimmedPath).length();
      if (sizeBytes > CandidateProfileLimits.maxAvatarBytes) {
        throw CandidateProfileException(
          'Profile image must be 5 MB or smaller.',
          statusCode: 413,
        );
      }
    } on CandidateProfileException {
      rethrow;
    } catch (_) {
      // Allow upload to proceed if local stat is unavailable; server enforces 5 MB.
    }

    final mediaType = _mediaTypeForExtension(ext);
    final MultipartFile multipartFile;
    try {
      multipartFile = await MultipartFile.fromFile(
        trimmedPath,
        filename: resolvedName,
        contentType: mediaType,
      );
    } on FileSystemException {
      throw CandidateProfileException(
        'Could not read the selected image file. Please choose another image.',
        statusCode: 400,
      );
    }
    final formData = FormData.fromMap({'profileImage': multipartFile});

    try {
      final response = await _dioClient.authed.patch<dynamic>(
        '/users/profile-image',
        data: formData,
        options: Options(
          sendTimeout: const Duration(seconds: 60),
          receiveTimeout: const Duration(seconds: 60),
        ),
      );
      final map = _unwrapDataMap(response.data);
      final imageUrl =
          map != null && map['imageUrl'] is String
              ? (map['imageUrl'] as String).trim()
              : '';
      if (imageUrl.isEmpty) {
        throw CandidateProfileException(
          'Server did not return an updated profile image URL.',
          statusCode: response.statusCode,
        );
      }
      return imageUrl;
    } on DioException catch (e) {
      throw _toProfileException(
        e,
        fallbackMessage:
            'Could not upload your profile image. Please try again.',
      );
    }
  }

  @override
  Future<void> deleteProfileImage() async {
    try {
      await _dioClient.authed.delete<dynamic>('/users/profile-image');
    } on DioException catch (e) {
      throw _toProfileException(
        e,
        fallbackMessage:
            'Could not remove your profile image. Please try again.',
      );
    }
  }

  String _resolveFileName(String filePath, {String? preferredName}) {
    final preferred = preferredName?.trim() ?? '';
    if (preferred.isNotEmpty) return preferred;
    final normalized = filePath.replaceAll('\\', '/');
    final parts = normalized.split('/');
    for (var i = parts.length - 1; i >= 0; i--) {
      final part = parts[i].trim();
      if (part.isNotEmpty) return part;
    }
    return 'avatar.jpg';
  }

  DioMediaType _mediaTypeForExtension(String ext) {
    return switch (ext) {
      'png' => DioMediaType('image', 'png'),
      'webp' => DioMediaType('image', 'webp'),
      _ => DioMediaType('image', 'jpeg'),
    };
  }

  Map<String, dynamic>? _unwrapDataMap(dynamic raw) {
    if (raw is! Map) return null;
    final map = Map<String, dynamic>.from(raw);
    final nested = map['data'];
    if (nested is Map) {
      return Map<String, dynamic>.from(nested);
    }
    return map;
  }

  Never _toProfileException(
    DioException e, {
    required String fallbackMessage,
  }) {
    if (e.error is StaleSessionException) {
      throw e;
    }

    final statusCode = e.response?.statusCode;
    final data = e.response?.data;

    switch (statusCode) {
      case 400:
        throw CandidateProfileException.fromErrorBody(
          data,
          statusCode: 400,
          fallbackMessage: 'Please check your input and try again.',
        );
      case 401:
        throw CandidateProfileException(
          'Your session has expired. Please sign in again.',
          statusCode: 401,
          isUnauthorized: true,
        );
      case 403:
        throw CandidateProfileException.fromErrorBody(
          data,
          statusCode: 403,
          fallbackMessage: 'You do not have permission to update this profile.',
        );
      case 404:
        throw CandidateProfileException.fromErrorBody(
          data,
          statusCode: 404,
          fallbackMessage: 'Candidate profile was not found.',
        );
      case 413:
        throw CandidateProfileException.fromErrorBody(
          data,
          statusCode: 413,
          fallbackMessage: 'Profile image must be 5 MB or smaller.',
        );
    }

    if (statusCode != null && statusCode >= 500) {
      throw CandidateProfileException(
        'Server error. Please try again shortly.',
        statusCode: statusCode,
      );
    }

    if (e.type == DioExceptionType.connectionTimeout ||
        e.type == DioExceptionType.sendTimeout ||
        e.type == DioExceptionType.receiveTimeout ||
        e.type == DioExceptionType.connectionError) {
      throw CandidateProfileException(
        'Network error. Please check your connection and try again.',
        isNetworkError: true,
      );
    }

    throw CandidateProfileException.fromErrorBody(
      data,
      statusCode: statusCode,
      fallbackMessage: fallbackMessage,
    );
  }
}
