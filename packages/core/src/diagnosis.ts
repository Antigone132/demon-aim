import type {
  CoachPlainStory,
  DiagnosticRule,
  DiagnosisReport,
  KinematicsMetrics,
  MbtiResult,
  ProPlayer,
  UserProfile,
} from './types.js';

export interface MbtiConfig {
  types: Record<string, { title: string; tag: string; summary: string; archetype: string }>;
}

export interface TwelveStyle {
  id: string;
  name: string;
  tags: string[];
  tagline: string;
}

export function ruleMatches(
  rule: DiagnosticRule,
  profile: UserProfile,
  metrics: KinematicsMetrics
): boolean {
  if (!rule.games.includes(profile.game)) return false;
  const c = rule.conditions;
  if (c.cm360Min !== undefined && profile.cm360 < c.cm360Min) return false;
  if (c.cm360Max !== undefined && profile.cm360 > c.cm360Max) return false;
  if (c.overshootMin !== undefined && metrics.overshootRate < c.overshootMin) return false;
  if (c.overshootMax !== undefined && metrics.overshootRate > c.overshootMax) return false;
  if (c.undershootMin !== undefined && metrics.undershootRate < c.undershootMin) return false;
  if (c.undershootMax !== undefined && metrics.undershootRate > c.undershootMax) return false;
  if (c.jitterMin !== undefined && metrics.jitterIndex < c.jitterMin) return false;
  if (c.jitterMax !== undefined && metrics.jitterIndex > c.jitterMax) return false;
  if (c.arcDeviationMin !== undefined && metrics.arcDeviation < c.arcDeviationMin) return false;
  if (c.arcDeviationMax !== undefined && metrics.arcDeviation > c.arcDeviationMax) return false;
  if (c.microTimeRatioMin !== undefined && metrics.microTimeRatio < c.microTimeRatioMin) return false;
  if (c.xyErrorRatioMin !== undefined && metrics.xyErrorRatio < c.xyErrorRatioMin) return false;
  if (c.reactionMin !== undefined && metrics.avgReactionMs < c.reactionMin) return false;
  if (c.palmGap && !c.palmGap.includes(profile.palmGap)) return false;
  if (c.wristContact && !c.wristContact.includes(profile.wristContact || 'light_glide')) return false;
  if (c.forearmDepth && !c.forearmDepth.includes(profile.forearmDepth)) return false;
  if (c.deskErgonomics && !c.deskErgonomics.includes(profile.deskErgonomics)) return false;
  if (c.grip && !c.grip.includes(profile.grip)) return false;
  if (c.rolePref && !c.rolePref.includes(profile.rolePref)) return false;
  if (c.initialLandMax !== undefined && (metrics.aimTheory?.initialFlickLandRate ?? 100) > c.initialLandMax) return false;
  if (c.confirmMsMax !== undefined && (metrics.aimTheory?.confirmTimeMs ?? 999) > c.confirmMsMax) return false;
  if (c.confirmMsMin !== undefined && (metrics.aimTheory?.confirmTimeMs ?? 0) < c.confirmMsMin) return false;
  if (c.pathEffMax !== undefined && (metrics.aimTheory?.pathEfficiencyPct ?? 100) > c.pathEffMax) return false;
  if (c.clickDriftMin !== undefined && (metrics.asymmetry?.clickDriftDeg ?? 0) < c.clickDriftMin) return false;
  if (c.consistencyMax !== undefined && (metrics.aimTheory?.consistencyPct ?? 100) > c.consistencyMax) return false;
  if (c.kpsMax !== undefined && (metrics.aimTheory?.kps ?? 99) > c.kpsMax) return false;
  if (c.accuracyMax !== undefined && metrics.accuracy > c.accuracyMax) return false;
  return true;
}

export function computeGunplayMbti(
  profile: UserProfile,
  metrics: KinematicsMetrics,
  mbtiConfig: MbtiConfig
): MbtiResult {
  const isArm = profile.cm360 >= 46 || (profile.cm360 >= 42 && metrics.arcDeviation <= 28);
  const axis1 = isArm ? 'A' : 'W';

  const isSteady = metrics.overshootRate <= 24 && metrics.radarScores.braking >= 62;
  const axis2 = isSteady ? 'S' : 'B';

  const isMicro = metrics.radarScores.micro >= metrics.radarScores.speed || metrics.microTimeRatio <= 36;
  const axis3 = isMicro ? 'M' : 'F';

  const isTrack = metrics.trackingOnTarget >= 68 && metrics.radarScores.smoothness >= metrics.radarScores.braking;
  const axis4 = isTrack ? 'T' : 'C';

  const code = `${axis1}${axis2}${axis3}${axis4}`;
  const meta = mbtiConfig.types[code] || Object.values(mbtiConfig.types)[0];

  return {
    code,
    title: meta.title,
    tag: meta.tag,
    summary: meta.summary,
    archetype: meta.archetype,
    breakdown: [
      {
        axis: '发力倾向',
        chosen: axis1 === 'A' ? 'A · 大臂主导' : 'W · 腕指主导',
        reason: `cm/360° = ${profile.cm360} cm，轨迹弧度 ${metrics.arcDeviation}`,
      },
      {
        axis: '制动风格',
        chosen: axis2 === 'S' ? 'S · 稳态刹车' : 'B · 爆发冲锋',
        reason: `过冲率 ${metrics.overshootRate}%，制动评分 ${metrics.radarScores.braking}`,
      },
      {
        axis: '优势区间',
        chosen: axis3 === 'M' ? 'M · 微调收口' : 'F · 宽角大拉',
        reason: `微调耗时占比 ${metrics.microTimeRatio}%，速度评分 ${metrics.radarScores.speed}`,
      },
      {
        axis: '交火节奏',
        chosen: axis4 === 'C' ? 'C · 单点确认' : 'T · 动态跟枪',
        reason: `跟枪在靶率 ${metrics.trackingOnTarget}%，平滑评分 ${metrics.radarScores.smoothness}`,
      },
    ],
  };
}

export function matchSimilarPros(
  profile: UserProfile,
  pros: ProPlayer[],
  limit = 3
): { pro: ProPlayer; similarity: number; reason: string }[] {
  const sameGame = pros.filter((p) => p.game === profile.game);
  const scored = sameGame.map((pro) => {
    const cmDiff = Math.abs(pro.cm360 - profile.cm360);
    let score = Math.max(10, 100 - cmDiff * 2.1);

    const roleMatch =
      (profile.rolePref === 'entry_duelist' && (pro.role === 'duelist' || pro.role === 'entry')) ||
      (profile.rolePref === 'anchor_sentinel' && (pro.role === 'sentinel' || pro.role === 'controller' || pro.role === 'lurker')) ||
      (profile.rolePref === 'awp_sniper' && pro.role === 'awper');
    if (roleMatch) score += 8;
    if (pro.grip === profile.grip && pro.gripConfidence === 'public_visual') score += 6;

    const similarity = Math.min(98, Math.max(45, Math.round(score)));
    const reasons: string[] = [];
    reasons.push(`cm/360° 仅差 ${Math.round(cmDiff * 10) / 10} cm`);
    if (roleMatch) reasons.push(`同属 ${pro.roleLabel} 位置带`);
    if (pro.isOutlier) reasons.push(pro.outlierLabel || '特例流派参考');

    return { pro, similarity, reason: reasons.join(' · ') };
  });

  return scored.sort((a, b) => b.similarity - a.similarity).slice(0, limit);
}

export function evaluateUnlockedTier(
  current: KinematicsMetrics,
  history: KinematicsMetrics[]
): number {
  const all = [current, ...history].filter((m) => m.confidence !== 'low');
  if (all.length === 0) return 0;

  let tier = 1;
  if (all.some((m) => m.overshootRate <= 28 && m.undershootRate <= 28)) tier = 2;
  if (tier >= 2 && all.some((m) => m.arcDeviation <= 35 && m.jitterIndex <= 42)) tier = 3;
  if (
    tier >= 3 &&
    all.some(
      (m) =>
        m.overshootRate <= 20 &&
        m.microTimeRatio <= 42 &&
        m.xyErrorRatio >= 0.78 &&
        m.xyErrorRatio <= 1.25
    )
  ) {
    tier = 4;
  }
  const tier5Qualified = all.filter(
    (m) =>
      m.overshootRate <= 16 &&
      m.undershootRate <= 18 &&
      m.jitterIndex <= 30 &&
      m.arcDeviation <= 26 &&
      m.avgReactionMs <= 320
  );
  if (tier >= 4 && tier5Qualified.length >= 2) tier = 5;
  return tier;
}

const GRIP_CN: Record<string, string> = {
  palm: '标准趴握',
  claw: '经典抓握',
  relaxed_claw: '放松抓握',
  aggressive_claw: '激进高弓爪（龙抓手类）',
  fingertip: '纯指握',
  pincer_claw: '钳形捏握',
  knuckle_claw: '指节卡掌抓握（Knuckle Claw）',
  forward_claw: '前倾指尖爪（Forward Claw）',
  tilted_hybrid: '歪鼠斜握',
  grip_131: '标准 1-3-1（中指置滚轮）',
  grip_131_variant: '异形 1-3-1（中指收滚轮后中轴·florescent 型）',
  custom_hybrid: '特殊 / 混合自定义握姿',
};

const LAYOUT_CN: Record<string, string> = {
  '1-2-2': '1-2-2 标准排布（食左·中右·无名小指右侧）',
  '1-3-1_wheel': '1-3-1 标准（食左·中指放滚轮上·无名右）',
  '1-3-1_behind': '1-3-1 异形（食左·中指收滚轮后中轴·无名右）',
  '1-2-2_ring_edge': '1-2.5-1.5（无名指搭右键边缘辅助稳压）',
  '2-2-2_multi': '2-2-2 / 多指特殊排布',
  '1-1-3': '1-1-3 右侧三指强锚定',
  dynamic: '实战动态切换布局',
};

const WRIST_CN: Record<string, string> = {
  anchored: '腕根压垫锚定（有天然垫面刹车阻尼）',
  light_glide: '手腕轻触滑动（兼顾阻尼与顺滑）',
  floating: '悬腕 Floating（零手腕静摩擦·全靠肌群主动制动）',
};

export function buildCoachPlainStory(
  profile: UserProfile,
  metrics: KinematicsMetrics,
  primaryRule: DiagnosticRule,
  similarPros: { pro: ProPlayer; similarity: number; reason: string }[],
  recommendedCmRange: [number, number]
): CoachPlainStory {
  const isVal = profile.game === 'valorant';
  const gripName = GRIP_CN[profile.grip] || profile.grip;
  const wristMode = profile.wristContact || 'light_glide';

  // 1. Plain-language core problem headline
  let coreProblemTitle = primaryRule.demonTitle;
  let coreProblemPlain = primaryRule.diagnosisSummary;

  if (metrics.asymmetry && metrics.asymmetry.clickDriftDeg >= 0.75) {
    coreProblemTitle = '你其实瞄准了，但「按下左键那一瞬间」把鼠头带偏了';
    coreProblemPlain = `实测你在开枪前 50ms 准星平均偏移了 ${metrics.asymmetry.clickDriftDeg}°——说明移动过程没大毛病，问题出在扣扳机瞬间食指与掌指联动发紧，把原本套在头上的准星拉偏了半格。`;
  } else if (metrics.damping && metrics.damping.dampingState === 'underdamped') {
    coreProblemTitle = '拉枪冲势太猛、刹车太晚，末段在目标旁边来回晃';
    coreProblemPlain = `本次过冲率 ${metrics.overshootRate}%、阻尼系数 ζ=${metrics.damping.dampingRatio}（欠阻尼发滑），每次主拉后平均折返 ${metrics.damping.avgReversals} 次。简单说：你手速够快，但刹车脚踩晚了。`;
  } else if (metrics.damping && metrics.damping.dampingState === 'overdamped') {
    coreProblemTitle = '起步发沉、最后几毫米像在泥潭里蹭过去';
    coreProblemPlain = `本次欠冲率 ${metrics.undershootRate}%、末段低速拖尾长达 ${metrics.damping.tailDragMs}ms（阻尼系数 ζ=${metrics.damping.dampingRatio} 过阻尼）。常见于下压鼠标太重、桌面/垫面发涩，或灵敏度偏低导致大臂送距不够果断。`;
  } else if (metrics.xyErrorRatio >= 1.28) {
    coreProblemTitle = '左右平拉挺稳，但一遇到上下高低差就卡壳';
    coreProblemPlain = `你的纵向误差是横向的 ${metrics.xyErrorRatio} 倍。平地架爆头线问题不大，但一旦出现二楼、斜坡或位移起飞目标，手指和肘部没有同步释放纵向行程。`;
  }

  // 2. Relatable in-game symptoms ("中了几个自己对号入座！")
  const symptoms: { title: string; detail: string; triggerMetric: string }[] = [];

  if (metrics.overshootRate >= 24 || metrics.damping?.dampingState === 'underdamped') {
    symptoms.push({
      title: '第一枪老从敌人耳朵边飞过去，再往回拉时人没了',
      detail: isVal
        ? '瓦里遇到突然横拉或贴脸决斗，下意识猛甩过头，反向补拉那 0.2 秒刚好被对面一发带走。'
        : 'CS2 里对手宽拉出掩体，准星直接甩过头身位，急停回拉时节奏彻底乱掉。',
      triggerMetric: `过冲率 ${metrics.overshootRate}% · 阻尼 ζ=${metrics.damping?.dampingRatio ?? '--'}`,
    });
  }

  if (metrics.undershootRate >= 24 || metrics.damping?.dampingState === 'overdamped') {
    symptoms.push({
      title: '大角度转点总差最后两厘米，被迫停下来再搓/抬一次鼠标',
      detail: '总觉得鼠标起步发沉，以为是灵敏度太低或鼠标太重，实际常常是大臂没果断送出或掌心下压力太大。',
      triggerMetric: `欠冲率 ${metrics.undershootRate}% · 拖尾 ${metrics.damping?.tailDragMs ?? 0}ms`,
    });
  }

  if (metrics.asymmetry && metrics.asymmetry.clickDriftDeg >= 0.55) {
    symptoms.push({
      title: '平时甩准星挺顺，一遇到真人开火瞬间就描边/打胸',
      detail: '明明感觉准星已经停在头上了，但按下左键一瞬间手掌不自觉攥紧，鼠头微微一歪变成擦边球。',
      triggerMetric: `开枪前 50ms 点击带偏 ${metrics.asymmetry.clickDriftDeg}°`,
    });
  }

  if (metrics.jitterIndex >= 38 || (metrics.damping && metrics.damping.flickSmoothness < 72)) {
    symptoms.push({
      title: '中距离跟枪一顿一顿像掉帧，残局越紧张准星越抖',
      detail: '不是电脑卡，而是紧张时无名指和小指把鼠标捏死了，主动肌和拮抗肌互相顶牛放大了手部抖动。',
      triggerMetric: `跟枪抖动 ${metrics.jitterIndex}/100 · 拉枪平滑度 ${metrics.damping?.flickSmoothness ?? '--'}`,
    });
  }

  if (metrics.xyErrorRatio >= 1.2 || (metrics.asymmetry && metrics.asymmetry.downErrDeg > metrics.asymmetry.upErrDeg * 1.25)) {
    symptoms.push({
      title: isVal ? '平地对枪挺稳，对面捷风起飞/站高台时上下拉不动' : '平地架爆头线稳，打楼梯、斜坡或跳拉目标时上下发卡',
      detail: '掌根顶死或肘部压桌时，手腕的上下俯仰行程天生极短，遇到高低差就会明显滞后。',
      triggerMetric: `纵横误差比 ${metrics.xyErrorRatio} · 上${metrics.asymmetry?.upErrDeg ?? 0}°/下${metrics.asymmetry?.downErrDeg ?? 0}°`,
    });
  }

  if (metrics.arcDeviation >= 32) {
    symptoms.push({
      title: '左右大跨度切点时，准星中间老往上拱或往下掉',
      detail: '清完左边切右边，准星走出一道彩虹弧线，到了右边还得额外花时间把高度修回爆头线。',
      triggerMetric: `轨迹弧度偏移 ${metrics.arcDeviation}/100`,
    });
  }

  if (
    metrics.asymmetry &&
    metrics.asymmetry.leftCount >= 3 &&
    metrics.asymmetry.rightCount >= 3 &&
    (Math.abs(metrics.asymmetry.leftOvershootRate - metrics.asymmetry.rightOvershootRate) >= 18 ||
      Math.abs(metrics.asymmetry.leftAvgMs - metrics.asymmetry.rightAvgMs) >= 65)
  ) {
    const weaker =
      metrics.asymmetry.leftOvershootRate > metrics.asymmetry.rightOvershootRate ||
      metrics.asymmetry.leftAvgMs > metrics.asymmetry.rightAvgMs
        ? '向左拉'
        : '向右拉';
    symptoms.push({
      title: `实战里总感觉「${weaker}」比另一侧别扭、更容易马枪`,
      detail: '因为手腕内收和外旋的活动角度不同，一旦待机起始点偏了一侧，某一边很快就会撞到腕部舒适边界。',
      triggerMetric: `左 ${metrics.asymmetry.leftAvgMs}ms(${metrics.asymmetry.leftOvershootRate}%过冲) vs 右 ${metrics.asymmetry.rightAvgMs}ms(${metrics.asymmetry.rightOvershootRate}%过冲)`,
    });
  }

  if (symptoms.length < 3) {
    symptoms.push(
      {
        title: '打靶场顺手，一进排位遇到对手急停晃身就容易慢半拍',
        detail: '基础控鼠底子已经不错，实战瓶颈更多在「提前把准星架在头线」和「确认停稳再开枪」的节奏对齐。',
        triggerMetric: `首枪直出率 ${metrics.accuracy}% · 反应 ${metrics.avgReactionMs}ms`,
      },
      {
        title: '连打三四局后末段微调开始发飘、准度下滑',
        detail: '后半程手腕与肩带隐性疲劳导致握力不自觉加重，回合间隙松手甩腕能立刻拉回手感。',
        triggerMetric: `微调耗时占比 ${metrics.microTimeRatio}%`,
      }
    );
  }

  // 3. Grip & ergonomics specific diagnosis
  const gripIssues: string[] = [];
  let gripQuickFix = `保持你最舒服的自然【${gripName}】框架不动，先把握力降到三成（能感到鼠标在掌心呼吸），本周只专注改一个动作。`;

  if (profile.grip === 'palm' || profile.palmGap === 'locked') {
    gripIssues.push(`当前【${gripName}】叠加掌心贴死，虽然横移稳，但手指往掌心回缩的垂直微调行程几乎被堵死，容易造成下拉发涩或小目标微调偏慢。`);
    gripQuickFix = '不用硬改成纯指握！只需自然握鼠时让掌心与鼠尾留出 5~10mm 轻触空隙，并在大高低差时放开肘部让前臂前后送出。';
  }
  if (profile.grip === 'aggressive_claw') {
    gripIssues.push('激进高弓爪（龙抓手类）点击爆发极强，但高耸指节很容易让手背伸肌全程紧绷，导致移动阶段出现细碎抖动和疲劳。');
    gripQuickFix = '保留高弓形态，但刻意练习「移动途中松手、落点刹停瞬间再发力」，打完一回合松开手腕活动 5 秒。';
  }
  if (profile.grip === 'fingertip' || wristMode === 'floating') {
    gripIssues.push('纯指握或手腕悬空消除了垫面静摩擦，拉枪自由度拉满，但也拆掉了腕根贴垫带来的天然刹车辅助——一旦张力不稳就容易刹不住过冲或点击带偏。');
    gripQuickFix = '练习「只移不点 vs 移到再点」分离触发，或在急停收口瞬间让小指侧掌垫极轻点一下垫面辅助刹车，保持松握防回弹。';
  }
  if (profile.grip === 'tilted_hybrid') {
    gripIssues.push('歪鼠斜握顺应手腕自然摆动，但鼠标传感器轴线相对前臂倾斜 15°~30°，大跨度横扫时容易拉出固定斜率弧线。');
    gripQuickFix = '若长期习惯且命中稳定不必强改；若弧度偏移偏高，可尝试把鼠头微微回正 5°~8° 后立刻做 60 秒对照测试。';
  }
  if (profile.grip === 'grip_131') {
    gripIssues.push('1-3-1 三指握中轴极稳（若中指收在滚轮后更能防误触与抵消左键点击带偏），但右侧仅靠单小指承力，向右急停时容易小指过度夹紧。');
    gripQuickFix = '检查中指可轻压滚轮后方鼠背正中作「定心锚」，同时注意向右大拉时别用小指死掐右侧裙。';
  }
  // Dedicated Wrist Contact (Floating vs Light Glide vs Anchored) Biomechanical Cross-Analysis
  if (wristMode === 'anchored') {
    if (metrics.damping?.dampingState === 'overdamped' || metrics.arcDeviation >= 32) {
      gripIssues.push(
        `【手腕压垫锚定解析】你习惯把手腕压在垫子上换稳，但本次测出起步发沉发粘或轨迹画弧（弧度 ${metrics.arcDeviation}）。原因是腕根死压垫面增大了起步摩擦，并把手腕固定成了圆心——建议先把腕部下压力减半，过渡到「轻触滑动」，把发沉解开。`
      );
    } else {
      gripIssues.push(
        '【手腕压垫锚定解析】你采用手腕压垫锚定，垫面摩擦力提供了天然的刹车辅助（省力、急停稳、适合低敏架点），代价是大幅横扫和跨高低差时手腕容易触碰活动边界；保持前臂随大角度平移即可。'
      );
    }
  } else if (wristMode === 'floating') {
    if (metrics.damping?.dampingState === 'underdamped' || metrics.jitterIndex >= 38 || (metrics.asymmetry?.clickDriftDeg ?? 0) >= 0.7) {
      gripIssues.push(
        `【手腕悬空解析】手腕悬空在 CS2/瓦低敏大臂流和跟枪玩家里非常常见，好处是零静摩擦，但同时也拆掉了垫面提供的「天然刹车片」——你本次出现刹车偏软/手抖（抖动 ${metrics.jitterIndex}），说明纯靠肩臂肌肉硬刹负担偏重。建议练“提前 15% 路程减速”或略微降敏放宽容错。`
      );
    } else {
      gripIssues.push(
        '【手腕悬空解析】你驾驭住了悬腕！很多职业与高玩都会在拉枪/跟枪时采用悬腕或动态半悬腕来消除垫面静摩擦、解放高低差垂直范围；平时唯一要注意的是肩臂持续托举耐力，回合间隙务必彻底放手放松。'
      );
    }
  } else {
    gripIssues.push(
      '【手腕轻触滑动解析】「轻触滑动」是绝大多数玩家的黄金平衡态：既保留了轻微垫面摩擦帮急停刹车、又不会像死压手腕那样起步发粘或锁死大臂平移，进退自如。'
    );
  }

  if (profile.forearmDepth === 'wrist_only') {
    gripIssues.push('前臂放桌偏浅（仅手腕搭桌边），大角度横扫必然以腕根为圆心画大弧线，且硬桌沿长期压迫手腕容易发酸。');
  }
  if (profile.deskErgonomics === 'desk_too_high') {
    gripIssues.push('桌面偏高让你不自觉耸肩向下压鼠标，增大起步静摩擦——这会直接把阻尼推向「过阻尼发粘」。');
  } else if (profile.deskErgonomics === 'desk_too_low') {
    gripIssues.push('桌面偏低导致手腕向上反折，限制上下微调并加速腕部疲劳。');
  }
  if (gripIssues.length === 0) {
    gripIssues.push(`你的【${gripName}】与当前桌面姿态配合整体合理，没有明显结构性锁死，瓶颈主要在动态张力节奏与刹车时机。`);
  }

  // 4. Structured Pro Reference Templates (what to learn vs what NOT to blindly copy)
  const proTemplates = similarPros.map(({ pro, similarity }) => {
    const learnParts: string[] = [];
    if (pro.cm360 >= 55) learnParts.push(`参考其 ${pro.cm360}cm 稳态低敏的大臂平拉与预瞄纪律`);
    else if (pro.cm360 <= 36) learnParts.push(`参考其 ${pro.cm360}cm 偏高敏腕指爆发与主动刹车节奏`);
    else learnParts.push(`参考其 ${pro.cm360}cm 黄金均衡带（臂送距 + 腕指收口兼顾）`);

    if (pro.id === 'valorant_florescent') {
      learnParts.push('参考其「中指收于滚轮后中轴稳压 + 轻悬腕降摩擦」的力学思路');
    } else if (pro.gripConfidence === 'public_visual') {
      learnParts.push(`公开影像偏${GRIP_CN[pro.grip] || '动态混合'}，可观察其微调时掌心留空思路`);
    }

    const dontCopy =
      pro.isOutlier
        ? `属${pro.outlierLabel || '极端流派特例'}，切勿直接硬抄参数，需结合你的桌面空间用 A/B 复测验证`
        : `不要 1:1 硬掰他的手指角度或盲抄 DPI 数字（建议先在 ${recommendedCmRange[0]}~${recommendedCmRange[1]}cm 区间做 ±10% 微调对照）`;

    return {
      pro,
      similarity,
      whatToLearn: learnParts.join('；'),
      whatNotToCopy: dontCopy,
    };
  });

  return {
    coreProblemTitle,
    coreProblemPlain,
    symptoms: symptoms.slice(0, 4),
    gripDiagnosisTitle: `你的【${gripName}】+ 桌面姿态隐患拆解`,
    gripIssues,
    gripQuickFix,
    proTemplates,
  };
}

export function generateDiagnosisReport(params: {
  profile: UserProfile;
  metrics: KinematicsMetrics;
  rules: DiagnosticRule[];
  pros: ProPlayer[];
  mbtiConfig: MbtiConfig;
  twelveStyles: TwelveStyle[];
  historyMetrics?: KinematicsMetrics[];
}): DiagnosisReport {
  const { profile, metrics, rules, pros, mbtiConfig, twelveStyles, historyMetrics = [] } = params;

  const matched = rules
    .filter((r) => ruleMatches(r, profile, metrics))
    .sort((a, b) => b.priority - a.priority);

  const primaryRule = matched[0] || rules[rules.length - 1];
  const secondaryTips = matched
    .slice(1)
    .filter((r) => r.id !== primaryRule.id && r.priority >= 70)
    .slice(0, 2);

  const twelveStyle =
    twelveStyles.find((s) => s.id === primaryRule.styleId) || twelveStyles[0];

  const mbti = computeGunplayMbti(profile, metrics, mbtiConfig);
  const similarPros = matchSimilarPros(profile, pros, 3);
  const unlockedTier = evaluateUnlockedTier(metrics, historyMetrics);

  const rangeKey =
    profile.game === 'cs2'
      ? 'cs2'
      : profile.rolePref === 'entry_duelist'
      ? 'valorant_duelist'
      : 'valorant_support';
  const recommendedCmRange: [number, number] =
    primaryRule.recommendedCmRange[rangeKey] ||
    (profile.game === 'cs2' ? [41, 52] : profile.rolePref === 'entry_duelist' ? [37, 48] : [50, 68]);

  const coachStory = buildCoachPlainStory(profile, metrics, primaryRule, similarPros, recommendedCmRange);

  return {
    id: `da_${Date.now().toString(36)}`,
    createdAt: new Date().toISOString(),
    profile,
    metrics,
    primaryRule,
    secondaryTips,
    twelveStyle,
    mbti,
    recommendedCmRange,
    similarPros,
    coachStory,
    unlockedTier,
    demonThreePart: {
      diagnosis: `你本次更接近「${twelveStyle.name} · ${mbti.code}」特征：${primaryRule.diagnosisSummary}`,
      prescription: `这周只试一个动作（不要一次改三样）：${primaryRule.singleAction}`,
      boundary: `${primaryRule.shieldNote}（本报告为排查假设而非定性标签；舒服、稳定、可重复比盲抄数字更重要。）`,
    },
  };
}

export function buildByokCoachPrompt(report: DiagnosisReport): string {
  const { profile, metrics, primaryRule, mbti, twelveStyle, recommendedCmRange } = report;
  const gameName = profile.game === 'cs2' ? 'CS2' : '无畏契约（Valorant）';
  return [
    `请以硬核 FPS 瞄准生物力学与桌面人体工学教练的身份，帮我深度解读以下《恶魔瞄准（DemonAim）》实测数据（不要推荐购买任何具体外设品牌，严格遵循一次只改一项、鼓励 A/B 复测验证的科学原则）：`,
    ``,
    `【基础档案】`,
    `- 主玩游戏：${gameName}（位置偏好：${profile.rolePref}）`,
    `- 当前灵敏度：DPI ${profile.dpi} × Sens ${profile.sens} = ${profile.cm360} cm/360°`,
    `- 自然握姿：${GRIP_CN[profile.grip] || profile.grip}（手指排布：${LAYOUT_CN[profile.fingerLayout || '1-2-2']}；掌心空隙：${profile.palmGap}；手腕触垫：${WRIST_CN[profile.wristContact || 'light_glide']}）`,
    profile.customGripNote ? `- 玩家自定义握姿细节描述：${profile.customGripNote}` : null,
    `- 桌面人体工学：前臂放桌=${profile.forearmDepth}，桌椅高度=${profile.deskErgonomics}，手型=${profile.handSize}，鼠标体感=${profile.mouseFeel}`,
    profile.pollingRateHz ? `- 实测鼠标回报率：${profile.pollingRateHz} Hz` : null,
    ``,
    `【本次三段式运动学实测指标（有效样本 ${metrics.validTrials} 次 · 综合机械评分 ${metrics.overallScore}/1000 (${metrics.grade})）】`,
    `- 首枪命中率：${metrics.accuracy}% | 平均启动反应：${metrics.avgReactionMs} ms`,
    `- 主拉耗时：${metrics.avgPrimaryMs} ms | 末段微调耗时：${metrics.avgMicroMs} ms（微调占比 ${metrics.microTimeRatio}%）`,
    `- 过冲率：${metrics.overshootRate}%（平均过冲 ${metrics.overshootMagnitude}°）| 欠冲率：${metrics.undershootRate}%`,
    `- 轨迹弧度偏移：${metrics.arcDeviation}/100 | 跟枪抖动指数：${metrics.jitterIndex}/100 | 跟枪在靶率：${metrics.trackingOnTarget}%`,
    `- 急停刹车手感：${metrics.damping?.dampingLabel ?? '--'}（平滑度 ${metrics.damping?.flickSmoothness ?? '--'}/100，末段折返 ${metrics.damping?.avgReversals ?? 0} 次，低速拖尾 ${metrics.damping?.tailDragMs ?? 0}ms，参考系数 ζ=${metrics.damping?.dampingRatio ?? '--'}）`,
    metrics.aimTheory
      ? `- 进阶瞄准理论指标：输出速度 ${metrics.aimTheory.kps} 球/秒（单球均时 ${metrics.aimTheory.avgTtkMs}ms）| 首拉到位率 ${metrics.aimTheory.initialFlickLandRate}% | 确认停顿 ${metrics.aimTheory.confirmTimeMs}ms | 路线直线效率 ${metrics.aimTheory.pathEfficiencyPct}% | 整局节奏稳定度 ${metrics.aimTheory.consistencyPct}%`
      : null,
    `- 左右/上下与点击带偏：左 ${metrics.asymmetry?.leftAvgMs ?? 0}ms(过冲${metrics.asymmetry?.leftOvershootRate ?? 0}%) vs 右 ${metrics.asymmetry?.rightAvgMs ?? 0}ms(过冲${metrics.asymmetry?.rightOvershootRate ?? 0}%) | 上误差 ${metrics.asymmetry?.upErrDeg ?? 0}° vs 下误差 ${metrics.asymmetry?.downErrDeg ?? 0}° | 开枪前50ms点击带偏 ${metrics.asymmetry?.clickDriftDeg ?? 0}°`,
    `- 纵横误差比（Y/X）：${metrics.xyErrorRatio}`,
    ``,
    `【恶魔瞄准规则引擎初诊】`,
    `- 枪法 MBTI：${mbti.code}（${mbti.title}）| 恶魔十二式：${twelveStyle.name}`,
    `- 初诊结论：${primaryRule.demonTitle} — ${primaryRule.diagnosisSummary}`,
    `- 建议参考区间：${recommendedCmRange[0]}~${recommendedCmRange[1]} cm/360°`,
    ``,
    `请帮我：1) 交叉分析我最优先该改的是“张力/握姿”“桌面姿态”还是“灵敏度”；2) 给出未来 7 天每天 10 分钟的具体练枪动作与 A/B 复测观察指标。`,
  ]
    .filter((line) => line !== null)
    .join('\n');
}
