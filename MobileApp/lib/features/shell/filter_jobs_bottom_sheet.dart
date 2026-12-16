import 'package:flutter/material.dart';
import 'package:talentgraph/app/theme/tg_colors.dart';

abstract final class JobFilterKeys {
  static const workArrangement = 'workArrangement';
  static const experienceLevel = 'experienceLevel';
  static const jobType = 'jobType';
  static const assessmentFormat = 'assessmentFormat';
  static const datePosted = 'datePosted';
  static const skillCategory = 'skillCategory';
}

abstract final class JobFilterOptions {
  static const remote = 'Remote';
  static const hybrid = 'Hybrid';
  static const onsite = 'On-site';

  static const entry = 'Entry';
  static const midLevel = 'Mid-level';
  static const senior = 'Senior';
  static const staffPrincipal = 'Staff & Principal';

  static const fullTime = 'Full-time';
  static const contract = 'Contract';
  static const partTime = 'Part-time';
  static const internship = 'Internship';

  static const timedAssessment = 'Timed Assessment';
  static const profileReviewOnly = 'Profile Review Only';

  static const last24Hours = 'Last 24 hours';
  static const last7Days = 'Last 7 days';
  static const last30Days = 'Last 30 days';

  static const workArrangementOptions = [remote, hybrid, onsite];
  static const experienceLevelOptions = [
    entry,
    midLevel,
    senior,
    staffPrincipal,
  ];
  static const jobTypeOptions = [fullTime, contract, partTime, internship];
  static const assessmentFormatOptions = [
    timedAssessment,
    profileReviewOnly,
  ];
  static const datePostedOptions = [last24Hours, last7Days, last30Days];
}

class FilterJobsBottomSheet extends StatefulWidget {
  const FilterJobsBottomSheet({
    super.key,
    required this.activeFilters,
    this.availableCategories = const [],
    this.totalRolesCount,
    this.onRemoveFilterChip,
    this.onApplyFilters,
    this.onResetFilters,
  });

  final Map<String, Set<String>> activeFilters;
  final List<String> availableCategories;
  final int? totalRolesCount;
  final ValueChanged<String>? onRemoveFilterChip;
  final ValueChanged<Map<String, Set<String>>>? onApplyFilters;
  final VoidCallback? onResetFilters;

  @override
  State<FilterJobsBottomSheet> createState() => _FilterJobsBottomSheetState();
}

class _FilterJobsBottomSheetState extends State<FilterJobsBottomSheet> {
  late Map<String, Set<String>> _filters;

  @override
  void initState() {
    super.initState();
    _filters = _copyFilters(widget.activeFilters);
  }

  Map<String, Set<String>> _copyFilters(Map<String, Set<String>> source) {
    final copy = <String, Set<String>>{};
    source.forEach((key, values) {
      if (values.isNotEmpty) {
        copy[key] = Set<String>.from(values);
      }
    });
    return copy;
  }

  void _toggle(String category, String value, {bool singleSelect = false}) {
    setState(() {
      final set = Set<String>.from(_filters[category] ?? {});
      if (set.contains(value)) {
        set.remove(value);
      } else {
        if (singleSelect) {
          set.clear();
        }
        set.add(value);
      }
      if (set.isEmpty) {
        _filters.remove(category);
      } else {
        _filters[category] = set;
      }
    });
  }

  int _activeCount() {
    int count = 0;
    for (final set in _filters.values) {
      count += set.length;
    }
    return count;
  }

  Widget _buildSection(
    BuildContext context,
    String title,
    List<String> options,
    String category, {
    bool singleSelect = false,
  }) {
    final tokens = Theme.of(context).extension<TgColors>()!;
    final selected = _filters[category] ?? const <String>{};

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          title,
          style: TextStyle(
            fontSize: 14,
            fontWeight: FontWeight.w600,
            color: tokens.text,
          ),
        ),
        const SizedBox(height: 8),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children:
              options.map((option) {
                final isSelected = selected.contains(option);
                return FilterChip(
                  label: Text(
                    option,
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w500,
                      color:
                          isSelected ? tokens.onPrimary : tokens.textSecondary,
                      height: 1.0,
                    ),
                  ),
                  selected: isSelected,
                  onSelected:
                      (_) => _toggle(
                        category,
                        option,
                        singleSelect: singleSelect,
                      ),
                  showCheckmark: false,
                  backgroundColor: tokens.surfaceContainer,
                  selectedColor: tokens.brand,
                  checkmarkColor: tokens.onPrimary,
                  side: BorderSide(
                    color: isSelected ? tokens.brand : tokens.border,
                    width: 1,
                  ),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(8),
                  ),
                  padding: const EdgeInsets.symmetric(
                    horizontal: 12,
                    vertical: 10,
                  ),
                  labelPadding: EdgeInsets.zero,
                  materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
                  visualDensity: VisualDensity.compact,
                );
              }).toList(),
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final tokens = Theme.of(context).extension<TgColors>()!;
    final applyLabel =
        widget.totalRolesCount != null
            ? 'Show ${widget.totalRolesCount} Roles →'
            : 'Apply Filters →';

    return DraggableScrollableSheet(
      expand: false,
      initialChildSize: 0.85,
      maxChildSize: 0.95,
      minChildSize: 0.5,
      builder: (context, scrollController) {
        return Container(
          decoration: BoxDecoration(
            color: tokens.surface,
            border: Border.all(color: tokens.border, width: 1),
            borderRadius: const BorderRadius.only(
              topLeft: Radius.circular(12),
              topRight: Radius.circular(12),
            ),
          ),
          padding: const EdgeInsets.all(16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const SizedBox(height: 12),
              Container(
                width: 32,
                height: 4,
                decoration: BoxDecoration(
                  color: tokens.border.withValues(alpha: 0.5),
                  borderRadius: BorderRadius.circular(2),
                ),
              ),
              const SizedBox(height: 20),
              Row(
                children: [
                  Expanded(
                    child: Text(
                      'Filter Jobs',
                      style: TextStyle(
                        fontSize: 18,
                        fontWeight: FontWeight.w600,
                        color: tokens.text,
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 8,
                      vertical: 4,
                    ),
                    decoration: BoxDecoration(
                      color: tokens.brand.withValues(alpha: 0.1),
                      borderRadius: BorderRadius.circular(6),
                    ),
                    child: Text(
                      '${_activeCount()} active',
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w600,
                        color: tokens.brand,
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  IconButton(
                    icon: const Icon(Icons.close),
                    onPressed: () => Navigator.of(context).pop(),
                    constraints: const BoxConstraints.tightFor(
                      width: 48,
                      height: 48,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 24),
              Expanded(
                child: SingleChildScrollView(
                  controller: scrollController,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      _buildSection(
                        context,
                        'Work Arrangement',
                        JobFilterOptions.workArrangementOptions,
                        JobFilterKeys.workArrangement,
                      ),
                      const SizedBox(height: 20),
                      _buildSection(
                        context,
                        'Experience Level',
                        JobFilterOptions.experienceLevelOptions,
                        JobFilterKeys.experienceLevel,
                      ),
                      const SizedBox(height: 20),
                      _buildSection(
                        context,
                        'Job Type',
                        JobFilterOptions.jobTypeOptions,
                        JobFilterKeys.jobType,
                      ),
                      const SizedBox(height: 20),
                      _buildSection(
                        context,
                        'Assessment Format',
                        JobFilterOptions.assessmentFormatOptions,
                        JobFilterKeys.assessmentFormat,
                      ),
                      const SizedBox(height: 20),
                      _buildSection(
                        context,
                        'Date Posted',
                        JobFilterOptions.datePostedOptions,
                        JobFilterKeys.datePosted,
                        singleSelect: true,
                      ),
                      if (widget.availableCategories.isNotEmpty) ...[
                        const SizedBox(height: 20),
                        _buildSection(
                          context,
                          'Skill Category',
                          widget.availableCategories,
                          JobFilterKeys.skillCategory,
                        ),
                      ],
                      const SizedBox(height: 32),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 16),
              SafeArea(
                top: false,
                child: IntrinsicHeight(
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Expanded(
                        flex: 2,
                        child: OutlinedButton(
                          onPressed: () {
                            setState(() => _filters.clear());
                            widget.onResetFilters?.call();
                            Navigator.of(
                              context,
                            ).pop<Map<String, Set<String>>>(
                              <String, Set<String>>{},
                            );
                          },
                          style: OutlinedButton.styleFrom(
                            minimumSize: const Size(0, 48),
                            padding: const EdgeInsets.symmetric(horizontal: 12),
                            side: BorderSide(color: tokens.border, width: 1),
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(8),
                            ),
                          ),
                          child: Text(
                            'Reset all (${_activeCount()})',
                            maxLines: 1,
                            softWrap: false,
                            overflow: TextOverflow.ellipsis,
                            textAlign: TextAlign.center,
                            style: TextStyle(
                              fontSize: 14,
                              fontWeight: FontWeight.w500,
                              color: tokens.text,
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        flex: 3,
                        child: FilledButton(
                          onPressed: () {
                            final applied = _copyFilters(_filters);
                            widget.onApplyFilters?.call(applied);
                            Navigator.of(
                              context,
                            ).pop<Map<String, Set<String>>>(applied);
                          },
                          style: FilledButton.styleFrom(
                            backgroundColor: tokens.brand,
                            foregroundColor: tokens.onPrimary,
                            minimumSize: const Size(0, 48),
                            padding: const EdgeInsets.symmetric(horizontal: 12),
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(8),
                            ),
                          ),
                          child: Text(
                            applyLabel,
                            maxLines: 1,
                            softWrap: false,
                            overflow: TextOverflow.ellipsis,
                            textAlign: TextAlign.center,
                            style: const TextStyle(
                              fontSize: 14,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 20),
            ],
          ),
        );
      },
    );
  }
}
