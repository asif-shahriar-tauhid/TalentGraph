import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:talentgraph/app/theme/tg_colors.dart';
import 'package:talentgraph/features/profile/domain/candidate_profile_models.dart';
import 'package:talentgraph/features/profile/presentation/candidate_profile_controller.dart';
import 'package:talentgraph/shared/widgets/primary_button.dart';
import 'package:talentgraph/shared/widgets/state_banner.dart';
import 'package:talentgraph/shared/widgets/theme_toggle.dart';

class EditCandidateProfileScreen extends ConsumerStatefulWidget {
  const EditCandidateProfileScreen({super.key});

  @override
  ConsumerState<EditCandidateProfileScreen> createState() =>
      _EditCandidateProfileScreenState();
}

class _EditCandidateProfileScreenState
    extends ConsumerState<EditCandidateProfileScreen> {
  final _formKey = GlobalKey<FormState>();

  late final TextEditingController _nameCtrl;
  late final TextEditingController _headlineCtrl;
  late final TextEditingController _emailCtrl;
  late final TextEditingController _githubCtrl;
  late final TextEditingController _linkedinCtrl;
  late final TextEditingController _portfolioCtrl;

  late final TextEditingController _eduInstitutionCtrl;
  late final TextEditingController _eduDegreeCtrl;
  late final TextEditingController _eduFieldCtrl;
  late final TextEditingController _eduEndDateCtrl;

  CandidateProfileModel? _baselineProfile;
  List<CandidateEducationItem> _education = [];
  bool _hydrated = false;
  bool _syncingControllers = false;
  bool _lastReportedDirty = false;

  bool _saving = false;
  bool _avatarBusy = false;
  String? _avatarAction;
  bool _confirmDialogOpen = false;

  String? _bannerMessage;
  StateBannerKind _bannerKind = StateBannerKind.info;
  Map<String, String> _fieldErrors = {};
  String? _educationDraftError;

  bool get _isBusy => _saving || _avatarBusy;

  bool get _atEducationLimit =>
      _education.length >= CandidateProfileLimits.maxEducationItems;

  bool get _hasEducationDraftText =>
      _eduInstitutionCtrl.text.trim().isNotEmpty ||
      _eduDegreeCtrl.text.trim().isNotEmpty ||
      _eduFieldCtrl.text.trim().isNotEmpty ||
      _eduEndDateCtrl.text.trim().isNotEmpty;

  bool get _isDirty {
    final baseline = _baselineProfile;
    if (baseline == null) return false;

    if (_nameCtrl.text.trim() != baseline.name.trim()) return true;
    if (_headlineCtrl.text.trim() != baseline.headline.trim()) return true;
    if (_githubCtrl.text.trim() != (baseline.githubUrl ?? '').trim()) {
      return true;
    }
    if (_linkedinCtrl.text.trim() != (baseline.linkedinUrl ?? '').trim()) {
      return true;
    }
    if (_portfolioCtrl.text.trim() != (baseline.portfolioUrl ?? '').trim()) {
      return true;
    }
    if (!listEquals(_education, baseline.education)) return true;
    if (_hasEducationDraftText) return true;
    return false;
  }

  @override
  void initState() {
    super.initState();
    _nameCtrl = TextEditingController();
    _headlineCtrl = TextEditingController();
    _emailCtrl = TextEditingController();
    _githubCtrl = TextEditingController();
    _linkedinCtrl = TextEditingController();
    _portfolioCtrl = TextEditingController();

    _eduInstitutionCtrl = TextEditingController();
    _eduDegreeCtrl = TextEditingController();
    _eduFieldCtrl = TextEditingController();
    _eduEndDateCtrl = TextEditingController();

    _attachClearErrorListener(_nameCtrl, const ['name']);
    _attachClearErrorListener(_headlineCtrl, const ['headline']);
    _attachClearErrorListener(_githubCtrl, const ['links.github', 'github', 'links']);
    _attachClearErrorListener(
      _linkedinCtrl,
      const ['links.linkedin', 'linkedin', 'links'],
    );
    _attachClearErrorListener(
      _portfolioCtrl,
      const ['links.portfolio', 'portfolio', 'links'],
    );

    for (final ctrl in [
      _eduInstitutionCtrl,
      _eduDegreeCtrl,
      _eduFieldCtrl,
      _eduEndDateCtrl,
    ]) {
      ctrl.addListener(_onEducationDraftChanged);
    }
  }

  void _attachClearErrorListener(
    TextEditingController controller,
    List<String> errorKeys,
  ) {
    controller.addListener(() {
      if (!mounted || _syncingControllers) return;
      var clearedError = false;
      for (final key in errorKeys) {
        if (_fieldErrors.remove(key) != null) {
          clearedError = true;
        }
      }
      final dirtyNow = _isDirty;
      if (clearedError || dirtyNow != _lastReportedDirty) {
        _lastReportedDirty = dirtyNow;
        setState(() {});
      }
    });
  }

  void _onEducationDraftChanged() {
    if (!mounted || _syncingControllers) return;
    final hadError = _educationDraftError != null;
    final dirtyNow = _isDirty;
    if (hadError || dirtyNow != _lastReportedDirty) {
      _lastReportedDirty = dirtyNow;
      setState(() {
        _educationDraftError = null;
      });
    }
  }

  @override
  void dispose() {
    _nameCtrl.dispose();
    _headlineCtrl.dispose();
    _emailCtrl.dispose();
    _githubCtrl.dispose();
    _linkedinCtrl.dispose();
    _portfolioCtrl.dispose();
    _eduInstitutionCtrl.dispose();
    _eduDegreeCtrl.dispose();
    _eduFieldCtrl.dispose();
    _eduEndDateCtrl.dispose();
    super.dispose();
  }

  void _hydrateFrom(CandidateProfileModel profile) {
    _syncingControllers = true;
    try {
      _baselineProfile = profile;
      _nameCtrl.text = profile.name;
      _headlineCtrl.text = profile.headline;
      _emailCtrl.text = profile.email;
      _githubCtrl.text = profile.githubUrl ?? '';
      _linkedinCtrl.text = profile.linkedinUrl ?? '';
      _portfolioCtrl.text = profile.portfolioUrl ?? '';
      _education = List.of(profile.education);
      _hydrated = true;
    } finally {
      _syncingControllers = false;
    }
  }

  void _syncSavedFields(CandidateProfileModel saved) {
    _syncingControllers = true;
    try {
      _baselineProfile = saved;
      _nameCtrl.text = saved.name;
      _headlineCtrl.text = saved.headline;
      _emailCtrl.text = saved.email;
      _githubCtrl.text = saved.githubUrl ?? '';
      _linkedinCtrl.text = saved.linkedinUrl ?? '';
      _portfolioCtrl.text = saved.portfolioUrl ?? '';
      _education = List.of(saved.education);
    } finally {
      _syncingControllers = false;
    }
  }

  bool _canRoutePop(BuildContext context) {
    final router = GoRouter.maybeOf(context);
    if (router != null) {
      return router.canPop();
    }
    return Navigator.of(context).canPop();
  }

  void _navigateBack(BuildContext context) {
    final router = GoRouter.maybeOf(context);
    if (router != null) {
      if (router.canPop()) {
        router.pop();
      } else {
        router.go('/jobs');
      }
      return;
    }
    final navigator = Navigator.of(context);
    if (navigator.canPop()) {
      navigator.pop();
    }
  }

  Future<void> _handleBack() async {
    if (!_isDirty) {
      _navigateBack(context);
      return;
    }
    if (_confirmDialogOpen) return;
    _confirmDialogOpen = true;
    final discard = await showDialog<bool>(
      context: context,
      builder: (dialogContext) {
        return AlertDialog(
          title: const Text('Discard unsaved changes?'),
          content: const Text(
            'You have unsaved profile changes that will be lost if you leave.',
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(dialogContext).pop(false),
              child: const Text('Keep editing'),
            ),
            TextButton(
              onPressed: () => Navigator.of(dialogContext).pop(true),
              style: TextButton.styleFrom(
                foregroundColor:
                    Theme.of(dialogContext).extension<TgColors>()!.destructive,
              ),
              child: const Text('Discard'),
            ),
          ],
        );
      },
    );
    _confirmDialogOpen = false;
    if (discard == true && mounted) {
      _navigateBack(context);
    }
  }

  Future<void> _handleSave() async {
    if (_isBusy) return;
    FocusScope.of(context).unfocus();

    setState(() {
      _bannerMessage = null;
      _fieldErrors = {};
    });

    final valid = _formKey.currentState?.validate() ?? false;
    if (!valid) return;

    if (_hasEducationDraftText) {
      setState(() {
        _educationDraftError =
            'Tap "Add Education" to include this entry, or clear the fields before saving.';
        _bannerKind = StateBannerKind.warning;
        _bannerMessage =
            'You have an unadded education entry. Tap "Add Education" or clear its fields before saving.';
      });
      return;
    }

    setState(() => _saving = true);
    try {
      final saved = await ref
          .read(candidateProfileProvider.notifier)
          .saveProfile(
            name: _nameCtrl.text,
            headline: _headlineCtrl.text,
            education: _education,
            editedLinks: {
              'github': _githubCtrl.text,
              'linkedin': _linkedinCtrl.text,
              'portfolio': _portfolioCtrl.text,
            },
          );
      if (!mounted) return;
      setState(() {
        _syncSavedFields(saved);
        _bannerKind = StateBannerKind.success;
        _bannerMessage = 'Profile updated successfully.';
      });
    } on CandidateProfileException catch (e) {
      if (!mounted) return;
      setState(() {
        _fieldErrors = Map.of(e.fieldErrors);
        if (e.nameAlreadySaved) {
          final syncedName =
              ref.read(candidateProfileProvider).value?.name ??
              _nameCtrl.text.trim();
          _baselineProfile = _baselineProfile?.copyWith(name: syncedName);
          _bannerKind = StateBannerKind.warning;
          _bannerMessage =
              'Your name was saved, but other profile details could not be updated: ${e.message}';
        } else {
          _bannerKind = StateBannerKind.error;
          _bannerMessage = e.message;
        }
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _bannerKind = StateBannerKind.error;
        _bannerMessage = 'Could not save your profile. Please try again.';
      });
    } finally {
      if (mounted) {
        setState(() => _saving = false);
      }
    }
  }

  Future<void> _handleUploadAvatar() async {
    if (_isBusy) return;
    setState(() {
      _avatarBusy = true;
      _avatarAction = 'upload';
      _bannerMessage = null;
    });
    try {
      final url = await ref
          .read(candidateProfileProvider.notifier)
          .pickAndUploadAvatar();
      if (!mounted) return;
      if (url != null) {
        setState(() {
          _baselineProfile = _baselineProfile?.copyWith(imageUrl: url);
          _bannerKind = StateBannerKind.success;
          _bannerMessage = 'Profile photo updated.';
        });
      }
    } on CandidateProfileException catch (e) {
      if (!mounted) return;
      setState(() {
        _bannerKind = StateBannerKind.error;
        _bannerMessage = e.message;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _bannerKind = StateBannerKind.error;
        _bannerMessage = 'Could not upload profile photo. Please try again.';
      });
    } finally {
      if (mounted) {
        setState(() {
          _avatarBusy = false;
          _avatarAction = null;
        });
      }
    }
  }

  Future<void> _handleRemoveAvatar() async {
    if (_isBusy) return;
    setState(() {
      _avatarBusy = true;
      _avatarAction = 'delete';
      _bannerMessage = null;
    });
    try {
      await ref.read(candidateProfileProvider.notifier).deleteAvatar();
      if (!mounted) return;
      setState(() {
        _baselineProfile = _baselineProfile?.copyWith(imageUrl: null);
        _bannerKind = StateBannerKind.success;
        _bannerMessage = 'Profile photo removed.';
      });
    } on CandidateProfileException catch (e) {
      if (!mounted) return;
      setState(() {
        _bannerKind = StateBannerKind.error;
        _bannerMessage = e.message;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _bannerKind = StateBannerKind.error;
        _bannerMessage = 'Could not remove profile photo. Please try again.';
      });
    } finally {
      if (mounted) {
        setState(() {
          _avatarBusy = false;
          _avatarAction = null;
        });
      }
    }
  }

  void _handleAddEducation() {
    if (_isBusy || _atEducationLimit) return;

    String? clean(String value) {
      final trimmed = value.trim();
      return trimmed.isEmpty ? null : trimmed;
    }

    final item = CandidateEducationItem(
      institution: _eduInstitutionCtrl.text.trim(),
      degree: clean(_eduDegreeCtrl.text),
      fieldOfStudy: clean(_eduFieldCtrl.text),
      endDate: clean(_eduEndDateCtrl.text),
    );

    final error = CandidateProfileValidator.validateEducationItem(item);
    if (error != null) {
      setState(() => _educationDraftError = error);
      return;
    }

    setState(() {
      _education.add(item);
      _educationDraftError = null;
      _fieldErrors.remove('education');
      _syncingControllers = true;
      try {
        _eduInstitutionCtrl.clear();
        _eduDegreeCtrl.clear();
        _eduFieldCtrl.clear();
        _eduEndDateCtrl.clear();
      } finally {
        _syncingControllers = false;
      }
    });
  }

  String _extractErrorMessage(Object error) {
    if (error is CandidateProfileException) {
      return error.message;
    }
    return 'Could not load your profile. Please try again.';
  }

  @override
  Widget build(BuildContext context) {
    final tokens = Theme.of(context).extension<TgColors>()!;
    final profileAsync = ref.watch(candidateProfileProvider);

    if (!_hydrated && profileAsync is AsyncData<CandidateProfileModel>) {
      _hydrateFrom(profileAsync.value);
      _lastReportedDirty = _isDirty;
    }

    final liveProfile = profileAsync.value;
    final currentImageUrl =
        ((liveProfile != null
                ? liveProfile.imageUrl
                : _baselineProfile?.imageUrl) ??
            '')
            .trim();
    final avatarName = (liveProfile?.name ?? _nameCtrl.text).trim();

    return PopScope(
      canPop: !_isDirty && _canRoutePop(context),
      onPopInvokedWithResult: (didPop, _) {
        if (didPop) return;
        _handleBack();
      },
      child: Scaffold(
        backgroundColor: tokens.canvas,
        appBar: AppBar(
          backgroundColor: tokens.canvas,
          leading: IconButton(
            tooltip: 'Back',
            icon: const Icon(Icons.arrow_back_ios_new_rounded),
            onPressed: _handleBack,
          ),
          title: const Text('Edit Profile'),
          actions: const [AppearanceToggle(), SizedBox(width: 8)],
        ),
        body: SafeArea(
          child:
              !_hydrated
                  ? _buildInitialState(profileAsync, tokens)
                  : _buildForm(tokens, currentImageUrl, avatarName),
        ),
      ),
    );
  }

  Widget _buildInitialState(
    AsyncValue<CandidateProfileModel> profileAsync,
    TgColors tokens,
  ) {
    return profileAsync.when(
      loading:
          () => Center(
            child: CircularProgressIndicator(color: tokens.brand),
          ),
      error:
          (error, _) => SingleChildScrollView(
            padding: const EdgeInsets.all(20),
            child: Align(
              alignment: Alignment.topCenter,
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 640),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    StateBanner(
                      kind: StateBannerKind.error,
                      text: _extractErrorMessage(error),
                    ),
                    const SizedBox(height: 16),
                    PrimaryButton(
                      label: 'Retry',
                      onPressed:
                          () => ref.invalidate(candidateProfileProvider),
                    ),
                  ],
                ),
              ),
            ),
          ),
      data: (_) => const SizedBox.shrink(),
    );
  }

  Widget _buildForm(TgColors tokens, String imageUrl, String avatarName) {
    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
      child: Align(
        alignment: Alignment.topCenter,
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 640),
          child: Form(
            key: _formKey,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (_bannerMessage != null) ...[
                  StateBanner(kind: _bannerKind, text: _bannerMessage!),
                  const SizedBox(height: 16),
                ],
                _buildPhotoSection(tokens, imageUrl, avatarName),
                const SizedBox(height: 20),
                _buildSectionHeader(tokens, 'Basic Info'),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _nameCtrl,
                  enabled: !_isBusy,
                  autofillHints: const [AutofillHints.name],
                  textInputAction: TextInputAction.next,
                  decoration: InputDecoration(
                    labelText: 'Full Name',
                    hintText: 'Enter your full name',
                    helperText: '2–60 characters',
                    errorText: _fieldErrors['name'],
                  ),
                  validator:
                      (v) => CandidateProfileValidator.validateName(v ?? ''),
                ),
                const SizedBox(height: 14),
                TextFormField(
                  controller: _headlineCtrl,
                  enabled: !_isBusy,
                  minLines: 1,
                  maxLines: 3,
                  textInputAction: TextInputAction.next,
                  decoration: InputDecoration(
                    labelText: 'Professional Headline',
                    hintText: 'e.g. Distributed Systems Engineer',
                    helperText: 'Up to 250 characters',
                    errorText: _fieldErrors['headline'],
                  ),
                  validator:
                      (v) =>
                          CandidateProfileValidator.validateHeadline(v ?? ''),
                ),
                const SizedBox(height: 14),
                TextFormField(
                  controller: _emailCtrl,
                  readOnly: true,
                  canRequestFocus: false,
                  decoration: InputDecoration(
                    labelText: 'Account Email',
                    helperText: 'Managed by your sign-in account.',
                    fillColor: tokens.surfaceContainer,
                    suffixIcon: Icon(
                      Icons.lock_outline,
                      size: 18,
                      color: tokens.textSecondary,
                    ),
                  ),
                ),
                const SizedBox(height: 24),
                _buildEducationSection(tokens),
                const SizedBox(height: 24),
                _buildLinksSection(tokens),
                const SizedBox(height: 24),
                PrimaryButton(
                  label: _saving ? 'Saving...' : 'Save Changes',
                  loading: _saving,
                  onPressed: _isBusy ? null : _handleSave,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildPhotoSection(
    TgColors tokens,
    String imageUrl,
    String avatarName,
  ) {
    final initial = avatarName.isNotEmpty ? avatarName[0].toUpperCase() : '';
    final hasImage = imageUrl.isNotEmpty;

    Widget fallback() {
      return Container(
        color: tokens.surfaceContainer,
        alignment: Alignment.center,
        child:
            initial.isNotEmpty
                ? Text(
                  initial,
                  style: TextStyle(
                    fontSize: 24,
                    fontWeight: FontWeight.w600,
                    color: tokens.brand,
                  ),
                )
                : Icon(
                  Icons.person_outline,
                  size: 28,
                  color: tokens.textSecondary,
                ),
      );
    }

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: tokens.surface,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: tokens.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _buildSectionHeader(tokens, 'Profile Photo'),
          const SizedBox(height: 12),
          Row(
            children: [
              Semantics(
                label: 'Profile photo',
                image: true,
                child: Container(
                  width: 64,
                  height: 64,
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    color: tokens.surfaceContainer,
                    border: Border.all(color: tokens.border),
                  ),
                  child: ClipOval(
                    child:
                        hasImage
                            ? Image.network(
                              imageUrl,
                              fit: BoxFit.cover,
                              errorBuilder: (_, __, ___) => fallback(),
                            )
                            : fallback(),
                  ),
                ),
              ),
              const SizedBox(width: 16),
              Expanded(
                child: Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    OutlinedButton.icon(
                      onPressed: _isBusy ? null : _handleUploadAvatar,
                      style: OutlinedButton.styleFrom(
                        minimumSize: const Size(0, 48),
                        padding: const EdgeInsets.symmetric(horizontal: 14),
                      ),
                      icon:
                          _avatarBusy && _avatarAction == 'upload'
                              ? SizedBox(
                                width: 16,
                                height: 16,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2,
                                  color: tokens.brand,
                                ),
                              )
                              : const Icon(Icons.photo_camera_outlined, size: 18),
                      label: const Text('Change Photo'),
                    ),
                    if (hasImage)
                      OutlinedButton.icon(
                        onPressed: _isBusy ? null : _handleRemoveAvatar,
                        style: OutlinedButton.styleFrom(
                          minimumSize: const Size(0, 48),
                          padding: const EdgeInsets.symmetric(horizontal: 14),
                          foregroundColor: tokens.destructive,
                          side: BorderSide(
                            color: tokens.destructive.withValues(alpha: 0.5),
                          ),
                        ),
                        icon:
                            _avatarBusy && _avatarAction == 'delete'
                                ? SizedBox(
                                  width: 16,
                                  height: 16,
                                  child: CircularProgressIndicator(
                                    strokeWidth: 2,
                                    color: tokens.destructive,
                                  ),
                                )
                                : const Icon(Icons.delete_outline, size: 18),
                        label: const Text('Remove'),
                      ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Text(
            'JPG, JPEG, PNG, or WebP up to 5 MB.',
            style: TextStyle(fontSize: 12, color: tokens.textSecondary),
          ),
        ],
      ),
    );
  }

  Widget _buildEducationSection(TgColors tokens) {
    final draftDisabled = _isBusy || _atEducationLimit;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Expanded(child: _buildSectionHeader(tokens, 'Academic Background')),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
              decoration: BoxDecoration(
                color: tokens.surfaceContainer,
                borderRadius: BorderRadius.circular(6),
                border: Border.all(color: tokens.border),
              ),
              child: Text(
                '${_education.length}/${CandidateProfileLimits.maxEducationItems}',
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                  color: tokens.textSecondary,
                ),
              ),
            ),
          ],
        ),
        if (_fieldErrors['education'] != null) ...[
          const SizedBox(height: 8),
          Text(
            _fieldErrors['education']!,
            style: TextStyle(fontSize: 12, color: tokens.destructive),
          ),
        ],
        const SizedBox(height: 12),
        if (_education.isNotEmpty) ...[
          for (var i = 0; i < _education.length; i++) ...[
            _buildEducationCard(tokens, _education[i], i),
            const SizedBox(height: 10),
          ],
          const SizedBox(height: 4),
        ],
        if (_atEducationLimit) ...[
          const StateBanner(
            kind: StateBannerKind.info,
            text:
                'Maximum of 30 education entries reached. Remove an entry to add another.',
          ),
          const SizedBox(height: 12),
        ],
        Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: tokens.surface,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: tokens.border),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                'Add Education',
                style: TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.w600,
                  color: tokens.text,
                ),
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: _eduInstitutionCtrl,
                enabled: !draftDisabled,
                textInputAction: TextInputAction.next,
                decoration: const InputDecoration(
                  labelText: 'Institution',
                  hintText: 'e.g. University of Dhaka',
                ),
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: _eduDegreeCtrl,
                enabled: !draftDisabled,
                textInputAction: TextInputAction.next,
                decoration: const InputDecoration(
                  labelText: 'Degree (optional)',
                  hintText: 'e.g. BSc',
                ),
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: _eduFieldCtrl,
                enabled: !draftDisabled,
                textInputAction: TextInputAction.next,
                decoration: const InputDecoration(
                  labelText: 'Field of Study (optional)',
                  hintText: 'e.g. Computer Science',
                ),
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: _eduEndDateCtrl,
                enabled: !draftDisabled,
                textInputAction: TextInputAction.done,
                decoration: const InputDecoration(
                  labelText: 'End Date / Year (optional)',
                  hintText: 'e.g. 2024',
                ),
              ),
              if (_educationDraftError != null) ...[
                const SizedBox(height: 8),
                Text(
                  _educationDraftError!,
                  style: TextStyle(fontSize: 12, color: tokens.destructive),
                ),
              ],
              const SizedBox(height: 12),
              OutlinedButton.icon(
                onPressed: draftDisabled ? null : _handleAddEducation,
                icon: const Icon(Icons.add, size: 18),
                label: const Text('Add Education'),
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildEducationCard(
    TgColors tokens,
    CandidateEducationItem item,
    int index,
  ) {
    final program = [
      if ((item.degree ?? '').trim().isNotEmpty) item.degree!.trim(),
      if ((item.fieldOfStudy ?? '').trim().isNotEmpty)
        item.fieldOfStudy!.trim(),
    ].join(' · ');

    final start = item.startDate?.trim() ?? '';
    final end = item.current == true ? 'Present' : (item.endDate?.trim() ?? '');
    final dateRange = [
      if (start.isNotEmpty) start,
      if (end.isNotEmpty) end,
    ].join(' – ');

    final description = item.description?.trim() ?? '';

    return Container(
      padding: const EdgeInsets.fromLTRB(14, 12, 6, 12),
      decoration: BoxDecoration(
        color: tokens.surface,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: tokens.border),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  item.institution,
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                    color: tokens.text,
                  ),
                ),
                if (program.isNotEmpty) ...[
                  const SizedBox(height: 2),
                  Text(
                    program,
                    style: TextStyle(fontSize: 13, color: tokens.textSecondary),
                  ),
                ],
                if (dateRange.isNotEmpty) ...[
                  const SizedBox(height: 2),
                  Text(
                    dateRange,
                    style: TextStyle(fontSize: 12, color: tokens.textSecondary),
                  ),
                ],
                if (description.isNotEmpty) ...[
                  const SizedBox(height: 4),
                  Text(
                    description,
                    style: TextStyle(fontSize: 12, color: tokens.textSecondary),
                  ),
                ],
              ],
            ),
          ),
          Semantics(
            button: true,
            label: 'Remove ${item.institution}',
            child: IconButton(
              tooltip: 'Remove ${item.institution}',
              constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
              icon: Icon(Icons.delete_outline, color: tokens.destructive),
              onPressed:
                  _isBusy ? null : () => setState(() => _education.removeAt(index)),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildLinksSection(TgColors tokens) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _buildSectionHeader(tokens, 'Public Portfolio Links'),
        if (_fieldErrors['links'] != null) ...[
          const SizedBox(height: 6),
          Text(
            _fieldErrors['links']!,
            style: TextStyle(fontSize: 12, color: tokens.destructive),
          ),
        ],
        const SizedBox(height: 12),
        TextFormField(
          controller: _githubCtrl,
          enabled: !_isBusy,
          keyboardType: TextInputType.url,
          textInputAction: TextInputAction.next,
          decoration: InputDecoration(
            labelText: 'GitHub URL',
            hintText: 'https://github.com/username',
            errorText: _fieldErrors['links.github'] ?? _fieldErrors['github'],
          ),
          validator: (v) => CandidateProfileValidator.validateLinkUrl(v ?? ''),
        ),
        const SizedBox(height: 14),
        TextFormField(
          controller: _linkedinCtrl,
          enabled: !_isBusy,
          keyboardType: TextInputType.url,
          textInputAction: TextInputAction.next,
          decoration: InputDecoration(
            labelText: 'LinkedIn URL',
            hintText: 'https://linkedin.com/in/username',
            errorText:
                _fieldErrors['links.linkedin'] ?? _fieldErrors['linkedin'],
          ),
          validator: (v) => CandidateProfileValidator.validateLinkUrl(v ?? ''),
        ),
        const SizedBox(height: 14),
        TextFormField(
          controller: _portfolioCtrl,
          enabled: !_isBusy,
          keyboardType: TextInputType.url,
          textInputAction: TextInputAction.done,
          decoration: InputDecoration(
            labelText: 'Portfolio URL',
            hintText: 'https://example.com',
            errorText:
                _fieldErrors['links.portfolio'] ?? _fieldErrors['portfolio'],
          ),
          validator: (v) => CandidateProfileValidator.validateLinkUrl(v ?? ''),
        ),
      ],
    );
  }

  Widget _buildSectionHeader(TgColors tokens, String title) {
    return Text(
      title,
      style: TextStyle(
        fontSize: 16,
        fontWeight: FontWeight.w600,
        color: tokens.text,
      ),
    );
  }
}
