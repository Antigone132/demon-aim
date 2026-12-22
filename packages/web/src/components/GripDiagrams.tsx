import React from 'react';

/**
 * Detailed top-down 1-3-1 Three-Finger Grip tactical anatomical diagram
 * (used for 1-3-1 grip card alongside the 7 high-res 3D studio renders).
 */
export const Grip131Diagram: React.FC = () => (
  <svg viewBox="0 0 320 240" className="w-full h-full bg-[#0B0D12]" fill="none" aria-label="1-3-1 三指握俯视解剖图">
    <defs>
      <radialGradient id="glowRed131" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="#FF2A4B" stopOpacity="0.95" />
        <stop offset="100%" stopColor="#FF2A4B" stopOpacity="0" />
      </radialGradient>
    </defs>
    {/* Subtle studio grid */}
    <line x1="160" y1="14" x2="160" y2="226" stroke="#00F0FF" strokeWidth="1.2" strokeDasharray="4 4" opacity="0.55" />
    {/* Brandless symmetrical gaming mouse top silhouette */}
    <rect x="108" y="34" width="104" height="162" rx="44" fill="#181B22" stroke="#3F4554" strokeWidth="2.2" />
    {/* Left / Right button seam */}
    <path d="M109 102 L211 102" stroke="#2D323E" strokeWidth="1.5" />
    <path d="M160 34 L160 102" stroke="#2D323E" strokeWidth="1.5" />
    {/* Scroll wheel */}
    <rect x="153" y="50" width="14" height="28" rx="6" fill="#0D0F14" stroke="#00F0FF" strokeWidth="1.5" />

    {/* Thumb on left side (1) */}
    <path d="M84 176 C84 146 92 126 105 112" stroke="#D4D4D8" strokeWidth="14" strokeLinecap="round" opacity="0.88" />
    <circle cx="105" cy="114" r="14" fill="url(#glowRed131)" />

    {/* THREE fingers clearly on top: Index (LMB), Middle (Wheel), Ring (RMB) */}
    <path d="M126 190 C124 148 124 110 131 66" stroke="#E4E4E7" strokeWidth="13" strokeLinecap="round" opacity="0.9" />
    <circle cx="131" cy="64" r="14" fill="url(#glowRed131)" />

    <path d="M160 194 C160 148 160 104 160 64" stroke="#F4F4F5" strokeWidth="13.5" strokeLinecap="round" opacity="0.92" />
    <circle cx="160" cy="64" r="15" fill="url(#glowRed131)" />

    <path d="M192 190 C194 148 194 110 189 68" stroke="#E4E4E7" strokeWidth="13" strokeLinecap="round" opacity="0.9" />
    <circle cx="189" cy="66" r="14" fill="url(#glowRed131)" />

    {/* Pinky stabilizing right side (1) */}
    <path d="M230 180 C230 152 224 132 214 118" stroke="#D4D4D8" strokeWidth="11.5" strokeLinecap="round" opacity="0.85" />
    <circle cx="214" cy="118" r="13" fill="url(#glowRed131)" />

    {/* Wrist/palm base */}
    <path d="M104 224 C104 188 126 172 160 172 C194 172 216 188 216 224" fill="#1F242E" stroke="#71717A" strokeWidth="2" />

    {/* Crisp technical labels */}
    <text x="20" y="116" fill="#00F0FF" fontSize="11" fontFamily="monospace">1 · 拇指</text>
    <text x="114" y="24" fill="#FF2A4B" fontSize="11" fontFamily="monospace">3 · 食 / 中(滚轮) / 无名</text>
    <text x="242" y="122" fill="#00F0FF" fontSize="11" fontFamily="monospace">1 · 小指</text>
  </svg>
);
