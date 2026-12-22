import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface Props {
  title: string;
  subtitle?: string;
  badge?: string;
  onClose: () => void;
  children: React.ReactNode;
}

export const DetailModal: React.FC<Props> = ({ title, subtitle, badge, onClose, children }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="hud-panel-red w-full max-w-2xl max-h-[86vh] flex flex-col overflow-hidden page-enter"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-white/10 bg-black/35 flex items-start justify-between gap-3 shrink-0">
          <div>
            {badge && (
              <span className="inline-flex items-center gap-1.5 text-[10px] font-mono-num px-2.5 py-0.5 rounded-full bg-[#FF2A4B]/18 border border-[#FF2A4B]/40 text-[#FF2A4B] mb-1.5">
                {badge}
              </span>
            )}
            <h3 className="text-lg font-extrabold text-white tracking-tight">{title}</h3>
            {subtitle && <p className="text-xs text-zinc-400 mt-0.5">{subtitle}</p>}
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white border border-white/10 cursor-pointer"
            aria-label="关闭详情"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-4 text-xs leading-relaxed text-zinc-200">
          {children}
        </div>
      </div>
    </div>
  );
};
