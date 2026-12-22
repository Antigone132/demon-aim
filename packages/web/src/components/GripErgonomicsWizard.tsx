import React, { useState } from 'react';
import {
  Hand,
  AlertTriangle,
  CheckCircle2,
  BookOpen,
  Move,
  Maximize2,
  Bot,
  Copy,
  Check,
  Sparkles,
} from 'lucide-react';
import type {
  DeskErgonomics,
  FingerLayout,
  ForearmDepth,
  GameId,
  GripId,
  HandSize,
  MouseFeel,
  PalmGap,
  RolePref,
  UserProfile,
  WristContact,
} from '@demon-aim/core';
import { calcCm360 } from '@demon-aim/core';
import ergonomicsData from '@data/theory/ergonomics.json';
import { Grip131Diagram } from './GripDiagrams';
import { DetailModal } from './DetailModal';
import { callByokCoach } from '../lib/byok';
import type { ByokConfig } from '../lib/storage';

const GRIP_DEEP_DIVE: Record<
  string,
  { biomechanics: string; idealFor: string; microTip: string }
> = {
  palm: {
    biomechanics:
      '全掌与鼠背大面积接触提供了最高的接触面积与方向稳定性，整条手臂与手掌形成刚性整体，大臂平拉扫点时极少出现鼠标歪斜或高频抖动。代价是掌心下方没有空隙，食指与中指向掌心方向回缩的物理行程被压到最低。',
    idealFor: '偏爱 45~65 cm/360° 中低敏、注重爆头线水平纪律、打长局怕手酸的玩家（常见于 CS2 步枪/架点自由人）。',
    microTip: '不必强改握姿！遇到高低差或上下微调卡顿时，只需放松肘部让前臂前后送出，或把掌根往后微撤 5mm 留出一丁点微调呼吸感。',
  },
  claw: {
    biomechanics:
      '食指与中指在近端指间关节明显弓起，指尖几乎垂直于左右按键，缩短了点击力臂、触发响应更快；掌根轻顶鼠尾形成急停锚点，中掌留空让手指在刹车后仍有小幅前后收口空间。',
    idealFor: 'CS2 与无畏契约全位置泛用，中敏（38~52 cm/360°）臂腕混合流最经典的平衡选择。',
    microTip: '最容易踩的坑是“后掌顶死 + 无名指死夹”同时发力变成静态死捏——保持弓度但把两侧夹力降到三成，轨迹会瞬间变丝滑。',
  },
  relaxed_claw: {
    biomechanics:
      '指节弯曲更柔和，掌根以极轻压力轻靠鼠尾，在稳定锚点与指尖灵活度之间取得极佳折中。抬鼠复位自然，动态张力切换门槛低。',
    idealFor: '绝大多数新手进阶与中阶玩家，尤其是想从趴握过渡到更强微调能力但又不想牺牲稳定性的玩家。',
    microTip: '注意每次抬鼠重新落手时的掌根轻重保持一致，防止落鼠后第一枪拉歪。',
  },
  aggressive_claw: {
    biomechanics:
      '食中指极度高耸弓起（类似圈内常说的「龙抓手」变体），掌根后撤锁尾、中掌大幅架空。垂直指尖点按爆发力极强，且指尖向后回勾的纵向微调行程非常可观，在近中距急停甩枪时压迫感十足。',
    idealFor: '爆发力强、喜欢激进破点或高频急停点射的玩家。',
    microTip: '高弓姿态极易在不知不觉中让手背伸肌全程紧绷导致心电图式细抖；务必练“移动途中松手、落点刹停瞬间加力”，回合间隙彻底甩腕放松。',
  },
  fingertip: {
    biomechanics:
      '手掌完全脱离鼠背悬空，鼠标只受五指指尖操控，拥有所有握姿中最大的前后伸缩与毫米级微调自由度，面对极小头位或突发垂直位移极其灵活。',
    idealFor: '中高敏（28~44 cm/360°）、手指独立控制力强、追求极限微调自由度的玩家。',
    microTip: '因为失去了掌根天然阻尼，按左键瞬间极易带偏鼠头！建议用「只移不点 vs 移到再点」对比检查点击带偏角（Click Drift）。',
  },
  pincer_claw: {
    biomechanics:
      '中掌悬空，仅靠大拇指根部外侧或小指下方局部掌垫轻触鼠尾一角，两侧指尖相对捏持。既有局部支点辅助大拉急停，又几乎完整保留了指握的前后纵向微调空间。',
    idealFor: '觉得纯指握太飘刹不住、又觉得传统抓握掌心太顶手的进阶玩家。',
    microTip: '左右两侧捏力务必对称，否则容易在急停瞬间让鼠标发生微小自转偏移。',
  },
  tilted_hybrid: {
    biomechanics:
      '鼠标相对前臂内旋 15°~30° 斜放，大拇指前探、小指侧后收。这种斜角顺应了手腕尺侧外旋的自然生理弧度，让横向爆发甩枪极为顺手。',
    idealFor: '天生自然习惯斜握、用起来已经非常跟手的玩家（切勿盲目硬学）。',
    microTip: '因为鼠标传感器坐标系本身是歪的，大跨度横拉容易自带固定斜率偏移；在 60 秒测试里盯着「轨迹弧度偏移」校验即可。',
  },
  grip_131: {
    biomechanics:
      '标准 1-3-1：拇指扶左、小指稳右，食指左键、中指自然搭在滚轮上、无名指按右键。顶部三指对称铺开，滚轮跳/切枪零移指延迟，点击反馈独立且对称。',
    idealFor: 'CS2 高频滚轮跳/快速切枪玩家，或喜欢三指顶置对称手感、手宽适配对称鼠的玩家。',
    microTip: '中指搭在滚轮上时几乎不向下稳压鼠身，紧张甩枪时最怕误触滚轮跳起；右侧只剩单小指防滑，向右急停时切忌死掐侧裙。',
  },
  grip_131_variant: {
    biomechanics:
      '异形 1-3-1（中指滚轮后中轴锚定，如 florescent 型）：食指左键、无名指右键，但中指明显回缩按在滚轮后方鼠背正中线上。它就像一颗「正中定心钉」：既彻底杜绝误触滚轮，又能从重心正上方抵消食指点左键产生的左偏滚转力矩，并用人类最长的中指提供近乎无旋转的直线前后微调。',
    idealFor: '追求极低点击带偏、喜欢中轴稳压并常配合轻悬腕/高机动跟枪的进阶玩家。',
    microTip: '解剖学上中指与无名指存在腱间联合，初学容易觉得无名指按右键发涩；配合悬腕使用时对肩臂耐力要求较高，务必循序渐进。',
  },
  knuckle_claw: {
    biomechanics:
      '掌根基本悬空，仅靠食中指根部下方（掌指关节横纹）单点轻卡鼠标最高背峰。它把支点往前移到了指根，既给了比纯指握更稳的急停卡点，又保留了手掌下方的巨大回缩空间。',
    idealFor: '现代轻量化对称鼠标玩家、想从标准抓握升级纵向微调行程的中高阶玩家。',
    microTip: '卡点靠前时切忌向下死压（容易把鼠尾压翘或让指根酸胀），保持“似搭非搭”的轻接触即可。',
  },
  forward_claw: {
    biomechanics:
      '手指偏前延伸至左右按键靠前位置并轻微弓起，后掌虚靠或轻擦鼠尾。按键杠杆力臂长、点击非常轻快省力，横向手腕摆动直观。',
    idealFor: '中小手配偏长鼠标、或习惯轻快点击与高频横拉架点的玩家。',
    microTip: '因为指尖偏前，向后回缩的微调行程偏短，遇近点高低差或向下压枪时要主动让前臂配合微退。',
  },
  custom_hybrid: {
    biomechanics:
      '真实 FPS 高手里有大量无法塞进单一模板的独特握姿（如 2-2-2 多指特异排布、无名指半搭右键边缘、小指拖垫当刹车、或按远近战动态切换）。只要不痛、左右力矩对称且可稳定重复，就是好握姿。',
    idealFor: '已经形成独特自然手感、不想被标准模板硬框死的玩家。',
    microTip: '把你的具体手指落点和手腕悬空状态写在下方，一键复制发给 AI（可顺手配一张俯视+侧视拍手照）做专属生物力学评估！',
  },
};

const FINGER_LAYOUT_OPTIONS: { id: FingerLayout; label: string; desc: string }[] = [
  { id: '1-2-2', label: '1-2-2 标准', desc: '拇左 · 食左中右 · 无名小指右' },
  { id: '1-3-1_wheel', label: '1-3-1 正常(滚轮)', desc: '食左 · 中指放滚轮上 · 无名右' },
  { id: '1-3-1_behind', label: '1-3-1 异形(滚轮后)', desc: '食左 · 中指收滚轮后中轴 · 无名右' },
  { id: '1-2-2_ring_edge', label: '1-2.5-1.5 搭边', desc: '无名指半搭右键边缘辅助稳压' },
  { id: '2-2-2_multi', label: '2-2-2 / 多指特异', desc: '双指分控/多侧键/特殊自定义排布' },
  { id: '1-1-3', label: '1-1-3 右侧三指', desc: '右侧三指强锚定/特殊偏心握' },
  { id: 'dynamic', label: '实战动态切换', desc: '架点/扫射/大拉时会自然微调手指' },
];

const QUICK_GRIP_CHIPS = [
  '2-2-2 多指排布',
  '中指在滚轮后方鼠背',
  '无名指搭右键边缘',
  '小指拖在鼠标垫上当刹车',
  '手腕完全悬空',
  '腕根压死鼠标垫',
  '鼠标向左/右歪斜约 15°',
  '掌根顶死鼠尾',
  '大拇指很靠前捏侧裙',
];

const CM_QUICK_PRESETS = [30, 38, 45, 52, 60, 70];

interface Props {
  profile: UserProfile;
  onChange: (next: UserProfile) => void;
  byokConfig?: ByokConfig;
  onOpenByokSettings?: () => void;
  onNextToTest: () => void;
  nextButtonLabel?: string;
}

export const GripErgonomicsWizard: React.FC<Props> = ({
  profile,
  onChange,
  byokConfig,
  onOpenByokSettings,
  onNextToTest,
  nextButtonLabel = '保存档案 → 进入 3D 轨迹测试',
}) => {
  const [inspectGripId, setInspectGripId] = useState<string | null>(null);
  const [inspectPitfallIdx, setInspectPitfallIdx] = useState<number | null>(null);
  const [showWristModal, setShowWristModal] = useState<boolean>(false);
  const [copiedAiPrompt, setCopiedAiPrompt] = useState<boolean>(false);
  const [aiGripLoading, setAiGripLoading] = useState<boolean>(false);
  const [aiGripReply, setAiGripReply] = useState<string | null>(null);
  const [aiGripError, setAiGripError] = useState<string | null>(null);
  const [palmTouchQ, setPalmTouchQ] = useState<'full' | 'heel' | 'knuckle' | 'none'>('heel');
  const [fingerArchQ, setFingerArchQ] = useState<'flat' | 'relaxed' | 'high_arch' | 'tilted'>('relaxed');
  const [autoMatchedMsg, setAutoMatchedMsg] = useState<string | null>(null);

  // Smart Auto-Grip Matcher: derives the closest 3D grip card from Finger Layout + Palm Contact + Finger Arch/Tilt!
  const autoMatchGripFromTraits = (
    layout: FingerLayout,
    palmTouch: 'full' | 'heel' | 'knuckle' | 'none',
    arch: 'flat' | 'relaxed' | 'high_arch' | 'tilted'
  ) => {
    let matched: GripId = 'relaxed_claw';
    let palmGap: PalmGap = palmTouch === 'full' ? 'locked' : palmTouch === 'none' ? 'open' : 'medium';
    let reason = '';

    if (layout === '2-2-2_multi' || layout === '1-1-3' || layout === 'dynamic') {
      matched = 'custom_hybrid';
      reason = '检测到特殊多指/动态切换排布，已自动选中「特殊 / 自定义握姿」（支持下方一键问 AI）';
    } else if (layout === '1-3-1_wheel') {
      matched = 'grip_131';
      reason = '按「1-3-1 中指置滚轮」已自动匹配：标准 1-3-1 三指握';
    } else if (layout === '1-3-1_behind') {
      matched = 'grip_131_variant';
      reason = '按「1-3-1 中指收滚轮后」已自动匹配：异形 1-3-1 滚轮后锚定';
    } else if (arch === 'tilted') {
      matched = 'tilted_hybrid';
      reason = '按「鼠标斜角歪握」已自动匹配：歪鼠斜握';
    } else if (palmTouch === 'none') {
      matched = arch === 'high_arch' ? 'pincer_claw' : 'fingertip';
      reason = matched === 'fingertip' ? '按「掌心全悬空」已自动匹配：纯指握' : '按「掌心悬空 + 高弓捏持」已自动匹配：钳形捏握';
    } else if (palmTouch === 'full') {
      matched = arch === 'flat' ? 'palm' : 'relaxed_claw';
      reason = matched === 'palm' ? '按「全掌贴实 + 手指平铺」已自动匹配：标准趴握' : '按「全掌轻贴 + 微弯」已自动匹配：放松抓握';
    } else if (palmTouch === 'knuckle') {
      matched = arch === 'high_arch' ? 'pincer_claw' : 'knuckle_claw';
      reason = matched === 'knuckle_claw' ? '按「仅指根骨点轻卡」已自动匹配：指节卡掌抓握' : '按「指根轻卡 + 高弓」已自动匹配：钳形捏握';
    } else {
      // palmTouch === 'heel'
      if (arch === 'high_arch') {
        matched = 'aggressive_claw';
        reason = '按「掌根靠尾 + 指节高耸弓起」已自动匹配：激进高弓爪（龙抓手类）';
      } else if (arch === 'flat') {
        matched = 'forward_claw';
        reason = '按「掌根轻靠 + 手指偏前平铺」已自动匹配：前倾指尖爪';
      } else {
        matched = layout === '1-2-2_ring_edge' ? 'claw' : 'relaxed_claw';
        reason = matched === 'claw' ? '按「掌根轻靠 + 无名指搭边微弓」已自动匹配：经典抓握' : '按「掌根轻靠 + 自然微弯」已自动匹配：放松抓握';
      }
    }

    setAutoMatchedMsg(reason);
    update({ fingerLayout: layout, grip: matched, palmGap });
  };

  const update = (patch: Partial<UserProfile>) => {
    const merged = { ...profile, ...patch };
    if (patch.game !== undefined || patch.dpi !== undefined || patch.sens !== undefined) {
      merged.cm360 = calcCm360(merged.game, merged.dpi, merged.sens);
    }
    onChange(merged);
  };

  // Direct cm/360° -> in-game Sens bidirectional setter!
  const updateByCm360 = (targetCm: number) => {
    const safeCm = Math.max(10, Math.min(130, targetCm));
    const yaw = profile.game === 'cs2' ? 0.022 : 0.07;
    const dpi = Math.max(100, profile.dpi || 800);
    const nextSens = Math.round(((360 * 2.54) / (dpi * safeCm * yaw)) * 1000) / 1000;
    onChange({
      ...profile,
      sens: nextSens,
      cm360: Math.round(safeCm * 10) / 10,
    });
  };

  const selectedGripInfo = ergonomicsData.grips.find((g) => g.id === profile.grip) || ergonomicsData.grips[2];
  const currentWrist: WristContact = profile.wristContact || 'light_glide';
  const currentLayout: FingerLayout = profile.fingerLayout || '1-2-2';

  // Live dynamic force ratio adjusted by Wrist Floating vs Anchored!
  const adjArm = Math.max(
    10,
    Math.min(80, selectedGripInfo.armRatio + (currentWrist === 'floating' ? 12 : currentWrist === 'anchored' ? -8 : 0))
  );
  const adjWrist = Math.max(
    10,
    Math.min(70, selectedGripInfo.wristRatio + (currentWrist === 'floating' ? -10 : currentWrist === 'anchored' ? 10 : 0))
  );
  const adjFinger = Math.max(5, 100 - adjArm - adjWrist);

  const buildAiGripIdentifyPrompt = () => {
    const layoutObj = FINGER_LAYOUT_OPTIONS.find((l) => l.id === currentLayout);
    const wristDesc =
      currentWrist === 'floating'
        ? '手腕完全悬空（Floating，无腕根垫面摩擦）'
        : currentWrist === 'anchored'
        ? '腕根压实鼠标垫锚定（借垫面静摩擦刹车）'
        : '手腕轻触垫面顺滑移动（轻触滑动）';
    return [
      `请以专业 FPS 瞄准生物力学与人体工学教练的身份，帮我精准判定并分析我的鼠标握姿（不要推销具体外设品牌）：`,
      ``,
      `【我的游戏与灵敏度】`,
      `- 主玩游戏：${profile.game === 'cs2' ? 'CS2' : '无畏契约（Valorant）'}`,
      `- 当前灵敏度：DPI ${profile.dpi} × Sens ${profile.sens} = ${profile.cm360} cm/360°`,
      ``,
      `【我目前选择的初步特征】`,
      `- 最接近流派：${selectedGripInfo.name}`,
      `- 手指排布：${layoutObj?.label}（${layoutObj?.desc}）`,
      `- 手腕悬空状态：${wristDesc}`,
      `- 掌心空隙：${profile.palmGap} | 前臂放桌：${profile.forearmDepth} | 桌椅高度：${profile.deskErgonomics}`,
      `- 我的补充细节描述：${profile.customGripNote?.trim() || '（可在此补充你的五指具体落点，或直接附上一张俯视+侧视握鼠照片！）'}`,
      ``,
      `请帮我分析：`,
      `1) 我这种「握姿 + 手指排布 + 手腕${currentWrist === 'floating' ? '悬空' : currentWrist === 'anchored' ? '压垫' : '轻滑'}」组合在生物力学上叫什么，核心优势和天然隐患分别是什么？`,
      `2) 手腕悬空 vs 压垫在我这个灵敏度（${profile.cm360}cm）下，哪一种更不容易过冲或手酸？`,
      `3) 在《恶魔瞄准》的 12 个分类里我最该选哪一项，以及平时练枪只需注意哪 1 个最关键的松紧发力细节？`,
    ].join('\n');
  };

  const handleCopyGripPrompt = async () => {
    await navigator.clipboard.writeText(buildAiGripIdentifyPrompt());
    setCopiedAiPrompt(true);
    setTimeout(() => setCopiedAiPrompt(false), 2200);
  };

  const handleAskByokGrip = async () => {
    if (!byokConfig?.apiKey && !byokConfig?.baseUrl.includes('localhost')) {
      onOpenByokSettings?.();
      return;
    }
    setAiGripLoading(true);
    setAiGripError(null);
    try {
      const reply = await callByokCoach(byokConfig, buildAiGripIdentifyPrompt());
      setAiGripReply(reply);
    } catch (e) {
      setAiGripError(e instanceof Error ? e.message : '调用 AI 判握姿失败');
    } finally {
      setAiGripLoading(false);
    }
  };

  const appendChip = (chip: string) => {
    const cur = (profile.customGripNote || '').trim();
    if (cur.includes(chip)) return;
    update({
      customGripNote: cur ? `${cur}；${chip}` : chip,
    });
  };

  const instantWarnings: string[] = [];
  if (profile.deskErgonomics === 'desk_too_high') {
    instantWarnings.push('桌面偏高易引起耸肩下压，增大鼠标起步静摩擦——调灵敏度前强烈建议先调高座椅或加坐垫。');
  }
  if (profile.deskErgonomics === 'desk_too_low') {
    instantWarnings.push('桌面偏低会导致手腕背伸反折，长局易发酸，建议降低座椅或垫高工作面。');
  }
  if (profile.forearmDepth === 'wrist_only' && profile.cm360 >= 45) {
    instantWarnings.push('仅手腕搭桌边配合偏低灵敏度（≥45cm），横扫极易画大弧线或卡桌沿，建议将半个前臂轻放上桌。');
  }
  if (profile.palmGap === 'locked' && profile.game === 'valorant') {
    instantWarnings.push('无畏契约高低差垂直对枪频繁，掌心贴死鼠尾会缩小手指纵向微调行程，可在测试中重点观察纵横误差比。');
  }
  if (profile.grip === 'aggressive_claw') {
    instantWarnings.push('激进高弓爪（龙抓手类）爆发极强，但要注意区分「移动中放松」与「刹停瞬间加力」，防止指背肌长期紧绷劳损。');
  }
  if (profile.grip === 'tilted_hybrid') {
    instantWarnings.push('歪鼠斜握会带来固定的传感器倾角偏移；若天生自然舒适可保留，重点在 60 秒测试中观察水平长拉是否走斜线。');
  }

  return (
    <div className="space-y-6">
      {/* NEW: Arm × Wrist × Finger Kinetic Chain & Desk Ergonomics High-Res Visual Atlas */}
      <div className="hud-panel-red hud-cut p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <Move className="w-4 h-4 text-[#FF2A4B]" />
            大臂 × 手腕 × 手指动力学图解 & 标准桌椅人体工学姿态
          </div>
          <span className="text-[11px] font-mono-num text-[#00F0FF]">
            {ergonomicsData.mantra}
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Top-down Arm / Wrist / Finger Kinetic Chain */}
          <div className="bg-[#0B0D12] border border-white/10 overflow-hidden">
            <div className="relative">
              <img
                src="./assets/ergonomics/kinetic_chain_topdown.jpg"
                alt="大臂、手腕、手指三段发力动力学俯视图"
                className="w-full aspect-video object-cover"
              />
              <div className="absolute top-2 left-2 px-2.5 py-1 bg-black/80 border border-white/15 text-[11px] font-bold text-white">
                俯视 · 三段动力学发力链（大臂送距 / 手腕制动 / 指尖微调）
              </div>
              <div className="absolute bottom-2 left-2 right-2 flex flex-wrap gap-2 text-[10px] font-mono-num">
                <span className="px-2 py-0.5 bg-black/85 border border-[#00F0FF]/50 text-[#00F0FF]">
                  ● 青箭头：肩肘带动前臂直线大拉
                </span>
                <span className="px-2 py-0.5 bg-black/85 border border-amber-400/50 text-amber-300">
                  ● 琥珀扇区：手腕中小角度收口
                </span>
                <span className="px-2 py-0.5 bg-black/85 border border-[#FF2A4B]/50 text-[#FF2A4B]">
                  ● 猩红微箭：五指毫米级套头修正
                </span>
              </div>
            </div>
            <div className="p-3.5 space-y-2 text-xs">
              {ergonomicsData.kineticChain.map((k) => (
                <div key={k.part} className="flex items-start gap-2">
                  <span
                    className={`px-1.5 py-0.5 text-[10px] font-bold shrink-0 mt-0.5 ${
                      k.color === 'cyan'
                        ? 'bg-[#00F0FF]/15 text-[#00F0FF]'
                        : k.color === 'amber'
                        ? 'bg-amber-500/15 text-amber-300'
                        : 'bg-[#FF2A4B]/15 text-[#FF2A4B]'
                    }`}
                  >
                    {k.part}
                  </span>
                  <div className="text-zinc-300 leading-snug">
                    <span className="text-white font-medium">{k.motion}</span>
                    <span className="text-zinc-400 block text-[11px] mt-0.5">{k.check}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Side-view Desk & Forearm Neutral Ergonomics */}
          <div className="bg-[#0B0D12] border border-white/10 overflow-hidden flex flex-col justify-between">
            <div className="relative">
              <img
                src="./assets/ergonomics/desk_ergonomics_side.jpg"
                alt="桌面高度与肘部90-110度人体工学侧视图"
                className="w-full aspect-video object-cover"
              />
              <div className="absolute top-2 left-2 px-2.5 py-1 bg-black/80 border border-white/15 text-[11px] font-bold text-white">
                侧视 · 桌椅高度、前臂支点与中立腕姿基准（OSHA 参考）
              </div>
              <div className="absolute bottom-2 left-2 right-2 flex flex-wrap gap-2 text-[10px] font-mono-num">
                <span className="px-2 py-0.5 bg-black/85 border border-[#00F0FF]/50 text-[#00F0FF]">
                  ● 肘角约 90°~110° · 自然垂肩不耸肩
                </span>
                <span className="px-2 py-0.5 bg-black/85 border border-[#FF2A4B]/50 text-[#FF2A4B]">
                  ● 猩红支点区：前臂自然平放、避开硬桌沿硌腕
                </span>
              </div>
            </div>
            <div className="p-3.5 text-xs space-y-2 text-zinc-300 leading-relaxed">
              <div>
                <strong className="text-white">搬箱子比喻：</strong> {ergonomicsData.metaphor}
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1 text-[11px]">
                <div className="p-2 bg-black/50 border border-white/10">
                  <div className="text-[#FF2A4B] font-bold">桌子偏高 → 耸肩压鼠</div>
                  <div className="text-zinc-400">起步摩擦力剧增、跟枪发沉发抖</div>
                </div>
                <div className="p-2 bg-black/50 border border-white/10">
                  <div className="text-amber-300 font-bold">桌子偏低 → 腕背反折</div>
                  <div className="text-zinc-400">压迫腕管、长局手腕酸胀且纵向卡手</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Step 1: Game, Role & Real Physical Sensitivity */}
      <div className="hud-panel hud-cut-sm p-5">
        <div className="flex items-center justify-between flex-wrap gap-2 mb-4">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <span className="px-2 py-0.5 bg-[#FF2A4B] text-white text-xs font-mono-num">01</span>
            主玩游戏、位置与真实物理刻度（用于 3D 视角 1:1 映射）
          </div>
          <div className="font-mono-num text-xs text-[#00F0FF]">
            当前物理刻度：{profile.cm360} cm/360°
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">主玩游戏（双模式独立标准）</label>
            <div className="grid grid-cols-2 gap-2">
              {(['cs2', 'valorant'] as GameId[]).map((g) => (
                <button
                  key={g}
                  onClick={() =>
                    update({
                      game: g,
                      sens: g === 'cs2' ? 1.25 : 0.35,
                    })
                  }
                  className={`py-2 text-xs font-bold border cursor-pointer transition-colors ${
                    profile.game === g
                      ? 'border-[#FF2A4B] bg-[#FF2A4B]/20 text-white'
                      : 'border-white/15 bg-black/40 text-zinc-400'
                  }`}
                >
                  {g === 'cs2' ? 'CS2' : '无畏契约'}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">常打位置偏好</label>
            <select
              value={profile.rolePref}
              onChange={(e) => update({ rolePref: e.target.value as RolePref })}
              className="w-full bg-black/60 border border-white/15 px-3 py-2 text-xs text-white"
            >
              <option value="entry_duelist">{profile.game === 'cs2' ? '突破步枪手 (Entry)' : '决斗 / 破点位 (Duelist)'}</option>
              <option value="anchor_sentinel">{profile.game === 'cs2' ? '主防 / 自由人 (Anchor/Lurker)' : '哨位 / 控场 / 先锋'}</option>
              <option value="awp_sniper">狙击手 (AWP / 冥驹)</option>
              <option value="allround">全能补位</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">鼠标 DPI</label>
            <input
              type="number"
              min={200}
              max={6400}
              step={100}
              value={profile.dpi}
              onChange={(e) => update({ dpi: Math.max(100, Number(e.target.value) || 800) })}
              className="w-full bg-black/60 border border-white/15 px-3 py-2 text-xs font-mono-num text-white"
            />
          </div>

          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">游戏内灵敏度 (Sens)</label>
            <input
              type="number"
              min={0.01}
              max={12}
              step={0.01}
              value={profile.sens}
              onChange={(e) => update({ sens: Math.max(0.01, Number(e.target.value) || 0.35) })}
              className="w-full bg-black/60 border border-white/15 px-3 py-2 text-xs font-mono-num text-white"
            />
          </div>
        </div>

        {/* Direct cm/360° Input & Quick Presets (Bidirectional Sync with Sens!) */}
        <div className="mt-3 pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] text-[#00F0FF] font-bold">直接填 cm/360°（自动反算游戏内 Sens）：</span>
            <div className="inline-flex items-center gap-1.5">
              <input
                type="number"
                min={10}
                max={130}
                step={0.5}
                value={profile.cm360}
                onChange={(e) => updateByCm360(Number(e.target.value) || 45)}
                className="w-20 bg-black/60 border border-[#00F0FF]/45 px-2.5 py-1.5 text-xs font-mono-num text-[#00F0FF] font-bold"
              />
              <span className="text-[11px] text-zinc-400 font-mono-num">cm</span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-zinc-500">常用档位一键选：</span>
            {CM_QUICK_PRESETS.map((cm) => (
              <button
                key={cm}
                type="button"
                onClick={() => updateByCm360(cm)}
                className={`px-2.5 py-1 text-[11px] font-mono-num border cursor-pointer ${
                  Math.abs(profile.cm360 - cm) < 0.8
                    ? 'border-[#00F0FF] bg-[#00F0FF]/20 text-white font-bold'
                    : 'border-white/15 bg-black/45 text-zinc-300 hover:border-white/35'
                }`}
              >
                {cm}cm
              </button>
            ))}
          </div>
        </div>

        {profile.game === 'cs2' && (
          <label className="inline-flex items-center gap-2 mt-3 text-xs text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={profile.cs2Stretched}
              onChange={(e) => update({ cs2Stretched: e.target.checked })}
              className="accent-[#FF2A4B]"
            />
            在 60 秒 3D 测试中启用 CS2「4:3 拉伸视角模拟」（水平 FOV 90°，横向视觉移动速度约 4/3 倍）
          </label>
        )}
      </div>

      {/* Step 2: 12-Archetype Grip Atlas + 7 Finger Layouts + Wrist Floating Live Matrix + Ask-AI Helper */}
      <div className="hud-panel hud-cut-sm p-5 space-y-5">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <span className="px-2 py-0.5 bg-[#FF2A4B] text-white text-xs font-mono-num">02</span>
            真实 FPS 握姿 × 手指排布 × 手腕悬空组合（12 大分类含正常/异形 1-3-1、2-2-2 与自定义）
          </div>
          <span className="text-[11px] text-zinc-400">
            没有绝对标准模板：先选手指排布与手腕是否悬空，说不清可直接下方一键问 AI 判型
          </span>
        </div>

        {/* Sub-bar A: 3-Question Smart Auto-Grip Matcher (Auto-selects the right 3D Grip Card below!) */}
        <div className="p-4 bg-black/45 border border-white/10 space-y-3.5">
          <div className="text-xs font-bold text-white flex flex-wrap items-center justify-between gap-2">
            <span>① 选完这 3 个直观手部特征 → 自动帮你锁定下方 3D 握姿图（不符的自动归入特殊/问 AI）</span>
            {autoMatchedMsg && (
              <span className="text-[11px] text-emerald-300 font-semibold">✨ {autoMatchedMsg}</span>
            )}
          </div>

          <div>
            <div className="text-[11px] text-zinc-400 mb-1.5">1) 五指排布（1-3-1 已区分正常滚轮与异形滚轮后，含 2-2-2）：</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 text-xs">
              {FINGER_LAYOUT_OPTIONS.map((opt) => {
                const active = currentLayout === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => autoMatchGripFromTraits(opt.id, palmTouchQ, fingerArchQ)}
                    className={`p-2 text-left border cursor-pointer transition-all ${
                      active
                        ? 'border-[#00F0FF] bg-[#00F0FF]/15 text-white'
                        : 'border-white/10 bg-black/40 text-zinc-300 hover:border-white/30'
                    }`}
                  >
                    <div className="font-bold text-[11px] leading-snug">{opt.label}</div>
                    <div className="text-[10px] text-zinc-400 mt-0.5 leading-tight">{opt.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs pt-1">
            <div>
              <div className="text-[11px] text-zinc-400 mb-1.5">2) 手掌贴不贴鼠标背？</div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {(
                  [
                    ['full', '全掌贴实'],
                    ['heel', '仅掌根轻靠'],
                    ['knuckle', '仅指根轻卡'],
                    ['none', '掌心全悬空'],
                  ] as const
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => {
                      setPalmTouchQ(k);
                      autoMatchGripFromTraits(currentLayout, k, fingerArchQ);
                    }}
                    className={`py-1.5 px-2 text-[11px] font-bold border cursor-pointer ${
                      palmTouchQ === k
                        ? 'border-[#FF2A4B] bg-[#FF2A4B]/20 text-white'
                        : 'border-white/10 bg-black/40 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-[11px] text-zinc-400 mb-1.5">3) 食中指弯不弯 / 鼠标歪不歪？</div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {(
                  [
                    ['flat', '自然平铺'],
                    ['relaxed', '微弯放松'],
                    ['high_arch', '高耸弓起(龙爪)'],
                    ['tilted', '歪着斜握'],
                  ] as const
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => {
                      setFingerArchQ(k);
                      autoMatchGripFromTraits(currentLayout, palmTouchQ, k);
                    }}
                    className={`py-1.5 px-2 text-[11px] font-bold border cursor-pointer ${
                      fingerArchQ === k
                        ? 'border-[#FF2A4B] bg-[#FF2A4B]/20 text-white'
                        : 'border-white/10 bg-black/40 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Sub-bar B: Live Wrist Floating vs Anchored Biomechanics Difference Matrix! */}
        <div className="p-4 bg-gradient-to-r from-[#FF2A4B]/[0.08] via-black/50 to-[#00F0FF]/[0.08] border border-[#00F0FF]/35">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <div className="text-xs font-bold text-white">
                ② 同一种握姿，手腕「悬空」和「不悬空」力学完全不同！（点一下看实时变化）
              </div>
              <div className="text-[11px] text-zinc-400 mt-0.5">
                当前组合：<strong className="text-white">{selectedGripInfo.name}</strong> +{' '}
                <strong className="text-[#00F0FF]">
                  {currentWrist === 'floating'
                    ? '手腕悬空 Floating'
                    : currentWrist === 'anchored'
                    ? '腕根压垫锚定'
                    : '手腕轻触滑动'}
                </strong>
              </div>
            </div>
            <div className="flex gap-1.5 text-xs">
              {(
                [
                  ['anchored', '腕根压垫（不悬空）'],
                  ['light_glide', '轻触滑动（半悬）'],
                  ['floating', '悬腕 Floating（悬空）'],
                ] as const
              ).map(([wId, wLbl]) => (
                <button
                  key={wId}
                  type="button"
                  onClick={() => update({ wristContact: wId })}
                  className={`px-3 py-1.5 border font-bold cursor-pointer ${
                    currentWrist === wId
                      ? 'border-[#00F0FF] bg-[#00F0FF]/20 text-white'
                      : 'border-white/15 bg-black/50 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {wLbl}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 text-[11px]">
            <div className="p-2.5 bg-black/55 border border-white/10">
              <div className="text-zinc-500">动态发力占比（已按悬腕修正）</div>
              <div className="font-mono-num font-bold text-white mt-1">
                <span className="text-[#00F0FF]">臂 {adjArm}%</span> ·{' '}
                <span className="text-amber-300">腕 {adjWrist}%</span> ·{' '}
                <span className="text-[#FF2A4B]">指 {adjFinger}%</span>
              </div>
            </div>
            <div className="p-2.5 bg-black/55 border border-white/10">
              <div className="text-zinc-500">起步静摩擦 &amp; 天然刹车</div>
              <div className="font-bold text-white mt-1">
                {currentWrist === 'floating'
                  ? '零摩擦 · 拆掉垫面刹车片'
                  : currentWrist === 'anchored'
                  ? '高摩擦 · 腕根自带强刹车'
                  : '低摩擦 · 轻度垫面辅助刹车'}
              </div>
            </div>
            <div className="p-2.5 bg-black/55 border border-white/10">
              <div className="text-zinc-500">大拉与高低差自由度</div>
              <div className="font-bold text-emerald-300 mt-1">
                {currentWrist === 'floating'
                  ? '极高（跟枪/上下无阻挡）'
                  : currentWrist === 'anchored'
                  ? '受限（易画弧/垂直易卡）'
                  : '均衡（平移与收口都顺）'}
              </div>
            </div>
            <div className="p-2.5 bg-black/55 border border-white/10">
              <div className="text-zinc-500">该组合最大翻车点</div>
              <div className="font-bold text-amber-300 mt-1">
                {currentWrist === 'floating'
                  ? '紧张即过冲抖动 + 肩臂易酸'
                  : currentWrist === 'anchored'
                  ? '压太死变过阻尼发粘/拖尾'
                  : '手汗或垫脏会破坏顺滑一致'}
              </div>
            </div>
          </div>
        </div>

        {/* Sub-bar C: 12 Grip Cards Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {ergonomicsData.grips.map((g) => {
            const active = profile.grip === g.id;
            return (
              <div
                key={g.id}
                onClick={() => update({ grip: g.id as GripId })}
                className={`text-left border overflow-hidden transition-all cursor-pointer flex flex-col ${
                  active
                    ? 'border-[#00F0FF] bg-[#00F0FF]/10 shadow-[0_0_22px_rgba(0,240,255,0.16)]'
                    : 'border-white/10 bg-black/45 hover:border-white/30'
                }`}
              >
                <div className="w-full aspect-[4/3] bg-[#0B0D12] overflow-hidden relative border-b border-white/10">
                  {g.image ? (
                    <img
                      src={g.image}
                      alt={g.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center bg-gradient-to-br from-[#FF2A4B]/15 via-[#0B0D12] to-[#00F0FF]/15">
                      <Bot className="w-8 h-8 text-[#00F0FF] mb-2" />
                      <div className="text-xs font-bold text-white">自由描述 / 问 AI 判型</div>
                      <div className="text-[10px] text-zinc-400 mt-1">支持 2-2-2、搭边、异形混合握姿</div>
                    </div>
                  )}
                  {active && (
                    <span className="absolute top-2 right-2 px-1.5 py-0.5 bg-[#00F0FF] text-black text-[10px] font-black">
                      已选
                    </span>
                  )}
                </div>
                <div className="p-3 flex-1 flex flex-col justify-between">
                  <div>
                    <div className="font-bold text-xs text-white">{g.name}</div>
                    <div className="text-[10px] text-[#FF2A4B] font-medium mt-0.5">{g.alias}</div>
                  </div>

                  {/* Clean Arm / Wrist / Finger force share bar + Deep Dive button */}
                  <div className="mt-3 pt-2 border-t border-white/10">
                    <div className="flex justify-between text-[9px] font-mono-num text-zinc-400 mb-1">
                      <span className="text-[#00F0FF]">臂 {g.armRatio}%</span>
                      <span className="text-amber-300">腕 {g.wristRatio}%</span>
                      <span className="text-[#FF2A4B]">指 {g.fingerRatio}%</span>
                    </div>
                    <div className="h-1.5 w-full flex overflow-hidden bg-zinc-900 mb-2">
                      <div className="bg-[#00F0FF]" style={{ width: `${g.armRatio}%` }} />
                      <div className="bg-amber-400" style={{ width: `${g.wristRatio}%` }} />
                      <div className="bg-[#FF2A4B]" style={{ width: `${g.fingerRatio}%` }} />
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setInspectGripId(g.id);
                      }}
                      className="w-full py-1 text-[11px] font-semibold text-[#00F0FF] hover:text-white bg-white/[0.03] hover:bg-white/10 border border-white/10 flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Maximize2 className="w-3 h-3" /> 查看力学好处与解剖详情
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Sub-bar D: Custom Grip Description + One-Click Ask AI to Identify Your Grip! */}
        <div className="p-4 bg-black/50 border border-[#FF2A4B]/35 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-white">
              <Sparkles className="w-4 h-4 text-[#FF2A4B]" />
              ③ 分不清自己属于哪一类 / 特殊握姿（如 2-2-2、无名指搭边等）？让 AI 帮你判！
            </div>
            <span className="text-[11px] text-zinc-400">
              填写的细节会自动带入最终诊断报告与 AI 教练提示词
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {QUICK_GRIP_CHIPS.map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => appendChip(chip)}
                className="px-2.5 py-1 text-[11px] border border-white/15 bg-white/[0.03] hover:border-[#00F0FF]/50 hover:text-[#00F0FF] text-zinc-300 cursor-pointer"
              >
                + {chip}
              </button>
            ))}
          </div>

          <textarea
            rows={2}
            value={profile.customGripNote || ''}
            onChange={(e) => update({ customGripNote: e.target.value })}
            placeholder="用大白话补充你的握法细节（例如：我用 2-2-2 排布、中指在滚轮后面一点、手腕完全悬空、小指轻轻拖在垫子上刹车...）"
            className="w-full bg-black/65 border border-white/15 p-3 text-xs text-white placeholder:text-zinc-500"
          />

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleCopyGripPrompt}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#00F0FF]/15 hover:bg-[#00F0FF]/25 border border-[#00F0FF]/45 text-[#00F0FF] font-bold cursor-pointer"
            >
              {copiedAiPrompt ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedAiPrompt
                ? '已复制！直接去贴给豆包/GPT/DeepSeek（可顺手配握鼠照）'
                : '一键复制「问免费 AI 判握姿」专业提示词（支持发照片）'}
            </button>

            <button
              type="button"
              disabled={aiGripLoading}
              onClick={handleAskByokGrip}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#FF2A4B]/15 hover:bg-[#FF2A4B]/25 border border-[#FF2A4B]/45 text-[#FF2A4B] font-bold cursor-pointer disabled:opacity-50"
            >
              <Bot className="w-3.5 h-3.5" />
              {aiGripLoading
                ? 'BYOK AI 正在解剖你的握姿...'
                : byokConfig?.apiKey || byokConfig?.baseUrl.includes('localhost')
                ? '直接用我的 BYOK AI 现场判握姿'
                : '配置 BYOK Key 站内直连 AI 判握姿'}
            </button>
          </div>

          {aiGripError && (
            <div className="p-2.5 bg-red-950/30 border border-[#FF2A4B]/40 text-red-200 text-[11px]">
              {aiGripError}
            </div>
          )}

          {aiGripReply && (
            <div className="p-3.5 bg-black/70 border border-[#00F0FF]/35 text-zinc-200 whitespace-pre-wrap leading-relaxed">
              <div className="text-[11px] font-bold text-[#00F0FF] mb-1.5">AI 握姿生物力学判定结果：</div>
              {aiGripReply}
            </div>
          )}
        </div>

        <div className="p-3.5 bg-black/50 border border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div>
            <span className="text-emerald-400 font-bold">当前已选【{selectedGripInfo.name}】：</span>
            <span className="text-zinc-300">{selectedGripInfo.pros}</span>
          </div>
          <button
            type="button"
            onClick={() => setInspectGripId(selectedGripInfo.id)}
            className="text-[#00F0FF] hover:underline font-semibold shrink-0 cursor-pointer"
          >
            展开完整解剖长文 →
          </button>
        </div>
      </div>

      {/* Step 3: Ergonomics & Desk Posture */}
      <div className="hud-panel hud-cut-sm p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <span className="px-2 py-0.5 bg-[#FF2A4B] text-white text-xs font-mono-num">03</span>
            桌面人体工学与手臂支点（每一项都会直接参与后面的物理阻尼与病因诊断）
          </div>
          <span className="text-[11px] text-[#00F0FF]">选完立刻看下方“对你有什么影响”</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 text-xs">
          <div>
            <div className="text-zinc-400 mb-2 font-semibold">手腕触垫状态（极影响阻尼感）</div>
            <div className="space-y-1.5">
              {(
                [
                  { id: 'anchored', label: '压垫锚定（腕根稳压提供刹车）' },
                  { id: 'light_glide', label: '轻触滑动（兼顾阻尼与流畅）' },
                  { id: 'floating', label: '悬腕 Floating（零静摩擦·低敏/跟枪常见）' },
                ] as { id: WristContact; label: string }[]
              ).map((o) => (
                <button
                  key={o.id}
                  onClick={() => update({ wristContact: o.id })}
                  className={`w-full text-left px-3 py-2 border cursor-pointer ${
                    (profile.wristContact || 'light_glide') === o.id
                      ? 'border-[#00F0FF] bg-[#00F0FF]/15 text-white'
                      : 'border-white/10 bg-black/40 text-zinc-400'
                  }`}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-zinc-400 mb-2 font-semibold">掌心与鼠尾空隙</div>
            <div className="space-y-1.5">
              {(
                [
                  { id: 'locked', label: '完全顶死（几乎不能前后缩）' },
                  { id: 'medium', label: '轻触留微隙（可小幅推拉）' },
                  { id: 'open', label: '明显悬空（纯指尖活动）' },
                ] as { id: PalmGap; label: string }[]
              ).map((o) => (
                <button
                  key={o.id}
                  onClick={() => update({ palmGap: o.id })}
                  className={`w-full text-left px-3 py-2 border cursor-pointer ${
                    profile.palmGap === o.id
                      ? 'border-[#FF2A4B] bg-[#FF2A4B]/15 text-white'
                      : 'border-white/10 bg-black/40 text-zinc-400'
                  }`}
                >
                  {o.label}
                </button>
              ))}
            </div>
            <div className="mt-2 p-2 bg-black/55 border border-white/10 text-[10px] text-zinc-300 leading-snug">
              <strong className="text-[#00F0FF]">选这个有啥用：</strong>
              {profile.palmGap === 'locked'
                ? '掌心焊死鼠尾会堵死手指前后回缩空间，报告会重点检查你的「向下微调误差」。'
                : profile.palmGap === 'open'
                ? '掌心全悬空微调空间最大，但易发抖，报告会重点核查你的「点击瞬间带偏」。'
                : '留出 5~10mm 轻触空隙是最稳的平衡态，兼顾急停支撑与纵向微调。'}
            </div>
          </div>

          <div>
            <div className="text-zinc-400 mb-2 font-semibold">前臂放桌深度（支点位置）</div>
            <div className="space-y-1.5">
              {(
                [
                  { id: 'wrist_only', label: '仅手腕搭在桌边' },
                  { id: 'mid_forearm', label: '约半个前臂平放桌面' },
                  { id: 'full_forearm', label: '整条前臂至肘部支撑' },
                ] as { id: ForearmDepth; label: string }[]
              ).map((o) => (
                <button
                  key={o.id}
                  onClick={() => update({ forearmDepth: o.id })}
                  className={`w-full text-left px-3 py-2 border cursor-pointer ${
                    profile.forearmDepth === o.id
                      ? 'border-[#FF2A4B] bg-[#FF2A4B]/15 text-white'
                      : 'border-white/10 bg-black/40 text-zinc-400'
                  }`}
                >
                  {o.label}
                </button>
              ))}
            </div>
            <div className="mt-2 p-2 bg-black/55 border border-white/10 text-[10px] text-zinc-300 leading-snug">
              <strong className="text-[#00F0FF]">选这个有啥用：</strong>
              {profile.forearmDepth === 'wrist_only'
                ? '浅支点易让手腕变圆心画大弧线、硌腕，报告会重点交叉校验「轨迹弧度偏移」。'
                : profile.forearmDepth === 'full_forearm'
                ? '整条前臂支撑最省肩力、水平直线极稳，但压太重容易起步发粘（过阻尼）。'
                : '半前臂放桌最利于大臂顺畅平拉送距，同时解放手腕在舒适区内收口。'}
            </div>
          </div>

          <div>
            <div className="text-zinc-400 mb-2 font-semibold">桌椅高度与肩腕状态</div>
            <div className="space-y-1.5">
              {(
                [
                  { id: 'neutral', label: '肘部约 90°~110°，自然垂肩' },
                  { id: 'desk_too_high', label: '桌子偏高（有耸肩/下压感）' },
                  { id: 'desk_too_low', label: '桌子偏低（手腕向上反折）' },
                ] as { id: DeskErgonomics; label: string }[]
              ).map((o) => (
                <button
                  key={o.id}
                  onClick={() => update({ deskErgonomics: o.id })}
                  className={`w-full text-left px-3 py-2 border cursor-pointer ${
                    profile.deskErgonomics === o.id
                      ? 'border-[#FF2A4B] bg-[#FF2A4B]/15 text-white'
                      : 'border-white/10 bg-black/40 text-zinc-400'
                  }`}
                >
                  {o.label}
                </button>
              ))}
            </div>
            <div className="mt-2 p-2 bg-black/55 border border-white/10 text-[10px] text-zinc-300 leading-snug">
              <strong className="text-[#00F0FF]">选这个有啥用：</strong>
              {profile.deskErgonomics === 'desk_too_high'
                ? '桌高耸肩会不自觉向下压死鼠标增大静摩擦，报告会优先让你调椅子而不是盲目升敏！'
                : profile.deskErgonomics === 'desk_too_low'
                ? '桌低反折手腕易酸胀且卡纵移，报告会加入针对性腕部减压与高低差排查。'
                : '标准中立高度可排除桌面摩擦干扰，让测出的阻尼与轨迹真实反映手部控制力。'}
            </div>
          </div>

          <div>
            <div className="text-zinc-400 mb-2 font-semibold">手型与当前鼠标体感</div>
            <div className="space-y-2">
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'small', label: '小手' },
                    { id: 'medium', label: '中手' },
                    { id: 'large', label: '大手' },
                  ] as { id: HandSize; label: string }[]
                ).map((o) => (
                  <button
                    key={o.id}
                    onClick={() => update({ handSize: o.id })}
                    className={`py-2 border cursor-pointer ${
                      profile.handSize === o.id
                        ? 'border-[#00F0FF] bg-[#00F0FF]/15 text-white'
                        : 'border-white/10 bg-black/40 text-zinc-400'
                    }`}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'too_small', label: '鼠偏小' },
                    { id: 'balanced', label: '体感适中' },
                    { id: 'too_large', label: '鼠偏大' },
                  ] as { id: MouseFeel; label: string }[]
                ).map((o) => (
                  <button
                    key={o.id}
                    onClick={() => update({ mouseFeel: o.id })}
                    className={`py-2 border cursor-pointer ${
                      profile.mouseFeel === o.id
                        ? 'border-[#00F0FF] bg-[#00F0FF]/15 text-white'
                        : 'border-white/10 bg-black/40 text-zinc-400'
                    }`}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Compact Wrist Floating vs Anchored Trigger Card (click for deep dive) */}
        <button
          type="button"
          onClick={() => setShowWristModal(true)}
          className="w-full mt-4 p-3.5 bg-[#0B0D12] hover:bg-black/70 border border-[#00F0FF]/35 flex flex-wrap items-center justify-between gap-2 text-xs text-left cursor-pointer transition-colors"
        >
          <div>
            <span className="font-bold text-[#00F0FF]">
              为什么要单独看「手腕悬空 vs 轻触 vs 压垫锚定」？
            </span>
            <span className="text-zinc-400 ml-2">
              决定起步静摩擦、天然刹车阻尼与肩臂耐力上限
            </span>
          </div>
          <span className="inline-flex items-center gap-1 text-[#00F0FF] font-bold shrink-0">
            <Maximize2 className="w-3.5 h-3.5" /> 点击看完整对比解析
          </span>
        </button>

        {/* Instant Ergonomics Alerts */}
        <div className="mt-4 space-y-2">
          {instantWarnings.length > 0 ? (
            instantWarnings.map((w, i) => (
              <div key={i} className="p-2.5 bg-amber-950/25 border border-amber-500/35 text-xs text-amber-200 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>{w}</span>
              </div>
            ))
          ) : (
            <div className="p-2.5 bg-emerald-950/20 border border-emerald-500/30 text-xs text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              桌面姿态与支点配置较均衡！可以直接进入下一步 60 秒真实轨迹测试。
            </div>
          )}
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-white/10">
          <div className="text-xs text-zinc-400 flex items-center gap-2">
            <Hand className="w-4 h-4 text-[#FF2A4B]" />
            <span>口诀：<strong className="text-zinc-200">{ergonomicsData.mantra}</strong></span>
          </div>
          <button
            onClick={onNextToTest}
            className="px-5 py-2.5 bg-[#FF2A4B] hover:bg-[#ff3d5c] text-white text-xs font-bold tracking-wider hud-cut-sm cursor-pointer transition-colors"
          >
            {nextButtonLabel}
          </button>
        </div>
      </div>

      {/* Clean Clickable Chinese Desktop Pitfalls Grid */}
      <div className="hud-panel hud-cut-sm p-5">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <BookOpen className="w-4 h-4 text-[#00F0FF]" />
            中文玩家高频桌面排坑（点击任意卡片看详情与解法）
          </div>
          <span className="text-[11px] text-zinc-500">调灵敏度前先排掉这 6 个硬件/姿态坑</span>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
          {ergonomicsData.deskPitfalls.map((p, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => setInspectPitfallIdx(idx)}
              className="p-3 bg-black/40 hover:bg-black/70 border border-white/10 hover:border-[#FF2A4B]/50 text-left cursor-pointer transition-colors"
            >
              <div className="font-bold text-white leading-snug">{p.title}</div>
              <div className="text-[10px] text-[#00F0FF] mt-1.5">点看解法 ↗</div>
            </button>
          ))}
        </div>
      </div>

      {/* Modal 1: Grip Deep-Dive Anatomical Detail */}
      {inspectGripId && (() => {
        const g = ergonomicsData.grips.find((x) => x.id === inspectGripId);
        if (!g) return null;
        const deep = GRIP_DEEP_DIVE[g.id];
        return (
          <DetailModal
            title={g.name}
            subtitle={g.alias}
            badge="握姿解剖与生物力学深度解析"
            onClose={() => setInspectGripId(null)}
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
              <div className="border border-white/15 bg-[#0B0D12] overflow-hidden">
                {g.image ? (
                  <img src={g.image} alt={g.name} className="w-full aspect-[4/3] object-cover" />
                ) : (
                  <Grip131Diagram />
                )}
              </div>
              <div className="space-y-2.5">
                <div className="p-3 bg-black/50 border border-white/10">
                  <div className="text-[11px] text-zinc-400 mb-1">典型发力占比（参考）</div>
                  <div className="flex justify-between font-mono-num text-xs font-bold mb-1.5">
                    <span className="text-[#00F0FF]">大臂 {g.armRatio}%</span>
                    <span className="text-amber-300">手腕 {g.wristRatio}%</span>
                    <span className="text-[#FF2A4B]">手指 {g.fingerRatio}%</span>
                  </div>
                  <div className="h-2 w-full flex overflow-hidden bg-zinc-900">
                    <div className="bg-[#00F0FF]" style={{ width: `${g.armRatio}%` }} />
                    <div className="bg-amber-400" style={{ width: `${g.wristRatio}%` }} />
                    <div className="bg-[#FF2A4B]" style={{ width: `${g.fingerRatio}%` }} />
                  </div>
                </div>
                <div className="p-3 bg-black/50 border border-white/10">
                  <strong className="text-white block mb-1">手鼠接触点分布</strong>
                  <span className="text-zinc-300">{g.contact}</span>
                </div>
              </div>
            </div>

            <div className="p-3.5 bg-emerald-950/20 border border-emerald-500/35">
              <strong className="text-emerald-400 block mb-1">为什么强？（核心好处与力学原理）</strong>
              <p className="text-zinc-200">{g.pros}</p>
              {deep && <p className="text-zinc-300 mt-1.5">{deep.biomechanics}</p>}
            </div>

            <div className="p-3.5 bg-amber-950/20 border border-amber-500/35">
              <strong className="text-amber-300 block mb-1">常见翻车隐患 & 怎么改不伤手</strong>
              <p className="text-zinc-200">{g.watchOut}</p>
              {deep && <p className="text-zinc-300 mt-1.5">实操建议：{deep.microTip}</p>}
            </div>

            {deep && (
              <div className="p-3.5 bg-black/50 border border-white/10">
                <strong className="text-[#00F0FF] block mb-1">更适合哪类玩家？</strong>
                <p className="text-zinc-300">{deep.idealFor}</p>
              </div>
            )}

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => {
                  update({ grip: g.id as GripId });
                  setInspectGripId(null);
                }}
                className="px-4 py-2 bg-[#FF2A4B] hover:bg-[#ff3d5c] text-white font-bold cursor-pointer"
              >
                设为我的当前握姿并关闭
              </button>
            </div>
          </DetailModal>
        );
      })()}

      {/* Modal 2: Wrist Floating vs Anchored Full Explanation */}
      {showWristModal && (
        <DetailModal
          title="手腕悬空 vs 轻触滑动 vs 压垫锚定"
          subtitle="决定鼠标起步静摩擦、天然刹车阻尼与长局肩臂耐力的核心物理开关"
          badge="人体工学与阻尼机制深度解析"
          onClose={() => setShowWristModal(false)}
        >
          <div className="space-y-3">
            <div className="p-4 bg-black/50 border border-white/15">
              <div className="font-bold text-white text-sm mb-1">1. 压垫锚定（腕根压实垫面）</div>
              <p className="text-emerald-300"><strong>核心好处：</strong>皮肤与鼠标垫的物理摩擦直接充当“天然刹车片”，最省肩臂体力、架点稳、微抖少。</p>
              <p className="text-zinc-300 mt-1.5"><strong>为什么容易出问题：</strong>一旦压得太死，起步静摩擦会成倍放大（容易测出过阻尼发粘），且腕根变成固定圆心后，大角度横扫被迫画出彩虹弧、上下高低差容易卡住。</p>
            </div>
            <div className="p-4 bg-[#00F0FF]/10 border border-[#00F0FF]/35">
              <div className="font-bold text-[#00F0FF] text-sm mb-1">2. 轻触滑动（绝大多数玩家的黄金平衡态）</div>
              <p className="text-emerald-300"><strong>核心好处：</strong>腕根似触非触，随前臂一起在垫面顺畅滑动——既有轻微物理阻尼帮你急停刹车，又不会锁死大臂送距与纵向微调。</p>
              <p className="text-zinc-300 mt-1.5"><strong>注意点：</strong>手汗或垫子发脏会破坏“轻滑”的一致性，保持表面干净干爽即可长期稳定。</p>
            </div>
            <div className="p-4 bg-[#FF2A4B]/10 border border-[#FF2A4B]/35">
              <div className="font-bold text-[#FF2A4B] text-sm mb-1">3. 悬腕 Floating（CS2/瓦与练枪圈都很常见的高机动发力）</div>
              <p className="text-emerald-300"><strong>核心好处：</strong>彻底消除手腕静摩擦与圆心边界限制！大范围横扫、突然变向跟枪、高低差垂直拉枪丝滑无阻力。</p>
              <p className="text-zinc-300 mt-1.5"><strong>真实代价：</strong>等于拆掉了辅助刹车片，急停 100% 靠前臂与手指肌肉精准制动，一旦张力稍紧就极易欠阻尼过冲或发抖；且极吃肩臂持续托举耐力，普通玩家切忌盲目硬抄。</p>
            </div>
          </div>
        </DetailModal>
      )}

      {/* Modal 3: Desk Pitfall Detail */}
      {inspectPitfallIdx !== null && (() => {
        const pf = ergonomicsData.deskPitfalls[inspectPitfallIdx];
        if (!pf) return null;
        return (
          <DetailModal
            title={pf.title}
            badge="中文玩家高频桌面排坑"
            onClose={() => setInspectPitfallIdx(null)}
          >
            <div className="p-3.5 bg-[#FF2A4B]/10 border border-[#FF2A4B]/35">
              <strong className="text-[#FF2A4B] block mb-1">典型现场表现</strong>
              <p className="text-zinc-200">{pf.symptom}</p>
            </div>
            <div className="p-3.5 bg-emerald-950/20 border border-emerald-500/35">
              <strong className="text-emerald-400 block mb-1">低成本立竿见影解法</strong>
              <p className="text-zinc-200">{pf.fix}</p>
            </div>
            <p className="text-zinc-400">
              记住排查顺序：先排桌面高度、垫面阻力与握持压力，再去微调 DPI / 灵敏度数字——90% 觉得“今天鼠标发飘/发沉”的人，病根都在桌子和姿势上。
            </p>
          </DetailModal>
        );
      })()}
    </div>
  );
};
