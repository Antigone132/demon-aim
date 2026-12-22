import type {
  AsymmetryDiagnostics,
  DampingAndSmoothness,
  DampingState,
  FlickTrial,
  KinematicsMetrics,
  MechanicalGrade,
  TrackingSample,
  TrajectoryPoint,
} from './types.js';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function avg(arr: number[]): number {
  if (!arr.length) return 0;
  return arr.reduce((a, b) => a + b, 0) / arr.length;
}

export function gradeFromScore(score: number): MechanicalGrade {
  if (score >= 900) return 'S+';
  if (score >= 820) return 'S';
  if (score >= 740) return 'A+';
  if (score >= 660) return 'A';
  if (score >= 570) return 'B+';
  if (score >= 470) return 'B';
  return 'C';
}

function gradeMeaning(grade: MechanicalGrade): string {
  switch (grade) {
    case 'S+':
      return '顶配纯机械标杆（高速度 + 高首发 + 极稳刹车，接近硬核练枪顶分段水准）';
    case 'S':
      return '高阶精准控鼠（速度与精准兼备，基本已突破基础控鼠瓶颈）';
    case 'A+':
      return '主力稳健进阶（多数排位对枪控鼠够用，打磨末段确认与节奏即可冲 S）';
    case 'A':
      return '中阶熟练水准（基础手感在线，重点消除过冲/微调拖尾就能明显提速）';
    case 'B+':
      return '常规上手阶段（拉枪或精度有一项明显拖后腿，按下方单点处方提分最快）';
    case 'B':
      return '基础打底阶段（先排桌面姿态与握力，固定一套灵敏度建立稳定落点）';
    default:
      return '起步校准阶段（速度偏慢或空枪偏多，建议先从大臂送距+停稳再点练起）';
  }
}

const EMPTY_ASYMMETRY: AsymmetryDiagnostics = {
  leftCount: 0,
  rightCount: 0,
  leftAvgMs: 0,
  rightAvgMs: 0,
  leftOvershootRate: 0,
  rightOvershootRate: 0,
  upErrDeg: 0,
  downErrDeg: 0,
  clickDriftDeg: 0,
  firstShotHitRate: 0,
  dominantInsight: '样本不足，暂无方向不对称数据。',
};

const EMPTY_DAMPING: DampingAndSmoothness = {
  flickSmoothness: 0,
  dampingRatio: 1.0,
  dampingState: 'critically_damped',
  dampingLabel: '样本不足',
  avgReversals: 0,
  tailDragMs: 0,
  subPeakCount: 1,
  summary: '样本不足，暂无拉枪平滑度与阻尼感数据。',
  rootCauses: [],
  selfCheck30s: '请先完成至少 6 次有效定位或导入高置信度练枪视频。',
  fixSteps: [],
  targetFeel: '临界阻尼 ζ ≈ 0.85~1.18，单峰钟形速度曲线。',
};

/**
 * Analyze raw 3-phase kinematics + Left/Right & Up/Down asymmetry + Click-Timing Drift + Flick Smoothness & Damping + DemonScore.
 * Rejects sessions with insufficient valid trials instead of fabricating scores.
 */
export function analyzeKinematics(
  trials: FlickTrial[],
  trackingSamples: TrackingSample[],
  sampleSource: KinematicsMetrics['sampleSource'] = 'arena_60s'
): KinematicsMetrics {
  const validTrials = trials.filter((tr) => tr.points.length >= 3);
  if (validTrials.length < 6) {
    return {
      sampleSource,
      validTrials: validTrials.length,
      accuracy: 0,
      overallScore: 0,
      grade: 'C',
      subScores: { flick: 0, micro: 0, tracking: 0 },
      asymmetry: EMPTY_ASYMMETRY,
      damping: EMPTY_DAMPING,
      avgReactionMs: 0,
      avgPrimaryMs: 0,
      avgMicroMs: 0,
      microTimeRatio: 0,
      overshootRate: 0,
      overshootMagnitude: 0,
      undershootRate: 0,
      arcDeviation: 0,
      jitterIndex: 0,
      trackingOnTarget: 0,
      xyErrorRatio: 1,
      avgPeakSpeedDegPerSec: 0,
      radarScores: { braking: 0, straightness: 0, micro: 0, smoothness: 0, speed: 0, vertical: 0 },
      confidence: 'low',
      rejectReason: `有效拉枪样本不足（仅采集到 ${validTrials.length} 次，至少需要 6 次有效定位），为防误诊拒绝生成报告，请重新完成测试。`,
    };
  }

  const reactions: number[] = [];
  const primaryTimes: number[] = [];
  const microTimes: number[] = [];
  const totalTrialTimes: number[] = [];
  const confirmTimes: number[] = [];
  const pathEfficiencies: number[] = [];
  const arcRatios: number[] = [];
  const peakSpeeds: number[] = [];
  const overshootMags: number[] = [];
  const clickDrifts: number[] = [];
  const flickSmoothScores: number[] = [];
  const reversalCounts: number[] = [];
  const tailDrags: number[] = [];
  const subPeaksList: number[] = [];

  const leftTimes: number[] = [];
  const rightTimes: number[] = [];
  let leftOvershoots = 0;
  let rightOvershoots = 0;

  const upErrs: number[] = [];
  const downErrs: number[] = [];

  let overshootCount = 0;
  let undershootCount = 0;
  let firstShotHitCount = 0;
  let initialLandHitCount = 0;
  let sumAbsErrX = 0;
  let sumAbsErrY = 0;
  let errCount = 0;

  let bestReplay: KinematicsMetrics['sampleReplay'] = undefined;
  let bestReplayScore = -1;

  for (const tr of validTrials) {
    if (tr.hit) firstShotHitCount++;
    const pts = tr.points;
    const dxTotal = tr.targetX - tr.startX;
    const dyTotal = tr.targetY - tr.startY;
    const totalDist = Math.hypot(dxTotal, dyTotal);
    if (totalDist < 0.2) continue;

    const ux = dxTotal / totalDist;
    const uy = dyTotal / totalDist;

    const velocities: { t: number; v: number }[] = [];
    let reactionIdx = 0;
    let peakV = 0;
    let peakIdx = 0;

    for (let i = 1; i < pts.length; i++) {
      const dt = Math.max(1, pts[i].t - pts[i - 1].t);
      const stepDist = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
      const v = (stepDist / dt) * 1000;
      velocities.push({ t: pts[i].t, v });

      if (reactionIdx === 0 && Math.hypot(pts[i].x - tr.startX, pts[i].y - tr.startY) > Math.max(0.25, totalDist * 0.04)) {
        reactionIdx = i;
      }
      if (v > peakV) {
        peakV = v;
        peakIdx = i;
      }
    }

    const reactionMs = pts[reactionIdx]?.t ?? 220;
    reactions.push(clamp(reactionMs, 110, 900));
    peakSpeeds.push(peakV);

    let firstStopIdx = pts.length - 1;
    for (let i = Math.max(peakIdx + 1, 2); i < pts.length - 1; i++) {
      const prevV = velocities[i - 1]?.v ?? 0;
      const curV = velocities[i]?.v ?? 0;
      const proj = (pts[i].x - tr.startX) * ux + (pts[i].y - tr.startY) * uy;
      if (proj > totalDist * 0.45 && curV < peakV * 0.22 && curV <= prevV) {
        firstStopIdx = i;
        break;
      }
    }

    const firstStopPt = pts[firstStopIdx];
    const primaryMs = Math.max(40, firstStopPt.t - reactionMs);
    const totalTrialMs = Math.max(primaryMs + 20, pts[pts.length - 1].t - reactionMs);
    const microMs = Math.max(0, totalTrialMs - primaryMs);
    primaryTimes.push(primaryMs);
    microTimes.push(microMs);
    totalTrialTimes.push(Math.max(120, pts[pts.length - 1].t));

    // BardOZ Initial Flick Land Rate: did primary flick stop inside 2.2x target radius (or 1.45°)?
    const firstStopDistToTarget = Math.hypot(firstStopPt.x - tr.targetX, firstStopPt.y - tr.targetY);
    if (firstStopDistToTarget <= Math.max(tr.targetRadius * 2.25, 1.35)) {
      initialLandHitCount++;
    }

    // Confirm / Stop-to-Click Time: how long cursor stayed inside target hitbox before firing
    const lastPtTime = pts[pts.length - 1].t;
    let enterTargetTime = lastPtTime;
    const hitTol = Math.max(tr.targetRadius * 1.25, 0.7);
    for (let i = pts.length - 1; i >= 0; i--) {
      if (Math.hypot(pts[i].x - tr.targetX, pts[i].y - tr.targetY) <= hitTol) {
        enterTargetTime = pts[i].t;
      } else {
        break;
      }
    }
    confirmTimes.push(clamp(lastPtTime - enterTargetTime, 0, 500));

    // Path Efficiency % = ideal straight line distance / actual traveled mouse path length
    let actualPathLen = 0;
    for (let i = 1; i < pts.length; i++) {
      actualPathLen += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    }
    pathEfficiencies.push(clamp((totalDist / Math.max(totalDist, actualPathLen)) * 100, 35, 100));

    // Analyze flick velocity smoothness (sub-peaks + normalized velocity roughness), reversals, and low-speed tail drag
    let subPeaks = 0;
    let roughSum = 0;
    for (let i = 1; i < velocities.length - 1; i++) {
      const vp = velocities[i - 1].v;
      const vc = velocities[i].v;
      const vn = velocities[i + 1].v;
      if (vc > vp && vc >= vn && vc > peakV * 0.28) subPeaks++;
      roughSum += Math.abs(vn - 2 * vc + vp);
    }
    subPeaks = Math.max(1, subPeaks);
    subPeaksList.push(subPeaks);
    const normRough = velocities.length > 2 ? roughSum / (Math.max(1, peakV) * velocities.length) : 0.25;
    const trialSmooth = clamp(100 - (subPeaks - 1) * 16 - normRough * 55, 18, 98);
    flickSmoothScores.push(trialSmooth);

    // Direction reversals along primary axis after reaching 55% of distance
    let reversals = 0;
    let lastSign = 1;
    for (let i = 1; i < pts.length; i++) {
      const projPrev = (pts[i - 1].x - tr.startX) * ux + (pts[i - 1].y - tr.startY) * uy;
      const projCur = (pts[i].x - tr.startX) * ux + (pts[i].y - tr.startY) * uy;
      const stepProj = projCur - projPrev;
      if (projCur > totalDist * 0.55 && Math.abs(stepProj) > 0.12) {
        const sign = stepProj >= 0 ? 1 : -1;
        if (sign !== lastSign) {
          reversals++;
          lastSign = sign;
        }
      }
    }
    reversalCounts.push(reversals);

    // Low-speed creeping tail duration (after peak, speed < 22% peak)
    let tailMs = 0;
    for (let i = peakIdx + 1; i < velocities.length; i++) {
      if (velocities[i].v < peakV * 0.22) {
        tailMs += Math.max(0, velocities[i].t - velocities[i - 1].t);
      }
    }
    tailDrags.push(tailMs);

    // Click-timing drift: movement occurring in the final 50ms right before clicking
    const lastPt = pts[pts.length - 1];
    let preClickPt = pts[Math.max(0, pts.length - 2)];
    for (let i = pts.length - 2; i >= 0; i--) {
      if (lastPt.t - pts[i].t >= 45) {
        preClickPt = pts[i];
        break;
      }
    }
    clickDrifts.push(Math.hypot(lastPt.x - preClickPt.x, lastPt.y - preClickPt.y));

    let maxProj = 0;
    let maxProjIdx = firstStopIdx;
    let maxPerp = 0;

    for (let i = 0; i < pts.length; i++) {
      const relX = pts[i].x - tr.startX;
      const relY = pts[i].y - tr.startY;
      const proj = relX * ux + relY * uy;
      const perp = Math.abs(relX * -uy + relY * ux);
      if (proj > maxProj) {
        maxProj = proj;
        maxProjIdx = i;
      }
      if (perp > maxPerp) maxPerp = perp;
    }

    const firstStopProj = (firstStopPt.x - tr.startX) * ux + (firstStopPt.y - tr.startY) * uy;
    const margin = Math.max(tr.targetRadius * 0.9, 0.35);
    const isOvershoot = maxProj > totalDist + margin;
    const isUndershoot = !isOvershoot && firstStopProj < totalDist - margin;

    if (isOvershoot) {
      overshootCount++;
      overshootMags.push(maxProj - totalDist);
    } else if (isUndershoot) {
      undershootCount++;
    }

    // Left vs Right asymmetry tracking
    if (dxTotal < -1.0) {
      leftTimes.push(totalTrialMs);
      if (isOvershoot) leftOvershoots++;
    } else if (dxTotal > 1.0) {
      rightTimes.push(totalTrialMs);
      if (isOvershoot) rightOvershoots++;
    }

    // Up vs Down vertical error tracking (in pitch coords, negative dy = upward on screen)
    const absYErr = Math.abs(firstStopPt.y - tr.targetY);
    if (dyTotal < -0.5) upErrs.push(absYErr);
    else if (dyTotal > 0.5) downErrs.push(absYErr);

    const arcPct = clamp((maxPerp / Math.max(1, totalDist)) * 220, 0, 100);
    arcRatios.push(arcPct);

    sumAbsErrX += Math.abs(firstStopPt.x - tr.targetX);
    sumAbsErrY += absYErr;
    errCount++;

    const replayScore = (tr.phase === 'wide_flick' ? 50 : 10) + (isOvershoot ? 35 : 0) + Math.min(25, pts.length);
    if (replayScore > bestReplayScore) {
      bestReplayScore = replayScore;
      bestReplay = {
        points: pts,
        targetX: tr.targetX,
        targetY: tr.targetY,
        targetRadius: tr.targetRadius,
        overshootIndex: isOvershoot ? maxProjIdx : null,
        velocities,
      };
    }
  }

  // Tracking smoothness & jitter
  let trackingOnTarget = 65;
  let jitterIndex = 28;
  if (trackingSamples.length >= 15) {
    const onCount = trackingSamples.filter((s) => s.onTarget).length;
    trackingOnTarget = Math.round((onCount / trackingSamples.length) * 100);

    const speeds: number[] = [];
    const jerks: number[] = [];
    for (let i = 1; i < trackingSamples.length; i++) {
      const dt = Math.max(4, trackingSamples[i].t - trackingSamples[i - 1].t) / 1000;
      const d = Math.hypot(
        trackingSamples[i].cursorX - trackingSamples[i - 1].cursorX,
        trackingSamples[i].cursorY - trackingSamples[i - 1].cursorY
      );
      speeds.push(d / dt);
    }
    for (let i = 2; i < speeds.length; i++) {
      const acc1 = speeds[i - 1] - speeds[i - 2];
      const acc2 = speeds[i] - speeds[i - 1];
      jerks.push(Math.abs(acc2 - acc1));
    }
    const meanSpeed = Math.max(1, avg(speeds));
    const normalizedJerk = avg(jerks) / meanSpeed;
    jitterIndex = Math.round(clamp(normalizedJerk * 42, 8, 95));
  } else {
    const flickArcAvg = avg(arcRatios);
    jitterIndex = Math.round(clamp(flickArcAvg * 0.8 + (overshootCount / validTrials.length) * 35, 12, 88));
  }

  const avgReactionMs = Math.round(avg(reactions));
  const avgPrimaryMs = Math.round(avg(primaryTimes));
  const avgMicroMs = Math.round(avg(microTimes));
  const microTimeRatio = Math.round((avgMicroMs / Math.max(1, avgPrimaryMs + avgMicroMs)) * 100);
  const overshootRate = Math.round((overshootCount / validTrials.length) * 100);
  const undershootRate = Math.round((undershootCount / validTrials.length) * 100);
  const arcDeviation = Math.round(avg(arcRatios));
  const firstShotHitRate = Math.round((firstShotHitCount / validTrials.length) * 100);
  const xyErrorRatio =
    errCount > 0 && sumAbsErrX > 0.01 ? Math.round((sumAbsErrY / sumAbsErrX) * 100) / 100 : 1.0;

  const leftAvgMs = Math.round(avg(leftTimes));
  const rightAvgMs = Math.round(avg(rightTimes));
  const leftOvershootRate = leftTimes.length ? Math.round((leftOvershoots / leftTimes.length) * 100) : 0;
  const rightOvershootRate = rightTimes.length ? Math.round((rightOvershoots / rightTimes.length) * 100) : 0;
  const upErrDeg = Math.round(avg(upErrs) * 100) / 100;
  const downErrDeg = Math.round(avg(downErrs) * 100) / 100;
  const clickDriftDeg = Math.round(avg(clickDrifts) * 100) / 100;

  let dominantInsight = '左右与上下发力较为对称，无明显单侧卡手偏斜。';
  if (clickDriftDeg >= 0.75) {
    dominantInsight = `检测到明显「点击带偏」（开枪前 50ms 平均偏移 ${clickDriftDeg}°）：移到头上了，但按下左键瞬间手指发力牵动了鼠头！`;
  } else if (leftTimes.length >= 3 && rightTimes.length >= 3 && Math.abs(leftOvershootRate - rightOvershootRate) >= 22) {
    const worse = leftOvershootRate > rightOvershootRate ? '向左拉枪（腕部内收）' : '向右拉枪（腕部外旋）';
    dominantInsight = `左右制动显著不对称：${worse}过冲率高出 ${Math.abs(leftOvershootRate - rightOvershootRate)}%，建议把鼠标起点调回前臂自然延长线，避免单侧腕部触边。`;
  } else if (leftTimes.length >= 3 && rightTimes.length >= 3 && Math.abs(leftAvgMs - rightAvgMs) >= 75) {
    const slower = leftAvgMs > rightAvgMs ? '向左' : '向右';
    dominantInsight = `左右速度不对称：${slower}定位平均慢了 ${Math.abs(leftAvgMs - rightAvgMs)}ms，检查手腕是否存在单侧尺偏或键盘挤占鼠标区。`;
  } else if (upErrs.length >= 2 && downErrs.length >= 2 && downErrDeg > upErrDeg * 1.35 && downErrDeg > 0.6) {
    dominantInsight = `向下回拉误差显著大于向上推（下 ${downErrDeg}° vs 上 ${upErrDeg}°），典型「掌根顶死鼠尾导致手指回缩受限」特征。`;
  }

  const brakingScore = Math.round(clamp(100 - overshootRate * 1.35 - undershootRate * 0.65, 15, 98));
  const straightnessScore = Math.round(clamp(100 - arcDeviation * 1.1, 18, 98));
  const microScore = Math.round(
    clamp(100 - Math.max(0, microTimeRatio - 22) * 1.2 - Math.max(0, clickDriftDeg - 0.3) * 28, 20, 98)
  );
  const smoothnessScore = Math.round(clamp(100 - jitterIndex * 0.95, 15, 98));
  const speedScore = Math.round(
    clamp(100 - Math.max(0, avgReactionMs - 165) * 0.24 - Math.max(0, avgPrimaryMs - 140) * 0.13, 20, 98)
  );
  const verticalScore = Math.round(clamp(100 - Math.abs(xyErrorRatio - 1.0) * 80, 22, 98));

  // Physical Damping & Flick Smoothness Model (Underdamped < 0.82 | Critically Damped 0.82-1.22 | Overdamped > 1.22)
  const flickSmoothness = Math.round(avg(flickSmoothScores));
  const avgReversals = Math.round(avg(reversalCounts) * 100) / 100;
  const tailDragMs = Math.round(avg(tailDrags));
  const subPeakCount = Math.round(avg(subPeaksList) * 100) / 100;

  // Map overshoot + reversals (drives zeta DOWN = underdamped/slippery) vs undershoot + long tail drag (drives zeta UP = overdamped/muddy)
  const underPull = (overshootRate / 100) * 0.65 + Math.min(1.5, avgReversals) * 0.22;
  const overPush = (undershootRate / 100) * 0.55 + clamp((tailDragMs - 95) / 280, 0, 0.75) * 0.45;
  const dampingRatio = Math.round(clamp(1.0 + overPush - underPull, 0.35, 1.85) * 100) / 100;

  let dampingState: DampingState = 'critically_damped';
  let dampingLabel = '一刹即停 · 手感刚好';
  let dampingSummary = `拉枪发力非常干脆：加速—减速是一气呵成的单段发力（均值 ${subPeakCount} 峰），末段来回折返少（${avgReversals}次）、不发沉也不拖尾（${tailDragMs}ms），到位直接吸住目标。`;
  let rootCauses: string[] = [
    '启动果断，没有拉到一半犹豫再二次加速，所以整个拉枪过程很顺畅。',
    '刹车时机和当前灵敏度/鼠标垫阻力匹配得很好，到位前刚好把惯性卸干净。',
    '手部握力松紧得当，既没有死捏回弹，也没有重压发粘。',
  ];
  let selfCheck30s = '你目前的刹车与跟手度已经落在黄金区（内部参考系数 ζ≈0.85~1.18），千万别为了折腾而盲目大换灵敏度；只需观察连打 3 局手累之后，过冲有没有突然抬头。';
  let fixSteps: string[] = [
    '第 1 步【守住当前手感】：固定当前 cm/360° 与握持压力，不要同时乱改灵敏度和握姿。',
    '第 2 步【在稳的前提下微提速】：保持末段折返 < 0.3 次，试着把前 70% 主拉路程的启动果断度提快 5%。',
    '第 3 步【把好手感带进实战】：游戏里重点练“提前把准星架在头线”与“人物急停和开火时机对齐”。',
  ];
  let targetFeel = '保持当前“推过去刚好吸停在目标中心、不回弹也不发沉”的干脆感（平滑度 ≥ 78）。';

  if (dampingRatio < 0.82) {
    dampingState = 'underdamped';
    dampingLabel = '刹车偏软 · 容易冲过头';
    dampingSummary = `像穿冰鞋急停一样刹不住：主拉冲势太猛，准星冲过目标后不得不反复往回拉（平均折返 ${avgReversals} 次），整体偏滑、收口不够干脆。`;
    rootCauses = [
      '【头号原因 · 刹车点太晚】：全程加速冲到目标身上才想起来停，手臂和鼠标的惯性直接把准星甩出头位外，只能反向再拉回来。',
      '【次要原因 · 灵敏度放大了小抖动】：当前 cm/360° 偏快时，哪怕手部只多滑了 1~2mm，画面里准星就已经冲过整个头位。',
      '【触垫与握力原因 · 缺少摩擦辅助或死捏回弹】：悬腕时没有垫面辅助刹车，全靠肌肉硬刹；或是急停瞬间攥太死导致肌肉反向回弹。',
    ];
    selfCheck30s = '【30 秒排除法】先保持当前灵敏度不动，刻意把无名指夹力松掉三成、在离目标还差一小截时提前收力重测 60 秒：如果折返立刻掉一半，说明是“刹车晚/张力硬”；如果松握提前刹车了依然疯狂冲过头，再点「-10% 降敏」复测！';
    fixSteps = [
      '第 1 步【提前 15% 路程踩刹车】：拉枪心里默念“快—慢—停”，走到约 80% 路程时主动卸力滑行进圈，绝不要靠“冲过去撞停”。',
      '第 2 步【大臂送距 + 腕指收口分离】：前 80% 交给大臂果断送出并减速，最后几毫米交给放松的腕指一次轻收，禁止手腕一路猛甩到底。',
      '第 3 步【适当借一点垫面摩擦或轻降敏】：如果完全悬腕实在控不住回弹，可试着在急停瞬间让掌垫极轻碰一下垫面，或小幅降敏 8%~12% 对照复测。',
    ];
    targetFeel = '改对后的手感：拉枪像装了线性刹车，冲到头位前瞬间稳稳“吸住”不回弹；复测目标：过冲率降到 20% 内、末段折返 < 0.35 次。';
  } else if (dampingRatio > 1.22) {
    dampingState = 'overdamped';
    dampingLabel = '起步发沉 · 像鼠标发粘';
    dampingSummary = `像在阻力很重的垫子上推鼠：主拉经常提前泄速差一截，最后靠低速硬蹭过去（末段拖尾长达 ${tailDragMs}ms），感觉鼠标发沉不跟手。`;
    rootCauses = [
      '【头号原因 · 向下压鼠太重 / 桌高耸肩】：手掌或手腕死死向下压在鼠标垫上，把起步摩擦力放大了一倍，最后几毫米微调像粘住一样推不动。',
      '【次要原因 · 大臂启动太保守】：心里怕冲过头，主拉只送了 70% 路程就提前停住，剩下 30% 被迫慢慢挪过去，拖出超长低速尾巴。',
      '【垫面/低敏原因】：垫面脏污、手汗、袖口发涩，或者灵敏度过低（高 cm/360°）且桌面空间局促导致大臂伸不开。',
    ];
    selfCheck30s = '【30 秒排除法】先擦干手、把桌子/椅子调到不耸肩的高度，刻意减轻向下压鼠的重量（只用刚好能移动的轻触力）重测一轮：若拖尾耗时立刻缩短 50ms+，说明你之前一直在“死压鼠标”；若依然半路断档够不到，再尝试「+10% 升敏」。';
    fixSteps = [
      '第 1 步【卸掉垂直下压力】：检查掌根和前臂是不是死压在垫子上——把重心移回椅子扶手/躯干，让手“轻浮”在鼠标上滑动。',
      '第 2 步【主拉一次送够 90%】：宁可前几轮允许 10% 轻微过冲，也要逼自己大臂果断把准星送到头位旁边，改掉半路泄速的习惯。',
      '第 3 步【末段改用指腕轻推】：最后几毫米不要再拖着整条沉重的大臂硬蹭，放松无名指，用食中指和手腕轻点收口。',
    ];
    targetFeel = '改对后的手感：鼠标起步突然变轻、变跟手，主拉完不需要慢吞吞“蹭”进红圈；复测目标：低速拖尾压到 100ms 内、欠冲率 < 20%。';
  } else if (flickSmoothness < 68) {
    dampingSummary = `落点大体在目标附近，但拉枪中途存在明显停顿和二次提速（速度碎成 ${subPeakCount} 段，平滑度仅 ${flickSmoothness}/100），说明移动过程发虚或肌肉绷太紧。`;
    rootCauses = [
      '【头号原因 · 移动途中死捏鼠标】：还没到达目标就把手指和前臂肌肉绷紧，主动肌与拮抗肌顶牛，让本该丝滑的直线碎成锯齿。',
      '【次要原因 · 眼手没分开（边找边拉）】：眼睛还没锁死下一个目标就开始移动鼠标，导致中途犹豫降速、看清后再二次加速。',
      '【姿态原因 · 支点卡顿】：手腕或袖口在桌面滑动不顺畅，拉到一半卡一下再继续。',
    ];
    selfCheck30s = '【30 秒排除法】在 6 球微调里刻意放慢 15% 节奏，强制执行「眼睛先盯住下一颗球 → 松握一口气顺滑拉过去 → 停稳再点」：若右侧速度波形立刻从锯齿变成圆润单峰，说明你平时太急着抢节奏了。';
    fixSteps = [
      '第 1 步【眼先到，手再动】：打掉一颗球前，眼睛先扫好下一颗目标的位置，确认坐标后再一口气直线发力，杜绝中途犹豫顿挫。',
      '第 2 步【动态松紧切换】：整个移动过渡段只用三成握力（让鼠标顺滑滑动），只在落点急停那一瞬间轻微收紧制动。',
      '第 3 步【清障与顺滑支点】：清空桌沿杂物，确保前臂滑动全程不被桌边或线材绊住。',
    ];
    targetFeel = '改对后的手感：手拉出去是一气呵成的流畅直线，没有任何中途“咯噔”一下的感觉；复测目标：拉枪平滑度 ≥ 75、速度峰数压到 1.3 以内。';
  }

  // Advanced Aim-Theory Metrics (Voltaic / BardOZ / Static & Dynamic Telemetry)
  const avgTtkMs = Math.round(avg(totalTrialTimes));
  const kps = Math.round((1000 / Math.max(180, avgTtkMs)) * 100) / 100;
  const initialFlickLandRate = Math.round((initialLandHitCount / Math.max(1, validTrials.length)) * 100);
  const confirmTimeMs = Math.round(avg(confirmTimes));
  const pathEfficiencyPct = Math.round(avg(pathEfficiencies));

  // Rhythm Consistency (100 - Coefficient of Variation of trial times)
  const meanT = Math.max(1, avg(totalTrialTimes));
  const stdT = Math.sqrt(
    totalTrialTimes.reduce((acc, v) => acc + (v - meanT) * (v - meanT), 0) / Math.max(1, totalTrialTimes.length)
  );
  const cv = stdT / meanT;
  const consistencyPct = Math.round(clamp(100 - cv * 95, 25, 98));

  // Honest, Un-Cheesable Score Model (inspired by Voltaic effective-throughput + accuracy^1.35 + control):
  // Slow 0.4 KPS clicking CANNOT get S; spamming misses CANNOT get S!
  // Calibrated to genuine 0.58° 6-target small scale: 1.85 eff-KPS (~115+ hits/min @ 95%+ acc) = 100 throughput
  const effectiveKps = kps * Math.pow(clamp(firstShotHitRate / 100, 0.2, 1), 1.35);
  const throughputScore = Math.round(clamp((effectiveKps / 1.85) * 100, 15, 100));
  const precisionScore = Math.round(
    clamp(
      firstShotHitRate * 0.45 +
        initialFlickLandRate * 0.35 +
        clamp(100 - clickDriftDeg * 65, 20, 100) * 0.2,
      15,
      100
    )
  );
  const stabilityScore = Math.round(
    clamp(
      brakingScore * 0.35 +
        pathEfficiencyPct * 0.25 +
        flickSmoothness * 0.2 +
        consistencyPct * 0.2,
      15,
      100
    )
  );
  const trackingSub = Math.round(trackingOnTarget * 0.58 + smoothnessScore * 0.42);
  const flickSub = Math.round(throughputScore * 0.45 + brakingScore * 0.3 + straightnessScore * 0.25);
  const microSub = Math.round(precisionScore * 0.55 + microScore * 0.25 + verticalScore * 0.2);

  // Small sample count cap (if user ended early with < 14 kills, cap score fairly so 8 lucky shots can't farm S+)
  const sampleReliability = validTrials.length >= 16 ? 1.0 : 0.78 + (validTrials.length / 16) * 0.22;
  const rawScore =
    (throughputScore * 0.32 + precisionScore * 0.28 + stabilityScore * 0.24 + trackingSub * 0.16) *
    10 *
    sampleReliability;
  const overallScore = Math.round(clamp(rawScore, 140, 990));
  const grade = gradeFromScore(overallScore);

  return {
    sampleSource,
    validTrials: validTrials.length,
    accuracy: firstShotHitRate,
    overallScore,
    grade,
    subScores: { flick: flickSub, micro: microSub, tracking: trackingSub },
    aimTheory: {
      kps,
      avgTtkMs,
      initialFlickLandRate,
      confirmTimeMs,
      pathEfficiencyPct,
      consistencyPct,
      scoreBreakdown: {
        throughput: throughputScore,
        precision: precisionScore,
        stability: stabilityScore,
        tracking: trackingSub,
        gradeMeaning: gradeMeaning(grade),
      },
    },
    asymmetry: {
      leftCount: leftTimes.length,
      rightCount: rightTimes.length,
      leftAvgMs,
      rightAvgMs,
      leftOvershootRate,
      rightOvershootRate,
      upErrDeg,
      downErrDeg,
      clickDriftDeg,
      firstShotHitRate,
      dominantInsight,
    },
    damping: {
      flickSmoothness,
      dampingRatio,
      dampingState,
      dampingLabel,
      avgReversals,
      tailDragMs,
      subPeakCount,
      summary: dampingSummary,
      rootCauses,
      selfCheck30s,
      fixSteps,
      targetFeel,
    },
    avgReactionMs,
    avgPrimaryMs,
    avgMicroMs,
    microTimeRatio,
    overshootRate,
    overshootMagnitude: Math.round(avg(overshootMags) * 100) / 100,
    undershootRate,
    arcDeviation,
    jitterIndex,
    trackingOnTarget,
    xyErrorRatio,
    avgPeakSpeedDegPerSec: Math.round(avg(peakSpeeds)),
    radarScores: {
      braking: brakingScore,
      straightness: straightnessScore,
      micro: microScore,
      smoothness: smoothnessScore,
      speed: speedScore,
      vertical: verticalScore,
    },
    sampleReplay: bestReplay,
    confidence: validTrials.length >= 24 ? 'high' : validTrials.length >= 12 ? 'medium' : 'medium',
  };
}

export function buildTrialsFromTargetOffsets(
  frames: { t: number; dxDeg: number; dyDeg: number; targetRadiusDeg: number }[]
): FlickTrial[] {
  if (frames.length < 20) return [];
  const trials: FlickTrial[] = [];
  let segStart = 0;
  let trialId = 1;

  for (let i = 1; i < frames.length; i++) {
    const jump = Math.hypot(frames[i].dxDeg - frames[i - 1].dxDeg, frames[i].dyDeg - frames[i - 1].dyDeg);
    const isLast = i === frames.length - 1;
    if (jump > 4.5 || isLast) {
      const end = isLast ? i + 1 : i;
      const seg = frames.slice(segStart, end);
      if (seg.length >= 4) {
        const t0 = seg[0].t;
        const targetX = seg[0].dxDeg;
        const targetY = seg[0].dyDeg;
        const points: TrajectoryPoint[] = seg.map((f) => ({
          t: f.t - t0,
          x: targetX - f.dxDeg,
          y: targetY - f.dyDeg,
          targetX,
          targetY,
        }));
        const lastErr = Math.hypot(seg[seg.length - 1].dxDeg, seg[seg.length - 1].dyDeg);
        const dist = Math.hypot(targetX, targetY);
        trials.push({
          id: trialId++,
          phase: dist > 6 ? 'wide_flick' : 'micro_adjust',
          spawnTime: t0,
          hitTime: seg[seg.length - 1].t,
          startX: 0,
          startY: 0,
          targetX,
          targetY,
          targetRadius: Math.max(0.8, seg[0].targetRadiusDeg),
          points,
          hit: lastErr <= Math.max(1.8, seg[0].targetRadiusDeg * 1.4),
        });
      }
      segStart = i;
    }
  }
  return trials;
}
