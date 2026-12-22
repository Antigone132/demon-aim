import React from 'react';
import { CheckCircle2, Info } from 'lucide-react';

export const FlickStandardGuide: React.FC = () => {
  return (
    <div className="hud-panel hud-cut-sm p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2 text-sm font-bold text-white">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          怎样拉枪才算好？「黄金标准波形 vs 3 种常见毛病」一眼对照
        </div>
        <span className="text-[11px] font-mono-num text-emerald-400">
          黄金参考线：过冲 &lt;18% · 阻尼 ζ≈0.85~1.18 · 峰数≈1 · 点击带偏 &lt;0.4°
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 text-xs">
        {/* 1. Gold Standard: Critically Damped Single Bell Curve */}
        <div className="p-3.5 bg-emerald-950/20 border border-emerald-500/45 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="font-bold text-emerald-400">✓ 黄金好拉枪（临界阻尼）</span>
              <span className="text-[10px] font-mono-num text-emerald-300">ζ ≈ 1.0</span>
            </div>
            <svg viewBox="0 0 220 96" className="w-full h-24 bg-[#07080B] border border-white/10 mb-2">
              {/* Top half: spatial path */}
              <circle cx="26" cy="24" r="3.5" fill="#A1A1AA" />
              <circle cx="186" cy="24" r="10" fill="rgba(16,185,129,0.2)" stroke="#10B981" strokeWidth="1.5" />
              <path d="M 26 24 Q 106 20 185 24" stroke="#00F0FF" strokeWidth="2.4" fill="none" />
              {/* Bottom half: clean single-peak bell curve */}
              <line x1="16" y1="84" x2="204" y2="84" stroke="rgba(255,255,255,0.15)" />
              <path d="M 20 84 C 65 84, 78 44, 108 44 C 138 44, 152 84, 198 84" stroke="#10B981" strokeWidth="2.4" fill="rgba(16,185,129,0.16)" />
              <text x="16" y="13" fill="#71717A" fontSize="8" fontFamily="monospace">空间轨迹：直且一次停稳</text>
              <text x="16" y="54" fill="#10B981" fontSize="8" fontFamily="monospace">v(t) 单峰钟形</text>
            </svg>
            <p className="text-[11px] text-zinc-300 leading-relaxed">
              <strong>加速干脆 → 提早减速 → 稳稳吸停进红圈</strong>。速度曲线呈干净单峰钟形，零折返、按左键瞬间不带偏。
            </p>
          </div>
        </div>

        {/* 2. Bad A: Underdamped Overshoot */}
        <div className="p-3.5 bg-black/45 border border-[#FF2A4B]/35 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="font-bold text-[#FF2A4B]">✕ 欠阻尼过冲（发滑刹晚）</span>
              <span className="text-[10px] font-mono-num text-[#FF2A4B]">ζ &lt; 0.82</span>
            </div>
            <svg viewBox="0 0 220 96" className="w-full h-24 bg-[#07080B] border border-white/10 mb-2">
              <circle cx="26" cy="24" r="3.5" fill="#A1A1AA" />
              <circle cx="164" cy="24" r="10" fill="rgba(255,42,75,0.15)" stroke="#FF2A4B" strokeWidth="1.5" />
              <path d="M 26 24 L 198 20" stroke="#00F0FF" strokeWidth="2" fill="none" />
              <path d="M 198 20 C 204 26, 184 31, 164 24" stroke="#FF2A4B" strokeWidth="2.5" fill="none" />
              <line x1="16" y1="84" x2="204" y2="84" stroke="rgba(255,255,255,0.15)" />
              <path d="M 20 84 C 65 84, 85 40, 114 40 C 134 40, 140 80, 152 82 C 165 62, 178 64, 198 84" stroke="#FF2A4B" strokeWidth="2.2" fill="rgba(255,42,75,0.14)" />
              <text x="16" y="13" fill="#71717A" fontSize="8" fontFamily="monospace">冲过头再画红线回拉</text>
              <text x="148" y="57" fill="#FF2A4B" fontSize="8" fontFamily="monospace">折返二峰</text>
            </svg>
            <p className="text-[11px] text-zinc-400 leading-relaxed">
              加速段太长、刹车太晚，冲出目标外再反向折返补拉；常见于灵敏度偏快、悬腕没控住刹车，或急停回弹。
            </p>
          </div>
        </div>

        {/* 3. Bad B: Overdamped Undershoot Tail Drag */}
        <div className="p-3.5 bg-black/45 border border-amber-500/35 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="font-bold text-amber-300">✕ 过阻尼拖尾（发粘蹭过去）</span>
              <span className="text-[10px] font-mono-num text-amber-300">ζ &gt; 1.22</span>
            </div>
            <svg viewBox="0 0 220 96" className="w-full h-24 bg-[#07080B] border border-white/10 mb-2">
              <circle cx="26" cy="24" r="3.5" fill="#A1A1AA" />
              <circle cx="186" cy="24" r="10" fill="rgba(245,158,11,0.15)" stroke="#F59E0B" strokeWidth="1.5" />
              <path d="M 26 24 L 136 25" stroke="#00F0FF" strokeWidth="2.2" fill="none" />
              <path d="M 136 25 L 185 24" stroke="#F59E0B" strokeWidth="2.2" strokeDasharray="3 3" fill="none" />
              <line x1="16" y1="84" x2="204" y2="84" stroke="rgba(255,255,255,0.15)" />
              <path d="M 20 84 C 48 84, 62 52, 86 52 C 110 52, 118 74, 148 75 C 175 76, 188 80, 202 84" stroke="#F59E0B" strokeWidth="2.2" fill="rgba(245,158,11,0.14)" />
              <text x="16" y="13" fill="#71717A" fontSize="8" fontFamily="monospace">半路泄速，末段慢吞吞蹭过去</text>
              <text x="130" y="68" fill="#F59E0B" fontSize="8" fontFamily="monospace">超长低速拖尾</text>
            </svg>
            <p className="text-[11px] text-zinc-400 leading-relaxed">
              提前在目标前停住，最后几度像在泥潭里一点点挪进去；常见于下压鼠标太重、垫面发涩，或超低敏大臂发力保守。
            </p>
          </div>
        </div>

        {/* 4. Bad C: High-Tension Jitter / Wrist Arc */}
        <div className="p-3.5 bg-black/45 border border-white/15 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="font-bold text-zinc-200">✕ 死捏锯齿 & 手腕画彩虹</span>
              <span className="text-[10px] font-mono-num text-zinc-400">多峰抖动</span>
            </div>
            <svg viewBox="0 0 220 96" className="w-full h-24 bg-[#07080B] border border-white/10 mb-2">
              <circle cx="26" cy="30" r="3.5" fill="#A1A1AA" />
              <circle cx="186" cy="30" r="10" fill="rgba(0,240,255,0.15)" stroke="#00F0FF" strokeWidth="1.5" />
              <path d="M 26 30 Q 106 4 186 30" stroke="#A78BFA" strokeWidth="2.2" fill="none" />
              <line x1="16" y1="84" x2="204" y2="84" stroke="rgba(255,255,255,0.15)" />
              <polyline points="20,84 48,54 68,70 96,46 122,68 148,56 174,74 198,84" stroke="#A78BFA" strokeWidth="2.2" fill="none" />
              <text x="16" y="13" fill="#71717A" fontSize="8" fontFamily="monospace">大弧线 + 速度曲线碎成多峰</text>
            </svg>
            <p className="text-[11px] text-zinc-400 leading-relaxed">
              只拿手腕作死支点甩出彩虹弧，或紧张死捏让速度曲线碎成心电图多峰；松握三成、让前臂跟着平拉立刻变直。
            </p>
          </div>
        </div>
      </div>

      <p className="text-[11px] text-zinc-400 mt-3 flex items-start gap-1.5">
        <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#00F0FF]" />
        <span>
          <strong>科学防教条提醒：</strong> 真正的好拉枪不要求像尺子画的绝对数学直线（轻微自然手腕弧度或小目标极微欠冲快速补点在职业赛场很常见）。记住 3 条黄金底线即可：<strong>① 一次到位极少折返、② 速度曲线平滑不发抖、③ 按左键瞬间鼠头不偏。</strong>
        </span>
      </p>
    </div>
  );
};
