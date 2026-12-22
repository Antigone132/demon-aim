#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  analyzeKinematics,
  buildByokCoachPrompt,
  calcCm360,
  convertSensitivity,
  generateDiagnosisReport,
  type DiagnosticRule,
  type FlickTrial,
  type GameId,
  type KinematicsMetrics,
  type MbtiConfig,
  type ProPlayer,
  type TrackingSample,
  type TwelveStyle,
  type UserProfile,
} from '@demon-aim/core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..', '..', '..');

function loadJson<T>(relPath: string): T {
  const full = path.join(repoRoot, relPath);
  return JSON.parse(fs.readFileSync(full, 'utf8')) as T;
}

function getArg(args: string[], flag: string, fallback?: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx >= 0 && idx + 1 < args.length) return args[idx + 1];
  return fallback;
}

function printHelp() {
  console.log(`
恶魔瞄准（DemonAim）CLI v1.0.0 — 开源本地离线瞄准分析工具
合规声明：纯离线文件解析，不接触任何游戏进程，不收集任何数据。

用法:
  demon-aim convert --from cs2 --to valorant --dpi 800 --sens 1.25 [--target-dpi 1600]
  demon-aim pros [--game cs2|valorant] [--role duelist|awper|rifler|sentinel] [--region CN|INTL]
  demon-aim analyze <file.json|kovaaks.csv> [--game cs2|valorant] [--dpi 800] [--sens 1.25] [--format md|json] [--byok]

BYOK 可选环境变量（完全直连您自选的官方 OpenAI 兼容接口）:
  DEMONAIM_API_BASE   默认 https://api.deepseek.com/v1
  DEMONAIM_API_KEY    您的官方 API Key
  DEMONAIM_MODEL      默认 deepseek-chat
`);
}

function parseKovaaksCsvSummary(csvText: string): KinematicsMetrics | null {
  const lines = csvText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  let shots = 0;
  let hits = 0;
  let avgTtkSec = 0;
  for (const line of lines) {
    const [k, v] = line.split(':').map((s) => s.trim());
    if (!k || !v) continue;
    if (/^Kills$/i.test(k)) hits = Math.max(hits, Number(v) || 0);
    if (/^Hit Count$/i.test(k)) hits = Number(v) || hits;
    if (/^Miss Count$/i.test(k)) shots = hits + (Number(v) || 0);
    if (/^Avg TTK$/i.test(k)) avgTtkSec = Number(v) || 0;
  }
  if (hits < 5) return null;
  const accuracy = shots > 0 ? Math.round((hits / shots) * 100) : 75;
  const estOvershoot = Math.max(8, Math.min(60, Math.round((100 - accuracy) * 0.72)));
  const estUndershoot = Math.max(6, Math.min(45, Math.round((100 - accuracy) * 0.45)));
  const avgReaction = avgTtkSec > 0 ? Math.min(480, Math.max(170, Math.round(avgTtkSec * 420))) : 255;

  return {
    sampleSource: 'cli_import',
    validTrials: hits,
    accuracy,
    overallScore: Math.round(Math.min(950, Math.max(250, accuracy * 8.5))),
    grade: accuracy >= 88 ? 'S' : accuracy >= 78 ? 'A' : accuracy >= 65 ? 'B' : 'C',
    subScores: {
      flick: Math.max(25, 100 - estOvershoot * 1.2),
      micro: Math.max(25, Math.round(accuracy * 0.95)),
      tracking: accuracy,
    },
    asymmetry: {
      leftCount: 0,
      rightCount: 0,
      leftAvgMs: 0,
      rightAvgMs: 0,
      leftOvershootRate: 0,
      rightOvershootRate: 0,
      upErrDeg: 0,
      downErrDeg: 0,
      clickDriftDeg: 0,
      firstShotHitRate: accuracy,
      dominantInsight: 'CSV 汇总文件不含逐帧坐标，左右不对称分析需使用 60s/90s 网页测试或原始 JSON。',
    },
    damping: {
      flickSmoothness: Math.round(accuracy * 0.9),
      dampingRatio: 1.0,
      dampingState: 'critically_damped',
      dampingLabel: 'CSV 摘要模式',
      avgReversals: 0,
      tailDragMs: 0,
      subPeakCount: 1,
      summary: 'CSV 汇总不含速度波形，请使用网页测试或原始 JSON 查看真实拉枪阻尼与 v(t) 曲线。',
      rootCauses: [],
      selfCheck30s: '使用网页 3D 靶场或本地视频追踪可获取完整阻尼诊断。',
      fixSteps: [],
      targetFeel: '单峰钟形速度曲线，临界阻尼 ζ ≈ 1.0。',
    },
    avgReactionMs: avgReaction,
    avgPrimaryMs: 210,
    avgMicroMs: Math.round(115 + (100 - accuracy) * 2.1),
    microTimeRatio: Math.min(68, Math.max(24, Math.round(32 + (100 - accuracy) * 0.45))),
    overshootRate: estOvershoot,
    overshootMagnitude: 0.85,
    undershootRate: estUndershoot,
    arcDeviation: 28,
    jitterIndex: Math.min(75, Math.max(18, Math.round(22 + (100 - accuracy) * 0.8))),
    trackingOnTarget: accuracy,
    xyErrorRatio: 1.04,
    avgPeakSpeedDegPerSec: 180,
    radarScores: {
      braking: Math.max(20, 100 - estOvershoot * 1.4),
      straightness: 72,
      micro: Math.max(25, Math.round(accuracy * 0.95)),
      smoothness: Math.max(25, Math.round(accuracy * 0.92)),
      speed: Math.max(30, Math.round(100 - (avgReaction - 170) * 0.25)),
      vertical: 84,
    },
    confidence: 'medium',
  };
}

async function runByokCoach(prompt: string): Promise<string> {
  const apiKey = process.env.DEMONAIM_API_KEY;
  if (!apiKey) {
    return '⚠️ 未检测到环境变量 DEMONAIM_API_KEY，已跳过在线 AI 追问（请设置您自己的官方 Key，或手动复制下方 Prompt）。';
  }
  const base = (process.env.DEMONAIM_API_BASE || 'https://api.deepseek.com/v1').replace(/\/$/, '');
  const model = process.env.DEMONAIM_MODEL || 'deepseek-chat';
  const res = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: '你是专业严谨的 FPS 瞄准生物力学与人体工学教练，不推荐外设购买，遵循一次只改一项与 A/B 复测验证原则。' },
        { role: 'user', content: prompt },
      ],
      temperature: 0.4,
    }),
  });
  if (!res.ok) {
    return `⚠️ BYOK 请求失败（HTTP ${res.status}），请检查 DEMONAIM_API_BASE / DEMONAIM_API_KEY / DEMONAIM_MODEL。`;
  }
  const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  return data.choices?.[0]?.message?.content || '（接口返回为空）';
}

async function main() {
  const args = process.argv.slice(2);
  const cmd = args[0];

  if (!cmd || cmd === '--help' || cmd === '-h') {
    printHelp();
    return;
  }

  if (cmd === 'convert') {
    const from = (getArg(args, '--from', 'cs2') as GameId) || 'cs2';
    const to = (getArg(args, '--to', 'valorant') as GameId) || 'valorant';
    const dpi = Number(getArg(args, '--dpi', '800'));
    const sens = Number(getArg(args, '--sens', '1.25'));
    const targetDpi = Number(getArg(args, '--target-dpi', String(dpi)));
    const result = convertSensitivity(from, to, dpi, sens, targetDpi);
    console.log(JSON.stringify({ from, to, dpi, sens, targetDpi, ...result }, null, 2));
    return;
  }

  if (cmd === 'pros') {
    const pros = loadJson<ProPlayer[]>('data/pros/pros.json');
    const game = getArg(args, '--game');
    const role = getArg(args, '--role');
    const region = getArg(args, '--region');
    const filtered = pros.filter((p) => {
      if (game && p.game !== game) return false;
      if (role && p.role !== role) return false;
      if (region && p.region.toUpperCase() !== region.toUpperCase()) return false;
      return true;
    });
    console.table(
      filtered.map((p) => ({
        选手: p.cnName ? `${p.name} (${p.cnName})` : p.name,
        游戏: p.game.toUpperCase(),
        赛区: p.region,
        位置: p.roleLabel,
        DPI: p.dpi,
        Sens: p.sens,
        'cm/360°': p.cm360,
        握姿参考: `${p.grip} (${p.gripConfidence})`,
        快照: p.snapshotDate,
      }))
    );
    return;
  }

  if (cmd === 'analyze') {
    const filePath = args[1];
    if (!filePath || !fs.existsSync(filePath)) {
      console.error('❌ 请提供有效的本地文件路径（DemonAim 导出的 .json 或 KovaaK 统计 .csv）。');
      process.exit(1);
    }
    const format = getArg(args, '--format', 'md');
    const useByok = args.includes('--byok');
    const raw = fs.readFileSync(filePath, 'utf8');

    const pros = loadJson<ProPlayer[]>('data/pros/pros.json');
    const rules = loadJson<DiagnosticRule[]>('data/theory/rules.json');
    const mbtiConfig = loadJson<MbtiConfig>('data/theory/mbti.json');
    const twelveStyles = loadJson<TwelveStyle[]>('data/theory/twelve_styles.json');

    let profile: UserProfile;
    let metrics: KinematicsMetrics;

    if (filePath.toLowerCase().endsWith('.csv')) {
      const parsed = parseKovaaksCsvSummary(raw);
      if (!parsed) {
        console.error('❌ CSV 有效击杀样本不足或格式不支持，为防误诊拒绝生成报告。');
        process.exit(1);
      }
      const game = (getArg(args, '--game', 'cs2') as GameId) || 'cs2';
      const dpi = Number(getArg(args, '--dpi', '800'));
      const sens = Number(getArg(args, '--sens', game === 'cs2' ? '1.25' : '0.35'));
      profile = {
        game,
        rolePref: 'allround',
        dpi,
        sens,
        cm360: calcCm360(game, dpi, sens),
        cs2Stretched: game === 'cs2',
        grip: 'relaxed_claw',
        palmGap: 'medium',
        forearmDepth: 'mid_forearm',
        deskErgonomics: 'neutral',
        handSize: 'medium',
        mouseFeel: 'balanced',
      };
      metrics = parsed;
    } else {
      const json = JSON.parse(raw) as {
        profile: UserProfile;
        trials?: FlickTrial[];
        trackingSamples?: TrackingSample[];
        metrics?: KinematicsMetrics;
      };
      profile = json.profile;
      metrics = json.metrics || analyzeKinematics(json.trials || [], json.trackingSamples || [], 'cli_import');
    }

    if (metrics.confidence === 'low') {
      console.error(`❌ 拒答保护触发：${metrics.rejectReason}`);
      process.exit(1);
    }

    const report = generateDiagnosisReport({
      profile,
      metrics,
      rules,
      pros,
      mbtiConfig,
      twelveStyles,
    });

    if (format === 'json') {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log(`# 恶魔瞄准（DemonAim）离线诊断报告\n`);
      console.log(`- **枪法 MBTI**：\`${report.mbti.code}\` — ${report.mbti.title}（${report.mbti.tag}）`);
      console.log(`- **恶魔十二式**：${report.twelveStyle.name}（${report.twelveStyle.tagline}）`);
      console.log(`- **当前配置**：${profile.game.toUpperCase()} | DPI ${profile.dpi} × ${profile.sens} = **${profile.cm360} cm/360°**`);
      console.log(`- **核心指标**：命中 ${metrics.accuracy}% | 反应 ${metrics.avgReactionMs}ms | 过冲 ${metrics.overshootRate}% | 欠冲 ${metrics.undershootRate}% | 弧度 ${metrics.arcDeviation} | 抖动 ${metrics.jitterIndex}`);
      console.log(`\n## 恶魔教练三段诊断`);
      console.log(`1. **诊断**：${report.demonThreePart.diagnosis}`);
      console.log(`2. **处方**：${report.demonThreePart.prescription}`);
      console.log(`3. **边界**：${report.demonThreePart.boundary}`);
      console.log(`\n## 建议尝试区间\n${report.recommendedCmRange[0]} ~ ${report.recommendedCmRange[1]} cm/360°`);
      console.log(`\n## 相似风格参考选手（公开快照参考，切勿盲抄）`);
      for (const s of report.similarPros) {
        console.log(`- **${s.pro.name}** (${s.pro.cm360} cm/360°, 相似度 ${s.similarity}%) — ${s.reason}`);
      }
      if (useByok) {
        console.log(`\n## BYOK AI 深度解读`);
        console.log(await runByokCoach(buildByokCoachPrompt(report)));
      }
    }
    return;
  }

  printHelp();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
