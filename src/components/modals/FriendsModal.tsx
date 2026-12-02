import React, { useState, useEffect, useRef } from 'react';
import confetti from 'canvas-confetti';
import { User, Spot, FollowRequestItem } from '../../types';
import { api } from '../../services/api';
import { AppIcon } from '../common/AppIcon';

interface FriendsModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: User | null;
  authToken?: string | null;
  allSpots: Spot[];
  onSelectSpot: (spot: Spot) => void;
  onOpenCreatorProfile?: (username: string) => void;
  onRequireLogin?: () => void;
  onFollowChange?: (creatorName: string, isFollowing: boolean) => void;
  onRefreshSpots?: () => void;
}

type NetworkUser = { id: string; username: string; displayName: string; avatarUrl?: string };
type DiscoverUser = { id: string; username: string; displayName: string; avatarUrl?: string; spotCount: number };

export const FriendsModal: React.FC<FriendsModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  authToken,
  allSpots,
  onSelectSpot,
  onOpenCreatorProfile,
  onRequireLogin,
  onFollowChange,
  onRefreshSpots,
}) => {
  const [activeTab, setActiveTab] = useState<'friends' | 'requests' | 'feed' | 'discover'>('friends');
  const [friendsSubTab, setFriendsSubTab] = useState<'following' | 'followers'>('following');
  const [following, setFollowing] = useState<NetworkUser[]>([]);
  const [followers, setFollowers] = useState<NetworkUser[]>([]);
  const [requests, setRequests] = useState<FollowRequestItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [discoverResults, setDiscoverResults] = useState<DiscoverUser[]>([]);
  const [loadingDiscover, setLoadingDiscover] = useState(false);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [optimisticFollowing, setOptimisticFollowing] = useState<Set<string>>(new Set());
  const [optimisticRequested, setOptimisticRequested] = useState<Set<string>>(new Set());
  const [justFollowedAnimationId, setJustFollowedAnimationId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);

  const isSelfUser = (u?: { id?: string; username?: string; displayName?: string } | string | null): boolean => {
    if (!u) return false;
    const cur = currentUser || (() => {
      try {
        const saved = localStorage.getItem('spotpop_user');
        return saved ? JSON.parse(saved) : null;
      } catch {
        return null;
      }
    })();
    if (!cur) return false;

    const norm = (s?: string | null) => (s || '').trim().toLowerCase().replace(/[@\s\-_]/g, '');
    const curU = norm(cur.username);
    const curD = norm(cur.displayName);
    const curId = norm(cur.id);

    let targetU = '';
    let targetD = '';
    let targetId = '';

    if (typeof u === 'string') {
      targetU = norm(u);
      targetD = targetU;
      targetId = targetU;
    } else {
      targetU = norm(u.username);
      targetD = norm(u.displayName);
      targetId = norm(u.id);
    }

    return Boolean(
      (curU && (curU === targetU || curU === targetD || curU === targetId)) ||
      (curId && (curId === targetId || curId === targetU || curId === `usr${targetU}`)) ||
      (curD && (curD === targetD || curD === targetU))
    );
  };

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3500);
  };

  const fetchNetworkData = async () => {
    if (!currentUser?.username) return;
    setLoading(true);
    try {
      const [networkRes, requestsRes] = await Promise.allSettled([
        api.getUserNetwork(currentUser.username),
        api.getFollowRequests(currentUser.username, authToken || undefined),
      ]);

      if (networkRes.status === 'fulfilled') {
        setFollowing(networkRes.value.following || []);
        setFollowers(networkRes.value.followers || []);
        if (Array.isArray(networkRes.value.outgoingRequestedUsernames)) {
          setOptimisticRequested(
            new Set(networkRes.value.outgoingRequestedUsernames.map((u: string) => u.toLowerCase()))
          );
        }
      }
      if (requestsRes.status === 'fulfilled') {
        setRequests(requestsRes.value.requests || []);
      }
    } catch (e: any) {
      console.warn('Network fetch error:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchNetworkData();
    }
  }, [isOpen, currentUser?.username]);

  // Handle Accept Friend Request
  const handleAcceptRequest = async (requestId: string) => {
    if (!currentUser?.username) return;
    setActionLoadingId(requestId);
    try {
      const res = await api.acceptFollowRequest(requestId, currentUser.username, authToken || undefined);
      setRequests(prev => prev.filter(r => r.id !== requestId));
      showToast(`Accepted ${res.followerName}'s friend request! 🎉`, 'success');
      confetti({
        particleCount: 50,
        spread: 60,
        origin: { y: 0.6 },
        colors: ['#00F0FF', '#FF2E93', '#FFE600'],
      });
      fetchNetworkData();
      onRefreshSpots?.();
    } catch (e: any) {
      showToast(e.message || 'Failed to accept request', 'error');
    } finally {
      setActionLoadingId(null);
    }
  };

  // Handle Decline Friend Request
  const handleDeclineRequest = async (requestId: string) => {
    if (!currentUser?.username) return;
    setActionLoadingId(requestId);
    try {
      await api.declineFollowRequest(requestId, currentUser.username, authToken || undefined);
      setRequests(prev => prev.filter(r => r.id !== requestId));
      showToast('Friend request declined', 'success');
    } catch (e: any) {
      showToast(e.message || 'Failed to decline request', 'error');
    } finally {
      setActionLoadingId(null);
    }
  };

  // Handle Unfollow
  const handleUnfollow = async (targetUsername: string) => {
    const lowerTarget = targetUsername.toLowerCase();
    setActionLoadingId(targetUsername);
    try {
      await api.unfollowUser(targetUsername, authToken || undefined);
      setOptimisticFollowing(prev => {
        const next = new Set(prev);
        next.delete(lowerTarget);
        return next;
      });
      setOptimisticRequested(prev => {
        const next = new Set(prev);
        next.delete(lowerTarget);
        return next;
      });
      setFollowing(prev => prev.filter(u => u.username.toLowerCase() !== lowerTarget && u.id !== targetUsername));
      showToast(`Unfollowed @${targetUsername}`, 'success');
      onFollowChange?.(targetUsername, false);
      fetchNetworkData();
      onRefreshSpots?.();
      window.dispatchEvent(new CustomEvent('spotpop:refresh'));
    } catch (e: any) {
      showToast(e.message || 'Failed to unfollow', 'error');
    } finally {
      setActionLoadingId(null);
    }
  };

  // Handle Follow from Discover
  const handleFollowFromDiscover = async (targetUsername: string) => {
    if (!currentUser) {
      showToast('Please sign in to follow friends!', 'error');
      onRequireLogin?.();
      return;
    }
    if (isSelfUser(targetUsername)) {
      showToast('You cannot follow yourself', 'error');
      return;
    }
    const lowerTarget = targetUsername.toLowerCase();
    if (actionLoadingId) return;
    setActionLoadingId(targetUsername);
    try {
      const res = await api.followUser(targetUsername, authToken || undefined);
      if (res.followStatus === 'accepted' || res.isFollowing) {
        setOptimisticFollowing(prev => new Set(prev).add(lowerTarget));
        setOptimisticRequested(prev => {
          const next = new Set(prev);
          next.delete(lowerTarget);
          return next;
        });
        setJustFollowedAnimationId(targetUsername);
        setTimeout(() => setJustFollowedAnimationId(null), 2000);

        showToast(`Now following @${targetUsername}! ✨`, 'success');
        confetti({
          particleCount: 50,
          spread: 70,
          origin: { y: 0.6 },
          colors: ['#FF2E93', '#00F0FF', '#FFD700'],
        });
        onFollowChange?.(targetUsername, true);
        fetchNetworkData();
        onRefreshSpots?.();
        window.dispatchEvent(new CustomEvent('spotpop:refresh'));
      } else if (res.followStatus === 'pending' || res.isRequested) {
        setOptimisticRequested(prev => new Set(prev).add(lowerTarget));
        setOptimisticFollowing(prev => {
          const next = new Set(prev);
          next.delete(lowerTarget);
          return next;
        });
        setJustFollowedAnimationId(targetUsername);
        setTimeout(() => setJustFollowedAnimationId(null), 2000);

        showToast(`Friend request sent to @${targetUsername}! ⏳`, 'success');
        fetchNetworkData();
        window.dispatchEvent(new CustomEvent('spotpop:refresh'));
      } else {
        setOptimisticFollowing(prev => {
          const next = new Set(prev);
          next.delete(lowerTarget);
          return next;
        });
        setOptimisticRequested(prev => {
          const next = new Set(prev);
          next.delete(lowerTarget);
          return next;
        });
        showToast(`Cancelled follow request for @${targetUsername}`, 'success');
        fetchNetworkData();
        window.dispatchEvent(new CustomEvent('spotpop:refresh'));
      }
    } catch (e: any) {
      showToast(e.message || 'Failed to follow user', 'error');
    } finally {
      setActionLoadingId(null);
    }
  };

  // Search Discover
  useEffect(() => {
    if (activeTab !== 'discover' || !searchQuery.trim()) {
      setDiscoverResults([]);
      return;
    }
    const clean = searchQuery.trim().replace(/^@/, '');
    setLoadingDiscover(true);
    api.getSuggestions(clean, 'users', 15, currentUser?.username)
      .then(res => {
        const users = (res.users || []).filter(u => !isSelfUser(u));
        setDiscoverResults(users);
      })
      .catch(() => setDiscoverResults([]))
      .finally(() => setLoadingDiscover(false));
  }, [searchQuery, activeTab, currentUser?.username, currentUser?.id, currentUser?.displayName]);

  if (!isOpen) return null;

  // Filtered following & followers (strictly exclude self)
  const filteredFollowing = following.filter(u =>
    !isSelfUser(u) && (
      u.username.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (u.displayName && u.displayName.toLowerCase().includes(searchQuery.toLowerCase()))
    )
  );
  const filteredFollowers = followers.filter(u =>
    !isSelfUser(u) && (
      u.username.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (u.displayName && u.displayName.toLowerCase().includes(searchQuery.toLowerCase()))
    )
  );

  // Friends' spots
  const followingUsernames = new Set(following.map(u => u.username.toLowerCase()));
  const followingIds = new Set(following.map(u => u.id.toLowerCase()));
  const friendsSpots = allSpots.filter(s =>
    followingUsernames.has(s.creatorName.toLowerCase()) ||
    (s.ownerId && followingIds.has(s.ownerId.toLowerCase()))
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-md animate-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* Outer Glow & Shell */}
      <div className="relative w-full max-w-xl rounded-[32px] bg-[#0c0915]/90 backdrop-blur-2xl border border-white/[0.12] shadow-[0_25px_60px_-15px_rgba(0,0,0,0.9),0_0_50px_rgba(168,85,247,0.18)] flex flex-col max-h-[88vh] overflow-hidden ring-1 ring-purple-500/20">

        {/* Top-Right Paper Rip Grid Accent */}
        <div className="absolute top-0 right-0 w-32 h-24 pointer-events-none opacity-40 overflow-hidden select-none">
          <svg className="w-full h-full text-purple-400/20" viewBox="0 0 120 90" fill="none">
            <path
              d="M120 0 L40 0 C45 15, 30 25, 45 40 C60 55, 40 70, 60 90 L120 90 Z"
              fill="rgba(147, 51, 234, 0.15)"
            />
            <path
              d="M40 0 C45 15, 30 25, 45 40 C60 55, 40 70, 60 90"
              stroke="rgba(255, 255, 255, 0.3)"
              strokeDasharray="2,3"
              strokeWidth="1.2"
            />
            {/* Subtle grid lines */}
            <line x1="60" y1="0" x2="60" y2="90" stroke="rgba(255,255,255,0.08)" strokeWidth="1" strokeDasharray="3,3" />
            <line x1="85" y1="0" x2="85" y2="90" stroke="rgba(255,255,255,0.08)" strokeWidth="1" strokeDasharray="3,3" />
            <line x1="110" y1="0" x2="110" y2="90" stroke="rgba(255,255,255,0.08)" strokeWidth="1" strokeDasharray="3,3" />
            <line x1="40" y1="25" x2="120" y2="25" stroke="rgba(255,255,255,0.08)" strokeWidth="1" strokeDasharray="3,3" />
            <line x1="40" y1="50" x2="120" y2="50" stroke="rgba(255,255,255,0.08)" strokeWidth="1" strokeDasharray="3,3" />
            <line x1="40" y1="75" x2="120" y2="75" stroke="rgba(255,255,255,0.08)" strokeWidth="1" strokeDasharray="3,3" />
          </svg>
        </div>

        {/* Bottom-Right Paper Rip Accent */}
        <div className="absolute bottom-0 right-0 w-28 h-20 pointer-events-none opacity-30 overflow-hidden select-none">
          <svg className="w-full h-full" viewBox="0 0 100 70" fill="none">
            <path
              d="M100 70 L30 70 C40 55, 25 45, 40 30 C55 15, 45 5, 60 0 L100 0 Z"
              fill="rgba(255, 46, 147, 0.12)"
            />
            <path
              d="M30 70 C40 55, 25 45, 40 30 C55 15, 45 5, 60 0"
              stroke="rgba(255, 255, 255, 0.25)"
              strokeDasharray="2,3"
              strokeWidth="1.2"
            />
          </svg>
        </div>

        {/* ================= MODAL HEADER ================= */}
        <div className="px-5 pt-5 pb-3 sm:px-6 sm:pt-6 sm:pb-4 flex items-center justify-between shrink-0 relative z-10">
          <div className="flex items-center gap-3.5 min-w-0">
            {/* Taped Polaroid Icon Badge */}
            <div className="relative rotate-[-5deg] shrink-0">
              {/* Top Washi Tape */}
              <div className="absolute -top-2 left-1/2 -translate-x-1/2 w-8 h-3.5 bg-pink-200/60 backdrop-blur-xs border-y border-white/50 shadow-xs rotate-[-3deg] z-20 pointer-events-none rounded-[1px]" />
              {/* Polaroid Frame */}
              <div className="w-12 h-13 bg-white/10 backdrop-blur-sm border-2 border-white/40 rounded-lg p-1 flex flex-col items-center justify-center shadow-lg shadow-purple-950/60 bg-gradient-to-b from-white/15 to-white/5">
                <div className="w-full h-8 bg-gradient-to-tr from-purple-800 to-indigo-700 rounded-md flex items-center justify-center text-pink-300 shadow-inner">
                  {/* Two People Icon */}
                  <AppIcon name="users" size="sm" className="text-pink-300" />
                </div>
              </div>
            </div>

            {/* Title & Subtitle */}
            <div className="min-w-0">
              <h3 className="font-outfit font-extrabold text-lg sm:text-xl text-white tracking-tight flex items-center gap-1.5 leading-tight">
                <span>Friends & Connections</span>
                <span className="text-[#FF2E93] text-xl font-normal inline-block hover:scale-125 transition-transform select-none cursor-default">
                  ♡
                </span>
              </h3>
              <p className="text-[11px] sm:text-xs text-purple-200/60 font-medium tracking-tight truncate mt-0.5">
                Mutual connections · Find creators · Unlock Friends-Only spots
              </p>
            </div>
          </div>

          {/* Close Button */}
          <button
            type="button"
            onClick={onClose}
            className="w-11 h-11 rounded-full bg-white/[0.08] hover:bg-white/[0.18] border border-white/10 text-slate-300 hover:text-white flex items-center justify-center transition-all cursor-pointer text-sm shadow-md shrink-0 active:scale-95"
            aria-label="Close"
          >
            <AppIcon name="close" size="sm" />
          </button>
        </div>

        {/* Floating Toast Notification */}
        {toast && (
          <div className={`mx-5 sm:mx-6 mb-2 p-2.5 rounded-2xl text-xs font-semibold flex items-center gap-2 border animate-fade-in relative z-20 ${
            toast.type === 'error'
              ? 'bg-rose-500/15 border-rose-500/30 text-rose-300'
              : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
          }`}>
            <AppIcon name={toast.type === 'error' ? 'alert' : 'check'} size="xs" />
            <span>{toast.message}</span>
          </div>
        )}

        {/* ================= PRIMARY NAVIGATION PILL BAR ================= */}
        <div className="px-5 sm:px-6 shrink-0 relative z-10">
          <div className="p-1.5 bg-[#140e26]/90 border border-white/10 rounded-full flex items-center justify-between gap-1 shadow-inner">
            {/* Friends Tab */}
            <button
              type="button"
              onClick={() => setActiveTab('friends')}
              className={`flex-1 min-h-[42px] py-2 px-3 text-xs sm:text-sm font-bold rounded-full transition-all cursor-pointer flex items-center justify-center gap-2 ${
                activeTab === 'friends'
                  ? 'bg-gradient-to-r from-[#FF2E93] via-[#E81E75] to-[#C91866] text-white shadow-[0_0_20px_rgba(255,46,147,0.45)]'
                  : 'text-purple-200/70 hover:text-white hover:bg-white/5'
              }`}
            >
              <AppIcon name="users" size="sm" />
              <span>Friends</span>
              <span className={`px-2 py-0.5 rounded-full text-[11px] font-black ${
                activeTab === 'friends' ? 'bg-white/25 text-white' : 'bg-white/10 text-purple-200/80'
              }`}>
                {followers.length + following.length}
              </span>
            </button>

            {/* Requests Tab */}
            <button
              type="button"
              onClick={() => setActiveTab('requests')}
              className={`flex-1 min-h-[42px] py-2 px-2.5 text-xs sm:text-sm font-bold rounded-full transition-all cursor-pointer flex items-center justify-center gap-1.5 relative ${
                activeTab === 'requests'
                  ? 'bg-gradient-to-r from-[#00F0FF] to-[#0095F6] text-black shadow-[0_0_20px_rgba(0,240,255,0.4)]'
                  : 'text-purple-200/70 hover:text-white hover:bg-white/5'
              }`}
            >
              <AppIcon name="inbox" size="sm" />
              <span className="relative">
                Requests
                {requests.length > 0 && (
                  <span className="absolute -top-1 -right-2 w-2 h-2 rounded-full bg-[#FF2E93] shadow-[0_0_8px_#FF2E93] animate-pulse" />
                )}
              </span>
            </button>

            {/* Pops Tab */}
            <button
              type="button"
              onClick={() => setActiveTab('feed')}
              className={`flex-1 min-h-[42px] py-2 px-2.5 text-xs sm:text-sm font-bold rounded-full transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                activeTab === 'feed'
                  ? 'bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-[0_0_20px_rgba(168,85,247,0.4)]'
                  : 'text-purple-200/70 hover:text-white hover:bg-white/5'
              }`}
            >
              <AppIcon name="layers" size="sm" />
              <span>Pops</span>
              <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                activeTab === 'feed' ? 'bg-white/25 text-white' : 'bg-white/10 text-purple-200/80'
              }`}>
                {friendsSpots.length}
              </span>
            </button>

            {/* Find Tab */}
            <button
              type="button"
              onClick={() => {
                setActiveTab('discover');
                setTimeout(() => searchInputRef.current?.focus(), 50);
              }}
              className={`flex-1 min-h-[42px] py-2 px-2.5 text-xs sm:text-sm font-bold rounded-full transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                activeTab === 'discover'
                  ? 'bg-gradient-to-r from-amber-500 to-pink-500 text-white shadow-[0_0_20px_rgba(245,158,11,0.4)]'
                  : 'text-purple-200/70 hover:text-white hover:bg-white/5'
              }`}
            >
              <AppIcon name="search" size="sm" />
              <span>Find</span>
            </button>
          </div>
        </div>

        {/* ================= MODAL BODY ================= */}
        <div className="flex-1 overflow-y-auto px-5 py-4 sm:px-6 sm:py-5 space-y-4 no-scrollbar relative z-10">
          {!currentUser ? (
            <div className="py-12 text-center space-y-4">
              <div className="text-4xl">🔒</div>
              <h4 className="text-base font-bold text-white">Sign In to Connect with Friends</h4>
              <p className="text-xs text-purple-200/70 max-w-xs mx-auto leading-relaxed">
                Sign in to your account to follow friends, unlock their Friends-Only pops, and share private memories on the canvas.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onRequireLogin?.();
                }}
                className="px-6 py-3 rounded-full bg-gradient-to-r from-[#FF2E93] to-[#E6007A] text-white font-bold text-xs shadow-lg shadow-pink-500/25 active:scale-95 transition-all cursor-pointer"
              >
                Sign In to SpotPop →
              </button>
            </div>
          ) : activeTab === 'friends' ? (
            // ================= 1. FRIENDS TAB (FOLLOWERS & FOLLOWING) =================
            <div className="space-y-4">
              {/* Followers vs Following Big Stat Cards */}
              <div className="grid grid-cols-2 gap-3.5">
                {/* Followers Card */}
                <button
                  type="button"
                  onClick={() => setFriendsSubTab('followers')}
                  className={`relative p-3.5 sm:p-4 rounded-2xl flex items-center gap-3.5 transition-all cursor-pointer overflow-hidden text-left border ${
                    friendsSubTab === 'followers'
                      ? 'bg-gradient-to-br from-[#241445]/90 via-[#180e30]/85 to-[#100822]/95 border-purple-400/60 ring-2 ring-purple-500/40 shadow-[0_0_25px_rgba(168,85,247,0.3)]'
                      : 'bg-gradient-to-br from-[#1b122e]/60 via-[#130b20]/60 to-[#0e0717]/70 border-white/10 hover:border-purple-500/30 opacity-75 hover:opacity-100'
                  }`}
                >
                  {/* Subtle Background Wave Graphic */}
                  <svg className="absolute -bottom-2 -right-4 w-28 h-16 pointer-events-none opacity-20 text-purple-400" viewBox="0 0 100 50" fill="none">
                    <path d="M0 35 C30 15, 60 45, 100 20 L100 50 L0 50 Z" fill="currentColor" />
                  </svg>

                  {/* Icon */}
                  <div className="w-10 h-10 rounded-xl bg-purple-500/20 border border-purple-400/30 flex items-center justify-center text-purple-300 shrink-0">
                    <AppIcon name="users" size="md" className="text-purple-300" />
                  </div>

                  {/* Numbers & Label */}
                  <div className="min-w-0">
                    <div className="text-2xl font-black text-white leading-tight">
                      {followers.length}
                    </div>
                    <div className="text-xs text-purple-200/70 font-semibold tracking-wide">
                      Followers
                    </div>
                  </div>
                </button>

                {/* Following Card */}
                <button
                  type="button"
                  onClick={() => setFriendsSubTab('following')}
                  className={`relative p-3.5 sm:p-4 rounded-2xl flex items-center gap-3.5 transition-all cursor-pointer overflow-hidden text-left border ${
                    friendsSubTab === 'following'
                      ? 'bg-gradient-to-br from-[#0c2f38]/90 via-[#082027]/85 to-[#061519]/95 border-cyan-400/60 ring-2 ring-cyan-400/40 shadow-[0_0_25px_rgba(0,240,255,0.3)]'
                      : 'bg-gradient-to-br from-[#091f24]/60 via-[#061518]/60 to-[#040e10]/70 border-white/10 hover:border-cyan-500/30 opacity-75 hover:opacity-100'
                  }`}
                >
                  {/* Subtle Background Wave Graphic */}
                  <svg className="absolute -bottom-2 -right-4 w-28 h-16 pointer-events-none opacity-20 text-cyan-400" viewBox="0 0 100 50" fill="none">
                    <path d="M0 30 C35 45, 65 15, 100 25 L100 50 L0 50 Z" fill="currentColor" />
                  </svg>

                  {/* Icon */}
                  <div className="w-10 h-10 rounded-xl bg-cyan-500/20 border border-cyan-400/30 flex items-center justify-center text-cyan-300 shrink-0">
                    <AppIcon name="user-plus" size="md" className="text-cyan-300" />
                  </div>

                  {/* Numbers & Label */}
                  <div className="min-w-0">
                    <div className="text-2xl font-black text-white leading-tight">
                      {following.length}
                    </div>
                    <div className="text-xs text-teal-200/70 font-semibold tracking-wide">
                      Following
                    </div>
                  </div>
                </button>
              </div>

              {/* Full-Width Pill Search Bar */}
              <div className="relative flex items-center bg-white/[0.04] border border-white/10 focus-within:border-purple-400/50 focus-within:bg-white/[0.07] rounded-full px-4 py-2.5 transition-all shadow-inner">
                <AppIcon name="search" size="sm" className="text-purple-300/60 shrink-0" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={friendsSubTab === 'followers' ? 'Search followers...' : 'Search following...'}
                  className="w-full bg-transparent text-white placeholder-purple-300/40 text-xs sm:text-sm pl-2.5 focus:outline-hidden"
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    className="text-purple-300/60 hover:text-white text-xs px-1 cursor-pointer"
                    aria-label="Clear search"
                  >
                    <AppIcon name="close" size="xs" />
                  </button>
                )}
              </div>

              {/* Loading State */}
              {loading ? (
                <div className="py-12 text-center text-purple-200/60 text-xs flex items-center justify-center gap-2">
                  <span className="w-4 h-4 border-2 border-[#FF2E93] border-t-transparent rounded-full animate-spin" />
                  <span>Loading connections...</span>
                </div>
              ) : (friendsSubTab === 'followers' ? filteredFollowers : filteredFollowing).length === 0 ? (
                // ================= EMPTY STATE WITH POLAROID DOODLE =================
                <div className="py-8 sm:py-10 flex flex-col items-center justify-center text-center relative px-4">
                  {/* Ambient Glow */}
                  <div className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-48 h-32 bg-purple-600/20 filter blur-3xl pointer-events-none rounded-full" />

                  {/* Purple Brush Splash */}
                  <div className="w-44 h-16 bg-purple-900/35 rounded-full filter blur-md rotate-[-4deg] pointer-events-none absolute top-12" />

                  {/* Sparkle Lines & Two Pinned Polaroids */}
                  <div className="relative mb-3">
                    {/* Top-Left Sparkle Doodle Lines */}
                    <svg className="absolute -top-3 -left-5 w-6 h-6 text-pink-300 pointer-events-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                      <line x1="4" y1="12" x2="1" y2="12" />
                      <line x1="6" y1="6" x2="3" y2="3" />
                      <line x1="12" y1="4" x2="12" y2="1" />
                    </svg>

                    {/* Overlapping Smiling Polaroid Cards */}
                    <div className="relative flex items-center justify-center">
                      {/* Left Polaroid (Purple) */}
                      <div className="w-13 h-15 bg-white/15 backdrop-blur-xs border-2 border-white/60 rounded-md p-1 shadow-lg rotate-[-8deg] flex flex-col items-center justify-between">
                        <div className="w-full h-9 bg-gradient-to-br from-indigo-700 to-purple-800 rounded-xs flex items-center justify-center text-white/90">
                          {/* Happy Face */}
                          <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24">
                            <circle cx="9" cy="10" r="1.5" />
                            <circle cx="15" cy="10" r="1.5" />
                            <path d="M8 14c1 1.5 2.5 2 4 2s3-.5 4-2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none" />
                          </svg>
                        </div>
                        <div className="w-4 h-0.5 bg-white/20 rounded-full my-0.5" />
                      </div>

                      {/* Right Polaroid (Pink) */}
                      <div className="w-13 h-15 bg-white/15 backdrop-blur-xs border-2 border-white/60 rounded-md p-1 shadow-lg rotate-[7deg] -ml-4 flex flex-col items-center justify-between">
                        <div className="w-full h-9 bg-gradient-to-br from-purple-600 to-pink-600 rounded-xs flex items-center justify-center text-white/90">
                          {/* Smiling Wink Face */}
                          <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24">
                            <circle cx="9" cy="10" r="1.5" />
                            <circle cx="15" cy="10" r="1.5" />
                            <path d="M8 14c1 1.5 2.5 2 4 2s3-.5 4-2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none" />
                          </svg>
                        </div>
                        <div className="w-4 h-0.5 bg-white/20 rounded-full my-0.5" />
                      </div>

                      {/* Pink Pushpin Junction */}
                      <div className="absolute -top-3 left-1/2 -translate-x-1/2 z-20 pointer-events-none drop-shadow-md">
                        <div className="w-4 h-4 rounded-full bg-gradient-to-tr from-pink-600 to-rose-400 border border-white/80 shadow-md flex items-center justify-center">
                          <div className="w-1.5 h-1.5 rounded-full bg-white/90" />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Empty State Headline & Subtext */}
                  <h4 className="text-base sm:text-lg font-extrabold text-white tracking-tight mt-2">
                    {searchQuery
                      ? `No matching ${friendsSubTab} found`
                      : friendsSubTab === 'followers'
                        ? 'No followers yet'
                        : "You haven't followed any creators yet."}
                  </h4>
                  <p className="text-xs sm:text-sm text-purple-200/60 max-w-sm mt-1.5 leading-relaxed">
                    {searchQuery
                      ? 'Try searching with a different username or creator name.'
                      : 'Follow creators to see their pops, stories, and friends-only spots!'}
                  </p>

                  {/* Playful Curly Arrow & Find Creators Button */}
                  <div className="relative mt-6">
                    {/* Curly Doodle Arrow on bottom-left */}
                    <svg className="absolute -left-12 -top-4 w-10 h-14 text-purple-400/60 pointer-events-none select-none hidden sm:block" viewBox="0 0 50 70" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                      <path d="M10 60 C5 35, 30 40, 20 20 C15 10, 25 5, 40 12" />
                      <polyline points="33,6 42,12 36,20" />
                    </svg>

                    {/* Gradient CTA Button */}
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('discover');
                        setTimeout(() => searchInputRef.current?.focus(), 50);
                      }}
                      className="px-7 py-3 rounded-full bg-gradient-to-r from-[#FF2E93] via-[#D81B7F] to-[#7928CA] text-white font-bold text-xs sm:text-sm shadow-[0_0_30px_rgba(255,46,147,0.45)] hover:shadow-[0_0_40px_rgba(255,46,147,0.65)] hover:scale-105 active:scale-95 transition-all cursor-pointer flex items-center gap-2.5 group"
                    >
                      <AppIcon name="user-plus" size="sm" />
                      <span>Find creators to follow</span>
                      <AppIcon name="chevron-right" size="sm" className="group-hover:translate-x-1 transition-transform" />
                    </button>
                  </div>
                </div>
              ) : (
                // ================= LIST OF CREATORS =================
                <div className="space-y-2.5">
                  {(friendsSubTab === 'followers' ? filteredFollowers : filteredFollowing).map((u) => {
                    const friendSpots = allSpots.filter(s =>
                      s.creatorName.toLowerCase() === u.username.toLowerCase() ||
                      (s.ownerId && s.ownerId.toLowerCase() === u.id.toLowerCase())
                    );
                    const firstSpot = friendSpots[0];
                    const lowerUser = u.username.toLowerCase();
                    const isAlsoFollowing = followingUsernames.has(lowerUser) || followingIds.has(u.id.toLowerCase()) || optimisticFollowing.has(lowerUser);
                    const isRequested = optimisticRequested.has(lowerUser);
                    const isLoading = actionLoadingId === u.username;

                    return (
                      <div
                        key={u.id}
                        className="flex items-center justify-between gap-3 p-3 sm:p-3.5 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 hover:border-purple-500/40 transition-all group"
                      >
                        <div
                          className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer"
                          onClick={() => {
                            onClose();
                            onOpenCreatorProfile?.(u.username);
                          }}
                        >
                          <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-[#FF2E93] to-purple-600 flex items-center justify-center text-white font-bold text-sm shrink-0 overflow-hidden shadow-xs ring-2 ring-purple-500/30">
                            {u.avatarUrl ? (
                              <img src={u.avatarUrl} alt="" className="w-full h-full object-cover" />
                            ) : (
                              u.displayName?.charAt(0).toUpperCase() || u.username.charAt(0).toUpperCase()
                            )}
                          </div>
                          <div className="min-w-0 flex-1 text-left">
                            <div className="text-xs sm:text-sm font-bold text-white truncate group-hover:text-pink-300 transition-colors">
                              {u.displayName || u.username}
                            </div>
                            <div className="text-[10px] sm:text-xs text-purple-200/60 truncate">
                              @{u.username} • {friendSpots.length} {friendSpots.length === 1 ? 'Pop' : 'Pops'}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {firstSpot && (
                            <button
                              type="button"
                              onClick={() => {
                                onSelectSpot(firstSpot);
                                onClose();
                              }}
                              className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-purple-200 text-xs font-semibold flex items-center gap-1 transition-all cursor-pointer"
                              title="Fly to their spot on canvas"
                            >
                              <span>🎯</span>
                              <span className="hidden sm:inline">Wall</span>
                            </button>
                          )}

                          {isLoading ? (
                            <button
                              disabled
                              className="px-3 py-1.5 rounded-xl bg-pink-500/20 border border-pink-500/30 text-pink-300 font-bold text-xs flex items-center gap-1.5 cursor-not-allowed"
                            >
                              <span className="w-3.5 h-3.5 border-2 border-pink-400 border-t-transparent rounded-full animate-spin inline-block" />
                              <span>Following...</span>
                            </button>
                          ) : friendsSubTab === 'following' || isAlsoFollowing ? (
                            <button
                              type="button"
                              onClick={() => handleUnfollow(u.username)}
                              className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-rose-500/20 text-purple-200 hover:text-rose-300 border border-white/10 hover:border-rose-500/30 text-xs font-semibold transition-all cursor-pointer group/btn active:scale-95 shadow-sm"
                              title="Click to unfollow"
                            >
                              <span className="group-hover/btn:hidden">Following ⌵</span>
                              <span className="hidden group-hover/btn:inline text-rose-400">Unfollow</span>
                            </button>
                          ) : isRequested ? (
                            <span className="px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-semibold flex items-center gap-1 shadow-sm">
                              <span>⏳</span>
                              <span>Requested</span>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleFollowFromDiscover(u.username)}
                              className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-[#FF2E93] to-purple-600 hover:from-[#FF4EAA] hover:to-purple-500 text-white text-xs font-bold transition-all cursor-pointer shadow-md shadow-pink-500/25 active:scale-95"
                            >
                              <span>+ Follow Back</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : activeTab === 'requests' ? (
            // ================= 2. FRIEND REQUESTS TAB =================
            <div className="space-y-3.5">
              <div className="p-3.5 rounded-2xl bg-[#00F0FF]/10 border border-[#00F0FF]/25 flex items-center gap-2.5 text-xs text-[#00F0FF] leading-relaxed">
                <span className="text-base">📬</span>
                <span>
                  Incoming friend requests. Once accepted, you both unlock each other&apos;s Friends-Only Pops on the canvas!
                </span>
              </div>

              {requests.length === 0 ? (
                <div className="py-12 text-center text-purple-200/50 text-xs space-y-2">
                  <div className="text-3xl">✨</div>
                  <p className="font-semibold text-white">No pending friend requests</p>
                  <p className="text-purple-200/50">You are all caught up!</p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {requests.map((req) => (
                    <div
                      key={req.id}
                      className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-white/[0.04] border border-white/10 shadow-sm hover:border-cyan-500/40 transition-all"
                    >
                      <div
                        className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer"
                        onClick={() => {
                          onClose();
                          onOpenCreatorProfile?.(req.username);
                        }}
                      >
                        <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-[#00F0FF] to-indigo-600 flex items-center justify-center text-white font-bold text-sm shrink-0 overflow-hidden shadow-xs ring-2 ring-cyan-400/30">
                          {req.avatarUrl ? (
                            <img src={req.avatarUrl} alt="" className="w-full h-full object-cover" />
                          ) : (
                            req.displayName?.charAt(0).toUpperCase() || req.username.charAt(0).toUpperCase()
                          )}
                        </div>
                        <div className="min-w-0 flex-1 text-left">
                          <div className="text-xs sm:text-sm font-bold text-white truncate">{req.displayName}</div>
                          <div className="text-[10px] sm:text-xs text-purple-200/60 truncate">@{req.username}</div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={actionLoadingId === req.id}
                          onClick={() => handleAcceptRequest(req.id)}
                          className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#0095F6] to-[#00F0FF] text-black font-bold text-xs shadow-md shadow-cyan-500/20 active:scale-95 transition-all cursor-pointer flex items-center gap-1"
                        >
                          {actionLoadingId === req.id ? (
                            <span className="w-3.5 h-3.5 border-2 border-black border-t-transparent rounded-full animate-spin" />
                          ) : (
                            <span>Confirm</span>
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={actionLoadingId === req.id}
                          onClick={() => handleDeclineRequest(req.id)}
                          className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-rose-500/20 text-purple-200 hover:text-rose-300 text-xs font-semibold transition-all cursor-pointer"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : activeTab === 'feed' ? (
            // ================= 3. FRIENDS' POPS TAB =================
            <div className="space-y-3.5">
              {friendsSpots.length === 0 ? (
                <div className="py-12 text-center text-purple-200/50 text-xs space-y-2">
                  <div className="text-3xl">🌟</div>
                  <p className="font-semibold text-white">No Friends&apos; Pops yet</p>
                  <p className="text-purple-200/50">Follow creators to see their exclusive pops here!</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {friendsSpots.map((spot) => (
                    <div
                      key={spot.id}
                      onClick={() => {
                        onSelectSpot(spot);
                        onClose();
                      }}
                      className="p-3.5 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 hover:border-pink-500/40 transition-all cursor-pointer group flex flex-col justify-between space-y-2.5"
                    >
                      <div className="flex items-center justify-between text-[10px] text-purple-200/70">
                        <span className="font-bold text-pink-400">@{spot.creatorName}</span>
                        <span className="px-2 py-0.5 rounded-full bg-white/10 text-purple-200 uppercase font-semibold text-[9px] border border-white/5">
                          {spot.visibility === 'friends_only' ? '👥 Friends Only' : '🌍 Public'}
                        </span>
                      </div>

                      <div className="text-xs sm:text-sm font-bold text-white group-hover:text-pink-300 transition-colors line-clamp-2">
                        {spot.content?.headline || spot.title || 'Untitled Pop'}
                      </div>

                      <div className="flex items-center justify-between text-[10px] text-purple-200/60 pt-2 border-t border-white/5">
                        <span>{spot.tier === 'big_pop' ? 'Big Pop' : 'Mini Pop'}</span>
                        <span className="text-[#00F0FF] font-semibold group-hover:underline flex items-center gap-1">
                          View on Canvas →
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            // ================= 4. FIND / DISCOVER CREATORS TAB =================
            <div className="space-y-3.5">
              <div className="relative flex items-center bg-white/[0.04] border border-white/10 focus-within:border-amber-400/50 focus-within:bg-white/[0.07] rounded-full px-4 py-2.5 transition-all shadow-inner">
                <svg className="w-4 h-4 text-amber-300/60 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="11" cy="11" r="8" />
                  <path d="M21 21l-4.35-4.35" />
                </svg>
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Type @username or creator name..."
                  className="w-full bg-transparent text-white placeholder-amber-200/40 text-xs sm:text-sm pl-2.5 focus:outline-hidden"
                  autoFocus
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    className="text-amber-200/60 hover:text-white text-xs px-1 cursor-pointer"
                    aria-label="Clear search"
                  >
                    <AppIcon name="close" size="xs" />
                  </button>
                )}
              </div>

              {loadingDiscover ? (
                <div className="py-12 text-center text-purple-200/60 text-xs flex items-center justify-center gap-2">
                  <span className="w-4 h-4 border-2 border-amber-400 border-t-transparent rounded-full animate-spin" />
                  <span>Searching creators...</span>
                </div>
              ) : discoverResults.length === 0 ? (
                <div className="py-12 text-center text-purple-200/50 text-xs space-y-1.5">
                  <div className="text-2xl">🔍</div>
                  <p className="font-semibold text-white">
                    {searchQuery ? 'No matching creators found' : 'Search creators to connect'}
                  </p>
                  <p className="text-purple-200/50">
                    {searchQuery ? 'Try a different keyword or username' : 'Find friends and send them friend requests!'}
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {discoverResults.map((u) => {
                    if (isSelfUser(u)) return null;
                    const lowerUser = u.username.toLowerCase();
                    const isAlreadyFollowing = followingUsernames.has(lowerUser) || optimisticFollowing.has(lowerUser);
                    const isRequested = optimisticRequested.has(lowerUser);
                    const isLoading = actionLoadingId === u.username;
                    const isJustAnimated = justFollowedAnimationId === u.username;

                    return (
                      <div
                        key={u.id || u.username}
                        className={`flex items-center justify-between gap-3 p-3 sm:p-3.5 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border transition-all ${
                          isAlreadyFollowing
                            ? 'border-emerald-500/35 bg-emerald-950/15'
                            : isRequested
                            ? 'border-amber-500/35 bg-amber-950/15'
                            : isJustAnimated
                            ? 'border-[#00F0FF] shadow-[0_0_20px_rgba(0,240,255,0.3)] animate-pulse'
                            : 'border-white/10 hover:border-amber-400/40'
                        }`}
                      >
                        <div
                          className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer"
                          onClick={() => {
                            onClose();
                            onOpenCreatorProfile?.(u.username);
                          }}
                        >
                          <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-[#FF2E93] to-amber-500 flex items-center justify-center text-white font-bold text-sm shrink-0 overflow-hidden ring-2 ring-amber-400/30">
                            {u.avatarUrl ? (
                              <img src={u.avatarUrl} alt="" className="w-full h-full object-cover" />
                            ) : (
                              u.displayName?.charAt(0).toUpperCase() || u.username.charAt(0).toUpperCase()
                            )}
                          </div>
                          <div className="min-w-0 flex-1 text-left">
                            <div className="text-xs sm:text-sm font-bold text-white truncate">{u.displayName || u.username}</div>
                            <div className="text-[10px] sm:text-xs text-purple-200/60 truncate">@{u.username}</div>
                          </div>
                        </div>

                        <div>
                          {isLoading ? (
                            <button
                              disabled
                              className="px-4 py-2 rounded-xl bg-pink-500/20 border border-pink-500/35 text-pink-300 font-bold text-xs flex items-center gap-1.5 cursor-not-allowed shadow-inner"
                            >
                              <span className="w-3.5 h-3.5 border-2 border-pink-400 border-t-transparent rounded-full animate-spin inline-block" />
                              <span>Following...</span>
                            </button>
                          ) : isAlreadyFollowing ? (
                            <button
                              type="button"
                              onClick={() => handleUnfollow(u.username)}
                              className="px-3.5 py-1.5 rounded-xl bg-white/10 hover:bg-rose-500/20 text-purple-200 hover:text-rose-300 border border-white/15 hover:border-rose-500/30 text-xs font-semibold flex items-center gap-1.5 transition-all group/btn cursor-pointer active:scale-95 shadow-sm"
                              title="Click to unfollow"
                            >
                              <span className="text-emerald-400">✓</span>
                              <span className="group-hover/btn:hidden">Following</span>
                              <span className="hidden group-hover/btn:inline text-rose-300">Unfollow</span>
                            </button>
                          ) : isRequested ? (
                            <span className="px-3.5 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/35 text-amber-300 text-xs font-semibold flex items-center gap-1.5 shadow-sm">
                              <span>⏳</span>
                              <span>Requested</span>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleFollowFromDiscover(u.username)}
                              className={`px-4 py-2 rounded-xl bg-gradient-to-r from-[#FF2E93] to-[#E6007A] hover:from-[#FF007F] hover:to-[#D5006D] text-white font-bold text-xs shadow-md shadow-pink-500/25 active:scale-95 hover:scale-105 transition-all cursor-pointer flex items-center gap-1.5 ${
                                isJustAnimated ? 'animate-bounce ring-2 ring-[#00F0FF]' : ''
                              }`}
                            >
                              <span>+ Follow</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
