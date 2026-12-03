import React, { useState, useEffect, useCallback, useRef, Suspense, lazy } from 'react';
import { Spot, CanvasStats, ProductTier, User } from './types';
import { api } from './services/api';
import { SpotCanvas } from './components/canvas/SpotCanvas';
import { Header } from './components/header/Header';
import { ExploreBar } from './components/explore/ExploreBar';
import { BottomDock } from './components/dock/BottomDock';
import { OfflineIndicator } from './components/pwa/OfflineIndicator';
import { SpotPopLogo } from './components/brand/SpotPopLogo';
import { useGlobalHorizontalScroll } from './hooks/useGlobalHorizontalScroll';

// Lazy-loaded modal components for code-splitting & optimal initial bundle size
const CreateSpotModal = lazy(() =>
  import('./components/modals/CreateSpotModal').then(m => ({ default: m.CreateSpotModal }))
);
const SpotDetailModal = lazy(() =>
  import('./components/modals/SpotDetailModal').then(m => ({ default: m.SpotDetailModal }))
);
const ViralShareKitModal = lazy(() =>
  import('./components/modals/ViralShareKitModal').then(m => ({ default: m.ViralShareKitModal }))
);
const SearchDrawer = lazy(() =>
  import('./components/modals/SearchDrawer').then(m => ({ default: m.SearchDrawer }))
);
const ActivityDrawer = lazy(() =>
  import('./components/modals/ActivityDrawer').then(m => ({ default: m.ActivityDrawer }))
);
const CreatorProfileModal = lazy(() =>
  import('./components/modals/CreatorProfileModal').then(m => ({ default: m.CreatorProfileModal }))
);
const UserAccountModal = lazy(() =>
  import('./components/modals/UserAccountModal').then(m => ({ default: m.UserAccountModal }))
);
const AdminPanelModal = lazy(() =>
  import('./components/modals/AdminPanelModal').then(m => ({ default: m.AdminPanelModal }))
);
const FriendsModal = lazy(() =>
  import('./components/modals/FriendsModal').then(m => ({ default: m.FriendsModal }))
);
const PolicyModal = lazy(() =>
  import('./components/modals/PolicyModal').then(m => ({ default: m.PolicyModal }))
);
const PopStoriesModal = lazy(() =>
  import('./components/reels/PopReelsModal').then(m => ({ default: m.PopReelsModal }))
);
const HelpReportModal = lazy(() =>
  import('./components/modals/HelpReportModal').then(m => ({ default: m.HelpReportModal }))
);

export function App() {
  // Enable PC mouse wheel horizontal scrolling globally across all overflow-x-auto containers
  useGlobalHorizontalScroll();

  // Main Data States
  const [spots, setSpots] = useState<Spot[]>([]);
  const [stats, setStats] = useState<CanvasStats | null>(null);
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [canvasLoadError, setCanvasLoadError] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);

  // Canvas Camera and Target
  const [selectedSpot, setSelectedSpot] = useState<Spot | null>(null);
  const [highlightedSpotId, setHighlightedSpotId] = useState<string | null>(null);
  const [showMinimap, setShowMinimap] = useState(() => {
    if (typeof window !== 'undefined') {
      return window.innerWidth >= 768;
    }
    return false;
  });
  const [targetFocus, setTargetFocus] = useState<{ x: number; y: number; zoom?: number; timestamp: number } | null>(null);

  // Selected tier for bottom dock
  const [selectedTier, setSelectedTier] = useState<ProductTier>('big_pop');

  // Modal Visibility States
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [createModalTier, setCreateModalTier] = useState<ProductTier>('big_pop');
  const [shareKitSpot, setShareKitSpot] = useState<Spot | null>(null);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchInitialQuery, setSearchInitialQuery] = useState('');
  const [isActivityOpen, setIsActivityOpen] = useState(false);
  const [isFriendsOpen, setIsFriendsOpen] = useState(false);
  const [pendingFriendRequestsCount, setPendingFriendRequestsCount] = useState<number>(0);
  const [liveNotificationToast, setLiveNotificationToast] = useState<{ message: string; id: string } | null>(null);
  const [selectedCreatorUsername, setSelectedCreatorUsername] = useState<string | null>(null);
  const [unreadActivityCount, setUnreadActivityCount] = useState<number>(0);
  const [isAccountOpen, setIsAccountOpen] = useState(false);
  const [isAdminOpen, setIsAdminOpen] = useState(false);
  const [editingSpot, setEditingSpot] = useState<Spot | null>(null);
  const [claimNearSpot, setClaimNearSpot] = useState<Spot | null>(null);
  const [authNoticeMessage, setAuthNoticeMessage] = useState<string | null>(null);
  const [policyModal, setPolicyModal] = useState<{ isOpen: boolean; tab: 'terms' | 'privacy' | 'refund' | 'content' }>({
    isOpen: false,
    tab: 'terms',
  });
  const [isStoriesOpen, setIsStoriesOpen] = useState(false);
  const [storiesInitialSpotId, setStoriesInitialSpotId] = useState<string | null>(null);
  const [isHelpReportOpen, setIsHelpReportOpen] = useState(false);
  const [helpReportSpotId, setHelpReportSpotId] = useState<string | null>(null);

  // Help/Report & Deep-Link refs
  const hasHandledDeepLinkRef = useRef(false);
  const currentUserRef = useRef<User | null>(null);
  currentUserRef.current = currentUser;

  // Fetch Spots and Stats on Mount
  const loadCanvasData = useCallback(async () => {
    try {
      setCanvasLoadError(null);
      const data = await api.getSpots();
      setSpots(data.spots || []);
      setStats(data.stats || null);

      // Process URL deep-link only once so 15s background polling does not re-open closed modals or hijack camera
      if (!hasHandledDeepLinkRef.current) {
        hasHandledDeepLinkRef.current = true;
        const urlParams = new URLSearchParams(window.location.search);
        const spotParam = urlParams.get('spot');
        const creatorParam = urlParams.get('creator');

        if (creatorParam) {
          setSelectedCreatorUsername(creatorParam);
        } else {
          const pathMatch = window.location.pathname.match(/^\/@([a-zA-Z0-9_.]+)/);
          if (pathMatch) {
            setSelectedCreatorUsername(pathMatch[1]);
          }
        }

        let resolvedSpotKey = spotParam;
        if (!resolvedSpotKey) {
          const spotPathMatch = window.location.pathname.match(/^\/(?:spot\/)?(sp_[a-zA-Z0-9_]+|[a-zA-Z0-9-]+)/);
          if (spotPathMatch && !spotPathMatch[1].startsWith('@') && !['api', 'assets', 'uploads', 'dist'].includes(spotPathMatch[1])) {
            resolvedSpotKey = spotPathMatch[1];
          }
        }

        if (resolvedSpotKey && data.spots) {
          const found = data.spots.find(s => s.id === resolvedSpotKey || s.slug === resolvedSpotKey);
          if (found) {
            setSelectedSpot(found);
            setHighlightedSpotId(found.id);
            setTargetFocus({ x: found.x, y: found.y, zoom: 1.25, timestamp: Date.now() });
            setTimeout(() => setHighlightedSpotId(null), 3500);
          }
        }
      }
    } catch (e) {
      console.error('Failed to load spots', e);
      setCanvasLoadError('Unable to load the SpotPop canvas right now.');
    } finally {
      setIsInitialLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const initSessionAndCanvas = async () => {
      const [meResult] = await Promise.allSettled([
        api.getMe(),
        loadCanvasData(),
      ]);
      if (!cancelled) {
        if (meResult.status === 'fulfilled' && meResult.value?.user) {
          setCurrentUser(meResult.value.user);
        } else if (meResult.status === 'rejected') {
          setCurrentUser(null);
          setAuthToken(null);
        }
      }
    };
    initSessionAndCanvas();
    return () => {
      cancelled = true;
    };
  }, [loadCanvasData]);

  // Sync incoming friend requests count for notification badge
  useEffect(() => {
    if (currentUser?.username) {
      api.getFollowRequests(currentUser.username, authToken || undefined)
        .then(res => setPendingFriendRequestsCount((res.requests || []).length))
        .catch(() => setPendingFriendRequestsCount(0));
    } else {
      setPendingFriendRequestsCount(0);
    }
  }, [currentUser?.username, authToken]);

  // Real-time live synchronization (Server-Sent Events + smart background polling)
  useEffect(() => {
    let eventSource: EventSource | null = null;
    let pollInterval: NodeJS.Timeout | null = null;

    const connectLiveStream = () => {
      try {
        eventSource = new EventSource('/api/spots/live');

        eventSource.addEventListener('spot_created', (e: MessageEvent) => {
          try {
            const data = JSON.parse(e.data);
            if (data?.spot) {
              setSpots(prev => {
                // If spot is already on the canvas, avoid duplicate
                if (prev.some(s => s.id === data.spot.id)) {
                  return prev.map(s => s.id === data.spot.id ? data.spot : s);
                }
                return [data.spot, ...prev];
              });
              if (data.stats) {
                setStats(data.stats);
              }
              // Flash new spot briefly on the canvas so user notices the live arrival
              setHighlightedSpotId(data.spot.id);
              setTimeout(() => {
                setHighlightedSpotId(prev => prev === data.spot.id ? null : prev);
              }, 4000);
            }
          } catch (err) {
            console.warn('[LiveSync] Error parsing spot_created event:', err);
          }
        });

        eventSource.addEventListener('spot_updated', (e: MessageEvent) => {
          try {
            const data = JSON.parse(e.data);
            if (data?.spot) {
              setSpots(prev => prev.map(s => s.id === data.spot.id ? data.spot : s));
              setSelectedSpot(prev => prev?.id === data.spot.id ? data.spot : prev);
            }
          } catch (err) {
            console.warn('[LiveSync] Error parsing spot_updated event:', err);
          }
        });

        eventSource.addEventListener('spot_deleted', (e: MessageEvent) => {
          try {
            const data = JSON.parse(e.data);
            if (data?.id) {
              setSpots(prev => prev.filter(s => s.id !== data.id));
              setSelectedSpot(prev => prev?.id === data.id ? null : prev);
              if (data.stats) {
                setStats(data.stats);
              }
            }
          } catch (err) {
            console.warn('[LiveSync] Error parsing spot_deleted event:', err);
          }
        });

        eventSource.addEventListener('user_follow_updated', (e: MessageEvent) => {
          try {
            const data = JSON.parse(e.data);
            const activeUser = currentUserRef.current;
            if (activeUser && (
              data.targetUsername?.toLowerCase() === activeUser.username.toLowerCase() ||
              data.targetUsername?.toLowerCase() === activeUser.id.toLowerCase()
            )) {
              const name = data.followerDisplayName || data.followerUsername || 'Someone';
              const isReq = data.isRequested || data.followStatus === 'pending';
              const toastMsg = isReq
                ? `@${name} sent you a friend request!`
                : `@${name} started following you!`;

              setLiveNotificationToast({ message: toastMsg, id: `${Date.now()}` });
              setTimeout(() => setLiveNotificationToast(null), 5000);

              if (isReq) {
                setPendingFriendRequestsCount(prev => prev + 1);
              }
              setUnreadActivityCount(prev => prev + 1);
              loadCanvasData();
            }
          } catch (err) {
            console.warn('[LiveSync] Error parsing user_follow_updated event:', err);
          }
        });

        eventSource.onerror = () => {
          // EventSource automatically retries reconnection
        };
      } catch (err) {
        console.warn('[LiveSync] EventSource not available:', err);
      }
    };

    connectLiveStream();

    // Visibility-aware smart background refresh fallback (5-minute safety net; primary updates arrive via SSE)
    let lastBackgroundSync = Date.now();
    const handleVisibilitySync = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastBackgroundSync > 120000) {
        lastBackgroundSync = Date.now();
        loadCanvasData();
      }
    };

    pollInterval = setInterval(handleVisibilitySync, 300000);
    document.addEventListener('visibilitychange', handleVisibilitySync);

    return () => {
      if (eventSource) {
        eventSource.close();
      }
      if (pollInterval) {
        clearInterval(pollInterval);
      }
      document.removeEventListener('visibilitychange', handleVisibilitySync);
    };
  }, [loadCanvasData]);

  // Auth Callbacks: Fully reactive real-time state synchronization
  const handleLoginSuccess = async (user: User, token?: string, _rememberMe: boolean = true) => {
    setCurrentUser(user);
    setAuthToken(token || null);
    setIsAccountOpen(false);
    // Reload canvas spots live so private/friends-only spots unlock immediately
    await loadCanvasData();
    // Sync pending friend requests live
    if (user.username) {
      api.getFollowRequests(user.username, token)
        .then(res => setPendingFriendRequestsCount((res.requests || []).length))
        .catch(() => setPendingFriendRequestsCount(0));
    }
    window.dispatchEvent(new CustomEvent('spotpop:refresh', { detail: { type: 'login', user } }));
  };

  const handleLogout = async () => {
    await api.logout();
    setCurrentUser(null);
    setAuthToken(null);
    setIsAccountOpen(false);
    setSelectedCreatorUsername(null);
    setSelectedSpot(null);
    setPendingFriendRequestsCount(0);
    setUnreadActivityCount(0);
    // Reload canvas spots live so private spots immediately lock
    await loadCanvasData();
    window.dispatchEvent(new CustomEvent('spotpop:refresh', { detail: { type: 'logout' } }));
  };

  // User permanently deletes their account: instant canvas purge & session cleanup
  const handleAccountDeleted = async (deletedSpotIds: string[]) => {
    setSpots(prev => prev.filter(s => !deletedSpotIds.includes(s.id) && s.ownerId !== currentUser?.id));
    setCurrentUser(null);
    setAuthToken(null);
    setIsAccountOpen(false);
    setSelectedCreatorUsername(null);
    setSelectedSpot(null);
    setPendingFriendRequestsCount(0);
    setUnreadActivityCount(0);
    await loadCanvasData();
    window.dispatchEvent(new CustomEvent('spotpop:refresh', { detail: { type: 'account_deleted' } }));
  };

  // Flying Camera Helper with dynamic pulsing neon highlight
  const flyToSpot = (spot: Spot) => {
    setHighlightedSpotId(spot.id);
    setTargetFocus({
      x: spot.x,
      y: spot.y,
      zoom: 1.25,
      timestamp: Date.now(),
    });
    setSelectedSpot(spot);
    setTimeout(() => {
      setHighlightedSpotId(prev => (prev === spot.id ? null : prev));
    }, 3500);
  };

  // Open Creation flow - requires user to be logged in
  const handleStartCreate = (tier?: ProductTier, nearSpot?: Spot | null) => {
    if (!currentUser) {
      setAuthNoticeMessage('Sign in or create an account to claim your permanent spot on the wall!');
      setIsAccountOpen(true);
      return;
    }
    const chosen = tier || selectedTier;
    setEditingSpot(null);
    setClaimNearSpot(nearSpot !== undefined ? nearSpot : null);
    setCreateModalTier(chosen);
    setIsCreateModalOpen(true);
  };

  // Open Edit flow for an owned spot
  const handleEditSpot = (spot: Spot) => {
    if (!currentUser) {
      setAuthNoticeMessage('Sign in to edit your Pop.');
      setIsAccountOpen(true);
      return;
    }
    setSelectedSpot(null);
    setEditingSpot(spot);
    setCreateModalTier(spot.tier);
    setIsCreateModalOpen(true);
  };

  // Permanently delete a spot from canvas and backend with instant zero-refresh reactivity
  const handleDeleteSpot = async (spot: Spot) => {
    if (!currentUser) {
      throw new Error('Please sign in to delete a Pop');
    }
    await api.deleteSpot(spot.id, authToken || undefined);
    // Remove from local canvas state ONLY after backend confirms deletion
    setSpots(prev => prev.filter(s => s.id !== spot.id));
    if (selectedSpot?.id === spot.id) {
      setSelectedSpot(null);
    }
    setCurrentUser(prev => prev ? {
      ...prev,
      ownedSpotIds: prev.ownedSpotIds?.filter(id => id !== spot.id) || [],
    } : null);
    setStats(prev => prev ? {
      ...prev,
      claimedCount: Math.max(0, prev.claimedCount - 1),
      spotsLeft: prev.spotsLeft + 1,
      bigPopCount: spot.tier === 'big_pop' ? Math.max(0, prev.bigPopCount - 1) : prev.bigPopCount,
      miniPopCount: spot.tier !== 'big_pop' ? Math.max(0, prev.miniPopCount - 1) : prev.miniPopCount,
    } : null);
    loadCanvasData();
    window.dispatchEvent(new CustomEvent('spotpop:refresh', { detail: { type: 'spot_deleted', spotId: spot.id } }));
  };

  // When spot is created or updated by backend: instant live reactivity
  const handleSpotSaved = (savedSpot: Spot) => {
    if (editingSpot) {
      // Updated existing spot: immediately reflect in all spots
      setSpots(prev => prev.map(s => s.id === savedSpot.id ? savedSpot : s));
      if (selectedSpot?.id === savedSpot.id) {
        setSelectedSpot(savedSpot);
      }
      setEditingSpot(null);
      loadCanvasData();
      window.dispatchEvent(new CustomEvent('spotpop:refresh', { detail: { type: 'spot_updated', spot: savedSpot } }));
      flyToSpot(savedSpot);
    } else {
      // Newly created spot: prepend immediately to canvas
      setSpots(prev => {
        if (prev.some(s => s.id === savedSpot.id)) {
          return prev.map(s => s.id === savedSpot.id ? savedSpot : s);
        }
        return [savedSpot, ...prev];
      });
      if (currentUser) {
        setCurrentUser(prev => prev ? {
          ...prev,
          ownedSpotIds: [...(prev.ownedSpotIds || []), savedSpot.id],
        } : null);
      }
      setStats(prev => prev ? {
        ...prev,
        claimedCount: prev.claimedCount + 1,
        spotsLeft: Math.max(0, prev.spotsLeft - 1),
        bigPopCount: savedSpot.tier === 'big_pop' ? prev.bigPopCount + 1 : prev.bigPopCount,
        miniPopCount: savedSpot.tier !== 'big_pop' ? prev.miniPopCount + 1 : prev.miniPopCount,
      } : null);
      loadCanvasData();
      window.dispatchEvent(new CustomEvent('spotpop:refresh', { detail: { type: 'spot_created', spot: savedSpot } }));

      // Fly smoothly directly to the newly claimed coordinate!
      flyToSpot(savedSpot);

      // Open Viral Share Kit immediately for maximum viral spread
      setTimeout(() => {
        setShareKitSpot(savedSpot);
      }, 850);
    }
  };

  return (
    <div className={`relative w-screen h-screen overflow-hidden bg-[#090A0F] text-slate-100 font-sans${(isStoriesOpen || isCreateModalOpen || isAdminOpen) ? ' canvas-paused' : ''}`}>
      {/* Offline Status Warning Indicator */}
      <OfflineIndicator />

      {/* Main Interactive Canvas */}
      <SpotCanvas
        spots={spots}
        selectedSpotId={selectedSpot?.id}
        highlightedSpotId={highlightedSpotId}
        onSelectSpot={(spot) => {
          setSelectedSpot(spot);
        }}
        showMinimap={showMinimap}
        onToggleMinimap={() => setShowMinimap(prev => !prev)}
        targetFocus={targetFocus}
        onOpenHelpReport={() => {
          setHelpReportSpotId(null);
          setIsHelpReportOpen(true);
        }}
      />

      {/* Top Header Bar with Logo and Stats */}
      <Header
        stats={stats}
        currentUser={currentUser}
        unreadActivityCount={unreadActivityCount}
        pendingRequestsCount={pendingFriendRequestsCount}
        onOpenSearch={() => setIsSearchOpen(true)}
        onOpenFriends={() => setIsFriendsOpen(true)}
        onOpenActivity={() => setIsActivityOpen(true)}
        onOpenAccount={() => {
          if (currentUser) {
            setSelectedCreatorUsername(currentUser.username);
          } else {
            setIsAccountOpen(true);
          }
        }}
        onOpenAdmin={() => setIsAdminOpen(true)}
        onHomeClick={() => {
          setSelectedSpot(null);
          setTargetFocus({ x: 0, y: 0, zoom: 0.85, timestamp: Date.now() });
        }}
      />

      {/* Floating Canvas Explore Filter Bar */}
      <ExploreBar onSelectSpot={flyToSpot} />

      {/* Navigation Dock */}
      <BottomDock
        activeTab={isStoriesOpen ? 'stories' : isSearchOpen ? 'search' : isFriendsOpen ? 'friends' : (isAccountOpen || (currentUser && selectedCreatorUsername === currentUser.username)) ? 'profile' : 'home'}
        onTabChange={(tab) => {
          if (tab === 'home') {
            setIsStoriesOpen(false);
            setIsSearchOpen(false);
            setIsFriendsOpen(false);
            setIsAccountOpen(false);
            setSelectedCreatorUsername(null);
          }
        }}
        onStartCreate={handleStartCreate}
        onOpenSearch={() => setIsSearchOpen(true)}
        onOpenFriends={() => setIsFriendsOpen(true)}
        onOpenStories={() => {
          setStoriesInitialSpotId(null);
          setIsStoriesOpen(true);
        }}
        onOpenAccount={() => {
          if (currentUser) {
            setSelectedCreatorUsername(currentUser.username);
          } else {
            setIsAccountOpen(true);
          }
        }}
        onHomeClick={() => {
          setIsStoriesOpen(false);
          setIsFriendsOpen(false);
          setSelectedCreatorUsername(null);
          setTargetFocus({ x: 0, y: 0, zoom: 0.9, timestamp: Date.now() });
        }}
        selectedTier={selectedTier}
        onChangeSelectedTier={setSelectedTier}
        currentUser={currentUser}
        pendingRequestsCount={pendingFriendRequestsCount}
      />

      {/* Initial Canvas Loading / Error Overlay */}
      {isInitialLoading && spots.length === 0 && (
        <div className="fixed inset-0 z-15 pointer-events-none flex items-center justify-center">
          <div className="px-4 py-2.5 rounded-full bg-black/75 backdrop-blur-md border border-white/15 text-xs text-slate-200 flex items-center gap-2.5 shadow-xl">
            <span className="w-4 h-4 rounded-full border-2 border-[#FF2E93] border-t-transparent animate-spin" />
            <span>Loading SpotPop canvas...</span>
          </div>
        </div>
      )}
      {canvasLoadError && spots.length === 0 && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="max-w-sm w-full rounded-2xl bg-[#12141F] border border-white/15 p-5 text-center shadow-2xl">
            <p className="text-sm font-semibold text-white">{canvasLoadError}</p>
            <button
              type="button"
              onClick={() => {
                setIsInitialLoading(true);
                loadCanvasData();
              }}
              className="mt-4 px-4 py-2 rounded-xl bg-gradient-to-r from-[#FF2E93] to-purple-600 text-white text-xs font-bold cursor-pointer hover:opacity-90 transition-opacity"
            >
              Retry
            </button>
          </div>
        </div>
      )}

      {/* Live Social Notification Toast */}
      {liveNotificationToast && (
        <div
          key={liveNotificationToast.id}
          role="status"
          aria-live="polite"
          className="fixed top-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-black/85 backdrop-blur-md border border-[#FF2E93]/40 text-white text-xs font-semibold shadow-2xl flex items-center gap-2"
        >
          <span className="w-2 h-2 rounded-full bg-[#FF2E93] animate-pulse" />
          <span>{liveNotificationToast.message}</span>
        </div>
      )}

      {/* Footer Branding (Logo + Text) & Policy Links */}
      <div className="fixed bottom-2 left-4 z-20 hidden md:flex items-center gap-2.5 px-3 py-1.5 rounded-full bg-black/60 backdrop-blur-md border border-white/10 text-[11px] text-slate-400 shadow-lg select-none">
        <div
          className="flex items-center gap-1.5 cursor-pointer hover:opacity-90 transition-opacity"
          onClick={() => window.location.href = '/'}
          title="SpotPop Home"
        >
          <SpotPopLogo variant="icon" size={18} />
          <div className="flex items-center font-outfit text-xs font-black tracking-tight leading-none">
            <span className="text-white">Spot</span>
            <span className="text-[#FF1493]">Pop</span>
          </div>
        </div>
        <span className="text-white/20">|</span>
        <button
          onClick={() => setPolicyModal({ isOpen: true, tab: 'terms' })}
          className="hover:text-slate-200 transition-colors"
        >
          Terms
        </button>
        <span>·</span>
        <button
          onClick={() => setPolicyModal({ isOpen: true, tab: 'privacy' })}
          className="hover:text-slate-200 transition-colors"
        >
          Privacy
        </button>
        <span>·</span>
        <button
          onClick={() => setPolicyModal({ isOpen: true, tab: 'refund' })}
          className="hover:text-slate-200 transition-colors"
        >
          Refunds
        </button>
        <span>·</span>
        <button
          onClick={() => setPolicyModal({ isOpen: true, tab: 'content' })}
          className="hover:text-slate-200 transition-colors"
        >
          Content Policy
        </button>
        <span>·</span>
        <button
          onClick={() => {
            setHelpReportSpotId(null);
            setIsHelpReportOpen(true);
          }}
          className="hover:text-pink-400 text-pink-400 font-semibold transition-colors flex items-center gap-1"
          title="Report an issue or get help from admin"
        >
          <span>Help &amp; Report</span>
        </button>
      </div>

      {/* ================= MODALS & DRAWERS (LAZY-LOADED) ================= */}
      <Suspense fallback={null}>
        {/* Creation / Edit Modal */}
        {isCreateModalOpen && (
          <CreateSpotModal
            isOpen={isCreateModalOpen}
            onClose={() => {
              setIsCreateModalOpen(false);
              setEditingSpot(null);
              setClaimNearSpot(null);
            }}
            initialTier={createModalTier}
            onSuccess={handleSpotSaved}
            editSpot={editingSpot}
            authToken={authToken}
            currentUser={currentUser}
            preferredNearSpot={claimNearSpot}
          />
        )}

        {/* Spot Detail Modal */}
        {selectedSpot && (
          <SpotDetailModal
            spot={selectedSpot}
            currentUser={currentUser}
            authToken={authToken}
            onClose={() => setSelectedSpot(null)}
            onSearchTag={(tag) => {
              setSelectedSpot(null);
              setSearchInitialQuery(tag);
              setIsSearchOpen(true);
            }}
            onOpenShareKit={(spot) => {
              setSelectedSpot(null);
              setShareKitSpot(spot);
            }}
            onFlyToSpot={flyToSpot}
            onOpenCreatorProfile={(username) => {
              setSelectedCreatorUsername(username);
            }}
            onEditSpot={handleEditSpot}
            onDeleteSpot={handleDeleteSpot}
            onRequireLogin={() => setIsAccountOpen(true)}
            onStartCreate={() => {
              setSelectedSpot(null);
              handleStartCreate();
            }}
            onClaimNearby={(neighbor) => {
              setSelectedSpot(null);
              setTargetFocus({ x: neighbor.x + 190, y: neighbor.y, zoom: 1.25, timestamp: Date.now() });
              handleStartCreate(undefined, neighbor);
            }}
            onFollowChange={(creatorName) => {
              setSpots(prev => prev.map(s => s.creatorName.toLowerCase() === creatorName.toLowerCase() ? { ...s, isLocked: false } : s));
              if (selectedSpot && selectedSpot.creatorName.toLowerCase() === creatorName.toLowerCase()) {
                setSelectedSpot(prev => prev ? { ...prev, isLocked: false } : null);
              }
            }}
          />
        )}

        {/* Viral Share Kit Modal */}
        {shareKitSpot && (
          <ViralShareKitModal
            isOpen={!!shareKitSpot}
            onClose={() => setShareKitSpot(null)}
            spot={shareKitSpot}
          />
        )}

        {/* Universal Search & Discovery Drawer */}
        <SearchDrawer
          isOpen={isSearchOpen}
          initialQuery={searchInitialQuery}
          onClose={() => {
            setIsSearchOpen(false);
            setSearchInitialQuery('');
          }}
          onSelectSpot={(spot) => {
            flyToSpot(spot);
          }}
          onSelectCreator={(username) => {
            setSelectedCreatorUsername(username);
          }}
        />

        {/* Live Canvas Activity Drawer */}
        <ActivityDrawer
          isOpen={isActivityOpen}
          currentUser={currentUser}
          authToken={authToken}
          onClose={() => setIsActivityOpen(false)}
          onUpdateUnreadCount={setUnreadActivityCount}
          onSelectSpotById={(spotId) => {
            const spot = spots.find(s => s.id === spotId);
            if (spot) flyToSpot(spot);
          }}
        />

        {/* Creator Profile Modal */}
        {selectedCreatorUsername && (
          <CreatorProfileModal
            username={selectedCreatorUsername}
            currentUser={currentUser}
            authToken={authToken}
            canvasSpots={spots}
            onClose={() => setSelectedCreatorUsername(null)}
            onSelectSpot={flyToSpot}
            onOpenStories={(spotId) => {
              setStoriesInitialSpotId(spotId || null);
              setIsStoriesOpen(true);
            }}
            onProfileUpdated={(updated) => {
              setCurrentUser(prev => prev ? { ...prev, ...updated } : prev);
            }}
            onOpenAccountModal={() => setIsAccountOpen(true)}
            onLogout={handleLogout}
          />
        )}

        {/* User Account / Login Drawer */}
        {isAccountOpen && (
          <UserAccountModal
            isOpen={isAccountOpen}
            onClose={() => {
              setIsAccountOpen(false);
              setAuthNoticeMessage(null);
            }}
            currentUser={currentUser}
            allSpots={spots}
            noticeMessage={authNoticeMessage}
            onLoginSuccess={handleLoginSuccess}
            onLogout={handleLogout}
            onSelectSpot={flyToSpot}
            onEditSpot={handleEditSpot}
            onDeleteSpot={handleDeleteSpot}
            onStartCreate={() => handleStartCreate()}
            onOpenCreatorProfile={(u) => setSelectedCreatorUsername(u)}
            onAccountDeleted={handleAccountDeleted}
            onOpenHelpReport={() => {
              setHelpReportSpotId(null);
              setIsHelpReportOpen(true);
            }}
            onOpenPolicy={(tab) => setPolicyModal({ isOpen: true, tab })}
          />
        )}

        {/* Admin Panel Modal */}
        {isAdminOpen && (
          <AdminPanelModal
            isOpen={isAdminOpen}
            onClose={() => setIsAdminOpen(false)}
            onRefreshSpots={loadCanvasData}
            onSelectSpot={flyToSpot}
          />
        )}

        {/* Friends & Connections Modal */}
        {isFriendsOpen && (
          <FriendsModal
            isOpen={isFriendsOpen}
            onClose={() => setIsFriendsOpen(false)}
            currentUser={currentUser}
            authToken={authToken}
            allSpots={spots}
            onSelectSpot={flyToSpot}
            onOpenCreatorProfile={(username) => setSelectedCreatorUsername(username)}
            onRequireLogin={() => setIsAccountOpen(true)}
            onFollowChange={() => {
              loadCanvasData();
            }}
            onRefreshSpots={loadCanvasData}
          />
        )}

        {/* Transparency Policies Modal */}
        {policyModal.isOpen && (
          <PolicyModal
            isOpen={policyModal.isOpen}
            initialTab={policyModal.tab}
            onClose={() => setPolicyModal({ isOpen: false, tab: 'terms' })}
          />
        )}

        {/* Pop Stories Full-Screen Vertical Feed Modal */}
        {isStoriesOpen && (
          <PopStoriesModal
            isOpen={isStoriesOpen}
            initialSpotId={storiesInitialSpotId}
            currentUser={currentUser}
            authToken={authToken}
            onRequireLogin={() => setIsAccountOpen(true)}
            onClose={() => {
              setIsStoriesOpen(false);
              setStoriesInitialSpotId(null);
            }}
            spots={spots}
            onFlyToSpot={flyToSpot}
            onSelectSpot={(spot) => setSelectedSpot(spot)}
            onOpenShareKit={(spot) => setShareKitSpot(spot)}
            onOpenCreatorProfile={(username) => setSelectedCreatorUsername(username)}
            onStartCreate={() => handleStartCreate()}
          />
        )}

        {/* Help & Issue Report Modal */}
        {isHelpReportOpen && (
          <HelpReportModal
            isOpen={isHelpReportOpen}
            onClose={() => {
              setIsHelpReportOpen(false);
              setHelpReportSpotId(null);
            }}
            currentUser={currentUser}
            initialSpotId={helpReportSpotId}
          />
        )}
      </Suspense>
    </div>
  );
}

export default App;
