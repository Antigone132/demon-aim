import React from 'react';
import {
  ArrowRight,
  Award,
  Crosshair,
  Database,
  FileBarChart2,
  Flame,
  Hand,
  ShieldCheck,
  Video,
} from 'lucide-react';

interface Props {
  hasReport: boolean;
  lastMbti?: string;
  lastScore?: number;
  proCount: number;
  onChooseGoal: (dest: 'wizard' | 'arena' | 'video' | 'pros' | 'report' | 'roadmap') => void;
  onOpenShield: () => void;
}

export const WelcomeGuide: React.FC<Props> = ({
  hasReport,
  lastMbti,
  lastScore,
  proCount,
  onChooseGoal,
  onOpenShield,
}) => {
  return (
    <div className="space-y-6">
      {/* Flagship Hero Card */}
      <section className="hud-panel-red p-7 sm:p-10 overflow-hidden">
        {/* Subtle decorative tactical glow orb */}
        <div className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full bg-[#FF2A4B]/15 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 w-72 h-72 rounded-full bg-[#00F0FF]/10 blur-3xl" />

        <div className="relative max-w-4xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.06] border border-white/10 text-[11px] font-mono-num text-zinc-200 mb-4">
            <span className="w-2 h-2 rounded-full bg-[#FF2A4B] animate-pulse" />
            DEMONAIM V1.0 · CS2 & 无畏契约 开源瞄准运动学实验室
          </div>

          <h2 className="text-3xl sm:text-4xl font-black text-white tracking-tight leading-[1.18]">
            别再盲抄职业哥参数
            <br />
            <span className="bg-gradient-to-r from-[#FF2A4B] via-[#ff6b81] to-[#00F0FF] bg-clip-text text-transparent">
              3 分钟定位你过冲、发粘与手抖的物理病根
            </span>
          </h2>

          <p className="text-sm sm:text-[15px] text-zinc-300/90 mt-4 max-w-2xl leading-relaxed">
            纯本地运行、零广告、不碰游戏进程。先选你今天来的目的，按清晰步骤拿到白话诊断与可复测验证的微调方案：
          </p>
        </div>

        {/* 4 Purpose-Driven Mission Cards */}
        <div className="relative grid grid-cols-1 md:grid-cols-2 gap-4 mt-7">
          <button
            type="button"
            onClick={() => onChooseGoal('wizard')}
            className="text-left p-5 rounded-xl bg-gradient-to-br from-[#FF2A4B]/20 via-[#FF2A4B]/8 to-black/50 hover:from-[#FF2A4B]/28 hover:to-black/60 border border-[#FF2A4B]/55 transition-all duration-200 cursor-pointer group hover:-translate-y-0.5"
          >
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-lg bg-[#FF2A4B]/25 border border-[#FF2A4B]/50 flex items-center justify-center text-[#FF2A4B]">
                  <Hand className="w-4 h-4" />
                </span>
                <span className="text-[11px] font-mono-num font-bold text-[#FF2A4B]">
                  最推荐 · 3 分钟完整诊断闭环
                </span>
              </div>
              <ArrowRight className="w-4 h-4 text-[#FF2A4B] group-hover:translate-x-1 transition-transform" />
            </div>
            <div className="text-base font-extrabold text-white">
              全面诊断我的灵敏度、握姿和发力毛病
            </div>
            <p className="text-xs text-zinc-300/90 mt-2 leading-relaxed">
              先花 30 秒建档（校准真实 cm/360° 与手腕悬空状态，防止系统误诊）→ 跑 3/6 球 3D 靶场 → 拿白话病症自查、阻尼波形与职业模板。
            </p>
          </button>

          <button
            type="button"
            onClick={() => onChooseGoal('video')}
            className="text-left p-5 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/10 hover:border-[#00F0FF]/50 transition-all duration-200 cursor-pointer group hover:-translate-y-0.5"
          >
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-lg bg-[#00F0FF]/15 border border-[#00F0FF]/35 flex items-center justify-center text-[#00F0FF]">
                  <Video className="w-4 h-4" />
                </span>
                <span className="text-[11px] font-mono-num font-bold text-[#00F0FF]">
                  本地视频追踪 · 0 上传隐私安全
                </span>
              </div>
              <ArrowRight className="w-4 h-4 text-[#00F0FF] group-hover:translate-x-1 transition-transform" />
            </div>
            <div className="text-base font-extrabold text-white">
              我已有 Aimlabs / KovaaK&apos;s 录屏，结合握姿分析
            </div>
            <p className="text-xs text-zinc-400 mt-2 leading-relaxed">
              先确认录屏时的握姿、手腕状态与灵敏度（防误诊），再导入白底黑球等练枪视频，由多球锁步反推准星走势出报告。
            </p>
          </button>

          <button
            type="button"
            onClick={() => onChooseGoal('arena')}
            className="text-left p-5 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/10 hover:border-amber-400/50 transition-all duration-200 cursor-pointer group hover:-translate-y-0.5"
          >
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-400/35 flex items-center justify-center text-amber-300">
                  <Flame className="w-4 h-4" />
                </span>
                <span className="text-[11px] font-mono-num font-bold text-amber-300">
                  免填表直达 · 日常排位热手
                </span>
              </div>
              <ArrowRight className="w-4 h-4 text-amber-300 group-hover:translate-x-1 transition-transform" />
            </div>
            <div className="text-base font-extrabold text-white">
              直接打一局 3D 靶场试水 / 开黑前 3 分钟热手
            </div>
            <p className="text-xs text-zinc-400 mt-2 leading-relaxed">
              靶场上方直接填灵敏度开打（3 球广域 + 6 球精密 + 清脆音效跟枪），测完立出机械评分、枪法 MBTI 与今日手感状态。
            </p>
          </button>

          <button
            type="button"
            onClick={() => onChooseGoal('pros')}
            className="text-left p-5 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/10 hover:border-white/30 transition-all duration-200 cursor-pointer group hover:-translate-y-0.5"
          >
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-lg bg-white/10 border border-white/20 flex items-center justify-center text-zinc-200">
                  <Database className="w-4 h-4" />
                </span>
                <span className="text-[11px] font-mono-num font-bold text-zinc-300">
                  {proCount} 位职业选手与大主播样本 · 精确 Yaw 换算
                </span>
              </div>
              <ArrowRight className="w-4 h-4 text-zinc-300 group-hover:translate-x-1 transition-transform" />
            </div>
            <div className="text-base font-extrabold text-white">
              查 {proCount} 位国内外职业哥与大主播参数 & CS2 ⇄ 瓦换算
            </div>
            <p className="text-xs text-zinc-400 mt-2 leading-relaxed">
              收录 donk、ZywOo、康康、florescent、茄子、QUQU、shroud、tarik 等 2026-Q4 核对快照、真实影像握姿与统计参考带。
            </p>
          </button>
        </div>

        {/* Return user quick resume strip */}
        {hasReport && (
          <div className="relative mt-6 pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="text-zinc-300 flex items-center gap-2">
              <Crosshair className="w-4 h-4 text-[#00F0FF]" />
              <span>
                你本地已有最近一次体检档案：
                <strong className="text-[#FF2A4B] font-mono-num ml-1">{lastMbti}</strong>
                {lastScore ? <span className="text-[#00F0FF] font-mono-num ml-2">机械评分 {lastScore}</span> : null}
              </span>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => onChooseGoal('report')}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-white/10 hover:bg-white/15 text-white font-bold cursor-pointer"
              >
                <FileBarChart2 className="w-3.5 h-3.5" /> 回看上次报告
              </button>
              <button
                type="button"
                onClick={() => onChooseGoal('roadmap')}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md border border-white/15 text-zinc-200 hover:text-white cursor-pointer"
              >
                <Award className="w-3.5 h-3.5" /> 看成长路线
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Sleek Telemetry Specs & Transparency Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="hud-panel p-4">
          <div className="text-[10px] font-mono-num text-zinc-500">01 · 物理真实投影</div>
          <div className="font-bold text-white mt-1">1:1 cm/360° 视角映射</div>
          <div className="text-[11px] text-zinc-400 mt-0.5">CS2 106.26°/4:3 · 瓦 103°</div>
        </div>
        <div className="hud-panel p-4">
          <div className="text-[10px] font-mono-num text-zinc-500">02 · 控制论动力学</div>
          <div className="font-bold text-white mt-1">阻尼 ζ & 速度曲线 v(t)</div>
          <div className="text-[11px] text-zinc-400 mt-0.5">过冲、欠冲、左右与点击带偏</div>
        </div>
        <div className="hud-panel p-4">
          <div className="text-[10px] font-mono-num text-zinc-500">03 · 零封号零上传</div>
          <div className="font-bold text-white mt-1">100% 浏览器本地运算</div>
          <div className="text-[11px] text-zinc-400 mt-0.5">绝不接触任何游戏进程</div>
        </div>
        <button
          type="button"
          onClick={onOpenShield}
          className="hud-panel p-4 text-left hover:border-[#00F0FF]/45 transition-colors cursor-pointer"
        >
          <div className="text-[10px] font-mono-num text-[#00F0FF] flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5" /> 04 · 能力边界透明墙
          </div>
          <div className="font-bold text-white mt-1">能做什么 / 做不到什么</div>
          <div className="text-[11px] text-[#00F0FF] mt-0.5">点此查看六层防打假声明 →</div>
        </button>
      </div>
    </div>
  );
};
