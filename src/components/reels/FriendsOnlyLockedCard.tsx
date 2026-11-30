import React from 'react';
import { AppIcon } from '../common/AppIcon';

export interface FriendsOnlyLockedCardProps {
  creatorName?: string;
  isRequested?: boolean;
  isPreviewing?: boolean;
  onRequestFollow: () => void;
  onTogglePreview?: () => void;
  className?: string;
}

export const FriendsOnlyLockedCard: React.FC<FriendsOnlyLockedCardProps> = ({
  creatorName = 'creator',
  isRequested = false,
  isPreviewing = false,
  onRequestFollow,
  onTogglePreview,
  className = '',
}) => {
  return (
    <div
      className={`relative w-full max-w-[340px] xs:max-w-[360px] rounded-[30px] p-6 pt-7 bg-[#130E26]/90 backdrop-blur-2xl border border-pink-500/50 shadow-[0_0_40px_rgba(255,46,147,0.28),inset_0_0_24px_rgba(255,46,147,0.12)] flex flex-col items-center text-center select-none overflow-hidden transition-all duration-300 ${className}`}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Top Washi Tape Accent */}
      <div
        className="absolute -top-3 left-1/2 -translate-x-1/2 w-28 h-6 bg-white/25 backdrop-blur-md border-y border-white/40 shadow-sm rounded-xs -rotate-1 z-30 pointer-events-none"
        style={{
          boxShadow: '0 2px 6px rgba(0,0,0,0.25)',
        }}
      />

      {/* Mini Polaroid & 3D Padlock Stage */}
      <div className="relative mt-1 mb-4 flex items-center justify-center">
        {/* Tilted Polaroid Frame */}
        <div className="relative transform -rotate-3 p-2.5 pb-6 bg-white/95 rounded-2xl shadow-[0_16px_32px_rgba(0,0,0,0.65)] transition-transform duration-300 hover:rotate-0">
          {/* Inside Photo View: Night Sky, Mountains & Padlock */}
          <div className="relative w-40 sm:w-44 h-28 rounded-xl bg-gradient-to-b from-[#180E2B] via-[#2F1242] to-[#5A1452] overflow-hidden flex items-center justify-center">
            {/* Stars / Twinkle Dots */}
            <div className="absolute inset-0 pointer-events-none opacity-80">
              <span className="absolute top-2 left-4 w-1 h-1 rounded-full bg-white/90 shadow-[0_0_4px_#fff]" />
              <span className="absolute top-6 left-12 w-0.5 h-0.5 rounded-full bg-white/70" />
              <span className="absolute top-3 right-10 w-1 h-1 rounded-full bg-white/80 shadow-[0_0_3px_#fff]" />
              <span className="absolute top-8 right-6 w-0.5 h-0.5 rounded-full bg-white/60" />
              <span className="absolute top-10 left-6 w-0.5 h-0.5 rounded-full bg-white/60" />
            </div>

            {/* Crescent Moon */}
            <svg
              className="absolute top-2.5 right-6 w-5 h-5 text-indigo-100/90 drop-shadow-[0_0_6px_rgba(255,255,255,0.7)]"
              viewBox="0 0 24 24"
              fill="currentColor"
            >
              <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
            </svg>

            {/* Stylized Mountain Ridge Silhouettes */}
            <svg
              className="absolute bottom-0 inset-x-0 w-full h-12 text-[#9B1E64]/80 pointer-events-none"
              viewBox="0 0 100 40"
              preserveAspectRatio="none"
            >
              <path
                d="M0 40 L20 18 L45 32 L70 12 L100 40 Z"
                fill="currentColor"
                opacity="0.85"
              />
              <path
                d="M15 40 L38 22 L62 35 L88 20 L100 40 Z"
                fill="#FF2E93"
                opacity="0.4"
              />
            </svg>

            {/* 3D Glowing Padlock */}
            <div className="relative z-10 flex flex-col items-center drop-shadow-[0_8px_16px_rgba(0,0,0,0.5)]">
              {/* Shackle */}
              <div className="w-7 h-6 rounded-t-full border-[3.5px] border-[#FED7AA] bg-transparent shadow-[0_0_8px_rgba(254,215,170,0.6)] -mb-1" />
              {/* Lock Body */}
              <div className="w-10 h-8.5 rounded-xl bg-gradient-to-br from-[#FDBA74] via-[#F472B6] to-[#DB2777] p-1 flex items-center justify-center shadow-[0_4px_14px_rgba(219,39,119,0.55),inset_0_1px_2px_rgba(255,255,255,0.6)]">
                {/* Keyhole */}
                <div className="flex flex-col items-center">
                  <span className="w-2 h-2 rounded-full bg-[#4A044E]" />
                  <span className="w-1 h-2 bg-[#4A044E] rounded-b-sm -mt-0.5" />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Top-Right Sparkle Doodle Rays (\ | /) */}
        <div className="absolute -top-1 -right-3 text-white pointer-events-none">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
            <line x1="4" y1="18" x2="1" y2="15" />
            <line x1="8" y1="12" x2="6" y2="7" />
            <line x1="14" y1="14" x2="19" y2="11" />
          </svg>
        </div>
      </div>

      {/* Title with Gradient Friends Icon */}
      <div className="flex items-center justify-center gap-2 mt-1">
        <div className="text-[#FF2E93] drop-shadow-[0_0_8px_rgba(255,46,147,0.7)] flex items-center">
          <AppIcon name="users" size={22} className="stroke-[2.2]" />
        </div>
        <h3 className="text-xl font-extrabold text-white font-outfit tracking-tight">
          Friends Only Pop
        </h3>
      </div>

      {/* Subtitle */}
      <p className="text-xs text-white/75 max-w-[270px] mt-2 leading-relaxed font-medium">
        Request to follow <span className="text-white font-semibold">@{creatorName}</span> — they must accept before this Pop unlocks.
      </p>

      {/* Primary CTA Button: Request to Follow */}
      {isRequested ? (
        <div className="mt-5 w-full max-w-[260px] py-2.5 px-4 rounded-full bg-amber-500/20 border border-amber-400/50 text-amber-300 text-xs font-bold flex items-center justify-center gap-2 shadow-lg shadow-amber-500/20">
          <span>⏳</span>
          <span>Request Sent — Waiting for @{creatorName}</span>
        </div>
      ) : (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRequestFollow();
          }}
          className="mt-5 w-full max-w-[260px] py-3 px-6 rounded-full bg-gradient-to-r from-[#FF2E93] via-[#D81B7F] to-[#7928CA] hover:from-[#FF4EAA] hover:to-[#8E34DF] active:scale-95 text-white font-bold text-sm tracking-wide shadow-[0_4px_24px_rgba(255,46,147,0.45)] hover:shadow-[0_6px_28px_rgba(255,46,147,0.6)] transition-all cursor-pointer flex items-center justify-center gap-2"
        >
          <AppIcon name="user-plus" size={17} />
          <span>Request to Follow</span>
        </button>
      )}

      {/* Secondary Action: Preview (Blurred) Toggle */}
      {onTogglePreview && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onTogglePreview();
          }}
          className="mt-3.5 py-2 px-4 rounded-full bg-white/[0.08] hover:bg-white/[0.14] border border-white/20 text-white/85 hover:text-white text-xs font-semibold backdrop-blur-md active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer shadow-sm"
        >
          <AppIcon name={isPreviewing ? 'eye-off' : 'eye'} size={15} />
          <span>{isPreviewing ? 'Hide Preview' : 'Preview (Blurred)'}</span>
        </button>
      )}

      {/* Bottom Subtle Violet Wave Accents */}
      <div className="absolute -bottom-2 inset-x-0 h-14 pointer-events-none opacity-45 overflow-hidden">
        <svg
          viewBox="0 0 360 80"
          className="w-full h-full text-purple-600/70"
          preserveAspectRatio="none"
          fill="none"
        >
          <path
            d="M0 50 C 90 20, 180 75, 270 35 C 320 15, 350 40, 360 55 L360 80 L0 80 Z"
            fill="currentColor"
          />
          <path
            d="M0 60 C 100 40, 200 80, 300 45 L360 70 L360 80 L0 80 Z"
            fill="#FF2E93"
            opacity="0.3"
          />
        </svg>
      </div>
    </div>
  );
};
