import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Copy,
  Check,
  Download,
  Share2,
  Swords,
  AlertTriangle,
  Sparkles,
  FileJson,
  Shield,
  Maximize2,
} from 'lucide-react';
import { DetailModal } from './DetailModal';
import {
  buildByokCoachPrompt,
  encodePkPayload,
  type DiagnosisReport,
  type FlickTrial,
  type PkSharePayload,
  type TrackingSample,
} from '@demon-aim/core';
import type { ByokConfig } from '../lib/storage';
import { callByokCoach } from '../lib/byok';
import { FlickStandardGuide } from './FlickStandardGuide';

interface Props {
  report: DiagnosisReport;
  previousReport?: DiagnosisReport;
  pkOpponent?: PkSharePayload | null;
  nick: string;
  onChangeNick: (n: string) => void;
  byokConfig: ByokConfig;
  onOpenByokModal: () => void;
  rawSession?: { trials: FlickTrial[]; trackingSamples: TrackingSample[] } | null;
  onRetest: () => void;
  onApplySuggestedCm: (targetCm: number) => void;
  onGoRoadmap: () => void;
}

const RADAR_LABELS = ['刹车制动', '轨迹直线', '末段微调', '跟枪平滑', '启动速度', '纵横均衡'];

export const DiagnosticReport: React.FC<Props> = ({
  report,
  previousReport,
  pkOpponent,
  nick,
  onChangeNick,
  byokConfig,
  onOpenByokModal,
  rawSession,
  onRetest,
  onApplySuggestedCm,
  onGoRoadmap,
}) => {
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [copiedPk, setCopiedPk] = useState(false);
  const [checkedSymptoms, setCheckedSymptoms] = useState<Record<number, boolean>>({});
  const [openDetail, setOpenDetail] = useState<'damping' | 'standard' | 'asymmetry' | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiReply, setAiReply] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  const toggleSymptom = (idx: number) =>
    setCheckedSymptoms((prev) => ({ ...prev, [idx]: !prev[idx] }));

  const replayCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const { metrics, profile, mbti, twelveStyle, primaryRule, secondaryTips, recommendedCmRange, similarPros } = report;
  const overallScore = metrics.overallScore ?? Math.round((metrics.radarScores.braking + metrics.radarScores.straightness + metrics.radarScores.micro + metrics.radarScores.smoothness + metrics.radarScores.speed + metrics.radarScores.vertical) * 1.65);
  const grade = metrics.grade ?? (overallScore >= 820 ? 'S' : overallScore >= 660 ? 'A' : 'B');
  const subScores = metrics.subScores ?? {
    flick: Math.round((metrics.radarScores.braking + metrics.radarScores.straightness + metrics.radarScores.speed) / 3),
    micro: Math.round((metrics.radarScores.micro + metrics.radarScores.vertical) / 2),
    tracking: Math.round((metrics.trackingOnTarget + metrics.radarScores.smoothness) / 2),
  };
  const userRadar: [number, number, number, number, number, number] = [
    metrics.radarScores.braking,
    metrics.radarScores.straightness,
    metrics.radarScores.micro,
    metrics.radarScores.smoothness,
    metrics.radarScores.speed,
    metrics.radarScores.vertical,
  ];

  // Draw real trajectory replay with crimson overshoot segment
  useEffect(() => {
    const canvas = replayCanvasRef.current;
    const replay = metrics.sampleReplay;
    if (!canvas || !replay || replay.points.length < 2) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = '#07080B';
    ctx.fillRect(0, 0, w, h);

    // Subtle grid
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    for (let gx = 40; gx < w; gx += 40) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
      ctx.stroke();
    }
    for (let gy = 40; gy < h; gy += 40) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
      ctx.stroke();
    }

    const xs = [...replay.points.map((p) => p.x), replay.targetX];
    const ys = [...replay.points.map((p) => p.y), replay.targetY];
    const minX = Math.min(...xs) - 2.5;
    const maxX = Math.max(...xs) + 2.5;
    const minY = Math.min(...ys) - 2.5;
    const maxY = Math.max(...ys) + 2.5;
    const span = Math.max(maxX - minX, maxY - minY, 4);
    const scale = (Math.min(w, h) - 64) / span;
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const mapX = (x: number) => w / 2 + (x - cx) * scale;
    const mapY = (y: number) => h / 2 + (y - cy) * scale;

    // Ideal straight dashed reference line
    const p0 = replay.points[0];
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.setLineDash([5, 5]);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(mapX(p0.x), mapY(p0.y));
    ctx.lineTo(mapX(replay.targetX), mapY(replay.targetY));
    ctx.stroke();
    ctx.setLineDash([]);

    // Target circle
    const trPx = Math.max(10, replay.targetRadius * scale);
    ctx.beginPath();
    ctx.arc(mapX(replay.targetX), mapY(replay.targetY), trPx, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 42, 75, 0.2)';
    ctx.fill();
    ctx.strokeStyle = '#FF2A4B';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Start marker
    ctx.beginPath();
    ctx.arc(mapX(p0.x), mapY(p0.y), 4.5, 0, Math.PI * 2);
    ctx.fillStyle = '#A1A1AA';
    ctx.fill();

    // Actual cursor path: cyan normal, crimson if overshoot tail
    for (let i = 1; i < replay.points.length; i++) {
      const prev = replay.points[i - 1];
      const cur = replay.points[i];
      const isOverSeg = replay.overshootIndex !== null && i >= Math.max(1, replay.overshootIndex - 1);
      ctx.strokeStyle = isOverSeg ? '#FF2A4B' : '#00F0FF';
      ctx.lineWidth = isOverSeg ? 3 : 2.2;
      ctx.beginPath();
      ctx.moveTo(mapX(prev.x), mapY(prev.y));
      ctx.lineTo(mapX(cur.x), mapY(cur.y));
      ctx.stroke();
    }

    // Highlight overshoot peak dot
    if (replay.overshootIndex !== null && replay.points[replay.overshootIndex]) {
      const op = replay.points[replay.overshootIndex];
      ctx.beginPath();
      ctx.arc(mapX(op.x), mapY(op.y), 5.5, 0, Math.PI * 2);
      ctx.fillStyle = '#FF2A4B';
      ctx.fill();
      ctx.fillStyle = '#FF2A4B';
      ctx.font = 'bold 11px monospace';
      ctx.fillText('过冲顶点', mapX(op.x) + 8, mapY(op.y) - 6);
    }

    // Legend
    ctx.fillStyle = '#A1A1AA';
    ctx.font = '11px monospace';
    ctx.fillText('虚线=理想直线  青线=主拉路径  红线=过冲/折返修正', 12, h - 12);
  }, [metrics.sampleReplay]);

  const buildEnrichedPrompt = () => {
    const base = buildByokCoachPrompt(report);
    const confirmed = (report.coachStory?.symptoms || []).filter((_, idx) => !!checkedSymptoms[idx]);
    if (confirmed.length === 0) return base;
    return `${base}\n\n【玩家亲口勾选确认的实战高频体感】\n${confirmed
      .map((s) => `- ${s.title}（触发指标：${s.triggerMetric}）`)
      .join('\n')}\n请优先围绕上述玩家亲口确认的体感给出 1 条最立竿见影的改法。`;
  };

  const handleCopyPrompt = async () => {
    const prompt = buildEnrichedPrompt();
    await navigator.clipboard.writeText(prompt);
    setCopiedPrompt(true);
    setTimeout(() => setCopiedPrompt(false), 2000);
  };

  const handleCopyPkLink = async () => {
    const code = encodePkPayload(report, nick);
    const url = `${window.location.origin}${window.location.pathname}?pk=${code}`;
    await navigator.clipboard.writeText(url);
    setCopiedPk(true);
    setTimeout(() => setCopiedPk(false), 2400);
  };

  const handleRunByok = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const prompt = buildEnrichedPrompt();
      const reply = await callByokCoach(byokConfig, prompt);
      setAiReply(reply);
    } catch (e) {
      setAiError(e instanceof Error ? e.message : '调用失败');
    } finally {
      setAiLoading(false);
    }
  };

  const handleExportCliJson = () => {
    const blob = new Blob(
      [
        JSON.stringify(
          {
            profile,
            metrics,
            trials: rawSession?.trials || [],
            trackingSamples: rawSession?.trackingSamples || [],
          },
          null,
          2
        ),
      ],
      { type: 'application/json' }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `demon-aim-${profile.game}-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Generate downloadable Black-Red Demon Dossier Share Card PNG locally via Canvas
  const handleDownloadShareCard = () => {
    const c = document.createElement('canvas');
    c.width = 900;
    c.height = 540;
    const ctx = c.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#090A0E';
    ctx.fillRect(0, 0, 900, 540);
    ctx.strokeStyle = '#FF2A4B';
    ctx.lineWidth = 4;
    ctx.strokeRect(16, 16, 868, 508);

    // Header
    ctx.fillStyle = '#FF2A4B';
    ctx.font = 'bold 16px monospace';
    ctx.fillText('DEMONAIM · 恶魔瞄准 档案体检卡 (V1.0 开源本地实测)', 42, 58);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 44px sans-serif';
    ctx.fillText(`${mbti.code} · ${twelveStyle.name}`, 42, 118);

    ctx.fillStyle = '#00F0FF';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText(`${mbti.title}  |  ${nick}  |  机械评分 ${overallScore} (${grade})`, 42, 154);

    ctx.fillStyle = '#D4D4D8';
    ctx.font = '15px sans-serif';
    ctx.fillText(
      `游戏: ${profile.game === 'cs2' ? 'CS2' : '无畏契约'}  ·  ${profile.dpi} DPI × ${profile.sens} = ${profile.cm360} cm/360°  ·  解锁等级: LV.${report.unlockedTier}`,
      42,
      190
    );

    // Key metrics boxes
    const stats = [
      { l: '过冲率', v: `${metrics.overshootRate}%`, c: '#FF2A4B' },
      { l: '欠冲率', v: `${metrics.undershootRate}%`, c: '#F59E0B' },
      { l: '轨迹弧度', v: `${metrics.arcDeviation}`, c: '#00F0FF' },
      { l: '跟枪抖动', v: `${metrics.jitterIndex}`, c: '#00F0FF' },
      { l: '启动反应', v: `${metrics.avgReactionMs}ms`, c: '#FFFFFF' },
      { l: '微调占比', v: `${metrics.microTimeRatio}%`, c: '#FFFFFF' },
    ];
    stats.forEach((st, i) => {
      const bx = 42 + (i % 3) * 185;
      const by = 220 + Math.floor(i / 3) * 84;
      ctx.fillStyle = '#141720';
      ctx.fillRect(bx, by, 170, 70);
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 1;
      ctx.strokeRect(bx, by, 170, 70);
      ctx.fillStyle = '#A1A1AA';
      ctx.font = '12px sans-serif';
      ctx.fillText(st.l, bx + 14, by + 24);
      ctx.fillStyle = st.c;
      ctx.font = 'bold 26px monospace';
      ctx.fillText(st.v, bx + 14, by + 55);
    });

    // Draw radar on right side
    const rcx = 735;
    const rcy = 290;
    const rad = 115;
    for (let ring = 1; ring <= 3; ring++) {
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const ang = (Math.PI * 2 * i) / 6 - Math.PI / 2;
        const x = rcx + Math.cos(ang) * ((rad * ring) / 3);
        const y = rcy + Math.sin(ang) * ((rad * ring) / 3);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.strokeStyle = 'rgba(255,255,255,0.15)';
      ctx.stroke();
    }
    ctx.beginPath();
    userRadar.forEach((val, i) => {
      const ang = (Math.PI * 2 * i) / 6 - Math.PI / 2;
      const x = rcx + Math.cos(ang) * ((rad * val) / 100);
      const y = rcy + Math.sin(ang) * ((rad * val) / 100);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.fillStyle = 'rgba(255, 42, 75, 0.32)';
    ctx.fill();
    ctx.strokeStyle = '#FF2A4B';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.fillStyle = '#D4D4D8';
    ctx.font = '12px sans-serif';
    RADAR_LABELS.forEach((lb, i) => {
      const ang = (Math.PI * 2 * i) / 6 - Math.PI / 2;
      const x = rcx + Math.cos(ang) * (rad + 22) - 22;
      const y = rcy + Math.sin(ang) * (rad + 18) + 4;
      ctx.fillText(lb, x, y);
    });

    // Bottom prescription + shield
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText(`恶魔处方：${primaryRule.demonTitle} · 建议对比区间 ${recommendedCmRange[0]}~${recommendedCmRange[1]} cm/360°`, 42, 435);
    ctx.fillStyle = '#A1A1AA';
    ctx.font = '13px sans-serif';
    ctx.fillText(`风格最接近参考：${similarPros.map((s) => `${s.pro.name}(${s.similarity}%)`).join(' / ')}`, 42, 464);
    ctx.fillStyle = '#71717A';
    ctx.font = '11px sans-serif';
    ctx.fillText('免责声明：本卡片基于本地轨迹实测生成，仅作排查假设参考，与各游戏及职业选手无隶属背书关系。', 42, 498);

    const a = document.createElement('a');
    a.href = c.toDataURL('image/png');
    a.download = `DemonAim-${mbti.code}-${profile.game}.png`;
    a.click();
  };

  return (
    <div className="space-y-6">
      {/* Top Identity Banner: MBTI + 恶魔十二式 + Share Actions */}
      <div className="hud-panel-red hud-cut p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <span className="px-2.5 py-0.5 bg-[#FF2A4B] text-white text-xs font-mono-num font-bold">
                枪法 MBTI · {mbti.code}
              </span>
              <span className="px-2.5 py-0.5 bg-[#00F0FF]/15 border border-[#00F0FF]/40 text-[#00F0FF] text-xs font-bold">
                恶魔十二式 · {twelveStyle.name}
              </span>
              <span className="px-2 py-0.5 bg-white/10 text-zinc-200 text-xs font-mono-num">
                机械等级 LV.{report.unlockedTier}
              </span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
              {mbti.title}
            </h2>
            <p className="text-sm text-zinc-300 mt-1">{mbti.summary}</p>
            <p className="text-xs text-zinc-400 mt-1">
              {twelveStyle.tagline} · {mbti.archetype}
            </p>
          </div>

          <div className="flex flex-col items-end gap-2">
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={nick}
                onChange={(e) => onChangeNick(e.target.value)}
                placeholder="你的卡面昵称"
                className="bg-black/60 border border-white/15 px-2.5 py-1.5 text-xs text-white w-32"
              />
              <button
                onClick={handleDownloadShareCard}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#FF2A4B] hover:bg-[#ff3d5c] text-white text-xs font-bold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> 保存恶魔档案卡
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={handleCopyPkLink}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#00F0FF]/15 hover:bg-[#00F0FF]/25 border border-[#00F0FF]/40 text-[#00F0FF] text-xs font-bold cursor-pointer"
              >
                {copiedPk ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
                {copiedPk ? '已复制基友 PK 链接！' : '复制开黑基友 PK 链接'}
              </button>
              <button
                onClick={handleExportCliJson}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-white/15 text-zinc-300 hover:text-white text-xs cursor-pointer"
                title="导出原始轨迹 JSON 供开源 CLI 本地复盘"
              >
                <FileJson className="w-3.5 h-3.5" /> 导出 CLI JSON
              </button>
            </div>
          </div>
        </div>

        {/* DemonScore 0-1000 & Grade + 3 Sub-Scores */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 mt-5 pt-4 border-t border-white/10">
          <div className="bg-black/60 border border-[#FF2A4B]/50 p-3.5 flex items-center justify-between">
            <div>
              <div className="text-[10px] font-mono-num text-zinc-400">恶魔机械综合评分 (0-1000)</div>
              <div className="text-3xl font-black font-mono-num text-white mt-0.5">
                {overallScore}
              </div>
              <div className="text-[10px] text-zinc-500 mt-0.5">仅衡量本次控鼠机械素养</div>
            </div>
            <div className="w-14 h-14 bg-[#FF2A4B]/20 border-2 border-[#FF2A4B] flex items-center justify-center text-2xl font-black font-mono-num text-[#FF2A4B]">
              {grade}
            </div>
          </div>

          <SubScoreCard label="广域定位分 (刹车+直线+速度)" score={subScores.flick} accent="red" />
          <SubScoreCard label="精密微调分 (收口+首枪+纵横)" score={subScores.micro} accent="cyan" />
          <SubScoreCard label="动态跟枪分 (在靶率+平滑度)" score={subScores.tracking} accent="amber" />
        </div>

        {/* 4-Axis Physical MBTI Breakdown */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 mt-3 text-xs">
          {mbti.breakdown.map((b) => (
            <div key={b.axis} className="bg-black/45 border border-white/10 p-2.5">
              <div className="text-[10px] text-zinc-500">{b.axis}</div>
              <div className="font-bold text-white mt-0.5">{b.chosen}</div>
              <div className="text-[11px] text-zinc-400 font-mono-num mt-0.5">{b.reason}</div>
            </div>
          ))}
        </div>
      </div>

      {/* NEW: Plain-Language 4-Step Coach Breakdown ("一看就懂 + 实战病症对号入座 + 握姿隐患 + 职业模板") */}
      {report.coachStory && (
        <div className="hud-panel hud-cut p-5 border-[#00F0FF]/35 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
            <div>
              <div className="text-[11px] font-mono-num text-[#00F0FF] tracking-wider">
                DEMONAIM COACH · 恶魔白话四步复盘（不说虚的，先看说中你没有）
              </div>
              <h3 className="text-lg font-black text-white mt-0.5">
                ① 核心问题定位：{report.coachStory.coreProblemTitle}
              </h3>
            </div>
            <span className="text-xs font-mono-num px-2.5 py-1 bg-[#FF2A4B]/15 border border-[#FF2A4B]/40 text-[#FF2A4B]">
              建议对照区间：{recommendedCmRange[0]}~{recommendedCmRange[1]} cm/360°
            </span>
          </div>

          <p className="text-sm text-zinc-200 leading-relaxed bg-black/45 border-l-4 border-[#FF2A4B] p-3.5">
            {report.coachStory.coreProblemPlain}
          </p>

          {/* Step 2: Relatable Symptoms Checklist */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <div className="text-xs font-bold text-white">
                ② 实战高频病症自查（勾选你排位里真中招的项 → 自动锁定本周头号改法并同步给 AI 教练）
              </div>
              <span className="text-[11px] font-mono-num text-emerald-400">
                已锁定体感：{Object.values(checkedSymptoms).filter(Boolean).length} / {report.coachStory.symptoms.length} 条
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {report.coachStory.symptoms.map((sym, idx) => {
                const hit = !!checkedSymptoms[idx];
                return (
                  <button
                    key={idx}
                    onClick={() => toggleSymptom(idx)}
                    className={`text-left p-3.5 border transition-all cursor-pointer ${
                      hit
                        ? 'border-emerald-400/60 bg-emerald-950/25'
                        : 'border-white/10 bg-black/45 hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-bold text-xs text-white leading-snug">
                        {hit ? '✅ 已锁定：' : '☐ '} {sym.title}
                      </div>
                      <span className="text-[10px] font-mono-num text-[#00F0FF] shrink-0">
                        {sym.triggerMetric}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-400 mt-1.5 leading-relaxed">{sym.detail}</p>
                  </button>
                );
              })}
            </div>
            {(() => {
              const confirmed = report.coachStory.symptoms.filter((_, idx) => !!checkedSymptoms[idx]);
              if (confirmed.length === 0) return null;
              const focusSym = confirmed[0];
              const actionTip = focusSym.triggerMetric.includes('过冲')
                ? '本周只改一件事：拉枪到 80% 行程就开始主动减速，先套用下方「降敏 10%~13%」打 60 秒看过冲率是否明显回落。'
                : focusSym.triggerMetric.includes('欠冲') || focusSym.triggerMetric.includes('微调')
                ? '本周只改一件事：抬轻手腕压力减半，大臂果断送到头位旁边再让腕指收口，并试下方「升敏 10%~13%」对照。'
                : focusSym.triggerMetric.includes('抖动') || focusSym.triggerMetric.includes('点击')
                ? '本周只改一件事：把无名指和小指夹力松掉三成，热手先做 2 分钟匀速慢跟枪，再进靶场看抖动指数变化。'
                : '本周只改一件事：先按下方 ③ 的桌面/前臂姿态把支点摆正，再复测 60 秒确认弧度与高低差误差是否下降。';
              return (
                <div className="mt-3 p-3.5 rounded-lg bg-emerald-950/25 border border-emerald-400/45 text-xs text-emerald-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-emerald-300">
                      🎯 已根据你锁定的 {confirmed.length} 条实战体感聚焦：优先攻克「{focusSym.title}」
                    </div>
                    <p className="text-zinc-200 mt-1 leading-relaxed">{actionTip}</p>
                  </div>
                  <span className="text-[10px] font-mono-num px-2 py-1 rounded bg-emerald-500/20 text-emerald-300 shrink-0 self-start sm:self-center">
                    已同步至 AI 教练 Prompt ✓
                  </span>
                </div>
              );
            })()}
          </div>

          {/* Step 3: Current Grip & Desk Posture Issues */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="p-4 bg-black/50 border border-amber-500/30">
              <div className="text-xs font-bold text-amber-300 mb-2">
                ③ {report.coachStory.gripDiagnosisTitle}
              </div>
              <ul className="space-y-2 text-xs text-zinc-300 leading-relaxed">
                {report.coachStory.gripIssues.map((issue, i) => (
                  <li key={i}>• {issue}</li>
                ))}
              </ul>
              <div className="mt-3 pt-2.5 border-t border-white/10 text-xs text-emerald-300">
                <strong>零痛点微调建议：</strong> {report.coachStory.gripQuickFix}
              </div>
            </div>

            {/* Step 4: Actionable Pro Reference Templates */}
            <div className="p-4 bg-black/50 border border-[#00F0FF]/30">
              <div className="text-xs font-bold text-[#00F0FF] mb-2">
                ④ 可供参考的职业发力模板（学思路、不盲抄数字）
              </div>
              <div className="space-y-2.5 text-xs">
                {report.coachStory.proTemplates.map((tpl) => (
                  <div key={tpl.pro.id} className="p-2.5 bg-white/[0.03] border border-white/10">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-white">
                        {tpl.pro.name}
                        {tpl.pro.cnName && <span className="text-zinc-400 font-normal ml-1">({tpl.pro.cnName})</span>}
                        <span className="ml-2 text-[10px] font-mono-num text-[#00F0FF]">{tpl.pro.cm360} cm/360°</span>
                      </span>
                      <span className="text-[10px] font-mono-num text-zinc-400">匹配度 {tpl.similarity}%</span>
                    </div>
                    <div className="text-[11px] text-emerald-300 mt-1">✓ 重点参考：{tpl.whatToLearn}</div>
                    <div className="text-[11px] text-zinc-400 mt-0.5">✕ 避坑提醒：{tpl.whatNotToCopy}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Not Satisfied With Local Rules? One-Click Handoff Full Raw Telemetry to Real AI! */}
      <div className="hud-panel p-4 border-amber-400/35 bg-amber-950/15 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="max-w-2xl">
          <div className="font-bold text-amber-200 flex items-center gap-1.5">
            <Bot className="w-4 h-4 text-amber-300" />
            觉得本地规则还没戳中你的痛点？直接把这份完整体检数据交给真实 AI 深度复诊！
          </div>
          <p className="text-[11px] text-zinc-300 mt-1 leading-relaxed">
            已打包你的全部原始指标（KPS、首拉到位率、确认停顿、路线效率、左右/上下不对称、点击带偏、握姿排布与手腕悬空状态）+ 你勾选确认的实战体感。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopyPrompt}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#00F0FF]/15 hover:bg-[#00F0FF]/25 border border-[#00F0FF]/45 text-[#00F0FF] font-bold cursor-pointer"
          >
            {copiedPrompt ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedPrompt ? '已复制！直接发给 DeepSeek/GPT/豆包' : '一键复制完整数据问免费 AI'}
          </button>
          <button
            type="button"
            onClick={handleExportCliJson}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-zinc-200 font-semibold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> 下载原始轨迹 JSON
          </button>
          <button
            type="button"
            onClick={() => (byokConfig.apiKey || byokConfig.baseUrl.includes('localhost') ? handleRunByok() : onOpenByokModal())}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#FF2A4B]/20 hover:bg-[#FF2A4B]/30 border border-[#FF2A4B]/45 text-[#FF2A4B] font-bold cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" /> BYOK 站内直出复诊
          </button>
        </div>
      </div>

      {/* Deep Aim-Theory Telemetry & Transparent Score Formula Breakdown */}
      {metrics.aimTheory && (
        <div className="hud-panel p-5 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-white">
                硬核瞄准理论深层数据 &amp; 评分等级透明拆解（拒当“玄学打分”）
              </h3>
              <p className="text-[11px] text-zinc-400 mt-0.5">
                等级说明：<strong className="text-zinc-200">{grade}</strong> — {metrics.aimTheory.scoreBreakdown.gradeMeaning}（纯靶场机械分，绝非游戏段位）
              </p>
            </div>
            <span className="text-[10px] font-mono-num px-2.5 py-1 bg-black/50 border border-white/10 text-zinc-300">
              总分公式：效率32%({metrics.aimTheory.scoreBreakdown.throughput}) + 精准28%({metrics.aimTheory.scoreBreakdown.precision}) + 稳态24%({metrics.aimTheory.scoreBreakdown.stability}) + 跟枪16%({metrics.aimTheory.scoreBreakdown.tracking})
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs font-mono-num">
            <div className="p-3 bg-black/45 border border-white/10">
              <div className="text-[10px] text-zinc-500">有效击杀速度 (KPS)</div>
              <div className="text-lg font-black text-[#00F0FF] mt-0.5">{metrics.aimTheory.kps} <span className="text-[10px] text-zinc-400">球/秒</span></div>
              <div className="text-[10px] text-zinc-400 mt-0.5">单球均时 {metrics.aimTheory.avgTtkMs}ms</div>
            </div>
            <div className="p-3 bg-black/45 border border-white/10">
              <div className="text-[10px] text-zinc-500">首拉到位率 (BardOZ)</div>
              <div className={`text-lg font-black mt-0.5 ${metrics.aimTheory.initialFlickLandRate < 55 ? 'text-[#FF2A4B]' : 'text-emerald-400'}`}>
                {metrics.aimTheory.initialFlickLandRate}%
              </div>
              <div className="text-[10px] text-zinc-400 mt-0.5">第一下甩到球边比例</div>
            </div>
            <div className="p-3 bg-black/45 border border-white/10">
              <div className="text-[10px] text-zinc-500">套头确认停顿</div>
              <div className="text-lg font-black text-white mt-0.5">{metrics.aimTheory.confirmTimeMs}ms</div>
              <div className="text-[10px] text-zinc-400 mt-0.5">
                {metrics.aimTheory.confirmTimeMs < 45 ? '偏急(易抢点描边)' : metrics.aimTheory.confirmTimeMs > 185 ? '偏犹豫(拖慢节奏)' : '理想确认窗口'}
              </div>
            </div>
            <div className="p-3 bg-black/45 border border-white/10">
              <div className="text-[10px] text-zinc-500">走线直线效率</div>
              <div className={`text-lg font-black mt-0.5 ${metrics.aimTheory.pathEfficiencyPct < 84 ? 'text-amber-300' : 'text-emerald-400'}`}>
                {metrics.aimTheory.pathEfficiencyPct}%
              </div>
              <div className="text-[10px] text-zinc-400 mt-0.5">理想直线 ÷ 实际走线</div>
            </div>
            <div className="p-3 bg-black/45 border border-white/10">
              <div className="text-[10px] text-zinc-500">整局节奏稳定度</div>
              <div className={`text-lg font-black mt-0.5 ${metrics.aimTheory.consistencyPct < 66 ? 'text-amber-300' : 'text-[#00F0FF]'}`}>
                {metrics.aimTheory.consistencyPct}%
              </div>
              <div className="text-[10px] text-zinc-400 mt-0.5">识别后段手酸掉速</div>
            </div>
            <div className="p-3 bg-black/45 border border-white/10">
              <div className="text-[10px] text-zinc-500">有效样本量</div>
              <div className="text-lg font-black text-white mt-0.5">{metrics.validTrials} <span className="text-[10px] text-zinc-400">次</span></div>
              <div className="text-[10px] text-zinc-400 mt-0.5">{metrics.validTrials >= 24 ? '拟合置信度高' : '建议90秒深度测'}</div>
            </div>
          </div>

          {/* Transparent S+ Pro Reachability Benchmark Bar */}
          <div className="p-3 bg-black/50 border border-white/10 text-[11px] flex flex-wrap items-center justify-between gap-2 text-zinc-300">
            <span className="font-bold text-[#00F0FF]">🏆 最高等级 S+ (≥900分) 透明硬门槛参考：</span>
            <span className="font-mono-num text-zinc-300">
              有效速度 ≥ 1.85 球/秒 · 首发命中 ≥ 93% · 过冲 ≤ 14% · 走线效率 ≥ 91% · 跟枪在靶 ≥ 84%（顶分高玩实测可达，慢刷/盲点无法混分）
            </span>
          </div>
        </div>
      )}

      {/* Always-Visible Physics-Driven Sensitivity & Game Setup Recommendation Card */}
      <SensitivityRecommendationCard
        report={report}
        onApplySuggestedCm={onApplySuggestedCm}
      />

      {/* Friend PK Comparison Overlay (if ?pk=... detected) */}
      {pkOpponent && (
        <div className="hud-panel hud-cut-sm p-5 border-[#00F0FF]/40">
          <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
            <div className="flex items-center gap-2 text-sm font-bold text-[#00F0FF]">
              <Swords className="w-4 h-4" />
              开黑基友 PK 对比：{nick} ({mbti.code}) VS {pkOpponent.nick} ({pkOpponent.mbti})
            </div>
            <span className="text-[11px] font-mono-num text-zinc-400">纯前端 URL 解码 · 0 服务器隐私零上传</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 text-xs font-mono-num">
            <PkStat label="机械总分" me={`${overallScore} (${grade})`} opp={`${pkOpponent.score} (${pkOpponent.grade})`} meNum={-overallScore} oppNum={-pkOpponent.score} lowerBetter />
            <PkStat label="cm/360°" me={`${profile.cm360}cm`} opp={`${pkOpponent.cm360}cm`} />
            <PkStat label="过冲率 (越低越稳)" me={`${metrics.overshootRate}%`} opp={`${pkOpponent.overshoot}%`} lowerBetter meNum={metrics.overshootRate} oppNum={pkOpponent.overshoot} />
            <PkStat label="轨迹弧度 (越低越直)" me={`${metrics.arcDeviation}`} opp={`${pkOpponent.arc}`} lowerBetter meNum={metrics.arcDeviation} oppNum={pkOpponent.arc} />
            <PkStat label="跟枪抖动 (越低越滑)" me={`${metrics.jitterIndex}`} opp={`${pkOpponent.jitter}`} lowerBetter meNum={metrics.jitterIndex} oppNum={pkOpponent.jitter} />
            <PkStat label="启动反应" me={`${metrics.avgReactionMs}ms`} opp={`${pkOpponent.reaction}ms`} lowerBetter meNum={metrics.avgReactionMs} oppNum={pkOpponent.reaction} />
          </div>
        </div>
      )}

      {/* A/B Retest Comparison Banner */}
      {previousReport && (
        <div className="hud-panel p-4 border-emerald-500/30 bg-emerald-950/10 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div>
            <span className="text-emerald-400 font-bold">A/B 复测前后对比（对比上次记录）：</span>
            <span className="text-zinc-300 font-mono-num ml-2">
              过冲 {previousReport.metrics.overshootRate}% → <strong className="text-white">{metrics.overshootRate}%</strong> ·
              弧度 {previousReport.metrics.arcDeviation} → <strong className="text-white">{metrics.arcDeviation}</strong> ·
              抖动 {previousReport.metrics.jitterIndex} → <strong className="text-white">{metrics.jitterIndex}</strong> ·
              微调占比 {previousReport.metrics.microTimeRatio}% → <strong className="text-white">{metrics.microTimeRatio}%</strong>
            </span>
          </div>
          <button
            onClick={onRetest}
            className="text-[#00F0FF] hover:underline font-semibold cursor-pointer"
          >
            微调后继续复测 →
          </button>
        </div>
      )}

      {/* Visual Telemetry Proof: Trajectory Replay + 6-Axis Radar */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="hud-panel hud-cut-sm p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-white">可视化铁证 · 真实拉枪轨迹回放</h3>
            <span className="text-[11px] font-mono-num text-zinc-400">
              有效样本 {metrics.validTrials} 次 · 命中 {metrics.accuracy}%
            </span>
          </div>
          <canvas
            ref={replayCanvasRef}
            width={480}
            height={270}
            className="w-full aspect-[16/9] border border-white/10 bg-black"
          />
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 mt-3 text-center font-mono-num">
            <MetricPill label="反应" val={`${metrics.avgReactionMs}ms`} />
            <MetricPill label="主拉" val={`${metrics.avgPrimaryMs}ms`} />
            <MetricPill label="微调" val={`${metrics.avgMicroMs}ms`} />
            <MetricPill label="过冲" val={`${metrics.overshootRate}%`} bad={metrics.overshootRate >= 28} />
            <MetricPill label="欠冲" val={`${metrics.undershootRate}%`} bad={metrics.undershootRate >= 28} />
            <MetricPill label="Y/X比" val={`${metrics.xyErrorRatio}`} bad={metrics.xyErrorRatio >= 1.28} />
          </div>
        </div>

        <div className="hud-panel hud-cut-sm p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-bold text-white">六维机械控鼠雷达图</h3>
            <div className="flex items-center gap-3 text-[11px]">
              <span className="text-[#FF2A4B]">● 你的实测</span>
              {pkOpponent && <span className="text-[#00F0FF]">● {pkOpponent.nick}</span>}
            </div>
          </div>
          <RadarSvg scores={userRadar} opponentScores={pkOpponent?.radar} />
          <div className="grid grid-cols-3 gap-2 text-xs font-mono-num mt-2">
            <div className="bg-black/40 p-2 border border-white/10">
              <span className="text-zinc-500 text-[10px] block">弧度偏移 (越低越直)</span>
              <span className="text-white font-bold">{metrics.arcDeviation} / 100</span>
            </div>
            <div className="bg-black/40 p-2 border border-white/10">
              <span className="text-zinc-500 text-[10px] block">跟枪抖动 (越低越稳)</span>
              <span className="text-white font-bold">{metrics.jitterIndex} / 100</span>
            </div>
            <div className="bg-black/40 p-2 border border-white/10">
              <span className="text-zinc-500 text-[10px] block">跟枪在靶率</span>
              <span className="text-[#00F0FF] font-bold">{metrics.trackingOnTarget}%</span>
            </div>
          </div>
        </div>
      </div>

      {/* Plain-Language Braking Feel & Flick Smoothness Panel */}
      {metrics.damping && (
        <div className="hud-panel hud-cut-sm p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-sm font-bold text-white">急停刹车手感 &amp; 拉枪顺滑度（到底偏滑冲过头，还是发沉发粘？）</h3>
              <p className="text-[11px] text-zinc-400 mt-0.5">
                说人话版：把你的每一次拉枪速度拆开，看你是“像穿冰鞋刹不住”、“指哪停哪刚好”还是“像在泥里推鼠发粘”
              </p>
            </div>
            <span
              className={`text-xs font-mono-num px-2.5 py-1 font-bold border ${
                metrics.damping.dampingState === 'critically_damped'
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : metrics.damping.dampingState === 'underdamped'
                  ? 'bg-[#FF2A4B]/15 border-[#FF2A4B]/40 text-[#FF2A4B]'
                  : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
              }`}
            >
              {metrics.damping.dampingLabel}（参考值 ζ={metrics.damping.dampingRatio}）
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-center">
            {/* Plain-Language Braking Feel Spectrum Gauge */}
            <div className="space-y-3">
              <div className="bg-black/45 border border-white/10 p-3.5">
                <div className="flex justify-between text-[10px] mb-1.5">
                  <span className="text-[#FF2A4B]">偏滑刹不住（冲过头回拉）</span>
                  <span className="text-emerald-400 font-bold">一刹即停（手感刚好）</span>
                  <span className="text-amber-300">起步发沉（发粘慢慢蹭）</span>
                </div>
                <div className="relative h-3 bg-gradient-to-r from-[#FF2A4B]/60 via-emerald-500/60 to-amber-500/60 border border-white/15">
                  <div
                    className="absolute top-1/2 -translate-y-1/2 w-3.5 h-5 bg-white border-2 border-black shadow"
                    style={{
                      left: `calc(${Math.min(96, Math.max(4, ((metrics.damping.dampingRatio - 0.35) / 1.5) * 100))}% - 7px)`,
                    }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono-num">
                <div className="p-2.5 bg-black/45 border border-white/10">
                  <div className="text-[10px] text-zinc-500">拉枪平滑度</div>
                  <div className="text-base font-black text-[#00F0FF]">{metrics.damping.flickSmoothness}</div>
                </div>
                <div className="p-2.5 bg-black/45 border border-white/10">
                  <div className="text-[10px] text-zinc-500">速度峰数 (理想≈1)</div>
                  <div className="text-base font-black text-white">{metrics.damping.subPeakCount}</div>
                </div>
                <div className="p-2.5 bg-black/45 border border-white/10">
                  <div className="text-[10px] text-zinc-500">末段平均折返</div>
                  <div className="text-base font-black text-[#FF2A4B]">{metrics.damping.avgReversals}次</div>
                </div>
                <div className="p-2.5 bg-black/45 border border-white/10">
                  <div className="text-[10px] text-zinc-500">低速拖尾耗时</div>
                  <div className="text-base font-black text-amber-300">{metrics.damping.tailDragMs}ms</div>
                </div>
              </div>

              <div className="p-3 bg-white/[0.03] border border-white/10 text-xs text-zinc-200 leading-relaxed">
                <strong className="text-[#00F0FF]">核心波形结论：</strong> {metrics.damping.summary}
              </div>
            </div>

            {/* Real Velocity-Time Curve v(t) SVG */}
            <div className="bg-black/50 border border-white/10 p-3.5">
              <div className="flex items-center justify-between text-[11px] mb-2">
                <span className="font-bold text-white">典型拉枪速度-时间曲线 v(t)（°/s）</span>
                <span className="text-zinc-500 font-mono-num">理想态 = 干净单峰钟形曲线</span>
              </div>
              <VelocityCurveSvg velocities={metrics.sampleReplay?.velocities || []} />
            </div>
          </div>

          {/* Clean button to open full 4-part actionable Damping & Flick Fix Guide Modal */}
          {metrics.damping.rootCauses && metrics.damping.rootCauses.length > 0 && (
            <div className="mt-4 pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-zinc-400">
                想知道为什么会「{metrics.damping.dampingLabel}」以及具体怎么 3 步改动作？
              </span>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setOpenDetail('damping')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#FF2A4B]/15 hover:bg-[#FF2A4B]/25 border border-[#FF2A4B]/45 text-[#FF2A4B] font-bold cursor-pointer"
                >
                  <Maximize2 className="w-3.5 h-3.5" /> 点开手把手 4 段式纠偏详情
                </button>
                <button
                  type="button"
                  onClick={() => setOpenDetail('standard')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 font-bold cursor-pointer"
                >
                  <Maximize2 className="w-3.5 h-3.5" /> 看好拉枪黄金标准波形对照
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Deep Biomechanical Asymmetry & Click-Timing Drift Panel (Clean Summary + Click Modal) */}
      {metrics.asymmetry && (
        <div className="hud-panel hud-cut-sm p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h3 className="text-sm font-bold text-white">深度方向不对称 & 点击带偏剖析（左右腕外旋 / 上下纵移 / 开枪瞬间偏移）</h3>
            <span className="text-[11px] font-mono-num text-[#00F0FF]">
              首枪直出命中率：{metrics.asymmetry.firstShotHitRate}% · 样本置信度：{metrics.confidence === 'high' ? '高 (≥24次)' : '中 (建议90秒深度模式)'}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs font-mono-num">
            <div className="p-3 bg-black/45 border border-white/10">
              <div className="text-zinc-500 text-[10px] mb-1">向左拉（腕内收）vs 向右拉（腕外旋）耗时</div>
              <div className="flex items-baseline justify-between">
                <span className="text-white font-bold">左 {metrics.asymmetry.leftAvgMs || '--'}ms</span>
                <span className="text-zinc-600">/</span>
                <span className="text-[#00F0FF] font-bold">右 {metrics.asymmetry.rightAvgMs || '--'}ms</span>
              </div>
              <div className="text-[10px] text-zinc-500 mt-1">样本：左 {metrics.asymmetry.leftCount} 次 · 右 {metrics.asymmetry.rightCount} 次</div>
            </div>

            <div className="p-3 bg-black/45 border border-white/10">
              <div className="text-zinc-500 text-[10px] mb-1">左拉过冲率 vs 右拉过冲率</div>
              <div className="flex items-baseline justify-between">
                <span className={metrics.asymmetry.leftOvershootRate >= 30 ? 'text-[#FF2A4B] font-bold' : 'text-white font-bold'}>
                  左 {metrics.asymmetry.leftOvershootRate}%
                </span>
                <span className="text-zinc-600">/</span>
                <span className={metrics.asymmetry.rightOvershootRate >= 30 ? 'text-[#FF2A4B] font-bold' : 'text-[#00F0FF] font-bold'}>
                  右 {metrics.asymmetry.rightOvershootRate}%
                </span>
              </div>
              <div className="text-[10px] text-zinc-500 mt-1">差值 ≥ 20% 提示单侧腕部触边或尺偏</div>
            </div>

            <div className="p-3 bg-black/45 border border-white/10">
              <div className="text-zinc-500 text-[10px] mb-1">向上推 vs 向下拉 首落点纵移误差</div>
              <div className="flex items-baseline justify-between">
                <span className="text-white font-bold">上 {metrics.asymmetry.upErrDeg}°</span>
                <span className="text-zinc-600">/</span>
                <span className={metrics.asymmetry.downErrDeg > metrics.asymmetry.upErrDeg * 1.3 ? 'text-amber-300 font-bold' : 'text-[#00F0FF] font-bold'}>
                  下 {metrics.asymmetry.downErrDeg}°
                </span>
              </div>
              <div className="text-[10px] text-zinc-500 mt-1">向下明显偏大常见于掌根顶死鼠尾</div>
            </div>

            <div className={`p-3 border ${metrics.asymmetry.clickDriftDeg >= 0.75 ? 'border-[#FF2A4B]/50 bg-[#FF2A4B]/10' : 'border-white/10 bg-black/45'}`}>
              <div className="text-zinc-400 text-[10px] mb-1">开枪前 50ms 点击带偏 (Click Drift)</div>
              <div className={`text-lg font-black ${metrics.asymmetry.clickDriftDeg >= 0.75 ? 'text-[#FF2A4B]' : 'text-emerald-400'}`}>
                {metrics.asymmetry.clickDriftDeg}°
              </div>
              <div className="text-[10px] text-zinc-400 mt-0.5">
                {metrics.asymmetry.clickDriftDeg >= 0.75 ? '按下左键瞬间有明显牵动！' : '触发瞬间鼠头较稳'}
              </div>
            </div>
          </div>

          <div className="mt-3 p-2.5 bg-white/[0.03] border border-white/10 text-xs text-zinc-200">
            <strong className="text-[#00F0FF]">方向剖析结论：</strong> {metrics.asymmetry.dominantInsight}
          </div>
        </div>
      )}

      {/* DemonAim Three-Part Diagnosis & Single-Action Prescription */}
      <div className="hud-panel hud-cut-sm p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-base font-bold text-white">
            <Sparkles className="w-5 h-5 text-[#FF2A4B]" />
            恶魔教练三段诊断：{primaryRule.demonTitle}
          </div>
          <span className="text-xs font-mono-num px-2.5 py-1 bg-[#00F0FF]/15 text-[#00F0FF] border border-[#00F0FF]/35">
            建议对照区间：{recommendedCmRange[0]} ~ {recommendedCmRange[1]} cm/360°
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs leading-relaxed">
          <div className="p-4 bg-[#FF2A4B]/10 border border-[#FF2A4B]/35">
            <div className="font-bold text-[#FF2A4B] mb-1.5">01 · 核心诊断（对数据不对人）</div>
            <p className="text-zinc-200">{report.demonThreePart.diagnosis}</p>
            <p className="text-zinc-400 mt-2">{primaryRule.biomechanicalCause}</p>
          </div>
          <div className="p-4 bg-emerald-950/20 border border-emerald-500/35">
            <div className="font-bold text-emerald-400 mb-1.5">02 · 本周只改一项处方</div>
            <p className="text-zinc-100 font-medium">{report.demonThreePart.prescription}</p>
            <p className="text-zinc-400 mt-2">推荐通用练枪方向：{primaryRule.trainingFocus}</p>
          </div>
          <div className="p-4 bg-black/50 border border-white/15">
            <div className="font-bold text-amber-300 mb-1.5 flex items-center gap-1">
              <Shield className="w-3.5 h-3.5" /> 03 · 科学防打假边界
            </div>
            <p className="text-zinc-300">{report.demonThreePart.boundary}</p>
            <p className="text-zinc-500 mt-2">若手腕或肩颈持续疼痛、麻木，请先停训并咨询专业医生。</p>
          </div>
        </div>

        {secondaryTips.length > 0 && (
          <div className="pt-3 border-t border-white/10">
            <div className="text-xs font-semibold text-zinc-400 mb-2">辅助排查线索（先搞定上面主处方，再逐项复查）：</div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              {secondaryTips.map((tip) => (
                <div key={tip.id} className="p-3 bg-black/40 border border-white/10">
                  <div className="font-bold text-zinc-200">{tip.demonTitle}</div>
                  <div className="text-zinc-400 mt-1">{tip.singleAction}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Similar Pros + BYOK AI Coach Section */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="hud-panel hud-cut-sm p-5">
          <h3 className="text-sm font-bold text-white mb-3">
            风格参考最接近的 3 位职业样本（切勿盲抄，仅作区间锚点）
          </h3>
          <div className="space-y-2.5">
            {similarPros.map(({ pro, similarity, reason }) => (
              <div key={pro.id} className="p-3 bg-black/45 border border-white/10 flex items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-bold text-white">
                    {pro.name} {pro.cnName && <span className="text-zinc-400 font-normal">({pro.cnName})</span>}
                    <span className="ml-2 text-[10px] px-1.5 py-0.5 bg-white/10 text-zinc-300">{pro.roleLabel}</span>
                  </div>
                  <div className="text-zinc-400 text-[11px] mt-0.5">{reason} · 快照 {pro.snapshotDate}</div>
                </div>
                <div className="text-right font-mono-num shrink-0">
                  <div className="text-base font-black text-[#00F0FF]">{similarity}%</div>
                  <div className="text-[10px] text-zinc-500">{pro.cm360} cm/360°</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Zero-Cost Prompt Copy + Optional BYOK Direct AI Coach */}
        <div className="hud-panel hud-cut-sm p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
                <Bot className="w-4 h-4 text-[#00F0FF]" />
                免费追问 AI 教练（0 站长费用 · BYOK 自备 Key / 一键复制）
              </h3>
              <button
                onClick={onOpenByokModal}
                className="text-[11px] text-[#00F0FF] hover:underline cursor-pointer"
              >
                配置我的 API Key
              </button>
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed mb-3">
              不想填 Key？点左侧按钮一键复制包含全部轨迹指标的完整提示词，粘贴到你的 DeepSeek / 豆包 / ChatGPT 免费深聊；若已配置自己的官方 API Key 或本地 Ollama，可直接在本页直连解读。
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={handleCopyPrompt}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white/10 hover:bg-white/15 text-white text-xs font-bold cursor-pointer"
              >
                {copiedPrompt ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedPrompt ? '已复制完整诊断 Prompt！' : '一键复制诊断数据 Prompt'}
              </button>
              <button
                onClick={handleRunByok}
                disabled={aiLoading}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#00F0FF]/15 hover:bg-[#00F0FF]/25 border border-[#00F0FF]/40 text-[#00F0FF] text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                <Bot className="w-3.5 h-3.5" />
                {aiLoading ? '直连 AI 教练分析中...' : `用我的 ${byokConfig.providerLabel} 解读`}
              </button>
            </div>
          </div>

          {aiError && (
            <div className="mt-3 p-2.5 bg-amber-950/30 border border-amber-500/40 text-xs text-amber-200 flex items-start gap-1.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{aiError}</span>
            </div>
          )}

          {aiReply && (
            <div className="mt-3 p-3.5 bg-black/60 border border-[#00F0FF]/30 text-xs text-zinc-200 whitespace-pre-wrap max-h-60 overflow-y-auto leading-relaxed">
              {aiReply}
            </div>
          )}
        </div>
      </div>

      {/* Clear Next-Step Action Bar ("看完报告下一步该干嘛？") */}
      <div className="hud-panel-red hud-cut-sm p-5">
        <div className="text-xs font-mono-num text-[#FF2A4B] font-bold mb-1">NEXT STEP · 看完报告下一步干什么？</div>
        <div className="text-sm font-bold text-white mb-4">
          别看完就关掉！选下面 1 步立刻把本次诊断变成真实枪法提升：
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <button
            onClick={() => onApplySuggestedCm(Math.round(((recommendedCmRange[0] + recommendedCmRange[1]) / 2) * 10) / 10)}
            className="p-3.5 bg-[#FF2A4B] hover:bg-[#ff3d5c] text-white text-left cursor-pointer transition-colors"
          >
            <div className="font-black text-sm">1. 一键试调灵敏度做 A/B 复测 →</div>
            <div className="text-white/85 mt-1">
              自动切到建议区间中值 {Math.round(((recommendedCmRange[0] + recommendedCmRange[1]) / 2) * 10) / 10} cm/360°，回靶场重测看前后对比曲线
            </div>
          </button>

          <button
            onClick={onGoRoadmap}
            className="p-3.5 bg-black/60 hover:bg-black/80 border border-[#00F0FF]/45 text-left cursor-pointer transition-colors"
          >
            <div className="font-black text-sm text-[#00F0FF]">2. 查看我的 04 机械成长路线 →</div>
            <div className="text-zinc-300 mt-1">
              当前已解锁 LV.{report.unlockedTier}，查看离下一阶还差哪项硬指标与流派技能树
            </div>
          </button>

          <button
            onClick={handleCopyPkLink}
            className="p-3.5 bg-black/60 hover:bg-black/80 border border-white/20 text-left cursor-pointer transition-colors"
          >
            <div className="font-black text-sm text-white">
              {copiedPk ? '✅ 已复制！快发去开黑群' : '3. 拉开黑基友叠图 PK →'}
            </div>
            <div className="text-zinc-400 mt-1">
              复制专属加密战绩链接，基友点开就能把俩人的评分、MBTI 和雷达叠在一起比
            </div>
          </button>
        </div>
      </div>
      {/* Detail Modals for Deep Damping Fix Guide & Gold Flick Standard */}
      {openDetail === 'damping' && metrics.damping && (
        <DetailModal
          title={`物理阻尼与拉枪纠偏指南：${metrics.damping.dampingLabel}`}
          subtitle={`实测阻尼系数 ζ=${metrics.damping.dampingRatio} · 拉枪平滑度 ${metrics.damping.flickSmoothness}/100 · 速度峰数 ${metrics.damping.subPeakCount} · 折返 ${metrics.damping.avgReversals}次 · 拖尾 ${metrics.damping.tailDragMs}ms`}
          badge="手把手 4 段式运动学拆解"
          onClose={() => setOpenDetail(null)}
        >
          <div className="p-3.5 bg-[#FF2A4B]/10 border border-[#FF2A4B]/35 space-y-1.5">
            <div className="font-bold text-[#FF2A4B]">① 为什么会出现这种阻尼与波形？（按优先级排序）</div>
            {metrics.damping.rootCauses.map((rc, i) => (
              <p key={i} className="text-zinc-200">• {rc}</p>
            ))}
          </div>
          <div className="p-3.5 bg-amber-950/25 border border-amber-500/35">
            <div className="font-bold text-amber-300 mb-1">② 30 秒排除自查（分辨手的问题 vs 灵敏度/桌面问题）</div>
            <p className="text-zinc-200">{metrics.damping.selfCheck30s}</p>
          </div>
          <div className="p-3.5 bg-emerald-950/20 border border-emerald-500/35 space-y-1.5">
            <div className="font-bold text-emerald-400">③ 手把手 3 步具体怎么改动作</div>
            {metrics.damping.fixSteps.map((step, i) => (
              <p key={i} className="text-zinc-100">{step}</p>
            ))}
          </div>
          <div className="p-3.5 bg-[#00F0FF]/10 border border-[#00F0FF]/35">
            <div className="font-bold text-[#00F0FF] mb-1">④ 改对后的真实手感 & A/B 复测验收标准</div>
            <p className="text-zinc-200">{metrics.damping.targetFeel}</p>
          </div>
        </DetailModal>
      )}

      {openDetail === 'standard' && (
        <DetailModal
          title="怎样拉枪才算好？黄金标准波形对照图鉴"
          subtitle="对照你的轨迹回放与 v(t) 曲线，一眼定位离理想临界阻尼差在哪"
          badge="拉枪运动学黄金基准"
          onClose={() => setOpenDetail(null)}
        >
          <FlickStandardGuide />
        </DetailModal>
      )}
    </div>
  );
};

const VelocityCurveSvg: React.FC<{ velocities: { t: number; v: number }[] }> = ({ velocities }) => {
  if (velocities.length < 2) {
    return <div className="h-32 flex items-center justify-center text-xs text-zinc-500">暂无足够速度采样点</div>;
  }
  const w = 440;
  const h = 140;
  const pad = 20;
  const maxT = Math.max(...velocities.map((p) => p.t), 1);
  const minT = Math.min(...velocities.map((p) => p.t), 0);
  const spanT = Math.max(1, maxT - minT);
  const maxV = Math.max(...velocities.map((p) => p.v), 10);

  const pts = velocities
    .map((p) => {
      const x = pad + ((p.t - minT) / spanT) * (w - pad * 2);
      const y = h - pad - (p.v / maxV) * (h - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const areaPts = `${pad},${h - pad} ${pts} ${w - pad},${h - pad}`;

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-36">
      <defs>
        <linearGradient id="velGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#00F0FF" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#00F0FF" stopOpacity="0.02" />
        </linearGradient>
      </defs>
      <line x1={pad} y1={h - pad} x2={w - pad} y2={h - pad} stroke="rgba(255,255,255,0.16)" />
      <line x1={pad} y1={pad} x2={pad} y2={h - pad} stroke="rgba(255,255,255,0.12)" />
      <polygon points={areaPts} fill="url(#velGrad)" />
      <polyline points={pts} fill="none" stroke="#00F0FF" strokeWidth="2.4" strokeLinejoin="round" />
      <text x={pad + 4} y={pad + 8} fill="#71717A" fontSize="9.5" fontFamily="monospace">
        峰值 {Math.round(maxV)} °/s
      </text>
      <text x={w - pad - 48} y={h - 5} fill="#71717A" fontSize="9.5" fontFamily="monospace">
        {Math.round(spanT)} ms
      </text>
    </svg>
  );
};

const SubScoreCard: React.FC<{ label: string; score: number; accent: 'red' | 'cyan' | 'amber' }> = ({
  label,
  score,
  accent,
}) => {
  const barColor = accent === 'red' ? 'bg-[#FF2A4B]' : accent === 'cyan' ? 'bg-[#00F0FF]' : 'bg-amber-400';
  const txtColor = accent === 'red' ? 'text-[#FF2A4B]' : accent === 'cyan' ? 'text-[#00F0FF]' : 'text-amber-300';
  return (
    <div className="bg-black/45 border border-white/10 p-3.5 flex flex-col justify-between">
      <div className="text-[11px] text-zinc-400">{label}</div>
      <div className="flex items-baseline justify-between mt-1">
        <span className={`text-2xl font-black font-mono-num ${txtColor}`}>{score}</span>
        <span className="text-[10px] font-mono-num text-zinc-500">/ 100</span>
      </div>
      <div className="h-1.5 bg-zinc-900 mt-2 overflow-hidden">
        <div className={`h-full ${barColor}`} style={{ width: `${Math.min(100, Math.max(0, score))}%` }} />
      </div>
    </div>
  );
};

const MetricPill: React.FC<{ label: string; val: string; bad?: boolean }> = ({ label, val, bad }) => (
  <div className={`p-2 border ${bad ? 'border-[#FF2A4B]/45 bg-[#FF2A4B]/10' : 'border-white/10 bg-black/45'}`}>
    <div className="text-[10px] text-zinc-500">{label}</div>
    <div className={`text-xs font-bold mt-0.5 ${bad ? 'text-[#FF2A4B]' : 'text-white'}`}>{val}</div>
  </div>
);

const PkStat: React.FC<{
  label: string;
  me: string;
  opp: string;
  lowerBetter?: boolean;
  meNum?: number;
  oppNum?: number;
}> = ({ label, me, opp, lowerBetter, meNum, oppNum }) => {
  const meWin = lowerBetter && meNum !== undefined && oppNum !== undefined && meNum < oppNum;
  const oppWin = lowerBetter && meNum !== undefined && oppNum !== undefined && oppNum < meNum;
  return (
    <div className="p-2.5 bg-black/45 border border-white/10">
      <div className="text-[10px] text-zinc-500 mb-1">{label}</div>
      <div className="flex items-center justify-between text-xs">
        <span className={meWin ? 'text-emerald-400 font-bold' : 'text-white'}>{me}</span>
        <span className="text-zinc-600">vs</span>
        <span className={oppWin ? 'text-[#00F0FF] font-bold' : 'text-zinc-300'}>{opp}</span>
      </div>
    </div>
  );
};

const RadarSvg: React.FC<{
  scores: [number, number, number, number, number, number];
  opponentScores?: [number, number, number, number, number, number];
}> = ({ scores, opponentScores }) => {
  const cx = 160;
  const cy = 125;
  const r = 86;

  const poly = (vals: number[]) =>
    vals
      .map((v, i) => {
        const a = (Math.PI * 2 * i) / 6 - Math.PI / 2;
        return `${cx + Math.cos(a) * ((r * v) / 100)},${cy + Math.sin(a) * ((r * v) / 100)}`;
      })
      .join(' ');

  return (
    <svg viewBox="0 0 320 250" className="w-full max-h-60 mx-auto">
      {[0.33, 0.66, 1].map((lvl) => (
        <polygon
          key={lvl}
          points={poly([lvl * 100, lvl * 100, lvl * 100, lvl * 100, lvl * 100, lvl * 100])}
          fill="none"
          stroke="rgba(255,255,255,0.12)"
          strokeWidth="1"
        />
      ))}
      {RADAR_LABELS.map((lb, i) => {
        const a = (Math.PI * 2 * i) / 6 - Math.PI / 2;
        const x2 = cx + Math.cos(a) * r;
        const y2 = cy + Math.sin(a) * r;
        const lx = cx + Math.cos(a) * (r + 22);
        const ly = cy + Math.sin(a) * (r + 16);
        return (
          <g key={lb}>
            <line x1={cx} y1={cy} x2={x2} y2={y2} stroke="rgba(255,255,255,0.1)" />
            <text
              x={lx}
              y={ly + 3}
              textAnchor="middle"
              fill="#D4D4D8"
              fontSize="10.5"
              fontFamily="sans-serif"
            >
              {lb}
            </text>
          </g>
        );
      })}
      {opponentScores && (
        <polygon
          points={poly(opponentScores)}
          fill="rgba(0, 240, 255, 0.16)"
          stroke="#00F0FF"
          strokeWidth="2"
        />
      )}
      <polygon
        points={poly(scores)}
        fill="rgba(255, 42, 75, 0.28)"
        stroke="#FF2A4B"
        strokeWidth="2.4"
      />
    </svg>
  );
};

const SensitivityRecommendationCard: React.FC<{
  report: DiagnosisReport;
  onApplySuggestedCm: (targetCm: number) => void;
}> = ({ report, onApplySuggestedCm }) => {
  const { profile, metrics, recommendedCmRange } = report;
  const curCm = profile.cm360;
  const dpi = Math.max(100, profile.dpi || 800);
  const yaw = profile.game === 'cs2' ? 0.022 : 0.07;
  const otherYaw = profile.game === 'cs2' ? 0.07 : 0.022;
  const otherGameLabel = profile.game === 'cs2' ? '无畏契约等效' : 'CS2 等效';
  const gameLabel = profile.game === 'cs2' ? 'CS2' : '无畏契约';

  const cmToSens = (cm: number, useDpi: number, useYaw: number) =>
    Math.round(((360 * 2.54) / (useDpi * cm * useYaw)) * 1000) / 1000;

  const dampState = metrics.damping?.dampingState || 'critically_damped';
  const needLower =
    (metrics.overshootRate >= 28 || dampState === 'underdamped' || metrics.jitterIndex >= 38) && curCm < 58;
  const needRaise =
    !needLower &&
    (metrics.undershootRate >= 28 || dampState === 'overdamped' || (curCm > 62 && metrics.overshootRate < 18));

  const direction: 'lower' | 'raise' | 'keep' = needLower ? 'lower' : needRaise ? 'raise' : 'keep';
  const clampCm = (v: number) => Math.round(Math.max(24, Math.min(78, v)) * 10) / 10;

  const presets =
    direction === 'lower'
      ? [
          {
            badge: '保守微降 · 最易适应',
            title: '降敏 8%（轻度稳枪）',
            cm: clampCm(curCm * 1.08),
            recommended: false,
            why: '几乎不破坏现有肌肉记忆，先把末段轻微冲过头收回来。',
          },
          {
            badge: '⭐ 恶魔首选推荐',
            title: '降敏 13%（主力稳态）',
            cm: clampCm(Math.max(curCm * 1.13, recommendedCmRange[0])),
            recommended: true,
            why: `最契合你当前过冲 ${metrics.overshootRate}% / 抖动 ${metrics.jitterIndex} 的阻尼矫正步长。`,
          },
          {
            badge: '大垫控枪 · 极致稳定',
            title: '降敏 20%（架点定海神针）',
            cm: clampCm(Math.min(Math.max(curCm * 1.2, recommendedCmRange[0] + 4), recommendedCmRange[1])),
            recommended: false,
            why: '适合 45cm+ 大鼠标垫与半前臂上桌玩家，换取极低手抖与稳健爆头线。',
          },
        ]
      : direction === 'raise'
      ? [
          {
            badge: '保守微升 · 顺滑提速',
            title: '升敏 8%（轻度提速）',
            cm: clampCm(curCm * 0.92),
            recommended: false,
            why: '温和缩短拉枪行程，减少大角度定位的「拉不到位/二次补拉」。',
          },
          {
            badge: '⭐ 恶魔首选推荐',
            title: '升敏 13%（主力灵活）',
            cm: clampCm(Math.min(curCm * 0.87, recommendedCmRange[1])),
            recommended: true,
            why: `打破当前欠冲 ${metrics.undershootRate}% 或起步发粘感，让首段大拉干脆到位。`,
          },
          {
            badge: '突破提速 · 贴脸爆发',
            title: '升敏 20%（高机动拉枪）',
            cm: clampCm(Math.max(Math.min(curCm * 0.8, recommendedCmRange[1] - 4), recommendedCmRange[0])),
            recommended: false,
            why: '适合小桌面或突破手近点清角、快速转火（需配合放松握力防过冲）。',
          },
        ]
      : [
          {
            badge: '偏稳对照 (-8%)',
            title: '降敏 8%（架点对照）',
            cm: clampCm(curCm * 1.08),
            recommended: false,
            why: '想把远距离头位锁得更死时，可拿这个值做 60 秒 A/B 对比。',
          },
          {
            badge: '⭐ 保持当前黄金甜区',
            title: '维持当前主力灵敏度',
            cm: curCm,
            recommended: true,
            why: `你的 ${curCm} cm/360° 兼顾了刹车与微调且落在同位置合理带内，别轻易乱换灵敏度！`,
          },
          {
            badge: '偏快对照 (+8%)',
            title: '升敏 8%（提速对照）',
            cm: clampCm(curCm * 0.92),
            recommended: false,
            why: '觉得转身稍累或打小范围突破时，可用这档做 60 秒 A/B 对比。',
          },
        ];

  const primaryPreset = presets[1];
  const recBandLow = clampCm(Math.min(presets[0].cm, presets[2].cm));
  const recBandHigh = clampCm(Math.max(presets[0].cm, presets[2].cm));
  const bandSensFast = cmToSens(recBandLow, dpi, yaw);
  const bandSensSlow = cmToSens(recBandHigh, dpi, yaw);

  const headline =
    direction === 'lower'
      ? `建议适度降敏：把 ${curCm} cm 拉长到 ${recBandLow}~${recBandHigh} cm/360°（你当前 ${dpi} DPI 下约 ${bandSensSlow} ~ ${bandSensFast}）`
      : direction === 'raise'
      ? `建议适度升敏：把 ${curCm} cm 缩短到 ${recBandLow}~${recBandHigh} cm/360°（你当前 ${dpi} DPI 下约 ${bandSensSlow} ~ ${bandSensFast}）`
      : `当前灵敏度已落在黄金甜区：建议守住 ${curCm} cm/360°（${dpi} DPI × ${profile.sens}），别乱改数字！`;

  const companionTips =
    profile.game === 'cs2'
      ? [
          `DPI 推荐：800 或 1600 DPI（主力 ${primaryPreset.cm}cm 等效于 800×${cmToSens(primaryPreset.cm, 800, yaw)} 或 1600×${cmToSens(primaryPreset.cm, 1600, yaw)}）`,
          `CS2 配套设置：开启原始输入，${profile.cs2Stretched ? '当前为 4:3 拉伸（水平体感更快，优先参考稳态偏低敏）' : '当前为 16:9 原生（横纵体感一致）'}，开镜倍率建议 0.82 ~ 1.0`,
          '回报率与桌面：鼠标回报率 ≥ 1000Hz，关闭 Windows「提高指针精确度」，确保垫子横宽够一次顺畅 180° 转身',
        ]
      : [
          `DPI 推荐：800 或 1600 DPI（主力 ${primaryPreset.cm}cm 等效于 800×${cmToSens(primaryPreset.cm, 800, yaw)} 或 1600×${cmToSens(primaryPreset.cm, 1600, yaw)}）`,
          '无畏契约配套设置：设置 → 常规开启「原始输入缓冲」，开镜倍率建议 0.85 ~ 1.0，开启 NVIDIA Reflex 增强',
          '回报率与桌面：鼠标回报率 ≥ 1000Hz，关闭 Windows「提高指针精确度」，优先稳定头线高度而非频繁换敏',
        ];

  return (
    <div className="hud-panel p-5 border-[#00F0FF]/35 bg-gradient-to-br from-[#00F0FF]/[0.06] via-transparent to-[#FF2A4B]/[0.05] space-y-4">
      <div>
        <div className="text-[11px] font-mono-num text-[#00F0FF] tracking-wider uppercase mb-1">
          PERSONALIZED SENSITIVITY &amp; SETUP PRESCRIPTION · 专属灵敏度与配套设置推荐
        </div>
        <h3 className="text-base font-extrabold text-white">{headline}</h3>
        <p className="text-xs text-zinc-400 mt-1">
          同位置职业 P25~P75 参考带：<span className="font-mono-num text-zinc-200">{recommendedCmRange[0]}~{recommendedCmRange[1]} cm/360°</span>
          {' · '}你的当前实测：<span className="font-mono-num text-white">{dpi} × {profile.sens} = {curCm} cm</span>
          {' · '}切忌一步大跨度乱抄，点下方任意档位回靶场打 60 秒 A/B 复测看数据对比！
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
        {presets.map((p) => {
          const sensUser = cmToSens(p.cm, dpi, yaw);
          const sens800 = cmToSens(p.cm, 800, yaw);
          const sens1600 = cmToSens(p.cm, 1600, yaw);
          const sensOther = cmToSens(p.cm, dpi, otherYaw);
          return (
            <div
              key={p.title}
              className={`p-4 rounded-xl border flex flex-col justify-between gap-3 ${
                p.recommended
                  ? 'border-[#00F0FF]/70 bg-[#00F0FF]/10 shadow-lg shadow-[#00F0FF]/5'
                  : 'border-white/10 bg-black/45'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                      p.recommended ? 'bg-[#00F0FF] text-black' : 'bg-white/10 text-zinc-300'
                    }`}
                  >
                    {p.badge}
                  </span>
                  <span className="font-mono-num text-[11px] text-zinc-400">{p.cm} cm/360°</span>
                </div>
                <div className="font-bold text-white text-sm">{p.title}</div>
                <div className="mt-2 p-2.5 rounded-lg bg-black/60 border border-white/10 font-mono-num">
                  <div className="text-[10px] text-zinc-400">{gameLabel} 推荐直接填入（按你的 {dpi} DPI）</div>
                  <div className="text-xl font-black text-[#00F0FF] mt-0.5">
                    {dpi} × {sensUser}
                  </div>
                  <div className="text-[10px] text-zinc-400 mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
                    <span>800 DPI → {sens800}</span>
                    <span>1600 DPI → {sens1600}</span>
                    <span className="text-zinc-300">{otherGameLabel}: {sensOther}</span>
                  </div>
                </div>
                <p className="text-[11px] text-zinc-300 mt-2 leading-relaxed">{p.why}</p>
              </div>
              <button
                type="button"
                onClick={() => onApplySuggestedCm(p.cm)}
                className={`w-full py-2 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                  p.recommended
                    ? 'bg-[#FF2A4B] hover:bg-[#ff3d5c] text-white'
                    : 'bg-white/10 hover:bg-white/20 text-zinc-100'
                }`}
              >
                {p.cm === curCm ? '用当前参数回靶场复测 →' : `一键套用 ${sensUser} 回靶场 A/B 复测 →`}
              </button>
            </div>
          );
        })}
      </div>

      <div className="p-3.5 rounded-lg bg-black/45 border border-white/10 text-xs">
        <div className="font-bold text-zinc-200 mb-1.5">配套游戏 &amp; 外设基础设置参考（只排硬伤，不推销硬件）</div>
        <ul className="space-y-1 text-[11px] text-zinc-400 leading-relaxed">
          {companionTips.map((t, i) => (
            <li key={i}>• {t}</li>
          ))}
        </ul>
      </div>
    </div>
  );
};
