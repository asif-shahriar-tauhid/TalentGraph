import 'dart:math';

import 'package:flutter/foundation.dart';

@immutable
class ScheduledPhotoEvent {
  const ScheduledPhotoEvent({
    required this.index,
    required this.triggerAtSecs,
  });

  final int index;
  final int triggerAtSecs;

  @override
  String toString() =>
      'ScheduledPhotoEvent(index: $index, triggerAtSecs: $triggerAtSecs)';
}

@immutable
class ScheduledAudioEvent {
  const ScheduledAudioEvent({
    required this.index,
    required this.startAtSecs,
    required this.durationSecs,
  });

  final int index;
  final int startAtSecs;
  final int durationSecs;

  int get endAtSecs => startAtSecs + durationSecs;

  @override
  String toString() =>
      'ScheduledAudioEvent(index: $index, startAtSecs: $startAtSecs, '
          'durationSecs: $durationSecs, endAtSecs: $endAtSecs)';
}

@immutable
class ProctoringSchedule {
  const ProctoringSchedule({
    required this.examDurationSecs,
    required this.photos,
    required this.audioClips,
  });

  static const ProctoringSchedule empty = ProctoringSchedule(
    examDurationSecs: 0,
    photos: [],
    audioClips: [],
  );

  final int examDurationSecs;
  final List<ScheduledPhotoEvent> photos;
  final List<ScheduledAudioEvent> audioClips;

  bool get isEmpty => photos.isEmpty && audioClips.isEmpty;
}

class ProctoringScheduleGenerator {
  const ProctoringScheduleGenerator._();

  static const int defaultPhotoCount = 5;
  static const int defaultAudioClipCount = 5;
  static const int defaultAudioClipDurationSecs = 30;
  static const int minPhotoGapSecs = 5;
  static const int minAudioGapSecs = 5;

  /// [overallDurationSecs] অনুযায়ী নন-ওভারল্যাপিং র‍্যান্ডম ছবি ও অডিও শিডিউল তৈরি করে।
  static ProctoringSchedule generate({
    required int overallDurationSecs,
    int targetPhotoCount = defaultPhotoCount,
    int targetAudioClipCount = defaultAudioClipCount,
    int targetAudioClipDurationSecs = defaultAudioClipDurationSecs,
    Random? random,
  }) {
    if (overallDurationSecs <= 0) {
      return ProctoringSchedule.empty;
    }

    final rng = random ?? Random.secure();

    final photos = _buildPhotoSchedule(
      totalSecs: overallDurationSecs,
      targetCount: targetPhotoCount,
      rng: rng,
    );

    final audioClips = _buildAudioSchedule(
      totalSecs: overallDurationSecs,
      targetCount: targetAudioClipCount,
      targetDurationSecs: targetAudioClipDurationSecs,
      rng: rng,
    );

    return ProctoringSchedule(
      examDurationSecs: overallDurationSecs,
      photos: photos,
      audioClips: audioClips,
    );
  }

  static List<ScheduledPhotoEvent> _buildPhotoSchedule({
    required int totalSecs,
    required int targetCount,
    required Random rng,
  }) {
    if (targetCount <= 0 || totalSecs < 2) {
      return const [];
    }

    final startBuffer = min(5, max(1, totalSecs ~/ 10));
    final endBuffer = min(5, max(1, totalSecs ~/ 10));
    final usableSecs = totalSecs - startBuffer - endBuffer;

    if (usableSecs <= 0) {
      return [
        ScheduledPhotoEvent(index: 0, triggerAtSecs: max(1, totalSecs ~/ 2)),
      ];
    }

    final maxPhotos = (usableSecs ~/ minPhotoGapSecs) + 1;
    final photoCount = min(targetCount, max(1, maxPhotos));

    if (photoCount == 1) {
      final offset = rng.nextInt(usableSecs + 1);
      return [
        ScheduledPhotoEvent(index: 0, triggerAtSecs: startBuffer + offset),
      ];
    }

    final minSpan = (photoCount - 1) * minPhotoGapSecs;
    final slack = max(0, usableSecs - minSpan);
    final distributedSlack = _distributeIntRandomly(
      total: slack,
      buckets: photoCount + 1,
      rng: rng,
    );

    final events = <ScheduledPhotoEvent>[];
    var cursor = startBuffer + distributedSlack[0];
    for (var i = 0; i < photoCount; i++) {
      events.add(ScheduledPhotoEvent(index: i, triggerAtSecs: cursor));
      if (i < photoCount - 1) {
        cursor += minPhotoGapSecs + distributedSlack[i + 1];
      }
    }

    return List.unmodifiable(events);
  }

  static List<ScheduledAudioEvent> _buildAudioSchedule({
    required int totalSecs,
    required int targetCount,
    required int targetDurationSecs,
    required Random rng,
  }) {
    // ৬ সেকেন্ডের কম সময়ের এক্সামে অডিও শুরু/বন্ধ করার রেস-কন্ডিশন এড়াতে স্কিপ করা হয়
    if (targetCount <= 0 || targetDurationSecs <= 0 || totalSecs < 6) {
      return const [];
    }

    const startBuffer = 3;
    final endBuffer = totalSecs >= 60 ? 5 : 3;
    final usableSecs = totalSecs - startBuffer - endBuffer;

    // ১) স্বাভাবিক বা মাঝারি-ছোট এক্সাম: পূর্ণ targetDurationSecs (৩০ সেকেন্ড) ক্লিপ ধরে এমন সর্বোচ্চ সংখ্যা
    final maxFullClips = usableSecs >= targetDurationSecs
        ? (usableSecs + minAudioGapSecs) ~/
        (targetDurationSecs + minAudioGapSecs)
        : 0;

    if (maxFullClips >= 1) {
      final clipCount = min(targetCount, maxFullClips);
      final requiredSecs =
          (clipCount * targetDurationSecs) + ((clipCount - 1) * minAudioGapSecs);
      final slack = max(0, usableSecs - requiredSecs);

      final distributedSlack = _distributeIntRandomly(
        total: slack,
        buckets: clipCount + 1,
        rng: rng,
      );

      final clips = <ScheduledAudioEvent>[];
      var cursor = startBuffer + distributedSlack[0];
      for (var i = 0; i < clipCount; i++) {
        clips.add(
          ScheduledAudioEvent(
            index: i,
            startAtSecs: cursor,
            durationSecs: targetDurationSecs,
          ),
        );
        cursor += targetDurationSecs + minAudioGapSecs + distributedSlack[i + 1];
      }

      return List.unmodifiable(clips);
    }

    // ২) অতি ছোট এক্সাম (৬s - ৩৫s): duration কমিয়ে ১টি নিরাপদ নন-ওভারল্যাপিং ক্লিপ
    const shortStartBuffer = 2;
    const shortEndBuffer = 2;
    final adaptedDuration =
    min(targetDurationSecs, totalSecs - shortStartBuffer - shortEndBuffer);

    if (adaptedDuration < 2) {
      return const [];
    }

    return List.unmodifiable([
      ScheduledAudioEvent(
        index: 0,
        startAtSecs: shortStartBuffer,
        durationSecs: adaptedDuration,
      ),
    ]);
  }

  /// [total] পূর্ণসংখ্যাকে [buckets] সংখ্যক ভাগে র‍্যান্ডম ওয়েট অনুযায়ী ভাগ করে,
  /// যাতে সব ভাগের যোগফল হুবহু [total] হয়।
  static List<int> _distributeIntRandomly({
    required int total,
    required int buckets,
    required Random rng,
  }) {
    if (buckets <= 0) return const [];
    if (total <= 0) return List<int>.filled(buckets, 0);

    final weights = List<double>.generate(
      buckets,
          (_) => 0.25 + rng.nextDouble(),
    );
    final weightSum = weights.fold<double>(0, (sum, w) => sum + w);

    final allocations = List<int>.filled(buckets, 0);
    var assigned = 0;

    for (var i = 0; i < buckets; i++) {
      final share = ((weights[i] / weightSum) * total).floor();
      allocations[i] = share;
      assigned += share;
    }

    var remainder = total - assigned;
    while (remainder > 0) {
      allocations[rng.nextInt(buckets)] += 1;
      remainder -= 1;
    }

    return allocations;
  }
}