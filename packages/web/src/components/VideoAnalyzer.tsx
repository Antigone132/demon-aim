import React, { useRef, useState } from 'react';
import {
  Upload,
  Pipette,
  AlertTriangle,
  Play,
  ShieldAlert,
  ScanEye,
  ZoomIn,
  CheckCircle2,
  Hand,
  SlidersHorizontal,
} from 'lucide-react';
import {
  calcCm360,
  getEffectiveHorizontalFov,
  type DeskErgonomics,
  type ForearmDepth,
  type GameId,
  type GripId,
  type KinematicsMetrics,
  type UserProfile,
  type WristContact,
} from '@demon-aim/core';
import ergonomicsData from '@data/theory/ergonomics.json';
import {
  analyzeLocalAimVideo,
  detectCrosshairCenter,
  detectSpheresInRgba,
  type CrosshairLockInfo,
  type CrosshairTelemetrySummary,
  type RgbColor,
  type VideoTrackProgress,
} from '../lib/videoTracker';
import type { FlickTrial, TrackingSample } from '@demon-aim/core';

interface Props {
  profile: UserProfile;
  profileConfirmed: boolean;
  onChangeProfile: (next: UserProfile) => void;
  onConfirmProfile: () => void;
  onGoWizardForVideo: () => void;
  onComplete: (
    metrics: KinematicsMetrics,
    rawExport: { trials: FlickTrial[]; trackingSamples: TrackingSample[] }
  ) => void;
}

const PRESET_COLORS: {
  label: string;
  sub: string;
  rgb: RgbColor;
  ballHex: string;
  bgHex: string;
  recTolerance: number;
}[] = [
  {
    label: '白/浅灰背景 · 纯黑球',
    sub: '1wall 6targets 等静态经典',
    rgb: { r: 15, g: 15, b: 15 },
    ballHex: '#101010',
    bgHex: '#E5E7EB',
    recTolerance: 42,
  },
  {
    label: '经典青蓝球',
    sub: '深灰墙面默认配色',
    rgb: { r: 45, g: 212, b: 240 },
    ballHex: '#2DD4F0',
    bgHex: '#27272A',
    recTolerance: 48,
  },
  {
    label: '高亮猩红球',
    sub: '灰/白背景通用',
    rgb: { r: 235, g: 55, b: 65 },
    ballHex: '#EB3741',
    bgHex: '#D4D4D8',
    recTolerance: 48,
  },
  {
    label: '纯黑背景 · 纯白球',
    sub: '护眼暗黑极简墙',
    rgb: { r: 245, g: 245, b: 245 },
    ballHex: '#F5F5F5',
    bgHex: '#09090B',
    recTolerance: 32,
  },
  {
    label: '荧光紫 / 粉红球',
    sub: '瓦圈高频自定义色',
    rgb: { r: 220, g: 60, b: 235 },
    ballHex: '#DC3CEB',
    bgHex: '#27272A',
    recTolerance: 50,
  },
  {
    label: '荧光绿靶球',
    sub: '高对比跟踪常用',
    rgb: { r: 55, g: 235, b: 95 },
    ballHex: '#37EB5F',
    bgHex: '#27272A',
    recTolerance: 48,
  },
  {
    label: '高亮纯黄球',
    sub: '深色背景醒目色',
    rgb: { r: 245, g: 215, b: 45 },
    ballHex: '#F5D72D',
    bgHex: '#18181B',
    recTolerance: 48,
  },
];

export const VideoAnalyzer: React.FC<Props> = ({
  profile,
  profileConfirmed,
  onChangeProfile,
  onConfirmProfile,
  onGoWizardForVideo,
  onComplete,
}) => {
  const [quickEditOpen, setQuickEditOpen] = useState<boolean>(false);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [targetColor, setTargetColor] = useState<RgbColor>(PRESET_COLORS[0].rgb);
  const [tolerance, setTolerance] = useState<number>(PRESET_COLORS[0].recTolerance);
  const [maxSeconds, setMaxSeconds] = useState<number>(40);
  const [videoDurationSec, setVideoDurationSec] = useState<number>(0);
  const [analyzing, setAnalyzing] = useState<boolean>(false);
  const [progress, setProgress] = useState<VideoTrackProgress | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [previewInfo, setPreviewInfo] = useState<{
    dataUrl: string;
    matchedCount: number;
    crosshairLock: CrosshairLockInfo;
    ok: boolean;
  } | null>(null);
  const [verifiedResult, setVerifiedResult] = useState<{
    metrics: KinematicsMetrics;
    rawSession: { trials: FlickTrial[]; trackingSamples: TrackingSample[] };
    telemetry: CrosshairTelemetrySummary;
  } | null>(null);

  // 6x Pixel Magnifier Freeze-Frame Picker state
  const [frozenFrame, setFrozenFrame] = useState<string | null>(null);
  const [loupe, setLoupe] = useState<{ x: number; y: number; rgb: RgbColor; zoomUrl: string } | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const freezeCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    setVideoUrl(URL.createObjectURL(file));
    setFileName(file.name);
    setErrorMsg(null);
    setProgress(null);
    setPreviewInfo(null);
    setVerifiedResult(null);
    setFrozenFrame(null);
    setLoupe(null);
  };

  // Capture crisp full-res frozen frame into hidden canvas so user can aim a 6x magnifier at tiny distant balls!
  const captureFrameForLoupe = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    video.pause();
    const c = document.createElement('canvas');
    c.width = video.videoWidth;
    c.height = video.videoHeight;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    ctx.drawImage(video, 0, 0);
    freezeCanvasRef.current = c;
    setFrozenFrame(c.toDataURL('image/jpeg', 0.92));
    setLoupe(null);
  };

  const handleLoupeMove = (e: React.MouseEvent<HTMLImageElement>) => {
    const src = freezeCanvasRef.current;
    if (!src) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const rx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ry = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const px = Math.floor(rx * src.width);
    const py = Math.floor(ry * src.height);

    const sCtx = src.getContext('2d', { willReadFrequently: true });
    if (!sCtx) return;
    const d = sCtx.getImageData(px, py, 1, 1).data;

    // Render 6x zoomed patch (21x21 source pixels -> 126x126 crisp pixel loupe)
    const patch = 21;
    const zoom = document.createElement('canvas');
    zoom.width = 126;
    zoom.height = 126;
    const zCtx = zoom.getContext('2d');
    if (!zCtx) return;
    zCtx.imageSmoothingEnabled = false;
    zCtx.drawImage(
      src,
      Math.max(0, Math.min(src.width - patch, px - Math.floor(patch / 2))),
      Math.max(0, Math.min(src.height - patch, py - Math.floor(patch / 2))),
      patch,
      patch,
      0,
      0,
      126,
      126
    );
    // Center 1px pixel crosshair box
    zCtx.strokeStyle = '#FF2A4B';
    zCtx.lineWidth = 2;
    zCtx.strokeRect(59, 59, 8, 8);

    setLoupe({
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      rgb: { r: d[0], g: d[1], b: d[2] },
      zoomUrl: zoom.toDataURL(),
    });
  };

  const handleLoupeClick = () => {
    if (!loupe) return;
    const { r, g, b } = loupe.rgb;
    setTargetColor({ r, g, b });
    const isNearBlackOrWhite = (r < 48 && g < 48 && b < 48) || (r > 210 && g > 210 && b > 210);
    if (isNearBlackOrWhite) setTolerance(42);
    setFrozenFrame(null);
    setLoupe(null);
    setTimeout(() => testCurrentFrameDetection({ r, g, b }, isNearBlackOrWhite ? 42 : tolerance), 30);
  };

  const testCurrentFrameDetection = (overrideColor?: RgbColor, overrideTol?: number) => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const useColor = overrideColor || targetColor;
    const useTol = overrideTol ?? tolerance;
    const w = 640;
    const h = Math.max(300, Math.round((video.videoHeight / Math.max(1, video.videoWidth)) * w));
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, w, h);
    const rgba = ctx.getImageData(0, 0, w, h).data;

    // 1) Auto-lock real crosshair reticle near viewport center
    const crosshairLock = detectCrosshairCenter(rgba, w, h);

    // 2) Run sub-pixel weighted circular sphere detector
    const spheres = detectSpheresInRgba(rgba, w, h, useColor, useTol, { x: crosshairLock.x, y: crosshairLock.y });
    const ok = spheres.length >= 1 && spheres.length <= 14;

    for (const sp of spheres) {
      ctx.strokeStyle = '#10B981';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, Math.max(9, sp.r + 5), 0, Math.PI * 2);
      ctx.stroke();
    }

    // Draw locked crosshair indicator box (cyan if reticle pixels locked, red fallback if center geometric)
    ctx.strokeStyle = crosshairLock.detected ? '#00F0FF' : '#FF2A4B';
    ctx.lineWidth = 1.8;
    ctx.strokeRect(crosshairLock.x - 10, crosshairLock.y - 10, 20, 20);
    ctx.beginPath();
    ctx.moveTo(crosshairLock.x - 15, crosshairLock.y);
    ctx.lineTo(crosshairLock.x - 5, crosshairLock.y);
    ctx.moveTo(crosshairLock.x + 5, crosshairLock.y);
    ctx.lineTo(crosshairLock.x + 15, crosshairLock.y);
    ctx.moveTo(crosshairLock.x, crosshairLock.y - 15);
    ctx.lineTo(crosshairLock.x, crosshairLock.y - 5);
    ctx.moveTo(crosshairLock.x, crosshairLock.y + 5);
    ctx.lineTo(crosshairLock.x, crosshairLock.y + 15);
    ctx.stroke();

    setPreviewInfo({ dataUrl: c.toDataURL('image/png'), matchedCount: spheres.length, crosshairLock, ok });
  };

  const startAnalyze = async () => {
    const video = videoRef.current;
    if (!video) return;
    setAnalyzing(true);
    setErrorMsg(null);
    setVerifiedResult(null);
    try {
      const hFov = getEffectiveHorizontalFov(profile.game, profile.cs2Stretched);
      const res = await analyzeLocalAimVideo({
        video,
        targetColor,
        colorTolerance: tolerance,
        horizontalFovDeg: hFov,
        maxSeconds,
        onProgress: setProgress,
      });
      if (res.metrics.confidence === 'low') {
        setErrorMsg(res.metrics.rejectReason || '识别置信度不足，拒绝生成报告。');
      } else {
        setVerifiedResult({
          metrics: res.metrics,
          rawSession: res.rawSession,
          telemetry: res.telemetry,
        });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '视频解析失败，请确认格式为标准 MP4 / WebM。');
    } finally {
      setAnalyzing(false);
    }
  };

  const colorHex = `rgb(${targetColor.r}, ${targetColor.g}, ${targetColor.b})`;

  const gripInfo = ergonomicsData.grips.find((g) => g.id === profile.grip);
  const wristLabel =
    profile.wristContact === 'floating'
      ? '悬腕 Floating'
      : profile.wristContact === 'anchored'
      ? '腕根压垫锚定'
      : '轻触滑动';
  const forearmLabel =
    profile.forearmDepth === 'wrist_only'
      ? '仅手腕搭边'
      : profile.forearmDepth === 'full_forearm'
      ? '整条前臂支撑'
      : '半前臂放桌';

  const patchProfile = (patch: Partial<UserProfile>) => {
    const merged = { ...profile, ...patch };
    const nextCm = calcCm360(merged.game, merged.dpi, merged.sens);
    onChangeProfile({ ...merged, cm360: nextCm });
  };

  return (
    <div className="space-y-5">
      {/* Pre-Flight Ergonomics & Grip Gate (Video alone only shows trajectory; diagnosis needs grip/wrist/sens!) */}
      <div
        className={`p-4 rounded-xl border text-xs ${
          profileConfirmed
            ? 'bg-emerald-950/15 border-emerald-500/35'
            : 'bg-amber-950/25 border-amber-500/45'
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 max-w-2xl">
            {profileConfirmed ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <Hand className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            )}
            <div>
              <div className="font-bold text-white flex flex-wrap items-center gap-2">
                <span>
                  {profileConfirmed
                    ? '已核对录屏对应的握姿与灵敏度档案'
                    : '分析录屏前，请先确认你录这条视频时的「握姿与灵敏度」'}
                </span>
                <span className="font-mono-num text-[11px] px-2 py-0.5 rounded bg-black/50 border border-white/10 text-[#00F0FF]">
                  {profile.game === 'cs2' ? 'CS2' : 'VAL'} {profile.dpi}×{profile.sens} ({profile.cm360}cm) ·{' '}
                  {gripInfo?.name || profile.grip} · {wristLabel} · {forearmLabel}
                </span>
              </div>
              <p className="text-zinc-300 mt-1 leading-relaxed">
                {profileConfirmed
                  ? '系统会将下方视频提取的轨迹数据，与这套握姿/手腕支点交叉比对，精准区分灵敏度问题与发力问题。'
                  : '仅凭视频只能算出你是否过冲或发抖；只有结合你录视频时的握姿、手腕是否悬空和真实 cm/360°，报告才不会误诊！'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onGoWizardForVideo}
              className="px-3 py-1.5 rounded-lg bg-[#FF2A4B] hover:bg-[#ff3d5c] text-white font-bold cursor-pointer"
            >
              去 01 选完整 3D 握姿 →
            </button>
            <button
              type="button"
              onClick={() => setQuickEditOpen((v) => !v)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-white/15 bg-black/45 hover:bg-black/70 text-zinc-200 font-semibold cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              {quickEditOpen ? '收起快捷核对' : '在此 5 秒快捷核对'}
            </button>
            {!profileConfirmed && !quickEditOpen && (
              <button
                type="button"
                onClick={onConfirmProfile}
                className="px-3 py-1.5 rounded-lg border border-emerald-400/45 bg-emerald-500/15 text-emerald-300 font-bold cursor-pointer"
              >
                就是当前这套 ✓
              </button>
            )}
          </div>
        </div>

        {quickEditOpen && (
          <div className="mt-4 pt-4 border-t border-white/10 grid grid-cols-2 md:grid-cols-6 gap-2.5 items-end">
            <div>
              <label className="block text-[10px] text-zinc-400 mb-1">游戏</label>
              <select
                value={profile.game}
                onChange={(e) => {
                  const g = e.target.value as GameId;
                  patchProfile({ game: g, sens: g === 'cs2' ? 1.25 : 0.35 });
                }}
                className="w-full bg-black/70 border border-white/15 px-2 py-1.5 text-white rounded"
              >
                <option value="valorant">无畏契约</option>
                <option value="cs2">CS2</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] text-zinc-400 mb-1">DPI / Sens</label>
              <div className="flex gap-1">
                <input
                  type="number"
                  value={profile.dpi}
                  onChange={(e) => patchProfile({ dpi: Math.max(100, Number(e.target.value) || 800) })}
                  className="w-1/2 bg-black/70 border border-white/15 px-1.5 py-1.5 font-mono-num text-white rounded"
                />
                <input
                  type="number"
                  step={0.01}
                  value={profile.sens}
                  onChange={(e) => patchProfile({ sens: Math.max(0.01, Number(e.target.value) || 0.35) })}
                  className="w-1/2 bg-black/70 border border-white/15 px-1.5 py-1.5 font-mono-num text-white rounded"
                />
              </div>
            </div>
            <div>
              <label className="block text-[10px] text-zinc-400 mb-1">握姿流派</label>
              <select
                value={profile.grip}
                onChange={(e) => patchProfile({ grip: e.target.value as GripId })}
                className="w-full bg-black/70 border border-white/15 px-2 py-1.5 text-white rounded"
              >
                {ergonomicsData.grips.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] text-zinc-400 mb-1">手腕接触状态</label>
              <select
                value={profile.wristContact || 'light_glide'}
                onChange={(e) => patchProfile({ wristContact: e.target.value as WristContact })}
                className="w-full bg-black/70 border border-white/15 px-2 py-1.5 text-white rounded"
              >
                <option value="light_glide">轻触滑动</option>
                <option value="anchored">压垫锚定</option>
                <option value="floating">悬腕 Floating</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] text-zinc-400 mb-1">前臂支点 & 桌高</label>
              <div className="flex gap-1">
                <select
                  value={profile.forearmDepth}
                  onChange={(e) => patchProfile({ forearmDepth: e.target.value as ForearmDepth })}
                  className="w-1/2 bg-black/70 border border-white/15 px-1 py-1.5 text-white rounded"
                >
                  <option value="wrist_only">仅腕</option>
                  <option value="mid_forearm">半臂</option>
                  <option value="full_forearm">全臂</option>
                </select>
                <select
                  value={profile.deskErgonomics}
                  onChange={(e) => patchProfile({ deskErgonomics: e.target.value as DeskErgonomics })}
                  className="w-1/2 bg-black/70 border border-white/15 px-1 py-1.5 text-white rounded"
                >
                  <option value="neutral">适中</option>
                  <option value="desk_too_high">偏高</option>
                  <option value="desk_too_low">偏低</option>
                </select>
              </div>
            </div>
            <div>
              <button
                type="button"
                onClick={() => {
                  onConfirmProfile();
                  setQuickEditOpen(false);
                }}
                className="w-full py-1.5 rounded bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-emerald-200 font-bold cursor-pointer"
              >
                保存并确认档案 ✓
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="hud-panel hud-cut-sm p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <Upload className="w-4 h-4 text-[#00F0FF]" />
            Aimlabs / KovaaK&apos;s 30fps 三通道录屏分析（准星锁点 + 全画面光流 + 亚像素微抖）
          </div>
          <span className="text-[11px] font-mono-num text-amber-300 flex items-center gap-1">
            <ShieldAlert className="w-3.5 h-3.5" /> 100% 本地运算 · 低置信度自动拒答
          </span>
        </div>

        <div className="p-3 bg-amber-950/20 border border-amber-500/30 text-xs text-amber-200 mb-4 leading-relaxed">
          <strong>三通道物理追踪：</strong>第一人称 3D 画面中准星锁在屏幕中心，引擎以 <strong>30fps</strong> 同步运行「① 自动锁定真实准星中心 + ② 墙角/天花板/网格<strong>全画面亚像素光流</strong>（移动靶也能剥离准星真实走势与微抖）+ ③ 无纹理纯白墙亚像素多球共识兜底」。
          <span className="text-zinc-300 ml-1">
            （诚实上限：30fps 压缩视频可精准捕捉大中幅抖动、过冲与弧线；极细 1000Hz 生理微颤与 50ms 点击带偏建议以 3D 靶场 Raw Input 复测为准。）
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 space-y-3">
            {!videoUrl ? (
              <label className="h-72 border-2 border-dashed border-white/15 hover:border-[#00F0FF]/60 bg-black/40 flex flex-col items-center justify-center cursor-pointer transition-colors p-6 text-center">
                <Upload className="w-8 h-8 text-[#00F0FF] mb-2" />
                <div className="text-sm font-bold text-white">点击选择本地 MP4 / WebM 练枪录屏</div>
                <div className="text-xs text-zinc-400 mt-1">支持白底黑球、黑底白球、远距微小靶球，自动结合背景光流分析准星走势</div>
                <input type="file" accept="video/mp4,video/webm" onChange={handleFileChange} className="hidden" />
              </label>
            ) : (
              <div className="space-y-2.5">
                {frozenFrame ? (
                  <div className="relative border-2 border-[#00F0FF] bg-black select-none">
                    <img
                      src={frozenFrame}
                      alt="6倍放大镜精准吸色画布"
                      onMouseMove={handleLoupeMove}
                      onMouseLeave={() => setLoupe(null)}
                      onClick={handleLoupeClick}
                      className="w-full max-h-80 object-contain cursor-crosshair"
                    />
                    <div className="absolute top-2 left-2 px-2.5 py-1 bg-black/85 border border-[#00F0FF]/50 text-[11px] text-[#00F0FF] pointer-events-none flex items-center gap-1">
                      <ZoomIn className="w-3.5 h-3.5" /> 6× 放大镜模式：把红框对准远处小球中心点一下即可吸色
                    </div>
                    <button
                      onClick={() => {
                        setFrozenFrame(null);
                        setLoupe(null);
                      }}
                      className="absolute top-2 right-2 px-2 py-1 bg-black/85 border border-white/20 text-[11px] text-zinc-200 cursor-pointer"
                    >
                      退出吸色
                    </button>
                    {loupe && (
                      <div
                        className="absolute pointer-events-none z-20 border-2 border-[#FF2A4B] bg-black shadow-2xl p-1"
                        style={{
                          left: Math.min(loupe.x + 18, 380),
                          top: Math.max(8, loupe.y - 68),
                        }}
                      >
                        <img src={loupe.zoomUrl} alt="6x zoom" className="w-28 h-28 block" />
                        <div className="text-[10px] font-mono-num text-center text-white bg-black/90 py-0.5">
                          RGB({loupe.rgb.r},{loupe.rgb.g},{loupe.rgb.b})
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="relative border border-white/15 bg-black">
                    <video
                      ref={videoRef}
                      src={videoUrl}
                      controls
                      muted
                      playsInline
                      onLoadedMetadata={(e) => setVideoDurationSec(Math.round(e.currentTarget.duration || 0))}
                      className="w-full max-h-80 object-contain"
                    />
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
                  <span className="truncate max-w-xs">已载入：{fileName}</span>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={captureFrameForLoupe}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#FF2A4B]/15 hover:bg-[#FF2A4B]/25 border border-[#FF2A4B]/45 text-[#FF2A4B] font-bold cursor-pointer"
                    >
                      <Pipette className="w-3.5 h-3.5" /> 冻结帧 · 6× 放大镜精准吸色
                    </button>
                    <button
                      onClick={() => testCurrentFrameDetection()}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#00F0FF]/15 border border-[#00F0FF]/40 text-[#00F0FF] font-semibold cursor-pointer"
                    >
                      <ScanEye className="w-3.5 h-3.5" /> 测试当前帧识别
                    </button>
                    <label className="text-zinc-300 hover:text-white underline cursor-pointer">
                      更换视频
                      <input type="file" accept="video/mp4,video/webm" onChange={handleFileChange} className="hidden" />
                    </label>
                  </div>
                </div>

                {previewInfo && (
                  <div className="p-3 bg-black/50 border border-white/15 flex flex-col sm:flex-row gap-3 items-center text-xs">
                    <img src={previewInfo.dataUrl} alt="当前帧目标识别预览" className="w-48 border border-white/20" />
                    <div>
                      <div className={`font-bold ${previewInfo.ok ? 'text-emerald-400' : 'text-[#FF2A4B]'}`}>
                        {previewInfo.ok
                          ? `✅ 精准识别到 ${previewInfo.matchedCount} 颗目标球（绿圈）`
                          : `⚠️ 当前帧识别到 ${previewInfo.matchedCount} 个目标（建议 1~12 颗）`}
                      </div>
                      <div className="text-[11px] font-mono-num text-[#00F0FF] mt-1">
                        {previewInfo.crosshairLock.detected
                          ? `🎯 青框已锁定真实准星中心（偏移 Δx ${previewInfo.crosshairLock.offsetX}px, Δy ${previewInfo.crosshairLock.offsetY}px · ${previewInfo.crosshairLock.pixelCount}px）`
                          : '🎯 未检测到高亮中心点，自动使用画面几何正中心作为准星基准'}
                      </div>
                      <div className="text-zinc-400 mt-1">
                        分析时将以 30fps 结合全画面墙角/网格亚像素光流与准星锁点，完整还原准星真实走线、手部微抖波形与每次拉枪轨迹。
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 7 Target Color Presets + Tolerance */}
          <div className="space-y-3.5 bg-black/40 border border-white/10 p-4 text-xs">
            <div>
              <div className="font-semibold text-white mb-2">目标球颜色预设（共 7 套常用配色）</div>
              <div className="flex items-center gap-2 mb-2.5 p-2 bg-black/50 border border-white/10">
                <div className="w-7 h-7 border border-white/40 shrink-0" style={{ backgroundColor: colorHex }} />
                <div className="font-mono-num text-[11px] text-zinc-200">
                  当前吸色：RGB({targetColor.r}, {targetColor.g}, {targetColor.b})
                </div>
              </div>
              <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
                {PRESET_COLORS.map((p) => (
                  <button
                    key={p.label}
                    onClick={() => {
                      setTargetColor(p.rgb);
                      setTolerance(p.recTolerance);
                    }}
                    className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 border border-white/10 hover:border-[#00F0FF]/50 bg-black/45 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-6 h-5 border border-white/25 flex items-center justify-center shrink-0"
                        style={{ backgroundColor: p.bgHex }}
                        title="背景与目标球对照"
                      >
                        <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: p.ballHex }} />
                      </span>
                      <div className="truncate">
                        <div className="text-zinc-100 font-medium truncate">{p.label}</div>
                        <div className="text-[10px] text-zinc-500">{p.sub}</div>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex justify-between text-zinc-400 mb-1">
                <span>色彩容差（黑/白球建议 22~36）</span>
                <span className="font-mono-num text-white">{tolerance}</span>
              </div>
              <input
                type="range"
                min={16}
                max={85}
                value={tolerance}
                onChange={(e) => setTolerance(Number(e.target.value))}
                className="w-full accent-[#FF2A4B]"
              />
            </div>

            <div>
              <div className="flex justify-between text-zinc-400 mb-1">
                <span>分析时长上限（更长 = 样本更充分）</span>
                <span className="font-mono-num text-[#00F0FF]">{maxSeconds}s</span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { sec: 20, lbl: '20秒(快)' },
                  { sec: 40, lbl: '40秒(推荐)' },
                  { sec: 60, lbl: '60秒(全量)' },
                ].map((opt) => (
                  <button
                    key={opt.sec}
                    type="button"
                    onClick={() => setMaxSeconds(opt.sec)}
                    className={`py-1.5 text-[11px] font-bold border cursor-pointer ${
                      maxSeconds === opt.sec
                        ? 'border-[#00F0FF] bg-[#00F0FF]/15 text-[#00F0FF]'
                        : 'border-white/15 bg-black/45 text-zinc-400'
                    }`}
                  >
                    {opt.lbl}
                  </button>
                ))}
              </div>
              {videoDurationSec > 0 && videoDurationSec < 18 && (
                <div className="text-[10px] text-amber-300 mt-1">
                  当前视频仅 {videoDurationSec} 秒；若想让轨迹拟合更准，建议录 30~60 秒连续练枪片段！
                </div>
              )}
            </div>

            <button
              disabled={!videoUrl || analyzing}
              onClick={startAnalyze}
              className="w-full py-2.5 bg-[#FF2A4B] hover:bg-[#ff3d5c] disabled:opacity-40 text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              {analyzing
                ? `30fps 光流 + 准星追踪中 ${progress?.progressPct ?? 0}%...`
                : profileConfirmed
                ? '开始 30fps 准星走势 + 光流微抖分析'
                : '按上方握姿档案开始分析'}
            </button>
            {!profileConfirmed && (
              <div className="text-[10px] text-amber-300/90 text-center">
                提示：建议先在顶部确认你录屏时的握姿与灵敏度，报告才更准
              </div>
            )}

            {progress && (
              <div className="space-y-1">
                <div className="h-1.5 bg-zinc-800 overflow-hidden">
                  <div className="h-full bg-[#00F0FF] transition-all" style={{ width: `${progress.progressPct}%` }} />
                </div>
                <div className="text-[11px] font-mono-num text-zinc-400">
                  已处理 {progress.processedFrames} 帧 (30fps) · 命中 {Math.round(progress.confidenceRatio * 100)}% · 光流锚点 {progress.flowAnchors} 个 · 捕获击杀 {progress.killsDetected} 次
                </div>
              </div>
            )}
          </div>
        </div>

        {errorMsg && (
          <div className="mt-4 p-3.5 bg-[#FF2A4B]/15 border border-[#FF2A4B]/45 text-xs text-red-200 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-[#FF2A4B] shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-[#FF2A4B] mb-0.5">拒答保护已触发</div>
              <div>{errorMsg}</div>
            </div>
          </div>
        )}

        {/* Crosshair Trajectory & 30fps High-Frequency Jitter Verification Panel */}
        {verifiedResult && (
          <div className="mt-5 pt-5 border-t border-white/10 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-sm font-extrabold text-white flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  准星真实走势 & 30fps 微抖波形提取完成（验真视图）
                </div>
                <div className="text-[11px] text-zinc-400 mt-0.5 font-mono-num">
                  主导通道：
                  <span className="text-[#00F0FF] font-bold ml-1">
                    {verifiedResult.telemetry.dominantChannel === 'optical_flow_tracking'
                      ? '全画面光流独立跟枪通道'
                      : verifiedResult.telemetry.dominantChannel === 'optical_flow_fused'
                      ? '3D 场景光流 + 亚像素多球双通道融合'
                      : '纯白无纹理墙 · 亚像素加权多球共识'}
                  </span>
                  {' · '}光流覆盖 {verifiedResult.telemetry.opticalFlowCoveragePct}%（均 {verifiedResult.telemetry.avgFlowAnchors} 锚点）
                  {' · '}高频抖动 RMS {verifiedResult.telemetry.microJitterRmsDeg}°
                  {' · '}峰值角速度 {verifiedResult.telemetry.peakSpeedDegPerSec}°/s
                </div>
              </div>
              <button
                type="button"
                onClick={() => onComplete(verifiedResult.metrics, verifiedResult.rawSession)}
                className="px-5 py-2.5 rounded-lg bg-[#FF2A4B] hover:bg-[#ff3d5c] text-white text-xs font-black cursor-pointer shadow-lg shadow-[#FF2A4B]/20"
              >
                验真无误，生成白话诊断报告 + 轨迹回放 →
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <CrosshairPathPreviewSvg points={verifiedResult.telemetry.pathPoints} />
              <JitterWavePreviewSvg points={verifiedResult.telemetry.pathPoints} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

const CrosshairPathPreviewSvg: React.FC<{
  points: CrosshairTelemetrySummary['pathPoints'];
}> = ({ points }) => {
  if (points.length < 2) return null;
  const w = 440;
  const h = 190;
  const pad = 18;
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const span = Math.max(2, maxX - minX, maxY - minY);
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;
  const scale = Math.min((w - pad * 2) / span, (h - pad * 2) / span);
  const mapX = (x: number) => w / 2 + (x - midX) * scale;
  const mapY = (y: number) => h / 2 + (y - midY) * scale;
  const pathD = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${mapX(p.x).toFixed(1)} ${mapY(p.y).toFixed(1)}`).join(' ');
  const kills = points.filter((p) => p.isKill);

  return (
    <div className="p-3 rounded-lg bg-black/55 border border-white/10">
      <div className="flex items-center justify-between text-[11px] mb-1.5">
        <span className="font-bold text-white">重建的连续准星 2D 空间走势（°视角坐标）</span>
        <span className="text-zinc-400">
          <span className="text-[#00F0FF]">— 准星路径</span> · <span className="text-emerald-400">● 击杀停顿点 ({kills.length})</span>
        </span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-44 bg-[#07080B] border border-white/5 rounded">
        <path d={pathD} fill="none" stroke="#00F0FF" strokeWidth="1.6" strokeOpacity="0.85" />
        {kills.map((k, idx) => (
          <circle key={idx} cx={mapX(k.x)} cy={mapY(k.y)} r="3.8" fill="#10B981" stroke="#06070A" strokeWidth="1.2" />
        ))}
      </svg>
    </div>
  );
};

const JitterWavePreviewSvg: React.FC<{
  points: CrosshairTelemetrySummary['pathPoints'];
}> = ({ points }) => {
  if (points.length < 3) return null;
  const w = 440;
  const h = 190;
  const pad = 18;
  const maxSpd = Math.max(30, ...points.map((p) => p.speed));
  const maxJit = Math.max(0.3, ...points.map((p) => p.jitter));
  const stepX = (w - pad * 2) / Math.max(1, points.length - 1);

  const speedPath = points
    .map((p, i) => {
      const x = pad + i * stepX;
      const y = h - pad - (p.speed / maxSpd) * (h - pad * 2);
      return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');

  const jitterPath = points
    .map((p, i) => {
      const x = pad + i * stepX;
      const y = h - pad - (Math.min(maxJit, p.jitter) / maxJit) * (h - pad * 2) * 0.72;
      return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <div className="p-3 rounded-lg bg-black/55 border border-white/10">
      <div className="flex items-center justify-between text-[11px] mb-1.5">
        <span className="font-bold text-white">30fps 准星速度 v(t) & 高频手抖残差波形</span>
        <span className="text-zinc-400">
          <span className="text-[#00F0FF]">— 速度</span> · <span className="text-[#FF2A4B]">— 二阶微抖</span>
        </span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-44 bg-[#07080B] border border-white/5 rounded">
        <line x1={pad} y1={h - pad} x2={w - pad} y2={h - pad} stroke="rgba(255,255,255,0.12)" />
        <path d={speedPath} fill="none" stroke="#00F0FF" strokeWidth="1.5" strokeOpacity="0.8" />
        <path d={jitterPath} fill="none" stroke="#FF2A4B" strokeWidth="1.4" strokeOpacity="0.9" />
      </svg>
    </div>
  );
};
