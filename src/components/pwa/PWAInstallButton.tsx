import React, { useState } from 'react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { AppIcon } from '../common/AppIcon';

interface PWAInstallButtonProps {
  className?: string;
  variant?: 'compact' | 'card';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ className = '', variant = 'compact' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  // If already running as an installed PWA, hide the button
  if (isInstalled) {
    return null;
  }

  const iosGuideModal = showIOSGuide ? (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-sm rounded-2xl bg-[#12141F] border border-white/15 p-6 shadow-2xl text-left">
        <h3 className="text-base font-bold text-white font-outfit">Install SpotPop on iPhone / iPad</h3>
        <p className="mt-2.5 text-xs text-slate-300 leading-relaxed">
          1. Tap the <strong className="text-white">Share</strong> icon in the bottom Safari bar.<br />
          2. Scroll down and tap <strong className="text-[#FF2E93]">Add to Home Screen</strong>.<br />
          3. Open SpotPop directly from your home screen!
        </p>
        <button
          onClick={() => setShowIOSGuide(false)}
          className="mt-4 w-full rounded-xl bg-white/10 hover:bg-white/20 py-2.5 text-xs font-bold text-white transition-colors"
        >
          Got It
        </button>
      </div>
    </div>
  ) : null;

  if (variant === 'card') {
    if (!isInstallable && !isIOS) {
      return null;
    }
    return (
      <>
        <div className={`p-3.5 rounded-2xl bg-gradient-to-r from-pink-500/10 via-purple-500/10 to-cyan-500/10 border border-white/10 flex items-center justify-between gap-3 ${className}`}>
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#FF2E93]/20 border border-[#FF2E93]/30 flex items-center justify-center text-[#FF2E93] shrink-0">
              <AppIcon name="download" size={18} />
            </div>
            <div className="min-w-0">
              <h4 className="text-xs font-bold text-white tracking-tight">Install SpotPop App</h4>
              <p className="text-[11px] text-slate-400 truncate">1-tap home screen access & full screen mode</p>
            </div>
          </div>
          <button
            type="button"
            onClick={isIOS ? () => setShowIOSGuide(true) : install}
            className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-[#FF2E93] to-purple-600 hover:from-[#FF007F] hover:to-purple-500 text-white font-bold text-xs shrink-0 shadow-md transition-all active:scale-95 cursor-pointer"
          >
            Install
          </button>
        </div>
        {iosGuideModal}
      </>
    );
  }

  // Chromium / Android / Desktop flow
  if (isInstallable) {
    return (
      <button
        onClick={install}
        className={`flex items-center gap-1.5 rounded-full bg-white/10 hover:bg-white/15 px-3 py-1.5 text-xs font-semibold text-white shadow-xs border border-white/10 active:scale-95 transition-all cursor-pointer ${className}`}
        title="Install SpotPop as Web App"
      >
        <AppIcon name="download" size={14} className="text-[#FF2E93]" />
        <span>Install App</span>
      </button>
    );
  }

  // iOS Safari flow
  if (isIOS) {
    return (
      <>
        <button
          onClick={() => setShowIOSGuide(true)}
          className={`flex items-center gap-1.5 rounded-full bg-white/10 hover:bg-white/15 px-3 py-1.5 text-xs font-semibold text-white shadow-xs border border-white/10 active:scale-95 transition-all cursor-pointer ${className}`}
        >
          <AppIcon name="smartphone" size={14} className="text-[#00F0FF]" />
          <span>Install App</span>
        </button>

        {iosGuideModal}
      </>
    );
  }

  return null;
};
