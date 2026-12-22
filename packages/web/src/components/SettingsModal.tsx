import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Download,
  ExternalLink,
  History,
  KeyRound,
  RotateCcw,
  Settings2,
  ShieldCheck,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { calcCm360, type DiagnosisReport, type GameId, type UserProfile } from '@demon-aim/core';
import {
  exportAllLocalData,
  importAllLocalData,
  type AppSettings,
  type ByokConfig,
} from '../lib/storage';
import { playHitSound, setSoundVolume } from '../lib/sound';

export type SettingsTab = 'general' | 'records' | 'byok';

interface Props {
  initialTab?: SettingsTab;
  nick: string;
  onChangeNick: (n: string) => void;
  profile: UserProfile;
  onChangeProfile: (p: UserProfile) => void;
  settings: AppSettings;
  onChangeSettings: (s: AppSettings) => void;
  byok: ByokConfig;
  onChangeByok: (b: ByokConfig) => void;
  history: DiagnosisReport[];
  onSelectHistoryReport: (r: DiagnosisReport) => void;
  onDeleteHistoryItem: (id: string) => void;
  onClearHistory: () => void;
  onImportSuccess: (bundle: {
    nick: string;
    profile: UserProfile;
    settings: AppSettings;
    history: DiagnosisReport[];
  }) => void;
  onFactoryReset: () => void;
  onNotify: (msg: string) => void;
  onClose: () => void;
}

const CROSSHAIR_COLORS = [
  { label: '青蓝', hex: '#00F0FF' },
  { label: '荧光绿', hex: '#10B981' },
  { label: '恶魔红', hex: '#FF2A4B' },
  { label: '纯白', hex: '#FFFFFF' },
  { label: '高亮黄', hex: '#F5D72D' },
];

const BYOK_PRESETS: Omit<ByokConfig, 'apiKey'>[] = [
  { providerLabel: 'DeepSeek 官方 API', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  { providerLabel: 'OpenAI 官方 API', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  { providerLabel: '通义千问 (兼容模式)', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus' },
  { providerLabel: '本地免费 Ollama', baseUrl: 'http://localhost:11434/v1', model: 'qwen2.5:7b' },
];

export const SettingsModal: React.FC<Props> = ({
  initialTab = 'general',
  nick,
  onChangeNick,
  profile,
  onChangeProfile,
  settings,
  onChangeSettings,
  byok,
  onChangeByok,
  history,
  onSelectHistoryReport,
  onDeleteHistoryItem,
  onClearHistory,
  onImportSuccess,
  onFactoryReset,
  onNotify,
  onClose,
}) => {
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [confirmFactory, setConfirmFactory] = useState(false);
  const [byokDraft, setByokDraft] = useState<ByokConfig>(byok);
  const [byokSaved, setByokSaved] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const patchProfile = (patch: Partial<UserProfile>) => {
    const merged = { ...profile, ...patch };
    const nextCm = calcCm360(merged.game, merged.dpi, merged.sens);
    onChangeProfile({ ...merged, cm360: nextCm });
  };

  const setProfileByCm = (targetCm: number) => {
    const safeCm = Math.max(10, Math.min(130, targetCm));
    const yaw = profile.game === 'cs2' ? 0.022 : 0.07;
    const dpi = Math.max(100, profile.dpi || 800);
    const nextSens = Math.round(((360 * 2.54) / (dpi * safeCm * yaw)) * 1000) / 1000;
    onChangeProfile({ ...profile, sens: nextSens, cm360: Math.round(safeCm * 10) / 10 });
  };

  const patchSettings = (patch: Partial<AppSettings>) => {
    const next = { ...settings, ...patch };
    if (patch.soundVolume !== undefined) {
      setSoundVolume(patch.soundVolume);
    }
    onChangeSettings(next);
  };

  const handleExportBackup = () => {
    const bundle = exportAllLocalData();
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `DemonAim-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`已一键导出 ${bundle.history.length} 条记录与个人档案备份`);
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const res = importAllLocalData(String(reader.result || ''));
        onImportSuccess(res);
        onNotify(`已成功恢复 ${res.history.length} 条历史记录与常用设置`);
      } catch (err) {
        setImportError(err instanceof Error ? err.message : '导入失败，请检查 JSON 文件格式');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="hud-panel-red w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header */}
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between gap-3 bg-black/40">
          <div className="flex items-center gap-2.5">
            <Settings2 className="w-5 h-5 text-[#FF2A4B]" />
            <div>
              <h3 className="text-base font-extrabold text-white">设置中心 & 本地记录管理</h3>
              <p className="text-[11px] text-zinc-400">
                所有参数、记录与 Key 仅保存在本机浏览器，支持一键清空与导出迁移
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 3 Clean Tabs */}
        <div className="px-6 pt-3 border-b border-white/10 flex gap-2 bg-black/25 text-xs">
          <button
            type="button"
            onClick={() => setTab('general')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 font-bold border-b-2 cursor-pointer transition-colors ${
              tab === 'general'
                ? 'border-[#FF2A4B] text-white'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Settings2 className="w-3.5 h-3.5" /> 常用与靶场设置
          </button>
          <button
            type="button"
            onClick={() => setTab('records')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 font-bold border-b-2 cursor-pointer transition-colors ${
              tab === 'records'
                ? 'border-[#00F0FF] text-[#00F0FF]'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <History className="w-3.5 h-3.5" /> 本地记录一键管理
            <span className="px-1.5 rounded bg-white/10 font-mono-num text-[10px] text-zinc-200">
              {history.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setTab('byok')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 font-bold border-b-2 cursor-pointer transition-colors ${
              tab === 'byok'
                ? 'border-emerald-400 text-emerald-300'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" /> BYOK AI 接入
            {byok.apiKey && <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />}
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5 text-xs">
          {/* TAB 1: GENERAL & ARENA PREFERENCES */}
          {tab === 'general' && (
            <>
              {/* Nickname + Default Game / Sens */}
              <div className="p-4 rounded-lg bg-black/45 border border-white/10 space-y-3">
                <div className="text-xs font-bold text-white flex items-center justify-between">
                  <span>基础档案与默认灵敏度</span>
                  <span className="font-mono-num text-[#00F0FF]">{profile.cm360} cm/360°</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">玩家昵称（显示在战绩卡与 PK）</label>
                    <input
                      type="text"
                      value={nick}
                      onChange={(e) => onChangeNick(e.target.value)}
                      className="w-full rounded bg-black/60 border border-white/15 px-3 py-1.5 text-white"
                      placeholder="恶魔测试者"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">默认主玩游戏</label>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(['valorant', 'cs2'] as GameId[]).map((g) => (
                        <button
                          key={g}
                          type="button"
                          onClick={() => patchProfile({ game: g, sens: g === 'cs2' ? 1.25 : 0.35 })}
                          className={`py-1.5 rounded font-bold border cursor-pointer ${
                            profile.game === g
                              ? 'border-[#FF2A4B] bg-[#FF2A4B]/20 text-white'
                              : 'border-white/15 bg-black/50 text-zinc-400'
                          }`}
                        >
                          {g === 'cs2' ? 'CS2' : '无畏契约'}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 items-end">
                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">鼠标 DPI</label>
                    <input
                      type="number"
                      min={100}
                      max={6400}
                      step={100}
                      value={profile.dpi}
                      onChange={(e) => patchProfile({ dpi: Math.max(100, Number(e.target.value) || 800) })}
                      className="w-full rounded bg-black/60 border border-white/15 px-3 py-1.5 font-mono-num text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">游戏灵敏度 (Sens)</label>
                    <input
                      type="number"
                      min={0.01}
                      max={15}
                      step={0.01}
                      value={profile.sens}
                      onChange={(e) => patchProfile({ sens: Math.max(0.01, Number(e.target.value) || 0.35) })}
                      className="w-full rounded bg-black/60 border border-white/15 px-3 py-1.5 font-mono-num text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#00F0FF] mb-1">直填 cm/360°</label>
                    <input
                      type="number"
                      min={10}
                      max={130}
                      step={0.5}
                      value={profile.cm360}
                      onChange={(e) => setProfileByCm(Number(e.target.value) || 45)}
                      className="w-full rounded bg-black/60 border border-[#00F0FF]/45 px-3 py-1.5 font-mono-num text-[#00F0FF] font-bold"
                    />
                  </div>
                  {profile.game === 'cs2' && (
                    <label className="flex items-center gap-2 py-1.5 text-zinc-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={profile.cs2Stretched}
                        onChange={(e) => patchProfile({ cs2Stretched: e.target.checked })}
                        className="accent-[#FF2A4B]"
                      />
                      CS2 4:3 拉伸
                    </label>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-[11px] text-zinc-500">快捷 cm/360°：</span>
                  {[30, 38, 45, 52, 60, 70].map((cm) => (
                    <button
                      key={cm}
                      type="button"
                      onClick={() => setProfileByCm(cm)}
                      className={`px-2 py-0.5 text-[11px] font-mono-num border cursor-pointer ${
                        Math.abs(profile.cm360 - cm) < 0.8
                          ? 'border-[#00F0FF] bg-[#00F0FF]/20 text-white font-bold'
                          : 'border-white/15 bg-black/45 text-zinc-400 hover:text-white'
                      }`}
                    >
                      {cm}cm
                    </button>
                  ))}
                </div>
              </div>

              {/* Arena Defaults + Crosshair */}
              <div className="p-4 rounded-lg bg-black/45 border border-white/10 space-y-4">
                <div className="text-xs font-bold text-white">3D 靶场常用偏好</div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">默认测试时长</label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          ['diagnostic_60s', '60秒'],
                          ['deep_90s', '90秒'],
                          ['warmup_3m', '3分钟'],
                        ] as const
                      ).map(([k, lbl]) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => patchSettings({ defaultArenaMode: k })}
                          className={`py-1.5 rounded border font-semibold cursor-pointer ${
                            settings.defaultArenaMode === k
                              ? 'border-[#00F0FF] bg-[#00F0FF]/15 text-[#00F0FF]'
                              : 'border-white/15 bg-black/50 text-zinc-400'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">默认靶球模式</label>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(
                        [
                          ['multi_6', '多球 (3/6靶)'],
                          ['single_1', '单球反应'],
                        ] as const
                      ).map(([k, lbl]) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => patchSettings({ defaultTargetDensity: k })}
                          className={`py-1.5 rounded border font-semibold cursor-pointer ${
                            settings.defaultTargetDensity === k
                              ? 'border-[#00F0FF] bg-[#00F0FF]/15 text-[#00F0FF]'
                              : 'border-white/15 bg-black/50 text-zinc-400'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Crosshair Customizer + Live Preview */}
                <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-2 flex-1 min-w-[220px]">
                    <div className="text-[11px] text-zinc-400">准星颜色与尺寸（实时同步到 3D 靶场）</div>
                    <div className="flex flex-wrap gap-1.5">
                      {CROSSHAIR_COLORS.map((c) => (
                        <button
                          key={c.hex}
                          type="button"
                          onClick={() => patchSettings({ crosshairColor: c.hex })}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border cursor-pointer ${
                            settings.crosshairColor === c.hex
                              ? 'border-white bg-white/15 text-white font-bold'
                              : 'border-white/15 bg-black/40 text-zinc-400'
                          }`}
                        >
                          <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: c.hex }} />
                          {c.label}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-3 pt-1">
                      <span className="text-[11px] text-zinc-400">准星长度 {settings.crosshairSize}px</span>
                      <input
                        type="range"
                        min={5}
                        max={16}
                        value={settings.crosshairSize}
                        onChange={(e) => patchSettings({ crosshairSize: Number(e.target.value) })}
                        className="accent-[#00F0FF] flex-1"
                      />
                    </div>
                  </div>
                  {/* Live mini crosshair preview */}
                  <div className="w-20 h-20 rounded-lg bg-[#07080B] border border-white/15 relative flex items-center justify-center shrink-0">
                    <span
                      className="absolute"
                      style={{
                        width: settings.crosshairSize,
                        height: 2,
                        right: 'calc(50% + 3px)',
                        backgroundColor: settings.crosshairColor,
                      }}
                    />
                    <span
                      className="absolute"
                      style={{
                        width: settings.crosshairSize,
                        height: 2,
                        left: 'calc(50% + 3px)',
                        backgroundColor: settings.crosshairColor,
                      }}
                    />
                    <span
                      className="absolute"
                      style={{
                        height: settings.crosshairSize,
                        width: 2,
                        bottom: 'calc(50% + 3px)',
                        backgroundColor: settings.crosshairColor,
                      }}
                    />
                    <span
                      className="absolute"
                      style={{
                        height: settings.crosshairSize,
                        width: 2,
                        top: 'calc(50% + 3px)',
                        backgroundColor: settings.crosshairColor,
                      }}
                    />
                    <span className="w-1 h-1 bg-[#FF2A4B]" />
                  </div>
                </div>
              </div>

              {/* Audio & UI toggles */}
              <div className="p-4 rounded-lg bg-black/45 border border-white/10 space-y-3">
                <div className="text-xs font-bold text-white">音效与界面偏好</div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="flex items-center gap-2 text-zinc-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settings.soundEnabled}
                      onChange={(e) => patchSettings({ soundEnabled: e.target.checked })}
                      className="accent-[#00F0FF]"
                    />
                    开启清脆爆头命中音 & 跟枪持续叮声
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setSoundVolume(settings.soundVolume);
                      playHitSound(3, true, true);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#00F0FF]/40 bg-[#00F0FF]/10 text-[#00F0FF] hover:bg-[#00F0FF]/20 cursor-pointer"
                  >
                    <Volume2 className="w-3.5 h-3.5" /> 试听爆头音
                  </button>
                </div>
                {settings.soundEnabled && (
                  <div className="flex items-center gap-3">
                    <span className="text-[11px] text-zinc-400">
                      音效音量 {Math.round(settings.soundVolume * 100)}%
                    </span>
                    <input
                      type="range"
                      min={0.2}
                      max={1}
                      step={0.05}
                      value={settings.soundVolume}
                      onChange={(e) => patchSettings({ soundVolume: Number(e.target.value) })}
                      className="accent-[#00F0FF] flex-1"
                    />
                  </div>
                )}
                <label className="flex items-center gap-2 text-zinc-200 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={settings.showMemeTicker}
                    onChange={(e) => patchSettings({ showMemeTicker: e.target.checked })}
                    className="accent-[#FF2A4B]"
                  />
                  显示页脚「圈内热梗 & 绿色反破防提示条」
                </label>
              </div>
            </>
          )}

          {/* TAB 2: ONE-CLICK RECORDS & BACKUP MANAGEMENT */}
          {tab === 'records' && (
            <div className="space-y-4">
              {/* One-Click Action Bar */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={handleExportBackup}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg bg-[#00F0FF]/15 hover:bg-[#00F0FF]/25 border border-[#00F0FF]/40 text-[#00F0FF] font-bold cursor-pointer"
                >
                  <Download className="w-4 h-4" /> 一键导出备份 (.json)
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-white font-bold cursor-pointer"
                >
                  <Upload className="w-4 h-4" /> 一键导入恢复
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={handleImportFile}
                  className="hidden"
                />

                {!confirmClearAll ? (
                  <button
                    type="button"
                    disabled={history.length === 0}
                    onClick={() => setConfirmClearAll(true)}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg bg-[#FF2A4B]/15 hover:bg-[#FF2A4B]/25 border border-[#FF2A4B]/45 text-[#FF2A4B] font-bold cursor-pointer disabled:opacity-40"
                  >
                    <Trash2 className="w-4 h-4" /> 一键清空全部记录
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      onClearHistory();
                      setConfirmClearAll(false);
                      onNotify('已一键清空所有本地体检记录');
                    }}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg bg-[#FF2A4B] text-white font-black cursor-pointer animate-pulse"
                  >
                    <Check className="w-4 h-4" /> 确认清空 {history.length} 条？
                  </button>
                )}
              </div>

              {importError && (
                <div className="p-3 rounded bg-[#FF2A4B]/15 border border-[#FF2A4B]/45 text-red-200 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-[#FF2A4B] shrink-0" />
                  <span>{importError}</span>
                </div>
              )}

              {/* History List */}
              <div className="rounded-lg bg-black/45 border border-white/10 p-4">
                <div className="flex items-center justify-between mb-3">
                  <span className="font-bold text-white">
                    本地历史体检记录（共 {history.length} 条，最多保留 50 条）
                  </span>
                  {confirmClearAll && (
                    <button
                      type="button"
                      onClick={() => setConfirmClearAll(false)}
                      className="text-[11px] text-zinc-400 hover:text-white cursor-pointer"
                    >
                      取消清空
                    </button>
                  )}
                </div>

                {history.length === 0 ? (
                  <div className="py-8 text-center text-zinc-500 border border-dashed border-white/10 rounded">
                    本地暂无体检记录。去 3D 靶场跑一局或导入录屏即可自动保存！
                  </div>
                ) : (
                  <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                    {history.map((r) => (
                      <div
                        key={r.id}
                        className="p-3 rounded-lg bg-white/[0.03] hover:bg-white/[0.06] border border-white/10 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono-num font-black text-[#FF2A4B]">{r.mbti.code}</span>
                            <span className="font-bold text-white">{r.twelveStyle.name}</span>
                            {r.metrics.overallScore !== undefined && (
                              <span className="font-mono-num px-1.5 py-0.5 rounded bg-[#00F0FF]/15 text-[#00F0FF] text-[10px] font-bold">
                                {r.metrics.overallScore}分 ({r.metrics.grade})
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-zinc-400 font-mono-num mt-1">
                            {new Date(r.createdAt).toLocaleString('zh-CN')} · {r.profile.game.toUpperCase()}{' '}
                            {r.profile.cm360}cm · 过冲 {r.metrics.overshootRate}% · 抖动 {r.metrics.jitterIndex}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              onSelectHistoryReport(r);
                              onClose();
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white/10 hover:bg-white/20 text-white font-semibold cursor-pointer"
                          >
                            <ExternalLink className="w-3 h-3" /> 打开报告
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteHistoryItem(r.id);
                              onNotify('已删除该条体检记录');
                            }}
                            className="p-1.5 rounded border border-white/10 hover:border-[#FF2A4B]/50 text-zinc-400 hover:text-[#FF2A4B] cursor-pointer"
                            title="删除这条记录"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Factory Reset Danger Zone */}
              <div className="p-4 rounded-lg bg-red-950/20 border border-[#FF2A4B]/30 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-bold text-red-200">一键恢复出厂设置</div>
                  <div className="text-[11px] text-zinc-400 mt-0.5">
                    同时清空所有历史记录、握姿与灵敏度档案、常用设置与本地 BYOK API Key。
                  </div>
                </div>
                {!confirmFactory ? (
                  <button
                    type="button"
                    onClick={() => setConfirmFactory(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#FF2A4B]/50 text-[#FF2A4B] hover:bg-[#FF2A4B]/15 font-bold cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> 重置全部本地数据
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmFactory(false)}
                      className="px-2.5 py-1.5 rounded border border-white/15 text-zinc-300 cursor-pointer"
                    >
                      取消
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onFactoryReset();
                        setConfirmFactory(false);
                        onNotify('已一键恢复出厂设置，所有本地数据已清空');
                        onClose();
                      }}
                      className="px-3 py-1.5 rounded bg-[#FF2A4B] text-white font-black cursor-pointer"
                    >
                      确定全部重置
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: BYOK AI COACH */}
          {tab === 'byok' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-lg bg-emerald-950/25 border border-emerald-500/30 text-emerald-200 flex items-start gap-2 leading-relaxed">
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
                <span>
                  本网站核心引擎 100% 免费离线运行。此设置完全可选：你的 Key <strong>仅保存在本机浏览器</strong>，直连所选官方接口或本机 Ollama，绝不经过第三方中转服务器。
                </span>
              </div>

              <div>
                <div className="text-[11px] text-zinc-400 mb-1.5">快速选择官方兼容预设：</div>
                <div className="grid grid-cols-2 gap-2">
                  {BYOK_PRESETS.map((p) => (
                    <button
                      key={p.providerLabel}
                      type="button"
                      onClick={() => {
                        setByokDraft({ ...byokDraft, ...p });
                        setByokSaved(false);
                      }}
                      className={`px-3 py-2 rounded border text-left cursor-pointer ${
                        byokDraft.baseUrl === p.baseUrl
                          ? 'border-[#00F0FF] bg-[#00F0FF]/15 text-white font-semibold'
                          : 'border-white/10 bg-black/40 text-zinc-400'
                      }`}
                    >
                      {p.providerLabel}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">API Base URL（OpenAI 兼容格式）</label>
                  <input
                    type="text"
                    value={byokDraft.baseUrl}
                    onChange={(e) => {
                      setByokDraft({ ...byokDraft, baseUrl: e.target.value });
                      setByokSaved(false);
                    }}
                    className="w-full rounded bg-black/60 border border-white/15 px-3 py-2 text-white font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Model 模型名</label>
                  <input
                    type="text"
                    value={byokDraft.model}
                    onChange={(e) => {
                      setByokDraft({ ...byokDraft, model: e.target.value });
                      setByokSaved(false);
                    }}
                    className="w-full rounded bg-black/60 border border-white/15 px-3 py-2 text-white font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">API Key（本地 Ollama 可留空）</label>
                  <input
                    type="password"
                    value={byokDraft.apiKey}
                    onChange={(e) => {
                      setByokDraft({ ...byokDraft, apiKey: e.target.value });
                      setByokSaved(false);
                    }}
                    placeholder="sk-..."
                    className="w-full rounded bg-black/60 border border-white/15 px-3 py-2 text-white font-mono-num"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-2">
                {byokDraft.apiKey ? (
                  <button
                    type="button"
                    onClick={() => {
                      const cleared = { ...byokDraft, apiKey: '' };
                      setByokDraft(cleared);
                      onChangeByok(cleared);
                      onNotify('已清除本地保存的 API Key');
                    }}
                    className="text-zinc-400 hover:text-[#FF2A4B] cursor-pointer"
                  >
                    清除已存 Key
                  </button>
                ) : (
                  <span />
                )}
                <button
                  type="button"
                  onClick={() => {
                    onChangeByok(byokDraft);
                    setByokSaved(true);
                    onNotify('BYOK 设置已仅保存到本机浏览器');
                  }}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-[#FF2A4B] hover:bg-[#ff3d5c] text-white font-bold cursor-pointer"
                >
                  {byokSaved ? <Check className="w-4 h-4" /> : null}
                  {byokSaved ? '已保存至本机' : '保存 BYOK 配置'}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-white/10 bg-black/40 flex items-center justify-between text-[11px] text-zinc-400">
          <span>所有常用设置修改后自动实时生效</span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-white font-bold cursor-pointer"
          >
            完成并关闭
          </button>
        </div>
      </div>
    </div>
  );
};
