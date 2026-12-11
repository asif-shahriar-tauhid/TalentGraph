class JobBriefModel {
  const JobBriefModel({
    required this.jobId,
    required this.title,
    required this.company,
    required this.isVerified,
    required this.isBookmarked,
    required this.location,
    required this.jobType,
    required this.level,
    required this.postedAgo,
    required this.summary,
    required this.skillChips,
    required this.evidenceTrailActive,
    required this.evidenceTrailText,
    this.allSkills = const [],
    this.skillCategories = const [],
    this.createdAt,
    this.workArrangement = '',
  });

  final String jobId;
  final String title;
  final String company;
  final bool isVerified;
  final bool isBookmarked;
  final String location;
  final String jobType;
  final String level;
  final String postedAgo;
  final String summary;
  final List<String> skillChips;
  final bool evidenceTrailActive;
  final String evidenceTrailText;
  final List<String> allSkills;
  final List<String> skillCategories;
  final DateTime? createdAt;
  final String workArrangement;

  List<String> get searchableSkills =>
      allSkills.isNotEmpty ? allSkills : skillChips;

  JobBriefModel copyWith({
    bool? isBookmarked,
    DateTime? createdAt,
    String? workArrangement,
  }) {
    return JobBriefModel(
      jobId: jobId,
      title: title,
      company: company,
      isVerified: isVerified,
      isBookmarked: isBookmarked ?? this.isBookmarked,
      location: location,
      jobType: jobType,
      level: level,
      postedAgo: postedAgo,
      summary: summary,
      skillChips: skillChips,
      evidenceTrailActive: evidenceTrailActive,
      evidenceTrailText: evidenceTrailText,
      allSkills: allSkills,
      skillCategories: skillCategories,
      createdAt: createdAt ?? this.createdAt,
      workArrangement: workArrangement ?? this.workArrangement,
    );
  }
}

const List<JobBriefModel> kDummyJobs = [
  JobBriefModel(
    jobId: 'job_001',
    title: 'Staff Distributed Systems Engineer',
    company: 'Nexus Cloud Infrastructure',
    isVerified: true,
    isBookmarked: false,
    location: 'Remote (US / EU)',
    workArrangement: 'Remote',
    jobType: 'Full-time',
    level: 'Staff & Principal',
    postedAgo: '2d ago',
    summary:
        'Lead the consensus layer re-architecture for high-throughput distributed protocols handling enterprise state synchronization.',
    skillChips: ['Go', 'Distributed Consensus', 'Kubernetes', '+2 more'],
    allSkills: [
      'Go',
      'Distributed Consensus',
      'Kubernetes',
      'gRPC',
      'Observability',
    ],
    skillCategories: ['Backend', 'Infrastructure'],
    evidenceTrailActive: true,
    evidenceTrailText: '45m timed assessment path unlocked',
  ),
  JobBriefModel(
    jobId: 'job_002',
    title: 'Senior Full Stack Security Engineer',
    company: 'Aegis Sentinel Labs',
    isVerified: true,
    isBookmarked: true,
    location: 'London / Hybrid',
    workArrangement: 'Hybrid',
    jobType: 'Full-time',
    level: 'Senior',
    postedAgo: '3d ago',
    summary:
        'Build cryptographic verification services and zero-trust session enforcement pipelines for enterprise identity routing clusters.',
    skillChips: ['TypeScript', 'Node.js', 'OAuth 2.1', '+2 more'],
    allSkills: [
      'TypeScript',
      'Node.js',
      'OAuth 2.1',
      'PostgreSQL',
      'Cryptography',
    ],
    skillCategories: ['Full Stack', 'Security'],
    evidenceTrailActive: false,
    evidenceTrailText: 'Telemetry evidence record preferred',
  ),
  JobBriefModel(
    jobId: 'job_003',
    title: 'Rust Systems Core Engineer',
    company: 'Vektor Analytics',
    isVerified: false,
    isBookmarked: false,
    location: 'Remote (Worldwide)',
    workArrangement: 'Remote',
    jobType: 'Contract',
    level: 'Senior',
    postedAgo: '5d ago',
    summary:
        'Optimize high-frequency query pipelines compiled to WebAssembly runtimes for decentralized edge evaluation nodes.',
    skillChips: ['Rust', 'Wasm', 'Async Tokio', '+1 more'],
    allSkills: ['Rust', 'Wasm', 'Async Tokio', 'LLVM'],
    skillCategories: ['Systems', 'Backend'],
    evidenceTrailActive: true,
    evidenceTrailText: 'Take-home execution kernel challenge',
  ),
];
