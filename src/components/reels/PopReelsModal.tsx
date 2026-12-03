import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import confetti from 'canvas-confetti';
import { Spot, Comment, User } from '../../types';
import { SpotCard } from '../canvas/SpotCard';
import { SpotPopLogo } from '../brand/SpotPopLogo';
import { api } from '../../services/api';
import { AppIcon } from '../common/AppIcon';
import { FriendsOnlyLockedCard } from './FriendsOnlyLockedCard';
import { checkAndSoftenVulgarity } from '../../utils/vulgarityFilter';
import { getPopSocialEntries } from '../../utils/socialLinks';

interface PopReelsModalProps {
  isOpen: boolean;
  onClose: () => void;
  spots: Spot[];
  currentUser?: User | null;
  authToken?: string | null;
  onRequireLogin?: () => void;
  onFlyToSpot?: (spot: Spot) => void;
  onSelectSpot?: (spot: Spot) => void;
  onOpenShareKit?: (spot: Spot) => void;
  onOpenCreatorProfile?: (username: string) => void;
  onStartCreate?: () => void;
  initialSpotId?: string | null;
}

const QUICK_REACTIONS = ['🔥', '❤️', '👏', '😂', '😮', '🚀', '💯'];

// Memoized Ambient Backdrop: Avoids GPU blur re-rasterization on modal state updates
const AmbientReelsBackdrop: React.FC<{ spot?: Spot }> = React.memo(
  ({ spot }) => {
    if (!spot) return null;
    return (
      <div
        className="absolute inset-0 bg-cover bg-center opacity-25 pointer-events-none will-change-transform"
        style={{
          backgroundImage: spot.content?.imageUrl ? `url(${spot.content.imageUrl})` : undefined,
          backgroundColor: spot.background || '#090a0f',
          filter: 'blur(36px)',
          transform: 'scale(1.15)',
        }}
      />
    );
  },
  (prev, next) =>
    prev.spot?.id === next.spot?.id &&
    prev.spot?.content?.imageUrl === next.spot?.content?.imageUrl &&
    prev.spot?.background === next.spot?.background
);

interface ReelsAudioPlayerProps {
  spot: Spot;
  isActive: boolean;
  isMuted: boolean;
  isLocked: boolean;
  onRequireUnlock?: () => void;
}

// Dedicated Audio Component: Isolates audio time updates from modal re-renders
const ReelsAudioPlayer: React.FC<ReelsAudioPlayerProps> = React.memo(
  ({ spot, isActive, isMuted, isLocked, onRequireUnlock }) => {
    const audioUrl = spot.content?.audio?.url;
    const initialDur = spot.content?.audio?.duration || 15;
    const [isPlaying, setIsPlaying] = useState(false);
    const [currentTime, setCurrentTime] = useState(0);
    const [duration, setDuration] = useState(initialDur);
    const audioRef = useRef<HTMLAudioElement | null>(null);
    const timelineRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
      if (!isActive || !audioUrl || isLocked) {
        if (audioRef.current) {
          audioRef.current.pause();
          audioRef.current = null;
        }
        setIsPlaying(false);
        setCurrentTime(0);
        return;
      }

      let isCancelled = false;
      const playTimer = setTimeout(() => {
        if (isCancelled || !audioUrl || isMuted || isLocked) return;

        const audio = new Audio(audioUrl);
        audio.loop = true;
        audio.muted = isMuted;
        audio.ontimeupdate = () => {
          if (!isCancelled && audio) {
            const cur = audio.currentTime || 0;
            const rawDur = audio.duration;
            const dur =
              rawDur && !isNaN(rawDur) && isFinite(rawDur) && rawDur > 0
                ? rawDur
                : initialDur;
            setCurrentTime(cur);
            setDuration(dur);
          }
        };
        audio.onplay = () => {
          if (!isCancelled) setIsPlaying(true);
        };
        audio.onplaying = () => {
          if (!isCancelled) setIsPlaying(true);
        };
        audio.onpause = () => {
          if (!isCancelled) setIsPlaying(false);
        };
        audio.onended = () => {
          if (!isCancelled) setIsPlaying(false);
        };

        audioRef.current = audio;
        audio
          .play()
          .then(() => {
            if (!isCancelled) setIsPlaying(true);
          })
          .catch((err) => {
            console.warn('[ReelsAudio] Autoplay notice:', err);
            if (!isCancelled) setIsPlaying(false);
          });
      }, 120);

      return () => {
        isCancelled = true;
        clearTimeout(playTimer);
        if (audioRef.current) {
          audioRef.current.pause();
          audioRef.current = null;
        }
      };
    }, [isActive, audioUrl, isMuted, isLocked, initialDur]);

    useEffect(() => {
      if (audioRef.current) {
        audioRef.current.muted = isMuted;
      }
    }, [isMuted]);

    useEffect(() => {
      if (!isActive) return;
      const handleCustomToggle = () => {
        if (!audioRef.current && audioUrl) {
          const audio = new Audio(audioUrl);
          audio.loop = true;
          audio.muted = isMuted;
          audio.ontimeupdate = () => {
            if (audio) {
              const cur = audio.currentTime || 0;
              const rawDur = audio.duration;
              const dur =
                rawDur && !isNaN(rawDur) && isFinite(rawDur) && rawDur > 0
                  ? rawDur
                  : initialDur;
              setCurrentTime(cur);
              setDuration(dur);
            }
          };
          audio.onplay = () => setIsPlaying(true);
          audio.onplaying = () => setIsPlaying(true);
          audio.onpause = () => setIsPlaying(false);
          audio.onended = () => setIsPlaying(false);
          audioRef.current = audio;
          audio.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
          return;
        }
        if (audioRef.current) {
          if (audioRef.current.paused) {
            audioRef.current.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
          } else {
            audioRef.current.pause();
            setIsPlaying(false);
          }
        }
      };
      window.addEventListener('spotpop:toggle_reel_audio', handleCustomToggle);
      return () => window.removeEventListener('spotpop:toggle_reel_audio', handleCustomToggle);
    }, [isActive, audioUrl, isMuted, initialDur]);

    const togglePlay = (e: React.MouseEvent) => {
      e.stopPropagation();
      if (isLocked) {
        onRequireUnlock?.();
        return;
      }
      if (!audioRef.current) {
        if (audioUrl) {
          const audio = new Audio(audioUrl);
          audio.loop = true;
          audio.muted = isMuted;
          audio.ontimeupdate = () => {
            if (audio) {
              const cur = audio.currentTime || 0;
              const rawDur = audio.duration;
              const dur =
                rawDur && !isNaN(rawDur) && isFinite(rawDur) && rawDur > 0
                  ? rawDur
                  : initialDur;
              setCurrentTime(cur);
              setDuration(dur);
            }
          };
          audio.onplay = () => setIsPlaying(true);
          audio.onplaying = () => setIsPlaying(true);
          audio.onpause = () => setIsPlaying(false);
          audio.onended = () => setIsPlaying(false);
          audioRef.current = audio;
          audio
            .play()
            .then(() => setIsPlaying(true))
            .catch(() => setIsPlaying(false));
        }
        return;
      }

      if (!audioRef.current.paused) {
        audioRef.current.pause();
        setIsPlaying(false);
      } else {
        audioRef.current
          .play()
          .then(() => setIsPlaying(true))
          .catch(() => setIsPlaying(false));
      }
    };

    const handleScrub = (
      e: React.MouseEvent<HTMLDivElement> | React.TouchEvent<HTMLDivElement>
    ) => {
      e.stopPropagation();
      if (!timelineRef.current) return;
      const rect = timelineRef.current.getBoundingClientRect();
      const clientX =
        'clientX' in e
          ? e.clientX
          : e.touches && e.touches[0]
          ? e.touches[0].clientX
          : rect.left;
      const clickRatio = Math.max(
        0,
        Math.min(1, (clientX - rect.left) / rect.width)
      );
      const effectiveDur = duration > 0 ? duration : initialDur;
      const targetTime = clickRatio * effectiveDur;
      if (audioRef.current) {
        audioRef.current.currentTime = targetTime;
      }
      setCurrentTime(targetTime);
    };

    if (!audioUrl) return null;

    return (
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full mt-1.5 p-2 rounded-2xl bg-black/75 border border-white/20 flex flex-col gap-1.5 shadow-2xl select-none"
      >
        <div className="flex items-center justify-between gap-2">
          {/* Play / Pause Toggle Button */}
          <button
            type="button"
            onClick={togglePlay}
            className="w-8 h-8 rounded-full bg-[#1DB954] hover:bg-[#1ed760] active:scale-90 text-black flex items-center justify-center shadow-lg transition-transform cursor-pointer shrink-0"
            title={isPlaying ? 'Pause Audio' : 'Play Audio'}
            aria-label={isPlaying ? 'Pause Audio' : 'Play Audio'}
          >
            <AppIcon name={isPlaying ? 'pause' : 'play'} size="xs" fill="currentColor" className="text-black" />
          </button>

          {/* Audio Track Title & Waveform Indicator */}
          <div className="flex-1 min-w-0 flex items-center gap-1.5">
            <span className="text-xs">🎵</span>
            <span className="truncate text-[11px] font-bold text-white tracking-wide">
              {spot.content?.headline ||
                `Original Sound • @${spot.creatorName || 'creator'}`}
            </span>
            {isPlaying && (
              <div className="flex items-center gap-0.5 h-3 shrink-0">
                <span className="w-0.5 h-2 bg-[#1DB954] rounded-full animate-pulse" />
                <span
                  className="w-0.5 h-3 bg-[#1DB954] rounded-full animate-pulse"
                  style={{ animationDelay: '150ms' }}
                />
                <span
                  className="w-0.5 h-1.5 bg-[#1DB954] rounded-full animate-pulse"
                  style={{ animationDelay: '300ms' }}
                />
              </div>
            )}
          </div>

          {/* Real-time Timestamp */}
          <span className="text-[10px] font-mono font-bold text-white/90 shrink-0">
            {Math.floor(currentTime)}s / {Math.round(duration || 15)}s
          </span>
        </div>

        {/* Interactive Scrubber Line */}
        <div
          ref={timelineRef}
          onClick={handleScrub}
          onTouchMove={handleScrub}
          className="relative w-full h-2 rounded-full bg-white/25 hover:h-2.5 transition-all cursor-pointer flex items-center group"
          title="Click or drag to seek audio timeline"
        >
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#1DB954] to-emerald-400 transition-[width] duration-75 ease-linear relative"
            style={{
              width: `${Math.min(
                100,
                Math.max(0, (currentTime / (duration || 15)) * 100)
              )}%`,
            }}
          >
            <div className="absolute right-0 top-1/2 -translate-y-1/2 w-3 h-3 rounded-full bg-white shadow-md scale-0 group-hover:scale-100 transition-transform" />
          </div>
        </div>
      </div>
    );
  }
);

const isReelEligibleSpot = (s: Spot): boolean =>
  s.status !== 'hidden' && s.id !== 'sp_spotpop_hero' && !s.isPermanentCenter;

export const PopReelsModal: React.FC<PopReelsModalProps> = ({
  isOpen,
  onClose,
  spots,
  currentUser,
  authToken,
  onRequireLogin,
  onFlyToSpot,
  onSelectSpot,
  onOpenShareKit,
  onOpenCreatorProfile,
  onStartCreate,
  initialSpotId,
}) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const getUserLikeKey = (user?: User | null) => {
    if (!user) return null;
    return `spotpop_liked_spots_${user.id || user.username}`;
  };

  const [likedSpotIds, setLikedSpotIds] = useState<Set<string>>(() => {
    if (!currentUser) return new Set();
    const key = `spotpop_liked_spots_${currentUser.id || currentUser.username}`;
    try {
      const saved = localStorage.getItem(key);
      return saved ? new Set(JSON.parse(saved)) : new Set();
    } catch {
      return new Set();
    }
  });

  // Re-sync liked spots whenever user logs in, logs out, or switches accounts
  useEffect(() => {
    if (!currentUser) {
      setLikedSpotIds(new Set());
      return;
    }
    const key = `spotpop_liked_spots_${currentUser.id || currentUser.username}`;
    try {
      const saved = localStorage.getItem(key);
      setLikedSpotIds(saved ? new Set(JSON.parse(saved)) : new Set());
    } catch {
      setLikedSpotIds(new Set());
    }
  }, [currentUser?.id, currentUser?.username]);
  const [followedCreators, setFollowedCreators] = useState<Set<string>>(() => {
    try {
      const saved = localStorage.getItem('spotpop_followed_creators');
      return saved ? new Set(JSON.parse(saved)) : new Set();
    } catch {
      return new Set();
    }
  });
  const [requestedCreators, setRequestedCreators] = useState<Set<string>>(new Set());
  const [likeCounts, setLikeCounts] = useState<Record<string, number>>({});
  const [viewCounts, setViewCounts] = useState<Record<string, number>>({});
  const [reactionCounts, setReactionCounts] = useState<Record<string, Record<string, number>>>({});
  const [heartBurst, setHeartBurst] = useState<{ id: string; x: number; y: number } | null>(null);
  const [floatingEmojis, setFloatingEmojis] = useState<{ id: string; emoji: string; x: number; y: number }[]>([]);
  const [isAudioMuted, setIsAudioMuted] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [unlockedSpotIds, setUnlockedSpotIds] = useState<Set<string>>(new Set());
  const [previewSpotIds, setPreviewSpotIds] = useState<Set<string>>(new Set());
  const [isFullscreen, setIsFullscreen] = useState(false);
  const phoneStageRef = useRef<HTMLDivElement>(null);

  // Comments Drawer State
  const [isCommentsOpen, setIsCommentsOpen] = useState(false);
  const [commentsSpotId, setCommentsSpotId] = useState<string | null>(null);
  const [commentsList, setCommentsList] = useState<Comment[]>([]);
  const [commentInput, setCommentInput] = useState('');
  const [replyingTo, setReplyingTo] = useState<{ id: string; authorName: string } | null>(null);
  const [isSubmittingComment, setIsSubmittingComment] = useState(false);

  // Quick Reactions Bar Toggle
  const [showReactionsBar, setShowReactionsBar] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const lastTapRef = useRef<{ time: number; x: number; y: number }>({ time: 0, x: 0, y: 0 });
  const toastTimerRef = useRef<NodeJS.Timeout | null>(null);
  const viewedSpotsRef = useRef<Set<string>>(new Set());
  const preloadedUrlsRef = useRef<Set<string>>(new Set());
  const scrollRafRef = useRef<number | null>(null);

  // Shuffled Feed State: Initialized on modal open, preserved across views, and re-shuffled only on explicit Mix click
  const [shuffledSpots, setShuffledSpots] = useState<Spot[]>([]);
  const hasOpenedRef = useRef(false);
  const lastInitialSpotIdRef = useRef<string | null>(null);

  const showToast = useCallback((msg: string) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToastMessage(msg);
    toastTimerRef.current = setTimeout(() => {
      setToastMessage(null);
    }, 2400);
  }, []);

  // Pure Fisher-Yates shuffle generator (guarantees deduplication and 100% unique order)
  const createShuffledPool = useCallback((sourceSpots: Spot[], pinnedId?: string | null) => {
    const published = sourceSpots.filter(isReelEligibleSpot);
    const uniqueMap = new Map<string, Spot>();
    published.forEach(s => {
      if (!uniqueMap.has(s.id)) {
        uniqueMap.set(s.id, s);
      }
    });
    const pool = Array.from(uniqueMap.values());

    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }

    if (pinnedId) {
      const foundIdx = pool.findIndex(s => s.id === pinnedId || s.slug === pinnedId);
      if (foundIdx > 0) {
        const [target] = pool.splice(foundIdx, 1);
        pool.unshift(target);
      }
    }

    return pool;
  }, []);

  // Initialize feed strictly when modal opens or initialSpotId changes
  useEffect(() => {
    if (isOpen) {
      const isInitialOpen = !hasOpenedRef.current;
      const isNewInitial = initialSpotId !== lastInitialSpotIdRef.current;
      hasOpenedRef.current = true;
      lastInitialSpotIdRef.current = initialSpotId || null;

      if (isInitialOpen || isNewInitial || shuffledSpots.length === 0) {
        const fresh = createShuffledPool(spots, initialSpotId);
        setShuffledSpots(fresh);
        setActiveIndex(0);
        if (containerRef.current) {
          containerRef.current.scrollTop = 0;
        }
      }
    } else {
      hasOpenedRef.current = false;
      viewedSpotsRef.current.clear();
    }
  }, [isOpen, initialSpotId, createShuffledPool]);

  // Handle explicit user shuffle/mix request
  const handleShuffleClick = useCallback(() => {
    const fresh = createShuffledPool(spots);
    setShuffledSpots(fresh);
    setActiveIndex(0);
    if (containerRef.current) {
      containerRef.current.scrollTop = 0;
    }
    showToast('Shuffled Stories discovery feed! 🔀');
  }, [spots, createShuffledPool, showToast]);

  // Fullscreen and Blurred Preview Toggles
  const handleToggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      phoneStageRef.current?.requestFullscreen?.().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen?.().catch(() => {});
      setIsFullscreen(false);
    }
  }, []);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const handleTogglePreview = useCallback((spotId: string) => {
    setPreviewSpotIds((prev) => {
      const next = new Set(prev);
      if (next.has(spotId)) {
        next.delete(spotId);
      } else {
        next.add(spotId);
      }
      return next;
    });
  }, []);

  // Sync background updates (likes, views, comments) in-place without altering feed ordering
  useEffect(() => {
    if (!isOpen || shuffledSpots.length === 0) return;
    const spotMap = new Map(spots.map(s => [s.id, s]));
    let hasChanges = false;
    const updated = shuffledSpots.map(s => {
      const fresh = spotMap.get(s.id);
      if (fresh && (
        fresh.viewsCount !== s.viewsCount ||
        fresh.likesCount !== s.likesCount ||
        fresh.commentsCount !== s.commentsCount ||
        fresh.reactions !== s.reactions
      )) {
        hasChanges = true;
        return { ...s, ...fresh };
      }
      return s;
    });
    if (hasChanges) {
      setShuffledSpots(updated);
    }
  }, [spots, isOpen]);

  const fallbackSpots = useMemo(() => spots.filter(isReelEligibleSpot), [spots]);
  const displaySpots = shuffledSpots.length > 0 ? shuffledSpots : fallbackSpots;

  // Record Real View Event and deduplicate preloads when active slide changes
  useEffect(() => {
    if (!isOpen || displaySpots.length === 0) return;
    const currentSpot = displaySpots[activeIndex];
    if (currentSpot && !viewedSpotsRef.current.has(currentSpot.id)) {
      viewedSpotsRef.current.add(currentSpot.id);
      setViewCounts(prev => ({
        ...prev,
        [currentSpot.id]: (prev[currentSpot.id] ?? currentSpot.viewsCount ?? 0) + 1,
      }));
      api.recordView(currentSpot.id).then(res => {
        if (res?.viewsCount) {
          setViewCounts(prev => ({ ...prev, [currentSpot.id]: res.viewsCount }));
        }
      });
    }

    // High-Speed Preloader: Preload next 2 upcoming slides once so GIFs & photos play instantly
    for (let offset = 1; offset <= 2; offset++) {
      const nextSpot = displaySpots[activeIndex + offset];
      const imgUrl = nextSpot?.content?.imageUrl;
      if (imgUrl && !preloadedUrlsRef.current.has(imgUrl)) {
        preloadedUrlsRef.current.add(imgUrl);
        const preloadImg = new Image();
        preloadImg.decoding = 'async';
        preloadImg.src = imgUrl;
      }
    }
  }, [activeIndex, isOpen, displaySpots]);

  // Keep comments drawer synchronized if opened while navigating
  useEffect(() => {
    if (!isOpen || !isCommentsOpen || displaySpots.length === 0) return;
    const currentSpot = displaySpots[activeIndex];
    if (currentSpot) {
      setCommentsSpotId(currentSpot.id);
      api.getComments(currentSpot.id).then(res => setCommentsList(res || [])).catch(() => {});
    }
  }, [activeIndex, isOpen, isCommentsOpen, displaySpots]);

  // Scroll listener using client height for smooth snap detection with RAF throttle
  const handleScroll = useCallback(() => {
    if (scrollRafRef.current) return;

    scrollRafRef.current = requestAnimationFrame(() => {
      scrollRafRef.current = null;
      if (!containerRef.current) return;
      const container = containerRef.current;
      const scrollPos = container.scrollTop;
      const slideHeight = container.clientHeight;
      if (slideHeight > 0) {
        const newIndex = Math.round(scrollPos / slideHeight);
        if (newIndex >= 0 && newIndex < displaySpots.length && newIndex !== activeIndex) {
          setActiveIndex(newIndex);
          setIsCommentsOpen(false);
          setShowReactionsBar(false);
        }
      }
    });
  }, [activeIndex, displaySpots.length]);

  // Keyboard navigation (ArrowUp, ArrowDown, Space, Escape)
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isCommentsOpen) {
          setIsCommentsOpen(false);
        } else {
          onClose();
        }
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        const nextIdx = Math.min(displaySpots.length - 1, activeIndex + 1);
        document.getElementById(`reel-slide-${nextIdx}`)?.scrollIntoView({ behavior: 'smooth' });
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const prevIdx = Math.max(0, activeIndex - 1);
        document.getElementById(`reel-slide-${prevIdx}`)?.scrollIntoView({ behavior: 'smooth' });
      } else if (e.key === ' ') {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('spotpop:toggle_reel_audio'));
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, activeIndex, displaySpots.length, isCommentsOpen, onClose]);

  // Instant Double-Click / Double-Tap Like Action
  const handleToggleLike = async (spot: Spot, clientX?: number, clientY?: number, isDoubleTap = false) => {
    if (!currentUser) {
      onRequireLogin?.();
      return;
    }
    const spotId = spot.id;
    const currentlyLiked = likedSpotIds.has(spotId);
    const newLiked = !currentlyLiked;

    if (isDoubleTap && clientX && clientY) {
      setHeartBurst({ id: spotId, x: clientX, y: clientY });
      setTimeout(() => setHeartBurst(null), 650);
    }

    setLikedSpotIds(prev => {
      const next = new Set(prev);
      if (newLiked) {
        next.add(spotId);
      } else {
        next.delete(spotId);
      }
      try {
        if (currentUser) {
          const key = `spotpop_liked_spots_${currentUser.id || currentUser.username}`;
          localStorage.setItem(key, JSON.stringify(Array.from(next)));
        }
      } catch (_) {}
      return next;
    });

    setLikeCounts(c => {
      const cur = c[spotId] !== undefined ? c[spotId] : (spot.likesCount || spot.sharesCount || 0);
      return { ...c, [spotId]: newLiked ? cur + 1 : Math.max(0, cur - 1) };
    });

    if (newLiked) {
      confetti({
        particleCount: 30,
        spread: 60,
        origin: { y: 0.65, x: 0.82 },
        colors: ['#FF2E93', '#FF007F', '#FFB800'],
      });
    }

    try {
      const res = await api.toggleSpotLike(spotId, newLiked ? 'like' : 'unlike');
      if (res && res.likesCount !== undefined) {
        setLikeCounts(c => ({ ...c, [spotId]: res.likesCount }));
      }
    } catch (err) {
      console.warn('[PopReels] Like API failed:', err);
    }
  };

  // Pop React: Emoji reaction trigger
  const handleEmojiReaction = async (spot: Spot, emoji: string) => {
    const spotId = spot.id;
    const id = `${Date.now()}_${Math.random()}`;
    const x = window.innerWidth / 2 + (Math.random() * 80 - 40);
    const y = window.innerHeight * 0.7;
    setFloatingEmojis(prev => [...prev, { id, emoji, x, y }]);
    setTimeout(() => {
      setFloatingEmojis(prev => prev.filter(e => e.id !== id));
    }, 1200);

    setReactionCounts(prev => {
      const curSpotReacts = prev[spotId] ?? spot.reactions ?? {};
      return {
        ...prev,
        [spotId]: {
          ...curSpotReacts,
          [emoji]: (curSpotReacts[emoji] || 0) + 1,
        },
      };
    });

    showToast(`Reacted with ${emoji}!`);

    try {
      const res = await api.sendReaction(spotId, emoji);
      if (res) {
        setReactionCounts(prev => ({ ...prev, [spotId]: res }));
      }
    } catch (e) {
      console.warn('Reaction failed:', e);
    }
  };

  // Open Comments Drawer
  const handleOpenComments = async (spot: Spot) => {
    setCommentsSpotId(spot.id);
    setIsCommentsOpen(true);
    setReplyingTo(null);
    try {
      const comments = await api.getComments(spot.id);
      setCommentsList(comments);
    } catch (err) {
      console.warn('Could not load comments:', err);
    }
  };

  // Submit Comment
  const handlePostComment = async () => {
    const targetSpotId = commentsSpotId || currentSpot?.id;
    if (!commentInput.trim() || !targetSpotId || isSubmittingComment) return;
    setIsSubmittingComment(true);
    try {
      const { cleanText, hasVulgarity } = checkAndSoftenVulgarity(commentInput.trim());
      const authorName = currentUser?.displayName || currentUser?.username || 'Spotter';
      const authorAvatar = currentUser?.avatarUrl;
      const newComment = await api.addComment(
        targetSpotId,
        cleanText,
        replyingTo?.id,
        authorName,
        authorAvatar,
      );
      if (newComment) {
        setCommentsList(prev => {
          if (replyingTo) {
            return prev.map(c => {
              if (c.id === replyingTo.id) {
                return { ...c, replies: [...(c.replies || []), newComment] };
              }
              return c;
            });
          }
          return [newComment, ...prev];
        });
        setCommentInput('');
        setReplyingTo(null);
        showToast(hasVulgarity ? '✨ Softened strong language to keep comments friendly!' : 'Comment posted! ✨');
        window.dispatchEvent(new CustomEvent('spotpop:refresh'));
      }
    } catch (err: any) {
      showToast(err.message || 'Failed to post comment');
    } finally {
      setIsSubmittingComment(false);
    }
  };

  const isSelfUser = (nameOrId?: string): boolean => {
    if (!nameOrId) return false;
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
    const cleanTarget = norm(nameOrId);
    if (!cleanTarget) return false;

    const curU = norm(cur.username);
    const curD = norm(cur.displayName);
    const curId = norm(cur.id);

    return Boolean(
      cleanTarget === curU ||
      cleanTarget === curD ||
      cleanTarget === curId ||
      cleanTarget === `usr${curU}` ||
      `usr${cleanTarget}` === curId
    );
  };

  // Toggle Creator Follow (100% Real Backend Persistence)
  const handleToggleFollow = async (creatorName: string) => {
    if (!currentUser) {
      onRequireLogin?.();
      return;
    }
    if (!creatorName || isSelfUser(creatorName)) return;
    const isCurrentlyFollowing = followedCreators.has(creatorName);

    try {
      if (isCurrentlyFollowing) {
        await api.unfollowUser(creatorName, authToken || undefined);
        setFollowedCreators(prev => {
          const next = new Set(prev);
          next.delete(creatorName);
          return next;
        });
        setRequestedCreators(prev => {
          const next = new Set(prev);
          next.delete(creatorName);
          return next;
        });
        showToast(`Unfollowed @${creatorName}`);
      } else {
        const res = await api.followUser(creatorName, authToken || undefined);
        if (res.isFollowing || res.followStatus === 'accepted') {
          setFollowedCreators(prev => new Set(prev).add(creatorName));
          setRequestedCreators(prev => {
            const next = new Set(prev);
            next.delete(creatorName);
            return next;
          });
          // Unlock any locked spots by this creator
          setUnlockedSpotIds(prev => {
            const next = new Set(prev);
            displaySpots.forEach(s => {
              if (s.creatorName.toLowerCase() === creatorName.toLowerCase()) {
                next.add(s.id);
              }
            });
            return next;
          });
          confetti({
            particleCount: 40,
            spread: 60,
            origin: { y: 0.6, x: 0.5 },
            colors: ['#FF2E93', '#7928CA', '#00F0FF'],
          });
          showToast(`Now following @${creatorName}! ✨`);
        } else if (res.isRequested || res.followStatus === 'pending') {
          setRequestedCreators(prev => new Set(prev).add(creatorName));
          showToast(`Follow request sent to @${creatorName} ⏳`);
        }
      }
    } catch (err: any) {
      console.warn('Follow request error:', err);
      showToast(err.message || 'Follow request failed');
    }
  };

  // Real Share Handler
  const handleShare = async (spot: Spot) => {
    const url = `${window.location.origin}/?spot=${spot.slug || spot.id}`;
    const title = spot.content?.headline || `Pop by @${spot.creatorName}`;
    const text = spot.content?.text || 'Check out this Pop on SpotPop!';

    api.recordShare(spot.id);

    if (navigator.share) {
      try {
        await navigator.share({ title, text, url });
        showToast('Shared successfully!');
        return;
      } catch (err: any) {
        if (err.name === 'AbortError') return;
      }
    }

    try {
      await navigator.clipboard.writeText(url);
      showToast('Link copied to clipboard! 📋');
    } catch {
      showToast('Link: ' + url);
    }
    onOpenShareKit?.(spot);
  };

  // Card Double-Tap / Click Detection (Scoped exclusively to card stage)
  const handleCardDoubleTap = (e: React.MouseEvent | React.TouchEvent, spot: Spot) => {
    e.stopPropagation();
    const now = Date.now();
    const clientX = 'clientX' in e ? e.clientX : (e.touches && e.touches[0] ? e.touches[0].clientX : window.innerWidth / 2);
    const clientY = 'clientY' in e ? e.clientY : (e.touches && e.touches[0] ? e.touches[0].clientY : window.innerHeight / 2);

    if (now - lastTapRef.current.time < 350) {
      handleToggleLike(spot, clientX, clientY, true);
      lastTapRef.current = { time: 0, x: 0, y: 0 };
    } else {
      lastTapRef.current = { time: now, x: clientX, y: clientY };
    }
  };

  // Helper to format text with clickable @mentions and #hashtags
  const renderRichText = (text: string) => {
    const words = text.split(/(\s+)/);
    return words.map((word, i) => {
      if (word.startsWith('@') && word.length > 1) {
        const username = word.slice(1).replace(/[^a-zA-Z0-9_]/g, '');
        return (
          <span
            key={i}
            onClick={(e) => {
              e.stopPropagation();
              onClose();
              onOpenCreatorProfile?.(username);
            }}
            className="text-pink-400 font-bold hover:underline cursor-pointer"
          >
            {word}
          </span>
        );
      }
      if (word.startsWith('#') && word.length > 1) {
        return (
          <span key={i} className="text-cyan-400 font-semibold">
            {word}
          </span>
        );
      }
      return word;
    });
  };

  const currentSpot = displaySpots[activeIndex];
  if (!isOpen) return null;
  if (displaySpots.length === 0) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Pop Stories"
        className="fixed inset-0 z-50 bg-black/95 flex items-center justify-center p-6 font-sans"
      >
        <div className="max-w-sm w-full rounded-2xl bg-[#12141F] border border-white/15 p-6 text-center shadow-2xl">
          <p className="text-base font-bold text-white font-outfit">No Pop Stories Yet</p>
          <p className="mt-2 text-xs text-slate-400">
            Claim a Pop on the canvas or check back soon to browse vertical stories.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="mt-4 px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white transition-colors cursor-pointer"
          >
            Back to Canvas
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/95 flex items-center justify-center select-none overflow-hidden touch-none font-sans">
      {/* Ambient Backdrop (Memoized: Renders only when active spot changes, eliminating GPU compositor flicker) */}
      <AmbientReelsBackdrop spot={currentSpot} />
      <div className="absolute inset-0 bg-radial from-transparent via-black/40 to-black/90 pointer-events-none z-10" />

      {/* Floating In-Reel Toast Notification */}
      {toastMessage && (
        <div className="absolute top-20 z-50 left-1/2 -translate-x-1/2 px-4 py-2 rounded-full bg-black/85 backdrop-blur-md border border-white/20 text-white text-xs font-bold shadow-2xl flex items-center gap-2 animate-bounce">
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Floating Emojis Reaction Animation */}
      {floatingEmojis.map((item) => (
        <div
          key={item.id}
          className="fixed pointer-events-none z-50 text-4xl animate-float-up drop-shadow-lg"
          style={{
            left: item.x,
            top: item.y,
            animation: 'floatUp 1.2s ease-out forwards',
          }}
        >
          {item.emoji}
        </div>
      ))}

      {/* DOUBLE-TAP BURSTING HEART (Insta-style smooth bounce, zero screen flash) */}
      {heartBurst && (
        <div
          className="fixed pointer-events-none z-50 text-6xl animate-bounce drop-shadow-[0_4px_12px_rgba(255,46,147,0.7)]"
          style={{
            left: heartBurst.x - 30,
            top: heartBurst.y - 30,
          }}
        >
          ❤️
        </div>
      )}

      {/* MAIN PHONE CONTAINER: Native App-Like 9:16 Aspect Stage */}
      <div
        ref={phoneStageRef}
        className={`w-full ${
          isFullscreen
            ? 'h-screen max-w-none rounded-none'
            : 'sm:max-w-[430px] h-full sm:h-[94vh] sm:max-h-[850px] sm:rounded-[36px]'
        } bg-[#0A0817] border-0 sm:border sm:border-pink-500/30 relative overflow-hidden flex flex-col justify-between shadow-[0_0_80px_rgba(255,46,147,0.2),0_0_120px_rgba(0,0,0,0.95)] z-20`}
        style={{ transform: 'translateZ(0)', contain: 'layout style paint' }}
      >
        {/* Ambient Neon Purple Corner Waves */}
        <div className="absolute bottom-0 right-0 w-64 h-48 pointer-events-none opacity-80 z-10 overflow-hidden">
          <svg viewBox="0 0 240 180" className="w-full h-full text-purple-700/40" fill="none">
            <path
              d="M30 180 C 70 110, 140 140, 240 60 L240 180 Z"
              fill="currentColor"
            />
            <path
              d="M80 180 C 120 135, 170 150, 240 90"
              stroke="#FF2E93"
              strokeWidth="2.5"
              strokeOpacity="0.8"
              fill="none"
            />
            <path
              d="M130 180 C 160 150, 190 160, 240 120"
              stroke="#A855F7"
              strokeWidth="1.5"
              strokeOpacity="0.6"
              fill="none"
            />
          </svg>
        </div>

        {/* Top Header Bar: SpotPop Brand & Discovery / Controls */}
        <div className="absolute top-4 inset-x-0 z-40 px-4 py-2 pt-safe flex items-center justify-between bg-gradient-to-b from-black/80 via-black/30 to-transparent pointer-events-auto">
          {/* SpotPop Brand Pill */}
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-black/60 backdrop-blur-md border border-white/20 shadow-md">
            <div className="w-5 h-5 rounded-md bg-[#FF2E93] text-white font-black text-[10px] flex items-center justify-center shadow-sm">
              SP
            </div>
            <span className="text-sm font-extrabold text-white tracking-tight font-outfit">
              SpotPop
            </span>
          </div>

          <div className="flex items-center gap-2">
            {/* Perspective Shuffle / Discover Button */}
            <button
              onClick={handleShuffleClick}
              className="px-2.5 py-1.5 rounded-full bg-black/60 backdrop-blur-md border border-white/20 text-white/90 text-xs font-bold hover:bg-white/20 active:scale-95 transition-all cursor-pointer flex items-center gap-1 shadow-md"
              title="Shuffle / Discover New Pops"
              aria-label="Discover"
            >
              <span>🔀</span>
              <span className="hidden xs:inline text-[11px]">Mix</span>
            </button>

            {/* Audio Mute/Unmute toggle */}
            {currentSpot?.content?.audio && (
              <button
                onClick={() => setIsAudioMuted(prev => !prev)}
                className="w-9 h-9 rounded-full bg-black/60 backdrop-blur-md border border-white/20 text-white flex items-center justify-center hover:bg-black/80 active:scale-95 transition-all cursor-pointer shadow-md"
                title={isAudioMuted ? 'Unmute' : 'Mute'}
                aria-label="Toggle Audio"
              >
                <AppIcon name={isAudioMuted ? 'volume-x' : 'volume-2'} size="sm" />
              </button>
            )}

            {/* Fullscreen Expand/Minimize Toggle */}
            <button
              onClick={handleToggleFullscreen}
              className="w-9 h-9 rounded-full bg-black/60 backdrop-blur-md border border-white/20 text-white flex items-center justify-center hover:bg-white/20 active:scale-90 transition-all cursor-pointer shadow-md"
              title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
              aria-label="Toggle Fullscreen"
            >
              <AppIcon name={isFullscreen ? 'minimize' : 'fullscreen'} size="sm" />
            </button>

            {/* Close Stories Button */}
            <button
              onClick={onClose}
              className="w-9 h-9 rounded-full bg-black/60 backdrop-blur-md border border-white/20 text-white flex items-center justify-center hover:bg-white/20 active:scale-90 transition-all cursor-pointer shadow-md"
              title="Close Stories"
              aria-label="Close"
            >
              <AppIcon name="close" size="sm" />
            </button>
          </div>
        </div>

        {/* Vertical Snap Scroll Container - Hardware accelerated, no scroll-smooth conflict */}
        <div
          ref={containerRef}
          onScroll={handleScroll}
          className="w-full h-full overflow-y-scroll snap-y snap-mandatory relative z-20 no-scrollbar touch-pan-y overscroll-contain"
          style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
        >
          {displaySpots.map((spot, idx) => {
            // Windowed virtualization: keep empty snap slots offscreen so thousands of blur layers never mount in DOM
            if (Math.abs(idx - activeIndex) > 2) {
              return (
                <div
                  key={spot.id}
                  id={`reel-slide-${idx}`}
                  className="h-full w-full snap-start relative shrink-0 overflow-hidden select-none"
                  style={{ contain: 'strict' }}
                />
              );
            }

            const isLiked = likedSpotIds.has(spot.id);
            const likeCount = likeCounts[spot.id] !== undefined
              ? likeCounts[spot.id]
              : (spot.likesCount !== undefined ? spot.likesCount : (spot.sharesCount || 0));
            const viewCount = viewCounts[spot.id] !== undefined ? viewCounts[spot.id] : (spot.viewsCount || 0);
            const spotReactions = reactionCounts[spot.id] || spot.reactions || {};
            const totalReactions = Object.values(spotReactions).reduce((a, b) => a + b, 0);
            const hasAudio = Boolean(spot.content?.audio?.url);
            const isCurrentActive = idx === activeIndex;
            const isNear = Math.abs(idx - activeIndex) <= 1;
            const isFollowing = spot.creatorName ? followedCreators.has(spot.creatorName) : false;
            const commentsDisabled = spot.allowComments === false;
            const isCreatorSelf = isSelfUser(spot.creatorName) || spot.ownerId === currentUser?.id || currentUser?.role === 'admin';
            const isSpotLocked = Boolean(
              spot.isLocked &&
              !isCreatorSelf &&
              !unlockedSpotIds.has(spot.id) &&
              !followedCreators.has(spot.creatorName)
            );
            const isPreviewing = previewSpotIds.has(spot.id);

            return (
              <div
                key={spot.id}
                id={`reel-slide-${idx}`}
                className="h-full w-full snap-start relative shrink-0 overflow-hidden select-none flex flex-col justify-between"
                style={{ contain: 'strict' }}
              >
                {/* 
                  STAGE CONTAINER:
                  If Spot is Locked & Not Previewing: Render Centerpiece FriendsOnlyLockedCard!
                  If Spot is Unlocked or Previewing: Render SpotCard!
                */}
                {isSpotLocked && !isPreviewing ? (
                  <div className="absolute inset-0 flex items-center justify-center pr-14 pl-2 pointer-events-none z-10">
                    <FriendsOnlyLockedCard
                      creatorName={spot.creatorName}
                      isRequested={requestedCreators.has(spot.creatorName)}
                      isPreviewing={false}
                      onRequestFollow={() => handleToggleFollow(spot.creatorName)}
                      onTogglePreview={() => handleTogglePreview(spot.id)}
                      className="pointer-events-auto"
                    />
                  </div>
                ) : (
                  <div className="absolute inset-0 flex items-center justify-center pr-16 pl-4 pointer-events-none z-10">
                    <div
                      onClick={(e) => handleCardDoubleTap(e, spot)}
                      className={`pointer-events-auto transform scale-[1.38] xs:scale-[1.48] sm:scale-[1.58] drop-shadow-[0_20px_50px_rgba(0,0,0,0.85)] cursor-pointer will-change-transform ${
                        isSpotLocked && isPreviewing ? 'filter blur-md opacity-85' : ''
                      }`}
                      style={{ transformOrigin: 'center center' }}
                    >
                      {isNear ? (
                        <SpotCard
                          tier={spot.tier}
                          shape={spot.shape}
                          background={spot.background}
                          borderColor={spot.borderColor}
                          content={spot.content}
                          creatorName={spot.creatorName}
                          interactive={false}
                          hideAudioBar={true}
                        />
                      ) : (
                        <div
                          className="w-[170px] h-[210px] rounded-2xl bg-white/5 opacity-40 flex items-center justify-center"
                          style={{ background: spot.background }}
                        />
                      )}
                    </div>

                    {/* Preview (Blurred) Overlay Toggle Button */}
                    {isSpotLocked && isPreviewing && (
                      <div className="absolute top-18 inset-x-0 z-30 flex justify-center pointer-events-auto">
                        <button
                          type="button"
                          onClick={() => handleTogglePreview(spot.id)}
                          className="px-4 py-1.5 rounded-full bg-black/85 backdrop-blur-md border border-pink-500/60 text-white text-xs font-bold shadow-xl flex items-center gap-1.5 hover:bg-black transition-all cursor-pointer"
                        >
                          <AppIcon name="eye-off" size={14} />
                          <span>Hide Blurred Preview</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Right Side: Instagram Vertical Floating Action Rail */}
                <div className="absolute right-2.5 sm:right-3 bottom-20 z-30 flex flex-col items-center gap-3.5 select-none pointer-events-auto">
                  {/* Like Button */}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleToggleLike(spot, undefined, undefined, false);
                    }}
                    className="flex flex-col items-center gap-0.5 group active:scale-75 transition-transform cursor-pointer"
                    aria-label="Like Pop"
                  >
                    <div
                      className={`w-11 h-11 rounded-full flex items-center justify-center backdrop-blur-md border transition-all ${
                        isLiked
                          ? 'bg-rose-600/30 border-rose-500 text-rose-500 shadow-lg shadow-rose-500/40'
                          : 'bg-black/60 border-white/20 text-white group-hover:bg-white/20'
                      }`}
                    >
                      <AppIcon name="heart" size="md" fill={isLiked ? "currentColor" : "none"} className="transition-colors" />
                    </div>
                    <span className="text-[10px] font-bold text-white font-mono drop-shadow">
                      {likeCount}
                    </span>
                  </button>

                  {/* Comments / Replies / Chat Button */}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      if (commentsDisabled) {
                        showToast('Comments are turned off for this Pop');
                      } else {
                        handleOpenComments(spot);
                      }
                    }}
                    className="flex flex-col items-center gap-0.5 group active:scale-75 transition-transform cursor-pointer"
                    title={commentsDisabled ? 'Comments Disabled' : 'Comments & Replies'}
                    aria-label="Comments"
                  >
                    <div
                      className={`w-11 h-11 rounded-full flex items-center justify-center backdrop-blur-md border transition-all ${
                        commentsDisabled
                          ? 'bg-black/40 border-white/10 text-white/30'
                          : 'bg-black/60 border-white/20 text-white group-hover:bg-white/20'
                      }`}
                    >
                      <AppIcon name="message-circle" size="md" />
                    </div>
                    <span className="text-[10px] font-bold text-white drop-shadow">
                      {commentsDisabled ? 'Off' : 'Chat'}
                    </span>
                  </button>

                  {/* Pop React Emoji Trigger Button */}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowReactionsBar(prev => !prev);
                    }}
                    className="flex flex-col items-center gap-0.5 group active:scale-75 transition-transform cursor-pointer"
                    title="Pop React"
                    aria-label="React"
                  >
                    <div className="w-11 h-11 rounded-full bg-black/60 backdrop-blur-md border border-white/20 text-white flex items-center justify-center group-hover:bg-white/20 transition-all shadow-md">
                      <AppIcon name="flame" size="md" className="text-amber-400 drop-shadow-[0_0_8px_rgba(245,158,11,0.5)]" />
                    </div>
                    <span className="text-[10px] font-bold text-white drop-shadow">
                      React
                    </span>
                  </button>

                  {/* Share Button (Web Share / Direct Copy Link) */}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleShare(spot);
                    }}
                    className="flex flex-col items-center gap-0.5 group active:scale-75 transition-transform cursor-pointer"
                    title="Share Pop"
                    aria-label="Share"
                  >
                    <div className="w-11 h-11 rounded-full bg-black/60 backdrop-blur-md border border-white/20 text-white flex items-center justify-center group-hover:bg-white/20 transition-all shadow-md">
                      <AppIcon name="send" size="md" />
                    </div>
                    <span className="text-[10px] font-bold text-white drop-shadow">Share</span>
                  </button>

                  {/* Fly to Wall Button (Canvas Teleport) */}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onClose();
                      onFlyToSpot?.(spot);
                    }}
                    className="flex flex-col items-center gap-0.5 group active:scale-75 transition-transform cursor-pointer"
                    title="Teleport to coordinate on Wall"
                    aria-label="Fly to Spot"
                  >
                    <div className="w-11 h-11 rounded-full bg-gradient-to-tr from-[#FF2E93] to-purple-600 text-white flex items-center justify-center shadow-[0_0_18px_rgba(255,46,147,0.5)] group-hover:scale-105 transition-all">
                      <AppIcon name="explore" size="md" className="text-white" />
                    </div>
                    <span className="text-[10px] font-extrabold text-[#FF2E93] drop-shadow tracking-wide">Wall</span>
                  </button>
                </div>

                {/* Quick Emoji Reactions Floating Bar (When Toggled) */}
                {showReactionsBar && isCurrentActive && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="absolute right-16 bottom-28 z-40 p-1.5 rounded-full bg-black/90 backdrop-blur-xl border border-white/20 flex items-center gap-1.5 shadow-2xl animate-fade-in"
                  >
                    {QUICK_REACTIONS.map((emoji) => (
                      <button
                        key={emoji}
                        onClick={() => handleEmojiReaction(spot, emoji)}
                        className="w-8 h-8 rounded-full hover:bg-white/20 active:scale-125 transition-transform text-lg flex items-center justify-center cursor-pointer"
                        title={`React ${emoji}`}
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                )}

                {/* Bottom Info Bar: Creator, Caption, Description, Tags, Scrubber Controller */}
                <div className="absolute left-3.5 right-18 bottom-4 z-30 flex flex-col items-start gap-1.5 select-none pointer-events-auto text-left">
                  {/* Creator Pill with Interactive Follow & View Count */}
                  <div className="flex items-center gap-2 flex-wrap">
                    <div
                      onClick={(e) => {
                        e.stopPropagation();
                        if (spot.creatorName) {
                          onClose();
                          onOpenCreatorProfile?.(spot.creatorName);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/65 hover:bg-black/85 backdrop-blur-md border border-white/20 cursor-pointer transition-colors shadow-md"
                    >
                      <span className="w-5 h-5 rounded-full bg-gradient-to-tr from-[#FF2E93] via-purple-600 to-indigo-600 text-white flex items-center justify-center text-[10px] font-black shadow-sm">
                        {spot.creatorName?.[0]?.toUpperCase() || 'V'}
                      </span>
                      <span className="text-[12px] font-bold text-white tracking-wide">
                        @{spot.creatorName || 'creator'}
                      </span>
                    </div>

                    {spot.creatorName && !isSelfUser(spot.creatorName) && spot.ownerId !== currentUser?.id && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleToggleFollow(spot.creatorName);
                        }}
                        className={`text-[10px] font-bold px-2.5 py-1 rounded-full transition-all cursor-pointer backdrop-blur-md border shadow-sm ${
                          isFollowing
                            ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                            : 'bg-pink-500/20 border-pink-500/60 text-pink-300 hover:bg-pink-500/30 shadow-pink-500/20'
                        }`}
                      >
                        {isFollowing ? '✓ Following' : '+ Follow'}
                      </button>
                    )}
                    {spot.creatorName && (isSelfUser(spot.creatorName) || spot.ownerId === currentUser?.id) && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/10 text-slate-300 border border-white/10 shadow-sm">
                        You
                      </span>
                    )}

                    {/* Real View Count Tag */}
                    <span className="text-[10px] font-mono text-white/80 px-2.5 py-1 rounded-full bg-black/50 border border-white/15 flex items-center gap-1.5 shadow-sm">
                      <AppIcon name="eye" size={13} />
                      <span>{viewCount}</span>
                    </span>
                  </div>

                  {/* Tags & Community Hashtags (e.g., #bitch) */}
                  {spot.content?.tags && spot.content.tags.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                      {spot.content.tags.map((tag, tIdx) => (
                        <span
                          key={tIdx}
                          className="text-[11px] font-bold text-cyan-400 px-2.5 py-0.5 rounded-full bg-cyan-950/40 border border-cyan-500/40 shadow-sm"
                        >
                          {tag.startsWith('#') ? tag : `#${tag}`}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Headline */}
                  {spot.content?.headline && (
                    <h2 className="text-white font-extrabold text-sm sm:text-base leading-snug line-clamp-2 drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]">
                      {renderRichText(spot.content.headline)}
                    </h2>
                  )}

                  {/* Subtext description with @mentions and #hashtags */}
                  {spot.content?.text && (
                    <p className="text-white/85 text-xs line-clamp-2 leading-snug drop-shadow-[0_1px_4px_rgba(0,0,0,0.8)]">
                      {renderRichText(spot.content.text)}
                    </p>
                  )}

                  {/* Clickable Social Media Links attached to this Pop */}
                  {!isSpotLocked && (() => {
                    const socialEntries = getPopSocialEntries(spot, spot.content);
                    if (socialEntries.length === 0) return null;
                    return (
                      <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                        {socialEntries.map((entry) => (
                          <a
                            key={entry.id}
                            href={entry.href}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-bold backdrop-blur-md shadow-sm transition-all active:scale-95 ${entry.pillClass}`}
                            title={`Open ${entry.label}`}
                          >
                            <span>{entry.icon}</span>
                            <span>{entry.label}</span>
                          </a>
                        ))}
                      </div>
                    );
                  })()}

                  {/* 
                    FULL INTERACTIVE AUDIO CONTROLLER & TIMELINE SCRUBBER
                    Isolated memoized component: Prevents modal re-rendering during audio playback
                  */}
                  {hasAudio && (
                    <ReelsAudioPlayer
                      spot={spot}
                      isActive={isCurrentActive}
                      isMuted={isAudioMuted}
                      isLocked={isSpotLocked}
                      onRequireUnlock={() =>
                        showToast(`Follow @${spot.creatorName} to unlock audio! 👥`)
                      }
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* 
          COMMENTS & REPLIES BOTTOM SHEET DRAWER
        */}
        {isCommentsOpen && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute inset-x-0 bottom-0 max-h-[72%] h-[480px] bg-[#10121C]/95 backdrop-blur-2xl rounded-t-3xl border-t border-white/20 z-50 flex flex-col shadow-2xl animate-slide-up"
          >
            {/* Header */}
            <div className="p-3.5 border-b border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-white">Comments</span>
                <span className="text-xs px-2 py-0.5 rounded-full bg-white/10 text-white/70 font-mono">
                  {commentsList.length}
                </span>
              </div>
              <button
                onClick={() => setIsCommentsOpen(false)}
                className="w-7 h-7 rounded-full bg-white/10 text-white/80 hover:bg-white/20 flex items-center justify-center text-xs font-bold cursor-pointer"
                aria-label="Close comments"
              >
                <AppIcon name="close" size="xs" />
              </button>
            </div>

            {/* Comment List */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3.5 no-scrollbar">
              {commentsList.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center p-6 text-slate-400">
                  <AppIcon name="message-circle" size="xl" className="text-slate-600 mb-2" />
                  <p className="text-xs font-semibold text-slate-300">No comments yet</p>
                  <p className="text-[11px] text-slate-500">Be the first to share your thoughts, tag @friends, or #tags!</p>
                </div>
              ) : (
                commentsList.map((c) => (
                  <div key={c.id} className="space-y-2">
                    <div className="flex items-start gap-2.5 text-left">
                      <div className="w-7 h-7 rounded-full bg-gradient-to-tr from-[#FF2E93] to-purple-500 text-white flex items-center justify-center text-[10px] font-black shrink-0">
                        {c.authorName?.[0]?.toUpperCase() || 'U'}
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-white">@{c.authorName}</span>
                          <span className="text-[10px] text-slate-500">
                            {new Date(c.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                        <p className="text-xs text-slate-200 mt-0.5 leading-snug">
                          {renderRichText(c.text)}
                        </p>
                        <div className="flex items-center gap-3 mt-1 text-[10px] text-slate-400 font-semibold">
                          <button
                            onClick={() => setReplyingTo({ id: c.id, authorName: c.authorName })}
                            className="text-pink-400 hover:underline cursor-pointer"
                          >
                            Reply
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Nested Replies */}
                    {c.replies && c.replies.length > 0 && (
                      <div className="pl-9 space-y-2 border-l border-white/10 ml-3.5">
                        {c.replies.map((reply) => (
                          <div key={reply.id} className="flex items-start gap-2 text-left">
                            <div className="w-5 h-5 rounded-full bg-gradient-to-tr from-purple-500 to-cyan-500 text-white flex items-center justify-center text-[9px] font-bold shrink-0">
                              {reply.authorName?.[0]?.toUpperCase() || 'R'}
                            </div>
                            <div className="flex-1">
                              <span className="text-[11px] font-bold text-white">@{reply.authorName}</span>
                              <p className="text-[11px] text-slate-300 mt-0.5">{renderRichText(reply.text)}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            {/* Replying banner */}
            {replyingTo && (
              <div className="px-4 py-1.5 bg-pink-500/10 border-t border-pink-500/20 flex items-center justify-between text-xs text-pink-300">
                <span>Replying to @{replyingTo.authorName}</span>
                <button onClick={() => setReplyingTo(null)} className="font-bold hover:underline cursor-pointer">
                  Cancel
                </button>
              </div>
            )}

            {/* Input Bar */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handlePostComment();
              }}
              className="p-3 border-t border-white/10 bg-black/75 flex items-center gap-2"
            >
              <input
                type="text"
                value={commentInput}
                onChange={(e) => setCommentInput(e.target.value)}
                placeholder={replyingTo ? `Reply to @${replyingTo.authorName}...` : 'Add comment... tag @people or #tags'}
                className="flex-1 bg-white/10 border border-white/15 rounded-full px-4 py-2 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-[#FF2E93]"
              />
              <button
                type="submit"
                disabled={!commentInput.trim() || isSubmittingComment}
                className="px-4 py-2 rounded-full bg-[#FF2E93] text-white font-bold text-xs hover:bg-[#FF007F] active:scale-95 disabled:opacity-50 transition-all cursor-pointer"
              >
                {isSubmittingComment ? '...' : 'Post'}
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};

export const PopStoriesModal = PopReelsModal;
