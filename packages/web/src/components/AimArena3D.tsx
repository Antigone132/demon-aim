import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Crosshair,
  Flame,
  Maximize2,
  Minimize2,
  Moon,
  Play,
  RotateCcw,
  Sparkles,
  Square,
  Sun,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { playHitSound, playMissSound, playPhaseSound, playTrackingTick } from '../lib/sound';
import {
  anglesToWorld3D,
  render3DChamberScene,
  type ArenaTheme,
  type Render3DTarget,
  type Shard3D,
  type Tracer3D,
} from '../lib/arena3dRenderer';
import {
  analyzeKinematics,
  calcCm360,
  getEffectiveHorizontalFov,
  mouseCountsToDegrees,
  type FlickTrial,
  type GameId,
  type KinematicsMetrics,
  type TrackingSample,
  type TrajectoryPoint,
  type UserProfile,
} from '@demon-aim/core';

import type { AppSettings } from '../lib/storage';

interface Props {
  profile: UserProfile;
  onChangeProfile: (next: UserProfile) => void;
  settings: AppSettings;
  onChangeSettings: (next: AppSettings) => void;
  baselineMetrics?: KinematicsMetrics;
  onComplete: (metrics: KinematicsMetrics, rawExport: { trials: FlickTrial[]; trackingSamples: TrackingSample[] }) => void;
}

type ArenaMode = 'diagnostic_60s' | 'deep_90s' | 'warmup_3m';
type TargetDensity = 'multi_6' | 'single_1';
type TargetScale = 'small_pro' | 'standard';
type PhaseKey = 'idle' | 'wide_flick' | 'micro_adjust' | 'smooth_tracking' | 'done';

interface ArenaTarget {
  id: number;
  yaw: number;
  pitch: number;
  radiusDeg: number;
}

const PHASE_META: Record<Exclude<PhaseKey, 'idle' | 'done'>, { title: string; tip: string }> = {
  wide_flick: {
    title: '阶段 1 · 多目标广域切点',
    tip: '大臂果断送距、提早刹车，连续清理视野中的宽距靶',
  },
  micro_adjust: {
    title: '阶段 2 · 六目标精密头位',
    tip: '放松无名指，先刹车再腕指毫米收口，确认套头再开枪',
  },
  smooth_tracking: {
    title: '阶段 3 · 动态平滑跟枪',
    tip: '不用点击！只需将准星平稳贴在移动靶心上',
  },
};

export const AimArena3D: React.FC<Props> = ({
  profile,
  onChangeProfile,
  settings,
  onChangeSettings,
  baselineMetrics,
  onComplete,
}) => {
  const [mode, setMode] = useState<ArenaMode>(settings.defaultArenaMode);
  const [density, setDensity] = useState<TargetDensity>(settings.defaultTargetDensity);
  const [phase, setPhase] = useState<PhaseKey>('idle');
  const [timeLeft, setTimeLeft] = useState<number>(
    settings.defaultArenaMode === 'warmup_3m' ? 180 : settings.defaultArenaMode === 'deep_90s' ? 90 : 60
  );
  const [hits, setHits] = useState<number>(0);
  const [shots, setShots] = useState<number>(0);
  const [liveScore, setLiveScore] = useState<number>(0);
  const [streak, setStreak] = useState<number>(0);
  const [locked, setLocked] = useState<boolean>(false);
  const [paused, setPaused] = useState<boolean>(false);
  const [compatMode, setCompatMode] = useState<boolean>(false);
  const [copiedUrl, setCopiedUrl] = useState<boolean>(false);
  const [lastRunRejected, setLastRunRejected] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [arenaTheme, setArenaTheme] = useState<ArenaTheme>('obsidian_3d');
  const [targetScale, setTargetScale] = useState<TargetScale>('small_pro');
  const [warmupStatus, setWarmupStatus] = useState<string | null>(null);

  const isInAppWebView =
    typeof navigator !== 'undefined' &&
    /QQ\/|MQQBrowser|MicroMessenger|BiliApp|Weibo/i.test(navigator.userAgent);

  const stageWrapRef = useRef<HTMLDivElement | null>(null);
  const compatModeRef = useRef<boolean>(false);
  compatModeRef.current = compatMode;

  useEffect(() => {
    const onFs = () => setIsFullscreen(document.fullscreenElement === stageWrapRef.current);
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const toggleFullscreen = () => {
    if (!stageWrapRef.current) return;
    if (document.fullscreenElement === stageWrapRef.current) {
      document.exitFullscreen?.().catch(() => {});
    } else {
      stageWrapRef.current.requestFullscreen?.().catch(() => {});
    }
  };

  const soundOn = settings.soundEnabled;
  const soundOnRef = useRef(soundOn);
  soundOnRef.current = soundOn;
  const themeRef = useRef<ArenaTheme>(arenaTheme);
  themeRef.current = arenaTheme;
  const scaleRef = useRef<TargetScale>(targetScale);
  scaleRef.current = targetScale;
  const crosshairRef = useRef({ color: settings.crosshairColor, size: settings.crosshairSize });
  crosshairRef.current = { color: settings.crosshairColor, size: settings.crosshairSize };

  useEffect(() => {
    if (phase === 'idle' || phase === 'done') {
      setMode(settings.defaultArenaMode);
      setDensity(settings.defaultTargetDensity);
      setTimeLeft(
        settings.defaultArenaMode === 'warmup_3m' ? 180 : settings.defaultArenaMode === 'deep_90s' ? 90 : 60
      );
    }
  }, [settings.defaultArenaMode, settings.defaultTargetDensity]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Mutable high-frequency simulation state (never causes React re-renders per frame)
  const simRef = useRef({
    running: false,
    pausedAt: null as number | null,
    mode: 'diagnostic_60s' as ArenaMode,
    density: 'multi_6' as TargetDensity,
    currentPhase: 'wide_flick' as 'wide_flick' | 'micro_adjust' | 'smooth_tracking',
    startTime: 0,
    phaseDurationMs: 20000,
    yaw: 0,
    pitch: 0,
    cursorSx: 480,
    cursorSy: 260,
    targets: [] as ArenaTarget[],
    nextTargetUid: 1,
    targetYaw: 12,
    targetPitch: 0,
    targetRadiusDeg: 2.0,
    trackVelYaw: 16,
    trackVelPitch: 0,
    nextStrafeChangeTime: 0,
    trialId: 1,
    trialSpawnTime: 0,
    trialStartYaw: 0,
    trialStartPitch: 0,
    currentPoints: [] as TrajectoryPoint[],
    trials: [] as FlickTrial[],
    trackingSamples: [] as TrackingSample[],
    lastSampleTime: 0,
    lastTrackSampleTime: 0,
    lastTrackSoundTime: 0,
    hits: 0,
    shots: 0,
    score: 0,
    streak: 0,
    maxStreak: 0,
    popups: [] as { x: number; y: number; text: string; color: string; born: number }[],
    hitBursts: [] as { yaw: number; pitch: number; born: number; firstShot: boolean }[],
    shards3D: [] as Shard3D[],
    tracers3D: [] as Tracer3D[],
    missCountOnTarget: 0,
    lastHitFlash: 0,
    lastMissFlash: 0,
  });

  const hFov = getEffectiveHorizontalFov(profile.game, profile.cs2Stretched);

  const activateCompatMode = () => {
    compatModeRef.current = true;
    setCompatMode(true);
    setPaused(false);
    simRef.current.pausedAt = null;
  };

  const screenClientToAngles = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const sx = ((clientX - rect.left) / rect.width) * canvas.width;
    const sy = ((clientY - rect.top) / rect.height) * canvas.height;
    const cx = canvas.width * 0.5;
    const cy = canvas.height * 0.5;
    const focal = (canvas.width * 0.5) / Math.tan(((hFov * 0.5) * Math.PI) / 180);
    const yRad = Math.atan((sx - cx) / focal);
    const pRad = Math.atan(((sy - cy) / focal) * Math.cos(yRad));
    return {
      sx,
      sy,
      yaw: Math.max(-50, Math.min(50, (yRad * 180) / Math.PI)),
      pitch: Math.max(-28, Math.min(28, (pRad * 180) / Math.PI)),
    };
  };

  const requestRawPointerLock = (canvas: HTMLCanvasElement) => {
    if (typeof canvas.requestPointerLock !== 'function' || isInAppWebView) {
      activateCompatMode();
      return;
    }
    try {
      const maybePromise = (
        canvas.requestPointerLock as unknown as (opts?: { unadjustedMovement?: boolean }) => Promise<void> | void
      )({ unadjustedMovement: true });
      if (maybePromise && typeof (maybePromise as Promise<void>).catch === 'function') {
        (maybePromise as Promise<void>).catch(() => {
          try {
            const fallback = canvas.requestPointerLock?.() as unknown as Promise<void> | void;
            if (fallback && typeof (fallback as Promise<void>).catch === 'function') {
              (fallback as Promise<void>).catch(() => activateCompatMode());
            }
          } catch {
            activateCompatMode();
          }
        });
      }
    } catch {
      try {
        const fallback = canvas.requestPointerLock?.() as unknown as Promise<void> | void;
        if (fallback && typeof (fallback as Promise<void>).catch === 'function') {
          (fallback as Promise<void>).catch(() => activateCompatMode());
        }
      } catch {
        activateCompatMode();
      }
    }

    // 450ms watchdog: if browser/WebView (e.g. QQ, WeChat, iframe) silently ignored Pointer Lock, seamlessly switch to Compat Direct-Aim Mode!
    window.setTimeout(() => {
      if (simRef.current.running && document.pointerLockElement !== canvas) {
        activateCompatMode();
      }
    }, 450);
  };

  const makeOneTarget = (
    nextPhase: 'wide_flick' | 'micro_adjust',
    existing: ArenaTarget[],
    curYaw: number,
    curPitch: number
  ): ArenaTarget => {
    const s = simRef.current;
    const isWide = nextPhase === 'wide_flick';
    const isSmallPro = scaleRef.current === 'small_pro';
    // Hardcore Small Pro matches true 30m headshot / 1w6ts angular scale (0.58° micro, 0.92° wide)!
    const radiusDeg = isSmallPro
      ? isWide
        ? 0.92
        : 0.58
      : isWide
      ? 1.6
      : profile.game === 'valorant'
      ? 0.95
      : 1.08;
    const minSep = isWide
      ? Math.max(radiusDeg * 5.2, 7.0)
      : Math.max(radiusDeg * 5.5, isSmallPro ? 4.4 : 5.4);
    const minCursorSep = isWide ? 8.5 : 3.2;
    const yawSpan = isWide ? 56 : 36;
    const pitchSpan = isWide
      ? profile.game === 'valorant'
        ? 20
        : 11
      : profile.game === 'valorant'
      ? 18
      : 13;

    let bestCandidate: { yaw: number; pitch: number; score: number } | null = null;

    for (let attempt = 0; attempt < 80; attempt++) {
      const ty = (Math.random() - 0.5) * yawSpan;
      const tp = (Math.random() - 0.5) * pitchSpan;
      const cursorDist = Math.hypot(ty - curYaw, tp - curPitch);
      const minOtherDist = existing.reduce(
        (acc, t) => Math.min(acc, Math.hypot(ty - t.yaw, tp - t.pitch)),
        Infinity
      );

      if (cursorDist >= minCursorSep && minOtherDist >= minSep) {
        return { id: s.nextTargetUid++, yaw: ty, pitch: tp, radiusDeg };
      }

      // Track the widest-spaced fallback candidate so spheres NEVER overlap even on dense 6-ball boards!
      const score = Math.min(minOtherDist, cursorDist * 1.15);
      if (!bestCandidate || score > bestCandidate.score) {
        bestCandidate = { yaw: ty, pitch: tp, score };
      }
    }

    return {
      id: s.nextTargetUid++,
      yaw: bestCandidate ? bestCandidate.yaw : 0,
      pitch: bestCandidate ? bestCandidate.pitch : 0,
      radiusDeg,
    };
  };

  const spawnTarget = (nextPhase: 'wide_flick' | 'micro_adjust' | 'smooth_tracking', now: number) => {
    const s = simRef.current;
    s.currentPhase = nextPhase;
    s.trialStartYaw = s.yaw;
    s.trialStartPitch = s.pitch;
    s.trialSpawnTime = now;
    s.currentPoints = [];
    s.missCountOnTarget = 0;

    if (nextPhase === 'smooth_tracking') {
      s.targets = [];
      s.targetYaw = s.yaw;
      s.targetPitch = 0;
      s.targetRadiusDeg = scaleRef.current === 'small_pro' ? 1.18 : 1.75;
      s.trackVelYaw = profile.game === 'cs2' ? 22 : 16;
      s.trackVelPitch = profile.game === 'valorant' ? 5.2 : 1.8;
      s.nextStrafeChangeTime = now + 900 + Math.random() * 900;
      return;
    }

    // In Hardcore Small Pro mode, ALWAYS run genuine 6-target continuous rhythm in both wide & micro!
    const desiredCount = s.density === 'single_1' ? 1 : scaleRef.current === 'small_pro' ? 6 : nextPhase === 'wide_flick' ? 3 : 6;
    const spawned: ArenaTarget[] = [];
    for (let i = 0; i < desiredCount; i++) {
      spawned.push(makeOneTarget(nextPhase, spawned, s.yaw, s.pitch));
    }
    s.targets = spawned;
    if (spawned[0]) {
      s.targetYaw = spawned[0].yaw;
      s.targetPitch = spawned[0].pitch;
      s.targetRadiusDeg = spawned[0].radiusDeg;
    }
  };

  const finishSession = () => {
    const s = simRef.current;
    if (!s.running) return;
    s.running = false;
    s.pausedAt = null;
    if (document.pointerLockElement === canvasRef.current) {
      document.exitPointerLock?.();
    }
    setLocked(false);
    setPaused(false);
    setHits(s.hits);
    setShots(s.shots);
    setLiveScore(s.score);
    setStreak(s.streak);
    setTimeLeft(0);
    setPhase('done');

    const metrics = analyzeKinematics(
      s.trials,
      s.trackingSamples,
      s.mode === 'warmup_3m' ? 'warmup_3m' : s.mode === 'deep_90s' ? 'arena_90s' : 'arena_60s'
    );
    setLastRunRejected(metrics.confidence === 'low');

    if (s.mode === 'warmup_3m' && baselineMetrics && metrics.confidence !== 'low') {
      const diffOver = metrics.overshootRate - baselineMetrics.overshootRate;
      const diffJit = metrics.jitterIndex - baselineMetrics.jitterIndex;
      if (diffOver >= 6 || diffJit >= 8) {
        setWarmupStatus(
          `今日手感预警：过冲比平时高 ${Math.max(0, diffOver)}%，抖动偏高 ${Math.max(0, diffJit)} 点——手部略紧，建议进排位前两局稳架少硬拉、放松无名指！`
        );
      } else if (diffOver <= -4 && diffJit <= -4) {
        setWarmupStatus(`今日手感火热：过冲与抖动均优于个人均值，手部张力很松，可以果断对枪！`);
      } else {
        setWarmupStatus(`今日手感稳定：指标贴近个人平时均值，热手完成，祝排位连胜！`);
      }
    }

    onComplete(metrics, { trials: s.trials, trackingSamples: s.trackingSamples });
  };

  const startSession = (selectedMode: ArenaMode) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const now = performance.now();
    const s = simRef.current;
    s.running = true;
    s.pausedAt = null;
    s.mode = selectedMode;
    s.density = density;
    s.currentPhase = 'wide_flick';
    s.phaseDurationMs = selectedMode === 'warmup_3m' ? 60000 : selectedMode === 'deep_90s' ? 30000 : 20000;
    s.startTime = now;
    s.yaw = 0;
    s.pitch = 0;
    s.trialId = 1;
    s.trials = [];
    s.trackingSamples = [];
    s.hits = 0;
    s.shots = 0;
    s.score = 0;
    s.streak = 0;
    s.maxStreak = 0;
    s.popups = [];
    s.hitBursts = [];
    s.shards3D = [];
    s.tracers3D = [];
    s.missCountOnTarget = 0;
    s.lastSampleTime = now;
    s.lastTrackSampleTime = now;
    s.lastTrackSoundTime = 0;

    setMode(selectedMode);
    setHits(0);
    setShots(0);
    setLiveScore(0);
    setStreak(0);
    setPaused(false);
    setLastRunRejected(false);
    setWarmupStatus(null);
    setPhase('wide_flick');
    setTimeLeft(selectedMode === 'warmup_3m' ? 180 : selectedMode === 'deep_90s' ? 90 : 60);

    spawnTarget('wide_flick', now);
    playPhaseSound(soundOnRef.current);
    stageWrapRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    requestRawPointerLock(canvas);
  };

  const stopSessionEarly = () => {
    finishSession();
  };

  const abortSession = () => {
    const s = simRef.current;
    s.running = false;
    s.pausedAt = null;
    if (document.pointerLockElement === canvasRef.current) {
      document.exitPointerLock?.();
    }
    setLocked(false);
    setPaused(false);
    setHits(0);
    setShots(0);
    setLiveScore(0);
    setStreak(0);
    setPhase('idle');
    setTimeLeft(mode === 'warmup_3m' ? 180 : mode === 'deep_90s' ? 90 : 60);
  };

  const resumeSession = () => {
    const s = simRef.current;
    if (!canvasRef.current || !s.running) return;
    if (compatModeRef.current) {
      if (s.pausedAt !== null) {
        const pausedDur = performance.now() - s.pausedAt;
        s.startTime += pausedDur;
        s.trialSpawnTime += pausedDur;
        s.pausedAt = null;
      }
      setPaused(false);
    } else {
      requestRawPointerLock(canvasRef.current);
    }
  };

  // Synthetic realistic demo generator ONLY for preview/trackpad reviewers (explicitly labeled)
  const runDemoPreview = () => {
    const trials: FlickTrial[] = [];
    const highSens = profile.cm360 < 36;
    const lowSens = profile.cm360 > 58;
    for (let i = 0; i < 18; i++) {
      const isWide = i < 10;
      const dist = isWide ? 14 + (i % 5) * 2.2 : 3.4 + (i % 3) * 0.9;
      const targetX = (i % 2 === 0 ? 1 : -1) * dist;
      const targetY = profile.game === 'valorant' ? ((i % 3) - 1) * 3.2 : ((i % 3) - 1) * 1.1;
      const willOvershoot = highSens ? i % 3 !== 0 : i % 4 === 0;
      const willUndershoot = lowSens && !willOvershoot ? i % 3 === 0 : i % 5 === 0;
      const pts: TrajectoryPoint[] = [];
      const reaction = 210 + (i % 4) * 22;
      const steps = 14;
      for (let k = 0; k <= steps; k++) {
        const u = k / steps;
        let prog = u;
        if (willOvershoot) {
          prog = u < 0.72 ? (u / 0.72) * 1.24 : 1.24 - ((u - 0.72) / 0.28) * 0.24;
        } else if (willUndershoot) {
          prog = u < 0.6 ? (u / 0.6) * 0.78 : 0.78 + ((u - 0.6) / 0.4) * 0.22;
        }
        const arcBump = Math.sin(u * Math.PI) * (profile.forearmDepth === 'wrist_only' ? 2.6 : 0.85);
        pts.push({
          t: Math.round(reaction + u * 310),
          x: targetX * prog,
          y: targetY * prog + arcBump,
          targetX,
          targetY,
        });
      }
      trials.push({
        id: i + 1,
        phase: isWide ? 'wide_flick' : 'micro_adjust',
        spawnTime: i * 1000,
        hitTime: i * 1000 + 520,
        startX: 0,
        startY: 0,
        targetX,
        targetY,
        targetRadius: isWide ? 1.9 : 1.2,
        points: pts,
        hit: i % 6 !== 0,
      });
    }
    const tracking: TrackingSample[] = [];
    for (let j = 0; j < 60; j++) {
      const t = j * 50;
      const tx = Math.sin(j * 0.12) * 14;
      const jitterNoise = (profile.grip === 'fingertip' || highSens ? 1.4 : 0.6) * Math.sin(j * 1.7);
      const cx = tx + jitterNoise;
      tracking.push({
        t,
        cursorX: cx,
        cursorY: Math.cos(j * 0.9) * 0.6,
        targetX: tx,
        targetY: 0,
        onTarget: Math.abs(cx - tx) < 1.9,
      });
    }
    const metrics = analyzeKinematics(trials, tracking, 'arena_60s');
    onComplete(metrics, { trials, trackingSamples: tracking });
  };

  useEffect(() => {
    const onLockChange = () => {
      const isNowLocked = document.pointerLockElement === canvasRef.current;
      setLocked(isNowLocked);
      if (isNowLocked) {
        compatModeRef.current = false;
        setCompatMode(false);
      }
      const s = simRef.current;
      if (!s.running) return;
      if (!isNowLocked && !compatModeRef.current) {
        if (s.pausedAt === null) s.pausedAt = performance.now();
        setPaused(true);
      } else if (isNowLocked) {
        if (s.pausedAt !== null) {
          const pausedDur = performance.now() - s.pausedAt;
          s.startTime += pausedDur;
          s.trialSpawnTime += pausedDur;
          s.pausedAt = null;
        }
        setPaused(false);
      }
    };

    const onLockError = () => {
      if (simRef.current.running) activateCompatMode();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const s = simRef.current;
      if (!s.running) return;
      // In compat mode (or whenever not pointer-locked), ESC directly toggles the pause menu!
      if (document.pointerLockElement !== canvasRef.current) {
        e.preventDefault();
        if (s.pausedAt === null) {
          s.pausedAt = performance.now();
          setPaused(true);
        } else {
          const pausedDur = performance.now() - s.pausedAt;
          s.startTime += pausedDur;
          s.trialSpawnTime += pausedDur;
          s.pausedAt = null;
          setPaused(false);
        }
      }
    };

    const onMouseMove = (e: MouseEvent) => {
      const s = simRef.current;
      if (!s.running || s.pausedAt !== null) return;
      const isLocked = document.pointerLockElement === canvasRef.current;

      if (isLocked) {
        // Filter known Windows Chromium Pointer Lock synthetic re-center spikes (> 320px in a single event)
        if (Math.abs(e.movementX) > 320 || Math.abs(e.movementY) > 320) return;
        const dYaw = mouseCountsToDegrees(e.movementX, profile.game, profile.sens);
        const dPitch = mouseCountsToDegrees(e.movementY, profile.game, profile.sens);
        s.yaw = Math.max(-50, Math.min(50, s.yaw + dYaw));
        s.pitch = Math.max(-28, Math.min(28, s.pitch + dPitch));
      } else if (compatModeRef.current) {
        const mapped = screenClientToAngles(e.clientX, e.clientY);
        if (!mapped) return;
        s.cursorSx = mapped.sx;
        s.cursorSy = mapped.sy;
        s.yaw = mapped.yaw;
        s.pitch = mapped.pitch;
      } else {
        return;
      }

      const now = performance.now();
      if (now - s.lastSampleTime >= 8) {
        s.lastSampleTime = now;
        const elapsed = now - s.startTime;
        if (elapsed < s.phaseDurationMs * 2) {
          s.currentPoints.push({
            t: Math.round(now - s.trialSpawnTime),
            x: s.yaw,
            y: s.pitch,
            targetX: s.targetYaw,
            targetY: s.targetPitch,
          });
        }
      }
    };

    const onMouseDown = (e: MouseEvent) => {
      const s = simRef.current;
      if (!s.running || s.pausedAt !== null || e.button !== 0) return;
      const isLocked = document.pointerLockElement === canvasRef.current;

      if (!isLocked) {
        // Only handle clicks inside the canvas in compat mode (so toolbar buttons like Abort/Finish still work!)
        if (!compatModeRef.current) return;
        if (e.target !== canvasRef.current) return;
        const mapped = screenClientToAngles(e.clientX, e.clientY);
        if (!mapped) return;
        s.cursorSx = mapped.sx;
        s.cursorSy = mapped.sy;
        s.yaw = mapped.yaw;
        s.pitch = mapped.pitch;
      }
      const now = performance.now();
      const elapsed = now - s.startTime;
      if (elapsed >= s.phaseDurationMs * 2) return; // tracking phase doesn't require clicks

      const currentPhase: 'wide_flick' | 'micro_adjust' =
        elapsed < s.phaseDurationMs ? 'wide_flick' : 'micro_adjust';

      s.shots++;

      // Check hit against ALL active targets on screen (supports 3-target wide & 6-target micro seamlessly!)
      let hitTarget: ArenaTarget | null = null;
      let bestErr = Infinity;
      const hitFactor = compatModeRef.current ? 1.32 : 1.15;
      for (const tg of s.targets) {
        const d = Math.hypot(s.yaw - tg.yaw, s.pitch - tg.pitch);
        if (d <= tg.radiusDeg * hitFactor && d < bestErr) {
          bestErr = d;
          hitTarget = tg;
        }
      }

      if (hitTarget) {
        // Record final click point anchored to the EXACT target the player eliminated
        s.currentPoints.push({
          t: Math.round(now - s.trialSpawnTime),
          x: s.yaw,
          y: s.pitch,
          targetX: hitTarget.yaw,
          targetY: hitTarget.pitch,
        });

        s.hits++;
        s.streak++;
        s.maxStreak = Math.max(s.maxStreak, s.streak);
        const isCleanFirst = s.missCountOnTarget === 0;
        const firstShotBonus = isCleanFirst ? 50 : 0;
        const ptsGain = 100 + firstShotBonus + Math.min(s.streak, 10) * 15;
        s.score += ptsGain;
        s.lastHitFlash = now;
        playHitSound(s.streak, soundOnRef.current, isCleanFirst);
        s.hitBursts.push({ yaw: hitTarget.yaw, pitch: hitTarget.pitch, born: now, firstShot: isCleanFirst });
        const hitWorld = anglesToWorld3D(hitTarget.yaw, hitTarget.pitch);
        for (let k = 0; k < 8; k++) {
          const ang = (Math.PI * 2 * k) / 8 + (Math.random() - 0.5) * 0.4;
          const spd = 2.8 + Math.random() * 4.2;
          s.shards3D.push({
            x: hitWorld.x,
            y: hitWorld.y,
            z: hitWorld.z,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd + 1.6,
            vz: (Math.random() - 0.5) * 3.0,
            born: now,
            color: isCleanFirst ? (k % 2 === 0 ? '#00F0FF' : '#FFFFFF') : '#FF2A4B',
            size: 0.14 + Math.random() * 0.12,
          });
        }
        s.popups.push({
          x: 480 + (Math.random() - 0.5) * 28,
          y: 245,
          text: `+${ptsGain}${s.streak >= 3 ? ` · ${s.streak}连!` : ''}`,
          color: isCleanFirst ? '#00F0FF' : '#F4F4F5',
          born: now,
        });

        // Stamp all points with the hit target coordinates for exact overshoot/arc/damping math
        const labeledPoints = s.currentPoints.map((pt) => ({
          ...pt,
          targetX: hitTarget!.yaw,
          targetY: hitTarget!.pitch,
        }));

        s.trials.push({
          id: s.trialId++,
          phase: currentPhase,
          spawnTime: s.trialSpawnTime,
          hitTime: now,
          startX: s.trialStartYaw,
          startY: s.trialStartPitch,
          targetX: hitTarget.yaw,
          targetY: hitTarget.pitch,
          targetRadius: hitTarget.radiusDeg,
          points: labeledPoints,
          hit: s.missCountOnTarget === 0,
        });

        // Replace ONLY the eliminated target so remaining targets stay stationary (true 6-target rhythm!)
        const remainingTargets = s.targets.filter((t) => t.id !== hitTarget!.id);
        const replacement = makeOneTarget(currentPhase, remainingTargets, s.yaw, s.pitch);
        s.targets = [...remainingTargets, replacement];

        // Start next trial telemetry immediately from current cursor position
        s.trialStartYaw = s.yaw;
        s.trialStartPitch = s.pitch;
        s.trialSpawnTime = now;
        s.currentPoints = [
          {
            t: 0,
            x: s.yaw,
            y: s.pitch,
            targetX: replacement.yaw,
            targetY: replacement.pitch,
          },
        ];
        s.missCountOnTarget = 0;
      } else {
        // Keep all targets stationary on miss so the player can finish micro-correcting cleanly!
        s.missCountOnTarget++;
        s.streak = 0;
        s.score = Math.max(0, s.score - 25);
        s.lastMissFlash = now;
        playMissSound(soundOnRef.current);
        s.popups.push({
          x: 480 + (Math.random() - 0.5) * 22,
          y: 260,
          text: '-25 偏移',
          color: '#F59E0B',
          born: now,
        });
      }
    };

    document.addEventListener('pointerlockchange', onLockChange);
    document.addEventListener('pointerlockerror', onLockError);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mousedown', onMouseDown);
    return () => {
      document.removeEventListener('pointerlockchange', onLockChange);
      document.removeEventListener('pointerlockerror', onLockError);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mousedown', onMouseDown);
    };
  }, [profile.game, profile.sens, hFov]);

  // Animation & 3D perspective rendering loop
  useEffect(() => {
    let rafId = 0;
    let lastFrameTime = performance.now();
    let lastUiTick = 0;

    const render = (now: number) => {
      const dtSec = Math.min(0.05, (now - lastFrameTime) / 1000);
      lastFrameTime = now;

      const canvas = canvasRef.current;
      const s = simRef.current;

      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          const cx = w / 2;
          const cy = h / 2;

          let remaining = 0;
          let currentPhase: 'wide_flick' | 'micro_adjust' | 'smooth_tracking' = 'wide_flick';
          let renderTargets: Render3DTarget[] = [];
          // In Compat Mode (QQ/WeChat/WebView where Pointer Lock is blocked), keep 3D room camera centered at (0,0) and aim directly with cursor!
          let camYaw = compatModeRef.current ? 0 : s.yaw;
          let camPitch = compatModeRef.current ? 0 : s.pitch;

          if (s.running) {
            const effectiveNow = s.pausedAt !== null ? s.pausedAt : now;
            const elapsed = effectiveNow - s.startTime;
            const totalMs = s.phaseDurationMs * 3;
            remaining = Math.max(0, Math.ceil((totalMs - elapsed) / 1000));

            if (elapsed >= s.phaseDurationMs * 2) currentPhase = 'smooth_tracking';
            else if (elapsed >= s.phaseDurationMs) currentPhase = 'micro_adjust';

            // Handle phase transition directly inside simRef (never inside React setState!)
            if (s.pausedAt === null && s.currentPhase !== currentPhase) {
              spawnTarget(currentPhase, now);
              playPhaseSound(soundOnRef.current);
              setPhase(currentPhase);
            }

            // Throttle React DOM HUD sync to 1Hz to keep Canvas at silky-smooth native refresh rate
            if (now - lastUiTick >= 1000) {
              lastUiTick = now;
              setTimeLeft(remaining);
              setHits(s.hits);
              setShots(s.shots);
              setLiveScore(s.score);
              setStreak(s.streak);
            }

            if (s.pausedAt === null && elapsed >= totalMs) {
              finishSession();
            } else {
              // Update moving target in tracking phase (freeze while paused!)
              if (currentPhase === 'smooth_tracking') {
                if (s.pausedAt === null) {
                  // Unpredictable realistic FPS strafe reversals + speed variation (ADAD feel!)
                  if (now >= s.nextStrafeChangeTime) {
                    const baseSpd = profile.game === 'cs2' ? 17 + Math.random() * 14 : 13 + Math.random() * 11;
                    const flip = Math.random() < 0.72 ? -1 : 1;
                    s.trackVelYaw = Math.sign(s.trackVelYaw || 1) * flip * baseSpd;
                    s.trackVelPitch = (Math.random() - 0.5) * (profile.game === 'valorant' ? 11 : 4.2);
                    s.nextStrafeChangeTime = now + 650 + Math.random() * 1150;
                  }
                  s.targetYaw += s.trackVelYaw * dtSec;
                  s.targetPitch += s.trackVelPitch * dtSec;
                  if (s.targetYaw > 20 || s.targetYaw < -20) {
                    s.targetYaw = Math.max(-20, Math.min(20, s.targetYaw));
                    s.trackVelYaw *= -1;
                  }
                  if (s.targetPitch > 7.5 || s.targetPitch < -7.5) {
                    s.targetPitch = Math.max(-7.5, Math.min(7.5, s.targetPitch));
                    s.trackVelPitch *= -1;
                  }
                }

                const dist = Math.hypot(s.yaw - s.targetYaw, s.pitch - s.targetPitch);
                const isOn = dist <= s.targetRadiusDeg * 1.2;

                // Dedicated audio tick timer (independent of mousemove & sample timers!)
                if (s.pausedAt === null && isOn && now - s.lastTrackSoundTime >= 78) {
                  s.lastTrackSoundTime = now;
                  playTrackingTick(soundOnRef.current);
                }

                // Dedicated tracking sample timer (never starved by 1000Hz onMouseMove!)
                if (s.pausedAt === null && now - s.lastTrackSampleTime >= 20) {
                  s.lastTrackSampleTime = now;
                  if (isOn) s.score += 6;
                  s.trackingSamples.push({
                    t: Math.round(elapsed - s.phaseDurationMs * 2),
                    cursorX: s.yaw,
                    cursorY: s.pitch,
                    targetX: s.targetYaw,
                    targetY: s.targetPitch,
                    onTarget: isOn,
                  });
                }

                const onTarget = isOn;
                renderTargets = [
                  {
                    yaw: s.targetYaw,
                    pitch: s.targetPitch,
                    radiusDeg: s.targetRadiusDeg,
                    hovered: onTarget,
                    isTracking: true,
                  },
                ];
              } else {
                renderTargets = s.targets.map((tg) => ({
                  yaw: tg.yaw,
                  pitch: tg.pitch,
                  radiusDeg: tg.radiusDeg,
                  hovered: Math.hypot(tg.yaw - s.yaw, tg.pitch - s.pitch) <= tg.radiusDeg * 1.15,
                }));
              }
            }
          } else {
            // Subtle live 3D room preview (6 distant small pro spheres!)
            camYaw = Math.sin(now * 0.00045) * 4.5;
            camPitch = Math.cos(now * 0.00035) * 1.4;
            const prevR = scaleRef.current === 'small_pro' ? 0.72 : 1.45;
            renderTargets = [
              { yaw: -16, pitch: -2.4, radiusDeg: prevR, hovered: false },
              { yaw: -6, pitch: 2.1, radiusDeg: prevR, hovered: false },
              { yaw: 0.5, pitch: -0.4, radiusDeg: prevR, hovered: true },
              { yaw: 8.5, pitch: -3.2, radiusDeg: prevR, hovered: false },
              { yaw: 14, pitch: 1.8, radiusDeg: prevR, hovered: false },
              { yaw: -10, pitch: -4.2, radiusDeg: prevR, hovered: false },
            ];
          }

          // Prune expired 3D particles & tracers
          s.hitBursts = s.hitBursts.filter((b) => now - b.born < 185);
          s.shards3D = s.shards3D.filter((sh) => now - sh.born < 360);
          s.tracers3D = s.tracers3D.filter((tr) => now - tr.born < 85);

          // Render genuine 3D first-person shooting chamber (6-plane perspective room + lit volumetric spheres + 3D physics shards)
          render3DChamberScene({
            ctx,
            w,
            h,
            hFov,
            camYaw,
            camPitch,
            theme: themeRef.current,
            targets: renderTargets,
            shards: s.shards3D,
            rings: s.hitBursts,
            tracers: s.tracers3D,
            now,
          });

          if (s.running) {
            // Floating score popups (fade & rise over 520ms)
            s.popups = s.popups.filter((p) => now - p.born < 520);
            for (const p of s.popups) {
              const age = (now - p.born) / 520;
              ctx.globalAlpha = Math.max(0, 1 - age);
              ctx.fillStyle = p.color;
              ctx.font = 'bold 14px monospace';
              ctx.fillText(p.text, p.x, p.y - age * 34);
              ctx.globalAlpha = 1;
            }

            // Smooth zero-jank Canvas HUD overlay (live countdown + score + streak + phase)
            ctx.fillStyle = 'rgba(6, 7, 10, 0.72)';
            ctx.fillRect(14, 14, 386, 36);
            ctx.strokeStyle = 'rgba(255,255,255,0.16)';
            ctx.strokeRect(14, 14, 386, 36);
            ctx.fillStyle = '#FF2A4B';
            ctx.font = 'bold 14px monospace';
            ctx.fillText(`${remaining}s`, 26, 37);
            ctx.fillStyle = '#FFFFFF';
            ctx.fillText(`得分 ${s.score}`, 74, 37);
            ctx.fillStyle = '#00F0FF';
            ctx.fillText(`${s.hits}/${s.shots}${s.streak >= 2 ? ` (${s.streak}连)` : ''}`, 182, 37);
            ctx.fillStyle = '#D4D4D8';
            ctx.font = '11px sans-serif';
            ctx.fillText(
              currentPhase === 'wide_flick' ? '1/3 广域' : currentPhase === 'micro_adjust' ? '2/3 微调' : '3/3 跟枪',
              328,
              36
            );

            // Top-right ESC pause/exit reminder inside canvas
            ctx.fillStyle = 'rgba(6, 7, 10, 0.68)';
            ctx.fillRect(w - 156, 14, 142, 30);
            ctx.strokeStyle = 'rgba(255,255,255,0.14)';
            ctx.strokeRect(w - 156, 14, 142, 30);
            ctx.fillStyle = '#A1A1AA';
            ctx.font = 'bold 11px sans-serif';
            ctx.fillText('按 ESC 暂停 / 退出', w - 142, 33);
          }

          // Crosshair draw position: screen center in Raw Pointer Lock, exact cursor position in QQ/WebView Compat Mode!
          const chX = s.running && compatModeRef.current ? s.cursorSx : cx;
          const chY = s.running && compatModeRef.current ? s.cursorSy : cy;

          // Crisp tactical X-hitmarker flash at crosshair (110ms)
          if (now - s.lastHitFlash < 110) {
            const p = (now - s.lastHitFlash) / 110;
            ctx.save();
            ctx.globalAlpha = 1 - p;
            ctx.strokeStyle = '#FFFFFF';
            ctx.lineWidth = 2.2;
            const i1 = 5 + p * 3;
            const i2 = 13 + p * 6;
            ctx.beginPath();
            ctx.moveTo(chX - i2, chY - i2); ctx.lineTo(chX - i1, chY - i1);
            ctx.moveTo(chX + i2, chY - i2); ctx.lineTo(chX + i1, chY - i1);
            ctx.moveTo(chX - i2, chY + i2); ctx.lineTo(chX - i1, chY + i1);
            ctx.moveTo(chX + i2, chY + i2); ctx.lineTo(chX + i1, chY + i1);
            ctx.stroke();
            ctx.restore();
          } else if (now - s.lastMissFlash < 110) {
            ctx.strokeStyle = 'rgba(245, 158, 11, 0.85)';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.arc(chX, chY, 16, 0, Math.PI * 2);
            ctx.stroke();
          }

          // Tactical Crosshair (synced live from Settings)
          const chColor = crosshairRef.current.color;
          const chLen = crosshairRef.current.size;
          ctx.strokeStyle = chColor;
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(chX - (chLen + 3), chY);
          ctx.lineTo(chX - 3, chY);
          ctx.moveTo(chX + 3, chY);
          ctx.lineTo(chX + (chLen + 3), chY);
          ctx.moveTo(chX, chY - (chLen + 3));
          ctx.lineTo(chX, chY - 3);
          ctx.moveTo(chX, chY + 3);
          ctx.lineTo(chX, chY + (chLen + 3));
          ctx.stroke();
          ctx.fillStyle = '#FF2A4B';
          ctx.fillRect(chX - 1, chY - 1, 2, 2);
        }
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [hFov]);

  const updateSensInline = (patch: Partial<UserProfile>) => {
    const merged = { ...profile, ...patch };
    const nextCm = calcCm360(merged.game, merged.dpi, merged.sens);
    onChangeProfile({ ...merged, cm360: nextCm });
  };

  const nudgeSens = (factor: number) => {
    const nextSens = Math.max(0.01, Math.round(profile.sens * factor * 1000) / 1000);
    updateSensInline({ sens: nextSens });
  };

  const updateByCm360 = (targetCm: number) => {
    const safeCm = Math.max(10, Math.min(130, targetCm));
    const yaw = profile.game === 'cs2' ? 0.022 : 0.07;
    const dpi = Math.max(100, profile.dpi || 800);
    const nextSens = Math.round(((360 * 2.54) / (dpi * safeCm * yaw)) * 1000) / 1000;
    onChangeProfile({ ...profile, sens: nextSens, cm360: Math.round(safeCm * 10) / 10 });
  };

  return (
    <div className="space-y-4">
      {/* Inline Quick Game / DPI / Sens Calibration Bar */}
      <div className="hud-panel hud-cut-sm p-4">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-2">
            <Crosshair className="w-4 h-4 text-[#FF2A4B]" />
            <h2 className="text-sm font-bold text-white">
              真实 cm/360° 3D 视角靶场（支持现场改敏做 A/B 复测）
            </h2>
            <span className="text-[11px] font-mono-num px-2 py-0.5 bg-white/5 border border-white/10 text-[#00F0FF]">
              {profile.cm360} cm/360° · FOV {hFov}°
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={phase !== 'idle' && phase !== 'done'}
              onClick={() => setTargetScale((sc) => (sc === 'small_pro' ? 'standard' : 'small_pro'))}
              className={`px-2.5 py-2 border text-xs font-bold cursor-pointer disabled:opacity-40 ${
                targetScale === 'small_pro'
                  ? 'border-[#FF2A4B]/55 bg-[#FF2A4B]/15 text-[#FF2A4B]'
                  : 'border-white/15 bg-black/50 text-zinc-300'
              }`}
              title="切换靶球大小：硬核极小六目标（远距 1w6ts 级，测微调和手抖最准）vs 常规大球"
            >
              {targetScale === 'small_pro' ? '🎯 远距极小六目标(准)' : '⚪ 常规练手大球'}
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              className="inline-flex items-center gap-1 px-2.5 py-2 border border-white/15 bg-black/50 text-zinc-200 hover:text-white text-xs cursor-pointer"
              title="全屏沉浸式 3D 靶场"
            >
              {isFullscreen ? <Minimize2 className="w-3.5 h-3.5 text-[#00F0FF]" /> : <Maximize2 className="w-3.5 h-3.5 text-[#00F0FF]" />}
              {isFullscreen ? '退出全屏' : '全屏沉浸'}
            </button>
            <button
              type="button"
              onClick={() => setArenaTheme((t) => (t === 'obsidian_3d' ? 'pro_light_3d' : 'obsidian_3d'))}
              className="inline-flex items-center gap-1 px-2.5 py-2 border border-white/15 bg-black/50 text-zinc-200 hover:text-white text-xs cursor-pointer"
              title="切换 3D 靶场房间风格（暗黑电竞舱 / KovaaK's 亮灰墙）"
            >
              {arenaTheme === 'obsidian_3d' ? (
                <>
                  <Moon className="w-3.5 h-3.5 text-[#00F0FF]" /> 暗黑3D舱
                </>
              ) : (
                <>
                  <Sun className="w-3.5 h-3.5 text-amber-300" /> 亮灰3D墙
                </>
              )}
            </button>
            <button
              onClick={() => onChangeSettings({ ...settings, soundEnabled: !soundOn })}
              className="p-2 border border-white/15 bg-black/50 text-zinc-300 hover:text-white cursor-pointer"
              title={soundOn ? '关闭命中音效' : '开启命中音效'}
            >
              {soundOn ? <Volume2 className="w-3.5 h-3.5 text-[#00F0FF]" /> : <VolumeX className="w-3.5 h-3.5 text-zinc-500" />}
            </button>
            {phase === 'idle' || phase === 'done' ? (
              <>
                <button
                  onClick={() => startSession('diagnostic_60s')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#FF2A4B] hover:bg-[#ff3d5c] text-white text-xs font-bold cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" /> 60秒快速体检
                </button>
                <button
                  onClick={() => startSession('deep_90s')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-300 text-xs font-bold cursor-pointer"
                >
                  <Zap className="w-3.5 h-3.5" /> 90秒深度精准(推荐)
                </button>
                <button
                  onClick={() => startSession('warmup_3m')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#00F0FF]/15 hover:bg-[#00F0FF]/25 border border-[#00F0FF]/40 text-[#00F0FF] text-xs font-bold cursor-pointer"
                >
                  <Flame className="w-3.5 h-3.5" /> 3分钟热手
                </button>
                <button
                  onClick={runDemoPreview}
                  className="inline-flex items-center gap-1 px-2.5 py-2 border border-white/15 text-zinc-300 hover:text-white text-xs cursor-pointer"
                  title="仅用于触控板/手机体验查看完整报告效果，非真实手测数据"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-400" /> 演示报告
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={stopSessionEarly}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#00F0FF]/15 hover:bg-[#00F0FF]/25 border border-[#00F0FF]/45 text-[#00F0FF] text-xs font-bold cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5" /> 提前结算报告
                </button>
                <button
                  onClick={abortSession}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-zinc-800 hover:bg-[#FF2A4B]/25 border border-[#FF2A4B]/50 text-[#FF2A4B] text-xs font-bold cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" /> 放弃退出
                </button>
              </>
            )}
          </div>
        </div>

        {/* Direct inline controls */}
        <div className="grid grid-cols-2 sm:grid-cols-7 gap-2.5 pt-3 border-t border-white/10 items-end text-xs">
          <div>
            <label className="block text-[10px] text-zinc-400 mb-1">游戏模式</label>
            <div className="grid grid-cols-2 gap-1">
              {(['cs2', 'valorant'] as GameId[]).map((g) => (
                <button
                  key={g}
                  disabled={phase !== 'idle' && phase !== 'done'}
                  onClick={() => updateSensInline({ game: g, sens: g === 'cs2' ? 1.25 : 0.35 })}
                  className={`py-1.5 font-bold border cursor-pointer disabled:opacity-40 ${
                    profile.game === g
                      ? 'border-[#FF2A4B] bg-[#FF2A4B]/20 text-white'
                      : 'border-white/15 bg-black/50 text-zinc-400'
                  }`}
                >
                  {g === 'cs2' ? 'CS2' : '瓦'}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[10px] text-zinc-400 mb-1">鼠标 DPI</label>
            <input
              type="number"
              min={100}
              max={6400}
              step={100}
              disabled={phase !== 'idle' && phase !== 'done'}
              value={profile.dpi}
              onChange={(e) => updateSensInline({ dpi: Math.max(100, Number(e.target.value) || 800) })}
              className="w-full bg-black/60 border border-white/15 px-2.5 py-1.5 font-mono-num text-white disabled:opacity-40"
            />
          </div>

          <div>
            <label className="block text-[10px] text-zinc-400 mb-1">游戏灵敏度 (Sens)</label>
            <input
              type="number"
              min={0.01}
              max={15}
              step={0.01}
              disabled={phase !== 'idle' && phase !== 'done'}
              value={profile.sens}
              onChange={(e) => updateSensInline({ sens: Math.max(0.01, Number(e.target.value) || 0.35) })}
              className="w-full bg-black/60 border border-white/15 px-2.5 py-1.5 font-mono-num text-white disabled:opacity-40"
            />
          </div>

          <div>
            <label className="block text-[10px] text-[#00F0FF] mb-1">直填 cm/360°</label>
            <input
              type="number"
              min={10}
              max={130}
              step={0.5}
              disabled={phase !== 'idle' && phase !== 'done'}
              value={profile.cm360}
              onChange={(e) => updateByCm360(Number(e.target.value) || 45)}
              className="w-full bg-black/60 border border-[#00F0FF]/45 px-2.5 py-1.5 font-mono-num text-[#00F0FF] font-bold disabled:opacity-40"
            />
          </div>

          <div className="col-span-2 sm:col-span-2">
            <label className="block text-[10px] text-zinc-400 mb-1">A/B 复测快捷微调（每次 ±10%）</label>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                disabled={phase !== 'idle' && phase !== 'done'}
                onClick={() => nudgeSens(0.9)}
                className="py-1.5 border border-white/15 hover:border-[#00F0FF] bg-black/50 text-zinc-200 font-mono-num cursor-pointer disabled:opacity-40"
              >
                -10% 降敏更稳
              </button>
              <button
                disabled={phase !== 'idle' && phase !== 'done'}
                onClick={() => nudgeSens(1.1)}
                className="py-1.5 border border-white/15 hover:border-[#FF2A4B] bg-black/50 text-zinc-200 font-mono-num cursor-pointer disabled:opacity-40"
              >
                +10% 升敏更快
              </button>
            </div>
          </div>

          <div className="flex flex-col justify-end">
            <label className="block text-[10px] text-zinc-400 mb-1">靶球数量模式</label>
            <div className="grid grid-cols-2 gap-1">
              <button
                disabled={phase !== 'idle' && phase !== 'done'}
                onClick={() => {
                  setDensity('multi_6');
                  onChangeSettings({ ...settings, defaultTargetDensity: 'multi_6' });
                }}
                className={`py-1.5 text-[11px] font-bold border cursor-pointer disabled:opacity-40 ${
                  density === 'multi_6'
                    ? 'border-[#00F0FF] bg-[#00F0FF]/15 text-[#00F0FF]'
                    : 'border-white/15 bg-black/50 text-zinc-400'
                }`}
              >
                多球(3/6靶)
              </button>
              <button
                disabled={phase !== 'idle' && phase !== 'done'}
                onClick={() => {
                  setDensity('single_1');
                  onChangeSettings({ ...settings, defaultTargetDensity: 'single_1' });
                }}
                className={`py-1.5 text-[11px] font-bold border cursor-pointer disabled:opacity-40 ${
                  density === 'single_1'
                    ? 'border-[#00F0FF] bg-[#00F0FF]/15 text-[#00F0FF]'
                    : 'border-white/15 bg-black/50 text-zinc-400'
                }`}
              >
                单球反应
              </button>
            </div>
            {profile.game === 'cs2' && (
              <label className="inline-flex items-center gap-1 mt-1 text-[10px] text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={phase !== 'idle' && phase !== 'done'}
                  checked={profile.cs2Stretched}
                  onChange={(e) => updateSensInline({ cs2Stretched: e.target.checked })}
                  className="accent-[#FF2A4B]"
                />
                CS2 4:3拉伸
              </label>
            )}
          </div>
        </div>
      </div>

      {/* Live Telemetry Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
        <div className="hud-panel p-3">
          <div className="text-zinc-500">当前阶段</div>
          <div className="font-bold text-white mt-0.5">
            {phase === 'idle'
              ? '待命'
              : phase === 'done'
              ? '已完成'
              : PHASE_META[phase].title}
          </div>
        </div>
        <div className="hud-panel p-3">
          <div className="text-zinc-500">实时靶场得分</div>
          <div className="text-xl font-black font-mono-num text-amber-300">
            {liveScore} {streak >= 2 && <span className="text-xs text-[#FF2A4B]">{streak}连!</span>}
          </div>
        </div>
        <div className="hud-panel p-3">
          <div className="text-zinc-500">剩余倒计时</div>
          <div className="text-xl font-black font-mono-num text-[#FF2A4B]">{timeLeft}s</div>
        </div>
        <div className="hud-panel p-3">
          <div className="text-zinc-500">命中 / 开枪</div>
          <div className="text-xl font-black font-mono-num text-[#00F0FF]">
            {hits} <span className="text-xs text-zinc-500">/ {shots}</span>
          </div>
        </div>
        <div className="hud-panel p-2.5">
          <div className="text-zinc-500">操控模式状态</div>
          <div
            className={`font-bold mt-0.5 ${
              locked ? 'text-emerald-400' : compatMode ? 'text-[#00F0FF]' : 'text-amber-300'
            }`}
          >
            {locked ? '● 3D 锁鼠 (Raw)' : compatMode ? '● 兼容直瞄 (QQ/内置)' : '○ 待锁定'}
          </div>
        </div>
      </div>

      {(isInAppWebView || compatMode) && (
        <div className="p-3 rounded-xl bg-amber-950/30 border border-amber-400/45 text-xs text-amber-100 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-start gap-2 max-w-3xl">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>
              <strong>已自动启用「兼容直瞄模式」：</strong>当前环境（如 QQ / 微信 / 内置浏览器）限制了 FPS 鼠标锁定，你现在直接移动鼠标点击或触屏就能打靶！
              <span className="text-zinc-300 ml-1">
                如需 1:1 真实 cm/360° 3D 锁鼠体感，请点右上角「用系统默认浏览器（Chrome / Edge）打开」。
              </span>
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(window.location.href).then(() => {
                setCopiedUrl(true);
                setTimeout(() => setCopiedUrl(false), 2000);
              }).catch(() => {});
            }}
            className="inline-flex items-center gap-1 px-3 py-1.5 bg-amber-400/20 hover:bg-amber-400/30 border border-amber-400/50 text-amber-200 font-bold shrink-0 cursor-pointer"
          >
            {copiedUrl ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedUrl ? '已复制网址' : '复制网址去 Chrome/Edge'}
          </button>
        </div>
      )}

      {warmupStatus && (
        <div className="p-3 bg-[#00F0FF]/10 border border-[#00F0FF]/40 text-xs text-[#00F0FF]">
          <strong>3 分钟热手状态对比：</strong> {warmupStatus}
        </div>
      )}

      {/* 3D Projection Canvas (Fullscreen-Ready!) */}
      <div
        ref={stageWrapRef}
        className={`relative border border-white/15 bg-black overflow-hidden ${
          isFullscreen ? 'w-screen h-screen flex items-center justify-center' : 'rounded-2xl'
        }`}
      >
        <canvas
          ref={canvasRef}
          width={960}
          height={520}
          onClick={() => {
            if (simRef.current.running && !locked && !compatModeRef.current && canvasRef.current) {
              requestRawPointerLock(canvasRef.current);
            }
          }}
          onTouchMove={(e) => {
            const s = simRef.current;
            if (!s.running || s.pausedAt !== null || !e.touches[0]) return;
            if (!compatModeRef.current) activateCompatMode();
            const mapped = screenClientToAngles(e.touches[0].clientX, e.touches[0].clientY);
            if (!mapped) return;
            s.cursorSx = mapped.sx;
            s.cursorSy = mapped.sy;
            s.yaw = mapped.yaw;
            s.pitch = mapped.pitch;
          }}
          className={`${isFullscreen ? 'w-full h-full object-contain' : 'w-full aspect-[16/9]'} block ${
            compatMode && phase !== 'idle' && phase !== 'done' && !paused ? 'cursor-none' : 'cursor-crosshair'
          }`}
        />

        {phase !== 'idle' && phase !== 'done' && !paused && (
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1 bg-black/75 border border-white/15 text-[11px] text-zinc-200 pointer-events-none">
            {PHASE_META[phase].tip}
          </div>
        )}

        {/* True FPS ESC Pause / Exit Menu Overlay */}
        {phase !== 'idle' && phase !== 'done' && paused && (
          <div className="absolute inset-0 bg-black/78 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center z-20">
            <div className="text-[11px] font-mono-num text-amber-300 tracking-widest mb-1.5">
              PAUSED · 计时已暂停（剩余 {timeLeft}s · 已命中 {hits} 次）
            </div>
            <h3 className="text-xl font-black text-white mb-5">已暂停打靶</h3>
            <div className="flex flex-wrap gap-2.5 justify-center max-w-xl">
              <button
                type="button"
                onClick={resumeSession}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-[#FF2A4B] hover:bg-[#ff3d5c] text-white text-xs font-bold cursor-pointer"
              >
                <Play className="w-4 h-4" /> 继续打靶（重新锁鼠）
              </button>
              <button
                type="button"
                onClick={() => startSession(mode)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs font-bold cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" /> 重开本局
              </button>
              <button
                type="button"
                onClick={stopSessionEarly}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#00F0FF]/15 hover:bg-[#00F0FF]/25 border border-[#00F0FF]/45 text-[#00F0FF] text-xs font-bold cursor-pointer"
              >
                <Square className="w-4 h-4" /> 提前结算并出报告
              </button>
              <button
                type="button"
                onClick={abortSession}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-zinc-900 hover:bg-[#FF2A4B]/20 border border-[#FF2A4B]/50 text-[#FF2A4B] text-xs font-bold cursor-pointer"
              >
                <X className="w-4 h-4" /> 直接放弃退出
              </button>
            </div>
          </div>
        )}

        {(phase === 'idle' || phase === 'done') && (
          <div className="absolute inset-0 bg-black/70 backdrop-blur-[2px] flex flex-col items-center justify-center p-6 text-center">
            <div className="text-xs font-mono-num text-[#FF2A4B] tracking-widest mb-2">
              DEMONAIM · 3D ANGULAR TELEMETRY CHAMBER
            </div>
            <h3 className="text-xl font-black text-white mb-2">
              {phase === 'done'
                ? lastRunRejected
                  ? '有效击杀不足（已拒答保护，未生成报告）'
                  : '测试结束！报告已自动生成'
                : '准备好用你的真实游戏灵敏度开测了吗？'}
            </h3>
            <p className="text-xs text-zinc-400 max-w-lg mb-5 leading-relaxed">
              当前配置：<strong className="text-white">{profile.game === 'cs2' ? 'CS2' : '无畏契约'}</strong> · DPI{' '}
              <span className="font-mono-num text-white">{profile.dpi}</span> × Sens{' '}
              <span className="font-mono-num text-white">{profile.sens}</span> ={' '}
              <span className="font-mono-num text-[#00F0FF]">{profile.cm360} cm/360°</span>。
              全程 60 秒自动切换「广域定位 → 精密微调 → 动态跟枪」，测完立刻出三段运动学报告与 16 种枪法 MBTI。
            </p>
            <div className="flex flex-wrap gap-3 justify-center">
              <button
                onClick={() => startSession(mode)}
                className="inline-flex items-center gap-2 px-6 py-2.5 bg-[#FF2A4B] hover:bg-[#ff3d5c] text-white text-xs font-bold hud-cut-sm cursor-pointer"
              >
                {phase === 'done' ? <RotateCcw className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                {phase === 'done' ? '再测一轮（A/B 复测）' : '立即开始 60 秒精准测试'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
