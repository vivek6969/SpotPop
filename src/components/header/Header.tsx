import React from 'react';
import { User, CanvasStats } from '../../types';
import { SpotPopLogo } from '../brand/SpotPopLogo';
import { PWAInstallButton } from '../pwa/PWAInstallButton';
import { AppIcon } from '../common/AppIcon';

interface HeaderProps {
  stats?: CanvasStats | null;
  currentUser?: User | null;
  unreadActivityCount?: number;
  pendingRequestsCount?: number;
  onOpenSearch: () => void;
  onOpenFriends?: () => void;
  onOpenActivity: () => void;
  onOpenAccount: () => void;
  onOpenAdmin: () => void;
  onHomeClick?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  stats,
  currentUser,
  unreadActivityCount = 0,
  pendingRequestsCount = 0,
  onOpenSearch,
  onOpenFriends,
  onOpenActivity,
  onOpenAccount,
  onOpenAdmin,
  onHomeClick,
}) => {
  return (
    <header className="fixed top-0 left-0 right-0 z-40 pointer-events-none pt-safe">
      {/* Main Top Nav Bar */}
      <div className="w-full bg-[#090A0F]/85 backdrop-blur-md border-b border-white/10 pointer-events-auto">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          {/* Brand Logo with Icon & Text */}
          <div
            className="flex items-center cursor-pointer select-none py-1 hover:scale-105 active:scale-95 transition-transform"
            onClick={() => {
              if (onHomeClick) {
                onHomeClick();
              } else if (window.location.search || window.location.pathname !== '/') {
                window.location.href = '/';
              }
            }}
            title="SpotPop Home"
          >
            <SpotPopLogo variant="full" size={32} />
          </div>

          {/* Action Controls */}
          <div className="flex items-center gap-2 sm:gap-3">
            {/* PWA 1-Tap Install Button */}
            <PWAInstallButton />

            {/* Search Trigger */}
            <button
              onClick={onOpenSearch}
              className="w-11 h-11 rounded-full bg-white/5 hover:bg-white/10 active:scale-95 border border-white/10 text-slate-200 hover:text-white flex items-center justify-center transition-all cursor-pointer"
              title="Search spots, creators and tags"
              aria-label="Search"
            >
              <AppIcon name="search" size={20} />
            </button>

            {/* Dedicated Friends Trigger */}
            <button
              onClick={onOpenFriends}
              className="relative w-11 h-11 rounded-full bg-white/5 hover:bg-white/10 active:scale-95 border border-white/10 text-slate-200 hover:text-white flex items-center justify-center transition-all cursor-pointer"
              title="Friends & Connections"
              aria-label="Friends"
            >
              <AppIcon name="friends" size={20} />
              {pendingRequestsCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-[#00F0FF] text-black text-[9px] font-black flex items-center justify-center animate-pulse shadow-sm">
                  {pendingRequestsCount > 9 ? '9+' : pendingRequestsCount}
                </span>
              )}
            </button>

            {/* Activity Bell Trigger */}
            <button
              onClick={onOpenActivity}
              className="relative w-11 h-11 rounded-full bg-white/5 hover:bg-white/10 active:scale-95 border border-white/10 text-slate-200 hover:text-white flex items-center justify-center transition-all cursor-pointer"
              title="Live Canvas Activity"
              aria-label="Activity Feed"
            >
              <AppIcon name="bell" size={20} />
              {/* Unread pink indicator badge */}
              {unreadActivityCount > 0 ? (
                <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-[#FF2E93] ring-2 ring-[#090A0F] text-[9px] font-bold text-white flex items-center justify-center animate-pulse">
                  {unreadActivityCount > 9 ? '9+' : unreadActivityCount}
                </span>
              ) : null}
            </button>

            {/* User Account / Login */}
            <button
              onClick={onOpenAccount}
              className="w-11 h-11 rounded-full bg-white/5 hover:bg-white/10 active:scale-95 border border-white/10 text-slate-200 hover:text-white flex items-center justify-center transition-all overflow-hidden cursor-pointer"
              title={currentUser ? currentUser.displayName : 'Sign In'}
              aria-label="Account"
            >
              {currentUser?.avatarUrl ? (
                <img src={currentUser.avatarUrl} alt={currentUser.displayName} className="w-full h-full object-cover" />
              ) : (
                <AppIcon name="user" size={20} />
              )}
            </button>

            {/* Admin shortcut if logged in as admin */}
            {currentUser?.role === 'admin' && (
              <button
                onClick={onOpenAdmin}
                className="min-h-11 px-3 py-1.5 text-xs font-bold rounded-xl bg-yellow-400 text-black hover:bg-yellow-300 transition-colors uppercase tracking-wider flex items-center gap-1.5 justify-center cursor-pointer"
              >
                <AppIcon name="shield" size={14} />
                <span>Admin</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};
