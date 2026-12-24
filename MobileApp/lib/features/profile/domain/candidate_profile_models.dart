import 'package:flutter/foundation.dart';
import 'package:talentgraph/features/auth/domain/user.dart';

class CandidateProfileLimits {
  CandidateProfileLimits._();

  static const int minNameLength = 2;
  static const int maxNameLength = 60;
  static const int maxHeadlineLength = 250;
  static const int maxEducationItems = 30;
  static const int maxInstitutionLength = 200;
  static const int maxEducationFieldLength = 150;
  static const int maxEducationDateLength = 50;
  static const int maxEducationDescriptionLength = 1000;
  static const int maxLinkUrlLength = 500;
  static const int maxProfileLinks = 20;
  static const int maxAvatarBytes = 5 * 1024 * 1024;
  static const Set<String> allowedAvatarExtensions = {
    'jpg',
    'jpeg',
    'png',
    'webp',
  };
}

@immutable
class CandidateEducationItem {
  const CandidateEducationItem({
    required this.institution,
    this.degree,
    this.fieldOfStudy,
    this.startDate,
    this.endDate,
    this.current,
    this.description,
  });

  factory CandidateEducationItem.fromMap(Map<String, dynamic> map) {
    return CandidateEducationItem(
      institution: _trimmedString(map['institution']),
      degree: _nullableTrimmedString(map['degree']),
      fieldOfStudy: _nullableTrimmedString(map['fieldOfStudy']),
      startDate: _nullableTrimmedString(map['startDate']),
      endDate: _nullableTrimmedString(map['endDate']),
      current: map['current'] is bool ? map['current'] as bool : null,
      description: _nullableTrimmedString(map['description']),
    );
  }

  static const Object _unset = Object();

  final String institution;
  final String? degree;
  final String? fieldOfStudy;
  final String? startDate;
  final String? endDate;
  final bool? current;
  final String? description;

  CandidateEducationItem copyWith({
    String? institution,
    Object? degree = _unset,
    Object? fieldOfStudy = _unset,
    Object? startDate = _unset,
    Object? endDate = _unset,
    Object? current = _unset,
    Object? description = _unset,
  }) {
    return CandidateEducationItem(
      institution: institution ?? this.institution,
      degree: identical(degree, _unset) ? this.degree : degree as String?,
      fieldOfStudy:
          identical(fieldOfStudy, _unset)
              ? this.fieldOfStudy
              : fieldOfStudy as String?,
      startDate:
          identical(startDate, _unset) ? this.startDate : startDate as String?,
      endDate: identical(endDate, _unset) ? this.endDate : endDate as String?,
      current: identical(current, _unset) ? this.current : current as bool?,
      description:
          identical(description, _unset)
              ? this.description
              : description as String?,
    );
  }

  Map<String, dynamic> toJson() {
    final trimmedDegree = degree?.trim() ?? '';
    final trimmedField = fieldOfStudy?.trim() ?? '';
    final trimmedStart = startDate?.trim() ?? '';
    final trimmedEnd = endDate?.trim() ?? '';
    final trimmedDescription = description?.trim() ?? '';

    return {
      'institution': institution.trim(),
      if (trimmedDegree.isNotEmpty) 'degree': trimmedDegree,
      if (trimmedField.isNotEmpty) 'fieldOfStudy': trimmedField,
      if (trimmedStart.isNotEmpty) 'startDate': trimmedStart,
      if (trimmedEnd.isNotEmpty) 'endDate': trimmedEnd,
      if (current != null) 'current': current,
      if (trimmedDescription.isNotEmpty) 'description': trimmedDescription,
    };
  }

  @override
  bool operator ==(Object other) {
    return identical(this, other) ||
        other is CandidateEducationItem &&
            other.institution == institution &&
            other.degree == degree &&
            other.fieldOfStudy == fieldOfStudy &&
            other.startDate == startDate &&
            other.endDate == endDate &&
            other.current == current &&
            other.description == description;
  }

  @override
  int get hashCode => Object.hash(
    institution,
    degree,
    fieldOfStudy,
    startDate,
    endDate,
    current,
    description,
  );
}

@immutable
class CandidateProfileModel {
  CandidateProfileModel({
    required this.id,
    required this.userId,
    required this.name,
    required this.email,
    String? imageUrl,
    this.headline = '',
    List<CandidateEducationItem> education = const [],
    Map<String, String> links = const {},
    String? cvUrl,
    this.subscriptionPlan = SubscriptionPlan.free,
  }) : imageUrl = _nullableTrimmedString(imageUrl),
       cvUrl = _nullableTrimmedString(cvUrl),
       education = List.unmodifiable(education),
       links = Map.unmodifiable(links);

  factory CandidateProfileModel.fromMap(Map<String, dynamic> map) {
    final rawEducation = map['education'];
    final education = <CandidateEducationItem>[];
    if (rawEducation is List) {
      for (final item in rawEducation) {
        if (item is Map) {
          education.add(
            CandidateEducationItem.fromMap(Map<String, dynamic>.from(item)),
          );
        }
      }
    }

    final rawLinks = map['links'];
    final links = <String, String>{};
    if (rawLinks is Map) {
      rawLinks.forEach((rawKey, rawValue) {
        final key = rawKey is String ? rawKey.trim() : '';
        if (key.isEmpty || rawValue is! String) return;
        final value = rawValue.trim();
        if (value.isEmpty) return;
        links[key] = value;
      });
    }

    final rawTier = map['subscriptionTier'];
    final planStr = rawTier is String ? rawTier.trim().toUpperCase() : '';
    final plan =
        planStr == 'PREMIUM' ? SubscriptionPlan.premium : SubscriptionPlan.free;

    return CandidateProfileModel(
      id: _trimmedString(map['id']),
      userId: _trimmedString(map['userId']),
      name: _trimmedString(map['name']),
      email: _trimmedString(map['email']),
      imageUrl: _nullableTrimmedString(map['imageUrl']),
      headline: _trimmedString(map['headline']),
      education: education,
      links: links,
      cvUrl: _nullableTrimmedString(map['cvUrl']),
      subscriptionPlan: plan,
    );
  }

  static const Object _unset = Object();

  final String id;
  final String userId;
  final String name;
  final String email;
  final String? imageUrl;
  final String headline;
  final List<CandidateEducationItem> education;
  final Map<String, String> links;
  final String? cvUrl;
  final SubscriptionPlan subscriptionPlan;

  bool get hasImage => imageUrl != null && imageUrl!.isNotEmpty;
  String? get githubUrl => links['github'];
  String? get linkedinUrl => links['linkedin'];
  String? get portfolioUrl => links['portfolio'];

  CandidateProfileModel copyWith({
    String? id,
    String? userId,
    String? name,
    String? email,
    Object? imageUrl = _unset,
    String? headline,
    List<CandidateEducationItem>? education,
    Map<String, String>? links,
    Object? cvUrl = _unset,
    SubscriptionPlan? subscriptionPlan,
  }) {
    return CandidateProfileModel(
      id: id ?? this.id,
      userId: userId ?? this.userId,
      name: name ?? this.name,
      email: email ?? this.email,
      imageUrl:
          identical(imageUrl, _unset) ? this.imageUrl : imageUrl as String?,
      headline: headline ?? this.headline,
      education: education ?? this.education,
      links: links ?? this.links,
      cvUrl: identical(cvUrl, _unset) ? this.cvUrl : cvUrl as String?,
      subscriptionPlan: subscriptionPlan ?? this.subscriptionPlan,
    );
  }

  @override
  bool operator ==(Object other) {
    return identical(this, other) ||
        other is CandidateProfileModel &&
            other.id == id &&
            other.userId == userId &&
            other.name == name &&
            other.email == email &&
            other.imageUrl == imageUrl &&
            other.headline == headline &&
            listEquals(other.education, education) &&
            mapEquals(other.links, links) &&
            other.cvUrl == cvUrl &&
            other.subscriptionPlan == subscriptionPlan;
  }

  @override
  int get hashCode => Object.hash(
    id,
    userId,
    name,
    email,
    imageUrl,
    headline,
    Object.hashAll(education),
    Object.hashAllUnordered(
      links.entries.map((e) => Object.hash(e.key, e.value)),
    ),
    cvUrl,
    subscriptionPlan,
  );
}

@immutable
class CandidateProfileException implements Exception {
  CandidateProfileException(
    this.message, {
    this.statusCode,
    Map<String, String> fieldErrors = const {},
    this.isNetworkError = false,
    this.isUnauthorized = false,
    this.nameAlreadySaved = false,
  }) : fieldErrors = Map.unmodifiable(fieldErrors);

  factory CandidateProfileException.fromErrorBody(
    dynamic data, {
    int? statusCode,
    required String fallbackMessage,
    bool isNetworkError = false,
    bool isUnauthorized = false,
  }) {
    if (data is String) {
      final trimmed = data.trim();
      return CandidateProfileException(
        trimmed.isNotEmpty ? trimmed : fallbackMessage,
        statusCode: statusCode,
        isNetworkError: isNetworkError,
        isUnauthorized: isUnauthorized,
      );
    }

    if (data is! Map) {
      return CandidateProfileException(
        fallbackMessage,
        statusCode: statusCode,
        isNetworkError: isNetworkError,
        isUnauthorized: isUnauthorized,
      );
    }

    final map = Map<String, dynamic>.from(data);
    final topMessage = _trimmedString(map['message']);
    final fieldErrors = <String, String>{};
    String? firstSourceMessage;

    final rawSources = map['errorSources'];
    if (rawSources is List) {
      for (final entry in rawSources) {
        if (entry is! Map) continue;
        final source = Map<String, dynamic>.from(entry);
        final path = source['path']?.toString().trim() ?? '';
        final message = _trimmedString(source['message']);
        if (message.isEmpty) continue;
        firstSourceMessage ??= message;
        if (path.isNotEmpty) {
          fieldErrors.putIfAbsent(path, () => message);
        }
      }
    }

    final resolvedMessage =
        (topMessage == 'Validation Error' && firstSourceMessage != null)
            ? firstSourceMessage
            : (topMessage.isNotEmpty ? topMessage : fallbackMessage);

    return CandidateProfileException(
      resolvedMessage,
      statusCode: statusCode,
      fieldErrors: fieldErrors,
      isNetworkError: isNetworkError,
      isUnauthorized: isUnauthorized,
    );
  }

  final String message;
  final int? statusCode;
  final Map<String, String> fieldErrors;
  final bool isNetworkError;
  final bool isUnauthorized;
  final bool nameAlreadySaved;

  CandidateProfileException copyWith({
    String? message,
    int? statusCode,
    Map<String, String>? fieldErrors,
    bool? isNetworkError,
    bool? isUnauthorized,
    bool? nameAlreadySaved,
  }) {
    return CandidateProfileException(
      message ?? this.message,
      statusCode: statusCode ?? this.statusCode,
      fieldErrors: fieldErrors ?? this.fieldErrors,
      isNetworkError: isNetworkError ?? this.isNetworkError,
      isUnauthorized: isUnauthorized ?? this.isUnauthorized,
      nameAlreadySaved: nameAlreadySaved ?? this.nameAlreadySaved,
    );
  }

  @override
  String toString() => message;
}

class CandidateProfileValidator {
  CandidateProfileValidator._();

  static String? validateName(String value) {
    final trimmed = value.trim();
    if (trimmed.length < CandidateProfileLimits.minNameLength) {
      return 'Name must be at least ${CandidateProfileLimits.minNameLength} characters.';
    }
    if (trimmed.length > CandidateProfileLimits.maxNameLength) {
      return 'Name cannot exceed ${CandidateProfileLimits.maxNameLength} characters.';
    }
    return null;
  }

  static String? validateHeadline(String value) {
    if (value.trim().length > CandidateProfileLimits.maxHeadlineLength) {
      return 'Headline cannot exceed ${CandidateProfileLimits.maxHeadlineLength} characters.';
    }
    return null;
  }

  static String? validateEducationItem(CandidateEducationItem item) {
    final institution = item.institution.trim();
    if (institution.isEmpty) {
      return 'Institution name is required.';
    }
    if (institution.length > CandidateProfileLimits.maxInstitutionLength) {
      return 'Institution name cannot exceed ${CandidateProfileLimits.maxInstitutionLength} characters.';
    }
    if ((item.degree?.trim().length ?? 0) >
        CandidateProfileLimits.maxEducationFieldLength) {
      return 'Degree cannot exceed ${CandidateProfileLimits.maxEducationFieldLength} characters.';
    }
    if ((item.fieldOfStudy?.trim().length ?? 0) >
        CandidateProfileLimits.maxEducationFieldLength) {
      return 'Field of study cannot exceed ${CandidateProfileLimits.maxEducationFieldLength} characters.';
    }
    if ((item.startDate?.trim().length ?? 0) >
        CandidateProfileLimits.maxEducationDateLength) {
      return 'Start date cannot exceed ${CandidateProfileLimits.maxEducationDateLength} characters.';
    }
    if ((item.endDate?.trim().length ?? 0) >
        CandidateProfileLimits.maxEducationDateLength) {
      return 'End date cannot exceed ${CandidateProfileLimits.maxEducationDateLength} characters.';
    }
    if ((item.description?.trim().length ?? 0) >
        CandidateProfileLimits.maxEducationDescriptionLength) {
      return 'Description cannot exceed ${CandidateProfileLimits.maxEducationDescriptionLength} characters.';
    }
    return null;
  }

  static String? validateEducationList(List<CandidateEducationItem> items) {
    if (items.length > CandidateProfileLimits.maxEducationItems) {
      return 'At most ${CandidateProfileLimits.maxEducationItems} education entries are allowed.';
    }
    for (final item in items) {
      final error = validateEducationItem(item);
      if (error != null) return error;
    }
    return null;
  }

  static String? validateLinkUrl(String value) {
    final trimmed = value.trim();
    if (trimmed.isEmpty) return null;
    if (trimmed.length > CandidateProfileLimits.maxLinkUrlLength) {
      return 'Link URL cannot exceed ${CandidateProfileLimits.maxLinkUrlLength} characters.';
    }
    final uri = Uri.tryParse(trimmed);
    final scheme = uri?.scheme.toLowerCase();
    if (uri == null ||
        (scheme != 'http' && scheme != 'https') ||
        !uri.hasAuthority ||
        uri.host.trim().isEmpty) {
      return 'Link must be a valid http:// or https:// URL.';
    }
    return null;
  }

  static String? validateLinks(Map<String, String> links) {
    var nonEmptyCount = 0;
    for (final entry in links.entries) {
      final error = validateLinkUrl(entry.value);
      if (error != null) return error;
      if (entry.value.trim().isNotEmpty) {
        nonEmptyCount++;
      }
    }
    if (nonEmptyCount > CandidateProfileLimits.maxProfileLinks) {
      return 'At most ${CandidateProfileLimits.maxProfileLinks} profile links are allowed.';
    }
    return null;
  }

  static Map<String, String> mergeLinks({
    required Map<String, String> remoteLinks,
    required Map<String, String> editedKnownLinks,
  }) {
    final merged = Map<String, String>.from(remoteLinks);
    editedKnownLinks.forEach((rawKey, rawValue) {
      final key = rawKey.trim();
      if (key.isEmpty) return;
      final value = rawValue.trim();
      if (value.isEmpty) {
        merged.remove(key);
      } else {
        merged[key] = value;
      }
    });
    return Map.unmodifiable(merged);
  }

  static String? resolveAvatarExtension(String fileName, [String? filePath]) {
    final nameExt = _extractExtension(fileName);
    if (nameExt != null &&
        CandidateProfileLimits.allowedAvatarExtensions.contains(nameExt)) {
      return nameExt;
    }
    if (!fileName.contains('.') && filePath != null) {
      final pathExt = _extractExtension(filePath);
      if (pathExt != null &&
          CandidateProfileLimits.allowedAvatarExtensions.contains(pathExt)) {
        return pathExt;
      }
    }
    return null;
  }

  static String? validateAvatarFile({
    required String fileName,
    String? filePath,
    int? fileSizeBytes,
  }) {
    if (resolveAvatarExtension(fileName, filePath) == null) {
      return 'Only JPG, JPEG, PNG, or WebP images are allowed.';
    }
    if (fileSizeBytes != null &&
        fileSizeBytes > CandidateProfileLimits.maxAvatarBytes) {
      return 'Profile image must be 5 MB or smaller.';
    }
    return null;
  }

  static String? _extractExtension(String input) {
    final trimmed = input.trim().toLowerCase();
    final dotIndex = trimmed.lastIndexOf('.');
    if (dotIndex < 0 || dotIndex == trimmed.length - 1) return null;
    return trimmed.substring(dotIndex + 1);
  }
}

String _trimmedString(Object? value) => value is String ? value.trim() : '';

String? _nullableTrimmedString(Object? value) {
  if (value is! String) return null;
  final trimmed = value.trim();
  return trimmed.isEmpty ? null : trimmed;
}
