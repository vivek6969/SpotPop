import React, { useState, useEffect } from 'react';
import { ActivityEvent, User, FollowRequestItem } from '../../types';
import { api } from '../../services/api';
import { Zap, Check, X, Layers, Clock, Calendar, Bell } from 'lucide-react';

interface ActivityDrawerProps {
  isOpen: boolean;
  currentUser?: User | null;
  authToken?: string | null;
  onClose: () => void;
  onSelectSpotById: (spotId: string) => void;
  onUpdateUnreadCount?: (count: number) => void;
}

export const ActivityDrawer: React.FC<ActivityDrawerProps> = ({
  isOpen,
  currentUser,
  authToken,
  onClose,
  onSelectSpotById,
  onUpdateUnreadCount,
}) => {
  const [activities, setActivities] = useState<ActivityEvent[]>([]);
  const [pendingRequests, setPendingRequests] = useState<FollowRequestItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ message: string; type: 'error' | 'success' } | null>(null);

  const showToast = (message: string, type: 'error' | 'success' = 'error') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3500);
  };
  const [scope, setScope] = useState<'personalized' | 'all'>('personalized');
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const readStorageKey = `spotpop_last_activity_read_${currentUser?.id || 'guest'}`;
  const [lastReadTimestamp, setLastReadTimestamp] = useState<number>(() => {
    try {
      const saved = localStorage.getItem(`spotpop_last_activity_read_${currentUser?.id || 'guest'}`);
      return saved ? parseInt(saved, 10) : 0;
    } catch {
      return 0;
    }
  });

  useEffect(() => {
    try {
      const saved = localStorage.getItem(readStorageKey);
      setLastReadTimestamp(saved ? parseInt(saved, 10) : 0);
    } catch {
      setLastReadTimestamp(0);
    }
  }, [readStorageKey]);

  // Fetch activity & follow requests
  const fetchActivity = async () => {
    try {
      const res = await api.getActivity(currentUser?.username, authToken || undefined, scope);
      const list = res.activity || [];
      setActivities(list);

      // If user is logged in, fetch pending follow requests
      let pendingCount = 0;
      if (currentUser?.username) {
        try {
          const reqRes = await api.getFollowRequests(currentUser.username, authToken || undefined);
          const reqs = reqRes.requests || [];
          setPendingRequests(reqs);
          pendingCount = reqs.length;
        } catch {}
      } else {
        setPendingRequests([]);
      }

      // Calculate unread count (including pending friend requests)
      const unread = list.filter(a => new Date(a.timestamp).getTime() > lastReadTimestamp).length + pendingCount;
      if (onUpdateUnreadCount) {
        onUpdateUnreadCount(unread);
      }
    } catch (err) {
      console.warn('Activity fetch error', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchActivity();
    const interval = isOpen ? setInterval(fetchActivity, 12000) : null;
    const handleRefresh = () => fetchActivity();
    window.addEventListener('spotpop:refresh', handleRefresh);
    return () => {
      if (interval) clearInterval(interval);
      window.removeEventListener('spotpop:refresh', handleRefresh);
    };
  }, [isOpen, lastReadTimestamp, currentUser?.id, currentUser?.username, scope]);

  const handleAcceptFollowRequest = async (requestId: string) => {
    if (!currentUser?.username) return;
    try {
      await api.acceptFollowRequest(requestId, currentUser.username, authToken || undefined);
      setPendingRequests(prev => prev.filter(r => r.id !== requestId));
      fetchActivity();
      showToast('Follow request accepted', 'success');
    } catch (e: any) {
      showToast(e.message || 'Failed to accept request', 'error');
    }
  };

  const handleDeclineFollowRequest = async (requestId: string) => {
    if (!currentUser?.username) return;
    try {
      await api.declineFollowRequest(requestId, currentUser.username, authToken || undefined);
      setPendingRequests(prev => prev.filter(r => r.id !== requestId));
      showToast('Follow request declined', 'success');
    } catch (e: any) {
      showToast(e.message || 'Failed to decline request', 'error');
    }
  };

  const markAllAsRead = () => {
    const now = Date.now();
    setLastReadTimestamp(now);
    localStorage.setItem(readStorageKey, now.toString());
    if (onUpdateUnreadCount) onUpdateUnreadCount(pendingRequests.length);
  };

  const unreadCount =
    activities.filter(a => new Date(a.timestamp).getTime() > lastReadTimestamp).length +
    pendingRequests.length;
  const displayedActivities = filter === 'unread'
    ? activities.filter(a => new Date(a.timestamp).getTime() > lastReadTimestamp)
    : activities;

  const formatTime = (isoString: string) => {
    try {
      const d = new Date(isoString);
      return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
    } catch {
      return '';
    }
  };

  const formatDate = (isoString: string) => {
    try {
      const d = new Date(isoString);
      return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    } catch {
      return '';
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center p-2.5 sm:p-6 bg-black/80 backdrop-blur-md overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-lg max-h-[88vh] flex flex-col bg-[#0d0f1a]/95 border border-purple-500/25 rounded-[28px] sm:rounded-[32px] shadow-[0_0_60px_rgba(168,85,247,0.18)] overflow-hidden mt-3 sm:mt-12 animate-fade-in text-slate-100 backdrop-blur-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 sm:px-5 sm:py-4 border-b border-white/10 flex items-center justify-between shrink-0 bg-white/[0.02] gap-2">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#FF2E93] to-purple-600 flex items-center justify-center text-white shadow-lg shadow-pink-500/25 shrink-0">
              <Zap size={20} className="fill-white" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-outfit font-bold text-base sm:text-lg text-white tracking-tight whitespace-nowrap">
                  Notifications &amp; Activity
                </h3>
                {unreadCount > 0 && (
                  <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#FF2E93] text-white shadow-sm shadow-pink-500/40 font-mono shrink-0 whitespace-nowrap">
                    {unreadCount} new
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400 mt-0.5 truncate">
                {currentUser
                  ? 'Friends you follow, @mentions & spot updates'
                  : 'Official announcements & platform milestones'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={markAllAsRead}
              className="text-xs px-3 py-1.5 rounded-full bg-white/5 hover:bg-white/10 border border-white/15 text-slate-200 hover:text-white transition-all font-semibold flex items-center gap-1.5 cursor-pointer active:scale-95 whitespace-nowrap"
              title="Mark all as read"
            >
              <Check size={13} className="text-[#FF2E93]" />
              <span>Mark read</span>
            </button>
            <button
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 border border-white/15 text-slate-300 hover:text-white flex items-center justify-center transition-all cursor-pointer active:scale-95 shrink-0"
              title="Close"
              aria-label="Close"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* In-drawer Toast Notification */}
        {toast && (
          <div className={`mx-4 mt-3 p-3 rounded-2xl text-xs font-semibold flex items-center gap-2 border animate-fade-in ${
            toast.type === 'error'
              ? 'bg-rose-500/15 border-rose-500/30 text-rose-300'
              : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
          }`}>
            <span>{toast.type === 'error' ? '⚠️' : '✅'}</span>
            <span>{toast.message}</span>
          </div>
        )}

        {/* Filter Tabs */}
        <div className="px-4 py-2.5 sm:px-5 sm:py-3 bg-black/25 border-b border-white/10 flex items-center gap-2 sm:gap-2.5 overflow-x-auto no-scrollbar">
          <button
            onClick={() => {
              setScope('personalized');
              setFilter('all');
            }}
            className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all flex items-center gap-1.5 border cursor-pointer active:scale-95 shrink-0 ${
              scope === 'personalized' && filter === 'all'
                ? 'bg-gradient-to-r from-[#FF2E93] to-purple-600 border-pink-400/60 text-white shadow-[0_0_18px_rgba(255,46,147,0.35)]'
                : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/10 text-slate-300 hover:text-white'
            }`}
          >
            <Layers size={13} className={scope === 'personalized' && filter === 'all' ? 'text-white' : 'text-slate-400'} />
            <span>For You</span>
          </button>

          <button
            onClick={() => setFilter('unread')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all flex items-center gap-1.5 border cursor-pointer active:scale-95 shrink-0 ${
              filter === 'unread'
                ? 'bg-gradient-to-r from-[#FF2E93] to-purple-600 border-pink-400/60 text-white shadow-[0_0_18px_rgba(255,46,147,0.35)]'
                : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/10 text-slate-300 hover:text-white'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-[#FF2E93] shrink-0 shadow-sm shadow-pink-500/50" />
            <span>Unread</span>
            {unreadCount > 0 && (
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold font-mono ${
                filter === 'unread' ? 'bg-black/30 text-white' : 'bg-[#FF2E93] text-white'
              }`}>
                {unreadCount}
              </span>
            )}
          </button>

          <button
            onClick={() => {
              setScope('all');
              setFilter('all');
            }}
            className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all flex items-center gap-1.5 border cursor-pointer active:scale-95 shrink-0 ${
              scope === 'all'
                ? 'bg-gradient-to-r from-[#FF2E93] to-purple-600 border-pink-400/60 text-white shadow-[0_0_18px_rgba(255,46,147,0.35)]'
                : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/10 text-slate-300 hover:text-white'
            }`}
          >
            <span>Explore All</span>
          </button>
        </div>

        {/* Activity Feed List */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-2.5 no-scrollbar">
          {/* Instagram / Follow Requests Section */}
          {pendingRequests.length > 0 && (
            <div className="space-y-2 mb-3">
              {pendingRequests.map((req) => (
                <div
                  key={req.id}
                  className="relative flex items-center gap-2.5 sm:gap-3 p-3 sm:p-3.5 rounded-2xl bg-[#161228]/90 border border-purple-500/35 hover:border-purple-400/60 shadow-[0_0_16px_rgba(168,85,247,0.08)] transition-all duration-200 group overflow-hidden"
                >
                  {/* Left floating accent bar */}
                  <div className="w-1 h-6 sm:h-7 rounded-full bg-gradient-to-b from-[#FF2E93] to-purple-600 shrink-0 my-auto shadow-sm" />

                  {/* Avatar / Icon Container */}
                  <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-white/[0.05] border border-white/10 flex items-center justify-center shrink-0 overflow-hidden shadow-inner text-lg sm:text-xl">
                    {req.avatarUrl ? (
                      <img src={req.avatarUrl} alt="" className="w-full h-full object-cover" />
                    ) : (
                      '💌'
                    )}
                  </div>

                  {/* Body Column */}
                  <div className="flex-1 min-w-0 text-left py-0.5">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs sm:text-sm font-bold text-white group-hover:text-purple-300 transition-colors">
                        {req.displayName || req.username}
                      </span>
                      <span className="w-2 h-2 rounded-full bg-[#FF2E93] shrink-0 animate-pulse" />
                    </div>

                    <div className="text-xs text-slate-200 mt-0.5 leading-snug break-words">
                      {req.displayName} requested to follow @{currentUser?.username}. 💌
                    </div>

                    <div className="text-[10px] sm:text-[11px] text-slate-400 font-mono mt-1 flex items-center gap-1.5 flex-wrap">
                      <span className="flex items-center gap-1">
                        <Clock size={11} className="text-slate-500" />
                        Just now
                      </span>
                      <span className="text-slate-600">•</span>
                      <span className="flex items-center gap-1 text-amber-300">
                        <Bell size={11} className="text-amber-400" />
                        Requires approval
                      </span>
                    </div>
                  </div>

                  {/* Right Actions */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      onClick={() => handleAcceptFollowRequest(req.id)}
                      className="px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-full bg-gradient-to-r from-[#FF2E93] to-purple-600 hover:from-[#FF007F] hover:to-purple-500 text-white text-xs font-bold shadow-sm transition-all cursor-pointer active:scale-95"
                    >
                      Confirm
                    </button>
                    <button
                      onClick={() => handleDeclineFollowRequest(req.id)}
                      className="px-2 py-1 sm:px-2.5 sm:py-1.5 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white text-xs font-medium transition-all cursor-pointer active:scale-95"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {loading ? (
            <div className="py-14 text-center text-slate-400 text-sm flex flex-col items-center justify-center gap-2">
              <span className="w-5 h-5 rounded-full border-2 border-[#FF2E93] border-t-transparent animate-spin" />
              <span>Loading recent activity...</span>
            </div>
          ) : displayedActivities.length === 0 ? (
            <div className="py-14 px-4 text-center text-slate-400 text-sm flex flex-col items-center justify-center gap-2">
              <div className="w-12 h-12 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center text-xl text-slate-500 mb-1">
                {filter === 'unread' ? '✓' : '✨'}
              </div>
              <div className="font-semibold text-slate-300">
                {filter === 'unread'
                  ? 'All caught up!'
                  : scope === 'personalized'
                  ? 'No friend notifications yet'
                  : 'No recent canvas activity'}
              </div>
              <div className="text-xs text-slate-500 max-w-xs leading-relaxed">
                {filter === 'unread'
                  ? 'You have viewed all incoming notifications.'
                  : scope === 'personalized'
                  ? 'When friends you follow create pops, mention you (@username), or like your spots, they will appear here.'
                  : 'Be the first to claim a spot on the canvas!'}
              </div>
            </div>
          ) : (
            displayedActivities.map((act) => {
              const isUnread = new Date(act.timestamp).getTime() > lastReadTimestamp;

              // Distinct left bar accent and glowing borders based on pop tier/type
              const isBigPop = act.tier === 'big_pop';
              const isMiniPop = act.tier === 'mini_pop';
              const isShared = act.type === 'shared';

              const accentColor = isBigPop
                ? 'bg-gradient-to-b from-[#FF2E93] to-purple-600'
                : isMiniPop
                ? 'bg-gradient-to-b from-cyan-400 to-blue-500'
                : isShared
                ? 'bg-gradient-to-b from-amber-400 to-pink-500'
                : 'bg-gradient-to-b from-pink-500 to-purple-500';

              const cardStyle = isBigPop
                ? 'bg-[#181226]/85 hover:bg-[#201832] border-pink-500/35 hover:border-pink-400/60 shadow-[0_0_16px_rgba(255,46,147,0.08)]'
                : isMiniPop
                ? 'bg-[#111626]/85 hover:bg-[#161d32] border-cyan-500/35 hover:border-cyan-400/60 shadow-[0_0_16px_rgba(6,182,212,0.08)]'
                : isShared
                ? 'bg-[#191522]/85 hover:bg-[#221c2e] border-amber-500/35 hover:border-amber-400/60 shadow-[0_0_16px_rgba(245,158,11,0.08)]'
                : 'bg-[#151226]/85 hover:bg-[#1d1830] border-purple-500/35 hover:border-purple-400/60 shadow-[0_0_16px_rgba(168,85,247,0.08)]';

              // Emoji or icon badge
              const icon =
                act.type === 'claimed'
                  ? act.tier === 'big_pop'
                    ? '👑'
                    : '🎯'
                  : act.type === 'shared'
                  ? '🚀'
                  : '✨';

              return (
                <div
                  key={act.id}
                  onClick={() => {
                    if (act.spotId) {
                      onSelectSpotById(act.spotId);
                      onClose();
                    }
                  }}
                  className={`relative flex items-center gap-2.5 sm:gap-3 p-3 sm:p-3.5 rounded-2xl border transition-all duration-200 group overflow-hidden ${cardStyle} ${
                    act.spotId ? 'cursor-pointer' : ''
                  }`}
                >
                  {/* Left floating accent bar */}
                  <div className={`w-1 h-6 sm:h-7 rounded-full shrink-0 my-auto ${accentColor} shadow-xs`} />

                  {/* Icon Box */}
                  <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-white/[0.04] border border-white/10 flex items-center justify-center text-lg sm:text-xl shrink-0 shadow-inner group-hover:scale-105 transition-transform">
                    {icon}
                  </div>

                  {/* Body Column */}
                  <div className="flex-1 min-w-0 text-left py-0.5">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs sm:text-sm font-bold text-white group-hover:text-pink-300 transition-colors">
                        {act.creatorName}
                      </span>
                      {isUnread && (
                        <span className="w-2 h-2 rounded-full bg-[#FF2E93] shrink-0 animate-pulse shadow-sm shadow-pink-500/50" />
                      )}
                    </div>

                    {/* Full Notification Text with Natural Wrap (Zero Clipping) */}
                    <div className="text-xs text-slate-200 mt-0.5 leading-snug break-words">
                      {act.message}
                    </div>

                    {/* Time & Date Row */}
                    <div className="text-[10px] sm:text-[11px] text-slate-400 font-mono mt-1 flex items-center gap-1.5 flex-wrap">
                      <span className="flex items-center gap-1">
                        <Clock size={11} className="text-slate-500" />
                        {formatTime(act.timestamp)}
                      </span>
                      <span className="text-slate-600">•</span>
                      <span className="flex items-center gap-1">
                        <Calendar size={11} className="text-slate-500" />
                        {formatDate(act.timestamp)}
                      </span>
                    </div>
                  </div>

                  {/* Right "Fly →" Pill Button */}
                  {act.spotId && (
                    <div className="px-3 py-1 sm:px-3.5 sm:py-1.5 rounded-full bg-gradient-to-r from-purple-700/50 to-pink-600/50 group-hover:from-purple-600 group-hover:to-pink-500 border border-purple-400/40 group-hover:border-pink-400/60 text-xs font-bold text-white transition-all shadow-[0_0_10px_rgba(168,85,247,0.2)] flex items-center gap-1 shrink-0 active:scale-95">
                      <span>Fly</span>
                      <span className="transition-transform group-hover:translate-x-0.5">→</span>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
