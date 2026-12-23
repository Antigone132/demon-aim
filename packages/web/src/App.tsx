import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Database,
  History,
  Home,
  MessageSquareQuote,
  Settings,
  ShieldCheck,
  Video,
  AlertTriangle,
} from 'lucide-react';
import {
  decodePkPayload,
  evaluateUnlockedTier,
  generateDiagnosisReport,
  type DiagnosticRule,
  type DiagnosisReport,
  type FlickTrial,
  type GameId,
  type KinematicsMetrics,
  type MbtiConfig,
  type PkSharePayload,
  type ProPlayer,
  type TrackingSample,
  type TwelveStyle,
  type UserProfile,
} from '@demon-aim/core';

import prosJson from '@data/pros/pros.json';
import rulesJson from '@data/theory/rules.json';
import mbtiJson from '@data/theory/mbti.json';
import twelveStylesJson from '@data/theory/twelve_styles.json';
import memesJson from '@data/community/memes.json';

import {
  clearHistory,
  DEFAULT_PROFILE,
  DEFAULT_SETTINGS,
  deleteHistoryItem,
  loadByok,
  loadHistory,
  loadNick,
  loadProfile,
  loadSettings,
  resetAllLocalData,
  saveByok,
  saveNick,
  saveProfile,
  saveReportToHistory,
  saveSettings,
  type AppSettings,
  type ByokConfig,
} from './lib/storage';
import { setSoundVolume } from './lib/sound';

import { DemonLogo } from './components/DemonLogo';
import { WelcomeGuide } from './components/WelcomeGuide';
import { CapabilityShieldModal } from './components/CapabilityShield';
import { PollingRateTester } from './components/PollingRateTester';
import { ProHub } from './components/ProHub';
import { GripErgonomicsWizard } from './components/GripErgonomicsWizard';
import { AimArena3D } from './components/AimArena3D';
import { VideoAnalyzer } from './components/VideoAnalyzer';
import { DiagnosticReport } from './components/DiagnosticReport';
import { CareerRoadmap } from './components/CareerRoadmap';
import { SettingsModal, type SettingsTab } from './components/SettingsModal';

type TabKey = 'home' | 'wizard' | 'arena' | 'video' | 'report' | 'pros' | 'roadmap';

const pros = prosJson as unknown as ProPlayer[];
const rules = rulesJson as unknown as DiagnosticRule[];
const mbtiConfig = mbtiJson as unknown as MbtiConfig;
const twelveStyles = twelveStylesJson as unknown as TwelveStyle[];

export default function App() {
  const [tab, setTab] = useState<TabKey>('home');
  const [profile, setProfile] = useState<UserProfile>(() => loadProfile());
  const [profileConfirmed, setProfileConfirmed] = useState<boolean>(() => loadHistory().length > 0);
  const [wizardReturnTo, setWizardReturnTo] = useState<'arena' | 'video'>('arena');
  const [appSettings, setAppSettings] = useState<AppSettings>(() => {
    const loaded = loadSettings();
    setSoundVolume(loaded.soundVolume);
    return loaded;
  });
  const [showHzTools, setShowHzTools] = useState<boolean>(false);
  const [history, setHistory] = useState<DiagnosisReport[]>(() => loadHistory());
  const [activeReport, setActiveReport] = useState<DiagnosisReport | null>(() => loadHistory()[0] || null);
  const [rawSession, setRawSession] = useState<{ trials: FlickTrial[]; trackingSamples: TrackingSample[] } | null>(null);
  const [rejectAlert, setRejectAlert] = useState<string | null>(null);

  const [byok, setByok] = useState<ByokConfig>(() => loadByok());
  const [settingsTab, setSettingsTab] = useState<SettingsTab | null>(null);
  const [shieldOpen, setShieldOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [nick, setNick] = useState<string>(() => loadNick());
  const [pkOpponent, setPkOpponent] = useState<PkSharePayload | null>(null);
  const [tickerIdx, setTickerIdx] = useState<number>(() =>
    Math.floor(Math.random() * memesJson.tickerItems.length)
  );

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((cur) => (cur === msg ? null : cur));
    }, 2600);
  };

  const handleSettingsChange = (next: AppSettings) => {
    setAppSettings(next);
    saveSettings(next);
    setSoundVolume(next.soundVolume);
  };

  // Decode optional zero-server Friend PK link (?pk=...)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const pk = params.get('pk');
    if (pk) {
      const decoded = decodePkPayload(pk);
      if (decoded) {
        setPkOpponent(decoded);
        if (history[0]) setTab('report');
      }
    }
  }, []);

  // Rotate friendly community memes & sportsmanship reminders (pause while pointer-locked in Arena to avoid any micro-stutter)
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.pointerLockElement) return;
      setTickerIdx((i) => (i + 1) % memesJson.tickerItems.length);
    }, 6500);
    return () => clearInterval(timer);
  }, []);

  const handleProfileChange = (next: UserProfile) => {
    setProfile(next);
    saveProfile(next);
  };

  const handleMetricsReady = (
    metrics: KinematicsMetrics,
    raw?: { trials: FlickTrial[]; trackingSamples: TrackingSample[] }
  ) => {
    if (metrics.confidence === 'low') {
      setRejectAlert(metrics.rejectReason || '有效样本不足，拒绝生成报告。');
      return;
    }
    setRejectAlert(null);
    if (raw) setRawSession(raw);

    const report = generateDiagnosisReport({
      profile,
      metrics,
      rules,
      pros,
      mbtiConfig,
      twelveStyles,
      historyMetrics: history.map((h) => h.metrics),
    });

    const updated = saveReportToHistory(report);
    setHistory(updated);
    setActiveReport(report);
    setTab('report');
  };

  const unlockedTier = useMemo(() => {
    if (!history.length) return 0;
    return evaluateUnlockedTier(
      history[0].metrics,
      history.slice(1).map((h) => h.metrics)
    );
  }, [history]);

  const currentTicker = memesJson.tickerItems[tickerIdx];

  const mainSteps: { key: TabKey; step: string; label: string; done: boolean; badge?: string }[] = [
    { key: 'wizard', step: '01', label: '握姿与人体工学', done: profileConfirmed },
    { key: 'arena', step: '02', label: '3D 轨迹测试', done: history.length > 0 },
    {
      key: 'report',
      step: '03',
      label: '白话诊断报告',
      done: !!activeReport,
      badge: activeReport ? activeReport.mbti.code : undefined,
    },
    { key: 'roadmap', step: '04', label: '成长路线与复测', done: unlockedTier >= 2, badge: `LV.${unlockedTier}` },
  ];

  const utilityTabs: { key: TabKey; label: string; icon: React.ReactNode; badge?: string }[] = [
    { key: 'video', label: '录屏分析', icon: <Video className="w-3.5 h-3.5" /> },
    { key: 'pros', label: '职业库 & 换算', icon: <Database className="w-3.5 h-3.5" />, badge: `${pros.length}` },
  ];

  const pageBannerMeta: Record<
    Exclude<TabKey, 'home'>,
    { badge: string; title: string; subtitle: string; accent: string }
  > = {
    wizard: {
      badge: 'STEP 01 · 握姿与桌面人体工学建档',
      title: '先校准你的手部支点、握姿与真实 cm/360°',
      subtitle: '为什么先填这一步？同样的「过冲或发粘」，悬腕高敏和压腕低敏的改法完全相反——30 秒建档防止后续报告误诊。',
      accent: 'text-[#FF2A4B]',
    },
    arena: {
      badge: 'STEP 02 · 3D 真实视角轨迹测试舱',
      title: '按游戏真实 FOV 与 cm/360° 采集你的拉枪动力学',
      subtitle: '支持现场 ±10% 灵敏度 A/B 复测、3 球广域 + 6 球精密头位 + 音效跟枪，自动算出机械评分、阻尼 ζ 与左右不对称。',
      accent: 'text-[#FF2A4B]',
    },
    video: {
      badge: 'VIDEO LAB · 30FPS 三通道本地视频追踪',
      title: '准星锁点 + 全画面光流 + 亚像素微抖波形分析',
      subtitle: '100% 浏览器本地解码零上传；导入 Aimlabs / KovaaK’s 录屏前先核对握姿档案，分析完先看准星走势与微抖验真图。',
      accent: 'text-[#00F0FF]',
    },
    report: {
      badge: 'STEP 03 · 恶魔白话诊断与专属灵敏度处方',
      title: '先看懂问题在哪，再拿推荐灵敏度与零痛点微调方案',
      subtitle: '包含枪法 MBTI、实战病症自查、专属灵敏度 3 档推荐、阻尼速度曲线、轨迹回放与一键复制 AI 教练 Prompt。',
      accent: 'text-[#FF2A4B]',
    },
    pros: {
      badge: 'PRO DATABASE · 41 位核对职业样本 & 精确换算',
      title: 'CS2 ⇄ 无畏契约物理等效换算与职业统计带',
      subtitle: '收录 2026-Q4 国内外 41 位选手核对数据，提供分位置 P25~P75 参考区间与一键套用至靶场试打。',
      accent: 'text-[#00F0FF]',
    },
    roadmap: {
      badge: 'STEP 04 · 机械成长路线与本地复测曲线',
      title: '靠复测真实数据解锁五阶里程碑，追踪每一次进步',
      subtitle: '每次微调灵敏度或发力后回来复测 60 秒，这里会自动记录过冲率与抖动下降趋势，支持一键导出或清空记录。',
      accent: 'text-emerald-400',
    },
  };

  return (
    <div className="min-h-screen flex flex-col">
      {/* Sleek Top Telemetry Navigation Header */}
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#06070A]/85 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setTab('home')}
            className="flex items-center gap-2.5 text-left cursor-pointer group"
          >
            <DemonLogo className="w-8 h-8 shrink-0 group-hover:scale-105 transition-transform" />
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-black tracking-wide text-white">
                  恶魔瞄准 <span className="text-[#FF2A4B] font-mono-num text-xs">DEMONAIM</span>
                </h1>
                <span className="text-[10px] font-mono-num px-1.5 py-0.5 rounded bg-white/[0.07] text-zinc-300">
                  V1.0
                </span>
              </div>
              <p className="text-[10px] text-zinc-500 hidden sm:block">
                CS2 & 无畏契约 · 开源本地瞄准实验室
              </p>
            </div>
          </button>

          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setTab('wizard')}
              className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 font-mono-num cursor-pointer transition-colors"
              title="点击修改你的游戏、DPI 与灵敏度"
            >
              <span className="text-[#FF2A4B] font-bold">{profile.game === 'cs2' ? 'CS2' : 'VAL'}</span>
              <span className="text-zinc-300">{profile.dpi}×{profile.sens}</span>
              <span className="text-[#00F0FF] font-bold">{profile.cm360}cm</span>
            </button>
            <button
              type="button"
              onClick={() => setSettingsTab('records')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-white/10 hover:border-[#00F0FF]/45 bg-white/[0.03] text-zinc-200 hover:text-[#00F0FF] font-semibold cursor-pointer transition-colors"
              title="一键查看、导出或清空本地体检记录"
            >
              <History className="w-3.5 h-3.5 text-[#00F0FF]" />
              <span className="hidden sm:inline">记录</span>
              <span className="font-mono-num text-[10px] px-1.5 py-0.2 rounded bg-white/10 text-zinc-200">
                {history.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setSettingsTab('general')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-white/15 hover:border-[#FF2A4B]/50 bg-white/[0.05] text-white font-semibold cursor-pointer transition-colors"
              title="常用参数、靶场准星、音效、记录与 BYOK 统一设置中心"
            >
              <Settings className="w-3.5 h-3.5 text-[#FF2A4B]" />
              <span>设置</span>
              {byok.apiKey && (
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" title="BYOK AI 教练已配置" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setShieldOpen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-white/10 hover:border-emerald-400/40 bg-white/[0.03] text-zinc-300 hover:text-emerald-300 font-medium cursor-pointer transition-colors"
              title="查看 V1.0 能力边界透明墙与六层防打假声明"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span className="hidden md:inline">能力边界</span>
            </button>
          </div>
        </div>

        {/* Clean Unified Pill Stepper + Utility Navigation Bar */}
        <div className="max-w-7xl mx-auto px-4 py-2 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06]">
          <div className="flex items-center gap-1.5 overflow-x-auto py-0.5">
            <button
              onClick={() => setTab('home')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer transition-all ${
                tab === 'home'
                  ? 'bg-[#FF2A4B]/20 border border-[#FF2A4B]/55 text-white shadow-sm shadow-[#FF2A4B]/15'
                  : 'border border-transparent text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05]'
              }`}
            >
              <Home className="w-3.5 h-3.5" />
              <span>首页</span>
            </button>
            <span className="text-zinc-700 text-xs select-none mx-0.5">|</span>
            {mainSteps.map((s, idx) => {
              const active = tab === s.key;
              return (
                <React.Fragment key={s.key}>
                  <button
                    onClick={() => setTab(s.key)}
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-all ${
                      active
                        ? 'bg-white/[0.11] border border-white/20 text-white shadow-sm'
                        : 'border border-transparent text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]'
                    }`}
                  >
                    <span
                      className={`text-[10px] font-mono-num px-1.5 py-0.5 rounded-md inline-flex items-center gap-1 ${
                        active
                          ? 'bg-[#FF2A4B] text-white'
                          : s.done
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : 'bg-white/[0.07] text-zinc-400'
                      }`}
                    >
                      {s.step}
                      {s.done && !active && <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />}
                    </span>
                    <span>{s.label}</span>
                    {s.badge && (
                      <span className="text-[10px] font-mono-num px-1.5 rounded-md bg-white/[0.08] text-[#00F0FF]">
                        {s.badge}
                      </span>
                    )}
                  </button>
                  {idx < mainSteps.length - 1 && (
                    <span className="text-zinc-700 text-[10px] select-none">›</span>
                  )}
                </React.Fragment>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5">
            {utilityTabs.map((item) => {
              const active = tab === item.key;
              return (
                <button
                  key={item.key}
                  onClick={() => setTab(item.key)}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-all ${
                    active
                      ? 'bg-[#00F0FF]/15 border border-[#00F0FF]/45 text-[#00F0FF]'
                      : 'border border-transparent text-zinc-400 hover:text-white hover:bg-white/[0.05]'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                  {item.badge && (
                    <span className="text-[10px] font-mono-num px-1.5 rounded-md bg-white/[0.08] text-zinc-300">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Main Content — Unified Design Language + Smooth Page Transition */}
      <main key={tab} className="flex-1 max-w-7xl w-full mx-auto px-4 py-7 page-enter">
        {tab !== 'home' && (() => {
          const meta = pageBannerMeta[tab];
          return (
            <div className="page-hero-strip px-5 py-4 mb-6 flex flex-wrap items-center justify-between gap-3">
              <div className="max-w-3xl">
                <div className={`inline-flex items-center gap-1.5 text-[10px] font-mono-num font-bold tracking-wider ${meta.accent} mb-1`}>
                  <span className="w-1.5 h-1.5 rounded-full bg-current" />
                  {meta.badge}
                </div>
                <h2 className="text-lg sm:text-xl font-black text-white tracking-tight">{meta.title}</h2>
                <p className="text-xs text-zinc-300/85 mt-1 leading-relaxed">{meta.subtitle}</p>
              </div>
              <div className="flex items-center gap-2 text-[11px] font-mono-num shrink-0">
                <span className="px-2.5 py-1 rounded-full bg-black/45 border border-white/10 text-zinc-300">
                  {profile.game === 'cs2' ? 'CS2' : 'VAL'} · {profile.dpi}×{profile.sens} ·{' '}
                  <strong className="text-[#00F0FF]">{profile.cm360}cm</strong>
                </span>
              </div>
            </div>
          );
        })()}
        {tab === 'home' && (
          <WelcomeGuide
            hasReport={!!activeReport}
            lastMbti={activeReport?.mbti.code}
            lastScore={activeReport?.metrics.overallScore}
            proCount={pros.length}
            onChooseGoal={(dest) => setTab(dest)}
            onOpenShield={() => setShieldOpen(true)}
          />
        )}

        {pkOpponent && tab !== 'report' && (
          <div className="mb-5 p-3 bg-[#00F0FF]/10 border border-[#00F0FF]/40 text-xs text-[#00F0FF] flex items-center justify-between">
            <span>
              已载入基友 <strong>{pkOpponent.nick}</strong>（{pkOpponent.mbti} · {pkOpponent.cm360}cm/360°）的 PK 战绩！完成一次 60 秒测试即可叠图对比。
            </span>
            {activeReport && (
              <button onClick={() => setTab('report')} className="underline font-bold cursor-pointer">
                立刻看 PK 对比 →
              </button>
            )}
          </div>
        )}

        {rejectAlert && (
          <div className="mb-5 p-4 bg-[#FF2A4B]/15 border border-[#FF2A4B]/50 text-xs text-red-200 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-[#FF2A4B] shrink-0 mt-0.5" />
            <div>
              <strong className="text-[#FF2A4B]">低置信度拒答保护：</strong>
              {rejectAlert}
            </div>
          </div>
        )}

        {tab === 'arena' && (
          <div className="space-y-5">
            {!profileConfirmed && (
              <div className="p-3 bg-amber-950/25 border border-amber-500/35 text-xs text-amber-200 flex flex-wrap items-center justify-between gap-2">
                <span>
                  💡 提示：你还没填写「01 握姿与手腕悬空状态」，先花 30 秒选一下能让后面的阻尼与握姿诊断准确度翻倍！
                </span>
                <button
                  onClick={() => setTab('wizard')}
                  className="px-2.5 py-1 bg-amber-500/20 border border-amber-400/50 text-amber-200 font-bold cursor-pointer"
                >
                  ← 先去填 01 握姿档案
                </button>
              </div>
            )}
            <AimArena3D
              profile={profile}
              onChangeProfile={handleProfileChange}
              settings={appSettings}
              onChangeSettings={handleSettingsChange}
              baselineMetrics={history[0]?.metrics}
              onComplete={(m, raw) => handleMetricsReady(m, raw)}
            />
            <div className="hud-panel hud-cut-sm p-4">
              <button
                onClick={() => setShowHzTools((v) => !v)}
                className="w-full flex items-center justify-between text-xs font-bold text-zinc-300 hover:text-white cursor-pointer"
              >
                <span>🛠️ 附加工具：鼠标真实回报率（Hz）实时检测 & 10 秒防坑自检</span>
                <span className="text-[#00F0FF]">{showHzTools ? '收起 ▲' : '展开检测 ▼'}</span>
              </button>
              {showHzTools && (
                <div className="mt-4 pt-4 border-t border-white/10">
                  <PollingRateTester profile={profile} onChange={handleProfileChange} />
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'wizard' && (
          <GripErgonomicsWizard
            profile={profile}
            onChange={handleProfileChange}
            byokConfig={byok}
            onOpenByokSettings={() => setSettingsTab('byok')}
            nextButtonLabel={
              wizardReturnTo === 'video'
                ? '保存握姿档案 → 返回录屏分析'
                : '保存档案 → 进入 3D 轨迹测试'
            }
            onNextToTest={() => {
              setProfileConfirmed(true);
              const dest = wizardReturnTo;
              setWizardReturnTo('arena');
              setTab(dest);
              showToast('握姿与人体工学档案已保存');
            }}
          />
        )}

        {tab === 'video' && (
          <VideoAnalyzer
            profile={profile}
            profileConfirmed={profileConfirmed}
            onChangeProfile={handleProfileChange}
            onConfirmProfile={() => {
              setProfileConfirmed(true);
              showToast('已确认录屏对应的握姿与灵敏度档案');
            }}
            onGoWizardForVideo={() => {
              setWizardReturnTo('video');
              setTab('wizard');
            }}
            onComplete={(m, raw) => handleMetricsReady(m, raw)}
          />
        )}

        {tab === 'report' &&
          (activeReport ? (
            <DiagnosticReport
              report={activeReport}
              previousReport={history.find((h) => h.id !== activeReport.id)}
              pkOpponent={pkOpponent}
              nick={nick}
              onChangeNick={(n) => {
                setNick(n);
                saveNick(n);
              }}
              byokConfig={byok}
              onOpenByokModal={() => setSettingsTab('byok')}
              rawSession={rawSession}
              onRetest={() => setTab('arena')}
              onApplySuggestedCm={(targetCm: number) => {
                const yaw = profile.game === 'cs2' ? 0.022 : 0.07;
                const nextSens = Math.round(((360 * 2.54) / (profile.dpi * targetCm * yaw)) * 1000) / 1000;
                handleProfileChange({ ...profile, sens: nextSens, cm360: targetCm });
                setTab('arena');
              }}
              onGoRoadmap={() => setTab('roadmap')}
            />
          ) : (
            <div className="hud-panel hud-cut p-10 text-center">
              <h3 className="text-lg font-bold text-white mb-2">还没有本次体检报告</h3>
              <p className="text-xs text-zinc-400 mb-5">
                先完成 60 秒真实 cm/360° 测试，或导入一段纯净练枪录屏，系统就会生成你的 16 种枪法 MBTI、轨迹红线回放与微调处方。
              </p>
              <button
                onClick={() => setTab('arena')}
                className="px-6 py-2.5 bg-[#FF2A4B] hover:bg-[#ff3d5c] text-white text-xs font-bold hud-cut-sm cursor-pointer"
              >
                前往 60 秒 3D 靶场 →
              </button>
            </div>
          ))}

        {tab === 'pros' && (
          <ProHub
            profile={profile}
            onApplyProfileSens={(game: GameId, dpi: number, sens: number, cm360: number) => {
              handleProfileChange({ ...profile, game, dpi, sens, cm360 });
              setTab('arena');
            }}
          />
        )}

        {tab === 'roadmap' && (
          <CareerRoadmap
            game={profile.game}
            history={history}
            unlockedTier={unlockedTier}
            onSelectHistoryReport={(r) => {
              setActiveReport(r);
              setTab('report');
            }}
            onClearHistory={() => {
              clearHistory();
              setHistory([]);
              setActiveReport(null);
              showToast('已一键清空所有本地体检记录');
            }}
            onOpenRecordsManager={() => setSettingsTab('records')}
          />
        )}
      </main>

      {/* Footer with Optional Meme/Anti-Tilt Ticker + Dual License & Shield */}
      <footer className="border-t border-white/[0.08] bg-black/60 mt-12">
        {appSettings.showMemeTicker && (
          <div className="max-w-7xl mx-auto px-4 py-3 border-b border-white/[0.05] flex items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <MessageSquareQuote className="w-3.5 h-3.5 text-[#FF2A4B] shrink-0" />
              <span className="px-1.5 py-0.5 rounded bg-white/[0.08] text-[#00F0FF] text-[10px] font-bold shrink-0">
                {currentTicker.tag}
              </span>
              <span className="text-zinc-300 truncate">{currentTicker.text}</span>
            </div>
            <button
              onClick={() => setTickerIdx((i) => (i + 1) % memesJson.tickerItems.length)}
              className="text-[11px] text-zinc-500 hover:text-zinc-200 shrink-0 cursor-pointer font-mono-num"
            >
              换一条 ({tickerIdx + 1}/{memesJson.tickerItems.length})
            </button>
          </div>
        )}
        <div className="max-w-7xl mx-auto px-4 py-4 flex flex-wrap items-center justify-between gap-3 text-[11px] text-zinc-500">
          <div>
            <strong className="text-zinc-300">恶魔瞄准 DemonAim V1.0</strong> · 代码开源 AGPL-3.0 · 数据文案 CC BY-NC-SA 4.0 · 100% 本地运行零数据收集
          </div>
          <div>
            独立开源工具，与 Valve / Riot / Aimlabs / KovaaK&apos;s 及所有职业选手无隶属或背书关系 · 建议非医疗诊断
          </div>
        </div>
      </footer>

      {shieldOpen && <CapabilityShieldModal onClose={() => setShieldOpen(false)} />}

      {settingsTab && (
        <SettingsModal
          initialTab={settingsTab}
          nick={nick}
          onChangeNick={(n) => {
            setNick(n);
            saveNick(n);
          }}
          profile={profile}
          onChangeProfile={handleProfileChange}
          settings={appSettings}
          onChangeSettings={handleSettingsChange}
          byok={byok}
          onChangeByok={(cfg) => {
            setByok(cfg);
            saveByok(cfg);
          }}
          history={history}
          onSelectHistoryReport={(r) => {
            setActiveReport(r);
            setTab('report');
          }}
          onDeleteHistoryItem={(id) => {
            const next = deleteHistoryItem(id);
            setHistory(next);
            if (activeReport?.id === id) {
              setActiveReport(next[0] || null);
            }
          }}
          onClearHistory={() => {
            clearHistory();
            setHistory([]);
            setActiveReport(null);
          }}
          onImportSuccess={(bundle) => {
            setNick(bundle.nick);
            setProfile(bundle.profile);
            setProfileConfirmed(true);
            setAppSettings(bundle.settings);
            setSoundVolume(bundle.settings.soundVolume);
            setHistory(bundle.history);
            setActiveReport(bundle.history[0] || null);
          }}
          onFactoryReset={() => {
            resetAllLocalData();
            setNick('恶魔测试者');
            setProfile(DEFAULT_PROFILE);
            setProfileConfirmed(false);
            setAppSettings(DEFAULT_SETTINGS);
            setSoundVolume(DEFAULT_SETTINGS.soundVolume);
            setByok(loadByok());
            setHistory([]);
            setActiveReport(null);
            setTab('home');
          }}
          onNotify={showToast}
          onClose={() => setSettingsTab(null)}
        />
      )}

      {toastMsg && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-lg bg-[#0D1017]/95 border border-[#00F0FF]/45 shadow-2xl text-xs text-white flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-[#00F0FF] shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}
    </div>
  );
}
