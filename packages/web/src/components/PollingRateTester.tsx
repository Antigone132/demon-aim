import React, { useRef, useState } from 'react';
import { Activity, CheckSquare, Square, Gauge, AlertCircle } from 'lucide-react';
import type { UserProfile } from '@demon-aim/core';

interface Props {
  profile: UserProfile;
  onChange: (next: UserProfile) => void;
}

export const PollingRateTester: React.FC<Props> = ({ profile, onChange }) => {
  const [testing, setTesting] = useState(false);
  const [liveHz, setLiveHz] = useState<number>(profile.pollingRateHz || 0);
  const [peakHz, setPeakHz] = useState<number>(profile.pollingRateHz || 0);
  const timestampsRef = useRef<number[]>([]);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!testing) return;
    const coalesced = e.nativeEvent.getCoalescedEvents ? e.nativeEvent.getCoalescedEvents() : [e.nativeEvent];
    const now = performance.now();
    for (const ev of coalesced) {
      timestampsRef.current.push(ev.timeStamp || now);
    }
    const cutoff = now - 500;
    timestampsRef.current = timestampsRef.current.filter((t) => t >= cutoff);
    const hz = Math.round(timestampsRef.current.length * 2);
    setLiveHz(hz);
    setPeakHz((prev) => {
      const next = Math.max(prev, hz);
      return next;
    });
  };

  const toggleTest = () => {
    if (testing) {
      setTesting(false);
      if (peakHz >= 60) {
        onChange({ ...profile, pollingRateHz: peakHz });
      }
    } else {
      timestampsRef.current = [];
      setLiveHz(0);
      setPeakHz(0);
      setTesting(true);
    }
  };

  const checks = profile.pitfallChecks || {
    windowsAccelOff: true,
    rawInputOn: true,
    highRefreshRateOn: true,
  };

  const toggleCheck = (key: keyof typeof checks) => {
    onChange({
      ...profile,
      pitfallChecks: { ...checks, [key]: !checks[key] },
    });
  };

  const hzStatus =
    peakHz === 0
      ? '待测'
      : peakHz < 200
      ? '偏低（疑似 125Hz 办公模式，强烈建议在驱动调至 1000Hz+）'
      : peakHz < 600
      ? '中等（约 500Hz，满足常规游玩）'
      : '电竞级达标（≥ 1000Hz，高顺滑度）';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      {/* Real-time Mouse Polling Rate Detector */}
      <div className="hud-panel hud-cut-sm p-5">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <Gauge className="w-4 h-4 text-[#00F0FF]" />
            鼠标真实回报率（Hz）实时检测
          </div>
          <button
            onClick={toggleTest}
            className={`px-3 py-1.5 text-xs font-bold tracking-wide cursor-pointer transition-all ${
              testing
                ? 'bg-[#FF2A4B] text-white'
                : 'bg-[#00F0FF]/15 text-[#00F0FF] border border-[#00F0FF]/40 hover:bg-[#00F0FF]/25'
            }`}
          >
            {testing ? '停止并保存峰值' : '开始 5 秒画圈检测'}
          </button>
        </div>

        <div
          onPointerMove={handlePointerMove}
          className={`h-36 border border-dashed flex flex-col items-center justify-center select-none transition-colors ${
            testing
              ? 'border-[#00F0FF] bg-[#00F0FF]/5 cursor-crosshair'
              : 'border-white/15 bg-black/40'
          }`}
        >
          <div className="flex items-baseline gap-2">
            <span className="text-4xl font-black font-mono-num text-white">
              {testing ? liveHz : peakHz || '--'}
            </span>
            <span className="text-xs font-mono-num text-[#00F0FF]">Hz</span>
          </div>
          <p className="text-xs text-zinc-400 mt-2">
            {testing ? '请在此框内快速连续画大圈（自动合并高刷采样事件）' : '点击右上角按钮后在此区域快速画圈检测'}
          </p>
          {peakHz > 0 && (
            <p className="text-[11px] font-mono-num text-amber-300 mt-1">
              峰值记录：{peakHz} Hz · {hzStatus}
            </p>
          )}
        </div>
        <p className="text-[11px] text-zinc-500 mt-2">
          注：部分浏览器会对普通页面指针事件节流，若 4000Hz/8000Hz 鼠标测出 ~1000Hz 属浏览器保护机制，重点用于排查是否误开 125Hz 省电模式。
        </p>
      </div>

      {/* 10-Second Pre-Test Anti-Pitfall Checklist */}
      <div className="hud-panel hud-cut-sm p-5">
        <div className="flex items-center gap-2 text-sm font-bold text-white mb-3">
          <Activity className="w-4 h-4 text-[#FF2A4B]" />
          测前 10 秒防坑自检（排除非手部干扰）
        </div>
        <div className="space-y-2.5 text-xs">
          {[
            {
              key: 'windowsAccelOff' as const,
              title: 'Windows「提高指针精确度」已关闭',
              desc: '控制面板 → 鼠标 → 指针选项，取消勾选，否则移动快慢会导致灵敏度非线性飘移。',
            },
            {
              key: 'rawInputOn' as const,
              title: '游戏内「原始输入（Raw Input）」已开启',
              desc: 'CS2 默认启用原始输入；无畏契约在设置 → 常规 → 原始输入缓冲建议开启。',
            },
            {
              key: 'highRefreshRateOn' as const,
              title: '显示器高刷新率（144Hz/240Hz+）已真正生效',
              desc: 'Windows 显示设置 → 高级显示确认未锁在 60Hz，高刷极大影响跟枪视觉平滑度。',
            },
          ].map((item) => {
            const checked = checks[item.key];
            return (
              <button
                key={item.key}
                onClick={() => toggleCheck(item.key)}
                className={`w-full text-left p-2.5 border transition-colors flex items-start gap-2.5 cursor-pointer ${
                  checked
                    ? 'border-emerald-500/35 bg-emerald-950/15'
                    : 'border-amber-500/40 bg-amber-950/20'
                }`}
              >
                {checked ? (
                  <CheckSquare className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <Square className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                )}
                <div>
                  <div className="font-semibold text-zinc-100">{item.title}</div>
                  <div className="text-zinc-400 text-[11px] mt-0.5">{item.desc}</div>
                </div>
              </button>
            );
          })}
        </div>
        {(!checks.windowsAccelOff || !checks.rawInputOn || !checks.highRefreshRateOn) && (
          <div className="mt-3 p-2 bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-300 flex items-center gap-1.5">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            检测到未勾选的防坑项！建议先排除系统设置干扰，再解读轨迹诊断结果。
          </div>
        )}
      </div>
    </div>
  );
};
