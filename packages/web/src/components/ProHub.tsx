import React, { useMemo, useState } from 'react';
import { ArrowRightLeft, ExternalLink, Filter, Info, Sparkles } from 'lucide-react';
import { convertSensitivity, type GameId, type ProPlayer, type UserProfile } from '@demon-aim/core';
import prosData from '@data/pros/pros.json';
import benchmarksData from '@data/pros/benchmarks.json';

interface Props {
  profile: UserProfile;
  onApplyProfileSens: (game: GameId, dpi: number, sens: number, cm360: number) => void;
}

const pros = prosData as ProPlayer[];

export const ProHub: React.FC<Props> = ({ profile, onApplyProfileSens }) => {
  const [filterGame, setFilterGame] = useState<'all' | GameId>(profile.game);
  const [filterRegion, setFilterRegion] = useState<'all' | 'CN' | 'INTL'>('all');
  const [filterIdentity, setFilterIdentity] = useState<'all' | 'pro' | 'streamer'>('all');
  const [search, setSearch] = useState('');

  // Converter state
  const [fromGame, setFromGame] = useState<GameId>(profile.game);
  const [srcDpi, setSrcDpi] = useState<number>(profile.dpi);
  const [srcSens, setSrcSens] = useState<number>(profile.sens);
  const [dstDpi, setDstDpi] = useState<number>(profile.dpi);

  const toGame: GameId = fromGame === 'cs2' ? 'valorant' : 'cs2';
  const conv = useMemo(
    () => convertSensitivity(fromGame, toGame, srcDpi, srcSens, dstDpi),
    [fromGame, toGame, srcDpi, srcSens, dstDpi]
  );

  const filtered = useMemo(() => {
    return pros
      .filter((p) => (filterGame === 'all' ? true : p.game === filterGame))
      .filter((p) => (filterRegion === 'all' ? true : p.region === filterRegion))
      .filter((p) => {
        if (filterIdentity === 'all') return true;
        return filterIdentity === 'streamer' ? p.role === 'streamer' : p.role !== 'streamer';
      })
      .filter((p) => {
        if (!search.trim()) return true;
        const q = search.toLowerCase();
        const raw = search.trim();
        return (
          p.name.toLowerCase().includes(q) ||
          (p.cnName && p.cnName.includes(raw)) ||
          p.roleLabel.includes(raw) ||
          p.styleNote.includes(raw) ||
          gripLabel(p.grip).includes(raw)
        );
      })
      .sort((a, b) => a.cm360 - b.cm360);
  }, [filterGame, filterRegion, filterIdentity, search]);

  const activeBench =
    filterGame === 'valorant' ? benchmarksData.games.valorant : benchmarksData.games.cs2;

  return (
    <div className="space-y-6">
      {/* CS2 <-> Valorant Exact Converter */}
      <div className="hud-panel-red hud-cut p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <ArrowRightLeft className="w-5 h-5 text-[#FF2A4B]" />
            <h2 className="text-base font-bold text-white">CS2 ⇄ 无畏契约 精确物理换算器（Yaw 0.022 / 0.07）</h2>
          </div>
          <span className="text-[11px] font-mono-num text-zinc-400">
            公式: cm/360° = 914.4 ÷ (DPI × Sens × Yaw)
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-5 gap-3 items-end">
          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">源游戏</label>
            <select
              value={fromGame}
              onChange={(e) => {
                const g = e.target.value as GameId;
                setFromGame(g);
                setSrcSens(g === 'cs2' ? 1.25 : 0.35);
              }}
              className="w-full bg-black/60 border border-white/15 px-3 py-2 text-sm text-white"
            >
              <option value="cs2">CS2 (Yaw 0.022)</option>
              <option value="valorant">无畏契约 (Yaw 0.07)</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">源 DPI</label>
            <input
              type="number"
              min={100}
              max={6400}
              step={100}
              value={srcDpi}
              onChange={(e) => {
                const v = Number(e.target.value) || 800;
                setSrcDpi(v);
                setDstDpi(v);
              }}
              className="w-full bg-black/60 border border-white/15 px-3 py-2 text-sm font-mono-num text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">源游戏内灵敏度</label>
            <input
              type="number"
              min={0.01}
              max={15}
              step={0.01}
              value={srcSens}
              onChange={(e) => setSrcSens(Number(e.target.value) || 0.1)}
              className="w-full bg-black/60 border border-white/15 px-3 py-2 text-sm font-mono-num text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">目标 DPI</label>
            <input
              type="number"
              min={100}
              max={6400}
              step={100}
              value={dstDpi}
              onChange={(e) => setDstDpi(Number(e.target.value) || 800)}
              className="w-full bg-black/60 border border-white/15 px-3 py-2 text-sm font-mono-num text-white"
            />
          </div>
          <button
            onClick={() => onApplyProfileSens(fromGame, srcDpi, srcSens, conv.cm360)}
            className="px-4 py-2 bg-[#FF2A4B] hover:bg-[#ff3d5c] text-white text-xs font-bold tracking-wider cursor-pointer transition-colors"
          >
            设为我的测试灵敏度
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-4 pt-4 border-t border-white/10">
          <div className="bg-black/40 p-3 border border-white/10">
            <div className="text-[11px] text-zinc-400">统一物理距离（cm/360°）</div>
            <div className="text-2xl font-black font-mono-num text-[#00F0FF] mt-0.5">
              {conv.cm360} <span className="text-xs font-normal text-zinc-400">cm</span>
            </div>
            <div className="text-[11px] text-zinc-500 mt-0.5">
              转身 90° 需移动约 {(conv.cm360 / 4).toFixed(1)} cm
            </div>
          </div>
          <div className="bg-black/40 p-3 border border-white/10">
            <div className="text-[11px] text-zinc-400">
              等效 {toGame === 'cs2' ? 'CS2' : '无畏契约'} 灵敏度（@{dstDpi} DPI）
            </div>
            <div className="text-2xl font-black font-mono-num text-[#FF2A4B] mt-0.5">
              {conv.targetSens}
            </div>
            <div className="text-[11px] text-zinc-500 mt-0.5">
              等效 eDPI: {conv.targetEdpi}（跨游戏请优先比 cm/360°）
            </div>
          </div>
          <div className="bg-black/40 p-3 border border-white/10 text-[11px] text-zinc-300 leading-relaxed">
            <div className="text-amber-300 font-semibold mb-1">视角投影差异提醒</div>
            同样偏离中心 10°（1920px 屏宽）：CS2 原生 16:9 约 127px、CS2 4:3 拉伸约 169px（横向视觉速度约 4/3 倍）、无畏契约锁定 103° 约 135px。
          </div>
        </div>
      </div>

      {/* Statistical Reference Bands */}
      <div className="hud-panel hud-cut-sm p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <Sparkles className="w-4 h-4 text-[#00F0FF]" />
            {filterGame === 'valorant' ? '无畏契约（20 人样本）' : 'CS2（20 人样本）'} 统计学参考带（P25 ~ P75）
          </div>
          <span className="text-[11px] text-zinc-400">
            数据快照：{benchmarksData.snapshotDate}（仅作分布区间参考，绝非唯一标准）
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          {filterGame === 'valorant' ? (
            <>
              <BandCard title="全部样本 (20人)" band={benchmarksData.games.valorant.all} userCm={profile.cm360} />
              <BandCard title="决斗位 (10人)" band={benchmarksData.games.valorant.duelist} userCm={profile.cm360} accent="red" />
              <BandCard title="哨位 / 控场 / 先锋 (10人)" band={benchmarksData.games.valorant.nonDuelist} userCm={profile.cm360} accent="cyan" />
            </>
          ) : (
            <>
              <BandCard title="全部样本 (20人)" band={benchmarksData.games.cs2.all} userCm={profile.cm360} />
              <BandCard title="步枪 / 突破 / 指挥 (13人)" band={benchmarksData.games.cs2.rifler} userCm={profile.cm360} accent="red" />
              <BandCard title="狙击手 (7人)" band={benchmarksData.games.cs2.awper} userCm={profile.cm360} accent="cyan" />
            </>
          )}
        </div>
        <p className="text-[11px] text-zinc-500 mt-3 flex items-start gap-1.5">
          <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-zinc-400" />
          <span>
            {benchmarksData.note} 你的当前配置为 <strong className="text-white font-mono-num">{profile.cm360} cm/360°</strong>（当前游戏基准中位数 {activeBench.all.median} cm）。
          </span>
        </p>
      </div>

      {/* Pro Players Table / Cards */}
      <div className="hud-panel hud-cut-sm p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-[#FF2A4B]" />
            <h3 className="text-sm font-bold text-white">国内外职业选手 & 大主播参数库（共 {filtered.length} 位）</h3>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {(['all', 'pro', 'streamer'] as const).map((idType) => (
              <button
                key={idType}
                onClick={() => setFilterIdentity(idType)}
                className={`px-2.5 py-1.5 border cursor-pointer ${
                  filterIdentity === idType
                    ? 'border-violet-400 bg-violet-500/20 text-violet-200'
                    : 'border-white/10 text-zinc-400 hover:text-white'
                }`}
              >
                {idType === 'all' ? '全部身份' : idType === 'pro' ? '职业选手' : '人气主播'}
              </button>
            ))}
            {(['all', 'cs2', 'valorant'] as const).map((g) => (
              <button
                key={g}
                onClick={() => setFilterGame(g)}
                className={`px-3 py-1.5 border cursor-pointer ${
                  filterGame === g
                    ? 'border-[#FF2A4B] bg-[#FF2A4B]/20 text-white'
                    : 'border-white/10 text-zinc-400 hover:text-white'
                }`}
              >
                {g === 'all' ? '全部游戏' : g === 'cs2' ? 'CS2' : '无畏契约'}
              </button>
            ))}
            {(['all', 'CN', 'INTL'] as const).map((r) => (
              <button
                key={r}
                onClick={() => setFilterRegion(r)}
                className={`px-2.5 py-1.5 border cursor-pointer ${
                  filterRegion === r
                    ? 'border-[#00F0FF] bg-[#00F0FF]/15 text-[#00F0FF]'
                    : 'border-white/10 text-zinc-400 hover:text-white'
                }`}
              >
                {r === 'all' ? '全赛区' : r === 'CN' ? 'CN 国内' : '海外'}
              </button>
            ))}
            <input
              type="text"
              placeholder="搜选手 / 主播 / 握姿..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="bg-black/60 border border-white/15 px-3 py-1.5 text-xs text-white placeholder:text-zinc-500 w-44"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {filtered.map((p) => (
            <div
              key={p.id}
              className={`p-3.5 border transition-colors ${
                p.isOutlier
                  ? 'border-amber-500/40 bg-amber-950/10'
                  : 'border-white/10 bg-black/35 hover:border-white/25'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-white text-sm">{p.name}</span>
                    {p.cnName && <span className="text-xs text-zinc-400">{p.cnName}</span>}
                    <span
                      className={`text-[10px] px-1.5 py-0.5 font-mono-num ${
                        p.game === 'cs2'
                          ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                          : 'bg-[#FF2A4B]/15 text-[#FF2A4B] border border-[#FF2A4B]/30'
                      }`}
                    >
                      {p.game === 'cs2' ? 'CS2' : 'VAL'}
                    </span>
                    <span className="text-[10px] px-1.5 py-0.5 bg-white/5 text-zinc-300">{p.region}</span>
                    {p.role === 'streamer' && (
                      <span className="text-[10px] px-1.5 py-0.5 bg-violet-500/20 text-violet-300 border border-violet-500/35">
                        主播
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-zinc-400 mt-0.5">{p.roleLabel} · {p.styleNote}</div>
                </div>
                <div className="text-right">
                  <div className="text-lg font-black font-mono-num text-[#00F0FF]">{p.cm360}</div>
                  <div className="text-[10px] text-zinc-500 font-mono-num">cm/360°</div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 mt-3 pt-2.5 border-t border-white/10 text-[11px] font-mono-num">
                <div>
                  <span className="text-zinc-500 block">DPI × Sens</span>
                  <span className="text-zinc-200">{p.dpi} × {p.sens}</span>
                </div>
                <div>
                  <span className="text-zinc-500 block">公开握姿参考</span>
                  <span className="text-zinc-200">
                    {gripLabel(p.grip)}
                    <span className="text-[9px] text-zinc-500 ml-1">
                      {p.gripConfidence === 'public_visual' ? '影像' : '待核'}
                    </span>
                  </span>
                </div>
                <div>
                  <span className="text-zinc-500 block">发力分析</span>
                  <span className={p.aimingStyleConfidence === 'public_analysis' ? 'text-emerald-400' : 'text-zinc-500'}>
                    {p.aimingStyleConfidence === 'public_analysis' ? styleLabel(p.aimingStyle) : '未核实'}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 mt-2.5 pt-2 border-t border-white/5 text-[10px] text-zinc-500">
                <span className="truncate">
                  {p.isOutlier ? `⚡ ${p.outlierLabel}` : p.displayAspectNote} · {p.snapshotDate}
                </span>
                <div className="flex items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onApplyProfileSens(p.game, p.dpi, p.sens, p.cm360)}
                    className="text-[#00F0FF] hover:text-white cursor-pointer font-semibold"
                    title="直接将此参数载入 3D 靶场试手感"
                  >
                    试用
                  </button>
                  <a
                    href={`https://github.com/Antigone132/demon-aim/issues/new?template=pro-data-correction.md&title=${encodeURIComponent(`[参数纠错] ${p.name}`)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-0.5 text-zinc-400 hover:text-[#00F0FF]"
                    title="参数过时或有更准确握姿影像？欢迎去 GitHub 提交纠错"
                  >
                    纠错 <ExternalLink className="w-2.5 h-2.5" />
                  </a>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

const BandCard: React.FC<{
  title: string;
  band: { min: number; p25: number; median: number; p75: number; max: number };
  userCm: number;
  accent?: 'red' | 'cyan';
}> = ({ title, band, userCm, accent }) => {
  const inBand = userCm >= band.p25 && userCm <= band.p75;
  return (
    <div className="bg-black/45 border border-white/10 p-3">
      <div className="flex items-center justify-between mb-1.5">
        <span className="font-semibold text-zinc-200">{title}</span>
        <span className={`text-[10px] px-1.5 py-0.5 ${inBand ? 'bg-emerald-500/20 text-emerald-300' : 'bg-zinc-800 text-zinc-400'}`}>
          {inBand ? '你在主流带内' : userCm < band.p25 ? '偏快于主流带' : '偏慢于主流带'}
        </span>
      </div>
      <div className="flex items-baseline gap-2 font-mono-num">
        <span className={`text-lg font-black ${accent === 'red' ? 'text-[#FF2A4B]' : accent === 'cyan' ? 'text-[#00F0FF]' : 'text-white'}`}>
          {band.p25} ~ {band.p75}
        </span>
        <span className="text-[11px] text-zinc-400">cm (中位 {band.median})</span>
      </div>
      <div className="text-[10px] text-zinc-500 font-mono-num mt-1">
        样本极值：{band.min} cm — {band.max} cm
      </div>
    </div>
  );
};

function gripLabel(g: string): string {
  const m: Record<string, string> = {
    palm: '标准趴握',
    claw: '经典抓握',
    relaxed_claw: '放松抓握',
    aggressive_claw: '激进高弓爪',
    fingertip: '纯指握',
    pincer_claw: '钳形捏握',
    knuckle_claw: '指节卡掌爪',
    forward_claw: '前倾指尖爪',
    tilted_hybrid: '歪鼠斜握',
    grip_131: '标准1-3-1',
    grip_131_variant: '异形1-3-1(滚轮后)',
    custom_hybrid: '自定义混合',
    dynamic_hybrid: '动态混合',
  };
  return m[g] || g;
}

function styleLabel(s: string): string {
  const m: Record<string, string> = { arm: '偏大臂', wrist: '偏腕指', hybrid: '臂腕混合', unverified: '未核实' };
  return m[s] || s;
}
