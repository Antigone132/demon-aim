import React from 'react';
import { AlertTriangle, Rocket, CheckCircle2, XCircle } from 'lucide-react';
import { DetailModal } from './DetailModal';

export const CapabilityShieldModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  return (
    <DetailModal
      title="V1.0 能力边界透明墙 & 六层防打假护盾"
      subtitle="先丑话说在前头：清楚列出我们能精准做到什么、目前做不到什么，接受社区开源检验"
      badge="DEMONAIM · OPEN-SOURCE TRANSPARENCY"
      onClose={onClose}
    >
      <div className="grid grid-cols-1 gap-3.5 text-xs leading-relaxed">
        <div className="bg-emerald-950/20 border border-emerald-500/30 rounded-lg p-4">
          <div className="flex items-center gap-1.5 text-emerald-400 font-bold mb-2">
            <CheckCircle2 className="w-4 h-4" /> V1.0 现在就能精准做到
          </div>
          <ul className="space-y-1.5 text-zinc-200">
            <li>• 真实 <span className="font-mono-num text-white">cm/360°</span> + 游戏真实 FOV（CS2 106.26°/4:3 拉伸，瓦锁定 103°）3/6 球 3D 靶场与 3 分钟热手</li>
            <li>• 三段运动学切分 + 物理阻尼系数 ζ + 拉枪速度波形 v(t) + 左右/上下不对称与开枪前 50ms 点击带偏</li>
            <li>• 30fps 三通道本地视频追踪（准星自动锁点 + 全画面 3D 场景亚像素光流 + 亚像素加权多球融合），低置信度自动拒答</li>
            <li>• 41 位 CS2 & 瓦职业样本快照对比、16 种枪法 MBTI、5 阶机械成长路线与基友零服务器 PK</li>
          </ul>
        </div>

        <div className="bg-[#FF2A4B]/10 border border-[#FF2A4B]/30 rounded-lg p-4">
          <div className="flex items-center gap-1.5 text-[#FF2A4B] font-bold mb-2">
            <XCircle className="w-4 h-4" /> 目前明确做不到（绝不吹牛糊弄）
          </div>
          <ul className="space-y-1.5 text-zinc-200">
            <li>• 看不懂特效繁杂的实战排位录屏（纯本地算法绝不瞎猜编造）</li>
            <li>• 网页看不到你真实手部动作（依赖 01 握姿与手腕向导；纯本地摄像头手部追踪排在 V1.1）</li>
            <li>• 不存在“一键算出全宇宙唯一神仙灵敏度”——我们只提供可复测验证的 A/B 排查假设</li>
            <li>• 仅评估纯机械控鼠素养，不替代实战意识、急停身法与道具配合</li>
          </ul>
        </div>

        <div className="bg-cyan-950/20 border border-[#00F0FF]/30 rounded-lg p-4">
          <div className="flex items-center gap-1.5 text-[#00F0FF] font-bold mb-2">
            <Rocket className="w-4 h-4" /> 合规红线与开源路线图
          </div>
          <ul className="space-y-1.5 text-zinc-200">
            <li>• <strong>零封号风险</strong>：纯本地运行，绝不读取游戏内存、绝不注入进程、绝不修改鼠标驱动</li>
            <li>• <strong>V1.1 规划</strong>：CS2 `.dem` 离线回放解析 + 浏览器本地 MediaPipe 手部发力追踪</li>
            <li>• <strong>V1.2 规划</strong>：扩展 Apex / OW2 / 三角洲 + 社区 PR 模板与英文双语</li>
            <li className="text-amber-300 flex items-start gap-1.5 pt-1">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>独立开源工具，与 Valve / Riot / Aimlabs / KovaaK&apos;s 及所有职业选手无隶属或背书关系；人体工学建议非医疗诊断。</span>
            </li>
          </ul>
        </div>
      </div>
    </DetailModal>
  );
};
