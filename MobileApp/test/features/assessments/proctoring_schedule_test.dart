import 'dart:math';

import 'package:flutter_test/flutter_test.dart';
import 'package:talentgraph/features/assessments/domain/proctoring_schedule.dart';

void main() {
  group('ProctoringScheduleGenerator', () {
    test(
      'standard 300s exam schedules 5 photos and 5x30s non-overlapping audio clips with buffers and gaps',
      () {
        for (var seed = 0; seed < 20; seed++) {
          final schedule = ProctoringScheduleGenerator.generate(
            overallDurationSecs: 300,
            random: Random(seed),
          );

          expect(schedule.examDurationSecs, 300);
          expect(schedule.isEmpty, isFalse);

          // Photos: 5 events within [5, 295], strictly ordered with >= 5s gap
          expect(schedule.photos, hasLength(5));
          for (var i = 0; i < schedule.photos.length; i++) {
            final photo = schedule.photos[i];
            expect(photo.index, i);
            expect(photo.triggerAtSecs, greaterThanOrEqualTo(5));
            expect(photo.triggerAtSecs, lessThanOrEqualTo(295));
            if (i > 0) {
              final gap =
                  photo.triggerAtSecs - schedule.photos[i - 1].triggerAtSecs;
              expect(
                gap,
                greaterThanOrEqualTo(ProctoringScheduleGenerator.minPhotoGapSecs),
              );
            }
          }

          // Audio: 5x30s non-overlapping clips within [3, 295] (5s endBuffer), >= 5s gap
          expect(schedule.audioClips, hasLength(5));
          for (var i = 0; i < schedule.audioClips.length; i++) {
            final clip = schedule.audioClips[i];
            expect(clip.index, i);
            expect(clip.durationSecs, 30);
            expect(clip.startAtSecs, greaterThanOrEqualTo(3));
            expect(clip.endAtSecs, lessThanOrEqualTo(295));
            if (i > 0) {
              final prev = schedule.audioClips[i - 1];
              expect(clip.startAtSecs, greaterThan(prev.endAtSecs));
              expect(
                clip.startAtSecs - prev.endAtSecs,
                greaterThanOrEqualTo(ProctoringScheduleGenerator.minAudioGapSecs),
              );
            }
          }
        }
      },
    );

    test('short 90s exam respects 5s end buffer and non-overlapping constraints', () {
      for (var seed = 0; seed < 10; seed++) {
        final schedule = ProctoringScheduleGenerator.generate(
          overallDurationSecs: 90,
          random: Random(seed),
        );

        expect(schedule.photos, hasLength(5));
        for (var i = 0; i < schedule.photos.length; i++) {
          final photo = schedule.photos[i];
          expect(photo.triggerAtSecs, greaterThanOrEqualTo(5));
          expect(photo.triggerAtSecs, lessThanOrEqualTo(85));
          if (i > 0) {
            expect(
              photo.triggerAtSecs - schedule.photos[i - 1].triggerAtSecs,
              greaterThanOrEqualTo(ProctoringScheduleGenerator.minPhotoGapSecs),
            );
          }
        }

        // usableSecs = 90 - 3 - 5 = 82 => fits 2 full 30s clips (30 + 5 + 30 = 65 <= 82)
        expect(schedule.audioClips, hasLength(2));
        for (var i = 0; i < schedule.audioClips.length; i++) {
          final clip = schedule.audioClips[i];
          expect(clip.durationSecs, 30);
          expect(clip.startAtSecs, greaterThanOrEqualTo(3));
          expect(clip.endAtSecs, lessThanOrEqualTo(85));
          if (i > 0) {
            final prev = schedule.audioClips[i - 1];
            expect(
              clip.startAtSecs - prev.endAtSecs,
              greaterThanOrEqualTo(ProctoringScheduleGenerator.minAudioGapSecs),
            );
          }
        }
      }
    });

    test('60s boundary exam enforces 5s audio endBuffer', () {
      for (var seed = 0; seed < 10; seed++) {
        final schedule = ProctoringScheduleGenerator.generate(
          overallDurationSecs: 60,
          random: Random(seed),
        );

        expect(schedule.audioClips, hasLength(1));
        final clip = schedule.audioClips.single;
        expect(clip.durationSecs, 30);
        expect(clip.startAtSecs, greaterThanOrEqualTo(3));
        expect(clip.endAtSecs, lessThanOrEqualTo(55));
      }
    });

    test('short 45s exam adapts counts and uses 3s audio endBuffer (<60s)', () {
      for (var seed = 0; seed < 10; seed++) {
        final schedule = ProctoringScheduleGenerator.generate(
          overallDurationSecs: 45,
          random: Random(seed),
        );

        // Photos: startBuffer = 4, endBuffer = 4, usableSecs = 37 => 5 photos fit
        expect(schedule.photos, hasLength(5));
        for (var i = 0; i < schedule.photos.length; i++) {
          final photo = schedule.photos[i];
          expect(photo.triggerAtSecs, greaterThanOrEqualTo(4));
          expect(photo.triggerAtSecs, lessThanOrEqualTo(41));
          if (i > 0) {
            expect(
              photo.triggerAtSecs - schedule.photos[i - 1].triggerAtSecs,
              greaterThanOrEqualTo(ProctoringScheduleGenerator.minPhotoGapSecs),
            );
          }
        }

        // Audio: usableSecs = 45 - 3 - 3 = 39 => 1 full 30s clip in [3, 42]
        expect(schedule.audioClips, hasLength(1));
        final clip = schedule.audioClips.single;
        expect(clip.durationSecs, 30);
        expect(clip.startAtSecs, greaterThanOrEqualTo(3));
        expect(clip.endAtSecs, lessThanOrEqualTo(42));
      }
    });

    test('short 20s exam caps photo count and creates 1 adapted audio clip', () {
      final schedule = ProctoringScheduleGenerator.generate(
        overallDurationSecs: 20,
        random: Random(7),
      );

      // Photos: startBuffer = 2, endBuffer = 2, usableSecs = 16 => maxPhotos = 4
      expect(schedule.photos, hasLength(4));
      for (var i = 0; i < schedule.photos.length; i++) {
        final photo = schedule.photos[i];
        expect(photo.triggerAtSecs, greaterThanOrEqualTo(2));
        expect(photo.triggerAtSecs, lessThanOrEqualTo(18));
        if (i > 0) {
          expect(
            photo.triggerAtSecs - schedule.photos[i - 1].triggerAtSecs,
            greaterThanOrEqualTo(ProctoringScheduleGenerator.minPhotoGapSecs),
          );
        }
      }

      // Audio: falls back to short-exam single clip [2, 18]
      expect(schedule.audioClips, hasLength(1));
      final clip = schedule.audioClips.single;
      expect(clip.index, 0);
      expect(clip.startAtSecs, 2);
      expect(clip.durationSecs, 16);
      expect(clip.endAtSecs, 18);
    });

    test('zero, negative, and tiny durations (<6s) behave safely', () {
      final zeroSchedule = ProctoringScheduleGenerator.generate(
        overallDurationSecs: 0,
        random: Random(1),
      );
      expect(zeroSchedule.isEmpty, isTrue);
      expect(zeroSchedule.examDurationSecs, 0);
      expect(zeroSchedule.photos, isEmpty);
      expect(zeroSchedule.audioClips, isEmpty);

      final negativeSchedule = ProctoringScheduleGenerator.generate(
        overallDurationSecs: -15,
        random: Random(1),
      );
      expect(negativeSchedule.isEmpty, isTrue);
      expect(negativeSchedule.photos, isEmpty);
      expect(negativeSchedule.audioClips, isEmpty);

      final oneSecSchedule = ProctoringScheduleGenerator.generate(
        overallDurationSecs: 1,
        random: Random(1),
      );
      expect(oneSecSchedule.isEmpty, isTrue);
      expect(oneSecSchedule.photos, isEmpty);
      expect(oneSecSchedule.audioClips, isEmpty);

      final twoSecSchedule = ProctoringScheduleGenerator.generate(
        overallDurationSecs: 2,
        random: Random(1),
      );
      expect(twoSecSchedule.audioClips, isEmpty);
      expect(twoSecSchedule.photos, hasLength(1));
      expect(twoSecSchedule.photos.single.triggerAtSecs, 1);

      final fiveSecSchedule = ProctoringScheduleGenerator.generate(
        overallDurationSecs: 5,
        random: Random(1),
      );
      expect(fiveSecSchedule.audioClips, isEmpty);
      expect(fiveSecSchedule.photos, hasLength(1));
      expect(fiveSecSchedule.photos.single.triggerAtSecs, inInclusiveRange(1, 4));
    });

    test('custom remaining target counts are respected', () {
      final partial = ProctoringScheduleGenerator.generate(
        overallDurationSecs: 300,
        targetPhotoCount: 2,
        targetAudioClipCount: 3,
        random: Random(123),
      );
      expect(partial.photos, hasLength(2));
      expect(partial.audioClips, hasLength(3));

      final emptyTargets = ProctoringScheduleGenerator.generate(
        overallDurationSecs: 300,
        targetPhotoCount: 0,
        targetAudioClipCount: 0,
        random: Random(123),
      );
      expect(emptyTargets.isEmpty, isTrue);
      expect(emptyTargets.photos, isEmpty);
      expect(emptyTargets.audioClips, isEmpty);
    });

    test('seeded Random produces deterministic schedules', () {
      final first = ProctoringScheduleGenerator.generate(
        overallDurationSecs: 300,
        random: Random(42),
      );
      final second = ProctoringScheduleGenerator.generate(
        overallDurationSecs: 300,
        random: Random(42),
      );
      final different = ProctoringScheduleGenerator.generate(
        overallDurationSecs: 300,
        random: Random(99),
      );

      expect(
        first.photos.map((e) => e.triggerAtSecs).toList(),
        equals(second.photos.map((e) => e.triggerAtSecs).toList()),
      );
      expect(
        first.audioClips
            .map((e) => (e.startAtSecs, e.durationSecs, e.endAtSecs))
            .toList(),
        equals(
          second.audioClips
              .map((e) => (e.startAtSecs, e.durationSecs, e.endAtSecs))
              .toList(),
        ),
      );

      final samePhotosAcrossSeeds =
          first.photos.map((e) => e.triggerAtSecs).toString() ==
          different.photos.map((e) => e.triggerAtSecs).toString();
      final sameAudioAcrossSeeds =
          first.audioClips.map((e) => e.startAtSecs).toString() ==
          different.audioClips.map((e) => e.startAtSecs).toString();
      expect(samePhotosAcrossSeeds && sameAudioAcrossSeeds, isFalse);
    });
  });
}
