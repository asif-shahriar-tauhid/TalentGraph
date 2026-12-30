import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:talentgraph/app/theme/tg_colors.dart';
import 'package:talentgraph/core/data/repositories.dart';
import 'package:talentgraph/features/shell/filter_jobs_bottom_sheet.dart';
import 'package:talentgraph/features/shell/job_brief_model.dart';
import 'package:talentgraph/features/shell/job_detail_screen.dart';

typedef JobFilters = Map<String, Set<String>>;

int compareRecommendedJobs(JobBriefModel a, JobBriefModel b) {
  if (a.isVerified != b.isVerified) {
    return a.isVerified ? -1 : 1;
  }
  if (a.evidenceTrailActive != b.evidenceTrailActive) {
    return a.evidenceTrailActive ? -1 : 1;
  }
  final aCreated = a.createdAt;
  final bCreated = b.createdAt;
  if (aCreated != null && bCreated != null) {
    final cmp = bCreated.compareTo(aCreated);
    if (cmp != 0) return cmp;
  } else if (aCreated != null) {
    return -1;
  } else if (bCreated != null) {
    return 1;
  }
  return 0;
}

List<JobBriefModel> sortRecommendedJobs(List<JobBriefModel> jobs) {
  if (jobs.length <= 1) {
    return List<JobBriefModel>.of(jobs);
  }
  final indexed = List.generate(
    jobs.length,
    (index) => (index: index, job: jobs[index]),
  );
  indexed.sort((a, b) {
    final cmp = compareRecommendedJobs(a.job, b.job);
    return cmp != 0 ? cmp : a.index.compareTo(b.index);
  });
  return [for (final entry in indexed) entry.job];
}

class JobsDiscoveryScreen extends ConsumerStatefulWidget {
  const JobsDiscoveryScreen({
    super.key,
    this.onThemeToggle,
    this.onSearchChanged,
    this.onFeedTabChanged,
    this.onRemoveFilterChip,
    this.onApplyFilters,
    this.onResetFilters,
    this.onToggleBookmark,
    this.onViewJobDetails,
    this.onBottomNavTap,
  });

  final VoidCallback? onThemeToggle;
  final ValueChanged<String>? onSearchChanged;
  final ValueChanged<int>? onFeedTabChanged;
  final ValueChanged<String>? onRemoveFilterChip;
  final ValueChanged<JobFilters>? onApplyFilters;
  final VoidCallback? onResetFilters;
  final ValueChanged<String>? onToggleBookmark;
  final ValueChanged<String>? onViewJobDetails;
  final ValueChanged<int>? onBottomNavTap;

  @override
  ConsumerState<JobsDiscoveryScreen> createState() =>
      _JobsDiscoveryScreenState();
}

class _JobsDiscoveryScreenState extends ConsumerState<JobsDiscoveryScreen> {
  final TextEditingController _searchController = TextEditingController();
  String _searchQuery = '';
  JobFilters _activeFilters = {};
  int _selectedFeedTab = 0; // 0 = All Jobs, 1 = Recommended, 2 = Saved Jobs

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) {
        ref.read(jobsListProvider.notifier).refreshIfStale();
      }
    });
  }

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  int get _activeFilterCount =>
      _activeFilters.values.fold<int>(0, (sum, set) => sum + set.length);

  bool get _hasActiveSearchOrFilters =>
      _searchQuery.trim().isNotEmpty || _activeFilterCount > 0;

  List<String> _extractAvailableCategories(List<JobBriefModel> jobs) {
    final categories = <String>{};
    for (final job in jobs) {
      for (final category in job.skillCategories) {
        final trimmed = category.trim();
        if (trimmed.isNotEmpty) {
          categories.add(trimmed);
        }
      }
    }
    final sorted = categories.toList()
      ..sort((a, b) => a.toLowerCase().compareTo(b.toLowerCase()));
    return sorted;
  }

  List<JobBriefModel> _filteredJobs(List<JobBriefModel> jobs) {
    final now = DateTime.now();
    final filtered =
        jobs.where((job) {
          // Feed tab filter
          if (_selectedFeedTab == 2) {
            // Saved Jobs: bookmarked
            if (!job.isBookmarked) return false;
          }

      // Search filter: match title, company, skills, or categories (case-insensitive)
      if (_searchQuery.trim().isNotEmpty) {
        final q = _searchQuery.trim().toLowerCase();
        final matchesTitle = job.title.toLowerCase().contains(q);
        final matchesCompany = job.company.toLowerCase().contains(q);
        final matchesSkills = job.searchableSkills.any(
          (skill) => skill.toLowerCase().contains(q),
        );
        final matchesCategories = job.skillCategories.any(
          (category) => category.toLowerCase().contains(q),
        );
        if (!matchesTitle &&
            !matchesCompany &&
            !matchesSkills &&
            !matchesCategories) {
          return false;
        }
      }

      // Work Arrangement filter (OR within category)
      final arrangements =
          _activeFilters[JobFilterKeys.workArrangement] ?? const <String>{};
      if (arrangements.isNotEmpty) {
        final jobArrangement = job.workArrangement.trim().toLowerCase();
        final matchesArrangement = arrangements.any(
          (selected) => selected.trim().toLowerCase() == jobArrangement,
        );
        if (!matchesArrangement) return false;
      }

      // Experience Level filter (OR within category)
      final levels =
          _activeFilters[JobFilterKeys.experienceLevel] ?? const <String>{};
      if (levels.isNotEmpty) {
        final jobLevel = job.level.trim().toLowerCase();
        final matchesLevel = levels.any(
          (selected) => selected.trim().toLowerCase() == jobLevel,
        );
        if (!matchesLevel) return false;
      }

      // Job Type filter (OR within category)
      final jobTypes =
          _activeFilters[JobFilterKeys.jobType] ?? const <String>{};
      if (jobTypes.isNotEmpty) {
        final jobType = job.jobType.trim().toLowerCase();
        final matchesType = jobTypes.any(
          (selected) => selected.trim().toLowerCase() == jobType,
        );
        if (!matchesType) return false;
      }

      // Assessment Format filter
      final formats =
          _activeFilters[JobFilterKeys.assessmentFormat] ?? const <String>{};
      if (formats.isNotEmpty) {
        final wantsTimed = formats.contains(JobFilterOptions.timedAssessment);
        final wantsProfileOnly = formats.contains(
          JobFilterOptions.profileReviewOnly,
        );
        if (wantsTimed && !wantsProfileOnly && !job.evidenceTrailActive) {
          return false;
        }
        if (wantsProfileOnly && !wantsTimed && job.evidenceTrailActive) {
          return false;
        }
      }

      // Date Posted filter
      final dateFilters =
          _activeFilters[JobFilterKeys.datePosted] ?? const <String>{};
      if (dateFilters.isNotEmpty) {
        final createdAt = job.createdAt;
        if (createdAt == null) return false;
        final age = now.difference(createdAt);
        final matchesDate = dateFilters.any((option) {
          return switch (option) {
            JobFilterOptions.last24Hours => age <= const Duration(hours: 24),
            JobFilterOptions.last7Days => age <= const Duration(days: 7),
            JobFilterOptions.last30Days => age <= const Duration(days: 30),
            _ => true,
          };
        });
        if (!matchesDate) return false;
      }

      // Skill Category filter
      final selectedCategories =
          _activeFilters[JobFilterKeys.skillCategory] ?? const <String>{};
      if (selectedCategories.isNotEmpty) {
        final jobCategoriesLower =
            job.skillCategories.map((c) => c.toLowerCase()).toSet();
        final matchesCategory = selectedCategories.any(
          (selected) => jobCategoriesLower.contains(selected.toLowerCase()),
        );
        if (!matchesCategory) return false;
      }

      return true;
    }).toList();
    if (_selectedFeedTab == 1) {
      return sortRecommendedJobs(filtered);
    }
    return filtered;
  }

  JobFilters _cleanFilters(JobFilters source) {
    final cleaned = <String, Set<String>>{};
    source.forEach((key, values) {
      if (values.isNotEmpty) {
        cleaned[key] = Set<String>.from(values);
      }
    });
    return cleaned;
  }

  void _toggleFilterOption(
    String category,
    String value, {
    bool singleSelect = false,
  }) {
    setState(() {
      final next = _cleanFilters(_activeFilters);
      final current = Set<String>.from(next[category] ?? const <String>{});
      final removed = current.contains(value);
      if (removed) {
        current.remove(value);
      } else {
        if (singleSelect) {
          current.clear();
        }
        current.add(value);
      }
      if (current.isEmpty) {
        next.remove(category);
      } else {
        next[category] = current;
      }
      _activeFilters = next;
      if (removed) {
        widget.onRemoveFilterChip?.call(value);
      }
    });
    if (_activeFilterCount == 0) {
      widget.onResetFilters?.call();
    } else {
      widget.onApplyFilters?.call(_cleanFilters(_activeFilters));
    }
  }

  Future<void> _openFilterSheet(List<JobBriefModel> loadedJobs) async {
    final availableCategories = _extractAvailableCategories(loadedJobs);
    final result = await showModalBottomSheet<JobFilters>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder:
          (context) => FilterJobsBottomSheet(
            activeFilters: _activeFilters,
            availableCategories: availableCategories,
            totalRolesCount: loadedJobs.length,
            onRemoveFilterChip: widget.onRemoveFilterChip,
            onApplyFilters: (_) {},
            onResetFilters: () {},
          ),
    );
    if (result != null && mounted) {
      final cleaned = _cleanFilters(result);
      setState(() => _activeFilters = cleaned);
      if (cleaned.isEmpty) {
        widget.onResetFilters?.call();
      } else {
        widget.onApplyFilters?.call(cleaned);
      }
    }
  }

  String _errorMessage(Object error) {
    if (error is DioException) {
      switch (error.type) {
        case DioExceptionType.connectionTimeout:
        case DioExceptionType.sendTimeout:
        case DioExceptionType.receiveTimeout:
        case DioExceptionType.connectionError:
          return 'Unable to reach TalentGraph. Check your connection and try again.';
        case DioExceptionType.badResponse:
          if (error.response?.statusCode == 401) {
            return 'Your session expired. Please sign in again.';
          }
          return 'Could not load jobs right now.';
        default:
          return 'Could not load jobs right now.';
      }
    }
    return 'Could not load jobs right now.';
  }

  Widget _buildEmptyState(
    BuildContext context,
    TgColors tokens, {
    required bool hasLoadedJobs,
  }) {
    final String title;
    final String subtitle;
    final IconData icon;

    if (!hasLoadedJobs) {
      title = 'No open roles right now';
      subtitle = 'Pull down to refresh for newly published opportunities';
      icon = Icons.work_outline;
    } else if (_selectedFeedTab == 2 &&
        _searchQuery.trim().isEmpty &&
        _activeFilterCount == 0) {
      title = 'No saved jobs yet';
      subtitle = 'Tap the bookmark icon on any role to save it here';
      icon = Icons.bookmark_border;
    } else {
      title = 'No jobs found';
      subtitle = 'Try adjusting your search or filters';
      icon = Icons.search_off;
    }

    return Center(
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 24),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(icon, size: 56, color: tokens.textSecondary),
            const SizedBox(height: 14),
            Text(
              title,
              style: TextStyle(
                fontSize: 18,
                fontWeight: FontWeight.w600,
                color: tokens.text,
              ),
            ),
            const SizedBox(height: 8),
            Text(
              subtitle,
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 14, color: tokens.textSecondary),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildErrorState(TgColors tokens, Object error) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 32, horizontal: 16),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.error_outline, size: 48, color: tokens.destructive),
            const SizedBox(height: 12),
            Text(
              'Could not load jobs',
              style: TextStyle(
                fontSize: 17,
                fontWeight: FontWeight.w600,
                color: tokens.text,
              ),
            ),
            const SizedBox(height: 8),
            Text(
              _errorMessage(error),
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 13.5, color: tokens.textSecondary),
            ),
            const SizedBox(height: 16),
            FilledButton(
              onPressed: () => ref.invalidate(jobsListProvider),
              style: FilledButton.styleFrom(
                backgroundColor: tokens.brand,
                foregroundColor: tokens.onPrimary,
              ),
              child: const Text('Retry'),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildPaginationFooter(
    TgColors tokens,
    JobsPaginationState pagination, {
    required int loadedCount,
  }) {
    if (!pagination.hasMore) {
      return const SizedBox.shrink();
    }
    if (pagination.isLoadingMore) {
      return Padding(
        padding: const EdgeInsets.only(top: 4, bottom: 16),
        child: Center(
          child: SizedBox(
            width: 24,
            height: 24,
            child: CircularProgressIndicator(
              strokeWidth: 2.5,
              color: tokens.brand,
            ),
          ),
        ),
      );
    }
    if (pagination.loadMoreError != null) {
      return Padding(
        padding: const EdgeInsets.only(top: 4, bottom: 16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              _errorMessage(pagination.loadMoreError!),
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 13, color: tokens.textSecondary),
            ),
            const SizedBox(height: 10),
            SizedBox(
              width: double.infinity,
              child: ConstrainedBox(
                constraints: const BoxConstraints(minHeight: 44),
                child: OutlinedButton(
                  onPressed: () => ref.read(jobsListProvider.notifier).loadMore(),
                  style: OutlinedButton.styleFrom(
                    foregroundColor: tokens.brand,
                    side: BorderSide(color: tokens.brand),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(8),
                    ),
                  ),
                  child: const Text(
                    'Retry',
                    style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
                  ),
                ),
              ),
            ),
          ],
        ),
      );
    }
    return Padding(
      padding: const EdgeInsets.only(top: 4, bottom: 16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (_hasActiveSearchOrFilters) ...[
            Text(
              'Showing loaded $loadedCount of ${pagination.total} roles — load more to search remaining pages',
              textAlign: TextAlign.center,
              softWrap: true,
              style: TextStyle(
                fontSize: 12,
                height: 1.35,
                color: tokens.textSecondary,
              ),
            ),
            const SizedBox(height: 8),
          ],
          SizedBox(
            width: double.infinity,
            child: ConstrainedBox(
              constraints: const BoxConstraints(minHeight: 48),
              child: OutlinedButton(
                onPressed: () => ref.read(jobsListProvider.notifier).loadMore(),
                style: OutlinedButton.styleFrom(
                  foregroundColor: tokens.brand,
                  side: BorderSide(color: tokens.border),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(8),
                  ),
                ),
                child: const Text(
                  'Load more jobs',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final tokens = Theme.of(context).extension<TgColors>()!;
    final jobsAsync = ref.watch(jobsListProvider);
    final pagination = ref.watch(jobsPaginationProvider);
    final applicationsAsync = ref.watch(applicationsListProvider);
    final appliedJobIds = ref.watch(appliedJobIdsProvider);
    final loadedJobs = jobsAsync.value ?? const <JobBriefModel>[];
    final filteredJobs = _filteredJobs(loadedJobs);
    final savedCount = loadedJobs.where((j) => j.isBookmarked).length;
    final showAppliedCount =
        !(applicationsAsync.isLoading && !applicationsAsync.hasValue);
    final showSavedCount = !(jobsAsync.isLoading && !jobsAsync.hasValue);

    return Scaffold(
      backgroundColor: tokens.canvas,
      body: Column(
        children: [
          Expanded(
            child: RefreshIndicator(
              color: tokens.brand,
              onRefresh:
                  () => Future.wait([
                    ref.read(jobsListProvider.notifier).refresh(),
                    ref.read(applicationsListProvider.notifier).refresh(),
                  ]),
              child: SingleChildScrollView(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: EdgeInsets.only(
                  left: _horizontalPadding(context),
                  right: _horizontalPadding(context),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const SizedBox(height: 16),
                    _buildDiscoveryHeader(
                      tokens,
                      jobsAsync,
                      loadedJobs,
                      pagination: pagination,
                      appliedCount: appliedJobIds.length,
                      showAppliedCount: showAppliedCount,
                    ),
                    const SizedBox(height: 16),
                    _buildSearchRow(context, tokens, loadedJobs),
                    const SizedBox(height: 16),
                    _buildFeedTabs(
                      context,
                      tokens,
                      savedCount,
                      showSavedCount: showSavedCount,
                    ),
                    const SizedBox(height: 16),
                    _buildActiveFilterChips(context, tokens, loadedJobs),
                    const SizedBox(height: 24),
                    jobsAsync.when(
                      loading:
                          () => Padding(
                            padding: const EdgeInsets.symmetric(vertical: 48),
                            child: Center(
                              child: CircularProgressIndicator(
                                color: tokens.brand,
                              ),
                            ),
                          ),
                      error: (error, _) => _buildErrorState(tokens, error),
                      data: (jobs) {
                        if (filteredJobs.isEmpty) {
                          return Column(
                            children: [
                              _buildEmptyState(
                                context,
                                tokens,
                                hasLoadedJobs: jobs.isNotEmpty,
                              ),
                              if (jobs.isNotEmpty && pagination.hasMore)
                                _buildPaginationFooter(
                                  tokens,
                                  pagination,
                                  loadedCount: jobs.length,
                                ),
                              const SizedBox(height: 24),
                            ],
                          );
                        }
                        return Column(
                          children: [
                            ...List.generate(filteredJobs.length, (index) {
                              final job = filteredJobs[index];
                              return _buildJobCard(
                                context,
                                tokens,
                                job,
                                isApplied: appliedJobIds.contains(job.jobId),
                              );
                            }),
                            _buildPaginationFooter(
                              tokens,
                              pagination,
                              loadedCount: jobs.length,
                            ),
                            const SizedBox(height: 24),
                          ],
                        );
                      },
                    ),
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildDiscoveryHeader(
    TgColors tokens,
    AsyncValue<List<JobBriefModel>> jobsAsync,
    List<JobBriefModel> loadedJobs, {
    required JobsPaginationState pagination,
    required int appliedCount,
    required bool showAppliedCount,
  }) {
    final String subtitle;
    if (jobsAsync.isLoading && !jobsAsync.hasValue) {
      subtitle = 'Loading opportunities...';
    } else if (jobsAsync.hasError && !jobsAsync.hasValue) {
      subtitle = 'Unable to load opportunities';
    } else {
      final count =
          pagination.total > loadedJobs.length
              ? pagination.total
              : loadedJobs.length;
      final noun = count == 1 ? 'opportunity' : 'opportunities';
      subtitle = '$count verified $noun';
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          'Find your next role',
          style: TextStyle(
            fontSize: 20,
            fontWeight: FontWeight.w600,
            color: tokens.text,
          ),
        ),
        const SizedBox(height: 4),
        Text(
          subtitle,
          style: TextStyle(
            fontSize: 12,
            fontWeight: FontWeight.w400,
            color: tokens.textSecondary,
          ),
        ),
        const SizedBox(height: 8),
        Align(
          alignment: Alignment.centerLeft,
          child: ActionChip(
            avatar: const Icon(Icons.assignment_outlined, size: 16),
            label: Text(showAppliedCount ? 'Applied ($appliedCount)' : 'Applied'),
            onPressed: () => context.push('/applied-jobs'),
          ),
        ),
      ],
    );
  }

  Widget _buildSearchRow(
    BuildContext context,
    TgColors tokens,
    List<JobBriefModel> loadedJobs,
  ) {
    final activeCount = _activeFilterCount;

    return Row(
      children: [
        Expanded(
          child: TextField(
            controller: _searchController,
            onChanged: (value) {
              setState(() => _searchQuery = value);
              widget.onSearchChanged?.call(value);
            },
            style: TextStyle(fontSize: 14, color: tokens.text),
            decoration: InputDecoration(
              hintText: 'Search by title, company, or skill...',
              hintStyle: TextStyle(fontSize: 14, color: tokens.textSecondary),
              prefixIcon: const Icon(Icons.search, size: 20),
              suffixIcon:
                  _searchQuery.isNotEmpty
                      ? IconButton(
                        icon: const Icon(Icons.cancel, size: 20),
                        onPressed: () {
                          _searchController.clear();
                          setState(() => _searchQuery = '');
                          widget.onSearchChanged?.call('');
                        },
                        constraints: const BoxConstraints.tightFor(
                          width: 32,
                          height: 32,
                        ),
                      )
                      : null,
              filled: true,
              fillColor: tokens.surface,
              contentPadding: const EdgeInsets.symmetric(
                horizontal: 16,
                vertical: 14,
              ),
              border: OutlineInputBorder(
                borderRadius: BorderRadius.circular(8),
                borderSide: BorderSide(color: tokens.border, width: 1),
              ),
              enabledBorder: OutlineInputBorder(
                borderRadius: BorderRadius.circular(8),
                borderSide: BorderSide(color: tokens.border, width: 1),
              ),
              focusedBorder: OutlineInputBorder(
                borderRadius: BorderRadius.circular(8),
                borderSide: BorderSide(color: tokens.focus, width: 1.5),
              ),
            ),
          ),
        ),
        const SizedBox(width: 8),
        SizedBox(
          width: 48,
          child: Stack(
            children: [
              FilledButton(
                onPressed: () => _openFilterSheet(loadedJobs),
                style: FilledButton.styleFrom(
                  backgroundColor: tokens.brand,
                  foregroundColor: tokens.onPrimary,
                  minimumSize: const Size(48, 48),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(8),
                  ),
                ),
                child: const Icon(Icons.tune, size: 20),
              ),
              if (activeCount > 0)
                Positioned(
                  right: 4,
                  top: 4,
                  child: Container(
                    width: 16,
                    height: 16,
                    decoration: BoxDecoration(
                      color: tokens.destructive,
                      borderRadius: BorderRadius.circular(8),
                      border: Border.all(color: tokens.canvas, width: 1),
                    ),
                    child: Center(
                      child: Text(
                        '$activeCount',
                        style: TextStyle(
                          fontSize: 10,
                          fontWeight: FontWeight.w600,
                          color: tokens.onPrimary,
                        ),
                      ),
                    ),
                  ),
                ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildFeedTabs(
    BuildContext context,
    TgColors tokens,
    int savedCount, {
    required bool showSavedCount,
  }) {
    final tabs = const ['All Jobs', 'Recommended', 'Saved Jobs'];

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SizedBox(
          height: 36,
          child: ListView.builder(
            scrollDirection: Axis.horizontal,
            itemCount: tabs.length,
            itemBuilder: (context, index) {
              final isActive = index == _selectedFeedTab;
              return GestureDetector(
                onTap: () {
                  setState(() => _selectedFeedTab = index);
                  widget.onFeedTabChanged?.call(index);
                },
                child: Container(
                  margin: const EdgeInsets.only(right: 10),
                  padding: const EdgeInsets.symmetric(
                    horizontal: 12,
                    vertical: 8,
                  ),
                  decoration: BoxDecoration(
                    color:
                        isActive ? tokens.surfaceContainer : Colors.transparent,
                    border: Border(
                      bottom: BorderSide(
                        color: isActive ? tokens.brand : Colors.transparent,
                        width: 6,
                      ),
                    ),
                  ),
                  alignment: Alignment.center,
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(
                        tabs[index],
                        style: TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w600,
                          color: isActive ? tokens.text : tokens.textSecondary,
                        ),
                      ),
                      if (index == 2 && showSavedCount) ...[
                        const SizedBox(width: 6),
                        Container(
                          width: 16,
                          height: 16,
                          decoration: BoxDecoration(
                            color: tokens.brand,
                            borderRadius: BorderRadius.circular(8),
                          ),
                          child: Center(
                            child: Text(
                              '$savedCount',
                              style: TextStyle(
                                fontSize: 9,
                                fontWeight: FontWeight.w600,
                                color: tokens.onPrimary,
                              ),
                            ),
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
              );
            },
          ),
        ),
      ],
    );
  }

  Widget _buildActiveFilterChips(
    BuildContext context,
    TgColors tokens,
    List<JobBriefModel> loadedJobs,
  ) {
    final arrangements =
        _activeFilters[JobFilterKeys.workArrangement] ?? const <String>{};
    final levels =
        _activeFilters[JobFilterKeys.experienceLevel] ?? const <String>{};
    final jobTypes = _activeFilters[JobFilterKeys.jobType] ?? const <String>{};
    final formats =
        _activeFilters[JobFilterKeys.assessmentFormat] ?? const <String>{};
    final dates = _activeFilters[JobFilterKeys.datePosted] ?? const <String>{};
    final categories =
        _activeFilters[JobFilterKeys.skillCategory] ?? const <String>{};

    const pinnedArrangements = {
      JobFilterOptions.remote,
      JobFilterOptions.hybrid,
    };

    final chips = <Widget>[
      _buildFilterChip(
        tokens,
        label: JobFilterOptions.remote,
        isActive: arrangements.contains(JobFilterOptions.remote),
        onTap:
            () => _toggleFilterOption(
              JobFilterKeys.workArrangement,
              JobFilterOptions.remote,
            ),
      ),
      _buildFilterChip(
        tokens,
        label: JobFilterOptions.hybrid,
        isActive: arrangements.contains(JobFilterOptions.hybrid),
        onTap:
            () => _toggleFilterOption(
              JobFilterKeys.workArrangement,
              JobFilterOptions.hybrid,
            ),
      ),
      _buildFilterChip(
        tokens,
        label: JobFilterOptions.fullTime,
        isActive: jobTypes.contains(JobFilterOptions.fullTime),
        onTap:
            () => _toggleFilterOption(
              JobFilterKeys.jobType,
              JobFilterOptions.fullTime,
            ),
      ),
      _buildFilterChip(
        tokens,
        label: JobFilterOptions.timedAssessment,
        isActive: formats.contains(JobFilterOptions.timedAssessment),
        onTap:
            () => _toggleFilterOption(
              JobFilterKeys.assessmentFormat,
              JobFilterOptions.timedAssessment,
            ),
      ),
      for (final arrangement in arrangements)
        if (!pinnedArrangements.contains(arrangement))
          _buildFilterChip(
            tokens,
            label: arrangement,
            isActive: true,
            onTap:
                () => _toggleFilterOption(
                  JobFilterKeys.workArrangement,
                  arrangement,
                ),
          ),
      for (final level in JobFilterOptions.experienceLevelOptions)
        if (levels.contains(level))
          _buildFilterChip(
            tokens,
            label: level,
            isActive: true,
            onTap:
                () =>
                    _toggleFilterOption(JobFilterKeys.experienceLevel, level),
          ),
      for (final level in levels)
        if (!JobFilterOptions.experienceLevelOptions.contains(level))
          _buildFilterChip(
            tokens,
            label: level,
            isActive: true,
            onTap:
                () =>
                    _toggleFilterOption(JobFilterKeys.experienceLevel, level),
          ),
      for (final type in JobFilterOptions.jobTypeOptions)
        if (type != JobFilterOptions.fullTime && jobTypes.contains(type))
          _buildFilterChip(
            tokens,
            label: type,
            isActive: true,
            onTap: () => _toggleFilterOption(JobFilterKeys.jobType, type),
          ),
      for (final type in jobTypes)
        if (!JobFilterOptions.jobTypeOptions.contains(type))
          _buildFilterChip(
            tokens,
            label: type,
            isActive: true,
            onTap: () => _toggleFilterOption(JobFilterKeys.jobType, type),
          ),
      if (formats.contains(JobFilterOptions.profileReviewOnly))
        _buildFilterChip(
          tokens,
          label: JobFilterOptions.profileReviewOnly,
          isActive: true,
          onTap:
              () => _toggleFilterOption(
                JobFilterKeys.assessmentFormat,
                JobFilterOptions.profileReviewOnly,
              ),
        ),
      for (final dateOption in JobFilterOptions.datePostedOptions)
        if (dates.contains(dateOption))
          _buildFilterChip(
            tokens,
            label: dateOption,
            isActive: true,
            onTap:
                () => _toggleFilterOption(
                  JobFilterKeys.datePosted,
                  dateOption,
                  singleSelect: true,
                ),
          ),
      for (final category in categories)
        _buildFilterChip(
          tokens,
          label: category,
          isActive: true,
          onTap:
              () => _toggleFilterOption(JobFilterKeys.skillCategory, category),
        ),
      _buildFilterChip(
        tokens,
        label: 'All Filters',
        isActive: _activeFilterCount > 0,
        onTap: () => _openFilterSheet(loadedJobs),
      ),
    ];

    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      child: Row(children: chips),
    );
  }

  Widget _buildFilterChip(
    TgColors tokens, {
    required String label,
    required bool isActive,
    required VoidCallback onTap,
  }) {
    return Container(
      margin: const EdgeInsets.only(right: 8),
      child: ChoiceChip(
        label: Text(
          label,
          style: TextStyle(
            fontSize: 13,
            fontWeight: FontWeight.w500,
            color: isActive ? tokens.onPrimary : tokens.textSecondary,
            height: 1.0,
          ),
        ),
        selected: isActive,
        onSelected: (_) => onTap(),
        showCheckmark: false,
        backgroundColor: tokens.surfaceContainer,
        selectedColor: tokens.brand,
        side: BorderSide(
          color: isActive ? tokens.brand : tokens.border,
          width: 1,
        ),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
        labelPadding: EdgeInsets.zero,
        materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
        visualDensity: VisualDensity.compact,
      ),
    );
  }

  Widget _buildJobCard(
    BuildContext context,
    TgColors tokens,
    JobBriefModel job, {
    required bool isApplied,
  }) {
    return Container(
      margin: const EdgeInsets.only(bottom: 16),
      decoration: BoxDecoration(
        color: tokens.surface,
        border: Border.all(color: tokens.border, width: 1),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                // Row: title + bookmark + verified badge
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            job.title,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontSize: 18,
                              fontWeight: FontWeight.w600,
                              color: tokens.text,
                            ),
                          ),
                          if (job.isVerified) ...[
                            const SizedBox(height: 6),
                            Row(
                              crossAxisAlignment: CrossAxisAlignment.center,
                              children: [
                                Container(
                                  width: 14,
                                  height: 14,
                                  decoration: BoxDecoration(
                                    color: tokens.success,
                                    borderRadius: BorderRadius.circular(4),
                                  ),
                                  child: Icon(
                                    Icons.verified,
                                    size: 10,
                                    color: tokens.onPrimary,
                                  ),
                                ),
                                const SizedBox(width: 6),
                                Expanded(
                                  child: Text(
                                    job.company,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: TextStyle(
                                      fontSize: 14,
                                      fontWeight: FontWeight.w600,
                                      color: tokens.text,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ] else ...[
                            Text(
                              job.company,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                fontSize: 14,
                                fontWeight: FontWeight.w600,
                                color: tokens.text,
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),
                    if (isApplied) ...[
                      const SizedBox(width: 8),
                      Padding(
                        padding: const EdgeInsets.only(top: 10),
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 8,
                            vertical: 4,
                          ),
                          decoration: BoxDecoration(
                            color: tokens.success.withValues(alpha: 0.14),
                            border: Border.all(
                              color: tokens.success.withValues(alpha: 0.35),
                            ),
                            borderRadius: BorderRadius.circular(999),
                          ),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Icon(
                                Icons.check_circle,
                                size: 12,
                                color: tokens.success,
                              ),
                              const SizedBox(width: 4),
                              Text(
                                'Applied',
                                style: TextStyle(
                                  fontSize: 11,
                                  fontWeight: FontWeight.w600,
                                  color: tokens.success,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ],
                    GestureDetector(
                      onTap: () async {
                        await ref
                            .read(jobsListProvider.notifier)
                            .toggleBookmark(job.jobId);
                        ref.invalidate(jobDetailProvider(job.jobId));
                        widget.onToggleBookmark?.call(job.jobId);
                      },
                      child: SizedBox(
                        width: 48,
                        height: 48,
                        child: Icon(
                          job.isBookmarked
                              ? Icons.bookmark
                              : Icons.bookmark_border,
                          color:
                              job.isBookmarked
                                  ? tokens.brand
                                  : tokens.textSecondary,
                          size: 24,
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                // Metadata row
                Wrap(
                  spacing: 12,
                  runSpacing: 8,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    if (job.location.isNotEmpty)
                      Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(
                            Icons.public,
                            size: 14,
                            color: tokens.textSecondary,
                          ),
                          const SizedBox(width: 6),
                          Flexible(
                            child: Text(
                              job.location,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.w400,
                                color: tokens.textSecondary,
                              ),
                            ),
                          ),
                        ],
                      ),
                    if (job.workArrangement.isNotEmpty &&
                        !job.location.toLowerCase().contains(
                          job.workArrangement.toLowerCase(),
                        ))
                      Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(
                            Icons.work_outline,
                            size: 14,
                            color: tokens.textSecondary,
                          ),
                          const SizedBox(width: 6),
                          Text(
                            job.workArrangement,
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w400,
                              color: tokens.textSecondary,
                            ),
                          ),
                        ],
                      ),
                    if (job.jobType.isNotEmpty)
                      Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(
                            Icons.schedule,
                            size: 14,
                            color: tokens.textSecondary,
                          ),
                          const SizedBox(width: 6),
                          Text(
                            job.jobType,
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w400,
                              color: tokens.textSecondary,
                            ),
                          ),
                        ],
                      ),
                    if (job.level.isNotEmpty)
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 8,
                          vertical: 4,
                        ),
                        decoration: BoxDecoration(
                          color: tokens.surfaceContainer,
                          borderRadius: BorderRadius.circular(6),
                        ),
                        child: Text(
                          job.level,
                          style: TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w500,
                            color: tokens.textSecondary,
                          ),
                        ),
                      ),
                    Text(
                      job.postedAgo,
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w400,
                        color: tokens.textSecondary,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                // Summary
                Text(
                  job.summary,
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w400,
                    color: tokens.text,
                    height: 1.5,
                  ),
                ),
                if (job.skillChips.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children:
                        job.skillChips.map((chip) {
                          return Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 10,
                              vertical: 6,
                            ),
                            decoration: BoxDecoration(
                              color: tokens.surfaceContainer,
                              border: Border.all(
                                color: tokens.border,
                                width: 1,
                              ),
                              borderRadius: BorderRadius.circular(8),
                            ),
                            child: Text(
                              chip,
                              style: TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.w500,
                                color: tokens.textSecondary,
                              ),
                            ),
                          );
                        }).toList(),
                  ),
                ],
                const SizedBox(height: 16),
                // Evidence Trail status
                Row(
                  children: [
                    Container(
                      width: 8,
                      height: 8,
                      decoration: BoxDecoration(
                        color:
                            job.evidenceTrailActive
                                ? tokens.brand
                                : tokens.textSecondary,
                        shape: BoxShape.circle,
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        job.evidenceTrailText,
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w500,
                          color:
                              job.evidenceTrailActive
                                  ? tokens.brand
                                  : tokens.textSecondary,
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 16),
                // CTA button
                SizedBox(
                  width: double.infinity,
                  height: 48,
                  child: FilledButton(
                    onPressed: () {
                      if (widget.onViewJobDetails != null) {
                        widget.onViewJobDetails!(job.jobId);
                      } else {
                        context.push('/jobs/${job.jobId}');
                      }
                    },
                    style: FilledButton.styleFrom(
                      backgroundColor: tokens.brand,
                      foregroundColor: tokens.onPrimary,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(8),
                      ),
                    ),
                    child: const Row(
                      mainAxisSize: MainAxisSize.min,
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Flexible(
                          child: Text(
                            'View Job Details',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontSize: 14,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ),
                        SizedBox(width: 6),
                        Icon(Icons.arrow_forward, size: 16),
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  double _horizontalPadding(BuildContext context) {
    final width = MediaQuery.of(context).size.width;
    return width < 360 ? 12.0 : 16.0;
  }
}
