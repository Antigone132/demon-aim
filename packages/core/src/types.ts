export type GameId = 'cs2' | 'valorant';
export type RolePref = 'entry_duelist' | 'anchor_sentinel' | 'awp_sniper' | 'allround';
export type GripId =
  | 'palm'
  | 'claw'
  | 'relaxed_claw'
  | 'fingertip'
  | 'pincer_claw'
  | 'aggressive_claw'
  | 'knuckle_claw'
  | 'forward_claw'
  | 'tilted_hybrid'
  | 'grip_131'
  | 'grip_131_variant'
  | 'custom_hybrid';
export type FingerLayout =
  | '1-2-2'
  | '1-3-1_wheel'
  | '1-3-1_behind'
  | '1-2-2_ring_edge'
  | '2-2-2_multi'
  | '1-1-3'
  | 'dynamic';
export type PalmGap = 'locked' | 'medium' | 'open';
export type ForearmDepth = 'wrist_only' | 'mid_forearm' | 'full_forearm';
export type WristContact = 'anchored' | 'light_glide' | 'floating';
export type DeskErgonomics = 'desk_too_high' | 'desk_too_low' | 'neutral';
export type HandSize = 'small' | 'medium' | 'large';
export type MouseFeel = 'too_small' | 'balanced' | 'too_large';

export interface ProPlayer {
  id: string;
  name: string;
  cnName: string | null;
  game: GameId;
  region: 'INTL' | 'CN';
  role: string;
  roleLabel: string;
  dpi: number;
  sens: number;
  edpi: number;
  cm360: number;
  aspectRatio: string;
  displayAspectNote: string;
  grip: string;
  gripConfidence: 'public_visual' | 'estimated';
  aimingStyle: 'arm' | 'wrist' | 'hybrid' | 'unverified';
  aimingStyleConfidence: 'public_analysis' | 'unverified';
  isOutlier: boolean;
  outlierLabel: string | null;
  styleNote: string;
  snapshotDate: string;
}

export interface UserProfile {
  game: GameId;
  rolePref: RolePref;
  dpi: number;
  sens: number;
  cm360: number;
  cs2Stretched: boolean;
  grip: GripId;
  fingerLayout?: FingerLayout;
  customGripNote?: string;
  palmGap: PalmGap;
  wristContact?: WristContact;
  forearmDepth: ForearmDepth;
  deskErgonomics: DeskErgonomics;
  handSize: HandSize;
  mouseFeel: MouseFeel;
  pollingRateHz?: number;
  pitfallChecks?: {
    windowsAccelOff: boolean;
    rawInputOn: boolean;
    highRefreshRateOn: boolean;
  };
}

export interface TrajectoryPoint {
  t: number; // ms since trial start
  x: number; // degrees yaw offset or normalized screen unit
  y: number; // degrees pitch offset or normalized screen unit
  targetX: number;
  targetY: number;
}

export interface FlickTrial {
  id: number;
  phase: 'wide_flick' | 'micro_adjust';
  spawnTime: number;
  hitTime: number;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  targetRadius: number;
  points: TrajectoryPoint[];
  hit: boolean;
}

export interface TrackingSample {
  t: number;
  cursorX: number;
  cursorY: number;
  targetX: number;
  targetY: number;
  onTarget: boolean;
}

export type MechanicalGrade = 'S+' | 'S' | 'A+' | 'A' | 'B+' | 'B' | 'C';

export interface AsymmetryDiagnostics {
  leftCount: number;
  rightCount: number;
  leftAvgMs: number;
  rightAvgMs: number;
  leftOvershootRate: number;
  rightOvershootRate: number;
  upErrDeg: number;
  downErrDeg: number;
  clickDriftDeg: number;     // avg crosshair shift in the final 50ms before click
  firstShotHitRate: number;  // % of targets eliminated on the very first shot
  dominantInsight: string;
}

export type DampingState = 'underdamped' | 'critically_damped' | 'overdamped';

export interface DampingAndSmoothness {
  flickSmoothness: number;     // 0-100 (bell-curve single-peak smoothness of flick v(t))
  dampingRatio: number;        // physical damping zeta: <0.82 underdamped, 0.82-1.22 ideal, >1.22 overdamped
  dampingState: DampingState;
  dampingLabel: string;
  avgReversals: number;        // avg direction reversals near target per flick
  tailDragMs: number;          // low-speed creeping time near target (ms)
  subPeakCount: number;        // avg velocity peaks per flick (1.0 = ideal clean bell curve)
  summary: string;
  rootCauses: string[];
  selfCheck30s: string;
  fixSteps: string[];
  targetFeel: string;
}

export interface AimTheoryMetrics {
  kps: number;                   // effective kills per second during clicking phases
  avgTtkMs: number;              // average total time per target (ms)
  initialFlickLandRate: number;  // % of flicks landing inside 2.2x target radius on primary stop (BardOZ metric)
  confirmTimeMs: number;         // avg ms spent inside target zone before clicking (rushed <45ms vs hesitant >190ms)
  pathEfficiencyPct: number;     // % straight-line distance / actual mouse travel distance (ideal >= 90%)
  consistencyPct: number;        // % rhythm consistency across the whole run (penalizes late fatigue collapse)
  scoreBreakdown: {
    throughput: number;          // 0-100 (32% weight: speed * accuracy^1.35)
    precision: number;           // 0-100 (28% weight: first-shot + initial flick land + low click-drift)
    stability: number;           // 0-100 (24% weight: braking + path efficiency + smoothness + consistency)
    tracking: number;            // 0-100 (16% weight: tracking on-target + jitter smoothness)
    gradeMeaning: string;        // Honest plain-language tier meaning
  };
}

export interface KinematicsMetrics {
  sampleSource: 'arena_60s' | 'arena_90s' | 'warmup_3m' | 'video_local' | 'cli_import';
  validTrials: number;
  accuracy: number;          // 0-100 %
  overallScore: number;      // 0-1000 DemonScore (honest throughput + precision + stability + tracking)
  grade: MechanicalGrade;
  subScores: {
    flick: number;           // 0-100
    micro: number;           // 0-100
    tracking: number;        // 0-100
  };
  aimTheory?: AimTheoryMetrics;
  asymmetry: AsymmetryDiagnostics;
  damping: DampingAndSmoothness;
  avgReactionMs: number;     // ms
  avgPrimaryMs: number;      // ms
  avgMicroMs: number;        // ms
  microTimeRatio: number;    // 0-100 %
  overshootRate: number;     // 0-100 %
  overshootMagnitude: number;// avg overshoot degrees
  undershootRate: number;    // 0-100 %
  arcDeviation: number;      // 0-100 (lower = straighter)
  jitterIndex: number;       // 0-100 (lower = smoother)
  trackingOnTarget: number;  // 0-100 %
  xyErrorRatio: number;      // Y error / X error (1.0 = balanced, >1.25 = vertical weak)
  avgPeakSpeedDegPerSec: number;
  radarScores: {
    braking: number;     // 0-100 (100 - overshoot/rebound)
    straightness: number;// 0-100 (100 - arc)
    micro: number;       // 0-100
    smoothness: number;  // 0-100 (100 - jitter)
    speed: number;       // 0-100 (reaction + primary speed)
    vertical: number;    // 0-100 (xy balance)
  };
  sampleReplay?: {
    points: TrajectoryPoint[];
    targetX: number;
    targetY: number;
    targetRadius: number;
    overshootIndex: number | null;
    velocities: { t: number; v: number }[];
  };
  confidence: 'high' | 'medium' | 'low';
  rejectReason?: string;
}

export interface DiagnosticRule {
  id: string;
  priority: number;
  games: GameId[];
  conditions: {
    cm360Min?: number;
    cm360Max?: number;
    overshootMin?: number;
    overshootMax?: number;
    undershootMin?: number;
    undershootMax?: number;
    jitterMin?: number;
    jitterMax?: number;
    arcDeviationMin?: number;
    arcDeviationMax?: number;
    microTimeRatioMin?: number;
    xyErrorRatioMin?: number;
    reactionMin?: number;
    palmGap?: PalmGap[];
    wristContact?: WristContact[];
    forearmDepth?: ForearmDepth[];
    deskErgonomics?: DeskErgonomics[];
    grip?: GripId[];
    rolePref?: RolePref[];
    initialLandMax?: number;
    confirmMsMax?: number;
    confirmMsMin?: number;
    pathEffMax?: number;
    clickDriftMin?: number;
    consistencyMax?: number;
    kpsMax?: number;
    accuracyMax?: number;
  };
  styleId: string;
  demonTitle: string;
  diagnosisSummary: string;
  biomechanicalCause: string;
  singleAction: string;
  recommendedCmRange: Record<string, [number, number]>;
  trainingFocus: string;
  shieldNote: string;
}

export interface MbtiResult {
  code: string;
  title: string;
  tag: string;
  summary: string;
  archetype: string;
  breakdown: { axis: string; chosen: string; reason: string }[];
}

export interface CoachPlainStory {
  coreProblemTitle: string;
  coreProblemPlain: string;
  symptoms: { title: string; detail: string; triggerMetric: string }[];
  gripDiagnosisTitle: string;
  gripIssues: string[];
  gripQuickFix: string;
  proTemplates: {
    pro: ProPlayer;
    similarity: number;
    whatToLearn: string;
    whatNotToCopy: string;
  }[];
}

export interface DiagnosisReport {
  id: string;
  createdAt: string;
  profile: UserProfile;
  metrics: KinematicsMetrics;
  primaryRule: DiagnosticRule;
  secondaryTips: DiagnosticRule[];
  twelveStyle: { id: string; name: string; tags: string[]; tagline: string };
  mbti: MbtiResult;
  recommendedCmRange: [number, number];
  similarPros: { pro: ProPlayer; similarity: number; reason: string }[];
  coachStory: CoachPlainStory;
  unlockedTier: number;
  demonThreePart: {
    diagnosis: string;
    prescription: string;
    boundary: string;
  };
}

export interface PkSharePayload {
  nick: string;
  game: GameId;
  cm360: number;
  mbti: string;
  styleName: string;
  score: number;
  grade: string;
  overshoot: number;
  undershoot: number;
  jitter: number;
  arc: number;
  reaction: number;
  radar: [number, number, number, number, number, number];
}
