import React, { useState } from 'react';
import { KeyRound, ShieldCheck, X } from 'lucide-react';
import type { ByokConfig } from '../lib/storage';

interface Props {
  config: ByokConfig;
  onSave: (cfg: ByokConfig) => void;
  onClose: () => void;
}

const PRESETS: Omit<ByokConfig, 'apiKey'>[] = [
  { providerLabel: 'DeepSeek 官方 API', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  { providerLabel: 'OpenAI 官方 API', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  { providerLabel: '通义千问 (兼容模式)', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus' },
  { providerLabel: '本地免费 Ollama', baseUrl: 'http://localhost:11434/v1', model: 'qwen2.5:7b' },
];

export const ByokModal: React.FC<Props> = ({ config, onSave, onClose }) => {
  const [draft, setDraft] = useState<ByokConfig>(config);

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="hud-panel-red hud-cut w-full max-w-lg p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2 text-base font-bold text-white">
            <KeyRound className="w-5 h-5 text-[#00F0FF]" />
            BYOK 可选 AI 教练接入（用户自备官方 Key）
          </div>
          <button onClick={onClose} className="text-zinc-400 hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-3 bg-emerald-950/25 border border-emerald-500/30 text-xs text-emerald-200 mb-4 flex items-start gap-2 leading-relaxed">
          <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
          <span>
            本网站所有核心诊断 100% 免费离线运行。此设置完全可选：你的 Key <strong>仅存在你自己的浏览器 localStorage</strong>，请求直连你选的官方接口或本机 Ollama，不经过任何第三方中转服务器。
          </span>
        </div>

        <div className="mb-3">
          <div className="text-xs text-zinc-400 mb-1.5">快速选择官方兼容预设：</div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            {PRESETS.map((p) => (
              <button
                key={p.providerLabel}
                onClick={() => setDraft({ ...draft, ...p })}
                className={`px-2.5 py-2 border text-left cursor-pointer ${
                  draft.baseUrl === p.baseUrl
                    ? 'border-[#00F0FF] bg-[#00F0FF]/15 text-white'
                    : 'border-white/10 bg-black/40 text-zinc-400'
                }`}
              >
                {p.providerLabel}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-3 text-xs">
          <div>
            <label className="block text-zinc-400 mb-1">API Base URL（OpenAI 兼容格式）</label>
            <input
              type="text"
              value={draft.baseUrl}
              onChange={(e) => setDraft({ ...draft, baseUrl: e.target.value })}
              className="w-full bg-black/60 border border-white/15 px-3 py-2 text-white font-mono-num"
            />
          </div>
          <div>
            <label className="block text-zinc-400 mb-1">Model 模型名</label>
            <input
              type="text"
              value={draft.model}
              onChange={(e) => setDraft({ ...draft, model: e.target.value })}
              className="w-full bg-black/60 border border-white/15 px-3 py-2 text-white font-mono-num"
            />
          </div>
          <div>
            <label className="block text-zinc-400 mb-1">API Key（本地 Ollama 可留空）</label>
            <input
              type="password"
              value={draft.apiKey}
              onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
              placeholder="sk-..."
              className="w-full bg-black/60 border border-white/15 px-3 py-2 text-white font-mono-num"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 mt-5 pt-4 border-t border-white/10">
          <button
            onClick={onClose}
            className="px-4 py-2 border border-white/15 text-xs text-zinc-300 cursor-pointer"
          >
            取消
          </button>
          <button
            onClick={() => {
              onSave(draft);
              onClose();
            }}
            className="px-5 py-2 bg-[#FF2A4B] hover:bg-[#ff3d5c] text-white text-xs font-bold cursor-pointer"
          >
            仅保存到本地浏览器
          </button>
        </div>
      </div>
    </div>
  );
};
