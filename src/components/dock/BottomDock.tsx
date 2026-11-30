import React from 'react';
import { ProductTier, User } from '../../types';
import { AppIcon } from '../common/AppIcon';

export type NavTab = 'home' | 'search' | 'friends' | 'create' | 'stories' | 'reels' | 'profile';

interface BottomDockProps {
  activeTab?: NavTab;
  onTabChange?: (tab: NavTab) => void;
  onStartCreate: (tier?: ProductTier) => void;
  onOpenSearch?: () => void;
  onOpenFriends?: () => void;
  onOpenStories?: () => void;
  onOpenReels?: () => void; // backwards-compatible alias
  onOpenAccount?: () => void;
  onHomeClick?: () => void;
  selectedTier?: ProductTier;
  onChangeSelectedTier?: (tier: ProductTier) => void;
  currentUser?: User | null;
  pendingRequestsCount?: number;
}

export const BottomDock: React.FC<BottomDockProps> = ({
  activeTab = 'home',
  onTabChange,
  onStartCreate,
  onOpenSearch,
  onOpenFriends,
  onOpenStories,
  onOpenReels,
  onOpenAccount,
  onHomeClick,
  selectedTier = 'big_pop',
  currentUser,
  pendingRequestsCount = 0,
}) => {
  const handleHome = () => {
    onTabChange?.('home');
    onHomeClick?.();
  };

  const handleSearch = () => {
    onTabChange?.('search');
    onOpenSearch?.();
  };

  const handleFriends = () => {
    onTabChange?.('friends');
    onOpenFriends?.();
  };

  const handleCreate = () => {
    onTabChange?.('create');
    onStartCreate(selectedTier);
  };

  const handleStories = () => {
    onTabChange?.('stories');
    if (onOpenStories) {
      onOpenStories();
    } else if (onOpenReels) {
      onOpenReels();
    }
  };

  const handleProfile = () => {
    onTabChange?.('profile');
    onOpenAccount?.();
  };

  return (
    <nav
      role="navigation"
      aria-label="Navigation Dock"
      className="fixed bottom-3 sm:bottom-4 inset-x-0 z-40 pointer-events-none flex justify-center px-3 sm:px-4 pb-safe"
    >
      {/* Outer Floating Island Shell */}
      <div className="pointer-events-auto w-full max-w-sm sm:max-w-md">
        <div className="bg-black/85 dark:bg-[#0c0d14]/90 backdrop-blur-xl border border-white/15 rounded-full shadow-2xl shadow-black/80 px-2.5 py-1.5 sm:px-4 sm:py-2 flex items-center justify-between">
          
          {/* 1. Home Tab */}
          <button
            type="button"
            onClick={handleHome}
            className={`flex flex-col items-center justify-center w-10 h-10 sm:w-12 sm:h-11 rounded-full transition-all cursor-pointer ${
              activeTab === 'home'
                ? 'text-white scale-105'
                : 'text-slate-400 hover:text-white active:scale-90'
            }`}
            title="Home Wall"
            aria-label="Home"
          >
            <AppIcon name="home" size={20} fill={activeTab === 'home' ? 'currentColor' : 'none'} />
            <span className={`w-1 h-1 rounded-full bg-white mt-1 transition-opacity ${activeTab === 'home' ? 'opacity-100' : 'opacity-0'}`} />
          </button>

          {/* 2. Stories Tab */}
          <button
            type="button"
            onClick={handleStories}
            className={`flex flex-col items-center justify-center w-10 h-10 sm:w-12 sm:h-11 rounded-full transition-all cursor-pointer ${
              activeTab === 'stories' || (activeTab as string) === 'reels'
                ? 'text-[#FF2E93] scale-105'
                : 'text-slate-400 hover:text-white active:scale-90'
            }`}
            title="Pop Stories (Watch All Pops)"
            aria-label="Stories"
          >
            <AppIcon name="stories" size={20} />
            <span className={`w-1 h-1 rounded-full bg-[#FF2E93] mt-1 transition-opacity ${activeTab === 'stories' || (activeTab as string) === 'reels' ? 'opacity-100' : 'opacity-0'}`} />
          </button>

          {/* 3. Center Create (+) Button */}
          <button
            type="button"
            onClick={handleCreate}
            className="group relative flex items-center justify-center w-10 h-10 sm:w-12 sm:h-11 cursor-pointer transition-transform active:scale-90"
            title="Add Your Spot"
            aria-label="Create Pop"
          >
            <div className="w-9 h-9 sm:w-9.5 sm:h-9.5 rounded-xl bg-gradient-to-tr from-[#FF2E93] to-[#FF007F] hover:from-[#FF45A2] hover:to-[#FF1493] text-white flex items-center justify-center shadow-lg shadow-pink-500/30 group-hover:shadow-pink-500/60 transition-all border border-white/20">
              <AppIcon name="plus" size={19} strokeWidth={2.4} />
            </div>
          </button>

          {/* 4. Friends Tab - Only shown when logged in */}
          {currentUser && (
            <button
              type="button"
              onClick={handleFriends}
              className={`relative flex flex-col items-center justify-center w-10 h-10 sm:w-12 sm:h-11 rounded-full transition-all cursor-pointer ${
                activeTab === 'friends'
                  ? 'text-[#00F0FF] scale-105'
                  : 'text-slate-400 hover:text-white active:scale-90'
              }`}
              title="Friends & Connections"
              aria-label="Friends"
            >
              <div className="relative">
                <AppIcon name="friends" size={20} />
                {pendingRequestsCount > 0 && (
                  <span className="absolute -top-1 -right-2 min-w-3.5 h-3.5 px-0.5 rounded-full bg-[#FF2E93] text-white text-[8px] font-black flex items-center justify-center animate-pulse">
                    {pendingRequestsCount > 9 ? '9+' : pendingRequestsCount}
                  </span>
                )}
              </div>
              <span className={`w-1 h-1 rounded-full bg-[#00F0FF] mt-1 transition-opacity ${activeTab === 'friends' ? 'opacity-100' : 'opacity-0'}`} />
            </button>
          )}

          {/* 5. Search / Explore Tab */}
          <button
            type="button"
            onClick={handleSearch}
            className={`flex flex-col items-center justify-center w-10 h-10 sm:w-12 sm:h-11 rounded-full transition-all cursor-pointer ${
              activeTab === 'search'
                ? 'text-white scale-105'
                : 'text-slate-400 hover:text-white active:scale-90'
            }`}
            title="Search & Explore"
            aria-label="Search"
          >
            <AppIcon name="search" size={20} />
            <span className={`w-1 h-1 rounded-full bg-white mt-1 transition-opacity ${activeTab === 'search' ? 'opacity-100' : 'opacity-0'}`} />
          </button>

          {/* 6. My Account / Profile Tab (or Sign In when guest) */}
          {currentUser ? (
            <button
              type="button"
              onClick={handleProfile}
              className={`flex flex-col items-center justify-center w-10 h-10 sm:w-12 sm:h-11 rounded-full transition-all cursor-pointer ${
                activeTab === 'profile'
                  ? 'text-white scale-105'
                  : 'text-slate-400 hover:text-white active:scale-90'
              }`}
              title={`@${currentUser.username}`}
              aria-label="My Account"
            >
              <div className="w-5.5 h-5.5 sm:w-6 sm:h-6 rounded-full bg-gradient-to-tr from-[#FF2E93] to-purple-500 text-white flex items-center justify-center text-[10px] sm:text-xs font-black shadow-xs ring-1 ring-white/40">
                {currentUser.username?.[0]?.toUpperCase() || 'U'}
              </div>
              <span className={`w-1 h-1 rounded-full bg-white mt-1 transition-opacity ${activeTab === 'profile' ? 'opacity-100' : 'opacity-0'}`} />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleProfile}
              className="px-3 py-1.5 rounded-full bg-gradient-to-r from-[#FF2E93] to-purple-600 text-white text-xs font-bold shadow-xs active:scale-95 transition-all cursor-pointer flex items-center gap-1"
              title="Sign in or create an account"
              aria-label="Sign In"
            >
              <AppIcon name="log-in" size={13} />
              <span>Sign In</span>
            </button>
          )}

        </div>
      </div>
    </nav>
  );
};
