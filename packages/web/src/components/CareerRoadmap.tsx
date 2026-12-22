import React, { useState } from 'react';
import { Award, CheckCircle2, Lock, TrendingDown, Trash2, ShieldAlert, Settings2 } from 'lucide-react';
import type { DiagnosisReport, GameId } from '@demon-aim/core';
import roadmapData from '@data/theory/roadmap.json';

interface Props {
  game: GameId;
  history: DiagnosisReport[];
  unlockedTier: number;
  onSelectHistoryReport: (r: DiagnosisReport) => void;
  onClearHistory: () => void;
  onOpenRecordsManager: () => void;
}

export const CareerRoadmap: React.FC<Props> = ({
  game,
  history,
  unlockedTier,
  onSelectHistoryReport,
  onClearHistory,
  onOpenRecordsManager,
}) => {
  const [selectedTrackId, setSelectedTrackId] = useState<string>(
    game === 'cs2' ? 'cs2_precision_rifler' : 'val_agile_duelist'
  );
  const [confirmClear, setConfirmClear] = useState(false);

  const chrono = [...history].reverse();

  return (
    <div className="space-y-6">
      {/* Disclaimer Shield */}
      <div className="p-3.5 bg-amber-950/20 border border-amber-500/30 text-xs text-amber-200 flex items-start gap-2">
        <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        <span>{roadmapData.disclaimer}</span>
      </div>

      {/* 5-Tier Hard-Metric Mechanical Milestones */}
      <div className="hud-panel hud-cut-sm p-5">
        <div className="flex items-center justify-between flex-wrap gap-2 mb-4">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <Award className="w-4 h-4 text-[#FF2A4B]" />
            恶魔机械素养 · 五阶硬指标解锁路线（靠复测真实数据解锁）
          </div>
          <span className="text-xs font-mono-num text-[#00F0FF]">
            当前已解锁：LV.{unlockedTier} / 5 · 累计本地记录 {history.length} 次
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
          {roadmapData.milestones.map((m) => {
            const done = unlockedTier >= m.tier;
            return (
              <div
                key={m.tier}
                className={`p-3.5 border transition-colors ${
                  done
                    ? 'border-[#FF2A4B]/60 bg-[#FF2A4B]/10'
                    : 'border-white/10 bg-black/40 opacity-75'
                }`}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <span className={`text-xs font-black font-mono-num ${done ? 'text-[#FF2A4B]' : 'text-zinc-500'}`}>
                    {m.code}
                  </span>
                  {done ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <Lock className="w-3.5 h-3.5 text-zinc-600" />
                  )}
                </div>
                <div className="font-bold text-sm text-white">{m.title}</div>
                <div className="text-[11px] text-[#00F0FF] mt-0.5">{m.subtitle}</div>
                <p className="text-[11px] text-zinc-400 mt-2 leading-relaxed">{m.requirementText}</p>
              </div>
            );
          })}
        </div>
      </div>

      {/* 4 Playstyle Skill Trees (CS2 & Valorant differentiated) */}
      <div className="hud-panel hud-cut-sm p-5">
        <h3 className="text-sm font-bold text-white mb-3">按游戏与打法选择「流派进阶技能树」</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
          {roadmapData.tracks.map((t) => {
            const active = selectedTrackId === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setSelectedTrackId(t.id)}
                className={`text-left p-3.5 border cursor-pointer transition-colors ${
                  active
                    ? 'border-[#00F0FF] bg-[#00F0FF]/10'
                    : 'border-white/10 bg-black/40 hover:border-white/25'
                }`}
              >
                <div className="text-xs font-bold text-white">{t.name}</div>
                <div className="text-[11px] font-mono-num text-[#FF2A4B] mt-1">{t.refBand}</div>
                <p className="text-[11px] text-zinc-400 mt-1.5 leading-snug">{t.desc}</p>
              </button>
            );
          })}
        </div>

        {(() => {
          const track = roadmapData.tracks.find((t) => t.id === selectedTrackId) || roadmapData.tracks[0];
          return (
            <div className="p-4 bg-black/45 border border-white/10">
              <div className="text-xs font-bold text-[#00F0FF] mb-3">
                {track.name} — 推荐依次点满的核心节点：
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 text-xs">
                {track.focusNodes.map((node, i) => (
                  <div key={node} className="p-3 bg-white/[0.03] border border-white/10 flex items-center gap-2">
                    <span className="w-5 h-5 bg-[#FF2A4B]/20 text-[#FF2A4B] font-mono-num text-[11px] font-bold flex items-center justify-center shrink-0">
                      {i + 1}
                    </span>
                    <span className="text-zinc-200">{node}</span>
                  </div>
                ))}
              </div>
            </div>
          );
        })()}
      </div>

      {/* Local Progress Curve & History List */}
      <div className="hud-panel hud-cut-sm p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <TrendingDown className="w-4 h-4 text-[#00F0FF]" />
            本地复测进步曲线（免登录 · 仅存你的浏览器）
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenRecordsManager}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-white/15 bg-white/[0.04] hover:bg-white/[0.08] text-xs text-zinc-200 cursor-pointer"
            >
              <Settings2 className="w-3.5 h-3.5 text-[#00F0FF]" /> 导出 / 全部管理
            </button>
            {history.length > 0 &&
              (!confirmClear ? (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#FF2A4B]/35 text-xs text-[#FF2A4B] hover:bg-[#FF2A4B]/15 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" /> 一键清空记录
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    onClearHistory();
                    setConfirmClear(false);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#FF2A4B] text-white text-xs font-bold cursor-pointer animate-pulse"
                >
                  确认清空 {history.length} 条？
                </button>
              ))}
          </div>
        </div>

        {chrono.length < 2 ? (
          <div className="p-6 text-center text-xs text-zinc-400 border border-dashed border-white/10">
            完成至少 2 次有效测试后，这里会自动绘制你的「过冲率下降 & 抖动改善」进化折线图！
          </div>
        ) : (
          <div className="mb-4">
            <ProgressSvg reports={chrono} />
          </div>
        )}

        {history.length > 0 && (
          <div className="space-y-2 max-h-64 overflow-y-auto">
            {history.map((r) => (
              <button
                key={r.id}
                onClick={() => onSelectHistoryReport(r)}
                className="w-full text-left p-3 bg-black/45 hover:bg-black/70 border border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs cursor-pointer"
              >
                <div>
                  <span className="font-mono-num text-[#FF2A4B] font-bold mr-2">{r.mbti.code}</span>
                  <span className="text-white font-semibold">{r.twelveStyle.name}</span>
                  <span className="text-zinc-500 ml-2 font-mono-num">
                    {new Date(r.createdAt).toLocaleString('zh-CN')}
                  </span>
                </div>
                <div className="font-mono-num text-zinc-300">
                  {r.profile.game.toUpperCase()} {r.profile.cm360}cm · 过冲 {r.metrics.overshootRate}% · 抖动 {r.metrics.jitterIndex}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

const ProgressSvg: React.FC<{ reports: DiagnosisReport[] }> = ({ reports }) => {
  const w = 640;
  const h = 150;
  const pad = 28;
  const xStep = (w - pad * 2) / Math.max(1, reports.length - 1);
  const toPath = (fn: (r: DiagnosisReport) => number) =>
    reports
      .map((r, i) => {
        const x = pad + i * xStep;
        const y = h - pad - (Math.min(100, Math.max(0, fn(r))) / 100) * (h - pad * 2);
        return `${i === 0 ? 'M' : 'L'} ${x} ${y}`;
      })
      .join(' ');

  return (
    <div className="border border-white/10 bg-black/50 p-3">
      <div className="flex gap-4 text-[11px] mb-1">
        <span className="text-[#FF2A4B]">— 过冲率 (%)（越低越稳）</span>
        <span className="text-[#00F0FF]">— 跟枪抖动指数（越低越滑）</span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-36">
        <line x1={pad} y1={h - pad} x2={w - pad} y2={h - pad} stroke="rgba(255,255,255,0.15)" />
        <path d={toPath((r) => r.metrics.overshootRate)} fill="none" stroke="#FF2A4B" strokeWidth="2.5" />
        <path d={toPath((r) => r.metrics.jitterIndex)} fill="none" stroke="#00F0FF" strokeWidth="2.2" />
      </svg>
    </div>
  );
};
