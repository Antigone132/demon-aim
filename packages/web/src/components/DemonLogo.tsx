import React from 'react';

export const DemonLogo: React.FC<{ className?: string }> = ({ className = 'w-9 h-9' }) => (
  <svg viewBox="0 0 64 64" fill="none" className={className} aria-label="恶魔瞄准 DemonAim Logo">
    <defs>
      <linearGradient id="demonRed" x1="8" y1="6" x2="56" y2="58" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FF2A4B" />
        <stop offset="100%" stopColor="#991129" />
      </linearGradient>
    </defs>
    {/* Demon horns framing tactical reticle */}
    <path
      d="M12 24C8 14 14 7 20 5C17 11 19 17 24 20"
      stroke="url(#demonRed)"
      strokeWidth="3.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M52 24C56 14 50 7 44 5C47 11 45 17 40 20"
      stroke="url(#demonRed)"
      strokeWidth="3.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    {/* Outer chamfered scope ring */}
    <polygon
      points="32,12 49,22 49,44 32,54 15,44 15,22"
      stroke="#FF2A4B"
      strokeWidth="2.2"
      fill="rgba(255,42,75,0.08)"
    />
    {/* Crosshair ticks */}
    <line x1="32" y1="7" x2="32" y2="21" stroke="#00F0FF" strokeWidth="2" />
    <line x1="32" y1="45" x2="32" y2="59" stroke="#00F0FF" strokeWidth="2" />
    <line x1="9" y1="33" x2="21" y2="33" stroke="#00F0FF" strokeWidth="2" />
    <line x1="43" y1="33" x2="55" y2="33" stroke="#00F0FF" strokeWidth="2" />
    {/* Center crimson aim dot */}
    <circle cx="32" cy="33" r="3.6" fill="#FF2A4B" />
  </svg>
);
